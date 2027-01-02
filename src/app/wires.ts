/**
 * 여러 가닥의 배선(628차 — 순수, DOM 없음. 워커 hose.worker.ts): 줄의 끝을 다른 줄의 한 점에 붙여 줄기와 가지를 만들고, 끝에서 끝으로 가는 가닥마다 지나는 길과 길이를, 갈라지는 데 사이의 토막마다 지나는 가닥과 묶음의 지름을 낸다.
 *
 * - 길이는 지나는 토막의 길이를 그대로 더한 것이다: 가지가 붙은 데까지만 센다(줄기의 끝까지도, 가까운 끝까지도 아니다). 갈라지는 데에서 되돌아 꺾이면 굽힘 반지름을 지키며 도는 만큼 더 든다(hosenear.ts)
 * - 짐작해 고르지 않는다: 이름이 표에 없거나 둘이거나, 이어지지 않았거나, 갈 수 있는 길이 둘이면(고리) 길이를 내지 않고 까닭을 말한다. 끝(커넥터)을 지나 다른 줄로 건너가지도 않는다. 거기로 지나가게 하려면 줄의 끝에 붙인다
 * - 묶음을 가늘게 말하지 않는다: 지름을 비운 가닥이 지나거나, 길을 모르는 가닥이 지날 수도 있는 토막은 「들어가는 지름」을 내지 않는다. 「이보다 작을 수는 없는 지름」은 아는 가닥만으로 낸다(더 들어오면 굵어질 뿐이다)
 * - 이름이 같은 가닥은 저마다 센다
 * 길이는 mm. 일의 양: 토막의 수 × 가닥의 수와, 굵기의 목록이 다른 토막마다 담기 한 번(wirepack.ts)
 */
import type { V3 } from '../math';
import { packRound } from './wirepack';

/** 줄의 끝 하나: 끝의 이름(같은 이름이 다른 자리에도 있으면 twice)이거나, 다른 줄의 첫 끝에서 s만큼 간 점 */
export type NetEnd = { tag: string; twice?: true } | { line: number; s: number };
/** 줄 하나. 셈하지 못했으면 null */
export interface NetLine {
  long: number;
  ends: readonly [NetEnd, NetEnd];
}
export interface WireAsk {
  from: string;
  to: string;
  /** 바깥 지름. 넣지 않았으면 null */
  od: number | null;
  /** 가닥의 가운데에서 잰 가장 작은 굽힘 반지름. 모르면 null */
  R?: number | null;
}
/** 갈라지는 데에서 꺾이는 것: 어느 매듭에서(가까운 둘을 잇달아 꺾으면 그 모두) 몇 라디안, 굽힘 반지름을 지키려면 토막의 합보다 더 드는 길이(반지름을 모르면 null) */
export interface Kink {
  knots: number[];
  turn: number;
  more: number | null;
  /** 629차: 두 줄을 따라 돌 수 있는 가장 큰 반지름(가운데에서). 굽힘 반지름을 지킬 수 있으면 비운다 */
  room?: number;
}
/** 갈라지는 데나 끝 */
export interface Knot {
  /** 여기에 있는 끝의 이름들 */
  tags: string[];
  /** 줄마다의 자리 */
  at: { line: number; s: number }[];
}
/** 갈라지는 데 사이의 토막 */
export interface Part {
  line: number;
  a: number;
  b: number;
  /** 두 끝의 매듭 */
  u: number;
  v: number;
  /** 지나는 가닥들 */
  wires: number[];
  /** 지나는 가닥 가운데 지름을 넣지 않은 것과, 길을 몰라 지날 수도 있는 것 */
  bare: number[];
  maybe: number[];
  /** 틀림없이 들어가는 지름(알 수 없으면 null)과 이보다 작을 수는 없는 지름. 놓은 자리는 wires의 차례 */
  hi: number | null;
  lo: number;
  at: [number, number][];
  /** 이 토막에서 가운데 줄이 가장 급하게 굽은 데(hosenear.ts가 채운다) */
  tight?: { r: number; at: V3 };
}
/** 길을 내지 못한 까닭: 끝의 이름이 비었음 · 없음 · 둘임, 두 끝이 같음, 이어지지 않음, 길이 둘임 */
export type Lost = 'blank' | 'none' | 'twice' | 'same' | 'apart' | 'two';
export interface WireDone {
  /** 지나는 길의 길이와, 토막들(거꾸로 지나면 back). 모르면 null */
  long: number | null;
  path: { part: number; back: boolean }[];
  /** 나가고 들어가는 줄의 끝(줄, 첫 끝 0 · 뒤 끝 1): 물리는 길이는 거기의 것 */
  ends: [{ line: number; end: 0 | 1 }, { line: number; end: 0 | 1 }] | null;
  why: Lost | null;
  /** 까닭의 끝 이름 */
  tag?: string;
  /** 더 드는 길이가 있거나 모르는 꺾임과, 돌 자리가 모자란 꺾임(hosenear.ts가 채운다) */
  kinks?: Kink[];
}
export interface NetDone {
  knots: Knot[];
  parts: Part[];
  wires: WireDone[];
}

/** 이 안에서 같은 자리다(mm): 붙은 자리를 적고 읽으며 생기는 끝자리의 차이 */
const SAME = 1e-6;

/** packed는 전에 담아 본 것(굵기의 목록마다): 줄의 꼴만 고칠 때 다시 담지 않는다 */
export function netOf(lines: readonly (NetLine | null)[], asks: readonly WireAsk[], packed = new Map<string, ReturnType<typeof packRound>>()): NetDone {
  // ── 매듭: 줄의 두 끝과, 다른 줄이 붙은 자리 ──
  const marks = lines.map((l): number[] => (l ? [0, l.long] : []));
  for (const l of lines) for (const e of l?.ends ?? []) if ('line' in e && lines[e.line]) marks[e.line]!.push(Math.min(lines[e.line]!.long, Math.max(0, e.s)));
  const cuts = marks.map((l) => l.sort((a, b) => a - b).filter((s, k, all) => !k || s - all[k - 1]! > SAME));
  // 줄의 끝이 바로 앞 자리에 합쳐졌으면 끝의 자리로 둔다
  cuts.forEach((l, i) => l.length && (l[l.length - 1] = lines[i]!.long));
  let many = 0;
  const first = cuts.map((l) => (many += l.length) - l.length);
  const up = Array.from({ length: many }, (_, i) => i);
  const root = (i: number): number => {
    while (up[i] !== i) i = up[i] = up[up[i]!]!;
    return i;
  };
  /** 줄 i의 자리 s에 있는 마디 */
  const spot = (i: number, s: number): number => {
    const l = cuts[i]!;
    let k = 0;
    while (k + 1 < l.length && Math.abs(l[k + 1]! - s) <= Math.abs(l[k]! - s)) k++;
    return first[i]! + k;
  };
  const endSpot = (i: number, k: 0 | 1): number => (k ? first[i]! + cuts[i]!.length - 1 : first[i]!);
  lines.forEach((l, i) => l?.ends.forEach((e, k) => {
    if ('line' in e && lines[e.line]) up[root(endSpot(i, k as 0 | 1))] = root(spot(e.line, e.s));
  }));
  const knots: Knot[] = [];
  const knotOf = new Map<number, number>();
  const knot = (x: number): number => {
    const r = root(x);
    if (!knotOf.has(r)) {
      knotOf.set(r, knots.length);
      knots.push({ tags: [], at: [] });
    }
    return knotOf.get(r)!;
  };
  cuts.forEach((l, i) => l.forEach((s, k) => knots[knot(first[i]! + k)]!.at.push({ line: i, s })));
  /** 끝의 이름 → 그 이름이 있는 줄의 끝들 */
  const terms = new Map<string, { knot: number; line: number; end: 0 | 1 }[]>();
  const twice = new Set<string>();
  lines.forEach((l, i) => l?.ends.forEach((e, k) => {
    if (!('tag' in e)) return;
    const at = knot(endSpot(i, k as 0 | 1));
    if (!knots[at]!.tags.includes(e.tag)) knots[at]!.tags.push(e.tag);
    terms.set(e.tag, [...(terms.get(e.tag) ?? []), { knot: at, line: i, end: k as 0 | 1 }]);
    if (e.twice) twice.add(e.tag);
  }));

  // ── 토막 ──
  const parts = cuts.flatMap((l, i) => l.slice(1).map((s, k): Part => ({ line: i, a: l[k]!, b: s, u: knot(first[i]! + k), v: knot(first[i]! + k + 1), wires: [], bare: [], maybe: [], hi: null, lo: 0, at: [] })));
  const next: { part: number; to: number; back: boolean }[][] = knots.map(() => []);
  parts.forEach((p, i) => {
    next[p.u]!.push({ part: i, to: p.v, back: false });
    next[p.v]!.push({ part: i, to: p.u, back: true });
  });
  // ── 이어진 무리와, 끊으면 갈라지는 토막(거기를 지나는 길은 하나뿐이다) ──
  const group = knots.map(() => -1);
  const seen = knots.map(() => -1);
  const low = knots.map(() => 0);
  const bridge = parts.map(() => false);
  let clock = 0;
  knots.forEach((_, start) => {
    if (seen[start]! >= 0) return;
    // 되부름 없이: 긴 줄이 꿰인 그물에서 쌓이지 않게
    const todo: { at: number; by: number; k: number }[] = [{ at: start, by: -1, k: 0 }];
    seen[start] = low[start] = clock++;
    group[start] = start;
    while (todo.length) {
      const x = todo[todo.length - 1]!;
      const e = next[x.at]![x.k++];
      if (e) {
        if (e.part === x.by) continue;
        if (seen[e.to]! >= 0) low[x.at] = Math.min(low[x.at]!, seen[e.to]!);
        else {
          seen[e.to] = low[e.to] = clock++;
          group[e.to] = start;
          todo.push({ at: e.to, by: e.part, k: 0 });
        }
        continue;
      }
      todo.pop();
      const was = todo[todo.length - 1];
      if (!was) continue;
      low[was.at] = Math.min(low[was.at]!, low[x.at]!);
      if (low[x.at]! > seen[was.at]!) bridge[x.by] = true;
    }
  });
  // ── 가닥마다의 길 ──
  const road = (a: number, b: number): WireDone['path'] => {
    const by = new Map<number, { part: number; from: number; back: boolean } | null>([[a, null]]);
    const todo = [a];
    for (let i = 0; i < todo.length && !by.has(b); i++) for (const e of next[todo[i]!]!) if (!by.has(e.to)) {
      by.set(e.to, { part: e.part, from: todo[i]!, back: e.back });
      todo.push(e.to);
    }
    const out: WireDone['path'] = [];
    for (let x = by.get(b); x; x = by.get(x.from)) out.push({ part: x.part, back: x.back });
    return out.reverse();
  };
  const known = new Map<string, WireDone>();
  const wires = asks.map((w, no): WireDone => {
    const key = JSON.stringify([w.from, w.to]);
    const had = known.get(key);
    const got = had ?? ((): WireDone => {
      const lost = (why: Lost, tag?: string): WireDone => ({ long: null, path: [], ends: null, why, ...(tag === undefined ? {} : { tag }) });
      for (const t of [w.from, w.to]) {
        if (!t) return lost('blank');
        if (!terms.has(t)) return lost('none', t);
        if (twice.has(t)) return lost('twice', t);
      }
      if (w.from === w.to) return lost('same', w.from);
      const pairs = terms.get(w.from)!.flatMap((a) => terms.get(w.to)!.flatMap((b) => (group[a.knot] === group[b.knot] ? [{ a, b }] : [])));
      if (!pairs.length) return lost('apart');
      const { a, b } = pairs[0]!;
      const path = road(a.knot, b.knot);
      // 두 끝이 한자리에 있으면 지나는 토막이 없다
      if (pairs.length > 1 || !path.length || path.some((p) => !bridge[p.part])) return lost(path.length || pairs.length > 1 ? 'two' : 'same', w.from);
      return { long: path.reduce((n, p) => n + parts[p.part]!.b - parts[p.part]!.a, 0), path, ends: [{ line: a.line, end: a.end }, { line: b.line, end: b.end }], why: null };
    })();
    known.set(key, got);
    for (const { part } of got.path) {
      parts[part]!.wires.push(no);
      if (w.od === null) parts[part]!.bare.push(no);
    }
    if (got.why) {
      // 어디를 지날지 모른다: 두 끝이 닿은 무리의 모든 토막을 지날 수 있다. 끝을 모르면 어디든
      const near = [w.from, w.to].map((t) => terms.get(t)?.map((x) => group[x.knot]!));
      const all = near.some((l) => !l);
      const on = new Set(near.flatMap((l) => l ?? []));
      for (const p of parts) if (all || on.has(group[p.u]!)) p.maybe.push(no);
    }
    // 두 끝이 같은 가닥이라도 굵기와 굽힘 반지름은 저마다다: 답을 나눠 쓰지 않는다
    return { ...got };
  });
  // ── 묶음의 지름 ──
  for (const p of parts) {
    const own = p.wires.flatMap((i) => (asks[i]!.od === null ? [] : [asks[i]!.od!]));
    if (!own.length) continue;
    // 굵기의 차례를 맞춰 한 번만 담는다
    const order = [...own.keys()].sort((a, b) => own[b]! - own[a]! || a - b);
    const key = order.map((i) => own[i]).join();
    if (!packed.has(key)) packed.set(key, packRound(order.map((i) => own[i]!)));
    const got = packed.get(key)!;
    p.lo = got.lo;
    if (p.bare.length || p.maybe.length) continue;
    p.hi = got.hi;
    order.forEach((i, k) => (p.at[i] = got.at[k]!));
  }
  return { knots, parts, wires };
}
