/**
 * 전개도의 굽힘 번호를 놓을 자리(590차 — 순수, DOM 없음. 전개도 조각). 588차에는 늘 굽힘선의 가운데라, 굽힘에 걸친 창이나 구멍 · 가까운 변 · 이웃한 굽힘선 위에 번호가 놓여 읽히지 않았다. 화면의 그림과 종이가 이 셈 하나를 쓴다.
 *
 * - 번호는 굽힘선 위에서 가운데에 가장 가까운 빈 데에. 가운데가 비었으면 전과 같은 자리다
 * - 선 위에 자리가 없으면 선의 바로 옆에, 거기도 없으면 지시선을 긋는다: 굽힘선을 끝에서 늘인 데나, 굽힘선에서 비스듬히 나간 데 가운데 짧고 다른 선을 덜 지나는 쪽
 * - 창으로 갈린 굽힘선은 토막마다 번호를 두되, 자리가 없는 토막은 같은 줄의 가까운 번호가 있으면 적지 않는다
 *
 * 일의 양: 굽힘선 토막 × (바깥 윤곽의 토막 + 구멍 + 다른 굽힘선 + 놓은 번호)를 한 번, 지시선이 드는 토막은 쉰 번. 구멍의 윤곽은 번호가 지나는 길에 상자가 걸친 것만 편다
 */
import { type Box, pairs, rimOf, within } from './flatdims';
import { extremes, type P2 } from './outline';
import { along, type FlatSheet } from './sheetflat';

/** 굽힘선 토막 하나: 그을 선들과, 번호의 네모(적지 않으면 null), 지시선(굽힘선 위에서 번호까지 — along이면 굽힘선을 늘인 것) */
export interface Tag {
  text: string;
  no: number;
  lines: [P2, P2][];
  box: Box | null;
  lead?: { line: [P2, P2]; along: boolean };
}
export interface TagStyle {
  /** 번호 글마다의 반 너비 · 반 높이(둘레의 빈 데까지) */
  size: (text: string) => P2;
  /** 번호의 양쪽에 남길 굽힘선의 가장 짧은 길이 */
  stub: number;
  /** 선 옆에 둘 때 선과의 사이 */
  aside: number;
  /** 지시선의 가장 짧은 길이 */
  lead: number;
  /** 같은 줄에서 이만큼 안에 번호가 있으면 자리가 없는 토막에는 적지 않는다 */
  near: number;
  /** 왼쪽과 아래에는 치수가 있어 그림 밖으로 나가지 않는다 */
  dims: boolean;
}

/**
 * o에서 d를 따라 가는 네모(반 너비 u · 반 높이 v)가 선분 pq에 닿는 구간. 닿지 않으면 null.
 * 네모와 선분은 가로 · 세로 · 선분에 수직인 세 축에서 모두 겹칠 때만 닿는다: 축마다 겹치는 구간의 공통된 데다(603차 — 전에는 네모만큼 부풀린 선분의 여덟 점을 둘씩 모두 견줬다)
 */
function hits(o: P2, d: P2, u: number, v: number, p: P2, q: P2): P2 | null {
  let [lo, hi] = [-Infinity, Infinity];
  for (let k = 0; k < 3; k++) {
    const nx = k === 0 ? 1 : k === 1 ? 0 : p[1] - q[1];
    const ny = k === 0 ? 0 : k === 1 ? 1 : q[0] - p[0];
    const size = Math.abs(nx) + Math.abs(ny);
    if (!size) continue;
    const [a, b] = [nx * (p[0] - o[0]) + ny * (p[1] - o[1]), nx * (q[0] - o[0]) + ny * (q[1] - o[1])];
    const r = u * Math.abs(nx) + v * Math.abs(ny);
    const [from, to] = [Math.min(a, b) - r, Math.max(a, b) + r];
    const go = nx * d[0] + ny * d[1];
    if (Math.abs(go) < 1e-12 * size) {
      if (from >= 0 || to <= 0) return null;
      continue;
    }
    const [x, y] = go > 0 ? [from / go, to / go] : [to / go, from / go];
    if (x > lo) lo = x;
    if (y < hi) hi = y;
    if (!(hi > lo)) return null;
  }
  return [lo, hi];
}
/** o에서 d를 따라 가는 점이 네모(가운데 c, 반 너비 u · 반 높이 v) 안에 드는 구간 */
function passes(o: P2, d: P2, c: P2, u: number, v: number): P2 | null {
  // 구멍마다 부르는 셈이라 배열을 만들지 않는다
  let lo = -Infinity;
  let hi = Infinity;
  for (let k = 0; k < 2; k++) {
    const m = c[k]! - o[k]!;
    const r = k ? v : u;
    const go = d[k]!;
    if (Math.abs(go) < 1e-12) {
      if (Math.abs(m) >= r) return null;
      continue;
    }
    const x = (m - r) / go;
    const y = (m + r) / go;
    lo = Math.max(lo, Math.min(x, y));
    hi = Math.min(hi, Math.max(x, y));
    if (hi <= lo) return null;
  }
  return hi > lo ? [lo, hi] : null;
}
/** 막힌 구간들을 빼고 [lo, hi] 안에서 want에 가장 가까운 자리 */
function nearest(blocks: readonly P2[], lo: number, hi: number, want: number): number | null {
  if (!(hi >= lo)) return null;
  const at = Math.min(hi, Math.max(lo, want));
  // 겹친 구간을 이으면, 답은 want이거나 이은 구간의 끝이다
  const tries = [at];
  let end = -Infinity;
  let hit = false;
  const slack = 1e-9 * (1 + Math.abs(at));
  for (const [a, b] of [...blocks].sort((x, y) => x[0] - y[0])) {
    if (a > end) tries.push(end, a);
    end = Math.max(end, b);
    if (at > a + slack && at < b - slack) hit = true;
  }
  tries.push(end);
  if (hit) tries.shift();
  return tries.reduce<number | null>((m, s) => (s >= lo && s <= hi && (m === null || Math.abs(s - want) < Math.abs(m - want) - slack) ? s : m), null);
}
const on = (o: P2, d: P2, s: number): P2 => [o[0] + d[0] * s, o[1] + d[1] * s];
/** 네모의 가운데에서 d 쪽 테두리까지 */
const rimAt = (d: P2, u: number, v: number): number => Math.min(u / Math.max(Math.abs(d[0]), 1e-9), v / Math.max(Math.abs(d[1]), 1e-9));

/** 고리 하나의 상자와, 볼 때 한 번만 편 선분들 */
interface Loop {
  c: P2;
  u: number;
  v: number;
  walls: () => [P2, P2][];
}
/** 축척마다 다시 펴지 않게 */
const opened = new WeakMap<FlatSheet, Loop[]>();
const loopsOf = (flat: FlatSheet): Loop[] =>
  flat.loops.map(({ segs }) => {
    const [x0, y0, x1, y1] = rimOf(segs.flatMap(extremes)).box as [number, number, number, number];
    let walls: [P2, P2][] | null = null;
    return { c: [(x0 + x1) / 2, (y0 + y1) / 2], u: (x1 - x0) / 2, v: (y1 - y0) / 2, walls: () => (walls ??= pairs(segs.flatMap((x, i) => along(x, Math.PI / 48).slice(i ? 1 : 0)))) };
  });

/** 축척 k(종이나 화면의 길이 ÷ 도면의 길이)에서 굽힘선 토막마다의 번호 자리. 그림의 왼쪽 아래가 원점이다. 셈은 도면의 길이로 하고 끝에 k를 곱한다 */
export function placeTags(flat: FlatSheet, k: number, textOf: (bend: number) => string, look: TagStyle): Tag[] {
  const [stub, aside, lead, near] = [look.stub, look.aside, look.lead, look.near].map((v) => v / k) as [number, number, number, number];
  let loops = opened.get(flat);
  if (!loops) opened.set(flat, (loops = loopsOf(flat)));
  const [edge, ...holes] = loops as [Loop, ...Loop[]];
  const runs = flat.bends.map((x, i) => {
    const { a: p, b: q } = x;
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const text = textOf(x.no);
    return { i, no: x.no, p, q, l, text, size: look.size(text).map((v) => v / k) as P2, d: [(q[0] - p[0]) / l, (q[1] - p[1]) / l] as P2, c: [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2] as P2 };
  });
  type Run = (typeof runs)[number];
  const tags = runs.map((x): Tag => ({ text: x.text, no: x.no, lines: [[x.p, x.q]], box: null }));
  const taken: { x: Run; box: Box }[] = [];
  const leads: [P2, P2][] = [];
  const put = (x: Run, c: P2): void => {
    const box: Box = { c, d: [1, 0], u: x.size[0], v: x.size[1] };
    tags[x.i]!.box = box;
    taken.push({ x, box });
  };
  const others = (x: Run): [P2, P2][] => runs.flatMap((y): [P2, P2][] => (y === x ? [] : [[y.p, y.q]]));
  /** o에서 d를 따라 가는 번호가 윤곽 · lines · 지시선 · 놓은 번호에 막히는 구간들. 구멍은 그 상자가 길에 걸친 것만 펴 본다. solid면 구멍을 그 상자로 */
  const blocks = (o: P2, d: P2, [u, v]: P2, lines: readonly (readonly [P2, P2])[], solid = false): P2[] => {
    const on = (l: readonly (readonly [P2, P2])[]): P2[] => l.map(([a, b]) => hits(o, d, u, v, a, b)).filter((x) => x !== null);
    const box = (t: { c: P2; u: number; v: number }): P2 | null => passes(o, d, t.c, u + t.u, v + t.v);
    return [...on(edge.walls()), ...on(lines), ...on(leads), ...taken.map((t) => box(t.box)).filter((x) => x !== null), ...holes.flatMap((h) => {
      const x = box(h);
      return x ? (solid ? [x] : on(h.walls())) : [];
    })];
  };
  /** 치수가 있는 왼쪽이나 아래로 나갔는지 */
  const out = (c: P2, [u, v]: P2): boolean => look.dims && (c[0] - u < 0 || c[1] - v < 0);

  // 선 위
  for (const x of runs) {
    const [u, v] = x.size;
    const gap = rimAt(x.d, u, v);
    const most = x.l / 2 - gap - stub;
    if (most < 0) continue;
    const s = nearest(blocks(x.c, x.d, x.size, others(x)), -most, most, 0);
    if (s === null) continue;
    put(x, on(x.c, x.d, s));
    tags[x.i]!.lines = [[on(x.c, x.d, s - gap), x.p], [on(x.c, x.d, s + gap), x.q]];
  }
  /** 같은 번호를 이 토막과 한 줄에 놓인 가까운 토막에 적었는지 */
  const told = ({ text, c, d, l }: Run): boolean =>
    taken.some(({ x: y, box }) => y.text === text && Math.abs(d[0] * (y.c[1] - c[1]) - d[1] * (y.c[0] - c[0])) < 1e-3 * (1 + l) && Math.abs((box.c[0] - c[0]) * d[0] + (box.c[1] - c[1]) * d[1]) - l / 2 <= near);
  // 선 옆, 그래도 없으면 지시선. 긴 토막부터: 짧은 토막은 그 번호로 읽는다
  for (const x of runs.filter((r) => !tags[r.i]!.box).sort((a, b) => b.l - a.l || a.i - b.i)) {
    if (told(x)) continue;
    const [u, v] = x.size;
    const n: P2 = [-x.d[1], x.d[0]];
    const off = u * Math.abs(n[0]) + v * Math.abs(n[1]) + aside;
    const beside = [1, -1].flatMap((side) => {
      const o = on(x.c, n, side * off);
      // 이웃한 굽힘선이 더 가까우면 그 선의 번호로 읽힌다
      const s = nearest([...blocks(o, x.d, x.size, []), ...others(x).map(([a, b]) => hits(o, x.d, 1.3 * off, 1.3 * off, a, b)).filter((b) => b !== null)], -x.l / 2, x.l / 2, 0);
      const c = s === null ? null : on(o, x.d, s);
      return c && !out(c, x.size) ? [{ c, s: Math.abs(s!) }] : [];
    });
    if (beside.length) {
      put(x, beside.reduce((m, q) => (q.s < m.s - 1e-9 ? q : m)).c);
      continue;
    }
    const lines = others(x);
    /** 굽힘선을 늘인 데와, 굽힘선의 수직에서 45° 안으로 나간 데 */
    const ways = [
      { from: x.q, d: x.d, along: true },
      { from: x.p, d: [-x.d[0], -x.d[1]] as P2, along: true },
      ...[0, 0.25, -0.25, 0.4, -0.4].flatMap((t) => [0, 1, -1, 2, -2].flatMap((a) => [1, -1].map((side) => {
        const [c, s] = [side * Math.cos((a * Math.PI) / 8), side * Math.sin((a * Math.PI) / 8)];
        return { from: on(x.c, x.d, t * x.l), d: [n[0] * c - n[1] * s, n[0] * s + n[1] * c] as P2, along: false };
      }))),
    ];
    let best: { cost: number; c: P2; line: [P2, P2]; along: boolean } | null = null;
    // 다른 번호를 지나지 않는 길이 하나도 없을 때만 지나는 길도
    for (const strict of [true, false]) {
      for (const { from, d, along: own } of ways) {
        // 이 길의 가장 싼 값이 이미 찾은 것보다 싸지 않으면 구멍을 모두 보지 않는다
        if (best && lead + (own ? 0 : lead) >= best.cost - 1e-9) continue;
        const rim = rimAt(d, u, v);
        const s = nearest(blocks(from, d, x.size, [...lines, [x.p, x.q]], true), rim + lead, Infinity, 0);
        if (s === null) continue;
        const c = on(from, d, s);
        const line: [P2, P2] = [from, on(from, d, s - rim)];
        if (out(c, x.size) || (strict && (taken.some((t) => within(line, t.box)) || leads.some((q) => crosses(line, q))))) continue;
        const over = edge.walls().filter((q) => crosses(line, q)).length + holes.filter((h) => {
          const x = passes(from, d, h.c, h.u, h.v);
          return x && x[1] > 0 && x[0] < s - rim;
        }).length;
        const cost = s - rim + (own ? 0 : lead) + 5 * lead * lines.filter((q) => crosses(line, q)).length + lead * over;
        if (!best || cost < best.cost - 1e-9) best = { cost, c, line, along: own };
      }
      if (best) break;
    }
    put(x, best?.c ?? x.c);
    if (!best) continue;
    tags[x.i]!.lead = { line: best.line, along: best.along };
    leads.push(best.line);
  }
  const big = (p: P2): P2 => [p[0] * k, p[1] * k];
  const both = (l: readonly [P2, P2]): [P2, P2] => [big(l[0]), big(l[1])];
  return tags.map(({ box, lead: go, lines, ...t }) => ({ ...t, lines: lines.map(both), box: box && { ...box, c: big(box.c), u: box.u * k, v: box.v * k }, ...(go ? { lead: { ...go, line: both(go.line) } } : {}) }));
}
/** 두 선분이 서로의 안에서 가로지르는지 */
function crosses([a, b]: readonly [P2, P2], [c, d]: readonly [P2, P2]): boolean {
  const side = (p: P2, q: P2, r: P2): number => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
}
