/**
 * 이어 움직이는 동안 걸리는 데(621차 — 순수, DOM 없음. 워커 move.worker.ts): 이음으로 이어진 기구(linkage.ts)를 끄는 동안, 움직이는 부품끼리와 가만히 있는 부품에 처음 닿는 끄는 값 · 짝 · 자리를 짝마다 찾는다.
 *
 * - 핀이나 미끄럼을 나눠 가진 두 링크는 서로에 대해 그 축 둘레로 돌거나 그쪽으로 밀리기만 한다: 움직여 보기(movesweep.ts)의 셈 그대로 걸리는 각을 구하고, 끄는 값이 처음 그 각을 지나는 데로 옮긴다.
 *   그 축의 원기둥과 미끄러지는 면은 움직여도 제자리라 걸림이 아니고, 같은 짝의 다른 데(어깨 · 너트)는 걸림이다
 * - 이어지지 않은 짝은 한 평면에서 아무렇게나 움직인다. 걸음을 나눠 보지 않는다: 두 조각의 거리는 그동안 움직인 길보다 많이 줄 수 없으므로 떨어진 만큼씩만 건너뛴다. 길은 자세의 표(Way)에서 재는데,
 *   표는 기구의 걸음(그 사이에 다른 갈래로 건너뛰지 않는 것이 확실한 길이)마다 곡선이 자세와 TOL의 1/200까지 맞을 때까지 나눈 것이라, 빠르기가 끝없이 커지는 죽는 점 앞에서도 저절로 잘아진다
 * - 맞닿아 나란히 가는 것에서 잔걸음을 걷지 않게, 가까워지는 쪽의 빠르기와 그 바뀜으로도 건너뛴다(가장 가까운 두 점을 잇는 쪽으로 두 볼록한 조각은 그만큼 갈라져 있다)
 * - 맞닿아 미끄러지는 것 · 얕게 스치는 것 · 둥근 면은 movesweep.ts와 같다: 한쪽을 TOL만큼 줄여 닿는 때를 찾고 줄인 만큼을 되돌린다
 * - 처음부터 겹쳐 있던 짝은 따로 세고, 겹친 데와 떨어진 다른 데에 새로 닿는 것만 적는다
 * - 움직이는 평면에 수직인 면(판의 위아래)은 서로 높이가 바뀌지 않아 새로 닿지 않는다. 그 둘레는 옆면이 맡는다
 *
 * 하는 일의 양: 짝마다 두 나무에서 그동안 만날 수 있는 마디의 짝 × (움직인 길 ÷ 그때의 거리). 길이는 mm, 각은 라디안
 */
import { closestPtTri } from 'opencad-viewer3d/closest';
import { normalize, scale, type V3 } from '../math';
import { findInterference } from './interference';
import { follow, type Mech, type Path, type Pose } from './linkage';
import { poseMatrix } from './moveask';
import { between, type Flat, spot } from './movenear';
import { bites, blend, BULGE, FINE, type MotionShape, Part, type Piece, shrunk, solidOf, sweep, thinOf, TOL, TOUCH, type Tree } from './movesweep';
import { type Body, bodyOf } from './wallbody';

export interface LinkAsk {
  shapes: readonly MotionShape[];
  /** 바디마다의 링크(0은 가만히 있는 것) */
  links: readonly number[];
  /** 장면 단위 → mm */
  mm: number;
  plane: { o: V3; u: V3; v: V3; n: V3 };
  mech: Mech;
  /** 이음의 자리(mech의 site)마다의 틈(장면 단위) */
  gaps: readonly number[];
  /** 뒤쪽 끝과 앞쪽 끝. 라디안이나 장면 단위 */
  from: number;
  to: number;
}
export interface LinkHit {
  /** 두 바디(받은 차례. a의 링크 번호가 크다) */
  a: number;
  b: number;
  /** 처음 닿는 끄는 값 */
  s: number;
  /** 그 자세에서 닿은 자리와 두 면 */
  at: V3;
  fa: number;
  fb: number;
  approx?: true;
  held?: true;
}
export interface LinkHits {
  up: LinkHit[];
  down: LinkHit[];
  tol: number;
  /** 처음부터 겹쳐 있던 짝 */
  held: [number, number][];
  /** 본 짝과 볼 짝의 수. 다 보았으면 같다 */
  seen: number;
  pairs: number;
}

// ───────────────────────── 두 링크 사이의 움직임 ─────────────────────────

/** 두 링크 사이의 자세: 돈 각과 기준점의 자리 */
type Rel = readonly [t: number, x: number, y: number];
/** 자세의 표를 TOL의 이만큼까지 맞춘다 */
const EXACT = 1 / 200;
/** 이만큼까지 다가가면 닿은 것이다(TOL의 몫) */
const MEET = 1 / 100;

/** 처음부터 겹쳐 있던 짝에서 새로 닿는 데를 찾을 때 둥근 면을 먼저 이만큼까지만 다가가 본다(mm) */
const ROUGH = 0.01;
/** 그런 짝 하나에서 거리를 재는 횟수의 한도. 겹친 채로 둥근 면을 온통 훑고 지나가면 끝이 없다: 그치고, 빠진 것이 있을 수 있다고 말한다(bumpCares) */
const PATIENCE = 1e6;

/** 한쪽으로 가는 동안(끄는 값의 크기 0 ~ end) 링크 하나가 다른 링크에 대해 움직이는 길. 구간마다 이차식 셋 */
export class Way {
  /** 구간의 금 */
  private readonly S: Float64Array;
  /** 구간마다 가운데의 값과 일차 · 이차의 몫(각 · x · y) */
  private readonly Q: Float64Array;
  /** 구간마다 기준점과 각의 가장 큰 빠르기 */
  private readonly V: Float64Array;
  private readonly W: Float64Array;
  /** 처음에서 그 금까지 기준점이 간 길과 돈 각의 합 */
  private readonly far: Float64Array;
  private readonly spun: Float64Array;
  readonly n: number;
  readonly end: number;
  private k = 0;
  /** 지금 보는 자세(look)와 그 빠르기(drift) */
  cos = 1;
  sin = 0;
  x = 0;
  y = 0;
  t = 0;
  vx = 0;
  vy = 0;
  vt = 0;
  /**
   * of: 그 자세. knots: 그 사이에서 길이 매끈한 금들(0에서 end까지). c: 움직이는 쪽의 기준점, reach: 거기서 가장 먼 데까지. fine: 표가 어긋나도 되는 거리
   */
  constructor(of: (s: number) => Rel, knots: readonly number[], readonly c: readonly [number, number], reach: number, fine: number) {
    const S: number[] = [knots[0]!];
    const Q: number[] = [];
    const off = (p: Rel, q: Rel): number => Math.hypot(p[1] - q[1], p[2] - q[2]) + reach * Math.abs(p[0] - q[0]);
    const cut = (a: number, b: number, fa: Rel, fb: Rel, deep: number): void => {
      const m = (a + b) / 2;
      const [f1, fm, f3] = [of((a + m) / 2), of(m), of((m + b) / 2)];
      const q = [0, 1, 2].map((i) => [fm[i]!, (fb[i]! - fa[i]!) / 2, (fb[i]! + fa[i]!) / 2 - fm[i]!] as const);
      const at = (t: number): Rel => q.map(([p, d, e]) => p + d * t + e * t * t) as unknown as Rel;
      // 삼차식이면 1/4 자리의 어긋남이 가장 큰 어긋남의 97%다
      if (deep < 60 && m > a && m < b && Math.max(off(at(-0.5), f1), off(at(0.5), f3)) > 0.7 * fine && Math.max(off(fa, fm), off(fa, fb), off(fa, f1)) > fine) {
        cut(a, m, fa, fm, deep + 1);
        cut(m, b, fm, fb, deep + 1);
        return;
      }
      S.push(b);
      const h = (b - a) / 2;
      for (const [p, d, e] of q) Q.push(p, d / h, e / h / h);
    };
    for (let i = 1; i < knots.length; i++) if (knots[i]! > knots[i - 1]!) cut(knots[i - 1]!, knots[i]!, of(knots[i - 1]!), of(knots[i]!), 0);
    this.S = Float64Array.from(S);
    this.Q = Float64Array.from(Q);
    const n = (this.n = S.length - 1);
    this.end = S[n]!;
    [this.V, this.W, this.far, this.spun] = [new Float64Array(n), new Float64Array(n), new Float64Array(n + 1), new Float64Array(n + 1)];
    for (let k = 0; k < n; k++) {
      const h = (S[k + 1]! - S[k]!) / 2;
      const [t1, t2, x1, x2, y1, y2] = [Q[k * 9 + 1]!, Q[k * 9 + 2]!, Q[k * 9 + 4]!, Q[k * 9 + 5]!, Q[k * 9 + 7]!, Q[k * 9 + 8]!];
      // 이차식의 빠르기는 두 끝에서 가장 크다
      this.V[k] = Math.max(Math.hypot(x1 - 2 * h * x2, y1 - 2 * h * y2), Math.hypot(x1 + 2 * h * x2, y1 + 2 * h * y2));
      this.W[k] = Math.max(Math.abs(t1 - 2 * h * t2), Math.abs(t1 + 2 * h * t2));
      this.far[k + 1] = this.far[k]! + 2 * h * this.V[k]!;
      this.spun[k + 1] = this.spun[k]! + 2 * h * this.W[k]!;
    }
  }
  private seek(s: number): number {
    const { S } = this;
    let k = this.k;
    if (s < S[k]! || s > S[k + 1]!) {
      if (k + 1 < this.n && s >= S[k + 1]! && s <= S[k + 2]!) k++;
      else {
        let [a, b] = [0, this.n - 1];
        while (a < b) {
          const m = (a + b + 1) >> 1;
          if (S[m]! <= s) a = m;
          else b = m - 1;
        }
        k = a;
      }
      this.k = k;
    }
    return k;
  }
  look(s: number): void {
    const o = this.seek(s) * 9;
    const { Q } = this;
    const d = s - (this.S[this.k]! + this.S[this.k + 1]!) / 2;
    this.t = Q[o]! + d * (Q[o + 1]! + d * Q[o + 2]!);
    this.x = Q[o + 3]! + d * (Q[o + 4]! + d * Q[o + 5]!);
    this.y = Q[o + 6]! + d * (Q[o + 7]! + d * Q[o + 8]!);
    this.cos = Math.cos(this.t);
    this.sin = Math.sin(this.t);
  }
  /** 보고 있는 자세의 빠르기 */
  drift(s: number): void {
    const o = this.k * 9;
    const { Q } = this;
    const d = 2 * (s - (this.S[this.k]! + this.S[this.k + 1]!) / 2);
    this.vt = Q[o + 1]! + d * Q[o + 2]!;
    this.vx = Q[o + 4]! + d * Q[o + 5]!;
    this.vy = Q[o + 7]! + d * Q[o + 8]!;
  }
  /** 보고 있는 구간의 끝과, 거기까지 기준점에서 rho 떨어진 점의 빠르기가 바뀌는 만큼 */
  get edge(): number {
    return this.S[this.k + 1]!;
  }
  bend(rho: number): number {
    const o = this.k * 9;
    const { Q } = this;
    return 2 * Math.hypot(Q[o + 5]!, Q[o + 8]!) + rho * (2 * Math.abs(Q[o + 2]!) + this.W[this.k]! ** 2);
  }
  /** s에서 기준점에서 rho 떨어진 점이 room만큼 갈 수 없는 데까지(끝까지 못 가면 Infinity). s를 look으로 본 뒤에 부른다 */
  reach(s: number, room: number, rho: number): number {
    const { S, far, spun, n } = this;
    const k = this.k;
    const v = this.V[k]! + rho * this.W[k]!;
    const left = (S[k + 1]! - s) * v;
    if (room < left) return s + room / v;
    const want = room - left;
    const gone = (j: number): number => far[j]! - far[k + 1]! + rho * (spun[j]! - spun[k + 1]!);
    let [a, b] = [k + 1, n];
    if (gone(n) <= want) return Infinity;
    while (b - a > 1) {
      const m = (a + b) >> 1;
      if (gone(m) <= want) a = m;
      else b = m;
    }
    return S[a]! + (want - gone(a)) / (this.V[a]! + rho * this.W[a]!);
  }
  /** s에서 기준점에서 rho 떨어진 점이 적어도 거의 by만큼 가는 앞뒤의 자세(way가 −1이면 뒤) */
  near(s: number, by: number, rho: number, way: 1 | -1): number {
    this.look(s);
    const v = this.V[this.k]! + rho * this.W[this.k]!;
    const step = v > 0 ? by / v : this.edge - this.S[this.k]!;
    return way < 0 ? Math.max(this.S[0]!, s - step) : Math.min(this.end, Math.max(s + step, s + 1e-15 * (1 + s)));
  }
  /** 값 f = t·p + x·q + y·r 이 처음 most를 넘는 자세(넘지 않으면 null) */
  past([p, q, r]: Rel, most: number): number | null {
    const { S, Q } = this;
    for (let k = 0; k < this.n; k++) {
      const m = (S[k]! + S[k + 1]!) / 2;
      const h = (S[k + 1]! - S[k]!) / 2;
      const [c, b, a] = [0, 1, 2].map((i) => Q[k * 9 + i]! * p + Q[k * 9 + 3 + i]! * q + Q[k * 9 + 6 + i]! * r) as [number, number, number];
      const f = (d: number): number => c + d * (b + d * a);
      const top = a < 0 ? Math.min(h, Math.max(-h, -b / (2 * a))) : f(-h) > f(h) ? -h : h;
      if (f(-h) >= most) return S[k]!;
      if (!(f(top) > most)) continue;
      let [lo, hi] = [-h, top];
      for (let i = 0; i < 60; i++) {
        const d = (lo + hi) / 2;
        if (f(d) > most) hi = d;
        else lo = d;
      }
      return m + hi;
    }
    return null;
  }
  /** 그 값의 가장 작은 것과 큰 것 */
  span([p, q, r]: Rel): [number, number] {
    const { S, Q } = this;
    let [lo, hi] = [Infinity, -Infinity];
    for (let k = 0; k < this.n; k++) {
      const h = (S[k + 1]! - S[k]!) / 2;
      const [c, b, a] = [0, 1, 2].map((i) => Q[k * 9 + i]! * p + Q[k * 9 + 3 + i]! * q + Q[k * 9 + 6 + i]! * r) as [number, number, number];
      for (const d of [-h, h, ...(Math.abs(b) < 2 * h * Math.abs(a) ? [-b / (2 * a)] : [])]) {
        const v = c + d * (b + d * a);
        [lo, hi] = [Math.min(lo, v), Math.max(hi, v)];
      }
    }
    return [lo, hi];
  }
}

// ───────────────────────── 처음 닿는 때 ─────────────────────────

/** 움직인 조각(between이 읽는 꼴): 꼭짓점 아홉과 법선 */
const G = new Float64Array(29);
const STILL = 13;
function put(w: Way, a: Flat, s: number): void {
  w.look(s);
  const { cos: c, sin: k, x, y } = w;
  const [cx, cy] = w.c;
  for (let i = 0; i < 9; i += 3) {
    const [p, q] = [a[i]! - cx, a[i + 1]! - cy];
    G[i] = x + c * p - k * q;
    G[i + 1] = y + k * p + c * q;
    G[i + 2] = a[i + 2]!;
  }
  G[STILL] = c * a[STILL]! - k * a[STILL + 1]!;
  G[STILL + 1] = k * a[STILL]! + c * a[STILL + 1]!;
  G[STILL + 2] = a[STILL + 2]!;
}
/** 거리를 잰 횟수(시험과 진행이 센다) */
export const steps = { looks: 0 };
/** 마지막으로 떨어져 있던 때 두 조각을 가르던 쪽(상대에서 움직이는 것 쪽). 그런 적이 없으면 U[3]이 0 */
const U = new Float64Array(4);
/** lo ~ hi를 가는 동안 a가 b에 room 안으로 들어오는 처음(그보다 앞에는 확실히 없다). 들어오지 않으면 Infinity. eps는 닿은 것으로 볼 거리 */
function comes(w: Way, a: Flat, b: Flat, lo: number, hi: number, room: number, eps: number): number {
  U[3] = 0;
  // 높이는 움직여도 그대로다
  if (Math.min(a[2]!, a[5]!, a[8]!) - Math.max(b[2]!, b[5]!, b[8]!) >= room - 1e-9 || Math.min(b[2]!, b[5]!, b[8]!) - Math.max(a[2]!, a[5]!, a[8]!) >= room - 1e-9) return Infinity;
  const [cx, cy] = w.c;
  const rho = Math.max(Math.hypot(a[0]! - cx, a[1]! - cy), Math.hypot(a[3]! - cx, a[4]! - cy), Math.hypot(a[6]! - cx, a[7]! - cy));
  for (let s = lo; ; ) {
    put(w, a, s);
    steps.looks++;
    const d = between(false, G, b, 0);
    if (!(d > room + eps)) {
      if (d > 0.1 * eps) aim(d);
      return s;
    }
    aim(d);
    // 표가 어긋날 수 있는 만큼(eps의 반)은 남긴다
    const free = d - room - eps / 2;
    let next = w.reach(s, free, rho);
    const end = Math.min(hi, w.edge);
    if (next < end) {
      w.drift(s);
      let least = Infinity;
      for (let i = 0; i < 9; i += 3) least = Math.min(least, U[0]! * (w.vx - w.vt * (G[i + 1]! - w.y)) + U[1]! * (w.vy + w.vt * (G[i]! - w.x)));
      // 갈라진 쪽으로 적어도 d + least·t − curve·t²/2 만큼은 떨어져 있다
      const curve = w.bend(rho) * Math.hypot(U[0]!, U[1]!);
      const root = Math.sqrt(least * least + 2 * curve * free);
      const t = least >= 0 ? (curve > 0 ? (least + root) / curve : Infinity) : (2 * free) / (root - least);
      next = Math.max(next, Math.min(end, s + t));
    }
    if (!(next < hi)) return Infinity;
    s = next > s ? next : s + 1e-15 * (1 + s);
  }
}
function aim(d: number): void {
  U[0] = (spot[0]! - spot[3]!) / d;
  U[1] = (spot[1]! - spot[4]!) / d;
  U[2] = (spot[2]! - spot[5]!) / d;
  U[3] = d;
}
/** 나무의 마디를 위에서 본 원 */
const ring = (t: Tree, i: number): [x: number, y: number, r: number] => {
  const o = i * 6;
  const { box } = t;
  const [p, q] = [box[o + 1]! - box[o]!, box[o + 3]! - box[o + 2]!];
  return [box[o]! + p / 2, box[o + 2]! + q / 2, Math.hypot(p, q) / 2];
};
/** lo ~ hi를 가는 동안 두 원이 처음 가까워지는 때(거의 닿은 것은 닿은 것으로) */
function rings(w: Way, [ax, ay, ar]: readonly [number, number, number], [bx, by, br]: readonly [number, number, number], lo: number, hi: number): number {
  const [p, q] = [ax - w.c[0], ay - w.c[1]];
  const rho = Math.hypot(p, q);
  const both = ar + br;
  for (let s = lo; ; ) {
    w.look(s);
    const d = Math.hypot(w.x + w.cos * p - w.sin * q - bx, w.y + w.sin * p + w.cos * q - by) - both;
    if (!(d > 0.02 * both + 1e-9)) return s;
    s = w.reach(s, d, rho);
    if (!(s < hi)) return Infinity;
  }
}

interface Touch {
  s: number;
  /** 줄인 만큼을 되돌린 때 */
  real: number;
  /** 가만히 둔 쪽의 좌표 */
  x: V3;
  a: Piece;
  b: Piece;
}
/** x(가만히 둔 쪽의 좌표)의 둘레에서 두 바디가 at 바로 앞에서 이미 겹쳐 있는지: 겹친 데가 옮겨 가거나 자라는 것이지 새로 닿는 것이 아니다 */
function grows(A: Part, B: Part, w: Way, tol: number, x: V3, at: number, by: number): boolean {
  // 그 자리가 by만큼 오기 바로 앞
  w.look(at);
  w.drift(at);
  const fast = Math.hypot(w.vx - w.vt * (x[1] - w.y), w.vy + w.vt * (x[0] - w.x));
  const s = Math.max(0, at - by / (fast || Infinity));
  w.look(s);
  const [p, q] = [x[0] - w.x, x[1] - w.y];
  const y: V3 = [w.c[0] + w.cos * p + w.sin * q, w.c[1] - w.sin * p + w.cos * q, x[2]];
  // 벽이 상대의 벽을 얕은 각으로 가로지르거나 둥근 것을 막 자르기 시작하면, 겹친 데의 끝은 벽보다 훨씬 빨리 옮겨 간다
  const r = Math.max(0.05, 25 * by);
  const fine = by / 8;
  const other = about(B, x, r, fine).map((v) => thinOf(v, 0));
  return about(A, y, r, fine).some((v) => {
    steps.looks += other.length;
    put(w, thinOf(v, tol), s);
    const mine = Float64Array.from(G);
    return other.some((b) => !(between(false, mine, b, 0) > 1e-6));
  });
}
/** A가 B에 처음 닿는 때(lo 뒤 · top 앞). held면 처음부터 겹쳐 있던 짝이라 겹친 데와 떨어진 데에 새로 닿는 것만 */
function first(A: Part, B: Part, w: Way, tol: number, eps: number, lo: number, top: number, held: boolean, fine = tol * FINE): Touch | null {
  const [ta, tb] = [A.facing('front'), B.facing('front')];
  if (!ta.count || !tb.count) return null;
  let best = top;
  let out: Touch | null = null;
  const spent = held ? steps.looks + PATIENCE : Infinity;
  /** 닿은 채로 가는 동안을 지나, 다시 떨어지는 데(끝까지 떨어지지 않으면 Infinity) */
  const leaves = (a: Flat, b: Flat, from: number): number => {
    const rho = Math.hypot(a[0]! - w.c[0], a[1]! - w.c[1]);
    let by = 0.02;
    for (let s = from; ; by = Math.min(0.5, by * 1.3)) {
      s = w.near(s, by, rho, 1);
      if (!(s < best)) return Infinity;
      put(w, a, s);
      steps.looks++;
      if (between(false, G, b, 0) > 2 * eps) return s;
    }
  };
  /** 겹친 것이 속에서 저쪽 벽으로 나가는 것이 아니라, 앞을 보는 데가 밖에서 상대의 살로 들어가는 것인지 */
  const enters = (a: Piece, b: Piece, x: V3, y: V3, s: number): boolean => {
    w.look(s);
    w.drift(s);
    const v = [w.vx - w.vt * (y[1] - w.y), w.vy + w.vt * (y[0] - w.x)] as const;
    const [m, n] = [A.normal(a.f, a.n, x), B.normal(b.f, b.n, y)];
    return v[0] * (w.cos * m[0] - w.sin * m[1]) + v[1] * (w.sin * m[0] + w.cos * m[1]) > 0 && v[0] * n[0] + v[1] * n[1] < 0;
  };
  const flat = (a: Piece, b: Piece, p: Flat, q: Flat, from: number): void => {
    for (let s = from; s < best && steps.looks < spent; ) {
      const t = comes(w, p, q, s, best, 0, eps);
      if (!(t < best)) return;
      const rho = Math.hypot(p[0]! - w.c[0], p[1]! - w.c[1]);
      if (!U[3]) {
        // 처음 본 때에 이미 닿아 있다: 바로 앞에서 떨어져 있었는지
        const was = w.near(t, 8 * eps, rho, -1);
        put(w, p, was);
        const d = was < t ? between(false, G, q, 0) : 0;
        if (d > eps / 4) aim(d);
        else if (held) {
          s = leaves(p, q, t);
          continue;
        }
      }
      put(w, p, t);
      const d = between(false, G, q, 0);
      const x: V3 = [spot[0]!, spot[1]!, spot[2]!];
      const y: V3 = [spot[3]!, spot[4]!, spot[5]!];
      const [e, f] = [x[0] - w.x, x[1] - w.y];
      const back: V3 = [w.c[0] + w.cos * e + w.sin * f, w.c[1] - w.sin * e + w.cos * f, x[2]];
      // 구멍의 테두리를 자른 현과 원 사이는 면이 아니다
      const room = 3 * fine + 2 * tol;
      if (!A.on(a.f, back, room) || !B.on(b.f, y, room) || (held && (!enters(a, b, back, y, t) || grows(A, B, w, tol, y, t, Math.max(2 * eps, 8 * fine))))) {
        s = leaves(p, q, t);
        continue;
      }
      put(w, p, t);
      w.drift(t);
      const n: V3 = [U[0]!, U[1]!, U[2]!];
      const rate = -(n[0] * (w.vx - w.vt * (x[1] - w.y)) + n[1] * (w.vy + w.vt * (x[0] - w.x)));
      const own = shrunk(a, tol);
      const dA = blend(own.p, a.n, back, own.d);
      const dB = b.w ? ((o) => blend(o.p, b.n, y, o.d))(shrunk(b, 0)) : null;
      const deep = n[0] * (w.cos * dA[0] - w.sin * dA[1] - (dB?.[0] ?? 0)) + n[1] * (w.sin * dA[0] + w.cos * dA[1] - (dB?.[1] ?? 0)) + n[2] * (dA[2] - (dB?.[2] ?? 0));
      best = t;
      out = { s: t, real: rate > 1e-9 * (Math.abs(w.vt) * rho + Math.hypot(w.vx, w.vy)) ? Math.max(0, t + (d - Math.max(0, deep)) / rate) : t, x: y, a, b };
      return;
    }
  };
  const pair = (a: Piece, b: Piece, since: number): void => {
    let from = since;
    const [p, q] = [thinOf(a, tol), thinOf(b, 0)];
    if (held && from < best && steps.looks < spent) {
      // 서로 꿰뚫은 두 조각 사이에서 새로 닿는 것은 겹친 데가 자라는 것이다: 떨어질 때까지 나누지 않는다
      put(w, p, from);
      if (!(between(false, G, q, 0) > 0)) from = leaves(p, q, from);
    }
    if (!(from < best) || steps.looks > spent) return;
    const [x, y] = [a.dev > fine ? a.dev : 0, b.dev > fine ? b.dev : 0];
    if (!x && !y) return flat(a, b, p, q, from);
    // 굽은 조각은 벌어진 만큼 더 다가온다. 그래도 닿을 수 없으면 나누지 않는다
    const t = comes(w, p, q, from, best, BULGE * (a.dev + b.dev) + 1e-7, eps);
    if (!(t < best)) return;
    const kids = x >= y ? A.halves(a).map((h) => [h, b] as const) : B.halves(b).map((h) => [a, h] as const);
    const off = kids.map(([g, h]) => {
      put(w, thinOf(g, tol), t);
      return between(false, G, thinOf(h, 0), 0);
    });
    for (const i of off[0]! <= off[1]! ? [0, 1] : [1, 0]) pair(kids[i]![0], kids[i]![1], t);
  };
  const apart = (i: number, j: number): boolean => ta.box[i * 6 + 4]! > tb.box[j * 6 + 5]! - 1e-6 || tb.box[j * 6 + 4]! > ta.box[i * 6 + 5]! - 1e-6;
  const visit = (i: number, j: number, from: number): void => {
    if (!(from < best)) return;
    const [ka, kb] = [ta.kid[i * 2]!, tb.kid[j * 2]!];
    if (ka < 0 && kb < 0) {
      for (let m = ~ka; m < ta.kid[i * 2 + 1]!; m++) for (let n = ~kb; n < tb.kid[j * 2 + 1]!; n++) pair(ta.at(m), tb.at(n), from);
      return;
    }
    // 큰 쪽을 나눠, 먼저 가까워지는 것부터
    const left = kb < 0 || (ka >= 0 && ring(ta, i)[2] >= ring(tb, j)[2]);
    const next = [0, 1].flatMap((k): [number, number, number][] => {
      const [p, q] = left ? [ka + k, j] : [i, kb + k];
      const t = apart(p, q) ? Infinity : rings(w, ring(ta, p), ring(tb, q), from, best);
      return t < best ? [[p, q, t]] : [];
    });
    if (next.length > 1 && next[1]![2] < next[0]![2]) next.reverse();
    for (const [p, q, t] of next) visit(p, q, t);
  };
  if (apart(0, 0)) return null;
  const t = rings(w, ring(ta, 0), ring(tb, 0), lo, best);
  if (t < best) visit(0, 0, t);
  return out;
}
/** x에서 r 안에 드는 조각들. 둥근 면은 fine까지 다가간 것으로 */
function about(P: Part, x: V3, r: number, fine: number): Piece[] {
  const t = P.facing('front');
  const out: Piece[] = [];
  const split = (v: Piece): void => {
    const q = closestPtTri(x, ...v.p);
    if (Math.hypot(q[0] - x[0], q[1] - x[1], q[2] - x[2]) > r + BULGE * v.dev) return;
    if (v.dev <= fine) out.push(v);
    else for (const h of P.halves(v)) split(h);
  };
  const todo = [0];
  while (todo.length) {
    const i = todo.pop()!;
    if ([0, 1, 2].some((c) => t.box[i * 6 + c * 2]! > x[c]! + r || t.box[i * 6 + c * 2 + 1]! < x[c]! - r)) continue;
    const k = t.kid[i * 2]!;
    if (k >= 0) todo.push(k, k + 1);
    else for (let n = ~k; n < t.kid[i * 2 + 1]!; n++) split(t.at(n));
  }
  return out;
}

// ───────────────────────── 모두 ─────────────────────────

/** 바디를 두른 것(평면의 틀에서): 높이와 위에서 본 원 */
interface Hull {
  lo: V3;
  hi: V3;
  c: [number, number];
  r: number;
}
/** 점들을 두른 것. pad는 두 쪽으로 더할 만큼(가장 먼 데까지의 몫으로도) */
function wrap(each: (visit: (x: number, y: number, z: number) => void) => void, pad: number, share = 0): Hull | null {
  const [lo, hi]: [V3, V3] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  each((x, y, z) => {
    if (x < lo[0]) lo[0] = x;
    if (x > hi[0]) hi[0] = x;
    if (y < lo[1]) lo[1] = y;
    if (y > hi[1]) hi[1] = y;
    if (z < lo[2]) lo[2] = z;
    if (z > hi[2]) hi[2] = z;
  });
  if (!(lo[0] <= hi[0])) return null;
  const c: [number, number] = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2];
  let r = 0;
  each((x, y) => (r = Math.max(r, (x - c[0]) ** 2 + (y - c[1]) ** 2)));
  r = Math.sqrt(r);
  const by = pad + share * Math.max(r, (hi[2] - lo[2]) / 2);
  return { lo: lo.map((v) => v - by) as V3, hi: hi.map((v) => v + by) as V3, c, r: r + by };
}
function hullOf(b: Body, E: readonly [V3, V3, V3], o: V3): Hull | null {
  const [ax, ay, az] = [b.o[0] - o[0], b.o[1] - o[1], b.o[2] - o[2]];
  // 둥근 면은 화면의 꼭짓점보다 현만큼 더 나온다
  return wrap((visit) => {
    for (let i = 0; i < b.X.length; i += 3) {
      const [x, y, z] = [b.X[i]! + ax, b.X[i + 1]! + ay, b.X[i + 2]! + az];
      visit(E[0][0] * x + E[0][1] * y + E[0][2] * z, E[1][0] * x + E[1][1] * y + E[1][2] * z, E[2][0] * x + E[2][1] * y + E[2][2] * z);
    }
  }, 2 * b.sag.reduce((m, v) => Math.max(m, v), 0));
}
/** 형상을 풀기 전에 그물의 점만으로 두른 것. 팔각형으로 적은 원도 반지름의 8%밖에 덜 나오지 않는다 */
function roughOf({ positions: P, matrix: m, origin: at }: MotionShape, mm: number, E: readonly [V3, V3, V3], o: V3): Hull | null {
  const M = m ?? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  // 행렬과 틀을 한 번에: 점마다 곱셈 아홉
  const rows = E.map((e) => [0, 1, 2, 3].map((c) => (e[0] * M[c * 4]! + e[1] * M[c * 4 + 1]! + e[2] * M[c * 4 + 2]!) * mm)) as [number[], number[], number[]];
  const [a, b, c] = rows.map((q, i) => [...q.slice(0, 3), q[3]! - (E[i]![0] * o[0] + E[i]![1] * o[1] + E[i]![2] * o[2])]) as [number[], number[], number[]];
  const [ox, oy, oz] = [at?.[0] ?? 0, at?.[1] ?? 0, at?.[2] ?? 0];
  return wrap((visit) => {
    for (let i = 0; i < P.length; i += 3) {
      const [x, y, z] = [P[i]! + ox, P[i + 1]! + oy, P[i + 2]! + oz];
      visit(a[0]! * x + a[1]! * y + a[2]! * z + a[3]!, b[0]! * x + b[1]! * y + b[2]! * z + b[3]!, c[0]! * x + c[1]! * y + c[2]! * z + c[3]!);
    }
  }, 0, 0.08);
}
const layered = (p: Hull, q: Hull): boolean => p.lo[2] < q.hi[2] - 1e-6 && q.lo[2] < p.hi[2] - 1e-6;
/** 두 링크가 나눠 가진 이음: 핀이면 그 점, 미끄럼이면 그쪽 */
type Shared = { kind: 'turn'; at: readonly [number, number]; gap: number } | { kind: 'slide'; dir: readonly [number, number]; gap: number };
/** 두 링크가 한 이음에서 만나는지. 끄는 축에 든 이음과 끄는 부품은 식에 없어도(늘 맞으므로) 만나는 것이다 */
export function sharedBy({ joins, drive }: Mech, gaps: readonly number[], i: number, j: number): Shared | null {
  const tiny = 1e-9 * (1 + joins.reduce((m, x) => Math.max(m, Math.hypot(x.at[0], x.at[1])), 0));
  if (i + j === 1) return drive.kind === 'turn' ? { kind: 'turn', at: drive.at, gap: 0 } : { kind: 'slide', dir: drive.dir, gap: 0 };
  /** 이음의 자리마다 거기 든 링크들 */
  const sites = new Map<number, { links: Set<number>; one: Mech['joins'][number] }>();
  for (const x of joins) {
    const s = sites.get(x.site) ?? sites.set(x.site, { links: new Set(), one: x }).get(x.site)!;
    s.links.add(x.a).add(x.b);
  }
  for (const [site, { links, one }] of sites) {
    const driven = one.kind === 'pin' ? drive.kind === 'turn' && Math.hypot(one.at[0] - drive.at[0], one.at[1] - drive.at[1]) <= tiny : drive.kind === 'slide' && Math.abs(one.dir![0] * drive.dir[1] - one.dir![1] * drive.dir[0]) < 1e-9;
    if (driven && (links.has(0) || links.has(1))) links.add(0).add(1);
    if (links.has(i) && links.has(j)) return one.kind === 'pin' ? { kind: 'turn', at: one.at, gap: gaps[site] ?? 0 } : { kind: 'slide', dir: one.dir!, gap: gaps[site] ?? 0 };
  }
  return null;
}
/** 링크의 자세(장면 단위) → 바디에 곱할 행렬(열 우선 4×4) */
const matrixAt = ({ o, u, v, n }: LinkAsk['plane'], { x, y, t }: Pose): number[] => {
  const m = poseMatrix({ kind: 'turn', o, a: n }, t);
  for (let k = 0; k < 3; k++) m[12 + k] = m[12 + k]! + x * u[k]! + y * v[k]!;
  return m;
};
const times = (T: readonly number[], m: ArrayLike<number> | undefined): number[] => (m ? Array.from({ length: 16 }, (_, i) => [0, 1, 2, 3].reduce((q, k) => q + T[(i % 4) + k * 4]! * m[k + (i >> 2) * 4]!, 0)) : [...T]);

/** 기구와 바디들을 두고, 걸리는 데와 자세마다의 겹침을 답한다 */
export class LinkSweep {
  readonly path: Path | null;
  private readonly poses = new Map<number, Pose[]>();
  constructor(private readonly ask: LinkAsk) {
    this.path = follow(ask.mech, ask.from, ask.to);
  }
  private pose(s: number): Pose[] {
    const had = this.poses.get(s);
    if (had) return had;
    const got = this.path!.at(s);
    if (this.poses.size > 20000) this.poses.clear();
    this.poses.set(s, got);
    return got;
  }
  /** s의 자세에서 겹친 짝들(간섭 검사와 같은 눈) */
  overlaps(s: number, pairs: readonly [number, number][]): [number, number][] {
    const { shapes, links, plane } = this.ask;
    if (!this.path) return [];
    const at = this.path.at(s).map((q) => matrixAt(plane, q));
    return pairs.filter(([a, b]) => {
      const met = findInterference([solidOf(shapes[a]!, 'a', times(at[links[a]!]!, shapes[a]!.matrix)), solidOf(shapes[b]!, 'b', times(at[links[b]!]!, shapes[b]!.matrix))]).pairs[0];
      return !!met && !met.snug;
    });
  }
  /** 짝마다 처음 걸리는 데. onPart는 짝 하나(나눠 가진 이음이 있는 것은 그 셈의 한 걸음)마다 부르고, 그때까지의 답은 부르는 쪽이 물을 때만 짓는다 */
  run(onPart?: (answer: () => LinkHits) => void): LinkHits {
    const { ask, path } = this;
    const { shapes, links, mm, plane, mech, gaps } = ask;
    const out: LinkHits = { up: [], down: [], tol: TOL / mm, held: [], seen: 0, pairs: 0 };
    if (!path) return out;
    const unit = mech.drive.kind === 'turn' ? 1 : mm;
    const o = scale(plane.o, mm);
    const E: [V3, V3, V3] = [plane.u, plane.v, plane.n];
    // 온 조립의 바디를 모두 풀지 않는다: 거칠게 두른 것이 만나는 바디만
    const hulls = shapes.map((s) => roughOf(s, mm, E, o));
    const solved = new Map<number, { body: Body; hull: Hull } | null>();
    const solve = (k: number): { body: Body; hull: Hull } | null => {
      let had = solved.get(k);
      if (had === undefined) {
        const body = bodyOf(shapes[k]!, mm, false);
        const hull = body && hullOf(body, E, o);
        solved.set(k, (had = body && hull ? { body, hull } : null));
      }
      return had;
    };
    const many = mech.links;
    const own = Array.from({ length: many }, (_, i) => links.flatMap((l, k) => (l === i && hulls[k] ? [k] : [])));
    const size = hulls.reduce((m, h) => (h ? Math.max(m, h.hi[0] - h.lo[0], h.hi[1] - h.lo[1], h.hi[2] - h.lo[2]) : m), 0);
    const tol = Math.max(TOL, 2e-6 * size);
    const eps = tol * MEET;
    out.tol = tol / mm;
    const ways = ([[1, path.up.end], [-1, 0 - path.down.end]] as const).filter(([, end]) => end > 0);
    for (let i = 1; i < many; i++) for (let j = 0; j < i; j++) out.pairs += own[i]!.length * own[j]!.length;
    const answer = (): LinkHits => ({ ...out, up: [...out.up].sort((p, q) => p.s - q.s), down: [...out.down].sort((p, q) => q.s - p.s), held: [...out.held] });
    const step = (n: number): void => {
      out.seen += n;
      onPart?.(answer);
    };
    /** 그 짝의 두 링크 사이의 길. c는 움직이는 쪽의 기준점(mm) */
    const wayOf = (i: number, j: number, c: readonly [number, number], reach: number, sign: 1 | -1, end: number): Way => {
      const of = (s: number): Rel => {
        const q = this.pose((sign * s) / unit);
        const [a, b] = [q[i]!, q[j]!];
        const [ca, sa] = [Math.cos(a.t), Math.sin(a.t)];
        const [x, y] = [ca * c[0] - sa * c[1] + (a.x - b.x) * mm, sa * c[0] + ca * c[1] + (a.y - b.y) * mm];
        const [cb, sb] = [Math.cos(b.t), Math.sin(b.t)];
        return [a.t - b.t, cb * x + sb * y, cb * y - sb * x];
      };
      const knots = path.knots.map((k) => sign * k * unit).filter((k) => k > 0 && k < end * unit).sort((p, q) => p - q);
      return new Way(of, [0, ...knots, end * unit], c, reach, tol * EXACT);
    };
    const world = (x: V3, j: number, s: number): V3 => {
      const q = this.pose(s)[j]!;
      const [c, k] = [Math.cos(q.t), Math.sin(q.t)];
      const [a, b] = [c * x[0] - k * x[1] + q.x * mm, k * x[0] + c * x[1] + q.y * mm];
      return [0, 1, 2].map((i) => (o[i]! + E[0][i]! * a + E[1][i]! * b + E[2][i]! * x[2]) / mm) as V3;
    };
    const parts = new Map<number, Part>();
    const partOf = (k: number): Part => parts.get(k) ?? parts.set(k, new Part(solve(k)!.body, E, o, false, tol, 0, true)).get(k)!;
    const list = (sign: 1 | -1): LinkHit[] => (sign > 0 ? out.up : out.down);

    for (let i = 1; i < many; i++) for (let j = 0; j < i; j++) {
      let [mine, other] = [own[i]!, own[j]!];
      if (!mine.length || !other.length) continue;
      const shared = sharedBy(mech, gaps, i, j);
      if (shared) {
        const n = mine.length * other.length;
        // 그 축 둘레로 도는(그쪽으로 밀리는) 만큼과, 그 값이 길을 따라 바뀌는 것
        const turn = shared.kind === 'turn';
        /** 높이를 나눠 가지고, 축에서 떨어진 만큼(미는 줄에서 비켜난 만큼)이 겹치는 것끼리만 */
        const meets = (p: Hull, q: Hull): boolean => {
          if (!layered(p, q)) return false;
          if (shared.kind === 'slide') return Math.abs((p.c[0] - q.c[0]) * shared.dir[1] - (p.c[1] - q.c[1]) * shared.dir[0]) <= p.r + q.r;
          const [x, y] = [shared.at[0] * mm, shared.at[1] * mm];
          return Math.abs(Math.hypot(p.c[0] - x, p.c[1] - y) - Math.hypot(q.c[0] - x, q.c[1] - y)) <= p.r + q.r;
        };
        other = other.filter((b) => mine.some((a) => meets(hulls[a]!, hulls[b]!)));
        mine = mine.filter((a) => other.some((b) => meets(hulls[a]!, hulls[b]!)));
        if (!mine.length) {
          step(n);
          continue;
        }
        const reach = mine.reduce((m, k) => Math.max(m, Math.hypot(hulls[k]!.c[0], hulls[k]!.c[1]) + hulls[k]!.r), 1);
        const rel = ways.map(([sign, end]) => ({ sign, w: wayOf(i, j, [0, 0], reach, sign, end) }));
        const row: Rel = turn ? [1, 0, 0] : [0, shared.dir[0], shared.dir[1]];
        const less: Rel = [0 - row[0], 0 - row[1], 0 - row[2]];
        const spans = rel.map((x) => x.w.span(row));
        const k = turn ? 1 : mm;
        const [lo, hi] = [Math.min(0, ...spans.map((x) => x[0])), Math.max(0, ...spans.map((x) => x[1]))];
        // 서로에 대해 가만히 있으면 새로 닿을 수 없다
        const still = 1e-7 / (turn ? reach : 1);
        if (hi - lo > still) {
          const full = (v: number): number => (turn ? Math.max(-2 * Math.PI, Math.min(2 * Math.PI, v)) : v);
          const axis = turn ? plane.o.map((c, m) => c + plane.u[m]! * shared.at[0] + plane.v[m]! * shared.at[1]) as V3 : plane.o;
          const a = turn ? plane.n : normalize(plane.u.map((c, m) => c * shared.dir[0] + plane.v[m]! * shared.dir[1]) as V3);
          const start = out.seen;
          const got = sweep({ shapes: [...mine, ...other].map((q) => shapes[q]!), moving: mine.length, mm, motion: { kind: shared.kind, o: axis, a }, from: full(lo) / k, to: full(hi) / k, give: shared.gap * mm, only: true }, (done, total) => {
            out.seen = start + Math.floor((n * done) / total);
            onPart?.(answer);
          });
          out.seen = start;
          const name = (q: number): number => (q < mine.length ? mine[q]! : other[q - mine.length]!);
          for (const [p, q] of got.held) out.held.push([name(p), name(q)]);
          const both = new Map<string, { up?: NonNullable<typeof got.up>['hits'][number]; down?: NonNullable<typeof got.up>['hits'][number] }>();
          for (const x of got.up?.hits ?? []) both.set(`${x.a}|${x.b}`, { up: x });
          for (const x of got.down?.hits ?? []) both.set(`${x.a}|${x.b}`, { ...both.get(`${x.a}|${x.b}`), down: x });
          for (const { up, down } of both.values()) for (const { sign, w } of rel) {
            // 처음부터 맞닿은 것은 그쪽으로 조금이라도 가야 걸린다
            const s1 = up ? w.past(row, up.s * k + still) : null;
            const s2 = down ? w.past(less, down.s * k + still) : null;
            const hit = s1 !== null && (s2 === null || s1 <= s2) ? up! : s2 !== null ? down! : null;
            if (!hit) continue;
            const go = hit === up ? s1! : s2!;
            const s = (sign * go) / unit;
            const at = hit.at.map((c, m) => c * mm - o[m]!) as V3;
            const x = E.map((e) => e[0] * at[0] + e[1] * at[1] + e[2] * at[2]) as V3;
            if (hit.held && grows(partOf(name(hit.a)), partOf(name(hit.b)), w, tol / 1000, x, go, 2 * tol)) continue;
            list(sign).push({ a: name(hit.a), b: name(hit.b), s, at: world(x, j, s), fa: hit.fa, fb: hit.fb, ...(hit.approx ? { approx: true } : {}), ...(hit.held ? { held: true } : {}) });
          }
        }
        step(n);
        continue;
      }
      for (const a of mine) {
        const H = hulls[a]!;
        const rel = ways.map(([sign, end]) => ({ sign, w: wayOf(i, j, H.c, H.r, sign, end) }));
        for (const b of other) {
          const K = hulls[b]!;
          step(1);
          if (!layered(H, K)) continue;
          const near = rel.map(({ sign, w }) => ({ sign, w, from: rings(w, [...H.c, H.r], [...K.c, K.r], 0, w.end * (1 + 1e-12)) })).filter((x) => x.from < Infinity);
          if (!near.length) continue;
          const [p, q] = [solve(a)?.hull, solve(b)?.hull];
          if (!p || !q || !layered(p, q)) continue;
          const close = [0, 1, 2].every((c) => p.lo[c]! <= q.hi[c]! + TOUCH && p.hi[c]! >= q.lo[c]! - TOUCH);
          const met = close ? findInterference([solidOf(shapes[a]!, 'a'), solidOf(shapes[b]!, 'b')]).pairs[0] : undefined;
          const [A, B] = [partOf(a), partOf(b)];
          const inside = !!met && bites(A, B, tol);
          const held = inside && !met!.snug;
          if (held) out.held.push([a, b]);
          for (const { sign, w, from } of near) {
            const end = w.end;
            // 끝에서 TOL보다 얕게 겹친 것은 닿은 것으로 치지 않는다
            let c: Touch | null = null;
            if (!inside) {
              const hit = first(A, B, w, tol, eps, from, end, false);
              // 찾은 때 바로 앞만 덜 줄여 다시 본다
              c = hit && (first(A, B, w, tol / 10, eps, Math.max(0, hit.real - 2 * (hit.s - hit.real)), hit.s * (1 + 1e-12) + 1e-15, false) ?? hit);
            }
            // 겹친 채로 가는 짝은 둥근 면을 지나온 데마다 나누게 되므로 거칠게 먼저 보고, 그 둘레만 잘게 본다(비스듬히 스치면 ROUGH보다 훨씬 늦게 나온다). 거기에 없으면 겹친 데가 자란 것이다
            for (let at = from, i = 0; inside && !c && at < end && i < 5; i++) {
              const hit = first(A, B, w, tol, eps, at, end, true, ROUGH);
              if (!hit) break;
              c = first(A, B, w, tol / 10, eps, w.near(hit.s, 100 * ROUGH, H.r, -1), w.near(hit.s, 5 * ROUGH, H.r, 1), true);
              at = w.near(hit.s, 5 * ROUGH, H.r, 1);
            }
            if (!c) continue;
            const s = Math.min(end, c.real);
            if (inside && w.near(0, 20 * tol, H.r, 1) > s) continue;
            list(sign).push({ a, b, s: (sign * s) / unit, at: world(c.x, j, (sign * s) / unit), fa: c.a.f, fb: c.b.f, ...(A.free[c.a.f] || B.free[c.b.f] ? { approx: true } : {}), ...(held ? { held: true } : {}) });
          }
        }
      }
    }
    out.seen = out.pairs;
    return answer();
  }
}
