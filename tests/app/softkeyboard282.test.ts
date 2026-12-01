// @vitest-environment jsdom
/**
 * 282차(재발 막기): 휴대폰·태블릿 화면 자판(소프트 키보드) 견딤. 글 칸에 초점이 가면 자판이 열려 보이는 화면(visual viewport)이 화면 높이의
 * 40~50%로 준다 — iOS Safari·Android Chrome 기본은 보이는 화면만 줄고(레이아웃·100dvh 그대로, 초점 칸은 브라우저가 밀어 보임),
 * Android 앱 안 웹뷰처럼 레이아웃 높이까지 줄이는 브라우저는 창 resize·높이 질의 change가 함께 온다. 자판 꼴은 type·inputmode로 정해진다.
 * 리드가 적어 둔 기준: (가) 초점 칸·확인 단추·오류 글이 자판 뒤에 가리면 어김, (나) 칸이 받는 글과 자판 꼴이 맞지 않으면 어김(음수인데 decimal·numeric,
 * 검색 칸의 자동 대문자·자동 고침, 단위 글이 섞이는 칸이면 text), (다) 자판 Enter로 끝낼 수 없거나 자판을 닫으면(blur) 친 값이 버려지면 어김,
 * (라) 자판이 화면을 줄일 때 앱이 창 크기 바뀜으로 읽어 패널·시트를 닫거나 배치를 바꿔 초점 칸을 없애면 어김.
 * - 1부 정적 글: 글 칸을 둔 막대(단면·분해 띠)는 3D 보기 위쪽에 붙고 아래에 붙은 고정 칸이 없다, 앱 골격 100dvh, viewport는 브라우저 기본
 *   (interactive-widget 없음), 앱은 visualViewport·scrollIntoView를 쓰지 않는다(판정표 바탕 — 생기면 표를 다시). 알림 칸은 3D 보기 아래 12px(E1 — 실기 확인 거리).
 * - 2부 실제 앱(StepApp — jsdom, main.ts 차례: 앱 → 번역층 → start, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로 — 281차 꼴).
 *   창은 태블릿 가로 1280×800 손가락 기기에서 시작(resize261 꼴 matchMedia 가짜 — 크기를 바꾸면 바뀐 목록에 change, innerWidth·innerHeight 게터,
 *   visualViewport 가짜). 칸 성질 표·받는 글 판정(나), Enter·change → blur에서 거는지(다), 자판 두 꼴(보이는 화면만·레이아웃까지)에서
 *   열린 패널·시트·초점 칸·친 글이 그대로인지와 폭이 바뀌면 261차대로 닫히는지(라). 시험은 어긴 것 목록 전체를 메시지로 낸다.
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저(281차와 같은 목록). 13번: 기다림은 마감 안 DOM 조용함·조건뿐.
 *   18번: 이 파일이 건 시계(앱·코어의 setTimeout·setInterval·requestAnimationFrame)는 파일 끝에 모두 비운다(19번 공용 설정과 함께).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import type { ExplodeAxis } from '../../src/app/explode';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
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

describe('282차 화면 자판(정적 글 — 판정표 바탕)', () => {
  it('(가) 글 칸을 둔 막대(단면·분해 띠)는 3D 보기 위쪽에 붙고 아래에 붙은 고정 칸이 없다, 골격 100dvh, viewport 브라우저 기본, 앱은 visualViewport·scrollIntoView를 쓰지 않는다', () => {
    const css = read('src/app/styles.css').replace(/\/\*[\s\S]*?\*\//g, '');
    const bottoms: string[] = [];
    const fixedBottom: string[] = [];
    let toasts = '';
    let dvh = false;
    for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const sel = m[1]!.trim();
      const body = m[2]!;
      const bottom = /(?<![-\w])bottom:\s*([^;]+);/.exec(body)?.[1]?.trim();
      // 단면 막대(위치 칸)·위 띠 묶음과 분해 띠(거리 칸)는 위에서 잰다 — 아래에 붙으면 자판 뒤
      if (['.section-bar', '.top-bars', '.explode-bar', '.explode-tweak', '.explode-distance'].includes(sel) && bottom) bottoms.push(`${sel} bottom: ${bottom}`);
      if (/position:\s*fixed/.test(body) && bottom) fixedBottom.push(`${sel} bottom: ${bottom}`);
      if (sel === '.toasts') toasts = bottom ?? '';
      if (sel === '#app.app' && /height:\s*100dvh;/.test(body) && !/100vh/.test(body)) dvh = true;
    }
    const viewport = /<meta name="viewport" content="([^"]+)"/.exec(read('index.html'))?.[1];
    const uses: Record<string, number> = {};
    for (const f of tsFiles('src')) {
      const t = read(f);
      for (const k of ['visualViewport', 'scrollIntoView', 'interactive-widget']) {
        const n = t.split(k).length - 1;
        if (n) uses[`${f} ${k}`] = n;
      }
    }
    expect([bottoms, fixedBottom, toasts, dvh, viewport, uses]).toEqual([[], [], '12px', true, 'width=device-width, initial-scale=1, viewport-fit=cover', {}]);
  });
});

// ───────────────────────── 2부: 실제 앱 ─────────────────────────

/** 해석 워커 대신(화면 쪽 — 281차 꼴: 같은 해석 함수) */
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

const NARROW = '(max-width: 759.98px)';
const PHONE = `${NARROW}, (pointer: coarse) and (max-height: 499.98px)`;
const COARSE = '(pointer: coarse)';
/** 지금 창(레이아웃 크기·손가락 기기) — 태블릿 가로에서 시작 */
const scr = { w: 1280, h: 800, coarse: true };
const matchesOf = (q: string): boolean => {
  const narrow = scr.w < 760;
  if (q === NARROW) return narrow;
  if (q === PHONE) return narrow || (scr.coarse && scr.h < 500);
  if (q === COARSE) return scr.coarse;
  return false;
};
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
/** 레이아웃 크기를 바꾼다 — 브라우저 차례: 창 resize → 미디어 질의 change */
function setScreen(w: number, h: number): void {
  scr.w = w;
  scr.h = h;
  window.dispatchEvent(new Event('resize'));
  for (const l of lists) {
    const m = matchesOf(l.media);
    if (m === l.matches) continue;
    l.matches = m;
    for (const fn of [...l.fns]) fn({ matches: m, media: l.media });
  }
}
/** 보이는 화면(visualViewport 흉내 — 앱은 듣지 않지만 자판이 여닫히는 사건은 브라우저처럼 보낸다) */
const vv = Object.assign(new EventTarget(), { width: 1280, height: 800, offsetTop: 0, offsetLeft: 0, pageTop: 0, pageLeft: 0, scale: 1 });
/** 화면 자판을 높이 h로(닫으면 창 높이): layout이면 레이아웃까지 줄이는 브라우저(창 resize·높이 질의 change), 아니면 보이는 화면만 */
function keyboard(h: number, layout: boolean): void {
  vv.width = scr.w;
  vv.height = h;
  if (layout) setScreen(scr.w, h);
  vv.dispatchEvent(new Event('resize'));
}

/** 칸 성질 — type 다음 차례 */
const ATTRS = ['inputmode', 'autocapitalize', 'autocorrect', 'spellcheck', 'enterkeyhint'] as const;
/**
 * 칸이 받는 글(코드에서): 나무 거르기 — 이름·자리 이름·제품 번호(글자·수·기호), 단면 위치 — 음수 축 좌표(123차), 분해 거리 — 음수(반대쪽)·단위 글(「10 mm」 —
 * parseTypedLengths), 끈 뒤 칸은 사방·화면 평면이면 쌍반점 성분도, 밀도 — 0보다 큰 수(g/cm³)
 */
const ACCEPTS: Record<string, { minus?: boolean; letters?: boolean; semi?: boolean }> = {
  '나무 거르기': { minus: true, letters: true },
  '단면 위치': { minus: true },
  '분해 거리(빈 칸·축 하나)': { minus: true, letters: true },
  '분해 거리(끈 뒤 칸)': { minus: true, letters: true, semi: true },
  밀도: {},
};
/** (나) 받는 글과 자판 꼴 판정 — 어긴 것 글 */
function judge(name: string, el: HTMLInputElement): string[] {
  const a = ACCEPTS[name] ?? {};
  const out: string[] = [];
  const mode = el.getAttribute('inputmode') ?? '';
  const need = [a.minus && '음수 기호', a.letters && '글자(단위·이름)', a.semi && '쌍반점'].filter(Boolean).join('·');
  // iOS decimal·numeric 자판에는 음수 기호·쌍반점·글자가 없다
  if ((mode === 'decimal' || mode === 'numeric') && need) out.push(`${name}: inputmode ${mode} 자판에는 ${need}가 없다(iOS)`);
  if (el.type === 'number' && (a.letters || a.semi)) out.push(`${name}: type number는 글자·쌍반점을 받지 않는다`);
  if (el.type !== 'number' && a.letters) {
    if (el.getAttribute('autocapitalize') !== 'off') out.push(`${name}: 자동 대문자가 켜짐(「g1」→「G1」)`);
    if (el.getAttribute('autocorrect') !== 'off') out.push(`${name}: 자동 고침이 켜짐(Safari — 이름·번호·단위가 다른 낱말로)`);
    if (el.getAttribute('spellcheck') !== 'false') out.push(`${name}: 맞춤법 검사가 켜짐`);
  }
  return out;
}

/** 시험이 들여다보는 앱 안(비공개 칸) */
interface Inner {
  panel: { setTab(t: string): void; readonly open: boolean };
  loadExplode(): Promise<unknown>;
  explodeUi: { plan(d: unknown, mode: string, axis: ExplodeAxis, view: unknown): { units: Map<string, { token?: string; level?: number; ids?: string[] }> } } | null;
  tweakTool: { enterDistance(): boolean; typed(text: string): boolean } | null;
}

describe('282차 실제 앱: 화면 자판이 열리고 닫혀도', () => {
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
    iw: Object.getOwnPropertyDescriptor(window, 'innerWidth'),
    ih: Object.getOwnPropertyDescriptor(window, 'innerHeight'),
    vv: Object.getOwnPropertyDescriptor(window, 'visualViewport'),
  };
  /** 잡히지 않은 약속 거부·예외(process·창) */
  const uncaught: string[] = [];
  const onRejection = (r: unknown): void => void uncaught.push(`unhandledRejection: ${errorText(r)}`);
  const onException = (e: unknown): void => void uncaught.push(`uncaughtException: ${errorText(e)}`);
  const onWindowError = (ev: ErrorEvent): void => void uncaught.push(`window error: ${ev.message}`);

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(281차와 같은 목록)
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
    Object.defineProperty(window, 'innerWidth', { configurable: true, get: () => scr.w });
    Object.defineProperty(window, 'innerHeight', { configurable: true, get: () => scr.h });
    Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => vv });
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
    // 가짜를 거둬 원래대로(창 크기·보이는 화면 — 같은 조각의 다른 파일에 새지 않게)
    const put = (o: object, k: string, d: PropertyDescriptor | undefined): void => void (d ? Object.defineProperty(o, k, d) : Reflect.deleteProperty(o, k));
    put(window, 'innerWidth', saved.iw);
    put(window, 'innerHeight', saved.ih);
    put(window, 'visualViewport', saved.vv);
    lists.length = 0;
    history.replaceState(null, '', saved.href);
    document.documentElement.lang = saved.lang;
  });

  const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  /** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, 281차 꼴) */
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
  /** 조건이 설 때까지(마감 5 s — ci-guard 13번: 횟수가 아니라 시간과 조건) */
  async function until(cond: () => boolean, what: string): Promise<void> {
    const end = Date.now() + 5_000;
    while (!cond()) {
      if (Date.now() > end) throw new Error(`기다림 끝: ${what}`);
      await new Promise((r) => setTimeout(r, 5));
    }
  }
  /** 손가락 태블릿 가로(1280×800)로 앱 → 번역층 → start(main.ts 차례) → 예제 */
  async function ready(): Promise<void> {
    if (app?.doc) return;
    scr.w = 1280;
    scr.h = 800;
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
  const q = (s: string): HTMLInputElement | null => root.querySelector<HTMLInputElement>(s);
  const enter = (el: HTMLElement): boolean => el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  /** 자판 닫기 단추·칸 밖 누름: 브라우저는 바뀐 값의 change를 먼저, 그다음 blur */
  const closeKeyboard = (el: HTMLInputElement): void => {
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.blur();
  };
  const toastTexts = (): string[] => [...root.querySelectorAll('.toasts .toast')].map((t) => t.querySelector(':scope > span')?.textContent ?? '');

  it('(나)(다) 글 칸 넷: 칸 성질 표가 받는 글과 맞고, 자판 Enter·자판 닫기(change → blur)에서 친 값을 건다', async () => {
    await ready();
    const bad: string[] = [];
    const table: Record<string, (string | null)[]> = {};
    const props = (name: string, el: HTMLInputElement | null): void => {
      if (!el) return void bad.push(`${name}: 칸 없음`);
      if (el.closest('[hidden]')) bad.push(`${name}: 숨은 칸`);
      table[name] = [el.type, ...ATTRS.map((a) => el.getAttribute(a))];
      bad.push(...judge(name, el));
    };
    const d = app.doc!;

    // 나무 거르기: input마다 거름(Enter 없이), 자판을 곧 닫아도(160 ms 늦춤 안) 친 글로 거른다
    inner.panel.setTab('tree');
    await settle();
    props('나무 거르기', q('.tree-filter'));
    for (const [how, text] of [
      ['쳐 넣고 기다림', 'g1-none'],
      ['쳐 넣고 곧 자판 닫기', 'zz-none'],
    ] as const) {
      const f = q('.tree-filter')!;
      f.focus();
      f.value = text;
      f.dispatchEvent(new Event('input', { bubbles: true }));
      if (how === '쳐 넣고 곧 자판 닫기') closeKeyboard(f);
      try {
        await until(() => d.treeFilter === text, `나무 거르기 ${how}`);
      } catch {
        bad.push(`나무 거르기 ${how}: 거르기 값 「${d.treeFilter}」(친 글 「${text}」)`);
      }
      await settle();
      q('.tree-filter')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      await settle();
    }

    // 단면 위치: Enter·자판 닫기(change → blur)에서 그 위치로
    app.setSectionAxis('z');
    await settle();
    const num = q('.section-num');
    props('단면 위치', num);
    const pos = (): number => app.viewer?.section?.position ?? NaN;
    const v0 = Number(num?.value);
    if (num && Number.isFinite(v0)) {
      const near = (a: number, b: number): boolean => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b));
      num.focus();
      num.value = String(v0 - 1);
      enter(num);
      if (!near(pos(), app.fmt.toScene(v0 - 1))) bad.push(`단면 위치 Enter: 위치 ${pos()} (친 값 ${v0 - 1})`);
      num.focus();
      num.value = String(v0 - 2);
      closeKeyboard(num);
      if (!near(pos(), app.fmt.toScene(v0 - 2))) bad.push(`단면 위치 자판 닫기: 위치 ${pos()} (친 값 ${v0 - 2})`);
    } else bad.push(`단면 위치: 보이던 값 「${num?.value}」`);
    app.setSectionAxis(null);
    await settle();

    // 분해 거리: 축 하나(X)에서 고른 것을 「거리로 옮기기」 빈 칸 → 음수 Enter(반대쪽으로 옮김), 그 뒤 끈 뒤 칸을 change·자판 닫기로 고침
    await inner.loadExplode();
    app.toggleExplode(true);
    await settle();
    app.setExplodeAxis('x');
    await settle();
    const tool = inner.tweakTool!;
    const seen: [string, boolean][] = [];
    const own = tool as unknown as { typed?: (t: string) => boolean };
    const orig = tool.typed.bind(tool);
    own.typed = (t: string): boolean => {
      const r = orig(t);
      seen.push([t, r]);
      return r;
    };
    try {
      const plan = inner.explodeUi!.plan(d, app.explodeMode, app.explodeAxis, app.explodeView);
      const unit = [...plan.units.values()].find((u) => u.token && u.level && u.ids?.length);
      if (unit?.ids) app.toggleInSelection(unit.ids);
      else bad.push('분해 단위 없음');
      await settle();
      if (!tool.enterDistance()) bad.push('분해 거리 빈 칸을 열지 못함');
      await settle();
      const dist = q('.explode-num');
      props('분해 거리(빈 칸·축 하나)', dist);
      if (dist) {
        if (document.activeElement !== dist) bad.push('분해 거리 빈 칸: 초점 없음');
        dist.value = '-5';
        enter(dist);
        await settle();
        props('분해 거리(끈 뒤 칸)', dist);
        dist.focus();
        dist.value = '-3';
        dist.dispatchEvent(new Event('change', { bubbles: true }));
        await settle();
        dist.focus();
        dist.value = '2';
        closeKeyboard(dist);
        await settle();
      }
    } finally {
      delete own.typed;
      app.toggleExplode(false);
      await settle();
    }

    // 밀도: change(Enter·자판 닫기)에서 걸고, 받지 않는 값(0)은 되돌려 까닭을 알린다
    inner.panel.setTab('props');
    await settle();
    props('밀도', q('.panel-body .dlg-input'));
    const dens = q('.panel-body .dlg-input');
    const density: unknown[] = [];
    if (dens) {
      dens.focus();
      dens.value = '2.5';
      closeKeyboard(dens);
      await settle();
      density.push(d.density);
      const again = q('.panel-body .dlg-input')!;
      again.focus();
      again.value = '0';
      closeKeyboard(again);
      await settle();
      density.push(d.density, q('.panel-body .dlg-input')?.value, toastTexts().some((t) => t.startsWith('밀도를 바꾸지 않았습니다')));
    }
    inner.panel.setTab('tree');
    await settle();

    expect([table, bad, seen, density, uncaught]).toEqual([
      {
        '나무 거르기': ['search', null, 'off', 'off', 'false', null],
        '단면 위치': ['number', null, null, null, null, null],
        '분해 거리(빈 칸·축 하나)': ['text', 'text', 'off', 'off', 'false', 'done'],
        '분해 거리(끈 뒤 칸)': ['text', 'text', 'off', 'off', 'false', 'done'],
        밀도: ['number', 'decimal', null, null, null, null],
      },
      [],
      [
        ['-5', true],
        ['-3', true],
        ['2', true],
      ],
      [2500, 2500, '2.5', true],
      [],
    ]);
  }, 60_000);

  it('(라) 자판이 보이는 화면만 줄이거나 레이아웃까지 줄여도(창 resize·높이 질의 change) 열린 패널·시트와 초점 칸·친 글이 그대로 — 폭이 바뀌면 261차대로 닫고 초점은 패널 단추로', async () => {
    await ready();
    const bad: string[] = [];
    const look = (el: HTMLInputElement): string => JSON.stringify([inner.panel.open, document.activeElement === el, el.isConnected && !el.closest('[hidden]'), el.value]);
    const cases: [name: string, open: () => Promise<HTMLInputElement | null>, value: string, close?: () => void][] = [
      [
        '옆 패널 나무 거르기',
        async () => {
          inner.panel.setTab('tree');
          await settle();
          return q('.tree-filter');
        },
        'g1',
      ],
      [
        '옆 패널 밀도',
        async () => {
          inner.panel.setTab('props');
          await settle();
          return q('.panel-body .dlg-input');
        },
        '7.8',
      ],
      [
        '3D 보기 위 단면 위치',
        async () => {
          app.setSectionAxis('z');
          await settle();
          return q('.section-num');
        },
        '-3',
        () => app.setSectionAxis(null),
      ],
    ];
    for (const [mode, layout] of [
      ['보이는 화면만(iOS Safari·Android Chrome 기본)', false],
      ['레이아웃까지(앱 안 웹뷰 꼴 — 높이 1280×430: 휴대폰 높이 질의)', true],
    ] as const)
      for (const [name, open, value, close] of cases) {
        if (!inner.panel.open) app.togglePanel(true);
        await settle();
        const el = await open();
        if (!el) {
          bad.push(`${mode} ${name}: 칸 없음`);
          continue;
        }
        el.focus();
        el.value = value;
        const before = look(el);
        keyboard(430, layout);
        await settle();
        const opened = look(el);
        if (opened !== before) bad.push(`${mode} ${name}: 자판이 열리자 [패널 열림, 초점, 보임, 글] ${before} → ${opened}${document.activeElement !== el ? ` (초점 ${document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.tagName})` : ''}`);
        keyboard(800, layout);
        await settle();
        const closed = look(el);
        if (closed !== before) bad.push(`${mode} ${name}: 자판이 닫히자 ${before} → ${closed}`);
        el.value = '';
        el.blur();
        close?.();
        await settle();
      }

    // 휴대폰 세로(390×844): 폭이 좁아져 닫힌 패널을 시트로 연 뒤 거르기 칸 — 자판이 레이아웃까지 줄여도(844 → 500) 시트·초점 그대로
    setScreen(390, 844);
    await settle();
    const phoneClosed = !inner.panel.open;
    app.togglePanel(true);
    inner.panel.setTab('tree');
    await settle();
    const f = q('.tree-filter');
    if (f) {
      f.focus();
      f.value = 'g1';
      const before = look(f);
      for (const layout of [false, true]) {
        keyboard(500, layout);
        await settle();
        if (look(f) !== before) bad.push(`휴대폰 시트 거르기(${layout ? '레이아웃까지' : '보이는 화면만'}): ${before} → ${look(f)}`);
        keyboard(844, layout);
        await settle();
      }
      f.value = '';
      f.blur();
    } else bad.push('휴대폰 시트 거르기: 칸 없음');
    setScreen(1280, 800);
    await settle();
    const tabletOpen = inner.panel.open;

    // 폭이 바뀜(화면 나누기 1280 → 700, 글 칸 초점): 261차대로 패널을 닫고 초점은 도구 막대 패널 단추로, 돌아오면 다시 연다
    const g1 = q('.tree-filter')!;
    g1.focus();
    setScreen(700, 800);
    await settle();
    const split = [inner.panel.open, document.activeElement === root.querySelector('.toolbar [data-tool=panel]')];
    setScreen(1280, 800);
    await settle();
    split.push(inner.panel.open);

    expect([bad, phoneClosed, tabletOpen, split, uncaught]).toEqual([[], true, true, [false, true, true], []]);
  }, 60_000);
});
