/**
 * B-스플라인·NURBS 계산(교과서 식: 매듭 구간 찾기, Cox–de Boor 기저와 도함수, 동차 좌표 유리 곡선·곡면).
 */
import type { V3 } from './math';

/**
 * 받는 B-스플라인 차수 상한. ISO 10303-42는 상한을 두지 않지만 CAD 커널은 25쯤에서 막고(Open CASCADE 25), 로컬 표본 872개의 최고 차수는 11이다.
 * 깨진 파일의 차수 1E9는 매듭 벡터·기저 계산 배열(차수²)이 끝없이 커진다
 */
export const MAX_DEGREE = 64;

/**
 * 매듭 배수·값에서 전체 매듭 벡터를 만든다. 개수가 맞지 않으면 양 끝을 늘이거나 줄여 맞춘다.
 * 배수 합이 필요한 수(조절점 수 + 차수 + 1)와 터무니없이 다르면(깨진 파일의 배수 1E9, 조절점만 백만 개로 불어난 목록 등) 빈 벡터 —
 * 부르는 쪽이 개수를 보고 버린다(그대로 두면 배열이 끝없이 커지거나 양 끝 늘이기가 제곱 시간이 된다)
 */
export function expandKnots(mults: number[], knots: number[], degree: number, nCtrl: number): Float64Array {
  const need = nCtrl + degree + 1;
  let total = 0;
  for (let i = 0; i < knots.length; i++) {
    const m = Math.max(0, Math.round(mults[i] ?? 1));
    if (m > 0) total += m;
    // 매듭 값은 유한하고 줄지 않아야 한다(ISO 10303-42) — NaN·무한·거꾸로 간 매듭은 기저 계산이 NaN이 된다
    if (!Number.isFinite(knots[i]!) || (i > 0 && knots[i]! < knots[i - 1]!)) return new Float64Array(0);
  }
  if (total > 2 * need + 64 || 2 * total + 64 < need) return new Float64Array(0);
  // 432차: 안 매듭(배수 > 0인 처음·끝 매듭 값 밖)의 배수 ≤ 차수(ISO 10303-42 constraints_param_b_spline — 같은 값을 되풀이해 적으면 그 합).
  // 넘으면 곡선이 그 매듭에서 끊기고(차수 + 1을 넘으면 조절점도 건너뜀) 그린 선·면이 끊긴 두 토막을 없는 선분·띠로 이었다 — Open CASCADE도 거절한다
  let first = -1;
  let last = -1;
  for (let i = 0; i < knots.length; i++) {
    if (Math.round(mults[i] ?? 1) > 0) {
      if (first < 0) first = i;
      last = i;
    }
  }
  let run = 0;
  for (let i = 0; i < knots.length; i++) {
    const m = Math.max(0, Math.round(mults[i] ?? 1));
    run = i > 0 && knots[i] === knots[i - 1] ? run + m : m;
    if (first >= 0 && run > degree && knots[i]! > knots[first]! && knots[i]! < knots[last]!) return new Float64Array(0);
  }
  const out: number[] = [];
  for (let i = 0; i < knots.length; i++) {
    const m = Math.max(0, Math.round(mults[i] ?? 1));
    for (let k = 0; k < m; k++) out.push(knots[i]!);
  }
  while (out.length < need && out.length > 0) {
    // 끝 매듭이 하나 모자란 파일(clamped인데 배수 p): 양 끝을 번갈아 늘인다
    if (out.length % 2 === 0) out.push(out[out.length - 1]!);
    else out.unshift(out[0]!);
  }
  while (out.length > need) {
    if (out.length % 2 === 0) out.pop();
    else out.shift();
  }
  // 434차: 끝 매듭(처음·끝 값)의 배수 ≤ 차수 + 1(ISO 10303-42 constraints_param_b_spline — 같은 값을 되풀이해 적으면 그 합). 넘으면 첫(끝) 기저 함수가
  // 늘 0이라 그 조절점을 말없이 건너뛰어 곡선이 첫·끝 조절점에 닿지 않았다 — Open CASCADE도 거절한다. 위 양 끝 맞추기로 정상 벡터가 되면 그대로 두고,
  // 맞춘 벡터에도 앞·뒤 같은 값이 차수 + 1을 넘게 남을 때만 버린다(파일 끝 배수는 정상인데 늘이기로 생긴 꼴은 배수 합 맞추기 — 결정 거리)
  if (first >= 0 && knots[last]! > knots[first]!) {
    let head = 0;
    let tail = 0;
    for (let i = 0; i < knots.length; i++) {
      const m = Math.max(0, Math.round(mults[i] ?? 1));
      if (knots[i] === knots[first]) head += m;
      if (knots[i] === knots[last]) tail += m;
    }
    if (head > degree + 1 || tail > degree + 1) {
      let a = 1;
      while (a < out.length && out[a] === out[0]) a++;
      let b = 1;
      while (b < out.length && out[out.length - 1 - b] === out[out.length - 1]) b++;
      if (a > degree + 1 || b > degree + 1) return new Float64Array(0);
    }
  }
  return Float64Array.from(out);
}

/** 균일 매듭(UNIFORM_*): -p … n */
export function uniformKnots(degree: number, nCtrl: number): Float64Array {
  const k = new Float64Array(nCtrl + degree + 1);
  for (let i = 0; i < k.length; i++) k[i] = i - degree;
  return k;
}

/** 준균일 매듭(QUASI_UNIFORM_*): 양 끝 p+1겹, 안은 균일 */
export function quasiUniformKnots(degree: number, nCtrl: number): Float64Array {
  const k = new Float64Array(nCtrl + degree + 1);
  const inner = nCtrl - degree;
  for (let i = 0; i < k.length; i++) k[i] = Math.min(Math.max(i - degree, 0), inner);
  return k;
}

/** 조각 베지어 매듭(BEZIER_*): 끝 p+1겹, 안쪽 p겹 */
export function bezierKnots(degree: number, nCtrl: number): Float64Array {
  const k: number[] = [];
  const segs = Math.max(1, Math.round((nCtrl - 1) / Math.max(1, degree)));
  for (let i = 0; i <= degree; i++) k.push(0);
  for (let s = 1; s < segs; s++) for (let i = 0; i < degree; i++) k.push(s);
  for (let i = 0; i <= degree; i++) k.push(segs);
  return expandKnots(
    k.map(() => 1),
    k,
    degree,
    nCtrl,
  );
}

/** 한 방향 기저 함수 계산기 */
export class Basis {
  readonly p: number;
  readonly U: Float64Array;
  /** 조절점 수 - 1 */
  readonly n: number;
  readonly lo: number;
  readonly hi: number;
  /** 셈하는 차수의 기저 값, p − 2차 값과 그것을 올릴 때의 매듭 차이(2차 도함수) */
  private row: Float64Array;
  private low: Float64Array;
  private gap: Float64Array;
  /** 마지막에 찾은 구간(span)과, ders에 든 답의 자리 · 구간 · 도함수 차수 */
  private last: number;
  private at = NaN;
  private seg = -1;
  private deep = -1;
  /** ders[k*(p+1)+j]: k차 도함수, j번째 기저 */
  readonly ders: Float64Array;

  constructor(degree: number, knots: Float64Array) {
    this.p = Math.max(1, degree);
    this.U = knots;
    this.n = knots.length - this.p - 2;
    this.lo = knots[this.p]!;
    this.hi = knots[this.n + 1]!;
    const p1 = this.p + 1;
    this.row = new Float64Array(p1);
    this.low = new Float64Array(p1);
    this.gap = new Float64Array(p1);
    this.last = this.p;
    this.ders = new Float64Array(3 * p1);
  }

  /** 정의역 안쪽에서 겹수가 times 이상인 매듭 — 기저는 겹수 k인 매듭에서 C^(p−k)라, 차수면 꺾일 수 있는 곳이고 차수 − 1이면 곡률이 끊기는 곳이다 */
  joints(times = this.p): number[] {
    const { U, p, n } = this;
    const out: number[] = [];
    for (let i = p + 1; i <= n; ) {
      let j = i;
      while (j < U.length && U[j] === U[i]) j++;
      if (U[i]! > this.lo && U[i]! < this.hi && j - i >= times) out.push(U[i]!);
      i = j;
    }
    return out;
  }

  /** 매듭 구간 번호(U[s] ≤ u < U[s+1], 끝은 마지막 유효 구간) */
  span(u: number): number {
    const U = this.U;
    const n = this.n;
    const p = this.p;
    if (Number.isNaN(u)) return p;
    if (u >= U[n + 1]!) {
      let s = n;
      while (s > p && U[s]! >= U[s + 1]!) s--;
      return s;
    }
    if (u <= U[p]!) {
      let s = p;
      while (s < n && U[s]! >= U[s + 1]!) s++;
      return s;
    }
    // 되짚기와 적분은 같은 구간을 거듭 묻는다(구간끼리 겹치지 않아 어떻게 찾아도 같은 답)
    const k = this.last;
    if (u >= U[k]! && u < U[k + 1]!) return k;
    let low = p;
    let high = n + 1;
    let mid = (low + high) >> 1;
    while (u < U[mid]! || u >= U[mid + 1]!) {
      if (u < U[mid]!) high = mid;
      else low = mid;
      mid = (low + high) >> 1;
    }
    this.last = mid;
    return mid;
  }

  /**
   * 구간 s에서 기저 함수와 nd차(≤ 2)까지 도함수를 ders에 채운다.
   * 586차: 차수를 올리는 셈(The NURBS Book A2.2)을 한 줄에서 하고, 도함수의 되풀이(A2.3)를 2차까지 풀어 마지막 차수와 함께 적는다.
   * 곱하고 나누는 차례는 표를 만들던 때와 같아 비트까지 같다. 질량 속성 적분은 이 물음이 시간의 4분의 1이었다
   */
  eval(s: number, u: number, nd: number): void {
    // 앞과 같은 자리면 이미 채워져 있다: 곡면의 가장자리를 따라 되짚으면 한 방향은 줄곧 같은 값이다(0과 −0은 다른 자리로 본다)
    if (u === this.at && s === this.seg && nd <= this.deep && (u !== 0 || 1 / u === 1 / this.at)) return;
    this.at = u;
    this.seg = s;
    this.deep = nd;
    const { p, U, row, ders } = this;
    if (p === 3 && nd < 2) return this.cubic(s, u, nd);
    if (p === 1) return this.linear(s, u);
    if (p === 2 && nd < 2) return this.square(s, u);
    const p1 = p + 1;
    row[0] = 1;
    // 1 ~ p − 1차 값을 row에서 고쳐 쓴다. i번째 매듭 차이는 (U[s+1+i] − u) + (u − U[s+1+i−j])
    for (let j = 1; j < p; j++) {
      if (nd > 1 && j === p - 1) this.keep(s, u, j);
      let saved = 0;
      for (let i = 0, k = s + 1; i < j; i++, k++) {
        const b = U[k]! - u;
        const a = u - U[k - j]!;
        const e = b + a;
        const t = e !== 0 ? row[i]! / e : 0;
        row[i] = saved + b * t;
        saved = a * t;
      }
      row[j] = saved;
    }
    let saved = 0;
    if (nd <= 0) {
      for (let i = 0, k = s + 1; i < p; i++, k++) {
        const b = U[k]! - u;
        const a = u - U[k - p]!;
        const e = b + a;
        const t = e !== 0 ? row[i]! / e : 0;
        ders[i] = saved + b * t;
        saved = a * t;
      }
      ders[p] = saved;
      return;
    }
    // 앞 기저의 역수 g0와 값 m0: 1차 도함수는 (앞 값 ÷ 앞 차이) − (제 값 ÷ 제 차이)
    let g0 = 0;
    let m0 = 0;
    const { low, gap } = this;
    const two = nd > 1 && p > 1;
    for (let i = 0, k = s + 1; i < p; i++, k++) {
      const b = U[k]! - u;
      const a = u - U[k - p]!;
      const e = b + a;
      const m = row[i]!;
      const t = e !== 0 ? m / e : 0;
      const g = e !== 0 ? 1 / e : 0;
      ders[i] = saved + b * t;
      saved = a * t;
      ders[p1 + i] = (g0 * m0 + -g * m) * p;
      if (two) {
        // 2차의 계수는 이웃한 두 역수의 차이를 한 차수 밑의 매듭 차이로 다시 나눈 것
        let d = 0;
        if (i > 1) {
          const w = gap[i - 2]!;
          d = (w !== 0 ? g0 / w : 0) * low[i - 2]!;
        }
        if (i > 0) {
          const w = gap[i - 1]!;
          d += (w !== 0 ? (-g - g0) / w : 0) * low[i - 1]!;
        }
        if (i < p - 1) {
          const w = gap[i]!;
          d += (w !== 0 ? g / w : 0) * low[i]!;
        }
        ders[2 * p1 + i] = d * (p * (p - 1));
      }
      g0 = g;
      m0 = m;
    }
    ders[p] = saved;
    ders[p1 + p] = g0 * m0 * p;
    if (two) {
      const w = gap[p - 2]!;
      ders[2 * p1 + p] = (w !== 0 ? g0 / w : 0) * low[p - 2]! * (p * (p - 1));
    }
  }

  /** 1차(괘선면 · 꺾인 선)의 eval: 도함수까지 늘 적는다 */
  private linear(s: number, u: number): void {
    const { U, ders } = this;
    const b = U[s + 1]! - u;
    const a = u - U[s]!;
    const e = b + a;
    const g = e !== 0 ? 1 / e : 0;
    ders[0] = 0 + b * g;
    ders[1] = a * g;
    ders[2] = 0 + -g;
    ders[3] = g;
  }

  /** 2차의 eval: 1차 도함수까지 늘 적는다 */
  private square(s: number, u: number): void {
    const { U, ders } = this;
    const l1 = u - U[s]!;
    const r1 = U[s + 1]! - u;
    const l2 = u - U[s - 1]!;
    const r2 = U[s + 2]! - u;
    let e = r1 + l1;
    let t = e !== 0 ? 1 / e : 0;
    const a0 = 0 + r1 * t;
    const a1 = l1 * t;
    e = r1 + l2;
    t = e !== 0 ? a0 / e : 0;
    const g0 = e !== 0 ? 1 / e : 0;
    ders[0] = 0 + r1 * t;
    const saved = l2 * t;
    e = r2 + l1;
    t = e !== 0 ? a1 / e : 0;
    const g1 = e !== 0 ? 1 / e : 0;
    ders[1] = saved + r2 * t;
    ders[2] = l1 * t;
    ders[3] = (0 + -g0 * a0) * 2;
    ders[4] = (g0 * a0 + -g1 * a1) * 2;
    ders[5] = g1 * a1 * 2;
  }

  /** 2차 도함수에 쓸 j − 1차 값과 j차로 올릴 때의 매듭 차이 */
  private keep(s: number, u: number, j: number): void {
    for (let i = 0; i < j; i++) {
      this.low[i] = this.row[i]!;
      this.gap[i] = this.U[s + 1 + i]! - u + (u - this.U[s + 1 + i - j]!);
    }
  }

  /** 3차(CAD가 쓰는 곡선 · 곡면의 거의 전부)의 eval: 위의 되풀이를 그대로 푼 것 */
  private cubic(s: number, u: number, nd: number): void {
    const U = this.U;
    const o = this.ders;
    const l1 = u - U[s]!;
    const r1 = U[s + 1]! - u;
    const l2 = u - U[s - 1]!;
    const r2 = U[s + 2]! - u;
    const l3 = u - U[s - 2]!;
    const r3 = U[s + 3]! - u;
    // 1차 a0 a1 → 2차 b0 b1 b2 → 3차
    let e = r1 + l1;
    let t = e !== 0 ? 1 / e : 0;
    const a0 = 0 + r1 * t;
    const a1 = l1 * t;
    e = r1 + l2;
    t = e !== 0 ? a0 / e : 0;
    const b0 = 0 + r1 * t;
    let saved = l2 * t;
    e = r2 + l1;
    t = e !== 0 ? a1 / e : 0;
    const b1 = saved + r2 * t;
    const b2 = l1 * t;
    const d0 = r1 + l3;
    t = d0 !== 0 ? b0 / d0 : 0;
    o[0] = 0 + r1 * t;
    saved = l3 * t;
    const d1 = r2 + l2;
    t = d1 !== 0 ? b1 / d1 : 0;
    o[1] = saved + r2 * t;
    saved = l2 * t;
    const d2 = r3 + l1;
    t = d2 !== 0 ? b2 / d2 : 0;
    o[2] = saved + r3 * t;
    o[3] = l1 * t;
    if (nd <= 0) return;
    const k0 = d0 !== 0 ? 1 / d0 : 0;
    const k1 = d1 !== 0 ? 1 / d1 : 0;
    const k2 = d2 !== 0 ? 1 / d2 : 0;
    o[4] = (0 + -k0 * b0) * 3;
    o[5] = (k0 * b0 + -k1 * b1) * 3;
    o[6] = (k1 * b1 + -k2 * b2) * 3;
    o[7] = k2 * b2 * 3;
  }
}

/** NURBS 곡선(동차 조절점 xw,yw,zw,w) */
export class NurbsCurve {
  readonly basis: Basis;
  /** 동차 조절점 4개씩 */
  readonly cw: Float64Array;
  readonly rational: boolean;
  readonly t0: number;
  readonly t1: number;

  constructor(degree: number, knots: Float64Array, ctrl: V3[], weights: number[] | null) {
    this.basis = new Basis(degree, knots);
    const n = ctrl.length;
    this.cw = new Float64Array(n * 4);
    this.rational = !!weights && weights.some((w) => Math.abs(w - 1) > 1e-12);
    for (let i = 0; i < n; i++) {
      const w = weights ? (weights[i] ?? 1) : 1;
      const c = ctrl[i]!;
      this.cw[i * 4] = c[0] * w;
      this.cw[i * 4 + 1] = c[1] * w;
      this.cw[i * 4 + 2] = c[2] * w;
      this.cw[i * 4 + 3] = w;
    }
    this.t0 = this.basis.lo;
    this.t1 = this.basis.hi;
  }

  /** 점과 nd차(≤2) 도함수: out[0]=점, out[1]=1차, out[2]=2차 */
  evalDerivs(t: number, nd: number): V3[] {
    const b = this.basis;
    const p = b.p;
    const p1 = p + 1;
    t = Math.min(Math.max(t, this.t0), this.t1);
    const s = b.span(t);
    b.eval(s, t, nd);
    const D = b.ders;
    const cw = this.cw;
    const A: number[][] = [];
    for (let k = 0; k <= nd; k++) {
      let x = 0, y = 0, z = 0, w = 0;
      if (k <= p) {
        for (let j = 0; j <= p; j++) {
          const N = D[k * p1 + j]!;
          if (N === 0) continue;
          const q = (s - p + j) * 4;
          x += N * cw[q]!;
          y += N * cw[q + 1]!;
          z += N * cw[q + 2]!;
          w += N * cw[q + 3]!;
        }
      }
      A.push([x, y, z, w]);
    }
    const w0 = A[0]![3]! || 1;
    const C0: V3 = [A[0]![0]! / w0, A[0]![1]! / w0, A[0]![2]! / w0];
    const out: V3[] = [C0];
    if (nd >= 1) {
      const w1 = A[1]![3]!;
      const C1: V3 = [(A[1]![0]! - w1 * C0[0]) / w0, (A[1]![1]! - w1 * C0[1]) / w0, (A[1]![2]! - w1 * C0[2]) / w0];
      out.push(C1);
      if (nd >= 2) {
        const w2 = A[2]![3]!;
        out.push([
          (A[2]![0]! - 2 * w1 * C1[0] - w2 * C0[0]) / w0,
          (A[2]![1]! - 2 * w1 * C1[1] - w2 * C0[1]) / w0,
          (A[2]![2]! - 2 * w1 * C1[2] - w2 * C0[2]) / w0,
        ]);
      }
    }
    return out;
  }

  /** evalDerivs(t, 1)의 점과 1차 도함수를 out[0…5]에(581차: 비트까지 같은 셈이고 배열을 만들지 않는다) */
  into(t: number, out: Float64Array): void {
    const b = this.basis;
    const p = b.p;
    const p1 = p + 1;
    t = Math.min(Math.max(t, this.t0), this.t1);
    const s = b.span(t);
    b.eval(s, t, 1);
    const D = b.ders;
    const cw = this.cw;
    let x0 = 0, y0 = 0, z0 = 0, w0 = 0, x1 = 0, y1 = 0, z1 = 0, w1 = 0;
    for (let j = 0; j <= p; j++) {
      const q = (s - p + j) * 4;
      const x = cw[q]!, y = cw[q + 1]!, z = cw[q + 2]!, w = cw[q + 3]!;
      const N = D[j]!;
      const M = D[p1 + j]!;
      if (N !== 0) {
        x0 += N * x;
        y0 += N * y;
        z0 += N * z;
        w0 += N * w;
      }
      if (M !== 0) {
        x1 += M * x;
        y1 += M * y;
        z1 += M * z;
        w1 += M * w;
      }
    }
    w0 = w0 || 1;
    x0 /= w0;
    y0 /= w0;
    z0 /= w0;
    out[0] = x0;
    out[1] = y0;
    out[2] = z0;
    out[3] = (x1 - w1 * x0) / w0;
    out[4] = (y1 - w1 * y0) / w0;
    out[5] = (z1 - w1 * z0) / w0;
  }

  /** evalDerivs(t, 0)의 점(비트까지 같은 셈) */
  point(t: number): V3 {
    const { basis: b, cw } = this;
    const p = b.p;
    t = Math.min(Math.max(t, this.t0), this.t1);
    const s = b.span(t);
    b.eval(s, t, 0);
    const D = b.ders;
    let x = 0, y = 0, z = 0, w = 0;
    for (let j = 0; j <= p; j++) {
      const N = D[j]!;
      if (N === 0) continue;
      const q = (s - p + j) * 4;
      x += N * cw[q]!;
      y += N * cw[q + 1]!;
      z += N * cw[q + 2]!;
      w += N * cw[q + 3]!;
    }
    w = w || 1;
    return [x / w, y / w, z / w];
  }

  /** 서로 다른 매듭 값(구간 안) */
  breakpoints(): number[] {
    const U = this.basis.U;
    const out: number[] = [];
    for (let i = this.basis.p; i <= this.basis.n + 1; i++) {
      const u = U[i]!;
      if (!out.length || u > out[out.length - 1]!) out.push(u);
    }
    return out;
  }
}

/** NURBS 곡면. 조절점 [i][j]: i는 u 방향, j는 v 방향 */
export class NurbsSurface {
  readonly bu: Basis;
  readonly bv: Basis;
  readonly nu: number;
  readonly nv: number;
  readonly cw: Float64Array;
  readonly rational: boolean;
  readonly u0: number;
  readonly u1: number;
  readonly v0: number;
  readonly v1: number;
  private tmp: Float64Array;

  constructor(du: number, dv: number, ku: Float64Array, kv: Float64Array, ctrl: V3[][], weights: number[][] | null) {
    this.bu = new Basis(du, ku);
    this.bv = new Basis(dv, kv);
    this.nu = ctrl.length;
    this.nv = ctrl[0]?.length ?? 0;
    this.cw = new Float64Array(this.nu * this.nv * 4);
    let rational = false;
    for (let i = 0; i < this.nu; i++)
      for (let j = 0; j < this.nv; j++) {
        const w = weights ? (weights[i]?.[j] ?? 1) : 1;
        if (Math.abs(w - 1) > 1e-12) rational = true;
        const c = ctrl[i]![j] ?? [0, 0, 0];
        const q = (i * this.nv + j) * 4;
        this.cw[q] = c[0] * w;
        this.cw[q + 1] = c[1] * w;
        this.cw[q + 2] = c[2] * w;
        this.cw[q + 3] = w;
      }
    this.rational = rational;
    this.u0 = this.bu.lo;
    this.u1 = this.bu.hi;
    this.v0 = this.bv.lo;
    this.v1 = this.bv.hi;
    this.tmp = new Float64Array(18);
  }

  /** 점(와 1차 편도함수): out = [S, Su, Sv] */
  eval(u: number, v: number, derivs: boolean): V3[] {
    const t = this.tmp;
    if (!derivs) {
      this.pointAt(u, v, t, 0);
      return [[t[0]!, t[1]!, t[2]!]];
    }
    this.into(u, v, t);
    return [
      [t[0]!, t[1]!, t[2]!],
      [t[3]!, t[4]!, t[5]!],
      [t[6]!, t[7]!, t[8]!],
    ];
  }

  /** 점을 out[i…i+2]에(583차 — 배열을 만들지 않는다) */
  pointAt(u: number, v: number, out: Float64Array, i: number): void {
    u = Math.min(Math.max(u, this.u0), this.u1);
    v = Math.min(Math.max(v, this.v0), this.v1);
    const { bu, bv, cw, nv } = this;
    const p = bu.p;
    const q = bv.p;
    const su = bu.span(u);
    const sv = bv.span(v);
    bu.eval(su, u, 0);
    bv.eval(sv, v, 0);
    const Nu = bu.ders;
    const Nv = bv.ders;
    let x = 0, y = 0, z = 0, w = 0;
    for (let a = 0; a <= p; a++) {
      const n0 = Nu[a]!;
      const at = ((su - p + a) * nv + sv - q) * 4;
      for (let b = 0; b <= q; b++) {
        const k = at + b * 4;
        const f = n0 * Nv[b]!;
        x += f * cw[k]!;
        y += f * cw[k + 1]!;
        z += f * cw[k + 2]!;
        w += f * cw[k + 3]!;
      }
    }
    w = w || 1;
    out[i] = x / w;
    out[i + 1] = y / w;
    out[i + 2] = z / w;
  }

  /** 점과 1차 편도함수 [S, Su, Sv]를 out[0…8]에(581차 — 배열을 만들지 않는다) */
  into(u: number, v: number, out: Float64Array): void {
    u = Math.min(Math.max(u, this.u0), this.u1);
    v = Math.min(Math.max(v, this.v0), this.v1);
    const { bu, bv, cw, nv } = this;
    const p = bu.p;
    const q = bv.p;
    const su = bu.span(u);
    const sv = bv.span(v);
    bu.eval(su, u, 1);
    bv.eval(sv, v, 1);
    const Nu = bu.ders;
    const Nv = bv.ders;
    let x0 = 0, y0 = 0, z0 = 0, w0 = 0, xu = 0, yu = 0, zu = 0, wu = 0, xv = 0, yv = 0, zv = 0, wv = 0;
    let row = ((su - p) * nv + sv - q) * 4;
    for (let a = 0; a <= p; a++, row += nv * 4) {
      const n0 = Nu[a]!;
      const n1 = Nu[p + 1 + a]!;
      let idx = row;
      for (let b = 0; b <= q; b++, idx += 4) {
        const m0 = Nv[b]!;
        const x = cw[idx]!, y = cw[idx + 1]!, z = cw[idx + 2]!, w = cw[idx + 3]!;
        const f = n0 * m0;
        const fu = n1 * m0;
        const fv = n0 * Nv[q + 1 + b]!;
        x0 += f * x;
        y0 += f * y;
        z0 += f * z;
        w0 += f * w;
        xu += fu * x;
        yu += fu * y;
        zu += fu * z;
        wu += fu * w;
        xv += fv * x;
        yv += fv * y;
        zv += fv * z;
        wv += fv * w;
      }
    }
    w0 = w0 || 1;
    x0 /= w0;
    y0 /= w0;
    z0 /= w0;
    out[0] = x0;
    out[1] = y0;
    out[2] = z0;
    out[3] = (xu - wu * x0) / w0;
    out[4] = (yu - wu * y0) / w0;
    out[5] = (zu - wu * z0) / w0;
    out[6] = (xv - wv * x0) / w0;
    out[7] = (yv - wv * y0) / w0;
    out[8] = (zv - wv * z0) / w0;
  }

  /** 점과 1·2차 편도함수: [S, Su, Sv, Suu, Suv, Svv] */
  eval2(u: number, v: number): V3[] {
    const t = this.tmp;
    this.into2(u, v, t);
    return [0, 3, 6, 9, 12, 15].map((i): V3 => [t[i]!, t[i + 1]!, t[i + 2]!]);
  }

  /** 점과 1·2차 편도함수 [S, Su, Sv, Suu, Suv, Svv]를 out[0…17]에(유리면 몫의 미분) */
  into2(u: number, v: number, out: Float64Array): void {
    u = Math.min(Math.max(u, this.u0), this.u1);
    v = Math.min(Math.max(v, this.v0), this.v1);
    const { bu, bv, cw, nv } = this;
    const p = bu.p;
    const q = bv.p;
    const p1 = p + 1;
    const q1 = q + 1;
    const su = bu.span(u);
    const sv = bv.span(v);
    bu.eval(su, u, 2);
    bv.eval(sv, v, 2);
    const Nu = bu.ders;
    const Nv = bv.ders;
    // 동차 합 A, A_u, A_v, A_uu, A_uv, A_vv — 1차 기저의 2차 도함수는 0
    let x0 = 0, y0 = 0, z0 = 0, w0 = 0, x1 = 0, y1 = 0, z1 = 0, w1 = 0, x2 = 0, y2 = 0, z2 = 0, w2 = 0;
    let x3 = 0, y3 = 0, z3 = 0, w3 = 0, x4 = 0, y4 = 0, z4 = 0, w4 = 0, x5 = 0, y5 = 0, z5 = 0, w5 = 0;
    for (let a = 0; a <= p; a++) {
      const n0 = Nu[a]!;
      const n1 = Nu[p1 + a]!;
      const n2 = p >= 2 ? Nu[2 * p1 + a]! : 0;
      let idx = ((su - p + a) * nv + sv - q) * 4;
      for (let b = 0; b <= q; b++, idx += 4) {
        const m0 = Nv[b]!;
        const m1 = Nv[q1 + b]!;
        const m2 = q >= 2 ? Nv[2 * q1 + b]! : 0;
        const x = cw[idx]!, y = cw[idx + 1]!, z = cw[idx + 2]!, w = cw[idx + 3]!;
        const f0 = n0 * m0, f1 = n1 * m0, f2 = n0 * m1, f3 = n2 * m0, f4 = n1 * m1, f5 = n0 * m2;
        x0 += f0 * x;
        y0 += f0 * y;
        z0 += f0 * z;
        w0 += f0 * w;
        x1 += f1 * x;
        y1 += f1 * y;
        z1 += f1 * z;
        w1 += f1 * w;
        x2 += f2 * x;
        y2 += f2 * y;
        z2 += f2 * z;
        w2 += f2 * w;
        x3 += f3 * x;
        y3 += f3 * y;
        z3 += f3 * z;
        w3 += f3 * w;
        x4 += f4 * x;
        y4 += f4 * y;
        z4 += f4 * z;
        w4 += f4 * w;
        x5 += f5 * x;
        y5 += f5 * y;
        z5 += f5 * z;
        w5 += f5 * w;
      }
    }
    w0 = w0 || 1;
    x0 /= w0;
    y0 /= w0;
    z0 /= w0;
    x1 = (x1 - w1 * x0) / w0;
    y1 = (y1 - w1 * y0) / w0;
    z1 = (z1 - w1 * z0) / w0;
    x2 = (x2 - w2 * x0) / w0;
    y2 = (y2 - w2 * y0) / w0;
    z2 = (z2 - w2 * z0) / w0;
    out[0] = x0;
    out[1] = y0;
    out[2] = z0;
    out[3] = x1;
    out[4] = y1;
    out[5] = z1;
    out[6] = x2;
    out[7] = y2;
    out[8] = z2;
    out[9] = (x3 - 2 * w1 * x1 - w3 * x0) / w0;
    out[10] = (y3 - 2 * w1 * y1 - w3 * y0) / w0;
    out[11] = (z3 - 2 * w1 * z1 - w3 * z0) / w0;
    out[12] = (x4 - w1 * x2 - w2 * x1 - w4 * x0) / w0;
    out[13] = (y4 - w1 * y2 - w2 * y1 - w4 * y0) / w0;
    out[14] = (z4 - w1 * z2 - w2 * z1 - w4 * z0) / w0;
    out[15] = (x5 - 2 * w2 * x2 - w5 * x0) / w0;
    out[16] = (y5 - 2 * w2 * y2 - w5 * y0) / w0;
    out[17] = (z5 - 2 * w2 * z2 - w5 * z0) / w0;
  }

  /** 조절점(직교 좌표) */
  ctrl(i: number, j: number): V3 {
    const q = (i * this.nv + j) * 4;
    const w = this.cw[q + 3]! || 1;
    return [this.cw[q]! / w, this.cw[q + 1]! / w, this.cw[q + 2]! / w];
  }
}
