/**
 * 호스와 케이블의 가운데 줄(626차 — 순수, DOM 없음. 워커 hose.worker.ts가 화면 밖에서 돌린다): 두 끝과 그 쪽, 지나갈 점과 클램프를 차례로 지나는 매끈한 줄 하나와 그 길이 · 가장 급하게 굽은 데.
 *
 * - 점과 점 사이는 삼차 곡선 하나이고, 점에서는 쪽이 이어진다. 끝과 클램프는 넣은 쪽 그대로 지난다. 쪽을 넣지 않은 점의 쪽과 곡선이 뻗는 만큼은, 가장 급한 데가 가장 덜 급하게 되도록 고른다(아무렇게나 정한 곡선이
 *   실제보다 급하게 꺾여 보이지 않게). 부품을 피해 가지는 않는다
 * - 길이는 1억분의 1까지 나눠 더하고, 굽은 반지름은 점에서만이 아니라 두 점 사이의 어디서도 그보다 급하지 않다고 보인 값이다(구간마다 위로 막은 값 — 1,000분의 1 안에서 더 급한 쪽으로 적는다)
 * 좌표는 mm. 일의 양: 점의 수에 비례(점마다 곡선을 수백 개 대어 본다)
 */
import type { V3 } from '../math';

/** 삼차 곡선 하나: 두 끝과 두 잡이 */
export type Cubic = readonly [V3, V3, V3, V3];
/** 지나갈 자리. dir이 있으면 그 쪽으로 지난다(끝과 클램프) */
export interface Stop {
  p: V3;
  dir?: V3;
}
/** 가장 급하게 굽은 데: 반지름(곧으면 Infinity), 곡선 위의 자리(0 ~ 1), 점 */
export interface Tight {
  r: number;
  t: number;
  at: V3;
}

export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
export const unit = (a: V3): V3 => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

export function pointAt([a, b, c, d]: Cubic, t: number): V3 {
  const s = 1 - t;
  const [x, y, z, w] = [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t];
  return [0, 1, 2].map((k) => a[k]! * x + b[k]! * y + c[k]! * z + d[k]! * w) as V3;
}
/** 자리에 대한 첫째 · 둘째 미분 */
export function slopeAt([a, b, c, d]: Cubic, t: number): V3 {
  const s = 1 - t;
  return [0, 1, 2].map((k) => 3 * (s * s * (b[k]! - a[k]!) + 2 * s * t * (c[k]! - b[k]!) + t * t * (d[k]! - c[k]!))) as V3;
}
const bendAt = ([a, b, c, d]: Cubic, t: number): V3 => [0, 1, 2].map((k) => 6 * ((1 - t) * (c[k]! - 2 * b[k]! + a[k]!) + t * (d[k]! - 2 * c[k]! + b[k]!))) as V3;
/** 굽은 정도(1 ÷ 반지름). 줄을 고르며 수만 번 부르므로 배열을 만들지 않는다 */
export function curveAt([a, b, c, d]: Cubic, t: number): number {
  const s = 1 - t;
  const [f, g, h] = [3 * s * s, 6 * s * t, 3 * t * t];
  const vx = f * (b[0] - a[0]) + g * (c[0] - b[0]) + h * (d[0] - c[0]);
  const vy = f * (b[1] - a[1]) + g * (c[1] - b[1]) + h * (d[1] - c[1]);
  const vz = f * (b[2] - a[2]) + g * (c[2] - b[2]) + h * (d[2] - c[2]);
  const wx = 6 * (s * (c[0] - 2 * b[0] + a[0]) + t * (d[0] - 2 * c[0] + b[0]));
  const wy = 6 * (s * (c[1] - 2 * b[1] + a[1]) + t * (d[1] - 2 * c[1] + b[1]));
  const wz = 6 * (s * (c[2] - 2 * b[2] + a[2]) + t * (d[2] - 2 * c[2] + b[2]));
  const l = Math.sqrt(vx * vx + vy * vy + vz * vz);
  const [x, y, z] = [vy * wz - vz * wy, vz * wx - vx * wz, vx * wy - vy * wx];
  return l > 0 ? Math.sqrt(x * x + y * y + z * z) / (l * l * l) : Infinity;
}

// ───────────────────────── 길이 ─────────────────────────

/** 다섯 점으로 더하는 자리와 몫(가우스-르장드르) */
const GAUSS: readonly (readonly [number, number])[] = [[0, 0.5688888888888889], [0.5384693101056831, 0.47862867049936647], [-0.5384693101056831, 0.47862867049936647], [0.906179845938664, 0.23692688505618908], [-0.906179845938664, 0.23692688505618908]];
/** 곡선의 t0 ~ t1의 길이 */
export function longOf(q: Cubic, t0 = 0, t1 = 1): number {
  const sum = (a: number, b: number): number => GAUSS.reduce((n, [x, w]) => n + w * len(slopeAt(q, (a + b) / 2 + ((b - a) / 2) * x)), 0) * ((b - a) / 2);
  const first = sum(t0, t1);
  const walk = (a: number, b: number, was: number, deep: number): number => {
    const m = (a + b) / 2;
    const [x, y] = [sum(a, m), sum(m, b)];
    // 토막마다의 어긋남을 온 길이의 몫으로: 먼 좌표에서 끝자리의 거칠기를 좇아 끝없이 나누지 않는다
    return deep > 16 || Math.abs(x + y - was) <= 1e-10 * first ? x + y : walk(a, m, x, deep + 1) + walk(m, b, y, deep + 1);
  };
  return t1 > t0 ? walk(t0, t1, first, 0) : 0;
}

// ───────────────────────── 가장 급한 데 ─────────────────────────

/** t0 ~ t1 어디서도 넘지 않는 굽은 정도. 두 미분의 곱은 t의 이차식이고(베른시타인의 세 값 안), 빠르기는 가운데의 것보다 많아야 둘째 미분 × 반만큼 작다 */
function mostIn(q: Cubic, t0: number, t1: number): number {
  const m = (t0 + t1) / 2;
  const turn = (t: number): V3 => cross(slopeAt(q, t), bendAt(q, t));
  const [a, b, c] = [turn(t0), turn(m), turn(t1)];
  // 이차식의 가운데 조종값 = 2·가운데 − 두 끝의 평균
  const mid = [0, 1, 2].map((k) => 2 * b[k]! - (a[k]! + c[k]!) / 2) as V3;
  const slow = len(slopeAt(q, m)) - (Math.max(len(bendAt(q, t0)), len(bendAt(q, t1))) * (t1 - t0)) / 2;
  return slow > 0 ? Math.max(len(a), len(mid), len(c)) / slow ** 3 : Infinity;
}
/** 가장 급하게 굽은 데. r은 곡선의 어디서도 그보다 작지 않다(1,000분의 1 안에서 작은 쪽) */
export function tightest(q: Cubic): Tight {
  let best = { k: 0, t: 0.5 };
  const look = (t: number): void => {
    const k = curveAt(q, t);
    if (k > best.k) best = { k, t };
  };
  for (let i = 0; i <= 16; i++) look(i / 16);
  let top = best.k;
  const todo: [number, number][] = Array.from({ length: 16 }, (_, i) => [i / 16, (i + 1) / 16]);
  const size = len(sub(q[3], q[0])) + len(sub(q[1], q[0])) + len(sub(q[2], q[3]));
  // 눈에 띄지 않을 만큼 덜 굽은 데까지 나누지는 않는다
  const flat = 1e-9 / (size || 1);
  for (let x = todo.pop(); x; x = todo.pop()) {
    const [a, b] = x;
    const k = mostIn(q, a, b);
    if (k <= Math.max(best.k * (1 + 1e-3), flat)) {
      top = Math.max(top, k);
      continue;
    }
    const m = (a + b) / 2;
    look(m);
    // 뾰족하게 되돌아가는 데: 더 나눠도 끝나지 않는다
    if (b - a < 1e-7) top = Infinity;
    else todo.push([a, m], [m, b]);
  }
  const k = Math.max(top, best.k);
  return { r: k > flat ? 1 / k : Infinity, t: best.t, at: pointAt(q, best.t) };
}

// ───────────────────────── 줄을 짓는다 ─────────────────────────

/** 잡이의 길이를 대어 볼 때의 굽은 정도: 몇 자리를 보고, 가장 급한 자리의 둘레를 좁힌다(뾰족한 데가 두 자리 사이에 숨지 않게) */
const LOOKS = 17;
function sharp(q: Cubic): number {
  let [k, t] = [0, 0];
  const look = (x: number): void => {
    const v = curveAt(q, x);
    if (v > k) [k, t] = [v, x];
  };
  for (let i = 0; i < LOOKS; i++) look(i / (LOOKS - 1));
  for (let step = 0.5 / (LOOKS - 1); step > 2e-3; step /= 2) {
    const mid = t;
    look(Math.max(0, mid - step));
    look(Math.min(1, mid + step));
  }
  return k;
}
/** 길이가 한 곧은 거리만큼 늘 때마다, 굽은 정도 × 곧은 거리가 얼마나 작아져야 하는지 */
const LONG = 1;
const cubic = (p: V3, u: V3, q: V3, v: V3, a: number, b: number): Cubic => [p, add(p, u, a), add(q, v, -b), q];
/** 두 점과 두 쪽 사이에서 가장 덜 급한 곡선. 곧은 데에서는 잡이가 3분의 1씩이고, 크게 한 바퀴 돌아 덜 급해지는 것은 고르지 않게 길이(현과 조종점들을 이은 길이의 가운데)도 함께 본다 */
function between(p: V3, u: V3, q: V3, v: V3, fine = true): { q: Cubic; cost: number } {
  const c = len(sub(q, p));
  const cost = (a: number, b: number): number => {
    const w = cubic(p, u, q, v, a * c, b * c);
    return sharp(w) * c + LONG * (a + b + len(sub(w[2], w[1])) / (c || 1) - 1) + 0.05 * (a - b) ** 2 + 0.02 * ((a - 1 / 3) ** 2 + (b - 1 / 3) ** 2);
  };
  let best = { a: 1 / 3, b: 1 / 3, n: cost(1 / 3, 1 / 3) };
  const look = (a: number, b: number): void => {
    if (!(a >= 0.05 && b >= 0.05 && a <= 1.3 && b <= 1.3)) return;
    const n = cost(a, b);
    if (n < best.n) best = { a, b, n };
  };
  for (const a of [0.2, 0.45, 0.65, 1]) for (const b of [0.2, 0.45, 0.65, 1]) look(a, b);
  for (let step = 0.16; step > (fine ? 1e-3 : 0.03); ) {
    const was = best.n;
    const { a, b } = best;
    for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]] as const) look(a + x * step, b + y * step);
    if (best.n >= was) step /= 2;
  }
  return { q: cubic(p, u, q, v, best.a * c, best.b * c), cost: best.n / (c || 1) };
}
/** 세 점을 지나는 원이 가운데 점에서 가는 쪽 */
function roundWay(a: V3, b: V3, c: V3): V3 {
  const [p, q] = [sub(b, a), sub(c, b)];
  const [x, y] = [dot(p, p), dot(q, q)];
  const w = add([p[0] / x, p[1] / x, p[2] / x], [q[0] / y, q[1] / y, q[2] / y]);
  // 온 길로 꼭 되돌아간다: 아무 옆으로
  return len(w) > 1e-9 / Math.sqrt(x) ? unit(w) : unit(cross(p, Math.abs(p[0]) < 0.6 * Math.sqrt(x) ? [1, 0, 0] : [0, 1, 0]));
}
/** 차례로 지나는 줄. 겹친 두 점(1만분의 1 mm 안)이 잇달아 있거나 점이 둘보다 적거나 끝에 쪽이 없으면 null */
export function routeOf(stops: readonly Stop[]): Cubic[] | null {
  const n = stops.length;
  if (n < 2 || !stops[0]!.dir || !stops[n - 1]!.dir || stops.some((s, i) => i > 0 && !(len(sub(s.p, stops[i - 1]!.p)) > 1e-4))) return null;
  const ways = stops.map((s, i): V3 => (s.dir ? unit(s.dir) : roundWay(stops[i - 1]!.p, s.p, stops[i + 1]!.p)));
  const at = (i: number, w: V3, fine: boolean): number => Math.max(between(stops[i - 1]!.p, ways[i - 1]!, stops[i]!.p, w, fine).cost, between(stops[i]!.p, w, stops[i + 1]!.p, ways[i + 1]!, fine).cost);
  const free = stops.flatMap((s, i) => (s.dir ? [] : [i]));
  // 쪽을 넣지 않은 점: 두 곡선 가운데 더 급한 것이 가장 덜 급해지는 쪽으로 조금씩 돌린다
  for (let turn = 0; turn < 3; turn++)
    for (const i of free) {
      let cost = at(i, ways[i]!, false);
      for (const step of [0.35, 0.12, 0.04]) {
        for (let go = 0; go < 4; go++) {
          const w = ways[i]!;
          const e = unit(cross(w, Math.abs(w[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0]));
          const g = cross(w, e);
          let next: V3 | null = null;
          for (let k = 0; k < 8; k++) {
            const a = (k * Math.PI) / 4;
            const v = unit(add(add(w, e, step * Math.cos(a)), g, step * Math.sin(a)));
            const c = at(i, v, false);
            if (c < cost * (1 - 1e-3)) [cost, next] = [c, v];
          }
          if (!next) break;
          ways[i] = next;
        }
      }
    }
  return stops.slice(1).map((s, i) => between(stops[i]!.p, ways[i]!, s.p, ways[i + 1]!).q);
}

// ───────────────────────── 곧은 토막들로 ─────────────────────────

/** 곧은 토막으로 나눈 줄: 점들과, 점마다의 곡선 번호 + 자리, 처음부터의 길이 */
export interface Line {
  at: V3[];
  on: number[];
  s: number[];
}
/** 줄을 따라 s만큼 간 점(줄 밖이면 그 끝) */
export function alongLine(line: Line, s: number): V3 {
  let k = 1;
  while (k < line.s.length - 1 && line.s[k]! < s) k++;
  const [u, w] = [line.s[k - 1]!, line.s[k]!];
  return add(line.at[k - 1]!, sub(line.at[k]!, line.at[k - 1]!), Math.min(1, Math.max(0, (s - u) / (w - u || 1))));
}
/** 곡선에서 dev보다 멀지 않게 나눈다 */
export function splitLine(route: readonly Cubic[], dev: number): Line {
  const out: Line = { at: [route[0]![0]], on: [0], s: [0] };
  let run = 0;
  route.forEach((q, i) => {
    let t = 0;
    while (t < 1) {
      // 토막이 현에서 벗어나는 것은 많아야 둘째 미분 × 폭² ÷ 8. 둘째 미분은 t의 일차식이라 두 끝이 가장 크다
      let step = 1 - t;
      for (let k = 0; k < 3; k++) {
        const most = Math.max(len(bendAt(q, t)), len(bendAt(q, Math.min(1, t + step))));
        step = Math.min(1 - t, most > 0 ? Math.sqrt((8 * dev) / most) : 1);
      }
      const most = Math.max(len(bendAt(q, t)), len(bendAt(q, Math.min(1, t + step))));
      if (most * step * step > 8 * dev) step *= 0.7;
      const next = 1 - t - step < 1e-9 ? 1 : t + step;
      run += longOf(q, t, next);
      t = next;
      out.at.push(t === 1 ? q[3] : pointAt(q, t));
      out.on.push(i + t);
      out.s.push(run);
    }
  });
  return out;
}
