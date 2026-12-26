/**
 * 602차: 허용 거리는 부품의 실제 크기의 몫이다(src/extent.ts · src/brep.ts partSize). 꼭짓점만 두르면 이음선에만 꼭짓점이 있는 고리와 원판이 몇십 분의 일로, 꼭짓점이 하나뿐인 렌즈는 공 전체로 재였다.
 * 길쭉한 띠의 나눔이 끝나기 전에 멈추지 않는지(src/tessellate.ts ROUNDS)와, S자로 굽은 모서리가 곧은 것으로 보이지 않는지(src/curves.ts adaptive)도
 */
import { expect, it } from 'vitest';
import { BSplineCurve } from '../src/curves';
import type { V3 } from '../src/math';
import { NurbsCurve } from '../src/nurbs';
import { stepToScene } from '../src/scene';
import { ExtrusionSurface } from '../src/surfaces';
import { type MeshOut, tessellateFace } from '../src/tessellate';
import { write } from './comparecheck';
import { revolve, type Seg } from './solids';

/** 단면을 돌린 부품 하나를 읽은 그물 */
const read = (...prof: Seg[]) => stepToScene(new TextEncoder().encode(write({ name: 'x', kids: [{ name: 'a', solid: (w) => revolve(w, prof) }] })), { props: false }).meshes[0]!;
const count = (...prof: Seg[]): number => read(...prof).indices!.length / 3;

it('602차: 고리 · 원판은 실제 크기에 맞게 성기고, 렌즈는 공이 아니라 렌즈의 크기만큼 곱다', () => {
  const ring = count({ p: [6.3, 0], arc: [6, 0, true] }, { p: [5.7, 0], arc: [6, 0, true] });
  const disc = count({ p: [0, 0] }, { p: [50, 0] }, { p: [50, 2] }, { p: [0, 2] });
  // 반지름 100인 공에서 잘라 낸 너비 28 · 두께 1의 렌즈: 허용 거리는 0.04이지 0.35가 아니다
  const lens = count({ p: [0, 99] }, { p: [Math.sqrt(100 ** 2 - 99 ** 2), 99], arc: [0, 0, true] }, { p: [0, 100] });
  // 고치기 전에는 44,306 · 1,404 · 170개
  expect([ring > 1000 && ring < 4000, disc > 200 && disc < 400, lens > 300]).toEqual([true, true, true]);
});

it('602차: 모서리는 면의 허용 거리의 ¼로 나눠, 당겨 보아도 곡선 위의 자리를 찍을 수 있다', () => {
  const m = read({ p: [0, 0] }, { p: [50, 0] }, { p: [50, 2] }, { p: [0, 2] });
  const o = m.origin ?? [0, 0, 0];
  let sag = 0;
  for (let i = 0; i < m.edges!.length; i += 6) {
    const mid = [0, 1].map((k) => (m.edges![i + k]! + m.edges![i + 3 + k]!) / 2 + o[k]!);
    if (Math.abs(m.edges![i + 2]! - m.edges![i + 5]!) < 1e-6) sag = Math.max(sag, 50 - Math.hypot(mid[0]!, mid[1]!));
  }
  const chord = Math.hypot(100, 100, 2) * 0.001;
  expect([sag / chord < 0.251, sag / chord > 0.15]).toEqual([true, true]);
});

it('602차: S자로 굽은 모서리도 허용 거리 안에서 나눈다', () => {
  const s = new BSplineCurve(new NurbsCurve(3, Float64Array.of(0, 0, 0, 0, 1, 1, 1, 1), [[0, 0, 0], [10, 10, 0], [20, -10, 0], [30, 0, 0]], null));
  const ts: number[] = [];
  s.sample(0, 1, { chord: 0.03, angle: Math.PI / 9 }, ts);
  const all = [0, ...ts, 1];
  let far = 0;
  all.slice(1).forEach((b, i) => {
    const [p, q] = [s.point(all[i]!), s.point(b)];
    for (let k = 1; k < 8; k++) {
      const m = s.point(all[i]! + ((b - all[i]!) * k) / 8);
      far = Math.max(far, Math.abs((q[0] - p[0]) * (m[1] - p[1]) - (q[1] - p[1]) * (m[0] - p[0])) / Math.hypot(q[0] - p[0], q[1] - p[1]));
    }
  });
  // 고치기 전에는 0.097
  expect(far).toBeLessThan(0.0301);
});

it('602차: 칸이 수백인 민 곡면의 띠도 끝까지 나뉘어 허용 거리 안에 든다', () => {
  const K = Float64Array.of(0, 0, 0, 0, 1, 2, 3, 4, 4, 4, 4);
  const c = new BSplineCurve(new NurbsCurve(3, K, [0.2, -0.9, 1, -0.7, 0.8, -1, 0.4].map((y, i): V3 => [(i * 12) / 6, y * 3, 0]), null));
  const s = new ExtrusionSurface(c, [0, 0, 6]);
  const chord = 6e-5;
  const row = (v: number): V3[] => {
    const ts: number[] = [];
    c.sample(c.t0, c.t1, { chord, angle: 0.1 }, ts);
    return [c.t0, ...ts].map((t) => s.point(t, v));
  };
  const loop = [...row(0), s.point(c.t1, 0), s.point(c.t1, 1), ...row(1).reverse()];
  const out: MeshOut = { positions: [], normals: [], indices: [] };
  const acc = { area: 0, uv: [] as number[] };
  tessellateFace(s, [loop], true, { chord, angle: 0.1 }, chord * 1e-3, out, undefined, acc);
  let far = 0;
  for (let t = 0; t < out.indices.length; t += 3)
    for (const w of [[0.5, 0.5, 0], [0, 0.5, 0.5], [0.5, 0, 0.5], [1 / 3, 1 / 3, 1 / 3]]) {
      const at = (l: readonly number[], n: number, k: number): number => w.reduce((q, v, i) => q + v * l[out.indices[t + i]! * n + k]!, 0);
      const p = [0, 1].map((k) => at(out.positions, 3, k));
      // 민 곡면이라 옆에서 본 곡선까지의 거리: 곁의 매개변수에서 곡선에 발을 내린다
      let u = at(acc.uv, 2, 0);
      for (let i = 0; i < 4; i++) {
        const [q, d] = c.pointD1(u);
        u += ((p[0]! - q[0]) * d[0] + (p[1]! - q[1]) * d[1]) / (d[0] ** 2 + d[1] ** 2);
      }
      const q = c.point(u);
      far = Math.max(far, Math.hypot(p[0]! - q[0], p[1]! - q[1]));
    }
  expect(far / chord).toBeLessThan(1.01);
});
