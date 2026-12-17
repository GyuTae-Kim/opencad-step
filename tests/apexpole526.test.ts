/**
 * 526차 실제 파일 훑기에서 찾은 두 결함(합성 자료 — 실제 파일과 같은 꼴):
 * ① 큰 부품의 작은 구 면(반지름 1 · 부품 대각선 1,700 — 현 높이가 구보다 큼)에서 극점을 꼭짓점으로 둔 팔분면(모서리 둥근 구석)이
 *    적도 현마다 반대쪽 극점을 넣어 구 전체를 덮는 접힌 삼각형이 되던 것(넓이 1.57 → 23 · 접힘 63% · 파일 하나 10초)
 * ② 원뿔 꼴의 꼭짓점 건너편(R + v·tan α < 0 — ISO 10303-42 conical_surface −∞ < v < ∞)에 놓인 면을
 *    「경계 없는 면(정의역이 무한)」으로 빼던 것(실제 파일 3개 · 면 168개)
 */
import { describe, expect, it } from 'vitest';
import type { Mesh3d } from 'opencad-viewer3d/types';
import { FACE_KINDS, FACE_PARAMS, stepToScene, type StepFaceTable, type StepMeta } from '../src/index';
import { r, StepText, type P3 } from './stepText';

const neg = (v: P3): P3 => [-v[0], -v[1], -v[2]];
const crossP = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** 표면 모형 하나(면들) — 각 단위 도 */
function surfaceModel(w: StepText, faces: number[]): Uint8Array {
  const ctx = w.context('mm', 'deg');
  const sh = w.add('OPEN_SHELL', `'',(${faces.map((x) => `#${x}`).join(',')})`);
  const sm = w.add('SHELL_BASED_SURFACE_MODEL', `'',(#${sh})`);
  w.product('part', [sm], ctx, 'MANIFOLD_SURFACE_SHAPE_REPRESENTATION');
  return w.bytes();
}

/** 멀리 둔 큰 삼각형 평면 면(항목 크기 → 현 높이를 키운다) */
function farTriangle(w: StepText, far: number): number {
  const pa: P3 = [far, 0, 0];
  const pb: P3 = [far, far, 0];
  const pc: P3 = [far, 0, far];
  const [a, b, c] = [w.vertex(pa), w.vertex(pb), w.vertex(pc)];
  const l = w.loop([w.oe(w.edge(a, b, w.line(pa, pb)), true), w.oe(w.edge(b, c, w.line(pb, pc)), true), w.oe(w.edge(c, a, w.line(pc, pa)), true)]);
  return w.face([w.bound(l)], w.plane(pa, [1, 0, 0], [0, 1, 0]));
}

/**
 * 반지름 1 구(축 axis, 기준 ref)의 팔분면: 극점 · 적도 u=0 · 적도 u=90°를 잇는 세 사분원(실제 파일처럼 고리 방향 .F.로 적고 모서리를 거꾸로 씀).
 * far > 0이면 같은 껍질에 멀리 둔 큰 삼각형 면을 더한다
 */
function octant(far: number, axis: P3 = [0, 1, 0], ref: P3 = [0, 0, -1]): Uint8Array {
  const w = new StepText();
  const y = crossP(axis, ref);
  const P = w.vertex(axis);
  const A = w.vertex(ref);
  const B = w.vertex(y);
  const E1 = w.edge(P, A, w.circle([0, 0, 0], 1, y, axis));
  const E2 = w.edge(P, B, w.circle([0, 0, 0], 1, neg(ref), axis));
  const E3 = w.edge(A, B, w.circle([0, 0, 0], 1, axis, ref));
  const surf = w.add('SPHERICAL_SURFACE', `'',#${w.ax2([0, 0, 0], axis, ref)},${r(1)}`);
  const f = w.face([w.bound(w.loop([w.oe(E1, false), w.oe(E2, true), w.oe(E3, false)]), true, false)], surf);
  return surfaceModel(w, far ? [f, farTriangle(w, far)] : [f]);
}

/** 면 표 fi번 면의 삼각형: 넓이 · 접힌 수(정점 법선 합이 감기 법선과 반대) · 정점 */
function faceTris(m: Mesh3d, t: StepFaceTable, fi: number) {
  const P = m.positions;
  const N = m.normals!;
  const I = m.indices!;
  let area = 0;
  let folded = 0;
  const pts: P3[] = [];
  const normals: { p: P3; n: P3 }[] = [];
  for (let k = t.triStart[fi]!; k < t.triStart[fi + 1]!; k++) {
    const [a, b, c] = [I[3 * k]! * 3, I[3 * k + 1]! * 3, I[3 * k + 2]! * 3];
    const u = [P[b]! - P[a]!, P[b + 1]! - P[a + 1]!, P[b + 2]! - P[a + 2]!];
    const v = [P[c]! - P[a]!, P[c + 1]! - P[a + 1]!, P[c + 2]! - P[a + 2]!];
    const n: P3 = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
    area += Math.hypot(...n) / 2;
    if ((N[a]! + N[b]! + N[c]!) * n[0] + (N[a + 1]! + N[b + 1]! + N[c + 1]!) * n[1] + (N[a + 2]! + N[b + 2]! + N[c + 2]!) * n[2] < 0) folded++;
    for (const q of [a, b, c]) {
      pts.push([P[q]!, P[q + 1]!, P[q + 2]!]);
      normals.push({ p: [P[q]!, P[q + 1]!, P[q + 2]!], n: [N[q]!, N[q + 1]!, N[q + 2]!] });
    }
  }
  return { tris: t.triStart[fi + 1]! - t.triStart[fi]!, area, folded, pts, normals };
}

function only(bytes: Uint8Array, opts = {}) {
  const sc = stepToScene(bytes, opts);
  const meta = sc.meta as unknown as StepMeta;
  return { sc, meta, m: sc.meshes[0]!, t: meta.faceTables![0]! };
}

describe('526차 ① 큰 부품의 작은 구 면 — 극점을 꼭짓점으로 둔 팔분면', () => {
  for (const far of [0, 100, 1000, 1700]) {
    it(`부품 크기 ${far || '구 하나'}: 팔분면 넓이(π/2)와 접힘 0, 삼각형이 팔분면 상자 밖으로 나가지 않는다`, () => {
      const { sc, meta, m, t } = only(octant(far));
      expect(sc.warnings).toEqual([]);
      expect(meta.stats.failedFaces).toBe(0);
      const f = faceTris(m, t, 0);
      // 면 표 넓이(매개변수 영역 적분)는 팔분면 그대로, 삼각형 넓이는 현 허용치만큼 작다(구 전체를 덮지 않는다)
      expect(t.area![0]).toBeCloseTo(Math.PI / 2, 4);
      expect(f.area).toBeGreaterThan((Math.PI / 2) * 0.9);
      expect(f.area).toBeLessThanOrEqual(Math.PI / 2 + 1e-9);
      expect(f.folded).toBe(0);
      // 팔분면: x ≤ 0(축 × 기준 = −x 쪽), y ≥ 0(극점 쪽), z ≤ 0(기준 −z 쪽)
      for (const p of f.pts) {
        expect(p[0]).toBeLessThanOrEqual(1e-9);
        expect(p[1]).toBeGreaterThanOrEqual(-1e-9);
        expect(p[2]).toBeLessThanOrEqual(1e-9);
      }
    });
  }

  it('축 z · 기준 x 꼴과 고운 품질에서도 같다(대조)', () => {
    for (const opts of [{}, { tolerance: 0.0003, angleTolerance: 10 }]) {
      const { m, t } = only(octant(1700, [0, 0, 1], [1, 0, 0]), opts);
      const f = faceTris(m, t, 0);
      expect(t.area![0]).toBeCloseTo(Math.PI / 2, 4);
      expect(f.folded).toBe(0);
      expect(f.area).toBeGreaterThan((Math.PI / 2) * 0.9);
      expect(f.area).toBeLessThanOrEqual(Math.PI / 2 + 1e-9);
    }
  });
});

/**
 * 45° 원뿔(밑 반지름 1.5, 축 +z, 각 단위 도)의 띠 면. h0 · h1 높이의 원 사이 — full이면 한 바퀴 띠(원 둘), 아니면 반 바퀴(원호 둘 + 모선 둘).
 * h0 · h1이 −1.5 아래면 꼭짓점(0,0,−1.5) 건너편 띠다
 */
function coneBand(h0: number, h1: number, full: boolean, same = true): Uint8Array {
  const w = new StepText();
  const R = 1.5;
  const rad = (h: number) => Math.abs(R + h);
  const surf = w.add('CONICAL_SURFACE', `'',#${w.ax2([0, 0, 0])},${r(R)},${r(45)}`);
  let face: number;
  if (full) {
    const V0 = w.vertex([rad(h0), 0, h0]);
    const V1 = w.vertex([rad(h1), 0, h1]);
    const C0 = w.edge(V0, V0, w.circle([0, 0, h0], rad(h0)));
    const C1 = w.edge(V1, V1, w.circle([0, 0, h1], rad(h1)));
    face = w.face([w.bound(w.loop([w.oe(C0, true)]), true, false), w.bound(w.loop([w.oe(C1, true)]), false, true)], surf, same);
  } else {
    const a0: P3 = [rad(h0), 0, h0];
    const b0: P3 = [-rad(h0), 0, h0];
    const a1: P3 = [rad(h1), 0, h1];
    const b1: P3 = [-rad(h1), 0, h1];
    const [A0, B0, A1, B1] = [w.vertex(a0), w.vertex(b0), w.vertex(a1), w.vertex(b1)];
    const arc0 = w.edge(A0, B0, w.circle([0, 0, h0], rad(h0)));
    const arc1 = w.edge(A1, B1, w.circle([0, 0, h1], rad(h1)));
    const gA = w.edge(A0, A1, w.line(a0, a1));
    const gB = w.edge(B0, B1, w.line(b0, b1));
    face = w.face([w.bound(w.loop([w.oe(arc0, true), w.oe(gB, true), w.oe(arc1, false), w.oe(gA, false)]))], surf, same);
  }
  return surfaceModel(w, [face]);
}

/** 원뿔대 옆넓이(두 반지름 · 모선 길이), 반 바퀴면 반 */
const frustum = (ra: number, rb: number, slant: number, full: boolean) => (Math.PI * (ra + rb) * slant) / (full ? 1 : 2);

describe('526차 ② 원뿔 꼭짓점 건너편에 놓인 면', () => {
  const cases: [string, number, number, boolean][] = [
    ['건너편 반 바퀴 띠(실제 파일 꼴 — 반지름 1 · 2)', -2.5, -3.5, false],
    ['건너편 한 바퀴 띠', -2.5, -3.5, true],
    ['이쪽 반 바퀴 띠(대조)', 1, 2, false],
    ['이쪽 한 바퀴 띠(대조)', 1, 2, true],
  ];
  for (const [name, h0, h1, full] of cases) {
    it(`${name}: 빠지지 않고 원뿔 위에 B-rep 넓이로 그린다`, () => {
      const { sc, meta, m, t } = only(coneBand(h0, h1, full));
      expect(sc.warnings).toEqual([]);
      expect(meta.stats.failedFaces).toBe(0);
      const want = frustum(Math.abs(1.5 + h0), Math.abs(1.5 + h1), Math.SQRT2 * Math.abs(h1 - h0), full);
      expect(t.area![0]).toBeCloseTo(want, 6);
      const f = faceTris(m, t, 0);
      expect(f.folded).toBe(0);
      expect(f.area).toBeGreaterThan(want * 0.97);
      expect(f.area).toBeLessThanOrEqual(want + 1e-9);
      // 모든 정점이 그 띠의 원뿔 위(x² + y² = (1.5 + z)²)와 높이 안
      for (const p of f.pts) {
        expect(Math.hypot(p[0], p[1])).toBeCloseTo(Math.abs(1.5 + p[2]), 6);
        expect(p[2]).toBeGreaterThanOrEqual(Math.min(h0, h1) - 1e-9);
        expect(p[2]).toBeLessThanOrEqual(Math.max(h0, h1) + 1e-9);
      }
      // 법선: 파일 원뿔의 법선 sgn(R + z)·(지름 방향 − z)(면 방향 .T.) — 건너편은 바깥 지름 방향 + z 쪽, 이쪽은 바깥 지름 방향 − z 쪽
      const s = 1.5 + h0 < 0 ? 1 : -1;
      for (const { p, n } of f.normals) {
        const rho = Math.hypot(p[0], p[1]);
        expect((n[0] * p[0]) / rho + (n[1] * p[1]) / rho + s * n[2]).toBeGreaterThan(1.3);
      }
      // 면 표: 원뿔 — 건너편은 꼭짓점(0,0,−1.5)에 둔 반지름 0 · 반각 45° · 축 −z(그 원뿔의 정의역이 띠 쪽), 이쪽은 파일 그대로
      const p = Array.from(t.params.subarray(0, FACE_PARAMS));
      expect(FACE_KINDS[t.kinds[0]!]).toBe('cone');
      const want8 = 1.5 + h0 < 0 ? [0, Math.PI / 4, 0, 0, -1, 0, 0, -1.5] : [1.5, Math.PI / 4, 0, 0, 1, 0, 0, 0];
      want8.forEach((x, i) => expect(p[i]).toBeCloseTo(x, 12));
    });
  }

  it('면 방향 .F.면 건너편 띠도 법선이 반대(안쪽)다', () => {
    const { sc, m, t } = only(coneBand(-2.5, -3.5, false, false));
    expect(sc.warnings).toEqual([]);
    const f = faceTris(m, t, 0);
    expect(f.folded).toBe(0);
    for (const { p, n } of f.normals) {
      const rho = Math.hypot(p[0], p[1]);
      expect((n[0] * p[0]) / rho + (n[1] * p[1]) / rho + n[2]).toBeLessThan(-1.3);
    }
  });
});
