/**
 * 3D 곡선(ISO 10303-42 매개변수화): 점·도함수·가장 가까운 매개변수·허용 오차에 맞춘 나눔.
 * 2D 곡선(PCURVE 안)은 z=0인 3D 곡선으로 다룬다.
 */
import { add, addScaled, cross, dist, dot, type Frame, framePoint, framePointAt, hypot3, len, lerp, scale, sub, type V3 } from './math';
import { NurbsCurve } from './nurbs';

/** 나눔 허용 오차: 현 높이(모형 단위)와 이웃 접선 사이 최대 각(라디안) */
export interface Tol {
  chord: number;
  angle: number;
}

const TWO_PI = Math.PI * 2;

/** 되짚기의 셈 칸(점 셋 · 1차 도함수 셋). 되짚는 동안 다른 되짚기가 끼어들지 않는다 */
const E1 = new Float64Array(6);
const E2 = new Float64Array(6);

/**
 * 581차: at에 세 수씩 적은 점들의 from ~ to(뺌) 가운데 p에 가장 가까운 첫 번째의 번호. limit보다 가까운 것이 없으면 -1.
 * 제곱으로 먼저 거르고, 반올림만큼 가까운 것끼리만 dist로 견준다(모두 dist로 차례로 견준 것과 같은 답)
 */
export function closest(at: Float64Array, from: number, to: number, p: V3, limit: number): number {
  const px = p[0];
  const py = p[1];
  const pz = p[2];
  const far2 = (i: number): number => {
    const x = at[i * 3]! - px;
    const y = at[i * 3 + 1]! - py;
    const z = at[i * 3 + 2]! - pz;
    return x * x + y * y + z * z;
  };
  let least = Infinity;
  for (let i = from; i < to; i++) {
    const s = far2(i);
    if (s < least) least = s;
  }
  const far = least > 1e-280 ? least * (1 + 1e-12) : Infinity;
  let best = -1;
  for (let i = from; i < to; i++) {
    if (far2(i) > far) continue;
    const d = hypot3(at[i * 3]! - px, at[i * 3 + 1]! - py, at[i * 3 + 2]! - pz);
    if (d < limit) {
      limit = d;
      best = i;
    }
  }
  return best;
}

export abstract class Curve {
  /** 매개변수 구간(무한일 수 있다) */
  t0 = -Infinity;
  t1 = Infinity;
  /** 닫힌 주기 곡선의 주기(아니면 0) */
  period = 0;
  /** 곧은 선이면 true(가운데 점이 필요 없다) */
  linear = false;

  abstract point(t: number): V3;
  /** 1차 도함수(기본: 중심 차분) */
  d1(t: number): V3 {
    const h = this.fdStep(t);
    return scale(sub(this.point(t + h), this.point(t - h)), 1 / (2 * h));
  }
  /** 점과 1차 도함수를 함께 — point·d1을 따로 부른 값과 같다(B-스플라인은 기저를 한 번만 구한다) */
  pointD1(t: number): [V3, V3] {
    return [this.point(t), this.d1(t)];
  }
  /** pointD1의 두 벡터를 out[0…5]에 */
  into(t: number, out: Float64Array): void {
    const [p, d] = this.pointD1(t);
    out[0] = p[0];
    out[1] = p[1];
    out[2] = p[2];
    out[3] = d[0];
    out[4] = d[1];
    out[5] = d[2];
  }
  /** 되짚기에 쓰려고 만든 것을 버린다(다시 쓰면 같은 값으로 다시 만든다) */
  dropCaches(): void {}
  protected fdStep(t: number): number {
    const span = Number.isFinite(this.t1 - this.t0) ? this.t1 - this.t0 : 1;
    return Math.max(1e-9, Math.abs(t) * 1e-9, span * 1e-7);
  }

  /** 주기 곡선이면 t를 [t0, t0+주기)로 */
  wrap(t: number): number {
    if (this.period > 0) {
      const r = (t - this.t0) % this.period;
      return this.t0 + (r < 0 ? r + this.period : r);
    }
    return t;
  }

  /** 초기 추정용 표본 매개변수 */
  protected seeds(): number[] {
    const a = Number.isFinite(this.t0) ? this.t0 : -1;
    const b = Number.isFinite(this.t1) ? this.t1 : 1;
    const out: number[] = [];
    const n = 32;
    for (let i = 0; i <= n; i++) out.push(a + ((b - a) * i) / n);
    return out;
  }

  /** p에 가장 가까운 곡선 매개변수(가우스-뉴턴 다듬기) */
  project(p: V3, hint?: number): number {
    let best = hint ?? NaN;
    let bestD = Number.isNaN(best) ? Infinity : dist(this.point(best), p);
    if (Number.isNaN(best) || bestD > 0) {
      for (const t of this.seeds()) {
        const d = dist(this.point(t), p);
        if (d < bestD) {
          bestD = d;
          best = t;
        }
      }
    }
    return this.refine(p, best);
  }

  protected refine(p: V3, t: number): number {
    let d = dist(this.point(t), p);
    for (let it = 0; it < 30; it++) {
      const c = this.point(t);
      const dc = this.d1(t);
      const l2 = dot(dc, dc);
      if (!(l2 > 0)) break;
      let step = dot(dc, sub(p, c)) / l2;
      let nt = t;
      let nd = d;
      for (let k = 0; k < 6; k++) {
        nt = this.clampT(t + step);
        nd = dist(this.point(nt), p);
        if (nd <= d) break;
        step *= 0.5;
      }
      if (nd > d) break;
      const moved = Math.abs(nt - t);
      t = nt;
      d = nd;
      if (moved < 1e-14 * (1 + Math.abs(t))) break;
    }
    return this.wrap(t);
  }

  protected clampT(t: number): number {
    if (this.period > 0) return t;
    return Math.min(Math.max(t, this.t0), this.t1);
  }

  /** t의 접선 d를 q 쪽에서 본 것 — 꺾인 자리는 두 쪽이 다르다(BSplineCurve) */
  side(_t: number, _q: number, d: V3): V3 {
    return d;
  }

  /** ta→tb 사이 안쪽 매개변수를 차례로 out에 넣는다(끝점 제외) */
  sample(ta: number, tb: number, tol: Tol, out: number[]): void {
    adaptive(this, ta, tb, tol, this.breaks(ta, tb), out);
  }

  /** 적응 나눔의 처음 경계(구간 안쪽) */
  protected breaks(ta: number, tb: number): number[] {
    const n = 4;
    const out: number[] = [];
    for (let i = 1; i < n; i++) out.push(ta + ((tb - ta) * i) / n);
    return out;
  }
}

/** 적응 나눔: 중간점이 현에서 벗어나거나 접선이 많이 꺾이거나 S자로 굽었으면 반으로 나눈다 */
export function adaptive(c: Curve, ta: number, tb: number, tol: Tol, seeds: number[], out: number[]): void {
  const ts = [ta, ...seeds, tb];
  let pa = c.point(ta);
  let da = c.d1(ta);
  const cosLim = Math.cos(tol.angle);
  const rec = (a: number, Pa: V3, Da: V3, b: number, Pb: V3, Db: V3, depth: number) => {
    const m = (a + b) / 2;
    const Pm = c.point(m);
    const chord = sub(Pb, Pa);
    const cl = len(chord);
    let dev: number;
    if (cl > 0) {
      const w = sub(Pm, Pa);
      dev = len(cross(w, chord)) / cl;
    } else dev = dist(Pm, Pa);
    const la = len(Da);
    const lb = len(Db);
    const bend = la > 0 && lb > 0 ? dot(Da, Db) / (la * lb) < cosLim : false;
    // 602차: S자로 굽은 토막은 가운데가 현 위이고 두 끝의 접선도 나란해, 허용 거리의 몇 배로 벌어져도 곧은 것으로 보였다. 두 끝의 기울기로 이은 3차 곡선이
    // ¼과 ¾ 자리에서 현에서 떨어지는 만큼도 본다(활처럼 한쪽으로 굽은 것은 늘 가운데가 더 멀어 달라지지 않는다)
    let wave = false;
    if (!bend && cl > 0 && la > 0 && lb > 0 && dev <= tol.chord) {
      const p = cross(Da, chord);
      const q = cross(Db, chord);
      const A = len(p) / la;
      const B = A > 0 ? dot(p, q) / (len(p) * lb) : len(q) / lb;
      wave = Math.max(Math.abs(3 * A - B), Math.abs(A - 3 * B)) * (3 / 64) > tol.chord;
    }
    if (depth < 16 && (dev > tol.chord || wave || (bend && cl > tol.chord * 0.05))) {
      const Dm = c.d1(m);
      rec(a, Pa, Da, m, Pm, Dm, depth + 1);
      out.push(m);
      rec(m, Pm, Dm, b, Pb, Db, depth + 1);
    }
  };
  for (let i = 1; i < ts.length; i++) {
    const b = ts[i]!;
    const pb = c.point(b);
    const db = c.d1(b);
    const a = ts[i - 1]!;
    rec(a, pa, c.side(a, b, da), b, pb, c.side(b, a, db), 0);
    if (i < ts.length - 1) out.push(b);
    pa = pb;
    da = db;
  }
}

export class LineCurve extends Curve {
  override linear = true;
  constructor(
    readonly o: V3,
    readonly d: V3,
  ) {
    super();
  }
  point(t: number): V3 {
    return addScaled(this.o, this.d, t);
  }
  override d1(): V3 {
    return this.d;
  }
  override project(p: V3): number {
    const l2 = dot(this.d, this.d);
    return l2 > 0 ? dot(sub(p, this.o), this.d) / l2 : 0;
  }
  override sample(): void {}
}

export class CircleCurve extends Curve {
  constructor(
    readonly f: Frame,
    readonly r: number,
  ) {
    super();
    this.t0 = 0;
    this.t1 = TWO_PI;
    this.period = TWO_PI;
  }
  point(t: number): V3 {
    return framePoint(this.f, this.r * Math.cos(t), this.r * Math.sin(t), 0);
  }
  override d1(t: number): V3 {
    // 원점이 (0,0,0)인 framePoint와 비트까지 같은 셈
    const { x, y, z } = this.f;
    const a = -this.r * Math.sin(t);
    const b = this.r * Math.cos(t);
    return [0 + x[0] * a + y[0] * b + z[0] * 0, 0 + x[1] * a + y[1] * b + z[1] * 0, 0 + x[2] * a + y[2] * b + z[2] * 0];
  }
  override into(t: number, out: Float64Array): void {
    const { x, y, z } = this.f;
    const c = Math.cos(t);
    const s = Math.sin(t);
    const a = -this.r * s;
    const b = this.r * c;
    framePointAt(this.f, b, this.r * s, 0, out, 0);
    for (let k = 0; k < 3; k++) out[k + 3] = 0 + x[k]! * a + y[k]! * b + z[k]! * 0;
  }
  override project(p: V3): number {
    const d = sub(p, this.f.o);
    const a = Math.atan2(dot(d, this.f.y), dot(d, this.f.x));
    return a < 0 ? a + TWO_PI : a;
  }
  override sample(ta: number, tb: number, tol: Tol, out: number[]): void {
    // 호는 적어도 두 토막: 처진 높이가 허용 오차보다 작은 짧은 호도 현 하나로 접으면, 같은 두 꼭짓점을 잇는 직선 모서리와
    // 겹쳐 활꼴 면(호 + 현)의 고리가 넓이 0이 되어 삼각화에 실패한다(가운데 점 하나로 얇은 삼각형이 남는다)
    const n = Math.max(2, arcSegments(this.r, Math.abs(tb - ta), tol));
    for (let i = 1; i < n; i++) out.push(ta + ((tb - ta) * i) / n);
  }
}

/** 반지름 r 호(중심각 sweep)를 나눌 토막 수 */
export function arcSegments(r: number, sweep: number, tol: Tol): number {
  let step = tol.angle;
  if (r > tol.chord) step = Math.min(step, 2 * Math.acos(1 - tol.chord / r));
  return Math.max(1, Math.min(4096, Math.ceil(sweep / Math.max(step, 1e-4) - 1e-9)));
}

export class EllipseCurve extends Curve {
  constructor(
    readonly f: Frame,
    readonly a: number,
    readonly b: number,
  ) {
    super();
    this.t0 = 0;
    this.t1 = TWO_PI;
    this.period = TWO_PI;
  }
  point(t: number): V3 {
    return framePoint(this.f, this.a * Math.cos(t), this.b * Math.sin(t), 0);
  }
  override d1(t: number): V3 {
    return add(scale(this.f.x, -this.a * Math.sin(t)), scale(this.f.y, this.b * Math.cos(t)));
  }
  override project(p: V3): number {
    const d = sub(p, this.f.o);
    const t = Math.atan2(dot(d, this.f.y) / (this.b || 1), dot(d, this.f.x) / (this.a || 1));
    return this.refine(p, t < 0 ? t + TWO_PI : t);
  }
  protected override breaks(ta: number, tb: number): number[] {
    const n = Math.max(2, Math.ceil(Math.abs(tb - ta) / (Math.PI / 4)));
    const out: number[] = [];
    for (let i = 1; i < n; i++) out.push(ta + ((tb - ta) * i) / n);
    return out;
  }
}

export class ParabolaCurve extends Curve {
  constructor(
    readonly f: Frame,
    readonly focal: number,
  ) {
    super();
  }
  point(t: number): V3 {
    return framePoint(this.f, this.focal * t * t, 2 * this.focal * t, 0);
  }
  override project(p: V3, hint?: number): number {
    const t = hint ?? dot(sub(p, this.f.o), this.f.y) / (2 * this.focal || 1);
    return this.refine(p, t);
  }
}

export class HyperbolaCurve extends Curve {
  constructor(
    readonly f: Frame,
    readonly a: number,
    readonly b: number,
  ) {
    super();
  }
  point(t: number): V3 {
    return framePoint(this.f, this.a * Math.cosh(t), this.b * Math.sinh(t), 0);
  }
  override project(p: V3, hint?: number): number {
    const t = hint ?? Math.asinh(dot(sub(p, this.f.o), this.f.y) / (this.b || 1));
    return this.refine(p, t);
  }
}

export class PolylineCurve extends Curve {
  override linear = false;
  constructor(readonly pts: V3[]) {
    super();
    this.t0 = 0;
    this.t1 = Math.max(0, pts.length - 1);
  }
  point(t: number): V3 {
    const n = this.pts.length;
    if (n === 0) return [0, 0, 0];
    if (n === 1) return this.pts[0]!;
    const i = Math.min(n - 2, Math.max(0, Math.floor(t)));
    return lerp(this.pts[i]!, this.pts[i + 1]!, t - i);
  }
  override d1(t: number): V3 {
    const n = this.pts.length;
    if (n < 2) return [0, 0, 0];
    const i = Math.min(n - 2, Math.max(0, Math.floor(t)));
    return sub(this.pts[i + 1]!, this.pts[i]!);
  }
  override project(p: V3): number {
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i + 1 < this.pts.length; i++) {
      const a = this.pts[i]!;
      const d = sub(this.pts[i + 1]!, a);
      const l2 = dot(d, d);
      const s = l2 > 0 ? Math.min(1, Math.max(0, dot(sub(p, a), d) / l2)) : 0;
      const q = addScaled(a, d, s);
      const dd = dist(q, p);
      if (dd < bestD) {
        bestD = dd;
        best = i + s;
      }
    }
    return best;
  }
  override sample(ta: number, tb: number, _tol: Tol, out: number[]): void {
    if (tb > ta) for (let k = Math.floor(ta) + 1; k < tb; k++) out.push(k);
    else for (let k = Math.ceil(ta) - 1; k > tb; k--) out.push(k);
  }
}

export class BSplineCurve extends Curve {
  readonly bp: number[];
  private seedCache: number[] | null = null;
  /** 씨앗의 점들(셋씩): 접어 잰 것과, 닫힌 곡선에서 그대로 잰 것. 되짚기가 잦은 곡선만 들고 있는다(asked) */
  private spotsAt: Float64Array | null = null;
  private rawAt: Float64Array | null = null;
  private asked = 0;
  private sharpCache: number[] | null = null;
  constructor(readonly nc: NurbsCurve) {
    super();
    this.t0 = nc.t0;
    this.t1 = nc.t1;
    this.bp = nc.breakpoints();
    // 닫힌 곡선(시작점 = 끝점)은 주기로 다룬다
    const a = nc.point(this.t0);
    const b = nc.point(this.t1);
    const size = this.size();
    if (dist(a, b) <= Math.max(1e-9, size * 1e-9)) this.period = this.t1 - this.t0;
    // 조절점이 한 직선 위면 곧은 선(B-스플라인으로 쓴 직선 모서리)
    if (!this.period && collinear(nc, size)) this.linear = true;
  }
  private size(): number {
    const mn = [Infinity, Infinity, Infinity];
    const mx = [-Infinity, -Infinity, -Infinity];
    const cw = this.nc.cw;
    for (let i = 0; i < cw.length; i += 4) {
      const w = cw[i + 3]! || 1;
      for (let k = 0; k < 3; k++) {
        const v = cw[i + k]! / w;
        mn[k] = Math.min(mn[k]!, v);
        mx[k] = Math.max(mx[k]!, v);
      }
    }
    return Math.hypot(mx[0]! - mn[0]!, mx[1]! - mn[1]!, mx[2]! - mn[2]!);
  }
  point(t: number): V3 {
    return this.nc.point(this.wrap(t));
  }
  override d1(t: number): V3 {
    return this.nc.evalDerivs(this.wrap(t), 1)[1]!;
  }
  override pointD1(t: number): [V3, V3] {
    // 점은 evalDerivs(t, 0)과 같은 계산(기저 값·합이 도함수 차수와 무관)
    const r = this.nc.evalDerivs(this.wrap(t), 1);
    return [r[0]!, r[1]!];
  }
  override into(t: number, out: Float64Array): void {
    this.nc.into(this.wrap(t), out);
  }
  override dropCaches(): void {
    this.seedCache = null;
    this.spotsAt = this.rawAt = null;
    this.asked = 0;
  }
  /** 씨앗마다의 점. raw면 매개변수를 접지 않고 잰다(접으면 반올림만큼 다른 자리다) */
  private spots(raw: boolean): Float64Array {
    raw &&= this.period > 0;
    const known = raw ? this.rawAt : this.spotsAt;
    if (known) return known;
    const ts = this.seeds();
    const at = new Float64Array(ts.length * 3);
    for (let i = 0; i < ts.length; i++) at.set(raw ? this.nc.point(ts[i]!) : this.point(ts[i]!), i * 3);
    // 모서리 곡선은 끝점 두엇만 되짚고 만다: 그런 것까지 들고 있으면 모서리가 많은 파일에서 메모리만 쓴다
    if (++this.asked > 4) {
      if (raw) this.rawAt = at;
      else this.spotsAt = at;
    }
    return at;
  }
  /**
   * 581차: Curve.refine과 비트까지 같은 셈. 걸음을 재며 구한 점과 접선을 다음 걸음에 그대로 써 곡선을 한 번씩만 잰다(전에는 걸음마다 세 번)
   */
  protected override refine(p: V3, t: number): number {
    const { nc, period } = this;
    let a = E1;
    let b = E2;
    nc.into(this.wrap(t), a);
    let d = hypot3(a[0]! - p[0], a[1]! - p[1], a[2]! - p[2]);
    for (let it = 0; it < 30; it++) {
      const dx = a[3]!;
      const dy = a[4]!;
      const dz = a[5]!;
      const l2 = dx * dx + dy * dy + dz * dz;
      if (!(l2 > 0)) break;
      let step = (dx * (p[0] - a[0]!) + dy * (p[1] - a[1]!) + dz * (p[2] - a[2]!)) / l2;
      let nt = t;
      let nd = d;
      for (let k = 0; k < 6; k++) {
        nt = period > 0 ? t + step : Math.min(Math.max(t + step, this.t0), this.t1);
        nc.into(this.wrap(nt), b);
        nd = hypot3(b[0]! - p[0], b[1]! - p[1], b[2]! - p[2]);
        if (nd <= d) break;
        step *= 0.5;
      }
      if (nd > d) break;
      const moved = Math.abs(nt - t);
      t = nt;
      d = nd;
      const c = a;
      a = b;
      b = c;
      if (moved < 1e-14 * (1 + Math.abs(t))) break;
    }
    return this.wrap(t);
  }
  /**
   * 562차: 두 쪽 접선이 2° 넘게 다른 매듭(겹수가 차수 이상인 안쪽 매듭, 닫힌 곡선은 이음점도)에서 나눈 토막의 경계 — 그런 자리가 없으면 빈 목록
   */
  sharp(): number[] {
    if (this.sharpCache) return this.sharpCache;
    const joints = this.nc.basis.joints();
    const ends = [this.t0, ...joints, this.t1];
    /** ends[i] 바로 앞과 ends[j] 바로 뒤(매듭에서 이웃 토막의 1e-7만큼 비켜 잰다)의 접선이 다른지 */
    const turned = (i: number, j: number): boolean => {
      const f = this.nc.evalDerivs(ends[i]! - (ends[i]! - ends[i - 1]!) * 1e-7, 1)[1]!;
      const g = this.nc.evalDerivs(ends[j]! + (ends[j + 1]! - ends[j]!) * 1e-7, 1)[1]!;
      return dot(f, g) < 0.9994 * len(f) * len(g);
    };
    const out = joints.filter((_, i) => turned(i + 1, i + 1));
    if (out.length || (this.period > 0 && turned(ends.length - 1, 0))) {
      out.unshift(this.t0);
      out.push(this.t1);
    }
    return (this.sharpCache = out);
  }
  /**
   * 562차: 꺾인 곡선은 이웃 토막에서도 찾아 가까운 쪽을 고른다. 90°보다 크게 꺾인 자리 곁의 점은 반대쪽 토막에도 가까운 자리(국소 최소)가 있어, 가장 가까운
   * 씨앗이 꺾인 매듭이면 거기서 뒤쪽 토막으로만 내려가 멈췄다 — 곡선 위의 점이 0.4 mm 떨어진 자리로 되짚혀, 그 곡선을 민 면의 경계 고리가 매개변수
   * 공간에서 스스로 엇갈리고 접힌 삼각형을 끝없이 나눴다(면 하나에 37만 개)
   */
  override project(p: V3, hint?: number): number {
    let from = hint ?? NaN;
    const near = Number.isNaN(from) ? Infinity : dist(this.point(from), p);
    if (near > 0) {
      const i = closest(this.spots(false), 0, this.seeds().length, p, near);
      if (i >= 0) from = this.seeds()[i]!;
    }
    const t = this.refine(p, from);
    const cuts = this.sharp();
    if (!cuts.length) return t;
    let best = t;
    let bestD = dist(this.point(t), p);
    const n = cuts.length - 1;
    let k = 0;
    while (k < n - 1 && cuts[k + 1]! <= t) k++;
    for (const j of [k - 1, k, k + 1]) {
      if (!(bestD > 0)) break;
      const i = this.period > 0 ? (j + n) % n : j;
      if (i < 0 || i >= n) continue;
      const s = this.refineIn(p, cuts[i]!, cuts[i + 1]!);
      const d = dist(this.point(s), p);
      if (d < bestD) {
        bestD = d;
        best = s;
      }
    }
    return best;
  }
  /** 562차: 꺾인 매듭을 뒤쪽 토막의 접선으로만 재서, 앞쪽 토막이 매듭에 닿는 곳을 현 높이의 5%까지 거듭 나눴다 */
  override side(t: number, q: number, d: V3): V3 {
    return this.sharp().includes(this.wrap(t)) ? this.d1(t + (q - t) * 1e-7) : d;
  }
  /** 토막 [lo, hi] 안에서만 다듬는다(끝의 접선은 토막 쪽 것) */
  private refineIn(p: V3, lo: number, hi: number): number {
    const { nc } = this;
    const ts = this.seeds();
    let i0 = 0;
    while (i0 < ts.length && ts[i0]! < lo) i0++;
    let i1 = i0;
    while (i1 < ts.length && !(ts[i1]! > hi)) i1++;
    const i = closest(this.spots(true), i0, i1, p, Infinity);
    let t = i < 0 ? lo : ts[i]!;
    const rim = hi - (hi - lo) * 1e-9;
    let a = E1;
    let b = E2;
    nc.into(t, a);
    let d = i < 0 ? Infinity : hypot3(a[0]! - p[0], a[1]! - p[1], a[2]! - p[2]);
    for (let it = 0; it < 30; it++) {
      const x = a[0]!;
      const y = a[1]!;
      const z = a[2]!;
      if (t > rim) nc.into(rim, a);
      const dx = a[3]!;
      const dy = a[4]!;
      const dz = a[5]!;
      const l2 = dx * dx + dy * dy + dz * dz;
      if (!(l2 > 0)) break;
      let step = (dx * (p[0] - x) + dy * (p[1] - y) + dz * (p[2] - z)) / l2;
      let nt = t;
      let nd = d;
      for (let k = 0; k < 6; k++) {
        nt = Math.min(hi, Math.max(lo, t + step));
        nc.into(nt, b);
        nd = hypot3(b[0]! - p[0], b[1]! - p[1], b[2]! - p[2]);
        if (nd <= d) break;
        step *= 0.5;
      }
      if (nd > d) break;
      const moved = Math.abs(nt - t);
      t = nt;
      d = nd;
      const c = a;
      a = b;
      b = c;
      if (moved < 1e-14 * (1 + Math.abs(t))) break;
    }
    return t;
  }
  protected override seeds(): number[] {
    if (this.seedCache) return this.seedCache;
    const out: number[] = [];
    const per = Math.max(2, Math.min(8, this.nc.basis.p * 2));
    for (let i = 0; i + 1 < this.bp.length; i++) {
      const a = this.bp[i]!;
      const b = this.bp[i + 1]!;
      for (let k = 0; k < per; k++) out.push(a + ((b - a) * k) / per);
    }
    out.push(this.t1);
    return (this.seedCache = out);
  }
  protected override breaks(ta: number, tb: number): number[] {
    const out: number[] = [];
    const lo = Math.min(ta, tb);
    const hi = Math.max(ta, tb);
    const P = this.period;
    const shifts = P > 0 ? [-P, 0, P, 2 * P] : [0];
    const per = Math.max(1, Math.min(4, this.nc.basis.p));
    const bps: number[] = [];
    for (const s of shifts) for (const k of this.bp) bps.push(k + s);
    bps.sort((x, y) => x - y);
    for (let i = 0; i + 1 < bps.length; i++) {
      const a = bps[i]!;
      const b = bps[i + 1]!;
      if (b <= a) continue;
      for (let k = 0; k < per; k++) {
        const t = a + ((b - a) * k) / per;
        if (t > lo + 1e-12 * (hi - lo + 1) && t < hi - 1e-12 * (hi - lo + 1)) out.push(t);
      }
    }
    const uniq = [...new Set(out)].sort((x, y) => x - y);
    return tb >= ta ? uniq : uniq.reverse();
  }
}

function collinear(nc: NurbsCurve, size: number): boolean {
  const cw = nc.cw;
  const n = cw.length / 4;
  if (n < 2) return false;
  const P = (i: number): V3 => {
    const w = cw[i * 4 + 3]! || 1;
    return [cw[i * 4]! / w, cw[i * 4 + 1]! / w, cw[i * 4 + 2]! / w];
  };
  const a = P(0);
  const b = P(n - 1);
  const d = sub(b, a);
  const l = len(d);
  if (!(l > 0)) return false;
  const eps = Math.max(1e-12, size * 1e-9);
  for (let i = 1; i < n - 1; i++) {
    const q = sub(P(i), a);
    if (len(cross(q, d)) / l > eps) return false;
    // 끝점 밖으로 되돌아가지 않아야 한다
    const t = dot(q, d) / (l * l);
    if (t < -1e-9 || t > 1 + 1e-9) return false;
  }
  return true;
}

/** 2D 곡선을 곡면 위에 올린 곡선(PCURVE) */
export class SurfaceMappedCurve extends Curve {
  constructor(
    readonly c2: Curve,
    readonly surf: { point(u: number, v: number): V3 },
  ) {
    super();
    this.t0 = c2.t0;
    this.t1 = c2.t1;
    this.period = c2.period;
  }
  point(t: number): V3 {
    const q = this.c2.point(t);
    return this.surf.point(q[0], q[1]);
  }
  protected override seeds(): number[] {
    const a = Number.isFinite(this.t0) ? this.t0 : -1;
    const b = Number.isFinite(this.t1) ? this.t1 : 1;
    const out: number[] = [];
    for (let i = 0; i <= 64; i++) out.push(a + ((b - a) * i) / 64);
    return out;
  }
  protected override breaks(ta: number, tb: number): number[] {
    const out: number[] = [];
    for (let i = 1; i < 8; i++) out.push(ta + ((tb - ta) * i) / 8);
    return out;
  }
}

/** 매개변수 구간을 [0,1]로 다시 매긴 곡선 조각(잘린 곡선·복합 곡선 토막) */
export class TrimmedCurve extends Curve {
  constructor(
    readonly basis: Curve,
    readonly ta: number,
    readonly tb: number,
  ) {
    super();
    this.t0 = 0;
    this.t1 = 1;
    this.linear = basis.linear;
  }
  point(s: number): V3 {
    return this.basis.point(this.ta + (this.tb - this.ta) * s);
  }
  override d1(s: number): V3 {
    return scale(this.basis.d1(this.ta + (this.tb - this.ta) * s), this.tb - this.ta);
  }
  override pointD1(s: number): [V3, V3] {
    const [p, d] = this.basis.pointD1(this.ta + (this.tb - this.ta) * s);
    return [p, scale(d, this.tb - this.ta)];
  }
  override into(s: number, out: Float64Array): void {
    this.basis.into(this.ta + (this.tb - this.ta) * s, out);
    const k = this.tb - this.ta;
    for (let i = 3; i < 6; i++) out[i]! *= k;
  }
  override dropCaches(): void {
    this.basis.dropCaches();
  }
  override sample(sa: number, sb: number, tol: Tol, out: number[]): void {
    const tmp: number[] = [];
    const k = this.tb - this.ta;
    if (k === 0) return;
    this.basis.sample(this.ta + k * sa, this.ta + k * sb, tol, tmp);
    for (const t of tmp) out.push((t - this.ta) / k);
  }
  override project(p: V3, hint?: number): number {
    const k = this.tb - this.ta;
    if (k === 0) return 0;
    const t = this.basis.project(p, hint === undefined ? undefined : this.ta + k * hint);
    let s = (t - this.ta) / k;
    if (this.basis.period > 0) {
      // 주기 곡선: [0,1]에 가장 가까운 대표값
      const P = this.basis.period / Math.abs(k);
      s -= Math.floor(s / P) * P;
      if (s > 1 && P - s < s - 1) s -= P;
    }
    return s;
  }
}

/** 복합 곡선: 토막 k가 매개변수 [k, k+1] */
export class CompositeCurve extends Curve {
  constructor(readonly segs: Curve[]) {
    super();
    this.t0 = 0;
    this.t1 = segs.length;
    if (segs.length && dist(segs[0]!.point(0), segs[segs.length - 1]!.point(1)) < 1e-9) this.period = segs.length;
  }
  private at(t: number): [Curve, number] {
    const n = this.segs.length;
    const k = Math.min(n - 1, Math.max(0, Math.floor(t)));
    return [this.segs[k]!, t - k];
  }
  point(t: number): V3 {
    const [c, s] = this.at(this.period > 0 && t > this.t1 ? t - this.period : t);
    return c.point(s);
  }
  override d1(t: number): V3 {
    const [c, s] = this.at(this.period > 0 && t > this.t1 ? t - this.period : t);
    return c.d1(s);
  }
  override pointD1(t: number): [V3, V3] {
    const [c, s] = this.at(this.period > 0 && t > this.t1 ? t - this.period : t);
    return c.pointD1(s);
  }
  override into(t: number, out: Float64Array): void {
    const [c, s] = this.at(this.period > 0 && t > this.t1 ? t - this.period : t);
    c.into(s, out);
  }
  override dropCaches(): void {
    for (const c of this.segs) c.dropCaches();
  }
  override project(p: V3): number {
    let best = 0;
    let bestD = Infinity;
    for (let k = 0; k < this.segs.length; k++) {
      const s = Math.min(1, Math.max(0, this.segs[k]!.project(p)));
      const d = dist(this.segs[k]!.point(s), p);
      if (d < bestD) {
        bestD = d;
        best = k + s;
      }
    }
    return best;
  }
  override sample(ta: number, tb: number, tol: Tol, out: number[]): void {
    const dir = tb >= ta ? 1 : -1;
    const lo = Math.min(ta, tb);
    const hi = Math.max(ta, tb);
    const ks: number[] = [];
    for (let k = Math.floor(lo); k < Math.ceil(hi); k++) ks.push(k);
    if (dir < 0) ks.reverse();
    for (const k of ks) {
      const a = Math.max(lo, k) - k;
      const b = Math.min(hi, k + 1) - k;
      const tmp: number[] = [];
      const seg = this.segs[((k % this.segs.length) + this.segs.length) % this.segs.length]!;
      if (dir > 0) seg.sample(a, b, tol, tmp);
      else seg.sample(b, a, tol, tmp);
      for (const s of tmp) out.push(k + s);
      const end = dir > 0 ? k + 1 : k;
      if (end > lo && end < hi) out.push(end);
    }
  }
}

/** 3D 꺾은선 길이 */
export function polylineLength(pts: V3[]): number {
  let s = 0;
  for (let i = 1; i < pts.length; i++) s += dist(pts[i - 1]!, pts[i]!);
  return s;
}
