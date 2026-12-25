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
 * - 사람이 고친 차례(587차 — edit): 단계마다 무엇을 끼울지만 사람이 정한다. 한 단계 안의 차례와 끼우는 방향은 그대로 셈하고, 이미 놓인 것에 걸리지 않는 곧은 길이 없으면 무엇에 닿는지 적는다(hits).
 *   고칠 때 없던 부품은 앱의 차례에서 그 앞에 오는 것이 다 놓인 다음에 두고 어디에 넣었는지 돌려준다(added). 분해 보기는 같은 단계를 거꾸로 벌린다(moves)
 * - 떨어뜨리는 거리는 끼우는 쪽에서 겹쳐 보이는 것들을 모두 지난 다음의 틈이다. 분해 보기의 거리는 모든 부품을 한 장에 벌리는 것이라 여기서는 너무 멀다
 *
 * 일의 양: 묶음마다 (뗀 덩이 × 그 길에서 겹쳐 보이는 덩이)를 많아야 한 번씩 보고, 단계마다 (끼울 것 × 이미 놓인 부품)의 상자를 본다
 */
import { type Bough, takeApart, type Unit, type Unmade } from './unmake';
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
  /** 587차: 곧은 길이 이미 놓인 것에 닿는 것들(사람이 고친 차례에만)과, 사람이 적은 말 */
  hits: { who: Entry; by: Entry[] }[];
  note?: string;
  /** 고칠 수 있는 덩이들(놓는 차례로): 든 부품들과, 같은 묶음을 여러 번 놓았으면 그 자리들의 것까지 */
  items: { own: readonly number[]; all: readonly number[]; group?: number }[];
}
/** 587차: 사람이 고친 차례. 단계마다 어느 묶음의 것인지(같은 묶음끼리 같은 수)와 거기서 놓는 그물들 */
export interface OrderEdit {
  steps: { track: number; ids: readonly number[]; note?: string }[];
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
  /** 고친 차례에 없어 앱이 넣은 것들과 그 단계(1부터) */
  added: { own: readonly number[]; step: number }[];
}
/** 한 번 셈해 두고 차례를 고칠 때마다 다시 묻는 것(587차) */
export interface OrderDesk {
  make: (edit?: OrderEdit | null) => Order;
  /** 마지막으로 만든 차례의 단계를 거꾸로 벌리는 자리(단계 n의 부품은 마지막에서 n번째에 뺀다) */
  moves: () => Unmade;
}
/** 묶음 하나를 놓는 단계: 먼저 놓는 것과 끼우는 것(방향 · 떨어뜨릴 거리), 길이 닿는 것 */
interface Laid {
  home: number[];
  base: readonly number[];
  add: { u: number; k: number; by: V3 }[];
  hits: { u: number; by: number[] }[];
  note?: string;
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

/** 끼울 차례가 하나도 없으면 steps가 빈다 */
export const orderOf = (pieces: readonly Piece[], tree: Bough, kind: (own: readonly number[]) => number, progress?: (done: number, total: number) => void, edit?: OrderEdit | null): Order => orderDesk(pieces, tree, kind, progress).make(edit);

/** kind는 그 그물들로 된 부품의 종류(같은 수면 같은 부품 — 모르면 -1) */
export function orderDesk(pieces: readonly Piece[], tree: Bough, kind: (own: readonly number[]) => number, progress?: (done: number, total: number) => void): OrderDesk {
  const atoms: number[][] = [];
  const count = (b: Bough): void => {
    if ('own' in b) atoms.push(b.own);
    else b.kids.forEach(count);
  };
  count(tree);
  const { whole, see: eye, moves } = takeApart(pieces, tree, progress, true);
  if (!whole?.build || !eye) return { make: () => ({ atoms, steps: [], groups: [], added: [] }), moves: () => ({ phases: 0, moves: atoms.map(() => []), stuck: [] }) };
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
  /** 묶음마다 온 조립에 놓인 자리들 */
  const times = new Map<number, Unit[]>();
  const tell = (x: Unit): void => {
    for (const u of x.build?.units ?? []) {
      if (made(u)) times.set(idOf(u), [...(times.get(idOf(u)) ?? []), u]);
      tell(u);
    }
  };
  tell(whole);
  const wayOf = (k: number): V3 => see.frames[k >> 1]![2].map((v) => (k & 1 ? -v : v)) as V3;
  const boxOf = (x: Unit, w: number): Box => spread(x.own.map((i) => see.box(i, w)));
  const bulk = (x: Unit): number => x.own.reduce((s, i) => s + see.atoms[i]!.vol, 0);
  /** 끼울 것을 떨어뜨릴 틈 */
  const gapOf = (box: Box, size: number): number => Math.min(GAP * size, Math.max(LEAST * size, HALF * sides(box).reduce((m, v) => Math.max(m, v), 0)));
  const sizeOf = (own: readonly number[]): number => Math.hypot(...sides(spread(own.map((i) => see.box(i, 0)))));
  const clash = (a: Box, b: Box, eps: number): boolean => [0, 1].every((c) => Math.min(a.hi[c]!, b.hi[c]!) - Math.max(a.lo[c]!, b.lo[c]!) > eps);
  /** 거기까지 옮기는 동안 지나는 상자 */
  const swept = (x: Unit, by: V3, w: number): Box => {
    const b = boxOf(x, w);
    const at = see.frames[w]!.map((e) => dot(e, by));
    return { lo: b.lo.map((v, c) => v + Math.min(0, at[c]!)) as V3, hi: b.hi.map((v, c) => v + Math.max(0, at[c]!)) as V3 };
  };
  /** 같은 부품이 같은 쪽으로 가면 나란히 놓이게 가장 먼 것에 맞춘다 */
  const even = (took: readonly { id: number; k: number; go: number; by: V3 }[]): void => {
    for (const t of took) t.by = wayOf(t.k).map((v) => v * took.reduce((m, y) => (y.id === t.id && y.k === t.k ? Math.max(m, y.go) : m), 0)) as V3;
  };

  /** 앱이 정한 단계들 */
  const autos = new Map<Unit, Laid[]>();
  function auto(x: Unit): Laid[] {
    const had = autos.get(x);
    if (had) return had;
    const out: Laid[] = [];
    autos.set(x, out);
    const { units, order, left, near, ahead, blocks } = x.build!;
    // ── 먼저 놓아야 하는 것: 나를 빼는 길을 막던 것은 내가 놓인 다음에. 남이 이미 그렇게 정한 것은 다시 묻지 않는다 ──
    const rank = new Map(order.map(({ u }, m) => [u, m]));
    const wait = new Int32Array(units.length);
    const heirs: number[][] = units.map(() => []);
    const past: Uint32Array[] = [];
    order.forEach(({ u, k }, m) => {
      const mine = new Uint32Array((order.length + 31) >> 5);
      past.push(mine);
      const list = ahead(u, k).flatMap((v) => ((rank.get(v) ?? m) < m ? [rank.get(v)!] : []));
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
    const vol = units.map(bulk);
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
        const size = sizeOf([...set, ...took.flatMap(({ u }) => units[u]!.own)]);
        for (const t of took) {
          const [w, back] = [t.k >> 1, t.k & 1];
          const box = boxOf(units[t.u]!, w);
          for (const j of set) {
            const its = see.box(j, w);
            if (clash(box, its, 1e-6 * size)) t.go = Math.max(t.go, back ? box.hi[2] - its.lo[2] : its.hi[2] - box.lo[2]);
          }
          t.go += gapOf(box, size);
        }
        even(took);
      }
      // 다른 쪽으로 떨어뜨린 것끼리 부딪히면 뒤의 것은 다음 단계에
      const add: typeof took = [];
      const lanes: Box[] = [];
      for (const t of took) {
        const b = swept(units[t.u]!, t.by, 0);
        if (add.some((o, i) => o.k !== t.k && [0, 1, 2].every((c) => Math.min(b.hi[c]!, lanes[i]!.hi[c]!) > Math.max(b.lo[c]!, lanes[i]!.lo[c]!)))) continue;
        add.push(t);
        lanes.push(b);
      }
      out.push({ home, base, add, hits: [] });
      home = [...set, ...add.flatMap(({ u }) => units[u]!.own)];
      base = [];
      for (const { u } of add) {
        here.add(u);
        for (const v of heirs[u]!) wait[v]!--;
      }
      todo = todo.filter((u) => !here.has(u));
    } while (todo.length);
    return out;
  }

  /**
   * 587차: 사람이 정한 단계들(단계마다 덩이의 번호)에 방향과 거리를 정한다. 한 단계 안에서는 앱의 차례대로 놓는다.
   * 떼는 셈에서 저보다 나중에 빠졌거나 남은 것은 그 방향을 막지 않는 것을 이미 알므로, 차례가 뒤바뀐 짝만 다시 묻는다: 일의 양은 (차례가 뒤바뀐 짝 × 살피는 방향)
   */
  function byHand(x: Unit, lists: readonly { us: readonly number[]; note?: string }[]): Laid[] {
    const { units, order, left, hung, near, ahead, ways, bars } = x.build!;
    const rank = new Map(order.map(({ u }, m) => [u, m]));
    const kOf = new Map(order.map(({ u, k }) => [u, k]));
    const stay = new Set(left);
    const caught = new Set(hung);
    const here = new Set<number>();
    let home: number[] = [];
    return lists.map(({ us, note }, i): Laid => {
      const list = [...us].sort((a, b) => (rank.get(b) ?? Infinity) - (rank.get(a) ?? Infinity) || a - b);
      // 묶음의 첫 단계에는 제자리에 놓는 것이 있어야 한다: 앱이 남긴 것, 없으면 가장 큰 것. 아무것에도 닿지 않는 것은 언제나 제자리에
      let base = list.filter((u) => (i ? !near(u).length : stay.has(u)));
      if (!i && !base.length) base = [list.reduce((m, u) => (bulk(units[u]!) > bulk(units[m]!) * (1 + 1e-6) ? u : m))];
      const set = [...home, ...base.flatMap((u) => units[u]!.own)];
      for (const u of base) here.add(u);
      const size = sizeOf([...set, ...list.flatMap((u) => units[u]!.own)]);
      const took: { u: number; id: number; k: number; go: number; by: V3 }[] = [];
      const hits: Laid['hits'] = [];
      const rest = list.filter((u) => !base.includes(u));
      // 서로 물린 것끼리 같은 단계면 함께 움직인다
      const knot = rest.filter((u) => caught.has(u));
      for (const go of [...(knot.length ? [knot] : []), ...rest.filter((u) => !caught.has(u)).map((u) => [u])]) {
        let best: { k: number; bad: number[] } | null = null;
        const all = [...(kOf.has(go[0]!) ? [kOf.get(go[0]!)!] : []), ...ways(go[0]!)];
        for (const k of new Set(all.length ? all : [0])) {
          const bad = new Set<number>();
          for (const u of go)
            for (const v of ahead(u, k)) {
              if (!here.has(v) || (kOf.get(u) === k && (rank.get(v) ?? Infinity) > rank.get(u)!)) continue;
              if (!bad.has(v) && bars(u, v, k)) bad.add(v);
            }
          // 트인 쪽이 없으면 앱이 뺀 쪽에서 닿는 것을 말한다: 덮개는 위로 빼므로 밑판이 아니라 볼트다. 뺀 적이 없는 것(밑판)은 가장 적게 닿는 쪽
          if (!best || !bad.size || (!kOf.has(go[0]!) && bad.size < best.bad.length)) best = { k, bad: [...bad] };
          if (!bad.size) break;
        }
        const { k, bad } = best!;
        const [w, back] = [k >> 1, k & 1];
        const lanes = took.map((t) => swept(units[t.u]!, t.by, w));
        let far = 0;
        for (const u of go) {
          const box = boxOf(units[u]!, w);
          for (const its of [...set.map((j) => see.box(j, w)), ...lanes]) if (clash(box, its, 1e-6 * size)) far = Math.max(far, back ? box.hi[2] - its.lo[2] : its.hi[2] - box.lo[2]);
        }
        const gap = go.reduce((m, u) => Math.max(m, gapOf(boxOf(units[u]!, w), size)), 0);
        for (const u of go) {
          took.push({ u, id: idOf(units[u]!), k, go: far + gap, by: wayOf(k).map((v) => v * (far + gap)) as V3 });
          here.add(u);
        }
        if (bad.length) hits.push({ u: go[0]!, by: bad.sort((a, b) => a - b) });
      }
      even(took);
      const out: Laid = { home, base, add: took, hits, ...(note ? { note } : {}) };
      home = [...set, ...took.flatMap(({ u }) => units[u]!.own)];
      return out;
    });
  }

  /** 고친 차례의 묶음이 이 조립의 어느 묶음인지: 제 그물이 가장 많이 든 것, 같으면 가장 작은 것. 하나를 둘이 쓰지 않는다 */
  function matched(edit: OrderEdit): Map<Unit, { step: Map<number, number>; steps: OrderEdit['steps'] }> {
    const tracks = new Map<number, { step: Map<number, number>; steps: OrderEdit['steps'] }>();
    for (const s of edit.steps) {
      let t = tracks.get(s.track);
      if (!t) tracks.set(s.track, (t = { step: new Map(), steps: [] }));
      const at = t.steps.push(s) - 1;
      for (const id of s.ids) if (!t.step.has(id)) t.step.set(id, at);
    }
    const out = new Map<{ step: Map<number, number>; steps: OrderEdit['steps'] }, { x: Unit; n: number }>();
    for (const x of [whole!, ...[...times.values()].map(([u]) => u!)]) {
      const own = x.own.flatMap((a) => atoms[a]!);
      let best: { t: { step: Map<number, number>; steps: OrderEdit['steps'] }; n: number } | null = null;
      for (const t of tracks.values()) {
        const n = own.reduce((k, id) => k + +t.step.has(id), 0);
        if (n && (!best || n > best.n || (n === best.n && t.step.size < best.t.step.size))) best = { t, n };
      }
      if (best && best.n > (out.get(best.t)?.n ?? 0)) out.set(best.t, { x, n: best.n });
    }
    return new Map([...out].map(([t, { x }]) => [x, t]));
  }
  /** 고친 차례대로 나눈 단계들. 고칠 때 없던 것은 같은 부품이 있는 단계에, 없으면 앱의 차례에서 앞에 오는 것이 다 놓인 바로 다음 단계로 넣는다 */
  function resolve(x: Unit, { step, steps }: { step: Map<number, number>; steps: OrderEdit['steps'] }): { lists: { us: number[]; note?: string }[]; fresh: Map<number, { us: number[] }> } | null {
    const { units } = x.build!;
    const lists = steps.map(({ note }): { us: number[]; note?: string } => ({ us: [], ...(note ? { note } : {}) }));
    const at = new Map<number, { us: number[] }>();
    const strange: number[] = [];
    units.forEach((u, i) => {
      const votes = new Map<number, number>();
      for (const a of u.own) for (const id of atoms[a]!) if (step.has(id)) votes.set(step.get(id)!, (votes.get(step.get(id)!) ?? 0) + 1);
      const [best] = [...votes].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
      if (best) {
        lists[best[0]]!.us.push(i);
        at.set(i, lists[best[0]]!);
      } else strange.push(i);
    });
    if (!at.size) return null;
    const out = lists.filter((l) => l.us.length);
    const no = new Map(auto(x).flatMap(({ base, add }, n) => [...base, ...add.map(({ u }) => u)].map((u) => [u, n] as const)));
    const fresh = new Map<number, { us: number[] }>();
    const mine = new Map<number, { us: number[] }>();
    for (const u of strange.sort((a, b) => no.get(a)! - no.get(b)! || a - b)) {
      const n = no.get(u)!;
      const like = [...at.keys()].filter((v) => idOf(units[v]!) === idOf(units[u]!)).sort((a, b) => Math.abs(no.get(a)! - n) - Math.abs(no.get(b)! - n) || a - b)[0];
      let to = like === undefined ? mine.get(n) : at.get(like);
      if (!to) {
        const after = [...at].reduce((m, [v, l]) => (no.get(v)! < n ? Math.max(m, out.indexOf(l)) : m), -1);
        if (after < 0) to = out[0]!;
        else out.splice(after + 1, 0, (to = { us: [] }));
        mine.set(n, to);
      }
      to.us.push(u);
      at.set(u, to);
      fresh.set(u, to);
    }
    return { lists: out, fresh };
  }

  /** 마지막으로 만든 것: 묶음마다 대표의 단계와 그 번호(1부터) */
  let last = new Map<Unit, { laid: Laid[]; nos: number[] }>();
  let total = 0;
  /** 같은 묶음의 다른 자리에서 대표의 덩이마다 짝 */
  const pairs = (x: Unit, y: Unit): number[] => {
    const l = new Map<number, number[]>();
    y.build!.units.forEach((u, i) => l.set(idOf(u), [...(l.get(idOf(u)) ?? []), i]));
    return x.build!.units.map((u) => l.get(idOf(u))!.shift()!);
  };

  const make = (edit?: OrderEdit | null): Order => {
    const out: Order = { atoms, steps: [], groups: [], added: [] };
    const use = edit ? matched(edit) : null;
    last = new Map();
    const groups = new Map<number, number>();
    const groupOf = (x: Unit): number => {
      const id = idOf(x);
      let g = groups.get(id);
      if (g === undefined) {
        const all = times.get(id)!;
        groups.set(id, (g = out.groups.push({ ...(x.name ? { name: x.name } : {}), many: all.length }) - 1));
        track(use ? all[0]! : x, g);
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
    /** 묶음 하나를 짓는 단계들 */
    function track(x: Unit, group: number): void {
      const { units, hung, near } = x.build!;
      const mine = use?.get(x);
      const got = mine && resolve(x, mine);
      const laid = got ? byHand(x, got.lists) : auto(x);
      const nos: number[] = [];
      last.set(x, { laid, nos });
      const every = group < 0 ? [] : times.get(idOf(x))!.filter((y) => y !== x).map((y) => ({ y, to: pairs(x, y) }));
      const tag = (u: number): Entry => ({ own: units[u]!.own, ...(made(units[u]!) ? { group: groupOf(units[u]!) } : {}) });
      laid.forEach(({ home, base, add, hits, note }, i) => {
        const stuck: number[][] = [];
        const puts = (list: readonly number[], by: (u: number) => V3): Put[] => list.map((u) => ({ list: entries(units[u]!, stuck), by: by(u) }));
        const byOf = new Map(add.map((t) => [t.u, t.by]));
        const step: Step = { group, home, base: puts(base, () => [0, 0, 0]), add: puts(add.map((t) => t.u), (u) => byOf.get(u)!), hung: stuck, alone: [], hits: hits.map(({ u, by }) => ({ who: tag(u), by: by.map(tag) })), ...(note ? { note } : {}), items: [] };
        const all = [...base, ...add.map((t) => t.u)];
        const held = (got ? all : base).filter((u) => hung.includes(u));
        if (held.length > 1 || (held.length && !got)) stuck.push(held.flatMap((u) => units[u]!.own));
        step.alone = base.filter((u) => !hung.includes(u) && !near(u).length).flatMap((u) => units[u]!.own);
        step.items = all.map((u) => ({ ...tag(u), all: [...units[u]!.own, ...every.flatMap(({ y, to }) => y.build!.units[to[u]!]!.own)] }));
        nos[i] = out.steps.push(step);
      });
      got?.fresh.forEach((l, u) => out.added.push({ own: units[u]!.own, step: nos[got.lists.indexOf(l)]! }));
    }
    // 온 조립에서 뗄 것이 없어도 그 안에 지을 묶음이 있으면(따로 선 기계 둘) 그것들을 짓고 함께 놓는다
    if (made(whole) || times.size) track(whole, -1);
    total = out.steps.length;
    // 묶음의 번호는 짓는 차례로: 하위 조립 속의 하위 조립을 먼저 짓는다
    const turn = [...new Set(out.steps.map((s) => s.group))].filter((g) => g >= 0);
    const next = new Map(turn.map((g, i) => [g, i]));
    const renamed = <T extends { group?: number }>(e: T): T => (e.group === undefined ? e : { ...e, group: next.get(e.group)! });
    const named = ({ list, by }: Put): Put => ({ list: list.map(renamed), by });
    out.added.sort((a, b) => a.step - b.step);
    return { ...out, steps: out.steps.map((s) => ({ ...s, group: next.get(s.group) ?? -1, base: s.base.map(named), add: s.add.map(named), hits: s.hits.map(({ who, by }) => ({ who: renamed(who), by: by.map(renamed) })), items: s.items.map(renamed) })), groups: turn.map((g) => out.groups[g]!) };
  };

  return {
    make,
    moves: () => {
      for (const l of moves) l.length = 0;
      const of = new Map([...times].flatMap(([, l]) => l.map((y) => [y, l.find((x) => last.has(x))] as const)));
      /** 안쪽부터: 안에서 벌어진 만큼 바깥의 자리가 넓어진다 */
      const walk = (y: Unit): void => {
        if (!y.build) return;
        y.build.units.forEach(walk);
        const x = y === whole ? whole : of.get(y);
        const had = x && last.get(x);
        if (!had) return;
        let { laid } = had;
        if (x !== y) {
          const to = pairs(x!, y);
          laid = byHand(y, laid.map(({ base, add }) => ({ us: [...base, ...add.map(({ u }) => u)].map((u) => to[u]!) })));
        }
        const order = laid.flatMap(({ add }) => add.map(({ u, k }) => ({ u, k }))).reverse();
        const by = y.build.lay(order, laid.flatMap(({ base }) => base));
        laid.forEach(({ add }, i) => {
          for (const { u } of add) if (by[u]!.some((v) => v)) for (const a of y.build!.units[u]!.own) moves[a]!.unshift(total + 1 - had.nos[i]!, ...by[u]!);
        });
      };
      walk(whole);
      return { phases: total, moves: moves.map((l) => [...l]), stuck: [] };
    },
  };
}

/** 검사 워커에 보내는 것(587차 — 차례 고치기). 처음에 형상을 보내고, 고칠 때는 고친 차례만 */
export interface OrderRequest {
  id: number;
  type: 'order';
  shape?: { pieces: Piece[]; tree: Bough; kinds: number[] };
  edit: OrderEdit | null;
}
export interface OrderResponse {
  id: number;
  type: 'ordered';
  sheet: OrderSheet;
}
/** 그물의 번호로 적은 것: 부품이거나 앞에서 지은 묶음 */
export interface SheetItem {
  ids: number[];
  group?: number;
}
/** 화면의 목록과 분해 보기가 쓰는 차례(그물의 번호로) */
export interface OrderSheet {
  steps: { group: number; items: (SheetItem & { all: number[] })[]; hits: { who: SheetItem; by: SheetItem[] }[]; hung: number[][]; alone: number[]; note?: string }[];
  groups: Group[];
  added: { ids: number[]; step: number }[];
  way: Unmade;
}
export function sheetOf(desk: OrderDesk, edit: OrderEdit | null): OrderSheet {
  const { atoms, steps, groups, added } = desk.make(edit);
  const ids = (own: readonly number[]): number[] => own.flatMap((a) => atoms[a]!);
  const item = ({ own, group }: Entry): SheetItem => ({ ids: ids(own), ...(group === undefined ? {} : { group }) });
  return {
    steps: steps.map(({ group, items, hits, hung, alone, note }) => ({ group, items: items.map((x) => ({ ...item(x), all: ids(x.all) })), hits: hits.map(({ who, by }) => ({ who: item(who), by: by.map(item) })), hung: hung.map(ids), alone: ids(alone), ...(note ? { note } : {}) })),
    groups,
    added: added.map(({ own, step }) => ({ ids: ids(own), step })),
    way: desk.moves(),
  };
}
