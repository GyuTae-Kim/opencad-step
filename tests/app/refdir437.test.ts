/**
 * 437차: AXIS2_PLACEMENT_3D의 x축을 ISO 10303-42 build_axes·first_proj_axis대로 정한다.
 * 규격: 기준 방향(ref_direction)을 생략(`$`)하면 v = (1,0,0), 축이 (±1,0,0)이면 v = (0,1,0) — 그 뒤 v에서 축 성분을 뺀 투영.
 * 기준 방향이 있으면 그것을 투영. 축과 기준 방향이 나란하면 axis2_placement_3d WR(cross_product 크기 > 0)을 어긴 꼴이라
 * first_proj_axis가 값을 정하지 않는다(`?`) — 생략과 같은 기본 방향으로 둔다(그림을 빼지 않음 — 옛 길).
 * 전: makeFrame이 축 (±1,0,0)의 기본 방향을 (0,0,1)로 두어(규격 (0,1,0)) 그 자리의 매개변수로 자른 원이 축 둘레로 90° 돌아 그려졌고,
 * 기준 방향이 축과 거의 나란하면(사이각 1.4e-6 rad 안 — 규격으로는 투영이 정해짐) 기본 방향으로 바꿔 같은 꼴로 돌았다.
 * 후: 기본 방향 (0,1,0)(축 ±X), 기준 방향의 투영이 남긴 길이가 1e-10 이하일 때만 기본 방향.
 * 함수 단위·작은 합성 입력(와이어 원 하나) — 로컬 2초 안.
 */
import type { Scene3d } from 'opencad-viewer3d/types';
import { describe, expect, it } from 'vitest';
import { makeFrame } from '../../src/math';
import { stepToScene } from '../../src/scene';
import { StepText } from '../stepText';

type P = [number, number, number];
const HALF_PI = '1.5707963267948966';
const R = 2;
const A = Math.SQRT1_2;

/** 판: 축·기준 방향(null = `$` 생략)과 규격 build_axes로 셈한 x·y축 */
interface Case {
  what: string;
  axis: P | null;
  ref: P | null;
  x: P;
  y: P;
}

/** 옛 동작과 규격이 같은 판(대조) */
const SAME: Case[] = [
  { what: '축 Z·기준 생략', axis: [0, 0, 1], ref: null, x: [1, 0, 0], y: [0, 1, 0] },
  { what: '축 Z·기준 Z(나란 — WR 어김)', axis: [0, 0, 1], ref: [0, 0, 1], x: [1, 0, 0], y: [0, 1, 0] },
  { what: '축 Z·기준 (1,0,1)(비스듬 — 투영)', axis: [0, 0, 1], ref: [1, 0, 1], x: [1, 0, 0], y: [0, 1, 0] },
  { what: '축 생략·기준 (0,1,0)', axis: null, ref: [0, 1, 0], x: [0, 1, 0], y: [-1, 0, 0] },
  { what: '축 X·기준 (0,1,1)(투영)', axis: [1, 0, 0], ref: [0, 1, 1], x: [0, A, A], y: [0, -A, A] },
  { what: '축 Z·기준 (0,1e-11,1)(투영 길이 1e-10 이하 — 기본 방향)', axis: [0, 0, 1], ref: [0, 1e-11, 1], x: [1, 0, 0], y: [0, 1, 0] },
];

/** 옛 동작이 규격과 달랐던 판(437차에 고침) */
const FIXED: Case[] = [
  { what: '축 X·기준 생략', axis: [1, 0, 0], ref: null, x: [0, 1, 0], y: [0, 0, 1] },
  { what: '축 −X·기준 생략', axis: [-1, 0, 0], ref: null, x: [0, 1, 0], y: [0, 0, -1] },
  { what: '축 X·기준 X(나란 — WR 어김)', axis: [1, 0, 0], ref: [1, 0, 0], x: [0, 1, 0], y: [0, 0, 1] },
  { what: '축 −X·기준 X(반대로 나란 — WR 어김)', axis: [-1, 0, 0], ref: [1, 0, 0], x: [0, 1, 0], y: [0, 0, -1] },
  { what: '축 Z·기준 (0,1e-7,1)(거의 나란 — 투영)', axis: [0, 0, 1], ref: [0, 1e-7, 1], x: [0, 1, 0], y: [-1, 0, 0] },
];

const ALL: Case[] = [...SAME, ...FIXED];

/** 원(반지름 2, 원점)을 매개변수 0~π/2로 자른 와이어 하나 */
function arcWire(axis: P | null, ref: P | null): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const a = axis ? `#${w.dir(axis)}` : '$';
  const b = ref ? `#${w.dir(ref)}` : '$';
  const ax = w.add('AXIS2_PLACEMENT_3D', `'',#${w.pt([0, 0, 0])},${a},${b}`);
  const c = w.add('CIRCLE', `'',#${ax},${R}.`);
  const t = w.add('TRIMMED_CURVE', `'',#${c},(PARAMETER_VALUE(0.)),(PARAMETER_VALUE(${HALF_PI})),.T.,.PARAMETER.`);
  const set = w.add('GEOMETRIC_CURVE_SET', `'',(#${t})`);
  w.product('wire', [set], ctx, 'GEOMETRICALLY_BOUNDED_WIREFRAME_SHAPE_REPRESENTATION');
  return w.bytes();
}

/** 와이어 선의 점 모두 */
function wirePoints(s: Scene3d): P[] {
  const out: P[] = [];
  for (const l of s.lines) {
    const p = l.positions;
    const o = l.origin;
    for (let i = 0; i + 2 < p.length; i += 3) out.push([p[i]! + (o?.[0] ?? 0), p[i + 1]! + (o?.[1] ?? 0), p[i + 2]! + (o?.[2] ?? 0)]);
  }
  return out;
}

const dot = (a: P, b: P): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const gap = (ps: P[], q: P): number => Math.min(...ps.map((p) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])));
const times = (v: P, k: number): P => [v[0] * k, v[1] * k, v[2] * k];

/** 끝점 2x·2y를 지나고 모든 점이 x·y 사분면(반지름 2) 안 */
function expectQuarter(ps: P[], x: P, y: P): void {
  expect(ps.length).toBeGreaterThan(2);
  expect(gap(ps, times(x, R))).toBeLessThan(1e-6);
  expect(gap(ps, times(y, R))).toBeLessThan(1e-6);
  for (const p of ps) {
    expect(dot(p, x)).toBeGreaterThan(-1e-6);
    expect(dot(p, y)).toBeGreaterThan(-1e-6);
    expect(Math.hypot(...p)).toBeCloseTo(R, 6);
  }
}

describe('makeFrame이 build_axes·first_proj_axis대로 x·y축을 정한다(437차)', () => {
  it.each(ALL)('$what', ({ axis, ref, x, y }) => {
    const f = makeFrame([0, 0, 0], axis, ref);
    for (let k = 0; k < 3; k++) {
      expect(f.x[k]).toBeCloseTo(x[k]!, 9);
      expect(f.y[k]).toBeCloseTo(y[k]!, 9);
    }
  });
});

describe('매개변수로 자른 원 와이어 — 옛 동작과 같은 판(대조, 437차)', () => {
  it.each(SAME)('$what: 끝점 2x·2y·경고 0', ({ axis, ref, x, y }) => {
    const s = stepToScene(arcWire(axis, ref));
    expectQuarter(wirePoints(s), x, y);
    expect(s.warnings ?? []).toEqual([]);
  });
});

describe('매개변수로 자른 원 와이어 — 축 ±X·거의 나란한 기준 방향에서 돌지 않음(437차)', () => {
  // 나란한 꼴(WR 어김)도 알림 없이 기본 방향으로 그린다 — 490차 결정(그대로): 규격 first_proj_axis가 이 꼴에서 `RETURN (?)`(x 정해지지
  // 않음)라 488차 원칙대로 규격 값이 없는 꼴은 옛 길, 규격은 읽는 쪽 알림을 정하지 않음(새 원문 0)
  it.each(FIXED)('$what: 끝점 2x·2y·경고 0', ({ axis, ref, x, y }) => {
    const s = stepToScene(arcWire(axis, ref));
    expectQuarter(wirePoints(s), x, y);
    expect(s.warnings ?? []).toEqual([]);
  });
});
