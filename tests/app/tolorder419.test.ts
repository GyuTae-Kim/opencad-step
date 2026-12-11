/**
 * 419차: 두 한계 단위가 다른 ± 공차(PLUS_MINUS_TOLERANCE → TOLERANCE_VALUE)의 「위 < 아래」(tolerance_value WR1 밖) 판단.
 * 고치기 전 코드는 단위를 보지 않고 수만 견주어, 실제로 위 > 아래인 「위 +0.001 in · 아래 +0.01 mm」(위 0.0254 mm)를 뒤집힌 공차로 보고
 * 빼서 「읽지 못해 뺀 부분」에 셌다(417차 판단 + 418차 한계마다 단위 붙임 사이의 빈틈).
 * 이제 두 한계 단위가 다르면 환산 없이 부호로만 판단한다 — 위 ≤ 0 ≤ 아래(하나는 엄격)는 어느 단위든 뒤집힘이라 옛 동작대로 빼고,
 * 부호가 같으면 견줄 수 없으므로 적힌 그대로(418차 꼴로 한계마다 단위) 보인다. 같은 단위는 417차대로 수로 견준다.
 * 490차: 두 한계 단위의 배율(SI 접두 · CONVERSION_BASED_UNIT conversion_factor)이 같은 바탕 단위로 구해지면 환산해 견준다 — 아래 KEEP의
 * 「위 +0.01 mm · 아래 +0.001 in」만 뺌으로 바뀌고 나머지 판정은 환산해도 같다(배율을 모르면 위 부호 길 그대로 — tests/app/specrule490.test.ts).
 * 함수 단위·작은 합성 입력(형상 없는 부품 하나에 의미 PMI만) — 로컬 2초 안.
 */
import { describe, expect, it } from 'vitest';
import { stepToScene } from '../../src/scene';
import { StepText } from '../stepText';

type U = 'mm' | 'inch' | 'um';

interface Case {
  what: string;
  /** 공칭 값(없으면 공칭 없음 — mm) */
  nominal?: string;
  hi: string;
  lo: string;
  hiUnit: U;
  loUnit: U;
  /** 보이는 값(공차를 빼면 공칭만) */
  value: string;
  lost: number;
}

function model(c: Case): { values: string[]; lost: number } {
  const w = new StepText();
  const ctx = w.context();
  const part = w.product('part', [w.ax2([0, 0, 0])], ctx, 'SHAPE_REPRESENTATION');
  const mm = w.raw(`(LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.,.METRE.))`);
  const units: Record<U, number> = {
    mm,
    inch: w.raw(`(CONVERSION_BASED_UNIT('INCH',#${w.add('LENGTH_MEASURE_WITH_UNIT', `LENGTH_MEASURE(25.4),#${mm}`)}) LENGTH_UNIT() NAMED_UNIT(*))`),
    um: w.raw(`(LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MICRO.,.METRE.))`),
  };
  const pds = w.add('PRODUCT_DEFINITION_SHAPE', `'','',#${part.pd}`);
  const sa = w.add('SHAPE_ASPECT', `'hole','',#${pds},.T.`);
  const ds = w.add('DIMENSIONAL_SIZE', `#${sa},'diameter'`);
  const items: number[] = [];
  if (c.nominal !== undefined)
    items.push(
      w.raw(`(${['LENGTH_MEASURE_WITH_UNIT()', 'MEASURE_REPRESENTATION_ITEM()', `MEASURE_WITH_UNIT(LENGTH_MEASURE(${c.nominal}),#${mm})`, `REPRESENTATION_ITEM('nominal value')`].sort().join(' ')})`),
    );
  const sdr = w.add('SHAPE_DIMENSION_REPRESENTATION', `'',(${items.map((i) => `#${i}`).join(',')}),#${ctx}`);
  w.add('DIMENSIONAL_CHARACTERISTIC_REPRESENTATION', `#${ds},#${sdr}`);
  const lim = (v: string, u: U) => w.add('LENGTH_MEASURE_WITH_UNIT', `LENGTH_MEASURE(${v}),#${units[u]}`);
  const lo = lim(c.lo, c.loUnit);
  const hi = lim(c.hi, c.hiUnit);
  w.add('PLUS_MINUS_TOLERANCE', `#${w.add('TOLERANCE_VALUE', `#${lo},#${hi}`)},#${ds}`);
  const s = stepToScene(w.bytes());
  const sem = (s.meta as { pmi?: { semantic: { value: string }[] } } | undefined)?.pmi?.semantic ?? [];
  const lost = Number(/읽지 못해 뺀 부분 (\d+)곳/.exec((s.warnings ?? []).join(' / '))?.[1] ?? 0);
  return { values: sem.map((x) => x.value), lost };
}

const NOM = '25.';

/** 단위가 다르고 부호가 같아 수만 견주면 뒤집혀 보이던 것 — 실제로는 위 > 아래(괄호 안 mm 환산은 근거일 뿐 화면은 적힌 그대로) */
const WRONG: Case[] = [
  { what: '위 +0.001 in(0.0254 mm) · 아래 +0.01 mm', nominal: NOM, hi: '0.001', lo: '0.01', hiUnit: 'inch', loUnit: 'mm', value: '25 mm +0.001 in/+0.01 mm', lost: 0 },
  { what: '위 +0.002 in(0.0508 mm) · 아래 +0.04 mm', nominal: NOM, hi: '0.002', lo: '0.04', hiUnit: 'inch', loUnit: 'mm', value: '25 mm +0.002 in/+0.04 mm', lost: 0 },
  { what: '위 -0.01 mm · 아래 -0.001 in(-0.0254 mm)', nominal: NOM, hi: '-0.01', lo: '-0.001', hiUnit: 'mm', loUnit: 'inch', value: '25 mm -0.01 mm/-0.001 in', lost: 0 },
  { what: '위 +0.01 mm(10 µm) · 아래 +5 µm', nominal: NOM, hi: '0.01', lo: '5.', hiUnit: 'mm', loUnit: 'um', value: '25 mm +0.01 mm/+5 µm', lost: 0 },
  { what: '공칭 없음 · 위 +0.001 in · 아래 +0.01 mm', hi: '0.001', lo: '0.01', hiUnit: 'inch', loUnit: 'mm', value: '+0.001 in/+0.01 mm', lost: 0 },
];

/** 고치기 전에도 같은 옛 동작 — 같은 단위 뒤집힘(417차)·부호로 뒤집힘이 확실한 것은 빼고 셈, 단위가 다른 정상 공차는 418차 꼴 */
const KEEP: Case[] = [
  { what: '같은 단위 위 +0.01 mm < 아래 +0.1 mm(417차 — 뺌)', nominal: NOM, hi: '0.01', lo: '0.1', hiUnit: 'mm', loUnit: 'mm', value: '25 mm', lost: 1 },
  { what: '단위 다름 · 위 음수 · 아래 양수(어느 단위든 뒤집힘 — 뺌)', nominal: NOM, hi: '-0.001', lo: '0.01', hiUnit: 'inch', loUnit: 'mm', value: '25 mm', lost: 1 },
  { what: '단위 다름 · 위 0 · 아래 양수(뒤집힘 — 뺌)', nominal: NOM, hi: '0.', lo: '0.01', hiUnit: 'inch', loUnit: 'mm', value: '25 mm', lost: 1 },
  { what: '단위 다름 · 위 양수 · 아래 음수(418차 꼴)', nominal: NOM, hi: '0.1', lo: '-0.001', hiUnit: 'mm', loUnit: 'inch', value: '25 mm +0.1 mm/-0.001 in', lost: 0 },
  { what: '단위 다름 · 부호 같고 수로도 위 > 아래(위 +0.1 mm · 아래 +0.001 in)', nominal: NOM, hi: '0.1', lo: '0.001', hiUnit: 'mm', loUnit: 'inch', value: '25 mm +0.1 mm/+0.001 in', lost: 0 },
  {
    // 490차: 전에는 환산 없이 견줄 수 없다며 적힌 그대로(「25 mm +0.01 mm/+0.001 in」) — 이제 conversion_factor로 환산해 위 < 아래(WR1 밖)라 뺀다
    what: '단위 다름 · 부호 같음 · 환산하면 위 < 아래(위 +0.01 mm · 아래 +0.001 in — 490차부터 환산해 뺌)',
    nominal: NOM,
    hi: '0.01',
    lo: '0.001',
    hiUnit: 'mm',
    loUnit: 'inch',
    value: '25 mm',
    lost: 1,
  },
];

describe('두 한계 단위가 다르고 부호가 같으면 수로 견주지 않고 적힌 그대로(419차)', () => {
  it.each(WRONG)('$what', (c) => {
    const r = model(c);
    expect(r.values).toEqual([c.value]);
    expect(r.lost).toBe(c.lost);
  });
});

describe('같은 단위 뒤집힘·부호로 확실한 뒤집힘은 빼고 셈, 단위가 다른 정상 공차는 418차 꼴(옛 동작 가드, 419차)', () => {
  it.each(KEEP)('$what', (c) => {
    const r = model(c);
    expect(r.values).toEqual([c.value]);
    expect(r.lost).toBe(c.lost);
  });
});
