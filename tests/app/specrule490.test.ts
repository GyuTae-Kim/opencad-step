/**
 * 490차: 규격 결정 거리 둘을 근거로 풀기(413차 원뿔 반각 ≡ 90° · 419차 단위가 다른 공차).
 * ① ISO 10303-42 conical_surface — WHERE는 `radius >= 0` 하나뿐이고 꼴 σ(u,v) = C + (R + v·tan α)(cos u·x + sin u·y) + v·z의 tan α가
 *   α ≡ 90°에서 무한이다(원뿔이 평면으로 퇴화 — OpenCASCADE도 |반각| ∈ ]0, π/2[ 밖은 만들지 않는다). 고치기 전에는 극한 평면을 원뿔 꼴로
 *   다듬느라 작은 고리 면 하나에 몇 초 · 삼각형 30만이 들었다 → 곡면을 지어내지 않고 반지름 음수와 같은 읽지 못한 곡면으로 둔다: 경계 고리가
 *   한 평면이면 이미 있는 길(곡면을 모르는 면 = 경계 고리 평면 다각형)로 같은 평평한 고리를, 아니면 「곡면 CONICAL_SURFACE을(를) 읽지 못함」(있는 원문).
 *   꼴이 정해진 반각(60° 등)은 그대로 그린다(대조 — 413차 표가 0 · 음수 · 135°를 지킴).
 * ② tolerance_value WR1(`ubvc > lbvc`) · WR2(두 한계 unit_component 같음)와 ISO 10303-41 conversion_based_unit(`conversion_factor :
 *   measure_with_unit` — 단위 하나 = 그 값 × 그 단위): 두 한계 단위가 다르면 같은 바탕 단위로 옮겨 위 ≤ 아래면 417 · 489차 꼴로 빼고
 *   「읽지 못해 뺀 부분」에 센다(419차는 환산 없이 부호로만 판단해 「위 +0.01 mm · 아래 +0.001 in」을 적힌 그대로 보였다).
 *   배율을 모르면(conversion_factor 없음 · 길이와 각처럼 바탕 단위가 다름) 419차 부호 길 그대로(대조).
 * 함수 단위·작은 합성 입력(면 하나 · 형상 없는 부품 하나에 의미 PMI만) — 로컬 2초 안(고친 뒤).
 */
import type { Scene3d } from 'opencad-viewer3d/types';
import { describe, expect, it } from 'vitest';
import { stepToScene } from '../../src/scene';
import { StepText } from '../stepText';

/** 그린 삼각형 수 · 빠진 면 수 · 경고(줄바꿈으로 이음) */
function drawn(s: Scene3d): { tris: number; failed: number; warn: string } {
  let tris = 0;
  for (const m of s.meshes) tris += Math.floor((m.indices?.length ?? 0) / 3);
  const failed = (s.meta as { stats?: { failedFaces?: number } } | undefined)?.stats?.failedFaces ?? 0;
  return { tris, failed, warn: (s.warnings ?? []).join('\n') };
}

/** 원점 · z축 CONICAL_SURFACE(반지름 R · 반각 semi) 위 z = 0 고리 면 하나(바깥 반지름 2 · 안 반지름 1 — 413차 재현 꼴) */
function ring(R: string, semi: string, angle: 'rad' | 'deg'): Uint8Array {
  const w = new StepText();
  const ctx = w.context('mm', angle);
  const V2 = w.vertex([2, 0, 0]);
  const V1 = w.vertex([1, 0, 0]);
  const C2 = w.edge(V2, V2, w.circle([0, 0, 0], 2));
  const C1 = w.edge(V1, V1, w.circle([0, 0, 0], 1));
  const surf = w.add('CONICAL_SURFACE', `'',#${w.ax2([0, 0, 0])},${R},${semi}`);
  const face = w.face([w.bound(w.loop([w.oe(C2, true)]), true), w.bound(w.loop([w.oe(C1, false)]), false)], surf);
  w.product('ring', [w.solid([face], 'ring')], ctx);
  return w.bytes();
}

/** 원점 · z축 원뿔(반지름 1 · 반각 semi 도) 위 띠 면 하나: z = 0 반지름 1 → z = 1 반지름 r1 */
function band(semi: string, r1: number): Uint8Array {
  const w = new StepText();
  const ctx = w.context('mm', 'deg');
  const V0 = w.vertex([1, 0, 0]);
  const V1 = w.vertex([r1, 0, 1]);
  const C0 = w.edge(V0, V0, w.circle([0, 0, 0], 1));
  const C1 = w.edge(V1, V1, w.circle([0, 0, 1], r1));
  const L = w.edge(V0, V1, w.line([1, 0, 0], [r1, 0, 1]));
  const surf = w.add('CONICAL_SURFACE', `'',#${w.ax2([0, 0, 0])},1.,${semi}`);
  const side = w.face([w.bound(w.loop([w.oe(C0, true), w.oe(L, true), w.oe(C1, false), w.oe(L, false)]))], surf);
  w.product('band', [w.solid([side], 'band')], ctx);
  return w.bytes();
}
/** 반각 60°(꼴이 정해짐 — 위 원 반지름 1 + tan 60°) */
const band60 = (): Uint8Array => band('60.', 1 + Math.sqrt(3));
/** 반각 90°(꼴 없음)에 경계가 한 평면이 아닌 띠 — 위 원 반지름 2 */
const band90 = (): Uint8Array => band('90.', 2);

const CONE_READ_FAIL = '곡면 CONICAL_SURFACE을(를) 읽지 못함';

/** 반각 ≡ 90°(tan 무한) — 읽지 못한 곡면 */
const CONE_FIXED: { what: string; semi: string; angle: 'rad' | 'deg' }[] = [
  { what: '90°(도 파일)', semi: '90.', angle: 'deg' },
  { what: 'π/2(라디안 파일)', semi: String(Math.PI / 2), angle: 'rad' },
  { what: '−90°(도 파일)', semi: '-90.', angle: 'deg' },
];

/** 면 삼각형 넓이 합 · z = 0 · 1 ≤ ρ ≤ 2 밖 정점 수 */
function flatRing(s: Scene3d): { area: number; off: number } {
  let area = 0;
  let off = 0;
  for (const m of s.meshes) {
    const p = m.positions;
    const I = m.indices;
    if (!p || !I) continue;
    const [ox, oy, oz] = [m.origin?.[0] ?? 0, m.origin?.[1] ?? 0, m.origin?.[2] ?? 0];
    for (let i = 0; i + 2 < p.length; i += 3) {
      const r = Math.hypot(p[i]! + ox, p[i + 1]! + oy);
      if (Math.abs(p[i + 2]! + oz) > 1e-9 || r < 1 - 1e-6 || r > 2 + 1e-6) off++;
    }
    for (let t = 0; t + 2 < I.length; t += 3) {
      const [a, b, c] = [I[t]! * 3, I[t + 1]! * 3, I[t + 2]! * 3];
      const [ux, uy, uz] = [p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!];
      const [vx, vy, vz] = [p[c]! - p[a]!, p[c + 1]! - p[a + 1]!, p[c + 2]! - p[a + 2]!];
      area += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
    }
  }
  return { area, off };
}

describe('① 원뿔 반각 ≡ 90°는 tan이 무한이라 꼴이 없음 — 읽지 못한 곡면으로 두고 경계 고리 평면으로 그림(490차)', () => {
  // 곡면을 모르는 면은 경계 고리가 한 평면이면 그 평면 다각형으로 그린다(brep.ts — 반지름 음수 원뿔과 같은 길). 퇴화한 원뿔의 점은
  // 모두 꼭짓점을 지나 축에 수직인 평면 위라 고리 면은 같은 평평한 고리(넓이 3π)이고, 30만 삼각형 · 몇 초가 들지 않는다
  it.each(CONE_FIXED)('$what: 반지름 음수 원뿔과 같은 그림 · 빠진 면 0 · 경고 0 · z = 0 넓이 3π 고리', ({ semi, angle }) => {
    const s = stepToScene(ring('1.', semi, angle));
    const l = drawn(s);
    const bad = drawn(stepToScene(ring('-1.', '45.', angle)));
    expect(l).toEqual(bad);
    expect({ failed: l.failed, warn: l.warn }).toEqual({ failed: 0, warn: '' });
    expect(l.tris).toBeGreaterThan(0);
    const f = flatRing(s);
    expect(f.off).toBe(0);
    expect(Math.abs(f.area - 3 * Math.PI)).toBeLessThan(0.05 * 3 * Math.PI);
  });

  it('반각 90° · 경계가 한 평면이 아닌 띠(z 0 → 1): 「곡면 CONICAL_SURFACE을(를) 읽지 못함」 한 번 · 빠진 면 1', () => {
    const l = drawn(stepToScene(band90()));
    expect({ tris: l.tris, failed: l.failed }).toEqual({ tris: 0, failed: 1 });
    expect(l.warn.split(CONE_READ_FAIL).length).toBe(2);
  });

  it('반각 60°(꼴이 정해짐): 그림 · 경고 0(대조)', () => {
    const l = drawn(stepToScene(band60()));
    expect(l.tris).toBeGreaterThan(0);
    expect(l.failed).toBe(0);
    expect(l.warn).toBe('');
  });
});

type U = 'mm' | 'inch' | 'um' | 'deg' | 'thou';

interface TolCase {
  what: string;
  hi: string;
  lo: string;
  hiUnit: U;
  loUnit: U;
  /** 보이는 값(공차를 빼면 공칭만) */
  value: string;
  lost: number;
}

/** 공칭 25 mm 지름 치수 하나에 ± 공차(TOLERANCE_VALUE) — 보이는 값 · 「읽지 못해 뺀 부분」 수(419차 틀) */
function tol(c: TolCase): { values: string[]; lost: number } {
  const w = new StepText();
  const ctx = w.context();
  const part = w.product('part', [w.ax2([0, 0, 0])], ctx, 'SHAPE_REPRESENTATION');
  const mm = w.raw(`(LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.,.METRE.))`);
  const rad = w.raw(`(NAMED_UNIT(*) PLANE_ANGLE_UNIT() SI_UNIT($,.RADIAN.))`);
  const units: Record<U, number> = {
    mm,
    inch: w.raw(`(CONVERSION_BASED_UNIT('INCH',#${w.add('LENGTH_MEASURE_WITH_UNIT', `LENGTH_MEASURE(25.4),#${mm}`)}) LENGTH_UNIT() NAMED_UNIT(*))`),
    um: w.raw(`(LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MICRO.,.METRE.))`),
    deg: w.raw(
      `(CONVERSION_BASED_UNIT('DEGREE',#${w.add('PLANE_ANGLE_MEASURE_WITH_UNIT', `PLANE_ANGLE_MEASURE(0.0174532925199433),#${rad}`)}) NAMED_UNIT(*) PLANE_ANGLE_UNIT())`,
    ),
    thou: w.raw(`(CONVERSION_BASED_UNIT('THOU',$) LENGTH_UNIT() NAMED_UNIT(*))`),
  };
  const pds = w.add('PRODUCT_DEFINITION_SHAPE', `'','',#${part.pd}`);
  const sa = w.add('SHAPE_ASPECT', `'hole','',#${pds},.T.`);
  const ds = w.add('DIMENSIONAL_SIZE', `#${sa},'diameter'`);
  const nom = w.raw(
    `(${['LENGTH_MEASURE_WITH_UNIT()', 'MEASURE_REPRESENTATION_ITEM()', `MEASURE_WITH_UNIT(LENGTH_MEASURE(25.),#${mm})`, `REPRESENTATION_ITEM('nominal value')`].sort().join(' ')})`,
  );
  const sdr = w.add('SHAPE_DIMENSION_REPRESENTATION', `'',(#${nom}),#${ctx}`);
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

/** 단위가 다르고 부호가 같아 419차가 적힌 그대로 보이던 것 — 환산하면 위 ≤ 아래(WR1 밖)라 뺌(괄호 안은 mm 환산) */
const TOL_FIXED: TolCase[] = [
  { what: '위 +0.01 mm · 아래 +0.001 in(0.0254 mm)', hi: '0.01', lo: '0.001', hiUnit: 'mm', loUnit: 'inch', value: '25 mm', lost: 1 },
  { what: '위 +0.01 mm · 아래 +0.01 in(0.254 mm — 수가 같음)', hi: '0.01', lo: '0.01', hiUnit: 'mm', loUnit: 'inch', value: '25 mm', lost: 1 },
  { what: '위 -0.001 in(-0.0254 mm) · 아래 -0.01 mm', hi: '-0.001', lo: '-0.01', hiUnit: 'inch', loUnit: 'mm', value: '25 mm', lost: 1 },
  { what: '위 +5 µm · 아래 +0.01 mm(10 µm)', hi: '5.', lo: '0.01', hiUnit: 'um', loUnit: 'mm', value: '25 mm', lost: 1 },
  { what: '위 +0.254 mm · 아래 +0.01 in(0.254 mm — 폭 0)', hi: '0.254', lo: '0.01', hiUnit: 'mm', loUnit: 'inch', value: '25 mm', lost: 1 },
];

/** 환산해도 위 > 아래이거나 배율을 모르는 것 — 419차 그대로 한계마다 단위를 붙여 적힌 그대로(대조) */
const TOL_SAME: TolCase[] = [
  { what: '위 +0.001 in(0.0254 mm) · 아래 +0.01 mm', hi: '0.001', lo: '0.01', hiUnit: 'inch', loUnit: 'mm', value: '25 mm +0.001 in/+0.01 mm', lost: 0 },
  { what: '위 +0.01 mm · 아래 +5 µm', hi: '0.01', lo: '5.', hiUnit: 'mm', loUnit: 'um', value: '25 mm +0.01 mm/+5 µm', lost: 0 },
  { what: '위 -0.01 mm · 아래 -0.001 in(-0.0254 mm)', hi: '-0.01', lo: '-0.001', hiUnit: 'mm', loUnit: 'inch', value: '25 mm -0.01 mm/-0.001 in', lost: 0 },
  { what: '바탕 단위 다름(길이 · 각) · 위 +0.01 mm · 아래 +1°', hi: '0.01', lo: '1.', hiUnit: 'mm', loUnit: 'deg', value: '25 mm +0.01 mm/+1°', lost: 0 },
  { what: '배율 모름(conversion_factor 없음) · 위 +0.01 mm · 아래 +0.001 thou', hi: '0.01', lo: '0.001', hiUnit: 'mm', loUnit: 'thou', value: '25 mm +0.01 mm/+0.001 thou', lost: 0 },
];

describe('② 두 한계 단위가 다르면 conversion_factor로 환산해 위 ≤ 아래(WR1 밖)는 뺌(490차)', () => {
  it.each(TOL_FIXED)('$what', (c) => {
    expect(tol(c)).toEqual({ values: [c.value], lost: c.lost });
  });
});

describe('환산해도 위 > 아래 · 배율을 모르면 419차 그대로(대조, 490차)', () => {
  it.each(TOL_SAME)('$what', (c) => {
    expect(tol(c)).toEqual({ values: [c.value], lost: c.lost });
  });
});
