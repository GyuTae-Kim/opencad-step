/**
 * 363차: 개체 측정 「부품 사이 최소 거리」 — 구 소켓 안의 공(볼록 구면 부품이 다른 부품의 오목 구면 자리 안에 든 짝, 합성 자료).
 * 현이 곡면 안쪽으로 들어가 삼각형 값이 참값보다 작고, 다듬은 정류점(공 위 c + r·u, 소켓 위 C + R·u — u는 소켓 중심 C에서 공 중심 c 쪽)은 그보다 멀다.
 * - 고치기 전: 오목한 자리 받기(exactbound certifySteps)가 바깥쪽 면을 원기둥·원뿔·원환만 받아(축 둘레 거리) 구 소켓은 늘 「≈」 삼각형 값이었다
 * - 고친 뒤: 소켓 중심까지 거리로 가른다 — 공 전체가 소켓 구 안(중심 거리 + r < R)이고 다듬은 거리가 R − (중심 거리 + r)이며 나머지 면 짝이 갈리면 받는다
 * - 받지 않는 것: 소켓이 반구로 잘려 답 점(C + R·u)이 잘린 쪽(다듬기가 면 밖으로 버림), 같은 부품의 다른 면(기운 원기둥)이 테두리에 더 가까움(짝 가르기 실패)
 */
import { describe, expect, it } from 'vitest';
import { buildBvh } from 'opencad-viewer3d/bvh';
import { closestBetween, type ClosestShape } from 'opencad-viewer3d/closest';
import type { Mesh3d } from 'opencad-viewer3d/types';
import { stepToSceneDeferred, type StepOptions } from '../../src/scene';
import { createDoc } from '../../src/app/doc';
import { toWorld } from '../../src/app/curvesnap';
import { certifySteps, drain, rho, segRho } from '../../src/app/exactbound';
import { exactParts, type ExactScene } from '../../src/app/exactdist';
import { r, StepText, type P3 } from '../stepText';

type V3 = [number, number, number];

const d3 = (a: readonly number[], b: readonly number[]): number => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);

/** 원점 중심 반지름 rad 구면(STEP 곡면 번호) */
const sph = (w: StepText, rad: number): number => w.add('SPHERICAL_SURFACE', `'',#${w.ax2([0, 0, 0])},${r(rad)}`);

/**
 * 원점 중심 반지름 rad 구를 적도 원으로 나눈 위·아래 반구 면 둘(볼록 — 바깥 법선, concave면 오목 — 면 법선이 중심 쪽 same_sense .F.).
 * 구 면 삼각형은 넓이에 따라 늘어(반지름 12·10 구 둘에 2만 개 넘게 — 같은 중심 공과의 최소 거리 훑기가 2초 가까이) 시험의 구는 반지름 6 이하로 짓는다
 */
function halves(w: StepText, rad: number, concave = false): number[] {
  const V = w.vertex([rad, 0, 0]);
  const C = w.edge(V, V, w.circle([0, 0, 0], rad));
  const s = sph(w, rad);
  return [w.face([w.bound(w.loop([w.oe(C, !concave)]))], s, !concave), w.face([w.bound(w.loop([w.oe(C, concave)]))], s, !concave)];
}

/** 원점 중심 반지름 rad 공 */
const ball = (w: StepText, rad: number): number => w.solid(halves(w, rad), 'ball');

/** 속 빈 구 껍질(원점 중심, 바깥 반지름 ro·안 반지름 ri): 바깥 구면(볼록)과 안 구면(오목 — 온 구 소켓) */
const shell = (w: StepText, ro: number, ri: number): number => w.solid([...halves(w, ro), ...halves(w, ri, true)], 'shell');

/** 반구 컵(원점 중심, 안 반지름 ri·바깥 반지름 ro, z ≤ 0 — 위가 열린 소켓): 테두리 고리 평면(z = 0), 바깥 아래 반구(볼록), 안 아래 반구(오목 — 소켓) */
function cup(w: StepText, ri: number, ro: number): number {
  const Vi = w.vertex([ri, 0, 0]);
  const Vo = w.vertex([ro, 0, 0]);
  const Ci = w.edge(Vi, Vi, w.circle([0, 0, 0], ri));
  const Co = w.edge(Vo, Vo, w.circle([0, 0, 0], ro));
  return w.solid(
    [
      // 테두리(법선 +Z): 바깥 원은 위에서 반시계, 구멍(안 원)은 거꾸로
      w.face([w.bound(w.loop([w.oe(Co, true)])), w.bound(w.loop([w.oe(Ci, false)]), false)], w.plane([0, 0, 0])),
      // 바깥 아래 반구(바깥 법선 — 위에서 시계로 돌면 아래쪽이 면)
      w.face([w.bound(w.loop([w.oe(Co, false)]))], sph(w, ro)),
      // 안 아래 반구(면 법선이 중심 쪽)
      w.face([w.bound(w.loop([w.oe(Ci, true)]))], sph(w, ri), false),
    ],
    'cup',
  );
}

/** 총알 꼴(원점 중심 반지름 rad 아래 반구 + 높이 h 원기둥 + 윗면) — 공 구면과 공의 구 밖으로 나가는 다른 면이 한 부품 */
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

/**
 * 조립: 부품(이름, 만들기, 자리 원점, 자리 z축) → 장면·면 표·다듬기 자료(그물 차례 = 부품 차례).
 * 시험 시간: 현 높이를 성기게(기본 — 부품 크기의 0.01배, 앱은 0.001배). 같은 중심 구 둘은 삼각형 짝이 모두 거의 같은 거리라 최소 거리 훑기가
 * 줄지 않아(구 면 삼각형 2만 개 남짓에 2초 가까이) 절대 현 높이(opts.chordTolerance)로 더 성기게 준다. 받기 식은 처짐(곡면·모서리)을 그물에서 재므로 성긴 그물에도 같은 판정이다
 */
function assembly(parts: [string, (w: StepText) => number, P3, P3?][], opts: StepOptions = { tolerance: 0.01 }) {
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
  const { scene } = stepToSceneDeferred(bytes, opts);
  const d = createDoc('synth.stp', bytes.length, { scene, ms: 0 } as never);
  const s: ExactScene = { meshes: new Map(scene.meshes.map((m) => [m.id, m])), faces: d.faces, edges: d.edges, surfaces: null };
  return { scene, s, fx: d.faces! };
}

/** 부품 통째 삼각형 모양(코어 closestPoints와 같은 계산 — exactbound 시험과 같다) */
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

/** 그물 m의 구 면 가운데 반지름 rad인 첫 면의 번호 */
function sphereFace(c: ReturnType<typeof assembly>, m: Mesh3d, rad: number): number {
  const t = c.fx.tables[c.fx.tableOf.get(m.id)!]!;
  const f = Array.from(t.kinds).findIndex((k, i) => c.fx.kinds[k] === 'sphere' && Math.abs(t.params[i * 8]! - rad) < 1e-9);
  expect(f, `반지름 ${rad} 구 면`).toBeGreaterThanOrEqual(0);
  return f;
}

/** 그물 m 면 f의 꼭짓점(세계) z 범위 */
function zRange(c: ReturnType<typeof assembly>, m: Mesh3d, f: number): [number, number] {
  const t = c.fx.tables[c.fx.tableOf.get(m.id)!]!;
  const I = m.indices!;
  const P = m.positions;
  let lo = Infinity;
  let hi = -Infinity;
  for (let k = t.triStart[f]! * 3; k < t.triStart[f + 1]! * 3; k++) {
    const z = toWorld(m, P[I[k]! * 3]!, P[I[k]! * 3 + 1]!, P[I[k]! * 3 + 2]!)[2];
    lo = Math.min(lo, z);
    hi = Math.max(hi, z);
  }
  return [lo, hi];
}

/** 공–소켓 받기 후보(총알의 반구 면 안쪽, 컵의 오목 반구 면 바깥쪽)를 받기에 바로 준 답(추적 글 why) */
function certify(c: ReturnType<typeof assembly>, distance: number) {
  const [cm, bm] = c.scene.meshes as [Mesh3d, Mesh3d];
  const why: string[] = [];
  const cand = { inner: { mesh: bm, face: sphereFace(c, bm, 3) }, outer: { mesh: cm, face: sphereFace(c, cm, 5) }, distance };
  return { ok: drain(certifySteps(cand, c.fx, c.s.edges, 30, Infinity, (w) => why.push(w), () => 0)), why };
}

describe('구 소켓 안의 공 — 부품 사이 최소 거리의 오목한 자리 받기(363차)', () => {
  it('점 잣대(축 없음): ρ는 그 점까지 거리, 선분과는 점–선분 거리 — 축 잣대는 그대로', () => {
    const C = { o: [1, 2, 3] as V3, a: null };
    expect(rho(C, [4, 6, 3])).toBeCloseTo(5, 12);
    expect(segRho(C, [1, 2, 5], [1, 7, 5])).toBeCloseTo(2, 12);
    expect(segRho(C, [4, 2, 3], [9, 2, 3])).toBeCloseTo(3, 12);
    const H = { o: [0, 0, 0] as V3, a: [0, 0, 1] as V3 };
    expect(rho(H, [3, 4, 7])).toBeCloseTo(5, 12);
  });

  // 어긋난 중심은 X축 쪽: 답 방향에 공·소켓 적도 꼭짓점이 함께 놓여 그 옆 소켓 삼각형(곡면 안쪽)이 더 가깝다 — 삼각형 값 < 참값이라 받기 길을 지난다
  // (아무 방향이면 공 쪽 현이 더 깊이 들어가 삼각형 값이 참값보다 클 수 있다 — 그때는 다듬기가 더 가까운 정류점이라 받기 없이 받는다)
  it('속 빈 구 껍질(안 반지름 5 — 온 구 소켓) 안의 공(반지름 2): 같은 중심은 3, 어긋난 중심(0.8, 0, 0)은 5 − 0.8 − 2 — 삼각형 값은 그보다 작고, 두 점은 소켓 중심에서 공 중심 쪽 같은 방향', () => {
    for (const d of [
      [0, 0, 0],
      [0.8, 0, 0],
    ] as P3[]) {
      const c = assembly(
        [
          ['shell', (w) => shell(w, 6, 5), [0, 0, 0]],
          ['ball', (w) => ball(w, 2), d],
        ],
        { chordTolerance: 0.1 },
      );
      // 합성 자료: 껍질의 반구 넷은 위·아래로 하나씩 그려졌다
      const sm = c.scene.meshes[0]!;
      const t = c.fx.tables[c.fx.tableOf.get(sm.id)!]!;
      const sides = [0, 1, 2, 3].map((f) => {
        const [lo, hi] = zRange(c, sm, f);
        return `${t.params[f * 8]} ${lo > -1e-6 ? '위' : hi < 1e-6 ? '아래' : '둘 다'}`;
      });
      expect(sides.sort()).toEqual(['5 아래', '5 위', '6 아래', '6 위']);
      const e = Math.hypot(...d);
      const want = 5 - e - 2;
      const { tri, ex, why } = measure(c);
      expect(tri.distance, `${d} 삼각형 값`).toBeLessThan(want - 1e-4);
      expect(ex, `${d} ${why.join(' / ')}`).not.toBeNull();
      expect(Math.abs(ex!.distance - want), `${d} ${why.join(' / ')}`).toBeLessThan(1e-9);
      expect(ex!.farther).toBeUndefined();
      // 공 위 점(중심 d에서 2)과 소켓 위 점(원점에서 5)
      const [pb, ps] = Math.hypot(...ex!.a) < Math.hypot(...ex!.b) ? [ex!.a, ex!.b] : [ex!.b, ex!.a];
      expect(d3(pb, d)).toBeCloseTo(2, 9);
      expect(Math.hypot(...ps)).toBeCloseTo(5, 9);
      if (e > 0) expect(d3(ps, [(d[0] / e) * 5, (d[1] / e) * 5, (d[2] / e) * 5]), `${d} 소켓 위 점`).toBeLessThan(1e-5);
    }
  });

  it('반구 컵(안 반지름 5 — 위가 열린 소켓) 안의 공(반지름 3): 아래로 어긋난 공은 5 − |d| − 3을 받고, 위로 어긋나 답 점이 잘린 위 반구면 받지 않는다(참 최소는 테두리 안 원)', () => {
    const down: P3 = [0.4, -0.3, -0.9];
    const c = assembly([
      ['cup', (w) => cup(w, 5, 6), [0, 0, 0]],
      ['ball', (w) => ball(w, 3), down],
    ]);
    const cm = c.scene.meshes[0]!;
    // 합성 자료: 두 반구 면은 아래쪽(z ≤ 0)으로 그려졌다
    for (const rad of [5, 6]) expect(zRange(c, cm, sphereFace(c, cm, rad))[1], `반지름 ${rad} 반구`).toBeLessThan(1e-6);
    const e = Math.hypot(...down);
    const m = measure(c);
    expect(m.tri.distance).toBeLessThan(5 - e - 3);
    expect(m.ex, m.why.join(' / ')).not.toBeNull();
    expect(Math.abs(m.ex!.distance - (5 - e - 3)), m.why.join(' / ')).toBeLessThan(1e-9);
    // 위로 0.9: 소켓 구의 답 점(0, 0, 5)은 잘린 위 반구 — 참 최소는 테두리 안 원(반지름 5, z = 0)까지 √(25 + 0.81) − 3 ≈ 2.08(받으면 틀린 1.1)
    const up = measure(
      assembly([
        ['cup', (w) => cup(w, 5, 6), [0, 0, 0]],
        ['ball', (w) => ball(w, 3), [0, 0, 0.9]],
      ]),
    );
    expect(up.tri.distance).toBeGreaterThan(1.9);
    expect(up.ex, up.why.join(' / ')).toBeNull();
  });

  it('공에 원기둥이 붙은 부품(총알 꼴 — 반지름 3·높이 4, 반구 중심 (0.3, 0.2, −1.5)): 원기둥·윗면이 공의 구 밖(컵 위로)으로 나가도 짝 하한으로 갈려 5 − |c| − 3을 받는다', () => {
    const o: P3 = [0.3, 0.2, -1.5];
    const c = assembly([
      ['cup', (w) => cup(w, 5, 6), [0, 0, 0]],
      ['bullet', (w) => bullet(w, 3, 4), o],
    ]);
    const want = 5 - Math.hypot(...o) - 3;
    const m = measure(c);
    expect(m.tri.distance).toBeLessThan(want - 1e-4);
    expect(m.ex, m.why.join(' / ')).not.toBeNull();
    expect(Math.abs(m.ex!.distance - want), m.why.join(' / ')).toBeLessThan(1e-9);
    // 받기에 바로 준 후보도 받는다(아래 반례와 견줌)
    const k = certify(c, want);
    expect(k.ok, k.why.join(' / ')).toBe(true);
  });

  it('반례: 같은 총알을 33° 기울이면 원기둥 옆면이 테두리 안 원에 0.3보다 가깝게 다가간다 — 공–소켓 정류점(틈 그대로)을 후보로 줘도 받지 않는다', () => {
    const o: P3 = [0.3, 0.2, -1.5];
    const gap = 5 - Math.hypot(...o) - 3;
    const t = (33 * Math.PI) / 180;
    const c = assembly([
      ['cup', (w) => cup(w, 5, 6), [0, 0, 0]],
      ['bullet', (w) => bullet(w, 3, 4), o, [Math.sin(t), 0, Math.cos(t)]],
    ]);
    const k = certify(c, gap);
    expect(k.ok, k.why.join(' / ')).toBe(false);
    expect(k.why.some((w) => /^concave: pair/.test(w)), k.why.join(' / ')).toBe(true);
    // 참 최소(삼각형 값)는 후보보다 가깝다
    const [cm, bm] = c.scene.meshes as [Mesh3d, Mesh3d];
    expect(closestBetween(partShape(cm), partShape(bm))!.distance).toBeLessThan(gap - 0.1);
  });
});
