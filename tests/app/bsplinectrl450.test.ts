/**
 * 450차: 조절점을 읽지 못한 B-스플라인 곡선(조절점 개체가 없거나 좌표가 수가 아님 — 끊긴 파일)을 선 형상(와이어)·PMI 쪽에서
 * 「지원하지 않는 개체 B_SPLINE_CURVE_WITH_KNOTS」로 셌다(401차 남은 것 — 경고 갈래가 다름). 이 앱은 그 종류를 읽으므로 실제 까닭(값을 읽지 못함)과 달랐다.
 * 후: 와이어 쪽은 다른 못 읽는 와이어 곡선(402·412차)처럼 그 곡선만 빼고 「읽지 못해 뺀 부분」으로 센다(이웃 선은 그대로, 겹셈 0).
 * 그대로(대조): 읽을 수 있는 조절점 · 규격 밖 값(조절점 수 < 차수 + 1 — 414차 길, 「지원하지 않는 개체」) · 면 모서리(두 꼭짓점을 잇는 선분 — 408차 길)와
 * B-스플라인 곡면(평면 고리면 평면으로 대신 그림)의 「지원하지 않는 개체」(경고 길을 새로 정해야 함 — 402차 POLYLINE과 같은 판단 거리) ·
 * 매개변수로 자른 B-스플라인 바탕(TRIMMED_CURVE가 바탕을 모서리 쪽 곡선으로 읽어 「지원하지 않는 개체」 — 남은 일).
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
const simple = (w: StepText, ctrl: string, deg = 1): number =>
  w.add('B_SPLINE_CURVE_WITH_KNOTS', `'',${deg},${ctrl},.UNSPECIFIED.,.F.,.F.,(2,2),(0.,1.),.UNSPECIFIED.`);
/** 차수 1 복합 꼴 — 무게를 주면 RATIONAL */
const complex = (w: StepText, ctrl: string, weights?: string): number =>
  w.raw(
    `(BOUNDED_CURVE() B_SPLINE_CURVE(1,${ctrl},.UNSPECIFIED.,.F.,.F.) B_SPLINE_CURVE_WITH_KNOTS((2,2),(0.,1.),.UNSPECIFIED.) CURVE() GEOMETRIC_REPRESENTATION_ITEM() ${weights ? `RATIONAL_B_SPLINE_CURVE(${weights}) ` : ''}REPRESENTATION_ITEM(''))`,
  );
const bezier = (w: StepText, ctrl: string): number => w.add('BEZIER_CURVE', `'',1,${ctrl},.UNSPECIFIED.,.F.,.F.`);
const trimmed = (w: StepText, c: number): number => w.add('TRIMMED_CURVE', `'',#${c},(PARAMETER_VALUE(0.)),(PARAMETER_VALUE(1.)),.T.,.PARAMETER.`);
const composite = (w: StepText, c: number): number => w.add('COMPOSITE_CURVE', `'',(#${w.add('COMPOSITE_CURVE_SEGMENT', `.CONTINUOUS.,.T.,#${c}`)}),.F.`);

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

/** 비틀린 쌍선형 조각 면 하나(네 귀퉁이가 한 평면에 있지 않다) — 조절점 하나는 `last`(글 그대로) */
function patch(last: (w: StepText) => string): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const C: P[] = [
    [0, 0, 0],
    [10, 0, 0],
    [10, 10, 0],
    [0, 10, 5],
  ];
  const ctrl = `((#${w.pt(C[0]!)},#${w.pt(C[1]!)}),(#${w.pt(C[3]!)},${last(w)}))`;
  const s = w.add('B_SPLINE_SURFACE_WITH_KNOTS', `'',1,1,${ctrl},.UNSPECIFIED.,.F.,.F.,.F.,(2,2),(2,2),(0.,1.),(0.,1.),.UNSPECIFIED.`);
  const V = C.map((p) => w.vertex(p));
  const es = C.map((p, i) => w.edge(V[i]!, V[(i + 1) % 4]!, w.line(p, C[(i + 1) % 4]!)));
  const face = w.face([w.bound(w.loop(es.map((e) => w.oe(e, true))))], s);
  const shell = w.add('OPEN_SHELL', `'',(#${face})`);
  w.product('patch', [w.add('SHELL_BASED_SURFACE_MODEL', `'',(#${shell})`)], ctx, 'MANIFOLD_SURFACE_SHAPE_REPRESENTATION');
  return w.bytes();
}

/** 조절점을 읽지 못한 와이어 B-스플라인 곡선 꼴 */
const UNREAD_WIRES: { what: string; make: Make }[] = [
  { what: '단순 꼴 · 조절점 개체 없음', make: (w) => simple(w, two(w, MISSING)) },
  { what: '단순 꼴 · 조절점 좌표가 수가 아님', make: (w) => simple(w, two(w, badPt(w))) },
  { what: '복합 꼴 · 조절점 개체 없음', make: (w) => complex(w, two(w, MISSING)) },
  { what: '유리 복합 꼴 · 조절점 개체 없음', make: (w) => complex(w, two(w, MISSING), '(1.,1.)') },
  { what: 'BEZIER_CURVE · 조절점 개체 없음', make: (w) => bezier(w, two(w, MISSING)) },
  { what: '합성 곡선 토막 B-스플라인 · 조절점 개체 없음', make: (w) => composite(w, simple(w, two(w, MISSING))) },
];

/** 조절점을 읽을 수 있는 와이어 곡선(대조) */
const GOOD_WIRES: { what: string; make: Make }[] = [
  { what: '단순 꼴', make: (w) => simple(w, two(w, goodPt(w))) },
  { what: '복합 꼴', make: (w) => complex(w, two(w, goodPt(w))) },
  { what: 'BEZIER_CURVE', make: (w) => bezier(w, two(w, goodPt(w))) },
];

describe('조절점을 읽지 못한 와이어 B-스플라인은 「읽지 못해 뺀 부분」으로 센다(450차)', () => {
  it.each(UNREAD_WIRES)('와이어 $what: 그 곡선만 빼고 이웃 선은 그림, 「읽지 못해 뺀 부분 1곳」 · 「지원하지 않는 개체」 0', ({ make }) => {
    const s = stepToScene(wires(make));
    const { curve, next } = wirePoints(s);
    expect(curve).toEqual([]);
    expect(spanX(next)).toEqual([0, 10]);
    expect(warn(s)).toContain(UNREAD);
    expect(warn(s)).not.toMatch(UNSUPPORTED_ANY);
  });
});

describe('읽을 수 있는 조절점 · 규격 밖 값 · 면 모서리 · 곡면은 옛 동작 그대로(대조, 450차)', () => {
  it.each(GOOD_WIRES)('와이어 $what: x 0~2에 그림 · 경고 0', ({ make }) => {
    const s = stepToScene(wires(make));
    const { curve } = wirePoints(s);
    expect(curve.length).toBeGreaterThan(1);
    const [lo, hi] = spanX(curve);
    expect(lo).toBeCloseTo(0, 6);
    expect(hi).toBeCloseTo(2, 6);
    expect(s.warnings ?? []).toEqual([]);
  });

  it('규격 밖(조절점 둘 · 차수 2 — 414차 길)은 「지원하지 않는 개체」 그대로', () => {
    const s = stepToScene(wires((w) => simple(w, two(w, goodPt(w)), 2)));
    expect(wirePoints(s).curve).toEqual([]);
    expect(warn(s)).toContain('지원하지 않는 개체 B_SPLINE_CURVE_WITH_KNOTS 1개');
    expect(warn(s)).not.toContain('읽지 못해 뺀 부분');
  });

  it('매개변수로 자른 B-스플라인 바탕 조절점 개체 없음: 그 곡선만 빼고 「지원하지 않는 개체」 그대로(TRIMMED_CURVE가 바탕을 모서리 쪽으로 읽음 — 남은 일)', () => {
    const s = stepToScene(wires((w) => trimmed(w, simple(w, two(w, MISSING)))));
    expect(wirePoints(s).curve).toEqual([]);
    expect(warn(s)).toContain('지원하지 않는 개체 B_SPLINE_CURVE_WITH_KNOTS 1개');
    expect(warn(s)).not.toContain('읽지 못해 뺀 부분');
  });

  it('면 모서리 B-스플라인 조절점 개체 없음: 빠진 면 0 · 「지원하지 않는 개체」 그대로(경고 길 판단 거리)', () => {
    const s = stepToScene(squareFace((w) => simple(w, two(w, MISSING))));
    expect(meta(s).stats.failedFaces).toBe(0);
    expect(warn(s)).toContain('지원하지 않는 개체 B_SPLINE_CURVE_WITH_KNOTS 1개');
    expect(warn(s)).not.toContain('읽지 못해 뺀 부분');
  });

  it('B-스플라인 곡면 조절점 개체 없음: 빠진 면 1 · 「지원하지 않는 개체」 그대로(평면 고리 대신 그림과 얽힌 판단 거리)', () => {
    const s = stepToScene(patch(() => MISSING));
    expect(meta(s).stats.failedFaces).toBe(1);
    expect(warn(s)).toContain('지원하지 않는 개체 B_SPLINE_SURFACE_WITH_KNOTS 1개');
  });

  it('B-스플라인 곡면 조절점을 읽을 수 있으면 빠진 면 0 · 경고 0', () => {
    const s = stepToScene(patch((w) => `#${w.pt([10, 10, 0])}`));
    expect(meta(s).stats.failedFaces).toBe(0);
    expect(s.warnings ?? []).toEqual([]);
  });
});
