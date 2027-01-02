/**
 * 두께(wall.ts)와 빼기 구배(draft.ts)가 나눠 쓰는 바디 하나(596차 — 순수, DOM 없음. 워커 mold.worker.ts): 그물을 mm로 옮기고, 면마다 정확한 식(평면 · 원기둥 · 원뿔 · 구 · 원환)과
 * 삼각형이 그 식에서 벌어진 거리를 붙인다. 빛은 삼각형 나무(코어 bvh)로 쏘고, 닿은 자리는 식으로 고친다.
 *
 * - 좌표는 상자의 가운데(o)에서 잰 mm다. 삼각형은 바깥에서 반시계(거울 자리와 속이 뒤집힌 그물도 여기서 맞춘다)
 * - 축마다 다르게 늘린 자리의 굽은 면은 식이 맞지 않아 삼각형으로 본다(평면은 법선을 삼각형에서 다시 구한다)
 */
import { type Bvh, buildBvh } from 'opencad-viewer3d/bvh';
import { closestPtTri } from 'opencad-viewer3d/closest';
import { weldExact } from '../analysis';
import { shapeKind } from '../facekind';
import { addScaled, cross, dist, dot, len, normalize, scale, sub, type V3 } from '../math';
import { offQuadric, type Quadric } from '../quadric';

/** 그물 하나(화면의 그물과 면 표 그대로) */
export interface WallShape {
  positions: Float32Array;
  indices?: Uint32Array;
  /** 꼭짓점의 법선 xyz(식이 없는 굽은 면의 방향) */
  normals?: Float32Array;
  triStart: Uint32Array;
  kinds: Uint8Array;
  like?: Uint8Array;
  params: Float64Array;
  faceNames: readonly string[];
  matrix?: number[];
  origin?: number[];
}
export interface Body {
  o: V3;
  /** 삼각형의 도는 쪽을 뒤집었다(둘째와 셋째 꼭짓점이 바뀌었다) */
  flip: boolean;
  X: Float64Array;
  I: Uint32Array;
  /** 삼각형 → 면 · 바깥 단위 법선 · 넓이 */
  F: Uint32Array;
  N: Float64Array;
  A: Float64Array;
  /** 삼각형의 가장 짧은 높이 */
  H: Float64Array;
  /** 삼각형 자리의 곡면이 보는 쪽(단위). 테두리에 낀 실오라기 같은 삼각형의 법선은 곡면과 딴 쪽일 수 있다 */
  D: Float64Array;
  /** 면마다: 식(없으면 null)과 바깥이 식의 법선 쪽인지(±1) · 같은 곡면의 번호 · 삼각형이 벌어진 거리(식이 없으면 어림) · 굽었는지 */
  q: (Quadric | null)[];
  out: Float64Array;
  same: Uint32Array;
  sag: Float64Array;
  /** 식이 있는 면의 sag 가운데 가장 큰 것 */
  rough: number;
  bent: Uint8Array;
  /** 꼭짓점 법선(o의 좌표축, 단위). 없으면 null */
  VN: Float64Array | null;
  /** 삼각형의 변 셋(1 · 2 · 4)과 꼭짓점 셋(8 · 16 · 32)이 그 곡면의 테두리에 있는지 */
  rim: Uint8Array;
  /** 모든 삼각형의 나무 */
  all: Wood;
  /** 삼각형이 많은 평면마다 바둑판 하나와, 면 번호 → 그 차례(없으면 −1), 거기 들지 않은 삼각형의 나무 */
  boards: Board[];
  boardOf: Int32Array;
  few: Pick<Wood, 'box' | 'node' | 'order'>;
  /** 상자의 대각선과, 가운데(o)에서 귀까지 */
  size: number;
  half: V3;
}

/** 상자 나무 하나와 그 마디마다 거르는 데 쓰는 것 */
export interface Wood {
  box: Float32Array;
  node: Uint32Array;
  /** 늘어선 차례의 삼각형 번호 */
  order: Uint32Array;
  /** 마디 → 든 삼각형이 모두 한 곡면이면 그 번호, 아니면 −1 */
  only: Int32Array;
  /** 마디에 테두리에 닿은 삼각형이 있는지 */
  rimmed: Uint8Array;
  /** 마디에 든 삼각형들의 방향(D)을 둘러싼 상자 여섯 */
  ways: Float32Array;
  /** 바둑판을 둔 평면의 삼각형을 뺀 상자(바둑판이 없으면 box) */
  lean: Float32Array;
  /** 한 평면만 든 마디 → 그 삼각형들을 가장 좁게 끼는 띠의 자리(slab), 아니면 −1 */
  slabOf: Int32Array;
  /** 띠마다 [평면 안의 단위 방향 xyz, 가장 작은 곳, 가장 큰 곳, 꼭짓점이 평면에서 벗어난 거리] */
  slab: Float64Array;
}
/** 597차: 평면 하나의 삼각형을 두 좌표축으로 비춘 바둑판. 칸마다 걸치는 삼각형의 목록(from[칸] ~ from[칸 + 1])이라, 평면 위의 한 점은 칸 하나만 보면 된다 */
interface Board {
  g: number;
  /** 비추는 두 축, 왼쪽 아래 귀, 칸의 크기, 칸의 수, 꼭짓점이 평면에서 벗어난 거리 */
  u: 0 | 1 | 2;
  v: 0 | 1 | 2;
  u0: number;
  v0: number;
  cell: number;
  nu: number;
  nv: number;
  dev: number;
  from: Uint32Array;
  list: Uint32Array;
}

const EXACT = new Set(['plane', 'cylinder', 'cone', 'sphere', 'torus']);
/** 넓이가 없는 삼각형 */
export const isFlat = (b: Body, t: number): boolean => !(b.A[t]! > 0);
export const at = (b: Body, t: number, i: number): V3 => {
  const v = b.I[t * 3 + i]! * 3;
  return [b.X[v]!, b.X[v + 1]!, b.X[v + 2]!];
};
export const normalAt = (b: Body, t: number): V3 => [b.N[t * 3]!, b.N[t * 3 + 1]!, b.N[t * 3 + 2]!];

/** 그물을 바디로. mm은 장면 단위 → mm. 삼각형이 없으면 null. wood가 거짓이면 나무와 테두리는 만들지 않는다(움직여 보기 movesweep.ts). air면 안팎을 바꿔 본다: 살의 두께를 재는 셈이 빈 틈을 잰다(3D 프린트 표 print.ts — 605차) */
export function bodyOf(s: WallShape, mm: number, wood = true, air = false): Body | null {
  const m = s.matrix;
  const so = s.origin ?? [0, 0, 0];
  const turn = (x: number, y: number, z: number): V3 => (m ? [m[0]! * x + m[4]! * y + m[8]! * z, m[1]! * x + m[5]! * y + m[9]! * z, m[2]! * x + m[6]! * y + m[10]! * z] : [x, y, z]);
  const xf = (x: number, y: number, z: number): V3 => {
    const p = turn(x + so[0]!, y + so[1]!, z + so[2]!);
    return m ? [(p[0] + m[12]!) * mm, (p[1] + m[13]!) * mm, (p[2] + m[14]!) * mm] : [p[0] * mm, p[1] * mm, p[2] * mm];
  };
  const nv = s.positions.length / 3;
  const X = new Float64Array(nv * 3);
  const lo: V3 = [Infinity, Infinity, Infinity];
  const hi: V3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < nv; i++) {
    const p = xf(s.positions[i * 3]!, s.positions[i * 3 + 1]!, s.positions[i * 3 + 2]!);
    for (let c = 0; c < 3; c++) {
      X[i * 3 + c] = p[c]!;
      lo[c] = Math.min(lo[c]!, p[c]!);
      hi[c] = Math.max(hi[c]!, p[c]!);
    }
  }
  const o = lo.map((v, c) => (v + hi[c]!) / 2) as V3;
  if (!o.every(Number.isFinite)) return null;
  for (let i = 0; i < X.length; i++) X[i] = X[i]! - o[i % 3]!;
  const nt = s.indices ? Math.floor(s.indices.length / 3) : Math.floor(nv / 3);
  if (!nt) return null;
  const I = s.indices ? s.indices.slice() : Uint32Array.from({ length: nt * 3 }, (_, i) => i);
  // 거울 자리와 속이 뒤집힌 그물: 부피가 음수면 모두 뒤집는다
  let vol = 0;
  for (let t = 0; t < nt; t++) {
    const [a, b, c] = [I[t * 3]! * 3, I[t * 3 + 1]! * 3, I[t * 3 + 2]! * 3];
    vol += X[a]! * (X[b + 1]! * X[c + 2]! - X[b + 2]! * X[c + 1]!) + X[a + 1]! * (X[b + 2]! * X[c]! - X[b]! * X[c + 2]!) + X[a + 2]! * (X[b]! * X[c + 1]! - X[b + 1]! * X[c]!);
  }
  const flip = vol < 0 !== air;
  if (flip) for (let t = 0; t < nt; t++) [I[t * 3 + 1], I[t * 3 + 2]] = [I[t * 3 + 2]!, I[t * 3 + 1]!];
  const N = new Float64Array(nt * 3);
  const A = new Float64Array(nt);
  const F = new Uint32Array(nt);
  const nf = s.kinds.length;
  for (let f = 0; f < nf; f++) for (let t = s.triStart[f]!; t < s.triStart[f + 1]!; t++) F[t] = f;
  const H = new Float64Array(nt);
  const b = { o, X, I, F, N, A, H, flip, size: len(sub(hi, lo)), half: scale(sub(hi, lo), 0.5) } as Body;
  for (let t = 0; t < nt; t++) {
    const p = at(b, t, 0);
    const n = cross(sub(at(b, t, 1), p), sub(at(b, t, 2), p));
    const l = len(n);
    A[t] = l / 2;
    H[t] = l > 0 ? l / longest(corners3(b, t))[1] : 0;
    if (l > 0) for (let c = 0; c < 3; c++) N[t * 3 + c] = n[c]! / l;
  }
  b.VN = s.normals?.length === nv * 3 ? turned(s.normals, m, nv) : null;
  if (air && b.VN) b.VN = b.VN.map((v) => 0 - v);
  // 축마다 같은 배율인지(식의 반지름은 그 배율만큼)
  const ex = [turn(1, 0, 0), turn(0, 1, 0), turn(0, 0, 1)];
  const k = len(ex[0]!);
  const even = ex.every((e, i) => Math.abs(len(e) - k) <= 1e-9 * k && Math.abs(dot(e, ex[(i + 1) % 3]!)) <= 1e-9 * k * k);
  b.q = [];
  b.out = new Float64Array(nf).fill(1);
  b.sag = new Float64Array(nf);
  b.bent = new Uint8Array(nf);
  b.same = new Uint32Array(nf);
  const known = new Map<string, number>();
  for (let f = 0; f < nf; f++) {
    const kind = shapeKind(s, f, s.faceNames);
    const p = s.params.subarray(f * 8, f * 8 + 8);
    let q: Quadric | null = null;
    if (EXACT.has(kind) && (even || kind === 'plane')) {
      const a = normalize(turn(p[2]!, p[3]!, p[4]!));
      q = { kind: kind as Quadric['kind'], r1: p[0]! * k * mm, r2: kind === 'cone' ? p[1]! : p[1]! * k * mm, a: kind === 'sphere' && !(len(a) > 0) ? [0, 0, 1] : a, o: sub(xf(p[5]!, p[6]!, p[7]!), o) };
      if (kind === 'plane' && !even) q.a = [0, 0, 0];
    }
    b.q[f] = fitted(b, s.triStart[f]!, s.triStart[f + 1]!, q);
    if (!q || q.kind !== 'plane') b.bent[f] = 1;
    else level(b, s.triStart[f]!, s.triStart[f + 1]!);
    faceSag(b, f, s.triStart[f]!, s.triStart[f + 1]!);
    // 한 곡면을 나눈 면들(반원기둥 둘)은 한 면처럼 본다
    const e = b.q[f];
    const key = e && e.kind !== 'plane' ? [e.kind, ...[e.r1, e.r2, ...foot(e)].map((v) => Math.round(v / (1e-6 * b.size))), ...(e.a[0] + 2 * e.a[1] + 3 * e.a[2] < 0 ? scale(e.a, -1) : e.a).map((v) => Math.round(v * 1e6))].join() : `f${f}`;
    b.same[f] = known.get(key) ?? (known.set(key, f), f);
  }
  b.rough = b.sag.reduce((m, v, f) => (b.q[f] ? Math.max(m, v) : m), 0);
  b.D = N.slice();
  for (let t = 0; t < nt; t++) if (A[t]! > 0 && b.bent[F[t]!]) b.D.set(onFace(b, t, [1 / 3, 1 / 3, 1 / 3]).n, t * 3);
  if (!wood) return b;
  const at32 = Float32Array.from(X);
  b.rim = rims(b, weldExact(at32));
  b.all = woodOf(b, buildBvh('triangle', at32, I));
  Object.assign(b, boardsOf(b));
  if (b.boards.length) b.all.lean = leaner(b);
  return b;
}
/** 평면의 법선은 어느 삼각형에서나 같은 쪽이다: 귀가 거의 한 줄에 놓인 실오라기는 좌표의 반올림만으로 뒤집혀, 구멍의 어느 쪽이 살인지를 거꾸로 말한다(625차 — 꼭 맞는 구멍에 미는 핀이 걸린다고 했다) */
function level({ N, A }: Pick<Body, 'N' | 'A'>, from: number, to: number): void {
  const n: V3 = [0, 0, 0];
  for (let t = from; t < to; t++) for (let c = 0; c < 3; c++) n[c] = n[c]! + N[t * 3 + c]! * A[t]!;
  const l = len(n);
  if (l > 0) for (let t = from; t < to; t++) if (N[t * 3]! * n[0] + N[t * 3 + 1]! * n[1] + N[t * 3 + 2]! * n[2] < 0) for (let c = 0; c < 3; c++) N[t * 3 + c] = n[c]! / l;
}
/** 바둑판을 두는 평면의 삼각형 수(그리고 모든 삼각형의 1/64) */
const BOARD_LEAST = 64;
/** 삼각형 하나가 걸치는 칸의 수(평균) */
const BOARD_CELLS = 24;
/** 삼각형 t가 걸치는 칸마다 put(칸). 조금 넉넉히 */
function spread({ X, I }: Pick<Body, 'X' | 'I'>, { u, v, u0, v0, cell, nu, nv }: Board, t: number, pad: number, put: (k: number) => void): void {
  const at = [0, 1, 2].map((i) => I[t * 3 + i]! * 3);
  const [p, q] = [at.map((k) => (X[k + u]! - u0) / cell), at.map((k) => (X[k + v]! - v0) / cell)];
  const e = pad / cell;
  const clip = (k: number, n: number): number => Math.min(n - 1, Math.max(0, Math.floor(k)));
  for (let j = clip(Math.min(q[0]!, q[1]!, q[2]!) - e, nv); j <= clip(Math.max(q[0]!, q[1]!, q[2]!) + e, nv); j++) {
    // 이 줄(j ~ j + 1)에 든 삼각형의 폭: 줄 안의 꼭짓점과, 변이 줄의 두 금을 지나는 자리
    let [lo, hi] = [Infinity, -Infinity];
    const take = (x: number): void => {
      if (x < lo) lo = x;
      if (x > hi) hi = x;
    };
    for (let i = 0; i < 3; i++) {
      const n = i === 2 ? 0 : i + 1;
      if (q[i]! >= j - e && q[i]! <= j + 1 + e) take(p[i]!);
      for (const y of [j - e, j + 1 + e]) if (q[i]! < y !== q[n]! < y) take(p[i]! + ((p[n]! - p[i]!) * (y - q[i]!)) / (q[n]! - q[i]!));
    }
    if (lo <= hi) for (let i = clip(lo - e, nu); i <= clip(hi + e, nu); i++) put(j * nu + i);
  }
}
/** 삼각형이 많은 평면의 바둑판들. 일의 양: 삼각형 수 × BOARD_CELLS쯤 */
function boardsOf(b: Body): Pick<Body, 'boards' | 'boardOf' | 'few'> {
  const { X, I, F, q, same, size, all } = b;
  const nt = F.length;
  const boardOf = new Int32Array(q.length).fill(-1);
  const boards: Board[] = [];
  const many = new Uint32Array(q.length);
  for (let t = 0; t < nt; t++) many[same[F[t]!]!]!++;
  for (let g = 0; g < q.length; g++) {
    const e = q[g];
    if (!e || e.kind !== 'plane' || many[g]! < Math.max(BOARD_LEAST, nt / 64)) continue;
    const w = e.a.map(Math.abs);
    const drop = w[0]! >= w[1]! && w[0]! >= w[2]! ? 0 : w[1]! >= w[2]! ? 1 : 2;
    boardOf[g] = boards.length;
    boards.push({ g, u: drop === 0 ? 1 : 0, v: drop === 2 ? 1 : 2, u0: Infinity, v0: Infinity, cell: 0, nu: 0, nv: 0, dev: 0, from: new Uint32Array(0), list: new Uint32Array(0) });
  }
  const ends = boards.map(() => ({ u: -Infinity, v: -Infinity, long: 0 }));
  // 나무가 들르던 차례의 거꾸로 담는다: 값이 꼭 같은 둘 가운데 나무가 고르던 것이 앞에 온다
  const own: number[][] = boards.map(() => []);
  const rest: number[] = [];
  for (let j = nt - 1; j >= 0; j--) {
    const t = all.order[j];
    if (t === undefined) continue;
    const k = boardOf[same[F[t]!]!]!;
    if (k < 0) {
      rest.push(t);
      continue;
    }
    own[k]!.push(t);
    const B = boards[k]!;
    const { a, o } = q[B.g]!;
    for (let i = 0; i < 3; i++) {
      const x = I[t * 3 + i]! * 3;
      B.u0 = Math.min(B.u0, X[x + B.u]!);
      B.v0 = Math.min(B.v0, X[x + B.v]!);
      ends[k]!.u = Math.max(ends[k]!.u, X[x + B.u]!);
      ends[k]!.v = Math.max(ends[k]!.v, X[x + B.v]!);
      B.dev = Math.max(B.dev, Math.abs((X[x]! - o[0]) * a[0] + (X[x + 1]! - o[1]) * a[1] + (X[x + 2]! - o[2]) * a[2]));
    }
    ends[k]!.long += longest(corners3(b, t))[1];
  }
  boards.forEach((B, k) => {
    const n = own[k]!.length;
    const [w, h] = [ends[k]!.u - B.u0, ends[k]!.v - B.v0];
    B.cell = Math.max(Math.sqrt((w * h) / (8 * n)), ends[k]!.long / (BOARD_CELLS * n), 1e-5 * size);
    B.nu = Math.max(1, Math.ceil(w / B.cell));
    B.nv = Math.max(1, Math.ceil(h / B.cell));
    const pad = 1e-6 * size;
    B.from = new Uint32Array(B.nu * B.nv + 1);
    for (const t of own[k]!) spread(b, B, t, pad, (c) => B.from[c + 1]!++);
    for (let c = 0; c < B.nu * B.nv; c++) B.from[c + 1] = B.from[c + 1]! + B.from[c]!;
    B.list = new Uint32Array(B.from[B.nu * B.nv]!);
    const put = B.from.slice();
    for (const t of own[k]!) spread(b, B, t, pad, (c) => (B.list[put[c]!++] = t));
  });
  return { boards, boardOf, few: lightTree(b, Uint32Array.from(rest)) };
}
/**
 * 597차: 빛만 쏘는 나무. 상자의 겉넓이 × 든 수가 가장 작게 갈리는 데서 나눈다(축마다 BINS칸). 코어의 나무(자리의 차례로만 나눔)보다 만드는 데 더 걸리지만 빛이 들르는 마디가 적다.
 * 마디의 꼴은 코어의 나무와 같다. 일의 양: 삼각형 수 × 깊이
 */
const BINS = 16;
function lightTree({ X, I }: Body, ids: Uint32Array): Pick<Wood, 'box' | 'node' | 'order'> {
  const n = ids.length;
  const order = ids.slice();
  // 삼각형마다 상자 여섯
  const B = new Float64Array(n * 6);
  ids.forEach((t, i) => {
    for (let c = 0; c < 3; c++) {
      const [p, q, r] = [X[I[t * 3]! * 3 + c]!, X[I[t * 3 + 1]! * 3 + c]!, X[I[t * 3 + 2]! * 3 + c]!];
      B[i * 6 + c] = Math.min(p, q, r);
      B[i * 6 + 3 + c] = Math.max(p, q, r);
    }
  });
  const at = Uint32Array.from({ length: n }, (_, i) => i);
  const node: number[] = [0, 0];
  const box: number[] = [0, 0, 0, 0, 0, 0];
  const todo: number[] = [0, 0, n];
  const half = (b: ArrayLike<number>, o: number): number => {
    const [x, y, z] = [b[o + 3]! - b[o]!, b[o + 4]! - b[o + 1]!, b[o + 5]! - b[o + 2]!];
    return x < 0 ? 0 : x * y + y * z + z * x;
  };
  const cover = (b: Float64Array, o: number, from: ArrayLike<number>, k: number): void => {
    for (let c = 0; c < 3; c++) {
      if (from[k + c]! < b[o + c]!) b[o + c] = from[k + c]!;
      if (from[k + 3 + c]! > b[o + 3 + c]!) b[o + 3 + c] = from[k + 3 + c]!;
    }
  };
  const VOID = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  const bins = new Float64Array(BINS * 6);
  const right = new Float64Array(BINS);
  const count = new Uint32Array(BINS);
  const run = new Float64Array(6);
  while (todo.length) {
    const [hi, lo, i] = [todo.pop()!, todo.pop()!, todo.pop()!];
    const own = new Float64Array(VOID);
    const mids = new Float64Array(VOID);
    for (let j = lo; j < hi; j++) {
      const k = at[j]! * 6;
      cover(own, 0, B, k);
      for (let c = 0; c < 3; c++) {
        const m = B[k + c]! + B[k + 3 + c]!;
        if (m < mids[c]!) mids[c] = m;
        if (m > mids[3 + c]!) mids[3 + c] = m;
      }
    }
    // 32비트로 줄이며 안쪽으로 반올림되지 않게 빛 쏘기가 e만큼 넓혀 본다
    for (let c = 0; c < 6; c++) box[i * 6 + c] = own[c]!;
    let [best, axis, cut] = [Infinity, -1, 0];
    if (hi - lo > 4)
      for (let c = 0; c < 3; c++) {
        const wide = mids[3 + c]! - mids[c]!;
        if (!(wide > 0)) continue;
        const k = (BINS * (1 - 1e-9)) / wide;
        for (let v = 0; v < BINS; v++) bins.set(VOID, v * 6);
        count.fill(0);
        for (let j = lo; j < hi; j++) {
          const q = at[j]! * 6;
          const v = Math.floor((B[q + c]! + B[q + 3 + c]! - mids[c]!) * k);
          count[v]!++;
          cover(bins, v * 6, B, q);
        }
        run.set(VOID);
        let m = 0;
        for (let v = BINS - 1; v > 0; v--) {
          cover(run, 0, bins, v * 6);
          m += count[v]!;
          right[v] = m * half(run, 0);
        }
        run.set(VOID);
        m = 0;
        for (let v = 0; v < BINS - 1; v++) {
          cover(run, 0, bins, v * 6);
          m += count[v]!;
          const cost = m * half(run, 0) + right[v + 1]!;
          if (m && m < hi - lo && cost < best) [best, axis, cut] = [cost, c, v];
        }
      }
    if (hi - lo <= 4) {
      node[i * 2] = hi > lo ? lo : 0xffffffff;
      node[i * 2 + 1] = hi - lo;
      continue;
    }
    let mid = (lo + hi) >> 1;
    if (axis >= 0) {
      const k = (BINS * (1 - 1e-9)) / (mids[3 + axis]! - mids[axis]!);
      mid = lo;
      for (let j = lo; j < hi; j++) {
        const q = at[j]! * 6;
        if (Math.floor((B[q + axis]! + B[q + 3 + axis]! - mids[axis]!) * k) > cut) continue;
        const was = at[mid]!;
        at[mid++] = at[j]!;
        at[j] = was;
      }
    }
    const a = node.length / 2;
    node[i * 2] = a;
    node[i * 2 + 1] = 0;
    node.push(0, 0, 0, 0);
    for (let c = 0; c < 12; c++) box.push(0);
    todo.push(a, lo, mid, a + 1, mid, hi);
  }
  at.forEach((k, j) => (order[j] = ids[k]!));
  return { box: Float32Array.from(box), node: Uint32Array.from(node), order };
}
/** 나무의 마디마다 바둑판에 없는 삼각형만의 상자 */
function leaner({ all: { node, order, only }, boardOf, same, F, X, I }: Body): Float32Array {
  const out = new Float32Array(only.length * 6);
  for (let i = only.length - 1; i >= 0; i--) {
    const [a, n, o] = [node[i * 2]!, node[i * 2 + 1]!, i * 6];
    for (let c = 0; c < 3; c++) [out[o + c], out[o + 3 + c]] = [Infinity, -Infinity];
    if (n) {
      for (let j = a; j < a + n; j++) {
        const t = order[j]!;
        if (boardOf[same[F[t]!]!]! >= 0) continue;
        for (let k = 0; k < 9; k++) {
          const [c, v] = [k % 3, X[I[t * 3 + ((k / 3) | 0)]! * 3 + (k % 3)]!];
          out[o + c] = Math.min(out[o + c]!, v);
          out[o + 3 + c] = Math.max(out[o + 3 + c]!, v);
        }
      }
    } else if (a !== 0xffffffff)
      for (let c = 0; c < 3; c++) {
        out[o + c] = Math.min(out[a * 6 + c]!, out[a * 6 + 6 + c]!);
        out[o + 3 + c] = Math.max(out[a * 6 + 3 + c]!, out[a * 6 + 9 + c]!);
      }
  }
  return out;
}
/** 평면 위의 점 p(어긋남 m까지)가 든 칸들의 삼각형을 하나씩. visit이 참을 내면 그치고 참 */
export function around(B: Board, p: V3, m: number, visit: (t: number) => boolean): boolean {
  const { cell, nu, nv, from, list } = B;
  const [x, y] = [p[B.u]!, p[B.v]!];
  const [i0, i1, j0, j1] = [Math.floor((x - m - B.u0) / cell), Math.floor((x + m - B.u0) / cell), Math.floor((y - m - B.v0) / cell), Math.floor((y + m - B.v0) / cell)];
  if (i1 < 0 || j1 < 0 || i0 > nu || j0 > nv) return false;
  for (let j = Math.max(0, Math.min(nv - 1, j0)); j <= Math.min(nv - 1, j1); j++)
    for (let i = Math.max(0, Math.min(nu - 1, i0)); i <= Math.min(nu - 1, i1); i++)
      for (let k = from[j * nu + i]!; k < from[j * nu + i + 1]!; k++) if (visit(list[k]!)) return true;
  return false;
}
/** 띠를 구하는 마디의 삼각형 수: 이보다 많으면 어느 쪽으로도 좁지 않다 */
const SLAB_MOST = 2048;
/**
 * 597차: 구멍이 많은 판의 평면은 구멍마다 부챗살 같은 길고 가는 삼각형으로 나뉘어, 축에 나란한 상자는 거의 모두 겹친다. 한 평면만 든 마디마다 삼각형들을 가장 좁게 끼는 띠(든 삼각형의 변에 나란한 것 가운데)를
 * 하나 더 두어 거른다. 일의 양: 잎은 제 삼각형, 속마디는 자식의 두 방향으로 든 삼각형을 한 번씩(삼각형 수 × 깊이)
 */
function slabs({ X, I, q, size }: Body, { node, order }: Pick<Bvh, 'node' | 'order'>, only: Int32Array): Pick<Wood, 'slab' | 'slabOf'> {
  const nodeCount = only.length;
  const slabOf = new Int32Array(nodeCount).fill(-1);
  const list: number[] = [];
  /** 마디가 담은 order의 첫 자리와 수 */
  const first = new Uint32Array(nodeCount);
  const many = new Uint32Array(nodeCount);
  /** 방향 w로 잰 폭 */
  let [lo, hi] = [0, 0];
  const across = (i: number, w0: number, w1: number, w2: number): number => {
    [lo, hi] = [Infinity, -Infinity];
    for (let j = first[i]! * 3; j < (first[i]! + many[i]!) * 3; j++) {
      const v = I[order[(j / 3) | 0]! * 3 + (j % 3)]! * 3;
      const d = X[v]! * w0 + X[v + 1]! * w1 + X[v + 2]! * w2;
      if (d < lo) lo = d;
      if (d > hi) hi = d;
    }
    return hi - lo;
  };
  for (let i = nodeCount - 1; i >= 0; i--) {
    const [a, n] = [node[i * 2]!, node[i * 2 + 1]!];
    if (!n && a === 0xffffffff) continue;
    first[i] = n ? a : first[a]!;
    many[i] = n || many[a]! + many[a + 1]!;
    const g = only[i]!;
    const e = g < 0 ? null : q[g];
    if (!e || e.kind !== 'plane' || many[i]! > SLAB_MOST) continue;
    const ways: V3[] = [];
    if (n)
      for (let j = a; j < a + n; j++)
        for (let k = 0; k < 3; k++) {
          const [u, v] = [I[order[j]! * 3 + k]! * 3, I[order[j]! * 3 + ((k + 1) % 3)]! * 3];
          const w = normalize(cross(e.a, [X[v]! - X[u]!, X[v + 1]! - X[u + 1]!, X[v + 2]! - X[u + 2]!]));
          if (len(w) > 0) ways.push(w);
        }
    else for (const c of [a, a + 1]) if (slabOf[c]! >= 0) ways.push([list[slabOf[c]!]!, list[slabOf[c]! + 1]!, list[slabOf[c]! + 2]!]);
    let best = Infinity;
    let keep: number[] | null = null;
    for (const w of ways) {
      const d = across(i, w[0], w[1], w[2]);
      if (d < best) [best, keep] = [d, [...w, lo, hi]];
    }
    if (!keep) continue;
    across(i, e.a[0], e.a[1], e.a[2]);
    const at = dot(e.o, e.a);
    slabOf[i] = list.length;
    list.push(...keep, Math.max(Math.abs(lo - at), Math.abs(hi - at)) + 1e-9 * size);
  }
  return { slabOf, slab: Float64Array.from(list) };
}
/** 곡면의 테두리: 건너편 삼각형이 다른 곡면인(또는 없는) 변과 그 끝점 */
function rims({ X, I, F, same, q, size }: Body, weld: Int32Array): Uint8Array {
  const nt = F.length;
  const nv = weld.length;
  const seen = new Map<number, number>();
  const out = new Uint8Array(nt);
  const key = (t: number, i: number): number => {
    const [p, q] = [weld[I[t * 3 + i]!]!, weld[I[t * 3 + ((i + 1) % 3)]!]!];
    return Math.min(p, q) * nv + Math.max(p, q);
  };
  // 변마다 만난 곡면: 하나뿐이면 테두리, 같은 곡면이 둘이면 −1
  for (let t = 0; t < nt; t++)
    for (let i = 0; i < 3; i++) {
      const [k, g] = [key(t, i), same[F[t]!]!];
      const was = seen.get(k);
      seen.set(k, was === g ? -1 : g);
    }
  const end = new Uint8Array(nv);
  for (let t = 0; t < nt; t++)
    for (let i = 0; i < 3; i++)
      if (seen.get(key(t, i)) !== -1) {
        out[t] = out[t]! | (1 << i);
        end[weld[I[t * 3 + i]!]!] = end[weld[I[t * 3 + ((i + 1) % 3)]!]!] = 1;
      }
  // 원뿔의 꼭짓점도 테두리처럼 뾰족하다
  for (let t = 0; t < nt; t++) {
    const e = q[F[t]!];
    if (e?.kind !== 'cone') continue;
    for (let i = 0; i < 3; i++) {
      const v = I[t * 3 + i]! * 3;
      const w = sub([X[v]!, X[v + 1]!, X[v + 2]!], e.o);
      if (len(cross(w, e.a)) < 1e-6 * size) end[weld[v / 3]!] = 1;
    }
  }
  for (let t = 0; t < nt; t++) for (let i = 0; i < 3; i++) if (end[weld[I[t * 3 + i]!]!]) out[t] = out[t]! | (8 << i);
  return out;
}
/** 나무의 마디마다 거르는 데 쓰는 것 */
function woodOf(b: Body, { box, node, order, nodeCount }: Bvh): Wood {
  const { F, same, rim, D } = b;
  const only = new Int32Array(nodeCount).fill(-1);
  const rimmed = new Uint8Array(nodeCount);
  const ways = new Float32Array(nodeCount * 6);
  // 자식의 번호는 부모보다 크다
  for (let i = nodeCount - 1; i >= 0; i--) {
    const [a, n] = [node[i * 2]!, node[i * 2 + 1]!];
    if (n) {
      const g = same[F[order[a]!]!]!;
      let all = true;
      for (let j = a; j < a + n; j++) {
        all &&= same[F[order[j]!]!] === g;
        if (rim[order[j]!]) rimmed[i] = 1;
        for (let c = 0; c < 3; c++) {
          const v = D[order[j]! * 3 + c]!;
          ways[i * 6 + c] = j > a ? Math.min(ways[i * 6 + c]!, v) : v;
          ways[i * 6 + 3 + c] = j > a ? Math.max(ways[i * 6 + 3 + c]!, v) : v;
        }
      }
      if (all) only[i] = g;
    } else if (a !== 0xffffffff) {
      if (only[a] === only[a + 1]) only[i] = only[a]!;
      rimmed[i] = rimmed[a]! | rimmed[a + 1]!;
      for (let c = 0; c < 3; c++) {
        ways[i * 6 + c] = Math.min(ways[a * 6 + c]!, ways[a * 6 + 6 + c]!);
        ways[i * 6 + 3 + c] = Math.max(ways[a * 6 + 3 + c]!, ways[a * 6 + 9 + c]!);
      }
    }
  }
  return { box, lean: box, node, order, only, rimmed, ways, ...slabs(b, { node, order }, only) };
}
/** 축 위에서 원점과 가장 가까운 점(원뿔 · 원환 · 구는 그 점 그대로) */
const foot = (q: Quadric): V3 => (q.kind === 'cylinder' ? sub(q.o, scale(q.a, dot(q.o, q.a))) : q.o);

/** 법선을 자리의 돌림으로(역전치 행렬) */
function turned(n: Float32Array, m: number[] | undefined, nv: number): Float64Array {
  const out = new Float64Array(nv * 3);
  const [x, y, z]: V3[] = m ? [[m[0]!, m[1]!, m[2]!], [m[4]!, m[5]!, m[6]!], [m[8]!, m[9]!, m[10]!]] : [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const [cx, cy, cz] = [cross(y!, z!), cross(z!, x!), cross(x!, y!)];
  const flip = dot(cx, x!) < 0 ? -1 : 1;
  for (let i = 0; i < nv; i++) {
    const [a, b, c] = [n[i * 3]! * flip, n[i * 3 + 1]! * flip, n[i * 3 + 2]! * flip];
    out.set(normalize([a * cx[0] + b * cy[0] + c * cz[0], a * cx[1] + b * cy[1] + c * cz[1], a * cx[2] + b * cy[2] + c * cz[2]]), i * 3);
  }
  return out;
}

/** 면의 꼭짓점이 식 위에 있으면 그 식(평면의 방향은 삼각형의 바깥으로). 아니면 null */
function fitted(b: Body, from: number, to: number, q: Quadric | null): Quadric | null {
  if (!q) return null;
  if (q.kind === 'plane') {
    const n: V3 = [0, 0, 0];
    for (let t = from; t < to; t++) for (let c = 0; c < 3; c++) n[c] = n[c]! + b.N[t * 3 + c]! * b.A[t]!;
    const w = normalize(n);
    // 적힌 법선이 없거나 크게 어긋나면 삼각형의 것으로
    q.a = Math.abs(dot(w, q.a)) > 0.999 ? (dot(w, q.a) < 0 ? scale(q.a, -1) : q.a) : w;
  }
  const near = Math.max(2e-3, 2e-6 * b.size);
  for (let t = from; t < to; t++) for (let i = 0; i < 3; i++) if (!(Math.abs(offQuadric(q, at(b, t, i)).d) <= near)) return null;
  return q;
}
/** 삼각형이 곡면에서 벌어진 가장 먼 거리와, 바깥이 식의 법선 쪽인지 */
function faceSag(b: Body, f: number, from: number, to: number): void {
  const q = b.q[f];
  let [sag, side] = [0, 0];
  for (let t = from; t < to; t++) {
    const p = [at(b, t, 0), at(b, t, 1), at(b, t, 2)] as const;
    const mids: V3[] = [[0, 1, 2].map((c) => (p[0][c]! + p[1][c]! + p[2][c]!) / 3) as V3];
    if (q && q.kind !== 'plane') {
      for (let i = 0; i < 3; i++) mids.push([0, 1, 2].map((c) => (p[i]![c]! + p[(i + 1) % 3]![c]!) / 2) as V3);
      for (const x of mids) sag = Math.max(sag, Math.abs(offQuadric(q, x).d));
      side += dot(offQuadric(q, mids[0]!).n, normalAt(b, t)) * b.A[t]!;
    } else if (!q && b.VN)
      // 식이 없으면 양 끝 법선이 꺾인 만큼에서: 활꼴의 높이 = 길이 × 꺾인 각 ÷ 8
      for (let i = 0; i < 3; i++) {
        const [u, v] = [b.I[t * 3 + i]! * 3, b.I[t * 3 + ((i + 1) % 3)]! * 3];
        const c = b.VN[u]! * b.VN[v]! + b.VN[u + 1]! * b.VN[v + 1]! + b.VN[u + 2]! * b.VN[v + 2]!;
        sag = Math.max(sag, (len(sub(p[i]!, p[(i + 1) % 3]!)) * Math.acos(Math.min(1, Math.max(-1, c)))) / 8);
      }
  }
  b.sag[f] = sag;
  b.out[f] = side < 0 ? -1 : 1;
}

/** 삼각형 t 위의 점 p(무게중심 좌표 l)를 곡면으로 옮긴 자리와 바깥 단위 법선 */
export function onFace(b: Body, t: number, l: readonly [number, number, number]): { p: V3; n: V3 } {
  const [a, c, d] = [at(b, t, 0), at(b, t, 1), at(b, t, 2)];
  const p: V3 = [a[0] * l[0] + c[0] * l[1] + d[0] * l[2], a[1] * l[0] + c[1] * l[1] + d[1] * l[2], a[2] * l[0] + c[2] * l[1] + d[2] * l[2]];
  const f = b.F[t]!;
  const q = b.q[f];
  if (q) {
    if (q.kind === 'plane') return { p, n: q.a };
    const o = offQuadric(q, p);
    return { p: [p[0] - o.d * o.n[0], p[1] - o.d * o.n[1], p[2] - o.d * o.n[2]], n: scale(o.n, b.out[f]!) };
  }
  if (b.VN) {
    const n: V3 = [0, 0, 0];
    for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) n[k] = n[k]! + b.VN[b.I[t * 3 + i]! * 3 + k]! * l[i]!;
    const u = normalize(n);
    if (len(u) > 0) return { p, n: u };
  }
  return { p, n: normalAt(b, t) };
}

/** 빛이 닿은 것: 빛을 따라 잰 거리와 삼각형 */
export interface Meet {
  s: number;
  t: number;
}
/** 나무를 내려가며 쓰는 자리(함수마다 하나 — 서로를 부르지만 제 자신은 부르지 않는다) */
export const deep = (): { i: Int32Array; s: Float64Array } => ({ i: new Int32Array(256), s: new Float64Array(256) });
const SHOT = deep();
const NEAR = deep();
/** p에서 d(단위)로 쏜 빛이 from보다 멀리, 가장 먼저 뚫는 삼각형. way 1이면 안에서 바깥으로 나가는 것만, −1이면 들어오는 것만 */
export function shoot(b: Body, p: V3, d: V3, from: number, way: 1 | -1, most = Infinity): Meet | null {
  const { box, node, order } = b.few;
  const { X, I, N } = b;
  const e = 1e-6 * b.size;
  const [p0, p1, p2] = p;
  const [d0, d1, d2] = d;
  const [i0, i1, i2] = [1 / d0, 1 / d1, 1 / d2];
  let best = most;
  let hit = -1;
  /** 마디의 상자에 드는 거리(만나지 않으면 Infinity) */
  const near = (i: number): number => {
    const o = i * 6;
    let lo = from;
    let hi = best;
    let l = box[o]! - e - p0;
    let h = box[o + 3]! + e - p0;
    if (d0 === 0) {
      if (l > 0 || h < 0) return Infinity;
    } else {
      l *= i0;
      h *= i0;
      if (l > h) [l, h] = [h, l];
      if (l > lo) lo = l;
      if (h < hi) hi = h;
    }
    l = box[o + 1]! - e - p1;
    h = box[o + 4]! + e - p1;
    if (d1 === 0) {
      if (l > 0 || h < 0) return Infinity;
    } else {
      l *= i1;
      h *= i1;
      if (l > h) [l, h] = [h, l];
      if (l > lo) lo = l;
      if (h < hi) hi = h;
    }
    l = box[o + 2]! - e - p2;
    h = box[o + 5]! + e - p2;
    if (d2 === 0) {
      if (l > 0 || h < 0) return Infinity;
    } else {
      l *= i2;
      h *= i2;
      if (l > h) [l, h] = [h, l];
      if (l > lo) lo = l;
      if (h < hi) hi = h;
    }
    return lo <= hi ? lo : Infinity;
  };
  const meet = (t: number): boolean => {
    const c = d0 * N[t * 3]! + d1 * N[t * 3 + 1]! + d2 * N[t * 3 + 2]!;
    if (!(c * way > 1e-9)) return false;
    const u = I[t * 3]! * 3;
    const s = ((X[u]! - p0) * N[t * 3]! + (X[u + 1]! - p1) * N[t * 3 + 1]! + (X[u + 2]! - p2) * N[t * 3 + 2]!) / c;
    if (s > from && s < best && inside(b, t, p0 + d0 * s, p1 + d1 * s, p2 + d2 * s)) {
      best = s;
      hit = t;
    }
    return false;
  };
  // 큰 평면은 닿는 자리의 칸만 본다(구멍이 많은 판의 길고 가는 삼각형은 상자가 서로 겹쳐, 나무로는 수백 마디를 들른다)
  for (const B of b.boards) {
    const { a, o } = b.q[B.g]!;
    const c = d0 * a[0] + d1 * a[1] + d2 * a[2];
    if (!(c * way > 1e-9)) continue;
    const s = ((o[0] - p0) * a[0] + (o[1] - p1) * a[1] + (o[2] - p2) * a[2]) / c;
    // 꼭짓점이 평면에서 벗어난 만큼 비스듬한 빛은 옆으로 더 어긋난다
    const m = e + (2 * B.dev) / (c * way);
    if (s < from - m || s > best + m) continue;
    around(B, addScaled(p, d, s), m, meet);
  }
  const { i: at, s: far } = SHOT;
  let top = 0;
  at[0] = 0;
  far[0] = order.length ? near(0) : Infinity;
  while (top >= 0) {
    const s0 = far[top]!;
    const i = at[top--]!;
    if (!(s0 < best) && s0 !== from) continue;
    const a = node[i * 2]!;
    const n = node[i * 2 + 1]!;
    if (n) {
      for (let j = a; j < a + n; j++) meet(order[j]!);
    } else if (a !== 0xffffffff) {
      const x = near(a);
      const y = near(a + 1);
      if (x < y) {
        if (y < Infinity) {
          at[++top] = a + 1;
          far[top] = y;
        }
        at[++top] = a;
        far[top] = x;
      } else {
        if (x < Infinity) {
          at[++top] = a;
          far[top] = x;
        }
        if (y < Infinity) {
          at[++top] = a + 1;
          far[top] = y;
        }
      }
    }
  }
  return hit < 0 ? null : { s: best, t: hit };
}
/** 겉의 자리 p(법선 n)가 제 살에 가리지 않고 보이는 쪽(그 자리에서 눈으로 가는 단위 방향). 비스듬한 쪽부터 보고, 같은 만큼 비스듬하면 위(+Z)에 가까운 쪽. 모두 가리면 n */
export function openView(b: Body, p: V3, n: V3): V3 {
  const x = normalize(cross(n, Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
  const y = cross(n, x);
  const from = addScaled(p, n, 1e-4 * b.size);
  for (const tilt of [35, 50, 20, 62, 72, 80, 5]) {
    const [c, s] = [Math.cos((tilt * Math.PI) / 180), Math.sin((tilt * Math.PI) / 180)];
    const ring = Array.from({ length: 16 }, (_, i): V3 => {
      const [u, v] = [s * Math.cos((i * Math.PI) / 8), s * Math.sin((i * Math.PI) / 8)];
      return [n[0] * c + x[0] * u + y[0] * v, n[1] * c + x[1] * u + y[1] * v, n[2] * c + x[2] * u + y[2] * v];
    });
    const best = ring.filter((d) => !shoot(b, from, d, 0, -1)).sort((d, e) => e[2] - d[2])[0];
    if (best) return best;
  }
  return n;
}
/** 삼각형의 평면 위 점이 그 안인지(이웃한 삼각형 사이로 새지 않게 변에서 아주 조금 넉넉히) */
function inside({ X, I, N, A }: Body, t: number, x: number, y: number, z: number): boolean {
  const slack = -2e-9 * A[t]!;
  for (let i = 0; i < 3; i++) {
    const u = I[t * 3 + i]! * 3;
    const v = I[t * 3 + (i === 2 ? 0 : i + 1)]! * 3;
    const e0 = X[v]! - X[u]!;
    const e1 = X[v + 1]! - X[u + 1]!;
    const e2 = X[v + 2]! - X[u + 2]!;
    const w0 = x - X[u]!;
    const w1 = y - X[u + 1]!;
    const w2 = z - X[u + 2]!;
    if ((e1 * w2 - e2 * w1) * N[t * 3]! + (e2 * w0 - e0 * w2) * N[t * 3 + 1]! + (e0 * w1 - e1 * w0) * N[t * 3 + 2]! < slack) return false;
  }
  return true;
}

/** 마디 i에 든 삼각형의 방향과 n의 곱은 이보다 작을 수 없다 */
export const leastWay = ({ ways }: Wood, i: number, n: V3): number => {
  const o = i * 6;
  return n[0] * (n[0] > 0 ? ways[o]! : ways[o + 3]!) + n[1] * (n[1] > 0 ? ways[o + 1]! : ways[o + 4]!) + n[2] * (n[2] > 0 ? ways[o + 2]! : ways[o + 5]!) - 1e-6;
};

/** p에서 면 g가 놓인 평면까지의 거리(평면이 아니면 0) */
export function planeGap(b: Body, g: number, p: V3): number {
  const q = b.q[g];
  return q && q.kind === 'plane' ? Math.abs(dot(sub(p, q.o), q.a)) : 0;
}
/** p에서 r 안에 겉이 있는지(group을 주면 그 곡면의 것만) */
export function lies(b: Body, p: V3, r: number, group = -1): boolean {
  const B = group < 0 ? undefined : b.boards[b.boardOf[group]!];
  if (B) return planeGap(b, group, p) <= r + B.dev + 1e-6 * b.size && around(B, p, r, (t) => dist(closestPtTri(p, ...corners3(b, t)), p) <= r);
  // 큰 평면은 그 자리의 칸만 보고(605차 — 구멍이 많은 판의 부챗살 같은 삼각형을 모두 들렀다), 바둑판에 없는 것은 빛 쏘기의 나무에 모두 있다
  if (group < 0 && b.boards.some((q) => planeGap(b, q.g, p) <= r + q.dev + 1e-6 * b.size && around(q, p, r, (t) => dist(closestPtTri(p, ...corners3(b, t)), p) <= r))) return true;
  return within(b, p, r, group);
}
function within(b: Body, p: V3, r: number, group: number): boolean {
  const { box, node, order } = b.few;
  const { i: at } = NEAR;
  const e = r + 1e-6 * b.size;
  let top = order.length ? 0 : -1;
  at[0] = 0;
  while (top >= 0) {
    const i = at[top--]!;
    const o = i * 6;
    if (box[o]! > p[0] + e || box[o + 1]! > p[1] + e || box[o + 2]! > p[2] + e || box[o + 3]! < p[0] - e || box[o + 4]! < p[1] - e || box[o + 5]! < p[2] - e) continue;
    const a = node[i * 2]!;
    const n = node[i * 2 + 1]!;
    if (n) {
      for (let j = a; j < a + n; j++) if ((group < 0 || b.same[b.F[order[j]!]!] === group) && dist(closestPtTri(p, ...corners3(b, order[j]!)), p) <= r) return true;
    } else if (a !== 0xffffffff) {
      at[++top] = a;
      at[++top] = a + 1;
    }
  }
  return false;
}

// ───────────────────────── 칸 ─────────────────────────

export type L3 = [number, number, number];
/** 삼각형을 나눈 조각: 삼각형 번호와 꼭짓점 셋의 무게중심 좌표, 가린 종류 */
export interface Facet {
  t: number;
  c: [L3, L3, L3];
  kind: number;
}
export const MID: L3 = [1 / 3, 1 / 3, 1 / 3];
/** 꼭짓점 곁을 잴 때 안으로 들이는 몫 */
export const NUDGE = 1e-4;
export const WHOLE = (): [L3, L3, L3] => [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
export const mix = (c: readonly [L3, L3, L3], w: L3): L3 => [0, 1, 2].map((i) => c[0][i]! * w[0] + c[1][i]! * w[1] + c[2][i]! * w[2]) as L3;
export const middle = (x: Pick<Facet, 'c'>): L3 => mix(x.c, MID);
export const corners3 = (b: Body, t: number): [V3, V3, V3] => [at(b, t, 0), at(b, t, 1), at(b, t, 2)];
/** 칸의 세 꼭짓점 */
export const poly = (b: Body, x: Pick<Facet, 't' | 'c'>): [V3, V3, V3] => {
  const p = corners3(b, x.t);
  return x.c.map((l) => [0, 1, 2].map((k) => p[0][k]! * l[0] + p[1][k]! * l[1] + p[2][k]! * l[2])) as [V3, V3, V3];
};
/** 가장 긴 변(번호와 길이) */
export function longest(p: readonly [V3, V3, V3]): [number, number] {
  const l = [dist(p[0], p[1]), dist(p[1], p[2]), dist(p[2], p[0])];
  const i = l[0]! >= l[1]! && l[0]! >= l[2]! ? 0 : l[1]! >= l[2]! ? 1 : 2;
  return [i, l[i]!];
}
/** 가장 긴 변의 가운데에서 둘로 */
export function halves<T extends Facet>(b: Body, x: T): [T, T] {
  const [i] = longest(poly(b, x));
  const [p, q, r] = [x.c[i]!, x.c[(i + 1) % 3]!, x.c[(i + 2) % 3]!];
  const m = p.map((v, k) => (v + q[k]!) / 2) as L3;
  return [{ ...x, c: [p, m, r] }, { ...x, c: [m, q, r] }];
}
/** 삼각형 위 점의 무게중심 좌표(변에서 NUDGE만큼 들인다) */
export function weights(b: Body, t: number, x: V3): L3 {
  const p = corners3(b, t);
  const n = normalAt(b, t);
  const l = [0, 1, 2].map((i) => Math.max(NUDGE, dot(cross(sub(p[(i + 2) % 3]!, p[(i + 1) % 3]!), sub(x, p[(i + 1) % 3]!)), n) / (2 * b.A[t]!)));
  const s = l[0]! + l[1]! + l[2]!;
  return l.map((v) => v / s) as L3;
}

/** 칠할 것: 삼각형마다 종류(255면 나눔)와, 나눈 칸들의 삼각형 · 꼭짓점([무게중심 좌표 아홉]씩) · 종류 */
export interface Paint {
  kind: Uint8Array;
  tri: Uint32Array;
  corner: Float32Array;
  part: Uint8Array;
}
/** 칸들을 칠할 것으로(한 삼각형의 칸이 모두 같으면 삼각형째). 무게중심 좌표는 받은 그물의 꼭짓점 차례로 낸다 */
export function painted(b: Body, cells: readonly Facet[]): Paint {
  const nt = b.A.length;
  const kind = new Uint8Array(nt);
  const seen = new Uint8Array(nt);
  for (const { t, kind: k } of cells) {
    if (seen[t] && kind[t] !== k) kind[t] = 255;
    else if (!seen[t]) kind[t] = k;
    seen[t] = 1;
  }
  const parts = cells.filter((x) => kind[x.t] === 255);
  const corner = new Float32Array(parts.length * 9);
  parts.forEach((x, i) => x.c.forEach((l, j) => corner.set(b.flip ? [l[0], l[2], l[1]] : l, i * 9 + j * 3)));
  return { kind, tri: Uint32Array.from(parts, (x) => x.t), corner, part: Uint8Array.from(parts, (x) => x.kind) };
}
