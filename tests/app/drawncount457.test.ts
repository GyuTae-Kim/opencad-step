/**
 * 457차: 그렸는데 「읽지 못해 뺀 부분」으로도 세는 와이어(선 형상·PMI) 곡면 위 곡선.
 * - 바로 둔 와이어 곡면 위 곡선(SURFACE_CURVE · SEAM_CURVE · INTERSECTION_CURVE)은 3D 곡선을 와이어 쪽으로 읽는다. 3D 곡선이 못 읽는 값(반지름 음수
 *   원 · 타원, 초점 거리 0 포물선, 첫 반축 음수 쌍곡선, 매개변수로 자른 크기 0 · 음수 VECTOR 선 · 반지름 음수 원 — 408~411차 셈)이면 그 셈이 남은
 *   채 곁 형상 PCURVE로 곡선을 그렸다 — 그림에 나오는데 「읽지 못해 뺀 부분 1곳」.
 * - 곁 형상 앞 PCURVE의 2D 곡선이 반지름 음수 원이고 뒤 PCURVE로 그릴 때도(바로 둔 것 · 자른 곡선 바탕) 같은 셈이 남았다.
 * 후: 곁 형상 PCURVE로 그리면 그 곡선을 읽는 동안 더한 셈을 거둔다(그림이 기준 — 새 원문 0). 그리지 못하면 옛 셈 그대로(가드), 같은 원을
 * 다른 와이어 잎으로 바로 쓰면 그 잎은 차례와 상관없이 센다(가드). 면 모서리 · 면과 함께 쓰는 곡면 읽기(쓸린 곡선) 안은 옛 동작 그대로(대조 —
 * 판단 거리).
 * 함수 단위·작은 합성 입력(와이어 곡선 둘 · 면 하나) — 로컬 2초 안.
 */
import type { Scene3d } from 'opencad-viewer3d/types';
import { describe, expect, it } from 'vitest';
import { type StepMeta, stepToScene } from '../../src/scene';
import { StepText } from '../stepText';

type P = [number, number, number];
type Make = (w: StepText, ctx: number) => number;
type MakeMany = (w: StepText, ctx: number) => number[];
const meta = (s: Scene3d): StepMeta => s.meta as unknown as StepMeta;
const warn = (s: Scene3d): string => (s.warnings ?? []).join('\n');
/** 파일에 없는 개체 */
const MISSING = '#999999';
const UNREAD = '읽지 못해 뺀 부분';
const UNREAD_ONE = '읽지 못해 뺀 부분 1곳';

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

/** 매개변수 0~1로 자른 곡선 */
const trimmed = (w: StepText, c: number): number => w.add('TRIMMED_CURVE', `'',#${c},(PARAMETER_VALUE(0.)),(PARAMETER_VALUE(1.)),.T.,.PARAMETER.`);
/** 반지름 음수 원(411차가 와이어 쪽에서 세는 꼴) */
const negCircle = (w: StepText): number => w.circle([0, 0, 0], -1);
/** 첫 반지름 음수 타원 */
const negEllipse = (w: StepText): number => w.add('ELLIPSE', `'',#${w.ax2([0, 0, 0])},-1.,1.`);
/** 초점 거리 0 포물선(410차) */
const flatParabola = (w: StepText): number => w.add('PARABOLA', `'',#${w.ax2([0, 0, 0])},0.`);
/** 첫 반축 음수 쌍곡선(410차) */
const negHyperbola = (w: StepText): number => w.add('HYPERBOLA', `'',#${w.ax2([0, 0, 0])},-1.,1.`);
/** VECTOR 크기 `m`인 x 방향 선(409차 — 0은 점으로 무너짐, 음수는 매개변수로 자르면 건너편) */
const vecLine = (w: StepText, m: string): number => w.add('LINE', `'',#${w.pt([0, 0, 0])},#${w.add('VECTOR', `'',#${w.dir([1, 0, 0])},${m}`)}`);
/** 차수 1 B_SPLINE_CURVE_WITH_KNOTS (0,0,0) → 없는 개체 */
const unreadCurve3 = (w: StepText): number =>
  w.add('B_SPLINE_CURVE_WITH_KNOTS', `'',1,(#${w.pt([0, 0, 0])},${MISSING}),.UNSPECIFIED.,.F.,.F.,(2,2),(0.,1.),.UNSPECIFIED.`);

/** 차수 1·1 B-스플라인 곡면 σ(u,v) = (2u, 2v, 0) */
const bsurf = (w: StepText): number =>
  w.add(
    'B_SPLINE_SURFACE_WITH_KNOTS',
    `'',1,1,((#${w.pt([0, 0, 0])},#${w.pt([0, 2, 0])}),(#${w.pt([2, 0, 0])},#${w.pt([2, 2, 0])})),.UNSPECIFIED.,.F.,.F.,.F.,(2,2),(2,2),(0.,1.),(0.,1.),.UNSPECIFIED.`,
  );
/** 돌출 곡면(쓸린 곡선 `c` · y 방향 크기 1) */
const extrusion = (w: StepText, c: number): number => w.add('SURFACE_OF_LINEAR_EXTRUSION', `'',#${c},#${w.add('VECTOR', `'',#${w.dir([0, 1, 0])},1.`)}`);

/** PCURVE: 곡면 `surf` 위 2D 곡선 `c2` */
const pcurveOf = (w: StepText, ctx: number, surf: number, c2: number): number =>
  w.add('PCURVE', `'',#${surf},#${w.add('DEFINITIONAL_REPRESENTATION', `'',(#${c2}),#${ctx}`)}`);
/** 읽을 수 있는 B-스플라인 곡면 위 2D 선 (0,0) → (1,0) — x 0~2 */
const goodPcurve = (w: StepText, ctx: number): number => pcurveOf(w, ctx, bsurf(w), trimmed(w, w.line([0, 0, 0], [1, 0, 0])));
/** 2D 곡선이 반지름 음수 원인 PCURVE(그리지 못함) */
const negPcurve = (w: StepText, ctx: number): number => pcurveOf(w, ctx, bsurf(w), negCircle(w));
/** 곡면 위 곡선 꼴(종류 `type`): 3D 곡선 글 `c3` · 곁 형상 글 `side` 그대로 */
const onSurface = (w: StepText, type: string, c3: string, side: string): number => w.add(type, `'',${c3},(${side}),.PCURVE_S1.`);
const surfaceCurve = (w: StepText, c3: string, side: string): number => onSurface(w, 'SURFACE_CURVE', c3, side);

/** 이웃 선(z = 5에서 x 0~10 — 늘 그림) */
const neighbour = (w: StepText): number => trimmed(w, w.line([0, 0, 5], [10, 0, 5]));

/** 와이어: `make`가 만든 곡선(z = 0)들과 이웃 선 */
function wires(make: MakeMany): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const items = [...make(w, ctx), neighbour(w)];
  const set = w.add('GEOMETRIC_CURVE_SET', `'',(${items.map((i) => `#${i}`).join(',')})`);
  w.product('wire', [set], ctx, 'GEOMETRICALLY_BOUNDED_WIREFRAME_SHAPE_REPRESENTATION');
  return w.bytes();
}
const one =
  (make: Make): MakeMany =>
  (w, ctx) => [make(w, ctx)];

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

/** 합성 곡선(토막 하나 = `c`) */
const composite = (w: StepText, c: number): number =>
  w.add('COMPOSITE_CURVE', `'',(#${w.add('COMPOSITE_CURVE_SEGMENT', `.CONTINUOUS.,.T.,#${c}`)}),.F.`);

/** 3D 곡선을 못 읽고 곁 형상 PCURVE로 그리는 와이어(전: 그림 + 「읽지 못해 뺀 부분 1곳」) */
const DRAWN_WIRES: { what: string; make: Make }[] = [
  { what: '곡면 위 곡선(3D = 반지름 음수 원 · 곁 형상 = PCURVE)', make: (w, ctx) => surfaceCurve(w, `#${negCircle(w)}`, `#${goodPcurve(w, ctx)}`) },
  { what: '곡면 위 곡선(3D = 첫 반지름 음수 타원 · 곁 형상 = PCURVE)', make: (w, ctx) => surfaceCurve(w, `#${negEllipse(w)}`, `#${goodPcurve(w, ctx)}`) },
  { what: '곡면 위 곡선(3D = 초점 거리 0 포물선 · 곁 형상 = PCURVE)', make: (w, ctx) => surfaceCurve(w, `#${flatParabola(w)}`, `#${goodPcurve(w, ctx)}`) },
  { what: '곡면 위 곡선(3D = 첫 반축 음수 쌍곡선 · 곁 형상 = PCURVE)', make: (w, ctx) => surfaceCurve(w, `#${negHyperbola(w)}`, `#${goodPcurve(w, ctx)}`) },
  {
    what: '곡면 위 곡선(3D = 매개변수로 자른 크기 0 VECTOR 선 · 곁 형상 = PCURVE)',
    make: (w, ctx) => surfaceCurve(w, `#${trimmed(w, vecLine(w, '0.'))}`, `#${goodPcurve(w, ctx)}`),
  },
  {
    what: '곡면 위 곡선(3D = 매개변수로 자른 VECTOR 크기 음수 선 · 곁 형상 = PCURVE)',
    make: (w, ctx) => surfaceCurve(w, `#${trimmed(w, vecLine(w, '-2.'))}`, `#${goodPcurve(w, ctx)}`),
  },
  {
    what: '곡면 위 곡선(3D = 매개변수로 자른 반지름 음수 원 · 곁 형상 = PCURVE)',
    make: (w, ctx) => surfaceCurve(w, `#${trimmed(w, negCircle(w))}`, `#${goodPcurve(w, ctx)}`),
  },
  { what: 'SEAM_CURVE(3D = 반지름 음수 원 · 곁 형상 = PCURVE)', make: (w, ctx) => onSurface(w, 'SEAM_CURVE', `#${negCircle(w)}`, `#${goodPcurve(w, ctx)}`) },
  {
    what: 'INTERSECTION_CURVE(3D = 반지름 음수 원 · 곁 형상 = 평면 · PCURVE)',
    make: (w, ctx) => onSurface(w, 'INTERSECTION_CURVE', `#${negCircle(w)}`, `#${w.plane([0, 0, 0])},#${goodPcurve(w, ctx)}`),
  },
  {
    what: '곡면 위 곡선(3D = 곡면 위 곡선(3D = 반지름 음수 원 · 곁 형상 없음) · 곁 형상 = PCURVE)',
    make: (w, ctx) => surfaceCurve(w, `#${surfaceCurve(w, `#${negCircle(w)}`, '')}`, `#${goodPcurve(w, ctx)}`),
  },
  {
    what: '곡면 위 곡선(3D 개체 없음 · 곁 형상 = 2D 반지름 음수 원 PCURVE · PCURVE)',
    make: (w, ctx) => surfaceCurve(w, MISSING, `#${negPcurve(w, ctx)},#${goodPcurve(w, ctx)}`),
  },
  {
    what: '곡면 위 곡선(3D = 반지름 음수 원 · 곁 형상 = 2D 반지름 음수 원 PCURVE · PCURVE)',
    make: (w, ctx) => surfaceCurve(w, `#${negCircle(w)}`, `#${negPcurve(w, ctx)},#${goodPcurve(w, ctx)}`),
  },
  {
    what: '자른 곡선 → 곡면 위 곡선(3D = 반지름 음수 원 · 곁 형상 = 2D 반지름 음수 원 PCURVE · PCURVE)',
    make: (w, ctx) => trimmed(w, surfaceCurve(w, `#${negCircle(w)}`, `#${negPcurve(w, ctx)},#${goodPcurve(w, ctx)}`)),
  },
  {
    what: '자른 곡선 → 곡면 위 곡선(3D = 조절점 개체 없는 B-스플라인 · 곁 형상 = 2D 반지름 음수 원 PCURVE · PCURVE)',
    make: (w, ctx) => trimmed(w, surfaceCurve(w, `#${unreadCurve3(w)}`, `#${negPcurve(w, ctx)},#${goodPcurve(w, ctx)}`)),
  },
  {
    what: '자른 곡선 → 곡면 위 곡선(3D 개체 없음 · 곁 형상 = 2D 반지름 음수 원 PCURVE · PCURVE)',
    make: (w, ctx) => trimmed(w, surfaceCurve(w, MISSING, `#${negPcurve(w, ctx)},#${goodPcurve(w, ctx)}`)),
  },
  {
    what: 'PCURVE · 바탕 = 돌출 곡면(쓸린 곡선 = 곡면 위 곡선(3D = 반지름 음수 원 · 곁 형상 = PCURVE))',
    make: (w, ctx) => pcurveOf(w, ctx, extrusion(w, surfaceCurve(w, `#${negCircle(w)}`, `#${goodPcurve(w, ctx)}`)), trimmed(w, w.line([0, 0, 0], [1, 0, 0]))),
  },
];

/** 그리지 못하는 꼴(가드 — 곡선 뺌 · 「읽지 못해 뺀 부분 1곳」 그대로) */
const UNDRAWN_WIRES: { what: string; make: Make }[] = [
  { what: '곡면 위 곡선(3D = 반지름 음수 원 · 곁 형상 없음)', make: (w) => surfaceCurve(w, `#${negCircle(w)}`, '') },
  { what: '곡면 위 곡선(3D = 매개변수로 자른 크기 0 VECTOR 선 · 곁 형상 없음)', make: (w) => surfaceCurve(w, `#${trimmed(w, vecLine(w, '0.'))}`, '') },
  { what: '곡면 위 곡선(3D 개체 없음 · 곁 형상 = 2D 반지름 음수 원 PCURVE)', make: (w, ctx) => surfaceCurve(w, MISSING, `#${negPcurve(w, ctx)}`) },
  { what: 'PCURVE(2D = 반지름 음수 원)', make: (w, ctx) => negPcurve(w, ctx) },
  { what: '반지름 음수 원', make: (w) => negCircle(w) },
];

/** 같은 반지름 음수 원을 곡면 위 곡선의 3D(곁 형상 PCURVE로 그림)와 와이어 잎으로 함께 씀 — 잎 차례 둘 */
const SHARED: { what: string; make: MakeMany }[] = [
  {
    what: '곡면 위 곡선 먼저 · 원 잎 뒤',
    make: (w, ctx) => {
      const c = negCircle(w);
      return [surfaceCurve(w, `#${c}`, `#${goodPcurve(w, ctx)}`), c];
    },
  },
  {
    what: '원 잎 먼저 · 곡면 위 곡선 뒤',
    make: (w, ctx) => {
      const c = negCircle(w);
      return [c, surfaceCurve(w, `#${c}`, `#${goodPcurve(w, ctx)}`)];
    },
  },
];

/** 면 모서리(A(0,0)→B(2,0))의 곡선 꼴 — 그림 · 셈 옛 동작 그대로(판단 거리) */
const FACE_EDGES: { what: string; make: Make; unread: boolean }[] = [
  { what: '곡면 위 곡선(3D = 반지름 음수 원 · 곁 형상 = PCURVE)', make: (w, ctx) => surfaceCurve(w, `#${negCircle(w)}`, `#${goodPcurve(w, ctx)}`), unread: false },
  {
    what: '합성 곡선(토막 = 곡면 위 곡선(3D = 반지름 음수 원 · 곁 형상 = PCURVE))',
    make: (w, ctx) => composite(w, surfaceCurve(w, `#${negCircle(w)}`, `#${goodPcurve(w, ctx)}`)),
    unread: true,
  },
  {
    what: '곡면 위 곡선(3D 개체 없음 · 곁 형상 = 2D 반지름 음수 원 PCURVE · PCURVE)',
    make: (w, ctx) => surfaceCurve(w, MISSING, `#${negPcurve(w, ctx)},#${goodPcurve(w, ctx)}`),
    unread: true,
  },
];

/** 면과 함께 쓰는 곡면 읽기(쓸린 곡선은 모서리 쪽) 안의 셈 — 옛 동작 그대로(판단 거리) */
const SURFACE_INSIDE: { what: string; make: Make }[] = [
  {
    what: 'PCURVE · 바탕 = 돌출 곡면(쓸린 곡선 = 곡면 위 곡선(3D = 반지름 음수 원 · 곁 형상 = 2D 반지름 음수 원 PCURVE · PCURVE))',
    make: (w, ctx) =>
      pcurveOf(w, ctx, extrusion(w, surfaceCurve(w, `#${negCircle(w)}`, `#${negPcurve(w, ctx)},#${goodPcurve(w, ctx)}`)), trimmed(w, w.line([0, 0, 0], [1, 0, 0]))),
  },
];

describe('곁 형상 PCURVE로 그린 와이어 곡면 위 곡선은 「읽지 못해 뺀 부분」으로 세지 않는다(457차)', () => {
  it.each(DRAWN_WIRES)('와이어 $what: x 0~2에 그림 · 이웃 선 그림 · 경고 0', ({ make }) => {
    const s = stepToScene(wires(one(make)));
    const { curve, next } = wirePoints(s);
    expect(curve.length).toBeGreaterThan(1);
    const [lo, hi] = spanX(curve);
    expect(lo).toBeCloseTo(0, 6);
    expect(hi).toBeCloseTo(2, 6);
    expect(spanX(next)).toEqual([0, 10]);
    expect(s.warnings ?? []).toEqual([]);
  });
});

describe('그리지 못한 곡선 · 함께 쓴 원 잎은 옛 셈 그대로(가드, 457차)', () => {
  it.each(UNDRAWN_WIRES)('와이어 $what: 곡선 뺌 · 「읽지 못해 뺀 부분 1곳」', ({ make }) => {
    const s = stepToScene(wires(one(make)));
    const { curve, next } = wirePoints(s);
    expect(curve).toEqual([]);
    expect(spanX(next)).toEqual([0, 10]);
    expect(warn(s)).toContain(UNREAD_ONE);
  });

  it.each(SHARED)('같은 원을 함께 씀($what): 곡면 위 곡선은 x 0~2에 그림 · 원 잎은 「읽지 못해 뺀 부분 1곳」', ({ make }) => {
    const s = stepToScene(wires(make));
    const { curve } = wirePoints(s);
    const [lo, hi] = spanX(curve);
    expect(lo).toBeCloseTo(0, 6);
    expect(hi).toBeCloseTo(2, 6);
    expect(warn(s)).toContain(UNREAD_ONE);
  });
});

describe('면 모서리 · 면과 함께 쓰는 곡면 읽기 안은 옛 동작 그대로(대조, 457차)', () => {
  it.each(FACE_EDGES)('면 모서리의 $what: 빠진 면 0 · 셈 그대로', ({ make, unread }) => {
    const s = stepToScene(squareFace(make));
    expect(meta(s).stats.failedFaces).toBe(0);
    if (unread) expect(warn(s)).toContain(UNREAD_ONE);
    else expect(warn(s)).not.toContain(UNREAD);
  });

  it.each(SURFACE_INSIDE)('와이어 $what: x 0~2에 그림 · 「읽지 못해 뺀 부분 1곳」 그대로', ({ make }) => {
    const s = stepToScene(wires(one(make)));
    const { curve } = wirePoints(s);
    const [lo, hi] = spanX(curve);
    expect(lo).toBeCloseTo(0, 6);
    expect(hi).toBeCloseTo(2, 6);
    expect(warn(s)).toContain(UNREAD_ONE);
  });
});
