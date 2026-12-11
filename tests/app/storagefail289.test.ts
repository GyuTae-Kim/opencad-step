// @vitest-environment jsdom
/**
 * 289차(재발 막기): 저장 실패 견딤 — 브라우저 저장소(localStorage·IndexedDB·Cache Storage)는 쓰기가 실패할 수 있다(저장 공간 가득 QuotaExceededError,
 * 사생활 보호 창·막힌 사이트 자료 SecurityError, IndexedDB 거래 끊김(onabort)·요청 거절(onerror), 다른 탭이 지운 저장소). 리드가 적어 둔 기준:
 * (가) 쓰기가 실패해도 앱이 던지지 않고(처리하지 않은 거절 0) 화면 상태는 고른 대로(저장만 못 함), (나) 남기지 못한 것(최근 파일)을 남은 것처럼 보이지 않음,
 * (다) 다음 쓰기에서 다시 시도하고(한 번 실패로 저장소를 끄지 않음) 실패가 되풀이돼도 알림을 거듭 띄우지 않음, (라) 저장 실패를 핑계로 사용자 자료를 지우는 길이 없음,
 * (마) 읽기 실패(망가진 값·IndexedDB 읽기 거절)면 기본값으로.
 * - 1부 소스 글: (라) 지우는 자리 표(.runtime/r289 (A) 표 — 새 자리면 실패), (가) 서비스 워커 캐시 넣기마다 거절 받기.
 * - 2부 서비스 워커(tools/sw-source.mjs를 가짜 self·caches·fetch로 — sw.test 꼴): 캐시 넣기가 QuotaExceededError로 거절돼도 처리하지 않은 거절 0.
 * - 3부 실제 앱(StepApp — jsdom, main.ts 차례: 앱 → 번역층 → start, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로 — storage256 꼴):
 *   Storage.prototype.setItem·getItem을 던지게(QuotaExceededError·SecurityError DOMException — vi.spyOn), 작은 가짜 IndexedDB(put → 거래 끊김·요청 거절,
 *   getAll 거절, 지우기 셈)로 테마·표시 설정·한 글자 키·패널 폭·최근 파일 넣기를 해 본다. 시험은 어긴 것 목록 전체를 메시지로 낸다.
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저(256·288차와 같은 목록). 13번: 기다림은 마감 안 DOM 조용함·vi.waitFor(조건·상한)뿐.
 *   18·19번: 파일 끝에 바꾼 프로토타입(Storage — vi.spyOn)·가짜 indexedDB·가짜(matchMedia·Worker·getContext·ResizeObserver·rect·Blob arrayBuffer)를 모두 되돌린다.
 * src·tools를 소스 글로 읽는다(ci-guard 12번 — 아래 파일의 저장소 지우기 줄·서비스 워커 캐시 줄을 바꾸면 이 시험도).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { DEFAULT_DISPLAY, DISPLAY_KEY } from '../../src/app/display';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { errorText, type ParseOptions } from '../../src/app/protocol';
import { indexedDbBackend, RECENT_DATA_STORE, RECENT_STORE, RecentStore } from '../../src/app/recent';
import { sampleStepText } from '../../src/app/sample';
import { THEME_KEY } from '../../src/app/theme';
import { serviceWorkerSource } from '../../tools/sw-source.mjs';
import { fake2d, fakeGL } from './fakeview';

const ROOT = join(__dirname, '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
/** dir 아래 .ts 전부(저장소 기준 경로, 이름 차례) */
function tsFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir))
    .sort()
    .flatMap((f) => (statSync(join(ROOT, dir, f)).isDirectory() ? tsFiles(`${dir}/${f}`) : f.endsWith('.ts') ? [`${dir}/${f}`] : []));
}
/** 줄머리 주석(/** … *\/·//)을 뺀 코드(252·288차와 같은 꼴) */
const codeOf = (t: string): string => t.replace(/^\s*\/\*[\s\S]*?\*\//gm, '').replace(/^\s*\/\/.*$/gm, '');
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

const SW = 'tools/sw-source.mjs';
const LETTERS = 'opencad-step-letter-keys';
const PANEL_W = 'opencad-step.panelWidth';

/** 잡히지 않은 약속 거부·예외(process·창 — 파일 전체) */
const uncaught: string[] = [];
const onRejection = (r: unknown): void => void uncaught.push(`unhandledRejection: ${errorText(r)}`);
const onException = (e: unknown): void => void uncaught.push(`uncaughtException: ${errorText(e)}`);
const onWindowError = (ev: ErrorEvent): void => void uncaught.push(`window error: ${ev.message}`);
beforeAll(() => {
  process.on('unhandledRejection', onRejection);
  process.on('uncaughtException', onException);
  window.addEventListener('error', onWindowError);
});
afterAll(() => {
  process.off('unhandledRejection', onRejection);
  process.off('uncaughtException', onException);
  window.removeEventListener('error', onWindowError);
});

const quota = (): DOMException => new DOMException("Failed to execute 'setItem' on 'Storage': Setting the value exceeded the quota.", 'QuotaExceededError');
const insecure = (): DOMException => new DOMException('The operation is insecure.', 'SecurityError');

// ───────────────────────── 1부: 소스 글 ─────────────────────────

/** 저장한 것을 지우는 꼴: localStorage removeItem, IndexedDB 저장소 delete·clear·deleteObjectStore·deleteDatabase, Cache Storage delete, 최근 문서 저장소 remove·clear */
const WIPE = /\.removeItem\(|(?:objectStore\([^)]*\)|caches)\.delete\(|objectStore\([^)]*\)\.clear\(\)|deleteObjectStore\(|deleteDatabase\(|\.(?:backend\??|recent)\.(?:remove|clear)\(/g;
/**
 * 지우는 자리 표(파일 → [수, 판정표 id·까닭]) — 새 자리는 .runtime/r289 (A) 표에 판정을 적어야 통과. 저장 실패 때 자리를 내려고 지우는 길은 두지 않았다(영구 삭제는 사용자 확인 몫) —
 * 492차 풀림(하나만): 최근 문서 넣기가 QuotaExceededError면 앱이 쥔 옛 사본(가장 오래된 최근 문서 — 사용자 원본 파일 아님)을 지워 자리를 낸다(MDN Storage quotas and
 * eviction criteria 「Freeing up space by deleting data before storing new data is also recommended.」 — tests/app/resolve492.test.ts). 다른 저장 실패는 그대로 지우지 않는다
 */
const WIPES: Record<string, [number, string]> = {
  'src/app/app.ts': [3, 'I8 ✕·모두 지우기(사용자) · I7 저장한 바이트가 없는 항목(찾지 못함 알림 뒤)'],
  'src/app/recent.ts': [9, 'I8 remove·clear 몸 넷 · I5 넘침(RECENT_MAX — 있던 동작) · I2 판 1 → 2 올림 · 492차 가득 참이면 가장 오래된 최근 문서부터 지워 자리를 냄(MDN 권고)'],
  'src/app/resize.ts': [1, 'S10 손잡이 두 번 누름(기본 크기 — 사용자)'],
  'src/app/theme.ts': [1, 'S2 「시스템 설정 따름」 고름(사용자)'],
  [SW]: [2, 'C4 새 판 활성 때 옛 판 캐시 · I10 공유 받기 판 1 → 2 올림'],
};

describe('289차 저장 실패(소스 글 — 판정표 바탕)', () => {
  it('(라) 지우는 자리 표: src 전체 .ts와 서비스 워커에서 저장한 것을 지우는 꼴이 표와 같다 — 저장 실패를 핑계로 지우는 새 길이 생기면 실패', () => {
    const got: Record<string, number> = {};
    for (const f of [...tsFiles('src'), SW]) {
      const n = [...codeOf(read(f)).matchAll(WIPE)].length;
      if (n) got[f] = n;
    }
    expect(got).toEqual(Object.fromEntries(Object.entries(WIPES).map(([f, [n]]) => [f, n])));
  });

  // 301차: 페이지(네트워크 먼저)는 이 판의 것일 때만 담는다(swupdate301 (마)) — 넣기 줄은 그대로 둘(페이지·빌드 결과)
  it('(가) 서비스 워커의 캐시 넣기(페이지·빌드 결과)는 줄마다 거절을 받는다(.catch) — 가득 차면 서비스 워커에 처리하지 않은 거절이 남았다', () => {
    const lines = read(SW)
      .split('\n')
      .filter((l) => l.includes('caches.open(CACHE).then((c) => c.put('));
    const bad = lines.filter((l) => !l.includes('.catch(')).map((l) => l.trim());
    expect([lines.length, bad], bad.join('\n')).toEqual([2, []]);
  });
});

// ───────────────────────── 2부: 서비스 워커 ─────────────────────────

describe('289차 서비스 워커: 캐시 넣기가 QuotaExceededError로 거절돼도', () => {
  it('(가) 페이지(네트워크 먼저)·빌드 결과(담아 둔 것 먼저) 응답은 그대로, 처리하지 않은 거절 0', async () => {
    const bad: string[] = [];
    const listeners = new Map<string, (e: unknown) => void>();
    let puts = 0;
    const caches = {
      open: async () => ({
        put: async () => {
          puts++;
          throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
        },
        match: async () => undefined,
        addAll: async () => undefined,
      }),
      match: async () => undefined,
      keys: async () => [],
      delete: async () => true,
    };
    const self = {
      location: { origin: 'https://x.test' },
      registration: { scope: 'https://x.test/app/' },
      clients: { claim: async () => {} },
      skipWaiting: () => {},
      addEventListener: (t: string, f: (e: unknown) => void) => listeners.set(t, f),
    };
    // 301차: 페이지는 글을 읽어 이 판의 것일 때만 담는다 — 빌드 결과를 부르지 않는 빈 글(담는 길)
    const net = (url: string) => ({ ok: true, type: 'basic', status: 200, url, text: async () => '', clone() {
      return this;
    } });
    const fetch = async (r: { url: string }) => net(r.url);
    class Request {
      constructor(readonly url: string) {}
    }
    new Function('self', 'caches', 'fetch', 'indexedDB', 'Request', serviceWorkerSource({ version: 'v1', urls: ['./', 'assets/a.js'] }))(self, caches, fetch, {}, Request);
    const fire = async (url: string, mode: string): Promise<string | null> => {
      let p: Promise<{ url: string }> | undefined;
      listeners.get('fetch')!({ request: { url, method: 'GET', mode, headers: { get: () => null } }, respondWith: (x: Promise<{ url: string }>) => (p = x) });
      return p ? (await p).url : null;
    };
    const before = uncaught.length;
    const got = [await fire('https://x.test/app/', 'navigate'), await fire('https://x.test/app/assets/b.js', 'no-cors')];
    // 처리하지 않은 거절은 마이크로태스크가 빈 뒤 알린다 — 조건(넣기 둘 — 301차: 페이지는 글을 읽은 뒤)과 짧은 마감 안에서 기다린다
    await vi.waitFor(() => expect(puts).toBe(2), { timeout: 2000, interval: 5 });
    await new Promise((r) => setTimeout(r, 30));
    if (!same(got, ['https://x.test/app/', 'https://x.test/app/assets/b.js'])) bad.push(`응답이 그대로가 아님: ${JSON.stringify(got)}`);
    bad.push(...uncaught.splice(before));
    expect(bad, bad.join('\n')).toEqual([]);
  });
});

// ───────────────────────── 3부: 실제 앱 ─────────────────────────

/** Storage 프로토타입 바꿔치기: set·get이 있으면 그 예외를 던진다. 쓰기 시도·지우기 수를 센다 */
const store = { set: null as null | (() => DOMException), get: null as null | (() => DOMException), sets: 0, removes: 0 };
const real = { set: Storage.prototype.setItem, get: Storage.prototype.getItem, remove: Storage.prototype.removeItem };
const stored = (k: string): string | null => real.get.call(localStorage, k);

type Handler = ((ev: unknown) => void) | null;
interface FakeRequest {
  result: unknown;
  error: DOMException | null;
  onsuccess: Handler;
  onerror: Handler;
  onblocked?: Handler;
  onupgradeneeded?: Handler;
}
/**
 * 작은 가짜 IndexedDB(recent.ts가 쓰는 꼴만 — storage256 꼴): write abort — put이 커밋에서 QuotaExceededError로 거래가 끊김(onabort만), reject — put 요청 오류 →
 * 거래 오류 → 끊김, read fail — getAll 요청 오류. 실패한 거래는 아무것도 쓰지 않는다. 지우기(delete·clear)를 센다. 일은 마이크로태스크로 끝난다
 */
const idb = {
  write: 'ok' as 'ok' | 'abort' | 'reject',
  read: 'ok' as 'ok' | 'fail',
  stores: new Map<string, Map<unknown, unknown>>([
    [RECENT_STORE, new Map()],
    [RECENT_DATA_STORE, new Map()],
  ]),
  deletes: 0,
  failed: 0,
};
const later = (f: () => void): void => void Promise.resolve().then(f);
function fakeTransaction(names: readonly string[]): unknown {
  const jobs: [FakeRequest, () => unknown][] = [];
  let failing: 'abort' | 'reject' | null = null;
  const op = (run: () => unknown): FakeRequest => {
    const r: FakeRequest = { result: undefined, error: null, onsuccess: null, onerror: null };
    jobs.push([r, run]);
    return r;
  };
  const t = {
    error: null as DOMException | null,
    oncomplete: null as Handler,
    onerror: null as Handler,
    onabort: null as Handler,
    objectStore(name: string) {
      const m = idb.stores.get(name);
      if (!m || !names.includes(name)) throw new DOMException(`No objectStore named ${name} in this transaction.`, 'NotFoundError');
      return {
        getAll: () =>
          op(() => {
            if (idb.read === 'fail') failing = 'reject';
            return [...m.values()];
          }),
        get: (k: unknown) => op(() => m.get(k)),
        put: (v: unknown, k?: unknown) =>
          op(() => {
            if (idb.write !== 'ok') return void (failing = idb.write);
            m.set(k ?? (v as { id?: unknown }).id, v);
            return k;
          }),
        delete: (k: unknown) =>
          op(() => {
            idb.deletes++;
            m.delete(k);
          }),
        clear: () =>
          op(() => {
            idb.deletes++;
            m.clear();
          }),
      };
    },
  };
  later(() => {
    for (const [r, run] of jobs) r.result = run();
    if (failing) {
      idb.failed++;
      if (failing === 'reject') {
        const r = jobs[0]![0];
        r.error = new DOMException('Internal error.', 'UnknownError');
        r.onerror?.({});
        t.error = r.error;
        t.onerror?.({});
      } else t.error = new DOMException('The quota has been exceeded.', 'QuotaExceededError');
      t.onabort?.({});
      return;
    }
    for (const [r] of jobs) r.onsuccess?.({});
    t.oncomplete?.({});
  });
  return t;
}
const fakeIndexedDB = {
  open(_name: string, _version?: number): FakeRequest {
    const req: FakeRequest = { result: undefined, error: null, onsuccess: null, onerror: null, onblocked: null, onupgradeneeded: null };
    later(() => {
      req.result = {
        objectStoreNames: { contains: (n: string) => idb.stores.has(n) },
        transaction: (n: string | string[]) => fakeTransaction(typeof n === 'string' ? [n] : n),
        close: () => {},
      };
      req.onsuccess?.({});
    });
    return req;
  },
};

const SAMPLE = new TextEncoder().encode(sampleStepText());
/** 끝나야 하는 상한(ms) */
const LIMIT_MS = 5_000;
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
  refreshRecent(): Promise<void>;
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;

describe('289차 실제 앱: 저장소 쓰기·읽기가 실패해도', () => {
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
    idb: Object.getOwnPropertyDescriptor(globalThis, 'indexedDB'),
    arrayBuffer: Object.getOwnPropertyDescriptor(Blob.prototype, 'arrayBuffer'),
  };

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(256·288차와 같은 목록)
    await import('opencad-viewer3d/mergegl');
    await import('opencad-viewer3d/pickpreview');
    await import('../../src/app/viewerkit');
    await import('../../src/app/tangent');
    await import('../../src/app/export');
    await import('../../src/app/selink');
    await import('../../src/app/explodebar');
    await import('../../src/app/sample');
    await import('../../src/facesurf');
    g.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
    // 넓은 화면·밝은 시스템 테마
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
    // Storage 프로토타입(지시문 꼴): 쓰기·읽기가 store.set·get이면 던진다, 지우기를 센다
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, k: string, v: string): void {
      store.sets++;
      if (store.set) throw store.set();
      real.set.call(this, k, v);
    });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(function (this: Storage, k: string): string | null {
      if (store.get) throw store.get();
      return real.get.call(this, k);
    });
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(function (this: Storage, k: string): void {
      store.removes++;
      real.remove.call(this, k);
    });
    Object.defineProperty(globalThis, 'indexedDB', { configurable: true, writable: true, value: fakeIndexedDB });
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

  afterAll(() => {
    closeMenu();
    closeDialog();
    unlocalize?.();
    root?.remove();
    // 18·19번: 바꾼 프로토타입·가짜를 모두 되돌린다(같은 조각의 다른 파일에 새지 않게)
    vi.restoreAllMocks();
    if (Storage.prototype.setItem !== real.set) Storage.prototype.setItem = real.set;
    if (Storage.prototype.getItem !== real.get) Storage.prototype.getItem = real.get;
    if (Storage.prototype.removeItem !== real.remove) Storage.prototype.removeItem = real.remove;
    localStorage.clear();
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
    if (saved.idb) Object.defineProperty(globalThis, 'indexedDB', saved.idb);
    else Reflect.deleteProperty(globalThis, 'indexedDB');
    if (!saved.arrayBuffer) Reflect.deleteProperty(Blob.prototype, 'arrayBuffer');
  });

  const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  /** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, 256차와 같음) */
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
  const toastTexts = (): string[] => [...root.querySelectorAll('.toasts > .toast')].map((t) => t.querySelector(':scope > span')?.textContent ?? '');
  const card = (): HTMLElement => root.querySelector<HTMLElement>('section.recent')!;
  /** 최근 문서 줄 이름(차례 그대로) */
  const rows = (): string[] => [...root.querySelectorAll('.recent-list > .recent-row .recent-name')].map((e) => e.textContent ?? '');
  const idle = (): unknown[] => [app.loading, inner.busyEl.hidden, inner.client.busy];
  /** 시작하지 않고 세우기만 한 앱(생성자가 설정 넷을 읽는다) */
  function bare(): { other: StepApp; el: HTMLElement } {
    const el = document.createElement('div');
    document.body.append(el);
    return { other: new StepApp(el), el };
  }
  const screen = (a: StepApp, el: HTMLElement): unknown[] => [document.documentElement.dataset.theme, a.displaySettings, a.lettersOutside, el.style.getPropertyValue('--panel-w')];

  it('(가)·(다)·(라) 가득 참(setItem이 QuotaExceededError) — 테마·표시 설정·한 글자 키·패널 폭은 이 창에서 고른 대로, 알림·지우기 없음; 자리가 나면 다음 쓰기가 앞서 못 쓴 칸까지 남긴다', () => {
    const bad: string[] = [];
    const toasts = toastTexts().length;
    const removes = store.removes;
    store.set = quota;
    app.setTheme('dark');
    app.setDisplay({ unit: 'mm' });
    inner.setLetterKeys(false);
    inner.resizer.el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', cancelable: true }));
    const now = screen(app, root);
    if (!same(now.slice(0, 3), ['dark', { unit: 'mm', decimals: 3, quality: 'normal' }, false]) || !now[3]) bad.push(`가득 찬 동안 화면 상태가 고른 대로가 아님: ${JSON.stringify(now)}`);
    // 같은 실패가 되풀이돼도(설정을 또 바꿈) 던지지 않고 알림 없음
    app.setDisplay({ decimals: 4 });
    app.setTheme('dark');
    const kept = [THEME_KEY, DISPLAY_KEY, LETTERS, PANEL_W].filter((k) => stored(k) !== null);
    if (kept.length) bad.push(`가득 찬 동안 남은 열쇠(가짜 잘못): ${kept.join(', ')}`);
    if (toastTexts().length !== toasts) bad.push(`가득 참 알림: ${toastTexts().slice(toasts).join(' / ')}`);
    // 자리가 남: 다음 쓰기(다른 칸 — 소수 자리)가 앞서 못 쓴 칸(길이 단위 mm)까지 남기고, 테마·한 글자 키도 다음 고름에 남는다(한 번 실패로 저장소를 끄지 않음)
    store.set = null;
    const sets = store.sets;
    app.setDisplay({ decimals: 2 });
    const display = JSON.parse(stored(DISPLAY_KEY) ?? 'null') as unknown;
    if (!same(display, { unit: 'mm', decimals: 2, quality: 'normal' }))
      bad.push(`자리가 난 뒤 표시 설정 쓰기가 앞서 못 쓴 칸을 남기지 않음(다시 열면 그 칸만 옛 값): ${JSON.stringify(display)} — 화면 ${JSON.stringify(app.displaySettings)}`);
    app.setTheme('dark');
    inner.setLetterKeys(false);
    if (!same([stored(THEME_KEY), stored(LETTERS)], ['dark', 'view'])) bad.push(`자리가 난 뒤 테마·한 글자 키가 남지 않음: ${JSON.stringify([stored(THEME_KEY), stored(LETTERS)])}`);
    if (store.sets <= sets) bad.push('자리가 난 뒤 쓰기를 하지 않음(한 번 실패로 저장소를 끔)');
    if (store.removes !== removes) bad.push(`지우는 호출(removeItem) ${store.removes - removes}번`);
    // 되돌림(이 시험이 바꾼 설정 — 사용자 길 그대로)
    app.setTheme(null);
    app.setDisplay(DEFAULT_DISPLAY);
    inner.setLetterKeys(true);
    inner.resizer.el.dispatchEvent(new MouseEvent('dblclick'));
    expect([bad, uncaught], bad.join('\n')).toEqual([[], []]);
  });

  it('(가)·(마) 막힘(getItem·setItem이 SecurityError)·깨진 값 — 새로 세운 앱은 기본값으로 서고, 바꾸면 이 창에서는 고른 대로', () => {
    const bad: string[] = [];
    store.get = insecure;
    store.set = insecure;
    try {
      const { other, el } = bare();
      const first = screen(other, el);
      if (!same(first, ['light', DEFAULT_DISPLAY, true, ''])) bad.push(`막힌 저장소로 선 앱이 기본값이 아님: ${JSON.stringify(first)}`);
      other.setTheme('dark');
      other.setDisplay({ unit: 'in' });
      (other as unknown as Inner).setLetterKeys(false);
      const now = screen(other, el).slice(0, 3);
      if (!same(now, ['dark', { unit: 'in', decimals: 3, quality: 'normal' }, false])) bad.push(`막힌 동안 고른 것이 화면에 남지 않음: ${JSON.stringify(now)}`);
      el.remove();
    } finally {
      store.get = null;
      store.set = null;
    }
    // 깨진 값(JSON이 아님·모르는 값)
    real.set.call(localStorage, THEME_KEY, 'purple');
    real.set.call(localStorage, DISPLAY_KEY, '{not json');
    real.set.call(localStorage, LETTERS, 'maybe');
    real.set.call(localStorage, PANEL_W, 'abc');
    const { other, el } = bare();
    const broken = screen(other, el);
    if (!same(broken, ['light', DEFAULT_DISPLAY, true, ''])) bad.push(`깨진 값으로 선 앱이 기본값이 아님: ${JSON.stringify(broken)}`);
    el.remove();
    for (const k of [THEME_KEY, DISPLAY_KEY, LETTERS, PANEL_W]) real.remove.call(localStorage, k);
    // 이 시험이 문서 테마를 바꿨다 — 앱의 고른 값(시스템)으로 다시 건다
    app.setTheme(null);
    expect([bad, uncaught], bad.join('\n')).toEqual([[], []]);
  });

  it('(나)·(다)·(라) 최근 파일 — put이 거래 끊김(QuotaExceededError)·요청 거절로 실패하면 연 문서는 열린 채, 목록은 그 파일을 남은 것처럼 보이지 않고 알림을 거듭 띄우지 않으며 지우는 호출 0; 자리가 나면 다음 열기에 남긴다', async () => {
    const bad: string[] = [];
    const deletes = idb.deletes;
    const removes = store.removes;
    const toasts = toastTexts().length;
    for (const [how, name] of [
      ['abort', 'quota-a.stp'],
      ['reject', 'reject-b.stp'],
      ['abort', 'quota-c.stp'],
    ] as const) {
      idb.write = how;
      const failed = idb.failed;
      if (!(await app.openFile(fileOf(name)))) bad.push(`${how}: ${name}이(가) 열리지 않음`);
      await settle();
      if (app.doc?.name !== name || !same(idle(), IDLE)) bad.push(`${how}: 연 문서·덮개가 그대로가 아님 ${JSON.stringify([app.doc?.name, idle()])}`);
      if (idb.failed === failed) bad.push(`${how}: 가짜가 쓰기를 거절하지 않음(시험 잘못)`);
      if (rows().includes(name)) bad.push(`${how}: 남기지 못한 ${name}이(가) 최근 목록에 보임(다음에 열면 없음)`);
    }
    if (toastTexts().length !== toasts) bad.push(`저장 실패 알림(되풀이): ${toastTexts().slice(toasts).join(' / ')}`);
    if (idb.deletes !== deletes) bad.push(`저장 실패 동안 IndexedDB 지우기 ${idb.deletes - deletes}번`);
    if (store.removes !== removes) bad.push(`저장 실패 동안 removeItem ${store.removes - removes}번`);
    // 자리가 남: 다음 열기에서 다시 남기고 목록에 보인다
    idb.write = 'ok';
    if (!(await app.openFile(fileOf('ok-d.stp')))) bad.push('ok-d.stp가 열리지 않음');
    await settle();
    if (!same([rows(), card().hidden], [['ok-d.stp'], false])) bad.push(`자리가 난 뒤 다시 남기지 않음: ${JSON.stringify([rows(), card().hidden])}`);
    // 다음에 열면(새 저장소 연결) 보일 목록 = 지금 화면 목록
    const next = (await new RecentStore(indexedDbBackend()).list()).map((e) => e.name);
    if (!same(next, rows())) bad.push(`다음에 열면 보일 목록 ${JSON.stringify(next)} ≠ 화면 목록 ${JSON.stringify(rows())}`);
    expect([bad, uncaught], bad.join('\n')).toEqual([[], []]);
  }, 30_000);

  it('(마) 읽기 실패 — 목록 읽기(getAll)가 거절되면 목록은 조용히 빈 채(알림·던짐 없음), 다시 되면 저장된 목록을 다시 그린다', async () => {
    const bad: string[] = [];
    const toasts = toastTexts().length;
    idb.read = 'fail';
    const failed = idb.failed;
    await inner.refreshRecent();
    await settle();
    if (idb.failed === failed) bad.push('가짜가 읽기를 거절하지 않음(시험 잘못)');
    if (!same([rows(), card().hidden], [[], true])) bad.push(`읽기 실패 뒤 목록: ${JSON.stringify([rows(), card().hidden])}`);
    idb.read = 'ok';
    await inner.refreshRecent();
    await settle();
    if (!same([rows(), card().hidden], [['ok-d.stp'], false])) bad.push(`다시 읽은 목록: ${JSON.stringify([rows(), card().hidden])}`);
    if (toastTexts().length !== toasts) bad.push(`읽기 실패 알림: ${toastTexts().slice(toasts).join(' / ')}`);
    await vi.waitFor(() => expect(app.loading).toBe(null), { timeout: LIMIT_MS, interval: 10 });
    expect([bad, uncaught], bad.join('\n')).toEqual([[], []]);
  });
});
