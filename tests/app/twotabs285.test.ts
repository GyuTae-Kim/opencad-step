// @vitest-environment jsdom
/**
 * 285차(재발 막기): 같은 앱을 두 탭(또는 홈 화면 앱 창 + 브라우저 탭)에 열어 두고 쓰기 견딤 — 사용자는 한 탭에서 테마·표시 설정을 바꾸고 다른 탭에서 문서를 열고
 * 닫는다(리드가 적어 둔 기준). (가) 한 탭이 설정을 바꾼 뒤 다른 탭이 제 설정 하나를 바꾸면 앞 탭이 바꾼 다른 설정이 옛 값으로 되돌아가면 어김(메모리 사본 통째 쓰기 —
 * 바꾼 열쇠만 쓰거나 쓰기 직전 다시 읽으면 통과), (나) 다른 탭이 바꾼 설정을 이 탭이 다음 다시 읽기 전까지 옛 값으로 그리는 것은 둠이 기본 — 화면 전체에 걸린
 * 테마는 storage 사건으로 따라간다(285차 고침 G1 — 시스템 테마를 따라가는 꼴과 같은 한 곳), (다) 최근 문서: 한 탭이 지운·더한 문서를 다른 탭이 옛 목록으로 덮거나
 * 지워진 문서를 열 때 깨지면 어김(266차 고침·274차 되살림·283차 보임 다시 읽기와 겹침), (라) 모든 IndexedDB 열기 길에 판 올림·막힘 처리. 셈 밖: 서비스 워커 새 판
 * (site-kit)·코어 안.
 * - 1부 소스 글: 저장 자리 셈(저장소 이름 줄·쓰기 줄·묶음 쓰기·storage 듣개·IndexedDB 열기 길)과 고침 줄(266차 둘·285차 G1).
 * - 2부 실제 앱(StepApp — jsdom, main.ts 차례: 앱 → 번역층 → start, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker — hiddentab283 꼴): jsdom localStorage를 다른 탭이
 *   쓴 것처럼 직접 바꾸고 StorageEvent('storage', { key, oldValue, newValue, storageArea })를 창에 보낸다(브라우저는 쓴 탭이 아닌 다른 탭에만 보낸다).
 *   최근 문서는 두 탭이 같은 메모리 저장을 RecentStore 둘로 함께 쓴다(266·274·283차 꼴 — 일은 마이크로태스크로만). 시험마다 어긴 것 목록 전체를 메시지로 낸다.
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 마이크로태스크만 비우는 고리(13번 예외)·vi.waitFor(조건·상한).
 *   18·19번: localStorage(처음 값)·Storage 쓰기 엿보기·문서 숨김 속성·matchMedia 등 바꾼 것은 시험마다 finally와 파일 끝에서 되돌린다. 12번: src를 소스 글로 읽는다.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { DISPLAY_KEY, writeDisplaySettings, type DisplaySettings } from '../../src/app/display';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { errorText, type ParseOptions } from '../../src/app/protocol';
import { recentId, RecentStore, type RecentBackend, type RecentEntry } from '../../src/app/recent';
import { sampleStepText } from '../../src/app/sample';
import { THEME_KEY } from '../../src/app/theme';
import { fake2d, fakeGL } from './fakeview';

const ROOT = join(__dirname, '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
/** src 아래 .ts 전부(저장소 기준 경로, 이름 차례) */
function tsFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir))
    .sort()
    .flatMap((f) => (statSync(join(ROOT, dir, f)).isDirectory() ? tsFiles(`${dir}/${f}`) : f.endsWith('.ts') ? [`${dir}/${f}`] : []));
}
const SW = 'tools/sw-source.mjs';
/** src 아래 .ts 전부 + 서비스 워커 본문(IndexedDB를 여는 또 한 길) */
const SRC: [file: string, text: string][] = [...tsFiles('src'), SW].map((f) => [f, read(f)]);
const textOf = (file: string): string => SRC.find(([f]) => f === file)![1];
/** 파일마다 맞는 줄 수(0은 뺌) */
const lines = (re: RegExp): Record<string, number> =>
  Object.fromEntries(SRC.map(([f, t]): [string, number] => [f, t.split('\n').filter((l) => re.test(l)).length]).filter(([, n]) => n > 0));

const APP = 'src/app/app.ts';
const DISPLAY = 'src/app/display.ts';
const KEYS = 'src/app/keys.ts';
const RECENT = 'src/app/recent.ts';
const RESIZE = 'src/app/resize.ts';
const THEME = 'src/app/theme.ts';

/** 고침 줄: 266차 둘(표시 설정 바꾼 칸만·늦게 열린 연결 닫기)과 285차 G1(다른 탭이 고른 테마 따라가기 — 되돌려 쓰지 않음) */
const FIXES: [id: string, file: string, line: string][] = [
  // 497차: 다시 읽기는 읽기 한 곳 readStored(아는 칸 + 모르는 칸 — keepfields497)
  ['266 표시 설정 — 쓰기 직전 다시 읽어 바꾼 칸만 합침', DISPLAY, 'const { known, rest } = readStored(store);\n    const m = { ...known, ...s };'],
  ['266 표시 설정 — 앱은 바꾼 칸(next)만 넘김', APP, 'writeDisplaySettings(safeLocalStorage(), next);'],
  ['266 막힌 뒤 늦게 열린 연결은 곧 닫음', RECENT, 'req.onsuccess = () => (blocked ? req.result.close() : resolve(req.result));'],
  ['285 G1 창 storage 듣개(앱 한 번 — 생성자 bindWindow)', APP, "window.addEventListener('storage', (e) => {"],
  // 295차 G2: 다른 탭의 저장소 비우기(key null)도 받고 값은 localStorage에서 다시 읽는다(세션 저장소 비우기 사건은 저장 값 그대로 — 아래 (나) 단언 그대로, theme295)
  ['285 G1 테마 열쇠만(295 G2 — 비우기도) — 다른 탭 값을 읽어 따르고 쓰지 않음', APP, 'if (e.key === THEME_KEY || e.key === null) this.setTheme(readStoredTheme(safeLocalStorage()), false);'],
  ['285 G1 setTheme 쓰기는 이 탭이 고를 때만', APP, 'if (save) writeStoredTheme(safeLocalStorage(), t);'],
];

// ───────────────────────── 1부: 감사 표(소스 글) ─────────────────────────

describe('285차 감사 표(소스 글): 두 탭이 함께 쓰는 저장 자리', () => {
  it('저장소 이름 줄·쓰기 줄(열쇠 하나씩 — 묶음은 표시 설정 하나)·storage 듣개(앱 하나 — 테마)·IndexedDB 열기 길 둘(최근 문서·서비스 워커 공유 받기)의 막힘·닫기·거래, 고침 줄', () => {
    const off: string[] = [];
    const want: [name: string, re: RegExp, n: Record<string, number>][] = [
      ['저장소 이름 줄(localStorage·sessionStorage·indexedDB·openDB)', /localStorage|sessionStorage|indexedDB|openDB/, { [DISPLAY]: 1, 'src/app/madekeep.ts': 1, [RECENT]: 2, [THEME]: 3, [SW]: 1 }],
      // (가) 쓰기는 열쇠 하나씩: 테마·한 글자 키·패널 폭/높이(값 하나), 표시 설정(묶음 — 쓰기 직전 다시 읽어 합침 266차)
      ['setItem(', /\.setItem\(/, { 'src/app/coatask.ts': 1, [DISPLAY]: 1, 'src/app/drainask.ts': 1, 'src/app/foldask.ts': 1, 'src/app/hoseask.ts': 1, 'src/app/inspectstore.ts': 2, [KEYS]: 1, 'src/app/liftask.ts': 1, 'src/app/linkask.ts': 1, 'src/app/madeask.ts': 1, 'src/app/oringkeep.ts': 1, 'src/app/packask.ts': 1, 'src/app/pinchask.ts': 1, 'src/app/pullask.ts': 1, [RESIZE]: 1, 'src/app/stackkeep.ts': 1, [THEME]: 1, 'src/app/torchask.ts': 1, 'src/app/weldkeep.ts': 1, 'src/app/wrenchask.ts': 1, 'src/app/wrenchkinds.ts': 1 }],
      // 598차: 검사표는 부품마다 열쇠 하나(다른 부품의 것을 덮지 않는다). 같은 부품을 두 탭에서 고치면 나중에 적은 것
      ['removeItem(', /\.removeItem\(/, { 'src/app/inspectstore.ts': 1, 'src/app/oringkeep.ts': 1, [RESIZE]: 1, 'src/app/stackkeep.ts': 1, [THEME]: 1 }],
      ['묶음(JSON)으로 쓰는 열쇠', /setItem\(.*JSON\.stringify\(/, { 'src/app/coatask.ts': 1, [DISPLAY]: 1, 'src/app/drainask.ts': 1, 'src/app/foldask.ts': 1, 'src/app/hoseask.ts': 1, 'src/app/inspectstore.ts': 1, 'src/app/liftask.ts': 1, 'src/app/linkask.ts': 1, 'src/app/madeask.ts': 1, 'src/app/oringkeep.ts': 1, 'src/app/packask.ts': 1, 'src/app/pinchask.ts': 1, 'src/app/pullask.ts': 1, 'src/app/stackkeep.ts': 1, 'src/app/torchask.ts': 1, 'src/app/weldkeep.ts': 1, 'src/app/wrenchask.ts': 1, 'src/app/wrenchkinds.ts': 1 }],
      // (나) 다른 탭을 따라가는 듣개: 테마 하나(285 G1). 그 밖(표시 설정·한 글자 키·패널 크기·최근 문서)은 다시 열 때·274 되살림·283 보임에 다시 읽음
      ["storage 듣개", /addEventListener\(\s*'storage'/, { [APP]: 1 }],
      ['BroadcastChannel·onversionchange', /BroadcastChannel|onversionchange/, {}],
      // (라) IndexedDB 열기 길: 앱 최근 문서·서비스 워커 공유 받기(같은 판 2)
      ['IndexedDB 열기', /\.open\(RECENT_DB, 2\)/, { [RECENT]: 1, [SW]: 1 }],
      // 617차: 전에 만든 부품의 요약(제 저장소 하나 — 열지 못하면 남기지 않고, 거래가 끝나거나 못 하면 닫는다)
      ['onblocked', /onblocked/, { 'src/app/madekeep.ts': 1, [RECENT]: 1 }],
      ['db.close()', /db\.close\(\)/, { 'src/app/madekeep.ts': 2, [RECENT]: 1, [SW]: 2 }],
      // (다) 최근 문서는 쓰기 전 저장소를 다시 읽고(메모리 목록을 쓰지 않음) 쓰기는 거래로
      ['다시 읽기 cleanEntries(await this.backend.entries())', /cleanEntries\(await this\.backend\.entries\(\)\)/, { [RECENT]: 5 }],
      ["쓰기 거래 run(…, 'readwrite'", /run\((?:both|\[RECENT_STORE\]), 'readwrite'/, { [RECENT]: 4 }],
    ];
    for (const [name, re, w] of want) {
      const got = lines(re);
      if (JSON.stringify(got) !== JSON.stringify(w)) off.push(`${name}: ${JSON.stringify(got)} — 표 ${JSON.stringify(w)}`);
    }
    // (라) 앱 연결은 거래마다 닫는다(finally — 판 올림 versionchange를 그 거래 동안만 막음), 서비스 워커 연결도 거래 끝·오류·중단에 닫는다
    if (!textOf(RECENT).includes('    } finally {\n      db.close();\n    }')) off.push('recent.ts: 거래 뒤 finally db.close() 없음');
    if (!textOf(SW).includes('t.oncomplete = () => {\n        db.close();')) off.push('sw-source: 거래 끝 db.close() 없음');
    if (!textOf(SW).includes('t.onerror = t.onabort = () => {\n        db.close();')) off.push('sw-source: 오류·중단 db.close() 없음');
    for (const [id, file, line] of FIXES) if (!textOf(file).includes(line)) off.push(`${id}: ${file}에 「${line}」 없음`);
    expect(off).toEqual([]);
  });
});

// ───────────────────────── 2부: 실제 앱 ─────────────────────────

const SAMPLE = new TextEncoder().encode(sampleStepText());
const LIMIT_MS = 5_000;
const LETTERS = 'opencad-step-letter-keys';
const PANEL_W = 'opencad-step.panelWidth';

/** 이 기기의 최근 문서 저장(메모리 — 탭마다 RecentStore를 따로 세워 함께 쓴다: 266·274·283차 꼴, 일은 마이크로태스크로만) */
const disk = { list: new Map<string, RecentEntry>(), data: new Map<string, Blob>() };
const mem: RecentBackend = {
  entries: async () => [...disk.list.values()].map((e) => ({ ...e })),
  put: async (e, d) => {
    disk.list.set(e.id, { ...e });
    disk.data.set(e.id, d);
  },
  touch: async (e) => {
    if (disk.list.has(e.id)) disk.list.set(e.id, { ...e });
  },
  data: async (id) => disk.data.get(id) ?? null,
  remove: async (ids) => {
    for (const id of ids) {
      disk.list.delete(id);
      disk.data.delete(id);
    }
  },
  clear: async () => {
    disk.list.clear();
    disk.data.clear();
  },
};
/** 마이크로태스크만 비운다(메모리 저장·다시 그리기는 마이크로태스크로만 — ci-guard 13번 예외) */
async function drain(): Promise<void> {
  for (let i = 0; i < 100; i++) await Promise.resolve();
}

/** 해석 워커 대신(화면 쪽 — hiddentab283 꼴: 같은 해석 함수) */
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

/** 앱 안쪽(시험에서만 읽고 바꾼다) */
interface Inner {
  recent: RecentStore;
  theme: 'light' | 'dark';
  refreshRecent(): Promise<void>;
  setLetterKeys(on: boolean): void;
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;

/**
 * 다른 탭이 쓴 것처럼: 저장소를 직접 바꾸고(null이면 지움) 이 창에 storage 사건을 보낸다. 사건을 받는 동안 이 탭이 저장소에 쓴 수(setItem·removeItem)를 돌려준다
 * (따라가며 되돌려 쓰면 다른 탭으로 사건이 되돌아가 서로 덮는다 — 0이어야 함)
 */
function otherTab(key: string, value: string | null): number {
  const oldValue = localStorage.getItem(key);
  if (value === null) localStorage.removeItem(key);
  else localStorage.setItem(key, value);
  const set = vi.spyOn(Storage.prototype, 'setItem');
  const rm = vi.spyOn(Storage.prototype, 'removeItem');
  try {
    window.dispatchEvent(new StorageEvent('storage', { key, oldValue, newValue: value, storageArea: localStorage, url: location.href }));
    return set.mock.calls.length + rm.mock.calls.length;
  } finally {
    set.mockRestore();
    rm.mockRestore();
  }
}
const storedDisplay = (): unknown => JSON.parse(localStorage.getItem(DISPLAY_KEY) ?? 'null');

describe('285차 실제 앱: 같은 앱을 연 다른 탭이 설정·최근 문서를 바꿔도 이 탭이 옛 값으로 덮지 않고, 테마는 따라간다', () => {
  let root: HTMLElement;
  let app: StepApp;
  let inner: Inner;
  let unlocalize: (() => void) | null = null;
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
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(hiddentab283과 같은 목록)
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
    localStorage.clear();
    g.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
    // 시스템 테마는 밝음(앱이 고른 값이 없으면 밝은 테마)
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
    // main.ts와 같은 차례: 앱 → 번역층 → start. jsdom에는 IndexedDB가 없어 최근 문서는 메모리 저장으로(start가 처음 그리기 전에)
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

  afterAll(async () => {
    closeMenu();
    closeDialog();
    for (const b of root.querySelectorAll<HTMLButtonElement>('.toasts [aria-label="알림 닫기"]')) b.click();
    unlocalize?.();
    root.remove();
    process.off('unhandledRejection', onRejection);
    process.off('uncaughtException', onException);
    window.removeEventListener('error', onWindowError);
    vi.restoreAllMocks();
    Reflect.deleteProperty(document, 'hidden');
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
    await mem.clear();
    localStorage.clear();
    for (const [k, v] of before) localStorage.setItem(k, v);
  });

  // 351차(시험 격리): 시험마다 빈 저장소에서 — 앞 시험의 다른 탭 사건이 남긴 표시 설정에 뒤 시험이 기대지 않게(차례를 섞으면(seed 351) (나)가 남긴
  // 단위 in을 (가)의 「보통 — 이 탭 소수 자리」가 읽어 실패했다). 차례대로면 (가)는 beforeAll이 비운 그대로, (나)·(다)는 저장소의 앞 값을 읽지 않는다
  beforeEach(() => localStorage.clear());

  const theme = (): string | undefined => document.documentElement.dataset.theme;

  it('(가) 한 탭이 바꾼 설정을 다른 탭이 제 설정 하나를 바꿀 때 옛 값으로 되돌리지 않는다 — 표시 설정 묶음(단위·소수 자리·곡면 품질)·테마·한 글자 키·패널 폭, 두 차례 모두', () => {
    const bad: string[] = [];
    const want = (what: string, got: unknown, w: unknown): void => {
      if (JSON.stringify(got) !== JSON.stringify(w)) bad.push(`${what}: ${JSON.stringify(got)} — 바람 ${JSON.stringify(w)}`);
    };
    // 탭 하나 보통 경우: 이 탭이 소수 자리를 바꾸면 그 묶음이 남는다
    app.setDisplay({ decimals: 4 });
    want('보통 — 이 탭 소수 자리', storedDisplay(), { unit: 'file', decimals: 4, quality: 'normal' });
    // 다른 탭 B가 먼저: 단위 mm·곡면 품질 세밀(같은 앱의 쓰기 — 바꾼 칸만), 테마 어두움, 한 글자 키 끔, 패널 폭 360
    writeDisplaySettings(localStorage, { unit: 'mm' });
    otherTab(DISPLAY_KEY, localStorage.getItem(DISPLAY_KEY));
    writeDisplaySettings(localStorage, { quality: 'fine' });
    otherTab(DISPLAY_KEY, localStorage.getItem(DISPLAY_KEY));
    otherTab(THEME_KEY, 'dark');
    otherTab(LETTERS, 'view');
    otherTab(PANEL_W, '360');
    // 이 탭 A가 제 설정 하나(소수 자리 2) — 이 탭 메모리 묶음은 아직 {file, 4, normal}(다른 탭을 따라가지 않음 — 둠)
    app.setDisplay({ decimals: 2 });
    want('A 소수 자리 뒤 표시 설정', storedDisplay(), { unit: 'mm', decimals: 2, quality: 'fine' });
    want('A 소수 자리 뒤 테마·한 글자 키·패널 폭', [localStorage.getItem(THEME_KEY), localStorage.getItem(LETTERS), localStorage.getItem(PANEL_W)], ['dark', 'view', '360']);
    // 이 탭이 패널 폭(손잡이 ← 키)을 바꿔도 다른 열쇠 그대로
    const sep = root.querySelector<HTMLElement>('.panel-resizer')!;
    sep.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    const w = localStorage.getItem(PANEL_W);
    if (!w || w === '360') bad.push(`A 패널 폭: 저장 ${w} — 손잡이 키가 쓰지 않음(시험 차림)`);
    want('A 패널 폭 뒤 표시 설정·테마·한 글자 키', [storedDisplay(), localStorage.getItem(THEME_KEY), localStorage.getItem(LETTERS)], [{ unit: 'mm', decimals: 2, quality: 'fine' }, 'dark', 'view']);
    // 반대 차례: 이 탭이 한 글자 키를 다시 켜고(그 열쇠만) 다른 탭이 곡면 품질만 바꾸면 이 탭의 소수 자리·한 글자 키가 남는다
    inner.setLetterKeys(true);
    writeDisplaySettings(localStorage, { quality: 'finest' });
    otherTab(DISPLAY_KEY, localStorage.getItem(DISPLAY_KEY));
    want('B 곡면 품질 뒤 표시 설정', storedDisplay(), { unit: 'mm', decimals: 2, quality: 'finest' });
    want('B 곡면 품질 뒤 한 글자 키·패널 폭', [localStorage.getItem(LETTERS), localStorage.getItem(PANEL_W)], ['any', w]);
    // 이 탭 화면은 다른 탭의 표시 설정을 따라가지 않는다(둠 — 다시 열 때 합친 값): 이 탭이 고른 칸과 처음 값
    want('A 화면의 표시 설정(둠)', app.displaySettings, { unit: 'file', decimals: 2, quality: 'normal' } satisfies DisplaySettings);
    expect(bad).toEqual([]);
  });

  it('(나) 고침 G1 — 다른 탭이 고른 테마(어두움·밝음·지움·깨진 값)를 storage 사건으로 따라가고 되돌려 쓰지 않으며, 다른 열쇠·다른 저장소 사건에는 테마를 바꾸지 않는다', () => {
    const bad: string[] = [];
    const step = (what: string, key: string, value: string | null, want: 'light' | 'dark'): void => {
      const writes = otherTab(key, value);
      const label = inner.theme;
      if (theme() !== want || label !== want) bad.push(`${what}: 화면 ${theme()}·앱 ${label} — 바람 ${want}`);
      if (writes) bad.push(`${what}: 이 탭이 사건을 받는 동안 저장소에 ${writes}번 씀(되돌려 쓰기)`);
    };
    // 이 탭이 고른 밝은 테마에서 시작(이 탭의 쓰기는 그 열쇠 하나)
    app.setTheme('light');
    if (localStorage.getItem(THEME_KEY) !== 'light') bad.push(`이 탭 고름: 저장 ${localStorage.getItem(THEME_KEY)}`);
    step('다른 탭 어두움', THEME_KEY, 'dark', 'dark');
    step('다른 탭 밝음', THEME_KEY, 'light', 'light');
    step('다른 탭 어두움 다시', THEME_KEY, 'dark', 'dark');
    // 다른 열쇠(표시 설정·한 글자 키) 사건은 테마를 바꾸지 않는다
    step('다른 탭 표시 설정', DISPLAY_KEY, JSON.stringify({ unit: 'in', decimals: 1, quality: 'normal' }), 'dark');
    step('다른 탭 한 글자 키', LETTERS, 'view', 'dark');
    // 다른 탭이 고름을 지우면(시스템 따름) 시스템 테마(가짜 matchMedia — 밝음), 깨진 값도 시스템
    step('다른 탭 지움', THEME_KEY, null, 'light');
    step('다른 탭 어두움 셋째', THEME_KEY, 'dark', 'dark');
    step('다른 탭 깨진 값', THEME_KEY, 'purple', 'light');
    // 세션 저장소 사건(같은 열쇠가 없는 다른 저장소의 비우기 — key null)은 테마를 건드리지 않는다
    otherTab(THEME_KEY, 'dark');
    window.dispatchEvent(new StorageEvent('storage', { key: null, oldValue: null, newValue: null, storageArea: sessionStorage, url: location.href }));
    if (theme() !== 'dark') bad.push(`세션 저장소 비우기 사건: 화면 ${theme()} — 바람 dark`);
    // 따라간 뒤 이 탭의 테마 메뉴는 지금 테마에서 바꾼다(어두움 → 밝음) — 이 탭이 고르면 그 열쇠를 쓴다(셈이 비지 않는지: 같은 엿보기가 이 쓰기 하나를 센다)
    const set = vi.spyOn(Storage.prototype, 'setItem');
    try {
      app.setTheme(inner.theme === 'dark' ? 'light' : 'dark');
      if (set.mock.calls.length !== 1) bad.push(`이 탭이 고를 때 엿본 쓰기 ${set.mock.calls.length}번 — 바람 1(엿보기가 비면 위 「되돌려 쓰기」 셈도 빔)`);
    } finally {
      set.mockRestore();
    }
    if (theme() !== 'light' || localStorage.getItem(THEME_KEY) !== 'light') bad.push(`따라간 뒤 이 탭 바꿈: 화면 ${theme()}·저장 ${localStorage.getItem(THEME_KEY)}`);
    expect(bad).toEqual([]);
  });

  it('(다) 최근 문서 — 다른 탭이 지운 문서를 이 탭의 옛 목록에서 열면 「찾지 못해…」로 끝나고 다른 탭이 더한 기록은 남으며, 이 탭이 남겨도 다른 탭의 바뀜을 덮지 않는다 · 보임(283)·되살림(274)에 다시 읽음', async () => {
    const bad: string[] = [];
    const A = inner.recent;
    const B = new RecentStore(mem);
    const names = (): string[] => [...root.querySelectorAll('.recent-list .recent-name')].map((e) => e.textContent ?? '').sort();
    const stored = (): string[] => [...disk.list.values()].map((e) => e.name).sort();
    const blob = new Blob([SAMPLE]);
    // 이 탭 A가 a를 남기고 목록을 그림
    if (!(await A.add('a.stp', blob))) bad.push('A가 a를 남기지 못함(시험 차림)');
    await inner.refreshRecent();
    if (names().join() !== 'a.stp') bad.push(`A 첫 목록: ${names().join()}`);
    // 다른 탭 B가 a를 지우고 b를 남김 — A 화면은 아직 옛 목록(다시 읽기 전 — 둠)
    await B.remove(recentId('a.stp', blob.size));
    await B.add('b.stp', blob);
    const openA = [...root.querySelectorAll<HTMLButtonElement>('.recent-open')].find((b) => b.textContent?.includes('a.stp'));
    if (!openA) bad.push('A 옛 목록에 a 열기 버튼 없음(시험 차림)');
    openA?.click();
    await vi.waitFor(() => {
      if (![...root.querySelectorAll('.toasts > *')].some((t) => t.textContent?.includes('저장해 둔 파일을 찾지 못해 목록에서 지웠습니다.'))) throw new Error('찾지 못함 알림 없음');
    }, { timeout: LIMIT_MS, interval: 10 });
    await drain();
    if (names().join() !== 'b.stp') bad.push(`A가 지워진 a를 연 뒤 목록: ${names().join()} — 바람 b.stp`);
    if (stored().join() !== 'b.stp') bad.push(`A가 지워진 a를 연 뒤 저장: ${stored().join()} — 바람 b.stp(다른 탭이 남긴 b를 지우지 않음)`);
    if (app.hasDoc) bad.push('지워진 문서를 열다 문서가 열림');
    if (root.querySelector<HTMLElement>('.start')?.hidden) bad.push('시작 화면이 숨음(깨짐)');
    // A가 c를 남겨도 B가 남긴 b는 남고 지운 a는 되살아나지 않는다(쓰기 전 저장소를 다시 읽음 — 메모리 목록을 쓰지 않음)
    await A.add('c.stp', blob);
    await drain();
    if (stored().join() !== 'b.stp,c.stp') bad.push(`A가 c를 남긴 뒤 저장: ${stored().join()} — 바람 b.stp,c.stp`);
    // B가 c를 지우고 d를 남김 → A가 다시 보이면(283차 visibilitychange) 다시 읽음
    await B.remove([...disk.list.values()].filter((e) => e.name === 'c.stp').map((e) => e.id)[0]!);
    await B.add('d.stp', blob);
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
    try {
      document.dispatchEvent(new Event('visibilitychange'));
      await drain();
    } finally {
      Reflect.deleteProperty(document, 'hidden');
    }
    if (names().join() !== 'b.stp,d.stp') bad.push(`A가 다시 보인 뒤 목록: ${names().join()} — 바람 b.stp,d.stp`);
    // B가 모두 지움 → 되살린 탭(274차 pageshow persisted)이 다시 읽어 카드를 숨김
    await B.clear();
    const e = new Event('pageshow');
    Object.defineProperty(e, 'persisted', { value: true });
    window.dispatchEvent(e);
    await drain();
    if (names().length || !root.querySelector<HTMLElement>('section.recent')?.hidden) bad.push(`B가 모두 지운 뒤 되살린 A: 목록 ${names().join()}·카드 숨김 ${root.querySelector<HTMLElement>('section.recent')?.hidden}`);
    expect(bad).toEqual([]);
  });

  it('잡히지 않은 약속 거부·예외가 없다', async () => {
    await drain();
    expect(uncaught).toEqual([]);
  });
});
