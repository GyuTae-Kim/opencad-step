/**
 * 이어 움직이기의 물음과 말(620차 — 순수, DOM 없음): 끼움(fits.ts)에서 찾은 축을 이음의 후보로 묶고, 사람이 고른 이음을 평면의 기구(linkage.ts)로 옮기고, 화면(linkview.ts) · PDF · CSV · 엑셀(linkpaper.ts)이 함께 쓰는 말을 둔다.
 *
 * - 후보를 보일 뿐 이음을 정하지 않는다. 가만히 있는 부품도 사람이 고른다
 * - 축이 모두 나란하고 미끄럼이 그 축에 수직일 때만 셈한다. 아니면 어느 이음 때문인지 말하고 하지 않는다
 * - 자유가 남거나 이음이 넘치면 몇인지 말하고 셈하지 않는다. 한 축에 둘로 나뉜 이음(좌우의 핀)과 나란한 두 가이드는 하나로 센다
 * - 맞물림(622차)의 비는 사람이 넣은 잇수나 지름에서만 온다. 두 톱니의 축을 함께 잡은 부품은 이음에서 찾고, 비가 맞지 않는 닫힌 고리는 풀지 않고 어느 맞물림인지 말한다
 * - 벨트 · 체인(624차)은 도는 쪽만 다른 같은 비고, 나사와 너트는 도는 쪽이 한 바퀴에 리드만큼 축을 따라 간다. 나사의 축이 기구의 평면에 누우면 도는 것을, 평면에 수직이면 가는 것을 가짜 링크로 셈하고 자리를 옮길 때 제 모양으로 되돌린다(Odd)
 * - 한 이음에서 제 축으로만 돌 수 있는 둥근 핀은 어느 쪽과 함께 돌아도 모양이 같다: 짝과 함께 움직이는 것으로 보고 그렇게 말한다
 */
import type { Viewer3d } from 'opencad-viewer3d';
import type { Annotation3d } from 'opencad-viewer3d/annotate';
import type { Fmt } from './display';
import type { StepDoc } from './doc';
import type { Fit } from './fits';
import { fmtCount } from './format';
import type { LinkAsk, LinkGap, LinkHit, LinkHits, NearPart } from './linksweep';
import { shapeOf } from './moldshape';
import { countOf, type Drive, type Gear, type Join, type Mech, type P2, type Path, type Pose, type Side } from './linkage';
import { poseMatrix, posed, type V3 } from './moveask';
import { type Band, bandsOf } from './teeth';
import { safeLocalStorage } from './theme';

const dot = (a: ArrayLike<number>, b: ArrayLike<number>): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const sub = (a: ArrayLike<number>, b: ArrayLike<number>): V3 => [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
const unit = (a: V3): V3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
/** 점 p에서 축까지 */
const offAxis = (p: V3, o: V3, a: V3): number => len(cross(sub(p, o), a));
/** 나란하거나 수직이라고 볼 각(라디안 — 0.11°) */
const LEAN = 2e-3;

// ───────────────────────── 이음 ─────────────────────────

/** gear 바깥 톱니끼리 · ring 첫 부품이 둘째 부품의 안쪽 톱니에 · rack 첫 부품이 톱니, 둘째 부품이 랙 · belt 벨트나 체인(같은 쪽) · cross 엇건 벨트(반대쪽) · screw 첫 부품이 나사, 둘째 부품이 너트 */
export type GearKind = 'gear' | 'ring' | 'rack' | 'belt' | 'cross' | 'screw';
export type TieKind = 'pin' | 'slide' | 'weld' | GearKind;
export const isGear = (k: TieKind): k is GearKind => k !== 'pin' && k !== 'slide' && k !== 'weld';
/** 넣는 수가 하나인 것: 랙은 톱니의 지름, 나사는 리드 */
export const isLone = (k: TieKind): k is 'rack' | 'screw' => k === 'rack' || k === 'screw';
/** 이음 하나. 부품은 그 부품의 첫 그물의 id로 적는다 */
export interface Tie {
  kind: TieKind;
  /** 축 위의 점과 방향(붙음과 나사가 아닌 맞물림이면 쓰지 않는다) */
  o: V3;
  a: V3;
  parts: string[];
  /** 지름의 틈(장면 단위). 끼움에서 온 것이 아니면 0 */
  gap: number;
  /** 맞물림: 사람이 넣은 두 부품의 잇수나 피치원 지름. 랙이면 첫째가 톱니의 피치원 지름, 나사면 첫째가 리드(장면 단위) */
  teeth?: [number, number];
  /** 랙: 앱이 본 것과 반대쪽 이가 맞물린다(사람이 뒤집었다). 나사: 왼나사 */
  flip?: true;
}
/** 끼움에서 찾은 축 하나: 그 축에 끼워졌거나 맞댄 부품들 */
export interface Site {
  o: V3;
  a: V3;
  /** 가장 가는 지름 */
  d: number;
  gap: number;
  parts: string[];
}
/** 끼움들을 축마다 묶는다: 한 부품을 함께 지나고 축이 같은 것끼리. 같은 축에 있어도 이어지지 않은 것은 따로다 */
export function sitesOf(list: readonly Fit[], ids: readonly string[], partOf: (mesh: string) => string): Site[] {
  const own = list.map((f) => ({ f, parts: [partOf(ids[f.a]!), partOf(ids[f.b]!)] })).filter((x) => x.parts[0] !== x.parts[1]);
  const out: (Site & { off: number; many: number })[] = [];
  const same = (s: Site & { off: number }, f: Fit, parts: readonly string[]): boolean => parts.some((p) => s.parts.includes(p)) && len(cross(s.a, unit(f.dir))) < LEAN && offAxis(f.at, s.o, s.a) <= s.off + f.off + 1e-3 * Math.min(s.d, f.da, f.db);
  for (const { f, parts } of own) {
    const hit = out.filter((s) => same(s, f, parts));
    const gap = f.kind === 'pin' ? Math.max(0, f.db - f.da) : 0;
    const one = { o: [...f.at] as V3, a: unit(f.dir), d: Math.min(f.da, f.db), gap, off: f.off, parts: [...new Set(parts)], many: 1 };
    for (const s of hit) {
      // 축은 묶인 끼움들의 가운데: 틈이 있으면 저마다 조금씩 비켜 있다
      const way = sub(s.o, one.o);
      const side = sub(way, one.a.map((c) => c * dot(way, one.a)) as V3);
      one.o = one.o.map((c, k) => c + (side[k]! * s.many) / (s.many + one.many)) as V3;
      Object.assign(one, { d: Math.min(one.d, s.d), gap: Math.max(one.gap, s.gap), off: Math.max(one.off, s.off), parts: [...new Set([...s.parts, ...one.parts])], many: one.many + s.many });
      out.splice(out.indexOf(s), 1);
    }
    out.push(one);
  }
  return out.map(({ o, a, d, gap, parts }) => ({ o, a, d, gap, parts }));
}
/** 그 축 둘레로 둥근 부품인지(핀 · 볼트 · 와셔): 축에서 스물넷 쪽으로 뻗은 만큼이 거의 같다. 육각 머리는 1.15배다 */
export function roundAbout(points: Iterable<ArrayLike<number>>, o: V3, a: V3): boolean {
  const e1 = unit(cross(a, Math.abs(a[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
  const e2 = cross(a, e1);
  const far = new Float64Array(24);
  for (const p of points) {
    const w = sub(p, o);
    const [x, y] = [dot(w, e1), dot(w, e2)];
    for (let i = 0; i < 24; i++) far[i] = Math.max(far[i]!, x * Math.cos((i * Math.PI) / 12) + y * Math.sin((i * Math.PI) / 12));
  }
  let [lo, hi] = [Infinity, 0];
  for (const v of far) [lo, hi] = [Math.min(lo, v), Math.max(hi, v)];
  return lo > 0 && hi < 1.3 * lo;
}

// ───────────────────────── 기구로 ─────────────────────────

export interface Motion {
  kind: 'turn' | 'slide';
  o: V3;
  a: V3;
}
export interface Setup {
  ties: readonly Tie[];
  /** 가만히 있는 부품과 끄는 부품 */
  still: ReadonlySet<string>;
  driver: ReadonlySet<string>;
  motion: Motion;
  /** 그 이음의 축 둘레로 둥근 부품인지 */
  round: (part: string, tie: Tie) => boolean;
  /** 부품을 그쪽으로 잰 가장 작은 것과 큰 것(랙이 톱니의 어느 쪽에 있는지) */
  span?: (part: string, way: V3) => [number, number];
}
/** 셈하지 않는 까닭: 말과, 그 말이 가리키는 이음(차례)과 부품 */
export interface Why {
  text: string;
  ties?: number[];
  parts?: string[];
}
export interface Built {
  mech: Mech;
  /** 움직이는 평면: 점 · 두 축 · 수직 */
  plane: { o: V3; u: V3; v: V3; n: V3 };
  /** 부품 → 링크(0 가만히, 1 끄는 것) */
  linkOf: Map<string, number>;
  /** 링크마다의 부품들 */
  parts: string[][];
  /** 식의 이음 → 고른 이음들(차례) */
  from: number[][];
  /** 이음의 자리(식의 이음의 site)마다의 지름의 틈(장면 단위) */
  gaps: number[];
  /** 제 축으로만 돌 수 있어 짝과 함께 움직이는 것으로 본 둥근 부품 */
  idle: { part: string; by: string }[];
  /** 이미 함께 움직이는 것끼리라 쓰지 않은 이음(차례) */
  spare: number[];
  /** 다른 맞물림과 비가 맞아 식에 더하지 않은 맞물림(차례): 유성 톱니의 둘째부터 */
  agreed: number[];
  /**
   * 맞물림마다: 이음의 차례와 두 부품, 축을 잡은 쪽에서 볼 때 첫 부품이 한 바퀴 돌 때 둘째가 도는 바퀴 수(랙과 나사면 가는 길이 — 장면 단위, 랙은 dir 쪽, 나사는 도는 축의 쪽으로). both면 랙이 톱니의 축 양쪽에 걸쳐 있어 어느 쪽 이인지 모른다.
   * 나사면 첫 부품이 도는 쪽이고, screw가 self면 도는 것이 스스로 나아간다. mesh는 이가 맞닿는 것에만 있다
   */
  gears: { tie: number; parts: [string, string]; by: number; rack?: true; both?: true; screw?: 'self' | 'other'; belt?: true; mesh?: [Mate, Mate] }[];
  /** 자세가 평면의 셋이 아닌 링크들(나사 · 축을 따라 오르내리는 것) */
  odd: Map<number, Odd>;
}
/**
 * 평면의 기구에 가짜 링크로 넣은 것(624차). 제 자리는 링크 c에서 본 것이다: spin이면 축(o · a)으로 돌며 한 라디안에 by만큼 나아가고, 아니면 a를 따라 간다.
 * as는 걸림을 볼 때 대신 쓸 링크(없으면 보지 못한다)
 */
export interface Odd {
  c: number;
  o: V3;
  a: V3;
  spin: boolean;
  by: number;
  at: P2;
  as: number | null;
}
/** 맞물린 한쪽의 축(움직이는 평면에서)과 피치원의 반지름. 랙이면 톱니의 축과, 거기서 dir의 왼쪽으로 잰 피치선까지의 거리 */
export interface Mate {
  at: P2;
  r: number;
  dir?: P2;
}
const no = (text: string, more: Omit<Why, 'text'> = {}): { why: Why } => ({ why: { text, ...more } });
const upTo = <T>(l: readonly T[]): T[] => [...new Set(l)];
const even = (a: V3, b: V3): boolean => len(cross(a, b)) < LEAN;
/** 기구가 움직이는 평면의 수직. 나사가 있으면 그 축에 수직인 핀이, 없으면 끄는 것의 축이 정한다 */
export function normalOf(ties: readonly Tie[], motion: Pick<Motion, 'kind' | 'a'>): V3 | null {
  const pins = ties.filter((t) => t.kind === 'pin');
  const screws = ties.filter((t) => t.kind === 'screw');
  const cross1 = pins.find((p) => screws.some((s) => Math.abs(dot(p.a, s.a)) < LEAN));
  return cross1?.a ?? (motion.kind === 'turn' || screws.some((s) => even(s.a, motion.a)) ? motion.a : (pins[0]?.a ?? null));
}

/** 고른 이음을 기구로 옮긴다. 셈할 수 없으면 까닭 */
export function build(setup: Setup): { built: Built } | { why: Why } {
  const { ties, still, driver, motion, round } = setup;
  if (!ties.length) return no('이음을 고르십시오. 끄는 부품이 무엇에 이어져 있는지 골라야 나머지가 함께 움직입니다.');
  if (!still.size) return no('가만히 있는 부품을 하나 이상 고르십시오.');
  const pins = ties.flatMap((t, i) => (t.kind === 'pin' ? [i] : []));
  const n = normalOf(ties, motion);
  if (!n) return no('핀으로 도는 이음이 하나는 있어야 어느 평면에서 움직이는지 압니다.');
  const screws = ties.flatMap((t, i) => (t.kind === 'screw' ? [i] : []));
  /** 나사들의 축. 평면에 수직이면 나사가 평면에서 돌고 너트가 오르내린다(tall). 누워 있으면 너트가 평면에서 가고 나사는 제 축으로 돈다 */
  const long = screws.length ? (motion.kind === 'turn' && even(motion.a, ties[screws[0]!]!.a) ? motion.a : ties[screws[0]!]!.a) : null;
  const tall = !!long && even(long, n);
  const axle = tall ? n : long;
  if (long && (screws.some((i) => !even(ties[i]!.a, long)) || !(tall || Math.abs(dot(long, n)) < LEAN))) return no('나사의 축이 서로 나란하지 않거나 기구의 평면에 비스듬해 셈하지 않습니다.', { ties: screws });
  if (motion.kind === 'slide' && !(tall && even(motion.a, n)) && Math.abs(dot(motion.a, n)) > LEAN) return no('미는 방향이 핀의 축에 수직이 아니라 한 평면에서 움직이지 않습니다.', { ties: [pins[0]!] });
  const bare = ties.flatMap((t, i) => (isGear(t.kind) && !(t.teeth && t.teeth[0] > 0 && (isLone(t.kind) || t.teeth[1] > 0)) ? [i] : []));
  if (bare.length) return no('맞물림의 잇수나 지름, 나사의 리드를 넣으십시오.', { ties: bare });
  /** 누운 나사와 나란한 축의 핀(나사의 받침 · 풀리), 선 나사를 따라 오르내리는 것을 잡는 홈 */
  const spins = (t: Tie): boolean => t.kind === 'pin' && !!axle && !tall && even(t.a, axle);
  const lifts = (t: Tie): boolean => t.kind === 'slide' && tall && even(t.a, n);
  const lean = ties.flatMap((t, i) => (t.kind !== 'pin' && t.kind !== 'slide' || spins(t) || lifts(t) ? [] : (t.kind === 'pin' ? len(cross(t.a, n)) : Math.abs(dot(t.a, n))) > LEAN ? [i] : []));
  if (motion.kind === 'turn' && !even(motion.a, n) && !(axle && even(motion.a, axle))) return no('끄는 축이 핀의 축과 나란하지 않아 한 평면에서 움직이지 않습니다.');
  if (lean.length) return no('축이 나란하지 않은 이음이 있어 셈하지 않습니다. 핀의 축은 모두 나란하고, 미끄럼은 그 축에 수직이어야 합니다.', { ties: lean });

  // 함께 움직이는 것끼리: 가만히 있는 것 · 끄는 것 · 붙은 것
  const [GROUND, DRIVER] = ['\u0000still', '\u0000drive'];
  const up = new Map<string, string>([[GROUND, GROUND], [DRIVER, DRIVER]]);
  const top = (p: string): string => { const q = up.get(p) ?? p; return q === p ? p : top(q); };
  const join = (p: string, q: string): void => void (top(p) === top(q) || up.set(top(q), top(p)));
  for (const p of upTo([...ties.flatMap((t) => t.parts), ...still, ...driver])) up.set(p, p);
  for (const p of still) join(GROUND, p);
  for (const p of driver) join(DRIVER, p);
  for (const t of ties) if (t.kind === 'weld') for (const p of t.parts) join(t.parts[0]!, p);
  if (top(GROUND) === top(DRIVER)) return no('끄는 부품이 가만히 있는 부품이거나 거기에 붙어 있습니다.');
  // 한 이음에만 든 둥근 핀
  const idle: Built['idle'] = [];
  for (const i of pins) {
    const t = ties[i]!;
    const coaxial = (q: Tie): boolean => q.kind === 'pin' && offAxis(q.o, t.o, t.a) <= Math.max(q.gap, t.gap) + 1e-6 * (1 + len(t.o));
    const alone = (p: string): boolean => !still.has(p) && !driver.has(p) && !ties.some((q) => q.parts.includes(p) && !coaxial(q)) && round(p, t);
    const by = t.parts.find((p) => !alone(p));
    if (by !== undefined) for (const p of t.parts) if (alone(p) && !idle.some((x) => x.part === p)) { idle.push({ part: p, by }); join(by, p); }
  }
  const linkOf = new Map<string, number>();
  const parts: string[][] = [[], []];
  for (const p of up.keys()) {
    if (p === GROUND || p === DRIVER) continue;
    const r = top(p);
    const i = r === top(GROUND) ? 0 : r === top(DRIVER) ? 1 : (linkOf.get(r) ?? parts.push([]) - 1);
    linkOf.set(r, i);
    linkOf.set(p, i);
    parts[i]!.push(p);
  }

  const plane = ((): Built['plane'] => { const u = unit(cross(n, Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])); return { o: motion.kind === 'turn' ? motion.o : ties[pins[0] ?? screws[0]!]!.o, u, v: cross(n, u), n }; })();
  const flat = (p: V3): P2 => { const w = sub(p, plane.o); return [dot(w, plane.u), dot(w, plane.v)]; };
  const lean2 = (a: V3): P2 => { const [x, y] = [dot(a, plane.u), dot(a, plane.v)]; const l = Math.hypot(x, y) || 1; return [x / l, y / l]; };

  // 한 축의 핀은 부품을 나눠 가지면 한 자리, 같은 둘을 잇는 나란한 미끄럼은 하나
  const spots: Spot[] = [];
  const spare: number[] = [];
  const meshed: number[] = [];
  const thread = threadsOf({ ties, screws, motion, n, axle, tall, linkOf, flat, lean2, origin: plane.o, spins, lifts });
  if ('why' in thread) return thread;
  ties.forEach((t, i) => {
    if (t.kind === 'weld') return;
    const links = upTo(t.parts.map((p) => linkOf.get(p)!)).filter((l) => t.kind !== 'pin' || !thread.risen.has(l));
    if (links.length < 2) {
      if (upTo(t.parts.map((p) => linkOf.get(p)!)).length < 2) spare.push(i);
      return;
    }
    if (isGear(t.kind)) {
      meshed.push(i);
      return;
    }
    if (spins(t) || lifts(t)) return;
    const at = flat(t.o);
    if (t.kind === 'pin') {
      const one = { kind: 'pin' as const, at, links, from: [i], gap: t.gap };
      for (const s of spots.filter((q) => q.kind === 'pin' && q.links.some((l) => one.links.includes(l)) && Math.hypot(q.at[0] - at[0], q.at[1] - at[1]) <= Math.max(q.gap, t.gap) + 1e-6 * (Math.abs(at[0]) + Math.abs(at[1])) + 1e-9)) {
        Object.assign(one, { at: s.at, links: upTo([...s.links, ...one.links]), from: [...s.from, ...one.from], gap: Math.max(s.gap, one.gap) });
        spots.splice(spots.indexOf(s), 1);
      }
      spots.push(one);
      return;
    }
    ditch({ kind: 'slide', at, dir: lean2(t.a), links, from: [i], gap: t.gap });
  });
  /** 같은 둘을 잇는 나란한 미끄럼은 하나로 */
  function ditch(x: Spot): void {
    const had = spots.find((q) => q.kind === 'slide' && q.links.length === x.links.length && q.links.every((l) => x.links.includes(l)) && Math.abs(q.dir![0] * x.dir![1] - q.dir![1] * x.dir![0]) < LEAN);
    if (had) had.from.push(...x.from);
    else spots.push(x);
  }
  for (const x of thread.spots) {
    if (x.kind === 'slide') ditch(x);
    else if (!spots.some((q) => q.kind === 'pin' && x.links.every((l) => q.links.includes(l)))) spots.push(x);
  }
  const drive: Drive = motion.kind === 'turn' ? { kind: 'turn', at: [0, 0] } : { kind: 'slide', dir: tall && even(motion.a, n) ? [dot(motion.a, n) < 0 ? -1 : 1, 0] : lean2(motion.a) };
  const joins: Join[] = [];
  const from: number[][] = [];
  for (const [site, s] of spots.entries()) {
    const both = s.links.includes(0) && s.links.includes(1);
    // 끄는 축에 든 가만히 있는 부품: 이미 그 움직임 그대로다
    if (both && !(s.kind === 'pin' ? drive.kind === 'turn' && Math.hypot(s.at[0], s.at[1]) <= s.gap + 1e-6 * (1 + len(plane.o)) : drive.kind === 'slide' && Math.abs(drive.dir[0] * s.dir![1] - drive.dir[1] * s.dir![0]) < LEAN))
      return no('이 이음이 끄는 부품과 가만히 있는 부품을 함께 묶고 있어 움직이지 못합니다. 이음을 끄거나, 끄는 축을 이 이음의 축으로 고르십시오.', { ties: s.from });
    const ref = s.links.includes(0) ? 0 : s.links.includes(1) ? 1 : s.links[0]!;
    for (const l of s.links) {
      if (l === ref || (both && l === 1)) continue;
      joins.push({ kind: s.kind, a: l, b: ref, site, at: both && s.kind === 'pin' ? [0, 0] : s.at, ...(s.dir ? { dir: s.dir } : {}) });
      from.push(s.from);
    }
  }
  if (parts.length < 3) return no('이어서 움직일 부품이 없습니다. 끄는 부품과 이어진 부품의 이음을 더 고르십시오.');

  // 맞물림: 두 축을 함께 잡은 링크를 이음과 끄는 축에서 찾는다
  const tiny = 1e-6 * (1 + len(plane.o));
  const turns = drive.kind === 'turn';
  /** 끄는 축이 누운 나사의 축인지: 그 축들은 평면의 핀과 다른 자리표에 있다 */
  const laid = !!axle && !tall && even(motion.a, axle);
  const held: { kind: 'pin' | 'slide'; at: P2; dir?: P2; links: number[]; gap: number }[] = [...spots, ...(turns ? [] : [{ kind: 'slide' as const, at: [0, 0] as P2, dir: drive.dir, links: [0, 1], gap: 0 }])].map((s) => (turns && s.kind === 'pin' && !!s.lying === laid && s.links.some((l) => l < 2) && Math.hypot(s.at[0], s.at[1]) <= s.gap + tiny ? { ...s, at: [0, 0] as P2, links: upTo([...s.links, 0, 1]) } : s));
  if (turns && !held.some((s) => s.kind === 'pin' && s.links.includes(0) && s.links.includes(1))) held.push({ kind: 'pin', at: [0, 0], links: [0, 1], gap: 0 });
  /** 링크 l과 kind로 이어진 것들: 상대 링크와 그 자리 */
  const mates = (l: number, kind: 'pin' | 'slide'): { c: number; at: P2; dir?: P2 | undefined }[] => held.flatMap((s) => (s.kind === kind && s.links.includes(l) ? s.links.filter((c) => c !== l).map((c) => ({ c, at: s.at, dir: s.dir })) : []));
  const gears: Gear[] = [];
  const agreed: number[] = [];
  const told: Built['gears'] = [];
  const ring = new Ratios(parts.length, !turns);
  for (const j of joins) if (j.kind === 'slide') ring.add(ring.turn(j.a, j.b));
  for (const i of meshed) {
    const t = ties[i]!;
    const [p, q] = t.parts as [string, string];
    const [a, b] = [linkOf.get(p)!, linkOf.get(q)!];
    const [n1, n2] = t.teeth!;
    if (t.kind === 'screw') {
      const x = thread.threads.find((y) => y.tie === i)!;
      told.push({ tie: i, parts: x.r === a ? [p, q] : [q, p], by: 2 * Math.PI * x.by, screw: x.self ? 'self' : 'other' });
      let fresh = !x.go.length;
      for (const m of x.go) {
        const g: Gear = { a: x.r, b: m, c: x.c, k: x.by, rack: { at: x.at, dir: x.dir } };
        const row = ring.gear(g);
        const fits = ring.fits(row, g);
        if (fits === 'clash') return no('나사의 리드나 왼 · 오른이 서로 맞지 않아 어느 쪽으로도 돌지 못합니다. 리드와 왼나사인지를 확인하십시오.', { ties: [...told.filter((y) => y.screw).map((y) => y.tie)] });
        if (fits === 'same') continue;
        fresh = true;
        ring.add(row);
        gears.push(g);
        from.push([i]);
      }
      if (!fresh) agreed.push(i);
      continue;
    }
    const seats = mates(a, 'pin').filter((x) => x.c !== b).flatMap((x) => mates(b, t.kind === 'rack' ? 'slide' : 'pin').filter((y) => y.c === x.c).map((y) => ({ c: x.c, at: x.at, far: y }))).sort((x, y) => x.c - y.c);
    const seat = seats.find((x) => t.kind === 'rack' || Math.hypot(x.at[0] - x.far.at[0], x.at[1] - x.far.at[1]) > tiny);
    if (!seat)
      return no(seats.length ? '두 톱니의 축이 같아 맞물릴 수 없습니다. 이음을 확인하십시오.' : t.kind === 'rack' ? '톱니의 축과 랙이 미끄러지는 홈을 함께 잡은 부품이 없어 맞물림을 셈하지 못합니다. 톱니는 핀으로, 랙은 미끄럼으로 같은 부품에 이으십시오.' : t.kind === 'belt' || t.kind === 'cross' ? '두 풀리의 축을 함께 잡은 부품이 없어 벨트를 셈하지 못합니다. 두 풀리를 저마다 핀으로 같은 부품에 이으십시오.' : '두 톱니의 축을 함께 잡은 부품이 없어 맞물림을 셈하지 못합니다. 두 톱니를 저마다 핀으로 같은 부품에 이으십시오.', { ties: [i] });
    let g: Gear;
    if (t.kind === 'rack') {
      const dir = seat.far.dir!;
      // 랙이 톱니의 축에서 어느 쪽에 있는지: 축에서 dir에 수직인 쪽으로 잰다
      const up = [0, 1, 2].map((k) => plane.v[k]! * dir[0] - plane.u[k]! * dir[1]) as V3;
      const axis = [0, 1, 2].map((k) => plane.o[k]! + plane.u[k]! * seat.at[0] + plane.v[k]! * seat.at[1]) as V3;
      const [lo, hi] = setup.span?.(q, up).map((v) => v - dot(axis, up)) ?? [0, 0];
      const side = (lo! + hi! < 0 ? -1 : 1) * (t.flip ? -1 : 1);
      g = { a, b, c: seat.c, k: (-side * n1) / 2, rack: { at: seat.far.at, dir } };
      told.push({ tie: i, parts: [p, q], by: 2 * Math.PI * g.k, rack: true, ...(lo! < 0 && hi! > 0 ? { both: true } : {}), mesh: [{ at: seat.at, r: n1 / 2 }, { at: seat.at, r: -g.k, dir }] });
    } else {
      g = { a, b, c: seat.c, k: ((t.kind === 'gear' || t.kind === 'cross' ? -1 : 1) * n1) / n2 };
      // 피치원: 두 축 사이를 잇수의 비로 나눈 것
      const apart = Math.hypot(seat.at[0] - seat.far.at[0], seat.at[1] - seat.far.at[1]);
      const m = apart / (t.kind === 'gear' ? n1 + n2 : Math.abs(n2 - n1) || Infinity);
      told.push({ tie: i, parts: [p, q], by: g.k, ...(t.kind === 'belt' || t.kind === 'cross' ? { belt: true } : thread.odd.has(a) ? {} : { mesh: [{ at: seat.at, r: m * n1 }, { at: seat.far.at, r: m * n2 }] }) });
    }
    const row = ring.gear(g);
    const fits = ring.fits(row, g);
    if (fits === 'clash') return no('맞물림의 비가 서로 맞지 않는 닫힌 고리라 톱니들이 어느 쪽으로도 돌지 못합니다. 잇수와 바깥 · 안쪽을 확인하십시오.', { ties: [...gears.map((_, k) => told[k]!.tie), i].filter((k, n, l) => l.indexOf(k) === n) });
    if (fits === 'same') agreed.push(i);
    else {
      ring.add(row);
      gears.push(g);
      from.push([i]);
    }
  }
  const mech: Mech = { links: parts.length, joins, ...(gears.length ? { gears } : {}), drive };
  const { free, over, loose } = countOf(mech);
  if (free) return no(over ? `이음이 모자란 데와 넘치는 데가 함께 있습니다: 자유가 ${fmtCount(free)}만큼 남고 이음이 ${fmtCount(over)}만큼 넘칩니다.` : `이음이 모자랍니다: 자유가 ${fmtCount(free)}만큼 남아 이 부품들이 어디로 갈지 정해지지 않습니다.`, { parts: loose.map((i) => parts[i]!.find((p) => !idle.some((x) => x.part === p)) ?? parts[i]![0]!) });
  if (over) return no(`이음이 ${fmtCount(over)}만큼 넘칩니다. 같은 일을 하는 이음이나 부품이 둘 있으면 하나를 끄거나 「붙음」으로 묶으십시오.`);
  return { built: { mech, plane, linkOf, parts, from, gaps: spots.map((s) => s.gap), idle, spare, agreed, gears: told, odd: thread.odd } };
}
interface Spot {
  kind: 'pin' | 'slide';
  at: P2;
  dir?: P2;
  links: number[];
  from: number[];
  gap: number;
  /** 평면에 누운 축(나사 · 풀리) */
  lying?: true;
}
/** 나사 하나가 기구에서 하는 일: 링크 c에서 볼 때 r이 돌고, go들이(self면 r도) 한 라디안에 by만큼 축을 따라 간다 */
interface Thread {
  tie: number;
  r: number;
  c: number;
  go: number[];
  by: number;
  self: boolean;
  at: P2;
  dir: P2;
}
interface ThreadAsk {
  ties: readonly Tie[];
  screws: readonly number[];
  motion: Motion;
  n: V3;
  /** 나사들의 축과, 그것이 평면에 수직인지 */
  axle: V3 | null;
  tall: boolean;
  linkOf: ReadonlyMap<string, number>;
  flat: (p: V3) => P2;
  lean2: (a: V3) => P2;
  origin: V3;
  spins: (t: Tie) => boolean;
  lifts: (t: Tie) => boolean;
}
/**
 * 나사와 너트(624차)를 평면의 기구로: 두 부품 사이에서는 어느 쪽이 나사인지가 셈을 바꾸지 않는다(한쪽이 도는 만큼 둘이 벌어진다). 그래서 도는 쪽 r과 그것의 축을 잡은 쪽 c를 먼저 찾는다.
 * 축을 잡은 것이 상대 나사산뿐이면 도는 것이 스스로 나아가고, 거기에 같은 축의 핀으로 물린 것(바이스의 물림쇠)이 함께 간다
 */
function threadsOf({ ties, screws, motion, n, axle, tall, linkOf, flat, lean2, origin, spins, lifts }: ThreadAsk): { threads: Thread[]; spots: Spot[]; odd: Map<number, Odd>; risen: Set<number> } | { why: Why } {
  const out = { threads: [] as Thread[], spots: [] as Spot[], odd: new Map<number, Odd>(), risen: new Set<number>() };
  if (!axle) return out;
  const linksOf = (t: Tie): number[] => upTo(t.parts.map((p) => linkOf.get(p)!));
  /** 누운 축은 평면에 점으로 둔다: 그 축들에 수직인 평면에서 본 자리 */
  const side = cross(n, axle);
  const at = (o: V3): P2 => (tall ? flat(o) : [dot(sub(o, origin), side), dot(sub(o, origin), n)]);
  const dir: P2 = tall ? [1, 0] : lean2(axle);
  const geared = (l: number): boolean => ties.some((t) => isGear(t.kind) && t.kind !== 'rack' && t.kind !== 'screw' && linksOf(t).includes(l));
  for (const i of screws) {
    const t = ties[i]!;
    const [s, k] = t.parts.map((p) => linkOf.get(p)!) as [number, number];
    if (s === k) continue;
    const near = (o: V3, a: V3, gap: number): boolean => even(a, t.a) && offAxis(o, t.o, t.a) <= gap + 1e-5 * (1 + t.teeth![0]);
    const same = (q: Tie): boolean => q.kind === 'pin' && near(q.o, q.a, Math.max(q.gap, t.gap));
    const turned = motion.kind === 'turn' && near(motion.o, motion.a, t.gap);
    /** 그 축에서 도는 일만 하는 링크인지 */
    const free = (l: number): boolean => ties.every((q) => q.kind === 'weld' || q.kind === 'screw' || same(q) || (isGear(q.kind) && q.kind !== 'rack') || linksOf(q).length < 2 || !linksOf(q).includes(l));
    const score = (l: number): number => (!l ? -9 : l === 1 ? (turned ? 9 : -5) : 0) + (geared(l) ? 2 : 0) + (free(l) ? 1 : 0);
    const r = score(k) > score(s) ? k : s;
    const other = r === s ? k : s;
    if (r < 2 && !(r && turned)) return no(r ? '끄는 부품이 나사나 너트이면 그 축으로 돌리거나, 돌지 않는 쪽을 끄십시오.' : '나사와 너트가 모두 가만히 있는 부품입니다.', { ties: [i] });
    // 그 축을 함께 지나는 것들
    const on = upTo([...(r === 1 ? [0] : []), ...ties.filter((q) => same(q) && linksOf(q).includes(r)).flatMap(linksOf)]).filter((l) => l !== r && l !== other);
    const c = r === 1 || on.includes(0) || !other ? 0 : (on[0] ?? other);
    const self = c === other;
    const go = self ? on.filter((l) => l !== c) : [other];
    if (!self && on.some((l) => l !== c) && !tall) return no('나사의 축을 잡은 부품이 둘 이상이고 따로 움직입니다. 하나만 남기거나 「붙음」으로 묶으십시오.', { ties: [i] });
    const by = ((self ? 1 : -1) * (t.flip ? -1 : 1) * t.teeth![0]) / (2 * Math.PI);
    for (const m of go) {
      // 함께 돌지 않게 잡는 것이 없으면 얼마나 나아갈지 모른다
      const held = m < 2 || ties.some((q) => (tall ? lifts(q) : (q.kind === 'pin' && !spins(q)) || q.kind === 'slide') && linksOf(q).includes(m) && (!tall || linksOf(q).includes(c)));
      if (!held) return no('너트가 나사와 함께 돌지 않게 잡는 이음이 없어 얼마나 나아갈지 모릅니다. 나사의 축과 나란한 「축을 따라 미끄러짐」을 골라, 나사의 축을 잡은 부품에 이으십시오.', { ties: [i], parts: [t.parts.find((p) => linkOf.get(p) === m) ?? t.parts[1]!] });
      const had = out.odd.get(m);
      if (had && had.c !== c) return no('한 부품이 서로 다른 부품에 잡힌 두 나사를 따라 가야 해 셈하지 않습니다.', { ties: screws.slice() });
      if (tall) {
        out.odd.set(m, { c, o: t.o, a: axle, spin: false, by: 0, at: at(t.o), as: null });
        out.risen.add(m);
      }
      out.spots.push({ kind: 'slide', at: flat(t.o), dir, links: [m, c], from: [i], gap: 0 });
    }
    if (self || !tall) {
      // 나사 하나에 너트 둘(왼 · 오른)은 같은 축에서 도는 것 하나다
      const was = out.odd.get(r);
      if (was && (self || was.by || was.c !== c || !was.spin)) return no('나사 하나가 두 일을 함께 해 셈하지 않습니다. 「나사와 너트」 이음을 하나만 남기십시오.', { ties: screws.slice() });
      if (!free(r)) return no('도는 나사에 다른 이음이 있어 셈하지 않습니다. 나사에는 그 축의 핀과 톱니 · 벨트만 이을 수 있습니다.', { ties: [i] });
      out.odd.set(r, { c, o: t.o, a: axle, spin: true, by: self ? by : 0, at: at(t.o), as: tall ? null : self ? (go[0] ?? null) : c });
    }
    if (self || !tall) out.spots.push({ kind: 'pin', at: at(t.o), links: [r, c], from: [i], gap: t.gap, ...(tall ? {} : { lying: true as const }) });
    out.threads.push({ tie: i, r, c, go, by, self, at: flat(t.o), dir });
  }
  // 나사와 나란한 축의 풀리와 톱니
  for (const [i, t] of ties.entries()) {
    if (!spins(t)) continue;
    const links = linksOf(t);
    if (links.length < 2 || links.some((l) => out.threads.some((x) => x.r === l))) continue;
    const wheel = links.filter((l) => l > 0 && geared(l));
    if (wheel.length !== 1 || links.length !== 2) return no('축이 나란하지 않은 이음이 있어 셈하지 않습니다. 핀의 축은 모두 나란하고, 미끄럼은 그 축에 수직이어야 합니다.', { ties: [i] });
    const c = links.find((l) => l !== wheel[0])!;
    if (!out.odd.has(wheel[0]!)) out.odd.set(wheel[0]!, { c, o: t.o, a: axle, spin: true, by: 0, at: at(t.o), as: c });
    out.spots.push({ kind: 'pin', at: at(t.o), links: [wheel[0]!, c], from: [i], gap: t.gap, lying: true });
  }
  // 오르내리는 부품에 평면의 이음이 있으면 그 이음은 지켜지지 않는다
  for (const [i, q] of ties.entries()) {
    const l = linksOf(q);
    if (l.length < 2 || q.kind === 'weld' || q.kind === 'screw') continue;
    const up = l.filter((x) => out.risen.has(x));
    const on = q.kind === 'pin' && screws.some((j) => even(q.a, ties[j]!.a) && offAxis(q.o, ties[j]!.o, ties[j]!.a) <= Math.max(q.gap, ties[j]!.gap) + 1e-5 * (1 + ties[j]!.teeth![0]));
    if (lifts(q) && l.length > 2) return no('이 홈에는 따로 움직일 수 있는 부품이 셋 이상 있습니다. 봉처럼 한쪽에 고정된 부품은 「가만히 있는 부품」에서 고르거나 「붙음」으로 묶으십시오.', { ties: [i], parts: q.parts.slice() });
    if (lifts(q) ? l.length !== 2 || up.length !== 1 || !l.includes(out.odd.get(up[0]!)!.c) : up.length && !on) return no('축을 따라 오르내리는 부품에는 그 축의 나사 · 핀과, 그 축을 따라 미끄러지는 이음만 쓸 수 있습니다. 함께 오르내리는 부품은 「붙음」으로 묶으십시오.', { ties: [i] });
  }
  return out;
}
/**
 * 맞물림의 비가 서로 맞는지 보는 일차식들. 모르는 수는 링크마다의 각과, 랙이 홈을 따라 간 길이(랙과 홈의 짝마다)다.
 * 새 맞물림이 이미 둔 식들로 나오는 것이면 같은 말이고(유성 톱니의 둘째부터), 두 각의 비가 이미 정해져 있는데 다른 비를 말하면 돌 수 없는 고리다
 */
class Ratios {
  /** 계단꼴로 줄인 식들: 앞자리와 몫 */
  private readonly rows: { at: number; v: Map<number, number> }[] = [];
  private readonly runs = new Map<string, number>();
  constructor(private readonly links: number, slid: boolean) {
    this.add(new Map([[0, 1]]));
    // 미는 쪽으로 끌면 끄는 부품은 돌지 않는다
    if (slid) this.add(new Map([[1, 1]]));
  }
  turn(a: number, b: number, k = 1): Map<number, number> {
    return new Map([[a, k], [b, -k]]);
  }
  /** c에서 볼 때 b가 간 것 */
  private gone({ b, c, rack }: Gear): Map<number, number> {
    if (!rack) return this.turn(b, c);
    const key = `${Math.min(b, c)}|${Math.max(b, c)}`;
    if (!this.runs.has(key)) this.runs.set(key, this.links + this.runs.size);
    // 둘 가운데 어느 쪽에서 보는지와, 홈의 방향이 어느 쪽으로 적혔는지
    const sign = (b < c ? 1 : -1) * (Math.abs(rack.dir[0]) > 1e-6 ? Math.sign(rack.dir[0]) : Math.sign(rack.dir[1]));
    return new Map([[this.runs.get(key)!, sign]]);
  }
  gear(g: Gear): Map<number, number> {
    const v = this.gone(g);
    for (const [i, x] of this.turn(g.a, g.c, -g.k)) v.set(i, (v.get(i) ?? 0) + x);
    return v;
  }
  private left(v: Map<number, number>): Map<number, number> {
    const out = new Map(v);
    for (const r of this.rows) {
      const f = out.get(r.at);
      if (f) for (const [i, x] of r.v) out.set(i, (out.get(i) ?? 0) - f * x);
    }
    const size = [...v.values()].reduce((m, x) => Math.max(m, Math.abs(x)), 0);
    return new Map([...out].filter(([, x]) => Math.abs(x) > 1e-9 * size));
  }
  add(v: Map<number, number>): void {
    const r = this.left(v);
    if (!r.size) return;
    const [at, by] = [...r].reduce((m, x) => (Math.abs(x[1]) > Math.abs(m[1]) ? x : m));
    const row = { at, v: new Map([...r].map(([i, x]) => [i, x / by])) };
    for (const q of this.rows) {
      const f = q.v.get(at);
      if (!f) continue;
      for (const [i, x] of row.v) q.v.set(i, (q.v.get(i) ?? 0) - f * x);
      q.v.delete(at);
    }
    this.rows.push(row);
  }
  fits(v: Map<number, number>, g: Gear): 'new' | 'same' | 'clash' {
    if (!this.left(v).size) return 'same';
    // c에서 본 두 값 사이에 이미 한 식이 있는지: 하나를 보탠 뒤 다른 하나가 따라 나오면 그렇다
    const [x, y] = [this.left(this.gone(g)), this.left(this.turn(g.a, g.c))];
    if (!x.size || !y.size) return 'clash';
    const [i, p] = [...x][0]!;
    const k = (y.get(i) ?? 0) / p;
    const big = Math.max(...y.values(), ...[...y.values()].map((z) => -z));
    return k && [...new Set([...x.keys(), ...y.keys()])].every((j) => Math.abs((y.get(j) ?? 0) - k * (x.get(j) ?? 0)) < 1e-9 * big) ? 'clash' : 'new';
  }
}
/** 걸리는 데를 물을 것: 보이는 바디마다 형상과 링크(이음에 들지 않은 부품은 가만히 있는 것이다). closed가 거짓이라 보내지 못한 바디와 숨긴 바디의 수도 */
export interface Sweeping {
  ask: LinkAsk;
  ids: string[];
  /** 이음에 들지 않은 바디(ids의 차례) */
  loose: ReadonlySet<number>;
  open: number;
  hidden: number;
  /** 이의 둘레를 가르지 못해 통째로 보지 않는 맞물림의 부품들 */
  meshed: [string, string][];
  /** 이의 둘레끼리만 빼고 본 맞물림의 부품들 */
  toothed: [string, string][];
  /** 축을 따라 오르내려 보지 못한 바디와, 제 축으로 도는 것을 보지 않은 바디의 수(624차) */
  risen: number;
  spun: number;
  /** 나사산이 물려 있어 서로 보지 않은 짝 */
  threaded: number;
}
/** 맞물린 두 부품의 이의 둘레. 이음을 고칠 때마다 묻는 것이라 장면마다 둔다 */
const bands = new WeakMap<object, Map<string, [Band, Band] | null>>();
function bandOf(d: Pick<StepDoc, 'scene'>, { plane }: Built, { parts, mesh }: Built['gears'][number], partOf: (mesh: string) => string): [Band, Band] | null {
  if (!mesh) return null;
  const had = bands.get(d.scene) ?? bands.set(d.scene, new Map()).get(d.scene)!;
  const key = JSON.stringify([parts, mesh, plane]);
  if (!had.has(key)) {
    const P = parts.map((p) => trianglesOf(d, d.scene.meshes.filter((m) => partOf(m.id) === p).map((m) => m.id)));
    had.set(key, bandsOf([{ P: P[0]!, ...mesh[0] }, { P: P[1]!, ...mesh[1] }], plane));
  }
  return had.get(key)!;
}
export function sweepOf(d: Pick<StepDoc, 'scene' | 'faces'>, built: Built, range: { lo: number; hi: number }, mm: number, partOf: (mesh: string) => string, on: (mesh: string) => boolean): Sweeping {
  const out: Sweeping & { loose: Set<number> } = { ask: { shapes: [], links: [], mm, plane: built.plane, mech: built.mech, gaps: built.gaps, from: range.lo, to: range.hi }, ids: [], loose: new Set(), open: 0, hidden: 0, meshed: [], toothed: [], risen: 0, spun: 0, threaded: 0 };
  const [shapes, links]: [LinkAsk['shapes'][number][], number[]] = [[], []];
  for (const m of d.scene.meshes) {
    if (!on(m.id)) {
      out.hidden++;
      continue;
    }
    const s = shapeOf(d, m.id);
    if (!s) {
      out.open++;
      continue;
    }
    let link = built.linkOf.get(partOf(m.id));
    const odd = built.odd.get(link ?? 0);
    if (odd) {
      if (odd.as === null) {
        out.risen++;
        continue;
      }
      out.spun++;
      link = odd.as;
    }
    if (link === undefined) out.loose.add(shapes.length);
    shapes.push({ ...s, closed: true });
    links.push(link ?? 0);
    out.ids.push(m.id);
  }
  // 맞물린 두 부품은 이가 늘 닿아 있다: 이의 둘레끼리만 빼고, 그 둘레를 가르지 못하면 그 둘 사이를 보지 않고 그렇게 말한다
  const own = (p: string): number[] => out.ids.flatMap((id, k) => (partOf(id) === p ? [k] : []));
  const skip: [number, number][] = [];
  const teeth: NonNullable<LinkAsk['teeth']>[number][] = [];
  for (const g of built.gears) {
    // 벨트로 이은 두 풀리는 떨어져 있다. 나사와 너트는 나사산이 늘 물려 있다
    if (g.belt) continue;
    const [p, q] = g.parts;
    const l = own(p).flatMap((a) => own(q).map((b): [number, number] => [a, b]));
    if (!l.length) continue;
    if (g.screw) {
      skip.push(...l);
      out.threaded++;
      continue;
    }
    const two = bandOf(d, built, g, partOf);
    (two ? out.toothed : out.meshed).push([p, q]);
    if (two) teeth.push(...l.map(([a, b]) => ({ a, b, bands: two })));
    else skip.push(...l);
  }
  return { ...out, ask: { ...out.ask, shapes, links, ...(skip.length ? { skip } : {}), ...(teeth.length ? { teeth } : {}) } };
}
/** 링크의 자세 → 열 우선 4×4 */
export function matrixOf({ plane: { o, u, v, n } }: Pick<Built, 'plane'>, { x, y, t }: Pose): number[] {
  const m = poseMatrix({ kind: 'turn', o, a: n }, t);
  for (let k = 0; k < 3; k++) m[12 + k] = m[12 + k]! + x * u[k]! + y * v[k]!;
  return m;
}

/** 링크가 놓이는 행렬. 가짜 링크(나사 · 오르내리는 것)는 잡은 링크에서 본 제 움직임으로 되돌린다 */
export function placeOf(b: Pick<Built, 'plane' | 'odd'>, poses: readonly Pose[], link: number): number[] {
  const x = b.odd.get(link);
  if (!x) return matrixOf(b, poses[link]!);
  const [p, q] = [poses[link]!, poses[x.c]!];
  const t = p.t - q.t;
  const [c, k] = [Math.cos(p.t), Math.sin(p.t)];
  const [d, e] = [Math.cos(q.t), Math.sin(q.t)];
  // 잡은 링크의 홈을 따라 간 만큼
  const [u, v] = [(c - d) * x.at[0] - (k - e) * x.at[1] + p.x - q.x, (k - e) * x.at[0] + (c - d) * x.at[1] + p.y - q.y];
  const far = x.spin ? x.by * t : d * u + e * v;
  const own = x.spin ? poseMatrix({ kind: 'turn', o: x.o, a: x.a }, t) : [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  for (let i = 0; i < 3; i++) own[12 + i] = own[12 + i]! + far * x.a[i]!;
  const M = placeOf(b, poses, x.c);
  return own.map((_, i) => [0, 1, 2, 3].reduce((m, j) => m + M[j * 4 + (i % 4)]! * own[(i >> 2) * 4 + j]!, 0));
}

// ───────────────────────── 답 ─────────────────────────

/** 링크 하나가 간 것: 각(라디안)의 가장 작고 큰 것과, 부품의 가운데가 처음에서 가장 멀어진 것 */
export interface Went {
  link: number;
  low: { v: number; s: number };
  high: { v: number; s: number };
  far: { v: number; s: number };
}
/** 사람이 고른 점이 그리는 길 */
export interface Trail {
  link: number;
  /** 조립된 자리(장면 단위)와 이름 */
  p: V3;
  name: string;
}
export interface Drawn {
  trail: Trail;
  line: V3[];
  long: number;
  far: { v: number; s: number };
}
/** 점을 그 자세의 링크로 옮긴다 */
const carry = (b: Pick<Built, 'plane' | 'odd'>, p: V3, poses: readonly Pose[], link: number): V3 => posed(placeOf(b, poses, link), p);
/** 재어 볼 자세들: 걸음의 자세와, 성긴 데는 사이를 채운 것 */
export function spread(path: Path, least = 240): number[] {
  const l = path.knots;
  const wide = (l[l.length - 1]! - l[0]!) / least;
  return l.flatMap((s, i) => {
    const next = l[i + 1];
    if (next === undefined) return [s];
    const k = Math.max(1, Math.ceil((next - s) / (wide || 1)));
    return Array.from({ length: k }, (_, q) => s + ((next - s) * q) / k);
  }).filter((s, i, a) => !i || i === a.length - 1 || s === 0 || s - a[i - 1]! > 1e-3 * wide);
}
/** 재어 본 값 가운데 가장 큰 것의 둘레를 좁혀 집는다 */
export function peak(at: readonly number[], v: readonly number[], of: (s: number) => number): { v: number; s: number } {
  let i = 0;
  v.forEach((x, k) => { if (x > v[i]! + 1e-12) i = k; });
  let [a, b] = [at[Math.max(0, i - 1)]!, at[Math.min(at.length - 1, i + 1)]!];
  let best = { v: v[i]!, s: at[i]! };
  const look = (s: number): number => {
    const got = of(s);
    if (got > best.v) best = { v: got, s };
    return got;
  };
  const G = 0.6180339887498949;
  let [p, q] = [b - G * (b - a), a + G * (b - a)];
  let [x, y] = [look(p), look(q)];
  // 꼭대기는 평평하다: 자세를 1만분의 1로 좁히면 값은 1억분의 1까지 맞는다
  for (let k = 0; k < 20 && b > a; k++) {
    if (x >= y) {
      [b, q, y] = [q, p, x];
      p = b - G * (b - a);
      x = look(p);
    } else {
      [a, p, x] = [p, q, y];
      q = a + G * (b - a);
      y = look(q);
    }
  }
  return best;
}
/** 링크마다 얼마나 가는지. mid는 링크의 가운데(장면) */
export function wentOf(b: Built, path: Path, mid: (link: number) => V3, at = spread(path)): Went[] {
  const all = at.map((s) => path.at(s));
  return b.parts.flatMap((_, link): Went[] => {
    if (!link) return [];
    const turn = (s: number): number => path.at(s)[link]!.t;
    const c = mid(link);
    const gone = (q: readonly Pose[]): number => len(sub(carry(b, c, q, link), c));
    const t = all.map((q) => q[link]!.t);
    const low = peak(at, t.map((v) => 0 - v), (s) => 0 - turn(s));
    return [{ link, low: { v: 0 - low.v, s: low.s }, high: peak(at, t, turn), far: peak(at, all.map(gone), (s) => gone(path.at(s))) }];
  });
}
export function drawTrail(b: Built, path: Path, trail: Trail, at = spread(path)): Drawn {
  const where = (s: number): V3 => carry(b, trail.p, path.at(s), trail.link);
  const line = at.map(where);
  const away = (p: V3): number => len(sub(p, trail.p));
  return { trail, line, long: line.reduce((n, p, i) => (i ? n + len(sub(p, line[i - 1]!)) : 0), 0), far: peak(at, line.map(away), (s) => away(where(s))) };
}
/** 그 자세에서 점이 간 거리 */
export const goneBy = (b: Built, path: Path, trail: Trail, s: number): number => len(sub(carry(b, trail.p, path.at(s), trail.link), trail.p));
/** 돌지 않고 나란히만 움직이는지(홈을 따라 가는 것 · 나사의 너트): 각은 늘 0이라 간 거리를 적는다 */
export const slides = (w: Went): boolean => w.high.v - w.low.v < 1e-9;
/** 나란히 움직이는 링크가 그 자세까지 간 거리. 어느 점으로 재어도 같다 */
export const slidBy = (b: Built, path: Path, link: number, s: number): number => goneBy(b, path, { link, p: b.plane.o, name: '' }, s);
/** 표에 적을 자세들: 보기 좋은 걸음(1 · 2 · 5)에 두 끝과 처음 자리. 값은 화면의 것(도 · 표시 단위)으로 고르게 k를 받는다 */
export function stepsOf(path: Path, k: number, many = 36): number[] {
  const [a, b] = [path.down.end, path.up.end];
  const wide = ((b - a) * k) / many;
  if (!(wide > 0)) return [0];
  const p = 10 ** Math.floor(Math.log10(wide));
  const by = ([1, 2, 5, 10].find((m) => m * p >= wide * 0.999) ?? 10) * p;
  const out = [a];
  for (let i = Math.ceil((a * k) / by); i * by < b * k; i++) out.push((i * by) / k);
  const near = 0.02 * by / k;
  return [...out.filter((s, i) => !i || (s - a > near && b - s > near)), ...(b > a ? [b] : [])];
}

// ───────────────────────── 말 ─────────────────────────

export const TIE: Record<TieKind, string> = { pin: '핀으로 돎', slide: '축을 따라 미끄러짐', weld: '붙어 함께 움직임', gear: '톱니끼리 맞물림', ring: '안쪽 톱니에 맞물림', rack: '톱니와 랙이 맞물림', belt: '벨트나 체인으로 이어짐', cross: '엇건 벨트로 이어짐', screw: '나사와 너트' };
/** 맞물림의 두 부품이 무엇인지와, 넣을 수의 이름(랙의 둘째는 없다) */
export const GEAR_PARTS: Record<GearKind, readonly [string, string]> = { gear: ['첫 톱니', '둘째 톱니'], ring: ['안에서 도는 톱니', '안쪽에 이가 난 톱니'], rack: ['톱니', '랙'], belt: ['첫 풀리', '둘째 풀리'], cross: ['첫 풀리', '둘째 풀리'], screw: ['나사', '너트'] };
/** 맞물림이 어떻게 도는지: 첫 부품이 한 바퀴 돌 때 */
export function gearText(b: Pick<Built, 'gears' | 'mech'>, tie: number, f: Pick<Fmt, 'num' | 'len'>): string | null {
  const g = b.gears.find((x) => x.tie === tie);
  if (!g) return null;
  const by = Math.abs(g.by);
  if (g.screw) return g.screw === 'self' ? `도는 부품이 한 바퀴 돌 때 스스로 ${f.len(by)} 나아감` : `도는 부품이 한 바퀴 돌 때 상대 부품이 ${f.len(by)} 나아감`;
  return g.rack ? `톱니가 한 바퀴 돌 때 랙이 ${f.len(by)} 감` : g.by > 0 ? `첫 부품이 한 바퀴 돌 때 둘째 부품은 같은 쪽으로 ${f.num(by, 4)}바퀴` : `첫 부품이 한 바퀴 돌 때 둘째 부품은 반대쪽으로 ${f.num(by, 4)}바퀴`;
}
/** 넣은 잇수나 지름: 「20 : 40」, 랙이면 「Ø40」, 나사면 「오른나사 2」(리드) */
export const teethText = (t: Tie, f: Pick<Fmt, 'num' | 'lenNum'>): string => (!t.teeth ? '' : t.kind === 'screw' ? `${t.flip ? '왼나사' : '오른나사'} ${f.lenNum(t.teeth[0])}` : t.kind === 'rack' ? `Ø${f.lenNum(t.teeth[0])}` : t.teeth.map((v) => f.num(v, 4)).join(' : '));
/** 맞물림에 덧붙일 말들: 도는 쪽은 이음의 번호를 달아 하나씩, 그다음은 한 번씩 */
export const gearNotes = (b: Built, f: Pick<Fmt, 'num' | 'len'>): { no: number | null; text: string }[] => [
  ...b.gears.map((g) => ({ no: g.tie + 1, text: gearText(b, g.tie, f)! })),
  ...(b.gears.some((g) => !g.screw) ? [{ no: null, text: GEAR_NOTE }] : []),
  ...(b.gears.some((g) => g.belt) ? [{ no: null, text: BELT_NOTE }] : []),
  ...(b.gears.some((g) => g.screw) ? [{ no: null, text: SCREW_NOTE }] : []),
  ...(b.agreed.length ? [{ no: null, text: `다른 맞물림과 비가 맞아 따로 셈하지 않은 맞물림: ${b.agreed.map((i) => i + 1).join(' · ')}` }] : []),
  ...(b.gears.some((g) => g.both) ? [{ no: null, text: RACK_BOTH }] : []),
];
export const GEAR_NOTE = '도는 쪽과 바퀴 수는 두 톱니의 축을 함께 잡은 부품에서 볼 때의 것입니다. 넣은 잇수나 지름으로만 셈하고, 모형의 이가 실제로 맞물리는지는 보지 않습니다.';
export const BELT_NOTE = '벨트는 미끄러지거나 늘어나지 않는 것으로 봅니다. 모형에 든 벨트나 체인은 제자리에 있는 것으로 보니, 걸리는 데로 나오면 숨기고 다시 찾으십시오.';
export const SCREW_NOTE = '나사와 너트의 헐거움은 보지 않고, 너트가 나사의 끝에서 빠지는지도 보지 않습니다. 여러 줄 나사의 리드는 피치에 줄 수를 곱한 것입니다.';
export const RACK_BOTH = '랙이 톱니의 축 양쪽에 걸쳐 있어 어느 쪽 이가 맞물리는지 모릅니다. 움직여 보고 반대로 가면 「도는 쪽 뒤집기」를 누르십시오.';
export const LINK_LIMITS = [
  '부품끼리 걸리는지는 보지 않았습니다. 이음만 보고 낸 자세라, 여기서 움직여도 실제로는 부품이 부딪혀 막힐 수 있습니다.',
  '틈이 있는 끼움은 축이 맞은 것으로 봅니다. 미끄러지는 부품이 홈이나 구멍의 끝에서 빠지는지는 보지 않습니다.',
  '힘 · 무게 · 마찰 · 스프링은 보지 않습니다. 더 못 가는 자세의 가까이에서는 작은 마찰에도 먼저 멈출 수 있습니다.',
  '여기서 말하는 틈은 부품끼리의 것입니다. 손이나 손가락이 끼일 데는 「손이 끼일 데 보기」에 굵기를 넣어 따로 찾으십시오.',
] as const;
/** 자세의 글: 도나 길이 */
export type PoseText = (s: number) => string;
export const poseTextOf = (f: Pick<Fmt, 'num' | 'len'>, kind: Motion['kind']): PoseText => (s) => (kind === 'turn' ? `${f.num((s * 180) / Math.PI, 2)}°` : f.len(s));
/** 한쪽 끝의 말 */
export function endText(x: Side, pose: PoseText): string {
  const at = pose(x.end);
  if (x.stop === 'dead') return `${at}에서 더 갈 수 없습니다`;
  if (x.stop === 'fork') return `${at}에서 두 갈래로 갈라집니다`;
  // 부딪히는지는 다음 줄이 말한다
  return x.stop ? `${at}까지만 셈했습니다` : `이음만 보면 ${at}까지 움직입니다`;
}
/** 그 까닭. 이음의 번호는 고른 이음의 차례 + 1 */
export function endWhy(x: Side, from: readonly (readonly number[])[]): string | null {
  const nos = upTo(x.open.flatMap((i) => from[i]!)).sort((a, b) => a - b).map((i) => i + 1).join(' · ');
  if (x.stop === 'dead') return `죽는 점입니다. 더 가려면 벌어져야 하는 이음: ${nos}`;
  if (x.stop === 'fork') return `여기를 지나면 두 가지로 움직일 수 있고, 어느 쪽인지 이음만으로는 정해지지 않아 멈춥니다. 한 줄로 놓인 이음: ${nos}`;
  return x.stop ? '걸음이 너무 잘아져 그만두었습니다.' : null;
}
/** 걸리는 데(621차): 보낸 것과 그때까지의 답. done이 거짓이면 거기까지만 본 것이다. all은 가까워지는 틈(622차)까지 다 보았는지 */
export interface Bumps {
  sent: Sweeping;
  hits: LinkHits;
  done: boolean;
  all: boolean;
}
export type Way = 'up' | 'down';
/** 그쪽으로 갈 때 처음 걸리는 것(처음부터 겹쳐 있던 짝은 따로 센다) */
export const firstBump = (b: Bumps | null, way: Way): LinkHit | null => b?.hits[way].find((x) => !x.held) ?? null;
/** 부딪히지 않고 갈 수 있는 두 끝 */
export const freeOf = (b: Bumps | null, p: Path): [number, number] => [firstBump(b, 'down')?.s ?? p.down.end, firstBump(b, 'up')?.s ?? p.up.end];
/** 어느 쪽들을 보는지: 처음이 0이면 앞쪽만 */
export const waysOf = ([lo, hi]: readonly [number, number]): Way[] => [...(hi > 0 ? (['up'] as const) : []), ...(lo < 0 ? (['down'] as const) : [])];
export const SIDE: Record<Way, string> = { up: '앞쪽', down: '뒤쪽' };
/** 나사를 따라 나아가거나 제 축으로 도는 부품은 보지 못했다(624차): 그런 것이 있으면 「걸리지 않는다」고도 「부딪히지 않고 움직인다」고도 말하지 않는다. 보지 않은 것이 몇인지는 bumpCares가 말한다 */
export const blind = ({ sent }: Bumps): boolean => sent.risen + sent.spun > 0;
/** 쪽마다 한 줄: 어디서 걸리는지. 다 보지 못했고 걸린 것도 없으면 말하지 않는다 */
export const bumpSays = (b: Bumps, p: Path, pose: PoseText, range: readonly [number, number]): { way: Way; hit: LinkHit | null; text: string }[] => waysOf(range).flatMap((way, _, all): { way: Way; hit: LinkHit | null; text: string }[] => {
  const hit = firstBump(b, way);
  const head = all.length > 1 ? `${SIDE[way]} ` : '';
  return hit ? [{ way, hit, text: `${head}${pose(hit.s)}에서 걸립니다` }] : b.done && !blind(b) ? [{ way, hit, text: `${head}${pose(p[way].end)}까지 걸리지 않습니다` }] : [];
});
/** 실제로 갈 수 있는 데. 다 보았고 걸리는 것이 있을 때만 */
export const freeText = (b: Bumps, p: Path, pose: PoseText): string | null => (b.done && !blind(b) && (firstBump(b, 'up') || firstBump(b, 'down')) ? `부딪히지 않고 움직이는 데: ${freeOf(b, p).map(pose).join(' ~ ')}` : null);
/** 본 것과 보지 않은 것. bad는 그대로 믿으면 안 되는 것 */
export function bumpCares(b: Bumps, f: Pick<Fmt, 'num' | 'unit' | 'factor'>): { text: string; bad?: true }[] {
  const { hits, sent, done } = b;
  const rough = [...hits.up, ...hits.down].some((x) => x.approx);
  return [
    ...(done ? [] : [{ text: `부품 ${fmtCount(hits.pairs)}쌍 가운데 ${fmtCount(hits.seen)}쌍까지만 보았습니다. 보지 않은 짝이 더 먼저 걸릴 수 있습니다.`, bad: true as const }]),
    ...(hits.pairs ? [] : [{ text: '걸리는지 볼 수 있는 닫힌 입체가 움직이는 쪽과 그 상대에 없습니다.', bad: true as const }]),
    ...(hits.held.length ? [{ text: `처음부터 겹쳐 있던 짝 ${fmtCount(hits.held.length)}개는 그 뒤에 새로 닿는 데만 적었고, 거기에는 빠진 것이 있을 수 있습니다.`, bad: true as const }] : []),
    ...(sent.open ? [{ text: `닫힌 입체가 아닌 바디 ${fmtCount(sent.open)}개는 걸리는지 보지 않습니다.`, bad: true as const }] : []),
    ...(sent.hidden ? [{ text: `숨긴 바디 ${fmtCount(sent.hidden)}개는 보지 않았습니다.`, bad: true as const }] : []),
    ...(rough ? [{ text: '식이 없는 굽은 면이 닿는 자세는 삼각형으로 본 어림값입니다.' }] : []),
    ...(sent.meshed.length ? [{ text: `맞물린 부품 ${fmtCount(sent.meshed.length)}쌍은 모형에서 이의 둘레를 가르지 못해 그 둘끼리 걸리는지와 틈을 보지 않았습니다.`, bad: true as const }] : []),
    ...(sent.toothed.length ? [{ text: `맞물린 부품 ${fmtCount(sent.toothed.length)}쌍은 이끼리 닿는 것만 빼고 보았습니다. 이가 서로 맞는지는 보지 않습니다.` }] : []),
    ...(sent.threaded ? [{ text: `나사와 너트 ${fmtCount(sent.threaded)}쌍은 나사산이 물려 있어 그 둘끼리는 보지 않았습니다.` }] : []),
    ...(sent.risen ? [{ text: `나사를 따라 나아가는 바디 ${fmtCount(sent.risen)}개는 걸리는지와 틈을 보지 않았습니다.`, bad: true as const }] : []),
    ...(sent.spun ? [{ text: `제 축으로 도는 나사와 풀리 ${fmtCount(sent.spun)}개는 돌지 않는 것으로 두고 보았습니다. 손잡이처럼 둥글지 않은 데가 걸리는지는 보지 않습니다.`, bad: true as const }] : []),
    ...(sent.loose.size ? [{ text: `이음에 들지 않은 바디 ${fmtCount(sent.loose.size)}개는 제자리에 있는 것으로 보았습니다.` }] : []),
    { text: `맞닿아 미끄러지는 면은 걸린 것이 아닙니다. ${f.num(hits.tol * f.factor, 4)}${f.unit ? ` ${f.unit}` : ''}보다 얕게 스치는 것도 치지 않습니다.` },
  ];
}
// ── 가까워지는 틈(622차) ──
/** 표시 단위의 틈: 실제보다 넓게 말하지 않게 표시하는 자리에서 버린다 */
export const gapNum = (f: Pick<Fmt, 'factor' | 'places'>, v: number): number => Math.floor(v * f.factor * 10 ** f.places + 1e-6) / 10 ** f.places;
export const gapLen = (f: Pick<Fmt, 'len' | 'factor' | 'places'>, v: number): string => f.len(gapNum(f, v) / f.factor);
/** 그쪽의 토막(걸리기 앞 · 걸린 뒤) */
export const nearOf = (b: Bumps, way: Way, past = false): NearPart | null => b.hits.near?.[way].find((x) => x.past === past) ?? null;
/** 걸리지 않는 짝 가운데 가장 가까워지는 것 */
export const closestOf = (b: Bumps, way: Way): LinkGap | null => nearOf(b, way)?.list.find((x) => !x.hit) ?? null;
/** 쪽마다 한 줄: 걸리기 앞까지 가장 가까워지는 틈. 다 보지 못했으면 말하지 않는다 */
export const nearSays = (b: Bumps, pose: PoseText, f: Pick<Fmt, 'len' | 'factor' | 'places'>, range: readonly [number, number]): { way: Way; gap: LinkGap | null; text: string }[] => (b.all ? waysOf(range) : []).flatMap((way, _, all): { way: Way; gap: LinkGap | null; text: string }[] => {
  const part = nearOf(b, way);
  if (!part) return [];
  const gap = closestOf(b, way);
  if (!gap && blind(b)) return [];
  const head = all.length > 1 ? `${SIDE[way]}에서 ` : '';
  return [{ way, gap, text: gap ? `${head}걸리지 않는 부품은 모형의 치수로 ${gapLen(f, gap.d)}까지 가까워집니다(${pose(gap.s)}에서)` : `${head}걸리지 않는 부품 가운데 ${f.len(part.reach)}보다 가까워지는 것은 없습니다` }];
});
/** 넣은 틈보다 가까워지는 짝의 수: 부딪히지 않고 움직이는 데에서만 센다 */
export function narrowText(b: Bumps, f: Pick<Fmt, 'len'>): string | null {
  const { near } = b.hits;
  const parts = [...(near?.up ?? []), ...(near?.down ?? [])].filter((p) => !p.past);
  if (!b.all || !near || near.gap === null || !parts.length) return null;
  const n = new Set(parts.flatMap((p) => p.list.filter((x) => x.narrow.length).map((x) => `${x.a}|${x.b}`))).size;
  return n ? `넣은 틈 ${f.len(near.gap)}보다 가까워지는 부품 ${fmtCount(n)}쌍` : blind(b) ? null : `넣은 틈 ${f.len(near.gap)}보다 가까워지는 부품은 없습니다`;
}
/** 줄 하나의 좁은 범위. 걸리는 짝이면 걸리기 앞과 뒤를 나눠 */
export function narrowTexts(x: LinkGap, pose: PoseText): string[] {
  const say = (l: readonly (readonly [number, number])[]): string => l.map((r) => r.map(pose).join(' ~ ')).join(', ');
  if (!x.narrow.length) return [];
  if (!x.hit) return [`넣은 틈보다 좁은 데: ${say(x.narrow)}`];
  // 처음 자리(0)에 가까운 쪽이 걸리기 앞이다
  const cut = (before: boolean): [number, number][] => x.narrow.flatMap(([p, q]): [number, number][] => {
    const [lo, hi] = (x.s >= 0) === before ? [p, Math.min(q, x.s)] : [Math.max(p, x.s), q];
    return hi > lo ? [[lo, hi]] : [];
  });
  const [before, after] = [cut(true), cut(false)];
  return [...(before.length ? [`걸리기 앞 좁은 데: ${say(before)}`] : []), ...(after.length ? [`걸린 뒤 좁은 데: ${say(after)}`] : [])];
}
/** 그 줄에 덧붙일 말 */
export const gapNotes = (x: LinkGap, pose: PoseText, f: Pick<Fmt, 'len' | 'factor' | 'places'>): string[] => [
  ...(x.over ? ['층 사이의 틈'] : []),
  ...(x.side ? [`옆으로는 ${gapLen(f, x.side.d)}까지(${pose(x.side.s)}에서)`] : []),
  ...narrowTexts(x, pose),
  ...(x.start !== undefined && !x.hit ? [`처음 자리에 이미 ${gapLen(f, x.start)}인 다른 데가 있음`] : []),
  ...(x.approx ? [x.approx === 'rim' ? '곡선으로 끝나는 평면의 가장자리라 어림값' : '식이 없는 굽은 면이라 어림값'] : []),
];
export const NEAR_PAST = '걸리는 자세를 지난 뒤 가까워지는 부품';
/** 틈의 말의 한계와, 보지 않은 것 */
export function nearCares(b: Bumps, f: Pick<Fmt, 'len'>, many: number): { text: string; bad?: true }[] {
  const { near, held } = b.hits;
  if (!b.done) return [];
  if (!near) return [{ text: '걸리지 않는 부품이 얼마나 가까워지는지는 보지 않았습니다.', bad: true }];
  const parts = [...near.up, ...near.down];
  const always = parts.reduce((m, p) => Math.max(m, p.always), 0);
  return [
    ...(b.all ? [] : [{ text: `틈은 부품 ${fmtCount(near.pairs)}쌍 가운데 ${fmtCount(near.seen)}쌍까지만 보았습니다. 보지 않은 짝이 더 가까워질 수 있습니다.`, bad: true as const }]),
    ...(near.tired ? [{ text: `면이 아주 많은 부품 ${fmtCount(near.tired)}쌍은 셈을 끝까지 하지 못했습니다. 거기에는 더 가까워지는 데가 있을 수 있습니다.`, bad: true as const }] : []),
    { text: '틈은 모형의 치수로 잰 것입니다. 만든 치수의 공차와 이음의 흔들림 · 휨만큼 실제로는 더 가까워져 닿을 수 있습니다. 어느 안전 기준에 맞는지는 말하지 않습니다.' },
    { text: '처음 자리보다 다가오지 않는 데(이음의 둘레 · 나란히 놓인 판)는 적지 않습니다.' },
    ...(parts.length ? [{ text: `${f.len(parts[0]!.reach)}보다 멀리 지나가는 부품은 적지 않습니다. 더 먼 데까지 보려면 「보려는 틈」에 그 값을 넣으십시오.` }] : []),
    ...(always ? [{ text: `처음 자리에서 이미 넣은 틈보다 가깝고 더 다가오지 않는 부품이 ${fmtCount(always)}쌍 있습니다.` }] : []),
    ...(near.gap === null && parts.some((p) => p.list.length >= many) ? [{ text: `가장 가까워지는 ${fmtCount(many)}쌍까지만 적었습니다. 「보려는 틈」을 넣으면 그보다 가까워지는 부품을 모두 적습니다.` }] : []),
    ...(held.length ? [{ text: '처음부터 겹쳐 있던 짝의 틈은 보지 않았습니다.', bad: true as const }] : []),
    ...(parts.some((p) => p.past) ? [{ text: '걸리는 자세를 지난 뒤의 줄은 막는 부품이 없다고 치고 끝까지 움직였을 때의 것입니다.' }] : []),
  ];
}
/** 막대 밑에 그을 좁은 범위들: 겹치는 것은 하나로 */
export function tightOf(b: Bumps | null): [number, number][] {
  const near = b?.all ? b.hits.near : undefined;
  const l = near ? [...near.up, ...near.down].flatMap((p) => p.list.flatMap((x) => x.narrow.map(([a, c]): [number, number] => [a, c]))) : [];
  return l.sort((p, q) => p[0] - q[0]).reduce<[number, number][]>((out, x) => {
    const last = out[out.length - 1];
    if (last && x[0] <= last[1] + 1e-9 * (1 + Math.abs(last[1]))) last[1] = Math.max(last[1], x[1]);
    else out.push(x);
    return out;
  }, []);
}
export const BUMP_LIST = '목록은 막는 부품이 없다고 치고 끝까지 움직였을 때 저마다 처음 걸리는 데입니다.';
/** 그 줄에 덧붙일 말 */
export const bumpNotes = (b: Bumps, x: LinkHit): string[] => [...(x.approx ? ['식이 없는 굽은 면이라 어림값'] : []), ...(x.held ? ['처음부터 겹쳐 있던 짝'] : []), ...(b.sent.loose.has(x.a) || b.sent.loose.has(x.b) ? ['이음에 들지 않은 부품'] : [])];
/** 읽어 줄 한 줄 */
export const reachText = (p: Path, pose: PoseText, [lo, hi]: readonly [number, number]): string[] => [...(hi > 0 ? [endText(p.up, pose)] : []), ...(lo < 0 ? [endText(p.down, pose)] : [])];

// ───────────────────────── 남기기 ─────────────────────────

/** 이 브라우저에 남긴 이음. 부품은 그물의 id와 이름 */
export interface KeptLink {
  v: 1;
  /** 보려는 틈(mm) */
  gap?: number;
  /** 끄는 빠르기: 돌릴 때(바퀴/분)와 밀 때(mm/초) */
  pace?: { turn?: number; slide?: number };
  ties: (Omit<Tie, 'parts'> & { parts: [id: string, name: string][] })[];
  still: [id: string, name: string][];
}
const HEAD = 'opencad-step.link.';
const keyOf = (file: string): string => `${HEAD}${file}`;
export function keepLink(file: string, ties: readonly Tie[], still: ReadonlySet<string>, nameOf: (part: string) => string, gap: number | null = null, pace: Readonly<Record<Motion['kind'], number | null>> = { turn: null, slide: null }): void {
  const said = (p: string): [string, string] => [p, nameOf(p)];
  try {
    safeLocalStorage()?.setItem(keyOf(file), JSON.stringify({ v: 1, ties: ties.map((t) => ({ ...t, parts: t.parts.map(said) })), still: [...still].map(said), ...(gap === null ? {} : { gap }), ...(pace.turn === null && pace.slide === null ? {} : { pace: { ...(pace.turn === null ? {} : { turn: pace.turn }), ...(pace.slide === null ? {} : { slide: pace.slide }) } }) } satisfies KeptLink));
  } catch {
    // 저장소가 막혔거나 가득 차도 지금 창에서는 그대로 쓴다
  }
}
/** 남긴 이음을 지금 파일에서 찾는다: 같은 번호의 부품이 같은 이름일 때만. 찾지 못한 이음의 수도 */
export function keptLink(file: string, nameOf: (part: string) => string | null): { ties: Tie[]; still: string[]; lost: number; gap: number | null; pace: Record<Motion['kind'], number | null> } | null {
  try {
    const x = JSON.parse(safeLocalStorage()?.getItem(keyOf(file)) ?? 'null') as KeptLink | null;
    if (x?.v !== 1 || !Array.isArray(x.ties)) return null;
    const vec = (v: unknown): v is V3 => Array.isArray(v) && v.length === 3 && v.every((c) => typeof c === 'number' && Number.isFinite(c));
    const here = (l: unknown): string[] => (Array.isArray(l) ? l : []).flatMap((p) => (Array.isArray(p) && typeof p[0] === 'string' && nameOf(p[0]) === p[1] ? [p[0]] : []));
    const ties = x.ties.flatMap((t): Tie[] => {
      const parts = here(t?.parts);
      const teeth = Array.isArray(t?.teeth) && t.teeth.length === 2 && t.teeth.every((v) => Number.isFinite(v) && v > 0) ? t.teeth : undefined;
      return t && t.kind in TIE && vec(t.o) && vec(t.a) && parts.length === t.parts.length && parts.length > 1 && (teeth || !isGear(t.kind)) ? [{ kind: t.kind, o: t.o, a: t.a, parts, gap: Number(t.gap) || 0, ...(teeth ? { teeth: [teeth[0]!, teeth[1]!] as [number, number] } : {}), ...(t.flip === true ? { flip: true as const } : {}) }] : [];
    });
    const size = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);
    return { ties, still: here(x.still), lost: x.ties.length - ties.length, gap: size(x.gap), pace: { turn: size(x.pace?.turn), slide: size(x.pace?.slide) } };
  } catch {
    return null;
  }
}
/** 3D에서 이 묶음이 그리는 것(doc.ts StepDoc.links) */
export interface LinkMarks {
  readonly tagged: boolean;
  marks(v: Viewer3d): Annotation3d[];
}
/** 그 부품의 그물들의 꼭짓점(장면 좌표) */
export function* pointsOf(d: Pick<StepDoc, 'scene'>, meshes: readonly string[]): Generator<V3> {
  for (const m of d.scene.meshes) {
    if (!meshes.includes(m.id)) continue;
    const [o, M, P] = [m.origin ?? [0, 0, 0], m.matrix, m.positions];
    const step = Math.max(1, Math.floor(P.length / 3 / 4000)) * 3;
    for (let i = 0; i < P.length; i += step) {
      const [x, y, z] = [P[i]! + o[0]!, P[i + 1]! + o[1]!, P[i + 2]! + o[2]!];
      yield M ? [M[0]! * x + M[4]! * y + M[8]! * z + M[12]!, M[1]! * x + M[5]! * y + M[9]! * z + M[13]!, M[2]! * x + M[6]! * y + M[10]! * z + M[14]!] : [x, y, z];
    }
  }
}

/** 그 부품의 삼각형들(점마다 셋, 셋씩 — 장면 좌표) */
export function trianglesOf(d: Pick<StepDoc, 'scene'>, meshes: readonly string[]): Float64Array {
  const out: number[] = [];
  for (const m of d.scene.meshes) {
    if (!meshes.includes(m.id)) continue;
    const [o, M, P, I] = [m.origin ?? [0, 0, 0], m.matrix, m.positions, m.indices];
    const n = I?.length ?? P.length / 3;
    for (let k = 0; k < n; k++) {
      const i = (I ? I[k]! : k) * 3;
      const [x, y, z] = [P[i]! + o[0]!, P[i + 1]! + o[1]!, P[i + 2]! + o[2]!];
      if (M) out.push(M[0]! * x + M[4]! * y + M[8]! * z + M[12]!, M[1]! * x + M[5]! * y + M[9]! * z + M[13]!, M[2]! * x + M[6]! * y + M[10]! * z + M[14]!);
      else out.push(x, y, z);
    }
  }
  return Float64Array.from(out);
}

// ───────────────────────── 그래프 ─────────────────────────

/** 눈금 하나: 자리와 글 */
export interface Tick {
  at: number;
  text: string;
}
export interface Plot {
  /** 줄마다의 점들(w × h의 네모 안, y는 위에서 아래로) */
  lines: P2[][];
  x: Tick[];
  y: Tick[];
  /** 끄는 값 → x */
  on: (s: number) => number;
}
/** 1 · 2 · 5의 걸음으로 많아야 many개의 눈금 */
function ticks(lo: number, hi: number, many: number): number[] {
  const wide = (hi - lo) / many;
  if (!(wide > 0)) return [lo];
  const p = 10 ** Math.floor(Math.log10(wide));
  const by = ([1, 2, 5, 10].find((m) => m * p >= wide * 0.999) ?? 10) * p;
  return Array.from({ length: Math.floor(hi / by + 1e-9) - Math.ceil(lo / by - 1e-9) + 1 }, (_, i) => (Math.ceil(lo / by - 1e-9) + i) * by);
}
/** 자세마다의 값들을 w × h 안의 꺾은선으로. at과 rows는 화면의 값(도 · 표시 단위), cell은 눈금 하나가 차지할 가장 좁은 폭과 높이 */
export function plotOf(at: readonly number[], rows: readonly (readonly number[])[], w: number, h: number, say: (v: number) => string, cell: P2 = [42, 26]): Plot {
  const [a, b] = [at[0]!, at[at.length - 1]!];
  let [lo, hi] = [0, 0];
  for (const r of rows) for (const v of r) [lo, hi] = [Math.min(lo, v), Math.max(hi, v)];
  if (hi - lo < 1e-9) hi = lo + 1;
  const on = (s: number): number => (b > a ? ((s - a) / (b - a)) * w : w / 2);
  const up = (v: number): number => h - ((v - lo) / (hi - lo)) * h;
  return { lines: rows.map((r) => r.map((v, i): P2 => [on(at[i]!), up(v)])), on, x: ticks(a, b, Math.max(2, Math.floor(w / cell[0]))).map((v) => ({ at: on(v), text: say(v) })), y: ticks(lo, hi, Math.max(2, Math.floor(h / cell[1]))).map((v) => ({ at: up(v), text: say(v) })) };
}
