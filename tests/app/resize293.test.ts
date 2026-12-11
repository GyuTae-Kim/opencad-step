// @vitest-environment jsdom
/**
 * 293차(재발 막기): 창 크기·화면 방향 바뀜 견딤 — 무언가를 하는 도중(메뉴·겹친 것 고르기 목록·대화 상자가 열린 채, 패널 손잡이를 끄는 도중·화살표를 누르고 있는 도중,
 * 글 칸에 초점이 있는 채) 창 크기가 바뀌거나(창 끌기·화면 나누기·브라우저 확대) 휴대폰·태블릿을 돌려도(resize·orientationchange·화면 자판 visualViewport resize)
 * (가) 열린 것이 화면 밖·엉뚱한 자리에 남지 않고(다시 놓거나 닫음 — 닫으면 초점은 보이는 연 곳), (나) 끌기·되풀이가 다른 방향 값으로 튀거나 그 값을 쓰지 않으며,
 * (다) 창 끌기 1초(크기 바뀜 30번)에 저장소 쓰기·알림 칸 글 바꿈·맞추기가 없고 그림 틀 요청이 한 번 바뀔 때와 같고, (마) 화면 자판이 열린 것·초점·친 글을 없애지 않는다.
 * 261차(resize261 — 메뉴 다시 놓기·닫을 때 초점, 끈 크기 자르기, 경계 카메라)·282차(softkeyboard282 — 화면 자판) 뒤에 남은 꼴(리드가 적어 둔 기준).
 * - 정적: 293차 고침 줄(resize.ts sync·apply·save·reset, menu.ts place·onResize·back)과 새 듣개 0(창 resize 듣기 둘 그대로, orientationchange·visualViewport 0)
 * - 실제 앱(StepApp — jsdom, resize261 꼴의 가짜: 창 크기·미디어 질의·ResizeObserver·상자 자리, 스타일시트 대신 보이기(checkVisibility — styles.css
 *   `.toolbar .wide-only`·`.toolbar .narrow-only`·[hidden])). 어긴 것 목록 전체를 메시지로 낸다. 끝나면 창 크기·가짜·저장소 감시·시계를 모두 원래대로(ci-guard 18·19번).
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 마감 안 DOM 조용함·조건뿐(횟수 고리 없음 — 값 고리는 크기 바꾸기).
 * src를 소스 글로 읽는다(ci-guard 12번 — 아래 파일의 고침 줄을 바꾸면 이 시험도).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi, type MockInstance } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog, dialogOpen, openDialog } from '../../src/app/dialog';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu, menuOpen, openMenuAt } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { errorText, type ParseOptions } from '../../src/app/protocol';
import { fake2d, fakeGL } from './fakeview';

const ROOT = join(__dirname, '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
const KEYNAV = 'src/app/keynav.ts';
const MENU = 'src/app/menu.ts';
const RESIZE = 'src/app/resize.ts';

/** 293차 고침 줄(표 F1~F3 — .runtime·README 293차 문단과 같은 id) */
const FIXES: [id: string, what: string, file: string, re: RegExp][] = [
  ['F1', '손잡이 — 끌기·되풀이로 바꾼 크기를 아직 쓰지 않은 동안 그 방향 열쇠와 둔다(시트)', RESIZE, /if \(save\) this\.save\(KEY_H, h\);\s*else this\.at = \[KEY_H, h\];/],
  ['F1', '(폭)', RESIZE, /if \(save\) this\.save\(KEY_W, w\);\s*else this\.at = \[KEY_W, w\];/],
  ['F1', '좁은 ↔ 넓은 꼴이 바뀌면 끌기를 끝내고 앞 방향 크기를 한 번 쓴다', RESIZE, /private sync\(\): void \{\s*(?:\/\/[^\n]*\n\s*)+if \(this\.drag\) \{\s*this\.drag = null;\s*this\.el\.classList\.remove\('active'\);\s*document\.body\.classList\.remove\('resizing'\);\s*\}\s*if \(this\.at\) this\.save\(\.\.\.this\.at\);/],
  ['F1', '쓰면 둔 크기를 비운다', RESIZE, /private save\(k: string, v: number\): void \{\s*this\.held = false;\s*this\.at = null;/],
  ['F1', '(기본 크기로)', RESIZE, /reset\(\): void \{\s*this\.stopTap\(\);\s*this\.held = false;\s*this\.at = null;/],
  ['F2', '메뉴 — 기준점이 줄어든 높이 밖이면 화면 아래 끝을 기준으로', MENU, /const vh = innerHeight;\s*const top = Math\.min\(r\.top, vh\);\s*const below = vh - Math\.min\(r\.bottom, vh\) - 12;/],
  ['F2', '(위로 펼 때 그 기준)', MENU, /el\.style\.top = `\$\{up \? top - 4 - fit : r\.bottom \+ 4\}px`;/],
  ['F3', '메뉴 — 높이만 바뀌어도 연 단추가 숨으면 닫는다', MENU, /if \(innerWidth === width && anchor\.checkVisibility\?\.\(\) !== false\) return place\(\);/],
  ['F3', '닫을 때 연 단추가 숨었으면 그 도구 막대의 Tab 멈춤으로', MENU, /const back = \(\) => opener\?\.isConnected && \(opener\.checkVisibility\?\.\(\) === false \? opener\.closest\('\[role=toolbar\]'\)\?\.querySelector<HTMLElement>\('\[tabindex="0"\]'\) : opener\)\?\.focus\(\{ preventScroll: true \}\);/],
];

describe('293차: 창 크기 바뀜 고침 줄·새 듣개 0', () => {
  it('고침 줄이 있고, 크기 듣개는 늘지 않았다(창 resize 듣기 메뉴·keynav 하나씩, 손잡이·메뉴 듣기 수 그대로, orientationchange·visualViewport 0)', () => {
    const bad = FIXES.filter(([, , file, re]) => !re.test(read(file))).map(([id, what, file, re]) => `${id} ${what} ${file} ${re}`);
    const count = (file: string, re: RegExp): number => read(file).match(re)?.length ?? 0;
    const listen = /addEventListener\(/g;
    // 298차: 메뉴 듣기 5 → 6(메뉴 칸 자신의 contextmenu 막기 — 메뉴와 함께 사라짐, 크기 듣기 아님 — buttons298)
    expect([bad, count(MENU, /addEventListener\('resize'/g), count(KEYNAV, /addEventListener\('resize'/g), count(MENU, listen), count(RESIZE, listen), count(MENU, /orientationchange|visualViewport/g), count(RESIZE, /orientationchange|visualViewport|'resize'/g)]).toEqual([[], 1, 1, 6, 7, 0, 0]);
  });
});

// ───────────────────────── 실제 앱 ─────────────────────────

/** 가짜 메뉴 크기(px — jsdom은 배치를 하지 않는다): 높이는 maxHeight가 있으면 그만큼 */
const MENU_W = 200;
const MENU_H = 300;
const NARROW = '(max-width: 759.98px)';
const PHONE = `${NARROW}, (pointer: coarse) and (max-height: 499.98px)`;
const COARSE = '(pointer: coarse)';
const KEY_W = 'opencad-step.panelWidth';
const KEY_H = 'opencad-step.sheetHeight';

/** 지금 화면(창 크기·손가락 기기) */
const scr = { w: 1280, h: 800, coarse: false };
const isNarrow = (): boolean => scr.w < 760;
const isPhone = (): boolean => isNarrow() || (scr.coarse && scr.h < 500);
const matchesOf = (q: string): boolean => (q === NARROW ? isNarrow() : q === PHONE ? isPhone() : q === COARSE ? scr.coarse : false);
type ChangeFn = (e: { matches: boolean; media: string }) => void;
const lists: { media: string; matches: boolean; fns: Set<ChangeFn> }[] = [];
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

/** 스타일시트 대신 보이기: 숨긴 조상, 휴대폰 꼴의 넓은 화면 전용 도구 단추, 휴대폰 꼴 밖의 좁은 화면 전용 도구 단추(styles.css 1643·1823) */
function visible(el: Element): boolean {
  if (el.closest('[hidden]')) return false;
  if (el.closest('.toolbar .wide-only')) return !isPhone();
  if (el.closest('.toolbar .narrow-only')) return isPhone();
  return true;
}

const box = (left: number, top: number, width: number, height: number): DOMRect =>
  ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) }) as DOMRect;
let appRoot: HTMLElement | null = null;
/** 상자 자리: 메뉴 기준점(인라인 자리)·메뉴(제 자리·크기)·도구 막대 단추(위 40px — 숨으면 0)·패널(끈 폭·시트 높이 — 숨으면 0), 그 밖은 창 전체 */
function rectOf(el: Element): DOMRect {
  if (el instanceof HTMLElement) {
    if (el.classList.contains('menu-point')) return box(parseFloat(el.style.left), parseFloat(el.style.top), 1, 1);
    if (el.classList.contains('menu')) return box(parseFloat(el.style.left) || 0, parseFloat(el.style.top) || 0, el.offsetWidth, el.offsetHeight);
    if (el.closest('.toolbar')) return visible(el) ? box(100, 40, 36, 36) : box(0, 0, 0, 0);
    // 505차: 패널은 이름 있는 section(전에는 aside)
    if (el.matches('section.panel')) {
      if (!visible(el)) return box(0, 0, 0, 0);
      const px = (k: string): number => parseFloat((appRoot?.style.getPropertyValue(k) ?? '').replace(/^min\(/, ''));
      if (isNarrow()) {
        const hh = Math.min(px('--sheet-h') || scr.h * 0.5, scr.h - 120);
        return box(0, scr.h - hh, scr.w, hh);
      }
      const ww = Math.min(px('--panel-w') || 320, scr.w * 0.7);
      return box(scr.w - ww, 0, ww, scr.h);
    }
  }
  return box(0, 0, scr.w, scr.h);
}
const sizeKey = (el: Element): string => {
  const r = rectOf(el);
  return `${r.width}x${r.height}`;
};

/** 가짜 ResizeObserver(resize261 꼴): observe 뒤 첫 알림은 마이크로태스크, 그 뒤 resized()가 크기가 바뀐 칸만 알린다 */
interface Obs {
  cb: ResizeObserverCallback;
  self: unknown;
  seen: Map<Element, string>;
  live: boolean;
}
const observers: Obs[] = [];
class FakeResizeObserver {
  private readonly o: Obs;
  constructor(cb: ResizeObserverCallback) {
    this.o = { cb, self: this, seen: new Map(), live: true };
    observers.push(this.o);
  }
  observe(el: Element): void {
    const o = this.o;
    o.seen.set(el, '');
    queueMicrotask(() => {
      if (!o.live || o.seen.get(el) !== '') return;
      o.seen.set(el, sizeKey(el));
      o.cb([{ target: el, contentRect: rectOf(el) } as unknown as ResizeObserverEntry], o.self as ResizeObserver);
    });
  }
  unobserve(el: Element): void {
    this.o.seen.delete(el);
  }
  disconnect(): void {
    this.o.live = false;
    this.o.seen.clear();
  }
}
function resized(): void {
  for (const o of observers) {
    if (!o.live) continue;
    const changed: ResizeObserverEntry[] = [];
    for (const [el, k] of o.seen) {
      if (k === '') continue;
      const now = sizeKey(el);
      if (now === k) continue;
      o.seen.set(el, now);
      changed.push({ target: el, contentRect: rectOf(el) } as unknown as ResizeObserverEntry);
    }
    if (changed.length) o.cb(changed, o.self as ResizeObserver);
  }
}
/** 보이는 화면(visualViewport 흉내 — 앱은 듣지 않지만 화면 자판이 여닫히는 사건은 브라우저처럼 보낸다) */
const vv = Object.assign(new EventTarget(), { width: 1280, height: 800, offsetTop: 0, offsetLeft: 0, pageTop: 0, pageLeft: 0, scale: 1 });
/** 창 크기를 바꾼다 — 브라우저 차례: (돌리면 orientationchange) → 창 resize → 미디어 질의 change → 크기 관찰자, 보이는 화면도 같은 크기 */
function setScreen(w: number, h: number, coarse = scr.coarse): void {
  const turned = (w > h) !== (scr.w > scr.h);
  scr.w = w;
  scr.h = h;
  scr.coarse = coarse;
  if (turned) window.dispatchEvent(new Event('orientationchange'));
  window.dispatchEvent(new Event('resize'));
  for (const l of lists) {
    const m = matchesOf(l.media);
    if (m === l.matches) continue;
    l.matches = m;
    for (const fn of [...l.fns]) fn({ matches: m, media: l.media });
  }
  resized();
  vv.width = w;
  vv.height = h;
  vv.dispatchEvent(new Event('resize'));
}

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

/** 포인터 사건(jsdom에는 PointerEvent가 없을 수 있어 MouseEvent에 pointerId·pointerType을 덧붙인다 — dragalt 꼴) */
function ptr(type: string, x: number, y: number): MouseEvent {
  const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 });
  Object.defineProperty(e, 'pointerId', { value: 7 });
  Object.defineProperty(e, 'pointerType', { value: 'touch' });
  return e;
}

/** 앱 안쪽(시험에서만 읽는다) */
interface Inner {
  panel: { el: HTMLElement; open: boolean };
  resizer: { el: HTMLElement };
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;

describe('293차 실제 앱: 창 크기·방향이 바뀌어도 열린 것·끌기·칸이 새 크기에 맞고 일이 쌓이지 않는다', () => {
  let root: HTMLElement;
  let app: StepApp;
  let inner: Inner;
  let unlocalize: (() => void) | null = null;
  let setItem: MockInstance<Storage['setItem']>;
  const saved = {
    worker: g.Worker,
    getContext: HTMLCanvasElement.prototype.getContext,
    rect: Element.prototype.getBoundingClientRect,
    cv: Object.getOwnPropertyDescriptor(Element.prototype, 'checkVisibility'),
    ro: g.ResizeObserver,
    mm: g.matchMedia,
    raf: g.requestAnimationFrame as (cb: FrameRequestCallback) => number,
    caf: g.cancelAnimationFrame as (id: number) => void,
    iw: Object.getOwnPropertyDescriptor(window, 'innerWidth'),
    ih: Object.getOwnPropertyDescriptor(window, 'innerHeight'),
    vv: Object.getOwnPropertyDescriptor(window, 'visualViewport'),
    ow: Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth'),
    oh: Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight'),
  };
  /** 아직 돌지 않은 그림 틀 요청과 건 수(requestAnimationFrame을 감싸 셈) */
  const pending = new Set<number>();
  let rafCalls = 0;
  /** 잡히지 않은 약속 거부·예외(process·창) */
  const uncaught: string[] = [];
  const onRejection = (r: unknown): void => void uncaught.push(`unhandledRejection: ${errorText(r)}`);
  const onException = (e: unknown): void => void uncaught.push(`uncaughtException: ${errorText(e)}`);
  const onWindowError = (ev: ErrorEvent): void => void uncaught.push(`window error: ${ev.message}`);

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(resize261과 같은 목록)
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
    Object.defineProperty(window, 'innerWidth', { configurable: true, get: () => scr.w });
    Object.defineProperty(window, 'innerHeight', { configurable: true, get: () => scr.h });
    Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => vv });
    Object.defineProperty(Element.prototype, 'checkVisibility', {
      configurable: true,
      writable: true,
      value(this: Element): boolean {
        return visible(this);
      },
    });
    Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
      configurable: true,
      get(this: HTMLElement) {
        return this.classList.contains('menu') ? MENU_W : 0;
      },
    });
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
      configurable: true,
      get(this: HTMLElement) {
        if (!this.classList.contains('menu')) return 0;
        const cap = parseFloat(this.style.maxHeight);
        return cap > 0 ? Math.min(MENU_H, cap) : MENU_H;
      },
    });
    g.requestAnimationFrame = (cb: FrameRequestCallback): number => {
      rafCalls++;
      const id = saved.raf((t) => {
        pending.delete(id);
        cb(t);
      });
      pending.add(id);
      return id;
    };
    g.cancelAnimationFrame = (id: number): void => {
      pending.delete(id);
      saved.caf(id);
    };
    g.ResizeObserver = FakeResizeObserver;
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
    Element.prototype.getBoundingClientRect = function (this: Element): DOMRect {
      return rectOf(this);
    };
    localStorage.removeItem(KEY_W);
    localStorage.removeItem(KEY_H);
    setItem = vi.spyOn(Storage.prototype, 'setItem');
    // main.ts와 같은 차례: 앱 → 번역층 → start
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    appRoot = root;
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
    appRoot = null;
    setItem.mockRestore();
    localStorage.removeItem(KEY_W);
    localStorage.removeItem(KEY_H);
    vi.useRealTimers();
    process.off('unhandledRejection', onRejection);
    process.off('uncaughtException', onException);
    window.removeEventListener('error', onWindowError);
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
    g.requestAnimationFrame = saved.raf;
    g.cancelAnimationFrame = saved.caf;
    const put = (o: object, k: string, d: PropertyDescriptor | undefined): void => void (d ? Object.defineProperty(o, k, d) : Reflect.deleteProperty(o, k));
    put(window, 'innerWidth', saved.iw);
    put(window, 'innerHeight', saved.ih);
    put(window, 'visualViewport', saved.vv);
    put(Element.prototype, 'checkVisibility', saved.cv);
    put(HTMLElement.prototype, 'offsetWidth', saved.ow);
    put(HTMLElement.prototype, 'offsetHeight', saved.oh);
    lists.length = 0;
    observers.length = 0;
  });

  const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  /** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, resize261과 같음) */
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
  const tool = (name: string): HTMLElement => root.querySelector<HTMLElement>(`.toolbar [data-tool=${name}]`)!;
  const menuEl = (): HTMLElement | null => document.querySelector<HTMLElement>('.menu');
  /** 지금 초점(이름) */
  const focusName = (): string => {
    const a = document.activeElement;
    if (!(a instanceof HTMLElement) || a === document.body) return 'body';
    return `${a.tagName.toLowerCase()}${a.dataset.tool ? `[${a.dataset.tool}]` : ''}${a.getAttribute('aria-label') ? ` 「${a.getAttribute('aria-label')}」` : ''}`;
  };
  /** 지금 초점이 보이는 칸인지 */
  const focusVisible = (): boolean => {
    const a = document.activeElement;
    return a instanceof HTMLElement && a !== document.body && a.isConnected && visible(a);
  };
  const panelWrites = (from: number): string[] =>
    setItem.mock.calls
      .slice(from)
      .filter(([k]) => k === KEY_W || k === KEY_H)
      .map(([k, v]) => `${k === KEY_W ? '폭' : '시트 높이'}=${v}`);

  it('(가) 열린 메뉴·작업 메뉴(겹친 것 고르기와 같은 길)·대화 상자: 높이가 줄면 화면 안, 연 단추가 숨으면 닫고 초점은 보이는 도구 막대 칸, 대화 상자·칸 글은 그대로', async () => {
    const bad: string[] = [];
    try {
      // ① 화면 점 메뉴(오른쪽 누르기·길게 누르기 작업 메뉴, 겹친 것 고르기 목록 — openMenuAt)를 아래쪽에서 연 뒤 창 높이가 기준점 밑으로 줄어듦(창 끌기·화면 나누기)
      app.viewer!.canvas.focus();
      openMenuAt(400, 700, [{ label: '맞춰 보기', run: () => {} }], '작업 메뉴');
      await settle();
      setScreen(1280, 500);
      await settle();
      const m = menuEl();
      const top = parseFloat(m?.style.top ?? 'NaN');
      const bottom = top + (m?.offsetHeight ?? 0);
      if (!menuOpen() || !m) bad.push('① 작업 메뉴: 높이만 줄었는데 닫힘');
      else if (!(top >= 0 && bottom <= scr.h)) bad.push(`① 작업 메뉴(기준점 y 700): 창 높이 800 → 500 뒤 메뉴 ${top}~${bottom}px — 화면(0~${scr.h}) 밖으로 ${bottom - scr.h}px`);
      closeMenu();
      setScreen(1280, 800);
      await settle();

      // ②③④ 도구 막대 메뉴를 키보드로 연 채 연 단추가 크기 바뀜으로 숨음
      const cases: [name: string, from: [number, number, boolean], button: string, to: [number, number, boolean]][] = [
        ['② 넓은 화면 전용 「그리기 모드」 메뉴 — 창을 반으로(1280 → 700)', [1280, 800, false], 'shade', [700, 800, false]],
        ['③ 좁은 화면 전용 「보기 설정」 메뉴 — 창을 넓힘(700 → 1280)', [700, 800, false], 'sliders', [1280, 800, false]],
        ['④ 손가락 태블릿 「그리기 모드」 메뉴 — 높이만 1280×800 → 1280×450(화면 나누기·휴대폰 높이 꼴)', [1280, 800, true], 'shade', [1280, 450, true]],
      ];
      for (const [name, [w0, h0, c0], button, [w1, h1, c1]] of cases) {
        setScreen(w0, h0, c0);
        await settle();
        const b = tool(button);
        if (!visible(b)) {
          bad.push(`${name}: 단추가 처음부터 숨음`);
          continue;
        }
        b.focus();
        b.click();
        await settle();
        if (!menuOpen() || !menuEl()?.contains(document.activeElement)) {
          bad.push(`${name}: 메뉴가 열리지 않음(초점 ${focusName()})`);
          closeMenu();
          continue;
        }
        setScreen(w1, h1, c1);
        await settle();
        const left = menuEl();
        if (menuOpen()) bad.push(`${name}: 연 단추가 숨었는데 메뉴가 열린 채(자리 ${left?.style.left}·${left?.style.top} — 단추 자리 아님)`);
        if (!focusVisible()) bad.push(`${name}: 초점이 보이지 않는 칸 — ${focusName()}${visible(b) ? '' : '(숨은 연 단추)'}`);
        closeMenu();
        setScreen(1280, 800, false);
        await settle();
      }

      // ⑤ 대화 상자(글 칸에 초점·친 글)를 연 채 넓은 → 좁은 → 넓은 화면, 화면 자판(보이는 화면만)
      tool('views').focus();
      const input = document.createElement('input');
      input.type = 'text';
      openDialog('시험 상자', [input]);
      input.focus();
      input.value = 'abc';
      for (const [w, h] of [
        [700, 800],
        [390, 844],
        [844, 390],
        [1280, 800],
      ] as const) {
        setScreen(w, h, w < 1000);
        vv.height = Math.round(h * 0.6);
        vv.dispatchEvent(new Event('resize'));
        await settle();
        const now = [dialogOpen(), document.activeElement === input, input.value];
        if (JSON.stringify(now) !== JSON.stringify([true, true, 'abc'])) bad.push(`⑤ 대화 상자 ${w}×${h}: [열림, 칸 초점, 글] ${JSON.stringify(now)}(초점 ${focusName()})`);
      }
    } finally {
      closeMenu();
      closeDialog();
      setScreen(1280, 800, false);
      await settle();
    }
    expect(bad).toEqual([]);
  }, 30_000);

  it('(나)(라) 패널 손잡이를 끄는 도중·←를 누르고 있는 도중 좁은 ↔ 넓은 꼴이 바뀌면 끌기를 끝내고 끈 폭을 한 번 쓴다 — 시트 높이가 튀거나 쓰이지 않는다', async () => {
    const bad: string[] = [];
    const el = inner.resizer.el;
    try {
      if (!inner.panel.open) app.togglePanel(true);
      await settle();

      // ① 끌기(손가락 — 태블릿을 돌리거나 창 크기가 바뀜): 폭 320 → 380으로 끄는 도중 좁은 화면이 됨, 손가락은 다른 자리로 움직이고 뗌
      const w0 = setItem.mock.calls.length;
      el.dispatchEvent(ptr('pointerdown', 960, 400));
      el.dispatchEvent(ptr('pointermove', 900, 400));
      const during = root.style.getPropertyValue('--panel-w');
      setScreen(700, 800);
      const after = [el.classList.contains('active'), document.body.classList.contains('resizing')];
      el.dispatchEvent(ptr('pointermove', 900, 300));
      const sheet = root.style.getPropertyValue('--sheet-h');
      el.dispatchEvent(ptr('pointerup', 900, 300));
      await settle();
      const writes = panelWrites(w0);
      if (during !== '380px') bad.push(`① 끄는 도중 폭 ${during}(380px이어야)`);
      if (after.some(Boolean)) bad.push(`① 좁은 화면이 된 뒤에도 끌기 상태가 남음 [손잡이 active, body resizing] ${JSON.stringify(after)}`);
      if (sheet) bad.push(`① 폭으로 시작한 끌기가 세로 자리로 이어져 시트 높이가 ${sheet}로 튐`);
      if (JSON.stringify(writes) !== JSON.stringify(['폭=380'])) bad.push(`① 저장소 쓰기 ${JSON.stringify(writes)}(끈 폭 한 번 「폭=380」이어야)`);
      setScreen(1280, 800);
      await settle();
      const back = [inner.panel.open, root.style.getPropertyValue('--panel-w'), localStorage.getItem(KEY_W)];
      if (JSON.stringify(back) !== JSON.stringify([true, '380px', '380'])) bad.push(`① 넓은 화면으로 돌아와 [패널 열림, 보이는 폭, 저장한 폭] ${JSON.stringify(back)}`);

      // ② ←를 누르고 있는 도중(되풀이 다섯 번 — 쓰기는 뗄 때) 좁은 화면이 됨, 그 뒤 뗌(창 keyup → letGo)
      root.style.removeProperty('--sheet-h');
      const k0 = setItem.mock.calls.length;
      el.focus();
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
      for (let i = 0; i < 5; i++) el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', repeat: true, bubbles: true, cancelable: true }));
      const held = root.style.getPropertyValue('--panel-w');
      setScreen(700, 800);
      (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowLeft', bubbles: true }));
      await settle();
      const keyWrites = panelWrites(k0);
      if (held !== '476px') bad.push(`② 되풀이 뒤 폭 ${held}(380 + 16 × 6 = 476px이어야)`);
      if (JSON.stringify(keyWrites) !== JSON.stringify(['폭=396', '폭=476'])) bad.push(`② 저장소 쓰기 ${JSON.stringify(keyWrites)}(처음 누름 「폭=396」과 꼴이 바뀔 때 되풀이 끝 「폭=476」 둘이어야)`);
      if (root.style.getPropertyValue('--sheet-h')) bad.push(`② 뗀 뒤 시트 높이 ${root.style.getPropertyValue('--sheet-h')}(바꾸지 않은 시트 높이를 씀)`);
    } finally {
      setScreen(1280, 800, false);
      await settle();
      root.style.removeProperty('--panel-w');
      root.style.removeProperty('--sheet-h');
      localStorage.removeItem(KEY_W);
      localStorage.removeItem(KEY_H);
    }
    expect(bad).toEqual([]);
  }, 30_000);

  it('(다) 창 끌기 1초(크기 바뀜 30번 — 경계 안): 저장소 쓰기·알림 칸 글 바꿈·맞추기 0, 그림 틀 요청은 한 번 바뀔 때와 같다', async () => {
    const v = app.viewer!;
    const fit = vi.spyOn(v, 'fit');
    const live = [...document.querySelectorAll('[aria-live], [role=status], [role=alert], [role=log]')];
    let liveChanges = 0;
    const mo = new MutationObserver((recs) => void (liveChanges += recs.length));
    try {
      await settle();
      for (const l of live) mo.observe(l, { subtree: true, childList: true, characterData: true });
      const s0 = setItem.mock.calls.length;
      const p0 = pending.size;
      const r0 = rafCalls;
      setScreen(1272, 800);
      const one = [pending.size - p0, rafCalls - r0];
      await settle();
      const p1 = pending.size;
      const r1 = rafCalls;
      for (let i = 2; i <= 30; i++) setScreen(1280 - 8 * i, 800 - (i % 3));
      const many = [pending.size - p1, rafCalls - r1];
      await settle();
      const writes = setItem.mock.calls.slice(s0).map(([k]) => k);
      const got = { writes, liveChanges, fit: fit.mock.calls.length, pendingMoreThanOne: many[0]! - one[0]!, callsMoreThanOne: many[1]! - one[1]!, panel: inner.panel.open, menu: menuOpen() };
      expect(got, `한 번 바뀜 [걸린 틀, 부른 수] ${JSON.stringify(one)} · 29번 ${JSON.stringify(many)}`).toEqual({ writes: [], liveChanges: 0, fit: 0, pendingMoreThanOne: 0, callsMoreThanOne: 0, panel: true, menu: false });
    } finally {
      mo.disconnect();
      fit.mockRestore();
      setScreen(1280, 800, false);
      await settle();
    }
  }, 30_000);

  it('(마) 단면 위치 칸에 초점·친 글이 있는 채 화면 자판(보이는 화면만 — visualViewport resize)·레이아웃까지 줄이는 자판(높이만 — 손가락 기기)이 열고 닫혀도 막대·초점·글이 그대로', async () => {
    const bad: string[] = [];
    try {
      setScreen(1280, 800, true);
      await settle();
      app.setSectionAxis('z');
      await settle();
      const num = root.querySelector<HTMLInputElement>('.section-num');
      if (!num) bad.push('단면 위치 칸 없음');
      else {
        num.focus();
        num.value = '-3';
        const look = (): string => JSON.stringify([!num.closest('[hidden]') && num.isConnected, document.activeElement === num, num.value, menuOpen()]);
        const before = look();
        for (const [name, open] of [
          ['보이는 화면만', () => ((vv.height = 430), vv.dispatchEvent(new Event('resize')))],
          ['레이아웃까지(1280×430)', () => setScreen(1280, 430, true)],
        ] as const) {
          open();
          await settle();
          if (look() !== before) bad.push(`${name} 자판이 열리자 [막대 보임, 초점, 글, 메뉴] ${before} → ${look()}`);
          setScreen(1280, 800, true);
          await settle();
          if (look() !== before) bad.push(`${name} 자판이 닫히자 ${before} → ${look()}`);
        }
        num.value = '';
        num.blur();
      }
    } finally {
      app.setSectionAxis(null);
      setScreen(1280, 800, false);
      await settle();
    }
    expect(bad).toEqual([]);
  }, 30_000);

  it('(가) 처음부터 잡히지 않은 약속 거부·예외가 없다', () => {
    expect(uncaught).toEqual([]);
  });
});
