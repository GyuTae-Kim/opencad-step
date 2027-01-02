// @vitest-environment jsdom
/**
 * 292차(재발 막기): 숫자 칸 경계값 견딤 — 사용자가 숫자 칸에 치거나 붙여 넣는 값(리드가 적어 둔 기준, 269차 숫자 꼴 감사의 둘째).
 * 칸 셋: 단면 위치 칸(type=number — 브라우저가 값을 정리한 뒤 앱이 Number), 분해 거리 칸(type=text — 앱이 parseTypedLengths), 밀도 칸(type=number, min 0.01).
 * 값 꼴 열아홉(VALUES): 빈 칸·공백만·-0·0·음수·1e309·1e-400·NaN·Infinity·아주 큰 수·1.2.3·1,5·1,000·전각·12mm·아주 긴 글 넷(수천 자 — 자리·작은 수·목록·글자).
 * (가) 무한대·NaN·아주 큰 수가 계산에 들어가 멈춤·던짐·끝나지 않는 고리가 되면 어김, (나) 0·음수·빈 칸이 뜻 없는 칸에서 조용히 받아들여지면 어김,
 * (다) 사람이 뜻한 값이 분명한 꼴을 틀리게 읽으면 어김(못 읽으면 보이게 거절 — 269차 판단), (라) 칸을 떠난 뒤 칸에 보이는 값과 앱이 쓰는 값이 다르면 어김,
 * (마) 아주 긴 글이 떠난 뒤 칸·알림·저장소에 그대로 남거나 앱이 느려지면 어김.
 * 고친 것 셋(.runtime/r292 표·README 개발 절 292차 문단) — it를 나눠 고치기 전 실패를 따로 본다:
 *   F1 단면 위치 칸: 받은 글을 앱이 쓰는 값의 꼴로 칸에 다시(「1e-400」·「-0」·붙여 넣은 수천 자 「0.000…1」이 떠난 뒤에도 남았다 — (라)·(마)),
 *   F2 밀도 칸: 받은 밀도를 유효 열다섯 자리로 다시 보인다(여섯 자리라 99999999999가 「100000000000」으로 보였다 — (라)),
 *   F3(291차가 남긴 것): 누르고 있던 키의 되풀이가 미룬 쓰기(패널 크기·분해 손질)를 탭이 숨을 때(visibilitychange hidden — 탭 옮김·닫기, 창 blur가 오지 않을 수 있다)도 한 번.
 * - 실제 앱(StepApp — jsdom, main.ts 차례: 앱 → 번역층 → start → 예제, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로 — 269·291차 꼴).
 *   값마다: 칸에 넣고 input → Enter → (브라우저처럼 Enter가 막히지 않았으면 change) → 떠남(사용자가 고친 채면 change) → blur. 그동안 가짜 시계(setTimeout·rAF)로
 *   계산이 끝나는지(값마다 실제 시간·남은 시계 수)·칸의 보이는 값·aria-invalid·앱이 쓰는 값·알림·저장소 쓰기(Storage.prototype.setItem 감시)를 모은다.
 *   jsdom은 badInput을 세우지 않아 type=number가 지운 글이면 그 칸만 badInput 가짜(269차 꼴). 시험은 어긴 것 목록 전체를 메시지로 낸다. 셈은 [r292] 줄로 남긴다.
 * - 전각 글자는 String.fromCharCode로 만든다(ci-guard 15번). ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저(269·291차와 같은 목록).
 *   13번: 기다림은 마감 안 DOM 조용함·조건·가짜 시계뿐. 18·19번: 이 파일이 건 시계·감시·가짜 시계·문서 숨김 덮어쓰기는 파일 끝에 모두 비우고 되돌린다.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { DEFAULT_DISPLAY, Fmt, numberLocale } from '../../src/app/display';
import { productKeyOf, type StepDoc } from '../../src/app/doc';
import { parseTypedLengths, plainLength } from '../../src/app/explodetweak';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { errorText, type ParseOptions } from '../../src/app/protocol';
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
/** 줄머리 주석(/** … *\/·//)을 뺀 코드(269·291차와 같은 꼴) */
const codeOf = (t: string): string => t.replace(/^\s*\/\*[\s\S]*?\*\//gm, '').replace(/^\s*\/\/.*$/gm, '');

// ───────────────────────── 18번: 이 파일이 건 시계 ─────────────────────────

type Timer = ReturnType<typeof setTimeout>;
const real = {
  setTimeout: globalThis.setTimeout,
  clearTimeout: globalThis.clearTimeout,
  raf: globalThis.requestAnimationFrame,
  caf: globalThis.cancelAnimationFrame,
};
const clocks = { timeouts: new Set<Timer>(), frames: new Set<number>() };
type G = Record<string, unknown>;
const g = globalThis as unknown as G;

beforeAll(() => {
  g.setTimeout = (fn: unknown, ms?: number, ...args: unknown[]): Timer => {
    const id: Timer = real.setTimeout(() => {
      clocks.timeouts.delete(id);
      if (typeof fn === 'function') (fn as (...a: unknown[]) => void)(...args);
    }, ms);
    clocks.timeouts.add(id);
    return id;
  };
  g.clearTimeout = (id: Timer | undefined): void => {
    if (id !== undefined) clocks.timeouts.delete(id);
    real.clearTimeout(id);
  };
  if (typeof real.raf === 'function') {
    g.requestAnimationFrame = (fn: FrameRequestCallback): number => {
      const id = real.raf.call(globalThis, (t: number) => {
        clocks.frames.delete(id);
        fn(t);
      });
      clocks.frames.add(id);
      return id;
    };
    g.cancelAnimationFrame = (id: number): void => {
      clocks.frames.delete(id);
      real.caf.call(globalThis, id);
    };
  }
});

afterAll(() => {
  vi.useRealTimers();
  for (const id of clocks.timeouts) real.clearTimeout(id);
  if (typeof real.caf === 'function') for (const id of clocks.frames) real.caf.call(globalThis, id);
  clocks.timeouts.clear();
  clocks.frames.clear();
  Object.assign(g, { setTimeout: real.setTimeout, clearTimeout: real.clearTimeout });
  if (typeof real.raf === 'function') Object.assign(g, { requestAnimationFrame: real.raf, cancelAnimationFrame: real.caf });
  Reflect.deleteProperty(document, 'hidden');
  Reflect.deleteProperty(document, 'visibilityState');
});

// ───────────────────────── 1부: 소스 글 ─────────────────────────

const SRC: [file: string, code: string][] = tsFiles('src').map((f) => [f, codeOf(read(f))]);
const codeAt = (file: string): string => SRC.find(([f]) => f === file)?.[1] ?? '';
const APP = 'src/app/app.ts';
const PROPS = 'src/app/propsview.ts';
const SBAR = 'src/app/sectionbar.ts';

/** 숫자 칸 자리(269차 표와 같다 — 칸 셋·막대 둘·거리 글 읽기): 새 숫자 칸이면 그 칸을 (가)~(마)로 보고 표에. 575차 꺾는 자리 칸: 받은 수는 앱이 쓰는 값의 꼴(fieldNum)로 다시 보이고, 넘친 수 · 이웃을 넘는 수는 받지 않는다 */
const SITES: [name: string, re: RegExp, want: Record<string, number>][] = [
  ["type: 'number'", /type: 'number'/g, { 'src/app/cutlist.ts': 1, 'src/app/drillview.ts': 1, 'src/app/findgroup.ts': 1, 'src/app/flatview.ts': 1, 'src/app/foldview.ts': 1, 'src/app/moveview.ts': 1, 'src/app/nestview.ts': 2, [PROPS]: 1, 'src/app/quoteview.ts': 1, [SBAR]: 1 }],
  ["type: 'range'", /type: 'range'/g, { [APP]: 1, 'src/app/moveview.ts': 1, [SBAR]: 1 }],
  ["type: 'text'", /type: 'text'/g, { 'src/app/boltlenview.ts': 1, 'src/app/explodebar.ts': 1, 'src/app/hoseview.ts': 1, 'src/app/inspectview.ts': 1, 'src/app/oringpane.ts': 1, 'src/app/pinchview.ts': 1, 'src/app/scrubview.ts': 1, 'src/app/stackview.ts': 3, 'src/app/stepview.ts': 1, 'src/app/wiresview.ts': 2, 'src/app/wrenchtries.ts': 1 }],
  ['parseTypedLengths(', /parseTypedLengths\(/g, { 'src/app/explodetool.ts': 1, 'src/app/explodetweak.ts': 1 }],
  // F3은 새 듣개 없이 283차 탭 숨김 듣개에 — pagehide 듣개 0(274차 bfcache274 표 그대로)
  ["'pagehide'", /'pagehide'/g, {}],
];
/** 292차 고침 줄 */
const FIXES: [id: string, what: string, file: string, p: string | RegExp][] = [
  ['F1', '단면 위치 칸 — 받은 글을 앱이 쓰는 값의 꼴로 칸에 다시', SBAR, /viewer\.setSectionPosition\(v, \{ world: true \}\);\s*const t = String\(Number\(s\)\);\s*if \(this\.num\.value !== t\) this\.num\.value = t;/],
  ['F2', '밀도 칸 — 받은 밀도를 유효 열다섯 자리로 다시 보임', PROPS, 'String(Number((d.density / 1000).toPrecision(15)))'],
  [
    'F3',
    '탭이 숨을 때도 되풀이가 미룬 쓰기를 한 번(283차 visibilitychange 듣개 — 새 듣개 0)',
    APP,
    // 373차: 숨김 갈래가 묶음이 됨(누름 장부 비우기를 뒤에 — hiddenpress373) — letGo는 그 첫 줄 그대로
    /document\.addEventListener\('visibilitychange', \(\) => \{\s*const a = document\.activeElement as HTMLElement;\s*if \(!document\.hidden\) void this\.refreshRecent\(\)[^\n]*\n\s*else \{\s*this\.letGo\(\);/,
  ],
];

describe('292차: 숫자 칸 경계값 감사 표(소스 글)', () => {
  it('숫자 칸 자리가 269차 표와 같고(575차 꺾는 자리 칸 하나) pagehide 듣개 0, 292차 고침 줄(F1~F3)이 있다', () => {
    const bad: string[] = [];
    for (const [name, re, want] of SITES) {
      const got: Record<string, number> = {};
      for (const [f, t] of SRC) {
        const n = t.match(re)?.length ?? 0;
        if (n) got[f] = n;
      }
      if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(`${name}: ${JSON.stringify(got)} — 표 ${JSON.stringify(want)}`);
    }
    for (const [id, what, file, p] of FIXES) if (!(typeof p === 'string' ? codeAt(file).includes(p) : p.test(codeAt(file)))) bad.push(`${id} ${what} — ${file}`);
    expect(bad, bad.join('\n')).toEqual([]);
  });
});

// ───────────────────────── 2부: 순수 ─────────────────────────

/** 반각 ASCII → 전각(263차 꼴 — 날 글자 없이) */
const wide = (s: string): string => s.replace(/[!-~]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0xfee0));
/** 아주 긴 글(수천 자) */
const LONG = 5000;
/** 값 꼴(리드 기준 열여섯 — 아주 긴 글은 넷으로) */
const VALUES: [id: string, text: string][] = [
  ['빈 칸', ''],
  ['공백만', '   '],
  ['-0', '-0'],
  ['0', '0'],
  ['음수', '-5'],
  ['1e309', '1e309'],
  ['1e-400', '1e-400'],
  ['NaN', 'NaN'],
  ['Infinity', 'Infinity'],
  ['아주 큰 수', '99999999999'],
  ['1.2.3', '1.2.3'],
  ['1,5', '1,5'],
  ['1,000', '1,000'],
  ['전각', wide('12.5')],
  ['12mm', '12mm'],
  ['긴 자리', '1'.repeat(LONG)],
  ['긴 작은 수', `0.${'0'.repeat(LONG)}1`],
  ['긴 목록', '1;'.repeat(LONG / 2)],
  ['긴 글자', 'a'.repeat(LONG)],
];
const LANGS = ['ko', 'en', 'ja', 'zh-CN', 'de'] as const;
/** 앱과 같은 꼴(explodetool.ts typed): 그 언어 Fmt의 좌표 구분이 「;」면 쉼표 소수 */
const commaOf = (lang: string): boolean => new Fmt('mm', DEFAULT_DISPLAY, numberLocale(lang)).sep.startsWith(';');
/** 거리 칸 읽기(장면 mm·표시 mm) — 글로(−0은 「-0」) */
const readText = (s: string, lang: string): string => {
  const r = parseTypedLengths(s, { comma: commaOf(lang), factor: 1, sceneMm: 1 });
  return r === null || r === 'unit' ? String(r) : r.map((x) => (Object.is(x, -0) ? '-0' : String(x))).join(';');
};
/** jsdom type=number 값 정리(긴 글은 길이로) */
const sanitized = (s: string): string => {
  const i = document.createElement('input');
  i.type = 'number';
  i.value = s;
  return i.value.length > 40 ? `${i.value.slice(0, 6)}…(${i.value.length}자)` : i.value;
};

describe('292차 순수: 값 꼴마다 거리 칸 읽기(다섯 언어)·브라우저 type=number 값 정리', () => {
  it('(가)(다)(마) 거리 칸은 지수·NaN·Infinity·넘친 긴 자리·1.2.3·전각·글자를 거절(null), 쉼표는 언어 꼴(점 소수 넷은 목록, de는 소수점), 단위 글은 받음 — 읽기는 긴 글에서도 곧 끝난다', () => {
    const want: Record<string, string[]> = {
      '빈 칸': ['null', 'null'],
      공백만: ['null', 'null'],
      '-0': ['-0', '-0'],
      '0': ['0', '0'],
      음수: ['-5', '-5'],
      '1e309': ['null', 'null'],
      '1e-400': ['null', 'null'],
      NaN: ['null', 'null'],
      Infinity: ['null', 'null'],
      '아주 큰 수': ['99999999999', '99999999999'],
      '1.2.3': ['null', 'null'],
      '1,5': ['1;5', '1.5'],
      '1,000': ['1;0', '1'],
      전각: ['null', 'null'],
      '12mm': ['12', '12'],
      '긴 자리': ['null', 'null'],
      '긴 작은 수': ['0', '0'],
      '긴 목록': ['null', 'null'],
      '긴 글자': ['null', 'null'],
    };
    const got: Record<string, string[]> = {};
    const exp: Record<string, string[]> = {};
    const t0 = performance.now();
    for (const [id, s] of VALUES) {
      got[id] = LANGS.map((l) => readText(s, l));
      exp[id] = [...LANGS.slice(0, 4).map(() => want[id]![0]!), want[id]![1]!];
    }
    const ms = performance.now() - t0;
    expect(got).toEqual(exp);
    expect(ms, `읽기 ${ms.toFixed(1)} ms`).toBeLessThan(1000);
  });

  it('브라우저 type=number 값 정리(jsdom = HTML 명세 문법 + 유한): 1e309·NaN·Infinity·1.2.3·쉼표·전각·단위·긴 자리(넘침)·긴 목록·글자는 빈 값, 1e-400·긴 작은 수는 그대로(0으로 읽힘)', () => {
    expect(VALUES.map(([id, s]) => [id, sanitized(s)])).toEqual([
      ['빈 칸', ''],
      ['공백만', ''],
      ['-0', '-0'],
      ['0', '0'],
      ['음수', '-5'],
      ['1e309', ''],
      ['1e-400', '1e-400'],
      ['NaN', ''],
      ['Infinity', ''],
      ['아주 큰 수', '99999999999'],
      ['1.2.3', ''],
      ['1,5', ''],
      ['1,000', ''],
      ['전각', ''],
      ['12mm', ''],
      ['긴 자리', ''],
      ['긴 작은 수', `0.0000…(${LONG + 3}자)`],
      ['긴 목록', ''],
      ['긴 글자', ''],
    ]);
  });
});

// ───────────────────────── 3부: 실제 앱 ─────────────────────────

/** 해석·검사 워커 대신(화면 쪽): 해석은 같은 해석 함수로, 검사는 받기만(269·291차 꼴) */
class FakeWorker {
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
    setTimeout(() => {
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
  }
  terminate(): void {
    this.terminated = true;
  }
}

interface Inner {
  panel: { setTab(t: string): void };
  resizer: { reset(): void };
}

/** 값 하나의 결과 */
interface Row {
  id: string;
  /** 브라우저가 준 value(긴 글은 길이로) */
  browser: string;
  /** 알림 칸 글 */
  said: string[];
  /** Enter 직후 칸의 aria-invalid */
  invalid: string | null;
  /** 떠난 뒤 칸 글 */
  after: string;
  /** 떠난 뒤 aria-invalid */
  invalidAfter: string | null;
  /** 실제 걸린 시간(ms) */
  ms: number;
}
const short = (s: string): string => (s.length > 24 ? `${s.slice(0, 8)}…(${s.length}자)` : s);
const longs = VALUES.filter(([, s]) => s.length >= 1000).map(([, s]) => s);
/** 긴 글 조각(1000자)이 들어 있는지 */
const holdsLong = (s: string): boolean => longs.some((l) => s.includes(l.slice(0, 1000)));

describe('292차 실제 앱: 숫자 칸 셋이 경계값에서 멈추거나 틀리게 읽지 않고, 떠난 뒤 칸에 앱이 쓰는 값을 보이며, 키를 누른 채 탭이 숨어도 미룬 쓰기를 한다', () => {
  let root: HTMLElement;
  let app: StepApp;
  let inner: Inner;
  let unlocalize: (() => void) | null = null;
  const saved = {
    href: location.href,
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
  /** 이 시험이 덮은 앱·도구 함수(afterEach가 걷음) */
  const stubbed: [object, string][] = [];

  beforeAll(async () => {
    fast = fastApp();
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(269·291차와 같은 목록)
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
    history.replaceState(null, '', '/');
    // main.ts와 같은 차례: 앱 → 번역층 → start → 예제
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    inner = app as unknown as Inner;
    unlocalize = await installLocalization(root);
    await app.start();
    expect(await app.openSample()).toBe(true);
    await settle();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    for (const [o, k] of stubbed.splice(0)) Reflect.deleteProperty(o, k);
    Reflect.deleteProperty(document, 'hidden');
    Reflect.deleteProperty(document, 'visibilityState');
  });

  afterAll(() => {
    vi.useRealTimers();
    closeMenu();
    closeDialog();
    unlocalize?.();
    root?.remove();
    process.off('unhandledRejection', onRejection);
    process.off('uncaughtException', onException);
    window.removeEventListener('error', onWindowError);
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
    history.replaceState(null, '', saved.href);
    fast.restore();
  });

  let fast: ReturnType<typeof fastApp>;
  /** 앱이 할 일이 없을 때까지(idle.ts) */
  const settle = (): Promise<void> => fast.settle();
  /** 조건이 설 때까지(상한 — ci-guard 13번) */
  const until = (what: string, ok: () => boolean): Promise<void> =>
    vi.waitFor(
      () => {
        if (!ok()) throw new Error(what);
      },
      { timeout: 5_000, interval: 10 },
    );
  /** 앱·도구 함수를 부른 수를 세며 원래 것으로(이 시험 동안 — afterEach가 걷음) */
  function count<T extends object>(o: T, k: string): { n: number } {
    const c = { n: 0 };
    const fn = (o as unknown as Record<string, (...a: unknown[]) => unknown>)[k]!;
    (o as unknown as G)[k] = (...a: unknown[]): unknown => (c.n++, fn.apply(o, a));
    stubbed.push([o, k]);
    return c;
  }
  const toasts = (): HTMLElement => root.querySelector<HTMLElement>('.toasts')!;
  const toastTexts = (): string[] => [...toasts().children].map((t) => t.textContent ?? '');
  const blur = (): void => (document.activeElement as HTMLElement | null)?.blur?.();
  const kev = (init: KeyboardEventInit): KeyboardEvent => new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });

  /**
   * 값 하나 넣기(브라우저 흉내): 칸에 초점 → value → input → Enter(막히지 않았고 앱이 칸을 고치지 않았으면 change — 크롬이 Enter에 change) →
   * 떠남(사용자가 고친 채 change가 아직이면 change — 앱이 칸을 다시 쓰면 브라우저는 떠날 때 change를 내지 않는다) → blur.
   * before는 change 직전(badInput 가짜 등), field는 떠날 때 칸(밀도 칸은 다시 그려 새 칸)
   */
  async function put(el: HTMLInputElement, s: string, opt: { before?: (el: HTMLInputElement, browser: string) => void; field?: () => HTMLInputElement } = {}): Promise<Row> {
    toasts().replaceChildren();
    const t0 = process.hrtime.bigint();
    el.focus();
    el.value = s;
    const browser = el.value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    let dirty = true;
    const change = (): void => {
      opt.before?.(el, browser);
      try {
        el.dispatchEvent(new Event('change', { bubbles: true }));
      } finally {
        Reflect.deleteProperty(el, 'validity');
      }
      dirty = false;
    };
    const e = kev({ key: 'Enter', code: 'Enter' });
    el.dispatchEvent(e);
    const invalid = el.getAttribute('aria-invalid');
    if (el.value !== browser) dirty = false;
    else if (!e.defaultPrevented) change();
    await vi.advanceTimersByTimeAsync(50);
    if (dirty && el.isConnected && el.value === browser) change();
    el.blur();
    await vi.advanceTimersByTimeAsync(50);
    const f = opt.field?.() ?? el;
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    return { id: '', browser: short(browser), said: toastTexts(), invalid, after: f.value, invalidAfter: f.getAttribute('aria-invalid'), ms };
  }

  /** 가짜 시계 안에서 값마다 돌리고 끝에 6초 흘려 남은 시계 수를 본다(끝나지 않는 고리 — 다시 거는 시계) */
  async function clocked<T>(run: () => Promise<T>): Promise<{ out: T; timers: number }> {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'requestAnimationFrame', 'cancelAnimationFrame'] });
    try {
      const out = await run();
      await vi.advanceTimersByTimeAsync(6000);
      const timers = vi.getTimerCount();
      return { out, timers };
    } finally {
      vi.useRealTimers();
    }
  }
  /** 저장소 쓰기(열쇠 = 값 길이) */
  function storageWatch(): { writes: () => string[]; long: () => number } {
    const set = vi.spyOn(Storage.prototype, 'setItem');
    return {
      writes: () => set.mock.calls.map((c) => `${String(c[0])}=${String(c[1]).length}자`),
      long: () => set.mock.calls.filter((c) => holdsLong(String(c[1]))).length,
    };
  }
  /** 공통 판정: (가) 시간·남은 시계, (마) 떠난 뒤 칸 글 길이·알림·저장소에 긴 글 */
  function common(name: string, rows: Row[], timers: number, st: { writes: () => string[]; long: () => number }, bad: string[]): void {
    for (const r of rows) {
      process.stderr.write(`[r292] ${name} ${r.id}: value ${JSON.stringify(r.browser)} · 알림 ${r.said.length} · invalid ${r.invalid} · 떠난 뒤 ${JSON.stringify(short(r.after))} · ${r.ms.toFixed(1)} ms\n`);
      if (r.ms > 1500) bad.push(`${name} ${r.id}: ${r.ms.toFixed(0)} ms(느림 — (가)(마))`);
      if (r.after.length > 32) bad.push(`${name} ${r.id}: 떠난 뒤 칸에 ${r.after.length}자가 남음 — (마)`);
      if (r.said.some((t) => t.length > 300 || holdsLong(t))) bad.push(`${name} ${r.id}: 알림 칸이 긴 글을 담음 — (마)`);
      if (r.invalidAfter) bad.push(`${name} ${r.id}: 떠난 뒤에도 aria-invalid=${r.invalidAfter}`);
    }
    process.stderr.write(`[r292] ${name}: 남은 가짜 시계 ${timers} · 저장소 쓰기 ${st.writes().length} ${st.writes().slice(0, 4).join(', ')}\n`);
    if (timers > 10) bad.push(`${name}: 6초 뒤에도 가짜 시계 ${timers}개(끝나지 않는 고리 — (가))`);
    if (st.long()) bad.push(`${name}: 저장소에 긴 글 ${st.long()}번 — (마)`);
  }

  it('(가)~(마) 고침 F1 — 단면 위치 칸: 브라우저가 지운 값은 보이게 거절하고, 받은 값(-0·0·음수·1e-400·아주 큰 수·긴 작은 수)은 그 위치로 걸며 떠난 뒤 칸에 앱이 쓰는 값의 글을 보인다', async () => {
    const bad: string[] = [];
    app.setSectionAxis('x');
    await until('단면 막대가 아직 없음', () => !!root.querySelector('.section-num') && root.querySelector<HTMLElement>('.section-bar')?.hidden === false);
    await settle();
    const num = root.querySelector<HTMLInputElement>('.section-num')!;
    const pos = (): number => app.viewer!.section!.position * app.fmt.factor;
    const st = storageWatch();
    try {
      const { out: rows, timers } = await clocked(async () => {
        const out: (Row & { was: number; now: number; before: string })[] = [];
        for (const [id, s] of VALUES) {
          const was = pos();
          const before = num.value;
          const r = await put(num, s);
          out.push({ ...r, id, was, now: pos(), before });
        }
        return out;
      });
      for (const r of rows) {
        // 496차: 장면 범위 밖 수(예제 모형 x 범위 밖 음수 -5·아주 큰 수)도 거절 — 범위 경고(fields496). 거절 길의 확인((나))은 같다
        const warned = r.said.filter((t) => t.includes('단면 위치를 읽지 못했습니다') || t.includes('단면 위치가 모형 범위 밖입니다')).length;
        if (!Number.isFinite(r.now)) bad.push(`단면 ${r.id}: 위치 ${r.now} — (가)`);
        if (warned) {
          // 거절: 위치 그대로·칸은 앞 글
          if (r.now !== r.was || r.after !== r.before) bad.push(`단면 ${r.id}: 거절했는데 위치 ${r.was} → ${r.now}·칸 ${short(r.before)} → ${short(r.after)} — (나)`);
        } else {
          // 받음: 빈 칸(브라우저가 지운 글)이 0으로 걸리면 안 되고, 앱이 쓰는 값 = 브라우저 값, 떠난 뒤 칸 = 그 값의 글
          if (r.browser === '') bad.push(`단면 ${r.id}: 빈 값을 말없이 받음(위치 ${r.now}) — (나)`);
          if (r.now !== Number(VALUES.find(([id]) => id === r.id)![1])) bad.push(`단면 ${r.id}: 앱 위치 ${r.now} ≠ 넣은 값 ${r.browser} — (다)`);
          if (r.after !== String(r.now)) bad.push(`단면 ${r.id}: 떠난 뒤 칸 ${JSON.stringify(short(r.after))} ≠ 앱이 쓰는 값 ${String(r.now)} — (라)`);
        }
      }
      common('단면', rows, timers, st, bad);
    } finally {
      blur();
      app.setSectionAxis(null);
      await settle();
    }
    expect(bad, bad.join('\n')).toEqual([]);
  }, 60_000);

  it('(가)~(마) 고침 F2 — 밀도 칸: 0·-0·음수·1e-400(0으로 읽힘)·브라우저가 지운 값은 보이게 거절(밀도 그대로), 빈 칸은 지우기(155차), 받은 밀도는 떠난 뒤 칸에 같은 값으로 보인다', async () => {
    const bad: string[] = [];
    inner.panel.setTab('props');
    await settle();
    const body = (): HTMLElement => root.querySelector<HTMLElement>('#panel-body')!;
    const field = (): HTMLInputElement => body().querySelector<HTMLInputElement>('input.dlg-input')!;
    const st = storageWatch();
    try {
      const { out: rows, timers } = await clocked(async () => {
        const out: (Row & { was: number | null; now: number | null; before: string; text: string })[] = [];
        for (const [id, s] of VALUES) {
          app.setDensity(2500);
          await vi.advanceTimersByTimeAsync(50);
          const was = app.doc!.density;
          const before = field().value;
          // jsdom은 badInput을 세우지 않는다 — 글을 넣었는데 브라우저가 빈 값으로 지웠으면 브라우저처럼 badInput(269차 꼴)
          const r = await put(field(), s, {
            before: (el, browser) => {
              if (s && !browser) Object.defineProperty(el, 'validity', { configurable: true, value: { badInput: true } });
            },
            field,
          });
          out.push({ ...r, id, was, now: app.doc!.density, before, text: body().textContent ?? '' });
        }
        return out;
      });
      for (const r of rows) {
        const warned = r.said.filter((t) => t.includes('밀도를 바꾸지 않았습니다')).length;
        if (r.now !== null && !(Number.isFinite(r.now) && r.now > 0)) bad.push(`밀도 ${r.id}: 밀도 ${r.now} — (가)(나)`);
        if (/NaN|Infinity/.test(r.text)) bad.push(`밀도 ${r.id}: 속성 탭 글에 NaN·Infinity — (가)`);
        if (warned) {
          if (r.now !== r.was || r.after !== r.before) bad.push(`밀도 ${r.id}: 거절했는데 밀도 ${r.was} → ${r.now}·칸 ${short(r.before)} → ${short(r.after)} — (나)`);
        } else if (r.browser === '') {
          if (r.now !== null || r.after !== '') bad.push(`밀도 ${r.id}: 빈 칸이 지우기가 아님(밀도 ${r.now}·칸 ${short(r.after)})`);
        } else {
          const g = Number(VALUES.find(([id]) => id === r.id)![1]);
          if (!(g > 0) || r.now !== g * 1000) bad.push(`밀도 ${r.id}: 0·음수·다른 값을 받음(밀도 ${r.now}, 넣은 ${r.browser}) — (나)(다)`);
          if (r.now !== null && Math.abs(Number(r.after) * 1000 - r.now) > Math.abs(r.now) * 1e-12)
            bad.push(`밀도 ${r.id}: 떠난 뒤 칸 ${JSON.stringify(r.after)} g/cm³ ≠ 앱이 쓰는 ${r.now / 1000} g/cm³ — (라)`);
        }
      }
      common('밀도', rows, timers, st, bad);
    } finally {
      blur();
      app.setDensity(null);
      inner.panel.setTab('tree');
      await settle();
    }
    expect(bad, bad.join('\n')).toEqual([]);
  }, 60_000);

  it('(가)~(마) 분해 거리 칸(실제 막대 — 방향 X, 고른 것 옮기기): 못 읽는 값·너무 먼 값은 알림과 칸 오류 표시로 거절(손질 그대로), 받은 값은 그 거리로 걸고 떠난 뒤 칸에 앱이 쓰는 거리를 보인다', async () => {
    const bad: string[] = [];
    const d: StepDoc = app.doc!;
    const key = d.scene.meshes.map((m) => productKeyOf(d.products, m.id)).find((k): k is string => !!k)!;
    app.selectKey(key);
    app.toggleExplode(true);
    await until('분해 조각을 아직 받지 않음', () => !!app.tweakTool && app.explodeOpen);
    app.setExplode(1);
    app.setExplodeAxis('x');
    await settle();
    const tool = app.tweakTool!;
    const inp = root.querySelector<HTMLInputElement>('.explode-num')!;
    const moves = (): string => JSON.stringify(app.doc!.tweaks ? [...app.doc!.tweaks.moves('x')] : []);
    const log: boolean[] = [];
    const typed = tool.typed.bind(tool);
    (tool as unknown as { typed: (s: string) => boolean }).typed = (s: string): boolean => {
      const r = typed(s);
      log.push(r);
      return r;
    };
    stubbed.push([tool, 'typed']);
    const st = storageWatch();
    try {
      const { out: rows, timers } = await clocked(async () => {
        const out: (Row & { ok: boolean | undefined; was: string; now: string; hidden: boolean })[] = [];
        for (const [id, s] of VALUES) {
          // 값마다 같은 출발: 칸을 열고(막 끈 끌기가 없으면 고른 것 옮기기) 25 mm로 건 뒤 그 값
          if (inp.closest('[hidden]')) tool.enterDistance();
          await put(inp, '25');
          if (inp.closest('[hidden]')) tool.enterDistance();
          log.length = 0;
          const was = moves();
          const r = await put(inp, s);
          out.push({ ...r, id, ok: log[0], was, now: moves(), hidden: !!inp.closest('[hidden]') });
        }
        return out;
      });
      for (const r of rows) {
        if (/null|NaN|Infinity/.test(r.now)) bad.push(`거리 ${r.id}: 손질에 유한하지 않은 수 — (가)`);
        if (r.ok) {
          const v = (parseTypedLengths(VALUES.find(([id]) => id === r.id)![1], { comma: false, factor: 1, sceneMm: 1 }) as number[])[0]!;
          const want = plainLength(Math.abs(v), app.fmt);
          if (r.said.length) bad.push(`거리 ${r.id}: 받았는데 알림 ${r.said.join(' / ')}`);
          if (!(r.after === want || (r.hidden && r.after === ''))) bad.push(`거리 ${r.id}: 떠난 뒤 칸 ${JSON.stringify(short(r.after))} ≠ 앱이 쓰는 거리 ${want} — (라)`);
        } else {
          if (!r.said.length || r.invalid !== 'true') bad.push(`거리 ${r.id}: 거절이 보이지 않음(알림 ${r.said.length}·aria-invalid ${r.invalid}) — (나)(다)`);
          if (r.now !== r.was) bad.push(`거리 ${r.id}: 거절했는데 손질이 바뀜 — (나)`);
          if (r.after !== '25') bad.push(`거리 ${r.id}: 떠난 뒤 칸 ${JSON.stringify(short(r.after))} ≠ 보이던 거리 25 — (라)`);
        }
      }
      common('거리', rows, timers, st, bad);
    } finally {
      blur();
      app.setExplodeAxis('free');
      app.toggleExplode(false);
      app.selectKey(null);
      await settle();
    }
    expect(bad, bad.join('\n')).toEqual([]);
  }, 60_000);

  /** 탭 숨김(문서 hidden·visibilityState를 덮어 읽고 visibilitychange) */
  function hide(hidden: boolean): void {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (hidden ? 'hidden' : 'visible') });
    document.dispatchEvent(new Event('visibilitychange'));
  }
  /** 떠남(PageTransitionEvent가 없으면 Event에 persisted를 붙여 — bfcache274 꼴) */
  function pagehide(): void {
    const e = typeof PageTransitionEvent === 'function' ? new PageTransitionEvent('pagehide', { persisted: false }) : Object.assign(new Event('pagehide'), { persisted: false });
    window.dispatchEvent(e);
  }
  /** 처음 keydown 하나 + 되풀이 다섯(누른 채) */
  function press(t: Element, init: KeyboardEventInit): void {
    t.dispatchEvent(kev({ ...init, repeat: false }));
    for (let i = 0; i < 5; i++) t.dispatchEvent(kev({ ...init, repeat: true }));
  }
  /** 두 차례(숨김 → 떠남, 명세 차례 떠남 → 숨김)마다 [누른 뒤 쓰기, 숨김·떠남 뒤 쓰기, 보이고 뗀 뒤 쓰기] */
  async function hiddenOrders(t: Element, init: KeyboardEventInit, writes: () => number, reset: () => void): Promise<[string, number, number, number][]> {
    const out: [string, number, number, number][] = [];
    for (const order of [['visibilitychange', 'pagehide'], ['pagehide', 'visibilitychange']] as const) {
      reset();
      press(t, init);
      const a = writes();
      for (const ev of order) if (ev === 'pagehide') pagehide();
      else hide(true);
      const b = writes();
      hide(false);
      t.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, cancelable: true, ...init }));
      await settle();
      out.push([order.join('→'), a, b, writes()]);
    }
    return out;
  }

  it('(A2) 고침 F3 — 패널 손잡이 ←를 누른 채 탭이 숨으면(visibilitychange hidden — 탭 옮김·닫기, 창 blur 없음) 되풀이가 바꾼 크기를 한 번 쓴다(떠남이 먼저 와도), 다시 보이고 뗀 뒤 더 쓰지 않는다', async () => {
    blur();
    const sep = root.querySelector<HTMLElement>('.panel-resizer')!;
    expect(sep).not.toBeNull();
    sep.focus();
    const set = vi.spyOn(Storage.prototype, 'setItem');
    const w = (): number => set.mock.calls.filter((c) => String(c[0]).includes('panelWidth')).length;
    const got = await hiddenOrders(sep, { key: 'ArrowLeft', code: 'ArrowLeft' }, w, () => set.mockClear());
    set.mockRestore();
    inner.resizer.reset();
    blur();
    await settle();
    // 처음 누름 1(바로 씀) → 숨김에 미룬 되풀이 크기 1 → 보이고 뗀 뒤 그대로
    expect(got, JSON.stringify(got)).toEqual([
      ['visibilitychange→pagehide', 1, 2, 2],
      ['pagehide→visibilitychange', 1, 2, 2],
    ]);
  });

  it('(A2) 고침 F3 — 분해 손질 Ctrl/⌘+Z를 누른 채 탭이 숨으면 되풀이가 미룬 최근 문서 남기기를 한 번(떠남이 먼저 와도), 다시 보이고 뗀 뒤 더 남기지 않는다', async () => {
    blur();
    app.selectKey(null);
    app.toggleExplode(true);
    await until('분해 조각을 아직 받지 않음', () => !!app.tweakTool && app.explodeOpen);
    app.setExplode(1);
    await settle();
    const tool = app.tweakTool!;
    const d: StepDoc = app.doc!;
    const axis = app.explodeAxis;
    // 손질 마흔 단계(계획의 단위 낱말에 — 291차 keyrepeat291 꼴)
    const plan = (tool as unknown as { host: { plan(x: StepDoc): { units: Map<string, { level: number }> } } }).host.plan(d);
    const toks = [...plan.units].filter(([, u]) => u.level).map(([k]) => k);
    expect(toks.length).toBeGreaterThan(0);
    const tw = tool.of(d);
    for (let i = 0; i < 40; i++) {
      tw.begin(axis);
      tw.put(toks[i % toks.length]!, [i + 1, 0, 0]);
      tw.commit();
    }
    const saves = count(tool, 'save');
    try {
      const got = await hiddenOrders(document.body, { key: 'z', code: 'KeyZ', ctrlKey: true }, () => saves.n, () => (saves.n = 0));
      expect(got, JSON.stringify(got)).toEqual([
        ['visibilitychange→pagehide', 1, 2, 2],
        ['pagehide→visibilitychange', 1, 2, 2],
      ]);
    } finally {
      tw.clear(axis);
      app.toggleExplode(false);
      blur();
      await settle();
    }
  });

  it('처음부터 잡히지 않은 약속 거부·예외가 없다', () => {
    expect(uncaught).toEqual([]);
  });
});
