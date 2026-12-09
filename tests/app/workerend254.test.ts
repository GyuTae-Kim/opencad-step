// @vitest-environment jsdom
/**
 * 254차(재발 막기): 워커에 보낸 요청은 반드시 끝난다 — 리드가 적어 둔 기준: (가) 워커의 모든 처리 길(onmessage의 각 갈래·async 뒤·마지막 postMessage 앞 모든 줄)이
 * 결과 또는 오류 응답을 보낸다, (나) 워커가 응답 없이 죽거나(onerror) 메시지를 풀지 못하면(messageerror — 메인·워커 양쪽) 메인 쪽이 그 요청을 오류로 끝내고 덮개를 닫는다,
 * (다) 끝난 요청의 늦은 응답(다른 파일을 연 뒤 온 옛 응답)은 버린다, (라) 오류는 이미 있는 오류 알림 길로 보인다.
 * - 1부 워커 본문: 실제 parse.worker.ts·check.worker.ts를 가짜 self로 들여와(propsflow 꼴) 처리기를 바로 부른다 — 해석 뒤 법선 줄이기(packSceneNormals)가 던짐·
 *   결과를 이전·복사 어느 쪽으로도 보내지 못함·적분 소식을 보내지 못함·요청을 풀지 못함(messageerror)마다 응답이 나가고 처리기 약속이 거부되지 않는지.
 *   (해석 처리기는 async라 안에서 던지면 처리되지 않은 약속 거부가 되고 Worker.onerror로 가지 않는다 — 브라우저는 잡히지 않은 동기 예외만 넘긴다.)
 * - 2부 메인 손님: ParseClient를 가짜 Worker로 — 메인 messageerror·워커 쪽 id 0 오류(요청을 풀지 못함)·onerror가 기다리던 해석·적분·곡면 요청을 모두 끝내는지,
 *   끝난·취소한 요청의 늦은 응답과 끝낸 워커의 늦은 알림은 버리는지.
 * - 3부 실제 앱(brokenfile253 꼴 — 실제 코어·가짜 WebGL2, 해석·검사는 가짜 Worker가 실제 워커 본문으로): 법선 줄이기가 던지거나 결과를 풀지 못해도
 *   오류 알림(role=alert)·덮개 닫힘·「예제 열기」, 간섭 검사 워커가 풀지 못하거나 요청을 보내지 못해도 「검사 중」에 남지 않고 오류, 다른 파일을 연 뒤의 옛 응답은 버림.
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저(253차와 같음). 13번: 끝남은 vi.waitFor 상한, 다시 그리기는 마감 안에서 DOM이 조용할 때까지.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { ParseClient, type PropsUpdate } from '../../src/app/client';
import { closeDialog } from '../../src/app/dialog';
import { installLocalization } from '../../src/app/i18n';
import { closeMenu } from '../../src/app/menu';
import { errorText } from '../../src/app/protocol';
import { sampleStepText } from '../../src/app/sample';
import { fake2d, fakeGL } from './fakeview';

const hooks = vi.hoisted(() => ({ packThrows: false }));
// 법선 줄이기(normals.ts)를 쓰는 곳은 해석 워커 본문뿐 — 시험이 메모리 꼴(RangeError)로 던지게 할 수 있게
vi.mock('../../src/app/normals', async (importOriginal) => {
  const m = await importOriginal<typeof import('../../src/app/normals')>();
  return {
    ...m,
    packSceneNormals: (...a: Parameters<typeof m.packSceneNormals>) => {
      if (hooks.packThrows) throw new RangeError('Array buffer allocation failed');
      return m.packSceneNormals(...a);
    },
  };
});

/** 끝나야 하는 상한(ms) */
const LIMIT_MS = 3_000;
const STOPPED = '해석 워커가 멈췄습니다(메모리가 모자랄 수 있습니다)';
/** 463차: 해석 워커(STOPPED)와 같은 꼴로 메모리 짐작을 함께(전에는 「검사 워커가 멈췄습니다」뿐) */
const CHECK_STOPPED = '검사 워커가 멈췄습니다(메모리가 모자랄 수 있습니다)';
const MEMORY = '메모리가 모자라 파일을 끝까지 읽지 못했습니다. 다른 탭을 닫거나 더 작은 파일로 해 보십시오.';
const OPEN_FAIL = '파일을 열지 못했습니다.';
/** 큰 것을 복제하다 막힌 꼴(DataCloneError) */
const CLONE = 'Data cannot be cloned, out of memory.';
/** 파일 이름 방향 가둠(ftext.ts isolateText) */
const I = (s: string): string => String.fromCharCode(0x2068) + s + String.fromCharCode(0x2069);
const SAMPLE = new TextEncoder().encode(sampleStepText());
/** 화면이 받는 가짜 해석 결과(2부 — 적분·곡면 정의가 워커에 남은 꼴) */
const RESULT = { scene: { name: 'x', meshes: [], lines: [] }, ms: 0, props: { tables: [0], solids: 1 }, surfaces: 1 };

type Msg = { id: number; type: string } & Record<string, unknown>;
/** 워커 본문이 쓰는 self(가짜 — 받기·보내기) */
interface Ctx {
  onmessage: ((ev: { data: unknown }) => unknown) | null;
  onmessageerror: ((ev: { data: unknown }) => unknown) | null;
  postMessage: (m: unknown, transfer?: unknown[]) => void;
}
const parseCtx: Ctx = { onmessage: null, onmessageerror: null, postMessage: (m) => out(m as Msg, parseCtx) };
const checkCtx: Ctx = { onmessage: null, onmessageerror: null, postMessage: (m) => out(m as Msg, checkCtx) };

/** 1부: 워커 본문이 보낸 것(시험이 바로 본다) */
const sent: Msg[] = [];
/** 워커 본문의 보내기를 막을 꼴(이전·복사 모두 — 복제 실패 흉내) */
let block: ((m: Msg) => boolean) | null = null;
/** 3부: 가짜 Worker와 워커 본문을 잇는다(아니면 1·2부 — 본문이 보낸 것은 sent에) */
let wired = false;
/** 3부: 워커 본문이 보낸 것을 건넬 가짜 Worker */
const live: { parse: FakeWorker | null; check: FakeWorker | null } = { parse: null, check: null };

function out(m: Msg, from: Ctx): void {
  if (block?.(m)) throw Object.assign(new Error(CLONE), { name: 'DataCloneError' });
  if (!wired) return void sent.push(m);
  const w = from === parseCtx ? live.parse : live.check;
  setTimeout(() => w?.reply(m), 0);
}

/** 3부에서 가짜 Worker가 받은 요청을 다루는 꼴: 워커 본문에 건넴 · 메인 messageerror · 워커 쪽 messageerror · 붙잡음(응답 없음) */
type Mode = 'body' | 'messageerror' | 'workerside' | 'hold';
const mode: { parse: Mode; check: Mode; postThrows: boolean } = { parse: 'body', check: 'body', postThrows: false };

/** 가짜 Worker(화면 쪽) — 이름(opencad-step-parse·opencad-step-check)으로 갈래를 가른다 */
class FakeWorker {
  static made: FakeWorker[] = [];
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  terminated = false;
  readonly kind: 'parse' | 'check';
  readonly got: Msg[] = [];
  constructor(_url: unknown, opts?: { name?: string }) {
    this.kind = opts?.name?.includes('check') ? 'check' : 'parse';
    FakeWorker.made.push(this);
  }
  postMessage(m: Msg): void {
    if (mode.postThrows) throw Object.assign(new Error(CLONE), { name: 'DataCloneError' });
    this.got.push(m);
    const how = mode[this.kind];
    if (!wired || how === 'hold') return;
    const ctx = this.kind === 'parse' ? parseCtx : checkCtx;
    setTimeout(() => {
      if (this.terminated) return;
      live[this.kind] = this;
      if (how === 'messageerror') this.onmessageerror?.({ data: null });
      else if (how === 'workerside') void ctx.onmessageerror?.({ data: null });
      else void ctx.onmessage?.({ data: m });
    }, 0);
  }
  /** 워커가 보낸 것을 화면에 건넨다(끝낸 워커는 건네지 않는다 — 브라우저 꼴) */
  reply(data: unknown): void {
    if (!this.terminated) this.onmessage?.({ data });
  }
  terminate(): void {
    this.terminated = true;
  }
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;
const saved = { worker: g.Worker };

beforeAll(async () => {
  // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(253차와 같음)
  await import('opencad-viewer3d/mergegl');
  await import('opencad-viewer3d/pickpreview');
  await import('../../src/app/viewerkit');
  await import('../../src/app/tangent');
  await import('../../src/app/export');
  await import('../../src/app/selink');
  await import('../../src/app/explodebar');
  await import('../../src/app/sample');
  await import('../../src/facesurf');
  // 워커 본문은 들여올 때 self를 잡는다(propsflow 꼴) — 둘을 각자의 가짜 self로
  vi.stubGlobal('self', parseCtx);
  await import('../../src/worker/parse.worker');
  vi.stubGlobal('self', checkCtx);
  await import('../../src/worker/check.worker');
  vi.unstubAllGlobals();
  g.Worker = FakeWorker;
});

afterAll(() => {
  g.Worker = saved.worker;
});

const parseReq = (id: number, bytes: Uint8Array = SAMPLE) => ({ id, type: 'parse', name: 'a.stp', bytes: bytes.slice().buffer });
/** 그 요청에 온 응답(진행 빼고) */
const answers = (id: number): Msg[] => sent.filter((m) => m.id === id && m.type !== 'progress');
/** 처리기 약속의 끝(거부되면 그 글) */
const handled = (ret: unknown): Promise<string> => Promise.resolve(ret).then(
  () => 'resolved',
  (e: unknown) => `rejected: ${errorText(e)}`,
);

describe('1부 워커 본문: 처리 길마다 결과 또는 오류 응답이 나가고 처리기 약속은 거부되지 않는다', () => {
  beforeAll(() => {
    wired = false;
  });

  it('W9 해석 뒤 법선 줄이기가 던지면(메모리 꼴) 그 요청에 오류 응답', async () => {
    hooks.packThrows = true;
    let ret: string;
    try {
      ret = await handled(parseCtx.onmessage!({ data: parseReq(101) }));
    } finally {
      hooks.packThrows = false;
    }
    expect(ret).toBe('resolved');
    expect(answers(101)).toEqual([{ id: 101, type: 'error', message: 'Array buffer allocation failed' }]);
  });

  it('W10 결과를 이전·복사 어느 쪽으로도 보내지 못하면(복제 실패) 오류 응답', async () => {
    block = (m) => m.type === 'done';
    let ret: string;
    try {
      ret = await handled(parseCtx.onmessage!({ data: parseReq(102) }));
    } finally {
      block = null;
    }
    expect(ret).toBe('resolved');
    expect(answers(102)).toEqual([{ id: 102, type: 'error', message: CLONE }]);
  });

  it('W2 적분 소식을 꺼내거나 보내지 못해도 남은 입체는 값 없이 끝낸다(finished — 화면이 「계산 중」에 남지 않음)', async () => {
    await parseCtx.onmessage!({ data: parseReq(103) });
    const done = answers(103);
    expect(done.map((m) => m.type)).toEqual(['done']);
    const solids = (done[0]!.result as { props?: { solids: number } }).props?.solids ?? 0;
    expect(solids).toBeGreaterThan(0);
    let tries = 0;
    block = (m) => m.type === 'props' && ++tries === 1;
    try {
      parseCtx.onmessage!({ data: { id: 103, type: 'props' } });
      await vi
        .waitFor(
          () => {
            if (!answers(103).some((m) => m.type === 'props' && m.finished)) throw new Error('적분 끝 소식 없음');
          },
          { timeout: LIMIT_MS, interval: 10 },
        )
        .catch(() => undefined);
    } finally {
      block = null;
    }
    expect(answers(103).filter((m) => m.type === 'props')).toEqual([expect.objectContaining({ id: 103, results: [], finished: true, total: solids })]);
  });

  it('W11·C3 요청을 풀지 못하면(messageerror) 두 워커 모두 id 0 오류 응답(화면 요청 번호는 1부터)', () => {
    expect([typeof parseCtx.onmessageerror, typeof checkCtx.onmessageerror]).toEqual(['function', 'function']);
    const n = sent.length;
    parseCtx.onmessageerror!({ data: null });
    checkCtx.onmessageerror!({ data: null });
    expect(sent.slice(n)).toEqual([
      { id: 0, type: 'error', message: '' },
      { id: 0, type: 'error', message: '' },
    ]);
  });

  it('지금도 지키는 길(W6·W8·C2): 해석 실패·없는 번호의 곡면 정의·검사 실패도 그 요청에 응답', async () => {
    await parseCtx.onmessage!({ data: parseReq(104, new TextEncoder().encode('hello')) });
    await parseCtx.onmessage!({ data: { id: 999, type: 'surfaces' } });
    checkCtx.onmessage!({ data: { id: 105, type: 'interference', meshes: null } });
    expect(answers(104)).toEqual([{ id: 104, type: 'error', message: expect.stringContaining('STEP 파일이 아닙니다') }]);
    expect(answers(999)).toEqual([{ id: 999, type: 'surfaces', data: null }]);
    expect(answers(105)).toEqual([{ id: 105, type: 'error', message: expect.any(String) }]);
  });
});

describe('2부 메인 손님(ParseClient): 멈추거나 풀지 못하면 기다리던 요청을 모두 끝내고, 끝난 요청의 늦은 응답은 버린다', () => {
  beforeAll(() => {
    wired = false;
  });
  const lastWorker = (): FakeWorker => FakeWorker.made.at(-1)!;
  /** 약속의 끝(상한 안에서 기다림 — 끝나지 않으면 'pending') */
  async function settled(p: Promise<unknown>): Promise<string> {
    let st = '';
    p.then(
      (v) => (st = `resolved: ${JSON.stringify(v)}`),
      (e: unknown) => (st = `rejected: ${errorText(e)}`),
    );
    await vi
      .waitFor(
        () => {
          if (!st) throw new Error('끝나지 않음');
        },
        { timeout: 1_500, interval: 10 },
      )
      .catch(() => undefined);
    return st || 'pending';
  }
  const soon = (): Promise<string> => new Promise((r) => setTimeout(() => r('아직'), 20));

  it('M4 결과를 풀지 못하면(메인 messageerror) 기다리던 해석은 「해석 워커가 멈췄습니다…」로 끝나고 워커를 버린다 — 다음 해석은 새 워커', async () => {
    const c = new ParseClient();
    const p = c.parse('a.stp', new ArrayBuffer(8));
    const w = lastWorker();
    w.onmessageerror?.({ data: null });
    expect(await settled(p)).toBe(`rejected: ${STOPPED}`);
    expect([c.busy, w.terminated]).toEqual([false, true]);
    void c.parse('b.stp', new ArrayBuffer(8)).catch(() => undefined);
    expect(lastWorker()).not.toBe(w);
    c.dispose();
  });

  it('M4 적분·곡면 정의를 기다리는 동안 풀지 못해도 적분은 「멈춤」, 곡면 정의는 null로 끝난다', async () => {
    const c = new ParseClient();
    const p = c.parse('a.stp', new ArrayBuffer(8));
    const w = lastWorker();
    w.onmessage?.({ data: { id: w.got[0]!.id, type: 'done', result: RESULT } });
    await p;
    const ups: PropsUpdate[] = [];
    expect(c.integrateProps((u) => ups.push(u))).toBe(true);
    const s = c.faceSurfaces();
    expect(w.got.map((m) => m.type)).toEqual(['parse', 'props', 'surfaces']);
    w.onmessageerror?.({ data: null });
    expect([ups, await settled(s), w.terminated]).toEqual([['stopped'], 'resolved: null', true]);
    c.dispose();
  });

  it('W11→M4 워커가 요청을 풀지 못했다는 id 0 오류도 같은 길로 끝난다', async () => {
    const c = new ParseClient();
    const p = c.parse('a.stp', new ArrayBuffer(8));
    const w = lastWorker();
    w.onmessage?.({ data: { id: 0, type: 'error', message: '' } });
    expect(await settled(p)).toBe(`rejected: ${STOPPED}`);
    expect([c.busy, w.terminated]).toEqual([false, true]);
    c.dispose();
  });

  it('M4 끝낸 워커의 늦은 멈춤 알림(onerror·messageerror·id 0 오류)은 지금 워커의 요청을 건드리지 않는다', async () => {
    const c = new ParseClient();
    const p1 = c.parse('a.stp', new ArrayBuffer(8));
    const w1 = lastWorker();
    c.cancel();
    expect(await settled(p1)).toBe('rejected: 해석을 취소했습니다');
    const p2 = c.parse('b.stp', new ArrayBuffer(8));
    const w2 = lastWorker();
    w1.onerror?.({ message: 'late', preventDefault() {} });
    w1.onmessageerror?.({ data: null });
    w1.onmessage?.({ data: { id: 0, type: 'error', message: '' } });
    expect([w2 !== w1, w2.terminated, c.busy, await settled(Promise.race([p2, soon()]))]).toEqual([true, false, true, 'resolved: "아직"']);
    w2.onmessage?.({ data: { id: w2.got[0]!.id, type: 'done', result: RESULT } });
    expect(await settled(p2)).toBe(`resolved: ${JSON.stringify(RESULT)}`);
    c.dispose();
  });

  it('지금도 지키는 길(M2·M3·M6): 멈추면(onerror) 그 글로 끝나고, 끝난·취소한 요청의 늦은 응답(진행·끝·오류·적분·곡면)은 다음 요청에 섞이지 않는다', async () => {
    const c = new ParseClient();
    const stages: string[] = [];
    const p1 = c.parse('a.stp', new ArrayBuffer(8));
    const w1 = lastWorker();
    const id1 = w1.got[0]!.id;
    w1.onerror?.({ message: 'Uncaught RangeError: Array buffer allocation failed', preventDefault() {} });
    expect([await settled(p1), w1.terminated, c.busy]).toEqual(['rejected: Uncaught RangeError: Array buffer allocation failed', true, false]);
    const p2 = c.parse('b.stp', new ArrayBuffer(8), (_f, stage) => stages.push(stage));
    const id2 = lastWorker().got[0]!.id;
    c.cancel();
    expect(await settled(p2)).toBe('rejected: 해석을 취소했습니다');
    const p3 = c.parse('c.stp', new ArrayBuffer(8), (_f, stage) => stages.push(stage));
    const w3 = lastWorker();
    for (const id of [id1, id2]) {
      for (const data of [
        { id, type: 'progress', fraction: 0.5, stage: '늦은 단계' },
        { id, type: 'done', result: RESULT },
        { id, type: 'error', message: 'late' },
        { id, type: 'props', results: [], done: 1, total: 1, finished: true, timedOut: 0, ms: 0 },
        { id, type: 'surfaces', data: null },
      ])
        w3.onmessage?.({ data });
    }
    expect([stages, c.busy, await settled(Promise.race([p3, soon()]))]).toEqual([[], true, 'resolved: "아직"']);
    w3.onmessage?.({ data: { id: w3.got[0]!.id, type: 'done', result: RESULT } });
    expect(await settled(p3)).toBe(`resolved: ${JSON.stringify(RESULT)}`);
    c.dispose();
  });
});

// ───────────────────────── 3부 실제 앱 ─────────────────────────

/** 앱이 쓰는 꼴만 가진 파일(jsdom 22 File에는 arrayBuffer가 없다 — 253차와 같음) */
function fileOf(name: string, bytes: Uint8Array): File {
  return {
    name,
    size: bytes.length,
    type: '',
    lastModified: 0,
    arrayBuffer: async () => bytes.slice().buffer,
    slice: (s?: number, e?: number) => ({ arrayBuffer: async () => bytes.slice(s, e).buffer }),
  } as unknown as File;
}

/** 앱 안쪽(시험에서만 읽는다) */
interface Inner {
  client: { busy: boolean };
  startEl: HTMLElement;
  busyEl: HTMLElement;
}

describe('3부 실제 앱: 워커가 던지거나 풀지 못해도 오류 알림·덮개 닫힘, 검사는 「검사 중」에 남지 않고, 다른 파일을 연 뒤의 옛 응답은 버린다', () => {
  let root: HTMLElement;
  let app: StepApp;
  let inner: Inner;
  let unlocalize: (() => void) | null = null;
  const view = { getContext: HTMLCanvasElement.prototype.getContext, rect: Element.prototype.getBoundingClientRect, ro: g.ResizeObserver, mm: g.matchMedia };
  /** 잡히지 않은 약속 거부·예외(process·창) */
  const uncaught: string[] = [];
  const onRejection = (r: unknown): void => void uncaught.push(`unhandledRejection: ${errorText(r)}`);
  const onException = (e: unknown): void => void uncaught.push(`uncaughtException: ${errorText(e)}`);
  const onWindowError = (ev: ErrorEvent): void => void uncaught.push(`window error: ${ev.message}`);

  beforeAll(async () => {
    wired = true;
    process.on('unhandledRejection', onRejection);
    process.on('uncaughtException', onException);
    window.addEventListener('error', onWindowError);
    // jsdom에 없는 ResizeObserver·matchMedia는 하는 일 없는 꼴로(253차와 같음 — 브라우저에는 있다)
    g.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
    g.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
    const gls = new WeakMap<object, unknown>();
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = function (this: HTMLCanvasElement, type: string): unknown {
      if (type === '2d') return fake2d();
      if (type !== 'webgl2') return null;
      let gl = gls.get(this);
      if (!gl) gls.set(this, (gl = fakeGL(this)));
      return gl;
    };
    Element.prototype.getBoundingClientRect = function (): DOMRect {
      return { left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
    };
    // main.ts와 같은 차례: 앱 → 번역층 → start
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    inner = app as unknown as Inner;
    unlocalize = await installLocalization(root);
    await app.start();
  });

  afterAll(() => {
    closeMenu();
    closeDialog();
    unlocalize?.();
    root.remove();
    process.off('unhandledRejection', onRejection);
    process.off('uncaughtException', onException);
    window.removeEventListener('error', onWindowError);
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = view.getContext;
    Element.prototype.getBoundingClientRect = view.rect;
    g.ResizeObserver = view.ro;
    g.matchMedia = view.mm;
    wired = false;
  });

  const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  /** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, 253차와 같음) */
  async function settle(): Promise<void> {
    await frame();
    await frame();
    let last = Date.now();
    const end = last + 15_000;
    const mo = new MutationObserver(() => (last = Date.now()));
    mo.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
    try {
      while (Date.now() - last < 40 && Date.now() < end) await new Promise((r) => setTimeout(r, 10));
    } finally {
      mo.disconnect();
    }
    if (Date.now() - last < 40) throw new Error('기다림 끝: DOM이 조용해지지 않음');
  }
  const toasts = (): HTMLElement => root.querySelector<HTMLElement>('.toasts')!;
  const errors = (): HTMLElement[] => [...toasts().querySelectorAll<HTMLElement>('.toast.error')];
  /** 알림 글(알림 칸의 첫 span) */
  const toastText = (t: Element): string => t.querySelector(':scope > span')?.textContent ?? '';
  /** 문서 안 role=alert 칸의 글(알림 상자·패널 오류 줄) */
  const alerts = (): string[] => [...document.querySelectorAll('[role=alert]')].map((e) => e.textContent ?? '');
  const button = (sel: string, label: string): HTMLButtonElement => [...root.querySelectorAll<HTMLButtonElement>(sel)].find((b) => b.textContent?.includes(label))!;
  const lastCheck = (): FakeWorker => FakeWorker.made.filter((w) => w.kind === 'check').at(-1)!;

  /** 파일을 열고 끝날 때까지(상한 — 넘으면 「취소」로 닫고 'pending') */
  async function open(name: string, bytes: Uint8Array): Promise<boolean | 'pending'> {
    let ok: boolean | undefined;
    void app.openFile(fileOf(name, bytes)).then(
      (v) => (ok = v),
      () => (ok = false),
    );
    try {
      await vi.waitFor(
        () => {
          if (ok === undefined) throw new Error(`${name}: 끝나지 않음`);
        },
        { timeout: LIMIT_MS, interval: 10 },
      );
    } catch {
      app.cancel();
      return 'pending';
    }
    await settle();
    return ok!;
  }

  /** 오류로 끝난 뒤: 오류 알림(role=alert) 하나 그 글 · 덮개 닫힘 · 손님 빔 · 시작 화면 오류 줄 같은 글 · 「예제 열기」 닿음 */
  function expectFailed(name: string, why: string): void {
    const text = `${I(name)}: ${OPEN_FAIL} ${why}`;
    expect(errors().map((t) => [t.getAttribute('role'), toastText(t)])).toEqual([['alert', text]]);
    expect([app.loading, inner.busyEl.hidden, inner.client.busy]).toEqual([null, true, false]);
    const start = root.querySelector<HTMLElement>('.start-error')!;
    expect([app.doc, inner.startEl.hidden, start.hidden, start.textContent, !!button('.start .start-actions button', '예제 열기')]).toEqual([null, false, false, text, true]);
  }

  /** 「예제 열기」 단추를 눌러 예제가 열리기까지 */
  async function openSampleBy(btn: HTMLButtonElement): Promise<void> {
    const before = app.doc;
    btn.click();
    await vi.waitFor(
      () => {
        if (!app.doc || app.doc === before || app.loading) throw new Error('예제가 아직 열리지 않음');
      },
      { timeout: LIMIT_MS, interval: 10 },
    );
    await settle();
    expect([app.doc!.name.includes('opencad-sample'), inner.busyEl.hidden, inner.client.busy]).toEqual([true, true, false]);
  }

  it('W9 해석 워커 본문이 법선 줄이기에서 던져도(메모리 꼴) 오류 알림 하나·덮개 닫힘(「취소」 없이)', async () => {
    toasts().replaceChildren();
    hooks.packThrows = true;
    let ok: boolean | 'pending';
    try {
      ok = await open('mem.stp', SAMPLE);
    } finally {
      hooks.packThrows = false;
    }
    expect(ok).toBe(false);
    expectFailed('mem.stp', MEMORY);
  }, 15_000);

  it('M4 결과를 풀지 못해도(메인 messageerror) 오류 알림 「해석 워커가 멈췄습니다…」·덮개 닫힘, 시작 화면 「예제 열기」는 새 워커로 열린다', async () => {
    toasts().replaceChildren();
    mode.parse = 'messageerror';
    let ok: boolean | 'pending';
    try {
      ok = await open('big.stp', SAMPLE);
    } finally {
      mode.parse = 'body';
    }
    expect(ok).toBe(false);
    expectFailed('big.stp', STOPPED);
    const made = FakeWorker.made.length;
    toasts().replaceChildren();
    await openSampleBy(button('.start .start-actions button', '예제 열기'));
    expect([FakeWorker.made.length > made, errors().length]).toEqual([true, 0]);
  }, 15_000);

  it('A4 간섭 검사: 결과를 풀지 못하거나(메인 messageerror) 워커가 요청을 풀지 못해도(워커 쪽 — id 0) 「검사 중」에 남지 않고 「검사 워커가 멈췄습니다」 오류', async () => {
    // 앞 시험이 예제를 열지 못하고 끝났어도 이 시험부터는 따로 선다(고치기 전 돌림에서 앞 실패가 뒤 셋으로 번졌다)
    if (!app.doc) await openSampleBy(button('.start .start-actions button', '예제 열기'));
    for (const how of ['messageerror', 'workerside'] as const) {
      toasts().replaceChildren();
      mode.check = how;
      try {
        app.runInterference();
        const w = lastCheck();
        await vi
          .waitFor(
            () => {
              if (app.doc!.interference?.running !== false) throw new Error(`${how}: 검사 중에 남음`);
            },
            { timeout: LIMIT_MS, interval: 10 },
          )
          .catch(() => undefined);
        expect([how, app.doc!.interference?.running, app.doc!.interference?.error, w.terminated]).toEqual([how, false, CHECK_STOPPED, true]);
        await settle();
        expect([how, alerts().some((t) => t.includes(CHECK_STOPPED))]).toEqual([how, true]);
      } finally {
        mode.check = 'body';
        app.clearInterference();
      }
    }
  }, 15_000);

  it('A5 간섭 검사 요청을 보내지 못해도(큰 메시를 복제하다 막힘) 던지지 않고 그 글로 오류', () => {
    mode.postThrows = true;
    let thrown: unknown;
    try {
      app.runInterference();
    } catch (e) {
      thrown = e;
    } finally {
      mode.postThrows = false;
    }
    const st = app.doc!.interference;
    // 267차: 복제 실패(메모리) 까닭은 영어 원문이 아니라 알기 쉬운 메모리 글(protocol.ts failReason — lowmem267)
    expect([thrown, st?.running, st?.error, lastCheck().terminated]).toEqual([undefined, false, '메모리가 모자랍니다. 다른 탭을 닫고 다시 해 보십시오.', true]);
    app.clearInterference();
  });

  it('지금도 지키는 길(A2·A6·M2): 다른 파일을 연 뒤 온 옛 응답(해석·간섭 검사)은 버린다', async () => {
    // 간섭 검사를 붙잡아 둔 채(응답 없음)
    mode.check = 'hold';
    app.runInterference();
    mode.check = 'body';
    const cw = lastCheck();
    const checkId = cw.got[0]!.id;
    // 해석도 붙잡아 둔 채 머리 줄 「예제 열기」(앞 해석은 취소 — 워커를 끝냄)
    const docA = app.doc;
    mode.parse = 'hold';
    let okA: boolean | undefined;
    void app.openFile(fileOf('slow.stp', SAMPLE)).then((v) => (okA = v));
    const held = (): FakeWorker | undefined => FakeWorker.made.find((w) => w.got.some((m) => m.type === 'parse' && m.name === 'slow.stp'));
    try {
      await vi.waitFor(
        () => {
          if (!held()) throw new Error('해석 요청이 아직 없음');
        },
        { timeout: LIMIT_MS, interval: 10 },
      );
    } finally {
      mode.parse = 'body';
    }
    const pw = held()!;
    const parseId = pw.got.find((m) => m.type === 'parse' && m.name === 'slow.stp')!.id;
    toasts().replaceChildren();
    await openSampleBy(button('.title-actions button', '예제 열기'));
    const docB = app.doc!;
    expect([okA, docB !== docA, pw.terminated, cw.terminated]).toEqual([false, true, true, true]);
    // 옛 응답을 처리기에 바로 넣어 본다(브라우저는 끝낸 워커의 메시지를 건네지 않지만)
    pw.onmessage?.({ data: { id: parseId, type: 'progress', fraction: 0.5, stage: '늦은 단계' } });
    pw.onmessage?.({ data: { id: parseId, type: 'error', message: 'late' } });
    pw.onmessage?.({ data: { id: parseId, type: 'done', result: RESULT } });
    cw.onmessage?.({ data: { id: checkId, type: 'done', result: { pairs: [], tested: 0, ms: 0 } } });
    cw.onmessage?.({ data: { id: checkId, type: 'error', message: 'late' } });
    await settle();
    expect([app.doc === docB, app.loading, inner.client.busy, docB.interference, errors().length]).toEqual([true, null, false, undefined, 0]);
  }, 15_000);

  it('처음부터 잡히지 않은 약속 거부·예외가 없다(워커 본문의 처리기 거부 포함)', () => {
    expect(uncaught).toEqual([]);
  });
});
