/**
 * 부품을 두른 작은 네모(614차 — 순수, DOM 없음. 워커 pack.worker.ts가 화면 밖에서 돌린다): 놓인 자리의 좌표축이 아니라 부품의 면에 맞춘 네모와 그 방향. 바디가 여럿인 용접물이나 조립은 모두를 한 덩이로 두른다
 *
 * - 방향: 넓은 평면들의 법선(스물넷까지)과 좌표축마다, 그 방향에서 본 볼록 껍질에 닿는 가장 작은 네모. 나온 네모의 세 방향에서 다시 재어 줄지 않을 때까지 되풀이한다. 가장 작다는 증명은 아니다
 * - 세워 둘 것은 정한 위쪽을 그대로 두고 옆으로만 돌린다
 * - 크기는 꼭짓점에 둥근 면이 나온 만큼을 더한다: 이웃한 두 꼭짓점의 법선 사이에 그 방향의 끝이 있으면, 둘을 지나는 원호의 꼭대기까지. 삼각형만 재면 둥근 부품이 조금 작게 나와 꼭 맞춘 상자에 들지 않는다
 * 일의 양: 방향의 수 × 꼭짓점의 수(많으면 껍데기의 점들에서 고르고 크기는 모두에서 잰다)
 */
import type { P2 } from './outline';
import type { V3 } from './pack';
import { hullOf, turnsOf } from './stock';

/** 형상 하나: 꼭짓점과 법선(없으면 둥근 만큼을 더하지 않는다) */
export interface HugShape {
  positions: Float32Array;
  /** 화면용으로 줄인 정수일 수도 있고(길이를 다시 맞춘다), 꼭짓점마다 셋이나 넷이다(넷째는 자리를 맞추는 것) */
  normals?: ArrayLike<number>;
  indices?: Uint32Array | Uint16Array;
}
export interface HugSeat {
  shape: number;
  matrix?: number[];
  origin?: number[];
}
/** 두른 네모: 서로 수직인 세 방향(오른손), 방향마다 가장 낮은 자리와 길이(mm) */
export interface Hug {
  axes: [V3, V3, V3];
  lo: V3;
  size: V3;
}

const dot = (a: ArrayLike<number>, b: ArrayLike<number>): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const square = (n: V3): [V3, V3] => {
  const u = unit(cross(n, Math.abs(n[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0]));
  return [u, cross(n, u)];
};
/** 이보다 많으면 껍데기의 점들로 방향을 고른다 */
const MANY = 4000;
const CELLS = 48;

/** 놓인 자리로 옮긴 점과 법선(mm) */
interface Cloud {
  P: Float64Array;
  N: Float32Array | null;
  I: ArrayLike<number> | null;
}
function placed(s: HugShape, { matrix: m, origin: o }: HugSeat, mm: number): Cloud {
  const n = s.positions.length;
  const P = new Float64Array(n);
  const N = s.normals ? new Float32Array(n) : null;
  const by = s.normals && 3 * s.normals.length === 4 * n ? 4 : 3;
  for (let i = 0; i < n; i += 3) {
    const [x, y, z] = [s.positions[i]! + (o?.[0] ?? 0), s.positions[i + 1]! + (o?.[1] ?? 0), s.positions[i + 2]! + (o?.[2] ?? 0)];
    const j = (i / 3) * by;
    const [a, b, c] = N ? [s.normals![j]!, s.normals![j + 1]!, s.normals![j + 2]!] : [0, 0, 0];
    for (let k = 0; k < 3; k++) {
      P[i + k] = (m ? m[k]! * x + m[k + 4]! * y + m[k + 8]! * z + m[k + 12]! : [x, y, z][k]!) * mm;
      if (N) N[i + k] = m ? m[k]! * a + m[k + 4]! * b + m[k + 8]! * c : [a, b, c][k]!;
    }
    if (N) {
      const l = Math.hypot(N[i]!, N[i + 1]!, N[i + 2]!) || 1;
      for (let k = 0; k < 3; k++) N[i + k] = N[i + k]! / l;
    }
  }
  return { P, N, I: s.indices ?? null };
}

/** 넓은 평면들의 법선부터 */
function waysOf(clouds: readonly Cloud[]): V3[] {
  const ways: { n: V3; area: number; sum: V3 }[] = [];
  for (const { P, I } of clouds) {
    const count = I ? I.length : P.length / 3;
    for (let t = 0; t + 2 < count; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => (I ? I[t + k]! : t + k) * 3) as [number, number, number];
      const n = cross([P[b]! - P[a]!, P[b + 1]! - P[a + 1]!, P[b + 2]! - P[a + 2]!], [P[c]! - P[a]!, P[c + 1]! - P[a + 1]!, P[c + 2]! - P[a + 2]!]);
      const l = Math.hypot(n[0], n[1], n[2]);
      if (!(l > 0)) continue;
      const u: V3 = [n[0] / l, n[1] / l, n[2] / l];
      const had = ways.find((w) => Math.abs(dot(w.n, u)) > 1 - 5e-7);
      // 방향은 넓이로 더한 것: 좌표가 float32라 작은 삼각형의 법선은 만분의 일쯤 틀리고, 넓은 판에서 그만큼 두꺼워진다
      const w = had ?? { n: u, area: 0, sum: [0, 0, 0] as V3 };
      const side = dot(w.n, u) < 0 ? -1 : 1;
      for (let k = 0; k < 3; k++) w.sum[k] = w.sum[k]! + side * n[k]!;
      w.area += l;
      if (!had && ways.length < 256) ways.push(w);
    }
  }
  return ways.sort((a, b) => b.area - a.area).slice(0, 24).map((w) => unit(w.sum));
}
/** 껍데기의 점들: 세 방향의 칸마다 두 끝 */
function shell(clouds: readonly Cloud[]): V3[] {
  const all = clouds.reduce((n, c) => n + c.P.length / 3, 0);
  if (all <= MANY) return clouds.flatMap(({ P }) => Array.from({ length: P.length / 3 }, (_, i): V3 => [P[i * 3]!, P[i * 3 + 1]!, P[i * 3 + 2]!]));
  const [lo, hi]: [V3, V3] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  for (const { P } of clouds)
    for (let i = 0; i < P.length; i++) {
      const k = i % 3;
      if (P[i]! < lo[k]!) lo[k] = P[i]!;
      if (P[i]! > hi[k]!) hi[k] = P[i]!;
    }
  const step = [0, 1, 2].map((k) => (hi[k]! - lo[k]!) / CELLS || 1);
  const cell = new Map<number, V3>();
  for (const { P } of clouds)
    for (let i = 0; i < P.length; i += 3)
      for (let k = 0; k < 3; k++) {
        const [a, b] = [(k + 1) % 3, (k + 2) % 3].map((q) => Math.min(CELLS - 1, Math.floor((P[i + q]! - lo[q]!) / step[q]!))) as [number, number];
        for (const up of [0, 1]) {
          const key = ((k * CELLS + a) * CELLS + b) * 2 + up;
          const had = cell.get(key);
          if (!had || (up ? P[i + k]! > had[k]! : P[i + k]! < had[k]!)) cell.set(key, [P[i]!, P[i + 1]!, P[i + 2]!]);
        }
      }
  return [...cell.values()];
}
/** 방향 n에서 본 가장 작은 네모: 옆의 방향과, 두 변 · 높이를 곱한 것 */
function boxAlong(pts: readonly V3[], n: V3): { side: V3; volume: number } {
  const [u, v] = square(n);
  let [a, b] = [Infinity, -Infinity];
  const flat = pts.map((p): P2 => {
    const h = dot(p, n);
    if (h < a) a = h;
    if (h > b) b = h;
    return [dot(p, u), dot(p, v)];
  });
  const [at, area] = turnsOf(hullOf(flat)).reduce((m, x) => (x[1] < m[1] * (1 - 1e-9) ? x : m), [0, Infinity] as [number, number]);
  const [c, s] = [Math.cos(at), Math.sin(at)];
  return { side: [0, 1, 2].map((k) => u[k]! * c + v[k]! * s) as V3, volume: area * (b - a) };
}

/** 방향 e로 가장 먼 자리: 꼭짓점, 그리고 둥근 면이 두 꼭짓점 사이에서 더 나온 데 */
function reach(clouds: readonly Cloud[], e: V3): number {
  let top = -Infinity;
  for (const { P } of clouds)
    for (let i = 0; i < P.length; i += 3) {
      const h = P[i]! * e[0] + P[i + 1]! * e[1] + P[i + 2]! * e[2];
      if (h > top) top = h;
    }
  const from = top;
  for (const { P, N, I } of clouds) {
    if (!N) continue;
    const n = I ? I.length : P.length / 3;
    for (let t = 0; t + 2 < n; t += 3)
      for (let k = 0; k < 3; k++) {
        const [i, j] = [(I ? I[t + k]! : t + k) * 3, (I ? I[t + ((k + 1) % 3)]! : t + ((k + 1) % 3)) * 3];
        const c: V3 = [P[j]! - P[i]!, P[j + 1]! - P[i + 1]!, P[j + 2]! - P[i + 2]!];
        const l = Math.hypot(c[0], c[1], c[2]);
        const [hi, hj] = [P[i]! * e[0] + P[i + 1]! * e[1] + P[i + 2]! * e[2], P[j]! * e[0] + P[j + 1]! * e[1] + P[j + 2]! * e[2]];
        // 현의 반을 더해도 모자라면 볼 것이 없다
        if (Math.max(hi, hj) + l / 2 <= top) continue;
        const [p, q]: [V3, V3] = [[N[i]!, N[i + 1]!, N[i + 2]!], [N[j]!, N[j + 1]!, N[j + 2]!]];
        const turn = Math.acos(Math.max(-1, Math.min(1, dot(p, q))));
        if (!(turn > 1e-4) || turn > 1.6 || dot(c, p) > 0 || dot(c, q) < 0) continue;
        // 첫 점에서 둘째로 가는 접선. 오르다가 둘째에서 내려야 사이에 꼭대기가 있다
        const tan = (m: V3): V3 => unit([0, 1, 2].map((w) => c[w]! - dot(c, m) * m[w]!) as V3);
        const [s, r] = [tan(p), tan(q)];
        if (dot(s, e) <= 0 || dot(r, e) >= 0) continue;
        const R = l / (2 * Math.sin(turn / 2));
        const peak = hi - R * dot(p, e) + R * Math.hypot(dot(p, e), dot(s, e));
        // 원호가 아닌 곡면에서 멀리 내다보지 않는다: 두 점에서 화살 높이의 두 배까지
        top = Math.max(top, Math.min(peak, Math.max(hi, hj) + 2 * R * (1 - Math.cos(turn / 2))));
      }
  }
  return Math.max(top, from);
}

/** 놓인 형상들을 한 덩이로 두른 네모. up을 주면 셋째 방향이 그대로 위다. 점이 없으면 null */
export function hug(shapes: readonly HugShape[], seats: readonly HugSeat[], mm: number, up: V3 | null): Hug | null {
  const clouds = seats.map((s) => placed(shapes[s.shape]!, s, mm));
  const pts = shell(clouds);
  if (!pts.length) return null;
  let best: { n: V3; side: V3; volume: number } | null = null;
  const see = (n: V3): boolean => {
    const got = boxAlong(pts, n);
    if (best && !(got.volume < best.volume * (1 - 1e-9))) return false;
    best = { n, ...got };
    return true;
  };
  if (up) see(unit(up));
  else {
    // 좌표축이 먼저: 같은 크기면 파일의 자세를 따른다
    for (const n of [[0, 0, 1], [0, 1, 0], [1, 0, 0], ...waysOf(clouds)] as V3[]) see(n);
    for (let i = 0; i < 6; i++) {
      const { n, side } = best!;
      const [a, b] = [see(side), see(cross(n, side))];
      if (!a && !b) break;
    }
  }
  const { n, side } = best!;
  const x = unit([0, 1, 2].map((k) => side[k]! - dot(side, n) * n[k]!) as V3);
  const axes: [V3, V3, V3] = [x, cross(n, x), n];
  const lo = axes.map((a) => 0 - reach(clouds, a.map((v) => 0 - v) as V3)) as V3;
  return { axes, lo, size: axes.map((a, k) => neat(reach(clouds, a) - lo[k]!)) as V3 };
}
/** 화면용으로 줄인 법선과 float32 좌표가 흔드는 만큼(0.01 mm와 크기의 십만분의 다섯) 안에 0.05 mm 눈금이 있으면 그것으로, 아니면 0.01 mm까지 올린다: 36 mm 축이 35.999로 나온다 */
function neat(v: number): number {
  const near = Math.round(v * 20) / 20;
  return Math.abs(near - v) <= 0.01 + 5e-5 * v ? near : Math.ceil(v * 100 - 1e-6) / 100;
}
/** 파일의 자리(mm)에서 네모의 귀에서 잰 점으로 */
export const inHug = (h: Hug, p: ArrayLike<number>): V3 => h.axes.map((a, k) => dot(p, a) - h.lo[k]!) as V3;
