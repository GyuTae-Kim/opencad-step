/**
 * 전에 만든 부품 찾기의 셈(617차 — 순수, DOM 없음. 워커 made.worker.ts): 부품 두 개가 같은 것인지 · 거울 짝인지 · 배율만 다른지 · 조금 다른지와 무엇이 몇 mm 다른지. 두 파일 견주기(566차 compareparts.ts)의 모양 견줌을 그대로 쓴다.
 *
 * - 먼저 자리와 돌림에 상관없는 값(요약: 부피 · 넓이 · 주관성 모멘트 · 면의 종류와 반지름마다의 넓이)으로 추린다. 그 값이 같다는 것만으로 같다고 하지 않는다: 남은 것은 면을 맞춰 겹쳐 놓고 면마다 거리를 잰다
 * - 거울 짝은 겹쳐지지 않을 때만 거울에 비춰 본다: 스스로 대칭인 부품은 거울이 곧 자기라 같은 것이다
 * - 조금 다른 것은 그대로와 거울에 비춘 것 가운데 더 같은 쪽에서 달라진 면(facediff.ts)을 말한다. 같은 정도는 겉넓이로 세고, 달라진 면은 바뀐 만큼만 뺀다(SPAN):
 *   면을 통째로 빼면 두께만 0.1 mm 다른 판이 반이나 다른 것이 된다
 * - 요약은 작아서 브라우저에 남겨 둘 수 있다. 남긴 요약으로 거르는 것과 읽은 것으로 거르는 것이 같은 함수라 답이 갈리지 않는다
 *
 * 일의 양: 파일 하나를 읽는 것과, 찾을 부품 × 그 파일의 부품만큼 요약을 견주는 것(수십 개의 수), 추려진 짝마다 겹쳐 보기 한두 번. 길이는 mm
 */
import type { SpecLine } from '../attrdiff';
import type { PartKind } from '../compareparts';
import { diffFaces, type DiffSide, type FaceDiff, type FaceLine, type FaceRef } from '../facediff';
import { carriers, skinPoses } from '../facepose';
import { add, addScaled, cross, dot, identity, invert, len, type M4, mul, normalize, scale, sub, transformPoint, type V3 } from '../math';
import { diffSkins, type SkinDiff } from '../meshskin';
import { bodyShape, type Doubt, findPose, fits, type Group, joinShapes, movedShape, nearFree, pointsOn, SAME, type Shape, skinOf, turnGroup, UNSURE, volumeOf } from '../shapesame';
import { symEigen3 } from './physics';

/** 자리와 돌림에 상관없는 값들 */
export interface Print {
  /** 부피. 닫히지 않은 그물이면 0(모름) */
  V: number;
  A: number;
  /** 무게중심에서 가장 먼 점. 모르면 0 */
  R: number;
  /** 주관성 모멘트(부피의 2차 모멘트의 고윳값). 그물이면 쓰지 않는다 */
  S: V3;
  /** [종류와 안팎, 반지름(평면은 0, 원뿔은 반각의 탄젠트), 넓이]. 자유 곡면은 한데 */
  faces: [kind: number, r: number, area: number][];
  /** 삼각형으로만 적은 바디가 들었다 */
  mesh?: true;
  /** 셈하지 못한 바디의 수 */
  lost?: number;
}
const FREE = 10;
/** 그물이 든 모양의 가장 먼 점: 겉의 중심이 아니라 부피의 중심에서(정확한 면과 견주려면) */
function reachOf(s: Shape): number {
  if (!s.mid) return 0;
  let far = 0;
  for (const { job, xf } of s.bodies) for (let i = 0; i < job.I.length; i++) {
    const k = job.I[i]! * 3;
    far = Math.max(far, len(sub(transformPoint(xf, [job.P[k]!, job.P[k + 1]!, job.P[k + 2]!]), s.mid)));
  }
  return far;
}
const roundTo = (v: number, n = 9): number => Number(v.toPrecision(n));
export function printOf(s: Shape): Print {
  const [x, y, z, p, q, r] = s.S;
  const faces = s.groups.map((g): Print['faces'][number] => [g.k * 2 + (g.sg > 0 ? 1 : 0), roundTo(g.k === 0 ? 0 : g.k === 2 ? g.ta : g.k === 4 ? g.r2 : g.r), roundTo(g.k === 4 ? g.T : g.A)]);
  const own = s.groups.reduce((n, g) => n + (g.k === 4 ? g.T : g.A), 0);
  const area = s.skin ? (s.skin.length === s.bodies.length ? s.V : s.area) : s.area;
  if (s.free.length) faces.push([FREE, 0, roundTo(Math.max(0, area - own))]);
  const V = volumeOf(s);
  return { V: V > 0 ? roundTo(V) : 0, A: roundTo(area), R: roundTo(s.skin ? reachOf(s) : s.R), S: symEigen3([x, p, r, p, y, q, r, q, z]).values.map((v) => roundTo(v)) as V3, faces, ...(s.skin ? { mesh: true as const } : {}), ...(s.lost ? { lost: s.lost } : {}) };
}

/** 같은 종류 · 같은 반지름의 면들이 나눠 가질 수 있는 가장 큰 넓이 ÷ 큰 쪽의 겉넓이. 겹쳐 놓았을 때 같은 면의 몫은 이보다 클 수 없다(넓은 것끼리 짝지을 때 가장 크다) */
export function common(p: Print, q: Print, gap: number): number {
  const most = Math.max(p.A, q.A);
  if (!(most > 0)) return 0;
  if (p.mesh || q.mesh) return Math.min(p.A, q.A) / most;
  const by = new Map<number, { side: 0 | 1; r: number; a: number }[]>();
  [p, q].forEach((x, side) => x.faces.forEach(([k, r, a]) => (by.get(k) ?? by.set(k, []).get(k)!).push({ side: side as 0 | 1, r, a })));
  let sum = 0;
  for (const [k, l] of by) {
    // 원뿔의 r은 각이다: 그 부품의 크기만큼 떨어진 데서 거리로
    const near = (k >> 1 === 2 ? gap / Math.max(p.R, q.R, gap) : gap) * 1.001;
    l.sort((x, y) => x.r - y.r);
    for (let i = 0; i < l.length; ) {
      let j = i + 1;
      while (j < l.length && l[j]!.r - l[j - 1]!.r <= near) j++;
      const [a, b] = ([0, 1] as const).map((side) => l.slice(i, j).flatMap((x) => (x.side === side ? [x.a] : [])).sort((x, y) => y - x)) as [number[], number[]];
      for (let n = 0; n < Math.min(a.length, b.length); n++) sum += Math.min(a[n]!, b[n]!);
      i = j;
    }
  }
  return Math.min(1, sum / most);
}
/** 달라진 면을 모두 다른 것으로 세는 데: 부품 크기(가장 먼 점까지의 두 배)의 5%보다 더 바뀌었을 때. 그보다 덜 바뀌었으면 그 비만큼만 뺀다(앱이 정한 값) */
export const SPAN = 0.05;
const spanOf = (p: Print, q: Print): number => SPAN * 2 * Math.max(p.R, q.R);
/**
 * 같은 정도가 이보다 클 수 없다: 면마다 상대에서 반지름이 가장 가까운 면이 모두 짝이 되고, 넓이는 넓은 것끼리 맞는다고 친다.
 * 반지름만 조금 다른 것(축의 지름)을 거르지 않으려고 common보다 넉넉하다
 */
function most(p: Print, q: Print, gap: number): number {
  const span = spanOf(p, q);
  const top = Math.max(p.A, q.A);
  if (p.mesh || q.mesh || !(span > gap) || !(top > 0)) return common(p, q, gap);
  const R = Math.max(p.R, q.R);
  /** p의 면마다 가장 가까운 q의 면 */
  const fit = (x: Print, y: Print): number => {
    const by = new Map<number, number[]>();
    for (const [k, r] of y.faces) (by.get(k) ?? by.set(k, []).get(k)!).push(r);
    for (const l of by.values()) l.sort((a, b) => a - b);
    return x.faces.reduce((n, [k, r, a]) => {
      const l = by.get(k);
      if (!l) return n;
      let [lo, hi] = [0, l.length];
      while (lo < hi) { const m = (lo + hi) >> 1; if (l[m]! < r) lo = m + 1; else hi = m; }
      const d = Math.min(...[l[lo - 1], l[lo]].map((v) => (v === undefined ? Infinity : Math.abs(v - r)))) * (k >> 1 === 2 ? R : 1);
      return n + a * (d <= gap ? 1 : Math.max(0, 1 - d / span));
    }, 0);
  };
  return Math.min(common(p, q, span), fit(p, q) / top, fit(q, p) / top);
}
/** 배율: 부피의 비에서. 같은 크기면 1 */
function ratioOf(c: Print, t: Print): number {
  const s = c.V > 0 && t.V > 0 ? Math.cbrt(t.V / c.V) : Math.sqrt(t.A / c.A);
  return Number.isFinite(s) && s > 0 ? s : 1;
}
/** 요약만으로 볼 때 같을 수 있는지(거울 짝도), 배율만 다를 수 있는지, 같은 정도가 얼마까지일 수 있는지 */
export function chance(c: Print, t: Print, gap: number): { same: boolean; scaled: boolean; share: number } {
  const slack = 4 * gap * Math.max(c.A, t.A) + 1e-6 * t.V;
  const rough = c.mesh || t.mesh ? 0.03 : 0;
  const near = (a: number, b: number, by: number): boolean => Math.abs(a - b) <= by + rough * Math.max(a, b);
  const same = (c.lost ?? 0) === (t.lost ?? 0) && (!c.V || !t.V || near(c.V, t.V, slack)) && (!c.R || !t.R || Math.abs(c.R - t.R) <= 4 * gap + (rough + 1e-6) * t.R + slack / Math.max(t.A, 1e-9));
  const k = ratioOf(c, t);
  // 배율은 넓이와 관성까지 맞아야 한다
  const by = Math.max(2e-3, rough);
  const scaled = !same && !c.lost && !t.lost && Math.abs(k - 1) > 1e-3 && Math.abs(c.A * k * k - t.A) <= by * t.A && (!c.R || !t.R || Math.abs(c.R * k - t.R) <= 0.02 * t.R) && (c.mesh || t.mesh || c.S.every((v, i) => Math.abs(v * k ** 5 - t.S[i]!) <= 0.02 * t.S[2]));
  return { same, scaled, share: most(c, t, gap) };
}
/** 볼 것이 있는지. share는 「같은 정도가 이만큼 넘는 것까지」(1이면 조금 다른 것은 보지 않는다) */
export const worth = (c: Print, t: Print, gap: number, share: number): boolean => {
  const x = chance(c, t, gap);
  return x.same || x.scaled || (share < 1 && x.share >= share);
};

export type HitKind = 'same' | 'mirror' | 'scaled' | 'doubt' | 'near';
export interface Hit {
  kind: HitKind;
  /** 배율이 다르거나 조금 다른데 거울에 비춘 것 */
  mirror?: true;
  scale?: number;
  /** 같은 정도(0 ~ 1) */
  share: number;
  /** 겹쳐 놓았을 때 가장 멀리 벌어진 거리 */
  off?: number;
  /** 그물의 거리로만 견줬다 */
  mesh?: true;
  /** 그 파일의 모양 좌표 → 지금 부품의 모양 좌표 */
  T: M4;
  lines: FaceLine[];
  trims: number;
  many?: true;
  why?: 'pose' | 'none';
  /** 그물의 달라진 자리 */
  skin?: SkinDiff;
  /** 짝지은 면들(facediff.ts) */
  links?: FaceDiff['links'];
}
const MIRROR = ((): M4 => { const M = identity(); M[0] = -1; return M; })();
const sized = (s: number): M4 => { const M = identity(); M[0] = M[5] = M[10] = s; return M; };
/** 크게 늘린 모양. 작은 부품은 같은 자리로 치는 거리가 크기에 견주어 넓어 다른 면끼리 한 묶음이 되기도 한다(5 mm 부품을 25.4배 하면 0.003 mm가 0.08 mm): 늘린 크기에서 다시 묶는다 */
function grown(c: DiffSide, s: number): Shape {
  const S = sized(s);
  const plain = (): Shape => movedShape(c.shape, S, s);
  if (s < 1.5 || c.shape.skin) return plain();
  const list = c.solids.map((x, i) => {
    const b = c.shape.bodies[i]!;
    const one = bodyShape(b.job, x.faces, x.mesh.origin ?? [0, 0, 0], b.s * s, (b.s * s) / x.k);
    return one && movedShape(one, mul(mul(S, b.xf), one.bodies[0]!.inv));
  });
  const known = list.flatMap((x) => (x ? [x] : []));
  return known.length < list.length || !known.length ? plain() : known.length > 1 ? joinShapes(known, 0) : known[0]!;
}
const eased = new WeakMap<Shape, Shape>();
/** 같다고 볼 거리를 넣은 모양. 찾을 부품은 파일마다 다시 쓰므로 하나를 둔다(겹쳐 보는 표가 여기에 붙는다) */
function loose(s: Shape, gap: number): Shape {
  if (s.tol >= gap) return s;
  const had = eased.get(s);
  if (had?.tol === gap) return had;
  const x = { ...s, tol: gap };
  eased.set(s, x);
  return x;
}

/**
 * 겹친 자리를 다듬는다: 짝이 된 면들이 서로의 식 위에 놓이게 아주 조금 돌리고 옮긴다(작은 움직임 여섯의 최소제곱). 겹치는 자리는 같다고 볼 거리만큼 어긋난 채 찾아져,
 * 다듬지 않으면 옮겨진 구멍의 거리가 그만큼 틀린다(0.500 mm를 0.503 mm로 적었다)
 */
function fine(a: Shape, b: Shape, T0: M4): M4 {
  const at = carriers(b, b.tol);
  const size = Math.max(b.R, 1e-9);
  let T = T0;
  for (let turn = 0; turn < 3; turn++) {
    const [N, r] = [new Float64Array(36), new Float64Array(6)];
    const row = (p: V3, n: V3, off: number, w: number): void => {
      const x = [...cross(sub(p, b.C), n).map((v) => v / size), ...n];
      for (let i = 0; i < 6; i++) {
        r[i] = r[i]! - w * x[i]! * off;
        for (let j = 0; j < 6; j++) N[i * 6 + j] = N[i * 6 + j]! + w * x[i]! * x[j]!;
      }
    };
    for (const g0 of a.groups) {
      const g = turnGroup(g0, T);
      const h = at.on(g, 2)[0];
      if (!h || g.k === 4 || Math.min(g.T, h.T) < 0.02 * Math.max(g.T, h.T)) continue;
      const w = Math.sqrt(Math.min(g.T, h.T));
      const side = normalize(cross(h.a, Math.abs(h.a[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0]));
      const up = cross(h.a, side);
      const span = Math.min(g.R, h.R);
      if (g.k === 3) for (const n of [side, up, h.a]) row(g.q, n, dot(sub(g.q, h.q), n), w);
      // 평면은 그 면의 세 점이, 원기둥 · 원뿔은 축의 두 점이 상대의 것 위에
      else if (g.k === 0) for (const [u, v] of [[1, 0], [-0.5, 0.87], [-0.5, -0.87]] as const) {
        const e = addScaled(g.K, addScaled(scale(side, u), up, v), span);
        const p = addScaled(e, g.a, dot(sub(g.q, e), g.a) / (dot(g.a, g.a) || 1));
        row(p, h.a, dot(sub(p, h.q), h.a), w);
      } else for (const z of [-1, 1]) {
        const p = addScaled(g.q, g.a, z * span);
        for (const n of [side, up]) row(p, n, dot(sub(p, h.q), n), w);
      }
    }
    const d = solve6(N, r);
    if (!d) return T;
    const turnBy = scale([d[0]!, d[1]!, d[2]!], 1 / size);
    const l = len(turnBy);
    if (l > 0.05) return T0;
    const [c, s, k] = [Math.cos(l), Math.sin(l), l > 0 ? scale(turnBy, 1 / l) : ([1, 0, 0] as V3)];
    const D = identity();
    for (let j = 0; j < 3; j++) {
      const e: V3 = [+(j === 0), +(j === 1), +(j === 2)];
      const q = add(add(scale(e, c), scale(cross(k, e), s)), scale(k, dot(k, e) * (1 - c)));
      [D[j * 4], D[j * 4 + 1], D[j * 4 + 2]] = q;
    }
    const o = add(sub(b.C, [0, 1, 2].map((i) => D[i]! * b.C[0] + D[4 + i]! * b.C[1] + D[8 + i]! * b.C[2]) as V3), [d[3]!, d[4]!, d[5]!]);
    [D[12], D[13], D[14]] = o;
    T = mul(D, T);
  }
  return T;
}
/** 대칭 행렬(6 × 6)의 답. 정해지지 않는 움직임(축 둘레의 돌림)은 0에 가깝게 둔다 */
function solve6(N: Float64Array, r: Float64Array): number[] | null {
  let most = 0;
  for (let i = 0; i < 6; i++) most = Math.max(most, N[i * 7]!);
  if (!(most > 0)) return null;
  const A = Array.from({ length: 6 }, (_, i) => [...Array.from({ length: 6 }, (_, j) => N[i * 6 + j]! + (i === j ? 1e-9 * most : 0)), r[i]!]);
  for (let i = 0; i < 6; i++) {
    let k = i;
    for (let j = i; j < 6; j++) if (Math.abs(A[j]![i]!) > Math.abs(A[k]![i]!)) k = j;
    [A[i], A[k]] = [A[k]!, A[i]!];
    if (!(Math.abs(A[i]![i]!) > 0)) return null;
    for (let j = 0; j < 6; j++) if (j !== i) {
      const f = A[j]![i]! / A[i]![i]!;
      for (let c = i; c < 7; c++) A[j]![c] = A[j]![c]! - f * A[i]![c]!;
    }
  }
  return A.map((x, i) => x[6]! / x[i]!);
}

/** 면의 거리: 옮긴 a의 면마다 꼭짓점들이 짝이 된 b의 곡면에서 가장 멀리 떨어진 것 */
function apart(a: Shape, b: Shape, T: M4, gap: number): number {
  const at = carriers(b, Math.max(b.tol, gap));
  let far = 0;
  const off = (g: Group, p: V3): number => {
    const w = sub(p, g.q);
    const z = dot(w, g.a);
    const rho = len(cross(w, g.a));
    return Math.abs(g.k === 0 ? z : g.k === 3 ? len(w) - g.r : g.k === 4 ? Math.hypot(rho - g.r, z) - g.r2 : (rho - g.r - z * g.ta) / Math.hypot(1, g.ta));
  };
  for (const g of a.groups) {
    const list = at.on(turnGroup(g, T), 2);
    if (!list.length) continue;
    let worst = 0;
    for (const [body, f] of g.at) {
      const { job, xf } = a.bodies[body]!;
      const M = mul(T, xf);
      for (let i = job.faceTri[f]! * 3; i < job.faceTri[f + 1]! * 3; i++) {
        const k = job.I[i]! * 3;
        const p = transformPoint(M, [job.P[k]!, job.P[k + 1]!, job.P[k + 2]!]);
        worst = Math.max(worst, list.reduce((m, h) => Math.min(m, off(h, p)), Infinity));
      }
    }
    far = Math.max(far, worst);
  }
  // 자유 곡면은 되짚어 재는 것이 비싸다: 몇 단계의 거리로 가른다
  for (const f of a.free) {
    const points = pointsOn(a, f).map((p) => transformPoint(T, p));
    const last = {};
    far = Math.max(far, [1e-3, 3e-3, gap, 2 * gap, 4 * gap].find((e) => e >= far && points.every((p) => nearFree(b, p, e, b.groups, last))) ?? 5 * gap);
  }
  return far;
}
const areas = new WeakMap<Shape, Map<string, number>>();
/** 면마다의 넓이 */
export function areaOf(s: Shape, list: readonly FaceRef[]): number {
  let m = areas.get(s);
  if (!m) {
    areas.set(s, (m = new Map()));
    s.bodies.forEach(({ job, s: k }, b) => {
      for (let f = 0; f + 1 < job.faceTri.length; f++) {
        let n = 0;
        for (let i = job.faceTri[f]! * 3; i < job.faceTri[f + 1]! * 3; i += 3) {
          const [p, q, r] = [0, 1, 2].map((c) => { const v = job.I[i + c]! * 3; return [job.P[v]!, job.P[v + 1]!, job.P[v + 2]!] as V3; }) as [V3, V3, V3];
          n += len(cross(sub(q, p), sub(r, p))) / 2;
        }
        m!.set(`${b}/${f}`, n * k * k);
      }
    });
  }
  return list.reduce((n, [b, f]) => n + (m!.get(`${b}/${f}`) ?? 0), 0);
}
const wholeOf = (s: Shape): number => { areaOf(s, []); return [...areas.get(s)!.values()].reduce((n, v) => n + v, 0); };
const spotArea = (l: readonly (readonly V3[])[]): number => l.reduce((n, q) => { let m = 0; for (let i = 1; i + 1 < q.length; i++) m += len(cross(sub(q[i]!, q[0]!), sub(q[i + 1]!, q[0]!))) / 2; return n + m; }, 0);

export interface Want {
  gap: number;
  /** 같은 정도가 이만큼 넘는 것까지. 1이면 조금 다른 것은 보지 않는다 */
  share: number;
}
/** 그 파일의 부품 c가 지금의 부품 t와 어떤지. 볼 것이 없으면 null */
export function look(c: DiffSide, t: DiffSide, { gap, share }: Want, prints: { c: Print; t: Print } = { c: printOf(c.shape), t: printOf(t.shape) }): Hit | null {
  const may = chance(prints.c, prints.t, gap);
  const b = loose(t.shape, gap);
  const mesh = prints.c.mesh || prints.t.mesh ? { mesh: true as const } : {};
  const plain = { lines: [], trims: 0, ...mesh };
  const big = new Map<number, Shape>();
  /** a(옮기기 앞의 배율 · 거울 M)를 겹쳐 본다. 면이 그만큼 안에 모두 겹치면 답 */
  const onto = (M: M4, s: number, mirror: boolean): Hit | null => {
    const own = s === 1 ? c.shape : (big.get(s) ?? big.set(s, grown(c, s)).get(s)!);
    const a = loose(mirror ? movedShape(own, MIRROR) : own, gap);
    const p = findPose(a, b);
    const flip = mirror ? mul(MIRROR, M) : M;
    const T = mul(p.T, flip);
    if (p.fit === UNSURE) return { kind: 'doubt', share: may.share, T, ...plain, ...(p.gap ? { off: p.gap } : {}), ...(mirror ? { mirror: true as const } : {}) };
    if (p.fit !== SAME) return null;
    if (a.skin || b.skin) {
      const doubt: Doubt = { gap: 0 };
      fits(a, b, p.T, 2, doubt, true);
      return { kind: 'same', share: 1, T, ...plain, ...(doubt.gap ? { off: doubt.gap } : {}) };
    }
    const P = fine(a, b, p.T);
    const off = Math.max(apart(a, b, P, gap), apart(b, a, invert(P)!, gap));
    return off <= gap * (1 + 1e-9) ? { kind: 'same', share: 1, off, T: mul(P, flip), ...plain } : null;
  };
  let unsure: Hit | null = null;
  if (may.same) for (const mirror of [false, true]) {
    const x = onto(identity(), 1, mirror);
    if (x?.kind === 'doubt') unsure ??= x;
    else if (x) return mirror ? { ...x, kind: 'mirror' } : x;
  }
  if (may.scaled) {
    // 자릿수를 줄여 적은 파일은 부피의 비가 조금 어긋난다: 단위의 비나 세 자리의 수로도 그 거리 안에서 겹치면 그 수다
    const raw = ratioOf(prints.c, prints.t);
    const tidy = [...UNITS, Number(raw.toPrecision(3))].filter((v) => Math.abs(raw / v - 1) < 1e-3);
    for (const s of new Set([...tidy, raw])) for (const mirror of [false, true]) {
      const x = onto(sized(s), s, mirror);
      if (x && x.kind !== 'doubt') return { ...x, kind: 'scaled', scale: s, ...(mirror ? { mirror: true as const } : {}) };
    }
  }
  /** 거울에 비춰 놓은 자리를, 둘 가운데 하나가 스스로 대칭이면 그대로 돌려 놓은 자리로. 대칭이 아니면 null */
  const plainly = (M: M4): M4 | null => {
    const T = mul(M, MIRROR);
    const own = twin(c.shape, gap);
    if (own) return mul(T, invert(own)!);
    const his = twin(t.shape, gap);
    return his && mul(his, mul(MIRROR, mul(T, MIRROR)));
  };
  if (unsure) {
    const { mirror, ...x } = unsure;
    const T = mirror ? plainly(x.T) : null;
    return T ? { ...x, T } : unsure;
  }
  if (share >= 1 || may.share < share) return null;
  let best: Hit | null = null;
  let posed = false;
  const span = spanOf(prints.c, prints.t);
  for (const mirror of [false, true]) {
    const a = loose(mirror ? movedShape(c.shape, MIRROR) : c.shape, gap);
    const got = a.skin || b.skin ? skins(a, b, span) : faces({ ...c, shape: a }, { ...t, shape: b }, span);
    if (!got) continue;
    posed = true;
    const kept = Math.min(may.share, 1 - (got.lost / (wholeOf(a) + wholeOf(b)) || 0));
    if (kept < share) continue;
    const x: Hit = { kind: 'near', share: kept, ...plain, ...got.hit, T: mirror ? mul(got.hit.T, MIRROR) : got.hit.T, ...(mirror ? { mirror: true as const } : {}) };
    // 그대로 놓은 것과 비슷하면 그대로가 먼저다: 말이 더 적거나, 같은 수의 말로 훨씬 덜 바뀐 것만
    const words = (h: Hit): number => h.lines.length + (h.skin?.spots.length ?? 0);
    if (!best || kept > best.share + 1e-3 || (kept > best.share - 1e-3 && (words(x) < words(best) || (words(x) === words(best) && moveOf(x) < 0.5 * moveOf(best))))) best = x;
  }
  // 둘 가운데 하나가 스스로 대칭이면 거울에 비춘 것은 돌려 놓은 것과 같다: 거울이라고 하지 않고 그 자리에 그대로 놓아 말한다
  if (best?.mirror) {
    const seat = plainly(best.T);
    const a = loose(c.shape, gap);
    const got = seat && (a.skin || b.skin ? skins(a, b, span, seat) : faces({ ...c, shape: a }, { ...t, shape: b }, span, [seat]));
    if (got) best = { kind: 'near', share: Math.min(may.share, 1 - (got.lost / (wholeOf(a) + wholeOf(b)) || 0)), ...plain, ...got.hit };
  }
  // 요약은 거의 같은데 겹쳐 놓을 자리를 정하지 못한 것
  return best ?? (!posed && may.share >= Math.max(share, 0.9) ? { kind: 'near', share: may.share, T: identity(), ...plain, why: 'pose' } : null);
}
const twins = new WeakMap<Shape, { gap: number; T: M4 | null }>();
/** 스스로 대칭인지: 거울에 비춘 것을 제 위에 겹치는 자리(대칭이 아니면 null). 둥근 면을 나눈 그물은 가릴 수 없어도 그 자리를 쓴다 */
function twin(s: Shape, gap: number): M4 | null {
  const had = twins.get(s);
  if (had?.gap === gap) return had.T;
  const p = findPose(loose(movedShape(s, MIRROR), gap), loose(s, gap));
  const T = p.fit === SAME || p.fit === UNSURE ? p.T : null;
  twins.set(s, { gap, T });
  return T;
}
/** 얼마나 바뀌었는지: 옮긴 거리와 바뀐 치수의 합 */
const moveOf = (h: Hit): number => h.lines.reduce((n, l) => n + (l.move ?? 0) + l.was.reduce((m, w) => m + Math.abs(w.a - w.b), 0), 0);
/** 한 줄이 얼마나 다른 것인지(0 ~ 1): 말한 값 가운데 가장 크게 바뀐 것을 span에 견준다. 없어짐 · 더해짐처럼 잴 것이 없으면 모두 */
function lossOf(l: FaceLine, span: number): number {
  if (l.op || l.notes.length || !l.old.length || !l.now.length) return 1;
  const by = [l.move ?? 0, l.gap?.d ?? 0, ((l.turn ?? 0) * Math.PI * span) / (180 * SPAN), ...l.was.map((w) => Math.abs(w.a - w.b) * (w.name === 'angle' || w.name === 'sinkAngle' ? (Math.PI * span) / (180 * SPAN) : 1))];
  const top = Math.max(...by);
  return top > 0 && span > 0 ? Math.min(1, top / span) : 1;
}
/** a의 무게중심과 관성의 축을 b의 것에 맞추는 자리 넷(축마다 앞뒤를 모른다)과, 거기서 한 축의 끝을 맞춘 자리들(지름과 길이가 함께 다른 봉) */
function axisPoses(a: Shape, b: Shape): M4[] {
  const [p, q] = [a, b].map(({ S: [x, y, z, xy, yz, zx] }) => {
    const [u, v] = symEigen3([x, xy, zx, xy, y, yz, zx, yz, z]).vectors;
    return [u, v, cross(u, v)] as const;
  }) as [readonly [V3, V3, V3], readonly [V3, V3, V3]];
  /** 축을 따라 가장 먼 점까지(무게중심에서) */
  const end = (s: Shape, u: V3): number => {
    let far = -Infinity;
    for (const { job, xf } of s.bodies) for (let i = 0; i < job.I.length; i++) far = Math.max(far, dot(sub(transformPoint(xf, [job.P[job.I[i]! * 3]!, job.P[job.I[i]! * 3 + 1]!, job.P[job.I[i]! * 3 + 2]!]), s.C), u));
    return far;
  };
  const own = p.map((u) => [end(a, u), end(a, scale(u, -1))] as const);
  const his = q.map((u) => end(b, u));
  return ([[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]] as const).flatMap((sign) => {
    const T = identity();
    for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) T[j * 4 + i] = sign.reduce((n, k, e) => n + k * p[e]![j]! * q[e]![i]!, 0);
    [T[12], T[13], T[14]] = sub(b.C, transformPoint(T, a.C));
    return [T, ...q.map((u, e) => {
      const M = new Float64Array(T);
      [M[12], M[13], M[14]] = addScaled([T[12]!, T[13]!, T[14]!], u, his[e]! - own[e]![sign[e]! > 0 ? 0 : 1]);
      return M;
    })];
  });
}
/** 달라진 면들과 그 넓이(바뀐 만큼만). 겹쳐 놓을 자리를 정하지 못하면 null */
function faces(a: DiffSide, b: DiffSide, span: number, seats: readonly M4[] = []): { hit: Pick<Hit, 'T' | 'lines' | 'trims' | 'many' | 'why' | 'links'>; lost: number } | null {
  if (a.shape.lost || b.shape.lost) return null;
  let d: FaceDiff = diffFaces(a, b, seats);
  // 지름만 다른 곧은 봉은 겹치는 면이 두 끝뿐이라 면으로는 자리를 정하지 못한다: 무게중심과 관성의 축을 맞춰 본다
  if (d.why === 'pose') d = diffFaces(a, b, axisPoses(a.shape, b.shape));
  if (d.why === 'pose') return null;
  // 다듬은 자리에서 다시. 그 자리에서 말이 늘면(다듬은 것이 틀렸다) 처음 것을 쓴다
  const again = diffFaces(a, b, [fine(a.shape, b.shape, d.T)]);
  if (!again.why && !again.found && again.lines.length <= d.lines.length) d = { ...again, ...(d.many ? { many: true as const } : {}) };
  const lost = d.lines.reduce((n, l) => n + lossOf(l, span) * (areaOf(a.shape, l.old) + areaOf(b.shape, l.now)), 0);
  return { hit: { T: d.T, lines: d.lines, trims: d.trims, ...(d.links ? { links: d.links } : {}), ...(d.many ? { many: true as const } : {}), ...(d.why ? { why: d.why } : {}) }, lost };
}
function skins(a: Shape, b: Shape, span: number, seat?: M4): { hit: Pick<Hit, 'T' | 'skin' | 'why'>; lost: number } | null {
  const [p, q] = [skinOf(a), skinOf(b)];
  if (!p || !q) return null;
  const T = identity();
  [T[12], T[13], T[14]] = sub(b.C, a.C);
  const d = diffSkins(p, q, [...(seat ? [seat] : []), T, ...skinPoses(a, b, T)]);
  if (d.why) return null;
  return { hit: { T: d.T, skin: d, ...(d.spots.length ? {} : { why: 'none' as const }) }, lost: d.spots.reduce((n, s) => n + (s.gap > 0 && span > 0 ? Math.min(1, s.gap / span) : 1) * (spotArea(s.old) + spotArea(s.now)), 0) };
}

/** 배율의 까닭: 단위를 바꾸어 적은 것 */
export type UnitSlip = 'inch' | 'mm' | 'ten' | null;
const UNITS = [25.4, 1 / 25.4, 10, 100, 1000, 0.1, 0.01, 0.001];
export const unitSlip = (s: number): UnitSlip => {
  const is = (v: number): boolean => Math.abs(s / v - 1) < 1e-4;
  return is(25.4) ? 'inch' : is(1 / 25.4) ? 'mm' : UNITS.slice(2).some(is) ? 'ten' : null;
};

/** 파일에 적힌 재질과 치수 · 공차의 다른 것. 한쪽이라도 적지 않은 것은 다르다고 하지 않고 unknown에 */
export function facts(lines: readonly SpecLine[], c: PartKind, t: PartKind, noted: readonly [boolean, boolean]): { spec: SpecLine[]; unknown: ('material' | 'pmi')[] } {
  const material = [c, t].every((x) => x.half.props?.material || x.half.props?.density);
  const pmi = noted.every(Boolean);
  return {
    spec: lines.filter((l) => (l.what === 'material' ? l.was.every((w) => w.a && w.b) : l.what === 'density' ? !!l.rho?.every((v) => v > 0) : l.what === 'dimension' || l.what === 'tolerance' || l.what === 'datum' ? pmi : false)),
    unknown: [...(material ? [] : (['material'] as const)), ...(pmi ? [] : (['pmi'] as const))],
  };
}
