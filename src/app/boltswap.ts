/**
 * 줄인 볼트를 다른 표에 싣기(619차 — 순수, DOM 없음): 볼트 종류 줄이기(boltlenask.ts)에서 고른 길이를 살 목록의 줄과 부품표의 칸으로 옮기고, 그 길이로 조일 공구를 다시 본 답(wrench.ts)을 지금 것과 견준다.
 * 파일의 길이는 늘 그대로 남기고, 바꿀 길이를 곁에 적는다
 */
import { alike, distinct } from './boltlen';
import type { LenBase, LenTable } from './boltlenask';
import type { Fmt } from './display';
import type { BuyRow } from './fasttable';
import type { FastTable } from './fastview';
import { fmtCount } from './format';
import type { State, WrenchAsk, WrenchResult } from './wrench';
import { STATE, type WrenchRow } from './wrenchask';

/** 바꿀 볼트들: joints의 번호 → 바꿀 길이(mm) */
export const swapsOf = (x: LenTable | null | undefined): Map<number, number> => new Map((x?.plans ?? []).flatMap((p) => p.says.flatMap((s) => (alike(s.to, s.bolt.now) ? [] : [[s.bolt.joint, s.to] as const]))));
/** 살 목록의 줄을 살 길이마다 나눈 것. to는 mm이고, 바꾸지 않으면 null */
export function splitBuy(t: Pick<FastTable, 'joints' | 'buy'>, x: LenTable): { row: BuyRow; to: number | null }[] {
  const long = new Map([...swapsOf(x)].map(([i, to]) => [t.joints[i]!.bolt.seat, to]));
  return t.buy.flatMap((row): { row: BuyRow; to: number | null }[] => {
    const at = row.items.map((q) => long.get(q.seat) ?? 0);
    const lengths = distinct(at);
    return lengths.map((to) => {
      const items = row.items.filter((_, i) => alike(at[i]!, to));
      const nos = [...new Set(items.flatMap((q) => (q.side.no === null ? [] : [q.side.no])))].sort((a, b) => a - b);
      return { row: lengths.length > 1 ? { first: items[0]!, items, nos, names: [...new Set(items.map((q) => q.side.name))] } : row, to: to || null };
    });
  });
}
/** 부품표의 칸: 이 그물들의 볼트를 몇 개씩 어느 길이로. 바꿀 것이 없으면 빈 글 */
export function boughtText(t: Pick<FastTable, 'joints'>, x: LenTable, ids: readonly string[], f: Pick<Fmt, 'len'>, tr: (ko: string) => string): string {
  const own = new Set(ids);
  const says = x.plans.flatMap((p) => p.says.filter((s) => own.has(x.base.ids[t.joints[s.bolt.joint]!.bolt.seat]!)));
  if (says.every((s) => alike(s.to, s.bolt.now))) return '';
  const n = (mm: number): string => f.len(mm / x.base.mm);
  const out = new Map<string, number>();
  for (const s of says) {
    const key = alike(s.to, s.bolt.now) ? `${n(s.bolt.now)} ${tr('그대로')}` : `${n(s.bolt.now)} → ${n(s.to)}`;
    out.set(key, (out.get(key) ?? 0) + 1);
  }
  return [...out].map(([k, many]) => `${k} ×${fmtCount(many)}`).join('; ');
}

/** 바꾼 길이로 다시 본 공구: 지금의 답과 바꾼 뒤의 답 */
export interface Again {
  now: WrenchResult;
  then: WrenchResult;
  ask: WrenchAsk;
  rows: WrenchRow[];
}
const GOOD: Record<State, number> = { yes: 3, order: 2, before: 1, no: 0, unknown: 0 };
const fit = (r: WrenchResult, i: number): number => (r.joints[i]!.knot ? 0 : GOOD[r.joints[i]!.state]);
/** 볼트 하나가 나빠졌는지(-1) · 나아졌는지(1) · 그대로인지(0) */
export const change = (a: Again, joint: number): -1 | 0 | 1 => Math.sign(fit(a.then, joint) - fit(a.now, joint)) as -1 | 0 | 1;
export const stateText = (r: WrenchResult, joint: number): string => STATE[r.joints[joint]!.state];
/** 요약: 바꿀 볼트 가운데 조일 수 있는 것, 바꾸면 나빠지는 것, 나아지는 것 */
export function againSum(a: Again, x: { base: Pick<LenBase, 'bolts'> }, swaps: ReadonlyMap<number, number>): { moved: number; ok: number; worse: number[]; better: number[] } {
  const all = x.base.bolts.map((b) => b.joint);
  return { moved: swaps.size, ok: [...swaps.keys()].filter((i) => fit(a.then, i) > 0).length, worse: a.then.joints.flatMap((_, i) => (change(a, i) < 0 ? [i] : [])), better: all.filter((i) => change(a, i) > 0) };
}
