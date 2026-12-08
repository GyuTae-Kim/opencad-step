/**
 * 444차: 개체 번호 차례가 색 · 레이어 · PMI · 선 형상 결과를 바꾸는지 — 443차 뒤집음 비교(사상 · 이은 표현 · 변환 갈래)를 다른 갈래로 넓힌다.
 * 색(STYLED_ITEM) · 레이어(PRESENTATION_LAYER_ASSIGNMENT) · PMI(주석 · 치수 · 공차 · 데이텀) · 선 형상(GEOMETRIC_CURVE_SET · 와이어프레임 · 구조 밖 선과 점)
 * 갈래의 작은 합성 입력(tests/features.test.ts 꼴)을, DATA 줄 차례를 뒤집고 뒤집은 차례대로 #1부터 번호를 다시 매긴 판(443차 도우미 — 참조도 같이)과
 * 원래 판으로 읽어 그 갈래의 결과를 견준다: 그물 · 선 · 점마다 놓인 자리와 색 값, 레이어(이름 · 설명 · 보임 · 든 그물과 선), PMI 주석(이름 · 종류 · 평면 · 모형 · 선),
 * 의미 PMI(종류 · 이름 · 값), 경고(개체 번호는 지움) — 모두 정렬한 목록.
 * 작은 합성 입력: 정육면체(한 변 1) 몇 개와 짧은 선 — 로컬 2초 안.
 */
import { describe, expect, it } from 'vitest';
import { stepToScene, type StepMeta } from '../../src/scene';
import { cube, r, StepText, type P3 } from '../stepText';

const O: P3 = [0, 0, 0];
/** 정육면체 모서리 자리 둘 */
const AT: P3 = [1, 2, 3];
const AT2: P3 = [4, 5, 6];
/** 사상 대상 배치 · 조립 자리 둘 */
const TARGETS: [P3, P3] = [
  [10, 0, 0],
  [0, 20, 0],
];

const polyline = (w: StepText, pts: P3[]): number => w.add('POLYLINE', `'',(${pts.map((p) => `#${w.pt(p)}`).join(',')})`);

/** 선 색(CURVE_STYLE) */
function curveStyle(w: StepText, item: number, rgb: P3): number {
  const c = w.add('COLOUR_RGB', `'',${rgb.map(r).join(',')}`);
  const font = w.add('DRAUGHTING_PRE_DEFINED_CURVE_FONT', `'continuous'`);
  const cs = w.add('CURVE_STYLE', `'',#${font},POSITIVE_LENGTH_MEASURE(0.1),#${c}`);
  return w.add('STYLED_ITEM', `'',(#${w.add('PRESENTATION_STYLE_ASSIGNMENT', `(#${cs})`)}),#${item}`);
}

/** 사상 항목 둘(TARGETS 자리)이 같은 정육면체 원천을 놓는 조립 표현 — 사상 항목 번호 둘을 돌려준다 */
function mappedPair(w: StepText, ctx: number): [number, number] {
  const src = w.add('ADVANCED_BREP_SHAPE_REPRESENTATION', `'src',(#${cube(w, 1, AT).solid},#${w.ax2(O)}),#${ctx}`);
  const map = w.add('REPRESENTATION_MAP', `#${w.ax2(O)},#${src}`);
  const [m1, m2] = TARGETS.map((to, i) => w.add('MAPPED_ITEM', `'m${i}',#${map},#${w.ax2(to)}`)) as [number, number];
  w.product('asm', [m1, m2], ctx, 'SHAPE_REPRESENTATION');
  return [m1, m2];
}

/** 색: 입체 색과 면 하나의 다른 색 */
function colorFace(): StepText {
  const w = new StepText();
  const ctx = w.context();
  const c = cube(w, 1, AT);
  w.color(c.solid, [1, 0, 0]);
  w.color(c.faces[0]!, [0, 0, 1]);
  w.product('p', [c.solid], ctx);
  return w;
}

/** 색: 입체 둘 — 하나는 반투명 색, 하나는 색 없음(기본 색) */
function colorTwo(): StepText {
  const w = new StepText();
  const ctx = w.context();
  const a = cube(w, 1, AT).solid;
  const b = cube(w, 1, AT2).solid;
  w.color(a, [0, 1, 0], 0.5);
  w.product('p', [a, b], ctx);
  return w;
}

/** 색: 사상 항목 하나에 단 색 */
function colorMapped(): StepText {
  const w = new StepText();
  const [, m2] = mappedPair(w, w.context());
  w.color(m2, [1, 1, 0]);
  return w;
}

/** 색: 같은 입체에 색 둘(빨강 · 초록) */
function colorTwice(): StepText {
  const w = new StepText();
  const ctx = w.context();
  const a = cube(w, 1, AT).solid;
  w.color(a, [1, 0, 0]);
  w.color(a, [0, 1, 0]);
  w.product('p', [a], ctx);
  return w;
}

/** 레이어(features 꼴): 직접 · 껍질 · 양식 항목 배정, 같은 이름 둘(설명은 한쪽만), INVISIBILITY 레이어 */
function layerMix(): StepText {
  const w = new StepText();
  const ctx = w.context();
  const a = cube(w, 1, AT).solid;
  const b = cube(w, 1, AT2).solid;
  const c = cube(w, 1, TARGETS[0]).solid;
  const sb = w.color(b, [1, 0, 0]);
  w.product('part', [a, b, c], ctx);
  w.add('PRESENTATION_LAYER_ASSIGNMENT', `'Body','solids',(#${a})`);
  const hidden = w.add('PRESENTATION_LAYER_ASSIGNMENT', `'Hidden','',(#${sb})`);
  w.add('PRESENTATION_LAYER_ASSIGNMENT', `'Body','',(#${c - 1})`); // c의 CLOSED_SHELL
  w.add('INVISIBILITY', `(#${hidden})`);
  return w;
}

/** 레이어: 사상 항목 하나에 단 레이어 */
function layerMapped(): StepText {
  const w = new StepText();
  const [, m2] = mappedPair(w, w.context());
  w.add('PRESENTATION_LAYER_ASSIGNMENT', `'L2','',(#${m2})`);
  return w;
}

/** 레이어: 같은 입체가 레이어 둘에 듦 */
function layerTwice(): StepText {
  const w = new StepText();
  const ctx = w.context();
  const a = cube(w, 1, AT).solid;
  const b = cube(w, 1, AT2).solid;
  w.product('part', [a, b], ctx);
  w.add('PRESENTATION_LAYER_ASSIGNMENT', `'L1','',(#${a},#${b})`);
  w.add('PRESENTATION_LAYER_ASSIGNMENT', `'L2','',(#${a})`);
  return w;
}

/** 선 형상(features 꼴): 꺾은선 · 원 · 잘린 원 · B-스플라인 · 점 · 끝없는 직선을 든 GEOMETRIC_CURVE_SET */
function wireModel(extra?: (w: StepText, items: number[], set: number) => void): StepText {
  const w = new StepText();
  const ctx = w.context();
  const pl = polyline(w, [O, [10, 0, 0], [10, 10, 0]]);
  const circle = w.circle([0, 0, 5], 4);
  const quarter = w.add('TRIMMED_CURVE', `'',#${w.circle([0, 0, 20], 2)},(PARAMETER_VALUE(0.)),(PARAMETER_VALUE(${r(Math.PI / 2)})),.T.,.PARAMETER.`);
  const ctrl = ([[0, 0, 30], [5, 5, 30], [10, 0, 30]] as P3[]).map((p) => `#${w.pt(p)}`).join(',');
  const bs = w.add('B_SPLINE_CURVE_WITH_KNOTS', `'',2,(${ctrl}),.UNSPECIFIED.,.F.,.F.,(3,3),(0.,1.),.UNSPECIFIED.`);
  const pt = w.pt([7, 7, 7]);
  const line = w.line(O, [0, 0, 1]);
  const set = w.add('GEOMETRIC_CURVE_SET', `'set',(#${pl},#${circle},#${quarter},#${bs},#${pt},#${line})`);
  const items = [set];
  extra?.(w, items, set);
  w.product('wire', items, ctx, 'GEOMETRICALLY_BOUNDED_WIREFRAME_SHAPE_REPRESENTATION');
  return w;
}

/** 선 형상: 선 색 둘(빨강 · INVISIBILITY 초록) */
const wireStyled = (): StepText =>
  wireModel((w, items) => {
    const red = polyline(w, [
      [0, 0, 50],
      [1, 0, 50],
    ]);
    curveStyle(w, red, [1, 0, 0]);
    const gone = polyline(w, [
      [0, 0, 60],
      [1, 0, 60],
    ]);
    w.add('INVISIBILITY', `(#${curveStyle(w, gone, [0, 1, 0])})`);
    items.push(red, gone);
  });

/** 선 형상(449차 — 444·446·448차가 생략한 셈): 같은 꺾은선에 선 색 둘(빨강 먼저 · 초록 나중) */
const curveTwice = (): StepText =>
  wireModel((w, items) => {
    const twice = polyline(w, [
      [0, 0, 70],
      [1, 0, 70],
    ]);
    curveStyle(w, twice, [1, 0, 0]);
    curveStyle(w, twice, [0, 1, 0]);
    items.push(twice);
  });

/** 레이어 · 선 형상: 곡선 묶음에 단 레이어 */
const layerCurve = (): StepText => wireModel((w, _items, set) => w.add('PRESENTATION_LAYER_ASSIGNMENT', `'Wire','curves',(#${set})`));

/** 선 형상: 모서리 와이어프레임 · 껍질 와이어프레임 부품을 조립 자리 둘에 */
function frame(): StepText {
  const w = new StepText();
  const ctx = w.context();
  const v0 = w.vertex(O);
  const v1 = w.vertex([10, 0, 0]);
  const e1 = w.edge(v0, v1, w.line(O, [10, 0, 0]));
  const arc = w.edge(v1, w.vertex([5, 0, 0]), w.circle([7.5, 0, 0], 2.5), true);
  const ebwm = w.add('EDGE_BASED_WIREFRAME_MODEL', `'',(#${w.add('CONNECTED_EDGE_SET', `'',(#${e1},#${arc})`)})`);
  const loop = w.add('POLY_LOOP', `'',(${([[0, 5, 0], [1, 5, 0], [1, 6, 0]] as P3[]).map((p) => `#${w.pt(p)}`).join(',')})`);
  const sbwm = w.add('SHELL_BASED_WIREFRAME_MODEL', `'',(#${w.add('WIRE_SHELL', `'',(#${loop})`)})`);
  const part = w.product('frame', [ebwm, sbwm], ctx, 'EDGE_BASED_WIREFRAME_SHAPE_REPRESENTATION');
  const [p1, p2] = TARGETS.map((to) => w.ax2(to)) as [number, number];
  const root = w.product('asm', [p1, p2], ctx, 'SHAPE_REPRESENTATION');
  w.place(root, part, p1, 'f1');
  w.place(root, part, p2, 'f2');
  return w;
}

/** 선 형상: B-rep과 같은 표현에 든 독립 원 */
function mixCurve(): StepText {
  const w = new StepText();
  const ctx = w.context();
  w.product('mix', [cube(w, 1, AT).solid, w.circle([5, 5, 30], 3)], ctx, 'SHAPE_REPRESENTATION');
  return w;
}

/** PMI(features 꼴): 주석 평면 안 곡선 주석(빨강) · 삼각형 주석, 치수 ± 공차 · 평면도 · 데이텀 둘을 건 위치 공차 */
function pmiModel(hideSecond: boolean): StepText {
  const w = new StepText();
  const ctx = w.context();
  const part = w.product('part', [cube(w, 1, AT).solid], ctx);
  const at = w.ax2(TARGETS[0]);
  w.place(w.product('asm', [at], ctx, 'SHAPE_REPRESENTATION'), part, at, 'p1');
  const pl = polyline(w, [
    [0, -2, 0],
    [10, -2, 0],
  ]);
  const red = w.add('COLOUR_RGB', `'',1.,0.,0.`);
  const font = w.add('DRAUGHTING_PRE_DEFINED_CURVE_FONT', `'continuous'`);
  const psa = w.add('PRESENTATION_STYLE_ASSIGNMENT', `(#${w.add('CURVE_STYLE', `'',#${font},POSITIVE_LENGTH_MEASURE(0.1),#${red}`)})`);
  const occ1 = w.add('ANNOTATION_CURVE_OCCURRENCE', `'linear dim',(#${psa}),#${pl}`);
  const coords = w.add('COORDINATES_LIST', `'',4,((0.,0.,12.),(2.,0.,12.),(2.,1.,12.),(0.,1.,12.))`);
  const tcs = w.add('TESSELLATED_CURVE_SET', `'',#${coords},((1,2,3))`);
  const tri = w.add('COMPLEX_TRIANGULATED_SURFACE_SET', `'',#${coords},4,(),(),(),((1,2,4,3))`);
  const tgs = w.add('TESSELLATED_GEOMETRIC_SET', `'',(#${tcs},#${tri})`);
  const occ2 = w.raw(`(ANNOTATION_OCCURRENCE() GEOMETRIC_REPRESENTATION_ITEM() REPRESENTATION_ITEM('note') STYLED_ITEM((#${psa}),#${tgs}) TESSELLATED_ANNOTATION_OCCURRENCE())`);
  const plane = w.add('ANNOTATION_PLANE', `'front plane',(#${psa}),#${w.plane(O)},(#${occ1})`);
  const dm = w.add('DRAUGHTING_MODEL', `'pmi model',(#${plane},#${occ2}),#${ctx}`);
  w.add('SHAPE_REPRESENTATION_RELATIONSHIP', `'','',#${dm},#${part.rep}`);
  if (hideSecond) w.add('INVISIBILITY', `(#${occ2})`);
  const mm = w.raw(`(LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.,.METRE.))`);
  const len = (v: number): number => w.add('LENGTH_MEASURE_WITH_UNIT', `LENGTH_MEASURE(${r(v)}),#${mm}`);
  const pds = w.add('PRODUCT_DEFINITION_SHAPE', `'','',#${part.pd}`);
  const sa = w.add('SHAPE_ASPECT', `'hole','',#${pds},.T.`);
  const ds = w.add('DIMENSIONAL_SIZE', `#${sa},'diameter'`);
  const nominal = w.raw(`(LENGTH_MEASURE_WITH_UNIT() MEASURE_REPRESENTATION_ITEM() MEASURE_WITH_UNIT(LENGTH_MEASURE(25.),#${mm}) REPRESENTATION_ITEM('nominal value'))`);
  w.add('DIMENSIONAL_CHARACTERISTIC_REPRESENTATION', `#${ds},#${w.add('SHAPE_DIMENSION_REPRESENTATION', `'',(#${nominal}),#${ctx}`)}`);
  w.add('PLUS_MINUS_TOLERANCE', `#${w.add('TOLERANCE_VALUE', `#${len(-0.05)},#${len(0.1)}`)},#${ds}`);
  w.add('FLATNESS_TOLERANCE', `'flat','',#${len(0.05)},#${sa}`);
  const compartments = ['A', 'B'].map((n) => w.add('DATUM_REFERENCE_COMPARTMENT', `'','',#${pds},.F.,#${w.add('DATUM', `'${n}','',#${pds},.F.,'${n}'`)},$`));
  const dsys = w.add('DATUM_SYSTEM', `'','',#${pds},.F.,(${compartments.map((x) => `#${x}`).join(',')})`);
  w.raw(`(GEOMETRIC_TOLERANCE('pos','',#${len(0.1)},#${sa}) GEOMETRIC_TOLERANCE_WITH_DATUM_REFERENCE((#${dsys})) POSITION_TOLERANCE())`);
  return w;
}

type Branch = 'meshes' | 'lines' | 'points' | 'layers' | 'pmi' | 'semantic';

interface Case {
  what: string;
  build: () => StepText;
  /** 원래 판에서 비지 않아야 하는 갈래 결과(합성 입력이 그 갈래를 거치는지 — 둘 다 비어 같은 판을 막는다) */
  branch: Branch;
  /** 그 갈래 결과 가운데 하나에 든 글(있을 때만) */
  sign?: string;
}

/** 차례와 상관없이 같은 결과여야 하는 입력(가드) — 갈래마다 하나 이상 */
const SAME: Case[] = [
  { what: '색 — 입체 색과 면 하나의 다른 색', build: colorFace, branch: 'meshes', sign: '1 0 0 1' },
  { what: '색 — 반투명 입체 · 색 없는 입체', build: colorTwo, branch: 'meshes', sign: '0 1 0 0.5' },
  { what: '색 — 사상 항목 하나에 단 색', build: colorMapped, branch: 'meshes', sign: '1 1 0 1' },
  { what: '레이어 — 직접 · 껍질 · 양식 항목 · 같은 이름 둘 · 숨긴 레이어', build: layerMix, branch: 'layers', sign: 'Hidden' },
  { what: '레이어 — 사상 항목 하나에 단 레이어', build: layerMapped, branch: 'layers', sign: 'L2' },
  { what: '레이어 — 곡선 묶음에 단 레이어', build: layerCurve, branch: 'layers', sign: 'Wire' },
  { what: '선 형상 — 곡선 묶음(꺾은선 · 원 · 잘린 원 · B-스플라인 · 점 · 끝없는 직선)', build: () => wireModel(), branch: 'points' },
  { what: '선 형상 — 선 색 둘(숨긴 선 하나)', build: wireStyled, branch: 'lines', sign: '1 0 0 1' },
  { what: '선 형상 — 와이어프레임 부품을 조립 자리 둘에', build: frame, branch: 'lines' },
  { what: '선 형상 — B-rep과 같은 표현의 독립 원', build: mixCurve, branch: 'lines' },
  { what: 'PMI — 주석 둘 · 치수 · 공차 · 데이텀', build: () => pmiModel(false), branch: 'pmi', sign: 'linear dim' },
  { what: 'PMI — 숨긴 주석 하나', build: () => pmiModel(true), branch: 'semantic', sign: 'diameter' },
];

/** 레이어: 같은 이름 배정 둘의 설명이 서로 다름 */
function layerDescriptions(): StepText {
  const w = new StepText();
  const ctx = w.context();
  const a = cube(w, 1, AT).solid;
  const b = cube(w, 1, AT2).solid;
  w.product('part', [a, b], ctx);
  w.add('PRESENTATION_LAYER_ASSIGNMENT', `'L1','first',(#${a})`);
  w.add('PRESENTATION_LAYER_ASSIGNMENT', `'L1','second',(#${b})`);
  return w;
}

type Result = Record<Branch | 'warnings', string[]>;

interface OrderCase {
  what: string;
  build: () => StepText;
  /** 견줄 갈래 결과 조각 */
  pick: (r: Result) => string[];
  /** 원래 판 · 뒤집은 판의 조각(지금 길) */
  original: string[];
  flipped: string[];
}

/**
 * 결정 거리(444차 — 덮어쓰기 차례가 규격에 없음): 차례에 따라 결과가 갈리는 꼴의 지금 길을 적어 둔다. 고치지 않았다.
 * 같은 항목에 평범한 STYLED_ITEM 둘 — 나중에 적힌 것이 이김(styles.ts apply · 규격의 덮어쓰기 길은 OVER_RIDING_STYLED_ITEM).
 * 449차 셈(444·446·448차가 생략): 같은 선 항목에 선 색(CURVE_STYLE) 둘도 나중에 적힌 색이 이김 — 면 색과 같은 꼴(고치지 않음, 같은 결정 거리).
 * 같은 개체가 레이어 둘에 듦 — 먼저 적힌 배정이 이김(layers.ts layerOf · 그물 하나에 레이어 하나), 같은 이름 배정 둘의 설명 — 먼저 적힌 비지 않은 설명.
 * 어느 쪽을 고를지(또는 그물을 레이어 여럿에 넣고 숨김을 어떻게 보일지) 정하면 이 표를 함께 고친다.
 */
const ORDER_DEPENDENT: OrderCase[] = [
  {
    what: '색 — 같은 입체에 색 둘(빨강 먼저 · 초록 나중): 나중에 적힌 색',
    build: colorTwice,
    pick: (r) => r.meshes.map((m) => / 색 ([\d. ]+?) ·/.exec(m)?.[1] ?? ''),
    original: ['0 1 0 1'],
    flipped: ['1 0 0 1'],
  },
  {
    what: '레이어 — 같은 입체가 레이어 둘(L1 먼저 · L2 나중): 먼저 적힌 레이어',
    build: layerTwice,
    pick: (r) => r.layers.map((l) => `${l.split(' · ')[0]} 그물 ${(l.match(/이동 /g) ?? []).length}`),
    original: ['L1 그물 2'],
    flipped: ['L1 그물 1', 'L2 그물 1'],
  },
  {
    what: '레이어 — 같은 이름 배정 둘의 설명(first 먼저 · second 나중): 먼저 적힌 설명',
    build: layerDescriptions,
    pick: (r) => r.layers.map((l) => l.split(' · ').slice(0, 2).join(' · ')),
    original: ['L1 · first'],
    flipped: ['L1 · second'],
  },
  {
    what: '선 색 — 같은 꺾은선에 선 색 둘(빨강 먼저 · 초록 나중): 나중에 적힌 색(449차 셈)',
    build: curveTwice,
    pick: (r) => r.lines.filter((l) => l.includes('최소 0 0 70')).map((l) => / 색 ([\d. ]+?) ·/.exec(l)?.[1] ?? ''),
    original: ['0 1 0 1'],
    flipped: ['1 0 0 1'],
  },
];

/** DATA 줄 차례를 뒤집고 뒤집은 차례대로 #1부터 번호를 다시 매긴다(443차 도우미 — 참조도 같이, 파일에 없는 번호는 그대로) */
function reversed(text: string): string {
  const lines = text.split('\n');
  const start = lines.indexOf('DATA;') + 1;
  const end = lines.indexOf('ENDSEC;', start);
  const data = lines.slice(start, end).reverse();
  const ids = new Map<string, string>();
  data.forEach((line, i) => ids.set(/^#(\d+)=/.exec(line)![1]!, String(i + 1)));
  const renumbered = data.map((line) => line.replace(/#(\d+)/g, (_m, d: string) => `#${ids.get(d) ?? d}`));
  return [...lines.slice(0, start), ...renumbered, ...lines.slice(end)].join('\n');
}

const round = (v: number): number => Math.round(v * 1e6) / 1e6 || 0;
const rgba = (c: ArrayLike<number> | undefined): string => (c ? Array.from(c, round).join(' ') : '없음');

interface Placed {
  positions: ArrayLike<number>;
  origin?: ArrayLike<number>;
  matrix?: ArrayLike<number>;
  color?: ArrayLike<number>;
  colors?: Float32Array;
}

/** 놓인 자리: 행렬 이동 값 · 세계 자리 상자(최소 · 최대) · 점 수 */
function placeOf(g: Placed): string {
  const o = g.origin ?? [0, 0, 0];
  const M = g.matrix;
  const lo: P3 = [Infinity, Infinity, Infinity];
  const hi: P3 = [-Infinity, -Infinity, -Infinity];
  const n = g.positions.length / 3;
  for (let i = 0; i < n; i++) {
    const x = g.positions[i * 3]! + o[0]!;
    const y = g.positions[i * 3 + 1]! + o[1]!;
    const z = g.positions[i * 3 + 2]! + o[2]!;
    const p: P3 = M ? [M[0]! * x + M[4]! * y + M[8]! * z + M[12]!, M[1]! * x + M[5]! * y + M[9]! * z + M[13]!, M[2]! * x + M[6]! * y + M[10]! * z + M[14]!] : [x, y, z];
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k]!, p[k]!);
      hi[k] = Math.max(hi[k]!, p[k]!);
    }
  }
  const move = M ? [M[12]!, M[13]!, M[14]!] : [0, 0, 0];
  return `이동 ${move.map(round).join(' ')} · 최소 ${lo.map(round).join(' ')} · 최대 ${hi.map(round).join(' ')} · 점 ${n}`;
}

/** 정점 색(rgba 넷씩)의 서로 다른 값(정렬) */
function vertexColors(c: Float32Array | undefined): string {
  if (!c) return '없음';
  const set = new Set<string>();
  for (let i = 0; i < c.length; i += 4) set.add(rgba(c.subarray(i, i + 4)));
  return [...set].sort().join(' | ');
}

const shapeOf = (g: Placed): string => `${placeOf(g)} · 색 ${rgba(g.color)} · 정점 색 ${vertexColors(g.colors)}`;

/** 그 갈래 결과(모두 정렬한 목록) */
function result(text: string): Record<Branch | 'warnings', string[]> {
  const s = stepToScene(new TextEncoder().encode(text), { faceTable: false, props: false });
  const meta = s.meta as unknown as StepMeta;
  const points = s.points ?? [];
  const byId = new Map<string, string>([...s.meshes, ...s.lines, ...points].map((g) => [g.id, shapeOf(g)]));
  const of = (ids: string[]): string => ids.map((id) => byId.get(id) ?? '없는 id').sort().join(' / ');
  return {
    meshes: s.meshes.map(shapeOf).sort(),
    lines: s.lines.map(shapeOf).sort(),
    points: points.map(shapeOf).sort(),
    layers: (meta.layers ?? []).map((l) => `${l.name} · ${l.description} · ${l.visible ? '보임' : '숨김'} · 그물 [${of(l.meshIds)}] · 선 [${of(l.lineIds)}]`).sort(),
    pmi: (meta.pmi?.presentations ?? []).map((p) => `${p.name} · ${p.type} · ${p.plane ?? ''} · ${p.model ?? ''} · ${of([p.id])}`).sort(),
    semantic: (meta.pmi?.semantic ?? []).map((x) => `${x.kind} · ${x.type} · ${x.name} · ${x.value}`).sort(),
    warnings: (s.warnings ?? []).map((x) => x.replace(/#\d+/g, '#n')).sort(),
  };
}

describe('개체 번호 차례를 뒤집어도 같은 결과 — 색 · 레이어 · PMI · 선 형상 갈래 입력(444차)', () => {
  it.each(SAME)('$what', (c) => {
    const text = c.build().toString();
    expect(result(reversed(text))).toEqual(result(text));
  });
});

describe('차례에 따라 갈리는 꼴의 지금 길 — 결정 거리(444차)', () => {
  it.each(ORDER_DEPENDENT)('$what', (c) => {
    const text = c.build().toString();
    expect(c.pick(result(text))).toEqual(c.original);
    expect(c.pick(result(reversed(text)))).toEqual(c.flipped);
    expect(reversed(reversed(text))).toBe(text);
  });
});

describe('합성 입력과 번호 다시 매기기 도우미(444차)', () => {
  it.each(SAME)('$what — 원래 판 $branch 결과가 있음 · 두 번 뒤집으면 원래 글', (c) => {
    const text = c.build().toString();
    const got = result(text)[c.branch];
    expect(got.length).toBeGreaterThan(0);
    if (c.sign) expect(got.some((x) => x.includes(c.sign!))).toBe(true);
    expect(reversed(text)).not.toBe(text);
    expect(reversed(reversed(text))).toBe(text);
  });
});
