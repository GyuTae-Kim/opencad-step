/**
 * 경계 현 둘레의 접힌 삼각형 풀기(69차 — tessellateFace chords, BrepMesher가 경계를 더 나눠도 접힘이 남은 면을 다시 삼각화할 때).
 * 합성: 평면을 극좌표로 매개변수화한 면(원호 호 — 등매개선이 3D에서 휜다). 바깥 호 v = 0을 성긴 현으로 나누면 곡면(호)이 3D 현 바깥으로 불룩해, 다듬기가 현의 매개변수 직선 가까이에 넣은
 * 안쪽 점과 만든 (현의 두 끝, 안쪽 점) 삼각형이 뒤집힌다 — 표본 아주 세밀 B-스플라인 면(11개 파일 22면)과 같은 꼴.
 * 72차: 현의 매개변수 직선이 3D 현에서 현 높이보다 멀리 휘는 경계 현(표본 아주 세밀 원환 면 1개 — 모서리 곡선은 3D 현 가까이인데 그 매개변수 길이 곧지 않다)
 * 528차: 고리 점 하나에 닿은 접힌 삼각형(실제 파일 훑기 — 1.7 m 틀 세 파일의 관 0.1 mm 원환 필렛 112면마다 1개, 고운 품질 3개): 관 반지름이 현 높이보다 가늘면
 * u로 30° 떨어진 안쪽 점 둘과 고리 점 하나의 삼각형이 u 방향 처짐(0.09 mm)으로 뒤집혔다. 다듬기는 세 정점이 모두 안쪽 점인 접힘만 나누고 경계 현 풀기는 고리 점 둘인 것만 보아
 * 경계를 더 나눠도 남았다 — 다시 삼각화하는 번(chords)에서는 고리 점 하나인 접힘도 나눈다
 */
import { describe, expect, it } from 'vitest';
import { stepToScene, type StepMeta } from '../src/index';
import type { V3 } from '../src/math';
import { Surface, TorusSurface } from '../src/surfaces';
import { type MeshOut, tessellateFace } from '../src/tessellate';
import { itemQuality } from '../scripts/sweep/metrics';
import { r, StepText, type P3 } from './stepText';

class PolarSheet extends Surface {
  readonly kind = 'bspline';
  constructor(readonly R: number) {
    super();
    this.u0 = -2;
    this.u1 = 2;
    this.v0 = 0;
    this.v1 = 4;
    this.maxStepU = 0.5;
    this.maxStepV = 0.5;
  }
  point(u: number, v: number): V3 {
    const r = this.R - v;
    return [r * Math.cos(u), r * Math.sin(u), 0];
  }
  project(p: V3): [number, number] {
    return [Math.atan2(p[1], p[0]), this.R - Math.hypot(p[0], p[1])];
  }
}

/** 부채꼴 띠: 바깥 호 v = 0을 nOuter 토막, 옆변·안쪽 호는 잘게 */
function sector(R: number, half: number, nOuter: number, depth: number): { s: PolarSheet; ring: V3[]; outer: V3[] } {
  const s = new PolarSheet(R);
  const ring: V3[] = [];
  const outer: V3[] = [];
  for (let i = 0; i <= nOuter; i++) {
    const p = s.point(-half + (2 * half * i) / nOuter, 0);
    ring.push(p);
    outer.push(p);
  }
  for (let i = 1; i < 12; i++) ring.push(s.point(half, (depth * i) / 12));
  for (let i = 0; i <= 40; i++) ring.push(s.point(half - (2 * half * i) / 40, depth));
  for (let i = 11; i > 0; i--) ring.push(s.point(-half, (depth * i) / 12));
  return { s, ring, outer };
}

function mesh(s: Surface, ring: V3[], chord: number, chords: boolean): MeshOut {
  const out: MeshOut = { positions: [], normals: [], indices: [] };
  tessellateFace(s, [ring], true, { chord, angle: (20 * Math.PI) / 180 }, chord * 1e-3, out, undefined, undefined, chords);
  return out;
}

/** 삼각형 법선이 세 정점 법선 합과 반대인 삼각형 수 */
function folds(m: MeshOut): number {
  const P = m.positions, N = m.normals, I = m.indices;
  let n = 0;
  for (let t = 0; t < I.length / 3; t++) {
    const [a, b, c] = [I[t * 3]! * 3, I[t * 3 + 1]! * 3, I[t * 3 + 2]! * 3];
    const u = [P[b]! - P[a]!, P[b + 1]! - P[a + 1]!, P[b + 2]! - P[a + 2]!];
    const w = [P[c]! - P[a]!, P[c + 1]! - P[a + 1]!, P[c + 2]! - P[a + 2]!];
    const nz = [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!];
    if (nz[0]! * (N[a]! + N[b]! + N[c]!) + nz[1]! * (N[a + 1]! + N[b + 1]! + N[c + 1]!) + nz[2]! * (N[a + 2]! + N[b + 2]! + N[c + 2]!) < 0) n++;
  }
  return n;
}

/** xy 평면 그물의 삼각형 넓이 합(절댓값 — 접히거나 겹치면 다각형 넓이보다 커진다) */
function area(m: MeshOut): number {
  const P = m.positions, I = m.indices;
  let s = 0;
  for (let t = 0; t < I.length / 3; t++) {
    const [a, b, c] = [I[t * 3]! * 3, I[t * 3 + 1]! * 3, I[t * 3 + 2]! * 3];
    s += Math.abs((P[b]! - P[a]!) * (P[c + 1]! - P[a + 1]!) - (P[b + 1]! - P[a + 1]!) * (P[c]! - P[a]!)) / 2;
  }
  return s;
}

/** 고리 다각형 넓이(신발끈) */
function polyArea(r: V3[]): number {
  let s = 0;
  for (let i = 0; i < r.length; i++) {
    const p = r[i]!, q = r[(i + 1) % r.length]!;
    s += p[0] * q[1] - q[0] * p[1];
  }
  return Math.abs(s) / 2;
}

describe('경계 현 둘레의 접힌 삼각형 풀기(69차)', () => {
  it('성긴 경계 현 — chords를 켜면 뒤집힌 삼각형이 사라지고 고리 점은 모두 남으며 넓이가 고리 다각형과 같다(평면이라 정확히)', () => {
    const { s, ring, outer } = sector(3, 1.2, 3, 2);
    const before = mesh(s, ring, 0.3, false);
    expect(folds(before)).toBeGreaterThan(0);
    const after = mesh(s, ring, 0.3, true);
    expect(folds(after)).toBe(0);
    expect(area(after)).toBeCloseTo(polyArea(ring), 9);
    // 고리 점(경계 다각선 — 이웃 면과 함께 쓴다)은 그대로
    const pts = new Set<string>();
    for (let i = 0; i < after.positions.length; i += 3) pts.add(after.positions.slice(i, i + 3).join(','));
    for (const p of outer) expect(pts.has(p.join(','))).toBe(true);
  });

  it('72차: 현의 매개변수 직선이 3D 현에서 현 높이보다 멀리 휘어도(곧은 모서리 하나 — 휨 = 현 높이의 2배) 뒤집힌 삼각형이 사라지고 넓이가 고리 다각형과 같다', () => {
    // 바깥 호 v = 0을 토막 하나로: 3D 현은 곧은 모서리 그대로인데 매개변수 직선 v = 0은 호(반지름 5)라 현 가운데에서 0.0997 떨어진다(현 높이 0.05)
    const { s, ring, outer } = sector(5, 0.2, 1, 1);
    const before = mesh(s, ring, 0.05, false);
    expect(folds(before)).toBeGreaterThan(0);
    const after = mesh(s, ring, 0.05, true);
    expect(folds(after)).toBe(0);
    expect(area(after)).toBeCloseTo(polyArea(ring), 9);
    const pts = new Set<string>();
    for (let i = 0; i < after.positions.length; i += 3) pts.add(after.positions.slice(i, i + 3).join(','));
    for (const p of outer) expect(pts.has(p.join(','))).toBe(true);
  });

  it('접힌 경계 삼각형이 없는 면은 chords를 켜도 결과가 같다', () => {
    const { s, ring } = sector(10, 0.3, 20, 0.5);
    const a = mesh(s, ring, 0.05, false);
    expect(folds(a)).toBe(0);
    expect(mesh(s, ring, 0.05, true)).toEqual(a);
  });
});

/** 축 Z 원환(R, rr)의 반 바퀴 · 4분의 1 관 면(u 0~π, v 0~π/2) 고리 — BrepMesher가 넘기는 꼴(u 쪽 nu 토막, v 쪽 nv 토막, 매개변수 반시계) */
function filletRing(s: TorusSurface, nu: number, nv: number): V3[] {
  const H = Math.PI / 2;
  const ring: V3[] = [];
  for (let i = 0; i < nu; i++) ring.push(s.point((Math.PI * i) / nu, 0));
  for (let j = 0; j < nv; j++) ring.push(s.point(Math.PI, (H * j) / nv));
  for (let i = 0; i < nu; i++) ring.push(s.point(Math.PI - (Math.PI * i) / nu, H));
  for (let j = 0; j < nv; j++) ring.push(s.point(0, H - (H * j) / nv));
  return ring;
}

/** 3D 삼각형 넓이 합 */
function area3(m: MeshOut): number {
  const P = m.positions, I = m.indices;
  let s = 0;
  for (let t = 0; t < I.length / 3; t++) {
    const [a, b, c] = [I[t * 3]! * 3, I[t * 3 + 1]! * 3, I[t * 3 + 2]! * 3];
    const u = [P[b]! - P[a]!, P[b + 1]! - P[a + 1]!, P[b + 2]! - P[a + 2]!];
    const w = [P[c]! - P[a]!, P[c + 1]! - P[a + 1]!, P[c + 2]! - P[a + 2]!];
    s += Math.hypot(u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!) / 2;
  }
  return s;
}

/**
 * 합성 STEP: 길이 L 판 면(z = −5)과 축 Z 원환(R 2.6 · 관 0.1) 필렛 면(반 바퀴 · 4분의 1 관 — 실제 파일 면과 같은 꼴)을 한 입체에.
 * 현 높이는 입체 대각선 × 0.001이라 L 1,700이면 1.7 mm(관보다 굵다)
 */
function filletStep(L: number): Uint8Array {
  const [R, rr] = [2.6, 0.1];
  const w = new StepText();
  const A = w.vertex([R + rr, 0, 0]);
  const D = w.vertex([-R - rr, 0, 0]);
  const B = w.vertex([R, 0, rr]);
  const C = w.vertex([-R, 0, rr]);
  const ad = w.edge(A, D, w.circle([0, 0, 0], R + rr));
  const bc = w.edge(B, C, w.circle([0, 0, rr], R));
  const ab = w.edge(A, B, w.circle([R, 0, 0], rr, [0, -1, 0], [1, 0, 0]));
  const dc = w.edge(D, C, w.circle([-R, 0, 0], rr, [0, 1, 0], [-1, 0, 0]));
  const surf = w.add('TOROIDAL_SURFACE', `'',#${w.ax2([0, 0, 0])},${r(R)},${r(rr)}`);
  const f = w.face([w.bound(w.loop([w.oe(ad, true), w.oe(dc, true), w.oe(bc, false), w.oe(ab, false)]))], surf);
  const q: P3[] = [
    [-L / 2, -20, -5],
    [L / 2, -20, -5],
    [L / 2, -10, -5],
    [-L / 2, -10, -5],
  ];
  const V = q.map((p) => w.vertex(p));
  const es = q.map((p, i) => w.edge(V[i]!, V[(i + 1) % 4]!, w.line(p, q[(i + 1) % 4]!)));
  const pl = w.face([w.bound(w.loop(es.map((e) => w.oe(e, true))))], w.plane([0, 0, -5]));
  w.product('fillet', [w.solid([f, pl])], w.context());
  return w.bytes();
}

describe('고리 점 하나에 닿은 접힌 삼각형 풀기(528차 — 관이 현 높이보다 가는 원환 필렛)', () => {
  const F = { o: [0, 0, 0] as V3, x: [1, 0, 0] as V3, y: [0, 1, 0] as V3, z: [0, 0, 1] as V3 };
  // 넓이 π·r·(R·π/2 + r)
  const exact = (R: number, rr: number) => Math.PI * rr * ((R * Math.PI) / 2 + rr);

  it.each([
    { R: 2.6, rr: 0.1, chord: 1.7, left: 0 },
    { R: 2.6, rr: 0.1, chord: 0.5, left: 1 },
    { R: 6.5, rr: 0.5, chord: 1.7, left: 0 },
  ])('R $R · 관 $rr · 현 높이 $chord: chords를 켜면 뒤집힌 삼각형 0, 고리 점은 모두 남고 넓이가 B-rep 넓이에 더 가깝다', ({ R, rr, chord, left }) => {
    const s = new TorusSurface(F, R, rr);
    const ring = filletRing(s, 9, 5);
    const tol = { chord, angle: (20 * Math.PI) / 180 };
    const run = (chords: boolean): MeshOut => {
      const out: MeshOut = { positions: [], normals: [], indices: [] };
      tessellateFace(s, [ring], true, tol, chord * 1e-3, out, undefined, undefined, chords);
      return out;
    };
    const before = run(false);
    // 601차부터는 고리 점 하나에 닿은 접힘을 처음 번에 푼다(전에는 1 · 8 · 1개가 남아 BrepMesher가 면을 chords 번으로 다시 삼각화했다)
    expect(folds(before)).toBe(left);
    const after = run(true);
    expect(folds(after)).toBe(0);
    const pts = new Set<string>();
    for (let i = 0; i < after.positions.length; i += 3) pts.add(after.positions.slice(i, i + 3).join(','));
    for (const p of ring) expect(pts.has(p.join(','))).toBe(true);
    const A = exact(R, rr);
    // 남은 접힘이 없으면 두 번의 답이 같다
    if (left) expect(Math.abs(area3(after) - A)).toBeLessThan(Math.abs(area3(before) - A));
    else expect(after).toEqual(before);
  });

  it.each([1700, 100])('합성 STEP(판 길이 %s mm): 원환 필렛 면에 접힌 삼각형 0, 빠진 면 · 경고 0', (L) => {
    const sc = stepToScene(filletStep(L));
    const meta = sc.meta as unknown as StepMeta;
    expect(meta.stats.failedFaces).toBe(0);
    expect(sc.warnings).toEqual([]);
    expect(sc.meshes).toHaveLength(1);
    // 고치기 전: 1,700 mm 판 1개(삼각형 86개 가운데) · 100 mm 판 4개
    expect(itemQuality(sc.meshes[0]!).folded).toBe(0);
    const t = meta.faceTables![0]!;
    expect(Math.abs(t.area![0]! / exact(2.6, 0.1) - 1)).toBeLessThan(1e-6);
  });
});
