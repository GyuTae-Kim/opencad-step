/**
 * 440차: 사상 항목(MAPPED_ITEM) 하나뿐인 표현에서 배치를 읽지 못하면 그 사상 항목은 빠지고 「읽지 못해 뺀 부분」에 세지만(403 · 406 · 439차),
 * 그물이 0이라 도는 홀로 있는 입체 길이 사상 원천 표현(REPRESENTATION_MAP이 가리키는 표현)의 입체를 행렬 없이 제 좌표로 그렸다.
 * 원천 형상은 사상으로만 놓이므로 그 자리는 429 ~ 431차 「원점 대체」 꼴과 같은 틀린 자리다.
 * 후: 홀로 있는 입체 길은 사상 원천 표현의 입체를 건너뛴다(431차 꼴 — 이미 있는 「읽지 못해 뺀 부분」에 셈 · 새 원문 0).
 * 모양 정의 표현으로도 쓰인 원천(제품 정의 모양에 바로 이은 표현 — 제자리로 쓰임)은 건너뛰지 않는다(대조).
 * 작은 합성 입력: 정육면체 하나(한 변 1 · AT 자리) — 로컬 2초 안.
 */
import { describe, expect, it } from 'vitest';
import { stepToScene } from '../../src/scene';
import { cube, StepText } from '../stepText';

type P = [number, number, number];
/** 원천 표현 안 정육면체 모서리 자리(원점이 아님 — 제 좌표로 그렸는지 보인다) */
const AT: P = [1, 2, 3];
/** 멀쩡한 사상 대상 배치의 자리 */
const TO: P = [10, 0, 0];
const PART1 = '읽지 못해 뺀 부분 1곳(형상·선·PMI·색·레이어·속성 — 읽다가 오류가 났거나 좌표가 잘못됨)';
const NOTHING = '그릴 형상을 찾지 못했다(B-rep·삼각형 형식 없음)';

/** 사상 항목의 배치: 대상·원천이 없는 개체를 가리킴(403차) · 대상이 축마다 배율 단순 꼴(439차 — 배치 못 읽음) · 멀쩡함 · 사상 항목 없음(쓰이지 않는 사상 원천) */
type Broken = 'target' | 'source' | 'nonuniform' | 'none' | 'unused';
/** 사상 항목을 든 표현: 제품의 모양 정의 표현 · 제품 구조 없는 표현 */
type Holder = 'product' | 'bare';
/** 원천 표현의 다른 쓰임: 없음 · 제품 정의 모양에 바로 이음 · 모양 정의 표현이지만 제품 고리를 못 읽음(398차) */
type Owner = 'none' | 'product' | 'unlinked';

interface Build {
  broken: Broken;
  holder: Holder;
  owner?: Owner;
  /** 원천 표현이 다시 멀쩡한 사상 항목 하나로 정육면체 표현을 놓는 두 단 사상 */
  nested?: boolean;
}

function mapped(b: Build): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const solid = cube(w, 1, AT).solid;
  let rep: number;
  if (b.owner === 'product') rep = w.product('a', [solid], ctx, 'SHAPE_REPRESENTATION').rep;
  else rep = w.add('SHAPE_REPRESENTATION', `'a',(#${solid}),#${ctx}`);
  if (b.owner === 'unlinked') w.add('SHAPE_DEFINITION_REPRESENTATION', `#99998,#${rep}`);
  if (b.nested) {
    const inner = w.add('MAPPED_ITEM', `'inner',#${w.add('REPRESENTATION_MAP', `#${w.ax2([0, 0, 0])},#${rep}`)},#${w.ax2([0, 0, 0])}`);
    rep = w.add('SHAPE_REPRESENTATION', `'mid',(#${inner}),#${ctx}`);
  }
  const source = b.broken === 'source' ? 99999 : w.ax2([0, 0, 0]);
  const map = w.add('REPRESENTATION_MAP', `#${source},#${rep}`);
  if (b.broken === 'unused') return w.bytes();
  const target =
    b.broken === 'target'
      ? 99999
      : b.broken === 'nonuniform'
        ? w.add(
            'CARTESIAN_TRANSFORMATION_OPERATOR_3D_NON_UNIFORM',
            `'','','',#${w.dir([1, 0, 0])},#${w.dir([0, 1, 0])},#${w.pt(TO)},2.,#${w.dir([0, 0, 1])},1.,0.5`,
          )
        : w.ax2(TO);
  const mi = w.add('MAPPED_ITEM', `'a',#${map},#${target}`);
  if (b.holder === 'product') w.product('m', [mi], ctx, 'SHAPE_REPRESENTATION');
  else w.add('SHAPE_REPRESENTATION', `'m',(#${mi}),#${ctx}`);
  return w.bytes();
}

interface Case {
  what: string;
  build: Build;
  meshes: number;
  warnings: string[];
  /** 그린 정육면체의 최소 모서리(그물 0이면 null) */
  at: P | null;
}

const BROKEN: Broken[] = ['target', 'source', 'nonuniform'];
const HOLDERS: Holder[] = ['product', 'bare'];

const SKIP_CASES: Case[] = [
  ...BROKEN.flatMap((broken) =>
    HOLDERS.map((holder) => ({
      what: `배치 못 읽음(${broken}) · 사상 항목 하나뿐인 표현(${holder}): 원천 입체를 제 좌표에 그리지 않는다`,
      build: { broken, holder },
      meshes: 0,
      warnings: [PART1, NOTHING],
      at: null,
    })),
  ),
  ...HOLDERS.map((holder) => ({
    what: `배치 못 읽음(target) · 두 단 사상(${holder}): 안쪽 원천 입체도 그리지 않는다`,
    build: { broken: 'target' as const, holder, nested: true },
    meshes: 0,
    warnings: [PART1, NOTHING],
    at: null,
  })),
];

const CONTRAST_CASES: Case[] = [
  ...HOLDERS.map((holder) => ({
    what: `대조 — 멀쩡한 사상(${holder}): 대상 배치 자리에 그린다`,
    build: { broken: 'none' as const, holder },
    meshes: 1,
    warnings: [],
    at: [AT[0] + TO[0], AT[1] + TO[1], AT[2] + TO[2]] as P,
  })),
  {
    what: '대조 — 원천이 제품 정의 모양에 바로 이은 표현: 그 제품 자리(제 좌표)에 그린다',
    build: { broken: 'target', holder: 'product', owner: 'product' },
    meshes: 1,
    warnings: [PART1],
    at: AT,
  },
  {
    what: '대조 — 원천이 제품 고리를 못 읽은 모양 정의 표현(398차): 홀로 있는 입체 길이 그대로 그린다',
    build: { broken: 'target', holder: 'bare', owner: 'unlinked' },
    meshes: 1,
    warnings: [PART1],
    at: AT,
  },
  {
    what: '대조 — 사상 항목이 가리키지 않는 사상 원천(쓰이지 않는 REPRESENTATION_MAP): 홀로 있는 입체 길이 그대로 그린다',
    build: { broken: 'unused', holder: 'bare' },
    meshes: 1,
    warnings: [],
    at: AT,
  },
];

const round = (p: readonly number[]): P => p.map((v) => Math.round(v * 1e6) / 1e6) as P;

/** 그물 수 · 알림 · 자리를 한 값으로 — 실패 때 실제 자리가 함께 보인다 */
function summary(bytes: Uint8Array): { meshes: number; warnings: string[]; at: P | null } {
  const s = stepToScene(bytes, { faceTable: false, props: false });
  return { meshes: s.meshes.length, warnings: s.warnings ?? [], at: s.meshes.length && s.bounds ? round(s.bounds.min) : null };
}

describe('사상 항목의 배치를 읽지 못하면 사상 원천 입체를 제 좌표에 그리지 않는다(440차)', () => {
  it.each(SKIP_CASES)('$what', (c) => {
    expect(summary(mapped(c.build))).toEqual({ meshes: c.meshes, warnings: c.warnings, at: c.at });
  });
});

describe('대조 — 멀쩡한 사상 · 제자리로도 쓰인 원천(440차)', () => {
  it.each(CONTRAST_CASES)('$what', (c) => {
    expect(summary(mapped(c.build))).toEqual({ meshes: c.meshes, warnings: c.warnings, at: c.at });
  });
});
