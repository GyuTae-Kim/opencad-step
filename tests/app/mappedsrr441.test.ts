/**
 * 441차: 사상 원천 표현(REPRESENTATION_MAP이 가리키는 표현)이 형상을 같은 좌표로 이은 표현(SHAPE_REPRESENTATION_RELATIONSHIP — SRR)에 둔 꼴.
 * 제품 정의 쪽은 SRR로 이은 표현까지 따라가지만(repsOfPd), 사상 항목(MAPPED_ITEM)을 따라갈 때는 원천 표현 하나만 보아
 * 사상한 자리마다 형상이 빠졌다 — 그물이 0이면 구조 밖 형상 길이 이은 표현을 제 좌표에 한 번 그렸고(틀린 자리),
 * 다른 형상이 있으면 말없이 빠졌다.
 * 후: 사상 방문이 원천 표현에 SRR로 이은 표현도 같은 행렬로 따라간다(다른 제품의 표현은 넘지 않음 — repsOfPd 꼴).
 * 사상 배치를 읽지 못해 뺐으면(이미 있는 「읽지 못해 뺀 부분」에 셈) 이은 표현도 제 좌표에 그리지 않는다(440차 꼴).
 * 다른 제품 정의 모양에 바로 이은 형상 표현(제자리로 쓰임)과 쓰이지 않는 사상 원천은 그대로 그린다(대조).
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
const PART = (n: number): string => `읽지 못해 뺀 부분 ${n}곳(형상·선·PMI·색·레이어·속성 — 읽다가 오류가 났거나 좌표가 잘못됨)`;
const NOTHING = '그릴 형상을 찾지 못했다(B-rep·삼각형 형식 없음)';

interface Build {
  /** 사상 항목을 든 표현: 제품의 모양 정의 표현 · 제품 구조 없는 표현 */
  holder: 'product' | 'bare';
  /** SRR 인자 차례: 원천 표현이 먼저(ab) · 형상 표현이 먼저(ba) */
  order: 'ab' | 'ba';
  /** 원천과 형상 표현 사이에 빈 표현 하나를 둔 두 걸음 이음 */
  chain?: boolean;
  /** 사상 대상 배치: 모두 멀쩡함 · 첫째만 못 읽음 · 모두 못 읽음 */
  broken?: 'none' | 'one' | 'all';
  /** 다른 제품의 정육면체(그물이 0이 아니어서 구조 밖 형상 길이 돌지 않음) */
  other?: boolean;
  /** 형상 표현이 다른 제품 정의 모양에 바로 이은 표현(제자리로 쓰임) */
  shapeOwned?: boolean;
  /** 원천 표현이 제품 정의 모양 표현(그 제품을 잇는 쓰임 NAUO 없음 — 뿌리로도 그려짐) */
  sourceOwned?: boolean;
  /** 형상 표현이 원천을 다시 사상하는 고리(깨진 파일) */
  loop?: boolean;
  /** 사상 항목 없음 — 쓰이지 않는 사상 원천 */
  unused?: boolean;
}

function mapped(b: Build): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  if (b.other) w.product('o', [cube(w, 1, OTHER).solid], ctx);
  const solid = cube(w, 1, AT).solid;
  const shapeItems = [solid];
  const src = b.sourceOwned ? w.product('a', [], ctx, 'SHAPE_REPRESENTATION').rep : w.add('SHAPE_REPRESENTATION', `'a',(#${w.ax2([0, 0, 0])}),#${ctx}`);
  const map = w.add('REPRESENTATION_MAP', `#${w.ax2([0, 0, 0])},#${src}`);
  if (b.loop) shapeItems.push(w.add('MAPPED_ITEM', `'loop',#${map},#${w.ax2([0, 0, 100])}`));
  const shape = b.shapeOwned
    ? w.product('b', shapeItems, ctx).rep
    : w.add('ADVANCED_BREP_SHAPE_REPRESENTATION', `'b',(${shapeItems.map((x) => `#${x}`).join(',')}),#${ctx}`);
  const link = (x: number, y: number) => w.add('SHAPE_REPRESENTATION_RELATIONSHIP', `'','',#${x},#${y}`);
  const pairs: [number, number][] = [];
  if (b.chain) {
    const mid = w.add('SHAPE_REPRESENTATION', `'mid',(#${w.ax2([0, 0, 0])}),#${ctx}`);
    pairs.push([src, mid], [mid, shape]);
  } else pairs.push([src, shape]);
  for (const [x, y] of pairs) {
    if (b.order === 'ab') link(x, y);
    else link(y, x);
  }
  if (b.unused) return w.bytes();
  const items = TARGETS.map((to, i) => {
    const target = b.broken === 'all' || (b.broken === 'one' && i === 0) ? 99999 : w.ax2(to);
    return w.add('MAPPED_ITEM', `'m${i}',#${map},#${target}`);
  });
  if (b.holder === 'product') w.product('m', items, ctx, 'SHAPE_REPRESENTATION');
  else w.add('SHAPE_REPRESENTATION', `'m',(${items.map((x) => `#${x}`).join(',')}),#${ctx}`);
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
const HOLDERS = ['product', 'bare'] as const;
const ORDERS = ['ab', 'ba'] as const;

const FOLLOW_CASES: Case[] = [
  ...HOLDERS.flatMap((holder) =>
    ORDERS.map((order) => ({
      what: `원천이 SRR(${order})로 형상 표현을 이음 · 사상 항목 든 표현(${holder}): 두 사상 자리에 그린다`,
      build: { holder, order },
      warnings: [],
      at: MAPPED_AT,
    })),
  ),
  ...ORDERS.map((order) => ({
    what: `두 걸음 이음(${order} — 사이에 빈 표현): 두 사상 자리에 그린다`,
    build: { holder: 'product' as const, order, chain: true },
    warnings: [],
    at: MAPPED_AT,
  })),
  {
    what: '다른 제품의 형상이 있음(구조 밖 형상 길이 돌지 않음): 말없이 빠지지 않고 두 사상 자리에 그린다',
    build: { holder: 'product', order: 'ab', other: true },
    warnings: [],
    at: [OTHER, ...MAPPED_AT].sort(byPlace),
  },
  {
    what: '원천이 제품 정의 모양 표현(쓰임 없음 — 뿌리로도 그려짐): 사상 자리에도 그 제품의 이은 표현을 그린다',
    build: { holder: 'product', order: 'ab', sourceOwned: true },
    warnings: [],
    at: [AT, ...MAPPED_AT].sort(byPlace),
  },
  {
    what: '형상 표현이 원천을 다시 사상하는 고리(깨진 파일): 사상 자리마다 한 번 그리고 고리는 끊는다',
    build: { holder: 'product', order: 'ab', loop: true },
    warnings: [],
    at: MAPPED_AT,
  },
];

const SKIP_CASES: Case[] = [
  {
    what: '사상 배치 하나를 못 읽음: 읽은 자리에만 그리고 제 좌표에 그리지 않는다',
    build: { holder: 'product', order: 'ab', broken: 'one' },
    warnings: [PART(1)],
    at: [add(AT, TARGETS[1]!)],
  },
  ...HOLDERS.map((holder) => ({
    what: `사상 배치를 모두 못 읽음(${holder}): 이은 형상 표현을 제 좌표에 그리지 않는다(440차 꼴)`,
    build: { holder, order: 'ab' as const, broken: 'all' as const },
    warnings: [PART(2), NOTHING],
    at: [],
  })),
  {
    what: '사상 배치를 모두 못 읽음 · 두 걸음 이음: 끝 형상 표현도 제 좌표에 그리지 않는다',
    build: { holder: 'bare', order: 'ba', chain: true, broken: 'all' },
    warnings: [PART(2), NOTHING],
    at: [],
  },
];

const CONTRAST_CASES: Case[] = [
  {
    what: '대조 — 형상 표현이 다른 제품 정의 모양에 바로 이은 표현: 그 제품 자리에만 그린다(다른 제품의 표현은 넘지 않음)',
    build: { holder: 'product', order: 'ab', shapeOwned: true },
    warnings: [],
    at: [AT],
  },
  {
    what: '대조 — 사상 항목이 가리키지 않는 사상 원천(쓰이지 않는 REPRESENTATION_MAP): 이은 형상 표현을 그대로 그린다',
    build: { holder: 'bare', order: 'ab', unused: true },
    warnings: [],
    at: [AT],
  },
];

/** 440차 위험 셈: 서로 사상하는 두 표현(A가 B를, B가 A를 — 깨진 파일)을 아무 표현도 들지 않을 때 */
const CYCLE_CASES = [{ what: '서로 사상하는 두 표현 · 드는 표현 없음: 둘 다 건너뜀(그물 0 · 「찾지 못했다」만)', warnings: [NOTHING], at: [] as P[] }];

function cycle(): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const a = cube(w, 1, AT).solid;
  const b = cube(w, 1, add(AT, TARGETS[0]!)).solid;
  const ta = w.ax2(TARGETS[1]!);
  const tb = w.ax2(TARGETS[1]!);
  const oa = w.ax2([0, 0, 0]);
  const ob = w.ax2([0, 0, 0]);
  // 앞으로 붙을 번호(StepText는 1씩 늘림): 표현 둘 → 사상 원천 둘 → 사상 항목 둘(A 안 항목은 B를, B 안 항목은 A를 사상)
  const ids = { ra: ob + 1, rb: ob + 2, ma: ob + 3, mb: ob + 4, ab: ob + 5, ba: ob + 6 };
  const got = [
    w.add('SHAPE_REPRESENTATION', `'a',(#${a},#${ids.ab}),#${ctx}`),
    w.add('SHAPE_REPRESENTATION', `'b',(#${b},#${ids.ba}),#${ctx}`),
    w.add('REPRESENTATION_MAP', `#${oa},#${ids.ra}`),
    w.add('REPRESENTATION_MAP', `#${ob},#${ids.rb}`),
    w.add('MAPPED_ITEM', `'ab',#${ids.mb},#${ta}`),
    w.add('MAPPED_ITEM', `'ba',#${ids.ma},#${tb}`),
  ];
  expect(got).toEqual(Object.values(ids));
  return w.bytes();
}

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

describe('사상 원천이 SRR로 이은 형상 표현을 사상 자리마다 그린다(441차)', () => {
  it.each(FOLLOW_CASES)('$what', (c) => {
    expect(summary(mapped(c.build))).toEqual({ warnings: c.warnings, at: c.at });
  });
});

describe('사상 배치를 읽지 못하면 이은 형상 표현을 제 좌표에 그리지 않는다(441차)', () => {
  it.each(SKIP_CASES)('$what', (c) => {
    expect(summary(mapped(c.build))).toEqual({ warnings: c.warnings, at: c.at });
  });
});

describe('대조 — 제자리로 쓰인 형상 표현 · 쓰이지 않는 사상 원천(441차)', () => {
  it.each(CONTRAST_CASES)('$what', (c) => {
    expect(summary(mapped(c.build))).toEqual({ warnings: c.warnings, at: c.at });
  });
});

describe('440차 위험 셈 — 서로 사상하는 고리(441차)', () => {
  it.each(CYCLE_CASES)('$what', (c) => {
    expect(summary(cycle())).toEqual({ warnings: c.warnings, at: c.at });
  });
});
