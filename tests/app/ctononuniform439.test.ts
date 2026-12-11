/**
 * 439차: 축마다 배율을 주는 변환 연산자 하위 형(CARTESIAN_TRANSFORMATION_OPERATOR_3D_NON_UNIFORM — scale2·scale3)을 지금 길대로 굳힌다
 * (가드 — 앱 코드 바꿈 0).
 * 규격 근거: ISO 10303-42(geometry_schema)·AP242 AIM에서 cartesian_transformation_operator의 하위 형은 _2d·_3d 둘뿐이고
 * (cartesian_transformation_operator_3d는 하위 형 없음) 배율은 scale 하나다(scl := NVL(scale, 1.0), WR1 scl > 0).
 * 축마다 배율 하위 형은 STEP 스키마에 없어(IFC 쪽 개체) 「규격대로 축마다 배율」로 그릴 근거가 없다 — 규격과 다른 그림 셈 0.
 * 지금 길:
 * - 단순 꼴: 형 이름이 `_3D`로 끝나지 않아 끝에서부터 읽는 칸이 어긋나 배치를 읽지 못한다(null) — 그 자리 형상만 빼고
 *   「읽지 못해 뺀 부분 1곳」으로 센다(407차 쓸 수 없는 배율과 같은 길 — 멀쩡한 b는 그대로).
 * - 복합 꼴: CTO·CTO_3D 부분을 이어 읽어 고른 배율 scale로 그린다(알림 0) — 491차부터는 축마다 배율 부분의 Scl2·Scl3
 *   (IFC4 — NVL(scale2·scale3, Scl))이 Scl과 같을 때만(생략·같은 값). 다르거나 0 이하면 그 자리만 뺀다(tests/app/ctononuniform491.test.ts).
 * IFC 개체를 축마다 배율로 그리기는 결정(12-11 — README 남은 일): STEP 스키마에 없는 하위 형이라 그림을 짓지 않는다.
 * 함수 단위·작은 합성 입력(정육면체 하나·둘) — 로컬 2초 안.
 */
import type { Scene3d } from 'opencad-viewer3d/types';
import { describe, expect, it } from 'vitest';
import { stepToScene } from '../../src/scene';
import { cube, StepText } from '../stepText';

type P = [number, number, number];
/** 연산자 local_origin과 정육면체 a(한 변 1) 모서리 자리 */
const ORG: P = [10, 0, 0];
const AT: P = [1, 2, 3];
/** 멀쩡한 정육면체 b(한 변 1) 자리 — 단순 꼴 판에서 그 자리만 빠지는지 본다 */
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

/** 단순 꼴(형 이름 하나 — 칸: 이름 셋·axis1·axis2·local_origin·scale·axis3·scale2·scale3) */
const simple = (w: StepText, o: Op): number =>
  w.add(
    'CARTESIAN_TRANSFORMATION_OPERATOR_3D_NON_UNIFORM',
    `'','','',#${w.dir([1, 0, 0])},#${w.dir([0, 1, 0])},#${w.pt(ORG)},${real(o.s)},#${w.dir([0, 0, 1])},${real(o.s2)},${real(o.s3)}`,
  );

/** 복합 꼴(부분마다 제 칸만 — 403차가 읽는 꼴에 축마다 배율 부분을 더함) */
const complex = (w: StepText, o: Op): number =>
  w.raw(
    `(CARTESIAN_TRANSFORMATION_OPERATOR(#${w.dir([1, 0, 0])},#${w.dir([0, 1, 0])},#${w.pt(ORG)},${real(o.s)}) ` +
      `CARTESIAN_TRANSFORMATION_OPERATOR_3D(#${w.dir([0, 0, 1])}) CARTESIAN_TRANSFORMATION_OPERATOR_3D_NON_UNIFORM(${real(o.s2)},${real(o.s3)}) ` +
      `FUNCTIONALLY_DEFINED_TRANSFORMATION('','') GEOMETRIC_REPRESENTATION_ITEM() REPRESENTATION_ITEM(''))`,
  );

/** 대조: 고른 배율 CTO_3D */
const uniform = (w: StepText, s: number): number =>
  w.add('CARTESIAN_TRANSFORMATION_OPERATOR_3D', `'','','',#${w.dir([1, 0, 0])},#${w.dir([0, 1, 0])},#${w.pt(ORG)},${real(s)},#${w.dir([0, 0, 1])}`);

type Build = (w: StepText) => number;

/** 사상 항목: 사상 원천 = 원점 배치, 대상 = 연산자(withB면 멀쩡한 정육면체 b를 같은 표현에) */
function mappedAt(op: Build, withB = false): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const rep = w.add('SHAPE_REPRESENTATION', `'a',(#${cube(w, 1, AT).solid}),#${ctx}`);
  const map = w.add('REPRESENTATION_MAP', `#${w.ax2([0, 0, 0])},#${rep}`);
  const mi = w.add('MAPPED_ITEM', `'a',#${map},#${op(w)}`);
  w.product('m', withB ? [mi, cube(w, 1, AT_B, 'b').solid] : [mi], ctx, 'SHAPE_REPRESENTATION');
  return w.bytes();
}

/** 사상 항목: 사상 원천 = 연산자, 대상 = 원점 배치(그림은 연산자의 역) */
function mappedOrigin(op: Build, withB = false): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const rep = w.add('SHAPE_REPRESENTATION', `'a',(#${cube(w, 1, AT).solid}),#${ctx}`);
  const map = w.add('REPRESENTATION_MAP', `#${op(w)},#${rep}`);
  const mi = w.add('MAPPED_ITEM', `'a',#${map},#${w.ax2([0, 0, 0])}`);
  w.product('m', withB ? [mi, cube(w, 1, AT_B, 'b').solid] : [mi], ctx, 'SHAPE_REPRESENTATION');
  return w.bytes();
}

/** 조립: 부품 a를 표현 관계에 바로 쓴 연산자로(withB면 부품 b를 AT_B 배치로) */
function asmDirect(op: Build, withB = false): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const atB = w.ax2(withB ? AT_B : [0, 0, 0]);
  const root = w.product('asm', [atB], ctx, 'SHAPE_REPRESENTATION');
  const a = w.product('a', [cube(w, 1, AT).solid], ctx);
  const nauo = w.add('NEXT_ASSEMBLY_USAGE_OCCURRENCE', `'a','a','',#${root.pd},#${a.pd},$`);
  const rel = w.raw(`(REPRESENTATION_RELATIONSHIP('','',#${a.rep},#${root.rep}) REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION(#${op(w)}) SHAPE_REPRESENTATION_RELATIONSHIP())`);
  w.add('CONTEXT_DEPENDENT_SHAPE_REPRESENTATION', `#${rel},#${w.add('PRODUCT_DEFINITION_SHAPE', `'','',#${nauo}`)}`);
  if (withB) w.place(root, w.product('b', [cube(w, 1, [0, 0, 0], 'b').solid], ctx), atB, 'b');
  return w.bytes();
}

const PLACES = [
  { where: '사상 대상', build: mappedAt, inv: false },
  { where: '사상 원천(역)', build: mappedOrigin, inv: true },
  { where: '조립 자리(바로 쓴 연산자)', build: asmDirect, inv: false },
];
const OPS: Op[] = [
  { what: '축마다 다름 2·1·0.5', s: 2, s2: 1, s3: 0.5 },
  { what: 'scale2·scale3 생략 2·$·$', s: 2, s2: null, s3: null },
  { what: '셋 같음 2·2·2', s: 2, s2: 2, s3: 2 },
];
const CASES = PLACES.flatMap((p) => OPS.map((o) => ({ ...p, ...o })));

/** 고른 배율 s로 옮긴 자리(대상 — ORG + s·p) 또는 그 역(원천 — (p − ORG)/s)에 정육면체 하나·알림 0 */
function expectUniform(sc: Scene3d, s: number, inv: boolean): void {
  expect(sc.meshes).toHaveLength(1);
  expect(sc.warnings ?? []).toEqual([]);
  const ps = CORNERS.map((p) => p.map((v, k) => (inv ? (v - ORG[k]!) / s : ORG[k]! + s * v)) as P);
  for (let k = 0; k < 3; k++) {
    expect(sc.bounds!.min[k]).toBeCloseTo(Math.min(...ps.map((p) => p[k]!)), 6);
    expect(sc.bounds!.max[k]).toBeCloseTo(Math.max(...ps.map((p) => p[k]!)), 6);
  }
}

/** 배치를 읽지 못해 그 자리 형상만 뺌 — 멀쩡한 b 하나만 제자리·알림은 「읽지 못해 뺀 부분 1곳」 하나 */
function expectDropped(sc: Scene3d): void {
  expect(sc.meshes).toHaveLength(1);
  expect(sc.warnings ?? []).toEqual([PART]);
  for (let k = 0; k < 3; k++) {
    expect(sc.bounds!.min[k]).toBeCloseTo(AT_B[k]!, 6);
    expect(sc.bounds!.max[k]).toBeCloseTo(AT_B[k]! + 1, 6);
  }
}

describe('축마다 배율 하위 형 — 단순 꼴은 배치를 읽지 못해 그 자리만 뺀다(가드, 439차)', () => {
  it.each(CASES)('$where $what', ({ build, where: _w, inv: _i, ...o }) => {
    expectDropped(stepToScene(build((w) => simple(w, o), true)));
  });
});

/** 491차: 복합 꼴을 고른 배율로 그리는 것은 Scl2·Scl3이 Scl과 같은 꼴만(축마다 다른 꼴은 491차 시험이 「뺌」으로 지킴) */
const COMPLEX_KEPT = CASES.filter((c) => (c.s2 ?? c.s) === c.s && (c.s3 ?? c.s) === c.s);

describe('축마다 배율 하위 형 — 복합 꼴은 Scl2·Scl3이 같으면 고른 배율 scale로 그린다(가드, 439차 · 491차)', () => {
  it.each(COMPLEX_KEPT)('$where $what', ({ build, inv, where: _w, ...o }) => {
    expectUniform(stepToScene(build((w) => complex(w, o))), o.s, inv);
  });
});

describe('대조 — 고른 배율 CTO_3D(439차)', () => {
  it.each(PLACES)('$where 배율 2', ({ build, inv }) => {
    expectUniform(stepToScene(build((w) => uniform(w, 2))), 2, inv);
  });
});
