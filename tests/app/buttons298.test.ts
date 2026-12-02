// @vitest-environment jsdom
/**
 * 298차(재발 막기): 오른쪽·가운데 단추·길게 누르기·펜 옆 단추·문맥 메뉴 키 견딤 — 사용자는 주 단추(왼쪽)만 쓰지 않는다(마우스 오른쪽 누름·터치패드 두 손가락 누름,
 * 손가락 길게 누르기, 키보드 메뉴 키·Shift+F10, 가운데 단추(휠 누름), 펜 옆 단추(button 2)·지우개(button 5)). 리드가 적어 둔 기준:
 * (가) 끌기 손잡이·막대(패널 크기 손잡이·단면 손잡이·분해 끌기·방향 잠금)가 주 누름이 아닌 누름으로 끌기를 시작하거나 그 뒤 문맥 메뉴로 끌기 상태가 남으면 어김,
 * (나) 앱 작업 메뉴가 한 번·누른 자리(키는 초점 칸 둘레·3D 보기 가운데)에 열리고 첫 항목 초점·Esc로 연 곳으로 — 두 번 열림·브라우저 메뉴와 함께 뜸·
 *      길게 누르기를 뗀 click이 항목을 누름·움직였는데 메뉴가 뜸·엉뚱한 자리면 어김, (다) 길게 누르기 글 고르기·callout(281차 결정 그대로 — 정적 셈은 touch·clipboard281),
 * (라) 오른쪽·가운데 누름이 한 번만 할 일(잠금 뒤집기·고르기 창·저장)을 하면 어김, (마) 링크 가운데 누름은 새 탭(앱이 막지 않음)·버튼은 일 0.
 * - 1부 정적 글: 끌기를 시작하는 자리마다 주 누름 거르기, contextmenu 듣개 셋(3D 보기·나무 줄·앱 메뉴 — 메뉴 안 브라우저 메뉴 막기), auxclick·mousedown 0.
 * - 2부 실제 앱(StepApp — jsdom, main.ts 차례: 앱 → 번역층 → start, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로 — 278차 꼴):
 *   포인터 사건은 PointerEvent(없으면 MouseEvent + pointerId·pointerType)에 button·buttons·pointerType을 실어 보내고, 길게 누르기는 가짜 시계로 센다.
 *   시험은 어긴 것 목록 전체를 메시지로 낸다. 298차 고치기 전: 펜 옆 단추·지우개가 방향 잠금을 뒤집음(B5), 앱 메뉴 안 오른쪽 누름·메뉴 키에 브라우저 메뉴(B9).
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저(278차와 같은 목록). 13번: 기다림은 마감 안 DOM 조용함·가짜 시계뿐.
 *   18번: 이 파일이 건 시계(앱·코어의 setTimeout·setInterval·requestAnimationFrame)는 파일 끝에 모두 비우고, 감시·가짜를 되돌린다.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { HOLD_MENU_MS } from '../../src/app/aim';
import { StepApp } from '../../src/app/app';
import { closeDialog, dialogOpen } from '../../src/app/dialog';
import { ExplodeDrag } from '../../src/app/explodedrag';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu, menuOpen } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { errorText, type ParseOptions } from '../../src/app/protocol';
import { fake2d, fakeGL } from './fakeview';

const ROOT = join(__dirname, '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
/** dir 아래 .ts 전부(저장소 기준 경로, 이름 차례) */
function tsFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir))
    .sort()
    .flatMap((f) => (statSync(join(ROOT, dir, f)).isDirectory() ? tsFiles(`${dir}/${f}`) : f.endsWith('.ts') ? [`${dir}/${f}`] : []));
}
/** 줄머리 주석(/** … *\/·//)을 뺀 코드(244차 status244 꼴) */
const codeOf = (t: string): string => t.replace(/^\s*\/\*[\s\S]*?\*\//gm, '').replace(/^\s*\/\/.*$/gm, '');
const APP = 'src/app/app.ts';
const MENU = 'src/app/menu.ts';
const TREE = 'src/app/treeview.ts';

// ───────────────────────── 18번: 이 파일이 건 시계 ─────────────────────────

type Timer = ReturnType<typeof setTimeout>;
const real = {
  setTimeout: globalThis.setTimeout,
  clearTimeout: globalThis.clearTimeout,
  setInterval: globalThis.setInterval,
  clearInterval: globalThis.clearInterval,
  raf: globalThis.requestAnimationFrame,
  caf: globalThis.cancelAnimationFrame,
};
const clocks = { timeouts: new Set<Timer>(), intervals: new Set<Timer>(), frames: new Set<number>() };
type G = Record<string, unknown>;
const g = globalThis as unknown as G;

beforeAll(() => {
  g.setTimeout = (fn: unknown, ms?: number, ...args: unknown[]): Timer => {
    const id: Timer = real.setTimeout(() => {
      clocks.timeouts.delete(id);
      if (typeof fn === 'function') (fn as (...a: unknown[]) => void)(...args);
    }, ms);
    clocks.timeouts.add(id);
    return id;
  };
  g.clearTimeout = (id: Timer | undefined): void => {
    if (id !== undefined) clocks.timeouts.delete(id);
    real.clearTimeout(id);
  };
  g.setInterval = (fn: unknown, ms?: number, ...args: unknown[]): Timer => {
    const id: Timer = real.setInterval(() => {
      if (typeof fn === 'function') (fn as (...a: unknown[]) => void)(...args);
    }, ms);
    clocks.intervals.add(id);
    return id;
  };
  g.clearInterval = (id: Timer | undefined): void => {
    if (id !== undefined) clocks.intervals.delete(id);
    real.clearInterval(id);
  };
  if (typeof real.raf === 'function') {
    g.requestAnimationFrame = (fn: FrameRequestCallback): number => {
      const id = real.raf.call(globalThis, (t: number) => {
        clocks.frames.delete(id);
        fn(t);
      });
      clocks.frames.add(id);
      return id;
    };
    g.cancelAnimationFrame = (id: number): void => {
      clocks.frames.delete(id);
      real.caf.call(globalThis, id);
    };
  }
});

afterAll(() => {
  for (const id of clocks.timeouts) real.clearTimeout(id);
  for (const id of clocks.intervals) real.clearInterval(id);
  if (typeof real.caf === 'function') for (const id of clocks.frames) real.caf.call(globalThis, id);
  clocks.timeouts.clear();
  clocks.intervals.clear();
  clocks.frames.clear();
  Object.assign(g, { setTimeout: real.setTimeout, clearTimeout: real.clearTimeout, setInterval: real.setInterval, clearInterval: real.clearInterval });
  if (typeof real.raf === 'function') Object.assign(g, { requestAnimationFrame: real.raf, cancelAnimationFrame: real.caf });
});

// ───────────────────────── 1부: 정적 글 ─────────────────────────

describe('298차 누름 단추 감사(정적 글)', () => {
  it('(가) 끌기·일을 누름에서 시작하는 자리는 주 누름만, (나) contextmenu 듣개는 3D 보기·나무 줄·앱 메뉴 셋, auxclick·mousedown 0 — 어긴 것 0', () => {
    const bad: string[] = [];
    const src = tsFiles('src').map((f) => [f, codeOf(read(f))] as const);
    const code = (f: string): string => src.find(([x]) => x === f)?.[1] ?? '';
    const need: [string, string, RegExp][] = [
      ['패널 크기 손잡이(resize.ts down)', 'src/app/resize.ts', /private down\(e: PointerEvent\): void \{\n\s*if \(e\.button !== 0\) return;/],
      ['단면 손잡이(sectionbar.ts)', 'src/app/sectionbar.ts', /this\.handle\.addEventListener\('pointerdown', \(e\) => \{\n\s*if \(e\.button !== 0\) return;/],
      ['분해 끌기(explodedrag.ts claim)', 'src/app/explodedrag.ts', /\(q\.pointerType !== 'touch' && q\.button !== 0\)/],
      ['방향 잠금 단추(app.ts measureLock)', APP, /this\.measureLock\.addEventListener\('pointerdown', \(e\) => \{\n\s*if \(e\.pointerType === 'mouse' \|\| e\.button !== 0\) return void \(lockPressedAt = -Infinity\);/],
      ['정밀 조준·길게 누르기(aim.ts onDown) — 손가락만', 'src/app/aim.ts', /private onDown\(e: PointerEvent\): void \{\n\s*if \(e\.pointerType !== 'touch' \|\| e\.target !== this\.canvas\) return;/],
      ['나무 줄 길게 누르기(treeview.ts holdStart) — 손가락만', TREE, /if \(ev\.pointerType !== 'touch' \|\| !ev\.isPrimary\) return;/],
      ['3D 보기 오른쪽 누름 기억(app.ts)', APP, /rightDown = e\.button === 2 \? \{ x: e\.clientX, y: e\.clientY \} : null;/],
      ['앱 메뉴 안 브라우저 메뉴 막기(menu.ts openMenu)', MENU, /el\.addEventListener\('contextmenu', \(e\) => e\.preventDefault\(\)\);/],
    ];
    for (const [what, f, re] of need) if (!re.test(code(f))) bad.push(`${what}: 줄 없음 ${re}`);
    const ctx = src.flatMap(([f, t]) => [...t.matchAll(/addEventListener\('contextmenu'/g)].map(() => f));
    const aux = src.filter(([, t]) => /auxclick|mousedown|'mouseup'/.test(t)).map(([f]) => f);
    expect([bad, ctx, aux]).toEqual([[], [APP, MENU, TREE], []]);
  });
});

// ───────────────────────── 2부: 실제 앱 ─────────────────────────

/** 해석 워커 대신(화면 쪽 — 277차 꼴: 같은 해석 함수) */
class FakeWorker {
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  postMessage(m: { id: number; type: string; name?: string; bytes?: ArrayBuffer; options?: ParseOptions }): void {
    setTimeout(() => {
      if (m.type === 'parse')
        void parseStepFile(m.name!, m.bytes!, () => {}, m.options).then(
          (result) => {
            packSceneNormals(result.scene);
            this.onmessage?.({ data: { id: m.id, type: 'done', result } });
          },
          (e: unknown) => this.onmessage?.({ data: { id: m.id, type: 'error', message: String(e) } }),
        );
      else if (m.type === 'surfaces') this.onmessage?.({ data: { id: m.id, type: 'surfaces', data: null } });
    }, 0);
  }
  terminate(): void {}
}

/** matchMedia 흉내: 넓은 화면·마우스(바뀜 없음) */
function fakeMatchMedia(q: string): unknown {
  return {
    matches: false,
    media: q,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => true,
  };
}

interface Press {
  id?: number;
  kind?: string;
  button?: number;
  buttons?: number;
  x?: number;
  y?: number;
  t?: number;
  key?: string;
}
/** 포인터·마우스 사건(PointerEvent가 없으면 MouseEvent에 pointerId·pointerType), t면 그 timeStamp */
function pev(type: string, o: Press = {}): MouseEvent {
  const init = { bubbles: true, cancelable: true, composed: true, clientX: o.x ?? 0, clientY: o.y ?? 0, button: o.button ?? 0, buttons: o.buttons ?? 0, pointerId: o.id ?? 1, pointerType: o.kind ?? 'mouse', isPrimary: true };
  let e: MouseEvent;
  if (typeof PointerEvent === 'function') e = new PointerEvent(type, init);
  else {
    e = new MouseEvent(type, init);
    Object.defineProperty(e, 'pointerId', { value: init.pointerId });
    Object.defineProperty(e, 'pointerType', { value: init.pointerType });
    Object.defineProperty(e, 'isPrimary', { value: true });
  }
  if (o.t !== undefined) Object.defineProperty(e, 'timeStamp', { value: o.t });
  return e;
}
const key = (k: string, shift = false): KeyboardEvent => new KeyboardEvent('keydown', { key: k, shiftKey: shift, bubbles: true, cancelable: true });

/** 주 누름이 아닌 누름(Pointer Events 3 — 오른쪽 2·가운데 1·펜 옆 단추 2·지우개 5) */
const OFF: [string, Press][] = [
  ['마우스 오른쪽', { kind: 'mouse', button: 2, buttons: 2 }],
  ['마우스 가운데', { kind: 'mouse', button: 1, buttons: 4 }],
  ['펜 옆 단추', { kind: 'pen', button: 2, buttons: 2 }],
  ['펜 지우개', { kind: 'pen', button: 5, buttons: 32 }],
];

/** 시험이 들여다보는 앱 안(비공개 칸) */
interface Inner {
  measureLock: HTMLButtonElement;
  fileInput: HTMLInputElement;
  resizer: { drag: unknown };
  sectionBar: { drag: unknown; handle: HTMLElement } | null;
  panel: { setTab(t: string): void };
  toggleMeasureLock(): void;
}

describe('298차 실제 앱: 오른쪽·가운데 단추·길게 누르기·펜 옆 단추·메뉴 키', () => {
  let root: HTMLElement;
  let app: StepApp;
  let inner: Inner;
  let unlocalize: (() => void) | null = null;
  const proto = Element.prototype as unknown as { setPointerCapture?: unknown };
  const saved = {
    href: location.href,
    lang: document.documentElement.lang,
    worker: g.Worker,
    getContext: HTMLCanvasElement.prototype.getContext,
    rect: Element.prototype.getBoundingClientRect,
    capture: Object.getOwnPropertyDescriptor(Element.prototype, 'setPointerCapture'),
    ro: g.ResizeObserver,
    mm: g.matchMedia,
  };
  /** 포인터 잡기 부름(요소 이름) */
  const captured: string[] = [];
  /** 잡히지 않은 약속 거부·예외(process·창) */
  const uncaught: string[] = [];
  const onRejection = (r: unknown): void => void uncaught.push(`unhandledRejection: ${errorText(r)}`);
  const onException = (e: unknown): void => void uncaught.push(`uncaughtException: ${errorText(e)}`);
  const onWindowError = (ev: ErrorEvent): void => void uncaught.push(`window error: ${ev.message}`);

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(278차와 같은 목록)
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
    g.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
    g.matchMedia = fakeMatchMedia;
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
    proto.setPointerCapture = function (this: Element): void {
      captured.push(this.className || this.tagName);
    };
  });

  afterAll(() => {
    closeMenu();
    closeDialog();
    unlocalize?.();
    root?.remove();
    process.off('unhandledRejection', onRejection);
    process.off('uncaughtException', onException);
    window.removeEventListener('error', onWindowError);
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    if (saved.capture) Object.defineProperty(Element.prototype, 'setPointerCapture', saved.capture);
    else delete proto.setPointerCapture;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
    history.replaceState(null, '', saved.href);
    document.documentElement.lang = saved.lang;
  });

  const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  /** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, 277차 꼴) */
  async function settle(): Promise<void> {
    let last = Date.now();
    const end = last + 15_000;
    const mo = new MutationObserver(() => (last = Date.now()));
    mo.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
    try {
      await frame();
      await frame();
      while (Date.now() - last < 40 && Date.now() < end) await new Promise((r) => setTimeout(r, Math.max(1, 40 - (Date.now() - last))));
    } finally {
      mo.disconnect();
    }
    if (Date.now() - last < 40) throw new Error('기다림 끝: DOM이 조용해지지 않음');
  }
  /** 앱 → 번역층 → start(main.ts 차례) → 예제 */
  async function ready(): Promise<void> {
    if (app?.doc) return;
    history.replaceState(null, '', '/');
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    inner = app as unknown as Inner;
    unlocalize = await installLocalization(root);
    await app.start();
    await settle();
    expect(await app.openSample()).toBe(true);
    await settle();
  }
  const menus = (): number => document.querySelectorAll('.menu').length;
  /** 열린 화면 점 메뉴의 기준점(연 자리) */
  const spot = (): [number, number] | null => {
    const a = document.querySelector<HTMLElement>('.menu-point');
    return a ? [parseFloat(a.style.left), parseFloat(a.style.top)] : null;
  };
  const firstItem = (): HTMLElement | null => document.querySelector<HTMLElement>('.menu .menu-item:not([disabled])');

  it('(가)(라) 끌기 손잡이·분해 끌기·방향 잠금 단추: 오른쪽·가운데·펜 옆 단추·지우개 누름(+ 끌기·문맥 메뉴, 떼기 없음)은 끌기·포인터 잡기·크기·저장·잠금을 시작하지 않는다 — 주 누름은 시작(대조)', async () => {
    await ready();
    app.setSectionAxis('x');
    await settle();
    const v = app.viewer!;
    const bar = inner.sectionBar!;
    const resizer = inner.resizer;
    const grip = root.querySelector<HTMLElement>('.panel-resizer')!;
    const handle = bar.handle;
    const lock = inner.measureLock;
    const panelW = (): string => root.style.getPropertyValue('--panel-w');
    const moves = vi.spyOn(v, 'moveSectionByPixels');
    let locks = 0;
    const lockSpy = vi.spyOn(inner, 'toggleMeasureLock').mockImplementation(() => void locks++);
    const writes = vi.spyOn(Storage.prototype, 'setItem');
    let starts = 0;
    let claim: ((q: unknown) => boolean) | null = null;
    const drag = new ExplodeDrag({ canvas: v.canvas, setPointerClaim: (h: { claim(q: unknown): boolean } | null) => void (claim = h ? (q) => h.claim(q) : null) } as never, {
      direct: () => true,
      start: () => (starts++, true),
      move: () => {},
      end: () => {},
    });
    const ask = (p: Press, id: number): boolean => !!claim?.({ phase: 'drag', pointerId: id, pointerType: p.kind, button: p.button, x: 10, y: 10, at: { x: 20, y: 10 }, pointers: 1, held: 0 });
    const bad: string[] = [];
    const control: [string, unknown][] = [];
    captured.length = 0;
    try {
      const w0 = panelW();
      let id = 40;
      for (const [name, p] of OFF) {
        id++;
        // 누름 → 40 px 끌기 → 문맥 메뉴(브라우저 것 — 앱 메뉴가 아닌 칸) — 메뉴가 떠 pointerup은 오지 않는다
        for (const [what, el] of [
          ['패널 크기 손잡이', grip],
          ['단면 손잡이', handle],
        ] as const) {
          el.dispatchEvent(pev('pointerdown', { id, ...p, x: 500, y: 300 }));
          el.dispatchEvent(pev('pointermove', { id, ...p, x: 460, y: 300 }));
          el.dispatchEvent(pev('contextmenu', { id, ...p, x: 460, y: 300 }));
          if (what === '패널 크기 손잡이' && (resizer.drag || grip.classList.contains('active') || document.body.classList.contains('resizing'))) bad.push(`${name}: ${what} 끌기 상태 남음`);
          if (what === '단면 손잡이' && (bar.drag || handle.classList.contains('dragging'))) bad.push(`${name}: ${what} 끌기 상태 남음`);
        }
        if (panelW() !== w0) bad.push(`${name}: 패널 폭 「${w0}」 → 「${panelW()}」`);
        if (ask(p, id)) bad.push(`${name}: 분해 끌기가 포인터를 맡음`);
        const before = locks;
        lock.dispatchEvent(pev('pointerdown', { id, ...p, x: 10, y: 10 }));
        if (locks !== before) bad.push(`${name}: 방향 잠금 단추가 잠금을 뒤집음(주 누름 아님 — click도 오지 않는 누름)`);
      }
      if (moves.mock.calls.length) bad.push(`단면 옮김 ${moves.mock.calls.length}번`);
      if (captured.length) bad.push(`포인터 잡기 ${captured.join('·')}`);
      if (writes.mock.calls.length) bad.push(`저장소 쓰기 ${writes.mock.calls.map((c) => c[0]).join('·')}`);
      if (starts) bad.push(`분해 끌기 시작 ${starts}번`);
      // 대조: 주 누름(마우스 왼쪽·펜 끝)은 시작한다 — 셈이 비지 않게
      grip.dispatchEvent(pev('pointerdown', { id: 60, kind: 'mouse', button: 0, buttons: 1, x: 500, y: 300 }));
      control.push(['패널 크기 손잡이 왼쪽 누름 — 끌기', !!resizer.drag && grip.classList.contains('active')]);
      grip.dispatchEvent(pev('pointercancel', { id: 60, kind: 'mouse', x: 500, y: 300 }));
      control.push(['취소하면 끝', !resizer.drag && !document.body.classList.contains('resizing')]);
      handle.dispatchEvent(pev('pointerdown', { id: 61, kind: 'pen', button: 0, buttons: 1, x: 500, y: 300 }));
      handle.dispatchEvent(pev('pointermove', { id: 61, kind: 'pen', button: -1, buttons: 1, x: 500, y: 260 }));
      control.push(['단면 손잡이 펜 끝 — 끌기·옮김', !!bar.drag && moves.mock.calls.length === 1]);
      handle.dispatchEvent(pev('pointerup', { id: 61, kind: 'pen', x: 500, y: 260 }));
      control.push(['떼면 끝', !bar.drag && !handle.classList.contains('dragging')]);
      control.push(['분해 끌기 왼쪽 누름 — 맡음', ask({ kind: 'mouse', button: 0 }, 62)]);
      lock.dispatchEvent(pev('pointerdown', { id: 63, kind: 'pen', button: 0, buttons: 1, x: 10, y: 10 }));
      lock.dispatchEvent(pev('pointerdown', { id: 64, kind: 'touch', button: 0, buttons: 1, x: 10, y: 10 }));
      control.push(['방향 잠금 단추 펜 끝·손가락 — 잠금 두 번', locks]);
    } finally {
      drag.dispose();
      moves.mockRestore();
      lockSpy.mockRestore();
      writes.mockRestore();
      app.setSectionAxis(null);
    }
    await settle();
    expect([bad, control, uncaught], bad.join('\n')).toEqual([
      [],
      [
        ['패널 크기 손잡이 왼쪽 누름 — 끌기', true],
        ['취소하면 끝', true],
        ['단면 손잡이 펜 끝 — 끌기·옮김', true],
        ['떼면 끝', true],
        ['분해 끌기 왼쪽 누름 — 맡음', true],
        ['방향 잠금 단추 펜 끝·손가락 — 잠금 두 번', 2],
      ],
      [],
    ]);
  }, 30_000);

  it('(나) 3D 보기·나무 줄 작업 메뉴: 오른쪽 누름·펜 옆 단추·메뉴 키·길게 누르기에 한 번·누른 자리(키는 3D 가운데·초점 줄 둘레), 끌거나 움직이면 0, 메뉴 안 오른쪽·가운데 누름·메뉴 키는 브라우저 메뉴를 막고 명령 0', async () => {
    await ready();
    closeMenu();
    const v = app.viewer!;
    const rows: [string, unknown][] = [];
    let T = 1e9;
    // ── 3D 보기: 오른쪽 누름·펜 옆 단추 → 그 자리 메뉴 하나(브라우저 메뉴 막음) ──
    for (const [name, p] of [OFF[0]!, OFF[2]!]) {
      T += 5000;
      v.canvas.dispatchEvent(pev('pointerdown', { id: 3, ...p, x: 300, y: 200, t: T }));
      const shown = v.canvas.dispatchEvent(pev('contextmenu', { id: 3, ...p, x: 300, y: 200, t: T + 120 }));
      v.canvas.dispatchEvent(pev('pointerup', { id: 3, ...p, buttons: 0, x: 300, y: 200, t: T + 150 }));
      rows.push([`3D 보기 ${name}: 메뉴 수·자리·브라우저 메뉴`, [menus(), spot(), shown]]);
      closeMenu();
    }
    // 오른쪽으로 끌어 옮긴 뒤 뗄 때 온 contextmenu(Windows — 코어 이동): 열지 않음
    T += 5000;
    v.canvas.dispatchEvent(pev('pointerdown', { id: 3, ...OFF[0]![1], x: 300, y: 200, t: T }));
    v.canvas.dispatchEvent(pev('pointermove', { id: 3, ...OFF[0]![1], button: -1, x: 360, y: 200, t: T + 300 }));
    const dragged = v.canvas.dispatchEvent(pev('contextmenu', { id: 3, ...OFF[0]![1], x: 360, y: 200, t: T + 1500 }));
    v.canvas.dispatchEvent(pev('pointerup', { id: 3, ...OFF[0]![1], buttons: 0, x: 360, y: 200, t: T + 1510 }));
    rows.push(['3D 보기 오른쪽으로 끌어 옮긴 뒤: 메뉴 수·브라우저 메뉴', [menus(), dragged]]);
    // 가운데 누름(코어 이동)·auxclick: 메뉴 0
    T += 5000;
    v.canvas.dispatchEvent(pev('pointerdown', { id: 3, ...OFF[1]![1], x: 300, y: 200, t: T }));
    v.canvas.dispatchEvent(pev('pointerup', { id: 3, ...OFF[1]![1], buttons: 0, x: 300, y: 200, t: T + 100 }));
    v.canvas.dispatchEvent(pev('auxclick', { id: 3, ...OFF[1]![1], buttons: 0, x: 300, y: 200, t: T + 101 }));
    rows.push(['3D 보기 가운데 누름: 메뉴 수', menus()]);
    // 메뉴 키(캔버스 초점, 누른 지 1초 넘게): 3D 보기 가운데에 하나, 첫 항목 초점, Esc는 캔버스로
    T += 5000;
    v.canvas.dispatchEvent(pev('pointerdown', { id: 3, kind: 'mouse', button: 0, buttons: 1, x: 300, y: 200, t: T }));
    v.canvas.dispatchEvent(pev('pointerup', { id: 3, kind: 'mouse', x: 300, y: 200, t: T + 80 }));
    v.canvas.focus();
    v.canvas.dispatchEvent(key('ContextMenu'));
    const keyShown = v.canvas.dispatchEvent(pev('contextmenu', { id: -1, kind: '', x: 1, y: 599, t: T + 3000 }));
    const keyFocus = document.activeElement === firstItem();
    const keySpot = spot();
    const n3 = menus();
    (document.activeElement ?? document).dispatchEvent(key('Escape'));
    rows.push(['3D 보기 메뉴 키: 메뉴 수·자리·첫 항목 초점·브라우저 메뉴·Esc 뒤 초점', [n3, keySpot, keyFocus, keyShown, menuOpen(), document.activeElement === v.canvas]]);
    // 손가락 길게 누르기: 500 ms에 그 자리 하나(Android 손가락 contextmenu는 더 열지 않음), 움직이면 0
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      v.canvas.dispatchEvent(pev('pointerdown', { id: 71, kind: 'touch', buttons: 1, x: 200, y: 150 }));
      vi.advanceTimersByTime(HOLD_MENU_MS);
      const touchShown = v.canvas.dispatchEvent(pev('contextmenu', { id: 71, kind: 'touch', x: 200, y: 150 }));
      vi.advanceTimersByTime(HOLD_MENU_MS);
      rows.push(['3D 보기 길게 누르기: 메뉴 수·자리·브라우저 메뉴', [menus(), spot(), touchShown]]);
      v.canvas.dispatchEvent(pev('pointerup', { id: 71, kind: 'touch', x: 200, y: 150 }));
      closeMenu();
      v.canvas.dispatchEvent(pev('pointerdown', { id: 72, kind: 'touch', buttons: 1, x: 200, y: 150 }));
      v.canvas.dispatchEvent(pev('pointermove', { id: 72, kind: 'touch', buttons: 1, x: 200, y: 190 }));
      vi.advanceTimersByTime(HOLD_MENU_MS * 2);
      rows.push(['3D 보기 길게 누르며 움직임: 메뉴 수', menus()]);
      v.canvas.dispatchEvent(pev('pointerup', { id: 72, kind: 'touch', x: 200, y: 190 }));
    } finally {
      vi.useRealTimers();
    }
    closeMenu();
    await settle();

    // ── 나무 줄 ──
    inner.panel.setTab('tree');
    await settle();
    const row = (): HTMLElement => root.querySelector<HTMLElement>('.tree-row[data-key]')!;
    const rowKey = row().dataset.key;
    for (const [name, p] of [OFF[0]!, OFF[2]!]) {
      T += 5000;
      row().dispatchEvent(pev('pointerdown', { id: 5, ...p, x: 40, y: 120, t: T }));
      const shown = row().dispatchEvent(pev('contextmenu', { id: 5, ...p, x: 40, y: 120, t: T + 100 }));
      rows.push([`나무 줄 ${name}: 메뉴 수·자리·브라우저 메뉴`, [menus(), spot(), shown]]);
      // 메뉴 안: 오른쪽·가운데·펜 옆 단추 누름과 문맥 메뉴 — 메뉴는 그대로 하나, 브라우저 메뉴는 막고 명령 0
      const menuEl = document.querySelector('.menu');
      const item = firstItem()!;
      const inside: unknown[] = [];
      for (const [, q] of OFF.slice(0, 3)) {
        item.dispatchEvent(pev('pointerdown', { id: 6, ...q, x: 60, y: 140, t: T + 200 }));
        item.dispatchEvent(pev('pointerup', { id: 6, ...q, buttons: 0, x: 60, y: 140, t: T + 260 }));
        inside.push(q.button === 1 ? item.dispatchEvent(pev('auxclick', { id: 6, ...q, buttons: 0, x: 60, y: 140 })) : item.dispatchEvent(pev('contextmenu', { id: 6, ...q, x: 60, y: 140, t: T + 270 })));
      }
      // 메뉴 항목에 초점을 둔 채 메뉴 키·Shift+F10
      item.focus();
      item.dispatchEvent(key('F10', true));
      inside.push(item.dispatchEvent(pev('contextmenu', { id: -1, kind: '', x: 60, y: 140, t: T + 400 })));
      rows.push([`나무 줄 ${name} → 메뉴 안 오른쪽·가운데(auxclick)·펜 옆 단추·Shift+F10: 브라우저 메뉴 막음·메뉴 그대로`, [inside, menus(), document.querySelector('.menu') === menuEl]]);
      closeMenu();
    }
    // 메뉴 키(초점 줄 — 브라우저가 초점 칸 자리 좌표로 보냄): 그 줄 둘레 하나·첫 항목 초점·Esc는 그 줄로
    T += 5000;
    row().focus();
    row().dispatchEvent(key('F10', true));
    const keyRowShown = row().dispatchEvent(pev('contextmenu', { id: -1, kind: '', x: 1, y: 143, t: T }));
    const rowFocus = document.activeElement === firstItem();
    const rowSpot = spot();
    const nRow = menus();
    (document.activeElement ?? document).dispatchEvent(key('Escape'));
    rows.push(['나무 줄 Shift+F10: 메뉴 수·자리·첫 항목 초점·브라우저 메뉴·Esc 뒤 그 줄', [nRow, rowSpot, rowFocus, keyRowShown, menuOpen(), (document.activeElement as HTMLElement | null)?.dataset.key === rowKey]]);
    // 손가락 길게 누르기: 500 ms에 하나, 연 뒤 온 Android contextmenu·뗀 손가락 click은 거름, 세는 중 contextmenu면 그것으로 하나, 움직이면 0
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      T += 5000;
      row().dispatchEvent(pev('pointerdown', { id: 91, kind: 'touch', buttons: 1, x: 40, y: 120, t: T }));
      vi.advanceTimersByTime(HOLD_MENU_MS);
      const late = row().dispatchEvent(pev('contextmenu', { id: 91, kind: 'touch', x: 40, y: 120, t: T + HOLD_MENU_MS + 50 }));
      const held = [menus(), spot(), late];
      document.dispatchEvent(pev('pointerup', { id: 91, kind: 'touch', x: 40, y: 120, t: T + HOLD_MENU_MS + 100 }));
      const was = document.querySelector('.menu');
      firstItem()?.dispatchEvent(pev('click', { x: 40, y: 125, t: T + HOLD_MENU_MS + 150 }));
      rows.push(['나무 줄 길게 누르기: 메뉴 수·자리·늦은 contextmenu 브라우저 메뉴 → 뗀 손가락 click 뒤 메뉴 그대로', [held, menus(), document.querySelector('.menu') === was]]);
      closeMenu();
      T += 5000;
      row().dispatchEvent(pev('pointerdown', { id: 92, kind: 'touch', buttons: 1, x: 40, y: 120, t: T }));
      vi.advanceTimersByTime(300);
      row().dispatchEvent(pev('contextmenu', { id: 92, kind: 'touch', x: 40, y: 120, t: T + 300 }));
      vi.advanceTimersByTime(HOLD_MENU_MS);
      rows.push(['나무 줄 세는 중 Android contextmenu: 메뉴 수', menus()]);
      document.dispatchEvent(pev('pointerup', { id: 92, kind: 'touch', x: 40, y: 120, t: T + 900 }));
      closeMenu();
      T += 5000;
      row().dispatchEvent(pev('pointerdown', { id: 93, kind: 'touch', buttons: 1, x: 40, y: 120, t: T }));
      document.dispatchEvent(pev('pointermove', { id: 93, kind: 'touch', buttons: 1, x: 40, y: 160, t: T + 100 }));
      vi.advanceTimersByTime(HOLD_MENU_MS * 2);
      rows.push(['나무 줄 길게 누르며 움직임(목록 굴리기): 메뉴 수', menus()]);
      document.dispatchEvent(pev('pointerup', { id: 93, kind: 'touch', x: 40, y: 160, t: T + 1100 }));
    } finally {
      vi.useRealTimers();
    }
    closeMenu();
    await settle();
    expect([rows, uncaught]).toEqual([
      [
        ['3D 보기 마우스 오른쪽: 메뉴 수·자리·브라우저 메뉴', [1, [300, 200], false]],
        ['3D 보기 펜 옆 단추: 메뉴 수·자리·브라우저 메뉴', [1, [300, 200], false]],
        ['3D 보기 오른쪽으로 끌어 옮긴 뒤: 메뉴 수·브라우저 메뉴', [0, false]],
        ['3D 보기 가운데 누름: 메뉴 수', 0],
        ['3D 보기 메뉴 키: 메뉴 수·자리·첫 항목 초점·브라우저 메뉴·Esc 뒤 초점', [1, [400, 300], true, false, false, true]],
        ['3D 보기 길게 누르기: 메뉴 수·자리·브라우저 메뉴', [1, [200, 150], false]],
        ['3D 보기 길게 누르며 움직임: 메뉴 수', 0],
        ['나무 줄 마우스 오른쪽: 메뉴 수·자리·브라우저 메뉴', [1, [40, 120], false]],
        ['나무 줄 마우스 오른쪽 → 메뉴 안 오른쪽·가운데(auxclick)·펜 옆 단추·Shift+F10: 브라우저 메뉴 막음·메뉴 그대로', [[false, true, false, false], 1, true]],
        ['나무 줄 펜 옆 단추: 메뉴 수·자리·브라우저 메뉴', [1, [40, 120], false]],
        ['나무 줄 펜 옆 단추 → 메뉴 안 오른쪽·가운데(auxclick)·펜 옆 단추·Shift+F10: 브라우저 메뉴 막음·메뉴 그대로', [[false, true, false, false], 1, true]],
        ['나무 줄 Shift+F10: 메뉴 수·자리·첫 항목 초점·브라우저 메뉴·Esc 뒤 그 줄', [1, [1, 143], true, false, false, true]],
        ['나무 줄 길게 누르기: 메뉴 수·자리·늦은 contextmenu 브라우저 메뉴 → 뗀 손가락 click 뒤 메뉴 그대로', [[1, [40, 120], false], 1, true]],
        ['나무 줄 세는 중 Android contextmenu: 메뉴 수', 1],
        ['나무 줄 길게 누르며 움직임(목록 굴리기): 메뉴 수', 0],
      ],
      [],
    ]);
  }, 30_000);

  it('(라)(마) 버튼·링크에 오른쪽·가운데·펜 옆 단추·지우개 누름: 일 0(메뉴·대화 상자·파일 고르기 창·저장소 쓰기·잠금·측정), 링크 가운데 누름은 막지 않음(새 탭)', async () => {
    await ready();
    closeMenu();
    await settle();
    let locks = 0;
    const lockSpy = vi.spyOn(inner, 'toggleMeasureLock').mockImplementation(() => void locks++);
    const writes = vi.spyOn(Storage.prototype, 'setItem');
    const picks = vi.spyOn(inner.fileInput, 'click').mockImplementation(() => {});
    const bad: string[] = [];
    const host = root.querySelector('.viewer-host');
    // 3D 보기 칸 안 단추(코어 덧그림)는 위 3D 보기 시험 몫 — 앱 버튼만
    const buttons = [...root.querySelectorAll<HTMLButtonElement>('button')].filter((b) => !host?.contains(b));
    const links = [...root.querySelectorAll<HTMLAnchorElement>('a[href]')];
    const measuring = app.measuring;
    try {
      let id = 200;
      for (const b of buttons)
        for (const [name, p] of OFF) {
          id++;
          b.dispatchEvent(pev('pointerdown', { id, ...p, x: 5, y: 5 }));
          b.dispatchEvent(pev('pointerup', { id, ...p, buttons: 0, x: 5, y: 5 }));
          if (p.button === 1) b.dispatchEvent(pev('auxclick', { id, ...p, buttons: 0, x: 5, y: 5 }));
          if (menuOpen() || dialogOpen()) {
            bad.push(`${b.getAttribute('aria-label') ?? b.textContent}: ${name} 누름에 ${menuOpen() ? '메뉴' : '대화 상자'}`);
            closeMenu();
            closeDialog();
          }
        }
      for (const a of links) {
        a.dispatchEvent(pev('pointerdown', { id: 300, ...OFF[1]![1], x: 5, y: 5 }));
        a.dispatchEvent(pev('pointerup', { id: 300, ...OFF[1]![1], buttons: 0, x: 5, y: 5 }));
        if (!a.dispatchEvent(pev('auxclick', { id: 300, ...OFF[1]![1], buttons: 0, x: 5, y: 5 }))) bad.push(`${a.href}: 가운데 누름(새 탭)을 막음`);
      }
      if (locks) bad.push(`방향 잠금 뒤집음 ${locks}번`);
      if (picks.mock.calls.length) bad.push(`파일 고르기 창 ${picks.mock.calls.length}번`);
      if (writes.mock.calls.length) bad.push(`저장소 쓰기 ${writes.mock.calls.map((c) => c[0]).join('·')}`);
      if (app.measuring !== measuring) bad.push('측정이 바뀜');
    } finally {
      lockSpy.mockRestore();
      writes.mockRestore();
      picks.mockRestore();
    }
    await settle();
    expect([buttons.length > 20, links.length, bad, uncaught], bad.join('\n')).toEqual([true, 2, [], []]);
  }, 30_000);
});
