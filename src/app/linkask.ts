/**
 * 이어 움직이기의 물음과 말(620차 — 순수, DOM 없음): 끼움(fits.ts)에서 찾은 축을 이음의 후보로 묶고, 사람이 고른 이음을 평면의 기구(linkage.ts)로 옮기고, 화면(linkview.ts) · PDF · CSV · 엑셀(linkpaper.ts)이 함께 쓰는 말을 둔다.
 *
 * - 후보를 보일 뿐 이음을 정하지 않는다. 가만히 있는 부품도 사람이 고른다
 * - 축이 모두 나란하고 미끄럼이 그 축에 수직일 때만 셈한다. 아니면 어느 이음 때문인지 말하고 하지 않는다
 * - 자유가 남거나 이음이 넘치면 몇인지 말하고 셈하지 않는다. 한 축에 둘로 나뉜 이음(좌우의 핀)과 나란한 두 가이드는 하나로 센다
 * - 한 이음에서 제 축으로만 돌 수 있는 둥근 핀은 어느 쪽과 함께 돌아도 모양이 같다: 짝과 함께 움직이는 것으로 보고 그렇게 말한다
 */
import type { Viewer3d } from 'opencad-viewer3d';
import type { Annotation3d } from 'opencad-viewer3d/annotate';
import type { Fmt } from './display';
import type { StepDoc } from './doc';
import type { Fit } from './fits';
import { fmtCount } from './format';
import type { LinkAsk, LinkHit, LinkHits } from './linksweep';
import { shapeOf } from './moldshape';
import { countOf, type Drive, type Join, type Mech, type P2, type Path, type Pose, type Side } from './linkage';
import { poseMatrix, type V3 } from './moveask';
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

export type TieKind = 'pin' | 'slide' | 'weld';
/** 이음 하나. 부품은 그 부품의 첫 그물의 id로 적는다 */
export interface Tie {
  kind: TieKind;
  /** 축 위의 점과 방향(붙음이면 쓰지 않는다) */
  o: V3;
  a: V3;
  parts: string[];
  /** 지름의 틈(장면 단위). 끼움에서 온 것이 아니면 0 */
  gap: number;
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
}
const no = (text: string, more: Omit<Why, 'text'> = {}): { why: Why } => ({ why: { text, ...more } });
const upTo = <T>(l: readonly T[]): T[] => [...new Set(l)];

/** 고른 이음을 기구로 옮긴다. 셈할 수 없으면 까닭 */
export function build({ ties, still, driver, motion, round }: Setup): { built: Built } | { why: Why } {
  if (!ties.length) return no('이음을 고르십시오. 끄는 부품이 무엇에 이어져 있는지 골라야 나머지가 함께 움직입니다.');
  if (!still.size) return no('가만히 있는 부품을 하나 이상 고르십시오.');
  const pins = ties.flatMap((t, i) => (t.kind === 'pin' ? [i] : []));
  const n = motion.kind === 'turn' ? motion.a : pins.length ? ties[pins[0]!]!.a : null;
  if (!n) return no('핀으로 도는 이음이 하나는 있어야 어느 평면에서 움직이는지 압니다.');
  if (motion.kind === 'slide' && Math.abs(dot(motion.a, n)) > LEAN) return no('미는 방향이 핀의 축에 수직이 아니라 한 평면에서 움직이지 않습니다.', { ties: [pins[0]!] });
  const lean = ties.flatMap((t, i) => (t.kind === 'weld' ? [] : (t.kind === 'pin' ? len(cross(t.a, n)) : Math.abs(dot(t.a, n))) > LEAN ? [i] : []));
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

  const plane = ((): Built['plane'] => { const u = unit(cross(n, Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])); return { o: motion.kind === 'turn' ? motion.o : ties[pins[0]!]!.o, u, v: cross(n, u), n }; })();
  const flat = (p: V3): P2 => { const w = sub(p, plane.o); return [dot(w, plane.u), dot(w, plane.v)]; };
  const lean2 = (a: V3): P2 => { const [x, y] = [dot(a, plane.u), dot(a, plane.v)]; const l = Math.hypot(x, y) || 1; return [x / l, y / l]; };

  // 한 축의 핀은 부품을 나눠 가지면 한 자리, 같은 둘을 잇는 나란한 미끄럼은 하나
  const spots: { kind: 'pin' | 'slide'; at: P2; dir?: P2; links: number[]; from: number[]; gap: number }[] = [];
  const spare: number[] = [];
  ties.forEach((t, i) => {
    if (t.kind === 'weld') return;
    const links = upTo(t.parts.map((p) => linkOf.get(p)!));
    if (links.length < 2) {
      spare.push(i);
      return;
    }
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
    const dir = lean2(t.a);
    const had = spots.find((q) => q.kind === 'slide' && q.links.length === links.length && q.links.every((l) => links.includes(l)) && Math.abs(q.dir![0] * dir[1] - q.dir![1] * dir[0]) < LEAN);
    if (had) had.from.push(i);
    else spots.push({ kind: 'slide', at, dir, links, from: [i], gap: t.gap });
  });
  const drive: Drive = motion.kind === 'turn' ? { kind: 'turn', at: [0, 0] } : { kind: 'slide', dir: lean2(motion.a) };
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
  const mech: Mech = { links: parts.length, joins, drive };
  const { free, over, loose } = countOf(mech);
  if (free) return no(over ? `이음이 모자란 데와 넘치는 데가 함께 있습니다: 자유가 ${fmtCount(free)}만큼 남고 이음이 ${fmtCount(over)}만큼 넘칩니다.` : `이음이 모자랍니다: 자유가 ${fmtCount(free)}만큼 남아 이 부품들이 어디로 갈지 정해지지 않습니다.`, { parts: loose.map((i) => parts[i]!.find((p) => !idle.some((x) => x.part === p)) ?? parts[i]![0]!) });
  if (over) return no(`이음이 ${fmtCount(over)}만큼 넘칩니다. 같은 일을 하는 이음이나 부품이 둘 있으면 하나를 끄거나 「붙음」으로 묶으십시오.`);
  return { built: { mech, plane, linkOf, parts, from, gaps: spots.map((s) => s.gap), idle, spare } };
}
/** 걸리는 데를 물을 것: 보이는 바디마다 형상과 링크(이음에 들지 않은 부품은 가만히 있는 것이다). closed가 거짓이라 보내지 못한 바디와 숨긴 바디의 수도 */
export interface Sweeping {
  ask: LinkAsk;
  ids: string[];
  /** 이음에 들지 않은 바디(ids의 차례) */
  loose: ReadonlySet<number>;
  open: number;
  hidden: number;
}
export function sweepOf(d: Pick<StepDoc, 'scene' | 'faces'>, built: Built, range: { lo: number; hi: number }, mm: number, partOf: (mesh: string) => string, on: (mesh: string) => boolean): Sweeping {
  const out: Sweeping & { loose: Set<number> } = { ask: { shapes: [], links: [], mm, plane: built.plane, mech: built.mech, gaps: built.gaps, from: range.lo, to: range.hi }, ids: [], loose: new Set(), open: 0, hidden: 0 };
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
    const link = built.linkOf.get(partOf(m.id));
    if (link === undefined) out.loose.add(shapes.length);
    shapes.push({ ...s, closed: true });
    links.push(link ?? 0);
    out.ids.push(m.id);
  }
  return { ...out, ask: { ...out.ask, shapes, links } };
}
/** 링크의 자세 → 열 우선 4×4 */
export function matrixOf({ plane: { o, u, v, n } }: Pick<Built, 'plane'>, { x, y, t }: Pose): number[] {
  const m = poseMatrix({ kind: 'turn', o, a: n }, t);
  for (let k = 0; k < 3; k++) m[12 + k] = m[12 + k]! + x * u[k]! + y * v[k]!;
  return m;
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
const carry = ({ plane: { o, u, v } }: Pick<Built, 'plane'>, p: V3, q: Pose): V3 => {
  const w = sub(p, o);
  const [a, b] = [dot(w, u), dot(w, v)];
  const [c, k] = [Math.cos(q.t), Math.sin(q.t)];
  const [da, db] = [c * a - k * b + q.x - a, k * a + c * b + q.y - b];
  return p.map((z, i) => z + u[i]! * da + v[i]! * db) as V3;
};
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
function peak(at: readonly number[], v: readonly number[], of: (s: number) => number): { v: number; s: number } {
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
    const gone = (q: Pose): number => len(sub(carry(b, c, q), c));
    const t = all.map((q) => q[link]!.t);
    const low = peak(at, t.map((v) => 0 - v), (s) => 0 - turn(s));
    return [{ link, low: { v: 0 - low.v, s: low.s }, high: peak(at, t, turn), far: peak(at, all.map((q) => gone(q[link]!)), (s) => gone(path.at(s)[link]!)) }];
  });
}
export function drawTrail(b: Built, path: Path, trail: Trail, at = spread(path)): Drawn {
  const where = (s: number): V3 => carry(b, trail.p, path.at(s)[trail.link]!);
  const line = at.map(where);
  const away = (p: V3): number => len(sub(p, trail.p));
  return { trail, line, long: line.reduce((n, p, i) => (i ? n + len(sub(p, line[i - 1]!)) : 0), 0), far: peak(at, line.map(away), (s) => away(where(s))) };
}
/** 그 자세에서 점이 간 거리 */
export const goneBy = (b: Built, path: Path, trail: Trail, s: number): number => len(sub(carry(b, trail.p, path.at(s)[trail.link]!), trail.p));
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

export const TIE: Record<TieKind, string> = { pin: '핀으로 돎', slide: '축을 따라 미끄러짐', weld: '붙어 함께 움직임' };
export const LINK_LIMITS = [
  '부품끼리 걸리는지는 보지 않았습니다. 이음만 보고 낸 자세라, 여기서 움직여도 실제로는 부품이 부딪혀 막힐 수 있습니다.',
  '틈이 있는 끼움은 축이 맞은 것으로 봅니다. 미끄러지는 부품이 홈이나 구멍의 끝에서 빠지는지는 보지 않습니다.',
  '힘 · 무게 · 마찰 · 스프링은 보지 않습니다. 더 못 가는 자세의 가까이에서는 작은 마찰에도 먼저 멈출 수 있습니다.',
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
/** 걸리는 데(621차): 보낸 것과 그때까지의 답. done이 거짓이면 거기까지만 본 것이다 */
export interface Bumps {
  sent: Sweeping;
  hits: LinkHits;
  done: boolean;
}
export type Way = 'up' | 'down';
/** 그쪽으로 갈 때 처음 걸리는 것(처음부터 겹쳐 있던 짝은 따로 센다) */
export const firstBump = (b: Bumps | null, way: Way): LinkHit | null => b?.hits[way].find((x) => !x.held) ?? null;
/** 부딪히지 않고 갈 수 있는 두 끝 */
export const freeOf = (b: Bumps | null, p: Path): [number, number] => [firstBump(b, 'down')?.s ?? p.down.end, firstBump(b, 'up')?.s ?? p.up.end];
/** 어느 쪽들을 보는지: 처음이 0이면 앞쪽만 */
export const waysOf = ([lo, hi]: readonly [number, number]): Way[] => [...(hi > 0 ? (['up'] as const) : []), ...(lo < 0 ? (['down'] as const) : [])];
export const SIDE: Record<Way, string> = { up: '앞쪽', down: '뒤쪽' };
/** 쪽마다 한 줄: 어디서 걸리는지. 다 보지 못했고 걸린 것도 없으면 말하지 않는다 */
export const bumpSays = (b: Bumps, p: Path, pose: PoseText, range: readonly [number, number]): { way: Way; hit: LinkHit | null; text: string }[] => waysOf(range).flatMap((way, _, all): { way: Way; hit: LinkHit | null; text: string }[] => {
  const hit = firstBump(b, way);
  const head = all.length > 1 ? `${SIDE[way]} ` : '';
  return hit ? [{ way, hit, text: `${head}${pose(hit.s)}에서 걸립니다` }] : b.done ? [{ way, hit, text: `${head}${pose(p[way].end)}까지 걸리지 않습니다` }] : [];
});
/** 실제로 갈 수 있는 데. 다 보았고 걸리는 것이 있을 때만 */
export const freeText = (b: Bumps, p: Path, pose: PoseText): string | null => (b.done && (firstBump(b, 'up') || firstBump(b, 'down')) ? `부딪히지 않고 움직이는 데: ${freeOf(b, p).map(pose).join(' ~ ')}` : null);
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
    ...(sent.loose.size ? [{ text: `이음에 들지 않은 바디 ${fmtCount(sent.loose.size)}개는 제자리에 있는 것으로 보았습니다.` }] : []),
    { text: `맞닿아 미끄러지는 면은 걸린 것이 아닙니다. ${f.num(hits.tol * f.factor, 4)}${f.unit ? ` ${f.unit}` : ''}보다 얕게 스치는 것도 치지 않습니다.` },
  ];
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
  ties: (Omit<Tie, 'parts'> & { parts: [id: string, name: string][] })[];
  still: [id: string, name: string][];
}
const HEAD = 'opencad-step.link.';
const keyOf = (file: string): string => `${HEAD}${file}`;
export function keepLink(file: string, ties: readonly Tie[], still: ReadonlySet<string>, nameOf: (part: string) => string): void {
  const said = (p: string): [string, string] => [p, nameOf(p)];
  try {
    safeLocalStorage()?.setItem(keyOf(file), JSON.stringify({ v: 1, ties: ties.map((t) => ({ ...t, parts: t.parts.map(said) })), still: [...still].map(said) } satisfies KeptLink));
  } catch {
    // 저장소가 막혔거나 가득 차도 지금 창에서는 그대로 쓴다
  }
}
/** 남긴 이음을 지금 파일에서 찾는다: 같은 번호의 부품이 같은 이름일 때만. 찾지 못한 이음의 수도 */
export function keptLink(file: string, nameOf: (part: string) => string | null): { ties: Tie[]; still: string[]; lost: number } | null {
  try {
    const x = JSON.parse(safeLocalStorage()?.getItem(keyOf(file)) ?? 'null') as KeptLink | null;
    if (x?.v !== 1 || !Array.isArray(x.ties)) return null;
    const vec = (v: unknown): v is V3 => Array.isArray(v) && v.length === 3 && v.every((c) => typeof c === 'number' && Number.isFinite(c));
    const here = (l: unknown): string[] => (Array.isArray(l) ? l : []).flatMap((p) => (Array.isArray(p) && typeof p[0] === 'string' && nameOf(p[0]) === p[1] ? [p[0]] : []));
    const ties = x.ties.flatMap((t): Tie[] => {
      const parts = here(t?.parts);
      return t && t.kind in TIE && vec(t.o) && vec(t.a) && parts.length === t.parts.length && parts.length > 1 ? [{ kind: t.kind, o: t.o, a: t.a, parts, gap: Number(t.gap) || 0 }] : [];
    });
    return { ties, still: here(x.still), lost: x.ties.length - ties.length };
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
