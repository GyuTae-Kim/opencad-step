/** 가공 견적에 적는 용접의 줄(603차 — 견적 조각): 제품 탭의 용접 표(weldview.ts)에서 켠 이음의 수와 길이, 넣은 값이 있으면 금액. 표를 찾지 않았거나 켠 것이 없으면 null */
import type { Fmt } from './display';
import type { StepDoc } from './doc';
import { fmtCount } from './format';

export function weldLine(d: Pick<StepDoc, 'weld'>, f: Pick<Fmt, 'len' | 'num'>): string[] | null {
  const x = d.weld?.total();
  if (!x?.sums.places) return null;
  return [`용접 ${fmtCount(x.sums.places)}곳`, `용접 길이 ${f.len(x.sums.weld)}`, x.money === null ? '용접의 값은 용접 표에서 넣으십시오.' : `용접의 금액 ${f.num(x.money, 2)}(부품의 합에는 넣지 않음)`];
}
