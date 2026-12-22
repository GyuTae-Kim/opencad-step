/**
 * 고른 면들에서 읽는 값(558차 — 순수, DOM 없음. 뷰어 조각): 종류별 수 · 넓이 합과, 꼭 두 면이면 나란한 평평한 두 면의 두께(또는 거리) · 같은 축 두 원기둥의 벽 두께(또는 반지름 차이).
 *
 * - 나란하지 않은 두 면, 축이 다른 두 원기둥은 말하지 않는다. 나란한지는 좌표를 소수 몇 자리로 적은 파일에서도 갈리지 않게 넉넉히 보고, 자리마다 다른 만큼이 반올림보다 크면 「≈」다
 * - 「두께」는 같은 바디에서 한 면에서 재료 쪽으로 곧장 들어가 처음 만나는 것이 다른 면일 때뿐이다(각관의 마주 보는 바깥 두 면처럼 사이가 비었으면 거리)
 */
import type { Mesh3d } from 'opencad-viewer3d/types';
import type { FacePick } from './faces';

type V3 = [number, number, number];
export interface PairFact {
  label: '두께' | '평행 면 거리' | '벽 두께' | '반지름 차이';
  /** 장면 단위 */
  value: number;
  approx: boolean;
}

/** 두 방향이 나란하다고 볼 각(라디안) — 방향을 소수 셋째 자리로 적은 파일까지 */
const PARALLEL = 2e-3;
/** 좌표 반올림으로 볼 길이(mm) — 소수 셋째 자리로 적은 두 점의 어긋남까지 */
const ROUNDING = 2e-3;
const dot = (a: readonly number[], b: readonly number[]): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const sub = (a: readonly number[], b: readonly number[]): V3 => [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!];
const cross = (a: readonly number[], b: readonly number[]): V3 => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
const unit = (a: readonly number[]): V3 => {
  const l = Math.hypot(a[0]!, a[1]!, a[2]!) || 1;
  return [a[0]! / l, a[1]! / l, a[2]! / l];
};
/** 방향 a에 수직인 성분의 길이 */
const across = (v: readonly number[], a: readonly number[]): number => Math.hypot(...sub(v, a.map((x) => x * dot(v, a))));

/** 종류별 수(고른 차례) */
export function kindCounts(faces: readonly FacePick[]): [string, number][] {
  const n = new Map<string, number>();
  for (const f of faces) n.set(f.kind, (n.get(f.kind) ?? 0) + 1);
  return [...n];
}

/** 경계 점들(세계) */
function rim(f: FacePick): V3[] {
  const o = f.boundaryOrigin ?? [0, 0, 0];
  return Array.from({ length: f.boundary.length / 3 }, (_, i): V3 => [f.boundary[i * 3]! + o[0], f.boundary[i * 3 + 1]! + o[1], f.boundary[i * 3 + 2]! + o[2]]);
}

/** 경계 점에서 구한 법선(ref 쪽) — 방향을 성글게 적은 파일에서는 좌표가 더 정확하다. 길쭉하거나 점이 적어 못 구하면 null */
function fitted(f: FacePick, ref: V3): V3 | null {
  const p = rim(f).map((q) => sub(q, f.center));
  const a = p.reduce((m, q) => (Math.hypot(...q) > Math.hypot(...m) ? q : m), [0, 0, 0] as V3);
  const c = p.reduce((m, q) => (Math.hypot(...cross(a, q)) > Math.hypot(...m) ? cross(a, q) : m), [0, 0, 0] as V3);
  return Math.hypot(...c) > dot(a, a) * 0.05 ? unit(dot(c, ref) < 0 ? c.map((x) => -x) : c) : null;
}

/** 면 f의 재료 쪽으로 가는 빛이 처음 만나는 삼각형이 to의 것인 자리가 있는지(같은 바디). dir은 자리마다 세계 방향을 준다 */
function meets(mesh: Mesh3d, f: FacePick, to: FacePick, dir: (at: V3) => V3): boolean {
  const { positions: P, indices: I, matrix: m } = mesh;
  const o = mesh.origin ?? [0, 0, 0];
  const v = (t: number): V3 => {
    const i = (I ? I[t]! : t) * 3;
    const [x, y, z] = [P[i]! + o[0], P[i + 1]! + o[1], P[i + 2]! + o[2]];
    return m ? [m[0]! * x + m[4]! * y + m[8]! * z + m[12]!, m[1]! * x + m[5]! * y + m[9]! * z + m[13]!, m[2]! * x + m[6]! * y + m[10]! * z + m[14]!] : [x, y, z];
  };
  // 넓은 삼각형 여섯의 가운데에서 본다(두 면이 일부만 겹쳐도 한 자리는 걸리게)
  const own = Array.from({ length: f.triangles }, (_, k) => {
    const [a, b, c] = [v((f.triStart + k) * 3), v((f.triStart + k) * 3 + 1), v((f.triStart + k) * 3 + 2)];
    return { size: Math.hypot(...cross(sub(b, a), sub(c, a))), at: [0, 1, 2].map((q) => (a[q]! + b[q]! + c[q]!) / 3) as V3 };
  });
  const rays = own.sort((a, b) => b.size - a.size).slice(0, 6).map(({ at }) => ({ at, d: dir(at), t: Infinity, tri: -1 }));
  const total = Math.floor((I ? I.length : P.length / 3) / 3);
  for (let t = 0; t < total; t++) {
    if (t >= f.triStart && t < f.triStart + f.triangles) continue;
    const a = v(t * 3);
    const e1 = sub(v(t * 3 + 1), a);
    const e2 = sub(v(t * 3 + 2), a);
    for (const r of rays) {
      const h = cross(r.d, e2);
      const det = dot(e1, h);
      if (det === 0) continue;
      const s = sub(r.at, a);
      const u = dot(s, h) / det;
      const q = cross(s, e1);
      const w = dot(r.d, q) / det;
      if (u < 0 || w < 0 || u + w > 1) continue;
      const at = dot(e2, q) / det;
      if (at > 0 && at < r.t) Object.assign(r, { t: at, tri: t });
    }
  }
  return rays.some((r) => r.tri >= to.triStart && r.tri < to.triStart + to.triangles);
}

/** 원기둥 면의 바깥이 축에서 먼 쪽인지(축 · 보스 — 구멍이면 false) */
function boss(mesh: Mesh3d, f: FacePick): boolean {
  const { positions: P, indices: I } = mesh;
  const o = mesh.origin ?? [0, 0, 0];
  const m = mesh.matrix;
  const lin = (x: number, y: number, z: number): V3 => (m ? [m[0]! * x + m[4]! * y + m[8]! * z, m[1]! * x + m[5]! * y + m[9]! * z, m[2]! * x + m[6]! * y + m[10]! * z] : [x, y, z]);
  const [a, b, c] = [0, 1, 2].map((k) => {
    const i = (I ? I[f.triStart * 3 + k]! : f.triStart * 3 + k) * 3;
    const q = lin(P[i]! + o[0], P[i + 1]! + o[1], P[i + 2]! + o[2]);
    return m ? ([q[0] + m[12]!, q[1] + m[13]!, q[2] + m[14]!] as V3) : q;
  }) as [V3, V3, V3];
  // 거울 자리는 감긴 쪽이 뒤집힌다
  const flip = m && dot(cross(lin(1, 0, 0), lin(0, 1, 0)), lin(0, 0, 1)) < 0 ? -1 : 1;
  const r = sub(a, f.origin!);
  return flip * dot(cross(sub(b, a), sub(c, a)), sub(r, f.axis!.map((x) => x * dot(r, f.axis!)))) > 0;
}

/** 꼭 두 면을 골랐을 때 그 사이 값(말할 것이 없으면 null). mm은 1 mm가 장면 단위로 얼마인지 */
export function pairFact(meshes: readonly Mesh3d[], faces: readonly FacePick[], mm = 1): PairFact | null {
  if (faces.length !== 2) return null;
  const [a, b] = faces as [FacePick, FacePick];
  const mesh = a.meshId === b.meshId ? meshes.find((m) => m.id === a.meshId) : undefined;
  const near = ROUNDING * mm;
  if (a.normal && b.normal) {
    const [na, nb] = [unit(a.normal), unit(b.normal)];
    const flip = dot(na, nb) < 0 ? -1 : 1;
    if (Math.hypot(...cross(na, nb)) > PARALLEL) return null;
    // 적힌 방향으로 재고, 그 방향으로 두 면이 납작하지 않으면(방향을 성글게 적은 파일) 넓은 쪽 좌표에서 구한 법선으로
    const wide = (n: V3): number =>
      Math.max(
        ...[a, b].map((f) => {
          const z = rim(f).map((x) => dot(sub(x, f.center), n));
          return z.reduce((m, x) => Math.max(m, x), 0) - z.reduce((m, x) => Math.min(m, x), 0);
        }),
      );
    let n = unit(na.map((x, k) => x + flip * nb[k]!));
    let off = wide(n);
    const fit = off > near ? fitted(a.area >= b.area ? a : b, na) : null;
    if (fit && wide(fit) < off) off = wide((n = fit));
    let value = Math.abs(dot(sub(b.center, a.center), n));
    if (value <= near) return null;
    // 면 가운데는 32비트 꼭짓점에서 온 값이라, 그 눈금 안에서 맞으면 파일의 기준점으로 잰 값
    const fine = a.planeAt && b.planeAt ? Math.abs(dot(sub(b.planeAt, a.planeAt), n)) : NaN;
    if (Math.abs(fine - value) <= Math.max(...a.center.map(Math.abs), ...b.center.map(Math.abs), value) * 2.4e-7) value = fine;
    const solid = flip < 0 && mesh && meets(mesh, a, b, () => na.map((x) => -x) as V3);
    return { label: solid ? '두께' : '평행 면 거리', value, approx: off > near };
  }
  if (a.kind === 'cylinder' && b.kind === 'cylinder') {
    if (Math.hypot(...cross(a.axis!, b.axis!)) > PARALLEL) return null;
    // 두 축의 어긋남은 두 면이 있는 자리에서(축 위 점은 면에서 멀 수 있다)
    const on = (f: FacePick, at: V3): V3 => f.origin!.map((x, k) => x + f.axis![k]! * dot(sub(at, f.origin!), f.axis!)) as V3;
    const off = Math.max(...[a, b].map((f) => across(sub(on(a, f.center), on(b, f.center)), a.axis!)));
    const value = Math.abs(a.radius! - b.radius!);
    if (off > near + Math.min(a.radius!, b.radius!) * 2e-4 || value <= near) return null;
    const [out, hole] = a.radius! > b.radius! ? [a, b] : [b, a];
    const solid = mesh && boss(mesh, out) && !boss(mesh, hole) && meets(mesh, out, hole, (at) => unit(sub(on(out, at), at)));
    return { label: solid ? '벽 두께' : '반지름 차이', value, approx: off > near };
  }
  return null;
}
