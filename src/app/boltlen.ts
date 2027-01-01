/**
 * 볼트의 종류를 줄이기(618차 — 순수, DOM 없음): 체결 부품 표(fasttable.ts)의 볼트마다 되는 길이의 범위를 내고, 살 수 있는 길이 가운데 모든 볼트를 채우는 가장 적은 종류를 고른다. 화면은 boltlenview.ts, 파일은 boltlenpaper.ts.
 *
 * - 볼트와 죄는 것을 읽는 셈은 체결 부품 표의 것 그대로다. 앞뒤로 비어 있는 만큼은 워커가 잰다(wrench.ts roomsOf)
 * - 물릴 길이 · 띄울 거리 · 너트 밖으로 나올 길이 · 살 수 있는 길이는 사람이 넣은 것만 쓴다. 쓰는 것이 비었으면 셈하지 않고 무엇이 비었는지 돌려준다
 * - 틀린다면 「안 된다」 쪽으로 틀린다: 구멍 입구와 볼트 끝의 모따기는 물리는 길이에 넣지 않고, 조이는 사이에 살이 없는 틈은 없어질 수 있다고 본다(그만큼 끝이 더 들어간다)
 * - 종류의 수가 같으면 지금과 다른 볼트가 적은 쪽이다
 *
 * 일의 양: 볼트마다 한 번 범위를 내고, 묶음마다 살 수 있는 길이의 수의 제곱. 구멍을 깊게 해 보는 것은 같은 꼴의 구멍마다 그 셈을 길이의 수만큼 더
 */
import type { Pass } from './fasten';
import type { Fastened, Joint } from './fasttable';
import { COARSE, readName } from './fastname';
import type { Fmt } from './display';
import type { Reach, Room } from './wrench';

/** 사람이 넣는 것: 가장 적게 물릴 길이(지름의 배), 구멍의 바닥과 다른 부품에서 띄울 거리, 너트 밖으로 나올 가장 짧은 · 긴 길이(mm). 비었으면 null */
export interface Limits {
  held: number | null;
  clear: number | null;
  least: number | null;
  most: number | null;
}
/** 물린 데: 너트 · 모자 너트 · 막힌 나사 구멍 · 뚫린 나사 구멍 */
export type How = 'nut' | 'cap' | 'blind' | 'tap';
/** 셈하지 않는 까닭: shoulder 어깨 볼트, loose 물린 데를 찾지 못함, clash 이름의 호칭이나 길이가 잰 것과 다름, nut 너트의 호칭이 다름, mixed 너트와 나사 구멍에 함께 물림, hole 나사 구멍의 끝을 읽지 못함, pierced 물리기 전에 다른 부품을 뚫고 있음, away 볼트가 닿지 않은 너트가 같은 축의 끝 쪽에 있음 */
export type Skip = 'shoulder' | 'loose' | 'clash' | 'nut' | 'mixed' | 'hole' | 'pierced' | 'away';
/** 볼트 하나. 길이는 mm이고 길이를 재는 자리(머리 밑, 접시머리는 머리 위)에서 */
export interface Bolt {
  joint: number;
  /** 지금 길이와 나사의 지름 */
  now: number;
  d: number;
  how: How;
  /** 나사가 물리는 벽들(머리 쪽부터)과, 너트의 끝이나 구멍의 바닥 */
  walls: [number, number][];
  to: number;
  /** 조이면 없어질 수 있는 틈 */
  gap: number;
  /** 물리지 않는 끝(모따기)의 길이 */
  point: number;
  /** 그려진 나사의 길이(끝에서 잰 것). 그려지지 않았으면 null */
  thread: number | null;
  room: Room | null;
  skip: Skip | null;
  /** 길이 at이면 조일 공구가 나빠져 hi까지만 늘린다(620차 — boltswap.ts capTools). by는 공구를 막힌 다른 볼트(제 공구면 null), why는 그 까닭의 토막들 */
  tool?: { hi: number; at: number; by: number | null; why: (f: Fmt) => string[] };
}
/** 범위의 끝을 정한 것. 아래: held 물릴 길이, least 너트 밖. 위: most 너트 밖, floor 구멍의 바닥, ahead 끝 쪽의 부품, behind 머리 쪽에 뺄 자리, shank 나사를 내지 않은 자루, pair 함께 늘리는 다른 볼트, tool 조일 공구 */
export type Edge = 'held' | 'least' | 'most' | 'floor' | 'ahead' | 'behind' | 'shank' | 'pair' | 'tool';
export interface Range {
  lo: number;
  hi: number;
  low: Edge;
  high: Edge | null;
  /** 구멍이 얕아 물릴 길이가 이만큼 모자란다(그러면 lo는 끝없음) */
  short: number;
}

/** 이보다 작은 차이는 셈의 끝자리다(mm) */
const HAIR = 1e-3;
/** 같은 길이로 볼 차이 */
export const alike = (a: number, b: number): boolean => Math.abs(a - b) <= Math.max(0.02, 2e-4 * Math.max(a, b));

// ───────────────────────── 읽기 ─────────────────────────

/** 나사 구멍의 벽들에서 나사가 물리는 데와 바닥. 첫 나사 벽보다 가늘어지면 거기가 바닥이고, 굵어진 데에는 물리지 않는다 */
export function threadsOf(p: Pass, d: number): { walls: [number, number][]; to: number; blind: boolean } | null {
  const list = p.walls ?? [];
  const at = list.findIndex((w) => w.d <= 1.005 * d);
  if (at < 0) return null;
  const first = list[at]!;
  const walls: [number, number][] = [];
  let to = first.hi;
  for (const w of list.slice(at)) {
    if (w.d < 0.995 * first.d) return { walls, to: w.lo, blind: true };
    if (w.d <= 1.005 * first.d) walls.push([w.lo, w.hi]);
    to = Math.max(to, w.hi);
  }
  return { walls, to, blind: !!p.blind };
}
/** 볼트들(머리가 있는 것만)과, 머리가 없어 보지 않는 것의 수 */
export function boltsOf(joints: readonly Joint[], mm: number): { bolts: Bolt[]; headless: number } {
  const bolts: Bolt[] = [];
  let headless = 0;
  joints.forEach((j, joint) => {
    const f = j.bolt.found;
    if (j.bolt.kind !== 'bolt' || !f) {
      headless++;
      return;
    }
    const d = j.thread * mm;
    const tail = j.into.map((q) => j.passes[q.at]!);
    const nuts = tail.filter((p) => p.make === 'nut');
    const taps = tail.filter((p) => p.make !== 'nut').map((p) => threadsOf(p, j.thread));
    const end = tail[tail.length - 1];
    const cap = nuts.some((p) => j.caps.includes(p.seat));
    const last = f.steps?.length ? f.steps.reduce((m, q) => (q.hi > m.hi ? q : m)) : null;
    // 가는 데가 골지름보다도 가늘면 나사가 아니라 끝을 깎은 것이다
    const dog = !!last && last.d < 0.78 * f.d;
    const walls = (nuts.length ? nuts.map((p): [number, number] => [p.lo, p.hi]) : taps.flatMap((t) => t?.walls ?? [])).map(([a, b]): [number, number] => [a * mm, b * mm]);
    const skip: Skip | null = f.shoulder ? 'shoulder' : j.bolt.clash.some((c) => c.what !== 'kind') ? 'clash' : !end ? 'loose' : nuts.length && taps.length ? 'mixed' : j.flags.some((q) => q.what === 'nut') ? 'nut' : !nuts.length && (taps.some((t) => !t?.walls.length) || tail.some((p) => p.open)) ? 'hole' : null;
    const tap = taps[taps.length - 1];
    bolts.push({
      joint, now: f.hi * mm, d, skip, walls, room: null,
      how: nuts.length ? (cap ? 'cap' : 'nut') : tap?.blind ? 'blind' : 'tap',
      to: (nuts.length ? end!.hi : (tap?.to ?? 0)) * mm,
      gap: Number(j.flags.find((q) => q.what === 'gap')?.a ?? 0) * mm,
      point: (dog ? f.hi - last!.lo : (f.point ?? 0)) * mm,
      thread: last && !dog && last.d < 0.97 * f.d ? (f.hi - last.lo) * mm : null,
    });
  });
  return { bolts, headless };
}
/** 워커에 물을 것: 볼트마다 앞뒤로 비어 있는 만큼 */
export function reachOf(b: Bolt, j: Joint, mm: number): Reach {
  const f = j.bolt.found!;
  const past = new Map<number, number | null>();
  for (const p of j.passes) {
    const had = past.get(p.seat);
    past.set(p.seat, had === null ? null : Math.max(had ?? -Infinity, p.hi * mm));
  }
  if (b.how === 'blind' || b.how === 'cap') past.set(j.passes[j.into[j.into.length - 1]!.at]!.seat, null);
  const sunk = f.head === 'sunk';
  return {
    o: f.o.map((c) => c * mm) as Reach['o'], a: f.a, seat: j.bolt.seat, own: [j.bolt.seat, ...j.into.flatMap((q) => (q.how === 'nut' ? [q.seat] : [])), ...j.washers.flat()],
    r: b.d / 2, head: { r: ((f.head === 'hex' ? f.wide / Math.sqrt(3) : f.wide / 2) * mm), hi: sunk ? 0 : f.high * mm }, from: b.walls[0]?.[0] ?? b.now, past: [...past],
  };
}

/** 앞뒤를 잰 뒤에야 아는 까닭 */
export function unsure(b: Bolt, t: Pick<Fastened, 'items' | 'joints'>): Skip | null {
  if (!b.room) return b.skip;
  if (b.room.pierced !== null) return 'pierced';
  const next = b.room.ahead && t.items.find((x) => x.seat === b.room!.ahead!.seat && x.kind === 'nut')?.found;
  if (!next) return null;
  const { o, a } = t.joints[b.joint]!.bolt.found!;
  const w = next.o.map((c, k) => c - o[k]!);
  const h = w.reduce((n, c, k) => n + c * a[k]!, 0);
  return Math.hypot(...(w.map((c, k) => c - a[k]! * h) as [number, number, number])) < 0.25 * next.d ? 'away' : null;
}

// ───────────────────────── 범위 ─────────────────────────

/** 이 볼트들을 셈하는 데 쓰는데 비어 있는 것 */
export function missing(bolts: readonly Bolt[], l: Limits): (keyof Limits)[] {
  const need = new Set<keyof Limits>();
  for (const b of bolts) {
    if (b.skip) continue;
    if (b.how === 'nut') ['least' as const, 'most' as const].forEach((k) => need.add(k));
    else need.add('held');
    if (b.how === 'blind' || b.how === 'cap' || b.room?.ahead) need.add('clear');
  }
  return (['held', 'clear', 'least', 'most'] as const).filter((k) => need.has(k) && l[k] === null);
}
/** 되는 길이의 범위. deeper는 막힌 구멍을 그만큼 깊게 했을 때 */
export function rangeOf(b: Bolt, l: Limits, deeper = 0): Range {
  const walls = b.walls.map((w, i): [number, number] => [w[0], w[1] + (i === b.walls.length - 1 ? deeper : 0)]);
  let [lo, low, short]: [number, Edge, number] = [0, 'held', 0];
  if (b.how === 'nut') [lo, low] = [b.to + l.least!, 'least'];
  else {
    let left = l.held! * b.d;
    lo = walls[0]![0];
    for (const [p, q] of walls) {
      if (left <= HAIR) break;
      lo = p + Math.min(left, q - p);
      left -= q - p;
    }
    if (left > HAIR) [lo, short] = [Infinity, left];
    else lo += b.point;
  }
  let [hi, high]: [number, Edge | null] = [Infinity, null];
  const cap = (v: number, why: Edge): void => {
    if (v < hi) [hi, high] = [v, why];
  };
  if (b.how === 'nut') cap(b.to + l.most! - b.gap, 'most');
  if (b.how === 'blind' || b.how === 'cap') cap(b.to + deeper - l.clear! - b.gap, 'floor');
  if (b.room?.ahead) cap(b.room.ahead.z - l.clear! - b.gap, 'ahead');
  // 지금 것도 곧게 뺄 수 없으면 다른 부품보다 먼저 끼우는 볼트다: 그보다 길게만 하지 않는다
  if (b.room?.behind) cap(Math.max(b.room.behind.z, b.now), 'behind');
  if (b.thread !== null) cap(walls[0]![0] + b.thread - b.gap, 'shank');
  if (b.tool) cap(Math.max(b.tool.hi, b.now), 'tool');
  return { lo, hi, low, high, short };
}
export const fitsIn = (v: number, r: Range): boolean => v >= r.lo - HAIR && v <= r.hi + HAIR;

// ───────────────────────── 묶기 ─────────────────────────

/** 합쳐도 되는 것을 가르는 것: 호칭 · 피치 · 머리 · 강도 등급 · 재질. 적히지 않은 것과 적힌 것은 다른 것으로 친다 */
export interface Mark {
  pitch: string;
  grade: string;
  material: string;
}
/** 이름에 적힌 강도 등급. 「M8x10.9」의 10.9처럼 곱셈표 뒤의 수는 길이다 */
export function gradeOf(text: string): string {
  const t = text.normalize('NFKC');
  const steel = [...t.matchAll(/(^|[^\d.,])(4\.6|4\.8|5\.6|5\.8|6\.8|8\.8|9\.8|10\.9|12\.9)(?![\d.,]*\d)/g)].find((m) => !/[x×*X] ?$/.test(t.slice(0, m.index + m[1]!.length)));
  const other = /\bA([1-5])[- ]?(50|60|70|80|100)\b/i.exec(t) ?? /\bgrade ?([258])\b/i.exec(t);
  return steel ? steel[2]! : other ? (other[2] ? `A${other[1]}-${other[2]}` : `Grade ${other[1]}`) : '';
}
/** 이름에 적힌 것. 보통 나사의 피치는 적지 않은 것과 같다 */
export function markOf(text: string, material: string): Mark {
  const { d, pitch, tpi } = readName(text);
  const plain = COARSE.find(([m]) => m === d)?.[1];
  return { pitch: pitch !== undefined && pitch !== plain ? String(pitch) : tpi ? `${tpi} TPI` : '', grade: gradeOf(`${text} ${material}`), material: material.trim() };
}
export interface Group {
  /** 첫 볼트(이름과 머리는 그것의 것) */
  first: Joint;
  mark: Mark;
  bolts: Bolt[];
  /** 지금 쓰인 길이들(짧은 것부터) */
  lengths: number[];
}
/** 길이들을 짧은 것부터. 같은 것은 하나로 */
export const distinct = (l: readonly number[]): number[] => [...l].sort((a, b) => a - b).reduce<number[]>((m, v) => (m.length && alike(m[m.length - 1]!, v) ? m : [...m, v]), []);
export function groupsOf(bolts: readonly Bolt[], joints: readonly Joint[], markAt: (seat: number) => Mark): Group[] {
  const out: Group[] = [];
  const near = (a: number, b: number): boolean => Math.abs(a - b) <= 2e-3 * Math.max(a, b);
  for (const b of bolts) {
    const j = joints[b.joint]!;
    const mark = markAt(j.bolt.seat);
    const same = ({ first: { bolt: q }, mark: m }: Group): boolean => {
      const x = j.bolt;
      return (q.size || x.size ? q.size?.label === x.size?.label : near(q.d, x.d)) && q.head === x.head && !q.plain === !x.plain && near(q.wide, x.wide) && near(q.high, x.high) && q.found!.drive?.how === x.found!.drive?.how && m.pitch === mark.pitch && m.grade === mark.grade && m.material === mark.material;
    };
    const had = out.find(same);
    if (had) had.bolts.push(b);
    else out.push({ first: j, mark, bolts: [b], lengths: [] });
  }
  for (const g of out) g.lengths = distinct(g.bolts.map((b) => b.now));
  const size = (g: Group): number => g.first.bolt.size?.d ?? g.bolts[0]!.d;
  return out.sort((p, q) => size(p) - size(q) || p.first.bolt.seat - q.first.bolt.seat);
}

// ───────────────────────── 가장 적은 종류 ─────────────────────────

/** 볼트 하나의 답: to는 바꿀 길이(그대로면 now), stuck은 살 수 있는 길이 가운데 맞는 것이 없어 그대로 둔 것, fixed는 바꾸지 않기로 했거나 셈하지 못한 것 */
export interface Say {
  bolt: Bolt;
  range: Range | null;
  to: number;
  stuck: boolean;
  fixed: boolean;
  /** 지금 길이가 범위 안인지(셈하지 못했으면 null) */
  fine: boolean | null;
}
export interface Plan {
  says: Say[];
  /** 바꾼 뒤의 길이들 */
  after: number[];
  changed: number;
  /** 한 길이로 모을 수 없는 볼트들(says의 차례): 이들은 둘씩 겹치는 길이가 없어 이 수보다 줄지 않는다 */
  apart: number[];
}
/**
 * 줄 위의 점으로 구간을 모두 찌르기: 살 수 있는 길이의 번호 0 ~ n−1과, 볼트마다의 [처음, 끝] 번호. 점의 수가 가장 적고, 그 가운데 worth의 합이 가장 큰 것.
 * 한 점에서 다음 점으로 건너뛸 수 있는 것은 그 사이에 통째로 든 구간이 없을 때다
 */
export function stab(n: number, spans: readonly (readonly [number, number])[], worth: readonly number[]): number[] {
  if (!spans.length) return [];
  /** i번 점 뒤에 처음 끝나는 구간의 끝: 다음 점은 거기까지 */
  const due = Array.from({ length: n + 1 }, (_, i) => spans.reduce((m, [a, b]) => (a >= i ? Math.min(m, b) : m), Infinity));
  const best: { many: number; worth: number; from: number }[] = [];
  for (let j = 0; j < n; j++) {
    let top = { many: Infinity, worth: -Infinity, from: -1 };
    for (let i = -1; i < j; i++) {
      if (j > due[i + 1]!) continue;
      const p = i < 0 ? { many: 0, worth: 0 } : best[i]!;
      const x = { many: p.many + 1, worth: p.worth + worth[j]!, from: i };
      if (x.many < top.many || (x.many === top.many && x.worth > top.worth)) top = x;
    }
    best.push(top);
  }
  let end = -1;
  best.forEach((x, j) => {
    if (due[j + 1] === Infinity && (end < 0 || x.many < best[end]!.many || (x.many === best[end]!.many && x.worth > best[end]!.worth))) end = j;
  });
  const out: number[] = [];
  for (let j = end; j >= 0; j = best[j]!.from) out.unshift(j);
  return out;
}
/** 묶음 하나: buy는 살 수 있는 길이들(mm), keep은 바꾸지 않을 볼트, tighter는 볼트마다 더 낮춘 위 끝(함께 늘리면 서로 부딪히는 볼트), deeper는 구멍을 깊게 해 본 볼트들 */
export function planOf(bolts: readonly Bolt[], l: Limits, buy: readonly number[], keep: (b: Bolt) => boolean, tighter: ReadonlyMap<Bolt, number> = new Map(), deeper: { bolts: ReadonlySet<Bolt>; by: number } | null = null): Plan {
  const list = distinct(buy);
  const at = (v: number): number => list.findIndex((x) => alike(x, v));
  const says = bolts.map((bolt): Say & { span: [number, number] | null } => {
    const range = bolt.skip ? null : rangeOf(bolt, l, deeper?.bolts.has(bolt) ? deeper.by : 0);
    const top = tighter.get(bolt);
    if (range && top !== undefined && top < range.hi) Object.assign(range, { hi: top, high: 'pair' });
    const fine = range && fitsIn(bolt.now, range);
    const fixed = !range || keep(bolt);
    const now = at(bolt.now);
    const ok = fixed ? [] : list.flatMap((v, i) => (fitsIn(v, range!) ? [i] : []));
    const stuck = !fixed && !ok.length;
    return { bolt, range, to: bolt.now, stuck, fixed, fine, span: ok.length ? [ok[0]!, ok[ok.length - 1]!] : now >= 0 ? [now, now] : null };
  });
  const spans = says.flatMap((x) => (x.span ? [x.span] : []));
  const worth = list.map((_, i) => says.reduce((n, x) => n + Number(!x.fixed && !x.stuck && at(x.bolt.now) === i && i >= x.span![0] && i <= x.span![1]), 0));
  const picks = stab(list.length, spans, worth);
  for (const x of says) {
    if (x.fixed || x.stuck) continue;
    const mine = picks.filter((i) => i >= x.span![0] && i <= x.span![1]);
    if (mine.some((i) => i === at(x.bolt.now))) continue;
    x.to = mine.map((i) => list[i]!).reduce((m, v) => (Math.abs(v - x.bolt.now) < Math.abs(m - x.bolt.now) ? v : m));
  }
  // 둘씩 겹치지 않는 구간들: 끝이 가장 이른 것부터 하나씩
  const apart: number[] = [];
  let last = -1;
  const order = says.map((_, i) => i).filter((i) => says[i]!.span).sort((a, b) => says[a]!.span![1] - says[b]!.span![1] || says[b]!.span![0] - says[a]!.span![0]);
  for (const i of order) if (says[i]!.span![0] > last) {
    apart.push(i);
    last = says[i]!.span![1];
  }
  const out = says.map(({ span: _, ...x }) => x);
  return { says: out, after: distinct(out.map((x) => x.to)), changed: out.filter((x) => !alike(x.to, x.bolt.now)).length, apart };
}

// ───────────────────────── 함께 늘리는 볼트 ─────────────────────────

type V3 = [number, number, number];
/** 두 선분 사이의 거리 */
function apartBy(p: V3, q: V3, r: V3, s: V3): number {
  const at = (a: V3, b: V3, k: number): V3 => a.map((v, i) => v + (b[i]! - v) * k) as V3;
  const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const near = (x: V3, a: V3, b: V3): number => {
    const e = sub(b, a);
    return Math.min(1, Math.max(0, dot(sub(x, a), e) / (dot(e, e) || 1)));
  };
  const [u, v, w] = [sub(q, p), sub(s, r), sub(p, r)];
  const [a, b, c, d, e] = [dot(u, u), dot(u, v), dot(v, v), dot(u, w), dot(v, w)];
  const det = a * c - b * b;
  let k = det > 1e-12 * a * c ? Math.min(1, Math.max(0, (b * e - c * d) / det)) : 0;
  const m = near(at(p, q, k), r, s);
  k = near(at(r, s, m), p, q);
  return Math.hypot(...sub(at(p, q, k), at(r, s, near(at(p, q, k), r, s))));
}
/** 함께 늘린 두 볼트의 늘어난 데끼리 띄울 거리보다 가까워지는지. 두 쪽이 저마다는 지금의 상대와 떨어져 있다(roomsOf) */
function meet(x: Say, y: Say, joints: readonly Joint[], mm: number, clear: number): boolean {
  const [p, q] = [x, y].map((s) => {
    const f = joints[s.bolt.joint]!.bolt.found!;
    const at = (h: number): V3 => f.o.map((c, k) => c * mm + f.a[k]! * h) as V3;
    return { a: f.a, from: at(s.bolt.now), to: at(s.to + s.bolt.gap), r: s.bolt.d / 2 };
  }) as [{ a: V3; from: V3; to: V3; r: number }, { a: V3; from: V3; to: V3; r: number }];
  const lined = Math.hypot(p.a[1] * q.a[2] - p.a[2] * q.a[1], p.a[2] * q.a[0] - p.a[0] * q.a[2], p.a[0] * q.a[1] - p.a[1] * q.a[0]) < 1e-3;
  if (!lined) return apartBy(p.from, p.to, q.from, q.to) < p.r + q.r + clear;
  // 나란한 것은 옆으로 비켜 있으면 닿지 않고, 아니면 축을 따라 잰다
  const on = (v: V3): number => (v[0] - p.from[0]) * p.a[0] + (v[1] - p.from[1]) * p.a[1] + (v[2] - p.from[2]) * p.a[2];
  const h = on(q.from);
  const side = Math.hypot(...([0, 1, 2].map((k) => q.from[k]! - p.from[k]! - p.a[k]! * h) as V3));
  if (side >= p.r + q.r) return false;
  const [lo, hi] = [Math.min(h, on(q.to)), Math.max(h, on(q.to))];
  return lo < on(p.to) + clear && hi > -clear;
}
/** 모든 묶음. 함께 늘리면 서로 부딪히는 두 볼트는, 한쪽을 살 수 있는 길이마다로 눌러 보고 그때 다른 쪽이 늘 수 있는 데까지로 눌러 가장 나은 것을 고른다 */
export function planAll(groups: readonly Group[], joints: readonly Joint[], mm: number, l: Limits, buys: readonly (readonly number[])[], keep: (b: Bolt) => boolean): { plans: Plan[]; pairs: number } {
  const top = new Map<Bolt, number>();
  const home = new Map(groups.flatMap((g, i) => g.bolts.map((b) => [b, i] as const)));
  const solve = (i: number, t: ReadonlyMap<Bolt, number>): Plan => planOf(groups[i]!.bolts, l, buys[i]!, keep, t);
  const cost = (p: Plan): number => p.after.length * 1e6 + p.says.filter((s) => s.stuck).length * 1e4 + p.changed;
  const plans = groups.map((_, i) => solve(i, top));
  const longer = (x: Say): boolean => x.to > x.bolt.now && !alike(x.to, x.bolt.now);
  let pairs = 0;
  for (;;) {
    const list = plans.flatMap((p) => p.says.filter(longer));
    const hit = list.flatMap((x, i) => list.slice(i + 1).flatMap((y) => (meet(x, y, joints, mm, l.clear ?? 0) ? [[x, y] as const] : [])))[0];
    if (!hit) return { plans, pairs };
    pairs++;
    const [x, y] = hit;
    const [gx, gy] = [home.get(x.bolt)!, home.get(y.bolt)!];
    const some = (q: Say, i: number): number[] => [q.bolt.now, ...distinct(buys[i]!).filter((v) => v > q.bolt.now && v <= (top.get(q.bolt) ?? Infinity))];
    const tries = some(x, gx).map((v) => {
      const t = new Map(top).set(x.bolt, v);
      t.set(y.bolt, some(y, gy).filter((u) => u === y.bolt.now || v === x.bolt.now || !meet({ ...x, to: v }, { ...y, to: u }, joints, mm, l.clear ?? 0)).reduce((m, u) => Math.max(m, u), 0));
      const a = solve(gx, t);
      const b = gy === gx ? a : solve(gy, t);
      return { t, a, b, cost: cost(a) + (gy === gx ? 0 : cost(b)) };
    });
    const best = tries.reduce((m, q) => (q.cost < m.cost ? q : m));
    for (const b of [x.bolt, y.bolt]) top.set(b, best.t.get(b)!);
    plans[gx] = best.a;
    plans[gy] = best.b;
  }
}

// ───────────────────────── 막는 자리 ─────────────────────────

/** 같은 구멍들을 by만큼 깊게 하면 종류가 after개로 준다. to는 그때 그 볼트들이 들 길이 */
export interface Deeper {
  bolts: Bolt[];
  by: number;
  after: number;
}
/** 막힌 구멍을 얼마나 깊게 하면 한 종류가 주는지: 같은 꼴의 구멍(rowOf가 같은 볼트들)마다, 가장 적게 깊게 하는 것. 구멍 밑에 살이 남는지는 보지 않는다 */
export function deeperOf(g: Group, plan: Plan, l: Limits, buy: readonly number[], keep: (b: Bolt) => boolean, rowOf: (b: Bolt) => unknown): Deeper[] {
  const rows = new Map<unknown, Bolt[]>();
  for (const x of plan.says) if (!x.fixed && x.range && x.bolt.how === 'blind' && (x.range.high === 'floor' || x.range.short)) rows.set(rowOf(x.bolt), [...(rows.get(rowOf(x.bolt)) ?? []), x.bolt]);
  const list = distinct(buy);
  return [...rows.values()].flatMap((bolts): Deeper[] => {
    const own = new Set(bolts);
    /** 살 수 있는 길이마다, 그것이 들려면 깊게 해야 하는 만큼(여럿이면 가장 큰 것) */
    const tries = list.flatMap((v) => {
      const by = bolts.reduce((m, b) => {
        const r = rangeOf(b, l);
        return Math.max(m, r.short, v - (b.to - l.clear! - b.gap));
      }, 0);
      return by > HAIR ? [by] : [];
    });
    for (const by of distinct(tries)) {
      const next = planOf(g.bolts, l, buy, keep, new Map(), { bolts: own, by });
      if (next.after.length < plan.after.length) return [{ bolts, by, after: next.after.length }];
    }
    return [];
  }).sort((p, q) => p.after - q.after || p.by - q.by);
}
