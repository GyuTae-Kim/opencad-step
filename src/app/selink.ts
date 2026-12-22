/**
 * 보기 링크의 고른 것(순수, DOM 없음 — 링크를 복사하거나 적용할 때 나눠 받는다): 고른 항목 id ↔ 나무 자리 낱말.
 *
 * 낱말(쉼표로 잇는다):
 * - `0/2/1` — 나무 마디(그 아래 형상 통째). 예전 링크의 `sel:0/2/1`이 이 꼴 하나라 그대로 열린다
 * - `0/2.3` — 마디 0/2에 바로 놓인 셋째 형상 항목(1부터 — 입체 다음 선 형상 차례: 입체가 둘이면 `0/2.3`은 첫 선 형상, 나무의 몸체 줄 하나).
 *   예전 앱은 입체 차례만 알아 선 형상 낱말은 빈 고르기로 건너뛴다(다른 낱말은 그대로)
 * - `0/2/4-9`·`0/2.1-3` — 이웃한 형제 마디(넷째~열째)·몸체를 줄여 쓴 것
 * 마디 아래 형상을 모두 골랐으면 그 마디 하나로 쓰고(위로 올라가며 묶는다 — 541차: 여러 개로 고른 것은 센 단위인 부품 · 바디까지만), 나무에 없는 항목(표현 PMI 선 등)은 담지 않는다.
 * 너무 길면(기본 1,500자 넘음) 나무 차례로 앞의 것만 담는다 — 받는 쪽 주소 길이 한도(메신저·메일)에 걸리지 않게.
 */
import { nodeItems, productAt, pushAll, subtreeItemIds, type ProductNode } from './doc';

export { fileSkip } from './doc';

/** 보기 링크의 고른 것 글 길이 한도(낱말과 쉼표) */
export const SEL_MAX_CHARS = 1500;

/** 553차: 바디 차례에서 빼는 형상 */
type Skip = (id: string) => boolean;
/** 마디에 바로 놓인 형상 항목(skip을 뺀 것) */
const itemsOf = (n: ProductNode, skip?: Skip): readonly string[] => (skip ? nodeItems(n).filter((id) => !skip(id)) : nodeItems(n));

/**
 * 고른 항목 id → 나무 자리 낱말(나무 차례, 통째 고른 마디는 묶고 이웃은 줄여 쓴다).
 * unit은 고른 것의 이름표가 세는 단위 — 받는 쪽도 같은 이름이 되게 그 단위까지만 묶는다(없으면 끝까지 묶음 — 격리 · 숨김):
 * - 'body': 마디로 묶지 않는다. 540차 바디 하나 — 전에는 바디가 하나뿐인 부품의 바디가 `0/1`이 되어 받는 쪽이 부품을 골랐다(이제 `0/1.1`). 541차 바디 여럿 · PMI와 함께 고른 바디도
 * - 'part': 부품(형상이 바로 놓인 마디)까지만. 541차 — 전에는 조립 하나의 부품을 모두 고른 「부품 N개」가 조립 낱말 하나가 되어 받는 쪽이 그 조립을 골랐다
 * 553차: skip은 바디 차례에서 뺄 형상(숨긴 형상도 보이게 연 문서의 파일이 숨긴 것 — doc.ts fileSkip). 낱말은 늘 파일을 연 처음 꼴로 센다 — 전에는 숨긴 바디까지 세어
 * 받는 쪽(숨긴 채 염)에서 셋째 바디 낱말이 없는 자리가 되거나 다른 바디를 골랐다. 뺀 것은 낱말에 담지 않는다
 */
export function selectionTokens(roots: readonly ProductNode[], ids: readonly string[], unit?: 'part' | 'body', skip?: Skip): string[] {
  const set = new Set(ids);
  const visit = (n: ProductNode, key: string): { full: boolean; any: boolean; out: string[] } => {
    const out: string[] = [];
    let full = true;
    let any = false;
    const own = itemsOf(n, skip);
    own.forEach((id, i) => {
      if (set.has(id)) {
        out.push(`${key}.${i + 1}`);
        any = true;
      } else full = false;
    });
    n.children.forEach((c, i) => {
      const r = visit(c, `${key}/${i}`);
      full &&= r.full;
      any ||= r.any;
      pushAll(out, r.out);
    });
    return full && any && unit !== 'body' && (!unit || own.length) ? { full, any, out: [key] } : { full, any, out };
  };
  const tokens: string[] = [];
  roots.forEach((r, i) => pushAll(tokens, visit(r, String(i)).out));
  return compress(tokens);
}

/** 이웃한 형제 마디·몸체 낱말을 줄여 쓴다("0/1,0/2,0/3" → "0/1-3", "0/2.1,0/2.2" → "0/2.1-2") */
function compress(tokens: readonly string[]): string[] {
  const out: string[] = [];
  let base = '';
  let a = -1;
  let b = -1;
  const flush = () => {
    if (a >= 0) out.push(a === b ? `${base}${a}` : `${base}${a}-${b}`);
    a = b = -1;
  };
  for (const t of tokens) {
    const m = /^(.*[./])?(\d+)$/.exec(t)!;
    const tb = m[1] ?? '';
    const i = Number(m[2]);
    if (a >= 0 && tb === base && i === b + 1) b = i;
    else {
      flush();
      base = tb;
      a = b = i;
    }
  }
  flush();
  return out;
}

/** 낱말 목록을 글 길이 한도에 맞춘다: 앞에서부터 들어가는 만큼, dropped는 뺀 낱말 수 */
export function fitTokens(tokens: readonly string[], max = SEL_MAX_CHARS): { tokens: string[]; dropped: number } {
  let len = -1;
  let n = 0;
  while (n < tokens.length && len + 1 + tokens[n]!.length <= max) len += 1 + tokens[n++]!.length;
  return { tokens: tokens.slice(0, n), dropped: tokens.length - n };
}

/**
 * 512차: 격리한 것의 낱말(고른 것과 다를 때 iso:에 — 일부만 담으면 받는 쪽이 다른 그림을 보므로 max자에 다 들지 않으면 null).
 * 542차: as는 격리할 때 무엇으로 골랐는지(나무 마디 열쇠 · 'part' · 'body') — 받는 쪽 격리 띠도 같은 이름이 되게 그 단위까지만 묶는다. 다 들지 않으면 전처럼 끝까지 묶는다
 */
export function isoTokens(roots: readonly ProductNode[], ids: readonly string[], max: number, as?: string, skip?: Skip): string[] | null {
  const unit = as === 'part' || as === 'body' ? as : undefined;
  const fit = fitTokens(as && !unit ? [as] : selectionTokens(roots, ids, unit, skip), max);
  return !fit.dropped ? fit.tokens : unit ? isoTokens(roots, ids, max, undefined, skip) : null;
}

/**
 * 낱말 → 고를 것: 마디 낱말 하나면 key(나무 마디 고르기), 몸체 낱말 하나면 body(몸체 고르기), 그 밖에는 ids(여러 개 고르기).
 * open은 몸체 낱말이 가리킨 부품 마디(나무에서 펼쳐 몸체 줄을 보인다). 이 문서에 없는 자리는 건너뛴다(모두 없으면 ids가 비었다)
 * 553차: skip은 바디 차례에서 뺄 형상(selectionTokens와 같음). 마디 낱말은 그것까지 — 그 부품을 통째로 고르거나 숨긴 것이라
 * 446차: missing은 이 문서에 없는 자리가 든 낱말 수(범위의 일부만 없어도 — 0이면 뺀다). 받은 링크의 고른 것 가운데 일부만 풀렸다고 알리는 데 쓴다
 */
export function resolveTokens(roots: readonly ProductNode[], tokens: readonly string[], skip?: Skip): { ids: string[]; open: string[]; key?: string; body?: string; missing?: number } {
  const ids: string[] = [];
  const seen = new Set<string>();
  const add = (list: readonly string[]) => {
    for (const id of list)
      if (!seen.has(id)) {
        seen.add(id);
        ids.push(id);
      }
  };
  let key: string | undefined;
  let body: string | undefined;
  let missing = 0;
  const open: string[] = [];
  for (const t of tokens) {
    const m = /^(?:(\d+(?:\/\d+)*)\.|((?:\d+\/)*))(\d+)(?:-(\d+))?$/.exec(t);
    if (!m) {
      missing++;
      continue;
    }
    const a = Number(m[3]);
    const last = m[4] === undefined ? a : Number(m[4]);
    if (m[1] !== undefined) {
      // 몸체: 마디에 바로 놓인 형상 항목 차례(1부터, 입체 다음 선 형상)
      const node = productAt(roots, m[1]);
      if (!node || a < 1) {
        missing++;
        continue;
      }
      const list = itemsOf(node, skip).slice(a - 1, last);
      add(list);
      if (list.length) open.push(m[1]);
      if (list.length < last - a + 1) missing++;
      if (tokens.length === 1 && a === last && list.length === 1) body = list[0];
    } else {
      // 마디(형제 범위): 부모의 자식 수를 넘는 차례는 버린다
      const prefix = m[2]!;
      const parent = prefix ? productAt(roots, prefix.slice(0, -1)) : null;
      if (prefix && !parent) {
        missing++;
        continue;
      }
      const count = parent ? parent.children.length : roots.length;
      for (let i = a; i <= Math.min(last, count - 1); i++) add(subtreeItemIds((parent ? parent.children : roots)[i]!));
      if (last > count - 1) missing++;
      if (tokens.length === 1 && a === last && a < count) key = `${prefix}${a}`;
    }
  }
  return { ids, open, ...(key ? { key } : {}), ...(body ? { body } : {}), ...(missing ? { missing } : {}) };
}
