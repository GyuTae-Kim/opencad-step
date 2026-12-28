/**
 * 걸어 놓으면 액이 고이는 데(612차 — 순수, DOM 없음. 워커 drain.worker.ts가 화면 밖에서 돌린다): 위쪽을 정하면, 담갔다 꺼낸 부품들에서 액이 빠지지 못하고 남는 자리마다 부피와 넘치는 높이를 낸다. 공기는 뒤집어 같은 셈이다.
 *
 * - 고임의 뜻: 빈 데의 한 점에서 바깥으로 가는 길이 모두 그 점보다 높은 데를 지나면 거기에 액이 남는다. 그 길들 가운데 가장 낮게 넘는 높이가 넘치는 턱이다. 바깥으로 가는 길이 없으면 막힌 빈 데다
 * - 부품들을 낮은 데서 높은 데로 훑으며, 자른 그림의 빈 데를 이어진 조각으로 나누고 위아래로 이어 턱을 넘는 가장 낮은 길을 찾는다. 꼴이 바뀌는 높이 사이에서 넓이는 높이의 이차식이라 부피가 바로 나온다(칸으로 나눠 어림하지 않는다 — drainflood.ts)
 * - 지나가지 못하는 틈: 부품마다 겉을 틈의 반만큼 부풀려, 그보다 좁은 데가 막히게 한다. 맞닿은 두 부품도 그래서 샌 것이 아니다. 부품마다 부풀리는 만큼을 조금씩 달리해 한 평면에 놓인 두 면이 겹치지 않게 한다
 *   부푼 만큼 줄어든 부피와 높이는, 달리 부풀린 셈 둘 ~ 넷을 더 해 부풀리지 않은 때로 되돌린다. 되돌린 답이 갈리면 어림이라고 말한다
 * - 겹친 부품은 합친 모양으로 본다(끼워 넣은 볼트). 닫히지 않은 부품이 있으면 셈하지 않는다
 */
import { buildBvh, raycastTriangles } from 'opencad-viewer3d/bvh';
import { type FloodPool, flood, knit, type Knit, overlaps, swell, type Swollen } from './drainflood';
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
  /** 넣은 값에 가까운 틈이 막아 줘서 남는다(조금만 더 벌어지면 샌다) */
  near: boolean;
  /** 부풀린 양을 끝까지 되돌리지 못했다: 어림이고, 실제는 더 많을 수 있다 */
  rough: boolean;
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

/** 이보다 가까운 높이는 하나로 본다(mm) */
const FINE = 1e-5;
/** 0.1 mm 칸 하나보다 적은 고임(mm³)은 맞닿은 면들 사이의 끝자리다: 적어서 뺀 것으로도 세지 않는다 */
const DUST = 1e-3;
/** 겹쳤다고 볼 깊이의 반(mm): 둥근 두 면을 삼각형으로 본 어긋남보다 크게 */
const SUNK = 0.1;
/** 부풀리지 않은 때로 되돌릴 때 보는 벌들: 먼저 덜 부풀린 둘로. 그러면 새는 틈이 있으면 조금만 덜 부풀린 넷으로, 그래도 새면 조금 더 부풀린 넷으로(막힌 틈은 그대로 막혀 있다) */
const BACK = [[0.7, 0.4], [0.95, 0.9, 0.85, 0.8], [1.05, 1.1, 1.15, 1.2]] as const;

// ───────────────────────── 부품들 ─────────────────────────

/** 모든 부품을 한 벌로: 꼭짓점의 자리(mm), 삼각형, 모서리 */
export interface Block extends Knit {
  P: Float64Array;
  /** 꼭짓점마다, 1만큼 부풀릴 때 가는 벡터: 거기 모인 면들이 저마다 1만큼 밖으로 옮겨진다 */
  D: Float64Array;
  /** 꼭짓점의 부품 */
  body: Int32Array;
  T: Int32Array;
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
  return { P: at, D: outward(at, tris), body: Int32Array.from(body), T: Int32Array.from(tris), ...knit(tris, at.length / 3), open, o };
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

export function findPools(ask: DrainAsk, b: Block = blockOf(ask)): DrainResult {
  if (b.open.length || !b.T.length) return { open: b.open, pools: [], small: { n: 0, volume: 0 }, over: [], step: 0 };
  const axes = axesOf(ask.up);
  const grow = Math.max(ask.pass, 0.02) / 2;
  const one = flood(swell(b, grow), axes, FINE);
  const world = (p: V3): V3 => [0, 1, 2].map((k) => axes[0][k]! * p[0] + axes[1][k]! * p[1] + axes[2][k]! * p[2] + b.o[k]!) as V3;
  type Got = FloodPool;
  const same = (p: Got, l: readonly Got[]): Got | undefined => {
    const near = l.filter((q) => Math.abs(q.low3[2] - p.low3[2]) < 6 * grow && (q.level === p.level || Math.abs(q.level - p.level) < 6 * grow) && q.parts.some((x) => p.parts.includes(x)));
    return near.sort((q, r) => Math.hypot(q.low3[0] - p.low3[0], q.low3[1] - p.low3[1]) - Math.hypot(r.low3[0] - p.low3[0], r.low3[1] - p.low3[1]))[0];
  };
  /** 달리 부풀린 한 벌(한 번만 셈한다) */
  const less = new Map<number, Got[]>();
  const at = (f: number): Got[] => {
    const had = less.get(f) ?? flood(swell(b, grow * f), axes, FINE).pools;
    less.set(f, had);
    return had;
  };
  const back = (l: readonly { f: number; v: number }[]): number => l.reduce((n, { f, v }) => n + v * l.reduce((m, q) => (q.f === f ? m : (m * q.f) / (q.f - f)), 1), 0);
  interface Trail {
    volume: number;
    level: number;
    deep: number;
    low: number;
    flat: (get: (q: Got) => number) => number;
    near: boolean;
    rough: boolean;
  }
  /** p를 부풀리지 않은 때로 되돌린 값들. 덜 부풀리면 좁은 틈이 열려 다른 고임이 되기도 한다: 이어지는 벌들만 쓴다 */
  const trail = (p: Got): Trail => {
    for (const set of BACK) {
      const l = set.map((f) => ({ f: f as number, q: same(p, at(f)) }));
      if (l.some(({ q }) => !q)) continue;
      const own = [{ f: 1, q: p }, ...(l as { f: number; q: Got }[])];
      const [{ f, q }, { f: g, q: r }] = [own[1]!, own[own.length - 1]!];
      const on = (v: number, w: number, x: number, tol: number): boolean => Math.abs(v + ((w - v) * (1 - g)) / (1 - f) - x) <= tol;
      if (!on(p.volume, q.volume, r.volume, 0.03 * p.volume) || (p.level < Infinity && !on(p.level, q.level, r.level, 0.2 * grow))) continue;
      const fit = (list: typeof own, get: (q: Got) => number): number => back(list.map((x) => ({ f: x.f, v: get(x.q) })));
      /** 높이는 부풀린 만큼에 따라 곧게 변한다: 가까운 벌들에서는 두 끝으로만 */
      const line = own.length > 3 ? [own[0]!, own[own.length - 1]!] : own;
      // 꼴이 그대로면 양은 부풀린 만큼의 삼차식이다. 가까운 벌들에서 멀리 내다보면 작은 꺾임도 커지니, 다른 넷으로 봐도 답이 같을 때만 믿는다. 새는 문턱에서 먼 쪽의 넷을 쓴다
      const four = own.length > 3 ? [own.slice(0, 4), own.slice(1)] : [own];
      if (f > 1) four.reverse();
      const [first, other] = four.map((x) => fit(x, (y) => y.volume)) as [number, number?];
      const off = other === undefined ? 0 : Math.abs(first - other) / p.volume;
      const volume = off < 0.002 ? first : off < 0.02 ? Math.max(first, other!) : fit(line, (x) => x.volume);
      // 가장 낮은 귀는 부풀린 만큼에 따라 다른 귀로 옮겨 가기도 한다: 그때는 덜 부풀린 둘로만 내다본다
      const steady = on(p.low3[2], q.low3[2], r.low3[2], 0.05 * grow);
      /** 옆으로의 자리도 이어질 때만 되돌린다(다른 귀로 옮겨 간 것은 그대로) */
      const flat = (get: (q: Got) => number): number => (on(get(p), get(q), get(r), 0.05 * grow) ? back([{ f: 1, v: get(p) }, { f: g, v: get(r) }]) : get(p));
      const low = back([...(steady ? [{ f: 1, v: p.low3[2] }] : [{ f, v: q.low3[2] }]), { f: g, v: r.low3[2] }]);
      const level = p.level < Infinity ? fit(line, (x) => x.level) : Infinity;
      return { volume, level, deep: level < Infinity ? level - low : fit(line, (x) => x.deep), low, flat, near: f > 1, rough: off >= 0.002 };
    }
    return { volume: p.volume, level: p.level, deep: p.deep, low: p.low3[2], flat: (get) => get(p), near: true, rough: true };
  };
  let [bottom, top] = [Infinity, -Infinity];
  for (let i = 0; i < b.P.length; i += 3) {
    const z = b.P[i]! * axes[2][0] + b.P[i + 1]! * axes[2][1] + b.P[i + 2]! * axes[2][2];
    [bottom, top] = [Math.min(bottom, z), Math.max(top, z)];
  }
  // 그리기만 하므로 높이를 성글게 나눠 따로 붓고, 답과는 자리로 잇는다
  const drawn = flood(swell(b, grow), axes, (top - bottom) / 200, 'draw').pools;
  const [F, I] = [Float32Array.from(b.P), Uint32Array.from(b.T)];
  const bvh = buildBvh('triangle', F, I);
  const list = one.pools.filter((p) => p.volume > DUST).map((p): Pool => {
    const { volume, level, deep, low: base, flat, near, rough } = trail(p);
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
    const own = same(p, drawn)?.skin ?? [];
    const skin = new Float32Array(own.length);
    for (let k = 0; k < skin.length; k += 3) skin.set(sub(world(own.slice(k, k + 3) as V3), at), k);
    return { volume, low, lip: p.lip3 && world([flat((q) => (q.lip3 ?? p.lip3!)[0]), flat((q) => (q.lip3 ?? p.lip3!)[1]), level]), deep, parts, floor: floor < 0 ? (parts[0] ?? -1) : floor, round: around.length === 1 && sides.filter((x) => x === around[0]).length > 8 ? around[0]! : sides.every((x) => x === floor) ? floor : -1, skin, at, near, rough };
  });
  const big = list.filter((p) => p.volume >= ask.least).sort((p, q) => q.volume - p.volume);
  const small = list.filter((p) => p.volume < ask.least);
  return { open: [], pools: big, small: { n: small.length, volume: small.reduce((n, p) => n + p.volume, 0) }, over: overlaps(b, SUNK), step: one.by };
}

/** 위쪽을 swing(라디안) 안에서 기울여 고이는 것이 가장 적은 자세를 찾는다: 고른 방향 예순하나에서 본 뒤 가장 나은 것 둘레를 좁힌다. 막힌 빈 데는 기울여도 빠지지 않으니 세지 않는다 */
export function bestPose(ask: DrainAsk, swing: number, onProgress: (done: number, total: number) => void = () => {}, b: Block = blockOf(ask)): { now: Pose; best: Pose } {
  const [x, y, z] = axesOf(ask.up);
  const g: Swollen = swell(b, Math.max(ask.pass, 0.02) / 2);
  const see = (up: V3): Pose => ({ up, volume: flood(g, axesOf(up), FINE).pools.reduce((n, p) => n + (p.level < Infinity ? p.volume : 0), 0) });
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
