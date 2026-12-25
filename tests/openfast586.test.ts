/**
 * 586차: 큰 파일을 여는 셈에서 헛일을 뺀 것이 답을 바꾸지 않는지, 그 헛일이 돌아오지 않는지(시간이 아니라 센 수로 본다).
 * - 기저(nurbs.ts Basis): 차수마다 표를 만들던 셈을 풀어 쓴 것이 표 그대로의 셈과 비트까지 같다. 같은 자리를 거듭 물으면 다시 셈하지 않는다
 * - 입체를 다시 도는 번(brep.ts meshItemPass): 나눔이 달라진 모서리만 다시 나누고, 모두 다시 나눈 것과 그물이 같다
 * - 적분(massprops.ts): 극점 곁에서 되짚은 자리를 다듬다 수십만 바퀴를 건너뛰지 않는다
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BrepMesher } from '../src/brep';
import { CircleCurve, LineCurve } from '../src/curves';
import { Geometry } from '../src/geometry';
import { FLUX, faceFlux } from '../src/massprops';
import type { V3 } from '../src/math';
import { Basis, NurbsSurface, quasiUniformKnots } from '../src/nurbs';
import { StepFile } from '../src/part21';
import { facetDeviation } from '../src/propsjob';
import { BSplineSurface, PlaneSurface } from '../src/surfaces';
import { type P3, r, StepText } from './stepText';

afterEach(() => vi.restoreAllMocks());

/** The NURBS Book A2.3을 표 그대로(값 · 1차 · 2차를 차례로) */
function byTable(U: ArrayLike<number>, p: number, s: number, u: number, nd: number): number[] {
  const N: number[][] = Array.from({ length: p + 1 }, () => new Array<number>(p + 1).fill(0));
  const left: number[] = [0];
  const right: number[] = [0];
  const over = (x: number, d: number): number => (d !== 0 ? x / d : 0);
  N[0]![0] = 1;
  for (let j = 1; j <= p; j++) {
    left[j] = u - U[s + 1 - j]!;
    right[j] = U[s + j]! - u;
    let saved = 0;
    for (let i = 0; i < j; i++) {
      N[j]![i] = right[i + 1]! + left[j - i]!;
      const t = over(N[i]![j - 1]!, N[j]![i]!);
      N[i]![j] = saved + right[i + 1]! * t;
      saved = left[j - i]! * t;
    }
    N[j]![j] = saved;
  }
  const out = N.map((row) => row[p]!);
  for (let k = 1, f = p; k <= Math.min(nd, p); f *= p - k, k++)
    for (let i = 0; i <= p; i++) {
      // 계수: 1차는 둘, 2차는 셋
      const g = (q: number): number => over(1, N[p]![q]!);
      const F = (q: number): number => N[p - 1]![q]!;
      let d = 0;
      if (k === 1) {
        if (i > 0) d = g(i - 1) * N[i - 1]![p - 1]!;
        if (i < p) d += -g(i) * N[i]![p - 1]!;
      } else {
        const [a, b] = [i > 0 ? g(i - 1) : 0, i < p ? -g(i) : 0];
        if (i > 1) d = over(a, F(i - 2)) * N[i - 2]![p - 2]!;
        if (i > 0 && i < p) d += over(b - a, F(i - 1)) * N[i - 1]![p - 2]!;
        if (i < p - 1) d += over(-b, F(i)) * N[i]![p - 2]!;
      }
      out.push(d * f);
    }
  return out;
}

describe('586차 여는 셈의 헛일', () => {
  it('기저 값과 도함수는 표로 셈한 것과 비트까지 같고(차수 1 ~ 9 · 겹친 매듭 · 매듭 위), 방금 물은 자리는 다시 셈하지 않는다', () => {
    const bad: string[] = [];
    let seen = 0;
    for (const p of [1, 2, 3, 4, 5, 7, 9])
      for (const [name, inner] of [['고름', [1, 2, 3, 4]], ['안 고름', [0.3, 0.31, 2.7, 9]], ['겹침', [1, 1, 1, 6]], ['한 조각', []]] as const) {
        const U = Float64Array.from([...new Array<number>(p + 1).fill(-0.5), ...inner, ...new Array<number>(p + 1).fill(10)]);
        const b = new Basis(p, U);
        for (const u of [-0.5, -0.1, 0, 0.305, 1, 1.7, 6, 9.99, 10])
          for (const nd of [2, 0, 1]) {
            const s = b.span(u);
            b.eval(s, u + (nd ? 0 : 1e-9), nd);
            const want = byTable(U, p, s, u + (nd ? 0 : 1e-9), nd);
            const got = Array.from(b.ders.subarray(0, want.length));
            seen++;
            if (!got.every((v, i) => Object.is(v, want[i]))) bad.push(`${p}차 ${name} u ${u} 미분 ${nd}`);
          }
      }
    expect([seen, bad]).toEqual([756, []]);
    const b = new Basis(3, quasiUniformKnots(3, 8));
    b.eval(4, 1.25, 1);
    const [first, slope] = [b.ders[0], b.ders[4]];
    b.ders[0] = 99;
    b.eval(4, 1.25, 0);
    expect(b.ders[0]).toBe(99); // 그대로 두었다
    b.eval(4, 1.5, 1);
    b.eval(4, 1.25, 1);
    expect([b.ders[0], b.ders[4]]).toEqual([first, slope]);
  });

  it('접힌 면을 풀려고 입체를 다시 돌 때 나눔이 달라진 모서리만 다시 나누고, 그물은 모두 다시 나눈 것과 같다', () => {
    // 두 원이 한 점에서 접하는 초승달(가까운 현이 엇갈려 여러 번 다시 돈다)과, 그것과 상관없는 원판 열둘을 한 껍질에
    const w = new StepText();
    const outerAt = (y: number): P3 => [Math.sqrt(10.5 ** 2 - y * y) - 0.5, y, 0];
    const innerAt = (y: number): P3 => [Math.sqrt(100 - y * y), y, 0];
    const [A, B, C] = [w.vertex([10, 0, 0]), w.vertex(outerAt(5)), w.vertex(innerAt(5))];
    const pts = Array.from({ length: 31 }, (_, i) => `#${w.pt(innerAt((5 * (30 - i)) / 30))}`);
    const spline = w.add('B_SPLINE_CURVE_WITH_KNOTS', `'',1,(${pts.join(',')}),.UNSPECIFIED.,.F.,.F.,(${pts.map((_, i) => (i % 30 ? 1 : 2)).join(',')}),(${pts.map((_, i) => r(i)).join(',')}),.UNSPECIFIED.`);
    const faces = [w.face([w.bound(w.loop([w.oe(w.edge(A, B, w.circle([-0.5, 0, 0], 10.5)), true), w.oe(w.edge(B, C, w.line(outerAt(5), innerAt(5))), true), w.oe(w.edge(C, A, spline), true)]))], w.plane([0, 0, 0]))];
    for (let i = 0; i < 12; i++) {
      const V = w.vertex([31 + i * 4, 0, 0]);
      faces.push(w.face([w.bound(w.loop([w.oe(w.edge(V, V, w.circle([30 + i * 4, 0, 0], 1)), true)]))], w.plane([0, 0, 0])));
    }
    const shell = w.add('OPEN_SHELL', `'',(${faces.map((f) => `#${f}`).join(',')})`);
    w.product('초승달과 원판', [w.add('SHELL_BASED_SURFACE_MODEL', `'',(#${shell})`)], w.context());
    const f = new StepFile(w.bytes());
    const run = (all: boolean) => {
      const m = new BrepMesher(f, new Geometry(f), () => undefined, { relTol: 1e-3, angle: Math.PI / 9 });
      const inner = m as unknown as { renewEdges(all: boolean): void; meshItemPass(...a: unknown[]): unknown };
      const passes = vi.spyOn(inner, 'meshItemPass');
      if (all) {
        const renew = inner.renewEdges.bind(m);
        inner.renewEdges = () => renew(true);
      }
      const sampled = vi.spyOn(CircleCurve.prototype, 'sample');
      const mesh = m.meshItem(f.idsOfType('SHELL_BASED_SURFACE_MODEL')[0]!);
      const got = [passes.mock.calls.length, sampled.mock.calls.length];
      vi.restoreAllMocks();
      return { mesh, passes: got[0]!, sampled: got[1]! };
    };
    const [part, whole] = [run(false), run(true)];
    expect(part.passes).toBeGreaterThan(3);
    expect(part.passes).toBe(whole.passes);
    expect(whole.sampled).toBe(13 * whole.passes); // 모두 다시 나누면 번마다 원 열셋
    expect(part.sampled).toBeLessThanOrEqual(12 + part.passes); // 원판 열둘은 한 번씩
    expect(part.mesh).toEqual(whole.mesh);
    expect(part.mesh!.triangles).toBeGreaterThan(100);
  });

  it('극점 곁의 축을 스치는 모서리를 되짚을 때 한 바퀴 안팎에 머문다(전에는 걸음 하나가 수십만 바퀴를 건너뛰어 적분이 끝나지 않는 면이 있었다)', () => {
    // 꼭짓점이 (0, 0, 0)인 원뿔 꼴의 닫힌 B-스플라인과, 꼭짓점에서 0.001 위의 축을 0.00001 비껴 지나는 곧은 모서리
    const m = 7;
    const net = Array.from({ length: m }, (_, i) => [0, 1].map((j): V3 => [j * Math.cos((Math.PI * (i % 6)) / 3), j * Math.sin((Math.PI * (i % 6)) / 3), j]));
    const s = new BSplineSurface(new NurbsSurface(3, 1, quasiUniformKnots(3, m), quasiUniformKnots(1, 2), net, null), 1e-6);
    s.projTol = Infinity;
    let far = 0;
    const see = (u: number): void => void (far = Math.max(far, Math.abs(u - s.u0) / s.periodU));
    const any = s as unknown as Record<'derivs2' | 'into2', undefined | ((...a: [number, number, Float64Array]) => unknown)>;
    for (const k of ['derivs2', 'into2'] as const) {
      const was = any[k]?.bind(s);
      if (was) any[k] = (...a) => (see(a[0]), was(...a));
    }
    const at = (x: number): V3 => [x * Math.cos(0.1) - 1e-5 * Math.sin(0.1), x * Math.sin(0.1) + 1e-5 * Math.cos(0.1), 1e-3];
    const [a, b] = [at(-3e-3), at(3e-3)];
    const uv = (p: V3) => ((q) => ({ u: q[0], v: q[1], p, pole: -1 }))(s.project(p));
    const [A, B] = [uv(a), uv(b)];
    const c = new LineCurve(a, [b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
    const outer = [A, B, { u: B.u, v: 0.5, p: s.point(B.u, 0.5), pole: -1 }, { u: A.u, v: 0.5, p: s.point(A.u, 0.5), pole: -1 }];
    const bound = faceFlux(s, [{ outer, holes: [] }], [0, 0, 1], (p) => (p === A ? { c, t0: 0, t1: 1, linear: true } : null), new Float64Array(FLUX), 1);
    expect(Number.isFinite(bound)).toBe(true);
    expect(far).toBeGreaterThan(0);
    expect(far).toBeLessThan(2);
  });

  it('삼각형으로 구한 쪽의 어림 오차는 곡면 적분의 것을 넘는 데서 그만 더한다(어느 쪽이 작은지만 본다)', () => {
    const s = new PlaneSurface({ o: [0, 0, 1], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] });
    // 평면보다 1 낮은 삼각형 열: 하나에 ½씩
    const P = Array.from({ length: 10 }, (_, i) => [i, 0, 0, i + 1, 0, 0, i, 1, 0]).flat();
    const uv = Array.from({ length: 30 }, (_, i) => [P[i * 3]!, P[i * 3 + 1]!]).flat();
    const I = Array.from({ length: 30 }, (_, i) => i);
    const asked = vi.spyOn(s, 'point');
    expect(facetDeviation(s, P, I, 0, 30, 0, uv)).toBeCloseTo(5, 12);
    expect(asked).toHaveBeenCalledTimes(10);
    asked.mockClear();
    expect(facetDeviation(s, P, I, 0, 30, 0, uv, 0.8)).toBeGreaterThan(0.8);
    expect(asked).toHaveBeenCalledTimes(2);
  });
});
