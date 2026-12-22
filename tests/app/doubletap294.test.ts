// @vitest-environment jsdom
/**
 * 294차(재발 막기): 버튼 연타·겹친 실행 견딤 — 사용자는 버튼을 빠르게 두세 번 누르거나(마우스 두 번 누르기·손가락 두 번 두드리기·반응이 없어 다시 누름),
 * 앞 일이 끝나기 전에 같은 일을 또 시작한다. 이때 (가) 한 번만 할 일(고르기 창·예제 열기·최근 문서 ✕·알림 ✕·「다시 시도」·측정 띠 ✕·간섭 「멈추기」)이
 * 두 번 돌지 않고 — 첫 누름이 단추를 닫거나 다시 그려 둘째 누름이 그 자리에 온 칸(다음 줄 ✕·다음 알림·밑의 시작 화면)에 가도 —, (나) 진행 중 다시 누름이
 * 같은 해석을 끊고 처음부터 다시 하지 않으며, (다) 켜고 끄는 버튼의 aria-pressed가 누를 때마다 실제 상태와 같고, (마) 메뉴 단추를 두 번 눌러 열고 닫아도
 * 초점이 문서로 빠지지 않는다. (A2) 293차가 남긴 둘: 대화 상자를 연 단추가 그사이 크기 바뀜으로 숨으면 닫은 뒤 초점이 보이는 도구 막대 칸으로,
 * 창 높이가 줄어 보이던 고른 나무 줄이 아래로 빠지면 다시 보이게(사용자가 굴려 둔 자리는 그대로). 리드가 적어 둔 기준 — .runtime 표와 같은 id.
 * - 정적: 294차 고침 줄(dom.ts once·app.ts 한 번만 누르기 열하나·끌어 놓기 칸·openSample 차례, menu.ts leaveMenu, dialog.ts 숨은 연 단추, treeview.ts onResize,
 *   panelview.ts 「멈추기」)과 새 듣개 0. (라) 두 번 누르기 글 고르기·두 번 두드리기 확대는 고치지 않았다(판정 — 132·280·281차 CSS 결정 그대로, .runtime 표).
 * - 실제 앱(StepApp — jsdom, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로 — 쥐어 둘 수 있음, 최근 문서는 메모리 저장소). 두 번 누름은
 *   브라우저 차례(pointerdown·mousedown·pointerup·mouseup·click — 누른 횟수 detail 1, 둘째 2(운영 체제가 시간·자리로 세어 칸이 바뀌어도 2), dblclick)로,
 *   둘째 누름은 그때 그 자리에 있는 칸에 보낸다. jsdom은 누를 때 초점을 옮기지 않는다(사파리·맥 파이어폭스 단추와 같다). 어긴 것 목록 전체를 메시지로 낸다.
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 마감 안 DOM 조용함·vi.waitFor 조건뿐(횟수 고리 없음).
 *   18·19번: 파일 끝에 창 크기·가짜·감시·시계를 모두 되돌린다(시계는 setupFiles도). src를 소스 글로 읽는다(12번 — 아래 파일의 고침 줄을 바꾸면 이 시험도).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi, type MockInstance } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog, dialogOpen } from '../../src/app/dialog';
import { productAt, subtreeItemIds, type StepDoc } from '../../src/app/doc';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu, menuOpen } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { errorText, type ParseOptions } from '../../src/app/protocol';
import { RecentStore, recentId, type RecentBackend, type RecentEntry } from '../../src/app/recent';
import { nodeVisible } from '../../src/app/tree';
import { fake2d, fakeGL } from './fakeview';

const ROOT = join(__dirname, '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
const APP = 'src/app/app.ts';
const DOM = 'src/app/dom.ts';
const MENU = 'src/app/menu.ts';
const DIALOG = 'src/app/dialog.ts';
const TREE = 'src/app/treeview.ts';
const PANELVIEW = 'src/app/panelview.ts';

/** 294차 고침 줄(표 F1~F6 — .runtime·README 294차 문단과 같은 id) */
const FIXES: [id: string, what: string, file: string, re: RegExp][] = [
  ['F1', '공용 한 번만 누르기 — 누른 횟수 2 이상은 버림', DOM, /export const once = \(run: \(\) => unknown\) => \(e: MouseEvent\): void => void \(e\.detail < 2 && run\(\)\);/],
  ['F1', '파일 열기(머리 줄·시작 화면)', APP, /openBtn\.addEventListener\('click', once\(\(\) => this\.pickFile\(\)\)\);[\s\S]*open\.addEventListener\('click', once\(\(\) => this\.pickFile\(\)\)\);/],
  ['F1', '끌어 놓기 칸 누르기', APP, /if \(e\.target === drop && e\.detail < 2\) this\.pickFile\(\);/],
  ['F1', '예제 열기(머리 줄·시작 화면)', APP, /sampleBtn\.addEventListener\('click', once\(\(\) => void this\.openSample\(\)\)\);[\s\S]*sample\.addEventListener\('click', once\(\(\) => void this\.openSample\(\)\)\);/],
  ['F1', '여는 중 취소', APP, /cancel\.addEventListener\('click', once\(\(\) => this\.cancel\(\)\)\);/],
  ['F1', '측정 띠 ✕', APP, /this\.measureClose\.addEventListener\(\s*'click',\s*once\(\(\) => \{/],
  ['F1', '최근 문서 열기·✕·모두 지우기', APP, /clearRecent\.addEventListener\(\s*'click',\s*once\(\(\) => \{[\s\S]*open\.addEventListener\('click', once\(\(\) => void this\.openRecent\(r,[\s\S]*del\.addEventListener\(\s*'click',\s*once\(\(\) => \{/],
  ['F1', '알림 「다시 시도」·✕', APP, /act\?\.addEventListener\(\s*'click',\s*once\(\(\) => \{\s*remove\(\);\s*action!\.run\(\);\s*\}\),\s*\);\s*close\.addEventListener\('click', once\(remove\)\);/],
  ['F1', '간섭 「멈추기」·「결과 지우기」', PANELVIEW, /clear\.addEventListener\('click', once\(\(\) => host\.clearInterference\(\)\)\);/],
  ['F2', '예제를 여는 동안 또 누르면 앞 열기 그대로', APP, /if \(this\.loading && this\.sampleTurn === this\.openSeq\) return Promise\.resolve\(false\);[\s\S]{0,300}?this\.sampleTurn = \+\+this\.openSeq;/],
  ['F3', '메뉴 단추로 닫을 때도 메뉴 안 초점은 연 곳으로', MENU, /if \(current\?\.anchor === anchor\) return leaveMenu\(\);/],
  [
    'F4',
    '대화 상자를 연 단추가 숨었으면 그 도구 막대의 Tab 멈춤으로',
    DIALOG,
    /if \(opener\?\.isConnected && !document\.querySelector\('dialog\[open\]'\)\) \(opener\.checkVisibility\?\.\(\) === false \? opener\.closest\('\[role=toolbar\]'\)\?\.querySelector<HTMLElement>\('\[tabindex="0"\]'\) : opener\)\?\.focus\(\{ preventScroll: true \}\);/,
  ],
  ['F5', '나무 — 줄어든 높이 밖으로 빠진 보이던 탭 멈춤 줄을 다시 보이게', TREE, /if \(i >= 0 && vh < this\.viewH && top >= 0 && top \+ this\.rowH <= this\.viewH && top \+ this\.rowH > vh\) this\.reveal\(i\);\s*this\.viewH = vh;/],
];

describe('294차: 연타 고침 줄·새 듣개 0', () => {
  it('고침 줄이 있고, 한 번만 누르기 열다섯(app.ts)·하나(panelview.ts), 듣개 수는 그대로', () => {
    const bad = FIXES.filter(([, , file, re]) => !re.test(read(file))).map(([id, what, file, re]) => `${id} ${what} ${file} ${re}`);
    const count = (file: string, re: RegExp): number => read(file).match(re)?.length ?? 0;
    const listen = /addEventListener\(/g;
    const got = {
      bad,
      once: [count(APP, /addEventListener\(\s*'click',\s*once\(/g), count(PANELVIEW, /once\(/g)],
      listen: [APP, DOM, DIALOG, MENU, TREE, PANELVIEW].map((f) => count(f, listen)),
      ro: count(TREE, /new ResizeObserver\(/g),
    };
    // 298차: menu.ts 듣기 5 → 6(메뉴 칸 자신의 contextmenu 막기 — 메뉴와 함께 사라짐 — buttons298)
    // 320차: app.ts 듣기 53 → 54(쪽 첫 칸 건너뛰기 단추 click — 생성자 한 번, 누르면 초점만 옮겨 연타해도 같은 자리 — bypass320·listeners252)
    // 371차: app.ts 듣기 54 → 55(창 online — 생성자 bindWindow 한 번, 누르기 아님 — online371·listeners252 W20)
    // 372차: app.ts 듣기 55 → 56 · 한 번만 누르기 11 → 12(online에 끊긴 때 단추 없이 뜬 알림에 다는 「새로 고침」 click — toast() 단추와 같이 once, 알림과 함께 사라짐 — onlinereload372)
    // 파일 주소로 열기(openurl): app.ts 듣기 56 → 60 · 한 번만 누르기 12 → 15(시작 화면 「주소로 열기」·확인 창 「열기」「취소」 click — once, 「주소로 열기」 상자의 form submit — 단추·Enter 한 길)
    // 511차: panelview.ts 6 → 7(긴 목록 「N줄 더 보기」 — 누를 때마다 새 단추라 두 번 누름의 둘째는 다음 줄들, 잃는 것 없음)
    // 548차: panelview.ts 7 → 8(간섭 쌍 목록 keydown — ↑↓·Home·End가 초점만 옮김, 누르기 아님)
    // 556차: app.ts 듣기 60 → 61(부품 파일 더하기의 멈춤 신호 abort — 따로 띄운 워커를 끝냄, 누르기 아님)
    // 558차: app.ts 듣기 61 → 59(면 띠 단추 둘은 뷰어 조각 facepick.ts FaceBar로 — 생성자 한 번)
    expect(got).toEqual({ bad: [], once: [15, 1], listen: [59, 6, 5, 6, 18, 8], ro: 1 });
  });
});

// ───────────────────────── 실제 앱 ─────────────────────────

const NARROW = '(max-width: 759.98px)';
const PHONE = `${NARROW}, (pointer: coarse) and (max-height: 499.98px)`;
const COARSE = '(pointer: coarse)';

/** 지금 화면(창 크기) */
const scr = { w: 1280, h: 800 };
const isNarrow = (): boolean => scr.w < 760;
const matchesOf = (q: string): boolean => (q === NARROW || q === PHONE ? isNarrow() : q === COARSE ? false : false);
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

/** 스타일시트 대신 보이기(resize293 꼴): 숨긴 조상, 휴대폰 꼴의 넓은 화면 전용 도구 단추, 휴대폰 꼴 밖의 좁은 화면 전용 도구 단추(styles.css) */
function visible(el: Element): boolean {
  if (el.closest('[hidden]')) return false;
  if (el.closest('.toolbar .wide-only')) return !isNarrow();
  if (el.closest('.toolbar .narrow-only')) return isNarrow();
  return true;
}

/** 패널 본문(굴림 상자) 자리·높이, 나무가 그 안에서 시작하는 자리(거르기 칸·도구 줄 아래), 나무 줄 높이 */
const PB_TOP = 100;
const TREE_OFF = 80;
const ROW_H = 28;
const body = { h: 1000 };
const box = (left: number, top: number, width: number, height: number): DOMRect =>
  ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) }) as DOMRect;
/** 상자 자리: 패널 본문·나무(본문 굴림만큼 위로)·나무 줄(줄 높이), 그 밖은 창 전체 */
function rectOf(el: Element): DOMRect {
  if (el instanceof HTMLElement) {
    if (el.id === 'panel-body') return box(scr.w - 320, PB_TOP, 320, body.h);
    if (el.getAttribute('role') === 'tree') return box(scr.w - 320, PB_TOP + TREE_OFF - (el.closest<HTMLElement>('#panel-body')?.scrollTop ?? 0), 320, 0);
    if (el.classList.contains('tree-row')) return box(scr.w - 320, 0, 320, ROW_H);
  }
  return box(0, 0, scr.w, scr.h);
}
const sizeKey = (el: Element): string => {
  const r = rectOf(el);
  return `${r.width}x${r.height}`;
};

/** 가짜 ResizeObserver(resize261·293 꼴): observe 뒤 첫 알림은 마이크로태스크, 그 뒤 resized()가 크기가 바뀐 칸만 알린다 */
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
/** 창 크기를 바꾼다 — 브라우저 차례: 창 resize → 미디어 질의 change → 크기 관찰자 */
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
  resized();
}

/** 해석·검사 워커 대신: 해석은 같은 해석 함수로(gate가 있으면 풀릴 때까지 쥔다 — 큰 파일 해석 중), 검사는 받기만 */
class FakeWorker {
  static parses = 0;
  static gate: Promise<void> | null = null;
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
    if (m.type === 'parse') FakeWorker.parses++;
    const go = (): void =>
      void setTimeout(() => {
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
    if (m.type === 'parse' && FakeWorker.gate) void FakeWorker.gate.then(go);
    else go();
  }
  terminate(): void {
    this.terminated = true;
  }
}
/** 해석을 쥐고(hold) 푼다(release) */
let release: () => void = () => {};
function hold(): void {
  FakeWorker.gate = new Promise<void>((r) => {
    release = () => {
      FakeWorker.gate = null;
      r();
    };
  });
}

/** 메모리 최근 문서 저장소(IndexedDB 대신 — 같은 RecentBackend 꼴) */
const mem = new Map<string, { e: RecentEntry; data: Blob }>();
const backend: RecentBackend = {
  entries: async () => [...mem.values()].map((v) => v.e),
  put: async (e, data) => void mem.set(e.id, { e, data }),
  touch: async (e) => {
    const v = mem.get(e.id);
    if (v) v.e = e;
  },
  data: async (id) => mem.get(id)?.data ?? null,
  remove: async (ids) => {
    for (const id of ids) mem.delete(id);
  },
  clear: async () => mem.clear(),
};

/** 한 번 누름(브라우저 차례 — n은 누른 횟수 detail) */
function press(el: Element, n: number): void {
  const ev = (type: string): MouseEvent => {
    const e = new MouseEvent(type, { bubbles: true, cancelable: true, detail: n, button: 0 });
    Object.defineProperty(e, 'pointerId', { value: 1 });
    Object.defineProperty(e, 'pointerType', { value: 'mouse' });
    return e;
  };
  for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) el.dispatchEvent(ev(type));
}

/** 앱 안쪽(시험에서만 읽는다) */
interface Inner {
  client: { busy: boolean };
  busyEl: HTMLElement;
  themeBtn: HTMLButtonElement;
  fileInput: HTMLInputElement;
  recent: RecentStore;
  measureClose: HTMLButtonElement;
  panel: { el: HTMLElement; open: boolean; onInterference(): void };
  showDoc: (doc: { name: string }, carry?: unknown) => void;
  refreshRecent(): Promise<void>;
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;

describe('294차 실제 앱: 연타·진행 중 다시 누름 — 한 번만 할 일은 한 번, 켜고 끄기는 상태와 같고, 초점이 빠지지 않는다', () => {
  let root: HTMLElement;
  let app: StepApp;
  let inner: Inner;
  let unlocalize: (() => void) | null = null;
  let click: MockInstance<HTMLInputElement['click']>;
  /** 고르기 창을 연 수(파일 칸 input.click) */
  let picks = 0;
  const saved = {
    worker: g.Worker,
    getContext: HTMLCanvasElement.prototype.getContext,
    rect: Element.prototype.getBoundingClientRect,
    cv: Object.getOwnPropertyDescriptor(Element.prototype, 'checkVisibility'),
    ch: Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight'),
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
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(resize293과 같은 목록)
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
    Object.defineProperty(Element.prototype, 'checkVisibility', {
      configurable: true,
      writable: true,
      value(this: Element): boolean {
        return visible(this);
      },
    });
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
      configurable: true,
      get(this: HTMLElement) {
        return this.id === 'panel-body' ? body.h : 0;
      },
    });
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
    click = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(function (this: HTMLInputElement) {
      if (this.type === 'file') picks++;
    });
    // 최근 문서 셋(새것부터 a·b·c)
    const now = Date.now();
    for (const [k, name] of ['a294.stp', 'b294.stp', 'c294.stp'].entries()) {
      const data = new Blob([new Uint8Array(16)]);
      mem.set(recentId(name, 16), { e: { id: recentId(name, 16), name, size: 16, time: now - k * 60_000 }, data });
    }
    // main.ts와 같은 차례: 앱 → 번역층 → start
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    inner = app as unknown as Inner;
    inner.recent = new RecentStore(backend);
    unlocalize = await installLocalization(root);
    await app.start();
    await inner.refreshRecent();
    await settle();
  });

  afterAll(() => {
    release();
    closeMenu();
    closeDialog();
    unlocalize?.();
    root.remove();
    click.mockRestore();
    mem.clear();
    vi.useRealTimers();
    process.off('unhandledRejection', onRejection);
    process.off('uncaughtException', onException);
    window.removeEventListener('error', onWindowError);
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
    const put = (o: object, k: string, d: PropertyDescriptor | undefined): void => void (d ? Object.defineProperty(o, k, d) : Reflect.deleteProperty(o, k));
    put(window, 'innerWidth', saved.iw);
    put(window, 'innerHeight', saved.ih);
    put(Element.prototype, 'checkVisibility', saved.cv);
    put(HTMLElement.prototype, 'clientHeight', saved.ch);
    lists.length = 0;
    observers.length = 0;
    FakeWorker.gate = null;
  });

  const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  /** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, resize293과 같음) */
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
  /** 조건이 설 때까지(상한 5 s) */
  const until = (what: string, ok: () => boolean): Promise<void> =>
    vi.waitFor(
      () => {
        if (!ok()) throw new Error(what);
      },
      { timeout: 5_000, interval: 10 },
    );
  /**
   * 두 번 누름: 첫 누름(1) → gap(그 사이 앱이 하는 일 — 기본은 DOM이 조용할 때까지) → 둘째 누름(2)을 그때 그 자리의 칸(at)에 → dblclick.
   * at이 null이면(그 자리에 누를 칸이 없음) 둘째는 보내지 않는다
   */
  async function dbl(first: Element, at: () => Element | null | undefined = () => first, gap: () => Promise<void> = settle): Promise<void> {
    press(first, 1);
    await gap();
    const s = at();
    if (!s) return;
    press(s, 2);
    s.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, detail: 2, button: 0 }));
  }
  const tick = (): Promise<void> => Promise.resolve();
  const toasts = (): HTMLElement => root.querySelector<HTMLElement>('.toasts')!;
  const toastTexts = (): string[] => [...toasts().children].map((t) => t.textContent ?? '');
  const count = (text: string): number => toastTexts().filter((t) => t.includes(text)).length;
  const errorToasts = (): number => toasts().querySelectorAll('.toast.error').length;
  /** 머리 줄 [「열기」, 「예제 열기」](이름으로 — 언어 고르기 단추 등이 끼어도) */
  const titleBtns = (): HTMLButtonElement[] =>
    ['열기', '예제 열기'].map((t) => [...root.querySelectorAll<HTMLButtonElement>('.title-actions button')].find((b) => b.querySelector('.btn-label')?.textContent === t)!);
  const startBtns = (): HTMLButtonElement[] => [...root.querySelectorAll<HTMLButtonElement>('.start .start-actions > button')];
  const dropzone = (): HTMLElement => root.querySelector<HTMLElement>('.start .dropzone')!;
  const cancelBtn = (): HTMLButtonElement => inner.busyEl.querySelector<HTMLButtonElement>('button')!;
  const recentNames = (): string[] => [...root.querySelectorAll('.recent-list > .recent-row .recent-name')].map((e) => e.textContent ?? '');
  const tool = (name: string): HTMLButtonElement => root.querySelector<HTMLButtonElement>(`.toolbar [data-tool=${name}]`)!;
  /** 다 열었음: 문서 있음·여는 중 덮개 닫힘·해석 빔 */
  const idle = (): boolean => !!app.doc && !app.loading && inner.busyEl.hidden && !inner.client.busy;
  /** 지금 초점(이름) */
  const focusName = (): string => {
    const a = document.activeElement;
    if (!a || a === document.body) return 'body';
    return `${a.tagName.toLowerCase()}.${(a as HTMLElement).className}${(a as HTMLElement).dataset.tool ? `[${(a as HTMLElement).dataset.tool}]` : ''}`;
  };
  /** 어긴 것 목록을 한 번에(비어야 통과) */
  const none = (bad: string[]): void => expect(bad, `어긴 것 ${bad.length}:\n${bad.join('\n')}`).toEqual([]);

  it('P1 (가) 파일 열기 두 번 누름(머리 줄 「열기」·시작 화면 「파일 열기」·끌어 놓기 칸): 고르기 창은 한 번(크롬은 고르기 창 요청을 줄 세워 첫 창 뒤 둘째 창을 띄운다)', async () => {
    const bad: string[] = [];
    const cases: [string, () => Element][] = [
      ['머리 줄 「열기」', () => titleBtns()[0]!],
      ['시작 화면 「파일 열기」', () => startBtns()[0]!],
      ['끌어 놓기 칸', dropzone],
    ];
    for (const [what, el] of cases) {
      const p0 = picks;
      await dbl(el(), el, tick);
      await settle();
      if (picks - p0 !== 1) bad.push(`${what}: 고르기 창 ${picks - p0}번`);
    }
    none(bad);
  }, 20_000);

  it('P3 (가) 최근 문서 ✕ 두 번 누름: 지우고 다시 그린 목록에서 그 자리에 올라온 다음 줄 ✕를 둘째 누름이 눌러도 하나만 지운다', async () => {
    const before = recentNames();
    const delAt0 = (): HTMLButtonElement | null => root.querySelector<HTMLButtonElement>('.recent-list > .recent-row .recent-del');
    await dbl(delAt0()!, delAt0);
    await settle();
    const after = recentNames();
    const left = [...mem.keys()];
    const bad = JSON.stringify(after) === JSON.stringify(['b294.stp', 'c294.stp']) && left.length === 2 ? [] : [`앞 ${JSON.stringify(before)} → 뒤 목록 ${JSON.stringify(after)} · 저장소 ${JSON.stringify(left)}`];
    none(bad);
  }, 20_000);

  it('P4 (가)(마) 여는 중 「취소」 두 번 누름: 덮개가 걷힌 뒤 둘째 누름이 밑의 시작 화면(끌어 놓기 칸·「예제 열기」)에 가도 고르기 창·새 열기가 없다', async () => {
    const bad: string[] = [];
    try {
      for (const [what, under] of [
        ['밑이 끌어 놓기 칸', dropzone],
        ['밑이 「예제 열기」', () => startBtns()[1]!],
      ] as const) {
        toasts().replaceChildren();
        hold();
        const p0 = FakeWorker.parses;
        const k0 = picks;
        press(startBtns()[1]!, 1);
        await until(`${what}: 해석이 아직 시작되지 않음`, () => FakeWorker.parses === p0 + 1 && !inner.busyEl.hidden);
        await dbl(cancelBtn(), under);
        await settle();
        const got = { 해석: FakeWorker.parses - p0, 고르기창: picks - k0, 여는중: !!app.loading, 덮개: !inner.busyEl.hidden, 문서: app.doc?.name ?? null, 취소알림: count('열기를 취소했습니다.') };
        if (got.해석 !== 1 || got.고르기창 || got.여는중 || got.덮개 || got.문서 || got.취소알림 !== 1) bad.push(`${what}: ${JSON.stringify(got)}`);
        release();
        await settle();
      }
    } finally {
      release();
    }
    none(bad);
  }, 30_000);

  it('P2 (가)(나) 머리 줄 「예제 열기」 두 번 누름·여는 중 다시 누름: 해석은 한 번, 화면에 올림도 한 번(앞 해석을 끊고 처음부터 다시 하지 않음)', async () => {
    const bad: string[] = [];
    const showDoc = inner.showDoc.bind(app);
    const seen: string[] = [];
    const spy = vi.spyOn(inner, 'showDoc').mockImplementation((doc, carry) => {
      seen.push(doc.name);
      showDoc(doc, carry);
    });
    try {
      const sample = (): HTMLButtonElement => titleBtns()[1]!;
      toasts().replaceChildren();
      const p0 = FakeWorker.parses;
      // 둘째 누름은 작은 예제가 이미 열린 뒤(마우스 두 번 누르기 틈 — DOM이 조용할 때까지)
      await dbl(sample(), sample);
      await until('두 번 누름: 예제가 아직 열리지 않음', () => idle() && seen.length > 0);
      await settle();
      if (FakeWorker.parses - p0 !== 1 || seen.length !== 1 || errorToasts()) bad.push(`두 번 누름: 해석 ${FakeWorker.parses - p0} · 올림 ${seen.length} · 알림 ${JSON.stringify(toastTexts())}`);
      // 여는 중(큰 파일 — 해석을 쥠) 반응이 없어 조금 뒤 다시 누름
      seen.length = 0;
      hold();
      const p1 = FakeWorker.parses;
      press(sample(), 1);
      await until('다시 누름: 해석이 아직 시작되지 않음', () => FakeWorker.parses === p1 + 1);
      await settle();
      press(sample(), 1);
      await settle();
      const mid = FakeWorker.parses - p1;
      release();
      await until('다시 누름: 예제가 아직 열리지 않음', () => idle() && seen.length > 0);
      await settle();
      if (mid !== 1 || FakeWorker.parses - p1 !== 1 || seen.length !== 1 || errorToasts()) bad.push(`여는 중 다시 누름: 해석 ${mid}(풀기 전) · ${FakeWorker.parses - p1}(뒤) · 올림 ${seen.length} · 알림 ${JSON.stringify(toastTexts())}`);
    } finally {
      release();
      spy.mockRestore();
    }
    none(bad);
  }, 30_000);

  it('P5 (가) 알림 ✕·「다시 시도」 두 번 누름: 닫힌 알림 자리로 내려온 다음 알림을 둘째 누름이 닫거나 실행하지 않는다', async () => {
    const bad: string[] = [];
    const box = toasts();
    box.replaceChildren();
    app.toast('알림 294 하나');
    app.toast('알림 294 둘');
    app.toast('알림 294 셋');
    // 알림 칸은 아래에 붙은 세로 줄(styles.css .toasts bottom) — 맨 아래(새것)를 닫으면 위 것이 그 자리로 내려온다
    const closeAt = (): HTMLElement | null => box.lastElementChild?.querySelector<HTMLElement>('.icon-btn') ?? null;
    await dbl(closeAt()!, closeAt);
    await settle();
    if (box.children.length !== 2) bad.push(`✕: 남은 알림 ${JSON.stringify(toastTexts())}`);
    box.replaceChildren();
    let runs = 0;
    app.toast('다시 294 하나', 'warn', 8000, { label: '다시 시도', run: () => void runs++ });
    app.toast('다시 294 둘', 'warn', 8000, { label: '다시 시도', run: () => void runs++ });
    const actAt = (): HTMLElement | null => box.lastElementChild?.querySelector<HTMLElement>('.toast-act') ?? null;
    await dbl(actAt()!, actAt);
    await settle();
    if (runs !== 1 || box.children.length !== 1) bad.push(`「다시 시도」: 실행 ${runs} · 남은 알림 ${JSON.stringify(toastTexts())}`);
    box.replaceChildren();
    none(bad);
  }, 20_000);

  it('P6 (가) 측정 띠 ✕ 두 번 누름(패널을 닫은 여러 개 고르기 — 휴대폰 꼴): 여러 개 고르기만 끝내고 모은 것은 그대로(둘째 누름이 같은 자리 「고르기 풀기」를 누르지 않음)', async () => {
    const bad: string[] = [];
    const key = root.querySelector<HTMLElement>('.tree-row[data-key]')?.dataset.key ?? null;
    try {
      app.togglePanel(false);
      app.selectKey(key);
      app.toggleMultiPick(true);
      await settle();
      const btn = inner.measureClose;
      const was = { 보임: visible(btn), 골랐음: app.hasSelection };
      await dbl(btn, () => (visible(btn) ? btn : null));
      await settle();
      const got = { ...was, 여러개: app.multiPick, 남음: app.hasSelection };
      if (!got.보임 || !got.골랐음 || got.여러개 || !got.남음) bad.push(`✕: ${JSON.stringify(got)}`);
    } finally {
      if (app.multiPick) app.toggleMultiPick(false);
      app.selectKey(null);
      app.togglePanel(true);
      await settle();
    }
    none(bad);
  }, 20_000);

  it('P7 (가) 간섭 「멈추기」 두 번 누름(겹친 부피 계산 중): 멈추면 같은 자리에 「결과 지우기」가 와도 찾은 쌍 목록은 남는다', async () => {
    const bad: string[] = [];
    const d = app.doc!;
    const m = d.scene.meshes;
    try {
      expect(m.length).toBeGreaterThan(1);
      d.interference = { running: true, done: 0, total: 0, result: { pairs: [{ a: m[0]!.id, b: m[1]!.id, count: 1, trisA: [0], trisB: [0] }], tested: 1, ms: 1 }, phase: 'volume' } as StepDoc['interference'];
      inner.panel.onInterference();
      await settle();
      const btn = (text: string): HTMLButtonElement | undefined => [...inner.panel.el.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === text);
      const stop = btn('멈추기');
      if (!stop) bad.push('「멈추기」가 없음');
      else {
        await dbl(stop, () => btn('결과 지우기'));
        await settle();
        const st = d.interference;
        if (!st?.result || !st.stopped || st.running) bad.push(`두 번 누름 뒤 간섭 상태: ${JSON.stringify({ 결과: !!st?.result, 멈춤: st?.stopped ?? null, 도는중: st?.running ?? null })}`);
      }
    } finally {
      app.clearInterference();
      app.clearInterference();
      await settle();
    }
    none(bad);
  }, 20_000);

  it('P8 (다) 켜고 끄는 버튼(격자·뷰 큐브·좌표축·측정·패널·나무 눈) 두 번·세 번 누름: 누를 때마다 aria-pressed가 실제 상태와 같다', async () => {
    const bad: string[] = [];
    const cases: [string, () => HTMLElement | null, () => boolean, (pressed: string | null) => boolean][] = [
      ['격자', () => tool('grid'), () => app.gridOn, (p) => p === 'true'],
      ['뷰 큐브', () => tool('cube'), () => app.cubeOn, (p) => p === 'true'],
      ['좌표축', () => tool('axes'), () => app.axesOn, (p) => p === 'true'],
      ['측정', () => tool('measure'), () => app.measuring, (p) => p === 'true'],
      ['패널', () => tool('panel'), () => app.panelOpen, (p) => p === 'true'],
    ];
    // 나무 첫 줄 눈(누를 때마다 줄을 다시 그린다 — 그 자리에 온 새 눈 단추): 눌림 = 숨김
    const key = root.querySelector<HTMLElement>('.tree-row[data-key]')?.dataset.key ?? '';
    const ids = (): string[] => {
      const n = app.doc ? productAt(app.doc.products, key) : null;
      return n ? subtreeItemIds(n) : [];
    };
    cases.push(['나무 눈', () => root.querySelector<HTMLElement>(`.tree-row[data-key="${key}"] .eye`), () => !nodeVisible(ids(), (id) => !!app.viewer?.isVisible(id)), (p) => p === 'true']);
    for (const [what, el, on, pressed] of cases) {
      const start = on();
      const check = (step: string): void => {
        const b = el();
        if (!b || pressed(b.getAttribute('aria-pressed')) !== on()) bad.push(`${what} ${step}: aria-pressed ${b?.getAttribute('aria-pressed')} · 실제 ${on()}`);
      };
      await dbl(el()!, el, async () => {
        await settle();
        check('첫 누름');
      });
      await settle();
      check('두 번 누름');
      press(el()!, 1);
      await settle();
      check('셋째 누름');
      if (on() !== start) press(el()!, 1);
      await settle();
      if (on() !== start) bad.push(`${what}: 처음 상태로 돌리지 못함`);
    }
    none(bad);
  }, 30_000);

  it('P9 (마) 메뉴 단추 두 번 누름(열고 같은 단추로 닫음 — 앱 설정·표준 뷰): 닫힌 뒤 초점은 그 단추(문서로 빠지지 않음), 펼침 false', async () => {
    const bad: string[] = [];
    for (const [what, el] of [
      ['앱 설정', () => inner.themeBtn],
      ['표준 뷰', () => tool('views')],
    ] as const) {
      const b = el();
      await dbl(b, () => b, async () => {
        await settle();
        if (!menuOpen() || !document.activeElement?.closest('.menu')) bad.push(`${what}: 첫 누름 뒤 메뉴 ${menuOpen()} · 초점 ${focusName()}`);
      });
      await settle();
      if (menuOpen() || document.activeElement !== b || b.getAttribute('aria-expanded') !== 'false') bad.push(`${what}: 두 번 누름 뒤 메뉴 ${menuOpen()} · 초점 ${focusName()} · 펼침 ${b.getAttribute('aria-expanded')}`);
      closeMenu();
    }
    none(bad);
  }, 20_000);

  it('A2① 대화 상자를 연 단추(넓은 화면 전용 「내보내기」)가 그사이 좁은 화면이 되어 숨으면 닫은 뒤 초점은 보이는 도구 막대 칸(문서로 빠지지 않음)', async () => {
    const bad: string[] = [];
    try {
      const exp = tool('image');
      exp.focus();
      // 내보내기 메뉴 「그림 저장…」을 고르면 메뉴가 연 단추로 초점을 돌린 뒤 상자를 연다(menu.ts 항목 누르기) — 그 끝 상태에서 상자를 연다
      app.showImageDialog();
      await settle();
      const opened = dialogOpen();
      setScreen(700, 800);
      await settle();
      const keep = dialogOpen();
      document.querySelector<HTMLElement>('dialog .dlg-close')?.click();
      await settle();
      const a = document.activeElement;
      const got = { 열림: opened, 크기뒤열림: keep, 닫힘: !dialogOpen(), 초점: focusName(), 보임: !!a && a !== document.body && visible(a), 도구막대: !!a?.closest('.toolbar') };
      if (!got.열림 || !got.크기뒤열림 || !got.닫힘 || !got.보임 || !got.도구막대) bad.push(`상자 닫은 뒤: ${JSON.stringify(got)}`);
    } finally {
      closeDialog();
      setScreen(1280, 800);
      if (!app.panelOpen) app.togglePanel(true);
      await settle();
    }
    none(bad);
  }, 20_000);

  it('A2② 창 높이가 줄어 보이던 고른 나무 줄(탭 멈춤 줄)이 아래로 빠지면 다시 보이게 굴리고, 사용자가 굴려 그 줄이 이미 안 보이던 자리는 그대로', async () => {
    const bad: string[] = [];
    const pb = root.querySelector<HTMLElement>('#panel-body')!;
    try {
      body.h = 1000;
      pb.scrollTop = 0;
      resized();
      await settle();
      const rows = [...root.querySelectorAll<HTMLElement>('[role=tree] > .tree-row')];
      expect(rows.length).toBeGreaterThan(1);
      const i = Math.max(...rows.map((r) => Number(r.dataset.i)));
      const rowEl = (): HTMLElement | null => root.querySelector<HTMLElement>(`[role=tree] > .tree-row[data-i="${i}"]`);
      // 그 줄까지 다 보이는 높이 → 그 줄에 초점(탭 멈춤) → 첫 줄만 보이는 높이로(창 높이·휴대폰 돌림)
      body.h = TREE_OFF + (i + 1) * ROW_H + 20;
      resized();
      await settle();
      rowEl()!.focus();
      await settle();
      body.h = TREE_OFF + ROW_H + 4;
      resized();
      await settle();
      const top = TREE_OFF + i * ROW_H - pb.scrollTop;
      if (top < 0 || top + ROW_H > body.h) bad.push(`줄 ${i}: 줄어든 높이 ${body.h} 안 자리 ${top}~${top + ROW_H}(굴림 ${pb.scrollTop}) — 화면 밖`);
      if (document.activeElement !== rowEl()) bad.push(`초점이 그 줄이 아님: ${focusName()}`);
      // 사용자가 굴려 그 줄이 위로 빠진 자리 — 높이가 줄어도 굴림 그대로
      body.h = 1000;
      resized();
      await settle();
      pb.scrollTop = TREE_OFF + (i + 1) * ROW_H + 10;
      const s0 = pb.scrollTop;
      body.h = 300;
      resized();
      await settle();
      if (pb.scrollTop !== s0) bad.push(`굴려 둔 자리가 바뀜: ${s0} → ${pb.scrollTop}`);
    } finally {
      body.h = 1000;
      pb.scrollTop = 0;
      resized();
      await settle();
    }
    none(bad);
  }, 20_000);

  it('처음부터 잡히지 않은 약속 거부·예외가 없다', () => {
    none(uncaught);
  });
});
