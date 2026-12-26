/**
 * 검사표를 이 브라우저에 남기는 자리(598차 — 검사표 조각). 부품마다 열쇠 하나라 다른 부품의 것을 덮지 않는다. 같은 부품을 두 탭에서 고치면 나중에 적은 것이 남는다.
 * 저장소가 막혔거나 가득 차도 화면의 표는 그대로다. 남기지 못한 것은 부르는 쪽이 말한다
 */
import type { Sheet } from './inspect';
import { safeLocalStorage } from './theme';

/** 저장한 것: 부품 이름 · 제품 번호 · 파일 이름과 표. key는 저장소의 열쇠 */
export interface Kept {
  key: string;
  name: string;
  id: string;
  file: string;
  at: number;
  sheet: Sheet;
}
const PLAN = 'opencad-step.inspect.';
const GENERAL = 'opencad-step.inspectGeneral';

/** 남겨 둔 표들. 읽지 못하는 것은 건너뛴다 */
export function keptSheets(): Kept[] {
  const store = safeLocalStorage();
  const out: Kept[] = [];
  for (let i = 0; i < (store?.length ?? 0); i++)
    try {
      const key = store!.key(i) ?? '';
      if (!key.startsWith(PLAN)) continue;
      const k = JSON.parse(store!.getItem(key) ?? '') as Kept;
      if (k.sheet?.v === 1 && Array.isArray(k.sheet.rows) && Array.isArray(k.sheet.samples)) out.push({ ...k, key });
    } catch {
      // 다른 판의 앱이 적었거나 깨진 값
    }
  return out;
}
/** 남기고 그 열쇠를 돌려준다(key가 비었으면 새로). 남기지 못했으면 null */
export function keepSheet({ key, ...k }: Omit<Kept, 'at'>): string | null {
  const at = Date.now();
  const to = key || `${PLAN}${at.toString(36)}`;
  try {
    const store = safeLocalStorage();
    store?.setItem(to, JSON.stringify({ ...k, at }));
    return store && to;
  } catch {
    return null;
  }
}
export function dropSheet(key: string): void {
  try {
    safeLocalStorage()?.removeItem(key);
  } catch {
    // 막힌 저장소에는 남은 것도 없다
  }
}
/** 일반 공차의 글(부품과 상관없이 하나) */
export function generalText(): string {
  try {
    return safeLocalStorage()?.getItem(GENERAL) ?? '';
  } catch {
    return '';
  }
}
export function keepGeneral(text: string): void {
  try {
    safeLocalStorage()?.setItem(GENERAL, text);
  } catch {
    // 남기지 못해도 이 창에서는 쓴다
  }
}
