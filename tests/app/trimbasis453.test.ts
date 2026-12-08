/**
 * 453차: 와이어(선 형상·PMI) 쪽 곡선의 값을 읽지 못한 꼴이 「지원하지 않는 개체」로 세어지거나 현으로 그려지던 자리.
 * - 자른 곡선(TRIMMED_CURVE)의 바탕이 곡면 위 곡선(SURFACE_CURVE·SEAM_CURVE)이고 그 3D 곡선이 조절점을 읽지 못한 B-스플라인이면,
 *   바탕을 모서리 쪽으로 읽어 「지원하지 않는 개체 B_SPLINE_CURVE_WITH_KNOTS」로 셌다(451차 길을 비켜 감).
 * - 자른 곡선 안 자른 곡선의 끝 바탕이 조절점을 읽지 못한 B-스플라인이어도 같은 길.
 * - 자른 곡선의 바탕이 합성 곡선이고 가운데 토막 개체가 없으면 모서리 쪽은 그 토막을 건너뛰어 앞뒤 토막을 현으로 이었다(412차 와이어 길을 비켜 감).
 * - 곡면 위 곡선의 곁 형상(associated_geometry — PCURVE 또는 곡면, ISO 10303-42 pcurve_or_surface)이 평면이면, 3D 곡선을 읽지 못했을 때
 *   평면을 곡선으로 읽어 「지원하지 않는 개체 PLANE」으로 셌다(이 앱은 평면을 읽는다).
 * 후: 그 곡선만 빼고 「읽지 못해 뺀 부분」으로 센다(이웃 선은 그대로, 겹셈 0). 읽을 수 있는 꼴 · 반지름 음수 원(411차) · 면 모서리(450차 판단 거리)는 그대로.
 * 함수 단위·작은 합성 입력(와이어 곡선 둘·면 하나) — 로컬 2초 안.
 */
import type { Scene3d } from 'opencad-viewer3d/types';
import { describe, expect, it } from 'vitest';
import { type StepMeta, stepToScene } from '../../src/scene';
import { StepText } from '../stepText';

type P = [number, number, number];
type Make = (w: StepText) => number;
const meta = (s: Scene3d): StepMeta => s.meta as unknown as StepMeta;
const warn = (s: Scene3d): string => (s.warnings ?? []).join('\n');
/** 파일에 없는 개체 */
const MISSING = '#999999';
const UNREAD = '읽지 못해 뺀 부분 1곳';
const UNSUPPORTED_ANY = /지원하지 않는 개체/;
const UNSUPPORTED_BSPLINE = '지원하지 않는 개체 B_SPLINE_CURVE_WITH_KNOTS 1개';

/** 와이어 선의 점 모두 */
function linePoints(s: Scene3d): P[] {
  const out: P[] = [];
  for (const l of s.lines) {
    const p = l.positions;
    const o = l.origin;
    for (let i = 0; i + 2 < p.length; i += 3) out.push([p[i]! + (o?.[0] ?? 0), p[i + 1]! + (o?.[1] ?? 0), p[i + 2]! + (o?.[2] ?? 0)]);
  }
  return out;
}

/** 점들의 x 가장 작은 값과 가장 큰 값 */
function spanX(ps: P[]): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (const p of ps) {
    lo = Math.min(lo, p[0]);
    hi = Math.max(hi, p[0]);
  }
  return [lo, hi];
}

/** 조절점 둘: (0,0,0)과 `second`(글 그대로 — 없는 개체 · 못 읽는 점 · 읽을 수 있는 점) */
const two = (w: StepText, second: string): string => `(#${w.pt([0, 0, 0])},${second})`;
/** 좌표가 수가 아닌 점 */
const badPt = (w: StepText): string => `#${w.add('CARTESIAN_POINT', `'',(2.,$,0.)`)}`;
const goodPt = (w: StepText): string => `#${w.pt([2, 0, 0])}`;

/** 차수 1 B_SPLINE_CURVE_WITH_KNOTS(단순 꼴) */
const simple = (w: StepText, ctrl: string): number =>
  w.add('B_SPLINE_CURVE_WITH_KNOTS', `'',1,${ctrl},.UNSPECIFIED.,.F.,.F.,(2,2),(0.,1.),.UNSPECIFIED.`);
/** 매개변수 t0~t1로 자른 곡선 */
const trimmed = (w: StepText, c: number, t1 = 1): number =>
  w.add('TRIMMED_CURVE', `'',#${c},(PARAMETER_VALUE(0.)),(PARAMETER_VALUE(${t1.toFixed(1)})),.T.,.PARAMETER.`);
/** 곡면 위 곡선 꼴(3D 곡선 `c3`, 곁 형상 = 평면 z = 0) */
const onPlane = (w: StepText, type: string, c3: number): number => w.add(type, `'',#${c3},(#${w.plane([0, 0, 0])}),.CURVE_3D.`);
/** 합성 곡선 토막 */
const seg = (w: StepText, a: P, b: P): string => `#${w.add('COMPOSITE_CURVE_SEGMENT', `.CONTINUOUS.,.T.,#${trimmed(w, w.line(a, b))}`)}`;
/** 합성 곡선(토막 글 그대로) */
const composite = (w: StepText, segs: string[]): number => w.add('COMPOSITE_CURVE', `'',(${segs.join(',')}),.F.`);

/** 이웃 선(z = 5에서 x 0~10 — 늘 그림) */
const neighbour = (w: StepText): number => trimmed(w, w.line([0, 0, 5], [10, 0, 5]));

/** 와이어 둘: (가) 곡선(z = 0), (나) 이웃 선 */
function wires(make: Make): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const set = w.add('GEOMETRIC_CURVE_SET', `'',(#${make(w)},#${neighbour(w)})`);
  w.product('wire', [set], ctx, 'GEOMETRICALLY_BOUNDED_WIREFRAME_SHAPE_REPRESENTATION');
  return w.bytes();
}

/** 곡선 와이어(z = 0)의 점과 이웃 선(z = 5)의 점 */
function wirePoints(s: Scene3d): { curve: P[]; next: P[] } {
  const ps = linePoints(s);
  return { curve: ps.filter((p) => Math.abs(p[2]) < 1e-6), next: ps.filter((p) => Math.abs(p[2] - 5) < 1e-6) };
}

/** 평면 z = 0 위 2×2 네모 면: 모서리 A(0,0)→B(2,0)는 `bottom`이 만든 곡선, 나머지는 선 */
function squareFace(bottom: Make): Uint8Array {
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

/** 값을 읽지 못한 와이어 곡선 꼴(바탕 사슬 · 곁 형상) */
const UNREAD_WIRES: { what: string; make: Make }[] = [
  { what: '곡면 위 곡선 · 3D = 조절점 개체 없는 B-스플라인 · 곁 형상 평면', make: (w) => onPlane(w, 'SURFACE_CURVE', simple(w, two(w, MISSING))) },
  { what: '곡면 위 곡선 · 3D = 반지름 음수 원 · 곁 형상 평면', make: (w) => onPlane(w, 'SURFACE_CURVE', w.circle([0, 0, 0], -1)) },
  { what: '자른 곡선 · 바탕 = 곡면 위 곡선(조절점 개체 없음)', make: (w) => trimmed(w, onPlane(w, 'SURFACE_CURVE', simple(w, two(w, MISSING)))) },
  { what: '자른 곡선 · 바탕 = 곡면 위 곡선(조절점 좌표가 수가 아님)', make: (w) => trimmed(w, onPlane(w, 'SURFACE_CURVE', simple(w, two(w, badPt(w))))) },
  { what: '자른 곡선 · 바탕 = SEAM_CURVE(조절점 개체 없음)', make: (w) => trimmed(w, onPlane(w, 'SEAM_CURVE', simple(w, two(w, MISSING)))) },
  { what: '자른 곡선 안 자른 곡선 · 끝 바탕 = 조절점 개체 없는 B-스플라인', make: (w) => trimmed(w, trimmed(w, simple(w, two(w, MISSING)))) },
  {
    what: '자른 곡선 · 바탕 = 합성 곡선(가운데 토막 개체 없음)',
    make: (w) => trimmed(w, composite(w, [seg(w, [0, 0, 0], [1, 0, 0]), MISSING, seg(w, [1, 1, 0], [2, 1, 0])]), 3),
  },
];

/** 읽을 수 있는 같은 꼴(대조 — x 0~2에 그림 · 경고 0) */
const GOOD_WIRES: { what: string; make: Make }[] = [
  { what: '곡면 위 곡선 · 3D = B-스플라인 · 곁 형상 평면', make: (w) => onPlane(w, 'SURFACE_CURVE', simple(w, two(w, goodPt(w)))) },
  { what: '자른 곡선 · 바탕 = 곡면 위 곡선(B-스플라인)', make: (w) => trimmed(w, onPlane(w, 'SURFACE_CURVE', simple(w, two(w, goodPt(w))))) },
  { what: '자른 곡선 안 자른 곡선 · 끝 바탕 = B-스플라인', make: (w) => trimmed(w, trimmed(w, simple(w, two(w, goodPt(w))))) },
  { what: '자른 곡선 · 바탕 = 합성 곡선(토막 둘)', make: (w) => trimmed(w, composite(w, [seg(w, [0, 0, 0], [1, 0, 0]), seg(w, [1, 0, 0], [2, 0, 0])]), 2) },
];

describe('값을 읽지 못한 와이어 곡선은 바탕 사슬 · 곁 형상과 상관없이 「읽지 못해 뺀 부분」으로 센다(453차)', () => {
  it.each(UNREAD_WIRES)('와이어 $what: 그 곡선만 빼고 이웃 선은 그림, 「읽지 못해 뺀 부분 1곳」 · 「지원하지 않는 개체」 0', ({ make }) => {
    const s = stepToScene(wires(make));
    const { curve, next } = wirePoints(s);
    expect(curve).toEqual([]);
    expect(spanX(next)).toEqual([0, 10]);
    expect(warn(s)).toContain(UNREAD);
    expect(warn(s)).not.toMatch(UNSUPPORTED_ANY);
  });
});

describe('읽을 수 있는 꼴 · 원 바탕 · 면 모서리는 옛 동작 그대로(대조, 453차)', () => {
  it.each(GOOD_WIRES)('와이어 $what: x 0~2에 그림 · 경고 0', ({ make }) => {
    const s = stepToScene(wires(make));
    const { curve } = wirePoints(s);
    expect(curve.length).toBeGreaterThan(1);
    const [lo, hi] = spanX(curve);
    expect(lo).toBeCloseTo(0, 6);
    expect(hi).toBeCloseTo(2, 6);
    expect(s.warnings ?? []).toEqual([]);
  });

  it('자른 곡선 안 자른 곡선 · 끝 바탕 = 반지름 음수 원(411차 길)은 「읽지 못해 뺀 부분 1곳」 그대로(겹셈 0)', () => {
    const s = stepToScene(wires((w) => trimmed(w, trimmed(w, w.circle([0, 0, 0], -1)))));
    expect(wirePoints(s).curve).toEqual([]);
    expect(warn(s)).toContain(UNREAD);
    expect(warn(s)).not.toMatch(UNSUPPORTED_ANY);
  });

  it('면 모서리의 곡면 위 곡선(3D = 조절점 개체 없는 B-스플라인): 빠진 면 0 · 「지원하지 않는 개체」 그대로(경고 길 판단 거리)', () => {
    const s = stepToScene(squareFace((w) => onPlane(w, 'SURFACE_CURVE', simple(w, two(w, MISSING)))));
    expect(meta(s).stats.failedFaces).toBe(0);
    expect(warn(s)).toContain(UNSUPPORTED_BSPLINE);
    expect(warn(s)).not.toContain('읽지 못해 뺀 부분');
  });
});
