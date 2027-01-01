/**
 * 줄인 볼트를 다른 표에 싣기(619차 — 순수, DOM 없음): 볼트 종류 줄이기(boltlenask.ts)에서 고른 길이를 살 목록의 줄과 부품표의 칸으로 옮기고, 그 길이로 조일 공구를 다시 본 답(wrench.ts)을 지금 것과 견준다.
 * 파일의 길이는 늘 그대로 남기고, 바꿀 길이를 곁에 적는다
 */
import { alike, type Bolt, distinct } from './boltlen';
import type { LenBase, LenTable } from './boltlenask';
import type { Fmt } from './display';
import type { BuyRow } from './fasttable';
import type { FastTable } from './fastview';
import { fmtCount } from './format';
import type { State, WrenchAsk, WrenchResult } from './wrench';
import { shortWhy, STATE, talkOf, type WrenchRow } from './wrenchask';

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

/**
 * 길이를 늘려 공구가 나빠진 볼트(change < 0)가 있으면, 덜 늘릴 볼트의 위 끝을 살 수 있는 바로 아래 길이까지 낮춘다(620차). 낮춘 볼트의 수를 돌려준다 — 0이면 더 볼 것이 없다.
 * 줄이는 것은 어느 공구도 더 막지 않고 늘릴수록 더 막기만 하므로, 나빠진 길이보다 긴 것은 볼 까닭이 없다.
 * 잡을 것이 없게 된 끝에서 볼트가 소켓 속보다 긴 것은 그 볼트를, 아니면 늘어난 끝으로 막은 볼트를 낮춘다. 막은 것이 늘린 볼트가 아니면 늘린 제 탓이고, 누구 때문인지 모르면 늘린 볼트 모두다
 */
function capTools(a: Pick<Again, 'now' | 'then' | 'ask'>, x: LenTable, t: Pick<FastTable, 'joints'>, swaps: ReadonlyMap<number, number>): number {
  const { mm } = x.base;
  const bolts = new Map(x.base.bolts.map((b) => [b.joint, b]));
  const longer = [...swaps].flatMap(([i, to]) => (to > bolts.get(i)!.now ? [i] : []));
  const caps = new Map<Bolt, { worse: number; at: number }>();
  a.then.joints.forEach((say, i) => {
    if (fit(a.then, i) >= fit(a.now, i)) return;
    const own = longer.includes(i) && say.ends.some((e, k) => !e.tools.some((s) => s.ok || s.hold) && e.tools.some((s, n) => s.why === 'deep' && a.now.joints[i]!.ends[k]!.tools[n]?.why !== 'deep'));
    const hits = new Set([...say.ends.flatMap((e) => [...e.tools.flatMap((s) => s.hits), ...(e.path.hits ?? [])]), ...say.later.flatMap((j) => a.ask.joints[j]!.own)]);
    const others = longer.filter((j) => j !== i && a.ask.joints[j]!.own.some((seat) => hits.has(seat)));
    for (const j of own ? [i] : others.length ? others : longer.includes(i) ? [i] : longer) {
      const b = bolts.get(j)!;
      if (!caps.has(b)) caps.set(b, { worse: i, at: swaps.get(j)! });
    }
  });
  const buys = new Map(x.base.groups.flatMap((g, i) => g.bolts.map((b) => [b, x.buys[i]!] as const)));
  for (const [b, { worse, at }] of caps) {
    const hi = Math.max(b.now, ...distinct(buys.get(b)!).filter((v) => v < at && !alike(v, at)));
    const say = a.then.joints[worse]!;
    const by = worse === b.joint ? null : worse;
    b.tool = { hi, at, by, why: (f) => [`길이 ${f.len(at / mm)}에서 공구가 나빠짐:`, ...(by === null ? [] : [`볼트 ${x.base.tags[by]!}의 공구를 막음:`]), ...shortWhy(say, t.joints[worse]!, talkOf(f, mm))] };
  }
  return caps.size;
}

/**
 * 공구가 나빠지지 않는 길이 가운데 가장 적은 종류(620차): 고른 길이로 공구를 대어 보고, 나빠진 것이 있으면 덜 늘려 다시 고르기를 나빠진 것이 없을 때까지 한다.
 * 그 뒤 덜 늘린 볼트마다 마지막 답에서 그 볼트만 그 길이로 바꿔 본다: 함께 늘린 다른 볼트 때문이었고 이제는 괜찮으면 한 번 풀어 다시 고른다.
 * run은 joints의 번호 → 길이(mm)로 공구를 대어 본다. 대는 횟수는 나빠진 볼트 × 살 수 있는 길이의 수를 넘지 않는다
 */
export async function pickTools(x0: LenTable, t: Pick<FastTable, 'joints'>, plan: () => LenTable, run: (to: ReadonlyMap<number, number>) => Promise<Pick<Again, 'then' | 'ask'>>): Promise<{ x: LenTable; a: Pick<Again, 'now' | 'then' | 'ask'> | null }> {
  const now = (await run(new Map())).then;
  const freed = new Set<Bolt>();
  for (let x = x0; ; x = plan()) {
    const swaps = swapsOf(x);
    const got = swaps.size ? { now, ...(await run(swaps)) } : null;
    if (got && capTools(got, x, t, swaps)) continue;
    let again = false;
    for (const b of x.base.bolts) {
      if (again || !b.tool || freed.has(b)) continue;
      freed.add(b);
      const { then } = await run(new Map(swaps).set(b.joint, b.tool.at));
      if (then.joints.some((_, i) => fit(then, i) < fit(now, i))) continue;
      delete b.tool;
      again = true;
    }
    if (!again) return { x, a: got };
  }
}
