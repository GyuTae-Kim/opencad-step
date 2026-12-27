/**
 * 들어 올릴 때의 셈(610차 — 순수, DOM 없음): 걸 자리들을 한 훅이나 들보에 줄로 매달면 물건이 얼마나 기울어 멈추는지, 줄마다 얼마를 받는지. 길이는 mm, 무게는 kg, 힘은 N이다.
 *
 * - 훅의 자리를 물건의 좌표에서 본다. 줄은 늘어나지 않고 당기기만 하니 훅은 걸 자리마다 줄 길이의 공 안에 있고, 매달린 물건은 무게중심이 훅에서 가장 멀어지는 데(가장 낮은 자세)에서 멈춘다.
 *   물건을 바로 놓은 채 줄을 팽팽하게 당긴 자리에서 시작해 그 데까지 따라간다: 줄 하나나 둘에 매달려 도는 것과, 돌다가 다른 줄이 팽팽해지는 것이 식으로 풀린다. 수를 대어 찾지 않는다
 * - 들보는 수평을 지키고 줄은 곧게 내려온다고 본다. 물건의 좌표에서 위쪽 v가 도는 것으로 보면, 들보의 높이는 줄마다의 (걸 자리 · v + 길이) 가운데 가장 작은 것이고 무게중심이 거기서 가장 멀어지는 v에서 멈춘다
 * - 줄이 셋보다 많으면 어느 줄이 늘어지는지 모르고, 넷이 다 팽팽하면 나눠 받는 힘도 하나로 정해지지 않는다. 줄의 길이가 저마다 제 길이와 PLAY만큼 긴 것 사이의 아무 값일 때 줄 셋 · 둘 · 하나로 버티는 자세를 모두 보아 줄마다의 가장 큰 힘을 낸다(네 줄이면 대개 마주 보는 두 줄이 다 받는 것). 셋도 같다.
 *   길이를 촘촘히 바꾸어 보지 않고, 그 자세들이 이루는 자리의 귀만 본다(`corners`)
 * - 가만히 매달린 것만 본다. 흔들림 · 바람 · 걸이와 줄의 세기는 모른다
 * 하는 일의 양: 걸 자리가 넷이면 열다섯 번 몇 걸음씩과 귀 몇백 곳(1 ms), 30° 넘게 기울 수 있으면 사이의 자리까지 만 곳 안팎(13 ms)
 */
export type V3 = [number, number, number];
export const G0 = 9.80665;
/** 줄의 길이가 이만큼(몫) 다를 수 있다고 본다. 이 안에서 늘어질 수 있는 줄은 받지 않는 것으로도 셈한다 */
export const PLAY = 0.02;
/** 이보다 많이 기울 수 있으면(라디안) 줄의 길이를 귀와 귀 사이의 일곱 군데에서도 본다 */
const STEEP = Math.PI / 6;

export interface Rig {
  hang: 'hook' | 'beam';
  /** 걸 자리마다의 줄의 길이 */
  long: readonly number[];
}
/** few 걸 자리 없음 · many 넷보다 많음 · same 같은 자리에 둘 · short 줄이 짧아 한 훅에서 만나지 못함 · long 길이가 0보다 크지 않음 */
export type LiftFault = 'few' | 'many' | 'same' | 'short' | 'long';
export interface Pull {
  /** 이 자세에서 줄이 당기는 힘(N). 늘어졌으면 0, 하나로 정해지지 않으면(넷이 다 팽팽함) null */
  now: number | null;
  /** 늘어진 길이(mm) */
  gap: number;
  /** 줄의 길이가 조금 다를 때까지 보아 가장 큰 힘과, 그때 줄의 방향(물건의 좌표, 걸 자리에서 위로) · 수평에서의 각(라디안) */
  most: number;
  way: V3;
  slope: number;
}
export interface Hang {
  /** 멈춘 자세에서 위쪽(물건의 좌표)과, 바로 놓았을 때와의 각(라디안) */
  up: V3;
  tilt: number;
  /** 줄의 길이가 조금 다를 때까지 보아 가장 크게 기우는 각 */
  most: number;
  /** 훅의 자리(물건의 좌표). 들보면 null */
  hook: V3 | null;
  pulls: Pull[];
  /** 걸 자리가 둘(이나 하나)일 때 무게중심에서 그 줄까지의 거리: 짧으면 조금만 밀려도 돈다 */
  arm: number | null;
  /** 그 거리가 없어 어느 자세에서도 멈춘다 */
  loose: boolean;
  /** 무게중심이 가장 높은 걸 자리보다 높은 만큼(멈춘 자세에서). 낮으면 음수 */
  above: number;
}

export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
export const unit = (a: V3): V3 => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const angleOf = (a: V3, b: V3): number => Math.atan2(len(cross(a, b)), dot(a, b));
const flat = (a: V3, n: V3): V3 => add(a, n, -dot(a, n));
/** n에 수직인 아무 방향 */
const aside = (n: V3): V3 => unit(cross(n, Math.abs(n[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0]));

interface Ball {
  p: V3;
  l: number;
}
/** 두 공이 만나는 원: 가운데 · 축 · 반지름. 만나지 않으면 null */
function ring(a: Ball, b: Ball): { c: V3; e: V3; h: number } | null {
  const w = sub(b.p, a.p);
  const d = len(w);
  const s = ((a.l - b.l) * (a.l + b.l) + d * d) / (2 * d);
  const h2 = (a.l - s) * (a.l + s);
  const e = unit(w);
  // 끝이 맞닿은 것(줄이 한 줄로 팽팽함)은 반올림만큼 모자라도 받는다
  return h2 < -1e-9 * a.l * a.l ? null : { c: add(a.p, e, s), e, h: Math.sqrt(Math.max(0, h2)) };
}
/** v = Σ λ_i n_i + w: n들에 수직인 나머지 w와 λ. n들이 서로 기대면 null */
function split(v: V3, n: readonly V3[]): { k: number[]; w: V3 } | null {
  // 그람-슈미트로 세워 풀고 되돌린다
  const q: V3[] = [];
  const r: number[][] = [];
  for (const x of n) {
    let y = x;
    const row: number[] = [];
    for (let pass = 0; pass < 2; pass++) q.forEach((u, i) => {
      const c = dot(y, u);
      row[i] = (row[i] ?? 0) + c;
      y = add(y, u, -c);
    });
    const l = len(y);
    if (l < 1e-9 * len(x)) return null;
    row.push(l);
    r.push(row);
    q.push(unit(y));
  }
  const b = q.map((u) => dot(v, u));
  const k = b.map(() => 0);
  for (let i = n.length - 1; i >= 0; i--) {
    let s = b[i]!;
    for (let j = i + 1; j < n.length; j++) s -= r[j]![i]! * k[j]!;
    k[i] = s / r[i]![i]!;
  }
  return { k, w: q.reduce((w, u) => add(w, u, -dot(w, u)), v) };
}
const subsets = (n: number, most: number): number[][] => Array.from({ length: 1 << n }, (_, m) => Array.from({ length: n }, (_x, i) => i).filter((i) => m & (1 << i))).filter((s) => s.length <= most).sort((a, b) => a.length - b.length);

/** 공들의 안에서 u 쪽으로 가장 높은 점. 안이 비었으면 null */
function topOf(balls: readonly Ball[], u: V3, slack: number): V3 | null {
  let best: V3 | null = null;
  for (const s of subsets(balls.length, 3)) {
    if (!s.length) continue;
    const [a, b, c] = s.map((i) => balls[i]!);
    const list: V3[] = [];
    if (!b) list.push(add(a!.p, u, a!.l));
    else {
      const o = ring(a!, b);
      if (!o) continue;
      if (!c) {
        const w = flat(u, o.e);
        list.push(add(o.c, len(w) > 1e-12 ? unit(w) : aside(o.e), o.h));
      } else for (const t of meets(o, aside(o.e), c)) list.push(on(o, aside(o.e), t));
    }
    for (const p of list) if (balls.every((q) => len(sub(p, q.p)) <= q.l + slack) && (!best || dot(p, u) > dot(best, u))) best = p;
  }
  return best;
}
const on = (o: { c: V3; e: V3; h: number }, x: V3, t: number): V3 => add(add(o.c, x, o.h * Math.cos(t)), cross(o.e, x), o.h * Math.sin(t));
/** 원 위에서 공 q의 겉과 만나는 각들(x에서 잰 0 ~ 2π) */
function meets(o: { c: V3; e: V3; h: number }, x: V3, q: Ball): number[] {
  const w = sub(o.c, q.p);
  const lw = len(w);
  // |w|² + h² + 2h(w·x cos t + w·y sin t) = l²
  const [P, Q] = [2 * o.h * dot(w, x), 2 * o.h * dot(w, cross(o.e, x))];
  const K = (q.l - lw) * (q.l + lw) - o.h * o.h;
  const m = Math.hypot(P, Q);
  if (!(m > 0) || Math.abs(K) > m * (1 + 1e-12)) return [];
  const [mid, by] = [Math.atan2(Q, P), Math.acos(Math.max(-1, Math.min(1, K / m)))];
  return [mid - by, mid + by].map((t) => ((t % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI));
}

/** k0 + k1 cos t + k2 sin t가 0 위에서 0 밑으로 내려가는 첫 각(0보다 크고 한 바퀴 안). 없으면 ∞ */
function falls([k0, k1, k2]: V3): number {
  const m = Math.hypot(k1, k2);
  if (!(m > 0) || Math.abs(k0) >= m) return Infinity;
  const [mid, by] = [Math.atan2(k2, k1), Math.acos(-k0 / m)];
  const t = (((mid + by) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  return t > 1e-9 ? t : Infinity;
}

/** 훅이 멈추는 자리와 팽팽한 줄들 */
function settle(balls: readonly Ball[], g: V3, u: V3): { h: V3; taut: number[]; loose: boolean } | null {
  const big = balls.reduce((m, b) => Math.max(m, b.l), 0);
  const slack = Math.max(1e-9, 1e-13 * big);
  let h = topOf(balls, u, slack * 10);
  if (!h) return null;
  for (let step = 0; step < 60; step++) {
    const v = sub(h, g);
    const lv = len(v);
    const taut = balls.flatMap((b, i) => (len(sub(h!, b.p)) >= b.l - slack * 100 ? [i] : []));
    const n = taut.map((i) => unit(sub(h!, balls[i]!.p)));
    const tol = 1e-9 * lv + slack;
    // 팽팽한 줄들이 막는 쪽을 뺀, 무게중심에서 멀어지는 방향
    let way: { s: number[]; w: V3 } | null = null;
    for (const s of subsets(taut.length, 3)) {
      const x = s.length ? split(v, s.map((i) => n[i]!)) : { k: [], w: v };
      if (!x || x.k.some((k) => k < -tol) || n.some((q, i) => !s.includes(i) && dot(x.w, q) > tol)) continue;
      way = { s: s.map((i) => taut[i]!), w: x.w };
      break;
    }
    if (!way) return { h, taut, loose: false };
    const s = way.s.map((i) => balls[i]!);
    const others = balls.filter((b) => !s.includes(b));
    /** 원을 따라 x에서 e의 쪽으로 end까지 가다 처음 팽팽해지는 다른 줄 */
    const along = (o: { c: V3; e: V3; h: number }, x: V3, end: number): V3 => {
      let t = end;
      for (const q of others)
        for (const m of meets(o, x, q)) {
          // 그 자리에서 바깥으로 나가는 것만
          const out = dot(cross(o.e, sub(on(o, x, m), o.c)), sub(on(o, x, m), q.p)) > 0;
          if (out && m < t && m > 1e-10) t = m;
        }
      return on(o, x, t);
    };
    if (s.length === 1) {
      const a = s[0]!;
      const x = unit(sub(h, a.p));
      const to = sub(a.p, g);
      // 걸 자리가 바로 무게중심이면 어디서나 멈춘다
      if (len(to) <= tol) return { h, taut, loose: true };
      const end = angleOf(x, to);
      if (end < 1e-10) return { h, taut, loose: false };
      const turn = cross(x, to);
      h = along({ c: a.p, e: len(turn) > 1e-12 * len(to) ? unit(turn) : aside(x), h: a.l }, x, end);
    } else if (s.length === 2) {
      const o = ring(s[0]!, s[1]!)!;
      const arm = flat(sub(o.c, g), o.e);
      if (len(arm) <= tol || o.h <= tol) return { h, taut, loose: len(arm) <= tol };
      const x = unit(flat(sub(h, o.c), o.e));
      const end = angleOf(x, arm);
      if (end < 1e-10) return { h, taut, loose: false };
      const e = dot(cross(x, arm), o.e) < 0 ? ([0 - o.e[0], 0 - o.e[1], 0 - o.e[2]] as V3) : o.e;
      // 돌다가 한 줄이 받지 않게 되면 거기서 다른 줄에만 매달린다: v의 n_j 몫이 0이 되는 각. 원 위에서 cos과 sin의 일차식이다
      const y = cross(e, x);
      const [a, b] = [s[0]!, s[1]!];
      const mix = dot(sub(h, a.p), sub(h, b.p));
      /** (h − g) · (h − q)를 [상수, cos, sin]으로 */
      const line = (q: V3): V3 => {
        const [m, k] = [sub(o.c, g), sub(o.c, q)];
        return [dot(m, k) + o.h * o.h, o.h * (dot(x, m) + dot(x, k)), o.h * (dot(y, m) + dot(y, k))];
      };
      const [A, B] = [line(a.p), line(b.p)];
      const stops = [[A, B, b.l], [B, A, a.l]].map(([p, q, l]) => falls((p as V3).map((v, i) => v - ((q as V3)[i]! * mix) / ((l as number) * (l as number))) as V3));
      h = along({ ...o, e }, x, Math.min(end, ...stops));
    } else if (!s.length) {
      // 훅이 무게중심보다 낮다: 줄이 늘어진 채 물건이 넘어간다
      const w = unit(v);
      let t = Infinity;
      for (const q of balls) {
        const a = sub(h, q.p);
        const k = dot(a, w);
        t = Math.min(t, -k + Math.sqrt(Math.max(0, k * k + (q.l - len(a)) * (q.l + len(a)))));
      }
      if (!(t > slack)) return { h, taut, loose: false };
      h = add(h, w, t);
    } else return { h, taut, loose: false };
  }
  return { h, taut: balls.flatMap((b, i) => (len(sub(h!, b.p)) >= b.l - slack * 100 ? [i] : [])), loose: false };
}

/** 들보: 위쪽이 멈추는 방향과 팽팽한 줄들, 그 줄들이 나눠 받는 몫. a는 무게중심에서 본 걸 자리 */
function settleBeam(a: readonly V3[], l: readonly number[], up: V3): { v: V3; taut: number[]; part: Map<number, number>; loose: boolean } {
  const size = a.reduce((m, p) => Math.max(m, len(p)), 0);
  const tol = 1e-9 * size;
  let v = up;
  const high = (i: number, w: V3): number => dot(a[i]!, w) + l[i]!;
  for (let step = 0; ; step++) {
    const low = a.reduce((m, _, i) => Math.min(m, high(i, v)), Infinity);
    const taut = a.flatMap((_, i) => (high(i, v) <= low + 1e-8 * size ? [i] : []));
    const p = taut.map((i) => flat(a[i]!, v));
    // 팽팽한 줄들의 기울기를 섞은 것 가운데 가장 짧은 것: 들보의 높이가 가장 빨리 느는 쪽
    let way: { s: number[]; k: number[]; w: V3 } | null = null;
    for (const s of subsets(taut.length, 3)) {
      const q = s.map((i) => p[i]!);
      const got = q.length === 1 ? [1] : q.length === 2 ? blend2(q[0]!, q[1]!) : q.length === 3 ? blend3(q[0]!, q[1]!, q[2]!, v) : null;
      if (!got || got.some((x) => x < -1e-9)) continue;
      const w = q.reduce<V3>((m, x, i) => add(m, x, got[i]!), [0, 0, 0]);
      if (p.some((x) => dot(x, w) < dot(w, w) - tol * size * 10)) continue;
      way = { s: s.map((i) => taut[i]!), k: got, w };
      break;
    }
    const s = way?.s ?? taut.slice(0, 1);
    const part = new Map(s.map((i, k) => [i, way?.k[k] ?? 1]));
    if (!way || step > 60 || (len(way.w) <= tol * 10 && s.length === 3)) return { v, taut, part, loose: false };
    /** v가 도는 원: 줄 하나면 큰 원, 둘이면 두 줄이 함께 팽팽한 원 */
    let o: { c: V3; e: V3; h: number };
    let to: V3;
    let most = Infinity;
    if (s.length === 1) {
      to = a[s[0]!]!;
      if (len(to) <= tol) return { v, taut, part, loose: true };
      const turn = cross(v, to);
      o = { c: [0, 0, 0], e: len(turn) > 1e-12 * len(to) ? unit(turn) : aside(v), h: 1 };
    } else if (s.length === 2) {
      const [i, k] = [s[0]!, s[1]!];
      const e = unit(sub(a[i]!, a[k]!));
      const c = add([0, 0, 0], e, dot(v, e));
      to = flat(a[i]!, e);
      const h = len(sub(v, c));
      if (len(to) <= tol || h < 1e-9) return { v, taut, part, loose: len(to) <= tol };
      const x = unit(sub(v, c));
      o = { c, e: dot(cross(x, to), e) < 0 ? [0 - e[0], 0 - e[1], 0 - e[2]] : e, h };
      // 돌다가 한 줄이 받지 않게 되는 데: 두 기울기를 잇는 선분의 끝이 원점에 가장 가까워지는 각
      const y = cross(o.e, x);
      const D = sub(a[k]!, a[i]!);
      const same = dot(D, v);
      const slip = (p: V3, w: number): number => falls([w * (dot(p, D) - dot(p, c) * same), -w * h * dot(p, x) * same, -w * h * dot(p, y) * same]);
      most = Math.min(slip(a[i]!, -1), slip(a[k]!, 1));
    } else return { v, taut, part, loose: false };
    const x = unit(sub(v, o.c));
    const y = cross(o.e, x);
    let end = angleOf(x, to);
    if (end < 1e-10) return { v, taut, part, loose: false };
    end = Math.min(end, most);
    for (let j = 0; j < a.length; j++) {
      if (s.includes(j)) continue;
      // (a_j − a_s) · v(t) = l_s − l_j
      const w = sub(a[j]!, a[s[0]!]!);
      const [P, Q, K] = [o.h * dot(w, x), o.h * dot(w, y), l[s[0]!]! - l[j]! - dot(w, o.c)];
      const m = Math.hypot(P, Q);
      if (!(m > 0) || Math.abs(K) > m) continue;
      const [mid, by] = [Math.atan2(Q, P), Math.acos(K / m)];
      for (const t0 of [mid - by, mid + by]) {
        const t = ((t0 % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
        // j가 먼저 팽팽해지는 쪽으로 지나는 것만
        if (t > 1e-10 && t < end && Q * Math.cos(t) - P * Math.sin(t) < 0) end = t;
      }
    }
    v = unit(add(add(o.c, x, o.h * Math.cos(end)), y, o.h * Math.sin(end)));
  }
}
/** 두 점을 잇는 선분에서 원점에 가장 가까운 점의 몫 */
function blend2(p: V3, q: V3): number[] | null {
  const d = sub(q, p);
  const dd = dot(d, d);
  if (!(dd > 0)) return null;
  const t = -dot(p, d) / dd;
  return t < 0 || t > 1 ? null : [1 - t, t];
}
/** 원점이 세 점(v에 수직인 평면 위)의 삼각형 안이면 그 몫 */
function blend3(p: V3, q: V3, r: V3, v: V3): number[] | null {
  const [a, b, c] = [dot(cross(q, r), v), dot(cross(r, p), v), dot(cross(p, q), v)];
  const s = a + b + c;
  const wide = Math.max(dot(p, p), dot(q, q), dot(r, r));
  return Math.abs(s) < 1e-9 * wide ? null : [a / s, b / s, c / s];
}

/** 물건이 기운 한 자세: 위쪽, 걸 자리에서 줄의 방향, 거기까지 닿는 데 드는 줄의 길이 */
interface Pose {
  v: V3;
  to: (i: number) => V3;
  need: (i: number) => number;
}
const hookPose = (points: readonly V3[], g: V3, h: V3): Pose => ({ v: unit(sub(h, g)), to: (i) => unit(sub(h, points[i]!)), need: (i) => len(sub(h, points[i]!)) });
/** 줄 i의 길이가 l인 들보 */
const beamPose = (points: readonly V3[], v: V3, i: number, l: number): Pose => ({ v, to: () => v, need: (k) => l + dot(sub(points[i]!, points[k]!), v) });
/** 줄 s만으로 버틸 때 저마다 받는 몫(줄이 당기는 힘 ÷ 무게). 그 줄들로는 멈추지 않거나 밀어야 하면 null */
function shares(points: readonly V3[], g: V3, x: Pose, s: readonly number[], beam: boolean): number[] | null {
  // 줄 하나나 둘로는 무게중심이 걸 자리(둘을 잇는 선)보다 낮아야 멈춘다. 높으면 셋째 줄이 붙들고 있어야 한다
  const up = sub(points[s[0]!]!, g);
  if (s.length < 3 && dot(s.length < 2 ? up : flat(up, unit(sub(points[s[1]!]!, points[s[0]!]!))), x.v) <= 0) return null;
  let k: number[] | null;
  if (beam) {
    const p = s.map((i) => flat(sub(points[i]!, g), x.v));
    k = p.length === 1 ? [1] : p.length === 2 ? blend2(p[0]!, p[1]!) : blend3(p[0]!, p[1]!, p[2]!, x.v);
    if (k && s.length < 3 && len(p.reduce<V3>((m, q, i) => add(m, q, k![i]!), [0, 0, 0])) > 1e-7 * points.reduce((m, q) => Math.max(m, len(sub(q, g))), 0)) return null;
  } else {
    const got = split(x.v, s.map(x.to));
    if (got && s.length < 3 && len(got.w) > 1e-7) return null;
    k = got && got.k;
  }
  return !k || k.some((q) => q < -1e-9) ? null : k.map((q) => Math.max(0, q));
}
/**
 * 줄마다의 길이가 lo와 hi 사이의 아무 값일 때 물건이 멈출 수 있는 자리들의 귀. 힘과 기울기는 대개 그 사이에서 한쪽으로만 커지므로 귀에서 가장 크다. 많이 기운 자세에서는 그렇지 않을 때가 있어 steps를 늘려 사이의 값도 댄다.
 * - 줄 셋으로 버팀: 세 줄이 저마다 lo나 hi. 한 줄이 hi에서 막혀 다른 줄이 사이의 값이 되는 자리도 여기에 든다(넷이 다 팽팽함)
 * - 줄 둘로 버팀: 무게중심이 두 줄의 평면 안에 있다. 두 줄이 lo나 hi이거나, 한 줄과 다른 줄 하나가 그럼. 무게중심이 걸 자리보다 높으면 셋째 줄이 거의 받지 않으면서 붙들고 있는 자리다
 * - 줄 하나로 버팀: 무게중심의 바로 위
 */
function corners(points: readonly V3[], g: V3, lo: readonly number[], hi: readonly number[], beam: boolean, steps = 1): Pose[] {
  const out: Pose[] = [];
  const ends = (i: number): number[] => Array.from({ length: steps + 1 }, (_, k) => lo[i]! + ((hi[i]! - lo[i]!) * k) / steps);
  const n = points.length;
  const put = (h: V3): void => {
    out.push(hookPose(points, g, h));
  };
  for (let i = 0; i < n; i++) {
    const p = points[i]!;
    const up = sub(p, g);
    if (len(up) > 0) for (const l of ends(i)) out.push(beam ? beamPose(points, unit(up), i, l) : hookPose(points, g, add(p, unit(up), l)));
    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      const e = unit(sub(points[j]!, p));
      const arm = flat(up, e);
      const some = len(arm) > 1e-9 * len(up);
      /** 두 줄의 평면에 수직 */
      const side = some ? cross(e, unit(arm)) : e;
      for (const l of ends(i)) {
        if (some)
          for (let k = 0; k < n; k++) {
            if (k === i || k === j) continue;
            for (const q of ends(k))
              if (beam) for (const v of tilted(sub(points[k]!, p), l - q, { c: [0, 0, 0], e: side, h: 1 }, e)) out.push(beamPose(points, v, i, l));
              else for (const t of meets({ c: p, e: side, h: l }, e, { p: points[k]!, l: q })) put(on({ c: p, e: side, h: l }, e, t));
          }
        if (j < i) continue;
        for (const m of ends(j)) {
          let o: { c: V3; e: V3; h: number } | null;
          if (beam) {
            const c = (l - m) / len(sub(points[j]!, p));
            o = Math.abs(c) < 1 ? { c: add([0, 0, 0], e, c), e, h: Math.sqrt(1 - c * c) } : null;
          } else o = ring({ p, l }, { p: points[j]!, l: m });
          if (!o) continue;
          const x = some ? unit(arm) : aside(e);
          if (some)
            for (const h of [add(o.c, x, o.h), add(o.c, x, -o.h)])
              if (beam) out.push(beamPose(points, unit(h), i, l));
              else put(h);
          for (let k = j + 1; k < n; k++)
            for (const q of ends(k))
              if (beam) for (const v of tilted(sub(points[k]!, p), l - q, o, x)) out.push(beamPose(points, v, i, l));
              else for (const t of meets(o, x, { p: points[k]!, l: q })) put(on(o, x, t));
        }
      }
    }
  }
  return out;
}
/** 원 o 위(x에서 잰 각)의 방향 가운데 w · v = k인 것 */
function tilted(w: V3, k: number, o: { c: V3; e: V3; h: number }, x: V3): V3[] {
  const [P, Q, K] = [o.h * dot(w, x), o.h * dot(w, cross(o.e, x)), k - dot(w, o.c)];
  const m = Math.hypot(P, Q);
  if (!(m > 0) || Math.abs(K) > m) return [];
  const [mid, by] = [Math.atan2(Q, P), Math.acos(K / m)];
  return [mid - by, mid + by].map((t) => unit(on(o, x, t)));
}

/** 걸 자리 points를 rig로 매단 물건(무게중심 g, 무게 kg)이 멈추는 자세. up은 바로 놓았을 때 위. quick이면 줄의 길이가 다른 경우를 보지 않는다 */
export function hang(points: readonly V3[], rig: Rig, g: V3, kg: number, up: V3, quick = false): Hang | LiftFault {
  const n = points.length;
  if (!n) return 'few';
  if (n > 4) return 'many';
  if (rig.long.slice(0, n).some((l) => !(l > 0))) return 'long';
  const size = points.reduce((m, p) => Math.max(m, len(sub(p, g))), 1e-6);
  if (points.some((p, i) => points.some((q, k) => k > i && len(sub(p, q)) < 1e-6 * size))) return 'same';
  const u = unit(up);
  const W = kg * G0;
  const beam = rig.hang === 'beam';
  /** 줄의 길이가 l일 때 멈춘 자세와 팽팽한 줄들. 만나지 못하면 null */
  const run = (l: readonly number[]): (Pose & { taut: number[]; hook: V3 | null; loose: boolean; force: Map<number, number> | null }) | null => {
    /** 넷이 다 팽팽하면 하나로 정해지지 않는다: null */
    const pulled = (taut: number[], k: readonly number[] | undefined): Map<number, number> | null => (taut.length > 3 || !k ? null : new Map(taut.map((i, q) => [i, Math.max(0, k[q]! * W)])));
    if (beam) {
      const x = settleBeam(points.map((p) => sub(p, g)), l, u);
      const low = points.reduce((m, p, i) => (dot(p, x.v) + l[i]! < dot(points[m]!, x.v) + l[m]! ? i : m), 0);
      return { ...beamPose(points, x.v, low, l[low]!), taut: x.taut, hook: null, loose: x.loose, force: pulled(x.taut, x.taut.map((i) => x.part.get(i) ?? 0)) };
    }
    const x = settle(points.map((p, i): Ball => ({ p, l: l[i]! })), g, u);
    if (!x) return null;
    const pose = hookPose(points, g, x.h);
    return { ...pose, taut: x.taut, hook: x.h, loose: x.loose, force: pulled(x.taut, x.taut.length > 3 ? undefined : split(pose.v, x.taut.map(pose.to))?.k) };
  };
  const got = run(rig.long);
  if (!got) return 'short';
  const { v } = got;
  const slopeOf = (way: V3, w: V3): number => Math.asin(Math.max(-1, Math.min(1, dot(way, w))));
  const pulls = points.map((_, i): Pull => ({ now: got.force ? (got.force.get(i) ?? 0) : null, most: got.force?.get(i) ?? 0, gap: Math.max(0, rig.long[i]! - got.need(i)), way: got.to(i), slope: slopeOf(got.to(i), v) }));
  let most = angleOf(u, v);
  /** 자세 x에서 줄 taut 가운데 셋 · 둘 · 하나로 버티는 것마다의 힘을 가장 큰 힘에 넣는다. 멈추는 자세면 true */
  const weigh = (x: Pose, taut: readonly number[]): boolean => {
    let still = false;
    for (const at of subsets(taut.length, 3)) {
      const s = at.map((i) => taut[i]!);
      const k = s.length ? shares(points, g, x, s, beam) : null;
      if (!k) continue;
      still = true;
      s.forEach((i, q) => {
        const f = k[q]! * W;
        if (f > pulls[i]!.most * (1 + 1e-9)) Object.assign(pulls[i]!, { most: f, way: x.to(i), slope: slopeOf(x.to(i), x.v) });
      });
    }
    return still;
  };
  if (got.taut.length > 3) weigh(got, got.taut);
  if (n > 2 && !quick) {
    const hi = rig.long.map((l) => l * (1 + PLAY));
    /** 따라가 멈춘 자세들: 이것과 90° 넘게 다른 데는 갈 수 없다고 본다 */
    const stops = [v];
    // 줄마다 제 길이이거나 PLAY만큼 긴 것을 모두: 넘어가는 것까지 따라가 본다
    for (let m = 1; m < (1 << n) - 1; m++) {
      const x = run(rig.long.map((l, i) => (m & (1 << i) ? hi[i]! : l)));
      if (!x) continue;
      most = Math.max(most, angleOf(u, x.v));
      weigh(x, x.taut);
      stops.push(x.v);
    }
    // 그 사이의 길이까지. STEEP보다 많이 기울 수 있으면 더 촘촘히
    for (const steps of [1, 8]) {
      if (steps > 1 && most <= STEEP) break;
      for (const x of corners(points, g, rig.long, hi, beam, steps)) {
        if (stops.every((w) => dot(x.v, w) <= 0)) continue;
        const need = points.map((_, i) => x.need(i));
        if (need.some((l, i) => l > hi[i]! * (1 + 1e-9))) continue;
        if (weigh(x, need.flatMap((l, i) => (l >= rig.long[i]! * (1 - 1e-9) ? [i] : [])))) most = Math.max(most, angleOf(u, x.v));
      }
    }
  }
  const line = n === 1 ? len(sub(points[0]!, g)) : n === 2 ? len(flat(sub(g, points[0]!), unit(sub(points[1]!, points[0]!)))) : null;
  return { up: v, tilt: angleOf(u, v), most, hook: got.hook, pulls, arm: line, loose: got.loose, above: dot(g, v) - points.reduce((m, p) => Math.max(m, dot(p, v)), -Infinity) };
}

/** 훅을 무게중심의 바로 위, 가장 높은 걸 자리에서 high만큼 위에 두는 줄의 길이들: 기울지 않는다(걸 자리 둘을 잇는 선에서 무게중심이 비켜 있으면 그 둘레로는 돈다) */
export function levelLengths(points: readonly V3[], hangBy: Rig['hang'], g: V3, up: V3, high: number): number[] {
  const u = unit(up);
  const top = points.reduce((m, p) => Math.max(m, dot(p, u)), -Infinity) + high;
  if (hangBy === 'beam') return points.map((p) => top - dot(p, u));
  const h = add(g, u, top - dot(g, u));
  return points.map((p) => len(sub(h, p)));
}

export interface Pair {
  at: number[];
  hang: Hang;
}
/** 후보 가운데 count개를 골라 덜 기우는 차례로 most개. 후보가 많으면 부르는 쪽이 줄인다: 모든 짝을 대어 본다 */
export function bestSets(points: readonly V3[], count: 2 | 3 | 4, rigOf: (points: readonly V3[]) => Rig, g: V3, kg: number, up: V3, most: number): Pair[] {
  const out: Pair[] = [];
  const rank = (x: Hang): [number, number] => [Math.round((x.most * 1800) / Math.PI), x.pulls.reduce((m, p) => Math.max(m, p.most), 0)];
  const at: number[] = [];
  /** 줄의 길이가 다른 경우까지 보면 차례가 바뀔 수 있다: 넉넉히 남겨 다시 본다 */
  const room = most * 6;
  const go = (from: number): void => {
    if (at.length === count) {
      const list = at.map((i) => points[i]!);
      const rig = rigOf(list);
      const x = hang(list, rig, g, kg, up, true);
      // 줄의 길이가 조금 달라도 받지 않을 만큼 늘어진 줄이 있으면 그 줄은 없는 것과 같다
      if (typeof x === 'string' || x.loose || x.pulls.some((p, i) => p.gap > PLAY * rig.long[i]!)) return;
      const [a, b] = rank(x);
      let i = out.length;
      for (; i > 0; i--) {
        const [c, d] = rank(out[i - 1]!.hang);
        if (c < a || (c === a && d <= b * (1 + 1e-9))) break;
      }
      if (i < room) out.splice(i, 0, { at: [...at], hang: x });
      if (out.length > room) out.pop();
      return;
    }
    for (let i = from; i <= points.length - (count - at.length); i++) {
      at.push(i);
      go(i + 1);
      at.pop();
    }
  };
  go(0);
  const full = out.flatMap((x): Pair[] => {
    const list = x.at.map((i) => points[i]!);
    const y = hang(list, rigOf(list), g, kg, up) as Hang;
    return y.pulls.some((p) => p.most < 1e-6 * kg * G0) ? [] : [{ at: x.at, hang: y }];
  });
  return full.map((x) => ({ x, r: rank(x.hang) })).sort((p, q) => p.r[0] - q.r[0] || (Math.abs(p.r[1] - q.r[1]) <= 1e-9 * p.r[1] ? 0 : p.r[1] - q.r[1])).slice(0, most).map(({ x }) => x);
}

/** 줄 하나가 닿는 데: 닿는 삼각형 가운데 줄에 가장 먼저 다가오는 것과, 걸 자리에서 줄을 따라 거기까지. near는 걸 자리에서 이만큼은 보지 않는 것, wide는 줄의 반지름 */
export function touch(P: ArrayLike<number>, from: V3, to: V3, near: number, wide: number): { at: number; tri: number } | null {
  const w = sub(to, from);
  const long = len(w);
  if (!(long > near)) return null;
  const d = unit(w);
  const a = add(from, d, near);
  let best: { at: number; tri: number } | null = null;
  for (let t = 0; t + 8 < P.length; t += 9) {
    const q = [0, 1, 2].map((k): V3 => [P[t + k * 3]! - a[0], P[t + k * 3 + 1]! - a[1], P[t + k * 3 + 2]! - a[2]]) as [V3, V3, V3];
    const s = q.map((p) => dot(p, d));
    const [lo, hi] = [Math.min(s[0]!, s[1]!, s[2]!), Math.max(s[0]!, s[1]!, s[2]!)];
    if (hi < -wide || lo > long - near + wide || (best && lo + near - wide >= best.at)) continue;
    const hit = reach(q, d, long - near, wide);
    if (hit !== null && (!best || hit + near < best.at)) best = { at: hit + near, tri: t / 9 };
  }
  return best;
}
/** 평면 위의 점 p가 삼각형 안인지 */
const within = (q: readonly [V3, V3, V3], n: V3, p: V3): boolean => [0, 1, 2].every((i) => dot(cross(sub(q[(i + 1) % 3]!, q[i]!), sub(p, q[i]!)), n) >= -1e-9 * dot(n, n));
/** 원점에서 d로 뻗은 반지름 wide의 줄이 삼각형을 꿰뚫거나 변에 가장 다가간 자리. 닿지 않으면 null */
function reach(q: readonly [V3, V3, V3], d: V3, long: number, wide: number): number | null {
  let best = Infinity;
  const put = (s: number): void => {
    if (s >= -1e-9 && s <= long + 1e-9 && s < best) best = Math.max(0, s);
  };
  const n = cross(sub(q[1], q[0]), sub(q[2], q[0]));
  const k = dot(n, d);
  if (Math.abs(k) > 1e-12 * len(n)) {
    const s = dot(n, q[0]) / k;
    const p: V3 = [d[0] * s, d[1] * s, d[2] * s];
    if (within(q, n, p)) put(s);
  }
  if (wide > 0) {
    // 줄의 끝이 면의 가운데 곁에서 멎는 것: 꿰뚫지도, 변에 다가가지도 않는다
    const nn = dot(n, n);
    for (const s of nn > 0 ? [0, long] : []) {
      const w = add([0, 0, 0], d, s);
      const h = dot(sub(w, q[0]), n);
      if (h * h < wide * wide * nn && within(q, n, add(w, n, -h / nn))) put(s);
    }
    for (let i = 0; i < 3; i++) {
      // 두 선분의 가장 가까운 사이
      const [p, e] = [q[i]!, sub(q[(i + 1) % 3]!, q[i]!)];
      const [ee, de, pe, pd] = [dot(e, e), dot(d, e), dot(p, e), dot(p, d)];
      const D = ee - de * de;
      let s = D > 1e-12 * ee ? (pd * ee - pe * de) / D : 0;
      s = Math.max(0, Math.min(long, s));
      const t = ee > 0 ? Math.max(0, Math.min(1, (s * de - pe) / ee)) : 0;
      const near = add(p, e, t);
      s = Math.max(0, Math.min(long, dot(near, d)));
      const gap = len(add(near, d, -s));
      if (gap < wide) put(s);
    }
  }
  return best === Infinity ? null : best;
}
