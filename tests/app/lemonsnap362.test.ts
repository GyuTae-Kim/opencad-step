/**
 * 362차: 방추형 원환의 레몬 쪽 면(`DEGENERATE_TOROIDAL_SURFACE` select_outer .F. — 361차가 그리기·넓이·질량 속성을 고침)의 앱 쪽 식(합성 자료).
 * 레몬 쪽은 관 중심이 축 너머(−R)인 자오선 원의 ρ ≥ 0 몫 — 관 식 √((ρ + R)² + h²) = r(사과 쪽은 √((ρ − R)² + h²) = r).
 * - 고치기 전: 면 표가 큰 반지름 R만 실어 앱의 면 붙잡기(facesnap torusRoot)·개체 측정(exactdist)·부품 사이 거리 받기(exactbound)가 사과 쪽 관 식으로 풀었다 —
 *   레몬 쪽 면 위 점을 사과 쪽 곡면으로 옮기거나 다듬지 못했고, 점과 면 사이·구멍 안 레몬과 판 사이 거리를 정확한 값으로 내지 못했다.
 * - 고친 뒤: 레몬 쪽 면은 면 표 큰 반지름이 −R(관 중심이 축 너머) — 세 식이 같은 관 식을 부호째 읽어 레몬 쪽 곡면 위에서 푼다(정의역 |v| ≤ acos(R/r)).
 *   면 정보의 큰 반지름은 |R| 그대로, 사과 쪽(select_outer .T.)은 면 표·붙잡기가 그대로
 */
import { describe, expect, it } from 'vitest';
import type { SnapRefineFaceInput } from 'opencad-viewer3d';
import { buildBvh } from 'opencad-viewer3d/bvh';
import { closestBetween, type ClosestShape } from 'opencad-viewer3d/closest';
import type { Mesh3d } from 'opencad-viewer3d/types';
import { stepToSceneDeferred } from '../../src/scene';
import { createDoc } from '../../src/app/doc';
import { toWorld } from '../../src/app/curvesnap';
import { faceDetails } from '../../src/app/faces';
import { pickedClosest, pickedFace, pickedPoint } from '../../src/app/entpick';
import { exactParts, exactPicked, type ExactScene } from '../../src/app/exactdist';
import { analyticHit, refineFaceHit } from '../../src/app/facesnap';
import { cube, plateWithHole, r, StepText, type P3 } from '../stepText';

type V3 = [number, number, number];

const sub = (a: readonly number[], b: readonly number[]): V3 => [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!];
const d3 = (a: readonly number[], b: readonly number[]): number => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);

/**
 * 축 Z·중심 원점 방추형 원환(R < rr) 입체 — 원환 면 넷(위·아래 반 × u 반 바퀴: 적도 원과 자오선 원호로 나뉨, lemon361 cap 꼴을 아래로 이어 붙임).
 * lemon이면 레몬 쪽(select_outer .F. — 적도 반지름 rr − R, 자오선 원 중심이 축 너머 −R), 아니면 사과 쪽(.T. — 적도 반지름 R + rr). 꼭짓점 (0, 0, ±√(rr² − R²))
 */
function spindle(w: StepText, R: number, rr: number, lemon: boolean): number {
  const q = lemon ? rr - R : R + rr;
  const c = lemon ? -R : R;
  const h = Math.sqrt(rr * rr - R * R);
  const E = w.vertex([q, 0, 0]);
  const W = w.vertex([-q, 0, 0]);
  const A = w.vertex([0, 0, h]);
  const B = w.vertex([0, 0, -h]);
  const eq = w.circle([0, 0, 0], q);
  const front = w.edge(E, W, eq);
  const back = w.edge(W, E, eq);
  // 자오선 원호: 적도에서 위 꼭짓점(m)·아래 꼭짓점(n)으로
  const m0 = w.edge(E, A, w.circle([c, 0, 0], rr, [0, -1, 0], [1, 0, 0]));
  const m1 = w.edge(W, A, w.circle([-c, 0, 0], rr, [0, 1, 0], [-1, 0, 0]));
  const n0 = w.edge(E, B, w.circle([c, 0, 0], rr, [0, 1, 0], [1, 0, 0]));
  const n1 = w.edge(W, B, w.circle([-c, 0, 0], rr, [0, -1, 0], [-1, 0, 0]));
  const s = w.add('DEGENERATE_TOROIDAL_SURFACE', `'',#${w.ax2([0, 0, 0])},${r(R)},${r(rr)},${lemon ? '.F.' : '.T.'}`);
  const face = (oes: number[]): number => w.face([w.bound(w.loop(oes))], s);
  return w.solid(
    [
      face([w.oe(front, true), w.oe(m1, true), w.oe(m0, false)]),
      face([w.oe(back, true), w.oe(m0, true), w.oe(m1, false)]),
      face([w.oe(front, false), w.oe(n0, true), w.oe(n1, false)]),
      face([w.oe(back, false), w.oe(n1, true), w.oe(n0, false)]),
    ],
    lemon ? 'lemon' : 'apple',
  );
}

/** 조립(부품 이름, 만들기, 자리 원점, 자리 x축 — z축은 Z) → 장면·면 표·다듬기 자료(그물 차례 = 부품 차례) */
function assembly(parts: [string, (w: StepText) => number, P3, P3?][]) {
  const w = new StepText();
  const ctx = w.context();
  const g = parts.map(([, , o, x]) => w.ax2(o, [0, 0, 1], x ?? [1, 0, 0]));
  const root = w.product('asm', g, ctx, 'SHAPE_REPRESENTATION');
  parts.forEach(([name, make], i) => w.place(root, w.product(name, [make(w)], ctx), g[i]!, `${name}-${i}`));
  const bytes = w.bytes();
  const { scene } = stepToSceneDeferred(bytes);
  const d = createDoc('synth.stp', bytes.length, { scene, ms: 0 } as never);
  const s: ExactScene = { meshes: new Map(scene.meshes.map((m) => [m.id, m])), faces: d.faces, edges: d.edges, surfaces: null };
  const fx = d.faces!;
  const tableOf = (m: Mesh3d) => fx.tables[fx.tableOf.get(m.id)!]!;
  return { scene, fx, s, tableOf, meshOf: (id: string) => scene.meshes.find((m) => m.id === id) };
}

/** 점 p(세계)가 중심 o·축 Z 원환의 레몬 쪽(관 중심 −R)·사과 쪽(관 중심 R) 자오선 원에서 떨어진 거리 */
const tube = (p: readonly number[], o: readonly number[], R: number, rr: number, lemon: boolean): number =>
  Math.abs(Math.hypot(Math.hypot(p[0]! - o[0]!, p[1]! - o[1]!) + (lemon ? R : -R), p[2]! - o[2]!) - rr);

/** 그물 삼각형 t의 세 꼭짓점(세계) */
function corners(m: Mesh3d, t: number): [V3, V3, V3] {
  const I = m.indices!;
  const P = m.positions;
  return [0, 1, 2].map((k) => {
    const q = I[t * 3 + k]! * 3;
    return toWorld(m, P[q]!, P[q + 1]!, P[q + 2]!);
  }) as [V3, V3, V3];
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

describe('방추형 원환 레몬 쪽 면의 앱 쪽 식(362차 — 면 붙잡기·개체 측정·부품 사이 거리 받기)', () => {
  it('면 표: 레몬 쪽 원환 면은 큰 반지름 −R(관 중심이 축 너머), 사과 쪽은 R 그대로 — 면 정보의 큰 반지름·작은 반지름은 둘 다 R·r', () => {
    for (const lemon of [true, false]) {
      const c = assembly([['s', (w) => spindle(w, 1, 3, lemon), [0, 0, 0]]]);
      const m = c.scene.meshes[0]!;
      const t = c.tableOf(m);
      expect(Array.from(t.kinds, (k) => c.fx.kinds[k])).toEqual(['torus', 'torus', 'torus', 'torus']);
      for (let f = 0; f < 4; f++) {
        expect(Array.from(t.params.subarray(f * 8, f * 8 + 2)), `${lemon ? '레몬' : '사과'} 면 ${f}`).toEqual([lemon ? -1 : 1, 3]);
        const fp = faceDetails(m, t, f, c.fx.kinds)!;
        expect([fp.radius, fp.minorRadius]).toEqual([expect.closeTo(1, 12), expect.closeTo(3, 12)]);
      }
    }
  });

  it('면 붙잡기(refineFaceHit): 면 삼각형 위 코어 점을 지나는 축 직선(axisFace)·커서 광선(onFace)이 뚫는 점이 그 쪽 곡면 위(1e-9) — 레몬 쪽·사과 쪽', () => {
    // 면 표 식 하나: 레몬 쪽(큰 반지름 −1, 작은 반지름 3)과 z = 1인 x축 직선 — (ρ + 1)² + 1 = 9 → ρ = √8 − 1
    const X0 = analyticHit('torus', [-1, 3, 0, 0, 1, 0, 0, 0], [5, 0, 1], [-1, 0, 0], [1.8, 0, 1]);
    expect(X0, '레몬 쪽 면 표 식(큰 반지름 −1)').not.toBeNull();
    expect(d3(X0!.X, [Math.sqrt(8) - 1, 0, 1])).toBeLessThan(1e-12);
    for (const lemon of [true, false]) {
      const c = assembly([['s', (w) => spindle(w, 1, 3, lemon), [0, 0, 0]]]);
      const m = c.scene.meshes[0]!;
      const t = c.tableOf(m);
      const meshes = new Map([[m.id, m]]);
      const bad: string[] = [];
      let n = 0;
      // 원환 면 넷의 삼각형을 고르게 50개쯤(면 경계 판정이 그 면 삼각형을 모두 훑어 — 시험 시간)
      const step = Math.max(1, Math.floor(t.triStart[4]! / 50));
      for (let k = 0; k < t.triStart[4]!; k += step) {
        const [A, B, C] = corners(m, k);
        const P: V3 = [(A[0] + B[0] + C[0]) / 3, (A[1] + B[1] + C[1]) / 3, (A[2] + B[2] + C[2]) / 3];
        // 축 위 꼭짓점 둘레(뾰족점)는 빼고
        if (Math.hypot(P[0], P[1]) < 0.3) continue;
        const e1 = sub(B, A);
        const e2 = sub(C, A);
        const nt: V3 = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
        const l = Math.hypot(...nt);
        const N: V3 = [nt[0] / l, nt[1] / l, nt[2] / l];
        const O: V3 = [P[0] + 4 * N[0], P[1] + 4 * N[1], P[2] + 4 * N[2]];
        const D: V3 = [-N[0], -N[1], -N[2]];
        for (const kind of ['axisFace', 'onFace'] as const) {
          const input: SnapRefineFaceInput = { kind, point: P, face: { id: m.id, index: k, normal: N }, line: { origin: O, dir: D }, first: kind === 'axisFace' ? O : null, ray: { origin: O, dir: D } };
          const X = refineFaceHit(input, meshes, c.fx);
          n++;
          const off = X ? tube(X, [0, 0, 0], 1, 3, lemon) : NaN;
          if (!X || !(off < 1e-9) || !(d3(X, P) < 0.5)) bad.push(`${lemon ? '레몬' : '사과'} 삼각형 ${k} ${kind}: ${X ? `곡면에서 ${off} · 코어 점에서 ${d3(X, P)}` : 'null'}`);
        }
      }
      expect(n).toBeGreaterThan(40);
      expect(bad.slice(0, 6), `${bad.length}개`).toEqual([]);
    }
  });

  it('개체 측정(exactPicked): 점과 레몬 쪽 면 사이 최소 거리가 레몬 관 식 √((ρ + R)² + h²) − r(1e-9), 발은 레몬 쪽 곡면 위 — 삼각형 값(≈)보다 작다', () => {
    const pts: P3[] = [
      [0, 2.3, 0.8],
      [1.2, 1.2, 2.2],
      [-1.4, 0.9, -1.6],
    ];
    const c = assembly([['lemon', (w) => spindle(w, 1, 3, true), [0, 0, 0]], ...pts.map((p, i): [string, (w: StepText) => number, P3] => [`dot${i}`, (w) => cube(w, 0.05).solid, p])]);
    const m = c.scene.meshes[0]!;
    const t = c.tableOf(m);
    pts.forEach((P, i) => {
      // P에 가장 가까운 꼭짓점이 든 면
      let f = 0;
      let best = Infinity;
      for (let g = 0; g < 4; g++)
        for (let k = t.triStart[g]!; k < t.triStart[g + 1]!; k++)
          for (const v of corners(m, k))
            if (d3(v, P) < best) {
              best = d3(v, P);
              f = g;
            }
      const a = pickedPoint(c.scene.meshes[i + 1]!.id, [P[0], P[1], P[2]], '점');
      const b = pickedFace(faceDetails(m, t, f, c.fx.kinds)!, [0, 0, 0]);
      const tri = pickedClosest(a, b, c.meshOf)!;
      const want = Math.hypot(Math.hypot(P[0], P[1]) + 1, P[2]) - 3;
      expect(tri.distance - want, `점 ${P} 삼각형 값`).toBeGreaterThan(1e-4);
      const ex = exactPicked(a, b, tri, c.s, 30, 1000);
      expect(ex, `점 ${P}`).not.toBeNull();
      expect(Math.abs(ex!.distance - want), `점 ${P}`).toBeLessThan(1e-9);
      const foot = d3(ex!.a, P) > d3(ex!.b, P) ? ex!.a : ex!.b;
      expect(tube(foot, [0, 0, 0], 1, 3, true), `점 ${P} 발`).toBeLessThan(1e-9);
    });
  });

  it('부품 사이 최소 거리(exactParts — 오목한 자리 받기): 판 구멍(반지름 2) 안 레몬 입체(R 1, r 2.5 — 적도 반지름 1.5)는 0.5, 삼각형 값은 그보다 작다', () => {
    const x17: P3 = [Math.cos((17 * Math.PI) / 180), Math.sin((17 * Math.PI) / 180), 0];
    const c = assembly([
      ['plate', (w) => plateWithHole(w), [0, 0, 0]],
      ['lemon', (w) => spindle(w, 1, 2.5, true), [10, 5, 1], x17],
    ]);
    const [plate, lemon] = c.scene.meshes as [Mesh3d, Mesh3d];
    const tri = closestBetween(partShape(plate), partShape(lemon))!;
    expect(tri.distance).toBeLessThan(0.5 - 1e-4);
    const why: string[] = [];
    const ex = exactParts(plate.id, lemon.id, tri, c.s, 30, 1000, (w) => why.push(w), 2000);
    expect(ex, why.join(' / ')).not.toBeNull();
    expect(Math.abs(ex!.distance - 0.5), why.join(' / ')).toBeLessThan(1e-9);
  });
});
