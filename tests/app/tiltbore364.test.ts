/**
 * 364차: 개체 측정 「부품 사이 최소 거리」 — 원기둥 구멍 안의 기운 원기둥 축(합성 자료 — 판 구멍 반지름 2·두께 2, 축 반지름 1·기울기 20°).
 * 최소는 축 끝 원(축 옆면과 끝 평면 사이 모서리) 위 점과 구멍 벽 사이다. 면 짝 다듬기(축 옆면 × 구멍 벽)는 원기둥을 끝없이 늘인 곡면에서 풀어 면 밖으로 가고,
 * 끝 평면 × 구멍 벽은 평면이 구멍 원기둥과 만나 면 밖 — 그래서 「≈」 삼각형 값에 머물렀다.
 * - 고친 뒤: 끝 원마다 구멍 축까지 거리 ρ의 최댓값(원 매개변수 1차원 — 3차 테일러 상한으로 원 전체를 보임)을 구해, 가장 큰 v가 구멍 반지름 R보다 작고
 *   반지름 쪽 구멍 벽 위 발이 잘린 구멍 면 안이며 나머지 면 짝이 갈리면 R − v를 받는다
 * - 받지 않는 것: 가장 먼 끝 원 점이 판 위로 나가 발이 구멍 면 밖(참 최소는 구멍 테두리 쪽 — 받으면 더 짧은 틀린 값), 아래 끝 원의 극대(전역 최대가 아님)를 후보로 준 것
 */
import { describe, expect, it } from 'vitest';
import { buildBvh } from 'opencad-viewer3d/bvh';
import { closestBetween, type ClosestShape } from 'opencad-viewer3d/closest';
import type { Mesh3d } from 'opencad-viewer3d/types';
import { stepToSceneDeferred } from '../../src/scene';
import { createDoc } from '../../src/app/doc';
import { toWorld } from '../../src/app/curvesnap';
import { certifySteps, drain, rimRhoMax } from '../../src/app/exactbound';
import { exactParts, type ExactScene } from '../../src/app/exactdist';
import { cylinder, plateWithHole, StepText, type P3 } from '../stepText';

type V3 = [number, number, number];

const unit3 = (v: readonly number[]): V3 => {
  const l = Math.hypot(v[0]!, v[1]!, v[2]!);
  return [v[0]! / l, v[1]! / l, v[2]! / l];
};
const cross3 = (a: readonly number[], b: readonly number[]): V3 => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
const d3 = (a: readonly number[], b: readonly number[]): number => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
/** 판 구멍 축(10, 5, z)까지 거리 */
const rhoHole = (p: readonly number[]): number => Math.hypot(p[0]! - 10, p[1]! - 5);
/** 기울기 deg°(x축 쪽 — sign이 음수면 −x 쪽)의 축 방향 */
const lean = (deg: number, sign = 1): P3 => [sign * Math.sin((deg * Math.PI) / 180), 0, Math.cos((deg * Math.PI) / 180)];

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

/** 부품 통째 삼각형 모양(코어 closestPoints와 같은 계산 — socket363 시험과 같다) */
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

/**
 * 끝 원(중심 c, 축 a, 반지름 rad) 위 ρ(판 구멍 축까지)의 최댓값과 그 점 — 받는 식과 따로: 촘촘한 표본 3,600개 가운데 가장 큰 것의 이웃 사이를 삼분 탐색.
 * t0·t1을 주면 그 원호(틀은 e1 = x축을 a에 수직으로, e2 = a × e1)
 */
function oracle(c: V3, a: V3, rad: number, t0 = 0, t1 = 2 * Math.PI): { v: number; p: V3; t: number } {
  const e1 = unit3([1 - a[0] * a[0], -a[0] * a[1], -a[0] * a[2]]);
  const e2 = cross3(a, e1);
  const at = (t: number): V3 => [0, 1, 2].map((k) => c[k]! + rad * (Math.cos(t) * e1[k]! + Math.sin(t) * e2[k]!)) as V3;
  const N = 3600;
  let bi = 0;
  for (let i = 1; i <= N; i++) if (rhoHole(at(t0 + ((t1 - t0) * i) / N)) > rhoHole(at(t0 + ((t1 - t0) * bi) / N))) bi = i;
  let lo = t0 + ((t1 - t0) * Math.max(0, bi - 1)) / N;
  let hi = t0 + ((t1 - t0) * Math.min(N, bi + 1)) / N;
  for (let k = 0; k < 200; k++) {
    const m1 = lo + (hi - lo) / 3;
    const m2 = hi - (hi - lo) / 3;
    if (rhoHole(at(m1)) < rhoHole(at(m2))) lo = m1;
    else hi = m2;
  }
  const t = (lo + hi) / 2;
  return { v: rhoHole(at(t)), p: at(t), t };
}

/** 그물 m에서 반지름 rad인 원기둥 면 번호 */
function cylFace(c: ReturnType<typeof assembly>, m: Mesh3d, rad: number): number {
  const t = c.fx.tables[c.fx.tableOf.get(m.id)!]!;
  const f = Array.from(t.kinds).findIndex((k, i) => c.fx.kinds[k] === 'cylinder' && Math.abs(t.params[i * 8]! - rad) < 1e-9);
  expect(f, `반지름 ${rad} 원기둥 면`).toBeGreaterThanOrEqual(0);
  return f;
}

describe('원기둥 구멍 안의 기운 축 — 끝 원–구멍 벽 받기(364차)', () => {
  it('rimRhoMax: 원호 위 ρ 최댓값은 따로 구한 값과 같고 상한은 그 위 반올림 남짓 — 한 바퀴·끝에서 가장 큰 원호, 점 잣대·빈 구간은 null', () => {
    const H = { o: [0, 0, 0] as V3, a: [0, 0, 1] as V3 };
    const a = unit3([0.3, -0.2, 0.93]);
    const c: V3 = [0.5, 0.1, 1];
    const e1 = unit3([1 - a[0] * a[0], -a[0] * a[1], -a[0] * a[2]]);
    const e2 = cross3(a, e1);
    const rim = (t0: number, t1: number) => ({ c, X: e1.map((x) => 1.2 * x) as V3, Y: e2.map((x) => 1.2 * x) as V3, t0, t1 });
    const rhoZ = (p: readonly number[]) => Math.hypot(p[0]!, p[1]!);
    for (const [t0, t1] of [
      [0, 2 * Math.PI],
      [2.2, 3.4],
    ] as const) {
      const m = rimRhoMax(H, rim(t0, t1));
      expect(m, `${t0}~${t1}`).not.toBeNull();
      // 따로 구한 값(같은 틀 — 축이 z라 ρ는 xy 거리)
      const at = (t: number) => [0, 1, 2].map((k) => c[k]! + 1.2 * (Math.cos(t) * e1[k]! + Math.sin(t) * e2[k]!));
      let best = 0;
      for (let i = 0; i <= 20000; i++) best = Math.max(best, rhoZ(at(t0 + ((t1 - t0) * i) / 20000)));
      expect(m!.v, `${t0}~${t1}`).toBeGreaterThanOrEqual(best - 1e-12);
      expect(m!.v - best, `${t0}~${t1}`).toBeLessThan(1e-7);
      expect(Math.abs(rhoZ(at(m!.t)) - m!.v)).toBeLessThan(1e-12);
      expect(m!.hi).toBeGreaterThanOrEqual(m!.v);
      expect(m!.hi - m!.v).toBeLessThan(1e-10);
    }
    expect(rimRhoMax({ o: [0, 0, 0], a: null }, rim(0, 1))).toBeNull();
    expect(rimRhoMax(H, rim(1, 1))).toBeNull();
  });

  it('판 구멍(반지름 2) 안에 든 기운 축(반지름 1·길이 1, 20°): 위 끝 원의 가장 먼 점과 구멍 벽 사이 2 − v를 받는다 — 축이 먼저든 판이 먼저든, 두 점은 끝 원 위와 구멍 벽 위', () => {
    for (const [o, z, pinFirst] of [
      [[10.2, 5.1, 0.5], lean(20), true],
      [[9.75, 4.85, 0.55], unit3([-0.25, 0.2, 0.95]), false],
    ] as [P3, P3, boolean][]) {
      const pin: [string, (w: StepText) => number, P3, P3] = ['pin', (w) => cylinder(w, 1, 1), o, z];
      const plate: [string, (w: StepText) => number, P3] = ['plate', (w) => plateWithHole(w), [0, 0, 0]];
      const c = assembly(pinFirst ? [pin, plate] : [plate, pin]);
      const a = unit3(z);
      const ends = [o, [o[0] + a[0], o[1] + a[1], o[2] + a[2]]] as V3[];
      const best = ends.map((e) => oracle(e, a, 1)).reduce((x, y) => (y.v > x.v ? y : x));
      // 합성 자료: 끝 원 둘 모두 판 두께(0 < z < 2) 안·구멍 원기둥 안
      expect(Math.min(...ends.map((e) => e[2] - Math.sin(Math.acos(a[2]))))).toBeGreaterThan(0.05);
      expect(Math.max(...ends.map((e) => e[2] + Math.sin(Math.acos(a[2]))))).toBeLessThan(1.95);
      expect(best.v).toBeLessThan(1.9);
      const want = 2 - best.v;
      const { tri, ex, why } = measure(c);
      expect(Math.abs(tri.distance - want), `${o} 삼각형 값`).toBeGreaterThan(1e-6);
      expect(ex, `${o} ${why.join(' / ')}`).not.toBeNull();
      expect(Math.abs(ex!.distance - want), `${o} ${why.join(' / ')}`).toBeLessThan(1e-9);
      expect(ex!.farther).toBeUndefined();
      const [pp, pw] = pinFirst ? [ex!.a, ex!.b] : [ex!.b, ex!.a];
      expect(d3(pp, best.p), `${o} 끝 원 위 점`).toBeLessThan(1e-6);
      expect(rhoHole(pw)).toBeCloseTo(2, 9);
      expect(pw[2]).toBeGreaterThan(0);
      expect(pw[2]).toBeLessThan(2);
      expect(d3(pp, pw)).toBeCloseTo(want, 9);
    }
  });

  it('받지 않는다: −x 쪽으로 기운 긴 축(길이 1.5)의 가장 먼 끝 원 점이 판 위(z ≈ 2.27)로 나가면 구멍 벽 발이 면 밖 — 참 최소는 그보다 멀다', () => {
    const o: P3 = [9.7, 5, 1.2];
    const z = lean(20, -1);
    const c = assembly([
      ['pin', (w) => cylinder(w, 1, 1.5), o, z],
      ['plate', (w) => plateWithHole(w), [0, 0, 0]],
    ]);
    const a = unit3(z);
    const top = oracle([o[0] + 1.5 * a[0], o[1] + 1.5 * a[1], o[2] + 1.5 * a[2]], a, 1);
    const bottom = oracle(o, a, 1);
    // 합성 자료: 가장 먼 점은 위 끝 원 위·판 윗면(z = 2) 위, 구멍 원기둥 안
    expect(top.v).toBeGreaterThan(bottom.v);
    expect(top.p[2]).toBeGreaterThan(2.2);
    expect(top.v).toBeLessThan(2);
    const wrong = 2 - top.v;
    const { tri, ex, why } = measure(c);
    expect(tri.distance).toBeGreaterThan(wrong + 0.01);
    expect(ex === null || Math.abs(ex.distance - wrong) > 1e-3, why.join(' / ')).toBe(true);
    expect(why.some((w) => /^rim outside/.test(w)), why.join(' / ')).toBe(true);
  });

  it('받지 않는다: 아래 끝 원의 극대(전역 최대가 아님)를 후보로 주면 ρ 상한과 맞지 않아 받지 않고, 위 끝 원의 최대는 받는다', () => {
    const o: P3 = [10.2, 5.1, 0.5];
    const z = lean(20);
    const c = assembly([
      ['pin', (w) => cylinder(w, 1, 1), o, z],
      ['plate', (w) => plateWithHole(w), [0, 0, 0]],
    ]);
    const a = unit3(z);
    const top = oracle([o[0] + a[0], o[1] + a[1], o[2] + a[2]], a, 1);
    const bottom = oracle(o, a, 1);
    expect(top.v - bottom.v).toBeGreaterThan(0.1);
    const [pm, hm] = c.scene.meshes as [Mesh3d, Mesh3d];
    const cert = (distance: number) => {
      const why: string[] = [];
      const cand = { inner: { mesh: pm, face: cylFace(c, pm, 1) }, outer: { mesh: hm, face: cylFace(c, hm, 2) }, distance };
      return { ok: drain(certifySteps(cand, c.fx, c.s.edges, 30, Infinity, (w) => why.push(w), () => 0)), why };
    };
    const low = cert(2 - bottom.v);
    expect(low.ok, low.why.join(' / ')).toBe(false);
    expect(low.why.some((w) => /^concave: gap/.test(w)), low.why.join(' / ')).toBe(true);
    const high = cert(2 - top.v);
    expect(high.ok, high.why.join(' / ')).toBe(true);
  });
});
