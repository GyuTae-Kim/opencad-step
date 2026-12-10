/**
 * 488차: 변환 연산자(CARTESIAN_TRANSFORMATION_OPERATOR_3D)에서 생략한 축(`$`)을 ISO 10303-42 base_axis의 기본값대로 채운다.
 * 근거(README 남은 일 438차 「결정 거리」 둘을 풂): base_axis(dim 3)는 z = NVL(normalise(axis3), (0,0,1)), x = first_proj_axis(z, axis1),
 * y = second_proj_axis(z, x, axis2)이고, second_proj_axis는 axis2가 없으면 (0,1,0)에서 z·x 성분을 뺀 투영을 쓴다.
 * 전: scene.ts `placement`가 axis3 생략을 z = axis1 × axis2로, axis2 생략을 y = z × x로 셈해 규격의 거울 연산자를 돌린 꼴로
 * (또는 규격의 단위 틀을 돌린 틀로) 그렸다.
 * 후: 규격 값이 정해지는 꼴은 규격대로. 규격이 값을 정하지 않는 꼴(axis1이 z와 나란 · y 투영이 0 길이 — normalise가 값을 내지 않는
 * 규격 밖 파일)은 옛 길 그대로(대조). 3D가 아닌 연산자(CARTESIAN_TRANSFORMATION_OPERATOR — base_axis를 부르지 않음)도 옛 길 그대로(대조).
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

/** 판: 연산자 축 셋(null = `$` 생략)과 기대 틀 u = [x, y, z]. plain = 3D가 아닌 연산자(axis3 칸 없음) */
interface Case {
  what: string;
  a1: P | null;
  a2: P | null;
  a3: P | null;
  u: U;
  plain?: boolean;
}

/** 옛 길이 규격과 달랐던 판(488차에 고침) — 규격 base_axis 값 */
const FIXED: Case[] = [
  { what: 'axis3 생략 X·−Y·$ — 거울(옛 z = axis1 × axis2 = −Z로 돌림)', a1: X, a2: NY, a3: null, u: [X, NY, Z] },
  { what: 'axis3 생략 Y·X·$ — 거울(옛 z = −Z로 돌림)', a1: Y, a2: X, a3: null, u: [Y, X, Z] },
  { what: 'axis3 생략 X·(0,1,1)·$ — 단위 틀(옛 X 둘레 45° 돌림)', a1: X, a2: [0, 1, 1], a3: null, u: [X, Y, Z] },
  { what: 'axis2 생략 −X·$·Z — 거울(옛 y = z × x = −Y로 돌림)', a1: NX, a2: null, a3: Z, u: [NX, Y, Z] },
  { what: 'axis2·axis3 생략 −X·$·$ — 거울(옛 y = −Y로 돌림)', a1: NX, a2: null, a3: null, u: [NX, Y, Z] },
  { what: 'axis2 생략 X·$·−Z — 거울(옛 y = z × x = −Y로 돌림)', a1: X, a2: null, a3: NZ, u: [X, Y, NZ] },
];

/** 옛 길과 규격이 같은 판(대조) */
const SAME: Case[] = [
  { what: 'axis3 생략 X·Y·$', a1: X, a2: Y, a3: null, u: [X, Y, Z] },
  { what: '모두 생략 $·$·$', a1: null, a2: null, a3: null, u: [X, Y, Z] },
  { what: 'axis2 생략 X·$·Z', a1: X, a2: null, a3: Z, u: [X, Y, Z] },
];

/** 규격이 값을 정하지 않는 꼴(규격 밖 파일)과 3D가 아닌 연산자 — 옛 길 그대로(대조) */
const KEPT: Case[] = [
  { what: 'axis3 생략 X·Z·$ — y 투영 0 길이(옛 z = X × Z = −Y)', a1: X, a2: Z, a3: null, u: [X, Z, NY] },
  { what: 'axis3 생략 Z·X·$ — axis1이 z와 나란(옛 z = Z × X = Y)', a1: Z, a2: X, a3: null, u: [Z, X, Y] },
  { what: 'axis2 생략 Y·$·Z — (0,1,0) 투영 0 길이(옛 y = z × x = −X)', a1: Y, a2: null, a3: Z, u: [Y, NX, Z] },
  { what: 'axis2 생략 X·$·Y — (0,1,0) 투영 0 길이(옛 y = z × x = −Z)', a1: X, a2: null, a3: Y, u: [X, NZ, Y] },
  { what: '3D가 아닌 연산자 X·−Y — 옛 z = axis1 × axis2', a1: X, a2: NY, a3: null, u: [X, NY, NZ], plain: true },
];

const axisArg = (w: StepText, v: P | null): string => (v ? `#${w.dir(v)}` : '$');
const cto = (w: StepText, c: Case): number =>
  c.plain
    ? w.add('CARTESIAN_TRANSFORMATION_OPERATOR', `'','','',${axisArg(w, c.a1)},${axisArg(w, c.a2)},#${w.pt(ORG)},1.`)
    : w.add('CARTESIAN_TRANSFORMATION_OPERATOR_3D', `'','','',${axisArg(w, c.a1)},${axisArg(w, c.a2)},#${w.pt(ORG)},1.,${axisArg(w, c.a3)}`);

/** 사상 항목: 사상 원천 = 원점 배치, 대상 = 연산자 */
function mappedAt(c: Case): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const rep = w.add('SHAPE_REPRESENTATION', `'a',(#${cube(w, 1, AT).solid}),#${ctx}`);
  const map = w.add('REPRESENTATION_MAP', `#${w.ax2([0, 0, 0])},#${rep}`);
  const mi = w.add('MAPPED_ITEM', `'a',#${map},#${cto(w, c)}`);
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
  { where: '사상 대상', build: mappedAt, inv: false },
  { where: '사상 원천(역)', build: mappedOrigin, inv: true },
  { where: '조립 자리(바로 쓴 연산자)', build: asmDirect, inv: false },
];
const FIXED_CASES = PLACES.flatMap((p) => FIXED.map((c) => ({ ...p, ...c })));
const SAME_CASES = SAME.map((c) => ({ ...PLACES[0]!, ...c }));
const KEPT_CASES = KEPT.map((c) => ({ ...PLACES[0]!, ...c }));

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

/** 그린 정육면체가 기대 틀 자리·행렬식 부호이고, 거울(행렬식 < 0)에서 감기를 뒤집으면(앱 내보내기 규칙) 모두 바깥 */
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
  const centre = ps.reduce<P>((a, p) => [a[0] + p[0] / 8, a[1] + p[1] / 8, a[2] + p[2] / 8], [0, 0, 0]);
  const I = m.indices;
  const tris = Math.floor((I ? I.length : m.positions.length / 3) / 3);
  let fixed = 0;
  for (let t = 0; t < tris; t++) {
    const a = worldPoint(m, I ? I[t * 3]! : t * 3);
    const b = worldPoint(m, I ? I[t * 3 + 1]! : t * 3 + 1);
    const e = worldPoint(m, I ? I[t * 3 + 2]! : t * 3 + 2);
    const n = cross(sub(b, a), sub(e, a));
    const out = dot(n, sub([(a[0] + b[0] + e[0]) / 3, (a[1] + b[1] + e[1]) / 3, (a[2] + b[2] + e[2]) / 3], centre)) > 0;
    if (out === d > 0) fixed++;
  }
  expect(tris).toBeGreaterThan(0);
  expect(fixed).toBe(tris);
}

describe('변환 연산자 생략 축 — 규격 base_axis 기본값(488차)', () => {
  it.each(FIXED_CASES)('$where $what', ({ build, inv, ...c }) => {
    expectPlaced(stepToScene(build(c)), c.u, inv);
  });
});

describe('변환 연산자 생략 축 — 옛 길과 규격이 같은 판(대조, 488차)', () => {
  it.each(SAME_CASES)('$where $what', ({ build, inv, ...c }) => {
    expectPlaced(stepToScene(build(c)), c.u, inv);
  });
});

describe('변환 연산자 생략 축 — 규격이 값을 정하지 않는 꼴·3D가 아닌 연산자는 옛 길(대조, 488차)', () => {
  it.each(KEPT_CASES)('$where $what', ({ build, inv, ...c }) => {
    expectPlaced(stepToScene(build(c)), c.u, inv);
  });
});
