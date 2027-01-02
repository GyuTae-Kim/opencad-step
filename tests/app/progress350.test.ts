// @vitest-environment jsdom
/**
 * 350차(진행 표시 정확성 감사 — NC 339차와 같은 주제, 리드가 적어 둔 기준): 사용자를 기다리게 하는 일의 진행 표시(여는 중 덮개의 진행 막대 aria-valuenow·
 * aria-valuetext·막대 폭·백분율 자리·단계 칸, 상태 막대 문서 칸, 간섭 검사 수, 속성 탭 적분 수)가 ① 같은 일 안에서 뒤로 가지 않고 ② 끝에 100%(다 됨)를 보이고
 * 거두며(머묾은 그 길이를 적음) ③ 길이를 모르면 값 없는 막대(aria-valuenow 없음)·정해진 % 없이 ④ 같은 값을 다시 쓰지 않고(값이 실제로 바뀐 칸만) ⑤ 단계 글이 지금 단계와 맞는지.
 * - 1부 소스 글: 진행 꼴 파일 11·aria-valuenow 파일 2·바쁨 줄 5(리드 셈), 350차 고침의 근거 원문(.runtime/r350/progress.md 진행 표 P1~P12).
 * - 2부 실제 앱(StepApp — jsdom, 실제 코어·가짜 WebGL2): 해석 워커는 가짜(시험이 진행 알림을 차례로 보낸다), 주소 받기는 가짜 fetch(몸통 조각을 시험이 넘긴다 —
 *   remain248 꼴), 첫 문서의 코어 조각은 시험이 쥐었다가 가짜 시계로 5,000 ms 뒤에 넘긴다(머묾 길이), 묶어 그리기 조각 기다림(holdUpload)은 0/1을 알린 채 둔다.
 *   일 다섯(로컬 첫 문서·주소 크기 앎·주소 크기 모름·여러 파일 둘·같은 일 다시 — 다시 삼각화)마다 덮개·상태 막대를 MutationObserver로 보고 알림마다 적는다.
 * - 3부 일 셋: 간섭 검사(가짜 검사 워커 — 쌍 찾기·겹친 부피), 겹친 압축(ZIP 안 .stp.gz — 해석 일 parseStepFile의 진행 되부름), 질량 속성 적분 수(패널 — physpanel 꼴).
 * 어긴 것 목록 전체를 메시지로 낸다. ci-guard 5번(앱이 기다리지 않고 받는 조각은 먼저)·13번(기다림은 조건과 마감)·18·19번(가짜는 파일 끝에 되돌림 — 앱 시계는 setupFiles).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { Fmt } from '../../src/app/display';
import { applyDocProps, createDoc, type StepDoc } from '../../src/app/doc';
import { stageLabel } from '../../src/app/format';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { Panel, type PanelHost } from '../../src/app/panel';
import * as PHYS from '../../src/app/propsview';
import { sampleStepText } from '../../src/app/sample';
import { stepToSceneDeferred } from '../../src/scene';
import { cube, cylinder, StepText } from '../stepText';
import { makeZip } from '../zipText';
import { fake2d, fakeGL } from './fakeview';

/** 코어 조각을 쥐는 문(hold — 첫 문서만)과 부른 수, 묶어 그리기 조각 기다림(holdUpload)을 부른 수와 그 끝 */
const hooks = vi.hoisted(() => ({ hold: null as Promise<void> | null, calls: 0, held: 0, end: null as (() => void) | null }));
vi.mock('../../src/app/core', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../src/app/core')>();
  return {
    ...real,
    loadViewerCore: () => {
      hooks.calls++;
      const h = hooks.hold;
      return h ? h.then(() => real.loadViewerCore()) : real.loadViewerCore();
    },
  };
});
vi.mock('../../src/app/upload', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../src/app/upload')>();
  return {
    ...real,
    // 조각을 받는 동안 한 번에 올리는 장면을 미루는 길(코어 mergingState 'loading') — 0/1을 알리고 끝은 시험이 부른다
    holdUpload: (_v: unknown, onProgress: (done: number, total: number) => void) => {
      hooks.held++;
      hooks.end = () => onProgress(1, 1);
      onProgress(0, 1);
    },
  };
});

const ROOT = join(__dirname, '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
/** dir 아래 .ts 전부(저장소 기준 경로, 이름 차례) */
function tsFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir))
    .sort()
    .flatMap((n) => (statSync(join(ROOT, dir, n)).isDirectory() ? tsFiles(`${dir}/${n}`) : n.endsWith('.ts') ? [`${dir}/${n}`] : []));
}
const APP = 'src/app/app.ts';

const SAMPLE = new TextEncoder().encode(sampleStepText());
const LIMIT_MS = 5_000;

describe('350차 1부 소스 글: 진행 꼴 자리(리드 셈)와 고침 근거', () => {
  it('진행 꼴 파일 29(630차: 기어의 이 찾기 gearmesh.ts — 그 묶음에 수, 629차: O링 자리 찾기 gland.ts — 그 묶음에 수, 625차: 정보를 지운 STEP을 다시 열어 확인하는 scrubjob.ts — 그 상자에 백분율, 623차: 이어 움직일 때의 손 linkpinch.ts — 같은 칸에 백분율, 619차: 손이 끼일 데 pinch.ts — 그 칸에 백분율, 616차: 빼는 차례 pullout.ts · pullplan.ts — 그 묶음에 백분율, 615차: 칠할 넓이 coat.ts — 그 묶음에 백분율, 614차: 상자에 담기 pack.ts — 그 묶음에 백분율, 612차: 덜 고이는 자세 drain.ts — 그 묶음에 백분율, 611차: 용접 토치 torch.ts — 그 칸에 백분율, 609차: 조일 공구 wrench.ts — 그 칸에 「3 / 12」, 555차: 파일 잇기 bundle.ts·join.ts, 582차: 조립한 방향으로 떼는 셈 unmake.ts — 분해 막대의 단계 글 자리에 백분율, 591차: 끼움 찾기 fits.ts — 묶음에 「3 / 12」, 593차: 체결 부품 찾기 fasten.ts — 같은 묶음 꼴, 603차: 용접할 이음 찾기 weld.ts — 같은 묶음 꼴)·aria-valuenow 파일 2(해석 진행 막대 + 손잡이 separator — 셈 밖)·바쁨 줄 5, 고침 여섯의 근거 원문', () => {
    const bad: string[] = [];
    const src = tsFiles('src').map((f): [string, string] => [f, read(f)]);
    const prog = src.filter(([, t]) => /aria-valuenow|progressbar|<progress|setBusy\(|setProgress|onProgress/.test(t)).map(([f]) => f);
    const now = src.filter(([, t]) => t.includes('aria-valuenow')).map(([f]) => f);
    const busy = src.reduce((n, [, t]) => n + t.split('\n').filter((l) => /setBusy\(|setProgress\(|\bbusy\(/.test(l)).length, 0);
    if (prog.length !== 29) bad.push(`진행 꼴 파일 ${prog.length}: ${prog.join(' ')}`);
    if (now.join(' ') !== 'src/app/app.ts src/app/resize.ts') bad.push(`aria-valuenow 파일: ${now.join(' ')}`);
    if (busy !== 5) bad.push(`바쁨 줄 ${busy}`);
    const PROOF: [id: string, file: string, re: RegExp][] = [
      ['P2 ① 받기 몫', APP, /const READ_SHARE = 0\.3;/],
      ['P2 ① 해석은 받기 뒤', APP, /fraction: base \+ f \* \(1 - base\), stage: stageLabel\(stage\)/],
      ['P3 ③ 크기 모름', APP, /fraction: fraction \* base, stage: stageLabel\(got \? '받기' : stage\), amount: got \? stage\.slice\(3\) : undefined, unknown: !fraction/],
      ['P3 ③ 값 없는 막대', APP, /const now = l\.unknown \? null : String\(Math\.round\(l\.fraction \* 100\)\);/],
      ['P1 ④ 값이 바뀔 때만', APP, /if \(bar\.getAttribute\('aria-valuenow'\) !== now\) \{/],
      ['P1 ④ 백분율 자리는 값 글과 함께(화면 글과 견주지 않음 — pagetranslate276 (라))', APP, /if \(\(bar\.getAttribute\('aria-valuetext'\) \?\? ''\) !== pct\) \{\n\s*this\.busyPct\.textContent = pct;/],
      ['P1 ④ 상태 막대', APP, /if \(!l \|\| !was \|\| l\.name !== was\.name \|\| \(l\.unknown \? l\.amount : fmtPercent\(l\.fraction\)\) !== \(was\.unknown \? was\.amount : fmtPercent\(was\.fraction\)\)\) this\.updateStatus\(\);/],
      ['P9 ③ 조각 기다림', APP, /Number\.isNaN\(this\.upload\) \? '화면에 올리는 중' :/],
      ['P5 ① 겹친 압축', 'src/archive.ts', /onProgress: part\(plain\.length \? 1 : 0\.5\)/],
      ['P10 ④ 적분 수', 'src/app/propsview.ts', /if \(v && t !== said\) v\.textContent = said = t;/],
    ];
    for (const [id, f, re] of PROOF) if (!re.test(read(f))) bad.push(`근거 원문 없음 ${id}: ${f} ${re}`);
    expect(bad, `어긴 것 ${bad.length}:\n${bad.join('\n')}`).toEqual([]);
  });
});

/** 해석·검사 워커 대신(화면 쪽): 받은 요청만 적고 소식은 시험이 손으로 보낸다(표면 요청만 곧바로 빈 답) */
class FakeWorker {
  static parse: { w: FakeWorker; id: number; name: string } | null = null;
  static parses = 0;
  static check: { w: FakeWorker; id: number } | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  readonly kind: 'parse' | 'check';
  constructor(_url: unknown, opts?: { name?: string }) {
    this.kind = opts?.name?.includes('check') ? 'check' : 'parse';
  }
  postMessage(m: { id: number; type: string; name?: string }): void {
    if (this.kind === 'check') FakeWorker.check = { w: this, id: m.id };
    else if (m.type === 'parse') {
      FakeWorker.parses++;
      FakeWorker.parse = { w: this, id: m.id, name: m.name ?? '' };
    } else if (m.type === 'surfaces') queueMicrotask(() => this.emit({ id: m.id, type: 'surfaces', data: null }));
  }
  emit(data: unknown): void {
    this.onmessage?.({ data });
  }
  terminate(): void {}
}

/** 앱이 쓰는 꼴만 가진 파일(jsdom File에는 arrayBuffer가 없다 — cancel346과 같음) */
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

type Read = { done: boolean; value?: Uint8Array };
/** 가짜 주소 받기(remain248 꼴): 몸통 읽기를 시험이 조각마다 넘긴다. total이 없으면 content-length 머리 없음(받은 양만) */
function feed(total: number | null) {
  const waiting: ((r: Read) => void)[] = [];
  const res = {
    ok: true,
    status: 200,
    headers: { get: (k: string): string | null => (k.toLowerCase() === 'content-length' && total ? String(total) : null) },
    body: { getReader: () => ({ read: () => new Promise<Read>((r) => waiting.push(r)) }) },
  };
  return {
    res,
    ready: (): boolean => waiting.length === 1,
    push: (n: number | null): void => waiting.shift()!(n === null ? { done: true } : { done: false, value: new Uint8Array(n) }),
  };
}

/** 덮개·상태 막대에서 보는 칸 */
interface Snap {
  hidden: boolean;
  now: string | null;
  text: string | null;
  width: string;
  pct: string;
  stage: string;
  name: string;
  title: string;
  status: string;
}

/** 닫힌 입체 둘(질량 속성 — physpanel과 같은 꼴) */
function twoParts(): Uint8Array {
  const w = new StepText();
  const mm = w.context('mm');
  const root = w.product('asm', [w.ax2([0, 0, 0])], mm, 'SHAPE_REPRESENTATION');
  w.place(root, w.product('cyl', [cylinder(w, 5, 20)], mm), w.ax2([0, 0, 0]), 'c');
  w.place(root, w.product('box', [cube(w, 10).solid], mm), w.ax2([40, 0, 0]), 'b');
  return w.bytes();
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;

describe('350차 2·3부 실제 앱: 진행 표시는 뒤로 가지 않고, 끝에 100%를 보이고 거두며, 모르면 값 없이, 같은 값을 다시 쓰지 않고, 단계 글이 맞다', () => {
  let root: HTMLElement;
  let app: StepApp;
  const saved = { worker: g.Worker, getContext: HTMLCanvasElement.prototype.getContext, rect: Element.prototype.getBoundingClientRect, ro: g.ResizeObserver, mm: g.matchMedia };
  const inner = (): { firstFile(files: File[]): File | undefined; panel: { el: HTMLElement; setTab(t: 'tree'): void } } => app as unknown as { firstFile(files: File[]): File | undefined; panel: { el: HTMLElement; setTab(t: 'tree'): void } };
  const q = (s: string): HTMLElement => root.querySelector<HTMLElement>(s)!;
  const until = (what: string, ok: () => boolean, timeout = LIMIT_MS): Promise<void> =>
    vi.waitFor(
      () => {
        if (!ok()) throw new Error(what);
      },
      { timeout, interval: 5 },
    );
  const snap = (): Snap => {
    const bar = q('.busy-bar');
    const name = q('.busy-name');
    return {
      hidden: q('.busy').hidden === true,
      now: bar.getAttribute('aria-valuenow'),
      text: bar.getAttribute('aria-valuetext'),
      width: q('.busy-fill').style.width,
      pct: q('.busy-pct').textContent ?? '',
      stage: q('.busy-stage').textContent ?? '',
      name: name.textContent ?? '',
      title: name.getAttribute('title') ?? '',
      status: q('.status-doc').textContent ?? '',
    };
  };
  /** 바뀜 기록 하나가 건드린 칸 */
  const slotOf = (r: MutationRecord): keyof Snap | null => {
    const el = r.target.nodeType === 1 ? (r.target as Element) : r.target.parentElement;
    if (!el) return null;
    if (r.type === 'attributes') {
      if (el.matches('.busy-bar')) return r.attributeName === 'aria-valuenow' ? 'now' : r.attributeName === 'aria-valuetext' ? 'text' : null;
      if (el.matches('.busy-fill')) return r.attributeName === 'style' ? 'width' : null;
      if (el.matches('.busy-name')) return r.attributeName === 'title' ? 'title' : null;
      return el.matches('.busy') && r.attributeName === 'hidden' ? 'hidden' : null;
    }
    const c = el.closest('.busy-name, .busy-stage, .busy-pct, .status-doc');
    return c ? ({ 'busy-name': 'name', 'busy-stage': 'stage', 'busy-pct': 'pct', 'status-doc': 'status' } as const)[c.classList[0] as 'busy-name'] : null;
  };

  /** 일 하나의 기록: 알림마다 칸 값(rows), 같은 값을 다시 쓴 칸(same), 바뀔 때마다 [값, 숨김, 단계](seq) */
  class Rec {
    readonly rows: { step: string; s: Snap }[] = [];
    readonly same: string[] = [];
    readonly seq: { now: string | null; hidden: boolean; stage: string }[] = [];
    readonly bad: string[] = [];
    private got: MutationRecord[] = [];
    private last: Snap;
    private readonly mo: MutationObserver;
    constructor(readonly job: string) {
      this.mo = new MutationObserver((rs) => {
        this.got.push(...rs);
        const s = snap();
        this.seq.push({ now: s.now, hidden: s.hidden, stage: s.stage });
      });
      const opts = { subtree: true, childList: true, characterData: true, attributes: true };
      this.mo.observe(q('.busy'), opts);
      this.mo.observe(q('.status-doc'), opts);
      this.last = snap();
    }
    /** 알림 하나 뒤: 칸 값을 적고, 건드렸는데 값이 그대로인 칸(④)·단계 글(⑤ — want가 있으면) */
    step(name: string, want?: string): Snap {
      // 알림 바로 뒤 거둔 기록은 되부름으로 가지 않는다 — 그 값도 차례(seq)에 넣는다
      const rs = this.mo.takeRecords();
      this.got.push(...rs);
      const s = snap();
      if (rs.length) this.seq.push({ now: s.now, hidden: s.hidden, stage: s.stage });
      const touched = new Set(this.got.map(slotOf).filter((k): k is keyof Snap => k !== null));
      for (const k of touched) if (s[k] === this.last[k]) this.same.push(`④ ${this.job} · ${name}: ${k} 「${String(s[k])}」를 같은 값으로 다시 씀`);
      if (want !== undefined && s.stage !== `${want}…`) this.bad.push(`⑤ ${this.job} · ${name}: 단계 칸 「${s.stage}」 — 「${want}…」여야`);
      this.got = [];
      this.rows.push({ step: name, s });
      this.last = s;
      return s;
    }
    /** ① 보이는 동안 값이 뒤로 간 곳·② 끝(마지막으로 보인 값 100 뒤 거둠)·④ 모아 돌려준다 */
    judge(): string[] {
      this.mo.disconnect();
      const out = [...this.bad];
      let top = -1;
      for (const e of this.seq) {
        if (e.hidden || e.now === null) continue;
        const n = Number(e.now);
        if (n < top) out.push(`① ${this.job}: 진행 값이 ${top} → ${n}(단계 「${e.stage}」)로 뒤로 감`);
        top = Math.max(top, n);
      }
      const shown = this.seq.filter((e) => !e.hidden);
      const end = this.rows.at(-1)?.s;
      // 510차: 끝의 코어 기다림은 값 없는 모름 꼴이라 마지막으로 보인 「값」을 본다
      const last = shown.filter((e) => e.now !== null).at(-1)?.now;
      if (!end?.hidden || last !== '100') out.push(`② ${this.job}: 마지막으로 보인 값 ${last ?? '(없음)'} · 덮개 거둠 ${end?.hidden}`);
      return [...out, ...this.same];
    }
  }

  let lastParse = 0;
  const nextParse = async (what: string): Promise<{ w: FakeWorker; id: number; name: string }> => {
    await until(`${what}: 해석 요청이 워커에 닿지 않음`, () => (FakeWorker.parse?.id ?? 0) > lastParse);
    lastParse = FakeWorker.parse!.id;
    return FakeWorker.parse!;
  };
  /** 해석 단계 알림을 차례로 보내고(워커 60 ms 나눔 꼴 — 같은 값 되풀이 하나 포함) 끝(같은 해석 함수의 결과)을 보낸다 */
  async function parse(rec: Rec, steps: [fraction: number, stage: string][]): Promise<void> {
    const p = await nextParse(rec.job);
    for (const [f, s] of steps) {
      p.w.emit({ id: p.id, type: 'progress', fraction: f, stage: s });
      rec.step(`해석 ${s} ${f}`, stageLabel(s));
    }
    const result = await parseStepFile(p.name, SAMPLE.slice());
    packSceneNormals(result.scene);
    p.w.emit({ id: p.id, type: 'done', result });
  }
  /** 덮개가 걷힐 때까지(문서가 보임) */
  async function ended(rec: Rec): Promise<void> {
    await until(`${rec.job}: 덮개가 걷히지 않음`, () => q('.busy').hidden && !app.loading);
    rec.step('끝');
  }
  /** 주소 받기 조각들(받기 고리는 앞 진행에서 80 ms가 지나야 넘긴다 — 시계를 부를 때마다 100 ms씩, remain248 꼴) */
  async function download(rec: Rec, total: number | null, chunks: number[]): Promise<void> {
    const f = feed(total);
    vi.stubGlobal('fetch', vi.fn(async () => f.res));
    const opened = app.openUrl(`files/${rec.job.length}.stp`);
    await until(`${rec.job}: 받기 고리가 첫 조각을 기다리지 않음`, () => !!q('.busy-stage').textContent && f.ready());
    // 511차: 첫 응답 전에도 받는 중 — 모름 꼴(값·값 글·백분율 자리 없음, 상태 막대는 단계 글만). 전에는 「파일 읽는 중」 0%에 멈춰 있었다
    const s = rec.step('보임', '파일 받는 중');
    const unknown = [s.now, s.text, s.pct, s.status];
    if (JSON.stringify(unknown) !== JSON.stringify([null, null, '', '파일 받는 중'])) rec.bad.push(`⑤ ${rec.job} 첫 응답 전: ${JSON.stringify(unknown)} — 모름 꼴이어야(511차)`);
    let t = performance.now();
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => (t += 100));
    for (const n of chunks) {
      f.push(n);
      await until(`${rec.job}: 다음 조각을 기다리지 않음`, () => f.ready());
      rec.step(`받기 ${n}`, '파일 받는 중');
    }
    f.push(null);
    await parse(rec, [
      [0, '읽기'],
      [0.5, '삼각화'],
      [1, '완료'],
    ]);
    clock.mockRestore();
    vi.unstubAllGlobals();
    await ended(rec);
    expect(await opened).toBe(true);
  }

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(valuetext342와 같은 목록)
    await import('opencad-viewer3d/mergegl');
    await import('opencad-viewer3d/pickpreview');
    await import('../../src/app/viewerkit');
    await import('../../src/app/tangent');
    await import('../../src/app/export');
    await import('../../src/app/selink');
    await import('../../src/app/explodebar');
    await import('../../src/app/sample');
    await import('../../src/facesurf');
    g.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
    g.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
    g.Worker = FakeWorker;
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
    history.replaceState(null, '', '/');
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    await app.start();
  });

  afterAll(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    closeMenu();
    closeDialog();
    root.remove();
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
    hooks.hold = null;
    hooks.end = null;
  });

  it('(나) 여는 일 다섯 — 로컬 첫 문서(코어 5,000 ms 늦음)·주소 크기 앎·주소 크기 모름·여러 파일 둘·같은 일 다시(다시 삼각화): ①~⑤, 묶어 그리기 조각 기다림 ③', async () => {
    const bad: string[] = [];
    const PARSE: [number, string][] = [
      [0, '읽기'],
      [0.05, '구조'],
      [0.1, '삼각화'],
      [0.5, '삼각화'],
      // 워커는 단계가 같으면 60 ms마다(면 64개마다 셈) — 정수 백분율이 그대로인 알림이 잇달아 온다(50.2% → 값 50 그대로)
      [0.502, '삼각화'],
      [0.95, '삼각화'],
      [1, '완료'],
    ];

    // J1 로컬 파일 — 첫 문서: 해석이 끝난 뒤 코어 조각이 5,000 ms 늦게 오면 그동안 값 없는 「화면에 올리는 중」(510차)
    let release = (): void => {};
    hooks.hold = new Promise<void>((r) => (release = r));
    const c0 = hooks.calls;
    const j1 = new Rec('J1 로컬 첫 문서');
    const o1 = app.openFile(fileOf('first.stp', SAMPLE), false);
    await until('J1 첫 단계 글', () => q('.busy-stage').textContent === '파일 읽는 중…');
    j1.step('보임', '파일 읽는 중');
    await parse(j1, PARSE);
    await until('J1: 해석 끝 뒤 코어 조각을 기다리지 않음', () => hooks.calls >= c0 + 2 && q('.busy-stage').textContent === '화면에 올리는 중…');
    j1.step('해석 끝 — 코어 조각 기다림', '화면에 올리는 중');
    vi.useFakeTimers();
    await vi.advanceTimersByTimeAsync(5_000);
    const stay = j1.step('코어 조각 기다림 5,000 ms(가짜 시계)', '화면에 올리는 중');
    vi.useRealTimers();
    // 510차: 코어를 받는 동안은 모름 꼴(값·값 글·백분율 자리 없음, 상태 막대는 단계 글만) — 전에는 100%에 머물렀다
    const bar = q('.busy-bar');
    const unknown = [stay.hidden, stay.now, bar.getAttribute('aria-valuetext'), q('.busy-pct').textContent, q('.busy-fill').style.width, q('.status-doc').textContent];
    if (JSON.stringify(unknown) !== JSON.stringify([false, null, null, '', '2%', '화면에 올리는 중'])) bad.push(`② J1 코어 기다림: ${JSON.stringify(unknown)} — 모름 꼴이어야(510차)`);
    hooks.hold = null;
    release();
    await ended(j1);
    expect(await o1).toBe(true);
    bad.push(...j1.judge());
    // P9 ③: 묶어 그리기 조각을 기다리는 동안(0/1 — 길이 모름) 상태 막대는 백분율 없이
    const hold = q('.status-doc').textContent ?? '';
    if (hooks.held < 1 || !hold.includes('화면에 올리는 중') || /화면에 올리는 중 \d+%/.test(hold)) bad.push(`③ P9 조각 기다림(부름 ${hooks.held}): 상태 막대 「${hold}」 — 백분율 없이 「화면에 올리는 중」이어야`);
    hooks.end?.();
    if (q('.status-doc').textContent?.includes('화면에 올리는 중')) bad.push('② P9: 조각 기다림 끝 뒤에도 「화면에 올리는 중」');

    // J2 주소 — 크기 앎: 받기는 앞 몫, 해석은 그 뒤(뒤로 가지 않음)
    const j2 = new Rec('J2 주소 크기 앎');
    await download(j2, 300_000, [50_000, 100_000, 150_000]);
    bad.push(...j2.judge());

    // J3 주소 — 크기 모름: 받는 동안 값 없는 막대(aria-valuenow 없음)·상태 막대는 받은 양(정해진 % 없음)
    const j3 = new Rec('J3 주소 크기 모름');
    await download(j3, null, [50_000, 50_000]);
    for (const { step, s } of j3.rows.filter((r) => r.step.startsWith('받기 '))) {
      if (s.now !== null) bad.push(`③ J3 ${step}: aria-valuenow 「${s.now}」 — 크기를 모르면 없어야`);
      if (/\d\s*%/.test(s.status) || /\d\s*%/.test(s.pct)) bad.push(`③ J3 ${step}: 정해진 % — 상태 막대 「${s.status}」·백분율 자리 「${s.pct}」`);
      if (s.text !== s.pct) bad.push(`③ J3 ${step}: 값 글 「${s.text}」 — 보이는 받은 양 「${s.pct}」이어야(342차)`);
    }
    bad.push(...j3.judge());

    // J4 여러 파일 둘: 이름으로 열 만한 첫 파일 하나만 한 작업(해석 요청 하나)
    const j4 = new Rec('J4 여러 파일 둘');
    const n4 = FakeWorker.parses;
    const pick = inner().firstFile([fileOf('two-a.stp', SAMPLE), fileOf('two-b.txt', new Uint8Array(4))]);
    const o4 = app.openFile(pick!, false);
    await until('J4 첫 단계 글', () => q('.busy-stage').textContent === '파일 읽는 중…');
    j4.step('보임', '파일 읽는 중');
    await parse(j4, PARSE);
    await ended(j4);
    expect(await o4).toBe(true);
    if (FakeWorker.parses - n4 !== 1 || app.doc?.name !== 'two-a.stp') bad.push(`J4: 해석 요청 ${FakeWorker.parses - n4}번 · 연 문서 ${app.doc?.name}`);
    bad.push(...j4.judge());

    // J5 같은 일 다시(다시 삼각화 — 같은 파일을 다시 읽음): 앞 끝(100%)이 아니라 0부터
    const j5 = new Rec('J5 다시 삼각화');
    app.setDisplay({ quality: 'fine' });
    // 숨었던 카드는 빈 단계 칸을 한 번 그린 뒤 첫 글(157차)
    await until('J5 첫 단계 글', () => !q('.busy').hidden && q('.busy-stage').textContent === '파일 읽는 중…');
    j5.step('보임', '파일 읽는 중');
    await parse(j5, PARSE);
    await ended(j5);
    const first = j5.seq.find((e) => !e.hidden)?.now;
    if (first !== '0') bad.push(`① J5: 다시 하기의 첫 값 ${first} — 0부터여야(앞 결과 100에서 시작하면 내려감)`);
    bad.push(...j5.judge());

    expect(bad, `어긴 것 ${bad.length}:\n${bad.join('\n')}`).toEqual([]);
  });

  it('간섭 검사(가짜 검사 워커): 쌍 찾기·겹친 부피 단계마다 수는 뒤로 가지 않고, 끝 수(N / N) 뒤 진행 줄을 거두며, 같은 수를 다시 쓰지 않고, 단계 글이 맞다', async () => {
    const bad: string[] = [];
    // 351차(시험 격리): 앞 시험(여는 일 다섯)이 연 문서에 기대지 않게 — 문서가 없으면(이 시험 하나만 돌리거나 차례를 섞으면) 예제를 연다(-t로 이 시험만 돌리면 d가 null이었다)
    if (!app.doc) {
      const o = app.openFile(fileOf('check.stp', SAMPLE), false);
      const p = await nextParse('간섭 준비');
      const result = await parseStepFile(p.name, SAMPLE.slice());
      packSceneNormals(result.scene);
      p.w.emit({ id: p.id, type: 'done', result });
      expect(await o).toBe(true);
    }
    const d = app.doc!;
    inner().panel.setTab('tree');
    const ids = d.scene.meshes.slice(0, 2).map((m) => m.id);
    if (ids.length < 2) bad.push(`시험 차림: 예제 메시 ${ids.length}`);
    app.runInterference();
    await until('간섭 검사 요청이 검사 워커에 닿지 않음', () => !!FakeWorker.check);
    const c = FakeWorker.check!;
    const panel = inner().panel.el;
    const line = (): HTMLElement | null => [...panel.querySelectorAll<HTMLElement>('p.hint')].find((p) => /검사 중…|계산 중…/.test(p.textContent ?? '')) ?? null;
    const got: MutationRecord[] = [];
    const mo = new MutationObserver((rs) => got.push(...rs));
    mo.observe(panel, { subtree: true, childList: true, characterData: true });
    let was = line()?.textContent ?? null;
    const pair = { a: ids[0]!, b: ids[1]!, count: 2, trisA: [0], trisB: [0] };
    const STEPS: [what: string, data: Record<string, unknown>, want: string | null][] = [
      ['찾기 0/6', { type: 'progress', done: 0, total: 6 }, '검사 중… 0 / 6'],
      ['찾기 3/6', { type: 'progress', done: 3, total: 6 }, '검사 중… 3 / 6'],
      ['찾기 6/6', { type: 'progress', done: 6, total: 6 }, '검사 중… 6 / 6'],
      ['쌍', { type: 'pairs', result: { pairs: [pair], tested: 6, ms: 1 } }, '겹친 부피 계산 중…'],
      ['부피 0/1', { type: 'progress', done: 0, total: 1, phase: 'volume' }, '겹친 부피 계산 중… 0 / 1'],
      ['부피 1/1', { type: 'progress', done: 1, total: 1, phase: 'volume' }, '겹친 부피 계산 중… 1 / 1'],
      ['끝', { type: 'done', result: { pairs: [{ ...pair, volume: 1, volumeErr: 0 }], tested: 6, ms: 1, volumes: { done: 1, left: 0, ms: 1 } } }, null],
    ];
    let top = -1;
    let phase = '';
    for (const [what, data, want] of STEPS) {
      c.w.emit({ id: c.id, ...data });
      got.push(...mo.takeRecords());
      const el = line();
      const text = el?.textContent ?? null;
      if (text !== want) bad.push(`⑤ 간섭 ${what}: 진행 줄 「${text}」 — 「${want}」여야`);
      const touched = !!el && got.some((r) => el.contains(r.target) || r.target === el);
      if (touched && text === was) bad.push(`④ 간섭 ${what}: 진행 줄 「${text}」를 같은 글로 다시 씀`);
      const m = /^(.*?) (\d+) \/ \d+$/.exec(text ?? '');
      if (m) {
        if (m[1] !== phase) [phase, top] = [m[1]!, -1];
        if (Number(m[2]) < top) bad.push(`① 간섭 ${what}: 수가 ${top} → ${m[2]}로 뒤로 감`);
        top = Math.max(top, Number(m[2]));
      }
      got.length = 0;
      was = text;
    }
    mo.disconnect();
    expect(bad, `어긴 것 ${bad.length}:\n${bad.join('\n')}`).toEqual([]);
  });

  it('겹친 압축(ZIP 안 .stp.gz — 해석 일의 진행 되부름): 겹이 바뀌어도 「압축 풀기」 진행이 뒤로 가지 않고 해석으로 이어진다', async () => {
    // 64 KiB 넘는 압축 바이트가 겹마다 여러 번 진행을 알리게 — STEP 머리 + 무작위 글(압축이 잘 되지 않음, 같은 씨앗)
    let x = 350;
    const ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    const noise = Array.from({ length: 5000 }, () =>
      Array.from({ length: 64 }, () => {
        x = (Math.imul(x, 1103515245) + 12345) >>> 0;
        return ALPHA[x >>> 26];
      }).join(''),
    );
    const text = sampleStepText().replace('DATA;', `/* ${noise.join('\n')} */\nDATA;`);
    const zip = makeZip([{ name: 'nested/a.stp.gz', data: new Uint8Array(gzipSync(new TextEncoder().encode(text))) }]);
    const seen: [number, string][] = [];
    await parseStepFile('nested.zip', zip, (f, s) => seen.push([f, s])).catch(() => undefined);
    const bad: string[] = [];
    const unpack = seen.filter(([, s]) => s === '압축 풀기');
    if (unpack.length < 6) bad.push(`시험 차림: 「압축 풀기」 알림 ${unpack.length}번(겹마다 여러 번이어야)`);
    let top = -1;
    for (const [f, s] of seen) {
      if (f < top) bad.push(`① 겹친 압축: ${top.toFixed(3)} → ${f.toFixed(3)}(${s})로 뒤로 감`);
      top = Math.max(top, f);
    }
    if (top !== 1) bad.push(`② 겹친 압축: 끝 값 ${top}`);
    expect(bad, `어긴 것 ${bad.length}:\n${bad.join('\n')}`).toEqual([]);
  });

  it('질량 속성 적분 수(속성 탭 — 앱은 250 ms마다 알림): 끝낸 입체 수가 그대로면 정확도 줄을 다시 쓰지 않고, 늘면 바꾸고, 다 되면 값 줄로', () => {
    const bad: string[] = [];
    const def = stepToSceneDeferred(twoParts(), { name: 'p.stp' });
    const job = def.props!;
    const doc: StepDoc = createDoc('p.stp', 1, { scene: def.scene, ms: 1, props: { tables: job.tables(), solids: job.total } });
    doc.density = 7850;
    const host = new Proxy({ measuring: false, measureKind: 'points', touch: false, fmt: new Fmt('mm'), isVisible: () => true, groups: () => [], setDensity: (v: number | null) => (doc.density = v) } as Record<string, unknown>, {
      get: (t, k) => (k in t ? t[k as string] : () => {}),
    }) as unknown as PanelHost;
    const panel = Object.assign(new Panel(host), { phys: PHYS });
    document.body.append(panel.el);
    panel.show(doc);
    panel.setTab('props');
    const acc = (): HTMLElement | null => panel.el.querySelector<HTMLElement>('.prop-row.pending.acc .v');
    const mo = new MutationObserver(() => {});
    mo.observe(panel.el, { subtree: true, childList: true, characterData: true });
    let was = acc()?.textContent ?? null;
    const tick = (what: string, finished: boolean, want: string | null): void => {
      applyDocProps(doc, { results: job.take(), done: job.done, total: job.total, finished, timedOut: 0, ms: 1 });
      panel.onProps();
      const v = acc();
      const text = v?.textContent ?? null;
      const touched = !!v && mo.takeRecords().some((r) => v.contains(r.target) || r.target === v);
      if (touched && text === was) bad.push(`④ 적분 ${what}: 정확도 줄 「${text}」를 같은 글로 다시 씀`);
      if (text !== want) bad.push(`⑤ 적분 ${what}: 「${text}」 — 「${want}」여야`);
      was = text;
    };
    tick('입체 0 그대로(조각 하나 — 큰 입체 적분 중)', false, '곡면 적분 계산 중(입체 0/2)');
    while (job.done < 1) job.run(0);
    tick('입체 1', false, '곡면 적분 계산 중(입체 1/2)');
    tick('입체 1 그대로', false, '곡면 적분 계산 중(입체 1/2)');
    job.run();
    tick('다 됨', true, null);
    mo.disconnect();
    panel.el.remove();
    expect(bad, `어긴 것 ${bad.length}:\n${bad.join('\n')}`).toEqual([]);
  });
});
