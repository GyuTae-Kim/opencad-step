/**
 * 443차: 개체 번호 차례가 그림을 바꾸는지 — 442차가 찾은 꼴(같은 구조가 번호 차례에 따라 다른 그림)을 넓게 본다.
 * 사상(MAPPED_ITEM) · 이은 표현(SHAPE_REPRESENTATION_RELATIONSHIP) · 변환(변환 연산자 · ITEM_DEFINED_TRANSFORMATION) 갈래 시험(378 · 407 · 438~442차)의
 * 작은 합성 입력을, DATA 줄 차례를 뒤집고 뒤집은 차례대로 #1부터 번호를 다시 매긴 판(참조도 같이 — 파일에 없는 번호는 그대로)과 원래 판으로 읽어
 * 그물 수 · 그물마다 놓인 자리(행렬 이동 값과 최소 모서리 — 소수 6자리 반올림해 정렬) · 「읽지 못해 뺀 부분」 수를 견준다.
 * 442차 남은 일 「미룬 표현끼리 겹친 꼴」은 PAIR_CASES(미룬 표현 둘이 서로 다른 사상 원천 무리에 든 꼴)로 넣는다.
 * 작은 합성 입력: 정육면체(한 변 1) 한두 개 — 로컬 2초 안.
 */
import type { Mesh3d } from 'opencad-viewer3d/types';
import { describe, expect, it } from 'vitest';
import { stepToScene } from '../../src/scene';
import { cube, StepText } from '../stepText';

type P = [number, number, number];
const O: P = [0, 0, 0];
/** 형상 표현 안 정육면체 모서리 자리(원점이 아님 — 제 좌표로 그렸는지 보인다) */
const AT: P = [1, 2, 3];
/** 둘째 미룬 표현의 정육면체 자리 */
const AT2: P = [4, 5, 6];
/** 사상 대상 배치 · 조립 자리 둘 */
const TARGETS: [P, P] = [
  [10, 0, 0],
  [0, 20, 0],
];
/** 다른 제품의 정육면체 자리 */
const OTHER: P = [-10, -10, -10];
/** 변환 연산자의 자리 */
const ORG: P = [5, 6, 7];
/** 파일에 없는 개체 번호(제품 정의 모양 · 그 정의 · 사상 대상 배치를 끊는다 — 번호를 다시 매겨도 그대로 둔다) */
const MISSING = 99999;
const MISSING_DEF = 99998;

const refs = (ids: number[]): string => ids.map((x) => `#${x}`).join(',');
const link = (w: StepText, x: number, y: number): number => w.add('SHAPE_REPRESENTATION_RELATIONSHIP', `'','',#${x},#${y}`);

/** 사상 항목 둘(TARGETS 자리 — 못 읽는 배치는 없는 번호)을 든 표현: 제품의 모양 정의 표현 · 제품 구조 없는 표현 */
function holder(w: StepText, ctx: number, kind: 'product' | 'bare', map: number, broken?: 'one' | 'all'): number {
  const items = TARGETS.map((to, i) => {
    const target = broken === 'all' || (broken === 'one' && i === 0) ? MISSING : w.ax2(to);
    return w.add('MAPPED_ITEM', `'m${i}',#${map},#${target}`);
  });
  return kind === 'product' ? w.product('m', items, ctx, 'SHAPE_REPRESENTATION').rep : w.add('SHAPE_REPRESENTATION', `'m',(${refs(items)}),#${ctx}`);
}

/** 제품 고리를 못 읽은 모양 정의 표현(398차): 제품 정의 모양이 없는 번호(nopds) · 그 정의가 없는 번호(nodef) */
function unlinkedRep(w: StepText, ctx: number, kind: 'nopds' | 'nodef', items: number[]): number {
  const rep = w.add('ADVANCED_BREP_SHAPE_REPRESENTATION', `'u',(${refs(items)}),#${ctx}`);
  const pds = kind === 'nopds' ? MISSING : w.add('PRODUCT_DEFINITION_SHAPE', `'','',#${MISSING_DEF}`);
  w.add('SHAPE_DEFINITION_REPRESENTATION', `#${pds},#${rep}`);
  return rep;
}

interface Srr {
  holder: 'product' | 'bare';
  /** SRR 인자 차례: 원천 표현이 먼저(ab) · 형상 표현이 먼저(ba) */
  order: 'ab' | 'ba';
  /** 원천과 형상 표현 사이에 빈 표현 하나를 둔 두 걸음 이음 */
  chain?: boolean;
  broken?: 'one' | 'all';
  /** 형상 표현이 다른 제품 정의 모양에 바로 이은 표현 */
  shapeOwned?: boolean;
  /** 원천 표현이 제품 정의 모양 표현 */
  sourceOwned?: boolean;
  /** 형상 표현이 원천을 다시 사상하는 고리 */
  loop?: boolean;
}

/** 441차 꼴: 사상 원천이 SRR로 형상 표현을 이음 */
function srr441(b: Srr): StepText {
  const w = new StepText();
  const ctx = w.context();
  const shapeItems = [cube(w, 1, AT).solid];
  const src = b.sourceOwned ? w.product('a', [], ctx, 'SHAPE_REPRESENTATION').rep : w.add('SHAPE_REPRESENTATION', `'a',(#${w.ax2(O)}),#${ctx}`);
  const map = w.add('REPRESENTATION_MAP', `#${w.ax2(O)},#${src}`);
  if (b.loop) shapeItems.push(w.add('MAPPED_ITEM', `'loop',#${map},#${w.ax2([0, 0, 100])}`));
  const shape = b.shapeOwned ? w.product('b', shapeItems, ctx).rep : w.add('ADVANCED_BREP_SHAPE_REPRESENTATION', `'b',(${refs(shapeItems)}),#${ctx}`);
  const pairs: [number, number][] = [];
  if (b.chain) {
    const mid = w.add('SHAPE_REPRESENTATION', `'mid',(#${w.ax2(O)}),#${ctx}`);
    pairs.push([src, mid], [mid, shape]);
  } else pairs.push([src, shape]);
  for (const [x, y] of pairs) {
    if (b.order === 'ab') link(w, x, y);
    else link(w, y, x);
  }
  holder(w, ctx, b.holder, map, b.broken);
  return w;
}

/** 441차 위험 셈 꼴: 서로 사상하는 두 표현(A가 B를, B가 A를 — 깨진 파일) · 드는 표현 없음 */
function cycle441(): StepText {
  const w = new StepText();
  const ctx = w.context();
  const a = cube(w, 1, AT).solid;
  const b = cube(w, 1, AT2).solid;
  const ta = w.ax2(TARGETS[1]);
  const tb = w.ax2(TARGETS[1]);
  const oa = w.ax2(O);
  const n = w.ax2(O);
  // 앞으로 붙을 번호(StepText는 1씩 늘림): 표현 둘(n+1 · n+2) → 사상 원천 둘(n+3 · n+4) → 사상 항목 둘(n+5 · n+6)
  w.add('SHAPE_REPRESENTATION', `'a',(#${a},#${n + 5}),#${ctx}`);
  w.add('SHAPE_REPRESENTATION', `'b',(#${b},#${n + 6}),#${ctx}`);
  w.add('REPRESENTATION_MAP', `#${oa},#${n + 1}`);
  w.add('REPRESENTATION_MAP', `#${n},#${n + 2}`);
  w.add('MAPPED_ITEM', `'ab',#${n + 4},#${ta}`);
  w.add('MAPPED_ITEM', `'ba',#${n + 3},#${tb}`);
  return w;
}

interface Unl {
  holder: 'product' | 'bare';
  shape: 'nopds' | 'nodef';
  /** 형상 표현이 사상 항목 든 표현보다 먼저 적힘 · 나중에 적힘 */
  first: 'shape' | 'holder';
  broken?: 'one' | 'all';
  other?: boolean;
}

/** 442차 꼴: 사상 원천에 SRR로 이은 표현이 제품 고리를 못 읽은 모양 정의 표현 */
function unlinked442(b: Unl): StepText {
  const w = new StepText();
  const ctx = w.context();
  if (b.other) w.product('o', [cube(w, 1, OTHER).solid], ctx);
  const solid = cube(w, 1, AT).solid;
  let shape = 0;
  if (b.first === 'shape') shape = unlinkedRep(w, ctx, b.shape, [solid]);
  const src = w.add('SHAPE_REPRESENTATION', `'a',(#${w.ax2(O)}),#${ctx}`);
  const map = w.add('REPRESENTATION_MAP', `#${w.ax2(O)},#${src}`);
  holder(w, ctx, b.holder, map, b.broken);
  if (b.first === 'holder') shape = unlinkedRep(w, ctx, b.shape, [solid]);
  link(w, src, shape);
  return w;
}

/** 90° 돌림(x축 → y축) · 자리 ORG · 배율 1 변환 연산자(438차 꼴) */
const turn = (w: StepText): number =>
  w.add('CARTESIAN_TRANSFORMATION_OPERATOR_3D', `'','','',#${w.dir([0, 1, 0])},#${w.dir([-1, 0, 0])},#${w.pt(ORG)},1.,#${w.dir([0, 0, 1])}`);
/** 원점 · 배율 2 변환 연산자(407차 꼴) */
const scaled = (w: StepText): number =>
  w.add('CARTESIAN_TRANSFORMATION_OPERATOR_3D', `'','','',#${w.dir([1, 0, 0])},#${w.dir([0, 1, 0])},#${w.pt(O)},2.,#${w.dir([0, 0, 1])}`);

/** 438차 꼴: 사상 대상(target) · 사상 원천(origin — 그림은 연산자의 역)이 변환 연산자 */
function ctoMapped(at: 'target' | 'origin'): StepText {
  const w = new StepText();
  const ctx = w.context();
  const rep = w.add('SHAPE_REPRESENTATION', `'a',(#${cube(w, 1, AT).solid}),#${ctx}`);
  const map = w.add('REPRESENTATION_MAP', `#${at === 'origin' ? turn(w) : w.ax2(O)},#${rep}`);
  const mi = w.add('MAPPED_ITEM', `'a',#${map},#${at === 'target' ? turn(w) : w.ax2(O)}`);
  w.product('m', [mi], ctx, 'SHAPE_REPRESENTATION');
  return w;
}

/** 438 · 407차 꼴: 부품 a를 표현 관계에 바로 쓴 변환 연산자(direct) · ITEM_DEFINED_TRANSFORMATION 자식 쪽 배율 연산자(item)로, 부품 b를 배치로 */
function asm(kind: 'direct' | 'item'): StepText {
  const w = new StepText();
  const ctx = w.context();
  const root = w.product('asm', [w.ax2(O)], ctx, 'SHAPE_REPRESENTATION');
  const a = w.product('a', [cube(w, 1, AT).solid], ctx);
  const nauo = w.add('NEXT_ASSEMBLY_USAGE_OCCURRENCE', `'a','a','',#${root.pd},#${a.pd},$`);
  const op = kind === 'direct' ? turn(w) : w.add('ITEM_DEFINED_TRANSFORMATION', `'','',#${scaled(w)},#${w.ax2(TARGETS[0])}`);
  const rel = w.raw(`(REPRESENTATION_RELATIONSHIP('','',#${a.rep},#${root.rep}) REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION(#${op}) SHAPE_REPRESENTATION_RELATIONSHIP())`);
  w.add('CONTEXT_DEPENDENT_SHAPE_REPRESENTATION', `#${rel},#${w.add('PRODUCT_DEFINITION_SHAPE', `'','',#${nauo}`)}`);
  const b = w.product('b', [cube(w, 1, AT).solid], ctx);
  w.place(root, b, w.ax2(TARGETS[1]), 'b');
  return w;
}

/** 378차 꼴: 같은 부품을 두 자리에 */
function twoPlaces(): StepText {
  const w = new StepText();
  const ctx = w.context();
  const root = w.product('asm', [], ctx, 'SHAPE_REPRESENTATION');
  const a = w.product('a', [cube(w, 1, AT).solid], ctx);
  TARGETS.forEach((to, i) => w.place(root, a, w.ax2(to), `a${i}`));
  return w;
}

interface Pair {
  /** S1을 사상하는 표현: 구조 없는 표현 H(holder) · U2(deferred — 미룬 표현끼리 겹침) · U2가 사상하는 가운데 일반 원천 S0(middle) */
  inner: 'holder' | 'deferred' | 'middle';
  /** 못 읽는 사상 배치: 없음 · H의 S2 사상(outer) · S1 사상(inner) */
  broken: 'none' | 'outer' | 'inner';
}

/**
 * 442차 남은 일 — 미룬 표현 둘이 서로 다른 사상 원천 무리에 든 꼴: 원천 S1 —SRR— U1(정육면체 AT) · 원천 S2 —SRR— U2(정육면체 AT2),
 * U1 · U2는 제품 고리를 못 읽은 모양 정의 표현. 구조 없는 표현 H가 S2를 TARGETS[1]에 사상하고, S1은 TARGETS[0]에 H · U2 · S0이 사상한다.
 * U1이 U2보다 먼저 적힌다(뒤집은 판은 거꾸로).
 */
function pair(b: Pair): StepText {
  const w = new StepText();
  const ctx = w.context();
  const target = (to: P, broken: boolean): number => (broken ? MISSING : w.ax2(to));
  const s1 = w.add('SHAPE_REPRESENTATION', `'s1',(#${w.ax2(O)}),#${ctx}`);
  const map1 = w.add('REPRESENTATION_MAP', `#${w.ax2(O)},#${s1}`);
  link(w, s1, unlinkedRep(w, ctx, 'nopds', [cube(w, 1, AT).solid]));
  const inner = w.add('MAPPED_ITEM', `'n',#${map1},#${target(TARGETS[0], b.broken === 'inner')}`);
  let u2Items = [inner];
  if (b.inner === 'middle') {
    const s0 = w.add('SHAPE_REPRESENTATION', `'s0',(${refs([inner, w.ax2(O)])}),#${ctx}`);
    const map0 = w.add('REPRESENTATION_MAP', `#${w.ax2(O)},#${s0}`);
    u2Items = [w.add('MAPPED_ITEM', `'k',#${map0},#${w.ax2(O)}`)];
  }
  const s2 = w.add('SHAPE_REPRESENTATION', `'s2',(#${w.ax2(O)}),#${ctx}`);
  const map2 = w.add('REPRESENTATION_MAP', `#${w.ax2(O)},#${s2}`);
  link(w, s2, unlinkedRep(w, ctx, 'nopds', [cube(w, 1, AT2).solid, ...(b.inner === 'holder' ? [] : u2Items)]));
  const outer = w.add('MAPPED_ITEM', `'m',#${map2},#${target(TARGETS[1], b.broken === 'outer')}`);
  w.add('SHAPE_REPRESENTATION', `'h',(${refs(b.inner === 'holder' ? [outer, inner] : [outer])}),#${ctx}`);
  return w;
}

interface Case {
  what: string;
  build: () => StepText;
  /** 원래 판의 그물 수(합성 입력이 그리는지 — 둘 다 비어 같은 판을 막는다) */
  meshes: number;
}

const CASES: Case[] = [
  { what: '441 — 제품 표현이 사상 · 원천이 SRR(ab)로 형상 표현을 이음', build: () => srr441({ holder: 'product', order: 'ab' }), meshes: 2 },
  { what: '441 — 구조 없는 표현이 사상 · 두 걸음 이음(ba)', build: () => srr441({ holder: 'bare', order: 'ba', chain: true }), meshes: 2 },
  { what: '441 — 사상 배치 하나를 못 읽음', build: () => srr441({ holder: 'product', order: 'ab', broken: 'one' }), meshes: 1 },
  { what: '441 — 구조 없는 표현 · 사상 배치를 모두 못 읽음', build: () => srr441({ holder: 'bare', order: 'ab', broken: 'all' }), meshes: 0 },
  { what: '441 — 형상 표현이 다른 제품의 모양 정의 표현', build: () => srr441({ holder: 'product', order: 'ab', shapeOwned: true }), meshes: 1 },
  { what: '441 — 원천이 제품 정의 모양 표현', build: () => srr441({ holder: 'product', order: 'ab', sourceOwned: true }), meshes: 3 },
  { what: '441 — 형상 표현이 원천을 다시 사상하는 고리', build: () => srr441({ holder: 'product', order: 'ab', loop: true }), meshes: 2 },
  { what: '441 — 서로 사상하는 두 표현(드는 표현 없음)', build: cycle441, meshes: 0 },
  { what: '442 — 구조 없는 표현 · 제품 정의 모양이 끊긴 형상 표현이 먼저', build: () => unlinked442({ holder: 'bare', shape: 'nopds', first: 'shape' }), meshes: 2 },
  { what: '442 — 구조 없는 표현 · 정의가 끊긴 형상 표현이 나중', build: () => unlinked442({ holder: 'bare', shape: 'nodef', first: 'holder' }), meshes: 2 },
  { what: '442 — 구조 없는 표현 · 사상 배치 하나를 못 읽음', build: () => unlinked442({ holder: 'bare', shape: 'nopds', first: 'shape', broken: 'one' }), meshes: 1 },
  { what: '442 — 구조 없는 표현 · 사상 배치를 모두 못 읽음(제 좌표에 한 번)', build: () => unlinked442({ holder: 'bare', shape: 'nopds', first: 'holder', broken: 'all' }), meshes: 1 },
  { what: '442 — 다른 제품의 형상이 있음', build: () => unlinked442({ holder: 'product', shape: 'nopds', first: 'shape', other: true }), meshes: 3 },
  { what: '438 — 사상 대상이 변환 연산자', build: () => ctoMapped('target'), meshes: 1 },
  { what: '438 — 사상 원천이 변환 연산자(역)', build: () => ctoMapped('origin'), meshes: 1 },
  { what: '438 — 조립 자리에 바로 쓴 변환 연산자', build: () => asm('direct'), meshes: 2 },
  { what: '407 — 조립 자리 ITEM_DEFINED_TRANSFORMATION 자식 쪽 배율 연산자', build: () => asm('item'), meshes: 2 },
  { what: '378 — 같은 부품을 두 자리에', build: twoPlaces, meshes: 2 },
];

const PAIR_CASES: Case[] = [
  { what: '미룬 표현 둘 · H가 둘 다 사상', build: () => pair({ inner: 'holder', broken: 'none' }), meshes: 2 },
  { what: '미룬 표현 둘 · H가 둘 다 사상 · S2 사상 배치를 못 읽음', build: () => pair({ inner: 'holder', broken: 'outer' }), meshes: 2 },
  { what: '미룬 표현 둘 · H가 둘 다 사상 · S1 사상 배치를 못 읽음', build: () => pair({ inner: 'holder', broken: 'inner' }), meshes: 2 },
  { what: '미룬 표현끼리 겹침(U2가 S1을 사상)', build: () => pair({ inner: 'deferred', broken: 'none' }), meshes: 2 },
  { what: '미룬 표현끼리 겹침 · H의 사상 배치를 못 읽음', build: () => pair({ inner: 'deferred', broken: 'outer' }), meshes: 2 },
  { what: '미룬 표현끼리 겹침 · U2 안 사상 배치를 못 읽음', build: () => pair({ inner: 'deferred', broken: 'inner' }), meshes: 2 },
  { what: '가운데 원천을 거친 겹침(U2가 S0을, S0이 S1을 사상)', build: () => pair({ inner: 'middle', broken: 'none' }), meshes: 2 },
  { what: '가운데 원천을 거친 겹침 · H의 사상 배치를 못 읽음', build: () => pair({ inner: 'middle', broken: 'outer' }), meshes: 2 },
  { what: '가운데 원천을 거친 겹침 · S0 안 사상 배치를 못 읽음', build: () => pair({ inner: 'middle', broken: 'inner' }), meshes: 2 },
];

const ALL_CASES = [...CASES, ...PAIR_CASES];

/** DATA 줄 차례를 뒤집고 뒤집은 차례대로 #1부터 번호를 다시 매긴다(참조도 같이 — 파일에 없는 번호는 그대로) */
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

/** 그물 하나의 놓인 자리: 행렬 이동 값 · 최소 모서리(세계 자리) */
function placeOf(m: Mesh3d): string {
  const o = m.origin ?? [0, 0, 0];
  const M = m.matrix;
  const lo: P = [Infinity, Infinity, Infinity];
  for (let i = 0; i < m.positions.length / 3; i++) {
    const x = m.positions[i * 3]! + o[0]!;
    const y = m.positions[i * 3 + 1]! + o[1]!;
    const z = m.positions[i * 3 + 2]! + o[2]!;
    const p: P = M ? [M[0]! * x + M[4]! * y + M[8]! * z + M[12]!, M[1]! * x + M[5]! * y + M[9]! * z + M[13]!, M[2]! * x + M[6]! * y + M[10]! * z + M[14]!] : [x, y, z];
    for (let k = 0; k < 3; k++) lo[k] = Math.min(lo[k]!, p[k]!);
  }
  const move = M ? [M[12]!, M[13]!, M[14]!] : [0, 0, 0];
  return `이동 ${move.map(round).join(' ')} · 최소 ${lo.map(round).join(' ')}`;
}

/** 그물 수 · 놓인 자리(정렬) · 「읽지 못해 뺀 부분」 수 */
function picture(text: string): { meshes: number; places: string[]; parts: number } {
  const s = stepToScene(new TextEncoder().encode(text), { faceTable: false, props: false });
  const part = (s.warnings ?? []).map((w) => /^읽지 못해 뺀 부분 (\d+)곳/.exec(w)?.[1]).find((n) => n !== undefined);
  return { meshes: s.meshes.length, places: s.meshes.map(placeOf).sort(), parts: Number(part ?? 0) };
}

describe('개체 번호 차례를 뒤집어도 같은 그림 — 사상 · 이은 표현 · 변환 갈래 입력(443차)', () => {
  it.each(ALL_CASES)('$what', (c) => {
    const text = c.build().toString();
    expect(picture(reversed(text))).toEqual(picture(text));
  });
});

describe('합성 입력과 번호 다시 매기기 도우미(443차)', () => {
  it.each(ALL_CASES)('$what — 원래 판 그물 $meshes · 두 번 뒤집으면 원래 글', (c) => {
    const text = c.build().toString();
    expect(picture(text).meshes).toBe(c.meshes);
    expect(reversed(text)).not.toBe(text);
    expect(reversed(reversed(text))).toBe(text);
  });
});
