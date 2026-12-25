/**
 * 놓인 자리(580차 — 순수, DOM 없음): 화면의 「자리」와 「부품 n개」는 몸체가 아니라 놓인 부품을 센다. 몸체가 둘인 볼트 넷은 8이 아니라 4다.
 * 상태 막대(doc.ts partCount) · 부품표의 개수(bom.ts)와 같은 셈이다: 형상이 바로 든 제품 마디 하나가 한 자리이고, 제품 구조에 이어지지 않은 형상은 하나씩 센다
 */
import type { ProductNode } from './doc';

/** 그물 · 선마다 그것이 바로 든 마디(나무에 두 번 나오면 먼저 나온 자리) */
export function seatsOf(products: readonly ProductNode[]): Map<string, ProductNode> {
  const out = new Map<string, ProductNode>();
  const walk = (l: readonly ProductNode[]): void => {
    for (const n of l) {
      for (const ids of [n.meshIds, n.lineIds ?? []]) for (const id of ids) if (!out.has(id)) out.set(id, n);
      walk(n.children);
    }
  };
  walk(products);
  return out;
}
/** 그 그물 · 선들이 놓인 자리의 수 */
export function seatCount(products: readonly ProductNode[], ids: Iterable<string>, seats = seatsOf(products)): number {
  const on = new Set<ProductNode | string>();
  for (const id of ids) on.add(seats.get(id) ?? id);
  return on.size;
}
