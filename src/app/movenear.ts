/**
 * 움직이는 삼각형 둘이 언제 얼마나 가까운지(600차 — 순수, DOM 없음. 움직여 보기 워커 movesweep.ts): 축은 z다(돌리기는 z 둘레의 각, 밀기는 z 쪽 길이).
 *
 * - 셈의 거의 모두가 여기서 든다: 둥근 면이 든 조립은 삼각형 짝 하나를 때마다 재는 일이 수백만 번이다. 그래서 배열을 새로 만들지 않고 수만으로 센다
 * - 가까울 수 있는 때는 재어 보기 전에 식으로 좁힌다(windows): 한쪽의 평면과 세 변의 바깥에서 상대를 두른 공까지가 A·cos(s + φ)라, 그 안에 드는 각이 바로 나온다.
 *   축 가까이에서 멀리까지 뻗은 가는 조각은 도는 각의 상자가 넓어, 재어 보기만으로는 언제 가까운지 가리지 못하고 끝없이 나뉘었다
 */
import type { V3 } from '../math';

/** 삼각형 하나의 셈에 쓰는 수: 꼭짓점 아홉 · 두른 공(가운데와 반지름) · 법선과 그 자리 · 변마다 바깥쪽과 그 자리 */
export type Flat = Float64Array;
const [BALL, NORMAL, SIDE] = [9, 13, 17];
/** 두른 공의 반지름 */
export const wideOf = (f: Flat): number => f[BALL + 3]!;
export const TURN = 2 * Math.PI;

export function flatten(p: readonly V3[]): Flat {
  const f = new Float64Array(29);
  for (let i = 0; i < 3; i++) for (let c = 0; c < 3; c++) f[i * 3 + c] = p[i]![c]!;
  const edge = (i: number, j: number, c: number): number => f[j * 3 + c]! - f[i * 3 + c]!;
  // 가장 긴 변의 가운데에서 두른 공: 둔각이면 가장 작은 공이다
  let [far, at] = [-1, 0];
  for (let i = 0; i < 3; i++) {
    const j = i === 2 ? 0 : i + 1;
    const l = edge(i, j, 0) ** 2 + edge(i, j, 1) ** 2 + edge(i, j, 2) ** 2;
    if (l > far) [far, at] = [l, i];
  }
  const to = at === 2 ? 0 : at + 1;
  let r = 0;
  for (let c = 0; c < 3; c++) f[BALL + c] = (f[at * 3 + c]! + f[to * 3 + c]!) / 2;
  for (let i = 0; i < 3; i++) r = Math.max(r, Math.hypot(f[i * 3]! - f[BALL]!, f[i * 3 + 1]! - f[BALL + 1]!, f[i * 3 + 2]! - f[BALL + 2]!));
  f[BALL + 3] = r;
  const [ax, ay, az, bx, by, bz] = [edge(0, 1, 0), edge(0, 1, 1), edge(0, 1, 2), edge(0, 2, 0), edge(0, 2, 1), edge(0, 2, 2)];
  const [nx, ny, nz] = [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
  const l = Math.hypot(nx, ny, nz);
  // 한 줄로 누운 삼각형은 법선을 0으로 둔다: 세 변만으로 잰다
  if (!(l > 1e-12 * far)) return f;
  [f[NORMAL], f[NORMAL + 1], f[NORMAL + 2]] = [nx / l, ny / l, nz / l];
  f[NORMAL + 3] = f[NORMAL]! * f[0]! + f[NORMAL + 1]! * f[1]! + f[NORMAL + 2]! * f[2]!;
  for (let i = 0; i < 3; i++) {
    const j = i === 2 ? 0 : i + 1;
    const [ex, ey, ez] = [edge(i, j, 0), edge(i, j, 1), edge(i, j, 2)];
    const k = Math.hypot(ex, ey, ez);
    if (!(k > 0)) continue;
    const o = SIDE + i * 4;
    [f[o], f[o + 1], f[o + 2]] = [(ey * f[NORMAL + 2]! - ez * f[NORMAL + 1]!) / k, (ez * f[NORMAL]! - ex * f[NORMAL + 2]!) / k, (ex * f[NORMAL + 1]! - ey * f[NORMAL]!) / k];
    f[o + 3] = f[o]! * f[i * 3]! + f[o + 1]! * f[i * 3 + 1]! + f[o + 2]! * f[i * 3 + 2]!;
  }
  return f;
}

/** 점 (x, y, z)에서 삼각형까지가 이보다 가까울 수 없다: 그 평면과 세 변의 바깥에서 잰다(한 줄로 누운 삼각형이면 0) */
export function beyond(f: Flat, x: number, y: number, z: number): number {
  let m = Math.abs(f[NORMAL]! * x + f[NORMAL + 1]! * y + f[NORMAL + 2]! * z - f[NORMAL + 3]!);
  for (let o = SIDE; o < 29; o += 4) m = Math.max(m, f[o]! * x + f[o + 1]! * y + f[o + 2]! * z - f[o + 3]!);
  return m;
}

// ───────────────────────── 거리 ─────────────────────────

/** 마지막으로 잰 가장 가까운 두 점: 움직인 쪽 셋과 가만히 있는 쪽 셋 */
export const spot = new Float64Array(6);
/** 움직인 삼각형과 그 법선 */
const M = new Float64Array(12);
/** 점 (x, y, z)를 삼각형 T(법선은 N의 n부터)에 내린 발이 안에 드는지 */
function inside(T: Flat, N: Float64Array, n: number, x: number, y: number, z: number): boolean {
  const nx = N[n]!, ny = N[n + 1]!, nz = N[n + 2]!;
  for (let i = 0; i < 9; i += 3) {
    const j = i === 6 ? 0 : i + 3;
    const ax = T[i]!, ay = T[i + 1]!, az = T[i + 2]!;
    const ex = T[j]! - ax, ey = T[j + 1]! - ay, ez = T[j + 2]! - az, wx = x - ax, wy = y - ay, wz = z - az;
    if ((ey * wz - ez * wy) * nx + (ez * wx - ex * wz) * ny + (ex * wy - ey * wx) * nz < 0) return false;
  }
  return true;
}
/** T의 변이 삼각형 U(법선은 N의 n부터, h는 T의 꼭짓점마다 U의 평면에서 떨어진 만큼)를 꿰뚫으면 그 점을 spot에 */
function pierces(T: Flat, U: Flat, N: Float64Array, n: number, h0: number, h1: number, h2: number): boolean {
  for (let i = 0; i < 3; i++) {
    const a = i === 0 ? h0 : i === 1 ? h1 : h2, b = i === 0 ? h1 : i === 1 ? h2 : h0;
    if (!(a * b < 0)) continue;
    const p = i * 3, q = i === 2 ? 0 : i * 3 + 3, k = a / (a - b);
    const x = T[p]! + (T[q]! - T[p]!) * k, y = T[p + 1]! + (T[q + 1]! - T[p + 1]!) * k, z = T[p + 2]! + (T[q + 2]! - T[p + 2]!) * k;
    if (!inside(U, N, n, x, y, z)) continue;
    spot[0] = x;
    spot[1] = y;
    spot[2] = z;
    spot[3] = x;
    spot[4] = y;
    spot[5] = z;
    return true;
  }
  return false;
}
/** 지금까지 거리를 잰 횟수: 셈의 일의 양은 거의 이것이다(시험이 센다) */
export const work = { looks: 0 };
/** s만큼 움직인 a와 b 사이의 거리. 가장 가까운 두 점은 spot에. 서로 꿰뚫었으면 0이다 */
export function between(turn: boolean, a: Flat, b: Flat, s: number): number {
  work.looks++;
  if (turn) {
    const c = Math.cos(s), k = Math.sin(s);
    for (let i = 0; i < 9; i += 3) {
      const x = a[i]!, y = a[i + 1]!;
      M[i] = c * x - k * y;
      M[i + 1] = k * x + c * y;
      M[i + 2] = a[i + 2]!;
    }
    const x = a[NORMAL]!, y = a[NORMAL + 1]!;
    M[9] = c * x - k * y;
    M[10] = k * x + c * y;
  } else {
    for (let i = 0; i < 9; i += 3) {
      M[i] = a[i]!;
      M[i + 1] = a[i + 1]!;
      M[i + 2] = a[i + 2]! + s;
    }
    M[9] = a[NORMAL]!;
    M[10] = a[NORMAL + 1]!;
  }
  M[11] = a[NORMAL + 2]!;
  let best = Infinity;
  // ── 변과 변 ──
  for (let i = 0; i < 9; i += 3) {
    const i1 = i === 6 ? 0 : i + 3;
    const px = M[i]!, py = M[i + 1]!, pz = M[i + 2]!;
    const dx = M[i1]! - px, dy = M[i1 + 1]! - py, dz = M[i1 + 2]! - pz;
    const aa = dx * dx + dy * dy + dz * dz;
    for (let j = 0; j < 9; j += 3) {
      const j1 = j === 6 ? 0 : j + 3;
      const rx = b[j]!, ry = b[j + 1]!, rz = b[j + 2]!;
      const ex = b[j1]! - rx, ey = b[j1 + 1]! - ry, ez = b[j1 + 2]! - rz;
      const wx = px - rx, wy = py - ry, wz = pz - rz;
      const g = ex * ex + ey * ey + ez * ez;
      const f = ex * wx + ey * wy + ez * wz;
      const c = dx * wx + dy * wy + dz * wz;
      const h = dx * ex + dy * ey + dz * ez;
      const den = aa * g - h * h;
      let u = 0;
      if (den > 1e-12 * aa * g) {
        u = (h * f - c * g) / den;
        u = u < 0 ? 0 : u > 1 ? 1 : u;
      }
      let v = g > 0 ? (h * u + f) / g : -1;
      // 상대가 점이면(두른 공) 이 변에서 그 점의 발로
      if (v < 0 || v > 1) {
        v = v < 0 ? 0 : 1;
        u = aa > 0 ? (h * v - c) / aa : 0;
        u = u < 0 ? 0 : u > 1 ? 1 : u;
      }
      const x = wx + dx * u - ex * v, y = wy + dy * u - ey * v, z = wz + dz * u - ez * v;
      const d = x * x + y * y + z * z;
      if (d < best) {
        best = d;
        spot[0] = px + dx * u;
        spot[1] = py + dy * u;
        spot[2] = pz + dz * u;
        spot[3] = rx + ex * v;
        spot[4] = ry + ey * v;
        spot[5] = rz + ez * v;
      }
    }
  }
  best = Math.sqrt(best);
  // ── 꼭짓점과 면 ── 발이 면 안에 드는 것만(밖이면 변에서 이미 쟀다)
  const nx = b[NORMAL]!, ny = b[NORMAL + 1]!, nz = b[NORMAL + 2]!;
  const mx = M[9]!, my = M[10]!, mz = M[11]!;
  const kb = b[NORMAL + 3]!;
  const h0 = nx * M[0]! + ny * M[1]! + nz * M[2]! - kb;
  const h1 = nx * M[3]! + ny * M[4]! + nz * M[5]! - kb;
  const h2 = nx * M[6]! + ny * M[7]! + nz * M[8]! - kb;
  const ka = mx * M[0]! + my * M[1]! + mz * M[2]!;
  const g0 = mx * b[0]! + my * b[1]! + mz * b[2]! - ka;
  const g1 = mx * b[3]! + my * b[4]! + mz * b[5]! - ka;
  const g2 = mx * b[6]! + my * b[7]! + mz * b[8]! - ka;
  if (nx || ny || nz)
    for (let i = 0; i < 3; i++) {
      const h = i === 0 ? h0 : i === 1 ? h1 : h2;
      const x = M[i * 3]!, y = M[i * 3 + 1]!, z = M[i * 3 + 2]!;
      if (!(Math.abs(h) < best) || !inside(b, b, NORMAL, x, y, z)) continue;
      best = Math.abs(h);
      spot[0] = x;
      spot[1] = y;
      spot[2] = z;
      spot[3] = x - nx * h;
      spot[4] = y - ny * h;
      spot[5] = z - nz * h;
    }
  if (mx || my || mz)
    for (let i = 0; i < 3; i++) {
      const h = i === 0 ? g0 : i === 1 ? g1 : g2;
      const x = b[i * 3]!, y = b[i * 3 + 1]!, z = b[i * 3 + 2]!;
      if (!(Math.abs(h) < best) || !inside(M, M, 9, x, y, z)) continue;
      best = Math.abs(h);
      spot[0] = x - mx * h;
      spot[1] = y - my * h;
      spot[2] = z - mz * h;
      spot[3] = x;
      spot[4] = y;
      spot[5] = z;
    }
  // 한 평면의 한쪽에만 있으면 꿰뚫지 않는다. 귀와 변끼리만 재면 깊이 겹친 두 조각이 멀리 떨어진 것으로 보인다
  if (!(best > 0) || (h0 > 0 && h1 > 0 && h2 > 0) || (h0 < 0 && h1 < 0 && h2 < 0) || (g0 > 0 && g1 > 0 && g2 > 0) || (g0 < 0 && g1 < 0 && g2 < 0)) return best;
  return pierces(M, b, b, NORMAL, h0, h1, h2) || pierces(b, M, M, 9, g0, g1, g2) ? 0 : best;
}

// ───────────────────────── 가까울 수 있는 때 ─────────────────────────

/** windows가 찾은 구간들: 처음과 끝이 번갈아 */
export const span = new Float64Array(32);
let count = 0;
const NEXT = new Float64Array(32);
/** 구간들을 lo ≤ big·cos(s + from) ≤ hi인 데로 좁힌다 */
function within(big: number, from: number, lo: number, hi: number): void {
  if (!(big > 0)) {
    if (lo > 0 || hi < 0) count = 0;
    return;
  }
  const [c0, c1] = [lo / big, hi / big];
  if (c0 > 1 || c1 < -1) {
    count = 0;
    return;
  }
  if (c0 <= -1 && c1 >= 1) return;
  const near = c1 >= 1 ? 0 : Math.acos(c1);
  const far = c0 <= -1 ? Math.PI : Math.acos(c0);
  // 드는 각은 ±[near, far]. 두 조각이 0이나 π에서 만나면 하나다
  const one = near === 0 || far === Math.PI;
  let n = 0;
  for (let i = 0; i < count; i++) {
    const [p, q] = [span[i * 2]!, span[i * 2 + 1]!];
    for (let k = 0; k < (one ? 1 : 2); k++) {
      const [a, b] = one ? (near === 0 ? [-far, far] : [near, TURN - near]) : k ? [TURN - far, TURN - near] : [near, far];
      for (let m = a - from + Math.ceil((p + from - b) / TURN) * TURN; m <= q; m += TURN) {
        const [x, y] = [Math.max(p, m), Math.min(q, m + b - a)];
        if (x > y) continue;
        // 담을 자리가 없으면 좁히지 않는다
        if (n === 16) return;
        NEXT[n * 2] = x;
        NEXT[n++ * 2 + 1] = y;
      }
    }
  }
  span.set(NEXT);
  count = n;
}
/** (nx, ny, nz)·(움직인 (x, y, z))가 lo ~ hi인 데로 */
function narrow(turn: boolean, nx: number, ny: number, nz: number, x: number, y: number, z: number, lo: number, hi: number, back: boolean): void {
  if (turn) {
    // back이면 도는 것이 법선 쪽이다: n을 s만큼 돌린 것 · x = |n||x| cos(s + n의 각 − x의 각)
    const big = Math.sqrt((nx * nx + ny * ny) * (x * x + y * y));
    const from = big > 0 ? (back ? -1 : 1) * (Math.atan2(y, x) - Math.atan2(ny, nx)) : 0;
    return within(big, from, lo - nz * z, hi - nz * z);
  }
  // 밀기: n·x ± nz·s
  const at = nx * x + ny * y + nz * z;
  const by = back ? -nz : nz;
  if (Math.abs(by) < 1e-12) {
    if (at < lo || at > hi) count = 0;
    return;
  }
  const [p, q] = [(lo - at) / by, (hi - at) / by];
  span[0] = Math.max(span[0]!, Math.min(p, q));
  span[1] = Math.min(span[1]!, Math.max(p, q));
  if (span[0]! > span[1]!) count = 0;
}
/** 삼각형 T의 평면과 세 변의 바깥에서 상대를 두른 공(B)까지가 r 안인 때로 좁힌다. back이면 도는 것이 T다 */
function beside(turn: boolean, T: Flat, B: Flat, r: number, back: boolean): void {
  const [x, y, z] = [B[BALL]!, B[BALL + 1]!, B[BALL + 2]!];
  const by = B[BALL + 3]! + r;
  for (let o = NORMAL; o < 29 && count; o += 4) {
    const k = T[o + 3]!;
    if (T[o] || T[o + 1] || T[o + 2]) narrow(turn, T[o]!, T[o + 1]!, T[o + 2]!, x, y, z, o === NORMAL ? k - by : -Infinity, k + by, back);
  }
}
/** p ~ q 가운데 움직인 a와 b가 r보다 가까울 수 있는 구간의 수(span에 담는다). 밀기는 늘 하나까지다 */
export function windows(turn: boolean, a: Flat, b: Flat, p: number, q: number, r: number): number {
  [span[0], span[1]] = [p, q];
  count = p <= q ? 1 : 0;
  if (count && r < 1e9) {
    // 셈의 반올림만큼은 남긴다
    const more = r + 1e-9 * (1 + a[BALL + 3]! + b[BALL + 3]!);
    beside(turn, a, b, more, true);
    if (count) beside(turn, b, a, more, false);
  }
  return count;
}

// ───────────────────────── 공으로 어림하기 ─────────────────────────

/** 나무의 마디를 두른 공: 삼각형처럼 셈에 준다. between은 가운데까지의 거리를 잰다 */
export function ballFlat(x: number, y: number, z: number, r: number): Flat {
  const f = new Float64Array(29);
  for (let i = 0; i < BALL + 3; i += 3) [f[i], f[i + 1], f[i + 2]] = [x, y, z];
  f[BALL + 3] = r;
  return f;
}
/** from ~ end를 움직이는 동안 두 공의 가운데가 가장 가까울 때의 거리에서 두 반지름을 뺀 것 */
export function nearing(turn: boolean, a: Flat, b: Flat, from: number, end: number): number {
  const both = a[BALL + 3]! + b[BALL + 3]!;
  const [ax, ay, bx, by] = [a[BALL]!, a[BALL + 1]!, b[BALL]!, b[BALL + 1]!];
  let dz = b[BALL + 2]! - a[BALL + 2]!;
  if (!turn) {
    dz -= Math.min(end, Math.max(from, dz));
    return Math.hypot(ax - bx, ay - by, dz) - both;
  }
  const [p, q] = [Math.hypot(ax, ay), Math.hypot(bx, by)];
  // 맞대려면 돌아야 할 각. 지나쳤으면 처음이나 끝에서 모자란 만큼
  let off = Math.atan2(by, bx) - Math.atan2(ay, ax) - from;
  off -= Math.floor(off / TURN) * TURN;
  off = off <= end - from ? 0 : Math.min(off - (end - from), TURN - off);
  return Math.sqrt(Math.max(0, (p - q) ** 2 + 2 * p * q * (1 - Math.cos(off))) + dz * dz) - both;
}
