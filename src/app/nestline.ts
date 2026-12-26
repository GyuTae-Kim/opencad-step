/** 가공 견적에 적는 원판의 줄(606차 — 견적 조각): 「원판에 앉히기」에서 앉힌 장수와 쓴 몫, 넣은 값이 있으면 금액. 앉힌 것이 없으면 null */
import type { Fmt } from './display';
import type { StepDoc } from './doc';
import { fmtCount } from './format';
import { nested } from './nestask';

export function nestLine(d: StepDoc, f: Pick<Fmt, 'num'>): string[] | null {
  const tabs = (nested.get(d) ?? []).filter((t) => t.sheets.length);
  if (!tabs.length) return null;
  const sum = (of: (t: (typeof tabs)[number]) => number): number => tabs.reduce((n, t) => n + of(t), 0);
  const room = sum((t) => t.sum.sheets * t.use.sheet[0] * t.use.sheet[1]);
  const money = tabs.every((t) => t.sum.money === null) ? null : sum((t) => t.sum.money ?? 0);
  return [
    `원판 ${fmtCount(sum((t) => t.sum.sheets))}장`,
    `쓴 몫 ${f.num((sum((t) => t.sum.used * t.sum.sheets * t.use.sheet[0] * t.use.sheet[1]) / room) * 100, 1)}%`,
    money === null ? '원판의 값은 「원판에 앉히기」에서 넣으십시오.' : `원판의 금액 ${f.num(money, 2)}(부품의 합에는 넣지 않음)`,
  ];
}
