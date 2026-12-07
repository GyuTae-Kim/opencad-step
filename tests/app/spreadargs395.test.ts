/**
 * 395차 — 큰 마디의 그물 id를 펼침 인자(`push(...list)`)로 모으던 자리(README 남은 일 「doc.ts `subtreeMeshIds` 등은
 * Safari에서 인자 약 6.5만 개를 넘으면 쌓기 넘침이 될 수 있습니다(재지 않음)」).
 *
 * 제품 구조가 없는 파일은 모든 입체가 뿌리 마디 하나에 들고(scene.ts 구조 밖 형상·홀로 있는 입체), 한 부품의
 * MAPPED_ITEM 자리도 한 마디에 든다 — 그 마디의 그물이 수만~25만(조립 자리 상한 `MAX_PLACEMENTS`)이면
 * 펼침 인자가 호출 쌓기를 넘어 RangeError로 모델 트리 줄·고른 부품 보기·속성·보기 링크 복사가 멈췄다.
 * 고친 뒤에는 고리로 하나씩 모아 인자 수 한도가 없다.
 *
 * 두 갈래로 본다: (1) 실제 큰 마디 25만 — 이 엔진(V8)의 쌓기 한도, (2) Safari 한도 흉내 — 시험 안에서만
 * `Array.prototype.push`가 인자 65,536개를 넘으면 RangeError를 던지게 걸고 7만 그물로 부른 뒤 되돌린다.
 */
import { describe, expect, it } from 'vitest';
import { selectionMeshIds, subtreeItemIds, subtreeMeshIds, type ProductNode } from '../../src/app/doc';
import { selectionTokens } from '../../src/app/selink';

/** Safari(JavaScriptCore)의 함수 인자 수 한도 */
const SAFARI_ARGS = 65_536;

const ids = (n: number, p = 'm'): string[] => Array.from({ length: n }, (_, i) => `${p}${i}`);

const node = (name: string, meshIds: string[], children: ProductNode[] = [], lineIds?: string[]): ProductNode =>
  lineIds ? { name, productId: '', meshIds, children, lineIds } : { name, productId: '', meshIds, children };

/** 시험 안에서만 Safari처럼 인자 수가 한도를 넘는 push를 거절한다(끝나면 되돌림) */
function withSafariArgs<T>(run: () => T): T {
  const proto = Array.prototype as unknown as { push: (...items: unknown[]) => number };
  const push = proto.push;
  proto.push = function (this: unknown[], ...items: unknown[]): number {
    if (items.length > SAFARI_ARGS) throw new RangeError('Maximum call stack size exceeded.');
    return push.apply(this, items);
  };
  try {
    return run();
  } finally {
    proto.push = push;
  }
}

/** 큰 마디 하나(뿌리)와, 그 마디를 자식으로 둔 조립에서 네 길을 부른다 */
function collect(n: number) {
  const meshes = ids(n);
  const big = node('STEP', meshes, [], ids(3, 'w'));
  const asm = node('조립', [], [node('본체', meshes)]);
  return {
    mesh: subtreeMeshIds(big).length,
    item: subtreeItemIds(big).length,
    sel: selectionMeshIds({ products: [big], selKey: '0', pick: null } as unknown as Parameters<typeof selectionMeshIds>[0]).length,
    // 첫 그물만 빼고 고름 — 마디 통째가 아니라 낱말 n−1개(줄여 쓰기 전)
    rootTokens: selectionTokens([node('STEP', meshes)], meshes.slice(1)),
    childTokens: selectionTokens([asm], meshes.slice(1)),
  };
}

const expected = (n: number) => ({
  mesh: n,
  item: n + 3,
  sel: n,
  rootTokens: [`0.2-${n}`],
  childTokens: [`0/0.2-${n}`],
});

describe('큰 마디의 그물 id 모으기 — 펼침 인자 한도 없음(395차)', () => {
  it('조립 자리 상한(25만)만큼 그물이 든 마디도 모델 트리·고른 부품·보기 링크 길이 멈추지 않는다', () => {
    const n = 250_000;
    expect(collect(n)).toEqual(expected(n));
  });

  it('Safari 인자 한도(65,536)를 넘는 7만 그물 마디도 같은 값(한도 흉내)', () => {
    const n = 70_000;
    expect(withSafariArgs(() => collect(n))).toEqual(expected(n));
  });

  it('한도 흉내는 시험 밖으로 새지 않는다(되돌린 push가 큰 인자도 받음)', () => {
    const out: number[] = [];
    out.push(...new Array<number>(SAFARI_ARGS + 1).fill(1));
    expect(out).toHaveLength(SAFARI_ARGS + 1);
  });
});
