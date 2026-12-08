/**
 * 454차: 와이어(선 형상·PMI) 쪽 PCURVE(곡면 위 2D 곡선 — ISO 10303-42 pcurve: basis_surface · reference_to_curve)의 값을 읽지 못한 꼴.
 * - 바탕 곡면이 조절점을 읽지 못한 B-스플라인 곡면이면(자른 곡면·띄운 곡면 안이어도) 곡면 읽기가 「지원하지 않는 개체
 *   B_SPLINE_SURFACE_WITH_KNOTS」로 셌다 — 모르는 종류가 아니라 값을 못 읽은 것(450차 B-스플라인 곡선 꼴).
 * - 바탕이 돌출·회전 곡면이고 쓸린 곡선이 조절점을 읽지 못한 B-스플라인이어도, 자른 곡선의 바탕·합성 곡선의 토막이 그런 PCURVE여도 같은 길.
 * 후: 그 곡선만 빼고 「읽지 못해 뺀 부분」으로 센다(이웃 선은 그대로, 겹셈 0). 이미 「읽지 못해 뺀 부분」인 꼴(평면 배치 없음 · 원통 반지름
 * 음수 · 2D 곡선 못 읽음 · 2D 표현 항목 없음 · 2D 원 반지름 음수)은 가드, 읽을 수 있는 꼴 · 면 모서리(곡면 위 곡선의 곁 형상 · 합성 곡선
 * 토막 — 450차 판단 거리)는 그대로(대조).
 * 함수 단위·작은 합성 입력(와이어 곡선 둘·면 하나) — 로컬 2초 안.
 */
import type { Scene3d } from 'opencad-viewer3d/types';
import { describe, expect, it } from 'vitest';
import { type StepMeta, stepToScene } from '../../src/scene';
import { StepText } from '../stepText';

type P = [number, number, number];
type Make = (w: StepText, ctx: number) => number;
const meta = (s: Scene3d): StepMeta => s.meta as unknown as StepMeta;
const warn = (s: Scene3d): string => (s.warnings ?? []).join('\n');
/** 파일에 없는 개체 */
const MISSING = '#999999';
const UNREAD = '읽지 못해 뺀 부분 1곳';
const UNSUPPORTED_ANY = /지원하지 않는 개체/;
const UNSUPPORTED_SURFACE = '지원하지 않는 개체 B_SPLINE_SURFACE_WITH_KNOTS 1개';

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

/** 좌표가 수가 아닌 점 */
const badPt = (w: StepText): string => `#${w.add('CARTESIAN_POINT', `'',(2.,$,0.)`)}`;
const goodPt = (w: StepText): string => `#${w.pt([2, 0, 0])}`;
/** 2D 점 */
const pt2 = (w: StepText, u: number, v: number): string => `#${w.add('CARTESIAN_POINT', `'',(${u.toFixed(1)},${v.toFixed(1)})`)}`;

/** 차수 1 B_SPLINE_CURVE_WITH_KNOTS(조절점 글 그대로) */
const simple = (w: StepText, ctrl: string): number =>
  w.add('B_SPLINE_CURVE_WITH_KNOTS', `'',1,${ctrl},.UNSPECIFIED.,.F.,.F.,(2,2),(0.,1.),.UNSPECIFIED.`);
/** 3D B-스플라인 (0,0,0) → `second`(글 그대로 — 없는 개체 · 못 읽는 점 · (2,0,0)) */
const curve3 = (w: StepText, second: string): number => simple(w, `(#${w.pt([0, 0, 0])},${second})`);
/** 매개변수 0~1로 자른 곡선 */
const trimmed = (w: StepText, c: number): number => w.add('TRIMMED_CURVE', `'',#${c},(PARAMETER_VALUE(0.)),(PARAMETER_VALUE(1.)),.T.,.PARAMETER.`);

/**
 * 차수 1·1 B-스플라인 곡면: 조절점 (0,0,0)·(0,2,0) / `second`·(2,2,0) — `second`가 (2,0,0)이면 σ(u,v) = (2u, 2v, 0)
 */
const bsurf = (w: StepText, second: string): number =>
  w.add(
    'B_SPLINE_SURFACE_WITH_KNOTS',
    `'',1,1,((#${w.pt([0, 0, 0])},#${w.pt([0, 2, 0])}),(${second},#${w.pt([2, 2, 0])})),.UNSPECIFIED.,.F.,.F.,.F.,(2,2),(2,2),(0.,1.),(0.,1.),.UNSPECIFIED.`,
  );
/** 자른 곡면(u·v 0~1) */
const rectTrim = (w: StepText, s: number): number => w.add('RECTANGULAR_TRIMMED_SURFACE', `'',#${s},0.,1.,0.,1.,.T.,.T.`);
/** 띄운 곡면(거리 0) */
const offset0 = (w: StepText, s: number): number => w.add('OFFSET_SURFACE', `'',#${s},0.,.F.`);
/** 돌출 곡면(쓸린 곡선 `c` · y 방향 크기 1) */
const extrusion = (w: StepText, c: number): number => w.add('SURFACE_OF_LINEAR_EXTRUSION', `'',#${c},#${w.add('VECTOR', `'',#${w.dir([0, 1, 0])},1.`)}`);
/** 회전 곡면(쓸린 곡선 `c` · x축 둘레) */
const revolution = (w: StepText, c: number): number =>
  w.add('SURFACE_OF_REVOLUTION', `'',#${c},#${w.add('AXIS1_PLACEMENT', `'',#${w.pt([0, 0, 0])},#${w.dir([1, 0, 0])}`)}`);
/** 토막 하나(곡선 `parent`)인 합성 곡선 */
const composite1 = (w: StepText, parent: number): number =>
  w.add('COMPOSITE_CURVE', `'',(#${w.add('COMPOSITE_CURVE_SEGMENT', `.CONTINUOUS.,.T.,#${parent}`)}),.F.`);

/** 2D 선 (0,0) → (1,0) */
const line2 = (w: StepText): number => trimmed(w, w.line([0, 0, 0], [1, 0, 0]));
/** PCURVE: 곡면 `surf` 위 2D 곡선 `c2`(null이면 표현 항목 없음) */
const pcurve = (w: StepText, ctx: number, surf: number, c2: number | null): number => {
  const rep = w.add('DEFINITIONAL_REPRESENTATION', `'',(${c2 === null ? '' : `#${c2}`}),#${ctx}`);
  return w.add('PCURVE', `'',#${surf},#${rep}`);
};
/** 조절점 개체 없는 B-스플라인 곡면 위 2D 선 */
const unreadPcurve = (w: StepText, ctx: number): number => pcurve(w, ctx, bsurf(w, MISSING), line2(w));

/** 이웃 선(z = 5에서 x 0~10 — 늘 그림) */
const neighbour = (w: StepText): number => trimmed(w, w.line([0, 0, 5], [10, 0, 5]));

/** 와이어 둘: (가) 곡선(z = 0), (나) 이웃 선 */
function wires(make: Make): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const set = w.add('GEOMETRIC_CURVE_SET', `'',(#${make(w, ctx)},#${neighbour(w)})`);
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
  const es = C.map((p, i) => w.edge(V[i]!, V[(i + 1) % 4]!, i === 0 ? bottom(w, ctx) : w.line(p, C[(i + 1) % 4]!)));
  const face = w.face([w.bound(w.loop(es.map((e) => w.oe(e, true))))], w.plane([0, 0, 0]));
  w.product('square', [w.solid([face], 'square')], ctx);
  return w.bytes();
}

/** 값을 읽지 못한 와이어 쪽 PCURVE 꼴(바탕 곡면 · 2D 곡선 · 감싼 곡선) */
const UNREAD_WIRES: { what: string; make: Make }[] = [
  { what: 'PCURVE · 바탕 = 조절점 개체 없는 B-스플라인 곡면', make: unreadPcurve },
  { what: 'PCURVE · 바탕 = 조절점 좌표가 수가 아닌 B-스플라인 곡면', make: (w, ctx) => pcurve(w, ctx, bsurf(w, badPt(w)), line2(w)) },
  { what: 'PCURVE · 바탕 = 자른 곡면 안 조절점 개체 없는 B-스플라인 곡면', make: (w, ctx) => pcurve(w, ctx, rectTrim(w, bsurf(w, MISSING)), line2(w)) },
  { what: 'PCURVE · 바탕 = 띄운 곡면 안 조절점 개체 없는 B-스플라인 곡면', make: (w, ctx) => pcurve(w, ctx, offset0(w, bsurf(w, MISSING)), line2(w)) },
  { what: 'PCURVE · 바탕 = 돌출 곡면(쓸린 곡선 조절점 개체 없음)', make: (w, ctx) => pcurve(w, ctx, extrusion(w, curve3(w, MISSING)), line2(w)) },
  { what: 'PCURVE · 바탕 = 회전 곡면(쓸린 곡선 조절점 좌표가 수가 아님)', make: (w, ctx) => pcurve(w, ctx, revolution(w, curve3(w, badPt(w))), line2(w)) },
  { what: 'PCURVE · 바탕 = 평면(배치 개체 없음)', make: (w, ctx) => pcurve(w, ctx, w.add('PLANE', `'',${MISSING}`), line2(w)) },
  { what: 'PCURVE · 바탕 = 원통(반지름 음수)', make: (w, ctx) => pcurve(w, ctx, w.add('CYLINDRICAL_SURFACE', `'',#${w.ax2([0, 0, 0])},-1.`), line2(w)) },
  { what: 'PCURVE · 2D = 조절점 개체 없는 B-스플라인', make: (w, ctx) => pcurve(w, ctx, bsurf(w, goodPt(w)), simple(w, `(${pt2(w, 0, 0)},${MISSING})`)) },
  { what: 'PCURVE · 2D 표현 항목 없음', make: (w, ctx) => pcurve(w, ctx, bsurf(w, goodPt(w)), null) },
  { what: 'PCURVE · 2D = 반지름 음수 원', make: (w, ctx) => pcurve(w, ctx, bsurf(w, goodPt(w)), w.circle([0, 0, 0], -1)) },
  {
    what: '곡면 위 곡선 · 3D 개체 없음 · 곁 형상 = 조절점 개체 없는 B-스플라인 곡면 위 PCURVE',
    make: (w, ctx) => w.add('SURFACE_CURVE', `'',${MISSING},(#${unreadPcurve(w, ctx)}),.PCURVE_S1.`),
  },
  { what: '자른 곡선 · 바탕 = 조절점 개체 없는 B-스플라인 곡면 위 PCURVE', make: (w, ctx) => trimmed(w, unreadPcurve(w, ctx)) },
  { what: '합성 곡선 · 토막 = 조절점 개체 없는 B-스플라인 곡면 위 PCURVE', make: (w, ctx) => composite1(w, unreadPcurve(w, ctx)) },
];

/** 읽을 수 있는 같은 꼴(대조 — x 0~2에 그림 · 경고 0) */
const GOOD_WIRES: { what: string; make: Make }[] = [
  { what: 'PCURVE · 바탕 = B-스플라인 곡면', make: (w, ctx) => pcurve(w, ctx, bsurf(w, goodPt(w)), line2(w)) },
  { what: 'PCURVE · 바탕 = 자른 곡면 안 B-스플라인 곡면', make: (w, ctx) => pcurve(w, ctx, rectTrim(w, bsurf(w, goodPt(w))), line2(w)) },
  { what: 'PCURVE · 바탕 = 띄운 곡면(거리 0) 안 B-스플라인 곡면', make: (w, ctx) => pcurve(w, ctx, offset0(w, bsurf(w, goodPt(w))), line2(w)) },
  { what: 'PCURVE · 바탕 = 돌출 곡면(쓸린 곡선 B-스플라인)', make: (w, ctx) => pcurve(w, ctx, extrusion(w, curve3(w, goodPt(w))), line2(w)) },
  { what: 'PCURVE · 2D = B-스플라인', make: (w, ctx) => pcurve(w, ctx, bsurf(w, goodPt(w)), simple(w, `(${pt2(w, 0, 0)},${pt2(w, 1, 0)})`)) },
  { what: '자른 곡선 · 바탕 = B-스플라인 곡면 위 PCURVE', make: (w, ctx) => trimmed(w, pcurve(w, ctx, bsurf(w, goodPt(w)), line2(w))) },
  { what: '합성 곡선 · 토막 = B-스플라인 곡면 위 PCURVE', make: (w, ctx) => composite1(w, pcurve(w, ctx, bsurf(w, goodPt(w)), line2(w))) },
];

/** 면 모서리(A(0,0)→B(2,0))의 곡선 꼴 — 조절점 개체 없는 B-스플라인 곡면 위 PCURVE를 품음(면 쪽은 「지원하지 않는 개체」 그대로) */
const FACE_EDGES: { what: string; make: Make }[] = [
  { what: '곡면 위 곡선(3D 개체 없음 · 곁 형상 PCURVE)', make: (w, ctx) => w.add('SURFACE_CURVE', `'',${MISSING},(#${unreadPcurve(w, ctx)}),.PCURVE_S1.`) },
  { what: '합성 곡선(토막 PCURVE)', make: (w, ctx) => composite1(w, unreadPcurve(w, ctx)) },
];

describe('값을 읽지 못한 와이어 쪽 PCURVE는 바탕 곡면 · 2D 곡선과 상관없이 「읽지 못해 뺀 부분」으로 센다(454차)', () => {
  it.each(UNREAD_WIRES)('와이어 $what: 그 곡선만 빼고 이웃 선은 그림, 「읽지 못해 뺀 부분 1곳」 · 「지원하지 않는 개체」 0', ({ make }) => {
    const s = stepToScene(wires(make));
    const { curve, next } = wirePoints(s);
    expect(curve).toEqual([]);
    expect(spanX(next)).toEqual([0, 10]);
    expect(warn(s)).toContain(UNREAD);
    expect(warn(s)).not.toMatch(UNSUPPORTED_ANY);
  });
});

describe('읽을 수 있는 꼴 · 면 모서리는 옛 동작 그대로(대조, 454차)', () => {
  it.each(GOOD_WIRES)('와이어 $what: x 0~2에 그림 · 경고 0', ({ make }) => {
    const s = stepToScene(wires(make));
    const { curve } = wirePoints(s);
    expect(curve.length).toBeGreaterThan(1);
    const [lo, hi] = spanX(curve);
    expect(lo).toBeCloseTo(0, 6);
    expect(hi).toBeCloseTo(2, 6);
    expect(s.warnings ?? []).toEqual([]);
  });

  it.each(FACE_EDGES)('면 모서리의 $what: 빠진 면 0 · 「지원하지 않는 개체」 그대로(경고 길 판단 거리)', ({ make }) => {
    const s = stepToScene(squareFace(make));
    expect(meta(s).stats.failedFaces).toBe(0);
    expect(warn(s)).toContain(UNSUPPORTED_SURFACE);
    expect(warn(s)).not.toContain('읽지 못해 뺀 부분');
  });
});
