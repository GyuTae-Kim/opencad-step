/**
 * 잇수 세기(622차 — 순수, DOM 없음): 맞물림의 비를 넣을 때 보일 것만 모형에서 센다. 센 값은 사람이 누르기 전에는 쓰이지 않는다(linkview.ts).
 *
 * - 톱니: 축에 수직으로 자른 둘레가 같은 가운데의 원과 만나는 자리를 센다. 원을 이 끝에서 뿌리 쪽으로 조금씩 옮기며, 만나는 수가 그대로이고 간격이 고른 동안이 이의 높이다
 * - 랙: 홈의 방향과 나란한 선으로 같은 일을 해 이의 간격을 잰다
 * - 이의 높이가 잇수에 견주어 너무 얕으면 이가 아니라 둥근 면을 자른 현이나 널링이다: 세지 않는다
 */
import type { V3 } from './moveask';

/** 자른 선들: 점마다 둘(a · b) */
export type Cut = Float64Array;
const dot = (a: ArrayLike<number>, b: ArrayLike<number>): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;

/** 삼각형들(점마다 셋, 셋씩)을 n에 수직인 평면(높이 z)으로 자른 선들. 자리는 o에서 u · v로 잰다 */
export function cutAt(P: Float64Array, o: V3, u: V3, v: V3, n: V3, z: number): Cut {
  const out: number[] = [];
  for (let t = 0; t + 8 < P.length; t += 9) {
    const h = [0, 3, 6].map((k) => dot([P[t + k]! - o[0], P[t + k + 1]! - o[1], P[t + k + 2]! - o[2]], n) - z);
    const on: number[] = [];
    for (let i = 0; i < 3; i++) {
      const j = (i + 1) % 3;
      if (h[i]! > 0 === h[j]! > 0) continue;
      const k = h[i]! / (h[i]! - h[j]!);
      const w = [0, 1, 2].map((c) => P[t + i * 3 + c]! * (1 - k) + P[t + j * 3 + c]! * k - o[c]!);
      on.push(dot(w, u), dot(w, v));
    }
    if (on.length === 4) out.push(...on);
  }
  return Float64Array.from(out);
}
/** 고른 간격으로 선 짝수 개의 자리면 그 반, 아니면 0. turn이면 한 바퀴를 돌아 이어진다 */
function evenly(at: number[], turn: number | null): { n: number; gap: number } {
  at.sort((p, q) => p - q);
  // 나뉜 면의 이음매에 걸린 자리는 두 번 적힌다
  const l = at.filter((v, i) => !i || v - at[i - 1]! > 1e-9 * (turn ?? 1 + Math.abs(v)));
  const n = l.length >> 1;
  if (l.length % 2 || n < 4) return { n: 0, gap: 0 };
  const steps = l.map((v, i) => (i + 2 < l.length ? l[i + 2]! - v : turn === null ? NaN : l[i + 2 - l.length]! + turn - v)).filter((v) => v === v);
  const mean = steps.reduce((m, v) => m + v, 0) / steps.length;
  return steps.every((v) => Math.abs(v - mean) < 0.03 * mean) ? { n, gap: mean } : { n: 0, gap: 0 };
}
/** 이의 높이를 나눠 보는 걸음(가장 큰 반지름의 몫)과 그 수 */
const [STEP, MANY] = [0.0015, 260];
/** 원의 이는 높이 × 잇수 ÷ 반지름이 4.5쯤이다. 스물네 모로 자른 원은 0.2 */
const TALL = 1.5;
/** 톱니 하나의 잇수. inner면 안쪽으로 난 이 */
export function teethOf(cut: Cut, inner: boolean): number | null {
  let [lo, hi] = [Infinity, 0];
  for (let i = 0; i < cut.length; i += 4) {
    const [x, y, p, q] = [cut[i]!, cut[i + 1]!, cut[i + 2]! - cut[i]!, cut[i + 3]! - cut[i + 1]!];
    const l = p * p + q * q;
    const k = l > 0 ? Math.min(1, Math.max(0, -(x * p + y * q) / l)) : 0;
    lo = Math.min(lo, Math.hypot(x + k * p, y + k * q));
    hi = Math.max(hi, Math.hypot(x, y), Math.hypot(x + p, y + q));
  }
  if (!(hi > 0)) return null;
  const tip = inner ? lo : hi;
  let [was, high, from] = [0, 0, 0];
  // 이는 끝에서 바로 시작한다: 둘레에서 떨어져 고르게 뚫린 구멍은 이가 아니다
  const teeth = (): boolean => was > 0 && high * STEP * was > TALL && from * STEP * was < 1.2 + 3 * STEP * was;
  for (let i = 1; i <= MANY; i++) {
    const r = tip + (inner ? 1 : -1) * i * STEP * hi;
    if (!(r > 0) || r >= hi * (1 - STEP / 2)) break;
    const { n } = evenly(round(cut, r), 2 * Math.PI);
    if (n && n === was) high++;
    else {
      // 이의 높이를 다 지났다
      if (teeth()) return was;
      [was, high, from] = [n, n ? 1 : 0, i];
    }
  }
  return teeth() ? was : null;
}
/** 선들이 반지름 r의 원과 만나는 각들 */
function round(cut: Cut, r: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < cut.length; i += 4) {
    const [x, y, p, q] = [cut[i]!, cut[i + 1]!, cut[i + 2]! - cut[i]!, cut[i + 3]! - cut[i + 1]!];
    const [a, b, c] = [p * p + q * q, x * p + y * q, x * x + y * y - r * r];
    const d = b * b - a * c;
    if (!(a > 0) || !(d > 0)) continue;
    for (const k of [(-b - Math.sqrt(d)) / a, (-b + Math.sqrt(d)) / a]) if (k >= 0 && k < 1) out.push(Math.atan2(y + k * q, x + k * p));
  }
  return out;
}
/** 랙의 이 간격: 자른 선들은 u가 홈의 방향이다. way는 톱니가 있는 쪽(v의 부호) */
export function pitchOf(cut: Cut, way: 1 | -1): number | null {
  let [lo, hi] = [Infinity, -Infinity];
  for (let i = 0; i < cut.length; i += 2) [lo, hi] = [Math.min(lo, way * cut[i + 1]!), Math.max(hi, way * cut[i + 1]!)];
  const tall = hi - lo;
  let was = { n: 0, gap: 0 };
  let high = 0;
  for (let i = 1; i < MANY && tall > 0; i++) {
    const y = way * (hi - (i * tall) / MANY);
    const at: number[] = [];
    for (let k = 0; k < cut.length; k += 4) {
      const [p, q] = [cut[k + 1]! - y, cut[k + 3]! - y];
      if (p > 0 !== q > 0) at.push(cut[k]! + ((cut[k + 2]! - cut[k]!) * p) / (p - q));
    }
    const got = evenly(at, null);
    if (got.n && got.n === was.n) high++;
    else {
      // 랙의 이는 높이가 간격의 0.7배쯤이다
      if (was.n && (high * tall) / MANY > 0.25 * was.gap) return was.gap;
      [was, high] = [got, got.n ? 1 : 0];
    }
  }
  return was.n && (high * tall) / MANY > 0.25 * was.gap ? was.gap : null;
}

const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
/** 부품의 삼각형들에서 축 둘레의 잇수를 센다. 이가 있을 높이를 골라 자르고, 못 세면 다른 높이에서도 본다 */
export function teethAbout(P: Float64Array, o: V3, n: V3, inner: boolean): number | null {
  const u = unit(cross(n, Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
  const v = cross(n, u);
  const at: [h: number, r: number][] = [];
  for (let i = 0; i < P.length; i += 3) {
    const w: V3 = [P[i]! - o[0], P[i + 1]! - o[1], P[i + 2]! - o[2]];
    at.push([dot(w, n), Math.hypot(dot(w, u), dot(w, v))]);
  }
  const far = at.reduce((m, x) => Math.max(m, x[1]), 0);
  const span = (l: readonly [number, number][]): [number, number] => l.reduce(([a, b], x) => [Math.min(a, x[0]), Math.max(b, x[0])], [Infinity, -Infinity]);
  const [lo, hi] = span(at);
  const [a, b] = span(at.filter((x) => x[1] > 0.985 * far));
  for (const z of [...(inner ? [] : [0.487 * a + 0.513 * b]), ...[0.513, 0.26, 0.74].map((k) => lo + k * (hi - lo))]) {
    const got = teethOf(cutAt(P, o, u, v, n, z), inner);
    if (got) return got;
  }
  return null;
}
/** 랙의 이 간격: gear는 톱니의 점들(같은 높이에서 자르려고), axis는 톱니의 축 위의 점 */
export function rackPitch(P: Float64Array, gear: Float64Array, axis: V3, dir: V3, n: V3): number | null {
  const up = cross(n, dir);
  const span = (l: Float64Array, w: V3): [number, number] => {
    let [lo, hi] = [Infinity, -Infinity];
    for (let i = 0; i < l.length; i += 3) {
      const h = (l[i]! - axis[0]) * w[0] + (l[i + 1]! - axis[1]) * w[1] + (l[i + 2]! - axis[2]) * w[2];
      [lo, hi] = [Math.min(lo, h), Math.max(hi, h)];
    }
    return [lo, hi];
  };
  const [[a, b], [c, d], [e, f]] = [span(P, n), span(gear, n), span(P, up)];
  const [lo, hi] = [Math.max(a, c), Math.min(b, d)];
  // 이는 톱니의 축을 보는 쪽에 있다
  return hi > lo ? pitchOf(cutAt(P, axis, dir, up, n, lo + 0.513 * (hi - lo)), e + f > 0 ? -1 : 1) : null;
}
