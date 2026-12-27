/**
 * 용접 토치의 물음과 말(611차 — 순수, DOM 없음): 용접 표(weldtable.ts)의 켠 이음과 표를 찾을 때 보이던 부품들을 워커의 물음으로 옮기고, 토치의 처음 치수와 화면 · CSV · PDF가 함께 쓰는 말을 둔다. 셈은 torch.ts
 */
import type { Viewer3d } from 'opencad-viewer3d';
import type { Annotation3d } from 'opencad-viewer3d/annotate';
import { flat } from './bom';
import type { Fmt } from './display';
import { meshById, type StepDoc } from './doc';
import { fmtCount } from './format';
import type { FitSeat } from './fits';
import type { FitSide } from './fittable';
import { holeShape } from './holetable';
import { safeLocalStorage } from './theme';
import type { Torch, TorchAsk, TorchResult, TorchRun, TorchSide } from './torch';
import { placeNo, type WeldRow } from './weldtable';
import type { WrenchShape } from './wrench';

export interface TorchRequest extends TorchAsk {
  id: number;
  type: 'torch';
}
export type TorchResponse = { id: number; type: 'torch'; result: TorchResult } | { id: number; type: 'progress'; done: number; total: number } | { id: number; type: 'error'; message: string };

/**
 * 앱이 정한 처음 값(mm · 도). 노즐의 길이 57과 목의 각 50은 MB 25 토치의 검색 요지에서, 나머지는 스스로 정한 것이다. 나아가는 쪽 45°는 셋째 벽이 선 구석의 끝까지 가려면 눕혀야 해서 넓게 잡았다
 */
export const startTorch = (): Torch => ({ wide: 20, long: 57, reach: 15, bend: 50, neck: 20, neckLong: 100, grip: 40, gripLong: 150, side: 25, run: 45, gap: 1 });
const KEY = 'opencad-step.torch';
/** 각의 한도(도): 두 각 모두 눕혀서 벽에 닿기 전이고, 굽은 각은 되돌아오지 않는다 */
export const MOST: Partial<Record<keyof Torch, number>> = { side: 80, run: 80, bend: 120 };
export const torchOk = (k: keyof Torch, v: number): boolean => Number.isFinite(v) && (k === 'gap' || k === 'side' || k === 'run' || k === 'bend' ? v >= 0 : v > 0) && v <= (MOST[k] ?? Infinity);
/** 이 브라우저에 남긴 값. 없거나 깨진 것은 처음 값 */
export function keptTorch(): Torch {
  const t = startTorch();
  try {
    const x = JSON.parse(safeLocalStorage()?.getItem(KEY) ?? 'null') as Partial<Record<keyof Torch, unknown>> | null;
    for (const k of Object.keys(t) as (keyof Torch)[]) if (typeof x?.[k] === 'number' && torchOk(k, x[k] as number)) t[k] = x[k] as number;
  } catch {
    // 다른 판의 앱이 적었거나 깨진 값
  }
  return t;
}
/** 처음 값에서 고친 것만 남긴다. null이면 비운다 */
export function keepTorch(x: Torch | null): void {
  const first = startTorch();
  const own = x ? Object.fromEntries((Object.keys(first) as (keyof Torch)[]).filter((k) => x[k] !== first[k]).map((k) => [k, x[k]])) : {};
  try {
    safeLocalStorage()?.setItem(KEY, JSON.stringify(own));
  } catch {
    // 저장소가 막혔거나 가득 차도 지금 창에서는 그대로 쓴다
  }
}

/** 켠 이음들과, 막는 부품들의 자리. ids는 용접 표의 자리이고, seen은 표를 찾을 때 보이던 그물 모두(볼트와 닫히지 않은 바디도 막는 것으로 본다) */
export function torchAsk(d: Pick<StepDoc, 'scene' | 'faces' | 'edges'>, rows: readonly WeldRow[], ids: readonly string[], seen: readonly string[], mm: number, torch: Torch): { ask: TorchAsk; ids: string[]; seams: { row: WeldRow; place: number }[] } {
  const known = new Set(ids);
  const all = [...ids, ...seen.filter((id) => !known.has(id))];
  const meshes = new Map(d.scene.meshes.map((m) => [m.id, m]));
  const shapes: WrenchShape[] = [];
  const at = new Map<object, number>();
  const seats = all.map((id): FitSeat => {
    const m = meshes.get(id)!;
    let shape = at.get(m.positions);
    if (shape === undefined) {
      const s = holeShape(m, d.faces, d.edges);
      shape = shapes.push(s ? { positions: s.positions, indices: s.indices, faces: { triStart: s.triStart, kinds: s.kinds, params: s.params, faceNames: s.faceNames, ...(s.like ? { like: s.like } : {}) } } : ({ positions: m.positions, indices: m.indices } as WrenchShape)) - 1;
      at.set(m.positions, shape);
    }
    return { shape, ...(m.matrix ? { matrix: [...m.matrix] } : {}), ...(m.origin ? { origin: m.origin } : {}) };
  });
  const seams = rows.flatMap((row) => (row.pick.on ? row.places.map((_, place) => ({ row, place })) : []));
  return { ask: { shapes, seats, mm, torch: { ...torch }, seams: seams.map(({ row, place }) => { const j = row.places[place]!; return { a: j.a, b: j.b, at: j.at, sides: [...j.sides.map((s) => s.path ?? []), ...(j.endPath ? [j.endPath] : [])] }; }) }, ids: all, seams };
}

// ───────────────────────── 줄 ─────────────────────────

/** 3D에 겹친 토치(doc.ts StepDoc.torch) */
export interface TorchMarks {
  readonly tagged: boolean;
  marks(v: Viewer3d): Annotation3d[];
}
export interface TorchTable {
  result: TorchResult;
  ask: TorchAsk;
  /** 자리 → 그물 */
  ids: string[];
  /** 결과의 차례대로, 용접 표의 줄과 그 줄의 몇째 자리 */
  seams: { row: WeldRow; place: number }[];
}
/** yes 끝까지, ends 노즐의 반지름보다 짧은 끝만 빼고, before 부품을 놓기 전이면 끝까지, part 일부만, way 넣는 길을 모름, no 안 됨 */
export type TorchSay = 'yes' | 'ends' | 'before' | 'part' | 'way' | 'no';
export const TORCH_SAY: Record<TorchSay, string> = { yes: '끝까지 댈 수 있음', ends: '끝의 조금만 빼고 댈 수 있음', before: '부품을 놓기 전에 용접해야 함', part: '일부만 댈 수 있음', way: '밖에서 넣는 곧은 길을 찾지 못함', no: '댈 수 없음' };
export const RUN_SAY: Record<TorchRun['state'], string> = { ok: '댈 수 있음', way: '자리에는 들어가지만 밖에서 넣는 곧은 길을 찾지 못함', no: '댈 수 없음' };
/** 쪽의 이름: 용접 표의 쪽들 다음에 두 끝 */
export const sideName = (row: Pick<WeldRow, 'joint'>, i: number): string => (i < row.joint.sides.length ? `쪽 ${fmtCount(i + 1)}` : '두 끝');
/** 셈하지 않은 것: 화면과 PDF에 */
export const TORCH_LIMITS = [
  '자리마다 넣은 폭 안에서 토치를 댈 수 있는 각이 있는지 봅니다. 손과 눈이 들어가는지, 용접 자세가 맞는지, 케이블은 보지 않습니다.',
  '막는 것으로 본 부품은 용접 표를 찾을 때 보이던 것입니다. 숨긴 부품과 파일에 없는 것(지그 · 작업대 · 가용접한 받침)은 모릅니다.',
  '밖에서 넣는 길은 곧은 것만 찾습니다. 곡면은 삼각형으로 나눈 만큼 조금 부풀려 봅니다.',
] as const;

/** 줄마다 이은 길이: 그 줄의 처음이 쪽을 따라 몇 mm인지 */
export function startsOf(ask: TorchAsk, seam: number, side: number): number[] {
  let at = 0;
  return ask.seams[seam]!.sides[side]!.map((p) => {
    const was = at;
    for (let i = 6; i < p.length; i += 6) at += Math.hypot(p[i]! - p[i - 6]!, p[i + 1]! - p[i - 5]!, p[i + 2]! - p[i - 4]!) * ask.mm;
    return was;
  });
}
const okOf = (s: TorchSide): number => s.runs.reduce((n, r) => n + (r.state === 'ok' ? r.to - r.from : 0), 0);
/** 정한 쪽들: 한쪽이면 가장 많이 댈 수 있는 쪽(같으면 앞의 것), 양쪽이면 두 끝을 뺀 모두 */
export function chosen({ joint, pick }: Pick<WeldRow, 'joint' | 'pick'>, sides: readonly TorchSide[]): number[] {
  const n = Math.min(sides.length, joint.sides.length);
  if (pick.where !== 'one') return sides.flatMap((s, i) => (s.long > 0 && (i < n || pick.where === 'round') ? [i] : []));
  let best = 0;
  // 쪽의 짧고 긴 것이 아니라 못 대는 길이로: 0.1 mm의 차이는 같은 것이다
  for (let i = 1; i < n; i++) if (sides[i]!.long - okOf(sides[i]!) < sides[best]!.long - okOf(sides[best]!) - 0.1) best = i;
  return [best];
}
export interface TorchRow {
  row: WeldRow;
  /** 결과의 번호들과, 그 자리의 번호(3-2) */
  seams: number[];
  tags: string[];
  say: TorchSay;
  /** 본 쪽들과, 댈 수 있는 길이 · 온 길이(mm) */
  sides: number[];
  ok: number;
  long: number;
  /** 가장 많이 비킨 각(라디안)과 고쳐 잡는 데 */
  lean: number;
  turns: number;
  /** 뒤에 놓을 부품들과, 그래도 막는 것들(자리) */
  later: number[];
  hits: number[];
  /** 두 부품의 모양이 막는 것 */
  own: boolean;
}
/** 이음 하나의 답 */
function read(t: TorchTable, i: number): Omit<TorchRow, 'seams' | 'tags' | 'row'> {
  const { row } = t.seams[i]!;
  const { a, b } = t.ask.seams[i]!;
  const all = t.result.seams[i]!.sides;
  const sides = chosen(row, all);
  const runs = sides.flatMap((k) => all[k]!.runs);
  const lost = runs.filter((r) => r.state !== 'ok');
  // 셋째 벽이 선 구석의 끝: 노즐의 반지름보다 짧은 것은 따로 말한다
  const big = lost.filter((r) => r.to - r.from > t.ask.torch.wide / 2);
  const [ok, long] = [sides.reduce((n, k) => n + okOf(all[k]!), 0), sides.reduce((n, k) => n + all[k]!.long, 0)];
  const uniq = (l: readonly TorchRun[]): number[] => [...new Set(l.flatMap((r) => r.hits))].sort((p, q) => p - q);
  const say: TorchSay = !lost.length ? 'yes' : !big.length && ok > 0 ? 'ends' : big.length && big.every((r) => r.before) ? 'before' : ok > 0 ? 'part' : lost.every((r) => r.state === 'way') ? 'way' : 'no';
  const rest = lost.filter((r) => !r.before);
  return {
    say, sides, ok, long, lean: runs.reduce((m, r) => Math.max(m, r.lean), 0), turns: runs.reduce((n, r) => n + r.turns, 0),
    later: uniq((big.length ? big : lost).filter((r) => r.before)), hits: uniq(rest), own: rest.length > 0 && rest.every((r) => r.hits.length > 0 && r.hits.every((x) => x === a || x === b)),
  };
}
/** 용접 표의 줄마다: 답이 같은 자리끼리(길이 0.3 mm, 각 1° 안) 한 줄. 끈 이음은 뺀다 */
export function torchRows(t: TorchTable): TorchRow[] {
  const out: TorchRow[] = [];
  t.seams.forEach(({ row, place }, i) => {
    if (!row.pick.on) return;
    const x = read(t, i);
    const same = (p: TorchRow): boolean =>
      p.row === row && p.say === x.say && p.sides.join() === x.sides.join() && p.turns === x.turns && p.own === x.own && Math.abs(p.ok - x.ok) <= 0.3 && Math.abs(p.lean - x.lean) <= Math.PI / 180 && p.later.join() === x.later.join() && (x.own || p.hits.join() === x.hits.join());
    const had = out.find(same);
    if (had) {
      had.seams.push(i);
      had.tags.push(placeNo(row, place));
    } else out.push({ row, seams: [i], tags: [placeNo(row, place)], ...x });
  });
  return out;
}
/**
 * 부품을 놓기 전에 용접할 이음의 차례: 뒤에 놓을 부품이 든 이음보다 먼저다. 노즐의 반지름보다 짧은 끝은 차례를 매지 않는다. knots는 서로 먼저여야 하는 이음들
 */
export function torchOrder(t: TorchTable, rows: readonly TorchRow[]): { order: number[]; knots: number[] } {
  const need = new Map(rows.filter((x) => x.say === 'before' || (x.say === 'part' && x.later.length)).flatMap((x) => x.seams.map((i) => [i, new Set(x.later)] as const)));
  const on = rows.flatMap((x) => x.seams).sort((p, q) => p - q);
  const after = new Map(on.map((i) => [i, need.has(i) ? on.filter((k) => k !== i && [t.ask.seams[k]!.a, t.ask.seams[k]!.b].some((s) => need.get(i)!.has(s))) : []]));
  const order: number[] = [];
  const state = new Map<number, 1 | 2>();
  const stack: number[] = [];
  const knots = new Set<number>();
  const visit = (i: number): void => {
    state.set(i, 1);
    stack.push(i);
    for (const k of after.get(i)!) {
      if (state.get(k) === 1)
        for (let q = stack.length - 1; q >= 0; q--) {
          knots.add(stack[q]!);
          if (stack[q] === k) break;
        }
      else if (!state.has(k)) visit(k);
    }
    stack.pop();
    state.set(i, 2);
    order.unshift(i);
  };
  const tied = new Set([...after].flatMap(([i, l]) => (l.length ? [i, ...l] : [])));
  for (const i of [...on].reverse()) if (tied.has(i) && !state.has(i)) visit(i);
  // 물린 것하고만 매인 이음은 저희끼리의 차례가 없다
  const linked = new Set([...after].flatMap(([i, l]) => (knots.has(i) ? [] : l.flatMap((k) => (knots.has(k) ? [] : [i, k])))));
  return { order: order.filter((i) => linked.has(i)), knots: [...knots].sort((p, q) => p - q) };
}

// ───────────────────────── 말 ─────────────────────────

export type TorchTalk = { len: (mm: number) => string; num: (mm: number) => string; deg: (rad: number) => string };
export const talkOf = (f: Fmt, mm: number): TorchTalk => ({ len: (v) => f.len(v / mm), num: (v) => f.lenNum(v / mm), deg: (v) => `${f.num(Math.ceil((v * 180) / Math.PI - 1e-6), 0)}°` });
/** 부품의 이름표: 번호가 있으면 번호와 이름 */
export const seatName = (t: Pick<TorchTable, 'ids'>, who: ReadonlyMap<string, FitSide>, d: Pick<StepDoc, 'scene'>, seat: number): string => {
  const id = t.ids[seat]!;
  const s = who.get(id);
  const name = flat((s?.name ?? meshById(d.scene, id)?.name ?? id).replace(/[\u2066-\u2069]/g, ''));
  // 같은 부품이 여럿이면 몇째인지: 용접할 부품과 막는 부품의 번호가 같을 수 있다
  const all = s?.no == null ? [] : t.ids.filter((q) => who.get(q)?.no === s.no && who.get(q)?.body === s.body);
  return `${s?.no == null ? '' : `#${s.no} `}${name}${all.length > 1 ? ` (${fmtCount(all.indexOf(id) + 1)}/${fmtCount(all.length)})` : ''}`.trim() || '—';
};
const tenth = (v: number): number => Math.round(v * 10) / 10;
/** 구간의 두 끝(쪽을 따라 잰 mm). 0.1 mm까지 적는다: 셈의 끝자리가 0.02 mm다 */
export function spanOf(r: TorchRun, start: number, long: number): [number, number] {
  const [a, b] = [start + r.from, start + r.to];
  return [r.from ? tenth(a) : a, Math.abs(b - long) < 0.05 ? long : tenth(b)];
}
/** 댈 수 있는 길이의 합은 0.1 mm로 내린다: 된다고 넉넉히 말하지 않는다 */
export const reachOf = (x: Pick<TorchRow, 'ok' | 'long' | 'say'>): number => (x.say === 'yes' ? x.long : Math.floor(x.ok * 10 + 1e-3) / 10);
/** 줄 하나의 말: 토막마다 옮긴다 */
export function rowLines(x: TorchRow, k: TorchTalk, name: (seat: number) => string): string[][] {
  const names = (l: readonly number[]): string => [...new Set(l.map(name))].join(', ');
  return [
    [TORCH_SAY[x.say]],
    ...(x.say === 'yes' ? [] : [[`댈 수 있는 길이 ${k.num(reachOf(x))} / ${k.len(x.long)}`]]),
    ...(x.sides.length === 1 && x.row.joint.sides.length > 1 ? [[sideName(x.row, x.sides[0]!)]] : []),
    ...(x.ok > 0 && x.lean > Math.PI / 360 ? [[`많아야 ${k.deg(x.lean)} 비킴`]] : []),
    ...(x.turns ? [[`토치를 고쳐 잡는 데 ${fmtCount(x.turns)}곳`]] : []),
    // 끝의 조금은 이웃한 부품이 만난 구석이다: 놓는 차례로 풀 것이 아니라 구간에만 적는다
    ...(x.later.length && x.say !== 'ends' ? [['뒤에 놓을 부품:', names(x.later)]] : []),
    ...(x.hits.length && x.say !== 'ends' ? [[x.own ? '용접할 두 부품에 막힘:' : '막는 것:', names(x.hits)]] : []),
  ];
}
/** 구간 하나의 말 */
export function runLines(r: TorchRun, own: readonly [number, number], k: TorchTalk, name: (seat: number) => string): string[][] {
  const names = [...new Set(r.hits.map(name))].join(', ');
  return [
    [RUN_SAY[r.state]],
    ...(r.state === 'ok' && r.lean > Math.PI / 360 ? [[`많아야 ${k.deg(r.lean)} 비킴`]] : []),
    ...(r.turns ? [[`토치를 고쳐 잡는 데 ${fmtCount(r.turns)}곳`]] : []),
    ...(!names ? [] : r.before ? [['이 부품을 놓기 전이면 됨:', names]] : [[r.hits.every((x) => own.includes(x)) ? '용접할 두 부품에 막힘:' : '막는 것:', names]]),
  ];
}
/** 수마다 몇 곳인지 */
const TALLY: Record<TorchSay, (n: number) => string> = {
  yes: (n) => `끝까지 댈 수 있는 이음 ${fmtCount(n)}곳`,
  ends: (n) => `끝의 조금만 못 대는 이음 ${fmtCount(n)}곳`,
  before: (n) => `부품을 놓기 전에 용접할 이음 ${fmtCount(n)}곳`,
  part: (n) => `일부만 댈 수 있는 이음 ${fmtCount(n)}곳`,
  way: (n) => `넣는 길을 찾지 못한 이음 ${fmtCount(n)}곳`,
  no: (n) => `댈 수 없는 이음 ${fmtCount(n)}곳`,
};
export const tallyOf = (rows: readonly TorchRow[]): string[] =>
  (Object.keys(TALLY) as TorchSay[]).flatMap((s) => {
    const n = rows.reduce((m, x) => m + (x.say === s ? x.seams.length : 0), 0);
    return n ? [TALLY[s](n)] : [];
  });
/** 넣은 값들의 이름과 갈래 */
export const TORCH_NAME: Record<keyof Torch, string> = {
  wide: '노즐 바깥지름', long: '노즐 길이', reach: '노즐 끝에서 이음까지', bend: '목이 굽은 각', neck: '목의 굵기', neckLong: '목의 길이', grip: '손잡이의 굵기', gripLong: '손잡이의 길이', side: '두 면 사이에서 옆으로', run: '나아가는 쪽에서 앞뒤로', gap: '부품과의 여유',
};
export const isAngle = (k: keyof Torch): boolean => k === 'bend' || k === 'side' || k === 'run';
