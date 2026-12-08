/**
 * 456차: 455차가 남긴 와이어(선 형상·PMI) 쪽 PCURVE 꼴 둘 — 와이어 쪽 갈래 마무리.
 * - 자른 곡선의 끝 바탕이 곡면 위 곡선이고 3D 곡선은 있지만 B-스플라인이 아닌 못 읽는 값(반지름 음수 원 · 크기 0 선 · 못 읽은 B-스플라인의
 *   자른 곡선)이면, 모서리 쪽 길로 곁 형상의 바탕 곡면을 못 읽은 PCURVE가 「지원하지 않는 개체 B_SPLINE_SURFACE_WITH_KNOTS」(곁 형상에 평면이
 *   있으면 「PLANE」도)로 셌다.
 * - 돌출·회전 곡면의 쓸린 곡선이 3D B-스플라인을 못 읽은 곡면 위 곡선이면(자른 곡선 사슬 안도 · 곁 형상이 평면이나 못 읽은 PCURVE여도)
 *   454·455차 unreadSurface가 거르지 못해 「지원하지 않는 개체 B_SPLINE_CURVE_WITH_KNOTS」로 셌다(3D 개체가 없고 곁 형상이 못 읽은 PCURVE면
 *   「B_SPLINE_SURFACE_WITH_KNOTS」).
 * 후: 그 곡선만 빼고 「읽지 못해 뺀 부분」으로 센다(이웃 선은 그대로, 겹셈 0). 이미 「읽지 못해 뺀 부분」인 꼴(곁 형상 없음 — 반지름 음수 원 ·
 * 3D 개체 없는 쓸린 곡선)은 가드, 읽을 수 있는 꼴 · 면 모서리(450차 판단 거리 — 합성 곡선 토막 안도)는 그대로(대조).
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

/** 차수 1 B_SPLINE_CURVE_WITH_KNOTS (0,0,0) → `second`(글 그대로 — 없는 개체 · 못 읽는 점 · (2,0,0)) */
const curve3 = (w: StepText, second: string): number =>
  w.add('B_SPLINE_CURVE_WITH_KNOTS', `'',1,(#${w.pt([0, 0, 0])},${second}),.UNSPECIFIED.,.F.,.F.,(2,2),(0.,1.),.UNSPECIFIED.`);
/** 매개변수 0~1로 자른 곡선 */
const trimmed = (w: StepText, c: number): number => w.add('TRIMMED_CURVE', `'',#${c},(PARAMETER_VALUE(0.)),(PARAMETER_VALUE(1.)),.T.,.PARAMETER.`);
/** 반지름 음수 원(411차가 와이어 쪽에서 세는 꼴 — 모서리 쪽은 셈 없이 null) */
const negCircle = (w: StepText): number => w.circle([0, 0, 0], -1);
/** 크기 0 VECTOR 선(점으로 무너짐 — 양쪽 모두 셈 없이 null) */
const zeroLine = (w: StepText): number => w.add('LINE', `'',#${w.pt([0, 0, 0])},#${w.add('VECTOR', `'',#${w.dir([1, 0, 0])},0.`)}`);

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
/** 돌출 곡면(쓸린 곡선 `c` · y 방향 크기 1) */
const extrusion = (w: StepText, c: number): number => w.add('SURFACE_OF_LINEAR_EXTRUSION', `'',#${c},#${w.add('VECTOR', `'',#${w.dir([0, 1, 0])},1.`)}`);
/** 회전 곡면(쓸린 곡선 `c` · x축 둘레) */
const revolution = (w: StepText, c: number): number =>
  w.add('SURFACE_OF_REVOLUTION', `'',#${c},#${w.add('AXIS1_PLACEMENT', `'',#${w.pt([0, 0, 0])},#${w.dir([1, 0, 0])}`)}`);

/** 2D 선 (0,0) → (1,0) */
const line2 = (w: StepText): number => trimmed(w, w.line([0, 0, 0], [1, 0, 0]));
/** PCURVE: 곡면 `surf` 위 2D 선 */
const pcurve = (w: StepText, ctx: number, surf: number): number => {
  const rep = w.add('DEFINITIONAL_REPRESENTATION', `'',(#${line2(w)}),#${ctx}`);
  return w.add('PCURVE', `'',#${surf},#${rep}`);
};
/** 조절점 개체 없는 B-스플라인 곡면 위 2D 선 */
const unreadPcurve = (w: StepText, ctx: number): number => pcurve(w, ctx, bsurf(w, MISSING));
/** 읽을 수 있는 B-스플라인 곡면 위 2D 선(x 0~2) */
const goodPcurve = (w: StepText, ctx: number): number => pcurve(w, ctx, bsurf(w, goodPt(w)));
/** 곡면 위 곡선: 3D 곡선 글 `c3` · 곁 형상 글 `side` 그대로 */
const surfaceCurve = (w: StepText, c3: string, side: string): number => w.add('SURFACE_CURVE', `'',${c3},(${side}),.PCURVE_S1.`);
/** 쓸린 곡선 = 3D가 조절점 개체 없는 B-스플라인인 곡면 위 곡선(곁 형상 없음) */
const unreadSc = (w: StepText): number => surfaceCurve(w, `#${curve3(w, MISSING)}`, '');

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

/** 합성 곡선(토막 하나 = `c`) */
const composite = (w: StepText, c: number): number =>
  w.add('COMPOSITE_CURVE', `'',(#${w.add('COMPOSITE_CURVE_SEGMENT', `.CONTINUOUS.,.T.,#${c}`)}),.F.`);

/** 값을 읽지 못한 와이어 쪽 PCURVE 꼴(자른 곡선 → 3D가 못 읽는 값인 곡면 위 곡선 · 쓸린 곡선 = 3D 못 읽은 곡면 위 곡선) */
const UNREAD_WIRES: { what: string; make: Make }[] = [
  {
    what: '자른 곡선 → 곡면 위 곡선(3D = 반지름 음수 원) → 조절점 개체 없는 B-스플라인 곡면 위 PCURVE',
    make: (w, ctx) => trimmed(w, surfaceCurve(w, `#${negCircle(w)}`, `#${unreadPcurve(w, ctx)}`)),
  },
  {
    what: '자른 곡선 → 곡면 위 곡선(3D = 크기 0 VECTOR 선) → 못 읽은 PCURVE',
    make: (w, ctx) => trimmed(w, surfaceCurve(w, `#${zeroLine(w)}`, `#${unreadPcurve(w, ctx)}`)),
  },
  {
    what: '자른 곡선 → 자른 곡선 → 곡면 위 곡선(3D = 반지름 음수 원) → 못 읽은 PCURVE',
    make: (w, ctx) => trimmed(w, trimmed(w, surfaceCurve(w, `#${negCircle(w)}`, `#${unreadPcurve(w, ctx)}`))),
  },
  {
    what: '자른 곡선 → 곡면 위 곡선(3D = 반지름 음수 원 · 곁 형상 = 평면 · 못 읽은 PCURVE)',
    make: (w, ctx) => trimmed(w, surfaceCurve(w, `#${negCircle(w)}`, `#${w.plane([0, 0, 0])},#${unreadPcurve(w, ctx)}`)),
  },
  {
    what: '자른 곡선 → 곡면 위 곡선(3D = 조절점 개체 없는 B-스플라인의 자른 곡선) → 못 읽은 PCURVE',
    make: (w, ctx) => trimmed(w, surfaceCurve(w, `#${trimmed(w, curve3(w, MISSING))}`, `#${unreadPcurve(w, ctx)}`)),
  },
  {
    what: '자른 곡선 → 곡면 위 곡선(3D = 반지름 음수 원) → 돌출 곡면(쓸린 곡선 = 못 읽은 B-스플라인의 자른 곡선) 위 PCURVE',
    make: (w, ctx) => trimmed(w, surfaceCurve(w, `#${negCircle(w)}`, `#${pcurve(w, ctx, extrusion(w, trimmed(w, curve3(w, MISSING))))}`)),
  },
  { what: 'PCURVE · 바탕 = 돌출 곡면(쓸린 곡선 = 곡면 위 곡선(3D = 조절점 개체 없는 B-스플라인 · 곁 형상 없음))', make: (w, ctx) => pcurve(w, ctx, extrusion(w, unreadSc(w))) },
  {
    what: 'PCURVE · 바탕 = 회전 곡면(쓸린 곡선 = 곡면 위 곡선(3D = 조절점 좌표가 수가 아닌 B-스플라인))',
    make: (w, ctx) => pcurve(w, ctx, revolution(w, surfaceCurve(w, `#${curve3(w, badPt(w))}`, ''))),
  },
  {
    what: 'PCURVE · 바탕 = 돌출 곡면(쓸린 곡선 = 자른 곡선 → 곡면 위 곡선(3D = 못 읽은 B-스플라인))',
    make: (w, ctx) => pcurve(w, ctx, extrusion(w, trimmed(w, unreadSc(w)))),
  },
  {
    what: 'PCURVE · 바탕 = 돌출 곡면(쓸린 곡선 = 곡면 위 곡선(3D = 못 읽은 B-스플라인의 자른 곡선 · 곁 형상 = 평면))',
    make: (w, ctx) => pcurve(w, ctx, extrusion(w, surfaceCurve(w, `#${trimmed(w, curve3(w, MISSING))}`, `#${w.plane([0, 0, 0])}`))),
  },
  { what: 'PCURVE · 바탕 = 자른 곡면 안 돌출 곡면(쓸린 곡선 = 곡면 위 곡선(3D = 못 읽은 B-스플라인))', make: (w, ctx) => pcurve(w, ctx, rectTrim(w, extrusion(w, unreadSc(w)))) },
  {
    what: 'PCURVE · 바탕 = 돌출 곡면(쓸린 곡선 = 곡면 위 곡선(3D = 못 읽은 B-스플라인 · 곁 형상 = 못 읽은 PCURVE))',
    make: (w, ctx) => pcurve(w, ctx, extrusion(w, surfaceCurve(w, `#${curve3(w, MISSING)}`, `#${unreadPcurve(w, ctx)}`))),
  },
  {
    what: 'PCURVE · 바탕 = 돌출 곡면(쓸린 곡선 = 곡면 위 곡선(3D 개체 없음 · 곁 형상 = 못 읽은 PCURVE))',
    make: (w, ctx) => pcurve(w, ctx, extrusion(w, surfaceCurve(w, MISSING, `#${unreadPcurve(w, ctx)}`))),
  },
  { what: '자른 곡선 → 곡면 위 곡선(3D = 반지름 음수 원 · 곁 형상 없음)', make: (w) => trimmed(w, surfaceCurve(w, `#${negCircle(w)}`, '')) },
  { what: 'PCURVE · 바탕 = 돌출 곡면(쓸린 곡선 = 곡면 위 곡선(3D 개체 없음 · 곁 형상 없음))', make: (w, ctx) => pcurve(w, ctx, extrusion(w, surfaceCurve(w, MISSING, ''))) },
];

/** 읽을 수 있는 꼴(대조 — x 0~2에 그림 · 경고 0). 끝 줄: 곁 형상 앞 PCURVE를 못 읽어도 뒤 PCURVE로 그리는 꼴(전: 「지원하지 않는 개체」) */
const GOOD_WIRES: { what: string; make: Make }[] = [
  {
    what: '자른 곡선 → 곡면 위 곡선(3D = 반지름 음수 원) → B-스플라인 곡면 위 PCURVE',
    make: (w, ctx) => trimmed(w, surfaceCurve(w, `#${negCircle(w)}`, `#${goodPcurve(w, ctx)}`)),
  },
  {
    what: '자른 곡선 → 곡면 위 곡선(3D = 선 x 0~2 · 곁 형상 = 못 읽은 PCURVE)',
    make: (w, ctx) => trimmed(w, surfaceCurve(w, `#${w.line([0, 0, 0], [2, 0, 0])}`, `#${unreadPcurve(w, ctx)}`)),
  },
  {
    what: 'PCURVE · 바탕 = 돌출 곡면(쓸린 곡선 = 곡면 위 곡선(3D = B-스플라인))',
    make: (w, ctx) => pcurve(w, ctx, extrusion(w, surfaceCurve(w, `#${curve3(w, goodPt(w))}`, ''))),
  },
  {
    what: 'PCURVE · 바탕 = 자른 곡면 안 돌출 곡면(쓸린 곡선 = 자른 곡선 → 곡면 위 곡선(3D = B-스플라인))',
    make: (w, ctx) => pcurve(w, ctx, rectTrim(w, extrusion(w, trimmed(w, surfaceCurve(w, `#${curve3(w, goodPt(w))}`, ''))))),
  },
  {
    what: '자른 곡선 → 곡면 위 곡선(3D = 반지름 음수 원 · 곁 형상 = 못 읽은 PCURVE · B-스플라인 곡면 위 PCURVE)',
    make: (w, ctx) => trimmed(w, surfaceCurve(w, `#${negCircle(w)}`, `#${unreadPcurve(w, ctx)},#${goodPcurve(w, ctx)}`)),
  },
];

/** 면 모서리(A(0,0)→B(2,0))의 곡선 꼴 — 면 쪽은 「지원하지 않는 개체」 그대로(합성 곡선 토막 안도) */
const FACE_EDGES: { what: string; make: Make; unsupported: string[] }[] = [
  {
    what: '자른 곡선 → 곡면 위 곡선(3D = 반지름 음수 원) → 못 읽은 PCURVE',
    make: (w, ctx) => trimmed(w, surfaceCurve(w, `#${negCircle(w)}`, `#${unreadPcurve(w, ctx)}`)),
    unsupported: ['지원하지 않는 개체 B_SPLINE_SURFACE_WITH_KNOTS 1개'],
  },
  {
    what: 'PCURVE · 바탕 = 돌출 곡면(쓸린 곡선 = 곡면 위 곡선(3D = 못 읽은 B-스플라인))',
    make: (w, ctx) => pcurve(w, ctx, extrusion(w, unreadSc(w))),
    unsupported: ['지원하지 않는 개체 B_SPLINE_CURVE_WITH_KNOTS 1개'],
  },
  {
    what: '합성 곡선(토막 = 자른 곡선 → 곡면 위 곡선(3D = 반지름 음수 원 · 곁 형상 = 평면 · 못 읽은 PCURVE))',
    make: (w, ctx) => composite(w, trimmed(w, surfaceCurve(w, `#${negCircle(w)}`, `#${w.plane([0, 0, 0])},#${unreadPcurve(w, ctx)}`))),
    unsupported: ['지원하지 않는 개체 PLANE 1개', '지원하지 않는 개체 B_SPLINE_SURFACE_WITH_KNOTS 1개'],
  },
];

describe('값을 읽지 못한 와이어 쪽 PCURVE 꼴은 「읽지 못해 뺀 부분」으로 센다(456차)', () => {
  it.each(UNREAD_WIRES)('와이어 $what: 그 곡선만 빼고 이웃 선은 그림, 「읽지 못해 뺀 부분 1곳」 · 「지원하지 않는 개체」 0', ({ make }) => {
    const s = stepToScene(wires(make));
    const { curve, next } = wirePoints(s);
    expect(curve).toEqual([]);
    expect(spanX(next)).toEqual([0, 10]);
    expect(warn(s)).toContain(UNREAD);
    expect(warn(s)).not.toMatch(UNSUPPORTED_ANY);
  });
});

describe('읽을 수 있는 꼴 · 면 모서리는 옛 동작 그대로(대조, 456차)', () => {
  it.each(GOOD_WIRES)('와이어 $what: x 0~2에 그림 · 경고 0', ({ make }) => {
    const s = stepToScene(wires(make));
    const { curve } = wirePoints(s);
    expect(curve.length).toBeGreaterThan(1);
    const [lo, hi] = spanX(curve);
    expect(lo).toBeCloseTo(0, 6);
    expect(hi).toBeCloseTo(2, 6);
    expect(s.warnings ?? []).toEqual([]);
  });

  it.each(FACE_EDGES)('면 모서리의 $what: 빠진 면 0 · 「지원하지 않는 개체」 그대로(경고 길 판단 거리)', ({ make, unsupported }) => {
    const s = stepToScene(squareFace(make));
    expect(meta(s).stats.failedFaces).toBe(0);
    for (const u of unsupported) expect(warn(s)).toContain(u);
    expect(warn(s)).not.toContain('읽지 못해 뺀 부분');
  });
});
