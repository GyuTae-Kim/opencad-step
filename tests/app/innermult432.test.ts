/**
 * 432차: B-스플라인 안 매듭 배수 > 차수(ISO 10303-42 constraints_param_b_spline — 처음·끝 값 밖 매듭의 배수 ≤ 차수, 매듭 값은 늘어남).
 * 전: 안 배수가 차수 + 1이면 곡선이 그 매듭에서 끊기고(차수 + 1을 넘으면 조절점까지 건너뜀) 그린 선·면이 끊긴 두 토막을
 *     없는 선분·띠로 이었다 — 경고 없이. 같은 매듭 값을 되풀이해 적어 배수 합이 차수를 넘는 꼴도 같다.
 * 후: 그런 곡선·곡면은 414차와 같은 길(「지원하지 않는 개체」) — 와이어는 그 곡선만 빼고, 면 모서리는 두 꼭짓점을 잇는 선분(408차 길),
 *     곡면은 「삼각화하지 못한 면」. 안 배수 = 차수(C0)·되풀이 합 ≤ 차수·끝 매듭 값 되풀이·끝 배수 1(열린 매듭)·배수 0 매듭은 옛 동작 그대로(대조).
 * 재발 막기: nurbs.ts expandKnots의 안 배수 검사를 소스 글로 지킨다.
 * 작은 합성 입력(와이어 곡선 둘·면 하나) — 로컬 2초 안.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Scene3d } from 'opencad-viewer3d/types';
import { describe, expect, it } from 'vitest';
import { type StepMeta, stepToScene } from '../../src/scene';
import { StepText } from '../stepText';

type P = [number, number, number];
type Row = { what: string; deg: number; mults: string; knots: string; rational?: boolean; x?: [number, number] };
const meta = (s: Scene3d): StepMeta => s.meta as unknown as StepMeta;
const warn = (s: Scene3d): string => (s.warnings ?? []).join('\n');
const UNSUPPORTED = /지원하지 않는 개체 \S+ 1개/;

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

/** B_SPLINE_CURVE_WITH_KNOTS — rational이면 무게 모두 1인 RATIONAL 복합 개체 */
function curve(w: StepText, r: Row, sign = 1): number {
  const n = nCtrl(r.deg, r.mults);
  const c = `(${zig(n, sign)
    .map((p) => `#${w.pt(p)}`)
    .join(',')})`;
  if (!r.rational) return w.add('B_SPLINE_CURVE_WITH_KNOTS', `'',${r.deg},${c},.UNSPECIFIED.,.F.,.F.,${r.mults},${r.knots},.UNSPECIFIED.`);
  const wts = `(${Array.from({ length: n }, () => '1.').join(',')})`;
  return w.raw(
    `(BOUNDED_CURVE() B_SPLINE_CURVE(${r.deg},${c},.UNSPECIFIED.,.F.,.F.) B_SPLINE_CURVE_WITH_KNOTS(${r.mults},${r.knots},.UNSPECIFIED.) CURVE() GEOMETRIC_REPRESENTATION_ITEM() RATIONAL_B_SPLINE_CURVE(${wts}) REPRESENTATION_ITEM(''))`,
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

/** 와이어 둘: (가) 곡선(z = 0), (나) 이웃 선(z = 5에서 x 0~10 — 늘 그림) */
function wires(r: Row): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const next = w.add('TRIMMED_CURVE', `'',#${w.line([0, 0, 5], [10, 0, 5])},(PARAMETER_VALUE(0.)),(PARAMETER_VALUE(1.)),.T.,.PARAMETER.`);
  const set = w.add('GEOMETRIC_CURVE_SET', `'',(#${curve(w, r)},#${next})`);
  w.product('wire', [set], ctx, 'GEOMETRICALLY_BOUNDED_WIREFRAME_SHAPE_REPRESENTATION');
  return w.bytes();
}

function wirePoints(s: Scene3d): { curve: P[]; next: P[] } {
  const ps = points(s, true);
  return { curve: ps.filter((p) => Math.abs(p[2]) < 1e-6), next: ps.filter((p) => Math.abs(p[2] - 5) < 1e-6) };
}

/**
 * 비틀린 쌍선형 조각 면 하나(네 귀퉁이가 한 평면에 있지 않다 — 곡면을 못 읽으면 평면으로 대신 그릴 수 없어 「삼각화하지 못한 면」).
 * u 차수 1 — u 배수·매듭을 받아 조절점 줄을 두 귀퉁이 줄 사이에 고르게 둔다(v는 차수 1·두 칸)
 */
function patch(um: string, uk: string): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const C: P[] = [
    [0, 0, 0],
    [10, 0, 0],
    [10, 10, 0],
    [0, 10, 5],
  ];
  const lerp = (a: P, b: P, t: number): P => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const nu = nCtrl(1, um);
  const rows = Array.from({ length: nu }, (_, i) => {
    const t = i / (nu - 1);
    return `(#${w.pt(lerp(C[0]!, C[3]!, t))},#${w.pt(lerp(C[1]!, C[2]!, t))})`;
  });
  const s = w.add('B_SPLINE_SURFACE_WITH_KNOTS', `'',1,1,(${rows.join(',')}),.UNSPECIFIED.,.F.,.F.,.F.,${um},(2,2),${uk},(0.,1.),.UNSPECIFIED.`);
  const V = C.map((p) => w.vertex(p));
  const es = C.map((p, i) => w.edge(V[i]!, V[(i + 1) % 4]!, w.line(p, C[(i + 1) % 4]!)));
  const face = w.face([w.bound(w.loop(es.map((e) => w.oe(e, true))))], s);
  const shell = w.add('OPEN_SHELL', `'',(#${face})`);
  w.product('patch', [w.add('SHELL_BASED_SURFACE_MODEL', `'',(#${shell})`)], ctx, 'MANIFOLD_SURFACE_SHAPE_REPRESENTATION');
  return w.bytes();
}

/** 평면 z = 0 위 2×2 네모 면: 모서리 A(0,0)→B(2,0)는 r 곡선(y는 0·−1 번갈아), 나머지는 선 */
function squareFace(r: Row): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const C: P[] = [
    [0, 0, 0],
    [2, 0, 0],
    [2, 2, 0],
    [0, 2, 0],
  ];
  const V = C.map((p) => w.vertex(p));
  const es = C.map((p, i) => w.edge(V[i]!, V[(i + 1) % 4]!, i === 0 ? curve(w, r, -1) : w.line(p, C[(i + 1) % 4]!)));
  const face = w.face([w.bound(w.loop(es.map((e) => w.oe(e, true))))], w.plane([0, 0, 0]));
  w.product('square', [w.solid([face], 'square')], ctx);
  return w.bytes();
}

/** 규격 안(또는 그림이 규격 안 곡선과 같은) 매듭 — 옛 동작 그대로 */
const GOOD_WIRES: Row[] = [
  { what: '차수 2·안 배수 2(= 차수, C0)', deg: 2, mults: '(3,2,3)', knots: '(0.,0.5,1.)', x: [0, 2] },
  { what: '차수 1·안 배수 1', deg: 1, mults: '(2,1,2)', knots: '(0.,0.5,1.)', x: [0, 2] },
  { what: '같은 매듭 값 되풀이 — 안 배수 합 2 = 차수', deg: 2, mults: '(3,1,1,3)', knots: '(0.,0.5,0.5,1.)', x: [0, 2] },
  { what: '끝 매듭 값 되풀이 — 끝 배수 합 3 = 차수 + 1', deg: 2, mults: '(1,2,1,3)', knots: '(0.,0.,0.5,1.)', x: [0, 2] },
  { what: '끝 배수 1(열린 매듭)', deg: 2, mults: '(1,1,1,1,1,1)', knots: '(0.,1.,2.,3.,4.,5.)', x: [0.5, 1.5] },
  { what: '배수 0 매듭(429차가 뺀 거리 — 옛 동작)', deg: 2, mults: '(0,3,3)', knots: '(0.,0.5,1.)', x: [0, 2] },
];

/** 안 배수 > 차수 — 끊긴 곡선 */
const BAD_WIRES: Row[] = [
  { what: '차수 1·안 배수 2(= 차수 + 1)', deg: 1, mults: '(2,2,2)', knots: '(0.,0.5,1.)' },
  { what: '차수 2·안 배수 3(= 차수 + 1)', deg: 2, mults: '(3,3,3)', knots: '(0.,0.5,1.)' },
  { what: '차수 2·안 배수 4(> 차수 + 1 — 조절점 건너뜀)', deg: 2, mults: '(3,4,3)', knots: '(0.,0.5,1.)' },
  { what: '같은 매듭 값 되풀이 — 안 배수 합 3 > 차수 2', deg: 2, mults: '(3,2,1,3)', knots: '(0.,0.5,0.5,1.)' },
  { what: '유리 곡선 차수 2·안 배수 3', deg: 2, mults: '(3,3,3)', knots: '(0.,0.5,1.)', rational: true },
];

const EDGE_GOOD: Row = { what: '차수 2·안 배수 2', deg: 2, mults: '(3,2,3)', knots: '(0.,0.5,1.)' };
const EDGE_BAD: Row = { what: '차수 2·안 배수 3', deg: 2, mults: '(3,3,3)', knots: '(0.,0.5,1.)' };

describe('규격 안 매듭은 옛 동작 그대로(대조, 432차)', () => {
  it.each(GOOD_WIRES)('와이어 $what: 그림·경고 0', ({ x, ...r }) => {
    const s = stepToScene(wires({ ...r }));
    const { curve: ps } = wirePoints(s);
    expect(ps.length).toBeGreaterThan(1);
    expect(ps.every((p) => p.every(Number.isFinite))).toBe(true);
    const [xl, xh] = span(ps, 0);
    expect(xl).toBeCloseTo(x![0], 6);
    expect(xh).toBeCloseTo(x![1], 6);
    expect(s.warnings ?? []).toEqual([]);
  });

  it('곡면 u 차수 1·안 배수 1: 비틀린 조각을 그림(빠진 면 0)', () => {
    const s = stepToScene(patch('(2,1,2)', '(0.,0.5,1.)'));
    expect(meta(s).stats.failedFaces).toBe(0);
    expect(s.warnings ?? []).toEqual([]);
  });

  it(`면 모서리 ${EDGE_GOOD.what}: 곡선 모서리 그대로(선분 아님)`, () => {
    const s = stepToScene(squareFace(EDGE_GOOD));
    expect(meta(s).stats.failedFaces).toBe(0);
    expect(span(points(s, false), 1)[0]).toBeLessThan(-0.2);
    expect(s.warnings ?? []).toEqual([]);
  });
});

describe('안 배수 > 차수인 B-스플라인은 읽지 못한 것으로 — 끊긴 토막을 잇는 그림 0(432차)', () => {
  it.each(BAD_WIRES)('와이어 $what: 그 곡선만 빼고 이웃 선은 그림, 「지원하지 않는 개체」 한 번', (r) => {
    const s = stepToScene(wires(r));
    const { curve: ps, next } = wirePoints(s);
    expect(ps).toEqual([]);
    expect(span(next, 0)).toEqual([0, 10]);
    expect(warn(s)).toMatch(UNSUPPORTED);
    expect(warn(s)).not.toContain('읽지 못해 뺀 부분');
  });

  it('곡면 u 차수 1·안 배수 2(= 차수 + 1): 「삼각화하지 못한 면」·「지원하지 않는 개체」', () => {
    const s = stepToScene(patch('(2,2,2)', '(0.,0.5,1.)'));
    expect(meta(s).stats.failedFaces).toBe(1);
    expect(warn(s)).toMatch(UNSUPPORTED);
  });

  it(`면 모서리 ${EDGE_BAD.what}: 두 꼭짓점을 잇는 선분(408차 길) — 면은 그대로, 「지원하지 않는 개체」`, () => {
    const s = stepToScene(squareFace(EDGE_BAD));
    expect(meta(s).stats.failedFaces).toBe(0);
    const ps = points(s, false);
    expect(ps.length).toBeGreaterThan(0);
    expect(ps.every((p) => p.every(Number.isFinite))).toBe(true);
    expect(span(ps, 1)).toEqual([0, 2]);
    expect(warn(s)).toMatch(UNSUPPORTED);
  });
});

describe('안 매듭 배수 검사(432차 재발 막기)', () => {
  it('expandKnots: 처음·끝 값 밖 매듭의 배수 합 > 차수면 빈 벡터', () => {
    const src = readFileSync(join(__dirname, '../../src/nurbs.ts'), 'utf8');
    const start = src.indexOf('export function expandKnots(');
    expect(start).toBeGreaterThan(0);
    const body = src.slice(start, src.indexOf('\n}\n', start));
    expect(body).toContain('432차');
    expect(body).toContain('run > degree');
  });
});
