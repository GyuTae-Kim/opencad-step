// @vitest-environment jsdom
/**
 * 278차(재발 막기): 입력 방식 바꿈 견딤 — 노트북 겸 태블릿(2-in-1·키보드를 뗀 태블릿 모드·외부 마우스·펜)은 쓰는 동안 입력 방식이 바뀐다
 * (손가락 질의 `(pointer: coarse)`가 change, 한 화면에서 pointerType touch·mouse·pen을 섞음). 리드가 적어 둔 기준:
 * (가) 시작할 때 한 번 정한 입력 방식 값이 바뀐 뒤에도 옛 꼴로 남으면 어김, (나) 손가락과 마우스·펜을 섞을 때 앞 입력 상태가 남아 뒤 입력이 잘못 동작하면 어김,
 * (다) 입력 방식에 맞춘 안내 글이 바뀐 방식과 다르면 어김, (라) 손가락으로 바뀌어도 누름 칸이 24px 밑으로 남으면 어김.
 * - 1부 정적 글: 앱이 만든 미디어 목록은 모두 change를 듣고(처음 한 번 읽은 값이 남지 않게), 손가락·마우스 꼴(안내 .coarse-only·.fine-only,
 *   손가락 누름 칸 44px)은 CSS 질의라 바뀌면 따라간다. 쓰는 입력 방식 질의는 (pointer: coarse)·(pointer: fine)뿐(hover·any-pointer가 생기면 표를 다시).
 * - 2부 실제 앱(StepApp — jsdom, main.ts 차례: 앱 → 번역층 → start, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로 — 277차 꼴).
 *   matchMedia는 손가락 값을 바꾸며 바뀐 목록에 change를 보내는 가짜(resize261 꼴), 포인터 사건은 aim.ts touchPointerEvent(pointerType을 붙임).
 *   손가락으로 시작 → 마우스를 꽂음(change) → 다시 뗌에서 파일 고르기 거르개·측정·면 고르기 안내가 그때 방식인지, 손가락·펜 누름 뒤 마우스 누름·
 *   손가락 길게 누름(정밀 조준·나무 줄 작업 메뉴) 뒤 마우스·펜 누름에 앞 상태가 남지 않는지. 시험은 어긴 것 목록 전체를 메시지로 낸다.
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저(277차와 같은 목록). 13번: 기다림은 마감 안 DOM 조용함·가짜 시계뿐.
 *   18번: 이 파일이 건 시계(앱·코어의 setTimeout·setInterval·requestAnimationFrame)는 파일 끝에 모두 비운다.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AIM_HOLD_MS, HOLD_MENU_MS, touchPointerEvent } from '../../src/app/aim';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { OPEN_ACCEPT } from '../../src/app/files';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { faceHint, measureHint, panelMeasureHint } from '../../src/app/measure';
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
const APP = 'src/app/app.ts';
const CSS = 'src/app/styles.css';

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

/** @media 덩이마다 [조건, 몸](주석을 뺀 글에서 중괄호 짝으로 — 277차 꼴) */
function mediaBlocks(css: string): [string, string][] {
  const out: [string, string][] = [];
  for (const m of css.matchAll(/@media([^{]*)\{/g)) {
    const start = m.index! + m[0].length;
    let depth = 1;
    let i = start;
    for (; i < css.length && depth; i++) {
      if (css[i] === '{') depth++;
      else if (css[i] === '}') depth--;
    }
    out.push([m[1]!.trim(), css.slice(start, i - 1)]);
  }
  return out;
}

describe('278차 입력 방식 질의(정적 글)', () => {
  it('(가) 앱이 만든 미디어 목록은 모두 change를 듣고, (다)(라) 손가락·마우스 꼴(안내·누름 칸)은 CSS 질의라 바뀌면 따라간다 — 어긴 것 0', () => {
    const bad: string[] = [];
    const src = tsFiles('src').map((f) => [f, read(f)] as const);
    // 미디어 목록(앱 생성자 — this.<이름> = … matchMedia(…))마다 change 듣기가 src 어딘가에(좁은 화면은 패널 손잡이 resize.ts가 듣는다)
    const lists = [...read(APP).matchAll(/this\.(\w+) = typeof matchMedia === 'function' \? matchMedia\(/g)].map((m) => m[1]!);
    for (const name of lists) if (!src.some(([, t]) => t.includes(`this.${name}?.addEventListener('change'`))) bad.push(`${name}: change 듣기 없음 — 처음 한 번 읽은 값이 남는다`);
    for (const [f, t] of src) if (f !== APP && /matchMedia\(/.test(t)) bad.push(`${f}: 미디어 질의를 따로 읽음(앱 목록·듣기 밖)`);
    const css = read(CSS).replace(/\/\*[\s\S]*?\*\//g, '');
    // 쓰는 입력 방식 질의(hover·any-pointer·any-hover가 새로 생기면 278차 표를 다시 보고 여기에)
    const feats = [...new Set([...css.matchAll(/\((any-pointer|any-hover|hover|pointer):\s*(\w+)\)/g)].map((m) => `${m[1]}: ${m[2]}`))].sort();
    const blocks = mediaBlocks(css);
    const inBlock = (q: string, re: RegExp): boolean => blocks.some(([b, body]) => b === q && re.test(body));
    // 시작 화면·PMI 안내: 손가락이 아니면 .coarse-only를, 손가락이면 .fine-only를 숨긴다(질의 — 마우스를 꽂거나 빼면 바로 바뀜)
    if (!inBlock('not all and (pointer: coarse)', /\.coarse-only\s*\{\s*display:\s*none/)) bad.push('styles.css: .coarse-only를 손가락이 아닐 때 숨기는 질의 덩이 없음');
    if (!inBlock('(pointer: coarse)', /\.fine-only\s*\{\s*display:\s*none/)) bad.push('styles.css: .fine-only를 손가락일 때 숨기는 질의 덩이 없음');
    // (라) 손가락 누름 칸 44px(마우스 꼴은 234차 24px 감사)은 손가락 질의 덩이 안
    if (!inBlock('(pointer: coarse)', /\.btn\s*\{\s*min-width:\s*44px;\s*min-height:\s*44px;/)) bad.push('styles.css: 손가락 누름 칸 44px 규칙이 (pointer: coarse) 덩이 밖');
    // 시작 화면 안내 글은 클래스로 가른다(JS가 시작할 때 고르면 바뀐 뒤 옛 글)
    const app = read(APP);
    for (const re of [/h\('p', \{ class: 'drop-title fine-only' \}/, /h\('p', \{ class: 'drop-title coarse-only' \}/, /h\('li', \{ class: 'fine-only' \}/, /h\('li', \{ class: 'coarse-only' \}/])
      if (!re.test(app)) bad.push(`app.ts 시작 화면 안내 ${re} 없음`);
    expect([lists, feats, bad]).toEqual([['systemDark', 'narrow', 'phone', 'coarse'], ['pointer: coarse', 'pointer: fine'], []]);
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

const COARSE = '(pointer: coarse)';
/** 지금 입력 방식(넓은 화면 1280×800 — 좁은 화면·휴대폰 질의는 늘 아님, 손가락 질의만 바꾼다) */
const scr = { coarse: true };
const matchesOf = (q: string): boolean => (q === COARSE ? scr.coarse : false);
type ChangeFn = (e: { matches: boolean; media: string }) => void;
const lists: { media: string; matches: boolean; fns: Set<ChangeFn> }[] = [];
/** matchMedia 흉내(resize261 꼴): 바뀐 목록에만 change */
function fakeMatchMedia(q: string): unknown {
  const l = { media: q, matches: matchesOf(q), fns: new Set<ChangeFn>() };
  lists.push(l);
  return {
    get matches() {
      return l.matches;
    },
    media: q,
    onchange: null,
    addEventListener: (type: string, fn: ChangeFn) => void (type === 'change' && l.fns.add(fn)),
    removeEventListener: (type: string, fn: ChangeFn) => void (type === 'change' && l.fns.delete(fn)),
    addListener: (fn: ChangeFn) => void l.fns.add(fn),
    removeListener: (fn: ChangeFn) => void l.fns.delete(fn),
    dispatchEvent: () => true,
  };
}
/** 손가락 기기 ↔ 마우스(2-in-1에서 키보드·마우스를 꽂고 뺌): 브라우저처럼 값이 바뀐 목록에 change */
function setCoarse(on: boolean): void {
  scr.coarse = on;
  for (const l of lists) {
    const m = matchesOf(l.media);
    if (m === l.matches) continue;
    l.matches = m;
    for (const fn of [...l.fns]) fn({ matches: m, media: l.media });
  }
}

/** 시험이 들여다보는 앱 안(비공개 칸) */
interface Inner {
  fileInput: HTMLInputElement;
  measureLock: HTMLButtonElement;
  aim: { aiming: boolean } | null;
  panel: { setTab(t: string): void };
  toggleMeasureLock(): void;
}

describe('278차 실제 앱: 입력 방식이 바뀌거나 섞여도', () => {
  let root: HTMLElement;
  let app: StepApp;
  let inner: Inner;
  let unlocalize: (() => void) | null = null;
  const saved = {
    href: location.href,
    lang: document.documentElement.lang,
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
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(277차와 같은 목록)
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
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
    lists.length = 0;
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
  /** 손가락 기기로 앱 → 번역층 → start(main.ts 차례) → 예제 */
  async function ready(): Promise<void> {
    if (app?.doc) return;
    scr.coarse = true;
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
  const at = <E extends Event>(e: E, t: number): E => (Object.defineProperty(e, 'timeStamp', { value: t }), e);

  it('(가)(다) 손가락으로 시작 → 마우스를 꽂음(손가락 질의 change) → 다시 뺌: 파일 고르기 거르개·측정·면 고르기 안내(띠·패널 아래 띠)가 그때 입력 방식', async () => {
    scr.coarse = true;
    history.replaceState(null, '', '/');
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    inner = app as unknown as Inner;
    unlocalize = await installLocalization(root);
    await app.start();
    await settle();
    const startAccept = inner.fileInput.getAttribute('accept');
    expect(await app.openSample()).toBe(true);
    await settle();
    const bad: string[] = [];
    const bar = (): string => root.querySelector('.measure-bar .mb-text .mb-hint')?.textContent ?? '없음';
    const foot = (): string => root.querySelector('.panel-foot')?.textContent ?? '';
    const check = (when: string, touch: boolean, face: boolean): void => {
      const accept = inner.fileInput.getAttribute('accept');
      const want = touch ? null : OPEN_ACCEPT;
      if (accept !== want) bad.push(`${when}: 파일 고르기 거르개 ${accept ?? '없음'} (지금 입력 방식이면 ${want ?? '없음'})`);
      const hint = face ? faceHint(touch) : measureHint(0, false, touch);
      if (bar() !== hint) bad.push(`${when}: 띠 안내 「${bar()}」 (지금 입력 방식이면 「${hint}」)`);
      if (!face && !foot().includes(panelMeasureHint(touch))) bad.push(`${when}: 패널 아래 띠 「${foot()}」에 「${panelMeasureHint(touch)}」 없음`);
    };
    app.toggleMeasure(true);
    await settle();
    check('손가락으로 시작한 측정', true, false);
    setCoarse(false);
    await settle();
    check('측정 중 마우스를 꽂음', false, false);
    app.toggleMeasure(false);
    app.toggleFaceMode(true);
    await settle();
    check('마우스로 면 고르기', false, true);
    setCoarse(true);
    await settle();
    check('면 고르기 중 마우스를 뺌', true, true);
    app.toggleFaceMode(false);
    await settle();
    expect([startAccept, bad, uncaught]).toEqual([null, [], []]);
  }, 30_000);

  it('(나) 측정 띠 방향 잠금 단추: 손가락·펜으로 누른 바로 뒤(1초 안) 마우스로 누르면 그 누름도 받는다 — 거르는 것은 같은 누름의 click뿐', async () => {
    await ready();
    const lock = inner.measureLock;
    let calls = 0;
    const spy = vi.spyOn(inner, 'toggleMeasureLock').mockImplementation(() => void calls++);
    const press = (kind: string, id: number): boolean => lock.dispatchEvent(touchPointerEvent('pointerdown', id, 10, 10, kind));
    const click = (): boolean => lock.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    const steps: [string, number][] = [];
    try {
      press('touch', 61);
      steps.push(['손가락 누름', calls]);
      click();
      steps.push(['그 손가락 누름의 click', calls]);
      press('mouse', 1);
      click();
      steps.push(['곧 마우스로 누름', calls]);
      press('pen', 62);
      steps.push(['펜 누름', calls]);
      click();
      steps.push(['그 펜 누름의 click', calls]);
      press('mouse', 1);
      click();
      steps.push(['곧 마우스로 누름', calls]);
      press('mouse', 1);
      click();
      steps.push(['마우스로 한 번 더', calls]);
    } finally {
      spy.mockRestore();
    }
    expect([steps, uncaught]).toEqual([
      [
        ['손가락 누름', 1],
        ['그 손가락 누름의 click', 1],
        ['곧 마우스로 누름', 2],
        ['펜 누름', 3],
        ['그 펜 누름의 click', 3],
        ['곧 마우스로 누름', 4],
        ['마우스로 한 번 더', 5],
      ],
      [],
    ]);
  }, 30_000);

  it('(나) 손가락 길게 누름(측정 정밀 조준·나무 줄 작업 메뉴) 뒤 마우스·펜 누름: 앞 손가락 상태(조준·시계·뗀 click 거르기)가 남지 않는다', async () => {
    await ready();
    const v = app.viewer!;
    const aim = inner.aim!;
    app.toggleMeasure(true);
    await settle();
    const reticle = root.querySelector<HTMLElement>('.aim-reticle')!;
    const fire = (t: EventTarget, type: string, id: number, x: number, y: number, kind: string): boolean => t.dispatchEvent(touchPointerEvent(type, id, x, y, kind));
    const rows: [string, unknown][] = [];
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      fire(v.canvas, 'pointerdown', 81, 400, 300, 'touch');
      vi.advanceTimersByTime(AIM_HOLD_MS);
      rows.push(['손가락 길게 누름 — 조준', aim.aiming && !reticle.hidden]);
      fire(v.canvas, 'pointerup', 81, 400, 300, 'touch');
      rows.push(['손가락 뗌 — 조준 남음', aim.aiming || !reticle.hidden]);
      for (const [kind, id] of [
        ['mouse', 1],
        ['pen', 82],
      ] as const) {
        fire(v.canvas, 'pointerdown', id, 420, 310, kind);
        vi.advanceTimersByTime(AIM_HOLD_MS + HOLD_MENU_MS);
        rows.push([`곧 ${kind}로 누른 채 ${AIM_HOLD_MS + HOLD_MENU_MS} ms — 조준·메뉴`, aim.aiming || !reticle.hidden || menuOpen()]);
        fire(v.canvas, 'pointerup', id, 420, 310, kind);
      }
    } finally {
      vi.useRealTimers();
    }
    closeMenu();
    app.toggleMeasure(false);
    await settle();
    // 나무 줄: 손가락 길게 누름 → 작업 메뉴 → 뗌. 그 손가락이 뗀 click은 거르고(132차), 곧 마우스로 누른 click은 받는다(새 누름이 거르기를 거둠)
    inner.panel.setTab('tree');
    await settle();
    const row = root.querySelector<HTMLElement>('.tree-row[data-key]');
    expect(row).not.toBeNull();
    let clicks = 0;
    const count = (): void => void clicks++;
    row!.addEventListener('click', count);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      for (const [name, mouse, T] of [
        ['손가락이 뗀 click', false, 10_000],
        ['곧 마우스로 누른 click', true, 20_000],
      ] as const) {
        row!.dispatchEvent(at(touchPointerEvent('pointerdown', 91, 40, 200), T));
        vi.advanceTimersByTime(HOLD_MENU_MS);
        const held = menuOpen();
        closeMenu();
        document.dispatchEvent(at(touchPointerEvent('pointerup', 91, 40, 200), T + HOLD_MENU_MS + 100));
        if (mouse) row!.dispatchEvent(at(touchPointerEvent('pointerdown', 1, 40, 200, 'mouse'), T + HOLD_MENU_MS + 200));
        const before = clicks;
        row!.dispatchEvent(at(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: 40, clientY: 200 }), T + HOLD_MENU_MS + 250));
        rows.push([`나무 줄 길게 누름 메뉴 → ${name}`, [held, clicks - before]]);
      }
    } finally {
      vi.useRealTimers();
      row!.removeEventListener('click', count);
    }
    closeMenu();
    await settle();
    expect([rows, uncaught]).toEqual([
      [
        ['손가락 길게 누름 — 조준', true],
        ['손가락 뗌 — 조준 남음', false],
        [`곧 mouse로 누른 채 ${AIM_HOLD_MS + HOLD_MENU_MS} ms — 조준·메뉴`, false],
        [`곧 pen로 누른 채 ${AIM_HOLD_MS + HOLD_MENU_MS} ms — 조준·메뉴`, false],
        ['나무 줄 길게 누름 메뉴 → 손가락이 뗀 click', [true, 0]],
        ['나무 줄 길게 누름 메뉴 → 곧 마우스로 누른 click', [true, 1]],
      ],
      [],
    ]);
  }, 30_000);
});
