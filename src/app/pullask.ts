/**
 * 이 부품을 빼려면의 물음과 말(616차 — 순수, DOM 없음. 화면 pullview.ts와 파일 pullpaper.ts가 함께 쓴다): 보이는 부품들과 체결 부품 표 · 끼움 표를 셈(pullout.ts)의 물음으로 옮기고, 답을 걸음의 줄로 묶는다.
 *
 * - 볼트 · 너트 · 와셔는 저마다 한 부품이다. 한 부품에 볼트가 여럿 든 파일도 하나씩 푼다
 * - 머리가 둥글고 공구 홈이 없는 것과 물린 데를 찾지 못한 볼트도 지나는 부품들을 묶은 것으로 본다: 모르면 풀어야 하는 것으로
 * - 틈이 없는 끼움은 빠지지 않을 수 있다고 하고, 볼트가 그려지지 않은 맞댄 구멍은 볼트가 있을 수 있다고 한다. 묶인 것으로 볼지는 사람이 정한다
 */
import type { Viewer3d } from 'opencad-viewer3d';
import type { Annotation3d } from 'opencad-viewer3d/annotate';
import { type KindRow, partAsk } from './bom';
import type { Fmt } from './display';
import { meshById, type StepDoc } from './doc';
import { waySolids } from './explode';
import type { FastenResult } from './fasten';
import { readName } from './fastname';
import { fastened, type Fastened, type Item, type Joint } from './fasttable';
import { itemName } from './fastwords';
import type { Fit, FitResult, FitSeat } from './fits';
import type { FitSide } from './fittable';
import { sidesOf } from './fittable';
import { fmtCount } from './format';
import type { HoleShape } from './holes';
import { mmOf } from './liftask';
import { wayText } from './milltable';
import { physProps } from './physics';
import type { FallHow, PullAnswer, PullAsk, PullFit, PullJoint, PullStep } from './pullout';
import type { PullPlan, PullTool, PullWrench } from './pullplan';
import { safeLocalStorage } from './theme';
import type { Piece, V3 } from './unmakesee';
import { keptTools, sayText, talkOf, TOOL, UNKNOWN, wayOf, wrenchAsk } from './wrenchask';

export type PullWorkerRequest = { id: number; type: 'read'; shapes: HoleShape[]; seats: FitSeat[] } | { id: number; type: 'pull'; shape?: { pieces: Piece[]; atoms: number[][] }; ask: PullAsk; wrench: PullWrench | null };
export type PullWorkerResponse = { id: number; type: 'progress'; done: number; total: number } | { id: number; type: 'read'; bolts: FastenResult; fits: FitResult } | { id: number; type: 'plan'; plan: PullPlan } | { id: number; type: 'error'; message: string };

// ───────────────────────── 넣는 값 ─────────────────────────

/** 옆으로 남길 틈(mm)과 위쪽 */
export interface PullUse {
  room: number;
  up: V3;
}
export const UPS: readonly V3[] = [[0, 0, 1], [0, 1, 0], [1, 0, 0], [0, 0, -1], [0, -1, 0], [-1, 0, 0]];
export const FIRST_ROOM = 0.5;
export const roomOk = (v: number): boolean => v >= 0 && v <= 1000;
/** 닿은 것으로 볼 틈과, 이만큼 내려앉으면 떨어진다고 볼 거리(mm): 앱이 정한 값이다 */
const NEAR = 0.1;
const FALL = 1;
/** 볼트 구멍일 수 있다고 볼 가장 큰 지름(mm) */
const BOLT_HOLE = 40;
const KEY = 'opencad-step.pull';
export function keptPull(): PullUse {
  try {
    const x = JSON.parse(safeLocalStorage()?.getItem(KEY) ?? 'null') as { room?: unknown } | null;
    if (typeof x?.room === 'number' && roomOk(x.room)) return { room: x.room, up: UPS[0]! };
  } catch {
    // 못 읽으면 처음 값으로
  }
  return { room: FIRST_ROOM, up: UPS[0]! };
}
export function keepPull(u: PullUse): void {
  try {
    safeLocalStorage()?.setItem(KEY, JSON.stringify({ room: u.room }));
  } catch {
    // 저장소가 막혔거나 가득 차도 지금 창에서는 그대로 쓴다
  }
}
/** 사람이 고른 것들(그물의 id) */
export interface PullPicks {
  target: string[];
  fixed: string[];
  gone: string[];
  /** 서로 떼지 않을 묶음들. weld는 용접 표에서 켠 이음 */
  ties: { ids: string[]; weld?: true }[];
}

// ───────────────────────── 물음 ─────────────────────────

/** 보이는 부품들에서 한 번만 짓는 것 */
export interface PullBase {
  d: StepDoc;
  pieces: Piece[];
  atoms: number[][];
  /** 부품 → 그물들, 그물 → 부품 */
  meshes: string[][];
  atomOf: Map<string, number>;
  /** 체결 부품을 찾은 자리들(그물) */
  ids: string[];
  fast: Fastened;
  joints: PullJoint[];
  /** joints의 차례대로: 체결 부품 표의 볼트. 볼트인지 모르는 것은 그 부품 */
  bolts: { item: Item; joint: number | null }[];
  /** 리벳이 묶은 짝들 */
  rivets: [number, number][];
  kg: (number | null)[];
  fits: (PullFit & { tight: boolean })[];
  /** 볼트가 그려지지 않은 맞댄 구멍들 */
  holes: { a: number; b: number; d: number }[];
  side: Map<string, FitSide>;
  shown: string[];
}

export function pullBase(d: StepDoc, shown: ReadonlySet<string>, ids: string[], found: { bolts: FastenResult; fits: FitResult }, rows: readonly KindRow[]): PullBase {
  const mm = mmOf(d);
  const list = d.scene.meshes.filter((m) => shown.has(m.id));
  const { pieces, nth } = waySolids(list, d.faces);
  const parts = partAsk(d, (id) => shown.has(id));
  const fast = fastened(found.bolts, ids, parts, (id) => meshById(d.scene, id)?.name ?? id, mm);
  const make = new Map(found.bolts.list.map((x) => [ids[x.seat]!, x.make]));
  // 볼트 · 너트 · 와셔와, 볼트일 수 있는 것
  const doubt = fast.items.filter((x) => (x.doubt === 'head' ? boltLike(x, mm) : x.doubt === 'slot') && x.found?.passes?.length);
  const tight = fast.joints.filter((j) => threaded(j));
  const screws = new Set([...tight.flatMap((j) => [j.bolt.seat, ...j.into.flatMap((q) => (q.how === 'nut' ? [q.seat] : [])), ...j.washers.flat()]), ...doubt.map((x) => x.seat)].map((s) => ids[s]!));
  const meshes: string[][] = [];
  const atomOf = new Map<string, number>();
  const put = (own: readonly string[]): void => {
    const some = own.filter((id) => nth.has(id) && !atomOf.has(id));
    if (!some.length) return;
    const a = meshes.push(some) - 1;
    for (const id of some) atomOf.set(id, a);
  };
  for (const p of parts.list) for (const place of p.places) {
    const own = place.filter((id) => screws.has(id));
    if (!own.length || (own.length === 1 && place.every((id) => id === own[0] || make.get(id) === 'ring'))) put(place);
    else {
      for (const id of own) put([id]);
      put(place.filter((id) => !screws.has(id)));
    }
  }
  for (const m of list) put([m.id]);
  const at = (seats: readonly number[]): number[] => [...new Set(seats.flatMap((s) => atomOf.get(ids[s]!) ?? []))];
  const joints: PullJoint[] = [];
  const bolts: PullBase['bolts'] = [];
  const ties: [number, number][] = [];
  for (const j of tight) {
    const got = jointOf(j, at, ties);
    if (!got) continue;
    joints.push(got);
    bolts.push({ item: j.bolt, joint: fast.joints.indexOf(j) });
  }
  for (const x of doubt) {
    const [out] = at([x.seat]);
    if (out === undefined) continue;
    joints.push({ out: [out], off: [], loose: [], held: at(x.found!.passes!.map((p) => p.seat)), way: x.found!.a.map((v) => 0 - v) as V3 });
    bolts.push({ item: x, joint: null });
  }
  const rivets = fast.items.flatMap((x) => (x.kind === 'rivet' ? at((x.found?.passes ?? []).map((p) => p.seat)).map((a): [number, number] => [at([x.seat])[0]!, a]) : []));
  const own = new Set(joints.flatMap((j) => [...j.out, ...j.off, ...j.loose]));
  const byId = new Map(list.map((m) => [m.id, m]));
  const rho = new Map(rows.flatMap((r) => r.places.flatMap((p) => p.ids.map((id) => [id, r.rho] as const))));
  const kg = meshes.map((l) => {
    const p = physProps(l.map((id) => byId.get(id)!), null, { faces: d.faces, sceneMm: mm, picked: rho.get(l[0]!) ?? null });
    return p.closed && p.mass ? p.mass : null;
  });
  const fits = found.fits.list.flatMap((x): PullBase['fits'] => {
    const [a, b] = [atomOf.get(ids[x.a]!), atomOf.get(ids[x.b]!)];
    if (x.kind !== 'pin' || a === undefined || b === undefined || a === b || own.has(a) || own.has(b)) return [];
    return [{ a, b, dir: x.dir, free: x.db - x.da, tight: x.db - x.da <= 1e-5 * x.db }];
  });
  const base = { d, pieces, atoms: meshes.map((l) => l.map((id) => nth.get(id)!)), meshes, atomOf, ids, fast, joints, bolts, rivets: [...rivets, ...ties], kg, fits, side: sidesOf(parts), shown: [...shown] };
  return { ...base, holes: bareHoles(found.fits.list, fast, base, mm) };
}
/** 볼트로 볼 만한 둥근 머리인지: 턱이 진 축과 가르는 크기는 앱이 정한 것이다 */
const boltLike = (x: Item, mm: number): boolean => x.d * mm <= 24 && x.wide >= 1.3 * x.d && x.wide <= 2.4 * x.d && x.high <= 1.2 * x.d && x.long <= 25 * x.d && (x.found?.passes?.length ?? 0) > 1;
/**
 * 정말 나사로 물렸는지. 머리에 공구 홈이 없거나 머리가 없는 것은, 턱이 진 축을 가는 데에 끼운 베어링도 「자루보다 가는 구멍」이라 표가 볼트로 읽는다:
 * 너트가 있거나, 이름이 볼트이거나, 나사산을 그렸거나, 구멍이 자루의 가장 가는 데보다도 가늘어야 한다
 */
function threaded(j: Joint): boolean {
  const x = j.bolt.found!;
  if (x.make === 'bolt' || x.make === 'set' || j.into.some((q) => q.how === 'nut') || x.thread || readName(j.bolt.side.name).kind) return true;
  const taps = j.passes.filter((p) => j.into.some((q) => q.seat === p.seat));
  return taps.length > 0 && taps.every((p) => p.d < 0.999 * (x.thin ?? x.d));
}
/** 볼트 하나 → 나오는 것들과 묶는 것들 */
function jointOf(j: Joint, at: (seats: readonly number[]) => number[], ties: [number, number][]): PullJoint | null {
  const x = j.bolt.found!;
  const [bolt] = at([j.bolt.seat]);
  if (bolt === undefined) return null;
  const nuts = j.into.filter((q) => q.how === 'nut').map((q) => q.seat);
  const taps = j.into.filter((q) => q.how === 'tap').map((q) => q.seat);
  const loose = at(j.washers.flat());
  const back = x.a.map((v) => 0 - v) as V3;
  const wide = new Set([...nuts, ...j.washers.flat()]);
  // 물린 데를 찾지 못했으면 지나는 것을 모두 묶은 것으로 본다
  const held = at([...j.parts, ...taps, ...(j.into.length ? [] : j.passes.map((p) => p.seat).filter((s) => !wide.has(s)))]);
  if (j.bolt.kind === 'set') return { out: [bolt], off: [], loose, held, way: back, tip: true };
  if (j.bolt.kind !== 'stud') return { out: [bolt], off: at(nuts), loose, held, way: back };
  // 스터드: 나사 구멍에 박힌 것은 그 부품에 남고 너트만 푼다. 양쪽이 너트면 어느 쪽 너트를 풀어도 된다
  const mid = x.hi / 2;
  const spot = (seat: number): number => { const p = j.passes.find((q) => q.seat === seat)!; return (p.lo + p.hi) / 2; };
  const [head, tail] = [at(nuts.filter((s) => spot(s) <= mid)), at(nuts.filter((s) => spot(s) > mid))];
  // 자루와 같은 지름으로 그린 나사 구멍은 표가 물린 데로 세지 않는다: 너트가 없는 쪽 끝이 꼭 맞은 구멍이면 거기 박힌 것이다
  const plain = j.passes.filter((p) => !wide.has(p.seat));
  const last = head.length ? plain[plain.length - 1] : plain[0];
  if (!taps.length && !head.length !== !tail.length && last && last.d <= 1.005 * x.d) taps.push(last.seat);
  if (taps.length && nuts.length) {
    for (const t of at(taps)) ties.push([bolt, t]);
    return { out: tail.length ? tail : head, off: [], loose, held, way: tail.length ? x.a : back };
  }
  return { out: [bolt, ...head], off: tail, loose, held, way: back, both: { out: [bolt, ...tail], off: head } };
}
/** 맞댄 구멍 가운데 볼트도 핀도 지나지 않는 것 */
function bareHoles(list: readonly Fit[], fast: Fastened, x: Pick<PullBase, 'atomOf' | 'ids'>, mm: number): PullBase['holes'] {
  const full = new Set([...fast.joints.flatMap((j) => j.passes.flatMap((p) => p.faces.map((f) => `${p.seat} ${f}`))), ...list.flatMap((f) => (f.kind === 'pin' ? f.fb.map((q) => `${f.b} ${q}`) : []))]);
  return list.flatMap((f) => {
    const [a, b] = [x.atomOf.get(x.ids[f.a]!), x.atomOf.get(x.ids[f.b]!)];
    const d = Math.min(f.da, f.db);
    if (f.kind !== 'holes' || a === undefined || b === undefined || a === b || d * mm > BOLT_HOLE || f.fa.some((q) => full.has(`${f.a} ${q}`)) || f.fb.some((q) => full.has(`${f.b} ${q}`))) return [];
    return [{ a, b, d }];
  });
}

export function pullAsk(b: PullBase, p: PullPicks, u: PullUse): PullAsk {
  const mm = mmOf(b.d);
  const at = (ids: readonly string[]): number[] => [...new Set(ids.flatMap((id) => b.atomOf.get(id) ?? []))];
  return {
    joints: b.joints, target: at(p.target), fixed: at(p.fixed), gone: at(p.gone),
    ties: [...b.rivets, ...p.ties.flatMap(({ ids }) => { const [first, ...rest] = at(ids); return rest.map((a): [number, number] => [first!, a]); })],
    room: u.room / mm, near: NEAR / mm, fall: FALL / mm, up: u.up, kg: b.kg, fits: b.fits,
  };
}
/** 공구의 물음. 볼트의 차례는 joints와 같다(볼트인지 모르는 것은 끝이 없다) */
export function pullWrench(b: PullBase): PullWrench | null {
  const joints = b.bolts.flatMap((x) => (x.joint === null ? [] : [b.fast.joints[x.joint]!]));
  if (!joints.length) return null;
  const { ask, ids } = wrenchAsk(b.d, { joints, items: b.fast.items, ids: b.ids }, b.shown.filter((id) => b.atomOf.has(id)), mmOf(b.d), keptTools());
  let n = 0;
  return { ask: { ...ask, joints: b.bolts.map((x) => (x.joint === null ? { ends: [], own: [], held: [] } : ask.joints[n++]!)) }, atomOf: ids.map((id) => b.atomOf.get(id) ?? -1) };
}

/** 3D의 걸음(doc.ts StepDoc.pull) */
export interface PullMarks {
  readonly tagged: boolean;
  marks(v: Viewer3d): Annotation3d[];
}

// ───────────────────────── 걸음의 줄 ─────────────────────────

export interface PullRow {
  no: number;
  kind: PullStep['kind'];
  /** 이 줄에 든 걸음들(같은 볼트를 같은 쪽으로 같은 공구로 푸는 것은 한 줄) */
  steps: PullStep[];
  /** 옮기는 그물들과, 앞에 이미 나간 그물들 */
  meshes: string[];
  gone: string[];
  way: V3;
  go: number;
  /** 부품마다: 번호와 이름, 몇 개. ride는 달려 나오는 것 */
  names: PullName[];
  ride: PullName[];
  /** 볼트의 종류와 규격 */
  item: Item | null;
  /** 머리가 둥글어 볼트인지 모르는 것 */
  maybe: boolean;
  tool: PullTool | null;
  /** 볼트의 끝마다의 이름(머리 쪽 · 너트 쪽)과 맞변(mm. 육각이 아니면 null) */
  ends: { name: string; size: number | null }[];
  /** 공구가 들어가게 먼저 뺀 것들 */
  before: PullName[];
  kg: number;
  /** 무게를 모르는 것이 있다: 적어도 kg */
  least: boolean;
  spring: PullName[];
  falls: { how: FallHow; names: PullName[]; meshes: string[]; kg: number; least: boolean }[];
  /** 이때 떨어지는 짝의 틈 없는 끼움과, 볼트가 있을 수 있는 구멍들 */
  tight: [PullName, PullName][];
  holes: { a: PullName; b: PullName; d: number; count: number }[];
  bench: boolean;
}
export interface PullName {
  no: number | null;
  name: string;
  count: number;
}
export interface PullTable {
  base: PullBase;
  answer: PullAnswer;
  rows: PullRow[];
  /** 푸는 볼트의 수와, 고른 것보다 먼저 들어내는 것의 수 */
  bolts: number;
  parts: number;
}
const HEAD = '볼트 머리 쪽';

export function pullTable(b: PullBase, plan: PullPlan, target: readonly string[], wrench: PullWrench | null): PullTable {
  const { answer, tools } = plan;
  const names = (atoms: Iterable<number>): PullName[] => {
    const out: PullName[] = [];
    for (const a of atoms) {
      const s = b.side.get(b.meshes[a]![0]!) ?? { no: null, name: meshById(b.d.scene, b.meshes[a]![0]!)?.name ?? '' };
      const had = out.find((x) => x.no === s.no && x.name === s.name);
      if (had) had.count++;
      else out.push({ no: s.no, name: s.name, count: 1 });
    }
    return out.sort((p, q) => (p.no ?? 1e9) - (q.no ?? 1e9));
  };
  const weigh = (atoms: readonly number[]): { kg: number; least: boolean } => ({ kg: atoms.reduce((n, a) => n + (b.kg[a] ?? 0), 0), least: atoms.some((a) => b.kg[a] === null) });
  const ids = (atoms: readonly number[]): string[] => atoms.flatMap((a) => b.meshes[a]!);
  const allOf = (s: PullStep): number[] => { const j = s.joint === undefined ? null : b.joints[s.joint]!; return j ? [...new Set([...s.atoms, ...j.out, ...j.off, ...j.loose])] : s.atoms; };
  const rows: PullRow[] = [];
  answer.steps.forEach((s, i) => {
    const tool = tools[i] ?? null;
    const last = rows[rows.length - 1];
    const bolt = s.joint === undefined ? null : b.bolts[s.joint]!;
    if (last && bolt && last.item && !last.falls.length && last.bench === !!s.bench && last.maybe === (bolt.joint === null) && alike(last.item, bolt.item) && last.way.every((v, k) => Math.abs(v - s.way[k]!) < 1e-6) && sameTool(last.tool, tool) && !plan.before.some((x) => x.joint === s.joint) && !last.before.length) {
      last.steps.push(s);
      last.go = Math.max(last.go, s.go);
    } else {
      const own = bolt?.joint === null || !bolt ? null : b.fast.joints[bolt.joint]!;
      const stud = own?.bolt.kind === 'stud';
      const extra = plan.before.find((x) => x.joint === s.joint)?.atoms ?? [];
      rows.push({ no: rows.length + 1, kind: s.kind, steps: [s], meshes: [], gone: ids(s.gone), way: s.way, go: s.go, names: [], ride: [], item: bolt?.item ?? null, maybe: bolt?.joint === null, tool, ends: (tool?.ends ?? []).map((_, k) => { const d = wrench?.ask.joints[s.joint!]?.ends[k]?.drive; return { name: stud ? (k ? '반대쪽 너트' : '너트 쪽') : k ? '너트 쪽' : HEAD, size: d && typeof d === 'object' && d.how !== 'rec' ? d.s : null }; }), before: names(extra), kg: 0, least: false, spring: [], falls: [], tight: [], holes: [], bench: !!s.bench });
    }
    rows[rows.length - 1]!.falls.push(...s.falls.map(({ how, atoms }) => ({ how, names: names(atoms), meshes: ids(atoms), ...weigh(atoms) })));
  });
  const wanted = new Set(target);
  for (const r of rows) {
    const atoms = [...new Set(r.steps.flatMap(allOf))];
    const ride = new Set(r.steps.flatMap((s) => s.ride));
    const gone = new Set(r.steps[0]!.gone);
    const mine = new Set(atoms);
    r.meshes = ids(r.kind === 'bolt' ? r.steps.flatMap((s) => s.atoms) : atoms);
    r.names = names(atoms.filter((a) => !ride.has(a)));
    r.ride = names(ride);
    r.spring = names(new Set(r.steps.flatMap((s) => s.spring)));
    Object.assign(r, weigh(atoms));
    if (r.kind === 'bolt') continue;
    // 이 걸음에 서로 떨어지는 짝
    const parted = (a: number, c: number): boolean => mine.has(a) !== mine.has(c) && !gone.has(a) && !gone.has(c);
    for (const f of b.fits) if (f.tight && parted(f.a, f.b)) r.tight.push([names([f.a])[0]!, names([f.b])[0]!]);
    r.tight = r.tight.filter(([p, q], i) => r.tight.findIndex(([x, y]) => x.no === p.no && y.no === q.no && x.name === p.name && y.name === q.name) === i);
    for (const x of b.holes) {
      if (!parted(x.a, x.b)) continue;
      const [p, q] = [names([x.a])[0]!, names([x.b])[0]!];
      const had = r.holes.find((y) => y.a.no === p.no && y.b.no === q.no && y.a.name === p.name && y.b.name === q.name && Math.abs(y.d - x.d) <= 1e-3 * x.d);
      if (had) had.count++;
      else r.holes.push({ a: p, b: q, d: x.d, count: 1 });
    }
  }
  return { base: b, answer, rows, bolts: answer.steps.filter((s) => s.kind === 'bolt').length, parts: answer.steps.filter((s) => s.kind !== 'bolt' && !ids(s.atoms).some((id) => wanted.has(id))).length };
}
/** 같은 볼트인지: 규격의 글이 아니라 잰 값을 바로 견준다 */
const alike = (p: Item, q: Item): boolean => p.kind === q.kind && p.head === q.head && p.side.no === q.side.no && p.side.name === q.side.name && p.size?.label === q.size?.label && Math.abs(p.d - q.d) <= 1e-3 * p.d && Math.abs(p.long - q.long) <= 1e-3 * p.long;
const sameTool = (p: PullTool | null, q: PullTool | null): boolean => {
  if (!p || !q) return p === q;
  const [a, b] = [wayOf(p.ends), wayOf(q.ends)];
  return p.can === q.can && p.ends.length === q.ends.length && (a && b ? a.end === b.end && a.tool.tool === b.tool.tool && Math.abs(a.tool.turn - b.tool.turn) < 2e-3 : !a && !b && !p.can === !q.can && p.ends.every((e, i) => e.unknown === q.ends[i]!.unknown && e.path.ok === q.ends[i]!.path.ok && e.path.hits.join() === q.ends[i]!.path.hits.join()));
};

// ───────────────────────── 말 ─────────────────────────

export const nameText = (x: PullName): string => `${x.no === null ? '' : `${x.no}. `}${x.name || '—'}${x.count > 1 ? ` ×${fmtCount(x.count)}` : ''}`;
export const FALL_WORD: Record<FallHow, string> = { drop: '받치는 것이 없어 떨어짐', tip: '한쪽만 받쳐 기울어 떨어짐', slip: '끼움뿐이라 미끄러져 떨어질 수 있음' };
export const PULL_LIMITS = [
  '곧은 길만 봅니다. 돌리거나 기울여 빼는 것과, 나오다가 옆으로 꺾는 길은 모릅니다. 방향은 부품과 이웃의 면 · 축을 따라, 그것으로 모자라면 그 사이 45°로도 봅니다.',
  '접착 · 실런트 · 배선 · 배관과, 볼트가 얼마나 굳었는지는 모릅니다. 손이 들어가는지도 보지 않습니다.',
  '떨어질 것은 볼트 · 끼움 · 얹힌 자리로만 봅니다. 마찰로 버티는 것은 떨어지는 것으로 말합니다.',
] as const;
export const kgText = (f: Fmt, x: { kg: number; least: boolean }): string => (x.kg > 0 ? `${x.least ? '≥ ' : ''}${f.num(x.kg, x.kg < 1 ? 3 : 2)} kg` : '무게를 모름');
export const dirText = (v: V3, f: Fmt): string => wayText(v, (x, p) => f.num(x, p));
/** 하는 일의 글 */
export const workText = (r: PullRow, last: boolean): string => (r.kind === 'bolt' ? (r.maybe ? '볼트일 수 있는 것 풀기' : '볼트 풀기') : r.kind === 'lump' ? '서로 문 것들을 함께 들어내기' : last ? '고른 부품 빼기' : '들어내기');
export const boltText = (r: PullRow, f: Fmt): string => (r.item && !r.maybe && r.item.kind ? itemName(r.item, f) : '');
/** 공구의 줄들: 글의 토막마다 옮긴다 */
export function toolLines(r: PullRow, f: Fmt, mm: number, name: (seat: number) => string): string[][] {
  const t = r.tool;
  if (r.kind !== 'bolt') return [];
  if (!t) return [['공구: 볼트 머리를 읽지 못해 모름']];
  const k = talkOf(f, mm);
  const size = (i: number): string[] => { const { name: end, size: s } = r.ends[i]!; const d = t.ends[i]!; return [`${end}:`, ...(s === null ? [] : [`맞변 ${k.len(s)}`]), ...(d.unknown ? [UNKNOWN[d.unknown]] : [])]; };
  const way = wayOf(t.ends);
  if (way) return [[...size(way.end), TOOL[way.tool.tool], sayText(way.tool, k)], ...way.hold.map((q) => [...size(q.end), TOOL[q.tool.tool], '잡고 있음'])];
  if (t.can) return t.ends.flatMap((e, i) => (e.unknown ? [size(i)] : []));
  return t.ends.flatMap((e, i): string[][] => {
    const hits = [...new Set([...e.path.hits, ...e.tools.flatMap((s) => (s.ok ? [] : s.hits))])];
    const bad = !e.path.ok || (!e.unknown && !e.tools.some((s) => s.ok));
    return bad ? [[...size(i), '넣은 공구로는 안 됨', ...(hits.length ? ['— 막는 것:', [...new Set(hits.map(name))].join(', ')] : [])]] : [];
  });
}
