/**
 * 412차: 선 형상(와이어)·PMI 곡선 잎을 만들지 못하면(wire.ts `if (!c) continue`) 408~411차가 센 꼴(원·타원 반지름·쌍곡선 반축·포물선 초점 거리·
 * 매개변수로 자른 선의 VECTOR 크기 — `badDims`, 모르는 곡선 종류·B-스플라인 — 「지원하지 않는 개체」) 밖의 곡선은 경고 없이 빠졌다.
 * 남은 꼴: 원뿔 곡선 배치(틀)를 읽지 못함·선의 시작점·방향을 읽지 못함(자른 선·자르지 않은 선)·합성 곡선 토막이 끝없는 곡선이거나 토막 개체가 없음·
 * PCURVE 곡면·2D 표현을 읽지 못함·SURFACE_CURVE 3D 곡선을 읽지 못함. 합성 곡선 토막 개체가 없으면 앞뒤 토막을 현으로 이어 틈을 가로지르는 선도 그렸다.
 * 후: 그런 와이어 곡선은 그리지 않고 「읽지 못해 뺀 부분」으로 센다(이웃 선은 그대로) — 이미 센 꼴은 한 번만(겹셈 0).
 * 면 모서리(forEdge)는 그대로(두 꼭짓점을 잇는 선분 — 세지 않음, 대조).
 * 재발 막기: geometry.ts `curve()`가 와이어 쪽에서 셈 없이 null이 된 곡선을 `silent`에 적고, wire.ts가 그 잎을 `badDims`로 센다.
 * 함수 단위·작은 합성 입력(와이어 곡선 둘·평면 면 하나) — 로컬 2초 안.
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
const warn = (s: Scene3d): string => (s.warnings ?? []).join('\n');
const HALF_PI = '1.5707963267948966';
/** 파일에 없는 개체 */
const MISSING = '#999999';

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

/** z = 0에 놓는 와이어 곡선 하나를 만드는 함수(ctx — 표현 맥락) */
type Make = (w: StepText, ctx: number) => number;

const byParam = (c: number, t1 = HALF_PI): string => `'',#${c},(PARAMETER_VALUE(0.)),(PARAMETER_VALUE(${t1})),.T.,.PARAMETER.`;
const trimmed = (w: StepText, c: number, t1?: string): number => w.add('TRIMMED_CURVE', byParam(c, t1));
/** (−2,0,0)→(2,0,0) 선분(매개변수 0~1) */
const segment = (w: StepText, a: P = [-2, 0, 0], b: P = [2, 0, 0]): number => trimmed(w, w.line(a, b), '1.');
/** 배치가 `place`인 원(반지름 2) */
const circleAt = (w: StepText, place: string): number => w.add('CIRCLE', `'',${place},2.`);
/** 시작점·VECTOR를 글로 준 선 */
const lineOf = (w: StepText, start: string, vector: string): number => w.add('LINE', `'',${start},${vector}`);
const vec = (w: StepText, dir: string): string => `#${w.add('VECTOR', `'',${dir},4.`)}`;

/** 이웃 선(z = 5에서 x 0~10 — 늘 그림) */
const neighbour = (w: StepText): number => segment(w, [0, 0, 5], [10, 0, 5]);

/** 와이어 둘: (가) 곡선(z = 0), (나) 이웃 선 */
function wires(make: Make): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const a = make(w, ctx);
  const set = w.add('GEOMETRIC_CURVE_SET', `'',(#${a},#${neighbour(w)})`);
  w.product('wire', [set], ctx, 'GEOMETRICALLY_BOUNDED_WIREFRAME_SHAPE_REPRESENTATION');
  return w.bytes();
}

/** 합성 곡선(토막 id 목록 — 글 그대로, 없는 개체도) */
const composite = (w: StepText, parents: string[]): number => {
  const segs = parents.map((p) => (p === MISSING ? MISSING : `#${w.add('COMPOSITE_CURVE_SEGMENT', `.CONTINUOUS.,.T.,${p}`)}`));
  return w.add('COMPOSITE_CURVE', `'',(${segs.join(',')}),.F.`);
};

/** PCURVE: 곡면 `surf` 위 2D 선(u 0~2) — rep를 주면 그 표현 글 그대로 */
const pcurve = (w: StepText, ctx: number, surf: string, rep?: string): number => {
  const r = rep ?? `#${w.add('DEFINITIONAL_REPRESENTATION', `'',(#${segment(w, [0, 0, 0], [2, 0, 0])}),#${ctx}`)}`;
  return w.add('PCURVE', `'',${surf},${r}`);
};

/** 곡선 와이어(z = 0)의 점과 이웃 선(z = 5)의 점 */
function wirePoints(s: Scene3d): { curve: P[]; next: P[] } {
  const ps = points(s, true);
  return { curve: ps.filter((p) => Math.abs(p[2]) < 1e-6), next: ps.filter((p) => Math.abs(p[2] - 5) < 1e-6) };
}

/**
 * 평면 z = 0 위 면 하나: A(2,0) → 원 모서리(배치 `place`) → B(0,2) → (2,2) → A. 원을 읽지 못하면 A·B를 잇는 선분(408차 길)
 */
function arcFace(place: (w: StepText) => string): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const A = w.vertex([2, 0, 0]);
  const B = w.vertex([0, 2, 0]);
  const Q = w.vertex([2, 2, 0]);
  const e0 = w.edge(A, B, circleAt(w, place(w)));
  const e1 = w.edge(B, Q, w.line([0, 2, 0], [2, 2, 0]));
  const e2 = w.edge(Q, A, w.line([2, 2, 0], [2, 0, 0]));
  const loop = w.loop([w.oe(e0, true), w.oe(e1, true), w.oe(e2, true)]);
  const face = w.face([w.bound(loop)], w.plane([0, 0, 0]), false);
  w.product('arc', [w.solid([face], 'arc')], ctx);
  return w.bytes();
}

const goodPlace = (w: StepText): string => `#${w.ax2([0, 0, 0])}`;

describe('읽을 수 있는 곡선·이미 센 꼴·면 모서리는 옛 동작 그대로(대조, 412차)', () => {
  it.each<{ what: string; make: Make; x: [number, number] }>([
    { what: '자른 원(배치 있음)', make: (w) => trimmed(w, circleAt(w, goodPlace(w))), x: [0, 2] },
    { what: '자른 선', make: (w) => segment(w), x: [-2, 2] },
    { what: '합성 곡선(선 토막 둘)', make: (w) => composite(w, [`#${segment(w, [-2, 0, 0], [0, 0, 0])}`, `#${segment(w, [0, 0, 0], [2, 0, 0])}`]), x: [-2, 2] },
    { what: 'PCURVE(평면 위 2D 선)', make: (w, ctx) => pcurve(w, ctx, `#${w.plane([0, 0, 0])}`), x: [0, 2] },
    { what: 'SURFACE_CURVE(3D 원 자름)', make: (w) => w.add('SURFACE_CURVE', `'',#${trimmed(w, circleAt(w, goodPlace(w)))},(),.CURVE_3D.`), x: [0, 2] },
  ])('와이어 $what: 제자리에 그림·경고 0', ({ make, x }) => {
    const s = open(wires(make));
    const { curve: ps } = wirePoints(s);
    expect(ps.length).toBeGreaterThan(0);
    const [xl, xh] = span(ps, 0);
    expect(xl).toBeCloseTo(x[0], 3);
    expect(xh).toBeCloseTo(x[1], 3);
    expect(s.warnings ?? []).toEqual([]);
  });

  it('411차 꼴(합성 곡선의 원 토막 반지름 0)은 한 번만 셈 — 「읽지 못해 뺀 부분 1곳」', () => {
    const s = open(wires((w) => composite(w, [`#${segment(w)}`, `#${trimmed(w, w.add('CIRCLE', `'',${goodPlace(w)},0.`))}`])));
    expect(wirePoints(s).curve).toEqual([]);
    expect(warn(s)).toContain('읽지 못해 뺀 부분 1곳');
  });

  it('조절점을 읽지 못한 B-스플라인은 「읽지 못해 뺀 부분」으로 한 번만 셈(겹셈 0 — 450차가 「지원하지 않는 개체」에서 옮김, bsplinectrl450)', () => {
    const s = open(
      wires((w) => w.add('B_SPLINE_CURVE_WITH_KNOTS', `'',1,(#${w.pt([0, 0, 0])},${MISSING}),.UNSPECIFIED.,.F.,.F.,(2,2),(0.,1.),.UNSPECIFIED.`)),
    );
    expect(wirePoints(s).curve).toEqual([]);
    expect(warn(s)).toContain('읽지 못해 뺀 부분 1곳');
    expect(warn(s)).not.toContain('지원하지 않는 개체');
  });

  it('자르지 않은 선(읽을 수 있음)은 「끝이 없는 곡선」으로 셈(옛 동작)', () => {
    const s = open(wires((w) => w.line([0, 0, 0], [1, 0, 0])));
    expect(warn(s)).toContain('끝이 없는 곡선(LINE 등) 1개');
    expect(warn(s)).not.toContain('읽지 못해 뺀 부분');
  });

  it('면 모서리 원 배치 못 읽음: 빠진 면 0, 두 꼭짓점을 잇는 선분(408차)·「읽지 못해 뺀 부분」으로 세지 않음', () => {
    const s = open(arcFace(() => MISSING));
    expect(meta(s).stats.failedFaces).toBe(0);
    expect(warn(s)).not.toContain('읽지 못해 뺀 부분');
    const ps = points(s, false);
    expect(Math.min(...ps.map((p) => p[0] + p[1]))).toBeGreaterThan(2 - 1e-6);
  });
});

describe('셈 밖이던 와이어 곡선을 말없이 빼지 않는다(412차)', () => {
  it.each<{ what: string; make: Make }>([
    { what: '원 배치 못 읽음 자르지 않음', make: (w) => circleAt(w, MISSING) },
    { what: '원 배치 못 읽음 매개변수 0~π/2', make: (w) => trimmed(w, circleAt(w, MISSING)) },
    { what: '원 배치 못 읽음 점으로 자름', make: (w) => w.add('TRIMMED_CURVE', `'',#${circleAt(w, MISSING)},(#${w.pt([2, 0, 0])}),(#${w.pt([0, 2, 0])}),.T.,.CARTESIAN.`) },
    { what: '타원 배치 못 읽음 매개변수 0~π/2', make: (w) => trimmed(w, w.add('ELLIPSE', `'',${MISSING},2.,1.`)) },
    { what: '쌍곡선 배치 못 읽음 매개변수 0~1', make: (w) => trimmed(w, w.add('HYPERBOLA', `'',${MISSING},2.,1.`), '1.') },
    { what: '포물선 배치 못 읽음 매개변수 0~1', make: (w) => trimmed(w, w.add('PARABOLA', `'',${MISSING},1.`), '1.') },
    { what: '자른 선 시작점 못 읽음', make: (w) => trimmed(w, lineOf(w, MISSING, vec(w, `#${w.dir([1, 0, 0])}`)), '1.') },
    { what: '자른 선 방향 개체 없음', make: (w) => trimmed(w, lineOf(w, `#${w.pt([0, 0, 0])}`, vec(w, MISSING)), '1.') },
    { what: '자른 선 방향 길이 0', make: (w) => trimmed(w, lineOf(w, `#${w.pt([0, 0, 0])}`, vec(w, `#${w.dir([0, 0, 0])}`)), '1.') },
    { what: '자르지 않은 선 시작점 못 읽음', make: (w) => lineOf(w, MISSING, vec(w, `#${w.dir([1, 0, 0])}`)) },
    { what: '합성 곡선 토막의 선 시작점 못 읽음', make: (w) => composite(w, [`#${segment(w)}`, `#${trimmed(w, lineOf(w, MISSING, vec(w, `#${w.dir([0, 1, 0])}`)), '1.')}`]) },
    { what: '합성 곡선 토막이 끝없는 선(스키마 WR1 — bounded_curve)', make: (w) => composite(w, [`#${segment(w)}`, `#${w.line([2, 0, 0], [2, 1, 0])}`]) },
    { what: '합성 곡선 가운데 토막 개체 없음(앞뒤를 현으로 이음)', make: (w) => composite(w, [`#${segment(w, [-2, 0, 0], [0, 0, 0])}`, MISSING, `#${segment(w, [0, 1, 0], [0, 2, 0])}`]) },
    { what: 'PCURVE 곡면 개체 없음', make: (w, ctx) => pcurve(w, ctx, MISSING) },
    { what: 'PCURVE 2D 표현 개체 없음', make: (w, ctx) => pcurve(w, ctx, `#${w.plane([0, 0, 0])}`, MISSING) },
    { what: 'SURFACE_CURVE 3D 곡선(원) 배치 못 읽음·PCURVE 없음', make: (w) => w.add('SURFACE_CURVE', `'',#${circleAt(w, MISSING)},(),.CURVE_3D.`) },
  ])('와이어 $what: 그 곡선만 빼고(z = 0 점 0) 이웃 선은 그림, 「읽지 못해 뺀 부분 1곳」', ({ make }) => {
    const s = open(wires(make));
    const { curve: ps, next } = wirePoints(s);
    expect(ps).toEqual([]);
    expect(span(next, 0)).toEqual([0, 10]);
    expect(warn(s)).toContain('읽지 못해 뺀 부분 1곳');
    expect(warn(s)).not.toContain('끝이 없는 곡선');
  });
});

describe('셈 없이 null이 된 와이어 곡선을 셈 길로 보낸다(412차 재발 막기)', () => {
  const geo = readFileSync(join(__dirname, '../../src/geometry.ts'), 'utf8');
  const wire = readFileSync(join(__dirname, '../../src/wire.ts'), 'utf8');

  it('Geometry.curve가 와이어 쪽 셈 없는 null을 `silent`에 적는다', () => {
    const start = geo.indexOf('  curve(id: number, forEdge = true): Curve | null {');
    expect(start).toBeGreaterThan(0);
    const body = geo.slice(start, geo.indexOf('\n  }\n', start));
    expect(body).toContain('this.silent.add(id)');
  });

  it('wire.ts 곡선 잎이 null이면 `silent`를 보고 badDims로 센다(말없는 `if (!c) continue;` 0)', () => {
    expect(wire).toContain('this.g.silent.has(l.id)');
    expect(wire).not.toMatch(/if \(!c\) continue;/);
  });

  it('합성 곡선 토막 개체가 없을 때 와이어 쪽은 현으로 잇지 않는다(말없는 `if (!s) continue;` 0)', () => {
    expect(geo).not.toMatch(/if \(!s\) continue;/);
  });
});
