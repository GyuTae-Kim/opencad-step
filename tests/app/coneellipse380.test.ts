/**
 * 380차: 개체 측정 「부품 사이 최소 거리」 — 끝이 비스듬히 잘린 원뿔대 핀(옆면이 원뿔 — 끝 평면이 축에 비스듬 → 옆면 테두리가 원뿔의 평면 단면 타원)이
 * 원기둥 구멍(364차 판 — 반지름 2)·원뿔 구멍(368차 판 — 바닥 반지름 1 → 윗면 2) 안에 있는 꼴(합성 자료). 최소는 타원 테두리 위 점과 구멍 벽 사이다.
 * 377차는 원기둥 면 경계의 타원 모서리만 테두리로 받아(원뿔 면의 타원 끝은 남은 일), 원뿔 면은 「rim edges」로 후보·받기가 서지 않고 「≈」 삼각형 값에 머물렀다.
 * - 고친 뒤: 원뿔 면 경계의 타원 모서리도 테두리로 쓴다 — 타원이 원뿔 위(ρ² − r² 이 2차 삼각 다항식이라 그 크기 상한을 r 최솟값으로 나눈 값이 반올림 안,
 *   r = 축 점 반지름 + tan α · 높이가 타원 위에서 늘 양수 — 한쪽 원뿔)이고 그 모서리 정점이 타원 위이며 꼭짓점이 면 밖(366차 apexAway)일 때만
 * - 받지 않는 것: 타원 정의가 원뿔에서 어긋남(짧은 반지름 + 0.01·+ 1e-5 — 처짐 밖·안 모두), 참값보다 조금 큰 값·윗끝을 원으로 본 값을 받기에 바로 줌(gap)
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
import { plateWithHole, r, StepText, type P3 } from '../stepText';

type V3 = [number, number, number];

const d3 = (a: readonly number[], b: readonly number[]): number => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
const unitOf = (v: readonly number[]): P3 => {
  const l = Math.hypot(v[0]!, v[1]!, v[2]!);
  return [v[0]! / l, v[1]! / l, v[2]! / l];
};
const cross3 = (a: readonly number[], b: readonly number[]): V3 => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
/** 구멍 축(10, 5, z)까지 거리 */
const rhoHole = (p: readonly number[]): number => Math.hypot(p[0]! - 10, p[1]! - 5);
/** 기울기 deg°(x축 쪽)의 축 방향 */
const lean = (deg: number): P3 => [Math.sin((deg * Math.PI) / 180), 0, Math.cos((deg * Math.PI) / 180)];

/** 원뿔 구멍: 바닥(z = 0) 반지름, 윗면(z = 2) 반지름 — 벽 반지름 R(z) = 1 + z/2 */
const R0 = 1;
const R1 = 2;

/** 점 p와 원뿔 벽 사이 거리 — 받는 식과 따로: p가 놓인 자오 반평면에서 벽 선분 (R0, 0)–(R1, 2)까지 평면 거리와 그 선분 매개변수 s(0 < s < 1이면 발이 벽 안) */
function wall2d(p: readonly number[]): { d: number; s: number } {
  const x = rhoHole(p) - R0;
  const z = p[2]!;
  const s = (x * (R1 - R0) + z * 2) / ((R1 - R0) ** 2 + 4);
  const t = Math.min(1, Math.max(0, s));
  return { d: Math.hypot(x - (R1 - R0) * t, z - 2 * t), s };
}

/** 20×10×2 판에 (10, 5) 중심 원뿔 관통 구멍(바닥 반지름 R0, 윗면 R1 — ellipserim377과 같은 꼴) */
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
    w.face(
      [w.bound(w.loop([w.oe(L, true), w.oe(Ct, true), w.oe(L, false), w.oe(Cb, false)]))],
      w.add('CONICAL_SURFACE', `'',#${w.ax2([10, 5, 0])},${r(R0)},${r(Math.atan((R1 - R0) / 2))}`),
      false,
    ),
  ];
  return w.solid(list, 'plate');
}

/**
 * 바닥 반지름 r0·위로 넓어지는 원뿔대 핀(z축 — 반지름 r0 + tn·z, 바닥 원 z = 0) — 윗끝을 평면 z = h + m·x로 비스듬히 자름: 윗 테두리는 원뿔의 평면 단면 타원.
 * k0 = r0 + tn·h, k1 = tn·m(|k1| < 1)이면 xy에 비친 타원은 중심 x_c = k0·k1/(1 − k1²), x 쪽 반지름 k0/(1 − k1²), y 쪽 k0/√(1 − k1²) — 3D 타원은 중심
 * (x_c, 0, h + m·x_c), 긴 쪽 (1, 0, m) 방향 a = k0·√(1 + m²)/(1 − k1²), y 쪽 b = k0/√(1 − k1²) + db(0이 아니면 타원 정의가 원뿔에서 어긋남).
 * 이음선은 각 0 모선(바닥 (r0, 0, 0) → 윗 (k0/(1 − k1), 0, …))
 */
function slantCone(w: StepText, r0: number, tn: number, h: number, m: number, db = 0): number {
  const k0 = r0 + tn * h;
  const k1 = tn * m;
  const q = 1 - k1 * k1;
  const xc = (k0 * k1) / q;
  const L2 = Math.hypot(1, m);
  const a = (k0 * L2) / q;
  const b = k0 / Math.sqrt(q) + db;
  const n: P3 = [-m / L2, 0, 1 / L2];
  const ex: P3 = [1 / L2, 0, m / L2];
  const c: P3 = [xc, 0, h + m * xc];
  const x1 = k0 / (1 - k1);
  const p1: P3 = [x1, 0, h + m * x1];
  const V0 = w.vertex([r0, 0, 0]);
  const V1 = w.vertex(p1);
  const C0 = w.edge(V0, V0, w.circle([0, 0, 0], r0));
  const C1 = w.edge(V1, V1, w.add('ELLIPSE', `'',#${w.ax2(c, n, ex)},${r(a)},${r(b)}`));
  const L = w.edge(V0, V1, w.line([r0, 0, 0], p1));
  const bottom = w.face([w.bound(w.loop([w.oe(C0, false)]))], w.plane([0, 0, 0]), false);
  const cap = w.face([w.bound(w.loop([w.oe(C1, true)]))], w.plane(c, n, ex));
  const surf = w.add('CONICAL_SURFACE', `'',#${w.ax2([0, 0, 0])},${r(r0)},${r(Math.atan(tn))}`);
  const side = w.face([w.bound(w.loop([w.oe(C0, true), w.oe(L, true), w.oe(C1, false), w.oe(L, false)]))], surf);
  return w.solid([bottom, cap, side], 'pin');
}

/** assembly가 놓는 자리 틀(원점 o, 단위 z축 zz — x축은 [1, 0, 0](zz가 x 쪽이면 [0, 1, 0])을 zz에 수직으로, y = z × x)로 핀 좌표를 세계로 */
function frame(o: P3, zz: P3): (p: readonly number[]) => V3 {
  const x0 = Math.abs(zz[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  const k = x0[0]! * zz[0] + x0[1]! * zz[1] + x0[2]! * zz[2];
  const X = unitOf([x0[0]! - k * zz[0], x0[1]! - k * zz[1], x0[2]! - k * zz[2]]);
  const Y = cross3(zz, X);
  return (p) => [0, 1, 2].map((i) => o[i]! + p[0]! * X[i]! + p[1]! * Y[i]! + p[2]! * zz[i]!) as V3;
}

/** 핀 테두리(세계 — 받는 식과 따로, 모선 각 t로): 바닥 원, 윗 타원(모선 t와 끝 평면의 만남 — 반지름 k0/(1 − k1 cos t)), 윗끝을 원(z = h)으로 본 것(비교용) */
function coneRims(o: P3, zz: P3, r0: number, tn: number, h: number, m: number) {
  const F = frame(o, zz);
  const k0 = r0 + tn * h;
  const k1 = tn * m;
  return {
    bottom: (t: number) => F([r0 * Math.cos(t), r0 * Math.sin(t), 0]),
    top: (t: number) => {
      const p = k0 / (1 - k1 * Math.cos(t));
      return F([p * Math.cos(t), p * Math.sin(t), h + m * p * Math.cos(t)]);
    },
    circle: (t: number) => F([k0 * Math.cos(t), k0 * Math.sin(t), h]),
  };
}

/** 곡선 at(한 바퀴) 위 score 최댓값과 그 점 — 받는 식과 따로: 촘촘한 표본 3,600개 가운데 가장 큰 것의 이웃 사이를 삼분 탐색 */
function curveMax(at: (t: number) => V3, score: (p: V3) => number): { v: number; p: V3 } {
  const N = 3600;
  const T = 2 * Math.PI;
  let bi = 0;
  for (let i = 1; i <= N; i++) if (score(at((T * i) / N)) > score(at((T * bi) / N))) bi = i;
  let lo = (T * (bi - 1)) / N;
  let hi = (T * (bi + 1)) / N;
  for (let n = 0; n < 200; n++) {
    const m1 = lo + (hi - lo) / 3;
    const m2 = hi - (hi - lo) / 3;
    if (score(at(m1)) < score(at(m2))) lo = m1;
    else hi = m2;
  }
  const p = at((lo + hi) / 2);
  return { v: score(p), p };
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

/** 부품 통째 삼각형 모양(코어 closestPoints와 같은 계산 — ellipserim377 시험과 같다) */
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

/** 핀(첫 그물)의 원뿔 면 → 판(둘째 그물)의 구멍 벽 kind 면 끝 원 후보를 바로 부름 — 결과와 추적 글 */
function rimOf(c: ReturnType<typeof assembly>, wall: string) {
  const [pm, hm] = c.scene.meshes as [Mesh3d, Mesh3d];
  const why: string[] = [];
  const rc = drain(rimSteps({ mesh: pm, face: faceOf(c, pm, 'cone') }, { mesh: hm, face: faceOf(c, hm, wall) }, c.fx, c.s.edges, Infinity, (w) => why.push(w), () => 0));
  return { rc, why };
}

/** 오목한 자리 받기를 바로 부름(안쪽 = 핀 원뿔 면, 바깥쪽 = 판 구멍 벽 kind 면 — 핀이 첫 그물) — 받았는지와 추적 글 */
function cert(c: ReturnType<typeof assembly>, wall: string, distance: number) {
  const [pm, hm] = c.scene.meshes as [Mesh3d, Mesh3d];
  const why: string[] = [];
  const cand = { inner: { mesh: pm, face: faceOf(c, pm, 'cone') }, outer: { mesh: hm, face: faceOf(c, hm, wall) }, distance };
  return { ok: drain(certifySteps(cand, c.fx, c.s.edges, 30, Infinity, (w) => why.push(w), () => 0)), why };
}

/** 받은 답 단언: 값 want(1e-9 안), 핀 위 점 pin(1e-6 안), 판 위 점 onWall(1e-9 안), 0 < z < 2 */
function expectGot(m: ReturnType<typeof measure>, pinFirst: boolean, want: number, pin: V3, onWall: (p: V3) => number, label: string) {
  const { ex, why } = m;
  expect(ex, `${label} ${why.join(' / ')}`).not.toBeNull();
  expect(Math.abs(ex!.distance - want), `${label} ${why.join(' / ')}`).toBeLessThan(1e-9);
  expect(ex!.farther).toBeUndefined();
  const [pp, pw] = pinFirst ? [ex!.a, ex!.b] : [ex!.b, ex!.a];
  expect(d3(pp, pin), `${label} 핀 위 점`).toBeLessThan(1e-6);
  expect(Math.abs(onWall(pw)), `${label} 벽 위 점`).toBeLessThan(1e-9);
  expect(pw[2]).toBeGreaterThan(0);
  expect(pw[2]).toBeLessThan(2);
  expect(d3(pp, pw)).toBeCloseTo(want, 9);
}

const hole: [string, (w: StepText) => number, P3] = ['plate', (w) => plateWithHole(w), [0, 0, 0]];
const coneHole: [string, (w: StepText) => number, P3] = ['plate', (w) => plateWithConeHole(w), [0, 0, 0]];
/** 원기둥 구멍 첫 꼴: 바닥 반지름 0.6·tan α 0.15·높이 0.8 원뿔대 핀을 20° 기울이고 윗끝을 z = 0.8 + 0.5·x로 자름 */
const CONE = { o: [10.2, 5.1, 0.5] as P3, zz: lean(20), r0: 0.6, tn: 0.15, h: 0.8, m: 0.5 };

describe('비스듬히 자른 원뿔대 끝 — 원뿔 면 경계의 타원 모서리를 테두리로(380차)', () => {
  it('원기둥 구멍(반지름 2) 안 기운 원뿔대 핀의 비스듬히 자른 윗끝: 타원 위 가장 먼 점과 구멍 벽 사이 2 − v를 받는다 — 핀이 먼저든 판이 먼저든', () => {
    for (const [o, zz, m, pinFirst] of [
      [CONE.o, CONE.zz, CONE.m, true],
      [[9.8, 4.9, 0.5], unitOf([-0.25, 0.2, 0.95]), -0.4, false],
    ] as [P3, P3, number, boolean][]) {
      const pin: [string, (w: StepText) => number, P3, P3] = ['pin', (w) => slantCone(w, CONE.r0, CONE.tn, CONE.h, m), o, zz];
      const c = assembly(pinFirst ? [pin, hole] : [hole, pin]);
      const R = coneRims(o, zz, CONE.r0, CONE.tn, CONE.h, m);
      const top = curveMax(R.top, rhoHole);
      // 합성 자료: 가장 먼 점은 윗 타원 위(바닥 원·윗끝을 원으로 본 값보다 멂), 판 두께 안
      expect(top.v - curveMax(R.bottom, rhoHole).v).toBeGreaterThan(0.2);
      expect(top.v - curveMax(R.circle, rhoHole).v).toBeGreaterThan(0.05);
      expect(top.v).toBeLessThan(1.9);
      expect(top.p[2]).toBeGreaterThan(0.05);
      expect(top.p[2]).toBeLessThan(1.95);
      const got = measure(c);
      expect(Math.abs(got.tri.distance - (2 - top.v)), `${m} 삼각형 값`).toBeGreaterThan(1e-6);
      expectGot(got, pinFirst, 2 - top.v, top.p, (p) => rhoHole(p) - 2, `원기둥 구멍 ${m}`);
    }
  });

  it('원뿔 구멍 안 기운 원뿔대 핀의 비스듬히 자른 아래 끝: 타원 위 원뿔 벽에 가장 가까운 점과 벽 위 발 사이를 받는다', () => {
    const o: P3 = [9.9, 5.05, 1.7];
    const zz = unitOf([0.15, 0, -1]);
    const c = assembly([['pin', (w) => slantCone(w, 0.4, 0.1, 1, 0.6), o, zz], coneHole]);
    const R = coneRims(o, zz, 0.4, 0.1, 1, 0.6);
    const near = (p: V3) => -wall2d(p).d;
    const end = curveMax(R.top, near);
    // 합성 자료: 가장 가까운 점은 아래(핀 좌표 위) 타원 위(원으로 본 값보다 가까움), 그 발은 벽 안
    expect(curveMax(R.bottom, near).v - end.v).toBeLessThan(-0.3);
    expect(curveMax(R.circle, near).v - end.v).toBeLessThan(-0.05);
    expect(wall2d(end.p).s).toBeGreaterThan(0.02);
    expect(wall2d(end.p).s).toBeLessThan(0.98);
    const got = measure(c);
    expect(Math.abs(got.tri.distance + end.v), '삼각형 값').toBeGreaterThan(1e-6);
    expectGot(got, true, -end.v, end.p, (p) => rhoHole(p) - (R0 + p[2]! / 2), '원뿔 구멍');
  });

  it('받기 상한이 원뿔 면 타원 끝에서도 좁다: 참값은 받고, 참값 + 1e-6·윗끝을 원으로 본 값은 ρ 상한과 맞지 않는다(gap)', () => {
    const { o, zz, r0, tn, h, m } = CONE;
    const c = assembly([['pin', (w) => slantCone(w, r0, tn, h, m), o, zz], hole]);
    const R = coneRims(o, zz, r0, tn, h, m);
    const top = curveMax(R.top, rhoHole);
    const good = cert(c, 'cylinder', 2 - top.v);
    expect(good.ok, good.why.join(' / ')).toBe(true);
    for (const d of [2 - top.v + 1e-6, 2 - curveMax(R.circle, rhoHole).v]) {
      const bad = cert(c, 'cylinder', d);
      expect(bad.ok, bad.why.join(' / ')).toBe(false);
      expect(bad.why.some((w) => /^concave: gap/.test(w)), bad.why.join(' / ')).toBe(true);
    }
  });

  it('받지 않는다: 타원 정의가 원뿔에서 어긋남(짧은 반지름 + 0.01·+ 1e-5) — 「rim edges」, 「≈」 그대로', () => {
    const { o, zz, r0, tn, h, m } = CONE;
    for (const db of [0.01, 1e-5]) {
      const c = assembly([['pin', (w) => slantCone(w, r0, tn, h, m, db), o, zz], hole]);
      const kinds = c.s.edges!.kinds;
      const et = c.s.edges!.tables[c.s.edges!.tableOf.get(c.scene.meshes[0]!.id)!]!;
      // 합성 자료: 윗 테두리 모서리 종류가 타원으로 실림
      expect(Array.from(et.kinds).some((k) => kinds[k] === 'ellipse')).toBe(true);
      const { rc, why } = rimOf(c, 'cylinder');
      expect(rc, `${db}`).toBeNull();
      expect(why, `${db}`).toEqual(['rim edges']);
      const got = measure(c);
      expect(got.ex, `${db} ${got.why.join(' / ')}`).toBeNull();
      expect(got.why.some((w) => /^rim edges/.test(w)), got.why.join(' / ')).toBe(true);
    }
  });
});
