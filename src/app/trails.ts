/**
 * 분해도의 따라간 선(580차 — 순수, DOM 없음. 투영도 워커 조각): 떨어뜨린 부품마다 제가 놓였던 자리까지 가는 일점쇄선을 긋는다.
 *
 * - 제자리는 그 부품이 닿아 있던 부품 위의 자리다. 분해 보기는 밑판까지 모든 부품을 조립 가운데에서 떼어 놓으므로, 조립했을 때의 좌표에는 아무것도 없을 수 있다. 볼트의 선은 축을 따라 (옮겨 간) 판의 구멍까지 간다.
 *   닿아 있던 부품이 움직이지 않았으면 조립했을 때의 좌표와 같다. 닿은 것도 가까운 것도 없는 부품은 가장 큰 부품에서 보아 제가 있던 자리까지다
 * - 선은 부품의 한 점이 옮겨 간 길이다: 떨어져 나온 쪽 끝의 점에서, 같은 점이 제자리에 있을 때까지. 제자리에서 그 끝이 끼워진 부품의 건너편으로 나가 있으면(판을 지나 나온 볼트 끝) 그 부품의 먼 면까지만 긋는다. 그 점은 옮긴 방향으로 난 부품의 축 위, 없으면 그 방향에서 본 가운데 위에 있다
 * - 어느 부품까지 잇는지: 옮긴 방향에서 보아 그 부품을 다 두르는 것(볼트에게 판). 같은 줄에 그런 것이 여럿이면 가장 먼 것까지 한 줄이고, 그런 것이 없으면 맞닿은 것 가운데 덜 떨어진 하나
 * - 함께 움직인 부품끼리는 긋지 않는다: 통째로 떨어진 하위 조립은 밖의 것과 닿은 부품에서만 선이 나온다
 * - 한 직선 위의 것은 하나로 잇는다(lanesOf). 부품에 가린 데를 빼는 것은 투영도의 가림 셈(project.ts Front.open)이다
 *
 * SOLIDWORKS의 분해선은 핀과 구멍을 잇고 상자의 가운데에서 시작한다(도움말의 검색 요지). Inventor의 자취는 옮긴 길과 거리를 보인다(도움말을 읽음). 어느 부품까지 잇는지와 아래 값은 스스로 정한 것이다.
 *
 * 일의 양: 형상마다 꼭짓점 × 방향 200(tipsOf), 상자가 닿는 부품의 쌍마다 작은 쪽의 상자에 드는 큰 쪽의 삼각형을 나무에서 찾기와 끝점 많아야 200, 부품마다 제 삼각형을 한 번
 */
import { type Axle, axles } from './centers';
import type { P2 } from './outline';
import { Boxes } from './project';
import type { CutNames, CutPart } from './sectioncut';

type V3 = [number, number, number];
/** 분해해 놓은 것: 부품마다 옮긴 거리(세계 — 그물의 행렬에는 이미 들어 있다)와, 한 자리에 놓여 함께 움직이는 부품들 */
export interface Apart {
  by: V3[];
  seats: number[][];
}
/** 선 하나(떨어뜨린 자리의 세계 좌표): 제자리에서 지금 자리까지. seat은 몇 번째 자리의 부품인지 */
export interface Trail {
  from: V3;
  to: V3;
  seat: number;
}
/** 그림에서 한 직선: 지나는 점과 방향, 그 위에 그을 구간들(점에서 잰 거리) */
export interface Lane {
  o: P2;
  way: P2;
  spans: [number, number][];
}

/** 닿은 것으로 볼 틈: 조립 크기의 이 몫 + 작은 부품에서 가장 얇은 쪽의 이 몫 */
const NEAR = 5e-4;
const THIN = 0.02;
/** 닿은 것이 없는 부품이 둘러볼 거리(조립 크기의 몫) */
const AROUND = 0.03;
/** 가운데로 난 축으로 볼 어긋남(옮긴 방향에 직각인 반폭의 몫) */
const MIDDLE = 0.03;
/** 축이 옮긴 방향과 나란한 것으로 볼 각 */
const PARALLEL = 1e-3;

const dot = (a: readonly number[], b: readonly number[]): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const cross = (a: readonly number[], b: readonly number[]): V3 => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
const sub = (a: readonly number[], b: readonly number[]): V3 => [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!];
const along = (a: readonly number[], d: readonly number[], t: number): V3 => [a[0]! + d[0]! * t, a[1]! + d[1]! * t, a[2]! + d[2]! * t];
const len = (a: readonly number[]): number => Math.hypot(a[0]!, a[1]!, a[2]!);
/** e에 직각인 두 방향 */
const across = (e: V3): [V3, V3] => {
  const k = [0, 1, 2].reduce((m, i) => (Math.abs(e[i]!) < Math.abs(e[m]!) ? i : m), 0);
  const p = cross(e, [k === 0 ? 1 : 0, k === 1 ? 1 : 0, k === 2 ? 1 : 0]);
  const l = len(p);
  const u = p.map((v) => v / l) as V3;
  return [u, cross(e, u)];
};
/** 부품의 끝을 미리 봐 둘 방향들: 여섯 축과, 구를 고르게 나눈 것(나선) */
const WAYS = /* @__PURE__ */ [0, 1, 2].flatMap((k) => [1, -1].map((v): V3 => [k === 0 ? v : 0, k === 1 ? v : 0, k === 2 ? v : 0])).concat(
  Array.from({ length: 194 }, (_, i): V3 => {
    const z = 1 - (2 * i + 1) / 194;
    const [r, t] = [Math.sqrt(1 - z * z), i * Math.PI * (3 - Math.sqrt(5))];
    return [r * Math.cos(t), r * Math.sin(t), z];
  }),
);
/** 그 방향들로 가장 먼 꼭짓점들의 번호. 어느 방향으로든 부품이 어디까지인지는 이것만 보면 된다: 귀가 있는 부품은 그대로, 둥근 것은 크기의 1% 안에서 */
function tipsOf(P: ArrayLike<number>): number[] {
  const [far, at] = [new Float64Array(WAYS.length).fill(-Infinity), new Int32Array(WAYS.length)];
  for (let i = 0; i < P.length; i += 3)
    for (let k = 0; k < WAYS.length; k++) {
      const v = P[i]! * WAYS[k]![0] + P[i + 1]! * WAYS[k]![1] + P[i + 2]! * WAYS[k]![2];
      if (v > far[k]!) [far[k], at[k]] = [v, i];
    }
  return [...new Set(at)];
}
const AXES: readonly V3[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
/** 점들이 방향 w로 차지하는 구간 */
const spanOf = (tips: readonly V3[], w: V3): [number, number] =>
  tips.reduce<[number, number]>(
    (m, p) => {
      const v = dot(p, w);
      return [Math.min(m[0], v), Math.max(m[1], v)];
    },
    [Infinity, -Infinity],
  );
/** 부품이 방향 w로 차지하는 구간 */
type Slab = readonly [w: V3, lo: number, hi: number];
/** 삼각형이 부품의 상자(두께가 있는 판 셋이나 여섯이 겹친 자리)에서 more 안에 드는지: 그 면들로 잘라 남는 것이 있으면 */
function touches(tri: readonly V3[], slabs: readonly Slab[], more: number): boolean {
  let poly = tri;
  for (const [w, lo, hi] of slabs)
    for (const [edge, side] of [[lo - more, 1], [hi + more, -1]] as const) {
      const deep = (p: V3): number => (dot(p, w) - edge) * side;
      const next: V3[] = [];
      poly.forEach((p, i) => {
        const q = poly[(i + 1) % poly.length]!;
        const [a, b] = [deep(p), deep(q)];
        if (a >= 0) next.push(p);
        if (a * b < 0) next.push(along(p, sub(q, p), a / (a - b)));
      });
      if (!next.length) return false;
      poly = next;
    }
  return true;
}

/** 놓인 자리 하나(조립한 자리의 세계 좌표에서 ref를 뺀 것) */
interface Item {
  seat: number;
  ids: readonly number[];
  by: V3;
  lo: V3;
  hi: V3;
  /** 세계의 세 축과, 기울여 놓았으면 부품 제 틀의 세 축으로 잰 구간. 세계의 축으로만 재면 기운 부품의 두께가 몇 배로 는다 */
  slabs: Slab[];
  /** 가장 얇은 쪽과, 상자의 부피(작은 쪽으로) */
  thin: number;
  vol: number;
  /** 어느 방향으로든 가장 먼 점이 이 가운데 있다 */
  tips: V3[];
}
/** 이어 볼 부품: snug면 옮긴 방향에서 보아 그 부품을 다 두른다. r은 그것에서 떨어진 거리 */
interface Host {
  it: Item;
  r: V3;
  snug: boolean;
  /** 둘레에 없는 것(제자리가 그 부품 위가 아니다) */
  far?: true;
}

/** 다음 그림이 다시 쓰는 것(585차): 형상마다의 끝점(tipsOf)과, 제자리에 놓인 그물마다의 상자 · 끝점. 자리를 재는 원점(ref)이 바뀌면 자리의 것은 버린다 */
export interface Known {
  shapes: Map<unknown, number[]>;
  ref: V3 | null;
  seats: Map<unknown, { box: [V3, V3]; tips: V3[] }>;
}
export const nothing = (): Known => ({ shapes: new Map(), ref: null, seats: new Map() });
export function trailsOf(parts: readonly CutPart[], { by, seats }: Apart, names: CutNames, known = nothing()): Trail[] {
  let ref: V3 | null = null;
  /** 부품 id의 꼭짓점을 조립한 자리로 옮기는 셈 */
  const seatOf = (id: number): ((P: ArrayLike<number>, i: number) => V3) => {
    const { matrix, origin } = parts[id]!.mesh;
    const M = matrix ?? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    const [o, d] = [origin ?? [0, 0, 0], by[id]!];
    ref ??= [0, 1, 2].map((k) => M[k]! * o[0]! + M[k + 4]! * o[1]! + M[k + 8]! * o[2]! + M[k + 12]! - d[k]!) as V3;
    const base = [0, 1, 2].map((k) => M[k]! * o[0]! + M[k + 4]! * o[1]! + M[k + 8]! * o[2]! + M[k + 12]! - d[k]! - ref![k]!);
    return (P, i) => [0, 1, 2].map((k) => M[k]! * P[i]! + M[k + 4]! * P[i + 1]! + M[k + 8]! * P[i + 2]! + base[k]!) as V3;
  };
  /** 부품마다 차지하는 상자와, 어느 방향으로든 가장 먼 점이 든 끝점들 */
  const spots = new Map<number, { box: [V3, V3]; tips: V3[] }>();
  const spotOf = (id: number): { box: [V3, V3]; tips: V3[] } => {
    let x = spots.get(id);
    if (x) return x;
    const { mesh } = parts[id]!;
    const go = seatOf(id);
    const calm = by[id]!.every((v) => !v);
    x = calm ? known.seats.get(mesh) : undefined;
    if (!x) {
      const box: [V3, V3] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
      corners(id, (p) => {
        for (const k of [0, 1, 2]) [box[0][k], box[1][k]] = [Math.min(box[0][k]!, p[k]!), Math.max(box[1][k]!, p[k]!)];
      });
      const { positions: P } = mesh;
      let list = known.shapes.get(P);
      if (!list) known.shapes.set(P, (list = tipsOf(P)));
      x = { box, tips: list.map((i) => go(P, i)) };
      if (calm) known.seats.set(mesh, x);
    }
    spots.set(id, x);
    return x;
  };
  const corners = (id: number, visit: (p: V3) => void): void => {
    const { positions: P } = parts[id]!.mesh;
    const go = seatOf(id);
    for (let i = 0; i < P.length; i += 3) visit(go(P, i));
  };
  const facets = (id: number, visit: (a: V3, b: V3, c: V3) => void): void => {
    const { positions: P, indices: I } = parts[id]!.mesh;
    const go = seatOf(id);
    const n = I ? I.length : P.length / 3;
    const at = (i: number): V3 => go(P, (I ? I[i]! : i) * 3);
    for (let i = 0; i + 2 < n; i += 3) visit(at(i), at(i + 1), at(i + 2));
  };
  // 원점은 첫 부품의 것이다
  const [head] = seats.flat();
  if (head !== undefined) seatOf(head);
  if (!known.ref || !ref || known.ref.some((v, k) => v !== ref![k])) known.seats.clear();
  known.ref = ref;
  const items = seats.flatMap((ids, seat): Item[] => {
    const [lo, hi] = ([0, 1] as const).map((q) => [0, 1, 2].map((k) => ids.reduce((m, id) => (q ? Math.max(m, spotOf(id).box[1][k]!) : Math.min(m, spotOf(id).box[0][k]!)), q ? -Infinity : Infinity)) as V3) as [V3, V3];
    if (!(lo[0] <= hi[0])) return [];
    const tips = ids.flatMap((id) => spotOf(id).tips);
    const box = AXES.map((w, k): Slab => [w, lo[k]!, hi[k]!]);
    const M = parts[ids[0]!]!.mesh.matrix;
    const turned = M && AXES.some((_, k) => [0, 1, 2].filter((r) => Math.abs(M[k * 4 + r]!) > 1e-9).length > 1);
    const own = turned
      ? AXES.map((_, k): Slab => {
          const w = [M[k * 4]!, M[k * 4 + 1]!, M[k * 4 + 2]!] as V3;
          const u = w.map((v) => v / len(w)) as V3;
          return [u, ...spanOf(tips, u)];
        })
      : box;
    const size3 = (l: readonly Slab[]): number => l.reduce((m, [, a, b]) => m * (b - a), 1);
    const slabs = turned ? [...box, ...own] : box;
    return [{ seat, ids, by: by[ids[0]!]!, lo, hi, slabs, thin: slabs.reduce((m, [, a, b]) => Math.min(m, b - a), Infinity), vol: Math.min(size3(box), size3(own)), tips }];
  });
  if (items.length < 2) return [];
  const [LO, HI] = [[0, 1, 2].map((k) => items.reduce((m, x) => Math.min(m, x.lo[k]!), Infinity)), [0, 1, 2].map((k) => items.reduce((m, x) => Math.max(m, x.hi[k]!), -Infinity))] as [V3, V3];
  const size = len(sub(HI, LO));
  if (!(size > 0)) return [];
  const still = size * 1e-6;
  // ── 닿은 쌍 ──
  // 상자 나무는 평면의 것이라, 부품들이 가장 넓게 흩어진 두 축으로 본다
  const [a0, a1, a2] = [0, 1, 2].sort((p, q) => HI[q]! - LO[q]! - (HI[p]! - LO[p]!)) as V3;
  const flat = (lo: V3, hi: V3): number[] => [lo[a0]!, lo[a1]!, hi[a0]!, hi[a1]!, hi[a2]!];
  const tree = new Boxes(Float32Array.from(items.flatMap((x) => flat(x.lo, x.hi))));
  /** 두 부품의 상자 사이가 more보다 먼지: 어느 쪽의 틀로 보아도 그만큼 벌어졌으면 */
  const parted = (x: Item, y: Item, more: number): boolean => [[x, y] as const, [y, x] as const].some(([p, q]) => p.slabs.slice(3).some(([w, lo, hi]) => {
    const [a, b] = spanOf(q.tips, w);
    return a > hi + more || b < lo - more;
  }));
  /** near 안에 있는 다른 부품들 */
  const around = (x: Item, near: number, visit: (y: Item, j: number) => void): void => {
    const more = near + size * 1e-6;
    tree.query(x.lo[a0]! - more, x.lo[a1]! - more, x.hi[a0]! + more, x.hi[a1]! + more, x.lo[a2]! - more, (j) => {
      const y = items[j]!;
      if (y !== x && y.lo[a2]! <= x.hi[a2]! + more && !parted(x, y, more)) visit(y, j);
    });
  };
  const nearOf = (x: Item): number => NEAR * size + THIN * x.thin;
  /** 그물마다 삼각형들(아홉 칸씩)과 그 나무(물을 때 한 번 — 585차: 자리마다가 아니라 그물마다. 조립 차례의 쪽에서는 이미 놓인 것 모두가 한 자리라, 곁에 있는 것의 나무만 짓는다) */
  const nets = new Map<number, { at: Float32Array; tree: Boxes }>();
  const netOf = (id: number): { at: Float32Array; tree: Boxes } => {
    let net = nets.get(id);
    if (!net) {
      const { positions, indices } = parts[id]!.mesh;
      const n = Math.floor((indices ?? positions).length / (indices ? 3 : 9));
      const [at, box] = [new Float32Array(n * 9), new Float32Array(n * 5)];
      let i = 0;
      facets(id, (a, b, c) => {
        for (const k of [0, 1, 2]) [at[i * 9 + k], at[i * 9 + 3 + k], at[i * 9 + 6 + k]] = [a[k]!, b[k]!, c[k]!];
        box.set(flat([0, 1, 2].map((k) => Math.min(a[k]!, b[k]!, c[k]!)) as V3, [0, 1, 2].map((k) => Math.max(a[k]!, b[k]!, c[k]!)) as V3), i++ * 5);
      });
      nets.set(id, (net = { at, tree: new Boxes(box) }));
    }
    return net;
  };
  const meets = (big: Item, small: Item): boolean => {
    const more = nearOf(small);
    const [lo, hi] = [small.lo.map((v) => v - more), small.hi.map((v) => v + more)] as [V3, V3];
    return big.ids.some((id) => {
      const [low, high] = spotOf(id).box;
      // 나무의 상자는 짧은 소수(float32)라 끝이 조금 더 나간다
      if ([0, 1, 2].some((k) => low[k]! - size * 1e-6 > hi[k]! || high[k]! + size * 1e-6 < lo[k]!)) return false;
      const { at, tree } = netOf(id);
      return tree.query(lo[a0]!, lo[a1]!, hi[a0]!, hi[a1]!, lo[a2]!, (i) => touches([0, 3, 6].map((k): V3 => [at[i * 9 + k]!, at[i * 9 + k + 1]!, at[i * 9 + k + 2]!]), small.slabs, more));
    });
  };
  /** 옮긴 방향 e에서 보아 y가 x를 두르는지: e에 직각인 두 방향과, y의 상자에서 e에 직각인 쪽으로 */
  const holds = (y: Item, x: Item, e: V3): boolean =>
    [...across(e), ...y.slabs.flatMap(([w]) => (Math.abs(dot(w, e)) < PARALLEL ? [w] : []))].every((w) => {
      const [[a, b], [c, d]] = [spanOf(x.tips, w), spanOf(y.tips, w)];
      return a >= c - nearOf(x) && b <= d + nearOf(x);
    });
  const hostOf = (x: Item, y: Item): Host => {
    const r = sub(x.by, y.by);
    const l = len(r);
    return { it: y, r, snug: l > still && holds(y, x, r.map((v) => v / l) as V3) };
  };
  /** 이어졌거나 함께 움직인 것들의 묶음 */
  const boss = Int32Array.from(items, (_, i) => i);
  const top = (i: number): number => {
    while (boss[i] !== i) i = boss[i] = boss[boss[i]!]!;
    return i;
  };
  const nth = new Map(items.map((x, i) => [x, i]));
  const join = (x: Item, y: Item): void => {
    boss[top(nth.get(x)!)] = top(nth.get(y)!);
  };
  const smaller = (x: Item, y: Item): boolean => Math.abs(x.vol - y.vol) > 1e-4 * y.vol ? x.vol < y.vol : nth.get(x)! > nth.get(y)!;
  const hosts = new Map<Item, Host[]>();
  for (const x of items)
    around(x, nearOf(x), (y) => {
      // 쌍마다 한 번: 큰 쪽의 나무에서 작은 쪽을 본다(작은 쪽의 틈으로 찾았으므로 큰 쪽에서는 거른다)
      if (!smaller(x, y) || !meets(y, x)) return;
      const [mine, other] = [hostOf(x, y), hostOf(y, x)];
      if (len(mine.r) <= still) return join(x, y);
      const swap = other.snug && !mine.snug;
      const [k, host] = swap ? [y, other] : [x, mine];
      const had = hosts.get(k);
      if (had) had.push(host);
      else hosts.set(k, [host]);
    });

  // ── 선 ──
  const out: Trail[] = [];
  const found = new Map<unknown, Axle[]>();
  /** x를 e 쪽으로 지나는 직선(부품의 축이나 상자의 가운데)과, 그 위에서 x가 차지하는 구간 */
  const lineOf = (x: Item, e: V3): { q: V3; s: [number, number] } => {
    const [p1, p2] = across(e);
    /** p1 · p2 · e로 차지하는 구간과, 그 가운데. 축에 나란한 상자의 가운데는 기운 볼트에서 축을 벗어난다 */
    const s = [p1, p2, e].map(() => [Infinity, -Infinity] as [number, number]) as [[number, number], [number, number], [number, number]];
    for (const id of x.ids)
      corners(id, (p) =>
        [p1, p2, e].forEach((w, k) => {
          const v = dot(p, w);
          s[k] = [Math.min(s[k]![0], v), Math.max(s[k]![1], v)];
        }),
      );
    const c = [0, 1, 2].map((k) => (p1[k]! * (s[0][0] + s[0][1]) + p2[k]! * (s[1][0] + s[1][1]) + e[k]! * (s[2][0] + s[2][1])) / 2) as V3;
    /** 이만큼은 가운데에서 벗어난 축도 가운데로 난 것이다(둥근 면을 나눈 삼각형의 몫까지) */
    const lax = nearOf(x) + (MIDDLE * Math.min(s[0][1] - s[0][0], s[1][1] - s[1][0])) / 2;
    let q = c;
    const off = (o: V3): number => len(cross(sub(o, c), e));
    let best = Infinity;
    /** 상자의 가운데를 지나는 축이 있는지(기울게 옮긴 고리: 가운데가 비었어도 거기가 구멍의 가운데다) */
    let round = false;
    for (const id of x.ids) {
      const part = parts[id]!;
      const key = part.mesh.positions;
      let list = found.get(key);
      if (!list) found.set(key, (list = axles(part, names)));
      const go = seatOf(id);
      for (const { o, a, whole } of list) {
        if (!a || !whole) continue;
        const [u, v] = [go(o, 0), go([o[0] + a[0], o[1] + a[1], o[2] + a[2]], 0)];
        const d = sub(v, u);
        round ||= len(cross(sub(c, u), d)) <= lax * len(d);
        const foot = along(u, e, dot(sub(c, u), e));
        if (len(cross(d, e)) > PARALLEL * len(d) || off(foot) >= best) continue;
        [best, q] = [off(foot), foot];
      }
    }
    /** 직선이 x의 삼각형을 지나는 자리들. 삼각형을 나눈 선 위를 지나도 놓치지 않게 넉넉히 */
    const hits = (at: V3): [number, number] | null => {
      const z: [number, number] = [Infinity, -Infinity];
      for (const id of x.ids)
        facets(id, (...t) => {
          const [u, v, w] = t.map((p) => [dot(sub(p, at), p1), dot(sub(p, at), p2), dot(sub(p, at), e)] as V3) as [V3, V3, V3];
          const area = (v[0] - u[0]) * (w[1] - u[1]) - (v[1] - u[1]) * (w[0] - u[0]);
          if (Math.abs(area) < size * size * 1e-9) return;
          const [ka, kb] = [(v[0] * w[1] - v[1] * w[0]) / area, (w[0] * u[1] - w[1] * u[0]) / area];
          if (Math.min(ka, kb, 1 - ka - kb) < -1e-9) return;
          const h = u[2] * ka + v[2] * kb + w[2] * (1 - ka - kb);
          [z[0], z[1]] = [Math.min(z[0], h), Math.max(z[1], h)];
        });
      return z[0] <= z[1] ? z : null;
    };
    // 가운데로 난 축이 아니면, 상자의 가운데가 살을 지날 때는 가운데가 먼저다
    const mid = best > lax ? hits(c) : null;
    if (mid) return { q: c, s: mid };
    if (best === Infinity && !round) {
      // 축도 없고 가운데가 빈 부품(ㄱ자 꺾쇠): 가운데에서 가장 가까운 살로
      let least = Infinity;
      for (const id of x.ids)
        facets(id, (...t) => {
          const m = [0, 1, 2].map((k) => (t[0][k]! + t[1][k]! + t[2][k]!) / 3) as V3;
          const g = cross(sub(t[1], t[0]), sub(t[2], t[0]));
          if (Math.abs(dot(g, e)) > 1e-3 * len(g) && off(m) < least) [least, q] = [off(m), m];
        });
    }
    // 고리의 가운데면 부품이 e 쪽으로 차지하는 만큼
    return { q, s: hits(q) ?? (s[2].map((v) => v - dot(q, e)) as [number, number]) };
  };
  /** x에서 부품들(첫째가 기준 방향)까지. 첫째와 같은 줄에 있는 것만 잇는다 */
  const draw = (x: Item, list: readonly Host[]): void => {
    const [{ r }] = list as [Host];
    const l = len(r);
    const e = r.map((v) => v / l) as V3;
    const { q, s } = lineOf(x, e);
    /** 뒤(떨어져 나온 쪽)와 앞으로 가장 먼 제자리 */
    let [back, fore] = [0, 0];
    for (const h of list) {
      if (len(cross(h.r, e)) > 1e-4 * len(h.r) + still) continue;
      const go = dot(h.r, e);
      // 제자리에서 끝이 그 부품의 건너편으로 나간 만큼은 뺀다
      const [low, high] = h.far ? [-Infinity, Infinity] : spanOf(h.it.tips, e).map((v) => v - dot(q, e)) as [number, number];
      if (go > 0) back = Math.max(back, Math.min(go, go + s[0] - low));
      else fore = Math.max(fore, Math.min(-go, high - s[1] - go));
      join(x, h.it);
    }
    const go = (t: number, more: number): V3 => along(along(along(q, e, t), x.by, 1), e, more).map((v, k) => v + ref![k]!) as V3;
    if (back > still) out.push({ from: go(s[0], -back), to: go(s[0], 0), seat: x.seat });
    if (fore > still) out.push({ from: go(s[1], fore), to: go(s[1], 0), seat: x.seat });
  };
  /** 덜 떨어진 것부터(같으면 큰 것) */
  const order = (list: Host[]): Host[] => list.sort((a, b) => (Math.abs(len(a.r) - len(b.r)) > still ? len(a.r) - len(b.r) : b.it.vol - a.it.vol));
  for (const [x, list] of hosts) {
    const snug = order(list.filter((h) => h.snug));
    draw(x, snug.length ? snug : order(list).slice(0, 1));
  }

  // ── 가장 큰 부품의 묶음에 이어지지 않은 묶음 ──
  const lead = (l: readonly Item[]): Item => l.reduce((m, x) => (smaller(m, x) ? x : m));
  const base = lead(items);
  const others = (): Item[][] => {
    const all = new Map<number, Item[]>();
    items.forEach((x, i) => {
      const k = top(i);
      const had = all.get(k);
      if (had) had.push(x);
      else all.set(k, [x]);
    });
    return [...all].flatMap(([k, l]) => (k === top(nth.get(base)!) ? [] : [l]));
  };
  // 닿지 않아도 가까이에서 함께 움직인 것은 한 묶음이다
  for (const list of others()) {
    const x = lead(list);
    around(x, AROUND * size, (y) => {
      if (len(sub(x.by, y.by)) <= still) join(x, y);
    });
  }
  for (const list of others()) {
    const x = lead(list);
    const near: Host[] = [];
    around(x, AROUND * size, (y, j) => {
      if (top(j) === top(nth.get(x)!)) return;
      const h = hostOf(x, y);
      if (h.snug) near.push(h);
    });
    const [host] = order(near);
    if (host) draw(x, [host]);
    // 둘레에 아무것도 없으면 가장 큰 부품에서 본 제자리까지
    else if (len(sub(x.by, base.by)) > still) draw(x, [{ it: base, r: sub(x.by, base.by), snug: false, far: true }]);
  }
  return out;
}

/** 그림에 보이는 토막들 → 직선마다의 구간들. near보다 가까운 나란한 것은 한 직선이고, 겹치는 구간은 하나로(무늬가 겹쳐 뭉개지지 않게). 긴 것부터 */
export function lanesOf(list: readonly (readonly [P2, P2])[], near: number): Lane[] {
  const all = list.map(([a, b]) => ({ a, b, l: Math.hypot(b[0] - a[0], b[1] - a[1]) })).filter((x) => x.l > near).sort((x, y) => y.l - x.l);
  const out: Lane[] = [];
  /** 방향의 칸(반 바퀴를 1,024로) → 직선들 */
  const by = new Map<number, Lane[]>();
  const TURN = 1024;
  for (const { a, b, l } of all) {
    const way: P2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    const cell = Math.round((Math.atan2(way[1], way[0]) / Math.PI) * TURN);
    const off = ({ o, way: w }: Lane, p: P2): number => Math.abs((p[0] - o[0]) * w[1] - (p[1] - o[1]) * w[0]);
    let lane = [-1, 0, 1].flatMap((d) => by.get((((cell + d) % TURN) + TURN) % TURN) ?? []).find((x) => off(x, a) <= near && off(x, b) <= near);
    if (!lane) {
      out.push((lane = { o: a, way, spans: [] }));
      const key = ((cell % TURN) + TURN) % TURN;
      const had = by.get(key);
      if (had) had.push(lane);
      else by.set(key, [lane]);
    }
    const [s, t] = [a, b].map((p) => (p[0] - lane.o[0]) * lane.way[0] + (p[1] - lane.o[1]) * lane.way[1]) as [number, number];
    lane.spans.push([Math.min(s, t), Math.max(s, t)]);
  }
  for (const x of out) {
    const next: [number, number][] = [];
    for (const [s, t] of x.spans.sort((p, q) => p[0] - q[0])) {
      const last = next[next.length - 1];
      if (last && s <= last[1] + near) last[1] = Math.max(last[1], t);
      else next.push([s, t]);
    }
    x.spans = next;
  }
  return out;
}
/** 직선 위의 토막들 */
export const strokesOf = ({ o, way, spans }: Lane): [P2, P2][] => spans.map(([s, t]) => [[o[0] + way[0] * s, o[1] + way[1] * s], [o[0] + way[0] * t, o[1] + way[1] * t]]);

/** 종이에서 gap보다 가까이 나란히 가는 것을 솎는다(앞의 것이 남는다): 수백 개를 한 데서 떼면 선이 서로 붙어 읽히지 않는다 */
export function sparse(list: readonly Lane[], gap: number): Lane[] {
  const TURN = 256;
  const kept = new Map<string, Lane[]>();
  /** 방향의 칸과, 그 방향에 직각으로 잰 자리의 칸 */
  const place = ({ o, way }: Lane): [number, (dir: number) => number] => {
    const cell = Math.round((Math.atan2(way[1], way[0]) / Math.PI) * TURN);
    return [((cell % TURN) + TURN) % TURN, (dir) => (o[0] * Math.sin((dir * Math.PI) / TURN) - o[1] * Math.cos((dir * Math.PI) / TURN)) / gap];
  };
  return list.filter((x) => {
    const [dir, off] = place(x);
    const mine = strokesOf(x);
    for (const d of [dir - 1, dir, dir + 1]) {
      const k = ((d % TURN) + TURN) % TURN;
      const at = Math.floor(off(k));
      for (const c of [at - 1, at, at + 1])
        for (const y of kept.get(`${k} ${c}`) ?? [])
          for (const [a, b] of mine) {
            const [s, t] = [a, b].map((p) => (p[0] - y.o[0]) * y.way[0] + (p[1] - y.o[1]) * y.way[1]) as [number, number];
            const far = (p: P2): number => Math.abs((p[0] - y.o[0]) * y.way[1] - (p[1] - y.o[1]) * y.way[0]);
            if (far([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]) < gap && y.spans.some(([u, v]) => Math.min(Math.max(s, t), v) - Math.max(Math.min(s, t), u) > gap)) return false;
          }
    }
    const key = `${dir} ${Math.floor(off(dir))}`;
    const had = kept.get(key);
    if (had) had.push(x);
    else kept.set(key, [x]);
    return true;
  });
}
