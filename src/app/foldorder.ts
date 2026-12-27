/**
 * 판금을 절곡기에서 접는 차례의 셈(607차 — 순수, DOM 없음. 워커 fold.worker.ts): 펼친 판(sheetmetal.ts의 조각과 이음)을 굽힘 하나씩 접어 가며, 그때마다의 모양이 펀치 · 램 · 다이 · 받침 · 이미 접은 데에
 * 닿는지를 접는 동안 내내 본다. 닿지 않는 차례 가운데 뒤집고 돌리는 횟수가 가장 적은 것을 찾고, 없으면 어느 굽힘이 왜 안 되는지 말한다. 길이는 모두 mm이다.
 *
 * - 자리: 가로 Y는 앞뒤(앞이 +), 세로 Z는 위, X는 굽힘선을 따라간다. 다이의 두 어깨가 Z = 0이고 판은 그 위에 놓인다. 각 φ까지 접으면 두 쪽이 φ ÷ 2씩 올라오고, 판의 바깥쪽이 두 어깨를 지난다(공기 굽힘).
 *   펀치의 끝은 굽힘의 안쪽 바닥에 닿아 있다. 두 어깨를 넘어 떨어진 거리는 판을 따라 잰 것이라, 접을수록 날개의 끝이 어깨 쪽으로 끌려온다
 * - 펀치와 다이는 굽힘선의 두 끝까지만 놓는다(토막 공구). 끝 날개의 접은 변에 걸리면 두 끝에서 V 폭의 반까지는 짧게 놓아 본다. 램과 받침은 끝없이 길다
 * - 닿는지는 판의 조각(볼록한 판)을 X로 잘라 옆에서 본 볼록한 그림끼리 잰다. 걸음은 남은 틈을 움직이는 빠르기로 나눈 만큼이라 지나가다 닿는 것을 건너뛰지 않는다. 공구와 CLEAR보다 가까우면 닿는 것이다
 * - 판끼리는 X가 겹치는 데서만 만난다. 옆에서 본 그림이 겹치면 X를 1 mm까지 나눠 다시 본다
 * - 같은 조각에 한 줄로 붙은 같은 굽힘은 한 번에 접는다
 * - 차례: 굽힘(묶음)이 ALL개까지는 접힌 것의 모임마다 모두 대어 본다. 그보다 많으면 걸음마다 값이 싼 WIDE개만 남기고, 모두 대어 보지 않았다고 말한다
 * - 셈하지 않는 것: 튕겨 돌아오는 각, 기계의 휨, 판을 넣고 빼는 길, 백게이지의 손가락이 닿는지
 * 하는 일의 양: 모임의 수(많아야 2의 ALL제곱) × 남은 굽힘 × 두 방향 × (판의 조각 × 공구 토막)
 */
import { cutEars } from '../manyholes';
import type { P2, Seg } from './outline';
import { along, seatAt, seatsOf, type SheetJoin, type SheetPlan } from './sheetflat';

export type V3 = [number, number, number];
/** 절곡기와 공구(mm · 도) */
export interface Brake {
  /** V 홈의 폭 ÷ 두께 */
  vee: number;
  /** 거위목은 앞쪽이 back만큼 물러나 있다 */
  punch: 'straight' | 'goose';
  /** 펀치와 V 홈의 끝 각 */
  tip: number;
  /** 펀치의 끝에서 램까지 · 몸통의 두께 · 물러난 깊이 */
  high: number;
  body: number;
  back: number;
  /** 다이의 폭(V 홈이 더 넓으면 그보다 10 넓게)과 높이 */
  dieWide: number;
  dieHigh: number;
  /** 램과 받침의 앞뒤 폭 */
  beam: number;
  /** 접을 수 있는 가장 긴 길이 */
  long: number;
}
/**
 * 접지 못하는 까닭: tip 끝 각보다 뾰족하게 접음, round 안쪽 반지름이 V 폭에 견줘 큼, long 기계보다 김, short 두 어깨에 얹히지 않음,
 * punch · ram · die · bed · sheet 접는 동안 판이 거기에 닿음
 */
export type Stuck = 'tip' | 'round' | 'long' | 'short' | 'punch' | 'ram' | 'die' | 'bed' | 'sheet';
export interface Why {
  why: Stuck;
  /** 닿은 데: 어느 굽힘으로 접은(아직이면 접을) 날개인지. 없으면 −1(가운데 판) */
  bend?: number;
  /** 닿을 때까지 접은 각(도) */
  at?: number;
  /** 있는 것과 있어야 하는 것(mm · 도) */
  has?: number;
  need?: number;
}
export interface Fold {
  /** 한 번에 접는 굽힘들(판의 굽힘 번호) */
  bends: number[];
  up: boolean;
  /** 앞에 놓이는 쪽: 1이면 이음에서 뒤에 붙은 쪽 */
  front: 1 | -1;
  /** 앞 걸음에서 뒤집는지(over 앞뒤로 · side 좌우로)와, 위에서 보아 돌리는 각(도, 시계 반대쪽이 +) */
  flip: 'over' | 'side' | null;
  turn: number;
  /** 굽힘선에서 뒤쪽에 댄 변까지(접기 전). 댈 곧은 변이 없으면 null. low면 아래로 접은 날개라 손가락을 다이의 윗면보다 낮춰 댄다 */
  gauge: number | null;
  low: boolean;
  /** 댄 변에서 접은 뒤의 바깥 모까지 */
  outer: number | null;
  /** 굽힘선의 두 끝(X)과, 펀치를 놓는 두 끝 */
  line: P2;
  tool: P2;
  /** 재료 위를 지나는 길이 */
  long: number;
  /** 두 어깨 가운데 한쪽이라도 받치지 않는 길이 */
  bare: number;
  /** V 홈의 두 어깨 안에 드는 구멍의 수와, 그 가장 가까운 거리(굽힘선에서) */
  holes: number;
  hole: number;
  stuck: Why | null;
}
export interface FoldAnswer {
  /** 접는 차례. 끝까지 접지 못하면 접을 수 있는 데까지 */
  steps: Fold[];
  /** 끝까지 접었다 */
  done: boolean;
  /** 모든 차례를 대어 봤다. tried는 대어 본 (모양 × 굽힘)의 수 */
  all: boolean;
  tried: number;
  /** 접지 못한 굽힘: steps의 다음에 접어 본 걸음(stuck이 까닭)과, 대어 본 어느 모양에서도 안 되는지 */
  left: (Fold & { never: boolean })[];
}

/** 공구와 이보다 가까우면 닿는 것으로 친다(mm) */
export const CLEAR = 0.5;
/** 판끼리, 그리고 접는 굽힘의 두 쪽이 공구와 이만큼 겹쳐도 봐준다: 맞닿은 것이다 */
const TOUCH = 0.05;
/** 한 걸음에 움직여도 되는 거리 */
const CREEP = 0.25;
/** 이만큼은 모두 대어 본다. 더 많으면 걸음마다 남기는 모양의 수 */
const ALL = 10;
const WIDE = 48;
/** 백게이지에 댈 곧은 변의 가장 짧은 길이: 0.25 in(OSH Cut의 판금 설계 규칙) */
const FLAT = 6.35;
const DEG = Math.PI / 180;
/** 띠를 이 각마다 나눈다 */
const FACET = 15 * DEG;
/** 곡선을 꺾은선으로 볼 때 벗어나도 되는 거리 */
const SAG = 0.05;
const FAR = 5000;

const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const mix = (a: V3, i: number, b: V3, j: number): V3 => [a[0] * i + b[0] * j, a[1] * i + b[1] * j, a[2] * i + b[2] * j];
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];

// ───────────────────────── 판 ─────────────────────────

/** 판의 볼록한 조각: 조각의 좌표(띠는 가로가 각)와, 변마다 진짜 가장자리인지 */
interface Tile {
  part: number;
  pts: P2[];
  rim: boolean[];
}
/** 조각이 어디에 붙었는지: 부모와 그 이음(뿌리는 없음). 띠면 들어온 쪽의 가로 자리와 나가는 쪽의 것 */
interface Link {
  from: number;
  join: SheetJoin | null;
  x0: number;
  x1: number;
}
/** 한 번에 접는 묶음. 각은 라디안, wide는 펼친 길이 */
interface Group {
  bends: number[];
  parts: number[];
  up: boolean;
  angle: number;
  r: number;
  wide: number;
  /** 조각마다 이 굽힘을 지나 뒤에 붙었는지 */
  past: Uint8Array;
  /** 펼친 판에서 뒤에 붙은 쪽 */
  out: P2;
  /** 구멍마다 굽힘선에서 가장 가까운 거리(펼친 판에서, 굽힘선과 가로가 겹치는 것만) */
  holes: number[];
}
export interface Sheet {
  t: number;
  root: number;
  tiles: Tile[];
  groups: Group[];
  links: Link[];
  /** 놓는 차례(부모가 먼저) */
  order: number[];
  /** 조각마다 굽힘의 번호(평평하면 −1)와, 가장 가까운 굽힘 */
  parts: readonly number[];
  own: number[];
  bends: SheetPlan['bends'];
  widths: number[];
}
/** 공간의 틀: 조각의 점 (x, y)와 보이는 면에서 잰 높이. 띠는 이음선의 세로 0에 놓인 틀이다 */
interface Frame {
  o: V3;
  x: V3;
  y: V3;
  n: V3;
}

const areaOf = (l: readonly P2[]): number => l.reduce((n, p, i) => n + p[0] * l[(i + 1) % l.length]![1] - p[1] * l[(i + 1) % l.length]![0], 0) / 2;
const least = (l: readonly number[]): number => l.reduce((m, v) => Math.min(m, v), Infinity);
const most = (l: readonly number[]): number => l.reduce((m, v) => Math.max(m, v), -Infinity);

/** 이음에서 자식의 가로축이 부모의 좌표에서 놓인 쪽(코사인 · 사인) */
const twist = ({ u, v }: SheetJoin): P2 => [u[0] * v[0] + u[1] * v[1], v[0] * u[1] - v[1] * u[0]];

/** 펼친 판 → 접을 판. k는 장면의 길이를 mm로, wide는 굽힘마다의 펼친 길이(장면 단위) */
export function sheetOf(plan: SheetPlan, wide: (bend: number) => number, k: number): Sheet {
  const strip = plan.parts.map((b) => b >= 0);
  const go = (p: readonly number[], on: number): P2 => [strip[on]! ? p[0]! : p[0]! * k, p[1]! * k];
  const bends = plan.bends.map((b) => ({ ...b, r: b.r * k, runs: b.runs.map((q): P2 => [q[0] * k, q[1] * k]) }));
  const widths = bends.map((_, i) => wide(i) * k);
  const joins = plan.joins.map((j): SheetJoin => ({ ...j, a: go(j.a, j.from), b: go(j.b, j.to) }));

  // ── 조각마다의 고리: 바깥이 먼저 ──
  const rings = plan.skins.map((loops, part) =>
    loops
      .map((l) => {
        const [pts, rim]: [P2[], boolean[]] = [[], []];
        for (const { seg, seam } of l)
          for (const p of polyline(seg, k).slice(0, -1)) {
            pts.push(go(p, part));
            rim.push(!seam);
          }
        return { pts, rim };
      })
      .sort((p, q) => Math.abs(areaOf(q.pts)) - Math.abs(areaOf(p.pts))),
  );
  const tiles = rings.flatMap((l, part) => (l.length ? cut(l, part, strip[part]!) : []));

  // ── 가장 넓은 평평한 조각에서 번져 나간다 ──
  const size = rings.map((l, i) => (strip[i]! || !l[0] ? -1 : Math.abs(areaOf(l[0].pts))));
  const root = size.reduce((m, v, i) => (v > size[m]! ? i : m), 0);
  const near = plan.parts.map((): SheetJoin[] => []);
  for (const j of joins) {
    near[j.from]!.push(j);
    near[j.to]!.push({ from: j.to, to: j.from, a: j.b, u: j.v, b: j.a, v: j.u });
  }
  const links = plan.parts.map((): Link => ({ from: -1, join: null, x0: 0, x1: 0 }));
  const order = [root];
  const seen = new Set(order);
  for (const n of order)
    for (const j of near[n]!) {
      if (seen.has(j.to)) continue;
      seen.add(j.to);
      order.push(j.to);
      let [x0, x1] = [0, 0];
      if (strip[j.to]!) {
        const { mid, angle } = bends[plan.parts[j.to]!]!;
        const s = j.b[0] < mid ? 1 : -1;
        [x0, x1] = [mid - (s * angle) / 2, mid + (s * angle) / 2];
      }
      links[j.to] = { from: n, join: j, x0, x1 };
    }
  const own = plan.parts.map((_, i) => {
    for (let p = i; p >= 0; p = links[p]!.from) if (strip[p]!) return plan.parts[p]!;
    return -1;
  });

  // ── 펼친 자리(구멍과 뒤쪽 방향) ──
  const seats = seatsOf({ parts: plan.parts, joins: order.flatMap((n) => links[n]!.join ?? []), bends }, (b) => widths[b]!);
  const holes = plan.loops.slice(1).map((l) => l.flatMap(({ seg, on }) => along(seg, Math.PI / 90).map((p) => seatAt(seats[on]!, go(p, on)))));

  // ── 한 줄에 놓인 같은 굽힘을 묶는다 ──
  const groups: Group[] = [];
  const lines: { from: number; d: P2; off: number }[] = [];
  for (const part of order) {
    const no = plan.parts[part]!;
    if (no < 0) continue;
    const { from, x0, x1 } = links[part]!;
    const b = bends[no]!;
    const s = seats[part]!;
    const sign = Math.sign(x1 - x0);
    const d: P2 = [s.c * sign, s.s * sign];
    const mid = seatAt(s, [b.mid, 0]);
    const off = mid[0] * d[0] + mid[1] * d[1];
    const had = groups.findIndex((g, i) => {
      const q = lines[i]!;
      return q.from === from && q.d[0] * d[0] + q.d[1] * d[1] > 1 - 1e-6 && Math.abs(q.off - off) < 0.02 && g.up === b.up && Math.abs(g.angle - b.angle) < 2e-3 && Math.abs(g.r - b.r) < 0.02 && Math.abs(g.wide - widths[no]!) < 0.02;
    });
    if (had >= 0) {
      groups[had]!.bends.push(no);
      groups[had]!.parts.push(part);
      continue;
    }
    lines.push({ from, d, off });
    groups.push({ bends: [no], parts: [part], up: b.up, angle: b.angle, r: b.r, wide: widths[no]!, past: new Uint8Array(plan.parts.length), out: d, holes: [] });
  }
  groups.forEach((g, i) => {
    // 띠의 나가는 쪽에 붙은 것과 그 뒤의 것
    for (const n of order) {
      const { from, join } = links[n]!;
      if (from >= 0 && (g.past[from]! || (g.parts.includes(from) && leaves(links[from]!, join!)))) g.past[n] = 1;
    }
    const { d, off } = lines[i]!;
    const at = (p: P2): P2 => [p[1] * d[0] - p[0] * d[1], p[0] * d[0] + p[1] * d[1] - off];
    const runs = g.parts.flatMap((p) => bends[plan.parts[p]!]!.runs.map((q): P2 => {
      const [a, b] = q.map((v) => at(seatAt(seats[p]!, [bends[plan.parts[p]!]!.mid, v]))[0]) as P2;
      return a < b ? [a, b] : [b, a];
    }));
    for (const h of holes) {
      const l = h.map(at);
      const [lo, hi] = [least(l.map((p) => p[0])), most(l.map((p) => p[0]))];
      if (!runs.some(([a, b]) => hi > a - g.wide && lo < b + g.wide)) continue;
      const ys = l.map((p) => p[1]);
      g.holes.push(least(ys) < 0 && most(ys) > 0 ? 0 : least(ys.map(Math.abs)));
    }
    g.holes.sort((a, b) => a - b);
  });
  return { t: plan.t * k, root, tiles, groups, links, order, parts: plan.parts, own, bends, widths };
}
/** 이음이 띠의 나가는 쪽에 있는지 */
const leaves = (l: Link, j: SheetJoin): boolean => Math.abs(j.a[0] - l.x1) < Math.abs(j.a[0] - l.x0);

/** 토막 → 꺾은선. 원호는 SAG 안에서 */
function polyline(s: Seg, k: number): P2[] {
  if (s.kind !== 'conic') return along(s);
  const r = Math.max(Math.hypot(...s.u), Math.hypot(...s.v)) * k;
  return along(s, Math.min(Math.PI / 4, Math.max(Math.PI / 90, 2 * Math.acos(Math.max(0, 1 - SAG / r)))));
}

/** 고리들 → 볼록한 조각들. 띠는 FACET마다 가른다. 구멍은 큰 것 마흔 개까지: 작은 구멍을 메우면 더 닿는다고 할 뿐이다 */
function cut(rings: readonly { pts: P2[]; rim: boolean[] }[], part: number, strip: boolean): Tile[] {
  const list = rings.slice(0, 41);
  const xy: number[] = [];
  const next: number[] = [];
  const rim: boolean[] = [];
  const starts: number[] = [];
  for (const l of list) {
    const from = rim.length;
    if (from) starts.push(from);
    l.pts.forEach((p, i) => {
      xy.push(p[0], p[1]);
      rim.push(l.rim[i]!);
      next.push(from + ((i + 1) % l.pts.length));
    });
  }
  const at = (i: number): P2 => [xy[i * 2]!, xy[i * 2 + 1]!];
  const edge = (i: number, j: number): boolean => (next[i] === j && rim[i]!) || (next[j] === i && rim[j]!);
  const out: Tile[] = [];
  const I = cutEars(xy, starts);
  for (let k = 0; k < I.length; k += 3) {
    let q = [I[k]!, I[k + 1]!, I[k + 2]!];
    const a = areaOf(q.map(at));
    if (!(Math.abs(a) > 1e-9)) continue;
    if (a < 0) q = q.reverse();
    out.push({ part, pts: q.map(at), rim: q.map((v, i) => edge(v, q[(i + 1) % 3]!)) });
  }
  if (!strip) return out;
  const xs = list[0]!.pts.map((p) => p[0]);
  const [lo, hi] = [least(xs), most(xs)];
  const n = Math.max(1, Math.ceil((hi - lo) / FACET - 1e-6));
  let done = out;
  for (let i = 1; i < n; i++) done = done.flatMap((x) => split(x, lo + ((hi - lo) * i) / n));
  return done;
}
/** 세로선 x에서 가른다 */
function split(q: Tile, x: number): Tile[] {
  if (!q.pts.some((p) => p[0] < x - 1e-9) || !q.pts.some((p) => p[0] > x + 1e-9)) return [q];
  return [1, -1].map((s): Tile => {
    const [pts, rim]: [P2[], boolean[]] = [[], []];
    q.pts.forEach((p, i) => {
      const r = q.pts[(i + 1) % q.pts.length]!;
      const [a, b] = [(x - p[0]) * s, (x - r[0]) * s];
      if (a >= 0) {
        pts.push(p);
        // 이 변을 따라 넘어가면 그 다음은 가른 선이다
        rim.push(q.rim[i]!);
      }
      if (a > 0 === b > 0 || a === 0 || b === 0) return;
      pts.push([x, p[1] + ((r[1] - p[1]) * (x - p[0])) / (r[0] - p[0])]);
      rim.push(a < 0 ? q.rim[i]! : false);
    });
    return { part: q.part, pts, rim };
  });
}

/** 조각마다의 틀. psi는 굽힘마다 지금 접힌 각(라디안) */
function framesOf(s: Sheet, psi: readonly number[]): Frame[] {
  const out: Frame[] = [];
  out[s.root] = { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], n: [0, 0, 1] };
  for (const n of s.order) {
    const { from, join: j } = s.links[n]!;
    if (!j) continue;
    let f = out[from]!;
    const strip = s.parts[from]! >= 0;
    if (strip && leaves(s.links[from]!, j)) f = rolled(s, from, f, psi).out;
    const [c, q] = twist(j);
    const x = mix(f.x, c, f.y, q);
    const y = mix(f.x, -q, f.y, c);
    const p = add(add(f.o, f.x, strip ? 0 : j.a[0]), f.y, j.a[1]);
    out[n] = { o: add(add(p, x, s.parts[n]! >= 0 ? 0 : -j.b[0]), y, -j.b[1]), x, y, n: f.n };
  }
  return out;
}
/** 띠: 들어온 선에서 재료를 따라 q만큼 간 자리(세로 0)와 법선, 그리고 나가는 선의 틀 */
function rolled(s: Sheet, part: number, f: Frame, psi: readonly number[]): { at: (q: number) => { p: V3; n: V3 }; out: Frame } {
  const no = s.parts[part]!;
  const { up, r, angle } = s.bends[no]!;
  const l = s.links[part]!;
  const sign = Math.sign(l.x1 - l.x0);
  const [L, a] = [s.widths[no]!, psi[no]!];
  const rho = L / angle;
  const lead = (L - a * rho) / 2;
  const d = mix(f.x, sign, f.x, 0);
  const side = up ? 1 : -1;
  const R = up ? r : r + s.t;
  const turn = (w: number): { p: V3; n: V3; d: V3 } => ({ p: add(add(f.o, d, lead + R * Math.sin(w)), f.n, side * R * (1 - Math.cos(w))), n: mix(f.n, Math.cos(w), d, -side * Math.sin(w)), d: mix(d, Math.cos(w), f.n, side * Math.sin(w)) });
  const end = turn(a);
  const at = (q: number): { p: V3; n: V3 } => (q <= lead ? { p: add(f.o, d, q), n: f.n } : q < L - lead ? turn((q - lead) / rho) : { p: add(end.p, end.d, q - L + lead), n: end.n });
  return { at, out: { o: at(L).p, x: mix(end.d, sign, end.d, 0), y: f.y, n: end.n } };
}
/** 조각의 꼭짓점마다의 자리(보이는 면)와 법선 */
function lay(s: Sheet, psi: readonly number[]): { tile: Tile; p: V3[]; n: V3[] }[] {
  const frames = framesOf(s, psi);
  const strips = s.parts.map((no, i) => (no < 0 || !frames[i] ? null : rolled(s, i, frames[i]!, psi)));
  return s.tiles.flatMap((tile) => {
    const f = frames[tile.part];
    if (!f) return [];
    const e = strips[tile.part];
    if (!e) return [{ tile, p: tile.pts.map((q) => add(add(f.o, f.x, q[0]), f.y, q[1])), n: tile.pts.map(() => f.n) }];
    const l = s.links[tile.part]!;
    const no = s.parts[tile.part]!;
    const all = tile.pts.map((q) => {
      const { p, n } = e.at((Math.abs(q[0] - l.x0) / s.bends[no]!.angle) * s.widths[no]!);
      return { p: add(p, f.y, q[1]), n };
    });
    return [{ tile, p: all.map((x) => x.p), n: all.map((x) => x.n) }];
  });
}
const anglesOf = (s: Sheet, folded: (g: number) => number): number[] => s.bends.map((_, b) => folded(s.groups.findIndex((g) => g.bends.includes(b))));

// ───────────────────────── 접는 한 번 ─────────────────────────

/** 접기 전의 판을 굽힘선에 맞춰 본 것: 꼭짓점마다 [X, 굽힘선에서 제 쪽으로 s, 판의 바깥 면에서 높이]를 두 면에 */
interface Body {
  part: number;
  side: 1 | -1;
  a: V3[];
  b: V3[];
  x: P2;
  /** 판과 나란하다(아직 평평한 데) */
  level: boolean;
  /** 법선의 X 쪽 */
  nx: number;
}
/** 옆에서 본 볼록한 그림(s, 높이)의 꼭짓점들 */
type Hull = Float64Array;

/** 펀치 토막들(끝이 원점, 앞이 +Y) */
export function punchOf(m: Brake): P2[][] {
  const c = Math.tan((m.tip * DEG) / 2);
  const e = m.body / 2;
  if (m.punch === 'straight') return [[[0, 0], [e, e / c], [-e, e / c]], [[-e, e / c], [e, e / c], [e, m.high], [-e, m.high]]];
  const back = m.back + m.body;
  const z = back / c;
  const top = m.high - 10 - m.back - e;
  return [[[0, 0], [e, e / c], [-m.back, z], [-back, z]], [[-back, z], [-m.back, z], [-m.back, m.high], [-back, m.high]], [[-m.back, top], [e, m.high - 10], [e, m.high], [-m.back, m.high]]];
}
/** 넣은 공구로 셈할 수 있는지. 안 되면 까닭 */
export function toolFault(m: Brake): 'tip' | 'high' | 'back' | 'vee' | null {
  if (!(m.tip >= 20 && m.tip < 179)) return 'tip';
  if (!(m.vee > 0) || !(m.beam > 0) || !(m.dieWide > 0) || !(m.dieHigh > 0) || !(m.body > 0) || !(m.long > 0)) return 'vee';
  const c = Math.tan((m.tip * DEG) / 2);
  if (m.high < m.body / 2 / c + 1) return 'high';
  return m.punch === 'goose' && (!(m.back > 0) || m.high - 10 - m.back - m.body / 2 < (m.back + m.body) / c) ? 'back' : null;
}
/** V 홈의 폭과 다이의 폭 */
export const veeOf = (m: Brake, t: number): { V: number; wide: number } => ({ V: m.vee * t, wide: Math.max(m.dieWide, m.vee * t + 10) });
export function dieOf(m: Brake, t: number): P2[][] {
  const { V, wide } = veeOf(m, t);
  const c = Math.tan((m.tip * DEG) / 2);
  const deep = V / 2 / c;
  // V 홈이 다이보다 깊으면 바닥이 트여 있다
  const foot: P2[] = deep < m.dieHigh ? [[0, -deep], [0, -m.dieHigh]] : [[V / 2 - m.dieHigh * c, -m.dieHigh]];
  const half: P2[] = [[V / 2, 0], ...foot, [wide / 2, -m.dieHigh], [wide / 2, 0]];
  return [half, half.map(([y, z]): P2 => [-y, z])];
}
const ramOf = (m: Brake): P2[] => [[-m.beam / 2, m.high], [m.beam / 2, m.high], [m.beam / 2, FAR], [-m.beam / 2, FAR]];
const bedOf = (m: Brake): P2[] => [[-m.beam / 2, -m.dieHigh], [m.beam / 2, -m.dieHigh], [m.beam / 2, -FAR], [-m.beam / 2, -FAR]];
const hullOf = (l: readonly P2[]): Hull => {
  const p = [...l].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list: readonly P2[]): P2[] => {
    const h: P2[] = [];
    for (const q of list) {
      for (; h.length > 1; h.pop()) {
        const [a, b] = [h[h.length - 2]!, h[h.length - 1]!];
        if ((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]) > 1e-12) break;
      }
      h.push(q);
    }
    return h.slice(0, -1);
  };
  return Float64Array.from([...half(p), ...half(p.reverse())].flat());
};

/** 접는 동안의 자리: 굽힘 하나의 치수 */
class Swing {
  readonly ro: number;
  readonly rho: number;
  constructor(
    readonly g: Group,
    readonly t: number,
    readonly V: number,
  ) {
    this.ro = g.r + t;
    this.rho = g.wide / g.angle;
  }
  /** 펀치 끝의 높이(다이의 윗면에서) */
  tip(f: number): number {
    const b = f / 2;
    return (this.ro - (this.V / 2) * Math.sin(b)) / Math.cos(b) - this.g.r;
  }
  /** 각 f까지 접을 때 어깨가 닿는 데(굽힘선에서 판을 따라) */
  reach(f: number): number {
    const b = f / 2;
    return b * this.rho + (this.V / 2 - this.ro * Math.sin(b)) / Math.cos(b);
  }
  /** 두 쪽의 점(s, 높이)을 펀치의 끝에서 본 자리로 */
  put(h: Hull, side: number, f: number, dz: number, to: Hull): Hull {
    const b = f / 2;
    const [c, s] = [Math.cos(b), Math.sin(b)];
    const y0 = this.ro * s - b * this.rho * c;
    const z0 = this.g.r - this.ro * c - b * this.rho * s + dz;
    for (let i = 0; i < h.length; i += 2) {
      to[i] = side * (y0 + h[i]! * c - h[i + 1]! * s);
      to[i + 1] = z0 + h[i]! * s + h[i + 1]! * c;
    }
    return to;
  }
  /** 각 1라디안에 움직이는 거리의 한도: 펀치에서 보아, 그리고 다이에서 보아 */
  pace(h: Hull): number {
    let d = 0;
    for (let i = 0; i < h.length; i += 2) d = Math.max(d, Math.hypot(h[i]!, h[i + 1]!));
    return (d + this.ro + 3 * this.rho) / 2;
  }
  fall(f: number): number {
    return (this.V / 2 + this.ro) / (2 * Math.cos(f / 2) ** 2);
  }
}
/** 볼록한 둘의 사이(겹치면 음수 — 가장 얕은 쪽) */
function gapOf(p: Hull, q: Hull): number {
  let best = -Infinity;
  for (const [a, b] of [[p, q], [q, p]] as const) {
    const n = a.length;
    // 도는 쪽을 모르니(거울에 비친 쪽이 있다) 제 점으로 바깥을 정한다
    for (let i = 0; i < n; i += 2) {
      const j = i + 2 === n ? 0 : i + 2;
      let [x, y] = [a[j + 1]! - a[i + 1]!, a[i]! - a[j]!];
      const l = Math.sqrt(x * x + y * y);
      if (!(l > 1e-9)) continue;
      const k = j + 2 === n ? 0 : j + 2;
      if ((a[k]! - a[i]!) * x + (a[k + 1]! - a[i + 1]!) * y > 0) [x, y] = [-x, -y];
      let m = Infinity;
      for (let u = 0; u < b.length; u += 2) m = Math.min(m, (b[u]! - a[i]!) * x + (b[u + 1]! - a[i + 1]!) * y);
      if (m / l > best) best = m / l;
    }
  }
  return best;
}

const POINT: Hull = Float64Array.of(0, 0);

/** X가 lo ~ hi인 데를 옆에서 본 그림 */
function shade(q: Body, lo: number, hi: number, t: number): Hull | null {
  // 기운 판은 두께가 X로도 뻗는다
  const pad = t * Math.abs(q.nx);
  const [from, to] = [lo - pad, hi + pad];
  if (q.x[0] >= hi - 0.02 || q.x[1] <= lo + 0.02) return null;
  if (q.a.every((p) => p[0] >= from && p[0] <= to)) return hullOf([...q.a, ...q.b].map((p): P2 => [p[1], p[2]]));
  const out: P2[] = [];
  const n = q.a.length;
  const part = (x: number, y: number): void => {
    // 변 i의 lo ~ hi인 토막의 두 끝
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const [p, r] = [q.a[i]![0], q.a[j]![0]];
      let [u, v] = [0, 1];
      if (p === r) {
        if (p < x || p > y) continue;
      } else {
        const [m, w] = [(x - p) / (r - p), (y - p) / (r - p)];
        [u, v] = [Math.max(0, Math.min(m, w)), Math.min(1, Math.max(m, w))];
        if (u > v) continue;
      }
      for (const k of [u, v]) for (const l of [q.a, q.b]) out.push([l[i]![1] + (l[j]![1] - l[i]![1]) * k, l[i]![2] + (l[j]![2] - l[i]![2]) * k]);
    }
  };
  part(from, to);
  return out.length > 2 ? hullOf(out) : null;
}

export interface Trial {
  stuck: Why | null;
  line: P2;
  tool: P2;
  long: number;
  bare: number;
  /** 뒤에 붙은 쪽과 앞쪽(1 · −1)의 댈 변까지 */
  gauge: [Gauge | null, Gauge | null];
}
interface Gauge {
  s: number;
  low: boolean;
}

/** 이미 folded가 접힌 판에서 묶음 g를 접어 본다. front는 앞에 놓는 쪽 */
export class Bench {
  private readonly punch: Hull[][];
  private readonly ram: Hull;
  private readonly die: Hull[];
  private readonly bed: Hull;
  private readonly known = new Map<string, Trial>();
  readonly V: number;
  tried = 0;
  constructor(
    readonly sheet: Sheet,
    readonly m: Brake,
  ) {
    const back = punchOf(m);
    this.punch = [1, -1].map((s) => back.map((l) => hullOf(l.map(([y, z]): P2 => [y * s, z]))));
    this.ram = hullOf(ramOf(m));
    this.die = dieOf(m, sheet.t).map(hullOf);
    this.bed = hullOf(bedOf(m));
    this.V = veeOf(m, sheet.t).V;
  }
  /** 접힌 것(묶음의 모임)에서 g를 앞쪽 front로 */
  try(folded: bigint, g: number, front: 1 | -1): Trial {
    // 곧은 펀치는 앞뒤가 같다
    const f = this.m.punch === 'straight' ? 1 : front;
    const key = `${folded} ${g} ${f}`;
    let t = this.known.get(key);
    if (!t) {
      this.known.set(key, (t = this.fold(folded, g, f)));
      this.tried++;
    }
    return t;
  }
  /** 굽힘선에 맞춘 판의 조각들과, 재료 위를 지나는 구간들 */
  bodies(folded: bigint, g: number): { list: Body[]; runs: P2[] } {
    const { sheet: s } = this;
    const { t } = s;
    const G = s.groups[g]!;
    const psi = anglesOf(s, (i) => (folded & (1n << BigInt(i)) ? s.groups[i]!.angle : 0));
    const frames = framesOf(s, psi);
    const part = G.parts[0]!;
    const f = frames[part]!;
    const d = mix(f.x, Math.sign(s.links[part]!.x1 - s.links[part]!.x0), f.x, 0);
    const o = add(f.o, d, G.wide / 2);
    const up = G.up ? 1 : -1;
    const see = (p: V3): V3 => {
      const w = add(p, o, -1);
      return [dot(w, f.y), dot(w, d), up * dot(w, f.n) + (G.up ? t : 0)];
    };
    const list = lay(s, psi).flatMap(({ tile, p, n }): Body[] => {
      if (G.parts.includes(tile.part)) return [];
      const side = G.past[tile.part] ? 1 : -1;
      const turn = ([x, y, z]: V3): V3 => [x, side * y, z];
      const a = p.map((v) => turn(see(v)));
      const b = p.map((v, i) => turn(see(add(v, n[i]!, -t))));
      const xs = [...a, ...b].map((v) => v[0]);
      return [{ part: tile.part, side, a, b, x: [least(xs), most(xs)], level: [...a, ...b].every((v) => v[2] > -0.02 && v[2] < t + 0.02), nx: dot(n[0]!, f.y) }];
    });
    const runs = G.parts.flatMap((p) => {
      const { o: at, y } = frames[p]!;
      return s.bends[s.parts[p]!]!.runs.map((q): P2 => {
        const [a, b] = q.map((v) => see(add(at, y, v))[0]) as P2;
        return a < b ? [a, b] : [b, a];
      });
    }).sort((p, q) => p[0] - q[0]);
    return { list, runs };
  }
  private fold(folded: bigint, g: number, front: 1 | -1): Trial {
    const { sheet: s, m, V } = this;
    const { t } = s;
    const G = s.groups[g]!;
    const { list, runs } = this.bodies(folded, g);
    const line: P2 = [runs[0]?.[0] ?? 0, most(runs.map((q) => q[1]))];
    const long = runs.reduce((n, q) => n + q[1] - q[0], 0);
    const sw = new Swing(G, t, V);
    const out: Trial = { stuck: null, line, tool: line, long, bare: 0, gauge: [null, null] };
    const no = (why: Stuck, more: Partial<Why> = {}): Trial => ({ ...out, stuck: { why, ...more } });
    const deg = G.angle / DEG;
    if (deg > 180 - m.tip + 0.01) return no('tip', { has: 180 - deg, need: m.tip });
    // 안쪽 원호가 두 어깨에 닿기 전에 끝나야 한다
    if (V / 2 <= sw.ro * Math.sin(G.angle / 2) + 0.01) return no('round', { has: G.r, need: V });
    if (line[1] - line[0] > m.long + 1e-6) return no('long', { has: line[1] - line[0], need: m.long });

    // ── 두 어깨에 얹히는지 ──
    const need = sw.reach(G.angle);
    const level = list.filter((q) => q.level);
    /** 굽힘선에서 c만큼 떨어진 줄에 재료가 있는 구간들 */
    const cover = (side: number, c: number): P2[] => merge(level.flatMap((q) => (q.side === side ? span(q.a, c) : [])));
    const held = [1, -1].map((side) => [V / 2, (V / 2 + need) / 2, need - 1e-3].map((c) => cover(side, c)).reduce(meet, runs));
    const both = lengthOf(meet(held[0]!, held[1]!));
    const poor = held.findIndex((l) => lengthOf(l) < long / 2);
    if (poor >= 0) {
      const side = poor ? -1 : 1;
      let [lo, hi] = [G.wide / 2, need];
      for (let i = 0; i < 30; i++) {
        const c = (lo + hi) / 2;
        if (lengthOf(meet(cover(side, c), runs)) >= long / 2) lo = c;
        else hi = c;
      }
      return no('short', { has: lo, need });
    }
    out.bare = Math.max(0, long - both);

    // ── 공구 ──
    const tools: { h: Hull; why: Stuck; low: boolean; clip: boolean }[] = [
      ...this.punch[front === 1 ? 0 : 1]!.map((h) => ({ h, why: 'punch' as const, low: false, clip: true })),
      { h: this.ram, why: 'ram', low: false, clip: false },
      ...this.die.map((h) => ({ h, why: 'die' as const, low: true, clip: true })),
      { h: this.bed, why: 'bed', low: true, clip: false },
    ];
    /** X가 lo ~ hi인 공구에 처음 닿는 각. 닿지 않으면 null */
    const hits = (lo: number, hi: number, clip: boolean): Why | null => {
      let first: Why | null = null;
      const put = (q: Body, h: Hull, why: Stuck, tool: Hull, low: boolean, room: number): void => {
        const f = this.sweep(sw, h, q.side, tool, low, room, first?.at ?? Infinity);
        if (f !== null) first = { why, bend: s.own[q.part]!, at: f };
      };
      for (const side of [1, -1] as const) {
        // 평평한 데는 하나로: 접는 동안 펀치의 두 옆에 나란히 다가온다
        const flat = level.filter((q) => q.side === side).flatMap((q) => shade(q, clip ? lo : -Infinity, clip ? hi : Infinity, t) ?? []);
        if (flat.length) {
          const xs = flat.flatMap((h) => [...h].filter((_, i) => !(i % 2)));
          const h = Float64Array.of(Math.max(0, least(xs)), 0, most(xs), 0, most(xs), t, Math.max(0, least(xs)), t);
          for (const x of tools) if (!x.low && x.clip === clip) put(level.find((q) => q.side === side)!, h, x.why, x.h, false, -TOUCH);
        }
      }
      for (const q of list) {
        const h = shade(q, clip ? lo : -Infinity, clip ? hi : Infinity, t);
        if (!h) continue;
        let [far, down] = [Infinity, Infinity];
        for (let i = 0; i < h.length; i += 2) [far, down] = [Math.min(far, h[i]!), Math.min(down, h[i + 1]!)];
        for (const x of tools) {
          if (x.clip !== clip) continue;
          // 제 쪽에서 판의 바깥 면보다 위에 있는 것은 다이에 닿을 수 없다. 굽힘선 너머로 뻗은 것(판 속에서 따낸 혀의 둘레)은 내려간다
          if (x.low ? down < -0.02 || far < -0.02 : !q.level) put(q, h, x.why, x.h, x.low, x.low && down >= -0.02 ? -TOUCH : CLEAR);
        }
      }
      return first;
    };
    const slack = Math.min(V / 2, 0.2 * (line[1] - line[0]));
    const wide = hits(0, 0, false);
    const mid = wide ?? hits(line[0] + slack, line[1] - slack, true);
    if (mid) return { ...out, stuck: mid };
    /** 끝에서 얼마나 짧게 놓으면 닿지 않는지 */
    const trim = (end: 0 | 1): number => {
      const range = (cut: number): P2 => (end ? [line[1] - slack, line[1] - cut] : [line[0] + cut, line[0] + slack]);
      if (!hits(...range(0), true)) return 0;
      let [lo, hi] = [0, slack];
      for (let i = 0; i < 9; i++) {
        const c = (lo + hi) / 2;
        if (hits(...range(c), true)) lo = c;
        else hi = c;
      }
      return hi;
    };
    out.tool = [line[0] + trim(0), line[1] - trim(1)];

    const sheet = this.selves(sw, list);
    if (sheet) return { ...out, stuck: sheet };
    out.gauge = [1, -1].map((side) => gaugeOf(list.filter((q) => q.side === side), t, V, veeOf(m, t).wide)) as Trial['gauge'];
    return out;
  }
  /** 접는 동안 볼록한 하나가 공구와 room보다 가까워지는 첫 각(도). before보다 늦으면 null */
  private sweep(sw: Swing, h: Hull, side: number, tool: Hull, low: boolean, room: number, before: number): number | null {
    const end = Math.min(sw.g.angle, before * DEG);
    const at = new Float64Array(h.length);
    const pace = sw.pace(h);
    for (let f = 0; ; ) {
      const g = gapOf(sw.put(h, side, f, low ? sw.tip(f) : 0, at), tool) - room;
      if (g <= 0) return f / DEG;
      if (f >= end) return null;
      f = Math.min(end, f + Math.max(g, CREEP) / (pace + (low ? sw.fall(end) : 0)));
    }
  }
  /** 두 쪽의 판끼리 */
  private selves(sw: Swing, list: readonly Body[]): Why | null {
    const { sheet: s } = this;
    const { t } = s;
    const wide = Math.PI - sw.g.angle;
    /** 굽힘의 바닥에서 본, 판에서 일어선 가장 큰 각과 거리의 범위 */
    const rise = (q: Body): { a: number; r: P2 } => {
      const l = [...q.a, ...q.b];
      return { a: most(l.map((p) => Math.atan2(p[2], p[1]))), r: [Math.max(0, gapOf(hullOf(l.map((p): P2 => [p[1], p[2]])), POINT)), most(l.map((p) => Math.hypot(p[1], p[2])))] };
    };
    const [P, Q] = [1, -1].map((side) => list.filter((q) => q.side === side).map((q) => ({ q, ...rise(q) })));
    const at = [new Float64Array(64), new Float64Array(64)];
    const meets = (p: Body, q: Body, lo: number, hi: number): number | null => {
      const [a, b] = [shade(p, lo, hi, t), shade(q, lo, hi, t)];
      if (!a || !b) return null;
      const [u, v] = [at[0]!.subarray(0, a.length), at[1]!.subarray(0, b.length)];
      const pace = sw.pace(a) + sw.pace(b);
      for (let f = 0; ; ) {
        const g = gapOf(sw.put(a, 1, f, 0, u), sw.put(b, -1, f, 0, v)) + TOUCH;
        if (g <= 0) {
          if (hi - lo <= 1) return f / DEG;
          const m = (lo + hi) / 2;
          return meets(p, q, lo, m) ?? meets(p, q, m, hi);
        }
        if (f >= sw.g.angle) return null;
        f = Math.min(sw.g.angle, f + Math.max(g, CREEP) / pace);
      }
    };
    for (const p of P!)
      for (const q of Q!) {
        const [lo, hi] = [Math.max(p.q.x[0], q.q.x[0]), Math.min(p.q.x[1], q.q.x[1])];
        // 각과 거리는 펼친 자리에서 잰 것이라 굽힘의 크기만큼 어긋난다
        const loose = sw.ro + 3 * sw.rho;
        if (hi - lo <= 0.1 || p.a + q.a < wide - 0.02 - (2 * loose) / Math.min(p.r[1], q.r[1]) || p.r[0] > q.r[1] + loose || q.r[0] > p.r[1] + loose) continue;
        const f = meets(p.q, q.q, lo, hi);
        if (f !== null) return { why: 'sheet', bend: s.own[q.q.part] === -1 || q.q.level ? s.own[p.q.part]! : s.own[q.q.part]!, at: f };
      }
    return null;
  }
}

// ── 구간 ──
const lengthOf = (l: readonly P2[]): number => l.reduce((n, q) => n + q[1] - q[0], 0);
function merge(l: P2[]): P2[] {
  const out: P2[] = [];
  for (const q of l.sort((a, b) => a[0] - b[0])) {
    const last = out[out.length - 1];
    if (last && q[0] <= last[1] + 1e-6) last[1] = Math.max(last[1], q[1]);
    else out.push([q[0], q[1]]);
  }
  return out;
}
const meet = (p: readonly P2[], q: readonly P2[]): P2[] => p.flatMap((a) => q.flatMap((b): P2[] => (Math.min(a[1], b[1]) > Math.max(a[0], b[0]) ? [[Math.max(a[0], b[0]), Math.min(a[1], b[1])]] : [])));
/** 볼록한 조각 l([X, s, …])이 s = c인 줄에 걸친 구간 */
function span(l: readonly V3[], c: number): P2[] {
  let [lo, hi] = [Infinity, -Infinity];
  l.forEach((p, i) => {
    const q = l[(i + 1) % l.length]!;
    if (p[1] < c === q[1] < c) return;
    const x = p[0] + ((q[0] - p[0]) * (c - p[1])) / (q[1] - p[1]);
    [lo, hi] = [Math.min(lo, x), Math.max(hi, x)];
  });
  return hi > lo ? [[lo, hi]] : [];
}

/** 백게이지의 손가락이 닿는 높이(판에서)와 폭 */
const FINGER = 20;
/** 백게이지에 댈 곧은 변까지의 거리: 손가락의 높이에서 가장 바깥인 데가 굽힘선과 나란해야 한다 */
function gaugeOf(list: readonly Body[], t: number, V: number, die: number): Gauge | null {
  const up = flatEdge(list, 0, FINGER + t, V / 2);
  if (up !== null) return { s: up, low: false };
  // 아래로 접은 날개의 바깥 면: 다이 뒤에서 손가락을 낮춘다
  const down = flatEdge(list, -FINGER, t, die / 2 + 1);
  return down === null ? null : { s: down, low: true };
}
/** 높이 low ~ top에서 가장 바깥인 데 가운데 굽힘선과 나란한 것(굽힘선에서 from보다 먼 것) */
function flatEdge(list: readonly Body[], low: number, top: number, from: number): number | null {
  /** 높이 lo ~ hi에 든 데의 (X, s) */
  const zone = (lo: number, hi: number): P2[][] =>
    list.flatMap(({ a, b }) => [a, b].flatMap((l) => {
      let q = l;
      for (const [z, s] of [[lo, 1], [hi, -1]] as const) {
        const next: V3[] = [];
        q.forEach((p, i) => {
          const r = q[(i + 1) % q.length]!;
          const [u, v] = [(p[2] - z) * s, (r[2] - z) * s];
          if (u >= 0) next.push(p);
          if (u < 0 !== v < 0) next.push(p.map((c, k) => c + ((r[k]! - c) * u) / (u - v)) as V3);
        });
        q = next;
      }
      return q.length > 1 && most(q.map((p) => p[1])) > from - 0.01 ? [q.map((p): P2 => [p[0], p[1]])] : [];
    }));
  const [near, wide] = [zone(low - 1e-6, top), zone(low - 1, top + 1)];
  const far = (l: readonly P2[][], x: number): number => {
    let m = -Infinity;
    for (const q of l)
      for (let i = 0; i < q.length; i++) {
        const [a, b] = [q[i]!, q[(i + 1) % q.length]!];
        if (a[0] < x === b[0] < x) continue;
        m = Math.max(m, a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]));
      }
    return m;
  };
  const xs = [...new Set(near.flat().map((p) => p[0]))].sort((a, b) => a - b);
  /** 끊기지 않은 곧은 변들 */
  const runs: { s: number; x: P2 }[] = [];
  let edge = -Infinity;
  for (let i = 1; i < xs.length; i++) {
    const [a, l] = [xs[i - 1]!, xs[i]! - xs[i - 1]!];
    if (l < 1e-6) continue;
    const [p, q] = [far(near, a + l * 0.25), far(near, a + l * 0.75)];
    if (!(p > from) || Math.abs(p - q) > 0.01 || far(wide, a + l * 0.25) > p + 0.02 || far(wide, a + l * 0.75) > q + 0.02) continue;
    edge = Math.max(edge, p);
    const last = runs[runs.length - 1];
    if (last && Math.abs(last.s - p) < 0.03 && a - last.x[1] < 0.02) last.x[1] = a + l;
    else runs.push({ s: p, x: [a, a + l] });
  }
  // 가장 바깥 변은 짧아도 되지만, 들어간 변은 손가락이 들어갈 만큼 길어야 한다
  const good = runs.filter((r) => r.x[1] - r.x[0] >= (r.s > edge - 0.03 ? FLAT : FINGER));
  const total = (s: number): number => good.reduce((n, r) => n + (Math.abs(r.s - s) < 0.03 ? r.x[1] - r.x[0] : 0), 0);
  return good.reduce<number | null>((m, r) => (m === null || total(r.s) > total(m) + 0.1 || (total(r.s) > total(m) - 0.1 && r.s > m) ? r.s : m), null);
}

// ───────────────────────── 차례 ─────────────────────────

type Way = 1 | -1;
/** 앞 걸음에서 이 걸음으로: 뒤집기와 돌리기. 각은 위에서 보아 판을 돌리는 쪽 */
function handling(s: Sheet, was: { g: number; front: Way } | null, g: number, front: Way): { flip: Fold['flip']; turn: number; n: number } {
  if (!was) return { flip: null, turn: 0, n: 0 };
  const [p, q] = [s.groups[was.g]!, s.groups[g]!];
  /** 펼친 판에서 뒤로 가는 쪽 */
  const back = (x: Group, f: Way): number => Math.atan2(-f * x.out[1], -f * x.out[0]);
  const wrap = (v: number): number => {
    const w = (((v / DEG) % 360) + 540) % 360 - 180;
    return w < -179.99 ? 180 : w;
  };
  // 보이는 면이 위면 뒤로 갈 쪽을 뒤로 보내는 만큼 거꾸로 돈다. 아래면 거울이라 반대다
  const seen = q.up ? -1 : 1;
  const to = back(q, front);
  if (p.up === q.up) {
    const turn = wrap(seen * (to - back(p, was.front)));
    return Math.abs(turn) > 1 ? { flip: null, turn, n: 1 } : { flip: null, turn: 0, n: 0 };
  }
  const [over, side] = [wrap(seen * (to - back(p, was.front) - Math.PI)), wrap(seen * (to - back(p, was.front)))];
  const [flip, turn] = Math.abs(over) <= Math.abs(side) ? (['over', over] as const) : (['side', side] as const);
  return Math.abs(turn) > 1 ? { flip, turn, n: 2 } : { flip, turn: 0, n: 1 };
}

interface Node {
  folded: bigint;
  g: number;
  front: Way;
  cost: number;
  was: Node | null;
}
const HANDLE = 1e9;
const NO_GAUGE = 1e6;
const STUCK = 1e13;

function stepOf(b: Bench, n: Node): Fold {
  const { sheet: s } = b;
  const G = s.groups[n.g]!;
  const t = b.try(n.was?.folded ?? 0n, n.g, n.front);
  const gauge = t.gauge[n.front === 1 ? 1 : 0]!;
  const near = G.holes.filter((v) => v < new Swing(G, s.t, b.V).reach(Math.min(G.angle, Math.PI * 0.9)));
  const { flip, turn } = handling(s, n.was, n.g, n.front);
  return {
    bends: G.bends, up: G.up, front: n.front, flip, turn, gauge: gauge?.s ?? null, low: !!gauge?.low,
    outer: gauge === null ? null : gauge.s - G.wide / 2 + (G.r + s.t) * Math.tan(G.angle / 2),
    line: t.line, tool: t.tool, long: t.long, bare: t.bare, holes: near.length, hole: near[0] ?? 0, stuck: t.stuck,
  };
}
const back = (n: Node | null): Node[] => (n ? [...back(n.was), n] : []);
const ways = [1, -1] as const;
/** 앞에 front를 놓을 때 더 드는 값 */
const priceOf = (b: Bench, was: Node | null, g: number, front: Way, t: Trial): number => {
  const gauge = t.gauge[front === 1 ? 1 : 0]!;
  return handling(b.sheet, was, g, front).n * HANDLE + (gauge === null ? NO_GAUGE : Math.min(gauge.s, 5e4) / 10) + (t.stuck ? STUCK : 0);
};

/** 차례를 찾는다. 한 걸음(모임 하나를 다 대어 볼 때)마다 한 몫(0 ~ 1)을 낸다 */
export function* findOrder(b: Bench): Generator<number, FoldAnswer> {
  const { groups } = b.sheet;
  const n = groups.length;
  const all = n <= ALL;
  const once = new Uint8Array(n);
  let layer = new Map<string, Node[]>([['0', []]]);
  let last = layer;
  let done = 0;
  for (; done < n; done++) {
    const next = new Map<string, Map<string, Node>>();
    let i = 0;
    for (const [key, nodes] of layer) {
      const folded = BigInt(key);
      for (let g = 0; g < n; g++) {
        if (folded & (1n << BigInt(g))) continue;
        for (const front of ways) {
          const t = b.try(folded, g, front);
          if (t.stuck) continue;
          once[g] = 1;
          const to = folded | (1n << BigInt(g));
          for (const was of nodes.length ? nodes : [null]) {
            const cost = (was?.cost ?? 0) + priceOf(b, was, g, front, t);
            const by = next.get(`${to}`) ?? next.set(`${to}`, new Map()).get(`${to}`)!;
            const had = by.get(`${g} ${front}`);
            if (!had || cost < had.cost - 1e-6) by.set(`${g} ${front}`, { folded: to, g, front, cost, was });
          }
        }
      }
      yield (done + ++i / layer.size) / n;
    }
    if (!next.size) break;
    let list = [...next].map(([k, v]): [string, Node[]] => [k, [...v.values()]]);
    if (!all && list.length > WIDE) list = list.map(([k, v]) => ({ k, v, c: least(v.map((x) => x.cost)) })).sort((p, q) => p.c - q.c).slice(0, WIDE).map(({ k, v }) => [k, v]);
    last = layer = new Map(list);
  }
  const best = [...last.values()].flat().reduce<Node | null>((m, x) => (!m || x.cost < m.cost - 1e-6 ? x : m), null);
  const steps = back(best).map((x) => stepOf(b, x));
  const folded = best?.folded ?? 0n;
  const left = groups.flatMap((_, i) => {
    if (folded & (1n << BigInt(i))) return [];
    // 두 쪽으로 놓아 본 것 가운데 더 접히는 쪽의 까닭
    const front = ways.reduce((m, f) => ((b.try(folded, i, f).stuck!.at ?? 0) > (b.try(folded, i, m).stuck!.at ?? 0) ? f : m));
    return [{ ...stepOf(b, { folded, g: i, front, cost: 0, was: best }), never: !once[i] }];
  });
  return { steps, done: done === n, all, tried: b.tried, left };
}
/** 사람이 정한 차례를 대어 본다: 닿는 걸음도 접힌 것으로 치고 끝까지 간다 */
export function followOrder(b: Bench, order: readonly number[]): FoldAnswer {
  let nodes: (Node | null)[] = [null];
  for (const g of order) {
    const folded = nodes[0]?.folded ?? 0n;
    nodes = ways.map((front) => {
      const t = b.try(folded, g, front);
      return nodes.map((was): Node => ({ folded: folded | (1n << BigInt(g)), g, front, cost: (was?.cost ?? 0) + priceOf(b, was, g, front, t), was })).reduce((m, x) => (x.cost < m.cost - 1e-6 ? x : m));
    });
  }
  const steps = back(nodes.reduce((m, x) => (x!.cost < m!.cost - 1e-6 ? x : m))).map((x) => stepOf(b, x));
  return { steps, done: steps.every((x) => !x.stuck), all: false, tried: b.tried, left: [] };
}
/** 걸음의 묶음 번호 */
export const groupAt = (s: Sheet, step: Pick<Fold, 'bends'>): number => s.groups.findIndex((g) => g.bends[0] === step.bends[0]);

// ───────────────────────── 그림 ─────────────────────────

/** 옆에서 본 그림: 판의 조각(face는 굽힘선에 가로놓여 넓은 면이 보이는 판)과 공구. 앞이 오른쪽 */
export interface SideView {
  sheet: { pts: P2[]; face: boolean }[];
  punch: P2[][];
  die: P2[][];
}
/** 걸음 i에서 각의 몫 part(0 접기 전 ~ 1 다 접음)만큼 접었을 때 */
export function sideView(b: Bench, steps: readonly Fold[], i: number, part: number): SideView {
  const { sheet: s, m } = b;
  const x = steps[i]!;
  const g = groupAt(s, x);
  const G = s.groups[g]!;
  const folded = steps.slice(0, i).reduce((n, q) => n | (1n << BigInt(groupAt(s, q))), 0n);
  const sw = new Swing(G, s.t, b.V);
  const f = G.angle * part;
  const dz = sw.tip(f);
  const { list } = b.bodies(folded, g);
  const pairs = (h: Hull): P2[] => Array.from({ length: h.length / 2 }, (_, k): P2 => [h[k * 2]! * x.front, h[k * 2 + 1]!]);
  // 옆으로 선 평평한 조각은 나눈 것들을 하나로
  const flats = new Map<number, { side: number; pts: P2[] }>();
  const sheet: SideView['sheet'] = [];
  for (const q of list) {
    const h = shade(q, -Infinity, Infinity, s.t)!;
    const face = Math.abs(q.nx) > 0.02;
    if (face || s.parts[q.part]! >= 0) sheet.push({ pts: pairs(sw.put(h, q.side, f, dz, new Float64Array(h.length))), face });
    else {
      const had = flats.get(q.part) ?? flats.set(q.part, { side: q.side, pts: [] }).get(q.part)!;
      for (let k = 0; k < h.length; k += 2) had.pts.push([h[k]!, h[k + 1]!]);
    }
  }
  for (const { side, pts } of flats.values()) {
    const h = hullOf(pts);
    sheet.push({ pts: pairs(sw.put(h, side, f, dz, new Float64Array(h.length))), face: false });
  }
  // 접히는 띠: 가운데의 원호와 두 쪽의 곧은 데
  const n = Math.max(2, Math.ceil(G.angle / FACET));
  const bow = (f / 2) * sw.rho;
  const mark = [-G.wide / 2, ...Array.from({ length: n + 1 }, (_, k) => -bow + (2 * bow * k) / n), G.wide / 2];
  const at = (w: number, z: number): P2 => {
    if (Math.abs(w) < bow + 1e-9 && bow > 0) {
      const a = w / sw.rho;
      return [x.front * (sw.ro - z) * Math.sin(a), dz + G.r - (sw.ro - z) * Math.cos(a)];
    }
    const p = sw.put(Float64Array.of(Math.abs(w), z), w < 0 ? -1 : 1, f, dz, new Float64Array(2));
    return [p[0]! * x.front, p[1]!];
  };
  for (let k = 1; k < mark.length; k++) if (mark[k]! - mark[k - 1]! > 1e-9) sheet.push({ pts: [at(mark[k - 1]!, 0), at(mark[k]!, 0), at(mark[k]!, s.t), at(mark[k - 1]!, s.t)], face: false });
  return { sheet, punch: punchOf(m).map((l) => l.map(([y, z]): P2 => [y, z + dz])), die: dieOf(m, s.t) };
}

/** 접은 판의 겉(공간)을 나눈 조각. now는 이 걸음에 접은 띠 */
export interface Facet {
  pts: V3[];
  rim: boolean[];
  now: boolean;
}
/** 걸음 i까지 접은 판과, 그 걸음에서 앞으로 놓인 쪽과 위 */
export function shapeAfter(s: Sheet, steps: readonly Fold[], i: number): { facets: Facet[]; front: V3; up: V3 } {
  const g = groupAt(s, steps[i]!);
  const part = s.groups[g]!.parts[0]!;
  const psi = anglesOf(s, doneBy(s, steps, i));
  const f = framesOf(s, psi)[part]!;
  const sign = Math.sign(s.links[part]!.x1 - s.links[part]!.x0) * steps[i]!.front;
  const now = s.groups[g]!.parts;
  return { facets: lay(s, psi).map(({ tile, p }) => ({ pts: p, rim: tile.rim, now: now.includes(tile.part) })), front: mix(f.x, sign, f.x, 0), up: mix(f.n, s.groups[g]!.up ? 1 : -1, f.n, 0) };
}
/** 걸음 i까지 접힌 각 */
const doneBy = (s: Sheet, steps: readonly Fold[], i: number): ((g: number) => number) => {
  const done = new Set(steps.slice(0, i + 1).map((x) => groupAt(s, x)));
  return (g) => (done.has(g) ? s.groups[g]!.angle : 0);
};
/** 걸음 i까지 접은 판을 두른 상자: 가운데 판에 놓인 굽힘선(없으면 가장자리)의 방향이 가로다 */
export function sizeAfter(s: Sheet, steps: readonly Fold[], i: number): V3 {
  let e: P2 = [1, 0];
  let l = 0;
  const put = (d: P2, n: number): void => {
    if (n > l + 1e-6) [e, l] = [d, n];
  };
  for (const x of s.tiles) if (x.part === s.root) x.pts.forEach((p, k) => {
    const q = x.pts[(k + 1) % x.pts.length]!;
    const n = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (x.rim[k]) put([(q[0] - p[0]) / n, (q[1] - p[1]) / n], n);
  });
  s.links.forEach(({ from, join }, n) => from === s.root && join && put(join.u, lengthOf(s.bends[s.parts[n]!]!.runs)));
  const all = lay(s, anglesOf(s, doneBy(s, steps, i))).flatMap(({ p, n }) => p.flatMap((v, k) => [v, add(v, n[k]!, -s.t)]));
  const ext = (a: V3): number => {
    const h = all.map((v) => dot(v, a));
    return most(h) - least(h);
  };
  return [ext([e[0], e[1], 0]), ext([-e[1], e[0], 0]), ext([0, 0, 1])];
}
