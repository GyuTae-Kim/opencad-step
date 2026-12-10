/**
 * 489차: 488차 후보 표의 규격 줄 둘을 ISO 10303 EXPRESS WHERE 규칙으로 풂(사용자 12-11 「근거는 찾아서 해결」).
 * ① 417차 결정 거리 — tolerance_value WR1 `ubvc > lbvc`(엄밀히 큼, STEP Tools stp_aim `t_tolerance_value` — AP203e2·AP214·AP242):
 *   위 = 아래 ± 공차(「+0.1/+0.1」·「0/0」)는 규격 밖 → 417차 뒤집힌 공차와 같이 그 공차만 빼고 「읽지 못해 뺀 부분」에 셈.
 *   두 한계 단위가 다르면(WR2 밖) 419차대로 부호로만 — 위 ≤ 0 ≤ 아래(둘 다 0 포함)는 어느 단위든 위 ≤ 아래라 뺌.
 * ② 416차 결정 거리 — vector WR1 `magnitude >= 0.0`(stp_aim `t_vector`): 돌출 곡면 VECTOR 크기 음수는 규격 밖 → 방향 × 음수 크기로
 *   법선이 뒤집힌 곡면을 그리지 않고 크기 0과 같은 「곡면 SURFACE_OF_LINEAR_EXTRUSION을(를) 읽지 못함」(있는 원문 — 사전 바꿈 0).
 *   곁 형상 PCURVE 바탕(와이어 쪽)도 크기 0과 같은 길.
 * 고치기 전 셈은 아래 FIXED 표(고치기 전 코드로 돌려 본 것 — README 개발 절 489차 문단).
 * 함수 단위·작은 합성 입력(형상 없는 부품 하나에 의미 PMI만 · 열린 껍질 면 하나 · 와이어 곡선 하나) — 로컬 2초 안.
 */
import type { Scene3d } from 'opencad-viewer3d/types';
import { describe, expect, it } from 'vitest';
import { stepToScene } from '../../src/scene';
import { StepText } from '../stepText';

// ① ± 공차 ---------------------------------------------------------------------------------------------------------------

interface Tol {
  /** 공칭 25 mm를 둘지(기본 참) */
  nominal?: boolean;
  lo: string;
  hi: string;
  loUnit?: 'mm' | 'inch';
  hiUnit?: 'mm' | 'inch';
}

function pmi(o: Tol): { values: string[]; lost: number } {
  const w = new StepText();
  const ctx = w.context();
  const part = w.product('part', [w.ax2([0, 0, 0])], ctx, 'SHAPE_REPRESENTATION');
  const mm = w.raw(`(LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.,.METRE.))`);
  const inch = w.raw(`(CONVERSION_BASED_UNIT('INCH',#${w.add('LENGTH_MEASURE_WITH_UNIT', `LENGTH_MEASURE(25.4),#${mm}`)}) LENGTH_UNIT() NAMED_UNIT(*))`);
  const u = (s: Tol['loUnit']) => (s === 'inch' ? inch : mm);
  const pds = w.add('PRODUCT_DEFINITION_SHAPE', `'','',#${part.pd}`);
  const sa = w.add('SHAPE_ASPECT', `'hole','',#${pds},.T.`);
  const ds = w.add('DIMENSIONAL_SIZE', `#${sa},'diameter'`);
  const items =
    o.nominal === false
      ? ''
      : `#${w.raw(`(LENGTH_MEASURE_WITH_UNIT() MEASURE_REPRESENTATION_ITEM() MEASURE_WITH_UNIT(LENGTH_MEASURE(25.),#${mm}) REPRESENTATION_ITEM('nominal value'))`)}`;
  w.add('DIMENSIONAL_CHARACTERISTIC_REPRESENTATION', `#${ds},#${w.add('SHAPE_DIMENSION_REPRESENTATION', `'',(${items}),#${ctx}`)}`);
  const lo = w.add('LENGTH_MEASURE_WITH_UNIT', `LENGTH_MEASURE(${o.lo}),#${u(o.loUnit)}`);
  const hi = w.add('LENGTH_MEASURE_WITH_UNIT', `LENGTH_MEASURE(${o.hi}),#${u(o.hiUnit)}`);
  w.add('PLUS_MINUS_TOLERANCE', `#${w.add('TOLERANCE_VALUE', `#${lo},#${hi}`)},#${ds}`);
  const s = stepToScene(w.bytes());
  const sem = (s.meta as { pmi?: { semantic: { name: string; value: string }[] } } | undefined)?.pmi?.semantic ?? [];
  const warn = (s.warnings ?? []).join(' / ');
  return { values: sem.map((x) => `${x.name}=${x.value}`), lost: Number(/읽지 못해 뺀 부분 (\d+)곳/.exec(warn)?.[1] ?? 0) };
}

/** 위 = 아래(WR1 밖) — 그 공차만 빼고 1곳 */
const TOL_FIXED: { what: string; o: Tol; values: string[] }[] = [
  { what: '위 = 아래 +0.1 mm', o: { lo: '0.1', hi: '0.1' }, values: ['diameter=25 mm'] },
  { what: '둘 다 0(「0/0」)', o: { lo: '0.', hi: '0.' }, values: ['diameter=25 mm'] },
  { what: '위 = 아래 -0.05 mm', o: { lo: '-0.05', hi: '-0.05' }, values: ['diameter=25 mm'] },
  { what: '공칭 없음 · 위 = 아래 +0.1 mm', o: { nominal: false, lo: '0.1', hi: '0.1' }, values: ['diameter='] },
  { what: '단위 다름 · 위 0 mm · 아래 0 in', o: { lo: '0.', hi: '0.', loUnit: 'inch' }, values: ['diameter=25 mm'] },
  { what: '단위 다름 · 위 0 in · 아래 0 mm', o: { lo: '0.', hi: '0.', hiUnit: 'inch' }, values: ['diameter=25 mm'] },
];

/** 위 > 아래(규격 안)·부호로 위 > 아래가 확실한 단위 다름 — 그대로(대조) */
const TOL_SAME: { what: string; o: Tol; values: string[] }[] = [
  { what: '위 > 아래(+0.1/+0.05)', o: { lo: '0.05', hi: '0.1' }, values: ['diameter=25 mm +0.1/+0.05'] },
  { what: '± 대칭', o: { lo: '-0.1', hi: '0.1' }, values: ['diameter=25 mm ±0.1'] },
  { what: '위 0 · 아래 음수', o: { lo: '-0.05', hi: '0.' }, values: ['diameter=25 mm 0/-0.05'] },
  { what: '단위 다름 · 위 양수 · 아래 0', o: { lo: '0.', hi: '0.1', loUnit: 'inch' }, values: ['diameter=25 mm +0.1 mm/0 in'] },
  { what: '단위 다름 · 위 0 · 아래 음수', o: { lo: '-0.001', hi: '0.', loUnit: 'inch' }, values: ['diameter=25 mm 0 mm/-0.001 in'] },
];

describe('① 위 = 아래 ± 공차는 tolerance_value WR1(위 > 아래) 밖 — 그 공차만 빼고 「읽지 못해 뺀 부분」(489차)', () => {
  it.each(TOL_FIXED)('$what → 1곳', ({ o, values }) => {
    const r = pmi(o);
    expect(r.values).toEqual(values);
    expect(r.lost).toBe(1);
  });

  it.each(TOL_SAME)('$what: 그대로 · 경고 0(대조)', ({ o, values }) => {
    const r = pmi(o);
    expect(r.values).toEqual(values);
    expect(r.lost).toBe(0);
  });
});

// ② 돌출 VECTOR 크기 음수 ------------------------------------------------------------------------------------------------

type P = [number, number, number];
type Make = (w: StepText) => number;

/** 반원기둥 면 하나(열린 껍질 — 416차 꼴): A(5,0,0)→B(-5,0,0)(반원 z = 0)→C(-5,0,5)→D(5,0,5)(반원 z = 5)→A */
function halfTube(surf: Make): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const A: P = [5, 0, 0];
  const B: P = [-5, 0, 0];
  const C: P = [-5, 0, 5];
  const D: P = [5, 0, 5];
  const [va, vb, vc, vd] = [A, B, C, D].map((p) => w.vertex(p));
  const e1 = w.edge(va!, vb!, w.circle([0, 0, 0], 5));
  const e2 = w.edge(vb!, vc!, w.line(B, C));
  const e3 = w.edge(vd!, vc!, w.circle([0, 0, 5], 5));
  const e4 = w.edge(vd!, va!, w.line(D, A));
  const loop = w.loop([w.oe(e1, true), w.oe(e2, true), w.oe(e3, false), w.oe(e4, true)]);
  const face = w.face([w.bound(loop)], surf(w));
  const shell = w.add('OPEN_SHELL', `'',(#${face})`);
  w.product('tube', [w.add('SHELL_BASED_SURFACE_MODEL', `'',(#${shell})`)], ctx, 'MANIFOLD_SURFACE_SHAPE_REPRESENTATION');
  return w.bytes();
}

/** 반지름 5 원(z = 0)을 VECTOR(방향 `dir`, 크기 `mag`)로 민 곡면 */
const extr = (w: StepText, mag: string, dir: P = [0, 0, 1]): number =>
  w.add('SURFACE_OF_LINEAR_EXTRUSION', `'',#${w.circle([0, 0, 0], 5)},#${w.add('VECTOR', `'',#${w.dir(dir)},${mag}`)}`);

/** 삼각형 수 · 감기 법선이 안쪽(축 쪽)인 삼각형 수 · 경고 */
function tube(surf: Make): { tris: number; inn: number; warn: string } {
  const s: Scene3d = stepToScene(halfTube(surf));
  let tris = 0;
  let inn = 0;
  for (const m of s.meshes) {
    const p = m.positions;
    const I = m.indices;
    if (!p || !I) continue;
    const [ox, oy] = [m.origin?.[0] ?? 0, m.origin?.[1] ?? 0];
    for (let t = 0; t + 2 < I.length; t += 3) {
      const [a, b, c] = [I[t]! * 3, I[t + 1]! * 3, I[t + 2]! * 3];
      const u = [p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!];
      const v = [p[c]! - p[a]!, p[c + 1]! - p[a + 1]!, p[c + 2]! - p[a + 2]!];
      const gx = u[1]! * v[2]! - u[2]! * v[1]!;
      const gy = u[2]! * v[0]! - u[0]! * v[2]!;
      const cx = (p[a]! + p[b]! + p[c]!) / 3 + ox;
      const cy = (p[a + 1]! + p[b + 1]! + p[c + 1]!) / 3 + oy;
      tris++;
      if (gx * cx + gy * cy <= 0) inn++;
    }
  }
  return { tris, inn, warn: (s.warnings ?? []).join('\n') };
}

/** 돌출 곡면(크기 `mag`) 위 2D 꺾은선 (0,0)→(0,1)을 와이어로 — 선 점 수 · 가장 낮은 z · 경고 */
function wire(mag: string): { pts: number; zMin: number; warn: string[] } {
  const w = new StepText();
  const ctx = w.context();
  const pl = w.add('POLYLINE', `'',(#${w.add('CARTESIAN_POINT', `'',(0.,0.)`)},#${w.add('CARTESIAN_POINT', `'',(0.,1.)`)})`);
  const rep = w.add('DEFINITIONAL_REPRESENTATION', `'',(#${pl}),#${ctx}`);
  const pc = w.add('PCURVE', `'',#${extr(w, mag)},#${rep}`);
  w.product('wire', [w.add('GEOMETRIC_CURVE_SET', `'',(#${pc})`)], ctx, 'GEOMETRICALLY_BOUNDED_WIREFRAME_SHAPE_REPRESENTATION');
  const s = stepToScene(w.bytes());
  let pts = 0;
  let zMin = Infinity;
  for (const l of s.lines) {
    const oz = l.origin?.[2] ?? 0;
    for (let i = 2; i < l.positions.length; i += 3) {
      pts++;
      zMin = Math.min(zMin, l.positions[i]! + oz);
    }
  }
  return { pts, zMin, warn: s.warnings ?? [] };
}

const READ_FAIL = '곡면 SURFACE_OF_LINEAR_EXTRUSION을(를) 읽지 못함';

/** 크기 음수(WR1 밖) — 크기 0과 같이 읽지 못한 곡면 */
const EXT_FIXED: { what: string; mag: string }[] = [
  { what: '크기 -1', mag: '-1.' },
  { what: '크기 -5', mag: '-5.' },
  { what: '크기 -0.001', mag: '-0.001' },
];

/** 규격 안 — 그대로 그림(대조) */
const EXT_SAME: { what: string; mag: string; dir: P; inward: boolean }[] = [
  { what: '크기 1', mag: '1.', dir: [0, 0, 1], inward: false },
  { what: '크기 생략 `$`(1로 읽음)', mag: '$', dir: [0, 0, 1], inward: false },
  { what: '방향 (0,0,-1) · 크기 1(규격 안 — 안쪽 법선)', mag: '1.', dir: [0, 0, -1], inward: true },
];

describe('② 돌출 VECTOR 크기 음수는 vector WR1(크기 ≥ 0) 밖 — 그리지 않고 읽지 못한 곡면(489차)', () => {
  it.each(EXT_FIXED)('$what: 삼각형 0 · 「곡면 … 읽지 못함」 한 번 · 경고가 크기 0과 같음', ({ mag }) => {
    const l = tube((w) => extr(w, mag));
    const zero = tube((w) => extr(w, '0.'));
    expect(l.tris).toBe(0);
    expect(l.warn).toContain('삼각화하지 못한 면 1개 / 1개');
    expect(l.warn.split(READ_FAIL).length).toBe(2);
    expect(l.warn).toBe(zero.warn);
  });

  it('와이어 쪽(곁 형상 PCURVE 바탕) 크기 -1: z < 0 선을 그리지 않고 크기 0과 같은 선 · 경고', () => {
    const neg = wire('-1.');
    const zero = wire('0.');
    expect(neg.pts).toBe(zero.pts);
    expect(neg.warn).toEqual(zero.warn);
    expect(neg.pts === 0 || neg.zMin > -1e-9).toBe(true);
  });

  it.each(EXT_SAME)('$what: 그림 · 경고 0(대조)', ({ mag, dir, inward }) => {
    const l = tube((w) => extr(w, mag, dir));
    expect(l.tris).toBeGreaterThan(0);
    expect(l.inn).toBe(inward ? l.tris : 0);
    expect(l.warn).toBe('');
  });

  it('와이어 쪽 크기 1(대조): (5,0,0)에서 z 1까지 · 경고 0', () => {
    const r = wire('1.');
    expect(r.pts).toBeGreaterThan(1);
    expect(r.zMin).toBeCloseTo(0, 6);
    expect(r.warn).toEqual([]);
  });
});
