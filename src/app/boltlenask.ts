/**
 * 볼트 종류 줄이기의 물음과 말(618차 — 순수, DOM 없음): 체결 부품 표의 볼트를 묶음과 답(boltlen.ts)으로 옮기고, 화면(boltlenview.ts) · CSV · 엑셀 · PDF(boltlenpaper.ts · fastpaper.ts)가 함께 쓰는 줄과 글을 짓는다.
 * 부품의 이름은 파일의 글이라 옮기지 않도록 말과 따로 둔다
 */
import { type Bolt, boltsOf, type Deeper, deeperOf, type Edge, type Group, groupsOf, type Limits, markOf, missing, type Plan, planAll, type Range, reachOf, type Say, type Skip, unsure } from './boltlen';
import { kindRows } from './bom';
import { type Fmt, fieldNum } from './display';
import type { StepDoc } from './doc';
import type { FastTable } from './fastview';
import { kindName } from './fastwords';
import { fmtCount } from './format';
import type { Room } from './wrench';
import { aroundAsk, boltTags, partName, type RoomRequest } from './wrenchask';

export type { Bolt, Group, Limits, Plan };
/** 살 수 있는 길이의 칸에 적은 글에서 읽은 것: 길이들(mm)과 읽지 못한 토막 */
export interface Lengths {
  list: number[];
  bad: string[];
}
/** 빈칸이나 쌍반점, 쉼표와 빈칸으로 나눈다. 「12,5」는 12.5인지 12와 5인지 모르므로 읽지 않는다. 「3/4」 · 「1-1/4」은 분수다 */
export function readLengths(text: string, by: number): Lengths {
  const out: Lengths = { list: [], bad: [] };
  for (const s of text.normalize('NFKC').split(/[;\s]/).map((v) => v.replace(/,$/, '')).filter(Boolean)) {
    const many = /^\d+(?:,\d+){2,}$/.test(s) ? s.split(',') : [s];
    for (const one of many) {
      const [, whole, a, b] = /^(?:(\d+)-)?(\d+)\/(\d+)$/.exec(one) ?? [];
      const v = b ? Number(whole ?? 0) + Number(a) / Number(b) : /^\d+(?:\.\d+)?$/.test(one) ? Number(one) : NaN;
      if (v > 0 && Number.isFinite(v)) out.list.push(v * by);
      else out.bad.push(one);
    }
  }
  out.list.sort((p, q) => p - q);
  return out;
}

/** 표에서 한 번 읽어 두는 것: 볼트 · 묶음 · 번호 */
export interface LenBase {
  bolts: Bolt[];
  groups: Group[];
  /** 머리가 없어(멈춤 나사 · 스터드) 보지 않는 것의 수 */
  headless: number;
  /** joints의 차례대로 */
  tags: string[];
  /** 자리 → 그물(표의 바디들 뒤에 그때 보이던 나머지) */
  ids: string[];
  mm: number;
}
/** 볼트들을 읽고 워커에 물을 것을 짓는다. 묶음은 답을 받은 뒤에(roomed) */
export function lenAsk(d: StepDoc, t: FastTable, seen: readonly string[], mm: number): { base: LenBase; ask: Omit<RoomRequest, 'id' | 'type'>; asked: Bolt[] } {
  const { shapes, seats, ids } = aroundAsk(d, t, seen);
  const { bolts, headless } = boltsOf(t.joints, mm);
  const asked = bolts.filter((b) => !b.skip);
  return { base: { bolts, groups: [], headless, tags: boltTags(t), ids, mm }, asked, ask: { shapes, seats, mm, reaches: asked.map((b) => reachOf(b, t.joints[b.joint]!, mm)) } };
}
export function roomed(d: StepDoc, t: FastTable, base: LenBase, asked: readonly Bolt[], rooms: readonly Room[]): void {
  asked.forEach((b, i) => {
    b.room = rooms[i]!;
    b.skip = unsure(b, t);
  });
  const rows = new Map(kindRows(d).map((r) => [r.no, r]));
  base.groups = groupsOf(base.bolts, t.joints, (seat) => {
    const { no, name } = t.sideOf(seat);
    const r = no === null ? undefined : rows.get(no);
    return markOf(`${r?.name ?? name} ${r?.id ?? ''}`, r?.material ?? '');
  });
}

/** 볼트의 한 줄: 같은 부품을 같게 조였고 답도 같은 것들 */
export interface LenRow {
  says: Say[];
  first: Say;
  tags: string;
}
export interface LenTable {
  base: LenBase;
  limits: Limits;
  buys: number[][];
  /** 비어서 셈하지 못한 것. 묶음마다 살 수 있는 길이가 비었으면 그 번호 */
  missing: (keyof Limits)[];
  empty: number[];
  plans: Plan[];
  deeper: Deeper[][];
  rows: LenRow[][];
  pairs: number;
}
const close = (a: number, b: number): boolean => a === b || Math.abs(a - b) < 5e-3;
const sameRange = (p: Range | null, q: Range | null): boolean => p === q || (!!p && !!q && close(p.lo, q.lo) && close(p.hi, q.hi) && p.low === q.low && p.high === q.high && close(p.short, q.short));
/** 넣은 값으로 셈한다. keep은 바꾸지 않을 볼트(joint의 번호) */
export function lenTable(t: FastTable, base: LenBase, limits: Limits, buys: number[][], keep: ReadonlySet<number>): LenTable {
  const { groups } = base;
  const need = missing(base.bolts, limits);
  const empty = groups.flatMap((g, i) => (!buys[i]!.length && g.bolts.some((b) => !b.skip) ? [i] : []));
  const out: LenTable = { base, limits, buys, missing: need, empty, plans: [], deeper: [], rows: [], pairs: 0 };
  if (need.length || empty.length) return out;
  const held = (b: Bolt): boolean => keep.has(b.joint);
  Object.assign(out, planAll(groups, t.joints, base.mm, limits, buys, held));
  const rowOf = new Map(t.bolts.flatMap((r, i) => r.list.map((j) => [t.joints.indexOf(j), i] as const)));
  const place = (b: Bolt): number => rowOf.get(b.joint)!;
  out.deeper = groups.map((g, i) => (out.plans[i]!.after.length > 1 ? deeperOf(g, out.plans[i]!, limits, buys[i]!, held, place) : []));
  out.rows = out.plans.map((p) => {
    const rows: LenRow[] = [];
    for (const s of p.says) {
      const had = rows.find(({ first: q }) => place(q.bolt) === place(s.bolt) && q.to === s.to && q.stuck === s.stuck && q.fixed === s.fixed && q.bolt.skip === s.bolt.skip && sameRange(q.range, s.range) && q.range?.high === s.range?.high && roomSeat(q) === roomSeat(s) && (s.range?.high !== 'tool' || (q.bolt.tool!.at === s.bolt.tool!.at && q.bolt.tool!.by === s.bolt.tool!.by)));
      if (had) had.says.push(s);
      else rows.push({ says: [s], first: s, tags: '' });
    }
    for (const r of rows) r.tags = r.says.map((s) => base.tags[s.bolt.joint]!).join(', ');
    return rows.sort((x, y) => x.first.bolt.now - y.first.bolt.now || x.first.to - y.first.to);
  });
  return out;
}
/** 위 끝을 정한 부품의 자리 */
const roomSeat = (s: Say): number | null => (s.range?.high === 'ahead' ? s.bolt.room!.ahead!.seat : s.range?.high === 'behind' ? s.bolt.room!.behind!.seat : null);

// ───────────────────────── 말 ─────────────────────────

export const LIMIT: Record<keyof Limits, string> = { held: '가장 적게 물릴 길이(지름의 배)', clear: '구멍 바닥과 다른 부품에서 띄울 거리', least: '너트 밖으로 나올 가장 짧은 길이', most: '너트 밖으로 나올 가장 긴 길이' };
export const SKIP: Record<Skip, string> = {
  shoulder: '어깨 볼트라 셈하지 않음', loose: '너트도 나사 구멍도 찾지 못해 셈하지 못함', clash: '이름의 규격이 잰 것과 달라 셈하지 않음', nut: '너트의 호칭이 달라 셈하지 않음', mixed: '너트와 나사 구멍에 함께 물려 셈하지 않음',
  hole: '나사 구멍의 끝을 읽지 못해 셈하지 못함', pierced: '물리기 전에 다른 부품을 뚫고 있어 셈하지 않음', away: '끝이 닿지 않은 너트가 앞에 있어 셈하지 않음',
};
const LOW: Record<'held' | 'least', string> = { held: '짧으면 물릴 길이가 모자람', least: '짧으면 너트 밖으로 덜 나옴' };
const HIGH: Record<Exclude<Edge, 'held' | 'least' | 'tool'>, string> = { most: '길면 너트 밖으로 너무 나옴', floor: '길면 구멍 바닥에 너무 가까움', ahead: '길면 다른 부품에 닿음:', behind: '길면 볼트 머리 쪽으로 곧게 빼지 못함:', shank: '길면 나사를 내지 않은 자루가 걸림', pair: '함께 늘리면 다른 볼트와 부딪힘' };
/** 화면과 종이에 함께 적는 것 */
export const LEN_NOTES = [
  '죄는 힘과 강도가 충분한지는 말하지 않습니다. 물릴 길이와 띄울 거리는 넣은 값을 그대로 씁니다.',
  '구멍 입구와 볼트 끝의 모따기는 물리는 길이에 넣지 않습니다. 나사산은 그린 구멍의 벽 끝까지 있다고 봅니다. 덜 나 있으면 띄울 거리를 그만큼 크게 넣으십시오.',
  '볼트 머리 쪽은 곧게 빼는 길만 봅니다. 숨긴 부품과 파일에 없는 것은 모릅니다. 너트를 소켓으로 죄면 나올 가장 긴 길이를 소켓의 속 깊이에 맞추십시오.',
  '호칭 · 피치 · 머리 · 강도 등급 · 재질이 같은 볼트끼리만 모읍니다. 이름에 적히지 않은 피치와 등급은 모릅니다.',
] as const;
export type Len = (mm: number) => string;
export const lenOf = (f: Pick<Fmt, 'len'>, mm: number): Len => (v) => f.len(v / mm);
/** 칸에 적는 수 */
export const fieldOf = (v: number, f: Pick<Fmt, 'factor' | 'places'>, mm: number): string => fieldNum((v / mm) * f.factor, Math.max(6, f.places));
/** 묶음의 이름: 종류 · 호칭 · 피치 · 등급 · 재질(뒤의 둘은 파일의 글) */
export function groupWords(g: Group, f: Pick<Fmt, 'len'>): { words: string; file: string[] } {
  const { bolt } = g.first;
  return { words: `${kindName(bolt)} ${bolt.size?.label ?? `Ø${f.len(bolt.d)}`}${g.mark.pitch ? ` × ${g.mark.pitch}` : ''}`, file: [g.mark.grade, g.mark.material].filter(Boolean) };
}
/** 길이마다 몇 개인지 */
export const tally = (says: readonly Say[], list: readonly number[], of: (s: Say) => number): { long: number; many: number }[] => list.map((long) => ({ long, many: says.filter((s) => Math.abs(of(s) - long) <= Math.max(0.02, 2e-4 * long)).length }));
/** 되는 범위 */
export function rangeText(r: Range, n: Len): string {
  if (r.short) return `구멍이 얕음: 물릴 길이가 ${n(r.short)} 모자람`;
  if (r.hi === Infinity) return `되는 길이 ${n(r.lo)} 이상`;
  return r.lo > r.hi + 1e-3 ? `되는 길이가 없음: ${n(r.lo)}부터인데 ${n(r.hi)}까지만 됨` : `되는 길이 ${n(r.lo)} ~ ${n(r.hi)}`;
}
/** 범위의 두 끝을 정한 까닭. 둘째는 부품의 이름(없으면 빈 글), 그 뒤는 이어지는 말 */
export function whyText(s: Say, part: (seat: number) => string, f: Fmt): string[][] {
  const { range: r } = s;
  if (!r) return [];
  const seat = roomSeat(s);
  return [...(r.short ? [] : [[LOW[r.low as keyof typeof LOW]]]), ...(r.high === 'tool' ? s.bolt.tool!.why(f).slice(0, 1).map((ko) => [ko, '', ...s.bolt.tool!.why(f).slice(1)]) : r.high ? [[HIGH[r.high as keyof typeof HIGH], ...(seat === null || seat < 0 ? [] : [part(seat)])]] : [])];
}
/** 그 줄의 답 */
export function answerText(s: Say, n: Len): string {
  if (s.bolt.skip) return SKIP[s.bolt.skip];
  if (s.stuck) return '살 수 있는 길이 가운데 맞는 것이 없음';
  if (s.to !== s.bolt.now) return `${n(s.bolt.now)} → ${n(s.to)}`;
  return s.fixed ? '바꾸지 않기로 함' : '그대로';
}
/** 지금 길이가 맞지 않는 것 */
export const wrongText = (s: Say): string | null => (s.fine === false ? '지금 길이는 되는 범위 밖임' : null);
/** 더 줄이지 못하는 까닭: 한 길이로 모을 수 없는 이웃한 두 볼트 */
export interface Block {
  a: Say;
  b: Say;
  text: string;
}
export function blocksOf(p: Plan, n: Len): Block[] {
  return p.apart.slice(1).map((i, k): Block => {
    const [a, b] = [p.says[p.apart[k]!]!, p.says[i]!];
    /** 그대로 두는 볼트는 지금 길이만 된다 */
    const [x, y] = [a.fixed || a.stuck, b.fixed || b.stuck];
    if (x && y) return { a, b, text: `둘 다 그대로 둠: ${n(a.to)}, ${n(b.to)}` };
    const [hi, lo] = [x ? a.to : a.range!.hi, y ? b.to : b.range!.lo];
    if (x) return { a, b, text: `하나는 ${n(hi)} 그대로인데 하나는 ${n(lo)}부터 됨` };
    if (y) return { a, b, text: `하나는 ${n(hi)}까지인데 하나는 ${n(lo)} 그대로임` };
    return { a, b, text: lo > hi + 1e-3 ? `하나는 ${n(hi)}까지, 하나는 ${n(lo)}부터라 ${n(lo - hi)} 모자람` : `둘 다 되는 ${n(lo)} ~ ${n(hi)}에 살 수 있는 길이가 없음` };
  });
}
export const deepText = (x: Deeper, n: Len): string => `구멍을 ${n(Math.ceil(x.by * 100 - 1e-6) / 100)} 깊게 하면 ${fmtCount(x.after)}종류로 줆(구멍 밑에 살이 남는지는 보지 않음)`;
export const sumText = (p: Plan, was: number): string => `${fmtCount(was)}종류 → ${fmtCount(p.after.length)}종류 · 바꿀 볼트 ${fmtCount(p.changed)}개`;
/** 길어지는데 나사를 어디까지 냈는지 그리지 않은 볼트의 수 */
export const unthreaded = (p: Plan): number => p.says.filter((s) => s.to > s.bolt.now && s.bolt.thread === null).length;
export const growText = (many: number): string => `길어지는 볼트 ${fmtCount(many)}개는 나사를 낸 길이가 그려져 있지 않아 모릅니다. 나사가 물리는 데까지 나 있는 것으로 사십시오.`;
export const partAt = (t: FastTable, b: LenBase, d: Pick<StepDoc, 'scene'>) => (seat: number): string => partName(t, b.ids, d, seat);
