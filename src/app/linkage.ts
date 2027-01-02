/**
 * 이어 움직이기의 셈(620차 — 순수, DOM 없음): 핀과 미끄럼으로 이어진 평면 기구에서 부품 하나를 끌 때 나머지가 놓이는 자세와, 더 갈 수 없는 데(죽는 점)와 두 갈래로 갈라지는 데를 찾는다.
 *
 * - 부품마다 자세는 평면의 셋(옮긴 둘과 돈 각)이고, 핀은 두 부품의 한 점이 같은 데 있다는 두 식, 미끄럼은 각이 같고 한 점이 그 선 위에 있다는 두 식이다. 끄는 부품의 자세는 끄는 값으로 정해진다
 * - 조립된 자세에서 이어지는 답만 따라간다. 걸음마다 「그 걸음 동안 내내, 지금 답의 둘레에 답이 꼭 하나」인 만큼만 간다: 지금 기울기의 역으로 지은 되풀이가 그 둘레를 제 안으로 줄여 보내는 만큼(줄임 사상).
 *   그래서 걸음 사이에 다른 갈래로 건너뛰지 않는다. 죽는 점에 다가가면 역이 끝없이 커져 걸음이 저절로 줄고, 넘어가지 않는다
 * - 멈춘 데가 죽는 점인지 갈라지는 데인지는 못 도는 쪽의 힘(왼쪽 영벡터 ℓ)으로 가른다. ℓ·∂F/∂s가 0이 아니면 그 자세를 지나면 답이 없다(더 못 감). 0이면 답이 둘로 갈라진다. 이음의 틈만으로도 넘어갈 수 있는 것은 갈라지는 것으로 친다
 * - 맞물림(622차)은 식 하나다: 두 톱니의 축을 함께 잡은 링크에서 볼 때 두 각이 넣은 비로 함께 돌고, 랙은 톱니가 돈 만큼 홈을 따라 간다. 각의 일차식이라 걸음을 줄이지 않는다
 * - 자유가 남는지(이음이 모자람) 넘치는지는 이음의 자리를 아무 데로나 흩어 놓고 센다: 지금 자세가 우연히 한 줄이어도 수는 달라지지 않는다
 *
 * 일의 양: 걸음마다 모르는 수(움직이는 부품의 세 배)의 세제곱. 걸음의 수는 범위 ÷ 걸음이고, 죽는 점 앞에서는 남은 거리의 로그만큼 더
 */
export type P2 = readonly [number, number];
/** 이음 하나. 링크의 번호: 0 가만히 있는 것, 1 끄는 것, 2부터 이어진 것. site가 같은 것은 한 축의 이음이다 */
export interface Join {
  kind: 'pin' | 'slide';
  a: number;
  b: number;
  site: number;
  at: P2;
  /** 미끄럼의 방향(단위) */
  dir?: P2;
}
/** 맞물림 하나(622차). a · b 맞물린 두 링크(랙이면 a가 톱니, b가 랙), c 두 축(랙이면 톱니의 축과 랙의 홈)을 함께 잡은 링크 */
export interface Gear {
  a: number;
  b: number;
  c: number;
  /** c에서 볼 때 a가 1라디안 돌면 b가 도는 각(바깥 물림은 음수). 랙이면 b가 dir 쪽으로 가는 길이 */
  k: number;
  rack?: { at: P2; dir: P2 };
}
export type Drive = { kind: 'turn'; at: P2 } | { kind: 'slide'; dir: P2 };
export interface Mech {
  /** 링크의 수(0과 1까지) */
  links: number;
  joins: readonly Join[];
  /** 맞물림들. 식과 open의 차례는 joins 뒤에 잇는다 */
  gears?: readonly Gear[];
  drive: Drive;
}
/** 링크의 자세: p → R(t)·p + (x, y) */
export interface Pose {
  x: number;
  y: number;
  t: number;
}
/** 남은 자유와 넘친 식의 수. loose는 자유가 남은 링크들 */
export interface Count {
  free: number;
  over: number;
  loose: number[];
}
/**
 * 한쪽으로 끝까지 간 것. stop이 없으면 물은 데까지 갔다. dead 더 못 감(죽는 점), fork 두 갈래로 갈라짐, lost 걸음이 너무 많아 그만둠.
 * open은 그 자세를 넘기려면 벌어져야 하는 이음들(joins의 차례, 그 뒤에 gears의 차례), run은 그때 저 혼자 움직이려 하는 링크들
 */
export interface Side {
  end: number;
  stop: 'dead' | 'fork' | 'lost' | null;
  open: number[];
  run: number[];
}
export interface Path {
  up: Side;
  down: Side;
  /** 걸음의 수(시험이 센다) */
  steps: number;
  /** 그 자세의 링크들(0부터). 간 데까지만 */
  at(s: number): Pose[];
  /** 끄는 값이 1만큼 갈 때 그 자세에서 링크들의 자세가 바뀌는 만큼(625차). 죽는 점이나 갈라지는 데라 정해지지 않으면 null */
  rate(s: number): Pose[] | null;
  /** 지나온 걸음의 자세들(작은 것부터) */
  knots: number[];
}

/** 이보다 크면 한 줄로 놓인 것으로 본다: 길이 100 mm에서 0.1 µm 어긋난 것과 꼭 맞은 것을 가르지 못하는 데 */
const STIFF = 1e3;
/** 끄는 쪽의 힘이 이보다 작으면 막히는 것이 아니라 갈라지는 것이다: 평행한 링크의 길이가 100만분의 1 어긋난 것이 0.002 */
const SLACK = 1e-3;
/** 기구 크기의 이만큼 벌어지면 다른 갈래로 넘어가는 데는 갈라지는 데다: 100 mm에 0.1 µm */
const HAIR = 1e-6;
/** 처음부터 이보다 크면 조립된 자리가 죽는 점이거나 갈라지는 데다 */
const SHUT = 1e5;
/** 가장 긴 걸음(라디안이나 기구 크기의 몫)과 걸음의 한도 */
const LONG = 0.04;
const MANY = 200000;
const TINY = 1e-13;

/** 행렬(행 우선 n×n)의 역. 풀리지 않으면 null */
function inverse(M: Float64Array, n: number): Float64Array | null {
  const A = Float64Array.from(M);
  const B = new Float64Array(n * n);
  for (let i = 0; i < n; i++) B[i * n + i] = 1;
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r * n + c]!) > Math.abs(A[p * n + c]!)) p = r;
    const d = A[p * n + c]!;
    if (!(Math.abs(d) > 1e-300)) return null;
    if (p !== c)
      for (let k = 0; k < n; k++) {
        [A[p * n + k], A[c * n + k]] = [A[c * n + k]!, A[p * n + k]!];
        [B[p * n + k], B[c * n + k]] = [B[c * n + k]!, B[p * n + k]!];
      }
    for (let k = 0; k < n; k++) {
      A[c * n + k] = A[c * n + k]! / d;
      B[c * n + k] = B[c * n + k]! / d;
    }
    for (let r = 0; r < n; r++) {
      const f = A[r * n + c]!;
      if (r === c || !f) continue;
      for (let k = 0; k < n; k++) {
        A[r * n + k] = A[r * n + k]! - f * A[c * n + k]!;
        B[r * n + k] = B[r * n + k]! - f * B[c * n + k]!;
      }
    }
  }
  return B.every(Number.isFinite) ? B : null;
}
const times = (M: Float64Array, n: number, v: ArrayLike<number>): Float64Array => Float64Array.from({ length: n }, (_, r) => { let s = 0; for (let c = 0; c < n; c++) s += M[r * n + c]! * v[c]!; return s; });
const turned = (M: Float64Array, n: number, v: ArrayLike<number>): Float64Array => Float64Array.from({ length: n }, (_, c) => { let s = 0; for (let r = 0; r < n; r++) s += M[r * n + c]! * v[r]!; return s; });
const unit = (v: Float64Array): Float64Array => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
const most = (v: ArrayLike<number>): number => { let m = 0; for (let i = 0; i < v.length; i++) m = Math.max(m, Math.abs(v[i]!)); return m; };
const dot = (a: ArrayLike<number>, b: ArrayLike<number>): number => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i]! * b[i]!; return s; };

/** 식과 그 기울기. 길이는 기구의 크기 L로 나눈 것, 미는 값도 L로 나눈 것 */
class Frame {
  readonly n: number;
  /** 식의 수 */
  readonly m: number;
  readonly L: number;
  private readonly c: P2[];
  /** 이음마다 두 부품의 점(링크의 가운데에서) */
  private readonly p: { j: Join; a: P2; b: P2; d: P2 }[];
  /** 맞물림마다: 랙이면 랙과 홈의 점, by는 식의 크기를 고르게 하는 몫 */
  private readonly g: { g: Gear; a: P2; b: P2; by: number }[];
  private readonly o: P2;
  private readonly way: P2 | null;
  constructor(mech: Mech) {
    const { joins, drive, links, gears = [] } = mech;
    this.n = 3 * (links - 2);
    this.m = 2 * joins.length + gears.length;
    const all = [...joins.map((j) => j.at), ...(drive.kind === 'turn' ? [drive.at] : [])];
    // 핀 하나에 랙뿐인 기구(굴러가는 수레)의 크기는 톱니의 반지름이다
    const size = all.reduce((m, p) => all.reduce((w, q) => Math.max(w, Math.hypot(p[0] - q[0], p[1] - q[1])), m), gears.reduce((m, g) => (g.rack ? Math.max(m, Math.abs(g.k)) : m), 0));
    this.L = size || 1;
    const by = (p: P2): P2 => [p[0] / this.L, p[1] / this.L];
    this.c = Array.from({ length: links }, (_, i): P2 => {
      const own = joins.filter((j) => j.a === i || j.b === i).map((j) => by(j.at));
      return own.length ? [own.reduce((s, q) => s + q[0], 0) / own.length, own.reduce((s, q) => s + q[1], 0) / own.length] : [0, 0];
    });
    this.p = joins.map((j) => {
      const at = by(j.at);
      const [a, b] = [j.a, j.b].map((i): P2 => [at[0] - this.c[i]![0], at[1] - this.c[i]![1]]) as [P2, P2];
      return { j, a, b, d: j.dir ?? [1, 0] };
    });
    this.g = gears.map((g) => {
      const at = g.rack ? by(g.rack.at) : ([0, 0] as const);
      const [a, b] = [g.b, g.c].map((i): P2 => [at[0] - this.c[i]![0], at[1] - this.c[i]![1]]) as [P2, P2];
      return { g, a, b, by: g.rack ? 1 : 1 / Math.max(1, Math.abs(g.k)) };
    });
    this.o = drive.kind === 'turn' ? by(drive.at) : [0, 0];
    this.way = drive.kind === 'slide' ? drive.dir : null;
  }
  /** 링크의 각과, 그 위의 점 p(가운데에서)의 자리 · 도는 쪽으로 밀리는 방향 */
  private point(i: number, p: P2, q: ArrayLike<number>, s: number): { w: P2; r: P2; t: number } {
    const [cx, cy] = this.c[i]!;
    if (!i) return { w: [cx + p[0], cy + p[1]], r: [0, 0], t: 0 };
    if (i === 1) {
      if (this.way) return { w: [cx + p[0] + this.way[0] * s, cy + p[1] + this.way[1] * s], r: [this.way[0], this.way[1]], t: 0 };
      const [c, k] = [Math.cos(s), Math.sin(s)];
      const [x, y] = [cx + p[0] - this.o[0], cy + p[1] - this.o[1]];
      const [u, v] = [c * x - k * y, k * x + c * y];
      return { w: [this.o[0] + u, this.o[1] + v], r: [-v, u], t: s };
    }
    const k = 3 * (i - 2);
    const [c, z] = [Math.cos(q[k + 2]!), Math.sin(q[k + 2]!)];
    const [u, v] = [c * p[0] - z * p[1], z * p[0] + c * p[1]];
    return { w: [cx + q[k]! + u, cy + q[k + 1]! + v], r: [-v, u], t: q[k + 2]! };
  }
  /** 식의 값을 돌려주고, 모르는 수에 대한 기울기를 J(m×n)에, 끄는 값에 대한 기울기를 S에 적는다 */
  look(q: ArrayLike<number>, s: number, J: Float64Array | null, S: Float64Array | null): Float64Array {
    const { n, m } = this;
    const F = new Float64Array(m);
    J?.fill(0);
    S?.fill(0);
    const put = (row: number, link: number, x: number, y: number, t: number, own: P2): void => {
      if (link > 1) {
        if (!J) return;
        const k = row * n + 3 * (link - 2);
        J[k] = J[k]! + x;
        J[k + 1] = J[k + 1]! + y;
        J[k + 2] = J[k + 2]! + t;
      } else if (link === 1 && S) S[row] = S[row]! + (this.way ? x * own[0] + y * own[1] : t);
    };
    this.p.forEach(({ j, a, b, d }, i) => {
      const [A, B] = [this.point(j.a, a, q, s), this.point(j.b, b, q, s)];
      const r = 2 * i;
      const D: P2 = [A.w[0] - B.w[0], A.w[1] - B.w[1]];
      if (j.kind === 'pin') {
        [F[r], F[r + 1]] = [D[0], D[1]];
        put(r, j.a, 1, 0, A.r[0], A.r);
        put(r + 1, j.a, 0, 1, A.r[1], A.r);
        put(r, j.b, -1, 0, -B.r[0], B.r);
        put(r + 1, j.b, 0, -1, -B.r[1], B.r);
        return;
      }
      const [c, k] = [Math.cos(B.t), Math.sin(B.t)];
      const u: P2 = [c * d[0] - k * d[1], k * d[0] + c * d[1]];
      F[r] = A.t - B.t;
      F[r + 1] = D[0] * u[1] - D[1] * u[0];
      const way = this.way;
      put(r, j.a, 0, 0, way && j.a === 1 ? 0 : 1, A.r);
      put(r, j.b, 0, 0, way && j.b === 1 ? 0 : -1, B.r);
      put(r + 1, j.a, u[1], -u[0], A.r[0] * u[1] - A.r[1] * u[0], A.r);
      put(r + 1, j.b, -u[1], u[0], -(B.r[0] * u[1] - B.r[1] * u[0]) + D[0] * u[0] + D[1] * u[1], B.r);
    });
    this.g.forEach(({ g, a, b, by }, i) => {
      const r = 2 * this.p.length + i;
      const [A, B] = [this.point(g.b, a, q, s), this.point(g.c, b, q, s)];
      const t = this.point(g.a, [0, 0], q, s).t - B.t;
      if (!g.rack) {
        F[r] = by * (A.t - B.t - g.k * t);
        put(r, g.b, 0, 0, by, [0, 0]);
        put(r, g.a, 0, 0, -by * g.k, [0, 0]);
        put(r, g.c, 0, 0, by * (g.k - 1), [0, 0]);
        return;
      }
      const k = g.k / this.L;
      const [c, z] = [Math.cos(B.t), Math.sin(B.t)];
      const u: P2 = [c * g.rack.dir[0] - z * g.rack.dir[1], z * g.rack.dir[0] + c * g.rack.dir[1]];
      const D: P2 = [A.w[0] - B.w[0], A.w[1] - B.w[1]];
      F[r] = D[0] * u[0] + D[1] * u[1] - k * t;
      put(r, g.b, u[0], u[1], A.r[0] * u[0] + A.r[1] * u[1], A.r);
      put(r, g.c, -u[0], -u[1], -(B.r[0] * u[0] + B.r[1] * u[1]) + D[1] * u[0] - D[0] * u[1] + k, B.r);
      put(r, g.a, 0, 0, -k, [0, 0]);
    });
    return F;
  }
  /**
   * 이 걸음 동안 내내 답이 둘레 안에 하나뿐인 가장 긴 걸음. inv는 지금 기울기의 역, w는 모르는 수마다의 빠르기(둘레는 w·ρ, ρ = 2.1·걸음).
   * 둘레 안에서 기울기가 바뀌는 만큼(식마다 bend·ρ + sway·걸음)에 역을 곱한 것이 반을 넘지 않게 한다. curl은 끄는 값만으로 식이 휘는 만큼
   */
  stride(q: ArrayLike<number>, s: number, inv: Float64Array, w: ArrayLike<number>): number {
    const { n, m } = this;
    const change = new Float64Array(m);
    const curl = new Float64Array(m);
    let long = LONG;
    const spin = this.way ? 0 : 1;
    // 미끄럼의 둘째 식과 랙의 식은 같은 꼴이다: 점 사이의 벡터와, b와 함께 도는 방향의 곱. 맞물린 톱니의 식은 곧아서 걸음을 줄이지 않는다
    const list = [...this.p.map(({ j, a, b }, i) => ({ j, a, b, pin: j.kind === 'pin', r: 2 * i, r1: 2 * i + 1 })), ...this.g.flatMap(({ g, a, b }, i) => (g.rack ? [{ j: { a: g.b, b: g.c }, a, b, pin: false, r: 0, r1: 2 * this.p.length + i }] : []))];
    list.forEach(({ j, a, b, pin, r, r1 }) => {
      const [A, B] = [this.point(j.a, a, q, s), this.point(j.b, b, q, s)];
      const arm = (link: number, p: P2): number => (link > 1 ? Math.hypot(p[0], p[1]) : 0);
      const turn = (link: number): number => (link > 1 ? w[3 * (link - 2) + 2]! : 0);
      const go = (link: number, p: P2): number => (link > 1 ? Math.hypot(w[3 * (link - 2)]!, w[3 * (link - 2) + 1]!) + arm(link, p) * turn(link) : 0);
      const fast = (link: number, x: { r: P2 }): number => (link === 1 ? Math.hypot(x.r[0], x.r[1]) : 0);
      const [ta, tb] = [turn(j.a), turn(j.b)];
      const bow = arm(j.a, a) * ta * ta + arm(j.b, b) * tb * tb;
      if (pin) {
        change[r] = change[r1] = 2.1 * bow;
        curl[r] = curl[r1] = spin * (fast(j.a, A) + fast(j.b, B));
        return;
      }
      const wide = go(j.a, a) + go(j.b, b) + fast(j.a, A) + fast(j.b, B);
      const far = Math.hypot(A.w[0] - B.w[0], A.w[1] - B.w[1]) + 0.1;
      long = Math.min(long, 0.045 / (wide || 1));
      change[r1] = 2.1 * (2 * wide * tb + bow + far * tb * tb) + (j.b === 1 ? spin * go(j.a, a) : 0) + fast(j.a, A) * tb;
      curl[r1] = spin * (fast(j.a, A) + (j.b === 1 ? 3 * fast(j.b, B) + far : 0));
    });
    let [near, bent] = [0, 0];
    for (let r = 0; r < n; r++) {
      let [x, y] = [0, 0];
      for (let c = 0; c < m; c++) {
        const k = Math.abs(inv[r * n + c]!);
        x += k * change[c]!;
        y += k * curl[c]!;
      }
      near = Math.max(near, x / w[r]!);
      bent = Math.max(bent, y / w[r]!);
    }
    return Math.min(long, 0.43 / (near || 1e-9), 0.3 / (bent || 1e-9));
  }
  /** 모르는 수 → 링크들의 자세(물은 단위) */
  poses(q: ArrayLike<number>, s: number): Pose[] {
    return this.c.map((c, i): Pose => {
      if (!i) return { x: 0, y: 0, t: 0 };
      const { w, t } = this.point(i, [-c[0], -c[1]], q, s);
      return { x: w[0] * this.L, y: w[1] * this.L, t };
    });
  }
  /** 모르는 수가 dq만큼씩 바뀔 때 링크들의 자세가 바뀌는 만큼(poses의 기울기). 미는 값은 L로 나눈 것이라 길이의 L과 지워진다 */
  rates(q: ArrayLike<number>, s: number, dq: ArrayLike<number>): Pose[] {
    const by = this.way ? 1 : this.L;
    return this.c.map((c, i): Pose => {
      if (!i) return { x: 0, y: 0, t: 0 };
      const { r } = this.point(i, [-c[0], -c[1]], q, s);
      if (i === 1) return { x: r[0] * by, y: r[1] * by, t: this.way ? 0 : 1 };
      const k = 3 * (i - 2);
      const t = dq[k + 2]!;
      return { x: (dq[k]! + r[0] * t) * by, y: (dq[k + 1]! + r[1] * t) * by, t: this.way ? t / this.L : t };
    });
  }
}

/** 가우스 소거의 계단꼴: 쓴 열들과, 남은 열(자유)마다의 영벡터 */
function nulls(M: number[][], n: number): { rank: number; free: number[][] } {
  const A = M.map((r) => [...r]);
  const used: number[] = [];
  let row = 0;
  for (let c = 0; c < n && row < A.length; c++) {
    let p = row;
    for (let r = row; r < A.length; r++) if (Math.abs(A[r]![c]!) > Math.abs(A[p]![c]!)) p = r;
    if (Math.abs(A[p]![c]!) < 1e-8) continue;
    [A[p], A[row]] = [A[row]!, A[p]!];
    const d = A[row]![c]!;
    A[row] = A[row]!.map((v) => v / d);
    for (let r = 0; r < A.length; r++) if (r !== row) { const f = A[r]![c]!; if (f) A[r] = A[r]!.map((v, k) => v - f * A[row]![k]!); }
    used.push(c);
    row++;
  }
  const free = Array.from({ length: n }, (_, c) => c).filter((c) => !used.includes(c)).map((c) => Array.from({ length: n }, (_, k) => (k === c ? 1 : used.includes(k) ? -A[used.indexOf(k)]![c]! : 0)));
  return { rank: row, free };
}
/** 이음의 자리를 흩어 놓고 센 남은 자유와 넘친 식. 미끄럼으로 이은 것끼리는 각이 같다 */
export function countOf({ links, joins, gears = [], drive }: Mech): Count {
  let seed = 20620;
  const rnd = (): number => { seed = (seed * 16807) % 2147483647; return (seed / 2147483647) * 2 - 1; };
  const root = Array.from({ length: links }, (_, i) => i);
  const top = (i: number): number => (root[i] === i ? i : top(root[i]!));
  for (const j of joins) if (j.kind === 'slide') root[Math.max(top(j.a), top(j.b))] = Math.min(top(j.a), top(j.b));
  const spin = Array.from({ length: links }, () => 2 * rnd());
  const spot = new Map<string, P2>();
  const arm = (i: number, site: number): P2 => {
    const key = `${i}|${site}`;
    const p = spot.get(key) ?? spot.set(key, [rnd(), rnd()]).get(key)!;
    const t = spin[top(i)]!;
    return [-Math.sin(t) * p[0] - Math.cos(t) * p[1], Math.cos(t) * p[0] - Math.sin(t) * p[1]];
  };
  const n = 3 * (links - 2);
  const rows: number[][] = [];
  const line = (...put: [link: number, x: number, y: number, t: number][]): void => {
    const r = new Array<number>(n).fill(0);
    for (const [i, x, y, t] of put) if (i > 1) { const k = 3 * (i - 2); r[k] = r[k]! + x; r[k + 1] = r[k + 1]! + y; r[k + 2] = r[k + 2]! + t; }
    rows.push(r);
  };
  for (const j of joins) {
    const [a, b] = [arm(j.a, j.site), arm(j.b, j.site)];
    if (j.kind === 'pin') {
      line([j.a, 1, 0, a[0]], [j.b, -1, 0, -b[0]]);
      line([j.a, 0, 1, a[1]], [j.b, 0, -1, -b[1]]);
    } else {
      const t = 3 * rnd();
      const u: P2 = [Math.cos(t), Math.sin(t)];
      line([j.a, 0, 0, 1], [j.b, 0, 0, -1]);
      line([j.a, u[1], -u[0], a[0] * u[1] - a[1] * u[0]], [j.b, -u[1], u[0], -(b[0] * u[1] - b[1] * u[0]) + rnd()]);
    }
  }
  for (const g of gears) {
    if (!g.rack) {
      line([g.b, 0, 0, 1], [g.a, 0, 0, -g.k], [g.c, 0, 0, g.k - 1]);
      continue;
    }
    const t = 3 * rnd();
    const u: P2 = [Math.cos(t), Math.sin(t)];
    const [b, c] = [arm(g.b, -1), arm(g.c, -1)];
    line([g.b, u[0], u[1], b[0] * u[0] + b[1] * u[1]], [g.c, -u[0], -u[1], -(c[0] * u[0] + c[1] * u[1]) + rnd() + g.k], [g.a, 0, 0, -g.k]);
  }
  void drive;
  const { rank, free } = nulls(rows, n);
  return { free: n - rank, over: rows.length - rank, loose: Array.from({ length: links - 2 }, (_, i) => i + 2).filter((i) => free.some((v) => [0, 1, 2].some((k) => Math.abs(v[3 * (i - 2) + k]!) > 1e-8))) };
}

interface Knot {
  s: number;
  q: Float64Array;
  /** 여기서 다음 걸음까지 내내 답이 하나뿐인 둘레: 끄는 값 하나에 모르는 수마다 이만큼(막힌 데를 바로 집은 마지막 걸음에는 없다) */
  w?: Float64Array;
  /** 갈라지는 데: 그 앞의 걸음에서 곧게 이은 것 */
  flat?: true;
}
/** 식이 모르는 수와 꼭 같은 기구를 0에서 lo와 hi까지 따라간다. 조립된 자세가 이미 죽는 점이거나 갈라지는 데면 null */
export function follow(mech: Mech, lo: number, hi: number): Path | null {
  const f = new Frame(mech);
  const { n } = f;
  const scale = mech.drive.kind === 'slide' ? f.L : 1;
  const [from, to] = [lo / scale, hi / scale];
  const J = new Float64Array(n * n);
  const S = new Float64Array(n);
  let steps = 0;
  /** 그 자리의 기울기의 역과 그 크기, 끄는 값에 대한 기울기 */
  const read = (q: Float64Array, s: number): { inv: Float64Array; beta: number; S: Float64Array } | null => {
    f.look(q, s, J, S);
    const inv = inverse(J, n);
    if (!inv) return null;
    let beta = 0;
    for (let r = 0; r < n; r++) { let sum = 0; for (let c = 0; c < n; c++) sum += Math.abs(inv[r * n + c]!); beta = Math.max(beta, sum); }
    return { inv, beta, S: Float64Array.from(S) };
  };
  /** s의 답을 guess에서 찾는다. q0의 둘레(모르는 수마다 reach) 안에서 모이지 않으면 null */
  const settle = (q0: Float64Array, s: number, guess: Float64Array, reach: ArrayLike<number>): Float64Array | null => {
    const q = Float64Array.from(guess);
    const out = (by: number, more: number): boolean => q.some((v, k) => Math.abs(v - q0[k]!) > by * reach[k]! + more);
    for (let i = 0; i < 30; i++) {
      const F = f.look(q, s, J, null);
      const inv = inverse(J, n);
      if (!inv) return null;
      const d = times(inv, n, F);
      for (let k = 0; k < n; k++) q[k] = q[k]! - d[k]!;
      if (out(1.5, 1e-12)) return null;
      if (most(d) < 1e-14 + 1e-15 * most(q) || (i > 6 && most(d) < 1e-11)) break;
    }
    return out(1, 1e-11) ? null : q;
  };
  /** 거의 막힌 자리의 두 영벡터와 그 세기 */
  const edge = (inv: Float64Array): { l: Float64Array; v: Float64Array } => {
    let l = unit(Float64Array.from({ length: n }, (_, i) => 1 + 0.37 * i));
    let v = l;
    for (let i = 0; i < 12; i++) {
      v = unit(times(inv, n, l));
      l = unit(turned(inv, n, v));
    }
    return { l, v };
  };
  /** 테를 두른 행렬의 역: 마지막 수가 0이면 꼭 막힌 것이고, 마지막 줄이 왼쪽 영벡터다 */
  const rim = (q: Float64Array, s: number, l: Float64Array, v: Float64Array): Float64Array | null => {
    f.look(q, s, J, S);
    const B = new Float64Array((n + 1) * (n + 1));
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) B[r * (n + 1) + c] = J[r * n + c]!;
      B[r * (n + 1) + n] = l[r]!;
      B[n * (n + 1) + r] = v[r]!;
    }
    return inverse(B, n + 1);
  };
  const dead = (q: Float64Array, s: number, l: Float64Array, v: Float64Array): number => rim(q, s, l, v)?.[(n + 1) * (n + 1) - 1] ?? 0;
  /** 막힌 데에서 끄는 쪽의 힘: 끄는 값의 기울기 가운데 이음을 벌리는 몫 */
  const pullAt = ({ q, s }: Knot, l: Float64Array, v: Float64Array): number => {
    const own = rim(q, s, l, v)?.subarray(n * (n + 1), n * (n + 1) + n);
    return own ? Math.abs(dot(unit(Float64Array.from(own)), S)) / (most(S) || 1) : 0;
  };
  /** 죽는 점을 꼭 집는다: F = 0과 막힘 = 0을 함께 푼다 */
  const pin = (q0: Float64Array, s0: number, l: Float64Array, v: Float64Array): Knot | null => {
    const z = Float64Array.from([...q0, s0]);
    const w = n + 1;
    for (let i = 0; i < 12; i++) {
      const q = z.subarray(0, n) as Float64Array;
      const s = z[n]!;
      const g = dead(q, s, l, v);
      const M = new Float64Array(w * w);
      const F = f.look(q, s, J, S);
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) M[r * w + c] = J[r * n + c]!;
        M[r * w + n] = S[r]!;
      }
      for (let c = 0; c < w; c++) {
        const e = 1e-6;
        const [p, m] = [Float64Array.from(z), Float64Array.from(z)];
        p[c] = p[c]! + e;
        m[c] = m[c]! - e;
        M[n * w + c] = (dead(p.subarray(0, n) as Float64Array, p[n]!, l, v) - dead(m.subarray(0, n) as Float64Array, m[n]!, l, v)) / (2 * e);
      }
      const inv = inverse(M, w);
      if (!inv) return null;
      const d = times(inv, w, [...F, g]);
      for (let k = 0; k < w; k++) z[k] = z[k]! - d[k]!;
      if (most(d) > 1e-10) continue;
      const q2 = Float64Array.from(z.subarray(0, n));
      return most(f.look(q2, z[n]!, null, null)) < 1e-9 ? { s: z[n]!, q: q2 } : null;
    }
    // 갈라지는 데에서는 더디게 모인다: 다른 길로 집는다
    return null;
  };
  const start: Knot = { s: 0, q: new Float64Array(n) };
  const first = n ? read(start.q, 0) : null;
  if (n && (!first || first.beta > SHUT)) return null;

  const walk = (end: number): { knots: Knot[]; side: Side } => {
    const way = Math.sign(end);
    const knots = [start];
    const done = (stop: Side['stop'] = null, l?: Float64Array, v?: Float64Array): { knots: Knot[]; side: Side } => ({
      knots,
      side: {
        end: knots[knots.length - 1]!.s * scale, stop,
        open: l ? [...mech.joins.flatMap((_, i) => (Math.hypot(l[2 * i]!, l[2 * i + 1]!) > 1e-3 ? [i] : [])), ...(mech.gears ?? []).flatMap((_, i) => (Math.abs(l[2 * mech.joins.length + i]!) > 1e-3 ? [mech.joins.length + i] : []))] : [],
        run: v ? Array.from({ length: n / 3 }, (_, i) => i + 2).filter((i) => Math.hypot(v[3 * i - 6]!, v[3 * i - 5]!, v[3 * i - 4]!) > 1e-3) : [],
      },
    });
    if (!way) return done();
    let { s, q } = start;
    let stiff = Math.max(STIFF, 10 * (first?.beta ?? 0));
    let ball: Float64Array | undefined;
    let split: { at: number; by: number; l: Float64Array; v: Float64Array } | null = null;
    while (way * (end - s) > 0) {
      if (++steps > MANY) return done('lost');
      const x = n ? read(q, s) : null;
      if (n && !x) return done('fork');
      // 갈라지는 데로 본 자세를 지나쳤다: 두 갈래를 잇는 데 벌어져야 하는 길이가 파일의 끝자리만큼이면 거기서 멈추고, 그보다 크면 식대로 지나간다
      if (split && way * (s - split.at) > split.by) {
        const { l, v } = split;
        const k = knots.reduce((m, c) => (Math.abs(c.s - split!.at) < Math.abs(m.s - split!.at) ? c : m));
        const e = 1e-4;
        const bend = Math.abs(dead(k.q.map((c, i) => c + e * v[i]!), k.s, l, v) - dead(k.q.map((c, i) => c - e * v[i]!), k.s, l, v)) / (2 * e);
        if (dead(k.q, k.s, l, v) ** 2 < 2 * bend * HAIR) {
          while (way * (knots[knots.length - 1]!.s - split.at) >= 0 && knots.length > 1) knots.pop();
          return done('fork', l, v);
        }
        split = null;
        stiff = Infinity;
      }
      if (stiff === Infinity && x && x.beta < STIFF / 3) stiff = STIFF;
      if (x && x.beta > stiff) {
        const { l, v } = edge(x.inv);
        // 꼭 막히는 데를 집는다. 거기서 끄는 쪽의 힘이 남아 있으면 더 못 가고, 없으면 갈라진다
        const got = split ? null : pin(q, s, l, v);
        if (got && way * (got.s - s) >= -TINY && way * (got.s - s) < 0.01 && most(got.q.map((c, i) => c - q[i]!)) < 0.1 && pullAt(got, l, v) > SLACK) {
          if (way * (end - got.s) > 0) {
            knots.push(got);
            return done('dead', l, v);
          }
          stiff = Infinity;
        } else {
          // 곧게 지나가는 갈래에서는 막힘의 세기와 끄는 쪽의 힘이 함께 곧게 줄어든다: 0이 되는 데까지 잇는다
          // 남은 거리만큼은 떨어진 걸음과 이어야 끝자리의 어긋남이 커지지 않는다
          const g1 = dead(q, s, l, v);
          let [back, at] = [knots[0]!, s];
          for (let i = knots.length - 2; i >= 0; i--) {
            back = knots[i]!;
            const g0 = dead(back.q, back.s, l, v);
            at = g0 === g1 ? s : s + (g1 * (s - back.s)) / (g0 - g1);
            if (Math.abs(s - back.s) >= Math.abs(at - s)) break;
          }
          const [p1, p0] = [dot(l, x.S), (f.look(back.q, back.s, null, S), dot(l, S))];
          const left = Math.abs(p1 + ((p1 - p0) * (at - s)) / (s - back.s || 1));
          if (way * (at - s) >= 0 && way * (at - s) < 0.05 && left < SLACK * most(x.S)) {
            if (way * (end - at) <= 0) stiff = Infinity;
            else if (stiff >= 1e5) {
              const go = times(x.inv, n, x.S);
              knots.push({ s: at, q: q.map((c, k) => c - go[k]! * (at - s)), flat: true });
              return done('fork', l, v);
            } else [split, stiff] = [{ at, by: 0.1 * Math.abs(at - s), l, v }, 1e5];
          } else if (stiff >= 1e7) return done(split ? 'fork' : 'dead', l, v);
          else stiff *= 10;
        }
      }
      const go = x && times(x.inv, n, x.S);
      const top = go ? most(go) : 0;
      // 끄는 것과 이어져 있지 않은 것처럼 거의 멈춘 것도 조금은 움직일 수 있는 것으로 둔다
      const w = go?.map((v) => Math.max(Math.abs(v), 0.05 * top, 1e-3));
      let h = x ? f.stride(q, s, x.inv, w!) : LONG;
      let next: Float64Array | null = null;
      for (let i = 0; i < 20 && !next; i++, h /= 2) {
        const t = way * (end - s) <= h ? end : s + way * h;
        next = go ? settle(q, t, q.map((c, k) => c - go[k]! * (t - s)), w!.map((v) => 2.1 * v * Math.abs(t - s))) : new Float64Array(0);
        if (next) s = t;
      }
      // 더 다가가도 수의 끝자리가 바뀌지 않는다
      if (x && h < 1e-15) {
        const { l, v } = edge(x.inv);
        return done(split || Math.abs(dot(l, x.S)) < SLACK * most(x.S) ? 'fork' : 'dead', l, v);
      }
      if (w) ball = w.map((v) => 2.1 * v);
      if (!next) return done('lost');
      // 둘레는 걸음을 시작한 데의 것이다. 처음(0)의 것은 두 쪽이 다르다
      knots[knots.length - 1] = { ...knots[knots.length - 1]!, ...(ball ? { w: ball } : {}) };
      q = next;
      knots.push({ s, q });
    }
    return done();
  };
  const [up, down] = [walk(Math.max(0, to)), walk(Math.min(0, from))];
  const [least, last] = [down.knots[down.knots.length - 1]!.s, up.knots[up.knots.length - 1]!.s];
  /** 그 자세의 모르는 수 */
  const where = (v: number): { q: ArrayLike<number>; s: number } => {
    const s = Math.min(last, Math.max(least, v / scale));
    const list = (s < 0 ? down : up).knots;
    let [a, b] = [0, list.length - 1];
    while (b - a > 1) {
      const m = (a + b) >> 1;
      if (Math.abs(list[m]!.s) <= Math.abs(s)) a = m;
      else b = m;
    }
    const [k, far] = [list[a]!, list[b]!];
    if (!n || s === k.s) return { q: k.q, s };
    if (s === far.s) return { q: far.q, s };
    const by = Math.abs(s - k.s);
    const line = k.q.map((c, i) => c + ((far.q[i]! - c) * by) / Math.abs(far.s - k.s));
    if (far.flat) return { q: line, s };
    const wide = 2 * most(far.q.map((c, i) => c - k.q[i]!)) + 1e-9;
    return { q: settle(k.q, s, line, k.w?.map((v) => v * by) ?? k.q.map(() => wide)) ?? line, s };
  };
  return {
    up: up.side, down: down.side, steps, knots: [...down.knots.slice(1).reverse(), ...up.knots].map((k) => k.s * scale),
    at: (v) => {
      const { q, s } = where(v);
      return f.poses(q, s);
    },
    rate: (v) => {
      const { q, s } = where(v);
      const x = n ? read(Float64Array.from(q), s) : null;
      if (n && !x) return null;
      const out = f.rates(q, s, x ? times(x.inv, n, x.S).map((c) => -c) : []);
      return out.every((p) => Number.isFinite(p.x + p.y + p.t)) ? out : null;
    },
  };
}

/** 두 링크가 나눠 가진 이음: 핀이면 그 점, 미끄럼이면 그쪽 */
export type Shared = { kind: 'turn'; at: readonly [number, number]; gap: number } | { kind: 'slide'; dir: readonly [number, number]; gap: number };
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
