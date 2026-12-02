// @vitest-environment jsdom
/**
 * 295차(재발 막기): 테마(밝음·어두움·고대비)가 앱을 연 채 바뀔 때 견딤 — 사용자는 운영 체제 테마를 바꾸거나(해 질 녘 자동 어두움 — prefers-color-scheme change,
 * Windows 고대비 — forced-colors), 앱 설정 메뉴에서 고르거나, 같은 앱을 연 다른 탭에서 바꾼다(285차 storage 듣개). 리드가 적어 둔 기준:
 * (가) 바뀐 뒤 앱이 쥔 색·뷰어에 넘긴 테마가 옛 값이면 어김(뷰어를 나중에 만들 때도), (나) 열린 메뉴·대화 상자·알림이 엉뚱한 색으로 남거나 닫히면 어김 —
 * 메뉴 글(열 때 테마로 정함)과 누름(누를 때 테마를 뒤집음)이 어긋나면 어김(DWG 406차 후보 꼴), (다) 고대비에서 캔버스 밖 UI가 보이지 않으면 어김(CSS 몫 —
 * JS가 강제 색을 읽어 쥐는 자리 0), (라) 바뀜마다 무거운 일(해석·저장소 쓰기·다시 그리기 여럿)·다시 열 때 듣개 쌓임, (마) 이 탭 테마가 새로 고친 뒤 값
 * (저장 값 ?? 시스템)과 다르면 어김 — 다른 탭이 저장소를 비울 때(localStorage.clear — key null)도.
 * - 1부 소스 글: 색을 쥐는 자리 셈(2D 캔버스·인라인 색·색 미디어 질의를 JS가 읽는 자리)과 고침 줄(G1 메뉴 갈 테마를 열 때 정함·G2 다른 탭 비우기 받기), applyTheme 차례,
 *   강제 색 규칙.
 * - 2부 실제 앱(StepApp — jsdom, main.ts 차례: 앱 → 번역층 → start, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker — twotabs285 꼴): 가짜 matchMedia의 시스템 어두움
 *   목록에 change를 보내고 StorageEvent로 다른 탭을 흉내 내, 문서를 연 채·메뉴·대화 상자·알림이 열린 채 화면 테마·뷰어에 넘긴 테마·다시 그리기 요청(뷰어 setTheme)
 *   수·저장소 쓰기·해석 요청·인라인 색·듣개 수(다시 열기 세 번 뒤)·잡히지 않은 거부를 단언한다 — 시험마다 어긴 것 목록 전체를 메시지로 낸다.
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 마감 안 DOM 조용함(settle)·vi.waitFor 조건. 18·19번: 바꾼 전역·엿보기·
 *   localStorage·meta는 시험마다 finally와 파일 끝에서 되돌린다. 12·17번: src를 소스 글로 읽는다(app.ts·styles.css를 바꾸면 이 시험도).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog, dialogOpen } from '../../src/app/dialog';
import { icon } from '../../src/app/dom';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu, menuOpen } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { errorText, type ParseOptions } from '../../src/app/protocol';
import { RecentStore, type RecentBackend, type RecentEntry } from '../../src/app/recent';
import { readStoredTheme, resolveTheme, THEME_KEY, type Theme } from '../../src/app/theme';
import { fake2d, fakeGL } from './fakeview';

const ROOT = join(__dirname, '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
/** src/app 아래 .ts 전부(저장소 기준 경로, 이름 차례) */
function tsFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir))
    .sort()
    .flatMap((f) => (statSync(join(ROOT, dir, f)).isDirectory() ? tsFiles(`${dir}/${f}`) : f.endsWith('.ts') ? [`${dir}/${f}`] : []));
}
const SRC: [file: string, text: string][] = tsFiles('src/app').map((f) => [f, read(f)]);
/** 파일마다 맞는 줄 수(0은 뺌) */
const lines = (re: RegExp): Record<string, number> =>
  Object.fromEntries(SRC.map(([f, t]): [string, number] => [f, t.split('\n').filter((l) => re.test(l)).length]).filter(([, n]) => n > 0));
const APP = 'src/app/app.ts';
const appText = SRC.find(([f]) => f === APP)![1];

/** 고침 줄: G1(테마 메뉴 — 갈 테마를 열 때 정해 글과 누름이 같은 값), G2(다른 탭 비우기(key null)도 받아 저장 값을 다시 읽음) */
const FIXES: [id: string, line: string][] = [
  ['G1 열 때 갈 테마', "const to: Theme = this.theme === 'dark' ? 'light' : 'dark';"],
  ['G1 글은 갈 테마로', "{ label: to === 'light' ? '밝은 테마로 바꾸기' : '어두운 테마로 바꾸기', run: () => this.setTheme(to) },"],
  ['G2 다른 탭 비우기도 — 값은 localStorage에서', 'if (e.key === THEME_KEY || e.key === null) this.setTheme(readStoredTheme(safeLocalStorage()), false);'],
];

// ───────────────────────── 1부: 감사 표(소스 글) ─────────────────────────

describe('295차 감사 표(소스 글): 테마 색을 쥐는 자리', () => {
  it('2D 캔버스·인라인 색은 글자 모양 재기 하나(색 없음), 색 미디어 질의를 JS가 읽는 곳은 시스템 어두움 하나, 테마 듣개 둘(시스템·다른 탭), 고침 줄 G1·G2, applyTheme는 data-theme 뒤 뷰어', () => {
    const off: string[] = [];
    const want: [name: string, re: RegExp, n: Record<string, number>][] = [
      // T9: 글자 모양(알파)만 재는 화면 밖 캔버스 — 색은 코어가 입힌다
      ['2D 캔버스·인라인 색', /fillStyle|strokeStyle|style\.color|style\.background/, { 'src/app/glyphs.ts': 1 }],
      // T13: 강제 색·대비는 CSS(styles.css)만 — JS가 읽어 쥐는 자리 0. 시스템 어두움은 앱 생성자 한 번
      ['색 미디어 질의(JS)', /forced-colors|prefers-contrast|prefers-color-scheme/, { [APP]: 1 }],
      ['시스템 어두움 change 듣개', /this\.systemDark\?\.addEventListener\('change'/, { [APP]: 1 }],
      ['창 storage 듣개', /addEventListener\(\s*'storage'/, { [APP]: 1 }],
      // G1 뒤 메뉴 누름은 누를 때 테마를 읽지 않는다
      ['누를 때 테마 뒤집기', /setTheme\(this\.theme === 'dark'/, {}],
    ];
    for (const [name, re, w] of want) {
      const got = lines(re);
      if (JSON.stringify(got) !== JSON.stringify(w)) off.push(`${name}: ${JSON.stringify(got)} — 표 ${JSON.stringify(w)}`);
    }
    for (const [id, line] of FIXES) if (!appText.includes(line)) off.push(`${id}: app.ts에 「${line}」 없음`);
    // T5: 코어는 setTheme 때 CSS 변수(--v3d-axis-*)를 읽는다 — data-theme를 먼저 바꿔야 새 테마 축 색
    const dataAt = appText.indexOf('document.documentElement.dataset.theme = this.theme;');
    const viewerAt = appText.indexOf('this.viewer?.setTheme(this.theme);');
    if (!(dataAt > 0 && viewerAt > dataAt)) off.push(`applyTheme 차례: data-theme ${dataAt} · 뷰어 ${viewerAt}`);
    // T13: 강제 색 묶음 — 켬(aria-pressed .on)은 Highlight 채움, 메뉴 항목 초점은 Highlight 바깥선(55차)
    const css = read('src/app/styles.css');
    const fc = css.slice(css.indexOf('@media (forced-colors: active) {'), css.indexOf('/* 좁은 화면 시트의 손잡이 막대'));
    for (const s of ['.btn.on:not(:disabled),', 'background: Highlight;', '.menu-item:focus-visible,', 'outline: 2px solid Highlight;', '.tree-row.sel,'])
      if (!fc.includes(s)) off.push(`styles.css 강제 색 묶음에 「${s}」 없음`);
    expect(off).toEqual([]);
  });
});

// ───────────────────────── 2부: 실제 앱 ─────────────────────────

const LIMIT_MS = 5_000;
const DARK_Q = '(prefers-color-scheme: dark)';

/** 이 기기의 최근 문서 저장(메모리 — jsdom에는 IndexedDB가 없다) */
const disk = new Map<string, { e: RecentEntry; d: Blob }>();
const mem: RecentBackend = {
  entries: async () => [...disk.values()].map((x) => ({ ...x.e })),
  put: async (e, d) => void disk.set(e.id, { e: { ...e }, d }),
  touch: async (e) => {
    const x = disk.get(e.id);
    if (x) x.e = { ...e };
  },
  data: async (id) => disk.get(id)?.d ?? null,
  remove: async (ids) => {
    for (const id of ids) disk.delete(id);
  },
  clear: async () => disk.clear(),
};

/** 해석 워커 대신(화면 쪽 — twotabs285 꼴: 같은 해석 함수). 해석 요청 수를 센다 */
class FakeWorker {
  static parses = 0;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  postMessage(m: { id: number; type: string; name?: string; bytes?: ArrayBuffer; options?: ParseOptions }): void {
    if (m.type === 'parse') FakeWorker.parses++;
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

/** 가짜 matchMedia: 시스템 어두움 목록만 값이 바뀌고 change를 보낼 수 있다. 목록마다 살아 있는 change 듣개를 센다 */
type Change = (e: { matches: boolean; media: string }) => void;
const mqls: { media: string; on: Set<unknown> }[] = [];
let sysDark = false;
function fakeMatchMedia(q: string): unknown {
  const m = { media: q, on: new Set<unknown>() };
  mqls.push(m);
  const dark = q === DARK_Q;
  return {
    get matches() {
      return dark && sysDark;
    },
    media: q,
    onchange: null,
    addEventListener: (t: string, fn: unknown) => void (t === 'change' && m.on.add(fn)),
    removeEventListener: (t: string, fn: unknown) => void (t === 'change' && m.on.delete(fn)),
    addListener: (fn: unknown) => void m.on.add(fn),
    removeListener: (fn: unknown) => void m.on.delete(fn),
    dispatchEvent: () => true,
  };
}
/** 운영 체제 테마 바꿈(해 질 녘 자동 어두움): 시스템 어두움 목록의 change 듣개를 부른다 */
function system(dark: boolean): void {
  sysDark = dark;
  for (const m of mqls) if (m.media === DARK_Q) for (const fn of [...m.on]) (fn as Change)({ matches: dark, media: DARK_Q });
}
/** 살아 있는 matchMedia change 듣개 합과 시스템 어두움 목록의 듣개 수 */
const mediaListeners = (): { all: number; dark: number; lists: number } => ({
  all: mqls.reduce((a, m) => a + m.on.size, 0),
  dark: mqls.filter((m) => m.media === DARK_Q).reduce((a, m) => a + m.on.size, 0),
  lists: mqls.length,
});

/** 저장소 원래 함수(엿보기와 상관없이 다른 탭 흉내가 쓴다) */
const raw = { set: Storage.prototype.setItem, rm: Storage.prototype.removeItem, clear: Storage.prototype.clear };
/** 다른 탭이 쓴 것처럼: 저장소를 바꾸고(key null이면 비우기) 이 창에 storage 사건을 보낸다(브라우저는 쓴 탭이 아닌 다른 탭에만 보낸다) */
function otherTab(key: string | null, value: string | null, area: Storage = localStorage): void {
  const oldValue = key === null ? null : area.getItem(key);
  if (key === null) raw.clear.call(area);
  else if (value === null) raw.rm.call(area, key);
  else raw.set.call(area, key, value);
  window.dispatchEvent(new StorageEvent('storage', { key, oldValue, newValue: value, storageArea: area, url: location.href }));
}

/** 앱 안쪽(시험에서만 읽는다) */
interface Inner {
  recent: RecentStore;
  theme: Theme;
  storedTheme: Theme | null;
  themeBtn: HTMLButtonElement;
  hostEl: HTMLElement;
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;

describe('295차 실제 앱: 테마가 열린 채 바뀌어도 화면·뷰어·메뉴가 지금 테마와 같고, 무거운 일·듣개 쌓임이 없으며, 새로 고친 뒤와 같은 테마를 따른다', () => {
  let root: HTMLElement;
  let app: StepApp;
  let inner: Inner;
  let unlocalize: (() => void) | null = null;
  let meta: HTMLMetaElement;
  /** 이 파일 앞의 localStorage(파일 끝에 그대로 되돌린다 — 18번) */
  const before = new Map<string, string>();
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
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(twotabs285과 같은 목록)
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
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)!;
      before.set(k, localStorage.getItem(k)!);
    }
    raw.clear.call(localStorage);
    g.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
    // 시스템 테마는 밝음에서 시작(앱이 고른 값이 없으면 밝은 테마)
    sysDark = false;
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
    // 주소 막대 색(index.html의 meta theme-color — applyTheme가 바꾼다)
    meta = document.createElement('meta');
    meta.name = 'theme-color';
    document.head.append(meta);
    // main.ts와 같은 차례: 앱 → 번역층 → start
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    inner = app as unknown as Inner;
    inner.recent = new RecentStore(mem);
    unlocalize = await installLocalization(root);
    await app.start();
    await vi.waitFor(() => {
      if (!root.querySelector('.toasts')) throw new Error('알림 칸 없음');
    }, { timeout: LIMIT_MS, interval: 10 });
  });

  afterAll(() => {
    closeMenu();
    closeDialog();
    unlocalize?.();
    root.remove();
    meta.remove();
    process.off('unhandledRejection', onRejection);
    process.off('uncaughtException', onException);
    window.removeEventListener('error', onWindowError);
    vi.restoreAllMocks();
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
    mqls.length = 0;
    sysDark = false;
    FakeWorker.parses = 0;
    disk.clear();
    delete document.documentElement.dataset.theme;
    raw.clear.call(localStorage);
    for (const [k, v] of before) raw.set.call(localStorage, k, v);
  });

  const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  /** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, listeners252와 같음) */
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

  /** 코어 뷰어가 받은 테마(코어 안 필드 — 앱이 넘긴 값만 본다) */
  const viewerTheme = (): unknown => (app.viewerRef as unknown as { themeOpt?: unknown } | null)?.themeOpt;
  /** 새로 고친 뒤 테마(저장 값 ?? 시스템 — 285차 기준, NC 283차 「이 탭 테마 = 저장 값 ?? 이 탭에서 고른 것 ?? 시스템」에서 저장이 되는 경우) */
  const fresh = (): Theme => resolveTheme(readStoredTheme(localStorage), sysDark);
  /** 지금 테마가 want인지 — 화면(data-theme)·앱·뷰어·주소 막대 색·테마 단추 아이콘, 새로 고친 뒤 값과 같은지 */
  function look(what: string, want: Theme, bad: string[]): void {
    const got = {
      화면: document.documentElement.dataset.theme,
      앱: inner.theme,
      새로고친뒤: fresh(),
      ...(app.viewerRef ? { 뷰어: viewerTheme() } : {}),
      주소막대: meta.getAttribute('content'),
      아이콘: inner.themeBtn.querySelector('svg')?.outerHTML === icon(want === 'dark' ? 'sun' : 'moon').outerHTML,
    };
    const w = {
      화면: want,
      앱: want,
      새로고친뒤: want,
      ...(app.viewerRef ? { 뷰어: want } : {}),
      주소막대: want === 'dark' ? '#232830' : '#ffffff',
      아이콘: true,
    };
    if (JSON.stringify(got) !== JSON.stringify(w)) bad.push(`${what}: ${JSON.stringify(got)} — 바람 ${JSON.stringify(w)}`);
  }
  /** 이 탭이 저장소에 쓴 수(setItem·removeItem·clear)를 세며 일을 한다 */
  function counting<T>(run: () => T): { out: T; writes: number } {
    const set = vi.spyOn(Storage.prototype, 'setItem');
    const rm = vi.spyOn(Storage.prototype, 'removeItem');
    const cl = vi.spyOn(Storage.prototype, 'clear');
    try {
      const out = run();
      return { out, writes: set.mock.calls.length + rm.mock.calls.length + cl.mock.calls.length };
    } finally {
      set.mockRestore();
      rm.mockRestore();
      cl.mockRestore();
    }
  }
  /** 앱 설정 메뉴를 열고 첫 항목(테마 바꾸기)과 그 글 */
  function openThemeMenu(): { item: HTMLButtonElement | null; label: string } {
    inner.themeBtn.click();
    const item = document.querySelector<HTMLButtonElement>('.menu .menu-item');
    return { item, label: item?.querySelector('.menu-label')?.textContent ?? '' };
  }

  it('(가)(라)(마) 뷰어 전·문서를 연 채 시스템 바뀜·다른 탭 고름·지움: 화면·뷰어·주소 막대·아이콘이 지금 테마, 바뀜 하나에 뷰어 setTheme 하나·저장소 쓰기 0·해석 0, 고른 값은 시스템이 덮지 않음', async () => {
    const bad: string[] = [];
    look('처음(시스템 밝음·고름 없음)', 'light', bad);
    // 뷰어 전: 시스템이 어두워진 뒤 문서를 열면 뷰어는 그때 테마로 만든다
    const pre = counting(() => system(true));
    if (pre.writes) bad.push(`뷰어 전 시스템 바뀜: 저장소 쓰기 ${pre.writes}`);
    look('뷰어 전 시스템 어두움', 'dark', bad);
    if (!(await app.openSample())) bad.push('예제를 열지 못함(시험 차림)');
    await settle();
    const v = app.viewerRef;
    if (!v) throw new Error(`뷰어 없음(시험 차림) — ${bad.join(' / ')}`);
    look('뷰어를 나중에 만든 뒤', 'dark', bad);
    const tris = app.snapshot().triangles;
    const st = vi.spyOn(v, 'setTheme');
    const parses = FakeWorker.parses;
    try {
      const step = (what: string, act: () => void, want: Theme, calls: number): void => {
        const n0 = st.mock.calls.length;
        const { writes } = counting(act);
        const n = st.mock.calls.length - n0;
        look(what, want, bad);
        if (n !== calls) bad.push(`${what}: 뷰어 setTheme ${n}번 — 바람 ${calls}(바뀜 하나에 다시 그리기 하나)`);
        if (writes) bad.push(`${what}: 저장소 쓰기 ${writes}번 — 바람 0(따라가기만)`);
      };
      step('문서 연 채 시스템 밝음', () => system(false), 'light', 1);
      step('문서 연 채 시스템 어두움', () => system(true), 'dark', 1);
      step('다른 탭 밝음 고름', () => otherTab(THEME_KEY, 'light'), 'light', 1);
      // 고른 값이 있으면 시스템 바뀜이 덮지 않는다(새로 고친 뒤와 같음 — 저장 값)
      step('고른 뒤 시스템 밝음', () => system(false), 'light', 0);
      step('고른 뒤 시스템 어두움', () => system(true), 'light', 0);
      step('다른 탭 지움(시스템 따름 — 어두움)', () => otherTab(THEME_KEY, null), 'dark', 1);
      step('다른 탭 깨진 값(시스템 따름)', () => otherTab(THEME_KEY, 'sepia'), 'dark', 1);
      step('깨진 값 뒤 시스템 밝음', () => system(false), 'light', 1);
      otherTab(THEME_KEY, null);
    } finally {
      st.mockRestore();
    }
    if (FakeWorker.parses !== parses) bad.push(`테마 바뀜 동안 해석 요청 ${FakeWorker.parses - parses}번 — 바람 0`);
    if (!app.hasDoc || app.snapshot().triangles !== tris) bad.push(`테마 바뀜 뒤 문서: 열림 ${app.hasDoc}·삼각형 ${app.snapshot().triangles} — 바람 그대로 ${tris}`);
    expect(bad).toEqual([]);
  });

  it('(나) 고침 G1 — 앱 설정 메뉴를 연 채 시스템·다른 탭이 테마를 바꿔도 메뉴는 열린 채이고, 「밝은/어두운 테마로 바꾸기」를 누르면 글이 말한 테마가 된다', async () => {
    const bad: string[] = [];
    // 시스템 따름(고름 없음)·시스템 어두움
    raw.rm.call(localStorage, THEME_KEY);
    app.setTheme(null);
    system(true);
    look('차림', 'dark', bad);
    // ① 어두울 때 열고(「밝은 테마로 바꾸기」) 시스템이 밝아진 뒤 누름 → 밝음
    let m = openThemeMenu();
    if (m.label !== '밝은 테마로 바꾸기') bad.push(`① 열 때 글 「${m.label}」 — 바람 「밝은 테마로 바꾸기」`);
    system(false);
    if (!menuOpen() || !document.querySelector('.menu')?.contains(document.activeElement)) bad.push('① 시스템 바뀜에 메뉴가 닫히거나 초점이 메뉴 밖');
    if (inner.themeBtn.getAttribute('aria-expanded') !== 'true') bad.push(`① 펼침 ${inner.themeBtn.getAttribute('aria-expanded')}`);
    m.item?.click();
    look('① 「밝은 테마로 바꾸기」 누름', 'light', bad);
    if (localStorage.getItem(THEME_KEY) !== 'light') bad.push(`① 저장 ${localStorage.getItem(THEME_KEY)} — 바람 light(이 탭이 고름)`);
    // ② 밝을 때 열고(「어두운 테마로 바꾸기」) 다른 탭이 어둡게 고른 뒤 누름 → 어두움
    m = openThemeMenu();
    if (m.label !== '어두운 테마로 바꾸기') bad.push(`② 열 때 글 「${m.label}」 — 바람 「어두운 테마로 바꾸기」`);
    otherTab(THEME_KEY, 'dark');
    if (!menuOpen()) bad.push('② 다른 탭 바뀜에 메뉴가 닫힘');
    m.item?.click();
    look('② 「어두운 테마로 바꾸기」 누름', 'dark', bad);
    // ③ 보통(연 채 바뀜 없음): 어두울 때 열고 누르면 밝음, 다시 열고 누르면 어두움 — 쓰기는 누를 때마다 하나
    for (const [n, label, want] of [['③', '밝은 테마로 바꾸기', 'light'], ['④', '어두운 테마로 바꾸기', 'dark']] as const) {
      m = openThemeMenu();
      if (m.label !== label) bad.push(`${n} 열 때 글 「${m.label}」 — 바람 「${label}」`);
      const { writes } = counting(() => m.item?.click());
      look(`${n} 누름`, want, bad);
      if (writes !== 1) bad.push(`${n} 누름 쓰기 ${writes}번 — 바람 1`);
    }
    if (menuOpen()) bad.push('누른 뒤 메뉴가 열려 있음');
    closeMenu();
    expect(bad).toEqual([]);
  });

  it('(나) 대화 상자(표시 설정·그림 저장)·알림이 열린 채 테마가 바뀌어도 닫히지 않고 초점 그대로, 인라인 색 0(CSS 변수로 그림)', async () => {
    const bad: string[] = [];
    if (!app.viewerRef || !app.hasDoc) throw new Error('문서 없음(시험 차림)');
    /** 인라인 style에 색을 박은 앱 칸(코어 감싸개 안은 셈 밖) */
    const colored = (): string[] =>
      [...document.querySelectorAll<HTMLElement>('[style]')]
        .filter((e) => !inner.hostEl.contains(e))
        .filter((e) => /(?:^|;)\s*(?:color|background(?:-color)?|border(?:-[a-z]+)?-color|outline-color|fill|stroke)\s*:/i.test(e.getAttribute('style') ?? ''))
        .map((e) => `${e.tagName.toLowerCase()}.${e.className}: ${e.getAttribute('style')}`);
    const flips: [string, () => void][] = [
      ['시스템 밝음', () => system(false)],
      ['다른 탭 어두움', () => otherTab(THEME_KEY, 'dark')],
      ['다른 탭 지움', () => otherTab(THEME_KEY, null)],
      ['시스템 어두움', () => system(true)],
    ];
    const drop = app.toast('295차 시험 알림', 'info', 60_000);
    try {
      for (const [name, open] of [
        ['표시 설정', () => app.showDisplaySettings()],
        ['그림 저장', () => app.showImageDialog()],
      ] as const) {
        open();
        await settle();
        const dlg = document.querySelector<HTMLElement>('dialog.dlg');
        if (!dialogOpen() || !dlg) {
          bad.push(`${name}: 대화 상자가 열리지 않음(시험 차림)`);
          continue;
        }
        const had = document.activeElement;
        for (const [what, flip] of flips) {
          flip();
          if (!dialogOpen() || !dlg.isConnected) bad.push(`${name} 연 채 ${what}: 대화 상자가 닫힘`);
          if (document.activeElement !== had) bad.push(`${name} 연 채 ${what}: 초점이 옮겨짐`);
        }
        closeDialog();
        await settle();
      }
      const toasts = [...root.querySelectorAll('.toasts > *')].filter((t) => t.textContent?.includes('295차 시험 알림'));
      if (toasts.length !== 1) bad.push(`알림: 테마 바뀜 뒤 ${toasts.length}개 — 바람 1(닫히거나 거듭되지 않음)`);
      const c = colored();
      if (c.length) bad.push(`인라인 색 ${c.length}곳: ${c.join(' / ')}`);
    } finally {
      drop();
    }
    expect(bad).toEqual([]);
  });

  it('(마) 고침 G2 — 다른 탭이 저장소를 비우면(key null) 새로 고친 뒤처럼 시스템을 따르고 그 뒤 시스템 바뀜도 따른다 · 세션 저장소 비우기는 테마 그대로 · 되돌려 쓰지 않음', () => {
    const bad: string[] = [];
    system(false);
    app.setTheme('dark');
    look('이 탭이 어둡게 고름(시스템 밝음)', 'dark', bad);
    const steps: [string, () => void, Theme][] = [
      ['다른 탭 비우기(localStorage.clear)', () => otherTab(null, null), 'light'],
      ['비운 뒤 시스템 어두움', () => system(true), 'dark'],
      ['비운 뒤 시스템 밝음', () => system(false), 'light'],
    ];
    for (const [what, act, want] of steps) {
      const { writes } = counting(act);
      look(what, want, bad);
      if (writes) bad.push(`${what}: 저장소 쓰기 ${writes}번 — 바람 0`);
    }
    if (inner.storedTheme !== null) bad.push(`비운 뒤 이 탭이 쥔 고름 ${inner.storedTheme} — 바람 null`);
    // 같은 탭의 다른 문서(같은 출처 iframe)가 세션 저장소를 비운 사건은 localStorage 값을 바꾸지 않는다 — 테마 그대로
    app.setTheme('dark');
    const { writes } = counting(() => otherTab(null, null, sessionStorage));
    look('세션 저장소 비우기 사건', 'dark', bad);
    if (writes) bad.push(`세션 저장소 비우기: 저장소 쓰기 ${writes}번`);
    raw.rm.call(localStorage, THEME_KEY);
    app.setTheme(null);
    expect(bad).toEqual([]);
  });

  it('(라) 문서를 세 번 다시 열어도 테마 듣개(시스템 어두움 change·창 storage)·matchMedia 목록이 늘지 않고, 바뀜 하나에 뷰어 setTheme 하나', async () => {
    const bad: string[] = [];
    const v = app.viewerRef;
    const m0 = mediaListeners();
    const add = vi.spyOn(window, 'addEventListener');
    try {
      for (let i = 1; i <= 3; i++) {
        if (!(await app.openSample())) bad.push(`다시 열기 ${i}: 열지 못함`);
        await settle();
      }
      const storageAdds = add.mock.calls.filter(([t]) => String(t) === 'storage').length;
      if (storageAdds) bad.push(`다시 열기 셋 동안 창 storage 듣개 ${storageAdds}개 더함`);
    } finally {
      add.mockRestore();
    }
    const m1 = mediaListeners();
    if (JSON.stringify(m1) !== JSON.stringify(m0)) bad.push(`matchMedia 듣개·목록: ${JSON.stringify(m0)} → ${JSON.stringify(m1)}(다시 열기 셋)`);
    if (m1.dark !== 1) bad.push(`시스템 어두움 change 듣개 ${m1.dark} — 바람 1(앱 평생 하나)`);
    if (app.viewerRef !== v || !v) bad.push('다시 열기에 뷰어가 바뀜(시험 차림)');
    else {
      const st = vi.spyOn(v, 'setTheme');
      try {
        system(!sysDark);
        if (st.mock.calls.length !== 1) bad.push(`다시 열기 셋 뒤 시스템 바뀜: 뷰어 setTheme ${st.mock.calls.length}번 — 바람 1`);
        look('다시 열기 셋 뒤 시스템 바뀜', sysDark ? 'dark' : 'light', bad);
      } finally {
        st.mockRestore();
      }
    }
    expect(bad).toEqual([]);
  });

  it('잡히지 않은 약속 거부·예외가 없다', async () => {
    await settle();
    expect(uncaught).toEqual([]);
  });
});
