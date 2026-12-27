/**
 * 555차: 제품 구조 읽기(scene.ts에서 옮김 — 조립과 부품 파일을 잇는 join.ts도 같은 셈을 쓴다): 제품 정의 ↔ 표현, 같은 좌표로 이은 표현, 조립 쓰임과 그 자리 변환 관계.
 * 이은 문서(StepFile.joined)면 부품 자리에 그 부품 파일의 제품을 세운다.
 */
import { partOf, refId, refList, StepRef, text, type StepFile } from './part21';
import { isMeshableType } from './brep';
import { isWireItemType } from './wire';

/** 조립 쓰임 하나(NEXT_ASSEMBLY_USAGE_OCCURRENCE) */
export interface Usage {
  nauo: number;
  child: number;
  name: string;
}

export type Structure = ReturnType<typeof readStructure>;

export function readStructure(f: StepFile) {
  const pdReps = new Map<number, number[]>(); // PRODUCT_DEFINITION → 표현
  const repOwner = new Map<number, number>(); // 표현 → PRODUCT_DEFINITION
  /** 제품 고리(제품 정의 모양·그 정의)를 읽지 못한 모양 정의 표현의 표현 — 끝에 어느 길로도 그려지지 않았으면 읽지 못해 뺀 부분으로 센다(398차) */
  const unlinkedReps: number[] = [];
  for (const id of f.idsOfType('SHAPE_DEFINITION_REPRESENTATION')) {
    const e = f.get(id);
    if (!e) continue;
    const pds = f.get(refId(e.args[0]));
    const r = refId(e.args[1]);
    if (!pds || !r) {
      if (r) unlinkedReps.push(r);
      continue;
    }
    const def = refId(pds.args[2]);
    if (!f.get(def)) {
      unlinkedReps.push(r);
      continue;
    }
    const dt = f.typeOf(def);
    if (!dt.startsWith('PRODUCT_DEFINITION') || dt.startsWith('PRODUCT_DEFINITION_SHAPE')) continue;
    // 533차: 표현 하나인 제품(대개)은 꼭 맞는 배열 — 빈 배열에 push하면 칸 17개를 잡아 부품마다 장면을 만드는 동안 쥐었다
    const l = pdReps.get(def);
    if (l) l.push(r);
    else pdReps.set(def, [r]);
    if (!repOwner.has(r)) repOwner.set(r, def);
  }
  const srrLinks = new Map<number, number[]>();
  for (const id of f.idsOfType('SHAPE_REPRESENTATION_RELATIONSHIP')) {
    const e = f.get(id);
    if (!e) continue;
    if (e.parts && partOf(e, 'REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION')) continue;
    const args = e.parts ? (partOf(e, 'REPRESENTATION_RELATIONSHIP')?.args ?? partOf(e, 'SHAPE_REPRESENTATION_RELATIONSHIP')?.args ?? []) : e.args;
    const r1 = refId(args[2]);
    const r2 = refId(args[3]);
    if (!r1 || !r2) continue;
    for (const [a, b] of [
      [r1, r2],
      [r2, r1],
    ] as const) {
      let l = srrLinks.get(a);
      if (!l) srrLinks.set(a, (l = []));
      l.push(b);
    }
  }
  /** 표현들과 같은 좌표로 이어진 표현들(다른 제품의 표현은 넘지 않는다 — pd가 없으면 제품의 표현은 모두 넘지 않음) */
  const linkedReps = (start: readonly number[], pd: number | undefined): number[] => {
    const seen = new Set<number>(start);
    const queue = [...start];
    while (queue.length) {
      const r = queue.shift()!;
      for (const o of srrLinks.get(r) ?? []) {
        if (seen.has(o)) continue;
        const owner = repOwner.get(o);
        if (owner !== undefined && owner !== pd) continue;
        seen.add(o);
        queue.push(o);
      }
    }
    return [...seen];
  };
  /** 제품의 표현들(같은 좌표로 이어진 것 포함, 다른 제품의 표현은 넘지 않는다) */
  const repsOfPd = (pd: number): number[] => linkedReps(pdReps.get(pd) ?? [], pd);

  const children = new Map<number, Usage[]>();
  const isChild = new Set<number>();
  for (const id of f.idsOfType('NEXT_ASSEMBLY_USAGE_OCCURRENCE')) {
    const e = f.get(id);
    if (!e) continue;
    const parent = refId(e.args[3]);
    const child = refId(e.args[4]);
    if (!parent || !child) continue;
    let l = children.get(parent);
    if (!l) children.set(parent, (l = []));
    l.push({ nauo: id, child, name: text(e.args[1]) || text(e.args[0]) || text(e.args[5]) });
    isChild.add(child);
  }
  // NAUO → 자리 변환 관계
  const nauoRel = new Map<number, number>();
  for (const id of f.idsOfType('CONTEXT_DEPENDENT_SHAPE_REPRESENTATION')) {
    const e = f.get(id);
    if (!e) continue;
    const pds = f.get(refId(e.args[1]));
    if (!pds) continue;
    nauoRel.set(refId(pds.args[2]), refId(e.args[0]));
  }
  // 555차: 이은 문서 — 부품 파일의 제품 b가 조립의 부품 a를 대신한다: a는 b의 표현과 아래 부품을 갖고(이 조립에 적힌 a의 표현은 놓을 자리의 배치라 그대로 둔다), b는 뿌리가 아니다.
  // 부품 파일 안쪽 자리부터 적혀 있어(join.ts) 몇 겹이어도 한 번에 된다
  let made = 0;
  for (const [a, s] of f.joined?.stands ?? []) {
    const own = pdReps.get(a) ?? [];
    pdReps.set(a, [...own, ...(s.pd ? repsOfPd(s.pd) : []), ...(s.reps ?? [])]);
    for (const r of s.reps ?? []) if (!repOwner.has(r)) repOwner.set(r, a);
    if (s.pd) isChild.add(s.pd);
    for (const b of s.under ?? []) isChild.add(b);
    // 부품 파일에 뿌리 제품이 여럿이고 어느 것인지 적히지 않았으면 모두 그 부품 아래에(자리 변환 없이 — 번호는 음수라 파일의 쓰임과 겹치지 않는다)
    children.set(a, s.pd ? (children.get(s.pd) ?? []) : (s.under ?? []).map((child) => ({ nauo: --made, child, name: '' })));
  }
  for (const pd of f.joined?.strays ?? []) isChild.add(pd);
  return { pdReps, repOwner, unlinkedReps, srrLinks, linkedReps, repsOfPd, children, isChild, nauoRel };
}

/** 표현의 항목들(표현이 아니면 빈 목록) */
export function repItems(f: StepFile, id: number): number[] {
  const e = f.get(id);
  const args = e?.parts ? e.parts.find((p) => p.type.endsWith('REPRESENTATION') && p.args.length >= 3)?.args : e?.args;
  return args && Array.isArray(args[1]) && args[2] instanceof StepRef ? refList(args[1]) : [];
}

/** 그릴 것이 든 표현인지(입체 · 면 · 삼각형 · 사상 항목 · 선) */
export function drawable(f: StepFile, rep: number): boolean {
  return repItems(f, rep).some((it) => isMeshableType(f.typeOf(it)) || f.typeOf(it) === 'MAPPED_ITEM' || isWireItemType(f, it));
}

/** 놓은 조립 자리와 모두의 수(608차). more면 모두는 그보다 많다: 셀 수 없거나 너무 많은 것 */
export interface PlacementCut {
  placed: number;
  total: number;
  more?: true;
}
/** 이보다 많으면 「넘게」로 */
const MANY = 1e12;
/** total은 seatsOf의 답 */
export const cutAt = (placed: number, total: number | null): PlacementCut =>
  total !== null && total > placed && total <= MANY ? { placed, total } : { placed, total: total !== null && total > MANY ? MANY : placed, more: true };

/** 세다가 그만두는 일의 양(쓰임과 사상 항목의 수) */
const COUNT_STEPS = 1_000_000;
const COUNT_DEEP = 1000;
/**
 * 608차: 모형에 든 조립 자리가 모두 몇인지. 자리는 제품 나무의 마디(뿌리와 쓰임)와, 제품 없이 사상 항목으로 놓은 표현이다. scene.ts의 visitPd · visitRep과 같은 차례로 보되,
 * 놓지 않고 제품 정의와 표현마다 한 번만 세어 곱한다: 같은 하위 조립을 층마다 거듭 써 자리가 수십억인 파일도 곧 끝난다.
 * itemsOf는 표현의 항목들(읽지 못한 표현이면 undefined). 일의 양은 쓰임의 수 + 사상 항목의 수. 자기를 담은 조립(깨진 파일)이거나 너무 깊거나 일이 COUNT_STEPS를 넘으면 null(셀 수 없음)
 */
export function seatsOf(f: StepFile, roots: readonly number[], itemsOf: (rep: number) => readonly number[] | undefined, { children, repsOfPd, linkedReps, repOwner }: Pick<Structure, 'children' | 'repsOfPd' | 'linkedReps' | 'repOwner'>): number | null {
  /** 제품 정의 · (쓰임이 없는 제품의) 표현마다의 답. NaN은 세는 중(다시 만나면 고리) */
  const [ofPd, ofRep] = [new Map<number, number>(), new Map<number, number>()];
  let steps = 0;
  /** left: 그 제품의 쓰임 가운데 아직 사상 항목과 짝짓지 않은 것(부품마다의 수). 짝인 사상 항목은 쓰임 쪽에서 센다 */
  const inRep = (rep: number, left: Map<number, number>, deep: number): number => {
    const had = left.size ? undefined : ofRep.get(rep);
    if (had !== undefined) return had;
    if (deep > COUNT_DEEP) return NaN;
    if (!left.size) ofRep.set(rep, NaN);
    let n = 0;
    for (const it of itemsOf(rep) ?? []) {
      if (f.typeOf(it) !== 'MAPPED_ITEM') continue;
      if (++steps > COUNT_STEPS) return NaN;
      const mapped = refId(f.get(refId(f.get(it)?.args[1]))?.args[1]);
      if (!itemsOf(mapped)) continue;
      const owner = repOwner.get(mapped);
      const free = owner === undefined ? 0 : (left.get(owner) ?? 0);
      if (free) left.set(owner!, free - 1);
      else {
        n++;
        for (const r of linkedReps([mapped], owner)) n += inRep(r, left, deep + 1);
      }
    }
    if (!left.size) ofRep.set(rep, n);
    return n;
  };
  const inPd = (pd: number, deep: number): number => {
    const had = ofPd.get(pd);
    if (had !== undefined) return had;
    if (deep > COUNT_DEEP) return NaN;
    ofPd.set(pd, NaN);
    const uses = children.get(pd) ?? [];
    steps += uses.length;
    if (steps > COUNT_STEPS) return NaN;
    const left = new Map<number, number>();
    for (const u of uses) left.set(u.child, (left.get(u.child) ?? 0) + 1);
    let n = 0;
    for (const r of repsOfPd(pd)) n += inRep(r, left, deep + 1);
    for (const u of uses) n += 1 + inPd(u.child, deep + 1);
    ofPd.set(pd, n);
    return n;
  };
  const all = roots.reduce((n, pd) => n + 1 + inPd(pd, 0), 0);
  return Number.isNaN(all) ? null : all;
}
