/**
 * 볼트 구멍 원(피치원) 찾기(571차. 572차부터 거기 들지 않은 구멍의 줄 · 격자도 lattice.ts로 — 순수, DOM 없음. 검사 워커와 투영도 워커가 함께 쓴다): 같은 규격 · 같은 쪽 · 같은 높이의 구멍이 한 원 위에 고른 간격으로 놓였는지 가린다. 제품 탭의 구멍 표 · CSV와
 * 투영도의 구멍 표가 이 답 하나를 적고, 투영도의 중심선(centers.ts)은 같은 원을 긋는다. 핀 · 보스(구멍이 아닌 온 바퀴 곡면)는 같은 규칙으로 찾아 그림에만 긋는다.
 *
 * - 근거: 원의 중심에 같은 바디의 다른 둥근 면(바깥 테두리 · 가운데 구멍 · 보스)의 축이 있으면 셋부터. 네모로 놓인 넷도 그때만이다(모터를 다는 네 구멍). 근거가 없으면 다섯부터이고,
 *   여섯이 가운데에 같은 구멍을 두른 것은 엇갈린 격자의 한 조각과 가를 수 없어 뺀다. 가운데가 같은 구멍이어도 그 축에 테두리나 보스가 더 있으면(둥근 플랜지) 그것이 근거다
 * - 빈 자리 · 벗어난 자리: 근거가 있고 간격에 맞는 것이 다섯 이상이면서 자리의 2/3 이상이면, 비어 있는 자리가 있거나 원 위의 구멍 하나가 간격에서 벗어나 있어도(위치를 정하는 구멍) 피치원이다
 *   빈 자리라고 할 데에 같은 구멍이 조금 어긋나 놓여 있으면 어느 쪽도 아니라 뺀다. 규격이 다른 구멍(위치 핀 구멍)이 그 자리에 있으면 빈 자리가 아니라 다른 구멍이 놓인 자리로 센다
 * - 격자: 셋 · 넷 · 여섯으로 나뉜 원은 격자 안에서도 나온다. 원에 들지 않은 같은 구멍이 원의 변이나 접선을 같은 간격으로 잇는 자리에 있으면 뺀다. 그 구멍이 크기가 같은 다른 피치원의 것이면(나란히 놓인 모터 자리) 두 원 모두 피치원이다.
 *   나란히 놓인 자리는 저마다 제 구멍을 지니고 서로 포개지지 않는다. 구멍을 나눠 쓰거나 포개진 원, 가운데의 것과 똑같은 것이 원의 구멍 사이만큼씩 비켜 둘레에 거듭 놓인 원은 규격 둘이 번갈아 놓인 격자의 한 조각이다(577차)
 * - 허용 값: 중심까지의 거리가 구멍마다 구멍 지름의 100분의 1 안에서 같고(좌표를 소수 둘째 자리로 적은 Ø3도 든다), 고른 자리에서 원을 따라서도 그만큼까지. 한 구멍은 한 원에만 든다(구멍이 많은 원 먼저)
 *
 * 셈은 근거마다 같은 규격 구멍까지의 거리를 한 번씩 재므로 (둥근 면의 수) × (같은 규격 구멍 수)에 비례한다. 좌표는 그물 좌표라 거울 · 확대한 자리도 같은 답이다
 */
import { type Axle, axles, Near, up } from './centers';
import { findHoles, type Hole, type HoleResult, type HoleShape } from './holes';
import { alike } from './holetable';
import { latticesOf, type LatticeShape, nearest, type P2 } from './lattice';

type V3 = [number, number, number];
export interface Round {
  /** 중심(구멍이 열린 높이)과 축 방향 · 반지름 */
  c: V3;
  a: V3;
  r: number;
  /** 고르게 나눈 자리의 수 */
  slots: number;
  /** 비어 있는 자리와, 규격이 다른 구멍이 놓인 자리의 수 */
  gaps: number;
  other: number;
  /** 간격에서 벗어난 것이 몇째인지(없으면 -1) */
  off: number;
  /** 원 위의 것들(a를 마주 보고 반시계 차례)과 그 구멍 번호(핀 · 보스면 빈 목록) */
  at: V3[];
  on: number[];
  /** 자리 허용 값 */
  tol: number;
}
/** 고른 간격으로 늘어선 줄 · 격자 하나(572차 — 규칙은 lattice.ts) */
export interface Array3 {
  shape: LatticeShape;
  /** 줄 수(격자는 적은 쪽)와 한 줄의 자리 수(줄마다 다르면 0), 줄을 따라 잰 간격과 줄 사이의 간격(한 줄이면 0) */
  rows: number;
  cols: number;
  a: number;
  b: number;
  /** 모두 몇인지, 비어 있는 자리와 규격이 다른 구멍이 놓인 자리의 수, 간격에서 벗어난 것이 있는지 */
  n: number;
  gaps: number;
  other: number;
  off: boolean;
  /** 구멍 번호(핀 · 보스면 빈 목록) */
  on: number[];
  /** 축 방향과, 한 직선 위에 이어진 것들: 고르게 맞춘 두 끝과 간격, 거기 놓인 것들의 자리 */
  axis: V3;
  strands: { from: V3; to: V3; step: number; at: V3[] }[];
  tol: number;
}
/** 피치원들과, 거기 들지 않은 것들의 줄 · 격자 */
export interface Patterns {
  rounds: Round[];
  arrays: Array3[];
}

const TURN = 2 * Math.PI;
const dot = (a: readonly number[], b: readonly number[]): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const cross = (a: readonly number[], b: readonly number[]): V3 => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
const along = (a: readonly number[], d: readonly number[], t: number): V3 => [a[0]! + d[0]! * t, a[1]! + d[1]! * t, a[2]! + d[2]! * t];
/** 값을 step의 배수에서 잰 나머지(가까운 쪽) */
const rest = (v: number, step: number): number => v - step * Math.round(v / step);

/** 구멍을 찾고(holes.ts) 그 피치원과 줄 · 격자까지 — 두 워커가 함께 쓰는 길 */
export function readHoles(s: HoleShape): HoleResult {
  const got = findHoles(s);
  if (got.holes.length < 3) return got;
  const { rounds, arrays } = holeRounds(got.holes, axles({ mesh: s, faces: s }, { faces: s.faceNames, edges: s.edgeNames }));
  return { ...got, ...(rounds.length && { rounds }), ...(arrays.length && { arrays }) };
}

/** 견줄 것 하나: 축 위의 점 · 보는 쪽 · 지름 · 두 쪽에서 다 보이는지(관통 구멍) */
interface Item {
  p: V3;
  a: V3;
  d: number;
  both: boolean;
}
/** 같은 규격 · 같은 쪽 · 같은 높이로 묶은 것들(번호) */
interface Group {
  of: number;
  a: V3;
  h: number;
  list: number[];
}

/** 구멍들의 피치원과 줄 · 격자. hubs는 같은 바디의 축들 */
export function holeRounds(holes: readonly Hole[], hubs: readonly Axle[]): Patterns {
  /** 지름 칸 → 규격마다의 첫 구멍(거의 같은 지름은 이웃 칸까지 셋만 보면 나온다 — holetable.ts와 같다) */
  const cells = new Map<number, number[]>();
  const items = holes.map((x): Item => {
    const [p, q] = x.mouths;
    // 두 끝이 같은 관통 구멍은 어느 쪽부터 찾았든 한 방향으로
    if (!q || Math.abs(p!.d - q.d) > 1e-5 * p!.d) return { p: p!.at, a: x.out, d: x.d, both: x.through };
    const a = up(x.out);
    return { p: dot(p!.at, a) >= dot(q.at, a) ? p!.at : q.at, a, d: x.d, both: x.through };
  });
  const kinds = holes.map((x, i) => {
    const cell = Math.floor(Math.log(x.d) / 2e-5);
    for (const c of [cell, cell - 1, cell + 1]) {
      const k = cells.get(c)?.find((j) => alike(holes[j]!, x));
      if (k !== undefined) return k;
    }
    cells.set(cell, [...(cells.get(cell) ?? []), i]);
    return i;
  });
  return roundsOf(items, kinds, hubs, true);
}
/** 구멍이 아닌 온 바퀴 곡면(핀 · 보스, 닫히지 않은 껍데기의 구멍)의 피치원과 줄 · 격자 */
export function pinRounds(holes: readonly Hole[], hubs: readonly Axle[]): Patterns {
  const taken = new Set(holes.flatMap((x) => x.faces));
  const pins = hubs.filter((x) => x.a && x.whole && !x.faces.some((f) => taken.has(f)));
  return roundsOf(pins.map((x) => ({ p: along(x.o, x.a!, x.hi), a: x.a!, d: 2 * x.r, both: false })), pins.map((x) => x.kind), hubs, false);
}

function roundsOf(items: readonly Item[], kinds: readonly number[], hubs: readonly Axle[], numbered: boolean): Patterns {
  const out: Patterns = { rounds: [], arrays: [] };
  if (items.length < 3) return out;
  const base = items[0]!.p;
  const size = items.reduce((m, { p }) => Math.max(m, Math.hypot(p[0] - base[0], p[1] - base[1], p[2] - base[2])), 0);
  const groups: Group[] = [];
  const table = new Map<number, Near<Group>>();
  items.forEach(({ p, a, d }, i) => {
    const h = dot(along(p, base, -1), a);
    let at = table.get(kinds[i]!);
    if (!at) table.set(kinds[i]!, (at = new Near(Math.max(d, size * 2e-3))));
    const [x, y] = [h + size * (0.61 * a[0] + 0.29 * a[1]), size * (a[2] - 0.37 * a[0] + 0.43 * a[1])];
    const g = at.find(x, y, (q) => Math.hypot(...cross(q.a, a)) < 1e-4 && dot(q.a, a) > 0 && Math.abs(q.h - h) <= d / 10);
    if (g) g.list.push(i);
    else at.add(x, y, (groups.push({ of: i, a, h, list: [i] }), groups[groups.length - 1]!));
  });
  for (const { of, a, list } of groups) {
    if (list.length < 3) continue;
    const { d, both } = items[of]!;
    const x = Math.abs(a[0]) < 0.6 ? cross(a, [1, 0, 0]) : cross(a, [0, 1, 0]);
    const u = x.map((v) => v / Math.hypot(...x)) as V3;
    const w = cross(a, u);
    const flat = (p: V3): P2 => {
      const q = along(p, base, -1);
      return [dot(q, u), dot(q, w)];
    };
    const tol = d / 200;
    const centers = hubs.flatMap((q) => (q.a && Math.hypot(...cross(q.a, a)) < 1e-4 ? [{ p: flat(q.o), kind: q.kind }] : []));
    const h = dot(along(items[of]!.p, base, -1), a);
    const back = ([s, t]: P2): V3 => along(along(along(base, a, h), u, s), w, t);
    const points = list.map((i) => flat(items[i]!.p));
    /** 규격이 다른 구멍 가운데 이 구멍들과 같은 쪽에서 보이는 것 */
    const others = numbered ? items.flatMap((x, i) => (kinds[i] !== kinds[of] && Math.hypot(...cross(x.a, a)) < 1e-4 && (both || x.both || dot(x.a, a) > 0) ? [{ p: flat(x.p), d: x.d }] : [])) : [];
    const said = new Set<number>();
    for (const q of ringsOf(points, d, tol, centers)) {
      // 빈 자리에 놓인 것(같은 규격이면 filled가 뺐다)
      const other = q.gaps ? slotsOf(q, points).filter((s) => others.some(({ p, d }) => Math.hypot(p[0] - s[0], p[1] - s[1]) < d / 2)).length : 0;
      for (const i of q.on) said.add(i);
      out.rounds.push({ c: back(q.c), a, r: q.r, slots: q.m, gaps: q.gaps - other, other, off: q.off, at: q.on.map((i) => items[list[i]!]!.p), on: numbered ? q.on.map((i) => list[i]!) : [], tol });
    }
    for (const { on, strands, ...x } of latticesOf(points, d, tol, said, others))
      out.arrays.push({ ...x, n: on.length, on: numbered ? on.map((i) => list[i]!) : [], axis: a, strands: strands.map((s) => ({ from: back(s.from), to: back(s.to), step: s.step, at: s.on.map((i) => items[list[i]!]!.p) })), tol });
  }
  return out;
}

interface Ring {
  c: P2;
  r: number;
  /** 나눈 자리 수, 빈 자리 수, 벗어난 것이 몇째인지 */
  m: number;
  gaps: number;
  off: number;
  /** 각 차례 */
  on: number[];
}
/** 한 평면 위의 같은 것들에서 고르게 놓인 원들. hubs는 근거가 되는 중심들과, 축의 곡면이 모두 같은 것끼리의 번호 */
function ringsOf(P: readonly P2[], d: number, tol: number, hubs: readonly { p: P2; kind: number }[]): Ring[] {
  const n = P.length;
  const table = new Near<number>(d / 4);
  P.forEach((p, i) => table.add(p[0], p[1], i));
  const find = (p: P2, slack: number): number | undefined => table.find(p[0], p[1], (i) => Math.hypot(P[i]![0] - p[0], P[i]![1] - p[1]) <= slack);
  const all: Ring[] = [];
  /** 가운데의 것까지 거듭 놓여 격자의 한 조각인 원 */
  const piece = new Set<Ring>();
  const far = new Float64Array(n);
  const count = new Int32Array(2 * n + 4);
  const [px, py] = [Float64Array.from(P, (p) => p[0]), Float64Array.from(P, (p) => p[1])];
  /** 구멍마다 거리의 칸 */
  const slot = new Int32Array(n);
  const own = hubs.map((h) => find(h.p, tol) !== undefined);
  const seats = new Near<number>(d / 4);
  hubs.forEach(({ p }, k) => seats.add(p[0], p[1], k));
  const twin = new Map<number, number>();
  hubs.forEach(({ kind }, k) => own[k] && twin.set(kind, (twin.get(kind) ?? 0) + 1));
  for (const [k, { p: c, kind }] of hubs.entries()) {
    // 같은 구멍 자신은 근거가 아니다. 그 구멍의 축에만 곡면이 더 있으면(바깥 테두리 · 보스) 그것이 근거다
    if (own[k] && twin.get(kind)! > 1) continue;
    let most = 0;
    for (let i = 0; i < n; i++) {
      const x = px[i]! - c[0];
      const y = py[i]! - c[1];
      const r = (far[i] = Math.sqrt(x * x + y * y));
      if (r > most) most = r;
    }
    // 거리가 비슷한 것이 셋이 안 되는 칸은 차례를 세우지 않고 버린다
    const cell = Math.max(tol * 4, most / (2 * n));
    count.fill(0);
    for (let i = 0; i < n; i++) count[(slot[i] = Math.floor(far[i]! / cell) + 1)]!++;
    // 칸마다 먼저 놓고 그 안에서만 차례를 세운다: 거의 다 놓인 차례라 견줄 것이 적다. 한 칸에 몰렸으면 통째로
    let [size, full] = [0, 0];
    for (let k = 1, last = 0; k < count.length; k++) {
      const own = count[k]!;
      const keep = own && last + own + (count[k + 1] ?? 0) >= 3;
      last = own;
      full = Math.max(full, own);
      count[k] = keep ? size : -1;
      if (keep) size += own;
    }
    const some = new Array<number>(size);
    for (let i = 0; i < n; i++) if (count[slot[i]!]! >= 0) some[count[slot[i]!]!++] = i;
    if (full > 64) some.sort((a, b) => far[a]! - far[b]! || a - b);
    else
      for (let k = 1; k < size; k++) {
        const i = some[k]!;
        const r = far[i]!;
        let s = k;
        for (; s > 0 && far[some[s - 1]!]! > r; s--) some[s] = some[s - 1]!;
        some[s] = i;
      }
    for (let i = 0, j = 0; i < some.length; i = j) {
      for (j = i + 1; j < some.length && far[some[j]!]! - far[some[i]!]! <= 2 * tol; j++);
      const got = j - i < 3 || uneven(px, py, some, i, j - i, c, far[some[i]!]!, tol) ? null : spread(P, some.slice(i, j), c, tol);
      if (!got) continue;
      const fit = got.on.length - Number(got.off >= 0);
      if (fit === got.m && got.off < 0 ? true : fit >= 5 && fit * 3 >= got.m * 2) {
        all.push(got);
        if (repeats(got, P, (p) => seats.find(p[0], p[1], (i) => hubs[i]!.kind === kind && Math.hypot(hubs[i]!.p[0] - p[0], hubs[i]!.p[1] - p[1]) <= 6 * tol) !== undefined)) piece.add(got);
      }
    }
  }
  const based = all.length;
  for (const x of walks(P, tol, find)) if (!all.slice(0, based).some((q) => Math.hypot(q.c[0] - x.c[0], q.c[1] - x.c[1]) <= 2 * tol && Math.abs(q.r - x.r) <= 2 * tol)) all.push(x);
  // 구멍 → 그것이 든 원들
  const of = new Map<number, Ring[]>();
  for (const q of all)
    for (const i of q.on) {
      const had = of.get(i);
      if (had) had.push(q);
      else of.set(i, [q]);
    }
  /** 크기와 나눔이 같은 다른 원과 구멍을 나눠 쓰는 원들 */
  const shared = new Set(all.filter((q) => q.on.some((i) => of.get(i)!.some((x) => x !== q && twins(x, q, tol)))));
  const good = all.filter((q) => !piece.has(q) && !(q.gaps && filled(q, P, d)) && !woven(q, P, d, tol, find, of, shared));
  good.sort((a, b) => b.on.length - a.on.length || a.r - b.r || a.c[0] - b.c[0] || a.c[1] - b.c[1]);
  const used = new Set<number>();
  return good.filter((q) => {
    if (q.on.some((i) => used.has(i))) return false;
    for (const i of q.on) used.add(i);
    return true;
  });
}

/** 고르지 않은 것을 먼저 거르는 자리(한 묶음에 이만큼까지) */
const FEW = 32;
const turns = new Float64Array(FEW);
/**
 * ids의 from째부터 n개(중심 c에서 거리 r)가 고른 간격일 수 없는지(578차). 격자에서는 둥근 면마다 거리가 같은 것들이 수백 묶음 나오고 거의 모두 고르지 않은데, 그것마다 spread를 부르면 구멍이 수천 개일 때 십 초가 넘는다.
 * spread가 해 볼 자리 수마다 처음 셋에서 재어, 옮겨 맞출 수 있는 만큼(허용 값의 두 배)을 더해도 벗어나는 것이 둘 나오면 그 자리 수는 아니다. 모두 아니면 참이고, 확실하지 않으면 거짓이라 spread가 가른다
 */
function uneven(px: Float64Array, py: Float64Array, ids: readonly number[], from: number, n: number, c: P2, r: number, tol: number): boolean {
  if (n > FEW) return false;
  for (let k = 0; k < n; k++) {
    const i = ids[from + k]!;
    const v = Math.atan2(py[i]! - c[1], px[i]! - c[0]);
    let s = k;
    for (; s > 0 && turns[s - 1]! > v; s--) turns[s] = turns[s - 1]!;
    turns[s] = v;
  }
  const slack = ((2 * tol) / r) * (1 + 1e-6);
  const far = 3 * slack + 1e-9;
  /** 자리가 m이면 벗어난 것이 늘 둘 넘게 나오는지 */
  const lost = (m: number): boolean => {
    if (m < 3 || m > 1.5 * n + 1) return true;
    const step = TURN / m;
    if (step < 7 * slack) return false;
    for (let s = 0; s < 3; s++) {
      let out = 0;
      for (let i = 0; i < n && out < 2; i++) {
        const v = turns[i]! - turns[s]!;
        if (Math.abs(v - step * Math.round(v / step)) > far) out++;
      }
      if (out < 2) return false;
    }
    return true;
  };
  // 셋과 넷은 모두 제자리에 있을 때만 받는다
  if (!lost(n)) return false;
  if (n < 5) return true;
  if (!lost(n - 1) || !lost(n + 1)) return false;
  // 가장 좁은 세 틈에서 읽은 자리 수
  let [a, b, d] = [Infinity, Infinity, Infinity];
  for (let k = 0; k < n; k++) {
    const g = (k + 1 < n ? turns[k + 1]! : turns[0]! + TURN) - turns[k]!;
    if (g < a) [a, b, d] = [g, a, b];
    else if (g < b) [b, d] = [g, b];
    else if (g < d) d = g;
  }
  return lost(Math.round(TURN / a)) && lost(Math.round(TURN / b)) && lost(Math.round(TURN / d));
}

/** 중심 c에서 거리가 같은 것들(ids)이 고른 간격인지: 자리 수는 모두 찬 것과, 가장 좁은 세 틈(하나가 벗어나도 틈 둘만 어긋난다)에서 */
function spread(P: readonly P2[], ids: readonly number[], c: P2, tol: number): Ring | null {
  const n = ids.length;
  const turn = ids.map((i) => ({ i, t: Math.atan2(P[i]![1] - c[1], P[i]![0] - c[0]) })).sort((a, b) => a.t - b.t);
  const r = ids.reduce((s, i) => s + Math.hypot(P[i]![0] - c[0], P[i]![1] - c[1]), 0) / n;
  const slack = (2 * tol) / r;
  const gaps = turn.map(({ t }, i) => (turn[i + 1]?.t ?? turn[0]!.t + TURN) - t);
  const least = [Infinity, Infinity, Infinity];
  for (const g of gaps) if (g < least[2]!) least.splice(least.findIndex((v) => g < v), 0, g), least.pop();
  let best: Ring | null = null;
  let score = Infinity;
  for (const m of new Set([n, n - 1, n + 1, ...least.map((g) => Math.round(TURN / g))])) {
    const step = TURN / m;
    if (m < 3 || m > 1.5 * n + 1 || slack * 4 > step) continue;
    for (const { t: from } of turn.slice(0, 3)) {
      const near = turn.flatMap(({ t }) => (Math.abs(rest(t - from, step)) <= 2 * slack ? [rest(t - from, step)] : []));
      const shift = from + near.reduce((s, v) => s + v, 0) / near.length;
      const out = turn.flatMap(({ t }, i) => (Math.abs(rest(t - shift, step)) <= slack ? [] : [i]));
      if (out.length > 1) continue;
      const slot = (i: number): number => ((Math.round((turn[i]!.t - shift) / step) % m) + m) % m;
      const full = new Set(turn.flatMap((_, i) => (out[0] === i ? [] : [slot(i)])));
      // 벗어난 것이 빈 자리 곁이면 그 자리의 것이다
      const empty = m - full.size - (out.length && !full.has(slot(out[0]!)) ? 1 : 0);
      if (out.length + empty >= score) continue;
      score = out.length + empty;
      best = { c, r, m, gaps: empty, off: out[0] ?? -1, on: turn.map((x) => x.i) };
    }
  }
  return best;
}

/** 근거 없이 스스로 닫히는 원들: 가까운 이웃 여섯 가운데 거리가 같은 둘에서 자리 수를 읽어 원을 따라 걷는다. 다섯부터 */
function walks(P: readonly P2[], tol: number, find: (p: P2, slack: number) => number | undefined): Ring[] {
  const n = P.length;
  if (n < 5) return [];
  const out: Ring[] = [];
  /** 구멍마다 그것이 든 원들의 구멍 */
  const known: Set<number>[][] = P.map(() => []);
  nearest(P, 6, (i, near) => {
    const [px, py] = P[i]!;
    near.forEach(({ j, l }, s) => {
      for (const { j: q, l: l2 } of near.slice(s + 1)) {
        if (l2 - l > 2 * tol) break;
        const [a, b]: [P2, P2] = [[P[j]![0] - px, P[j]![1] - py], [P[q]![0] - px, P[q]![1] - py]];
        // 원의 안쪽을 왼쪽에 두고 걷게
        const [from, to] = a[0] * b[1] - a[1] * b[0] > 0 ? [q, j] : [j, q];
        const bend = Math.PI - Math.acos(Math.max(-1, Math.min(1, (a[0] * b[0] + a[1] * b[1]) / (l * l2))));
        const m = Math.round(TURN / bend);
        // 이미 찾은 원 안에서 하나 걸러 고른 것(열둘 가운데 여섯)은 그 원이다
        if (!(m >= 5 && m <= n) || known[i]!.some((x) => x.has(j) && x.has(q))) continue;
        const on = [from, i, to];
        const [cos, sin] = [Math.cos(TURN / m), Math.sin(TURN / m)];
        for (let g: number | undefined = 0; on.length < m && g !== undefined; ) {
          const [e, f] = [P[on[on.length - 2]!]!, P[on[on.length - 1]!]!];
          const [vx, vy] = [f[0] - e[0], f[1] - e[1]];
          g = find([f[0] + vx * cos - vy * sin, f[1] + vx * sin + vy * cos], 6 * tol);
          if (g !== undefined) on.push(g);
        }
        if (on.length < m || new Set(on).size < m) continue;
        const c = [0, 1].map((x) => on.reduce((v, w) => v + P[w]![x]!, 0) / m) as P2;
        const r = on.map((w) => Math.hypot(P[w]![0] - c[0], P[w]![1] - c[1]));
        const got = r.reduce((v, w) => Math.max(v, w), 0) - r.reduce((v, w) => Math.min(v, w), Infinity) <= 2 * tol ? spread(P, on, c, tol) : null;
        if (!got || got.m !== m || got.gaps || got.off >= 0) continue;
        const mine = new Set(on);
        for (const w of on) known[w]!.push(mine);
        out.push(got);
      }
    });
  });
  // 한 구멍이 두 원에 들면 원이 아니라 벌집이나 격자의 무늬다. 같은 원 위에 같은 구멍이 더 있으면 빈 자리가 있거나 벗어난 것이 있는 원이라 근거가 있어야 한다
  return out.filter((q) => q.on.every((i) => known[i]!.length === 1) && !(q.m === 6 && find(q.c, 2 * tol) !== undefined) && P.reduce((k, p) => k + Number(Math.abs(Math.hypot(p[0] - q.c[0], p[1] - q.c[1]) - q.r) <= 2 * tol), 0) === q.m);
}

/** 고르게 나눈 자리들. 첫 자리는 벗어나지 않은 것에서 */
function slotsOf(q: Ring, P: readonly P2[]): P2[] {
  const from = P[q.on[q.off === 0 ? 1 : 0]!]!;
  const start = Math.atan2(from[1] - q.c[1], from[0] - q.c[0]);
  return Array.from({ length: q.m }, (_, k): P2 => [q.c[0] + q.r * Math.cos(start + (TURN * k) / q.m), q.c[1] + q.r * Math.sin(start + (TURN * k) / q.m)]);
}
/** 빈 자리라고 할 데에 같은 구멍이 허용 값보다 조금 어긋나 놓여 있는지: 빈 자리도 고른 자리도 아니라 피치원이라 하지 않는다 */
function filled(q: Ring, P: readonly P2[], d: number): boolean {
  const mine = new Set(q.on);
  const slots = slotsOf(q, P);
  return P.some((p, i) => !mine.has(i) && slots.some((s) => Math.hypot(p[0] - s[0], p[1] - s[1]) < d));
}

/** 크기와 나눔이 같은 두 원 */
const twins = (p: Ring, q: Ring, tol: number): boolean => p.m === q.m && Math.abs(p.r - q.r) <= 2 * tol;
/** 원의 구멍 하나를 다른 구멍으로 옮기는 만큼(또는 그 절반) 가운데를 옮긴 자리의 절반 넘게에 가운데와 똑같은 것이 있는지(자리는 넷이면 넷, 셋 · 여섯이면 여섯): 규격이 번갈아 놓인 격자다 */
function repeats(q: Ring, P: readonly P2[], hub: (p: P2) => boolean): boolean {
  if (q.gaps || q.off >= 0 || (q.m !== 3 && q.m !== 4 && q.m !== 6)) return false;
  const skip = q.m === 6 ? 2 : 1;
  const ways = q.on.map((i, k): P2 => {
    const [a, b] = [P[i]!, P[q.on[(k + skip) % q.m]!]!];
    return [b[0] - a[0], b[1] - a[1]];
  });
  if (q.m === 3) ways.push(...ways.map(([x, y]): P2 => [-x, -y]));
  return [1, 2].some((k) => ways.filter(([x, y]) => hub([q.c[0] + x / k, q.c[1] + y / k])).length * 2 > ways.length);
}

/** 격자의 한 조각인지: 원에 들지 않은 같은 구멍이 변(넷이면 접선도)을 같은 간격으로 잇는 자리에 있다 */
function woven(q: Ring, P: readonly P2[], d: number, tol: number, find: (p: P2, slack: number) => number | undefined, of: ReadonlyMap<number, Ring[]>, shared: ReadonlySet<Ring>): boolean {
  if (q.m !== 3 && q.m !== 4 && q.m !== 6) return false;
  const mine = new Set(q.on);
  /** 크기가 같은 이웃한 피치원의 구멍은 치지 않는다. 이웃한 자리는 저마다 제 구멍을 지니고, 두 다각형이 포개지지 않게 떨어져 있다 */
  const apart = 2 * q.r * Math.cos(Math.PI / q.m) - 6 * tol;
  const beside = (i: number): boolean => !!of.get(i)?.some((x) => twins(x, q, tol) && !shared.has(x) && !x.on.some((j) => mine.has(j)) && Math.hypot(x.c[0] - q.c[0], x.c[1] - q.c[1]) >= apart);
  const hit = (p: P2): boolean => {
    const i = find(p, 6 * tol);
    return i !== undefined && !mine.has(i) && !beside(i);
  };
  const side = 2 * q.r * Math.sin(Math.PI / q.m);
  return q.on.some((i, s) => {
    if (s === q.off) return false;
    const p = P[i]!;
    const [ux, uy] = [(p[0] - q.c[0]) / q.r, (p[1] - q.c[1]) / q.r];
    // 변의 방향은 접선에서 ± 180° / 자리 수만큼 안쪽
    const ways = [1, -1].map((g): [P2, number] => {
      const t = Math.PI / q.m;
      return [[-g * uy * Math.cos(t) - ux * Math.sin(t), g * ux * Math.cos(t) - uy * Math.sin(t)], side];
    });
    if (q.m === 4) ways.push([[-uy, ux], q.r]);
    // 벌집은 한 변을 곧게 늘이면 두 변만큼 건너 다시 이어진다
    if (q.m === 6 && ways.some(([w]) => [2 * side, -2 * side].some((g) => hit([p[0] + w[0] * g, p[1] + w[1] * g])))) return true;
    // 엇갈린 격자의 둘째 고리: 첫째 고리는 중심 쪽에서 30도 비켜난 데 있다
    if (q.m === 6) for (const g of [0.5, -0.5]) ways.push([[-ux * Math.cos(Math.PI / 6) + g * uy, -uy * Math.cos(Math.PI / 6) - g * ux], q.r / Math.sqrt(3)]);
    return ways.some(([w, l]) => {
      for (let k = 1; k === 1 || l / k > d * 0.99; k++) for (const g of [l / k, -l / k]) if (hit([p[0] + w[0] * g, p[1] + w[1] * g])) return true;
      return false;
    });
  });
}
