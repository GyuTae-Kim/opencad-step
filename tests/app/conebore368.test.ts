/**
 * 368차: 개체 측정 「부품 사이 최소 거리」 — 원뿔 구멍(접시 자리 — 판 20×10×2, 구멍 벽은 원뿔: 바닥 반지름 1 → 윗면 2, 반각 탄젠트 0.5) 안의 축이 나란한 핀(합성 자료).
 * 367차까지는 구멍 벽이 원기둥일 때만 끝 원 후보·받기가 있었다 — 원뿔 벽은 잣대 ρ(구멍 축 거리)가 기운 벽까지 참 거리보다 작은 하한이라 늘 「≈」 삼각형 값이었다.
 * - 고친 뒤: 원뿔 구멍 잣대 ρ′ = cos α · ρ − sin α · h(h = 구멍 원뿔 꼭짓점에서 열리는 쪽 축 높이) — 볼록·1-립시츠이고 원뿔 입체 안에서 −ρ′가 벽까지 거리.
 *   핀 테두리 원(과 367차 꼭짓점) 위 ρ′ 최댓값 v가 0보다 작으면 그 점과 벽 위 발(거리 −v)을 후보로, 발이 잘린 벽 안이고 나머지 면이 갈리면 받는다
 * - 받지 않는 것: 핀 아래 끝 원이 원뿔 입체 밖(구멍 아래로 빠져나온 핀), 발이 판 밖(핀 아래 끝이 판 바닥 가까이), 작은 끝 원 값을 받기에 바로 줌,
 *   기운 축(368차 — 「≈」 그대로였고 369차부터 받음: tests/app/tiltcone369.test.ts)
 */
import { describe, expect, it } from 'vitest';
import { buildBvh } from 'opencad-viewer3d/bvh';
import { closestBetween, type ClosestShape } from 'opencad-viewer3d/closest';
import type { Mesh3d } from 'opencad-viewer3d/types';
import { stepToSceneDeferred } from '../../src/scene';
import { createDoc } from '../../src/app/doc';
import { toWorld } from '../../src/app/curvesnap';
import { certifySteps, drain, rho } from '../../src/app/exactbound';
import { exactParts, type ExactScene } from '../../src/app/exactdist';
import { cone, cylinder, r, StepText, type P3 } from '../stepText';

type V3 = [number, number, number];

/** 구멍: 바닥(z = 0) 반지름, 윗면(z = 2) 반지름 — 벽 반지름 R(z) = 1 + z/2 */
const R0 = 1;
const R1 = 2;
const d3 = (a: readonly number[], b: readonly number[]): number => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
/** 구멍 축(10, 5, z)까지 거리 */
const rhoHole = (p: readonly number[]): number => Math.hypot(p[0]! - 10, p[1]! - 5);
/** 기울기 deg°(x축 쪽)의 축 방향 */
const lean = (deg: number): P3 => [Math.sin((deg * Math.PI) / 180), 0, Math.cos((deg * Math.PI) / 180)];

/** 점 p와 원뿔 벽 사이 거리 — 받는 식과 따로: p가 놓인 자오 반평면에서 벽 선분 (R0, 0)–(R1, 2)까지 평면 거리와 그 선분 매개변수 s(0 < s < 1이면 발이 벽 안) */
function wall2d(p: readonly number[]): { d: number; s: number } {
  const x = rhoHole(p) - R0;
  const z = p[2]!;
  const dx = R1 - R0;
  const dz = 2;
  const s = (x * dx + z * dz) / (dx * dx + dz * dz);
  const t = Math.min(1, Math.max(0, s));
  return { d: Math.hypot(x - dx * t, z - dz * t), s };
}

/** 축에 수직인 끝 원(중심 c, 반지름 rad) 위 벽까지 거리의 최솟값과 그 점 — 촘촘한 표본 3,600개 가운데 가장 작은 것의 이웃 사이를 삼분 탐색 */
function rimOracle(c: readonly number[], rad: number): { v: number; p: V3; s: number } {
  const at = (t: number): V3 => [c[0]! + rad * Math.cos(t), c[1]! + rad * Math.sin(t), c[2]!];
  const N = 3600;
  const T = 2 * Math.PI;
  let bi = 0;
  for (let i = 1; i <= N; i++) if (wall2d(at((T * i) / N)).d < wall2d(at((T * bi) / N)).d) bi = i;
  let lo = (T * (bi - 1)) / N;
  let hi = (T * (bi + 1)) / N;
  for (let k = 0; k < 200; k++) {
    const m1 = lo + (hi - lo) / 3;
    const m2 = hi - (hi - lo) / 3;
    if (wall2d(at(m1)).d > wall2d(at(m2)).d) lo = m1;
    else hi = m2;
  }
  const p = at((lo + hi) / 2);
  const w = wall2d(p);
  return { v: w.d, p, s: w.s };
}

/** 20×10×2 판에 (10, 5) 중심 원뿔 관통 구멍(바닥 반지름 R0, 윗면 R1 — plateWithHole 꼴, 벽만 원뿔) */
function plateWithConeHole(w: StepText): number {
  const P = (i: number): P3 => [i & 1 ? 20 : 0, i & 2 ? 10 : 0, i & 4 ? 2 : 0];
  const V = Array.from({ length: 8 }, (_, i) => w.vertex(P(i)));
  const edges = new Map<string, number>();
  const oe = (i: number, j: number) => {
    const k = i < j ? `${i}-${j}` : `${j}-${i}`;
    let e = edges.get(k);
    if (e === undefined) {
      const [s, t] = i < j ? [i, j] : [j, i];
      e = w.edge(V[s]!, V[t]!, w.line(P(s), P(t)));
      edges.set(k, e);
    }
    return w.oe(e, i < j);
  };
  const quad = (q: number[]) => w.loop(q.map((i, k) => oe(i, q[(k + 1) % 4]!)));
  const Hb = w.vertex([10 + R0, 5, 0]);
  const Ht = w.vertex([10 + R1, 5, 2]);
  const Cb = w.edge(Hb, Hb, w.circle([10, 5, 0], R0));
  const Ct = w.edge(Ht, Ht, w.circle([10, 5, 2], R1));
  const L = w.edge(Hb, Ht, w.line([10 + R0, 5, 0], [10 + R1, 5, 2]));
  const list = [
    w.face([w.bound(quad([0, 2, 3, 1])), w.bound(w.loop([w.oe(Cb, true)]), false)], w.plane([0, 0, 0]), false),
    w.face([w.bound(quad([4, 5, 7, 6])), w.bound(w.loop([w.oe(Ct, false)]), false)], w.plane([0, 0, 2])),
    w.face([w.bound(quad([0, 1, 5, 4]))], w.plane([0, 0, 0], [0, -1, 0])),
    w.face([w.bound(quad([2, 6, 7, 3]))], w.plane([0, 10, 0], [0, 1, 0])),
    w.face([w.bound(quad([0, 4, 6, 2]))], w.plane([0, 0, 0], [-1, 0, 0], [0, 1, 0])),
    w.face([w.bound(quad([1, 3, 7, 5]))], w.plane([20, 0, 0], [1, 0, 0], [0, 1, 0])),
    // 원뿔 벽(법선은 축 쪽): 자리 (10, 5, 0) +z, 반지름 R0, 반각 atan((R1 − R0)/2)
    w.face(
      [w.bound(w.loop([w.oe(L, true), w.oe(Ct, true), w.oe(L, false), w.oe(Cb, false)]))],
      w.add('CONICAL_SURFACE', `'',#${w.ax2([10, 5, 0])},${r(R0)},${r(Math.atan((R1 - R0) / 2))}`),
      false,
    ),
  ];
  return w.solid(list, 'plate');
}

/** 밑 반지름 r0(z = 0), 윗 반지름 r1(z = h) 원뿔대(tiltcone366 꼴 — 이음선 하나) */
function frustum(w: StepText, r0: number, r1: number, h: number): number {
  const Vb = w.vertex([r0, 0, 0]);
  const Vt = w.vertex([r1, 0, h]);
  const Cb = w.edge(Vb, Vb, w.circle([0, 0, 0], r0));
  const Ct = w.edge(Vt, Vt, w.circle([0, 0, h], r1));
  const L = w.edge(Vb, Vt, w.line([r0, 0, 0], [r1, 0, h]));
  const bottom = w.face([w.bound(w.loop([w.oe(Cb, false)]))], w.plane([0, 0, 0]), false);
  const top = w.face([w.bound(w.loop([w.oe(Ct, true)]))], w.plane([0, 0, h]));
  const narrow = r0 > r1;
  const place = narrow ? w.ax2([0, 0, h], [0, 0, -1], [1, 0, 0]) : w.ax2([0, 0, 0]);
  const surf = w.add('CONICAL_SURFACE', `'',#${place},${r(narrow ? r1 : r0)},${r(Math.atan(Math.abs(r0 - r1) / h))}`);
  const side = w.face([w.bound(w.loop([w.oe(Cb, true), w.oe(L, true), w.oe(Ct, false), w.oe(L, false)]))], surf);
  return w.solid([bottom, top, side], 'frustum');
}

/** 조립: 부품(이름, 만들기, 자리 원점, 자리 z축) → 장면·면 표·다듬기 자료(그물 차례 = 부품 차례). 현 높이는 부품 크기의 0.01배(시험 시간) */
function assembly(parts: [string, (w: StepText) => number, P3, P3?][]) {
  const w = new StepText();
  const ctx = w.context();
  const g = parts.map(([, , o, z]) => {
    const zz = z ?? [0, 0, 1];
    const x: P3 = Math.abs(zz[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    const d = x[0] * zz[0] + x[1] * zz[1] + x[2] * zz[2];
    return w.ax2(o, zz, [x[0] - d * zz[0], x[1] - d * zz[1], x[2] - d * zz[2]]);
  });
  const root = w.product('asm', g, ctx, 'SHAPE_REPRESENTATION');
  parts.forEach(([name, make], i) => w.place(root, w.product(name, [make(w)], ctx), g[i]!, `${name}-${i}`));
  const bytes = w.bytes();
  const { scene } = stepToSceneDeferred(bytes, { tolerance: 0.01 });
  const d = createDoc('synth.stp', bytes.length, { scene, ms: 0 } as never);
  const s: ExactScene = { meshes: new Map(scene.meshes.map((m) => [m.id, m])), faces: d.faces, edges: d.edges, surfaces: null };
  return { scene, s, fx: d.faces! };
}

/** 부품 통째 삼각형 모양(코어 closestPoints와 같은 계산 — tiltcone366 시험과 같다) */
function partShape(m: Mesh3d): ClosestShape {
  const n = m.positions.length / 3;
  const c0 = toWorld(m, m.positions[0]!, m.positions[1]!, m.positions[2]!);
  const pos = new Float32Array(m.positions.length);
  for (let i = 0; i < n; i++) {
    const q = toWorld(m, m.positions[i * 3]!, m.positions[i * 3 + 1]!, m.positions[i * 3 + 2]!);
    for (let k = 0; k < 3; k++) pos[i * 3 + k] = q[k]! - c0[k]!;
  }
  return { kind: 'triangle', positions: pos, indices: m.indices, bvh: buildBvh('triangle', pos, m.indices), model: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, c0[0], c0[1], c0[2], 1] };
}

/** 두 부품의 삼각형 답과 다듬은 답(받기 2초까지 — 추적 글 why) */
function measure(c: ReturnType<typeof assembly>) {
  const [ma, mb] = c.scene.meshes as [Mesh3d, Mesh3d];
  const tri = closestBetween(partShape(ma), partShape(mb))!;
  const why: string[] = [];
  const ex = exactParts(ma.id, mb.id, tri, c.s, 30, 1000, (w) => why.push(w), 2000);
  return { tri, ex, why };
}

/** 그물 m에서 종류 kind인 면 번호 */
function faceOf(c: ReturnType<typeof assembly>, m: Mesh3d, kind: string): number {
  const t = c.fx.tables[c.fx.tableOf.get(m.id)!]!;
  const f = Array.from(t.kinds).findIndex((k) => c.fx.kinds[k] === kind);
  expect(f, `${kind} 면`).toBeGreaterThanOrEqual(0);
  return f;
}

/** 오목한 자리 받기를 바로 부름(안쪽 = 핀의 kind 면, 바깥쪽 = 판 원뿔 벽 — 핀이 첫 그물) — 받았는지와 추적 글 */
function cert(c: ReturnType<typeof assembly>, kind: string, distance: number) {
  const [pm, hm] = c.scene.meshes as [Mesh3d, Mesh3d];
  const why: string[] = [];
  const cand = { inner: { mesh: pm, face: faceOf(c, pm, kind) }, outer: { mesh: hm, face: faceOf(c, hm, 'cone') }, distance };
  return { ok: drain(certifySteps(cand, c.fx, c.s.edges, 30, Infinity, (w) => why.push(w), () => 0)), why };
}

/** 받은 답 단언: 값 want(1e-9 안), 핀 위 점 pin(1e-6 안), 벽 위 점은 원뿔 벽 위(0 < z < 2) */
function expectWall(ex: ReturnType<typeof measure>['ex'], why: string[], pinFirst: boolean, want: number, pin: V3, label: string) {
  expect(ex, `${label} ${why.join(' / ')}`).not.toBeNull();
  expect(Math.abs(ex!.distance - want), `${label} ${why.join(' / ')}`).toBeLessThan(1e-9);
  expect(ex!.farther).toBeUndefined();
  const [pp, pw] = pinFirst ? [ex!.a, ex!.b] : [ex!.b, ex!.a];
  expect(d3(pp, pin), `${label} 핀 위 점`).toBeLessThan(1e-6);
  expect(Math.abs(rhoHole(pw) - (R0 + pw[2]! / 2)), `${label} 벽 위 점`).toBeLessThan(1e-9);
  expect(pw[2]).toBeGreaterThan(0);
  expect(pw[2]).toBeLessThan(2);
  expect(d3(pp, pw)).toBeCloseTo(want, 9);
}

const plate: [string, (w: StepText) => number, P3] = ['plate', (w) => plateWithConeHole(w), [0, 0, 0]];

describe('원뿔 구멍(접시 자리) 안의 축이 나란한 핀 — 끝 원·꼭짓점–원뿔 벽 받기(368차)', () => {
  it('원뿔 구멍 잣대 ρ′ = cos α · ρ − sin α · h: 원뿔 입체 안 점은 벽까지 거리의 음수, 밖은 양수', () => {
    const tn = (R1 - R0) / 2;
    const k: [number, number] = [Math.sin(Math.atan(tn)), Math.cos(Math.atan(tn))];
    const G = { o: [10, 5, -R0 / tn] as V3, a: [0, 0, 1] as V3, k };
    for (const p of [
      [10.5, 5, 1],
      [9.2, 5.3, 0.4],
      [11.2, 4.4, 1.7],
    ]) {
      const w = wall2d(p);
      expect(w.s > 0 && w.s < 1).toBe(true);
      expect(rho(G, p)).toBeCloseTo(-w.d, 12);
    }
    // 밖: 벽 너머(양수), 꼭짓점 아래(다른 쪽 원뿔도 양수)
    expect(rho(G, [12.5, 5, 1])).toBeGreaterThan(0);
    expect(rho(G, [10.2, 5, -2.5])).toBeGreaterThan(0);
  });

  it('원기둥 핀(축 나란함 — 축에서 어긋남): 아래 끝 원 위 가장 먼 점과 원뿔 벽 위 발 사이를 받는다 — 핀이 먼저·판이 먼저 두 조립', () => {
    for (const [rad, h, o, pinFirst] of [
      [0.6, 1.5, [10.3, 5.2, 0.4], true],
      [0.5, 1.2, [9.8, 5.15, 0.3], false],
    ] as [number, number, P3, boolean][]) {
      const pin: [string, (w: StepText) => number, P3] = ['pin', (w) => cylinder(w, rad, h, 'pin'), o];
      const c = assembly(pinFirst ? [pin, plate] : [plate, pin]);
      const best = [rimOracle(o, rad), rimOracle([o[0], o[1], o[2] + h], rad)].reduce((x, y) => (y.v < x.v ? y : x));
      // 합성 자료: 가장 가까운 점은 아래 끝 원, 그 발은 벽 안(판 두께 안)
      expect(best.p[2]).toBeCloseTo(o[2], 12);
      expect(best.s).toBeGreaterThan(0.02);
      expect(best.s).toBeLessThan(0.98);
      const { tri, ex, why } = measure(c);
      expect(Math.abs(tri.distance - best.v), `${rad} 삼각형 값`).toBeGreaterThan(1e-6);
      expectWall(ex, why, pinFirst, best.v, best.p, `원기둥 ${rad}`);
    }
  });

  it('원뿔 핀(축 나란함): 넓어지는 원뿔대는 윗 끝 원, 아래로 뾰족한 핀은 꼭짓점과 원뿔 벽 사이를 받는다', () => {
    // 넓어지는 원뿔대(0.5 → 1.5, 길이 1 — 반각 45°가 구멍보다 커서 윗 끝 원이 벽에 가장 가까움)
    {
      const o: P3 = [10.1, 5, 0.5];
      const c = assembly([['pin', (w) => frustum(w, 0.5, 1.5, 1), o], plate]);
      const bottom = rimOracle(o, 0.5);
      const top = rimOracle([o[0], o[1], o[2] + 1], 1.5);
      expect(bottom.v - top.v).toBeGreaterThan(0.3);
      expect(top.s).toBeGreaterThan(0.02);
      expect(top.s).toBeLessThan(0.98);
      const { tri, ex, why } = measure(c);
      expect(Math.abs(tri.distance - top.v)).toBeGreaterThan(1e-6);
      expectWall(ex, why, true, top.v, top.p, '원뿔대');
    }
    // 아래로 뾰족한 핀(밑 반지름 0.3·높이 1 — 밑면 z = 1.5, 꼭짓점 (10.4, 5, 0.5))
    {
      const c = assembly([['pin', (w) => cone(w, 0.3, 1), [10.4, 5, 1.5], [0, 0, -1]], plate]);
      const tip: V3 = [10.4, 5, 0.5];
      const apex = wall2d(tip);
      const base = rimOracle([10.4, 5, 1.5], 0.3);
      expect(base.v - apex.d).toBeGreaterThan(0.1);
      expect(apex.s).toBeGreaterThan(0.02);
      expect(apex.s).toBeLessThan(0.98);
      const { tri, ex, why } = measure(c);
      expect(Math.abs(tri.distance - apex.d)).toBeGreaterThan(1e-6);
      expectWall(ex, why, true, apex.d, tip, '뾰족한 핀');
    }
  });

  it('받지 않는다: 아래 끝 원이 원뿔 입체 밖(구멍 아래로 빠져나온 핀)·발이 판 밖(핀 아래 끝이 바닥 가까이) — 참 최소는 구멍 아래 테두리 원 쪽이라 「≈」 그대로', () => {
    for (const [o, h, truth] of [
      // z −1 ~ 0.8: 아래 끝 원(축 거리 0.7)이 그 높이 원뿔 반지름 0.5 밖 — 참 최소는 구멍 바닥 테두리 원(반지름 1)과 핀 옆면 0.3
      [[10.1, 5, -1], 1.8, 0.3],
      // z 0.05 ~ 1.25: 아래 끝 원의 발이 z < 0 — 참 최소는 바닥 테두리 원과 아래 끝 원 √(0.3² + 0.05²)
      [[10.1, 5, 0.05], 1.2, Math.hypot(0.3, 0.05)],
    ] as [P3, number, number][]) {
      const c = assembly([['pin', (w) => cylinder(w, 0.6, h, 'pin'), o], plate]);
      const low = rimOracle(o, 0.6);
      expect(low.s).toBeLessThan(0);
      const { tri, ex, why } = measure(c);
      expect(tri.distance).toBeLessThan(truth + 1e-6);
      expect(ex === null || Math.abs(ex.distance - truth) < 1e-9, `${o[2]} ${JSON.stringify(ex)} ${JSON.stringify(tri)} ${why.join(' / ')}`).toBe(true);
      expect(why.some((w) => /^rim outside/.test(w)), why.join(' / ')).toBe(true);
    }
  });

  it('받지 않는다: 위 끝 원 값(전역 최소가 아님)을 받기에 바로 주면 ρ′ 상한과 맞지 않고(gap), 아래 끝 원 값은 받는다', () => {
    const o: P3 = [10.3, 5.2, 0.4];
    const c = assembly([['pin', (w) => cylinder(w, 0.6, 1.5, 'pin'), o], plate]);
    const low = rimOracle(o, 0.6);
    const high = rimOracle([o[0], o[1], o[2] + 1.5], 0.6);
    expect(high.v - low.v).toBeGreaterThan(0.3);
    const bad = cert(c, 'cylinder', high.v);
    expect(bad.ok, bad.why.join(' / ')).toBe(false);
    expect(bad.why.some((w) => /^concave: gap/.test(w)), bad.why.join(' / ')).toBe(true);
    const good = cert(c, 'cylinder', low.v);
    expect(good.ok, good.why.join(' / ')).toBe(true);
  });

  it('기운 축(15°)의 원기둥 핀: 368차에는 후보를 세우지 않아 「≈」였고 369차부터 받는다(기운 끝 원 상한 — 값·점은 tiltcone369가 지킴)', () => {
    const c = assembly([['pin', (w) => cylinder(w, 0.5, 1, 'pin'), [10.1, 5.05, 0.5], lean(15)], plate]);
    const { tri, ex, why } = measure(c);
    expect(tri.distance).toBeGreaterThan(0.1);
    expect(ex, why.join(' / ')).not.toBeNull();
    expect(ex!.distance).toBeGreaterThan(tri.distance);
  });
});
