/**
 * 깎기 표의 셈(604차 — 순수, DOM 없음. 워커 mill.worker.ts): 바디 하나를 곧은 날로 깎을 때 몇 방향에서 물려야 하는지와, 안쪽 모서리 · 홈 · 벽 · 구멍의 치수를 잰다. 만들 수 있는지는 말하지 않는다.
 *
 * - 방향: 가장 넓은 평면에서 정한 여섯 방향과 구멍의 축들. 겉을 칸으로 나눠, 칸마다 그 방향으로 나아가는 길이 트여 있는지를 본다(나란한 벽도 닿는다 — 날의 옆으로 깎는다). 날의 굵기는 0으로 본다: 굵기의 몫은
 *   안쪽 모서리와 홈의 폭이 말한다. 이것으로 닿지 않는 면이 있으면 그 곁의 기운 평면에 수직인 방향도 더해 본다(기운 면에 판 포켓)
 * - 날카로운 안쪽 모서리도 덮을 것이다: 한 면을 바닥으로 놓고 다른 면이 벽이 되는 방향에서만 만들 수 있다. 어느 방향에서도 그렇지 않은 세로 모서리는 돌리는 날로 만들 수 없다고 따로 말한다
 * - 가장 적은 방향: 칸과 모서리마다 닿는 방향의 모임을 모두 덮는 가장 작은 것을 찾는다(꼭 드는 방향을 먼저 넣고 남은 것은 다 해 본다). 수가 같으면 날이 덜 들어가는 쪽
 * - 돌려 깎는 부품: 한 축의 둘레로 도는 바깥 면이 옆면의 반을 넘고 가장 먼 데도 그 면이면 축이다. 도는 면은 빼고 남은 면(키 홈 · 옆구멍 · 평평하게 따낸 데)만 방향을 센다
 * - 벽과 홈은 마주 보는 두 나란한 벽 사이(살이면 벽, 비었으면 홈)이고, 높이와 깊이는 바닥에서 두 벽 가운데 낮은 쪽의 위까지다
 * - 홈과 막힌 구멍의 바닥 밑에 남은 살(605차 — millrest.ts)을 함께 적는다. 마주 보는 벽이 없는 바닥(열린 턱 · 세모 포켓)은 제 너비보다 얇을 때만 따로 한 줄이다
 * 하는 일의 양: 칸의 수 × 방향의 수만큼 빛 한 번. 길이는 mm, 자리는 바디의 가운데(b.o)에서 잰다
 */
import { addScaled, cross, dot, len, normalize, scale, sub, type V3 } from '../math';
import { offQuadric } from '../quadric';
import { blocked, shaded } from './draft';
import { findHoles, type Hole } from './holes';
import { aslant, restOf, THINNER } from './millrest';
import { type Body, bodyOf, type Facet, halves, isFlat, type L3, lies, longest, middle, mix, NUDGE, onFace, type Paint, painted, poly, shoot, WHOLE } from './wallbody';
import { normalAt as edgeNormal, type Solid, solidOf, type WeldShape } from './weld';

/** corner 안쪽 모서리의 둥글림, sharp 날카로운 안쪽 모서리, slot 홈, wall 벽, floor 바닥 모서리의 둥글림, hole 구멍, base 마주 보는 벽이 없는 얇은 바닥(605차) */
export type MillWhat = 'corner' | 'sharp' | 'slot' | 'wall' | 'floor' | 'hole' | 'base';
export interface MillItem {
  what: MillWhat;
  /** 깎는 방향의 번호(MillResult.dirs) — 구멍은 여는 쪽이 고른 방향이 아니면 −1 */
  dir: number;
  /** 모서리의 반지름 · 홈의 폭 · 벽과 얇은 바닥의 두께 · 구멍의 지름 */
  size: number;
  /** 모서리 · 홈 · 구멍의 깊이, 벽의 높이, 얇은 바닥은 꼭대기에서 */
  deep: number;
  faces: number[];
  /** 그 자리의 점(구멍은 어귀의 가운데) */
  at: V3;
  /** 구멍: 관통 · 평평한 바닥 · 시작하는 면이 축에 수직에서 기운 각(도, 굽은 면이면 NaN) */
  through?: boolean;
  flat?: boolean;
  slant?: number;
  /** 구멍은 옆과 바닥, 홈은 바닥 밑의 가장 얇은 살 */
  near?: number;
  /** 바닥의 살(홈의 near, 얇은 바닥의 size)을 귀에서 비스듬히 쟀다(606차) */
  skew?: true;
}
export interface MillDir {
  d: V3;
  /** 이 방향에서 닿는 면들과, 고른 방향 가운데 이것에서만 닿는 면들. edges는 면은 다른 방향에서도 닿는데 이 방향에서만 만들 수 있는 날카로운 모서리의 수 */
  faces: number[];
  only: number[];
  edges: number;
  /** 이 방향에서 깎는 것으로 친 데의 가장 깊은 자리(부품의 맨 위에서) */
  deep: number;
}
export interface MillResult {
  /** 돌려 깎는 축: 방향 · 지름 · 길이와 도는 면의 수 */
  turn: { a: V3; d: number; long: number; faces: number } | null;
  dirs: MillDir[];
  /** 가장 적은 수임을 끝까지 확인했다 */
  least: boolean;
  /** 어느 방향에서도 닿지 않는 면과 그 넓이. 넣은 깊이의 한계 때문이면 deep */
  hidden: { f: number; area: number; deep?: true }[];
  /** 고른 여섯 방향에 나란하지도 수직이지도 않은 평면의 수 */
  slopes: number;
  /** 기울여 물리거나 각진 날이 드는 날카로운 모서리의 수 */
  tilted: number;
  items: MillItem[];
  /** 칸마다 깎는 방향의 번호 + 1(닿지 않는 데 HIDDEN, 도는 면 0). 방향이 199개를 넘으면 그 뒤는 한 번호다 */
  paint: Paint;
}
/** 재지 않은 까닭: 삼각형 면뿐임, 굽힌 판금, 굽힌 관이나 봉 */
export type MillWhy = 'mesh' | 'sheet' | 'tube';
export type MillAnswer = MillResult | { why: MillWhy };
export const HIDDEN = 200;
const DEG = Math.PI / 180;
/** 방향이 같다고 볼 각 */
const SAME = 1 - 1e-7;
/** 벽이 나란하다고 볼 기울기: 0.01° */
const LEVEL = 1.8e-4;
/** 이보다 작은 몫은 경계를 나눈 것이다 */
const CRUMB = 1e-3;
/** 가장 적은 방향을 찾으며 해 볼 걸음 */
const TRIES = 200000;

interface Cell extends Facet {
  /** 닿는 방향의 모임 */
  mask: bigint;
  /** 더 나눠 보지 않아 닿는지 모르는 방향의 모임(607차) */
  maybe: bigint;
  area: number;
}
const bit = (k: number): bigint => 1n << BigInt(k);
const areaOf = (p: readonly [V3, V3, V3]): number => len(cross(sub(p[1], p[0]), sub(p[2], p[0]))) / 2;

/** 겉을 칸으로 나누고 칸마다 닿는 방향들을. again을 주면 그 칸들만, 모르던 방향 가운데 ask에 든 것을 나눠 본다(coarse면 크기의 1/8까지만) */
function reachOf(b: Body, dirs: readonly V3[], skip: Uint8Array, limit: number | null, step: (done: number) => void, again: readonly Cell[] = [], ask = 0n, coarse = false): Cell[] {
  const nt = b.A.length;
  const wideStep = b.size / 64;
  const fine = wideStep / 8;
  const out: Cell[] = [];
  const all = dirs.map((_, k) => k);
  const top = dirs.map((d) => reachUp(b, d));
  const deepAt = (p: V3, k: number): boolean => limit !== null && top[k]! - dot(p, dirs[k]!) > limit + 1e-3;
  const near = [0, 1, 2].map((i) => [0, 1, 2].map((k) => (k === i ? 1 - 2 * NUDGE : NUDGE)) as L3);
  /** some 가운데 아직 정하지 못한 방향, open은 위에 아무것도 없는 방향, mask는 정한 답 */
  const settle = (x: Facet, some: readonly number[], open: bigint): void => {
    const c = poly(b, x);
    const wide = longest(c)[1];
    const f = b.F[x.t]!;
    const spots = [middle(x), ...near.map((l) => mix(x.c, l))].map((l) => onFace(b, x.t, l));
    let over = open;
    const seen = some.flatMap((k) => {
      const d = dirs[k]!;
      const can = spots.map(({ p, n }) => dot(n, d) >= -LEVEL && !deepAt(p, k));
      if (can.every((v) => !v)) return [];
      const free = !!(over & bit(k)) || !shaded(b, x, c, wide, d);
      if (free) over |= bit(k);
      return [{ k, d, can, free, all: can.every(Boolean) }];
    });
    const clear = (i: number, d: V3): boolean => !blocked(b, spots[i]!.p, spots[i]!.n, d, f);
    let mask = 0n;
    // 온 칸이 한 방향에서 트여 있으면 더 나누지 않는다: 다른 방향은 네 자리가 모두 트인 때만 닿는 것으로 치고, 나머지는 모르는 것으로 남긴다(그것이 방향의 수를 바꿀 때만 again으로 다시 본다)
    if (coarse ? wide <= 8 * wideStep || seen.every((s) => s.free && s.all) : !again.length && seen.some((s) => s.free && s.all)) {
      let maybe = 0n;
      for (const s of seen) {
        const got = s.free && s.all ? 4 : wide <= 8 * wideStep ? s.can.filter((v, i) => v && (s.free || clear(i, s.d))).length : -1;
        if (got === 4) mask |= bit(s.k);
        else if (got) maybe |= bit(s.k);
      }
      out.push({ ...x, mask, maybe, area: areaOf(c) });
      return;
    }
    if (coarse) {
      for (const h of halves(b, x)) settle(h, seen.map((s) => s.k), over);
      return;
    }
    // 굽은 면은 자리마다 보는 쪽이 달라, 먼저 잘게
    if (b.bent[f] && wide > wideStep) {
      for (const h of halves(b, x)) settle(h, seen.map((s) => s.k), over);
      return;
    }
    /** 막힌 데가 있을지 모르는 방향 */
    const doubt: number[] = [];
    let split = false;
    for (const { k, d, can, free } of seen) {
      const got = can.map((v, i) => v && (free || clear(i, d)));
      // 위에 무엇이 있고 네 자리가 모두 막혔으면 막힌 칸이다
      if (got.every((v) => !v) && wide <= 8 * wideStep) continue;
      doubt.push(k);
      if (got[0]) mask |= bit(k);
      if ((!free && wide > wideStep) || (wide > fine && got.some((v) => v !== got[0]))) split = true;
    }
    if (split) {
      for (const h of halves(b, x)) settle(h, doubt, over);
      return;
    }
    out.push({ ...x, mask, maybe: 0n, area: areaOf(c) });
  };
  for (const { t, c, mask, maybe } of again) {
    const from = out.length;
    settle({ t, c, kind: 0 }, all.filter((k) => maybe & ask & bit(k)), 0n);
    for (let i = from; i < out.length; i++) [out[i]!.mask, out[i]!.maybe] = [out[i]!.mask | mask, out[i]!.maybe | (maybe & ~ask)];
  }
  if (again.length) return out;
  for (let t = 0; t < nt; t++) {
    if (!(t % 64)) step(t / nt);
    if (isFlat(b, t) || skip[b.F[t]!]) continue;
    // 평평한 면은 등진 방향을 처음부터 뺀다
    const q = b.q[b.F[t]!];
    settle({ t, c: WHOLE(), kind: 0 }, q?.kind === 'plane' ? all.filter((k) => dot(q.a, dirs[k]!) >= -LEVEL) : all, 0n);
  }
  return out;
}
/** 방향 d로 바디의 가장 높은 데 */
function reachUp(b: Body, d: V3): number {
  let m = -Infinity;
  for (let i = 0; i < b.X.length; i += 3) m = Math.max(m, b.X[i]! * d[0] + b.X[i + 1]! * d[1] + b.X[i + 2]! * d[2]);
  return m;
}

/** 모임들을 모두 건드리는 가장 적은 방향. 수가 같으면 cost의 합이 작은 것 */
export function fewest(sets: readonly bigint[], cost: readonly number[]): { pick: number[]; least: boolean } {
  const all = cost.map((_, k) => k);
  let list = [...new Set(sets)].filter((s) => s);
  // 다른 모임을 품은 모임은 그것이 덮이면 저절로 덮인다
  list = list.filter((s) => !list.some((q) => q !== s && (q & s) === q));
  let best: number[] | null = null;
  let price = Infinity;
  let tries = 0;
  const walk = (left: readonly bigint[], pick: number[], most: number): void => {
    if (tries++ > TRIES) return;
    if (!left.length) {
      const c = pick.reduce((n, k) => n + cost[k]!, 0);
      if (!best || pick.length < best.length || (pick.length === best.length && c < price - 1e-9)) [best, price] = [[...pick], c];
      return;
    }
    if (pick.length >= most) return;
    const s = left.reduce((m, q) => (count(q) < count(m) ? q : m));
    for (const k of all) if (s & bit(k)) walk(left.filter((q) => !(q & bit(k))), [...pick, k], most);
  };
  for (let most = 0; most <= cost.length && !best && tries <= TRIES; most++) walk(list, [], most);
  if (best) return { pick: best, least: tries <= TRIES };
  // 다 해 보지 못했다: 많이 덮는 것부터
  const pick: number[] = [];
  for (let left = list; left.length; ) {
    const k = all.reduce((m, q) => (left.filter((s) => s & bit(q)).length > left.filter((s) => s & bit(m)).length ? q : m));
    pick.push(k);
    left = left.filter((s) => !(s & bit(k)));
  }
  return { pick, least: false };
}
function count(s: bigint): number {
  let n = 0;
  for (let v = s; v; v &= v - 1n) n++;
  return n;
}

/** 평면도 축도 없는 부품(공)의 위 */
const UP: V3 = [0, 0, 1];
/** 여섯 방향: 가장 넓은 평면의 방향, 거기에 수직인 것 가운데 가장 넓은 평면의 방향, 그 둘에 수직인 것. 평면이 없으면 가장 넓은 원기둥의 축에서 */
function frameOf(b: Body, area: Float64Array): [V3, V3, V3] {
  const ways: { a: V3; area: number }[] = [];
  const put = (a: V3, v: number): void => {
    const had = ways.find((w) => Math.abs(dot(w.a, a)) > SAME);
    if (had) had.area += v;
    else ways.push({ a, area: v });
  };
  b.q.forEach((q, f) => q?.kind === 'plane' && len(q.a) > 0.5 && put(q.a, area[f]!));
  const planes = ways.length;
  b.q.forEach((q, f) => (q?.kind === 'cylinder' || q?.kind === 'cone' || q?.kind === 'torus') && put(q.a, area[f]! * (planes ? 1e-6 : 1)));
  // 넓이가 같으면(정육면체) 좌표축에 가까운 쪽이 먼저: 파일의 면 차례에 기대지 않는다
  const by = (w: { a: V3; area: number }): number => w.area * (1 + 1e-6 * (3 * Math.abs(w.a[2]) + 2 * Math.abs(w.a[0]) + Math.abs(w.a[1])));
  const most = (l: typeof ways): V3 | undefined => l.reduce<(typeof ways)[number] | null>((m, w) => (!m || by(w) > by(m) ? w : m), null)?.a;
  const z = most(ways) ?? UP;
  const x = most(ways.filter((w) => Math.abs(dot(w.a, z)) < 1e-6)) ?? normalize(cross(Math.abs(z[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], z));
  // 큰 성분이 +인 쪽을 앞으로: 파일이 어느 쪽 면을 먼저 적었는지에 기대지 않는다
  const front = (a: V3): V3 => (a[a.reduce((m, v, i) => (Math.abs(v) > Math.abs(a[m]!) + 1e-9 ? i : m), 0)]! < 0 ? scale(a, -1) : a);
  return [front(z), front(x), front(normalize(cross(z, x)))];
}

/** 넣은 한계(mm). 날이 들어갈 수 있는 깊이뿐: 나머지 한계는 화면이 견준다 */
export interface MillAsk {
  reach: number | null;
}

/** 형상 하나를 잰다. 길이와 자리는 받은 형상의 좌표(장면 단위)로 돌려준다. 삼각형 면뿐이거나 넓이가 없으면 null */
export function readMill(s: WeldShape, mm: number, ask: MillAsk, onStep?: (done: number) => void): MillResult | null {
  const { holes, bent = [], unread } = findHoles(s);
  const b = unread ? null : bodyOf(s, mm);
  if (!b) return null;
  const r = millOf(b, solidOf(s), mm, [...holes, ...bent], { reach: ask.reach === null ? null : ask.reach * mm }, onStep);
  const by = (v: number): number => v / mm;
  return {
    ...r, turn: r.turn && { ...r.turn, d: by(r.turn.d), long: by(r.turn.long) }, dirs: r.dirs.map((d) => ({ ...d, deep: by(d.deep) })), hidden: r.hidden.map((h) => ({ ...h, area: h.area / mm / mm })),
    items: r.items.map((i) => ({ ...i, size: by(i.size), deep: i.what === 'hole' || ask.reach === null ? by(i.deep) : Math.min(by(i.deep), ask.reach), at: i.at.map((v, c) => (v + b.o[c]!) / mm) as V3, ...(i.near === undefined ? {} : { near: by(i.near) }) })),
  };
}

export function millOf(b: Body, x: Solid, mm: number, holes: readonly Hole[], { reach }: MillAsk, onStep: (done: number) => void = () => {}): MillResult {
  const nf = b.q.length;
  const k0 = mm;
  /** 형상의 점을 바디의 자리로 */
  const put = (p: readonly number[]): V3 => [p[0]! * k0 - b.o[0], p[1]! * k0 - b.o[1], p[2]! * k0 - b.o[2]];
  const area = new Float64Array(nf);
  for (let t = 0; t < b.A.length; t++) area[b.F[t]!] = area[b.F[t]!]! + b.A[t]!;
  // 빛이 다른 면을 스치는 것과 막히는 것은 삼각형이 곡면에서 벌어진 만큼 안에서는 가릴 수 없다: 모서리를 따라 그 폭의 몇 배인 띠까지는 경계의 몫으로 본다
  const graze = 4 * b.sag.reduce((m, v, f) => (b.q[f] ? Math.max(m, v) : m), 0) + 2e-3;
  const crumb = new Float64Array(nf);
  {
    const lo = new Float64Array(nf * 3).fill(Infinity);
    const hi = new Float64Array(nf * 3).fill(-Infinity);
    for (let i = 0; i < b.I.length; i++) for (let c = 0; c < 3; c++) {
      const [v, k] = [b.X[b.I[i]! * 3 + c]!, b.F[(i / 3) | 0]! * 3 + c];
      if (v < lo[k]!) lo[k] = v;
      if (v > hi[k]!) hi[k] = v;
    }
    for (let f = 0; f < nf; f++) crumb[f] = Math.max(CRUMB * area[f]!, Math.min(0.05 * area[f]!, 3 * graze * Math.hypot(hi[f * 3]! - lo[f * 3]!, hi[f * 3 + 1]! - lo[f * 3 + 1]!, hi[f * 3 + 2]! - lo[f * 3 + 2]!)));
  }
  /** 구멍의 벽과 바닥인 면 */
  const inHole = new Int32Array(nf).fill(-1);
  holes.forEach((q, i) => q.faces.forEach((f) => (inHole[f] = i)));

  // ── 같은 곡면을 나눠 가진 이웃 면을 한 벌로 ──
  const up = Int32Array.from({ length: nf }, (_, i) => i);
  const root = (i: number): number => {
    for (; up[i] !== i; ) i = up[i] = up[up[i]!]!;
    return i;
  };
  const one = (f: number, g: number): boolean => {
    const [p, q] = [b.q[f], b.q[g]];
    if (!p || !q || p.kind !== q.kind || b.out[f] !== b.out[g]) return false;
    if (p.kind === 'plane') return dot(p.a, q.a) > SAME && Math.abs(dot(sub(q.o, p.o), p.a)) < 2e-3;
    return b.same[f] === b.same[g];
  };
  for (const { faces } of x.edges) if (one(faces[0]!.f, faces[1]!.f)) up[root(faces[0]!.f)] = root(faces[1]!.f);
  const members = new Map<number, number[]>();
  for (let f = 0; f < nf; f++) if (area[f]! > 0) push(members, root(f), f);
  const nextTo = new Map<number, Set<number>>();
  /** 오목하거나 접한 모서리로 이어진 벌들: 포켓 하나의 벽들 */
  const nook = up.slice();
  const nookOf = (i: number): number => (nook[i] === i ? i : (nook[i] = nookOf(nook[i]!)));
  for (const e of x.edges) {
    const [f, g] = [root(e.faces[0]!.f), root(e.faces[1]!.f)];
    if (f === g) continue;
    nextTo.set(f, (nextTo.get(f) ?? new Set()).add(g));
    nextTo.set(g, (nextTo.get(g) ?? new Set()).add(f));
    const p = e.at(0.5);
    if (dot(cross(edgeNormal(x, e.faces[0]!.f, p), normalize(e.tan(0.5))), edgeNormal(x, e.faces[1]!.f, p)) * e.faces[0]!.s > -0.02) nook[nookOf(f)] = nookOf(g);
  }
  const spans = new Map<string, [number, number]>();
  const trisOf = new Map<number, number[]>();
  for (let t = 0; t < b.A.length; t++) if (b.A[t]! > 0) push(trisOf, root(b.F[t]!), t);
  /** 한 벌이 방향 d로 차지한 데 */
  const spanOf = (g: number, d: V3): [number, number] => {
    const key = `${g} ${d.map((v) => v.toFixed(7))}`;
    let s = spans.get(key);
    if (!s) {
      s = [Infinity, -Infinity];
      for (const t of trisOf.get(g) ?? []) for (let i = 0; i < 3; i++) {
        const v = b.I[t * 3 + i]! * 3;
        const h = b.X[v]! * d[0] + b.X[v + 1]! * d[1] + b.X[v + 2]! * d[2];
        if (h < s[0]) s[0] = h;
        if (h > s[1]) s[1] = h;
      }
      spans.set(key, s);
    }
    return s;
  };

  // ── 돌려 깎는 부품인지 ──
  const spun = new Uint8Array(nf);
  const turn = turnOf(b, x, area, spun, inHole, holes, put);

  // ── 방향들 ──
  const frame = frameOf(b, area.map((v, f) => (spun[f] ? v * 1e-3 : v)));
  if (turn) {
    // 축과, 거기에 수직인 데서는 남은 평면이 정한다
    const flat = b.q.flatMap((q, f) => (!spun[f] && q?.kind === 'plane' && Math.abs(dot(q.a, turn.a)) < 1e-6 ? [{ a: q.a, area: area[f]! }] : [])).sort((p, q) => q.area - p.area)[0]?.a;
    frame[0] = turn.a;
    frame[1] = flat ?? normalize(cross(Math.abs(turn.a[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], turn.a));
    frame[2] = normalize(cross(frame[0], frame[1]));
  }
  const dirs: V3[] = frame.flatMap((a) => [a, scale(a, -1)]);
  const add = (d: V3): void => void (dirs.some((q) => dot(q, d) > SAME) || dirs.push(d));
  for (const q of holes) {
    if (q.faces.every((f) => spun[f])) continue;
    const a = normalize(q.out as V3);
    add(a);
    if (q.through) add(scale(a, -1));
  }
  let cells = reachOf(b, dirs, spun, reach, (v) => onStep(v * 0.7));
  // 어느 방향에서도 닿지 않는 면이 있으면, 그 면과 이웃 평면에 수직인 방향도(기운 면에 판 포켓)
  const lost = new Set(cells.flatMap((c) => (c.mask ? [] : [root(b.F[c.t]!)])));
  const before = dirs.length;
  for (const g of lost) for (const f of [g, ...(nextTo.get(g) ?? [])]) {
    const q = b.q[f];
    if (q?.kind === 'plane') add(q.a);
    else if (f === g && q?.kind === 'cylinder') [q.a, scale(q.a, -1)].forEach(add);
  }
  if (dirs.length > before) cells = reachOf(b, dirs, spun, reach, (v) => onStep(0.7 + v * 0.2));

  // ── 날카로운 안쪽 모서리 ──
  interface Sharp {
    e: Solid['edges'][number];
    f: [number, number];
    p: V3;
    T: V3;
    mask: bigint;
    tilt: boolean;
    long: number;
  }
  const sharps: Sharp[] = [];
  const tiny = Math.max(5e-3, 1e-5 * b.size);
  for (const e of x.edges) {
    const [f, g] = [e.faces[0]!, e.faces[1]!];
    if (root(f.f) === root(g.f) || (spun[f.f] && spun[g.f]) || (inHole[f.f]! >= 0 && inHole[f.f] === inHole[g.f])) continue;
    const long = e.long(0, 1) * mm;
    if (!(long > 4 * tiny)) continue;
    for (const u of [1 / 6, 0.5, 5 / 6]) {
      const local = e.at(u);
      const T = normalize(e.tan(u));
      const [n1, n2] = [edgeNormal(x, f.f, local), edgeNormal(x, g.f, local)];
      const inn = scale(normalize(cross(n1, T)), f.s);
      // 한 면을 따라 들어가면 다른 면의 바깥이다: 안쪽 모서리. 1°보다 덜 꺾인 것은 접한 것이다
      if (!(dot(inn, n2) > 0.02)) continue;
      const p = put(local);
      const way = normalize(addScaled(n1, n2, 1));
      const from = addScaled(p, way, tiny);
      const clear = (d: V3): boolean => !blocked(b, from, way, d, f.f);
      let mask = 0n;
      dirs.forEach((d, k) => {
        if (((dot(n1, d) > 1 - 1e-6 && dot(n2, d) > -LEVEL) || (dot(n2, d) > 1 - 1e-6 && dot(n1, d) > -LEVEL)) && (reach === null || reachUp(b, d) - dot(p, d) <= reach + 1e-3) && clear(d)) mask |= bit(k);
      });
      const tilt = !mask && ([[n1, n2, f.f], [n2, n1, g.f]] as const).some(([n, m, h]) => b.q[h]?.kind === 'plane' && dot(n, m) > -LEVEL && clear(n));
      sharps.push({ e, f: [f.f, g.f], p, T, mask, tilt, long: long / 3 });
    }
  }

  // ── 가장 적은 방향 ──
  const height = dirs.map((d) => reachUp(b, d) + reachUp(b, scale(d, -1)));
  /** 면마다 닿는 방향의 모임과 그 넓이, 그것을 모두 덮는 가장 적은 방향. easy면 모르는 방향도 닿는 것으로 친다 */
  const choose = (easy: boolean): { byFace: Map<number, Map<bigint, number>>; got: ReturnType<typeof fewest> } => {
    const byFace = new Map<number, Map<bigint, number>>();
    for (const c of cells) {
      const f = b.F[c.t]!;
      const m = byFace.get(f) ?? new Map<bigint, number>();
      const mask = easy ? c.mask | c.maybe : c.mask;
      byFace.set(f, m.set(mask, (m.get(mask) ?? 0) + c.area));
    }
    const need: bigint[] = [];
    for (const [f, m] of byFace) for (const [mask, v] of m) if (mask && v > crumb[f]!) need.push(mask);
    for (const s of sharps) if (s.mask) need.push(s.mask);
    return { byFace, got: fewest(need, height.map((h, k) => h / b.size + (k < 6 ? 0 : 0.01) + k * 1e-6)) };
  };
  let { byFace, got } = choose(false);
  // 모르는 방향이 모두 닿는다면 더 적을 때만, 그 답이 딛고 선 칸들을 끝까지 나눠 본다(607차): 확인하지 않은 채 가장 적다고 하지 않는다
  for (let hope: number[]; cells.some((c) => c.maybe) && (hope = choose(true).got.pick).length < got.pick.length; ) {
    const ask = hope.reduce((m, k) => m | bit(k), 0n);
    const guess = (c: Cell): boolean => !(c.mask & ask) && !!(c.maybe & ask);
    // 부스러기로 뺀 칸들 때문에만 다르다: 더 볼 칸이 없으니 확인하지 못한 것으로 둔다
    if (!cells.some(guess)) {
      got.least = false;
      break;
    }
    // 큰 칸이 있으면 그것부터 성기게: 막힌 데가 넓게 드러나면 그 답은 거기서 버린다
    const big = (c: Cell): boolean => longest(poly(b, c))[1] > b.size / 8;
    const coarse = cells.some((c) => guess(c) && big(c));
    const again = cells.filter((c) => guess(c) && (!coarse || big(c)));
    const seen = new Set(again);
    cells = [...cells.filter((c) => !seen.has(c)), ...reachOf(b, dirs, spun, reach, onStep, again, ask, coarse)];
    ({ byFace, got } = choose(false));
  }
  // 차례: 아직 닿지 않은 데를 가장 넓게 덮는 것부터
  const order: number[] = [];
  const left = [...got.pick].sort((i, j) => i - j);
  let open = cells;
  for (; left.length; ) {
    const wide = left.map((k) => open.reduce((n, c) => n + (c.mask & bit(k) ? c.area : 0), 0));
    const i = wide.reduce((m, v, j) => (v > wide[m]! * (1 + 1e-6) ? j : m), 0);
    const [k] = left.splice(i, 1);
    order.push(k!);
    open = open.filter((c) => !(c.mask & bit(k!)));
  }
  onStep(0.92);

  // ── 칸마다 깎는 방향: 바닥으로 놓이는 쪽, 다음은 먼저 물린 쪽 ──
  const tops = order.map((k) => reachUp(b, dirs[k]!));
  const mine = new Map<number, Float64Array>();
  const deepest = order.map(() => 0);
  const hiddenArea = new Map<number, number>();
  for (const c of cells) {
    const f = b.F[c.t]!;
    const { n } = onFace(b, c.t, middle(c));
    let [best, rank] = [-1, Infinity];
    order.forEach((k, i) => {
      if (!(c.mask & bit(k))) return;
      const r = (dot(n, dirs[k]!) > 1 - 1e-6 ? 0 : order.length) + i;
      if (r < rank) [best, rank] = [i, r];
    });
    c.kind = best < 0 ? HIDDEN : Math.min(best + 1, HIDDEN - 1);
    if (best < 0) hiddenArea.set(f, (hiddenArea.get(f) ?? 0) + c.area);
    else {
      const g = root(f);
      const m = mine.get(g) ?? new Float64Array(order.length);
      m[best] = m[best]! + c.area;
      mine.set(g, m);
      for (const q of poly(b, c)) deepest[best] = Math.max(deepest[best]!, tops[best]! - dot(q, dirs[order[best]!]!));
    }
  }
  /** 한 벌을 깎는 방향의 차례(없으면 −1) */
  const ownDir = (g: number): number => {
    const m = mine.get(g);
    return m ? m.reduce((k, v, i) => (v > m[k]! ? i : k), 0) : -1;
  };
  const chosen = order.map((k) => dirs[k]!);
  const picked = order.reduce((m, k) => m | bit(k), 0n);
  const out: MillDir[] = order.map((k, i) => {
    const only = [...byFace].filter(([f, m]) => [...m].some(([mask, v]) => (mask & picked) === bit(k) && v > crumb[f]!)).map(([f]) => f);
    return { d: dirs[k]!, faces: [...byFace].filter(([f, m]) => [...m].some(([mask, v]) => mask & bit(k) && v > crumb[f]!)).map(([f]) => f), only, edges: new Set(sharps.filter((s) => (s.mask & picked) === bit(k) && !s.f.some((f) => only.includes(f))).map((s) => s.e)).size, deep: deepest[i]! };
  });
  const hidden = [...hiddenArea].filter(([f, v]) => v > crumb[f]!).map(([f, v]) => ({ f, area: v })).sort((p, q) => q.area - p.area);

  // ── 치수 ──
  const items: MillItem[] = [];
  /** 한 벌의 바닥: 밑에 이어진 오목한 둥글림까지 */
  const footOf = (g: number, d: V3): number => {
    let low = spanOf(g, d)[0];
    for (const h of nextTo.get(g) ?? []) if (b.out[h]! < 0 && ['torus', 'sphere', 'cylinder'].includes(b.q[h]?.kind ?? '') && inHole[h]! < 0 && !(b.q[h]!.kind === 'cylinder' && Math.abs(dot(b.q[h]!.a, d)) > 1 - 1e-6)) {
      const s = spanOf(h, d);
      if (s[0] < low && s[1] <= spanOf(g, d)[1] + 1e-3) low = s[0];
    }
    return low;
  };
  const centre = (g: number): V3 => {
    const list = trisOf.get(g)!;
    const { p } = onFace(b, list.reduce((m, t) => (b.A[t]! > b.A[m]! ? t : m), list[0]!), [1 / 3, 1 / 3, 1 / 3]);
    return p;
  };
  const isWall = (g: number, d: V3): boolean => {
    const q = b.q[g];
    return !!q && inHole[g]! < 0 && !spun[g] && (q.kind === 'plane' ? Math.abs(dot(q.a, d)) < LEVEL : q.kind === 'cylinder' && Math.abs(dot(q.a, d)) > 1 - 1e-6);
  };
  slotsAndWalls();
  corners();
  holeItems();
  return {
    turn, dirs: out, least: got.least, hidden, slopes: b.q.filter((q, f) => q?.kind === 'plane' && area[f]! > 0 && !spun[f] && !dirs.slice(0, 6).some((d) => Math.abs(dot(q.a, d)) > 1 - 1e-6) && !frame.some((d) => Math.abs(dot(q.a, d)) < 1e-6 && chosen.some((c) => Math.abs(dot(c, d)) > SAME))).length,
    tilted: new Set(sharps.filter((s) => s.tilt).map((s) => s.e)).size, items, paint: painted(b, cells),
  };

  function slotsAndWalls(): void {
    const slots = new Map<string, MillItem>();
    const walls = new Map<string, MillItem>();
    /** 방향마다의 벽들 */
    const groups = [...members.keys()];
    chosen.forEach((d, dir) => {
      const own = groups.filter((g) => isWall(g, d) && ownDir(g) === dir);
      const flats = own.filter((g) => b.q[g]!.kind === 'plane').map((g) => b.q[g]!.a);
      const ways = flats.filter((a, i) => !flats.slice(0, i).some((q) => Math.abs(dot(q, a)) > SAME));
      const walls0 = groups.filter((g) => isWall(g, d));
      const rounds = walls0.filter((g) => b.q[g]!.kind === 'cylinder');
      const base = -reachUp(b, scale(d, -1));
      for (const g of own) {
        const q = b.q[g]!;
        const span = spanOf(g, d);
        /** 살펴볼 자리들: 넓이로 고르게, 둥근 벽은 마주 볼 벽 쪽으로도 */
        const spots: { p: V3; n: V3 }[] = [];
        const list = trisOf.get(g)!;
        const total = list.reduce((n, t) => n + b.A[t]!, 0);
        const many = Math.min(24, Math.max(6, list.length));
        let [sum, k] = [0, 0];
        for (const t of list) {
          sum += b.A[t]!;
          for (let j = 0; k < many && sum >= ((k + 0.5) / many) * total; k++, j++) spots.push(onFace(b, t, SPOTS[j % SPOTS.length]!));
        }
        // 두 끝의 곁: 어긋나게 마주 보는 두 벽은 가운데에서 만나지 않는다
        for (const t of list) for (const l of ENDS) if (spots.length < 96) spots.push(onFace(b, t, l));
        // 마주 보는 평평한 벽마다, 두 벽이 겹치는 네모의 가운데와 귀 곁: 어긋나게 놓인 벽과 낮은 벽 너머의 벽을 놓치지 않게
        if (q.kind === 'plane') {
          const side = normalize(cross(q.a, d));
          const [s0, s1] = spanOf(g, side);
          // 저마다 가까운 여덟 벽까지: 그 너머의 벽은 가까운 벽이 가린다
          const facing0 = walls0.flatMap((h) => {
            const r = b.q[h]!;
            return r.kind === 'plane' && dot(r.a, q.a) < -SAME ? [{ h, far: dot(sub(r.o, q.o), q.a) }] : [];
          });
          const close = [1, -1].flatMap((s) => facing0.filter((v) => v.far * s > 0 && ((): boolean => {
            const [u, z] = [spanOf(v.h, side), spanOf(v.h, d)];
            return Math.min(s1, u[1]) - Math.max(s0, u[0]) > 1e-3 && Math.min(span[1], z[1]) - Math.max(span[0], z[0]) > 1e-3;
          })()).sort((m, n) => (m.far - n.far) * s).slice(0, 8));
          for (const { h } of close) {
            const [u0, u1] = spanOf(h, side);
            const [h0, h1] = spanOf(h, d);
            const [lo, hi, bot, top] = [Math.max(s0, u0), Math.min(s1, u1), Math.max(span[0], h0), Math.min(span[1], h1)];
            if (!(hi - lo > 1e-3) || !(top - bot > 1e-3)) continue;
            for (const [i, j] of [[0.5, 0.5], [0.02, 0.5], [0.98, 0.5], [0.5, 0.02], [0.5, 0.98]] as const) {
              const p = addScaled(addScaled(scale(q.a, dot(q.o, q.a)), side, lo + (hi - lo) * i), d, bot + (top - bot) * j);
              if (lies(b, p, 2e-3, b.same[g]!)) spots.push({ p, n: q.a });
            }
          }
        }
        if (q.kind === 'cylinder') {
          const near = rounds.filter((r) => r !== g).map((r) => flatten(sub(b.q[r]!.o, q.o), d)).filter((v) => len(v) > 1e-6).sort((u, v) => len(u) - len(v)).slice(0, 8);
          for (const w of [...ways.flatMap((a) => [a, scale(a, -1)]), ...near.flatMap((v) => [normalize(v), scale(normalize(v), -1)])])
            for (const v of [0.1, 0.5, 0.9]) {
              const h = span[0] + (span[1] - span[0]) * v;
              const p = addScaled(addScaled(q.o, d, h - dot(q.o, d)), normalize(flatten(w, d)), q.r1);
              if (lies(b, p, 2 * b.sag[g]! + 2e-3, b.same[g]!)) spots.push({ p, n: scale(normalize(flatten(w, d)), b.out[g]!) });
            }
        }
        for (const { p, n } of spots) {
          // 살 쪽: 벽
          const back = scale(n, -1);
          const from = 1e-6 * b.size;
          const thick = shoot(b, addScaled(p, back, b.sag[g]! * 2), back, from, 1);
          if (thick) {
            const h = root(b.F[thick.t]!);
            const m = onFace(b, thick.t, [1 / 3, 1 / 3, 1 / 3]).n;
            if (h !== g && partner(h, back, d, dir) && facing(h, n, m, addScaled(p, back, thick.s + b.sag[g]! * 2))) {
              const t = gapOf(b, g, h, d, thick.s + b.sag[g]! * 2);
              const top = Math.min(span[1], spanOf(h, d)[1]);
              const high = top - Math.max(footOf(g, d), footOf(h, d));
              const outer = outermost(g, n) && outermost(h, back);
              // 포켓의 벽과 거기에 접한 모서리는 한 벽이다
              const key = [nookOf(g), nookOf(h)].sort((i, j) => i - j).join(' ');
              const had = walls.get(key);
              if (!outer && high >= t - 1e-6 * b.size && (!had || t < had.size - 1e-9)) walls.set(key, { what: 'wall', dir, size: t, deep: high, faces: [...members.get(g)!, ...members.get(h)!], at: addScaled(p, back, t / 2) });
            }
          }
          // 빈 쪽: 홈
          const wide = shoot(b, addScaled(p, n, b.sag[g]! * 2 + from), n, from, -1);
          if (!wide) continue;
          const h = root(b.F[wide.t]!);
          const far = wide.s + b.sag[g]! * 2 + from;
          const m = onFace(b, wide.t, [1 / 3, 1 / 3, 1 / 3]).n;
          if (h === g || !partner(h, null, d, dir) || !facing(h, n, m, addScaled(p, n, far))) continue;
          const w = gapOf(b, g, h, d, far);
          const mid = addScaled(p, n, w / 2);
          const floor = shoot(b, mid, scale(d, -1), from, -1);
          const top = Math.min(span[1], spanOf(h, d)[1]);
          // 바닥의 둥글림에 떨어지면 그 밑까지가 깊이다
          const under = floor ? root(b.F[floor.t]!) : -1;
          const low = floor ? (b.q[under]?.kind === 'plane' ? dot(mid, d) - floor.s : spanOf(under, d)[0]) : Math.max(base, Math.min(footOf(g, d), footOf(h, d)));
          if (!(top - low > 1e-3)) continue;
          const key = floor ? `${dir} ${nookOf(under)}` : nookOf(g) === nookOf(h) ? `${dir} 창 ${nookOf(g)}` : `${dir} ${Math.min(g, h)} ${Math.max(g, h)}`;
          const had = slots.get(key);
          if (!had || w < had.size - 1e-6) slots.set(key, { what: 'slot', dir, size: w, deep: top - low, faces: [...members.get(g)!, ...members.get(h)!], at: mid });
        }
      }
    });
    // ── 바닥 밑에 남은 살 ──
    const seen = new Set<string>();
    for (const [key, x] of slots) {
      const nook = Number(key.split(' ')[1]);
      if (key.split(' ').length !== 2) continue;
      seen.add(key);
      const rest = under(groups.filter((g) => nookOf(g) === nook), chosen[x.dir]!);
      if (rest) x.near = rest.s;
      if (rest?.skew) x.skew = true;
    }
    // 마주 보는 벽이 없는 바닥: 오목한 모서리로 벽에 이어진 평면
    const open = new Map<string, number[]>();
    for (const g of groups) {
      const q = b.q[g];
      const dir = q?.kind === 'plane' && !spun[g] && inHole[g]! < 0 ? ownDir(g) : -1;
      const key = `${dir} ${nookOf(g)}`;
      if (dir < 0 || seen.has(key) || !(dot(q!.a, chosen[dir]!) > 1 - 1e-6) || !groups.some((h) => h !== g && nookOf(h) === nookOf(g))) continue;
      open.set(key, [...(open.get(key) ?? []), g]);
    }
    const bases = [...open].flatMap(([key, own]): MillItem[] => {
      const dir = Number(key.split(' ')[0]);
      const d = chosen[dir]!;
      const rest = under(own, d);
      const faces = own.flatMap((g) => members.get(g)!);
      // 부품의 맨 위 면은 판 바닥이 아니다
      if (!rest || tops[dir]! - dot(rest.p, d) < 1e-3 || faces.reduce((n, f) => n + area[f]!, 0) < rest.s ** 2) return [];
      return [{ what: 'base', dir, size: rest.s, deep: tops[dir]! - dot(rest.p, d), faces, at: rest.p, ...(rest.skew ? { skew: true } : {}) }];
    });
    items.push(...slots.values(), ...walls.values(), ...bases);
  }
  /** 벌들의 d를 보는 데에서 곧장 더 들어가 살이 끝나는 데까지. 모서리를 나눠 쓰는 면은 보지 않는다 */
  function under(own: readonly number[], d: V3): (NonNullable<ReturnType<typeof restOf>> & { skew?: true }) | null {
    const floors = own.filter((g) => inHole[g]! < 0 && !spun[g] && !isWall(g, d));
    const beside = new Set(floors.flatMap((g) => [...(nextTo.get(g) ?? [])]));
    return thinnest(new Set(floors.flatMap((g) => members.get(g)!)), floors.flatMap((g) => trisOf.get(g) ?? []), d, (f) => beside.has(root(f)));
  }
  /** 바닥에서 곧장 밑으로와, 바닥의 귀에서 비스듬히 밑으로 가운데 얇은 쪽(606차) */
  function thinnest(floors: ReadonlySet<number>, tris: readonly number[], d: V3, skip: (f: number) => boolean): ReturnType<typeof under> {
    const rest = restOf(b, floors, tris, d, skip);
    const side = rest && aslant(b, floors, tris, d, skip, rest.s * THINNER, onto);
    return side ? { ...side, skew: true } : rest;
  }
  /** 면 f에서 p에 가장 가까운 자리: 면의 식 위, 그 자리가 면의 밖이면 테두리의 곡선 위 */
  function onto(f: number, p: V3): V3 | null {
    const q = b.q[f];
    if (!q) return null;
    const { n, d } = offQuadric(q, p);
    const foot = addScaled(p, n, -d);
    if (lies(b, foot, 3 * b.sag[f]! + 1e-6 * b.size, b.same[f]!)) return foot;
    let best: V3 | null = null;
    for (const e of x.rims[f]!) {
      const v = put(x.edges[e]!.at(x.edges[e]!.foot([0, 1, 2].map((c) => (p[c]! + b.o[c]!) / k0) as V3)));
      if (!best || len(sub(v, p)) < len(sub(best, p))) best = v;
    }
    return best;
  }
  /** 한 벌에 그 방향(과 그 맞은편)에서 닿는 데가 있는지 */
  function touched(g: number, dir: number): boolean {
    const both = order.reduce((m, k) => (Math.abs(dot(dirs[k]!, chosen[dir]!)) > SAME ? m | bit(k) : m), 0n);
    return members.get(g)!.some((f) => [...(byFace.get(f) ?? [])].some(([mask, v]) => mask & both && v > crumb[f]!));
  }
  /** 마주 볼 벽인지: 같은 방향에서도 닿는 벽이거나, n 쪽의 맨 바깥 면(어느 쪽에서 깎았든 거기서 살이 끝난다) */
  function partner(h: number, n: V3 | null, d: V3, dir: number): boolean {
    if (!isWall(h, d)) return false;
    return touched(h, dir) || (!!n && outermost(h, n));
  }
  /** 맞은 자리의 법선이 거의 마주 보는지. 둥근 벽은 그 자리의 식으로 */
  function facing(h: number, want: V3, tri: V3, p: V3): boolean {
    const q = b.q[h]!;
    const n = q.kind === 'plane' ? q.a : scale(normalize(flatten(sub(p, q.o), q.a)), b.out[h]!);
    return dot(len(n) > 0 ? n : tri, want) < -0.99999;
  }
  /** 바디의 맨 바깥에 놓인 면인지(부품을 통째로 벽으로 보지 않게) */
  function outermost(g: number, n: V3): boolean {
    return reachUp(b, n) - spanOf(g, n)[1] < 1e-3 + 2 * b.sag[g]!;
  }

  function corners(): void {
    const widths = items.filter((i) => i.what === 'slot');
    for (const [g, list] of members) {
      const q = b.q[g];
      if (!q || b.out[g]! > 0 || inHole[g]! >= 0 || spun[g] || q.kind === 'plane') continue;
      const dir = ownDir(g);
      if (dir < 0) continue;
      const d = chosen[dir]!;
      if ((q.kind === 'cylinder' || q.kind === 'cone') && Math.abs(dot(q.a, d)) > 1 - 1e-6) {
        const [lo, hi] = spanOf(g, d);
        const r = q.kind === 'cylinder' ? q.r1 : list.reduce((m, f) => Math.min(m, leastRound(f, q.o, d)), Infinity);
        const total = list.reduce((n, f) => n + area[f]!, 0);
        const arc = total / (Math.max(r, 1e-9) * Math.max(hi - lo, 1e-9));
        // 홈의 둥근 끝은 홈의 폭이 말한다
        if (arc > 178 * DEG && widths.some((w) => w.dir === dir && Math.abs(w.size - 2 * r) < 2e-3 + 1e-5 * r)) continue;
        items.push({ what: 'corner', dir, size: r, deep: hi - footOf(g, d), faces: list, at: centre(g) });
      } else if (q.kind === 'torus' || q.kind === 'sphere' || q.kind === 'cylinder') items.push({ what: 'floor', dir, size: q.kind === 'torus' ? q.r2 : q.r1, deep: tops[dir]! - spanOf(g, d)[0], faces: list, at: centre(g) });
    }
    // 돌리는 날로 만들 수 없는 세로 모서리: 두 면이 모두 한 방향에서 깎이고, 모서리가 그 방향을 따라 선다
    const seen = new Map<Solid['edges'][number], MillItem>();
    for (const s of sharps) {
      if (s.mask || s.tilt || seen.has(s.e)) continue;
      const reached = s.f.map((f) => byFace.get(f) ?? new Map<bigint, number>());
      const dir = chosen.findIndex((d, i) => Math.abs(dot(s.T, d)) > 0.7 && reached.every((m, j) => [...m].some(([mask, v]) => mask & bit(order[i]!) && v > crumb[s.f[j]!]!)));
      if (dir < 0) continue;
      const d = chosen[dir]!;
      const h = [s.e.at(0), s.e.at(1)].map((p) => dot(put(p), d)) as [number, number];
      seen.set(s.e, { what: 'sharp', dir, size: 0, deep: Math.abs(h[1] - h[0]), faces: [...s.f], at: put(s.e.at(0.5)) });
    }
    items.push(...seen.values());
  }
  function leastRound(f: number, o: V3, d: V3): number {
    let m = Infinity;
    for (let t = 0; t < b.A.length; t++) if (b.F[t] === f) for (let i = 0; i < 3; i++) {
      const v = b.I[t * 3 + i]! * 3;
      m = Math.min(m, len(flatten(sub([b.X[v]!, b.X[v + 1]!, b.X[v + 2]!], o), d)));
    }
    return m;
  }

  function holeItems(): void {
    // 구멍의 벽에서 여는 면을 찾는다: 벽의 모서리 건너편의 면
    const rims = new Map<number, { g: number; p: V3 }[]>();
    for (const e of x.edges) for (const i of [0, 1] as const) {
      const [f, g] = [e.faces[i]!.f, e.faces[1 - i]!.f];
      if (inHole[f]! >= 0 && inHole[g] !== inHole[f]) rims.set(inHole[f]!, [...(rims.get(inHole[f]!) ?? []), ...[0.05, 0.3, 0.55, 0.8].map((u) => ({ g, p: put(e.at(u)) }))]);
    }
    const cylinders = [...members.keys()].filter((g) => b.q[g]?.kind === 'cylinder');
    /** 평면과 둥근 벽: 같은 평면의 조각들은 하나로 */
    const sheets = [...members.keys()].flatMap((g) => (b.q[g]?.kind === 'plane' ? [{ g, s: b.q[g]! }] : []));
    const tubes = cylinders.map((g) => ({ g, s: b.q[g]! }));
    const posts = x.edges.flatMap((e) => (e.line ? [{ p: put(e.at(0.5)), T: normalize(e.tan(0.5)) }] : []));
    holes.forEach((q, i) => {
      if (q.faces.every((f) => spun[f])) return;
      const a = normalize(q.out as V3);
      const mouth = put(q.mouths[0]!.at);
      const d = q.d * mm;
      const deep = q.depth * mm;
      // 여는 면이 축에 수직인지: 어귀 곁의 모서리에서 밖으로 보는 면. 관통이면 밖에서 들어갈 수 있는 두 어귀 가운데 더 곧은 쪽에서 뚫는다
      const leans = q.mouths.map((o, k) => {
        const at = k ? scale(a, -1) : a;
        const from = put(o.at);
        let lean = 0;
        for (const { g, p } of rims.get(i) ?? []) {
          const h = dot(sub(p, mouth), a);
          if (q.mouths[1] && Math.abs(h) > deep / 2 !== !!k) continue;
          const s = b.q[g];
          if (s?.kind === 'plane') {
            const c = dot(s.a, at);
            if (c > 0.05 && c < 1 - 4e-6 && !Number.isNaN(lean)) lean = Math.max(lean, Math.acos(c) / DEG);
          } else if (s && !coaxial(s, a)) lean = NaN;
        }
        return { lean, open: !shoot(b, addScaled(from, at, 1e-4 * b.size), at, 0, -1) };
      });
      const starts = leans.some((s) => s.open) ? leans.filter((s) => s.open) : leans;
      const rank = (v: number): number => (Number.isNaN(v) ? 91 : v);
      const slant = starts.reduce((m, s) => (rank(s.lean) < rank(m) ? s.lean : m), NaN);
      // 옆의 가장 얇은 살: 벽에서 바깥으로, 나란한 다른 둥근 벽과 평평한 면 쪽은 꼭 그 쪽으로도
      const u = normalize(cross(a, Math.abs(a[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0]));
      const v = cross(a, u);
      const ways: V3[] = Array.from({ length: 16 }, (_, k) => addScaled(scale(u, Math.cos((k * Math.PI) / 8)), v, Math.sin((k * Math.PI) / 8)));
      const own = new Set(q.faces.map(root));
      /** 가 볼 쪽과, 거기서 나올 수 있는 가장 작은 거리. 가까운 것부터 보고 이미 찾은 것보다 멀면 그친다 */
      const aims: { w: V3; least: number }[] = [];
      for (const g of cylinders) if (!own.has(g) && Math.abs(dot(b.q[g]!.a, a)) > 1 - 1e-6) {
        const w = flatten(sub(b.q[g]!.o, mouth), a);
        const [l, r] = [len(w), b.q[g]!.r1];
        if (l < 1e-6) continue;
        aims.push({ w: scale(w, 1 / l), least: Math.max(0, Math.abs(l - r) - d / 2) });
        // 감싸는 벽은 반대쪽이 가깝다
        if (b.out[g]! > 0 || r > l) aims.push({ w: scale(w, -1 / l), least: Math.max(0, Math.abs(r - l) - d / 2) });
      }
      for (const { s } of sheets) if (Math.abs(dot(s.a, a)) < 0.5) aims.push({ w: normalize(flatten(s.a, a)), least: Math.abs(dot(s.a, a)) < LEVEL ? Math.max(0, Math.abs(dot(sub(s.o, mouth), s.a)) - d / 2) : 0 });
      // 축과 나란한 각진 모서리가 가장 가까운 데일 수 있다: 그 모서리의 바로 두 옆
      for (const s of posts) if (Math.abs(dot(s.T, a)) > 1 - 1e-6) {
        const w = flatten(sub(s.p, mouth), a);
        if (len(w) > 1e-6) for (const k of [1e-4, -1e-4]) aims.push({ w: normalize(addScaled(w, cross(a, w), k)), least: Math.max(0, len(w) - d / 2) });
      }
      aims.sort((m, n) => m.least - n.least);
      let near = Infinity;
      /** 구멍의 벽 위(축에서 w 쪽, 어귀에서 h만큼 깊은 데)에서 d로 살을 지나 나오는 데까지. face를 주면 그 면으로 나올 때만 */
      const probe = (w: V3, h: number, d0: V3, face = -1): void => {
        const p = addScaled(addScaled(mouth, a, -h), w, d / 2);
        // 그 자리가 정말 이 구멍의 벽인지(다른 구멍이나 단이 먹었을 수 있다)
        const wall = q.faces.find((f) => b.q[f]?.kind === 'cylinder' && Math.abs(b.q[f]!.r1 - d / 2) < 1e-3 + 1e-5 * d && lies(b, p, 2 * b.sag[f]! + 2e-3, b.same[f]!));
        if (wall === undefined) return;
        const inset = 2 * b.sag[wall]! + 1e-6 * b.size;
        const m = shoot(b, addScaled(p, d0, inset), d0, 0, 1);
        const g = m && root(b.F[m.t]!);
        if (!m || g === null || own.has(g) || (face >= 0 && g !== face)) return;
        // 나란한 둥근 벽의 축을 똑바로 보고 쏜 것이면 식의 거리로: 삼각형은 처진 만큼 멀다
        const s = b.q[g];
        const level = s?.kind === 'cylinder' && Math.abs(dot(s.a, a)) > 1 - 1e-6 && len(cross(flatten(sub(s.o, mouth), a), d0)) < 1e-3;
        near = Math.min(near, level ? gapOf(b, wall, g, a, m.s + inset) : m.s + inset);
      };
      for (const w of ways) for (const h of [0.005, 0.25, 0.5, 0.75, 0.995]) probe(w, deep * h, w);
      for (const { w, least } of aims) {
        if (least > near) break;
        for (const h of [0.005, 0.25, 0.5, 0.75, 0.995]) probe(w, deep * h, w);
      }
      // 축과 비스듬한 평면은 두 끝에서 그 면에 수직으로, 엇갈려 지나는 둥근 벽은 두 축이 가장 가까운 높이에서 그 쪽으로
      for (const { g, s } of [...sheets, ...tubes]) {
        if (own.has(g)) continue;
        const c = dot(s.a, a);
        if (s.kind === 'plane' && Math.abs(c) > LEVEL && Math.abs(c) < 0.95) for (const h of [0.005, 0.995]) probe(normalize(flatten(s.a, a)), deep * h, s.a, g);
        else if (s.kind === 'cylinder' && b.out[g]! < 0 && Math.abs(c) < 1 - 1e-6) {
          const w = sub(s.o, mouth);
          const h = -(dot(w, a) - c * dot(w, s.a)) / (1 - c * c);
          const side = normalize(cross(a, s.a));
          const apart = dot(w, side);
          if (h < -1e-6 * b.size || h > deep + 1e-6 * b.size || Math.abs(apart) < d / 2 + s.r1 || Math.abs(apart) - d / 2 - s.r1 > near) continue;
          const was = near;
          probe(scale(side, Math.sign(apart)), Math.min(0.998 * deep, Math.max(0.002 * deep, h)), scale(side, Math.sign(apart)), g);
          // 두 둥근 벽 모두 식의 거리로
          if (near < was) near = Math.min(was, Math.abs(apart) - d / 2 - s.r1);
        }
      }
      if (!q.through && q.bottom) {
        const low = [...own].filter((g) => b.q[g]?.kind !== 'cylinder');
        near = Math.min(near, thinnest(new Set(q.faces), low.flatMap((g) => trisOf.get(g) ?? []), a, (f) => own.has(root(f)))?.s ?? Infinity);
      }
      items.push({
        what: 'hole', dir: chosen.findIndex((c) => dot(c, a) > SAME || (q.through && dot(c, a) < -SAME)), size: d, deep, faces: q.faces, at: mouth,
        ...(q.through ? { through: true } : {}), ...(q.bottom === 'flat' ? { flat: true } : {}), ...(slant === 0 ? {} : { slant }), ...(near < Infinity ? { near } : {}),
      });
    });
  }
}
const push = <X>(m: Map<number, X[]>, k: number, x: X): void => {
  const l = m.get(k);
  if (l) l.push(x);
  else m.set(k, [x]);
};
/** 축과 나란한 둥근 면(어귀의 모따기 · 둥글림)은 기운 데서 시작한 것이 아니다 */
const coaxial = (s: NonNullable<Body['q'][number]>, a: V3): boolean => s.kind !== 'sphere' && Math.abs(dot(s.a, a)) > 1 - 1e-6;
const flatten = (v: V3, d: V3): V3 => addScaled(v, d, -dot(v, d));
/** 삼각형에서 고르게 볼 자리들과, 세 귀의 곁 */
const SPOTS: readonly L3[] = [[1 / 3, 1 / 3, 1 / 3], [0.6, 0.2, 0.2], [0.2, 0.6, 0.2], [0.2, 0.2, 0.6], [0.45, 0.45, 0.1], [0.1, 0.45, 0.45], [0.45, 0.1, 0.45]];
const ENDS: readonly L3[] = [[0.98, 0.01, 0.01], [0.01, 0.98, 0.01], [0.01, 0.01, 0.98]];

/** 두 벽 사이의 거리를 식으로: 나란한 두 평면, 축이 나란한 둥근 벽. 아니면 빛으로 잰 것 */
function gapOf(b: Body, g: number, h: number, d: V3, was: number): number {
  const [p, q] = [b.q[g]!, b.q[h]!];
  let exact = was;
  if (p.kind === 'plane' && q.kind === 'plane') exact = Math.abs(dot(sub(q.o, p.o), p.a));
  else if (p.kind === 'cylinder' && q.kind === 'cylinder') {
    const apart = len(flatten(sub(q.o, p.o), d));
    const all = [Math.abs(p.r1 - q.r1) + apart, Math.abs(Math.abs(p.r1 - q.r1) - apart), Math.abs(apart - p.r1 - q.r1), apart + p.r1 + q.r1];
    exact = all.reduce((m, v) => (Math.abs(v - was) < Math.abs(m - was) ? v : m));
  } else {
    const [c, f] = p.kind === 'cylinder' ? [p, q] : [q, p];
    const far = Math.abs(dot(sub(c.o, f.o), f.a));
    exact = [Math.abs(far - c.r1), far + c.r1].reduce((m, v) => (Math.abs(v - was) < Math.abs(m - was) ? v : m));
  }
  // 식이 가리키는 자리가 빛이 닿은 자리와 다르면 잰 것으로
  return Math.abs(exact - was) <= 0.02 + 4 * (b.sag[g]! + b.sag[h]!) ? exact : was;
}

/** 한 축의 둘레로 도는 부품인지. 맞으면 도는 면을 spun에 적는다 */
function turnOf(b: Body, x: Solid, area: Float64Array, spun: Uint8Array, inHole: Int32Array, holes: readonly Hole[], put: (p: readonly number[]) => V3): MillResult['turn'] {
  const axes: { a: V3; o: V3; out: number; r: number }[] = [];
  const near = Math.max(2e-3, 1e-5 * b.size);
  const on = (a: V3, o: V3, f: number): boolean => {
    const q = b.q[f];
    if (!q) return false;
    if (q.kind === 'plane') return false;
    if (q.kind === 'sphere') return len(cross(sub(q.o, o), a)) < near;
    return Math.abs(dot(q.a, a)) > 1 - 1e-6 && len(cross(sub(q.o, o), a)) < near;
  };
  b.q.forEach((q, f) => {
    if (!q || (q.kind !== 'cylinder' && q.kind !== 'cone') || b.out[f]! < 0 || !(area[f]! > 0)) return;
    let had = axes.find((w) => Math.abs(dot(w.a, q.a)) > 1 - 1e-6 && len(cross(sub(q.o, w.o), w.a)) < near);
    if (!had) axes.push((had = { a: q.a, o: q.o, out: 0, r: 0 }));
    had.out += area[f]!;
  });
  const best = axes.sort((p, q) => q.out - p.out)[0];
  if (!best) return null;
  const { a, o } = best;
  let [side, round, far, reach] = [0, 0, 0, 0];
  let [lo, hi] = [Infinity, -Infinity];
  const outOf = (f: number): boolean => b.out[f]! > 0;
  for (let f = 0; f < b.q.length; f++) {
    if (!(area[f]! > 0)) continue;
    const q = b.q[f];
    // 축에 수직인 평면과 구멍의 벽은 옆면이 아니다
    if ((q?.kind === 'plane' && Math.abs(dot(q.a, a)) > 1 - 1e-6) || (inHole[f]! >= 0 && holes[inHole[f]!])) continue;
    side += area[f]!;
    if (on(a, o, f) && outOf(f)) round += area[f]!;
  }
  for (let t = 0; t < b.A.length; t++) for (let i = 0; i < 3; i++) {
    const v = b.I[t * 3 + i]! * 3;
    const w = sub([b.X[v]!, b.X[v + 1]!, b.X[v + 2]!], o);
    const h = dot(w, a);
    const r = len(flatten(w, a));
    far = Math.max(far, r);
    if (on(a, o, b.F[t]!) && outOf(b.F[t]!)) reach = Math.max(reach, r);
    lo = Math.min(lo, h);
    hi = Math.max(hi, h);
  }
  if (!(round > side / 2) || far > reach + near) return null;
  let faces = 0;
  for (let f = 0; f < b.q.length; f++) if (area[f]! > 0 && on(a, o, f)) spun[f] = 1;
  // 평면은 도는 면과 만나고 축에 수직일 때, 축을 품고 있거나 고리일 때 돈다: 그 테두리에 축을 가운데 둔 원이 있다
  for (const e of x.edges) for (const i of [0, 1] as const) {
    const [f, g] = [e.faces[i]!.f, e.faces[1 - i]!.f];
    const q = b.q[f];
    if (q?.kind !== 'plane' || Math.abs(dot(q.a, a)) < 1 - 1e-6 || !on(a, o, g)) continue;
    if ([0, 0.5].every((u) => Math.abs(len(flatten(sub(put(e.at(u)), o), a)) - len(flatten(sub(put(e.at(0.25)), o), a))) < near)) spun[f] = 1;
  }
  for (const v of spun) faces += v;
  return { a, d: 2 * reach, long: hi - lo, faces };
}
