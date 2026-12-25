/**
 * 582차: 분해 보기 「조립한 방향으로」의 셈 — 부품마다 어느 쪽으로 얼마나, 몇째에 움직이나(순수, DOM 없음 — 검사 워커 check.worker.ts).
 * 떼는 차례 · 거리 · 단계를 정하는 뼈대는 같은 주인의 OpenCAD SKP 뷰어 src/convert/unmake.ts(589차)에서 옮겼다. 걸리는지 보는 눈(unmakesee.ts)과 방향은 이 앱의 것이다:
 * 그쪽은 축에 나란한 판재를 칸마다 그은 줄로 보고, 여기는 둥근 것과 기울여 놓은 것이 많아 부품마다 제 구멍 · 축의 방향으로 삼각형을 꼭 맞게 본다.
 *
 * - 가운데에서 사방으로 밀지 않고 조립한 방향으로 뺀다. 맞닿은 데를 가장 많이 떼는 쪽(볼트는 머리 쪽)으로, 남은 것에 걸리지 않고 끝까지 곧게 빠지는 것부터 차례로 뗀다.
 *   막힌 것(볼트가 누르는 덮개)은 막는 것이 빠진 다음에 뗀다. 떼어 놓을 것이 더 없으면 남은 것은 제자리다(밑판)
 * - 하위 조립은 먼저 통째로 떼고 그 안을 그다음 단계에 뗀다. 통째로는 물려 있으면 낱개로 푼다
 * - 거리: 나중에 뗀 것들이 지나는 자리를 모두 감싼 네모보다 바깥에 놓는다. 그래서 어느 진행에서도 두 부품이 새로 겹치지 않는다
 * - 나사산을 그대로 그린 볼트 · 스냅 링처럼 축이 같고 얕게 물린 것은 달리 뺄 길이 없을 때 축으로 뺀다. 그 밖에 서로 물려 곧게 뺄 수 없는 것(베어링의 공)은 함께 두고 stuck에 적는다
 *
 * 일의 양: 한 층에서 (맞닿은 짝 × 두 부품이 보는 방향)만큼 걸리는지 보고, 닿지 않은 것은 그 방향에서 겹쳐 보이는 것만 처음 걸리는 데까지 본다.
 * 거리와 단계는 떼는 것마다 같은 줄에 놓인 것들(방향이 다르게 옮긴 것은 모두)
 */
import { Boxes } from './project';
import { type Box, dot, type Piece, Seen, type V3 } from './unmakesee';

export type { Piece } from './unmakesee';
/** 제품 나무에서 함께 움직이는 것: 부품(그물 번호들)이거나 하위 조립. 하위 조립에는 이름과 제품 정의의 번호를 적을 수 있다(같은 번호면 안도 같다 — 584차 조립 차례) */
export type Bough = { own: number[] } | { kids: Bough[]; name?: string; def?: number };
/** 검사 워커에 보내는 것과 받는 것 */
export interface UnmakeRequest {
  id: number;
  type: 'unmake';
  pieces: Piece[];
  tree: Bough;
}
export interface UnmakeResponse {
  id: number;
  type: 'unmade';
  result: Unmade;
}
export interface Unmade {
  /** 단계의 수 */
  phases: number;
  /** 부품(나무의 차례)마다 [단계(1부터), x, y, z]를 이은 것(장면 단위) */
  moves: number[][];
  /** 서로 물려 함께 둔 부품들 */
  stuck: number[][];
}

/** 닿은 것으로 볼 틈: 조립 크기의 이 몫 + 얇은 부품 두께의 이 몫(따라간 선 trails.ts와 같다) */
const NEAR = 5e-4;
const THIN = 0.02;
/** 부품 하나에서 살피는 방향의 수 */
const MANY = 12;

/** 함께 움직이는 덩이: 든 부품들과 안에서 쓰는 단계의 수. 부품이 여럿이면 그 안을 어떻게 떼었는지 */
export interface Unit {
  own: number[];
  phases: number;
  build?: Build;
  name?: string;
  def?: number;
}
/** 584차: 덩이 하나의 안을 뗀 차례. 조립 차례(assembly.ts)는 이것을 거꾸로 읽는다. 덩이는 units의 몇 번째인지로 적는다 */
export interface Build {
  units: readonly Unit[];
  /** 뗀 차례대로: 덩이와 방향(번호 × 2, −쪽이면 + 1) */
  order: readonly { u: number; k: number }[];
  /** 끝내 제자리에 남은 것과, 그 가운데 서로 물려 뺄 수 없던 것 */
  left: readonly number[];
  hung: readonly number[];
  /** u에서 떼어야 하는 이웃(맞닿았거나 끼워진 것) */
  near: (u: number) => number[];
  /** u를 k 쪽으로 빼는 길을 막을 수 있는 것들(막는지는 blocks로) */
  ahead: (u: number, k: number) => number[];
  blocks: (u: number, v: number, k: number) => boolean;
  /** 587차(차례를 사람이 고친 것): u가 살피는 방향들 */
  ways: (u: number) => readonly number[];
  /** v가 u를 k 쪽으로 빼는 길에 있는지. 축이 같고 얕게 물린 것(그린 나사산)은 돌려 빼므로 길을 막는 것으로 치지 않는다 */
  bars: (u: number, v: number, k: number) => boolean;
  /** 다른 차례(뗀 차례대로)로 뗄 때 저마다 옮길 거리: 지금 moves에 적힌 안의 거리를 보고, 나중에 뗀 것들이 지나는 자리의 바깥에 */
  lay: (order: readonly { u: number; k: number }[], left: Iterable<number>) => readonly V3[];
}
/** 이웃한 덩이: 내가 살피는 방향(번호 × 2, −쪽이면 + 1)마다 떨어지는 넓이와 그쪽으로 가면 이것에 걸리는지 */
interface Mate {
  v: number;
  need: boolean;
  touch: boolean;
  area: Float64Array;
  bar: Uint8Array;
}
interface Pick {
  u: number;
  /** 방향(번호 × 2, −쪽이면 + 1) */
  k: number;
  rank: number;
  by: number;
  age: number;
}

/** 큰 것부터 꺼내는 더미 */
class Heap {
  private readonly at: Pick[] = [];
  private static above(a: Pick, b: Pick): boolean {
    return a.rank !== b.rank ? a.rank > b.rank : a.by !== b.by ? a.by > b.by : a.u < b.u;
  }
  push(x: Pick): void {
    const l = this.at;
    let i = l.push(x) - 1;
    for (let up = (i - 1) >> 1; i && Heap.above(x, l[up]!); up = (i - 1) >> 1) {
      l[i] = l[up]!;
      l[(i = up)] = x;
    }
  }
  pop(): Pick | undefined {
    const l = this.at;
    const [top, x] = [l[0], l.pop()];
    if (!l.length || !x) return top;
    let i = 0;
    for (;;) {
      let c = 2 * i + 1;
      if (c + 1 < l.length && Heap.above(l[c + 1]!, l[c]!)) c++;
      if (c >= l.length || !Heap.above(l[c]!, x)) break;
      l[i] = l[c]!;
      i = c;
    }
    l[i] = x;
    return top;
  }
}

export function unmake(pieces: readonly Piece[], tree: Bough, onProgress?: (done: number, total: number) => void): Unmade {
  const { phases, moves, stuck } = takeApart(pieces, tree, onProgress);
  return { phases, moves, stuck };
}
/**
 * 떼는 셈과, 584차: 어떻게 떼었는지(whole — 부품이 둘보다 적으면 없다) · 부품의 상자를 묻는 눈(see).
 * firm은 조립 차례를 읽으려는 것: 층마다 가장 큰 것(비슷하게 큰 것이 밑에 깔렸으면 가장 밑의 것)은 다른 것이 하나라도 빠질 수 있으면 움직이지 않고(축에 헐겁게 끼운 고리는 고리가 빠진다), 벌린 다음에야 닿는 것은 이웃으로 치지 않는다
 */
export function takeApart(pieces: readonly Piece[], tree: Bough, onProgress: (done: number, total: number) => void = () => {}, firm = false): Unmade & { whole?: Unit; see?: Seen } {
  const atoms: number[][] = [];
  const count = (b: Bough): void => {
    if ('own' in b) atoms.push(b.own);
    else b.kids.forEach(count);
  };
  count(tree);
  const moves: number[][] = atoms.map(() => []);
  const stuck: number[][] = [];
  if (atoms.length < 2) return { phases: 0, moves, stuck };
  const see = new Seen(pieces, atoms);
  const N = atoms.length;
  const all = atoms.map((_, i) => see.box(i, 0));
  const size = Math.hypot(...[0, 1, 2].map((c) => all.reduce((m, b) => Math.max(m, b.hi[c]!), -Infinity) - all.reduce((m, b) => Math.min(m, b.lo[c]!), Infinity)));
  if (!(size > 0) || !Number.isFinite(size)) return { phases: 0, moves, stuck };
  const touchOf = (a: number, b: number): number => NEAR * size + THIN * Math.min(see.atoms[a]!.thin, see.atoms[b]!.thin);

  // ── 이웃한 부품들 ──
  const mates: number[][] = atoms.map(() => []);
  const flat = (b: Box, more = 0): [number, number, number, number, number] => [b.lo[0] - more, b.lo[1] - more, b.hi[0] + more, b.hi[1] + more, b.hi[2] + more];
  {
    const net = new Boxes(Float32Array.from(all.flatMap((b) => flat(b))));
    all.forEach((b, i) => {
      // 두 얇은 두께 가운데 작은 쪽을 쓰므로 어느 쪽에서 찾아도 제 것이면 넉넉하다
      const more = NEAR * size + THIN * see.atoms[i]!.thin;
      const [x0, y0, x1, y1] = flat(b, more);
      net.query(x0, y0, x1, y1, b.lo[2] - more, (j) => {
        if (j <= i || all[j]!.lo[2] > b.hi[2] + more) return;
        const t = touchOf(i, j);
        for (const [w] of [...see.atoms[i]!.ways.slice(0, 2), ...see.atoms[j]!.ways.slice(0, 2)]) {
          const [p, q] = [see.box(i, w), see.box(j, w)];
          if ([0, 1, 2].some((c) => p.lo[c]! > q.hi[c]! + t || q.lo[c]! > p.hi[c]! + t)) return;
        }
        mates[i]!.push(j);
        mates[j]!.push(i);
      });
    });
  }
  /** 나아간 만큼: 이웃한 짝을 양쪽에서 본 것과, 뗀 부품 */
  const total = mates.reduce((s, l) => s + l.length, N);
  let done = 0;
  const step = (n = 1): void => onProgress(Math.min((done += n), total - 1), total);
  /** 서로 상자 속으로 들어가 있는지: 어느 쪽의 틀로 보아도 겹친다(닿지 않아도 떼어야 보인다) */
  const within = (a: number, b: number): boolean => {
    const t = Math.max(touchOf(a, b), 0.05 * Math.min(see.atoms[a]!.thin, see.atoms[b]!.thin));
    return [0, see.atoms[a]!.ways[0]?.[0] ?? 0, see.atoms[b]!.ways[0]?.[0] ?? 0].every((w) => {
      const [p, q] = [see.box(a, w), see.box(b, w)];
      return [0, 1, 2].every((c) => Math.min(p.hi[c]!, q.hi[c]!) - Math.max(p.lo[c]!, q.lo[c]!) > t);
    });
  };

  /** 한 층: 덩이들을 서로 떼고 하나의 덩이로 돌려준다. loose: 물린 덩이를 이미 낱개로 푼 것 */
  const level = (units: readonly Unit[], loose = false): Unit => {
    const n = units.length;
    const own = units.flatMap((u) => u.own);
    if (n < 2) return units[0] ?? { own, phases: 0 };
    const of = new Map<number, number>();
    units.forEach((u, k) => u.own.forEach((i) => of.set(i, k)));

    // ── 덩이가 틀마다 차지하는 상자(home: 떼기 전, wide: 안에서 떼는 동안 지나는 데까지) ──
    const homes = new Map<number, Box>();
    const wides = new Map<number, Box>();
    const homeOf = (u: number, w: number): Box => {
      let b = homes.get(u * 65536 + w);
      if (!b) {
        homes.set(u * 65536 + w, (b = { lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] }));
        for (const i of units[u]!.own) grow(b, see.box(i, w));
      }
      return b;
    };
    const homeVol = (x: Unit): number => {
      const b: Box = { lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] };
      for (const i of x.own) grow(b, see.box(i, 0));
      return [0, 1, 2].reduce((m, c) => m * (b.hi[c]! - b.lo[c]!), 1);
    };
    const wideOf = (u: number, w: number): Box => {
      if (!units[u]!.phases) return homeOf(u, w);
      let b = wides.get(u * 65536 + w);
      if (!b) {
        wides.set(u * 65536 + w, (b = { lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] }));
        for (const i of units[u]!.own) {
          const at: V3 = [0, 0, 0];
          grow(b, see.box(i, w));
          for (let k = 0; k < moves[i]!.length; k += 4) {
            for (let c = 0; c < 3; c++) at[c]! += moves[i]![k + 1 + c]!;
            grow(b, see.box(i, w), see.frames[w]!.map((e) => dot(at, e)));
          }
        }
      }
      return b;
    };
    /** 그 방향에서 본 덩이들의 상자 나무 */
    const nets = new Map<number, Boxes>();
    const netOf = (w: number, wide: boolean): Boxes => {
      const key = w * 2 + +wide;
      let net = nets.get(key);
      if (!net) nets.set(key, (net = new Boxes(Float32Array.from(units.flatMap((_, u) => flat(wide ? wideOf(u, w) : homeOf(u, w)))))));
      return net;
    };
    const area = units.map((u) => u.own.reduce((s, i) => s + see.atoms[i]!.area, 0) || 1);
    const whole = [0, 1, 2].map((c) => units.reduce((m, _, u) => Math.max(m, homeOf(u, 0).hi[c]!), -Infinity) - units.reduce((m, _, u) => Math.min(m, homeOf(u, 0).lo[c]!), Infinity));
    const longest = units.reduce((s, _, u) => s + Math.max(...[0, 1, 2].map((c) => homeOf(u, 0).hi[c]! - homeOf(u, 0).lo[c]!)), 0) / n;
    /** 떼어 놓을 틈 */
    const space = Math.max(1e-3 * size, Math.min(0.15 * Math.hypot(...whole), 0.5 * longest));
    /** 이 층에서 가장 큰 것은 제자리에 둔다: 맞닿은 데를 떼며 빠지는 다른 것이 없을 때만 움직인다 */
    const bulk = units.map((u) => (u.own.length > 1 ? homeVol(u) : see.atoms[u.own[0]!]!.vol));
    let anchor = bulk.reduce((m, v, u) => (v > bulk[m]! * (1 + 1e-6) ? u : m), 0);
    if (firm) {
      // 비슷하게 큰 것이 그 밑에 깔려 있으면 가장 밑의 것: 쌓은 판은 밑에서부터 쌓는다
      const [up, big] = [see.way([0, 0, 1]), bulk[anchor]! / 2];
      const floor = homeOf(anchor, up).lo[2] + NEAR * size;
      units.forEach((_, u) => void (bulk[u]! >= big && homeOf(u, up).hi[2] <= floor && homeOf(u, up).lo[2] < homeOf(anchor, up).lo[2] && (anchor = u)));
    }

    // ── 덩이마다 살피는 방향: 제 면과 축의 방향, 이웃의 것, 이 층에서 가장 넓은 것 ──
    const pairs = units.map((x, u) => {
      const l = new Map<number, [number, number][]>();
      for (const i of x.own)
        for (const j of mates[i]!) {
          const v = of.get(j);
          if (v === undefined || v === u) continue;
          const had = l.get(v);
          if (had) had.push([i, j]);
          else l.set(v, [[i, j]]);
        }
      return l;
    });
    const add = (m: Map<number, number>, l: readonly (readonly [number, number])[], k: number): void => l.forEach(([w, a]) => m.set(w, (m.get(w) ?? 0) + a * k));
    const top = (m: Map<number, number>, most: number): number[] => [...m].sort((x, y) => y[1] - x[1] || x[0] - y[0]).slice(0, most).map(([w]) => w);
    const total = new Map<number, number>();
    const ownWays = units.map((x) => {
      const m = new Map<number, number>();
      for (const i of x.own) add(m, see.atoms[i]!.ways, 1);
      add(total, [...m], 1);
      return m;
    });
    const usual = top(total, 3);
    const ways = units.map((_, u) => {
      const m = new Map(top(ownWays[u]!, MANY - 4).map((w) => [w, ownWays[u]!.get(w)!]));
      const near = new Map<number, number>();
      for (const l of pairs[u]!.values()) for (const [, j] of l.slice(0, 64)) add(near, see.atoms[j]!.ways.slice(0, 3), 1 / see.atoms[j]!.area);
      for (const w of [...top(near, 4), ...usual]) if (!m.has(w)) m.set(w, 0);
      return [...m.keys()].flatMap((w) => [2 * w, 2 * w + 1]);
    });

    // ── 이웃한 덩이마다 떨어지는 넓이와 걸리는 방향 ──
    const blocks = (u: number, v: number, k: number, l: readonly (readonly [number, number])[] | undefined): boolean => {
      const [w, back] = [k >> 1, !!(k & 1)];
      if (l?.some(([i, j]) => see.blocks(i, j, w, back))) return true;
      const [p, q] = [homeOf(u, w), homeOf(v, w)];
      const apart = (x: Box, y: Box): boolean => [0, 1].some((c) => Math.min(x.hi[c]!, y.hi[c]!) <= Math.max(x.lo[c]!, y.lo[c]!)) || (back ? y.lo[2] >= x.hi[2] : y.hi[2] <= x.lo[2]);
      if (apart(p, q)) return false;
      const those = units[v]!.own.filter((j) => !apart(p, see.box(j, w)));
      return units[u]!.own.some((i) => !apart(see.box(i, w), q) && those.some((j) => see.blocks(i, j, w, back)));
    };
    const around: Mate[][] = units.map(() => []);
    const mateOf = (u: number, v: number, l: readonly (readonly [number, number])[] | undefined, need: boolean): Mate => {
      const m: Mate = { v, need, touch: false, area: new Float64Array(ways[u]!.length), bar: new Uint8Array(ways[u]!.length) };
      ways[u]!.forEach((k, x) => void (m.bar[x] = +blocks(u, v, k, l)));
      ways[u]!.forEach((k, x) => {
        // 앞뒤로 다 막힌 쪽(구멍에 든 축의 옆)의 넓이는 이것이 빠질 때까지 쓰이지 않는다
        if (x % 2 || (m.bar[x] && m.bar[x + 1])) return;
        for (const [i, j] of l ?? []) {
          const got = see.contact(i, j, k >> 1, touchOf(i, j));
          m.area[x]! += got[0];
          m.area[x + 1]! += got[1];
        }
      });
      m.touch = m.area.some((a) => a > 1e-9 * Math.min(area[u]!, area[v]!));
      m.need ||= m.touch || m.bar.some((b, x) => b && m.bar[x ^ 1]) || !!l?.some(([i, j]) => within(i, j) || see.tie(i, j).bite);
      return m;
    };
    /** 이 층에서 본 짝의 수: 처음부터 다시 할 때 거둔다 */
    let looked = 0;
    pairs.forEach((m, u) => m.forEach((l, v) => {
      around[u]!.push(mateOf(u, v, l, false));
      looked += l.length;
      step(l.length);
    }));
    // 안을 떼면 서로 닿을 덩이들도 떼어야 한다
    if (!firm && units.some((x) => x.phases)) {
      const net = netOf(0, true);
      units.forEach((x, u) => {
        const b = wideOf(u, 0);
        net.query(b.lo[0], b.lo[1], b.hi[0], b.hi[1], b.lo[2], (v) => {
          if (v === u || !(x.phases + units[v]!.phases) || wideOf(v, 0).lo[2] > b.hi[2]) return;
          const had = around[u]!.find((m) => m.v === v);
          if (had) had.need = true;
          else around[u]!.push(mateOf(u, v, undefined, true));
        });
      });
    }
    // 한쪽에서만 떼어야 한다고 본 것도 둘이 같이
    around.forEach((l, u) => l.forEach((m) => {
      if (m.need) for (const x of around[m.v]!) if (x.v === u) x.need = true;
    }));

    // ── 떼는 차례 ──
    const left = new Set(units.keys());
    const needs = around.map((l) => l.reduce((s, m) => s + +m.need, 0));
    /** 방향마다: 아직 떨어질 넓이, 걸리는 이웃의 수, 앞뒤로 두른 이웃의 수 */
    const score = around.map((l, u) => ways[u]!.map((_, x) => l.reduce((s, m) => s + m.area[x]!, 0)));
    const held = around.map((l, u) => ways[u]!.map((_, x) => l.reduce((s, m) => s + m.bar[x]!, 0)));
    const caught = around.map((l, u) => ways[u]!.map((_, x) => l.reduce((s, m) => s + (m.bar[x]! & m.bar[x ^ 1]!), 0)));
    const firstHeld = held.map((l) => [...l]);
    // 처음에 막던 것이 제 크기에 견줘 클수록 덜 좋은 쪽이다
    const first = score.map((l, u) => l.map((s, x) => s / (1 + around[u]!.reduce((a, m) => a + (m.bar[x] ? area[m.v]! : 0), 0) / area[u]!) ** 2));
    const age = new Int32Array(n);
    /** 닿지 않은 것 가운데 그쪽을 막는 것: 방향마다 살필 것들과 어디까지 보았는지. 막는 것이 빠지면 이어서 본다 */
    const far = units.map(() => new Map<number, { list: number[]; at: number }>());
    const watch = new Map<number, Set<number>>();
    const open = (u: number, x: number): boolean => {
      if (held[u]![x]) return false;
      let f = far[u]!.get(x);
      const k = ways[u]![x]!;
      if (!f) {
        const near = new Set(around[u]!.map((m) => m.v));
        const b = homeOf(u, k >> 1);
        const list: number[] = [];
        netOf(k >> 1, false).query(b.lo[0], b.lo[1], b.hi[0], b.hi[1], k & 1 ? -Infinity : b.lo[2], (v) => {
          if (v !== u && left.has(v) && !near.has(v) && (!(k & 1) || homeOf(v, k >> 1).lo[2] < b.hi[2])) list.push(v);
        });
        far[u]!.set(x, (f = { list, at: 0 }));
      }
      for (; f.at < f.list.length; f.at++) {
        const v = f.list[f.at]!;
        if (!left.has(v) || !blocks(u, v, k, undefined)) continue;
        const l = watch.get(v);
        if (l) l.add(u);
        else watch.set(v, new Set([u]));
        return false;
      }
      return true;
    };
    /** 그쪽으로 비켜나는 데 드는 거리 */
    const travel = (u: number, x: number): number => {
      const k = ways[u]![x]!;
      const mine = homeOf(u, k >> 1);
      let go = 0;
      for (const m of around[u]!)
        if (m.need && left.has(m.v) && !m.area[x]) {
          const its = homeOf(m.v, k >> 1);
          go = Math.max(go, k & 1 ? mine.hi[2] - its.lo[2] : its.hi[2] - mine.lo[2]);
        }
      return go;
    };
    const heap = new Heap();
    const look = (u: number): void => {
      if (!needs[u] || !left.has(u)) return;
      const k = ways[u]!;
      const tell = (x: number, rank: number, by: number): void => heap.push({ u, k: x, rank, by, age: age[u]! });
      const live = k.map((_, x) => score[u]![x]! > 1e-9 * area[u]! && !caught[u]![x]);
      const most = live.reduce((m, on, x) => (on ? Math.max(m, first[u]![x]!) : m), 0);
      // 가장 넓게 떼는 쪽이 트인 것. 막혔으면 그쪽이 트일 때까지 기다린다. 제 크기에 견줘 많이 떼는 것부터: 볼트가 판에서 빠지지 판이 볼트에서 빠지지 않는다
      let best = [-1, 0, 0];
      const weigh = (x: number, rank: number, by: number): void => {
        if (best[0]! < 0 || rank > best[1]! || (rank === best[1] && by > best[2]! + 1e-12)) best = [x, rank, by];
      };
      k.forEach((_, x) => live[x] && open(u, x) && weigh(x, first[u]![x]! > 0.9 * most ? 3 : 2, ((score[u]![x]! / area[u]!) * space) / (space + travel(u, x))));
      // 떼는 넓이는 없지만 미끄러져 나오는 것(구멍에 꼭 맞은 핀): 처음에 막던 것이 적은 쪽, 그다음 짧은 쪽
      if (best[0]! < 0) k.forEach((_, x) => open(u, x) && weigh(x, 1, -firstHeld[u]![x]! - travel(u, x) / (8 * size)));
      if (best[0]! >= 0) tell(best[0]!, best[1]! - (u === anchor ? (firm ? 4 : 1.5) : 0), best[2]!);
    };
    const order: { u: number; k: number }[] = [];
    const take = (u: number, x: number): void => {
      order.push({ u, k: ways[u]![x]! });
      left.delete(u);
      step();
      const again = new Set(watch.get(u));
      for (const m of around[u]!) {
        if (!left.has(m.v)) continue;
        needs[m.v]! -= +m.need;
        again.add(m.v);
      }
      for (const v of again) {
        const m = around[v]!.find((y) => y.v === u);
        if (m)
          for (let y = 0; y < ways[v]!.length; y++) {
            score[v]![y]! -= m.area[y]!;
            held[v]![y]! -= m.bar[y]!;
            caught[v]![y]! -= m.bar[y]! & m.bar[y ^ 1]!;
          }
        age[v]!++;
        look(v);
      }
    };
    for (const u of left) look(u);
    for (;;) {
      const p = heap.pop();
      if (p) {
        if (left.has(p.u) && age[p.u] === p.age) take(p.u, p.k);
        continue;
      }
      // 곧게 빠지는 것이 없다: 축이 같고 얕게 물린 것뿐이면 그 축으로
      const [u, x] = screw() ?? [-1, 0];
      if (u >= 0) {
        take(u, x);
        continue;
      }
      const s = lump();
      if (!s) break;
      // 하나씩은 못 빼도 함께는 빠지는 것들: 하나로 보고 처음부터
      done -= order.length + looked;
      const one = level(s.map((v) => units[v]!));
      return level([...units.filter((_, v) => !s.includes(v)), one], loose);
    }
    function screw(): [number, number] | null {
      let best: [number, number, number] | null = null;
      for (const u of left)
        if (needs[u])
          ways[u]!.forEach((k, x) => {
            if (!held[u]![x]) return;
            const l = around[u]!.filter((m) => left.has(m.v) && m.bar[x]);
            const go = travel(u, x) + (u === anchor ? 1e3 * size : 0);
            if (best && go >= best[2]) return;
            const slips = l.every((m) => pairs[u]!.get(m.v)?.every(([i, j]) => !see.blocks(i, j, k >> 1, !!(k & 1)) || see.screwed(i, j, k >> 1, !!(k & 1))) ?? false);
            if (slips && [...left].every((v) => v === u || l.some((m) => m.v === v) || !blocks(u, v, k, pairs[u]!.get(v)))) best = [u, x, go];
          });
      return best && [best[0], best[1]];
    }
    /** 어느 한쪽으로 함께 가면 남은 것에 걸리지 않는 가장 작은 무리(둘 이상, 남은 것과 떼어야 하는 것) */
    function lump(): number[] | null {
      const l = [...left];
      if (l.length < 3 || !l.some((u) => needs[u])) return null;
      const m = new Map<number, number>();
      for (const u of l) add(m, [...ownWays[u]!], 1);
      let best: number[] | null = null;
      for (const w of top(m, MANY - 4))
        for (const k of [2 * w, 2 * w + 1]) {
          const bar = new Map(l.map((u) => [u, l.filter((v) => v !== u && blocks(u, v, k, pairs[u]!.get(v)))]));
          for (const s of knots(l, bar)) {
            const inside = new Set(s);
            if (s.length < 2 || s.length === l.length || (best && s.length >= best.length)) continue;
            if (s.every((u) => bar.get(u)!.every((v) => inside.has(v))) && s.some((u) => around[u]!.some((x) => x.need && left.has(x.v) && !inside.has(x.v)))) best = s;
          }
        }
      return best;
    }
    const hung = [...left].filter((u) => needs[u]);
    if (hung.length) {
      const l = hung.flatMap((u) => units[u]!.own);
      for (const i of l) moves[i] = [];
      // 하위 조립째 물렸으면 낱개로 풀어 한 번 더: 그 안에는 빠지는 것이 있다
      if (!loose && l.length > hung.length) {
        done -= order.length + looked;
        return level([...units.filter((_, u) => !hung.includes(u)), ...l.map((i): Unit => ({ own: [i], phases: 0 }))], true);
      }
      stuck.push(l);
      for (const u of hung) for (const w of see.frames.keys()) wides.delete(u * 65536 + w);
      nets.clear();
    }

    // ── 거리: 나중에 뗀 것부터, 그것들이 지나는 자리의 바깥에 ──
    const way = (k: number): V3 => see.frames[k >> 1]![2].map((v) => (k & 1 ? -v : v)) as V3;
    let by: V3[] = [];
    /** 떼는 동안 지나는 데까지 감싼 상자 */
    const swept = (v: number, w: number): Box => {
      const b = wideOf(v, w);
      const at = see.frames[w]!.map((e) => dot(e, by[v]!));
      return { lo: b.lo.map((x, c) => x + Math.min(0, at[c]!)) as V3, hi: b.hi.map((x, c) => x + Math.max(0, at[c]!)) as V3 };
    };
    const over = (p: Box, q: Box): number => Math.min(Math.min(p.hi[0], q.hi[0]) - Math.max(p.lo[0], q.lo[0]), Math.min(p.hi[1], q.hi[1]) - Math.max(p.lo[1], q.lo[1]));
    const EPS = 1e-6 * size;
    /** x가 처음부터 y보다 k쪽에 있다 */
    const ahead = (x: number, y: number, k: number): boolean => {
      const [p, q] = [homeOf(x, k >> 1), homeOf(y, k >> 1)];
      const t = NEAR * size;
      return k & 1 ? q.lo[2] >= p.hi[2] - t : p.lo[2] >= q.hi[2] - t;
    };
    const lay = (order: readonly { u: number; k: number }[], left: Iterable<number>, least = 0): Map<number, number> => {
      by = units.map(() => [0, 0, 0]);
      const kOf = new Map(order.map(({ u, k }) => [u, k]));
      const placed = new Set(left);
      const strays: number[] = [];
      for (const { u, k } of [...order].reverse()) {
        const w = k >> 1;
        const mine = wideOf(u, w);
        let go = 0;
        const clear = (v: number): void => {
          if (!placed.has(v)) return;
          const its = swept(v, w);
          const o = kOf.get(v);
          const m = around[u]!.find((x) => x.v === v);
          // 저것이 이것에서 곧게 멀어지면 이미 떨어진다
          if (o !== undefined && Math.abs(dot(way(o), way(k))) < 1e-6 && ahead(v, u, o)) {
            const [p, q] = [wideOf(v, o >> 1), wideOf(u, o >> 1)];
            if (dot(by[v]!, way(o)) + (o & 1 ? q.lo[2] - p.hi[2] : p.lo[2] - q.hi[2]) > 0.9 * space) return;
          }
          // 나란히 가는 것은 처음에 닿아 있었을 때만 떼어 놓는다
          if (over(mine, its) <= (m?.need && (o !== k || m.touch) ? -space / 4 : EPS)) return;
          go = Math.max(go, space + (k & 1 ? mine.hi[2] - its.lo[2] : its.hi[2] - mine.lo[2]));
        };
        const pad = space / 4;
        netOf(w, true).query(mine.lo[0] - pad, mine.lo[1] - pad, mine.hi[0] + pad, mine.hi[1] + pad, -Infinity, (v) => void (v !== u && clear(v)));
        for (const v of strays) if (Math.abs(dot(way(kOf.get(v)!), way(k))) < 1 - 1e-6) clear(v);
        by[u] = way(k).map((v) => v * (go || least)) as V3;
        placed.add(u);
        strays.push(u);
      }
      return kOf;
    };
    const kOf = lay(order, left);

    // ── 단계: 먼저 뗀 것이 비켜야 움직일 수 있는 것은 다음 단계에 ──
    const at = new Map<number, number>();
    const used = [...new Set(order.map(({ k }) => k >> 1))];
    const rank = new Map(order.map(({ u }, m) => [u, m]));
    let phases = 0;
    order.forEach(({ u, k }, m) => {
      let mine = 1;
      for (const w of used) {
        const q = swept(u, w);
        netOf(w, true).query(q.lo[0], q.lo[1], q.hi[0], q.hi[1], -Infinity, (e) => {
          const o = kOf.get(e);
          if (o === undefined || o >> 1 !== w || rank.get(e)! >= m || over(wideOf(e, w), q) <= EPS) return;
          const same = Math.abs(dot(way(o), way(k)));
          const calm = same > 1 - 1e-9 || ahead(e, u, o) || (same < 1e-6 && ahead(u, e, k));
          mine = Math.max(mine, at.get(e)! + (calm ? 0 : 1));
        });
      }
      at.set(u, mine);
      phases = Math.max(phases, mine);
    });
    let deep = 0;
    units.forEach((x, u) => {
      for (const i of x.own) {
        const l = moves[i]!;
        for (let k = 0; k < l.length; k += 4) deep = Math.max(deep, (l[k]! += phases));
        if (at.has(u) && by[u]!.some((v) => v)) l.unshift(at.get(u)!, ...by[u]!);
      }
    });
    const build: Build = {
      units,
      order,
      left: [...left],
      hung,
      near: (u) => around[u]!.filter((m) => m.need).map((m) => m.v),
      ahead: (u, k) => {
        const b = homeOf(u, k >> 1);
        const out = new Set(around[u]!.map((m) => m.v));
        netOf(k >> 1, false).query(b.lo[0], b.lo[1], b.hi[0], b.hi[1], k & 1 ? -Infinity : b.lo[2], (v) => void (v !== u && out.add(v)));
        return [...out];
      },
      blocks: (u, v, k) => blocks(u, v, k, pairs[u]!.get(v)),
      ways: (u) => ways[u]!,
      bars: (u, v, k) => {
        const [w, back] = [k >> 1, !!(k & 1)];
        return blocks(u, v, k, pairs[u]!.get(v)) && units[u]!.own.some((i) => units[v]!.own.some((j) => see.blocks(i, j, w, back) && !see.screwed(i, j, w, back)));
      },
      lay: (list, stay) => {
        wides.clear();
        nets.clear();
        // 그 길에 놓인 것이 없어도(닿는 부품을 뒤 단계로 옮겼다) 그 단계에 움직이는 것이 보이게
        lay(list, stay, space);
        return by;
      },
    };
    return { own, phases: Math.max(phases, deep), build };
  };

  let next = 0;
  const solve = (b: Bough): Unit => {
    if ('own' in b) return { own: [next++], phases: 0 };
    const { kids, name, def } = b;
    return { ...level(kids.map(solve)), ...(name === undefined ? {} : { name }), ...(def === undefined ? {} : { def }) };
  };
  const whole = solve(tree);
  onProgress(total, total);
  return { phases: whole.phases, moves, stuck, whole, see };
}

/** 상자를 by만큼 옮긴 상자까지 넓힌다 */
function grow(b: Box, x: Box, by: readonly number[] = [0, 0, 0]): void {
  for (let c = 0; c < 3; c++) {
    b.lo[c] = Math.min(b.lo[c]!, x.lo[c]! + by[c]!);
    b.hi[c] = Math.max(b.hi[c]!, x.hi[c]! + by[c]!);
  }
}

/** 화살(u → 그것을 막는 것들)로 서로 돌아오는 묶음들(Tarjan) */
function knots(all: readonly number[], to: ReadonlyMap<number, readonly number[]>): number[][] {
  const out: number[][] = [];
  const [no, low, on] = [new Map<number, number>(), new Map<number, number>(), new Set<number>()];
  const stack: number[] = [];
  const enter = (u: number): { u: number; next: number } => {
    no.set(u, no.size);
    low.set(u, no.get(u)!);
    stack.push(u);
    on.add(u);
    return { u, next: 0 };
  };
  for (const start of all) {
    if (no.has(start)) continue;
    const calls = [enter(start)];
    while (calls.length) {
      const c = calls[calls.length - 1]!;
      const v = to.get(c.u)![c.next++];
      if (v !== undefined) {
        if (!no.has(v)) calls.push(enter(v));
        else if (on.has(v)) low.set(c.u, Math.min(low.get(c.u)!, no.get(v)!));
        continue;
      }
      calls.pop();
      const up = calls[calls.length - 1];
      if (up) low.set(up.u, Math.min(low.get(up.u)!, low.get(c.u)!));
      if (low.get(c.u) !== no.get(c.u)) continue;
      const s = stack.splice(stack.indexOf(c.u));
      for (const u of s) on.delete(u);
      out.push(s);
    }
  }
  return out;
}
