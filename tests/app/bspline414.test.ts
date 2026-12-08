/**
 * 414차: B-스플라인 곡선·곡면의 규격 밖 값(ISO 10303-42 WHERE 규칙).
 * - constraints_param_b_spline(b_spline_curve_with_knots WR1·b_spline_surface_with_knots WR1·WR2): 차수 ≥ 1 · 조절점 수 ≥ 차수 + 1(up_cp ≥ degree) ·
 *   배수 합 = 조절점 수 + 차수 + 1 · 매듭 값은 늘어남.
 * - rational_b_spline_curve WR1: 무게 수 = 조절점 수 · rational_b_spline_surface WR1: 무게 줄·칸 수 = 조절점 줄·칸 수 · 둘 다 WR2 무게 > 0.
 * 이미 거르던 것(차수 0·음수, 조절점 < 2·못 읽음, 매듭 값 비유한·줄어듦, 무게 0·음수)은 「지원하지 않는 개체」 — 대조로 둔다.
 * 전: 조절점 수 < 차수 + 1이면 유효 매듭 구간이 없어(U[p] ≥ U[n]) 곡선이 NaN·한 점·조절점 밖으로 그려지고, 무게 수가 조절점 수와 다르면
 * 모자란 무게를 1로 채우고 넘치는 무게를 버린 추측 곡선·곡면을 경고 없이 그렸다.
 * 후: 그런 곡선·곡면은 읽지 못한 것(「지원하지 않는 개체」)으로 — 와이어는 그 곡선만 빼고, 면 모서리는 두 꼭짓점을 잇는 선분(408차 길),
 * 곡면은 「삼각화하지 못한 면」. 배수 합이 끝 매듭만큼 모자란 파일을 양 끝 늘여 맞추는 옛 판단은 그대로(대조).
 * 재발 막기: geometry.ts nurbsCurve·nurbsSurface의 조절점 수·무게 수 검사를 소스 글로 지킨다.
 * 함수 단위·작은 합성 입력(와이어 곡선 둘·면 하나) — 로컬 2초 안.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Scene3d } from 'opencad-viewer3d/types';
import { describe, expect, it } from 'vitest';
import { type StepMeta, stepToScene } from '../../src/scene';
import { StepText } from '../stepText';

type P = [number, number, number];
const meta = (s: Scene3d): StepMeta => s.meta as unknown as StepMeta;
const warn = (s: Scene3d): string => (s.warnings ?? []).join('\n');
const UNSUPPORTED = /지원하지 않는 개체 \S+ 1개/;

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

const ids = (w: StepText, ps: P[]): string => `(${ps.map((p) => `#${w.pt(p)}`).join(',')})`;

/** B_SPLINE_CURVE_WITH_KNOTS — 무게를 주면 RATIONAL 복합 개체 */
function curve(w: StepText, deg: number, ps: P[], mults: string, knots: string, weights?: string): number {
  const c = ids(w, ps);
  if (weights === undefined) return w.add('B_SPLINE_CURVE_WITH_KNOTS', `'',${deg},${c},.UNSPECIFIED.,.F.,.F.,${mults},${knots},.UNSPECIFIED.`);
  return w.raw(
    `(BOUNDED_CURVE() B_SPLINE_CURVE(${deg},${c},.UNSPECIFIED.,.F.,.F.) B_SPLINE_CURVE_WITH_KNOTS(${mults},${knots},.UNSPECIFIED.) CURVE() GEOMETRIC_REPRESENTATION_ITEM() RATIONAL_B_SPLINE_CURVE(${weights}) REPRESENTATION_ITEM(''))`,
  );
}

/** 아치 (0,0,0)·(1,1,0)·(2,0,0) — 차수 2면 x 0~2 */
const ARCH: P[] = [
  [0, 0, 0],
  [1, 1, 0],
  [2, 0, 0],
];

/** 이웃 선(z = 5에서 x 0~10 — 늘 그림) */
function neighbour(w: StepText): number {
  return w.add('TRIMMED_CURVE', `'',#${w.line([0, 0, 5], [10, 0, 5])},(PARAMETER_VALUE(0.)),(PARAMETER_VALUE(1.)),.T.,.PARAMETER.`);
}

/** 와이어 둘: (가) 곡선(z = 0), (나) 이웃 선 */
function wires(make: (w: StepText) => number): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const set = w.add('GEOMETRIC_CURVE_SET', `'',(#${make(w)},#${neighbour(w)})`);
  w.product('wire', [set], ctx, 'GEOMETRICALLY_BOUNDED_WIREFRAME_SHAPE_REPRESENTATION');
  return w.bytes();
}

function wirePoints(s: Scene3d): { curve: P[]; next: P[] } {
  const ps = points(s, true);
  return { curve: ps.filter((p) => Math.abs(p[2]) < 1e-6), next: ps.filter((p) => Math.abs(p[2] - 5) < 1e-6) };
}

/**
 * 비틀린 쌍선형 조각 면 하나(네 귀퉁이가 한 평면에 있지 않다 — 곡면을 못 읽으면 평면으로 대신 그릴 수 없어 「삼각화하지 못한 면」).
 * `surf`는 조절점 글(2×2)을 받아 곡면 개체를 만든다
 */
function patch(surf: (w: StepText, ctrl: string) => number): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const C: P[] = [
    [0, 0, 0],
    [10, 0, 0],
    [10, 10, 0],
    [0, 10, 5],
  ];
  const ctrl = `((#${w.pt(C[0]!)},#${w.pt(C[1]!)}),(#${w.pt(C[3]!)},#${w.pt(C[2]!)}))`;
  const s = surf(w, ctrl);
  const V = C.map((p) => w.vertex(p));
  const es = C.map((p, i) => w.edge(V[i]!, V[(i + 1) % 4]!, w.line(p, C[(i + 1) % 4]!)));
  const face = w.face([w.bound(w.loop(es.map((e) => w.oe(e, true))))], s);
  const shell = w.add('OPEN_SHELL', `'',(#${face})`);
  w.product('patch', [w.add('SHELL_BASED_SURFACE_MODEL', `'',(#${shell})`)], ctx, 'MANIFOLD_SURFACE_SHAPE_REPRESENTATION');
  return w.bytes();
}

/** B_SPLINE_SURFACE_WITH_KNOTS 2×2 조절점 — 무게를 주면 RATIONAL 복합 개체 */
const surface =
  (du: number, um: string, weights?: string) =>
  (w: StepText, ctrl: string): number =>
    weights === undefined
      ? w.add('B_SPLINE_SURFACE_WITH_KNOTS', `'',${du},1,${ctrl},.UNSPECIFIED.,.F.,.F.,.F.,${um},(2,2),(0.,1.),(0.,1.),.UNSPECIFIED.`)
      : w.raw(
          `(BOUNDED_SURFACE() B_SPLINE_SURFACE(${du},1,${ctrl},.UNSPECIFIED.,.F.,.F.,.F.) B_SPLINE_SURFACE_WITH_KNOTS(${um},(2,2),(0.,1.),(0.,1.),.UNSPECIFIED.) GEOMETRIC_REPRESENTATION_ITEM() RATIONAL_B_SPLINE_SURFACE(${weights}) REPRESENTATION_ITEM('') SURFACE())`,
        );

/** 평면 z = 0 위 2×2 네모 면: 아래 모서리 A(0,0)→B(2,0)는 `bottom`이 만든 곡선, 나머지는 선 */
function squareFace(bottom: (w: StepText) => number): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const C: P[] = [
    [0, 0, 0],
    [2, 0, 0],
    [2, 2, 0],
    [0, 2, 0],
  ];
  const V = C.map((p) => w.vertex(p));
  const es = C.map((p, i) => w.edge(V[i]!, V[(i + 1) % 4]!, i === 0 ? bottom(w) : w.line(p, C[(i + 1) % 4]!)));
  const face = w.face([w.bound(w.loop(es.map((e) => w.oe(e, true))))], w.plane([0, 0, 0]));
  w.product('square', [w.solid([face], 'square')], ctx);
  return w.bytes();
}

describe('규격 안 B-스플라인·이미 세던 꼴은 옛 동작 그대로(대조, 414차)', () => {
  it.each<{ what: string; make: (w: StepText) => number }>([
    { what: '차수 2·조절점 3', make: (w) => curve(w, 2, ARCH, '(3,3)', '(0.,1.)') },
    { what: '차수 1·조절점 2(조절점 = 차수 + 1)', make: (w) => curve(w, 1, [ARCH[0]!, ARCH[2]!], '(2,2)', '(0.,1.)') },
    { what: '유리 무게 셋(조절점 셋)', make: (w) => curve(w, 2, ARCH, '(3,3)', '(0.,1.)', '(1.,2.,1.)') },
    { what: '배수 합이 끝 매듭만큼 모자람(양 끝 늘여 맞춤 — 옛 판단)', make: (w) => curve(w, 2, ARCH, '(2,2)', '(0.,1.)') },
    { what: 'BEZIER_CURVE 차수 2·조절점 3', make: (w) => w.add('BEZIER_CURVE', `'',2,${ids(w, ARCH)},.UNSPECIFIED.,.F.,.F.`) },
  ])('와이어 $what: x 0~2에 그림·경고 0', ({ make }) => {
    const s = stepToScene(wires(make));
    const { curve: ps } = wirePoints(s);
    expect(ps.length).toBeGreaterThan(1);
    expect(ps.every((p) => p.every(Number.isFinite))).toBe(true);
    const [xl, xh] = span(ps, 0);
    expect(xl).toBeCloseTo(0, 6);
    expect(xh).toBeCloseTo(2, 6);
    expect(s.warnings ?? []).toEqual([]);
  });

  it.each<{ what: string; make: (w: StepText) => number }>([
    { what: '차수 0', make: (w) => curve(w, 0, ARCH, '(1,1,1)', '(0.,0.5,1.)') },
    { what: '차수 −1', make: (w) => curve(w, -1, ARCH, '(1,1)', '(0.,1.)') },
    { what: '무게 0', make: (w) => curve(w, 2, ARCH, '(3,3)', '(0.,1.)', '(1.,0.,1.)') },
    { what: '무게 음수', make: (w) => curve(w, 2, ARCH, '(3,3)', '(0.,1.)', '(1.,-2.,1.)') },
    { what: '매듭이 줄어듦', make: (w) => curve(w, 2, ARCH, '(3,3)', '(1.,0.)') },
  ])('와이어 $what: 이미 「지원하지 않는 개체」 — 곡선만 빼고 한 번만 셈', ({ make }) => {
    const s = stepToScene(wires(make));
    const { curve: ps, next } = wirePoints(s);
    expect(ps).toEqual([]);
    expect(span(next, 0)).toEqual([0, 10]);
    expect(warn(s)).toMatch(UNSUPPORTED);
    expect(warn(s)).not.toContain('읽지 못해 뺀 부분');
  });

  it.each<{ what: string; du: number; um: string; weights?: string }>([
    { what: '차수 1×1·조절점 2×2', du: 1, um: '(2,2)' },
    { what: '유리 무게 2×2', du: 1, um: '(2,2)', weights: '((1.,3.),(1.,1.))' },
  ])('곡면 $what: 비틀린 조각을 그림(빠진 면 0)', ({ du, um, weights }) => {
    const s = stepToScene(patch(surface(du, um, weights)));
    expect(meta(s).stats.failedFaces).toBe(0);
    expect(s.warnings ?? []).toEqual([]);
  });

  it('면 모서리 차수 2·조절점 3: 아치 모서리 그대로(y 0~1 — 선분 아님)', () => {
    const s = stepToScene(squareFace((w) => curve(w, 2, ARCH.map(([x, y]) => [x, -y, 0] as P), '(3,3)', '(0.,1.)')));
    expect(meta(s).stats.failedFaces).toBe(0);
    expect(span(points(s, false), 1)[0]).toBeLessThan(-0.4);
  });
});

describe('규격 밖 B-스플라인은 읽지 못한 것으로 — 추측 그림 0(414차)', () => {
  it.each<{ what: string; make: (w: StepText) => number }>([
    { what: '차수 3·조절점 2(배수 합은 맞음)', make: (w) => curve(w, 3, [ARCH[0]!, ARCH[2]!], '(3,3)', '(0.,1.)') },
    { what: '차수 3·조절점 3(배수 합은 맞음)', make: (w) => curve(w, 3, ARCH, '(3,4)', '(0.,1.)') },
    { what: 'BEZIER_CURVE 차수 3·조절점 2', make: (w) => w.add('BEZIER_CURVE', `'',3,${ids(w, [ARCH[0]!, ARCH[2]!])},.UNSPECIFIED.,.F.,.F.`) },
    { what: 'UNIFORM_CURVE 차수 2·조절점 2', make: (w) => w.add('UNIFORM_CURVE', `'',2,${ids(w, [ARCH[0]!, ARCH[2]!])},.UNSPECIFIED.,.F.,.F.`) },
    { what: '유리 무게 둘 < 조절점 셋', make: (w) => curve(w, 2, ARCH, '(3,3)', '(0.,1.)', '(1.,5.)') },
    { what: '유리 무게 넷 > 조절점 셋', make: (w) => curve(w, 2, ARCH, '(3,3)', '(0.,1.)', '(5.,1.,1.,1.)') },
  ])('와이어 $what: 그 곡선만 빼고 이웃 선은 그림, 「지원하지 않는 개체」 한 번', ({ make }) => {
    const s = stepToScene(wires(make));
    const { curve: ps, next } = wirePoints(s);
    expect(ps).toEqual([]);
    expect(span(next, 0)).toEqual([0, 10]);
    expect(warn(s)).toMatch(UNSUPPORTED);
    expect(warn(s)).not.toContain('읽지 못해 뺀 부분');
  });

  it.each<{ what: string; du: number; um: string; weights?: string }>([
    { what: 'u 차수 2·조절점 2×2(배수 합은 맞음)', du: 2, um: '(3,2)' },
    { what: '유리 무게 줄 하나(조절점 두 줄)', du: 1, um: '(2,2)', weights: '((1.,3.))' },
    { what: '유리 무게 칸 하나(조절점 두 칸)', du: 1, um: '(2,2)', weights: '((1.),(3.))' },
    { what: '유리 무게 세 줄(조절점 두 줄)', du: 1, um: '(2,2)', weights: '((3.,1.),(1.,1.),(1.,1.))' },
  ])('곡면 $what: 「삼각화하지 못한 면」·「지원하지 않는 개체」', ({ du, um, weights }) => {
    const s = stepToScene(patch(surface(du, um, weights)));
    expect(meta(s).stats.failedFaces).toBe(1);
    expect(warn(s)).toMatch(UNSUPPORTED);
  });

  it('면 모서리 차수 3·조절점 2: 두 꼭짓점을 잇는 선분(408차 길) — 면은 그대로, 좌표 유한(전에도 같음 — 대조)', () => {
    const s = stepToScene(squareFace((w) => curve(w, 3, [ARCH[0]!, ARCH[2]!], '(3,3)', '(0.,1.)')));
    expect(meta(s).stats.failedFaces).toBe(0);
    const ps = points(s, false);
    expect(ps.length).toBeGreaterThan(0);
    expect(ps.every((p) => p.every(Number.isFinite))).toBe(true);
    expect(span(ps, 0)).toEqual([0, 2]);
    expect(span(ps, 1)).toEqual([0, 2]);
  });
});

describe('조절점 수·무게 수 검사(414차 재발 막기)', () => {
  const geo = readFileSync(join(__dirname, '../../src/geometry.ts'), 'utf8');
  const body = (head: string): string => {
    const start = geo.indexOf(head);
    expect(start).toBeGreaterThan(0);
    return geo.slice(start, geo.indexOf('\n  }\n', start));
  };

  it('nurbsCurve: 조절점 수 ≥ 차수 + 1 · 무게 수 = 조절점 수', () => {
    const b = body("  private nurbsCurve(e: StepEntity): NurbsCurve | 'unread' | null {");
    expect(b).toContain('n < degree + 1');
    expect(b).toContain('weights.length !== n');
  });

  it('nurbsSurface: u·v 조절점 수 ≥ 차수 + 1 · 무게 줄·칸 수 = 조절점 줄·칸 수', () => {
    const b = body("  private nurbsSurface(e: StepEntity): NurbsSurface | 'unread' | null {");
    expect(b).toContain('nu < du + 1');
    expect(b).toContain('nv < dv + 1');
    expect(b).toContain('w.length !== nu');
    expect(b).toContain('row.length !== nv');
  });
});
