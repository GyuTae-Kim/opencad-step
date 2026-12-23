// @vitest-environment jsdom
/**
 * 347차 (A) 방어 보안 감사(NC 336차와 같은 주제 — 재발 막기): 사용자가 연 STEP 파일의 글(제품·부품·레이어 이름·설명·사용자 속성·미리 정한 색 이름·열거 값·파일 이름)이
 * ① HTML 자리에서 태그로, ② href·src·style에서 주소·식으로, ③ 이름 열쇠 표(`{}`)에서 물려받은 값(`constructor` → Object 함수·`__proto__` → Object.prototype)으로,
 * ④ new RegExp·eval·new Function으로 풀리지 않는지. ①②는 262차 filetext262가 이미 자리 표(SITES·SHAPES·속성 식)와 실제 앱으로 고정했다 — 이 파일은 ③④와 프로토타입 열쇠 이름.
 * - 고친 것(347차): styles.ts PREDEFINED(DRAUGHTING_PRE_DEFINED_COLOUR·PRE_DEFINED_COLOUR 이름을 소문자로 바꿔 찾는 표)가 `{}`라 이름이 'constructor'·'Constructor'·'__proto__'면
 *   Object 함수·Object.prototype을 색으로 돌려줬다 → 메시·선 색이 [undefined ×3, 1] → 코어가 「잘못된 색」으로 고쳐 그리고 앱이 연 뒤 경고 줄을 더했다
 *   (같은 꼴의 모르는 이름 'purple'은 기본 색·경고 없음). NC 336차 꼴 `Object.assign(Object.create(null), { … })`로.
 * - 안전 판정 근거 고정: 열거 값(단위 접두사·SI 이름 — props·units·pmi 표)과 개체 이름(PMI 종류 표)은 part21이 `toUpperCase()`로만 만든다(Object.prototype 열쇠에는
 *   대문자만인 이름이 없다), ZIP 방식 표는 수, 글꼴 표는 글자 하나 — 정적 표(TABLES)에 열쇠 출처와 함께; 새 글 열쇠 표가 생기면 실패(살펴 표에 더한다).
 * - 실제 앱(StepApp — jsdom, main.ts 차례, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로 — filetext262 꼴): 위 파일을 열어 탭 넷(모델 트리·속성·레이어·정보)과
 *   나무 거르기에서 이름이 글로만 보이고(태그 요소·on* 속성·javascript: 주소 0, 물려받은 값을 글로 바꾼 「[native code]」·「[object Object]」 0), 경고에 「잘못된 색」이 없다.
 * 위험 글은 이 시험 파일 안 글로만(실제 브라우저·망 0). ci-guard 5번(앞 조각 미리 받기)·13번(마감 안 조건 기다림)·19번(파일 끝 시계 — 공용 설정).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { productKeyOf } from '../../src/app/doc';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { errorText, type ParseOptions } from '../../src/app/protocol';
import { stepToScene } from '../../src/index';
import { cube, StepText, stepString } from '../stepText';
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
/** 시험 앞 Object.prototype 열쇠(끝에 같아야 — 새 열쇠 0) */
const PROTO_BEFORE = Object.getOwnPropertyNames(Object.prototype).sort().join(',');

// ───────────────────────── 위험 글(이 파일 안 글로만) ─────────────────────────

const XSS_IMG = '<img src=x onerror=alert(1)>';
const BOLD = '<b>굵게</b>';
const JS_URL = 'javascript:alert(1)';
const REDOS = '(a+)+$';
const FILE_NAME = `__proto__ ${XSS_IMG} constructor.stp`;

/** 조립 아래 부품: 이름(파일 글)과 그 몸체의 미리 정한 색 이름(파일 글 — red·RED만 아는 이름) */
const PARTS: [name: string, colour: string][] = [
  ['constructor', 'constructor'],
  ['toString', 'Constructor'],
  ['hasOwnProperty', '__proto__'],
  ['valueOf', 'toString'],
  [XSS_IMG, 'valueOf'],
  [JS_URL, 'purple'],
  [REDOS, 'red'],
  [BOLD, 'RED'],
];

/** 미리 정한 색 이름으로 면 색(StepText.color의 COLOUR_RGB 대신 DRAUGHTING_PRE_DEFINED_COLOUR) */
function namedColour(w: StepText, item: number, name: string): void {
  const c = w.add('DRAUGHTING_PRE_DEFINED_COLOUR', `'${stepString(name)}'`);
  const fc = w.add('FILL_AREA_STYLE_COLOUR', `'',#${c}`);
  const fs = w.add('FILL_AREA_STYLE', `'',(#${fc})`);
  const sfa = w.add('SURFACE_STYLE_FILL_AREA', `#${fs}`);
  const sss = w.add('SURFACE_SIDE_STYLE', `'',(#${sfa})`);
  const ssu = w.add('SURFACE_STYLE_USAGE', `.BOTH.,#${sss}`);
  const psa = w.add('PRESENTATION_STYLE_ASSIGNMENT', `(#${ssu})`);
  w.add('STYLED_ITEM', `'color',(#${psa}),#${item}`);
}
/** 미리 정한 색 이름으로 선 색(CURVE_STYLE) */
function namedCurve(w: StepText, item: number, name: string): void {
  const c = w.add('DRAUGHTING_PRE_DEFINED_COLOUR', `'${stepString(name)}'`);
  const font = w.add('DRAUGHTING_PRE_DEFINED_CURVE_FONT', `'continuous'`);
  const cs = w.add('CURVE_STYLE', `'',#${font},POSITIVE_LENGTH_MEASURE(0.1),#${c}`);
  const psa = w.add('PRESENTATION_STYLE_ASSIGNMENT', `(#${cs})`);
  w.add('STYLED_ITEM', `'',(#${psa}),#${item}`);
}

/** 위험 이름 파일: 뿌리 제품 '__proto__'(설명 BOLD·사용자 속성 constructor = JS_URL) 아래 PARTS 부품(몸체마다 미리 정한 색), 레이어 둘('__proto__'·'toString') */
function hostileStep(): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const at = PARTS.map((_, i) => w.ax2([i * 20, 0, 0]));
  const root = w.product('__proto__', at, ctx, 'SHAPE_REPRESENTATION', stepString(BOLD));
  const solids = PARTS.map(([name, colour], i) => {
    const s = cube(w, 10, [0, 0, 0], stepString(name)).solid;
    namedColour(w, s, colour);
    w.place(root, w.product(stepString(name), [s], ctx), at[i]!, `n${i + 1}`);
    return s;
  });
  w.textProperty(root.pd, 'constructor', '__proto__', stepString(JS_URL), ctx);
  w.add('PRESENTATION_LAYER_ASSIGNMENT', `'__proto__','constructor',(#${solids[0]},#${solids[1]})`);
  w.add('PRESENTATION_LAYER_ASSIGNMENT', `'toString','${stepString(XSS_IMG)}',(#${solids[2]})`);
  return w.bytes();
}
/** 선 둘: 미리 정한 색 'constructor'(모르는 이름 — 색 없음이어야)·'red' */
function curveStep(): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const line = (z: number): number => w.add('POLYLINE', `'',(#${w.pt([0, 0, z])},#${w.pt([10, 0, z])})`);
  const a = line(0);
  const b = line(10);
  namedCurve(w, a, 'constructor');
  namedCurve(w, b, 'red');
  w.product('wire', [a, b], ctx, 'GEOMETRICALLY_BOUNDED_WIREFRAME_SHAPE_REPRESENTATION');
  return w.bytes();
}
/** 길이 단위 접두사만 다른 정육면체(열거 값 .<prefix>.) */
function unitStep(prefix: string): Uint8Array {
  const w = new StepText();
  const len = w.raw(`(LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.${prefix}.,.METRE.))`);
  const rad = w.raw('(NAMED_UNIT(*) PLANE_ANGLE_UNIT() SI_UNIT($,.RADIAN.))');
  const ctx = w.raw(`(GEOMETRIC_REPRESENTATION_CONTEXT(3) GLOBAL_UNIT_ASSIGNED_CONTEXT((#${len},#${rad})) REPRESENTATION_CONTEXT('',''))`);
  w.product('u', [cube(w, 1).solid], ctx);
  return w.bytes();
}
/** 장면 안 값 가운데 함수·Object.prototype(물려받은 값이 새어 든 꼴)의 자리 */
function leaked(v: unknown, at = 'scene', seen = new Set<object>()): string[] {
  if (typeof v === 'function') return [at];
  if (!v || typeof v !== 'object' || seen.has(v) || ArrayBuffer.isView(v)) return [];
  seen.add(v);
  if (v === Object.prototype) return [at];
  return Object.keys(v).flatMap((k) => leaked((v as Record<string, unknown>)[k], `${at}.${k}`, seen));
}

// ───────────────────────── 정적 ─────────────────────────

/** src 맨 위 글 열쇠 표(`Record<string, …>` 상수) */
const TABLE_RE = /^(?:export )?(?:const|let) (\w+): (?:Readonly<)?Record<string,/gm;
/** 「파일 표 이름」 → 열쇠 출처(347차 판정 — README 개발 347차 (A) 표) */
const TABLES: Record<string, string> = {
  'src/app/display.ts DE_KEYS': '우리 칩 글 — 정규식(Ctrl|Shift|Enter)이 고른 낱말로만 찾음(496차 chipText)',
  'src/app/edges.ts EDGE_LABELS': '우리 이름 — 해석기 모서리 종류 표 번호 → 종류 이름',
  'src/app/explodetweak.ts TYPED_UNITS': '사용자가 친 단위 — TYPED_NUM 정규식이 표의 단위만 받음',
  'src/app/faces.ts FACE_LABELS': '우리 이름 — 해석기 면 종류 표 번호 → 종류 이름',
  'src/app/format.ts STAGES': '우리 글 — 워커 단계 이름',
  'src/app/glb.ts METERS': '장면 단위 — units.ts sceneUnitOf가 만든 mm · inch · m(모르면 빈 글)',
  'src/app/holesheet.ts WORDS': '우리 낱말 — holetable.ts가 적은 구멍 설명의 한국어 낱말 → 도면의 영어',
  'src/app/i18n.ts loaders': '화면 언어 — 사이트 키트가 고른 지원 언어',
  'src/app/pdf.ts MORE': '파일 이름의 글자 하나 — 빈 원형(Object.create(null)), 글자 하나라 프로토타입 열쇠 길이도 아님(565차)',
  'src/app/pmiview.ts PMI_TYPE': '파일 개체 이름 — part21이 대문자로만 만듦',
  'src/app/pmiview.ts SEMANTIC_TYPE': '파일 개체 이름 — part21이 대문자로만 만듦',
  'src/app/recent.ts collators': '화면 언어 — 이름 차례 견주개(345차)',
  'src/app/sample.ts GLYPHS': '우리 글 — 예제 모형 글자',
  'src/app/snap.ts ARROW_AXES': '글쇠 이름 — hasOwnProperty로 찾음',
  'src/pmi.ts MODIFIER_SYM': '파일 열거 값 — 대문자로 바꿔 찾음(550차)',
  'src/pmi.ts PREFIX_SYM': '파일 열거 값 — part21이 대문자로만 만듦',
  'src/props.ts PREFIX': '파일 열거 값 — part21이 대문자로만 만듦',
  'src/props.ts PSYM': '파일 열거 값 — part21이 대문자로만 만듦',
  'src/props.ts SYM': '파일 열거 값 — part21이 대문자로만 만듦',
  'src/strokefont.ts DEF': '파일 글의 글자 하나(코드 포인트 — 프로토타입 열쇠 길이가 아님)',
  'src/styles.ts PREDEFINED': '파일 글을 소문자로 — 347차 빈 원형(Object.create(null))',
  'src/units.ts PREFIX': '파일 열거 값 — part21이 대문자로만 만듦',
};

describe('347차 정적: 이름 열쇠 표·열거 값·정규식·eval 자리', () => {
  it('글 열쇠 표(맨 위 Record<string, …> 상수)는 표(TABLES)와 같고 까닭이 있다 — 파일 글을 소문자로 찾는 styles.ts PREDEFINED는 빈 원형(Object.create(null))', () => {
    const found = SRC.flatMap(([f, t]) => [...t.matchAll(TABLE_RE)].map((m) => `${f} ${m[1]}`)).sort();
    expect(found).toEqual(Object.keys(TABLES).sort());
    expect(Object.values(TABLES).filter((why) => why.length < 6)).toEqual([]);
    expect(/const PREDEFINED: Record<string, \[number, number, number\]> = Object\.assign\(Object\.create\(null\), \{/.test(read('src/styles.ts'))).toBe(true);
  });

  it('열거 값은 한 곳에서 toUpperCase로만 만든다(대문자 열쇠 표가 안전한 근거) — Object.prototype 열쇠에는 대문자만인 이름이 없다', () => {
    // 533차: 열거 값은 값마다 객체 하나를 함께 쓴다 — 만드는 자리는 그대로 한 곳이고, 그 이름은 바로 위 줄에서 대문자로 바꾼 글(name)
    const src = read('src/part21.ts');
    const enums = [...src.matchAll(/new StepEnum\(([^;\n]*)\)/g)].map((m) => m[1]);
    expect(enums).toEqual(['name']);
    expect(src).toContain('const name = latin1(b, s, j).toUpperCase();\n      let v = this.enums.get(name);\n      if (!v) {\n        v = new StepEnum(name);');
    expect(Object.getOwnPropertyNames(Object.prototype).filter((k) => k === k.toUpperCase())).toEqual([]);
  });

  it('파일 글로 만드는 정규식·코드 0: new RegExp·new Function·글 인자 setTimeout·setInterval 0, eval( 줄은 nurbs.ts NURBS 기저 메서드 정의 둘뿐(코드 실행 아님)', () => {
    const hits = (re: RegExp): string[] => SRC.flatMap(([f, t]) => t.split('\n').flatMap((l) => (re.test(l) ? [`${f} ${l.trim()}`] : [])));
    expect(hits(/\bnew RegExp\(|\bnew Function\(|\bset(?:Timeout|Interval)\(\s*['"`]/)).toEqual([]);
    expect(hits(/(?<![\w.$])eval\(/).map((x) => x.replace(/\(.*$/, ''))).toEqual(['src/nurbs.ts eval', 'src/nurbs.ts eval']);
  });
});

// ───────────────────────── 해석기 ─────────────────────────

describe('347차 (나) 해석기: 위험 이름·프로토타입 열쇠 글', () => {
  it('몸체의 미리 정한 색 이름이 constructor·Constructor·__proto__·toString·hasOwnProperty·valueOf여도 모르는 이름(purple)과 같은 기본 색 — red·RED만 빨강', () => {
    const s = stepToScene(hostileStep(), { name: 'h.stp' });
    const colourOf = (n: string): string => {
      const m = s.meshes.find((x) => x.name === n);
      return m ? JSON.stringify([...m.color]) : '없음';
    };
    const base = colourOf(JS_URL);
    expect(JSON.parse(base).every(Number.isFinite)).toBe(true);
    expect(PARTS.map(([n, c]) => [c, colourOf(n)])).toEqual(PARTS.map(([, c]) => [c, /^red$/i.test(c) ? '[1,0,0,1]' : base]));
  });

  it('선 색(CURVE_STYLE)의 미리 정한 색 이름 constructor는 색 없음 — red는 빨강', () => {
    const s = stepToScene(curveStep(), { name: 'w.stp' });
    expect(s.lines.map((l) => (l.color ? JSON.stringify([...l.color]) : '없음')).sort()).toEqual(['[1,0,0,1]', '없음']);
  });

  it('제품·부품·레이어 이름이 프로토타입 열쇠·태그·주소 꼴이어도 그 글 그대로, 장면에 함수·Object.prototype 값 0, Object.prototype에 새 열쇠 0', () => {
    const s = stepToScene(hostileStep(), { name: FILE_NAME });
    const meta = s.meta as { products: { name: string; children: { name: string }[] }[]; layers?: { name: string; description: string }[] };
    expect(meta.products.map((p) => p.name)).toEqual(['__proto__']);
    expect(meta.products[0]!.children.map((c) => c.name)).toEqual(PARTS.map(([n]) => n));
    expect((meta.layers ?? []).map((l) => [l.name, l.description])).toEqual([
      ['__proto__', 'constructor'],
      ['toString', XSS_IMG],
    ]);
    expect(leaked(s)).toEqual([]);
    expect([Object.getOwnPropertyNames(Object.prototype).sort().join(','), ({} as Record<string, unknown>).polluted]).toEqual([PROTO_BEFORE, undefined]);
  });

  it('열거 값(길이 단위 접두사)이 소문자 프로토타입 열쇠 꼴이어도 대문자로만 만들어 표에 걸리지 않는다 — 모르는 접두사(배율 1, 미터)', () => {
    expect(['MILLI', '__proto__', 'constructor', 'toString'].map((p) => stepToScene(unitStep(p)).units)).toEqual(['mm', 'm', 'm', 'm']);
  });
});

// ───────────────────────── 실제 앱 ─────────────────────────

/** 앱이 쓰는 꼴만 가진 파일(jsdom File에는 arrayBuffer가 없다 — 262차와 같음) */
function fileOf(name: string, bytes: Uint8Array): File {
  return {
    name,
    size: bytes.length,
    type: '',
    lastModified: 0,
    arrayBuffer: async () => bytes.slice().buffer,
    slice: (s?: number, e?: number) => ({ arrayBuffer: async () => bytes.slice(s, e).buffer }),
  } as unknown as File;
}

/** 해석 워커 대신(화면 쪽 — 262차 꼴: 같은 해석 함수) */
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

type G = Record<string, unknown>;
const g = globalThis as unknown as G;
/** 앱 안쪽(시험에서만 읽는다) */
interface Inner {
  panel: { setTab(t: string): void };
}

/** 남이 만든 글이 HTML·속성으로 풀렸다면 생길 것: 앱 밖 그림·스크립트·틀 요소, 파일 글의 b 요소, on* 속성, javascript:·data: 주소 */
function planted(): string[] {
  const out: string[] = [];
  for (const el of document.querySelectorAll('*')) {
    const tag = el.tagName.toLowerCase();
    if (/^(?:script|iframe|object|embed)$/.test(tag) || (tag === 'img' && !el.classList.contains('brand-icon')) || (tag === 'b' && el.textContent === '굵게')) out.push(tag);
    for (const a of el.attributes) {
      if (/^on/i.test(a.name)) out.push(`${tag}@${a.name}`);
      else if (/^(?:href|src|action|formaction|xlink:href)$/i.test(a.name) && /^\s*(?:javascript|data|vbscript):/i.test(a.value)) out.push(`${tag}@${a.name}`);
    }
  }
  return out;
}
/** 물려받은 값(함수·객체)을 글로 바꾼 꼴 — 글 마디·속성·문서 제목 */
const LEAK = /\[native code\]|function Object\(|\[object Object\]|function (?:toString|valueOf|hasOwnProperty)\(/;
function leakedText(): string[] {
  const out: string[] = [];
  if (LEAK.test(document.title)) out.push('document.title');
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = tw.nextNode(); n; n = tw.nextNode()) if (LEAK.test(n.nodeValue ?? '')) out.push(`글 ${n.parentElement?.className ?? '?'}`);
  for (const el of document.body.querySelectorAll('*')) for (const a of el.attributes) if (LEAK.test(a.value)) out.push(`${el.tagName.toLowerCase()}@${a.name}`);
  return out;
}

describe('347차 실제 앱: 위험 이름 파일이 탭·거르기에서 글로만 보이고 색 경고가 없다', () => {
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
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(262차와 같은 목록)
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
    Reflect.deleteProperty(g, '__xss');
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
    Reflect.deleteProperty(g, '__xss');
  });

  const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  /** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, 262차와 같음) */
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
  /** 조건이 설 때까지(마감 3 s — ci-guard 13번) */
  async function until(what: string, cond: () => boolean): Promise<void> {
    const end = Date.now() + 3_000;
    while (!cond()) {
      if (Date.now() > end) throw new Error(`기다림 끝: ${what}`);
      await new Promise((r) => setTimeout(r, 10));
    }
  }
  const body = (): HTMLElement => root.querySelector<HTMLElement>('#panel-body')!;

  it('파일 이름·제품·부품·레이어·속성이 위험 글인 파일을 열면 탭 넷에서 태그 요소·on* 속성·javascript: 주소 0, 물려받은 값의 글 0 — 이름은 글로 보인다', async () => {
    expect(await app.openFile(fileOf(FILE_NAME, hostileStep()), false)).toBe(true);
    await settle();
    const d = app.doc!;
    expect(d.name).toBe(FILE_NAME);
    const found: string[] = [];
    const texts = new Map<string, string>();
    const look = (tab: string): void => {
      found.push(...planted().map((x) => `${tab}: ${x}`), ...leakedText().map((x) => `${tab}: ${x}`));
      texts.set(tab, body().textContent ?? '');
    };
    inner.panel.setTab('tree');
    await settle();
    look('tree');
    const key = d.scene.meshes.map((m) => productKeyOf(d.products, m.id)).find((k): k is string => !!k)!;
    app.selectKey(key);
    inner.panel.setTab('props');
    await settle();
    look('props');
    inner.panel.setTab('layers');
    await settle();
    body().querySelector<HTMLButtonElement>('.link-btn')!.click();
    await settle();
    look('layers');
    inner.panel.setTab('info');
    await settle();
    look('info');
    expect(found).toEqual([]);
    // 이름은 글로: 나무에 뿌리·부품 이름 모두, 레이어 탭에 레이어 이름 둘, 문서 제목에 파일 이름
    expect(['__proto__', ...PARTS.map(([n]) => n)].filter((n) => !texts.get('tree')!.includes(n))).toEqual([]);
    expect(['__proto__', 'toString'].filter((n) => !texts.get('layers')!.includes(n))).toEqual([]);
    expect([document.title.includes(XSS_IMG), '__xss' in g]).toEqual([true, false]);
  });

  it('색 이름이 constructor·Constructor·__proto__인 몸체도 연 뒤 경고에 「잘못된 색」이 없고 메시 색은 모두 수 넷', () => {
    const d = app.doc!;
    expect((d.scene.warnings ?? []).filter((w) => w.includes('잘못된 색'))).toEqual([]);
    expect(d.scene.meshes.filter((m) => !(m.color.length === 4 && [...m.color].every(Number.isFinite))).map((m) => m.name)).toEqual([]);
  });

  it('나무 거르기 칸에 정규식 꼴 (a+)+$·프로토타입 열쇠 constructor를 쳐도 글 그대로 찾는다(맞는 줄 하나 — 그 이름 줄)', async () => {
    inner.panel.setTab('tree');
    await settle();
    const got: [string, boolean, number][] = [];
    for (const q of [REDOS, 'constructor']) {
      const f = root.querySelector<HTMLInputElement>('.tree-filter')!;
      f.value = q;
      f.dispatchEvent(new Event('input', { bubbles: true }));
      await until(`거르기 ${q}`, () => app.doc!.treeFilter === q && !!root.querySelector('.filter-info'));
      await settle();
      const rows = [...root.querySelectorAll('.tree-row.match')].map((r) => r.textContent ?? '');
      got.push([q, rows.every((t) => t.includes(q)), rows.length]);
    }
    expect(got).toEqual([
      [REDOS, true, 1],
      ['constructor', true, 1],
    ]);
  });

  it('처음부터 잡히지 않은 약속 거부·예외가 없고 Object.prototype에 새 열쇠·__xss가 서지 않았다', () => {
    expect([uncaught, Object.getOwnPropertyNames(Object.prototype).sort().join(','), ({} as G).polluted, '__xss' in g]).toEqual([[], PROTO_BEFORE, undefined, false]);
  });
});
