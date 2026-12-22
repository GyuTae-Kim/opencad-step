// @vitest-environment jsdom
/**
 * 267차(재발 막기): 메모리 부족 알림 견딤 — 리드가 적어 둔 기준(사용자 정책 2026-11-02 「처리는 로컬이니 파일 크기로 거절하거나 자르지 말고, 기기가 못 잡으면 메모리 부족으로 안내」):
 * 큰 STEP을 열거나 질량 속성·내보내기·간섭 검사를 하다 메모리가 모자라면(RangeError — 배열·버퍼·글·표 크기, 워커가 말없이 죽음 — 빈 ErrorEvent, messageerror,
 * postMessage 복제 실패 — DataCloneError, Blob·임시 주소 실패) (가) 멈추거나 「여는 중·검사 중·계산 중」에 남지 않고 「메모리가 모자랍니다」 뜻의 읽을 수 있는 알림
 * (영어 원문 그대로가 아니게), (나) 앞에 열려 있던 문서는 그대로 쓰고 반쯤 만든 것이 남지 않으며 다시 열기가 된다(죽은 워커는 버리고 새로), (다) 실패한 단계가 알림과 맞는다.
 * - 1부 순수 함수·소스 글: 엔진마다 다른 메모리 꼴 글(V8·SpiderMonkey·JavaScriptCore·구조적 복제)을 열기 알림(friendlyError)과 단계를 가리지 않는 알림(failReason)이
 *   모두 메모리 글로 바꾸는지, 한도 표(값은 바꾸지 않는다 — 사용자 정책: 그리기 일 한도는 바꾸기 전에 묻는다)가 그대로인지.
 * - 2부 워커 본문(workerend254 꼴 — 가짜 self): 해석이 던지면 그 요청이 남긴 적분 거리·곡면 정의를 쥐지 않는다.
 * - 3부 실제 앱(workerend254 꼴 — 실제 코어·가짜 WebGL2, 해석·검사는 가짜 Worker가 실제 워커 본문으로): 문서를 연 채 큰 파일 열기(읽기·앞부분 읽기·해석 워커·문서 만들기)·
 *   질량 속성·그림 저장·내보내기·간섭 검사가 메모리 꼴로 실패하게 하고 알림 글·앞 문서·다시 열기를 본다. 실제로 큰 메모리를 잡지 않는다(던지는 가짜만).
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저(254차와 같음). 13번: 끝남은 vi.waitFor 상한, 다시 그리기는 마감 안에서 DOM이 조용할 때까지.
 *   가짜(Worker·임시 주소·내려받기·뷰어 toBlob)는 끝나면 원래대로 돌린다.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import type { StepDoc } from '../../src/app/doc';
import { installLocalization } from '../../src/app/i18n';
import { closeMenu } from '../../src/app/menu';
import { errorText, failReason, friendlyError } from '../../src/app/protocol';
import { sampleStepText } from '../../src/app/sample';
import { fake2d, fakeGL } from './fakeview';

/** 가짜가 함께 쓰는 값(vi.mock 공장은 맨 위로 끌려 올라가므로 vi.hoisted) */
const H = vi.hoisted(() => ({ packThrows: false, createThrows: false, stlThrows: false }));
// 법선 줄이기(해석 워커 본문 — 해석 뒤 줄)를 메모리 꼴로 던지게(254차 꼴)
vi.mock('../../src/app/normals', async (importOriginal) => {
  const m = await importOriginal<typeof import('../../src/app/normals')>();
  return {
    ...m,
    packSceneNormals: (...a: Parameters<typeof m.packSceneNormals>) => {
      if (H.packThrows) throw new RangeError('Array buffer allocation failed');
      return m.packSceneNormals(...a);
    },
  };
});
// 문서 만들기(화면 쪽 — 해석은 끝난 뒤)를 표 크기 넘침(V8 Map 한도)으로 던지게
vi.mock('../../src/app/docmake', async (importOriginal) => {
  const m = await importOriginal<typeof import('../../src/app/docmake')>();
  return {
    ...m,
    createDoc: (...a: Parameters<typeof m.createDoc>) => {
      if (H.createThrows) throw new RangeError('Map maximum size exceeded');
      return m.createDoc(...a);
    },
  };
});
// 내보내기 조각: 아주 큰 모형의 STL 버퍼(257차 꼴 — 큰 버퍼를 만들지 않는다)
vi.mock('../../src/app/export', async (importOriginal) => {
  const m = await importOriginal<typeof import('../../src/app/export')>();
  return {
    ...m,
    meshesToStl: (...a: Parameters<typeof m.meshesToStl>) => {
      if (H.stlThrows) throw new RangeError('Array buffer allocation failed');
      return m.meshesToStl(...a);
    },
  };
});

const ROOT = join(__dirname, '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');

/** 끝나야 하는 상한(ms) */
const LIMIT_MS = 5_000;
/** 열기(파일 읽기·해석) 단계의 메모리 글 — protocol.ts friendlyError */
const MEMORY_OPEN = '메모리가 모자라 파일을 끝까지 읽지 못했습니다. 다른 탭을 닫거나 더 작은 파일로 해 보십시오.';
/** 267차: 단계를 가리지 않는 메모리 글(그림 저장·내보내기·간섭 검사 · 464차부터 해석 뒤 화면에 올리기) — protocol.ts failReason */
const MEMORY_ANY = '메모리가 모자랍니다. 다른 탭을 닫고 다시 해 보십시오.';
const DEEP = '파일 구조가 너무 깊어 읽지 못했습니다.';
const STOPPED = '해석 워커가 멈췄습니다(메모리가 모자랄 수 있습니다)';
/** 463차: 검사 워커가 말없이 죽으면 해석 워커(STOPPED)와 같은 꼴로 메모리 짐작을 함께(전에는 「검사 워커가 멈췄습니다」뿐) */
const CHECK_STOPPED = '검사 워커가 멈췄습니다(메모리가 모자랄 수 있습니다)';
const OPEN_FAIL = '파일을 열지 못했습니다.';
const READ_FAIL = '파일을 읽지 못했습니다.';
/** 다른 파일을 열어 적분을 멈춘 안내(propsview.ts — 워커가 멈춘 것과 다른 까닭) */
const OTHER_FILE = '다른 파일을 여느라 곡면 적분을 멈췄습니다';
/** 큰 것을 복제하다 막힌 꼴(Chrome DataCloneError) */
const CLONE = "Failed to execute 'postMessage' on 'Worker': Data cannot be cloned, out of memory.";
/** 메모리가 아닌 읽기 실패(파일이 지워짐·권한 — Chrome NotReadableError 글) */
const NOT_READABLE = 'The requested file could not be read, typically due to permission problems that have occurred after a reference to a file was acquired.';
/** 파일 이름 방향 가둠(ftext.ts isolateText) */
const I = (s: string): string => String.fromCharCode(0x2068) + s + String.fromCharCode(0x2069);
const SAMPLE = new TextEncoder().encode(sampleStepText());

// ───────────────────────── 1부 순수 함수·소스 글 ─────────────────────────

/** 엔진마다 메모리가 모자랄 때 내는 글(V8 — Chrome·Edge·Android, SpiderMonkey — Firefox, JavaScriptCore — Safari·iPhone, 구조적 복제 실패) */
const MEMORY_FORMS = [
  'Array buffer allocation failed',
  'Uncaught RangeError: Array buffer allocation failed',
  'Invalid array length',
  'Invalid typed array length: 4294967296',
  'Invalid string length',
  'Map maximum size exceeded',
  'Set maximum size exceeded',
  CLONE,
  'allocation size overflow',
  'invalid array buffer length',
  'out of memory',
  'The object could not be cloned.',
  'Out of memory',
  'The object can not be cloned.',
];
/** 메모리가 아닌 실패 글(그대로 둔다) */
const OTHER_FORMS = [
  'STEP 파일이 아닙니다(ISO-10303-21 머리가 없습니다).',
  "Failed to execute 'toBlob' on 'HTMLCanvasElement': Tainted canvases may not be exported.",
  NOT_READABLE,
  '3D 보기 문맥이 없어 그림을 만들 수 없습니다',
  '그림을 만들지 못했습니다(3200×2400)',
];

/**
 * 한도 표(267차 — 값은 바꾸지 않는다: 사용자 정책 「그리기 일 한도는 바꾸기 전에 묻는다」. 바꾸려면 리드가 사용자에게 물은 뒤 이 표와 README 「사용자 결정 거리」를 함께)
 * 파일 · 이름 · 소스의 값 글
 */
const LIMITS: [file: string, name: string, value: string][] = [
  ['src/archive.ts', 'MAX_UNPACKED_BYTES', '2 * 1024 * 1024 * 1024 - 1'],
  ['src/archive.ts', 'MAX_DEFLATE_RATIO', '1032'],
  ['src/scene.ts', 'MAX_PLACEMENTS', '250_000'],
  ['src/app/doc.ts', 'TREE_LIMIT', '50000'],
  ['src/part21.ts', 'CACHE_LIMIT', '400_000'],
  ['src/geometry.ts', 'MAX_COORD', '1e30'],
  ['src/nurbs.ts', 'MAX_DEGREE', '64'],
  ['src/tessellate.ts', 'CAP_MAX_ROWS', '512'],
  ['src/brep.ts', 'MAX_REFINE_PASS', '2'],
  ['src/brep.ts', 'MAX_BAND_PASS', '8'],
  ['src/brep.ts', 'MAX_CROSS_CHORDS', '256'],
  ['src/brep.ts', 'MAX_BAND_POINTS', '4096'],
  ['src/massprops.ts', 'MAX_SHIFTS', '1024'],
  ['src/app/glyphs.ts', 'MAX_GLYPHS', '2048'],
  ['src/app/recent.ts', 'RECENT_MAX_SIZE', '60 * 1024 * 1024'],
  ['src/app/explodefile.ts', 'TWEAK_FILE_MAX_PER_AXIS', '4096'],
  ['src/app/explodefile.ts', 'TWEAK_FILE_MAX_ENTRIES', 'TWEAK_AXES.length * TWEAK_FILE_MAX_PER_AXIS'],
  ['src/app/explodefile.ts', 'TWEAK_FILE_MAX_BYTES', 'Math.ceil((TWEAK_FILE_MAX_ENTRIES * TWEAK_FILE_LINE_MAX + TWEAK_FILE_HEAD_MAX) / 2 ** 20) * 2 ** 20'],
  ['src/app/infoview.ts', 'LIMIT', '300'],
  ['src/app/panelview.ts', 'LIMIT', '200'],
  ['src/app/selink.ts', 'SEL_MAX_CHARS', '1500'],
  ['src/app/viewlink.ts', 'LIMIT', '1e15'],
];

describe('1부 순수 함수·소스 글: 메모리 꼴 글을 알림 글로 모은다, 한도 값은 그대로', () => {
  it('열기 알림(friendlyError): 엔진마다 다른 메모리 꼴 글은 모두 열기 단계의 메모리 글, 쌓기 넘침(Firefox 꼴 포함)은 구조 글, 메모리가 아닌 글은 그대로', () => {
    expect(MEMORY_FORMS.map((m) => [m, friendlyError(m)])).toEqual(MEMORY_FORMS.map((m) => [m, MEMORY_OPEN]));
    // 464차: friendlyError의 둘째 인자(shown — 올리기 단계)에 map의 자리 번호가 들지 않게 글 하나만 넘긴다
    expect(['Maximum call stack size exceeded', 'Maximum call stack size exceeded.', 'too much recursion'].map((m) => friendlyError(m))).toEqual([DEEP, DEEP, DEEP]);
    expect(OTHER_FORMS.map((m) => friendlyError(m))).toEqual(OTHER_FORMS);
  });

  it('단계를 가리지 않는 알림(failReason): 메모리 꼴 오류(RangeError·DataCloneError·글)는 「메모리가 모자랍니다…」, 메모리가 아닌 것은 errorText 그대로', () => {
    const errs: unknown[] = [...MEMORY_FORMS.map((m) => new RangeError(m)), new DOMException(CLONE, 'DataCloneError'), 'Out of memory', new Error('Out of memory')];
    expect(errs.map((e) => [errorText(e), failReason(e)])).toEqual(errs.map((e) => [errorText(e), MEMORY_ANY]));
    const others: unknown[] = [...OTHER_FORMS.map((m) => new Error(m)), new DOMException(NOT_READABLE, 'NotReadableError'), 'hello'];
    expect(others.map(failReason)).toEqual(others.map(errorText));
  });

  it('한도 표: 각 한도는 파일에 한 번 정의되고 값 글이 표 그대로(267차는 값을 바꾸지 않는다)', () => {
    const got = LIMITS.map(([file, name]) => {
      const defs = [...read(file).matchAll(new RegExp(`(?:^|\\n)\\s*(?:export )?const ${name} = ([^;\\n]+);`, 'g'))].map((m) => m[1]);
      return [file, name, defs.length === 1 ? defs[0] : defs];
    });
    expect(got).toEqual(LIMITS);
  });
});

// ───────────────────────── 가짜 Worker(2·3부) ─────────────────────────

type Msg = { id: number; type: string } & Record<string, unknown>;
/** 워커 본문이 쓰는 self(가짜 — 받기·보내기) */
interface Ctx {
  onmessage: ((ev: { data: unknown }) => unknown) | null;
  onmessageerror: ((ev: { data: unknown }) => unknown) | null;
  postMessage: (m: unknown, transfer?: unknown[]) => void;
}
const parseCtx: Ctx = { onmessage: null, onmessageerror: null, postMessage: (m) => out(m as Msg, parseCtx) };
const checkCtx: Ctx = { onmessage: null, onmessageerror: null, postMessage: (m) => out(m as Msg, checkCtx) };

/** 2부: 워커 본문이 보낸 것(시험이 바로 본다) */
const sent: Msg[] = [];
/** 3부: 가짜 Worker와 워커 본문을 잇는다(아니면 본문이 보낸 것은 sent에) */
let wired = false;
const live: { parse: FakeWorker | null; check: FakeWorker | null } = { parse: null, check: null };

function out(m: Msg, from: Ctx): void {
  if (!wired) return void sent.push(m);
  const w = from === parseCtx ? live.parse : live.check;
  setTimeout(() => w?.reply(m), 0);
}

/** 가짜 Worker가 받은 요청을 다루는 꼴: 워커 본문에 건넴 · 말없이 죽음(빈 ErrorEvent) · 메인 messageerror · 그 글로 오류 응답 */
type Mode = 'body' | 'die' | 'messageerror' | 'say';
const mode: { parse: Mode; check: Mode; say: string; holdProps: boolean; postThrows: boolean } = { parse: 'body', check: 'body', say: '', holdProps: false, postThrows: false };

/** 가짜 Worker(화면 쪽) — 이름(opencad-step-parse·opencad-step-check)으로 갈래를 가른다 */
class FakeWorker {
  static made: FakeWorker[] = [];
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  terminated = false;
  readonly kind: 'parse' | 'check';
  readonly got: Msg[] = [];
  constructor(_url: unknown, opts?: { name?: string }) {
    this.kind = opts?.name?.includes('check') ? 'check' : 'parse';
    FakeWorker.made.push(this);
  }
  postMessage(m: Msg): void {
    // 보이는 메시를 복사해 옮기다 막힘(간섭 검사 — 구조적 복제가 메모리를 잡지 못함)
    if (mode.postThrows && this.kind === 'check') throw new DOMException(CLONE, 'DataCloneError');
    this.got.push(m);
    // 질량 속성 적분 요청을 붙잡아 둔다(「계산 중」인 채로 워커가 죽는 꼴을 만들려고)
    if (this.kind === 'parse' && m.type === 'props' && mode.holdProps) return;
    const how = mode[this.kind];
    const ctx = this.kind === 'parse' ? parseCtx : checkCtx;
    setTimeout(() => {
      if (this.terminated) return;
      live[this.kind] = this;
      if (how === 'die') this.onerror?.({ message: '', preventDefault() {} });
      else if (how === 'messageerror') this.onmessageerror?.({ data: null });
      else if (how === 'say') this.reply({ id: m.id, type: 'error', message: mode.say });
      else void ctx.onmessage?.({ data: m });
    }, 0);
  }
  /** 워커가 보낸 것을 화면에 건넨다(끝낸 워커는 건네지 않는다 — 브라우저 꼴) */
  reply(data: unknown): void {
    if (!this.terminated) this.onmessage?.({ data });
  }
  terminate(): void {
    this.terminated = true;
  }
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;
const saved = { worker: g.Worker };

beforeAll(async () => {
  // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(254차와 같음)
  await import('opencad-viewer3d/mergegl');
  await import('opencad-viewer3d/pickpreview');
  await import('../../src/app/viewerkit');
  await import('../../src/app/tangent');
  await import('../../src/app/export');
  await import('../../src/app/selink');
  await import('../../src/app/explodebar');
  await import('../../src/app/sample');
  await import('../../src/facesurf');
  // 워커 본문은 들여올 때 self를 잡는다(254차 꼴) — 둘을 각자의 가짜 self로
  vi.stubGlobal('self', parseCtx);
  await import('../../src/worker/parse.worker');
  vi.stubGlobal('self', checkCtx);
  await import('../../src/worker/check.worker');
  vi.unstubAllGlobals();
  g.Worker = FakeWorker;
});

afterAll(() => {
  g.Worker = saved.worker;
});

// ───────────────────────── 2부 워커 본문 ─────────────────────────

const parseReq = (id: number) => ({ id, type: 'parse', name: 'a.stp', bytes: SAMPLE.slice().buffer });
/** 그 요청에 온 응답(진행 빼고) */
const answers = (id: number): Msg[] => sent.filter((m) => m.id === id && m.type !== 'progress');

describe('2부 워커 본문: 해석이 던지면 그 요청이 남긴 적분 거리·곡면 정의를 쥐지 않는다(반쯤 만든 것)', () => {
  beforeAll(() => {
    wired = false;
  });

  it('해석 뒤 법선 줄이기에서 던진(메모리 꼴) 해석은 오류 응답 하나 — 그 번호의 적분 요청에 소식이 없고 곡면 정의는 null, 보통 해석은 적분 소식이 온다', async () => {
    H.packThrows = true;
    try {
      await parseCtx.onmessage!({ data: parseReq(201) });
    } finally {
      H.packThrows = false;
    }
    // 적분은 첫 조각을 요청을 받은 자리에서 보낸다(integrate — 첫 기다림 전) — 쥐고 있으면 곧바로 소식이 있다
    parseCtx.onmessage!({ data: { id: 201, type: 'props' } });
    await parseCtx.onmessage!({ data: { id: 201, type: 'surfaces' } });
    expect(answers(201)).toEqual([
      { id: 201, type: 'error', message: 'Array buffer allocation failed' },
      { id: 201, type: 'surfaces', data: null },
    ]);
    // 보통 해석(같은 파일): 적분 거리를 쥐고 끝까지 보낸다
    await parseCtx.onmessage!({ data: parseReq(202) });
    expect(answers(202).map((m) => m.type)).toEqual(['done']);
    parseCtx.onmessage!({ data: { id: 202, type: 'props' } });
    await vi.waitFor(
      () => {
        if (!answers(202).some((m) => m.type === 'props' && m.finished)) throw new Error('적분 끝 소식 없음');
      },
      { timeout: LIMIT_MS, interval: 10 },
    );
    expect(answers(202).filter((m) => m.type === 'props').length).toBeGreaterThan(0);
  });
});

// ───────────────────────── 3부 실제 앱 ─────────────────────────

/** 앱이 쓰는 꼴만 가진 파일(jsdom 22 File에는 arrayBuffer가 없다 — 253차와 같음). fail: 읽기·앞부분 읽기가 던질 것 */
function fileOf(name: string, bytes: Uint8Array, fail: { read?: unknown; head?: unknown } = {}): File {
  return {
    name,
    size: bytes.length,
    type: '',
    lastModified: 0,
    arrayBuffer: async () => {
      if (fail.read) throw fail.read;
      return bytes.slice().buffer;
    },
    slice: (s?: number, e?: number) => ({
      arrayBuffer: async () => {
        if (fail.head) throw fail.head;
        return bytes.slice(s, e).buffer;
      },
    }),
  } as unknown as File;
}

/** 앱 안쪽(시험에서만 읽는다) */
interface Inner {
  client: { busy: boolean; lastDone: number; lastSurf: number; faceSurfaces(): Promise<unknown> };
  startEl: HTMLElement;
  busyEl: HTMLElement;
  panel: { el: HTMLElement; setTab(t: 'tree' | 'props'): void };
  viewer: object | null;
}

describe('3부 실제 앱: 문서를 연 채 메모리 꼴로 실패해도 알림 뜻이 맞고 앞 문서 그대로, 다시 열기가 된다', () => {
  let root: HTMLElement;
  let app: StepApp;
  let inner: Inner;
  let unlocalize: (() => void) | null = null;
  const view = {
    getContext: HTMLCanvasElement.prototype.getContext,
    rect: Element.prototype.getBoundingClientRect,
    ro: g.ResizeObserver,
    mm: g.matchMedia,
    create: Object.getOwnPropertyDescriptor(URL, 'createObjectURL'),
    revoke: Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL'),
    click: Object.getOwnPropertyDescriptor(HTMLAnchorElement.prototype, 'click'),
  };
  /** 가짜 임시 주소: throw면 메모리 꼴로 던짐. 내려받은 이름을 센다 */
  const urls = { throws: null as unknown, n: 0, downloads: [] as string[] };
  /** 잡히지 않은 약속 거부·예외(process·창) */
  const uncaught: string[] = [];
  const onRejection = (r: unknown): void => void uncaught.push(`unhandledRejection: ${errorText(r)}`);
  const onException = (e: unknown): void => void uncaught.push(`uncaughtException: ${errorText(e)}`);
  const onWindowError = (ev: ErrorEvent): void => void uncaught.push(`window error: ${ev.message}`);

  beforeAll(async () => {
    wired = true;
    process.on('unhandledRejection', onRejection);
    process.on('uncaughtException', onException);
    window.addEventListener('error', onWindowError);
    // jsdom에 없는 ResizeObserver·matchMedia는 하는 일 없는 꼴로(253차와 같음 — 브라우저에는 있다)
    g.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
    g.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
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
    // jsdom에 없는 임시 주소(257차 꼴)·내려받기 a.click(이동 대신 이름만 센다)
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      writable: true,
      value(): string {
        if (urls.throws) throw urls.throws;
        return `blob:fake-${++urls.n}`;
      },
    });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, writable: true, value: () => undefined });
    Object.defineProperty(HTMLAnchorElement.prototype, 'click', {
      configurable: true,
      writable: true,
      value(this: HTMLAnchorElement): void {
        if (this.download) urls.downloads.push(this.download);
        else HTMLElement.prototype.click.call(this);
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
    // 앞 문서 A(예제와 같은 바이트)
    expect(await open('a.stp')).toBe(true);
    await vi.waitFor(
      () => {
        if (app.doc!.props.state === 'running') throw new Error('A 적분 중');
      },
      { timeout: LIMIT_MS, interval: 10 },
    );
  }, 20_000);

  afterAll(() => {
    closeMenu();
    closeDialog();
    unlocalize?.();
    root.remove();
    process.off('unhandledRejection', onRejection);
    process.off('uncaughtException', onException);
    window.removeEventListener('error', onWindowError);
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = view.getContext;
    Element.prototype.getBoundingClientRect = view.rect;
    g.ResizeObserver = view.ro;
    g.matchMedia = view.mm;
    // 가짜를 거둬 원래대로(다른 파일에 새지 않게)
    const put = (o: object, k: string, d: PropertyDescriptor | undefined): void => void (d ? Object.defineProperty(o, k, d) : Reflect.deleteProperty(o, k));
    put(URL, 'createObjectURL', view.create);
    put(URL, 'revokeObjectURL', view.revoke);
    put(HTMLAnchorElement.prototype, 'click', view.click);
    wired = false;
  });

  const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  /** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, 266차 extremes265 꼴: 조용함은 처음부터 재고 남은 만큼만 잔다) */
  async function settle(): Promise<void> {
    let last = Date.now();
    const end = last + 15_000;
    const mo = new MutationObserver(() => (last = Date.now()));
    mo.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
    try {
      await frame();
      await frame();
      while (Date.now() - last < 40 && Date.now() < end) await new Promise((r) => setTimeout(r, Math.max(1, 40 - (Date.now() - last))));
    } finally {
      mo.disconnect();
    }
    if (Date.now() - last < 40) throw new Error('기다림 끝: DOM이 조용해지지 않음');
  }
  const toasts = (): HTMLElement => root.querySelector<HTMLElement>('.toasts')!;
  /** 알림 [종류, 글](차례 그대로) */
  const shown = (): [string, string][] =>
    [...toasts().children].map((t) => [['info', 'warn', 'error'].find((k) => t.classList.contains(k)) ?? '?', t.querySelector(':scope > span')?.textContent ?? '']);
  const lastParse = (): FakeWorker => FakeWorker.made.filter((w) => w.kind === 'parse').at(-1)!;
  const lastCheck = (): FakeWorker => FakeWorker.made.filter((w) => w.kind === 'check').at(-1)!;
  /** 그 이름을 해석한 가짜 워커 */
  const parsedBy = (name: string): FakeWorker | undefined => FakeWorker.made.find((w) => w.got.some((m) => m.type === 'parse' && m.name === name));

  /** 파일을 열고 끝날 때까지(상한 — 넘으면 「취소」로 닫고 'pending') */
  async function open(name: string, fail: { read?: unknown; head?: unknown } = {}): Promise<boolean | 'pending'> {
    toasts().replaceChildren();
    let ok: boolean | undefined;
    void app.openFile(fileOf(name, SAMPLE, fail)).then(
      (v) => (ok = v),
      () => (ok = false),
    );
    try {
      await vi.waitFor(
        () => {
          if (ok === undefined) throw new Error(`${name}: 끝나지 않음`);
        },
        { timeout: LIMIT_MS, interval: 10 },
      );
    } catch {
      app.cancel();
      return 'pending';
    }
    await settle();
    return ok!;
  }

  /** 열기가 실패한 뒤: 오류 알림 하나(이름: 단계 글 까닭) · 덮개 닫힘 · 앞 문서 그대로(시작 화면이 아님 · 제목) */
  function expectKept(prev: StepDoc, name: string, stage: string, why: string): void {
    expect(shown()).toEqual([['error', `${I(name)}: ${stage} ${why}`]]);
    expect([app.doc === prev, app.loading, inner.busyEl.hidden, inner.client.busy, inner.startEl.hidden, document.title.includes(prev.name)]).toEqual([true, null, true, false, true, true]);
  }

  it('(가)(다) 파일 읽기: 바이트를 한 번에 잡지 못하면(arrayBuffer — V8·Firefox 꼴) 「파일을 열지 못했습니다. 메모리가 …」, 앞부분 읽기는 「파일을 읽지 못했습니다. 메모리가 …」, 메모리가 아닌 읽기 실패는 메모리 글이 아님 — 앞 문서·적분 그대로', async () => {
    const A = app.doc!;
    const made = FakeWorker.made.length;
    expect(await open('big.stp', { read: new RangeError('Array buffer allocation failed') })).toBe(false);
    expectKept(A, 'big.stp', OPEN_FAIL, MEMORY_OPEN);
    expect(await open('big2.stp', { read: new RangeError('allocation size overflow') })).toBe(false);
    expectKept(A, 'big2.stp', OPEN_FAIL, MEMORY_OPEN);
    expect(await open('big.bin', { head: new RangeError('Invalid typed array length: 4294967296') })).toBe(false);
    expectKept(A, 'big.bin', READ_FAIL, MEMORY_OPEN);
    // 메모리가 아닌 읽기 실패: 까닭은 errorText 그대로(jsdom DOMException은 Error가 아니라 이름이 붙는다 — 브라우저는 글만)
    const gone = new DOMException(NOT_READABLE, 'NotReadableError');
    expect(await open('gone.bin', { head: gone })).toBe(false);
    expectKept(A, 'gone.bin', READ_FAIL, errorText(gone));
    // 읽기에서 멈춰 해석 워커에 닿지 않았다 — 앞 문서의 질량 속성도 그대로
    expect([FakeWorker.made.length - made, A.props.state, lastParse().terminated]).toEqual([0, 'done', false]);
  }, 20_000);

  it('(가)(나) 해석 워커: 본문이 메모리 꼴로 던짐·말없이 죽음(빈 ErrorEvent)·결과를 풀지 못함(messageerror)·다른 엔진의 메모리 꼴 글이면 알맞은 알림 하나와 앞 문서 그대로, 죽은 워커는 버리고 다음 열기는 새 워커', async () => {
    const A = app.doc!;
    H.packThrows = true;
    try {
      expect(await open('b1.stp')).toBe(false);
    } finally {
      H.packThrows = false;
    }
    expectKept(A, 'b1.stp', OPEN_FAIL, MEMORY_OPEN);
    expect(parsedBy('b1.stp')!.terminated).toBe(false);
    const cases: [name: string, how: Mode, say: string, why: string][] = [
      ['b2.stp', 'die', '', STOPPED],
      ['b3.stp', 'messageerror', '', STOPPED],
      ['b4.stp', 'say', 'Invalid string length', MEMORY_OPEN],
      ['b5.stp', 'say', 'The object could not be cloned.', MEMORY_OPEN],
      ['b6.stp', 'say', 'too much recursion', DEEP],
    ];
    for (const [name, how, say, why] of cases) {
      mode.parse = how;
      mode.say = say;
      try {
        expect([name, await open(name)]).toEqual([name, false]);
      } finally {
        mode.parse = 'body';
      }
      expectKept(A, name, OPEN_FAIL, why);
      // 죽은 워커(멈춤·풀지 못함)는 버린다 — 오류 응답을 보낸 워커는 그대로 쓴다
      expect([name, parsedBy(name)!.terminated]).toEqual([name, how !== 'say']);
    }
    // 다시 열기: 새 워커로 끝까지(앞 실패에서 버린 워커를 다시 쓰지 않는다)
    expect(await open('c.stp')).toBe(true);
    const w = parsedBy('c.stp')!;
    expect([app.doc!.name, w.terminated, parsedBy('b3.stp') !== w, shown().filter(([k]) => k === 'error')]).toEqual(['c.stp', false, true, []]);
  }, 30_000);

  it('(나) 해석 뒤 화면 쪽에서 메모리가 모자라면(문서 만들기 — 표 크기 넘침) 앞 문서 그대로이고 그 해석을 맡은 워커째 버린다 — 앞 문서가 새 파일의 적분 거리·곡면 정의를 받지 않음', async () => {
    const C = app.doc!;
    H.createThrows = true;
    try {
      expect(await open('d.stp')).toBe(false);
    } finally {
      H.createThrows = false;
    }
    // 464차: 해석 뒤 화면에 올리는 단계의 메모리 꼴은 단계를 가리지 않는 글(전에는 열기 단계 글 MEMORY_OPEN — 파일은 다 읽었다, showmem464)
    expectKept(C, 'd.stp', OPEN_FAIL, MEMORY_ANY);
    expect([parsedBy('d.stp')!.terminated, inner.client.lastDone, inner.client.lastSurf, await inner.client.faceSurfaces()]).toEqual([true, 0, 0, null]);
    // 다시 열기 됨
    expect(await open('e.stp')).toBe(true);
    expect([app.doc!.name, parsedBy('e.stp') !== parsedBy('d.stp')]).toEqual(['e.stp', true]);
  }, 20_000);

  it('(가)(나)(다) 질량 속성: 문서를 연 뒤 적분하던 해석 워커가 말없이 죽으면 「계산 중」에 남지 않고 속성 탭 안내는 「해석 워커가 멈췄습니다(메모리…)」(다른 파일을 열지 않았다), 문서 그대로, 다음 열기는 새 워커', async () => {
    mode.holdProps = true;
    let held: FakeWorker | undefined;
    try {
      expect(await open('f.stp')).toBe(true);
      held = parsedBy('f.stp')!;
      await vi.waitFor(
        () => {
          if (!held!.got.some((m) => m.type === 'props')) throw new Error('적분 요청이 아직 없음');
        },
        { timeout: LIMIT_MS, interval: 10 },
      );
    } finally {
      mode.holdProps = false;
    }
    const w = held!;
    const F = app.doc!;
    inner.panel.setTab('props');
    await settle();
    expect([F.props.state, inner.panel.el.textContent!.includes('계산 중')]).toEqual(['running', true]);
    w.onerror?.({ message: '', preventDefault() {} });
    await settle();
    const text = inner.panel.el.textContent ?? '';
    expect([F.props.state, app.doc === F, w.terminated, text.includes(STOPPED), text.includes(OTHER_FILE), text.includes('계산 중')]).toEqual(['stopped', true, true, true, false, false]);
    inner.panel.setTab('tree');
    // 다음 열기는 새 워커(보통 적분 — 끝까지)
    expect(await open('g.stp')).toBe(true);
    expect(parsedBy('g.stp') !== w).toBe(true);
    await vi.waitFor(
      () => {
        if (app.doc!.props.state !== 'done') throw new Error('적분이 끝나지 않음');
      },
      { timeout: LIMIT_MS, interval: 10 },
    );
  }, 20_000);

  it('(가)(나)(다) 그림 저장·내보내기: STL 버퍼·임시 주소·그림이 메모리 꼴로 실패하면 「…: 메모리가 모자랍니다…」 하나(영어 원문 아님), 문서 그대로, 다시 누르면 된다', async () => {
    const D = app.doc!;
    const v = inner.viewer!;
    /** 한 번 누르기: 누르는 동안 setTimeout만 가짜 시계 — 알림을 읽은 뒤 임시 주소를 거두는 시계(app.ts deliver — 4초)를 돌린다(파일이 끝난 뒤 돌지 않게, 257차 꼴) */
    const press = async (run: () => Promise<void>): Promise<[string, string][]> => {
      toasts().replaceChildren();
      urls.downloads = [];
      let got: [string, string][] = [];
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      try {
        await run();
        got = shown();
        vi.advanceTimersByTime(4_000);
      } finally {
        vi.useRealTimers();
      }
      await settle();
      return got;
    };
    H.stlThrows = true;
    try {
      expect(await press(() => app.exportMesh('stl', 'visible'))).toEqual([['error', `파일로 내보내지 못했습니다: ${MEMORY_ANY}`]]);
    } finally {
      H.stlThrows = false;
    }
    urls.throws = new Error('Out of memory');
    try {
      expect(await press(() => app.exportMesh('stl', 'visible'))).toEqual([['error', `파일로 내보내지 못했습니다: ${MEMORY_ANY}`]]);
    } finally {
      urls.throws = null;
    }
    Object.defineProperty(v, 'toBlob', {
      configurable: true,
      writable: true,
      value: (): never => {
        throw new RangeError('Array buffer allocation failed');
      },
    });
    try {
      expect(await press(() => app.savePng())).toEqual([['error', `그림을 저장하지 못했습니다: ${MEMORY_ANY}`]]);
    } finally {
      Reflect.deleteProperty(v, 'toBlob');
    }
    // 다시 누르면 된다 — 문서 그대로
    const ok = await press(() => app.exportMesh('stl', 'visible'));
    expect([app.doc === D, ok.length, ok[0]?.[0], /^STL로 내보냈습니다: /.test(ok[0]?.[1] ?? ''), urls.downloads.length]).toEqual([true, 1, 'info', true, 1]);
  }, 20_000);

  it('(가)(나) 간섭 검사: 보이는 메시를 옮기다 복제 실패(메모리)·검사 워커가 메모리 꼴로 실패하면 「검사하지 못했습니다: 메모리가 모자랍니다…」, 말없이 죽으면 「검사 워커가 멈췄습니다」 — 「검사 중」에 남지 않고 다시 누르면 새 워커로 끝까지', async () => {
    const D = app.doc!;
    const run = async (): Promise<unknown[]> => {
      app.runInterference();
      await vi.waitFor(
        () => {
          if (D.interference?.running !== false) throw new Error('검사 중에 남음');
        },
        { timeout: LIMIT_MS, interval: 10 },
      ).catch(() => undefined);
      await settle();
      const st = D.interference;
      const res = [st?.running, st?.error ?? null, !!st?.result, lastCheck().terminated];
      app.clearInterference();
      return res;
    };
    mode.postThrows = true;
    try {
      expect(await run()).toEqual([false, MEMORY_ANY, false, true]);
    } finally {
      mode.postThrows = false;
    }
    mode.check = 'say';
    mode.say = 'Array buffer allocation failed';
    try {
      expect(await run()).toEqual([false, MEMORY_ANY, false, true]);
    } finally {
      mode.check = 'body';
    }
    mode.check = 'die';
    try {
      expect(await run()).toEqual([false, CHECK_STOPPED, false, true]);
    } finally {
      mode.check = 'body';
    }
    const made = FakeWorker.made.length;
    expect(await run()).toEqual([false, null, true, true]);
    expect([FakeWorker.made.length - made, app.doc === D]).toEqual([1, true]);
  }, 20_000);

  it('처음부터 잡히지 않은 약속 거부·예외가 없다(워커 본문의 처리기 거부 포함)', () => {
    expect(uncaught).toEqual([]);
  });
});
