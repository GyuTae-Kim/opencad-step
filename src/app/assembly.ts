/**
 * 조립 차례(584차 — 순수, DOM 없음. 투영도 워커 조각): 떼는 셈(unmake.ts)을 거꾸로 읽어, 한 쪽에 하나씩 그릴 단계로 묶는다(그리는 것은 steppdf.ts).
 * 파일에는 조립 차례가 없다. 이것은 형상에서 셈한 한 가지 차례이고, 다른 차례로도 끼울 수 있다.
 *
 * - 지키는 것 둘: 먼저 놓은 것이 뒤에 끼울 것의 길을 막지 않는다(떼는 셈에서 길을 막아 먼저 빠져야 했던 것은 뒤에 끼운다). 끼우는 것은 이미 놓인 것 하나에는 닿는다(공중에 놓이지 않는다)
 * - 되도록 지키는 것: 서로 닿는 둘 가운데 어느 쪽을 먼저 놓아도 되면 큰 것이 먼저다. 밑에서 끼우는 볼트는 덮개를 얹은 다음에 끼운다(얹기 전에도 끼울 수는 있다)
 * - 이 안에서, 지금 끼울 수 있는 것 가운데 떼는 셈에서 가장 나중에 빠진 것부터. 그와 같은 부품은 몇 개든 한 단계다(볼트 여덟). 다른 부품은 같은 쪽으로 끼우는 것만 모두 세 가지까지 더한다:
 *   손이 한 방향으로 하는 일이 한 쪽에 모이고, 한눈에 셀 수 있다(스스로 정한 것)
 * - 하위 조립은 따로 짓고(묶음 — 쪽이 따로 있다) 통째로 끼운다. 같은 제품이 여러 번 놓였으면 한 번만 짓고 몇 개를 만들지 적는다. 안에서 뗄 수 있는 것이 없는 하위 조립(베어링)은 쪽을 따로 두지 않고
 *   끼우는 쪽에 부품을 적는다
 * - 서로 물려 곧게 뺄 수 없던 것(hung)과 아무것에도 닿지 않은 것(alone)은 차례를 알 수 없다. 묶음의 첫 쪽에 제자리로 놓고 그렇다고 적는다
 * - 떨어뜨리는 거리는 끼우는 쪽에서 겹쳐 보이는 것들을 모두 지난 다음의 틈이다. 분해 보기의 거리는 모든 부품을 한 장에 벌리는 것이라 여기서는 너무 멀다
 *
 * 일의 양: 묶음마다 (뗀 덩이 × 그 길에서 겹쳐 보이는 덩이)를 많아야 한 번씩 보고, 단계마다 (끼울 것 × 이미 놓인 부품)의 상자를 본다
 */
import { type Bough, takeApart, type Unit } from './unmake';
import { type Box, dot, type Piece, type Seen, type V3 } from './unmakesee';

/** 단계에 적을 한 줄거리: 부품 하나(atoms의 번호 하나)이거나, 앞에서 지은 묶음 하나 */
export interface Entry {
  own: readonly number[];
  group?: number;
}
/** 함께 움직이는 것: 든 것들과, 제자리에서 떨어뜨릴 거리(장면 단위) */
export interface Put {
  list: Entry[];
  by: V3;
}
export interface Step {
  /** 짓는 묶음(groups의 몇 번째 — 온 조립이면 -1) */
  group: number;
  /** 앞 단계까지 놓은 부품들 */
  home: number[];
  /** 묶음의 첫 단계에서 먼저 놓는 것들과, 이번에 끼우는 것들 */
  base: Put[];
  add: Put[];
  /** 차례를 알 수 없는 것들: 서로 물린 것끼리, 아무것에도 닿지 않은 것 */
  hung: number[][];
  alone: number[];
}
export interface Group {
  /** 하위 조립의 이름(파일에 없이 함께 빠지는 것끼리 묶은 것이면 없다) */
  name?: string;
  /** 만들 개수 */
  many: number;
}
export interface Order {
  /** 부품마다의 그물들(나무의 차례) */
  atoms: number[][];
  steps: Step[];
  groups: Group[];
}

/** 한 단계에 담는 부품의 가지 수 */
const KINDS = 3;
/** 떨어뜨릴 틈: 조립 크기의 이 몫과 끼울 것의 긴 쪽의 이 몫 가운데 작은 것, 적어도 조립 크기의 이 몫(작은 나사도 떨어진 것이 보이게) */
const GAP = 0.15;
const HALF = 0.5;
const LEAST = 0.04;

const spread = (boxes: readonly Box[]): Box => {
  const b: Box = { lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] };
  for (const x of boxes)
    for (let c = 0; c < 3; c++) {
      b.lo[c] = Math.min(b.lo[c]!, x.lo[c]!);
      b.hi[c] = Math.max(b.hi[c]!, x.hi[c]!);
    }
  return b;
};
const sides = (b: Box): V3 => [0, 1, 2].map((c) => b.hi[c]! - b.lo[c]!) as V3;

/** kind는 그 그물들로 된 부품의 종류(같은 수면 같은 부품 — 모르면 -1). 끼울 차례가 하나도 없으면 steps가 빈다 */
export function orderOf(pieces: readonly Piece[], tree: Bough, kind: (own: readonly number[]) => number, progress?: (done: number, total: number) => void): Order {
  const atoms: number[][] = [];
  const count = (b: Bough): void => {
    if ('own' in b) atoms.push(b.own);
    else b.kids.forEach(count);
  };
  count(tree);
  const out: Order = { atoms, steps: [], groups: [] };
  const { whole, see: eye } = takeApart(pieces, tree, progress, true);
  if (!whole?.build || !eye) return out;
  const see: Seen = eye;

  /** 안에 끼우는 차례가 있는 하위 조립 */
  const made = (x: Unit): boolean => !!x.build?.order.length;
  // ── 같은 것끼리 같은 번호 ──
  const ids = new Map<string, number>();
  const known = new Map<Unit, number>();
  const idOf = (x: Unit): number => {
    let id = known.get(x);
    if (id !== undefined) return id;
    const k = x.build ? -1 : kind(atoms[x.own[0]!]!);
    const key = !x.build ? (k < 0 ? `a${x.own[0]}` : `k${k}`) : `${x.def === undefined ? `u${known.size}` : `d${x.def}`}${made(x) ? '' : '-'}(${x.build.units.map(idOf).sort((a, b) => a - b).join()})`;
    id = ids.get(key);
    if (id === undefined) ids.set(key, (id = ids.size));
    known.set(x, id);
    return id;
  };
  /** 묶음마다 온 조립에 몇 번 들었는지 */
  const times = new Map<number, number>();
  const tell = (x: Unit): void => {
    for (const u of x.build?.units ?? []) {
      if (made(u)) times.set(idOf(u), (times.get(idOf(u)) ?? 0) + 1);
      tell(u);
    }
  };
  tell(whole);

  const groups = new Map<number, number>();
  const groupOf = (x: Unit): number => {
    const id = idOf(x);
    let g = groups.get(id);
    if (g === undefined) {
      groups.set(id, (g = out.groups.push({ ...(x.name ? { name: x.name } : {}), many: times.get(id)! }) - 1));
      track(x, g);
    }
    return g;
  };
  /** 덩이에 든 것들. 따로 짓는 묶음이면 그 쪽들을 먼저 만든다 */
  const entries = (x: Unit, hung: number[][]): Entry[] => {
    if (!x.build) return [{ own: x.own }];
    if (made(x)) return [{ own: x.own, group: groupOf(x) }];
    const stuck = x.build.hung.flatMap((u) => x.build!.units[u]!.own);
    if (stuck.length) hung.push(stuck);
    return x.build.units.flatMap((u) => entries(u, hung));
  };
  const wayOf = (k: number): V3 => see.frames[k >> 1]![2].map((v) => (k & 1 ? -v : v)) as V3;

  /** 묶음 하나를 짓는 단계들 */
  function track(x: Unit, group: number): void {
    const { units, order, left, hung, near, ahead, blocks } = x.build!;
    // ── 먼저 놓아야 하는 것: 나를 빼는 길을 막던 것은 내가 놓인 다음에. 남이 이미 그렇게 정한 것은 다시 묻지 않는다 ──
    const rank = new Map(order.map(({ u }, m) => [u, m]));
    const wait = new Int32Array(units.length);
    const heirs: number[][] = units.map(() => []);
    const past: Uint32Array[] = [];
    order.forEach(({ u, k }, m) => {
      const mine = new Uint32Array((order.length + 31) >> 5);
      past.push(mine);
      const list = ahead(u, k).flatMap((v) => (rank.get(v) ?? m) < m ? [rank.get(v)!] : []);
      for (const e of list.sort((a, b) => b - a)) {
        const v = order[e]!.u;
        if ((mine[e >> 5]! >>> (e & 31)) & 1 || !blocks(u, v, k)) continue;
        past[e]!.forEach((w, i) => (mine[i]! |= w));
        mine[e >> 5]! |= 1 << (e & 31);
        heirs[u]!.push(v);
        wait[v]!++;
      }
    });

    const here = new Set(left);
    let home: number[] = [];
    let base: readonly number[] = left;
    let todo = order.map(({ u }) => u).reverse();
    const kOf = new Map(order.map(({ u, k }) => [u, k]));
    const boxOf = (u: number, w: number): Box => spread(units[u]!.own.map((i) => see.box(i, w)));
    const vol = units.map((x) => x.own.reduce((s, i) => s + see.atoms[i]!.vol, 0));
    /** 닿는 것 가운데 저보다 크고, 제 뒤에 와야 하는 것도 아닌 것이 모두 놓였는지 */
    const settled = (u: number): boolean => {
      const later = past[rank.get(u)!]!;
      return near(u).every((v) => here.has(v) || vol[v]! <= vol[u]! * (1 + 1e-6) || (later[rank.get(v)! >> 5]! >>> (rank.get(v)! & 31)) & 1);
    };
    do {
      const set = [...home, ...base.flatMap((u) => units[u]!.own)];
      // ── 이번에 끼울 것들 ──
      let ready = todo.filter((u) => !wait[u] && near(u).some((v) => here.has(v)));
      const calm = ready.filter(settled);
      // 가장 나중에 빠진 것은 늘 끼울 수 있다(빠질 때 남은 것에 닿아 있었고, 그 길에 남은 것이 없었다)
      ready = calm.length ? calm : ready.length ? ready : todo.slice(0, 1);
      const [first] = ready;
      const took: { u: number; id: number; k: number; go: number; by: V3 }[] = [];
      if (first !== undefined) {
        const [mine, way] = [idOf(units[first]!), wayOf(kOf.get(first)!)];
        const kinds = new Set([mine]);
        for (const own of [true, false])
          for (const u of ready) {
            const [id, k] = [idOf(units[u]!), kOf.get(u)!];
            if ((id === mine) !== own) continue;
            if (!own && (dot(wayOf(k), way) < 1 - 1e-6 || (!kinds.has(id) && kinds.size >= KINDS))) continue;
            kinds.add(id);
            took.push({ u, id, k, go: 0, by: [0, 0, 0] });
          }
        const all = spread([...set, ...took.flatMap(({ u }) => units[u]!.own)].map((i) => see.box(i, 0)));
        const size = Math.hypot(...sides(all));
        for (const t of took) {
          const [w, back] = [t.k >> 1, t.k & 1];
          const box = boxOf(t.u, w);
          for (const j of set) {
            const its = see.box(j, w);
            if ([0, 1].every((c) => Math.min(box.hi[c]!, its.hi[c]!) - Math.max(box.lo[c]!, its.lo[c]!) > 1e-6 * size)) t.go = Math.max(t.go, back ? box.hi[2] - its.lo[2] : its.hi[2] - box.lo[2]);
          }
          t.go += Math.min(GAP * size, Math.max(LEAST * size, HALF * sides(box).reduce((m, v) => Math.max(m, v), 0)));
        }
        // 같은 부품이 같은 쪽으로 가면 나란히 놓이게 가장 먼 것에 맞춘다
        for (const t of took) t.by = wayOf(t.k).map((v) => v * took.reduce((m, y) => (y.id === t.id && y.k === t.k ? Math.max(m, y.go) : m), 0)) as V3;
      }
      // 다른 쪽으로 떨어뜨린 것끼리 부딪히면 뒤의 것은 다음 단계에
      const swept = (t: (typeof took)[number]): Box => {
        const b = boxOf(t.u, 0);
        const by = see.frames[0]!.map((e) => dot(e, t.by));
        return { lo: b.lo.map((v, c) => v + Math.min(0, by[c]!)) as V3, hi: b.hi.map((v, c) => v + Math.max(0, by[c]!)) as V3 };
      };
      const add: typeof took = [];
      const lanes: Box[] = [];
      for (const t of took) {
        const b = swept(t);
        if (add.some((o, i) => o.k !== t.k && [0, 1, 2].every((c) => Math.min(b.hi[c]!, lanes[i]!.hi[c]!) > Math.max(b.lo[c]!, lanes[i]!.lo[c]!)))) continue;
        add.push(t);
        lanes.push(b);
      }

      // ── 단계 하나 ──
      const stuck: number[][] = [];
      const puts = (list: readonly number[], by: (u: number) => V3): Put[] => list.map((u) => ({ list: entries(units[u]!, stuck), by: by(u) }));
      const byOf = new Map(add.map((t) => [t.u, t.by]));
      const step: Step = { group, home, base: puts(base, () => [0, 0, 0]), add: puts(add.map((t) => t.u), (u) => byOf.get(u)!), hung: stuck, alone: [] };
      if (base.length) {
        if (hung.length) stuck.push(hung.flatMap((u) => units[u]!.own));
        step.alone = base.filter((u) => !hung.includes(u) && !near(u).length).flatMap((u) => units[u]!.own);
      }
      out.steps.push(step);
      home = [...set, ...add.flatMap(({ u }) => units[u]!.own)];
      base = [];
      for (const { u } of add) {
        here.add(u);
        for (const v of heirs[u]!) wait[v]!--;
      }
      todo = todo.filter((u) => !here.has(u));
    } while (todo.length);
  }
  // 온 조립에서 뗄 것이 없어도 그 안에 지을 묶음이 있으면(따로 선 기계 둘) 그것들을 짓고 함께 놓는다
  if (made(whole) || times.size) track(whole, -1);
  // 묶음의 번호는 짓는 차례로: 하위 조립 속의 하위 조립을 먼저 짓는다
  const turn = [...new Set(out.steps.map((s) => s.group))].filter((g) => g >= 0);
  const next = new Map(turn.map((g, i) => [g, i]));
  const named = ({ list, by }: Put): Put => ({ list: list.map((e) => (e.group === undefined ? e : { ...e, group: next.get(e.group)! })), by });
  return { atoms, steps: out.steps.map((s) => ({ ...s, group: next.get(s.group) ?? -1, base: s.base.map(named), add: s.add.map(named) })), groups: turn.map((g) => out.groups[g]!) };
}
