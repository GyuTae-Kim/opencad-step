/**
 * 431차: 자리를 모르는 부품의 형상이 「구조 밖 형상」 길로 원점에 그려지는지 — 429 · 430차가 고친 `place()` 말고 `identity()`로 대체하는 다른 길.
 * scene.ts에서 그물이 0일 때 도는 구조 밖 형상 길(`visitRep(id, identity(), orphan, …)`)은 방문하지 않은 표현을 원점에 그린다.
 * 깊이 상한 아래 부품(429차 `deepBelow`)은 그 부품이 제품 정의 모양으로 바로 가진 표현만 건너뛰었고, 자리 변환을 읽지 못한
 * 쓰임 아래 부품(405차 `lostPd`)은 건너뛰지 않았다. 장면 한도(430차)는 `full()`이 그 길을 막는다(capped430 셋째 줄).
 * 후: 놓인 자리가 없는 부품(자리 못 읽음 · 깊이 상한)의 표현은 같은 좌표로 이은 표현(SHAPE_REPRESENTATION_RELATIONSHIP)까지 구조 밖
 * 형상 길에서 건너뛰고, 홀로 있는 입체 길도 그 표현의 입체는 그리지 않는다 — 이미 있는 「읽지 못해 뺀 부분」 · 깊이 경고에 든다(새 원문 0).
 * 작은 합성 입력: 형상 없는 조립 사슬 아래 부품 하나(정육면체 1 · x 5에 놓음).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { stepToScene } from '../../src/scene';
import { cube, StepText } from '../stepText';

const PART1 = '읽지 못해 뺀 부분 1곳(형상·선·PMI·색·레이어·속성 — 읽다가 오류가 났거나 좌표가 잘못됨)';
const DEEP1 = '조립 깊이가 32단을 넘는 자리 1곳은 놓지 않았다(형상·PMI)';
const NOTHING = '그릴 형상을 찾지 못했다(B-rep·삼각형 형식 없음)';

type Way = 'lost' | 'deep';

/**
 * 조립 asm: (sibling이면) 부품 b(정육면체 1)를 x −3에 → 맨 위 쓰임 아래 형상 없는 조립 사슬 c1 … c(mid) → 부품 leaf(정육면체 1)를 x 5에.
 * lost: 맨 위 쓰임의 자리 변환 관계가 없는 개체를 가리킴(405차 꼴) · deep: mid 32면 leaf가 깊이 33(429차 꼴).
 * linked면 leaf 입체는 leaf 표현과 같은 좌표로 이은 표현에 든다(CAD 내보내기에 흔한 꼴 — 그 표현은 제품 정의 모양에 바로 잇지 않음)
 */
function chainAsm(way: Way, mid: number, sibling: boolean, linked: boolean): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const root = w.product('asm', [], ctx, 'SHAPE_REPRESENTATION');
  if (sibling) w.place(root, w.product('b', [cube(w, 1, [0, 0, 0], 'b').solid], ctx), w.ax2([-3, 0, 0]), 'b');
  const solid = cube(w, 1, [0, 0, 0], 'leaf').solid;
  const leaf = linked ? w.product('leaf', [], ctx, 'SHAPE_REPRESENTATION') : w.product('leaf', [solid], ctx);
  if (linked) {
    const body = w.add('ADVANCED_BREP_SHAPE_REPRESENTATION', `'leaf body',(#${solid},#${w.ax2([0, 0, 0])}),#${ctx}`);
    w.add('SHAPE_REPRESENTATION_RELATIONSHIP', `'','',#${leaf.rep},#${body}`);
  }
  const nodes: ReturnType<StepText['product']>[] = [];
  for (let k = 1; k <= mid; k++) nodes.push(w.product(`c${k}`, [], ctx, 'SHAPE_REPRESENTATION'));
  nodes.push(leaf);
  const top = nodes[0]!;
  if (way === 'lost') {
    const nauo = w.add('NEXT_ASSEMBLY_USAGE_OCCURRENCE', `'top','top','',#${root.pd},#${top.pd},$`);
    w.add('CONTEXT_DEPENDENT_SHAPE_REPRESENTATION', `#99999,#${w.add('PRODUCT_DEFINITION_SHAPE', `'','',#${nauo}`)}`);
  } else w.place(root, top, w.ax2([0, 0, 0]), 'top');
  for (let k = 1; k < nodes.length; k++) w.place(nodes[k - 1]!, nodes[k]!, w.ax2(k === nodes.length - 1 ? [5, 0, 0] : [0, 0, 0]), `u${k}`);
  return w.bytes();
}

/** 제품 구조 없이 표현만 있는 파일(free) · 표현도 없이 입체만 있는 파일(lone) — 놓을 자리가 원래 없으니 원점에 그린다(대조) */
function plain(kind: 'free' | 'lone'): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const solid = cube(w, 1, [0, 0, 0], kind).solid;
  if (kind === 'free') w.add('ADVANCED_BREP_SHAPE_REPRESENTATION', `'free',(#${solid},#${w.ax2([0, 0, 0])}),#${ctx}`);
  return w.bytes();
}

interface OrphanCase {
  what: string;
  bytes: () => Uint8Array;
  meshes: number;
  warnings: string[];
}

const ORPHAN_CASES: OrphanCase[] = [
  { what: '대조 — 곁 부품 있음 · 자리 못 읽은 쓰임 아래 leaf: 곁 부품만 그린다', bytes: () => chainAsm('lost', 0, true, false), meshes: 1, warnings: [PART1] },
  { what: '곁 부품 없음 · 자리 못 읽은 쓰임 아래 leaf: 그 입체를 원점에 그리지 않는다', bytes: () => chainAsm('lost', 0, false, false), meshes: 0, warnings: [PART1, NOTHING] },
  { what: '곁 부품 없음 · 자리 못 읽은 쓰임 아래 2단 사슬 → leaf(이은 표현): 원점에 그리지 않는다', bytes: () => chainAsm('lost', 2, false, true), meshes: 0, warnings: [PART1, NOTHING] },
  { what: '대조 — 깊이 33 leaf(바로 가진 표현, 429차): 원점에 그리지 않는다', bytes: () => chainAsm('deep', 32, false, false), meshes: 0, warnings: [DEEP1, NOTHING] },
  { what: '깊이 33 leaf(이은 표현): 원점에 그리지 않는다', bytes: () => chainAsm('deep', 32, false, true), meshes: 0, warnings: [DEEP1, NOTHING] },
  { what: '대조 — 제품 구조 없이 표현만: 원점에 그린다', bytes: () => plain('free'), meshes: 1, warnings: [] },
  { what: '대조 — 표현 없이 입체만: 원점에 그린다', bytes: () => plain('lone'), meshes: 1, warnings: [] },
];

describe('자리를 모르는 부품의 형상은 구조 밖 형상 길로 원점에 그리지 않는다(431차)', () => {
  it.each(ORPHAN_CASES)('$what', (c) => {
    const s = stepToScene(c.bytes(), { faceTable: false, props: false });
    expect(s.meshes).toHaveLength(c.meshes);
    expect(s.warnings ?? []).toEqual(c.warnings);
  });
});

const GUARD_LINES: { what: string; line: string }[] = [
  { what: '구조 밖 형상 길은 놓인 자리가 없는 부품의 표현(이은 표현 포함)을 건너뛴다', line: 'if (visitedReps.has(id) || mappedReps.has(id) || unplacedReps.has(id)) continue;' },
  { what: '홀로 있는 입체 길은 그 표현의 입체를 건너뛴다', line: 'if (used.has(id) || unplacedItems.has(id)) continue;' },
];

describe('구조 밖 형상 · 홀로 있는 입체 길의 건너뜀 줄(431차 재발 막기)', () => {
  const src = readFileSync(join(__dirname, '../../src/scene.ts'), 'utf8');
  it.each(GUARD_LINES)('$what', (g) => {
    // 실패 때 소스 전체를 찍지 않게 참·거짓으로 본다
    expect(src.includes(g.line), g.line).toBe(true);
  });
});
