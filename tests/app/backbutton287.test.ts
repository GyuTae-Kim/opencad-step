// @vitest-environment jsdom
/**
 * 287차(재발 막기): 휴대폰 뒤로 가기(안드로이드 뒤로 단추·뒤로 몸짓) 견딤. 크롬 120+는 닫기 요청(뒤로 단추·뒤로 몸짓, 데스크톱은 막지 않은 Esc)을
 * showModal로 연 <dialog>에는 cancel 사건으로 주고, 자체 칸(메뉴·시트)에는 그 칸이 닫기 감시(CloseWatcher)를 만들었을 때만 준다 — 받는 것이 없으면
 * 브라우저가 앞 쪽으로 가 앱을 떠나 연 문서·고른 것·보기가 사라진다(다시 열면 큰 파일을 다시 읽음). 사파리(iOS)는 닫기 감시가 없고 뒤로 몸짓은 history로만 받는다.
 * 리드가 적어 둔 기준: (가) showModal 상자에서 cancel이 상자를 닫지 못하거나 앱 상태(열린 표시·초점 되돌림)가 남으면 어김, (나) 자체 칸(메뉴·휴대폰 시트)이 열려
 * 있을 때 뒤로 단추가 앱을 떠나면 어김 — 닫기 감시로 닫음(칸마다 하나, 맨 위부터, 다른 길로 닫으면 destroy, 닫기 감시가 없는 브라우저면 아무 일 없음),
 * (다) 아무 칸도 없으면 떠나는 것은 둠, (라) history 꼴(pushState·popstate)은 쓰지 않음.
 * - 1부 정적 글: Esc 자리 표(7줄 — 판정표 K1~K7)·칸을 여는 꼴(showModal은 dialog.ts만, role=menu는 menu.ts만)·(가) cancel 듣개가 done을 부르고 막지 않음·
 *   (라) history 꼴 0, 고침 줄(닫기 감시는 dom.ts closeWatch 한 곳, 메뉴·시트가 부름).
 * - 2부 실제 앱(StepApp — jsdom, main.ts 차례: 앱 → 번역층 → start → 예제, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로 — 282차 꼴).
 *   창은 휴대폰 세로 390×844 손가락 기기(282차 꼴 matchMedia 가짜 — PHONE 질의 참, 패널은 아래 시트). jsdom에는 닫기 감시·showModal이 없으니 크롬 120+ 흉내를 둔다:
 *   가짜 CloseWatcher(만들기·destroy·close 셈 — 닫기 요청은 맨 위 하나, 스펙 차례대로 감시를 먼저 거두고 close 사건)와 showModal·close 가짜(상자마다 닫기 감시 하나 —
 *   닫기 요청이면 cancel 사건 → 막지 않았으면 close → 다음 차례 close 사건). 뒤로 단추는 back()(맨 위 닫기 감시에 닫기 요청 — 없으면 앱을 떠남).
 *   시험은 어긴 것 목록 전체를 메시지로 낸다.
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저(282차와 같은 목록). 13번: 기다림은 마감 안 DOM 조용함·조건뿐.
 *   18·19번: 이 파일이 건 시계는 파일 끝에 모두 비우고, 가짜(CloseWatcher·showModal·close·matchMedia·Worker 등)는 파일 끝에 지운다.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog, dialogOpen } from '../../src/app/dialog';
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
/** 줄머리 주석(/** … *\/·//)을 뺀 코드(252차 listeners252와 같은 꼴) */
const codeOf = (t: string): string => t.replace(/^\s*\/\*[\s\S]*?\*\//gm, '').replace(/^\s*\/\/.*$/gm, '');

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

const APP = 'src/app/app.ts';
const DIALOG = 'src/app/dialog.ts';
const MENU = 'src/app/menu.ts';

/** Esc를 읽는 자리(`'Escape'`가 든 줄 — 리드 셈 7)와 판정표 id: 새 자리는 뒤로 단추 판정(.runtime/r287 K표·README 287차)에 넣어야 통과 */
const ESC: Record<string, [n: number, why: string]> = {
  'src/app/explodebar.ts': [1, 'K4 분해 거리 칸 Esc — 칸 글만 되돌림(막대를 닫지 않음 — 막대 닫기 = 분해 끄기라 뒤로 단추는 둠)'],
  'src/app/keys.ts': [2, 'K1·K2·K6 모달이면 Esc만·Esc → 앱 Esc 차례(상자 닫기 → 메뉴 닫기 → 여는 중 취소 → 측정 → 여러 개 고르기 → 고르기 풀기)'],
  'src/app/keysnap.ts': [1, 'K7 키 표'],
  'src/app/menu.ts': [1, 'K2 메뉴 Esc — 닫고 연 단추로(뒤로 단추도 같은 길)'],
  'src/app/panel.ts': [1, 'K7 나무 거르기 칸 Esc — 글 지움'],
  'src/app/sectionbar.ts': [1, 'K5 단면 위치 칸 Esc — 앱으로 가지 않게만(막대 닫기 = 단면 끄기라 뒤로 단추는 둠)'],
};

describe('287차 뒤로 단추(정적 글 — 판정표 바탕)', () => {
  const files = tsFiles('src');
  const who = (re: RegExp): string[] => files.filter((f) => re.test(codeOf(read(f))));

  it('칸 표: Esc 자리 7줄·칸을 여는 꼴이 판정표와 같고, (가) 상자의 cancel 듣개는 done을 부르며 막지 않고, (라) history 꼴이 없다', () => {
    const esc: Record<string, number> = {};
    for (const f of files) {
      const n = read(f)
        .split('\n')
        .filter((l) => l.includes("'Escape'")).length;
      if (n) esc[f] = n;
    }
    const dialog = codeOf(read(DIALOG));
    expect({
      esc,
      modal: who(/\.showModal\(/),
      dialogs: who(/h\('dialog'/),
      menus: who(/role: 'menu'/),
      popover: who(/popover|aria-modal/),
      history: who(/pushState|popstate/),
      cancel: dialog.includes("el.addEventListener('cancel', () => done());"),
      cancelBlocked: dialog.split('preventDefault').length - 1,
    }).toEqual({
      esc: Object.fromEntries(Object.entries(ESC).map(([f, [n]]) => [f, n])),
      modal: [DIALOG],
      dialogs: [DIALOG],
      menus: [MENU],
      popover: [],
      history: [],
      cancel: true,
      cancelBlocked: 0,
    });
  });

  // 346차(긴 작업 취소): 여는 중 카드(setLoading — 카드를 보일 때 만들고 거둘 때 destroy, 뒤로 단추 = 「취소」)도 부른다 — app.ts 1 → 2(cancel346이 그 짝을 본다)
  it('고침 줄: 닫기 감시는 dom.ts closeWatch 한 곳에서 만들고(없으면 null), 메뉴(열 때 하나·close에서 destroy)·휴대폰 시트(togglePanel)·여는 중 카드(setLoading — 346차)가 부른다', () => {
    const calls: Record<string, number> = {};
    for (const f of files) {
      const n = codeOf(read(f)).split('closeWatch(').length - 1;
      if (n) calls[f] = n;
    }
    const menu = codeOf(read(MENU));
    const toggle = /togglePanel\(on = [^]*?\n {2}\}\n/.exec(codeOf(read(APP)))?.[0] ?? '';
    expect({
      watcher: who(/CloseWatcher/),
      calls,
      menuDestroy: menu.split('watch?.destroy();').length - 1,
      sheet: toggle.includes('closeWatch(') && toggle.includes('this.phone?.matches'),
    }).toEqual({
      watcher: ['src/app/dom.ts'],
      calls: { [APP]: 2, 'src/app/dom.ts': 1, [MENU]: 1 },
      menuDestroy: 1,
      sheet: true,
    });
  });
});

// ───────────────────────── 2부: 실제 앱 ─────────────────────────

/** 해석 워커 대신(화면 쪽 — 282차 꼴: 같은 해석 함수) */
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
/** 지금 창(레이아웃 크기·손가락 기기) — 휴대폰 세로에서 시작 */
const scr = { w: 390, h: 844, coarse: true };
const matchesOf = (q: string): boolean => {
  const narrow = scr.w < 760;
  if (q === NARROW) return narrow;
  if (q === PHONE) return narrow || (scr.coarse && scr.h < 500);
  if (q === COARSE) return scr.coarse;
  return false;
};
type ChangeFn = (e: { matches: boolean; media: string }) => void;
const lists: { media: string; matches: boolean; fns: Set<ChangeFn> }[] = [];
/** matchMedia 흉내(282차 꼴): 바뀐 목록에만 change */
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

/** 크롬 120+ 닫기 감시 흉내: 만든 차례대로 쌓고, 닫기 요청(뒤로 단추)은 맨 위 하나만 닫는다(앱이 쓰지 않는 cancel·묶음은 흉내 내지 않음) */
const stack: FakeWatcher[] = [];
/** 앱이 만든 닫기 감시 셈(상자 자신의 감시는 빼고) — 만듦·다른 길로 거둠(destroy)·닫기 요청으로 닫힘(close) */
const seen = { made: 0, destroyed: 0, closed: 0 };
class FakeWatcher extends EventTarget {
  private active = true;
  constructor(readonly own = true) {
    super();
    if (own) seen.made++;
    stack.push(this);
  }
  private drop(): boolean {
    if (!this.active) return false;
    this.active = false;
    stack.splice(stack.indexOf(this), 1);
    return true;
  }
  destroy(): void {
    if (this.drop() && this.own) seen.destroyed++;
  }
  /** 스펙 차례: 감시를 먼저 거두고(그 뒤 destroy는 아무 일 없음) close 사건 */
  close(): void {
    if (!this.drop()) return;
    if (this.own) seen.closed++;
    this.dispatchEvent(new Event('close'));
  }
  requestClose(): void {
    this.close();
  }
}
/** 안드로이드 뒤로 단추·뒤로 몸짓: 맨 위 닫기 감시에 닫기 요청 — 없으면 false(브라우저가 앞 쪽으로 — 앱을 떠남) */
const back = (): boolean => {
  const w = stack.at(-1);
  w?.requestClose();
  return !!w;
};
/** showModal로 연 상자의 닫기 감시(브라우저 몫)와 닫기 요청이 보낸 cancel 사건이 막혔는지 */
const dialogWatch = new WeakMap<HTMLDialogElement, FakeWatcher>();
const cancels: boolean[] = [];
function fakeShowModal(this: HTMLDialogElement): void {
  this.setAttribute('open', '');
  const w = new FakeWatcher(false);
  w.addEventListener('close', () => {
    const ev = new Event('cancel', { cancelable: true });
    this.dispatchEvent(ev);
    cancels.push(ev.defaultPrevented);
    if (!ev.defaultPrevented) this.close();
  });
  dialogWatch.set(this, w);
}
function fakeClose(this: HTMLDialogElement): void {
  if (!this.hasAttribute('open')) return;
  this.removeAttribute('open');
  dialogWatch.get(this)?.destroy();
  // 브라우저는 close 사건을 다음 차례(작업)로 보낸다
  setTimeout(() => this.dispatchEvent(new Event('close')), 0);
}
const proto = HTMLDialogElement.prototype as unknown as G;
const savedProto = { showModal: Object.getOwnPropertyDescriptor(proto, 'showModal'), close: Object.getOwnPropertyDescriptor(proto, 'close') };
const savedWatcher = Object.getOwnPropertyDescriptor(globalThis, 'CloseWatcher');
const put = (o: object, k: string, d: PropertyDescriptor | undefined): void => void (d ? Object.defineProperty(o, k, d) : Reflect.deleteProperty(o, k));
/** 크롬 120+ 흉내를 켜고 끈다(끄면 닫기 감시·showModal이 없는 브라우저 — 사파리·옛 크롬·jsdom) */
function chrome(on: boolean): void {
  if (on) {
    g.CloseWatcher = FakeWatcher;
    proto.showModal = fakeShowModal;
    proto.close = fakeClose;
  } else {
    put(globalThis, 'CloseWatcher', savedWatcher);
    put(proto, 'showModal', savedProto.showModal);
    put(proto, 'close', savedProto.close);
  }
}

/** 시험이 들여다보는 앱 안(비공개 칸) */
interface Inner {
  panel: { readonly open: boolean; readonly el: HTMLElement };
}

describe('287차 실제 앱: 휴대폰 뒤로 단추·뒤로 몸짓', () => {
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
  };
  /** 잡히지 않은 약속 거부·예외(process·창) */
  const uncaught: string[] = [];
  const onRejection = (r: unknown): void => void uncaught.push(`unhandledRejection: ${errorText(r)}`);
  const onException = (e: unknown): void => void uncaught.push(`uncaughtException: ${errorText(e)}`);
  const onWindowError = (ev: ErrorEvent): void => void uncaught.push(`window error: ${ev.message}`);

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(282차와 같은 목록)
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
    const gls = new WeakMap<object, unknown>();
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = function (this: HTMLCanvasElement, type: string): unknown {
      if (type === '2d') return fake2d();
      if (type !== 'webgl2') return null;
      let gl = gls.get(this);
      if (!gl) gls.set(this, (gl = fakeGL(this)));
      return gl;
    };
    Element.prototype.getBoundingClientRect = function (): DOMRect {
      return { left: 0, top: 0, right: 390, bottom: 600, width: 390, height: 600, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
    };
  });

  afterAll(() => {
    closeMenu();
    closeDialog();
    unlocalize?.();
    root?.remove();
    // 19번: 가짜 닫기 감시·showModal·close를 지운다(같은 조각의 다른 파일에 새지 않게)
    chrome(false);
    stack.length = 0;
    process.off('unhandledRejection', onRejection);
    process.off('uncaughtException', onException);
    window.removeEventListener('error', onWindowError);
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
    put(window, 'innerWidth', saved.iw);
    put(window, 'innerHeight', saved.ih);
    lists.length = 0;
    history.replaceState(null, '', saved.href);
    document.documentElement.lang = saved.lang;
  });

  const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  /** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, 282차 꼴) */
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
  /** 조건이 설 때까지(마감 3 s — ci-guard 13번: 횟수가 아니라 시간과 조건). 서지 않으면 false */
  async function until(cond: () => boolean): Promise<boolean> {
    const end = Date.now() + 3_000;
    while (!cond()) {
      if (Date.now() > end) return false;
      await new Promise((r) => setTimeout(r, 5));
    }
    return true;
  }
  /** 휴대폰 세로(390×844)로 앱 → 번역층 → start(main.ts 차례) → 예제 */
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
  const q = (s: string): HTMLElement => {
    const el = root.querySelector<HTMLElement>(s);
    if (!el) throw new Error(`칸 없음: ${s}`);
    return el;
  };
  const key = (k: string): void => void (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));

  it('닫기 감시가 없는 브라우저(사파리·옛 크롬): 메뉴·시트·상자를 열고 닫아도 오류 없이 그대로, 상자는 cancel 사건으로 닫혀 연 단추로 초점', async () => {
    chrome(false);
    await ready();
    const bad: string[] = [];
    const views = q('.toolbar [data-tool=views]');
    const panelBtn = q('.toolbar [data-tool=panel]');
    views.focus();
    views.click();
    if (!menuOpen()) bad.push('표준 뷰 메뉴가 열리지 않음');
    key('Escape');
    if (menuOpen() || document.activeElement !== views) bad.push('Esc로 메뉴가 닫혀 연 단추로 가지 않음');
    panelBtn.click();
    if (!inner.panel.open) bad.push('패널 단추로 시트가 열리지 않음');
    panelBtn.click();
    if (inner.panel.open) bad.push('패널 단추로 시트가 닫히지 않음');
    // 상자(showModal이 없으면 open 속성): cancel 사건(사파리 Esc 등)으로도 같은 done 길
    views.focus();
    app.showDisplaySettings();
    const dlg = document.querySelector('dialog');
    const ev = new Event('cancel', { cancelable: true });
    dlg?.dispatchEvent(ev);
    const after = [dialogOpen(), document.querySelectorAll('dialog').length, document.activeElement === views, ev.defaultPrevented];
    expect([bad, after, 'CloseWatcher' in globalThis, seen, stack.length]).toEqual([[], [false, 0, true, false], false, { made: 0, destroyed: 0, closed: 0 }, 0]);
  });

  it('(나) 메뉴: 뒤로 단추가 메뉴를 닫고 끝 상태가 Esc 닫기와 같다(연 단추로 초점·펼침 거둠), 다른 길로 닫으면 destroy — 칸마다 하나', async () => {
    await ready();
    chrome(true);
    const bad: string[] = [];
    const views = q('.toolbar [data-tool=views]');
    const pick = q('.toolbar [data-tool=pick]');
    const state = (): unknown[] => [menuOpen(), views.getAttribute('aria-expanded'), document.activeElement === views, stack.length];
    // Esc 길(기준)
    views.focus();
    views.click();
    const openedEsc = [menuOpen(), stack.length];
    key('Escape');
    const esc = state();
    // 뒤로 단추 길
    views.focus();
    views.click();
    const opened = [menuOpen(), stack.length];
    const closed0 = seen.closed;
    if (!back()) bad.push('메뉴가 열린 채 뒤로 단추: 닫기 감시가 없어 앱을 떠남(브라우저 뒤로 — 연 문서·보기가 사라짐)');
    const viaBack = state();
    if (menuOpen()) closeMenu();
    if (JSON.stringify(viaBack) !== JSON.stringify(esc)) bad.push(`뒤로 단추로 닫은 끝 상태 ${JSON.stringify(viaBack)} ≠ Esc ${JSON.stringify(esc)}`);
    if (seen.closed - closed0 !== 1) bad.push(`닫기 요청으로 닫힌 감시 ${seen.closed - closed0}(1이어야)`);
    // 다른 길로 닫기 → 그 메뉴의 감시는 destroy(남으면 다음 뒤로 단추가 이미 닫힌 칸을 「닫느라」 한 번을 먹는다)
    const ways: [string, () => void][] = [
      ['항목 고르기(홈 뷰)', () => document.querySelector<HTMLElement>('.menu .menu-item')?.click()],
      ['바깥 누르기', () => document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))],
      ['같은 단추 다시', () => views.click()],
      ['Tab', () => key('Tab')],
      ['창 폭 바뀜', () => (setScreen(400, 844), setScreen(390, 844))],
      ['다른 메뉴(고르기) 열기 — 그 메뉴는 Esc로', () => (pick.click(), key('Escape'))],
    ];
    for (const [name, run] of ways) {
      views.focus();
      views.click();
      const m0 = seen.made;
      const d0 = seen.destroyed;
      const c0 = seen.closed;
      const open1 = stack.length;
      run();
      if (menuOpen()) bad.push(`${name}: 메뉴가 닫히지 않음`);
      if (open1 !== 1) bad.push(`${name}: 연 메뉴의 닫기 감시 ${open1}(하나여야)`);
      if (stack.length) bad.push(`${name}: 닫은 뒤 닫기 감시 ${stack.length}개가 남음(destroy 안 됨)`);
      if (seen.closed !== c0) bad.push(`${name}: 다른 길인데 닫기 요청 셈이 늚`);
      if (seen.destroyed - d0 !== seen.made - m0 + open1) bad.push(`${name}: destroy ${seen.destroyed - d0} ≠ 거둘 감시 ${seen.made - m0 + open1}`);
    }
    // (다) 칸이 없으면 닫기 감시 0 — 뒤로 단추는 브라우저 몫(앱을 떠남, 둠)
    const none = [stack.length, back()];
    expect([bad, openedEsc, opened, none]).toEqual([[], [true, 1], [true, 1], [0, false]]);
  });

  it('(나) 휴대폰 시트: 뒤로 단추가 시트를 닫고(닫기 단추와 같은 끝 — 초점은 도구 막대 패널 단추), 겹친 칸은 맨 위부터, 넓은 화면 옆 패널은 감시하지 않는다', async () => {
    await ready();
    chrome(true);
    const bad: string[] = [];
    const panelBtn = q('.toolbar [data-tool=panel]');
    const tab = (): HTMLElement | null => root.querySelector<HTMLElement>('.panel [role=tab][aria-selected=true]');
    const state = (): unknown[] => [app.panelOpen, inner.panel.open, document.activeElement === panelBtn, panelBtn.getAttribute('aria-pressed'), stack.length];
    if (inner.panel.open) bad.push('휴대폰 처음에 시트가 열려 있음');
    // 닫기 단추 길(기준 — keynav가 초점을 도구 막대 패널 단추로)
    panelBtn.click();
    await settle();
    const openedBtn = [inner.panel.open, stack.length];
    const closeBtn = q('.panel .panel-head > .icon-btn');
    closeBtn.focus();
    closeBtn.click();
    if (!(await until(() => document.activeElement === panelBtn))) bad.push('닫기 단추 길: 초점이 도구 막대 패널 단추로 가지 않음');
    const byButton = state();
    // 뒤로 단추 길(시트 안 탭에 초점)
    panelBtn.click();
    await settle();
    const opened = [inner.panel.open, stack.length, seen.made];
    tab()?.focus();
    if (!inner.panel.el.contains(document.activeElement)) bad.push('시트 안 탭에 초점을 두지 못함');
    if (!back()) bad.push('시트가 열린 채 뒤로 단추: 닫기 감시가 없어 앱을 떠남(브라우저 뒤로 — 연 문서·보기가 사라짐)');
    await settle();
    const byBack = state();
    if (JSON.stringify(byBack) !== JSON.stringify(byButton)) bad.push(`뒤로 단추로 닫은 끝 상태 ${JSON.stringify(byBack)} ≠ 닫기 단추 ${JSON.stringify(byButton)}`);
    // 겹친 칸: 시트 위 메뉴 → 뒤로 = 메뉴만, 시트 위 상자(showModal) → 뒤로 = 상자만, 다시 뒤로 = 시트, 그다음은 칸이 없어 브라우저 몫
    panelBtn.click();
    await settle();
    q('.toolbar [data-tool=views]').click();
    const two = stack.length;
    back();
    const afterMenu = [menuOpen(), inner.panel.open, stack.length];
    app.showDisplaySettings();
    const withDialog = [dialogOpen(), stack.length];
    back();
    await until(() => !document.querySelector('dialog'));
    await settle();
    const afterDialog = [dialogOpen(), document.querySelectorAll('dialog').length, inner.panel.open, stack.length];
    back();
    await settle();
    const afterSheet = [inner.panel.open, app.panelOpen, stack.length];
    const leave = back();
    // 다른 길로 닫음(패널 단추) → destroy
    panelBtn.click();
    await settle();
    const d0 = seen.destroyed;
    panelBtn.click();
    const byToggle = [inner.panel.open, stack.length, seen.destroyed - d0];
    // 넓은 화면이 되면 시트가 옆 패널로 열리고(261차) 감시는 거둠, 넓은 화면에서 패널을 닫고 열어도 만들지 않음, 휴대폰으로 돌아오면 닫힘(감시 0)
    panelBtn.click();
    await settle();
    const d1 = seen.destroyed;
    const m1 = seen.made;
    setScreen(1280, 800);
    await settle();
    const wide = [inner.panel.open, stack.length, seen.destroyed - d1];
    panelBtn.click();
    panelBtn.click();
    const wideToggle = [inner.panel.open, stack.length, seen.made - m1];
    setScreen(390, 844);
    await settle();
    const phoneAgain = [inner.panel.open, stack.length];
    expect([bad, openedBtn, opened.slice(0, 2), two, afterMenu, withDialog, afterDialog, afterSheet, leave, byToggle, wide, wideToggle, phoneAgain, cancels]).toEqual([
      [],
      [true, 1],
      [true, 1],
      2,
      [false, true, 1],
      [true, 2],
      [false, 0, true, 1],
      [false, false, 0],
      false,
      [false, 0, 1],
      [true, 0, 1],
      [true, 0, 0],
      [false, 0],
      [false],
    ]);
  });

  it('(가) 대화 상자: 뒤로 단추(닫기 요청 → cancel 사건)가 상자를 닫고 끝 상태가 Esc 닫기와 같다 — cancel을 막지 않고 앱 닫기 감시를 만들지 않는다', async () => {
    await ready();
    chrome(true);
    cancels.length = 0;
    const opener = q('.toolbar [data-tool=views]');
    const state = (): unknown[] => [dialogOpen(), document.querySelectorAll('dialog').length, document.querySelectorAll('dialog[open]').length, document.activeElement === opener, stack.length];
    const m0 = seen.made;
    // Esc 길(기준 — 앱 Esc 차례의 첫 칸: closeDialog → close → close 사건 → done)
    opener.focus();
    app.showDisplaySettings();
    const openedEsc = [dialogOpen(), stack.length];
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await until(() => document.activeElement === opener);
    const esc = state();
    // 뒤로 단추 길
    opener.focus();
    app.showDisplaySettings();
    const opened = [dialogOpen(), stack.length];
    const left = !back();
    await until(() => document.activeElement === opener);
    await settle();
    const viaBack = state();
    expect([openedEsc, opened, left, esc, viaBack, cancels, seen.made - m0]).toEqual([[true, 1], [true, 1], false, [false, 0, 0, true, 0], [false, 0, 0, true, 0], [false], 0]);
  });

  it('끝: 잡히지 않은 약속 거부·예외가 없다', () => {
    expect(uncaught).toEqual([]);
  });
});
