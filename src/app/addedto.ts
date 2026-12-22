/**
 * 557차: 연 조립에 부품 파일을 더하면(app.ts openFiles) 이은 묶음을 새 문서로 연다. 전에는 카메라 · 숨김 · 고른 것 · 측정 기록이 처음 상태가 됐다.
 * 나무는 같은 조립 파일의 것이라 자리(열쇠)가 그대로지만, 그물 id는 해석 순서로 붙은 번호라 사이에 부품이 들어오면 밀린다 — 나무의 같은 자리끼리 짝지어
 * 앞 문서의 상태를 새 번호로 바꾼 것을 돌려준다(doc.ts carryDocState가 그것을 새 문서에 건다).
 */
import type { ProductNode, StepDoc } from './doc';
import { itemById, selectedBody } from './doc';

/** PMI 선 묶음을 「이름과 그 이름의 몇째」로 */
function pmiKeys(d: StepDoc): [key: string, id: string][] {
  const seen = new Map<string, number>();
  return [...d.vis.pmiIds].map((id) => {
    const name = itemById(d.scene, id)?.[0].name ?? '';
    const n = (seen.get(name) ?? 0) + 1;
    seen.set(name, n);
    return [`${n}:${name}`, id];
  });
}

/** 앞 문서(from)의 상태를 부품 파일을 더한 문서(to)의 그물 id로 바꾼 것 */
export function addedTo(from: StepDoc, to: StepDoc): StepDoc {
  const ids = new Map<string, string>();
  const pair = (a: readonly string[] = [], b: readonly string[] = []): void => {
    // 몸체 수가 달라졌으면 어느 것이 어느 것인지 모른다
    if (a.length === b.length) a.forEach((id, i) => ids.set(id, b[i]!));
  };
  const walk = (a: readonly ProductNode[], b: readonly ProductNode[]): void =>
    a.forEach((x, i) => {
      const y = b[i];
      if (y?.name !== x.name) return;
      pair(x.meshIds, y.meshIds);
      pair(x.lineIds, y.lineIds);
      walk(x.children, y.children);
    });
  walk(from.products, to.products);
  if (from.vis.pmiHidden.size) {
    const now = new Map(pmiKeys(to));
    for (const [key, id] of pmiKeys(from)) if (now.has(key)) ids.set(id, now.get(key)!);
  }
  const at = (l: Iterable<string>): string[] => [...l].flatMap((id) => ids.get(id) ?? []);
  const body = selectedBody(from);
  const items = from.items && at(from.items.ids);
  const only = from.vis.isolated && at(from.vis.isolated);
  return {
    ...from,
    vis: Object.assign(Object.create(from.vis) as StepDoc['vis'], { userHidden: new Set(at(from.vis.userHidden)), pmiHidden: new Set(at(from.vis.pmiHidden)), isolated: only?.length ? new Set(only) : null }),
    pick: null,
    body: (body && ids.get(body)) || null,
    items: items?.length ? { ...from.items!, ids: items } : null,
    dim: from.dim && new Set(at(from.dim)),
    opacity: new Map([...from.opacity].flatMap(([id, a]) => (ids.has(id) ? [[ids.get(id)!, a] as const] : []))),
    // 주소 · 원본 · 최근 문서 항목은 이은 묶음의 것으로(더하기 전 파일의 링크 · 바이트가 아니다)
    link: undefined,
    original: undefined,
    recentKey: undefined,
  };
}
