/**
 * 이어 움직일 때 두 링크 사이의 길과 건너뛰기(621차의 linksweep.ts에서 뗌 — 순수, DOM 없음. 워커 move.worker.ts): 걸리는 데(linksweep.ts)와 가장 가까워지는 틈(linknear.ts)이 함께 쓴다.
 *
 * - 길(Way)은 기구의 걸음마다 곡선이 자세와 TOL의 1/200까지 맞을 때까지 나눈 이차식의 표다. 어느 점도 그동안 간 길보다 많이 다가올 수 없으므로 떨어진 만큼씩만 건너뛴다(comes · rings)
 * - 길이는 mm, 각은 라디안. 자세는 look으로 본 뒤에 읽는다
 */
import { between, type Flat, spot } from './movenear';
import type { Tree } from './movesweep';

// ───────────────────────── 두 링크 사이의 움직임 ─────────────────────────

/** 두 링크 사이의 자세: 돈 각과 기준점의 자리 */
export type Rel = readonly [t: number, x: number, y: number];
/** 자세의 표를 TOL의 이만큼까지 맞춘다 */
export const EXACT = 1 / 200;
/** 이만큼까지 다가가면 닿은 것이다(TOL의 몫) */
export const MEET = 1 / 100;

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
  /** 처음에서 s까지 기준점에서 rho 떨어진 점이 가는 길보다 짧지 않은 것 */
  gone(s: number, rho: number): number {
    const k = this.seek(s);
    return this.far[k]! + rho * this.spun[k]! + (s - this.S[k]!) * (this.V[k]! + rho * this.W[k]!);
  }
  /** 기준점에서 rho 떨어진 점이 s까지 room만큼 갈 수 없는 앞의 자세(처음부터도 그만큼 못 가면 −Infinity) */
  since(s: number, room: number, rho: number): number {
    const { S, far, spun } = this;
    const want = this.gone(s, rho) - room;
    if (want <= 0) return -Infinity;
    let [a, b] = [0, this.seek(s)];
    while (a < b) {
      const m = (a + b + 1) >> 1;
      if (far[m]! + rho * spun[m]! <= want) a = m;
      else b = m - 1;
    }
    return S[a]! + (want - far[a]! - rho * spun[a]!) / (this.V[a]! + rho * this.W[a]!);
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
export const G = new Float64Array(29);
const STILL = 13;
export function put(w: Way, a: Flat, s: number): void {
  w.look(s);
  lay(w, a);
}
/** 지금 보고 있는 자세에 놓는다 */
export function lay(w: Way, a: Flat): void {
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
export const U = new Float64Array(4);
/** lo ~ hi를 가는 동안 a가 b에 room 안으로 들어오는 처음(그보다 앞에는 확실히 없다). 들어오지 않으면 Infinity. eps는 닿은 것으로 볼 거리 */
export function comes(w: Way, a: Flat, b: Flat, lo: number, hi: number, room: number, eps: number): number {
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
export function aim(d: number): void {
  U[0] = (spot[0]! - spot[3]!) / d;
  U[1] = (spot[1]! - spot[4]!) / d;
  U[2] = (spot[2]! - spot[5]!) / d;
  U[3] = d;
}
/** 나무의 마디를 위에서 본 원 */
export const ring = (t: Tree, i: number): [x: number, y: number, r: number] => {
  const o = i * 6;
  const { box } = t;
  const [p, q] = [box[o + 1]! - box[o]!, box[o + 3]! - box[o + 2]!];
  return [box[o]! + p / 2, box[o + 2]! + q / 2, Math.hypot(p, q) / 2];
};
/** lo ~ hi를 가는 동안 두 원이 처음 가까워지는 때(거의 닿은 것은 닿은 것으로) */
export function rings(w: Way, [ax, ay, ar]: readonly [number, number, number], [bx, by, br]: readonly [number, number, number], lo: number, hi: number): number {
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
