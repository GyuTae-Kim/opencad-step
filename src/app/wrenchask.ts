/**
 * 볼트를 조일 공구의 물음과 말(609차 — 순수, DOM 없음): 체결 부품 표(fasttable.ts)의 볼트와 보이던 부품들을 워커의 물음으로 옮기고, 공구의 처음 치수와 화면 · CSV · PDF가 함께 쓰는 말을 둔다. 셈은 wrench.ts
 */
import type { Viewer3d } from 'opencad-viewer3d';
import type { Annotation3d } from 'opencad-viewer3d/annotate';
import { flat } from './bom';
import type { Fmt } from './display';
import { meshById, type StepDoc } from './doc';
import type { FastTable } from './fastview';
import type { Joint as FastJoint } from './fasttable';
import { dot, type FitSeat, placing, type V3 } from './fits';
import { holeShape } from './holetable';
import { safeLocalStorage } from './theme';
import { type Dim, type DriverSize, type End, type EndSay, type InSize, type Joint, type JointSay, type OutSize, type Reach, type Room, type Say, sizeKey, type ToolKind, type Tools, type Trial, type TrySay, type WrenchAsk, type WrenchResult, type WrenchShape } from './wrench';

export interface WrenchRequest extends WrenchAsk {
  id: number;
  type: 'wrench';
  /** 있으면 이 공구들을 한 번에 대어 본다(613차) */
  trials?: readonly Trial[];
}
/** 길이를 바꿔 볼 볼트들의 앞뒤로 비어 있는 만큼(618차 — boltlenview.ts) */
export interface RoomRequest extends Pick<WrenchAsk, 'shapes' | 'seats' | 'mm'> {
  id: number;
  type: 'rooms';
  reaches: Reach[];
}
export type WrenchResponse = { id: number; type: 'rooms'; rooms: Room[] } | { id: number; type: 'wrench'; result: WrenchResult } | { id: number; type: 'tries'; says: TrySay[][] } | { id: number; type: 'progress'; done: number; total: number } | { id: number; type: 'error'; message: string };

const round = (v: number, by: number): number => Math.round(v / by) * by;
/**
 * 육각 렌치의 두 길이(mm): ISO 2936:2001의 표준형을 옮긴 두 표(fasten.it · amesweb.info)를 읽어 같은 것을 확인함. 표에 없는 맞변은 가까운 두 줄 사이를 잇는다
 */
export const KEYS: readonly (readonly [s: number, long: number, short: number])[] = [
  [1.5, 46.5, 15.5], [2, 52, 18], [2.5, 58.5, 20.5], [3, 66, 23], [4, 74, 29], [5, 85, 33], [6, 96, 38], [7, 102, 41], [8, 108, 44], [10, 122, 50], [12, 137, 57], [14, 154, 70], [17, 177, 80],
];
export function keySize(s: number): InSize {
  const i = Math.min(KEYS.length - 2, Math.max(0, KEYS.findIndex((k) => k[0] >= s - 0.01) - 1));
  const [a, b] = [KEYS[s > 17 ? KEYS.length - 2 : i]!, KEYS[(s > 17 ? KEYS.length - 2 : i) + 1]!];
  const at = (k: 1 | 2): number => round(Math.max(5, a[k] + ((b[k] - a[k]) * (s - a[0])) / (b[0] - a[0])), 0.5);
  return { long: at(1), short: at(2) };
}
/** 소켓과 스패너의 처음 치수(mm): 규격의 표를 읽지 못해 앱이 정한 값이다. 가진 공구를 재어 고친다 */
export const outSize = (s: number): OutSize => ({ wide: round(1.25 * s + 5, 0.5), long: s > 32 ? 60 : 38, deep: round(Math.max(12, s > 32 ? 35 : 22), 1), jaw: round(2.1 * s + 3, 0.5), thick: round(0.33 * s + 2, 0.5), arm: round(8 * s + 70, 5) });
/** 드라이버의 처음 치수(mm): 앱이 정한 값이다. 날대는 홈보다 조금 굵다 */
export const driverSize = (s: number): DriverSize => ({ blade: round(Math.max(3, 1.15 * s + 0.5), 0.5), reach: 100, grip: 32, hand: 105 });
export const startTools = (): Tools => ({ gap: 0.5, extend: 0, extendWide: 16, handle: 250, handleThick: 25, turn: { socket: 30, spanner: 30, key: 60 }, out: {}, in: {}, rec: {} });
/** 맞변들을 작은 것부터 */
export const sizesOf = (o: Record<string, unknown>): string[] => Object.keys(o).sort((a, b) => Number(a) - Number(b));
const KEY = 'opencad-step.wrench';
const FIRST = { out: outSize, in: keySize, rec: driverSize } as const;
/** 이 브라우저에 남긴 치수(610차). 없거나 깨진 것은 처음 값 */
export function keptTools(): Tools {
  const start = startTools();
  /** 처음 값의 꼴대로: 0보다 큰 수만 받는다(연장대는 0도) */
  const read = <T extends object>(from: T, had: unknown): T =>
    Object.fromEntries(Object.entries(from).map(([k, v]) => {
      const x = (had as Record<string, unknown> | null | undefined)?.[k];
      return [k, typeof x === 'number' && Number.isFinite(x) && (x > 0 || (k === 'extend' && x === 0)) ? x : v];
    })) as T;
  try {
    const x = JSON.parse(safeLocalStorage()?.getItem(KEY) ?? 'null') as Partial<Tools> | null;
    if (!x) return start;
    const { turn, out, in: keys, rec, ...rest } = start;
    const sizes = (side: keyof typeof FIRST): Record<string, never> => Object.fromEntries(Object.entries(x[side] ?? {}).flatMap(([s, v]) => (Number(s) > 0 ? [[s, read(FIRST[side](Number(s)), v)]] : []))) as Record<string, never>;
    return { ...read(rest, x), turn: read(turn, x.turn), out: { ...out, ...sizes('out') }, in: { ...keys, ...sizes('in') }, rec: { ...rec, ...sizes('rec') } };
  } catch {
    return start;
  }
}
/** 처음 값에서 고친 치수만 남긴다. null이면 비운다 */
export function keepTools(x: Tools | null): void {
  const had = keptTools();
  /** 이 표에 없는 맞변의 것은 그대로 두고, 처음 값으로 되돌린 것은 지운다 */
  const own = (side: keyof typeof FIRST): object => (x ? Object.fromEntries(Object.entries({ ...had[side], ...x[side] }).filter(([s, v]) => Object.entries(FIRST[side](Number(s))).some(([k, w]) => (v as unknown as Record<string, number>)[k] !== w))) : {});
  try {
    safeLocalStorage()?.setItem(KEY, JSON.stringify(x && { ...x, out: own('out'), in: own('in'), rec: own('rec') }));
  } catch {
    // 저장소가 막혔거나 가득 차도 지금 창에서는 그대로 쓴다
  }
}

/** 표의 바디들 뒤에 그때 보이던 나머지를 이은 형상과 자리. seen은 표를 찾을 때 보이던 그물 모두(면의 표가 없거나 닫히지 않은 것도 막는 것으로 본다) */
export function aroundAsk(d: StepDoc, t: Pick<FastTable, 'ids'>, seen: readonly string[]): { shapes: WrenchShape[]; seats: FitSeat[]; ids: string[] } {
  const known = new Set(t.ids);
  const ids = [...t.ids, ...seen.filter((id) => !known.has(id))];
  const meshes = new Map(d.scene.meshes.map((m) => [m.id, m]));
  const shapes: WrenchShape[] = [];
  const at = new Map<object, number>();
  const seats = ids.map((id): FitSeat => {
    const m = meshes.get(id)!;
    let shape = at.get(m.positions);
    if (shape === undefined) {
      const s = holeShape(m, d.faces, d.edges);
      shape = shapes.push(s ? { positions: s.positions, indices: s.indices, faces: { triStart: s.triStart, kinds: s.kinds, params: s.params, faceNames: s.faceNames, ...(s.like ? { like: s.like } : {}) } } : ({ positions: m.positions, indices: m.indices } as WrenchShape)) - 1;
      at.set(m.positions, shape);
    }
    return { shape, ...(m.matrix ? { matrix: [...m.matrix] } : {}), ...(m.origin ? { origin: m.origin } : {}) };
  });
  return { shapes, seats, ids };
}
/** to는 길이를 바꿔 볼 볼트(joints의 번호)와 그 길이(mm — 619차): 꺼낼 자리와 소켓에 드는 끝을 그 길이로 보고, 다른 볼트를 막는 것으로도 그 길이로 놓는다 */
export function wrenchAsk(d: StepDoc, t: Pick<FastTable, 'joints' | 'items' | 'ids'>, seen: readonly string[], mm: number, tools: Tools, to: ReadonlyMap<number, number> = new Map()): { ask: WrenchAsk; ids: string[] } {
  const { shapes, seats, ids } = aroundAsk(d, t, seen);
  const joints = t.joints.map((j, i) => jointOf(j, t, mm, to.get(i)));
  const made = new Map<string, number>();
  for (const [i, long] of to) {
    const { seat, found } = t.joints[i]!.bolt;
    const own = seats[seat]!;
    const key = `${own.shape}|${long}|${found!.hi}`;
    if (!made.has(key)) made.set(key, shapes.push(stretched(shapes[own.shape]!, own, found!, long / mm)) - 1);
    seats[seat] = { ...own, shape: made.get(key)! };
  }
  // 이 볼트들이 쓰는 크기만: 다른 파일에서 남긴 크기는 화면과 종이에 적지 않는다
  const full: Tools = { ...tools, out: {}, in: {}, rec: {} };
  for (const e of joints.flatMap((j) => j.ends)) {
    if (typeof e.drive === 'string') continue;
    const key = sizeKey(e.drive.s);
    if (e.drive.how === 'out') full.out[key] = tools.out[key] ?? outSize(e.drive.s);
    else if (e.drive.how === 'rec') full.rec[key] = tools.rec[key] ?? driverSize(e.drive.s);
    else full.in[key] = tools.in[key] ?? keySize(e.drive.s);
  }
  return { ask: { shapes, seats, mm, joints, tools: full }, ids };
}

/** 길이를 바꾼 볼트의 그물: 자루(접시머리면 머리 아래)의 꼭짓점을 축을 따라 늘리거나 줄인다. 굵기와 머리는 그대로다 */
function stretched(s: WrenchShape, seat: FitSeat, { o, a, hi, head, high, point: point0 = 0 }: NonNullable<FastJoint['bolt']['found']>, to: number): WrenchShape {
  const { point, way } = placing(seat);
  const cols = ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as V3[]).map(way);
  // 끝의 모따기는 통째로 옮기고, 그 앞은 고르게 늘린다
  const [from, tip, more] = [head === 'sunk' ? high : 0, hi - point0, to - hi];
  const P = Float32Array.from(s.positions);
  for (let i = 0; i < P.length; i += 3) {
    const p = point([P[i]!, P[i + 1]!, P[i + 2]!]);
    const z = p.reduce((n, v, c) => n + (v - o[c]!) * a[c]!, 0);
    const by = Math.min(1, Math.max(0, (z - from) / (tip - from))) * more;
    if (by) cols.forEach((c, n) => (P[i + n] = P[i + n]! + (by * dot(c, a)) / dot(c, c)));
  }
  return { ...s, positions: P };
}
/** 볼트 하나의 끝들: 머리와 가장 바깥 너트. 길이는 mm로. to는 바꿔 볼 길이 */
function jointOf(j: FastJoint, t: Pick<FastTable, 'items'>, mm: number, to?: number): Joint {
  const x = to === undefined ? j.bolt.found! : { ...j.bolt.found!, hi: to / mm };
  const by = (p: readonly number[], a: readonly number[], h: number): V3 => p.map((c, k) => (c + a[k]! * h) * mm) as V3;
  const back = (v: readonly number[]): V3 => v.map((c) => 0 - c) as V3;
  const ends: End[] = [];
  const L = x.hi * mm;
  const drive = (v: NonNullable<typeof x.drive>): End['drive'] => ({ how: v.how, s: v.s * mm, lo: v.lo * mm, hi: v.hi * mm });
  if (j.bolt.kind !== 'stud') {
    const r = (x.make === 'set' ? 0.4 * x.d : x.head === 'hex' ? x.wide / Math.sqrt(3) : x.wide / 2) * mm;
    const flush = x.make === 'set' || x.head === 'sunk';
    ends.push({ o: by(x.o, x.a, 0), u: back(x.a), drive: x.drive ? drive(x.drive) : 'plain', body: { r, lo: 0, hi: flush ? 0 : x.high * mm, back: L, stem: 0.4 * x.d * mm, sunk: x.make === 'set' ? L : flush ? x.high * mm : 0 }, tip: 0 });
  }
  const nuts = j.into.filter((q) => q.how === 'nut').map((q) => ({ pass: j.passes.find((p) => p.seat === q.seat)!, item: t.items.find((i) => i.seat === q.seat) }));
  /** 볼트의 축에서 이쪽 끝의 너트들 가운데 가장 바깥 것 */
  const nutEnd = (list: typeof nuts, w: 1 | -1): void => {
    const out = list.reduce<(typeof nuts)[number] | null>((m, q) => (!m || w * (q.pass.lo - m.pass.lo) > 0 ? q : m), null);
    if (!out) return;
    const u = w > 0 ? x.a : back(x.a);
    const n = out.item?.found;
    const face = w > 0 ? out.pass.lo : out.pass.hi;
    const tip = (w > 0 ? x.hi - out.pass.lo : out.pass.hi) * mm;
    const o = by(x.o, x.a, face);
    if (!n?.drive) {
      ends.push({ o, u, drive: 'named', body: { r: 0, lo: 0, hi: 0, back: 0 }, tip });
      return;
    }
    const high = n.hi * mm;
    const same = n.a.reduce((m, c, k) => m + c * u[k]!, 0) > 0;
    const q = { ...n.drive, s: n.drive.s * mm, lo: n.drive.lo * mm, hi: n.drive.hi * mm };
    ends.push({ o, u, drive: same ? q : { ...q, lo: high - q.hi, hi: high - q.lo }, body: { r: q.s / Math.sqrt(3), lo: 0, hi: high, back: Math.max(0, tip) }, tip });
  };
  if (j.bolt.kind === 'stud') {
    const mid = x.hi / 2;
    nutEnd(nuts.filter((q) => q.pass.lo + q.pass.hi > 2 * mid), 1);
    nutEnd(nuts.filter((q) => q.pass.lo + q.pass.hi <= 2 * mid), -1);
  } else nutEnd(nuts, 1);
  return { ends, own: [j.bolt.seat, ...nuts.map((q) => q.pass.seat), ...j.washers.flat()], held: [...j.parts, ...j.into.filter((q) => q.how === 'tap').map((q) => q.seat)] };
}

// ───────────────────────── 말 ─────────────────────────

export const TOOL: Record<ToolKind, string> = { socket: '소켓', spanner: '양구 스패너', keyShort: '육각 렌치(짧은 쪽을 끼움)', keyLong: '육각 렌치(긴 쪽을 끼움)', driver: '드라이버' };
export const DIM: Record<Dim, string> = { wide: '소켓 바깥지름', long: '소켓 길이', deep: '소켓 속 깊이', jaw: '스패너 입의 바깥 폭', thick: '스패너 두께', arm: '스패너 길이', short: '짧은 쪽', extend: '연장대 길이', handle: '라쳇 자루의 길이', blade: '날대 지름', reach: '날대 길이', grip: '손잡이 지름', hand: '손잡이 길이' };
export const STATE = { yes: '조일 수 있음', order: '먼저 조여야 함', before: '부품을 놓기 전에 조여야 함', no: '넣은 공구로는 안 됨', unknown: '모름' } as const;
export const UNKNOWN = { plain: '볼트 머리에 공구 홈을 그리지 않아 모름', named: '너트의 육각을 읽지 못해 모름' } as const;
/** 끝의 이름 */
const HEAD = '볼트 머리 쪽';
const endName = (j: Pick<FastJoint, 'bolt'>, i: number): string => (j.bolt.kind !== 'stud' && !i ? HEAD : j.bolt.kind === 'stud' && i ? '반대쪽 너트' : '너트 쪽');
type Talk = { len: (mm: number) => string; deg: (v: number) => string };
export const talkOf = (f: Fmt, mm: number): Talk => ({ len: (v) => f.len(v / mm), deg: (v) => f.deg(v) });
/** 도는 각(도). 된다고 하는 각이라 내림한다 */
export const swing = (s: Pick<Say, 'turn'>): number => Math.floor((s.turn * 1800) / Math.PI + 1e-6) / 10;
/** 공구 하나의 답 */
export function sayText(x: Say, k: Talk): string {
  if (x.ok) return x.turn >= 2 * Math.PI - 1e-9 ? '한 바퀴를 막힘 없이 돎' : `한 번에 ${k.deg(swing(x))}까지 돎`;
  const by = x.by === undefined || !Number.isFinite(x.by) ? null : k.len(x.by);
  switch (x.why) {
    case 'deep': return `볼트 끝이 길어 소켓 속에 들지 않음: ${by} 모자람`;
    case 'short': return x.tool === 'driver' ? `날대가 짧아 홈의 바닥에 닿지 않음: ${by} 모자람` : `끼우는 쪽이 짧아 자루가 볼트 머리에 닿음: ${by} 모자람`;
    case 'seat': return `끼운 자리가 막힘: ${by} 겹침`;
    case 'lift': return by === null ? '들어 올려 뺄 데가 막힘' : `들어 올려 뺄 데가 막힘: ${by} 모자람`;
    case 'path': return '끼울 수 있는 각에서 밖으로 나가는 곧은 길이 없음';
    case 'again': return `돌린 뒤 다시 끼울 수 없음: 한 번에 ${k.deg(swing(x))}까지`;
    default: return `한 번에 ${k.deg(swing(x))}까지만 돎`;
  }
}
/** 육각 렌치의 두 길이 */
export const KEY_DIM = { long: '긴 쪽', short: '짧은 쪽' } as const;
/** 하나만 바꾸면 되는 치수 */
export function fixText(x: Say, { dim, value }: Say['fix'][number], k: Talk): [string, string] {
  const key = x.tool === 'keyShort' || x.tool === 'keyLong';
  const name = key ? KEY_DIM[dim as keyof typeof KEY_DIM] : DIM[dim];
  const more = dim === 'extend' || dim === 'reach' || dim === 'deep' || (x.why === 'short' && dim === (x.tool === 'keyShort' ? 'short' : 'long'));
  return [name, `${k.len(value)} ${more ? '이상' : '이하'}이면 됨`];
}
const pathText = (p: EndSay['path'], nut: boolean): string => (p.why === 'lift' ? (nut ? '너트를 볼트 끝 위로 뺄 데가 막힘' : '볼트를 길이만큼 물릴 데가 막힘') : nut ? '너트가 밖에서 들어오는 곧은 길이 없음' : '볼트가 밖에서 들어오는 곧은 길이 없음');
/** 셈하지 않은 것: 화면과 PDF에 */
export const WRENCH_LIMITS = [
  '넣은 공구의 치수로, 부품이 놓인 자리에서 곧은 길만 봅니다. 손이 들어가는지와 힘이 모자라지 않은지는 보지 않습니다.',
  '막는 것으로 본 부품은 표를 찾을 때 보이던 것입니다. 숨긴 부품과 파일에 없는 것(배선 · 배관 · 작업대)은 모릅니다.',
] as const;

/** 조이는 법: 어느 끝을 무엇으로 돌리고 나머지를 무엇으로 잡는지. 도는 끝은 가장 크게 도는 것 */
export interface Way {
  end: number;
  tool: Say;
  hold: { end: number; tool: Say }[];
}
export function wayOf(ends: readonly EndSay[]): Way | null {
  let got: Way | null = null;
  ends.forEach((e, end) => {
    for (const tool of e.tools) {
      if (!tool.ok || (got && got.tool.turn >= tool.turn)) continue;
      const hold = ends.flatMap((q, k) => {
        const by = q.tools.find((x) => x.ok) ?? q.tools.find((x) => x.hold);
        return k === end || !by ? [] : [{ end: k, tool: by }];
      });
      if (hold.length === ends.length - 1) got = { end, tool, hold };
    }
  });
  return got;
}

// ───────────────────────── 줄 ─────────────────────────

/** 3D에 겹친 공구(doc.ts StepDoc.wrench) */
export interface WrenchMarks {
  readonly tagged: boolean;
  marks(v: Viewer3d): Annotation3d[];
}
export interface WrenchTable {
  result: WrenchResult;
  ask: WrenchAsk;
  /** 자리 → 그물 */
  ids: string[];
  rows: WrenchRow[];
  /** 한 번에 견준 공구들의 답(614차). 치수를 고치거나 다시 셈하면 없어진다 */
  tried?: Tried;
}
/** 「여러 공구를 한 번에 견주기」의 답: 공구들(wrenchkinds.ts)과, 볼트마다 끝마다 공구마다의 답 */
export interface Tried {
  kinds: readonly (Trial & { name: string; now?: true; own?: number })[];
  says: readonly (readonly TrySay[])[];
}
/** 견줄 때 셈한 법과, 읽은 치수의 근거: 화면과 PDF에 */
export const TRY_NOTES = {
  how: '넣은 치수, 직접 읽은 규격과 제품표의 치수, 남겨 둔 제 공구를 볼트마다 대어 봅니다. 모두 놓인 채로 보고, 여유 · 자루 · 연장대는 넣은 값입니다.',
  two: '번호 뒤의 ′는 너트 쪽(스터드는 반대쪽 너트)입니다. 한쪽을 돌리는 동안 다른 쪽도 잡을 수 있어야 합니다.',
  socket: '소켓의 바깥지름과 길이는 McMaster-Carr의 DIN 3124 제품표(2026-12-28에 읽음)에서 옮기고, 1/64″까지 반올림된 값이라 바깥지름에 0.2 mm를 더했습니다. 속 깊이는 표에 없어 넣은 값입니다.',
  spanner: '스패너의 길이와 가장 큰 두께는 2018년판 ISO 10102를 옮긴 표(amesweb.info, 2026-12-28에 읽음)의 것입니다. 입의 바깥 폭은 표에 없어 넣은 값이니 가진 것을 재어 넣으십시오.',
} as const;
/** 이 공구의 치수들: 넣은 치수에 갈래의 것을 덮은 것 */
export const triedSize = (tools: Pick<Tools, 'out' | 'in'>, k: Trial): OutSize & InSize => ({ ...(tools[k.tool === 'key' ? 'in' : 'out'][k.key]! as OutSize & InSize), ...k.dims });
/** 같은 부품을 같게 조이고 답도 같은 볼트들. 글은 한국어의 토막들(토막마다 옮긴다) */
export interface WrenchRow {
  joints: number[];
  say: JointSay;
  label: string;
  /** 볼트들의 번호: 부품표의 번호와, 그 부품이 여럿이면 몇째인지 */
  tags: string;
  ends: string[];
  tagOf(joint: number): string;
  lines(f: Fmt): string[][];
  under(s: Say, f: Fmt): string[][];
  first(joint: number): { end: number; say: Say } | null;
}
/** 부품의 이름표: 번호가 있으면 번호와 이름 */
export const partName = (t: Pick<FastTable, 'sideOf' | 'ids'>, ids: readonly string[], d: Pick<StepDoc, 'scene'>, seat: number): string => {
  const s = seat < t.ids.length ? t.sideOf(seat) : { no: null, name: meshById(d.scene, ids[seat]!)?.name ?? ids[seat]!, body: 0 };
  return `${s.no === null ? '' : `#${s.no} `}${flat(s.name.replace(/[\u2066-\u2069]/g, ''))}`.trim() || '—';
};
/** 볼트마다의 번호: 부품표의 번호(없으면 이름)에, 같은 것이 여럿이면 -1, -2 … 볼트마다의 표의 차례 */
export function boltTags(t: Pick<FastTable, 'joints' | 'bolts'>): string[] {
  const seen = t.bolts.flatMap((r) => r.list);
  const by = new Map<string, FastJoint[]>();
  const key = (j: FastJoint): string => (j.bolt.side.no === null ? flat(j.bolt.side.name.replace(/[\u2066-\u2069]/g, '')) || '—' : String(j.bolt.side.no));
  for (const j of seen) by.set(key(j), [...(by.get(key(j)) ?? []), j]);
  return t.joints.map((j) => {
    const l = by.get(key(j)) ?? [];
    return l.length > 1 ? `${key(j)}-${l.indexOf(j) + 1}` : key(j);
  });
}
export function wrenchRows(r: WrenchResult, ask: WrenchAsk, t: FastTable, ids: readonly string[], mm: number, d: Pick<StepDoc, 'scene'>): WrenchRow[] {
  const tags = boltTags(t);
  const part = (seat: number): string => partName(t, ids, d, seat);
  const names = (l: readonly number[]): string => [...new Set(l.map(part))].join(', ');
  const rowOf = new Map(t.bolts.flatMap((b, i) => b.list.map((j) => [j, i] as const)));
  /** 글로 같은 것끼리 모은 뒤, 수는 반올림한 글이 아니라 그 묶음의 첫 볼트와 바로 견준다(각 0.2°, 길이 0.15 mm) */
  const groups = new Map<string, { nums: number[]; joints: number[] }[]>();
  r.joints.forEach((x, i) => {
    const key = JSON.stringify([rowOf.get(t.joints[i]!), x.state, x.knot, x.later.map((k) => tags[k]), names(x.parts), x.ends.map((e) => [e.path.ok, e.path.why, e.unknown, e.tools.map((s) => [s.tool, s.ok, s.hold, s.why, names(s.hits), s.fix.map((q) => q.dim)])])]);
    const nums = [x.ends, x.then ?? []].flatMap((l) => l.flatMap((e) => e.tools.flatMap((s) => [(s.turn * 135) / Math.PI, s.by ?? 0, ...s.fix.map((q) => q.value)])));
    const list = groups.get(key) ?? groups.set(key, []).get(key)!;
    const had = list.find((g) => g.nums.length === nums.length && g.nums.every((v, k) => v === nums[k] || Math.abs(v - nums[k]!) <= 0.15));
    if (had) had.joints.push(i);
    else list.push({ nums, joints: [i] });
  });
  const rank = (j: number): number => rowOf.get(t.joints[j]!) ?? 0;
  return [...groups.values()].flatMap((l) => l.map((g) => g.joints)).sort((a, b) => rank(a[0]!) - rank(b[0]!) || a[0]! - b[0]!).map((joints): WrenchRow => {
    const one = joints[0]!;
    const say = r.joints[one]!;
    const j = t.joints[one]!;
    const ends = ask.joints[one]!.ends.map((_, i) => endName(j, i));
    const list = joints.map((i) => tags[i]!);
    return {
      joints, say, ends, tags: list.length > 4 ? `${list.slice(0, 3).join(', ')} …` : list.join(', '), label: `조일 공구 ${list[0]!}`,
      tagOf: (i) => tags[i]!,
      lines: (f) => stateLines(say, ends, talkOf(f, mm), (i) => tags[i]!, names),
      under: (s, f) => [...(s.hits.length ? [['막는 것:', names(s.hits)]] : []), ...s.fix.map((q) => fixText(s, q, talkOf(f, mm)))],
      first: (i) => firstOf(r.joints[i]!),
    };
  });
}
const KNOT = '서로 먼저 조여야 하는 볼트가 있어 넣은 공구로는 차례를 정하지 못함';
/** 답 한 줄: 무엇으로 조이는지, 아니면 왜 안 되는지 */
export function stateLines(x: JointSay, ends: readonly string[], k: Talk, tag: (joint: number) => string, names: (l: readonly number[]) => string): string[][] {
  const way = wayOf(seenEnds(x));
  const how = way ? [[`${ends[way.end]!}:`, TOOL[way.tool.tool], sayText(way.tool, k)], ...way.hold.map((q) => [`${ends[q.end]!}:`, TOOL[q.tool.tool], '잡고 있음'])] : [];
  // 막는 것을 비키지 않아도 공구의 치수 하나를 바꾸면 되는 것. 다른 끝은 잡을 수 있어야 한다
  const change = x.knot || x.state === 'yes' || x.state === 'unknown' || x.ends.some((e) => !e.path.ok) ? [] : x.ends.flatMap((e, i) => (x.ends.every((q, n) => n === i || q.tools.some((s) => s.hold)) ? e.tools.flatMap((s) => (s.fix.length ? [['막는 것이 있어도:', ...(ends.length > 1 ? [`${ends[i]!}:`] : []), ...(s.tool === 'keyShort' || s.tool === 'keyLong' ? [TOOL[s.tool]] : []), ...fixText(s, s.fix[s.fix.length - 1]!, k)]] : [])) : [])).slice(0, 1);
  const head: string[] = [x.knot ? KNOT : STATE[x.state]];
  const later = [...(x.later.length ? [['뒤에 끼울 볼트:', x.later.map(tag).join(', ')]] : []), ...(x.parts.length ? [['뒤에 놓을 부품:', names(x.parts)]] : [])];
  if (x.state === 'yes' || x.state === 'order' || x.state === 'before') return [head, ...later, ...how, ...change];
  if (x.knot) return [head, ...later];
  return [head, ...x.ends.flatMap((e, i) => [...(e.path.ok ? [] : [[`${ends[i]!}:`, pathText(e.path, ends[i] !== HEAD)]]), ...(e.unknown ? [[`${ends[i]!}:`, UNKNOWN[e.unknown]]] : []), ...(e.tools.length && !e.tools.some((s) => s.ok) ? [[`${ends[i]!}:`, e.tools.some((s) => s.hold) ? '잡을 수는 있지만 돌릴 수 없음' : '맞는 공구가 들어가지 않음']] : [])]), ...change];
}
/** 공구가 나빠진 까닭 한마디(620차): 모두 놓인 채로 막힌 첫 끝의 까닭과, 차례를 지키면 되는 것이면 그 차례 */
export function shortWhy(x: JointSay, j: Pick<FastJoint, 'bolt'>, k: Talk): string[] {
  const order = x.knot ? KNOT : x.state === 'order' || x.state === 'before' ? STATE[x.state] : '';
  const ends = x.ends.map((e, i): string[] => {
    const name = endName(j, i);
    const bad = e.tools.some((s) => s.ok) ? undefined : e.tools[0];
    return !e.path.ok ? [`${name}:`, pathText(e.path, name !== HEAD)] : bad ? [`${name}:`, TOOL[bad.tool], sayText(bad, k)] : [];
  });
  // 잡을 수는 있는 끝보다 아무것도 들지 않는 끝이 먼저다
  const none = x.ends.findIndex((e) => !e.path.ok || (e.tools.length > 0 && !e.tools.some((s) => s.ok || s.hold)));
  const why = (none >= 0 ? ends[none] : ends.find((l) => l.length)) ?? [];
  return [...why, ...(why.length && order ? ['·'] : []), ...(order || !why.length ? [order || STATE[x.state]] : [])];
}
/** 끝 하나에 대해 공구 말고 말할 것 */
export function endWords(w: Pick<WrenchTable, 'result' | 'ask'>, joint: number, end: number, name: string): string[] {
  const e = w.result.joints[joint]!.ends[end]!;
  return [...(e.path.ok ? [] : [pathText(e.path, name !== HEAD)]), ...(e.unknown ? [UNKNOWN[e.unknown]] : [])];
}
/** 줄을 누르면 먼저 보일 공구: 조이는 데 쓰는 것, 없으면 막힌 첫 공구 */
function firstOf(x: JointSay): { end: number; say: Say } | null {
  const way = wayOf(x.ends);
  if (way) return { end: way.end, say: way.tool };
  for (const bad of [true, false])
    for (const [end, e] of x.ends.entries()) {
      const say = e.tools.find((s) => !s.ok === bad && s.bar.long > 0);
      if (say) return { end, say };
    }
  return null;
}
/** 말할 끝들: 막는 것을 빼면 되는 볼트는 뺀 채로 본 것 */
export const seenEnds = (x: JointSay): EndSay[] => x.then ?? x.ends;
