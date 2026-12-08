/**
 * 433차: 같은 매듭 값을 되풀이해 적은 B-스플라인 매듭 벡터(같은 값 배수 합 ≤ 차수 — 432차 안 배수 검사를 지나는 꼴)가 그림을 바꾸는지 셈.
 * ISO 10303-42 constraints_param_b_spline은 매듭 값이 늘기만을 바라 같은 값 되풀이는 규격 밖이지만, 되풀이한 배수를 더한 한 매듭과
 * 펼친 매듭 벡터가 같으므로 그림도 같아야 한다. 와이어 곡선·유리 곡선·면 모서리·곡면 u·v를 합친 꼴과 점 하나하나 견주고,
 * 경고 0·빠진 면 0을 함께 지킨다(가드 — 매듭 펼치기를 바꿔 되풀이 꼴만 달리 그리거나 버리게 되면 걸린다).
 * 작은 합성 입력 — 로컬 2초 안.
 */
import type { Scene3d } from 'opencad-viewer3d/types';
import { describe, expect, it } from 'vitest';
import { type StepMeta, stepToScene } from '../../src/scene';
import { StepText } from '../stepText';

type P = [number, number, number];
type Knots = { mults: string; knots: string };
type CurveRow = { what: string; deg: number; one: Knots; rep: Knots; rational?: boolean };
type SurfRow = { what: string; deg: number; u: [Knots, Knots]; v: [Knots, Knots] };
const meta = (s: Scene3d): StepMeta => s.meta as unknown as StepMeta;

/** 조절점 수 = 배수 합 − 차수 − 1 */
const nCtrl = (deg: number, mults: string): number =>
  mults
    .replace(/[()]/g, '')
    .split(',')
    .reduce((a, b) => a + Number(b), 0) -
  deg -
  1;

/** x 0~2에 고르게, y는 0·1을 번갈아(sign으로 뒤집음) */
const zig = (n: number, sign = 1): P[] => Array.from({ length: n }, (_, i) => [(2 * i) / (n - 1), sign * (i % 2), 0] as P);

/** B_SPLINE_CURVE_WITH_KNOTS — rational이면 무게가 1·2를 번갈아 하는 RATIONAL 복합 개체 */
function curve(w: StepText, deg: number, k: Knots, rational = false, sign = 1): number {
  const n = nCtrl(deg, k.mults);
  const c = `(${zig(n, sign)
    .map((p) => `#${w.pt(p)}`)
    .join(',')})`;
  if (!rational) return w.add('B_SPLINE_CURVE_WITH_KNOTS', `'',${deg},${c},.UNSPECIFIED.,.F.,.F.,${k.mults},${k.knots},.UNSPECIFIED.`);
  const wts = `(${Array.from({ length: n }, (_, i) => (i % 2 ? '2.' : '1.')).join(',')})`;
  return w.raw(
    `(BOUNDED_CURVE() B_SPLINE_CURVE(${deg},${c},.UNSPECIFIED.,.F.,.F.) B_SPLINE_CURVE_WITH_KNOTS(${k.mults},${k.knots},.UNSPECIFIED.) CURVE() GEOMETRIC_REPRESENTATION_ITEM() RATIONAL_B_SPLINE_CURVE(${wts}) REPRESENTATION_ITEM(''))`,
  );
}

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

/** 곡선 하나만 든 와이어 */
function wire(deg: number, k: Knots, rational: boolean): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const set = w.add('GEOMETRIC_CURVE_SET', `'',(#${curve(w, deg, k, rational)})`);
  w.product('wire', [set], ctx, 'GEOMETRICALLY_BOUNDED_WIREFRAME_SHAPE_REPRESENTATION');
  return w.bytes();
}

/** 평면 z = 0 위 2×2 네모 면: 모서리 A(0,0)→B(2,0)는 곡선(y는 0·−1 번갈아), 나머지는 선 */
function squareFace(deg: number, k: Knots): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const C: P[] = [
    [0, 0, 0],
    [2, 0, 0],
    [2, 2, 0],
    [0, 2, 0],
  ];
  const V = C.map((p) => w.vertex(p));
  const es = C.map((p, i) => w.edge(V[i]!, V[(i + 1) % 4]!, i === 0 ? curve(w, deg, k, false, -1) : w.line(p, C[(i + 1) % 4]!)));
  const face = w.face([w.bound(w.loop(es.map((e) => w.oe(e, true))))], w.plane([0, 0, 0]));
  w.product('square', [w.solid([face], 'square')], ctx);
  return w.bytes();
}

/**
 * 비틀린 쌍선형 조각 면 하나(네 귀퉁이가 한 평면에 있지 않다). u 차수 deg·v 차수 1, 조절점은 두 귀퉁이 줄 사이에 고르게 —
 * 조절점이 곧은 줄 위라 곡면은 늘 같은 쌍선형 조각이고 모서리 선이 곡면 위에 놓인다
 */
function patch(deg: number, u: Knots, v: Knots): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const C: P[] = [
    [0, 0, 0],
    [10, 0, 0],
    [10, 10, 0],
    [0, 10, 5],
  ];
  const lerp = (a: P, b: P, t: number): P => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const nu = nCtrl(deg, u.mults);
  const nv = nCtrl(1, v.mults);
  const rows = Array.from({ length: nu }, (_, i) => {
    const a = lerp(C[0]!, C[3]!, i / (nu - 1));
    const b = lerp(C[1]!, C[2]!, i / (nu - 1));
    return `(${Array.from({ length: nv }, (_, j) => `#${w.pt(lerp(a, b, j / (nv - 1)))}`).join(',')})`;
  });
  const s = w.add('B_SPLINE_SURFACE_WITH_KNOTS', `'',${deg},1,(${rows.join(',')}),.UNSPECIFIED.,.F.,.F.,.F.,${u.mults},${v.mults},${u.knots},${v.knots},.UNSPECIFIED.`);
  const V = C.map((p) => w.vertex(p));
  const es = C.map((p, i) => w.edge(V[i]!, V[(i + 1) % 4]!, w.line(p, C[(i + 1) % 4]!)));
  const face = w.face([w.bound(w.loop(es.map((e) => w.oe(e, true))))], s);
  const shell = w.add('OPEN_SHELL', `'',(#${face})`);
  w.product('patch', [w.add('SHELL_BASED_SURFACE_MODEL', `'',(#${shell})`)], ctx, 'MANIFOLD_SURFACE_SHAPE_REPRESENTATION');
  return w.bytes();
}

const K = (mults: string, knots: string): Knots => ({ mults, knots });

/** one = 같은 값을 한 번에 적은 매듭, rep = 같은 값을 되풀이해 적은 매듭(펼치면 같은 벡터) */
const CURVES: CurveRow[] = [
  { what: '차수 2·안 매듭 0.5를 1 + 1로(합 2 = 차수)', deg: 2, one: K('(3,2,3)', '(0.,0.5,1.)'), rep: K('(3,1,1,3)', '(0.,0.5,0.5,1.)') },
  { what: '차수 3·안 매듭 0.5를 1 + 1 + 1로(합 3 = 차수)', deg: 3, one: K('(4,3,4)', '(0.,0.5,1.)'), rep: K('(4,1,1,1,4)', '(0.,0.5,0.5,0.5,1.)') },
  { what: '차수 3·안 매듭 0.5를 1 + 1로(합 2 < 차수)', deg: 3, one: K('(4,2,4)', '(0.,0.5,1.)'), rep: K('(4,1,1,4)', '(0.,0.5,0.5,1.)') },
  { what: '차수 2·끝 매듭 0을 1 + 2로(합 3 = 차수 + 1)', deg: 2, one: K('(3,1,3)', '(0.,0.5,1.)'), rep: K('(1,2,1,3)', '(0.,0.,0.5,1.)') },
  { what: '차수 2·양 끝·안 매듭 모두 되풀이', deg: 2, one: K('(3,2,3)', '(0.,0.5,1.)'), rep: K('(2,1,1,1,1,2)', '(0.,0.,0.5,0.5,1.,1.)') },
  { what: '차수 2·안 매듭 둘 가운데 하나만 되풀이', deg: 2, one: K('(3,2,1,3)', '(0.,0.25,0.75,1.)'), rep: K('(3,1,1,1,3)', '(0.,0.25,0.25,0.75,1.)') },
  { what: '차수 2·열린 매듭(끝 배수 1)·안 매듭 되풀이', deg: 2, one: K('(1,1,2,1,1)', '(0.,1.,2.,3.,4.)'), rep: K('(1,1,1,1,1,1)', '(0.,1.,2.,2.,3.,4.)') },
  { what: '유리 곡선 차수 2·안 매듭 0.5를 1 + 1로', deg: 2, one: K('(3,2,3)', '(0.,0.5,1.)'), rep: K('(3,1,1,3)', '(0.,0.5,0.5,1.)'), rational: true },
];

const EDGES: CurveRow[] = CURVES.slice(0, 4);

const SURFS: SurfRow[] = [
  { what: 'u 차수 2·안 매듭 0.5를 1 + 1로', deg: 2, u: [K('(3,2,3)', '(0.,0.5,1.)'), K('(3,1,1,3)', '(0.,0.5,0.5,1.)')], v: [K('(2,2)', '(0.,1.)'), K('(2,2)', '(0.,1.)')] },
  { what: 'v 끝 매듭 0을 1 + 1로(합 2 = 차수 + 1)', deg: 1, u: [K('(2,1,2)', '(0.,0.5,1.)'), K('(2,1,2)', '(0.,0.5,1.)')], v: [K('(2,2)', '(0.,1.)'), K('(1,1,2)', '(0.,0.,1.)')] },
  { what: 'u·v 모두 되풀이', deg: 2, u: [K('(3,2,3)', '(0.,0.5,1.)'), K('(3,1,1,3)', '(0.,0.5,0.5,1.)')], v: [K('(2,2)', '(0.,1.)'), K('(1,1,1,1)', '(0.,0.,1.,1.)')] },
];

describe('같은 매듭 값 되풀이(배수 합 ≤ 차수)는 합친 매듭과 같은 그림(433차 셈·가드)', () => {
  it.each(CURVES)('와이어 $what: 점이 하나하나 같고 경고 0', ({ deg, one, rep, rational }) => {
    const a = stepToScene(wire(deg, one, !!rational));
    const b = stepToScene(wire(deg, rep, !!rational));
    const pa = points(a, true);
    expect(pa.length).toBeGreaterThan(1);
    expect(pa.every((p) => p.every(Number.isFinite))).toBe(true);
    expect(points(b, true)).toEqual(pa);
    expect(a.warnings ?? []).toEqual([]);
    expect(b.warnings ?? []).toEqual([]);
  });

  it.each(EDGES)('면 모서리 $what: 곡선 모서리 점이 같고 빠진 면 0', ({ deg, one, rep }) => {
    const a = stepToScene(squareFace(deg, one));
    const b = stepToScene(squareFace(deg, rep));
    expect(meta(a).stats.failedFaces).toBe(0);
    expect(meta(b).stats.failedFaces).toBe(0);
    const pa = points(a, false);
    expect(Math.min(...pa.map((p) => p[1]))).toBeLessThan(-0.2);
    expect(points(b, false)).toEqual(pa);
    expect(b.warnings ?? []).toEqual([]);
  });

  it.each(SURFS)('곡면 $what: 삼각형·모서리 점이 같고 빠진 면 0', ({ deg, u, v }) => {
    const a = stepToScene(patch(deg, u[0], v[0]));
    const b = stepToScene(patch(deg, u[1], v[1]));
    expect(meta(a).stats.failedFaces).toBe(0);
    expect(meta(b).stats.failedFaces).toBe(0);
    const pa = points(a, false);
    expect(pa.length).toBeGreaterThan(3);
    expect(points(b, false)).toEqual(pa);
    expect(a.warnings ?? []).toEqual([]);
    expect(b.warnings ?? []).toEqual([]);
  });
});
