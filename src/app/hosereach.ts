/**
 * 두 자리를 쪽을 지키며 이을 수 있는 가장 짧은 길(627차 — 순수, DOM 없음): 반지름 R보다 급하게 굽지 않는 줄이 첫 점에서 u 쪽으로 나와 둘째 점에 v 쪽으로 드는 데 드는 길이. 호스가 이보다 짧으면 당겨진다.
 *
 * - 길은 원호 · 곧은 토막 · 원호다. 두 원호는 저마다의 평면에 눕는다(공간에서도). 곧은 토막의 쪽이 두 원호의 끝에서 이어지게 두 원호의 평면과 각을 푼다. 반 바퀴를 넘게 도는 원호도 본다
 * - 두 점이 4R보다 가까우면 바깥으로 벌렸다가 크게 돌아 드는 것과 나선처럼 비틀리며 도는 것도 본다: 쪽이 저마다 다른 원호 다섯으로 적고, 여러 짐작에서 시작해 길이를 줄여 간다
 * - 낸 길이는 늘 실제로 이을 수 있는 길의 것이다: 가장 짧은 것보다 짧게 말하지 않는다
 * 좌표와 R은 mm. 일의 양: 처음 짐작의 수(넷, 거꾸로 나가는 끝이 있으면 그 수십 배까지. 가까우면 스물 남짓 더) × 되풀이 열 번쯤
 */
import type { V3 } from '../math';
import { cross, dot, len, sub, unit } from './hose';

/** 쪽 u에서 돌아 나가는 원호: a는 도는 각(길이)과 도는 쪽(u에 수직인 두 축에서) */
interface Turn {
  u: V3;
  e: V3;
  f: V3;
}
const turnOf = (u: V3): Turn => {
  const e = unit(cross(u, Math.abs(u[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0]));
  return { u, e, f: cross(u, e) };
};
/** 원호의 끝(반지름 1)과 거기서의 쪽 */
function arc({ u, e, f }: Turn, x: number, y: number): { p: V3; t: V3 } {
  const a = Math.hypot(x, y);
  const [c, s] = [Math.cos(a), Math.sin(a)];
  // 각이 0이어도 매끈하게: sin a ÷ a와 (1 − cos a) ÷ a
  const [k, m] = a < 1e-4 ? [1 - (a * a) / 6, a / 2] : [s / a, (1 - c) / a];
  const n: V3 = [e[0] * x + f[0] * y, e[1] * x + f[1] * y, e[2] * x + f[2] * y];
  return { p: [u[0] * s + n[0] * m, u[1] * s + n[1] * m, u[2] * s + n[2] * m], t: [u[0] * c + n[0] * k, u[1] * c + n[1] * k, u[2] * c + n[2] * k] };
}

/** arc와 같은 것을 o에 적는다: 끝 셋과 쪽 셋. 곧은 토막을 찾는 셈은 이것을 수만 번 부르므로 새 배열을 만들지 않는다 */
function bow({ u, e, f }: Turn, x: number, y: number, o: Float64Array): void {
  const a = Math.sqrt(x * x + y * y);
  const c = Math.cos(a);
  const s = Math.sin(a);
  const k = a < 1e-4 ? 1 - (a * a) / 6 : s / a;
  const m = a < 1e-4 ? a / 2 : (1 - c) / a;
  for (let i = 0; i < 3; i++) {
    const n = e[i]! * x + f[i]! * y;
    o[i] = u[i]! * s + n * m;
    o[3 + i] = u[i]! * c + n * k;
  }
}
const [BOW1, BOW2, GAP, GAP1, JAC, HESS, SLOPE, LOW, STEP4, AT4, NEW4] = [6, 6, 6, 6, 24, 16, 4, 16, 4, 4, 4].map((n) => new Float64Array(n)) as Float64Array[] as [Float64Array, Float64Array, Float64Array, Float64Array, Float64Array, Float64Array, Float64Array, Float64Array, Float64Array, Float64Array, Float64Array];
/** 대칭인 4×4 식 (HESS + damp)·STEP4 = SLOPE를 푼다(촐레스키). 풀리지 않으면 거짓 */
function spread4(damp: number): boolean {
  for (let i = 0; i < 4; i++)
    for (let j = 0; j <= i; j++) {
      let s = HESS[i * 4 + j]! + (i === j ? damp : 0);
      for (let k = 0; k < j; k++) s -= LOW[i * 4 + k]! * LOW[j * 4 + k]!;
      if (i === j && !(s > 0)) return false;
      LOW[i * 4 + j] = i === j ? Math.sqrt(s) : s / LOW[j * 4 + j]!;
    }
  for (let i = 0; i < 4; i++) {
    let s = SLOPE[i]!;
    for (let k = 0; k < i; k++) s -= LOW[i * 4 + k]! * STEP4[k]!;
    STEP4[i] = s / LOW[i * 4 + i]!;
  }
  for (let i = 3; i >= 0; i--) {
    let s = STEP4[i]!;
    for (let k = i + 1; k < 4; k++) s -= LOW[k * 4 + i]! * STEP4[k]!;
    STEP4[i] = s / LOW[i * 4 + i]!;
  }
  return true;
}

/** 작은 연립 일차식. 풀리지 않으면 null */
function solve(M: readonly (readonly number[])[], b: readonly number[]): number[] | null {
  const n = b.length;
  const A = M.map((r, i) => [...r, b[i]!]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r]![c]!) > Math.abs(A[p]![c]!)) p = r;
    if (!(Math.abs(A[p]![c]!) > 1e-14)) return null;
    [A[c], A[p]] = [A[p]!, A[c]!];
    for (let r = 0; r < n; r++) {
      const k = r === c ? 0 : A[r]![c]! / A[c]![c]!;
      if (k) for (let j = c; j <= n; j++) A[r]![j] = A[r]![j]! - k * A[c]![j]!;
    }
  }
  return A.map((r, i) => r[n]! / r[i]!);
}

const ROOT = new Float64Array(49);
/** 대칭인 7×7 식 (M + damp)·y = b를 푼다(촐레스키). 풀리지 않으면 거짓 */
function spread7(M: Float64Array, damp: number, b: Float64Array, y: Float64Array): boolean {
  const L = ROOT;
  for (let i = 0; i < 7; i++)
    for (let j = 0; j <= i; j++) {
      let s = M[i * 7 + j]! + (i === j ? damp : 0);
      for (let k = 0; k < j; k++) s -= L[i * 7 + k]! * L[j * 7 + k]!;
      if (i === j && !(s > 0)) return false;
      L[i * 7 + j] = i === j ? Math.sqrt(s) : s / L[j * 7 + j]!;
    }
  for (let i = 0; i < 7; i++) {
    let s = b[i]!;
    for (let k = 0; k < i; k++) s -= L[i * 7 + k]! * y[k]!;
    y[i] = s / L[i * 7 + i]!;
  }
  for (let i = 6; i >= 0; i--) {
    let s = y[i]!;
    for (let k = i + 1; k < 7; k++) s -= L[k * 7 + i]! * y[k]!;
    y[i] = s / L[i * 7 + i]!;
  }
  return true;
}
/** 쪽이 저마다 다른 원호 몇을 이은 줄(반지름 1): 나선처럼 비틀리며 도는 길을 이것으로 본다. x는 원호마다 굽은 쪽의 각(비틀리지 않게 옮긴 틀에서)과 길이 */
export const LINKS = 5;
/** 끝과 쪽이 이만큼 맞으면 이어진 것이다(R의 몫) */
const MET = 1e-8;
export class Chain {
  /** 원호마다의 처음 자리와 틀(p t e f) */
  private readonly at = new Float64Array(12 * (LINKS + 1));
  private readonly end = new Float64Array(12);
  private readonly J = new Float64Array(7 * 2 * LINKS);
  private readonly M = new Float64Array(49);
  private readonly was = new Float64Array(2 * LINKS);
  private readonly dx = new Float64Array(2 * LINKS);
  private readonly y = new Float64Array(7);
  constructor(private readonly D: V3, u: V3, private readonly v: V3) {
    const { e, f } = turnOf(u);
    this.at.set([0, 0, 0, ...u, ...e, ...f]);
  }
  /** 원호 하나를 지난 자리와 틀 */
  private static step(from: Float64Array, o: number, turn: number, s: number, to: Float64Array, q: number): void {
    const [x, y, c, z] = [Math.cos(turn), Math.sin(turn), Math.cos(s), Math.sin(s)];
    for (let k = 0; k < 3; k++) {
      const [t, e, f] = [from[o + 3 + k]!, from[o + 6 + k]!, from[o + 9 + k]!];
      const n = e * x + f * y;
      const b = f * x - e * y;
      const m = n * c - t * z;
      to[q + k] = from[o + k]! + t * z + n * (1 - c);
      to[q + 3 + k] = t * c + n * z;
      to[q + 6 + k] = m * x - b * y;
      to[q + 9 + k] = m * y + b * x;
    }
  }
  /** 길이를 long으로 두고 끝과 쪽을 맞춘다(x를 고친다). 남은 어긋남을 돌려준다 */
  fit(x: Float64Array, long: number, most: number): number {
    const n = 2 * LINKS;
    const { at, end, J, D, v } = this;
    const r = new Float64Array(7);
    const look = (y: Float64Array): number => {
      let sum = -long;
      for (let i = 0; i < LINKS; i++) {
        Chain.step(at, 12 * i, y[2 * i]!, y[2 * i + 1]!, at, 12 * (i + 1));
        sum += y[2 * i + 1]!;
      }
      let e = sum * sum;
      for (let k = 0; k < 3; k++) {
        [r[k], r[3 + k]] = [at[12 * LINKS + k]! - D[k]!, at[12 * LINKS + 3 + k]! - v[k]!];
        e += r[k]! ** 2 + r[3 + k]! ** 2;
      }
      r[6] = sum;
      return e;
    };
    let e = look(x);
    let damp = 1e-4;
    /** 어긋남이 좀처럼 줄지 않은 걸음의 수: 맞는 길이 없는 길이다 */
    let idle = 0;
    const { M, was, dx, y } = this;
    for (let turn = 0; turn < most && e > 1e-22 && idle < 3; turn++) {
      for (let i = 0; i < LINKS; i++)
        for (let c = 0; c < 2; c++) {
          Chain.step(at, 12 * i, x[2 * i]! + (c ? 0 : 1e-7), x[2 * i + 1]! + (c ? 1e-7 : 0), end, 0);
          for (let j = i + 1; j < LINKS; j++) Chain.step(end, 0, x[2 * j]!, x[2 * j + 1]!, end, 0);
          for (let k = 0; k < 3; k++) {
            J[k * n + 2 * i + c] = (end[k]! - D[k]! - r[k]!) / 1e-7;
            J[(3 + k) * n + 2 * i + c] = (end[3 + k]! - v[k]! - r[3 + k]!) / 1e-7;
          }
          J[6 * n + 2 * i + c] = c;
        }
      was.set(x);
      for (let a = 0; a < 7; a++)
        for (let b = a; b < 7; b++) {
          let m = 0;
          for (let k = 0; k < n; k++) m += J[a * n + k]! * J[b * n + k]!;
          M[a * 7 + b] = M[b * 7 + a] = m;
        }
      const miss = Float64Array.from(r);
      let moved = false;
      for (let t = 0; t < 6 && !moved; t++) {
        if (!spread7(M, damp, miss, y)) break;
        let far = 0;
        for (let k = 0; k < n; k++) {
          let m = 0;
          for (let a = 0; a < 7; a++) m -= J[a * n + k]! * y[a]!;
          dx[k] = m;
          far = Math.max(far, Math.abs(m));
        }
        const by = Math.min(1, 0.8 / far);
        for (let k = 0; k < n; k++) x[k] = k % 2 ? Math.max(0, was[k]! + by * dx[k]!) : was[k]! + by * dx[k]!;
        const now = look(x);
        if (now < e * (1 - 1e-4)) {
          if (now > 0.5 * e && by === 1) idle++;
          [e, moved] = [now, true];
          damp = Math.max(1e-12, damp / 10);
        } else damp *= 12;
      }
      if (!moved) {
        x.set(was);
        look(x);
        break;
      }
    }
    return Math.sqrt(e);
  }
  /** 맞는 길 x(길이 long)를 더 줄일 수 없을 때까지 줄인다 */
  tighten(x: Float64Array, long: number): number {
    const least = len(this.D);
    let now = long;
    for (let step = 0.02; step > 1e-4; ) {
      const y = Float64Array.from(x);
      const next = now * (1 - step);
      if (next > least && this.fit(y, next, 12) < MET) {
        x.set(y);
        now = next;
      } else step /= 4;
    }
    return now;
  }
  /** 길 위의 점들. 원호는 각 step마다 */
  trace(x: readonly number[], step: number): V3[] {
    const { at, end } = this;
    const out: V3[] = [[0, 0, 0]];
    for (let i = 0; i < LINKS; i++) {
      const s = x[2 * i + 1]!;
      const many = Math.ceil(s / step);
      for (let k = 1; k <= many; k++) {
        Chain.step(at, 12 * i, x[2 * i]!, (s * k) / many, end, 0);
        out.push([end[0]!, end[1]!, end[2]!]);
      }
      Chain.step(at, 12 * i, x[2 * i]!, s, at, 12 * (i + 1));
    }
    return out;
  }
  /** 원호 셋(각과 길이, 마지막은 거기서 굽은 쪽의 벡터)을 다섯으로 나눠 적는다 */
  three(a: readonly [number, number], m: readonly [number, number], n: V3, s: number): Float64Array {
    const { at } = this;
    Chain.step(at, 0, a[0], a[1], at, 12);
    Chain.step(at, 12, m[0], m[1], at, 24);
    const turn = Math.atan2(n[0] * at[33]! + n[1] * at[34]! + n[2] * at[35]!, n[0] * at[30]! + n[1] * at[31]! + n[2] * at[32]!);
    return Float64Array.of(a[0], a[1], m[0], m[1] / 2, m[0], m[1] / 2, turn, s / 2, turn, s / 2);
  }
}

/** 벡터를 그 원호를 따라 옮긴다: 쪽과 함께 도는 만큼만 돌고 비틀리지 않는다 */
function along({ u, e, f }: Turn, x: number, y: number, v: V3): V3 {
  const a = Math.hypot(x, y);
  if (!a) return v;
  const n: V3 = [(e[0] * x + f[0] * y) / a, (e[1] * x + f[1] * y) / a, (e[2] * x + f[2] * y) / a];
  const k = cross(u, n);
  const [kv, c, s] = [cross(k, v), Math.cos(a), Math.sin(a)];
  const d = dot(k, v) * (1 - c);
  return [v[0] * c + kv[0] * s + k[0] * d, v[1] * c + kv[1] * s + k[1] * d, v[2] * c + kv[2] * s + k[2] * d];
}

/** 길 하나: 처음 원호 · 곧은 토막(l) · 끝 원호, 또는 원호 다섯(Chain의 x). 각은 라디안, 길이는 R의 몫 */
export interface Way {
  long: number;
  a: [number, number];
  b: [number, number];
  l: number;
  x: number[] | null;
}

const size = (r: readonly number[]): number => { let m = 0; for (const c of r) m += c * c; return m; };
/** 원호 셋의 각의 합 */
const turns = (x: readonly number[]): number => Math.hypot(x[0]!, x[1]!) + Math.hypot(x[2]!, x[3]!) + Math.hypot(x[4]!, x[5]!);
/** 어긋남의 기울기로 지은 식: H = JᵀJ, g = −Jᵀr */
function normal(x: readonly number[], r: readonly number[], of: (x: readonly number[]) => number[]): { H: number[][]; g: number[] } {
  const J = x.map((c, k) => {
    const y = [...x];
    y[k] = c + 1e-6;
    const w = of(y);
    for (let i = 0; i < w.length; i++) w[i] = (w[i]! - r[i]!) / 1e-6;
    return w;
  });
  const times = (a: readonly number[], b: readonly number[]): number => { let m = 0; for (let i = 0; i < a.length; i++) m += a[i]! * b[i]!; return m; };
  return { H: J.map((a) => J.map((b) => times(a, b))), g: J.map((a) => 0 - times(a, r)) };
}

/** 쪽을 지키며 잇는 일 하나(반지름 1로 줄인 것) */
export class Join {
  readonly d: number;
  private readonly D: V3;
  private readonly A: Turn;
  private readonly B: Turn;
  constructor(p: V3, u: V3, q: V3, v: V3, R: number) {
    this.D = sub(q, p).map((c) => c / R) as V3;
    this.d = len(this.D);
    [this.A, this.B] = [turnOf(u), turnOf([-v[0], -v[1], -v[2]])];
  }
  /** 곧은 토막의 쪽이 두 원호의 끝과 어긋나는 만큼을 r에 적고 그 길이를 돌려준다. x는 두 원호 */
  gap(x: ArrayLike<number>, r: Float64Array): number {
    const { A, B, D } = this;
    bow(A, x[0]!, x[1]!, BOW1);
    bow(B, x[2]!, x[3]!, BOW2);
    const [a, b, c] = [D[0] + BOW2[0]! - BOW1[0]!, D[1] + BOW2[1]! - BOW1[1]!, D[2] + BOW2[2]! - BOW1[2]!];
    const l = Math.sqrt(a * a + b * b + c * c);
    const k = l > 1e-12 ? 1 / l : 0;
    [r[0], r[1], r[2]] = [a * k - BOW1[3]!, b * k - BOW1[4]!, c * k - BOW1[5]!];
    [r[3], r[4], r[5]] = [a * k + BOW2[3]!, b * k + BOW2[4]!, c * k + BOW2[5]!];
    return l;
  }
  /** 두 원호를 어긋남이 없어질 때까지 좁힌다: settle과 같은 걸음. 거의 맞는 데가 길게 이어진 골짜기에 들면 걸음이 짧아진다: 그때만 네 배까지 */
  meet(start: readonly number[], most: number): { x: number[]; l: number } | null {
    const r6 = (r: Float64Array): number => { let m = 0; for (let i = 0; i < 6; i++) m += r[i]! * r[i]!; return m; };
    const x = AT4;
    x.set(start);
    let l = this.gap(x, GAP);
    let e = r6(GAP);
    let damp = 1e-3;
    for (let i = 0; i < (e < 1e-6 ? 4 * most : most) && e > 1e-24; i++) {
      for (let k = 0; k < 4; k++) {
        const c = x[k]!;
        x[k] = c + 1e-6;
        this.gap(x, GAP1);
        x[k] = c;
        for (let q = 0; q < 6; q++) JAC[k * 6 + q] = (GAP1[q]! - GAP[q]!) / 1e-6;
      }
      for (let a = 0; a < 4; a++) {
        for (let b = 0; b <= a; b++) {
          let m = 0;
          for (let q = 0; q < 6; q++) m += JAC[a * 6 + q]! * JAC[b * 6 + q]!;
          HESS[a * 4 + b] = HESS[b * 4 + a] = m;
        }
        let g = 0;
        for (let q = 0; q < 6; q++) g -= JAC[a * 6 + q]! * GAP[q]!;
        SLOPE[a] = g;
      }
      let moved = false;
      for (let t = 0; t < 8 && !moved; t++) {
        if (spread4(damp)) {
          let far = 1;
          for (let k = 0; k < 4; k++) far = Math.max(far, Math.abs(STEP4[k]!));
          for (let k = 0; k < 4; k++) NEW4[k] = x[k]! + STEP4[k]! / far;
          const long = this.gap(NEW4, GAP1);
          const now = r6(GAP1);
          if (now < e) {
            x.set(NEW4);
            GAP.set(GAP1);
            [l, e, moved] = [long, now, true];
            damp = Math.max(1e-12, damp / 10);
            continue;
          }
        }
        damp *= 10;
      }
      if (!moved) break;
    }
    return e < 1e-18 ? { x: [...x], l } : null;
  }
  /** 가운데 원호의 끝이 끝 원호와 어긋나는 만큼. x는 처음 · 끝 · 가운데 */
  private round(x: readonly number[]): number[] {
    const { A, B, D } = this;
    const [a, b] = [arc(A, x[0]!, x[1]!), arc(B, x[2]!, x[3]!)];
    const m = arc({ u: a.t, e: along(A, x[0]!, x[1]!, A.e), f: along(A, x[0]!, x[1]!, A.f) }, x[4]!, x[5]!);
    return [a.p[0] + m.p[0] - D[0] - b.p[0], a.p[1] + m.p[1] - D[1] - b.p[1], a.p[2] + m.p[2] - D[2] - b.p[2], m.t[0] + b.t[0], m.t[1] + b.t[1], m.t[2] + b.t[2]];
  }
  /** 어긋남이 없어질 때까지 좁힌다 */
  private settle(start: readonly number[], of: (x: readonly number[]) => number[], most = 40): number[] | null {
    let x = [...start];
    let r = of(x);
    let e = size(r);
    let damp = 1e-3;
    for (let i = 0; i < most && e > 1e-24; i++) {
      const { H, g } = normal(x, r, of);
      let moved = false;
      for (let t = 0; t < 8 && !moved; t++) {
        const step = solve(H.map((h, k) => h.map((v, c) => v + (k === c ? damp : 0))), g);
        const far = step ? step.reduce((m, c) => Math.max(m, Math.abs(c)), 0) : Infinity;
        const y = step && x.map((c, k) => c + step[k]! * Math.min(1, 1 / far));
        const s = y && of(y);
        if (s && size(s) < e) {
          [x, r, e, moved] = [y, s, size(s), true];
          damp = Math.max(1e-12, damp / 10);
        } else damp *= 10;
      }
      if (!moved) break;
    }
    return e < 1e-18 ? x : null;
  }
  /** 원호 셋의 어긋남을 없앤 채로 남는 한 쪽(식 다섯에 모르는 수 여섯)을 따라, 각의 합이 가장 작은 데로 */
  ease(start: readonly number[]): number[] | null {
    const of = (x: readonly number[]): number[] => this.round(x);
    let x = this.settle(start, of, 25);
    let was: { n: number[]; slope: number; gone: number } | null = null;
    for (let i = 0; x && i < 25; i++) {
      const here: number[] = x;
      const { H } = normal(here, of(here), of);
      // 어긋남을 바꾸지 않는 쪽: 아무 쪽에서나 시작해 H의 역을 두 번 곱하면 가장 작은 쪽만 남는다
      let n: number[] = was ? was.n : here.map((_, k) => 1 + 0.3 * k);
      for (let t = 0; t < 2; t++) {
        const y = solve(H.map((h, k) => h.map((v, c) => v + (k === c ? 1e-10 : 0))), n);
        if (!y) return here;
        const l = Math.sqrt(size(y));
        n = y.map((c) => c / l);
      }
      if (was && n.reduce((m, c, k) => m + c * was!.n[k]!, 0) < 0) n = n.map((c) => 0 - c);
      const slope: number = [0, 2, 4].reduce((m, q) => m + (here[q]! * n[q]! + here[q + 1]! * n[q + 1]!) / (Math.hypot(here[q]!, here[q + 1]!) || 1), 0);
      if (Math.abs(slope) < 1e-9) break;
      const bend: number = was && was.gone ? (slope - was.slope) / was.gone : 0;
      const go: number = Math.max(-0.5, Math.min(0.5, bend > 1e-3 ? 0 - slope / bend : 0 - 0.6 * Math.sign(slope) * Math.min(1, Math.abs(slope) + 0.1)));
      const next: number[] | null = this.settle(here.map((c, k) => c + go * n[k]!), of, 12);
      // 원호가 하나 없어지는 데(각이 0)에서는 더 줄지 않는다
      if (!next || turns(next) > turns(here) + 1e-7) {
        if (Math.abs(go) < 1e-4) break;
        const back: number[] | null = this.settle(here.map((c, k) => c + 0.15 * go * n[k]!), of, 12);
        if (!back || turns(back) >= turns(here)) break;
        x = back;
        was = null;
        continue;
      }
      was = { n, slope, gone: go };
      x = next;
      if (Math.abs(go) < 1e-7) break;
    }
    return x;
  }
  /** 원호 · 곧은 토막 · 원호. hint는 앞 자세의 두 원호이고, quick이면 거의 되돌아서는 짐작은 하지 않는다 */
  straight(hint?: readonly number[], quick = false, all?: Way[]): Way | null {
    const { A, B, D, d } = this;
    let best: Way | null = null;
    /** 그쪽으로 돌아설 짐작들: 가까운 쪽으로, 먼 쪽으로, 되돌아서는 편이면 여섯 쪽으로 반 바퀴쯤과 그보다 더 */
    const starts = (T: Turn, w: V3): [number, number][] => {
      const [x, y] = [dot(w, T.e), dot(w, T.f)];
      const h = Math.hypot(x, y);
      const a = Math.atan2(h, dot(w, T.u));
      const near: [number, number][] = h ? [[(a * x) / h, (a * y) / h], [((a - 2 * Math.PI) * x) / h, ((a - 2 * Math.PI) * y) / h]] : [[a, 0]];
      return !quick && a > 1.2 ? [...near, ...[2.9, 4].flatMap((m) => Array.from({ length: 6 }, (_, i): [number, number] => [m * Math.cos((i * Math.PI) / 3), m * Math.sin((i * Math.PI) / 3)]))] : near;
    };
    const w = unit(D);
    const ends = starts(B, [-w[0], -w[1], -w[2]]);
    const list = [...starts(A, w).flatMap((p) => ends.map((t) => [...p, ...t])), ...(hint ? [hint] : [])];
    // 가까운 쪽으로 도는 첫 짐작과 앞 자세의 것은 늘 본다
    if (hint) list.splice(1, 0, list.pop()!);
    // all을 주면 가장 짧은 것에서 그치지 않고 찾은 길을 모두 담는다(629차)
    const found: Way[] = all ?? [];
    const look = (s: readonly number[]): Way | null => {
      const got = this.meet(s, quick ? 15 : 40);
      if (!got) return null;
      const { x, l } = got;
      const [a, b] = [Math.hypot(x[0]!, x[1]!), Math.hypot(x[2]!, x[3]!)];
      if (!(a < 2 * Math.PI && b < 2 * Math.PI)) return null;
      const way: Way = { long: a + b + l, a: [x[0]!, x[1]!], b: [x[2]!, x[3]!], l, x: null };
      if (!found.some((q) => Math.abs(q.long - way.long) < 1e-9)) found.push(way);
      if (!best || way.long < best.long) best = way;
      return way;
    };
    for (const [i, s] of list.entries()) {
      if (!all && i > (hint ? 1 : 0) && best && (best as Way).long <= d + HALF) return best;
      look(s);
    }
    if (quick) return best;
    // 반 바퀴쯤이나 그보다 더 도는 원호가 평면에 누워 있으면 그 길은 봉우리와 골 사이의 안장이기 쉽다: 원호의 평면을 기울이면 더 짧아진다. 찾은 길마다 기울여 본다
    for (let i = 0; i < found.length && i < 24; i++) {
      const q = found[i]!;
      if (q.long > best!.long + 0.5) continue;
      const roll = ([x, y]: readonly [number, number], t: number): [number, number] => [x * Math.cos(t) - y * Math.sin(t), x * Math.sin(t) + y * Math.cos(t)];
      const [a, b] = [Math.hypot(...q.a) > 2.6, Math.hypot(...q.b) > 2.6];
      if (a || b) for (const t of [0.6, -0.6, 1.5, -1.5]) for (const k of [0, 1, -1]) look([...roll(q.a, a ? t : k * t), ...roll(q.b, a ? k * t : t)]);
    }
    return best;
  }
  /** 원호 셋의 짐작들: 어긋남이 작은 것부터 */
  tries(): number[][] {
    const tries: { x: number[]; e: number }[] = [];
    const way = Array.from({ length: 6 }, (_, i): [number, number] => [Math.cos((i * Math.PI) / 3), Math.sin((i * Math.PI) / 3)]);
    for (const p of way) for (const q of way) for (const m of way) for (const mid of [1.3, 4]) {
      const x = [0.8 * p[0], 0.8 * p[1], 0.8 * q[0], 0.8 * q[1], mid * m[0], mid * m[1]];
      tries.push({ x, e: size(this.round(x)) });
    }
    return tries.sort((a, b) => a.e - b.e).map((t) => t.x);
  }
  /**
   * 두 자리가 가까울 때: 바깥으로 벌렸다가 크게 돌아 드는 것이나 나선처럼 비틀리며 도는 것이 더 짧을 수 있다. hint(앞 자세의 길)에서 먼저 찾고, quick이면 거기서만 찾는다. than보다 긴 것도 돌려준다: 다음 자세의 hint로 쓴다
   */
  near(u: V3, v: V3, than: number, hint: readonly number[] | undefined, quick: boolean, [TRIES, ROLLS]: readonly [number, number] = GUESS): Way | null {
    const chain = new Chain(this.D, u, v);
    let best: { x: Float64Array; long: number } | null = null;
    const keep = (x: Float64Array, long: number): void => { const now = chain.tighten(x, long); if (now < (best?.long ?? Infinity)) best = { x, long: now }; };
    if (hint) {
      const x = Float64Array.from(hint);
      const was = hint.reduce((m, c, i) => (i % 2 ? m + c : m), 0);
      for (const k of [1, 1.01, 1.04, 1.12]) if (chain.fit(x, was * k, 15) < MET) { keep(x, was * k); break; }
    }
    if (quick) return best && this.wayOf(best);
    for (const s of this.tries().slice(0, TRIES)) {
      const x = this.ease(s);
      if (!x) continue;
      const [a, b, m] = [0, 2, 4].map((k): [number, number] => [Math.atan2(x[k + 1]!, x[k]!), Math.hypot(x[k]!, x[k + 1]!)]) as [[number, number], [number, number], [number, number]];
      const { B } = this;
      const q = arc(B, x[2]!, x[3]!).p;
      const n = [0, 1, 2].map((k) => (B.e[k]! * x[2]! + B.f[k]! * x[3]!) / (b[1] || 1) - q[k]!) as V3;
      const y = chain.three(a, m, n, b[1]);
      if (chain.fit(y, a[1] + b[1] + m[1], 15) < MET) keep(y, a[1] + b[1] + m[1]);
    }
    // 아무 데서나: 고르게 비틀리는 줄들에서 시작해 지금 것보다 짧은 길이로 맞춰 본다
    let seed = 627;
    const roll = (): number => (seed = (seed * 48271) % 2147483647) / 2147483647;
    for (let lost = 0; lost < ROLLS; lost++) {
      const long = Math.max(this.d * 1.0001, 0.97 * Math.min(than, (best as { long: number } | null)?.long ?? than));
      const [turn, twist] = [2 * Math.PI * roll(), 3 * (roll() - 0.5)];
      const x = Float64Array.from({ length: 2 * LINKS }, (_, i) => (i % 2 ? long / LINKS : turn + (twist * i) / 2));
      if (chain.fit(x, long, 20) < MET) {
        keep(x, long);
        lost = Math.min(lost, ROLLS - 6);
      }
    }
    return best && this.wayOf(best);
  }
  private wayOf({ x, long }: { x: Float64Array; long: number }): Way {
    return { long, a: [0, 0], b: [0, 0], l: 0, x: Array.from(x) };
  }
  /** 길 위의 점들(반지름 1). 원호는 각 step마다 */
  trace(u: V3, v: V3, w: Way, step: number): V3[] {
    const { A, B, D } = this;
    if (w.x) return new Chain(D, u, v).trace(w.x, step);
    const out: V3[] = [[0, 0, 0]];
    const many = (x: readonly [number, number]): number => Math.max(1, Math.ceil(Math.hypot(...x) / step));
    for (let i = 1, n = many(w.a); i <= n; i++) out.push(arc(A, (w.a[0] * i) / n, (w.a[1] * i) / n).p);
    for (let n = many(w.b), i = n; i >= 0; i--) out.push(D.map((c, k) => c + arc(B, (w.b[0] * i) / n, (w.b[1] * i) / n).p[k]!) as V3);
    return out;
  }
}

/** 반 바퀴를 넘게 도는 원호가 든 길은 두 점의 거리보다 적어도 이만큼(R의 몫) 길다: 반 바퀴의 길이는 π인데 두 끝은 2만큼 떨어져 있다 */
const HALF = Math.PI - 2 + 1e-6;
/** 이보다 멀면(R의 몫) 원호 둘과 곧은 토막보다 짧은 것이 없다 */
const CLOSE = 4;
/** 가까울 때 대어 볼 짐작의 수: 원호 셋의 것과, 아무 데서나 시작하는 것 */
const GUESS = [10, 20] as const;
/** 앞 자세에서 찾은 길(원호 다섯의 것과, 두 원호의 것): 잇달은 자세에서는 거기서부터 찾는다 */
export interface Hint {
  x?: number[];
  s?: number[];
}
/** 가장 짧은 길. 쪽은 단위 벡터다. 두 점이 겹치거나 길을 찾지 못하면 null. quick이면 가까운 자리에서 hint가 있으면 거기서만 찾는다: 더 짧은 길을 놓칠 수 있다 */
export function shortest(p: V3, u: V3, q: V3, v: V3, R: number, hint: Hint = {}, quick = false): (Way & { mm: number }) | null {
  const j = new Join(p, u, q, v, R);
  if (!(j.d > 1e-9) || !Number.isFinite(j.d)) return null;
  const s = j.straight(hint.s, quick);
  if (s) hint.s = [...s.a, ...s.b];
  const close = j.d < CLOSE && !(s && s.long <= j.d + 1e-3);
  // 처음에는 끝까지 찾고, 그 뒤로는 찾은 데서 이어 간다
  const r = close ? j.near(u, v, s?.long ?? 20, hint.x, quick && !!hint.x) : null;
  if (r) hint.x = r.x!;
  const w = s && r ? (r.long < s.long ? r : s) : (s ?? r);
  return w && { ...w, mm: w.long * R };
}
/** 원호 둘과 곧은 토막으로 잇는 길들이 도는 각의 합과 길이(629차): 가장 짧은 것이 덜 도는 것은 아니라 찾은 것을 모두 낸다. 나선처럼 비틀리며 도는 길은 보지 않는다 */
export function bowsOf(p: V3, u: V3, q: V3, v: V3, R: number): { turn: number; mm: number }[] {
  const j = new Join(p, u, q, v, R);
  const all: Way[] = [];
  if (j.d > 1e-9 && Number.isFinite(j.d)) j.straight(undefined, true, all);
  return all.map((s) => ({ turn: Math.hypot(...s.a) + Math.hypot(...s.b), mm: s.long * R }));
}
/** 그 길의 점들(mm) */
export function traceOf(p: V3, u: V3, q: V3, v: V3, R: number, w: Way, step = 0.1): V3[] {
  return new Join(p, u, q, v, R).trace(u, v, w, step).map((x) => x.map((c, k) => p[k]! + c * R) as V3);
}
