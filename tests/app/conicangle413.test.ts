/**
 * 413차: 원뿔 반각(CONICAL_SURFACE semi_angle)과 원뿔 곡선 자름 매개변수의 각 단위(410·411·412차가 미룬 것 — 리드 첫 후보).
 * 스키마 근거(ISO 10303-42 geometry_schema):
 * - conical_surface: `semi_angle : plane_angle_measure` — WHERE 규칙은 `radius >= 0` 하나뿐. 꼴 σ(u,v) = C + (R + v·tan α)(cos u·x + sin u·y) + v·z.
 *   α = 0(원기둥)·음수·|α| > 90°도 tan이 정해져 꼴이 정해진 곡면이다(옛 동작 그대로 — 대조, 틀린 그림 0). tan이 무한인 α ≡ 90°는
 *   꼴이 정해지지 않는데, 그때는 극한 평면으로 바르게 그리지만 작은 고리 면 하나에 3~32초가 걸려 여기서 돌리지 않았다 — 490차가 읽지 못한
 *   곡면으로 풀었다(경계 고리가 한 평면이면 평면 다각형으로 같은 고리 — tests/app/specrule490.test.ts).
 * - circle·ellipse: λ(u) = C + R(cos u·x + sin u·y) — u는 지금 plane_angle 단위(각 단위를 곱하는 것이 맞음).
 * - hyperbola: λ(u) = C + R1·cosh u·x + R2·sinh u·y, parabola: λ(u) = C + F(u²·x + 2u·y) — u는 길이 없는 수(각 단위 문장 없음).
 *   도(°) 단위 파일에서 쌍곡선·포물선 TRIMMED_CURVE 매개변수에 π/180을 곱하면 자른 곡선이 거의 한 점으로 줄어 그려졌다.
 * 함수 단위·작은 합성 입력(면 하나·와이어 곡선 둘) — 로컬 2초 안.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Scene3d } from 'opencad-viewer3d/types';
import { describe, expect, it } from 'vitest';
import { type StepMeta, stepToScene } from '../../src/scene';
import { StepText } from '../stepText';

type P = [number, number, number];
const meta = (s: Scene3d): StepMeta => s.meta as unknown as StepMeta;
const open = (b: Uint8Array): Scene3d => stepToScene(b);

/** 그린 점 모두 — wire면 와이어 선만, 아니면 면 삼각형·모서리 선 */
function points(s: Scene3d, wire: boolean): P[] {
  const out: P[] = [];
  const take = (p: ArrayLike<number> | undefined, o?: readonly number[]) => {
    if (!p) return;
    for (let i = 0; i + 2 < p.length; i += 3) out.push([p[i]! + (o?.[0] ?? 0), p[i + 1]! + (o?.[1] ?? 0), p[i + 2]! + (o?.[2] ?? 0)]);
  };
  if (wire) for (const l of s.lines) take(l.positions, l.origin);
  else
    for (const m of s.meshes) {
      take(m.positions, m.origin);
      take(m.edges, m.origin);
    }
  return out;
}

/** 점들의 k축 가장 작은 값과 가장 큰 값 */
function span(ps: P[], k: number): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (const p of ps) {
    lo = Math.min(lo, p[k]);
    hi = Math.max(hi, p[k]);
  }
  return [lo, hi];
}
const rho = (p: P): number => Math.hypot(p[0], p[1]);

/**
 * 원뿔 곡면(원점·z축) 위 띠 면 하나: z = 0 반지름 r0 원 → 이음선 → z = h 반지름 r1 원.
 * semi는 파일에 쓰는 반각 글(단위는 angle)
 */
function band(R: number, semi: string, r0: number, r1: number, h: number, angle: 'rad' | 'deg'): Uint8Array {
  const w = new StepText();
  const ctx = w.context('mm', angle);
  const V0 = w.vertex([r0, 0, 0]);
  const V1 = w.vertex([r1, 0, h]);
  const C0 = w.edge(V0, V0, w.circle([0, 0, 0], r0));
  const C1 = w.edge(V1, V1, w.circle([0, 0, h], r1));
  const L = w.edge(V0, V1, w.line([r0, 0, 0], [r1, 0, h]));
  const surf = w.add('CONICAL_SURFACE', `'',#${w.ax2([0, 0, 0])},${R},${semi}`);
  const side = w.face([w.bound(w.loop([w.oe(C0, true), w.oe(L, true), w.oe(C1, false), w.oe(L, false)]))], surf);
  w.product('band', [w.solid([side], 'band')], ctx);
  return w.bytes();
}

describe('꼴이 정해진 반각은 옛 동작 그대로(대조, 413차)', () => {
  it.each([
    { what: '45°(도 파일)', R: 1, semi: '45.', r0: 1, r1: 2, h: 1, t: 1, angle: 'deg' as const },
    { what: 'π/4(라디안 파일)', R: 1, semi: String(Math.PI / 4), r0: 1, r1: 2, h: 1, t: 1, angle: 'rad' as const },
    { what: '0(원기둥 — 꼴대로)', R: 1, semi: '0.', r0: 1, r1: 1, h: 2, t: 0, angle: 'deg' as const },
    { what: '−45°(위로 좁아짐 — 스키마 허용)', R: 2, semi: '-45.', r0: 2, r1: 1, h: 1, t: -1, angle: 'deg' as const },
    { what: '135°(tan = −1 — 스키마 허용)', R: 2, semi: '135.', r0: 2, r1: 1, h: 1, t: -1, angle: 'deg' as const },
  ])('반각 $what: 빠진 면 0·경고 0, 그린 점은 모두 ρ = R + z·tan α 위', ({ R, semi, r0, r1, h, t, angle }) => {
    const s = open(band(R, semi, r0, r1, h, angle));
    expect(meta(s).stats.failedFaces).toBe(0);
    expect(s.warnings ?? []).toEqual([]);
    const ps = points(s, false);
    expect(ps.length).toBeGreaterThan(0);
    expect(ps.filter((p) => Math.abs(rho(p) - (R + p[2] * t)) > 1e-3)).toEqual([]);
    const [zl, zh] = span(ps, 2);
    expect(zl).toBeCloseTo(0, 6);
    expect(zh).toBeCloseTo(h, 6);
  });
});

/** 원뿔 곡선 개체를 만드는 함수(원점·z축 (0,0,1)·x축 (1,0,0) 자리) */
type Conic = (w: StepText) => number;
const circle: Conic = (w) => w.circle([0, 0, 0], 1);
const ellipse: Conic = (w) => w.add('ELLIPSE', `'',#${w.ax2([0, 0, 0])},2.,1.`);
const hyperbola: Conic = (w) => w.add('HYPERBOLA', `'',#${w.ax2([0, 0, 0])},2.,1.`);
const parabola: Conic = (w) => w.add('PARABOLA', `'',#${w.ax2([0, 0, 0])},1.`);
/** 반축 2·1 쌍곡선의 u = 1 점: (C, S) */
const C = 2 * Math.cosh(1);
const S = Math.sinh(1);

/** 와이어 둘: (가) 곡선(z = 0)을 trims로 자른 것, (나) z = 5에서 x 0~10 선(이웃 — 늘 그림) */
function wires(curve: Conic, trims: (w: StepText) => string, angle: 'rad' | 'deg'): Uint8Array {
  const w = new StepText();
  const ctx = w.context('mm', angle);
  const a = w.add('TRIMMED_CURVE', `'',#${curve(w)},${trims(w)}`);
  const b = w.add('TRIMMED_CURVE', `'',#${w.line([0, 0, 5], [10, 0, 5])},(PARAMETER_VALUE(0.)),(PARAMETER_VALUE(1.)),.T.,.PARAMETER.`);
  const set = w.add('GEOMETRIC_CURVE_SET', `'',(#${a},#${b})`);
  w.product('wire', [set], ctx, 'GEOMETRICALLY_BOUNDED_WIREFRAME_SHAPE_REPRESENTATION');
  return w.bytes();
}
const byPar =
  (t1: string, t2: string) =>
  (): string =>
    `(PARAMETER_VALUE(${t1})),(PARAMETER_VALUE(${t2})),.T.,.PARAMETER.`;

describe('원뿔 곡선 자름 매개변수의 단위 — 원·타원은 각, 쌍곡선·포물선은 길이 없는 수(413차)', () => {
  it.each([
    { what: '원 반지름 1 · 도 파일 0~90', curve: circle, trims: byPar('0.', '90.'), angle: 'deg' as const, x: [0, 1], y: [0, 1] },
    { what: '원 반지름 1 · 라디안 파일 0~π/2', curve: circle, trims: byPar('0.', String(Math.PI / 2)), angle: 'rad' as const, x: [0, 1], y: [0, 1] },
    { what: '타원 2·1 · 도 파일 0~90', curve: ellipse, trims: byPar('0.', '90.'), angle: 'deg' as const, x: [0, 2], y: [0, 1] },
    { what: '쌍곡선 2·1 · 라디안 파일 0~1', curve: hyperbola, trims: byPar('0.', '1.'), angle: 'rad' as const, x: [2, C], y: [0, S] },
    {
      what: '쌍곡선 2·1 · 도 파일 점으로 자름(투영)',
      curve: hyperbola,
      trims: (w: StepText) => `(#${w.pt([2, 0, 0])}),(#${w.pt([C, S, 0])}),.T.,.CARTESIAN.`,
      angle: 'deg' as const,
      x: [2, C],
      y: [0, S],
    },
    { what: '포물선 1 · 라디안 파일 0~1', curve: parabola, trims: byPar('0.', '1.'), angle: 'rad' as const, x: [0, 1], y: [0, 2] },
    { what: '쌍곡선 2·1 · 도 파일 0~1', curve: hyperbola, trims: byPar('0.', '1.'), angle: 'deg' as const, x: [2, C], y: [0, S] },
    { what: '포물선 1 · 도 파일 0~1', curve: parabola, trims: byPar('0.', '1.'), angle: 'deg' as const, x: [0, 1], y: [0, 2] },
    { what: '포물선 1 · 도 파일 −2~−1', curve: parabola, trims: byPar('-2.', '-1.'), angle: 'deg' as const, x: [1, 4], y: [-4, -2] },
  ])('와이어 $what: 제자리에 그림·경고 0', ({ curve, trims, angle, x, y }) => {
    const s = open(wires(curve, trims, angle));
    const ps = points(s, true).filter((p) => Math.abs(p[2]) < 1e-6);
    const [xl, xh] = span(ps, 0);
    const [yl, yh] = span(ps, 1);
    /** 넷째 자리로 반올림(−0은 0으로) */
    const r4 = (v: number): number => Math.round(v * 1e4) / 1e4 + 0;
    expect([xl, xh, yl, yh].map(r4)).toEqual([x[0]!, x[1]!, y[0]!, y[1]!].map(r4));
    expect(s.warnings ?? []).toEqual([]);
  });
});

describe('각 단위를 곱하는 원뿔 곡선은 원·타원만(413차 재발 막기)', () => {
  const src = readFileSync(join(__dirname, '../../src/geometry.ts'), 'utf8');
  it('geometry.ts의 angleFactor를 곱하는 곡선 종류 거르개는 ANGULAR_CONICS이고, 그 집합은 원·타원뿐', () => {
    const def = /const ANGULAR_CONICS = new Set\(\[([^\]]*)\]\)/.exec(src);
    expect(def?.[1]?.replace(/\s/g, '')).toBe("'CIRCLE','ELLIPSE'");
    expect(src.split('\n').filter((l) => /\b[A-Z_]+\.has\(/.test(l) && /angleFactor|conic\b/.test(l) && !l.includes('ANGULAR_CONICS'))).toEqual([]);
  });
});
