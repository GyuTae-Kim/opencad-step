// @vitest-environment jsdom
/**
 * 530차: 홈 화면 앱 공유 받기(Android share_target — 서비스 워커 tools/sw-source.mjs가 받아 최근 문서 IndexedDB에 넣고 ?recent=<id>로 앱을 연다)를 서비스 워커 본문과
 * 실제 앱(StepApp — jsdom, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로 — openlink302 꼴)으로 끝까지 돌린다. 서비스 워커의 IndexedDB 가짜(저장소 둘)를
 * 앱 최근 문서 저장소(RecentBackend)로 그대로 읽어, 워커가 넣은 항목을 앱이 여는 길이 실제와 같다.
 * (가) 60 MB가 넘는 파일: 고치기 전에는 워커가 크기로 거절해(?share-error=too-big) 「공유한 파일이 60MB보다 커서 받지 못했습니다 — 파일 열기로 여십시오.」만 떴다 —
 *   고르기·끌어 놓기·설치 앱 파일 열기·넣은 화면·주소로 열기는 크기로 거절하지 않는다(2026-11-02 사용자 원칙 「크기로 거절하거나 자르지 않음」). 이제 넣고 열며,
 *   연 뒤 최근 문서에서 빼고(한 파일 60 MB 한도 — 고르기와 같은 규칙) 고르기와 같은 「60 MB가 넘는 파일은 최근 문서에 남기지 않습니다.」.
 * (나) 파일 여럿: 고치기 전에는 첫 파일만 말없이(STEP이 아니면 그 파일을 열다 실패) — 이제 끌어 놓기와 같이 이름으로 열 만한 첫 파일을 넣고 ?files=<수>,
 *   앱이 같은 「한 번에 파일 하나만 엽니다 — …을(를) 엽니다.」. 파일 하나·60 MB 아래는 그대로(최근 문서에 남음, 알림 없음).
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저(openlink302와 같은 목록). 13번: 기다림은 vi.waitFor(조건·상한)·마감 안 DOM 조용함뿐.
 *   18·19번: 가짜(Worker·캔버스·관찰자·matchMedia)와 듣개·주소는 파일 끝에 되돌린다.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { serviceWorkerSource } from '../../tools/sw-source.mjs';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { parseStartQuery, withoutOnceParams } from '../../src/app/files';
import { isolateText } from '../../src/app/ftext';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { errorText, type ParseOptions } from '../../src/app/protocol';
import { RECENT_MAX_SIZE, RecentStore, type RecentBackend, type RecentEntry } from '../../src/app/recent';
import { sampleStepText } from '../../src/app/sample';
import { fake2d, fakeGL } from './fakeview';

const SAMPLE_TEXT = sampleStepText();
const SAMPLE = new TextEncoder().encode(SAMPLE_TEXT);
const MB = 1024 * 1024;
/** 이미 있는 원문(사전 넷에 있음) */
const ONE_ONLY = (name: string): string => `한 번에 파일 하나만 엽니다 — ${isolateText(name)}을(를) 엽니다.`;
const NOT_KEPT = '60 MB가 넘는 파일은 최근 문서에 남기지 않습니다.';
const TOO_BIG = '공유한 파일이 60MB보다 커서 받지 못했습니다 — 파일 열기로 여십시오.';
const LIMIT_MS = 30_000;

/** 61 MB STEP 글(예제 DATA 절 첫 줄 앞에 긴 주석 — 해석은 주석을 건너뛴다) */
function bigStep(): Uint8Array<ArrayBuffer> {
  const at = SAMPLE_TEXT.indexOf('DATA;') + 'DATA;'.length;
  const pad = 61 * MB - SAMPLE.length;
  return new TextEncoder().encode(`${SAMPLE_TEXT.slice(0, at)}\n/*${' '.repeat(pad)}*/${SAMPLE_TEXT.slice(at)}`);
}

/** 서비스 워커 본문을 가짜 self·IndexedDB(저장소마다 Map)로 돌려 공유 받기 POST 하나를 보낸다(sw.test 꼴 — 캐시·fetch는 쓰지 않음) */
function runShare(db: Record<string, Map<unknown, unknown>>) {
  let onFetch: ((e: unknown) => void) | undefined;
  const indexedDB = {
    open() {
      const req: Record<string, unknown> & { result?: unknown } = {};
      setTimeout(() => {
        const dbo = {
          objectStoreNames: { contains: (n: string) => n in db },
          createObjectStore: (n: string) => void (db[n] = new Map()),
          deleteObjectStore: (n: string) => delete db[n],
          transaction() {
            const t: Record<string, unknown> = { objectStore: (n: string) => ({ put: (v: unknown, k?: unknown) => db[n]!.set(k ?? (v as { id: string }).id, v) }) };
            setTimeout(() => (t.oncomplete as () => void)?.(), 0);
            return t;
          },
          close() {},
        };
        req.result = dbo;
        (req.onupgradeneeded as (e: unknown) => void)?.({ oldVersion: Object.keys(db).length ? 2 : 0 });
        (req.onsuccess as () => void)?.();
      }, 0);
      return req;
    },
  };
  const self = {
    location: { origin: 'https://x.test' },
    registration: { scope: 'https://x.test/app/' },
    clients: { claim: async () => {} },
    skipWaiting: () => {},
    addEventListener: (t: string, f: (e: unknown) => void) => void (t === 'fetch' && (onFetch = f)),
  };
  new Function('self', 'caches', 'fetch', 'indexedDB', serviceWorkerSource({ version: 'v530', urls: ['./'] }))(self, {}, () => Promise.reject(new Error('네트워크 없음')), indexedDB);
  return async (files: File[]): Promise<string> => {
    let p: Promise<Response> | undefined;
    onFetch!({ request: { url: 'https://x.test/app/share-target', method: 'POST', headers: new Headers(), formData: async () => ({ getAll: () => files }) }, respondWith: (x: Promise<Response>) => (p = x) });
    const res = await p!;
    return res.headers.get('location')!;
  };
}

/** 서비스 워커가 쓴 저장소 둘(recent — 항목, recent-data — 바이트)을 그대로 읽고 쓰는 앱 최근 문서 저장소 */
function sharedBackend(db: Record<string, Map<unknown, unknown>>): RecentBackend {
  const meta = (): Map<string, RecentEntry> => (db['recent'] ??= new Map()) as Map<string, RecentEntry>;
  const bytes = (): Map<string, Blob> => (db['recent-data'] ??= new Map()) as Map<string, Blob>;
  return {
    entries: async () => [...meta().values()].map((e) => ({ ...e })),
    put: async (e, d) => void (meta().set(e.id, { ...e }), bytes().set(e.id, d)),
    touch: async (e) => void meta().set(e.id, { ...e }),
    data: async (id) => bytes().get(id) ?? null,
    remove: async (ids) => {
      for (const id of ids) meta().delete(id), bytes().delete(id);
    },
    clear: async () => (meta().clear(), bytes().clear()),
  };
}

/** 해석 워커 대신(화면 쪽 — openlink302 꼴: 같은 해석 함수) */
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
          (e: unknown) => this.onmessage?.({ data: { id: m.id, type: 'error', message: errorText(e) } }),
        );
      else if (m.type === 'surfaces') this.onmessage?.({ data: { id: m.id, type: 'surfaces', data: null } });
    }, 0);
  }
  terminate(): void {}
}

/** 앱 안쪽(시험에서만 읽는다) */
interface Inner {
  recent: RecentStore;
  recentList: HTMLElement;
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;

describe('530차 순수: ?files=<수>(공유 받기 파일 수 — 둘 이상인 정수만)·한 번 쓰는 인자로 지움', () => {
  it('parseStartQuery files·withoutOnceParams', () => {
    const page = 'https://example.test/app/';
    const files = (search: string): number | undefined => parseStartQuery(search, page).files;
    const table: [string, number | undefined][] = [
      ['?recent=a.stp%3A1&files=3', 3],
      ['?recent=a.stp%3A1&files=2', 2],
      ['?recent=a.stp%3A1&files=1', undefined],
      ['?recent=a.stp%3A1&files=', undefined],
      ['?recent=a.stp%3A1&files=2.5', undefined],
      ['?recent=a.stp%3A1&files=-4', undefined],
      ['?recent=a.stp%3A1&files=NaN', undefined],
      ['?recent=a.stp%3A1&files=1e400', undefined],
      ['?recent=a.stp%3A1', undefined],
    ];
    expect(table.filter(([s, want]) => files(s) !== want).map(([s, want]) => `${s} → ${files(s)} (기대 ${want})`)).toEqual([]);
    // 없으면 칸도 없다(앞 판 물음 꼴 그대로 — JSON 비교 표가 바뀌지 않게)
    expect('files' in parseStartQuery('?recent=a', page)).toBe(false);
    expect(withoutOnceParams('https://x.test/app/?recent=a.stp%3A1&files=3&sample#view=sel:0')).toBe('/app/?sample=#view=sel:0');
  });
});

describe('530차 공유 받기: 크기로 거절하지 않음·여럿이면 「한 번에 파일 하나만」(서비스 워커 → 실제 앱)', () => {
  const saved = {
    href: location.href,
    worker: g.Worker,
    getContext: HTMLCanvasElement.prototype.getContext,
    rect: Element.prototype.getBoundingClientRect,
    ro: g.ResizeObserver,
    mm: g.matchMedia,
    arrayBuffer: Object.getOwnPropertyDescriptor(Blob.prototype, 'arrayBuffer'),
  };
  const uncaught: string[] = [];
  const onRejection = (r: unknown): void => void uncaught.push(`unhandledRejection: ${errorText(r)}`);
  const onException = (e: unknown): void => void uncaught.push(`uncaughtException: ${errorText(e)}`);
  const roots: HTMLElement[] = [];

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(openlink302와 같은 목록)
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
    // jsdom Blob에 없는 arrayBuffer(앱이 파일을 읽는 길 — bfcache274 꼴) — 이 파일 동안만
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
  });

  afterAll(() => {
    closeMenu();
    closeDialog();
    for (const r of roots) r.remove();
    process.off('unhandledRejection', onRejection);
    process.off('uncaughtException', onException);
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
    if (!saved.arrayBuffer) Reflect.deleteProperty(Blob.prototype, 'arrayBuffer');
    history.replaceState(null, '', saved.href);
  });

  const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  /** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번) */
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
  /** [갈래, 글] — 그 앱 뿌리의 알림 */
  const toastList = (r: HTMLElement): [string, string][] =>
    [...r.querySelectorAll<HTMLElement>('.toasts > .toast')].map((t) => [t.classList.contains('error') ? 'error' : t.classList.contains('warn') ? 'warn' : 'info', t.querySelector(':scope > span')?.textContent ?? '']);

  /** 공유 시트가 파일들을 넘김 → 서비스 워커가 넘긴 주소로 새 앱을 세워 시작(그 저장소를 최근 문서로) → 문서를 다 열 때까지 */
  async function share(files: File[]): Promise<{ to: string; a: StepApp; r: HTMLElement; db: Record<string, Map<unknown, unknown>> }> {
    const db: Record<string, Map<unknown, unknown>> = {};
    const to = await runShare(db)(files);
    const u = new URL(to);
    history.replaceState(null, '', `${u.search}${u.hash}`);
    const r = document.createElement('div');
    document.body.append(r);
    roots.push(r);
    const a = new StepApp(r);
    (a as unknown as Inner).recent = new RecentStore(sharedBackend(db));
    await a.start();
    await vi.waitFor(
      () => {
        if (a.loading) throw new Error('아직 여는 중');
      },
      { timeout: LIMIT_MS, interval: 20 },
    );
    await settle();
    return { to, a, r, db };
  }
  const rowsOf = (a: StepApp): string[] => [...(a as unknown as Inner).recentList.querySelectorAll('.recent-name')].map((e) => e.textContent ?? '');

  it('(가) 60 MB가 넘는 공유 파일도 받아 연다 — 「60MB보다 커서 받지 못했습니다」가 아니라 고르기와 같이 열고 최근 문서에서 뺀다(「남기지 않습니다」)', async () => {
    const bytes = bigStep();
    expect(bytes.length).toBeGreaterThan(RECENT_MAX_SIZE);
    const { to, a, r, db } = await share([new File([bytes], 'big530.stp')]);
    const id = `big530.stp:${bytes.length}`;
    const got = { to, doc: a.doc?.name ?? null, toasts: toastList(r), left: [...(db['recent']?.keys() ?? [])], bytesLeft: [...(db['recent-data']?.keys() ?? [])], rows: rowsOf(a), search: location.search };
    expect(got).toEqual({ to: `https://x.test/app/?recent=${encodeURIComponent(id)}`, doc: 'big530.stp', toasts: [['info', NOT_KEPT]], left: [], bytesLeft: [], rows: [], search: '' });
    expect(got.toasts.some(([, t]) => t === TOO_BIG)).toBe(false);
    expect(uncaught).toEqual([]);
  }, 60_000);

  it('(나) 파일 여럿이면 이름으로 열 만한 첫 파일을 넣고 ?files=<수> — 앱은 그 파일을 열고 끌어 놓기와 같은 「한 번에 파일 하나만」, 한 번 쓰는 인자는 주소에서 지운다', async () => {
    const files = [new File(['메모'], 'note530.txt'), new File([SAMPLE], 'b530.stp'), new File([SAMPLE], 'c530.stp')];
    const { to, a, r, db } = await share(files);
    const id = `b530.stp:${SAMPLE.length}`;
    const got = { to, doc: a.doc?.name ?? null, toasts: toastList(r), kept: [...(db['recent']?.keys() ?? [])], rows: rowsOf(a), search: location.search };
    expect(got).toEqual({ to: `https://x.test/app/?recent=${encodeURIComponent(id)}&files=3`, doc: 'b530.stp', toasts: [['info', ONE_ONLY('b530.stp')]], kept: [id], rows: ['b530.stp'], search: '' });
    expect(uncaught).toEqual([]);
  }, 30_000);

  it('(나) 대조: 파일 하나·60 MB 아래는 그대로 — ?files 없음·알림 없음·최근 문서에 남음, 여럿인데 열 만한 이름이 없으면 첫 파일(앱이 까닭 글)', async () => {
    const one = await share([new File([SAMPLE], 'one530.stp')]);
    const oneId = `one530.stp:${SAMPLE.length}`;
    expect({ to: one.to, doc: one.a.doc?.name ?? null, toasts: toastList(one.r), kept: [...(one.db['recent']?.keys() ?? [])] }).toEqual({ to: `https://x.test/app/?recent=${encodeURIComponent(oneId)}`, doc: 'one530.stp', toasts: [], kept: [oneId] });
    one.r.remove();
    const two = await share([new File(['a'], 'x530.txt'), new File(['bb'], 'y530.txt')]);
    expect({ to: two.to, doc: two.a.doc?.name ?? null, first: toastList(two.r)[0] }).toEqual({ to: `https://x.test/app/?recent=${encodeURIComponent('x530.txt:1')}&files=2`, doc: null, first: ['info', ONE_ONLY('x530.txt')] });
    expect(uncaught).toEqual([]);
  }, 30_000);
});
