/**
 * 491차: 축마다 배율 부분(CARTESIAN_TRANSFORMATION_OPERATOR_3D_NON_UNIFORM — scale2·scale3)이 든 복합 꼴 변환 연산자를
 * 그 부분을 정의한 유일한 규격 글(IFC4 IfcCartesianTransformationOperator3DnonUniform)과 견준다.
 * 규격 근거: Scale2·Scale3 = y·z 축 배율(OPTIONAL), DERIVE Scl2 := NVL(Scale2, Scl)·Scl3 := NVL(Scale3, Scl),
 * WHERE Scl2 > 0.0·Scl3 > 0.0. STEP 스키마(ISO 10303-42·AP242)에는 그 하위 형이 없다(439차).
 * 고치기 전: 복합 꼴은 CTO·CTO_3D 부분만 이어 읽어 고른 배율 Scl로 그렸다 — Scl2·Scl3이 Scl과 다르면 축마다 늘여야 할 모양을
 * 고르게 그려(그림 틀림) 알림 없이 넘겼고, Scl2·Scl3이 0 이하(WR 밖)여도 그렸다.
 * 고친 뒤: Scl2·Scl3이 Scl과 다르거나 0 이하면 그림을 지어내지 않고 단순 꼴(439차)과 같은 길 — 그 자리만 빼고
 * 「읽지 못해 뺀 부분 1곳」(있는 원문). Scl2·Scl3을 생략했거나 Scl과 같으면 IFC 뜻도 고른 배율이라 전과 같이 그린다(대조).
 * 함수 단위·작은 합성 입력(정육면체 둘) — 로컬 2초 안.
 */
import type { Scene3d } from 'opencad-viewer3d/types';
import { describe, expect, it } from 'vitest';
import { stepToScene } from '../../src/scene';
import { cube, StepText } from '../stepText';

type P = [number, number, number];
/** 연산자 local_origin과 정육면체 a(한 변 1) 모서리 자리 */
const ORG: P = [10, 0, 0];
const AT: P = [1, 2, 3];
/** 멀쩡한 정육면체 b(한 변 1) 자리 — 뺀 판에서 그 자리만 남는지 본다 */
const AT_B: P = [-5, -5, -5];
const CORNERS: P[] = Array.from({ length: 8 }, (_, i) => [AT[0] + (i & 1), AT[1] + ((i >> 1) & 1), AT[2] + ((i >> 2) & 1)] as P);
const PART = '읽지 못해 뺀 부분 1곳(형상·선·PMI·색·레이어·속성 — 읽다가 오류가 났거나 좌표가 잘못됨)';

/** 연산자 배율 칸: 고른 배율 scale·scale2·scale3(null = `$` 생략) */
interface Op {
  what: string;
  s: number;
  s2: number | null;
  s3: number | null;
}

const real = (v: number | null): string => (v === null ? '$' : Number.isInteger(v) ? `${v}.` : `${v}`);

/** 복합 꼴(부분마다 제 칸만 — 403차가 읽는 꼴에 축마다 배율 부분을 더함) */
const complex = (w: StepText, o: Op): number =>
  w.raw(
    `(CARTESIAN_TRANSFORMATION_OPERATOR(#${w.dir([1, 0, 0])},#${w.dir([0, 1, 0])},#${w.pt(ORG)},${real(o.s)}) ` +
      `CARTESIAN_TRANSFORMATION_OPERATOR_3D(#${w.dir([0, 0, 1])}) CARTESIAN_TRANSFORMATION_OPERATOR_3D_NON_UNIFORM(${real(o.s2)},${real(o.s3)}) ` +
      `FUNCTIONALLY_DEFINED_TRANSFORMATION('','') GEOMETRIC_REPRESENTATION_ITEM() REPRESENTATION_ITEM(''))`,
  );

type Build = (w: StepText) => number;

/** 사상 항목: 사상 원천 = 원점 배치, 대상 = 연산자 + 멀쩡한 정육면체 b를 같은 표현에 */
function mappedAt(op: Build): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const rep = w.add('SHAPE_REPRESENTATION', `'a',(#${cube(w, 1, AT).solid}),#${ctx}`);
  const map = w.add('REPRESENTATION_MAP', `#${w.ax2([0, 0, 0])},#${rep}`);
  const mi = w.add('MAPPED_ITEM', `'a',#${map},#${op(w)}`);
  w.product('m', [mi, cube(w, 1, AT_B, 'b').solid], ctx, 'SHAPE_REPRESENTATION');
  return w.bytes();
}

/** 사상 항목: 사상 원천 = 연산자, 대상 = 원점 배치(그림은 연산자의 역) + 멀쩡한 정육면체 b */
function mappedOrigin(op: Build): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const rep = w.add('SHAPE_REPRESENTATION', `'a',(#${cube(w, 1, AT).solid}),#${ctx}`);
  const map = w.add('REPRESENTATION_MAP', `#${op(w)},#${rep}`);
  const mi = w.add('MAPPED_ITEM', `'a',#${map},#${w.ax2([0, 0, 0])}`);
  w.product('m', [mi, cube(w, 1, AT_B, 'b').solid], ctx, 'SHAPE_REPRESENTATION');
  return w.bytes();
}

/** 조립: 부품 a를 표현 관계에 바로 쓴 연산자로, 부품 b를 AT_B 배치로 */
function asmDirect(op: Build): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const atB = w.ax2(AT_B);
  const root = w.product('asm', [atB], ctx, 'SHAPE_REPRESENTATION');
  const a = w.product('a', [cube(w, 1, AT).solid], ctx);
  const nauo = w.add('NEXT_ASSEMBLY_USAGE_OCCURRENCE', `'a','a','',#${root.pd},#${a.pd},$`);
  const rel = w.raw(`(REPRESENTATION_RELATIONSHIP('','',#${a.rep},#${root.rep}) REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION(#${op(w)}) SHAPE_REPRESENTATION_RELATIONSHIP())`);
  w.add('CONTEXT_DEPENDENT_SHAPE_REPRESENTATION', `#${rel},#${w.add('PRODUCT_DEFINITION_SHAPE', `'','',#${nauo}`)}`);
  w.place(root, w.product('b', [cube(w, 1, [0, 0, 0], 'b').solid], ctx), atB, 'b');
  return w.bytes();
}

const PLACES = [
  { where: '사상 대상', build: mappedAt, inv: false },
  { where: '사상 원천(역)', build: mappedOrigin, inv: true },
  { where: '조립 자리(바로 쓴 연산자)', build: asmDirect, inv: false },
];

/** IFC 뜻과 다른 꼴(Scl2·Scl3이 Scl과 다름 — 그림 틀림) · WR 밖(0 이하) — 고친 뒤 그 자리만 뺀다 */
const FIXED_OPS: Op[] = [
  { what: '축마다 다름 2·1·0.5', s: 2, s2: 1, s3: 0.5 },
  { what: 'scale2만 다름 2·3·$(Scl3 = Scl)', s: 2, s2: 3, s3: null },
  { what: 'scale3만 다름 2·$·0.5(Scl2 = Scl)', s: 2, s2: null, s3: 0.5 },
  { what: 'WR 밖 scale2 0 — 2·0·2', s: 2, s2: 0, s3: 2 },
  { what: 'WR 밖 scale3 음수 — 2·2·-2', s: 2, s2: 2, s3: -2 },
];
/** IFC 뜻도 고른 배율인 꼴 — 전과 같이 고른 배율로 그린다(대조) */
const SAME_OPS: Op[] = [
  { what: 'scale2·scale3 생략 2·$·$', s: 2, s2: null, s3: null },
  { what: '셋 같음 2·2·2', s: 2, s2: 2, s3: 2 },
  { what: 'scale2 같음·scale3 생략 2·2·$', s: 2, s2: 2, s3: null },
  { what: '수 끝자리만 다름(1e-10 밑) 2·2.000000000001·$', s: 2, s2: 2.000000000001, s3: null },
];
const FIXED = PLACES.flatMap((p) => FIXED_OPS.map((o) => ({ ...p, ...o })));
const SAME = PLACES.flatMap((p) => SAME_OPS.map((o) => ({ ...p, ...o })));

/** 배치를 읽지 못해 그 자리 형상만 뺌 — 멀쩡한 b 하나만 제자리·알림은 「읽지 못해 뺀 부분 1곳」 하나 */
function expectDropped(sc: Scene3d): void {
  expect(sc.meshes).toHaveLength(1);
  expect(sc.warnings ?? []).toEqual([PART]);
  for (let k = 0; k < 3; k++) {
    expect(sc.bounds!.min[k]).toBeCloseTo(AT_B[k]!, 6);
    expect(sc.bounds!.max[k]).toBeCloseTo(AT_B[k]! + 1, 6);
  }
}

/** 고른 배율 s로 옮긴 a(대상 — ORG + s·p, 원천 — (p − ORG)/s)와 b 둘·알림 0 */
function expectUniform(sc: Scene3d, s: number, inv: boolean): void {
  expect(sc.meshes).toHaveLength(2);
  expect(sc.warnings ?? []).toEqual([]);
  const ps = [...CORNERS.map((p) => p.map((v, k) => (inv ? (v - ORG[k]!) / s : ORG[k]! + s * v)) as P), AT_B, AT_B.map((v) => v + 1) as P];
  for (let k = 0; k < 3; k++) {
    expect(sc.bounds!.min[k]).toBeCloseTo(Math.min(...ps.map((p) => p[k]!)), 6);
    expect(sc.bounds!.max[k]).toBeCloseTo(Math.max(...ps.map((p) => p[k]!)), 6);
  }
}

describe('축마다 배율 부분이 고른 배율과 다르거나 WR 밖이면 그 자리만 뺀다(491차 — IFC Scl2·Scl3)', () => {
  it.each(FIXED)('$where $what', ({ build, where: _w, inv: _i, ...o }) => {
    expectDropped(stepToScene(build((w) => complex(w, o))));
  });
});

describe('대조 — 축마다 배율 부분을 생략했거나 고른 배율과 같으면 전과 같이 그린다(491차)', () => {
  it.each(SAME)('$where $what', ({ build, inv, where: _w, ...o }) => {
    expectUniform(stepToScene(build((w) => complex(w, o))), o.s, inv);
  });
});
