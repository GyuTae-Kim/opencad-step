/**
 * 438차: 변환 연산자(CARTESIAN_TRANSFORMATION_OPERATOR_3D)의 y축을 ISO 10303-42 base_axis·second_proj_axis대로 정한다.
 * 규격 base_axis(dim 3): z = normalise(axis3)(생략이면 (0,0,1)), x = first_proj_axis(z, axis1),
 * y = second_proj_axis(z, x, axis2) — axis2에서 z·x 성분을 뺀 투영(생략이면 (0,1,0)). dim 3 갈래에는 손 방향 맞춤이 없어
 * axis2가 z × x와 반대 쪽이면 틀이 왼손(행렬식 −1 — 거울, 대칭 복사한 부품)이다.
 * 전: scene.ts `placement`가 y를 늘 z × x로 셈해 왼손 연산자를 오른손 틀로 바꿔 그렸다 — 대칭 부품이 거울이 아니라 돌린 자리에.
 * 후: axis2가 있고 그 투영이 0 길이가 아니면 그 방향이 y. 거울 행렬은 이미 받는 길(코어 법선 행렬, 앱 내보내기 감기 뒤집기)로 — 코어가 면 버리기를 끈다고 적었던 것은
 * 틀려 544차에 장면이 거울 그물을 양면으로 준다.
 * axis3 생략(z = axis1 × axis2)·axis2 생략(y = z × x)은 438차에 결정 거리로 두었다가 488차에 규격 기본값((0,0,1)·(0,1,0)의 투영)대로
 * 고침(tests/app/ctobase488.test.ts) — 규격이 값을 정하지 않는 꼴(투영 0 길이)만 옛 길.
 * 함수 단위·작은 합성 입력(정육면체 하나) — 로컬 2초 안.
 */
import type { Mesh3d, Scene3d } from 'opencad-viewer3d/types';
import { describe, expect, it } from 'vitest';
import { stepToScene } from '../../src/scene';
import { cube, StepText } from '../stepText';

type P = [number, number, number];
type U = [P, P, P];
const X: P = [1, 0, 0];
const Y: P = [0, 1, 0];
const Z: P = [0, 0, 1];
const NX: P = [-1, 0, 0];
const NY: P = [0, -1, 0];
const NZ: P = [0, 0, -1];
/** 연산자 local_origin과 정육면체(한 변 1) 모서리 자리 */
const ORG: P = [10, 0, 0];
const AT: P = [1, 2, 3];

/** 판: 연산자 축 셋(null = `$` 생략)과 기대 틀 u = [x, y, z] */
interface Case {
  what: string;
  a1: P | null;
  a2: P | null;
  a3: P | null;
  u: U;
}

/** 옛 동작과 규격이 같은 판(대조) */
const SAME: Case[] = [
  { what: '오른손 X·Y·Z', a1: X, a2: Y, a3: Z, u: [X, Y, Z] },
  { what: '오른손 돌림 Y·−X·Z', a1: Y, a2: NX, a3: Z, u: [Y, NX, Z] },
  { what: '오른손 axis2 비스듬 X·(1,1,0)·Z(투영 — Y)', a1: X, a2: [1, 1, 0], a3: Z, u: [X, Y, Z] },
  { what: 'axis3 생략 X·Y·$', a1: X, a2: Y, a3: null, u: [X, Y, Z] },
];

/** 옛 동작이 규격과 달랐던 왼손 판(438차에 고침 — 전에는 y = z × x로 돌린 꼴) */
const FIXED: Case[] = [
  { what: '왼손 X·−Y·Z(y 거울)', a1: X, a2: NY, a3: Z, u: [X, NY, Z] },
  { what: '왼손 −X·Y·Z(x 거울)', a1: NX, a2: Y, a3: Z, u: [NX, Y, Z] },
  { what: '왼손 Y·X·Z(x·y 맞바꿈)', a1: Y, a2: X, a3: Z, u: [Y, X, Z] },
  { what: '왼손 axis2 비스듬 X·(1,−1,0)·Z(투영 — −Y)', a1: X, a2: [1, -1, 0], a3: Z, u: [X, NY, Z] },
  // 488차: 438차가 결정 거리로 둔 생략 축 둘을 규격 base_axis 기본값대로 고침(전에는 z = axis1 × axis2 = −Z로 [X, −Y, −Z],
  // y = z × x = −Y로 [−X, −Y, Z] — 돌린 꼴). 더 많은 판은 tests/app/ctobase488.test.ts
  { what: 'axis3 생략 X·−Y·$ — 규격 z = (0,0,1)이라 거울', a1: X, a2: NY, a3: null, u: [X, NY, Z] },
  { what: 'axis2 생략 −X·$·Z — 규격 y = (0,1,0)의 투영이라 거울', a1: NX, a2: null, a3: Z, u: [NX, Y, Z] },
];

/** 규격이 값을 정하지 않는 꼴(투영이 0 길이 — 규격 밖 파일)은 옛 길 그대로(488차까지 같음) */
const KEPT: Case[] = [
  { what: 'axis2가 z와 나란 X·Z·Z — 투영 0 길이라 y = z × x', a1: X, a2: Z, a3: Z, u: [X, Y, Z] },
  // (나) 437차가 바꾼 축 ±X 기본 방향(전 (0,0,1) → 지금 (0,1,0))을 쓰는 자리. 규격 second_proj_axis는 여기서 0 길이(정해지지 않음)
  { what: '$·$·X — x = 축 X 기본 방향 (0,1,0)·y = z × x', a1: null, a2: null, a3: X, u: [Y, Z, X] },
];

const axisArg = (w: StepText, v: P | null): string => (v ? `#${w.dir(v)}` : '$');
const cto = (w: StepText, c: Case): number =>
  w.add('CARTESIAN_TRANSFORMATION_OPERATOR_3D', `'','','',${axisArg(w, c.a1)},${axisArg(w, c.a2)},#${w.pt(ORG)},1.,${axisArg(w, c.a3)}`);

/** 사상 항목: 사상 원천 = 원점 배치, 대상 = target */
function mappedAt(target: (w: StepText) => number): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const rep = w.add('SHAPE_REPRESENTATION', `'a',(#${cube(w, 1, AT).solid}),#${ctx}`);
  const map = w.add('REPRESENTATION_MAP', `#${w.ax2([0, 0, 0])},#${rep}`);
  const mi = w.add('MAPPED_ITEM', `'a',#${map},#${target(w)}`);
  w.product('m', [mi], ctx, 'SHAPE_REPRESENTATION');
  return w.bytes();
}

/** 사상 항목: 사상 원천 = 연산자, 대상 = 원점 배치(그림은 연산자의 역) */
function mappedOrigin(c: Case): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const rep = w.add('SHAPE_REPRESENTATION', `'a',(#${cube(w, 1, AT).solid}),#${ctx}`);
  const map = w.add('REPRESENTATION_MAP', `#${cto(w, c)},#${rep}`);
  const mi = w.add('MAPPED_ITEM', `'a',#${map},#${w.ax2([0, 0, 0])}`);
  w.product('m', [mi], ctx, 'SHAPE_REPRESENTATION');
  return w.bytes();
}

/** 조립: 부품 a를 표현 관계에 바로 쓴 연산자로 */
function asmDirect(c: Case): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const root = w.product('asm', [w.ax2([0, 0, 0])], ctx, 'SHAPE_REPRESENTATION');
  const a = w.product('a', [cube(w, 1, AT).solid], ctx);
  const nauo = w.add('NEXT_ASSEMBLY_USAGE_OCCURRENCE', `'a','a','',#${root.pd},#${a.pd},$`);
  const rel = w.raw(`(REPRESENTATION_RELATIONSHIP('','',#${a.rep},#${root.rep}) REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION(#${cto(w, c)}) SHAPE_REPRESENTATION_RELATIONSHIP())`);
  w.add('CONTEXT_DEPENDENT_SHAPE_REPRESENTATION', `#${rel},#${w.add('PRODUCT_DEFINITION_SHAPE', `'','',#${nauo}`)}`);
  return w.bytes();
}

const PLACES = [
  { where: '사상 대상', build: (c: Case) => mappedAt((w) => cto(w, c)), inv: false },
  { where: '사상 원천(역)', build: mappedOrigin, inv: true },
  { where: '조립 자리(바로 쓴 연산자)', build: asmDirect, inv: false },
];
const SAME_CASES = PLACES.flatMap((p) => SAME.map((c) => ({ ...p, ...c })));
const FIXED_CASES = PLACES.flatMap((p) => FIXED.map((c) => ({ ...p, ...c })));
const KEPT_CASES = KEPT.map((c) => ({ ...PLACES[0]!, ...c }));
/** (나) AXIS1_PLACEMENT 축 ±X를 사상 대상으로 — 437차 기본 방향 (0,1,0)으로 x, y = z × x(지금 그림을 굳힘) */
const AXIS1_CASES = [
  { what: '축 X', axis: X, u: [Y, Z, X] as U },
  { what: '축 −X', axis: NX, u: [Y, NZ, NX] as U },
];

const dot = (a: P, b: P): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: P, b: P): P => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const sub = (a: P, b: P): P => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
/** 틀 u로 옮김(ORG + u·p) */
const apply = (u: U, p: P): P => [0, 1, 2].map((k) => ORG[k]! + u[0][k]! * p[0] + u[1][k]! * p[1] + u[2][k]! * p[2]) as P;
/** 틀 u의 역(직교 틀 — uᵀ(p − ORG)) */
const applyInv = (u: U, p: P): P => [dot(u[0], sub(p, ORG)), dot(u[1], sub(p, ORG)), dot(u[2], sub(p, ORG))];
const CORNERS: P[] = Array.from({ length: 8 }, (_, i) => [AT[0] + (i & 1), AT[1] + ((i >> 1) & 1), AT[2] + ((i >> 2) & 1)] as P);

/** 그물 점 i의 세계 자리 */
function worldPoint(m: Mesh3d, i: number): P {
  const o = m.origin ?? [0, 0, 0];
  const x = m.positions[i * 3]! + o[0]!;
  const y = m.positions[i * 3 + 1]! + o[1]!;
  const z = m.positions[i * 3 + 2]! + o[2]!;
  const M = m.matrix;
  if (!M) return [x, y, z];
  return [M[0]! * x + M[4]! * y + M[8]! * z + M[12]!, M[1]! * x + M[5]! * y + M[9]! * z + M[13]!, M[2]! * x + M[6]! * y + M[10]! * z + M[14]!];
}

function det3(M: Float64Array | undefined): number {
  if (!M) return 1;
  return dot([M[0]!, M[1]!, M[2]!], cross([M[4]!, M[5]!, M[6]!], [M[8]!, M[9]!, M[10]!]));
}

/** 그린 정육면체가 기대 틀 자리·행렬식 부호이고, 감기만 보면 거울에서 안쪽 — 행렬식 < 0에서 뒤집으면(앱 내보내기 규칙) 모두 바깥 */
function expectPlaced(s: Scene3d, u: U, inv: boolean): void {
  expect(s.meshes).toHaveLength(1);
  expect(s.warnings ?? []).toEqual([]);
  const ps = CORNERS.map((p) => (inv ? applyInv(u, p) : apply(u, p)));
  for (let k = 0; k < 3; k++) {
    expect(s.bounds!.min[k]).toBeCloseTo(Math.min(...ps.map((p) => p[k]!)), 6);
    expect(s.bounds!.max[k]).toBeCloseTo(Math.max(...ps.map((p) => p[k]!)), 6);
  }
  const m = s.meshes[0]!;
  const d = det3(m.matrix);
  expect(Math.sign(d)).toBe(Math.sign(dot(u[0], cross(u[1], u[2]))));
  // 544차: 코어는 거울 행렬에서도 감기로 뒷면을 버린다 — 닫힌 입체라도 거울이면 양면(전에는 앞면이 사라지고 속만 보였다)
  expect(m.doubleSided).toBe(d < 0);
  const centre = ps.reduce<P>((a, p) => [a[0] + p[0] / 8, a[1] + p[1] / 8, a[2] + p[2] / 8], [0, 0, 0]);
  const I = m.indices;
  const tris = Math.floor((I ? I.length : m.positions.length / 3) / 3);
  let raw = 0;
  let fixed = 0;
  for (let t = 0; t < tris; t++) {
    const a = worldPoint(m, I ? I[t * 3]! : t * 3);
    const b = worldPoint(m, I ? I[t * 3 + 1]! : t * 3 + 1);
    const e = worldPoint(m, I ? I[t * 3 + 2]! : t * 3 + 2);
    const n = cross(sub(b, a), sub(e, a));
    const out = dot(n, sub([(a[0] + b[0] + e[0]) / 3, (a[1] + b[1] + e[1]) / 3, (a[2] + b[2] + e[2]) / 3], centre)) > 0;
    if (out) raw++;
    if (out === d > 0) fixed++;
  }
  expect(tris).toBeGreaterThan(0);
  expect(raw).toBe(d > 0 ? tris : 0);
  expect(fixed).toBe(tris);
}

describe('변환 연산자 축 — 옛 동작과 같은 판(대조, 438차)', () => {
  it.each(SAME_CASES)('$where $what: 규격 base_axis 자리·오른손', ({ build, inv, ...c }) => {
    expectPlaced(stepToScene(build(c)), c.u, inv);
  });
});

describe('변환 연산자 축 — 왼손(거울) 연산자를 돌린 꼴로 그리지 않는다(438차)', () => {
  it.each(FIXED_CASES)('$where $what: 규격 base_axis 자리·행렬식 음수·경고 0', ({ build, inv, ...c }) => {
    expectPlaced(stepToScene(build(c)), c.u, inv);
  });
});

describe('변환 연산자 축 — 규격이 값을 정하지 않는 꼴은 옛 길 그대로(438차 · 488차)', () => {
  it.each(KEPT_CASES)('$where $what', ({ build, inv, ...c }) => {
    expectPlaced(stepToScene(build(c)), c.u, inv);
  });
});

describe('AXIS1_PLACEMENT 축 ±X를 배치로 — 437차 기본 방향 (0,1,0)으로 그린다(셈, 438차)', () => {
  it.each(AXIS1_CASES)('$what', ({ axis, u }) => {
    expectPlaced(stepToScene(mappedAt((w) => w.add('AXIS1_PLACEMENT', `'',#${w.pt(ORG)},#${w.dir(axis)}`))), u, false);
  });
});
