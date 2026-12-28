/**
 * 582차: 조립한 방향으로 떼기(unmake.ts)의 눈 — 부품을 한 방향에서 보아, 그쪽으로 곧게 옮기면 다른 부품에 걸리는지와 맞닿은 넓이를 잰다(순수, DOM 없음 — 검사 워커).
 *
 * - 걸리는지는 삼각형으로 꼭 맞게 본다: 옮기는 부품에서 앞을 보는 삼각형과 상대에서 뒤를 보는 삼각형이 겹쳐 보이고, 상대의 것이 더 앞이면(닿아 있어도) 걸린다.
 *   옆으로 스치는 벽은 앞도 뒤도 아니라 구멍에 꼭 맞은 축은 그 축으로 걸리지 않는다
 * - 둥근 면을 나눈 현의 틈은 가늘다. 겹친 자리에 반지름 fine의 동그라미가 들지 않으면 걸린 것이 아니다(지름이 같은 구멍과 축에서 서로 엇갈린 각)
 * - 처음부터 파고든 것(암나사를 골지름으로 그린 구멍에 든 볼트)은 파고든 깊이만큼 너그러이 본다: 옆으로는 막히고 축으로는 빠진다. 구멍 없이 박힌 것은 가장 짧게 나오는 쪽으로만 빠진다
 * - 같은 형상을 같은 자세로 여러 자리에 놓았으면 본 것을 나눠 쓴다
 * - 616차(부품을 빼는 차례 pullout.ts): 옆으로 조금 비켜 놓고도 걸리는지(crowds), 어디에 얹혀 있고 얼마나 떨어지는지(rests), 처음부터 그만큼 가까운지(close), 부품의 가운데(middle)
 *
 * 일의 양: 형상 × 자세 × 보는 방향마다 삼각형을 한 번 비추고 상자 나무를 짓는다. 짝마다 적은 쪽의 삼각형 × 나무에서 겹치는 것, 걸리는 데를 찾으면 거기서 그친다
 */
import { shapeKind } from '../facekind';
import type { InterferenceMesh } from './interference';
import { between, type Flat, flatten } from './movenear';
import { Boxes } from './project';

export type V3 = [number, number, number];
/** 그물 하나: 간섭 검사에 보내는 꼴 그대로(면 표에 like 칸이 있으면 그 종류로 읽는다) */
export type Piece = Omit<InterferenceMesh, 'id' | 'faces'> & { faces?: NonNullable<InterferenceMesh['faces']> & { like?: Uint8Array } };

export const dot = (a: ArrayLike<number>, b: ArrayLike<number>): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const cross = (a: ArrayLike<number>, b: ArrayLike<number>): V3 => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
const len = (a: ArrayLike<number>): number => Math.hypot(a[0]!, a[1]!, a[2]!);
const unit = (a: V3): V3 => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
/** 행렬(열 우선 9칸)로 벡터를 돌린다 */
const turn = (m: readonly number[], v: ArrayLike<number>): V3 => [0, 1, 2].map((k) => m[k]! * v[0]! + m[k + 3]! * v[1]! + m[k + 6]! * v[2]!) as V3;

/** 같은 방향으로 볼 각(라디안). 긴 축에서는 이만큼 틀어도 벽에 닿으므로 작게 */
const SAME = 1e-4;
/** 옆으로 스치는 벽으로 볼 기울기 */
const WALL = 1e-3;
/** 부품 하나에서 보는 방향의 수와, 그 부품의 넓이에서 적어도 이만큼은 그쪽이라야 */
const WAYS = 8;
const SHARE = 0.02;
/** 현의 틈을 재지 못하는 곡면: 형상 크기의 이 몫 */
const ROUGH = 3e-4;

/** 형상 하나(제 틀): 넓은 면이 보는 쪽과 둥근 면의 축(넓이째), 축들의 자리, 겉넓이, 둥근 면을 나눈 현의 깊이 */
interface Shape {
  p: ArrayLike<number>;
  at: ArrayLike<number> | null;
  tris: number;
  dirs: { n: V3; area: number }[];
  axes: { o: V3; a: V3; area: number }[];
  area: number;
  sag: number;
  /** 부피의 부호: 삼각형이 바깥을 보게. 닫히지 않은 것은 0(앞뒤가 없다) */
  sign: number;
}
/** 한 방향에서 본 형상: 삼각형마다 (가로, 세로, 깊이) 셋과, 앞 · 뒤를 보는 것들의 상자 나무 */
interface View {
  q: Float64Array;
  /** 가장 큰 좌표 */
  far: number;
  front: Side;
  back: Side;
}
interface Side {
  tris: Int32Array;
  tree: Boxes;
  /** 삼각형마다 깊이의 처음과 끝 */
  from: Float64Array;
  to: Float64Array;
}
/** 축 둘레의 고리 하나(rings) */
interface Ring {
  x: number;
  y: number;
  z: number;
  in: number;
  out: number;
  up: boolean;
}
/** 옆으로 비켜 놓는 만큼(그 틀의 가로 · 세로) */
export type Aside = readonly [number, number];
/** 놓인 부품 하나 */
export interface Atom {
  meshes: number[];
  /** 보는 방향의 번호와 그 넓이(넓은 것부터) */
  ways: [way: number, area: number][];
  area: number;
  /** 가장 얇은 쪽과, 상자의 부피(가장 작게 잰 것) */
  thin: number;
  vol: number;
  sag: number;
}
export interface Box {
  lo: V3;
  hi: V3;
}
/** 두 부품의 사이 */
export interface Tie {
  /** 이보다 가늘게 걸리는 것은 걸린 것이 아니다 */
  fine: number;
  /** 이만큼은 이미 지나쳐 있어도 앞에 있는 것으로 본다 */
  slack: number;
  /** 처음부터 파고들었다 */
  bite?: true;
  /** 구멍 없이 박혀 있다: 나올 수 있는 방향들(작은 것이 둥글면 그 축뿐)과, 그 가운데 가장 짧게 나오는 거리 */
  deep?: { ways: number[]; go: number };
}

const point = (s: Shape, t: number, c: number): number => (s.at ? s.at[t * 3 + c]! : t * 3 + c) * 3;

function shapeOf({ positions: p, indices, faces: f, closed }: Piece): Shape {
  const tris = Math.floor((indices ? indices.length : p.length / 3) / 3);
  const s: Shape = { p, at: indices ?? null, tris, dirs: [], axes: [], area: 0, sag: 0, sign: 0 };
  const [lo, hi]: [V3, V3] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  for (let i = 0; i < p.length; i++) {
    lo[i % 3] = Math.min(lo[i % 3]!, p[i]!);
    hi[i % 3] = Math.max(hi[i % 3]!, p[i]!);
  }
  const size = tris ? len([hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]]) : 0;
  const mid = lo.map((v, k) => (v + hi[k]!) / 2) as V3;
  const bins = new Map<string, { n: V3; area: number }>();
  let volume = 0;
  /** 삼각형의 (넓이 × 2) 벡터 */
  const normal = (t: number): V3 => {
    const [a, b, c] = [point(s, t, 0), point(s, t, 1), point(s, t, 2)];
    return cross([p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!], [p[c]! - p[a]!, p[c + 1]! - p[a + 1]!, p[c + 2]! - p[a + 2]!]);
  };
  /** 방향을 모은다: 부호 없이, 가장 큰 칸이 + */
  const put = (v: V3, area: number): void => {
    const n = unit(v);
    const big = Math.abs(n[0]) > 0.5 ? 0 : Math.abs(n[1]) > 0.5 ? 1 : 2;
    const k = n[big]! < 0 ? -1 : 1;
    const key = n.map((x) => Math.round(200 * k * x)).join();
    const b = bins.get(key) ?? { n: [0, 0, 0], area: 0 };
    bins.set(key, b);
    for (let c = 0; c < 3; c++) b.n[c]! += k * n[c]! * area;
    b.area += area;
  };
  for (let f0 = 0, n = f ? f.kinds.length : 1; f0 < n; f0++) {
    const [from, to] = f ? [f.triStart[f0]!, Math.min(tris, f.triStart[f0 + 1]!)] : [0, tris];
    if (to <= from) continue;
    const kind = f ? shapeKind(f, f0, f.names) : '';
    const q = f?.params.subarray(f0 * 8, f0 * 8 + 8);
    const axis = kind === 'cylinder' || kind === 'cone' || kind === 'torus' ? unit([q![2]!, q![3]!, q![4]!]) : null;
    const sum: V3 = [0, 0, 0];
    let own = 0;
    for (let t = from; t < to; t++) {
      const v = normal(t);
      const area = len(v) / 2;
      const a = point(s, t, 0);
      volume += dot(v, [p[a]! - mid[0], p[a + 1]! - mid[1], p[a + 2]! - mid[2]]);
      own += area;
      for (let c = 0; c < 3; c++) sum[c]! += v[c]!;
      if (kind === 'plane' || axis) {
        if (axis && kind !== 'torus')
          for (let c = 0; c < 3; c++) {
            // 원기둥 · 원뿔을 나눈 변의 가운데가 양 끝보다 얼마나 안쪽인지
            const [i, j] = [point(s, t, c), point(s, t, (c + 1) % 3)];
            const out = (x: number, y: number, z: number): number => len(cross([x - q![5]!, y - q![6]!, z - q![7]!], axis));
            s.sag = Math.max(s.sag, (out(p[i]!, p[i + 1]!, p[i + 2]!) + out(p[j]!, p[j + 1]!, p[j + 2]!)) / 2 - out((p[i]! + p[j]!) / 2, (p[i + 1]! + p[j + 1]!) / 2, (p[i + 2]! + p[j + 2]!) / 2));
          }
      } else if (area > 0) put(v, area);
    }
    s.area += own;
    if (kind === 'plane' && len(sum)) put(sum, own);
    else if (axis) {
      put(axis, own);
      s.axes.push({ o: [q![5]!, q![6]!, q![7]!], a: axis, area: own });
    }
    if (kind !== 'plane' && kind !== 'cylinder' && kind !== 'cone' && f) s.sag = Math.max(s.sag, ROUGH * size);
  }
  if (!f && tris > 12) s.sag = ROUGH * size;
  s.sign = closed ? Math.sign(volume) : 0;
  for (const b of [...bins.values()].sort((x, y) => y.area - x.area).slice(0, 64)) {
    const n = unit(b.n);
    const same = s.dirs.find((d) => len(cross(d.n, n)) < SAME);
    if (same) same.area += b.area;
    else s.dirs.push({ n, area: b.area });
  }
  s.dirs = s.dirs.sort((x, y) => y.area - x.area).filter((d, i) => i < WAYS && d.area > SHARE * s.area);
  return s;
}

/** 겹친 다각형을 담는 자리(가로, 세로, 상대가 앞선 거리) */
const POLY = [new Float64Array(64), new Float64Array(64)] as const;
/** 삼각형의 평면에서 (x, y)의 깊이를 내는 세 값 */
const PLANE = [new Float64Array(3), new Float64Array(3)] as const;

export class Seen {
  /** 온 조립에서 넓은 면과 축이 보는 쪽들(넓은 것부터) */
  private readonly wide: V3[];
  /** 보는 방향마다의 틀: 가로 · 세로 · 깊이(그 방향) */
  readonly frames: [V3, V3, V3][] = [];
  readonly atoms: Atom[];
  private readonly shapes: Shape[] = [];
  private readonly shapeOf: number[] = [];
  private readonly turns: number[][] = [];
  private readonly turnOf: number[] = [];
  /** 그물의 자리(첫 그물에서 잰 것) */
  private readonly seat: V3[] = [];
  private readonly views = new Map<string, View>();
  private readonly spots = new Map<string, Box>();
  private readonly boxes = new Map<number, Box>();
  private readonly cells = new Map<string, number[]>();
  private readonly ties = new Map<number, Tie>();
  private readonly steps = new Map<string, Ring[]>();
  private readonly bars = new Map<string, boolean>();
  /** 살 속에 들었는지 볼 때의 방향: 어느 면과도 나란하지 않게 */
  private readonly skew: number;

  constructor(
    readonly pieces: readonly Piece[],
    atoms: readonly (readonly number[])[],
  ) {
    const [shapes, turns] = [new Map<ArrayLike<number>, number>(), new Map<string, number>()];
    let ref: V3 | null = null;
    for (const m of pieces) {
      let s = shapes.get(m.positions);
      if (s === undefined) shapes.set(m.positions, (s = this.shapes.push(shapeOf(m)) - 1));
      this.shapeOf.push(s);
      const M = m.matrix;
      const r = M ? [0, 1, 2, 4, 5, 6, 8, 9, 10].map((k) => M[k]!) : [1, 0, 0, 0, 1, 0, 0, 0, 1];
      const key = r.map((v) => Math.round(v * 1e9)).join();
      let t = turns.get(key);
      if (t === undefined) turns.set(key, (t = this.turns.push(r) - 1));
      this.turnOf.push(t);
      const at = turn(r, m.origin ?? [0, 0, 0]).map((v, k) => v + (M ? M[12 + k]! : 0)) as V3;
      ref ??= at;
      this.seat.push(at.map((v, k) => v - ref![k]!) as V3);
    }
    // 온 조립에서 넓은 쪽부터 번호를 매긴다
    const kinds = new Map<string, { n: V3; area: number; way: number }[]>();
    const all = new Map<string, { n: V3; area: number }>();
    pieces.forEach((_, i) => {
      const id = `${this.shapeOf[i]},${this.turnOf[i]}`;
      let l = kinds.get(id);
      if (!l)
        kinds.set(
          id,
          (l = this.shapes[this.shapeOf[i]!]!.dirs.map((d) => {
            const v = turn(this.turns[this.turnOf[i]!]!, d.n);
            return { n: unit(v), area: d.area * dot(v, v), way: -1 };
          })),
        );
      for (const { n, area } of l) {
        const key = n.map((v) => Math.round(Math.abs(v) * 500)).join();
        const had = all.get(key);
        if (had) had.area += area;
        else all.set(key, { n, area });
      }
    });
    this.wide = [...all.values()].sort((x, y) => y.area - x.area).slice(0, 24).map((x) => x.n);
    for (const n of this.wide) this.way(n);
    if (!this.frames.length) this.way([0, 0, 1]);
    this.skew = this.frames.push(frameOf(unit([0.5377, 0.6183, 0.5732]), [])) - 1;
    for (const l of kinds.values()) for (const x of l) x.way = this.way(x.n);
    this.atoms = atoms.map((meshes): Atom => {
      const ways = new Map<number, number>();
      for (const i of meshes) for (const { way, area } of kinds.get(`${this.shapeOf[i]},${this.turnOf[i]}`)!) ways.set(way, (ways.get(way) ?? 0) + area);
      return { meshes: [...meshes], ways: [...ways].sort((x, y) => y[1] - x[1]).slice(0, WAYS), area: 0, thin: Infinity, vol: Infinity, sag: 0 };
    });
    this.atoms.forEach((a, i) => {
      for (const m of a.meshes) {
        const s = this.shapes[this.shapeOf[m]!]!;
        a.area += s.area;
        a.sag = Math.max(a.sag, s.sag);
      }
      for (const k of [...a.ways.slice(0, 3).map(([w]) => w), 0]) {
        const { lo, hi } = this.box(i, k);
        const [x, y, z] = [0, 1, 2].map((c) => hi[c]! - lo[c]!) as V3;
        a.thin = Math.min(a.thin, x, y, z);
        a.vol = Math.min(a.vol, x * y * z);
      }
    });
  }

  /** 방향의 번호(부호는 보지 않는다). 처음 보는 것이면 새로 */
  way(n: V3): number {
    const near = (v: V3): number[] => v.map((x) => Math.round(x * 1000));
    const big = Math.abs(n[0]) > 0.5 ? 0 : Math.abs(n[1]) > 0.5 ? 1 : 2;
    const up = n[big]! < 0 ? (n.map((v) => -v) as V3) : n;
    const [a, b, c] = near(up) as V3;
    for (let i = -1; i < 2; i++)
      for (let j = -1; j < 2; j++)
        for (let k = -1; k < 2; k++) for (const w of this.cells.get(`${a + i},${b + j},${c + k}`) ?? []) if (len(cross(this.frames[w]![2], up)) < SAME) return w;
    const w = this.frames.push(frameOf(up, this.wide)) - 1;
    const key = `${a},${b},${c}`;
    this.cells.set(key, [...(this.cells.get(key) ?? []), w]);
    return w;
  }

  /** 부품이 그 틀에서 차지하는 상자 */
  box(atom: number, way: number): Box {
    const key = atom * 65536 + way;
    let b = this.boxes.get(key);
    if (b) return b;
    this.boxes.set(key, (b = { lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] }));
    const f = this.frames[way]!;
    for (const i of this.atoms[atom]!.meshes) {
      const id = `${this.shapeOf[i]},${this.turnOf[i]},${way}`;
      let own = this.spots.get(id);
      if (!own) {
        this.spots.set(id, (own = { lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] }));
        const { p } = this.shapes[this.shapeOf[i]!]!;
        const e = this.local(i, way);
        for (let k = 0; k < p.length; k += 3)
          for (let c = 0; c < 3; c++) {
            const v = p[k]! * e[c]![0] + p[k + 1]! * e[c]![1] + p[k + 2]! * e[c]![2];
            if (v < own.lo[c]!) own.lo[c] = v;
            if (v > own.hi[c]!) own.hi[c] = v;
          }
      }
      for (let c = 0; c < 3; c++) {
        const by = dot(this.seat[i]!, f[c]!);
        b.lo[c] = Math.min(b.lo[c]!, own.lo[c]! + by);
        b.hi[c] = Math.max(b.hi[c]!, own.hi[c]! + by);
      }
    }
    return b;
  }

  /** 그 틀의 세 축을 그물의 제 틀에서 */
  private local(mesh: number, way: number): [V3, V3, V3] {
    const m = this.turns[this.turnOf[mesh]!]!;
    return this.frames[way]!.map((e) => [0, 1, 2].map((k) => m[k * 3]! * e[0] + m[k * 3 + 1]! * e[1] + m[k * 3 + 2]! * e[2]) as V3) as [V3, V3, V3];
  }

  private view(mesh: number, way: number): View {
    const key = `${this.shapeOf[mesh]},${this.turnOf[mesh]},${way}`;
    let v = this.views.get(key);
    if (v) return v;
    const s = this.shapes[this.shapeOf[mesh]!]!;
    const m = this.turns[this.turnOf[mesh]!]!;
    const e = this.local(mesh, way);
    const flip = s.sign * (dot(cross(m.slice(0, 3), m.slice(3, 6)), m.slice(6, 9)) < 0 ? -1 : 1);
    const q = new Float64Array(s.tris * 9);
    const [front, back]: number[][] = [[], []];
    for (let t = 0; t < s.tris; t++) {
      for (let c = 0; c < 3; c++) {
        const i = point(s, t, c);
        for (let k = 0; k < 3; k++) q[t * 9 + c * 3 + k] = s.p[i]! * e[k]![0] + s.p[i + 1]! * e[k]![1] + s.p[i + 2]! * e[k]![2];
      }
      const n = cross([q[t * 9 + 3]! - q[t * 9]!, q[t * 9 + 4]! - q[t * 9 + 1]!, q[t * 9 + 5]! - q[t * 9 + 2]!], [q[t * 9 + 6]! - q[t * 9]!, q[t * 9 + 7]! - q[t * 9 + 1]!, q[t * 9 + 8]! - q[t * 9 + 2]!]);
      if (Math.abs(n[2]) <= WALL * len(n)) continue;
      if (!flip || n[2] * flip > 0) front!.push(t);
      if (!flip || n[2] * flip < 0) back!.push(t);
    }
    const side = (l: number[]): Side => {
      const b = new Float32Array(l.length * 5);
      const [from, to] = [new Float64Array(l.length), new Float64Array(l.length)];
      l.forEach((t, i) => {
        from[i] = Math.min(q[t * 9 + 2]!, q[t * 9 + 5]!, q[t * 9 + 8]!);
        to[i] = Math.max(q[t * 9 + 2]!, q[t * 9 + 5]!, q[t * 9 + 8]!);
        for (let k = 0; k < 2; k++) {
          b[i * 5 + k] = Math.min(q[t * 9 + k]!, q[t * 9 + 3 + k]!, q[t * 9 + 6 + k]!);
          b[i * 5 + 2 + k] = Math.max(q[t * 9 + k]!, q[t * 9 + 3 + k]!, q[t * 9 + 6 + k]!);
        }
        b[i * 5 + 4] = to[i]!;
      });
      return { tris: Int32Array.from(l), tree: new Boxes(b), from, to };
    };
    this.views.set(key, (v = { q, far: q.reduce((m, x) => Math.max(m, Math.abs(x)), 0), front: side(front!), back: side(back!) }));
    return v;
  }

  /**
   * 겹쳐 보이는 삼각형들: a의 한쪽과 b의 한쪽에서, 상자가 겹치는 짝마다 visit(다각형의 점 수). 다각형은 POLY[0]에 (a에서 잰 가로, 세로, b의 깊이 − a의 깊이)로.
   * 깊이의 차가 [least, most] 안인 데만 남긴다. visit이 참을 돌려주면 그친다
   */
  private meet(a: number, sa: 'front' | 'back', b: number, sb: 'front' | 'back', way: number, [least, most]: readonly [number, number], visit: (n: number) => boolean | void, aside?: Aside): boolean {
    const [va, vb] = [this.view(a, way), this.view(b, way)];
    const by = this.gapOf(a, b, way, aside);
    const [A, B] = [va[sa], vb[sb]];
    const small = A.tris.length <= B.tris.length;
    const [loop, those] = small ? [A, B] : [B, A];
    const q = small ? va.q : vb.q;
    const [dx, dy, dz] = small ? [-by[0], -by[1], -by[2]] : by;
    // 상자 나무는 float32다
    const pad = 1e-6 * (Math.abs(dx) + Math.abs(dy) + Math.abs(dz) + va.far + vb.far);
    // 짝의 깊이 차(b − a)가 [least, most]에 들 수 있는, 상대 삼각형의 깊이
    const [under, over] = small ? [least, most] : [-most, -least];
    for (let o = 0; o < loop.tris.length; o++) {
      const t = loop.tris[o]!;
      const [low, high] = [loop.from[o]! + dz + under - pad, loop.to[o]! + dz + over + pad];
      const [x0, x1, x2, y0, y1, y2] = [q[t * 9]! + dx, q[t * 9 + 3]! + dx, q[t * 9 + 6]! + dx, q[t * 9 + 1]! + dy, q[t * 9 + 4]! + dy, q[t * 9 + 7]! + dy];
      // visit이 같은 나무에 다시 물을 수 있어 먼저 모은다
      const near: number[] = [];
      those.tree.query(Math.min(x0, x1, x2) - pad, Math.min(y0, y1, y2) - pad, Math.max(x0, x1, x2) + pad, Math.max(y0, y1, y2) + pad, low, (i) => void (those.from[i]! <= high && near.push(i)));
      for (const i of near) {
        const [ta, tb] = small ? [t, B.tris[i]!] : [A.tris[i]!, t];
        const n = overlap(va.q, ta * 9, vb.q, tb * 9, by, least, most);
        if (n > 2 && visit(n)) return true;
      }
    }
    return false;
  }

  /** 그 틀에서 b의 자리 − a의 자리. aside만큼 a를 옆으로 비켜 놓고 본다 */
  private gapOf(a: number, b: number, way: number, aside?: Aside): V3 {
    const by = this.frames[way]!.map((e) => dot(this.seat[b]!, e) - dot(this.seat[a]!, e)) as V3;
    return aside ? [by[0] - aside[0], by[1] - aside[1], by[2]] : by;
  }

  /** (x, y)에 겹친 a의 앞면 가운데 가장 뒤의 것과, b의 뒷면 가운데 가장 앞의 것(a의 틀). 없으면 ±Infinity */
  private through(mesh: number, side: 'front' | 'back', way: number, x: number, y: number, far: 1 | -1): number {
    const { q, [side]: s } = this.view(mesh, way);
    let best = -Infinity;
    s.tree.query(x, y, x, y, -Infinity, (i) => {
      const z = depth(q, s.tris[i]! * 9, x, y);
      if (z > -Infinity && z * far > best) best = z * far;
    });
    return best * far;
  }

  /**
   * a를 그 방향(+쪽)으로 곧게 밀면 b에 걸리는지. fine: 이보다 가는 것은 걸린 것이 아니다, slack: 이만큼은 이미 지나쳐 있어도 앞에 있는 것이다, lip: 이보다 좁은 턱은 지나간다
   */
  private hits(a: number, b: number, way: number, fine: number, slack: number, lip = 0, aside?: Aside): boolean {
    for (const i of this.atoms[a]!.meshes)
      for (const j of this.atoms[b]!.meshes) {
        const by = this.gapOf(i, j, way, aside);
        const tried = new Set<string>();
        if (this.meet(i, 'front', j, 'back', way, [-slack, Infinity], (n) => {
          const [area, round, x, y] = measure(n);
          if (area > fine * round) return true;
          const key = `${Math.floor(x / fine)},${Math.floor(y / fine)}`;
          if (tried.has(key)) return false;
          tried.add(key);
          // 작은 삼각형들이 이어진 넓은 자리인지: 둘레의 여덟 점에서도 걸리는지
          for (let k = 0; k < 8; k++) {
            const [u, v] = [x + fine * Math.cos((k * Math.PI) / 4 + 0.3), y + fine * Math.sin((k * Math.PI) / 4 + 0.3)];
            if (!(this.through(j, 'back', way, u - by[0], v - by[1], 1) + by[2] >= this.through(i, 'front', way, u, v, -1) - slack)) return false;
          }
          return true;
        }, aside)) return true;
        if (aside) continue;
        // 축이 같은 단과 턱은 반지름을 그대로 견준다: 0.5 mm짜리 턱이 현의 틈보다 얕을 수 있다
        const [A, B] = [this.rings(i, way), this.rings(j, way)];
        for (const r of A) for (const s of B) if (r.up && !s.up && s.z + by[2] >= r.z - slack && Math.hypot(s.x + by[0] - r.x, s.y + by[1] - r.y) < 1e-4 * r.out && Math.min(r.out, s.out) - Math.max(r.in, s.in) > Math.max(1e-3 * r.out, lip)) return true;
      }
    return false;
  }

  /** 그 방향을 보는 평면 가운데 축 둘레의 고리(끝면 · 턱): 가운데와 깊이, 안팎의 반지름. 꼭짓점은 원 위에 있어 현과 상관없이 맞다 */
  private rings(mesh: number, way: number): Ring[] {
    const key = `${this.shapeOf[mesh]},${this.turnOf[mesh]},${way}`;
    let l = this.steps.get(key);
    if (l) return l;
    this.steps.set(key, (l = []));
    const f = this.pieces[mesh]!.faces;
    const s = this.shapes[this.shapeOf[mesh]!]!;
    const m = this.turns[this.turnOf[mesh]!]!;
    const [, , d] = this.frames[way]!;
    const axes = s.axes.filter((x) => len(cross(unit(turn(m, x.a)), d)) < SAME);
    if (!f || !s.sign || !axes.length) return l;
    const e = this.local(mesh, way);
    for (let k = 0; k < f.kinds.length; k++) {
      if (shapeKind(f, k, f.names) !== 'plane' || f.triStart[k] === f.triStart[k + 1]) continue;
      const q = f.params.subarray(k * 8 + 2, k * 8 + 5);
      const n = turn(m, q);
      if (len(cross(unit(n), d)) > SAME) continue;
      const at: V3[] = [];
      for (let t = f.triStart[k]!; t < f.triStart[k + 1]!; t++)
        for (let c = 0; c < 3; c++) {
          const i = point(s, t, c);
          at.push(e.map((w) => s.p[i]! * w[0] + s.p[i + 1]! * w[1] + s.p[i + 2]! * w[2]) as V3);
        }
      // 고리의 축은 그 면의 가운데를 지난다
      const mid = [0, 1].map((c) => (at.reduce((a, p) => Math.min(a, p[c]!), Infinity) + at.reduce((a, p) => Math.max(a, p[c]!), -Infinity)) / 2);
      const wide = at.reduce((a, p) => Math.max(a, Math.abs(p[0] - mid[0]!)), 0);
      for (const x of axes) {
        const o = e.map((w) => dot(x.o, w)) as V3;
        if (Math.hypot(o[0] - mid[0]!, o[1] - mid[1]!) > 0.05 * wide) continue;
        const r = at.map((p) => Math.hypot(p[0] - o[0], p[1] - o[1]));
        const [lo, hi] = [r.reduce((a, b) => Math.min(a, b), Infinity), r.reduce((a, b) => Math.max(a, b), 0)];
        // 안쪽 원과 바깥 원의 점뿐이어야 고리다. 구멍이 없으면 바깥 원뿐이다
        const near = 1e-4 * hi;
        if (r.some((v) => v > lo + near && v < hi - near)) continue;
        const solid = hi - lo <= near;
        const [inner, outer] = solid ? [0, hi] : [lo, hi];
        l.push({ x: o[0], y: o[1], z: at[0]![2], in: inner, out: outer, up: dot(n, d) > 0 });
        break;
      }
    }
    return l;
  }

  /** a를 그 방향(+쪽)으로 곧게 밀어 b를 다 벗어나는 데 드는 거리(파고든 것까지 — 처음부터 벗어나 있으면 0) */
  private exit(a: number, b: number, way: number): number {
    let most = 0;
    for (const i of this.atoms[a]!.meshes)
      for (const j of this.atoms[b]!.meshes)
        this.meet(i, 'back', j, 'front', way, [0, Infinity], (n) => {
          const [area, round] = measure(n);
          if (area > 1e-9 * round) for (let k = 0; k < n; k++) most = Math.max(most, POLY[0][k * 3 + 2]!);
        });
    return most;
  }

  /** 점이 부품의 살 속인지(점은 부품들의 자리에서) */
  private inside(atom: number, p: V3): boolean {
    const [x, y, z] = this.frames[this.skew]!.map((e) => dot(p, e)) as V3;
    let [up, down] = [0, 0];
    for (const i of this.atoms[atom]!.meshes) {
      if (!this.shapes[this.shapeOf[i]!]!.sign) continue;
      const [a, b, c] = this.frames[this.skew]!.map((e) => dot(this.seat[i]!, e)) as V3;
      const v = this.view(i, this.skew);
      for (const s of [v.front, v.back])
        s.tree.query(x - a, y - b, x - a, y - b, -Infinity, (k) => {
          const h = depth(v.q, s.tris[k]! * 9, x - a, y - b);
          if (h > -Infinity) h + c > z ? up++ : down++;
        });
    }
    return up % 2 === 1 && down % 2 === 1;
  }

  /** a의 겉에서 고른 점들이 b의 살 속에 든 깊이(든 것이 없으면 0). 갑절씩 늘려 재므로 참값보다 갑절까지 클 수 있다 */
  private bite(a: number, b: number, from: number, most: number): number {
    let deep = 0;
    const [bl, bh] = [this.box(b, this.skew).lo, this.box(b, this.skew).hi];
    const f = this.frames[this.skew]!;
    for (const i of this.atoms[a]!.meshes) {
      const s = this.shapes[this.shapeOf[i]!]!;
      if (!s.sign) continue;
      const m = this.turns[this.turnOf[i]!]!;
      const flip = s.sign * (dot(cross(m.slice(0, 3), m.slice(3, 6)), m.slice(6, 9)) < 0 ? -1 : 1);
      // 상대의 상자에 든 삼각형들 가운데 고르게
      const v = this.view(i, this.skew);
      const [x, y, z] = f.map((e) => dot(this.seat[i]!, e)) as V3;
      const near: number[] = [];
      for (const { tris, tree } of [v.front, v.back]) tree.query(bl[0] - x, bl[1] - y, bh[0] - x, bh[1] - y, bl[2] - z, (k) => {
          near.push(tris[k]!);
        });
      const step = Math.max(1, Math.floor(near.length / 128));
      for (let k = 0; k < near.length; k += step) {
        const t = near[k]!;
        const [A, B, C] = [0, 1, 2].map((c) => {
          const k = point(s, t, c);
          const v = turn(m, [s.p[k]!, s.p[k + 1]!, s.p[k + 2]!]);
          return v.map((x, q) => x + this.seat[i]![q]!) as V3;
        }) as [V3, V3, V3];
        const c = A.map((v, k) => 0.35 * v + 0.33 * B[k]! + 0.32 * C[k]!) as V3;
        if (f.some((e, k) => dot(c, e) < bl[k]! || dot(c, e) > bh[k]!)) continue;
        const x = cross([B[0] - A[0], B[1] - A[1], B[2] - A[2]], [C[0] - A[0], C[1] - A[1], C[2] - A[2]]);
        // 실처럼 가는 삼각형은 어느 쪽을 보는지 믿을 수 없다
        if (len(x) < 0.1 * from * Math.max(len([B[0] - A[0], B[1] - A[1], B[2] - A[2]]), len([C[0] - A[0], C[1] - A[1], C[2] - A[2]]))) continue;
        const n = unit(x);
        const at = (d: number, e: V3 = n, side = 0): V3 => c.map((v, k) => v - flip * n[k]! * d + e[k]! * side) as V3;
        if (!this.inside(b, at(Math.max(from, deep)))) continue;
        // 현의 틈(꼭 맞은 축의 끝에서 구멍의 각진 살)에 든 점은 옆으로 조금만 비켜도 밖이다
        const e = unit(cross(n, Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
        if ([e, cross(n, e)].some((w) => [from, -from].some((side) => !this.inside(b, at(from, w, side))))) continue;
        for (let d = Math.max(from, deep); d <= most && this.inside(b, at(d)); d *= 2) deep = 2 * d;
      }
    }
    return deep;
  }

  /** 상자가 겹치는 짝만 부른다: 두 부품의 사이 */
  tie(a: number, b: number): Tie {
    const [x, y] = a < b ? [a, b] : [b, a];
    const key = x * this.atoms.length + y;
    let t = this.ties.get(key);
    if (t) return t;
    const [p, q] = [this.atoms[x]!, this.atoms[y]!];
    const thin = Math.min(p.thin, q.thin);
    const { lo, hi } = this.box(x, 0);
    const grain = 1e-6 * (len(lo) + len(hi));
    // 지름이 같은 두 원을 저마다 나눈 각 사이의 틈은 넓은 쪽 현의 깊이보다 넓지 않다
    const fine = 0.55 * Math.max(p.sag, q.sag) + 0.001 * thin + grain;
    this.ties.set(key, (t = { fine, slack: 1.1 * (p.sag + q.sag) + 2 * fine }));
    const boxes = [0, 1, 2].every((c) => Math.min(this.box(x, 0).hi[c]!, this.box(y, 0).hi[c]!) - Math.max(this.box(x, 0).lo[c]!, this.box(y, 0).lo[c]!) > fine);
    if (!boxes) return t;
    const deep = Math.max(this.bite(x, y, 1.5 * fine, thin / 4), this.bite(y, x, 1.5 * fine, thin / 4));
    if (!deep) return t;
    t.bite = true;
    const least = t.slack;
    t.slack = Math.max(least, deep);
    if (deep < thin / 4) return t;
    // 깊이 파고들었으면 파고든 데로 더 밀지 않는 쪽 가운데 가장 짧게 나오는 데로. 그런 쪽이 없으면 깊이를 보지 않고
    const round = this.roundOf(p.vol < q.vol ? x : y);
    const ways = round >= 0 ? [round] : [...new Set([...p.ways, ...q.ways].map(([w]) => w))];
    const out = (): number => ways.reduce((m, k) => [[x, y], [y, x]].reduce((n, [u, v]) => (this.hits(u!, v!, k, fine, t!.slack) ? n : Math.min(n, this.exit(u!, v!, k))), m), Infinity);
    let go = out();
    if (go === Infinity) {
      t.slack = least;
      go = out();
    }
    t.deep = { ways, go };
    return t;
  }

  /** 둥근 부품(볼트 · 핀 · 축)의 축이 난 방향. 둥근 면이 겉넓이의 셋에 하나가 못 되면 -1 */
  private roundOf(atom: number): number {
    const m = new Map<number, number>();
    for (const i of this.atoms[atom]!.meshes)
      for (const { a, area } of this.shapes[this.shapeOf[i]!]!.axes) {
        const w = this.way(unit(turn(this.turns[this.turnOf[i]!]!, a)));
        m.set(w, (m.get(w) ?? 0) + area);
      }
    const [w, area] = [...m].reduce((x, y) => (y[1] > x[1] ? y : x), [-1, 0]);
    return area > this.atoms[atom]!.area / 3 ? w : -1;
  }

  /** a를 그 방향의 +쪽(back이면 −쪽)으로 곧게 밀면 b에 걸리는지 */
  blocks(a: number, b: number, way: number, back: boolean): boolean {
    // −쪽으로 가는 것은 상대가 +쪽으로 가는 것과 같다
    const [u, v] = back ? [b, a] : [a, b];
    const [p, q] = [this.box(u, way), this.box(v, way)];
    if (q.hi[2] <= p.lo[2] || [0, 1].some((c) => Math.min(p.hi[c]!, q.hi[c]!) <= Math.max(p.lo[c]!, q.lo[c]!))) return false;
    const key = `${u},${v},${way}`;
    let got = this.bars.get(key);
    if (got === undefined) {
      const t = this.tie(u, v);
      got = [0, 1].some((c) => Math.min(p.hi[c]!, q.hi[c]!) - Math.max(p.lo[c]!, q.lo[c]!) <= 2 * t.fine) ? false : this.hits(u, v, way, t.fine, t.slack);
      if (!got && t.deep) got = !t.deep.ways.includes(way) || this.exit(u, v, way) > 1.02 * t.deep.go + t.slack;
      this.bars.set(key, got);
    }
    return got;
  }

  /** 걸리더라도 축이 같고 얕게 물린 것뿐인지(나사산 · 스냅 링): 반지름의 1/7보다 좁은 물림은 지나간다 */
  screwed(a: number, b: number, way: number, back: boolean): boolean {
    const [u, v] = back ? [b, a] : [a, b];
    const t = this.tie(u, v);
    const thin = Math.min(...[u, v].map((x) => {
      const { lo, hi } = this.box(x, way);
      return Math.min(hi[0] - lo[0], hi[1] - lo[1]) / 2;
    }));
    return this.coaxial(u, v, way, t.fine + 0.02 * thin) && !this.hits(u, v, way, Math.max(t.fine, 0.15 * thin), t.slack, 0.3 * thin);
  }

  /** a를 옆으로 aside만큼 비켜 놓고 그 방향의 +쪽(back이면 −쪽)으로 곧게 밀면 b에 걸리는지 */
  crowds(a: number, b: number, way: number, back: boolean, aside: Aside): boolean {
    const [u, v] = back ? [b, a] : [a, b];
    const by: Aside = back ? [-aside[0], -aside[1]] : aside;
    const [p, q] = [this.box(u, way), this.box(v, way)];
    if (q.hi[2] <= p.lo[2] || [0, 1].some((c) => Math.min(p.hi[c]! + by[c]!, q.hi[c]!) <= Math.max(p.lo[c]! + by[c]!, q.lo[c]!))) return false;
    const t = this.tie(u, v);
    return this.hits(u, v, way, t.fine, t.slack, 0, by);
  }

  /** a를 그 방향으로 놓으면 b까지 얼마나 가는지와, 그만큼(near 안)에서 닿는 자리들(그 틀의 가로 · 세로 — 모든 부품이 같은 원점). 만나지 않으면 null */
  rests(a: number, b: number, way: number, back: boolean, near: number): { gap: number; at: [number, number][] } | null {
    const [u, v] = back ? [b, a] : [a, b];
    const [p, q] = [this.box(u, way), this.box(v, way)];
    if (q.hi[2] <= p.lo[2] || [0, 1].some((c) => Math.min(p.hi[c]!, q.hi[c]!) <= Math.max(p.lo[c]!, q.lo[c]!))) return null;
    const t = this.tie(u, v);
    const got: [gap: number, x: number, y: number][] = [];
    for (const i of this.atoms[u]!.meshes)
      for (const j of this.atoms[v]!.meshes) {
        const [x0, y0] = this.frames[way]!.map((e) => dot(this.seat[i]!, e)) as V3;
        this.meet(i, 'front', j, 'back', way, [-t.slack, Infinity], (n) => {
          const [area, round] = measure(n);
          if (area <= t.fine * round) return;
          for (let k = 0; k < n; k++) got.push([Math.max(0, POLY[0][k * 3 + 2]!), POLY[0][k * 3]! + x0, POLY[0][k * 3 + 1]! + y0]);
        });
      }
    if (!got.length) return null;
    const gap = got.reduce((m, g) => Math.min(m, g[0]), Infinity);
    return { gap, at: got.flatMap(([g, x, y]) => (g <= gap + near ? [[x, y] as [number, number]] : [])) };
  }

  /**
   * 함께 옮기는 것들(list)을 그 방향으로 얼마나 빼야 others에게서 벗어나는지. 앞길(두른 상자)에 든 살과, 마주 보는 두 옆(좌우나 앞뒤)이 다 막힌 데의 끝까지다.
   * 한쪽만 닿은 것(얹혀 있던 바닥)은 치지 않는다. 옆은 폭의 반까지 떨어진 것을 막힌 것으로 본다
   */
  clears(list: readonly number[], others: Iterable<number>, way: number, back: boolean): number {
    const p: Box = { lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] };
    for (const a of list) for (let c = 0; c < 3; c++) [p.lo[c], p.hi[c]] = [Math.min(p.lo[c]!, this.box(a, way).lo[c]!), Math.max(p.hi[c]!, this.box(a, way).hi[c]!)];
    const s = back ? -1 : 1;
    const from = back ? -p.hi[2] : p.lo[2];
    const [x0, y0, x1, y1] = [p.lo[0], p.lo[1], p.hi[0], p.hi[1]];
    const wide = Math.min(x1 - x0, y1 - y0);
    const [pad, skin] = [0.5 * wide, 1e-3 * wide];
    /** 앞길 · 왼쪽 · 오른쪽 · 앞 · 뒤에서 가장 높은 데 */
    const zones = [[x0 + skin, y0 + skin, x1 - skin, y1 - skin], [x0 - pad, y0 + skin, x0 + skin, y1 - skin], [x1 - skin, y0 + skin, x1 + pad, y1 - skin], [x0 + skin, y0 - pad, x1 - skin, y0 + skin], [x0 + skin, y1 - skin, x1 - skin, y1 + pad]] as const;
    const top = zones.map(() => from);
    for (const b of others) {
      const q = this.box(b, way);
      if ((back ? -q.lo[2] : q.hi[2]) <= from || q.hi[0] <= x0 - pad || q.hi[1] <= y0 - pad || q.lo[0] >= x1 + pad || q.lo[1] >= y1 + pad) continue;
      for (const j of this.atoms[b]!.meshes) {
        const { q: Q } = this.view(j, way);
        const at = this.frames[way]!.map((e) => dot(this.seat[j]!, e)) as V3;
        for (let t = 0; t < Q.length; t += 9) {
          const high = Math.max(s * (Q[t + 2]! + at[2]), s * (Q[t + 5]! + at[2]), s * (Q[t + 8]! + at[2]));
          zones.forEach(([l, d, r, u], z) => {
            if (high <= top[z]!) return;
            for (let k = 0; k < 9; k++) POLY[0][k] = Q[t + k]! + at[k % 3]!;
            let n = 3;
            let k: 0 | 1 = 0;
            for (const [x, y, c] of [[1, 0, -l], [-1, 0, r], [0, 1, -d], [0, -1, u]] as const) {
              n = clip(k, n, x, y, 0, c);
              k = (1 - k) as 0 | 1;
              if (!n) return;
            }
            for (let i = 0; i < n; i++) top[z] = Math.max(top[z]!, s * POLY[k][i * 3 + 2]!);
          });
        }
      }
    }
    return Math.max(top[0]!, Math.min(top[1]!, top[2]!), Math.min(top[3]!, top[4]!)) - from;
  }

  private readonly flats = new Map<number, Flat[]>();
  /** 두 부품의 겉이 처음부터 far보다 가까운지 */
  close(a: number, b: number, far: number): boolean {
    const of = (atom: number): Flat[] => {
      let l = this.flats.get(atom);
      if (l) return l;
      this.flats.set(atom, (l = []));
      for (const i of this.atoms[atom]!.meshes) {
        const s = this.shapes[this.shapeOf[i]!]!;
        const m = this.turns[this.turnOf[i]!]!;
        for (let t = 0; t < s.tris; t++) l.push(flatten([0, 1, 2].map((c) => { const k = point(s, t, c); return turn(m, [s.p[k]!, s.p[k + 1]!, s.p[k + 2]!]).map((v, q) => v + this.seat[i]![q]!) as V3; })));
      }
      return l;
    };
    const boxOf = (f: Flat, c: number): [number, number] => [Math.min(f[c]!, f[c + 3]!, f[c + 6]!), Math.max(f[c]!, f[c + 3]!, f[c + 6]!)];
    const near = (l: Flat[], o: Flat[]): Flat[] => {
      const lim = [0, 1, 2].map((c) => o.reduce((m, f) => { const [p, q] = boxOf(f, c); return [Math.min(m[0]!, p), Math.max(m[1]!, q)]; }, [Infinity, -Infinity]));
      return l.filter((f) => [0, 1, 2].every((c) => { const [p, q] = boxOf(f, c); return p <= lim[c]![1]! + far && q >= lim[c]![0]! - far; }));
    };
    const A = near(of(a), of(b));
    const B = near(of(b), A);
    if (!A.length || !B.length) return false;
    const tree = new Boxes(Float32Array.from(B.flatMap((f) => { const [[x0, x1], [y0, y1], [, z1]] = [0, 1, 2].map((c) => boxOf(f, c)) as [[number, number], [number, number], [number, number]]; return [x0, y0, x1, y1, z1]; })));
    for (const f of A) {
      const [[x0, x1], [y0, y1], [z0, z1]] = [0, 1, 2].map((c) => boxOf(f, c)) as [[number, number], [number, number], [number, number]];
      const some: number[] = [];
      tree.query(x0 - far, y0 - far, x1 + far, y1 + far, z0 - far, (i) => void (boxOf(B[i]!, 2)[0] <= z1 + far && some.push(i)));
      if (some.some((i) => between(false, f, B[i]!, 0) < far)) return true;
    }
    return false;
  }

  /** 부품의 가운데(닫힌 것은 부피의, 아니면 겉넓이의)와 그 무게로 쓸 부피 · 겉넓이. 자리는 모든 부품이 같은 원점 */
  middle(atom: number): { at: V3; size: number; solid: boolean } {
    const all = { solid: { at: [0, 0, 0] as V3, size: 0 }, skin: { at: [0, 0, 0] as V3, size: 0 } };
    for (const i of this.atoms[atom]!.meshes) {
      const s = this.shapes[this.shapeOf[i]!]!;
      const m = this.turns[this.turnOf[i]!]!;
      for (let t = 0; t < s.tris; t++) {
        const [a, b, c] = [0, 1, 2].map((k) => { const v = point(s, t, k); return turn(m, [s.p[v]!, s.p[v + 1]!, s.p[v + 2]!]).map((x, q) => x + this.seat[i]![q]!) as V3; }) as [V3, V3, V3];
        const n = cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]);
        const put = (o: { at: V3; size: number }, w: number, k: number): void => {
          o.size += w;
          for (let q = 0; q < 3; q++) o.at[q]! += (w * (a[q]! + b[q]! + c[q]!)) / k;
        };
        // 자리의 값이 크지 않게 원점은 첫 부품의 것이다: 사면체의 합으로 충분히 맞다
        if (s.sign) put(all.solid, dot(a, cross(b, c)) / 6, 4);
        put(all.skin, len(n) / 2, 3);
      }
    }
    const solid = Math.abs(all.solid.size) > 0;
    const o = solid ? all.solid : all.skin;
    return { at: o.at.map((v) => v / (o.size || 1)) as V3, size: Math.abs(o.size), solid };
  }

  /** 그 방향으로 난 같은 축이 있는지 */
  private coaxial(a: number, b: number, way: number, near: number): boolean {
    const [, , d] = this.frames[way]!;
    const at = (atom: number): V3[] =>
      this.atoms[atom]!.meshes.flatMap((i) => {
        const m = this.turns[this.turnOf[i]!]!;
        return this.shapes[this.shapeOf[i]!]!.axes.flatMap((x) => (len(cross(unit(turn(m, x.a)), d)) < 1e-3 ? [turn(m, x.o).map((v, k) => v + this.seat[i]![k]!) as V3] : []));
      });
    const l = at(b);
    return at(a).some((p) => l.some((q) => len(cross([p[0] - q[0], p[1] - q[1], p[2] - q[2]], d)) <= near));
  }

  /** 맞닿은 넓이: a를 그 방향의 +쪽 · −쪽으로 옮기면 b에서 떨어지는 것. touch 안의 틈은 가까울수록 더 센다 */
  contact(a: number, b: number, way: number, touch: number): [plus: number, minus: number] {
    const [p, q] = [this.box(a, way), this.box(b, way)];
    if ([0, 1, 2].some((c) => Math.min(p.hi[c]!, q.hi[c]!) + (c === 2 ? touch : 0) < Math.max(p.lo[c]!, q.lo[c]!))) return [0, 0];
    const out: [number, number] = [0, 0];
    for (const i of this.atoms[a]!.meshes)
      for (const j of this.atoms[b]!.meshes)
        for (const s of [0, 1] as const)
          this.meet(i, s ? 'front' : 'back', j, s ? 'back' : 'front', way, [-touch, touch], (n) => {
            const [area] = measure(n);
            let gap = 0;
            for (let k = 0; k < n; k++) gap += Math.abs(POLY[0][k * 3 + 2]!) / n;
            out[s] += area * (1 - gap / touch);
          });
    return out;
  }
}

/** 방향 d로 보는 틀. 가로는 wide 가운데 d에 직각인 것: 기울여 놓은 조립에서도 상자가 부품에 맞게 */
function frameOf(d: V3, wide: readonly V3[]): [V3, V3, V3] {
  const side = wide.find((n) => Math.abs(dot(n, d)) < SAME) ?? (Math.abs(d[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]);
  const q = unit(cross(d, side as V3));
  return [cross(q, d), q, d];
}

/** 삼각형(q의 at부터 아홉 칸)의 평면: 깊이 = m[0]·x + m[1]·y + m[2] */
function plane(q: Float64Array, at: number, m: Float64Array): void {
  const [x0, y0, z0] = [q[at]!, q[at + 1]!, q[at + 2]!];
  const [ax, ay, az, bx, by, bz] = [q[at + 3]! - x0, q[at + 4]! - y0, q[at + 5]! - z0, q[at + 6]! - x0, q[at + 7]! - y0, q[at + 8]! - z0];
  const w = ax * by - ay * bx;
  m[0] = (az * by - ay * bz) / w;
  m[1] = (ax * bz - az * bx) / w;
  m[2] = z0 - m[0]! * x0 - m[1]! * y0;
}
/** (x, y)에서 삼각형의 깊이(밖이면 −Infinity) */
function depth(q: Float64Array, at: number, x: number, y: number): number {
  const [x0, y0, x1, y1, x2, y2] = [q[at]!, q[at + 1]!, q[at + 3]!, q[at + 4]!, q[at + 6]!, q[at + 7]!];
  const [a, b, c] = [(x1 - x0) * (y - y0) - (y1 - y0) * (x - x0), (x2 - x1) * (y - y1) - (y2 - y1) * (x - x1), (x0 - x2) * (y - y2) - (y0 - y2) * (x - x2)];
  if (!((a >= 0 && b >= 0 && c >= 0) || (a <= 0 && b <= 0 && c <= 0))) return -Infinity;
  return (b * q[at + 2]! + c * q[at + 5]! + a * q[at + 8]!) / (a + b + c);
}
/** POLY[k]의 n점을 반평면 a·x + b·y + c·z + d ≥ 0으로 잘라 POLY[1 − k]에. 남은 점의 수 */
function clip(k: 0 | 1, n: number, a: number, b: number, c: number, d: number): number {
  const [P, Q] = [POLY[k], POLY[(1 - k) as 0 | 1]];
  let m = 0;
  for (let i = 0; i < n; i++) {
    const [p, r] = [i * 3, ((i + 1) % n) * 3];
    const [s, e] = [a * P[p]! + b * P[p + 1]! + c * P[p + 2]! + d, a * P[r]! + b * P[r + 1]! + c * P[r + 2]! + d];
    if (s >= 0) {
      Q[m++] = P[p]!;
      Q[m++] = P[p + 1]!;
      Q[m++] = P[p + 2]!;
    }
    if ((s > 0 && e < 0) || (s < 0 && e > 0)) {
      const t = s / (s - e);
      for (let w = 0; w < 3; w++) Q[m++] = P[p + w]! + t * (P[r + w]! - P[p + w]!);
    }
  }
  return m / 3;
}
/** 두 삼각형이 겹쳐 보이는 다각형을 POLY[0]에: 점마다 (가로, 세로, 둘째의 깊이 − 첫째의 깊이). 깊이의 차가 [least, most] 안인 데만. 점의 수를 돌려준다 */
function overlap(p: Float64Array, a: number, q: Float64Array, b: number, by: V3, least: number, most: number): number {
  plane(p, a, PLANE[0]);
  plane(q, b, PLANE[1]);
  const [m, w] = PLANE;
  const [mx, my, mz] = [w[0]! - m[0]!, w[1]! - m[1]!, w[2]! + by[2] - w[0]! * by[0] - w[1]! * by[1] - m[2]!];
  for (let c = 0; c < 3; c++) {
    const [x, y] = [p[a + c * 3]!, p[a + c * 3 + 1]!];
    POLY[0].set([x, y, mx * x + my * y + mz], c * 3);
  }
  const at = (c: number): [number, number] => [q[b + c * 3]! + by[0], q[b + c * 3 + 1]! + by[1]];
  const [u, v, z] = [at(0), at(1), at(2)];
  const way = (v[0] - u[0]) * (z[1] - u[1]) - (v[1] - u[1]) * (z[0] - u[0]) > 0 ? 1 : -1;
  let n = 3;
  let k: 0 | 1 = 0;
  const cut = (x: number, y: number, h: number, d: number): boolean => {
    n = clip(k, n, x, y, h, d);
    k = (1 - k) as 0 | 1;
    return n > 2;
  };
  for (const [s, e] of [[u, v], [v, z], [z, u]] as const) {
    const [ex, ey] = [(e[0] - s[0]) * way, (e[1] - s[1]) * way];
    if (!cut(-ey, ex, 0, ey * s[0] - ex * s[1])) return 0;
  }
  if (least > -Infinity && !cut(0, 0, 1, -least)) return 0;
  if (most < Infinity && !cut(0, 0, -1, most)) return 0;
  if (k) POLY[0].set(POLY[1].subarray(0, n * 3));
  return n;
}
/** POLY[0]의 n점: 넓이, 둘레, 가운데 */
function measure(n: number): [area: number, round: number, x: number, y: number] {
  const P = POLY[0];
  let [area, round, x, y] = [0, 0, 0, 0];
  for (let i = 0; i < n; i++) {
    const [p, q] = [i * 3, ((i + 1) % n) * 3];
    area += (P[p]! - P[0]!) * (P[q + 1]! - P[1]!) - (P[q]! - P[0]!) * (P[p + 1]! - P[1]!);
    round += Math.hypot(P[q]! - P[p]!, P[q + 1]! - P[p + 1]!);
    x += P[p]! / n;
    y += P[p + 1]! / n;
  }
  return [Math.abs(area) / 2, round, x, y];
}
