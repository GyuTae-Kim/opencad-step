/**
 * 상자와 팔레트에 담기의 셈(614차 — 순수, DOM 없음. 워커 pack.worker.ts가 화면 밖에서 돌린다): 네모로 본 부품들을 가진 상자에 나눠 담거나, 모두 드는 가장 작은 상자를 맞춘다. 상자를 팔레트에 쌓는 것도 같은 셈이다. 길이는 mm, 무게는 kg
 *
 * - 놓는 법: 먼저 놓은 것의 귀에서 나온 자리들(왼쪽 · 뒤 · 아래로 밀어 닿는 데)에 하나씩 놓는다. 서로 · 벽과 완충만큼 떨어지고, 밑면이 넣은 몫만큼 아래 것(또는 바닥)에 받쳐지고, 위에 얹지 않을 것의 위는 비운다
 * - 가장 나은 답이 아니다: 놓는 차례 여섯과 방향을 고르는 법 넷을 모두 해 보고 가장 적은 상자, 그다음 작은 상자, 그다음 무거운 것이 아래인 것을 고른다. 부피와 무게에서 바로 나오는 가장 적은 수를 함께 낸다
 * - 완충을 부품에 미리 더해 둔다: 변마다 between을 더한 네모가 (안 치수 − 2 × wall + between)인 상자에서 겹치지 않는 것과 같다
 * - 일의 양: 갈래의 방향마다 새 자리의 수(하나에 아홉까지) × 놓인 것의 수. 한 번 견준 자리는 그 뒤에 놓인 것만 다시 견준다. 해 보는 법의 수는 견준 횟수가 MOST를 넘으면 그친다(첫 법은 끝까지 간다). 낱개가 다섯까지면 차례를, 넷까지면 방향도 모두 해 본다
 */
export type V3 = [number, number, number];

/** 담을 것의 갈래. size는 두른 네모의 세 변이고, 눕히지 않을 것은 셋째가 높이다 */
export interface Goods {
  size: V3;
  /** 모르면 null */
  kg: number | null;
  count: number;
  /** 눕혀도 되는지(아니면 셋째 변이 늘 위) · 위에 얹어도 되는지 */
  lie: boolean;
  bear: boolean;
}
/** 상자의 갈래: 안 치수와 견디는 무게(null이면 견주지 않음) */
export interface Space {
  size: V3;
  load: number | null;
}
/** 부품 사이와 벽 쪽의 완충, 밑면이 받쳐져야 하는 몫(0.5 ~ 1) */
export interface Care {
  between: number;
  wall: number;
  hold: number;
}
/** 놓인 것 하나: 갈래, 상자의 안쪽 귀에서 잰 자리, 놓은 방향(TURNS), 놓인 채의 세 변 */
export interface Spot {
  goods: number;
  at: V3;
  turn: number;
  size: V3;
}
export interface Bin {
  space: number;
  /** 아래 것부터: 이 차례로 위에서 내려 넣을 수 있다 */
  spots: Spot[];
}
/** 어느 상자에도 들지 않는 갈래: 가장 가까운 상자와, 거기서 모자란 만큼(변마다 mm — 들면 0) 또는 넘는 무게 */
export interface Misfit {
  goods: number;
  space: number;
  over: V3;
  kg: number;
}
export interface Packed {
  bins: Bin[];
  misfits: Misfit[];
  /** 이보다 적은 수로는 담을 수 없다: 부피에서와 무게에서 */
  least: { volume: number; weight: number };
}

/** 놓는 방향: 상자의 가로 · 세로 · 높이에 오는 네모의 변. 앞의 둘은 셋째 변이 그대로 위다 */
export const TURNS: readonly (readonly [number, number, number])[] = [[0, 1, 2], [1, 0, 2], [2, 0, 1], [1, 2, 0], [0, 2, 1], [2, 1, 0]];
/** 두 변만 바꾼 방향은 그대로 옮기면 거울상이 된다: 가로를 뒤집어 진짜 돌림으로 둔다 */
export const FLIP: readonly boolean[] = [false, true, false, false, true, true];
/** 네모의 귀에서 잰 점 q(변마다 0 ~ size)가 상자의 안에서 오는 자리 */
export function put(q: readonly number[], size: readonly number[], turn: number, at: readonly number[]): V3 {
  const t = TURNS[turn]!;
  return [0, 1, 2].map((k) => at[k]! + (k === 0 && FLIP[turn] ? size[t[0]]! - q[t[0]]! : q[t[k]!]!)) as V3;
}
export const turned = (s: readonly number[], turn: number): V3 => TURNS[turn]!.map((k) => s[k]!) as V3;
const cube = (s: readonly number[]): number => s[0]! * s[1]! * s[2]!;
const EPS = 1e-6;
/** 견준 횟수의 한도(Node에서 1초쯤) */
const MOST = 2e8;

/** 방향을 고르는 법: 놓은 높이가 낮은 것 · 자리가 낮고 안쪽인 것 · 눕힌 것 · 세워 바닥을 덜 쓰는 것(위에 얹지 못하는 것이 많을 때) */
const PICKS = [
  (p: V3, s: V3): number[] => [p[2] + s[2], p[2], p[1], p[0]],
  (p: V3, s: V3): number[] => [p[2], p[1], p[0], s[2]],
  (p: V3, s: V3): number[] => [s[2], p[2], p[1], p[0]],
  (p: V3, s: V3): number[] => [p[2], s[0] * s[1], p[1], p[0]],
] as const;
const before = (a: readonly number[], b: readonly number[]): boolean => {
  for (let i = 0; i < a.length; i++) {
    if (a[i]! < b[i]! - EPS) return true;
    if (a[i]! > b[i]! + EPS) return false;
  }
  return false;
};
/** 볼 만한 자리 하나: 앞에서 몇째까지 놓인 것과 견줬는지, 거기까지 받쳐진 넓이. 다시 볼 때는 그 뒤에 놓인 것만 견준다 */
interface Place {
  p: V3;
  upto: number;
  held: number;
}

/** 견준 횟수 */
interface Work {
  n: number;
}

/** 상자 하나에 담는 중인 것. 자리와 크기는 완충을 더한 것이다 */
class Hold {
  readonly spots: Spot[] = [];
  /** 놓인 것마다 여섯 수: 두 귀 */
  private readonly box: number[] = [];
  /** 귀에서 나온 자리 모두(난 차례)와, 갈래 · 방향마다 아직 볼 만한 자리(낮고 안쪽인 것부터)와 어디까지 옮겨 왔는지 */
  private readonly points: V3[] = [[0, 0, 0]];
  private readonly named = new Set(['0,0,0']);
  private readonly open = new Map<number, { list: Place[]; from: number }>();
  private readonly room: V3;
  private kg = 0;
  constructor(private readonly space: Space, private readonly list: readonly Goods[], private readonly care: Care, private readonly work: Work) {
    this.room = space.size.map((v) => v - 2 * care.wall + care.between) as V3;
  }
  /** 갈래 g 하나를 넣는다(only를 주면 그 방향으로만). 넣지 못하면 false */
  add(g: number, pick: (typeof PICKS)[number], only?: number): boolean {
    const { list, care, room, space } = this;
    const x = list[g]!;
    if (space.load !== null && this.kg + (x.kg ?? 0) > space.load * (1 + 1e-9)) return false;
    let best: { score: number[]; p: V3; turn: number; s: V3 } | null = null;
    const seen: V3[] = [];
    for (let turn = only ?? 0; turn < (only === undefined ? (x.lie ? 6 : 2) : only + 1); turn++) {
      const s = turned(x.size, turn).map((v) => v + care.between) as V3;
      // 변이 같아 겹치는 방향은 한 번만
      if (s.some((v, k) => v > room[k]! + EPS) || seen.some((q) => q.every((v, k) => Math.abs(v - s[k]!) < EPS))) continue;
      seen.push(s);
      const key = g * 6 + turn;
      const mine = this.open.get(key) ?? this.open.set(key, { list: [], from: 0 }).get(key)!;
      if (mine.from < this.points.length) {
        mine.list = [...mine.list, ...this.points.slice(mine.from).map((p): Place => ({ p, upto: 0, held: 0 }))].sort(({ p }, { p: q }) => p[2] - q[2] || p[1] - q[1] || p[0] - q[0]);
        mine.from = this.points.length;
      }
      this.work.n += mine.list.length;
      const { list: spots } = mine;
      let kept = 0;
      for (let i = 0; i < spots.length; i++) {
        const place = spots[i]!;
        const { p } = place;
        const score = pick(p, s);
        if (best && !before(score, best.score)) {
          // 자리는 낮고 안쪽인 차례라, 같은 방향에서는 뒤의 것이 더 나을 수 없다
          for (; i < spots.length; i++) spots[kept++] = spots[i]!;
          break;
        }
        const ok = this.fits(place, s, x);
        // 부딪힌 자리는 더 놓아도 비지 않는다: 이 갈래와 방향에서는 다시 보지 않는다
        if (ok === null) continue;
        spots[kept++] = place;
        if (ok) {
          best = { score, p, turn, s };
          for (i++; i < spots.length; i++) spots[kept++] = spots[i]!;
        }
      }
      spots.length = kept;
    }
    if (!best) return false;
    this.place(g, best.p, best.turn, best.s);
    return true;
  }
  /** 놓을 수 있는지. 받치는 것이 모자라면 false(나중에 옆이 차면 될 수도 있다), 부딪히거나 넘치면 null(더 놓아도 되지 않는다) */
  private fits(q: Place, s: V3, x: Goods): boolean | null {
    const { box, room, list, spots, care } = this;
    const [x0, y0, z0] = q.p;
    const [x1, y1, z1] = [x0 + s[0], y0 + s[1], z0 + s[2]];
    if (x1 > room[0] + EPS || y1 > room[1] + EPS || z1 > room[2] + EPS) return null;
    this.work.n += spots.length - q.upto + 1;
    const b = care.between;
    for (let i = q.upto, o = 6 * i; i < spots.length; i++, o += 6) {
      const [w, d] = [Math.min(box[o + 3]!, x1) - Math.max(box[o]!, x0), Math.min(box[o + 4]!, y1) - Math.max(box[o + 1]!, y0)];
      if (w <= EPS || d <= EPS) continue;
      if (box[o + 2]! < z1 - EPS && box[o + 5]! > z0 + EPS) return null;
      if (box[o + 2]! >= z1 - EPS) {
        if (!x.bear) return null;
      } else {
        if (!list[spots[i]!.goods]!.bear) return null;
        // 완충을 뺀 진짜 밑면끼리 겹친 넓이
        if (z0 - box[o + 5]! < 1e-4) q.held += Math.max(0, w - b) * Math.max(0, d - b);
      }
    }
    q.upto = spots.length;
    return z0 < EPS || q.held >= (care.hold - 1e-9) * (s[0] - b) * (s[1] - b);
  }
  private place(g: number, p: V3, turn: number, s: V3): void {
    const { box, care } = this;
    const hi = p.map((v, k) => v + s[k]!) as V3;
    box.push(...p, ...hi);
    this.spots.push({ goods: g, at: p.map((v) => v + care.wall) as V3, turn, size: s.map((v) => v - care.between) as V3 });
    this.kg += this.list[g]!.kg ?? 0;
    for (let k = 0; k < 3; k++) {
      const q = [...p] as V3;
      q[k] = hi[k]!;
      if (q[k]! > this.room[k]! - EPS) continue;
      for (const at of [q, ...[0, 1, 2].filter((j) => j !== k).map((j) => this.drop(q, j))]) {
        const name = at.map((v) => Math.round(v * 1e4)).join();
        if (this.named.has(name)) continue;
        this.named.add(name);
        this.points.push(at);
      }
    }
    this.work.n += 2 * box.length;
  }
  /** 점을 축 j를 따라 벽이나 놓인 것에 닿을 때까지 민다 */
  private drop(q: V3, j: number): V3 {
    const { box } = this;
    const [a, b] = [(j + 1) % 3, (j + 2) % 3];
    let to = 0;
    for (let o = 0; o < box.length; o += 6) if (box[o + a]! <= q[a]! + EPS && box[o + 3 + a]! > q[a]! + EPS && box[o + b]! <= q[b]! + EPS && box[o + 3 + b]! > q[b]! + EPS && box[o + 3 + j]! <= q[j]! + EPS) to = Math.max(to, box[o + 3 + j]!);
    const out = [...q] as V3;
    out[j] = to;
    return out;
  }
}

/** 이 상자에 하나만 넣어도 되는지: 변마다 모자란 만큼과 넘는 무게. 모두 0이면 든다. 눕혀도 되는 것은 긴 변끼리 견준 것이 가장 덜 모자란다 */
function lacks(x: Goods, s: Space, care: Care): { over: V3; kg: number } {
  const room = s.size.map((v) => v - 2 * care.wall);
  const kg = s.load !== null && x.kg !== null ? Math.max(0, x.kg - s.load * (1 + 1e-9)) : 0;
  let best: V3 = [Infinity, Infinity, Infinity];
  for (let turn = 0; turn < (x.lie ? 6 : 2); turn++) {
    const over = turned(x.size, turn).map((v, k) => (v > room[k]! + EPS ? v - room[k]! : 0)) as V3;
    if (Math.max(...over) < Math.max(...best) - EPS || (Math.max(...over) < Math.max(...best) + EPS && over[0] + over[1] + over[2] < best[0] + best[1] + best[2])) best = over;
  }
  return { over: best, kg };
}
const fitsAlone = (x: Goods, s: Space, care: Care): boolean => {
  const { over, kg } = lacks(x, s, care);
  return !kg && !(over[0] || over[1] || over[2]);
};

/** 갈래를 놓는 차례 여섯: 부피 · 가장 넓은 면 · 가장 긴 변 · 가장 짧은 변 · 무게가 큰 것부터(위에 얹지 않을 것은 맨 뒤), 그리고 부피만 보는 것 */
function orders(list: readonly Goods[], own: readonly number[]): number[][] {
  const big = (g: number): number => cube(list[g]!.size);
  const side = (g: number, k: number): number => list[g]!.size.slice().sort((a, b) => b - a)[k]!;
  const by = (key: (g: number) => number, last = true): number[] => own.slice().sort((a, b) => (last ? Number(list[b]!.bear) - Number(list[a]!.bear) : 0) || key(b) - key(a) || big(b) - big(a) || a - b);
  const all = [by(big), by((g) => side(g, 0) * side(g, 1)), by((g) => side(g, 0)), by((g) => side(g, 2)), by((g) => list[g]!.kg ?? 0), by(big, false)];
  return all.filter((l, i) => all.findIndex((q) => q.join() === l.join()) === i);
}
/** 담을 것이 다섯까지면 차례를 모두(갈래가 같은 것은 바꿔 놓아도 같다) */
function everyOrder(units: readonly number[]): number[][] {
  if (!units.length) return [[]];
  return [...new Set(units)].flatMap((g) => {
    const rest = units.slice();
    rest.splice(rest.indexOf(g), 1);
    return everyOrder(rest).map((l) => [g, ...l]);
  });
}
const FEW = 5;
/** 넷까지는 방향도 모두 대어 본다(24 × 6⁴ = 3만 번) */
const LEAST = 4;
/** 낱개마다의 방향 모두 */
const everyTurn = (list: readonly Goods[], order: readonly number[]): number[][] => order.reduce<number[][]>((l, g) => l.flatMap((q) => Array.from({ length: list[g]!.lie ? 6 : 2 }, (_, t) => [...q, t])), [[]]);
/** 해 볼 법들: 차례(낱개의 갈래 번호들)와 방향을 고르는 법 */
function tries(list: readonly Goods[], units: readonly number[]): { order: number[]; pick: (typeof PICKS)[number] }[] {
  const count = new Map<number, number>();
  for (const g of units) count.set(g, (count.get(g) ?? 0) + 1);
  const all = units.length <= FEW ? everyOrder(units) : orders(list, [...count.keys()]).map((l) => l.flatMap((g) => Array.from({ length: count.get(g)! }, () => g)));
  return all.flatMap((order) => PICKS.map((pick) => ({ order, pick })));
}

/** 같은 수의 상자면 작은 것, 그다음 무거운 것이 아래인 것 */
const scoreOf = (bins: readonly Bin[], list: readonly Goods[], spaces: readonly Space[]): number[] => [
  bins.length,
  bins.reduce((n, b) => n + cube(spaces[b.space]!.size), 0),
  bins.reduce((n, b) => n + b.spots.reduce((m, s) => m + (list[s.goods]!.kg ?? 0) * (s.at[2] + s.size[2] / 2), 0), 0),
];
const unitsOf = (list: readonly Goods[], own: readonly number[]): number[] => own.flatMap((g) => Array.from({ length: list[g]!.count }, () => g));
/** 넣는 차례: 밑이 낮은 것부터, 안쪽에서 앞으로. 위에 놓인 것은 늘 아래 것보다 밑이 높다 */
const inOrder = (l: readonly Spot[]): Spot[] => l.slice().sort((a, b) => (Math.abs(a.at[2] - b.at[2]) > EPS ? a.at[2] - b.at[2] : Math.abs(a.at[1] - b.at[1]) > EPS ? a.at[1] - b.at[1] : a.at[0] - b.at[0]));

/** 가진 상자들에 나눠 담는다 */
export function pack(list: readonly Goods[], spaces: readonly Space[], care: Care, onProgress: (done: number, total: number) => void = () => {}): Packed {
  const size = (i: number): number => cube(spaces[i]!.size);
  const byVolume = spaces.map((_, i) => i).sort((a, b) => size(a) - size(b));
  const misfits: Misfit[] = [];
  const own: number[] = [];
  /** 갈래마다 하나라도 드는 상자들(작은 것부터) */
  const homes = list.map((x, g) => {
    const l = byVolume.filter((i) => fitsAlone(x, spaces[i]!, care));
    if (!(x.count > 0)) return l;
    if (l.length) own.push(g);
    else {
      const bad = spaces.map((s, space) => ({ goods: g, space, ...lacks(x, s, care) }));
      const worst = (m: Misfit): number => Math.max(...m.over);
      bad.sort((a, b) => worst(a) - worst(b) || a.kg - b.kg);
      if (bad[0]) misfits.push(bad[0]);
    }
    return l;
  });
  const units = unitsOf(list, own);
  const pad = (s: V3, by: number): number => s.reduce((n, v) => n * Math.max(0, v + by), 1);
  const most = own.length ? byVolume.reduce((m, i) => Math.max(m, pad(spaces[i]!.size, care.between - 2 * care.wall)), 0) : 0;
  const loads = spaces.map((s) => s.load ?? Infinity);
  const top = loads.reduce((m, v) => Math.max(m, v), 0);
  const least = {
    volume: units.length ? Math.max(1, Math.ceil(units.reduce((n, g) => n + pad(list[g]!.size, care.between), 0) / most - 1e-9)) : 0,
    weight: units.length ? Math.max(1, top < Infinity && top > 0 ? Math.ceil(units.reduce((n, g) => n + (list[g]!.kg ?? 0), 0) / top - 1e-9) : 1) : 0,
  };
  if (!units.length) return { bins: [], misfits, least };
  const work: Work = { n: 0 };
  const ways = tries(list, units);
  // 새 상자를 열 때 먼저 볼 갈래마다 한 벌씩: 큰 것부터
  const firsts = byVolume.slice().reverse().filter((i) => own.some((g) => homes[g]!.includes(i)));
  let best: { score: number[]; bins: Bin[] } | null = null;
  const total = ways.length * firsts.length;
  let done = 0;
  const run = (order: readonly number[], pick: (typeof PICKS)[number], first: number, turns?: readonly number[]): void => {
      const open: { space: number; hold: Hold }[] = [];
      for (const [i, g] of order.entries()) {
        const turn = turns?.[i];
        if (open.some((o) => o.hold.add(g, pick, turn))) continue;
        const home = homes[g]!;
        const space = home.includes(first) ? first : home[home.length - 1]!;
        const hold = new Hold(spaces[space]!, list, care, work);
        // 이 방향으로는 상자에 들지 않는다
        if (!hold.add(g, pick, turn)) return;
        open.push({ space, hold });
        // 이미 더 많이 들었으면 그만
        if (best && open.length > best.score[0]!) return;
      }
      const bins = open.map(({ space, hold }): Bin => ({ space, spots: hold.spots }));
      // 담긴 것이 더 작은 상자에도 들면 그것으로
      const small = bins.map((b) => byVolume.slice(0, byVolume.indexOf(b.space)).reduce<Bin | null>((got, i) => got ?? (size(i) < size(b.space) && (!best || work.n < 2 * MOST) ? into(list, spaces[i]!, i, b.spots.map((s) => s.goods), care, work) : null), null) ?? b);
      const score = scoreOf(small, list, spaces);
      if (!best || before(score, best.score)) best = { score, bins: small };
  };
  for (const { order, pick } of ways)
    for (const first of firsts) {
      onProgress(done++, total);
      if (!best || work.n <= MOST) run(order, pick, first);
    }
  // 몇 개 안 되면 방향도 모두 대어 보고 더 적은 수를 찾는다
  const low = Math.max(least.volume, least.weight);
  if (units.length <= LEAST)
    for (const order of everyOrder(units)) for (const turns of everyTurn(list, order)) for (const first of firsts) if (best!.score[0]! > low) run(order, PICKS[1], first, turns);
  return { bins: best!.bins.map((b) => ({ ...b, spots: inOrder(b.spots) })), misfits, least };
}
/** 낱개들이 이 상자 하나에 모두 드는 법(찾지 못하면 null) */
function into(list: readonly Goods[], s: Space, space: number, units: readonly number[], care: Care, work: Work): Bin | null {
  const need = units.reduce((n, g) => n + cube(list[g]!.size), 0);
  if (need > cube(s.size)) return null;
  for (const { order, pick } of tries(list, units).slice(0, units.length <= FEW ? undefined : 2 * PICKS.length)) {
    const hold = new Hold(s, list, care, work);
    if (order.every((g) => hold.add(g, pick))) return { space, spots: hold.spots };
  }
  return null;
}

/** 맞춰 짜는 상자의 한도: 안 치수의 가장 큰 값(없으면 null)과 상자 하나에 담을 무게 */
export interface Limits {
  size: [number | null, number | null, number | null];
  load: number | null;
  /** 안 치수를 올림할 단위(판을 자르는 자의 눈금). 0이면 꼭 맞게 */
  round?: number;
}
export interface Crates extends Packed {
  /** 상자마다의 안 치수 */
  spaces: Space[];
}
/** 담을 것에 맞춰 짠다: 한도가 없으면 모두 드는 상자 하나, 있으면 한도에 나눠 담은 뒤 상자마다 담긴 것에 맞춰 줄인다 */
export function crates(list: readonly Goods[], max: Limits, care: Care, onProgress: (done: number, total: number) => void = () => {}): Crates {
  // 한도가 없는 변은 모두를 한 줄로 놓아도 남는 길이로 둔다
  const whole = list.reduce((n, x) => n + x.count * (Math.max(...x.size) + care.between), 2 * care.wall + 1);
  const most: Space = { size: max.size.map((v) => Math.min(v ?? whole, whole)) as V3, load: max.load };
  /** 눈금까지 올린 안 치수. 한도는 넘지 않는다 */
  const up = (s: V3): V3 => s.map((v, k) => (max.round ? Math.min(Math.max(v, Math.ceil(v / max.round - 1e-6) * max.round), max.size[k] ?? Infinity) : v)) as V3;
  const open = max.size.every((v) => v === null);
  const work: Work = { n: 0 };
  const all = list.flatMap((x, g) => (x.count > 0 ? [g] : []));
  if (open && max.load === null) {
    const units = unitsOf(list, all);
    if (!units.length) return { bins: [], misfits: [], least: { volume: 0, weight: 0 }, spaces: [] };
    const got = snug(list, units, most, care, work, onProgress);
    return { bins: [{ space: 0, spots: inOrder(got.spots) }], spaces: [{ size: up(got.size), load: null }], misfits: [], least: { volume: 1, weight: 1 } };
  }
  const first = pack(list, [most], care);
  const spaces: Space[] = [];
  const bins = first.bins.map((b, i): Bin => {
    const got = snug(list, b.spots.map((s) => s.goods), most, care, work, (done, total) => onProgress(i * total + done, first.bins.length * total), b.spots);
    return { space: spaces.push({ size: up(got.size), load: max.load }) - 1, spots: inOrder(got.spots) };
  });
  return { ...first, bins, spaces };
}
/** 놓인 것들에 꼭 맞는 안 치수. 가로가 세로보다 짧으면 바꿔 놓는다 */
function tight(spots: readonly Spot[], care: Care): { size: V3; spots: Spot[] } {
  const size = [0, 1, 2].map((k) => spots.reduce((m, s) => Math.max(m, s.at[k]! + s.size[k]!), 0) + care.wall) as V3;
  if (size[0] >= size[1] - EPS) return { size, spots: spots.slice() };
  // 놓인 네모들의 가로와 세로를 바꾼다. 네모끼리의 자리는 뒤집혀도 겹치지 않고, 부품 하나하나가 거울상이 되지 않게 하는 것은 put이 맡는다
  return { size: [size[1], size[0], size[2]], spots: spots.map((s) => ({ goods: s.goods, at: [s.at[1], s.at[0], s.at[2]], turn: SWAP[s.turn]!, size: [s.size[1], s.size[0], s.size[2]] })) };
}
/** 앞의 두 변을 바꾼 방향 */
const SWAP = TURNS.map(([a, b, c]) => TURNS.findIndex((t) => t[0] === b && t[1] === a && t[2] === c));

/** 낱개들이 모두 드는 가장 작은 상자(찾은 것 가운데. 높이가 가로를 넘지 않는 것부터): 밑면의 두 변을 부품의 변과 그 합에서 골라 담아 보고, 남은 데를 잘라 낸다 */
function snug(list: readonly Goods[], units: readonly number[], most: Space, care: Care, work: Work, onProgress: (done: number, total: number) => void, had?: readonly Spot[]): { size: V3; spots: Spot[] } {
  const limit = most.size.map((v) => v - 2 * care.wall + care.between);
  const count = new Map<number, number>();
  for (const g of units) count.set(g, (count.get(g) ?? 0) + 1);
  const kinds = [...count.keys()].sort((a, b) => cube(list[b]!.size) - cube(list[a]!.size));
  const flat = (g: number): number[] => (list[g]!.lie ? list[g]!.size : list[g]!.size.slice(0, 2)).map((v) => v + care.between);
  // 밑면의 변이 될 만한 길이: 한 부품의 변을 여러 번, 큰 갈래 여섯끼리는 둘의 합
  const marks: number[] = [];
  for (const g of kinds) for (const v of flat(g)) for (let k = 1; k <= Math.min(count.get(g)!, 12); k++) marks.push(k * v);
  for (const a of kinds.slice(0, 6)) for (const b of kinds.slice(0, 6)) if (a < b) for (const v of flat(a)) for (const w of flat(b)) marks.push(v + w);
  const volume = units.reduce((n, g) => n + list[g]!.size.reduce((m, v) => m * (v + care.between), 1), 0);
  /** 하나라도 드는 데 꼭 있어야 하는 변: 부품마다의 가장 짧은 변(눕히지 않을 것은 밑의 짧은 변) */
  const need = kinds.reduce((m, g) => Math.max(m, Math.min(...flat(g))), 0);
  const cap = Math.max(2.5 * Math.cbrt(volume), ...kinds.map((g) => Math.max(...flat(g))));
  const sorted = marks.filter((v) => v >= need - EPS && v <= cap + EPS).sort((a, b) => a - b).filter((v, i, l) => !i || v - l[i - 1]! > 1e-3 * cap);
  const some = 14;
  const lengths = sorted.length <= some ? sorted : Array.from({ length: some }, (_, i) => sorted[Math.round((i * (sorted.length - 1)) / (some - 1))]!);
  let best: { size: V3; spots: Spot[]; score: number[] } | null = null;
  const see = (spots: readonly Spot[]): void => {
    const got = tight(spots, care);
    // 한도의 가로와 세로가 다르면 바꿔 놓은 것이 한도를 넘을 수 있다
    const keep = got.size.every((v, k) => v <= most.size[k]! + EPS) ? got : { size: [got.size[1], got.size[0], got.size[2]] as V3, spots: spots.slice() };
    // 높이가 가로보다 큰 탑 꼴은 더 낮은 것이 없을 때만
    const score = [Number(keep.size[2] > keep.size[0] + EPS), cube(keep.size) / 1e3, keep.size[2], keep.spots.reduce((n, s) => n + (list[s.goods]!.kg ?? 0) * s.at[2], 0)];
    if (!best || before(score, best.score)) best = { ...keep, score };
  };
  if (had) see(had);
  const ways = tries(list, units);
  const pairs = lengths.flatMap((a, i) => lengths.slice(0, i + 1).flatMap((b) => [[a, b], [b, a]] as const)).filter(([a, b], i, l) => a <= limit[0]! + EPS && b <= limit[1]! + EPS && l.findIndex((q) => q[0] === a && q[1] === b) === i && (a >= b || !(a <= limit[1]! + EPS && b <= limit[0]! + EPS)));
  // 담을 부피에 어울리는 납작하지도 높지도 않은 밑면부터: 많아서 다 해 보지 못해도 쓸 만한 것이 남는다
  const like = ([a, b]: readonly [number, number]): number => Math.abs(Math.log((a * b) / (1.6 * volume ** (2 / 3)))) + 0.3 * Math.abs(Math.log(a / b));
  pairs.sort((p, q) => like(p) - like(q));
  const run = ([a, b]: readonly [number, number], { order, pick }: (typeof ways)[number], turns?: readonly number[]): void => {
    // 이미 찾은 것보다 큰 상자가 될 높이까지는 볼 것이 없다
    const top = best && !best.score[0] ? Math.min(limit[2]!, cube(best.size) / Math.max(1, (need + 2 * care.wall - care.between) ** 2)) : limit[2]!;
    const hold = new Hold({ size: [a, b, top].map((v) => v + 2 * care.wall - care.between) as V3, load: null }, list, care, work);
    if (order.every((g, i) => hold.add(g, pick, turns?.[i]))) see(hold.spots);
  };
  const total = pairs.length * ways.length;
  let done = 0;
  for (const way of ways)
    for (const pair of pairs) {
      onProgress(done++, total);
      if (best && work.n > MOST) continue;
      run(pair, way);
    }
  // 셋까지는 방향도 모두. 밑면의 두 변은 그 방향으로 놓은 변들의 합 가운데서(6 × 6³ × 7 × 7)
  if (units.length < LEAST)
    for (const order of everyOrder(units))
      for (const turns of everyTurn(list, order)) {
        const own = order.map((g, i) => turned(list[g]!.size, turns[i]!));
        const [xs, ys] = [0, 1].map((k) => [...new Set(own.reduce<number[]>((l, s) => [...l, ...l.map((v) => v + s[k]! + care.between)], [0]))].filter((v) => v > 0 && v <= limit[k]! + EPS)) as [number[], number[]];
        for (const a of xs) for (const b of ys) run([a, b], { order, pick: PICKS[1] }, turns);
      }
  // 어느 밑면에도 다 들지 않았으면(없을 일이지만) 한도의 상자에 하나씩
  if (!best) for (const way of ways) if (!best) run([limit[0]!, limit[1]!], way);
  return best!;
}

/** 판 여섯 장의 맞대기: 옆판끼리는 긴 판과 짧은 판 가운데 어느 것이 끝을 덮는지, 바닥과 뚜껑은 옆판의 위아래를 덮는지 옆판 안에 드는지 */
export interface Joinery {
  thick: number;
  corner: 'long' | 'short';
  ends: 'over' | 'inside';
}
export interface Panels {
  outer: V3;
  /** 바닥 · 뚜껑, 긴 옆판 둘, 짧은 옆판 둘의 가로 × 세로(mm) */
  floor: [number, number];
  long: [number, number];
  short: [number, number];
}
/** 안 치수에서 판의 자르는 치수. 어느 법이든 바깥 치수는 같고 맞댄 데가 겹치지 않는다 */
export function panelsOf([l, w, h]: V3, { thick: t, corner, ends }: Joinery): Panels {
  const high = ends === 'over' ? h : h + 2 * t;
  return {
    outer: [l + 2 * t, w + 2 * t, h + 2 * t],
    floor: ends === 'over' ? [l + 2 * t, w + 2 * t] : [l, w],
    long: [corner === 'long' ? l + 2 * t : l, high],
    short: [corner === 'long' ? w : w + 2 * t, high],
  };
}
/** 판 여섯 장의 부피(mm³) */
export const boardOf = (p: Panels, t: number): number => 2 * t * (p.floor[0] * p.floor[1] + p.long[0] * p.long[1] + p.short[0] * p.short[1]);

// ───────────────────────── 물음 하나 ─────────────────────────

/** 가진 상자: 안 치수와 판의 두께, 상자의 무게(모르면 null), 담을 수 있는 무게(null이면 견주지 않음) */
export interface OwnBox extends Space {
  thick: number;
  tare: number | null;
}
export interface PackJob {
  goods: Goods[];
  care: Care;
  /** 가진 상자들. null이면 맞춰 짠다 */
  own: OwnBox[] | null;
  /** 맞춰 짤 때: 바깥 치수의 한도, 담을 무게의 한도, 판, 판의 밀도(kg/m³ — 모르면 null), 안 치수를 올림할 단위 */
  made: { max: [number | null, number | null, number | null]; load: number | null; joinery: Joinery; rho: number | null; round: number };
  /** 팔레트: 가로 · 세로 · 쌓는 높이와 무게의 한도. null이면 쌓지 않는다 */
  deck: Space | null;
}
/** 상자의 갈래(맞춰 짠 것은 상자마다 하나): 안팎의 치수와 빈 상자의 무게 */
export interface Case extends Space {
  outer: V3;
  tare: number | null;
}
export interface PackAnswer {
  bins: Bin[];
  cases: Case[];
  misfits: Misfit[];
  least: Packed['least'];
  /** 상자 하나가 갈래 하나(차례는 bins의 차례) */
  pallets: Packed | null;
}
export function solve(x: PackJob, onProgress: (done: number, total: number) => void = () => {}): PackAnswer {
  const { goods, care, own, made, deck } = x;
  const t = made.joinery.thick;
  const got = own ? { ...pack(goods, own, care, onProgress), spaces: own } : crates(goods, { size: made.max.map((v) => (v === null ? null : v - 2 * t)) as Limits['size'], load: made.load, round: made.round }, care, onProgress);
  const cases = own
    ? own.map(({ size, load, thick, tare }): Case => ({ size, load, tare, outer: size.map((v) => v + 2 * thick) as V3 }))
    : got.spaces.map(({ size, load }): Case => {
        const p = panelsOf(size, made.joinery);
        return { size, load, outer: p.outer, tare: made.rho === null ? null : (boardOf(p, t) * made.rho) / 1e9 };
      });
  const { bins, misfits, least } = got;
  const pallets = deck && bins.length ? pack(bins.map((b): Goods => ({ size: cases[b.space]!.outer, kg: b.spots.reduce((n, s) => n + (goods[s.goods]!.kg ?? 0), cases[b.space]!.tare ?? 0), count: 1, lie: false, bear: true })), [deck], { between: 0, wall: 0, hold: care.hold }) : null;
  return { bins, cases, misfits, least, pallets };
}
