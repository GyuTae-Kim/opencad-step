/**
 * 417차: 의미 PMI 값이 규격 밖일 때(ISO 10303-47 tolerance_value WR1 위 > 아래 · geometric_tolerance WR1 크기 ≥ 0 ·
 * 측정값은 유한 REAL — Part 21 `1.E400`은 Infinity, `$`는 값 없음).
 * 고치기 전 코드로 돌린 첫 셈: PMI 경고 0인 채로 화면 글이 「25 mm -0.05/+0.1」(위·아래 뒤집힌 공차), 「-0.05 mm」(음수 기하 공차 크기),
 * 「? mm」·「+0.1/?」·「24.9 mm ~ ? mm」·「?°」(수 아닌 값 6경우)였다 — 「NaN」·「Infinity」 글은 없었다(fmt가 「?」로).
 * 이제 그 값만 빼고(행·이름은 둠) 「읽지 못해 뺀 부분」에 센다. 수 아닌 한계 하나가 있으면 남은 한계가 공칭 값처럼 보이지 않게 한계 둘 다 뺀다.
 * 옛 동작 가드: 음수 공칭·음수 각도·단위 없음·뒤집힌 한계(WHERE 없음)는 적힌 그대로(단위가 다른 공차 한계는 418차부터 한계마다 단위).
 * 489차: 위 = 아래 공차(폭 0 — 「+0.1/+0.1」·「0/0」)는 WR1이 엄밀히 큼(`ubvc > lbvc`)이라 가드에서 규격 밖 표로 옮김(tests/app/wrbound489.test.ts).
 * 함수 단위·작은 합성 입력(형상 없는 부품 하나에 의미 PMI만) — 로컬 2초 안.
 */
import { describe, expect, it } from 'vitest';
import { stepToScene } from '../../src/scene';
import { StepText } from '../stepText';

interface Opt {
  /** 공칭 값 MEASURE_WITH_UNIT 첫 인자(그대로) */
  nominal?: string;
  /** 공칭 단위: 'mm'(기본)·'$' */
  unit?: string;
  /** ± 공차 아래·위 한계 수 */
  lo?: string;
  hi?: string;
  /** 아래 한계 단위: 'mm'(기본)·'inch'·'$' */
  loUnit?: string;
  /** 치수 아래·위 한계 값(이름 'lower limit'·'upper limit') */
  lower?: string;
  upper?: string;
  /** 평면도 공차 크기 수(`$`면 크기 없음) */
  gt?: string;
  /** 각도 치수 값(도) */
  angle?: string;
}

interface Out {
  values: string[];
  warn: string;
}

function model(o: Opt): Out {
  const w = new StepText();
  const ctx = w.context();
  const part = w.product('part', [w.ax2([0, 0, 0])], ctx, 'SHAPE_REPRESENTATION');
  const mm = w.raw(`(LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.,.METRE.))`);
  const inch = w.raw(`(CONVERSION_BASED_UNIT('INCH',#${w.add('LENGTH_MEASURE_WITH_UNIT', `LENGTH_MEASURE(25.4),#${mm}`)}) LENGTH_UNIT() NAMED_UNIT(*))`);
  const rad = w.raw(`(NAMED_UNIT(*) PLANE_ANGLE_UNIT() SI_UNIT($,.RADIAN.))`);
  const deg = w.raw(`(CONVERSION_BASED_UNIT('DEGREE',#${w.add('PLANE_ANGLE_MEASURE_WITH_UNIT', `PLANE_ANGLE_MEASURE(0.0174532925),#${rad}`)}) NAMED_UNIT(*) PLANE_ANGLE_UNIT())`);
  const u = (s: string | undefined) => (s === '$' ? '$' : s === 'inch' ? `#${inch}` : `#${mm}`);
  const pds = w.add('PRODUCT_DEFINITION_SHAPE', `'','',#${part.pd}`);
  const sa = w.add('SHAPE_ASPECT', `'hole','',#${pds},.T.`);
  const item = (value: string, unit: string, name: string) =>
    w.raw(`(LENGTH_MEASURE_WITH_UNIT() MEASURE_REPRESENTATION_ITEM() MEASURE_WITH_UNIT(${value},${unit}) REPRESENTATION_ITEM('${name}'))`);
  const items: number[] = [];
  if (o.nominal !== undefined) items.push(item(o.nominal, u(o.unit), 'nominal value'));
  if (o.lower !== undefined) items.push(item(`LENGTH_MEASURE(${o.lower})`, `#${mm}`, 'lower limit'));
  if (o.upper !== undefined) items.push(item(`LENGTH_MEASURE(${o.upper})`, `#${mm}`, 'upper limit'));
  if (items.length || o.lo !== undefined) {
    const ds = w.add('DIMENSIONAL_SIZE', `#${sa},'diameter'`);
    const sdr = w.add('SHAPE_DIMENSION_REPRESENTATION', `'',(${items.map((i) => `#${i}`).join(',')}),#${ctx}`);
    w.add('DIMENSIONAL_CHARACTERISTIC_REPRESENTATION', `#${ds},#${sdr}`);
    if (o.lo !== undefined && o.hi !== undefined) {
      const lo = w.add('LENGTH_MEASURE_WITH_UNIT', `LENGTH_MEASURE(${o.lo}),${u(o.loUnit)}`);
      const hi = w.add('LENGTH_MEASURE_WITH_UNIT', `LENGTH_MEASURE(${o.hi}),#${mm}`);
      w.add('PLUS_MINUS_TOLERANCE', `#${w.add('TOLERANCE_VALUE', `#${lo},#${hi}`)},#${ds}`);
    }
  }
  if (o.gt !== undefined) {
    const mag = o.gt === '$' ? '$' : `#${w.add('LENGTH_MEASURE_WITH_UNIT', `LENGTH_MEASURE(${o.gt}),#${mm}`)}`;
    w.add('FLATNESS_TOLERANCE', `'flat','',${mag},#${sa}`);
  }
  if (o.angle !== undefined) {
    const as = w.add('ANGULAR_SIZE', `#${sa},'angle',.EQUAL.`);
    const av = w.raw(`(MEASURE_REPRESENTATION_ITEM() MEASURE_WITH_UNIT(PLANE_ANGLE_MEASURE(${o.angle}),#${deg}) PLANE_ANGLE_MEASURE_WITH_UNIT() REPRESENTATION_ITEM('nominal value'))`);
    w.add('DIMENSIONAL_CHARACTERISTIC_REPRESENTATION', `#${as},#${w.add('SHAPE_DIMENSION_REPRESENTATION', `'',(#${av}),#${ctx}`)}`);
  }
  const s = stepToScene(w.bytes());
  const sem = (s.meta as { pmi?: { semantic: { name: string; value: string }[] } } | undefined)?.pmi?.semantic ?? [];
  return { values: sem.map((x) => `${x.name}=${x.value}`), warn: (s.warnings ?? []).join(' / ') };
}

const NOM = 'LENGTH_MEASURE(25.)';
/** 「읽지 못해 뺀 부분 N곳」의 N(없으면 0) */
const lost = (o: Out): number => Number(/읽지 못해 뺀 부분 (\d+)곳/.exec(o.warn)?.[1] ?? 0);

describe('규격 밖 PMI 값은 그 값만 빼고 「읽지 못해 뺀 부분」에 셈(417차)', () => {
  it.each<{ what: string; o: Opt; values: string[] }>([
    { what: '± 공차 위 < 아래(WR1 밖 — 전: 「25 mm -0.05/+0.1」)', o: { nominal: NOM, lo: '0.1', hi: '-0.05' }, values: ['diameter=25 mm'] },
    { what: '± 공차 아래 -1E400(전: 「+0.1/?」)', o: { nominal: NOM, lo: '-1.E400', hi: '0.1' }, values: ['diameter=25 mm'] },
    { what: '공칭 1E400(전: 「? mm」)', o: { nominal: 'LENGTH_MEASURE(1.E400)' }, values: ['diameter='] },
    { what: '공칭 값 `$`(전: 「? mm」)', o: { nominal: '$' }, values: ['diameter='] },
    { what: '위 한계 1E400 — 한계 둘 다 뺌(전: 「24.9 mm ~ ? mm」)', o: { lower: '24.9', upper: '1.E400' }, values: ['diameter='] },
    { what: '기하 공차 크기 음수(WR1 밖 — 전: 「-0.05 mm」)', o: { gt: '-0.05' }, values: ['flat='] },
    { what: '기하 공차 크기 1E400(전: 「? mm」)', o: { gt: '1.E400' }, values: ['flat='] },
    { what: '각도 1E400(전: 「?°」)', o: { angle: '1.E400' }, values: ['angle='] },
    { what: '± 공차 위 = 아래(WR1 엄밀히 밖 — 489차; 전: 「25 mm +0.1/+0.1」)', o: { nominal: NOM, lo: '0.1', hi: '0.1' }, values: ['diameter=25 mm'] },
    { what: '± 공차 둘 다 0(WR1 엄밀히 밖 — 489차; 전: 「25 mm 0/0」)', o: { nominal: NOM, lo: '0.', hi: '0.' }, values: ['diameter=25 mm'] },
  ])('$what → 1곳', ({ o, values }) => {
    const r = model(o);
    expect(r.values).toEqual(values);
    expect(lost(r)).toBe(1);
    expect(r.warn).toContain('읽지 못해 뺀 부분 1곳(형상·선·PMI·');
  });

  it('한 치수에 수 아닌 공칭과 뒤집힌 공차가 함께면 2곳 · 공차 한계는 둘이어도 공차 하나로 1곳', () => {
    expect(lost(model({ nominal: 'LENGTH_MEASURE(1.E400)', lo: '0.1', hi: '-0.05' }))).toBe(2);
    expect(lost(model({ nominal: NOM, lo: '-1.E400', hi: '1.E400' }))).toBe(1);
    expect(lost(model({ lower: '1.E400', upper: '-1.E400' }))).toBe(2);
  });
});

describe('규격 안 값과 옛 동작은 그대로(가드, 417차)', () => {
  it.each<{ what: string; o: Opt; values: string[] }>([
    { what: '공칭 + 공차', o: { nominal: NOM, lo: '-0.05', hi: '0.1' }, values: ['diameter=25 mm +0.1/-0.05'] },
    { what: '± 대칭', o: { nominal: NOM, lo: '-0.1', hi: '0.1' }, values: ['diameter=25 mm ±0.1'] },
    // 418차부터 두 한계 단위가 다르면(WR2 밖) 한계마다 단위를 붙인다(전: 「25 mm +0.1/-0.001」 — tests/app/tolunit418.test.ts)
    { what: '공차 한계 단위가 다름(418차 — 한계마다 단위)', o: { nominal: NOM, lo: '-0.001', hi: '0.1', loUnit: 'inch' }, values: ['diameter=25 mm +0.1 mm/-0.001 in'] },
    { what: '공칭 음수(length_measure 부호 규칙 없음)', o: { nominal: 'LENGTH_MEASURE(-25.)' }, values: ['diameter=-25 mm'] },
    { what: '공칭 단위 없음', o: { nominal: NOM, unit: '$' }, values: ['diameter=25'] },
    { what: '한계', o: { lower: '24.9', upper: '25.1' }, values: ['diameter=24.9 mm ~ 25.1 mm'] },
    { what: '한계 뒤집힘(WHERE 없음 — 적힌 그대로)', o: { lower: '25.1', upper: '24.9' }, values: ['diameter=25.1 mm ~ 24.9 mm'] },
    { what: '기하 공차 크기 0', o: { gt: '0.' }, values: ['flat=0 mm'] },
    { what: '기하 공차 크기 없음 `$`', o: { gt: '$' }, values: ['flat='] },
    { what: '각도', o: { angle: '30.' }, values: ['angle=30°'] },
    { what: '각도 음수(plane_angle_measure 부호 규칙 없음)', o: { angle: '-30.' }, values: ['angle=-30°'] },
  ])('$what: 경고 0', ({ o, values }) => {
    const r = model(o);
    expect(r.values).toEqual(values);
    expect(lost(r)).toBe(0);
  });

  it('화면 글에 「NaN」·「Infinity」·「?」가 없음', () => {
    const all = [
      { nominal: 'LENGTH_MEASURE(1.E400)', lo: '-1.E400', hi: '1.E400' },
      { lower: '-1.E400', upper: '1.E400' },
      { gt: '1.E400' },
      { angle: '-1.E400' },
      { nominal: '$' },
    ].flatMap((o) => model(o).values);
    expect(all.filter((v) => /NaN|Infinity|\?/.test(v))).toEqual([]);
  });
});

describe('550차: 끼움 기호 · 수정자 · 데이텀 차례 · 공차역 모양 — 손으로 적은 AP242 · AP214 꼴', () => {
  /** 구멍 측면 하나에 build가 더한 의미 PMI의 줄들(「종류 이름=값」) */
  const sem = (build: (w: StepText, h: { mm: number; inch: number; rad: number; deg: number; pds: number; sa: number; len: (v: string, u?: number) => number; item: (v: string, name: string, more?: string, u?: number) => number; dim: (items: number[], name?: string) => number; datum: (l: string) => number; cell: (base: string, mods?: string) => number; system: (...cells: number[]) => number }) => void) => {
    const w = new StepText();
    const ctx = w.context();
    const part = w.product('part', [w.ax2([0, 0, 0])], ctx, 'SHAPE_REPRESENTATION');
    const mm = w.raw(`(LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.,.METRE.))`);
    const inch = w.raw(`(CONVERSION_BASED_UNIT('INCH',#${w.add('LENGTH_MEASURE_WITH_UNIT', `LENGTH_MEASURE(25.4),#${mm}`)}) LENGTH_UNIT() NAMED_UNIT(*))`);
    const rad = w.raw(`(NAMED_UNIT(*) PLANE_ANGLE_UNIT() SI_UNIT($,.RADIAN.))`);
    const deg = w.raw(`(CONVERSION_BASED_UNIT('DEGREE',#${w.add('PLANE_ANGLE_MEASURE_WITH_UNIT', `PLANE_ANGLE_MEASURE(0.0174532925),#${rad}`)}) NAMED_UNIT(*) PLANE_ANGLE_UNIT())`);
    const pds = w.add('PRODUCT_DEFINITION_SHAPE', `'','',#${part.pd}`);
    const sa = w.add('SHAPE_ASPECT', `'hole','',#${pds},.T.`);
    build(w, {
      mm, inch, rad, deg, pds, sa,
      len: (v, u = mm) => w.add('LENGTH_MEASURE_WITH_UNIT', `LENGTH_MEASURE(${v}),#${u}`),
      item: (v, name, more = '', u = mm) =>
        w.raw(`(${u === rad || u === deg ? '' : 'LENGTH_MEASURE_WITH_UNIT() '}MEASURE_REPRESENTATION_ITEM() MEASURE_WITH_UNIT(${u === rad || u === deg ? 'PLANE_ANGLE' : 'LENGTH'}_MEASURE(${v}),#${u}) ${u === rad || u === deg ? 'PLANE_ANGLE_MEASURE_WITH_UNIT() ' : ''}${more}REPRESENTATION_ITEM('${name}'))`),
      dim: (items, name = 'diameter') => {
        const ds = w.add('DIMENSIONAL_SIZE', `#${sa},'${name}'`);
        w.add('DIMENSIONAL_CHARACTERISTIC_REPRESENTATION', `#${ds},#${w.add('SHAPE_DIMENSION_REPRESENTATION', `'',(${items.map((i) => `#${i}`).join(',')}),#${ctx}`)}`);
        return ds;
      },
      datum: (l) => w.add('DATUM', `'','',#${pds},.F.,'${l}'`),
      cell: (base, mods = '$') => w.add('DATUM_REFERENCE_COMPARTMENT', `'','',#${pds},.F.,${base},${mods}`),
      system: (...cells) => w.add('DATUM_SYSTEM', `'','',#${pds},.F.,(${cells.map((c) => `#${c}`).join(',')})`),
    });
    const s = stepToScene(w.bytes());
    const rows = (s.meta as { pmi?: { semantic: { kind: string; name: string; value: string }[] } }).pmi?.semantic ?? [];
    expect((s.warnings ?? []).join(' / ')).not.toContain('읽지 못해');
    return rows.filter((x) => x.kind !== 'datum').map((x) => x.value);
  };

  it.each([
    ["'H','cylinder','IT7',''", 'H7'],
    ["'g','opposed parallel planes','IT6',''", 'g6'],
    ["'JS','','7',''", 'JS7'],
    ["'','','IT7',''", 'IT7'],
    // 전에 맞던 꼴: 글자가 zone_variance에 있는 파일
    ["'','H','7',''", 'H7'],
    ["'hole','H','7',''", 'H7'],
  ])('끼움 LIMITS_AND_FITS(%s) → %s(전에는 zone_variance와 등급을 이어 「cylinderIT7」)', (args, want) => {
    expect(sem((w, h) => void w.add('PLUS_MINUS_TOLERANCE', `#${w.add('LIMITS_AND_FITS', args)},#${h.dim([h.item('25.', 'nominal value')])}`))).toEqual([`25 mm ${want}`]);
  });

  it('치수: 공칭과 함께 적힌 한계 · 하나뿐인 한계 · 값의 뜻을 적은 글 · 인치와 각', () => {
    expect(sem((_, h) => void h.dim([h.item('25.', 'nominal value'), h.item('24.9', 'lower limit'), h.item('25.1', 'upper limit')]))).toEqual(['25 mm (24.9 ~ 25.1)']);
    expect(sem((_, h) => void h.dim([h.item('25.', 'nominal value'), h.item('25.1', 'upper limit')]))).toEqual(['25 mm (≤ 25.1)']);
    // 단위가 다르면 그대로
    expect(sem((_, h) => void h.dim([h.item('25.4', 'nominal value'), h.item('0.99', 'lower limit', '', h.inch), h.item('25.5', 'upper limit')]))).toEqual(['25.4 mm (0.99 in ~ 25.5)']);
    expect(sem((_, h) => void h.dim([h.item('24.9', 'lower limit'), h.item('25.1', 'upper limit')]))).toEqual(['24.9 mm ~ 25.1 mm']);
    expect(sem((_, h) => void h.dim([h.item('25.1', 'upper limit')]))).toEqual(['≤ 25.1 mm']);
    expect(sem((_, h) => void h.dim([h.item('24.9', 'lower limit')]))).toEqual(['≥ 24.9 mm']);
    expect(sem((w, h) => void h.dim([h.item('25.', 'nominal value'), w.add('DESCRIPTIVE_REPRESENTATION_ITEM', `'dimensional note','theoretical'`)]))).toEqual(['25 mm (theoretical)']);
    expect(sem((w, h) => void h.dim([h.item('3.', 'nominal value', `QUALIFIED_REPRESENTATION_ITEM((#${w.add('TYPE_QUALIFIER', `'minimum'`)})) `)]))).toEqual(['3 mm (minimum)']);
    const tol = (w: StepText, ds: number, lo: number, hi: number) => void w.add('PLUS_MINUS_TOLERANCE', `#${w.add('TOLERANCE_VALUE', `#${lo},#${hi}`)},#${ds}`);
    expect(sem((w, h) => tol(w, h.dim([h.item('0.0625', 'nominal value', '', h.inch)]), h.len('-0.001', h.inch), h.len('0.002', h.inch)))).toEqual(['0.0625 in +0.002/-0.001']);
    expect(sem((_, h) => void h.dim([h.item('45.', 'nominal value', '', h.deg)]))).toEqual(['45°']);
    expect(sem((_, h) => void h.dim([h.item('0.5', 'nominal value', '', h.rad)]))).toEqual(['0.5 rad']);
  });

  /** 위치 공차 하나: parts는 더할 부분 형, system은 데이텀 묶음(#…) */
  const pos = (w: StepText, h: { sa: number; len: (v: string) => number }, parts: string, refs: number[] = [], mag = '0.1') =>
    w.raw(`(GEOMETRIC_TOLERANCE('pos','',#${h.len(mag)},#${h.sa}) ${refs.length ? `GEOMETRIC_TOLERANCE_WITH_DATUM_REFERENCE((${refs.map((r) => `#${r}`).join(',')})) ` : ''}${parts} POSITION_TOLERANCE())`);
  const mod = (m: string) => `(SIMPLE_DATUM_REFERENCE_MODIFIER(.${m}.))`;

  it('재료 조건과 다른 수정자: 공차와 데이텀마다(전에는 하나도 보이지 않음)', () => {
    expect(
      sem((w, h) => void pos(w, h, 'GEOMETRIC_TOLERANCE_WITH_MODIFIERS((.MAXIMUM_MATERIAL_REQUIREMENT.))', [h.system(h.cell(`#${h.datum('A')}`), h.cell(`#${h.datum('B')}`, mod('MAXIMUM_MATERIAL_REQUIREMENT')), h.cell(`#${h.datum('C')}`, mod('LEAST_MATERIAL_REQUIREMENT')))])),
    ).toEqual(['0.1 mm Ⓜ | A|BⓂ|CⓁ']);
    expect(sem((w, h) => void pos(w, h, 'GEOMETRIC_TOLERANCE_WITH_MODIFIERS((.LEAST_MATERIAL_REQUIREMENT.,.RECIPROCITY_REQUIREMENT.,.COMMON_ZONE.,.PEAK_HEIGHT.))'))).toEqual(['0.1 mm Ⓛ Ⓡ CZ [peak height]']);
    // 0 공차와 최대 한계
    expect(sem((w, h) => void pos(w, h, `GEOMETRIC_TOLERANCE_WITH_MAXIMUM_TOLERANCE(#${h.len('0.2')}) GEOMETRIC_TOLERANCE_WITH_MODIFIERS((.MAXIMUM_MATERIAL_REQUIREMENT.))`, [], '0.'))).toEqual(['0 mm Ⓜ MAX 0.2 mm']);
    // 글자 기호 · 값이 있는 수정자
    expect(sem((w, h) => void pos(w, h, '', [h.system(h.cell(`#${h.datum('A')}`, mod('MAJOR_DIAMETER')), h.cell(`#${h.datum('B')}`, `(#${w.add('DATUM_REFERENCE_MODIFIER_WITH_VALUE', `.CIRCULAR_OR_CYLINDRICAL.,#${h.len('5.')}`)})`))]))).toEqual(['0.1 mm | A[MD]|B[⌀5 mm]']);
  });

  it('데이텀: 공통 데이텀(A-B), 옛 참조의 차례는 precedence, 재료 조건이 붙은 옛 참조', () => {
    const common = (w: StepText, h: { pds: number; datum: (l: string) => number }) => {
      const el = (l: string) => `#${w.add('DATUM_REFERENCE_ELEMENT', `'','',#${h.pds},.F.,#${h.datum(l)},$`)}`;
      return `COMMON_DATUM_LIST((${el('A')},${el('B')}))`;
    };
    // 전에는 공통 데이텀이 통째로 빠져 「0.1 mm | C」
    expect(sem((w, h) => void pos(w, h, '', [h.system(h.cell(common(w, h)), h.cell(`#${h.datum('C')}`))]))).toEqual(['0.1 mm | A-B|C']);
    expect(sem((w, h) => void pos(w, h, '', [h.system(h.cell(common(w, h), mod('MAXIMUM_MATERIAL_REQUIREMENT')))]))).toEqual(['0.1 mm | (A-B)Ⓜ']);
    // AP203 · AP214: 집합이라 적힌 차례는 뜻이 없다
    expect(
      sem((w, h) => void pos(w, h, 'MODIFIED_GEOMETRIC_TOLERANCE(.MAXIMUM_MATERIAL_CONDITION.)', [w.add('DATUM_REFERENCE', `3,#${h.datum('C')}`), w.add('DATUM_REFERENCE', `1,#${h.datum('A')}`), w.add('REFERENCED_MODIFIED_DATUM', `2,#${h.datum('B')},.MAXIMUM_MATERIAL_CONDITION.`)])),
    ).toEqual(['0.1 mm Ⓜ | A | BⓂ | C']);
  });

  it('공차역: 원 · 원기둥은 ⌀, 구는 S⌀, 두 원 사이는 폭이라 기호 없음 · 돌출 공차역 · 비대칭 · 단위 길이마다', () => {
    const zone = (form: string) => sem((w, h) => void w.add('TOLERANCE_ZONE', `'','',#${h.pds},.F.,(#${pos(w, h, '')}),#${w.add('TOLERANCE_ZONE_FORM', `'${form}'`)}`));
    expect(['cylindrical or circular', 'within a cylinder', 'within a circle', 'spherical', 'between two concentric circles', 'non-uniform'].map((x) => zone(x)[0])).toEqual(['⌀0.1 mm', '⌀0.1 mm', '⌀0.1 mm', 'S⌀0.1 mm', '0.1 mm', '0.1 mm']);
    expect(
      sem((w, h) => {
        const z = w.add('TOLERANCE_ZONE', `'','',#${h.pds},.F.,(#${pos(w, h, 'GEOMETRIC_TOLERANCE_WITH_MODIFIERS((.MAXIMUM_MATERIAL_REQUIREMENT.))')}),#${w.add('TOLERANCE_ZONE_FORM', `'cylindrical or circular'`)}`);
        w.add('PROJECTED_ZONE_DEFINITION', `#${z},(),#${h.sa},#${h.len('25.')}`);
      }),
    ).toEqual(['⌀0.1 mm Ⓜ Ⓟ25 mm']);
    expect(sem((w, h) => void w.raw(`(GEOMETRIC_TOLERANCE('p','',#${h.len('0.4')},#${h.sa}) SURFACE_PROFILE_TOLERANCE() UNEQUALLY_DISPOSED_GEOMETRIC_TOLERANCE(#${h.len('0.1')}))`))).toEqual(['0.4 mm Ⓤ0.1 mm']);
    expect(sem((w, h) => void w.raw(`(FLATNESS_TOLERANCE() GEOMETRIC_TOLERANCE('f','',#${h.len('0.05')},#${h.sa}) GEOMETRIC_TOLERANCE_WITH_DEFINED_UNIT(#${h.len('25.')}))`))).toEqual(['0.05 mm / 25 mm']);
    expect(sem((w, h) => void w.raw(`(FLATNESS_TOLERANCE() GEOMETRIC_TOLERANCE('f','',#${h.len('0.05')},#${h.sa}) GEOMETRIC_TOLERANCE_WITH_DEFINED_AREA_UNIT(.SQUARE.,$) GEOMETRIC_TOLERANCE_WITH_DEFINED_UNIT(#${h.len('25.')}))`))).toEqual(['0.05 mm / 25 mm × 25 mm']);
  });

  it('수가 아닌 덧붙는 크기는 그것만 빼고 센다', () => {
    const w = new StepText();
    const part = w.product('part', [w.ax2([0, 0, 0])], w.context(), 'SHAPE_REPRESENTATION');
    const mm = w.raw(`(LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.,.METRE.))`);
    const sa = w.add('SHAPE_ASPECT', `'hole','',#${w.add('PRODUCT_DEFINITION_SHAPE', `'','',#${part.pd}`)},.T.`);
    const len = (v: string) => w.add('LENGTH_MEASURE_WITH_UNIT', `LENGTH_MEASURE(${v}),#${mm}`);
    w.raw(`(GEOMETRIC_TOLERANCE('p','',#${len('0.4')},#${sa}) SURFACE_PROFILE_TOLERANCE() UNEQUALLY_DISPOSED_GEOMETRIC_TOLERANCE(#${len('1.E400')}))`);
    const s = stepToScene(w.bytes());
    expect((s.meta as { pmi: { semantic: { value: string }[] } }).pmi.semantic[0]!.value).toBe('0.4 mm');
    expect(s.warnings!.join()).toContain('읽지 못해 뺀 부분 1곳');
  });
});
