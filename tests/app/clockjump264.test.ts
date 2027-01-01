// @vitest-environment jsdom
/**
 * 264차(재발 막기): 탭 숨김·잠자기 뒤 시간 뜀 견딤 — 휴대폰에서 자주 겪는 「다른 앱 갔다 돌아옴·화면 꺼짐」(리드가 적어 둔 기준, SKP 266·NC 250차와 같은 주제).
 * 숨기면 그림(requestAnimationFrame)이 멈추고 돌아온 첫 그림의 시간 차이가 수 분, 쌓인 setTimeout이 몰아 돌고, performance.now는 잠자는 동안 멈추거나
 * 이어지며(브라우저마다), 사용자가 시계를 돌리면 Date.now가 앞·뒤로 뛴다.
 * (가) 숨긴 사이 끝났어야 할 일(여는 중 덮개 글 틈·새 문서 맞춰 보기·홈·질량 속성 맡기기)은 돌아와 한 번(보통 열기와 같은 수).
 * (나) 간격 판정: 3D 보기 오른쪽 누름이 걸린 채 1초 넘게 지나 온 contextmenu(Windows는 뗄 때 — 끌어 옮김·누른 채 숨김)를 글쇠(메뉴 키)로 읽지 않는다(264차 고침 F1),
 *     나무 줄 길게 누름은 보통대로, 짧게 누른 뒤 5분 숨겼다 돌아와 누른 짧은 누름은 길게 누름·거른 click이 아니다.
 * (다) 최근 문서: 시계를 하루 뒤·앞으로 돌려도 줄 글에 NaN·「-」 없음, 뒤로 돌린 뒤 연 파일이 8개 넘침 정리에서 곧바로 지워지지 않는다(F2).
 * (라) 쌓인 시계가 몰아 돌아도 거르기 늦춤은 한 번(마지막 값)·알림은 저마다 한 번 닫힘.
 * (마) 워커 계산의 시간 한도(질량 속성 적분·겹친 부피): 한 걸음 사이에 멈춘 틈(5분)이 들어도 한도로 끝내지 않는다 — 걸음 사이 0~1초(workclock.ts — F3),
 *     걸음마다 1.5초 걸리는 무거운 일은 전처럼 한도가 끊는다.
 * - 감사 표(README 개발 절 264차 문단·.runtime 표와 같은 id): src 전체 .ts의 시계 자리(rAF·performance.now()·Date.now()·사건 timeStamp)를 파일마다 세어 표와 같다 —
 *   표 밖 새 자리면 실패. 264차 고침 줄을 소스 글로 고정한다(ci-guard 12번 — 아래 파일의 그 줄을 바꾸면 이 시험도).
 * - 가짜 시계: vitest가 받는 이름(setTimeout·clearTimeout·performance·Date·requestAnimationFrame·cancelAnimationFrame)을 실행으로 보고 stderr 한 줄([r264]).
 *   실제 앱 쪽 숨김은 손으로 돌리는 그림 줄(rAF 가짜)·가짜 setTimeout·performance.now 덧셈으로 흉내 낸다(5분은 가짜 시간 — 실제로 기다리지 않는다). 가짜는 그 시험 끝에 거둔다.
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저(257~263차와 같은 목록). 13번: 기다림은 vi.waitFor(조건·상한)·마감 안 DOM 조용함·가짜 시간 마감 안 그림 돌리기뿐.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { Mesh3d } from 'opencad-viewer3d/types';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { HOLD_MENU_MS, touchPointerEvent } from '../../src/app/aim';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu, menuOpen } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { overlapVolumes } from '../../src/app/overlap';
import { errorText, type ParseOptions } from '../../src/app/protocol';
import { RECENT_MAX, recentTimeLabel, RecentStore, type RecentBackend, type RecentEntry } from '../../src/app/recent';
import { stepToScene, stepToSceneDeferred } from '../../src/scene';
import { cone, cube, cylinder, sphere, StepText } from '../stepText';
import { fake2d, fakeGL } from './fakeview';
import { fastApp } from './idle';

const ROOT = join(__dirname, '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
/** src 아래 .ts 전부(저장소 기준 경로, 이름 차례) */
function tsFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir))
    .sort()
    .flatMap((f) => (statSync(join(ROOT, dir, f)).isDirectory() ? tsFiles(`${dir}/${f}`) : f.endsWith('.ts') ? [`${dir}/${f}`] : []));
}
/** 줄머리 주석(/** … *\/·//)을 뺀 코드(244차 status244·252차 listeners252·263차 ime263과 같은 꼴) */
const codeOf = (t: string): string => t.replace(/^\s*\/\*[\s\S]*?\*\//gm, '').replace(/^\s*\/\/.*$/gm, '');
const SRC: [file: string, code: string][] = tsFiles('src').map((f) => [f, codeOf(read(f))]);
const codeAt = (file: string): string => SRC.find(([f]) => f === file)?.[1] ?? '';

const APP = 'src/app/app.ts';
const DOM = 'src/app/dom.ts';
const EBAR = 'src/app/explodebar.ts';
const EXB = 'src/app/exactbound.ts';
const EXD = 'src/app/exactdist.ts';
const INTF = 'src/app/interference.ts';
const JOB = 'src/app/job.ts';
const KSNAP = 'src/app/keysnap.ts';
const OVL = 'src/app/overlap.ts';
const RECENT = 'src/app/recent.ts';
const TREE = 'src/app/treeview.ts';
const PJOB = 'src/propsjob.ts';
const SCENE = 'src/scene.ts';
const WCLK = 'src/workclock.ts';
const CHK = 'src/worker/check.worker.ts';
const PRS = 'src/worker/parse.worker.ts';

// ───────────────────────── 감사 표 ─────────────────────────

/** 시계 자리(줄머리 주석을 뺀 코드의 부름 수): 264차 표 A(rAF 9줄 — 부름 10)·M(performance.now() 18)·D·M11(Date.now() 9 — 대체 7)·B(사건 timeStamp 6) */
const CLOCKS: [name: string, re: RegExp, want: Record<string, number>][] = [
  // 283차: 앱 하나(질량 속성 맡기 미룸을 다음 그림 뒤에 — 숨은 탭에서 시계로 헛돌지 않게, hiddentab283) 7 → 8
  // 288차: dom.ts 하나(hearLate — 알림 칸 마디를 한 번 그린 뒤 알리기: 다음 그림만 기다려 시계 뜀과 무관) 1 → 2
  ['requestAnimationFrame(', /\brequestAnimationFrame\(/g, { [APP]: 8, [DOM]: 2, [KSNAP]: 1, [TREE]: 1 }],
  // 562차: 투영도 워커 하나(진행 100 ms 거르기 — 뛰면 진행 글 한 번이 늦거나 이를 뿐) 18 → 19
  ['performance.now()', /\bperformance\.now\(\)/g, { [APP]: 6, [EXB]: 1, [EXD]: 2, [INTF]: 2, [JOB]: 2, [OVL]: 1, [PJOB]: 1, [SCENE]: 1, [CHK]: 1, 'src/worker/compare.worker.ts': 1, 'src/worker/mill.worker.ts': 1, 'src/worker/mold.worker.ts': 2, 'src/worker/move.worker.ts': 5, 'src/app/linkview.ts': 2, 'src/worker/fold.worker.ts': 1, 'src/worker/wrench.worker.ts': 1, 'src/worker/torch.worker.ts': 1, 'src/worker/drain.worker.ts': 1, 'src/worker/pack.worker.ts': 1, 'src/worker/coat.worker.ts': 1, 'src/worker/pull.worker.ts': 1, 'src/worker/made.worker.ts': 1, 'src/worker/pinch.worker.ts': 1, 'src/worker/nest.worker.ts': 1, [PRS]: 1, 'src/worker/print.worker.ts': 1, 'src/worker/project.worker.ts': 1, 'src/app/setjob.ts': 2, 'src/app/moveview.ts': 2 }],
  // 621차: 이어 움직이는 동안 걸리는 데의 남은 시간 둘과 진행 거르기 셋(뛰면 어림이나 진행 글이 한 번 틀릴 뿐)
  // 600차: 움직여 보기의 남은 시간 둘(뛰면 어림이 한 번 틀릴 뿐), 기억한 사슬의 때 하나(차례를 세우는 벽시계)
  // 374차: 앱 하나(시작 화면을 켜 둔 채 0시를 넘기면 최근 문서 때 글을 다시 쓸 때의 지금 — 시각을 보이는 자리라 벽시계, recentmidnight374) 1 → 2
  ['Date.now()', /\bDate\.now\(\)/g, { [APP]: 2, [EXD]: 2, 'src/app/inspectstore.ts': 1, 'src/app/stackkeep.ts': 1, 'src/app/weldkeep.ts': 1, [INTF]: 2, [OVL]: 1, [RECENT]: 1, [PJOB]: 1, [SCENE]: 1 }],
  ['사건 timeStamp', /\b(?:e|up)\.timeStamp\b/g, { [APP]: 2, [EBAR]: 2, [TREE]: 2 }],
];

/** 264차 고침 줄(표 F1~F3) */
const FIXES: [id: string, what: string, proof: [file: string, p: string | RegExp][]][] = [
  ['F1', '3D 보기 contextmenu — 오른쪽 누름이 걸려 있으면 누른 지 1초가 지났어도 그 누름의 것, 오른쪽이 아닌 누름이 옛 오른쪽 누름을 비움', [
    [APP, /downAt = e\.timeStamp;\s*rightDown = e\.button === 2 \? \{ x: e\.clientX, y: e\.clientY \} : null;/],
    [APP, 'if (!d && e.timeStamp - downAt > 1000 && document.activeElement === v.canvas) {'],
  ]],
  ['F2', '최근 문서 넘침 정리 — 방금 남긴 것을 빼고 나머지에서 RECENT_MAX − 1개', [[RECENT, 'const extra = overflowIds(cleanEntries(await this.backend.entries()).filter((e) => e.id !== id), RECENT_MAX - 1);']]],
  ['F3', '워커 시간 한도 — 걸음 사이 시계 차이를 0~1초로(workclock.ts)', [
    [WCLK, 'export const WORK_STEP_MAX_MS = 1000;'],
    [WCLK, 't += Math.min(Math.max(n - last, 0), WORK_STEP_MAX_MS);'],
    [PJOB, 'private readonly clock = workClock(now);'],
    [PJOB, /run\(sliceMs = Infinity\): boolean \{\s*const now = this\.clock;\s*const t0 = now\(\);/],
    [OVL, "const now = opts.now ?? workClock(() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));"],
  ]],
];

const has = (file: string, p: string | RegExp): boolean => (typeof p === 'string' ? codeAt(file).includes(p) : p.test(codeAt(file)));

describe('264차: 시간 뜀 감사 표', () => {
  it('시계 자리(rAF·performance.now()·Date.now()·사건 timeStamp)가 파일마다 표와 같다(표 밖 새 자리면 그 자리를 (가)~(마)로 보고 표에)', () => {
    const off: string[] = [];
    for (const [name, re, want] of CLOCKS) {
      const got: Record<string, number> = {};
      for (const [f, t] of SRC) {
        const n = t.match(re)?.length ?? 0;
        if (n) got[f] = n;
      }
      if (JSON.stringify(Object.fromEntries(Object.entries(got).sort())) !== JSON.stringify(Object.fromEntries(Object.entries(want).sort()))) off.push(`${name}: ${JSON.stringify(got)}`);
    }
    expect(off).toEqual([]);
  });

  it('264차 고침 줄(F1 contextmenu 오른쪽 누름·F2 최근 문서 넘침 정리·F3 워커 시간 한도 시계)', () => {
    expect(FIXES.flatMap(([id, what, proof]) => proof.filter(([file, p]) => !has(file, p)).map(([file, p]) => `${id} ${what} ${file} ${p}`))).toEqual([]);
  });
});

// ───────────────────────── 순수(워커 계산 — 가짜 시계) ─────────────────────────

/** 정육면체 셋(겹친 부피 — overlap.test와 같은 조립: a ∩ b = 125, a ∩ c = 350, b ∩ c = 100) */
function cubes(): (Mesh3d & { id: string })[] {
  const w = new StepText();
  const ctx = w.context();
  const parts: [string, Parameters<StepText['ax2']>][] = [
    ['a', [[0, 0, 0]]],
    ['b', [[5, 5, 5]]],
    ['c', [[5, -3, 0]]],
  ];
  const g = parts.map(([, a]) => w.ax2(...a));
  const root = w.product('asm', g, ctx, 'SHAPE_REPRESENTATION');
  parts.forEach(([name], i) => w.place(root, w.product(name, [cube(w, 10).solid], ctx), g[i]!, `${name}-${i}`));
  return stepToScene(w.bytes()).meshes.map((m, i) => ({ ...m, id: `m${i}` }));
}

/** 닫힌 입체 넷(질량 속성 적분 — 정육면체·원기둥·구·원뿔) */
function solids(): Uint8Array {
  const w = new StepText();
  const mm = w.context('mm');
  const parts = [w.product('cube', [cube(w, 10).solid], mm), w.product('cyl', [cylinder(w, 5, 20)], mm), w.product('sph', [sphere(w, 7)], mm), w.product('cone', [cone(w, 4, 9)], mm)];
  const root = w.product('asm', [w.ax2([0, 0, 0])], mm, 'SHAPE_REPRESENTATION');
  parts.forEach((p, i) => w.place(root, p, w.ax2([i * 40, 0, 0]), `p${i}`));
  return w.bytes();
}

describe('264차 순수: 가짜 시계 이름·워커 시간 한도', () => {
  it('vitest가 받는 가짜 시계 이름(실행으로): setTimeout·clearTimeout·performance·Date·requestAnimationFrame·cancelAnimationFrame — 5분을 가짜로 넘긴다', () => {
    const names = ['setTimeout', 'clearTimeout', 'performance', 'Date', 'requestAnimationFrame', 'cancelAnimationFrame'] as const;
    vi.useFakeTimers({ toFake: [...names] });
    try {
      const p0 = performance.now();
      const d0 = Date.now();
      let frames = 0;
      let timers = 0;
      const id = requestAnimationFrame(() => void frames++);
      requestAnimationFrame(() => void frames++);
      cancelAnimationFrame(id);
      const t = setTimeout(() => void timers++, 1000);
      setTimeout(() => void timers++, 2000);
      clearTimeout(t);
      vi.advanceTimersByTime(300_000);
      const got = [performance.now() - p0, Date.now() - d0, frames, timers];
      process.stderr.write(`[r264] vitest 가짜 시계 이름 ${names.join('·')} — 5분 뒤 performance.now ${got[0]} ms·Date.now ${got[1]} ms, rAF ${frames}·setTimeout ${timers}\n`);
      expect(got).toEqual([300_000, 300_000, 1, 1]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('(마) 겹친 부피 4초 한도 — 쌍 사이에 멈춘 틈(5분)이 들어도 남은 쌍을 「시간 한도」로 끝내지 않고 같은 값(쌍 하나 사이 0~1초), 보통 시계는 그대로', () => {
    const ms = cubes();
    const pairs = (): { a: string; b: string; volume?: number; volumeErr?: number }[] => [
      { a: 'm0', b: 'm1' },
      { a: 'm0', b: 'm2' },
      { a: 'm1', b: 'm2' },
    ];
    const real = performance.now.bind(performance);
    let t = real();
    const spy = vi.spyOn(performance, 'now').mockImplementation(() => (t += 0.5));
    try {
      const plain = pairs();
      const r0 = overlapVolumes(ms, plain);
      const slept = pairs();
      let jumped = false;
      // 둘째 쌍을 시작할 때 5분 잠듦(워커가 쌍 사이에서 멈춤 — 잠자기·다른 앱으로 떠남)
      const r1 = overlapVolumes(ms, slept, {
        onProgress: (d) => {
          if (d === 1 && !jumped) {
            jumped = true;
            t += 300_000;
          }
        },
      });
      expect([r0.done, r0.left, r1.done, r1.left, jumped, Number.isFinite(r1.ms) && r1.ms >= 0]).toEqual([3, 0, 3, 0, true, true]);
      expect(slept.map((p) => p.volume)).toEqual(plain.map((p) => p.volume));
    } finally {
      spy.mockRestore();
    }
  });

  it('(마) 질량 속성 적분 시간 한도 — 적분 도중 멈춘 틈(5분)이 들어도 남은 입체를 「시간 한도」로 끝내지 않고 같은 값, 걸음마다 1.5초 걸리는 무거운 면은 전처럼 첫 입체 뒤 한도', () => {
    const bytes = solids();
    const real = performance.now.bind(performance);
    const run = (tick: (t: number, n: number) => number): { timedOut: number; total: number; props: number[][] } => {
      const job = stepToSceneDeferred(bytes, { propsBudget: { minMs: 1500, share: 0 } }).props!;
      let t = real();
      let n = 0;
      const spy = vi.spyOn(performance, 'now').mockImplementation(() => (t = tick(t, ++n)));
      try {
        expect(job.run()).toBe(true);
      } finally {
        spy.mockRestore();
      }
      return { timedOut: job.timedOut, total: job.total, props: job.take().sort((x, y) => x.table - y.table).map((r) => Array.from(r.props)) };
    };
    const plain = run((t) => t + 0.01);
    // 셋째 시계 읽기(첫 입체를 적분하는 동안)에 5분 잠듦
    const slept = run((t, n) => t + 0.01 + (n === 3 ? 300_000 : 0));
    const heavy = run((t) => t + 1500);
    expect([plain.total > 1, plain.timedOut, slept.timedOut, heavy.timedOut]).toEqual([true, 0, 0, plain.total - 1]);
    expect(slept.props).toEqual(plain.props);
  });
});

// ───────────────────────── 실제 앱 ─────────────────────────

/** 끝나야 하는 상한(ms) */
const LIMIT_MS = 5_000;

/** 해석·검사 워커 대신(화면 쪽): 해석은 같은 해석 함수로, 검사는 받기만(263차 ime263과 같은 꼴) */
class FakeWorker {
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  terminated = false;
  readonly kind: 'parse' | 'check';
  constructor(_url: unknown, opts?: { name?: string }) {
    this.kind = opts?.name?.includes('check') ? 'check' : 'parse';
  }
  postMessage(m: { id: number; type: string; name?: string; bytes?: ArrayBuffer; options?: ParseOptions }): void {
    if (this.kind === 'check') return;
    setTimeout(() => {
      if (this.terminated) return;
      if (m.type === 'parse')
        void parseStepFile(m.name!, m.bytes!, () => {}, m.options).then(
          (result) => {
            packSceneNormals(result.scene);
            if (!this.terminated) this.onmessage?.({ data: { id: m.id, type: 'done', result } });
          },
          (e: unknown) => this.onmessage?.({ data: { id: m.id, type: 'error', message: String(e) } }),
        );
      else if (m.type === 'surfaces') this.onmessage?.({ data: { id: m.id, type: 'surfaces', data: null } });
    }, 0);
  }
  terminate(): void {
    this.terminated = true;
  }
}

/** 시험용 메모리 저장소(IndexedDB 대신 — recent.test 꼴) */
function memoryBackend(): RecentBackend {
  const meta = new Map<string, RecentEntry>();
  const bytes = new Map<string, Blob>();
  return {
    entries: async () => [...meta.values()].map((e) => ({ ...e })),
    put: async (entry, data) => void (meta.set(entry.id, { ...entry }), bytes.set(entry.id, data)),
    touch: async (entry) => void meta.set(entry.id, { ...entry }),
    data: async (id) => bytes.get(id) ?? null,
    remove: async (ids) => {
      for (const id of ids) meta.delete(id), bytes.delete(id);
    },
    clear: async () => (meta.clear(), bytes.clear()),
  };
}
const blob = (n: number): Blob => new Blob([new Uint8Array(n)]);

/** 앱 안쪽(시험에서만 읽고 바꾼다 — 인스턴스에 덮은 것은 끝에 지워 원형으로) */
interface Inner {
  panel: { setTab(t: string): void };
  hostEl: HTMLElement;
  recent: RecentStore;
  recentList: HTMLElement;
  refreshRecent(): Promise<void>;
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;

describe('264차 실제 앱: 숨김·잠자기·시계 뜀 뒤에도 한 번만·바르게', () => {
  let root: HTMLElement;
  let app: StepApp;
  let inner: Inner;
  let unlocalize: (() => void) | null = null;
  const saved = {
    worker: g.Worker,
    getContext: HTMLCanvasElement.prototype.getContext,
    rect: Element.prototype.getBoundingClientRect,
    ro: g.ResizeObserver,
    mm: g.matchMedia,
  };
  /** 잡히지 않은 약속 거부·예외(process·창) */
  const uncaught: string[] = [];
  const onRejection = (r: unknown): void => void uncaught.push(`unhandledRejection: ${errorText(r)}`);
  const onException = (e: unknown): void => void uncaught.push(`uncaughtException: ${errorText(e)}`);
  const onWindowError = (ev: ErrorEvent): void => void uncaught.push(`window error: ${ev.message}`);

  beforeAll(async () => {
    fast = fastApp();
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(257~263차와 같은 목록 — 맨 위 곁효과는 뷰어 조각의 warmMerging 하나)
    await import('opencad-viewer3d/mergegl');
    await import('opencad-viewer3d/pickpreview');
    await import('../../src/app/viewerkit');
    await import('../../src/app/tangent');
    await import('../../src/app/export');
    await import('../../src/app/selink');
    await import('../../src/app/explodebar');
    await import('../../src/app/sample');
    await import('../../src/facesurf');
    process.on('unhandledRejection', onRejection);
    process.on('uncaughtException', onException);
    window.addEventListener('error', onWindowError);
    // jsdom에 없는 ResizeObserver·matchMedia는 하는 일 없는 꼴로(넓은 화면 — 패널이 열린다)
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
    // main.ts와 같은 차례: 앱 → 번역층 → start
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    inner = app as unknown as Inner;
    unlocalize = await installLocalization(root);
    await app.start();
    expect(await app.openSample()).toBe(true);
    await settle();
  });

  afterAll(() => {
    closeMenu();
    closeDialog();
    unlocalize?.();
    root.remove();
    process.off('unhandledRejection', onRejection);
    process.off('uncaughtException', onException);
    window.removeEventListener('error', onWindowError);
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
    fast.restore();
  });

  let fast: ReturnType<typeof fastApp>;
  /** 앱이 할 일이 없을 때까지(idle.ts) */
  const settle = (): Promise<void> => fast.settle();
  /** 조건이 설 때까지(상한 — ci-guard 13번) */
  const until = (what: string, ok: () => boolean): Promise<void> =>
    vi.waitFor(
      () => {
        if (!ok()) throw new Error(what);
      },
      { timeout: LIMIT_MS, interval: 10 },
    );
  const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
  const filter = (): HTMLInputElement => root.querySelector<HTMLInputElement>('.tree-filter')!;
  const toasts = (): HTMLElement => root.querySelector<HTMLElement>('.toasts')!;
  const toastTexts = (): string[] => [...toasts().children].map((t) => t.textContent ?? '');
  /** 사건의 timeStamp를 정한다(jsdom은 만든 때 시각 — 누름 사이 5분을 벌린다) */
  const at = <E extends Event>(e: E, t: number): E => (Object.defineProperty(e, 'timeStamp', { value: t }), e);

  /**
   * 숨김 흉내로 예제 열기: 그림 줄(rAF)을 손으로 돌리고 setTimeout은 가짜, performance.now에는 숨긴 시간을 더한다.
   * gap이면 그림 없이 해석이 끝나 여는 중 덮개 글 틈(nextPaint)에서 기다릴 때까지 간 뒤 gap ms 동안 시계만 가고, 그 뒤(돌아옴) 그림을 다시 돌려 다 연다.
   * 앱 맞춰 보기(코어 fit)·질량 속성 맡기기(startProps)를 부른 수를 센다(원래 함수는 그대로 부른다)
   */
  async function openHidden(gap: number): Promise<{ ok: boolean | undefined; waited: boolean; queued: boolean; fits: number; props: number; opened: boolean; home: boolean }> {
    const a = app.doc;
    const own = app as unknown as G;
    const v = app.viewer as unknown as G;
    let fits = 0;
    let props = 0;
    const startProps = (StepApp.prototype as unknown as G).startProps as (this: unknown, d: unknown) => void;
    own.startProps = function (this: unknown, d: unknown): void {
      props++;
      startProps.call(this, d);
    };
    const fit = v.fit as (this: unknown, ...x: unknown[]) => unknown;
    v.fit = function (this: unknown, ...x: unknown[]): unknown {
      fits++;
      return fit.apply(this, x);
    };
    const q = new Map<number, FrameRequestCallback>();
    let id = 0;
    const raf = { r: g.requestAnimationFrame as typeof requestAnimationFrame, c: g.cancelAnimationFrame as typeof cancelAnimationFrame };
    g.requestAnimationFrame = (cb: FrameRequestCallback): number => (q.set(++id, cb), id);
    g.cancelAnimationFrame = (n: number): void => void q.delete(n);
    const real = performance.now.bind(performance);
    let away = 0;
    const spy = vi.spyOn(performance, 'now').mockImplementation(() => real() + away);
    const flush = (): void => {
      const cbs = [...q.values()];
      q.clear();
      const t = performance.now();
      for (const cb of cbs) cb(t);
    };
    let fake = 0;
    /** 그림마다 가짜 시계 16 ms — 조건이 서거나 가짜 시간 ms가 지날 때까지 */
    const frames = async (done: () => boolean, ms: number): Promise<void> => {
      const end = fake + ms;
      while (!done() && fake < end) {
        flush();
        await vi.advanceTimersByTimeAsync(16);
        fake += 16;
      }
    };
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    let ok: boolean | undefined;
    let waited = true;
    let queued = true;
    try {
      void app.openSample().then((x) => (ok = x));
      if (gap) {
        await vi.waitFor(
          () => {
            if (app.loading?.stage !== '화면에 올리는 중') throw new Error('아직 해석 중');
          },
          { timeout: LIMIT_MS, interval: 16 },
        );
        away += gap;
        await vi.advanceTimersByTimeAsync(gap);
        waited = app.doc === a && app.loading?.stage === '화면에 올리는 중' && ok === undefined;
        queued = q.size > 0;
      }
      // 돌아옴(또는 보통): 다 열고 새 문서의 홈이 설 때까지(가짜 시간 10초 안), 그 뒤 0.3초 더 그려 늦게 한 번 더 도는 것이 없는지
      await frames(() => ok !== undefined && app.doc !== a && !!app.doc?.home, 10_000);
      await frames(() => false, 300);
    } finally {
      vi.useRealTimers();
      spy.mockRestore();
      g.requestAnimationFrame = raf.r;
      g.cancelAnimationFrame = raf.c;
      // 남은 그림 줄은 진짜 그림에 넘긴다(코어가 예약한 그림을 잃지 않게)
      for (const cb of q.values()) raf.r(cb);
      Reflect.deleteProperty(own, 'startProps');
      Reflect.deleteProperty(v, 'fit');
    }
    await settle();
    return { ok, waited, queued, fits, props, opened: app.doc !== a, home: !!app.doc?.home };
  }

  it('(가)(라) 숨긴 동안(그림 멈춤) 예제를 열고 5분 뒤 돌아와도 — 열기는 덮개 글 틈에서 기다렸다 돌아와 한 번, 맞춰 보기·질량 속성 맡기기는 보통 열기와 같은 수', async () => {
    const normal = await openHidden(0);
    const hidden = await openHidden(300_000);
    expect([normal.ok, normal.opened, normal.home, normal.fits >= 1, normal.props]).toEqual([true, true, true, true, 1]);
    expect([hidden.ok, hidden.opened, hidden.home, hidden.waited, hidden.queued, hidden.fits, hidden.props]).toEqual([true, true, true, true, true, normal.fits, 1]);
  }, 30_000);

  it('(나) 3D 보기 오른쪽 누르기 — 누름이 걸린 채 1초 넘게 지나 온 contextmenu(Windows는 뗄 때: 누른 채 5분 숨김·1.5초 끌어 옮김)는 글쇠로 읽지 않는다, 보통 누르기·메뉴 키는 그대로', () => {
    const v = app.viewer!;
    const host = inner.hostEl;
    const own = app as unknown as G;
    const got: string[] = [];
    own.openContextMenu = (): void => void got.push('가운데');
    own.contextMenuAt = (x: number, y: number): boolean => (got.push(`자리 ${x},${y}`), true);
    const ptr = (type: string, x: number, y: number, button: number, t: number): void => {
      const e = touchPointerEvent(type, 9, x, y, 'mouse');
      Object.defineProperty(e, 'button', { value: button });
      host.dispatchEvent(at(e, t));
    };
    const menu = (x: number, y: number, t: number): void => {
      v.canvas.focus();
      v.canvas.dispatchEvent(at(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 2 }), t));
    };
    const rows: [string, string[]][] = [];
    const take = (name: string): void => void rows.push([name, got.splice(0)]);
    const T = 1_000_000;
    try {
      // 보통 오른쪽 누르기(1초 안·안 끎 — macOS는 누를 때, Windows는 뗄 때 contextmenu)
      ptr('pointerdown', 100, 100, 2, T);
      ptr('pointerup', 100, 100, 2, T + 80);
      menu(100, 100, T + 90);
      take('보통');
      // 메뉴 키·Shift+F10(앞 누름은 5초 전 왼쪽)
      ptr('pointerdown', 300, 200, 0, T + 1000);
      ptr('pointerup', 300, 200, 0, T + 1080);
      menu(0, 0, T + 6000);
      take('메뉴 키');
      // Windows: 오른쪽을 누른 채 5분 숨겼다 돌아와 같은 자리에서 뗌
      ptr('pointerdown', 120, 110, 2, T + 10_000);
      ptr('pointerup', 120, 110, 2, T + 310_000);
      menu(120, 110, T + 310_005);
      take('누른 채 5분');
      // Windows: 오른쪽으로 1.5초 끌어 옮긴 뒤 뗌(코어 오른쪽 끌기 = 이동)
      ptr('pointerdown', 100, 100, 2, T + 400_000);
      ptr('pointerup', 180, 130, 2, T + 401_500);
      menu(180, 130, T + 401_505);
      take('1.5초 끌기');
      // contextmenu가 오지 않은 오른쪽 누름(창 밖에서 뗌) 뒤 왼쪽 누름 — 그 뒤 메뉴 키
      ptr('pointerdown', 100, 100, 2, T + 500_000);
      ptr('pointerdown', 300, 200, 0, T + 502_000);
      ptr('pointerup', 300, 200, 0, T + 502_080);
      menu(0, 0, T + 509_000);
      take('옛 오른쪽 누름 뒤 메뉴 키');
    } finally {
      Reflect.deleteProperty(own, 'openContextMenu');
      Reflect.deleteProperty(own, 'contextMenuAt');
    }
    expect(rows).toEqual([
      ['보통', ['자리 100,100']],
      ['메뉴 키', ['가운데']],
      ['누른 채 5분', ['자리 120,110']],
      ['1.5초 끌기', []],
      ['옛 오른쪽 누름 뒤 메뉴 키', ['가운데']],
    ]);
  });

  it('(나) 나무 줄 손가락 — 보통 길게 누름은 메뉴·뗀 뒤 click 거름, 짧게 누른 뒤 5분 숨겼다 돌아와 누른 짧은 누름은 길게 누름도 거른 click도 아니다', async () => {
    inner.panel.setTab('tree');
    await settle();
    const row = root.querySelector<HTMLElement>('.tree-row[data-key]');
    expect(row).not.toBeNull();
    let clicks = 0;
    const count = (): void => void clicks++;
    row!.addEventListener('click', count);
    const click = (t: number): void => void row!.dispatchEvent(at(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: 40, clientY: 200 }), t));
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    let held = false;
    let filtered = -1;
    try {
      // 보통 길게 누름(0.5초) → 메뉴, 떼고 곧 온 click은 그 누름의 것이라 거름
      row!.dispatchEvent(at(touchPointerEvent('pointerdown', 41, 40, 200), 1000));
      vi.advanceTimersByTime(HOLD_MENU_MS);
      held = menuOpen();
      closeMenu();
      document.dispatchEvent(at(touchPointerEvent('pointerup', 41, 40, 200), 1000 + HOLD_MENU_MS + 100));
      click(1000 + HOLD_MENU_MS + 150);
      filtered = clicks;
      // 짧은 누름 → 5분 숨김(쌓인 시계가 몰아 돎) → 돌아와 짧은 누름
      row!.dispatchEvent(at(touchPointerEvent('pointerdown', 42, 40, 200), 10_000));
      document.dispatchEvent(at(touchPointerEvent('pointerup', 42, 40, 200), 10_080));
      vi.advanceTimersByTime(300_000);
      const t = 310_080;
      row!.dispatchEvent(at(touchPointerEvent('pointerdown', 43, 40, 200), t));
      document.dispatchEvent(at(touchPointerEvent('pointerup', 43, 40, 200), t + 80));
      click(t + 90);
      vi.advanceTimersByTime(HOLD_MENU_MS);
    } finally {
      vi.useRealTimers();
      row!.removeEventListener('click', count);
    }
    const after = menuOpen();
    closeMenu();
    await settle();
    expect([held, filtered, clicks, after]).toEqual([true, 0, 1, false]);
  });

  it('(다) 최근 문서 — 시계를 하루 뒤·앞으로 돌려도 줄 글에 NaN·「-」 없음, 뒤로 돌린 뒤 연 파일이 8개 넘침 정리에서 곧바로 지워지지 않고, 앞으로 돌려도 멀쩡한 기록을 지우지 않는다', async () => {
    const before = inner.recent;
    const store = new RecentStore(memoryBackend());
    (inner as unknown as G).recent = store;
    const T = new Date(2026, 10, 29, 15, 0).getTime();
    const DAY = 86_400_000;
    const rows = (): { names: string[]; metas: string[] } => ({
      names: [...inner.recentList.querySelectorAll('.recent-name')].map((e) => e.textContent ?? ''),
      metas: [...inner.recentList.querySelectorAll('.recent-meta')].map((e) => e.textContent ?? ''),
    });
    const holds = (names: string[], n: string): boolean => names.some((x) => x.includes(n));
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      for (let i = 0; i < RECENT_MAX; i++) {
        vi.setSystemTime(T + i * 60_000);
        expect(await store.add(`r${i}.stp`, blob(10 + i))).toBe(true);
      }
      // 시계를 하루 뒤로 돌린 뒤 연 파일
      vi.setSystemTime(T - DAY);
      expect(await store.add('back.stp', blob(99))).toBe(true);
      await inner.refreshRecent();
      const back = rows();
      // 시계를 하루 앞으로 돌린 뒤 연 파일(8개 넘침 — 가장 오래된 시각 하나만 빠진다)
      vi.setSystemTime(T + DAY);
      expect(await store.add('fwd.stp', blob(98))).toBe(true);
      await inner.refreshRecent();
      const fwd = rows();
      const bad = [...back.metas, ...fwd.metas].filter((m) => /NaN|Invalid|-\s?\d/.test(m));
      // 시각 글(순수): 하루 앞·뒤·256차 깨진 시각 0(1970)에도 날짜 글
      const labels = [recentTimeLabel(T, T - DAY, 'ko'), recentTimeLabel(T, T + DAY, 'en'), recentTimeLabel(0, T, 'ko')].filter((s) => !s || /NaN|Invalid|-\s?\d/.test(s));
      expect([back.names.length, holds(back.names, 'back.stp'), holds(back.names, 'r0.stp'), fwd.names.length, holds(fwd.names.slice(0, 1), 'fwd.stp'), [1, 2, 3, 4, 5, 6, 7].every((i) => holds(fwd.names, `r${i}.stp`)), bad, labels]).toEqual([
        RECENT_MAX,
        true,
        false,
        RECENT_MAX,
        true,
        true,
        [],
        [],
      ]);
    } finally {
      vi.useRealTimers();
      (inner as unknown as G).recent = before;
      await inner.refreshRecent();
    }
  });

  it('(라) 몰아 도는 시계 — 거르기 칸 글 셋은 늦춤 끝에 한 번(마지막 값), 알림 셋은 5분 뒤 저마다 한 번 닫힘', async () => {
    inner.panel.setTab('tree');
    await settle();
    const p = inner.panel as unknown as G;
    const renderBody = (Object.getPrototypeOf(inner.panel) as G).renderBody as (this: unknown) => void;
    let renders = 0;
    p.renderBody = function (this: unknown): void {
      renders++;
      renderBody.call(this);
    };
    let once: unknown[] = [];
    try {
      const f = filter();
      for (const s of ['a', 'ab', 'abc']) {
        f.value = s;
        f.dispatchEvent(new Event('input', { bubbles: true }));
      }
      await until('거르기 다시 그림', () => renders > 0);
      await sleep(400);
      once = [renders, app.doc?.treeFilter];
      const f2 = filter();
      f2.value = '';
      f2.dispatchEvent(new Event('input', { bubbles: true }));
      await until('거르기 지움', () => app.doc?.treeFilter === '');
    } finally {
      Reflect.deleteProperty(p, 'renderBody');
    }
    await settle();
    toasts().replaceChildren();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    let shown = 0;
    let left: string[] = [];
    try {
      for (const [msg, ms] of [['264 가', 3000], ['264 나', 5000], ['264 다', 8000]] as const) app.toast(msg, 'info', ms);
      shown = toastTexts().filter((t) => t.includes('264')).length;
      vi.advanceTimersByTime(300_000);
      left = toastTexts().filter((t) => t.includes('264'));
    } finally {
      vi.useRealTimers();
    }
    expect([once, shown, left]).toEqual([[1, 'abc'], 3, []]);
  });

  it('처음부터 잡히지 않은 약속 거부·예외가 없다', () => {
    expect(uncaught).toEqual([]);
  });
});
