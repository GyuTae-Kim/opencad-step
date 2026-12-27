/**
 * 해석 워커 손님: 파일 바이트를 워커로 넘기고(이전), 진행률을 받아 결과 장면을 돌려받는다.
 * 워커는 처음 쓸 때 만들고 계속 쓴다. 취소하면 워커를 끝내고(terminate) 기다리던 요청을 ParseCancelled로 끝내며,
 * 다음 요청 때 새로 만든다. 워커가 죽으면(메모리 부족 등) 기다리던 요청을 모두 실패로 끝낸다.
 *
 * 질량 속성: 해석 결과에 기다리는 면 표가 있으면(ParseResult.props) 화면이 문서를 보인 뒤 integrateProps로 적분을 맡기고
 * 진행(PropsProgress)을 받는다. 다른 파일을 해석하기 시작하거나 워커가 멈추면 그 문서의 적분은 멈춘다(onUpdate에 'stopped').
 *
 * 삼각형 파일(mesh — STEP STL 변환 쪽): 파일을 넘기면 워커가 해석해 STL·OBJ 바이트만 돌려준다(장면·적분 거리·곡면 정의는 남지 않는다).
 */
import type { FaceSurfacePayload } from '../facesurf';
import { ChunkGone } from './dom';
import type { BundleRequest, BundleResult, MeshFormat, MeshRequest, MeshResult, ParseOptions, ParseRequest, ParseResponse, ParseResult, PropsProgress, PropsRequest, SurfacesRequest } from './protocol';

/**
 * 608차: 파일을 열 때 먼저 멈추는 조립 자리의 한도(부품 하나가 셋쯤). 해석기의 한도 25만 자리(그물 8만 3천)를 다 놓으면 브라우저와 그래픽의 메모리가 2.6 GB였다(README 58차).
 * 메모리가 4 GB 이하인 기기와, 메모리를 알려 주지 않는 손가락 기기(iPhone · iPad)는 5만, 그 밖은 10만. 손가락 기기인지는 앱이 들고 있는 것(coarse)을 받는다 — 열 때마다 새로 물으면 듣개 목록이 쌓인다(theme295). 넘으면 띠로 알리고 거기서 「모두 놓기」로 해석기의 한도까지 놓는다(placed.ts)
 */
export function placeLimit(coarse: boolean | undefined): number {
  const m = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  return (m ? m <= 4 : coarse) ? 50_000 : 100_000;
}

/** 질량 속성 적분 소식: 진행(끝낸 입체의 값) 또는 멈춤(다른 파일을 열었거나 워커가 멈춤) */
export type PropsUpdate = PropsProgress | 'stopped';

/** 사용자가 취소한 해석 */
export class ParseCancelled extends Error {
  constructor() {
    super('해석을 취소했습니다');
    this.name = 'ParseCancelled';
  }
}

interface Pending {
  /** 해석(parse)은 ParseResult, 삼각형 파일(mesh)은 MeshResult, 묶기(bundle)는 BundleResult | null */
  resolve: (r: ParseResult & MeshResult & BundleResult) => void;
  reject: (e: Error) => void;
  progress?: (fraction: number, stage: string) => void;
}

export class ParseClient {
  private worker: Worker | null = null;
  private seq = 0;
  private pending = new Map<number, Pending>();
  /** 마지막으로 끝낸 해석(워커에 적분 거리가 남은 것) */
  private lastDone = 0;
  /** 적분 소식을 받을 곳(해석 하나). broken: 멈춤이 워커가 멈춰서(267차 — 다른 해석을 시작해서가 아니다) */
  private propsTo: { id: number; onUpdate: (u: PropsUpdate, broken?: boolean) => void } | null = null;
  /** 마지막으로 끝낸 해석 가운데 워커에 곡면 정의가 남은 것과 그 요청을 기다리는 곳 */
  private lastSurf = 0;
  private surfTo = new Map<number, (d: FaceSurfacePayload | null) => void>();

  /**
   * 마지막으로 끝낸 해석의 면 표에 식이 없는 곡면 정의(ParseResult.surfaces가 있을 때 — 측정에서). 받을 것이 없거나 그동안 다른 해석을 시작했으면 null
   */
  faceSurfaces(): Promise<FaceSurfacePayload | null> {
    const w = this.worker;
    const id = this.lastSurf;
    if (!w || !id || this.pending.size) return Promise.resolve(null);
    return new Promise((resolve) => {
      this.surfTo.set(id, resolve);
      const req: SurfacesRequest = { id, type: 'surfaces' };
      w.postMessage(req);
    });
  }

  /** 곡면 정의를 기다리는 곳을 null로 끝낸다(다른 해석·워커 멈춤) */
  private dropSurfaces(): void {
    this.lastSurf = 0;
    for (const r of this.surfTo.values()) r(null);
    this.surfTo.clear();
  }

  /** 해석 중인 요청이 있는지 */
  get busy(): boolean {
    return this.pending.size > 0;
  }

  /** 파일 해석(data는 이전되어 비워진다) */
  parse(name: string, data: ArrayBuffer, progress?: (fraction: number, stage: string) => void, options?: ParseOptions): Promise<ParseResult> {
    return this.send<ParseResult>({ type: 'parse', name, bytes: data, ...(options ? { options } : {}) }, progress);
  }

  /**
   * 파일 하나를 해석해 워커 안에서 STL(이진)·OBJ 바이트로(STEP STL 변환 쪽 — data는 이전되어 비워진다). 장면은 넘어오지 않고 워커에도 남지 않는다.
   * 오류·취소·워커 멈춤은 parse와 같은 길(앞 해석의 적분·곡면 정의도 parse처럼 끝난다)
   */
  mesh(name: string, data: ArrayBuffer, format: MeshFormat, progress?: (fraction: number, stage: string) => void, options?: ParseOptions): Promise<MeshResult> {
    return this.send<MeshResult>({ type: 'mesh', name, bytes: data, format, ...(options ? { options } : {}) }, progress);
  }

  /** 555차: 함께 고른 파일들 → 조립과 부품 파일을 담은 ZIP(조립이 없으면 null) */
  bundle(files: readonly File[], progress?: (fraction: number, stage: string) => void, add = false): Promise<BundleResult | null> {
    return this.send<BundleResult | null>({ type: 'bundle', files, ...(add ? { add } : {}) }, progress);
  }

  /** 파일 바이트를 넘기는 요청 하나(해석·삼각형 파일 — 바이트는 이전되어 비워진다) */
  private send<R>(body: Omit<ParseRequest, 'id'> | Omit<MeshRequest, 'id'> | Omit<BundleRequest, 'id'>, progress?: (fraction: number, stage: string) => void): Promise<R> {
    let w: Worker;
    try {
      w = this.ensure();
    } catch (e) {
      // 303차: 워커를 만들지 못하면(다른 사이트에 넣은 화면 — sandbox가 출처를 없애 new Worker가 SecurityError, CSP 등) 브라우저 영어 원문
      // (「Failed to construct 'Worker': … origin 'null'.」)이 열기 오류 알림에 그대로 들어갔다 — 알기 쉬운 글로(까닭은 cause)
      return Promise.reject(new Error('이 페이지에서는 파일 해석 기능을 시작하지 못했습니다(넣은 페이지가 막았을 수 있습니다).', { cause: e }));
    }
    const id = ++this.seq;
    // 워커는 새 해석을 받으면 앞 문서의 적분을 그만두고 곡면 정의도 버린다
    this.stopProps();
    this.lastDone = 0;
    this.dropSurfaces();
    return new Promise<R>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as Pending['resolve'], reject, progress });
      const req = { id, ...body };
      try {
        w.postMessage(req, 'bytes' in body ? [body.bytes] : []);
      } catch (e) {
        this.pending.delete(id);
        reject(e instanceof Error ? e : new Error(String(e)));
      }
    });
  }

  /**
   * 마지막으로 끝낸 해석의 질량 속성 적분을 워커에 맡긴다(ParseResult.props가 있을 때 — 문서를 보인 뒤).
   * 진행은 onUpdate로 온다(끝나면 finished). 맡길 것이 없으면(해석 뒤 다른 해석을 시작했거나 워커가 바뀜) false
   */
  integrateProps(onUpdate: (u: PropsUpdate, broken?: boolean) => void): boolean {
    const w = this.worker;
    const id = this.lastDone;
    if (!w || !id || this.pending.size) return false;
    this.propsTo = { id, onUpdate };
    const req: PropsRequest = { id, type: 'props' };
    w.postMessage(req);
    return true;
  }

  /** 질량 속성을 기다리는 곳에 멈춤을 알리고 잊는다(broken: 워커가 멈춰서 — 267차) */
  private stopProps(broken = false): void {
    const p = this.propsTo;
    this.propsTo = null;
    p?.onUpdate('stopped', broken);
  }

  /** 워커를 미리 띄워 둔다(첫 열기 때 모듈 받기·준비 시간을 줄인다) */
  warm(): void {
    try {
      this.ensure();
    } catch {
      /* 워커를 못 만드는 환경: 열 때 다시 알린다 */
    }
  }

  /** 진행 중인 해석을 멈춘다(워커 종료) */
  cancel(): void {
    if (!this.pending.size) return;
    this.worker?.terminate();
    this.worker = null;
    this.fail(new ParseCancelled());
  }

  dispose(): void {
    this.fail(new ParseCancelled());
    this.stopProps();
    this.worker?.terminate();
    this.worker = null;
  }

  private ensure(): Worker {
    if (this.worker) return this.worker;
    const w = new Worker(new URL('../worker/parse.worker.ts', import.meta.url), { type: 'module', name: 'opencad-step-parse' });
    // 워커가 멈추면(onerror) — 254차: 주고받는 것을 풀지 못해도(messageerror — 이쪽은 큰 결과를 풀다 메모리가 모자랄 때 등, 워커 쪽은 id 0 오류) 같은 길.
    // 기다리던 것을 모두 끝내고 워커를 버린다(다음 요청은 새 워커). 이미 버린 워커의 늦은 알림은 지금 요청을 건드리지 않는다
    const broken = (message?: string | Error): void => {
      if (this.worker !== w) return;
      this.fail(message instanceof Error ? message : new Error(message || '해석 워커가 멈췄습니다(메모리가 모자랄 수 있습니다)'));
      this.stopProps(true);
      this.lastDone = 0;
      this.dropSurfaces();
      w.terminate();
      this.worker = null;
    };
    w.onmessage = (ev: MessageEvent<ParseResponse>) => {
      const m = ev.data;
      if (m.type === 'error' && !m.id) return broken(m.message);
      if (m.type === 'props') {
        const to = this.propsTo;
        if (!to || to.id !== m.id) return;
        if (m.finished) this.propsTo = null;
        // 466차: 적분이 깨졌으면 그 칸도(속성 탭 안내)
        to.onUpdate({ results: m.results, done: m.done, total: m.total, finished: m.finished, timedOut: m.timedOut, ms: m.ms, ...(m.failed ? { failed: true } : {}) });
        return;
      }
      if (m.type === 'surfaces') {
        const r = this.surfTo.get(m.id);
        this.surfTo.delete(m.id);
        r?.(m.data);
        return;
      }
      const p = this.pending.get(m.id);
      if (!p) return;
      if (m.type === 'progress') {
        p.progress?.(m.fraction, m.stage);
        return;
      }
      this.pending.delete(m.id);
      if (m.type === 'done') {
        if (m.result.props) this.lastDone = m.id;
        if (m.result.surfaces) this.lastSurf = m.id;
        p.resolve(m.result as ParseResult & MeshResult & BundleResult);
      } else if (m.type === 'mesh' || m.type === 'bundle') p.resolve(m.result as ParseResult & MeshResult & BundleResult);
      else p.reject(new Error(m.message));
    };
    w.onerror = (ev: ErrorEvent) => {
      ev.preventDefault();
      // 301차: 까닭 글이 없는 error(ErrorEvent가 아닌 Event — 브라우저가 워커 파일을 받지 못함: 새 판 배포 뒤 옛 조각 404·오프라인)는 받지 못한 조각(ChunkGone)으로 —
      // 열기 오류 알림이 「새로 고침」(다시 열 길이 있으면 「다시 시도」 뒤)을 단다. 전에는 「메모리가 모자랄 수 있습니다」였고 다시 열어도 같았다(말없이 죽음 — 빈 ErrorEvent는 그대로)
      broken('message' in ev ? ev.message : new ChunkGone('파일 해석 기능을 받지 못했습니다.'));
    };
    w.onmessageerror = () => broken();
    this.worker = w;
    return w;
  }

  private fail(e: Error): void {
    // 워커를 끝내면 적분 거리도 사라진다
    if (e instanceof ParseCancelled) {
      this.stopProps();
      this.lastDone = 0;
      this.dropSurfaces();
    }
    const all = [...this.pending.values()];
    this.pending.clear();
    for (const p of all) p.reject(e);
  }
}
