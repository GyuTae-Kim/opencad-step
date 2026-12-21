/**
 * 361차: 방추형 원환의 안쪽 레몬 쪽 면 — `DEGENERATE_TOROIDAL_SURFACE`의 `select_outer` 거짓(합성 자료).
 * ISO 10303-42(4.5.64): select_outer 참이면 바깥 사과 쪽(−φ ≤ v ≤ φ), 거짓이면 안쪽 레몬 쪽(φ ≤ v ≤ 2π − φ, r·cos φ = −R)이고,
 * 레몬 쪽 법선은 둘러싼 부피 밖으로(원환의 N 식 그대로 — ∂σ/∂u × ∂σ/∂v와 반대).
 * - 고치기 전: 해석기가 select_outer를 읽지 않아 레몬 쪽 면도 68차의 사과 쪽 정의역(|v| < φ)으로 되짚었다 — 면 안쪽 점이 사과 쪽 곡면(축에서 R + r까지)에
 *   놓여 레몬 대신 사과 꼴을 그렸고 넓이·부피도 사과 쪽 값이었다.
 * - 고친 뒤: 레몬 쪽 정의역(안에서는 v를 거꾸로 세어 ∂u×∂v가 ISO 법선과 같은 쪽)·꼭짓점 극점 — 정점은 모두 축 너머 중심(−R)의 자오선 원 위,
 *   넓이·부피·곡면 적분 질량 속성이 레몬 값. 사과 쪽(.T.)은 TOROIDAL_SURFACE와 같은 삼각형 그대로
 * 528차: 큰 반지름이 음수이고 |R| < r인 TOROIDAL_SURFACE(실제 파일 — 경첩 두 파일 7면, 꼭짓점이 모두 레몬 쪽 위)는 같은 레몬 쪽이다
 * (σ(u, v)가 레몬 쪽 매개화(u + π, v + π) — 점 · 법선이 같다, OCCT StepToGeom도 |R|로 읽음). 고치기 전에는 408차대로 읽지 못한 곡면이라 면이 빠졌다
 */
import { describe, expect, it } from 'vitest';
import type { Mesh3d } from 'opencad-viewer3d/types';
import { meshVolume, stepToScene, watertightness, type StepMeta } from '../src/index';
import { PROPS_BREP } from '../src/massprops';
import { TorusSurface } from '../src/surfaces';
import { itemQuality } from '../scripts/sweep/metrics';
import { r, StepText, type P3 } from './stepText';

const F = { o: [0, 0, 0] as P3, x: [1, 0, 0] as P3, y: [0, 1, 0] as P3, z: [0, 0, 1] as P3 };
const TWO_PI = 2 * Math.PI;

/**
 * 축 Z·중심 원점 방추형 원환(R < rr)의 위쪽 반 입체 — 적도 원(z = 0)에서 축 위 꼭짓점(0, 0, √(rr² − R²))까지 원환 면 둘(u 반 바퀴씩 — 자오선 원호 둘이
 * 꼭짓점에서 만난다)과 적도 원의 밑 평면(curved-face-gaps 68차 spindleCap 꼴). lemon이면 레몬 쪽(적도 반지름 rr − R — 자오선 원 중심이 축 너머 −R),
 * 아니면 사과 쪽(적도 반지름 R + rr). surf는 곡면 개체 글(축 틀 번호를 받아)
 */
function cap(R: number, rr: number, lemon: boolean, surf: (w: StepText, ax: number) => number): Uint8Array {
  const w = new StepText();
  const q = lemon ? rr - R : R + rr;
  const c = lemon ? -R : R;
  const E = w.vertex([q, 0, 0]);
  const W = w.vertex([-q, 0, 0]);
  const A = w.vertex([0, 0, Math.sqrt(rr * rr - R * R)]);
  const eq = w.circle([0, 0, 0], q);
  const front = w.edge(E, W, eq);
  const back = w.edge(W, E, eq);
  const m0 = w.edge(E, A, w.circle([c, 0, 0], rr, [0, -1, 0], [1, 0, 0]));
  const m1 = w.edge(W, A, w.circle([-c, 0, 0], rr, [0, 1, 0], [-1, 0, 0]));
  const s = surf(w, w.ax2([0, 0, 0]));
  const f0 = w.face([w.bound(w.loop([w.oe(front, true), w.oe(m1, true), w.oe(m0, false)]))], s);
  const f1 = w.face([w.bound(w.loop([w.oe(back, true), w.oe(m0, true), w.oe(m1, false)]))], s);
  const bottom = w.face([w.bound(w.loop([w.oe(back, false), w.oe(front, false)]))], w.plane([0, 0, 0]), false);
  w.product(lemon ? 'lemon' : 'apple', [w.solid([f0, f1, bottom])], w.context());
  return w.bytes();
}

const degenerate =
  (R: number, rr: number, outer: boolean) =>
  (w: StepText, ax: number): number =>
    w.add('DEGENERATE_TOROIDAL_SURFACE', `'',#${ax},${r(R)},${r(rr)},${outer ? '.T.' : '.F.'}`);
const toroidal =
  (R: number, rr: number) =>
  (w: StepText, ax: number): number =>
    w.add('TOROIDAL_SURFACE', `'',#${ax},${r(R)},${r(rr)}`);

/** 점이 어느 쪽 곡면 위인지 — 축에서의 거리 ρ·높이 z로 레몬 자오선 원(중심 −R)·사과 자오선 원(중심 R)까지 거리(꼭짓점은 둘 다) */
function side(p: readonly number[], R: number, rr: number, tol: number): 'lemon' | 'apple' | 'both' | 'off' {
  const rho = Math.hypot(p[0]!, p[1]!);
  const lemon = Math.abs(Math.hypot(rho + R, p[2]!) - rr) <= tol;
  const apple = Math.abs(Math.hypot(rho - R, p[2]!) - rr) <= tol;
  return lemon && apple ? 'both' : lemon ? 'lemon' : apple ? 'apple' : 'off';
}

/** 밑 평면 밖(z > 0) 정점의 쪽 셈과 축에서 가장 먼 거리 */
function sides(m: Mesh3d, R: number, rr: number): { lemon: number; apple: number; both: number; off: number; maxRho: number } {
  const out = { lemon: 0, apple: 0, both: 0, off: 0, maxRho: 0 };
  const P = m.positions;
  for (let i = 0; i < P.length; i += 3) {
    if (!(P[i + 2]! > 1e-6)) continue;
    out[side([P[i]!, P[i + 1]!, P[i + 2]!], R, rr, 1e-5 * rr)]++;
    out.maxRho = Math.max(out.maxRho, Math.hypot(P[i]!, P[i + 1]!));
  }
  return out;
}

/** 감은 방향(삼각형 면 법선)과 정점 법선 셋의 합이 반대인 삼각형 수 */
function windingAgainstNormals(m: Mesh3d): number {
  const P = m.positions;
  const N = m.normals!;
  const I = m.indices!;
  const k = N.length / (P.length / 3);
  let bad = 0;
  for (let t = 0; t < I.length; t += 3) {
    const [a, b, c] = [I[t]!, I[t + 1]!, I[t + 2]!];
    const ux = P[b * 3]! - P[a * 3]!, uy = P[b * 3 + 1]! - P[a * 3 + 1]!, uz = P[b * 3 + 2]! - P[a * 3 + 2]!;
    const wx = P[c * 3]! - P[a * 3]!, wy = P[c * 3 + 1]! - P[a * 3 + 1]!, wz = P[c * 3 + 2]! - P[a * 3 + 2]!;
    const g = [uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx];
    let d = 0;
    for (const v of [a, b, c]) for (let j = 0; j < 3; j++) d += g[j]! * N[v * k + j]!;
    if (!(d > 0)) bad++;
  }
  return bad;
}

describe('방추형 원환의 레몬 쪽 면(361차 — select_outer 거짓)', () => {
  it('곡면: select_outer 거짓이면 레몬 쪽(φ ≤ v ≤ 2π − φ)이 정의역 — 점은 축 너머 중심(−R)의 자오선 원 위, 되짚기 왕복, 법선은 ∂u×∂v 쪽이고 축에서 밖으로', () => {
    const s = new TorusSurface(F, 1, 3, false);
    const vp = Math.acos(-1 / 3);
    expect([s.v0, s.v1, s.periodV, s.periodU]).toEqual([vp, TWO_PI - vp, 0, TWO_PI]);
    expect(s.poles).toEqual([
      { fixed: 1, value: vp },
      { fixed: 1, value: TWO_PI - vp },
    ]);
    const apexZ = [0, 1].map((k) => s.polePoint(k));
    for (const q of apexZ) expect(Math.hypot(q[0], q[1])).toBeLessThan(1e-12);
    expect(apexZ.map((q) => q[2]).sort((a, b) => a - b)).toEqual([expect.closeTo(-Math.sqrt(8), 12), expect.closeTo(Math.sqrt(8), 12)]);
    for (const [u, v] of [
      [0.3, vp + 0.2],
      [2, Math.PI],
      [4.1, 4],
      [5.9, TWO_PI - vp - 1e-3],
    ] as const) {
      const p = s.point(u, v);
      expect(side(p, 1, 3, 1e-12), `(${u}, ${v})`).toBe('lemon');
      expect(Math.hypot(p[0], p[1])).toBeLessThanOrEqual(2 + 1e-12);
      const [pu, pv] = s.project(p);
      expect(pu).toBeCloseTo(u, 9);
      expect(pv).toBeCloseTo(v, 9);
      const [, du, dv] = s.derivs(u, v);
      const n = s.normal(u, v);
      const x = [du[1] * dv[2] - du[2] * dv[1], du[2] * dv[0] - du[0] * dv[2], du[0] * dv[1] - du[1] * dv[0]];
      expect(n[0] * x[0]! + n[1] * x[1]! + n[2] * x[2]!).toBeGreaterThan(0);
      // 둘러싼 부피(레몬) 밖으로: 축에서 점 쪽 성분이 양수(적도에서는 축에서 곧바로 밖)
      expect(n[0] * p[0] + n[1] * p[1]).toBeGreaterThan(0);
    }
    // 사과 쪽(기본·참)과 보통 원환(R ≥ r — 거짓이어도 방추형이 아님)은 그대로
    const apple = new TorusSurface(F, 1, 3, true);
    expect([apple.v0, apple.v1, apple.periodV]).toEqual([-vp, vp, 0]);
    const plain = new TorusSurface(F, 5, 1.5, false);
    expect([plain.v0, plain.v1, plain.periodV, plain.poles.length]).toEqual([0, TWO_PI, TWO_PI, 0]);
  });

  // 덜 뾰족한 꼴과 68차 표본 꼴(R 0.2536 < r 4.5 — 레몬 적도 4.246·사과 적도 4.754로 가까움)
  for (const [R, rr] of [
    [1, 3],
    [0.253575080342705, 4.5],
  ] as const)
    it(`레몬 쪽 반 입체(R ${R}, r ${rr}): 정점이 모두 레몬 쪽 곡면 위, 닫혀 접힘 없이 넓이·부피·곡면 적분 질량 속성이 레몬 값`, () => {
      const sc = stepToScene(cap(R, rr, true, degenerate(R, rr, false)));
      const meta = sc.meta as unknown as StepMeta;
      expect(meta.stats.failedFaces).toBe(0);
      expect(sc.warnings).toEqual([]);
      expect(sc.meshes).toHaveLength(1);
      const m = sc.meshes[0]!;
      const c = sides(m, R, rr);
      // 그린 정점이 어느 쪽 곡면 위인지(고치기 전: 안쪽 점이 사과 쪽 — 축에서 R + r까지)
      expect({ apple: c.apple, off: c.off }).toEqual({ apple: 0, off: 0 });
      expect(c.lemon + c.both).toBeGreaterThan(20);
      expect(c.maxRho).toBeLessThanOrEqual((rr - R) * (1 + 1e-6));
      expect(m.closed).toBe(true);
      const wt = watertightness(m.positions, m.indices);
      expect(wt.open + wt.bad).toBe(0);
      expect(itemQuality(m).folded).toBe(0);
      expect(windingAgainstNormals(m)).toBe(0);
      // 원환 면 하나(u 반 바퀴): π·r·(r·sin α − R·α)(α = acos(R/r) — 레몬 반각), 부피: π∫ρ² dz(ρ = r·cos w − R, z = r·sin w, w 0 → α)
      const al = Math.acos(R / rr);
      const half = Math.PI * rr * (rr * Math.sin(al) - R * al);
      let vol = 0;
      const n = 4000;
      for (let i = 0; i < n; i++) {
        const w = ((i + 0.5) / n) * al;
        const rho = rr * Math.cos(w) - R;
        vol += rho * rho * rr * Math.cos(w) * (al / n);
      }
      vol *= Math.PI;
      expect(Math.abs(meshVolume(m.positions, m.indices) / vol - 1)).toBeLessThan(0.01);
      const t = meta.faceTables![0]!;
      expect(t.stepIds).toHaveLength(3);
      for (const i of [0, 1]) expect(Math.abs(t.area![i]! / half - 1)).toBeLessThan(1e-3);
      expect(t.props![14]).toBe(PROPS_BREP);
      expect(Math.abs(t.props![0]! / vol - 1)).toBeLessThan(1e-6);
    });

  it('사과 쪽(select_outer 참)은 TOROIDAL_SURFACE와 같은 삼각형 그대로(68차 정의역) — 정점이 모두 사과 쪽 곡면 위', () => {
    const [R, rr] = [1, 3];
    const a = stepToScene(cap(R, rr, false, degenerate(R, rr, true)));
    const b = stepToScene(cap(R, rr, false, toroidal(R, rr)));
    expect(a.warnings).toEqual([]);
    const ma = a.meshes[0]!;
    const mb = b.meshes[0]!;
    expect(Array.from(ma.positions)).toEqual(Array.from(mb.positions));
    expect(Array.from(ma.indices!)).toEqual(Array.from(mb.indices!));
    const c = sides(ma, R, rr);
    expect({ lemon: c.lemon, off: c.off }).toEqual({ lemon: 0, off: 0 });
    const vp = Math.acos(-R / rr);
    const t = (a.meta as unknown as StepMeta).faceTables![0]!;
    for (const i of [0, 1]) expect(Math.abs(t.area![i]! / (Math.PI * rr * (R * vp + rr * Math.sin(vp))) - 1)).toBeLessThan(1e-3);
  });
});

describe('큰 반지름이 음수인 TOROIDAL_SURFACE(528차 — |R| < r면 레몬 쪽)', () => {
  // 덜 뾰족한 꼴과 실제 파일 꼴(R −0.388 · r 3.6, R −10.71 · r 12.54)
  for (const [R, rr] of [
    [1, 3],
    [0.388, 3.6],
    [10.7111478093673, 12.5419962659864],
  ] as const)
    it(`R −${R} · r ${rr}: DEGENERATE_TOROIDAL_SURFACE(R, r, .F.)와 같은 레몬 쪽 삼각형 · 면 표, 빠진 면 · 경고 0`, () => {
      const neg = stepToScene(cap(R, rr, true, toroidal(-R, rr)));
      const deg = stepToScene(cap(R, rr, true, degenerate(R, rr, false)));
      const meta = neg.meta as unknown as StepMeta;
      // 고치기 전: 원환 면 둘이 「곡면 TOROIDAL_SURFACE을(를) 읽지 못함」으로 빠져 밑 평면만
      expect(meta.stats.failedFaces).toBe(0);
      expect(neg.warnings).toEqual([]);
      const m = neg.meshes[0]!;
      const d = deg.meshes[0]!;
      expect(Array.from(m.positions)).toEqual(Array.from(d.positions));
      expect(Array.from(m.indices!)).toEqual(Array.from(d.indices!));
      expect(m.closed).toBe(true);
      const c = sides(m, R, rr);
      expect({ apple: c.apple, off: c.off }).toEqual({ apple: 0, off: 0 });
      expect(windingAgainstNormals(m)).toBe(0);
      const t = meta.faceTables![0]!;
      const td = (deg.meta as unknown as StepMeta).faceTables![0]!;
      expect(Array.from(t.area!)).toEqual(Array.from(td.area!));
      expect(Array.from(t.params!)).toEqual(Array.from(td.params!));
      expect(t.props![14]).toBe(PROPS_BREP);
      expect(Array.from(t.props!)).toEqual(Array.from(td.props!));
    });

  it('|R| ≥ r인 음수 큰 반지름 · 음수 작은 반지름 · DEGENERATE의 음수 큰 반지름은 그대로 읽지 못한 곡면(408차)', () => {
    for (const surf of [toroidal(-3, 3), toroidal(-5, 1.5), (w: StepText, ax: number) => w.add('TOROIDAL_SURFACE', `'',#${ax},${r(1)},${r(-3)}`), degenerate(-1, 3, false)]) {
      const sc = stepToScene(cap(1, 3, true, surf));
      expect((sc.meta as unknown as StepMeta).stats.failedFaces).toBe(2);
      expect((sc.warnings ?? []).join('\n')).toMatch(/곡면 (DEGENERATE_)?TOROIDAL_SURFACE을\(를\) 읽지 못함/);
    }
  });
});
