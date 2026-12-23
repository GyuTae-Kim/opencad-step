/**
 * 두 닫힌 입체가 같은 모양인지 B-rep에서 구한 값으로 가린다(566차 — 두 파일 견주기, 순수 · DOM 없음).
 *
 * 그물 · 개체 번호 · 면 차례 · 이음선 자리 · 면을 나눈 꼴은 같은 모양도 파일마다 다르다. 그래서 면을 같은 바탕 곡면(평면 · 원기둥 · 원뿔 · 구 · 원환)끼리 묶고,
 * 묶음마다 곡면의 식과 그 위 넓이의 0 · 1 · 2차 모멘트를 둔다(massprops.ts의 경계 적분을 묶음마다 다른 기준점으로 — x·n이 그 곡면에서 일정한 자리라 넓이 모멘트가 된다).
 * 넓이 모멘트는 더해지는 값이라 면을 어떻게 나누어도 같다. 부피와 관성 모멘트만으로는 모자란다: 정사각 판의 볼트 구멍 넷을 45° 돌려도 그 값은 그대로다.
 *
 * 자유 곡면(회전 · 돌출 · B-스플라인 · 띄운 곡면)은 묶을 식이 없어, 한쪽 곡면 위의 점을 다른 쪽 곡면에 되짚어 거리로 본다(두 방향 모두).
 *
 * 좌표가 다르게 적힌 같은 모양은 강체 옮김으로 맞춘다: 드문 묶음의 방향 · 자리 둘로 돌림을 정하고 모든 묶음을 그 자리에서 다시 견준다. 돌림만 쓰므로 거울상은 맞지 않는다.
 *
 * 삼각형으로만 적은 바디는 곡면의 식이 없어 겉끼리 겹쳐 본다(569차 — meshskin.ts).
 */
import { symEigen3 } from './app/physics';
import { FACE_KINDS, FACE_PARAMS, type FaceTableData } from './brep';
import { BSplineCurve, CompositeCurve, type Curve, PolylineCurve, TrimmedCurve } from './curves';
import { shapeKind } from './facekind';
import { FLUX } from './massprops';
import { add, addScaled, cross, dist, dot, identity, invert, len, type M4, mul, normalize, scale, sub, transformDir, transformPoint, type V3 } from './math';
import { bendOf, fitSkins, makeSkin, mostly, recut, settle, type Skin, spinSkins, twins, weigh } from './meshskin';
import type { NurbsSurface } from './nurbs';
import { faceProps, itemProps, type ItemPropsJob } from './propsjob';
import { BSplineSurface, ExtrusionSurface, OffsetSurface, RevolutionSurface, type Surface } from './surfaces';

/**
 * 같은 자리로 치는 거리(mm). 소수 셋째 자리로 적은 점은 0.87 µm까지, 그런 점 둘로 정한 길이는 1.7 µm까지 어긋나고, 뜻이 있는 가장 작은 손질로 본
 * 지름 0.01 mm는 반지름 5 µm다 — 그 사이
 */
export const SAME_MM = 0.003;
/** 모양 크기에 맞춘 허용 거리: 1.5 mm보다 작은 것은 크기의 1/500, 30 m보다 큰 것은 크기의 1천만분의 1(일곱 자리로 적은 좌표) */
export const sameTol = (size: number): number => Math.max(Math.min(SAME_MM, size / 500), size * 1e-7);

type Six = [number, number, number, number, number, number];
/** 묶음 종류: 평면 · 원기둥 · 원뿔 · 구 · 원환 */
export type Kind = 0 | 1 | 2 | 3 | 4;
const KINDS = ['plane', 'cylinder', 'cone', 'sphere', 'torus'];

/** 같은 바탕 곡면에 놓인 면들 */
export interface Group {
  k: Kind;
  /** 재료가 안쪽(축 · 중심 쪽)이면 1, 구멍 벽처럼 바깥쪽이면 −1. 평면은 늘 1(a가 바깥 법선) */
  sg: 1 | -1;
  /** 반지름(원뿔은 q에서의 반지름, 원환은 큰 반지름) */
  r: number;
  /** 원환의 작은 반지름 */
  r2: number;
  /** 원뿔 반각의 탄젠트(a가 넓어지는 쪽) */
  ta: number;
  a: V3;
  /** 곡면의 기준점: 평면은 K, 원기둥 · 원뿔은 K에서 축에 내린 발, 구 · 원환은 중심 */
  q: V3;
  /** 넓이 중심(원환은 중심) */
  K: V3;
  /** 넓이(원환은 x·n으로 무게를 준 넓이) */
  A: number;
  /** K 기준 1차(원환만 0이 아니다) · 2차 모멘트(xx · yy · zz · xy · yz · zx) */
  m1: V3;
  m2: Six;
  /** 경계 길이와 K에서 가장 먼 점까지의 거리 */
  P: number;
  R: number;
  /** 삼각형으로 어림한 넓이(허용 오차를 정하는 데만) */
  T: number;
  /** 넓이의 적분 어림 오차 */
  err: number;
  /** [바디, 면] */
  at: [number, number][];
}

/** 모양에 든 바디: 적분 거리와 항목 좌표 → 모양 좌표(mm) */
export interface Body {
  job: ItemPropsJob;
  xf: M4;
  inv: M4;
  /** 항목 단위 1이 몇 mm */
  s: number;
}

export interface Shape {
  bodies: Body[];
  groups: Group[];
  free: [number, number][];
  /** 셈하지 못한 바디 수 */
  lost: number;
  V: number;
  /** 부피 어림 오차 */
  bound: number;
  C: V3;
  /** C 기준 2차 모멘트 */
  S: Six;
  /** 겉넓이(자유 곡면은 근삿값) */
  area: number;
  /** C에서 가장 먼 점까지의 거리 */
  R: number;
  tol: number;
  /**
   * 삼각형으로만 적은 바디들(569차). 열려 있을 수 있고 나눈 꼴에 흔들리지 않는 것은 겉넓이라, 그 바디의 몫은 V · C · S가 부피가 아니라 겉넓이의 것이고
   * area는 그 테두리 길이, bound는 둥근 면을 다르게 나눌 때 달라질 수 있는 넓이다
   */
  skin?: number[];
  /** skin이 있을 때의 부피(닫히지 않은 바디가 있으면 NaN)와 그 중심 */
  vol?: number;
  mid?: V3;
}
/** 부피(mm³). 모르면 NaN */
export const volumeOf = (s: Shape): number => s.vol ?? s.V;

/** 0 같다 · 1 셈의 오차가 커서 모른다 · 2 다르다 */
export type Fit = 0 | 1 | 2;
export const SAME = 0;
export const UNSURE = 1;
export const DIFFERENT = 2;

/** 값이 가까운 것 찾기: 값마다 칸으로 나눠 담고, 찾을 때 허용 안의 이웃 칸까지 본다 */
export class Near<T> {
  private readonly at = new Map<string, T[]>();
  constructor(private readonly cell: readonly number[], private readonly reach = 1) {}
  add(v: readonly number[], x: T): void {
    const k = v.map((n, i) => Math.floor(n / this.cell[i]! + 0.37)).join();
    const l = this.at.get(k);
    if (l) l.push(x);
    else this.at.set(k, [x]);
  }
  /** eps(칸의 reach배까지) 안에 있을 수 있는 것 모두 */
  find(v: readonly number[], eps: readonly number[]): T[] {
    let keys = [''];
    v.forEach((n, i) => {
      const c = this.cell[i]!;
      const e = Math.min(eps[i]!, c * this.reach);
      const [lo, hi] = [Math.floor((n - e) / c + 0.37), Math.floor((n + e) / c + 0.37)];
      const next: string[] = [];
      for (let j = lo; j <= hi; j++) for (const k of keys) next.push(i ? `${k},${j}` : `${j}`);
      keys = next;
    });
    return keys.flatMap((k) => this.at.get(k) ?? []);
  }
}

const outer = (a: V3, b: V3): Six => [a[0] * b[0], a[1] * b[1], a[2] * b[2], (a[0] * b[1] + a[1] * b[0]) / 2, (a[1] * b[2] + a[2] * b[1]) / 2, (a[2] * b[0] + a[0] * b[2]) / 2];
const addSix = (a: Six, b: Six, k = 1): Six => a.map((v, i) => v + b[i]! * k) as Six;
/** 모멘트의 기준점을 K에서 K − d로 */
const shift = (w: number, m1: V3, m2: Six, d: V3): [V3, Six] => [addScaled(m1, d, w), addSix(addSix(m2, outer(m1, d), 2), outer(d, d), w)];
/** 돌림(3×3 부분) Q로 Q S Qᵀ */
function turnSix(M: M4, S: Six): Six {
  const full = [[S[0], S[3], S[5]], [S[3], S[1], S[4]], [S[5], S[4], S[2]]];
  const at = (i: number, j: number): number => {
    let s = 0;
    for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) s += M[a * 4 + i]! * full[a]![b]! * M[b * 4 + j]!;
    return s;
  };
  return [at(0, 0), at(1, 1), at(2, 2), at(0, 1), at(1, 2), at(2, 0)];
}
const worst = (a: readonly number[], b: readonly number[]): number => a.reduce((m, v, i) => Math.max(m, Math.abs(v - b[i]!)), 0);

/** 정점 p들이 한 평면에 놓이면 그 평면(삼각형 방향의 법선) */
function flatOf(p: readonly V3[], tol: number): { a: V3; o: V3 } | null {
  let n: V3 = [0, 0, 0];
  for (let i = 0; i + 2 < p.length; i += 3) n = add(n, cross(sub(p[i + 1]!, p[i]!), sub(p[i + 2]!, p[i]!)));
  const a = normalize(n);
  return len(a) > 0 && p.every((x) => Math.abs(dot(sub(x, p[0]!), a)) <= tol) ? { a, o: p[0]! } : null;
}

/** 새 묶음을 더하거나 같은 곡면의 묶음에 합친다 */
export class Groups {
  readonly list: Group[] = [];
  private readonly near = new Near<Group>([1, 1e-2, 1e-2, 1e-2, 0.5, 0.5, 0.5]);
  constructor(private readonly c: V3, private readonly tol: number) {}
  /** 합치지 않고 찾기만 할 묶음(567차) */
  put(g: Group): void {
    this.near.add(this.key(g), g);
  }
  /** g와 같은 곡면의 묶음들 */
  on(g: Group, slack: number): Group[] {
    const lever = this.tol * slack + 2e-6 * dist(g.q, this.c);
    // 방향의 부호를 정하는 자리(성분이 0에 가까운 축)에 걸치면 거꾸로 적혔을 수 있다
    const both = g.k === 1 || g.k === 4 ? [g, { ...g, a: scale(g.a, -1) }] : [g];
    const e = Math.min(1e-2, 1e-5 + (this.tol * slack) / Math.max(g.R, this.tol));
    return [...new Set(both.flatMap((x) => this.near.find(this.key(x), [0, e, e, e, lever, lever, lever])))].filter((h) => onSame(g, h, this.tol, slack));
  }
  /** 곡면을 가리키는 값: 종류, 방향(부호 없는 것은 한쪽으로), 기준점에서 축 · 평면에 내린 발(구 · 원환은 중심) */
  private key(g: Group): number[] {
    const flip = (g.k === 1 || g.k === 4) && (Math.abs(g.a[0]) > 1e-3 ? g.a[0] < 0 : Math.abs(g.a[1]) > 1e-3 ? g.a[1] < 0 : g.a[2] < 0);
    const w = sub(this.c, g.q);
    const foot = g.k === 0 ? scale(g.a, -dot(w, g.a)) : g.k < 3 ? sub(addScaled(g.q, g.a, dot(w, g.a)), this.c) : sub(g.q, this.c);
    return [g.k * 2 + (g.sg > 0 ? 1 : 0), ...(g.k === 3 ? [0, 0, 0] : flip ? scale(g.a, -1) : g.a), ...foot];
  }
  add(g: Group): void {
    const key = this.key(g);
    const lever = this.tol + 2e-6 * dist(g.q, this.c);
    const same = this.near.find(key, [0, 1e-5, 1e-5, 1e-5, lever, lever, lever]).find((h) => onSame(g, h, this.tol, 1) && onSame(h, g, this.tol, 1));
    if (!same) {
      this.list.push(g);
      this.near.add(key, g);
      return;
    }
    const w = same.A + g.A;
    const K = same.k === 4 ? same.K : scale(add(scale(same.K, same.A), scale(g.K, g.A)), 1 / w);
    const [a, b] = [same, g].map((x) => shift(x.A, x.m1, x.m2, sub(x.K, K))) as [[V3, Six], [V3, Six]];
    same.R = Math.max(same.R + dist(same.K, K), g.R + dist(g.K, K));
    if (same.k < 3) {
      const q = same.k === 0 ? K : addScaled(same.q, same.a, dot(sub(K, same.q), same.a));
      if (same.k === 2) same.r += dot(sub(q, same.q), same.a) * same.ta;
      same.q = q;
    }
    Object.assign(same, { K, A: w, m1: same.k === 4 ? add(a[0], b[0]) : [0, 0, 0], m2: addSix(a[1], b[1]), P: same.P + g.P, T: same.T + g.T, err: same.err + g.err });
    for (const f of g.at) same.at.push(f);
  }
}

/** g의 곡면이 h의 곡면과 같은 자리에 있는지(넓이는 보지 않는다) */
export function onSame(g: Group, h: Group, tol: number, slack: number): boolean {
  if (g.k !== h.k || g.sg !== h.sg) return false;
  const eps = tol * slack;
  const d = sub(g.q, h.q);
  if (g.k === 3) return Math.abs(g.r - h.r) <= tol && len(d) <= eps;
  if (len(cross(g.a, h.a)) * Math.max(g.R, h.R) > eps + 1e-9 * h.R || ((g.k === 0 || g.k === 2) && dot(g.a, h.a) < 0)) return false;
  const along = dot(d, h.a);
  if (g.k === 0) return Math.abs(along) <= eps;
  if (g.k === 4) return Math.abs(g.r - h.r) <= tol && Math.abs(g.r2 - h.r2) <= tol && len(d) <= eps;
  if (len(addScaled(d, h.a, -along)) > eps) return false;
  return g.k === 1 ? Math.abs(g.r - h.r) <= tol : Math.abs(g.ta - h.ta) * h.R <= eps && Math.abs(g.r - h.r - along * h.ta) <= eps;
}

/** 경계와 굽은 곡면의 반지름이 허용 거리만큼 움직일 때 바뀔 수 있는 넓이 */
const slip = (g: Group, h: Group, tol: number): number => tol * (Math.min(g.P, h.P) + (g.k ? (Math.min(g.T, h.T) * 2) / Math.max(g.k === 4 ? g.r2 : g.r, g.R * 1e-2, tol) : 0));
/** 묶음 넓이 중심이 그만큼에 어긋날 수 있는 거리 */
const drift = (g: Group, tol: number): number => (3 * tol * g.P * g.R + 2 * g.err * g.R) / Math.max(Math.abs(g.A), 1e-30);
/** 경계가 허용 거리만큼 움직이면 없어질 만큼 좁은 면 */
export const thin = (g: Group, tol: number): boolean => g.T <= tol * g.P;

/** 넓이와 모멘트가 같은지: 경계(와 굽은 곡면의 반지름)가 허용 거리만큼 움직일 때 바뀔 수 있는 양(slip) 안 */
export function areaFit(g: Group, h: Group, tol: number): Fit {
  const e0 = slip(g, h, tol);
  const R = Math.max(g.R, h.R) + tol;
  const d0 = Math.abs(g.A - h.A);
  // 넓이 중심이 다르면 h의 중심에서 다시 잰다
  const [m1, m2] = shift(g.A, g.m1, g.m2, sub(g.K, h.K));
  const [d1, d2] = [worst(m1, h.m1) / R, worst(m2, h.m2) / (R * R)];
  const over = Math.max(d0, d1 / 2, d2 / 3);
  const floor = 1e-9 * h.T;
  return over <= e0 + floor ? SAME : over <= e0 + floor + 2 * (g.err + h.err) ? UNSURE : DIFFERENT;
}

/**
 * 면 하나를 그 바탕 곡면의 묶음으로(모양 좌표). 자유 곡면이면 넓이만, 셈할 수 없으면 null. mm는 항목 단위 1, tableMm는 면 표 단위 1이 몇 mm인지
 */
export function faceGroup(job: ItemPropsJob, t: FaceTableData, f: number, origin: readonly number[], mm: number, tableMm: number): Group | number | null {
  const tol = sameTol(job.diag * mm);
  const vert = (i: number): V3 => [job.P[i * 3]! * mm, job.P[i * 3 + 1]! * mm, job.P[i * 3 + 2]! * mm];
  const [i0, i1] = [job.faceTri[f]! * 3, job.faceTri[f + 1]! * 3];
  const flip = job.flips?.[f] ? -1 : 1;
  const tri: V3[] = [];
  let mid: V3 = [0, 0, 0];
  for (let i = i0; i < i1; i++) {
    const p = vert(job.I[i]!);
    tri.push(p);
    mid = add(mid, p);
  }
  mid = scale(mid, 1 / tri.length);
  if (flip < 0) for (let i = 0; i < tri.length; i += 3) [tri[i + 1], tri[i + 2]] = [tri[i + 2]!, tri[i + 1]!];
  const name = shapeKind(t, f, FACE_KINDS);
  const flat = name === 'polygon' || name === 'unknown' ? flatOf(tri, tol) : null;
  const k = (flat ? 0 : KINDS.indexOf(name)) as Kind | -1;
  const P = t.perimeter?.[f];
  const around = Number.isFinite(P) ? P! * tableMm : job.faces[f]!.loopEdges.reduce((s, l) => s + l.reduce((q, e) => q + e.poly.reduce((m, p, i) => (i ? m + dist(p, e.poly[i - 1]!) : 0), 0), 0), 0) * mm;
  if (k < 0) {
    if (name === 'triangulated' || name === 'unknown' || name === 'polygon' || !job.faces[f]!.surf || !job.faces[f]!.uv) return null;
    return Number.isFinite(t.area?.[f]) ? t.area![f]! * tableMm * tableMm : tri.reduce((s, p, i) => (i % 3 ? s : s + len(cross(sub(tri[i + 1]!, p), sub(tri[i + 2]!, p))) / 2), 0);
  }
  const q = (i: number): number => t.params[f * FACE_PARAMS + i]!;
  const g: Group = {
    k: k as Kind, sg: 1, r: q(0) * tableMm, r2: k === 4 ? q(1) * tableMm : 0, ta: k === 2 ? Math.tan(q(1)) : 0,
    a: flat ? flat.a : normalize([q(2), q(3), q(4)]), q: flat ? flat.o : scale([q(5) + origin[0]!, q(6) + origin[1]!, q(7) + origin[2]!], tableMm),
    K: mid, A: 0, m1: [0, 0, 0], m2: [0, 0, 0, 0, 0, 0], P: around, R: 0, T: 0, err: 0, at: [[0, f]],
  };
  if (g.ta < 0) [g.a, g.ta] = [scale(g.a, -1), -g.ta];
  // 기준점에서 x·n이 일정한 값(w)이 되게: 평면은 바로 아래, 원기둥 · 구는 축 · 중심, 원뿔은 축 위 반지름이 넉넉한 자리. 원환은 중심(무게 준 넓이)
  const size = tri.reduce((m, p) => Math.max(m, dist(p, mid)), 1e-3 * tol);
  let ref = g.q;
  let w = g.r;
  if (k === 0) [ref, w] = [addScaled(addScaled(mid, g.a, dot(sub(g.q, mid), g.a)), g.a, -size), size];
  else if (k < 3) {
    const z = dot(sub(mid, g.q), g.a);
    ref = addScaled(g.q, g.a, z);
    if (k === 2) {
      const r = g.r + z * g.ta;
      const at = Math.max(r, size * 0.2);
      ref = addScaled(ref, g.a, (at - r) / g.ta);
      w = at / Math.hypot(1, g.ta);
    }
  } else if (k === 4) w = Math.abs(g.r) + g.r2;
  // 바깥쪽: 가장 넓은 삼각형의 방향과 곡면의 바깥 방향
  let best = 0;
  for (let i = 0; i < tri.length; i += 3) {
    const n = cross(sub(tri[i + 1]!, tri[i]!), sub(tri[i + 2]!, tri[i]!));
    g.T += len(n) / 2;
    if (k > 0 && len(n) > best) {
      best = len(n);
      const p = sub(scale(add(add(tri[i]!, tri[i + 1]!), tri[i + 2]!), 1 / 3), g.q);
      const out = addScaled(p, g.a, -dot(p, g.a));
      const e = k === 3 ? p : k === 4 ? sub(p, scale(normalize(out), g.r)) : addScaled(normalize(out), g.a, -g.ta);
      g.sg = dot(n, e) >= 0 ? 1 : -1;
    }
  }
  const F = new Float64Array(FLUX);
  const { bound } = faceProps({ ...job, c: scale(ref, 1 / mm) }, f, F);
  const u = (flip * g.sg) / w;
  g.A = F[0]! * mm ** 3 * u;
  g.err = (3 * bound * mm ** 3) / Math.abs(w);
  if (!(k === 4 || g.A > 0) || !Number.isFinite(g.A)) return null;
  const m1 = scale([F[1]!, F[2]!, F[3]!], mm ** 4 * u);
  const m2 = [4, 5, 6, 7, 8, 9].map((i) => F[i]! * mm ** 5 * u) as Six;
  g.K = k === 4 ? g.q : addScaled(ref, m1, 1 / g.A);
  [g.m1, g.m2] = shift(g.A, m1, m2, sub(ref, g.K));
  if (k < 4) g.m1 = [0, 0, 0];
  if (k === 0) g.q = addScaled(g.K, g.a, dot(sub(g.q, g.K), g.a));
  else if (k < 3) {
    const z = dot(sub(g.K, g.q), g.a);
    g.q = addScaled(g.q, g.a, z);
    g.r += z * g.ta;
  }
  g.R = tri.reduce((m, p) => Math.max(m, dist(p, g.K)), 0);
  return g;
}

/** 닫힌 입체 하나의 모양(항목 좌표에서 mm로 바꾼 좌표). mm는 항목 단위 1, tableMm는 면 표 단위 1이 몇 mm인지. 셈할 수 없으면 null */
export function bodyShape(src: ItemPropsJob, t: FaceTableData, origin: readonly number[], mm: number, tableMm: number): Shape | null {
  const tol = sameTol(src.diag * mm);
  // 허용 거리만 한 틈의 부피의 1/1000이면 토막을 더 나누지 않는다(좌표를 반올림한 자유 곡면은 끝까지 나눠도 줄지 않는다)
  const job: ItemPropsJob = { ...src, slack: (1e-3 * tol * src.diag * src.diag) / mm };
  const nf = job.faces.length;
  const flux = new Float64Array(nf * FLUX);
  const [bounds, facet, bent] = [new Float64Array(nf), new Float64Array(nf), new Uint8Array(nf)];
  for (let f = 0; f < nf; f++) {
    const r = faceProps(job, f, flux.subarray(f * FLUX, (f + 1) * FLUX));
    [bounds[f], facet[f], bent[f]] = [r.bound, r.facet, +r.curved];
  }
  const props = itemProps(job, flux, bounds, facet, bent);
  // 곡면 적분을 못 하고 삼각형으로 어림한 부피는 쓰지 않는다. 평평한 면뿐인 입체는 삼각형 값이 곧 정확한 값이다(반올림한 좌표에서 그쪽을 고른다)
  if (!(props[0]! > 0) || !(props[13]! * mm <= 4 * tol * facet.reduce((s, v) => s + v, 0))) return null;
  const k3 = mm ** 3;
  const V = props[0]! * k3;
  const c = scale([props[10]!, props[11]!, props[12]!], mm);
  const M1 = scale([props[1]!, props[2]!, props[3]!], (k3 * mm) / V);
  const C = add(c, M1);
  const S = addSix([4, 5, 6, 7, 8, 9].map((i) => props[i]! * k3 * mm * mm) as Six, outer(M1, M1), -V);
  const groups = new Groups(C, tol);
  const free: [number, number][] = [];
  let area = 0;
  let far = 0;
  for (let f = 0; f < job.faces.length; f++) {
    const [i0, i1] = [job.faceTri[f]! * 3, job.faceTri[f + 1]! * 3];
    if (i1 <= i0) continue;
    for (let i = i0; i < i1; i++) far = Math.max(far, dist([job.P[job.I[i]! * 3]! * mm, job.P[job.I[i]! * 3 + 1]! * mm, job.P[job.I[i]! * 3 + 2]! * mm], C));
    const g = faceGroup(job, t, f, origin, mm, tableMm);
    if (g === null) return null;
    if (typeof g === 'number') {
      free.push([0, f]);
      area += g;
      continue;
    }
    area += Math.abs(g.A);
    groups.add(g);
  }
  const xf = identity();
  xf[0] = xf[5] = xf[10] = mm;
  return { bodies: [{ job, xf, inv: invert(xf)!, s: mm }], groups: groups.list, free, lost: 0, V, bound: props[13]! * k3, C, S, area, R: far, tol };
}

/** 삼각형으로만 적은 바디 하나의 모양. far는 적힌 좌표의 크기(float32로 읽은 값이 그만큼 어긋난다), closed는 삼각형이 틈 없이 맞물렸는지 */
export function skinShape(job: ItemPropsJob, xf: M4, s: number, far: number, closed: boolean): Shape | null {
  return skinOnly([{ job, xf, inv: invert(xf)!, s }], Math.max(sameTol(job.diag * s), 2.1e-7 * far), closed ? undefined : NaN);
}
/** 바디들을 모두 삼각형으로 본 모양. vol을 주면 부피는 그 값이다 */
function skinOnly(bodies: Body[], tol: number, vol?: number): Shape | null {
  const skin = makeSkin(bodies, tol);
  if (!skin) return null;
  const w = weigh(skin);
  const out: Shape = { bodies, groups: [], free: [], lost: 0, V: w.A, bound: bendOf(skin).slack, C: w.C, S: w.S, area: w.rim, R: w.R, tol, skin: bodies.map((_, i) => i), vol: vol ?? w.V, ...(Number.isNaN(vol) ? {} : { mid: w.mid }) };
  skins.set(out, skin);
  return out;
}
const skins = new WeakMap<Shape, Skin | null>();
/** 모양의 겉(only면 삼각형으로만 적은 바디들, 아니면 정확한 면도 화면용 삼각형으로 모두) */
export function skinOf(a: Shape, only = false): Skin | null {
  if (only && a.skin!.length !== a.bodies.length) return part(a);
  let s = skins.get(a);
  if (s === undefined) skins.set(a, (s = makeSkin(a.bodies, a.tol)));
  return s;
}
const parts = new WeakMap<Shape, Skin | null>();
function part(a: Shape): Skin | null {
  let s = parts.get(a);
  if (s === undefined) parts.set(a, (s = makeSkin(a.skin!.map((i) => a.bodies[i]!), a.tol)));
  return s;
}
const flats = new WeakMap<Shape, Shape | null>();
/** 정확한 면으로 적은 모양을 화면용 삼각형으로 본 것(한쪽만 삼각형으로 적은 짝) */
function asSkin(a: Shape): Shape | null {
  if (a.skin?.length === a.bodies.length) return a;
  let s = flats.get(a);
  if (s === undefined) flats.set(a, (s = skinOnly(a.bodies, a.tol, volumeOf(a))));
  return s;
}

export const turnGroup = (g: Group, M: M4): Group => ({ ...g, a: transformDir(M, g.a), q: transformPoint(M, g.q), K: transformPoint(M, g.K), m1: transformDir(M, g.m1), m2: turnSix(M, g.m2) });

const unscaled = (M: M4, s: number): M4 => M.map((v, i) => (i % 4 < 3 && i < 12 ? v / s : v));
/** 배율 s가 든 M = s·Q로 옮긴 묶음 */
export function movedGroup(g: Group, M: M4, s = 1): Group {
  const [Q, s2] = [unscaled(M, s), s * s];
  return {
    ...g, r: g.r * s, r2: g.r2 * s, a: transformDir(Q, g.a), q: transformPoint(M, g.q), K: transformPoint(M, g.K),
    A: g.A * s2, m1: scale(transformDir(Q, g.m1), s ** 3), m2: turnSix(Q, g.m2).map((v) => v * s2 * s2) as Six, P: g.P * s, R: g.R * s, T: g.T * s2, err: g.err * s2,
  };
}
/** 배율 s와 (거울을 넣을 수 있는) 돌림 Q · 옮김을 적용한 모양. M = s·Q */
export function movedShape(a: Shape, M: M4, s = 1): Shape {
  const Q = unscaled(M, s);
  const [s2, s3] = [s * s, s ** 3];
  return {
    bodies: a.bodies.map((b) => {
      const xf = mul(M, b.xf);
      return { job: b.job, xf, inv: invert(xf)!, s: b.s * s };
    }),
    groups: a.groups.map((g) => movedGroup(g, M, s)),
    free: a.free, lost: a.lost, V: a.V * s3, bound: a.bound * s3, C: transformPoint(M, a.C), S: turnSix(Q, a.S).map((v) => v * s3 * s2) as Six, area: a.area * s2, R: a.R * s, tol: sameTol(2 * a.R * s),
    ...(a.skin ? scaledSkin(a, M, s) : {}),
  };
}

/** 삼각형으로만 적은 바디의 값은 넓이 · 길이의 배율을 따른다(정확한 바디와 섞인 모양은 배율 1로만 옮긴다) */
const scaledSkin = (a: Shape, M: M4, s: number): Partial<Shape> => ({
  V: a.V * s * s, bound: a.bound * s * s, S: turnSix(unscaled(M, s), a.S).map((v) => v * s ** 4) as Six, area: a.area * s, tol: Math.max(sameTol(2 * a.R * s), a.tol * s),
  skin: a.skin!, vol: a.vol! * s ** 3, ...(a.mid ? { mid: transformPoint(M, a.mid) } : {}),
});

/** 여러 바디를 한 모양으로 */
export function joinShapes(list: readonly Shape[], lost: number): Shape {
  const V = list.reduce((s, x) => s + x.V, 0);
  const C = scale(list.reduce((s, x) => addScaled(s, x.C, x.V), [0, 0, 0] as V3), 1 / V);
  const R = Math.max(...list.map((x) => x.R + dist(x.C, C)));
  const tol = sameTol(2 * R);
  const groups = new Groups(C, tol);
  const out: Shape = { bodies: [], groups: groups.list, free: [], lost, V, bound: 0, C, S: [0, 0, 0, 0, 0, 0], area: 0, R, tol };
  for (const x of list) {
    const n = out.bodies.length;
    for (const g of x.groups) groups.add({ ...g, at: g.at.map(([b, f]): [number, number] => [b + n, f]) });
    for (const [b, f] of x.free) out.free.push([b + n, f]);
    for (const b of x.bodies) out.bodies.push(b);
    out.S = addSix(out.S, shift(x.V, [0, 0, 0], x.S, sub(x.C, C))[1]);
    out.bound += x.bound;
    out.area += x.area;
    if (x.skin) {
      (out.skin ??= []).push(...x.skin.map((i) => i + n));
      out.tol = Math.max(out.tol, x.tol);
    }
  }
  if (out.skin) {
    const vol = list.reduce((s, x) => s + volumeOf(x), 0);
    out.vol = vol;
    if (vol > 0) out.mid = scale(list.reduce((s, x) => addScaled(s, x.mid ?? x.C, volumeOf(x)), [0, 0, 0] as V3), 1 / vol);
  }
  return out;
}

// ───────────────────────── 자리를 정한 견줌 ─────────────────────────

type UV = readonly [number, number];
/** 매듭 구간을 더 나눈 경계: 방향마다 조절점 수의 두 배쯤 — 조절점 하나를 옮긴 자리의 꼭대기 가까이에 점이 놓인다 */
const split = (at: readonly number[], poles: number): number[] => {
  const k = Math.max(1, Math.round((2 * poles) / Math.max(1, at.length - 1)));
  return at.flatMap((a, i) => (i + 1 < at.length ? Array.from({ length: k }, (_, j) => a + ((at[i + 1]! - a) * j) / k) : [a]));
};
/** 조각마다 식이 다른 곡선의 조각 경계(원뿔 곡선처럼 식이 하나면 빈 목록) */
function curveCells(c: Curve): number[] {
  if (c instanceof BSplineCurve) return split(c.bp, c.nc.basis.n + 1);
  if (c instanceof PolylineCurve) return c.pts.map((_, i) => i);
  if (c instanceof CompositeCurve) return [...c.segs.flatMap((s, k) => [k, ...curveCells(s).filter((t) => t > 0 && t < 1).map((t) => k + t)]), c.segs.length];
  if (!(c instanceof TrimmedCurve)) return [];
  const [at, P] = [curveCells(c.basis), c.basis.period];
  const inner = [...new Set((P ? [-P, 0, P] : [0]).flatMap((d) => at.map((t) => (t + d - c.ta) / (c.tb - c.ta))))].filter((t) => t > 0 && t < 1).sort((x, y) => x - y);
  return at.length ? [0, ...inner, 1] : [];
}
/** 자유 곡면의 u · v 조각 경계 */
function surfCells(s: Surface): [number[], number[]] {
  if (s instanceof OffsetSurface) return surfCells(s.base);
  if (s instanceof RevolutionSurface) return [[], curveCells(s.c)];
  if (s instanceof ExtrusionSurface) return [curveCells(s.c), []];
  if (!(s instanceof BSplineSurface)) return [[], []];
  const { bu, bv, nu, nv } = s.ns;
  return [split([bu.lo, ...bu.joints(1), bu.hi], nu), split([bv.lo, ...bv.joints(1), bv.hi], nv)];
}
/** [lo, hi]에 걸친 칸: 번호와 두 끝(주기 P인 방향은 주기만큼 옮긴 칸도). 경계가 없는 방향은 칸 하나 */
function* over(at: readonly number[], P: number, lo: number, hi: number): Generator<[number, number, number]> {
  const n = at.length - 1;
  if (n < 1) yield [0, -Infinity, Infinity];
  for (let k = P > 0 ? Math.floor((lo - at[0]!) / P) : 0, end = P > 0 ? Math.floor((hi - at[0]!) / P) : 0; n > 0 && k <= end; k++) {
    // 앞의 칸은 이분 찾기로 건너뛴다
    let [i, j] = [0, n];
    while (i < j) {
      const m = (i + j) >> 1;
      if (at[m + 1]! + k * P <= lo) i = m + 1;
      else j = m;
    }
    for (; i < n && at[i]! + k * P < hi; i++) yield [i, at[i]! + k * P, at[i + 1]! + k * P];
  }
}
/** 볼록 다각형에서 k번째 좌표가 at의 한쪽인 부분 */
const half = (p: readonly UV[], k: 0 | 1, at: number, s: 1 | -1): readonly UV[] =>
  Number.isFinite(at)
    ? p.flatMap((a, i) => {
        const b = p[(i + 1) % p.length]!;
        const [x, y] = [s * (a[k] - at), s * (b[k] - at)];
        const w = x / (x - y);
        return [...(x >= 0 ? [a] : []), ...(x * y < 0 ? [[a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w] as const] : [])];
      })
    : p;
/**
 * 면이 걸친 곡면 조각마다 그 안(면 안쪽)의 (u, v) 하나. 조각 다항식 곡면은 조절점 하나를 옮기면 그 둘레 조각만 달라져, 큰 면에서 자리 몇 곳만 보면
 * 국소적으로 부풀린 자리를 놓친다(300 mm 덮개의 가운데를 1 mm 올린 것이 같다고 나왔다). 점의 수는 파일에 적힌 조절점 수의 네 배쯤이다
 */
export function cellPoints(job: ItemPropsJob, f: number): UV[] {
  const { surf, uv } = job.faces[f]!;
  const at = surfCells(surf!);
  if (!at[0].length && !at[1].length) return [];
  const best = new Map<number, [area: number, at: UV]>();
  for (let t = job.faceTri[f]!; t < job.faceTri[f + 1]!; t++) {
    const tri = [0, 1, 2].map((k): UV => {
      const i = (job.I[t * 3 + k]! - job.vStart[f]!) * 2;
      return [uv![i]!, uv![i + 1]!];
    });
    const [[u0, u1], [v0, v1]] = ([0, 1] as const).map((k) => [Math.min(tri[0]![k], tri[1]![k], tri[2]![k]), Math.max(tri[0]![k], tri[1]![k], tri[2]![k])]) as [[number, number], [number, number]];
    if (!Number.isFinite(u0 + u1 + v0 + v1)) continue;
    for (const [i, a, b] of over(at[0], surf!.periodU, u0, u1)) {
      const strip = half(half(tri, 0, a, 1), 0, b, -1);
      if (strip.length < 3) continue;
      for (const [j, c, d] of over(at[1], surf!.periodV, v0, v1)) {
        const id = i * at[1].length + j;
        const full = (b - a) * (d - c);
        // 칸의 1/4 넘게 덮은 삼각형을 만났으면 더 찾지 않는다
        if (best.has(id) && best.get(id)![0] >= (Number.isFinite(full) ? full / 4 : 0)) continue;
        const p = half(half(strip, 1, c, 1), 1, d, -1);
        const area = Math.abs(p.reduce((s, x, q) => s + x[0] * p[(q + 1) % p.length]![1] - x[1] * p[(q + 1) % p.length]![0], 0)) / 2;
        if (p.length > 2 && area > (best.get(id)?.[0] ?? 0)) best.set(id, [area, [p.reduce((s, x) => s + x[0], 0) / p.length, p.reduce((s, x) => s + x[1], 0) / p.length]]);
      }
    }
  }
  return [...best.values()].map((x) => x[1]);
}

/** 자유 곡면 면 위의 점(모양 좌표): 삼각화 정점 · 삼각형 가운데 · 곡면 조각 안의 (u, v)를 곡면에서 다시 구한다 — 모서리 점은 곡선 위라 곡면에서 떨어질 수 있다 */
export function pointsOn(a: Shape, [b, f]: readonly [number, number]): V3[] {
  const { job, xf } = a.bodies[b]!;
  const { surf, uv } = job.faces[f]!;
  // 식 없는 평평한 다각형은 정점이 곧 면 위의 점이다
  if (!surf || !uv) return Array.from({ length: 3 * (job.faceTri[f + 1]! - job.faceTri[f]!) }, (_, i) => job.I[job.faceTri[f]! * 3 + i]! * 3).map((k) => transformPoint(xf, [job.P[k]!, job.P[k + 1]!, job.P[k + 2]!]));
  const out: V3[] = [];
  const n = uv.length / 2;
  for (let i = 0; i < n; i += Math.max(1, Math.ceil(n / 24))) out.push(transformPoint(xf, surf.point(uv[i * 2]!, uv[i * 2 + 1]!)));
  const [t0, t1] = [job.faceTri[f]!, job.faceTri[f + 1]!];
  const v0 = job.vStart[f]!;
  for (let t = t0; t < t1; t += Math.max(1, Math.ceil((t1 - t0) / 24))) {
    let [u, v] = [0, 0];
    for (let k = 0; k < 3; k++) {
      const i = (job.I[t * 3 + k]! - v0) * 2;
      u += uv[i]! / 3;
      v += uv[i + 1]! / 3;
    }
    if (Number.isFinite(u + v)) out.push(transformPoint(xf, surf.point(u, v)));
  }
  for (const [u, v] of cellPoints(job, f)) out.push(transformPoint(xf, surf.point(u, v)));
  return out;
}

const nets = new WeakMap<Shape, Near<readonly [number, number]>>();
const netOf = (a: Shape, [b, f]: readonly [number, number]): NurbsSurface | null => {
  const s = a.bodies[b]!.job.faces[f]!.surf;
  return s instanceof BSplineSurface ? s.ns : null;
};
/**
 * b에 조절점 · 매듭 · 무게가 모두 같은 B-스플라인 면이 있는지(M은 a → b). 곡면 점은 조절점의 무게 평균이라 조절점이 모두 eps 안이면 곡면도 eps 안이다 —
 * 손대지 않은 면은 점을 되짚지 않아도 된다
 */
export function twin(a: Shape, at: readonly [number, number], M: M4 | null, b: Shape, eps: number): boolean {
  const x = netOf(a, at);
  if (!x) return false;
  const h = Math.max(b.R / 16, 50 * b.tol);
  let near = nets.get(b);
  if (!near) {
    nets.set(b, (near = new Near<readonly [number, number]>([h, h, h])));
    for (const f of b.free) {
      const y = netOf(b, f);
      if (y) near.add(transformPoint(b.bodies[f[0]]!.xf, y.ctrl(0, 0)), f);
    }
  }
  const xf = M ? mul(M, a.bodies[at[0]]!.xf) : a.bodies[at[0]]!.xf;
  const close = (p: ArrayLike<number>, q: ArrayLike<number>, e: number, step = 1, from = 0): boolean => {
    for (let i = from; i < p.length; i += step) if (!(Math.abs(p[i]! - q[i]!) <= e)) return false;
    return p.length === q.length;
  };
  return near.find(transformPoint(xf, x.ctrl(0, 0)), [eps, eps, eps]).some((f) => {
    const y = netOf(b, f)!;
    if (x.nu !== y.nu || x.nv !== y.nv || x.bu.p !== y.bu.p || x.bv.p !== y.bv.p || !close(x.bu.U, y.bu.U, 1e-9 * (x.u1 - x.u0)) || !close(x.bv.U, y.bv.U, 1e-9 * (x.v1 - x.v0)) || !close(x.cw, y.cw, 1e-9, 4, 3)) return false;
    const yf = b.bodies[f[0]]!.xf;
    for (let i = 0; i < x.nu; i++) for (let j = 0; j < x.nv; j++) if (!(dist(transformPoint(xf, x.ctrl(i, j)), transformPoint(yf, y.ctrl(i, j))) <= eps)) return false;
    return true;
  });
}

/** 자유 곡면 면들의 정점 찾기(되짚기의 첫 짐작) */
interface FreeIndex {
  near: Near<[number, number, number]>;
  h: number;
  all: [number, number, number][];
}
const freeIndex = new WeakMap<Shape, FreeIndex>();
function indexOf(a: Shape): FreeIndex {
  let x = freeIndex.get(a);
  if (!x) {
    const all: [number, number, number][] = [];
    for (const [b, f] of a.free) {
      const { job } = a.bodies[b]!;
      for (let i = 0, n = job.faces[f]!.uv!.length / 2; i < n; i++) all.push([b, f, i]);
    }
    const h = Math.max((2 * a.R) / Math.min(48, Math.max(1, Math.cbrt(all.length))), a.tol * 4);
    const near = new Near<[number, number, number]>([h, h, h]);
    for (const v of all) near.add(vertOf(a, v), v);
    freeIndex.set(a, (x = { near, h, all }));
  }
  return x;
}
const vertOf = (a: Shape, [b, f, i]: readonly [number, number, number]): V3 => {
  const { job, xf } = a.bodies[b]!;
  const k = (job.vStart[f]! + i) * 3;
  return transformPoint(xf, [job.P[k]!, job.P[k + 1]!, job.P[k + 2]!]);
};

/** 점 p가 모양 b의 자유 곡면(이나 곁에 준 묶음의 곡면)에서 eps 안인지. last는 앞 점이 놓였던 면과 그 (u, v) — 거기서부터 본다 */
export function nearFree(b: Shape, p: V3, eps: number, quad: readonly Group[], last: { at?: readonly [body: number, face: number, u: number, v: number] }): boolean {
  for (const g of quad) {
    const w = sub(p, g.q);
    const z = dot(w, g.a);
    const rho = len(addScaled(w, g.a, -z));
    const d = g.k === 0 ? z : g.k === 3 ? len(w) - g.r : g.k === 4 ? Math.hypot(rho - g.r, z) - g.r2 : (rho - g.r - z * g.ta) / Math.hypot(1, g.ta);
    if (Math.abs(d) <= eps && dist(p, g.K) <= g.R * 1.5 + eps) return true;
  }
  if (!b.free.length) return false;
  const hits = (bi: number, f: number, hint: UV | null): boolean => {
    const { job, inv, s } = b.bodies[bi]!;
    const surf = job.faces[f]!.surf!;
    const x = transformPoint(inv, p);
    const [u, v] = surf.project(x, hint);
    if (!(dist(surf.point(u, v), x) * s <= eps)) return false;
    last.at = [bi, f, u, v];
    return true;
  };
  if (last.at && hits(last.at[0], last.at[1], [last.at[2], last.at[3]])) return true;
  const { near, h, all } = indexOf(b);
  const tried = new Set<number>();
  // 가까운 칸에서 면마다 가장 가까운 정점 하나씩, 없으면 모든 정점에서
  for (const list of [near.find(p, [h, h, h]), all]) {
    const best = new Map<number, [number, readonly [number, number, number]]>();
    for (const v of list) {
      const id = v[0] * 1e7 + v[1];
      const d = dist(vertOf(b, v), p);
      if (!(best.get(id)?.[0]! <= d)) best.set(id, [d, v]);
    }
    for (const [, [bi, f, i]] of [...best.values()].sort((x, y) => x[0] - y[0]).slice(0, 12)) {
      if (tried.has(bi * 1e7 + f)) continue;
      tried.add(bi * 1e7 + f);
      const uv = b.bodies[bi]!.job.faces[f]!.uv!;
      if (hits(bi, f, [uv[i * 2]!, uv[i * 2 + 1]!]) || hits(bi, f, null)) return true;
    }
  }
  return false;
}

const indexed = new WeakMap<Shape, { near: Near<number>; h: number }>();
/** 넓이 중심으로 찾는 묶음 */
function groupIndex(b: Shape): { near: Near<number>; h: number } {
  let x = indexed.get(b);
  if (!x) {
    const h = Math.max(b.R / 16, 50 * b.tol);
    const near = new Near<number>([1, h, h, h]);
    b.groups.forEach((g, i) => near.add([g.k * 2 + (g.sg > 0 ? 1 : 0), ...g.K], i));
    indexed.set(b, (x = { near, h }));
  }
  return x;
}

/** 삼각형 겉이 벌어진 거리(둥근 면을 다르게 나눠 모를 때) */
export interface Doubt {
  gap: number;
}

/** a를 T로 옮기면 b와 겹치는지. slack은 T를 짐작해 구했을 때 곡면 자리의 여유, strict면 삼각형 겉이 꼭 같은지만 본다 */
export function fits(a: Shape, b: Shape, T: M4 | null, slack = 1, doubt?: Doubt, strict = false): Fit {
  if (a.skin || b.skin) return skinFits(a, b, T, slack, doubt, strict);
  return exactFits(a, b, T, slack);
}
/** 삼각형으로만 적은 바디가 든 모양: 그 바디들은 겉끼리, 나머지는 면의 식으로 */
function skinFits(a: Shape, b: Shape, T: M4 | null, slack: number, doubt: Doubt = { gap: 0 }, strict = false): Fit {
  // 삼각형으로 적은 바디끼리 견줄 수 있는지(아니면 정확한 면도 화면용 삼각형으로)
  const both = !!a.skin && !!b.skin && (a.skin.length === a.bodies.length) === (b.skin.length === b.bodies.length);
  const off = (x: Shape, y: Shape): boolean => {
    const e = Math.max(x.tol, y.tol) * slack * Math.max(x.area, y.area) + x.bound + y.bound + 1e-9 * y.V;
    return x.lost !== y.lost || Math.abs(x.V - y.V) > e || dist(T ? transformPoint(T, x.C) : x.C, y.C) * y.V > e * 2 * y.R;
  };
  const [x, y] = both ? [a, b] : [asSkin(a), asSkin(b)];
  if (!x || !y || off(x, y)) return DIFFERENT;
  const [p, q] = both ? [skinOf(a, true), skinOf(b, true)] : [skinOf(x), skinOf(y)];
  if (!p || !q) return DIFFERENT;
  const r = fitSkins(p, q, T, slack, strict);
  if (r.fit === 'other') return DIFFERENT;
  if (r.fit === 'facets') doubt.gap = Math.max(doubt.gap, r.gap);
  // 한쪽만 정확한 면이면 삼각형이 곧 그 면인 평평한 면뿐일 때만 같다고 한다
  if (!both) return r.fit === 'same' && !round(a) && !round(b) ? SAME : UNSURE;
  if (a.groups.length + a.free.length + b.groups.length + b.free.length === 0) return r.fit === 'same' ? SAME : UNSURE;
  // 섞인 모양의 V · C · S는 앞에서 봤다(여유를 끝없이 두어 면의 묶음만 본다)
  const rest = exactFits({ ...a, bound: Infinity }, b, T, slack);
  return rest === SAME && r.fit === 'facets' ? UNSURE : rest;
}
/** 평평하지 않은 정확한 면이 있는지 */
const round = (a: Shape): boolean => a.free.length > 0 || a.groups.some((g) => g.k > 0);

function exactFits(a: Shape, b: Shape, T: M4 | null, slack: number): Fit {
  const tol = Math.max(a.tol, b.tol);
  const open = a.free.length + b.free.length > 0;
  const area = Math.max(a.area, b.area);
  if (a.lost !== b.lost || Math.abs(a.V - b.V) > tol * area + a.bound + b.bound + 1e-9 * b.V) return DIFFERENT;
  const C = T ? transformPoint(T, a.C) : a.C;
  if (dist(C, b.C) * b.V > (tol * area + a.bound + b.bound + 1e-9 * b.V) * 2 * b.R) return DIFFERENT;
  const { near, h } = groupIndex(b);
  const used = new Uint8Array(b.groups.length);
  const left: Group[] = [];
  let fit: Fit = SAME;
  for (const g0 of a.groups) {
    const g = T ? turnGroup(g0, T) : g0;
    let hit = -1;
    let soft = -1;
    const e = Math.min(h, tol * (slack + 2) + drift(g, tol));
    for (const i of near.find([g.k * 2 + (g.sg > 0 ? 1 : 0), ...g.K], [0, e, e, e])) {
      if (used[i] || !onSame(g, b.groups[i]!, tol, slack)) continue;
      const r = areaFit(g, b.groups[i]!, tol);
      if (r === SAME) {
        hit = i;
        break;
      }
      if (r === UNSURE) soft = i;
    }
    if (hit < 0 && soft >= 0) [hit, fit] = [soft, UNSURE];
    if (hit >= 0) used[hit] = 1;
    else if (thin(g, tol)) continue;
    else if (b.free.length) left.push(g0);
    else return DIFFERENT;
  }
  const rest = b.groups.filter((g, i) => !used[i] && !thin(g, tol));
  if (rest.length && !a.free.length) return DIFFERENT;
  if (!open) return fit;
  if (worst(T ? turnSix(T, a.S) : a.S, b.S) > (tol * area + a.bound + b.bound + 1e-9 * b.V) * 3 * b.R * b.R) return DIFFERENT;
  // 자유 곡면: 두 방향 모두, 한쪽 위의 점이 다른 쪽 곡면 위에 있어야 한다. 짝을 못 찾은 묶음의 면은 상대가 자유 곡면으로 적었을 때만 같을 수 있다
  const eps = tol * (slack + 0.5);
  const back = T ? invert(T) : null;
  const on = (from: Shape, faces: readonly [number, number][], M: M4 | null, to: Shape, quad: readonly Group[]): boolean => faces.every((f) => {
    const last = {};
    return twin(from, f, M, to, eps) || pointsOn(from, f).every((p) => nearFree(to, M ? transformPoint(M, p) : p, eps, quad, last));
  });
  const faces = (l: readonly Group[]): [number, number][] => l.flatMap((g) => g.at);
  if (!on(a, a.free, T, b, rest) || !on(b, b.free, back, a, left) || !on(a, faces(left), T, b, []) || !on(b, faces(rest), back, a, [])) return DIFFERENT;
  return fit;
}

// ───────────────────────── 자리 찾기 ─────────────────────────

/** 모양에 붙어 함께 도는 방향: 무게중심에서 묶음 중심으로 가는 화살표(l은 길이) · 곡면의 방향(l = 0) · 관성 주축(g = −1) */
interface Arrow {
  g: number;
  v: V3;
  l: number;
  /** 거꾸로 볼 수 있는(축처럼 두 쪽이 같은) 방향 */
  two: boolean;
}
const arrowsOf = (a: Shape, i: number): Arrow[] => {
  const g = a.groups[i]!;
  const u = sub(g.K, a.C);
  const out: Arrow[] = [];
  if (g.k !== 3) out.push({ g: i, v: g.a, l: 0, two: g.k === 1 || g.k === 4 });
  if (len(u) > Math.max(200 * a.tol, a.R * 1e-2)) out.push({ g: i, v: normalize(u), l: len(u), two: false });
  return out;
};
/** 관성 주축(다른 축과 뚜렷이 갈리는 것만)과 그 값 */
const axesOf = (a: Shape): { values: V3; vectors: readonly V3[]; list: Arrow[] } => {
  const [x, y, z, p, q, r] = a.S;
  const { values: [e0, e1, e2], vectors } = symEigen3([x, p, r, p, y, q, r, q, z]);
  const gap = 2e-2 * e2;
  const list = vectors.flatMap((v, i): Arrow[] => ((i === 2 || [e1 - e0, e2 - e1][i]! > gap) && (i === 0 || [0, e1 - e0, e2 - e1][i]! > gap) ? [{ g: -1 - i, v, l: 0, two: true }] : []));
  return { values: [e0, e1, e2], vectors, list };
};
/** a의 방향 x와 짝이 될 수 있는 b의 방향들 */
function matches(a: Shape, x: Arrow, b: Shape): Arrow[] {
  if (x.g < 0) return axesOf(b).list.filter((y) => y.g === x.g);
  const g = a.groups[x.g]!;
  const tol = Math.max(a.tol, b.tol);
  const ug = sub(g.K, a.C);
  const out: Arrow[] = [];
  b.groups.forEach((h, i) => {
    if (h.k !== g.k || h.sg !== g.sg || Math.abs(h.r2 - g.r2) > tol || Math.abs(h.ta - g.ta) * h.R > 3 * tol || (g.k !== 2 && Math.abs(h.r - g.r) > tol)) return;
    const e = 4 * tol + drift(g, tol) + drift(h, tol);
    const uh = sub(h.K, b.C);
    if (Math.abs(len(uh) - len(ug)) > e || Math.abs(Math.abs(dot(ug, g.a)) - Math.abs(dot(uh, h.a))) > e) return;
    if (Math.abs(g.A - h.A) > 2 * (slip(g, h, tol) + g.err + h.err) + 1e-9 * h.T) return;
    for (const y of arrowsOf(b, i)) if ((y.l > 0) === (x.l > 0)) out.push(y);
  });
  return out;
}
/** 오른손 틀 */
const frame = (x: V3, y: V3): V3[] => {
  const z = normalize(cross(x, y));
  return [x, cross(z, x), z];
};
/** 틀 A를 틀 B로, 점 c를 d로 옮기는 행렬 */
function carry(A: readonly V3[], B: readonly V3[], c: V3, d: V3): M4 {
  const m = identity();
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) m[j * 4 + i] = B[0]![i]! * A[0]![j]! + B[1]![i]! * A[1]![j]! + B[2]![i]! * A[2]![j]!;
  const t = sub(d, transformDir(m, c));
  [m[12], m[13], m[14]] = t;
  return m;
}
const side = (v: V3): V3 => normalize(cross(v, Math.abs(v[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0]));

/** 돌림 후보를 살피는 수. 넘으면 모르는 것으로 둔다 */
const MAX_TURNS = 4000;

export interface Pose {
  fit: Fit;
  /** a → b */
  T: M4;
  /** 이 축(b 좌표)을 두고는 얼마를 돌려도 같다 */
  axis?: V3;
  /** 어느 쪽으로 돌려도 같다 */
  round?: true;
  /** 가릴 수 없을 때 두 삼각형 겉이 벌어진 거리 */
  gap?: number;
}

/**
 * a를 b에 겹치는 강체 옮김을 찾는다(거울은 쓰지 않는다). 못 찾으면 fit이 DIFFERENT이거나, 가릴 수 없으면 UNSURE.
 * every를 주면 처음 것에서 멈추지 않고 맞는 옮김을 모두 넘긴다(대칭)
 */
export function findPose(a: Shape, b: Shape, every?: (p: Pose) => void): Pose {
  const T0 = identity();
  const none: Pose = { fit: DIFFERENT, T: T0 };
  const tol = Math.max(a.tol, b.tol);
  const loose = 4 * (tol * Math.max(a.area, b.area) + a.bound + b.bound) + 1e-9 * b.V;
  if (a.lost !== b.lost || (!a.skin === !b.skin && Math.abs(a.V - b.V) > loose)) return none;
  let soft: Pose | null = null;
  let strict = false;
  const tryIt = (p: Pose, slack = 2): boolean => {
    const doubt: Doubt = { gap: 0 };
    p.fit = fits(a, b, p.T, slack, doubt, strict);
    if (doubt.gap) p.gap = doubt.gap;
    if (p.fit === UNSURE) soft ??= p;
    if (p.fit === SAME) every?.(p);
    return p.fit === SAME && !every;
  };
  if (!every) {
    // 부품 좌표가 그대로거나 옮기기만 한 것이 거의 모두다
    const d = sub(b.C, a.C);
    if (tryIt({ fit: SAME, T: T0 }, 1)) return { fit: SAME, T: T0 };
    strict = !!a.skin || !!b.skin;
    const T = identity();
    [T[12], T[13], T[14]] = d;
    if (len(d) > tol && tryIt({ fit: SAME, T })) return { fit: SAME, T };
  }
  if (a.skin || b.skin) {
    // 정확한 면이 섞인 모양은 아래의 드문 방향으로, 삼각형뿐이면(한쪽만 삼각형인 짝도 겉끼리) 겉에서 가장 먼 점들로
    const [x, y] = [asSkin(a), asSkin(b)];
    if (!a.groups.length || !b.groups.length || !a.skin !== !b.skin) {
      if (!x || !y) return none;
      const [p, q] = [skinOf(x)!, skinOf(y)!];
      let found: M4[] = [];
      let hit: Pose | null = null;
      const each = (T: M4): boolean => {
        const S = settle(p, q, T, strict);
        if (!S || found.some((f) => f.every((v, i) => Math.abs(v - S[i]!) <= (i > 11 ? 2 * tol : (2 * tol) / b.R)))) return false;
        found.push(S);
        const pose: Pose = { fit: SAME, T: S };
        const stop = tryIt(pose);
        if (pose.fit === SAME) hit = pose;
        return stop;
      };
      // 먼저 꼭 같은 겉으로(둥근 면까지 같게 나눈 파일이 거의 모두고, 틀린 자리는 점 몇 개로 버린다)
      strict = true;
      let all = spinSkins(p, q, x.C, y.C, 0, each);
      if (hit) return hit;
      // 둥근 면을 다르게 나누면 무게중심이 조금 옮겨진다. 관성 주축은 나눈 꼴에 거의 흔들리지 않는다
      const off = Math.min((x.bound + y.bound) / y.V, 0.01) * y.R;
      const [ax, ay] = [axesOf(x), axesOf(y)];
      const e = 2 * tol * y.R + Math.max(x.bound, y.bound);
      const alike = worst(ax.values, ay.values) <= 4 * e * b.R * b.R && Math.abs(x.V - y.V) <= e;
      const T = identity();
      [T[12], T[13], T[14]] = sub(y.C, x.C);
      // 삼각형과 점의 수까지 같거나 제자리에서 거의 다 겹치는 겉은 손질한 것이다 — 둥근 겉을 돌려 다르게 나눈 것으로 보지 않는다
      if (!soft && off && alike && (twins(p, q) || [T0, T].some((M) => mostly(p, q, M)))) return none;
      if (!soft && off && alike) {
        strict = false;
        found = [];
        const [u, v] = [ax.vectors, ay.vectors];
        const turns = ([[1, 1], [1, -1], [-1, 1], [-1, -1]] as const).map(([i, j]) => carry(frame(u[2]!, u[1]!), frame(scale(v[2]!, i), scale(v[1]!, j)), x.C, y.C));
        for (const M of [T, ...turns]) if (!soft && each(M)) return hit!;
        if (!soft) all = spinSkins(p, q, x.C, y.C, off, (M) => each(M) || !!soft);
        if (hit) return hit;
      }
      // 나눈 수가 다른 둥근 겉이 크기와 관성이 같은데 겹쳐 볼 자리를 찾지 못했다
      return soft ?? (!all || (off && alike && recut(p, q)) ? { fit: UNSURE, T: T0 } : none);
    }
    strict = false;
  }
  const [sa, sb] = [axesOf(a), axesOf(b)];
  if (worst(sa.values, sb.values) > loose * 3 * b.R * b.R) return none;
  // 드문 방향부터: 비슷한 묶음이 적을수록 후보가 적다
  const arrows = a.groups.flatMap((_, i) => arrowsOf(a, i));
  const sig = (x: Arrow): string => {
    const g = a.groups[x.g]!;
    return [g.k, g.sg, x.l > 0, Math.round(g.r * 50), Math.round(Math.log(Math.abs(g.A) + 1e-9) * 200), Math.round(dist(g.K, a.C) * 20)].join();
  };
  const count = new Map<string, number>();
  for (const x of arrows) count.set(sig(x), (count.get(sig(x)) ?? 0) + 1);
  const cost = (x: Arrow): number => (x.g < 0 ? 1e9 : count.get(sig(x))! * (x.two ? 2 : 1) + (x.l > 0 ? 0.4 : 0));
  const rank = [...arrows, ...sa.list].map((x) => ({ x, c: cost(x) })).sort((p, q) => p.c - q.c || q.x.l - p.x.l);
  const one = rank[0]?.x;
  const guess: Pose = { fit: UNSURE, T: T0 };
  if (!one) {
    const p: Pose = { fit: SAME, T: T0.slice(), round: true };
    [p.T[12], p.T[13], p.T[14]] = sub(b.C, a.C);
    return tryIt(p) ? p : (soft ?? (a.free.length ? guess : none));
  }
  const two = rank.find((r) => len(cross(r.x.v, one.v)) > 0.2)?.x ?? rank.find((r) => len(cross(r.x.v, one.v)) > 0.01)?.x;
  const signs = (y: Arrow): V3[] => (y.two ? [y.v, scale(y.v, -1)] : [y.v]);
  const ones = matches(a, one, b).flatMap(signs);
  if (!two) {
    // 모든 방향이 한 축에 나란하다: 그 축으로는 얼마를 돌려도 된다(자유 곡면이 있으면 곡면 견줌이 가린다)
    const A = frame(one.v, side(one.v));
    for (const v of ones) {
      const p: Pose = { fit: SAME, T: carry(A, frame(v, side(v)), a.C, b.C), axis: v };
      if (tryIt(p)) return p;
    }
    // 자유 곡면이 축 둘레로 고르지 않으면(수직인 두 관성 값이 다르면) 돌린 각을 모르는 채 맞춰 본 것이다
    const [e0, e1, e2] = sa.values;
    return soft ?? (a.free.length && Math.min(e1 - e0, e2 - e1) > 1e-6 * e2 ? guess : none);
  }
  const twos = matches(a, two, b).flatMap(signs);
  const A = frame(one.v, two.v);
  const angle = dot(one.v, two.v);
  let left = MAX_TURNS;
  for (const v of ones)
    for (const w of twos) {
      if (Math.abs(dot(v, w) - angle) > 2e-3) continue;
      if (!left--) return soft ?? guess;
      const p: Pose = { fit: SAME, T: carry(A, frame(v, w), a.C, b.C) };
      if (tryIt(p)) return p;
      // 관성 주축으로 맞춘 자리는 어림이라, 조금 어긋난 것은 다르다고 하지 않는다
      if (p.fit === DIFFERENT && (one.g < 0 || two.g < 0) && fits(a, b, p.T, 40) !== DIFFERENT) soft ??= guess;
    }
  return soft ?? none;
}

/** a의 거울상이 b와 같은지 */
export function isMirror(a: Shape, b: Shape): boolean {
  const M = identity();
  M[0] = -1;
  return findPose(movedShape(a, M), b).fit === SAME;
}
