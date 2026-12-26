/**
 * 다른 꼴로 적힌 평면 · 원기둥 · 원뿔 · 구 · 원환 알아보기(559차 — 순수, 해석 워커)와 그 면까지의 거리.
 *
 * 돌린 직선(SURFACE_OF_REVOLUTION) · 민 원(SURFACE_OF_LINEAR_EXTRUSION) · 유리 B-스플라인으로 적은 원기둥은 모양이 원기둥 면과 같다. 면 종류 이름은 파일이 적은 그대로 두고,
 * 면 표의 like 칸에 같은 모양의 종류를, params에 그 식을 싣는다 — 구멍 표와 단면 윤곽이 읽는다.
 * 같은 모양으로 치는 것은 곡면 전체와 그 면의 꼭짓점이 모두 그 식에서 파일 반올림(ROUNDING_MM, 반지름의 1/1000까지) 안일 때뿐이다. 항아리 꼴 회전면이나 거의 둥근 곡면은 그대로다
 */
import { FACE_KINDS, FACE_PARAMS, type FaceTableData, packTable } from './brep';
import { BSplineCurve, CircleCurve, type Curve, LineCurve, TrimmedCurve } from './curves';
import { add, addScaled, cross, dot, len, normalize, scale, sub, type V3 } from './math';
import type { Basis } from './nurbs';
import { BSplineSurface, ConeSurface, CylinderSurface, ExtrusionSurface, OffsetSurface, PlaneSurface, RevolutionSurface, SphereSurface, type Surface, TorusSurface } from './surfaces';

/** 소수 셋째 자리로 적은 조절점 · 점이 어긋날 수 있는 거리(mm) */
const ROUNDING_MM = 1.5e-3;
type Kind = 'plane' | 'cylinder' | 'cone' | 'sphere' | 'torus';
/** r1 · r2 · 축 · 점은 면 표 params와 같은 뜻(brep.ts FaceTableData) */
export interface Quadric {
  kind: Kind;
  r1: number;
  r2: number;
  a: V3;
  o: V3;
}

/** 점에서 면까지의 거리(바깥 — 축 · 중심에서 멀어지는 쪽 · 평면은 법선 쪽이 +)와 그 방향 */
export function offQuadric(q: Quadric, p: V3): { d: number; n: V3 } {
  const w = sub(p, q.o);
  const z = dot(w, q.a);
  if (q.kind === 'plane') return { d: z, n: q.a };
  if (q.kind === 'sphere') return { d: len(w) - q.r1, n: normalize(w) };
  const out = addScaled(w, q.a, -z);
  const rho = len(out);
  const e = normalize(out);
  if (q.kind === 'cylinder') return { d: rho - q.r1, n: e };
  if (q.kind === 'cone') {
    const [c, s] = [Math.cos(q.r2), Math.sin(q.r2)];
    return { d: (rho - q.r1) * c - z * s, n: addScaled(scale(e, c), q.a, -s) };
  }
  const t = Math.hypot(rho - q.r1, z);
  return { d: t - q.r2, n: t > 0 ? add(scale(e, (rho - q.r1) / t), scale(q.a, z / t)) : e };
}

/** 최소 제곱: 줄마다 [계수…, 값]. 풀 수 없으면 null */
function fit(rows: readonly number[][]): number[] | null {
  const n = rows[0]!.length - 1;
  const A = Array.from({ length: n }, (_, i) => Array.from({ length: n + 1 }, (_, j) => rows.reduce((s, r) => s + r[i]! * r[j]!, 0)));
  const top = Math.max(...A.map((r, i) => r[i]!));
  for (let i = 0; i < n; i++) {
    let k = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(A[r]![i]!) > Math.abs(A[k]![i]!)) k = r;
    [A[i], A[k]] = [A[k]!, A[i]!];
    if (!(Math.abs(A[i]![i]!) > top * 1e-13)) return null;
    for (let r = 0; r < n; r++) {
      if (r === i) continue;
      const m = A[r]![i]! / A[i]![i]!;
      for (let j = i; j <= n; j++) A[r]![j]! -= m * A[i]![j]!;
    }
  }
  return A.map((r, i) => r[n]! / r[i]!);
}

/** 점들에 맞춘 구(plane이면 그 두 방향만 본 원)의 중심과 반지름 */
function round(pts: readonly V3[], axes: readonly V3[]): { o: V3; r: number } | null {
  const m = scale(pts.reduce(add), 1 / pts.length);
  const at = pts.map((p) => axes.map((a) => dot(sub(p, m), a)));
  const x = fit(at.map((q) => [...q.map((v) => 2 * v), 1, q.reduce((s, v) => s + v * v, 0)]));
  if (!x) return null;
  const c = x.slice(0, -1);
  const r2 = x[c.length]! + c.reduce((s, v) => s + v * v, 0);
  return r2 > 0 ? { o: c.reduce((o, v, i) => addScaled(o, axes[i]!, v), m), r: Math.sqrt(r2) } : null;
}
/** 축에 수직인 두 방향 */
function across(a: V3): [V3, V3] {
  const x = normalize(cross(a, Math.abs(a[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0]));
  return [x, cross(a, x)];
}
const base = (c: Curve): Curve => (c instanceof TrimmedCurve ? base(c.basis) : c);
/** 곧은 선이면 점과 단위 방향 */
function straight(c: Curve): { p: V3; d: V3 } | null {
  const b = base(c);
  if (!b.linear) return null;
  const p = b instanceof LineCurve ? b.o : b.point(b.t0);
  const d = normalize(b instanceof LineCurve ? b.d : sub(b.point(b.t1), p));
  return len(d) > 0 ? { p, d } : null;
}
/** 매듭 구간마다 다항식 차수의 두 배보다 많은 자리 — 유리 다항식이 이만큼에서 식과 같으면 어디서나 같다 */
function spread(b: Pick<Basis, 'U' | 'p' | 'lo' | 'hi'>): number[] {
  const U = [...new Set(b.U)].filter((u) => u >= b.lo && u <= b.hi);
  const n = 2 * b.p + 1;
  return [...U.slice(1).flatMap((u, i) => Array.from({ length: n }, (_, k) => U[i]! + ((u - U[i]!) * k) / n)), b.hi];
}
/** 원이면 중심 · 법선 · 반지름(유리 B-스플라인으로 적은 원까지) */
function circle(c: Curve, eps: number): { o: V3; n: V3; r: number } | null {
  const b = base(c);
  if (b instanceof CircleCurve) return { o: b.f.o, n: b.f.z, r: Math.abs(b.r) };
  if (!(b instanceof BSplineCurve) || b.linear) return null;
  const pts = spread(b.nc.basis).map((t) => b.point(t));
  const far = pts.reduce((m, p) => (len(sub(p, pts[0]!)) > len(sub(m, pts[0]!)) ? p : m));
  const n = normalize(pts.map((p) => cross(sub(far, pts[0]!), sub(p, pts[0]!))).reduce((m, v) => (len(v) > len(m) ? v : m)));
  const q = len(n) > 0 ? round(pts, across(n)) : null;
  if (!q || pts.some((p) => Math.abs(dot(sub(p, q.o), n)) > eps || Math.abs(len(sub(p, q.o)) - q.r) > Math.min(eps, q.r * 1e-3))) return null;
  return { ...q, n };
}

/** 두 방향 가운데 하나가 곧은 B-스플라인 곡면: 줄이 나란하면 원기둥, 한 점으로 모이면 원뿔 */
function ruled(s: BSplineSurface, swap: boolean, eps: number): Quadric | null {
  const { bu, bv } = s.ns;
  const [b, l] = swap ? [bv, bu] : [bu, bv];
  const at = (t: number, k: number): V3 => (swap ? s.point(l.lo + (l.hi - l.lo) * k, t) : s.point(t, l.lo + (l.hi - l.lo) * k));
  const rows = Array.from({ length: 9 }, (_, i) => b.lo + ((b.hi - b.lo) * (i + 0.5)) / 9).map((t) => ({ p: at(t, 0), q: at(t, 1), m: at(t, 0.5) }));
  const dirs = rows.map((r) => sub(r.q, r.p));
  const size = Math.min(...dirs.map(len));
  if (!(size > eps * 20) || rows.some((r, i) => len(cross(sub(r.m, r.p), dirs[i]!)) > eps * len(dirs[i]!))) return null;
  const e = dirs.map(normalize);
  const ends = rows.flatMap((r) => [r.p, r.q]);
  if (e.every((d) => len(cross(d, e[0]!)) * size <= eps * 4)) {
    const a = normalize(e.reduce(add));
    const q = round(ends, across(a));
    return q && { kind: 'cylinder', r1: q.r, r2: 0, a, o: q.o };
  }
  // 꼭짓점: 모든 줄에 가장 가까운 점, 축: 줄마다 이루는 각이 같은 방향
  const m = scale(ends.reduce(add), 1 / ends.length);
  const tip = fit(rows.flatMap((r, i) => [0, 1, 2].map((k) => {
    const d = e[i]!;
    const g = [0, 1, 2].map((j) => (j === k ? 1 : 0) - d[k]! * d[j]!);
    return [...g, g.reduce((n, v, j) => n + v * (r.p[j]! - m[j]!), 0)];
  })));
  if (!tip) return null;
  const o = add(m, tip as V3);
  const way = rows.map((r) => normalize(sub(len(sub(r.p, o)) > len(sub(r.q, o)) ? r.p : r.q, o)));
  const x = fit(way.map((d) => [...d, 1]));
  if (!x) return null;
  const c = 1 / len(x as V3);
  return c < 1 ? { kind: 'cone', r1: 0, r2: Math.acos(c), a: normalize(x as V3), o } : null;
}

/** 점들이 놓인 원(한 평면 위가 아니면 뒤의 견줌에서 걸러진다) */
function hoop(pts: readonly V3[]): { o: V3; n: V3; r: number } | null {
  const far = pts.reduce((m, p) => (len(sub(p, pts[0]!)) > len(sub(m, pts[0]!)) ? p : m));
  const n = normalize(pts.map((p) => cross(sub(far, pts[0]!), sub(p, pts[0]!))).reduce((m, v) => (len(v) > len(m) ? v : m)));
  const q = len(n) > 0 ? round(pts, across(n)) : null;
  return q && { ...q, n };
}
/** 602차: 한 방향의 줄들이 반지름이 같은 원이고 그 중심들도 원 위에 놓인 B-스플라인 곡면이면 원환(굽힌 관의 벽 · 모의 둥글기를 스플라인으로 적은 것) */
function ringed(s: BSplineSurface, swap: boolean, eps: number): Quadric | null {
  const { bu, bv } = s.ns;
  const [b, l] = swap ? [bv, bu] : [bu, bv];
  const lines = Array.from({ length: 7 }, (_, i) => b.lo + ((b.hi - b.lo) * i) / 7).map((t) => hoop(Array.from({ length: 9 }, (_, k) => (swap ? s.point(l.lo + ((l.hi - l.lo) * k) / 9, t) : s.point(t, l.lo + ((l.hi - l.lo) * k) / 9)))));
  if (lines.some((c) => !c || Math.abs(c.r - lines[0]!.r) > eps * 4)) return null;
  const c = hoop(lines.map((x) => x!.o));
  return c && c.r >= lines[0]!.r ? { kind: 'torus', r1: c.r, r2: lines[0]!.r, a: c.n, o: c.o } : null;
}

/** 곡면이 다른 꼴로 적힌 평면 · 원기둥 · 원뿔 · 구 · 원환이면 그 식. eps는 파일 좌표의 반올림(형상 항목 단위) */
export function likeQuadric(s: Surface, eps: number): Quadric | null {
  if (s instanceof RevolutionSurface) {
    const { a0, ax: a } = s;
    const l = straight(s.c);
    if (l) {
      const c = dot(l.d, a);
      const w = sub(l.p, a0);
      const out = addScaled(w, a, -dot(w, a));
      if (len(cross(l.d, a)) < 1e-9) return { kind: 'cylinder', r1: len(out), r2: 0, a, o: a0 };
      const from = addScaled(a0, a, dot(w, a));
      if (Math.abs(c) < 1e-9) return { kind: 'plane', r1: 0, r2: 0, a, o: from };
      // 축과 한 평면에 있지 않은 선은 쌍곡면이다
      if (Math.abs(dot(w, normalize(cross(a, l.d)))) > eps) return null;
      const e = normalize(addScaled(l.d, a, -c));
      const slope = dot(l.d, e) / c;
      const r = dot(w, e);
      return { kind: 'cone', r1: Math.abs(r), r2: Math.atan(r < 0 ? -slope : slope), a, o: from };
    }
    const k = circle(s.c, eps);
    if (!k || Math.abs(dot(k.n, a)) * k.r > eps || Math.abs(dot(sub(k.o, a0), k.n)) > eps) return null;
    const w = sub(k.o, a0);
    const o = addScaled(a0, a, dot(w, a));
    const R = len(sub(k.o, o));
    if (R <= eps) return { kind: 'sphere', r1: k.r, r2: 0, a, o };
    // 축을 넘는 원은 스스로 만나는 원환이라 두지 않는다
    return R >= k.r ? { kind: 'torus', r1: R, r2: k.r, a, o } : null;
  }
  if (s instanceof ExtrusionSurface) {
    const d = normalize(s.d);
    const l = straight(s.c);
    if (l) {
      const n = normalize(cross(l.d, d));
      return len(n) > 0 ? { kind: 'plane', r1: 0, r2: 0, a: n, o: l.p } : null;
    }
    const k = circle(s.c, eps);
    return k && len(cross(k.n, d)) * k.r <= eps * 0.1 ? { kind: 'cylinder', r1: k.r, r2: 0, a: d, o: k.o } : null;
  }
  if (s instanceof OffsetSurface) {
    const [b, d] = [s.base, s.d];
    if (b instanceof PlaneSurface) return { kind: 'plane', r1: 0, r2: 0, a: b.f.z, o: addScaled(b.f.o, b.f.z, d) };
    if (b instanceof CylinderSurface && b.r + d > 0) return { kind: 'cylinder', r1: b.r + d, r2: 0, a: b.f.z, o: b.f.o };
    if (b instanceof SphereSurface && b.r + d > 0) return { kind: 'sphere', r1: b.r + d, r2: 0, a: b.f.z, o: b.f.o };
    if (b instanceof ConeSurface && b.r + d * Math.hypot(1, b.t) >= 0) return { kind: 'cone', r1: b.r + d * Math.hypot(1, b.t), r2: Math.atan(b.t), a: b.f.z, o: b.f.o };
    if (b instanceof TorusSurface && b.zs > 0 && b.r + d > 0 && b.R >= b.r + d) return { kind: 'torus', r1: b.R, r2: b.r + d, a: b.f.z, o: b.f.o };
    return null;
  }
  if (!(s instanceof BSplineSurface)) return null;
  const { bu, bv } = s.ns;
  const lines = (b: Basis): number[] => [0, 0.23, 0.5, 0.81, 1].map((k) => b.lo + (b.hi - b.lo) * k);
  const few = lines(bu).flatMap((u) => lines(bv).map((v) => s.point(u, v)));
  let all: V3[] | null = null;
  const fits = (q: Quadric | null): q is Quadric => {
    const ok = (p: V3): boolean => Math.abs(offQuadric(q!, p).d) <= (q!.kind === 'plane' || q!.kind === 'cone' ? eps : Math.min(eps, q!.r1 * 1e-3));
    if (!q || !few.every(ok)) return false;
    all ??= [...spread(bu).flatMap((u) => lines(bv).map((v) => s.point(u, v))), ...spread(bv).flatMap((v) => lines(bu).map((u) => s.point(u, v)))];
    return all.every(ok);
  };
  if (s.flat || s.planar) {
    const far = few.reduce((m, p) => (len(sub(p, few[0]!)) > len(sub(m, few[0]!)) ? p : m));
    const n = normalize(few.map((p) => cross(sub(far, few[0]!), sub(p, few[0]!))).reduce((m, v) => (len(v) > len(m) ? v : m)));
    const q: Quadric = { kind: 'plane', r1: 0, r2: 0, a: n, o: few[0]! };
    return len(n) > 0 && fits(q) ? q : null;
  }
  for (const swap of [false, true]) {
    const q = ruled(s, swap, eps);
    if (fits(q)) return q;
  }
  for (const swap of [false, true]) {
    const q = ringed(s, swap, eps);
    if (fits(q)) return q;
  }
  const b = round(few, [[1, 0, 0], [0, 1, 0], [0, 0, 1]]);
  const q: Quadric | null = b && { kind: 'sphere', r1: b.r, r2: 0, a: [0, 0, 1], o: b.o };
  return fits(q) ? q : null;
}

/** 면 표에 like 칸과 그 식을 채운 새 표(알아본 면이 없으면 그대로). mm은 형상 항목 단위 하나가 몇 mm인지 */
export function likeFaces(t: FaceTableData, surfs: readonly (Surface | null)[], g: { positions: Float32Array; indices: Uint32Array; origin?: V3 }, mm: number): FaceTableData {
  const { positions: P, indices: I } = g;
  const from = g.origin ?? [0, 0, 0];
  const at = (i: number): V3 => [P[I[i]! * 3]! + from[0], P[I[i]! * 3 + 1]! + from[1], P[I[i]! * 3 + 2]! + from[2]];
  const eps = ROUNDING_MM / mm;
  let like: Uint8Array | null = null;
  let params = t.params;
  /** 정점마다 그것을 견준 면(번호 + 1): 삼각형마다 되풀이해 나오는 점을 한 번만 본다 */
  const seen = new Uint32Array(P.length / 3);
  surfs.forEach((s, f) => {
    const [i0, i1] = [t.triStart[f]! * 3, t.triStart[f + 1]! * 3];
    const q = s && i1 > i0 ? likeQuadric(s, eps) : null;
    if (!q) return;
    let turn = 0;
    for (let i = i0; i < i1; i++) {
      const facing = q.kind === 'plane' && i % 3 === 0;
      if (seen[I[i]!] === f + 1 && !facing) continue;
      seen[I[i]!] = f + 1;
      const p = at(i);
      if (!(Math.abs(offQuadric(q, p).d) <= eps * 2 + len(p) * 2e-7)) return;
      if (facing) turn += dot(cross(sub(at(i + 1), p), sub(at(i + 2), p)), q.a);
    }
    if (!like) [like, params] = [new Uint8Array(t.kinds.length), t.params.slice()];
    like[f] = FACE_KINDS.indexOf(q.kind) + 1;
    // 평면은 면의 바깥 법선
    params.set([q.r1, q.r2, ...(turn < 0 ? scale(q.a, -1) : q.a), ...sub(q.o, from)], f * FACE_PARAMS);
  });
  return like ? packTable({ ...t, params, like }) : t;
}
