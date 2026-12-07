/**
 * 411차: 선 형상(와이어)·PMI의 원·타원 반지름이 `$`·0·음수면(ISO 10303-42 circle radius·ellipse semi_axis_1·semi_axis_2는
 * positive_length_measure) 408차가 그 곡선을 읽지 못한 곡선(null)으로 바꾸었지만, 와이어 잎은 곡선이 없으면 말없이 건너뛰어
 * (wire.ts `if (!c) continue`) 원·타원이 경고 없이 빠졌다(410차 남은 일 — 쌍곡선·포물선은 410차 `badDims` 길).
 * 쓰임 갈래: 자르지 않은 원·타원 잎(곡선 개체 그대로)·TRIMMED_CURVE(바탕을 못 읽음 — 매개변수·점 어느 쪽 자름이든)·합성 곡선 토막.
 * 면 모서리(forEdge)는 408차 그대로 두 꼭짓점을 잇는 선분이고 세지 않는다(대조).
 * 후: 그런 와이어 곡선은 그리지 않고 「읽지 못해 뺀 부분」으로 센다(이웃 선은 그대로).
 * 재발 막기: geometry.ts 원·타원·포물선·쌍곡선 곡선 갈래마다 `this.badDims.add(id)`, `dimsOk`에 네 바탕 이름.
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

/** 곡선 개체를 만드는 함수(원점·z축 (0,0,1)·x축 (1,0,0) 자리) */
type Conic = (w: StepText) => number;
const circle =
  (r: string): Conic =>
  (w) =>
    w.add('CIRCLE', `'',#${w.ax2([0, 0, 0])},${r}`);
const ellipse =
  (r1: string, r2: string): Conic =>
  (w) =>
    w.add('ELLIPSE', `'',#${w.ax2([0, 0, 0])},${r1},${r2}`);

const byParam = (): string => `(PARAMETER_VALUE(0.)),(PARAMETER_VALUE(${HALF_PI})),.T.,.PARAMETER.`;
const byPoint = (w: StepText): string => `(#${w.pt([2, 0, 0])}),(#${w.pt([0, 2, 0])}),.T.,.CARTESIAN.`;

/** 이웃 선(z = 5에서 x 0~10 — 늘 그림) */
const neighbour = (w: StepText): number =>
  w.add('TRIMMED_CURVE', `'',#${w.line([0, 0, 5], [10, 0, 5])},(PARAMETER_VALUE(0.)),(PARAMETER_VALUE(1.)),.T.,.PARAMETER.`);

/**
 * 와이어 둘: (가) 곡선(z = 0)을 trims로 자른 것(null이면 자르지 않은 곡선 개체 그대로), (나) 이웃 선
 */
function wires(curve: Conic, trims: ((w: StepText) => string) | null): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const c = curve(w);
  const a = trims ? w.add('TRIMMED_CURVE', `'',#${c},${trims(w)}`) : c;
  const set = w.add('GEOMETRIC_CURVE_SET', `'',(#${a},#${neighbour(w)})`);
  w.product('wire', [set], ctx, 'GEOMETRICALLY_BOUNDED_WIREFRAME_SHAPE_REPRESENTATION');
  return w.bytes();
}

/** 합성 곡선 와이어: 선 토막((−2,0,0)→(2,0,0)) + 원 토막(매개변수 0~π/2) 하나와 이웃 선 */
function composite(r: string): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const seg1 = w.add('TRIMMED_CURVE', `'',#${w.line([-2, 0, 0], [2, 0, 0])},(PARAMETER_VALUE(0.)),(PARAMETER_VALUE(1.)),.T.,.PARAMETER.`);
  const seg2 = w.add('TRIMMED_CURVE', `'',#${circle(r)(w)},${byParam()}`);
  const s1 = w.add('COMPOSITE_CURVE_SEGMENT', `.CONTINUOUS.,.T.,#${seg1}`);
  const s2 = w.add('COMPOSITE_CURVE_SEGMENT', `.CONTINUOUS.,.T.,#${seg2}`);
  const cc = w.add('COMPOSITE_CURVE', `'',(#${s1},#${s2}),.F.`);
  const set = w.add('GEOMETRIC_CURVE_SET', `'',(#${cc},#${neighbour(w)})`);
  w.product('wire', [set], ctx, 'GEOMETRICALLY_BOUNDED_WIREFRAME_SHAPE_REPRESENTATION');
  return w.bytes();
}

/** 곡선 와이어(z = 0)의 점과 이웃 선(z = 5)의 점 */
function wirePoints(s: Scene3d): { curve: P[]; next: P[] } {
  const ps = points(s, true);
  return { curve: ps.filter((p) => Math.abs(p[2]) < 1e-6), next: ps.filter((p) => Math.abs(p[2] - 5) < 1e-6) };
}

/**
 * 평면 z = 0 위 면 하나: A(2,0) → 원 모서리 → B(0,2) → (2,2) → A. 원이 바르면 경계가 (√2, √2)까지 부풀고,
 * 반지름을 읽지 못하면 408차대로 A·B를 잇는 선분
 */
function arcFace(r: string): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const A = w.vertex([2, 0, 0]);
  const B = w.vertex([0, 2, 0]);
  const Q = w.vertex([2, 2, 0]);
  const e0 = w.edge(A, B, circle(r)(w));
  const e1 = w.edge(B, Q, w.line([0, 2, 0], [2, 2, 0]));
  const e2 = w.edge(Q, A, w.line([2, 2, 0], [2, 0, 0]));
  const loop = w.loop([w.oe(e0, true), w.oe(e1, true), w.oe(e2, true)]);
  const face = w.face([w.bound(loop)], w.plane([0, 0, 0]), false);
  w.product('arc', [w.solid([face], 'arc')], ctx);
  return w.bytes();
}

describe('맞는 반지름과 면 모서리는 옛 동작 그대로(대조, 411차)', () => {
  it.each([
    { what: '원 2 자르지 않음', curve: circle('2.'), trims: null, x: [-2, 2], y: [-2, 2] },
    { what: '원 2 매개변수 0~π/2', curve: circle('2.'), trims: byParam, x: [0, 2], y: [0, 2] },
    { what: '원 2 점으로 자름', curve: circle('2.'), trims: byPoint, x: [0, 2], y: [0, 2] },
    { what: '타원 2·1 매개변수 0~π/2', curve: ellipse('2.', '1.'), trims: byParam, x: [0, 2], y: [0, 1] },
    { what: '타원 2·1 자르지 않음', curve: ellipse('2.', '1.'), trims: null, x: [-2, 2], y: [-1, 1] },
  ])('와이어 $what: 제자리에 그림·경고 0', ({ curve, trims, x, y }) => {
    const s = open(wires(curve, trims));
    const { curve: ps } = wirePoints(s);
    const [xl, xh] = span(ps, 0);
    const [yl, yh] = span(ps, 1);
    // 자르지 않은 곡선은 현 나눔이 t = π를 밟지 않아 끝이 반지름보다 조금 안쪽(−1.986)이라 소수 1자리로 본다
    expect(xl).toBeCloseTo(x[0]!, 1);
    expect(xh).toBeCloseTo(x[1]!, 1);
    expect(yl).toBeCloseTo(y[0]!, 1);
    expect(yh).toBeCloseTo(y[1]!, 1);
    expect(s.warnings ?? []).toEqual([]);
  });

  it('합성 곡선(선 토막 + 원 2 토막): 제자리에 그림·경고 0', () => {
    const s = open(composite('2.'));
    const { curve: ps } = wirePoints(s);
    expect(span(ps, 0)).toEqual([-2, 2]);
    expect(span(ps, 1)[1]).toBeCloseTo(2, 2);
    expect(s.warnings ?? []).toEqual([]);
  });

  it('면 모서리 원 2: 빠진 면 0·경고 0, 경계가 (√2, √2)까지 부풂', () => {
    const s = open(arcFace('2.'));
    expect(meta(s).stats.failedFaces).toBe(0);
    expect(s.warnings ?? []).toEqual([]);
    const ps = points(s, false);
    expect(Math.min(...ps.map((p) => p[0] + p[1]))).toBeCloseTo(2, 2);
    expect(Math.max(...ps.map((p) => Math.hypot(p[0], p[1])))).toBeCloseTo(Math.hypot(2, 2), 4);
  });

  it.each(['0.', '-2.', '$'])('면 모서리 원 반지름 %s: 두 꼭짓점을 잇는 선분(408차)·「읽지 못해 뺀 부분」으로 세지 않음', (r) => {
    const s = open(arcFace(r));
    expect(meta(s).stats.failedFaces).toBe(0);
    expect(warn(s)).not.toContain('읽지 못해 뺀 부분');
    const ps = points(s, false);
    expect(Math.min(...ps.map((p) => p[0] + p[1]))).toBeGreaterThan(2 - 1e-6);
  });
});

describe('스키마 밖 반지름의 와이어 원·타원을 말없이 빼지 않는다(411차)', () => {
  it.each([
    { what: '원 반지름 0 자르지 않음', curve: circle('0.'), trims: null },
    { what: '원 반지름 −2 자르지 않음', curve: circle('-2.'), trims: null },
    { what: '원 반지름 `$` 자르지 않음', curve: circle('$'), trims: null },
    { what: '원 반지름 0 매개변수 0~π/2', curve: circle('0.'), trims: byParam },
    { what: '원 반지름 −2 매개변수 0~π/2', curve: circle('-2.'), trims: byParam },
    { what: '원 반지름 `$` 매개변수 0~π/2', curve: circle('$'), trims: byParam },
    { what: '원 반지름 −2 점으로 자름', curve: circle('-2.'), trims: byPoint },
    { what: '타원 첫 반지름 0 매개변수 0~π/2', curve: ellipse('0.', '1.'), trims: byParam },
    { what: '타원 둘째 반지름 −1 매개변수 0~π/2', curve: ellipse('2.', '-1.'), trims: byParam },
    { what: '타원 첫 반지름 `$` 매개변수 0~π/2', curve: ellipse('$', '1.'), trims: byParam },
    { what: '타원 둘째 반지름 0 자르지 않음', curve: ellipse('2.', '0.'), trims: null },
  ])('와이어 $what: 그 곡선만 빼고(z = 0 점 0) 이웃 선은 그림, 「읽지 못해 뺀 부분 1곳」', ({ curve, trims }) => {
    const s = open(wires(curve, trims));
    const { curve: ps, next } = wirePoints(s);
    expect(ps).toEqual([]);
    expect(span(next, 0)).toEqual([0, 10]);
    expect(warn(s)).toContain('읽지 못해 뺀 부분 1곳');
  });

  it('합성 곡선의 원 토막 반지름 0: 합성 곡선을 그리지 않고(z = 0 점 0) 이웃 선은 그림, 「읽지 못해 뺀 부분 1곳」', () => {
    const s = open(composite('0.'));
    const { curve: ps, next } = wirePoints(s);
    expect(ps).toEqual([]);
    expect(span(next, 0)).toEqual([0, 10]);
    expect(warn(s)).toContain('읽지 못해 뺀 부분 1곳');
  });
});

describe('원·타원·쌍곡선·포물선 바탕을 읽지 못하면 셈 길로 보낸다(411차 재발 막기)', () => {
  const src = readFileSync(join(__dirname, '../../src/geometry.ts'), 'utf8');

  it.each(['CIRCLE', 'ELLIPSE', 'PARABOLA', 'HYPERBOLA'])('buildCurve의 %s 갈래가 `this.badDims.add(id)`로 센다', (type) => {
    const start = src.indexOf(`case '${type}': {`);
    expect(start).toBeGreaterThan(0);
    const end = src.indexOf("case '", start + 8);
    expect(src.slice(start, end)).toContain('this.badDims.add(id)');
  });

  it('dimsOk가 네 바탕(원·타원·쌍곡선·포물선)을 본다', () => {
    const start = src.indexOf('private dimsOk(');
    const body = src.slice(start, src.indexOf('\n  }\n', start));
    for (const t of ['CIRCLE', 'ELLIPSE', 'HYPERBOLA', 'PARABOLA']) expect(body).toContain(`'${t}'`);
  });
});
