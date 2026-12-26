// @vitest-environment jsdom
/**
 * 270차(재발 막기): 키를 누르고 있을 때(자동 반복) 견딤 — 키를 누르고 있으면 브라우저가 keydown을 repeat true로 초당 수십 번 다시 보낸다(리드가 적어 둔 기준).
 * (가) 켜고 끄기(F7 격자·I 격리·측정 화살표 잠금·나무 줄 Space 고르기)는 반복마다 뒤집히지 않는다(처음 한 번만 — 뗀 때 상태가 반복 수에 달리지 않게).
 * (나) 한 번만 할 일(Ctrl/⌘+O 고르기 창·Home 홈 뷰·Esc 한 단계·Ctrl/⌘+F 거르기 칸·나무 줄 Enter·분해 거리 칸 Enter)은 반복마다 다시 돌거나 다른 일로 넘어가지 않는다.
 * (다) 되풀이가 맞는 일(분해 손질 되돌리기·나무 줄 화살표)은 그대로 되풀이되고, 되풀이해도 같은 일(H 숨기기)은 한 번 한 것과 같다.
 * (라) 누르고 있음 상태(곡선 Shift 접선)는 되풀이에 다시 걸리지 않고 keyup·창 blur·Shift 없는 포인터 이동에 놓이며, 입력기 조합 중 되풀이는 단축키로 새지 않는다.
 * - 감사 표(README 개발 절 270차 문단·.runtime 표와 같은 id K1~K32): src 전체 .ts에서 키 사건의 repeat를 보는 자리를 파일마다 세어 표와 같다 — 표 밖 새 자리면 실패.
 *   270차 고침 줄(app.ts onKey·arrowMeasureLock, treeview.ts 나무 줄·findToFilter, explodebar.ts 거리 칸 Enter)을 소스 글로 고정한다(ci-guard 12번 — 그 줄을 바꾸면 이 시험도).
 * - 실제 앱(StepApp — jsdom, main.ts 차례: 앱 → 번역층 → start, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로 — ime263·numinput269 꼴)에서
 *   같은 키를 처음 한 번(repeat false)은 누른 칸에, 되풀이(repeat true)는 그때 초점이 있는 칸에(브라우저처럼) 보내고 끝에 keyup — 손을 뗀 뒤 상태·부른 수를 단언한다.
 *   반복 빠르기(운영 체제 — 처음 약 500 ms 뒤 30 ms 안팎)는 진짜 시계로 기다리지 않는다: 앱 키 처리는 사건 사이 시간을 읽지 않아 사건을 잇달아 보낸다(ci-guard 13번).
 *   앱·뷰어 함수 가짜(기록만 또는 부른 뒤 원래 것으로)는 그 시험 끝에 거둔다.
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저(ime263·numinput269와 같은 목록). 13번: 기다림은 vi.waitFor(조건·상한)·마감 안 DOM 조용함뿐(횟수 고리 없음).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog, dialogOpen } from '../../src/app/dialog';
import { productKeyOf } from '../../src/app/doc';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { errorText, type ParseOptions } from '../../src/app/protocol';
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
/** 줄머리 주석(/** … *\/·//)을 뺀 코드(263차 ime263과 같은 꼴) */
const codeOf = (t: string): string => t.replace(/^\s*\/\*[\s\S]*?\*\//gm, '').replace(/^\s*\/\/.*$/gm, '');
const SRC: [file: string, code: string][] = tsFiles('src').map((f) => [f, codeOf(read(f))]);
const codeAt = (file: string): string => SRC.find(([f]) => f === file)?.[1] ?? '';

const APP = 'src/app/app.ts';
const EBAR = 'src/app/explodebar.ts';
const KSNAP = 'src/app/keysnap.ts';
const TANG = 'src/app/tangent.ts';
const TREE = 'src/app/treeview.ts';

// ───────────────────────── 감사 표 ─────────────────────────

/**
 * 키 사건의 repeat를 보는 자리(문자열 되풀이 함수 .repeat( 는 빼고): app.ts 4(코어에 넘김·Shift 잠금 안내·270차 onKey·arrowMeasureLock), explodebar.ts 1(270차 거리 칸 Enter),
 * keysnap.ts 2(216차 X·Y·Z·L — 받기만), tangent.ts 1(122차 Shift), treeview.ts 2(270차 나무 줄 Enter·Space·Ctrl/⌘+F).
 * 291차(keyrepeat291 F1~F4): app.ts 4 → 7(창 캡처 Enter 되풀이 막기·분해 손질 되돌리기·다시 하기에 되풀이 넘김), resize.ts 3(패널 손잡이 — Home·쓰기 미룸), keynav.ts 1(탭·라디오 되풀이 막기)
 * 318차(reentry318): sectionbar.ts 1(단면 숫자 칸 Enter — 거절한 글이 칸에 남으니 되풀이는 다시 걸지 않음, 거리 칸 E와 같은 꼴)
 * 501차(pan501): propsview.ts 1(밀도 칸 Enter — 단면 칸과 같은 꼴, 되풀이는 다시 알리지 않음)
 * 575차: cutlist.ts 1(꺾는 자리 칸 Enter — 밀도 칸과 같은 꼴)
 * 591차: findgroup.ts 1(끼움 표와 체결 부품 표 — 593차 — 의 한계 칸 Enter — 되풀이는 다시 걸지 않음)
 * 598차: inspectview.ts 1(검사표의 칸 Enter — 되풀이는 다시 걸지 않음: 누르고 있어도 줄을 건너뛰지 않는다)
 * 588차: flatview.ts 1(판금 전개도의 숫자 칸 Enter — 되풀이는 다시 걸지 않음)
 * 587차: stepview.ts 2(「할 일」 칸 Enter와 목록의 Ctrl·⌘+Z — 되풀이는 다시 걸지 않음: 고칠 때마다 다시 셈한다)
 */
const RESIZE = 'src/app/resize.ts';
const KEYNAV = 'src/app/keynav.ts';
const SBAR = 'src/app/sectionbar.ts';
const PROPS = 'src/app/propsview.ts';
const CUTS = 'src/app/cutlist.ts';
const STEPS = 'src/app/stepview.ts';
const FITS = 'src/app/findgroup.ts';
const FLAT = 'src/app/flatview.ts';
const INSP = 'src/app/inspectview.ts';
const REPEAT_SITES: Record<string, number> = { [APP]: 7, [CUTS]: 1, [EBAR]: 1, [FITS]: 1, [FLAT]: 1, [INSP]: 1, [KEYNAV]: 1, [KSNAP]: 2, [PROPS]: 1, [RESIZE]: 3, [SBAR]: 1, [STEPS]: 2, [TANG]: 1, [TREE]: 2 };

/** 270차 고침 줄(표 고침 A~E) */
const FIXES: [id: string, what: string, proof: [file: string, p: string | RegExp][]][] = [
  ['A', '창 글쇠 onKey — 되풀이가 맞는 셋(코어 보기 키·되돌리기·다시 하기) 밖은 처음 한 번만, 되풀이는 막기만', [[APP, /if \(!action\) return;\s*if \(ev\.repeat && !\/\^\(viewer\|undo\|redo\)\$\/\.test\(action\)\) return void ev\.preventDefault\(\);\s*const v = this\.viewer;/]]],
  ['B', '측정 화살표 잠금 — 되풀이는 받는지만(keysnap lockKey X·Y·Z·L과 같은 hold)', [[APP, 'return this.lockArrow(ev.key, ev.repeat);']]],
  ['C', '나무 줄 — Enter·Space 되풀이는 막기만(눈 단추의 두 키는 단추 그대로)', [[TREE, /if \(ev\.target !== item && \(k === 'Enter' \|\| k === ' '\)\) return;\s*if \(ev\.repeat && \(k === 'Enter' \|\| k === ' '\)\) return void ev\.preventDefault\(\);\s*if \(k === 'Enter'\) \{/]]],
  ['D', 'Ctrl·⌘+F — 거르기 칸에 온 뒤 되풀이는 브라우저 찾기로 넘기지 않음', [[TREE, /\|\| !\/\^f\$\/i\.test\(shortcutKey\(ev\)\)\) return false;\s*if \(ev\.repeat && ev\.target === f\) \{\s*ev\.preventDefault\(\);\s*return true;\s*\}\s*if \(isTextTarget\(ev\.target\)/]]],
  ['E', '분해 거리 칸 Enter — 되풀이는 다시 걸지 않음(막기만)', [[EBAR, /if \(e\.key === 'Enter'\) \{\s*e\.preventDefault\(\);\s*if \(e\.repeat\) return;\s*this\.distSent = null;\s*send\(\);\s*\}/]]],
];

const has = (file: string, p: string | RegExp): boolean => (typeof p === 'string' ? codeAt(file).includes(p) : p.test(codeAt(file)));

describe('270차: 키 되풀이 감사 표', () => {
  it('키 사건의 repeat를 보는 자리가 파일마다 표와 같고 270차 고침 줄(A~E)이 있다(표 밖 새 자리면 그 자리를 (가)~(라)로 보고 표에)', () => {
    const got: Record<string, number> = {};
    for (const [f, t] of SRC) {
      const n = t.match(/\.repeat\b(?!\()/g)?.length ?? 0;
      if (n) got[f] = n;
    }
    expect(got).toEqual(REPEAT_SITES);
    expect(FIXES.flatMap(([id, what, proof]) => proof.filter(([file, p]) => !has(file, p)).map(([file, p]) => `${id} ${what} ${file} ${p}`))).toEqual([]);
  });
});

// ───────────────────────── 실제 앱 ─────────────────────────

/** 끝나야 하는 상한(ms) */
const LIMIT_MS = 5_000;
/** 처음 누름 뒤 되풀이 수(짝수 번 누름 — 뒤집히는 일이면 뗀 때 처음 상태로 돌아가 어김이 드러난다) */
const REPEATS = 5;

/** 해석·검사 워커 대신(화면 쪽): 해석은 같은 해석 함수로, 검사는 받기만 */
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

/** 앱 안쪽(시험에서만 읽는다) */
interface Inner {
  panel: { setTab(t: string): void };
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;

/** 지금 초점 칸(없으면 body — 브라우저가 되풀이를 보내는 곳) */
const focused = (): Element => (document.activeElement && document.activeElement !== document.documentElement ? document.activeElement : document.body);

/**
 * 누르고 있기: 처음 keydown(repeat false)은 t에, 되풀이 n번(repeat true)은 그때 초점 칸에, 끝에 keyup(뗌). 보낸 keydown 사건들을 돌려준다(막았는지 읽게).
 * 사건 사이 시간은 두지 않는다(위 머리 주석 — 반복 빠르기를 진짜 시계로 기다리지 않음)
 */
function hold(t: Element, init: KeyboardEventInit, n: number): KeyboardEvent[] {
  const evs: KeyboardEvent[] = [];
  for (let i = 0; i <= n; i++) {
    const e = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init, repeat: i > 0 });
    (i ? focused() : t).dispatchEvent(e);
    evs.push(e);
  }
  focused().dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, cancelable: true, ...init }));
  return evs;
}

describe('270차 실제 앱: 키를 누르고 있을 때 켜고 끄기·한 번만 할 일은 처음 한 번만, 되풀이가 맞는 일은 되풀이, 누름 상태는 남지 않는다', () => {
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
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(ime263·numinput269와 같은 목록 — 맨 위 곁효과는 뷰어 조각의 warmMerging 하나)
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
  const filter = (): HTMLInputElement => root.querySelector<HTMLInputElement>('.tree-filter')!;
  const toasts = (): HTMLElement => root.querySelector<HTMLElement>('.toasts')!;
  const toastTexts = (): string[] => [...toasts().children].map((t) => t.textContent ?? '');
  const blur = (): void => (document.activeElement as HTMLElement | null)?.blur?.();
  /** 고를 부품 하나(형상이 있는 첫 제품 마디) */
  const partKey = (): string => {
    const d = app.doc!;
    return d.scene.meshes.map((m) => productKeyOf(d.products, m.id)).find((k): k is string => !!k)!;
  };
  /** 몸체 줄이 아닌 나무 줄(제품 마디) — 고르지 않은 채, 그 줄에 초점 */
  async function treeRow(): Promise<HTMLElement> {
    inner.panel.setTab('tree');
    app.selectKey(null);
    await settle();
    const row = root.querySelector<HTMLElement>('.tree-row[data-key]:not(.body-row)')!;
    expect(row).not.toBeNull();
    row.focus();
    expect(document.activeElement).toBe(row);
    return row;
  }

  it('(가) 고침 A — F7(격자)을 누르고 있어도 한 번만 뒤집힌다(뗀 때 바뀐 채 — 모든 되풀이는 막기만), 따로 두 번 누르면 두 번', () => {
    blur();
    const v = app.viewer!;
    const own = v as unknown as G;
    const set = v.setGridVisible.bind(v);
    const calls: boolean[] = [];
    own.setGridVisible = (on: boolean): void => {
      calls.push(on);
      set(on);
    };
    const before = v.gridVisible;
    let held: unknown[] = [];
    let twice: unknown[] = [];
    try {
      const evs = hold(document.body, { key: 'F7', code: 'F7' }, REPEATS);
      held = [calls.length, v.gridVisible === !before, evs.every((e) => e.defaultPrevented), evs[1]!.repeat];
      calls.length = 0;
      hold(document.body, { key: 'F7', code: 'F7' }, 0);
      hold(document.body, { key: 'F7', code: 'F7' }, 0);
      twice = [calls.length, v.gridVisible === !before];
    } finally {
      Reflect.deleteProperty(own, 'setGridVisible');
      if (v.gridVisible !== before) v.setGridVisible(before);
    }
    expect([held, twice]).toEqual([
      [1, true, true, true],
      [2, true],
    ]);
  });

  it('(가) 고침 A — I(이것만 보기)를 누르고 있어도 격리 한 번(격리 ↔ 풀기를 뒤집지 않음)', async () => {
    blur();
    app.selectKey(partKey());
    await settle();
    const own = app as unknown as G;
    const iso = StepApp.prototype.isolateSelection;
    let n = 0;
    own.isolateSelection = (...a: Parameters<StepApp['isolateSelection']>): boolean => {
      n++;
      return iso.apply(app, a);
    };
    let got: unknown[] = [];
    try {
      hold(document.body, { key: 'i', code: 'KeyI' }, REPEATS);
      got = [n, !!app.doc!.vis.isolated];
    } finally {
      Reflect.deleteProperty(own, 'isolateSelection');
      app.unisolate();
      app.selectKey(null);
      await settle();
    }
    expect(got).toEqual([1, true]);
  });

  it('(나) 고침 A — Ctrl/⌘+O를 누르고 있어도 고르기 창은 한 번(되풀이도 막아 브라우저 열기로 새지 않음)', () => {
    blur();
    // 고르기 창(fileInput.click)은 부른 수만 센다(jsdom 파일 칸을 실제로 누르지 않게 — ime263 record 꼴)
    const own = app as unknown as G;
    let picks = 0;
    own.pickFile = (): void => void picks++;
    let got: unknown[] = [];
    try {
      const evs = hold(document.body, { key: 'o', code: 'KeyO', ctrlKey: true }, REPEATS);
      got = [picks, evs.map((e) => e.defaultPrevented)];
    } finally {
      Reflect.deleteProperty(own, 'pickFile');
    }
    expect(got).toEqual([1, Array.from({ length: REPEATS + 1 }, () => true)]);
  });

  it('(나) 고침 A — Home(홈 뷰)을 누르고 있어도 카메라 옮김은 한 번(반복마다 움직임을 새로 시작하지 않음)', () => {
    blur();
    const v = app.viewer!;
    const own = v as unknown as G;
    const moves: string[] = [];
    own.flyTo = (): Promise<boolean> => (moves.push('flyTo'), Promise.resolve(true));
    own.fit = (): Promise<boolean> => (moves.push('fit'), Promise.resolve(true));
    try {
      hold(document.body, { key: 'Home', code: 'Home' }, REPEATS);
    } finally {
      Reflect.deleteProperty(own, 'flyTo');
      Reflect.deleteProperty(own, 'fit');
    }
    expect(moves.length).toBe(1);
  });

  it('(나) 고침 A — 대화 상자에서 Esc를 누르고 있으면 대화 상자만 닫는다(되풀이가 다음 단계 — 고르기 풀기 — 로 넘어가지 않음)', async () => {
    const key = partKey();
    app.selectKey(key);
    await settle();
    blur();
    app.showKeyHelp();
    await settle();
    expect(dialogOpen()).toBe(true);
    let got: unknown[] = [];
    try {
      hold(focused(), { key: 'Escape', code: 'Escape' }, REPEATS);
      got = [dialogOpen(), app.doc!.selKey === key];
    } finally {
      closeDialog();
      app.selectKey(null);
      await settle();
    }
    expect(got).toEqual([false, true]);
  });

  it('(가) 고침 B — 두 점 측정 중 →(X축 잠금)를 누르고 있어도 한 번 잠근다(같은 키로 풀기를 되풀이하지 않음 — 되풀이는 받기만)', async () => {
    blur();
    app.toggleMeasure(true);
    await settle();
    const v = app.viewer!;
    expect(v.measureMode).toBe(true);
    const own = app as unknown as G;
    const lock = StepApp.prototype.lockArrow;
    const holds: boolean[] = [];
    own.lockArrow = (key: string, h?: boolean): boolean => {
      holds.push(!!h);
      return lock.call(app, key, h);
    };
    let got: unknown[] = [];
    try {
      const evs = hold(document.body, { key: 'ArrowRight', code: 'ArrowRight' }, REPEATS);
      const l = v.measureInferenceLock as { kind?: string; axis?: string } | null;
      got = [holds.filter((h) => !h).length, l?.kind === 'axis' ? l.axis : null, evs.every((e) => e.defaultPrevented)];
    } finally {
      Reflect.deleteProperty(own, 'lockArrow');
      app.toggleMeasure(false);
      await settle();
    }
    expect(got).toEqual([1, 'x', true]);
  });

  it('(가) 고침 C — 나무 줄에서 Space를 누르고 있어도 고르기 한 번(고름 ↔ 풂을 뒤집지 않음)', async () => {
    const row = await treeRow();
    const key = row.dataset.key!;
    let got: unknown[] = [];
    try {
      const evs = hold(row, { key: ' ', code: 'Space' }, REPEATS);
      got = [app.doc!.selKey === key, evs.every((e) => e.defaultPrevented)];
    } finally {
      app.selectKey(null);
      blur();
      await settle();
    }
    expect(got).toEqual([true, true]);
  });

  it('(나) 고침 C — 나무 줄에서 Enter를 누르고 있어도 고르기 한 번(되풀이가 맞춰 보기로 넘어가지 않음)', async () => {
    const row = await treeRow();
    const key = row.dataset.key!;
    const own = app as unknown as G;
    const fits: string[] = [];
    own.fitKey = (k: string): void => void fits.push(k);
    let got: unknown[] = [];
    try {
      hold(row, { key: 'Enter', code: 'Enter' }, REPEATS);
      got = [app.doc!.selKey === key, fits.length];
    } finally {
      Reflect.deleteProperty(own, 'fitKey');
      app.selectKey(null);
      blur();
      await settle();
    }
    expect(got).toEqual([true, 0]);
  });

  it('(나) 고침 D — Ctrl/⌘+F를 누르고 있으면 나무 거르기 칸으로 한 번 오고, 칸에서 받은 되풀이는 막아 브라우저 찾기로 넘기지 않는다', async () => {
    inner.panel.setTab('tree');
    await settle();
    blur();
    let got: unknown[] = [];
    try {
      const evs = hold(document.body, { key: 'f', code: 'KeyF', ctrlKey: true }, REPEATS);
      got = [document.activeElement === filter(), evs.map((e) => e.defaultPrevented)];
    } finally {
      blur();
    }
    expect(got).toEqual([true, Array.from({ length: REPEATS + 1 }, () => true)]);
  });

  it('(나) 고침 E — 분해 거리 칸에서 못 읽는 글에 Enter를 누르고 있어도 한 번만 걸어 경고 알림 하나(반복마다 다시 걸어 알림 칸을 갈아 끼우지 않음)', async () => {
    app.selectKey(partKey());
    app.toggleExplode(true);
    await until('분해 조각을 아직 받지 않음', () => !!app.tweakTool && app.explodeOpen);
    app.setExplode(1);
    await settle();
    const tool = app.tweakTool!;
    const log: string[] = [];
    const typed = tool.typed.bind(tool);
    (tool as unknown as { typed: (s: string) => boolean }).typed = (s: string): boolean => {
      log.push(s);
      return typed(s);
    };
    const inp = root.querySelector<HTMLInputElement>('.explode-num')!;
    let got: unknown[] = [];
    try {
      expect(tool.enterDistance()).toBe(true);
      expect(document.activeElement).toBe(inp);
      inp.value = 'abc';
      toasts().replaceChildren();
      const evs = hold(inp, { key: 'Enter', code: 'Enter' }, REPEATS);
      got = [log.length, toastTexts().filter((s) => s.includes('거리를 읽지 못했습니다')).length, document.activeElement === inp, inp.value, evs.every((e) => e.defaultPrevented)];
    } finally {
      Reflect.deleteProperty(tool, 'typed');
      inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
      app.toggleExplode(false);
      app.selectKey(null);
      await settle();
    }
    expect(got).toEqual([1, 1, true, 'abc', true]);
  });

  it('(다) 되풀이가 맞는 일은 되풀이 — 분해 손질 되돌리기(Ctrl/⌘+Z)는 누른 수만큼, 나무 줄 ↓는 줄 하나씩, H(숨기기)는 한 번 누른 것과 같다', async () => {
    // 되돌리기: 분해 손질 도구(조각)가 있어야 창 글쇠가 넘긴다 — 되돌리기는 기록만(상태 그대로)
    app.toggleExplode(true);
    await until('분해 조각을 아직 받지 않음', () => !!app.tweakTool && app.explodeOpen);
    await settle();
    blur();
    const tool = app.tweakTool!;
    let undos = 0;
    (tool as unknown as G).undo = (): boolean => (undos++, true);
    try {
      hold(document.body, { key: 'z', code: 'KeyZ', ctrlKey: true }, REPEATS);
    } finally {
      Reflect.deleteProperty(tool, 'undo');
      app.toggleExplode(false);
      await settle();
    }
    // 나무 줄 ↓: 첫 줄에서 누르고 있으면 되풀이마다 다음 줄로(줄 차례는 가상 목록의 data-i — 끝 줄은 End로 알아 두고 Home으로 첫 줄에)
    await treeRow();
    const at = (): number => Number((document.activeElement as HTMLElement).dataset.i);
    const press = (key: string): boolean => focused().dispatchEvent(new KeyboardEvent('keydown', { key, code: key, bubbles: true, cancelable: true }));
    press('End');
    const last = at();
    press('Home');
    const from = at();
    const steps = Math.min(3, last - from);
    expect(steps).toBeGreaterThan(0);
    hold(focused(), { key: 'ArrowDown', code: 'ArrowDown' }, steps - 1);
    const moved = at() - from;
    blur();
    // H: 고른 부품을 숨기고 고르기를 푼다 — 되풀이는 할 일이 없다(숨긴 것·남은 것이 한 번 누른 것과 같음)
    const d = app.doc!;
    const key = partKey();
    app.selectKey(key);
    await settle();
    const ids = d.scene.meshes.map((m) => m.id);
    const mine = ids.filter((id) => productKeyOf(d.products, id) === key);
    hold(document.body, { key: 'h', code: 'KeyH' }, REPEATS);
    const hidden = ids.filter((id) => !app.isVisible(id));
    app.setItemsVisible(hidden, true);
    await settle();
    expect([undos, moved, hidden.length > 0 && hidden.every((id) => mine.includes(id)), d.selKey]).toEqual([REPEATS + 1, steps, true, null]);
  });

  it('(라) 곡선 Shift 접선은 되풀이에 다시 걸지 않고(누름 한 번에 한 번), keyup·창 blur·Shift 없는 포인터 이동에 놓는다 — 입력기 조합 중 되풀이는 단축키로 새지 않는다', async () => {
    blur();
    const t = app.tangents!;
    expect(t).not.toBeNull();
    const own = t as unknown as G;
    const down = t.shiftDown.bind(t);
    const up = t.shiftUp.bind(t);
    let downs = 0;
    let ups = 0;
    own.shiftDown = (...a: Parameters<typeof t.shiftDown>): boolean => (downs++, down(...a));
    own.shiftUp = (...a: Parameters<typeof t.shiftUp>): boolean => (ups++, up(...a));
    const hostEl = root.querySelector<HTMLElement>('.viewer-host')!;
    expect(hostEl).not.toBeNull();
    const shift: number[] = [];
    try {
      hold(document.body, { key: 'Shift', code: 'ShiftLeft', shiftKey: true }, REPEATS);
      shift.push(downs, ups);
      window.dispatchEvent(new Event('blur'));
      shift.push(ups);
      hostEl.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, shiftKey: false }));
      shift.push(ups);
    } finally {
      Reflect.deleteProperty(own, 'shiftDown');
      Reflect.deleteProperty(own, 'shiftUp');
      hostEl.dispatchEvent(new MouseEvent('pointerleave', { bubbles: false }));
    }
    // 입력기 조합 중 글 칸(나무 거르기)에서 누르고 있는 ㅗ(KeyH)는 숨기기가 아니다
    inner.panel.setTab('tree');
    await settle();
    const f = filter();
    f.focus();
    const a = app as unknown as G;
    const did: string[] = [];
    a.hideSelection = (): boolean => (did.push('hide'), true);
    try {
      hold(f, { key: 'ㅗ', code: 'KeyH', isComposing: true }, REPEATS);
    } finally {
      Reflect.deleteProperty(a, 'hideSelection');
      blur();
    }
    expect([shift, did]).toEqual([[1, 1, 2, 3], []]);
  });

  it('처음부터 잡히지 않은 약속 거부·예외가 없다', () => {
    expect(uncaught).toEqual([]);
  });
});
