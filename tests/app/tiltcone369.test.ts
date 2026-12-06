/**
 * 369차: 개체 측정 「부품 사이 최소 거리」 — 원뿔 구멍(접시 자리 — 판 20×10×2, 구멍 벽은 원뿔: 바닥 반지름 1 → 윗면 2, 반각 탄젠트 0.5) 안의 기운 축 핀(합성 자료).
 * 368차는 원뿔 잣대 ρ′ = cos α · ρ − sin α · h의 끝 원 상한을 축에 수직인 원(h 일정)에서만 정확히 잡아, 기운 원은 ρ 최댓값과 h 최솟값을 따로 잡은 넉넉한 상한이라
 * 받기가 「gap」으로 마다했고 후보도 축이 나란한 핀만 세웠다(conebore368 끝 시험 — 15° 핀 「≈」).
 * - 고친 뒤: 기운 끝 원은 원 위 ρ′ 최댓값 v를 표본·뉴턴으로 잡고, V = v + 반올림 몫에서 원호 위 V + sin α · h ≥ 0이면
 *   ρ′ ≤ V ⟺ cos²α · ρ² − (V + sin α · h)² ≤ 0(2차 삼각 다항식 — 3차 테일러 상한 나누기)으로 상한을 보인다. 그래서 핀 테두리 원·꼭짓점 위 ρ′ 최댓값 v < 0이면
 *   그 점과 벽 위 발(거리 −v)을 후보로, 발이 잘린 벽 안이고 나머지 면이 갈리면 받는다(축 기울기 상관없이)
 * - 받지 않는 것: 아래 끝 원이 원뿔 입체 밖(구멍 아래로 빠져나온 기운 핀)·발이 판 밖(아래 끝이 바닥 가까이), 위 끝 원 값·참값보다 조금 큰 값을 받기에 바로 줌(gap)
 */
import { describe, expect, it } from 'vitest';
import { buildBvh } from 'opencad-viewer3d/bvh';
import { closestBetween, type ClosestShape } from 'opencad-viewer3d/closest';
import type { Mesh3d } from 'opencad-viewer3d/types';
import { stepToSceneDeferred } from '../../src/scene';
import { createDoc } from '../../src/app/doc';
import { toWorld } from '../../src/app/curvesnap';
import { certifySteps, drain, rimSteps } from '../../src/app/exactbound';
import { exactParts, type ExactScene } from '../../src/app/exactdist';
import { cone, cylinder, r, StepText, type P3 } from '../stepText';

type V3 = [number, number, number];

/** 구멍: 바닥(z = 0) 반지름, 윗면(z = 2) 반지름 — 벽 반지름 R(z) = 1 + z/2 */
const R0 = 1;
const R1 = 2;
const d3 = (a: readonly number[], b: readonly number[]): number => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
/** 구멍 축(10, 5, z)까지 거리 */
const rhoHole = (p: readonly number[]): number => Math.hypot(p[0]! - 10, p[1]! - 5);
const unitOf = (v: readonly number[]): V3 => {
  const l = Math.hypot(v[0]!, v[1]!, v[2]!);
  return [v[0]! / l, v[1]! / l, v[2]! / l];
};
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

/** 축 zz(단위)에 수직인 원(중심 c, 반지름 rad — 기운 끝 원) 위 벽까지 거리의 최솟값과 그 점 — 촘촘한 표본 3,600개 가운데 가장 작은 것의 이웃 사이를 삼분 탐색 */
function rimOracle(c: readonly number[], zz: readonly number[], rad: number): { v: number; p: V3; s: number } {
  const z = unitOf(zz);
  const x0 = Math.abs(z[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  const k = x0[0]! * z[0] + x0[1]! * z[1] + x0[2]! * z[2];
  const X = unitOf([x0[0]! - k * z[0], x0[1]! - k * z[1], x0[2]! - k * z[2]]);
  const Y: V3 = [z[1] * X[2] - z[2] * X[1], z[2] * X[0] - z[0] * X[2], z[0] * X[1] - z[1] * X[0]];
  const at = (t: number): V3 => [0, 1, 2].map((i) => c[i]! + rad * (X[i]! * Math.cos(t) + Y[i]! * Math.sin(t))) as V3;
  const N = 3600;
  const T = 2 * Math.PI;
  let bi = 0;
  for (let i = 1; i <= N; i++) if (wall2d(at((T * i) / N)).d < wall2d(at((T * bi) / N)).d) bi = i;
  let lo = (T * (bi - 1)) / N;
  let hi = (T * (bi + 1)) / N;
  for (let n = 0; n < 200; n++) {
    const m1 = lo + (hi - lo) / 3;
    const m2 = hi - (hi - lo) / 3;
    if (wall2d(at(m1)).d > wall2d(at(m2)).d) lo = m1;
    else hi = m2;
  }
  const p = at((lo + hi) / 2);
  const w = wall2d(p);
  return { v: w.d, p, s: w.s };
}

/** 점 o에서 축 zz(단위)로 len만큼 간 점 */
const along = (o: readonly number[], zz: readonly number[], len: number): V3 => {
  const z = unitOf(zz);
  return [o[0]! + z[0] * len, o[1]! + z[1] * len, o[2]! + z[2] * len];
};

/** 20×10×2 판에 (10, 5) 중심 원뿔 관통 구멍(바닥 반지름 R0, 윗면 R1 — conebore368 꼴) */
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

/** 밑 반지름 r0(z = 0), 윗 반지름 r1(z = h)의 넓어지는 원뿔대(이음선 하나) */
function frustum(w: StepText, r0: number, r1: number, h: number): number {
  const Vb = w.vertex([r0, 0, 0]);
  const Vt = w.vertex([r1, 0, h]);
  const Cb = w.edge(Vb, Vb, w.circle([0, 0, 0], r0));
  const Ct = w.edge(Vt, Vt, w.circle([0, 0, h], r1));
  const L = w.edge(Vb, Vt, w.line([r0, 0, 0], [r1, 0, h]));
  const bottom = w.face([w.bound(w.loop([w.oe(Cb, false)]))], w.plane([0, 0, 0]), false);
  const top = w.face([w.bound(w.loop([w.oe(Ct, true)]))], w.plane([0, 0, h]));
  const surf = w.add('CONICAL_SURFACE', `'',#${w.ax2([0, 0, 0])},${r(r0)},${r(Math.atan((r1 - r0) / h))}`);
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

/** 부품 통째 삼각형 모양(코어 closestPoints와 같은 계산 — conebore368 시험과 같다) */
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

describe('원뿔 구멍(접시 자리) 안의 기운 축 핀 — 기운 끝 원 위 ρ′ 최댓값 상한·끝 원·꼭짓점–원뿔 벽 받기(369차)', () => {
  it('기운 원기둥 핀: 아래 끝 원 위 가장 가까운 점과 원뿔 벽 위 발 사이를 받는다 — 15°(핀이 먼저, 368차 재현 꼴)·비스듬한 축(판이 먼저)', () => {
    for (const [rad, h, o, zz, pinFirst] of [
      [0.5, 1, [10.1, 5.05, 0.5], lean(15), true],
      [0.45, 1.1, [9.85, 5.1, 0.45], unitOf([-0.25, 0.2, 0.95]), false],
    ] as [number, number, P3, P3, boolean][]) {
      const pin: [string, (w: StepText) => number, P3, P3] = ['pin', (w) => cylinder(w, rad, h, 'pin'), o, zz];
      const c = assembly(pinFirst ? [pin, plate] : [plate, pin]);
      const low = rimOracle(o, zz, rad);
      const high = rimOracle(along(o, zz, h), zz, rad);
      // 합성 자료: 가장 가까운 점은 아래 끝 원, 그 발은 벽 안(판 두께 안)
      expect(high.v - low.v).toBeGreaterThan(0.05);
      expect(low.s).toBeGreaterThan(0.02);
      expect(low.s).toBeLessThan(0.98);
      const { tri, ex, why } = measure(c);
      expect(Math.abs(tri.distance - low.v), `${rad} 삼각형 값`).toBeGreaterThan(1e-6);
      expectWall(ex, why, pinFirst, low.v, low.p, `기운 원기둥 ${rad}`);
    }
  });

  it('기운 원뿔 핀: 넓어지는 원뿔대(10°)는 윗 끝 원, 20° 기운 아래로 뾰족한 핀은 꼭짓점과 원뿔 벽 사이를 받는다', () => {
    {
      const o: P3 = [10.05, 4.95, 0.55];
      const zz = lean(10);
      const c = assembly([['pin', (w) => frustum(w, 0.4, 0.8, 1), o, zz], plate]);
      const bottom = rimOracle(o, zz, 0.4);
      const top = rimOracle(along(o, zz, 1), zz, 0.8);
      expect(bottom.v - top.v).toBeGreaterThan(0.05);
      expect(top.s).toBeGreaterThan(0.02);
      expect(top.s).toBeLessThan(0.98);
      const { tri, ex, why } = measure(c);
      expect(Math.abs(tri.distance - top.v)).toBeGreaterThan(1e-6);
      expectWall(ex, why, true, top.v, top.p, '기운 원뿔대');
    }
    {
      // 밑 반지름 0.3·높이 1 원뿔을 꼭짓점 (10.35, 5, 0.6)이 아래로 오게 20° 기울여 놓음(밑면 중심 = 꼭짓점 − 축)
      const tip: V3 = [10.35, 5, 0.6];
      const zz: P3 = [Math.sin((20 * Math.PI) / 180), 0, -Math.cos((20 * Math.PI) / 180)];
      const o: P3 = [tip[0] - zz[0], tip[1] - zz[1], tip[2] - zz[2]];
      const c = assembly([['pin', (w) => cone(w, 0.3, 1), o, zz], plate]);
      const apex = wall2d(tip);
      const base = rimOracle(o, zz, 0.3);
      expect(base.v - apex.d).toBeGreaterThan(0.05);
      expect(apex.s).toBeGreaterThan(0.02);
      expect(apex.s).toBeLessThan(0.98);
      const { tri, ex, why } = measure(c);
      expect(Math.abs(tri.distance - apex.d)).toBeGreaterThan(1e-6);
      expectWall(ex, why, true, apex.d, tip, '기운 뾰족한 핀');
    }
  });

  it('받지 않는다: 기운 핀의 아래 끝 원이 원뿔 입체 밖(구멍 아래로 빠져나옴)·발이 판 밖(아래 끝이 바닥 가까이) — 「≈」 그대로', () => {
    for (const [o, h, inside] of [
      // z −1.2 둘레의 아래 끝 원(축 거리 최대 약 0.6)이 그 높이 원뿔 입체 반지름 0.4 밖 — 후보 없음
      [[10.1, 5.05, -1.2], 2.2, false],
      // 아래 끝 원은 원뿔 입체 안이지만 가장 가까운 점의 발이 z < 0(판 바닥 밖) — 후보는 서고 발 판정이 버림
      [[10.1, 5.05, 0.2], 1, true],
    ] as [P3, number, boolean][]) {
      const zz = lean(15);
      const c = assembly([['pin', (w) => cylinder(w, 0.5, h, 'pin'), o, zz], plate]);
      const low = rimOracle(o, zz, 0.5);
      expect(low.s).toBeLessThan(0);
      // 끝 원 후보를 바로 부름(안쪽 = 핀 원기둥 면, 바깥쪽 = 판 원뿔 벽)
      const [pm, hm] = c.scene.meshes as [Mesh3d, Mesh3d];
      const rw: string[] = [];
      const rc = drain(rimSteps({ mesh: pm, face: faceOf(c, pm, 'cylinder') }, { mesh: hm, face: faceOf(c, hm, 'cone') }, c.fx, c.s.edges, Infinity, (w) => rw.push(w), () => 0));
      if (inside) {
        expect(rc, rw.join(' / ')).not.toBeNull();
        expect(rc!.b[2]).toBeLessThan(0);
      } else {
        expect(rc).toBeNull();
        expect(rw).toEqual(['rim outside']);
      }
      const { ex, why } = measure(c);
      expect(ex, `${o[2]} ${JSON.stringify(ex)} ${why.join(' / ')}`).toBeNull();
      expect(why.some((w) => /^rim outside/.test(w)), why.join(' / ')).toBe(true);
    }
  });

  it('받기 상한이 기운 끝 원에서도 좁다: 아래 끝 원 참값은 받고, 위 끝 원 값·참값 + 1e-6은 ρ′ 상한과 맞지 않는다(gap)', () => {
    const o: P3 = [10.1, 5.05, 0.5];
    const zz = lean(15);
    const c = assembly([['pin', (w) => cylinder(w, 0.5, 1, 'pin'), o, zz], plate]);
    const low = rimOracle(o, zz, 0.5);
    const high = rimOracle(along(o, zz, 1), zz, 0.5);
    const good = cert(c, 'cylinder', low.v);
    expect(good.ok, good.why.join(' / ')).toBe(true);
    for (const v of [high.v, low.v + 1e-6]) {
      const bad = cert(c, 'cylinder', v);
      expect(bad.ok, bad.why.join(' / ')).toBe(false);
      expect(bad.why.some((w) => /^concave: gap/.test(w)), bad.why.join(' / ')).toBe(true);
    }
  });
});
