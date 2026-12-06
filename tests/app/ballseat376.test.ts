/**
 * 376차: 개체 측정 「부품 사이 최소 거리」 — 원뿔 자리 안의 공(볼 시트 — 공이 원뿔 구멍 벽 안, 합성 자료: conebore368과 같은 판 20×10×2,
 * 구멍 벽은 원뿔 — 바닥 반지름 1 → 윗면 2, 반각 탄젠트 0.5).
 * 375차까지는 원뿔 구멍 잣대 ρ′(368차)가 원기둥·원뿔 핀의 테두리 원 상한만 알아 구면(공)의 ρ′ 범위가 없었다(gaugeRange null) — 삼각형 범위로는
 * 받기가 「gap」에 걸려 늘 「≈」 삼각형 값이었다.
 * - 고친 뒤: ρ′는 볼록이고 기울기 길이가 어디서나 1이라 구면 위 최댓값은 ρ′(중심) + r(그 쪽 점에서 닿음), 최솟값은 ρ′(중심) − r 이상 —
 *   공 전체가 원뿔 입체 안이고 다듬은 거리가 −(ρ′(중심) + r)이며(벽 위 발이 잘린 벽 안 — exactdist) 나머지 면 짝이 갈리면 받는다
 * - 받지 않는 것: 벽 위 발이 판 밖(공이 구멍 바닥 아래로 나옴 — 참 최소는 바닥 테두리 원), 틈과 다른 거리를 받기에 바로 줌(gap),
 *   같은 부품의 다른 면(기운 총알의 원기둥)이 벽에 더 가까움(짝 가르기)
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
import { r, StepText, type P3 } from '../stepText';

type V3 = [number, number, number];

/** 구멍: 바닥(z = 0) 반지름, 윗면(z = 2) 반지름 — 벽 반지름 R(z) = 1 + z/2 */
const R0 = 1;
const R1 = 2;
const d3 = (a: readonly number[], b: readonly number[]): number => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
/** 구멍 축(10, 5, z)까지 거리 */
const rhoHole = (p: readonly number[]): number => Math.hypot(p[0]! - 10, p[1]! - 5);

/** 점 p와 원뿔 벽 사이 거리 — 받는 식과 따로: p가 놓인 자오 반평면에서 벽 선분 (R0, 0)–(R1, 2)까지 평면 거리와 그 선분 매개변수 s(0 < s < 1이면 발이 벽 안) */
function wall2d(p: readonly number[]): { d: number; s: number; foot: [number, number] } {
  const x = rhoHole(p) - R0;
  const z = p[2]!;
  const dx = R1 - R0;
  const dz = 2;
  const s = (x * dx + z * dz) / (dx * dx + dz * dz);
  const t = Math.min(1, Math.max(0, s));
  return { d: Math.hypot(x - dx * t, z - dz * t), s, foot: [R0 + dx * t, dz * t] };
}

/** 공(중심 c·반지름 rad)과 벽 사이 — 중심의 자오 반평면에서 벽 선분까지 거리 − rad, 발 매개변수 s, 공 위 답 점(중심에서 발 쪽으로 rad) */
function ballWall(c: P3, rad: number): { v: number; s: number; p: V3 } {
  const w = wall2d(c);
  const x = rhoHole(c);
  const ux = (c[0] - 10) / x;
  const uy = (c[1] - 5) / x;
  const dx = w.foot[0] - x;
  const dz = w.foot[1] - c[2];
  const L = Math.hypot(dx, dz);
  return { v: w.d - rad, s: w.s, p: [c[0] + ((ux * dx) / L) * rad, c[1] + ((uy * dx) / L) * rad, c[2] + (dz / L) * rad] };
}

/** 20×10×2 판에 (10, 5) 중심 원뿔 관통 구멍(바닥 반지름 R0, 윗면 R1 — conebore368과 같은 판) */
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

/** 원점 중심 반지름 rad 구면(STEP 곡면 번호) */
const sph = (w: StepText, rad: number): number => w.add('SPHERICAL_SURFACE', `'',#${w.ax2([0, 0, 0])},${r(rad)}`);

/** 원점 중심 반지름 rad 공 — 적도 원으로 나눈 위·아래 반구 면 둘(socket363 꼴) */
function ball(w: StepText, rad: number): number {
  const V = w.vertex([rad, 0, 0]);
  const C = w.edge(V, V, w.circle([0, 0, 0], rad));
  const s = sph(w, rad);
  return w.solid([w.face([w.bound(w.loop([w.oe(C, true)]))], s), w.face([w.bound(w.loop([w.oe(C, false)]))], s)], 'ball');
}

/** 총알 꼴(원점 중심 반지름 rad 아래 반구 + 높이 h 원기둥 + 윗면 — socket363 꼴): 공 구면과 공의 구 밖으로 나가는 다른 면이 한 부품 */
function bullet(w: StepText, rad: number, h: number): number {
  const V0 = w.vertex([rad, 0, 0]);
  const V1 = w.vertex([rad, 0, h]);
  const C0 = w.edge(V0, V0, w.circle([0, 0, 0], rad));
  const C1 = w.edge(V1, V1, w.circle([0, 0, h], rad));
  const L = w.edge(V0, V1, w.line([rad, 0, 0], [rad, 0, h]));
  return w.solid(
    [
      w.face([w.bound(w.loop([w.oe(C0, false)]))], sph(w, rad)),
      w.face([w.bound(w.loop([w.oe(C1, true)]))], w.plane([0, 0, h])),
      w.face([w.bound(w.loop([w.oe(C0, true), w.oe(L, true), w.oe(C1, false), w.oe(L, false)]))], w.add('CYLINDRICAL_SURFACE', `'',#${w.ax2([0, 0, 0])},${r(rad)}`)),
    ],
    'bullet',
  );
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

/** 그물 m에서 종류 kind인 첫 면 번호 */
function faceOf(c: ReturnType<typeof assembly>, m: Mesh3d, kind: string): number {
  const t = c.fx.tables[c.fx.tableOf.get(m.id)!]!;
  const f = Array.from(t.kinds).findIndex((k) => c.fx.kinds[k] === kind);
  expect(f, `${kind} 면`).toBeGreaterThanOrEqual(0);
  return f;
}

/** 오목한 자리 받기를 바로 부름(안쪽 = 총알의 반구 면, 바깥쪽 = 판 원뿔 벽 — 총알이 첫 그물) — 받았는지와 추적 글 */
function cert(c: ReturnType<typeof assembly>, distance: number) {
  const [bm, hm] = c.scene.meshes as [Mesh3d, Mesh3d];
  const why: string[] = [];
  const cand = { inner: { mesh: bm, face: faceOf(c, bm, 'sphere') }, outer: { mesh: hm, face: faceOf(c, hm, 'cone') }, distance };
  return { ok: drain(certifySteps(cand, c.fx, c.s.edges, 30, Infinity, (w) => why.push(w), () => 0)), why };
}

/** 받은 답 단언: 값 want(1e-9 안), 공 위 점 on(1e-6 안), 벽 위 점은 원뿔 벽 위(0 < z < 2) */
function expectWall(ex: ReturnType<typeof measure>['ex'], why: string[], ballFirst: boolean, want: number, on: V3, label: string) {
  expect(ex, `${label} ${why.join(' / ')}`).not.toBeNull();
  expect(Math.abs(ex!.distance - want), `${label} ${ex!.distance} vs ${want} ${why.join(' / ')}`).toBeLessThan(1e-9);
  expect(ex!.farther).toBeUndefined();
  const [pb, pw] = ballFirst ? [ex!.a, ex!.b] : [ex!.b, ex!.a];
  expect(d3(pb, on), `${label} 공 위 점`).toBeLessThan(1e-6);
  expect(Math.abs(rhoHole(pw) - (R0 + pw[2]! / 2)), `${label} 벽 위 점`).toBeLessThan(1e-9);
  expect(pw[2]).toBeGreaterThan(0);
  expect(pw[2]).toBeLessThan(2);
  expect(d3(pb, pw)).toBeCloseTo(want, 9);
}

const plate: [string, (w: StepText) => number, P3] = ['plate', (w) => plateWithConeHole(w), [0, 0, 0]];

describe('원뿔 자리 안의 공 — 공–원뿔 벽 받기(376차)', () => {
  it('공(반지름 0.4·0.45 — 어긋난 중심 둘)이 원뿔 입체 안: 공 위 가장 먼 점과 원뿔 벽 위 발 사이 −(ρ′(중심) + r)을 받는다 — 공이 먼저·판이 먼저 두 조립', () => {
    for (const [rad, o, ballFirst] of [
      [0.4, [10.2, 5.1, 1.2], true],
      [0.45, [9.75, 4.9, 0.9], false],
    ] as [number, P3, boolean][]) {
      const want = ballWall(o, rad);
      // 합성 자료: 발은 벽 안(판 두께 안), 공은 판 바닥 위
      expect(want.s).toBeGreaterThan(0.02);
      expect(want.s).toBeLessThan(0.98);
      expect(o[2] - rad).toBeGreaterThan(0);
      const pb: [string, (w: StepText) => number, P3] = ['ball', (w) => ball(w, rad), o];
      const c = assembly(ballFirst ? [pb, plate] : [plate, pb]);
      const { tri, ex, why } = measure(c);
      expect(Math.abs(tri.distance - want.v), `${rad} 삼각형 값 ${tri.distance} vs ${want.v}`).toBeGreaterThan(1e-6);
      expectWall(ex, why, ballFirst, want.v, want.p, `공 ${rad}`);
    }
  });

  it('공에 원기둥이 붙은 부품(총알 — 반지름 0.35·높이 1, 반구 중심 (10.1, 5, 0.8)): 원기둥·윗면의 ρ′도 공 최댓값 밑이라 받는다 — 받기에 바로 준 후보도', () => {
    const o: P3 = [10.1, 5, 0.8];
    const c = assembly([['bullet', (w) => bullet(w, 0.35, 1), o], plate]);
    const want = ballWall(o, 0.35);
    expect(want.s).toBeGreaterThan(0.02);
    expect(want.s).toBeLessThan(0.98);
    const { tri, ex, why } = measure(c);
    expect(Math.abs(tri.distance - want.v), `삼각형 값 ${tri.distance} vs ${want.v}`).toBeGreaterThan(1e-6);
    expectWall(ex, why, true, want.v, want.p, '총알');
    const k = cert(c, want.v);
    expect(k.ok, k.why.join(' / ')).toBe(true);
  });

  it('받지 않는다: 틈과 다른 거리(+0.05)를 받기에 바로 주면 ρ′ 범위와 맞지 않는다(gap)', () => {
    const o: P3 = [10.1, 5, 0.8];
    const c = assembly([['bullet', (w) => bullet(w, 0.35, 1), o], plate]);
    const bad = cert(c, ballWall(o, 0.35).v + 0.05);
    expect(bad.ok, bad.why.join(' / ')).toBe(false);
    expect(
      bad.why.some((w) => /^concave: gap/.test(w)),
      bad.why.join(' / '),
    ).toBe(true);
  });

  it('받지 않는다: 공이 구멍 바닥 아래로 나와 벽 위 발이 판 밖 — 참 최소는 바닥 테두리 원이라 더 작은 ρ′ 틈(틀린 값)을 받지 않는다', () => {
    const o: P3 = [10.15, 5, 0.25];
    const rad = 0.5;
    const w = wall2d(o);
    // 발이 벽 선분 아래 끝 밖(z < 0) — 무한 원뿔까지 거리(− ρ′)는 바닥 테두리 원까지 거리보다 작다
    expect(w.s).toBeLessThan(0);
    const x = rhoHole(o) - R0;
    const line = Math.abs(x * 2 - o[2] * (R1 - R0)) / Math.hypot(R1 - R0, 2);
    const truth = w.d - rad;
    expect(truth - (line - rad)).toBeGreaterThan(0.005);
    const c = assembly([['ball', (wt) => ball(wt, rad), o], plate]);
    const { ex, why } = measure(c);
    expect(ex === null || Math.abs(ex.distance - truth) < 1e-9, `${JSON.stringify(ex)} ${truth} ${why.join(' / ')}`).toBe(true);
  });

  it('반례: 총알을 −x 쪽으로 45° 기울이고 길이 1.6 — 원기둥 윗 끝 원이 공보다 벽에 가깝다: 공–벽 틈을 후보로 줘도 받지 않는다(짝 가르기)', () => {
    const o: P3 = [10.1, 5, 0.8];
    const t = Math.PI / 4;
    const c = assembly([['bullet', (w) => bullet(w, 0.35, 1.6), o, [-Math.sin(t), 0, Math.cos(t)]], plate]);
    const gap = ballWall(o, 0.35).v;
    const k = cert(c, gap);
    expect(k.ok, k.why.join(' / ')).toBe(false);
    expect(
      k.why.some((w) => /^concave: pair/.test(w)),
      k.why.join(' / '),
    ).toBe(true);
    // 참 최소(삼각형 값)는 후보보다 가깝다
    const [bm, hm] = c.scene.meshes as [Mesh3d, Mesh3d];
    expect(closestBetween(partShape(bm), partShape(hm))!.distance).toBeLessThan(gap - 0.1);
  });
});
