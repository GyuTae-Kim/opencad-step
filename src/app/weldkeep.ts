/**
 * 용접 표에서 정한 것을 이 브라우저에 남기는 자리(603차 — 뷰어 조각). 파일마다 하나이고, 고친 파일을 열면 부품의 이름이 가장 많이 겹치는 것을 찾아 잇는다(weldtable.ts carryWelds).
 * 저장소가 막혔거나 가득 차도 화면의 표는 그대로다
 */
import { safeLocalStorage } from './theme';
import type { KeptWeld, WeldRates } from './weldtable';

export interface KeptWelds {
  v: 1;
  file: string;
  at: number;
  rows: KeptWeld[];
  rates: WeldRates;
}
const HEAD = 'opencad-step.weld.';

function all(): { key: string; x: KeptWelds }[] {
  const store = safeLocalStorage();
  const out: { key: string; x: KeptWelds }[] = [];
  for (let i = 0; i < (store?.length ?? 0); i++)
    try {
      const key = store!.key(i) ?? '';
      if (!key.startsWith(HEAD)) continue;
      const x = JSON.parse(store!.getItem(key) ?? '') as KeptWelds;
      if (x.v === 1 && Array.isArray(x.rows) && x.rates) out.push({ key, x });
    } catch {
      // 다른 판의 앱이 적었거나 깨진 값
    }
  return out;
}
/** 이 파일에 남긴 것. 없으면 두 부품의 이름이 반 넘게 같은 이음이 있는 것 가운데 가장 많이 겹치고 최근인 것 */
export function keptWelds(file: string, pairs: ReadonlySet<string>): KeptWelds | null {
  const list = all().map(({ x }) => x);
  const own = list.find((x) => x.file === file);
  if (own) return own;
  const share = (x: KeptWelds): number => x.rows.filter((r) => pairs.has(`${r.a} ${r.b}`) || pairs.has(`${r.b} ${r.a}`)).length / Math.max(1, x.rows.length);
  return list.filter((x) => share(x) > 0.5).sort((p, q) => share(q) - share(p) || q.at - p.at)[0] ?? null;
}
export function keepWelds(x: Omit<KeptWelds, 'v' | 'at'>): boolean {
  const at = Date.now();
  try {
    const store = safeLocalStorage();
    const key = all().find((k) => k.x.file === x.file)?.key ?? `${HEAD}${at.toString(36)}`;
    store?.setItem(key, JSON.stringify({ ...x, v: 1, at }));
    return !!store;
  } catch {
    return false;
  }
}
