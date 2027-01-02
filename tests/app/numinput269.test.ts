// @vitest-environment jsdom
/**
 * 269차(재발 막기): 숫자 입력 견딤 — 사용자가 치거나 붙여 넣는 숫자(리드가 적어 둔 기준).
 * 칸 셋: 분해 거리 칸(type=text — 앱이 parseTypedLengths로 읽는다), 단면 위치 칸·밀도 칸(type=number — 브라우저가 값을 정리한 뒤 앱이 Number로).
 * (가) 잘못 읽어 엉뚱한 값으로 걸지 않는다(못 읽으면 거절), (나) 거절 뒤 앞 값·장면이 그대로이고 다시 칠 수 있으며 거절이 보인다,
 * (다) 같은 글이 다섯 화면 언어에서 칸의 꼴대로 읽힌다(점 소수 넷·쉼표 소수 de), (라) 칸에 보인 값을 다시 넣으면 같은 값.
 * - 표(README 개발 절 269차 문단·.runtime 표와 같은 id N1~N23·R1~R3). 고친 것 셋 — A(N17 거리 칸: 단위를 바꾸며 넘친 Infinity),
 *   B(N18 단면 칸: 인치 표시에서 장면 단위로 바꾸며 넘침), C(N19 밀도 칸: kg/m³로 바꾸며 넘침) — 은 it를 나눠 고치기 전 실패를 따로 본다.
 * - 보이지 않는·비슷한 글자(U+2212·U+2013·U+FF0D·U+00A0·U+202F·U+200B·U+FEFF)는 String.fromCharCode로 만든다(ci-guard 15번 — 날 글자 없음).
 * - 숫자 칸 자리 셈: src 전체 .ts에서 type=number·range·text 칸과 parseTypedLengths를 세어 표와 같다 — 표 밖 새 숫자 칸이면 실패(그 칸을 (가)~(라)로 보고 표에).
 * - 실제 앱(StepApp — jsdom, main.ts 차례: 앱 → 번역층 → start, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로 — ime263 꼴).
 *   jsdom은 badInput을 세우지 않아 type=number가 지운 글이면 그 칸만 badInput 가짜(끝나면 거둠 — ime263 꼴). 앱·뷰어 함수 가짜(기록만)도 그 시험 끝에 거둔다.
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저(ime263과 같은 목록). 13번: 기다림은 vi.waitFor(조건·상한)·마감 안 DOM 조용함뿐(횟수 고리 없음).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { DEFAULT_DISPLAY, Fmt, numberLocale } from '../../src/app/display';
import { productKeyOf } from '../../src/app/doc';
import { parseTypedLengths, plainLength, typedDelta } from '../../src/app/explodetweak';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { errorText, type ParseOptions } from '../../src/app/protocol';
import { fake2d, fakeGL } from './fakeview';
import { fastApp } from './idle';

const ROOT = join(__dirname, '../..');
/** src 아래 .ts 전부(저장소 기준 경로, 이름 차례) */
function tsFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir))
    .sort()
    .flatMap((f) => (statSync(join(ROOT, dir, f)).isDirectory() ? tsFiles(`${dir}/${f}`) : f.endsWith('.ts') ? [`${dir}/${f}`] : []));
}
/** 줄머리 주석(/** … *\/·//)을 뺀 코드(263차 ime263과 같은 꼴) */
const codeOf = (t: string): string => t.replace(/^\s*\/\*[\s\S]*?\*\//gm, '').replace(/^\s*\/\/.*$/gm, '');
const SRC: [file: string, code: string][] = tsFiles('src').map((f) => [f, codeOf(readFileSync(join(ROOT, f), 'utf8'))]);

/** 숫자 칸 자리(269차 표 — 칸 셋·막대 둘): type=number 셋(단면·밀도·575차 꺾는 자리), range 둘(분해·단면), 글 칸 하나(분해 거리), 거리 글 읽기 정의 하나·부르는 곳 하나 */
const SITES: [name: string, re: RegExp, want: Record<string, number>][] = [
  ["type: 'number'", /type: 'number'/g, { 'src/app/cutlist.ts': 1, 'src/app/drillview.ts': 1, 'src/app/findgroup.ts': 1, 'src/app/flatview.ts': 1, 'src/app/foldview.ts': 1, 'src/app/moveview.ts': 1, 'src/app/nestview.ts': 2, 'src/app/propsview.ts': 1, 'src/app/quoteview.ts': 1, 'src/app/sectionbar.ts': 1 }],
  ["type: 'range'", /type: 'range'/g, { 'src/app/app.ts': 1, 'src/app/moveview.ts': 1, 'src/app/sectionbar.ts': 1 }],
  ["type: 'text'", /type: 'text'/g, { 'src/app/boltlenview.ts': 1, 'src/app/explodebar.ts': 1, 'src/app/hoseview.ts': 1, 'src/app/inspectview.ts': 1, 'src/app/oringpane.ts': 1, 'src/app/pinchview.ts': 1, 'src/app/scrubview.ts': 1, 'src/app/stackview.ts': 3, 'src/app/stepview.ts': 1, 'src/app/wiresview.ts': 2, 'src/app/wrenchtries.ts': 1 }],
  ['parseTypedLengths(', /parseTypedLengths\(/g, { 'src/app/explodetool.ts': 1, 'src/app/explodetweak.ts': 1 }],
];

describe('269차: 숫자 칸 자리 셈', () => {
  it('사람이 치는 숫자 칸·막대와 거리 글 읽기 자리가 파일마다 표와 같다(표 밖 새 자리면 그 칸을 (가)~(라)로 보고 표에)', () => {
    const got: Record<string, Record<string, number>> = {};
    for (const [name, re] of SITES)
      for (const [f, t] of SRC) {
        const n = t.match(re)?.length ?? 0;
        if (n) (got[name] ??= {})[f] = n;
      }
    expect(got).toEqual(Object.fromEntries(SITES.map(([name, , want]) => [name, want])));
  });
});

// ───────────────────────── 순수 함수 ─────────────────────────

const ch = (c: number): string => String.fromCharCode(c);
/** U+2212 빼기 */
const MINUS = ch(0x2212);
/** U+2013 대시 */
const EN_DASH = ch(0x2013);
/** U+FF0D 전각 빼기 */
const WIDE_MINUS = ch(0xff0d);
/** U+00A0 끊지 않는 빈칸 */
const NBSP = ch(0x00a0);
/** U+202F 좁은 끊지 않는 빈칸 */
const NNBSP = ch(0x202f);
/** U+200B 폭 없는 빈칸 */
const ZWSP = ch(0x200b);
/** U+FEFF 바이트 순서 표시 */
const BOM = ch(0xfeff);
/** 반각 ASCII → 전각(263차 꼴) */
const wide = (s: string): string => s.replace(/[!-~]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0xfee0));
/** Number.MAX_VALUE 꼴을 자리로 쓴 것(1 뒤 0 308개 = 1e308, 0 306개 = 1e306) */
const DIGITS308 = `1${'0'.repeat(308)}`;
const DIGITS306 = `1${'0'.repeat(306)}`;

const LANGS = ['ko', 'en', 'ja', 'zh-CN', 'de'] as const;
/** 앱과 같은 꼴(explodetool.ts typed): 그 언어 Fmt의 좌표 구분이 「;」면 쉼표 소수 */
const commaOf = (lang: string): boolean => new Fmt('mm', DEFAULT_DISPLAY, numberLocale(lang)).sep.startsWith(';');
type Read = number[] | 'unit' | null;
/** 거리 칸 읽기(장면 mm — factor는 장면 단위 1 → 표시 단위 몇) */
const read = (s: string, lang: string, factor = 1): Read => parseTypedLengths(s, { comma: commaOf(lang), factor, sceneMm: 1 });
/** jsdom type=number 값 정리 */
const sanitized = (s: string): string => {
  const i = document.createElement('input');
  i.type = 'number';
  i.value = s;
  return i.value;
};

describe('269차 순수: 언어 꼴·브라우저 값 정리·거리 칸 읽기', () => {
  it('(다) 다섯 언어의 소수점 꼴 — 앱과 같은 Fmt 좌표 구분(「; 」면 쉼표 소수): 점 소수 넷(ko·en·ja·zh-CN)·쉼표 소수 de', () => {
    expect(LANGS.map(commaOf)).toEqual([false, false, false, false, true]);
  });

  it('jsdom type=number 값 정리 = HTML 명세 문법(점 소수·앞 - 하나·지수) + 유한: 쉼표·U+2212·+·빈칸·단위·「5.」·Infinity·보이지 않는 글자는 앱이 보기 전에 빈 값(replace(\',\', \'.\')가 닿지 않음)', () => {
    const forms = ['12.5', '2,5', '1.234,5', '1,234.5', `1${NBSP}234,5`, `${MINUS}5`, '+5', '=5', ' 5 ', '1e3', '1e400', 'Infinity', 'NaN', '.5', '5.', '-0', `${ZWSP}5`, `${BOM}5`, '5 mm', '1e308'];
    expect(forms.map(sanitized)).toEqual(['12.5', '', '', '', '', '', '', '', '', '1e3', '', '', '', '.5', '', '-0', '', '', '', '1e308']);
  });

  it('(가)(다) 거리 칸 읽기 표(N1~N23 — 표시 단위 mm): 점 소수 넷은 같은 값, de는 쉼표·점 둘 다 소수점 — 천 단위 꼴·대시·전각 빼기·지수·Infinity·단위만·보이지 않는 글자는 null(거절)', () => {
    const T: [s: string, dot: Read, de: Read][] = [
      ['12.5', [12.5], [12.5]],
      ['2,5', [2, 5], [2.5]],
      ['1.234,5', [1.234, 5], null],
      ['1,234.5', [1, 234.5], null],
      [`1${NBSP}234,5`, null, null],
      [`1${NNBSP}234,5`, null, null],
      ['1.234', [1.234], [1.234]],
      [`${MINUS}5`, [-5], [-5]],
      [`${EN_DASH}5`, null, null],
      [`${WIDE_MINUS}5`, null, null],
      ['+5', [5], [5]],
      ['=5', null, null],
      ['1e3', null, null],
      ['1e400', null, null],
      ['Infinity', null, null],
      ['NaN', null, null],
      ['.5', [0.5], [0.5]],
      ['5.', [5], [5]],
      ['5 mm', [5], [5]],
      ['5mm', [5], [5]],
      ['0.2in', [0.2 * 25.4], [0.2 * 25.4]],
      ['mm', null, null],
      ['0', [0], [0]],
      ['-3', [-3], [-3]],
      ['1000000000000000', [1e15], [1e15]],
      [DIGITS308, [1e308], [1e308]],
      ['0.1234567890123456789', [Number('0.1234567890123456789')], [Number('0.1234567890123456789')]],
      [' \t7\n', [7], [7]],
      [`${ZWSP}5`, null, null],
      [`${BOM}5`, [5], [5]],
      [wide('12.5'), null, null],
      ['2.5; 3.5', [2.5, 3.5], [2.5, 3.5]],
      ['2,5; 3,5', [2, 5, 3, 5], [2.5, 3.5]],
    ];
    const got: Record<string, Read[]> = {};
    const want: Record<string, Read[]> = {};
    for (const [s, dot, de] of T) {
      got[JSON.stringify(s)] = LANGS.map((l) => read(s, l));
      want[JSON.stringify(s)] = [dot, dot, dot, dot, de];
    }
    expect(got).toEqual(want);
  });

  it('근거(N17): 넘친 두 성분 [Infinity, -Infinity]는 화면 평면 이동에서 [NaN, NaN, NaN] — 끌기 한도(> limit) 검사를 지나므로 읽는 곳에서 막는다(유한한 큰 값은 한도로 far)', () => {
    const d = typedDelta('sp', { yaw: 0, pitch: 0 }, { plane: [0, -1, 0] }, [0, 0, 0], [Infinity, -Infinity], 1000);
    expect(Array.isArray(d) && d.length === 3 && d.every((x) => Number.isNaN(x))).toBe(true);
    expect(typedDelta('sp', { yaw: 0, pitch: 0 }, { plane: [0, -1, 0] }, [0, 0, 0], [1e308, -1e308], 1000)).toBe('far');
  });

  it('고침 A(N17 — (가)): 인치 표시(factor 1/25.4)·ft 단위를 붙인 1e306 이상은 장면 단위로 바꾸며 넘친다 — 넘친 값은 받지 않는다(null — 이미 있는 「거리를 읽지 못했습니다」), 넘치지 않는 같은 꼴은 그대로', () => {
    expect(read(DIGITS308, 'ko')).toEqual([1e308]);
    expect((read('1', 'ko', 1 / 25.4) as number[])[0]).toBeCloseTo(25.4, 9);
    expect(read('2ft', 'zh-CN')).toEqual([609.6]);
    const ft = `${DIGITS306}ft`;
    expect([read(DIGITS308, 'ko', 1 / 25.4), read(ft, 'en'), read(`${ft}; -${ft}`, 'de'), read(`${ft}, -${ft}`, 'ja')]).toEqual([null, null, null, null]);
  });

  it('(라) 돌려 읽기: 거리 칸에 보인 값(plainLength — 점 소수·묶음 없음)을 다섯 언어 모두 같은 값으로 읽는다(표시 단위 mm·인치·m 꼴 배율)', () => {
    const off: string[] = [];
    for (const v of [0, 12.5, 1234.5678, 0.0005, 98765.4321, 1e17])
      for (const f of [
        { factor: 1, decimals: 3 },
        { factor: 1 / 25.4, decimals: 6 },
        { factor: 1000, decimals: 0 },
      ]) {
        const s = plainLength(v, f);
        for (const l of LANGS) {
          const got = read(s, l, f.factor);
          if (!(Array.isArray(got) && got.length === 1 && got[0] === Number(s) / f.factor)) off.push(`${v} ×${f.factor} ${l}: ${s} → ${JSON.stringify(got)}`);
        }
      }
    expect(off).toEqual([]);
  });
});

// ───────────────────────── 실제 앱 ─────────────────────────

/** 끝나야 하는 상한(ms) */
const LIMIT_MS = 5_000;

/** 해석·검사 워커 대신(화면 쪽): 해석은 같은 해석 함수로, 검사는 받기만 */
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

/** 앱 안쪽(시험에서만 읽는다) */
interface Inner {
  panel: { setTab(t: string): void };
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;

/** 키 사건 하나(창까지 오르고 막을 수 있게) */
const kev = (init: KeyboardEventInit): KeyboardEvent => new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });

describe('269차 실제 앱: 분해 거리·단면 위치·밀도 칸이 숫자 글을 바르게 읽거나 보이게 거절한다', () => {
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
  };
  /** 잡히지 않은 약속 거부·예외(process·창) */
  const uncaught: string[] = [];
  const onRejection = (r: unknown): void => void uncaught.push(`unhandledRejection: ${errorText(r)}`);
  const onException = (e: unknown): void => void uncaught.push(`uncaughtException: ${errorText(e)}`);
  const onWindowError = (ev: ErrorEvent): void => void uncaught.push(`window error: ${ev.message}`);

  beforeAll(async () => {
    fast = fastApp();
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(257~268차와 같은 목록 — 맨 위 곁효과는 뷰어 조각의 warmMerging 하나)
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
    // jsdom에 없는 ResizeObserver·matchMedia는 하는 일 없는 꼴로(넓은 화면 — 패널이 열린다)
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
    // main.ts와 같은 차례: 앱 → 번역층 → start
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
      { timeout: LIMIT_MS, interval: 10 },
    );
  const body = (): HTMLElement => root.querySelector<HTMLElement>('#panel-body')!;
  const toasts = (): HTMLElement => root.querySelector<HTMLElement>('.toasts')!;
  const toastTexts = (): string[] => [...toasts().children].map((t) => t.textContent ?? '');
  const blur = (): void => (document.activeElement as HTMLElement | null)?.blur?.();

  /** 단면 막대를 열고 코어 setSectionPosition을 기록하게(거두는 함수와 기록·칸) */
  async function openSection(): Promise<{ pos: unknown[]; num: HTMLInputElement; set: (...a: unknown[]) => unknown; undo: () => void }> {
    app.setSectionAxis('x');
    await until('단면 막대가 아직 없음', () => !!root.querySelector('.section-num') && root.querySelector<HTMLElement>('.section-bar')?.hidden === false);
    await settle();
    const v = app.viewer!;
    const own = v as unknown as G;
    const set = v.setSectionPosition.bind(v) as (...a: unknown[]) => unknown;
    const pos: unknown[] = [];
    own.setSectionPosition = (...a: unknown[]): unknown => {
      pos.push(a[0]);
      return set(...a);
    };
    return { pos, num: root.querySelector<HTMLInputElement>('.section-num')!, set, undo: () => void Reflect.deleteProperty(own, 'setSectionPosition') };
  }
  /** 단면 칸에 글을 넣고 change — 브라우저가 정리한 value를 돌려준다 */
  const change = (num: HTMLInputElement, s: string): string => {
    toasts().replaceChildren();
    num.value = s;
    const browser = num.value;
    num.dispatchEvent(new Event('change', { bubbles: true }));
    return browser;
  };
  const sectionWarned = (): number => toastTexts().filter((t) => t.includes('단면 위치를 읽지 못했습니다')).length;

  /** 밀도 칸(속성 탭 — 다시 그리면 새 칸) */
  const densityField = (): HTMLInputElement => body().querySelector<HTMLInputElement>('input.dlg-input')!;
  /** 밀도 칸에 글을 넣고 change — type=number가 지운 글이면 브라우저처럼 badInput(그 칸만, 끝나면 거둠). [브라우저 value, 밀도, 경고 수, 그 뒤 칸 글] */
  async function putDensity(s: string): Promise<[string, number | null, number, string]> {
    const inp = densityField();
    toasts().replaceChildren();
    inp.value = s;
    const browser = inp.value;
    if (s && !browser) Object.defineProperty(inp, 'validity', { configurable: true, value: { badInput: true } });
    try {
      inp.dispatchEvent(new Event('change', { bubbles: true }));
    } finally {
      Reflect.deleteProperty(inp, 'validity');
    }
    await settle();
    return [browser, app.doc!.density, toastTexts().filter((t) => t.includes('밀도를 바꾸지 않았습니다')).length, densityField().value];
  }

  it('(가)(나)(라) 분해 거리 칸(실제 막대 — 방향 X, 고른 것 옮기기): 읽는 꼴은 그 거리로 걸고 칸에 점 소수로 보이며(보인 값을 다시 넣으면 같은 손질), 못 읽는 꼴은 경고·칸 오류 표시와 함께 거절하고 손질·글이 그대로 — 다시 칠 수 있다', async () => {
    const d = app.doc!;
    const key = d.scene.meshes.map((m) => productKeyOf(d.products, m.id)).find((k): k is string => !!k)!;
    app.selectKey(key);
    app.toggleExplode(true);
    await until('분해 조각을 아직 받지 않음', () => !!app.tweakTool && app.explodeOpen);
    app.setExplode(1);
    app.setExplodeAxis('x');
    await settle();
    const tool = app.tweakTool!;
    const log: [string, boolean][] = [];
    const typed = tool.typed.bind(tool);
    (tool as unknown as { typed: (s: string) => boolean }).typed = (s: string): boolean => {
      const r = typed(s);
      log.push([s, r]);
      return r;
    };
    const inp = root.querySelector<HTMLInputElement>('.explode-num')!;
    const moves = (): string => JSON.stringify(app.doc!.tweaks ? [...app.doc!.tweaks.moves('x')] : []);
    const enter = (s: string): void => {
      if (document.activeElement !== inp) inp.focus();
      toasts().replaceChildren();
      inp.value = s;
      inp.dispatchEvent(kev({ key: 'Enter', code: 'Enter' }));
    };
    try {
      expect(tool.enterDistance()).toBe(true);
      // 읽는 꼴: 점 소수·U+2212·앞 +·.5·5.·단위·앞뒤 빈칸·탭(글 칸은 줄바꿈을 지움)·U+FEFF — 걸면 칸은 그 거리(점 소수)
      const ok = ['25', `${MINUS}12.5`, '+5', '.5', '7.', '5 mm', '0.2in', ' \t8\n', `${BOM}9`];
      const shown: string[] = [];
      for (const s of ok) {
        enter(s);
        shown.push(inp.value);
      }
      expect([log.splice(0).map(([, r]) => r), shown, toastTexts(), moves() !== '[]']).toEqual([ok.map(() => true), ['25', '12.5', '5', '0.5', '7', '5', '5.08', '8', '9'], [], true]);
      // (라) 보인 값 + 뒤 빈칸(같은 글이면 칸이 걸지 않는다) → 같은 손질
      const same = moves();
      enter(`${inp.value} `);
      expect([log.splice(0).map(([, r]) => r), inp.value, moves() === same]).toEqual([[true], '9', true]);
      // 못 읽는 꼴(점 소수 언어 ko): 쉼표 둘(목록 — 축 하나에 두 수)·천 단위 빈칸·대시·전각 빼기·=·지수·Infinity·단위만·U+200B·전각 숫자
      const kept = moves();
      const bad = ['2,5', '1.234,5', `1${NBSP}234`, `${EN_DASH}5`, `${WIDE_MINUS}5`, '=5', '1e3', 'Infinity', 'mm', `${ZWSP}5`, wide('12.5')];
      const got = bad.map((s) => {
        enter(s);
        const said = toastTexts();
        return [said.length, said.every((t) => t.includes('거리를 읽지 못했습니다')), inp.getAttribute('aria-invalid'), inp.value === s, document.activeElement === inp];
      });
      // 아주 큰 수(자리로 쓴 1e15)는 끌기 한도로 거절(「너무 멀어」)
      enter('1000000000000000');
      const far = toastTexts();
      expect([got, far.length, far.every((t) => t.includes('너무 멀어 옮기지 않았습니다')), moves() === kept, log.splice(0).every(([, r]) => !r)]).toEqual([bad.map(() => [1, true, 'true', true, true]), 1, true, true, true]);
      // (나) Esc는 보인 값으로 되돌리고 오류 표시를 뗀다 — 다시 칠 수 있다
      inp.dispatchEvent(kev({ key: 'Escape', code: 'Escape' }));
      const back = [inp.value, document.activeElement === inp, inp.hasAttribute('aria-invalid')];
      enter('3');
      expect([back, log.splice(0), inp.value, inp.hasAttribute('aria-invalid'), moves() !== kept]).toEqual([['9', false, false], [['3', true]], '3', false, true]);
    } finally {
      Reflect.deleteProperty(tool, 'typed');
      if (document.activeElement === inp) inp.dispatchEvent(kev({ key: 'Escape', code: 'Escape' }));
      app.setExplodeAxis('free');
      app.toggleExplode(false);
      await settle();
    }
    blur();
  }, 20_000);

  it('(가)(나)(라) 단면 위치 칸(type=number): 브라우저가 지운 글(쉼표·U+2212·+·빈칸·단위·「5.」·1e400 …)은 이미 있는 「단면 위치를 읽지 못했습니다」와 함께 보이던 위치로 되돌리고 단면 그대로, 음수·지수·.5·0은 그 위치로, 보인 값을 다시 넣으면 같은 위치', async () => {
    const { pos, num, set, undo } = await openSection();
    try {
      const shown0 = num.value;
      num.focus();
      const bad = ['2,5', '1.234,5', '1,234.5', `${MINUS}5`, '+5', ' 5 ', '5 mm', '5.', '1e400', 'Infinity', `${ZWSP}5`, wide('12.5')];
      const got = bad.map((s) => [change(num, s), sectionWarned(), num.value === shown0]);
      const kept = pos.length;
      for (const s of ['-12.5', '1e1', '.5', '0']) change(num, s);
      const okPos = pos.slice(kept);
      // (라) 칸 밖에서 위치를 바꾸면 칸이 점 소수로 보이고, 그 글을 다시 넣으면 같은 위치
      num.blur();
      set(-7.25, { world: true });
      await settle();
      const seen = num.value;
      num.focus();
      pos.length = 0;
      change(num, seen);
      // 496차: -12.5는 예제 모형 x 범위 밖이라 걸지 않는다(범위 경고 — fields496). 칸 밖에서 옮긴 -7.25는 지금 위치라 다시 받는다
      expect([got, kept, okPos, seen, pos, app.viewer!.section?.position]).toEqual([bad.map(() => ['', 1, true]), 0, [10, 0.5, 0], '-7.25', [-7.25], -7.25]);
    } finally {
      undo();
      num.blur();
      app.setSectionAxis(null);
      await settle();
    }
  }, 20_000);

  it('고침 B(N18 — (나)): 인치 표시(mm 장면)에 1e308(MAX_VALUE 꼴)을 넣으면 장면 단위로 바꾸며 Infinity — 코어가 말없이 버려 경고 없이 걸지 않은 글이 남던 것을, 이미 있는 「단면 위치를 읽지 못했습니다」와 보이던 위치로', async () => {
    const unit = app.displaySettings.unit;
    app.setDisplay({ unit: 'in' });
    const { pos, num, undo } = await openSection();
    try {
      num.focus();
      // 496차: 예제 모형 x 범위 안 0.2 in(= 5.08 mm — 전에는 1 in = 25.4 mm였는데 범위 밖이라 이제 걸지 않음, fields496)
      change(num, '0.2');
      await settle();
      const inch = [...pos];
      pos.length = 0;
      change(num, '1e308');
      const r = [pos.length, sectionWarned(), num.value];
      expect(inch.length).toBe(1);
      expect(inch[0] as number).toBeCloseTo(5.08, 9);
      expect(r).toEqual([0, 1, '0.2']);
    } finally {
      undo();
      num.blur();
      app.setSectionAxis(null);
      app.setDisplay({ unit });
      await settle();
    }
  }, 20_000);

  it('(가)(나)(라) 밀도 칸(type=number, min 0.01): 0·음수·브라우저가 지운 글은 이미 있는 「밀도를 바꾸지 않았습니다」와 함께 칸을 되돌리고 밀도 그대로, 점 소수·지수는 그 밀도(g/cm³ → kg/m³), 보인 값을 다시 넣으면 같은 밀도, 빈 칸은 지우기(155차)', async () => {
    inner.panel.setTab('props');
    await settle();
    app.setDensity(null);
    await settle();
    try {
      const bad = ['0', '-1', '2,5', '1.234,5', `${MINUS}5`, '+5', ' 5 ', '5 mm', '1e400', 'Infinity', wide('12.5')];
      const got: [string, number | null, number, string][] = [];
      for (const s of bad) got.push(await putDensity(s));
      const ok1 = await putDensity('2.5');
      const ok2 = await putDensity(ok1[3]);
      const ok3 = await putDensity('1e1');
      const ok4 = await putDensity(ok3[3]);
      const clear = await putDensity('');
      expect([got, ok1, ok2, ok3, ok4, clear]).toEqual([
        bad.map((s) => [s === '0' || s === '-1' ? s : '', null, 1, '']),
        ['2.5', 2500, 0, '2.5'],
        ['2.5', 2500, 0, '2.5'],
        ['1e1', 10000, 0, '10'],
        ['10', 10000, 0, '10'],
        ['', null, 0, ''],
      ]);
    } finally {
      app.setDensity(null);
      inner.panel.setTab('tree');
      await settle();
    }
  }, 20_000);

  it('고침 C(N19 — (가)): 1e306 g/cm³(MAX_VALUE 꼴)는 kg/m³로 바꾸며 Infinity — 무한 밀도를 받아 질량·관성이 「—」·칸이 빈 채였던 것을, 이미 있는 「밀도를 바꾸지 않았습니다」와 앞 밀도로', async () => {
    inner.panel.setTab('props');
    await settle();
    app.setDensity(null);
    await settle();
    try {
      const first = await putDensity('2.5');
      const r = await putDensity('1e306');
      expect(first).toEqual(['2.5', 2500, 0, '2.5']);
      expect(r).toEqual(['1e306', 2500, 1, '2.5']);
    } finally {
      app.setDensity(null);
      inner.panel.setTab('tree');
      await settle();
    }
  }, 20_000);

  it('범위 막대 둘(분해 0~100·단면 0~1000 — R1): 값 바깥·글·NaN은 브라우저가 min~max(글이면 가운데)로 정리해 앱이 읽는 Number가 늘 유한하고 범위 안', () => {
    const sliders = [root.querySelector<HTMLInputElement>('.explode-slider'), root.querySelector<HTMLInputElement>('.section-slider')];
    expect(sliders.map((el) => !!el)).toEqual([true, true]);
    const got = sliders.map((el) => {
      const keep = el!.value;
      const out = ['abc', 'NaN', '1e400', '-5', '1e9', '', `${MINUS}5`].map((s) => {
        el!.value = s;
        return el!.value;
      });
      el!.value = keep;
      return out;
    });
    expect(got).toEqual([
      ['50', '50', '50', '0', '100', '50', '50'],
      ['500', '500', '500', '0', '1000', '500', '500'],
    ]);
  });

  it('처음부터 잡히지 않은 약속 거부·예외가 없다', () => {
    expect(uncaught).toEqual([]);
  });
});
