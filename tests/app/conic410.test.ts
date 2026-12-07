/**
 * 410차: 쌍곡선 반축·포물선 초점 거리가 스키마 밖이면(ISO 10303-42 hyperbola의 semi_axis·semi_imag_axis는 positive_length_measure,
 * parabola는 WR1 focal_dist ≠ 0) 그 값을 그대로 써서 다른 가지·축 위 선·한 점으로 무너진 곡선을 말없이 그리지 않는다
 * (409차 다음 후보 — 408차 반지름 꼴).
 * 쓰임 갈래: 첫 반축 a ≤ 0(다른 가지·y축 위 선)·둘째 반축 b = 0(x축 위 반직선)·초점 거리 0(꼭짓점 한 점)은 모서리·와이어 모두 틀린 그림.
 * 둘째 반축 음수는 점 집합이 같아(y만 뒤집힌 매개변수) 꼭짓점 투영인 모서리·점으로 자른 선은 옛 동작이 맞고, 매개변수로 자른 와이어만
 * x축 건너편에 그린다(409차 VECTOR 크기 꼴). 초점 거리 음수는 스키마가 허용한다(반대쪽으로 열림 — 대조).
 * 후: 모서리는 읽지 못한 곡선(두 꼭짓점을 잇는 선분 — 408차 원과 같은 길), 와이어는 그리지 않고 「읽지 못해 뺀 부분」으로 센다.
 * 재발 막기: geometry.ts에 `new (Parabola|Hyperbola)Curve(f, num(` 꼴 줄 0.
 * 함수 단위·작은 합성 입력(평면 면 하나·와이어 곡선 둘) — 로컬 2초 안.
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
const hyperbola =
  (a: string, b: string): Conic =>
  (w) =>
    w.add('HYPERBOLA', `'',#${w.ax2([0, 0, 0])},${a},${b}`);
const parabola =
  (p: string): Conic =>
  (w) =>
    w.add('PARABOLA', `'',#${w.ax2([0, 0, 0])},${p}`);

/** 반축 2·1 쌍곡선의 t = ±1 점: (C, ±S) */
const C = 2 * Math.cosh(1);
const S = Math.sinh(1);
/** 바른 곡선 위의 점인지 — 쌍곡선 x²/4 − y² = 1의 x > 0 가지, 포물선(초점 거리 1) y² = 4x */
const onHyperbola = (p: P): boolean => p[0] > 0 && Math.abs((p[0] * p[0]) / 4 - p[1] * p[1] - 1) < 1e-4;
const onParabola = (p: P): boolean => p[0] >= -1e-6 && Math.abs(p[1] * p[1] - 4 * p[0]) < 1e-4;

/**
 * 평면 z = 0 위 면 하나: P1(c, −s) → 곡선 모서리 → P2(c, s) → (X, s) → (X, −s) → P1.
 * 곡선이 바르면 경계가 x = c 왼쪽으로 부푼다(쌍곡선은 꼭대기 x = 2, 포물선은 x = 0)
 */
function capFace(curve: Conic, c: number, s: number, X: number): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const P1 = w.vertex([c, -s, 0]);
  const P2 = w.vertex([c, s, 0]);
  const Q2 = w.vertex([X, s, 0]);
  const Q1 = w.vertex([X, -s, 0]);
  const e0 = w.edge(P1, P2, curve(w));
  const e1 = w.edge(P2, Q2, w.line([c, s, 0], [X, s, 0]));
  const e2 = w.edge(Q2, Q1, w.line([X, s, 0], [X, -s, 0]));
  const e3 = w.edge(Q1, P1, w.line([X, -s, 0], [c, -s, 0]));
  const loop = w.loop([w.oe(e0, true), w.oe(e1, true), w.oe(e2, true), w.oe(e3, true)]);
  const face = w.face([w.bound(loop)], w.plane([0, 0, 0]), false);
  w.product('cap', [w.solid([face], 'cap')], ctx);
  return w.bytes();
}
const hyperbolaCap = (a: string, b: string): Uint8Array => capFace(hyperbola(a, b), C, S, 5);
const parabolaCap = (p: string): Uint8Array => capFace(parabola(p), 1, 2, 3);

/**
 * 와이어 둘: (가) 곡선(z = 0)을 trims로 자른 것(기본 매개변수 0~1 — 생략하면 자르지 않은 곡선 그대로),
 * (나) z = 5에서 x 0~10 선(이웃 — 늘 그림)
 */
function wires(curve: Conic, trims: ((w: StepText) => string) | null = () => '(PARAMETER_VALUE(0.)),(PARAMETER_VALUE(1.)),.T.,.PARAMETER.'): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const c = curve(w);
  const a = trims ? w.add('TRIMMED_CURVE', `'',#${c},${trims(w)}`) : c;
  const b = w.add('TRIMMED_CURVE', `'',#${w.line([0, 0, 5], [10, 0, 5])},(PARAMETER_VALUE(0.)),(PARAMETER_VALUE(1.)),.T.,.PARAMETER.`);
  const set = w.add('GEOMETRIC_CURVE_SET', `'',(#${a},#${b})`);
  w.product('wire', [set], ctx, 'GEOMETRICALLY_BOUNDED_WIREFRAME_SHAPE_REPRESENTATION');
  return w.bytes();
}
/** 곡선 와이어(z = 0)의 점과 이웃 선(z = 5)의 점 */
function wirePoints(s: Scene3d): { curve: P[]; next: P[] } {
  const ps = points(s, true);
  return { curve: ps.filter((p) => Math.abs(p[2]) < 1e-6), next: ps.filter((p) => Math.abs(p[2] - 5) < 1e-6) };
}

describe('맞는 반축·초점 거리와 상쇄되는 갈래는 옛 동작 그대로(대조, 410차)', () => {
  it.each([
    { what: '쌍곡선 2·1', b: '1.' },
    { what: '쌍곡선 2·−1(둘째 반축 음수 — 꼭짓점 투영이라 같은 가지)', b: '-1.' },
  ])('면 모서리 $what: 빠진 면 0·경고 0, 그린 점은 모두 바른 쌍곡선이나 x ≥ C, 꼭대기 x = 2', ({ b }) => {
    const s = open(hyperbolaCap('2.', b));
    expect(meta(s).stats.failedFaces).toBe(0);
    expect(s.warnings ?? []).toEqual([]);
    const ps = points(s, false);
    expect(ps.filter((p) => !(p[0] >= C - 1e-4 || onHyperbola(p)))).toEqual([]);
    expect(span(ps, 0)[0]).toBeLessThan(2.01);
  });

  it('면 모서리 포물선 초점 거리 1: 빠진 면 0·경고 0, 그린 점은 모두 바른 포물선이나 x ≥ 1, 꼭대기 x = 0', () => {
    const s = open(parabolaCap('1.'));
    expect(meta(s).stats.failedFaces).toBe(0);
    expect(s.warnings ?? []).toEqual([]);
    const ps = points(s, false);
    expect(ps.filter((p) => !(p[0] >= 1 - 1e-4 || onParabola(p)))).toEqual([]);
    expect(span(ps, 0)[0]).toBeLessThan(0.01);
  });

  it.each([
    { what: '쌍곡선 2·1 매개변수 0~1', curve: hyperbola('2.', '1.'), trims: undefined, x: [2, C], y: [0, S] },
    {
      what: '쌍곡선 2·−1 점으로 자름(투영이라 같은 자리)',
      curve: hyperbola('2.', '-1.'),
      trims: (w: StepText) => `(#${w.pt([2, 0, 0])}),(#${w.pt([C, S, 0])}),.T.,.CARTESIAN.`,
      x: [2, C],
      y: [0, S],
    },
    { what: '포물선 1 매개변수 0~1', curve: parabola('1.'), trims: undefined, x: [0, 1], y: [0, 2] },
    { what: '포물선 −1 매개변수 0~1(스키마가 허용 — −x쪽으로 열림)', curve: parabola('-1.'), trims: undefined, x: [-1, 0], y: [-2, 0] },
  ])('와이어 $what: 제자리에 그림·경고 0', ({ curve, trims, x, y }) => {
    const s = open(trims ? wires(curve, trims) : wires(curve));
    const { curve: ps } = wirePoints(s);
    const [xl, xh] = span(ps, 0);
    const [yl, yh] = span(ps, 1);
    expect(xl).toBeCloseTo(x[0]!, 4);
    expect(xh).toBeCloseTo(x[1]!, 4);
    expect(yl).toBeCloseTo(y[0]!, 4);
    expect(yh).toBeCloseTo(y[1]!, 4);
    expect(s.warnings ?? []).toEqual([]);
  });

  it('자르지 않은 쌍곡선 −2·1 와이어: 그리지 않고 경고가 남는다(끝이 없는 곡선 · 읽지 못한 곡선)', () => {
    const s = open(wires(hyperbola('-2.', '1.'), null));
    expect(wirePoints(s).curve).toEqual([]);
    expect(wirePoints(s).next.length).toBeGreaterThan(0);
    expect(s.warnings ?? []).not.toEqual([]);
  });
});

describe('스키마 밖 반축·초점 거리를 그대로 써서 틀린 자리에 그리지 않는다(410차)', () => {
  it.each([
    { what: '첫 반축 −2(다른 가지)', a: '-2.', b: '1.' },
    { what: '첫 반축 0(y축 위 선)', a: '0.', b: '1.' },
    { what: '둘째 반축 0(x축 위 반직선)', a: '2.', b: '0.' },
  ])('면 모서리 쌍곡선 $what: 그린 점은 모두 바른 쌍곡선이나 x ≥ C(두 꼭짓점을 잇는 선분)', ({ a, b }) => {
    const ps = points(open(hyperbolaCap(a, b)), false);
    expect(ps.filter((p) => !(p[0] >= C - 1e-4 || onHyperbola(p)))).toEqual([]);
    expect(span(ps, 0)[0]).toBeGreaterThan(C - 1e-4);
  });

  it('면 모서리 포물선 초점 거리 0: 꼭짓점(원점)으로 꺾인 가시 대신 두 꼭짓점을 잇는 선분(x ≥ 1)', () => {
    const ps = points(open(parabolaCap('0.')), false);
    expect(span(ps, 0)[0]).toBeGreaterThan(1 - 1e-4);
  });

  it.each([
    { what: '쌍곡선 첫 반축 −2', curve: hyperbola('-2.', '1.') },
    { what: '쌍곡선 첫 반축 0', curve: hyperbola('0.', '1.') },
    { what: '쌍곡선 둘째 반축 −1(매개변수로 자르면 x축 건너편)', curve: hyperbola('2.', '-1.') },
    { what: '쌍곡선 둘째 반축 0', curve: hyperbola('2.', '0.') },
    { what: '쌍곡선 첫 반축 `$`', curve: hyperbola('$', '1.') },
    { what: '쌍곡선 둘째 반축 `$`', curve: hyperbola('2.', '$') },
    { what: '포물선 초점 거리 0', curve: parabola('0.') },
    { what: '포물선 초점 거리 `$`', curve: parabola('$') },
  ])('와이어 $what 매개변수 0~1: 그 곡선만 빼고(z = 0 점 0) 이웃 선은 그림, 「읽지 못해 뺀 부분 1곳」', ({ curve }) => {
    const s = open(wires(curve));
    const { curve: ps, next } = wirePoints(s);
    expect(ps).toEqual([]);
    expect(span(next, 0)).toEqual([0, 10]);
    expect(warn(s)).toContain('읽지 못해 뺀 부분 1곳');
  });
});

describe('반축·초점 거리 칸을 검사 없이 곡선에 넘기는 줄 0(410차 재발 막기)', () => {
  it('geometry.ts에 `new ParabolaCurve(f, num(`·`new HyperbolaCurve(f, num(` 꼴 줄이 없다', () => {
    const src = readFileSync(join(__dirname, '../../src/geometry.ts'), 'utf8');
    expect(src.split('\n').filter((l) => /new (Parabola|Hyperbola)Curve\(f, num\(/.test(l))).toEqual([]);
  });
});
