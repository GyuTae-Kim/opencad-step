/**
 * 곡면(ISO 10303-42 매개변수화): 점·편도함수·법선·점에서 (u,v) 되짚기·주기·극점.
 * 해석 곡면은 닫힌 식으로 되짚고, 그 밖의 곡면은 격자 추정 + 가우스-뉴턴으로 되짚는다.
 */
import type { Curve } from './curves';
import { BSplineCurve, CompositeCurve, LineCurve, PolylineCurve } from './curves';
import { add, addScaled, cross, dist, dist2, dot, type Frame, framePoint, framePointAt, hypot3, len, normalize, scale, sub, type V3 } from './math';
import type { Basis, NurbsSurface } from './nurbs';

const TWO_PI = Math.PI * 2;
const HALF_PI = Math.PI / 2;

/** 되짚기의 셈 칸(점 · ∂u · ∂v). 되짚는 동안 다른 되짚기가 끼어들지 않는다 */
const G1 = new Float64Array(9);
const G2 = new Float64Array(9);
/** 쓸린 곡선의 점과 접선 */
const C6 = new Float64Array(6);
/** 법선의 셈 칸(점 · ∂u · ∂v)과 답 */
const G3 = new Float64Array(9);
const N3 = new Float64Array(3);
/** 곡선을 훑어 다시 찾을 때의 칸 수 */
const SWEEP = 64;

/** 극선: fixed 차원이 value일 때 다른 매개변수가 무엇이든 한 점 */
export interface Pole {
  fixed: 0 | 1;
  value: number;
}

export abstract class Surface {
  abstract readonly kind: string;
  periodU = 0;
  periodV = 0;
  u0 = -Infinity;
  u1 = Infinity;
  v0 = -Infinity;
  v1 = Infinity;
  planar = false;
  /**
   * 곡면이 선·점·원으로 무너져 넓이가 없음(ISO 10303-42 4.5.57 surface IP1 「넓이가 0이 아님」 밖 — 420차). 면 쪽(brep.ts)이 삼각화하기 전에
   * 「곡면 X을(를) 읽지 못함」으로 센다
   */
  collapsed = false;
  /**
   * 424차: 곡면이 꺾이는(C0 — 매개변수화의 미분이 끊기는) u 값. 꺾은선을 민 돌출 곡면의 꼭짓점 선이 그렇다 — 곧은 경계 현이 그 선을
   * 가로지르면 매개변수 공간에서 꺾인 선인데 고리가 두 끝점만 두어, 다듬기가 그 현 위에 넣은 점이 면 밖에 놓였다. 고리를 매개변수
   * 공간으로 옮길 때(tessellate.ts mapLoop) 가로지르는 점을 넣는다
   */
  foldsU: number[] = [];
  /**
   * 428차: foldsU의 v 판 — 회전 곡면은 쓸린 곡선의 매개변수가 v라 곡선이 꺾이는 값(curveFolds)에서 곡면이 v = 그 값인 원을 따라 꺾인다.
   * 다듬기(tessellate.ts faceMetric·refineMesh)가 꺾임 선을 걸쳐 법선 회전율을 재거나 걸친 모서리를 가운데에서 나누지 않게 쓴다
   */
  foldsV: number[] = [];
  /** 562차: 곡률이 끊기는(C2가 아닌) u 값과 v 값(투영도가 윤곽선을 거기서 나눈다 — 접선이 이어져도 윤곽선은 꺾인다) */
  breaks(): [readonly number[], readonly number[]] {
    return [this.foldsU, this.foldsV];
  }
  poles: Pole[] = [];
  /** 안쪽 나눔에서 한 모서리가 넘지 말아야 할 매개변수 간격 */
  maxStepU = Infinity;
  maxStepV = Infinity;
  /** 되짚기 결과를 받아들이는 거리(이보다 멀면 격자에서 다시 찾는다) */
  projTol = 1e-6;

  /** 3D 현 a→b가 꺾임 선 u = uk를 가로지르는 점(현 위 비율 t, 그 점의 v) — 현이 그 선에서 lim보다 멀거나 끝점 밖이면 null(foldsU가 있는 곡면만) */
  foldCross(_uk: number, _a: V3, _b: V3, _lim: number): { t: number; v: number; p: V3 } | null {
    return null;
  }

  abstract point(u: number, v: number): V3;
  /** point(u, v)를 out[i…i+2]에(583차 — 삼각형을 나누는 셈이 점마다 배열을 만들지 않게. 다시 적은 것은 비트까지 같은 셈이다) */
  pointAt(u: number, v: number, out: Float64Array, i: number): void {
    const p = this.point(u, v);
    out[i] = p[0];
    out[i + 1] = p[1];
    out[i + 2] = p[2];
  }
  /** normal(u, v)를 out[i…i+2]에 */
  normalAt(u: number, v: number, out: Float64Array, i: number): void {
    const n = this.normal(u, v);
    out[i] = n[0];
    out[i + 1] = n[1];
    out[i + 2] = n[2];
  }

  /** [점, ∂u, ∂v] (기본: 중심 차분) */
  derivs(u: number, v: number): [V3, V3, V3] {
    const hu = this.fd(u, this.u0, this.u1);
    const hv = this.fd(v, this.v0, this.v1);
    const p = this.point(u, v);
    const du = scale(sub(this.point(u + hu, v), this.point(u - hu, v)), 1 / (2 * hu));
    const dv = scale(sub(this.point(u, v + hv), this.point(u, v - hv)), 1 / (2 * hv));
    return [p, du, dv];
  }
  /** derivs의 세 벡터를 out[0…8]에(581차 — 되짚기가 걸음마다 배열을 만들지 않게) */
  into(u: number, v: number, out: Float64Array): void {
    const r = this.derivs(u, v);
    for (let k = 0; k < 3; k++) {
      const w = r[k]!;
      out[k * 3] = w[0];
      out[k * 3 + 1] = w[1];
      out[k * 3 + 2] = w[2];
    }
  }
  private fd(t: number, a: number, b: number): number {
    const span = Number.isFinite(b - a) ? b - a : 1;
    return Math.max(1e-9, Math.abs(t) * 1e-9, span * 1e-6);
  }

  /** 2차 편도함수 [∂uu, ∂uv, ∂vv] (기본: 1차 편도함수의 중심 차분) */
  hess(u: number, v: number): [V3, V3, V3] {
    const hu = this.fd(u, this.u0, this.u1);
    const hv = this.fd(v, this.v0, this.v1);
    const [, au, av] = this.derivs(u + hu, v);
    const [, bu, bv] = this.derivs(u - hu, v);
    const [, , cv] = this.derivs(u, v + hv);
    const [, , dv] = this.derivs(u, v - hv);
    return [scale(sub(au, bu), 1 / (2 * hu)), scale(sub(av, bv), 1 / (2 * hu)), scale(sub(cv, dv), 1 / (2 * hv))];
  }

  /** [점, ∂u, ∂v, ∂uu, ∂uv, ∂vv] */
  derivs2(u: number, v: number): [V3, V3, V3, V3, V3, V3] {
    const [p, du, dv] = this.derivs(u, v);
    const [uu, uv, vv] = this.hess(u, v);
    return [p, du, dv, uu, uv, vv];
  }

  /** derivs2의 여섯 벡터를 out[0…17]에(586차 — 질량 속성 적분이 점마다 배열을 만들지 않게) */
  into2(u: number, v: number, out: Float64Array): void {
    const r = this.derivs2(u, v);
    for (let k = 0; k < 6; k++) for (let i = 0; i < 3; i++) out[k * 3 + i] = r[k]![i]!;
  }

  /**
   * 단위 법선(∂u×∂v 방향). 특이점이면 안쪽으로 조금 옮겨서. 두 미분이 나란하거나 한쪽이 다른 쪽의 1e-9배 아래면(극선 — 한 변이 한 점으로
   * 모인 B-스플라인의 그 변 등) 특이점이다: 모인 변의 조절점이 반올림만큼 어긋나 그 변을 따라가는 미분이 0이 아니라 잡음(1e-14)이면
   * 외적 방향도 잡음이라 법선이 곡면과 거의 수직으로 나왔다(67차 표본 — 극점 정점 법선)
   */
  normal(u: number, v: number): V3 {
    this.crossAt(u, v, N3, 0);
    return [N3[0]!, N3[1]!, N3[2]!];
  }
  /** 두 미분의 외적으로 구한 단위 법선을 out[i…i+2]에 */
  protected crossAt(u: number, v: number, out: Float64Array, i: number): void {
    this.into(u, v, G3);
    const ux = G3[3]!;
    const uy = G3[4]!;
    const uz = G3[5]!;
    const vx = G3[6]!;
    const vy = G3[7]!;
    const vz = G3[8]!;
    const x = uy * vz - uz * vy;
    const y = uz * vx - ux * vz;
    const z = ux * vy - uy * vx;
    const l = hypot3(x, y, z);
    if (regular(l, hypot3(ux, uy, uz), hypot3(vx, vy, vz))) {
      const k = 1 / l;
      out[i] = x * k;
      out[i + 1] = y * k;
      out[i + 2] = z * k;
      return;
    }
    const n = this.normalNear(u, v);
    out[i] = n[0];
    out[i + 1] = n[1];
    out[i + 2] = n[2];
  }
  /** 특이점의 법선: 정의역 안쪽으로 조금씩 옮긴 자리의 것 */
  private normalNear(u: number, v: number): V3 {
    const su = Number.isFinite(this.u1 - this.u0) ? this.u1 - this.u0 : 1;
    const sv = Number.isFinite(this.v1 - this.v0) ? this.v1 - this.v0 : 1;
    // 정의역 안쪽으로(한쪽만 무한하면 그쪽 — 513차 회전 곡면 side: 꼭짓점 너머로 옮기면 건너편 원뿔의 거꾸로 선 법선)
    const cu = this.u0 === -Infinity && this.u1 === Infinity ? u : (this.u0 + this.u1) / 2;
    const cv = this.v0 === -Infinity && this.v1 === Infinity ? v : (this.v0 + this.v1) / 2;
    /** 특이점 판정은 넘지 못했지만 0은 아닌 첫 외적(모든 자리가 특이점이면 예전처럼 이것) */
    let loose: V3 | null = null;
    for (const k of [1e-6, 1e-4, 1e-2]) {
      const uu = u + Math.sign(cu - u || 1) * su * k;
      const vv = v + Math.sign(cv - v || 1) * sv * k;
      for (const [a, b] of [
        [u, vv],
        [uu, v],
        [uu, vv],
      ] as const) {
        const [, du2, dv2] = this.derivs(a, b);
        const m = cross(du2, dv2);
        const lm = len(m);
        if (regular(lm, len(du2), len(dv2))) return scale(m, 1 / lm);
        if (!loose && lm > 1e-300) loose = scale(m, 1 / lm);
      }
    }
    return loose ?? [0, 0, 1];
  }

  /** 점에 가장 가까운 (u, v) */
  abstract project(p: V3, hint?: readonly [number, number] | null): [number, number];

  /** 되짚기 등에 쓰려고 만든 캐시를 버린다(다시 쓰면 같은 값으로 다시 만든다 — 해석 워커가 곡면 정의를 다음 해석까지 들고 있을 때 facesurf.ts) */
  dropCaches(): void {}

  /** 대략의 크기(꼭짓점이 없는 닫힌 면의 허용 오차용). 정의역이 무한하면 0 */
  size(): number {
    if (![this.u0, this.u1, this.v0, this.v1].every(Number.isFinite)) return 0;
    const lo: V3 = [Infinity, Infinity, Infinity];
    const hi: V3 = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i <= 4; i++)
      for (let j = 0; j <= 4; j++) {
        const p = this.point(this.u0 + ((this.u1 - this.u0) * i) / 4, this.v0 + ((this.v1 - this.v0) * j) / 4);
        for (let k = 0; k < 3; k++) {
          lo[k] = Math.min(lo[k]!, p[k]!);
          hi[k] = Math.max(hi[k]!, p[k]!);
        }
      }
    return dist(lo, hi);
  }

  /** 극점 위치 */
  polePoint(k: number): V3 {
    const pl = this.poles[k]!;
    if (pl.fixed === 1) {
      const u = Number.isFinite(this.u0) ? (Number.isFinite(this.u1) ? (this.u0 + this.u1) / 2 : this.u0) : 0;
      return this.point(u, pl.value);
    }
    const v = Number.isFinite(this.v0) ? (Number.isFinite(this.v1) ? (this.v0 + this.v1) / 2 : this.v0) : 0;
    return this.point(pl.value, v);
  }

  /** p가 극점이면 그 번호, 아니면 -1 */
  poleAt(p: V3, eps: number): number {
    for (let k = 0; k < this.poles.length; k++) if (dist(p, this.polePoint(k)) <= eps) return k;
    return -1;
  }

  /** 가우스-뉴턴으로 (u,v)를 다듬는다 */
  protected refineUV(p: V3, u: number, v: number, iters = 40): [number, number, number] {
    let g = G1;
    let next = G2;
    /** g의 점에서 p까지 거리의 제곱 */
    const off2 = (q: Float64Array): number => {
      const x = q[0]! - p[0];
      const y = q[1]! - p[1];
      const z = q[2]! - p[2];
      return x * x + y * y + z * z;
    };
    this.into(u, v, g);
    let d2 = off2(g);
    // 한 걸음 제한(정의역의 절반)
    const lu = Number.isFinite(this.u1 - this.u0) ? (this.u1 - this.u0) / 2 : Infinity;
    const lv = Number.isFinite(this.v1 - this.v0) ? (this.v1 - this.v0) / 2 : Infinity;
    for (let it = 0; it < iters; it++) {
      const rx = p[0] - g[0]!;
      const ry = p[1] - g[1]!;
      const rz = p[2] - g[2]!;
      const ux = g[3]!;
      const uy = g[4]!;
      const uz = g[5]!;
      const vx = g[6]!;
      const vy = g[7]!;
      const vz = g[8]!;
      const a = ux * ux + uy * uy + uz * uz;
      const b = ux * vx + uy * vy + uz * vz;
      const c = vx * vx + vy * vy + vz * vz;
      const ru = ux * rx + uy * ry + uz * rz;
      const rv = vx * rx + vy * ry + vz * rz;
      const det = a * c - b * b;
      let du: number;
      let dv: number;
      if (det > 1e-14 * a * c && det > 1e-300) {
        du = (c * ru - b * rv) / det;
        dv = (a * rv - b * ru) / det;
      } else {
        du = a > 1e-300 ? ru / a : 0;
        dv = c > 1e-300 ? rv / c : 0;
      }
      if (Math.abs(du) > lu) du = Math.sign(du) * lu;
      if (Math.abs(dv) > lv) dv = Math.sign(dv) * lv;
      let improved = false;
      let nu = u;
      let nv = v;
      for (let k = 0; k < 8; k++) {
        nu = this.clampU(u + du);
        nv = this.clampV(v + dv);
        this.into(nu, nv, next);
        const nd2 = off2(next);
        if (nd2 <= d2) {
          improved = true;
          d2 = nd2;
          break;
        }
        du *= 0.5;
        dv *= 0.5;
      }
      if (!improved) break;
      const moved = Math.abs(nu - u) + Math.abs(nv - v);
      u = nu;
      v = nv;
      const was = g;
      g = next;
      next = was;
      if (moved < 1e-15 * (1 + Math.abs(u) + Math.abs(v))) break;
    }
    return [u, v, Math.sqrt(d2)];
  }

  protected clampU(u: number): number {
    return this.periodU > 0 ? u : Math.min(Math.max(u, this.u0), this.u1);
  }
  protected clampV(v: number): number {
    return this.periodV > 0 ? v : Math.min(Math.max(v, this.v0), this.v1);
  }

  /** 주기 차원을 정의역 안으로 */
  canon(u: number, v: number): [number, number] {
    if (this.periodU > 0) {
      const r = (u - this.u0) % this.periodU;
      u = this.u0 + (r < 0 ? r + this.periodU : r);
    }
    if (this.periodV > 0) {
      const r = (v - this.v0) % this.periodV;
      v = this.v0 + (r < 0 ? r + this.periodV : r);
    }
    return [u, v];
  }
}

/** 외적의 길이 l과 두 미분의 길이 a · b로 본 곧은 자리(특이점이 아님) */
const regular = (l: number, a: number, b: number): boolean => l > 1e-14 * (a * b + 1e-300) && l > 1e-300 && Math.min(a, b) > 1e-9 * Math.max(a, b);

export class PlaneSurface extends Surface {
  readonly kind = 'plane';
  override planar = true;
  constructor(readonly f: Frame) {
    super();
  }
  point(u: number, v: number): V3 {
    return framePoint(this.f, u, v, 0);
  }
  override derivs(u: number, v: number): [V3, V3, V3] {
    return [this.point(u, v), this.f.x, this.f.y];
  }
  override into(u: number, v: number, out: Float64Array): void {
    const { x, y } = this.f;
    framePointAt(this.f, u, v, 0, out, 0);
    for (let k = 0; k < 3; k++) {
      out[k + 3] = x[k]!;
      out[k + 6] = y[k]!;
    }
  }
  override hess(): [V3, V3, V3] {
    return [
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0],
    ];
  }
  override normal(): V3 {
    return this.f.z;
  }
  project(p: V3): [number, number] {
    const d = sub(p, this.f.o);
    return [dot(d, this.f.x), dot(d, this.f.y)];
  }
}

/** 단위 벡터로 만들어 sgn(1 · −1)을 곱한 것을 out[i…i+2]에 */
function unitAt(x: number, y: number, z: number, sgn: number, out: Float64Array, i: number): void {
  const l = hypot3(x, y, z);
  out[i] = l > 0 ? (x / l) * sgn : 0 * sgn;
  out[i + 1] = l > 0 ? (y / l) * sgn : 0 * sgn;
  out[i + 2] = l > 0 ? (z / l) * sgn : 0 * sgn;
}

function angleOf(d: V3, f: Frame): number {
  const a = Math.atan2(dot(d, f.y), dot(d, f.x));
  return a < 0 ? a + TWO_PI : a;
}

export class CylinderSurface extends Surface {
  readonly kind = 'cylinder';
  constructor(
    readonly f: Frame,
    readonly r: number,
  ) {
    super();
    this.periodU = TWO_PI;
    this.u0 = 0;
    this.u1 = TWO_PI;
  }
  point(u: number, v: number): V3 {
    return framePoint(this.f, this.r * Math.cos(u), this.r * Math.sin(u), v);
  }
  override pointAt(u: number, v: number, out: Float64Array, i: number): void {
    framePointAt(this.f, this.r * Math.cos(u), this.r * Math.sin(u), v, out, i);
  }
  override derivs(u: number, v: number): [V3, V3, V3] {
    const c = Math.cos(u);
    const s = Math.sin(u);
    return [framePoint(this.f, this.r * c, this.r * s, v), add(scale(this.f.x, -this.r * s), scale(this.f.y, this.r * c)), this.f.z];
  }
  override hess(u: number): [V3, V3, V3] {
    return [add(scale(this.f.x, -this.r * Math.cos(u)), scale(this.f.y, -this.r * Math.sin(u))), [0, 0, 0], [0, 0, 0]];
  }
  override normal(u: number): V3 {
    return add(scale(this.f.x, Math.cos(u)), scale(this.f.y, Math.sin(u)));
  }
  override normalAt(u: number, _v: number, out: Float64Array, i: number): void {
    const { x, y } = this.f;
    const c = Math.cos(u);
    const s = Math.sin(u);
    out[i] = x[0] * c + y[0] * s;
    out[i + 1] = x[1] * c + y[1] * s;
    out[i + 2] = x[2] * c + y[2] * s;
  }
  project(p: V3): [number, number] {
    const d = sub(p, this.f.o);
    return [angleOf(d, this.f), dot(d, this.f.z)];
  }
  override size(): number {
    return Math.abs(this.r) * 2;
  }
}

export class ConeSurface extends Surface {
  readonly kind = 'cone';
  readonly t: number;
  constructor(
    readonly f: Frame,
    readonly r: number,
    semiAngle: number,
  ) {
    super();
    this.periodU = TWO_PI;
    this.u0 = 0;
    this.u1 = TWO_PI;
    this.t = Math.tan(semiAngle);
    if (Math.abs(this.t) > 1e-12) {
      const apex = -r / this.t;
      if (this.t > 0) this.v0 = apex;
      else this.v1 = apex;
      this.poles = [{ fixed: 1, value: apex }];
    }
  }
  point(u: number, v: number): V3 {
    const rr = this.r + v * this.t;
    return framePoint(this.f, rr * Math.cos(u), rr * Math.sin(u), v);
  }
  override pointAt(u: number, v: number, out: Float64Array, i: number): void {
    const rr = this.r + v * this.t;
    framePointAt(this.f, rr * Math.cos(u), rr * Math.sin(u), v, out, i);
  }
  override derivs(u: number, v: number): [V3, V3, V3] {
    const c = Math.cos(u);
    const s = Math.sin(u);
    const rr = this.r + v * this.t;
    return [
      framePoint(this.f, rr * c, rr * s, v),
      add(scale(this.f.x, -rr * s), scale(this.f.y, rr * c)),
      add(add(scale(this.f.x, this.t * c), scale(this.f.y, this.t * s)), this.f.z),
    ];
  }
  override hess(u: number, v: number): [V3, V3, V3] {
    const c = Math.cos(u);
    const s = Math.sin(u);
    const rr = this.r + v * this.t;
    return [add(scale(this.f.x, -rr * c), scale(this.f.y, -rr * s)), add(scale(this.f.x, -this.t * s), scale(this.f.y, this.t * c)), [0, 0, 0]];
  }
  override normal(u: number, v: number): V3 {
    // ∂u×∂v ∝ (r+vt)·(radial − t·z): 꼭짓점에서도 방향은 정해진다
    const sgn = this.r + v * this.t < 0 ? -1 : 1;
    const radial = add(scale(this.f.x, Math.cos(u)), scale(this.f.y, Math.sin(u)));
    return scale(normalize(sub(radial, scale(this.f.z, this.t))), sgn);
  }
  override normalAt(u: number, v: number, out: Float64Array, i: number): void {
    const { x, y, z } = this.f;
    const { t } = this;
    const c = Math.cos(u);
    const s = Math.sin(u);
    unitAt(x[0] * c + y[0] * s - z[0] * t, x[1] * c + y[1] * s - z[1] * t, x[2] * c + y[2] * s - z[2] * t, this.r + v * t < 0 ? -1 : 1, out, i);
  }
  project(p: V3): [number, number] {
    const d = sub(p, this.f.o);
    const h = dot(d, this.f.z);
    const x = dot(d, this.f.x);
    const y = dot(d, this.f.y);
    const rho = Math.hypot(x, y);
    let u = Math.atan2(y, x);
    if (u < 0) u += TWO_PI;
    const v = (h + this.t * (rho - this.r)) / (1 + this.t * this.t);
    return [u, v];
  }
  override size(): number {
    return Math.abs(this.r) * 2;
  }
  /**
   * 526차: 꼴 σ(u,v) = C + (R + v·tan α)(cos u·x + sin u·y) + v·z의 정의역은 −∞ < v < ∞라(ISO 10303-42 conical_surface) 꼭짓점 건너편
   * (R + v·tan α < 0)도 곡면이다. 이 곡면은 정의역을 꼭짓점 이쪽에 두므로 면의 경계 점 pts가 모두 건너편이면(tol 안의 꼭짓점은 어느 쪽이든)
   * 그쪽을 같은 점 · 같은 법선으로 덮는 원뿔 — 꼭짓점에 둔 반지름 0, 축 반대 — 을, 아니면 이 곡면 그대로. 전에는 경계를 이쪽에 되짚어
   * 꼭짓점 하나로 모아 면을 「경계 없는 면(정의역이 무한)」으로 뺐다(실제 파일 3개 · 면 168개 — 45° 원뿔의 꼭짓점 건너편 띠)
   */
  side(pts: readonly V3[], tol: number): ConeSurface {
    if (!(Math.abs(this.t) > 1e-12)) return this;
    let across = false;
    for (const p of pts) {
      const rr = this.r + dot(sub(p, this.f.o), this.f.z) * this.t;
      if (rr > tol) return this;
      if (rr < -tol) across = true;
    }
    if (!across) return this;
    const apex = addScaled(this.f.o, this.f.z, -this.r / this.t);
    return new ConeSurface({ o: apex, x: this.f.x, y: scale(this.f.y, -1), z: scale(this.f.z, -1) }, 0, Math.atan(this.t));
  }
}

export class SphereSurface extends Surface {
  readonly kind = 'sphere';
  constructor(
    readonly f: Frame,
    readonly r: number,
  ) {
    super();
    this.periodU = TWO_PI;
    this.u0 = 0;
    this.u1 = TWO_PI;
    this.v0 = -HALF_PI;
    this.v1 = HALF_PI;
    this.poles = [
      { fixed: 1, value: -HALF_PI },
      { fixed: 1, value: HALF_PI },
    ];
  }
  point(u: number, v: number): V3 {
    const cv = Math.cos(v);
    return framePoint(this.f, this.r * cv * Math.cos(u), this.r * cv * Math.sin(u), this.r * Math.sin(v));
  }
  override pointAt(u: number, v: number, out: Float64Array, i: number): void {
    const cv = Math.cos(v);
    framePointAt(this.f, this.r * cv * Math.cos(u), this.r * cv * Math.sin(u), this.r * Math.sin(v), out, i);
  }
  override derivs(u: number, v: number): [V3, V3, V3] {
    const cu = Math.cos(u);
    const su = Math.sin(u);
    const cv = Math.cos(v);
    const sv = Math.sin(v);
    const R = this.r;
    return [
      framePoint(this.f, R * cv * cu, R * cv * su, R * sv),
      add(scale(this.f.x, -R * cv * su), scale(this.f.y, R * cv * cu)),
      add(add(scale(this.f.x, -R * sv * cu), scale(this.f.y, -R * sv * su)), scale(this.f.z, R * cv)),
    ];
  }
  override hess(u: number, v: number): [V3, V3, V3] {
    const cu = Math.cos(u);
    const su = Math.sin(u);
    const cv = Math.cos(v);
    const sv = Math.sin(v);
    const R = this.r;
    return [
      add(scale(this.f.x, -R * cv * cu), scale(this.f.y, -R * cv * su)),
      add(scale(this.f.x, R * sv * su), scale(this.f.y, -R * sv * cu)),
      add(add(scale(this.f.x, -R * cv * cu), scale(this.f.y, -R * cv * su)), scale(this.f.z, -R * sv)),
    ];
  }
  override normal(u: number, v: number): V3 {
    const n = normalize(sub(this.point(u, v), this.f.o));
    return this.r < 0 ? scale(n, -1) : n;
  }
  override normalAt(u: number, v: number, out: Float64Array, i: number): void {
    const { o } = this.f;
    this.pointAt(u, v, out, i);
    unitAt(out[i]! - o[0], out[i + 1]! - o[1], out[i + 2]! - o[2], this.r < 0 ? -1 : 1, out, i);
  }
  project(p: V3): [number, number] {
    const d = sub(p, this.f.o);
    const x = dot(d, this.f.x);
    const y = dot(d, this.f.y);
    const z = dot(d, this.f.z);
    let u = Math.atan2(y, x);
    if (u < 0) u += TWO_PI;
    return [u, Math.atan2(z, Math.hypot(x, y))];
  }
}

export class TorusSurface extends Surface {
  readonly kind = 'torus';
  /** 높이 쪽 부호: 사과 쪽·보통 원환 1(ISO 매개화 그대로), 레몬 쪽 −1(v를 거꾸로 센다 — 361차) */
  readonly zs: 1 | -1 = 1;
  /**
   * @param selectOuter DEGENERATE_TOROIDAL_SURFACE의 select_outer(방추형일 때만 뜻이 있다 — 참이면 바깥 사과 쪽, 거짓이면 안쪽 레몬 쪽).
   *   TOROIDAL_SURFACE는 참(68차 그대로)
   */
  constructor(
    readonly f: Frame,
    readonly R: number,
    readonly r: number,
    readonly selectOuter = true,
  ) {
    super();
    this.periodU = TWO_PI;
    this.u0 = 0;
    this.u1 = TWO_PI;
    if (r > 0 && R >= 0 && R < r) {
      // 68차: 장반지름이 단반지름보다 작은 방추형은 자오선 원이 축을 지나 R + r·cos v = 0인 v(±vp)에서 곡면이 축 위 한 점(꼭짓점)으로 모인다.
      // 바깥 사과 쪽(R + r·cos v > 0 — |v| < vp)만 정의역으로 두고 v 끝 둘을 극점으로(구처럼 — v는 주기가 아니다): 꼭짓점을 지나는 면 고리를
      // 극점에서 펼친다. 예전에는 꼭짓점에서 u가 튀어 한 바퀴 도는 고리로 읽혀 정의역 끝까지 닫혀, 면이 안쪽 레몬 쪽까지 덮었다.
      // 361차: 레몬 쪽(DEGENERATE_TOROIDAL_SURFACE select_outer .F.)은 ISO 10303-42대로 vp ≤ v ≤ 2π − vp(R + r·cos v < 0 — 점이 축 너머,
      // 관 중심이 −R인 자오선 원)를 정의역으로. ISO 법선(둘러싼 부피 밖으로)이 ISO 매개화의 ∂u×∂v와 반대라, 안에서는 v를 거꾸로 센 σ(u, 2π − v)를 쓴다
      // (높이 −r·sin v — 정의역은 같다): 그래야 면 고리가 매개변수 공간에서 반시계로 읽혀 바깥 고리가 된다. 예전에는 select_outer를 읽지 않아
      // 레몬 쪽 면을 사과 쪽 매개변수로 되짚어 면 안쪽 점을 사과 쪽 곡면(축에서 R + r까지)에 놓았다
      const vp = Math.acos(-R / r);
      if (selectOuter) {
        this.v0 = -vp;
        this.v1 = vp;
      } else {
        this.zs = -1;
        this.v0 = vp;
        this.v1 = TWO_PI - vp;
      }
      this.poles = [
        { fixed: 1, value: this.v0 },
        { fixed: 1, value: this.v1 },
      ];
    } else {
      this.periodV = TWO_PI;
      this.v0 = 0;
      this.v1 = TWO_PI;
    }
  }
  point(u: number, v: number): V3 {
    const rr = this.R + this.r * Math.cos(v);
    return framePoint(this.f, rr * Math.cos(u), rr * Math.sin(u), this.zs * this.r * Math.sin(v));
  }
  override pointAt(u: number, v: number, out: Float64Array, i: number): void {
    const rr = this.R + this.r * Math.cos(v);
    framePointAt(this.f, rr * Math.cos(u), rr * Math.sin(u), this.zs * this.r * Math.sin(v), out, i);
  }
  override derivs(u: number, v: number): [V3, V3, V3] {
    const cu = Math.cos(u);
    const su = Math.sin(u);
    const cv = Math.cos(v);
    const sv = Math.sin(v);
    const rr = this.R + this.r * cv;
    const zr = this.zs * this.r;
    return [
      framePoint(this.f, rr * cu, rr * su, zr * sv),
      add(scale(this.f.x, -rr * su), scale(this.f.y, rr * cu)),
      add(add(scale(this.f.x, -this.r * sv * cu), scale(this.f.y, -this.r * sv * su)), scale(this.f.z, zr * cv)),
    ];
  }
  override hess(u: number, v: number): [V3, V3, V3] {
    const cu = Math.cos(u);
    const su = Math.sin(u);
    const cv = Math.cos(v);
    const sv = Math.sin(v);
    const rr = this.R + this.r * cv;
    return [
      add(scale(this.f.x, -rr * cu), scale(this.f.y, -rr * su)),
      add(scale(this.f.x, this.r * sv * su), scale(this.f.y, -this.r * sv * cu)),
      add(add(scale(this.f.x, -this.r * cv * cu), scale(this.f.y, -this.r * cv * su)), scale(this.f.z, -this.zs * this.r * sv)),
    ];
  }
  override normal(u: number, v: number): V3 {
    const cu = Math.cos(u);
    const su = Math.sin(u);
    const radial = add(scale(this.f.x, cu), scale(this.f.y, su));
    const n = add(scale(radial, Math.cos(v)), scale(this.f.z, this.zs * Math.sin(v)));
    const rr = this.R + this.r * Math.cos(v);
    // 방추형(v가 주기가 아님 — 사과 쪽·레몬 쪽)은 뒤집지 않는다: 꼭짓점(rr = 0)에서 반올림으로 부호가 바뀌어도 그 쪽 극한 법선.
    // 레몬 쪽(361차)은 ISO 법선 그대로(관 중심에서 밖 — 둘러싼 부피 밖으로)이고 v를 거꾸로 센 매개화의 ∂u×∂v와 같은 쪽
    return rr * this.r < 0 && this.periodV > 0 ? scale(n, -1) : n;
  }
  override normalAt(u: number, v: number, out: Float64Array, i: number): void {
    const { x, y, z } = this.f;
    const cu = Math.cos(u);
    const su = Math.sin(u);
    const cv = Math.cos(v);
    const h = this.zs * Math.sin(v);
    const k = (this.R + this.r * cv) * this.r < 0 && this.periodV > 0 ? -1 : 1;
    out[i] = ((x[0] * cu + y[0] * su) * cv + z[0] * h) * k;
    out[i + 1] = ((x[1] * cu + y[1] * su) * cv + z[1] * h) * k;
    out[i + 2] = ((x[2] * cu + y[2] * su) * cv + z[2] * h) * k;
  }
  project(p: V3): [number, number] {
    const d = sub(p, this.f.o);
    const x = dot(d, this.f.x);
    const y = dot(d, this.f.y);
    const z = dot(d, this.f.z);
    if (this.zs < 0) {
      // 레몬 쪽: 점은 u의 반대쪽(R + r·cos v < 0) — u는 축 너머 각, v는 관 중심(축 너머 −R)에서 본 각을 거꾸로(높이 −r·sin v).
      // atan2(−z, −ρ − R)는 (π/2, 3π/2) 안(−ρ − R ≤ 0)이라 정의역 vp ~ 2π − vp를 덮는다
      let u = Math.atan2(-y, -x);
      if (u < 0) u += TWO_PI;
      let v = Math.atan2(-z, -Math.hypot(x, y) - this.R);
      if (v < 0) v += TWO_PI;
      return [u, v];
    }
    let u = Math.atan2(y, x);
    if (u < 0) u += TWO_PI;
    let v = Math.atan2(z, Math.hypot(x, y) - this.R);
    // 방추형은 v가 −vp ~ vp(사과 쪽 — atan2가 바로 그 범위)
    if (v < 0 && this.periodV > 0) v += TWO_PI;
    return [u, v];
  }
}

/** 곡선을 축 둘레로 돌린 곡면: u = 회전각, v = 곡선 매개변수 */
export class RevolutionSurface extends Surface {
  readonly kind = 'revolution';
  /** 쓸린 곡선이 축 위(곡면이 축 선으로 무너져 넓이가 없음 — 419차) */
  readonly onAxis: boolean;
  /**
   * 423차: 쓸린 곡선이 축에 수직인 평면 위에만 있어(축에 수직인 직선·그 평면 위 꺾은선·원호 등) 곡면이 평면 조각(원판·고리)이다. 이
   * 매개변수화(회전각·곡선 매개변수)는 평면에서 굽어 면의 곧은 경계(축을 지나지 않는 현·사각 변)가 매개변수 공간에서 굽은 곡선인데, 다듬기가
   * 그 현 위에 넣은 점이 면 밖에 놓였다 — 면 쪽(brep.ts)이 422차 돌출 곡면처럼 경계 고리로 구한 평면으로 삼각화한다
   */
  readonly flat: boolean;
  private eRef: V3;
  private readonly part: boolean;
  /** range(513차 side): 쓸린 곡선에서 쓰는 매개변수 구간 — 끝이 축 위면 극점 */
  constructor(
    readonly c: Curve,
    readonly a0: V3,
    readonly ax: V3,
    eps: number,
    range?: readonly [number, number],
  ) {
    super();
    this.periodU = TWO_PI;
    this.u0 = 0;
    this.u1 = TWO_PI;
    this.part = !!range;
    [this.v0, this.v1] = range ?? [c.t0, c.t1];
    this.periodV = range ? 0 : c.period;
    if (c instanceof BSplineCurve) this.maxStepV = (c.t1 - c.t0) / Math.max(2, c.bp.length - 1);
    // 곡선이 놓인 반평면의 지름 방향
    let best: V3 = [0, 0, 0];
    let bestR = -1;
    const a = Number.isFinite(this.v0) ? this.v0 : range ? range[1] - Math.max(1, Math.abs(range[1])) : -1;
    const b = Number.isFinite(this.v1) ? this.v1 : range ? a + Math.max(1, Math.abs(a)) : 1;
    for (let i = 0; i <= 16; i++) {
      const radial = this.radial(a + ((b - a) * i) / 16);
      const r = len(radial);
      if (r > bestR) {
        bestR = r;
        best = radial;
      }
    }
    this.eRef = bestR > 0 ? scale(best, 1 / bestR) : perpendicular(ax);
    // 419차: 곡선이 모두 축 위면(표본이 모두 극점 허용 안 — 곡면이 축 선으로 무너짐, surface_of_revolution 비형식 명제 밖) 넓이가 없다.
    // 표본 사이에서만 축을 벗어나는 곡선을 놓치지 않게 그때만 64점을 더 본다
    let maxR = bestR;
    for (let i = 0; i < 64 && maxR >= 0 && maxR <= eps; i++) {
      maxR = Math.max(maxR, len(this.radial(a + ((b - a) * (i + 0.5)) / 64)));
    }
    this.onAxis = maxR >= 0 && maxR <= eps;
    // 420차: 이 곡면을 띄운 OFFSET_SURFACE도 넓이가 없다
    this.collapsed = this.onAxis;
    this.flat = !this.onAxis && normalPlaneCurve(c, ax);
    // 428차: 쓸린 곡선이 꺾이는 값(꺾은선 꼭짓점·겹친 매듭·이음매)에서 곡면이 v = 그 값인 원을 따라 꺾인다(원기둥 띠 → 원뿔 띠 꼴)
    if (!this.onAxis) this.foldsV = curveFolds(c);
    // 축에 닿는 곡선 끝은 극점
    for (const t of [this.v0, this.v1]) if (Number.isFinite(t) && len(this.radial(t)) <= eps) this.poles.push({ fixed: 1, value: t });
  }
  override breaks(): [readonly number[], readonly number[]] {
    return [[], this.onAxis ? [] : curveBreaks(this.c)];
  }
  /** 쓸린 곡선의 점에서 축까지(축에 수직인 벡터) */
  private radial(t: number): V3 {
    const q = sub(this.c.point(t), this.a0);
    return sub(q, scale(this.ax, dot(q, this.ax)));
  }
  /**
   * 513차: 쓸린 곡선이 정의역 안에서 축을 가로지르면(축에 중심을 둔 원 — 구 · 축과 만나는 끝없는 선 — 원뿔 · 꼭짓점이 축 위인 포물선) 그 사이 조각 가운데
   * 면의 경계 점 pts가 놓인 것 하나만으로 된 곡면(끝은 극점), 아니면 이 곡면 그대로. ISO 10303-42 surface_of_revolution IP1 「The surface shall not self-intersect」라
   * 축을 가로지르는 곡선은 자른 곡선(v 범위 = 쓸린 곡선의 것)으로 적지만, 모서리처럼 바탕 곡선으로 읽어(자른 끝이 짧은 파일도 그리게) 곡면이 두 겹이고 극점이
   * 없었다 — 원뿔 옆면은 빠지고 구 면은 건너편까지 그려졌다(넓이 87.8 → 916). 조각 둘이 똑같이 맞으면(구) 자른 구간 가운데 mid가 든 것, 없으면 곡선 시작 바로 다음이 든 것
   */
  side(pts: readonly V3[], tol: number, mid?: () => number | undefined): RevolutionSurface {
    const { c } = this;
    const P = c.period;
    const cuts: number[] = [];
    const add1 = (t0: number): void => {
      let t = t0;
      // 축까지 거리의 가우스–뉴턴
      for (let i = 0; i < 20; i++) {
        const d = c.d1(t);
        const e = sub(d, scale(this.ax, dot(d, this.ax)));
        const l2 = dot(e, e);
        // 축과 나란하면(반올림만큼 기운 원기둥의 선 — 1e-12) 만나지 않는 것으로 본다
        if (!(l2 > 1e-24 * dot(d, d))) return;
        const step = dot(this.radial(t), e) / l2;
        t -= step;
        if (Math.abs(step) <= 1e-15 * (1 + Math.abs(t))) break;
      }
      if (P) t = c.wrap(t);
      if (!(len(this.radial(t)) <= tol) || !(t >= this.v0 && t <= this.v1)) return;
      // 정의역 끝은 이미 극점(열린 곡선), 시작 = 끝(주기)은 하나로
      const near = (x: number): boolean => dist(c.point(x), c.point(t)) <= tol;
      if ((!P && (near(this.v0) || near(this.v1))) || cuts.some(near)) return;
      cuts.push(t);
    };
    if (c instanceof LineCurve) add1(0);
    else {
      const a = Number.isFinite(c.t0) ? c.t0 : -16;
      const b = Number.isFinite(c.t1) ? c.t1 : 16;
      const n = 64;
      const at = (i: number): number => a + ((b - a) * i) / n;
      let last = 0;
      for (let i = 0; i <= n; i++) {
        const s = dot(this.radial(at(i)), this.eRef);
        if (Math.sign(s) * last < 0) add1(at(i - 0.5));
        if (Math.abs(s) > tol) last = Math.sign(s);
      }
      // 시작이 축 위인 닫힌 곡선(극에서 시작한 원)
      if (P && len(this.radial(a)) <= tol) add1(a);
    }
    if (P ? cuts.length < 2 : !cuts.length) return this;
    cuts.sort((x, y) => x - y);
    const ends = P ? [...cuts, cuts[0]! + P] : [this.v0, ...cuts, this.v1];
    const off = pts.filter((p) => len(cross(sub(p, this.a0), this.ax)) > tol * 10);
    const some = off.filter((_, i) => i % Math.ceil(off.length / 12) === 0);
    const start = (P ? mid?.() : undefined) ?? (Number.isFinite(c.t0) ? c.t0 : 0) + 1e-6;
    let best: RevolutionSurface = this;
    let bestD = Infinity;
    for (let i = 0; i + 1 < ends.length; i++) {
      const [lo, hi] = [ends[i]!, ends[i + 1]!];
      const s = new RevolutionSurface(c, this.a0, this.ax, tol, [lo, hi]);
      const m = P ? start + Math.ceil((lo - start) / P) * P : start;
      const d = some.reduce((x, p) => Math.max(x, dist(s.point(...s.project(p)), p)), 0) + (m >= lo && m <= hi ? 0 : tol);
      if (d < bestD) [best, bestD] = [s, d];
    }
    return best;
  }
  point(u: number, v: number): V3 {
    this.pointAt(u, v, N3, 0);
    return [N3[0]!, N3[1]!, N3[2]!];
  }
  /** 쓸린 점(a0에서 잰 것)을 축과 나란한 몫 · 직각인 몫 · 축과의 외적으로 나눠 u만큼 돌린다 */
  override pointAt(u: number, v: number, out: Float64Array, i: number): void {
    const { a0, ax } = this;
    const c = this.c.point(v);
    const x = ax[0];
    const y = ax[1];
    const z = ax[2];
    const q0 = c[0] - a0[0];
    const q1 = c[1] - a0[1];
    const q2 = c[2] - a0[2];
    const h = q0 * x + q1 * y + q2 * z;
    const l0 = x * h;
    const l1 = y * h;
    const l2 = z * h;
    const p0 = q0 - l0;
    const p1 = q1 - l1;
    const p2 = q2 - l2;
    const cu = Math.cos(u);
    const su = Math.sin(u);
    out[i] = a0[0] + (l0 + p0 * cu + (y * p2 - z * p1) * su);
    out[i + 1] = a0[1] + (l1 + p1 * cu + (z * p0 - x * p2) * su);
    out[i + 2] = a0[2] + (l2 + p2 * cu + (x * p1 - y * p0) * su);
  }
  override normalAt(u: number, v: number, out: Float64Array, i: number): void {
    this.crossAt(u, v, out, i);
  }
  override derivs(u: number, v: number): [V3, V3, V3] {
    const g = new Float64Array(9);
    this.into(u, v, g);
    return [[g[0]!, g[1]!, g[2]!], [g[3]!, g[4]!, g[5]!], [g[6]!, g[7]!, g[8]!]];
  }
  /** 점(a0에서 잰 것)과 접선을 저마다 축과 나란한 몫 · 직각인 몫 · 축과의 외적으로 나눠 u만큼 돌린다 */
  override into(u: number, v: number, out: Float64Array): void {
    const { a0, ax } = this;
    this.c.into(v, C6);
    const x = ax[0];
    const y = ax[1];
    const z = ax[2];
    const cu = Math.cos(u);
    const su = Math.sin(u);
    for (let k = 0; k < 2; k++) {
      const q0 = k ? C6[3]! : C6[0]! - a0[0];
      const q1 = k ? C6[4]! : C6[1]! - a0[1];
      const q2 = k ? C6[5]! : C6[2]! - a0[2];
      const h = q0 * x + q1 * y + q2 * z;
      const l0 = x * h;
      const l1 = y * h;
      const l2 = z * h;
      const p0 = q0 - l0;
      const p1 = q1 - l1;
      const p2 = q2 - l2;
      const w0 = y * p2 - z * p1;
      const w1 = z * p0 - x * p2;
      const w2 = x * p1 - y * p0;
      const r0 = l0 + p0 * cu + w0 * su;
      const r1 = l1 + p1 * cu + w1 * su;
      const r2 = l2 + p2 * cu + w2 * su;
      if (k) {
        out[6] = r0;
        out[7] = r1;
        out[8] = r2;
      } else {
        out[0] = a0[0] + r0;
        out[1] = a0[1] + r1;
        out[2] = a0[2] + r2;
        out[3] = p0 * -su + w0 * cu;
        out[4] = p1 * -su + w1 * cu;
        out[5] = p2 * -su + w2 * cu;
      }
    }
  }
  project(p: V3, hint?: readonly [number, number] | null): [number, number] {
    const d = sub(p, this.a0);
    const h = dot(d, this.ax);
    const radial = sub(d, scale(this.ax, h));
    const rho = len(radial);
    const q = add(add(this.a0, scale(this.ax, h)), scale(this.eRef, rho));
    let v = this.c.project(q, hint ? hint[1] : undefined);
    if (this.part) {
      // 조각(side): 닫힌 곡선의 매개변수를 조각 안으로, 밖이면 가까운 끝
      const P = this.c.period;
      if (P) {
        v = this.v0 + ((((v - this.v0) % P) + P) % P);
        if (v > this.v1 && v - this.v1 > this.v0 + P - v) v = this.v0;
      }
      v = this.clampV(v);
    }
    const cr = this.radial(v);
    let u = 0;
    if (len(cr) > 0 && rho > 0) {
      u = Math.atan2(dot(cross(cr, radial), this.ax), dot(cr, radial));
      if (u < 0) u += TWO_PI;
    }
    let best = this.refineUV(p, u, v, 12);
    if (hint && best[2] > this.projTol) {
      const r = this.refineUV(p, hint[0], hint[1], 12);
      if (r[2] < best[2]) best = r;
    }
    if (best[2] > this.projTol && Number.isFinite(this.v0) && Number.isFinite(this.v1)) {
      // 곡선이 축과 한 평면에 있지 않으면: v를 훑어 다시
      let bd = Infinity;
      let bv = best[1];
      let buu = best[0];
      const { at, most } = this.swept();
      // 반평면에서 잰 거리로 먼저 거른다: 돌려 맞춘 점까지의 거리는 이것과 반올림만큼만 다르다
      const flat = (i: number): number => Math.sqrt((at[i * 2]! - rho) ** 2 + (at[i * 2 + 1]! - h) ** 2);
      let near = Infinity;
      for (let i = 0; i <= SWEEP; i++) near = Math.min(near, flat(i));
      near += (most + len(d) + len(this.a0)) * 1e-12;
      for (let i = 0; i <= SWEEP; i++) {
        if (flat(i) > near) continue;
        const vv = this.v0 + ((this.v1 - this.v0) * i) / SWEEP;
        const cq = sub(this.c.point(vv), this.a0);
        const cr = sub(cq, scale(this.ax, dot(cq, this.ax)));
        let uu = 0;
        if (len(cr) > 0 && rho > 0) uu = Math.atan2(dot(cross(cr, radial), this.ax), dot(cr, radial));
        const d = dist2(this.point(uu, vv), p);
        if (d < bd) {
          bd = d;
          bv = vv;
          buu = uu;
        }
      }
      const r = this.refineUV(p, buu, bv, 20);
      if (r[2] < best[2]) best = r;
    }
    return this.canon(best[0], best[1]);
  }
  /** 훑는 자리마다 쓸린 곡선의 점에서 축까지의 거리와 축을 따라 잰 높이(둘씩), a0에서 가장 먼 거리 */
  private sweep: { at: Float64Array; most: number } | null = null;
  private swept(): { at: Float64Array; most: number } {
    if (this.sweep) return this.sweep;
    const at = new Float64Array((SWEEP + 1) * 2);
    let most = 0;
    for (let i = 0; i <= SWEEP; i++) {
      const q = sub(this.c.point(this.v0 + ((this.v1 - this.v0) * i) / SWEEP), this.a0);
      const h = dot(q, this.ax);
      at[i * 2] = len(sub(q, scale(this.ax, h)));
      at[i * 2 + 1] = h;
      most = Math.max(most, len(q));
    }
    return (this.sweep = { at, most });
  }
  override dropCaches(): void {
    this.sweep = null;
    this.c.dropCaches();
  }
}

function perpendicular(a: V3): V3 {
  const t: V3 = Math.abs(a[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  return normalize(sub(t, scale(a, dot(t, a))));
}

/**
 * 곡선이 첫 점을 지나는 방향 dn(단위 벡터) 선 위에만 있는지(420차 한 점 → 421차 방향 선): 정의역 표본 17점이 모두 그 선의 허용
 * (좌표 크기 × 1e-9) 안이면 그 사이 64점을 더 본다(419차 축 위 판단과 같은 꼴). dn이 0 벡터면 한 점인지와 같다.
 * 무한 정의역은 −1~1
 */
function lineCurve(c: Curve, dn: V3): boolean {
  const a = Number.isFinite(c.t0) ? c.t0 : -1;
  const b = Number.isFinite(c.t1) ? c.t1 : 1;
  const p0 = c.point(a);
  const size = 1 + Math.max(Math.abs(p0[0]), Math.abs(p0[1]), Math.abs(p0[2]));
  const near = (t: number): boolean => {
    const q = sub(c.point(t), p0);
    return len(sub(q, scale(dn, dot(q, dn)))) <= 1e-9 * (size + len(q));
  };
  for (let i = 1; i <= 16; i++) if (!near(a + ((b - a) * i) / 16)) return false;
  for (let i = 0; i < 64; i++) if (!near(a + ((b - a) * (i + 0.5)) / 64)) return false;
  return true;
}

/**
 * 422차: 곡선이 첫 점을 지나고 방향 dn(단위 벡터)을 품는 평면 위에만 있는지 — 정의역 표본 16점 가운데 dn 선에서 가장 먼 점으로 평면을
 * 정하고, 그 16점과 사이 64점이 모두 평면의 허용(lineCurve와 같은 좌표 크기 × 1e-9) 안이면 참. dn 선 위에만 있는 곡선(lineCurve)과
 * dn이 0 벡터면 평면을 정하지 못해 거짓. 무한 정의역은 −1~1
 */
function planeCurve(c: Curve, dn: V3): boolean {
  const a = Number.isFinite(c.t0) ? c.t0 : -1;
  const b = Number.isFinite(c.t1) ? c.t1 : 1;
  const p0 = c.point(a);
  const size = 1 + Math.max(Math.abs(p0[0]), Math.abs(p0[1]), Math.abs(p0[2]));
  let far: V3 = [0, 0, 0];
  for (let i = 1; i <= 16; i++) {
    const q = sub(c.point(a + ((b - a) * i) / 16), p0);
    const off = sub(q, scale(dn, dot(q, dn)));
    if (len(off) > len(far)) far = off;
  }
  const m = cross(dn, far);
  if (!(len(far) > 1e-9 * size) || !(len(m) > 0)) return false;
  const n = normalize(m);
  const near = (t: number): boolean => {
    const q = sub(c.point(t), p0);
    return Math.abs(dot(q, n)) <= 1e-9 * (size + len(q));
  };
  for (let i = 1; i <= 16; i++) if (!near(a + ((b - a) * i) / 16)) return false;
  for (let i = 0; i < 64; i++) if (!near(a + ((b - a) * (i + 0.5)) / 64)) return false;
  return true;
}

/**
 * 423차: 곡선이 첫 점을 지나고 단위 벡터 n에 수직인 평면 위에만 있는지 — 정의역 표본 16점과 그 사이 64점이 모두 그 평면의 허용(planeCurve와
 * 같은 좌표 크기 × 1e-9) 안이면 참. 회전 곡면의 축 방향을 n으로 주면 곡면이 축에 수직인 평면 조각인지가 된다. 무한 정의역은 −1~1
 */
function normalPlaneCurve(c: Curve, n: V3): boolean {
  const a = Number.isFinite(c.t0) ? c.t0 : -1;
  const b = Number.isFinite(c.t1) ? c.t1 : 1;
  const p0 = c.point(a);
  const size = 1 + Math.max(Math.abs(p0[0]), Math.abs(p0[1]), Math.abs(p0[2]));
  const near = (t: number): boolean => {
    const q = sub(c.point(t), p0);
    return Math.abs(dot(q, n)) <= 1e-9 * (size + len(q));
  };
  for (let i = 1; i <= 16; i++) if (!near(a + ((b - a) * i) / 16)) return false;
  for (let i = 0; i < 64; i++) if (!near(a + ((b - a) * (i + 0.5)) / 64)) return false;
  return true;
}

/** 닫힌 방향의 꺾인 자리 [시작, …안쪽, 끝](없으면 빈 목록)를 앞뒤 한 주기까지 — 끝은 다음 주기의 시작이라 뺀다 */
function around(cuts: readonly number[], P: number): number[] {
  return [-P, 0, P].flatMap((s) => cuts.slice(0, -1).map((k) => k + s));
}

/**
 * 곡선 미분이 끊기는(C0) 안쪽 매개변수 값 — 424차 꺾은선(POLYLINE — 꼭짓점이 정수 매개변수) 꼭짓점, 427차 p차 B-스플라인의 겹수 ≥ p인 안쪽 매듭
 * (1차는 모든 안쪽 매듭)·이은 곡선(COMPOSITE_CURVE — 토막 k가 [k, k+1]) 이음매. 닫힌 곡선은 빈 목록(돌출 곡면 foldsU·428차 회전 곡면 foldsV)
 */
function curveFolds(c: Curve): number[] {
  const out: number[] = [];
  // 562차: 닫힌 B-스플라인은 뚜렷이 꺾인 자리만(이음점도) — 고리는 한 주기 옆에 놓이기도 한다. 네 호로 적은 원처럼 매끈한 매듭은 전과 같게 둔다
  if (c.period) return c instanceof BSplineCurve ? around(c.sharp(), c.period) : out;
  if (c instanceof PolylineCurve) for (let k = 1; k < c.pts.length - 1; k++) out.push(k);
  else if (c instanceof BSplineCurve) return c.nc.basis.joints();
  else if (c instanceof CompositeCurve) for (let k = 1; k < c.segs.length; k++) out.push(k);
  return out;
}

/** 곡선의 곡률이 끊기는 안쪽 매개변수 값(닫힌 B-스플라인은 이음점도, 앞뒤 한 주기까지) */
function curveBreaks(c: Curve): number[] {
  if (!(c instanceof BSplineCurve)) return curveFolds(c);
  const cuts = c.nc.basis.joints(Math.max(1, c.nc.basis.p - 1));
  return c.period ? around([c.t0, ...cuts, c.t1], c.period) : cuts;
}

/** 곡선을 한 방향으로 민 곡면: u = 곡선 매개변수, v = 민 길이(벡터 배수) */
export class ExtrusionSurface extends Surface {
  readonly kind = 'extrusion';
  private dn: V3;
  /**
   * 422차: 쓸린 곡선이 민 방향을 품는 평면 위에만 있어(곧은 선 빼고 — 그것은 planar) 곡면이 평면 조각이다. 이 매개변수화는 평면에서
   * 굽어(원·꺾은선을 민 것) 면의 곧은 경계 모서리가 매개변수 공간에서 굽은 곡선인데, 다듬기가 그 현 위에 넣은 점이 면 밖에 놓였다 —
   * 면 쪽(brep.ts)이 경계 고리로 구한 평면으로 삼각화한다
   */
  readonly flat: boolean;
  constructor(
    readonly c: Curve,
    readonly d: V3,
  ) {
    super();
    this.u0 = c.t0;
    this.u1 = c.t1;
    this.periodU = c.period;
    this.dn = normalize(d);
    if (c.linear) this.planar = true;
    if (c instanceof BSplineCurve) this.maxStepU = (c.t1 - c.t0) / Math.max(2, c.bp.length - 1);
    // 420차: 쓸린 곡선이 한 점이면(조절점이 모두 같은 B-스플라인·점이 모두 같은 꺾은선·한 매개변수로 자른 곡선 — ISO 10303-42 4.5.23 curve IP2
    // 「호 길이 > 0」 밖) 곡면이 민 방향 선으로 무너진다. 경계가 곡면 위에서 넓이 없는 틈이 되어 정의역 전체로 가다 「경계 없는 면(정의역이 무한)」으로
    // 실제와 다른 까닭을 댔다. 421차: 쓸린 곡선이 민 방향과 나란한 직선(또는 그 방향 선 위에만 있는 꺾은선·B-스플라인)이어도 같다
    // (4.5.57 surface IP1 「넓이가 0이 아님」 밖)
    this.collapsed = lineCurve(c, this.dn);
    this.flat = !c.linear && !this.collapsed && planeCurve(c, this.dn);
    // 424차: 꺾은선(POLYLINE — 꼭짓점이 정수 매개변수)·1차 B-스플라인(안쪽 매듭)은 꼭짓점에서 곡선 미분이 끊겨 곡면이 그 민 선에서 꺾인다(닫힌 곡선은 빼고).
    // 427차: p차 B-스플라인은 안쪽 매듭 겹수가 p 이상이면 그 매듭에서 C0(B-스플라인 기저는 겹수 k인 매듭에서 C^(p−k))이라 같은 꼴로 꺾이고
    // (1차는 모든 안쪽 매듭), 이은 곡선(COMPOSITE_CURVE — 토막 k가 [k, k+1])은 토막 이음매 k에서 매개변수화의 미분이 끊긴다(curveFolds)
    if (!this.collapsed) this.foldsU = curveFolds(c);
  }
  override breaks(): [readonly number[], readonly number[]] {
    return [curveBreaks(this.c), []];
  }
  point(u: number, v: number): V3 {
    return addScaled(this.c.point(u), this.d, v);
  }
  override pointAt(u: number, v: number, out: Float64Array, i: number): void {
    const { d } = this;
    const c = this.c.point(u);
    out[i] = c[0] + d[0] * v;
    out[i + 1] = c[1] + d[1] * v;
    out[i + 2] = c[2] + d[2] * v;
  }
  override normalAt(u: number, v: number, out: Float64Array, i: number): void {
    this.crossAt(u, v, out, i);
  }
  override derivs(u: number, v: number): [V3, V3, V3] {
    return [this.point(u, v), this.c.d1(u), this.d];
  }
  override into(u: number, v: number, out: Float64Array): void {
    const { d } = this;
    this.c.into(u, C6);
    for (let k = 0; k < 3; k++) {
      out[k] = C6[k]! + d[k]! * v;
      out[k + 3] = C6[k + 3]!;
      out[k + 6] = d[k]!;
    }
  }
  /** 훑는 자리마다 쓸린 곡선의 점(셋씩) */
  private sweep: Float64Array | null = null;
  override dropCaches(): void {
    this.sweep = null;
    this.c.dropCaches();
  }
  /** 현 a + t(b − a)와 꺾임 선 c(uk) + v·d의 가장 가까운 두 점 — 현 안쪽(0 < t < 1)이고 두 점이 lim 안이면 */
  override foldCross(uk: number, a: V3, b: V3, lim: number): { t: number; v: number; p: V3 } | null {
    const e = sub(b, a);
    const w = sub(a, this.c.point(uk));
    const ee = dot(e, e);
    const ed = dot(e, this.d);
    const dd = dot(this.d, this.d);
    const den = ee * dd - ed * ed;
    if (!(den > 1e-12 * ee * dd)) return null;
    const t = (ed * dot(this.d, w) - dd * dot(e, w)) / den;
    const v = (ee * dot(this.d, w) - ed * dot(e, w)) / den;
    if (!(t > 1e-9 && t < 1 - 1e-9)) return null;
    const p = addScaled(a, e, t);
    return dist(p, this.point(uk, v)) <= lim ? { t, v, p } : null;
  }
  project(p: V3, hint?: readonly [number, number] | null): [number, number] {
    const l2 = dot(this.d, this.d) || 1;
    const vAt = (u: number) => dot(sub(p, this.c.point(u)), this.d) / l2;
    // 곡선이 민 방향에 수직인 평면에 있다고 보고 첫 추정
    const ref = this.c.point(Number.isFinite(this.c.t0) ? this.c.t0 : 0);
    const q = sub(p, scale(this.dn, dot(sub(p, ref), this.dn)));
    const u0 = this.c.project(q, hint ? hint[0] : undefined);
    let best = this.refineUV(p, u0, vAt(u0), 12);
    if (hint && best[2] > this.projTol) {
      const r = this.refineUV(p, hint[0], hint[1], 12);
      if (r[2] < best[2]) best = r;
    }
    if (best[2] > this.projTol && Number.isFinite(this.u0) && Number.isFinite(this.u1)) {
      // 곡선이 비스듬하면: u를 훑어 가장 가까운 곳에서 다시
      let bu = best[0];
      let bd = Infinity;
      const uAt = (i: number): number => this.u0 + ((this.u1 - this.u0) * i) / SWEEP;
      if (!this.sweep) {
        const at = new Float64Array((SWEEP + 1) * 3);
        for (let i = 0; i <= SWEEP; i++) at.set(this.c.point(uAt(i)), i * 3);
        this.sweep = at;
      }
      const at = this.sweep;
      // 민 방향에 직각인 거리로 먼저 거른다: 밀어 맞춘 점까지의 거리는 이것과 반올림만큼만 다르다
      const { dn } = this;
      let most = len(p);
      const flat = (i: number): number => {
        const x = p[0] - at[i * 3]!;
        const y = p[1] - at[i * 3 + 1]!;
        const z = p[2] - at[i * 3 + 2]!;
        const h = x * dn[0] + y * dn[1] + z * dn[2];
        return hypot3(x - dn[0] * h, y - dn[1] * h, z - dn[2] * h);
      };
      let near = Infinity;
      for (let i = 0; i <= SWEEP; i++) {
        near = Math.min(near, flat(i));
        most = Math.max(most, Math.abs(at[i * 3]!), Math.abs(at[i * 3 + 1]!), Math.abs(at[i * 3 + 2]!));
      }
      near += most * 1e-11;
      for (let i = 0; i <= SWEEP; i++) {
        if (flat(i) > near) continue;
        const u = uAt(i);
        const d = dist2(this.point(u, vAt(u)), p);
        if (d < bd) {
          bd = d;
          bu = u;
        }
      }
      const r = this.refineUV(p, bu, vAt(bu), 20);
      if (r[2] < best[2]) best = r;
    }
    return this.canon(best[0], best[1]);
  }
}

/** NURBS 곡면 */
export class BSplineSurface extends Surface {
  readonly kind = 'bspline';
  /**
   * 426차: 조절점이 모두 한 평면 위라(planeNet) 곡면이 평면 조각이다. 이 매개변수화는 평면에서 굽을 수 있어(쌍일차 사다리꼴·매듭에서 속도가
   * 꺾이는 곡면·2차·유리) 면의 곧은 경계가 매개변수 공간에서 굽은 곡선인데, 다듬기가 그 현 위에 넣은 점이 면 밖에 놓였다 — 면 쪽(brep.ts)이
   * 422·423차 돌출·회전 곡면처럼 경계 고리로 구한 평면으로 삼각화한다
   */
  readonly flat: boolean;
  private grid: Float64Array | null = null;
  private gu = 0;
  private gv = 0;
  constructor(
    readonly ns: NurbsSurface,
    eps: number,
  ) {
    super();
    this.u0 = ns.u0;
    this.u1 = ns.u1;
    this.v0 = ns.v0;
    this.v1 = ns.v1;
    const spansU = distinctCount(ns.bu.U, ns.bu.p, ns.bu.n) - 1;
    const spansV = distinctCount(ns.bv.U, ns.bv.p, ns.bv.n) - 1;
    // 매듭 구간이 많아도 굽음은 현 높이·각 검사가 잡는다: 간격 제한은 거칠게(놓친 굴곡 막기용)
    this.maxStepU = (this.u1 - this.u0) / Math.max(2, Math.min(Math.ceil(spansU / 2), 12));
    this.maxStepV = (this.v1 - this.v0) / Math.max(2, Math.min(Math.ceil(spansV / 2), 12));
    // 닫힘(주기)과 극점 찾기
    const K = 9;
    let closedU = true;
    let closedV = true;
    for (let k = 0; k < K; k++) {
      const v = this.v0 + ((this.v1 - this.v0) * k) / (K - 1);
      if (dist(this.point(this.u0, v), this.point(this.u1, v)) > eps) closedU = false;
      const u = this.u0 + ((this.u1 - this.u0) * k) / (K - 1);
      if (dist(this.point(u, this.v0), this.point(u, this.v1)) > eps) closedV = false;
    }
    if (closedU) this.periodU = this.u1 - this.u0;
    if (closedV) this.periodV = this.v1 - this.v0;
    const collapsed = (fixed: 0 | 1, value: number) => {
      const a = fixed === 0 ? this.v0 : this.u0;
      const b = fixed === 0 ? this.v1 : this.u1;
      const p0 = fixed === 0 ? this.point(value, a) : this.point(a, value);
      for (let k = 1; k < K; k++) {
        const t = a + ((b - a) * k) / (K - 1);
        const q = fixed === 0 ? this.point(value, t) : this.point(t, value);
        if (dist(p0, q) > eps) return false;
      }
      return true;
    };
    if (!closedU) {
      if (collapsed(0, this.u0)) this.poles.push({ fixed: 0, value: this.u0 });
      if (collapsed(0, this.u1)) this.poles.push({ fixed: 0, value: this.u1 });
    }
    if (!closedV) {
      if (collapsed(1, this.v0)) this.poles.push({ fixed: 1, value: this.v0 });
      if (collapsed(1, this.v1)) this.poles.push({ fixed: 1, value: this.v1 });
    }
    this.flat = planeNet(ns);
    // 562차: 겹수가 차수 이상인 매듭 가운데 곡면이 2° 넘게 꺾이는 것. 다듬기가 꺾임 선을 걸친 모서리를 거듭 나눴다(매끈하게 이은 매듭은 전과 같게 둔다)
    const cuts = (k: 0 | 1): number[] => {
      const lo = k ? this.v0 : this.u0;
      const hi = k ? this.v1 : this.u1;
      const [a, b] = k ? [this.u0, this.u1] : [this.v0, this.v1];
      const joints = (k ? ns.bv : ns.bu).joints();
      const ends = [lo, ...joints, hi];
      const turned = (i: number, j: number): boolean => {
        const [f, g] = [ends[i]! - (ends[i]! - ends[i - 1]!) * 1e-7, ends[j]! + (ends[j + 1]! - ends[j]!) * 1e-7];
        for (let q = 0; q < 7; q++) {
          const w = a + ((b - a) * (q + 0.5)) / 7;
          const [x, y] = [ns.eval(k ? w : f, k ? f : w, true)[1 + k]!, ns.eval(k ? w : g, k ? g : w, true)[1 + k]!];
          if (dot(x, y) < 0.9994 * len(x) * len(y)) return true;
        }
        return false;
      };
      const out = joints.filter((_, i) => turned(i + 1, i + 1));
      const shut = k ? closedV : closedU;
      const all = out.length || (shut && turned(ends.length - 1, 0)) ? [lo, ...out, hi] : [];
      if (k) this.foldsV = shut ? around(all, hi - lo) : out;
      else this.foldsU = shut ? around(all, hi - lo) : out;
      return all;
    };
    this.cuts = [cuts(0), cuts(1)];
  }
  override breaks(): [readonly number[], readonly number[]] {
    const at = (b: Basis, lo: number, hi: number, P: number): number[] => {
      const cuts = b.joints(Math.max(1, b.p - 1));
      return P ? around([lo, ...cuts, hi], P) : cuts;
    };
    return [at(this.ns.bu, this.u0, this.u1, this.periodU), at(this.ns.bv, this.v0, this.v1, this.periodV)];
  }
  /** 꺾임 선에서 나눈 토막의 경계(그 방향에 꺾임이 없으면 빈 목록) */
  private cuts: [number[], number[]] = [[], []];
  /** 되짚기를 이 토막 안에서만 한다: [u 처음, u 끝, v 처음, v 끝] */
  private piece: [number, number, number, number] | null = null;
  protected override clampU(u: number): number {
    return this.piece ? Math.min(Math.max(u, this.piece[0]), this.piece[1]) : super.clampU(u);
  }
  protected override clampV(v: number): number {
    return this.piece ? Math.min(Math.max(v, this.piece[2]), this.piece[3]) : super.clampV(v);
  }
  /**
   * 562차: 꺾임 선 건너의 이웃 토막에서도 찾아 가까운 쪽을 고른다 — 크게 꺾인 자리 곁의 점은 반대쪽 토막에도 가까운 자리가 있어 거기서 멈췄다
   * (curves.ts BSplineCurve.project와 같은 까닭)
   */
  private across(p: V3, res: [number, number, number]): [number, number, number] {
    const at = this.canon(res[0], res[1]);
    /** 방향마다 살필 토막: [처음, 끝, 시작할 자리] */
    const near = [0, 1].map((k): [number, number, number][] => {
      const [c, t] = [this.cuts[k]!, at[k]!];
      if (!c.length) return [[k ? this.v0 : this.u0, k ? this.v1 : this.u1, t]];
      const n = c.length - 1;
      let i = 0;
      while (i < n - 1 && c[i + 1]! <= t) i++;
      const out: [number, number, number][] = [];
      for (const j of [i, i - 1, i + 1]) {
        const m = (k ? this.periodV : this.periodU) > 0 ? (j + n) % n : j;
        if (m < 0 || m >= n) continue;
        // 끝은 토막 쪽 미분을 쓰도록 살짝 안쪽까지
        const end = c[m + 1]! - (c[m + 1]! - c[m]!) * 1e-10;
        out.push([c[m]!, end, j < i ? end : j > i ? c[m]! : t]);
      }
      return out;
    });
    for (const [u0, u1, u] of near[0]!)
      for (const [v0, v1, v] of near[1]!) {
        if (!(res[2] > 0)) return res;
        this.piece = [u0, u1, v0, v1];
        const r = this.refineUV(p, this.clampU(u), this.clampV(v));
        this.piece = null;
        if (r[2] < res[2]) res = r;
      }
    return res;
  }
  point(u: number, v: number): V3 {
    if (this.periodU > 0 || this.periodV > 0) [u, v] = this.wrapPeriodic(u, v);
    this.ns.pointAt(u, v, N3, 0);
    return [N3[0]!, N3[1]!, N3[2]!];
  }
  override pointAt(u: number, v: number, out: Float64Array, i: number): void {
    if (this.periodU > 0 || this.periodV > 0) [u, v] = this.wrapPeriodic(u, v);
    this.ns.pointAt(u, v, out, i);
  }
  override normalAt(u: number, v: number, out: Float64Array, i: number): void {
    this.crossAt(u, v, out, i);
  }
  override derivs(u: number, v: number): [V3, V3, V3] {
    if (this.periodU > 0 || this.periodV > 0) [u, v] = this.wrapPeriodic(u, v);
    const r = this.ns.eval(u, v, true);
    return [r[0]!, r[1]!, r[2]!];
  }
  override into(u: number, v: number, out: Float64Array): void {
    if (this.periodU > 0 || this.periodV > 0) [u, v] = this.wrapPeriodic(u, v);
    this.ns.into(u, v, out);
  }
  override hess(u: number, v: number): [V3, V3, V3] {
    const r = this.derivs2(u, v);
    return [r[3], r[4], r[5]];
  }
  override into2(u: number, v: number, out: Float64Array): void {
    if (this.periodU > 0 || this.periodV > 0) [u, v] = this.wrapPeriodic(u, v);
    this.ns.into2(u, v, out);
  }
  override derivs2(u: number, v: number): [V3, V3, V3, V3, V3, V3] {
    if (this.periodU > 0 || this.periodV > 0) [u, v] = this.wrapPeriodic(u, v);
    const r = this.ns.eval2(u, v);
    return [r[0]!, r[1]!, r[2]!, r[3]!, r[4]!, r[5]!];
  }
  private wrapPeriodic(u: number, v: number): [number, number] {
    if (this.periodU > 0 && (u < this.u0 || u > this.u1)) {
      const r = (u - this.u0) % this.periodU;
      u = this.u0 + (r < 0 ? r + this.periodU : r);
    }
    if (this.periodV > 0 && (v < this.v0 || v > this.v1)) {
      const r = (v - this.v0) % this.periodV;
      v = this.v0 + (r < 0 ? r + this.periodV : r);
    }
    return [u, v];
  }
  /** 되짚기 첫 짐작 격자(최대 48 × 48 점 — 곡면 정의에서 가장 큰 몫)를 버린다. 다음 되짚기에 같은 격자를 다시 만든다 */
  override dropCaches(): void {
    this.grid = null;
  }
  private buildGrid(): void {
    const ns = this.ns;
    this.gu = Math.min(48, Math.max(9, ns.nu * 2 + 1));
    this.gv = Math.min(48, Math.max(9, ns.nv * 2 + 1));
    const g = new Float64Array(this.gu * this.gv * 3);
    for (let i = 0; i < this.gu; i++)
      for (let j = 0; j < this.gv; j++) {
        const u = this.u0 + ((this.u1 - this.u0) * i) / (this.gu - 1);
        const v = this.v0 + ((this.v1 - this.v0) * j) / (this.gv - 1);
        ns.pointAt(u, v, g, (i * this.gv + j) * 3);
      }
    this.grid = g;
  }
  /** inner: 극선 위 격자 점(그 줄이 모두 한 점)은 건너뛴다 */
  private gridGuess(p: V3, inner = false): [number, number] {
    if (!this.grid) this.buildGrid();
    const g = this.grid!;
    let best = 0;
    let bestD = Infinity;
    const skip = inner ? this.poles.map((k) => [k.fixed, (k.fixed ? k.value === this.v0 : k.value === this.u0) ? 0 : (k.fixed ? this.gv : this.gu) - 1] as const) : [];
    for (let q = 0; q < g.length; q += 3) {
      if (skip.some(([d, i]) => (d ? (q / 3) % this.gv : Math.floor(q / 3 / this.gv)) === i)) continue;
      const x = g[q]! - p[0];
      const y = g[q + 1]! - p[1];
      const z = g[q + 2]! - p[2];
      const d = x * x + y * y + z * z;
      if (d < bestD) {
        bestD = d;
        best = q / 3;
      }
    }
    const i = Math.floor(best / this.gv);
    const j = best % this.gv;
    return [this.u0 + ((this.u1 - this.u0) * i) / (this.gu - 1), this.v0 + ((this.v1 - this.v0) * j) / (this.gv - 1)];
  }
  /**
   * 609차: 용수철처럼 곁을 지나는 다른 바퀴의 격자 점이 제 바퀴의 것보다 가까우면 거기서 시작해 그 바퀴에 멈췄다(구멍 고리의 처음 네 점이 다른 바퀴로 가 구멍을 잃음). 격자에서 거리가 골을 이루는 다른 자리들에서도
   * 시작해 본다. 격자 점에서 이웃 점까지의 거리만큼 다가가도 지금 답보다 멀면 그 골에는 더 가까운 자리가 없다. 일의 양: 되짚은 점이 허용을 벗어난 때만, 격자 한 번과 골의 수(많아야 여덟)
   */
  private otherTurns(p: V3, res: [number, number, number]): [number, number, number] {
    const [g, nu, nv] = [this.grid!, this.gu, this.gv];
    const d = new Float64Array(nu * nv);
    for (let q = 0; q < d.length; q++) d[q] = Math.hypot(g[q * 3]! - p[0], g[q * 3 + 1]! - p[1], g[q * 3 + 2]! - p[2]);
    const seeds: number[] = [];
    for (let i = 0; i < nu; i++)
      for (let j = 0; j < nv; j++) {
        const q = i * nv + j;
        let step = 0;
        let low = true;
        for (let a = Math.max(0, i - 1); low && a <= Math.min(nu - 1, i + 1); a++)
          for (let b = Math.max(0, j - 1); b <= Math.min(nv - 1, j + 1); b++) {
            const r = a * nv + b;
            if (d[r]! < d[q]!) {
              low = false;
              break;
            }
            step = Math.max(step, Math.hypot(g[r * 3]! - g[q * 3]!, g[r * 3 + 1]! - g[q * 3 + 1]!, g[r * 3 + 2]! - g[q * 3 + 2]!));
          }
        if (low && d[q]! - step < res[2]) seeds.push(q);
      }
    for (const q of seeds.sort((a, b) => d[a]! - d[b]!).slice(0, 8)) {
      const r = this.refineUV(p, this.u0 + ((this.u1 - this.u0) * Math.floor(q / nv)) / (nu - 1), this.v0 + ((this.v1 - this.v0) * (q % nv)) / (nv - 1));
      if (r[2] < res[2]) res = r;
      if (res[2] <= this.projTol) break;
    }
    return res;
  }
  project(p: V3, hint?: readonly [number, number] | null): [number, number] {
    let res: [number, number, number] | null = null;
    if (hint) res = this.refineUV(p, hint[0], hint[1]);
    if (!res || res[2] > this.projTol) {
      const g = this.gridGuess(p);
      const r2 = this.refineUV(p, g[0], g[1]);
      if (!res || r2[2] < res[2]) res = r2;
      // 513차: 극점 가까운 점은 가장 가까운 격자 점이 극점이라 극선 위 아무 값에서 시작해 한 변이 0인 미분으로 제자리에 머물렀다(반쪽 구의 먼 자오선 점이
      // 극점 (0, 0)으로 — 면이 접혀 구 부피 112.7 → 72.4) — 극선 밖 가장 가까운 격자 점에서 다시
      if (res[2] > this.projTol && this.poles.length) {
        const i = this.gridGuess(p, true);
        const r3 = this.refineUV(p, i[0], i[1]);
        if (r3[2] < res[2]) res = r3;
      }
      if (res[2] > this.projTol) res = this.otherTurns(p, res);
    }
    if (this.cuts[0].length || this.cuts[1].length) res = this.across(p, res);
    return this.canon(res[0], res[1]);
  }
}

function distinctCount(U: Float64Array, p: number, n: number): number {
  let c = 0;
  let last = NaN;
  for (let i = p; i <= n + 1; i++) {
    if (U[i] !== last) c++;
    last = U[i]!;
  }
  return c;
}

/**
 * 426차: 조절점이 모두 한 평면 위인지 — 첫 조절점에서 가장 먼 조절점의 선과, 그 선에서 가장 먼 조절점으로 평면을 정하고 모든 조절점이 그
 * 평면의 허용(planeCurve와 같은 좌표 크기 × 1e-9) 안이면 참. 곡면 점은 무게 합으로 나눈 조절점의 아핀 결합(ISO 10303-42
 * b_spline_surface·rational_b_spline_surface 정의식)이라 무게가 달라도 곡면이 그 평면 위다. 조절점이 한 점·한 선 위(평면을 못 정함)거나
 * 무게가 양수가 아니면(rational_b_spline_surface WHERE 규칙 weights_positive 밖) 거짓
 */
function planeNet(ns: NurbsSurface): boolean {
  const count = ns.nu * ns.nv;
  if (count < 3) return false;
  for (let k = 0; k < count; k++) if (!(ns.cw[k * 4 + 3]! > 0)) return false;
  const P: V3[] = [];
  for (let i = 0; i < ns.nu; i++) for (let j = 0; j < ns.nv; j++) P.push(ns.ctrl(i, j));
  const p0 = P[0]!;
  const size = 1 + Math.max(Math.abs(p0[0]), Math.abs(p0[1]), Math.abs(p0[2]));
  let e: V3 = [0, 0, 0];
  for (const p of P) {
    const q = sub(p, p0);
    if (len(q) > len(e)) e = q;
  }
  if (!(len(e) > 1e-9 * size)) return false;
  const dn = normalize(e);
  let far: V3 = [0, 0, 0];
  for (const p of P) {
    const q = sub(p, p0);
    const off = sub(q, scale(dn, dot(q, dn)));
    if (len(off) > len(far)) far = off;
  }
  const m = cross(dn, far);
  if (!(len(far) > 1e-9 * size) || !(len(m) > 0)) return false;
  const n = normalize(m);
  for (const p of P) {
    const q = sub(p, p0);
    if (!(Math.abs(dot(q, n)) <= 1e-9 * (size + len(q)))) return false;
  }
  return true;
}

/** 바탕 곡면을 법선 방향으로 띄운 곡면 */
export class OffsetSurface extends Surface {
  readonly kind = 'offset';
  constructor(
    readonly base: Surface,
    readonly d: number,
  ) {
    super();
    this.periodU = base.periodU;
    this.periodV = base.periodV;
    this.u0 = base.u0;
    this.u1 = base.u1;
    this.v0 = base.v0;
    this.v1 = base.v1;
    this.poles = base.poles;
    this.planar = base.planar;
    this.maxStepU = base.maxStepU;
    this.maxStepV = base.maxStepV;
    // 514차: 원뿔을 안으로 띄우면(d < 0) 바탕 꼭짓점이 아니라 바탕 반지름이 |d|·cos α인 원에서 축에 닿는다(법선의 지름 성분이 cos α) — 거기가 극점이고
    // 그 너머(바탕 꼭짓점까지)는 축을 넘어 접힌 곡면이다. 바탕 꼭짓점을 극점으로 쓰면 꼭짓점까지 가는 면이 접혀 넓이 83.2 → 104.3으로 그려졌다
    if (base instanceof ConeSurface && base.poles.length && d < 0) {
      const vp = (-d / Math.hypot(1, base.t) - base.r) / base.t;
      if (base.t > 0) this.v0 = vp;
      else this.v1 = vp;
      this.poles = [{ fixed: 1, value: vp }];
    }
    // 420차: 띄움 거리가 바탕의 곡률 반지름을 모두 상쇄하면(원기둥·구 거리 = −반지름, 원환 거리 = −관 반지름) 곡면이 축 선·한 점·중심 원으로
    // 무너진다 — offset_surface에는 값 WHERE가 없어 거리 값은 맞지만 결과가 ISO 10303-42 4.5.57 surface IP1 「넓이가 0이 아님」 밖이다.
    // 경계 모서리는 그 위에 없어, 원기둥 꼴은 띄움을 무시한 바탕 자리에, 구·원환 꼴은 중심 점·원까지 모이는 뾰족한 삼각형으로 말없이 그려졌다
    this.collapsed = base.collapsed || (!base.planar && d !== 0 && this.arealess());
  }
  /** 정의역 안 5 × 5점에서 넓이 요소(|∂u × ∂v|)가 모두 바탕의 1e-6배 아래인지(바탕이 특이점인 표본은 뺌 — 남은 표본이 없으면 아님) */
  private arealess(): boolean {
    const span = (a: number, b: number): [number, number] =>
      Number.isFinite(a) ? (Number.isFinite(b) ? [a, b] : [a, a + 2]) : Number.isFinite(b) ? [b - 2, b] : [-1, 1];
    const [ua, ub] = span(this.u0, this.u1);
    const [va, vb] = span(this.v0, this.v1);
    let seen = 0;
    for (let i = 1; i <= 5; i++)
      for (let j = 1; j <= 5; j++) {
        const u = ua + ((ub - ua) * i) / 6;
        const v = va + ((vb - va) * j) / 6;
        const [, bu, bv] = this.base.derivs(u, v);
        const area = len(cross(bu, bv));
        if (!(area > 0 && Number.isFinite(area))) continue;
        const [, su, sv] = this.derivs(u, v);
        if (!(len(cross(su, sv)) <= area * 1e-6)) return false;
        seen++;
      }
    return seen > 0;
  }
  point(u: number, v: number): V3 {
    return addScaled(this.base.point(u, v), this.base.normal(u, v), this.d);
  }
  override pointAt(u: number, v: number, out: Float64Array, i: number): void {
    const { d } = this;
    this.base.normalAt(u, v, out, i);
    const x = out[i]! * d;
    const y = out[i + 1]! * d;
    const z = out[i + 2]! * d;
    this.base.pointAt(u, v, out, i);
    out[i] = out[i]! + x;
    out[i + 1] = out[i + 1]! + y;
    out[i + 2] = out[i + 2]! + z;
  }
  override normalAt(u: number, v: number, out: Float64Array, i: number): void {
    this.base.normalAt(u, v, out, i);
  }
  override normal(u: number, v: number): V3 {
    return this.base.normal(u, v);
  }
  project(p: V3, hint?: readonly [number, number] | null): [number, number] {
    this.base.projTol = this.projTol;
    return this.base.project(p, hint);
  }
  override dropCaches(): void {
    this.base.dropCaches();
  }
}
