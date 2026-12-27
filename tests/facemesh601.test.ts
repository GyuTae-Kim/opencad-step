/** 601차: 원환 · 둥글린 모 · 원뿔이 허용 거리에 드는 것보다 몇 배에서 백 배 넘게 잘게 나뉘고, 큰 면은 삼각형 한도에 먼저 닿아 거친 데가 남던 것(src/tessellate.ts spaced · misses · leans) */
import { expect, it } from 'vitest';
import { makeFrame, type V3 } from '../src/math';
import { NurbsSurface } from '../src/nurbs';
import { BSplineSurface, ConeSurface, type Surface, TorusSurface } from '../src/surfaces';
import { type MeshOut, tessellateFace } from '../src/tessellate';

const F = makeFrame([3, -2, 7], [1, 2, 3], [1, 0, 0]);
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** 매개변수 네모의 둘레(변마다 n토막) */
const rim = (s: Surface, [u0, u1]: [number, number], [v0, v1]: [number, number], [nu, nv]: [number, number]): V3[] => {
  const side = (n: number, at: (t: number) => V3): V3[] => Array.from({ length: n }, (_, i) => at(i / n));
  const [du, dv] = [u1 - u0, v1 - v0];
  return [...side(nu, (t) => s.point(u0 + du * t, v0)), ...side(nv, (t) => s.point(u1, v0 + dv * t)), ...side(nu, (t) => s.point(u1 - du * t, v1)), ...side(nv, (t) => s.point(u0, v1 - dv * t))];
};
/** 나눈 답: 삼각형 수, 곡면에서 가장 먼 거리(현 높이의 배), 경계에 닿지 않은 삼각형이 세 법선에서 가장 많이 기운 각(허용 각의 배) */
function look(s: Surface, loops: V3[][], chord: number, deg: number, far: (p: V3) => number, most?: number): { n: number; far: number; lean: number } {
  const out: MeshOut = { positions: [], normals: [], indices: [] };
  tessellateFace(s, loops, true, { chord, angle: (deg * Math.PI) / 180 }, chord * 1e-3, out, most);
  const { positions: P, normals: N, indices: I } = out;
  const edge = new Set(loops.flat().map((p) => p.join()));
  const at = (l: number[], i: number): V3 => [l[i * 3]!, l[i * 3 + 1]!, l[i * 3 + 2]!];
  let [off, lean] = [0, 0];
  for (let t = 0; t < I.length; t += 3) {
    const [a, b, c] = [at(P, I[t]!), at(P, I[t + 1]!), at(P, I[t + 2]!)];
    for (const [x, y, z] of [[1 / 3, 1 / 3, 1 / 3], [0.5, 0.5, 0], [0, 0.5, 0.5], [0.5, 0, 0.5], [0.4, 0.4, 0.2]] as const) off = Math.max(off, far([0, 1, 2].map((k) => a[k]! * x + b[k]! * y + c[k]! * z) as V3));
    if ([a, b, c].some((p) => edge.has(p.join()))) continue;
    const n = cross(sub(b, a), sub(c, a));
    const m = [0, 1, 2].map((k) => N[I[t]! * 3 + k]! + N[I[t + 1]! * 3 + k]! + N[I[t + 2]! * 3 + k]!) as V3;
    lean = Math.max(lean, Math.acos(Math.min(1, dot(n, m) / Math.sqrt(dot(n, n) * dot(m, m)))));
  }
  return { n: I.length / 3, far: off / chord, lean: (lean * 180) / Math.PI / deg };
}
/** 틀의 좌표에서 [축까지의 거리, 높이] */
const polar = (p: V3): [number, number] => {
  const w = sub(p, F.o);
  return [Math.hypot(dot(w, F.x), dot(w, F.y)), dot(w, F.z)];
};
const tube = (R: number, r: number) => (p: V3): number => { const [q, z] = polar(p); return Math.abs(Math.hypot(q - R, z) - r); };

it('601차: 고리 · 가는 관 · 원뿔 · 반지름이 변하는 둥글기를 허용 안에서 몇 배 적은 삼각형으로 나눈다', () => {
  const ring = new TorusSurface(F, 6, 0.3);
  // 관의 반지름이 허용 거리의 세 배: 길이 방향으로 처진 만큼에 삼각형이 서던 것
  const thin = new TorusSurface(F, 84, 0.5);
  const cone = new ConeSurface(F, 20, 0.6);
  // 반지름 2에서 8까지 변하는 4분의 1 둥글기: 길이 방향의 선은 모두 곧은데 매개변수의 빠르기가 고르지 않다
  const K = Float64Array.of(0, 0, 0, 0, 1, 2, 3, 4, 4, 4, 4);
  const net = Array.from({ length: 7 }, (_, i) => { const [r, z] = [2 + i, i * 8]; return ([[0, r], [0, r * 0.4477], [r * 0.4477, 0], [r, 0]] as const).map(([x, y]): V3 => [x, y, z]); });
  const blend = new BSplineSurface(new NurbsSurface(3, 3, K, Float64Array.of(0, 0, 0, 0, 1, 1, 1, 1), net, null), 1e-6);
  const slope = Math.tan(0.6);
  const got = {
    고리: look(ring, [], 0.003, 20, tube(6, 0.3)),
    '가는 관': look(thin, [rim(thin, [0, 1.2], [0, Math.PI / 2], [12, 5])], 0.17, 20, tube(84, 0.5)),
    원뿔: look(cone, [rim(cone, [0, 2], [0, 40], [60, 1])], 0.005, 10, (p) => { const [q, z] = polar(p); return Math.abs(q - 20 - z * slope) * Math.cos(0.6); }),
    // z로 자른 단면은 크기만 다른 같은 곡선이다: 가장 작은 단면으로 줄여 그 곡선까지의 거리를 잰다
    '변하는 둥글기': look(blend, [rim(blend, [0, 4], [0, 1], [1, 30])], 0.004, 20, ([x, y, z]) => {
      const r = 2 + z / 8;
      let [lo, hi] = [0, 1];
      const on = (t: number): [number, number] => { const [b1, b2, b3] = [3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3]; return [r * (0.4477 * b2 + b3), r * ((1 - t) ** 3 + 0.4477 * b1)]; };
      const d = (t: number): number => { const [p, q] = on(t); return Math.hypot(p - x, q - y); };
      for (let i = 0; i < 40; i++) { const [l, h] = [lo + (hi - lo) / 3, hi - (hi - lo) / 3]; if (d(l) < d(h)) hi = h; else lo = l; }
      return d((lo + hi) / 2);
    }),
  };
  // 고치기 전에는 37,364 · 512(허용 각의 네 배로 섬) · 5,630 · 131,366개
  const most: Record<string, number> = { 고리: 12_000, '가는 관': 300, 원뿔: 200, '변하는 둥글기': 1_500 };
  expect(Object.entries(got).filter(([k, v]) => v.n > most[k]! || v.far > 1.1 || v.lean > 1.001)).toEqual([]);
});

it('601차: 삼각형 한도가 있어도 고르게 나눠, 한도에 닿기 전에 면이 모두 허용 안에 든다', () => {
  const s = new TorusSurface(F, 40, 8);
  const r = look(s, [rim(s, [0, 3], [0, 3], [40, 20])], 0.05, 10, tube(40, 8), 8_000);
  expect([r.far < 1.1, r.lean < 1.001, r.n < 8_000]).toEqual([true, true, true]);
});

it('606차: 고리의 변을 따라 법선이 허용 각보다 도는 물결 면에서, 새 점이 그 변 위로 끝없이 다가가지 않는다', () => {
  const pole = (i: number, j: number): V3 => [i * 10, j * 10, (i + j) % 2 ? 3 : -3];
  const knots = Float64Array.from([0, 0, 0, 0, 1, 2, 2, 2, 2]);
  const s = new BSplineSurface(new NurbsSurface(3, 3, knots, knots, Array.from({ length: 5 }, (_, i) => Array.from({ length: 5 }, (__, j) => pole(i, j))), null), 1e-6);
  const loop = rim(s, [0, 2], [0, 2], [16, 16]);
  const out: MeshOut = { positions: [], normals: [], indices: [] };
  const acc = { area: 0, uv: [] as number[] };
  tessellateFace(s, [loop], true, { chord: 0.2, angle: (8 * Math.PI) / 180 }, 2e-4, out, undefined, acc);
  const edge = new Set(loop.map((p) => p.join()));
  let near = 0;
  for (let i = 0; i < acc.uv.length; i += 2) if (Math.min(acc.uv[i]!, acc.uv[i + 1]!, 2 - acc.uv[i]!, 2 - acc.uv[i + 1]!) < 1e-4 && !edge.has(out.positions.slice((i / 2) * 3, (i / 2) * 3 + 3).join())) near++;
  // 앞 판: 삼각형 1,524개 · 변에서 매개변수의 만분의 하나 안에 놓인 안쪽 점 452개
  expect([near, out.indices.length / 3 < 700]).toEqual([0, true]);
});

it('607차: 경계가 허용 안인 용수철 면은 끝까지 나눠, 거꾸로 선 삼각형을 남기지 않는다', () => {
  const knots = (n: number): Float64Array => Float64Array.from({ length: n + 4 }, (_, i) => Math.min(n - 3, Math.max(0, i - 3)));
  const pole = (i: number, j: number): V3 => {
    const [a, b] = [(i * Math.PI) / 6, (j * Math.PI) / 4];
    return [(10 + 0.6 * Math.cos(b)) * Math.cos(a), (10 + 0.6 * Math.cos(b)) * Math.sin(a), 0.6 * Math.sin(b) + (2.4 * a) / (2 * Math.PI)];
  };
  const s = new BSplineSurface(new NurbsSurface(3, 3, knots(15), knots(11), Array.from({ length: 15 }, (_, i) => Array.from({ length: 11 }, (__, j) => pole(i, j))), null), 1e-6);
  const loop = rim(s, [0, 12], [0, 4], [256, 16]);
  const out: MeshOut = { positions: [], normals: [], indices: [] };
  tessellateFace(s, [loop], true, { chord: 0.02, angle: Math.PI / 18 }, 2e-5, out);
  const at = (l: number[], i: number): V3 => [l[i * 3]!, l[i * 3 + 1]!, l[i * 3 + 2]!];
  let back = 0;
  for (let t = 0; t < out.indices.length; t += 3) {
    const q = out.indices.slice(t, t + 3);
    if (q.some((i) => i < loop.length)) continue;
    const [a, b, c] = q.map((i) => at(out.positions, i)) as [V3, V3, V3];
    if (q.reduce((n, i) => n + dot(at(out.normals, i), cross(sub(b, a), sub(c, a))), 0) < 0) back++;
  }
  // 앞 판은 마흔 번에서 멈춰 둘이 거꾸로 섰다
  expect([back, out.indices.length / 3 < 15000]).toEqual([0, true]);
});

it('609차: 용수철 면의 점을 되짚으면 곁을 지나는 다른 바퀴에 멈추지 않는다', () => {
  const knots = (n: number): Float64Array => Float64Array.from({ length: n + 4 }, (_, i) => Math.min(n - 3, Math.max(0, i - 3)));
  const s = new BSplineSurface(new NurbsSurface(3, 3, knots(24), knots(11), Array.from({ length: 24 }, (_, i) => Array.from({ length: 11 }, (__, j): V3 => {
    const [a, b] = [(i * Math.PI) / 6, (j * Math.PI) / 4];
    return [(20 + 4 * Math.cos(b)) * Math.cos(a), (20 + 4 * Math.cos(b)) * Math.sin(a), 4 * Math.sin(b) + (10 * a) / (2 * Math.PI)];
  })), null), 1e-6);
  s.projTol = 1e-4;
  let [seen, far] = [0, 0];
  for (let i = 0; i <= 30; i++)
    for (let j = 0; j <= 14; j++) {
      const p = s.point(0.7 * i, 0.5 * j);
      const d = sub(s.point(...s.project(p)), p);
      seen++;
      if (dot(d, d) > 1e-6) far++;
    }
  // 앞 판은 27곳에서 멀게는 2.9 mm 떨어진 다른 바퀴로 갔다
  expect([seen, far]).toEqual([465, 0]);
});
