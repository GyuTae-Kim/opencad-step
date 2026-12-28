/**
 * 고이는 데의 셈(613차에 drain.ts에서 나눔 — 순수, DOM 없음): 부품들을 낮은 데서 높은 데로 훑으며, 한 높이에서 자른 그림을 고쳐 간다. 뜻과 쓰임은 drain.ts의 머리말에 있다
 *
 * - 자른 그림의 꼴은 꼭짓점의 높이, 모서리가 다른 면을 뚫는 높이, 세 면이 한 점에서 만나는 높이에서만 바뀐다. 거기 닿은 삼각형이 든 덩이(선끼리 만나 이어진 고리들)만 다시 자르고 나머지는 그대로 둔다
 *   앞 셈(612차)은 그 높이마다 살아 있는 삼각형을 모두 다시 잘라 부품 수의 제곱으로 늘었다
 * - 거의 모든 높이에서는 귀 하나가 이웃한 삼각형으로 넘어가기만 한다: 그때는 다시 자르지 않고 그 귀만 고친다(slide)
 * - 꼴이 그대로인 동안 테두리의 귀는 높이에 따라 곧게 움직인다: 넓이는 높이의 이차식이라 세 높이에서만 재면 된다
 * - 빈 데의 조각은 그것을 두른 테두리가 그대로인 동안 한 조각이다. 그 안의 섬(다른 살)은 드나든 높이를 적어 두고 넓이에서 뺀다
 *
 * 일의 양: 꼴이 바뀌는 높이의 수 × 거기 닿은 덩이의 크기(귀만 고칠 때는 자리를 두 번 셈하는 것뿐). 줄을 쏘아 자리를 찾을 때는 그 줄에 걸친 덩이까지
 */
import type { Block } from './drain';
import { cross, dot, sub, type V3 } from './fits';

/** i번째의 것은 of[from[i]]부터 of[from[i + 1]] 앞까지 */
interface Lists {
  from: Int32Array;
  of: Int32Array;
}
/** 삼각형들의 이음: 변마다의 모서리 번호와 그 너머의 삼각형(없으면 −1), 모서리의 두 끝, 꼭짓점과 모서리마다 거기 닿은 삼각형들 */
export interface Knit {
  E: Int32Array;
  mate: Int32Array;
  ends: Int32Array;
  star: Lists;
  side: Lists;
}
const listed = (n: number, key: ArrayLike<number>): Lists => {
  const from = new Int32Array(n + 1);
  for (let i = 0; i < key.length; i++) from[key[i]! + 1]!++;
  for (let i = 0; i < n; i++) from[i + 1]! += from[i]!;
  const at = from.slice();
  const of = new Int32Array(key.length);
  for (let i = 0; i < key.length; i++) of[at[key[i]!]!++] = Math.floor(i / 3);
  return { from, of };
};
export function knit(T: ArrayLike<number>, nv: number): Knit {
  const E = new Int32Array(T.length);
  const mate = new Int32Array(T.length).fill(-1);
  const ends: number[] = [];
  const names = new Map<number, number>();
  /** 짝을 기다리는 변들: 모서리 × 2 + 도는 쪽 */
  const wait = new Map<number, number[]>();
  for (let i = 0; i < T.length; i++) {
    const [p, q] = [T[i]!, T[i % 3 === 2 ? i - 2 : i + 1]!];
    const key = Math.min(p, q) * nv + Math.max(p, q);
    let e = names.get(key);
    if (e === undefined) {
      names.set(key, (e = ends.length / 2));
      ends.push(Math.min(p, q), Math.max(p, q));
    }
    E[i] = e;
    const way = p < q ? 1 : 0;
    const j = wait.get(e * 2 + 1 - way)?.pop();
    if (j === undefined) {
      const l = wait.get(e * 2 + way);
      if (l) l.push(i);
      else wait.set(e * 2 + way, [i]);
    } else [mate[i], mate[j]] = [Math.floor(j / 3), Math.floor(i / 3)];
  }
  return { E, mate, ends: Int32Array.from(ends), star: listed(nv, T), side: listed(ends.length / 2, E) };
}

/** 부풀리는 만큼을 부품마다 조금씩 달리한다: 한 평면에 놓인 두 면이 겹치지 않게. 1배보다 덜 부풀리면 넣은 값보다 좁은 틈이 새는 것으로 나온다(앞 판은 0.9 ~ 1.1배) */
const apart = (i: number): number => 1 + 0.1 * ((i * 0.6180339887 + 0.31) % 1);

/** 부풀린 부품들과, 모서리가 (끝을 나눠 쓰지 않는) 삼각형을 뚫는 자리들: 겹치거나 맞닿은 부품 사이에서 자른 그림의 꼴이 바뀌는 데. 어느 쪽을 위로 두어도 같다 */
export interface Swollen {
  b: Block;
  G: Float64Array;
  /** 뚫는 모서리 · 뚫린 삼각형 · 자리 */
  edge: number[];
  tri: number[];
  at: number[];
  /** 세 면이 한 점에서 만나는 자리: 삼각형 셋씩과 자리 */
  three: number[];
  at3: number[];
  /** 한 번 너무 많았다: 다음 자세부터는 바로 성글게 */
  many?: true;
}
export function swell(b: Block, grow: number): Swollen {
  const { P, D, body, T, ends } = b;
  const G = new Float64Array(P.length);
  for (let i = 0; i < P.length; i++) G[i] = P[i]! + grow * apart(body[Math.floor(i / 3)]!) * D[i]!;
  const nt = T.length / 3;
  const [edge, tri, at]: [number[], number[], number[]] = [[], [], []];
  // 삼각형을 칸에 담는다: 칸의 수가 삼각형의 수쯤 되게
  const box = new Float64Array(nt * 6);
  const [lo, hi] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  for (let t = 0; t < nt; t++)
    for (let k = 0; k < 3; k++) {
      const [x, y, z] = [G[T[t * 3]! * 3 + k]!, G[T[t * 3 + 1]! * 3 + k]!, G[T[t * 3 + 2]! * 3 + k]!];
      const [p, q] = [Math.min(x, y, z), Math.max(x, y, z)];
      [box[t * 6 + k], box[t * 6 + 3 + k]] = [p, q];
      [lo[k], hi[k]] = [Math.min(lo[k]!, p), Math.max(hi[k]!, q)];
    }
  const wide = lo.map((v, k) => Math.max(hi[k]! - v, 1e-6));
  const size = Math.cbrt((wide[0]! * wide[1]! * wide[2]!) / Math.max(1, nt));
  const N = wide.map((w) => Math.max(1, Math.min(64, Math.ceil(w / size))));
  const cell = (v: number, k: number): number => Math.max(0, Math.min(N[k]! - 1, Math.floor(((v - lo[k]!) / wide[k]!) * N[k]!)));
  const cells: (number[] | undefined)[] = new Array(N[0]! * N[1]! * N[2]!);
  for (let t = 0; t < nt; t++) {
    const o = t * 6;
    const [i1, j1, k1] = [cell(box[o + 3]!, 0), cell(box[o + 4]!, 1), cell(box[o + 5]!, 2)];
    for (let i = cell(box[o]!, 0); i <= i1; i++) for (let j = cell(box[o + 1]!, 1); j <= j1; j++) for (let k = cell(box[o + 2]!, 2); k <= k1; k++) (cells[(i * N[1]! + j) * N[2]! + k] ??= []).push(t);
  }
  const seen = new Int32Array(nt).fill(-1);
  const near = 1e-9;
  for (let e = 0; e < ends.length; e += 2) {
    const [i, j] = [ends[e]!, ends[e + 1]!];
    const [px, py, pz] = [G[i * 3]!, G[i * 3 + 1]!, G[i * 3 + 2]!];
    const [qx, qy, qz] = [G[j * 3]!, G[j * 3 + 1]!, G[j * 3 + 2]!];
    const [dx, dy, dz] = [qx - px, qy - py, qz - pz];
    const [x0, x1, y0, y1, z0, z1] = [Math.min(px, qx), Math.max(px, qx), Math.min(py, qy), Math.max(py, qy), Math.min(pz, qz), Math.max(pz, qz)];
    const [i1, j1, k1] = [cell(x1, 0), cell(y1, 1), cell(z1, 2)];
    for (let ci = cell(x0, 0); ci <= i1; ci++) for (let cj = cell(y0, 1); cj <= j1; cj++) for (let ck = cell(z0, 2); ck <= k1; ck++) {
      const list = cells[(ci * N[1]! + cj) * N[2]! + ck];
      if (!list) continue;
      for (let m = 0; m < list.length; m++) {
        const t = list[m]!;
        if (seen[t] === e) continue;
        seen[t] = e;
        const o = t * 6;
        if (box[o]! > x1 || box[o + 3]! < x0 || box[o + 1]! > y1 || box[o + 4]! < y0 || box[o + 2]! > z1 || box[o + 5]! < z0) continue;
        const [a, u, v] = [T[t * 3]!, T[t * 3 + 1]!, T[t * 3 + 2]!];
        if (a === i || u === i || v === i || a === j || u === j || v === j) continue;
        const [ax, ay, az] = [G[a * 3]!, G[a * 3 + 1]!, G[a * 3 + 2]!];
        const [fx, fy, fz] = [G[u * 3]! - ax, G[u * 3 + 1]! - ay, G[u * 3 + 2]! - az];
        const [gx, gy, gz] = [G[v * 3]! - ax, G[v * 3 + 1]! - ay, G[v * 3 + 2]! - az];
        const [hx, hy, hz] = [dy * gz - dz * gy, dz * gx - dx * gz, dx * gy - dy * gx];
        const det = fx * hx + fy * hy + fz * hz;
        if (Math.abs(det) < 1e-14) continue;
        const [wx, wy, wz] = [px - ax, py - ay, pz - az];
        const r = (wx * hx + wy * hy + wz * hz) / det;
        if (r < -near || r > 1 + near) continue;
        const [cx, cy, cz] = [wy * fz - wz * fy, wz * fx - wx * fz, wx * fy - wy * fx];
        const s = (dx * cx + dy * cy + dz * cz) / det;
        const w = (gx * cx + gy * cy + gz * cz) / det;
        if (s < -near || r + s > 1 + near || w < -near || w > 1 + near) continue;
        edge.push(e / 2);
        tri.push(t);
        at.push(px + dx * w, py + dy * w, pz + dz * w);
      }
    }
  }
  return { b, G, edge, tri, at, ...corners3(b, edge, tri, at) };
}
/** 서로 가로지르는 세 삼각형이 한 점에서 만나는 자리: 두 면이 만나는 줄은 뚫은 자리 둘을 이은 것이다 */
function corners3({ side, T }: Block, edge: readonly number[], tri: readonly number[], at: readonly number[]): Pick<Swollen, 'three' | 'at3'> {
  const nt = T.length / 3;
  /** 두 삼각형(작은 번호 × 삼각형의 수 + 큰 번호) → 뚫은 자리들 */
  const pairs = new Map<number, number[]>();
  tri.forEach((o, i) => {
    for (let q = side.from[edge[i]!]!; q < side.from[edge[i]! + 1]!; q++) {
      const a = side.of[q]!;
      const key = Math.min(a, o) * nt + Math.max(a, o);
      const l = pairs.get(key);
      if (l) l.push(i);
      else pairs.set(key, [i]);
    }
  });
  /** 삼각형마다, 저보다 큰 번호의 면과 만나는 줄 */
  const lines = new Map<number, { o: number; p: V3; d: V3; x0: number; x1: number }[]>();
  for (const [key, [i, j]] of pairs) {
    if (j === undefined) continue;
    const [t, o] = [Math.floor(key / nt), key % nt];
    const [p, q] = [i!, j].map((k) => [at[k * 3]!, at[k * 3 + 1]!, at[k * 3 + 2]!] as V3) as [V3, V3];
    (lines.get(t) ?? lines.set(t, []).get(t)!).push({ o, p, d: sub(q, p), x0: Math.min(p[0], q[0]), x1: Math.max(p[0], q[0]) });
  }
  const [three, at3]: [number[], number[]] = [[], []];
  for (const [t, l] of lines) {
    if (l.length < 2) continue;
    l.sort((p, q) => p.x0 - q.x0);
    l.forEach((u, i) => {
      for (let j = i + 1; j < l.length && l[j]!.x0 <= u.x1; j++) {
        const v = l[j]!;
        if (!pairs.has(Math.min(u.o, v.o) * nt + Math.max(u.o, v.o))) continue;
        // 한 평면에 놓인 두 줄이 만나는 데
        const n = cross(u.d, v.d);
        const size = dot(n, n);
        if (!(size > 1e-24)) continue;
        const w = sub(v.p, u.p);
        const [a, b] = [dot(cross(w, v.d), n) / size, dot(cross(w, u.d), n) / size];
        if (a < -1e-9 || a > 1 + 1e-9 || b < -1e-9 || b > 1 + 1e-9) continue;
        three.push(t, u.o, v.o);
        at3.push(u.p[0] + u.d[0] * a, u.p[1] + u.d[1] * a, u.p[2] + u.d[2] * a);
      }
    });
  }
  return { three, at3 };
}

/** 서로 겹친 부품의 짝: 겉을 deep만큼 줄여도 한쪽의 모서리가 다른 쪽을 뚫거나, 통째로 다른 살에 들었다. 맞닿은 것은 떨어진다 */
export function overlaps(b: Block, deep: number): [number, number][] {
  const s = swell(b, 0 - deep);
  const { body, T, side } = b;
  const over = new Set<number>();
  const put = (p: number, q: number): void => void (p !== q && over.add(Math.min(p, q) * 65536 + Math.max(p, q)));
  s.tri.forEach((t, i) => put(body[T[t * 3]!]!, body[T[side.of[side.from[s.edge[i]!]!]! * 3]!]!));
  // 뚫은 데가 없으면 떨어졌거나 통째로 들었다: 한 꼭짓점에서 곧게 쏘아 센다
  const boxes = new Map<number, number[]>();
  const spot = new Map<number, number>();
  const tris = new Map<number, number[]>();
  for (let i = 0; i < T.length; i++) {
    const v = T[i]!;
    const p = body[v]!;
    const o = boxes.get(p) ?? [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let k = 0; k < 3; k++) [o[k], o[k + 3]] = [Math.min(o[k]!, s.G[v * 3 + k]!), Math.max(o[k + 3]!, s.G[v * 3 + k]!)];
    boxes.set(p, o);
    spot.set(p, v);
    if (i % 3 === 0) (tris.get(p) ?? tris.set(p, []).get(p)!).push(i);
  }
  for (const [p, small] of boxes)
    for (const [q, big] of boxes) {
      if (p === q || over.has(Math.min(p, q) * 65536 + Math.max(p, q)) || [0, 1, 2].some((k) => small[k]! < big[k]! || small[k + 3]! > big[k + 3]!)) continue;
      const [x, y, z] = [0, 1, 2].map((k) => s.G[spot.get(p)! * 3 + k]!) as V3;
      let turns = 0;
      for (const t of tris.get(q)!) {
        const [a, c, d] = [0, 1, 2].map((k) => T[t + k]! * 3) as V3;
        // xy에서 그 점을 두른 삼각형마다, 위에 있으면 도는 쪽을 센다
        const area = (m: number, n: number): number => (s.G[m]! - x) * (s.G[n + 1]! - y) - (s.G[n]! - x) * (s.G[m + 1]! - y);
        const [u, v, w] = [area(c, d), area(d, a), area(a, c)];
        if (!((u >= 0 && v >= 0 && w >= 0) || (u <= 0 && v <= 0 && w <= 0)) || u + v + w === 0) continue;
        if ((u * s.G[a + 2]! + v * s.G[c + 2]! + w * s.G[d + 2]!) / (u + v + w) > z) turns += u + v + w > 0 ? 1 : -1;
      }
      if (turns > 0) put(p, q);
    }
  return [...over].map((v) => [Math.floor(v / 65536), v % 65536]);
}

// ───────────────────────── 자른 그림의 덩이 ─────────────────────────

/** 이어지는 테두리 하나 */
interface Walk {
  /** 꼴이 그대로인 동안마다 다섯씩: 잰 두 높이와, 아래 끝 · 가운데 · 위 끝에서의 넓이(살을 두르면 +, 빈 데를 두르면 −) */
  spans: number[];
  /** 닿은 부품들 */
  parts: number[];
  /** 그릴 때만: 두 높이에서의 귀들(xy) */
  lo: number[] | null;
  hi: number[] | null;
}
/** 한 높이에서의 자리: 자른 선마다의 시작(R)과 테두리 토막마다의 시작 */
interface Place {
  z: number;
  RX: Float64Array;
  RY: Float64Array;
  X: Float64Array;
  Y: Float64Array;
}
/** 자른 선끼리 만나 이어진 고리들. 살은 선의 왼쪽이다 */
class Bunch {
  walks: Walk[] = [];
  /** 테두리마다의 빈 데 조각과, 섬이면 거기 적은 것 */
  node: Int32Array;
  isle: (Isle | null)[] = [];
  /** 자른 그림이 벗어나지 않는 상자 */
  x0 = Infinity;
  x1 = -Infinity;
  y0 = Infinity;
  y1 = -Infinity;
  /** 섬이 다른 조각으로 옮겨지기 앞의 node와, 그 높이의 번호 */
  past: Int32Array | null = null;
  pastAt = -1;
  /** 자른 선과 테두리 토막의 수(배열은 그보다 길 수 있다) */
  n = 0;
  m = 0;
  /** 자른 선마다: 삼각형, 시작하는 모서리, 앞뒤의 선 */
  tri: Int32Array;
  from: Int32Array;
  next: Int32Array;
  prev: Int32Array;
  /** 테두리 토막마다: 놓인 선, 시작하는 귀(그 선의 시작이면 −1, 아니면 거기서 만나는 선), 이웃한 토막, 테두리의 번호 */
  seg: Int32Array;
  other: Int32Array;
  after: Int32Array;
  before: Int32Array;
  walk: Int32Array;
  /** 이 꼴이 시작한 높이와, 거기서의 귀들 */
  private born = 0;
  private BX: Float64Array;
  private BY: Float64Array;
  private readonly kept: Place[] = [];
  private turn = 0;
  constructor(private readonly s: Pick<Block, 'T' | 'ends'> & { Q: Float64Array; slot: Int32Array }, size: number, pieces: number, count: number) {
    const [a, b] = [size + 8, pieces + 8];
    [this.tri, this.from, this.next, this.prev] = [new Int32Array(a), new Int32Array(a), new Int32Array(a), new Int32Array(a)];
    [this.seg, this.other, this.after, this.before, this.walk] = [new Int32Array(b), new Int32Array(b), new Int32Array(b), new Int32Array(b), new Int32Array(b)];
    [this.BX, this.BY] = [new Float64Array(b), new Float64Array(b)];
    this.node = new Int32Array(count).fill(-1);
  }
  /** 선 하나를 더한다. 이웃은 부르는 쪽이 잇는다 */
  add(t: number, edge: number): number {
    if (this.n === this.tri.length) [this.tri, this.from, this.next, this.prev] = [grown(this.tri), grown(this.from), grown(this.next), grown(this.prev)];
    const i = this.n++;
    this.tri[i] = t;
    this.from[i] = edge;
    const { T, Q, slot } = this.s;
    slot[t] = i;
    for (let k = 0; k < 3; k++) {
      const v = T[t * 3 + k]! * 3;
      if (Q[v]! < this.x0) this.x0 = Q[v]!;
      if (Q[v]! > this.x1) this.x1 = Q[v]!;
      if (Q[v + 1]! < this.y0) this.y0 = Q[v + 1]!;
      if (Q[v + 1]! > this.y1) this.y1 = Q[v + 1]!;
    }
    return i;
  }
  link(i: number, j: number): void {
    this.next[i] = j;
    this.prev[j] = i;
  }
  /** 이미 이웃에서 떼어 낸 선 i를 지운다: 맨 끝의 것을 그 자리로 옮긴다 */
  drop(i: number): void {
    const l = --this.n;
    if (i === l) return;
    [this.tri[i], this.from[i]] = [this.tri[l]!, this.from[l]!];
    this.s.slot[this.tri[i]!] = i;
    this.link(this.prev[l] === l ? i : this.prev[l]!, i);
    this.link(i, this.next[l] === l ? i : this.next[l]!);
    for (let j = 0; j < this.m; j++) {
      if (this.seg[j] === l) this.seg[j] = i;
      if (this.other[j] === l) this.other[j] = i;
    }
  }
  /** 토막 j 앞에 선 i의 토막을 끼운다 */
  insert(i: number, other: number, j: number): void {
    if (this.m === this.seg.length) [this.seg, this.other, this.after, this.before, this.walk] = [grown(this.seg), grown(this.other), grown(this.after), grown(this.before), grown(this.walk)];
    const k = this.m++;
    const p = this.before[j]!;
    [this.seg[k], this.other[k], this.walk[k]] = [i, other, this.walk[j]!];
    [this.after[p], this.before[k], this.after[k], this.before[j]] = [k, p, j, k];
  }
  /** 토막 j를 지운다 */
  remove(j: number): void {
    this.after[this.before[j]!] = this.after[j]!;
    this.before[this.after[j]!] = this.before[j]!;
    const l = --this.m;
    if (j === l) return;
    for (const a of [this.seg, this.other, this.after, this.before, this.walk]) a[j] = a[l]!;
    this.after[this.before[j]!] = j;
    this.before[this.after[j]!] = j;
  }
  /** 토막 i가 끝나는 귀의 이름: 이웃한 두 삼각형 */
  end(i: number): number {
    return this.tri[this.seg[i]!]! * 4194304 + this.tri[this.seg[this.after[i]!]!]!;
  }
  /** 꼴을 고쳤다: 기억한 자리는 이제 틀리다 */
  stale(): void {
    for (const p of this.kept) p.z = NaN;
  }
  /** 높이 z에서의 자리(한 높이를 여러 번 물으므로 셋까지 기억한다) */
  place(z: number): Place {
    for (const p of this.kept) if (p.z === z) return p;
    const { n, m, from, next, seg, other, s: { Q, ends } } = this;
    const slot = this.turn++ % 3;
    let p = this.kept[slot];
    if (!p || p.RX.length < n || p.X.length < m) p = this.kept[slot] = { z, RX: new Float64Array(this.tri.length), RY: new Float64Array(this.tri.length), X: new Float64Array(this.seg.length), Y: new Float64Array(this.seg.length) };
    p.z = z;
    const { RX, RY, X, Y } = p;
    for (let i = 0; i < n; i++) {
      const e = from[i]! * 2;
      const u = ends[e]! * 3, v = ends[e + 1]! * 3;
      const w = (z - Q[u + 2]!) / (Q[v + 2]! - Q[u + 2]!);
      RX[i] = Q[u]! + (Q[v]! - Q[u]!) * w;
      RY[i] = Q[u + 1]! + (Q[v + 1]! - Q[u + 1]!) * w;
    }
    for (let j = 0; j < m; j++) {
      const i = seg[j]!, o = other[j]!;
      const x = RX[i]!, y = RY[i]!;
      if (o < 0) {
        X[j] = x;
        Y[j] = y;
        continue;
      }
      const dx = RX[next[i]!]! - x, dy = RY[next[i]!]! - y, ex = RX[next[o]!]! - RX[o]!, ey = RY[next[o]!]! - RY[o]!;
      const den = dx * ey - dy * ex;
      const t = den === 0 ? 0 : ((RX[o]! - x) * ey - (RY[o]! - y) * ex) / den;
      X[j] = x + dx * t;
      Y[j] = y + dy * t;
    }
    return p;
  }
  /** 높이 z에서 테두리마다의 넓이. 제 귀 하나에서 재어 끝자리를 잃지 않는다 */
  areas(z: number): Float64Array {
    const { X, Y } = this.place(z);
    const count = this.node.length;
    const [out, top] = [new Float64Array(count), new Int32Array(count).fill(-1)];
    for (let j = 0; j < this.m; j++) {
      const w = this.walk[j]!, k = this.after[j]!;
      if (top[w]! < 0) top[w] = j;
      const x = X[top[w]!]!, y = Y[top[w]!]!;
      out[w]! += ((X[j]! - x) * (Y[k]! - y) - (Y[j]! - y) * (X[k]! - x)) / 2;
    }
    return out;
  }
  /** 이 꼴이 높이 z에서 시작한다 */
  open(z: number): void {
    const { X, Y } = this.place(z);
    this.born = z;
    if (this.BX.length < this.m) [this.BX, this.BY] = [new Float64Array(this.seg.length), new Float64Array(this.seg.length)];
    for (let j = 0; j < this.m; j++) {
      this.BX[j] = X[j]!;
      this.BY[j] = Y[j]!;
    }
  }
  /** 이 꼴이 높이 z에서 끝난다: 테두리마다 두 끝과 가운데의 넓이를 적는다. 귀는 높이에 따라 곧게 움직이므로 가운데의 자리는 두 끝의 가운데다 */
  close(z: number): void {
    const { X, Y } = this.place(z);
    const { BX, BY, m, walk, after, walks } = this;
    const count = walks.length;
    const [sum, top] = [new Float64Array(count * 3), new Int32Array(count).fill(-1)];
    for (let j = 0; j < m; j++) {
      const w = walk[j]!, k = after[j]!;
      if (top[w]! < 0) top[w] = j;
      const o = top[w]!;
      const x = BX[j]! - BX[o]!, y = BY[j]! - BY[o]!, u = BX[k]! - BX[o]!, v = BY[k]! - BY[o]!;
      const p = X[j]! - X[o]!, q = Y[j]! - Y[o]!, r = X[k]! - X[o]!, s = Y[k]! - Y[o]!;
      sum[w * 3]! += (x * v - y * u) / 2;
      sum[w * 3 + 1]! += ((x + p) * (v + s) - (y + q) * (u + r)) / 8;
      sum[w * 3 + 2]! += (p * s - q * r) / 2;
    }
    for (let w = 0; w < count; w++) walks[w]!.spans.push(this.born, z, sum[w * 3]!, sum[w * 3 + 1]!, sum[w * 3 + 2]!);
  }
  /** 높이 z에서 테두리마다의 귀들 */
  corners(z: number): number[][] {
    const { X, Y } = this.place(z);
    const out = Array.from(this.node, (): number[] => []);
    for (let j = 0; j < this.m; j++) {
      const l = out[this.walk[j]!]!;
      if (!l.length) for (let k = j, i = 0; i === 0 || k !== j; k = this.after[k]!, i++) l.push(X[k]!, Y[k]!);
    }
    return out;
  }
}
const grown = (a: Int32Array): Int32Array => {
  const b = new Int32Array(a.length * 2);
  b.set(a);
  return b;
};

/** 빈 데의 조각에 든 섬: 그 테두리와, 거기 있던 높이 */
interface Isle {
  w: Walk;
  from: number;
  to: number;
}
interface Link {
  to: number;
  z: number;
  /** 아래의 조각이 둘 넘게 이어지거나 바깥으로 열리는 데의 자리 */
  lip: V3 | null;
}
/** 빈 데의 조각: 그것을 두른 테두리가 그대로인 동안. 0번은 바깥이다 */
interface Node {
  from: number;
  to: number;
  /** 가장 낮은 높이와 가장 높은 높이(한 무리로 본 높이들의 안쪽 끝) */
  base: number;
  roof: number;
  own: Walk | null;
  isles: Isle[];
  links: Link[];
  /** 아래로 이어지는 데가 없으면 그 바닥의 한 자리 */
  low: V3 | null;
  /** 바깥으로 가는 가장 낮은 길의 높이와, 그 길로 처음 나가는 데 */
  level: number;
  via: Link | null;
}

export interface FloodPool {
  volume: number;
  level: number;
  /** 돌린 좌표에서의 가장 낮은 자리와 넘치는 자리 */
  low3: V3;
  lip3: V3 | null;
  deep: number;
  parts: number[];
  /** 그릴 때만: 옆과 윗면(돌린 좌표의 xyz 아홉 수가 삼각형 하나) */
  skin: number[];
}
export interface Flood {
  pools: FloodPool[];
  /** 꼴이 바뀌는 높이의 무리 수, 한 높이로 본 폭(mm), 다시 자른 선의 수 */
  layers: number;
  by: number;
  work: number;
}

/** 다시 자른 선이 이보다 많아지면(Node에서 3초쯤) 가까운 높이들을 한 무리로 보고 다시 훑는다 */
const MOST = 3e6;
const ROUGH = 1500;
/** 그릴 때는 다시 자른 선이 이만큼(0.2초, 겉의 삼각형 30만 개쯤)까지만 높이마다 자르고, 넘으면 성글게 나눈다 */
const DRAW = 1.5e5;

class Heap {
  private readonly l: number[] = [];
  constructor(private readonly by: (p: number, q: number) => number) {}
  push(v: number): void {
    const { l, by } = this;
    let i = l.push(v) - 1;
    for (let p = (i - 1) >> 1; i > 0 && by(l[i]!, l[p]!) < 0; i = p, p = (i - 1) >> 1) [l[i], l[p]] = [l[p]!, l[i]!];
  }
  pop(): number | undefined {
    const { l, by } = this;
    const out = l[0];
    const last = l.pop();
    if (!l.length || last === undefined) return out;
    l[0] = last;
    for (let i = 0; ; ) {
      const c = [2 * i + 1, 2 * i + 2].filter((k) => k < l.length).sort((p, q) => by(l[p]!, l[q]!))[0];
      if (c === undefined || by(l[c]!, l[i]!) >= 0) return out;
      [l[i], l[c]] = [l[c]!, l[i]!];
      i = c;
    }
  }
}

/** 넓이를 높이 s에서 t까지 쌓는다. 꼴이 그대로인 동안에는 높이의 이차식이고, 두 꼴 사이의 얇은 데는 가까운 끝의 값이다 */
function pile({ spans }: Walk, s: number, t: number): number {
  let sum = 0;
  for (let i = 0; i < spans.length; i += 5) {
    const [a, z, p, q, r] = [spans[i]!, spans[i + 1]!, spans[i + 2]!, spans[i + 3]!, spans[i + 4]!];
    const lo = Math.max(s, i ? (spans[i - 4]! + a) / 2 : -Infinity);
    const hi = Math.min(t, i + 5 < spans.length ? (z + spans[i + 5]!) / 2 : Infinity);
    if (!(hi > lo)) continue;
    if (lo < a) sum += p * (Math.min(hi, a) - lo);
    if (hi > z) sum += r * (hi - Math.max(lo, z));
    const [u, v] = [Math.max(lo, a), Math.min(hi, z)];
    const h = (z - a) / 2;
    if (!(v > u) || !(h > 0)) continue;
    const m = (a + z) / 2;
    const up = (x: number): number => q * x + (((r - p) / h) * x * x) / 4 + (((p + r - 2 * q) / (h * h)) * x * x * x) / 6;
    sum += up(v - m) - up(u - m);
  }
  return sum;
}

/** 위쪽을 정해 한 번 붓는다. fine은 이보다 가까운 높이를 하나로 보는 값, how가 plain이면 귀만 고치지 않고 늘 다시 자른다(시험이 견준다) */
export function flood(g: Swollen, axes: readonly [V3, V3, V3], fine: number, how?: 'plain'): Flood {
  const plain = how === 'plain';
  const got = g.many ? null : pour(g, axes, fine, false, plain, MOST);
  if (got) return got;
  g.many = true;
  // 삼각형이 아주 많다: 높이를 성글게 나눈다
  let [lo, hi] = [Infinity, -Infinity];
  for (let i = 0; i < g.G.length; i += 3) {
    const z = dot([g.G[i]!, g.G[i + 1]!, g.G[i + 2]!], axes[2]);
    [lo, hi] = [Math.min(lo, z), Math.max(hi, z)];
  }
  return pour(g, axes, Math.max(fine, (hi - lo) / ROUGH), false, plain, Infinity)!;
}
/** 고인 것의 겉까지 내는 한 번(614차). 높이마다 자르면 겉이 벽을 고르게 따르고, 그 일이 많으면 rough 안의 높이들을 한 무리로 본다 */
export const dressed = (g: Swollen, axes: readonly [V3, V3, V3], fine: number, rough: number): Flood => (g.many ? null : pour(g, axes, fine, true, true, DRAW)) ?? pour(g, axes, rough, true, true, Infinity)!;

function pour(g: Swollen, axes: readonly [V3, V3, V3], fine: number, draw: boolean, plain: boolean, most: number): Flood | null {
  const { G, b: { T, E, mate, ends, body, star, side } } = g;
  const nt = T.length / 3;
  const Q = new Float64Array(G.length);
  for (let i = 0; i < G.length; i += 3) for (let k = 0; k < 3; k++) Q[i + k] = G[i]! * axes[k]![0] + G[i + 1]! * axes[k]![1] + G[i + 2]! * axes[k]![2];
  const [low, high] = [new Float64Array(nt), new Float64Array(nt)];
  for (let t = 0; t < nt; t++) {
    const [x, y, z] = [Q[T[t * 3]! * 3 + 2]!, Q[T[t * 3 + 1]! * 3 + 2]!, Q[T[t * 3 + 2]! * 3 + 2]!];
    [low[t], high[t]] = [Math.min(x, y, z), Math.max(x, y, z)];
  }
  // ── 꼴이 바뀌는 데를 낮은 것부터: 꼭짓점(번호) · 뚫은 자리 · 세 면이 만나는 자리(앞의 것들의 수 + 번호) ──
  const nv = Q.length / 3;
  const spots: number[] = [];
  for (let v = 0; v < nv; v++) if (star.from[v + 1]! > star.from[v]!) spots.push(v);
  const np = nv + g.edge.length;
  const ns = np + g.at3.length / 3;
  for (let i = nv; i < ns; i++) spots.push(i);
  const spot = (i: number): V3 => {
    if (i < nv) return [Q[i * 3]!, Q[i * 3 + 1]!, Q[i * 3 + 2]!];
    const [l, k] = i < np ? [g.at, (i - nv) * 3] : [g.at3, (i - np) * 3];
    return axes.map((x) => x[0] * l[k]! + x[1] * l[k + 1]! + x[2] * l[k + 2]!) as V3;
  };
  const height = Float64Array.from({ length: ns }, (_, i) => spot(i)[2]);
  const order = Int32Array.from(spots).sort((p, q) => height[p]! - height[q]!);
  /** 높이가 fine 안인 무리마다의 첫 번호와 두 끝의 높이 */
  const [group, walls]: [number[], [number, number][]] = [[], []];
  order.forEach((s, i) => {
    const z = height[s]!;
    const last = walls[walls.length - 1];
    if (last && z - last[0] <= fine) last[1] = z;
    else {
      group.push(i);
      walls.push([z, z]);
    }
  });

  const nodes: Node[] = [{ from: -Infinity, to: Infinity, base: -Infinity, roof: Infinity, own: null, isles: [], links: [], low: null, level: -Infinity, via: null }];
  /** 삼각형이 든 덩이 */
  const home: (Bunch | null)[] = new Array<Bunch | null>(nt).fill(null);
  /** 이 높이에서 꼴이 바뀌지 않는 덩이들 */
  const calm = new Set<Bunch>();
  const mark = new Int32Array(nt).fill(-1);
  const place = new Int32Array(nt);
  /** 삼각형이 제 덩이에서 몇 번째 선인지 */
  const slot = new Int32Array(nt);
  let work = 0;

  // ── 줄 쏘기 ──
  let hit: Bunch | null = null;
  let hitAt = -1;
  let far = Infinity;
  const look = (c: Bunch, z: number, x: number, y: number): void => {
    if (y < c.y0 || y > c.y1 || c.x1 <= x || c.x0 >= far) return;
    const { X, Y } = c.place(z);
    const { after, m } = c;
    for (let j = 0; j < m; j++) {
      const p = Y[j]!, q = Y[after[j]!]!;
      if (p > y === q > y) continue;
      const u = X[j]! + ((X[after[j]!]! - X[j]!) * (y - p)) / (q - p);
      if (u > x && u < far) {
        far = u;
        hit = c;
        hitAt = j;
      }
    }
  };
  /** (x, y)에서 오른쪽으로 쏜 줄이 처음 만나는 토막을 hit · hitAt에 */
  const shoot = (own: readonly Bunch[], z: number, x: number, y: number): void => {
    hit = null;
    far = Infinity;
    for (const c of own) look(c, z, x, y);
    for (const c of calm) look(c, z, x, y);
  };
  /** 이 높이의 번호와, 거기서 꼴이 바뀌어 끝나는 덩이들 */
  let now0 = 0;
  let older: readonly Bunch[] = [];
  /** 그 점이 든 빈 데의 조각(살이면 −1). own이 끝나는 덩이들이면 바뀌기 앞의 조각이다 */
  const locate = (own: readonly Bunch[], z: number, x: number, y: number): number => {
    shoot(own, z, x, y);
    const c = hit as Bunch | null;
    if (!c) return 0;
    const { Y } = c.place(z);
    // 살은 토막의 왼쪽: 올라가는 토막이면 그 왼쪽이 살이다
    if (Y[c.after[hitAt]!]! > Y[hitAt]!) return -1;
    return (own === older && c.pastAt === now0 ? c.past! : c.node)[c.walk[hitAt]!]!;
  };

  // ── 삼각형들을 높이 z에서 잘라 덩이로 ──
  const build = (tris: readonly number[], z: number): Bunch[] => {
    const n = tris.length;
    work += n;
    const [from, next] = [new Int32Array(n), new Int32Array(n)];
    const [X, Y] = [new Float64Array(n), new Float64Array(n)];
    for (let i = 0; i < n; i++) place[tris[i]!] = i;
    for (let i = 0; i < n; i++) {
      const t = tris[i]! * 3;
      const h0 = Q[T[t]! * 3 + 2]! > z, h1 = Q[T[t + 1]! * 3 + 2]! > z, h2 = Q[T[t + 2]! * 3 + 2]! > z;
      // 홀로 위나 아래에 있는 꼭짓점 k: 위면 k를 떠나는 변에서 들어오는 변으로, 아래면 거꾸로 간다(살이 왼쪽)
      const k = h1 === h2 ? 0 : h0 === h2 ? 1 : 2;
      const lone = k === 0 ? h0 : k === 1 ? h1 : h2;
      const [a, c] = lone ? [t + k, t + ((k + 2) % 3)] : [t + ((k + 2) % 3), t + k];
      from[i] = E[a]!;
      const m = mate[c]!;
      // 닫힌 겉이라 끝난 모서리에서 늘 다음 선이 시작한다
      next[i] = m >= 0 && tris[place[m]!] === m ? place[m]! : i;
      const e = E[a]! * 2;
      const [u, v] = [ends[e]! * 3, ends[e + 1]! * 3];
      const w = (z - Q[u + 2]!) / (Q[v + 2]! - Q[u + 2]!);
      X[i] = Q[u]! + (Q[v]! - Q[u]!) * w;
      Y[i] = Q[u + 1]! + (Q[v + 1]! - Q[u + 1]!) * w;
    }
    // y로 나눈 통: 선끼리 만나는 데와 줄 쏘기에
    let [lo, hi] = [Infinity, -Infinity];
    for (let i = 0; i < n; i++) {
      if (Y[i]! < lo) lo = Y[i]!;
      if (Y[i]! > hi) hi = Y[i]!;
    }
    const m = Math.max(1, Math.ceil(Math.sqrt(n) * 2));
    const step = (hi - lo) / m + 1e-12 || 1;
    const bins = Array.from({ length: m + 1 }, (): number[] => []);
    const [L, R, B] = [new Float64Array(n), new Float64Array(n), new Int32Array(n)];
    for (let i = 0; i < n; i++) {
      const [p, q] = [Y[i]!, Y[next[i]!]!];
      const [x, u] = [X[i]!, X[next[i]!]!];
      [L[i], R[i]] = x < u ? [x, u] : [u, x];
      B[i] = Math.floor((Math.min(p, q) - lo) / step);
      for (let k = B[i]!; k <= Math.floor((Math.max(p, q) - lo) / step); k++) bins[k]?.push(i);
    }
    // ── 선끼리 만나는 자리: 여러 통에 함께 든 짝은 가장 낮은 통에서 한 번만 본다 ──
    interface Meet {
      t: number;
      other: number;
      /** 상대의 선에서의 자리와, 거기서 상대의 살로 들어가는지 */
      s: number;
      into: boolean;
    }
    const meets: Meet[][] = [];
    /** 이어진 것끼리 묶기 */
    const kin = Int32Array.from({ length: n }, (_, i) => i);
    const head = (i: number): number => {
      while (kin[i] !== i) i = kin[i] = kin[kin[i]!]!;
      return i;
    };
    for (let i = 0; i < n; i++) kin[head(i)] = head(next[i]!);
    bins.forEach((bin, k) => {
      bin.sort((p, q) => L[p]! - L[q]!);
      for (let at = 0; at < bin.length; at++) {
        const i = bin[at]!;
        const x0 = X[i]!, y0 = Y[i]!, dx = X[next[i]!]! - x0, dy = Y[next[i]!]! - y0;
        for (let to = at + 1; to < bin.length; to++) {
          const j = bin[to]!;
          if (L[j]! > R[i]!) break;
          if (Math.max(B[i]!, B[j]!) !== k || next[i] === j || next[j] === i) continue;
          const ex = X[next[j]!]! - X[j]!, ey = Y[next[j]!]! - Y[j]!;
          const den = dx * ey - dy * ex;
          if (den === 0) continue;
          const wx = X[j]! - x0, wy = Y[j]! - y0;
          const t = (wx * ey - wy * ex) / den;
          if (!(t >= 0 && t < 1)) continue;
          const s = (wx * dy - wy * dx) / den;
          if (!(s >= 0 && s < 1)) continue;
          // i가 j의 오른쪽에서 왼쪽으로 가면 j의 살로 들어간다
          (meets[i] ??= []).push({ t, other: j, s, into: den < 0 });
          (meets[j] ??= []).push({ t: s, other: i, s: t, into: den > 0 });
          kin[head(i)] = head(j);
        }
      }
    });
    // ── 선마다 오른쪽에 다른 살이 몇 겹인지 ──
    /** 점을 덮은 살의 겹: 오른쪽으로 쏜 줄이 지나는 선의 부호. 꼴이 그대로인 덩이의 것도 센다 */
    const deep = (x: number, y: number): number => {
      let w = 0;
      for (const i of bins[Math.floor((y - lo) / step)] ?? []) {
        const p = Y[i]!, q = Y[next[i]!]!;
        if (p > y === q > y) continue;
        if (X[i]! + ((X[next[i]!]! - X[i]!) * (y - p)) / (q - p) > x) w += q > p ? 1 : -1;
      }
      for (const c of calm) {
        if (y < c.y0 || y > c.y1 || c.x1 <= x) continue;
        const { RX, RY } = c.place(z);
        for (let i = 0; i < c.n; i++) {
          const j = c.next[i]!;
          const p = RY[i]!, q = RY[j]!;
          if (p > y === q > y) continue;
          if (RX[i]! + ((RX[j]! - RX[i]!) * (y - p)) / (q - p) > x) w += q > p ? 1 : -1;
        }
      }
      return w;
    };
    const wrap = new Int32Array(n);
    const done = new Uint8Array(n);
    const long = (j: number): number => Math.hypot(X[next[j]!]! - X[j]!, Y[next[j]!]! - Y[j]!);
    for (let i = 0; i < n; i++) {
      if (done[i]) continue;
      // 이 고리에서 가장 긴 선의, 만나는 데가 없는 앞머리에서 잰다
      let [head0, size] = [i, long(i)];
      for (let j = next[i]!, k = 0; j !== i && k < n; j = next[j]!, k++) if (long(j) > size) [head0, size] = [j, long(j)];
      const first = (meets[head0] ?? []).reduce((v, q) => Math.min(v, q.t), 1);
      const [dx, dy] = [X[next[head0]!]! - X[head0]!, Y[next[head0]!]! - Y[head0]!];
      const l = size || 1;
      // 빈 쪽(오른쪽)으로 끝자리만큼 비킨 자리
      let w = deep(X[head0]! + (dx * first) / 2 + (dy / l) * 1e-6, Y[head0]! + (dy * first) / 2 - (dx / l) * 1e-6);
      for (let j = head0, k = 0; !done[j] && k <= n; j = next[j]!, k++) {
        done[j] = 1;
        wrap[j] = w;
        for (const q of meets[j] ?? []) w += q.into ? 1 : -1;
      }
    }
    // ── 합친 살의 테두리: 다른 살에 덮이지 않은 토막들 ──
    const [seg, cross0, walk]: [number[], number[], number[]] = [[], [], []];
    /** 본 토막: 만나는 데가 없는 선은 토막이 하나다 */
    const plain = new Uint8Array(n);
    const more = new Set<number>();
    const key = (i: number, k: number): number => i * 65536 + k;
    const used = (i: number, k: number): boolean => (k ? more.has(key(i, k)) : plain[i] === 1);
    for (const l of meets) l?.sort((p, q) => p.t - q.t);
    /** 선 i의 k번째 토막 앞의 겹 */
    const wrapAt = (i: number, k: number): number => {
      let w = wrap[i]!;
      const l = meets[i];
      for (let q = 0; q < k; q++) w += l![q]!.into ? 1 : -1;
      return w;
    };
    let count = 0;
    for (let i = 0; i < n; i++)
      for (let k0 = 0; k0 <= (meets[i]?.length ?? 0); k0++) {
        if (used(i, k0) || wrapAt(i, k0) !== 0) continue;
        for (let [j, k] = [i, k0]; !used(j, k); ) {
          if (k) more.add(key(j, k));
          else plain[j] = 1;
          const l = meets[j];
          seg.push(j);
          cross0.push(k ? l![k - 1]!.other : -1);
          walk.push(count);
          if (l && k < l.length) {
            // 상대의 살로 들어가는 자리: 상대의 선을 따라 이어진다
            const q = l[k]!;
            const other = meets[q.other]!;
            [j, k] = [q.other, other.findIndex((x) => x.other === j && x.s === q.t) + 1];
          } else [j, k] = [next[j]!, 0];
        }
        count++;
      }
    // ── 이어진 것끼리 덩이로 ──
    const members = new Map<number, number[]>();
    for (let i = 0; i < n; i++) {
      const h = head(i);
      const l = members.get(h);
      if (l) l.push(i);
      else members.set(h, [i]);
    }
    const pieces = new Map<number, number[]>();
    seg.forEach((i, j) => {
      const h = head(i);
      const l = pieces.get(h);
      if (l) l.push(j);
      else pieces.set(h, [j]);
    });
    const out: Bunch[] = [];
    for (const [h, own] of members) {
      const list = pieces.get(h) ?? [];
      const nos = new Map<number, number>();
      for (const j of list) if (!nos.has(walk[j]!)) nos.set(walk[j]!, nos.size);
      const c = new Bunch({ T, ends, Q, slot }, own.length, list.length, nos.size);
      for (const i of own) {
        c.add(tris[i]!, from[i]!);
        home[tris[i]!] = c;
      }
      for (const i of own) c.link(slot[tris[i]!]!, slot[tris[next[i]!]!]!);
      let first = 0;
      list.forEach((j, k) => {
        c.seg[k] = slot[tris[seg[j]!]!]!;
        c.other[k] = cross0[j]! < 0 ? -1 : slot[tris[cross0[j]!]!]!;
        c.walk[k] = nos.get(walk[j]!)!;
        const last = k + 1 === list.length || walk[list[k + 1]!] !== walk[j];
        c.after[k] = last ? first : k + 1;
        c.before[c.after[k]!] = k;
        if (last) first = k + 1;
      });
      c.m = list.length;
      out.push(c);
    }
    return out;
  };

  /** 위아래로 맞닿은 두 그림에서 겹치는 조각의 짝들(아래 × 2²⁶ + 위). 꼴이 바뀐 덩이의 토막만 본다 */
  const joined = (was: readonly Bunch[], z0: number, now: readonly Bunch[], z1: number): Set<number> => {
    const out = new Set<number>();
    let last = -1;
    const put = (f: number, h: number): void => {
      const v = f * 67108864 + h;
      if (f < 0 || h < 0 || f === h || v === last) return;
      out.add((last = v));
    };
    const probe = (own: readonly Bunch[], zs: number, others: readonly Bunch[], zo: number, flip: boolean): void => {
      const at = new Map<number, number>();
      others.forEach((o, q) => {
        for (let j = 0; j < o.m; j++) at.set(o.end(j), q * 4194304 + j);
      });
      for (const s of own) {
        const { X, Y } = s.place(zs);
        for (let i = 0; i < s.m; i++) {
          const mine = s.node[s.walk[i]!]!;
          const say = (h: number): void => (flip ? put(h, mine) : put(mine, h));
          // 두 귀가 저쪽에도 그대로 있는 토막은 이어지는 벽이다: 그 빈 쪽끼리 이어진다. 새로 생기거나 없어진 토막만 자리를 찍어 본다
          const j = at.get(s.end(i));
          if (j !== undefined) {
            const o = others[Math.floor(j / 4194304)]!;
            const k = j % 4194304;
            if (o.end(o.before[k]!) === s.end(s.before[i]!)) {
              say(o.node[o.walk[k]!]!);
              continue;
            }
          }
          const [x, y] = [X[i]!, Y[i]!];
          const [dx, dy] = [X[s.after[i]!]! - x, Y[s.after[i]!]! - y];
          const l = Math.hypot(dx, dy);
          if (!(l > 0)) continue;
          // 가로질러 만나는 두 테두리의 빈 쪽은 겹친다
          for (const o of others) {
            const { X: U, Y: V } = o.place(zo);
            for (let k = 0; k < o.m; k++) {
              const [u, v] = [U[k]!, V[k]!];
              const ex = U[o.after[k]!]! - u, ey = V[o.after[k]!]! - v;
              if (Math.max(u, u + ex) < Math.min(x, x + dx) || Math.min(u, u + ex) > Math.max(x, x + dx) || Math.max(v, v + ey) < Math.min(y, y + dy) || Math.min(v, v + ey) > Math.max(y, y + dy)) continue;
              const den = dx * ey - dy * ex;
              const m = Math.hypot(ex, ey);
              if (Math.abs(den) < 1e-3 * l * m) continue;
              const [t, w] = [((u - x) * ey - (v - y) * ex) / den, ((u - x) * dy - (v - y) * dx) / den];
              // 끝에서 만나는 것은 같은 벽의 꺾인 데일 수 있다
              if (t > 1e-3 / l && t < 1 - 1e-3 / l && w > 1e-3 / m && w < 1 - 1e-3 / m) say(o.node[o.walk[k]!]!);
            }
          }
          // 빈 쪽(오른쪽)으로 조금 비킨 세 자리
          const by = Math.min(2e-3, l / 4);
          for (const t of l > 0.02 ? [0.5, 0.01 / l, 1 - 0.01 / l] : [0.5]) {
            const [p, q] = [x + dx * t + (dy / l) * by, y + dy * t - (dx / l) * by];
            const h = locate(others, zo, p, q);
            if (h >= 0 && h !== mine && locate(own, zs, p, q) === mine) say(h);
          }
        }
      }
    };
    probe(was, z0, now, z1, false);
    probe(now, z1, was, z0, true);
    return out;
  };
  /** 아래 그림의 조각 f가 위 그림의 조각 h로 열리는 데: 아래에서는 벽인데 위에서는 h인 자리들의 가운데 것. 거꾸로 위가 좁으면 그쪽에서 */
  const lipAt = (was: readonly Bunch[], z0: number, f: number, now: readonly Bunch[], z1: number, h: number): V3 | null => {
    const found = (own: readonly Bunch[], zs: number, mine: number, others: readonly Bunch[], zo: number, want: number): V3[] => {
      const out: V3[] = [];
      if (!mine) return out;
      for (const s of own) {
        const { X, Y } = s.place(zs);
        for (let i = 0; i < s.m; i++) {
          if (s.node[s.walk[i]!] !== mine) continue;
          const [dx, dy] = [X[s.after[i]!]! - X[i]!, Y[s.after[i]!]! - Y[i]!];
          const l = Math.hypot(dx, dy);
          if (!(l > 1e-6)) continue;
          for (const t of [0.5, 0.02, 0.98]) {
            const [x, y] = [X[i]! + dx * t, Y[i]! + dy * t];
            // 왼쪽(살)으로 비킨 자리가 저쪽에서는 비었다
            if (locate(others, zo, x - (dy / l) * 0.01, y + (dx / l) * 0.01) === want) out.push([x, y, zs]);
          }
        }
      }
      return out;
    };
    const l = found(was, z0, f, now, z1, h);
    const m = l.length ? l : found(now, z1, h, was, z0, f);
    if (!m.length) return null;
    const c = [0, 1].map((k) => m.reduce((n, p) => n + p[k]!, 0) / m.length);
    return m.reduce((x, p) => (Math.hypot(p[0] - c[0]!, p[1] - c[1]!) < Math.hypot(x[0] - c[0]!, x[1] - c[1]!) ? p : x));
  };
  /** 기운 자세에서는 귀 하나에서 열린다: 그 높이의 꼭짓점이나 뚫은 자리 가운데 두 조각의 테두리에 함께 가장 가까운 것 */
  const opening = (was: readonly Bunch[], z0: number, f: number, now: readonly Bunch[], z1: number, h: number, k: number): V3 | null => {
    const away = (own: readonly Bunch[], z: number, want: number, [x, y]: V3): number => {
      let best = Infinity;
      if (want)
        for (const c of own) {
          const { X, Y } = c.place(z);
          for (let i = 0; i < c.m; i++) {
            if (c.node[c.walk[i]!] !== want) continue;
            const [dx, dy] = [X[c.after[i]!]! - X[i]!, Y[c.after[i]!]! - Y[i]!];
            const l = dx * dx + dy * dy;
            const t = l > 0 ? Math.max(0, Math.min(1, ((x - X[i]!) * dx + (y - Y[i]!) * dy) / l)) : 0;
            best = Math.min(best, Math.hypot(X[i]! + dx * t - x, Y[i]! + dy * t - y));
          }
        }
      // 바깥과, 꼴이 그대로인 테두리가 두른 조각은 가리지 않는다
      return best < Infinity ? best : 0;
    };
    let [got, d]: [V3 | null, number] = [null, Infinity];
    for (let i = group[k]!; i < (group[k + 1] ?? order.length); i++) {
      const p = spot(order[i]!);
      const v = Math.max(away(was, z0, f, p), away(now, z1, h, p));
      if (v < d) [got, d] = [p, v];
    }
    return got;
  };
  /** 조각 f 안의 한 자리: 테두리의 가운데가 안이면 그것, 아니면 가장 긴 토막에서 들어간 데 */
  const inside = (own: readonly Bunch[], z: number, f: number): V3 => {
    let [x, y, l, best, px, py, nx, ny] = [0, 0, 0, 0, 0, 0, 0, 0];
    for (const c of own) {
      const { X, Y } = c.place(z);
      for (let i = 0; i < c.m; i++) {
        if (c.node[c.walk[i]!] !== f) continue;
        const [u, v] = [X[c.after[i]!]!, Y[c.after[i]!]!];
        const d = Math.hypot(u - X[i]!, v - Y[i]!);
        x += ((X[i]! + u) / 2) * d;
        y += ((Y[i]! + v) / 2) * d;
        l += d;
        if (d > best) [best, px, py, nx, ny] = [d, (X[i]! + u) / 2, (Y[i]! + v) / 2, (v - Y[i]!) / d, (X[i]! - u) / d];
      }
    }
    if (l > 0 && locate(own, z, x / l, y / l) === f) return [x / l, y / l, z];
    let step = best / 2;
    while (step > 1e-4 && locate(own, z, px + nx * step, py + ny * step) !== f) step /= 2;
    return [px + nx * step, py + ny * step, z];
  };

  /** 덩이 c의 테두리 w(섬)가 든 조각: 가장 오른쪽 귀의 바로 옆에서 쏜다(같은 높이의 귀를 지나지 않게 끝자리만큼 비킨다) */
  const hostOf = (own: readonly Bunch[], z: number, c: Bunch, w: number, hops = 0): number => {
    const { X, Y } = c.place(z);
    let top = -1;
    for (let j = 0; j < c.m; j++) if (c.walk[j] === w && (top < 0 || X[j]! > X[top]!)) top = j;
    shoot(own, z, X[top]! + 1e-7, Y[top]! + 1.37e-7);
    const o = hit as Bunch | null;
    if (!o) return 0;
    const v = o.walk[hitAt]!;
    // 두른 테두리를 만날 때까지 섬을 건너간다: 섬에 적힌 조각은 이 높이에서 바뀔 수 있다
    if (!o.isle[v] && o.node[v]! >= 0) return o.node[v]!;
    return (o === c && v === w) || hops > 4096 ? 0 : hostOf(own, z, o, v, hops + 1);
  };
  const settle = (c: Bunch, w: number, host: number, at: number): void => {
    c.node[w] = host;
    const x: Isle = { w: c.walks[w]!, from: at, to: Infinity };
    c.isle[w] = x;
    nodes[host]!.isles.push(x);
  };

  const gone: number[] = [];
  const born: number[] = [];
  const edges: number[] = [];
  /** 삼각형 t가 높이 z에서 잘린 선이 끝나는 변 */
  const exit = (t: number, z: number): number => {
    const h0 = Q[T[t * 3]! * 3 + 2]! > z, h1 = Q[T[t * 3 + 1]! * 3 + 2]! > z, h2 = Q[T[t * 3 + 2]! * 3 + 2]! > z;
    const k = h1 === h2 ? 0 : h0 === h2 ? 1 : 2;
    return t * 3 + ((k === 0 ? h0 : k === 1 ? h1 : h2) ? (k + 2) % 3 : k);
  };
  /**
   * 귀 하나가 이웃한 삼각형으로 넘어가기만 하는 흔한 일이면, 다시 자르지 않고 그 자리만 고친다. 아니면 아무것도 고치지 않고 false.
   * 꼭짓점: 거기 모인 삼각형 가운데 두 개만 위아래로 살아남고, 그 사이의 것들이 갈린다. 뚫은 자리: 두 삼각형 사이의 귀가 다른 선을 지나, 만나는 자리가 옆의 삼각형으로 옮겨 간다
   */
  const slide = (s: number, below: number, above: number, half: number): boolean => {
    let c: Bunch | null = null;
    /** 덩이의 꼴을 끝내고 새로 시작한다 */
    const turned = (how: () => void): true => {
      c!.close(below);
      how();
      c!.stale();
      c!.open(above);
      work += c!.n / 32;
      return true;
    };
    if (s < nv) {
      gone.length = born.length = edges.length = 0;
      let [u, v] = [-1, -1];
      for (let q = star.from[s]!; q < star.from[s + 1]!; q++) {
        const t = star.of[q]!;
        const h = home[t];
        if (!h) {
          if (low[t]! < half && high[t]! > half) born.push(t);
          continue;
        }
        if (c && c !== h) return false;
        c = h;
        if (high[t]! < half) gone.push(t);
        else if (u < 0) u = t;
        else if (v < 0) v = t;
        else return false;
      }
      if (!c || v < 0) return false;
      const o: Bunch = c;
      // 앞의 것 u에서 사라질 것들을 지나 v로
      const leads = (p: number, q: number): boolean => {
        let i = o.next[slot[p]!]!;
        for (let k = 0; k < gone.length; k++, i = o.next[i]!) if (!gone.includes(o.tri[i]!)) return false;
        return o.tri[i] === q;
      };
      if (!leads(u, v)) {
        [u, v] = [v, u];
        if (!leads(u, v)) return false;
      }
      // 새로 난 것들도 u에서 v로 한 줄로 이어지는지. born을 그 차례로 놓고, edges에는 저마다(끝에는 v) 시작하는 모서리
      for (let t = u, k = 0; ; k++) {
        const a = exit(t, half);
        const m = mate[a]!;
        edges.push(E[a]!);
        if (m === v) {
          if (k !== born.length) return false;
          break;
        }
        const at = born.indexOf(m, k);
        if (at < 0) return false;
        [born[at], born[k]] = [born[k]!, m];
        t = m;
      }
      // 토막: 사라질 것이 다른 선과 만나지 않고, 모두 드러났거나 모두 덮였어야 한다
      const list: number[] = [];
      let at = -1;
      const goes = gone.map((t) => slot[t]!);
      for (let j = 0; j < o.m; j++) {
        const own = goes.includes(o.seg[j]!);
        if (own && o.other[j] === -1) list.push(j);
        else if (own || (o.other[j]! >= 0 && goes.includes(o.other[j]!))) return false;
        else if (o.seg[j] === slot[v] && o.other[j] === -1) at = j;
      }
      if (list.length !== (at < 0 ? 0 : gone.length)) return false;
      return turned(() => {
        o.from[slot[v]!] = edges[edges.length - 1]!;
        let last = slot[u]!;
        born.forEach((t, k) => {
          const i = o.add(t, edges[k]!);
          home[t] = o;
          o.link(last, i);
          last = i;
          if (at >= 0) o.insert(i, -1, at);
        });
        o.link(last, slot[v]!);
        for (const j of list.sort((p, q) => q - p)) o.remove(j);
        for (const i of goes.sort((p, q) => q - p)) o.drop(i);
        for (const t of gone) home[t] = null;
      });
    }
    if (s >= np) return false;
    const [e, t] = [g.edge[s - nv]!, g.tri[s - nv]!];
    const from = side.from[e]!;
    if (side.from[e + 1]! - from !== 2) return false;
    const [a, b] = [side.of[from]!, side.of[from + 1]!];
    c = home[t]!;
    if (!c || home[a] !== c || home[b] !== c) return false;
    const o: Bunch = c;
    const r = slot[t]!;
    let [i, j] = [slot[a]!, slot[b]!];
    if (o.next[i] !== j) [i, j] = [j, i];
    if (o.next[i] !== j) return false;
    // 드러난 만남은 한 선에서 다른 선으로 갈아타는 토막 하나로 보인다
    let [n, k, kind] = [0, -1, 0];
    for (let q = 0; q < o.m; q++) {
      const [x, y] = [o.seg[q]!, o.other[q]!];
      const w = x === r && y === i ? 1 : x === i && y === r ? 2 : x === r && y === j ? 3 : x === j && y === r ? 4 : 0;
      if (w) [n, k, kind] = [n + 1, q, w];
    }
    if (n !== 1) return false;
    const [p, q] = [o.before[k]!, o.after[k]!];
    if (kind === 2 && !(o.seg[q] === j && o.other[q] === -1)) return false;
    if (kind === 3 && !(o.seg[p] === j && o.other[p] === -1)) return false;
    return turned(() => {
      if (kind === 1) {
        o.insert(j, -1, k);
        o.other[k] = j;
      } else if (kind === 2) {
        o.other[q] = r;
        o.remove(k);
      } else if (kind === 3) {
        o.other[k] = i;
        o.remove(p);
      } else {
        o.insert(i, r, k);
        o.other[k] = -1;
      }
    });
  };

  for (let k = 0; k < walls.length; k++) {
    const [za, zz] = walls[k]!;
    const mid = (za + zz) / 2;
    const top = k + 1 < walls.length ? walls[k + 1]![0] : null;
    const under = k ? Math.min(1e-6, (za - walls[k - 1]![1]) / 8) : 0;
    const [below, above, half] = [za - under, top === null ? zz : zz + Math.min(1e-6, (top - zz) / 8), top === null ? zz : (zz + top) / 2];
    if (!plain && top !== null && (group[k + 1] ?? order.length) - group[k]! === 1 && slide(order[group[k]!]!, below, above, half)) continue;
    // ── 꼴이 바뀌는 덩이와, 거기 새로 든 삼각형 ──
    const was: Bunch[] = [];
    [now0, older] = [k, was];
    const next: number[] = [];
    const see = (t: number): void => {
      if (mark[t] === k) return;
      mark[t] = k;
      const c = home[t];
      if (c && calm.delete(c)) was.push(c);
      else if (!c && top !== null && low[t]! < half && high[t]! > half) next.push(t);
    };
    for (let i = group[k]!; i < (group[k + 1] ?? order.length); i++) {
      const s = order[i]!;
      if (s >= np) {
        for (let q = 0; q < 3; q++) see(g.three[(s - np) * 3 + q]!);
        continue;
      }
      const [{ from, of }, v] = s < nv ? [star, s] : [side, g.edge[s - nv]!];
      for (let q = from[v]!; q < from[v + 1]!; q++) see(of[q]!);
      if (s >= nv) see(g.tri[s - nv]!);
    }
    for (const c of was)
      for (let i = 0; i < c.n; i++) {
        const t = c.tri[i]!;
        home[t] = null;
        if (top !== null && high[t]! > half) next.push(t);
      }
    if (!was.length && !next.length) continue;
    const now = next.length ? build(next, half) : [];
    if (work > most) return null;
    // ── 끝난 테두리와 조각 ──
    const ended = new Set<number>();
    for (const c of was) {
      c.close(below);
      const hi = draw ? c.corners(below) : null;
      c.walks.forEach((w, i) => {
        if (hi) w.hi = hi[i]!;
        const x = c.isle[i];
        if (x) x.to = mid;
        else {
          const v = c.node[i]!;
          nodes[v]!.to = mid;
          nodes[v]!.roof = za;
          ended.add(v);
        }
      });
    }
    // ── 새 테두리: 시계 방향으로 도는 것이 조각 하나를 두르고, 반대로 도는 섬은 오른쪽에서 처음 만나는 테두리의 조각에 든다 ──
    const fresh = new Set<number>();
    const rings: [number, number, number, number][] = [];
    for (const c of now) {
      const size = c.areas(half);
      c.open(above);
      const parts = Array.from(size, () => new Set<number>());
      for (let j = 0; j < c.m; j++) parts[c.walk[j]!]!.add(body[T[c.tri[c.seg[j]!]! * 3]!]!);
      c.walks = Array.from(size, (_, i): Walk => ({ spans: [], parts: [...parts[i]!], lo: null, hi: null }));
      if (draw) c.corners(above).forEach((l, i) => (c.walks[i]!.lo = l));
      size.forEach((a, i) => {
        c.isle[i] = null;
        if (!(a < 0)) return;
        c.node[i] = nodes.push({ from: mid, to: Infinity, base: zz, roof: Infinity, own: c.walks[i]!, isles: [], links: [], low: null, level: Infinity, via: null }) - 1;
        fresh.add(c.node[i]!);
      });
      const { X, Y } = c.place(half);
      const boxes = Array.from(size, (): [number, number, number, number] => [Infinity, -Infinity, Infinity, -Infinity]);
      for (let j = 0; j < c.m; j++) {
        const o = boxes[c.walk[j]!]!;
        [o[0], o[1], o[2], o[3]] = [Math.min(o[0], X[j]!), Math.max(o[1], X[j]!), Math.min(o[2], Y[j]!), Math.max(o[3], Y[j]!)];
      }
      boxes.forEach((o, i) => size[i]! < 0 && rings.push(o));
    }
    for (const c of now) for (let i = 0; i < c.walks.length; i++) if (c.node[i]! < 0) settle(c, i, hostOf(now, half, c, i), mid);
    // 꼴이 그대로인 섬도 든 조각이 끝났거나 새 테두리가 둘렀으면 옮긴다
    for (const c of calm) {
      let near: boolean | null = null;
      for (let i = 0; i < c.walks.length; i++) {
        const x = c.isle[i];
        if (!x) continue;
        near ??= rings.some(([a, z, p, q]) => c.x1 > a && c.x0 < z && c.y1 > p && c.y0 < q);
        const old = c.node[i]!;
        if (!near && !ended.has(old)) continue;
        const host = hostOf(now, half, c, i);
        if (host === old) continue;
        x.to = mid;
        if (c.pastAt !== k) [c.past, c.pastAt] = [c.node.slice(), k];
        settle(c, i, host, mid);
      }
    }
    // ── 위아래의 조각을 잇는다 ──
    const pairs = [...joined(was, below, now, above)];
    const count = new Map<number, number>();
    for (const v of pairs) count.set(v % 67108864, (count.get(v % 67108864) ?? 0) + 1);
    const deep = new Set<number>();
    for (const v of pairs) {
      const [f, h] = [Math.floor(v / 67108864), v % 67108864];
      deep.add(h);
      // 턱은 아래의 조각이 둘 넘게 한 조각으로 이어지거나, 그대로 있던 조각이나 바깥으로 열리는 데에만 있다
      const lip = fresh.has(h) && count.get(h)! < 2 ? null : (lipAt(was, below, f, now, above, h) ?? opening(was, below, f, now, above, h, k));
      nodes[f]!.links.push({ to: h, z: mid, lip });
      nodes[h]!.links.push({ to: f, z: mid, lip });
    }
    for (const f of fresh) if (!deep.has(f)) nodes[f]!.low = inside(now, above, f);
    for (const c of now) calm.add(c);
  }

  // ── 바깥에서 가장 낮은 길로 ──
  const heap = new Heap((p, q) => nodes[p]!.level - nodes[q]!.level);
  heap.push(0);
  const shut = new Uint8Array(nodes.length);
  for (let i = heap.pop(); i !== undefined; i = heap.pop()) {
    if (shut[i]) continue;
    shut[i] = 1;
    for (const l of nodes[i]!.links) {
      const x = nodes[l.to]!;
      const level = Math.max(nodes[i]!.level, l.z);
      if (shut[l.to] || level >= x.level) continue;
      x.level = level;
      // 넘치는 데: 물의 겉이 처음 바깥과 만나는 자리
      x.via = nodes[i]!.via && nodes[i]!.level >= l.z ? nodes[i]!.via : l;
      heap.push(l.to);
    }
  }
  // ── 잠긴 조각들을 이어 고임으로 ──
  const wet = (i: number): boolean => i > 0 && nodes[i]!.level > nodes[i]!.from + 1e-9;
  const seen = new Uint8Array(nodes.length);
  const pools: FloodPool[] = [];
  nodes.forEach((x0, i0) => {
    if (seen[i0] || !wet(i0)) return;
    seen[i0] = 1;
    const { level, via } = x0;
    const list = [i0];
    for (let q = 0; q < list.length; q++)
      for (const { to, z } of nodes[list[q]!]!.links) {
        // 물에 잠긴 데에서 이어진 것만: 넘치는 턱 위에서 이어진 옆 조각은 다른 고임이다
        if (seen[to] || !wet(to) || !(z < Math.min(level, nodes[to]!.level) - 1e-9)) continue;
        list.push(to);
        seen[to] = 1;
      }
    const lowest = list.reduce((m, i) => (nodes[i]!.from < nodes[m]!.from ? i : m));
    const { base, low: at } = nodes[lowest]!;
    const parts = new Set<number>();
    const skin: number[] = [];
    let volume = 0;
    let roof = -Infinity;
    for (const i of list) {
      const x = nodes[i]!;
      const to = Math.min(level, x.to);
      roof = Math.max(roof, x.roof);
      volume -= pile(x.own!, x.from, to);
      const own: Isle[] = [{ w: x.own!, from: x.from, to }];
      for (const p of x.own!.parts) parts.add(p);
      for (const { w, from, to: end } of x.isles) {
        if (!(from < to - 1e-9)) continue;
        volume -= pile(w, from, Math.min(end, to));
        for (const p of w.parts) parts.add(p);
        own.push({ w, from, to: Math.min(end, to) });
      }
      if (draw) dress(skin, own, to, to >= level - 1e-9 || !x.links.some((l) => l.z >= x.to - 1e-9 && wet(l.to)));
    }
    const lip = via?.lip ?? null;
    pools.push({ volume, level, low3: at ? [at[0], at[1], base] : [0, 0, base], lip3: lip && [lip[0], lip[1], level], deep: (level < Infinity ? level : roof) - base, parts: [...parts].sort((p, q) => p - q), skin });
  });
  return { pools, layers: walls.length, by: fine, work };
}

/** 한 조각의 옆(테두리마다 두 높이의 귀를 이은 띠)과, 위가 물의 겉이면 뚜껑(윗그림을 귀의 y마다 끊은 사다리꼴) */
function dress(out: number[], own: readonly Isle[], top: number, lid: boolean): void {
  /**
   * 테두리 w의 k번째 귀가 높이 z에서 놓인 자리. 두 높이의 귀는 꼴이 바뀌는 무리의 바깥 끝(a · b)에서 잰 것이고 조각은 무리의 가운데에서 끊기니, 벗어난 만큼은 귀가 가던 줄을 따라 내다본다(614차): a · b에 붙들어 두면
   * 띠마다 벽에서 1°쯤 기울어 톱니가 되고, 벽을 드나들며 겉에 가는 줄무늬로 보였다. 얇은 층에서는 그 층이 움직인 만큼까지만
   */
  const at = ({ spans: [a = 0, b = 0], lo, hi }: Walk, k: number, z: number): [number, number] => {
    const t = b > a && hi ? Math.max(-1, Math.min(2, (z - a) / (b - a))) : 0;
    const q = hi ?? lo!;
    return [lo![k * 2]! + (q[k * 2]! - lo![k * 2]!) * t, lo![k * 2 + 1]! + (q[k * 2 + 1]! - lo![k * 2 + 1]!) * t];
  };
  const edges: [number, number, number, number][] = [];
  for (const { w, from, to } of own) {
    const n = (w.lo?.length ?? 0) / 2;
    for (let k = 0; k < n; k++) {
      const j = (k + 1) % n;
      const [p, q, r, s] = [at(w, k, from), at(w, j, from), at(w, j, to), at(w, k, to)];
      out.push(...p, from, ...r, to, ...q, from, ...p, from, ...s, to, ...r, to);
      if (to >= top - 1e-9) edges.push([...s, ...r]);
    }
  }
  if (!lid) return;
  const ys = [...new Set(edges.map((e) => e[1]))].sort((p, q) => p - q);
  for (let i = 1; i < ys.length; i++) {
    const [y0, y1] = [ys[i - 1]!, ys[i]!];
    if (y1 - y0 < 1e-6) continue;
    const y = (y0 + y1) / 2;
    const x = ([a, p, c, q]: [number, number, number, number], v: number): number => a + ((c - a) * (v - p)) / (q - p);
    const hits = edges.filter((e) => e[1] > y !== e[3] > y).sort((p, q) => x(p, y) - x(q, y));
    for (let q = 0; q + 1 < hits.length; q += 2) {
      const [l, r] = [hits[q]!, hits[q + 1]!];
      const [A, B, C, D]: [V3, V3, V3, V3] = [[x(l, y0), y0, top], [x(r, y0), y0, top], [x(r, y1), y1, top], [x(l, y1), y1, top]];
      out.push(...A, ...B, ...C, ...A, ...C, ...D);
    }
  }
}
