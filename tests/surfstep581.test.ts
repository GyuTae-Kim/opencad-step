/**
 * 581차: 굽은 면이 많은 부품과 비스듬히 본 조립의 투영도가 느리던 것. 시간이 아니라 걸음의 수로 지킨다 — B-스플라인 기저를 셈한 수와, 다른 부품의 면을 뚫는지 보느라 원호의 자리를 잰 수.
 * 답이 비트까지 그대로인지는 차수에서 고치기 전 코드와 따로 견주었고(README), 여기서는 배열을 만들지 않는 셈이 만드는 셈과 같은지와 되짚은 자리가 정말 가장 가까운지 본다
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BSplineCurve, CircleCurve, closest, CompositeCurve, type Curve, LineCurve, TrimmedCurve } from '../src/curves';
import { dist, hypot2, hypot3, makeFrame, type V3 } from '../src/math';
import { Basis, bezierKnots, NurbsCurve, NurbsSurface, quasiUniformKnots } from '../src/nurbs';
import { BSplineSurface, ExtrusionSurface, RevolutionSurface, type Surface } from '../src/surfaces';
import { load, Moved, save } from './centercheck';
import { rng } from './projectcheck';
import { bottle, extrude, rect, rev, type Seg } from './solids';

const O: V3 = [3, -2, 5];
const Z: V3 = [0, 0.6, 0.8];
/** 축(O, Z) 둘레로 돌릴 곡선의 조절점들: 반지름과 높이, 축을 품은 평면에서 뜬 거리 */
const at = (r: number, h: number, off = 0): V3 => [O[0] + r, O[1] + 0.8 * off + 0.6 * h, O[2] - 0.6 * off + 0.8 * h];
const spline = (p: number, pts: V3[], knots = quasiUniformKnots(p, pts.length), weights: number[] | null = null): BSplineCurve => new BSplineCurve(new NurbsCurve(p, knots, pts, weights));
const smooth = spline(3, [at(8, 0), at(14, 4), at(5, 8), at(13, 10), at(6, 12), at(12, 16), at(8, 20)]);
const kinked = spline(2, [at(8, 0), at(14, 4), at(5, 8), at(9, 14), at(8, 20)], bezierKnots(2, 5));
const ring = spline(3, [at(8, 0), at(12, 3, 1), at(11, 8), at(5, 6, -1), at(8, 0)], quasiUniformKnots(3, 5), [1, 0.7, 1.4, 0.9, 1]);
const askew = spline(2, [at(6, 0, 2), at(9, 5, -4), at(4, 9, 3), at(7, 14, 0)]);
const joint = new CompositeCurve([new TrimmedCurve(new LineCurve(at(5, 0), [1, 0.6, 0.8]), 0, 4), new TrimmedCurve(smooth, 0, 2)]);
const curves: [string, Curve][] = [['매끈한 것', smooth], ['꺾인 것', kinked], ['닫힌 유리 곡선', ring], ['축과 한 평면에 있지 않은 것', askew], ['이은 것', joint], ['원', new CircleCurve(makeFrame(at(10, 3), [0, 0.8, -0.6], Z), 4)]];
const patch = new BSplineSurface(new NurbsSurface(2, 2, quasiUniformKnots(2, 4), quasiUniformKnots(2, 3), [0, 1, 2, 3].map((i) => [0, 1, 2].map((j): V3 => [i * 5, j * 6, ((i * 7 + j * 5) % 4) * 2])), null), 1e-6);
const surfaces: [string, Surface][] = [...curves.flatMap(([k, c]): [string, Surface][] => [[`돌린 ${k}`, new RevolutionSurface(c, O, Z, 1e-6)], [`민 ${k}`, new ExtrusionSurface(c, [2, 0.4, -0.3])]]), ['B-스플라인 곡면', patch]];
const span = (a: number, b: number, t: number): number => (Number.isFinite(a) && Number.isFinite(b) ? a + (b - a) * t : 6 * t - 3);
const evals = (run: () => void): number => {
  const spy = vi.spyOn(Basis.prototype, 'eval');
  run();
  const n = spy.mock.calls.length;
  spy.mockRestore();
  return n;
};
afterEach(() => void vi.restoreAllMocks());

describe('581차 배열을 만들지 않는 셈', () => {
  it('길이는 Math.hypot와 같고, 넘침 · 0 · 수가 아닌 것도 그대로다', () => {
    const R = rng(581);
    const val = (): number => (R() - 0.5) * 10 ** (R() * 12 - 6);
    const bad = Array.from({ length: 400 }, () => [val(), val(), val()] as const).filter(([a, b, c]) => Math.abs(hypot3(a, b, c) / Math.hypot(a, b, c) - 1) > 4e-16 || Math.abs(hypot2(a, b) / Math.hypot(a, b) - 1) > 4e-16);
    expect(bad).toEqual([]);
    for (const v of [[0, 0, 0], [3e200, 4e200, 0], [3e-200, 0, 4e-200], [Infinity, 1, NaN], [1, NaN, 2]] as V3[]) expect(hypot3(...v), v.join()).toBe(Math.hypot(...v));
  });

  it('곡선과 곡면의 점 · 미분을 칸에 적은 것이 벡터로 돌려준 것과 같다', () => {
    const [six, nine] = [new Float64Array(6), new Float64Array(9)];
    const bad: string[] = [];
    for (const [k, c] of curves)
      for (const t of [0, 0.31, 0.5, 1]) {
        const w = span(c.t0, c.t1, t);
        c.into(w, six);
        if ([...six].join() !== [...c.point(w), ...c.d1(w)].join()) bad.push(`${k} ${t}`);
      }
    for (const [k, s] of surfaces)
      for (const [a, b] of [[0, 0], [0.3, 0.7], [0.9, 0.5], [1, 1]] as const) {
        const [u, v] = [span(s.u0, s.u1, a), span(s.v0, s.v1, b)];
        s.into(u, v, nine);
        if ([...nine].join() !== s.derivs(u, v).flat().join() || dist([nine[0]!, nine[1]!, nine[2]!], s.point(u, v)) > 1e-12) bad.push(`${k} ${a} ${b}`);
      }
    expect(bad).toEqual([]);
  });

  it('가장 가까운 점은 하나씩 재어 고른 것과 같다: 거리가 꼭 같으면 앞의 것, 한도보다 멀면 없음', () => {
    const list = Float64Array.from([5, 0, 0, 0, 3, 0, 0, 0, -3, 0, 0, 3 + 1e-15, -9, 1, 1]);
    expect([closest(list, 0, 5, [0, 0, 0], Infinity), closest(list, 2, 5, [0, 0, 0], Infinity), closest(list, 0, 5, [0, 0, 0], 3), closest(list, 0, 2, [5, 0, 0], 1), closest(list, 4, 4, [0, 0, 0], 1)]).toEqual([1, 2, -1, 0, -1]);
  });

  it('되짚은 자리는 곡면에서 가장 가까운 곳이다: 곡면을 훑은 어느 점도 더 가깝지 않다', () => {
    const R = rng(5810);
    const bad: string[] = [];
    let asked = 0;
    for (const [k, s] of surfaces)
      for (let q = 0; q < 6; q++) {
        const p = s.point(span(s.u0, s.u1, R()), span(s.v0, s.v1, R())).map((v) => v + (R() - 0.5) * [0, 1e-4, 0.8][q % 3]!) as V3;
        const got = dist(s.point(...s.project(p)), p);
        asked++;
        for (let i = 0; i <= 40; i++) for (let j = 0; j <= 40; j++) if (dist(s.point(span(s.u0, s.u1, i / 40), span(s.v0, s.v1, j / 40)), p) < got - 1e-6) [i, j] = [99, bad.push(`${k} ${q}`)];
      }
    expect([bad, asked]).toEqual([[], 78]);
  });
});

describe('581차 걸음의 수', () => {
  it('곡면에서 뜬 점을 거듭 되짚어도 곡선을 처음부터 훑지 않는다', () => {
    const s = new RevolutionSurface(smooth, O, Z, 1e-6);
    const ask = (i: number): void => void s.project([O[0] + 12 + i * 0.1, O[1] + 0.6 * i, O[2] + 0.8 * i]);
    for (let i = 0; i < 8; i++) ask(i);
    // 물음마다 고치기 전에는 334번(씨앗 · 훑기 · 다듬기가 저마다 곡선을 다시 잼), 고친 뒤에는 85번
    expect(evals(() => { for (let i = 0; i < 20; i++) ask(i / 2); }) / 20).toBeLessThan(120);
  });

  it('자유 곡면 병 하나를 위에서 본 그림: 윤곽선을 맞추고 가림을 보느라 곡선을 재는 수', () => {
    const w = new Moved();
    w.product('병', [bottle(w, [[8, 0], [8, 3.25], [8, 6.5], [7, 9.25], [7, 12], [7, 14.5], [8, 17]])], w.context());
    const d = load(w);
    let lines: number[] = [];
    // 고치기 전에는 405,862번, 고친 뒤에는 68,970번
    expect(evals(() => ({ lines } = save(d, { how: 'view' }, [0, 0, 1])))).toBeLessThan(120_000);
    expect(lines).toEqual([1, 0, 1]);
  });

  it('비스듬히 본 판과 핀: 다른 부품의 면을 뚫는지는 현마다 면 하나에 한 번만 본다', () => {
    const w = new Moved();
    const c = w.context();
    const disc = (x: number, r: number): Seg[] => [{ p: [x - r, 0], arc: [x, 0, true] }, { p: [x + r, 0], arc: [x, 0, true] }];
    w.product('판', [extrude(w, [rect(-20, -8, 20, 8), rev(disc(-10, 3.2)), rev(disc(10, 3.2))], 0, 6)], c);
    for (const x of [-10, 10]) w.product(`핀 ${x}`, [extrude(w, [disc(x, 3)], -4, 9)], c);
    const d = load(w);
    const spy = vi.spyOn(Math, 'cos');
    const { lines } = save(d, { how: 'view' }, [1, -1, 0.8]);
    const n = spy.mock.calls.length;
    spy.mockRestore();
    expect(lines).toEqual([17, 0, 17]);
    // 삼각형마다 보면 88,306번이다
    expect(n).toBeLessThan(45_000);
  });
});
