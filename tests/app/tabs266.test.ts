// @vitest-environment jsdom
/**
 * 266차(재발 막기): 같은 앱을 여러 탭에서 열기 견딤 — 같은 기기에서 이 앱을 탭 둘 이상(탭 둘·창 둘·홈 화면 앱과 브라우저 탭)으로 열면 localStorage·IndexedDB·
 * 서비스 워커 캐시를 함께 쓴다(리드가 적어 둔 기준). (가) 한 탭에서 바꾼 설정을 다른 탭이 제 일을 저장할 때 읽어 둔 묶음 전체를 옛 값으로 다시 써 지우면 어김 —
 * 쓰기 직전 저장소를 다시 읽어 바꾼 칸만 합치면 통과, 다른 탭의 변경을 storage 사건으로 따라가지 않는 것 자체는 어김이 아님. (나) 최근 문서(IndexedDB): 새 판 앱을 연 탭이
 * 판을 올릴 때 이 탭이 연결을 쥐고 있어 끝없이 막히면 어김, 두 탭이 거의 같은 때 남기면 넘침 정리가 다른 탭이 방금 남긴 기록을 지우지 않음, 다른 탭이 지운 기록을 열면
 * 이미 있는 「찾지 못해 목록에서 지웠습니다」, 분해 손질 기억을 다른 탭이 지우지 않음. (다) 서비스 워커가 바뀐 뒤 옛 코드 탭의 조각 받기 실패는 224차 알림(코드 밖 — 표 한 줄).
 * - 1부 소스 글: 저장소 이름 줄 셈(리드 셈 — display 1·recent 2·theme 3)·storage 사건·BroadcastChannel 0·onversionchange 0·onblocked 1·묶음(JSON)으로 쓰는 열쇠 하나와 266차 고침 줄.
 * - 2부 두 탭(RecentStore 둘 — 실제 indexedDbBackend): 작은 가짜 IndexedDB(256차 꼴 + 판·탭마다 연결·versionchange·blocked·열기 대기열·거래 잡아 두기)를 두 탭이
 *   차례를 섞어 쓴다. 가짜는 마이크로태스크로만 돈다(시계 없음).
 * - 3부 실제 앱(StepApp — jsdom, main.ts 차례: 앱 → 번역층 → start, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로 — storage256 꼴): 이 탭이 일하는 사이
 *   localStorage를 직접 바꾸고(다른 탭이 쓴 것처럼), 다른 탭의 RecentStore가 같은 가짜 저장을 지우고 남긴다. 탭 하나만 쓰는 보통 경우도 함께.
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저(256~265차와 같은 목록). 13번: 기다림은 마감 안 DOM 조용함·vi.waitFor(조건·상한)와
 *   마이크로태스크만 비우는 고리(13번 예외)뿐. 12번: src를 소스 글로 읽는다(아래 파일의 저장소 줄·고침 줄을 바꾸면 이 시험도).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { DEFAULT_DISPLAY, DISPLAY_KEY } from '../../src/app/display';
import { storedTweaks, storeTweaks } from '../../src/app/explodetool';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { errorText, type ParseOptions } from '../../src/app/protocol';
import { indexedDbBackend, RECENT_DB, RECENT_STORE, recentId, RecentStore } from '../../src/app/recent';
import { sampleStepText } from '../../src/app/sample';
import { THEME_KEY } from '../../src/app/theme';
import { fake2d, fakeGL } from './fakeview';
import { fastApp } from './idle';

const ROOT = join(__dirname, '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
/** src 아래 .ts 전부(저장소 기준 경로, 이름 차례) */
function tsFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir))
    .sort()
    .flatMap((f) => (statSync(join(ROOT, dir, f)).isDirectory() ? tsFiles(`${dir}/${f}`) : f.endsWith('.ts') ? [`${dir}/${f}`] : []));
}
const SRC: [file: string, text: string][] = tsFiles('src').map((f) => [f, read(f)]);
const textOf = (file: string): string => SRC.find(([f]) => f === file)![1];

// ───────────────────────── 1부: 감사 표(소스 글) ─────────────────────────

describe('266차 감사 표(소스 글): 여러 탭이 함께 쓰는 저장소 자리', () => {
  it('저장소 이름 줄 셈·storage 사건·BroadcastChannel 0·onversionchange 0·onblocked 2(617차 — 전에 만든 부품의 요약), 묶음(JSON)으로 쓰는 열쇠는 표시 설정과 부품마다의 검사표(598차 — 두 탭에서 고치면 나중 것) · 사슬마다의 공차 쌓기(600차 — 같은 이름은 나중 것) · 파일마다의 용접 표(603차 — 나중 것) · 절곡기 공구의 값(607차 — 나중 것) · 조일 공구의 치수(610차 — 나중 것) · O링 자리에 넣은 값(630차 — 파일마다, 나중 것), 266차 고침 줄(표시 설정 바꾼 칸만·늦게 열린 연결 닫기)', () => {
    const lines = (re: RegExp): Record<string, number> => Object.fromEntries(SRC.map(([f, t]): [string, number] => [f, t.split('\n').filter((l) => re.test(l)).length]).filter(([, n]) => n > 0));
    expect(lines(/localStorage|sessionStorage|indexedDB|openDB/)).toEqual({ 'src/app/display.ts': 1, 'src/app/madekeep.ts': 1, 'src/app/recent.ts': 2, 'src/app/theme.ts': 3 });
    // 285차: storage 사건 듣개 하나(app.ts — 다른 탭이 고른 테마만 따라감, 쓰지 않음: twotabs285). BroadcastChannel·onversionchange는 그대로 0
    expect([lines(/addEventListener\(\s*'storage'|BroadcastChannel|onversionchange/), lines(/onblocked/), lines(/setItem\(.*JSON\.stringify\(/)]).toEqual([{ 'src/app/app.ts': 1 }, { 'src/app/madekeep.ts': 1, 'src/app/recent.ts': 1 }, { 'src/app/coatask.ts': 1, 'src/app/display.ts': 1, 'src/app/drainask.ts': 1, 'src/app/foldask.ts': 1, 'src/app/hoseask.ts': 1, 'src/app/inspectstore.ts': 1, 'src/app/liftask.ts': 1, 'src/app/linkask.ts': 1, 'src/app/madeask.ts': 1, 'src/app/oringkeep.ts': 1, 'src/app/packask.ts': 1, 'src/app/pinchask.ts': 1, 'src/app/pullask.ts': 1, 'src/app/stackkeep.ts': 1, 'src/app/torchask.ts': 1, 'src/app/weldkeep.ts': 1, 'src/app/wrenchask.ts': 1, 'src/app/wrenchkinds.ts': 1 }]);
    expect([
      // 497차: 쓰기 직전 다시 읽기는 읽기 한 곳 readStored(아는 칸 + 모르는 칸) — 바꾼 칸만 합침은 그대로
      textOf('src/app/display.ts').includes('const { known, rest } = readStored(store);\n    const m = { ...known, ...s };'),
      textOf('src/app/app.ts').includes('writeDisplaySettings(safeLocalStorage(), next);'),
      textOf('src/app/recent.ts').includes('req.onsuccess = () => (blocked ? req.result.close() : resolve(req.result));'),
      textOf('src/app/recent.ts').includes('blocked = true;'),
    ]).toEqual([true, true, true, true]);
  });
});

// ───────────────────────── 가짜 저장소 ─────────────────────────

const LETTERS = 'opencad-step-letter-keys';
const PANEL_W = 'opencad-step.panelWidth';
const SHEET_H = 'opencad-step.sheetHeight';

/** 가짜 localStorage(메모리 — 다른 탭은 이 Map을 직접 바꾼다) */
const ls = { data: new Map<string, string>() };
const storage = {
  get length(): number {
    return ls.data.size;
  },
  key: (i: number): string | null => [...ls.data.keys()][i] ?? null,
  getItem: (k: string): string | null => ls.data.get(k) ?? null,
  setItem: (k: string, v: string): void => void ls.data.set(k, String(v)),
  removeItem: (k: string): void => void ls.data.delete(k),
  clear: (): void => ls.data.clear(),
};

type Handler = ((ev: unknown) => void) | null;
interface FakeRequest {
  result: unknown;
  error: DOMException | null;
  onsuccess: Handler;
  onerror: Handler;
  onblocked: Handler;
  onupgradeneeded: Handler;
}
const req = (): FakeRequest => ({ result: undefined, error: null, onsuccess: null, onerror: null, onblocked: null, onupgradeneeded: null });

/**
 * 이 기기의 IndexedDB 하나(판·저장소·열린 연결). 탭은 저마다 factory(탭 이름)로 연다. 열기는 같은 이름의 앞 요청이 끝나야 다음(연결 대기열).
 * 판을 올리는 열기는 다른 연결마다 versionchange를 보내고, 그 뒤에도 닫히지 않은 연결이 있으면 blocked를 보낸 뒤 모두 닫힐 때까지 기다린다.
 * 닫기는 예약(close pending — 그 연결의 거래가 끝나야 닫힘, IndexedDB 명세). hold는 그 탭의 거래를 풀 때까지 끝내지 않는다(「이 탭이 일하는 사이」)
 */
const disk = {
  version: 0,
  stores: new Map<string, Map<unknown, unknown>>(),
  conns: new Set<FakeConn>(),
  queue: Promise.resolve(),
  hold: null as { tab: string; until: Promise<void> } | null,
  /** 일어난 일: 거래(탭 이름)·versionchange·blocked·판 올림·닫힘 */
  log: [] as string[],
};
let waiters: (() => void)[] = [];
const wake = (): void => {
  const w = waiters;
  waiters = [];
  for (const f of w) f();
};
const allClosed = (): Promise<void> =>
  new Promise((res) => {
    const check = (): void => void (disk.conns.size ? waiters.push(check) : res());
    check();
  });

class FakeConn {
  closing = false;
  running = 0;
  onversionchange: Handler = null;
  readonly objectStoreNames = { contains: (n: string): boolean => disk.stores.has(n) };
  constructor(readonly tab: string) {}
  createObjectStore(n: string): void {
    disk.stores.set(n, new Map());
  }
  deleteObjectStore(n: string): void {
    disk.stores.delete(n);
  }
  close(): void {
    this.closing = true;
    this.done();
  }
  private done(): void {
    if (this.closing && !this.running && disk.conns.delete(this)) {
      disk.log.push(`close ${this.tab}`);
      wake();
    }
  }
  transaction(n: string | string[]): unknown {
    if (this.closing) throw new DOMException("Failed to execute 'transaction' on 'IDBDatabase': The database connection is closing.", 'InvalidStateError');
    const names = typeof n === 'string' ? [n] : n;
    const jobs: [FakeRequest, () => unknown][] = [];
    const op = (run: () => unknown): FakeRequest => {
      const r = req();
      jobs.push([r, run]);
      return r;
    };
    const t = {
      error: null as DOMException | null,
      oncomplete: null as Handler,
      onerror: null as Handler,
      onabort: null as Handler,
      objectStore(name: string) {
        const m = disk.stores.get(name);
        if (!m || !names.includes(name)) throw new DOMException(`No objectStore named ${name} in this transaction.`, 'NotFoundError');
        return {
          // 목록은 복사로 돌려준다(구조 복제 — 읽어 둔 값은 저장과 따로)
          getAll: () => op(() => [...m.values()].map((v) => JSON.parse(JSON.stringify(v)) as unknown)),
          get: (k: unknown) => op(() => m.get(k)),
          put: (v: unknown, k?: unknown) => op(() => void m.set(k ?? (v as { id?: unknown }).id, v)),
          delete: (k: unknown) => op(() => void m.delete(k)),
          clear: () => op(() => void m.clear()),
        };
      },
    };
    this.running++;
    const h = disk.hold;
    const hold = h && h.tab === this.tab ? h.until : null;
    void (async () => {
      await Promise.resolve();
      if (hold) await hold;
      disk.log.push(`tx ${this.tab}`);
      for (const [r, run] of jobs) r.result = run();
      for (const [r] of jobs) r.onsuccess?.({});
      t.oncomplete?.({});
      this.running--;
      this.done();
    })();
    return t;
  }
}

async function openNow(tab: string, r: FakeRequest, version: number): Promise<void> {
  await Promise.resolve();
  if (version < disk.version) {
    r.error = new DOMException(`The requested version (${version}) is less than the existing version (${disk.version}).`, 'VersionError');
    r.onerror?.({});
    return;
  }
  const db = new FakeConn(tab);
  if (version > disk.version) {
    const old = disk.version;
    for (const c of [...disk.conns])
      if (!c.closing) {
        disk.log.push(`versionchange ${c.tab}`);
        c.onversionchange?.({ oldVersion: old, newVersion: version });
      }
    if (disk.conns.size) {
      disk.log.push(`blocked ${tab}`);
      r.onblocked?.({ oldVersion: old, newVersion: version });
    }
    await allClosed();
    disk.version = version;
    disk.log.push(`upgrade ${tab} ${old}→${version}`);
    r.result = db;
    r.onupgradeneeded?.({ oldVersion: old, newVersion: version });
  }
  r.result = db;
  disk.conns.add(db);
  r.onsuccess?.({});
}
const factory = (tab: string) => ({
  open(_name: string, version = 1): FakeRequest {
    const r = req();
    disk.queue = disk.queue.then(() => openNow(tab, r, version));
    return r;
  },
});
/** 지금 indexedDB를 여는 탭(RecentStore는 세울 때 indexedDB를 잡는다 — 앱은 'app') */
let idbTab = 'app';

/** 마이크로태스크만 비운다(가짜 IndexedDB는 마이크로태스크로만 돈다 — 이벤트 고리를 넘기지 않아 차례가 정해짐: ci-guard 13번 예외) */
async function drain(): Promise<void> {
  for (let i = 0; i < 400; i++) await Promise.resolve();
}
/** 가짜 저장을 비운다(남은 연결은 닫고 — 막혀 기다리던 열기도 끝낸 뒤) */
async function resetDisk(): Promise<void> {
  for (const c of [...disk.conns]) {
    c.running = 0;
    c.close();
  }
  await drain();
  disk.version = 0;
  disk.stores = new Map();
  disk.conns.clear();
  disk.queue = Promise.resolve();
  disk.hold = null;
  disk.log = [];
  waiters = [];
}
/** 탭 하나의 최근 문서(그 탭의 시계 — 남기거나 다시 연 때) */
function tab(name: string, clock: { t: number }): RecentStore {
  idbTab = name;
  try {
    return new RecentStore(indexedDbBackend(), () => clock.t);
  } finally {
    idbTab = 'app';
  }
}
/** 새 판(판 3) 앱을 연 탭의 열기 — 받은 사건을 차례로 */
function newVersionTab(): { r: FakeRequest; seen: string[] } {
  const r = factory('new').open(RECENT_DB, 3);
  const seen: string[] = [];
  r.onblocked = () => seen.push('blocked');
  r.onupgradeneeded = () => seen.push('upgrade');
  r.onsuccess = () => seen.push('success');
  r.onerror = () => seen.push('error');
  return { r, seen };
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;
const savedStores = {
  ls: Object.getOwnPropertyDescriptor(globalThis, 'localStorage'),
  idb: Object.getOwnPropertyDescriptor(globalThis, 'indexedDB'),
};
beforeAll(() => {
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get: () => storage });
  Object.defineProperty(globalThis, 'indexedDB', { configurable: true, get: () => factory(idbTab) });
});
afterAll(() => {
  // 가짜 저장소를 거둬 원래대로(같은 조각의 다른 파일에 새지 않게)
  if (savedStores.ls) Object.defineProperty(globalThis, 'localStorage', savedStores.ls);
  else Reflect.deleteProperty(globalThis, 'localStorage');
  if (savedStores.idb) Object.defineProperty(globalThis, 'indexedDB', savedStores.idb);
  else Reflect.deleteProperty(globalThis, 'indexedDB');
});

// ───────────────────────── 2부: 두 탭의 최근 문서 ─────────────────────────

const ID = (name: string): string => recentId(name, 4);
const bytes = (): Blob => new Blob([new Uint8Array(4)]);

describe('266차 두 탭(RecentStore 둘 — 같은 가짜 IndexedDB): 최근 문서가 다른 탭의 기록·손질을 지우지 않고 판 올리기를 끝없이 막지 않는다', () => {
  afterEach(resetDisk);

  it('(나) 목록이 찬(8개) 채 두 탭이 거의 같은 때 남기면(거래 차례가 섞임) 넘침 정리는 방금 남긴 둘을 모두 두고 가장 오래된 둘을 지운다 — 목록·바이트 8개', async () => {
    const ca = { t: 0 };
    const cb = { t: 0 };
    const A = tab('A', ca);
    const B = tab('B', cb);
    for (let i = 1; i <= 8; i++) {
      ca.t = i;
      expect(await A.add(`old${i}.stp`, bytes())).toBe(true);
    }
    disk.log = [];
    ca.t = 100;
    cb.t = 101;
    const saved = await Promise.all([A.add('mine.stp', bytes()), B.add('theirs.stp', bytes())]);
    const order = disk.log.filter((x) => x.startsWith('tx ')).map((x) => x.slice(3));
    expect([saved, (await A.list()).map((e) => e.name), disk.stores.get('recent-data')!.size, order.indexOf('B') < order.lastIndexOf('A')]).toEqual([
      [true, true],
      ['theirs.stp', 'mine.stp', 'old8.stp', 'old7.stp', 'old6.stp', 'old5.stp', 'old4.stp', 'old3.stp'],
      8,
      true,
    ]);
  });

  it('(나) 다른 탭이 지운 기록·모두 지운 뒤 이 탭(앞서 읽어 둔 목록)이 열면 「없음」(missing — 앱은 이미 있는 「찾지 못해 목록에서 지웠습니다」)', async () => {
    const ca = { t: 1 };
    const A = tab('A', ca);
    const B = tab('B', { t: 9 });
    await A.add('x.stp', bytes());
    ca.t = 2;
    await A.add('y.stp', bytes());
    const seen = (await B.list()).map((e) => e.name);
    await A.remove(ID('x.stp'));
    const gone = (await B.read(ID('x.stp'))).kind;
    const still = (await B.read(ID('y.stp'))).kind;
    await A.clear();
    expect([seen, gone, still, (await B.read(ID('y.stp'))).kind, await B.list()]).toEqual([['y.stp', 'x.stp'], 'missing', 'ok', 'missing', []]);
  });

  it('(나) 분해 손질: 한 탭이 둔 손질을 다른 탭이 같은 파일을 다시 열어(맨 앞으로)·다시 골라 열어(다시 남김)도 지우지 않고, 손질을 바꾼 탭은 다른 탭이 새로 한 시각을 되돌리지 않는다(쓰기 직전 다시 읽어 제 칸만)', async () => {
    const ca = { t: 10 };
    const cb = { t: 20 };
    const A = tab('A', ca);
    const B = tab('B', cb);
    await A.add('x.stp', bytes());
    const id = ID('x.stp');
    const T1 = { v: 1, parts: [['p', [1, 0, 0]]] };
    const T2 = { v: 1, parts: [['p', [2, 0, 0]]] };
    expect(await storeTweaks(A.backend, id, T1)).toBe(true);
    await B.touch(id);
    const touched = (await A.list())[0];
    ca.t = 30;
    expect(await storeTweaks(A.backend, id, T2)).toBe(true);
    const tweaked = (await B.list())[0];
    cb.t = 40;
    expect(await B.add('x.stp', bytes())).toBe(true);
    const again = (await A.list())[0];
    expect([touched, tweaked, again, await storedTweaks(B.backend, id)]).toEqual([
      { id, name: 'x.stp', size: 4, time: 20, explode: T1 },
      { id, name: 'x.stp', size: 4, time: 20, explode: T2 },
      { id, name: 'x.stp', size: 4, time: 40, explode: T2 },
      T2,
    ]);
  });

  it('(나) 새 판 앱을 연 탭이 판을 올릴 때 이 탭이 거래 중이면 그 거래 동안만 막히고(blocked) 이 탭이 거래마다 닫아 곧 오른다 — 오른 뒤 이 탭(옛 판)의 일은 조용히 실패(빈 목록·못 읽음)', async () => {
    const A = tab('A', { t: 5 });
    await A.add('x.stp', bytes());
    let release!: () => void;
    disk.hold = { tab: 'A', until: new Promise<void>((r) => (release = r)) };
    const listing = A.list();
    await drain();
    const n = newVersionTab();
    await drain();
    const during = [...n.seen];
    disk.hold = null;
    release();
    const got = (await listing).map((e) => e.name);
    await drain();
    const after = [...n.seen];
    const late = [await A.list(), (await A.read(ID('x.stp'))).kind];
    expect([during, got, after, disk.version, late]).toEqual([['blocked'], ['x.stp'], ['blocked', 'upgrade', 'success'], 3, [[], 'error']]);
  });

  it('(나) 옛 판 탭의 연결이 이 탭의 판 올리기를 막아 거부한 뒤(조용한 빈 목록) 늦게 열린 연결은 곧 닫는다 — 새 판 탭의 판 올리기가 끝없이 막히지 않는다(고치기 전: 그 연결이 탭이 사는 동안 남음)', async () => {
    const old = factory('old').open(RECENT_DB, 1);
    old.onupgradeneeded = () => (old.result as FakeConn).createObjectStore(RECENT_STORE);
    await drain();
    const A = tab('A', { t: 7 });
    const first = await A.list();
    (old.result as FakeConn).close();
    await drain();
    expect(await A.add('x.stp', bytes())).toBe(true);
    const names = (await A.list()).map((e) => e.name);
    const open = [...disk.conns].map((c) => c.tab);
    const n = newVersionTab();
    await drain();
    expect([first, names, open, n.seen, disk.version]).toEqual([[], ['x.stp'], [], ['upgrade', 'success'], 3]);
  });
});

// ───────────────────────── 3부: 실제 앱 ─────────────────────────

const SAMPLE = new TextEncoder().encode(sampleStepText());
const N = SAMPLE.length;
/** 끝나야 하는 상한(ms) */
const LIMIT_MS = 5_000;
const MISSING = '저장해 둔 파일을 찾지 못해 목록에서 지웠습니다.';
/** [loading, 덮개 숨음, 해석 기다림] — 다 끝난 앱 */
const IDLE = [null, true, false];

/** 해석 워커 대신(화면 쪽 — storage256 꼴: 같은 해석 함수) */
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

/** 고르기·끌어 놓기로 받은 파일(jsdom File — 최근 문서에 남기면 그 Blob을 그대로 둔다) */
const fileOf = (name: string): File => new File([SAMPLE], name);

/** 앱 안쪽(시험에서만 읽는다) */
interface Inner {
  client: { busy: boolean };
  busyEl: HTMLElement;
  resizer: { el: HTMLElement };
  setLetterKeys(on: boolean): void;
}

describe('266차 실제 앱: 다른 탭이 저장소를 바꾸는 사이에도 이 탭이 다른 탭의 설정·기록을 지우지 않는다(탭 하나만 쓰는 보통 경우 그대로)', () => {
  let root: HTMLElement;
  let app: StepApp;
  let inner: Inner;
  let unlocalize: (() => void) | null = null;
  const saved = {
    worker: g.Worker,
    getContext: HTMLCanvasElement.prototype.getContext,
    rect: Element.prototype.getBoundingClientRect,
    ro: g.ResizeObserver,
    mm: g.matchMedia,
    arrayBuffer: Object.getOwnPropertyDescriptor(Blob.prototype, 'arrayBuffer'),
  };
  /** 잡히지 않은 약속 거부·예외(process·창) */
  const uncaught: string[] = [];
  const onRejection = (r: unknown): void => void uncaught.push(`unhandledRejection: ${errorText(r)}`);
  const onException = (e: unknown): void => void uncaught.push(`uncaughtException: ${errorText(e)}`);
  const onWindowError = (ev: ErrorEvent): void => void uncaught.push(`window error: ${ev.message}`);

  beforeAll(async () => {
    fast = fastApp();
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(256~265차와 같은 목록 — 맨 위 곁효과는 뷰어 조각의 warmMerging 하나)
    await import('opencad-viewer3d/mergegl');
    await import('opencad-viewer3d/pickpreview');
    await import('../../src/app/viewerkit');
    await import('../../src/app/tangent');
    await import('../../src/app/export');
    await import('../../src/app/selink');
    await import('../../src/app/explodebar');
    await import('../../src/app/sample');
    await import('../../src/facesurf');
    await resetDisk();
    ls.data.clear();
    process.on('unhandledRejection', onRejection);
    process.on('uncaughtException', onException);
    window.addEventListener('error', onWindowError);
    // jsdom에 없는 ResizeObserver·matchMedia는 하는 일 없는 꼴로(넓은 화면 — 패널이 열린다, 시스템 테마는 밝음)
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
    // jsdom Blob에 없는 arrayBuffer(앱이 파일을 읽는 길) — 이 파일 동안만
    if (!saved.arrayBuffer)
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
    // main.ts와 같은 차례: 앱 → 번역층 → start
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    inner = app as unknown as Inner;
    unlocalize = await installLocalization(root);
    await app.start();
    await settle();
  });

  afterAll(async () => {
    closeMenu();
    closeDialog();
    unlocalize?.();
    root.remove();
    process.off('unhandledRejection', onRejection);
    process.off('uncaughtException', onException);
    window.removeEventListener('error', onWindowError);
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
    if (!saved.arrayBuffer) Reflect.deleteProperty(Blob.prototype, 'arrayBuffer');
    await resetDisk();
    ls.data.clear();
    fast.restore();
  });

  let fast: ReturnType<typeof fastApp>;
  /** 앱이 할 일이 없을 때까지(idle.ts) */
  const settle = (): Promise<void> => fast.settle();
  const toasts = (): HTMLElement => root.querySelector<HTMLElement>('.toasts')!;
  const toastTexts = (): string[] => [...toasts().children].map((t) => t.querySelector(':scope > span')?.textContent ?? '');
  /** 저장소에 대한 알림 글(최근 문서) */
  const storageToasts = (): string[] => toastTexts().filter((t) => /저장해 둔|최근 문서/.test(t));
  const card = (): HTMLElement => root.querySelector<HTMLElement>('section.recent')!;
  /** 최근 문서 줄 이름(차례 그대로) */
  const rows = (): string[] => [...root.querySelectorAll('.recent-list > .recent-row .recent-name')].map((e) => e.textContent ?? '');
  const idle = (): unknown[] => [app.loading, inner.busyEl.hidden, inner.client.busy];
  /** 최근 문서 줄의 열기 단추를 누른다(사용자 길 그대로 — openRecent) */
  function openRow(name: string): void {
    const b = [...root.querySelectorAll<HTMLButtonElement>('.recent-list > .recent-row > .recent-open')].find((x) => x.querySelector('.recent-name')?.textContent === name);
    expect([name, !!b]).toEqual([name, true]);
    b!.click();
  }
  /** 목록 첫 줄이 name이 될 때까지(남긴 뒤 다시 그림 — 조건·상한) */
  async function firstRow(name: string): Promise<void> {
    await vi.waitFor(
      () => {
        if (rows()[0] !== name) throw new Error(`${name}이(가) 아직 목록 맨 앞에 없음`);
      },
      { timeout: LIMIT_MS, interval: 10 },
    );
    await settle();
  }
  const wideKey = (): boolean => inner.resizer.el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', cancelable: true }));
  const stored = (): Record<string, string> => Object.fromEntries([...ls.data].sort(([a], [b]) => (a < b ? -1 : 1)));

  it('(가) 표시 설정은 묶음(JSON) 한 열쇠 — 다른 탭이 길이 단위·곡면 품질을 바꾼 뒤 이 탭이 소수 자리만 바꿔도 저장소의 다른 칸은 다른 탭 값(쓰기 직전 다시 읽어 바꾼 칸만), 이 탭 화면은 제 값(다른 탭을 따라가지 않음 — 어김 아님)', () => {
    try {
      ls.data.set(DISPLAY_KEY, JSON.stringify({ unit: 'mm', decimals: 3, quality: 'fine' }));
      app.setDisplay({ decimals: 1 });
      expect([JSON.parse(ls.data.get(DISPLAY_KEY) ?? 'null'), app.displaySettings, app.fmt.decimals]).toEqual([
        { unit: 'mm', decimals: 1, quality: 'fine' },
        { unit: 'file', decimals: 1, quality: 'normal' },
        1,
      ]);
    } finally {
      app.setDisplay({ decimals: 3 });
      ls.data.clear();
    }
  });

  it('(가) 테마·한 글자 키·패널 크기는 열쇠마다 값 하나 — 탭 하나만 쓰면 바꾼 값이 모두 남고, 다른 탭이 둔 테마·시트 높이는 이 탭이 다른 설정을 바꿔도 그대로(이 탭 테마는 제 값)', () => {
    try {
      app.setTheme('dark');
      app.setDisplay({ unit: 'in' });
      app.setDisplay({ decimals: 2 });
      inner.setLetterKeys(false);
      wideKey();
      const alone = stored();
      app.setTheme(null);
      app.setDisplay({ unit: 'file', decimals: 3 });
      inner.setLetterKeys(true);
      inner.resizer.el.dispatchEvent(new MouseEvent('dblclick'));
      const back = stored();
      ls.data.set(THEME_KEY, 'dark');
      ls.data.set(SHEET_H, '300');
      inner.setLetterKeys(false);
      wideKey();
      const mixed = stored();
      expect([alone, back, mixed, document.documentElement.dataset.theme]).toEqual([
        { [LETTERS]: 'view', [DISPLAY_KEY]: JSON.stringify({ unit: 'in', decimals: 2, quality: 'normal' }), [PANEL_W]: '716', [THEME_KEY]: 'dark' },
        { [LETTERS]: 'any', [DISPLAY_KEY]: JSON.stringify(DEFAULT_DISPLAY) },
        { [LETTERS]: 'view', [DISPLAY_KEY]: JSON.stringify(DEFAULT_DISPLAY), [PANEL_W]: '716', [SHEET_H]: '300', [THEME_KEY]: 'dark' },
        'light',
      ]);
    } finally {
      inner.setLetterKeys(true);
      inner.resizer.el.dispatchEvent(new MouseEvent('dblclick'));
      ls.data.clear();
    }
  });

  it('(나) 다른 탭이 지운 기록을 이 탭 목록에서 열면 이미 있는 「찾지 못해 목록에서 지웠습니다」 뒤 그 줄이 빠지고 연 문서·덮개 그대로, 다른 탭이 방금 남긴 기록은 이 탭이 파일을 열 때의 넘침 정리가 지우지 않는다', async () => {
    expect(await app.openFile(fileOf('gone.stp'))).toBe(true);
    await firstRow('gone.stp');
    expect(await app.openFile(fileOf('kept.stp'))).toBe(true);
    await firstRow('kept.stp');
    await tab('B', { t: Date.now() }).remove(recentId('gone.stp', N));
    // 이 탭은 다른 탭의 지움을 따라가지 않는다(storage 사건 없음 — 어김 아님): 줄이 남아 있다
    const stale = rows();
    const d = app.doc;
    toasts().replaceChildren();
    openRow('gone.stp');
    await vi.waitFor(
      () => {
        if (rows().includes('gone.stp')) throw new Error('지운 줄을 아직 빼지 않음');
      },
      { timeout: LIMIT_MS, interval: 10 },
    );
    await settle();
    expect([stale, storageToasts(), app.doc === d, idle(), rows()]).toEqual([['kept.stp', 'gone.stp'], [MISSING], true, IDLE, ['kept.stp']]);
    // 다른 탭이 오래된 기록 여섯과 방금 기록 하나를 남긴다(이 탭 목록은 그 전 그대로) → 이 탭이 파일을 열면 넘친 하나(가장 오래된 것)만 빠진다
    const clock = { t: 0 };
    const B = tab('B', clock);
    for (let i = 1; i <= 6; i++) {
      clock.t = i;
      await B.add(`old${i}.stp`, new Blob([SAMPLE]));
    }
    clock.t = Date.now();
    await B.add('theirs.stp', new Blob([SAMPLE]));
    const before = rows();
    expect(await app.openFile(fileOf('mine.stp'))).toBe(true);
    await firstRow('mine.stp');
    expect([before, rows(), card().hidden, idle()]).toEqual([['kept.stp'], ['mine.stp', 'theirs.stp', 'kept.stp', 'old6.stp', 'old5.stp', 'old4.stp', 'old3.stp', 'old2.stp'], false, IDLE]);
  }, 30_000);

  it('처음부터 잡히지 않은 약속 거부·예외가 없다', () => {
    expect(uncaught).toEqual([]);
  });
});
