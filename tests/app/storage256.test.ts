// @vitest-environment jsdom
/**
 * 256차(재발 막기): 저장소 실패 견딤 — 브라우저 저장소가 막히거나(사생활 보호 창·저장소 끔·액자 안: localStorage에 닿기만 해도 SecurityError, IndexedDB 열기가
 * onerror·onblocked로 끝나거나 던짐) 가득 차거나(QuotaExceededError — 설정 쓰기·잘 연 파일을 최근 문서에 남기기, 휴대폰은 한도가 작다) 깨져도(JSON이 아님·
 * 옛 판 꼴·범위 밖 수·모양이 틀린 기록) 앱은 파일을 열고 보는 일을 그대로 한다(리드가 적어 둔 기준): (가) 잡히지 않은 예외·약속 거부 0, (나) 파일 열기·예제 열기·
 * 보기가 그대로(잘 연 뒤 최근 문서 남기기가 실패해도 그 문서는 열림), (다) 설정은 기본값으로 쓰이고 바꾸면 그 창에서는 들음, (라) 최근 문서가 실패하면 이미 있는
 * 알림 글 또는 조용한 빈 목록이고 덮개·바쁨 표시가 남지 않음, (마) 깨진 값은 기본값(또는 쓸 수 있는 범위 안)으로.
 * - 감사 표(README 개발 절 256차 문단·.runtime 표와 같은 id — S1~S10·I1~I10): src 전체 .ts에서 저장소에 닿는 꼴을 파일마다 세어 표(STORES)와 같다 — 표 밖으로
 *   새 자리가 생기면 실패. localStorage 읽기·쓰기·지우기와 IndexedDB 얻기 줄은 바로 위에 try, IndexedDB 열기·거래 줄은 약속 안(던지면 거부 — RecentStore가 잡음).
 * - 실제 앱(StepApp — jsdom, main.ts 차례: 앱 → 번역층 → start, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로 — latecb255 꼴):
 *   가짜 localStorage(막힘·가득 참·깨진 값)와 작은 가짜 IndexedDB(fake-indexeddb가 dev 의존성에 없다 — 새 의존성 금지: 열기 onerror·onblocked·던짐, put이
 *   QuotaExceededError로 거래가 끊김, 깨진 기록)로 앱을 세우고 열기·예제 열기·설정 바꾸기·최근 문서 열기를 한다. 끝나면 가짜를 모두 거둬 원래대로.
 *   jsdom Blob에는 arrayBuffer가 없어 이 파일 동안만 FileReader로 채운다(끝에 거둠 — 저장한 파일을 실제 RecentStore.read 길로 다시 열려고).
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저(255차와 같은 목록). 13번: 기다림은 마감 안 DOM 조용함·vi.waitFor(조건·상한)뿐.
 * src를 소스 글로 읽는다(ci-guard 12번 — 아래 파일의 저장소 줄·고침 줄을 바꾸면 이 시험도).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { DEFAULT_DISPLAY, DISPLAY_KEY } from '../../src/app/display';
import { SAMPLE_NAME } from '../../src/app/files';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { errorText, type ParseOptions } from '../../src/app/protocol';
import { RECENT_DATA_STORE, RECENT_STORE, recentId, type RecentEntry } from '../../src/app/recent';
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
const textOf = (file: string): string => SRC.find(([f]) => f === file)?.[1] ?? read(file);

const APP = 'src/app/app.ts';
const DISPLAY = 'src/app/display.ts';
const KEYS = 'src/app/keys.ts';
const RECENT = 'src/app/recent.ts';
const RESIZE = 'src/app/resize.ts';
const THEME = 'src/app/theme.ts';

// ───────────────────────── 감사 표 ─────────────────────────

/** 세는 꼴(차례 그대로 STORES의 수) */
const KINDS: [name: string, re: RegExp][] = [
  ['getItem', /\.getItem\(/g],
  ['setItem', /\.setItem\(/g],
  ['removeItem', /\.removeItem\(/g],
  ['safeLocalStorage()', /\bsafeLocalStorage\(\)/g],
  ['indexedDB', /\bindexedDB\b/g],
  ['idb.open', /\bidb\.open\(/g],
  ['transaction', /\.transaction\(/g],
];
/**
 * 파일 → [getItem, setItem, removeItem, safeLocalStorage(), indexedDB, idb.open, transaction] — 256차 표. 리드 셈은 `localStorage`·`indexedDB` 이름만 셌다(코드 줄은
 * theme.ts safeLocalStorage 하나·recent.ts 둘) — 저장소를 인자로 받는 자리(S2~S10: 테마·표시·한 글자 키·패널 크기)는 app.ts가 safeLocalStorage()로 넘긴다
 */
const STORES: Record<string, number[]> = {
  // 295차: app.ts safeLocalStorage() 7 → 8 — 다른 탭 테마 따라가기(storage 듣개)가 사건의 저장소 대신 테마를 남기는 저장소를 읽는다(저장소 비우기 key null도 — theme295 G2)
  [APP]: [0, 0, 0, 8, 0, 0, 0],
  [DISPLAY]: [1, 1, 0, 0, 0, 0, 0],
  // 598차: 검사표(부품마다 열쇠 하나)와 일반 공차의 표 — 사용자가 단추를 눌러 지운다
  'src/app/inspectstore.ts': [2, 2, 1, 5, 0, 0, 0],
  // 600차: 이름을 붙여 기억한 공차의 사슬(사슬마다 열쇠 하나) — 사용자가 단추를 눌러 지운다
  'src/app/stackkeep.ts': [1, 1, 1, 3, 0, 0, 0],
  // 630차: O링 자리에 넣은 값(파일마다 열쇠 하나) — 사용자가 단추를 눌러 지운다
  'src/app/oringkeep.ts': [1, 1, 1, 2, 0, 0, 0],
  // 607차: 접는 차례의 공구와 인장 강도(열쇠 하나)
  'src/app/foldask.ts': [1, 1, 0, 2, 0, 0, 0],
  // 610차: 조일 공구의 고친 치수
  'src/app/wrenchask.ts': [1, 1, 0, 2, 0, 0, 0],
  // 613차: 이름을 붙여 남긴 제 공구들
  'src/app/wrenchkinds.ts': [1, 1, 0, 2, 0, 0, 0],
  // 611차: 걸이와 줄의 값, 용접 토치의 고친 치수
  'src/app/liftask.ts': [1, 1, 0, 2, 0, 0, 0],
  // 626차: 호스와 케이블에 넣은 줄(파일 이름마다 하나)
  'src/app/hoseask.ts': [1, 1, 0, 2, 0, 0, 0],
  // 614차: 담을 상자와 판 · 완충 · 팔레트
  'src/app/packask.ts': [1, 1, 0, 2, 0, 0, 0],
  // 615차: 칠할 넓이의 틈 · 두께와 가릴 것
  'src/app/coatask.ts': [1, 1, 0, 2, 0, 0, 0],
  // 616차: 부품을 뺄 때 옆으로 남길 틈
  'src/app/pullask.ts': [1, 1, 0, 2, 0, 0, 0],
  // 617차: 전에 만든 부품을 찾을 때의 거리 · 몫 · 요약을 남길지, 켰을 때만 남기는 요약(IndexedDB — 수뿐)
  'src/app/madeask.ts': [1, 1, 0, 2, 0, 0, 0],
  'src/app/madekeep.ts': [0, 0, 0, 0, 1, 0, 1],
  // 612차: 고이는 데의 틈 · 양 · 각
  'src/app/drainask.ts': [1, 1, 0, 2, 0, 0, 0],
  'src/app/linkask.ts': [1, 1, 0, 2, 0, 0, 0],
  'src/app/pinchask.ts': [1, 1, 0, 2, 0, 0, 0],
  'src/app/torchask.ts': [1, 1, 0, 2, 0, 0, 0],
  // 603차: 용접 표에 정한 것(파일 이름마다 열쇠 하나)
  'src/app/weldkeep.ts': [1, 1, 0, 2, 0, 0, 0],
  [KEYS]: [1, 1, 0, 0, 0, 0, 0],
  [RECENT]: [0, 0, 0, 0, 3, 1, 1],
  [RESIZE]: [2, 1, 1, 0, 0, 0, 0],
  [THEME]: [1, 1, 1, 1, 0, 0, 0],
};

describe('256차 감사 표(소스 글): 저장소에 닿는 자리', () => {
  it('저장소에 닿는 꼴을 파일마다 센 수가 표(STORES)와 같고, sessionStorage·caches·navigator.storage·document.cookie는 0, localStorage 이름을 부르는 코드 줄은 theme.ts safeLocalStorage 하나', () => {
    const got: Record<string, number[]> = {};
    for (const [f, text] of SRC) {
      const n = KINDS.map(([, re]) => [...text.matchAll(re)].length);
      if (n.some(Boolean)) got[f] = n;
    }
    expect(got).toEqual(STORES);
    expect(SRC.filter(([, t]) => /\bsessionStorage\b|\bcaches\.|navigator\.storage|document\.cookie/.test(t)).map(([f]) => f)).toEqual([]);
    const code = SRC.flatMap(([f, t]) => t.split('\n').flatMap((l) => (/\blocalStorage\b/.test(l) && !/^\s*(\/\/|\/?\*)/.test(l) ? [`${f}: ${l.trim()}`] : [])));
    expect(code).toEqual([`${THEME}: return typeof localStorage !== 'undefined' ? localStorage : null;`]);
  });

  it('localStorage 읽기·쓰기·지우기와 IndexedDB 얻기 줄마다 바로 위 4줄 안에 try(막힘·가득 참이 던져도 잡힘), IndexedDB 열기·거래 줄은 약속 안(던지면 거부)', () => {
    const bad: string[] = [];
    for (const [f, t] of SRC) {
      const lines = t.split('\n');
      lines.forEach((l, i) => {
        const above = lines.slice(Math.max(0, i - 4), i + 1);
        if (/\.(getItem|setItem|removeItem)\(|\bindexedDB\b|^\s*return typeof localStorage/.test(l) && !above.some((x) => /\btry \{/.test(x))) bad.push(`${f}:${i + 1} ${l.trim()}`);
        if (/\bidb\.open\(|\.transaction\(/.test(l) && !above.some((x) => /new Promise</.test(x))) bad.push(`${f}:${i + 1} ${l.trim()}`);
      });
    }
    expect(bad).toEqual([]);
  });

  it('256차 고침 줄: 최근 문서 시각이 날짜 범위(±8.64e15 ms) 밖이면 0(I4), 시트 높이 되살리기는 유한한 수만·그릴 때 3D 보기 120px을 남기게(S8)', () => {
    expect([
      textOf(RECENT).includes('time: Math.abs(time) <= 8.64e15 ? time : 0'),
      // 299차 R1: 아래 끝도(SHEET_MIN — 120보다 작은 수가 시트를 줄이지 않게, storedvalues299)
      textOf(RESIZE).includes("if (h > 0 && h < Infinity) this.root.style.setProperty('--sheet-h', `min(${Math.max(SHEET_MIN, h)}px, 100% - 120px)`);"),
    ]).toEqual([true, true]);
  });
});

// ───────────────────────── 가짜 저장소 ─────────────────────────

const LETTERS = 'opencad-step-letter-keys';
const PANEL_W = 'opencad-step.panelWidth';
const SHEET_H = 'opencad-step.sheetHeight';

/** 가짜 localStorage: blocked — 닿기만 해도 SecurityError(사생활 보호 창·저장소 끔·액자 안), full — setItem이 QuotaExceededError, ok — 메모리(깨진 값을 넣어 둔다) */
const ls = { mode: 'blocked' as 'ok' | 'blocked' | 'full', data: new Map<string, string>(), writes: 0, refused: 0 };
const storage = {
  get length(): number {
    return ls.data.size;
  },
  key: (i: number): string | null => [...ls.data.keys()][i] ?? null,
  getItem: (k: string): string | null => ls.data.get(k) ?? null,
  setItem(k: string, v: string): void {
    if (ls.mode === 'full') {
      ls.refused++;
      throw new DOMException("Failed to execute 'setItem' on 'Storage': Setting the value exceeded the quota.", 'QuotaExceededError');
    }
    ls.writes++;
    ls.data.set(k, String(v));
  },
  removeItem: (k: string): void => void ls.data.delete(k),
  clear: (): void => ls.data.clear(),
};
const insecure = (what: string): never => {
  throw new DOMException(`Failed to read the '${what}' property from 'Window': Access is denied for this document.`, 'SecurityError');
};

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
 * 작은 가짜 IndexedDB(recent.ts가 쓰는 꼴만): access throw — indexedDB에 닿기만 해도 SecurityError, open — ok·error(onerror)·blocked(onblocked만)·throw(open이 던짐),
 * write quota — put이 QuotaExceededError로 거래를 끊음(요청 오류 → 거래 오류 → 끊김, 쓰기는 되돌림). 일은 마이크로태스크로 끝난다(가짜 시계와 상관없음)
 */
const idb = {
  access: 'ok' as 'ok' | 'throw',
  open: 'error' as 'ok' | 'error' | 'blocked' | 'throw',
  write: 'ok' as 'ok' | 'quota',
  stores: new Map<string, Map<unknown, unknown>>([
    [RECENT_STORE, new Map()],
    [RECENT_DATA_STORE, new Map()],
  ]),
  tries: 0,
  aborted: 0,
};
const later = (f: () => void): void => void Promise.resolve().then(f);
function fakeTransaction(names: readonly string[]): unknown {
  const jobs: [FakeRequest, () => unknown][] = [];
  let full = false;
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
        getAll: () => op(() => [...m.values()]),
        get: (k: unknown) => op(() => m.get(k)),
        put: (v: unknown, k?: unknown) =>
          op(() => {
            if (idb.write === 'quota') return void (full = true);
            m.set(k ?? (v as { id?: unknown }).id, v);
            return k;
          }),
        delete: (k: unknown) => op(() => void m.delete(k)),
        clear: () => op(() => void m.clear()),
      };
    },
  };
  later(() => {
    for (const [r, run] of jobs) r.result = run();
    if (full) {
      idb.aborted++;
      t.error = new DOMException('The quota has been exceeded.', 'QuotaExceededError');
      t.onerror?.({});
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
    idb.tries++;
    if (idb.open === 'throw') throw new DOMException('The operation is insecure.', 'SecurityError');
    const how = idb.open;
    const req: FakeRequest = { result: undefined, error: null, onsuccess: null, onerror: null, onblocked: null, onupgradeneeded: null };
    later(() => {
      if (how === 'error') {
        req.error = new DOMException('Internal error opening backing store for indexedDB.open.', 'UnknownError');
        req.onerror?.({});
      } else if (how === 'blocked') req.onblocked?.({});
      else {
        req.result = {
          objectStoreNames: { contains: (n: string) => idb.stores.has(n) },
          transaction: (n: string | string[]) => fakeTransaction(typeof n === 'string' ? [n] : n),
          close: () => {},
        };
        req.onsuccess?.({});
      }
    });
    return req;
  },
};

// ───────────────────────── 실제 앱 ─────────────────────────

const SAMPLE = new TextEncoder().encode(sampleStepText());
const N = SAMPLE.length;
/** 끝나야 하는 상한(ms) */
const LIMIT_MS = 5_000;
const READ_FAIL = '저장해 둔 파일을 지금 읽지 못했습니다. 잠시 뒤 다시 눌러 보세요.';
const MISSING = '저장해 둔 파일을 찾지 못해 목록에서 지웠습니다.';
/** [loading, 덮개 숨음, 해석 기다림] — 다 끝난 앱 */
const IDLE = [null, true, false];

/** 해석 워커 대신(화면 쪽 — latecb255 꼴: 같은 해석 함수) */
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
const entry = (id: string): RecentEntry => ({ id: recentId(`${id}.stp`, N), name: `${id}.stp`, size: N, time: Date.now() });

/** 앱 안쪽(시험에서만 읽는다) */
interface Inner {
  client: { busy: boolean };
  busyEl: HTMLElement;
  resizer: { el: HTMLElement };
  recent: { backend: unknown };
  openRecent(r: RecentEntry): Promise<boolean>;
  setLetterKeys(on: boolean): void;
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;

describe('256차 실제 앱: 저장소가 막히거나 가득 차거나 깨져도 파일을 열고 보고 설정을 바꾼다', () => {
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
    ls: Object.getOwnPropertyDescriptor(globalThis, 'localStorage'),
    idb: Object.getOwnPropertyDescriptor(globalThis, 'indexedDB'),
    arrayBuffer: Object.getOwnPropertyDescriptor(Blob.prototype, 'arrayBuffer'),
  };
  /** 잡히지 않은 약속 거부·예외(process·창) */
  const uncaught: string[] = [];
  const onRejection = (r: unknown): void => void uncaught.push(`unhandledRejection: ${errorText(r)}`);
  const onException = (e: unknown): void => void uncaught.push(`uncaughtException: ${errorText(e)}`);
  const onWindowError = (ev: ErrorEvent): void => void uncaught.push(`window error: ${ev.message}`);

  beforeAll(async () => {
    fast = fastApp();
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(255차와 같은 목록 — 맨 위 곁효과는 뷰어 조각의 warmMerging 하나)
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
    // 가짜 저장소 — 막힘으로 세운다(localStorage에 닿으면 던짐, IndexedDB 열기는 onerror)
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, get: () => (ls.mode === 'blocked' ? insecure('localStorage') : storage) });
    Object.defineProperty(globalThis, 'indexedDB', { configurable: true, get: () => (idb.access === 'throw' ? insecure('indexedDB') : fakeIndexedDB) });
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
    root.remove();
    process.off('unhandledRejection', onRejection);
    process.off('uncaughtException', onException);
    window.removeEventListener('error', onWindowError);
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
    // 가짜 저장소를 거둬 원래대로(같은 조각의 다른 파일에 새지 않게)
    if (saved.ls) Object.defineProperty(globalThis, 'localStorage', saved.ls);
    else Reflect.deleteProperty(globalThis, 'localStorage');
    if (saved.idb) Object.defineProperty(globalThis, 'indexedDB', saved.idb);
    else Reflect.deleteProperty(globalThis, 'indexedDB');
    if (!saved.arrayBuffer) Reflect.deleteProperty(Blob.prototype, 'arrayBuffer');
    fast.restore();
  });

  let fast: ReturnType<typeof fastApp>;
  /** 앱이 할 일이 없을 때까지(idle.ts) */
  const settle = (): Promise<void> => fast.settle();
  const toasts = (): HTMLElement => root.querySelector<HTMLElement>('.toasts')!;
  const toastTexts = (): string[] => [...toasts().children].map((t) => t.querySelector(':scope > span')?.textContent ?? '');
  /** 저장소에 대한 알림 글(최근 문서·공유 받기) */
  const storageToasts = (): string[] => toastTexts().filter((t) => /저장해 둔|공유한 파일|최근 문서/.test(t));
  const errorToasts = (): HTMLElement[] => [...toasts().querySelectorAll<HTMLElement>('.toast.error')];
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
  async function opened(name: string): Promise<void> {
    await vi.waitFor(
      () => {
        if (app.doc?.name !== name || app.loading) throw new Error(`${name}이(가) 아직 열리지 않음`);
      },
      { timeout: LIMIT_MS, interval: 10 },
    );
    await settle();
  }
  /** 설정(테마·표시 단위·소수 자리·한 글자 키·패널 폭)을 바꾼 뒤와 되돌린 뒤 이 창의 상태 */
  function settingsRoundTrip(): unknown[][] {
    const now = (): unknown[] => [document.documentElement.dataset.theme, app.displaySettings, app.fmt.decimals, app.lettersOutside, root.style.getPropertyValue('--panel-w')];
    app.setTheme('dark');
    app.setDisplay({ unit: 'in', decimals: 1 });
    inner.setLetterKeys(false);
    inner.resizer.el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', cancelable: true }));
    const changed = now();
    app.setTheme(null);
    app.setDisplay({ unit: 'file', decimals: 3 });
    inner.setLetterKeys(true);
    inner.resizer.el.dispatchEvent(new MouseEvent('dblclick'));
    return [changed, now()];
  }
  /** 바꾼 뒤(넓은 화면 800px 패널 + 화살표 16px → 창 1024px의 70% 716px로 자름)·되돌린 뒤(기본) */
  const ROUND_TRIP = [
    ['dark', { unit: 'in', decimals: 1, quality: 'normal' }, 1, false, '716px'],
    ['light', DEFAULT_DISPLAY, 3, true, ''],
  ];
  /** 시작하지 않고 세우기만 한 앱(생성자가 설정 넷을 읽는다) */
  function bare(): { other: StepApp; el: HTMLElement } {
    const el = document.createElement('div');
    document.body.append(el);
    return { other: new StepApp(el), el };
  }

  it('막힘 — 닿으면 던지는 localStorage·열기가 실패하는 IndexedDB로 세우고 시작: 설정은 기본, 최근 문서 카드는 조용히 숨고 알림 없음', () => {
    expect([document.documentElement.dataset.theme, app.displaySettings, app.lettersOutside, root.style.getPropertyValue('--panel-w'), root.style.getPropertyValue('--sheet-h')]).toEqual([
      'light',
      DEFAULT_DISPLAY,
      true,
      '',
      '',
    ]);
    expect([card().hidden, rows(), toastTexts(), idb.tries > 0, ls.data.size, uncaught]).toEqual([true, [], [], true, 0, []]);
  });

  it('막힘 — 예제 열기·파일 열기가 그대로 되고, 잘 연 뒤 최근 문서에 남기지 못해도 그 문서는 열린 채 알림·덮개 없음', async () => {
    expect(await app.openSample()).toBe(true);
    await settle();
    expect([app.doc?.name, idle()]).toEqual([SAMPLE_NAME, IDLE]);
    const tries = idb.tries;
    expect(await app.openFile(fileOf('blocked-a.stp'))).toBe(true);
    await settle();
    expect([app.doc?.name, idle(), card().hidden, rows(), storageToasts(), errorToasts().length, idb.tries > tries]).toEqual(['blocked-a.stp', IDLE, true, [], [], 0, true]);
  });

  it('막힘 — 설정(테마·표시 단위·소수 자리·한 글자 키·패널 폭)을 바꾸면 그 창에서는 듣고, 저장소에는 아무것도 남지 않는다', () => {
    expect(settingsRoundTrip()).toEqual(ROUND_TRIP);
    expect([ls.data.size, ls.writes]).toEqual([0, 0]);
  });

  it('막힘 — 최근 문서 열기: IndexedDB 열기가 onerror·onblocked·던짐으로 끝나면 이미 있는 알림 「…지금 읽지 못했습니다…」 하나, 덮개·바쁨 없음, 연 문서 그대로', async () => {
    const d = app.doc;
    for (const how of ['error', 'blocked', 'throw'] as const) {
      idb.open = how;
      toasts().replaceChildren();
      expect([how, await inner.openRecent(entry('blocked-r'))]).toEqual([how, false]);
      await settle();
      expect([how, storageToasts(), app.doc === d, idle()]).toEqual([how, [READ_FAIL], true, IDLE]);
    }
  });

  it('막힘 — localStorage·indexedDB에 닿기만 해도 던지는 창(액자 안 등)에서 세워도 생성자가 던지지 않고 설정은 기본, 최근 문서 저장소는 없음(조용히)', () => {
    idb.access = 'throw';
    try {
      const { other, el } = bare();
      expect([document.documentElement.dataset.theme, other.displaySettings, other.lettersOutside, (other as unknown as Inner).recent.backend]).toEqual(['light', DEFAULT_DISPLAY, true, null]);
      el.remove();
    } finally {
      idb.access = 'ok';
    }
  });

  it('가득 참 — setItem이 QuotaExceededError를 던져도 설정을 바꾸면 그 창에서는 듣는다', () => {
    ls.mode = 'full';
    const refused = ls.refused;
    expect(settingsRoundTrip()).toEqual(ROUND_TRIP);
    expect([ls.refused > refused, ls.data.size, ls.writes]).toEqual([true, 0, 0]);
  });

  it('가득 참 — 최근 문서에 남기는 put이 QuotaExceededError로 거래가 끊겨도 연 파일은 열린 채 목록·알림·덮개 그대로, 자리가 나면 남고, 다시 열 때 순서 바꾸기가 끊겨도 열린다', async () => {
    idb.open = 'ok';
    idb.write = 'quota';
    // 막힘 시험의 알림(지금 읽지 못했습니다)이 남아 있으므로 비우고 센다
    toasts().replaceChildren();
    const aborted = idb.aborted;
    expect(await app.openFile(fileOf('full-a.stp'))).toBe(true);
    await settle();
    expect([app.doc?.name, idle(), rows(), storageToasts(), errorToasts().length, idb.aborted > aborted, [...idb.stores.get(RECENT_STORE)!.keys()]]).toEqual([
      'full-a.stp',
      IDLE,
      [],
      [],
      0,
      true,
      [],
    ]);
    // 자리가 나면(쓰기 됨) 남고 목록을 그린다 — 가짜가 쓰기를 받는지도
    idb.write = 'ok';
    expect(await app.openFile(fileOf('full-b.stp'))).toBe(true);
    await settle();
    expect([rows(), card().hidden]).toEqual([['full-b.stp'], false]);
    // 다시 열기: 읽기는 되고 맨 앞으로 옮기기(touch — put)는 끊긴다
    expect(await app.openSample()).toBe(true);
    await settle();
    idb.write = 'quota';
    const a2 = idb.aborted;
    openRow('full-b.stp');
    await opened('full-b.stp');
    expect([app.doc?.name, idle(), rows(), storageToasts(), errorToasts().length, idb.aborted > a2]).toEqual(['full-b.stp', IDLE, ['full-b.stp'], [], 0, true]);
    idb.write = 'ok';
  });

  it('깨짐 — localStorage의 깨진 값(JSON이 아님·옛 판 꼴·범위 밖 수)으로 세우면 기본값(또는 쓸 수 있는 범위 안)으로 쓴다', () => {
    ls.mode = 'ok';
    const cases: [what: string, values: Record<string, string>, want: unknown[]][] = [
      ['JSON이 아님', { [THEME_KEY]: 'purple', [DISPLAY_KEY]: '{not json', [LETTERS]: 'maybe', [PANEL_W]: 'abc', [SHEET_H]: 'Infinity' }, ['light', DEFAULT_DISPLAY, true, '', '']],
      ['옛 판 꼴', { [THEME_KEY]: '"dark"', [DISPLAY_KEY]: '{"units":"mm","digits":2}', [LETTERS]: '0', [PANEL_W]: '-50', [SHEET_H]: '-1' }, ['light', DEFAULT_DISPLAY, true, '', '']],
      [
        '범위 밖 수',
        { [THEME_KEY]: 'DARK', [DISPLAY_KEY]: '{"unit":"in","decimals":99,"quality":"finest"}', [LETTERS]: 'view ', [PANEL_W]: '1e400', [SHEET_H]: '99999' },
        ['light', { unit: 'in', decimals: 6, quality: 'finest' }, true, '716px', 'min(99999px, 100% - 120px)'],
      ],
    ];
    try {
      for (const [what, values, want] of cases) {
        ls.data = new Map(Object.entries(values));
        const { other, el } = bare();
        const got = [document.documentElement.dataset.theme, other.displaySettings, other.lettersOutside, el.style.getPropertyValue('--panel-w'), el.style.getPropertyValue('--sheet-h')];
        el.remove();
        expect([what, ...got]).toEqual([what, ...want]);
      }
    } finally {
      ls.data = new Map();
    }
  });

  it('깨짐 — IndexedDB 깨진 기록: 목록은 모양이 맞는 것만(날짜 범위 밖 시각은 0 — 가장 오래된 것), 옛 판 꼴은 「찾지 못해 목록에서 지웠습니다」 뒤 지움, 깨진 바이트는 해석 오류 알림 뒤에도 앱 그대로, 깨진 분해 손질은 조용히 빠짐', async () => {
    idb.open = 'ok';
    idb.write = 'ok';
    const list = idb.stores.get(RECENT_STORE)!;
    const bytes = idb.stores.get(RECENT_DATA_STORE)!;
    list.clear();
    bytes.clear();
    const now = Date.now();
    const keep = (e: Record<string, unknown>, data?: unknown): void => {
      list.set(e.id, e);
      if (data !== undefined) bytes.set(e.id, data);
    };
    keep({ id: recentId('good.stp', N), name: 'good.stp', size: N, time: now - 1000, explode: { v: 9, axes: 'junk' } }, new Blob([SAMPLE]));
    keep({ id: recentId('far.stp', N), name: 'far.stp', size: N, time: 1e20 }, new Blob([SAMPLE]));
    // 옛 판(판 1) 꼴: 바이트가 항목 안에 있고 바이트 저장소에는 없다
    keep({ id: recentId('old.stp', N), name: 'old.stp', size: N, time: now - 2000, data: new ArrayBuffer(8) });
    keep({ id: recentId('junk.stp', 5), name: 'junk.stp', size: 5, time: now - 3000 }, 12345);
    // 모양이 틀린 기록(목록에 들지 않는다)
    for (const [k, v] of [
      ['n1', null],
      ['n2', 7],
      ['n3', 'x'],
      ['n4', { id: 3 }],
      ['n5', { id: 'nan.stp:1', name: 'nan.stp', size: Number.NaN, time: 1 }],
      ['n6', { id: 'num:1', name: 5, size: 1, time: 1 }],
    ] as const)
      list.set(k, v);
    // 새 파일을 잘 열면 남기고(앞 기록을 읽어 넘친 것을 센다) 목록을 다시 그린다 — 앱의 길 그대로
    expect(await app.openFile(fileOf('fresh.stp'))).toBe(true);
    await settle();
    expect([rows(), card().hidden, uncaught]).toEqual([['fresh.stp', 'good.stp', 'old.stp', 'junk.stp', 'far.stp'], false, []]);
    // 범위 밖 시각이던 것도 연다(다시 열면 지금 시각으로 맨 앞)
    openRow('far.stp');
    await opened('far.stp');
    expect([idle(), rows()[0], storageToasts(), errorToasts().length]).toEqual([IDLE, 'far.stp', [], 0]);
    // 옛 판 꼴: 「찾지 못해 목록에서 지웠습니다」 뒤 목록에서 빠지고 연 문서 그대로
    const d = app.doc;
    toasts().replaceChildren();
    openRow('old.stp');
    await vi.waitFor(
      () => {
        if (rows().includes('old.stp')) throw new Error('옛 판 꼴 줄을 아직 지우지 않음');
      },
      { timeout: LIMIT_MS, interval: 10 },
    );
    await settle();
    expect([storageToasts(), app.doc === d, idle(), rows()]).toEqual([[MISSING], true, IDLE, ['far.stp', 'fresh.stp', 'good.stp', 'junk.stp']]);
    // 깨진 바이트(Blob이 아닌 값): 해석 오류 알림(role=alert) 하나, 연 문서 그대로, 덮개·바쁨 없음 — 그 뒤 예제 열기 그대로
    toasts().replaceChildren();
    openRow('junk.stp');
    await vi.waitFor(
      () => {
        if (!errorToasts().length || app.loading) throw new Error('해석 오류 알림이 아직 없음');
      },
      { timeout: LIMIT_MS, interval: 10 },
    );
    await settle();
    expect([errorToasts().length, errorToasts()[0]?.getAttribute('role'), app.doc === d, idle()]).toEqual([1, 'alert', true, IDLE]);
    expect(await app.openSample()).toBe(true);
    await settle();
    expect([app.doc?.name, idle()]).toEqual([SAMPLE_NAME, IDLE]);
    // 깨진 분해 손질이 든 항목: 열리고 손질은 조용히 빠짐(분해 알림 없음)
    toasts().replaceChildren();
    openRow('good.stp');
    await opened('good.stp');
    expect([idle(), toastTexts().filter((t) => t.includes('분해')), app.doc?.explode ?? 0]).toEqual([IDLE, [], 0]);
  }, 30_000);

  it('처음부터 잡히지 않은 약속 거부·예외가 없다', () => {
    expect(uncaught).toEqual([]);
  });
});
