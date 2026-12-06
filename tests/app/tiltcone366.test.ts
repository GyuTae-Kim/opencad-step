/**
 * 366차: 개체 측정 「부품 사이 최소 거리」 — 원기둥 구멍 안의 기운 원뿔대 축(합성 자료 — 판 구멍 반지름 2·두께 2, 원뿔대 끝 반지름 1·0.7·길이 1).
 * 364차는 기운 원기둥 축만 받았다(끝 원 후보·받기의 ρ 상한·테두리 원이 원기둥 면만) — 원뿔대 핀은 「≈」 삼각형 값에 머물렀다.
 * - 고친 뒤: 원뿔의 모선도 곧은 선이라 ρ(구멍 축까지 거리)는 모선 위에서 볼록이다. 면 위 점을 지나는 모선 토막의 끝은 면 경계이거나 꼭짓점이라, 꼭짓점이 면 밖이면
 *   면 위 ρ 최댓값은 테두리 원 위 — 364차 끝 원 최댓값(rimRhoMax)이 그대로 상한이고, 가장 큰 v가 구멍 반지름보다 작고 발이 잘린 구멍 면 안이며 나머지 면 짝이 갈리면 R − v를 받는다
 *   (좁아지는 꼴 — 원뿔 축이 위에서 아래로, 넓어지는 꼴 — 아래에서 위로)
 * - 받지 않는 것: 꼭짓점 있는 기운 원뿔(꼭짓점이 끝 원보다 구멍 축에서 멂 — 모선이 꼭짓점에서 끝나 끝 원 최댓값이 상한이 아니다; 받으면 틀린 값), 작은 끝 원의 최대를 후보로 준 것
 */
import { describe, expect, it } from 'vitest';
import { buildBvh } from 'opencad-viewer3d/bvh';
import { closestBetween, type ClosestShape } from 'opencad-viewer3d/closest';
import type { Mesh3d } from 'opencad-viewer3d/types';
import { stepToSceneDeferred } from '../../src/scene';
import { createDoc } from '../../src/app/doc';
import { toWorld } from '../../src/app/curvesnap';
import { certifySteps, drain } from '../../src/app/exactbound';
import { exactParts, type ExactScene } from '../../src/app/exactdist';
import { cone, plateWithHole, r, StepText, type P3 } from '../stepText';

type V3 = [number, number, number];

const unit3 = (v: readonly number[]): V3 => {
  const l = Math.hypot(v[0]!, v[1]!, v[2]!);
  return [v[0]! / l, v[1]! / l, v[2]! / l];
};
const cross3 = (a: readonly number[], b: readonly number[]): V3 => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
const d3 = (a: readonly number[], b: readonly number[]): number => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
/** 점 o에서 방향 a로 t만큼 간 점 */
const along = (o: readonly number[], a: readonly number[], t: number): V3 => [o[0]! + a[0]! * t, o[1]! + a[1]! * t, o[2]! + a[2]! * t];
/** 판 구멍 축(10, 5, z)까지 거리 */
const rhoHole = (p: readonly number[]): number => Math.hypot(p[0]! - 10, p[1]! - 5);
/** 기울기 deg°(x축 쪽)의 축 방향 */
const lean = (deg: number): P3 => [Math.sin((deg * Math.PI) / 180), 0, Math.cos((deg * Math.PI) / 180)];

/**
 * 밑 반지름 r0(z = 0), 윗 반지름 r1(z = h) 원뿔대(이음선 하나 — tests/massprops 원뿔대 꼴). 좁아지면 원뿔 축은 위에서 아래로(자리는 윗면 중심),
 * 넓어지면 아래에서 위로(자리는 밑면 중심) — 반각은 늘 양수
 */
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

/** 부품 통째 삼각형 모양(코어 closestPoints와 같은 계산 — tiltbore364 시험과 같다) */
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

/** 끝 원(중심 c, 축 a, 반지름 rad) 위 ρ의 최댓값과 그 점 — 받는 식과 따로: 촘촘한 표본 3,600개 가운데 가장 큰 것의 이웃 사이를 삼분 탐색 */
function oracle(c: V3, a: V3, rad: number): { v: number; p: V3 } {
  const e1 = unit3([1 - a[0] * a[0], -a[0] * a[1], -a[0] * a[2]]);
  const e2 = cross3(a, e1);
  const at = (t: number): V3 => [0, 1, 2].map((k) => c[k]! + rad * (Math.cos(t) * e1[k]! + Math.sin(t) * e2[k]!)) as V3;
  const N = 3600;
  const T = 2 * Math.PI;
  let bi = 0;
  for (let i = 1; i <= N; i++) if (rhoHole(at((T * i) / N)) > rhoHole(at((T * bi) / N))) bi = i;
  let lo = (T * (bi - 1)) / N;
  let hi = (T * (bi + 1)) / N;
  for (let k = 0; k < 200; k++) {
    const m1 = lo + (hi - lo) / 3;
    const m2 = hi - (hi - lo) / 3;
    if (rhoHole(at(m1)) < rhoHole(at(m2))) lo = m1;
    else hi = m2;
  }
  const t = (lo + hi) / 2;
  return { v: rhoHole(at(t)), p: at(t) };
}

/** 그물 m에서 종류 kind인 면 번호(rad를 주면 반지름 칸도 견줌) */
function faceOf(c: ReturnType<typeof assembly>, m: Mesh3d, kind: string, rad = NaN): number {
  const t = c.fx.tables[c.fx.tableOf.get(m.id)!]!;
  const f = Array.from(t.kinds).findIndex((k, i) => c.fx.kinds[k] === kind && (Number.isNaN(rad) || Math.abs(t.params[i * 8]! - rad) < 1e-9));
  expect(f, `${kind} 면`).toBeGreaterThanOrEqual(0);
  return f;
}

/** 오목한 자리 받기를 바로 부름(안쪽 = 핀의 kind 면, 바깥쪽 = 판 구멍 벽) — 받았는지와 추적 글 */
function cert(c: ReturnType<typeof assembly>, kind: string, distance: number) {
  const [pm, hm] = c.scene.meshes as [Mesh3d, Mesh3d];
  const why: string[] = [];
  const cand = { inner: { mesh: pm, face: faceOf(c, pm, kind) }, outer: { mesh: hm, face: faceOf(c, hm, 'cylinder', 2) }, distance };
  return { ok: drain(certifySteps(cand, c.fx, c.s.edges, 30, Infinity, (w) => why.push(w), () => 0)), why };
}

describe('원기둥 구멍 안의 기운 원뿔대 축 — 끝 원–구멍 벽 받기(366차)', () => {
  it('판 구멍(반지름 2) 안에 든 기운 원뿔대(길이 1): 좁아지는 꼴(1 → 0.7, 20°)·넓어지는 꼴(0.7 → 1)의 가장 먼 끝 원 점과 구멍 벽 사이 2 − v를 받는다 — 두 점은 끝 원 위와 구멍 벽 위', () => {
    for (const [r0, r1, o, z, pinFirst] of [
      [1, 0.7, [10.2, 5.1, 0.5], lean(20), true],
      [0.7, 1, [9.75, 4.85, 0.55], unit3([-0.25, 0.2, 0.95]), false],
    ] as [number, number, P3, P3, boolean][]) {
      const pin: [string, (w: StepText) => number, P3, P3] = ['pin', (w) => frustum(w, r0, r1, 1), o, z];
      const plate: [string, (w: StepText) => number, P3] = ['plate', (w) => plateWithHole(w), [0, 0, 0]];
      const c = assembly(pinFirst ? [pin, plate] : [plate, pin]);
      const a = unit3(z);
      const tilt = Math.sqrt(1 - a[2] * a[2]);
      const rims: [V3, number][] = [
        [[o[0], o[1], o[2]], r0],
        [along(o, a, 1), r1],
      ];
      const best = rims.map(([e, rad]) => oracle(e, a, rad)).reduce((x, y) => (y.v > x.v ? y : x));
      // 합성 자료: 끝 원 둘 모두 판 두께(0 < z < 2) 안·구멍 원기둥 안
      expect(Math.min(...rims.map(([e, rad]) => e[2] - rad * tilt))).toBeGreaterThan(0.05);
      expect(Math.max(...rims.map(([e, rad]) => e[2] + rad * tilt))).toBeLessThan(1.95);
      expect(best.v).toBeLessThan(1.9);
      const want = 2 - best.v;
      const { tri, ex, why } = measure(c);
      expect(Math.abs(tri.distance - want), `${r0}→${r1} 삼각형 값`).toBeGreaterThan(1e-6);
      expect(ex, `${r0}→${r1} ${why.join(' / ')}`).not.toBeNull();
      expect(Math.abs(ex!.distance - want), `${r0}→${r1} ${why.join(' / ')}`).toBeLessThan(1e-9);
      expect(ex!.farther).toBeUndefined();
      const [pp, pw] = pinFirst ? [ex!.a, ex!.b] : [ex!.b, ex!.a];
      expect(d3(pp, best.p), `${r0}→${r1} 끝 원 위 점`).toBeLessThan(1e-6);
      expect(rhoHole(pw)).toBeCloseTo(2, 9);
      expect(pw[2]).toBeGreaterThan(0);
      expect(pw[2]).toBeLessThan(2);
      expect(d3(pp, pw)).toBeCloseTo(want, 9);
    }
  });

  it('받지 않는다: 꼭짓점 있는 기운 원뿔(밑 반지름 0.4·높이 1.5, 40°)은 꼭짓점이 끝 원보다 구멍 축에서 멀어 끝 원 최댓값이 상한이 아니다 — 끝 원 값(틀린 값)은 받지 않는다(367차부터 꼭짓점–벽을 받음)', () => {
    const o: P3 = [10, 5, 0.3];
    const z = lean(40);
    const c = assembly([
      ['pin', (w) => cone(w, 0.4, 1.5), o, z],
      ['plate', (w) => plateWithHole(w), [0, 0, 0]],
    ]);
    const a = unit3(z);
    const rim = oracle([o[0], o[1], o[2]], a, 0.4);
    const tip = along(o, a, 1.5);
    // 합성 자료: 꼭짓점이 끝 원보다 구멍 축에서 0.3 넘게 멂·판 두께 안 — 참 최소는 꼭짓점과 구멍 벽 사이, 끝 원 후보 2 − v는 그보다 큰 틀린 값
    expect(rhoHole(tip) - rim.v).toBeGreaterThan(0.3);
    expect(tip[2]).toBeLessThan(1.95);
    expect(o[2] - 0.4 * Math.sqrt(1 - a[2] * a[2])).toBeGreaterThan(0.01);
    const wrong = 2 - rim.v;
    const { tri, ex, why } = measure(c);
    expect(tri.distance).toBeLessThan(wrong - 0.3);
    expect(ex === null || Math.abs(ex.distance - wrong) > 1e-3, why.join(' / ')).toBe(true);
    // 367차: 꼭짓점이 참 면 위임을 보여(테두리 원 하나 — 일반 모선과 한 번 만남, 극점 정점) 꼭짓점과 구멍 벽 사이 2 − ρ(꼭짓점)을 받는다(tests/app/apexcone367)
    expect(ex, why.join(' / ')).not.toBeNull();
    expect(Math.abs(ex!.distance - (2 - rhoHole(tip))), why.join(' / ')).toBeLessThan(1e-9);
    // 받기에 그 틀린 값을 바로 주면 원뿔 면의 ρ 상한(367차부터 꼭짓점까지)과 맞지 않아 받지 않는다(366차에는 범위를 세우지 않아 「range」)
    const direct = cert(c, 'cone', wrong);
    expect(direct.ok, direct.why.join(' / ')).toBe(false);
    expect(direct.why.some((w) => /^concave: gap/.test(w)), direct.why.join(' / ')).toBe(true);
  });

  it('받지 않는다: 넓어지는 원뿔대의 작은 끝 원 최대(전역 최대가 아님)를 후보로 주면 ρ 상한과 맞지 않아 받지 않고, 큰 끝 원의 최대는 받는다', () => {
    const o: P3 = [9.75, 4.85, 0.55];
    const z = unit3([-0.25, 0.2, 0.95]);
    const c = assembly([
      ['pin', (w) => frustum(w, 0.7, 1, 1), o, z],
      ['plate', (w) => plateWithHole(w), [0, 0, 0]],
    ]);
    const top = oracle(along(o, z, 1), z, 1);
    const bottom = oracle([o[0], o[1], o[2]], z, 0.7);
    expect(top.v - bottom.v).toBeGreaterThan(0.1);
    const low = cert(c, 'cone', 2 - bottom.v);
    expect(low.ok, low.why.join(' / ')).toBe(false);
    expect(low.why.some((w) => /^concave: gap/.test(w)), low.why.join(' / ')).toBe(true);
    const high = cert(c, 'cone', 2 - top.v);
    expect(high.ok, high.why.join(' / ')).toBe(true);
  });
});
