/**
 * 잇수 세기(622차 — 순수, DOM 없음): 맞물림의 비를 넣을 때 보일 것만 모형에서 센다. 센 값은 사람이 누르기 전에는 쓰이지 않는다(linkview.ts).
 *
 * - 톱니: 축에 수직으로 자른 둘레가 같은 가운데의 원과 만나는 자리를 센다. 원을 이 끝에서 뿌리 쪽으로 조금씩 옮기며, 만나는 수가 그대로이고 간격이 고른 동안이 이의 높이다
 * - 랙: 홈의 방향과 나란한 선으로 같은 일을 해 이의 간격을 잰다
 * - 이의 높이가 잇수에 견주어 너무 얕으면 이가 아니라 둥근 면을 자른 현이나 널링이다: 세지 않는다
 * - 이의 둘레(bandsOf — 623차): 맞물린 두 부품에서 이가 난 데(이뿌리에서 이끝까지, 그 높이)를 피치원이나 피치선에서 안팎으로 넓혀 가며 찾는다. 걸림과 틈에서 그 둘레끼리만 뺀다(linksweep.ts)
 */
import type { P2 } from './linkage';
import type { V3 } from './moveask';

/** 자른 선들: 점마다 둘(a · b) */
export type Cut = Float64Array;
const dot = (a: ArrayLike<number>, b: ArrayLike<number>): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;

/** 삼각형들(점마다 셋, 셋씩)을 n에 수직인 평면(높이 z)으로 자른 선들. 자리는 o에서 u · v로 잰다 */
export function cutAt(P: Float64Array, o: V3, u: V3, v: V3, n: V3, z: number): Cut {
  const out: number[] = [];
  const high = (i: number): number => (P[i]! - o[0]) * n[0] + (P[i + 1]! - o[1]) * n[1] + (P[i + 2]! - o[2]) * n[2] - z;
  for (let t = 0; t + 8 < P.length; t += 9) {
    const h = high(t), h1 = high(t + 3), h2 = high(t + 6);
    // 거의 모든 삼각형은 지나지 않는다
    if (h > 0 === h1 > 0 && h > 0 === h2 > 0) continue;
    cross3(out, P, t, o, u, v, [h, h1, h2]);
  }
  return Float64Array.from(out);
}
/** 평면을 지나는 삼각형 하나의 선 */
function cross3(out: number[], P: Float64Array, t: number, o: V3, u: V3, v: V3, h: V3): void {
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
    const got = evenly(lineHits(cut, y), null);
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

// ───────────────────────── 이의 둘레(623차) ─────────────────────────

/** 이가 난 데. 톱니면 축(at)에서 잰 반지름, 랙(dir)이면 톱니의 축에서 dir에 수직으로 잰 거리의 안과 밖. z는 움직이는 평면에서 잰 높이 */
export interface Band {
  at: P2;
  dir?: P2;
  r: [number, number];
  z: [number, number];
}
/** 이끝과 이뿌리를 이만큼(이 높이의 몫) 넉넉히: 둥근 이끝을 자른 현에서는 이끝보다 조금 안에서 만나는 수가 바뀐다. 이뿌리의 틈(높이의 0.11배)보다는 작다 */
const LOOSE = 0.08;
/** 고르게 선 이가 r0에서 그대로 이어지는 안과 밖: 만나는 수가 바뀌는 데까지 한 걸음씩 넓힌다 */
function rows(hits: (r: number) => number[], turn: number | null, r0: number, step: number): { n: number; r: [number, number]; gap: number } | null {
  const { n, gap } = evenly(hits(r0), turn);
  if (!n) return null;
  const out = (way: 1 | -1): number => {
    let k = 1;
    while (k < MANY && evenly(hits(r0 + way * k * step), turn).n === n) k++;
    return r0 + way * k * step;
  };
  const [lo, hi] = [out(-1), out(1)];
  const more = LOOSE * (hi - lo);
  return { n, r: [lo - more, hi + more], gap };
}
/** 높이 z에서 자른 데의 이. 이라고 하기에 너무 얕으면 null */
function cutRows(P: Float64Array, o: V3, u: V3, v: V3, n: V3, z: number, r: number, rack: boolean): ReturnType<typeof rows> {
  const cut = cutAt(P, o, u, v, n, z);
  const step = STEP * Math.abs(r);
  const got = rack ? rows((y) => lineHits(cut, y), null, r, step) : rows((q) => (q > 0 ? round(cut, q) : []), 2 * Math.PI, r, step);
  const high = got ? (got.r[1] - got.r[0]) / (1 + 2 * LOOSE) - step : 0;
  return got && (rack ? high > 0.25 * got.gap : (high * got.n) / r > TALL) ? got : null;
}
/** 선들이 v = y와 만나는 자리의 u */
function lineHits(cut: Cut, y: number): number[] {
  const at: number[] = [];
  for (let k = 0; k < cut.length; k += 4) {
    const [p, q] = [cut[k + 1]! - y, cut[k + 3]! - y];
    if (p > 0 !== q > 0) at.push(cut[k]! + ((cut[k + 2]! - cut[k]!) * p) / (p - q));
  }
  return at;
}
/** 맞물린 한쪽: 삼각형들, 축의 자리(움직이는 평면에서), 피치원의 반지름(랙이면 축에서 피치선까지 — dir의 왼쪽이 양) */
export interface Toothed {
  P: Float64Array;
  at: P2;
  r: number;
  dir?: P2;
}
/** 꼭짓점들의 높이(작은 것부터, 같은 것은 하나로) */
function levels({ P }: Toothed, o: V3, n: V3): number[] {
  const all = new Set<number>();
  for (let i = 0; i < P.length; i += 3) all.add((P[i]! - o[0]) * n[0] + (P[i + 1]! - o[1]) * n[1] + (P[i + 2]! - o[2]) * n[2]);
  const l = [...all].sort((p, q) => p - q);
  const tiny = 1e-6 * (1 + l[l.length - 1]! - l[0]!);
  return l.filter((v, i) => !i || v - l[i - 1]! > tiny);
}
/** 둘레 안에만 있으면서 높이 z의 두 끝을 걸쳐 지나는 삼각형의 수 */
function crossing(P: Float64Array, o: V3, u: V3, v: V3, n: V3, r: readonly [number, number], z: readonly [number, number], rack: boolean): number {
  let many = 0;
  const tiny = 1e-4 * (z[1] - z[0]);
  const high = (i: number): number => (P[i]! - o[0]) * n[0] + (P[i + 1]! - o[1]) * n[1] + (P[i + 2]! - o[2]) * n[2];
  for (let t = 0; t + 8 < P.length; t += 9) {
    const a = high(t), b = high(t + 3), c = high(t + 6);
    const [lo, hi] = [Math.min(a, b, c), Math.max(a, b, c)];
    if (!((lo < z[0] - tiny && hi > z[0] + tiny) || (lo < z[1] - tiny && hi > z[1] + tiny))) continue;
    let inside = true;
    for (let i = 0; i < 9 && inside; i += 3) {
      const w: V3 = [P[t + i]! - o[0], P[t + i + 1]! - o[1], P[t + i + 2]! - o[2]];
      const d = rack ? dot(w, v) : Math.hypot(dot(w, u), dot(w, v));
      inside = d >= r[0] && d <= r[1];
    }
    if (inside) many++;
  }
  return many;
}
/**
 * 맞물린 두 쪽의 이의 둘레. 둘이 함께 있는 높이에서 피치원(피치선)에 고르게 선 이를 찾고, 그 이가 이어지는 높이까지 넓힌다. 어느 한쪽에서라도 가르지 못하면 null.
 * 일의 양: 한쪽마다 삼각형 수 × (찾아본 높이 일곱까지 + 높이의 수의 로그)
 */
export function bandsOf(two: readonly [Toothed, Toothed], { o, u, v, n }: { o: V3; u: V3; v: V3; n: V3 }): [Band, Band] | null {
  const all = two.map((t) => (t.P.length ? levels(t, o, n) : []));
  const [lo, hi] = [Math.max(...all.map((l) => l[0] ?? Infinity)), Math.min(...all.map((l) => l[l.length - 1] ?? -Infinity))];
  if (!(hi > lo)) return null;
  const out = two.map((t, i): Band | null => {
    const l = all[i]!;
    const lay = ([a, b]: P2, from: V3): V3 => [0, 1, 2].map((c) => from[c]! + u[c]! * a + v[c]! * b) as V3;
    const way = t.dir && lay(t.dir, [0, 0, 0]);
    const [x, y]: [V3, V3] = way ? [way, cross(n, way)] : [u, v];
    const axis = lay(t.at, o);
    const look = (z: number): ReturnType<typeof rows> => cutRows(t.P, axis, x, y, n, z, t.r, !!way);
    // 함께 있는 높이의 토막들을 두꺼운 것부터
    const rooms = l.slice(1).map((b, k) => ({ k, a: Math.max(lo, l[k]!), b: Math.min(hi, b) })).filter((q) => q.b > q.a).sort((p, q) => q.b - q.a - (p.b - p.a)).slice(0, 7);
    for (const { k, a, b } of rooms) {
      const got = look(a + 0.513 * (b - a));
      if (!got) continue;
      const same = (j: number): boolean => { const m = look(l[j]! + 0.513 * (l[j + 1]! - l[j]!)); return m?.n === got.n && m.r[0] < got.r[1] && m.r[1] > got.r[0]; };
      /** 이가 이어지는 마지막 토막: 반씩 좁힌다 */
      const far = (from: number, end: number): number => {
        let [p, q] = [from, end];
        while (Math.abs(q - p) > 1) { const m = Math.trunc((p + q) / 2); if (same(m)) p = m; else q = m; }
        return p;
      };
      const z: [number, number] = [l[far(k, -1)]!, l[far(k, l.length - 1) + 1]!];
      // 이가 난 높이에 걸친 손잡이가 이를 덮으면, 이의 옆면이 찾은 높이 밖으로 나온다: 가른 것이 아니다
      return crossing(t.P, axis, x, y, n, got.r, z, !!way) < got.n ? { at: t.at, ...(t.dir ? { dir: t.dir } : {}), r: got.r, z } : null;
    }
    return null;
  });
  return out[0] && out[1] ? [out[0], out[1]] : null;
}
