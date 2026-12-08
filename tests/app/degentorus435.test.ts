/**
 * 435차: `DEGENERATE_TOROIDAL_SURFACE` WR1(ISO 10303-42 — major_radius < minor_radius)을 어긴 곡면(R ≥ r)이 경고 없이 다른 그림을 내는지(합성 자료).
 * - 규격: 방추형 원환은 큰 반지름이 작은 반지름보다 작을 때만 뜻이 있고(자오선 원이 축을 지남), select_outer는 그때 사과 쪽·레몬 쪽을 가른다.
 *   R ≥ r이면 축을 지나지 않는 보통 원환이라 레몬 쪽이 없다.
 * - 고치기 전 코드로 센 것: R ≥ r(R = r 경계 포함)이면 select_outer가 참이든 거짓이든 같은 R·r의 `TOROIDAL_SURFACE`와 삼각형·면 표·경고가
 *   모두 같고 정점은 보통 원환 위 — 다른 그림 0(TorusSurface는 R < r일 때만 방추형 정의역·극점·레몬 쪽 부호를 둔다).
 *   그래서 고치지 않고 이 꼴을 가드로 굳힌다(R < r 경계가 `<`인지·레몬 쪽 부호가 R < r에서만 서는지).
 */
import { describe, expect, it } from 'vitest';
import { type StepMeta, stepToScene } from '../../src/scene';
import { TorusSurface } from '../../src/surfaces';
import { r, StepText, type P3 } from '../stepText';

const F = { o: [0, 0, 0] as P3, x: [1, 0, 0] as P3, y: [0, 1, 0] as P3, z: [0, 0, 1] as P3 };
const TWO_PI = 2 * Math.PI;

type Surf = (w: StepText, ax: number) => number;

const degenerate =
  (R: number, rr: number, outer: boolean): Surf =>
  (w, ax) =>
    w.add('DEGENERATE_TOROIDAL_SURFACE', `'',#${ax},${r(R)},${r(rr)},${outer ? '.T.' : '.F.'}`);
const toroidal =
  (R: number, rr: number): Surf =>
  (w, ax) =>
    w.add('TOROIDAL_SURFACE', `'',#${ax},${r(R)},${r(rr)}`);

/**
 * 축 Z·중심 원점 원환의 네 모서리 조각 u ∈ [0, π/2] · v ∈ [0, π/2] — 바깥 적도 원호(z 0, 반지름 R + r), u = π/2 자오선 원호,
 * 꼭대기 원호(z = r, 반지름 R), u = 0 자오선 원호
 */
function patch(R: number, rr: number, surf: Surf): Uint8Array {
  const w = new StepText();
  const P00 = w.vertex([R + rr, 0, 0]);
  const P10 = w.vertex([0, R + rr, 0]);
  const P11 = w.vertex([0, R, rr]);
  const P01 = w.vertex([R, 0, rr]);
  const e0 = w.edge(P00, P10, w.circle([0, 0, 0], R + rr));
  const e1 = w.edge(P10, P11, w.circle([0, R, 0], rr, [1, 0, 0], [0, 1, 0]));
  const e2 = w.edge(P01, P11, w.circle([0, 0, rr], R));
  const e3 = w.edge(P00, P01, w.circle([R, 0, 0], rr, [0, -1, 0], [1, 0, 0]));
  const s = surf(w, w.ax2([0, 0, 0]));
  const f = w.face([w.bound(w.loop([w.oe(e0, true), w.oe(e1, true), w.oe(e2, false), w.oe(e3, false)]))], s);
  w.product('patch', [w.solid([f])], w.context());
  return w.bytes();
}

/** 정점이 보통 원환(관 중심이 축에서 +R) 위가 아닌 수 */
function offTorus(P: ArrayLike<number>, R: number, rr: number): number {
  let off = 0;
  for (let i = 0; i < P.length; i += 3) {
    const rho = Math.hypot(P[i]!, P[i + 1]!);
    if (!(Math.abs(Math.hypot(rho - R, P[i + 2]!) - rr) <= 1e-6 * (R + rr))) off++;
  }
  return off;
}

const FIELDS = ['triStart', 'stepIds', 'kinds', 'params', 'area', 'perimeter', 'exact'] as const;

/** WR1 어김(R ≥ r)과 select_outer — [R, r, select_outer] */
const BAD_WR1 = [
  [5, 1.5, false],
  [5, 1.5, true],
  [3, 3, false],
  [3, 3, true],
  [4, 1, false],
] as const;

/** TorusSurface 경계 — [R, r, select_outer, 방추형인지, 높이 부호] */
const BOUNDARY = [
  [1, 3, false, true, -1],
  [1, 3, true, true, 1],
  [3, 3, false, false, 1],
  [3.000001, 3, false, false, 1],
  [2.999999, 3, false, true, -1],
  [5, 1.5, false, false, 1],
] as const;

describe('DEGENERATE_TOROIDAL_SURFACE WR1 어김(R ≥ r — 435차)', () => {
  it.each(BAD_WR1)('R %s · r %s · select_outer %s: 같은 R·r의 TOROIDAL_SURFACE와 삼각형·면 표·경고가 같고 정점은 보통 원환 위', (R, rr, outer) => {
    const a = stepToScene(patch(R, rr, degenerate(R, rr, outer)));
    const b = stepToScene(patch(R, rr, toroidal(R, rr)));
    const ma = a.meta as unknown as StepMeta;
    const mb = b.meta as unknown as StepMeta;
    expect(ma.stats.failedFaces).toBe(0);
    expect(mb.stats.failedFaces).toBe(0);
    expect(a.warnings).toEqual(b.warnings);
    expect(a.meshes).toHaveLength(1);
    expect(b.meshes).toHaveLength(1);
    const pa = a.meshes[0]!;
    const pb = b.meshes[0]!;
    expect(pa.positions.length).toBeGreaterThan(30);
    expect(Array.from(pa.positions)).toEqual(Array.from(pb.positions));
    expect(Array.from(pa.indices!)).toEqual(Array.from(pb.indices!));
    expect(offTorus(pa.positions, R, rr)).toBe(0);
    const ta = ma.faceTables![0]!;
    const tb = mb.faceTables![0]!;
    for (const k of FIELDS) expect(Array.from(ta[k] ?? []), k).toEqual(Array.from(tb[k] ?? []));
    // 면 표 큰 반지름은 +R(레몬 쪽 −R 아님 — brep.ts는 TorusSurface.zs만 본다)
    expect(Array.from(ta.params).some((x) => Math.abs(x + R) < 1e-12)).toBe(false);
    expect(Array.from(ta.params).some((x) => Math.abs(x - R) < 1e-12)).toBe(true);
  });

  it.each(BOUNDARY)('TorusSurface(R %s, r %s, select_outer %s): 방추형 %s · 높이 부호 %s — 방추형 정의역은 R < r일 때만', (R, rr, outer, spindle, zs) => {
    const s = new TorusSurface(F, R, rr, outer);
    expect(s.zs).toBe(zs);
    expect(s.poles.length > 0).toBe(spindle);
    if (spindle) expect(s.periodV).toBe(0);
    else expect([s.v0, s.v1, s.periodV]).toEqual([0, TWO_PI, TWO_PI]);
  });
});
