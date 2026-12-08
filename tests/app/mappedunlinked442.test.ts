/**
 * 442차: 사상 원천 표현(REPRESENTATION_MAP이 가리키는 표현)에 같은 좌표로 이은 표현(SHAPE_REPRESENTATION_RELATIONSHIP — SRR)이
 * 제품 고리(제품 정의 모양 · 그 정의)를 읽지 못한 모양 정의 표현(398차)일 때 — 441차 위험 둘째.
 * 441차 사상 방문(`linkedReps`)은 읽은 제품의 표현만 넘지 않아 이 표현도 사상 자리마다 놓는다. 그런데 사상으로만 놓이는 표현 셈(440 · 441차)은
 * 모양 정의 표현이라 이 표현을 빼므로, 제품 구조 없이 그물이 0일 때 구조 밖 형상 길이 개체 번호 차례로 돌다 이 표현이 사상 항목을 든 표현보다
 * 앞에 적혔으면 제 좌표에 한 번 그리고 뒤에서 사상 자리에 또 그렸다(뒤에 적혔으면 사상 자리에만) — 같은 구조가 번호 차례에 따라 다른 그림.
 * 후: 그런 표현은 구조 밖 형상 길의 끝으로 미루어, 사상 방문이 놓지 않았을 때만 제 좌표에 그린다(사상 배치를 모두 못 읽은 꼴은 440차 판단대로 제 좌표).
 * 작은 합성 입력: 정육면체 하나(한 변 1 · AT 자리) — 로컬 2초 안.
 */
import type { Mesh3d } from 'opencad-viewer3d/types';
import { describe, expect, it } from 'vitest';
import { stepToScene } from '../../src/scene';
import { cube, StepText } from '../stepText';

type P = [number, number, number];
/** 형상 표현 안 정육면체 모서리 자리(원점이 아님 — 제 좌표로 그렸는지 보인다) */
const AT: P = [1, 2, 3];
/** 사상 대상 배치 둘의 자리 */
const TARGETS: P[] = [
  [10, 0, 0],
  [0, 20, 0],
];
/** 다른 제품의 정육면체 자리 */
const OTHER: P = [-10, -10, -10];
/** 파일에 없는 개체 번호 — 제품 정의 모양 · 그 정의 · 사상 대상 배치를 끊는다 */
const MISSING_PDS = 99999;
const MISSING_DEF = 99998;
const MISSING_TARGET = 99997;
const PART = (n: number): string => `읽지 못해 뺀 부분 ${n}곳(형상·선·PMI·색·레이어·속성 — 읽다가 오류가 났거나 좌표가 잘못됨)`;

interface Build {
  /** 사상 항목을 든 표현: 제품의 모양 정의 표현 · 제품 구조 없는 표현 */
  holder: 'product' | 'bare';
  /** 형상 표현: 제품 정의 모양이 끊긴 모양 정의 표현(nopds) · 제품 정의 모양의 정의가 끊김(nodef) · 읽히는 제품의 모양 정의 표현(owned — 441차 대조) */
  shape: 'nopds' | 'nodef' | 'owned';
  /** 형상 표현이 사상 항목 든 표현보다 먼저 적힘(개체 번호가 작음) · 나중에 적힘 */
  first: 'shape' | 'holder';
  /** SRR 인자 차례: 원천 표현이 먼저(ab) · 형상 표현이 먼저(ba) */
  order?: 'ab' | 'ba';
  /** 사상 대상 배치: 모두 멀쩡함 · 첫째만 못 읽음 · 모두 못 읽음 */
  broken?: 'none' | 'one' | 'all';
  /** 다른 제품의 정육면체 */
  other?: boolean;
  /** 형상 표현을 바로 사상(원천 = 형상 표현, SRR 없음) */
  direct?: boolean;
}

function mapped(b: Build): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  if (b.other) w.product('o', [cube(w, 1, OTHER).solid], ctx);
  const solid = cube(w, 1, AT).solid;
  let shape = 0;
  const makeShape = (): void => {
    if (b.shape === 'owned') {
      shape = w.product('b', [solid], ctx).rep;
      return;
    }
    shape = w.add('ADVANCED_BREP_SHAPE_REPRESENTATION', `'b',(#${solid}),#${ctx}`);
    const pds = b.shape === 'nopds' ? MISSING_PDS : w.add('PRODUCT_DEFINITION_SHAPE', `'','',#${MISSING_DEF}`);
    w.add('SHAPE_DEFINITION_REPRESENTATION', `#${pds},#${shape}`);
  };
  if (b.first === 'shape') makeShape();
  const src = b.direct ? shape : w.add('SHAPE_REPRESENTATION', `'a',(#${w.ax2([0, 0, 0])}),#${ctx}`);
  const map = w.add('REPRESENTATION_MAP', `#${w.ax2([0, 0, 0])},#${src}`);
  const items = TARGETS.map((to, i) => {
    const target = b.broken === 'all' || (b.broken === 'one' && i === 0) ? MISSING_TARGET : w.ax2(to);
    return w.add('MAPPED_ITEM', `'m${i}',#${map},#${target}`);
  });
  if (b.holder === 'product') w.product('m', items, ctx, 'SHAPE_REPRESENTATION');
  else w.add('SHAPE_REPRESENTATION', `'m',(${items.map((x) => `#${x}`).join(',')}),#${ctx}`);
  if (b.first === 'holder') makeShape();
  if (!b.direct) {
    const [x, y] = b.order === 'ba' ? [shape, src] : [src, shape];
    w.add('SHAPE_REPRESENTATION_RELATIONSHIP', `'','',#${x},#${y}`);
  }
  return w.bytes();
}

interface Case {
  what: string;
  build: Build;
  warnings: string[];
  /** 그린 정육면체마다 최소 모서리(차례대로 줄 세움) */
  at: P[];
}

const add = (a: P, b: P): P => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const byPlace = (a: P, b: P): number => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
/** 두 사상 자리의 정육면체 */
const MAPPED_AT: P[] = TARGETS.map((to) => add(AT, to)).sort(byPlace);
const UNLINKED = ['nopds', 'nodef'] as const;
const FIRSTS = ['shape', 'holder'] as const;

const FOLLOW_CASES: Case[] = [
  ...UNLINKED.map((shape) => ({
    what: `제품 표현이 사상 항목을 듦 · 형상 표현(${shape}): 두 사상 자리에 그린다`,
    build: { holder: 'product' as const, shape, first: 'shape' as const },
    warnings: [],
    at: MAPPED_AT,
  })),
  ...UNLINKED.flatMap((shape) =>
    FIRSTS.map((first) => ({
      what: `구조 없는 표현이 사상 항목을 듦 · 형상 표현(${shape}) · 먼저 적힌 쪽(${first}): 번호 차례와 상관없이 두 사상 자리에만 그린다`,
      build: { holder: 'bare' as const, shape, first },
      warnings: [],
      at: MAPPED_AT,
    })),
  ),
  {
    what: '구조 없는 표현 · SRR 인자 차례(ba) · 형상 표현이 먼저 적힘: 두 사상 자리에만 그린다',
    build: { holder: 'bare', shape: 'nopds', first: 'shape', order: 'ba' },
    warnings: [],
    at: MAPPED_AT,
  },
  ...FIRSTS.map((first) => ({
    what: `구조 없는 표현 · 사상 배치 하나를 못 읽음 · 먼저 적힌 쪽(${first}): 읽은 자리에만 그린다`,
    build: { holder: 'bare' as const, shape: 'nopds' as const, first, broken: 'one' as const },
    warnings: [PART(1)],
    at: [add(AT, TARGETS[1]!)],
  })),
];

const KEEP_CASES: Case[] = [
  ...FIRSTS.map((first) => ({
    what: `구조 없는 표현 · 사상 배치를 모두 못 읽음 · 먼저 적힌 쪽(${first}): 제 좌표에 한 번 그린다(440차 판단 — 모양 정의 표현은 제자리로 쓰임)`,
    build: { holder: 'bare' as const, shape: 'nopds' as const, first, broken: 'all' as const },
    warnings: [PART(2)],
    at: [AT],
  })),
  {
    what: '제품 표현 · 사상 배치를 모두 못 읽음(nodef): 제 좌표에 한 번 그린다(440차 판단)',
    build: { holder: 'product', shape: 'nodef', first: 'shape', broken: 'all' },
    warnings: [PART(2)],
    at: [AT],
  },
];

const CONTRAST_CASES: Case[] = [
  {
    what: '대조 — 제품 고리를 못 읽은 모양 정의 표현을 바로 사상(SRR 없음): 두 사상 자리에만 그린다',
    build: { holder: 'bare', shape: 'nopds', first: 'shape', direct: true },
    warnings: [],
    at: MAPPED_AT,
  },
  {
    what: '대조 — 다른 제품의 형상이 있음: 두 사상 자리에 그리고 읽지 못해 뺀 부분으로 세지 않는다',
    build: { holder: 'product', shape: 'nopds', first: 'shape', other: true },
    warnings: [],
    at: [OTHER, ...MAPPED_AT].sort(byPlace),
  },
  {
    what: '대조 — 형상 표현이 읽히는 제품의 모양 정의 표현(441차): 그 제품 자리에만 그린다',
    build: { holder: 'product', shape: 'owned', first: 'shape' },
    warnings: [],
    at: [AT],
  },
];

const round = (v: number): number => Math.round(v * 1e6) / 1e6;

/** 그물의 최소 모서리(세계 자리) */
function minCorner(m: Mesh3d): P {
  const o = m.origin ?? [0, 0, 0];
  const M = m.matrix;
  const lo: P = [Infinity, Infinity, Infinity];
  for (let i = 0; i < m.positions.length / 3; i++) {
    const x = m.positions[i * 3]! + o[0]!;
    const y = m.positions[i * 3 + 1]! + o[1]!;
    const z = m.positions[i * 3 + 2]! + o[2]!;
    const p: P = M ? [M[0]! * x + M[4]! * y + M[8]! * z + M[12]!, M[1]! * x + M[5]! * y + M[9]! * z + M[13]!, M[2]! * x + M[6]! * y + M[10]! * z + M[14]!] : [x, y, z];
    for (let k = 0; k < 3; k++) lo[k] = Math.min(lo[k]!, p[k]!);
  }
  return lo.map(round) as P;
}

/** 알림 · 그린 자리를 한 값으로 — 실패 때 실제 자리가 함께 보인다 */
function summary(bytes: Uint8Array): { warnings: string[]; at: P[] } {
  const s = stepToScene(bytes, { faceTable: false, props: false });
  return { warnings: s.warnings ?? [], at: s.meshes.map(minCorner).sort(byPlace) };
}

describe('제품 고리를 못 읽은 이은 표현 — 사상 자리에만, 번호 차례와 상관없이(442차)', () => {
  it.each(FOLLOW_CASES)('$what', (c) => {
    expect(summary(mapped(c.build))).toEqual({ warnings: c.warnings, at: c.at });
  });
});

describe('사상 배치를 모두 못 읽으면 제 좌표에 한 번(440차 판단 그대로 — 442차)', () => {
  it.each(KEEP_CASES)('$what', (c) => {
    expect(summary(mapped(c.build))).toEqual({ warnings: c.warnings, at: c.at });
  });
});

describe('대조 — 바로 사상 · 다른 제품 형상 · 읽히는 제품(442차)', () => {
  it.each(CONTRAST_CASES)('$what', (c) => {
    expect(summary(mapped(c.build))).toEqual({ warnings: c.warnings, at: c.at });
  });
});
