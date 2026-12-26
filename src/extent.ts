/**
 * 602차: 부품의 실제 크기를 재는 데 쓰는 상자. 허용 거리는 부품 크기의 몫(보통 1/1000)인데, 꼭짓점만 두르면 이음선에만 꼭짓점이 있는
 * 고리 · 원판 · 공의 크기가 몇십 분의 일로 재여 그만큼 잘게 나뉜다.
 * - 모서리: 원과 타원은 식으로, 나머지는 곡선을 성기게 나눈 점으로(크기의 0.3% 안).
 * - 면: 곧은 선이 지나는 면(평면 · 원기둥 · 원뿔 · 민 면)은 경계의 볼록 껍질 안이라 모서리로 넉넉하다. 볼록하게 부풀 수 있는 면만
 *   곡면 전체를 품는 상자(surfaceReach)를 보고, 그것이 부품의 상자를 넘을 때만 면을 성기게 나눠 잰다(brep.ts partSize).
 */
import { BSplineCurve, CircleCurve, type Curve, EllipseCurve } from './curves';
import type { V3 } from './math';
import { BSplineSurface, ConeSurface, CylinderSurface, ExtrusionSurface, OffsetSurface, RevolutionSurface, SphereSurface, type Surface, TorusSurface } from './surfaces';

export class Extent {
  constructor(
    readonly lo: V3 = [Infinity, Infinity, Infinity],
    readonly hi: V3 = [-Infinity, -Infinity, -Infinity],
  ) {}
  add(x: number, y: number, z: number): void {
    const { lo, hi } = this;
    if (x < lo[0]) lo[0] = x;
    if (x > hi[0]) hi[0] = x;
    if (y < lo[1]) lo[1] = y;
    if (y > hi[1]) hi[1] = y;
    if (z < lo[2]) lo[2] = z;
    if (z > hi[2]) hi[2] = z;
  }
  /** 대각선(빈 상자면 0) */
  size(): number {
    const { lo, hi } = this;
    return Number.isFinite(lo[0]) ? Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) : 0;
  }
  /** o까지 품었을 때의 대각선 */
  sizeWith(o: Extent): number {
    let s = 0;
    for (let k = 0; k < 3; k++) s += Math.max(0, Math.max(this.hi[k]!, o.hi[k]!) - Math.min(this.lo[k]!, o.lo[k]!)) ** 2;
    return Math.sqrt(s);
  }
}

/** 조절점(동차 좌표 넷씩)을 품는 상자 — 무게가 모두 양수일 때만 곡선 · 곡면이 그 안이다 */
function hull(cw: Float64Array): Extent | null {
  const b = new Extent();
  for (let i = 0; i < cw.length; i += 4) {
    const w = cw[i + 3]!;
    if (!(w > 0)) return null;
    b.add(cw[i]! / w, cw[i + 1]! / w, cw[i + 2]! / w);
  }
  return b;
}

/** 중심 o에서 두 축 x · y로 a · b만큼 도는 타원 전체의 상자 */
const oval = (o: V3, x: V3, y: V3, a: number, b: number): Extent => {
  const h = [0, 1, 2].map((k) => Math.hypot(a * x[k]!, b * y[k]!));
  return new Extent([o[0] - h[0]!, o[1] - h[1]!, o[2] - h[2]!], [o[0] + h[0]!, o[1] + h[1]!, o[2] + h[2]!]);
};

/** 곡선 전체를 품는 상자(모르면 null) */
export function curveReach(c: Curve): Extent | null {
  if (c instanceof CircleCurve) return oval(c.f.o, c.f.x, c.f.y, c.r, c.r);
  if (c instanceof EllipseCurve) return oval(c.f.o, c.f.x, c.f.y, c.a, c.b);
  return c instanceof BSplineCurve ? hull(c.nc.cw) : null;
}

/** 곡선의 t1 → t2 토막을 box에 넣는다(두 끝은 꼭짓점이라 이미 들었다). chord: 식이 없는 곡선을 나눌 현 높이 */
export function growCurve(c: Curve, t1: number, t2: number, box: Extent, chord: number): void {
  const [a, b] = t1 < t2 ? [t1, t2] : [t2, t1];
  const put = (t: number): void => {
    const p = c.point(t);
    box.add(p[0], p[1], p[2]);
  };
  if (c instanceof CircleCurve || c instanceof EllipseCurve) {
    const [ra, rb] = c instanceof CircleCurve ? [c.r, c.r] : [c.a, c.b];
    for (let k = 0; k < 3; k++) {
      const top = Math.atan2(rb * c.f.y[k]!, ra * c.f.x[k]!);
      for (let t = a + ((((top - a) % Math.PI) + Math.PI) % Math.PI); t < b; t += Math.PI) put(t);
    }
    return;
  }
  const ts: number[] = [];
  c.sample(a, b, { chord, angle: Math.PI / 6 }, ts);
  for (const t of ts) put(t);
}

/** 곡면이 경계의 볼록 껍질을 넘어 부풀 수 있으면 곡면 전체를 품는 상자('넓음': 모름), 넘지 않으면 null */
export function surfaceReach(s: Surface): Extent | '넓음' | null {
  if (s.planar || s instanceof CylinderSurface || s instanceof ConeSurface || s instanceof ExtrusionSurface) return null;
  if (s instanceof SphereSurface) return new Extent([s.f.o[0] - s.r, s.f.o[1] - s.r, s.f.o[2] - s.r], [s.f.o[0] + s.r, s.f.o[1] + s.r, s.f.o[2] + s.r]);
  if (s instanceof TorusSurface) {
    const b = oval(s.f.o, s.f.x, s.f.y, s.R, s.R);
    return new Extent([b.lo[0] - s.r, b.lo[1] - s.r, b.lo[2] - s.r], [b.hi[0] + s.r, b.hi[1] + s.r, b.hi[2] + s.r]);
  }
  if (s instanceof BSplineSurface) return s.flat ? null : (hull(s.ns.cw) ?? '넓음');
  if (s instanceof RevolutionSurface) return s.flat || s.c.linear ? null : '넓음';
  if (s instanceof OffsetSurface) {
    const b = surfaceReach(s.base);
    if (!(b instanceof Extent)) return b;
    const d = Math.abs(s.d);
    return new Extent([b.lo[0] - d, b.lo[1] - d, b.lo[2] - d], [b.hi[0] + d, b.hi[1] + d, b.hi[2] + d]);
  }
  return s.kind === 'plane' ? null : '넓음';
}
