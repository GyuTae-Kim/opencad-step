// @vitest-environment jsdom
/**
 * 297차(재발 막기): 그래픽 문맥(WebGL) 잃음·되찾음 견딤 — 휴대폰이 앱을 뒤로 보냈다 돌아올 때, 노트북이 잠자기에서 깨어날 때, GPU 드라이버가 다시 시작될 때,
 * 탭을 많이 열어 브라우저가 오래된 WebGL 문맥을 거둘 때 3D 보기의 문맥이 사라진다(webglcontextlost). 코어가 잃음·되찾음을 알리고(onContextLost·onContextRestore)
 * 되찾으면 장면·덧그림·단면을 스스로 다시 올린다(코어 몫 — 앱이 부르는지·넘기는지만 본다). 리드가 적어 둔 기준:
 * (가) 잃은 동안 사용자가 하는 일(그림 저장·큰 그림·인쇄·고르기·측정·단면·카메라·숨김·테마·새 파일 열기·다른 탭에서 돌아옴)이 멈추거나·잡히지 않은 거절·
 *     영어 오류 글·빈 그림을 내면 어김, (나) 되찾은 뒤 상태가 잃은 동안의 마지막 상태와 다르거나 옛 장면(잃은 동안 연 새 파일이 아닌 앞 파일)이 다시 올라오면 어김,
 * (다) 잃음·되찾음 알림이 한 번씩이 아니면 — 빠르게 되풀이될 때 쌓이거나 남으면 어김, (라) 잃고 되찾을 때마다 무거운 일(해석·저장소 쓰기)·듣개·시계가 쌓이면 어김,
 * (마) 열린 메뉴·대화 상자·초점을 안내가 바꾸거나 같은 글이 두 곳에서 읽히면 어김.
 * - 1부 소스 글: 잃음·되찾음 듣개 자리(gpucontext.ts 둘 — 앱 안 webglcontext 사건 듣개 0, 부르는 곳 ensureViewer 하나), 고침 줄(F1 안내 하나·F2 알림 시계 지우기),
 *   앱이 GPU에 닿는 길 셋(toBlob·renderImage·snapshotSize)과 그 거절 처리, 되찾을 때 다시 넘길 것 0(놓기 선택·무늬 없음).
 * - 2부 실제 앱(StepApp — jsdom, main.ts 차례: 앱 → 번역층 → start, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker — theme295 꼴): 코어 캔버스에 webglcontextlost·
 *   webglcontextrestored 사건을 보내 코어가 앱의 onContextLost·onContextRestore 콜백을 부르게 하고(코어 toBlob·renderImage는 잃은 동안 거절 — 코어 0.114.0),
 *   알림 칸 글·알림 영역 글·바쁨 표시·뷰어에 넘긴 값(set 계열 부름)·저장소 쓰기·해석 요청·24시간 시계·탭 숨김 듣개·잡히지 않은 거절을 단언한다 —
 *   시험마다 어긴 것 목록 전체를 메시지로 낸다.
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 마감 안 DOM 조용함(settle). 18·19번: 바꾼 전역·엿보기·localStorage·
 *   문서 숨김은 시험마다 finally와 파일 끝에서 되돌린다. 12·17번: src를 소스 글로 읽는다(gpucontext.ts·dom.ts·app.ts·imagedlg.ts를 바꾸면 이 시험도).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog, dialogOpen } from '../../src/app/dialog';
import { CONTEXT_LOST_MESSAGE, CONTEXT_RESTORED_MESSAGE } from '../../src/app/gpucontext';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu, menuOpen } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { errorText, type ParseOptions } from '../../src/app/protocol';
import { RecentStore, type RecentBackend, type RecentEntry } from '../../src/app/recent';
import { fake2d, fakeGL } from './fakeview';

const ROOT = join(__dirname, '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
/** dir 아래 .ts 전부(저장소 기준 경로, 이름 차례) */
function tsFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir))
    .sort()
    .flatMap((f) => (statSync(join(ROOT, dir, f)).isDirectory() ? tsFiles(`${dir}/${f}`) : f.endsWith('.ts') ? [`${dir}/${f}`] : []));
}
const SRC: [file: string, text: string][] = tsFiles('src').map((f) => [f, read(f)]);
/** 파일마다 맞는 줄 수(0은 뺌) */
const lines = (re: RegExp): Record<string, number> =>
  Object.fromEntries(SRC.map(([f, t]): [string, number] => [f, t.split('\n').filter((l) => re.test(l)).length]).filter(([, n]) => n > 0));
const GPU = 'src/app/gpucontext.ts';
const DOM = 'src/app/dom.ts';
const APP = 'src/app/app.ts';
const SHOT = 'src/app/imagedlg.ts';
const text = (f: string): string => SRC.find(([g]) => g === f)![1];

/** 고침 줄: F1(지금 안내 하나 — 되찾음 알림도 쥐어 다음 안내 전에 닫음, 잃음 안내 뒤에만 되찾음 알림), F2(알림이 빠질 때 그 알림 시계도 지움) */
const FIXES: [id: string, file: string, line: string][] = [
  ['F1 되찾음 알림도 쥔다(다음 잃음이 닫음)', GPU, "close = toast(CONTEXT_RESTORED_MESSAGE, 'info', 3500);"],
  ['F1 잃음 안내를 띄운 뒤에만 되찾음 알림', GPU, 'if (!lost) return;'],
  ['F2 알림이 빠질 때 시계도 지움', DOM, "offVisible.set(t, () => (clearTimeout(timer), document.removeEventListener('visibilitychange', arm)));"],
];

// ───────────────────────── 1부: 감사 표(소스 글) ─────────────────────────

describe('297차 감사 표(소스 글): 문맥 잃음·되찾음 듣개와 GPU에 닿는 길', () => {
  it('듣개는 gpucontext.ts 둘(앱 안 webglcontext 사건 듣개 0, 부르는 곳 ensureViewer 하나), GPU 길 셋은 거절을 잡고, 되찾을 때 다시 넘길 것 0, 고침 줄 F1·F2', () => {
    const off: string[] = [];
    const want: [name: string, re: RegExp, n: Record<string, number>][] = [
      ['잃음·되찾음 듣기', /onContextLost\(|onContextRestore\(/, { [GPU]: 2 }],
      ['캔버스 문맥 사건을 앱이 직접 들음', /webglcontext(?:lost|restored)/, {}],
      ['잃음 안내 달기(뷰어를 만들 때 한 번)', /watchGraphicsContext\(/, { [APP]: 1, [GPU]: 1 }],
      // C4·C5 그림 저장(toBlob)·크기(snapshotSize), C6 인쇄 그림(renderImage) — 그 밖에 GPU에 닿는 앱 부름 0
      ['GPU에 닿는 앱 부름', /\.(?:toBlob|renderImage|snapshotSize)\(/, { [APP]: 3, [SHOT]: 2 }],
      // 앱은 놓기 선택(release)·무늬를 쓰지 않는다 — 되찾을 때 다시 줄 배열·그림이 없다
      ['다시 줄 것(놓기·무늬)', /release:|restoreMeshArrays|restoreTexture|setTexture\(/, {}],
    ];
    for (const [name, re, w] of want) {
      const got = lines(re);
      if (JSON.stringify(got) !== JSON.stringify(w)) off.push(`${name}: ${JSON.stringify(got)} — 표 ${JSON.stringify(w)}`);
    }
    // 그림 저장 두 길은 거절을 잡아 알기 쉬운 글(코어 글 「3D 보기 문맥이 없어 그림을 만들 수 없습니다」를 틀에 끼움)로, 인쇄 그림은 던지면 그림 없이
    const app = text(APP);
    const n = app.split("this.toast(imageSaveFailed(e), 'error');").length - 1;
    if (n !== 2) off.push(`그림 저장 실패 알림 ${n}곳 — 바람 2(savePng·saveImage)`);
    if (!/try \{\s*const px = v\.renderImage\(\);[\s\S]*?\} catch \{\s*return null;\s*\}/.test(text(SHOT))) off.push('printShot: renderImage를 잡지 않음');
    // 되찾을 때 앱이 뷰어에 다시 넘기는 것 0 — gpucontext.ts는 알림만
    if (/v\.set[A-Z]/.test(text(GPU))) off.push('gpucontext.ts가 뷰어 set 계열을 부름(코어가 쥔 상태를 덮음)');
    for (const [id, file, line] of FIXES) if (!text(file).includes(line)) off.push(`${id}: ${file}에 「${line}」 없음`);
    expect(off).toEqual([]);
  });
});

// ───────────────────────── 2부: 실제 앱 ─────────────────────────

const LIMIT_MS = 5_000;
const DAY = 24 * 60 * 60 * 1000;
const SAVE_FAILED = '그림을 저장하지 못했습니다: 3D 보기 문맥이 없어 그림을 만들 수 없습니다';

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

/** 해석 워커 대신(화면 쪽 — theme295 꼴: 같은 해석 함수). 해석 요청 수를 센다 */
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

/** 앱 안쪽(시험에서만 읽는다) */
interface Inner {
  recent: RecentStore;
  themeBtn: HTMLButtonElement;
  upload: number | null;
  sayEl: HTMLElement;
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;

describe('297차 실제 앱: 문맥을 잃은 동안 일이 멈춤·거절 없이 되고, 되찾은 뒤 상태가 그대로이며, 안내는 늘 하나이고 시계·듣개가 쌓이지 않는다', () => {
  let root: HTMLElement;
  let app: StepApp;
  let inner: Inner;
  let unlocalize: (() => void) | null = null;
  /** 이 파일 앞의 localStorage(파일 끝에 그대로 되돌린다 — 18번) */
  const before = new Map<string, string>();
  const raw = { set: Storage.prototype.setItem, clear: Storage.prototype.clear };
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
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(theme295와 같은 목록)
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
    g.Worker = FakeWorker;
    // 화면 질의는 바뀌지 않는 꼴(넓은 화면·밝음·움직임 줄이기 없음 — 코어도 움직임 선호를 묻는다)
    g.matchMedia = (q: string): unknown => ({
      matches: false,
      media: q,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => true,
    });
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
    inner.recent = new RecentStore(mem);
    unlocalize = await installLocalization(root);
    await app.start();
    await vi.waitFor(
      () => {
        if (!root.querySelector('.toasts')) throw new Error('알림 칸 없음');
      },
      { timeout: LIMIT_MS, interval: 10 },
    );
  });

  afterAll(() => {
    closeMenu();
    closeDialog();
    unlocalize?.();
    root.remove();
    process.off('unhandledRejection', onRejection);
    process.off('uncaughtException', onException);
    window.removeEventListener('error', onWindowError);
    vi.restoreAllMocks();
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
    FakeWorker.parses = 0;
    disk.clear();
    Reflect.deleteProperty(document, 'hidden');
    Reflect.deleteProperty(document, 'visibilityState');
    delete document.documentElement.dataset.theme;
    raw.clear.call(localStorage);
    for (const [k, v] of before) raw.set.call(localStorage, k, v);
  });

  const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  /** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, theme295와 같음) */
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

  /** 351차(시험 격리): 앞 시험이 연 문서에 기대지 않게 — 문서가 없으면(이 시험 하나만 돌리거나 차례를 섞으면) 예제를 연다(차례대로면 앞 시험의 문서 그대로) */
  async function ensureDoc(): Promise<void> {
    if (app.viewer && app.hasDoc) return;
    if (!(await app.openSample())) throw new Error('예제를 열지 못함(시험 차림)');
    await settle();
  }

  const box = (): Element => root.querySelector('.toasts')!;
  /** 알림 칸의 알림(종류:글) */
  const shown = (): string[] =>
    [...box().children].map((t) => `${t.classList.contains('error') ? 'error' : t.classList.contains('warn') ? 'warn' : 'info'}:${t.querySelector('span')?.textContent ?? ''}`);
  /** 그 가운데 문맥 안내(잃음·되찾음) */
  const ctx = (): string[] => shown().filter((s) => s.endsWith(CONTEXT_LOST_MESSAGE) || s.endsWith(CONTEXT_RESTORED_MESSAGE));
  const LOST = `warn:${CONTEXT_LOST_MESSAGE}`;
  const BACK = `info:${CONTEXT_RESTORED_MESSAGE}`;
  /** 코어 캔버스에 브라우저가 보내는 사건(코어가 앱 콜백을 부른다) */
  const lose = (): boolean => app.viewer!.canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
  const regain = (): boolean => app.viewer!.canvas.dispatchEvent(new Event('webglcontextrestored'));
  /** 바쁨 표시: 여는 중·화면에 올리는 중·aria-busy */
  const busy = (): string[] => [
    ...(app.snapshot().loading ? ['여는 중'] : []),
    ...(inner.upload !== null ? [`올리는 중 ${inner.upload}`] : []),
    ...[...root.querySelectorAll('[aria-busy="true"]')].map((e) => `aria-busy ${e.className}`),
  ];
  /** 저장소 쓰기·해석 요청·뷰어 set 계열 부름을 세며 일을 한다 */
  function watching(run: () => void): { writes: number; parses: number; sets: string[] } {
    const v = app.viewer!;
    const proto = Object.getPrototypeOf(v) as object;
    const names = Object.getOwnPropertyNames(proto).filter((k) => /^set[A-Z]/.test(k) && typeof Object.getOwnPropertyDescriptor(proto, k)?.value === 'function');
    const spies = names.map((k) => [k, vi.spyOn(v as unknown as Record<string, () => unknown>, k)] as const);
    const set = vi.spyOn(Storage.prototype, 'setItem');
    const rm = vi.spyOn(Storage.prototype, 'removeItem');
    const cl = vi.spyOn(Storage.prototype, 'clear');
    const parses = FakeWorker.parses;
    try {
      run();
      return {
        writes: set.mock.calls.length + rm.mock.calls.length + cl.mock.calls.length,
        parses: FakeWorker.parses - parses,
        sets: spies.flatMap(([k, s]) => (s.mock.calls.length ? [`${k}×${s.mock.calls.length}`] : [])),
      };
    } finally {
      for (const [, s] of spies) s.mockRestore();
      set.mockRestore();
      rm.mockRestore();
      cl.mockRestore();
    }
  }
  /** 문서 숨김·보임(다른 탭·앱으로 갔다 돌아옴) */
  function hide(on: boolean): void {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => on });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (on ? 'hidden' : 'visible') });
    document.dispatchEvent(new Event('visibilitychange'));
  }
  /** 되찾기 앞뒤로 견줄 상태: 앱 상태·카메라·뷰어가 받은 테마·숨긴 부품·코어가 다시 올릴 장면이 지금 문서의 것인지 */
  function state(hidden: string): string {
    const v = app.viewer!;
    const core = v as unknown as { themeOpt?: unknown; sceneRef?: unknown };
    return JSON.stringify({
      app: app.snapshot(),
      camera: v.getCamera(),
      theme: core.themeOpt,
      measure: v.measureMode,
      hidden: app.isVisible(hidden),
      scene: core.sceneRef === app.doc?.scene,
    });
  }

  it('(가)(나)(라) 잃은 동안 그림 저장·큰 그림·대화 상자·인쇄·다른 탭에서 돌아옴·새 파일 열기·고르기·단면·측정·카메라·숨김·테마가 멈춤·거절·영어 글 없이 되고, 되찾은 뒤 상태는 잃은 동안 마지막 그대로(새 파일 장면) — 잃음·되찾음 때 앱이 뷰어에 다시 넘기는 것·저장소 쓰기·해석 0', async () => {
    const bad: string[] = [];
    if (!(await app.openSample())) throw new Error('예제를 열지 못함(시험 차림)');
    await settle();
    const first = app.doc!;
    app.selectKey('0');
    await settle();
    const sayBefore = inner.sayEl.textContent;

    // 잃음: 안내 하나(알림 칸 한 마디 — 알림 영역 안), 알림 영역(sayEl)은 그대로
    const l = watching(lose);
    if (l.writes || l.parses || l.sets.length) bad.push(`잃음: 저장소 쓰기 ${l.writes}·해석 ${l.parses}·뷰어 set [${l.sets.join(', ')}] — 바람 0`);
    if (JSON.stringify(ctx()) !== JSON.stringify([LOST])) bad.push(`잃음 안내: ${JSON.stringify(ctx())} — 바람 [잃음 하나]`);
    // 492차: 화면 읽기에서 뺀 인쇄용 줄(gpucontext.ts .gl-print-note — aria-hidden, 화면 CSS 숨김)은 읽히지 않으므로 셈 밖(resolve492가 그 줄을 따로 셈)
    const holders = [...root.querySelectorAll('*')].filter((e) => e.children.length === 0 && e.textContent === CONTEXT_LOST_MESSAGE && !e.closest('[aria-hidden="true"]'));
    if (holders.length !== 1 || !holders[0]!.closest('[aria-live]')) bad.push(`잃음 글 마디 ${holders.length}개(알림 영역 안 ${holders.filter((e) => e.closest('[aria-live]')).length}) — 바람 1(같은 글이 두 곳에서 읽히지 않게)`);
    if (inner.sayEl.textContent !== sayBefore) bad.push(`잃음: 알림 영역(sayEl) 「${inner.sayEl.textContent}」 — 바람 그대로`);

    /** 잃은 동안 일 하나: 끝나는지(마감), 바쁨 표시 0, 잃음 안내가 남는지, 새 오류 알림(바라는 글·영어 0) */
    const act = async (what: string, run: () => unknown, wantError?: string): Promise<void> => {
      const was = shown();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const done = await Promise.race([
        Promise.resolve(run()).then(
          () => 'ok',
          (e: unknown) => `거절 ${errorText(e)}`,
        ),
        new Promise<string>((r) => (timer = setTimeout(() => r('멈춤'), LIMIT_MS))),
      ]);
      clearTimeout(timer);
      await settle();
      if (done !== 'ok') bad.push(`${what}: ${done}`);
      const b = busy();
      if (b.length) bad.push(`${what}: 바쁨 표시가 남음 [${b.join(', ')}]`);
      if (!ctx().includes(LOST)) bad.push(`${what}: 잃음 안내가 사라짐 ${JSON.stringify(ctx())}`);
      const errors = shown().filter((s) => s.startsWith('error:') && !was.includes(s));
      const fresh = shown().filter((s) => s.startsWith('error:')).length - was.filter((s) => s.startsWith('error:')).length;
      if (wantError) {
        if (fresh !== 1 || !shown().includes(`error:${wantError}`)) bad.push(`${what}: 오류 알림 ${fresh}개 ${JSON.stringify(errors)} — 바람 「${wantError}」 하나`);
      } else if (fresh > 0) bad.push(`${what}: 바라지 않은 오류 알림 ${JSON.stringify(errors)}`);
      for (const s of shown()) if (s.startsWith('error:') && /[A-Za-z]{2,}/.test(s.slice(6))) bad.push(`${what}: 영어 오류 글 「${s}」`);
    };

    await act('그림 저장(PNG)', () => app.savePng(), SAVE_FAILED);
    await act('큰 그림 저장(2배·투명)', () => app.saveImage({ scale: 2, transparent: true, overlays: true }), SAVE_FAILED);
    await act('그림 저장 대화 상자', () => {
      app.showImageDialog();
      const open = dialogOpen() && !!document.querySelector('dialog.dlg');
      closeDialog();
      if (!open) bad.push('그림 저장 대화 상자: 잃은 동안 열리지 않음');
    });
    await act('인쇄(Ctrl+P)', () => {
      window.dispatchEvent(new Event('beforeprint'));
      const shot = root.querySelector('.print-shot');
      window.dispatchEvent(new Event('afterprint'));
      // 그리지 못한 캔버스를 그림으로 떠 두지 않는다(빈 그림) — 인쇄는 그대로
      if (shot) bad.push('인쇄: 잃은 동안 인쇄 그림을 만듦(빈 그림)');
      if (root.querySelector('.print-shot')) bad.push('인쇄 뒤 인쇄 그림이 남음');
    });
    await act('다른 탭에 갔다 돌아옴', () => {
      hide(true);
      hide(false);
    });
    // 잃은 동안 새 파일(예제)을 연다 — 되찾으면 코어가 이 새 장면을 다시 올려야 한다(앞 파일 장면이 아니라)
    await act('잃은 동안 새 파일 열기', async () => {
      if (!(await app.openSample())) bad.push('잃은 동안 새 파일 열기: 열지 못함');
    });
    if (app.doc === first) bad.push('잃은 동안 새 파일 열기: 문서가 그대로(시험 차림)');
    const meshId = app.doc!.scene.meshes[0]!.id;
    await act('부품 고르기', () => {
      app.selectKey('0');
      if (app.snapshot().selKey !== '0') bad.push(`부품 고르기: 고름 ${app.snapshot().selKey} — 바람 0`);
    });
    await act('단면 켜고 끌기', () => {
      app.setSectionAxis('y');
      app.setSectionPosition(0.4);
    });
    await act('측정 켜기', () => app.toggleMeasure(true));
    await act('표준 뷰(정면)·전체 보기', () => {
      app.setView('front');
      app.fit();
    });
    await act('부품 숨김', () => app.setItemsVisible([meshId], false));
    await act('어두운 테마로', () => app.setTheme('dark'));

    // 되찾음: 잃음 안내를 닫고 되찾음 알림 하나, 상태는 잃은 동안 마지막 그대로(앱이 다시 넘기는 것 0 — 코어가 쥔 상태), 장면은 새 파일 것
    const s0 = state(meshId);
    const r = watching(regain);
    await settle();
    const s1 = state(meshId);
    if (r.writes || r.parses || r.sets.length) bad.push(`되찾음: 저장소 쓰기 ${r.writes}·해석 ${r.parses}·뷰어 set [${r.sets.join(', ')}] — 바람 0`);
    if (JSON.stringify(ctx()) !== JSON.stringify([BACK])) bad.push(`되찾음 안내: ${JSON.stringify(ctx())} — 바람 [되찾음 하나]`);
    if (s1 !== s0) bad.push(`되찾은 뒤 상태가 바뀜: ${s0} → ${s1}`);
    // 잃은 동안 바꾼 것이 뷰어·앱에 들어가 있다(고름은 측정을 켜며 풀린다 — 측정 길 그대로, 위 「부품 고르기」에서 봄)
    const want = JSON.parse(s0) as { theme: unknown; measure: boolean; hidden: boolean; scene: boolean; app: { section: { axis: string } | null } };
    if (!(want.theme === 'dark' && want.measure && !want.hidden && want.scene && want.app.section?.axis === 'y'))
      bad.push(`잃은 동안 바꾼 것이 뷰어·앱에 들어가지 않음(테마 ${String(want.theme)}·측정 ${want.measure}·숨김 ${!want.hidden}·새 장면 ${want.scene}·단면 ${want.app.section?.axis})`);
    const b = busy();
    if (b.length) bad.push(`되찾은 뒤 바쁨 표시 [${b.join(', ')}]`);
    // 뒷정리(다음 시험 차림): 측정 끄기·숨김 풀기·테마 되돌리기
    app.toggleMeasure(false);
    app.setItemsVisible([meshId], true);
    app.setTheme(null);
    await settle();
    expect(bad).toEqual([]);
  });

  it('(다)(라) 잃고 되찾기를 빠르게 세 번 되풀이해도 안내는 하나(마지막 되찾음)이고, 잃음 안내의 24시간 시계·탭 숨김 듣개가 남지 않으며, 다시 잃으면 앞 되찾음 알림은 닫히고, 잃음 없이 되찾음만 오면 띄우지 않는다', async () => {
    const bad: string[] = [];
    await ensureDoc();
    if (!app.viewer || !app.hasDoc) throw new Error('문서 없음(시험 차림)');
    // 앞 시험이 남긴 알림(그림 저장 오류 9초 등)을 ✕로 닫고, 사용자가 읽던 알림 하나를 둔다 — 되풀이가 알림 칸 한도(셋)로 그것을 밀어내지 않는지
    for (const x of [...box().querySelectorAll<HTMLButtonElement>('.toast > button[aria-label]')]) x.click();
    const keep = app.toast('297차 시험 — 읽던 알림', 'info', 60_000);
    const n0 = box().children.length;
    const st = vi.spyOn(globalThis, 'setTimeout');
    const ct = vi.spyOn(globalThis, 'clearTimeout');
    const add = vi.spyOn(document, 'addEventListener');
    const rem = vi.spyOn(document, 'removeEventListener');
    let w: { writes: number; parses: number; sets: string[] } = { writes: 0, parses: 0, sets: [] };
    try {
      w = watching(() => {
        for (let i = 0; i < 3; i++) {
          lose();
          regain();
        }
      });
      const days = st.mock.calls.flatMap((c, i) => (c[1] === DAY ? [st.mock.results[i]!.value as unknown] : []));
      const cleared = new Set(ct.mock.calls.map((c) => c[0] as unknown));
      const left = days.filter((id) => !cleared.has(id)).length;
      if (days.length !== 3 || left) bad.push(`잃음 안내 24시간 시계: 만듦 ${days.length}·남음 ${left} — 바람 3·0(되찾아 닫은 안내의 시계가 남지 않게)`);
      // 시간으로 닫는 알림마다 탭 숨김 듣개 하나 — 되풀이 동안 건 듣개 가운데 아직 걸린 것은 늘어난 알림 수와 같다(닫힌 알림의 듣개가 남지 않음).
      // 부른 차례대로 걸고 뗀다(이미 ✕로 닫힌 앞 알림을 앱이 다시 닫으면 떼기가 한 번 더 불리지만 걸린 것이 없어 하는 일 없음 — 수로 빼지 않는다)
      const ev = [
        ...add.mock.calls.map((c, i) => [add.mock.invocationCallOrder[i]!, 1, c[0], c[1]] as const),
        ...rem.mock.calls.map((c, i) => [rem.mock.invocationCallOrder[i]!, -1, c[0], c[1]] as const),
      ].sort((a, b) => a[0] - b[0]);
      const live = new Set<unknown>();
      for (const [, d, type, fn] of ev) if (type === 'visibilitychange') void (d > 0 ? live.add(fn) : live.delete(fn));
      if (live.size !== box().children.length - n0) bad.push(`되풀이 동안 건 탭 숨김 듣개 ${live.size}개가 남음 — 늘어난 알림 ${box().children.length - n0}`);
    } finally {
      st.mockRestore();
      ct.mockRestore();
      add.mockRestore();
      rem.mockRestore();
    }
    if (w.writes || w.parses || w.sets.length) bad.push(`세 번 되풀이: 저장소 쓰기 ${w.writes}·해석 ${w.parses}·뷰어 set [${w.sets.join(', ')}] — 바람 0`);
    if (JSON.stringify(ctx()) !== JSON.stringify([BACK])) bad.push(`세 번 되풀이 뒤 안내 ${JSON.stringify(ctx())} — 바람 [되찾음 하나](쌓이지 않게)`);
    if (!shown().includes('info:297차 시험 — 읽던 알림')) bad.push(`세 번 되풀이가 읽던 알림을 알림 칸 한도로 밀어냄 ${JSON.stringify(shown())}`);
    keep();
    // 되찾음 알림이 떠 있는 채 다시 잃으면 그 알림은 닫히고 잃음 안내 하나(옛 「다시 그렸습니다」가 잃은 동안 남지 않게)
    lose();
    if (JSON.stringify(ctx()) !== JSON.stringify([LOST])) bad.push(`되찾음 알림이 떠 있는 채 다시 잃음: ${JSON.stringify(ctx())} — 바람 [잃음 하나]`);
    regain();
    // 잃음 없이 되찾음만(두 번째 되찾음) — 띄우지 않는다
    regain();
    if (JSON.stringify(ctx()) !== JSON.stringify([BACK])) bad.push(`잃음 없이 되찾음: ${JSON.stringify(ctx())} — 바람 [되찾음 하나 그대로]`);
    expect(bad).toEqual([]);
  });

  it('(마) 앱 설정 메뉴·표시 설정 대화 상자가 열린 채 잃고 되찾아도 닫히지 않고 초점이 그대로, 잃음 안내 안에 초점이 있던 채 되찾으면 초점은 문서로 빠지지 않는다', async () => {
    const bad: string[] = [];
    await ensureDoc();
    if (!app.viewer || !app.hasDoc) throw new Error('문서 없음(시험 차림)');
    // 메뉴
    inner.themeBtn.click();
    if (!menuOpen()) bad.push('메뉴가 열리지 않음(시험 차림)');
    const inMenu = document.activeElement;
    for (const [what, ev] of [['잃음', lose], ['되찾음', regain]] as const) {
      ev();
      if (!menuOpen()) bad.push(`메뉴 연 채 ${what}: 메뉴가 닫힘`);
      if (document.activeElement !== inMenu) bad.push(`메뉴 연 채 ${what}: 초점이 옮겨짐(${document.activeElement?.className})`);
    }
    closeMenu();
    await settle();
    // 대화 상자
    app.showDisplaySettings();
    await settle();
    const dlg = document.querySelector('dialog.dlg');
    if (!dialogOpen() || !dlg) bad.push('표시 설정이 열리지 않음(시험 차림)');
    const inDialog = document.activeElement;
    for (const [what, ev] of [['잃음', lose], ['되찾음', regain]] as const) {
      ev();
      if (!dialogOpen() || !dlg?.isConnected) bad.push(`대화 상자 연 채 ${what}: 닫힘`);
      if (document.activeElement !== inDialog) bad.push(`대화 상자 연 채 ${what}: 초점이 옮겨짐(${document.activeElement?.className})`);
    }
    closeDialog();
    await settle();
    // 잃음 안내의 닫기 버튼에 초점이 있던 채 되찾음 — 안내가 닫혀도 초점이 문서(body)로 빠지지 않는다(166차 꼴)
    app.viewer.canvas.focus();
    lose();
    const t = [...box().children].find((c) => c.textContent?.includes(CONTEXT_LOST_MESSAGE));
    const x = t?.querySelector<HTMLButtonElement>('button[aria-label]');
    x?.focus();
    if (!x || document.activeElement !== x) bad.push('잃음 안내 닫기 버튼에 초점을 두지 못함(시험 차림)');
    regain();
    if (t?.isConnected) bad.push('되찾았는데 잃음 안내가 남음');
    if (document.activeElement === document.body || !document.activeElement?.isConnected) bad.push(`되찾아 안내가 닫힌 뒤 초점이 문서로 빠짐(${document.activeElement?.tagName})`);
    await settle();
    expect(bad).toEqual([]);
  });

  it('잡히지 않은 약속 거부·예외가 없다', async () => {
    await settle();
    expect(uncaught).toEqual([]);
  });
});
