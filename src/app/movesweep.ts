/**
 * 움직여 보기의 셈(597차 — 순수, DOM 없음. 워커 move.worker.ts): 고른 바디들을 한 축으로 돌리거나 한 방향으로 밀 때, 나머지에 처음 걸리는 각이나 거리와 그 자리, 걸리지 않는 것 가운데 가장 가까워지는 틈을 찾는다.
 *
 * - 걸음을 나눠 보지 않는다. 움직이는 자리를 (u, v, w)로 적으면(밀기: 미는 쪽이 w. 돌리기: u는 축까지의 거리, v는 축을 따라 잰 높이, w는 각) 움직임은 w에 더하기뿐이다.
 *   앞을 보는 삼각형과 뒤를 보는 삼각형이 (u, v)에서 겹치는 데의 w의 차가 가장 작은 곳이 처음 닿는 데라, 아무리 얇은 것도 사이를 건너뛰지 않는다.
 *   두 삼각형이 처음 닿는 것은 꼭짓점과 면 · 면과 꼭짓점 · 두 모서리 가운데 하나이고, 모두 식으로 풀린다(돌리기는 A·cos + B·sin = C와 이차식)
 * - 미끄러지는 것은 걸린 것이 아니다. 움직이는 쪽을 TOL만큼 안으로 줄여(꼭짓점마다 그 둘레의 면이 모두 그만큼 들어가게) 처음 닿는 때를 찾고, 줄인 만큼을 되돌려 답한다. 그보다 얕게 스치는 것은 걸림으로 치지 않는다.
 *   움직여도 제자리에 있는 면(도는 축의 원기둥 · 축에 수직인 평면 · 미는 쪽과 나란한 벽)은 새로 닿을 수 없어 처음부터 뺀다
 * - 둥근 면(원기둥 · 원뿔 · 구 · 원환)과 그 테두리는 닿을 수 있는 데만 삼각형을 둘로 나누고 식의 면에 붙여 EPS까지 다가간다. 식이 없는 굽은 면은 화면의 삼각형으로 보고 approx를 단다
 * - 처음부터 겹쳐 있던 짝(억지 끼움 · 골지름으로 그린 나사)은 갈라 둔다. 그 짝에서는 떨어져 있다가 새로 닿는 데만 본다
 * - 가장 가까워지는 틈도 때를 나눠 보지 않고, 움직이는 동안 가장 가까울 수 있는 거리로 짝을 가려 찾는다. 처음 자리보다 가까워지는 짝만 센다
 *
 * - 600차: 두 조각이 가까울 수 있는 때는 재어 보기 전에 식으로 좁히고(movenear.ts), 가장 가까운 틈은 더 가까울 수 있는 짝부터 본다. 답은 그대로다
 *
 * 하는 일의 양: 움직이는 삼각형마다 상대의 나무를 한 번 내려간다. 닿을 수 있는 둘레의 삼각형만 나눈다. 틈은 답의 둘레에 있는 마디만 펼친다. 길이는 mm, 각은 라디안
 */
import { closestPtTri } from 'opencad-viewer3d/closest';
import { weldExact } from '../analysis';
import { addScaled, cross, dot, len, normalize, scale, sub, type V3 } from '../math';
import { offQuadric, type Quadric } from '../quadric';
import { findInterference, type InterferenceMesh } from './interference';
import { poseMatrix } from './moveask';
import { ballFlat, between, type Flat, flatten, nearing, span, spot, TURN, wideOf, windows } from './movenear';
import { type Body, bodyOf, type WallShape } from './wallbody';

export interface MotionShape extends WallShape {
  closed?: boolean;
}
export interface Motion {
  kind: 'turn' | 'slide';
  /** 축 위의 점(밀기에서는 쓰지 않는다)과 단위 방향 */
  o: V3;
  a: V3;
}
/** 걸린 짝 하나 */
export interface MotionHit {
  /** 움직이는 것 · 가만히 있는 것(받은 차례) */
  a: number;
  b: number;
  /** 처음 닿는 각(라디안)이나 거리 */
  s: number;
  /** 닿은 자리(가만히 있는 쪽의 좌표)와 두 면 */
  at: V3;
  fa: number;
  fb: number;
  /** 식이 없는 굽은 면을 삼각형으로 본 값 */
  approx?: true;
  /** 처음부터 겹쳐 있던 짝 */
  held?: true;
  /** 처음부터 겹쳐 있던 짝에서만: 줄인 만큼을 되돌리기 앞의 닿는 자세. 스치며 닿으면 s는 이보다 몇 도씩 앞이라, 겹친 데가 자라는 것인지는 여기서 본다(623차 — linksweep.ts) */
  raw?: number;
}
export interface MotionGap {
  a: number;
  b: number;
  d: number;
  /** 그 자세 */
  s: number;
  /** 두 점(가만히 있는 쪽의 좌표 — p는 움직인 자리) */
  p: V3;
  q: V3;
  /** 식이 없는 굽은 면의 틈이면 true, 그런 면이나 비스듬한 원뿔 · 원환과 만나 원이 아닌 곡선으로 끝나는 평면의 둘레면 rim */
  approx?: true | 'rim';
}
export interface Swept {
  hits: MotionHit[];
  /** 처음 자리보다 다가오는 것 가운데 가장 가까워지는 틈(스치면 0) */
  near: MotionGap | null;
}
export interface MotionAnswer {
  /** 앞쪽(0 → to)과 뒤쪽(0 → from, 값은 양수) */
  up: Swept | null;
  down: Swept | null;
  /** 이보다 얕은 것은 걸림으로 치지 않았다 */
  tol: number;
  /** 처음부터 겹쳐 있던 짝과 맞닿아 있던 짝 */
  held: [number, number][];
  touch: [number, number][];
}

/** 이보다 얕게 겹치는 것은 맞닿아 미끄러지는 것이다(mm). 큰 조립에서는 좌표의 반올림만큼 */
export const TOL = 1.2e-3;
/** 둥근 면을 이만큼까지 다가가 본다(TOL의 몫) */
export const FINE = 1 / 6;
/** 맞닿은 것으로 볼 틈(mm) */
export const TOUCH = 0.01;
/** 가장 가까운 틈을 이만큼(또는 틈의 SHARE)까지 좁힌다. 그때 둥근 면은 ROUND까지 다가가 본다(mm) */
const NEAR = 5e-3;
const SHARE = 1e-3;
const ROUND = 1e-3;
/** 줄일 방향을 푸는 행렬의 대각선에 더하는 값 */
const LIFT = 1e-6;
/** 삼각형의 가운데가 곡면에서 벌어진 것은 변의 가운데가 벌어진 것의 이만큼까지(공 위의 정삼각형이 4/3) */
export const BULGE = 1.4;
/** 평면의 조각 하나를 원호와 만나는 자리에서 몇 번까지 나눌지. 현의 가운데로 나눌 때마다 깊이가 4분의 1이 되어 대여섯 번이면 충분하고, 끝없이 도는 것만 막는다 */
const DIPS = 12;
/** 구멍의 축이 평면의 법선에서 이보다 누우면(두 쪽의 안곱) 자른 데가 너무 길어 식으로 다듬지 않는다 */
const SKEW = 0.02;

const project = (q: Quadric, p: V3): V3 => {
  const o = offQuadric(q, p);
  return [p[0] - o.d * o.n[0], p[1] - o.d * o.n[1], p[2] - o.d * o.n[2]];
};
const curved = (q: Quadric | null | undefined): q is Quadric => !!q && q.kind !== 'plane';
const mod = (v: number): number => {
  const r = v % TURN;
  return r < 0 ? r + TURN : r;
};
const spin = (p: V3, s: number): V3 => {
  const [c, k] = [Math.cos(s), Math.sin(s)];
  return [c * p[0] - k * p[1], k * p[0] + c * p[1], p[2]];
};
/** s만큼 움직인 자리 */
const moved = (turn: boolean, p: V3, s: number): V3 => (turn ? spin(p, s) : [p[0], p[1], p[2] + s]);
/** 그 자리에서 움직이는 빠르기 */
const speed = (turn: boolean, p: V3): V3 => (turn ? [-p[1], p[0], 0] : [0, 0, 1]);

// ───────────────────────── 바디 하나 ─────────────────────────

/** 삼각형(또는 그것을 나눈 조각) 하나 */
export interface Piece {
  p: [V3, V3, V3];
  /** 줄일 방향: TOL 1에서의 몫(u — 틈만 재는 조각에는 없다)과 식이 없는 면의 현만큼(w — 없으면 null) */
  u: [V3, V3, V3] | null;
  w: [V3, V3, V3] | null;
  f: number;
  /** 변마다 건너편 면(같은 곡면이나 나눈 금이면 −1, 건너편이 없으면 −2) */
  e: [number, number, number];
  /** 변마다 곡면에 붙인 가운데(붙일 것이 없으면 null)와 삼각형이 곡면에서 벌어진 거리 */
  mid: (V3 | null)[];
  dev: number;
  /** 어느 변을 나눌지 */
  cut: number;
  /** 평면의 조각이 들 수 있는 원호들과, 나눈 두 토막에 넘길 건너편 면(원호와 만나는 자리에서 나눌 때), 온통 구멍 속이라 없는 것인지 */
  rims: readonly Rim[] | null;
  part: [number, number] | null;
  gone: boolean;
  /** 원호와 만나는 자리에서 나눈 횟수 */
  age: number;
  n: V3;
  /** 앞을 보는 데가 있는지 · 뒤를 보는 데가 있는지 */
  front: boolean;
  back: boolean;
  /** (u, v, w)의 상자 */
  box: Float64Array;
  /** 거리를 재는 수와, 줄인 자리의 것(어느 TOL로 줄였는지) */
  flat: Flat | null;
  thin: { tol: number; flat: Flat } | null;
  kids: [Piece, Piece] | null;
}
/** 평면의 테두리에서 안으로 굽은 원호 하나(구멍의 벽 따위와 만나는 데)를 자른 현. 현과 원 사이는 삼각형으로는 평면이지만 없는 데다 */
interface Rim {
  /** 벽 */
  g: number;
  c: V3;
  r: number;
  /** 비스듬히 뚫은 구멍이면 그 축(618차). 타원으로 잘리므로 축을 따라 본 자리에서 잰다: 거기서는 원이고, 곧은 변은 곧은 변이다 */
  a: V3 | null;
  /** 축을 따라 본 길이보다 평면에서의 길이가 많아야 몇 배인지 */
  grow: number;
  /** 평면의 점 하나와 법선(축을 따라 되돌릴 때) */
  n: V3;
  /** 현의 한 끝(축을 따라 본 자리) */
  p: V3;
  /** 가운데에서 현 쪽 */
  out: V3;
  /** 원호의 가운데와, 거기서 이만큼 안에 든 삼각형만 걸친다 */
  m: V3;
  wide: number;
}
/** 곧은 변이 원호 속으로 들어간 깊이 · 나눌 자리 · 두 토막의 건너편 면 · 그 원의 가운데 */
interface Dip {
  d: number;
  at: V3;
  part: [number, number];
  rim: Rim;
}
/** 그 원호의 축을 따라 본 자리와, 거기서 평면으로 되돌린 자리 */
const seen = (x: Rim, v: V3): V3 => (x.a ? addScaled(v, x.a, -dot(sub(v, x.c), x.a)) : v);
const back = (x: Rim, v: V3): V3 => (x.a ? addScaled(v, x.a, dot(sub(x.c, v), x.n) / dot(x.a, x.n)) : v);
/** z와 나란한 원기둥 하나(구멍이나 기둥) */
interface Tube {
  faces: number[];
  r: number;
  x: number;
  y: number;
  lo: number;
  hi: number;
  hole: boolean;
  side: Uint8Array | null;
}
export class Part {
  readonly P: Float64Array;
  readonly N: Float64Array;
  readonly q: (Quadric | null)[];
  /** 움직여도 제자리인 면 */
  readonly still: Uint8Array;
  readonly free: Uint8Array;
  readonly flat: Uint8Array;
  readonly nt: number;
  /** 축에서 가장 먼 꼭짓점까지 */
  readonly reach: number;
  /** 닿는 때를 찾는 조각과 틈을 재는 조각. 틈을 재는 데에는 줄일 방향이 들지 않는다 */
  private readonly pieces = [new Map<number, Piece>(), new Map<number, Piece>()] as const;
  private weld: Int32Array | Uint32Array | null = null;
  private nb: Int32Array | null = null;
  private D: { u: Float64Array; w: Float64Array | null } | null = null;
  private readonly wood: { front?: Tree; back?: Tree; all?: Tree } = {};

  /**
   * give: 도는 축에서 이만큼(mm)까지 비켜 있는 원기둥도 그 축의 것으로 본다(틈이 있는 핀과 구멍 — 621차).
   * planar: z에 수직인 평면에서 아무렇게나 움직인다(이어 움직이기 linksweep.ts). 제자리인 것은 z에 수직인 평면뿐이고, 조각은 모두 앞이자 뒤다
   */
  constructor(readonly b: Body, E: readonly [V3, V3, V3], o: V3, private readonly turn: boolean, private readonly tol: number, private readonly give = 0, private readonly planar = false) {
    const go = (x: number, y: number, z: number): V3 => [E[0][0] * x + E[0][1] * y + E[0][2] * z, E[1][0] * x + E[1][1] * y + E[1][2] * z, E[2][0] * x + E[2][1] * y + E[2][2] * z];
    const at = sub(b.o, o);
    this.nt = b.A.length;
    this.P = new Float64Array(b.X.length);
    let far = 0;
    for (let i = 0; i < b.X.length; i += 3) {
      const p = go(b.X[i]! + at[0], b.X[i + 1]! + at[1], b.X[i + 2]! + at[2]);
      this.P.set(p, i);
      far = Math.max(far, p[0] * p[0] + p[1] * p[1]);
    }
    this.reach = Math.sqrt(far);
    this.N = new Float64Array(b.N.length);
    for (let i = 0; i < b.N.length; i += 3) this.N.set(go(b.N[i]!, b.N[i + 1]!, b.N[i + 2]!), i);
    this.q = b.q.map((q) => q && { ...q, a: go(...q.a), o: go(q.o[0] + at[0], q.o[1] + at[1], q.o[2] + at[2]) });
    this.free = Uint8Array.from(this.q, (q, f) => (!q && b.sag[f]! > 1e-9 * b.size ? 1 : 0));
    this.flat = Uint8Array.from(this.q, (q) => (q?.kind === 'plane' ? 1 : 0));
    this.still = Uint8Array.from(this.q, (q) => (q && this.same(q) ? 1 : 0));
  }
  /** 움직여도 그 자리의 면이 그대로인지(어긋남이 TOL의 1/8 안) */
  private same(q: Quadric): boolean {
    const slack = this.tol / 8;
    const long = 2 * this.b.size + Math.abs(q.r1);
    const side = Math.hypot(q.a[0], q.a[1]);
    if (q.kind === 'plane') return (this.turn || this.planar ? side : Math.abs(q.a[2])) * long < slack;
    if (this.planar) return false;
    if (q.kind === 'sphere') return this.turn && Math.hypot(q.o[0], q.o[1]) < slack + this.give;
    if (!this.turn) return q.kind === 'cylinder' && side * long < slack;
    // 축의 직선이 도는 축과 겹치는지: 바디의 높이에서
    const h = dot(sub(this.vertex(0), q.o), q.a);
    const m: V3 = [q.o[0] + q.a[0] * h, q.o[1] + q.a[1] * h, 0];
    return side * long < slack && Math.hypot(m[0], m[1]) < slack + this.give;
  }
  private vertex(v: number): V3 {
    return [this.P[v * 3]!, this.P[v * 3 + 1]!, this.P[v * 3 + 2]!];
  }
  /** 그 자리에서 면 f의 바깥 법선. 원뿔의 꼭짓점처럼 곡면이 제 축에 닿는 데는 식의 법선이 없어 삼각형의 것(n)으로 본다: 그 자리에 모인 삼각형마다 한 번씩 부른다 */
  normal(f: number, n: V3, p: V3): V3 {
    const q = this.q[f];
    return curved(q) && !this.tip(q, p) ? scale(offQuadric(q, p).n, this.b.out[f]!) : n;
  }
  private tip(q: Quadric, p: V3): boolean {
    return (q.kind === 'cone' || q.kind === 'torus') && len(cross(sub(p, q.o), q.a)) < this.tol / 8;
  }

  /**
   * 도는 축 둘레로 온통 둥근 면(돌리기에서만 — 622차): 제자리인 면 가운데 테두리가 모두 그 축의 온 원인 것. 이 축으로 아무리 돌아도 어느 점까지의 거리도 바뀌지 않는다
   */
  rounds(): Uint8Array {
    const { b, P, nt, tol } = this;
    const nb = this.beside();
    const out = Uint8Array.from(this.still);
    const r = (v: number): number => Math.hypot(P[v * 3]!, P[v * 3 + 1]!);
    for (let t = 0; t < nt; t++) for (let i = 0; i < 3; i++) {
      const g = nb[t * 3 + i]!;
      if (g === -1) continue;
      const [p, q] = [b.I[t * 3 + i]!, b.I[t * 3 + ((i + 1) % 3)]!];
      // 축이 네모의 한가운데면 네 귀까지의 거리가 모두 같다: 건너편이 그 축의 둥근 면인 변만 원이다
      if (g < 0 || !this.still[g] || (!curved(this.q[g]) && !curved(this.q[b.F[t]!])) || Math.abs(r(p) - r(q)) > tol / 8 || Math.abs(P[p * 3 + 2]! - P[q * 3 + 2]!) > tol / 8) out[b.F[t]!] = 0;
    }
    // 나뉜 반쪽들은 곡면 하나로 본다
    const bad = new Set(Array.from(b.same).filter((_, f) => !out[f]));
    return out.map((v, f) => (v && !bad.has(b.same[f]!) ? 1 : 0));
  }
  /** 변마다 건너편 삼각형의 면(같은 곡면이면 −1) */
  private beside(): Int32Array {
    if (this.nb) return this.nb;
    const { b, nt } = this;
    const weld = (this.weld = weldExact(Float32Array.from(b.X)));
    const nv = weld.length;
    const nb = new Int32Array(nt * 3).fill(-2);
    const seen = new Map<number, number>();
    for (let t = 0; t < nt; t++)
      for (let i = 0; i < 3; i++) {
        const [p, q] = [weld[b.I[t * 3 + i]!]!, weld[b.I[t * 3 + ((i + 1) % 3)]!]!];
        const k = Math.min(p, q) * nv + Math.max(p, q);
        const was = seen.get(k);
        if (was === undefined) {
          seen.set(k, t * 3 + i);
          continue;
        }
        const [f, g] = [b.F[t]!, b.F[(was / 3) | 0]!];
        [nb[t * 3 + i], nb[was]] = b.same[f] === b.same[g] ? [-1, -1] : [g, f];
      }
    return (this.nb = nb);
  }
  /** 꼭짓점마다 줄일 방향 */
  private inward(): { u: Float64Array; w: Float64Array | null } {
    if (this.D) return this.D;
    this.beside();
    const { b, nt, N } = this;
    const weld = this.weld!;
    const nv = weld.length;
    // 꼭짓점마다 둘레의 면이 모두 1만큼(식이 없는 면은 현만큼 더) 들어가는 옮김: n·d = −1을 가장 잘 맞추는 d
    const list: { n: V3; by: number }[][] = Array.from({ length: nv }, () => []);
    let rough = false;
    for (let t = 0; t < nt; t++) {
      if (!(b.A[t]! > 0)) continue;
      const f = b.F[t]!;
      const flat: V3 = [N[t * 3]!, N[t * 3 + 1]!, N[t * 3 + 2]!];
      const by = this.free[f] ? 2 * b.sag[f]! : 0;
      if (by) rough = true;
      for (let i = 0; i < 3; i++) {
        const v = b.I[t * 3 + i]!;
        const l = list[weld[v]!]!;
        const n = this.normal(f, flat, this.vertex(v));
        const old = l.find((x) => dot(x.n, n) > 1 - 1e-7);
        if (!old) l.push({ n, by });
        else old.by = Math.max(old.by, by);
      }
    }
    // 매끈한 자리는 법선이 하나라 행렬이 납작하다. 대각선에 더하는 값(LIFT)의 제곱이 행렬식이니, 그것이 셈의 반올림(1e-16)에 묻히지 않을 만큼은 커야 한다(601차)
    const solve = (l: readonly { n: V3; by: number }[], want: (x: { by: number }) => number): V3 => {
      const [A, r] = [[LIFT, 0, 0, LIFT, 0, LIFT], [0, 0, 0] as V3];
      for (const x of l) {
        const [a, c, d] = x.n;
        [a * a, a * c, a * d, c * c, c * d, d * d].forEach((v, i) => (A[i] = A[i]! + v));
        x.n.forEach((v, i) => (r[i] = r[i]! - v * want(x)));
      }
      const [a, c, d, e, f, g] = A as [number, number, number, number, number, number];
      const [k0, k1, k2] = [e * g - f * f, d * f - c * g, c * f - d * e];
      const det = a * k0 + c * k1 + d * k2;
      const out: V3 = [(k0 * r[0] + k1 * r[1] + k2 * r[2]) / det, (k1 * r[0] + (a * g - d * d) * r[1] + (c * d - a * f) * r[2]) / det, (k2 * r[0] + (c * d - a * f) * r[1] + (a * e - c * c) * r[2]) / det];
      const most = 8 * Math.max(...l.map(want));
      const long = len(out);
      return long > most ? scale(out, most / long) : out;
    };
    const u = new Float64Array(this.P.length);
    const w = rough ? new Float64Array(this.P.length) : null;
    const memo = list.map((l) => (l.length ? [solve(l, () => 1), rough && l.some((x) => x.by) ? solve(l, (x) => x.by) : null] : null));
    for (let v = 0; v < nv; v++) {
      const m = memo[weld[v]!];
      if (!m) continue;
      u.set(m[0]!, v * 3);
      if (m[1]) w!.set(m[1], v * 3);
    }
    return (this.D = { u, w });
  }

  /** 삼각형 t의 조각(처음 쓸 때 만든다). 넓이가 없으면 null. thin이면 줄일 방향까지 */
  piece(t: number, thin: boolean): Piece | null {
    const memo = this.pieces[thin ? 0 : 1];
    const was = memo.get(t);
    if (was) return was;
    const { b, N } = this;
    if (!(b.A[t]! > 0)) return null;
    const nb = this.beside();
    const D = thin ? this.inward() : null;
    const ids = [b.I[t * 3]!, b.I[t * 3 + 1]!, b.I[t * 3 + 2]!];
    const of = (a: Float64Array): [V3, V3, V3] => ids.map((v): V3 => [a[v * 3]!, a[v * 3 + 1]!, a[v * 3 + 2]!]) as [V3, V3, V3];
    // 닿는 때를 찾는 조각(thin)은 따로 줄여 보므로 그대로 둔다
    const x = this.make(of(this.P), D && of(D.u), D?.w ? of(D.w) : null, b.F[t]!, [nb[t * 3]!, nb[t * 3 + 1]!, nb[t * 3 + 2]!], [N[t * 3]!, N[t * 3 + 1]!, N[t * 3 + 2]!], thin ? null : this.rimsNear(b.F[t]!, of(this.P)));
    memo.set(t, x);
    return x;
  }
  /** 두 점 사이 변의 가운데를 제 면(테두리면 두 면이 만나는 곡선)에 붙인다. 붙일 것이 없으면 null. n은 그 삼각형의 법선 */
  private snap(f: number, g: number, p: V3, q: V3, n: V3 = [0, 0, 0]): V3 | null {
    const [a, c] = [this.q[Math.min(f, g < 0 ? f : g)], g < 0 ? null : this.q[Math.max(f, g)]];
    if (!curved(a) && !curved(c)) return null;
    let m = half(p, q);
    if (g < 0 && a?.kind === 'torus') {
      // 큰 부품의 가는 관은 변 하나가 관을 가로지르기도 한다: 가운데가 관의 속 깊이 있으면 어느 쪽 겉인지 식으로는 모르니 삼각형이 보는 쪽으로
      const w = sub(m, a.o);
      const e = normalize(sub(w, scale(a.a, dot(w, a.a))));
      const o: V3 = [a.o[0] + e[0] * a.r1, a.o[1] + e[1] * a.r1, a.o[2] + e[2] * a.r1];
      const up = normalize(cross(cross(a.a, e), sub(q, p)));
      if (len(sub(m, o)) < 0.4 * a.r2 && len(up) > 0) {
        const k = dot(up, n) * this.b.out[f]! < 0 ? -a.r2 : a.r2;
        return [o[0] + up[0] * k, o[1] + up[1] * k, o[2] + up[2] * k];
      }
    }
    if (!a || !c) return project((curved(a) ? a : c)!, m);
    for (let i = 0; i < 24; i++) {
      const n = project(c, project(a, m));
      const d = Math.hypot(n[0] - m[0], n[1] - m[1], n[2] - m[2]);
      m = n;
      if (d < 1e-10) break;
    }
    return m;
  }
  /** 평면이 그 밖의 곡선으로 끝나는 데를 자른 현(면마다)과 벌어진 만큼 */
  private readonly loose = new Map<number, { p: V3; q: V3; sag: number }[]>();
  private loosen(f: number, g: number, p: V3, q: V3, w: V3): void {
    let sag = this.free[g] ? this.b.sag[g]! : 0;
    const m = sag ? null : this.snap(f, g, p, q);
    if (m) {
      // 밖으로 볼록한 데는 현이 면 밖을 덮지 않는다
      const off = sub(m, half(p, q));
      if (dot(off, sub(w, p)) > 0) sag = len(off);
    }
    if (sag > ROUND) (this.loose.get(f) ?? this.loose.set(f, []).get(f)!).push({ p, q, sag });
  }
  /** 평면 f의 점 x가 현과 곡선 사이라, 정말 그 면의 데인지 모르는지 */
  vague(f: number, x: V3): boolean {
    if (this.q[f]?.kind !== 'plane') return false;
    this.arcsOf(f);
    return (this.loose.get(f) ?? []).some(({ p, q, sag }) => len(sub(x, nearest(p, q, x))) <= 2 * sag + ROUND);
  }
  private arcs: Map<number, { list: Rim[]; at: number[]; k: number; wide: number }> | null = null;
  /** 평면마다 안으로 굽은 원호들(한 축을 따라 줄 세움). 축이 그 평면에 곧은 벽(원기둥 · 원뿔 · 구 · 원환)과 비스듬한 원기둥. 그 밖의 곡선은 loose에 */
  private arcsOf(f: number): { list: readonly Rim[]; at: readonly number[]; k: number; wide: number } | undefined {
    if (this.arcs) return this.arcs.get(f);
    this.arcs = new Map();
    const { b, P } = this;
    const nb = this.beside();
    const by = new Map<number, Rim[]>();
    const at = (k: number): V3 => { const v = b.I[k]! * 3; return [P[v]!, P[v + 1]!, P[v + 2]!]; };
    for (let t = 0; t < this.nt; t++) {
      const own = this.q[b.F[t]!];
      if (own?.kind === 'plane') for (let i = 0; i < 3; i++) {
        const g = nb[t * 3 + i]!;
        const wall = g < 0 ? null : this.q[g];
        if (g < 0 || (!curved(wall) && !this.free[g])) continue;
        const n = own.a;
        const [p, q, w] = [at(t * 3 + i), at(t * 3 + ((i + 1) % 3)), at(t * 3 + ((i + 2) % 3))];
        if (!curved(wall)) {
          this.loosen(b.F[t]!, g, p, q, w);
          continue;
        }
        const up = wall.kind === 'sphere' ? n : wall.a;
        const lean = len(cross(up, n)) * (2 * b.size + wall.r1) >= this.tol / 8;
        const steep = Math.abs(dot(up, n));
        if (lean && (wall.kind !== 'cylinder' || steep < SKEW)) {
          this.loosen(b.F[t]!, g, p, q, w);
          continue;
        }
        const x: Rim = { g, c: addScaled(wall.o, up, dot(sub(p, wall.o), n) / dot(up, n)), r: 0, a: lean ? up : null, grow: lean ? 1 / steep : 1, n, p, out: n, m: p, wide: 0 };
        const [p1, q1, w1] = [seen(x, p), seen(x, q), seen(x, w)];
        const r = len(sub(p1, x.c));
        const m = sub(half(p1, q1), x.c);
        const deep = len(m);
        if (Math.abs(len(sub(q1, x.c)) - r) > this.tol / 8 || !(deep > 1e-9)) {
          this.loosen(b.F[t]!, g, p, q, w);
          continue;
        }
        const out = scale(m, 1 / deep);
        if (dot(sub(w1, p1), out) > 0) (by.get(b.F[t]!) ?? by.set(b.F[t]!, []).get(b.F[t]!)!).push({ ...x, r, p: p1, out, m: back(x, addScaled(x.c, out, r)), wide: (len(sub(q1, p1)) / 2 + 3 * (r - deep)) * x.grow });
      }
    }
    for (const [face, list] of by) {
      const spread = [0, 1, 2].map((k) => list.reduce((m, x) => Math.max(m, x.m[k]!), -Infinity) - list.reduce((m, x) => Math.min(m, x.m[k]!), Infinity));
      const k = spread.indexOf(Math.max(...spread));
      list.sort((x, y) => x.m[k]! - y.m[k]!);
      this.arcs.set(face, { list, at: list.map((x) => x.m[k]!), k, wide: list.reduce((m, x) => Math.max(m, x.wide), 0) });
    }
    return this.arcs.get(f);
  }
  /** 그 삼각형에 걸칠 수 있는 원호들 */
  private rimsNear(f: number, p: [V3, V3, V3]): readonly Rim[] | null {
    const all = this.arcsOf(f);
    if (!all) return null;
    const [lo, hi] = [0, 1, 2].reduce(([a, b], k) => { a[k] = Math.min(p[0][k]!, p[1][k]!, p[2][k]!); b[k] = Math.max(p[0][k]!, p[1][k]!, p[2][k]!); return [a, b]; }, [[0, 0, 0], [0, 0, 0]] as [V3, V3]);
    let [i, j] = [0, all.at.length];
    while (i < j) { const m = (i + j) >> 1; if (all.at[m]! < lo[all.k]! - all.wide) i = m + 1; else j = m; }
    const list: Rim[] = [];
    for (; i < all.at.length && all.at[i]! <= hi[all.k]! + all.wide; i++) {
      const x = all.list[i]!;
      if ([0, 1, 2].every((k) => lo[k]! <= x.m[k]! + x.wide && hi[k]! >= x.m[k]! - x.wide) && len(sub(x.m, closestPtTri(x.m, ...p))) <= x.wide) list.push(x);
    }
    return list.length ? list : null;
  }
  /**
   * 곧은 변이 원호 속으로 얼마나 들어가는지와 나눌 자리. 삼각형을 원호의 가운데에서 나누면 비스듬한 조각의 새 변이 그 곁의 원호를 가로지른다:
   * 그대로 두면 구멍 속의 점을 평면이라 한다(617차 — 끼운 핀의 처음 틈을 실제보다 작게 봐 다가오는 것을 놓쳤다)
   */
  private dip(rims: readonly Rim[], p: V3, q: V3, w: V3): Dip | null {
    const tiny = this.tol / 20;
    const l = len(sub(q, p));
    if (!(l > 0)) return null;
    const real = scale(sub(q, p), 1 / l);
    const ends = [p, q, w] as const;
    let best: Dip | null = null;
    for (const x of rims) {
      // 축을 따라 본 자리에서
      const [p, q, w] = x.a ? (ends.map((v) => seen(x, v)) as [V3, V3, V3]) : ends;
      const long = x.a ? len(sub(q, p)) : l;
      if (!(long > 0)) continue;
      const go = x.a ? scale(sub(q, p), 1 / long) : real;
      const spot = (t: number): V3 => addScaled(ends[0], real, (t * l) / long);
      const near = dot(sub(x.c, p), go);
      const off = len(sub(addScaled(p, go, near), x.c));
      if (off >= x.r - tiny) continue;
      const reach = Math.sqrt(x.r * x.r - off * off);
      let [lo, hi] = [Math.max(0, near - reach), Math.min(long, near + reach)];
      // 현 너머(원호 쪽)만
      const [h, k] = [dot(sub(p, x.p), x.out), dot(go, x.out)];
      if (Math.abs(k) > 1e-12) { const t = -h / k; if (k > 0) lo = Math.max(lo, t); else hi = Math.min(hi, t); } else if (h < 0) continue;
      if (!(hi > lo)) continue;
      const d = (x.r - len(sub(addScaled(p, go, Math.min(hi, Math.max(lo, near))), x.c))) * x.grow;
      if (d <= tiny * x.grow || (best && d <= best.d)) continue;
      const on = [p, q].map((v) => Math.abs(len(sub(v, x.c)) - x.r) <= tiny);
      const [a, b] = [on[0]! && lo <= near && near - reach < tiny * 20, on[1]! && long - (near + reach) < tiny * 20];
      if (a && b) {
        const m = sub(half(p, q), x.c);
        // 조각이 원의 속 쪽이면 자를 것이 없다
        if (dot(sub(w, p), m) > 0) best = { d, at: back(x, addScaled(x.c, m, x.r / len(m))), part: [x.g, x.g], rim: x };
      } else if (a) best = { d, at: spot(near + reach), part: [x.g, -1], rim: x };
      else if (b) best = { d, at: spot(near - reach), part: [-1, x.g], rim: x };
      else if (near - reach > 0 && near - reach < long) best = { d, at: spot(near - reach), part: [-1, -1], rim: x };
    }
    return best;
  }
  private make(p: [V3, V3, V3], u: [V3, V3, V3] | null, w: [V3, V3, V3] | null, f: number, e: [number, number, number], flat: V3, rims: readonly Rim[] | null = null, age = 0): Piece {
    const long = [0, 1, 2].map((i) => len(sub(p[(i + 1) % 3]!, p[i]!)));
    const raw = cross(sub(p[1], p[0]), sub(p[2], p[0]));
    const l = len(raw);
    // 테두리에 낀 실오라기는 제 넓이로 방향을 알 수 없다
    const own = l > 1e-9 * Math.max(1e-6, long[0]! * long[2]!) ? scale(raw, 1 / l) : flat;
    let [dev, cut] = [0, 0];
    const off = [0, 0, 0];
    const mid = [0, 1, 2].map((i) => {
      const [a, c] = [p[i]!, p[(i + 1) % 3]!];
      const m = this.snap(f, e[i]!, a, c, own);
      // 한쪽 끝으로 되돌아가는 가운데(곡면에서 떨어져 적힌 꼭짓점 바로 곁)로는 나눌 수 없다
      if (!m || Math.min(len(sub(m, a)), len(sub(m, c))) < 0.1 * long[i]!) return null;
      const h = half(a, c);
      let d = len(sub(m, h));
      // 꼭짓점이 파일의 반올림만큼 곡면에서 떨어져 있으면 아무리 나눠도 그만큼은 남는다: 두 끝이 떨어진 몫을 뺀다
      if (32 * d > long[i]!) {
        const [u, v] = [this.snap(f, e[i]!, a, a), this.snap(f, e[i]!, c, c)];
        if (u && v) d = Math.min(d, len(sub(sub(m, h), half(sub(u, a), sub(v, c)))));
      }
      off[i] = d;
      if (d > dev) [dev, cut] = [d, i];
      return m;
    });
    // 안장처럼 굽은 원환 안쪽에서는 긴 변이 짧은 변보다 덜 벌어지기도 한다. 그 변을 두고 나머지만 나누면 새 변이 다시 길어져 끝없이 나뉜다: 긴 변도 나눠야 하거나 거의 한 줄로 누웠으면 긴 변부터
    // 뒤집힌 조각과 세 귀가 한 원 위인 조각은 온통 구멍 속이거나 다른 조각이 덮은 데다. 폭이 없는 실오라기도 곁의 조각이 덮는다(두면 나눈 것이 다시 처음 꼴이 되어 끝없이 나뉜다)
    let part: [number, number] | null = null;
    const gone = !!rims && (dot(raw, flat) < 0 || l <= (this.tol / 20) * Math.max(...long) || rims.some((x) => p.every((o) => { const v = seen(x, o); return Math.abs(len(sub(v, x.c)) - x.r) <= this.tol / 20 && dot(sub(v, x.p), x.out) >= -this.tol / 20; })));
    if (rims && !gone && age < DIPS) {
      const list = [0, 1, 2].flatMap((i) => { const x = e[i] === -1 ? this.dip(rims, p[i]!, p[(i + 1) % 3]!, p[(i + 2) % 3]!) : null; return x ? [{ i, ...x }] : []; });
      const deep = list.reduce((m, x) => Math.max(m, x.d), 0);
      // 두 끝이 모두 원 밖인 변부터, 그다음 한 끝이 원 위인 변. 깊은 것부터 나누면 얇은 조각에서 두 변을 번갈아 조금씩만 깎는다
      const rank = (x: { part: [number, number] }): number => +(x.part[0] >= 0) + +(x.part[1] >= 0);
      const [x] = list.filter((v) => 8 * v.d >= Math.max(dev, deep)).sort((v, w) => rank(v) - rank(w) || w.d - v.d);
      if (x && (rank(x) < 2 || x.d > dev)) {
        [cut, part] = [x.i, x.part];
        // 맞은편 변이 원에 스치듯 지나면 두 옆변이 번갈아 파고들어 끝이 없다: 그 변을 원에 가장 가까운 자리에서 나눈다
        const far = (x.i + (x.part[0] >= 0 ? 1 : 2)) % 3;
        const [b, a] = [p[far]!, p[(far + 1) % 3]!];
        const w = p[(x.i + 2) % 3]!;
        const [b1, a1] = [seen(x.rim, b), seen(x.rim, a)];
        const t = dot(sub(x.rim.c, b1), sub(a1, b1)) / (dot(sub(a1, b1), sub(a1, b1)) || 1);
        if (rank(x) === 1 && !mid[far] && t > 0.01 && t < 0.99 && this.dip(rims, x.at, w, x.part[0] >= 0 ? p[(x.i + 1) % 3]! : p[x.i]!)) [cut, part, mid[far]] = [far, [e[far]!, e[far]!], addScaled(b, sub(a, b), t)];
        else mid[x.i] = x.at;
      }
      dev = Math.max(dev, deep);
    }
    const longest = long.indexOf(long.reduce((m, v) => Math.max(m, v), 0));
    if (this.q[f]?.kind === 'torus' && long[cut]! < 0.9 * long[longest]! && (off[longest]! > (this.tol * FINE) / 10 || l < 0.1 * long[longest]! ** 2)) cut = longest;
    const n = this.free[f] || curved(this.q[f]) ? own : flat;
    if (!u) return { p, u, w, f, e, mid, dev, cut, rims, part, gone, age: age + +!!part, n, front: true, back: true, box: NO_BOX, flat: null, thin: null, kids: null };
    const pad = this.tol * Math.max(len(u[0]), len(u[1]), len(u[2])) + (w ? Math.max(len(w[0]), len(w[1]), len(w[2])) : 0);
    if (this.planar) return { p, u, w, f, e, mid, dev, cut, rims, part, gone, age: age + +!!part, n, front: true, back: true, box: flatBox(p, 2 * dev + pad), flat: null, thin: null, kids: null };
    // 삼각형이 움직이는 쪽을 보는지. 곡면의 법선은 꼭짓점 셋에서 벗어난 만큼까지, 자리는 벌어진 만큼까지 삼각형과 다를 수 있다
    let [most, least, turn, fast] = [-Infinity, Infinity, 0, 0];
    for (const x of p) {
      const v = speed(this.turn, x);
      const k = dot(n, v);
      most = Math.max(most, k);
      least = Math.min(least, k);
      fast = Math.max(fast, len(v));
      turn = Math.max(turn, len(sub(this.normal(f, n, x), n)));
    }
    if (this.free[f]) turn = 0;
    const slack = turn * fast + (this.turn ? 2 * dev : 0);
    return { p, u, w, f, e, mid, dev, cut, rims, part, gone, age: age + +!!part, n, front: most + slack > 1e-9 * fast, back: least - slack < -1e-9 * fast, box: this.turn ? around(p, 2 * dev + pad) : flatBox(p, 2 * dev + pad), flat: null, thin: null, kids: null };
  }
  /** 가장 많이 벗어난 변에서 둘로 */
  halves(x: Piece): [Piece, Piece] {
    if (x.kids) return x.kids;
    const [i, j, k] = [x.cut, (x.cut + 1) % 3, (x.cut + 2) % 3];
    const m = x.mid[i] ?? half(x.p[i]!, x.p[j]!);
    const um = x.u && half(x.u[i]!, x.u[j]!);
    const wm = x.w && half(x.w[i]!, x.w[j]!);
    const one = (a: number, first: boolean): Piece => {
      const put = (l: [V3, V3, V3], c: V3): [V3, V3, V3] => (first ? [l[a]!, c, l[k]!] : [c, l[a]!, l[k]!]);
      return this.make(put(x.p, m), x.u && put(x.u, um!), x.w && put(x.w, wm!), x.f, first ? [x.part?.[0] ?? x.e[i]!, -1, x.e[k]!] : [x.part?.[1] ?? x.e[i]!, x.e[j]!, -1], x.n, x.rims, x.age);
    };
    return (x.kids = [one(i, true), one(j, false)]);
  }
  /** 면마다 굽은 면과 만나는 테두리: 그 굽은 면의 어느 쪽이 이 면인지와, 테두리의 변들 */
  private rims: Map<number, Map<number, { side: number; far: number; edges: [V3, V3][] }>> | null = null;
  /**
   * 면 f의 삼각형 위의 점 x가 정말 그 면인지. 구멍의 테두리를 자른 현과 곡선 사이는 삼각형으로는 면이지만 구멍 속이고, 테두리를 나눌 때 곡선이 이웃 삼각형으로 넘어가기도 한다:
   * 테두리 곁에서는 굽은 면의 식으로 가린다. room만큼 밖인 것까지는 그 면으로 친다
   */
  on(f: number, x: V3, room = 1e-7): boolean {
    const { b } = this;
    if (!this.rims) {
      this.rims = new Map();
      const nb = this.beside();
      for (let t = 0; t < this.nt; t++)
        for (let i = 0; i < 3; i++) {
          const g = nb[t * 3 + i]!;
          const q = g < 0 ? null : this.q[g];
          if (!curved(q) || !(b.A[t]! > 0)) continue;
          const [p, c] = [this.vertex(b.I[t * 3 + i]!), this.vertex(b.I[t * 3 + ((i + 1) % 3)]!)];
          const m = this.snap(b.F[t]!, g, p, c)!;
          const n = this.normal(b.F[t]!, [this.N[t * 3]!, this.N[t * 3 + 1]!, this.N[t * 3 + 2]!], m);
          const lean = dot(offQuadric(q, m).n, normalize(cross(n, sub(c, p))));
          const own = this.rims.get(b.F[t]!) ?? this.rims.set(b.F[t]!, new Map()).get(b.F[t]!)!;
          const key = g * 3 + (Math.abs(lean) < 0.05 ? 0 : Math.sign(lean)) + 1;
          const r = own.get(key) ?? own.set(key, { side: (key % 3) - 1, far: 0, edges: [] }).get(key)!;
          r.edges.push([p, c]);
          r.far = Math.max(r.far, 3 * len(sub(m, [(p[0] + c[0]) / 2, (p[1] + c[1]) / 2, (p[2] + c[2]) / 2])));
        }
    }
    for (const [key, { side, far, edges }] of this.rims.get(f) ?? []) {
      const { d } = offQuadric(this.q[(key / 3) | 0]!, x);
      if (!side || d * side > -room || Math.abs(d) > far) continue;
      if (edges.some(([p, c]) => len(sub(nearest(p, c, x), x)) <= far)) return false;
    }
    return true;
  }
  /** 면 f의 식 위의 점 x가 그 면 안인지: 가장 가까운 삼각형에서 법선 쪽으로만 떨어져 있다(현의 몫) */
  holds(f: number, x: V3): boolean {
    const { b } = this;
    let [best, near]: [number, V3] = [Infinity, x];
    for (let t = 0; t < this.nt; t++) {
      if (b.F[t] !== f || !(b.A[t]! > 0)) continue;
      const p = closestPtTri(x, this.vertex(b.I[t * 3]!), this.vertex(b.I[t * 3 + 1]!), this.vertex(b.I[t * 3 + 2]!));
      const d = len(sub(x, p));
      if (d < best) [best, near] = [d, p];
    }
    const w = sub(x, near);
    const n = this.normal(f, [0, 0, 0], x);
    const up = dot(w, n);
    return best < 1.5 * b.sag[f]! + ROUND && len([w[0] - n[0] * up, w[1] - n[1] * up, w[2] - n[2] * up]) < ROUND;
  }
  private readonly tubes: Tube[] = [];
  private tubed = false;
  /** z와 나란한 원기둥들(같은 곡면은 하나로) */
  uprights(): readonly Tube[] {
    if (this.tubed) return this.tubes;
    this.tubed = true;
    const { b } = this;
    const by = new Map<number, Tube>();
    this.q.forEach((q, f) => {
      if (q?.kind !== 'cylinder' || Math.hypot(q.a[0], q.a[1]) * (2 * b.size + q.r1) >= this.tol / 8) return;
      const had = by.get(b.same[f]!);
      if (had) {
        had.faces.push(f);
        return;
      }
      const h = (this.vertex(0)[2] - q.o[2]) / q.a[2];
      const t: Tube = { faces: [f], r: q.r1, x: q.o[0] + q.a[0] * h, y: q.o[1] + q.a[1] * h, lo: Infinity, hi: -Infinity, hole: b.out[f]! < 0, side: null };
      by.set(b.same[f]!, t);
      this.tubes.push(t);
    });
    if (by.size) for (let t = 0; t < this.nt; t++) {
      const own = b.A[t]! > 0 ? by.get(b.same[b.F[t]!]!) : undefined;
      if (own?.faces.includes(b.F[t]!)) for (let i = 0; i < 3; i++) [own.lo, own.hi] = [Math.min(own.lo, this.P[b.I[t * 3 + i]! * 3 + 2]!), Math.max(own.hi, this.P[b.I[t * 3 + i]! * 3 + 2]!)];
    }
    return this.tubes;
  }
  /** 구멍이면 그 원기둥의 밖에만, 기둥이면 안에만 있는 면들. 굽은 면은 축이 같은 원기둥과 원뿔(모따기)만 본다 */
  sideOf(c: Tube): Uint8Array {
    if (c.side) return c.side;
    const { b, P } = this;
    const tiny = this.tol / 8;
    /** 축이 같으면 축까지의 거리는 꼭짓점의 것 사이에 있다 */
    const round = Uint8Array.from(this.q, (q) => {
      if ((q?.kind !== 'cylinder' && q?.kind !== 'cone') || Math.hypot(q.a[0], q.a[1]) * (2 * b.size + q.r1) >= tiny) return 0;
      const h = (this.vertex(0)[2] - q.o[2]) / q.a[2];
      return Math.hypot(q.o[0] + q.a[0] * h - c.x, q.o[1] + q.a[1] * h - c.y) < tiny ? 1 : 0;
    });
    const side = Uint8Array.from(this.q, (q, f) => (q?.kind === 'plane' || round[f] ? 1 : 0));
    // 구멍의 테두리를 자른 현과 원 사이는 삼각형으로는 면이지만 구멍 속이다: 면마다 그 가장 깊은 것까지
    const chord = new Map<number, number>();
    if (c.hole) this.beside().forEach((g, k) => {
      const f = b.F[(k / 3) | 0]!;
      if (g < 0 || !side[f] || !c.faces.includes(g)) return;
      const [p, q] = [b.I[k]! * 3, b.I[k % 3 === 2 ? k - 2 : k + 1]! * 3];
      chord.set(f, Math.max(chord.get(f) ?? 0, c.r - Math.hypot((P[p]! + P[q]!) / 2 - c.x, (P[p + 1]! + P[q + 1]!) / 2 - c.y)));
    });
    for (let t = 0; t < this.nt; t++) {
      const f = b.F[t]!;
      if (!side[f] || !(b.A[t]! > 0)) continue;
      const p = [0, 1, 2].map((i) => { const v = b.I[t * 3 + i]! * 3; return [P[v]! - c.x, P[v + 1]! - c.y] as Flat2; });
      const far = p.map((v) => Math.hypot(v[0], v[1]));
      if (!c.hole) {
        if (far.some((r) => r > c.r + tiny)) side[f] = 0;
        continue;
      }
      if (round[f]) {
        if (far.some((r) => r < c.r - tiny)) side[f] = 0;
        continue;
      }
      const [v, w, u] = p as [Flat2, Flat2, Flat2];
      const turn = [v[0] * w[1] - v[1] * w[0], w[0] * u[1] - w[1] * u[0], u[0] * v[1] - u[1] * v[0]];
      if (far.some((r) => r < c.r - tiny) || turn.every((q) => q > 0) || turn.every((q) => q < 0) || Math.min(inward(v, w), inward(w, u), inward(u, v)) < c.r - (chord.get(f) ?? 0) - tiny) side[f] = 0;
    }
    return (c.side = side);
  }
  /** 점 x(그 곡면 위)를 덮은 조각을 거의 평평해질 때까지 나눈 것. 면들이 거기 없으면 null */
  bit(faces: readonly number[], x: V3): Piece | null {
    const off = (y: Piece): number => len(sub(x, closestPtTri(x, ...y.p)));
    const list: { y: Piece; d: number }[] = [];
    for (let t = 0; t < this.nt; t++) {
      const y = faces.includes(this.b.F[t]!) ? this.piece(t, false) : null;
      const d = y ? off(y) : Infinity;
      if (y && d <= BULGE * y.dev + ROUND) list.push({ y, d });
    }
    // 현과 곡면 사이의 점은 가장 가까운 삼각형의 것이 아닐 수 있다
    for (let { y } of list.sort((p, q) => p.d - q.d)) {
      for (let i = 0; y.dev > ROUND && i < 60; i++) {
        const [p, q] = this.halves(y);
        y = off(p) <= off(q) ? p : q;
      }
      if (off(y) <= 2 * ROUND) return y;
    }
    return null;
  }
  /** 이만큼 줄인 그물(움직임의 틀에서, mm) */
  less(id: string, tol: number): InterferenceMesh {
    const { u, w } = this.inward();
    return { id, positions: Float32Array.from(this.P, (v, i) => v + tol * u[i]! + (w && tol ? w[i]! : 0)), indices: this.b.I, closed: true };
  }
  /** 움직이는 쪽을 보는(front) · 등진(back) 조각들의 나무. 움직여도 제자리인 면은 뺀다 */
  facing(name: 'front' | 'back'): Tree {
    const had = this.wood[name];
    if (had) return had;
    const list: Piece[] = [];
    for (let t = 0; t < this.nt; t++) {
      if (this.still[this.b.F[t]!]) continue;
      const x = this.piece(t, true);
      if (x?.[name]) list.push(x);
    }
    const boxes = new Float64Array(list.length * 6);
    list.forEach((x, i) => boxes.set(x.box, i * 6));
    return (this.wood[name] = new Tree(boxes, (i) => list[i]!, true));
  }
  /** 모든 삼각형의 나무(xyz의 상자). 조각은 볼 때 만든다: 틈은 대개 삼각형 수만 개 가운데 몇 백 개에서 난다 */
  whole(): Tree {
    if (this.wood.all) return this.wood.all;
    const { b, P } = this;
    const nb = this.beside();
    const ids: number[] = [];
    for (let t = 0; t < this.nt; t++) if (b.A[t]! > 0) ids.push(t);
    const boxes = new Float64Array(ids.length * 6);
    ids.forEach((t, i) => {
      // 테두리는 두 면이 만나는 곡선이라 면의 현보다 더 벌어지기도 한다: 그런 것만 미리 잰다
      const rim = [0, 1, 2].some((k) => nb[t * 3 + k]! >= 0 && (curved(this.q[b.F[t]!]) || curved(this.q[nb[t * 3 + k]!])));
      const pad = 2 * (rim ? this.piece(t, false)!.dev : curved(this.q[b.F[t]!]) ? b.sag[b.F[t]!]! : 0);
      const [p, q, r] = [b.I[t * 3]! * 3, b.I[t * 3 + 1]! * 3, b.I[t * 3 + 2]! * 3];
      for (let c = 0; c < 3; c++) {
        boxes[i * 6 + c * 2] = Math.min(P[p + c]!, P[q + c]!, P[r + c]!) - pad;
        boxes[i * 6 + c * 2 + 1] = Math.max(P[p + c]!, P[q + c]!, P[r + c]!) + pad;
      }
    });
    const tree = new Tree(boxes, (i) => this.piece(ids[i]!, false)!, false);
    tree.faces = Uint32Array.from(ids, (t) => b.F[t]!);
    return (this.wood.all = tree);
  }
}
type Flat2 = readonly [number, number];
/** 평면의 원점에서 선분까지 */
function inward(v: Flat2, w: Flat2): number {
  const e = [w[0] - v[0], w[1] - v[1]] as const;
  const l = e[0] * e[0] + e[1] * e[1];
  const k = l > 0 ? Math.min(1, Math.max(0, -(v[0] * e[0] + v[1] * e[1]) / l)) : 0;
  return Math.hypot(v[0] + k * e[0], v[1] + k * e[1]);
}
const half = (p: V3, q: V3): V3 => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2];
/** 선분 위에서 x와 가장 가까운 점 */
function nearest(p: V3, q: V3, x: V3): V3 {
  const e = sub(q, p);
  const l = dot(e, e);
  const k = l > 0 ? Math.min(1, Math.max(0, dot(sub(x, p), e) / l)) : 0;
  return [p[0] + e[0] * k, p[1] + e[1] * k, p[2] + e[2] * k];
}
/** 밀기의 상자: x · y · z */
function flatBox(p: readonly V3[], pad: number): Float64Array {
  const out = new Float64Array(6);
  for (let c = 0; c < 3; c++) {
    out[c * 2] = Math.min(p[0]![c]!, p[1]![c]!, p[2]![c]!) - pad;
    out[c * 2 + 1] = Math.max(p[0]![c]!, p[1]![c]!, p[2]![c]!) + pad;
  }
  return out;
}
/** 돌리기의 상자: 축까지의 거리 · 높이 · 각 */
function around(p: readonly V3[], pad: number): Float64Array {
  const a = p.map((x) => Math.atan2(x[1], x[0]));
  const wrap = (v: number): number => (v > Math.PI ? v - TURN : v < -Math.PI ? v + TURN : v);
  const [d1, d2, d3] = [wrap(a[1]! - a[0]!), wrap(a[2]! - a[1]!), wrap(a[0]! - a[2]!)];
  const holds = Math.abs(d1 + d2 + d3) > 3;
  let [near, far] = [holds ? 0 : Infinity, 0];
  for (let i = 0; i < 3; i++) {
    const [x, y] = [p[i]!, p[(i + 1) % 3]!];
    far = Math.max(far, Math.hypot(x[0], x[1]));
    const [e0, e1] = [y[0] - x[0], y[1] - x[1]];
    const l = e0 * e0 + e1 * e1;
    const k = l > 0 ? Math.min(1, Math.max(0, -(x[0] * e0 + x[1] * e1) / l)) : 0;
    near = Math.min(near, Math.hypot(x[0] + e0 * k, x[1] + e1 * k));
  }
  const z = [p[0]![2], p[1]![2], p[2]![2]];
  let [lo, hi] = [0, TURN];
  if (!holds && near > 2 * pad) {
    const more = (1.2 * pad) / near;
    const from = mod(a[0]! + Math.min(0, d1, d1 + d2) - more);
    [lo, hi] = [from, from + Math.max(0, d1, d1 + d2) - Math.min(0, d1, d1 + d2) + 2 * more];
  }
  return Float64Array.of(Math.max(0, near - pad), far + pad, Math.min(...z) - pad, Math.max(...z) + pad, lo, hi);
}
const flatOf = (x: Piece): Flat => (x.flat ??= flatten(x.p));
const NO_BOX = new Float64Array(6);

/** order의 lo ~ hi를 mid 앞은 key가 작은 것, 뒤는 큰 것으로 가른다(차례는 맞추지 않는다) */
function part(order: Int32Array, key: Float64Array, lo: number, hi: number, mid: number): void {
  let [a, b] = [lo, hi - 1];
  while (a < b) {
    const pivot = key[order[(a + b) >> 1]!]!;
    let [i, j] = [a, b];
    while (i <= j) {
      while (key[order[i]!]! < pivot) i++;
      while (key[order[j]!]! > pivot) j--;
      if (i > j) break;
      const t = order[i]!;
      order[i++] = order[j]!;
      order[j--] = t;
    }
    if (mid <= j) b = j;
    else if (mid >= i) a = i;
    else return;
  }
}
/** 조각들의 상자 나무(상자는 [최소, 최대]씩 셋) */
export class Tree {
  readonly box: Float64Array;
  readonly kid: Int32Array;
  readonly count: number;
  /** 줄 세운 차례 */
  private readonly order: Int32Array;
  /** all은 조각마다의 상자, get은 그 조각. sorted면 반으로 가를 때 차례까지 맞춘다(먼저 본 것이 답이 되는 꼭 같은 때에 늘 같은 면을 말하게) */
  constructor(all: Float64Array, private readonly get: (i: number) => Piece, sorted: boolean) {
    const n = (this.count = all.length / 6);
    this.box = new Float64Array(Math.max(1, 2 * n) * 6);
    this.kid = new Int32Array(Math.max(1, 2 * n) * 2);
    // 번호만 줄 세운다: 삼각형 수만 개인 고리에서는 나무를 짓는 데에 셈의 반이 들었다
    const order = (this.order = Int32Array.from({ length: n }, (_, i) => i));
    const key = new Float64Array(n);
    let used = 1;
    const build = (i: number, lo: number, hi: number): void => {
      const o = i * 6;
      // 가운데들이 가장 넓게 퍼진 쪽으로(각은 반지름만큼의 길이로)
      let [axis, wide] = [0, -1];
      for (let c = 0; c < 6; c += 2) {
        let [least, most, a, z] = [Infinity, -Infinity, Infinity, -Infinity];
        for (let j = lo; j < hi; j++) {
          const at = order[j]! * 6 + c;
          const p = all[at]!;
          const q = all[at + 1]!;
          if (p < least) least = p;
          if (q > most) most = q;
          if (p + q < a) a = p + q;
          if (p + q > z) z = p + q;
        }
        this.box[o + c] = least;
        this.box[o + c + 1] = most;
        if (z - a > wide) [axis, wide] = [c, z - a];
      }
      if (hi - lo <= 2) {
        [this.kid[i * 2], this.kid[i * 2 + 1]] = [~lo, hi];
        return;
      }
      for (let j = lo; j < hi; j++) key[order[j]!] = all[order[j]! * 6 + axis]! + all[order[j]! * 6 + axis + 1]!;
      const mid = (lo + hi) >> 1;
      if (sorted) order.subarray(lo, hi).sort((p, q) => key[p]! - key[q]!);
      else part(order, key, lo, hi, mid);
      const k = used;
      used += 2;
      [this.kid[i * 2], this.kid[i * 2 + 1]] = [k, 0];
      build(k, lo, mid);
      build(k + 1, mid, hi);
    };
    if (n) build(0, 0, n);
  }
  /** 조각마다의 면(틈을 재는 나무에만) */
  faces: Uint32Array | null = null;
  /** 마디마다: 거기 든 조각의 면이 모두 ok인지 */
  all(ok: Uint8Array): Uint8Array {
    const out = new Uint8Array(this.kid.length / 2);
    // 아래 마디의 번호가 늘 더 크다
    for (let i = out.length - 1; i >= 0; i--) {
      const [k, hi] = [this.kid[i * 2]!, this.kid[i * 2 + 1]!];
      if (k > 0) out[i] = out[k]! & out[k + 1]!;
      else if (k < 0) {
        out[i] = 1;
        for (let n = ~k; n < hi; n++) if (!ok[this.faces![this.order[n]!]!]) out[i] = 0;
      }
    }
    return out;
  }
  /** 줄 세운 차례로 i번째 조각 */
  at(i: number): Piece {
    return this.get(this.order[i]!);
  }
  private readonly around: (Flat | undefined)[] = [];
  /** 마디 i를 두른 공(xyz의 나무에서만. 처음 쓸 때 만든다) */
  ball(i: number): Flat {
    const b = this.box;
    const o = i * 6;
    const [x, y, z] = [b[o + 1]! - b[o]!, b[o + 3]! - b[o + 2]!, b[o + 5]! - b[o + 4]!];
    return (this.around[i] ??= ballFlat(b[o]! + x / 2, b[o + 2]! + y / 2, b[o + 4]! + z / 2, Math.hypot(x, y, z) / 2));
  }
}

// ───────────────────────── 처음 닿는 때 ─────────────────────────

/** 상자 a가 움직여 상자 b에 닿을 수 있는 가장 이른 때(만나지 않으면 Infinity) */
function soonest(turn: boolean, a: Float64Array, i: number, b: Float64Array, j: number): number {
  if (a[i]! > b[j + 1]! || a[i + 1]! < b[j]! || a[i + 2]! > b[j + 3]! || a[i + 3]! < b[j + 2]!) return Infinity;
  let lo = b[j + 4]! - a[i + 5]!;
  let hi = b[j + 5]! - a[i + 4]!;
  if (!turn) return hi < 0 ? Infinity : Math.max(0, lo);
  if (hi - lo >= TURN) return 0;
  const k = Math.floor(hi / TURN) * TURN;
  lo -= k;
  hi -= k;
  return Math.max(0, lo);
}
interface Contact {
  /** 줄인 것이 닿는 때와, 줄인 만큼을 되돌린 때 */
  s: number;
  real: number;
  x: V3;
  a: Piece;
  b: Piece;
}
/** 점 x가 삼각형 p 안인지(법선 n으로 본다) */
function holds(p: readonly V3[], n: V3, x: V3): boolean {
  for (let i = 0; i < 3; i++) {
    const [a, b] = [p[i]!, p[i === 2 ? 0 : i + 1]!];
    const [e0, e1, e2] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const [w0, w1, w2] = [x[0] - a[0], x[1] - a[1], x[2] - a[2]];
    const v = (e1 * w2 - e2 * w1) * n[0] + (e2 * w0 - e0 * w2) * n[1] + (e0 * w1 - e1 * w0) * n[2];
    if (v < -1e-9 * (e0 * e0 + e1 * e1 + e2 * e2 + 1e-9)) return false;
  }
  return true;
}
/** 삼각형 p에서 x의 무게중심 좌표로 l을 섞는다 */
export function blend(p: readonly V3[], n: V3, x: V3, l: readonly V3[]): V3 {
  const w = [0, 1, 2].map((i) => dot(cross(sub(p[(i + 2) % 3]!, p[(i + 1) % 3]!), sub(x, p[(i + 1) % 3]!)), n));
  const t = w[0]! + w[1]! + w[2]! || 1;
  return [0, 1, 2].map((c) => (l[0]![c]! * w[0]! + l[1]![c]! * w[1]! + l[2]![c]! * w[2]!) / t) as V3;
}
/** 줄인 꼭짓점들과 줄인 만큼 */
export const shrunk = (x: Piece, tol: number): { p: V3[]; d: V3[] } => {
  const d = x.u!.map((u, i): V3 => (x.w ? [u[0] * tol + x.w[i]![0], u[1] * tol + x.w[i]![1], u[2] * tol + x.w[i]![2]] : [u[0] * tol, u[1] * tol, u[2] * tol]));
  return { p: x.p.map((p, i): V3 => [p[0] + d[i]![0], p[1] + d[i]![1], p[2] + d[i]![2]]), d };
};

/** 줄인 조각의 셈에 쓰는 수. 가만히 있는 쪽(tol 0)은 식이 없는 면의 현만큼만 줄인다 */
export const thinOf = (x: Piece, tol: number): Flat => (x.thin?.tol === tol ? x.thin.flat : (x.thin = { tol, flat: tol || x.w ? flatten(shrunk(x, tol).p) : flatOf(x) }).flat);

/** 움직이는 조각 a가 b에 처음 닿는 때(best보다 이를 때만) */
function meet(A: Part, B: Part, a: Piece, b: Piece, turn: boolean, tol: number, best: number, floor: number): Contact | null {
  const { p: P, d: dP } = shrunk(a, tol);
  // 가만히 있는 쪽은 식이 없는 면의 현만큼만 줄인다
  const { p: Q, d: dQ } = b.w ? shrunk(b, 0) : { p: b.p as V3[], d: null };
  let out: Contact | null = null;
  const take = (s: number, x: V3, m0: V3 | null, dA: V3, dB: V3 | null): void => {
    if (!(s < best) || s < floor) return;
    const v = speed(turn, x);
    const back = moved(turn, x, -s);
    // 앞을 보는 데가 뒤를 보는 데에 들어가는 것만
    const nA = A.normal(a.f, a.n, back);
    const turned = turn ? spin(nA, s) : nA;
    const nB = B.normal(b.f, b.n, x);
    const fast = len(v);
    if (!(dot(turned, v) > 1e-9 * fast) || !(dot(nB, v) < -1e-9 * fast)) return;
    const m = m0 ? (dot(m0, v) > 0 ? scale(m0, -1) : m0) : nB;
    // 줄이지 않은 것이 더 늦게 닿을 수는 없다: 스치는 데에서는 접선이 거의 나란해 거꾸로 나오기도 한다(621차)
    const deep = Math.max(0, dot(m, sub(turn ? spin(dA, s) : dA, dB ?? [0, 0, 0])));
    const rate = -dot(m, v);
    best = s;
    out = { s, real: Math.max(0, s - (rate > 1e-9 * fast ? deep / rate : 0)), x, a, b };
  };
  const [nA, nB] = [a.n, b.n];
  for (let i = 0; i < 3; i++) {
    // 움직이는 꼭짓점이 가만히 있는 면에
    const p = P[i]!;
    let s = NaN;
    if (!turn) s = nB[2] < -1e-12 ? dot(nB, sub(Q[0]!, p)) / nB[2] : NaN;
    else {
      const r = Math.hypot(nB[0], nB[1]) * Math.hypot(p[0], p[1]);
      const k = dot(nB, Q[0]!) - nB[2] * p[2];
      if (r > 0 && Math.abs(k) <= r) s = mod(Math.atan2(nB[1], nB[0]) - Math.atan2(p[1], p[0]) + Math.acos(k / r));
    }
    if (s >= 0 && s < best) {
      const x = moved(turn, p, s);
      if (holds(Q, nB, x) && B.on(b.f, x)) take(s, x, B.normal(b.f, nB, x), dP[i]!, dQ && blend(Q, nB, x, dQ));
    }
    // 움직이는 면이 가만히 있는 꼭짓점에
    const q = Q[i]!;
    s = NaN;
    if (!turn) s = nA[2] > 1e-12 ? dot(nA, sub(q, P[0]!)) / nA[2] : NaN;
    else {
      const r = Math.hypot(nA[0], nA[1]) * Math.hypot(q[0], q[1]);
      const k = dot(nA, P[0]!) - nA[2] * q[2];
      if (r > 0 && Math.abs(k) <= r) s = mod(Math.atan2(q[1], q[0]) - Math.atan2(nA[1], nA[0]) + Math.acos(k / r));
    }
    if (s >= 0 && s < best) {
      const y = moved(turn, q, -s);
      if (holds(P, nA, y) && A.on(a.f, y)) {
        const n = A.normal(a.f, nA, y);
        take(s, q, scale(turn ? spin(n, s) : n, -1), blend(P, nA, y, dP), dQ && dQ[i]!);
      }
    }
  }
  // 두 모서리: (u, v)에서 엇갈리는 자리
  for (let i = 0; i < 3; i++) {
    // 평평한 면을 나눈 금은 모서리가 아니다
    if (a.e[i] === -1 && A.flat[a.f]) continue;
    const [p, p1] = [P[i]!, P[(i + 1) % 3]!];
    const e = sub(p1, p);
    for (let j = 0; j < 3; j++) {
      if (b.e[j] === -1 && B.flat[b.f]) continue;
      const [q, q1] = [Q[j]!, Q[(j + 1) % 3]!];
      const g = sub(q1, q);
      const at = (k: number, l: number): void => {
        if (!(k >= 0 && k <= 1 && l >= 0 && l <= 1)) return;
        const x: V3 = [q[0] + g[0] * l, q[1] + g[1] * l, q[2] + g[2] * l];
        const y: V3 = [p[0] + e[0] * k, p[1] + e[1] * k, p[2] + e[2] * k];
        const s = turn ? mod(Math.atan2(x[1], x[0]) - Math.atan2(y[1], y[0])) : x[2] - y[2];
        if (!(s >= 0 && s < best)) return;
        const m = cross(turn ? spin(e, s) : e, g);
        const l1 = len(m);
        if (!(l1 > 1e-7 * len(e) * len(g))) return;
        const mix = (d: readonly V3[], c: number, i0: number): V3 => [0, 1, 2].map((z) => d[i0]![z]! * (1 - c) + d[(i0 + 1) % 3]![z]! * c) as V3;
        take(s, x, scale(m, 1 / l1), mix(dP, k, i), dQ && mix(dQ, l, j));
      };
      if (!turn) {
        const det = e[0] * g[1] - e[1] * g[0];
        if (Math.abs(det) <= 1e-12 * (Math.abs(e[0]) + Math.abs(e[1])) * (Math.abs(g[0]) + Math.abs(g[1]))) continue;
        const [w0, w1] = [q[0] - p[0], q[1] - p[1]];
        at((w0 * g[1] - w1 * g[0]) / det, (w0 * e[1] - w1 * e[0]) / det);
        continue;
      }
      // 높이가 같고 축까지의 거리가 같은 자리: 한 변수를 높이로 지우면 이차식이다
      const swap = Math.abs(e[2]) > Math.abs(g[2]);
      const [a0, a1, b0, b1] = swap ? [q, g, p, e] : [p, e, q, g];
      if (!(Math.abs(b1[2]) > 1e-12 * len(b1))) continue;
      const c0 = (a0[2] - b0[2]) / b1[2];
      const c1 = a1[2] / b1[2];
      const xy = (x: V3, y: V3): number => x[0] * y[0] + x[1] * y[1];
      const h2 = xy(a1, a1) - c1 * c1 * xy(b1, b1);
      const h1 = xy(a0, a1) - c1 * (xy(b0, b1) + c0 * xy(b1, b1));
      const h0 = xy(a0, a0) - xy(b0, b0) - 2 * c0 * xy(b0, b1) - c0 * c0 * xy(b1, b1);
      const roots: number[] = [];
      if (Math.abs(h2) < 1e-14 * (xy(a1, a1) + xy(b1, b1))) {
        if (h1) roots.push(-h0 / (2 * h1));
      } else {
        const disc = h1 * h1 - h2 * h0;
        if (disc < 0) continue;
        const r = -(h1 + Math.sign(h1 || 1) * Math.sqrt(disc));
        roots.push(r / h2);
        if (r) roots.push(h0 / r);
      }
      for (const k of roots) {
        const l = c0 + c1 * k;
        if (swap) at(l, k);
        else at(k, l);
      }
    }
  }
  return out;
}

/** 움직이는 A가 B에 처음 닿는 때. top보다 이른 것만, floor보다 이른 것은 보지 않는다 */
function firstMeet(A: Part, B: Part, turn: boolean, tol: number, top: number, floor = 0): Contact | null {
  const eps = tol * FINE;
  let best = top;
  let out: Contact | null = null;
  const pair = (a: Piece, b: Piece): void => {
    if (!a.front || !b.back || !(soonest(turn, a.box, 0, b.box, 0) < best)) return;
    const [x, y] = [a.dev > eps ? a.dev : 0, b.dev > eps ? b.dev : 0];
    if (!x && !y) {
      const c = meet(A, B, a, b, turn, tol, best, floor);
      if (c) [out, best] = [c, c.s];
      return;
    }
    // 닿는 것은 줄인 조각끼리다. 굽은 조각은 거기서 벌어진 만큼 더 다가온다. 그래도 닿을 수 없으면 나누지 않는다
    if (!comes(turn, a, b, tol, floor, best, BULGE * (a.dev + b.dev) + 1e-7)) return;
    if (x >= y) {
      const [p, q] = A.halves(a);
      const first = soonest(turn, p.box, 0, b.box, 0) <= soonest(turn, q.box, 0, b.box, 0);
      pair(first ? p : q, b);
      pair(first ? q : p, b);
    } else {
      const [p, q] = B.halves(b);
      const first = soonest(turn, a.box, 0, p.box, 0) <= soonest(turn, a.box, 0, q.box, 0);
      pair(a, first ? p : q);
      pair(a, first ? q : p);
    }
  };
  const [ta, tb] = [A.facing('front'), B.facing('back')];
  if (!ta.count || !tb.count) return null;
  const lead = Array.from({ length: ta.count }, (_, i) => ta.at(i)).map((x) => ({ x, s: soonest(turn, x.box, 0, tb.box, 0) })).filter((x) => x.s < best).sort((p, q) => p.s - q.s);
  const stack: number[] = [];
  for (const { x, s } of lead) {
    if (s >= best) break;
    stack.push(0, s);
    while (stack.length) {
      const [t, i] = [stack.pop()!, stack.pop()!];
      if (!(t < best)) continue;
      const k = tb.kid[i * 2]!;
      if (k < 0) {
        for (let j = ~k; j < tb.kid[i * 2 + 1]!; j++) pair(x, tb.at(j));
        continue;
      }
      const [p, q] = [soonest(turn, x.box, 0, tb.box, k * 6), soonest(turn, x.box, 0, tb.box, k * 6 + 6)];
      if (p <= q) {
        if (q < best) stack.push(k + 1, q);
        if (p < best) stack.push(k, p);
      } else {
        if (p < best) stack.push(k, p);
        if (q < best) stack.push(k + 1, q);
      }
    }
  }
  return out;
}

// ───────────────────────── 틈 ─────────────────────────

/** 마지막으로 잰 가장 가까운 두 점 */
const last = (): { p: V3; q: V3 } => ({ p: [spot[0]!, spot[1]!, spot[2]!], q: [spot[3]!, spot[4]!, spot[5]!] });
/**
 * from ~ end를 움직이는 동안 두 조각이 aim()보다 가까울 수 있는 때를 훑는다(room보다 멀면 보지 않는다). see가 참을 내면 그치고 참. 끝까지 보면 거짓이고, 그때 더 가까운 때는 없다.
 * 가까울 수 있는 때를 식으로 먼저 좁힌다. 밀기는 거리가 볼록해 두 접선이 만나는 데로, 돌리기는 한 번 볼 때마다 그 둘레에서 더 가까울 수 없는 각을 덜어 내며 좁힌다
 */
function scan(turn: boolean, a: Flat, b: Flat, from: number, end: number, room: number, aim: () => number, see: (d: number, s: number) => boolean): boolean {
  const n = windows(turn, a, b, from, end, room);
  if (!n) return false;
  if (!turn) {
    let [lo, hi] = [span[0]!, span[1]!];
    // 두 끝에서 그은 접선(거리와 기울기)보다 아래로는 내려가지 않는다
    let [left, right]: ([number, number] | null)[] = [null, null];
    let s = (lo + hi) / 2;
    for (let i = 0; i < 60 && lo <= hi; i++) {
      const d = between(turn, a, b, s);
      const rise = spot[2]! - spot[5]!;
      if (see(d, s)) return true;
      if (Math.abs(rise) < 1e-9 || !(d > 0)) break;
      if (rise > 0) [hi, right] = [s, [d, rise / d]];
      else [lo, left] = [s, [d, rise / d]];
      if (hi - lo < 1e-7) break;
      let low = -Infinity;
      if (left && right) {
        s = lo + (right[0] - left[0] - right[1] * (hi - lo)) / (left[1] - right[1]);
        low = left[0] + left[1] * (s - lo);
        s = Math.min(hi - 0.02 * (hi - lo), Math.max(lo + 0.02 * (hi - lo), s));
      } else {
        low = right ? right[0] - right[1] * (hi - lo) : left![0] + left![1] * (hi - lo);
        s = (lo + hi) / 2;
      }
      if (low >= aim()) break;
    }
    return false;
  }
  const fast = Math.max(Math.hypot(a[0]!, a[1]!), Math.hypot(a[3]!, a[4]!), Math.hypot(a[6]!, a[7]!));
  // 가장 가까운 두 점을 잇는 쪽(u)으로 두 조각은 d만큼 갈라져 있다. t만큼 돌면 그 쪽으로 적어도 (꼭짓점들의 빠르기 가운데 가장 작은 것) × t − r·t²/2 만큼 움직인다
  const list: number[] = Array.from(span.subarray(0, n * 2));
  while (list.length) {
    const [q, p] = [list.pop()!, list.pop()!];
    const s = (p + q) / 2;
    const d = between(turn, a, b, s);
    const [ux, uy] = [(spot[0]! - spot[3]!) / d, (spot[1]! - spot[4]!) / d];
    if (see(d, s)) return true;
    // 닿았으면 더 가까운 때는 없다
    if (!(d > 0)) return false;
    const room0 = d - aim();
    if (!(room0 > 0)) {
      if (q - p > 1e-9) list.push(p, s, s, q);
      continue;
    }
    const [c, k] = [Math.cos(s), Math.sin(s)];
    let [least, most] = [Infinity, -Infinity];
    for (let i = 0; i < 9; i += 3) {
      const v = uy * (c * a[i]! - k * a[i + 1]!) - ux * (k * a[i]! + c * a[i + 1]!);
      least = Math.min(least, v);
      most = Math.max(most, v);
    }
    const free = (v: number): number => (v + Math.sqrt(v * v + 2 * fast * room0)) / fast;
    const [back, on] = [s - free(-most), s + free(least)];
    if (back > p + 1e-9) list.push(p, back);
    if (on < q - 1e-9) list.push(on, q);
  }
  return false;
}
/** from ~ end를 움직이는 동안 줄인 두 조각이 aim보다 가까워질 수 있는지. 몇 번 보아 가리지 못하면(aim과 거의 같은 틈으로 스친다) 그럴 수 있다고 한다: 더 나눠 보는 쪽이 싸다 */
const comes = (turn: boolean, a: Piece, b: Piece, tol: number, from: number, end: number, aim: number): boolean => {
  let looks = 12;
  return scan(turn, thinOf(a, tol), thinOf(b, 0), from, end, aim, () => aim, (d) => d < aim || !--looks);
};

interface Close {
  d: number;
  p: V3;
  q: V3;
  a: Piece;
  b: Piece;
  /** 그때 */
  s: number;
}
/** 아직 보지 않은 짝: 나무의 마디 둘이나 조각 둘, 그리고 그보다 가까울 수 없는 거리 */
interface Pending {
  g: number;
  i: number;
  j: number;
  two: readonly [Piece, Piece] | null;
}
/** 거리가 작은 것부터 꺼내는 더미 */
class Heap {
  private readonly list: Pending[] = [];
  push(x: Pending): void {
    const l = this.list;
    let i = l.push(x) - 1;
    for (let up = (i - 1) >> 1; i > 0 && l[up]!.g > x.g; up = (i - 1) >> 1) {
      l[i] = l[up]!;
      i = up;
    }
    l[i] = x;
  }
  pop(): Pending | undefined {
    const l = this.list;
    const out = l[0];
    const x = l.pop();
    if (!x || !l.length) return out;
    let i = 0;
    for (let k = 1; k < l.length; k = 2 * i + 1) {
      if (k + 1 < l.length && l[k + 1]!.g < l[k]!.g) k++;
      if (l[k]!.g >= x.g) break;
      l[i] = l[k]!;
      i = k;
    }
    l[i] = x;
    return out;
  }
}
/** 구멍에 든 기둥 하나: 그 구멍 밖의 면과 그 기둥 안의 면은 움직이는 동안 least보다 가까울 수 없다. start는 처음 자리의 틈, best는 실제로 그만큼 가까워지는 자리(모르면 null) */
interface Sleeve {
  a: Uint8Array;
  b: Uint8Array;
  least: number;
  start: number | null;
  best: Close | null;
}
/**
 * 축과 나란한 구멍에 든 축과 나란한 기둥들(617차). 구멍의 벽과 기둥은 온 길이가 한꺼번에 가까워져, 삼각형으로는 둘레와 길이를 모두 나눠 봐야 더 가까운 데가 없다는 것을 안다. 두 원의 식으로 바로 안다:
 * 틈 = 두 반지름의 차 − 두 가운데 사이. 가운데 사이가 가장 먼 때도 식으로 나온다
 */
function sleeves(A: Part, B: Part, turn: boolean, from: number, end: number): Sleeve[] {
  return A.uprights().flatMap((x) => B.uprights().flatMap((y): Sleeve[] => {
    const wide = x.hole ? x.r - y.r : y.r - x.r;
    const [h, k] = [Math.hypot(x.x, x.y), Math.hypot(y.x, y.y)];
    if (x.hole === y.hole || !(wide > 0) || Math.abs(h - k) >= wide) return [];
    /** s만큼 움직였을 때 두 가운데의 차 */
    const apart = (s: number): V3 => { const c = moved(turn, [x.x, x.y, 0], s); return [c[0] - y.x, c[1] - y.y, 0]; };
    let far = len(apart(from)) >= len(apart(end)) ? from : end;
    if (turn && h * k > 0) {
      const half = from + mod(Math.atan2(y.y, y.x) + Math.PI - Math.atan2(x.y, x.x) - from);
      if (half <= end) far = half;
    }
    const least = wide - len(apart(far));
    if (!(least > 0)) return [];
    /** 그때 가장 가까운 두 점(두 가운데가 겹치면 아무 쪽이나) */
    const spots = (s: number): Close | null => {
      const e = apart(s);
      const l = len(e);
      const up = turn ? 0 : s;
      const [lo, hi] = [Math.max(x.lo + up, y.lo), Math.min(x.hi + up, y.hi)];
      if (!(hi > lo)) return null;
      const c = moved(turn, [x.x, x.y, 0], s);
      for (const t of l > 1e-9 ? [Math.atan2(e[1], e[0]) + (x.hole ? Math.PI : 0)] : [0.4, 1.97, 3.54, 5.11]) for (const w of [0.5, 0.23, 0.81]) {
        const [p, q] = [[c[0] + x.r * Math.cos(t), c[1] + x.r * Math.sin(t), lo + w * (hi - lo)] as V3, [y.x + y.r * Math.cos(t), y.y + y.r * Math.sin(t), lo + w * (hi - lo)] as V3];
        const [a, b] = [A.bit(x.faces, moved(turn, p, -s)), B.bit(y.faces, q)];
        if (a && b) return { d: wide - l, p, q, a, b, s };
      }
      return null;
    };
    return [{ a: A.sideOf(x), b: B.sideOf(y), least, start: spots(from)?.d ?? null, best: spots(far) }];
  }));
}
/**
 * from ~ end를 움직이는 동안 A와 B가 가장 가까워지는 자리와 때(top보다 가까울 때만). 때를 나눠 보지 않는다. 답보다 near만큼도 가까울 수 없는 것은 보지 않는다.
 * 둥근 면은 eps까지 다가가 본다. all이면 움직여도 제자리인 면끼리도. any면 top보다 가까운 것을 하나 찾는 대로 끝낸다
 *
 * 더 가까울 수 있는 짝부터 꺼내 나눈다: 답보다 멀 수밖에 없는 마디는 펼치지 않는다. 마디와 조각 사이는 두른 공의 가운데에서 그 조각까지의 거리로 본다. 삼각형 수만 개인 고리와 부품만큼 긴 조각 사이에서도 그 둘레만 본다
 */
function closest(A: Part, B: Part, turn: boolean, from: number, end: number, top: number, { eps, near, all = false, any = false }: { eps: (best: number) => number; near: (best: number) => number; all?: boolean; any?: boolean }): Close | null {
  let best = top;
  let out: Close | null = null;
  // 나누지 않은 조각으로 잰 거리에 벌어진 만큼을 더한 것보다 참값이 클 수 없다: 끝까지 나눠 보기 전에도 먼 것을 버린다
  let cap = top;
  const known = all || any ? [] : sleeves(A, B, turn, from, end);
  for (const x of known) {
    // 처음 자리의 틈보다 다가오지 않는 것은 답이 아니다
    if (x.start !== null) best = Math.min(best, x.start - NEAR);
    if (x.best && x.best.d < best) [best, out] = [x.best.d, x.best];
  }
  // 터진 데가 가장 가까울 쪽에 있으면 식으로는 처음 틈을 모른다: 온 벽이 거의 같은 거리라 재어 두지 않으면 하나도 버리지 못한다
  if (known.some((x) => x.start === null)) {
    const now = closest(A, B, turn, from, from, Infinity, { eps: () => 1e-4, near: () => 1e-3, all: true });
    if (now && now.d + 3e-4 - NEAR < best) [best, out] = [now.d + 3e-4 - NEAR, null];
  }
  /** 이보다 가까울 수 없는 것은 보지 않는다. 식의 틈은 정확해 삼각형으로 어림한 cap과는 견주지 않고 이것과 견준다 */
  const limit = (): number => (best < Infinity ? best - near(best) : best);
  const aim = (): number => Math.min(limit(), cap);
  const heap = new Heap();
  /** 움직이는 동안 두 것 사이의 거리가 이보다 작을 수 없다(room 안으로 오지 않으면 Infinity). seen은 실제로 잰 가장 작은 것 */
  let seen: { d: number; s: number; p: V3; q: V3 } | null = null;
  const least = (a: Flat, b: Flat, room: number): number => {
    let m = Infinity;
    seen = null;
    const low = (): number => Math.min(room, m - Math.max(1e-6, 5e-4 * m));
    scan(turn, a, b, from, end, room, low, (d, s) => {
      if (d < m) [m, seen] = [d, { d, s, ...last() }];
      return !(d > 0);
    });
    return m < Infinity ? Math.max(0, low()) : m;
  };
  const weigh = (a: Piece, b: Piece): void => {
    if (a.gone || b.gone || (!all && A.still[a.f] && B.still[b.f])) return;
    for (const x of known) if (x.a[a.f] && x.b[b.f] && x.least >= limit()) return;
    const fine = eps(best);
    const [p, q] = [flatOf(a), flatOf(b)];
    if (a.dev <= fine && b.dev <= fine) {
      scan(turn, p, q, from, end, aim(), aim, (d, s) => {
        if (d < best) [best, out] = [d, { d, ...last(), a, b, s }];
        return any && !!out;
      });
      return;
    }
    // 굽은 조각은 벌어진 만큼 더 가까울 수 있다. 그래도 답보다 가까울 수 없으면 나누지 않는다
    const more = BULGE * (a.dev + b.dev);
    const g = least(p, q, aim() + more) - more;
    if (!seen) return;
    const { d } = seen as { d: number };
    cap = Math.min(cap, d + more + 1e-6);
    if (any && d + more < top) out = { ...(seen as Omit<Close, 'a' | 'b'>), a, b };
    else if (g < aim()) heap.push({ g, i: 0, j: 0, two: [a, b] });
  };
  const [ta, tb] = [A.whole(), B.whole()];
  if (!ta.count || !tb.count) return null;
  const each = (t: Tree, k: number, go: (x: Piece) => void): void => {
    for (let n = ~t.kid[k * 2]!; n < t.kid[k * 2 + 1]!; n++) go(t.at(n));
  };
  /** 잎 k의 조각들이 상대 마디의 공(ball)에 이보다 가까울 수 없다. 잎이 아니면 -Infinity */
  const leaf = (t: Tree, k: number, ball: Flat): number => {
    if (t.kid[k * 2]! >= 0) return -Infinity;
    let m = Infinity;
    each(t, k, (x) => {
      const own = wideOf(ball) + BULGE * x.dev;
      m = Math.min(m, (t === ta ? least(flatOf(x), ball, aim() + own) : least(ball, flatOf(x), aim() + own)) - own);
    });
    return m;
  };
  /** 통째로 볼 것이 없는 마디들: 움직여도 제자리인 면끼리와, 식으로 틈을 아는 구멍과 기둥의 면끼리 */
  const idle = [...(all ? [] : [{ a: ta.all(A.still), b: tb.all(B.still), least: Infinity }]), ...known.map((x) => ({ a: ta.all(x.a), b: tb.all(x.b), least: x.least }))];
  /** 마디 둘이 이보다 가까울 수 없다 */
  const floor = (i: number, j: number): number => {
    for (const x of idle) if (x.a[i] && x.b[j] && x.least >= limit()) return Infinity;
    const [p, q] = [ta.ball(i), tb.ball(j)];
    const g = nearing(turn, p, q, from, end);
    if (!(g < aim())) return g;
    const m = leaf(tb, j, p);
    return m < aim() ? Math.max(g, m, leaf(ta, i, q)) : m;
  };
  heap.push({ g: nearing(turn, ta.ball(0), tb.ball(0), from, end), i: 0, j: 0, two: null });
  for (let x = heap.pop(); x && x.g < aim() && !(any && out); x = heap.pop()) {
    const { i, j, two } = x;
    if (two) {
      const [a, b] = two;
      const fine = eps(best);
      if ((a.dev > fine ? a.dev : 0) >= (b.dev > fine ? b.dev : 0)) for (const h of A.halves(a)) weigh(h, b);
      else for (const h of B.halves(b)) weigh(a, h);
      continue;
    }
    const [ka, kb] = [ta.kid[i * 2]!, tb.kid[j * 2]!];
    if (ka < 0 && kb < 0) {
      each(ta, i, (a) => each(tb, j, (b) => weigh(a, b)));
      continue;
    }
    // 두른 공이 큰 쪽을 나눈다
    const left = kb < 0 || (ka >= 0 && wideOf(ta.ball(i)) >= wideOf(tb.ball(j)));
    for (const k of [0, 1]) {
      const [p, q] = left ? [ka + k, j] : [i, kb + k];
      const g = floor(p, q);
      if (g < aim()) heap.push({ g, i: p, j: q, two: null });
    }
  }
  return out;
}
/** 움직이는 동안의 틈을 어디까지 좁힐지 */
const WAY = { near: (best: number): number => Math.max(NEAR, SHARE * best), eps: (best: number): number => (best < Infinity ? Math.max(ROUND, Math.max(NEAR, SHARE * best) / 8) : ROUND) };
/** s만큼 움직인 자리에서 top보다 가까운 데가 있는지 */
const isNear = (A: Part, B: Part, turn: boolean, s: number, top: number, eps: number): boolean => !!closest(A, B, turn, s, s, top, { eps: () => eps, near: () => 0, all: true, any: true });

// ───────────────────────── 모두 ─────────────────────────

/** 움직임의 틀: z가 도는 축이나 미는 쪽 */
function frame(a: V3): [V3, V3, V3] {
  const z = normalize(a);
  const x = normalize(cross(Math.abs(z[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0], z));
  return [x, cross(z, x), z];
}
/** 바디를 둘러싼 상자(움직임의 틀에서): 축까지의 거리 · 높이(돌리기)나 xyz */
interface Hull {
  lo: V3;
  hi: V3;
  /** 축까지의 거리의 가장 작은 것과 큰 것 */
  r: [number, number];
}
function hullOf(b: Body, E: readonly [V3, V3, V3], o: V3): Hull {
  const [lo, hi]: V3[] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  const at = sub(b.o, o);
  // 둥근 면은 화면의 꼭짓점보다 현만큼 더 나온다
  const pad = 2 * b.sag.reduce((m, v) => Math.max(m, v), 0);
  let far = 0;
  for (let i = 0; i < b.X.length; i += 3) {
    const w: V3 = [b.X[i]! + at[0], b.X[i + 1]! + at[1], b.X[i + 2]! + at[2]];
    const v = [dot(E[0], w), dot(E[1], w), dot(E[2], w)];
    for (let c = 0; c < 3; c++) {
      if (v[c]! < lo![c]!) lo![c] = v[c]!;
      if (v[c]! > hi![c]!) hi![c] = v[c]!;
    }
    far = Math.max(far, v[0]! * v[0]! + v[1]! * v[1]!);
  }
  for (let c = 0; c < 3; c++) [lo![c], hi![c]] = [lo![c]! - pad, hi![c]! + pad];
  const near = Math.hypot(Math.max(0, lo![0], -hi![0]), Math.max(0, lo![1], -hi![1]));
  return { lo: lo!, hi: hi!, r: [near, Math.sqrt(far) + pad] };
}
/** 0 ~ s까지 움직이는 동안 두 상자 사이가 이보다 가까울 수 없다 */
function floorOf(turn: boolean, a: Hull, b: Hull, s: number): number {
  const z = Math.max(0, b.lo[2] - a.hi[2] - (turn ? 0 : s), a.lo[2] - b.hi[2]);
  if (turn) return Math.hypot(z, Math.max(0, b.r[0] - a.r[1], a.r[0] - b.r[1]));
  return Math.hypot(z, Math.max(0, b.lo[0] - a.hi[0], a.lo[0] - b.hi[0]), Math.max(0, b.lo[1] - a.hi[1], a.lo[1] - b.hi[1]));
}

export interface MotionAsk {
  shapes: readonly MotionShape[];
  /** 앞의 몇 개가 움직이는 것인지 */
  moving: number;
  /** 장면 단위 → mm */
  mm: number;
  motion: Motion;
  /** 뒤쪽 끝(0이거나 음수)과 앞쪽 끝. 라디안이나 장면 단위 */
  from: number;
  to: number;
  /** 도는 축에서 이만큼(mm)까지 비켜 있는 원기둥도 그 축의 것(틈이 있는 핀과 구멍) */
  give?: number;
  /** 걸리는 데만(가장 가까운 틈은 찾지 않는다) */
  only?: true;
}
/** 간섭 검사가 읽는 꼴로 */
export const solidOf = (s: MotionShape, id: string, matrix: readonly number[] | undefined = s.matrix): InterferenceMesh => ({
  id, positions: s.positions, ...(s.indices ? { indices: s.indices } : {}), ...(matrix ? { matrix } : {}), ...(s.origin ? { origin: s.origin } : {}), closed: !!s.closed,
  faces: { triStart: s.triStart, kinds: s.kinds, params: s.params, names: s.faceNames, ...(s.like ? { like: s.like } : {}) } as InterferenceMesh['faces'],
});
/**
 * 겹쳤다고 나온 두 바디가 TOL만큼 줄여도 겹치는지(621차). 꼭 맞닿은 둥근 면과 평면은 좌표의 반올림만으로도 겹쳤다고 나온다. 그것을 처음부터 겹쳐 있던 짝으로 치면, 거기로 파고드는 쪽을 걸리지 않는다고 하게 된다
 */
export function bites(A: Part, B: Part, tol: number): boolean {
  const met = findInterference([A.less('a', tol), B.less('b', 0)]).pairs[0];
  return !!met && !met.snug;
}
/** s만큼 움직인 자세에서 겹친 짝들(간섭 검사와 같은 눈). s는 라디안이나 장면 단위 */
export function overlapsAt({ shapes, motion }: MotionAsk, s: number, pairs: readonly [number, number][]): [number, number][] {
  const T = poseMatrix(motion, s);
  return pairs.filter(([a, b]) => {
    const m = shapes[a]!.matrix;
    const put = m ? Array.from({ length: 16 }, (_, i) => [0, 1, 2, 3].reduce((q, k) => q + T[(i % 4) + k * 4]! * m[k + (i >> 2) * 4]!, 0)) : T;
    const met = findInterference([solidOf(shapes[a]!, 'a', put), solidOf(shapes[b]!, 'b')]).pairs[0];
    return !!met && !met.snug;
  });
}
/** 움직여 본다. 길이와 자리는 장면 단위로 돌려준다. onHits는 걸리는 데를 모두 찾고 틈을 찾기 전의 답(near가 모두 null) */
export function sweep(ask: MotionAsk, onStep?: (done: number, total: number) => void, onHits?: (answer: MotionAnswer) => void): MotionAnswer {
  const { shapes, moving, mm, motion } = ask;
  const turn = motion.kind === 'turn';
  const unit = turn ? 1 : mm;
  const o = scale(motion.o, mm);
  const bodies = shapes.map((s) => bodyOf(s, mm, false));
  const NONE: Hull = { lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity], r: [Infinity, 0] };
  const mov = Array.from({ length: moving }, (_, i) => i);
  const rest = Array.from({ length: shapes.length - moving }, (_, i) => i + moving);
  const ends = [ask.to * unit, -ask.from * unit];
  const sides = ends.filter((s) => s > 0).length;
  const total = Math.max(1, mov.length * rest.length * (2 * sides + 1));
  let done = 0;
  const step = (): void => onStep?.(++done, total);

  // 처음부터 겹쳐 있던 짝과 맞닿아 있던 짝
  const E0 = frame(motion.a);
  const hulls = bodies.map((b) => (b ? hullOf(b, E0, o) : NONE));
  const size = hulls.reduce((m, h) => Math.max(m, h.hi[0] - h.lo[0], h.hi[1] - h.lo[1], h.hi[2] - h.lo[2]), 0);
  const tol = Math.max(TOL, 2e-6 * size);
  const start = new Map<number, Part | null>();
  const partAt = (memo: Map<number, Part | null>, E: readonly [V3, V3, V3], i: number): Part | null => {
    if (!memo.has(i)) {
      const b = bodies[i]!;
      memo.set(i, b && new Part(b, E, o, turn, tol, ask.give));
    }
    return memo.get(i)!;
  };
  const held: [number, number][] = [];
  const touch: [number, number][] = [];
  const known = new Set<number>();
  for (const a of mov)
    for (const b of rest) {
      step();
      const [h, k] = [hulls[a]!, hulls[b]!];
      if ([0, 1, 2].some((c) => h.lo[c]! > k.hi[c]! + TOUCH || h.hi[c]! < k.lo[c]! - TOUCH)) continue;
      const met = findInterference([solidOf(shapes[a]!, 'a'), solidOf(shapes[b]!, 'b')]).pairs[0];
      const [A, B] = [partAt(start, E0, a), partAt(start, E0, b)];
      if (met && !met.snug && (!A || !B || bites(A, B, tol))) held.push([a, b]);
      else {
        // 걸리는 데만 물으면 맞닿은 짝은 가리지 않는다: 틈을 찾을 때와 함께 움직일 부품을 보일 때만 쓴다
        if (ask.only || (!met && !(A && B && isNear(A, B, turn, 0, TOUCH, tol)))) continue;
        touch.push([a, b]);
      }
      known.add(a * shapes.length + b);
    }
  const isHeld = new Set(held.map(([a, b]) => a * shapes.length + b));

  /** 한쪽의 걸림과, 부르면 그쪽의 틈까지 찾는 함수 */
  const one = (end: number, way: 1 | -1): { swept: Swept; gap: () => void } | null => {
    if (!(end > 0)) return null;
    const E = way > 0 ? E0 : frame(scale(motion.a, -1));
    const memo = way > 0 ? start : new Map<number, Part | null>();
    const H = way > 0 ? hulls : bodies.map((b) => (b ? hullOf(b, E, o) : NONE));
    const world = (p: V3): V3 => [0, 1, 2].map((c) => (E[0][c]! * p[0] + E[1][c]! * p[1] + E[2][c]! * p[2] + o[c]!) / mm) as V3;
    const hits: MotionHit[] = [];
    const clear: { a: number; b: number; least: number }[] = [];
    for (const a of mov)
      for (const b of rest) {
        step();
        const key = a * shapes.length + b;
        const least = floorOf(turn, H[a]!, H[b]!, end);
        let hit: Contact | null = null;
        if (least <= tol) {
          const [A, B] = [partAt(memo, E, a), partAt(memo, E, b)];
          if (!A || !B) continue;
          // 줄인 만큼 늦게 닿으므로 끝을 조금 넘겨 본다
          const late = (60 * tol) / (turn ? Math.max(A.reach, 1e-9) : 1);
          hit = firstMeet(A, B, turn, tol, Math.min(end + late, turn ? TURN : Infinity));
          if (hit && hit.real <= end * (1 + 1e-12)) {
            // 찾은 때 바로 앞만 더 잘게 다시 본다
            const slip = hit.s - hit.real;
            const near = firstMeet(A, B, turn, tol / 10, hit.s * (1 + 1e-12) + 1e-12, Math.max(0, hit.real - 2 * slip));
            const c = near ?? hit;
            if (c.real <= end * (1 + 1e-9) + 1e-12) {
              const h = isHeld.has(key);
              // 겹친 데가 바로 자라는 것은 새로 닿은 것이 아니다
              if (!(h && c.real * (turn ? Math.hypot(c.x[0], c.x[1]) : 1) < 20 * tol) && !(h && turn && c.real > TURN - 1e-3))
                hits.push({ a, b, s: c.real / unit, at: world(c.x), fa: c.a.f, fb: c.b.f, ...(A.free[c.a.f] || B.free[c.b.f] ? { approx: true } : {}), ...(h ? { held: true, raw: c.s / unit } : {}) });
              continue;
            }
          }
        }
        if (!known.has(key)) clear.push({ a, b, least });
      }
    hits.sort((p, q) => p.s - q.s);
    const swept: Swept = { hits, near: null };
    return { swept, gap: () => (swept.near = nearest(clear, memo, E, end, world)) };
  };
  /** 가장 가까운 틈 */
  const nearest = (clear: { a: number; b: number; least: number }[], memo: Map<number, Part | null>, E: readonly [V3, V3, V3], end: number, world: (p: V3) => V3): MotionGap | null => {
    clear.sort((p, q) => p.least - q.least);
    let near: MotionGap | null = null;
    let top = Infinity;
    for (const { a, b, least } of clear) {
      step();
      if (least >= top) continue;
      const [A, B] = [partAt(memo, E, a), partAt(memo, E, b)];
      if (!A || !B) continue;
      const g = closest(A, B, turn, 0, end, top, WAY);
      if (!g) continue;
      const { d, p, q, s } = settle(A, B, turn, g, end);
      // 처음 자리보다 다가오지 않는 짝(구멍에 끼운 축 · 멀어지는 것)은 움직여서 생긴 틈이 아니다
      if (between(turn, flatOf(g.a), flatOf(g.b), 0) < d + NEAR || isNear(A, B, turn, 0, d + NEAR, ROUND)) continue;
      top = g.d;
      near = { a, b, d: d > tol ? d / mm : 0, s: s / unit, p: world(p), q: world(q), ...(A.free[g.a.f] || B.free[g.b.f] ? { approx: true } : A.vague(g.a.f, moved(turn, g.p, -g.s)) || B.vague(g.b.f, g.q) ? { approx: 'rim' } : {}) };
    }
    return near;
  };
  const both = [one(ends[0]!, 1), one(ends[1]!, -1)] as const;
  const answer: MotionAnswer = { up: both[0]?.swept ?? null, down: both[1]?.swept ?? null, tol: tol / mm, held, touch };
  onHits?.(answer);
  if (!ask.only) for (const x of both) x?.gap();
  onStep?.(total, total);
  return answer;
}

/**
 * 삼각형으로 찾은 가장 가까운 자리를 다듬는다: 두 점을 두 면의 식 위로 번갈아 옮기고(맞는 식이 없으면 두 조각 그대로), 그 둘레에서 거리가 가장 작은 때를 황금비로 좁힌다.
 * 테두리에서 가까운 것은 건너편 면의 식으로도 본다. 삼각형이 벌어진 만큼보다 많이 바뀌면(그 식의 자리는 면 밖이다) 그 식은 쓰지 않는다
 */
function settle(A: Part, B: Part, turn: boolean, g: Close, end: number): { d: number; p: V3; q: V3; s: number } {
  const near = (x: Piece): number[] => [x.f, ...x.e.filter((e) => e >= 0)];
  const pairs = near(g.a).flatMap((fa) => near(g.b).flatMap((fb) => {
    const [a, b] = [A.q[fa], B.q[fb]];
    return (curved(a) || curved(b)) && a && b ? [[a, b, fa, fb] as const] : [];
  }));
  let from = moved(turn, g.p, -g.s);
  const at = (s: number, pair: readonly [Quadric, Quadric, number, number] | undefined): { d: number; p: V3; q: V3; s: number } => {
    if (!pair) return { d: between(turn, flatOf(g.a), flatOf(g.b), s), ...last(), s };
    let p = moved(turn, from, s);
    let q = p;
    for (let i = 0; i < 200; i++) {
      q = project(pair[1], p);
      const x = moved(turn, project(pair[0], moved(turn, q, -s)), s);
      const off = len(sub(x, p));
      p = x;
      if (off < 1e-9) break;
    }
    return { d: len(sub(p, q)), p, q, s };
  };
  const fits = (x: { d: number; p: V3 }): boolean => Math.abs(x.d - g.d) < 4 * ROUND + 5e-3 * g.d + NEAR && len(sub(moved(turn, x.p, -g.s), moved(turn, g.p, -g.s))) < 1 + g.d;
  /** 두 점이 정말 그 두 면 위인지 */
  const sits = (x: { p: V3; q: V3; s: number }, [, , fa, fb]: readonly [Quadric, Quadric, number, number]): boolean => A.holds(fa, moved(turn, x.p, -x.s)) && B.holds(fb, x.q);
  const wide = Math.sqrt(8 * Math.max(NEAR, 5e-3 * g.d) * (g.d + 5)) / (turn ? Math.max(1, Math.hypot(g.p[0], g.p[1])) : 1);
  for (const pair of [...pairs, undefined]) {
    from = moved(turn, g.p, -g.s);
    let best = at(g.s, pair);
    if (!fits(best) || (pair && !sits(best, pair))) continue;
    from = moved(turn, best.p, -g.s);
    let [lo, hi] = [Math.max(0, g.s - wide), Math.min(end, g.s + wide)];
    for (let i = 0; i < 40; i++) {
      const [l, r] = [at(hi - 0.618034 * (hi - lo), pair), at(lo + 0.618034 * (hi - lo), pair)];
      for (const x of [l, r]) if (x.d < best.d && fits(x)) best = x;
      if (l.d < r.d) hi = r.s;
      else lo = l.s;
    }
    if (!pair || sits(best, pair)) return best;
  }
  return g;
}
