/**
 * 평평한 면의 윤곽(558차 — 순수, DOM 없음. 내보내기 조각): 고른 면들의 경계를 B-rep 모서리 곡선 그대로 이어 실제 크기의 2D 고리로 만든다(DXF로 쓰는 것은 dxf.ts).
 *
 * - 어느 모서리인지는 면의 삼각형 변과 모서리 꺾은선을 같은 자리끼리 맞춰 찾고, 모양은 모서리 표의 식에서 읽는다 — 화면 꺾은선으로 원을 만들지 않는다.
 *   식이 없는 모서리(조절점이 많은 B-스플라인 등)만 꺾은선이고, 스스로 잰 처짐(sag)을 함께 돌려준다
 * - 2D 자리: 바깥에서 본 그대로(X × Y = 바깥 법선). 부품 자기 좌표의 Z를 보는 면은 X가 부품 X, 그 밖은 Y가 부품 위쪽이라 조립에서 돌려 놓은 부품도 부품 도면과 같은 방향이다.
 *   거울 자리는 거울에 비친 실제 모양. 원점은 정확한 외곽 상자의 왼쪽 아래
 * - 같은 그물의 이웃한 면이 나눠 쓰는 모서리는 뺀다(한 윤곽으로)
 * - 이은 고리의 넓이가 면 표의 넓이와 맞지 않으면 만들지 않는다(틀린 윤곽으로 자르게 하지 않는다)
 */
import type { Mesh3d } from 'opencad-viewer3d/types';
import { edgeCurve, ellipseEval } from '../edgecurve';
import { NurbsCurve } from '../nurbs';
import type { StepEdgeTable } from '../scene';

type V3 = [number, number, number];
export type P2 = [number, number];

/** 고리의 한 토막. poly의 exact는 파일이 꺾은선으로 적은 것(1차 B-스플라인), conic은 c + cos t·u + sin t·v(t0 → t1, 원은 |u| = |v|), spline은 두 끝에 매듭을 모은 꼴(조절점 x · y · 가중치) */
export type Seg =
  | { kind: 'line'; a: P2; b: P2 }
  | { kind: 'poly'; pts: P2[]; exact?: true }
  | { kind: 'conic'; c: P2; u: P2; v: P2; t0: number; t1: number }
  | { kind: 'spline'; degree: number; knots: number[]; ctrl: [number, number, number][] };
export type Conic = Extract<Seg, { kind: 'conic' }>;
export type Spline = Extract<Seg, { kind: 'spline' }>;

export interface Loop {
  segs: Seg[];
  /** 넓이(구멍도 양수) */
  area: number;
  hole: boolean;
}

export interface Outline {
  loops: Loop[];
  /** 가로 · 세로(왼쪽 아래가 원점) */
  size: P2;
  /** 꺾은선으로 적은 곡선 수와 그 처짐 */
  rough: number;
  sag: number;
  /** 이어지는 두 곡선 끝 사이의 가장 큰 틈(파일 좌표의 반올림) */
  gap: number;
}

/** 윤곽을 만들 면 하나 */
export interface OutlineFace {
  mesh: Mesh3d;
  triStart: number;
  triangles: number;
  /** 바깥 법선(세계) */
  normal: readonly number[];
  area: number;
  exact: boolean;
  /** 다각형 · 삼각형 면(파일에 곡선이 없어 변이 곧 윤곽) */
  faceted: boolean;
  table: StepEdgeTable | null;
}

/** 만들지 못한 까닭: apart 한 평면에 있지 않음, open 경계를 온전한 고리로 잇지 못함 */
export type OutlineFail = 'apart' | 'open';

const TURN = 2 * Math.PI;
/** 두 면이 나란하다고 볼 기울기(라디안) — 방향을 소수 셋째 자리로 적은 파일도 같은 평면으로 */
const PARALLEL = 2e-3;
/** 파일 좌표의 반올림으로 볼 거리(mm) — 소수 셋째 자리로 적은 두 점의 어긋남까지 */
const ROUNDING = 2e-3;
const dot = (a: readonly number[], b: readonly number[]): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const cross = (a: readonly number[], b: readonly number[]): V3 => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
const unit = (a: readonly number[]): V3 => {
  const l = Math.hypot(a[0]!, a[1]!, a[2]!) || 1;
  return [a[0]! / l, a[1]! / l, a[2]! / l];
};
const x2 = (a: P2, b: P2): number => a[0] * b[1] - a[1] * b[0];
/** 2D 자리: 그물 좌표의 점과 방향(배율 · 거울까지), 면의 바깥 법선(세계) */
export interface Flat {
  n: V3;
  turn: (v: ArrayLike<number>) => V3;
  point: (p: ArrayLike<number>, i?: number) => P2;
  dir: (v: V3) => P2;
}
const far = (a: P2, b: P2): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
const len2 = (a: P2): number => Math.hypot(a[0], a[1]);

// ───────────────────────── 토막 ─────────────────────────

export const onConic = (s: Conic, t: number): P2 => [s.c[0] + Math.cos(t) * s.u[0] + Math.sin(t) * s.v[0], s.c[1] + Math.cos(t) * s.u[1] + Math.sin(t) * s.v[1]];

export function segStart(s: Seg): P2 {
  if (s.kind === 'line') return s.a;
  if (s.kind === 'poly') return s.pts[0]!;
  if (s.kind === 'conic') return onConic(s, s.t0);
  return [s.ctrl[0]![0], s.ctrl[0]![1]];
}

export function segEnd(s: Seg): P2 {
  if (s.kind === 'line') return s.b;
  if (s.kind === 'poly') return s.pts[s.pts.length - 1]!;
  if (s.kind === 'conic') return onConic(s, s.t1);
  const q = s.ctrl[s.ctrl.length - 1]!;
  return [q[0], q[1]];
}

export function flip(s: Seg): Seg {
  if (s.kind === 'line') return { kind: 'line', a: s.b, b: s.a };
  if (s.kind === 'poly') return { ...s, pts: s.pts.slice().reverse() };
  if (s.kind === 'conic') return { ...s, t0: s.t1, t1: s.t0 };
  const k = s.knots;
  const sum = k[0]! + k[k.length - 1]!;
  return { ...s, knots: k.map((v) => sum - v).reverse(), ctrl: s.ctrl.slice().reverse() };
}

export const curveOf = (s: Spline): NurbsCurve => new NurbsCurve(s.degree, Float64Array.from(s.knots), s.ctrl.map(([x, y]): V3 => [x, y, 0]), s.ctrl.map((q) => q[2]));

// 가우스–르장드르 8점([−1, 1])
export const GX = [0.1834346424956498, 0.525532409916329, 0.7966664774136267, 0.9602898564975363];
export const GW = [0.362683783378362, 0.3137066458778873, 0.2223810344533745, 0.1012285362903763];

/**
 * 559차: 거의 꺾인 유리 2차 베지에(원뿔 꼭짓점 곁을 자른 쌍곡선 — 가운데 무게가 크다)는 매개변수가 두 끝에 몰려 고른 표본으로 셀 수 없다. 어깨점에서 반씩 나눠 무게를 1 가까이로.
 * 나눌 것이 없으면 null
 */
export function halves(s: Spline): [Spline, Spline] | null {
  const [a, m, b] = s.ctrl as [[number, number, number], [number, number, number], [number, number, number]];
  if (s.degree !== 2 || s.ctrl.length !== 3 || a[2] !== 1 || b[2] !== 1 || !(m[2] > 1.5)) return null;
  const w = m[2];
  const part = (p: number[], q: number[], v: number): P2 => [(p[0]! + v * q[0]!) / (1 + v), (p[1]! + v * q[1]!) / (1 + v)];
  const [l, r] = [part(a, m, w), part(b, m, w)];
  const top: [number, number, number] = [(l[0] + r[0]) / 2, (l[1] + r[1]) / 2, 1];
  const v = Math.sqrt((1 + w) / 2);
  return [{ ...s, ctrl: [a, [...l, v], top] }, { ...s, ctrl: [top, [...r, v], b] }];
}

/** ½∮(x dy − y dx)의 한 토막 몫(시작 → 끝) */
export function green(s: Seg): number {
  if (s.kind === 'line') return x2(s.a, s.b) / 2;
  if (s.kind === 'poly') return s.pts.slice(1).reduce((n, p, i) => n + x2(s.pts[i]!, p), 0) / 2;
  if (s.kind === 'conic') {
    const a = segStart(s);
    const b = segEnd(s);
    return (x2(s.u, s.v) * (s.t1 - s.t0) + x2(s.c, [b[0] - a[0], b[1] - a[1]])) / 2;
  }
  const two = halves(s);
  if (two) return green(two[0]) + green(two[1]);
  const c = curveOf(s);
  let sum = 0;
  // 유리 곡선은 다항식이 아니라 매듭 구간을 넷으로 더 나눈다
  const parts = c.rational ? 4 : 1;
  for (let i = 1; i < s.knots.length; i++) {
    const w = (s.knots[i]! - s.knots[i - 1]!) / parts;
    if (!(w > 0)) continue;
    for (let k = 0; k < parts; k++) {
      const m = s.knots[i - 1]! + (k + 0.5) * w;
      for (let g = 0; g < 4; g++)
        for (const side of [-1, 1]) {
          const [p, d] = c.evalDerivs(m + (side * GX[g]! * w) / 2, 1) as [V3, V3];
          sum += (GW[g]! * w * (p[0] * d[1] - p[1] * d[0])) / 4;
        }
    }
  }
  return sum;
}

/** 토막 길이(넓이의 허용 차이에 쓰는 어림) */
function span(s: Seg): number {
  if (s.kind === 'conic') return Math.max(len2(s.u), len2(s.v)) * Math.abs(s.t1 - s.t0);
  const pts = s.kind === 'line' ? [s.a, s.b] : s.kind === 'poly' ? s.pts : s.ctrl.map(([x, y]): P2 => [x, y]);
  return pts.slice(1).reduce((n, p, i) => n + far(pts[i]!, p), 0);
}

/** 원점을 기준으로 k배 한 뒤 by만큼 옮긴 토막 */
export function zoom(s: Seg, k: number, by: P2): Seg {
  const go = (p: readonly number[]): P2 => [by[0] + p[0]! * k, by[1] + p[1]! * k];
  if (s.kind === 'line') return { kind: 'line', a: go(s.a), b: go(s.b) };
  if (s.kind === 'poly') return { ...s, pts: s.pts.map(go) };
  if (s.kind === 'conic') return { ...s, c: go(s.c), u: [s.u[0] * k, s.u[1] * k], v: [s.v[0] * k, s.v[1] * k] };
  return { ...s, ctrl: s.ctrl.map((c) => [...go(c), c[2]]) };
}

/** 토막이 차지한 범위에 드는 점들(축 방향 극점까지) */
export function extremes(s: Seg): P2[] {
  if (s.kind === 'line') return [s.a, s.b];
  if (s.kind === 'poly') return s.pts;
  if (s.kind === 'conic') {
    const out = [segStart(s), segEnd(s)];
    const lo = Math.min(s.t0, s.t1);
    const hi = Math.max(s.t0, s.t1);
    for (const k of [0, 1] as const) {
      const at = Math.atan2(s.v[k], s.u[k]);
      for (let t = at + Math.PI * Math.ceil((lo - at) / Math.PI); t < hi; t += Math.PI) out.push(onConic(s, t));
    }
    return out;
  }
  const two = halves(s);
  if (two) return two.flatMap(extremes);
  const c = curveOf(s);
  const out: P2[] = [];
  const at = (t: number): P2 => c.evalDerivs(t, 0)[0]!.slice(0, 2) as P2;
  const N = 8 * s.degree;
  for (let i = 1; i < s.knots.length; i++) {
    const a = s.knots[i - 1]!;
    const w = (s.knots[i]! - a) / N;
    if (!(w > 0)) continue;
    for (let k = 0; k <= N; k++) out.push(at(a + k * w));
    // 도함수의 부호가 바뀌는 칸은 반씩 나눠 극점을 찾는다
    for (let k = 0; k < N; k++)
      for (const q of [0, 1] as const) {
        let lo = a + k * w;
        let hi = lo + w;
        const slope = (t: number): number => c.evalDerivs(t, 1)[1]![q];
        const up = slope(lo) > 0;
        if (slope(hi) > 0 === up) continue;
        for (let it = 0; it < 50; it++) {
          const mid = (lo + hi) / 2;
          if (slope(mid) > 0 === up) lo = mid;
          else hi = mid;
        }
        out.push(at(lo));
      }
  }
  return out;
}

export function shift(s: Seg, dx: number, dy: number): Seg {
  const m = (p: P2): P2 => [p[0] - dx, p[1] - dy];
  if (s.kind === 'line') return { kind: 'line', a: m(s.a), b: m(s.b) };
  if (s.kind === 'poly') return { ...s, pts: s.pts.map(m) };
  if (s.kind === 'conic') return { ...s, c: m(s.c) };
  return { ...s, ctrl: s.ctrl.map(([x, y, w]) => [x - dx, y - dy, w]) };
}

/** 꺾은선이 부드러운 곡선을 딴 것일 때 현과 호 사이의 거리(이웃한 두 현이 꺾인 각에서). 크게 꺾인 곳은 모서리라 보지 않는다. area는 그 사이 넓이의 합(⅔·현·처짐) */
export function sagitta(pts: readonly P2[]): { max: number; area: number } {
  const out = { max: 0, area: 0 };
  for (let i = 1; i + 1 < pts.length; i++) {
    const a: P2 = [pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]];
    const b: P2 = [pts[i + 1]![0] - pts[i]![0], pts[i + 1]![1] - pts[i]![1]];
    const turn = Math.abs(Math.atan2(x2(a, b), a[0] * b[0] + a[1] * b[1]));
    const l = Math.max(len2(a), len2(b));
    const h = turn < 0.8 ? (l / 2) * Math.tan(turn / 4) : 0;
    out.max = Math.max(out.max, h);
    out.area += (2 / 3) * l * h;
  }
  return out;
}

// ───────────────────────── B-스플라인 자르기 ─────────────────────────

/** 매듭 끼우기(Boehm)로 [a, b] 구간만 남긴 곡선. H는 동차 조절점(wx, wy, w) */
export function clipSpline(degree: number, knots: ArrayLike<number>, H: readonly (readonly [number, number, number])[], a: number, b: number): Spline {
  const p = degree;
  const U = Array.from(knots);
  const Q = H.map((q) => [q[0], q[1], q[2]] as [number, number, number]);
  const eps = (U[U.length - 1]! - U[0]!) * 1e-10;
  // 매듭 바로 옆에서 자르면 아주 짧은 구간이 생기니 그 매듭으로
  const snap = (u: number): number => U.find((k) => Math.abs(k - u) <= eps) ?? u;
  const ends = [snap(a), snap(b)] as const;
  ends.forEach((u, side) => {
    let have = U.filter((k) => k === u).length;
    for (; have < p; have++) {
      // 시작은 u를 담은 구간(U[k] ≤ u), 끝은 u에서 끝나는 구간(U[k] < u) — 곡선 끝 매듭에서도 뒤 조절점이 있다
      let k = side ? U.findIndex((v) => v >= u) - 1 : U.findLastIndex((v) => v <= u);
      k = Math.min(Math.max(k, p), Q.length - 1);
      const add: [number, number, number][] = [];
      for (let i = k - p + 1; i <= k; i++) {
        const w = (u - U[i]!) / (U[i + p]! - U[i]!);
        add.push([0, 1, 2].map((q) => w * Q[i]![q]! + (1 - w) * Q[i - 1]![q]!) as [number, number, number]);
      }
      Q.splice(k - p + 1, p - 1, ...add);
      U.splice(k + 1, 0, u);
    }
  });
  const i0 = U.lastIndexOf(ends[0]);
  const i1 = U.indexOf(ends[1]);
  return {
    kind: 'spline',
    degree: p,
    knots: [...Array<number>(p + 1).fill(ends[0]), ...U.slice(i0 + 1, i1), ...Array<number>(p + 1).fill(ends[1])],
    ctrl: Q.slice(i0 - p, i1).map(([x, y, w]) => [x / w, y / w, w]),
  };
}

/** 조절점이 한 직선 위에 차례로 놓였으면 직선, 1차면 꺾은선, 아니면 그대로 */
function plain(s: Spline): Seg {
  const a = segStart(s);
  const b = segEnd(s);
  const d: P2 = [b[0] - a[0], b[1] - a[1]];
  const l = len2(d);
  let last = 0;
  const straight =
    l > 0 &&
    s.ctrl.every(([x, y]) => {
      const r: P2 = [x - a[0], y - a[1]];
      const t = (r[0] * d[0] + r[1] * d[1]) / l;
      const ok = Math.abs(x2(d, r)) <= l * l * 1e-9 && t >= last - l * 1e-9 && t <= l * (1 + 1e-9);
      last = t;
      return ok;
    });
  if (straight) return { kind: 'line', a, b };
  return s.degree === 1 ? { kind: 'poly', pts: s.ctrl.map(([x, y]) => [x, y]), exact: true } : s;
}

// ───────────────────────── 경계 찾기 ─────────────────────────

/** 가까운 점(tol 안)에 같은 번호를 주는 표 */
class Spots {
  private cells = new Map<string, number[]>();
  readonly at: V3[] = [];
  constructor(private tol: number) {}
  id(p: ArrayLike<number>, i: number, add: boolean): number {
    const c = this.tol * 4;
    const span = [0, 1, 2].map((k) => [Math.floor((p[i + k]! - this.tol) / c), Math.floor((p[i + k]! + this.tol) / c)] as const);
    for (let x = span[0]![0]; x <= span[0]![1]; x++)
      for (let y = span[1]![0]; y <= span[1]![1]; y++)
        for (let z = span[2]![0]; z <= span[2]![1]; z++)
          for (const n of this.cells.get(`${x},${y},${z}`) ?? []) {
            const q = this.at[n]!;
            if (Math.hypot(q[0] - p[i]!, q[1] - p[i + 1]!, q[2] - p[i + 2]!) <= this.tol) return n;
          }
    if (!add) return -1;
    const n = this.at.push([p[i]!, p[i + 1]!, p[i + 2]!]) - 1;
    const key = [0, 1, 2].map((k) => Math.floor(p[i + k]! / c)).join();
    const cell = this.cells.get(key);
    if (cell) cell.push(n);
    else this.cells.set(key, [n]);
    return n;
  }
}

export interface Piece {
  seg: Seg;
  from: number;
  to: number;
  /** 두 끝에서 나가고 들어오는 방향(화면 꺾은선에서) */
  out: P2;
  into: P2;
  /** 식 없이 화면 꺾은선을 쓴 것 */
  soft: boolean;
}

/** 한 그물에서 고른 면들의 경계 토막(면이 왼쪽에 오는 방향으로) */
function pieces(faces: readonly OutlineFace[], kinds: readonly string[], at2: Flat): Piece[] {
  const to2 = at2.point;
  const { mesh, table } = faces[0]!;
  const { positions: P, indices: I } = mesh;
  const lo: V3 = [Infinity, Infinity, Infinity];
  const hi: V3 = [-Infinity, -Infinity, -Infinity];
  const verts: number[] = [];
  for (const f of faces) for (let t = f.triStart * 3; t < (f.triStart + f.triangles) * 3; t++) verts.push((I ? I[t]! : t) * 3);
  for (const v of verts)
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k]!, P[v + k]!);
      hi[k] = Math.max(hi[k]!, P[v + k]!);
    }
  const reach = Math.max(...lo.map(Math.abs), ...hi.map(Math.abs));
  const tol = Math.max(Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) * 1e-6, reach * 2.4e-7, 1e-12);
  const spots = new Spots(tol);
  const no = new Map<number, number>();
  const spot = (v: number): number => {
    let n = no.get(v);
    if (n === undefined) no.set(v, (n = spots.id(P, v, true)));
    return n;
  };
  // 면을 왼쪽에 두고 도는 변(두 삼각형이 나눠 쓰는 변은 서로 지운다). 거울 자리 · 마주 보는 면은 2D에서 반대로 돌아 뒤집는다
  const rim = new Set<string>();
  const key = (a: number, b: number): string => `${a},${b}`;
  let at = 0;
  for (const f of faces) {
    const tri = verts.slice(at, (at += f.triangles * 3));
    let turnSum = 0;
    for (let t = 0; t < tri.length; t += 3) {
      const [a, b, c] = [to2(P, tri[t]), to2(P, tri[t + 1]), to2(P, tri[t + 2])] as [P2, P2, P2];
      turnSum += x2([b[0] - a[0], b[1] - a[1]], [c[0] - a[0], c[1] - a[1]]);
    }
    for (let t = 0; t < tri.length; t += 3)
      for (let k = 0; k < 3; k++) {
        let a = spot(tri[t + k]!);
        let b = spot(tri[t + ((k + 1) % 3)]!);
        if (a === b) continue;
        if (turnSum < 0) [a, b] = [b, a];
        if (!rim.delete(key(b, a))) rim.add(key(a, b));
      }
  }

  const out: Piece[] = [];
  const add = (seg: Seg, ids: readonly number[], pts: readonly P2[], soft: boolean): void => {
    const n = pts.length - 1;
    out.push({ seg, from: ids[0]!, to: ids[n]!, out: [pts[1]![0] - pts[0]![0], pts[1]![1] - pts[0]![1]], into: [pts[n]![0] - pts[n - 1]![0], pts[n]![1] - pts[n - 1]![1]], soft });
  };
  const E = mesh.edges;
  if (table && E)
    for (let e = 0; e < table.kinds.length; e++) {
      const s0 = table.segStart[e]!;
      const s1 = table.segStart[e + 1]!;
      // 꺾은선의 첫 점이 면 상자 밖이면 볼 것도 없다
      if (s1 <= s0 || [0, 1, 2].some((k) => E[s0 * 6 + k]! < lo[k]! - tol || E[s0 * 6 + k]! > hi[k]! + tol)) continue;
      const ids: number[] = [];
      const raw: number[] = [];
      for (let g = s0; g <= s1; g++) {
        const i = g < s1 ? g * 6 : (g - 1) * 6 + 3;
        const n = spots.id(E, i, false);
        if (n < 0) break;
        if (n !== ids[ids.length - 1]) {
          ids.push(n);
          raw.push(i);
        }
        if (g === s1 && ids.length > 1) raw.push(-1);
      }
      if (raw.pop() !== -1) continue;
      const along = ids.slice(1).every((n, i) => rim.has(key(ids[i]!, n)));
      if (!along && !ids.slice(1).every((n, i) => rim.has(key(n, ids[i]!)))) continue;
      // 이은 면끼리 모서리를 따로 적은 파일은 같은 자리에 모서리가 둘이다 — 하나만 쓴다
      ids.slice(1).forEach((n, i) => rim.delete(along ? key(ids[i]!, n) : key(n, ids[i]!)));
      const pts = raw.map((i) => to2(E, i));
      const segs = edgeSegs(table, e, kinds, pts, ids[0] === ids[ids.length - 1], at2);
      const way = along ? segs : segs?.map(flip).reverse();
      if (!along) {
        ids.reverse();
        pts.reverse();
      }
      if (!way) add({ kind: 'poly', pts }, ids, pts, true);
      else if (way.length === 1) add(way[0]!, ids, pts, false);
      else {
        // 닫힌 곡선의 이음매를 넘는 모서리는 두 토막 — 그 사이 자리는 이 모서리만 아는 번호로
        const mid = -1 - out.length;
        const [a, b] = way as [Seg, Seg];
        add(a, [ids[0]!, mid], pts.slice(0, 2), false);
        add(b, [mid, ids[ids.length - 1]!], pts.slice(-2), false);
      }
    }
  // 모서리 표에 없는 경계는 변 그대로(다각형 · 삼각형 면은 그것이 파일의 모양이다)
  for (const k of rim) {
    const ids = k.split(',').map(Number);
    const pts = ids.map((n) => to2(spots.at[n]!));
    add({ kind: 'line', a: pts[0]!, b: pts[1]! }, ids, pts, !faces.every((f) => f.faceted));
  }
  return out;
}

/** 모서리 하나의 식(모서리 방향으로). 식이 없으면 null */
export function edgeSegs(table: StepEdgeTable, e: number, kinds: readonly string[], pts: readonly P2[], closed: boolean, { n: normal, turn, point: to2, dir }: Flat): Seg[] | null {
  const kind = kinds[table.kinds[e]!];
  const a = pts[0]!;
  const b = pts[pts.length - 1]!;
  if (kind === 'line') {
    const q = table.params.subarray(e * 8, e * 8 + 8);
    const ends: [P2, P2] = [to2(q), to2(q, 5)];
    const near = far(a, b) * 1e-3;
    return [far(ends[0], a) <= near && far(ends[1], b) <= near ? { kind: 'line', a: ends[0], b: ends[1] } : { kind: 'line', a, b }];
  }
  const c = edgeCurve(table, e, kinds);
  if (!c) return null;
  if (c.kind === 'bspline') {
    // 차수 11은 AutoCAD SPLINE이 받는 위쪽 끝
    if (c.degree > 11) return null;
    const n = c.knots.length - c.degree - 1;
    const stride = c.rational ? 4 : 3;
    const H = Array.from({ length: n }, (_, i): [number, number, number] => {
      const w = c.rational ? c.ctrl[i * stride + 3]! : 1;
      const q = to2(c.ctrl, i * stride);
      return [q[0] * w, q[1] * w, w];
    });
    const u0 = c.knots[c.degree]!;
    const u1 = c.knots[n]!;
    let lo = Math.min(c.ta, c.tb);
    let hi = Math.max(c.ta, c.tb);
    const eps = (u1 - u0) * 1e-10;
    if (c.period > 0) {
      const back = Math.floor((lo - u0 + eps) / c.period) * c.period;
      lo -= back;
      hi -= back;
    }
    const cut = (x: number, y: number): Seg => plain(clipSpline(c.degree, c.knots, H, Math.max(x, u0), Math.min(y, u1)));
    const out = c.period > 0 && hi > u1 + eps ? [cut(lo, u1), cut(u0, hi - c.period)] : [cut(lo, hi)];
    return c.tb < c.ta ? out.map(flip).reverse() : out;
  }
  // 원 · 타원의 평면이 면과 어긋나면(파일 오류) 꺾은선으로
  if (Math.abs(dot(unit(turn(c.normal)), normal)) < 1 - 2e-6) return null;
  const x = c.x ?? cross(c.normal, Math.abs(unit(c.normal)[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0]);
  const E = ellipseEval({ center: c.center, normal: c.normal, x, a: c.kind === 'circle' ? c.r : c.a, b: c.kind === 'circle' ? c.r : c.b });
  if (!E) return null;
  const [ra, rb] = c.kind === 'circle' ? [c.r, c.r] : [c.a, c.b];
  // 두 축은 서로 직각이고 길이는 공간에서 잰 그대로(방향이 반올림되어 조금 기운 원이 타원이 되지 않게)
  const [px, py] = [dir(E.X), dir(E.Y)];
  const k = Math.hypot(...turn(E.X)) / len2(px);
  const u: P2 = [px[0] * k, px[1] * k];
  const s: Conic = { kind: 'conic', c: to2(c.center), u: [u[0] * ra, u[1] * ra], v: x2(px, py) < 0 ? [u[1] * rb, -u[0] * rb] : [-u[1] * rb, u[0] * rb], t0: 0, t1: 0 };
  if (c.ta !== undefined && c.tb !== undefined && !closed) return [{ ...s, t0: c.ta, t1: c.tb }];
  if (!closed) return null;
  const d: P2 = [a[0] - s.c[0], a[1] - s.c[1]];
  const t0 = Math.atan2((d[0] * s.v[0] + d[1] * s.v[1]) / len2(s.v) ** 2, (d[0] * s.u[0] + d[1] * s.u[1]) / len2(s.u) ** 2);
  return [{ ...s, t0, t1: t0 + TURN * Math.sign(green({ kind: 'poly', pts: [...pts] }) * x2(s.u, s.v)) }];
}

// ───────────────────────── 고리 잇기 ─────────────────────────

/** 토막들을 고리로. 여럿이 만나는 점에서는 면을 왼쪽에 둔 채 가장 안쪽으로 도는 것을 고른다. 끝까지 이어지지 않으면 null */
export function chain(list: readonly Piece[]): Piece[][] | null {
  const from = new Map<number, Piece[]>();
  for (const p of list) {
    const q = from.get(p.from);
    if (q) q.push(p);
    else from.set(p.from, [p]);
  }
  const left = new Set(list);
  const out: Piece[][] = [];
  for (const first of list) {
    if (!left.has(first)) continue;
    const loop: Piece[] = [];
    for (let p = first; ; ) {
      left.delete(p);
      loop.push(p);
      const back = Math.atan2(-p.into[1], -p.into[0]);
      const open = (from.get(p.to) ?? []).filter((q) => q === first || left.has(q));
      if (!open.length) return null;
      // 들어온 길을 되돌아보는 쪽에서 시계 방향으로 가장 먼저 만나는 것
      const turn = (q: Piece): number => (((back - Math.atan2(q.out[1], q.out[0])) % TURN) + TURN) % TURN || TURN;
      const next = open.reduce((m, q) => (turn(q) < turn(m) ? q : m));
      if (next === first) break;
      p = next;
    }
    out.push(loop);
  }
  return out;
}

/** 이어지는 같은 원 · 타원의 호를 하나로(반원 둘로 적은 구멍은 원 하나). 같은 곡선이 아니면 null */
export function joinConics(a: Seg, b: Seg, near: (r: number) => number): Conic | null {
  if (a.kind !== 'conic' || b.kind !== 'conic') return null;
  const r = len2(a.u);
  const e = near(r);
  if (far(a.c, b.c) > e || Math.abs(r - len2(b.u)) > e || Math.abs(len2(a.v) - len2(b.v)) > e) return null;
  if (Math.abs(r - len2(a.v)) > r * 1e-9 && Math.abs(x2(a.u, b.u)) > r * e) return null;
  const way = Math.sign(a.t1 - a.t0);
  const wb = Math.sign(b.t1 - b.t0) * Math.sign(x2(b.u, b.v)) * Math.sign(x2(a.u, a.v));
  return way === wb && Math.abs(a.t1 - a.t0) + Math.abs(b.t1 - b.t0) <= TURN * (1 + 1e-4) ? { ...a, t1: a.t1 + way * Math.abs(b.t1 - b.t0) } : null;
}

/** 한 고리의 토막 다듬기: 꺾은선을 모으고, 직선 · 꺾은선의 끝을 이웃 곡선에 붙이고, 한 원 · 타원을 나눠 적은 것을 하나로 */
export function finish(loop: readonly Piece[], near: (r: number) => number): { segs: Seg[]; rough: Seg[]; gap: number } {
  const n = loop.length;
  // 표에 없는 변이 이어지면 한 꺾은선으로(고리 시작은 단단한 토막 뒤로)
  const start = Math.max(0, loop.findIndex((p, i) => !p.soft && loop[(i + n - 1) % n]!.soft));
  const segs: Seg[] = [];
  let run = false;
  for (let i = 0; i < n; i++) {
    const p = loop[(start + i) % n]!;
    const last = segs[segs.length - 1];
    if (p.soft && run && last?.kind === 'poly') last.pts.push(...(p.seg.kind === 'poly' ? p.seg.pts : [segStart(p.seg), segEnd(p.seg)]).slice(1));
    else segs.push(p.soft && p.seg.kind === 'line' ? { kind: 'poly', pts: [p.seg.a, p.seg.b] } : p.seg);
    run = p.soft;
  }
  for (let i = 0; segs.length > 1 && i < segs.length; ) {
    const k = (i + 1) % segs.length;
    const one = joinConics(segs[i]!, segs[k]!, near);
    if (one) {
      segs[i] = one;
      segs.splice(k, 1);
      if (k < i) i--;
    } else i++;
  }
  const only = segs[0]!;
  if (segs.length === 1 && only.kind === 'conic' && Math.abs(Math.abs(only.t1 - only.t0) - TURN) < 1e-2) only.t1 = only.t0 + TURN * Math.sign(only.t1 - only.t0);
  let gap = 0;
  const loose = (s: Seg): s is Extract<Seg, { kind: 'line' | 'poly' }> => s.kind === 'line' || s.kind === 'poly';
  const put = (s: Extract<Seg, { kind: 'line' | 'poly' }>, end: boolean, p: P2): void => {
    if (s.kind === 'line') s[end ? 'b' : 'a'] = p;
    else s.pts[end ? s.pts.length - 1 : 0] = p;
  };
  segs.forEach((s, i) => {
    const t = segs[(i + 1) % segs.length]!;
    if (loose(t)) put(t, false, segEnd(s));
    else if (loose(s)) put(s, true, segStart(t));
    else gap = Math.max(gap, far(segEnd(s), segStart(t)));
  });
  return { segs, rough: segs.filter((s) => s.kind === 'poly' && !s.exact && sagitta(s.pts).max > 0), gap };
}

/** 고른 평평한 면들의 윤곽(2D 틀은 첫 면의 것). mm은 1 mm가 장면 단위로 얼마인지 */
export function faceOutline(faces: readonly OutlineFace[], kinds: readonly string[], mm = 1): Outline | OutlineFail {
  const first = faces[0]!;
  const n = unit(first.normal);
  const lin = (m: ArrayLike<number> | undefined, v: ArrayLike<number>, i = 0): V3 => {
    const [x, y, z] = [v[i]!, v[i + 1]!, v[i + 2]!];
    return m ? [m[0]! * x + m[4]! * y + m[8]! * z, m[1]! * x + m[5]! * y + m[9]! * z, m[2]! * x + m[6]! * y + m[10]! * z] : [x, y, z];
  };
  const world = (mesh: Mesh3d, p: ArrayLike<number>, i = 0): V3 => {
    const o = mesh.origin ?? [0, 0, 0];
    const m = mesh.matrix;
    const q = lin(m, [p[i]! + o[0], p[i + 1]! + o[1], p[i + 2]! + o[2]]);
    return m ? [q[0] + m[12]!, q[1] + m[13]!, q[2] + m[14]!] : q;
  };
  // 부품 자기 좌표의 X · Z(세계에서)
  const ax = unit(lin(first.mesh.matrix, [1, 0, 0]));
  const az = unit(lin(first.mesh.matrix, [0, 0, 1]));
  const side = cross(az, n);
  const X = unit(Math.hypot(...side) < PARALLEL ? ax.map((v, k) => v - dot(ax, n) * n[k]!) : side);
  const Y = cross(n, X);
  const vert = (f: OutlineFace, t: number): V3 => world(f.mesh, f.mesh.positions, (f.mesh.indices ? f.mesh.indices[t]! : t) * 3);
  const ref = vert(first, first.triStart * 3);
  const sub = (p: V3, q: V3): V3 => [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
  const flatTo = (p: V3): P2 => {
    const d = sub(p, ref);
    return [dot(d, X), dot(d, Y)];
  };

  if (faces.some((f) => Math.hypot(...cross(unit(f.normal), n)) > PARALLEL)) return 'apart';
  const corners = faces.map((f) => Array.from({ length: f.triangles * 3 }, (_, i) => vert(f, f.triStart * 3 + i)));
  const extent = (pts: readonly V3[]): number => {
    const q = pts.map(flatTo);
    const w = [0, 1].map((k) => q.reduce((m, p) => Math.max(m, p[k]!), -Infinity) - q.reduce((m, p) => Math.min(m, p[k]!), Infinity));
    return Math.hypot(w[0]!, w[1]!);
  };
  const size = extent(corners.flat());
  // 같은 평면인지: 가장 넓은 면의 꼭짓점으로 구한 평면에서 잰다(적힌 방향은 좌표보다 성글게 반올림되기도 한다). 멀리 있는 면일수록 그 평면의 기울기 오차만큼 넉넉히
  const big = faces.reduce((m, f, i) => (f.area > faces[m]!.area ? i : m), 0);
  const base = corners[big]!;
  const sum3: V3 = [0, 0, 0];
  for (let t = 0; t < base.length; t += 3) cross(sub(base[t + 1]!, base[t]!), sub(base[t + 2]!, base[t]!)).forEach((v, k) => (sum3[k]! += v));
  const up = unit(sum3);
  const width = faces[big]!.area / (extent(base) || 1);
  if (corners.some((c, i) => i !== big && c.some((p) => Math.abs(dot(sub(p, base[0]!), up)) > ROUNDING * mm * (1 + (2 * Math.hypot(...sub(p, base[0]!))) / width)))) return 'apart';

  const near = (r: number): number => Math.min(size * 1e-5, r * 1e-3);
  const byMesh = new Map<string, OutlineFace[]>();
  for (const f of faces) byMesh.set(f.mesh.id, [...(byMesh.get(f.mesh.id) ?? []), f]);
  const loops: Loop[] = [];
  const rough: Seg[] = [];
  let gap = 0;
  let sum = 0;
  let rim = 0;
  for (const group of byMesh.values()) {
    const mesh = group[0]!.mesh;
    const turn = (v: ArrayLike<number>): V3 => lin(mesh.matrix, v);
    const made = chain(
      pieces(group, kinds, {
        n,
        turn,
        point: (p, i) => flatTo(world(mesh, p, i)),
        dir: (v) => {
          const d = turn(v);
          return [dot(d, X), dot(d, Y)];
        },
      }),
    );
    if (!made?.length) return 'open';
    for (const loop of made) {
      const r = finish(loop, near);
      gap = Math.max(gap, r.gap);
      rough.push(...r.rough);
      const area = r.segs.reduce((v, s) => v + green(s), 0);
      sum += area;
      rim += r.segs.reduce((v, s) => v + span(s), 0);
      loops.push({ segs: r.segs, area: Math.abs(area), hole: area < 0 });
    }
  }
  const off = rough.map((s) => sagitta(s.kind === 'poly' ? s.pts : []));
  const sag = off.reduce((m, v) => Math.max(m, v.max), 0);
  const want = faces.reduce((v, f) => v + f.area, 0);
  // 파일 좌표의 반올림만큼은 둘레를 따라, 꺾은선은 곡선과의 사이 넓이만큼 다를 수 있다. 면 넓이가 근삿값이면 더 넉넉히
  if (!(Math.abs(sum - want) <= rim * Math.max(size * 1e-5, ROUNDING * mm) + 2 * off.reduce((v, x) => v + x.area, 0) + (faces.every((f) => f.exact) ? 1e-9 : 1e-3) * want)) return 'open';
  const ends = [Infinity, Infinity, -Infinity, -Infinity];
  for (const l of loops)
    for (const s of l.segs)
      for (const [x, y] of extremes(s)) {
        ends[0] = Math.min(ends[0]!, x);
        ends[1] = Math.min(ends[1]!, y);
        ends[2] = Math.max(ends[2]!, x);
        ends[3] = Math.max(ends[3]!, y);
      }
  return {
    loops: loops.map((l) => ({ ...l, segs: l.segs.map((s) => shift(s, ends[0]!, ends[1]!)) })).sort((a, b) => Number(a.hole) - Number(b.hole)),
    size: [ends[2]! - ends[0]!, ends[3]! - ends[1]!],
    rough: rough.length,
    sag,
    gap,
  };
}
