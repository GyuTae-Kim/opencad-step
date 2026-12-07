/**
 * 418차: 의미 PMI ± 공차(PLUS_MINUS_TOLERANCE → TOLERANCE_VALUE)의 한계 단위가 치수 값(공칭, 없으면 한계)의 단위와 다를 때 화면 글.
 * 고치기 전 코드는 공차 한계를 단위 없이 수만 보여(「25 mm +0.004/-0.002」), 인치·µm·rad 공차가 공칭 단위로 읽혔다.
 * 두 한계의 단위가 서로 다르면(ISO 10303-47 tolerance_value WR2 밖) 수만 같은 「+0.1 mm/-0.1 in」을 「±0.1」로 묶기도 했다.
 * 이제 단위가 다른 공차는 한계마다 단위를 붙인다(값은 파일에 적힌 그대로 — 단위 환산은 하지 않음).
 * 옛 동작 가드: 같은 단위(따로 적은 같은 mm 개체 포함)·견줄 치수 값이 없음·공칭 단위 없음·공차 단위 없음(`$`)은 수만.
 * 함수 단위·작은 합성 입력(형상 없는 부품 하나에 의미 PMI만) — 로컬 2초 안.
 */
import { describe, expect, it } from 'vitest';
import { stepToScene } from '../../src/scene';
import { StepText } from '../stepText';

type U = 'mm' | 'mm2' | 'inch' | 'um' | 'deg' | 'rad' | '$';

interface Opt {
  /** 각도 치수(ANGULAR_SIZE) — 없으면 길이 치수(DIMENSIONAL_SIZE) */
  angle?: boolean;
  /** 공칭 값 수(없으면 공칭 없음)와 단위(기본 mm) */
  nominal?: string;
  unit?: U;
  /** 치수 아래·위 한계 값(mm) */
  lower?: string;
  upper?: string;
  /** ± 공차 위·아래 한계 수와 단위 */
  hi: string;
  lo: string;
  hiUnit: U;
  loUnit: U;
}

interface Case {
  what: string;
  o: Opt;
  value: string;
}

function model(o: Opt): { values: string[]; lost: number } {
  const w = new StepText();
  const ctx = w.context();
  const part = w.product('part', [w.ax2([0, 0, 0])], ctx, 'SHAPE_REPRESENTATION');
  const mm = w.raw(`(LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.,.METRE.))`);
  const rad = w.raw(`(NAMED_UNIT(*) PLANE_ANGLE_UNIT() SI_UNIT($,.RADIAN.))`);
  const units: Record<Exclude<U, '$'>, number> = {
    mm,
    mm2: w.raw(`(LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.,.METRE.))`),
    inch: w.raw(`(CONVERSION_BASED_UNIT('INCH',#${w.add('LENGTH_MEASURE_WITH_UNIT', `LENGTH_MEASURE(25.4),#${mm}`)}) LENGTH_UNIT() NAMED_UNIT(*))`),
    um: w.raw(`(LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MICRO.,.METRE.))`),
    rad,
    deg: w.raw(`(CONVERSION_BASED_UNIT('DEGREE',#${w.add('PLANE_ANGLE_MEASURE_WITH_UNIT', `PLANE_ANGLE_MEASURE(0.0174532925),#${rad}`)}) NAMED_UNIT(*) PLANE_ANGLE_UNIT())`),
  };
  const ref = (u: U) => (u === '$' ? '$' : `#${units[u]}`);
  const M = o.angle ? 'PLANE_ANGLE_MEASURE' : 'LENGTH_MEASURE';
  const pds = w.add('PRODUCT_DEFINITION_SHAPE', `'','',#${part.pd}`);
  const sa = w.add('SHAPE_ASPECT', `'hole','',#${pds},.T.`);
  const item = (value: string, unit: U, name: string) =>
    w.raw(`(${[`${M}_WITH_UNIT()`, 'MEASURE_REPRESENTATION_ITEM()', `MEASURE_WITH_UNIT(${M}(${value}),${ref(unit)})`, `REPRESENTATION_ITEM('${name}')`].sort().join(' ')})`);
  const items: number[] = [];
  if (o.nominal !== undefined) items.push(item(o.nominal, o.unit ?? 'mm', 'nominal value'));
  if (o.lower !== undefined) items.push(item(o.lower, 'mm', 'lower limit'));
  if (o.upper !== undefined) items.push(item(o.upper, 'mm', 'upper limit'));
  const ds = o.angle ? w.add('ANGULAR_SIZE', `#${sa},'angle',.EQUAL.`) : w.add('DIMENSIONAL_SIZE', `#${sa},'diameter'`);
  const sdr = w.add('SHAPE_DIMENSION_REPRESENTATION', `'',(${items.map((i) => `#${i}`).join(',')}),#${ctx}`);
  w.add('DIMENSIONAL_CHARACTERISTIC_REPRESENTATION', `#${ds},#${sdr}`);
  const lim = (v: string, u: U) => w.add(`${M}_WITH_UNIT`, `${M}(${v}),${ref(u)}`);
  const lo = lim(o.lo, o.loUnit);
  const hi = lim(o.hi, o.hiUnit);
  w.add('PLUS_MINUS_TOLERANCE', `#${w.add('TOLERANCE_VALUE', `#${lo},#${hi}`)},#${ds}`);
  const s = stepToScene(w.bytes());
  const sem = (s.meta as { pmi?: { semantic: { value: string }[] } } | undefined)?.pmi?.semantic ?? [];
  const lost = Number(/읽지 못해 뺀 부분 (\d+)곳/.exec((s.warnings ?? []).join(' / '))?.[1] ?? 0);
  return { values: sem.map((x) => x.value), lost };
}

const NOM = '25.';

/** 고치기 전 코드로 돌려 모두 실패한 아홉(「전:」 글은 그때 시험 출력 그대로) */
const WRONG: Case[] = [
  { what: '공칭 mm · 공차 인치(전: 「25 mm +0.004/-0.002」 — 인치가 mm로 읽힘)', o: { nominal: NOM, hi: '0.004', lo: '-0.002', hiUnit: 'inch', loUnit: 'inch' }, value: '25 mm +0.004 in/-0.002 in' },
  { what: '공칭 mm · ± 대칭 인치(전: 「25 mm ±0.004」)', o: { nominal: NOM, hi: '0.004', lo: '-0.004', hiUnit: 'inch', loUnit: 'inch' }, value: '25 mm ±0.004 in' },
  { what: '공칭 mm · 공차 µm(전: 「25 mm +10/-5」)', o: { nominal: NOM, hi: '10.', lo: '-5.', hiUnit: 'um', loUnit: 'um' }, value: '25 mm +10 µm/-5 µm' },
  { what: '공칭 인치 · 공차 mm(전: 「1 in +0.1/-0.05」)', o: { nominal: '1.', unit: 'inch', hi: '0.1', lo: '-0.05', hiUnit: 'mm', loUnit: 'mm' }, value: '1 in +0.1 mm/-0.05 mm' },
  { what: '한계 mm · 공차 인치(전: 「24.9 mm ~ 25.1 mm +0.004/-0.002」)', o: { lower: '24.9', upper: '25.1', hi: '0.004', lo: '-0.002', hiUnit: 'inch', loUnit: 'inch' }, value: '24.9 mm ~ 25.1 mm +0.004 in/-0.002 in' },
  { what: '각도 ° · 공차 rad(전: 「30° +0.01/-0.005」)', o: { angle: true, nominal: '30.', unit: 'deg', hi: '0.01', lo: '-0.005', hiUnit: 'rad', loUnit: 'rad' }, value: '30° +0.01 rad/-0.005 rad' },
  { what: '두 한계 단위가 다름(WR2 밖 — 전: 「25 mm +0.1/-0.001」)', o: { nominal: NOM, hi: '0.1', lo: '-0.001', hiUnit: 'mm', loUnit: 'inch' }, value: '25 mm +0.1 mm/-0.001 in' },
  { what: '두 한계 단위가 다른데 수만 대칭(전: 「25 mm ±0.1」 — 아래는 인치)', o: { nominal: NOM, hi: '0.1', lo: '-0.1', hiUnit: 'mm', loUnit: 'inch' }, value: '25 mm +0.1 mm/-0.1 in' },
  { what: '공칭 없음 · 두 한계 단위가 다름(전: 「+0.1/-0.001」)', o: { hi: '0.1', lo: '-0.001', hiUnit: 'mm', loUnit: 'inch' }, value: '+0.1 mm/-0.001 in' },
];

/** 고치기 전에도 통과한 옛 동작 아홉 */
const KEEP: Case[] = [
  { what: '공칭 mm · 공차 mm', o: { nominal: NOM, hi: '0.1', lo: '-0.05', hiUnit: 'mm', loUnit: 'mm' }, value: '25 mm +0.1/-0.05' },
  { what: '± 대칭 mm', o: { nominal: NOM, hi: '0.1', lo: '-0.1', hiUnit: 'mm', loUnit: 'mm' }, value: '25 mm ±0.1' },
  { what: '따로 적은 같은 mm 개체', o: { nominal: NOM, hi: '0.1', lo: '-0.05', hiUnit: 'mm2', loUnit: 'mm2' }, value: '25 mm +0.1/-0.05' },
  { what: '공칭 인치 · 공차 인치', o: { nominal: '1.', unit: 'inch', hi: '0.004', lo: '-0.002', hiUnit: 'inch', loUnit: 'inch' }, value: '1 in +0.004/-0.002' },
  { what: '각도 ° · 공차 °', o: { angle: true, nominal: '30.', unit: 'deg', hi: '0.5', lo: '-0.25', hiUnit: 'deg', loUnit: 'deg' }, value: '30° +0.5/-0.25' },
  { what: '한계 mm · 공차 mm', o: { lower: '24.9', upper: '25.1', hi: '0.1', lo: '-0.05', hiUnit: 'mm', loUnit: 'mm' }, value: '24.9 mm ~ 25.1 mm +0.1/-0.05' },
  { what: '공칭 없음 · 공차 인치(견줄 치수 값 없음)', o: { hi: '0.004', lo: '-0.002', hiUnit: 'inch', loUnit: 'inch' }, value: '+0.004/-0.002' },
  { what: '공칭 단위 없음 `$` · 공차 mm', o: { nominal: NOM, unit: '$', hi: '0.1', lo: '-0.05', hiUnit: 'mm', loUnit: 'mm' }, value: '25 +0.1/-0.05' },
  { what: '공차 아래 단위 없음 `$`', o: { nominal: NOM, hi: '0.1', lo: '-0.05', hiUnit: 'mm', loUnit: '$' }, value: '25 mm +0.1/-0.05' },
];

describe('± 공차 한계 단위가 치수 값과 다르면 한계마다 단위를 붙임(418차)', () => {
  it.each(WRONG)('$what', ({ o, value }) => {
    const r = model(o);
    expect(r.values).toEqual([value]);
    expect(r.lost).toBe(0);
  });
});

describe('같은 단위·견줄 단위 없음은 수만(옛 동작 가드, 418차)', () => {
  it.each(KEEP)('$what', ({ o, value }) => {
    const r = model(o);
    expect(r.values).toEqual([value]);
    expect(r.lost).toBe(0);
  });
});
