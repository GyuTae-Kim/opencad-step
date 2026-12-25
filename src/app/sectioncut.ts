/**
 * 자른 자리의 윤곽(559차 — 순수, DOM 없음. 내보내기 조각): 켜 둔 단면의 평면이 부품을 자른 모양을 면의 식 그대로 이어 실제 크기의 2D 고리로 만든다(DXF로 쓰는 것은 dxf.ts).
 *
 * - 고리의 이음은 그물에서, 모양은 파일의 식에서 읽는다: 그물 꼭짓점은 곡면 위의 점이라 어느 면과 면이 이어지는지는 그물이 바로 알려 주고, 이어지는 점은 두 면이 나눠 쓰는
 *   모서리 곡선이 평면과 만나는 점 하나다(두 면이 같은 점을 쓰므로 고리가 닫힌다). 화면 삼각형이 스치며 놓친 모서리 교점도 식으로 찾는다
 * - 면마다: 평면은 직선, 원기둥은 직선 · 원 · 타원, 원뿔은 직선 · 원 · 타원 · 유리 2차 곡선(포물선 · 쌍곡선), 구는 원, 원환은 축에 수직이거나 축을 담으면 원. 그 밖의 원환과 자유 곡면은
 *   곡면과 평면에 함께 붙인 점과 그 자리의 접선(곡면 기울기 × 평면 법선)을 지나는 3차 스플라인이고, 곡면까지 잰 차이와 곡선 수를 돌려준다(561차). 접선을 정할 수 없거나
 *   스플라인이 더 길어지는 곡선은 허용 오차 안으로 이은 꺾은선이다
 * - 평면이 꼭짓점 · 모서리 · 평평한 면을 꼭 지나면 「남는 쪽에서 본 끝」으로 친다: 그 자리에 놓인 면은 잘린 쪽이라 남는 부품의 윤곽이 온전히 나온다. 스치기만 한 곡면은 자르지 않은 것이다
 * - 2D 자리는 면 윤곽(outline.ts)과 같은 규칙: 잘라 낸 쪽에서 본 그대로(X × Y = 잘라 내는 쪽), 위를 보면 X가 장면 X, 그 밖은 Y가 장면 위쪽. 원점은 왼쪽 아래
 */
import type { Mesh3d } from 'opencad-viewer3d/types';
import { bsplineEval, edgeCurve, ellipseEval, nearestOnBspline } from '../edgecurve';
import { shapeKind } from '../facekind';
import type { StepEdgeTable, StepFaceTable } from '../scene';
import type { FaceSurface } from './facesnap';
import { type Conic, extremes, flip, green, joinConics, type Loop, onConic, type Outline, type P2, sagitta, type Seg, segEnd, segStart, shift } from './outline';
import { Points } from './points';

type V3 = [number, number, number];

/** 자를 부품 하나 */
export interface CutPart {
  mesh: Mesh3d;
  /** 면 표(없으면 삼각형이 곧 모양이다) */
  faces: Pick<StepFaceTable, 'triStart' | 'kinds' | 'params' | 'like'> | null;
  edges: Pick<StepEdgeTable, 'segStart' | 'kinds' | 'params' | 'curveStart' | 'curves'> | null;
  /** 면 표에 식이 없는 곡면(facesurf.ts) */
  surf?: (face: number) => FaceSurface | null | undefined;
}
export interface CutNames {
  faces: readonly string[];
  edges: readonly string[];
}
export interface CutLoop extends Loop {
  /** 끝까지 이어지지 않은 윤곽 */
  open?: true;
  /** 578차: 반단면의 가운데 선에서 끊은 것이라 이어지지 않은 것이 아니다(cuthalf.ts) */
  split?: true;
}
export interface Cut extends Outline {
  loops: CutLoop[];
  open: number;
  /** rough · sag를 3차 스플라인으로 맞춘 것과 꺾은선으로 나눈 것 */
  fair: Fits;
  bent: Fits;
  /** 잘린 몸체들(준 부품들 가운데 몇 번째) */
  parts: number[];
}
/** 식 그대로 적지 못하고 맞춰 적은 곡선 수와 곡선과의 가장 큰 차이 */
export interface Fits {
  n: number;
  sag: number;
}
/** 부품 하나를 자른 고리들(단면 좌표 — 옮기지 않은 자리)과 3차 스플라인으로(fair) · 꺾은선으로(bent) 맞춘 곡선들, 가장 큰 틈 */
export interface CutBody {
  /** 준 부품들 가운데 몇 번째 */
  part: number;
  loops: CutLoop[];
  fair: Fits;
  bent: Fits;
  gap: number;
}
/** 단면 좌표: 세계의 점 = x·X + y·Y + offset·n */
export interface CutFrame {
  X: V3;
  Y: V3;
  n: V3;
  offset: number;
}

/** 자른 곡선 한 토막(그물 좌표). quad는 유리 2차 베지에(가운데 조절점과 무게 — 포물선 · 쌍곡선), cubic은 3차 스플라인, poly · cubic의 sag는 곡선과의 차이(없으면 화면 꺾은선이라 따로 잰다) */
type Arc3 = { kind: 'conic'; c: V3; u: V3; v: V3; t0: number; t1: number };
type Seg3 = { kind: 'line'; a: V3; b: V3 } | { kind: 'poly'; pts: V3[]; sag?: number } | { kind: 'cubic'; ctrl: V3[]; knots: number[]; sag: number } | Arc3 | { kind: 'quad'; p: [V3, V3, V3]; w: number };
/** 자른 점 사이의 곡선 — a · b는 점 번호(닫힌 곡선은 -1) */
interface Piece {
  a: number;
  b: number;
  segs: Seg3[];
}

const TURN = 2 * Math.PI;
/** 파일 좌표의 반올림으로 볼 거리(mm) */
const ROUNDING = 2e-3;
/** 꺾은선으로 적는 곡선의 허용 차이(mm) */
const CHORD = 0.01;
const dot = (a: readonly number[], b: readonly number[]): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const cross = (a: readonly number[], b: readonly number[]): V3 => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
const sub = (a: readonly number[], b: readonly number[]): V3 => [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!];
const along = (a: readonly number[], d: readonly number[], t: number): V3 => [a[0]! + d[0]! * t, a[1]! + d[1]! * t, a[2]! + d[2]! * t];
const len = (a: readonly number[]): number => Math.hypot(a[0]!, a[1]!, a[2]!);
const unit = (a: readonly number[]): V3 => {
  const l = len(a) || 1;
  return [a[0]! / l, a[1]! / l, a[2]! / l];
};
const apart = (a: readonly number[], b: readonly number[]): number => len(sub(a, b));
const mid3 = (a: readonly number[], b: readonly number[]): V3 => [(a[0]! + b[0]!) / 2, (a[1]! + b[1]!) / 2, (a[2]! + b[2]!) / 2];
const v3 = (a: ArrayLike<number>, i: number): V3 => [a[i]!, a[i + 1]!, a[i + 2]!];
/** 각 차이를 (-π, π]로 */
const near0 = (t: number): number => t - TURN * Math.round(t / TURN);
const at3 = (s: Arc3, t: number): V3 => along(along(s.c, s.u, Math.cos(t)), s.v, Math.sin(t));
const angleOn = (s: Pick<Arc3, 'c' | 'u' | 'v'>, p: V3): number => {
  const d = sub(p, s.c);
  return Math.atan2(dot(d, s.v) / dot(s.v, s.v), dot(d, s.u) / dot(s.u, s.u));
};
/** 곡선에서 p에 가장 가까운 점의 각. 축을 거의 담은 평면의 타원은 아주 길어, 가운데서 본 각으로는 반올림만큼 벗어난 끝점이 긴 축을 따라 0.1 mm 넘게 밀린다 */
function angleNear(s: Arc3, p: V3): number {
  let t = angleOn(s, p);
  let off = apart(p, at3(s, t));
  for (let i = 0; i < 6 && off > 0; i++) {
    const g = along(s.v.map((v) => v * Math.cos(t)), s.u, -Math.sin(t));
    const next = t + dot(sub(p, at3(s, t)), g) / dot(g, g);
    const now = apart(p, at3(s, next));
    if (!(now < off)) break;
    [t, off] = [next, now];
  }
  return t;
}
/** [lo, hi]에서 부호가 바뀌는 자리 */
function root(f: (t: number) => number, lo: number, hi: number): number {
  const up = f(hi) > 0;
  for (let i = 0; i < 60; i++) {
    const m = (lo + hi) / 2;
    if (f(m) > 0 === up) hi = m;
    else lo = m;
  }
  return (lo + hi) / 2;
}

/** 그물 좌표의 자르는 평면: n(단위 — 잘라 내는 쪽)·p = d */
interface Plane {
  n: V3;
  d: number;
}

/** 그물 하나를 자른 곡선들과 점들. 평면이 지나지 않으면 null */
function cutMesh(part: CutPart, names: CutNames, { n, d }: Plane, mm: number): { pieces: Piece[]; at: V3[]; tol: number } | null {
  const { mesh, edges: table } = part;
  const { positions: P, indices: I } = mesh;
  const count = I ? I.length : P.length / 3;
  const faces = part.faces ?? { triStart: Uint32Array.of(0, count / 3), kinds: Uint8Array.of(255), params: new Float64Array(8) };
  const lo: V3 = [Infinity, Infinity, Infinity];
  const hi: V3 = [-Infinity, -Infinity, -Infinity];
  const S = new Float64Array(P.length / 3);
  let [low, high] = [Infinity, -Infinity];
  for (let i = 0; i < S.length; i++) {
    const s = (S[i] = P[i * 3]! * n[0] + P[i * 3 + 1]! * n[1] + P[i * 3 + 2]! * n[2] - d);
    if (s < low) low = s;
    if (s > high) high = s;
    for (let k = 0; k < 3; k++) {
      const v = P[i * 3 + k]!;
      if (v < lo[k]!) lo[k] = v;
      if (v > hi[k]!) hi[k] = v;
    }
  }
  const size = apart(hi, lo);
  const reach = Math.max(...lo.map(Math.abs), ...hi.map(Math.abs));
  const tol = Math.max(Math.min(ROUNDING * mm, size * 2e-4), reach * 3e-7);
  // 휜 면은 화면 꼭짓점보다 조금 더 나간다 — 상자가 그만큼도 닿지 않으면 볼 것이 없다
  if (!(low < size * 0.05 + tol && high > -size * 0.05 - tol)) return null;

  // ── 평면에 걸치거나 닿을 수 있는 삼각형만 ──
  const kindOf = (f: number): string => (part.faces ? shapeKind(faces, f, names.faces) : 'triangulated');
  const raw = (k: string): boolean => k === 'polygon' || k === 'triangulated';
  const corner = (t: number): number => (I ? I[t]! : t);
  const faceOf: number[] = [];
  const verts: number[] = [];
  for (let f = 0; f < faces.kinds.length; f++)
    for (let t = faces.triStart[f]! * 3; t < faces.triStart[f + 1]! * 3; t += 3) {
      const [a, b, c] = [corner(t), corner(t + 1), corner(t + 2)];
      const bottom = Math.min(S[a]!, S[b]!, S[c]!);
      const top = Math.max(S[a]!, S[b]!, S[c]!);
      if (bottom > tol || top < -tol) {
        // 네 토막 이상으로 나눈 원호의 처짐은 현의 1/4보다 작다
        const [p, q, r] = [v3(P, a * 3), v3(P, b * 3), v3(P, c * 3)];
        if (Math.max(bottom, -top) > tol + 0.25 * Math.max(apart(p, q), apart(q, r), apart(r, p))) continue;
      }
      faceOf.push(f);
      verts.push(a, b, c);
    }
  if (!verts.length) return null;
  /** 면마다 추린 삼각형의 [처음, 끝) */
  const trisOf = new Map<number, [number, number]>();
  faceOf.forEach((f, t) => {
    const r = trisOf.get(f);
    if (r) r[1] = t + 1;
    else trisOf.set(f, [t, t + 1]);
  });
  const spots = new Points(verts.length + 1);
  const ids = verts.map((v) => spots.id(P, v * 3, true));
  const N = spots.n;
  const pos = new Float64Array(N * 3);
  const s = new Float64Array(N);
  verts.forEach((v, i) => {
    s[ids[i]!] = S[v]!;
    for (let k = 0; k < 3; k++) pos[ids[i]! * 3 + k] = P[v * 3 + k]!;
  });
  const key = (a: number, b: number): number => a * N + b;
  const both = (a: number, b: number): number => (a < b ? key(a, b) : key(b, a));

  // ── 면마다 테두리 변(면을 왼쪽에 둔 방향). 한 면 안에서 마주 도는 변은 지운다 ──
  const rim = new Map<number, number[]>();
  for (let t = 0; t < faceOf.length; ) {
    const f = faceOf[t]!;
    const mine = new Set<number>();
    for (; faceOf[t] === f; t++)
      for (let k = 0; k < 3; k++) {
        const [a, b] = [ids[t * 3 + k]!, ids[t * 3 + ((k + 1) % 3)]!];
        if (a !== b && !mine.delete(key(b, a))) mine.add(key(a, b));
      }
    for (const k of mine) rim.set(k, [...(rim.get(k) ?? []), f]);
  }

  // ── 꼭짓점이 잘리는 쪽인지. 평면에 닿은 꼭짓점은 이어진 것끼리 함께 정한다 ──
  const band = (i: number): boolean => Math.abs(s[i]!) <= tol;
  const up = Uint8Array.from(s, (v) => Number(v > tol));
  const joint = Int32Array.from({ length: N }, (_, i) => i);
  const top = (i: number): number => {
    while (joint[i] !== i) i = joint[i] = joint[joint[i]!]!;
    return i;
  };
  const flat = new Set<number>();
  const votes = new Map<number, [number, number]>();
  const vote = (a: number, b: number, w: 0 | 1): void => {
    if (band(a) === band(b)) return;
    const c = top(band(a) ? a : b);
    const v = votes.get(c) ?? [0, 0];
    v[w] += up[band(a) ? b : a] ? 1 : -1;
    votes.set(c, v);
  };
  for (let t = 0; t < ids.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const [a, b] = [ids[t + k]!, ids[t + ((k + 1) % 3)]!];
      if (band(a) && band(b)) joint[top(a)] = top(b);
    }
  }
  for (let t = 0; t < ids.length; t += 3) {
    const [a, b, c] = [ids[t]!, ids[t + 1]!, ids[t + 2]!];
    const k = kindOf(faceOf[t / 3]!);
    if (a !== b && b !== c && c !== a && band(a) && band(b) && band(c) && (k === 'plane' || raw(k))) flat.add(top(a));
    for (const [p, q] of [[a, b], [b, c], [c, a]] as const) {
      vote(p, q, 1);
      if (rim.has(key(p, q))) vote(p, q, 0);
    }
  }
  // 넓이가 놓인 자리는 잘린 쪽, 점 · 선으로만 닿은 자리는 이웃 모서리가 많은 쪽(스친 곡면은 자르지 않는다)
  for (let i = 0; i < N; i++) {
    if (!band(i)) continue;
    const v = votes.get(top(i)) ?? [0, 0];
    up[i] = Number(flat.has(top(i)) || (v[0] || v[1]) > 0);
  }

  // ── 면의 모양 ──
  const side = (p: V3): number => dot(p, n) - d;
  const params = (f: number) => ({ r1: faces.params[f * 8]!, r2: faces.params[f * 8 + 1]!, a: v3(faces.params, f * 8 + 2), o: v3(faces.params, f * 8 + 5) });
  /** 면까지의 거리와 그 방향(바깥이 어느 쪽인지는 상관없다) */
  type Field = (p: V3) => { d: number; g: V3 };
  const fields = new Map<number, Field | null>();
  const fieldOf = (f: number): Field | null => {
    let x = fields.get(f);
    if (x !== undefined) return x;
    const k = kindOf(f);
    const { r1, r2, a, o } = params(f);
    const split = (p: V3): { z: number; rho: number; e: V3 } => {
      const w = sub(p, o);
      const z = dot(w, a);
      const out = along(w, a, -z);
      return { z, rho: len(out), e: unit(out) };
    };
    x = null;
    if (k === 'cylinder')
      x = (p) => {
        const { rho, e } = split(p);
        return { d: rho - r1, g: e };
      };
    else if (k === 'cone')
      x = (p) => {
        const { z, rho, e } = split(p);
        return { d: (rho - r1) * Math.cos(r2) - z * Math.sin(r2), g: along(e.map((v) => v * Math.cos(r2)), a, -Math.sin(r2)) };
      };
    else if (k === 'sphere') x = (p) => ({ d: apart(p, o) - r1, g: unit(sub(p, o)) });
    else if (k === 'torus')
      x = (p) => {
        const { z, rho, e } = split(p);
        const t = Math.hypot(rho - r1, z) || 1;
        return { d: t - r2, g: along(e.map((v) => (v * (rho - r1)) / t), a, z / t) };
      };
    else {
      const q = part.surf?.(f);
      if (q)
        x = (p) => {
          const w = p.map((v, i) => v / q.k + q.origin[i]!) as V3;
          const [u, v] = q.surf.project(w);
          const [at, su, sv] = q.surf.derivs(u, v);
          const g = unit(cross(su, sv));
          return { d: dot(sub(w, at), g) * q.k, g };
        };
    }
    fields.set(f, x);
    return x;
  };
  /** 평면 안에서 면 위로 옮긴 점. 면이 평면과 거의 나란하거나 멀리 가면 null */
  const foot = (field: Field, p: V3, limit: number): V3 | null => {
    let q = along(p, n, -side(p));
    for (let i = 0; i < 12; i++) {
      const { d: off, g } = field(q);
      const t = along(g, n, -dot(g, n));
      const m = dot(t, t);
      if (!(m > 1e-8)) return null;
      const step = -off / m;
      q = along(q, t, step);
      if (!(apart(q, p) <= limit)) return null;
      if (Math.abs(step) * Math.sqrt(m) <= size * 1e-12) break;
    }
    return q;
  };
  /**
   * 곡선을 따라 놓인 점들(pts — 이웃 사이의 처짐이 limit 안)을 지나는 3차 스플라인들. 두 점과 그 자리의 접선으로 베지에를 놓고(손잡이는 같은 만큼 꺾인 원호의 것에서 시작한다) 곡면까지 재어 want보다 멀면 손잡이를 고치고, 그래도 멀면 가른다.
   * 크게 꺾인 자리(곡면의 모서리)에서는 스플라인을 나눈다. 접선이 없거나 끝내 맞지 않으면 null
   */
  const smooth = (field: Field, pts: readonly V3[], limit: number, want: number): Seg3[] | null => {
    const closed = pts[0] === pts[pts.length - 1];
    /** p에서 to 쪽으로 가는 단위 접선. 곡면이 꺾인 자리면 그쪽으로 조금 들어간 데서 읽는다 */
    const heading = (p: V3, to: V3, crease: boolean): V3 | null => {
      const t = cross(n, field(crease ? along(p, sub(to, p), 1e-3) : p).g);
      const l = len(t);
      const way = dot(t, sub(to, p));
      return l > 1e-4 && Math.abs(way) > l * apart(p, to) * 0.5 ? (t.map((v) => (v / l) * Math.sign(way)) as V3) : null;
    };
    const angle = (a: V3, b: V3): number => Math.atan2(len(cross(a, b)), dot(a, b));
    const near = (p: V3, guide: readonly V3[]): number => {
      let m = Infinity;
      for (let i = 1; i < guide.length; i++) {
        const [a, d] = [guide[i - 1]!, sub(guide[i]!, guide[i - 1]!)];
        m = Math.min(m, apart(p, along(a, d, Math.min(1, Math.max(0, dot(sub(p, a), d) / (dot(d, d) || 1))))));
      }
      return m;
    };
    let worst = 0;
    /** guide의 첫 점에서 끝 점까지: 손잡이 둘씩 ctrl에, 그 길이들을 arm에 더한다. sharp는 두 끝이 곡면이 꺾인 자리인지 */
    type Run = { ctrl: V3[]; arm: [number, number][] };
    const fit = (guide: readonly V3[], out: Run, sharp: readonly [boolean, boolean], deep: number): boolean => {
      const [p, q] = [guide[0]!, guide[guide.length - 1]!];
      const c = apart(p, q);
      let turn = 0;
      for (let i = 2; i < guide.length; i++) turn += angle(sub(guide[i - 1]!, guide[i - 2]!), sub(guide[i]!, guide[i - 1]!));
      if (turn < 1.6 && c > size * 1e-9) {
        const [u, v] = [heading(p, guide[1]!, sharp[0]), heading(q, guide[guide.length - 2]!, sharp[1])];
        if (!u || !v) return false;
        const theta = Math.PI - angle(u, v);
        const h = c / (3 * Math.cos(theta / 4) ** 2);
        const at = (t: number, [l, m]: readonly [number, number]): V3 => {
          const w = [(1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3] as const;
          return [0, 1, 2].map((i) => w[0] * p[i]! + w[1] * (p[i]! + u[i]! * l) + w[2] * (q[i]! + v[i]! * m) + w[3] * q[i]!) as V3;
        };
        let arms: [number, number] = [h, h];
        for (let round = 0; round < 4 && theta < 2; round++) {
          let off = 0;
          for (let k = 1; k < 16 && off <= want; k++) {
            const x = at(k / 16, arms);
            const on = foot(field, x, c);
            off = on && near(on, guide) <= limit * 2 ? Math.max(off, apart(on, x)) : Infinity;
          }
          if (off <= want) {
            worst = Math.max(worst, off);
            out.ctrl.push(along(p, u, arms[0]), along(q, v, arms[1]));
            out.arm.push(arms);
            return true;
          }
          if (off > limit * 200 || round === 3) break;
          // 두 손잡이를 저마다 늘려 일곱 자리의 어긋남을 줄인다(가우스–뉴턴)
          let [aa, ab, bb, ar, br] = [0, 0, 0, 0, 0];
          for (let k = 1; k < 8; k++) {
            const t = k / 8;
            const { d: miss, g } = field(at(t, arms));
            const flat = along(g, n, -dot(g, n));
            const l = len(flat) || 1;
            const [da, db] = [(3 * t * (1 - t) ** 2 * dot(u, flat)) / l, (3 * t * t * (1 - t) * dot(v, flat)) / l];
            [aa, ab, bb, ar, br] = [aa + da * da, ab + da * db, bb + db * db, ar + (da * miss) / l, br + (db * miss) / l];
          }
          const det = aa * bb - ab * ab;
          if (!(det > 1e-9 * aa * bb)) break;
          arms = [arms[0] - (bb * ar - ab * br) / det, arms[1] - (aa * br - ab * ar) / det];
          if (!arms.every((x) => x > h * 0.3 && x < h * 3)) break;
        }
      }
      if (deep > 24) return false;
      if (guide.length === 2) {
        const m = foot(field, mid3(p, q), c);
        return !!m && fit([p, m], out, [sharp[0], false], deep + 1) && fit([m, q], out, [false, sharp[1]], deep + 1);
      }
      // 길이의 가운데에 가장 가까운 점에서 가른다
      const upto = [0];
      for (let i = 1; i < guide.length; i++) upto.push(upto[i - 1]! + apart(guide[i - 1]!, guide[i]!));
      const half = upto[upto.length - 1]! / 2;
      let cut = 1;
      for (let i = 2; i < guide.length - 1; i++) if (Math.abs(upto[i]! - half) < Math.abs(upto[cut]! - half)) cut = i;
      return fit(guide.slice(0, cut + 1), out, [sharp[0], false], deep + 1) && fit(guide.slice(cut), out, [false, sharp[1]], deep + 1);
    };
    // 끝점은 파일의 반올림만큼 곡면에서 떨어져 있을 수 있다: 곡면 위로 옮겨 맞춘 뒤 이웃과 나눠 쓰는 점으로 되돌린다
    const [from, to] = closed ? [pts[0]!, pts[0]!] : [pts[0]!, pts[pts.length - 1]!].map((p) => foot(field, p, tol * 10) ?? p) as [V3, V3];
    // 곡면이 꺾인 자리: 여기서는 접선이 둘이다. 이웃한 두 점의 접선이 다르면 더 많이 꺾인 반쪽으로 좁혀 가고, 좁혀도 꺾임이 남으면 두 접선이 만나는 점에서 나눈다
    const guide: V3[] = [from];
    const breaks = [0];
    const tangent = (p: V3): V3 => unit(cross(n, field(p).g));
    let t0 = tangent(from);
    for (const q of [...pts.slice(1, -1), to]) {
      let [a, b, ta, tb] = [guide[guide.length - 1]!, q, t0, tangent(q)];
      t0 = tb;
      const whole = angle(ta, tb);
      let left = whole;
      for (let k = 0; k < 40 && left > 0.03 && apart(a, b) > limit / 8; k++) {
        if (k > 3 && left < whole / 2) left = 0;
        else {
          const m = foot(field, mid3(a, b), apart(a, b));
          if (!m) return null;
          const tm = tangent(m);
          const [u, v] = [angle(ta, tm), angle(tm, tb)];
          if (u > v) [b, tb, left] = [m, tm, u];
          else [a, ta, left] = [m, tm, v];
        }
      }
      if (left > 0.03) {
        const reach = dot(cross(sub(b, a), tb), n) / dot(cross(ta, tb), n);
        const x = along(a, ta, reach);
        if (!(apart(x, a) <= limit && apart(x, b) <= limit)) return null;
        // 꺾인 점에 붙은 점은 어느 쪽 것인지 모르니 뺀다(양 끝은 남긴다)
        while (guide.length > 1 && !breaks.includes(guide.length - 1) && apart(guide[guide.length - 1]!, x) < limit) guide.pop();
        if (apart(guide[guide.length - 1]!, x) < limit || apart(x, to) < limit) return null;
        breaks.push(guide.push(x) - 1);
        if (apart(x, q) < limit) continue;
      }
      guide.push(q);
    }
    breaks.push(guide.length - 1);
    const runs: Run[] = [];
    for (let i = 1; i < breaks.length; i++) {
      const run: Run = { ctrl: [guide[breaks[i - 1]!]!], arm: [] };
      if (!fit(guide.slice(breaks[i - 1]!, breaks[i]! + 1), run, [i > 1, i < breaks.length - 1], 0)) return null;
      run.ctrl.push(guide[breaks[i]!]!);
      runs.push(run);
    }
    const last = runs[runs.length - 1]!.ctrl;
    [runs[0]!.ctrl[0], last[last.length - 1]] = [pts[0]!, pts[pts.length - 1]!];
    // 재어 본 열다섯 자리 사이에서 조금 더 벌어질 수 있는 몫까지(일곱 자리로는 말한 차이를 12%까지 넘었다)
    const sag = worst * 1.1 + Math.max(apart(from, pts[0]!), apart(to, pts[pts.length - 1]!));
    return runs.map(({ ctrl, arm }): Seg3 => {
      // 매듭 간격을 손잡이 길이에 맞추면 이어진 두 베지에의 속도가 같다(C1): 겹매듭 하나씩이고 이음점은 양옆 손잡이가 정한다
      const knots = [0, 0, 0, 0];
      let k = 0;
      let step = 3 * arm[0]![0];
      arm.forEach(([l], i) => {
        if (i) step *= l / arm[i - 1]![1];
        knots.push((k += step), k);
      });
      return { kind: 'cubic', ctrl, knots: [...knots, k, k], sag };
    });
  };
  const flatness = 5e-4 * mm;
  const ring = (c: V3, r: number): Arc3 => {
    const u = unit(cross(n, Math.abs(n[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0]));
    return { kind: 'conic', c, u: u.map((x) => x * r) as V3, v: cross(n, u).map((x) => x * r) as V3, t0: 0, t1: 0 };
  };
  /** 두 축으로: e1는 단위, n에서 보아 u → v가 반시계 */
  const oval = (c: V3, e1: V3, ra: number, rb: number): Arc3 => (Math.abs(ra - rb) <= flatness && Math.abs(ra - rb) <= ra * 1e-4 ? ring(c, Math.min(ra, rb)) : { kind: 'conic', c, u: e1.map((x) => x * ra) as V3, v: cross(n, e1).map((x) => x * rb) as V3, t0: 0, t1: 0 });
  /** 원뿔: 꼭짓점과 벌어지는 쪽 축, 기울기 */
  const coneOf = (f: number): { apex: V3; a: V3; k: number } => {
    const { r1, r2, a, o } = params(f);
    const k = Math.tan(r2);
    return { apex: along(o, a, -r1 / k), a: k < 0 ? [-a[0], -a[1], -a[2]] : a, k: Math.abs(k) };
  };
  /** 면이 평면과 만나는 원 · 타원들(없으면 빈 배열). hint는 자른 자리의 점 하나 */
  const conicsOf = (f: number, hint: V3 | null): Arc3[] => {
    const k = kindOf(f);
    const { r1, r2, a, o } = params(f);
    const c = dot(a, n);
    const h = d - dot(n, o);
    if (k === 'cylinder') return Math.abs(c) < 1e-7 ? [] : [oval(along(o, a, h / c), unit(cross(n, Math.abs(c) > 1 - 1e-14 ? (Math.abs(n[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0]) : a)), r1, r1 / Math.abs(c))];
    if (k === 'sphere') return r1 * r1 > h * h ? [ring(along(o, n, h), Math.sqrt(r1 * r1 - h * h))] : [];
    if (k === 'cone') {
      const { apex, a: ax, k: slope } = coneOf(f);
      const q = along(n, ax, -dot(n, ax));
      const tilt = len(q);
      const e = tilt > 1e-12 ? unit(q) : unit(cross(ax, Math.abs(ax[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0]));
      const [s1, s2] = [1, -1].map((w) => -side(apex) / (dot(n, ax) + w * slope * tilt)) as [number, number];
      if (!(s1 > 0 && s2 > 0 && Math.max(s1, s2) * (1 + slope) < size * 1e7)) return [];
      const [p1, p2] = [along(along(apex, ax, s1), e, s1 * slope), along(along(apex, ax, s2), e, -s2 * slope)];
      return [oval(mid3(p1, p2), unit(sub(p1, p2)), apart(p1, p2) / 2, slope * Math.sqrt(s1 * s2))];
    }
    if (k === 'torus') {
      if (len(cross(a, n)) * (Math.abs(r1) + r2) <= flatness * 0.1) {
        const z = h / c;
        // 둥글림이 끝나는 면에 꼭 놓인 평면은 셈의 반올림으로 조금 벗어나도 관의 꼭대기 원이다
        const w = Math.abs(z) <= r2 + tol ? Math.max(r2 * r2 - z * z, 0) : -1;
        return w >= 0 ? [r1 + Math.sqrt(w), r1 - Math.sqrt(w)].filter((r) => r > 0).map((r) => ring(along(o, a, z), r)) : [];
      }
      if (Math.abs(c) * (Math.abs(r1) + r2) <= flatness * 0.1 && Math.abs(h) <= flatness * 0.1) return [1, -1].map((w) => ring(along(o, unit(cross(n, a)), w * r1), r2));
      return [];
    }
    // 돌린 곡면을 축에 수직으로 자르면 원이다
    const q = part.surf?.(f);
    const turned = q && 'a0' in q.surf && 'ax' in q.surf ? (q.surf as unknown as { a0: V3; ax: V3 }) : null;
    const field = turned && hint ? fieldOf(f) : null;
    if (!turned || !field || len(cross(turned.ax, n)) * size > flatness * 0.1) return [];
    const base = turned.a0.map((v, i) => (v - q!.origin[i]!) * q!.k) as V3;
    const centre = along(base, turned.ax, (d - dot(n, base)) / dot(n, turned.ax));
    const on = foot(field, hint!, size);
    return on ? [ring(centre, apart(on, centre))] : [];
  };
  /** 거의 곧은 긴 타원 토막은 두 점을 잇는 직선으로 */
  const straighten = (c: Arc3, a: V3, b: V3): Seg3 => {
    const m = at3(c, (c.t0 + c.t1) / 2);
    return Math.max(len(c.u), len(c.v)) > 30 * Math.min(len(c.u), len(c.v)) && Math.abs(c.t1 - c.t0) < 1 && len(cross(sub(m, a), unit(sub(b, a)))) <= flatness ? { kind: 'line', a, b } : c;
  };
  /** 두 점 사이를 도는 토막: way는 도는 쪽(1 반시계) */
  const arc = (c: Arc3, a: V3, b: V3, way: number): Seg3 => {
    const t0 = angleNear(c, a);
    const turn = (((angleNear(c, b) - t0) * way) % TURN + TURN) % TURN;
    return straighten({ ...c, t0, t1: t0 + way * turn }, a, b);
  };

  /** 길이 곡선 둘레를 돈 각 */
  const swept = (path: readonly V3[], c: Arc3): number => path.slice(1).reduce((m, p, i) => m + near0(angleOn(c, p) - angleOn(c, path[i]!)), 0);
  const around = (turn: number): boolean => Math.abs(Math.abs(turn) - TURN) < 1;
  const twins = (list: readonly Arc3[]): boolean => list.length === 2 && apart(list[0]!.c, list[1]!.c) <= size * 1e-9;
  /** 면 안에서 닫힌 길들의 곡선. 꼭대기를 스치듯 자르면 화면 삼각형을 자른 길은 여러 섬으로 끊기지만 곡선은 온전한 원이다 — 원마다 한 번만 */
  const islands = (f: number, runs: readonly { path: V3[]; mesh: number }[], lone: boolean): Piece[] => {
    const list = runs.length && ['cylinder', 'cone', 'sphere', 'torus'].includes(kindOf(f)) ? conicsOf(f, null) : [];
    if (list.length !== 1 && !twins(list)) return runs.map((r) => ({ a: -1, b: -1, segs: trace(f, r.path, true, r.mesh) })).filter((p) => p.segs.length);
    const way = bulge(f);
    // 테두리를 넘는 길이 따로 있으면(lone 아님) 그 곡선은 이미 이어졌다
    const turns = runs.map((r) => swept(r.path, list[0]!)).filter((t) => lone || around(t));
    // 온전히 돈 길은 도는 쪽이 원을 고르고, 섬이 있으면 모든 원이 있다
    return list.flatMap((c, i) => (turns.some((t) => !around(t) || i === 0 === t * way > 0) ? [{ a: -1, b: -1, segs: [{ ...c, t0: 0, t1: TURN * way * (i ? -1 : 1) }] }] : []));
  };

  /** 면 f를 지나는 길 path(그물의 변을 지난 점들 — 두 끝은 자른 점)에 놓인 곡선. 닫힌 길은 첫 점으로 돌아온다. mesh는 지난 삼각형의 가장 긴 변 */
  const trace = (f: number, path: V3[], closed: boolean, mesh = 0): Seg3[] => {
    const [a, b] = [path[0]!, path[path.length - 1]!];
    const k = kindOf(f);
    const longest = path.slice(1).reduce((m, p, i) => Math.max(m, apart(p, path[i]!)), 0);
    if (!closed && path.every((p) => apart(p, a) <= tol) && apart(a, b) <= size * 1e-9) return [];
    if (raw(k)) return path.slice(1).map((p, i): Seg3 => ({ kind: 'line', a: path[i]!, b: p }));
    const line: Seg3[] = [{ kind: 'line', a, b }];
    if (k === 'plane' && !closed) return line;
    if (k === 'cylinder' && !closed && Math.abs(dot(params(f).a, n)) < 1e-7) return line;
    if (k === 'cone' && !closed) {
      const { apex, a: ax } = coneOf(f);
      if (Math.abs(side(apex)) <= tol) {
        // 꼭짓점을 지나는 평면은 두 모선을 자른다
        const over = path.some((p) => apart(p, apex) <= tol * 2) || dot(unit(sub(a, apex)), unit(sub(b, apex))) < 1 - 1e-6;
        const tip = along(apex, n, -side(apex));
        if (dot(sub(a, apex), ax) >= -tol && over && apart(a, tip) > tol && apart(b, tip) > tol) return [{ kind: 'line', a, b: tip }, { kind: 'line', a: tip, b }];
        return line;
      }
    }
    // 원 · 타원: 길에 가장 가까운 것. 스치듯 자르면 화면 삼각형을 자른 길은 곡선에서 삼각형 변의 반까지 벗어난다
    let best: Arc3 | null = null;
    let miss = Math.max(longest, mesh) * 0.6 + tol * 10;
    let list = conicsOf(f, path[path.length >> 1]!);
    // 원환의 두 동심원은 꼭대기에서 맞닿으니 길의 자리가 아니라 도는 쪽으로 가른다(재료를 왼쪽에 두면 바깥 원은 반시계)
    if (twins(list)) list = [list[swept(path, list[0]!) * bulge(f) > 0 ? 0 : 1]!];
    for (const c of list) {
      const off = path.reduce((m, p) => Math.max(m, apart(p, at3(c, angleNear(c, p)))), 0);
      if (off <= miss) [best, miss] = [c, off];
    }
    if (best) {
      const all = swept(path, best);
      const t0 = angleNear(best, a);
      const turn = near0(angleNear(best, b) - t0);
      const t1 = t0 + turn + TURN * Math.round((all - turn) / TURN);
      if (closed ? around(all) : Math.abs(t1 - t0) <= TURN + 1e-9) return closed ? [{ ...best, t0, t1: t0 + TURN * Math.sign(all) }] : [straighten({ ...best, t0, t1 }, a, b)];
    }
    const field = fieldOf(f);
    // 포물선 · 쌍곡선: 두 끝의 접선이 만나는 점과 가운데 점으로 정해지는 유리 2차 곡선
    if (k === 'cone' && !closed && field) {
      // 축을 거의 담은 평면의 쌍곡선은 거의 곧아 두 접선이 나란하다 — 끝점의 반올림이 만나는 점을 멀리 보내지 않게 곡면 위로 옮긴 두 점에서 센다
      const [a1, b1] = [a, b].map((p) => foot(field, p, tol * 10) ?? p) as [V3, V3];
      const bow = [0.25, 0.5, 0.75].map((x) => {
        const p = along(a1, sub(b1, a1), x);
        const on = foot(field, p, apart(a1, b1));
        return on ? apart(on, p) : Infinity;
      });
      if (bow.every((v) => v <= flatness)) return line;
      const [ta, tb] = [cross(n, field(a1).g), cross(n, field(b1).g)];
      const den = dot(cross(ta, tb), n);
      if (Math.abs(den) > 1e-9) {
        const q = along(a1, ta, dot(cross(sub(b1, a1), tb), n) / den);
        const m = mid3(a1, b1);
        const f0 = field(m).d;
        if (f0 * field(q).d < 0) {
          const t = root((x) => field(along(m, sub(q, m), x)).d * -Math.sign(f0), 0, 1);
          if (path.every((p) => apart(p, m) <= apart(q, m) + apart(a, b))) return [{ kind: 'quad', p: [a, q, b], w: t / (1 - t) }];
        }
      }
    }
    // 그 밖: 길의 점을 곡면 위로 옮기고, 곡선과의 차이가 허용 오차 안이 될 때까지 가른다
    if (!field) return [{ kind: 'poly', pts: path }];
    const limit = Math.min(CHORD * mm, size * 2e-4) / 2;
    const pts: V3[] = [a];
    for (const p of path.slice(1, closed ? undefined : -1)) {
      const q = foot(field, p, longest + tol * 10);
      if (!q) return [{ kind: 'poly', pts: path }];
      if (apart(q, pts[pts.length - 1]!) > size * 1e-7) pts.push(q);
    }
    if (closed) {
      pts.shift();
      // 곡면이 꺾인 자리의 화면 삼각형 틈을 스친 길은 한 점으로 오그라든다(561차)
      if (pts.length < 3) return [];
      pts.push(pts[0]!);
    } else pts.push(b);
    const fine: V3[] = [pts[0]!];
    let worst = 0;
    const split = (p: V3, q: V3, depth: number): void => {
      const m = mid3(p, q);
      const on = foot(field, m, apart(p, q));
      const off = on ? apart(on, m) : 0;
      if (on && off > limit && depth < 14) {
        split(p, on, depth + 1);
        split(on, q, depth + 1);
      } else {
        worst = Math.max(worst, off);
        fine.push(q);
      }
    };
    pts.slice(1).forEach((q, i) => split(pts[i]!, q, 0));
    // 삼각형 경계마다 든 점을 허용 오차 안에서 솎는다
    const keep: V3[] = [fine[0]!];
    let drop = 0;
    const thin = (i: number, j: number): void => {
      const [p, q] = [fine[i]!, fine[j]!];
      const dir = unit(sub(q, p));
      let [far, w] = [0, i];
      for (let m = i + 1; m < j; m++) {
        const x = sub(fine[m]!, p);
        const off = apart(p, q) > size * 1e-9 ? len(along(x, dir, -Math.min(Math.max(dot(x, dir), 0), apart(p, q)))) : len(x);
        if (off > far) [far, w] = [off, m];
      }
      if (far > limit) {
        thin(i, w);
        thin(w, j);
      } else {
        drop = Math.max(drop, far);
        keep.push(q);
      }
    };
    if (closed) {
      const half = fine.reduce((m, p, i) => (apart(p, fine[0]!) > apart(fine[m]!, fine[0]!) ? i : m), 0);
      thin(0, half);
      thin(half, fine.length - 1);
    } else thin(0, fine.length - 1);
    if (keep.length === 2 && worst + drop <= Math.max(size * 1e-7, 1e-5 * mm)) return line;
    const fair = smooth(field, fine, limit, limit / 5);
    if (fair && fair.reduce((m, g) => m + (g.kind === 'cubic' ? g.ctrl.length : 0), 0) < keep.length) return fair;
    return [{ kind: 'poly', pts: keep, sag: worst + drop }];
  };

  // ── 모서리 곡선이 평면과 만나는 점 ──
  const at: V3[] = [];
  /** 변마다 자른 점과 그 변을 쓰는 면(면을 왼쪽에 둔 방향의 첫 점) */
  const hits = new Map<number, { ev: number; uses: { f: number; a: number }[] }[]>();
  /** 화면 변은 평면을 넘지 않지만 곡선은 넘는 자리: 면마다 두 점(first는 면을 왼쪽에 두고 돌 때 먼저 만나는 점) */
  const grazes = new Map<number, { first: number; second: number; bump: boolean }[]>();
  const spot = (i: number): V3 => v3(pos, i * 3);
  /** 평면에 닿은 꼭짓점 때문에 실제로 넘지 않는 변이면 그 꼭짓점 */
  const touch = (a: number, b: number): number => {
    const [dn, hiEnd] = up[a] ? [b, a] : [a, b];
    return s[hiEnd]! <= 0 ? hiEnd : s[dn]! >= 0 ? dn : -1;
  };
  const chord = (a: number, b: number): V3 => {
    const t = touch(a, b);
    return t >= 0 ? spot(t) : along(spot(a), sub(spot(b), spot(a)), s[a]! / (s[a]! - s[b]!));
  };
  const take = (a: number, b: number): { f: number; a: number }[] =>
    [[a, b], [b, a]].flatMap(([x, y]) => {
      const f = rim.get(key(x!, y!))?.pop();
      return f === undefined ? [] : [{ f, a: x! }];
    });
  const hit = (a: number, b: number, uses: { f: number; a: number }[], p: V3): void => {
    const k = both(a, b);
    hits.set(k, [...(hits.get(k) ?? []), { ev: at.push(p) - 1, uses }]);
  };
  const E = mesh.edges;
  if (table && E && part.faces)
    for (let e = 0; e < table.kinds.length; e++) {
      const [g0, g1] = [table.segStart[e]!, table.segStart[e + 1]!];
      const kind = names.edges[table.kinds[e]!];
      let curve: { p: (t: number) => V3; of: (g: number, last: boolean) => number; turn: number; peaks: ((lo: number, hi: number) => number[]) | null } | null | undefined;
      const curveOf = (): typeof curve => {
        if (curve !== undefined) return curve;
        curve = null;
        const c = edgeCurve(table, e, names.edges);
        if (!c) return curve;
        if (c.kind === 'bspline') {
          const ev = bsplineEval(c);
          curve = {
            p: (t) => ev(t)[0],
            of: (g, last) => (g === g0 && !last ? c.ta : g === g1 - 1 && last ? c.tb : (nearestOnBspline(c, v3(E, g * 6 + (last ? 3 : 0)))?.t ?? NaN)),
            turn: c.period,
            peaks: null,
          };
          return curve;
        }
        const first = sub(v3(E, g0 * 6), c.center);
        const x = c.x ?? first;
        const [ra, rb] = c.kind === 'circle' ? [c.r, c.r] : [c.a, c.b];
        const q = ellipseEval({ center: c.center, normal: c.normal, x, a: ra, b: rb });
        if (!q) return curve;
        const crest = Math.atan2(rb * dot(q.Y, n), ra * dot(q.X, n));
        curve = {
          p: (t) => q.ev(t)[0],
          of: (g, last) => {
            const w = sub(v3(E, g * 6 + (last ? 3 : 0)), c.center);
            return Math.atan2(dot(w, q.Y) / rb, dot(w, q.X) / ra);
          },
          turn: TURN,
          peaks: (l, h) => [0, 1, 2].map((i) => crest + Math.PI * (Math.ceil((l - crest) / Math.PI) + i)).filter((t) => t > l && t < h),
        };
        return curve;
      };
      /** 선분 g의 두 끝 매개변수 */
      const range = (g: number): [number, number] | null => {
        const c = curveOf();
        if (!c) return null;
        const t0 = c.of(g, false);
        let t1 = c.of(g, true);
        if (c.turn > 0) t1 = t0 + (t1 - t0) - c.turn * Math.round((t1 - t0) / c.turn);
        return Number.isFinite(t0) && Number.isFinite(t1) && t0 !== t1 ? [t0, t1] : null;
      };
      for (let g = g0; g < g1; g++) {
        const [a, b] = [spots.id(E, g * 6), spots.id(E, g * 6 + 3)];
        if (a < 0 || b < 0 || a === b) continue;
        if (up[a] !== up[b]) {
          const uses = take(a, b);
          if (!uses.length) continue;
          let p = chord(a, b);
          if (touch(a, b) < 0) {
            const q = kind === 'line' && g1 - g0 === 1 ? table.params.subarray(e * 8, e * 8 + 8) : null;
            if (q) {
              const [x, y] = [v3(q, 0), v3(q, 5)];
              const [sx, sy] = [side(x), side(y)];
              if (sx * sy < 0 && apart(along(x, sub(y, x), sx / (sx - sy)), p) <= apart(x, y) * 1e-3 + tol) p = along(x, sub(y, x), sx / (sx - sy));
            } else {
              const r = range(g);
              const c = curve;
              if (r && c && side(c.p(r[0])) * side(c.p(r[1])) < 0) p = c.p(root((t) => side(c.p(t)), r[0], r[1]));
            }
          }
          hit(a, b, uses, p);
        } else if (kind !== 'line' && Math.min(Math.abs(s[a]!), Math.abs(s[b]!)) <= tol + 0.25 * apart(spot(a), spot(b))) {
          const r = range(g);
          const c = curve;
          if (!r || !c) continue;
          const sign = up[a] ? -1 : 1;
          const f = (t: number): number => side(c.p(t)) * sign;
          const [l, h] = [Math.min(...r), Math.max(...r)];
          let peak = NaN;
          if (c.peaks) peak = c.peaks(l, h).reduce((m, t) => (Number.isNaN(m) || f(t) > f(m) ? t : m), NaN);
          else {
            let [x, y] = [l, h];
            for (let i = 0; i < 60; i++) {
              const [p, q] = [x + (y - x) / 3, y - (y - x) / 3];
              if (f(p) < f(q)) x = p;
              else y = q;
            }
            peak = (x + y) / 2;
          }
          if (!(f(peak) > tol) || f(r[0]) >= 0 || f(r[1]) >= 0) continue;
          const uses = take(a, b);
          if (!uses.length) continue;
          const [p, q] = [at.push(c.p(root(f, r[0], peak))) - 1, at.push(c.p(root(f, r[1], peak))) - 1];
          for (const u of uses) grazes.set(u.f, [...(grazes.get(u.f) ?? []), { first: u.a === a ? p : q, second: u.a === a ? q : p, bump: sign > 0 }]);
        }
      }
    }
  // 모서리 표에 없는 테두리는 화면 변 그대로
  for (const [k] of rim) {
    const [a, b] = [Math.floor(k / N), k % N];
    if (up[a] === up[b]) continue;
    for (let uses = take(a, b); uses.length; uses = take(a, b)) hit(a, b, uses, chord(a, b));
  }

  // ── 면마다 그물을 따라 잇기 ──
  let rims: Map<number, { ev: number; start: boolean; own: boolean }[]> | null = null;
  const pieces: Piece[] = [];
  for (let t = 0; t < faceOf.length; ) {
    const f = faceOf[t]!;
    const t0 = t;
    /** 들어가는 변(위 → 아래) → 나가는 변(아래 → 위) */
    const next = new Map<number, { from: [number, number]; to: [number, number]; long: number }>();
    const ends = new Set<number>();
    for (; faceOf[t] === f; t++) {
      const q = [ids[t * 3]!, ids[t * 3 + 1]!, ids[t * 3 + 2]!];
      if (q[0] === q[1] || q[1] === q[2] || q[2] === q[0]) continue;
      let from: [number, number] | null = null;
      let to: [number, number] | null = null;
      for (let k = 0; k < 3; k++) {
        const [a, b] = [q[k]!, q[(k + 1) % 3]!];
        if (up[a] && !up[b]) from = [a, b];
        else if (!up[a] && up[b]) to = [a, b];
      }
      if (!from || !to) continue;
      const [x, y, z] = q.map(spot) as [V3, V3, V3];
      next.set(both(...from), { from, to, long: Math.max(apart(x, y), apart(y, z), apart(z, x)) });
      ends.add(both(...to));
    }
    const runs: { a: number; b: number; path: V3[]; closed: boolean; mesh: number }[] = [];
    const evOf = ([a, b]: [number, number]): number => hits.get(both(a, b))?.find((h) => h.uses.some((u) => u.f === f && u.a === a))?.ev ?? -1;
    const walk = (start: number, closed: boolean): void => {
      const first = next.get(start)!;
      const path: V3[] = [chord(...first.from)];
      let last = first;
      let mesh = 0;
      for (let k = start; next.has(k); ) {
        last = next.get(k)!;
        mesh = Math.max(mesh, last.long);
        next.delete(k);
        k = both(...last.to);
        path.push(chord(...last.to));
      }
      if (closed) {
        runs.push({ a: -1, b: -1, path, closed, mesh });
        return;
      }
      const [a, b] = [evOf(first.from), evOf(last.to)];
      if (a >= 0) path[0] = at[a]!;
      if (b >= 0) path[path.length - 1] = at[b]!;
      runs.push({ a, b, path, closed, mesh });
    };
    for (const k of [...next.keys()]) if (next.has(k) && !ends.has(k)) walk(k, false);
    for (const k of [...next.keys()]) if (next.has(k)) walk(k, true);

    const extra = grazes.get(f);
    if (kindOf(f) === 'sphere' && (runs.some((r) => !r.closed && (r.a < 0 || r.b < 0)) || rimOf(f).some((u) => u.own))) {
      const pairs = mend(f, runs.map((r) => r.path), extra ?? [], [t0, t]);
      if (pairs) {
        for (const p of pairs) pieces.push(p);
        continue;
      }
    }
    if (extra) {
      // 면을 왼쪽에 두고 돌 때 아래로 가는 점에서 들어가고 위로 가는 점에서 나온다
      const uses = [
        ...runs.flatMap((r) => (r.closed ? [] : [{ ev: r.a, start: true }, { ev: r.b, start: false }])),
        ...extra.flatMap((g) => [{ ev: g.first, start: !g.bump }, { ev: g.second, start: g.bump }]),
      ];
      const pairs = uses.some((u) => u.ev < 0) ? null : pairUp(f, uses, [t0, t]);
      if (pairs) {
        for (const p of pairs) pieces.push(p);
        continue;
      }
      for (const g of extra) {
        const [a, b] = g.bump ? [g.second, g.first] : [g.first, g.second];
        pieces.push({ a, b, segs: trace(f, [at[a]!, at[b]!], false) });
      }
    }
    for (const r of runs) if (!r.closed) pieces.push({ a: r.a, b: r.b, segs: trace(f, r.path, false, r.mesh) });
    pieces.push(...islands(f, runs.filter((r) => r.closed), runs.every((r) => r.closed) && !extra));
    // 구의 꼭대기를 화면 삼각형보다 얕게 자른 작은 원
    if (!runs.length && !extra && kindOf(f) === 'sphere') {
      const c = conicsOf(f, null)[0];
      const under = (p: V3): boolean => {
        for (let q = t0; q < t; q++) {
          const [x, y, z] = [0, 1, 2].map((k) => spot(ids[q * 3 + k]!)) as [V3, V3, V3];
          const m = cross(sub(y, x), sub(z, x));
          // 중심에서 본 방향이 삼각형 안에 드는지
          const o = params(f).o;
          const v = sub(p, o);
          const w = [dot(v, cross(sub(x, o), sub(y, o))), dot(v, cross(sub(y, o), sub(z, o))), dot(v, cross(sub(z, o), sub(x, o)))];
          if (dot(v, sub(x, o)) > 0 && (w.every((r) => r >= -1e-12 * len(m)) || w.every((r) => r <= 1e-12 * len(m)))) return true;
        }
        return false;
      };
      if (c && len(c.u) > 4 * tol && [0, 1, 2, 3].every((q) => under(at3(c, (q * Math.PI) / 2)))) pieces.push({ a: -1, b: -1, segs: [{ ...c, t0: 0, t1: TURN * bulge(f) }] });
    }
  }
  /** 원기둥 · 원뿔 · 구 · 원환 면의 바깥이 축(구는 중심, 원환은 관의 중심)에서 멀어지는 쪽인지(1), 그쪽을 보는지(-1) */
  function bulge(f: number): 1 | -1 {
    const [t0, t1] = trisOf.get(f)!;
    const { r1, a, o } = params(f);
    const k = kindOf(f);
    let sum = 0;
    for (let t = t0; t < t1; t++) {
      const [x, y, z] = [0, 1, 2].map((k) => spot(ids[t * 3 + k]!)) as [V3, V3, V3];
      const w = sub(mid3(mid3(x, y), z), o);
      const out = along(w, a, -dot(w, a));
      sum += dot(cross(sub(y, x), sub(z, x)), k === 'sphere' ? w : k === 'torus' ? along(w, unit(out), -r1) : out);
    }
    return sum < 0 ? -1 : 1;
  }
  /** 면 f가 테두리에서 자른 점들. own은 다른 면이 쓰지 않는 변(껍질의 열린 가장자리 · 화면 삼각형의 틈) */
  function rimOf(f: number): { ev: number; start: boolean; own: boolean }[] {
    if (!rims) {
      rims = new Map();
      for (const list of hits.values())
        for (const h of list)
          for (const u of h.uses) {
            const x = { ev: h.ev, start: up[u.a] === 1, own: h.uses.every((y) => y.f === u.f) };
            const mine = rims.get(u.f);
            if (mine) mine.push(x);
            else rims.set(u.f, [x]);
          }
    }
    return rims.get(f) ?? [];
  }
  /** 파일의 반올림으로 극의 화면 삼각형이 서로 어긋난 구는 그물을 따라간 길이 그 틈에서 끊긴다. 끊긴 길들이 원을 다 덮으면 온전한 원이고, 아니면 맞닿은 두 점의 틈을 지우고 남은 점으로 잇는다 */
  function mend(f: number, paths: readonly V3[][], extra: readonly { first: number; second: number; bump: boolean }[], tris: [number, number]): Piece[] | null {
    const c = conicsOf(f, null)[0];
    if (!c) return null;
    const uses = [...rimOf(f)];
    if (!extra.length && uses.every((u) => u.own)) {
      const spans = paths.map((p): [number, number] => {
        const [x, w] = [angleOn(c, p[0]!), swept(p, c)];
        const from = ((Math.min(x, x + w) % TURN) + TURN) % TURN;
        return [from, from + Math.abs(w)];
      });
      let [end, gap] = [spans.reduce((m, [, e]) => Math.max(m, e), 0) - TURN, 0];
      for (const [from, to] of spans.sort((p, q) => p[0] - q[0])) {
        gap = Math.max(gap, from - end);
        end = Math.max(end, to);
      }
      if (gap < 0.1) return [{ a: -1, b: -1, segs: [{ ...c, t0: 0, t1: TURN * bulge(f) }] }];
    }
    for (const u of uses.filter((x) => x.own && x.start)) {
      const i = uses.findIndex((x) => x.own && !x.start && apart(at[x.ev]!, at[u.ev]!) <= tol * 2);
      if (i < 0) continue;
      uses.splice(i, 1);
      uses.splice(uses.indexOf(u), 1);
    }
    const left = [...uses, ...extra.flatMap((g) => [{ ev: g.first, start: !g.bump }, { ev: g.second, start: g.bump }])];
    return left.length ? pairUp(f, left, tris) : null;
  }
  /** 한 면의 자른 점을 곡선 위 차례로 짝짓는다(들어감 → 나옴). 차례가 맞지 않거나 곡선이 하나로 정해지지 않으면 null */
  function pairUp(f: number, uses: readonly { ev: number; start: boolean }[], tris: [number, number]): Piece[] | null {
    const k = kindOf(f);
    const { a, o } = params(f);
    const eps = size * 1e-9;
    const line = (list: { ev: number; start: boolean; x: number }[], e: number, seg: (a: V3, b: V3) => Seg3): Piece[] | null => {
      const out: Piece[] = [];
      let open = -1;
      while (list.length) {
        const i = list.findIndex((u) => u.start === open < 0);
        if (i < 0 || list[i]!.x - list[0]!.x > e) return null;
        const u = list.splice(i, 1)[0]!;
        if (open < 0) open = u.ev;
        else {
          const [p, q] = [at[open]!, at[u.ev]!];
          out.push({ a: open, b: u.ev, segs: apart(p, q) <= eps ? [] : [seg(p, q)] });
          open = -1;
        }
      }
      return open < 0 ? out : null;
    };
    const straight = (p: V3, q: V3): Seg3 => ({ kind: 'line', a: p, b: q });
    if (k === 'plane') {
      const sum: V3 = [0, 0, 0];
      for (let t = tris[0]; t < tris[1]; t++) {
        const [x, y, z] = [0, 1, 2].map((q) => spot(ids[t * 3 + q]!)) as [V3, V3, V3];
        cross(sub(y, x), sub(z, x)).forEach((v, q) => (sum[q]! += v));
      }
      const dir = unit(cross(n, sum));
      return line(uses.map((u) => ({ ...u, x: dot(at[u.ev]!, dir) })).sort((p, q) => p.x - q.x), eps, straight);
    }
    const way = ['cylinder', 'cone', 'sphere'].includes(k) ? bulge(f) : 1;
    if (k === 'cylinder' && Math.abs(dot(a, n)) < 1e-7) {
      const across = cross(n, a);
      const out: Piece[] = [];
      for (const w of [1, -1]) {
        const mine = uses.map((u) => ({ ...u, x: -w * way * dot(at[u.ev]!, a) })).filter((u) => dot(sub(at[u.ev]!, o), across) * w > 0);
        const got = line(mine.sort((p, q) => p.x - q.x), eps, straight);
        if (!got) return null;
        out.push(...got);
      }
      return out;
    }
    const c = way && ['cylinder', 'cone', 'sphere'].includes(k) ? conicsOf(f, null)[0] : null;
    if (!c) return null;
    const list = uses.map((u) => ({ ...u, x: ((angleOn(c, at[u.ev]!) * way) % TURN + TURN) % TURN })).sort((p, q) => p.x - q.x);
    // 나온 뒤 처음 들어가는 점에서 시작한다
    const i = list.findIndex((u, j) => u.start && !list[(j + list.length - 1) % list.length]!.start);
    if (i < 0) return null;
    return line([...list.slice(i), ...list.slice(0, i).map((u) => ({ ...u, x: u.x + TURN }))], 1e-9, (p, q) => arc(c, p, q, way));
  }
  return pieces.length ? { pieces, at, tol } : null;
}

// ───────────────────────── 고리 잇기 ─────────────────────────

const flip3 = (g: Seg3): Seg3 =>
  g.kind === 'line' ? { kind: 'line', a: g.b, b: g.a } : g.kind === 'poly' ? { ...g, pts: g.pts.slice().reverse() } : g.kind === 'cubic' ? { ...g, ctrl: g.ctrl.slice().reverse(), knots: g.knots.map((k) => g.knots[g.knots.length - 1]! - k).reverse() } : g.kind === 'conic' ? { ...g, t0: g.t1, t1: g.t0 } : { ...g, p: [g.p[2], g.p[1], g.p[0]] };
const turned = (list: readonly Seg3[]): Seg3[] => list.map(flip3).reverse();
interface Chain {
  segs: Seg3[];
  closed: boolean;
  /** 열린 사슬의 두 끝 점 번호 */
  ends: [number, number];
}

/** 자른 점을 나눠 쓰는 토막끼리 잇고, 남은 끝은 파일 반올림만큼 떨어진 끝과 잇는다 */
function link(pieces: readonly Piece[], at: readonly V3[], reach: number): Chain[] {
  const out: Chain[] = [];
  const by = new Map<number, { p: Piece; end: 0 | 1 }[]>();
  const left = new Set<Piece>();
  for (const p of pieces) {
    if (p.a < 0 && p.b < 0) {
      out.push({ segs: p.segs, closed: true, ends: [-1, -1] });
      continue;
    }
    left.add(p);
    for (const end of [0, 1] as const) {
      const ev = end ? p.b : p.a;
      const list = by.get(ev);
      if (list) list.push({ p, end });
      else by.set(ev, [{ p, end }]);
    }
  }
  for (const first of pieces) {
    if (!left.delete(first)) continue;
    // 방향이 섞인 껍질이면 많은 쪽을 따른다
    let votes = 1;
    const run = (ev: number, segs: Seg3[]): number => {
      for (;;) {
        const list = (by.get(ev) ?? []).filter((x) => left.has(x.p));
        // 같은 점을 넷이 쓰면 방향이 이어지는 것부터
        const x = list.find((y) => y.end === 0) ?? list[0];
        if (!x) return ev;
        left.delete(x.p);
        votes += x.end ? -1 : 1;
        segs.push(...(x.end ? turned(x.p.segs) : x.p.segs));
        ev = x.end ? x.p.a : x.p.b;
      }
    };
    let segs = [...first.segs];
    let tail = run(first.b, segs);
    let head = first.a;
    if (tail !== head) {
      const back: Seg3[] = [];
      const v = votes;
      votes = 0;
      head = runBack(first.a, back);
      votes = v + votes;
      segs = [...turned(back), ...segs];
    }
    if (votes < 0) {
      segs = turned(segs);
      [head, tail] = [tail, head];
    }
    out.push({ segs, closed: head === tail && head >= 0, ends: [head, tail] });
    function runBack(ev: number, to: Seg3[]): number {
      for (;;) {
        const x = (by.get(ev) ?? []).find((y) => left.has(y.p) && y.end === 1) ?? (by.get(ev) ?? []).find((y) => left.has(y.p));
        if (!x) return ev;
        left.delete(x.p);
        votes += x.end ? 1 : -1;
        to.push(...(x.end ? turned(x.p.segs) : x.p.segs));
        ev = x.end ? x.p.a : x.p.b;
      }
    }
  }
  const loose = out.filter((c) => !c.closed && c.ends[0] >= 0 && c.ends[1] >= 0);
  const done = out.filter((c) => !loose.includes(c));
  while (loose.length) {
    const c = loose.pop()!;
    const tail = at[c.ends[1]]!;
    if (c.segs.length > 1 && apart(tail, at[c.ends[0]]!) <= reach) {
      done.push({ ...c, closed: true });
      continue;
    }
    let best = -1;
    let gap = reach;
    let end: 0 | 1 = 0;
    loose.forEach((o, i) => {
      for (const e of [0, 1] as const) {
        const g = apart(tail, at[o.ends[e]]!);
        if (g <= gap) [best, gap, end] = [i, g, e];
      }
    });
    if (best >= 0) {
      const [o] = loose.splice(best, 1) as [Chain];
      loose.push({ segs: [...c.segs, ...(end ? turned(o.segs) : o.segs)], closed: false, ends: [c.ends[0], o.ends[end ? 0 : 1]] });
      continue;
    }
    // 앞쪽 끝도 이을 데가 없으면 열린 윤곽이다
    const head = at[c.ends[0]]!;
    if (loose.some((o) => o.ends.some((e) => apart(head, at[e]!) <= reach))) loose.push({ segs: turned(c.segs), closed: false, ends: [c.ends[1], c.ends[0]] });
    else done.push(c);
  }
  return done;
}

// ───────────────────────── 2D ─────────────────────────

const gapOf = (a: P2, b: P2): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
const len2 = (a: P2): number => Math.hypot(a[0], a[1]);
const angle2 = (s: Conic, p: P2): number => {
  const q: P2 = [p[0] - s.c[0], p[1] - s.c[1]];
  return Math.atan2((q[0] * s.v[0] + q[1] * s.v[1]) / len2(s.v) ** 2, (q[0] * s.u[0] + q[1] * s.u[1]) / len2(s.u) ** 2);
};

/** 두 원 · 타원이 이어지는 끝: 두 곡선이 만나는 점으로 옮긴다. 접하는 두 호처럼 만나는 점이 흐리면 두 끝의 가운데를 지나게 조금 옮겨 맞춘다 */
function meet(a: Conic, b: Conic, reach: number): void {
  const [p, q] = [segEnd(a), segStart(b)];
  let [s, t] = [a.t1, b.t0];
  const slope = (c: Conic, w: number): P2 => [Math.cos(w) * c.v[0] - Math.sin(w) * c.u[0], Math.cos(w) * c.v[1] - Math.sin(w) * c.u[1]];
  for (let i = 0; i < 8; i++) {
    const [x, y] = [onConic(a, s), onConic(b, t)];
    const [da, db] = [slope(a, s), slope(b, t)];
    const det = da[1] * db[0] - da[0] * db[1];
    if (Math.abs(det) < 0.02 * len2(da) * len2(db)) break;
    const [ex, ey] = [y[0] - x[0], y[1] - x[1]];
    s += (db[0] * ey - db[1] * ex) / det;
    t += (da[0] * ey - da[1] * ex) / det;
  }
  if (gapOf(onConic(a, s), onConic(b, t)) <= reach * 1e-6 && gapOf(onConic(a, s), p) <= reach && gapOf(onConic(b, t), q) <= reach) {
    a.t1 = s;
    b.t0 = t;
    return;
  }
  const m: P2 = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  const [ka, kb] = [refit(a, segStart(a), m), refit(b, m, segEnd(b))];
  if (!ka || !kb) return;
  Object.assign(a, ka);
  Object.assign(b, kb);
}

/** 두 끝이 p · q인 같은 모양의 호(원은 반지름 그대로). 한 바퀴에 가까운 호는 끝이 조금만 어긋나도 크게 움직여 null */
function refit(s: Conic, p: P2, q: P2): Conic | null {
  const [a, b] = [segStart(s), segEnd(s)];
  const [ab, pq]: [P2, P2] = [[b[0] - a[0], b[1] - a[1]], [q[0] - p[0], q[1] - p[1]]];
  const l2 = ab[0] ** 2 + ab[1] ** 2;
  if (Math.sqrt(l2) < Math.min(len2(s.u), len2(s.v)) * Math.min(1, Math.abs(s.t1 - s.t0)) * 0.3) return null;
  let out: Conic;
  const r = len2(s.u);
  if (Math.abs(r - len2(s.v)) <= r * 1e-9) {
    const half = len2(pq) / 2;
    const rise = Math.sqrt(Math.max(0, r * r - half * half)) / (2 * half);
    const mid: P2 = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    const [c1, c2] = [1, -1].map((w): P2 => [mid[0] - pq[1] * rise * w, mid[1] + pq[0] * rise * w]) as [P2, P2];
    out = { ...s, c: gapOf(c1, s.c) < gapOf(c2, s.c) ? c1 : c2 };
  } else {
    // 닮은꼴 옮김(돌리고 늘리고 옮기기)
    const [x, y] = [(ab[0] * pq[0] + ab[1] * pq[1]) / l2, (ab[0] * pq[1] - ab[1] * pq[0]) / l2];
    const turn = (v: P2): P2 => [x * v[0] - y * v[1], y * v[0] + x * v[1]];
    const c = turn([s.c[0] - a[0], s.c[1] - a[1]]);
    out = { ...s, c: [p[0] + c[0], p[1] + c[1]], u: turn(s.u), v: turn(s.v) };
  }
  const t0 = s.t0 + near0(angle2(out, p) - s.t0);
  return { ...out, t0, t1: s.t1 + near0(angle2(out, q) - s.t1) };
}

/** 이은 토막 다듬기: 아주 짧은 토막을 빼고, 한 직선 · 한 원을 나눈 것을 하나로 모으고, 이어지는 끝을 같은 점으로 */
export function tidy(list: readonly Seg[], closed: boolean, near: (r: number) => number, eps: number, reach: number): { segs: Seg[]; gap: number } {
  const long = (s: Seg): boolean => (s.kind === 'conic' ? Math.max(len2(s.u), len2(s.v)) * Math.abs(s.t1 - s.t0) > eps : s.kind === 'poly' ? s.pts.some((p) => gapOf(p, s.pts[0]!) > eps) : s.kind === 'spline' ? s.ctrl.some((p) => Math.hypot(p[0] - s.ctrl[0]![0], p[1] - s.ctrl[0]![1]) > eps) : gapOf(segStart(s), segEnd(s)) > eps);
  const segs = list.filter(long).map((s): Seg => ({ ...s }));
  const one = (a: Seg, b: Seg): Seg | null => {
    if (a.kind !== 'line' || b.kind !== 'line') return joinConics(a, b, near);
    const [x, y]: [P2, P2] = [[a.b[0] - a.a[0], a.b[1] - a.a[1]], [b.b[0] - a.a[0], b.b[1] - a.a[1]]];
    const l = len2(y);
    const ahead = x[0] * (b.b[0] - b.a[0]) + x[1] * (b.b[1] - b.a[1]) > 0;
    return ahead && Math.abs(x[0] * y[1] - x[1] * y[0]) <= l * eps ? { kind: 'line', a: a.a, b: b.b } : null;
  };
  for (let i = 0; segs.length > 1 && i < (closed ? segs.length : segs.length - 1); ) {
    const k = (i + 1) % segs.length;
    const s = one(segs[i]!, segs[k]!);
    if (s) {
      segs[i] = s;
      segs.splice(k, 1);
      if (k < i) i--;
      else if (i > 0) i--;
    } else i++;
  }
  const only = segs[0];
  if (closed && segs.length === 1 && only!.kind === 'conic') only!.t1 = only!.t0 + TURN * Math.sign(only!.t1 - only!.t0);
  let gap = 0;
  const move = (s: Seg, end: boolean, p: P2): boolean => {
    if (s.kind === 'line') s[end ? 'b' : 'a'] = p;
    else if (s.kind === 'poly') s.pts = end ? [...s.pts.slice(0, -1), p] : [p, ...s.pts.slice(1)];
    else if (s.kind === 'spline') s.ctrl = s.ctrl.map((q, i) => (i === (end ? s.ctrl.length - 1 : 0) ? [p[0], p[1], q[2]] : q));
    else return false;
    return true;
  };
  segs.forEach((s, i) => {
    if (i === segs.length - 1 && (!closed || segs.length === 1) && !(closed && s.kind === 'poly')) return;
    const t = segs[(i + 1) % segs.length]!;
    if (s.kind === 'conic' && t.kind === 'conic' && gapOf(segEnd(s), segStart(t)) > eps * 1e-6) meet(s, t, reach);
    if (!move(t, false, segEnd(s))) move(s, true, segStart(t));
  });
  segs.forEach((s, i) => {
    if (i < segs.length - 1 || (closed && segs.length > 1)) gap = Math.max(gap, gapOf(segEnd(s), segStart(segs[(i + 1) % segs.length]!)));
  });
  return { segs, gap };
}

/** 단면을 잘라 낸 쪽에서 본 틀: 위나 아래를 보면 X가 장면 X, 그 밖은 Y가 장면 위쪽 */
export function sectionFrame(normal: readonly number[]): Omit<CutFrame, 'offset'> {
  const n = unit(normal);
  const across = cross([0, 0, 1], n);
  const X = len(across) < 1e-9 ? ([1, 0, 0] as V3) : unit(across);
  return { X, Y: cross(n, X), n };
}
/** 단면 평면(세계 — normal·p = offset, normal 쪽을 잘라 낸다)이 자른 고리들을 부품마다. mm은 1 mm가 장면 단위로 얼마인지 */
export function cutBodies(parts: readonly CutPart[], plane: { normal: readonly number[]; offset: number }, names: CutNames, mm = 1): CutFrame & { bodies: CutBody[] } {
  const { X, Y, n } = sectionFrame(plane.normal);
  const offset = plane.offset / len(plane.normal);
  const bodies: CutBody[] = [];
  for (const [index, part] of parts.entries()) {
    let gap = 0;
    let [fair, bent]: [Fits, Fits] = [{ n: 0, sag: 0 }, { n: 0, sag: 0 }];
    const more = (f: Fits, sag: number): Fits => ({ n: f.n + 1, sag: Math.max(f.sag, sag) });
    const { matrix: m, origin } = part.mesh;
    const M = m ?? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    const turn = (v: readonly number[]): V3 => [0, 1, 2].map((k) => M[k]! * v[0]! + M[k + 4]! * v[1]! + M[k + 8]! * v[2]!) as V3;
    const from = turn(origin ?? [0, 0, 0]).map((v, k) => v + M[12 + k]!) as V3;
    const local: V3 = [0, 1, 2].map((k) => n[0] * M[k * 4]! + n[1] * M[k * 4 + 1]! + n[2] * M[k * 4 + 2]!) as V3;
    const scale = len(local);
    if (!(scale > 0)) continue;
    const got = cutMesh(part, names, { n: unit(local), d: (offset - dot(n, from)) / scale }, mm / scale);
    if (!got) continue;
    const mirror = dot(cross(turn([1, 0, 0]), turn([0, 1, 0])), turn([0, 0, 1])) < 0;
    const dir = (v: readonly number[]): P2 => {
      const w = turn(v);
      return [dot(w, X), dot(w, Y)];
    };
    const base: P2 = [dot(from, X), dot(from, Y)];
    const point = (p: readonly number[]): P2 => {
      const q = dir(p);
      return [q[0] + base[0], q[1] + base[1]];
    };
    const flatten = (s: Seg3): Seg => {
      if (s.kind === 'line') return { kind: 'line', a: point(s.a), b: point(s.b) };
      if (s.kind === 'quad') return { kind: 'spline', degree: 2, knots: [0, 0, 0, 1, 1, 1], ctrl: s.p.map((p, i): [number, number, number] => [...point(p), i === 1 ? s.w : 1]) };
      if (s.kind === 'poly') {
        const pts = s.pts.map(point);
        bent = more(bent, s.sag === undefined ? sagitta(pts).max : s.sag * scale);
        return { kind: 'poly', pts };
      }
      if (s.kind === 'cubic') {
        fair = more(fair, s.sag * scale);
        return { kind: 'spline', degree: 3, knots: s.knots, ctrl: s.ctrl.map((p) => [...point(p), 1] as [number, number, number]) };
      }
      return { kind: 'conic', c: point(s.c), u: dir(s.u), v: dir(s.v), t0: s.t0, t1: s.t1 };
    };
    const tol = got.tol * scale;
    const mine: CutLoop[] = [];
    for (const c of link(got.pieces, got.at, (tol * 3) / scale)) {
      const was = [fair, bent] as const;
      const list = (mirror ? turned(c.segs) : c.segs).map(flatten);
      const box = boxOf(list);
      const size = Math.hypot(box[2] - box[0], box[3] - box[1]);
      const { segs, gap: open } = tidy(list, c.closed, (r) => Math.min(size * 1e-5, r * 1e-3), Math.min(2e-5 * mm, size * 1e-6), tol * 10);
      const area = segs.reduce((v, s) => v + green(s), 0);
      const reach = segs.reduce((v, s) => v + (s.kind === 'conic' ? Math.max(len2(s.u), len2(s.v)) * Math.abs(s.t1 - s.t0) : s.kind === 'poly' ? s.pts.slice(1).reduce((w, p, i) => w + gapOf(p, s.pts[i]!), 0) : s.kind === 'spline' ? s.ctrl.slice(1).reduce((w, p, i) => w + Math.hypot(p[0] - s.ctrl[i]![0], p[1] - s.ctrl[i]![1]), 0) : gapOf(segStart(s), segEnd(s))), 0);
      // 스친 자리에 남은 실오라기(파일 반올림보다 얇은 것)는 윤곽이 아니다
      if (c.closed ? Math.abs(area) <= reach * tol : reach <= tol * 4) {
        [fair, bent] = was;
        continue;
      }
      gap = Math.max(gap, open);
      mine.push({ segs, area: c.closed ? area : 0, hole: false, ...(c.closed ? {} : { open: true as const }) });
    }
    if (!mine.length) continue;
    // 안팎이 뒤집혀 적힌 껍질
    const inside = mine.reduce((v, x) => v + x.area, 0) < 0;
    const loops = mine.map((x): CutLoop => {
      const area = inside ? -x.area : x.area;
      return { ...x, segs: inside ? x.segs.map(flip).reverse() : x.segs, area: Math.abs(area), hole: area < 0 };
    });
    bodies.push({ part: index, loops, fair, bent, gap });
  }
  return { X, Y, n, offset, bodies };
}

/** 자른 부품들의 윤곽 하나(원점은 모두의 왼쪽 아래). 자른 것이 없으면 null */
export function sectionOutline(parts: readonly CutPart[], plane: { normal: readonly number[]; offset: number }, names: CutNames, mm = 1): Cut | null {
  const { bodies } = cutBodies(parts, plane, names, mm);
  const loops = bodies.flatMap((x) => x.loops);
  if (!loops.length) return null;
  const b = boxOf(loops.flatMap((x) => x.segs));
  const all = (k: 'fair' | 'bent'): Fits => bodies.reduce((v, x) => ({ n: v.n + x[k].n, sag: Math.max(v.sag, x[k].sag) }), { n: 0, sag: 0 });
  const [fair, bent] = [all('fair'), all('bent')];
  return {
    loops: loops.map((x) => ({ ...x, segs: x.segs.map((s) => shift(s, b[0], b[1])) })).sort((x, y) => Number(x.hole) - Number(y.hole)),
    size: [b[2] - b[0], b[3] - b[1]],
    rough: fair.n + bent.n,
    sag: Math.max(fair.sag, bent.sag),
    fair,
    bent,
    gap: bodies.reduce((v, x) => Math.max(v, x.gap), 0),
    open: loops.filter((x) => x.open).length,
    parts: bodies.map((x) => x.part),
  };
}

/** 토막들의 외곽 상자 */
export function boxOf(list: readonly Seg[]): [number, number, number, number] {
  const b: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const s of list)
    for (const [x, y] of extremes(s)) {
      b[0] = Math.min(b[0], x);
      b[1] = Math.min(b[1], y);
      b[2] = Math.max(b[2], x);
      b[3] = Math.max(b[3], y);
    }
  return b;
}
