/**
 * 367차: 개체 측정 「부품 사이 최소 거리」 — 원기둥 구멍 안의 꼭짓점 있는 기운 원뿔(합성 자료 — 판 구멍 반지름 2·두께 2).
 * 366차는 원뿔대(꼭짓점이 면 밖)만 받았다 — 꼭짓점이 면 위인 뾰족한 핀은 테두리 원을 두지 않아 「≈」 삼각형 값에 머물렀다(366차 반례: 끝 원 후보 1.6은 틀리고 꼭짓점–벽 1.0358).
 * - 고친 뒤: 면 위 점을 지나는 모선 토막의 끝은 테두리 원이거나 꼭짓점이라 면 위 ρ 최댓값 = max(테두리 원 최댓값, ρ(꼭짓점)). 꼭짓점이 참 면 위임을 확실히 보일 때만
 *   (테두리 원이 원뿔과 같은 축·한쪽 원뿔이고 일반 모선과 만나는 원 수가 홀수 — 먼 끝은 면 밖이고 원을 지날 때마다 안팎이 바뀐다 — 그리고 삼각화의 극점 정점이 꼭짓점)
 *   꼭짓점을 후보·받기 상한에 넣는다 — 꼭짓점이 더 멀면 2 − ρ(꼭짓점), 테두리 원이 더 멀면 2 − v
 * - 그대로: 꼭짓점 쪽 끝이 잘린 원뿔대(꼭짓점이 처짐보다 멂 — 366차 길)는 ρ(꼭짓점)이 더 커도 테두리 원 값
 * - 받지 않는 것: 꼭짓점이 면 밖 가까이(처짐 안 — 성긴 삼각화)인 원뿔대 — 꼭짓점 정점이 없고 원 둘(짝수)이라 면 위임을 못 보이고 처짐으로 면 밖임도 못 보인다
 *   (꼭짓점을 넣으면 틀린 값 2 − ρ(꼭짓점)). 같은 원뿔대를 촘촘히 나누면(처짐 밖) 366차 길로 테두리 원 값
 * - 꼭짓점 정점의 축 둘레 각은 반올림 잡음이라 예전에는 뾰족한 원뿔 면의 처짐을 몰랐다(무한대) — 367차는 그 정점을 덮는 각에서 뺀다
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
 * 밑 반지름 r0(z = 0), 윗 반지름 r1(z = h) 원뿔대(이음선 하나 — tiltcone366과 같은 꼴). 좁아지면 원뿔 축은 위에서 아래로(자리는 윗면 중심) — 꼭짓점은 윗면 위 r1 / tan(반각)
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

/** 밑면 반지름 rad·높이 h 원뿔(꼭짓점 위)을 옆면 반쪽 둘로 나눈 것 — 밑 원호 둘과 꼭짓점까지 곧은 이음선 둘(CAD가 원뿔을 두 면으로 내보내는 꼴) */
function splitCone(w: StepText, rad: number, h: number): number {
  const V0 = w.vertex([rad, 0, 0]);
  const V1 = w.vertex([-rad, 0, 0]);
  const A = w.vertex([0, 0, h]);
  const C = w.circle([0, 0, 0], rad);
  const arc0 = w.edge(V0, V1, C);
  const arc1 = w.edge(V1, V0, C);
  const L0 = w.edge(V0, A, w.line([rad, 0, 0], [0, 0, h]));
  const L1 = w.edge(V1, A, w.line([-rad, 0, 0], [0, 0, h]));
  const bottom = w.face([w.bound(w.loop([w.oe(arc1, false), w.oe(arc0, false)]))], w.plane([0, 0, 0], [0, 0, -1]));
  const surf = w.add('CONICAL_SURFACE', `'',#${w.ax2([0, 0, 0], [0, 0, -1], [1, 0, 0])},${r(rad)},${r(Math.atan2(rad, h))}`);
  const s0 = w.face([w.bound(w.loop([w.oe(arc0, true), w.oe(L1, true), w.oe(L0, false)]))], surf);
  const s1 = w.face([w.bound(w.loop([w.oe(arc1, true), w.oe(L0, true), w.oe(L1, false)]))], surf);
  return w.solid([bottom, s0, s1], 'cone2');
}

/** 핀(만들기, 자리 원점, 자리 z축)과 판 → 장면·면 표·다듬기 자료(그물 차례 = 핀·판). 현 높이는 부품 크기의 0.01배(시험 시간), opts로 삼각화 허용치를 바꾼다 */
function assembly(make: (w: StepText) => number, o: P3, z: P3, opts: { tolerance: number; angleTolerance?: number } = { tolerance: 0.01 }) {
  const w = new StepText();
  const ctx = w.context();
  const parts: [string, (w: StepText) => number, P3, P3][] = [
    ['pin', make, o, z],
    ['plate', (q) => plateWithHole(q), [0, 0, 0], [0, 0, 1]],
  ];
  const g = parts.map(([, , p, zz]) => {
    const x: P3 = Math.abs(zz[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    const d = x[0] * zz[0] + x[1] * zz[1] + x[2] * zz[2];
    return w.ax2(p, zz, [x[0] - d * zz[0], x[1] - d * zz[1], x[2] - d * zz[2]]);
  });
  const root = w.product('asm', g, ctx, 'SHAPE_REPRESENTATION');
  parts.forEach(([name, mk], i) => w.place(root, w.product(name, [mk(w)], ctx), g[i]!, `${name}-${i}`));
  const bytes = w.bytes();
  const { scene } = stepToSceneDeferred(bytes, opts);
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

/** 오목한 자리 받기를 바로 부름(안쪽 = 핀의 원뿔 옆면, 바깥쪽 = 판 구멍 벽) — 받았는지와 추적 글 */
function cert(c: ReturnType<typeof assembly>, distance: number) {
  const [pm, hm] = c.scene.meshes as [Mesh3d, Mesh3d];
  const why: string[] = [];
  const cand = { inner: { mesh: pm, face: faceOf(c, pm, 'cone') }, outer: { mesh: hm, face: faceOf(c, hm, 'cylinder', 2) }, distance };
  return { ok: drain(certifySteps(cand, c.fx, c.s.edges, 30, Infinity, (w) => why.push(w), () => 0)), why };
}

/** 받은 답이 핀 위 점 want와 구멍 벽 위 점(판 두께 안) 사이 2 − ρ인지 */
function expectWall(ex: NonNullable<ReturnType<typeof measure>['ex']>, at: V3, want: number, label: string) {
  expect(Math.abs(ex.distance - want), label).toBeLessThan(1e-9);
  expect(ex.farther, label).toBeUndefined();
  expect(d3(ex.a, at), `${label} 핀 위 점`).toBeLessThan(1e-6);
  expect(rhoHole(ex.b), label).toBeCloseTo(2, 9);
  expect(ex.b[2], label).toBeGreaterThan(0);
  expect(ex.b[2], label).toBeLessThan(2);
  expect(d3(ex.a, ex.b), label).toBeCloseTo(want, 9);
}

describe('꼭짓점 있는 기운 원뿔 — 꼭짓점–구멍 벽 받기(367차)', () => {
  it('뾰족한 핀(밑 반지름 0.4·높이 1.5, 40° — 366차 반례 꼴)은 꼭짓점과 구멍 벽 사이 2 − ρ(꼭짓점)을 받는다 — 틀린 끝 원 값 2 − v는 받기도 마다한다', () => {
    const o: P3 = [10, 5, 0.3];
    const a = unit3(lean(40));
    const c = assembly((w) => cone(w, 0.4, 1.5), o, lean(40));
    const rim = oracle([o[0], o[1], o[2]], a, 0.4);
    const tip = along(o, a, 1.5);
    // 합성 자료: 꼭짓점이 끝 원보다 구멍 축에서 0.3 넘게 멂·판 두께 안
    expect(rhoHole(tip) - rim.v).toBeGreaterThan(0.3);
    expect(tip[2]).toBeLessThan(1.95);
    expect(o[2] - 0.4 * Math.sqrt(1 - a[2] * a[2])).toBeGreaterThan(0.01);
    const want = 2 - rhoHole(tip);
    const { tri, ex, why } = measure(c);
    expect(Math.abs(tri.distance - want), '삼각형 값').toBeGreaterThan(1e-6);
    expect(ex, why.join(' / ')).not.toBeNull();
    expectWall(ex!, tip, want, `꼭짓점 ${why.join(' / ')}`);
    const right = cert(c, want);
    expect(right.ok, right.why.join(' / ')).toBe(true);
    const wrong = cert(c, 2 - rim.v);
    expect(wrong.ok, wrong.why.join(' / ')).toBe(false);
    expect(wrong.why.some((w) => /^concave: gap/.test(w)), wrong.why.join(' / ')).toBe(true);
  });

  it('뾰족한 핀에서 테두리 원이 꼭짓점보다 멀면(밑 반지름 0.9·높이 0.6, 25°) 꼭짓점은 상한에만 들고 끝 원 위 점과 구멍 벽 사이 2 − v를 받는다', () => {
    const o: P3 = [10.2, 5.1, 0.6];
    const a = unit3(lean(25));
    const c = assembly((w) => cone(w, 0.9, 0.6), o, lean(25));
    const rim = oracle([o[0], o[1], o[2]], a, 0.9);
    const tip = along(o, a, 0.6);
    const tilt = Math.sqrt(1 - a[2] * a[2]);
    // 합성 자료: 끝 원이 꼭짓점보다 0.3 넘게 멂·끝 원과 꼭짓점이 판 두께 안·구멍 원기둥 안
    expect(rim.v - rhoHole(tip)).toBeGreaterThan(0.3);
    expect(o[2] - 0.9 * tilt).toBeGreaterThan(0.05);
    expect(o[2] + 0.9 * tilt).toBeLessThan(1.95);
    expect(tip[2]).toBeLessThan(1.95);
    expect(rim.v).toBeLessThan(1.9);
    const want = 2 - rim.v;
    const { tri, ex, why } = measure(c);
    expect(Math.abs(tri.distance - want), '삼각형 값').toBeGreaterThan(1e-6);
    expect(ex, why.join(' / ')).not.toBeNull();
    expectWall(ex!, rim.p, want, `끝 원 ${why.join(' / ')}`);
  });

  it('옆면을 반쪽 둘로 나눈 뾰족한 핀(밑 원호 둘·꼭짓점까지 곧은 이음선 둘 — 첫 시험과 같은 자리)도 꼭짓점과 구멍 벽 사이 2 − ρ(꼭짓점)을 받는다 — 이음선이 꼭짓점 정점에서 끝나고 원호가 덮는 부채꼴이 홀수', () => {
    const o: P3 = [10, 5, 0.3];
    const a = unit3(lean(40));
    const c = assembly((w) => splitCone(w, 0.4, 1.5), o, lean(40));
    const tip = along(o, a, 1.5);
    const want = 2 - rhoHole(tip);
    const { ex, why } = measure(c);
    expect(ex, why.join(' / ')).not.toBeNull();
    expectWall(ex!, tip, want, `반쪽 ${why.join(' / ')}`);
  });

  it('그대로: 꼭짓점 쪽 끝이 잘린 원뿔대(0.4 → 0.1·길이 1.125 — 꼭짓점이 윗면에서 0.375)는 ρ(꼭짓점)이 더 커도 테두리 원 값 2 − v(366차 길) — 꼭짓점 값은 마다한다', () => {
    const o: P3 = [10, 5, 0.3];
    const a = unit3(lean(40));
    const c = assembly((w) => frustum(w, 0.4, 0.1, 1.125), o, lean(40));
    const best = [oracle([o[0], o[1], o[2]], a, 0.4), oracle(along(o, a, 1.125), a, 0.1)].reduce((x, y) => (y.v > x.v ? y : x));
    const tip = along(o, a, 1.5);
    // 합성 자료: 면 밖 꼭짓점이 테두리 원보다 구멍 축에서 0.1 넘게 멂(꼭짓점을 넣으면 틀린 값)
    expect(rhoHole(tip) - best.v).toBeGreaterThan(0.1);
    expect(o[2] - 0.4 * Math.sqrt(1 - a[2] * a[2])).toBeGreaterThan(0.01);
    const want = 2 - best.v;
    const { ex, why } = measure(c);
    expect(ex, why.join(' / ')).not.toBeNull();
    expectWall(ex!, best.p, want, `원뿔대 ${why.join(' / ')}`);
    const wrong = cert(c, 2 - rhoHole(tip));
    expect(wrong.ok, wrong.why.join(' / ')).toBe(false);
    expect(wrong.why.some((w) => /^concave: gap/.test(w)), wrong.why.join(' / ')).toBe(true);
  });

  it('반례: 꼭짓점이 윗면에서 0.05 떨어진 원뿔대(0.8 → 0.1·반각 탄젠트 2, 70°)는 처짐이 그보다 작으면(각 허용치 20°) 테두리 원 값, 처짐 안이면(45°) 면 위인지 밖인지 가르지 못해 「≈」(rim apex) — 꼭짓점을 넣은 틀린 값은 어느 쪽도 받지 않는다', () => {
    const o: P3 = [11, 5, 1];
    const a = unit3(lean(70));
    const tilt = Math.sqrt(1 - a[2] * a[2]);
    // 꼭짓점까지 높이(밑 반지름 0.8 ÷ 탄젠트 2), 꼭짓점과 윗면 사이 0.05
    const H = 0.4;
    const d = 0.05;
    const best = [oracle([o[0], o[1], o[2]], a, 0.8), oracle(along(o, a, H - d), a, (0.8 * d) / H)].reduce((x, y) => (y.v > x.v ? y : x));
    const tip = along(o, a, H);
    // 합성 자료: 면 밖 꼭짓점이 테두리 원보다 구멍 축에서 1e-3 넘게 멂(넣으면 틀린 값)·끝 원이 판 두께 안·꼭짓점이 구멍 안
    expect(rhoHole(tip) - best.v).toBeGreaterThan(1e-3);
    expect(o[2] - 0.8 * tilt).toBeGreaterThan(0.05);
    expect(o[2] + 0.8 * tilt).toBeLessThan(1.95);
    expect(rhoHole(tip)).toBeLessThan(1.9);
    const right = 2 - best.v;
    const wrong = 2 - rhoHole(tip);
    const seen: string[] = [];
    for (const [tolerance, angleTolerance] of [
      [0.01, 20],
      [0.05, 45],
    ] as const) {
      const c = assembly((w) => frustum(w, 0.8, (0.8 * d) / H, H - d), o, lean(70), { tolerance, angleTolerance });
      const { ex, why } = measure(c);
      expect(ex === null || Math.abs(ex.distance - right) < 1e-9, `${tolerance} ${angleTolerance}° ${why.join(' / ')}`).toBe(true);
      seen.push(ex ? 'ok' : why.some((w) => /^rim apex/.test(w)) ? 'apex' : why.join(' / '));
      const direct = cert(c, wrong);
      expect(direct.ok, `${tolerance} ${angleTolerance}° ${direct.why.join(' / ')}`).toBe(false);
    }
    // 처짐 밖(20° — 366차 길)은 테두리 원 값을 받고, 처짐 안(45°)은 꼭짓점 정점이 없고 원 둘(짝수)이라 면 위임도 못 보여 「rim apex」로 받지 않는다
    expect(seen).toEqual(['ok', 'apex']);
  });
});
