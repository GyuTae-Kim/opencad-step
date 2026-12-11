/**
 * 제품 나무 펼침·고르기 대응(순수 함수, DOM 없음).
 * 마디는 경로 열쇠("0/2/1" = 첫 뿌리의 셋째 자식의 둘째 자식)로 가리킨다.
 * 형상 항목(입체·선 형상 묶음)이 둘 이상인 부품은 펼치면 자식 마디 앞에 몸체 줄을 둔다 — 열쇠 "마디 열쇠.차례"("0/2.3" = 그 부품의 셋째 형상 항목,
 * 입체 다음 선 형상 차례 — doc.ts nodeItems).
 */
import { kindName } from '../archive';
import { hasBodies, nodeItems, productAt, productCountKey, productKeyOf, subtreeItemIds, subtreeMeshIds, type ProductNode } from './doc';

export interface TreeRow {
  key: string;
  /** 마디(몸체 줄이면 그 몸체가 놓인 부품 마디) */
  node: ProductNode;
  depth: number;
  hasChildren: boolean;
  open: boolean;
  /** 이 마디와 그 아래 모든 그물 id(몸체 줄은 그 몸체 하나) */
  meshIds: string[];
  /** 이 마디와 그 아래 모든 그물·선 묶음 id(보이기·강조용) */
  itemIds: string[];
  /** 이름 거르기에서 이 마디가 맞았는지(조상이라 보이는 줄은 false) */
  match?: boolean;
  /** 몸체 줄이면 그 몸체의 차례(부품 마디의 형상 항목 차례 — 입체 다음 선 형상, 1부터) */
  body?: number;
  /** 선 형상 몸체 줄이면 마디 선 형상(lineIds) 안의 차례(1부터) */
  wire?: number;
  /** 349차: 형제 수(줄 수 한도로 잘려 그리지 않은 형제도 센다 — 나무 aria-setsize) */
  size?: number;
}

/** 펼칠 것이 있는 마디: 자식 마디나 몸체 줄 */
const expandable = (n: ProductNode): boolean => n.children.length > 0 || hasBodies(n);

/** 부품 마디의 몸체 줄 — 입체 다음 선 형상(match: 이름 거르기에서 맞은 몸체만 보일 때 그 판정) */
function bodyRows(n: ProductNode, key: string, depth: number, match?: (i: number) => boolean): TreeRow[] {
  const out: TreeRow[] = [];
  const solids = n.meshIds.length;
  nodeItems(n).forEach((id, i) => {
    const m = match?.(i);
    if (m === false) return;
    const wire = i >= solids ? { wire: i - solids + 1 } : {};
    out.push({ key: `${key}.${i + 1}`, node: n, depth, hasChildren: false, open: false, meshIds: i < solids ? [id] : [], itemIds: [id], body: i + 1, ...wire, ...(m ? { match: true } : {}) });
  });
  return out;
}

/** 펼친 마디만 따라 보이는 줄을 만든다(limit 줄까지, 넘치면 truncated, total은 제한 없이 센 줄 수) */
export function visibleRows(roots: readonly ProductNode[], expanded: ReadonlySet<string>, limit = 3000): { rows: TreeRow[]; truncated: boolean; total: number } {
  const rows: TreeRow[] = [];
  let truncated = false;
  let total = 0;
  const push = (r: TreeRow) => {
    total++;
    if (rows.length < limit) rows.push(r);
    else truncated = true;
  };
  const walk = (nodes: readonly ProductNode[], prefix: string, depth: number, size: number): void => {
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i]!;
      const key = prefix ? `${prefix}/${i}` : String(i);
      const kids = expandable(n);
      const open = kids && expanded.has(key);
      total++;
      // 넘친 뒤에는 줄 수만 센다(마디 아래 id 모으기를 하지 않게)
      if (rows.length < limit) rows.push({ key, node: n, depth, hasChildren: kids, open, meshIds: subtreeMeshIds(n), itemIds: subtreeItemIds(n), size });
      else truncated = true;
      if (!open) continue;
      // 349차: 자식 줄(몸체 줄 + 자식 마디)의 형제 수 — 한도로 잘려도 잘리기 전 수
      const bodies = hasBodies(n) ? bodyRows(n, key, depth + 1) : [];
      const sz = bodies.length + n.children.length;
      for (const r of bodies) push({ ...r, size: sz });
      walk(n.children, key, depth + 1, sz);
    }
  };
  walk(roots, '', 0, roots.length);
  return { rows, truncated, total };
}

/**
 * 500차: 이름 거르기 견줌 글 — 대소문자를 접은 뒤 NFC(W3C Character Model: String Matching § 2.2.1 정준 같은 꼴은 같게,
 * § 3.2.2.3 「any Unicode case fold needs to be followed by Unicode normalization」). NFD로 쓴 이름(macOS 등)도 NFC 찾기 글(한글 입력기)로 걸린다 —
 * 보이는 이름 글자는 그대로.
 * 506차: 견주기 전에 보이지 않는 글자(archive.ts kindName의 340차 표 — 여린 붙임표·너비 없는 빈칸·잇개·방향 표시·가둠·낱말 잇개·BOM 등)를 뺀다
 * (W3C Character Model § 2.6 「matches that ought to succeed to mysteriously fail」 — 찾기는 보이는 글자로). 전에는 `Bra`+U+200B+`cket` 이름이
 * 「bracket」에 걸리지 않았다
 */
const fold = (s: string): string => kindName(s).toLowerCase().normalize('NFC');

/** 이름 거르기 글이 마디에 맞는지(이름·자리 이름·제품 번호, 대소문자·NFC/NFD 무시) */
export function nodeMatches(n: ProductNode, query: string): boolean {
  const q = fold(query.trim());
  if (!q) return true;
  return fold(n.name).includes(q) || fold(n.instance ?? '').includes(q) || fold(n.productId).includes(q);
}

/**
 * 이름 거르기: 맞는 마디와 그 조상만(조상은 펼쳐서) 줄로 만든다. 맞는 마디의 자식은 펼친 것만 따른다.
 * matches는 맞은 마디 수(제한 없이), rows는 limit 줄까지.
 * bodyName(부품 마디, 형상 항목 차례 0부터 — 입체 다음 선 형상)을 주면 이름 있는 몸체·선 형상도 거른다(맞은 몸체 줄과 그 부품·조상을 보인다).
 */
export function filterRows(
  roots: readonly ProductNode[],
  query: string,
  expanded: ReadonlySet<string>,
  limit = 3000,
  bodyName?: (n: ProductNode, i: number) => string,
): { rows: TreeRow[]; truncated: boolean; total: number; matches: number } {
  const rows: TreeRow[] = [];
  let truncated = false;
  let total = 0;
  let matches = 0;
  const q = fold(query.trim());
  const bodyHit = (n: ProductNode, i: number) => !!q && !!bodyName && fold(bodyName(n, i)).includes(q);
  // 1) 마디마다 스스로 맞는지(SELF)·아래에 맞는 것이 있는지(HIT)·맞은 몸체가 있는지(BODY). 마디 객체로 적고 열쇠 글은 줄을 만들 마디에만 만든다
  //    (58차 — 같은 부품 8만 자리에서 마디마다 열쇠 글을 두 번 만들고 Map에 넣으며 이름을 두 번 견주던 것. 같은 객체가 두 자리에 있어도 아래만 보는 값이라 같다)
  const SELF = 1;
  const HIT = 2;
  const BODY = 4;
  const flags = new Map<ProductNode, number>();
  const mark = (nodes: readonly ProductNode[]): boolean => {
    let any = false;
    for (const n of nodes) {
      let f = !q || fold(n.name).includes(q) || fold(n.instance ?? '').includes(q) || fold(n.productId).includes(q) ? SELF : 0;
      if (f) matches++;
      if (hasBodies(n) && bodyName) {
        const items = nodeItems(n);
        for (let j = 0; j < items.length; j++) {
          if (!bodyHit(n, j)) continue;
          matches++;
          f |= BODY;
        }
      }
      if (mark(n.children) || f) {
        f |= HIT;
        any = true;
      }
      flags.set(n, f);
    }
    return any;
  };
  mark(roots);
  const hit = (n: ProductNode): boolean => ((flags.get(n) ?? 0) & HIT) !== 0;
  // 2) 줄
  const push = (r: TreeRow) => {
    total++;
    if (rows.length < limit) rows.push(r);
    else truncated = true;
  };
  const walk = (nodes: readonly ProductNode[], prefix: string, depth: number, all: boolean, size: number): void => {
    nodes.forEach((n, i) => {
      if (!all && !hit(n)) return;
      const key = prefix ? `${prefix}/${i}` : String(i);
      const f = flags.get(n) ?? 0;
      const self = (f & SELF) !== 0;
      const childHit = (f & BODY) !== 0 || n.children.some(hit);
      const kids = expandable(n);
      // 맞은 마디 아래는 보통 나무처럼(펼친 것만), 조상은 맞은 쪽으로 펼친다
      const open = kids && (all || self ? expanded.has(key) || (!all && childHit) : childHit);
      push({ key, node: n, depth, hasChildren: kids, open, meshIds: subtreeMeshIds(n), itemIds: subtreeItemIds(n), match: self && !all, size });
      if (!open) return;
      const sub = all || (self && !childHit);
      // 몸체 줄: 보통 나무처럼이면 모두, 아니면 맞은 몸체만
      const bodies = hasBodies(n) ? bodyRows(n, key, depth + 1, sub ? undefined : (j) => bodyHit(n, j)) : [];
      // 349차: 거른 형제 수(몸체 줄 + 보일 자식 마디 — 한도로 잘려도 잘리기 전 수)
      const sz = bodies.length + (sub ? n.children.length : n.children.filter(hit).length);
      for (const r of bodies) push({ ...r, size: sz });
      walk(n.children, key, depth + 1, sub, sz);
    });
  };
  walk(roots, '', 0, false, roots.filter(hit).length);
  return { rows, truncated, total, matches };
}

/** 조상 열쇠들("0/2/1" → ["0", "0/2"]) */
export function ancestorKeys(key: string): string[] {
  const parts = key.split('/');
  const out: string[] = [];
  for (let i = 1; i < parts.length; i++) out.push(parts.slice(0, i).join('/'));
  return out;
}

/** 마디가 보이도록 조상을 펼친 새 집합 */
export function revealKey(expanded: ReadonlySet<string>, key: string): Set<string> {
  const out = new Set(expanded);
  for (const k of ancestorKeys(key)) out.add(k);
  return out;
}

/** 펼칠 수 있는 모든 마디 열쇠(limit개까지 — 몸체가 여럿인 부품도) */
export function allExpandableKeys(roots: readonly ProductNode[], limit = 20000): Set<string> {
  const out = new Set<string>();
  const walk = (nodes: readonly ProductNode[], prefix: string): void => {
    nodes.forEach((n, i) => {
      if (out.size >= limit || !expandable(n)) return;
      const key = prefix ? `${prefix}/${i}` : String(i);
      out.add(key);
      walk(n.children, key);
    });
  };
  walk(roots, '');
  return out;
}

/** 열쇠 펼침 뒤집기 */
export function toggleKey(expanded: ReadonlySet<string>, key: string): Set<string> {
  const out = new Set(expanded);
  if (out.has(key)) out.delete(key);
  else out.add(key);
  return out;
}

/** 나무 줄 이름: "제품 · 자리 이름"(자리 이름이 제품 이름과 다를 때) */
export function nodeLabel(n: ProductNode): { name: string; instance: string } {
  const name = n.name || n.productId || '(이름 없음)';
  const instance = n.instance && n.instance !== n.name ? n.instance : '';
  return { name, instance };
}

/** 마디가 보이는지: 그물이 하나라도 보이면 보임(그물이 없으면 보임으로 친다) */
export function nodeVisible(meshIds: readonly string[], isVisible: (id: string) => boolean): boolean {
  return meshIds.length === 0 || meshIds.some((id) => isVisible(id));
}

/** 마디 제품의 인스턴스 수(제품 이름·번호로 찾는다) */
export function nodeInstances(n: ProductNode, counts: ReadonlyMap<string, number>): number {
  return counts.get(productCountKey(n.name, n.productId)) ?? 0;
}

/**
 * 3D에서 고른 그물 → 나무에서 고를 열쇠와 새 펼침(못 찾으면 null).
 * body면(몸체 단위) 몸체가 여럿인 부품 마디도 펼쳐 그 몸체 줄이 보이게 한다
 */
export function selectFromPick(roots: readonly ProductNode[], expanded: ReadonlySet<string>, meshId: string, body = false): { key: string; expanded: Set<string> } | null {
  const key = productKeyOf(roots, meshId);
  if (!key) return null;
  const out = revealKey(expanded, key);
  if (body && hasBodies(productAt(roots, key)!)) out.add(key);
  return { key, expanded: out };
}
