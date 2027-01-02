// @vitest-environment jsdom
/**
 * 332차(WCAG 2.2.6 시간 초과 — AAA라 어김이 아닌 판단 거리, NC 321차와 같은 주제 — 재발 막기): 인지·기억 장애·느리게 일하는 사용자는 「며칠 뒤 다시 와도
 * 최근 문서가 있겠지」라고 믿는다 — 브라우저 정책(비공개 창 닫기·Safari 7일 지움·저장 공간 압박)과 앱 시간 제한(지운 뒤 되돌리기 10초)이 자료를 모르게 없애는지.
 * - 자료 자리 표(STORES — README 개발 332차 표): IndexedDB 저장소 둘(opencad-step 판 2 — 목록 recent·바이트 recent-data, 분해 손질은 목록 항목 안),
 *   localStorage 다섯, Cache Storage 하나(앱 파일 — 판이 바뀌면 옛 판을 지움, 사용자 자료 아님). 소스 글로 열쇠 이름·한도를 고정하고, 저장소 API를 쓰는 src 파일
 *   목록을 고정한다(새 자리가 생기면 표도). site-kit(방문 통계 동의 열쇠 둘)·서비스 워커 공유 받기(같은 IndexedDB)는 자리만.
 * - persist()·persisted() 부름 0 — 소스 글과 실제 앱(가짜 navigator.storage 부름 수). Firefox는 persist()에 권한 물음 창을 띄워(끼어듦 2.2.4) 저절로 부르지 않는다
 *   (결정 거리: 「최근 문서 기억」 칸에서만).
 * - 고친 것(새 원문 1 — 사전 넷): 최근 문서는 브라우저가 사이트 자료를 지우면(비공개 창 닫기·Safari 7일·저장 공간 압박) 말없이 사라지고 카드는 비면 숨어 까닭도
 *   남지 않았다(카드 안내는 「이 브라우저에만 남음」뿐) → 카드 안내 아래 문단 하나로 미리 알린다.
 * - 판단 거리(지금 꼴 고정): 되돌리기 알림 10초에 남은 시간 글이 없다 — 올림·초점이 그 안이면·탭이 숨으면 멈추고 돌아오면 처음 시간을 다시 센다(지킴).
 *   503차: 되살리는 다른 길이 없는 알림이라 WCAG 2.2.1(A)에 걸려 10초 → 24시간(20 Hour Exception — remain503) — 남은 시간 글은 그대로 없음.
 *   기억한 설정(표시·테마·한 글자 키·패널 폭)이 지워지면 기본값 — 그 메뉴 칸에 보인다. 개수 8·한 파일 60MB 한도는 화면 글 없이 README만.
 * - 실제 앱(StepApp — jsdom, main.ts 차례: 앱 → 번역층 → start, undo314 꼴): 최근 문서는 메모리 저장(RecentBackend — 일은 마이크로태스크로만).
 * - (B) CI(NC 321차 꼴): 시험 조각(ci.yml test)이 작업 시간 제한(timeout)·취소로 끊기면 결론이 cancelled라 작업 요약에 러너 CPU 줄뿐이었다 — 맨 끝 단계
 *   (if: cancelled()·continue-on-error·1분 끊기)가 이 실행 시도의 작업 목록을 한 번 받아 걸린 초·제한·끊긴 단계를 요약 한 줄. 제한은 작업 끊기 되풀이(LIMIT_MIN — 견줌),
 *   권한은 그 작업에만 actions 읽기 더함. 단계 셸을 가짜 gh·date로 갈래마다 본다 — ci-guard 26번: 요약은 이 시험이 만든 임시 폴더 안 파일(파일 끝에 지움).
 * ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 마감 시각 안 조건. 18·19번: 가짜(Worker·캔버스·관찰자·matchMedia·Blob arrayBuffer·
 * navigator.storage)·가짜 시계는 시험마다 finally와 파일 끝에서 되돌리고 앱 시계는 setupFiles(tests/file-end-timers.ts)가 비운다.
 * 12·17번: app.ts·recent.ts·display.ts·keys.ts·resize.ts·theme.ts·tools/sw-source.mjs·.github/workflows/ci.yml·사전 넷을 소스 글로 읽는다.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { DISPLAY_KEY } from '../../src/app/display';
import { installLocalization } from '../../src/app/i18n';
import { closeMenu } from '../../src/app/menu';
import { errorText } from '../../src/app/protocol';
import { RECENT_DATA_STORE, RECENT_DB, RECENT_MAX, RECENT_MAX_SIZE, RECENT_STORE, recentId, RecentStore, type RecentBackend, type RecentEntry } from '../../src/app/recent';
import { THEME_KEY } from '../../src/app/theme';
import { fake2d, fakeGL } from './fakeview';

const ROOT = join(__dirname, '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
const LIMIT_MS = 5_000;
const HANGUL = /[가-힣]/;
/** 카드 안내(있던 것)와 332차 새 원문(카드 안내 아래 문단) */
const NOTE = '파일은 이 기기의 이 브라우저에만 남고 서버로 보내지 않습니다.';
const WIPE = '브라우저가 사이트 자료를 지우면 사라집니다(비공개 창을 닫을 때, Safari에서 7일 동안 열지 않을 때, 저장 공간이 모자랄 때).';
const UNDO = '되돌리기';
/** 어긴 것 목록을 한 번에(비어야 통과) */
const none = (bad: string[]): void => expect(bad, `어긴 것 ${bad.length}:\n${bad.join('\n')}`).toEqual([]);

// ───────────────────────── 자료 자리 표(소스 글) ─────────────────────────

const constOf = (file: string, name: string): string => new RegExp(`const ${name} = '([^']+)'`).exec(read(file))?.[1] ?? '없음';
const walk = (d: string): string[] => readdirSync(join(ROOT, d), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${d}/${e.name}`) : [`${d}/${e.name}`]));
/** 주석 줄(//·/*·*)을 뺀 코드 글 */
const code = (f: string): string => read(f).replace(/^\s*(?:\/\/|\/?\*).*$/gm, '');

describe('332차 (A) 자료 자리 표·persist 부름·사전(소스 글)', () => {
  it('자료 자리 8 — IndexedDB 저장소 둘(개수 8·한 파일 60MB)·localStorage 다섯·Cache Storage 하나(앱 파일), 저장소 API를 쓰는 src 파일은 표 그대로', () => {
    const stores = [
      `IndexedDB ${RECENT_DB}/${RECENT_STORE}: 목록(이름·크기·시각·분해 손질) 새것부터 ${RECENT_MAX}개`,
      `IndexedDB ${RECENT_DB}/${RECENT_DATA_STORE}: 파일 바이트 한 파일 ${RECENT_MAX_SIZE / 1024 / 1024}MB까지`,
      `localStorage ${DISPLAY_KEY}: 길이 단위·소수 자리·곡면 품질`,
      `localStorage ${constOf('src/app/keys.ts', 'LETTER_KEYS')}: 한 글자 단축키`,
      `localStorage ${THEME_KEY}: 테마`,
      `localStorage ${constOf('src/app/resize.ts', 'KEY_W')}: 패널 폭`,
      `localStorage ${constOf('src/app/resize.ts', 'KEY_H')}: 휴대폰 시트 높이`,
      `Cache Storage ${/const CACHE = '([^']+)';/.exec(read('tools/sw-source.mjs'))?.[1]}: 앱 파일(판이 바뀌면 옛 판 지움)`,
    ];
    expect(stores).toEqual([
      'IndexedDB opencad-step/recent: 목록(이름·크기·시각·분해 손질) 새것부터 8개',
      'IndexedDB opencad-step/recent-data: 파일 바이트 한 파일 60MB까지',
      'localStorage opencad-step-display: 길이 단위·소수 자리·곡면 품질',
      'localStorage opencad-step-letter-keys: 한 글자 단축키',
      'localStorage opencad-step.theme: 테마',
      'localStorage opencad-step.panelWidth: 패널 폭',
      'localStorage opencad-step.sheetHeight: 휴대폰 시트 높이',
      'Cache Storage opencad-step-${version}: 앱 파일(판이 바뀌면 옛 판 지움)',
    ]);
    // 서비스 워커 공유 받기는 앱과 같은 IndexedDB(판 2)에 넣는다 — 새 자리 아님
    expect([/const RECENT_DB = '([^']+)';/.exec(read('tools/sw-source.mjs'))?.[1], /indexedDB\.open\(RECENT_DB, (\d+)\)/.exec(read('tools/sw-source.mjs'))?.[1]]).toEqual([RECENT_DB, '2']);
    const src = walk('src').filter((f) => f.endsWith('.ts'));
    const users = (re: RegExp): string[] => src.filter((f) => re.test(code(f))).sort();
    expect({
      indexedDB: users(/\bindexedDB\b/),
      localStorage: users(/\blocalStorage\b/),
      sessionStorage: users(/\bsessionStorage\b/),
      caches: users(/\bcaches\./),
      item: users(/\.(?:get|set|remove)Item\(/),
    }).toEqual({
      // 617차: 전에 만든 부품 찾기의 요약(사람이 켰을 때만 — 수뿐이고 이름은 없다. 「남긴 요약 지우기」로 지운다)
      indexedDB: ['src/app/madekeep.ts', 'src/app/recent.ts'],
      localStorage: ['src/app/theme.ts'],
      sessionStorage: [],
      caches: [],
      // 600차: 이름을 붙여 기억한 공차의 사슬 — 사용자가 줄마다 「지우기」로 지운다
      // 598차: 검사표(부품마다 하나)와 일반 공차의 표 — 사용자가 「번호와 잰 값 모두 지우기」로 지운다
      // 603차: 용접 표에 정한 것(파일 이름 하나에 하나 — 켜고 끔 · 쪽 · 다리 길이 · 토막). 파일의 내용은 남기지 않는다
      // 613차: 이름을 붙여 남긴 제 공구들(열쇠 하나 — 사용자가 적은 이름과 잰 치수)
      // 612차: 고이는 데를 볼 때의 틈 · 적지 않을 양 · 기울일 각(열쇠 하나 — 수 셋)
      // 611차: 걸이와 줄의 값, 용접 토치의 치수(열쇠 하나씩 — 수 열쯤). 파일의 내용은 남기지 않는다
      // 607차: 절곡기 공구의 값(열쇠 하나 — 수 열둘쯤). 파일의 내용은 남기지 않는다
      // 614차: 상자와 판 · 완충 · 팔레트의 값(열쇠 하나)
      // 615차: 칠할 넓이의 틈 · 두께(열쇠 하나). 616차: 부품을 뺄 때 옆으로 남길 틈(열쇠 하나). 617차: 전에 만든 부품을 찾을 때의 거리 · 몫 · 요약을 남길지(열쇠 하나)
      item: ['src/app/coatask.ts', 'src/app/display.ts', 'src/app/drainask.ts', 'src/app/foldask.ts', 'src/app/hoseask.ts', 'src/app/inspectstore.ts', 'src/app/keys.ts', 'src/app/liftask.ts', 'src/app/linkask.ts', 'src/app/madeask.ts', 'src/app/oringkeep.ts', 'src/app/packask.ts', 'src/app/pinchask.ts', 'src/app/pullask.ts', 'src/app/resize.ts', 'src/app/stackkeep.ts', 'src/app/theme.ts', 'src/app/torchask.ts', 'src/app/weldkeep.ts', 'src/app/wrenchask.ts', 'src/app/wrenchkinds.ts'],
    });
  });

  it('(나) persist()·persisted()·navigator.storage를 부르는 코드 0(src·서비스 워커 원본) — 저절로 부르지 않는다', () => {
    const files = [...walk('src').filter((f) => f.endsWith('.ts')), 'tools/sw-source.mjs'];
    const bad = files.filter((f) => /\bstorage\.persist(?:ed)?\s*\(|\bnavigator\.storage\b|\.persisted\s*\(/.test(code(f)));
    none(bad);
  });

  it('(마) 새 원문이 app.ts 카드 안내 아래 문단에 한 번 있고, 사전 넷(en·ja·zh-CN·de)에 한글 없이 — ja·zh-CN 풀이 괄호는 전각(앞 빈칸 없음)·de 줄표 없음·수 7 그대로', () => {
    const bad: string[] = [];
    const app = read('src/app/app.ts');
    const at = app.split(`'${WIPE}'`).length - 1;
    if (at !== 1) bad.push(`app.ts에 새 원문 ${at}번(한 번이어야)`);
    const note = app.indexOf(`'${NOTE}'`);
    const wipe = app.indexOf(`'${WIPE}'`);
    if (!(note > 0 && wipe > note && wipe - note < 300)) bad.push(`새 원문이 카드 안내 바로 뒤가 아님(안내 ${note} · 새 원문 ${wipe})`);
    for (const l of ['en', 'ja', 'zh-CN', 'de']) {
      const v = (JSON.parse(read(`site/locales/${l}.json`)) as Record<string, string>)[WIPE];
      if (!v) {
        bad.push(`${l}: 새 원문 없음`);
        continue;
      }
      if (HANGUL.test(v)) bad.push(`${l}: 한글이 남음 — ${v}`);
      if (!v.includes('7') || !v.includes('Safari')) bad.push(`${l}: 수 7·Safari가 없음 — ${v}`);
      if ((l === 'ja' || l === 'zh-CN') && (!/（[^（）]+）。$/.test(v) || / （/.test(v) || /\(/.test(v))) bad.push(`${l}: 풀이 괄호가 전각 （…）。 꼴이 아님 — ${v}`);
      if (l === 'de' && / — /.test(v)) bad.push(`de: 줄표 — ${v}`);
    }
    none(bad);
  });
});

// ───────────────────────── 실제 앱 ─────────────────────────

/** 이 기기의 최근 문서 저장(메모리 — 일은 마이크로태스크로만) */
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
/** 새것부터 둘(이름에 수가 없다 — 알림 글에 남은 시간(수)이 있는지 보려고) */
const FIX: [string, number][] = [
  ['alpha.stp', 5],
  ['beta.stp', 7],
];
const T0 = Date.UTC(2026, 11, 4, 9, 0, 0);
function seed(): void {
  disk.list.clear();
  disk.data.clear();
  FIX.forEach(([name, n], k) => {
    const id = recentId(name, n);
    disk.list.set(id, { id, name, size: n, time: T0 - k * 60_000 });
    disk.data.set(id, new Blob([new Uint8Array(n).fill(k + 1)]));
  });
}

/** 해석 워커 대신(시작 화면만 — 받기만) */
class FakeWorker {
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  postMessage(): void {}
  terminate(): void {}
}

interface Inner {
  recent: RecentStore;
  refreshRecent(): Promise<void>;
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;

describe('332차 실제 앱: 최근 문서 카드가 브라우저 지움을 미리 알리고, persist를 저절로 부르지 않으며, 되돌리기 알림 시계는 멈춘다', () => {
  let root: HTMLElement;
  let app: StepApp;
  let inner: Inner;
  let unlocalize: (() => void) | null = null;
  /** 가짜 navigator.storage 부름 수 */
  const asked = { persist: 0, persisted: 0, estimate: 0 };
  const saved = {
    worker: g.Worker,
    getContext: HTMLCanvasElement.prototype.getContext,
    rect: Element.prototype.getBoundingClientRect,
    ro: g.ResizeObserver,
    mm: g.matchMedia,
    ab: Object.getOwnPropertyDescriptor(Blob.prototype, 'arrayBuffer'),
    storage: Object.getOwnPropertyDescriptor(navigator, 'storage'),
  };
  const uncaught: string[] = [];
  const onRejection = (r: unknown): void => void uncaught.push(`unhandledRejection: ${errorText(r)}`);
  const onException = (e: unknown): void => void uncaught.push(`uncaughtException: ${errorText(e)}`);
  const onWindowError = (ev: ErrorEvent): void => void uncaught.push(`window error: ${ev.message}`);

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(undo314와 같은 목록)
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
    if (!saved.ab)
      Object.defineProperty(Blob.prototype, 'arrayBuffer', {
        configurable: true,
        writable: true,
        value(this: Blob): Promise<ArrayBuffer> {
          return new Promise((resolve, reject) => {
            const fr = new FileReader();
            fr.onload = () => resolve(fr.result as ArrayBuffer);
            fr.onerror = () => reject(fr.error);
            fr.readAsArrayBuffer(this);
          });
        },
      });
    // 브라우저 저장소 관리자(가짜 — 부름 수만 센다). jsdom에는 없다
    Object.defineProperty(navigator, 'storage', {
      configurable: true,
      value: {
        persist: async () => (asked.persist++, true),
        persisted: async () => (asked.persisted++, false),
        estimate: async () => (asked.estimate++, { usage: 0, quota: 1 }),
      },
    });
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
    seed();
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
        if (!root.querySelector('.toasts') || root.querySelectorAll('.recent-list > .recent-row').length !== FIX.length) throw new Error('알림 칸·최근 문서 줄 없음');
      },
      { timeout: LIMIT_MS, interval: 10 },
    );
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
    vi.useRealTimers();
    vi.restoreAllMocks();
    Reflect.deleteProperty(document, 'hidden');
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
    if (saved.ab) Object.defineProperty(Blob.prototype, 'arrayBuffer', saved.ab);
    else Reflect.deleteProperty(Blob.prototype, 'arrayBuffer');
    if (saved.storage) Object.defineProperty(navigator, 'storage', saved.storage);
    else Reflect.deleteProperty(navigator, 'storage');
    await mem.clear();
  });

  const rows = (): HTMLElement[] => [...root.querySelectorAll<HTMLElement>('.recent-list > .recent-row')];
  const names = (): string[] => rows().map((r) => r.querySelector('.recent-name')?.textContent ?? '');
  const delOf = (name: string): HTMLButtonElement | null | undefined => rows().find((r) => r.querySelector('.recent-name')?.textContent === name)?.querySelector<HTMLButtonElement>('.recent-del');
  const undoToast = (): HTMLElement | undefined => [...root.querySelectorAll<HTMLElement>('.toasts > .toast')].find((t) => t.querySelector('.toast-act')?.textContent === UNDO);
  async function reset(): Promise<void> {
    for (const b of root.querySelectorAll<HTMLButtonElement>('.toasts [aria-label="알림 닫기"]')) b.click();
    seed();
    await inner.refreshRecent();
  }
  /** ✕ 하나를 누르고(가짜 시계를 켠 뒤) 되돌리기 알림이 뜰 때까지 — 바이트 읽기(FileReader)는 가짜 시계 밖이라 setImmediate 고리로 마감 시각까지 */
  async function deleteOne(name: string): Promise<HTMLElement | undefined> {
    delOf(name)?.click();
    const end = Date.now() + LIMIT_MS;
    while (!(undoToast() && !names().includes(name)) && Date.now() < end) await new Promise((r) => setImmediate(r));
    return undoToast();
  }

  it('(가)(나) 최근 문서 카드: 안내 「이 브라우저에만 남음」 아래 문단이 브라우저가 지울 때(비공개 창·Safari 7일·저장 공간) 사라짐을 미리 알린다 — 카드(지역 「최근 문서」) 안, 보이고 읽힌다', () => {
    const bad: string[] = [];
    const card = root.querySelector<HTMLElement>('section.recent');
    if (!card || card.hidden) bad.push('항목이 있는데 최근 문서 카드가 숨음');
    const notes = [...(card?.querySelectorAll<HTMLElement>(':scope > .recent-note') ?? [])];
    const texts = notes.map((p) => p.querySelector('span')?.textContent ?? '');
    if (JSON.stringify(texts) !== JSON.stringify([NOTE, WIPE])) bad.push(`카드 안내 ${JSON.stringify(texts)} — 바람 [「${NOTE}」, 「${WIPE}」]`);
    for (const p of notes) if (p.closest('[aria-hidden="true"], [hidden]')) bad.push(`카드 안내 「${p.textContent}」가 숨거나 접근성 트리에서 빠짐`);
    if (card && document.getElementById(card.getAttribute('aria-labelledby') ?? '')?.textContent !== '최근 문서') bad.push('카드 지역 이름이 「최근 문서」가 아님');
    none(bad);
  });

  // 503차(WCAG 2.2.1 — 되살리는 다른 길이 없는 알림): 10초 → 24시간(20 Hour Exception, remain503) — 멈춤·처음 시간 다시 셈은 그대로
  const DAY = 24 * 60 * 60 * 1000;
  it('(다) 되돌리기 알림(24시간): 남은 시간 글은 없고 — 초점이 그 안이면 멈추고, 탭이 숨으면 멈추며, 돌아오면 처음 24시간을 다시 센다(가짜 시계)', async () => {
    const bad: string[] = [];
    await reset();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      // 초점: 「되돌리기」에 초점이 든 동안 멈춤 → 알림 밖(「파일 열기」)으로 나가면 처음 24시간
      const t = await deleteOne(FIX[0]![0]);
      if (!t) bad.push('✕ 뒤 「되돌리기」 알림이 없음');
      else {
        const msg = t.children[1]?.textContent ?? '';
        if (/\d|초|sec/i.test(msg)) bad.push(`알림 글에 남은 시간이 생김 — 판단 거리 표·README도: 「${msg}」`);
        t.querySelector<HTMLButtonElement>('.toast-act')!.focus();
        vi.advanceTimersByTime(20_000);
        if (!t.isConnected) bad.push('초점이 「되돌리기」에 있는데 20초 안에 닫힘');
        root.querySelector<HTMLButtonElement>('.start .btn.primary')!.focus();
        vi.advanceTimersByTime(DAY - 1);
        if (!t.isConnected) bad.push('초점이 나간 뒤 24시간 전에 닫힘');
        vi.advanceTimersByTime(1);
        if (t.isConnected) bad.push('초점이 나간 뒤 24시간이 지나도 남음');
      }
    } finally {
      vi.useRealTimers();
    }
    await reset();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      // 숨은 탭: 숨은 동안(다른 탭·화면 꺼짐) 멈춤 → 다시 보이면 처음 24시간
      const t = await deleteOne(FIX[1]![0]);
      if (!t) bad.push('둘째 ✕ 뒤 「되돌리기」 알림이 없음');
      else {
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
        document.dispatchEvent(new Event('visibilitychange'));
        vi.advanceTimersByTime(60_000);
        if (!t.isConnected) bad.push('탭이 숨은 동안 닫힘');
        Reflect.deleteProperty(document, 'hidden');
        document.dispatchEvent(new Event('visibilitychange'));
        vi.advanceTimersByTime(DAY - 1);
        if (!t.isConnected) bad.push('다시 보인 뒤 24시간 전에 닫힘');
        vi.advanceTimersByTime(1);
        if (t.isConnected) bad.push('다시 보인 뒤 24시간이 지나도 남음');
      }
    } finally {
      Reflect.deleteProperty(document, 'hidden');
      vi.useRealTimers();
    }
    none(bad);
  }, 20_000);

  it('(나) 시작·다시 그리기·지우기·되돌리기 동안 navigator.storage(persist·persisted·estimate) 부름 0, 잡히지 않은 거부·예외 0', async () => {
    await reset();
    const t = await deleteOne(FIX[0]![0]);
    t?.querySelector<HTMLButtonElement>('.toast-act')?.click();
    await vi.waitFor(
      () => {
        if (names().length !== FIX.length) throw new Error(`되돌린 뒤 목록 ${names().join()}`);
      },
      { timeout: LIMIT_MS, interval: 10 },
    );
    expect([asked, uncaught]).toEqual([{ persist: 0, persisted: 0, estimate: 0 }, []]);
  }, 20_000);
});

// ───────────────────────── (B) 끊긴 시험 조각 요약 ─────────────────────────

const temps: string[] = [];
afterAll(() => {
  for (const d of temps.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe('332차 (B) 시험 조각이 작업 시간 제한·취소로 끊기면 요약 한 줄(ci.yml test 맨 끝 단계)', () => {
  const CI = read('.github/workflows/ci.yml');
  const job = /\n {2}test:\n([\s\S]*?)(?=\n {2}[a-z-]+:\n|$)/.exec(CI)?.[1] ?? '';
  const steps = job.split(/\n(?=\s*- (?:name|uses|run):)/);
  const NAME = 'Note why this test shard was cancelled';
  const last = steps[steps.length - 1] ?? '';

  it('맨 끝 단계는 if: cancelled()(성공·실패 실행은 건너뜀)·continue-on-error·1분 끊기, 제한(LIMIT_MIN)은 작업 끊기 되풀이, 작업 목록은 한 번만 받고, actions 읽기는 이 작업에만', () => {
    const bad: string[] = [];
    if (!last.includes(`- name: ${NAME}`)) bad.push(`맨 끝 단계: ${/- (?:name|uses|run): (.+)/.exec(last)?.[1]}`);
    for (const re of [/^ {8}if: cancelled\(\)$/m, /^ {8}continue-on-error: true$/m, /^ {8}timeout-minutes: 1$/m, /^ {10}GH_TOKEN: \$\{\{ github\.token \}\}$/m, /^ {10}JOB: test \(\$\{\{ matrix\.shard \}\}\/5\)$/m])
      if (!re.test(last)) bad.push(`요약 단계에 없음: ${re.source}`);
    const lim = /^ {4}timeout-minutes: (\d+)$/m.exec(job)?.[1];
    const env = /^ {10}LIMIT_MIN: (\d+)$/m.exec(last)?.[1];
    if (!lim || env !== lim) bad.push(`LIMIT_MIN ${env} ≠ 작업 timeout ${lim}`);
    if (/^ {10}SELF: (.+)$/m.exec(last)?.[1] !== NAME) bad.push('SELF가 이 단계 이름이 아님(끊긴 단계를 고를 때 자신을 뺀다)');
    const script = /\n {8}run: \|\n((?: {10}.*(?:\n|$))+)/.exec(last)?.[1] ?? '';
    if ((script.match(/\bgh api\b/g) ?? []).length !== 1 || !script.includes('/attempts/$GITHUB_RUN_ATTEMPT/jobs?per_page=100')) bad.push('작업 목록(이 실행 시도)을 한 번만 받지 않음');
    if (!script.includes('tee -a "$GITHUB_STEP_SUMMARY"')) bad.push('요약에 쓰지 않음');
    if (!/^ {4}permissions:\n {6}contents: read\n {6}actions: read$/m.test(job)) bad.push('test 작업 권한이 contents·actions 읽기가 아님');
    // 337차: 조각 가르기 작업(triage — actions 읽기 하나만, workflows289 337차)에도 하나 — 워크플로 기본값은 그대로 contents 읽기만
    if (!/^permissions:\n {2}contents: read$/m.test(CI) || CI.split('actions: read').length !== 3) bad.push('actions 읽기가 test·triage 작업 밖(워크플로 기본값)에도 있음');
    none(bad);
  });

  it('단계 셸(가짜 gh·date): 제한 30초 앞에 닿으면 「time limit」, 그보다 일찍이면 그룹 취소·사람 취소, 작업 목록을 못 받아도 0으로 끝난다', () => {
    const script = /\n {8}run: \|\n((?: {10}.*(?:\n|$))+)/.exec(last)?.[1]?.replace(/^ {10}/gm, '') ?? '';
    const env0 = Object.fromEntries([...last.matchAll(/^ {10}(LIMIT_MIN|SELF): (.+)$/gm)].map((m) => [m[1]!, m[2]!]));
    const dir = mkdtempSync(join(tmpdir(), 'step-cancel332-'));
    temps.push(dir);
    writeFileSync(join(dir, 'step.sh'), script);
    writeFileSync(join(dir, 'gh'), ['#!/bin/sh', 'echo "$1 $2" >> "$CALLS"', '[ -z "$FAKE_FAIL" ] || exit 1', 'printf \'%s\\n\' "$FAKE_ROW"', ''].join('\n'), { mode: 0o755 });
    writeFileSync(join(dir, 'date'), ['#!/bin/sh', 'if [ "$1" = "+%s" ]; then echo "$FAKE_NOW"; else exit 3; fi', ''].join('\n'), { mode: 0o755 });
    const NOW = 1_800_000_000;
    const CUT = 'Run npx vitest run --shard=2/5';
    let n = 0;
    const sh = (fake: Record<string, string>): string => {
      const sum = join(dir, `summary-${n}`);
      const calls = join(dir, `calls-${n++}`);
      writeFileSync(sum, '');
      writeFileSync(calls, '');
      const env = { PATH: `${dir}:${process.env.PATH ?? ''}`, ...env0, JOB: 'test (2/5)', GITHUB_REPOSITORY: 'o/r', GITHUB_RUN_ID: '123', GITHUB_RUN_ATTEMPT: '1', GITHUB_STEP_SUMMARY: sum, CALLS: calls, FAKE_NOW: String(NOW), FAKE_ROW: '', ...fake };
      const r = spawnSync('bash', ['--noprofile', '--norc', '-eo', 'pipefail', join(dir, 'step.sh')], { encoding: 'utf8', env, timeout: 20_000 });
      return [r.status, readFileSync(sum, 'utf8').trim() || '-', readFileSync(calls, 'utf8').trim().split('\n').join(', ')].join(' | ');
    };
    const row = (secs: number, step = CUT): string => `${NOW - secs}\t${step}`;
    const API = 'api repos/o/r/actions/runs/123/attempts/1/jobs?per_page=100';
    expect([sh({ FAKE_ROW: row(605) }), sh({ FAKE_ROW: row(570) }), sh({ FAKE_ROW: row(569) }), sh({ FAKE_ROW: row(42, '-') }), sh({ FAKE_FAIL: '1' }), sh({ FAKE_ROW: '-\t-' })], script).toEqual([
      `0 | Test shard test (2/5) was cancelled at its job time limit: 605s of 10 min, cut in the step: ${CUT} | ${API}`,
      `0 | Test shard test (2/5) was cancelled at its job time limit: 570s of 10 min, cut in the step: ${CUT} | ${API}`,
      `0 | Test shard test (2/5) was cancelled after 569s, before its 10 min limit (a newer commit's group cancel or a manual cancel), cut in the step: ${CUT} | ${API}`,
      `0 | Test shard test (2/5) was cancelled after 42s, before its 10 min limit (a newer commit's group cancel or a manual cancel), cut in the step: - | ${API}`,
      `0 | Test shard test (2/5) was cancelled; this run attempt's job list could not be read or has no job of that name | ${API}`,
      `0 | Test shard test (2/5) was cancelled; this run attempt's job list could not be read or has no job of that name | ${API}`,
    ]);
  });
});
