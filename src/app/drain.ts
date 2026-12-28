/**
 * 걸어 놓으면 액이 고이는 데(612차 — 순수, DOM 없음. 워커 drain.worker.ts가 화면 밖에서 돌린다): 위쪽을 정하면, 담갔다 꺼낸 부품들에서 액이 빠지지 못하고 남는 자리마다 부피와 넘치는 높이를 낸다. 공기는 뒤집어 같은 셈이다.
 *
 * - 고임의 뜻: 빈 데의 한 점에서 바깥으로 가는 길이 모두 그 점보다 높은 데를 지나면 거기에 액이 남는다. 그 길들 가운데 가장 낮게 넘는 높이가 넘치는 턱이다. 바깥으로 가는 길이 없으면 막힌 빈 데다
 * - 부품들을 높이로 얇게 켠다: 꼭짓점의 높이와, 모서리가 다른 면을 뚫는 높이마다 켜를 나누면 한 켜 안에서는 자른 그림의 꼴이 바뀌지 않는다. 켜마다 빈 데를 이어진 조각으로 나누고, 위아래 켜의 겹치는 조각을 이어 턱을 넘는 가장 낮은 길을 찾는다
 *   넓이는 켜 안에서 높이의 이차식이라 세 높이에서 재면 부피가 바로 나온다(칸으로 나눠 어림하지 않는다)
 * - 지나가지 못하는 틈: 부품마다 겉을 틈의 반만큼 부풀려, 그보다 좁은 데가 막히게 한다. 맞닿은 두 부품도 그래서 샌 것이 아니다. 부품마다 부풀리는 만큼을 조금씩 달리해 한 평면에 놓인 두 면이 겹치지 않게 한다
 *   부푼 만큼 줄어든 부피와 높이는, 덜 부풀린 셈 둘을 더 해 부풀리지 않은 때로 되돌린다
 * - 겹친 부품은 합친 모양으로 본다(끼워 넣은 볼트). 닫히지 않은 부품이 있으면 셈하지 않는다
 *
 * 일의 양: 켜마다 세 번 자른다. 한 번에 드는 일은 그 높이에 걸친 삼각형의 수(자른 선끼리 만나는 데는 옆으로 훑어 찾는다)
 */
import { buildBvh, raycastTriangles } from 'opencad-viewer3d/bvh';
import { cross, dot, type FitSeat, placing, sub, unit, type V3 } from './fits';

export interface DrainShape {
  positions: ArrayLike<number>;
  indices?: ArrayLike<number> | null;
}
export interface DrainAsk {
  shapes: DrainShape[];
  seats: FitSeat[];
  /** 장면 단위 하나가 몇 mm인지 */
  mm: number;
  /** 걸었을 때 위가 되는 쪽(파일의 좌표). 공기를 보려면 뒤집어 준다 */
  up: V3;
  /** 이보다 좁은 틈으로는 지나가지 못한다(mm) */
  pass: number;
  /** 이보다 적은 고임은 적지 않는다(mm³) */
  least: number;
}
/** 고임 하나. 자리와 높이는 mm(파일의 좌표) */
export interface Pool {
  volume: number;
  /** 가장 낮은 자리와, 넘치는 턱의 자리(막힌 빈 데면 null) */
  low: V3;
  lip: V3 | null;
  /** 가장 낮은 자리에서 넘치는 높이까지 */
  deep: number;
  /** 액에 닿는 부품들(자리의 번호) */
  parts: number[];
  /** 가장 낮은 자리의 바로 밑에 있는 부품: 빼는 구멍을 뚫는다면 여기다(없으면 −1) */
  floor: number;
  /** 옆이 모두 한 부품으로 둘러싸였으면 그 부품(관 속인지 가릴 때), 아니면 −1 */
  round: number;
  /** 고인 액의 옆과 윗면(at에서 잰 xyz 아홉 수가 삼각형 하나) */
  skin: Float32Array;
  at: V3;
}
export interface DrainResult {
  /** 겉이 닫히지 않아 셈하지 못하게 한 부품들(있으면 나머지는 비었다) */
  open: number[];
  pools: Pool[];
  /** least보다 적어 뺀 것의 수와 합 */
  small: { n: number; volume: number };
  /** 겹친 두 부품(합친 모양으로 봤다) */
  over: [number, number][];
  /** 한 높이로 본 폭(mm): 큰 모형에서는 높이와 깊이가 이만큼 어긋날 수 있다 */
  step: number;
}
/** 고이는 것이 적은 자세: 위쪽과, 그때 넘치는 고임들의 부피의 합(mm³) */
export interface Pose {
  up: V3;
  volume: number;
}

/** 겹쳤다고 볼 깊이의 반(mm): 둥근 두 면을 삼각형으로 본 어긋남보다 크게 */
const SUNK = 0.1;
/** 부풀리는 만큼을 부품마다 조금씩 달리한다(0.9 ~ 1.1배) */
const apart = (i: number): number => 0.9 + 0.2 * ((i * 0.6180339887 + 0.31) % 1);
/** 부풀리지 않은 때로 되돌릴 때 보는 두 벌: 먼저 넓게, 안 되면 좁게. 넣은 값에 가까운 틈은 조금만 덜 부풀려도 새므로, 그때는 조금 더 부풀린 두 벌로(막힌 틈은 그대로 막혀 있다) */
const BACK = [[0.7, 0.4], [0.9, 0.8], [1.05, 1.1]] as const;

// ───────────────────────── 부품들 ─────────────────────────

/** 모든 부품을 한 벌로: 꼭짓점의 자리(mm), 삼각형, 모서리 */
export interface Block {
  P: Float64Array;
  /** 꼭짓점마다, 1만큼 부풀릴 때 가는 벡터: 거기 모인 면들이 저마다 1만큼 밖으로 옮겨진다 */
  D: Float64Array;
  /** 꼭짓점의 부품 */
  body: Int32Array;
  T: Int32Array;
  /** 삼각형의 세 변(a→b, b→c, c→a)의 모서리 번호 */
  E: Int32Array;
  /** 모서리의 두 꼭짓점 */
  ends: Int32Array;
  /** 닫히지 않은 자리들 */
  open: number[];
  o: V3;
}

/** 한 형상의 꼭짓점을 붙인다: 면마다 따로 적은 같은 자리의 점 */
function weld({ positions: P, indices: I }: DrainShape): { at: number[]; tris: number[]; open: boolean } {
  const names = new Map<string, number>();
  const at: number[] = [];
  const no = new Int32Array(P.length / 3);
  for (let i = 0; i < no.length; i++) {
    const name = `${P[i * 3]},${P[i * 3 + 1]},${P[i * 3 + 2]}`;
    let k = names.get(name);
    if (k === undefined) {
      names.set(name, (k = at.length / 3));
      at.push(P[i * 3]!, P[i * 3 + 1]!, P[i * 3 + 2]!);
    }
    no[i] = k;
  }
  const tris: number[] = [];
  const n = I ? I.length : no.length;
  const way = new Map<number, number>();
  const base = at.length / 3 + 1;
  for (let t = 0; t < n; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => no[I ? I[t + k]! : t + k]!) as [number, number, number];
    if (a === b || b === c || c === a) continue;
    tris.push(a, b, c);
    for (const [p, q] of [[a, b], [b, c], [c, a]] as const) {
      const key = Math.min(p, q) * base + Math.max(p, q);
      way.set(key, (way.get(key) ?? 0) + (p < q ? 1 : -1));
    }
  }
  return { at, tris, open: !tris.length || [...way.values()].some(Boolean) };
}

export function blockOf(ask: Pick<DrainAsk, 'shapes' | 'seats' | 'mm' | 'pass'>): Block {
  const own = ask.shapes.map(weld);
  const [P, T, body]: [number[], number[], number[]] = [[], [], []];
  const open: number[] = [];
  ask.seats.forEach((q, seat) => {
    const { at, tris, open: bad } = own[q.shape]!;
    if (bad) open.push(seat);
    const { way, point } = placing(q);
    const from = P.length / 3;
    const [x, y, z] = [way([1, 0, 0]), way([0, 1, 0]), way([0, 0, 1])];
    const o = point([0, 0, 0]);
    // 거울에 비친 자리는 삼각형이 뒤집힌다. 안팎이 뒤집힌 겉도 부피의 부호로 바로잡는다
    let volume = 0;
    for (let t = 0; t < tris.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => at.slice(tris[t + k]! * 3, tris[t + k]! * 3 + 3) as V3) as [V3, V3, V3];
      volume += dot(a, cross(b, c));
    }
    const turned = dot(x, cross(y, z)) < 0 !== volume < 0;
    for (let i = 0; i < at.length; i += 3) {
      for (let k = 0; k < 3; k++) P.push((x[k]! * at[i]! + y[k]! * at[i + 1]! + z[k]! * at[i + 2]! + o[k]!) * ask.mm);
      body.push(seat);
    }
    for (let t = 0; t < tris.length; t += 3) T.push(from + tris[t]!, from + tris[t + (turned ? 2 : 1)]!, from + tris[t + (turned ? 1 : 2)]!);
  });
  // 좌표는 가운데에서 잰다: 먼 자리에서 끝자리를 잃지 않게
  const o = [0, 1, 2].map((k) => {
    let [lo, hi] = [Infinity, -Infinity];
    for (let i = k; i < P.length; i += 3) [lo, hi] = [Math.min(lo, P[i]!), Math.max(hi, P[i]!)];
    return lo < hi ? (lo + hi) / 2 : 0;
  }) as V3;
  const at = Float64Array.from(P, (v, i) => v - o[i % 3]!);
  const tris = plugged(at, T, body, ask.pass);
  const names = new Map<number, number>();
  const E = new Int32Array(tris.length);
  const ends: number[] = [];
  const nv = at.length / 3;
  for (let i = 0; i < tris.length; i++) {
    const [p, q] = [tris[i]!, tris[i % 3 === 2 ? i - 2 : i + 1]!];
    const key = Math.min(p, q) * nv + Math.max(p, q);
    let e = names.get(key);
    if (e === undefined) {
      names.set(key, (e = ends.length / 2));
      ends.push(Math.min(p, q), Math.max(p, q));
    }
    E[i] = e;
  }
  return { P: at, D: outward(at, tris), body: Int32Array.from(body), T: Int32Array.from(tris), E, ends: Int32Array.from(ends), open, o };
}

/**
 * pass보다 가는 구멍을 막는다: 구멍의 벽을 빼고 입마다 한 점으로 오므린다(입의 점들을 가운데로 옮기므로 at을 고친다). 부풀려서는 막히지 않는다 — 반지름보다 더 부풀리면 벽이 맞은편으로 뒤집혀 다시 구멍이 된다.
 * 긴 틈은 부풀린 두 벽이 서로를 지나 막히므로 그대로 둔다
 */
function plugged(at: Float64Array, T: readonly number[], body: readonly number[], pass: number): number[] {
  const [F, I] = [Float32Array.from(at), Uint32Array.from(T)];
  const bvh = buildBvh('triangle', F, I);
  const v = (i: number): V3 => [at[i * 3]!, at[i * 3 + 1]!, at[i * 3 + 2]!];
  const nt = T.length / 3;
  const thin = new Uint8Array(nt);
  for (let t = 0; t < nt; t++) {
    const p = [0, 1, 2].map((k) => v(T[t * 3 + k]!)) as [V3, V3, V3];
    const m = cross(sub(p[1], p[0]), sub(p[2], p[0]));
    if (!(Math.hypot(...m) > 1e-12)) continue;
    const n = unit(m);
    // 두 삼각형이 나눠 쓰는 변을 꼭 지나지 않게 조금 비켜 쏜다
    const c = [0, 1, 2].map((k) => 0.35 * p[0][k]! + 0.34 * p[1][k]! + 0.31 * p[2][k]! + 1e-4 * pass * n[k]!) as V3;
    const h = raycastTriangles(bvh, F, I, c, unit([n[0] + 1.3e-4, n[1] - 0.7e-4, n[2] + 0.9e-4]), pass);
    if (h && body[T[h.tri * 3]!] === body[T[t * 3]!]) thin[t] = 1;
  }
  if (!thin.includes(1)) return [...T];
  const nv = at.length / 3;
  const owner = new Map<number, number>();
  for (let i = 0; i < T.length; i++) owner.set(T[i]! * nv + T[i % 3 === 2 ? i - 2 : i + 1]!, Math.floor(i / 3));
  const to = Int32Array.from({ length: nv }, (_, i) => i);
  const gone = new Uint8Array(nt);
  const seen = new Uint8Array(nt);
  for (let t0 = 0; t0 < nt; t0++) {
    if (!thin[t0] || seen[t0]) continue;
    const list = [t0];
    seen[t0] = 1;
    /** 벌의 테두리: 점 → 다음 점 */
    const rim = new Map<number, number>();
    for (let q = 0; q < list.length; q++)
      for (let k = 0; k < 3; k++) {
        const [a, b] = [T[list[q]! * 3 + k]!, T[list[q]! * 3 + ((k + 1) % 3)]!];
        const other = owner.get(b * nv + a);
        if (other === undefined) continue;
        if (!thin[other]) rim.set(a, b);
        else if (!seen[other]) list.push(other), (seen[other] = 1);
      }
    const mouths: number[][] = [];
    while (rim.size) {
      const [from] = rim.keys() as unknown as Iterable<number>;
      const loop: number[] = [];
      for (let p: number | undefined = from!; p !== undefined && rim.has(p); ) {
        loop.push(p);
        const next: number = rim.get(p)!;
        rim.delete(p);
        p = next;
      }
      mouths.push(loop);
    }
    const mids = mouths.map((l) => [0, 1, 2].map((k) => l.reduce((n, p) => n + at[p * 3 + k]!, 0) / l.length));
    if (!mouths.length || mouths.some((l, i) => l.length < 3 || l.some((p) => Math.hypot(...[0, 1, 2].map((k) => at[p * 3 + k]! - mids[i]![k]!)) > 0.75 * pass))) continue;
    for (const t of list) gone[t] = 1;
    mouths.forEach((l, i) => {
      for (const p of l) to[p] = l[0]!;
      for (let k = 0; k < 3; k++) at[l[0]! * 3 + k] = mids[i]![k]!;
    });
  }
  const out: number[] = [];
  for (let t = 0; t < nt; t++) {
    const [a, b, c] = [0, 1, 2].map((k) => to[T[t * 3 + k]!]!) as [number, number, number];
    if (!gone[t] && a !== b && b !== c && c !== a) out.push(a, b, c);
  }
  return out;
}

/** 꼭짓점마다, 1만큼 가면 거기 모인 면들이 저마다 1만큼 밖으로 옮겨지는 벡터(면이 셋을 넘어 어긋나면 가장 가깝게) */
function outward(P: Float64Array, T: readonly number[]): Float64Array {
  const nv = P.length / 3;
  // 법선 n과 귀의 각 w의 Σ w n nᵀ(여섯)과 Σ w n(셋)
  const sum = new Float64Array(nv * 9);
  const v = (i: number): V3 => [P[i * 3]!, P[i * 3 + 1]!, P[i * 3 + 2]!];
  for (let t = 0; t < T.length; t += 3) {
    const p = [v(T[t]!), v(T[t + 1]!), v(T[t + 2]!)] as [V3, V3, V3];
    const m = cross(sub(p[1], p[0]), sub(p[2], p[0]));
    if (!(Math.hypot(...m) > 1e-9)) continue;
    const n = unit(m);
    for (let k = 0; k < 3; k++) {
      const w = Math.acos(Math.max(-1, Math.min(1, dot(unit(sub(p[(k + 1) % 3]!, p[k]!)), unit(sub(p[(k + 2) % 3]!, p[k]!))))));
      const o = T[t + k]! * 9;
      [n[0] * n[0], n[1] * n[1], n[2] * n[2], n[0] * n[1], n[1] * n[2], n[2] * n[0], ...n].forEach((x, i) => (sum[o + i]! += w * x));
    }
  }
  const D = new Float64Array(nv * 3);
  for (let i = 0; i < nv; i++) {
    const [xx, yy, zz, xy, yz, zx, bx, by, bz] = sum.subarray(i * 9, i * 9 + 9) as unknown as [number, number, number, number, number, number, number, number, number];
    const e = 1e-5 * (xx + yy + zz) + 1e-30;
    const [r0, r1, r2]: [V3, V3, V3] = [[xx + e, xy, zx], [xy, yy + e, yz], [zx, yz, zz + e]];
    const [c0, c1, c2] = [cross(r1, r2), cross(r2, r0), cross(r0, r1)];
    const det = dot(r0, c0);
    const d = [0, 1, 2].map((k) => (c0[k]! * bx + c1[k]! * by + c2[k]! * bz) / det);
    const l = Math.hypot(...d);
    // 칼날처럼 뾰족한 모는 끝없이 나가지 않게 네 배까지
    for (let k = 0; k < 3; k++) D[i * 3 + k] = l > 0 ? d[k]! * Math.min(1, 4 / l) : 0;
  }
  return D;
}

// ───────────────────────── 한 높이에서 자른 그림 ─────────────────────────

/** 자른 그림: 살을 왼쪽에 두고 도는 선들과, 합친 살의 테두리 토막들, 빈 데의 조각들(0은 바깥) */
interface Cut {
  z: number;
  /** 테두리 토막마다: 두 끝, 삼각형, 빈 데의 조각 */
  n: number;
  X: Float64Array;
  Y: Float64Array;
  U: Float64Array;
  V: Float64Array;
  tri: Int32Array;
  face: Int32Array;
  /** 토막들은 고리마다 차례대로 놓였다: 고리의 번호 */
  walk: Int32Array;
  area: number[];
  /** y로 나눈 통: 오른쪽으로 쏜 줄이 만나는 토막을 찾는다 */
  lo: number;
  step: number;
  bins: number[][];
  /** 겹친 두 부품 */
  over: number[];
}

/** (x, y)에서 오른쪽으로 쏜 줄이 처음 만나는 토막(없으면 −1) */
function right(c: Pick<Cut, 'X' | 'Y' | 'U' | 'V' | 'lo' | 'step' | 'bins'>, x: number, y: number, skip = -1): number {
  const bin = c.bins[Math.floor((y - c.lo) / c.step)];
  let [best, at] = [-1, Infinity];
  if (bin)
    for (const i of bin) {
      const [p, q] = [c.Y[i]!, c.V[i]!];
      if (i === skip || p > y === q > y) continue;
      const u = c.X[i]! + ((c.U[i]! - c.X[i]!) * (y - p)) / (q - p);
      if (u > x && u < at) [best, at] = [i, u];
    }
  return best;
}
/** 그 점이 든 빈 데의 조각(살이면 −1) */
function locate(c: Cut, x: number, y: number): number {
  const i = right(c, x, y);
  if (i < 0) return 0;
  // 살은 토막의 왼쪽: 올라가는 토막이면 그 왼쪽이 살이다
  return c.V[i]! > c.Y[i]! ? -1 : c.face[i]!;
}

class Solid {
  /** 돌리고 부풀린 꼭짓점 */
  readonly Q: Float64Array;
  /** 삼각형들의 높이의 합: 이것을 온 높이로 나누면 한 번 자를 때 걸리는 삼각형의 수다 */
  readonly reach: number;
  /** 삼각형을 낮은 것부터 */
  private readonly order: Int32Array;
  private readonly low: Float64Array;
  private readonly high: Float64Array;
  /** 모서리마다 거기서 시작하는 줄과, 그것을 적은 때 */
  private readonly start: Int32Array;
  private readonly stamp: Int32Array;
  private turn = 0;
  private next = 0;
  /** 겹친 부품을 볼 때: 통째로 다른 살에 든 고리도 적는다 */
  watch = false;
  private live: number[] = [];
  constructor(readonly b: Block, readonly axes: readonly [V3, V3, V3], grow: number) {
    const { T } = b;
    const { P, D, body } = b;
    this.Q = new Float64Array(P.length);
    for (let i = 0; i < P.length; i += 3) {
      const g = grow * apart(body[i / 3]!);
      const p: V3 = [P[i]! + g * D[i]!, P[i + 1]! + g * D[i + 1]!, P[i + 2]! + g * D[i + 2]!];
      for (let k = 0; k < 3; k++) this.Q[i + k] = dot(p, axes[k]!);
    }
    this.start = new Int32Array(b.ends.length / 2);
    this.stamp = new Int32Array(b.ends.length / 2);
    const nt = T.length / 3;
    this.low = new Float64Array(nt);
    this.high = new Float64Array(nt);
    for (let t = 0; t < nt; t++) {
      const [x, y, z] = [this.Q[T[t * 3]! * 3 + 2]!, this.Q[T[t * 3 + 1]! * 3 + 2]!, this.Q[T[t * 3 + 2]! * 3 + 2]!];
      this.low[t] = Math.min(x, y, z);
      this.high[t] = Math.max(x, y, z);
    }
    this.reach = this.high.reduce((n, v, t) => n + v - this.low[t]!, 0);
    this.order = Int32Array.from({ length: nt }, (_, i) => i).sort((p, q) => this.low[p]! - this.low[q]!);
  }
  /** 모서리가 (끝을 나눠 쓰지 않는) 삼각형을 뚫는 자리들: 겹치거나 맞닿은 부품 사이에서 자른 그림의 꼴이 바뀌는 데 */
  pierced(): V3[] {
    const { Q, b: { T, ends } } = this;
    const nt = T.length / 3;
    const out: V3[] = [];
    // 삼각형을 칸에 담는다: 모서리마다 그 상자가 걸친 칸의 것만
    const [lo, hi]: [V3, V3] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
    for (let i = 0; i < Q.length; i++) [lo[i % 3], hi[i % 3]] = [Math.min(lo[i % 3]!, Q[i]!), Math.max(hi[i % 3]!, Q[i]!)];
    const size = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) || 1;
    const N = Math.max(1, Math.min(48, Math.ceil(Math.cbrt(nt))));
    const cell = (v: number, k: number): number => Math.max(0, Math.min(N - 1, Math.floor(((v - lo[k]!) / size) * N)));
    const cells = new Map<number, number[]>();
    const spread = (list: readonly number[], see: (key: number) => void): void => {
      const [a, z] = [0, 1].map((m) => [0, 1, 2].map((k) => cell(list.reduce((s, i) => (m ? Math.max : Math.min)(s, Q[i * 3 + k]!), m ? -Infinity : Infinity), k))) as [number[], number[]];
      for (let i = a[0]!; i <= z[0]!; i++) for (let j = a[1]!; j <= z[1]!; j++) for (let k = a[2]!; k <= z[2]!; k++) see((i * N + j) * N + k);
    };
    for (let t = 0; t < nt; t++)
      spread([T[t * 3]!, T[t * 3 + 1]!, T[t * 3 + 2]!], (key) => {
        const l = cells.get(key);
        if (l) l.push(t);
        else cells.set(key, [t]);
      });
    const seen = new Int32Array(nt).fill(-1);
    const v = (i: number): V3 => [Q[i * 3]!, Q[i * 3 + 1]!, Q[i * 3 + 2]!];
    for (let e = 0; e < ends.length; e += 2) {
      const [i, j] = [ends[e]!, ends[e + 1]!];
      const [p, q] = [v(i), v(j)];
      const d: V3 = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
      spread([i, j], (key) => {
        for (const t of cells.get(key) ?? []) {
          if (seen[t] === e) continue;
          seen[t] = e;
          const [a, b, c] = [T[t * 3]!, T[t * 3 + 1]!, T[t * 3 + 2]!];
          if (a === i || b === i || c === i || a === j || b === j || c === j) continue;
          const o = v(a);
          const [f, g] = [v(b), v(c)].map((x) => [x[0] - o[0], x[1] - o[1], x[2] - o[2]] as V3) as [V3, V3];
          const h = cross(d, g);
          const det = dot(f, h);
          if (Math.abs(det) < 1e-14) continue;
          const w: V3 = [p[0] - o[0], p[1] - o[1], p[2] - o[2]];
          const r = dot(w, h) / det;
          if (r < 0 || r > 1) continue;
          const x = cross(w, f);
          const s = dot(d, x) / det;
          const at = dot(g, x) / det;
          if (s >= 0 && r + s <= 1 && at >= 0 && at <= 1) out.push([p[0] + d[0] * at, p[1] + d[1] * at, p[2] + d[2] * at]);
        }
      });
    }
    return out;
  }
  /** 높이 z에서 자른 그림. 낮은 데서 높은 데로만 부른다 */
  cut(z: number): Cut {
    const { Q, b: { T, E, body }, order, low, high } = this;
    while (this.next < order.length && low[order[this.next]!]! < z) this.live.push(order[this.next++]!);
    this.live = this.live.filter((t) => high[t]! > z);
    const n = this.live.length;
    const [X, Y, U, V] = [new Float64Array(n), new Float64Array(n), new Float64Array(n), new Float64Array(n)];
    const tri = Int32Array.from(this.live);
    const { ends } = this.b;
    const goal = new Int32Array(n);
    const { start, stamp } = this;
    const turn = ++this.turn;
    for (let i = 0; i < n; i++) {
      const t = tri[i]! * 3;
      const h0 = Q[T[t]! * 3 + 2]! > z, h1 = Q[T[t + 1]! * 3 + 2]! > z, h2 = Q[T[t + 2]! * 3 + 2]! > z;
      // 홀로 위나 아래에 있는 꼭짓점 k: 위면 k를 떠나는 변에서 들어오는 변으로, 아래면 거꾸로 간다(살이 왼쪽)
      const k = h1 === h2 ? 0 : h0 === h2 ? 1 : 2;
      const lone = k === 0 ? h0 : k === 1 ? h1 : h2;
      const [from, to] = lone ? [t + k, t + ((k + 2) % 3)] : [t + ((k + 2) % 3), t + k];
      for (let side = 0; side < 2; side++) {
        const e = E[side ? to : from]! * 2;
        const p = ends[e]! * 3, q = ends[e + 1]! * 3;
        const w = (z - Q[p + 2]!) / (Q[q + 2]! - Q[p + 2]!);
        const x = Q[p]! + (Q[q]! - Q[p]!) * w, y = Q[p + 1]! + (Q[q + 1]! - Q[p + 1]!) * w;
        if (side) [U[i], V[i]] = [x, y];
        else [X[i], Y[i]] = [x, y];
      }
      start[E[from]!] = i;
      stamp[E[from]!] = turn;
      goal[i] = E[to]!;
    }
    // 닫힌 겉이라 끝난 모서리에서 늘 다음 줄이 시작한다
    const follow = goal.map((e) => (stamp[e] === turn ? start[e]! : -1));
    const binsOf = (count: number, y: Float64Array, v: Float64Array): Pick<Cut, 'lo' | 'step' | 'bins'> => {
      let [lo, hi] = [Infinity, -Infinity];
      for (let i = 0; i < count; i++) [lo, hi] = [Math.min(lo, y[i]!, v[i]!), Math.max(hi, y[i]!, v[i]!)];
      const m = Math.max(1, Math.ceil(Math.sqrt(count) * 2));
      const step = (hi - lo) / m + 1e-12 || 1;
      const bins = Array.from({ length: m + 1 }, (): number[] => []);
      for (let i = 0; i < count; i++) for (let k = Math.floor((Math.min(y[i]!, v[i]!) - lo) / step); k <= Math.floor((Math.max(y[i]!, v[i]!) - lo) / step); k++) bins[k]?.push(i);
      return { lo, step, bins };
    };
    const raw = binsOf(n, Y, V);
    // ── 선끼리 만나는 자리: 같은 통에 든 것끼리. 여러 통에 함께 든 짝은 가장 낮은 통에서 한 번만 본다 ──
    interface Meet {
      t: number;
      other: number;
      /** 상대의 줄에서의 자리와, 거기서 상대의 살로 들어가는지 */
      s: number;
      into: boolean;
    }
    const meets: Meet[][] = [];
    const over = new Set<number>();
    const [L, R, B] = [new Float64Array(n), new Float64Array(n), new Int32Array(n)];
    for (let i = 0; i < n; i++) {
      [L[i], R[i]] = X[i]! < U[i]! ? [X[i]!, U[i]!] : [U[i]!, X[i]!];
      B[i] = Math.floor((Math.min(Y[i]!, V[i]!) - raw.lo) / raw.step);
    }
    raw.bins.forEach((bin, k) => {
      bin.sort((p, q) => L[p]! - L[q]!);
      for (let at = 0; at < bin.length; at++) {
        const i = bin[at]!;
        const [x0, y0] = [X[i]!, Y[i]!];
        const [dx, dy] = [U[i]! - x0, V[i]! - y0];
        for (let to = at + 1; to < bin.length; to++) {
          const j = bin[to]!;
          if (L[j]! > R[i]!) break;
          if (Math.max(B[i]!, B[j]!) !== k || follow[i] === j || follow[j] === i) continue;
          const ex = U[j]! - X[j]!, ey = V[j]! - Y[j]!;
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
          const [p, q] = [body[T[tri[i]! * 3]!]!, body[T[tri[j]! * 3]!]!];
          if (p !== q) over.add(Math.min(p, q) * 65536 + Math.max(p, q));
        }
      }
    });
    // ── 줄마다 오른쪽에 다른 살이 몇 겹인지 ──
    /** 점을 덮은 살의 겹: 오른쪽으로 쏜 줄이 지나는 선의 부호 */
    const deep = (x: number, y: number, by: Map<number, number> | null): number => {
      let w = 0;
      for (const i of raw.bins[Math.floor((y - raw.lo) / raw.step)] ?? []) {
        const [p, q] = [Y[i]!, V[i]!];
        if (p > y === q > y) continue;
        if (X[i]! + ((U[i]! - X[i]!) * (y - p)) / (q - p) <= x) continue;
        const one = q > p ? 1 : -1;
        w += one;
        const own = by && body[T[tri[i]! * 3]!]!;
        if (own !== null) by!.set(own, (by!.get(own) ?? 0) + one);
      }
      return w;
    };
    const wrap = new Int32Array(n);
    const done = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      if (done[i]) continue;
      // 이 고리에서 가장 긴 선의, 만나는 데가 없는 앞머리에서 잰다
      let from = i;
      for (let j = follow[i]!, k = 0; j >= 0 && j !== i && k < n; j = follow[j]!, k++) if (Math.hypot(U[j]! - X[j]!, V[j]! - Y[j]!) > Math.hypot(U[from]! - X[from]!, V[from]! - Y[from]!)) from = j;
      const first = (meets[from] ?? []).reduce((m, q) => Math.min(m, q.t), 1);
      const [dx, dy] = [U[from]! - X[from]!, V[from]! - Y[from]!];
      const l = Math.hypot(dx, dy) || 1;
      // 빈 쪽(오른쪽)으로 끝자리만큼 비킨 자리
      const [x, y] = [X[from]! + (dx * first) / 2 + (dy / l) * 1e-6, Y[from]! + (dy * first) / 2 - (dx / l) * 1e-6];
      const by = this.watch ? new Map<number, number>() : null;
      let w = deep(x, y, by);
      const mine = body[T[tri[from]! * 3]!]!;
      by?.forEach((n, q) => {
        if (n > 0 && q !== mine) over.add(Math.min(q, mine) * 65536 + Math.max(q, mine));
      });
      for (let j = from, k = 0; j >= 0 && !done[j] && k <= n; j = follow[j]!, k++) {
        done[j] = 1;
        wrap[j] = w;
        for (const m of meets[j] ?? []) w += m.into ? 1 : -1;
      }
    }
    // ── 합친 살의 테두리: 다른 살에 덮이지 않은 토막들 ──
    const [px, py, pu, pv, pt]: [number[], number[], number[], number[], number[]] = [[], [], [], [], []];
    const walk: number[] = [];
    const turns: number[] = [];
    /** 본 토막: 만나는 데가 없는 줄은 토막이 하나다 */
    const plain = new Uint8Array(n);
    const more = new Set<number>();
    const used = (i: number, k: number): boolean => (k ? more.has(key(i, k)) : plain[i] === 1);
    for (const l of meets) l?.sort((p, q) => p.t - q.t);
    /** 줄 i의 k번째 토막 앞의 겹 */
    const wrapAt = (i: number, k: number): number => {
      let w = wrap[i]!;
      const l = meets[i];
      for (let q = 0; q < k; q++) w += l![q]!.into ? 1 : -1;
      return w;
    };
    const key = (i: number, k: number): number => i * 65536 + k;
    for (let i = 0; i < n; i++)
      for (let k0 = 0; k0 <= (meets[i]?.length ?? 0); k0++) {
        if (used(i, k0) || wrapAt(i, k0) !== 0) continue;
        const no = turns.length;
        let area = 0;
        for (let [j, k] = [i, k0]; j >= 0 && !used(j, k); ) {
          if (k) more.add(key(j, k));
          else plain[j] = 1;
          const l = meets[j];
          const [t0, t1] = [k ? l![k - 1]!.t : 0, l && k < l.length ? l[k]!.t : 1];
          const [ax, ay] = [X[j]! + (U[j]! - X[j]!) * t0, Y[j]! + (V[j]! - Y[j]!) * t0];
          const [bx, by] = [X[j]! + (U[j]! - X[j]!) * t1, Y[j]! + (V[j]! - Y[j]!) * t1];
          px.push(ax); py.push(ay); pu.push(bx); pv.push(by); pt.push(tri[j]!);
          walk.push(no);
          area += (ax * by - ay * bx) / 2;
          if (l && k < l.length) {
            // 상대의 살로 들어가는 자리: 상대의 줄을 따라 이어진다
            const m = l[k]!;
            const other = meets[m.other]!;
            [j, k] = [m.other, other.findIndex((q) => q.other === j && q.s === m.t) + 1];
          } else [j, k] = [follow[j]!, 0];
        }
        turns.push(area);
      }
    // ── 빈 데의 조각: 시계 방향으로 도는 테두리가 조각 하나를 두르고, 반대로 도는 섬은 오른쪽에서 처음 만나는 테두리의 조각에 든다 ──
    const count = px.length;
    const c = { X: Float64Array.from(px), Y: Float64Array.from(py), U: Float64Array.from(pu), V: Float64Array.from(pv) };
    const own = { ...c, ...binsOf(count, c.Y, c.V) };
    const top = new Int32Array(turns.length).fill(-1);
    for (let i = 0; i < count; i++) if (top[walk[i]!]! < 0 || c.X[i]! > c.X[top[walk[i]!]!]!) top[walk[i]!] = i;
    const faceOf = new Int32Array(turns.length).fill(-1);
    const area = [Infinity];
    turns.forEach((a, w) => {
      if (a < 0) faceOf[w] = area.push(-a) - 1;
    });
    const face = (w: number, hops = 0): number => {
      if (faceOf[w]! >= 0) return faceOf[w]!;
      // 섬의 가장 오른쪽 꼭짓점 바로 옆에서(같은 높이의 꼭짓점을 지나지 않게 끝자리만큼 비킨다)
      const i = top[w]!;
      const hit = right(own, c.X[i]! + 1e-7, c.Y[i]! + 1.37e-7);
      const f = hit < 0 || hops > turns.length ? 0 : walk[hit] === w ? 0 : face(walk[hit]!, hops + 1);
      faceOf[w] = f;
      if (f) area[f]! -= turns[w]!;
      return f;
    };
    turns.forEach((_, w) => face(w));
    return { z, n: count, ...own, tri: Int32Array.from(pt), walk: Int32Array.from(walk), face: Int32Array.from(walk, (w) => faceOf[w]!), area, over: [...over] };
  }
}

// ───────────────────────── 켜를 이어 붓기 ─────────────────────────

/** 고리마다 차례대로 놓인 토막들의 귀: 토막 i가 끝나는 귀의 이름(이웃한 두 삼각형)과, 앞 토막의 번호 */
function cornersOf(c: Cut): { end: Float64Array; before: Int32Array } {
  const [end, before] = [new Float64Array(c.n), new Int32Array(c.n)];
  let first = 0;
  for (let i = 0; i < c.n; i++) {
    const last = i + 1 === c.n || c.walk[i + 1] !== c.walk[i];
    const next = last ? first : i + 1;
    end[i] = c.tri[i]! * 4194304 + c.tri[next]!;
    before[next] = i;
    if (last) first = i + 1;
  }
  return { end, before };
}

/** 위아래로 맞닿은 두 그림에서 겹치는 조각의 짝들 */
function joined(a: Cut, b: Cut): Set<number> {
  const out = new Set<number>();
  const put = (f: number, g: number): void => void (f >= 0 && g >= 0 && (f || g) && out.add(f * 1048576 + g));
  // 두 귀가 저쪽에도 그대로 있는 토막은 이어지는 벽이다: 그 빈 쪽끼리 이어진다. 새로 생기거나 없어진 토막만 자리를 찍어 본다
  const [ca, cb] = [cornersOf(a), cornersOf(b)];
  const probe = (s: Cut, o: Cut, flip: boolean, mine: ReturnType<typeof cornersOf>, theirs: ReturnType<typeof cornersOf>): void => {
    const at = new Map<number, number>();
    for (let i = 0; i < o.n; i++) at.set(theirs.end[i]!, i);
    for (let i = 0; i < s.n; i++) {
      const j = at.get(mine.end[i]!);
      if (j !== undefined && theirs.end[theirs.before[j]!] === mine.end[mine.before[i]!]) {
        if (flip) put(o.face[j]!, s.face[i]!);
        else put(s.face[i]!, o.face[j]!);
        continue;
      }
      across(s, i, o, flip);
      const [x, y, u, v] = [s.X[i]!, s.Y[i]!, s.U[i]!, s.V[i]!];
      const l = Math.hypot(u - x, v - y);
      if (!(l > 0)) continue;
      // 빈 쪽(오른쪽)으로 조금 비킨 세 자리
      const by = Math.min(2e-3, l / 4);
      const [nx, ny] = [((v - y) / l) * by, ((x - u) / l) * by];
      for (const t of l > 0.02 ? [0.5, 0.01 / l, 1 - 0.01 / l] : [0.5]) {
        const [p, q] = [x + (u - x) * t + nx, y + (v - y) * t + ny];
        const g = locate(o, p, q);
        if (g < 0 || locate(s, p, q) !== s.face[i]) continue;
        if (flip) put(g, s.face[i]!);
        else put(s.face[i]!, g);
      }
    }
  };
  /** 가로질러 만나는 두 테두리의 빈 쪽은 겹친다 */
  function across(s: Cut, k: number, o: Cut, flip: boolean): void {
    const x0 = s.X[k]!, y0 = s.Y[k]!, dx = s.U[k]! - x0, dy = s.V[k]! - y0;
    const [l, r] = [Math.min(x0, x0 + dx), Math.max(x0, x0 + dx)];
    const size = Math.hypot(dx, dy);
    for (let q = Math.max(0, Math.floor((Math.min(y0, y0 + dy) - o.lo) / o.step)); q <= Math.min(o.bins.length - 1, Math.floor((Math.max(y0, y0 + dy) - o.lo) / o.step)); q++)
      for (const j of o.bins[q]!) {
        if (Math.max(o.X[j]!, o.U[j]!) < l || Math.min(o.X[j]!, o.U[j]!) > r) continue;
        const ex = o.U[j]! - o.X[j]!, ey = o.V[j]! - o.Y[j]!;
        const den = dx * ey - dy * ex;
        const long = Math.hypot(ex, ey);
        if (Math.abs(den) < 1e-3 * size * long) continue;
        const wx = o.X[j]! - x0, wy = o.Y[j]! - y0;
        const [t, u] = [(wx * ey - wy * ex) / den, (wx * dy - wy * dx) / den];
        // 끝에서 만나는 것은 같은 벽의 꺾인 데일 수 있다
        const [m, w] = [1e-3 / size, 1e-3 / long];
        if (t > m && t < 1 - m && u > w && u < 1 - w) flip ? put(o.face[j]!, s.face[k]!) : put(s.face[k]!, o.face[j]!);
      }
  }
  probe(a, b, false, ca, cb);
  probe(b, a, true, cb, ca);
  return out;
}

/** 켜 하나의 빈 데 조각 */
interface Node {
  k: number;
  f: number;
  volume: number;
  /** 바깥으로 가는 가장 낮은 길의 높이와, 그 길로 처음 나가는 데 */
  level: number;
  via: { z: number; k: number; f: number } | null;
  links: { to: number; z: number }[];
}
export interface Flood {
  pools: (Omit<Pool, 'skin' | 'at' | 'floor' | 'round'> & { level: number; low3: V3; lip3: V3 | null; nodes: { k: number; f: number; top: boolean }[] })[];
  /** 켜의 수와, 한 높이로 본 폭(mm) */
  layers: number;
  by: number;
}
/** 서로 겹친 부품의 짝: 겉을 grow만큼 줄여도 자른 선이 만나는 것. 맞닿은 것은 떨어진다 */
export function overlaps(b: Block, axes: readonly [V3, V3, V3], grow: number): [number, number][] {
  const s = new Solid(b, axes, 0 - grow);
  s.watch = true;
  let [lo, hi] = [Infinity, -Infinity];
  for (let i = 2; i < s.Q.length; i += 3) [lo, hi] = [Math.min(lo, s.Q[i]!), Math.max(hi, s.Q[i]!)];
  const over = new Set<number>();
  const n = 96;
  for (let i = 0; i < n; i++) for (const o of s.cut(lo + ((hi - lo) * (i + 0.4871)) / n).over) over.add(o);
  return [...over].map((v) => [Math.floor(v / 65536), v % 65536]);
}

/** 켜의 수가 이보다 많아지면 가까운 높이들을 한 무리로 본다: 켜마다 그 높이의 삼각형을 모두 훑으므로, 그대로 두면 부품 수의 제곱으로 는다 */
const MOST = 1500;
const LEAST = 300;
const WORK = 8e5;
interface Layers {
  s: Solid;
  /** 자른 그림의 꼴이 바뀌는 자리들(낮은 것부터)과, 높이가 fine 안인 무리마다의 첫 번호 · 두 끝의 높이. 무리의 안은 켜로 보지 않는다 */
  all: V3[];
  group: number[];
  walls: [number, number][];
  /** 한 무리로 본 폭 */
  by: number;
}
function layersOf(b: Block, axes: readonly [V3, V3, V3], grow: number, fine: number): Layers {
  const s = new Solid(b, axes, grow);
  const all = [...Array.from(new Set(b.T), (i): V3 => [s.Q[i * 3]!, s.Q[i * 3 + 1]!, s.Q[i * 3 + 2]!]), ...s.pierced()].sort((p, q) => p[2] - q[2]);
  const gather = (by: number): Layers => {
    const [group, walls]: [number[], [number, number][]] = [[], []];
    all.forEach(([, , z], i) => {
      const last = walls[walls.length - 1];
      if (last && z - last[0] <= by) last[1] = z;
      else {
        group.push(i);
        walls.push([z, z]);
      }
    });
    return { s, all, group, walls, by };
  };
  const got = gather(fine);
  const tall = (all[all.length - 1]?.[2] ?? 0) - (all[0]?.[2] ?? 0);
  const most = Math.round(Math.min(MOST, Math.max(LEAST, (WORK * tall) / (s.reach || 1))));
  return got.walls.length > most ? gather(Math.max(fine, tall / most)) : got;
}
/** 켜 k의 세 그림: 바닥 바로 위 · 가운데 · 천장 바로 밑 */
function cutsAt({ s, walls }: Layers, k: number): { a: number; t: number; e: number; cuts: [Cut, Cut, Cut] } {
  const [a, z] = [walls[k]![1], walls[k + 1]![0]];
  const t = z - a;
  const e = Math.min(1e-6, t / 8);
  return { a, t, e, cuts: [s.cut(a + e), s.cut((a + z) / 2), s.cut(z - e)] };
}

/** 부풀린 만큼(mm)과 위쪽을 정해 한 번 붓는다. fine은 이보다 가까운 높이를 하나로 보는 값 */
export function flood(b: Block, axes: readonly [V3, V3, V3], grow: number, fine: number): Flood {
  const layers = layersOf(b, axes, grow, fine);
  const { all, group, walls } = layers;
  const nodes: Node[] = [];
  const first: number[] = [];
  /** 앞 켜의 위 그림의 조각 → 그 켜의 조각(가운데 그림의 번호) */
  let back: number[] = [];
  let was: Cut;
  const lips = new Map<number, V3>();
  const lows: V3[] = [];
  const touch: Set<number>[] = [];
  /** 맨 아래와 맨 위의 너머: 부품이 없는 그림 */
  const none: Cut = { z: 0, n: 0, X: new Float64Array(0), Y: new Float64Array(0), U: new Float64Array(0), V: new Float64Array(0), tri: new Int32Array(0), face: new Int32Array(0), walk: new Int32Array(0), area: [Infinity], lo: 0, step: 1, bins: [], over: [] };
  /** 앞 켜의 위 그림 was와 이 켜의 아래 그림 c를 높이 z에서 잇는다. p0 · q0는 두 켜의 첫 조각의 번호 */
  const link = (c: Cut, k: number, p0: number, q0: number, to: readonly number[]): void => {
    const z = (walls[k]![0] + walls[k]![1]) / 2;
    const pairs = [...joined(was!, c)];
    // 턱은 아래의 조각이 둘 넘게 한 조각으로 이어지거나 바깥으로 열리는 데에만 있다
    const under = new Map<number, number>();
    for (const key of pairs) under.set(key % 1048576, (under.get(key % 1048576) ?? 0) + 1);
    for (const key of pairs) {
      const [f, g] = [Math.floor(key / 1048576), key % 1048576];
      // 짝을 찾지 못한 조각은 잇지 않는다: 바깥으로 치면 샌다고 하게 된다
      if ((back[f] ?? -1) < 0 || (to[g] ?? -1) < 0) continue;
      const [p, q] = [p0 + back[f]!, q0 + to[g]!];
      nodes[p]!.links.push({ to: q, z });
      nodes[q]!.links.push({ to: p, z });
      if (g && under.get(g)! < 2) continue;
      const at = lipAt(was!, f, c, g) ?? opening(was!, f, c, g, all.slice(group[k]!, group[k + 1] ?? all.length));
      if (at) lips.set(p * 4194304 + q, at);
    }
  };
  const outside = (k: number): void => {
    first.push(nodes.length);
    nodes.push({ k, f: 0, volume: 0, level: -Infinity, via: null, links: [] });
    lows.push([0, 0, 0]);
    touch.push(new Set());
  };
  was = none;
  back = [0];
  outside(-1);
  for (let k = 0; k + 1 < walls.length; k++) {
    const { t, e, cuts: [c0, c1, c2] } = cutsAt(layers, k);
    first.push(nodes.length);
    // 조각은 가운데 그림에서 센다: 켜의 끝에서 막 생긴 것은 끝자리보다 작아 보이지 않는다
    const [to0, to2] = [match(c0, c1), match(c2, c1)];
    const [from0, from2] = [to0, to2].map((to) => invert(to, c1.area.length)) as [number[], number[]];
    for (let f = 0; f < c1.area.length; f++) {
      let volume = 0;
      if (f) {
        const [p, q, r] = [c0.area[from0[f]!] ?? 0, c1.area[f]!, c2.area[from2[f]!] ?? 0];
        // 세 높이를 지나는 이차식을 a ~ z에서 적분한다
        const h = t / 2 - e || 1;
        volume = t * q + ((p + r - 2 * q) / (2 * h * h)) * (t ** 3 / 12);
        // 한 무리로 본 높이의 두께는 위아래 켜가 반씩 나눠 가진다
        volume += (p * (walls[k]![1] - walls[k]![0]) + r * (walls[k + 1]![1] - walls[k + 1]![0])) / 2;
      }
      nodes.push({ k, f, volume, level: f ? Infinity : -Infinity, via: null, links: [] });
      const low = from0[f]! > 0 ? inside(c0, from0[f]!) : f ? inside(c1, f) : ([0, 0, 0] as V3);
      lows.push(low);
      touch.push(new Set());
    }
    for (let i = 0; i < c1.n; i++) {
      const f = c1.face[i]!;
      if (f) touch[first[k + 1]! + f]!.add(b.body[b.T[c1.tri[i]! * 3]!]!);
    }
    link(c0, k, first[k]!, first[k + 1]!, to0);
    was = c2;
    back = to2;
  }
  if (walls.length) {
    outside(walls.length - 1);
    link(none, walls.length - 1, first[walls.length - 1]!, first[walls.length]!, [0]);
  }
  // ── 바깥에서 가장 낮은 길로 ──
  const heap = new Heap((p, q) => nodes[p]!.level - nodes[q]!.level);
  nodes.forEach((x, i) => x.f || heap.push(i));
  const shut = new Uint8Array(nodes.length);
  for (let i = heap.pop(); i !== undefined; i = heap.pop()) {
    if (shut[i]) continue;
    shut[i] = 1;
    for (const { to, z } of nodes[i]!.links) {
      const x = nodes[to]!;
      const level = Math.max(nodes[i]!.level, z);
      if (shut[to] || level >= x.level) continue;
      x.level = level;
      // 넘치는 데: 물의 겉이 처음 바깥과 만나는 자리
      x.via = nodes[i]!.via && nodes[i]!.level >= z ? nodes[i]!.via : { z, k: i, f: to };
      heap.push(to);
    }
  }
  // ── 잠긴 조각들을 이어 고임으로 ──
  const wet = (x: Node): boolean => x.f > 0 && x.level > walls[x.k]![1] + 1e-9;
  const seen = new Uint8Array(nodes.length);
  const pools: Flood['pools'] = [];
  nodes.forEach((x0, i0) => {
    if (seen[i0] || !wet(x0)) return;
    seen[i0] = 1;
    const list = [i0];
    for (let q = 0; q < list.length; q++) for (const { to } of nodes[list[q]!]!.links) if (!seen[to] && wet(nodes[to]!)) list.push(to), (seen[to] = 1);
    const low = list.reduce((m, i) => (nodes[i]!.k < nodes[m]!.k ? i : m));
    const { level, via } = x0;
    const lip = via ? (lips.get(Math.min(via.k, via.f) * 4194304 + Math.max(via.k, via.f)) ?? null) : null;
    const base = walls[nodes[low]!.k]![1];
    const parts = new Set(list.flatMap((i) => [...touch[i]!]));
    pools.push({ volume: list.reduce((n, i) => n + nodes[i]!.volume, 0), level, low3: [lows[low]![0], lows[low]![1], base], lip3: lip && [lip[0], lip[1], level], low: [0, 0, 0], lip: null, deep: level < Infinity ? level - base : Math.max(...list.map((i) => walls[nodes[i]!.k + 1]![0])) - base, parts: [...parts].sort((p, q) => p - q), nodes: list.map((i) => ({ k: nodes[i]!.k, f: nodes[i]!.f, top: !nodes[i]!.links.some(({ to }) => nodes[to]!.k > nodes[i]!.k && wet(nodes[to]!)) })) });
  });
  return { pools, layers: walls.length, by: layers.by };
}
const invert = (to: readonly number[], n: number): number[] => {
  const out = new Array<number>(n).fill(-1);
  to.forEach((g, f) => {
    if (g >= 0) out[g] = f;
  });
  return out;
};
/** 한 켜의 두 그림에서 같은 조각: 이웃한 두 삼각형이 만나는 귀가 같은 것(삼각형 하나는 여러 조각에 걸치지만, 두 평면이 만나는 줄은 한 높이에서 한 점이다) */
function match(a: Cut, b: Cut): number[] {
  const corners = (c: Cut, see: (key: number, f: number) => void): void => cornersOf(c).end.forEach((key, i) => see(key, c.face[i]!));
  const at = new Map<number, number>();
  corners(b, (key, f) => {
    at.set(key, f);
  });
  const votes: Map<number, number>[] = a.area.map(() => new Map());
  corners(a, (key, f) => {
    const g = at.get(key);
    if (g !== undefined) votes[f]!.set(g, (votes[f]!.get(g) ?? 0) + 1);
  });
  return votes.map((v, f) => (f ? [...v].sort((p, q) => q[1] - p[1])[0]?.[0] ?? -1 : 0));
}
/** 조각 f 안의 한 자리: 테두리의 가운데가 안이면 그것, 아니면 가장 긴 토막에서 들어간 데 */
function inside(c: Cut, f: number): V3 {
  let [x, y, l, best, at] = [0, 0, 0, 0, 0];
  for (let i = 0; i < c.n; i++) {
    if (c.face[i] !== f) continue;
    const d = Math.hypot(c.U[i]! - c.X[i]!, c.V[i]! - c.Y[i]!);
    x += ((c.X[i]! + c.U[i]!) / 2) * d;
    y += ((c.Y[i]! + c.V[i]!) / 2) * d;
    l += d;
    if (d > best) [best, at] = [d, i];
  }
  if (l > 0 && locate(c, x / l, y / l) === f) return [x / l, y / l, c.z];
  const [mx, my] = [(c.X[at]! + c.U[at]!) / 2, (c.Y[at]! + c.V[at]!) / 2];
  const [nx, ny] = [(c.V[at]! - c.Y[at]!) / (best || 1), (c.X[at]! - c.U[at]!) / (best || 1)];
  let step = best / 2;
  while (step > 1e-4 && locate(c, mx + nx * step, my + ny * step) !== f) step /= 2;
  return [mx + nx * step, my + ny * step, c.z];
}
/** 아래 그림의 조각 f가 위 그림의 조각 g로 열리는 데: 아래에서는 벽인데 위에서는 g인 자리들의 가운데 것. 거꾸로 위가 좁으면 그쪽에서 */
function lipAt(a: Cut, f: number, b: Cut, g: number): V3 | null {
  const found = (s: Cut, own: number, o: Cut, want: number): V3[] => {
    const out: V3[] = [];
    if (!own) return out;
    for (let i = 0; i < s.n; i++) {
      if (s.face[i] !== own) continue;
      const [dx, dy] = [s.U[i]! - s.X[i]!, s.V[i]! - s.Y[i]!];
      const l = Math.hypot(dx, dy);
      if (!(l > 1e-6)) continue;
      const by = 0.01;
      for (const t of [0.5, 0.02, 0.98]) {
        const [x, y] = [s.X[i]! + dx * t, s.Y[i]! + dy * t];
        // 왼쪽(살)으로 비킨 자리가 저쪽에서는 비었다
        if (locate(o, x - (dy / l) * by, y + (dx / l) * by) === want) out.push([x, y, s.z]);
      }
    }
    return out;
  };
  const l = found(a, f, b, g);
  const m = l.length ? l : found(b, g, a, f);
  if (!m.length) return null;
  const c = [0, 1].map((k) => m.reduce((n, p) => n + p[k]!, 0) / m.length);
  return m.reduce((x, p) => (Math.hypot(p[0] - c[0]!, p[1] - c[1]!) < Math.hypot(x[0] - c[0]!, x[1] - c[1]!) ? p : x));
}
/** 기운 자세에서는 귀 하나에서 열린다: 그 높이의 꼭짓점이나 뚫은 자리 가운데 두 조각의 테두리에 함께 가장 가까운 것 */
function opening(a: Cut, f: number, b: Cut, g: number, spots: readonly V3[]): V3 | null {
  const far = (c: Cut, want: number, [x, y]: V3): number => {
    let best = want ? Infinity : 0;
    for (let i = 0; i < c.n; i++) {
      if (c.face[i] !== want) continue;
      const [dx, dy] = [c.U[i]! - c.X[i]!, c.V[i]! - c.Y[i]!];
      const l = dx * dx + dy * dy;
      const t = l > 0 ? Math.max(0, Math.min(1, ((x - c.X[i]!) * dx + (y - c.Y[i]!) * dy) / l)) : 0;
      best = Math.min(best, Math.hypot(c.X[i]! + dx * t - x, c.Y[i]! + dy * t - y));
    }
    return best;
  };
  let [got, d]: [V3 | null, number] = [null, Infinity];
  for (const p of spots) {
    const h = Math.max(far(a, f, p), far(b, g, p));
    if (h < d) [got, d] = [p, h];
  }
  return got;
}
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

// ───────────────────────── 답 ─────────────────────────

/** 위쪽으로 세운 좌표축 */
export function axesOf(up: V3): [V3, V3, V3] {
  const z = unit(up);
  // 축이 좌표축과 나란하면 선들이 한 줄에 놓인다: 옆으로는 조금 돌려 둔다
  const x0 = unit(cross(Math.abs(z[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], z));
  const y0 = cross(z, x0);
  const [c, s] = [Math.cos(0.3719), Math.sin(0.3719)];
  const x = [0, 1, 2].map((k) => x0[k]! * c + y0[k]! * s) as V3;
  return [x, cross(z, x), z];
}

/** 고임마다의 옆과 윗면: 켜마다 두 끝의 그림에서 같은 귀끼리 이은 띠와, 위가 열린 켜의 뚜껑. 그리기만 하므로 켜를 성글게 나눠 따로 붓고, 답과는 자리로 잇는다 */
function skins(b: Block, axes: readonly [V3, V3, V3], grow: number, fine: number): { pools: Flood['pools']; skin: number[][] } {
  const { pools } = flood(b, axes, grow, fine);
  const of = new Map<string, number>();
  const tops = new Set<string>();
  const wanted = new Set<number>();
  pools.forEach((p, i) => p.nodes.forEach(({ k, f, top }) => {
    of.set(`${k},${f}`, i);
    wanted.add(k);
    if (top) tops.add(`${k},${f}`);
  }));
  const out = pools.map((): number[] => []);
  const corners = (c: Cut): Map<number, V3> => new Map(Array.from(cornersOf(c).end, (key, i) => [key, [c.U[i]!, c.V[i]!, c.z]]));
  const layers = layersOf(b, axes, grow, fine);
  for (const k of [...wanted].sort((p, q) => p - q)) {
    const [a, m, c] = cutsAt(layers, k).cuts;
    const [lo, hi] = [corners(a), corners(c)];
    const own = cornersOf(m);
    for (let i = 0; i < m.n; i++) {
      const list = out[of.get(`${k},${m.face[i]}`) ?? -1];
      const [before, after] = [own.end[own.before[i]!]!, own.end[i]!];
      if (!list) continue;
      const [p, q, r, s] = [lo.get(before), lo.get(after), hi.get(after), hi.get(before)];
      if (p && q && r && s) list.push(...p, ...r, ...q, ...p, ...s, ...r);
    }
    // 뚜껑: 위 그림을 꼭짓점의 y마다 끊은 사다리꼴로
    const to = match(m, c);
    m.area.forEach((_, f) => {
      const key = `${k},${f}`;
      if (!tops.has(key) || (to[f] ?? -1) < 0) return;
      const own = Array.from({ length: c.n }, (_, i) => i).filter((i) => c.face[i] === to[f]);
      const ys = [...new Set(own.map((i) => c.Y[i]!))].sort((p, q) => p - q);
      const list = out[of.get(key)!]!;
      for (let i = 1; i < ys.length; i++) {
        const [y0, y1] = [ys[i - 1]!, ys[i]!];
        if (y1 - y0 < 1e-6) continue;
        const y = (y0 + y1) / 2;
        const x = (e: number, v: number): number => c.X[e]! + ((c.U[e]! - c.X[e]!) * (v - c.Y[e]!)) / (c.V[e]! - c.Y[e]!);
        const hit = own.filter((e) => c.Y[e]! > y !== c.V[e]! > y).sort((p, q) => x(p, y) - x(q, y));
        for (let q = 0; q + 1 < hit.length; q += 2) {
          const [l, r] = [hit[q]!, hit[q + 1]!];
          const [A, B, C, D]: [V3, V3, V3, V3] = [[x(l, y0), y0, c.z], [x(r, y0), y0, c.z], [x(r, y1), y1, c.z], [x(l, y1), y1, c.z]];
          list.push(...A, ...B, ...C, ...A, ...C, ...D);
        }
      }
    });
  }
  return { pools, skin: out };
}

export function findPools(ask: DrainAsk, b: Block = blockOf(ask)): DrainResult {
  if (b.open.length || !b.T.length) return { open: b.open, pools: [], small: { n: 0, volume: 0 }, over: [], step: 0 };
  const axes = axesOf(ask.up);
  const grow = Math.max(ask.pass, 0.02) / 2;
  const fine = 1e-5;
  const one = flood(b, axes, grow, fine);
  const world = (p: V3): V3 => [0, 1, 2].map((k) => axes[0][k]! * p[0] + axes[1][k]! * p[1] + axes[2][k]! * p[2] + b.o[k]!) as V3;
  type Got = Flood['pools'][number];
  const same = (p: Got, l: readonly Got[]): Got | undefined => {
    const near = l.filter((q) => Math.abs(q.low3[2] - p.low3[2]) < 6 * grow && (q.level === p.level || Math.abs(q.level - p.level) < 6 * grow) && q.parts.some((x) => p.parts.includes(x)));
    return near.sort((q, r) => Math.hypot(q.low3[0] - p.low3[0], q.low3[1] - p.low3[1]) - Math.hypot(r.low3[0] - p.low3[0], r.low3[1] - p.low3[1]))[0];
  };
  /** 달리 부풀린 한 벌(한 번만 셈한다) */
  const less = new Map<number, Got[]>();
  const at = (f: number): Got[] => {
    const had = less.get(f) ?? flood(b, axes, grow * f, fine).pools;
    less.set(f, had);
    return had;
  };
  const back = (l: readonly { f: number; v: number }[]): number => l.reduce((n, { f, v }) => n + v * l.reduce((m, q) => (q.f === f ? m : (m * q.f) / (q.f - f)), 1), 0);
  /** p를 부풀리지 않은 때로 되돌릴 두 벌. 덜 부풀리면 좁은 틈이 열려 다른 고임이 되기도 한다: 세 벌이 한 줄로 이어지는 것만 쓴다. 좁게 본 두 벌은 멀리 내다보면 끝자리가 커지니 곧은 줄로 */
  const less2 = (p: Got): { l: { f: number; q: Got }[]; low: number; flat: (get: (q: Got) => number) => number } => {
    for (const [f, g] of BACK) {
      const [q, r] = [same(p, at(f)), same(p, at(g))];
      if (!q || !r) continue;
      const on = (v: number, w: number, x: number, tol: number): boolean => Math.abs(v + ((w - v) * (1 - g)) / (1 - f) - x) <= tol;
      if (!on(p.volume, q.volume, r.volume, 0.03 * p.volume) || (p.level < Infinity && !on(p.level, q.level, r.level, 0.2 * grow))) continue;
      const l = g < 0.5 ? [{ f, q }, { f: g, q: r }] : [{ f: g, q: r }];
      // 가장 낮은 귀는 부풀린 만큼에 따라 다른 귀로 옮겨 가기도 한다: 그때는 덜 부풀린 둘로만 내다본다
      const steady = on(p.low3[2], q.low3[2], r.low3[2], 0.05 * grow);
      /** 옆으로의 자리도 세 벌이 이어질 때만 되돌린다(다른 귀로 옮겨 간 것은 그대로) */
      const flat = (get: (q: Got) => number): number => (on(get(p), get(q), get(r), 0.05 * grow) ? back([{ f: 1, v: get(p) }, { f: g, v: get(r) }]) : get(p));
      return { l, flat, low: back([...(steady ? [{ f: 1, v: p.low3[2] }] : [{ f, v: q.low3[2] }]), { f: g, v: r.low3[2] }]) };
    }
    return { l: [], low: p.low3[2], flat: (get) => get(p) };
  };
  let [bottom, top] = [Infinity, -Infinity];
  for (let i = 0; i < b.P.length; i += 3) {
    const z = b.P[i]! * axes[2][0] + b.P[i + 1]! * axes[2][1] + b.P[i + 2]! * axes[2][2];
    [bottom, top] = [Math.min(bottom, z), Math.max(top, z)];
  }
  const drawn = skins(b, axes, grow, (top - bottom) / 200);
  const [F, I] = [Float32Array.from(b.P), Uint32Array.from(b.T)];
  const bvh = buildBvh('triangle', F, I);
  const list = one.pools.map((p): Pool => {
    const { l, low: base, flat } = less2(p);
    const fit = (get: (q: Got) => number): number => back([{ f: 1, v: get(p) }, ...l.map((x) => ({ f: x.f, v: get(x.q) }))]);
    const [volume, level] = [fit((q) => q.volume), p.level < Infinity ? fit((q) => q.level) : Infinity];
    let low = world([flat((q) => q.low3[0]), flat((q) => q.low3[1]), base]);
    // 가장 낮은 자리의 조금 위에서 밑으로 쏘아 처음 만나는 살
    const o = [0, 1, 2].map((k) => low[k]! - b.o[k]! + axes[2][k]! * 2 * grow) as V3;
    const down = raycastTriangles(bvh, F, I, o, axes[2].map((v) => -v), 20 * grow + 1);
    const up = p.lip3 ? null : raycastTriangles(bvh, F, I, o, axes[2]);
    const owner = (h: { tri: number } | null): number => (h ? b.body[b.T[h.tri * 3]!]! : -1);
    const floor = owner(down);
    // 뚫을 자리는 그 살의 겉에
    if (down && Math.abs(down.t - 2 * grow) < 1.5 * grow) low = [0, 1, 2].map((k) => o[k]! + b.o[k]! - axes[2][k]! * down.t) as V3;
    // 꼭 수평인 바닥과 뚜껑은 자른 그림에 나오지 않는다
    const parts = [...new Set([...p.parts, floor, owner(up)])].filter((x) => x >= 0).sort((q, r) => q - r);
    const half = Math.min((p.level < Infinity ? p.level - p.low3[2] : p.deep) / 2, 20 * grow);
    const from = [0, 1, 2].map((k) => low[k]! - b.o[k]! + axes[2][k]! * half) as V3;
    const sides = Array.from({ length: 16 }, (_, q) => {
      const w = (q * Math.PI) / 8 + 0.1;
      const h = raycastTriangles(bvh, F, I, from, [0, 1, 2].map((k) => axes[0][k]! * Math.cos(w) + axes[1][k]! * Math.sin(w)));
      return owner(h);
    });
    // 기울인 관에서는 몇 줄이 바닥에 닿는다
    const around = [...new Set(sides)].filter((x) => x !== floor);
    const at = world([p.low3[0], p.low3[1], p.low3[2]]);
    const seen = drawn.pools.indexOf(same(p, drawn.pools)!);
    const own = drawn.skin[seen] ?? [];
    const skin = new Float32Array(own.length);
    for (let k = 0; k < skin.length; k += 3) skin.set(sub(world(own.slice(k, k + 3) as V3), at), k);
    return { volume, low, lip: p.lip3 && world([flat((q) => (q.lip3 ?? p.lip3!)[0]), flat((q) => (q.lip3 ?? p.lip3!)[1]), level]), deep: level < Infinity ? level - base : fit((q) => q.deep), parts, floor: floor < 0 ? (parts[0] ?? -1) : floor, round: around.length === 1 && sides.filter((x) => x === around[0]).length > 8 ? around[0]! : sides.every((x) => x === floor) ? floor : -1, skin, at };
  });
  const big = list.filter((p) => p.volume >= ask.least).sort((p, q) => q.volume - p.volume);
  const small = list.filter((p) => p.volume < ask.least);
  return { open: [], pools: big, small: { n: small.length, volume: small.reduce((n, p) => n + p.volume, 0) }, over: overlaps(b, axes, SUNK), step: one.by };
}

/** 위쪽을 swing(라디안) 안에서 기울여 고이는 것이 가장 적은 자세를 찾는다: 고른 방향 예순하나에서 본 뒤 가장 나은 것 둘레를 좁힌다. 막힌 빈 데는 기울여도 빠지지 않으니 세지 않는다 */
export function bestPose(ask: DrainAsk, swing: number, onProgress: (done: number, total: number) => void = () => {}, b: Block = blockOf(ask)): { now: Pose; best: Pose } {
  const [x, y, z] = axesOf(ask.up);
  const grow = Math.max(ask.pass, 0.02) / 2;
  let far = 0;
  for (let i = 0; i < b.P.length; i += 3) far = Math.max(far, Math.hypot(b.P[i]!, b.P[i + 1]!, b.P[i + 2]!));
  // 견주기만 하므로 가까운 높이들은 하나로 본다(부품 크기의 300분의 1. 넓이는 위아래로 나눠 더한다)
  const see = (up: V3): Pose => ({ up, volume: flood(b, axesOf(up), grow, far / 150).pools.reduce((n, p) => n + (p.level < Infinity ? p.volume : 0), 0) });
  const lean = (from: readonly [V3, V3, V3], a: number, w: number): V3 => unit([0, 1, 2].map((k) => from[2][k]! * Math.cos(a) + (from[0][k]! * Math.cos(w) + from[1][k]! * Math.sin(w)) * Math.sin(a)) as V3);
  const total = 61 + 24;
  let done = 0;
  const step = (p: Pose): Pose => {
    onProgress(++done, total);
    return p;
  };
  const now = step(see(ask.up));
  let best = now;
  const better = (p: Pose): boolean => p.volume < best.volume - Math.max(1e-6 * now.volume, 1e-9);
  for (let r = 1; r <= 4; r++) for (let i = 0; i < 6 * r; i++) {
    const p = step(see(lean([x, y, z], (swing * r) / 4, (i * Math.PI) / (3 * r) + 0.13)));
    if (better(p)) best = p;
  }
  for (let by = swing / 8, turn = 0; turn < 4; by /= 2, turn++) {
    const from = axesOf(best.up);
    for (let i = 0; i < 6; i++) {
      const up = lean(from, by, (i * Math.PI) / 3 + 0.5 * turn);
      done++;
      if (dot(up, z) < Math.cos(swing)) continue;
      const p = see(up);
      onProgress(done, total);
      if (better(p)) best = p;
    }
  }
  return { now, best };
}
