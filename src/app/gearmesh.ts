/**
 * 두 기어의 맞물림(630차 — 순수, DOM 없음. 검사 워커 check.worker.ts가 화면 밖에서 돌린다): 읽은 이(gearread.ts)를 놓인 자리로 옮기고, 축이 나란하고 이의 너비가 겹치는 둘에서 물림 압력각 · 물림률 · 이 사이의 틈 · 이끝과 이뿌리의 틈을 낸다. 그리고 실제 이의 둘레를 한 이만큼 돌려 보며 둘째 기어가 돌 수 있는 폭을 잰다.
 *
 * 손으로 푼 식(기초원 rb, 잇수 N, 축 사이 a, 이의 반 각 η, inv φ = tan φ − φ)
 * - 두 인벌류트는 두 기초원에 함께 닿는 곧은 선 위에서만 닿는다: cos αw = (rb1 + rb2) ÷ a. 실제로 맞물리는 반지름은 rw = rb ÷ cos αw
 * - 그 원에서 이의 두께는 2·rw·(η − inv αw), 간격은 2π·rw ÷ N. 원둘레의 틈 = 간격 − 두 두께 = 2·rw1 ÷ N1 × (N1 + N2) × (inv αw − inv α0), inv α0 = (N1·η1 + N2·η2 − π) ÷ (N1 + N2). α0에서의 축 사이 (rb1 + rb2) ÷ cos α0보다 가까우면 이가 낀다
 * - 옆면에 수직인 틈은 원둘레의 틈 × cos αw
 * - 물림률: 닿는 선에서 두 이끝원이 자르는 길이 ÷ 기초 피치. 첫 기어의 닿는 점에서 잰 자리 s가 인벌류트인 동안만 센다
 *
 * - 위의 식은 두 옆면이 인벌류트인 데에서만 맞는다. 이끝이 상대의 둥글림을 파는 것은 식에 나오지 않으므로, 실제 둘레를 돌려 본 답을 함께 낸다
 * - 실제 둘레: 둘째 기어의 각마다 겹치는지 묻는 대신, 한쪽 둘레의 점이 다른 쪽 살에 드는 각의 범위를 모두 모은다. 남은 데가 돌 수 있는 폭이다
 * - 맞춘 것의 어긋남만큼은 틈이라고도 겹침이라고도 하지 않는다
 * 길이는 mm. 일의 양: 짝마다 걸음 수 × 맞물린 데의 둘레의 점 × 상대의 토막
 */
import { cross, dot, type FitSeat, len, placing, sub, unit, type V3 } from './fits';
import { type GearShape, type GearWhy, invAt, type OddGear, type P2, readGears } from './gearread';
import type { HoleShape } from './holes';

export interface GearRequest {
  id: number;
  type: 'gears';
  shapes: HoleShape[];
  seats: FitSeat[];
  /** 장면 단위 하나가 몇 mm인지 */
  mm: number;
}
export interface GearResponse {
  id: number;
  type: 'gears';
  result: GearResult;
}
/** 놓인 기어 하나(mm). 각은 u에서 a 둘레로 잰다 */
export interface Gear extends Pick<GearShape, 'n' | 'have' | 'turn' | 'ra' | 'rf' | 'rb' | 'rs' | 're' | 'eta' | 'off' | 'half' | 'faces'> {
  seat: number;
  /** 이의 너비의 가운데(mm)와 축, 가로 방향 */
  c: V3;
  a: V3;
  u: V3;
  wide: number;
}
/** 읽지 못한 것 하나 */
export interface Unread {
  seat: number;
  why: GearWhy;
  n: number;
  c: V3;
  a: V3;
  r: number;
  off?: number;
  faces: number[];
}
/** 물리지 않는 까닭: 기초 피치가 다름 · 이끝이 닿지 않음 · 축 사이가 두 기초원의 합보다 짧음 */
export type NoMesh = 'pitch' | 'apart' | 'close';
/** 두 기어의 맞물림 */
export interface Mesh {
  /** 기어의 차례 */
  p: number;
  q: number;
  /** 축 사이와, 너비가 겹친 만큼 */
  a: number;
  wide: number;
  no: NoMesh | null;
  /** 기초 피치의 차(mm). 읽은 어긋남으로 가를 수 있는 것보다 크면 두 기초 피치가 다르다고 말한다 */
  uneven: number | null;
  /** 이끝과 상대 이뿌리의 틈(첫 기어의 이끝, 둘째 기어의 이끝). 음수면 파고든다 */
  tips: [number, number];
  /** 아래는 물릴 때만 */
  alpha: number;
  /** 원둘레의 틈과 옆면에 수직인 틈. 음수면 이가 낀다. sure는 이보다 작은 것은 가를 수 없는 크기 */
  slack: number;
  normal: number;
  sure: number;
  /** 물림률: 두 옆면이 인벌류트인 데에서만 센 것과, 이끝에서 기초원까지 모두 쓴다고 본 것 */
  ratio: number;
  most: number;
  /** 틈이 0이 되는 축 사이. 이 사이로는 기초원이 닿을 때까지 끼지 않으면 null */
  bind: number | null;
  /** 이끝이 상대의 인벌류트가 시작하는 데보다 깊이 드는지(첫 기어의 이끝 · 둘째 기어의 이끝) */
  dig: [boolean, boolean];
  /** 실제 둘레를 한 이만큼 돌려 본 가장 작은 틈(원둘레, mm). 어느 걸음에서 겹치지 않는 각이 없으면 null */
  least: number | null;
  /** 지금 놓인 자세: 둘째 기어를 도는 쪽으로 · 반대쪽으로 돌릴 수 있는 만큼(라디안). 겹쳤으면 both가 null이고 move만큼 돌리면 틈의 가운데다. 마주 보는 데에 이가 없으면 null */
  pose: { both: [number, number] | null; move: number | null } | null;
}
export interface GearResult {
  gears: Gear[];
  pairs: Mesh[];
  odd: Unread[];
  /** 가까이 있지만 축이 나란하지 않아 보지 않은 짝의 수 */
  skew: number;
  unread: number;
}

const TURN = 2 * Math.PI;
const mod = (v: number, by: number): number => { const x = v % by; return x < 0 ? x + by : x; };
/** −by/2 ~ by/2로 */
const wrap = (v: number, by: number): number => v - by * Math.round(v / by);
/** 나란하다고 볼 두 축의 각 */
const PARALLEL = 1e-3;
/** 한 이만큼 돌려 볼 걸음 */
const STEPS = 48;

/** 맞물림 셈에 쓰는 한쪽: 가운데 사이의 선에서 잰 이의 각 */
export interface Wheel extends Pick<Gear, 'n' | 'have' | 'ra' | 'rf' | 'rb' | 'rs' | 're' | 'eta' | 'off' | 'half'> {
  /** 0번 이의 가운데가 상대의 축을 보는 쪽에서 벗어난 각과, 이의 차례가 느는 쪽(1이면 반시계) */
  at: number;
  way: 1 | -1;
}

// ───────────────────────── 실제 둘레 ─────────────────────────

/** 이의 반쪽: 이뿌리의 가운데에서 이끝의 가운데까지 촘촘한 점들(반지름은 줄지 않는다) */
interface Side {
  r: Float64Array;
  h: Float64Array;
}
/** 반쪽의 점을 촘촘히: 인벌류트인 데는 식으로, 이끝과 이뿌리의 둥근 데는 그 원을 따라, 나머지의 불룩한 데는 이웃한 점들의 원만큼 부풀린다(곧은 현이 살을 얇게 만들지 않게) */
export function sideOf(w: Pick<Wheel, 'n' | 'ra' | 'rf' | 'rb' | 'rs' | 're' | 'eta' | 'half'>): Side {
  const out: P2[] = [];
  const { half, rs, re, rb, eta, ra, rf } = w;
  const high = ra - rf;
  // 이뿌리와 이끝의 원 위의 점은 좌표의 끝자리만큼 들쭉날쭉하다: 걸어온 차례대로 줄지 않게 적는다
  const put = (r: number, h: number): void => { out.push([Math.max(r, out[out.length - 1]?.[0] ?? 0), h]); };
  const raw: P2[] = [];
  for (let i = 0; i < half.length; i += 2) raw.push([half[i]!, half[i + 1]!]);
  const pitch = Math.PI / w.n;
  // 이뿌리: 가운데에서 옆면의 아래까지
  put(Math.min(rf, raw[0]![0]), pitch);
  const low = raw.filter(([r]) => r < rs - 1e-9);
  low.forEach(([r, h]) => put(r, Math.min(h, pitch)));
  for (let i = 0; i <= 32; i++) {
    // 기초원 쪽이 더 굽는다
    const [t0, t1] = [rs, re].map((r) => Math.sqrt(Math.max(0, (r / rb) ** 2 - 1))) as P2;
    const r = i === 0 ? rs : i === 32 ? re : rb * Math.sqrt(1 + (t0 + ((t1 - t0) * i) / 32) ** 2);
    put(r, eta - invAt(r, rb));
  }
  const top = raw.filter(([r]) => r > re + 1e-9);
  top.forEach(([r, h], i) => {
    const [pr, ph] = i ? top[i - 1]! : out[out.length - 1]!;
    // 모따기가 아니라 둥글린 이끝이면 현보다 불룩하다: 앞뒤 토막이 꺾인 각에서 어림한다
    const next = top[i + 1];
    if (next && Math.abs(r - pr) > 1e-3 * high) {
      const [x0, y0, x1, y1, x2, y2] = [pr, ph * pr, r, h * r, next[0], next[1] * next[0]];
      const [l0, l1] = [Math.hypot(x1 - x0, y1 - y0), Math.hypot(x2 - x1, y2 - y1)];
      const bend = Math.abs(((x1 - x0) * (y2 - y1) - (y1 - y0) * (x2 - x1)) / (l0 * l1 || 1));
      if (bend < 0.6) put((pr + r) / 2 + ((y0 - y1) / l0) * ((l0 * bend) / 8), (ph + h) / 2 + (((x1 - x0) / l0) * ((l0 * bend) / 8)) / r);
    }
    put(r, h);
  });
  // 이끝의 원을 따라
  const last = out[out.length - 1]!;
  const tip = out.reduce((m, [r, h]) => (r >= ra - 1e-9 * ra ? Math.max(m, h) : m), 0);
  if (last[0] >= ra - 1e-9 * ra || tip) for (const k of [0.75, 0.5, 0.25, 0]) put(ra, (tip || last[1]) * k);
  return { r: Float64Array.from(out, (p) => p[0]), h: Float64Array.from(out, (p) => p[1]) };
}
/** 반지름 r에서 이의 반 각. 이뿌리보다 안이면 모두 살이고(무한대), 이끝보다 밖이면 −1 */
function halfAt({ r, h }: Side, v: number): number {
  const n = r.length;
  if (v < r[0]!) return Infinity;
  if (v > r[n - 1]!) return -1;
  let [a, b] = [0, n - 1];
  while (b - a > 1) {
    const m = (a + b) >> 1;
    if (r[m]! <= v) a = m;
    else b = m;
  }
  const d = r[b]! - r[a]!;
  return d > 0 ? h[a]! + ((h[b]! - h[a]!) * (v - r[a]!)) / d : h[a]!;
}
/** 둘째 기어의 이의 가운데가 놓일 수 있는 각의 범위들(0 ~ 간격). 첫 기어는 phi에 놓는다. 각은 저마다 상대의 축을 보는 쪽에서 반시계로 잰다. ease는 살을 이만큼 깎아 본다 */
function room(p: Wheel, q: Wheel, [A, B]: readonly [Side, Side], a: number, phi: number, ease: number): [number, number][] {
  const [t1, t2] = [TURN / p.n, TURN / q.n];
  const shut: [number, number][] = [];
  let full = false;
  const block = (lo: number, hi: number): void => {
    if (!(hi > lo)) return;
    if (hi - lo >= t2) full = true;
    const s = mod(lo, t2);
    const e = s + hi - lo;
    if (e <= t2) shut.push([s, e]);
    else shut.push([s, t2], [0, e - t2]);
  };
  // 두 이끝원이 만나는 각까지의 이만 닿을 수 있다
  const reach = Math.acos(Math.max(-1, Math.min(1, (a * a + p.ra * p.ra - q.ra * q.ra) / (2 * a * p.ra))));
  const from = mod(phi, t1) - Math.ceil((reach + t1) / t1) * t1;
  /** 첫 기어의 둘레: 상대의 축을 보는 쪽이 가로 */
  const path: P2[] = [];
  for (let c = from; c <= reach + t1; c += t1) {
    for (let i = 0; i < A.r.length; i++) path.push([A.r[i]! * Math.cos(c - A.h[i]!), A.r[i]! * Math.sin(c - A.h[i]!)]);
    for (let i = A.r.length - 1; i >= 0; i--) path.push([A.r[i]! * Math.cos(c + A.h[i]!), A.r[i]! * Math.sin(c + A.h[i]!)]);
  }
  // ① 첫 기어의 점이 둘째 기어의 살에 드는 각. 둘째 기어에서 본 각은 첫 기어의 축을 보는 쪽에서 잰다
  for (const [x, y] of path) {
    const rho = Math.hypot(x - a, y);
    if (rho > q.ra) continue;
    const w = Math.atan2(0 - y, a - x);
    const h = halfAt(B, rho);
    if (h === Infinity) return [];
    block(w - h + ease / rho, w + h - ease / rho);
  }
  // ② 둘째 기어의 점이 첫 기어의 살에 드는 각: 그 점이 도는 원이 첫 기어의 둘레를 지나는 데들 사이
  for (let i = 0; i < B.r.length; i++) {
    const r = B.r[i]!;
    if (r <= a - p.ra) continue;
    const hits: number[] = [];
    for (let k = 1; k < path.length; k++) {
      const [x0, y0] = [path[k - 1]![0] - a, path[k - 1]![1]];
      const [dx, dy] = [path[k]![0] - a - x0, path[k]![1] - y0];
      const [e, f, g] = [dx * dx + dy * dy, x0 * dx + y0 * dy, x0 * x0 + y0 * y0 - r * r];
      const d = f * f - e * g;
      if (!(e > 0) || d < 0) continue;
      for (const t of [(-f - Math.sqrt(d)) / e, (-f + Math.sqrt(d)) / e]) if (t >= 0 && t < 1) hits.push(Math.atan2(0 - (y0 + t * dy), 0 - (x0 + t * dx)));
    }
    hits.sort((u, v) => u - v);
    for (let k = 1; k < hits.length; k++) {
      const [lo, hi] = [hits[k - 1]!, hits[k]!];
      if (hi - lo < 1e-12) continue;
      const m = (lo + hi) / 2;
      const [x, y] = [a - r * Math.cos(m), 0 - r * Math.sin(m)];
      const w = Math.atan2(y, x);
      const h = halfAt(A, Math.hypot(x, y));
      if (h === Infinity || Math.abs(wrap(w - phi, t1)) < h) for (const s of B.h[i]! ? [B.h[i]!, 0 - B.h[i]!] : [0]) block(lo - s + ease / r, hi - s - ease / r);
    }
  }
  if (full) return [];
  shut.sort((u, v) => u[0] - v[0]);
  const free: [number, number][] = [];
  let end = 0;
  for (const [lo, hi] of shut) {
    if (lo > end) free.push([end, lo]);
    end = Math.max(end, hi);
  }
  if (end < t2) free.push([end, t2]);
  // 0에서 나뉜 것을 잇는다
  const [first, last] = [free[0], free[free.length - 1]];
  if (free.length > 1 && first![0] === 0 && last![1] === t2) {
    free.pop();
    free[0] = [last![0] - t2, first![1]];
  }
  return free;
}

// ───────────────────────── 짝 하나 ─────────────────────────

/** 기초원의 반지름을 어디까지 아는지(몫): 옆면의 어긋남이 굴린 길이에 걸쳐 기울기로 나타날 때 */
export const unsure = (g: Pick<Wheel, 'rb' | 'rs' | 're' | 'off'>): number => (2 * g.off) / Math.max(1e-9, Math.sqrt(Math.max(0, g.re ** 2 - g.rb ** 2)) - Math.sqrt(Math.max(0, g.rs ** 2 - g.rb ** 2))) + 1e-6;
/** 이보다 많이 다르면 고르게 물리지 않는다 */
const SAME = 5e-3;
/** 두 기어의 맞물림. a는 축 사이. 너무 멀어 말할 것도 없으면 null */
export function meshOf(p: Wheel, q: Wheel, a: number): Omit<Mesh, 'p' | 'q' | 'wide'> | null {
  const [b1, b2] = [(TURN * p.rb) / p.n, (TURN * q.rb) / q.n];
  const out: Omit<Mesh, 'p' | 'q' | 'wide'> = { a, no: null, uneven: null, tips: [a - p.ra - q.rf, a - q.ra - p.rf], alpha: 0, slack: 0, normal: 0, sure: 0, ratio: 0, most: 0, bind: null, dig: [false, false], least: null, pose: null };
  const differ = Math.abs(b1 - b2) / Math.max(b1, b2);
  if (differ > unsure(p) + unsure(q)) out.uneven = Math.abs(b1 - b2);
  const far = a - p.ra - q.ra;
  if (far >= 0) return far > 0.5 * Math.min(p.ra - p.rf, q.ra - q.rf) || differ > SAME ? null : { ...out, no: 'apart' };
  if (differ > SAME + unsure(p) + unsure(q)) return { ...out, no: 'pitch' };
  if (a <= p.rb + q.rb) return { ...out, no: 'close' };
  const alpha = Math.acos((p.rb + q.rb) / a);
  const both = p.n + q.n;
  const zero = (p.n * p.eta + q.n * q.eta - Math.PI) / both;
  const rw = p.rb / Math.cos(alpha);
  out.alpha = alpha;
  out.slack = ((2 * rw) / p.n) * both * (Math.tan(alpha) - alpha - zero);
  out.normal = out.slack * Math.cos(alpha);
  // 그물의 좌표는 반 정밀도라 크기의 천만분의 몇은 늘 어긋난다
  out.sure = 2 * (p.off + q.off) + 2e-6 * a;
  if (zero > 0) {
    // inv α0 = zero를 푼다
    let t = Math.cbrt(3 * zero);
    for (let i = 0; i < 40; i++) t -= (Math.tan(t) - t - zero) / Math.tan(t) ** 2;
    out.bind = (p.rb + q.rb) / Math.cos(t);
  }
  const L = a * Math.sin(alpha);
  const roll = (r: number, rb: number): number => Math.sqrt(Math.max(0, r * r - rb * rb));
  const [s1, e1, s2, e2] = [roll(p.rs, p.rb), roll(p.re, p.rb), roll(q.rs, q.rb), roll(q.re, q.rb)];
  out.ratio = Math.max(0, Math.min(e1, L - s2) - Math.max(s1, L - e2)) / ((b1 + b2) / 2);
  out.most = Math.max(out.ratio, Math.max(0, Math.min(roll(p.ra, p.rb), L - roll(q.rf, q.rb)) - Math.max(roll(p.rf, p.rb), L - roll(q.ra, q.rb))) / ((b1 + b2) / 2));
  const loose = (v: number): number => v + 0.02 * L;
  out.dig = [loose(L - e1) < s2, loose(L - e2) < s1];
  // ── 실제 둘레 ──
  const sides = [sideOf(p), sideOf(q)] as const;
  const ease = p.off + q.off + 1e-6 * a;
  const r2 = q.rb / Math.cos(alpha);
  /** 살을 깎아 본 만큼은 틈에서 뺀다 */
  const back = (2 * ease) / r2;
  let least = Infinity;
  for (let i = 0; i < STEPS && least > 0; i++) least = Math.min(least, room(p, q, sides, a, ((i + 0.37) * TURN) / p.n / STEPS, ease).reduce((m, [lo, hi]) => Math.max(m, hi - lo), 0));
  out.least = least > 0 ? Math.max(0, least - back) * r2 : null;
  // 지금 놓인 자세: 마주 보는 데에 이가 모두 있을 때만
  const faced = (w: Wheel, o: Wheel): boolean => {
    const t = TURN / w.n;
    const g = Math.acos(Math.max(-1, Math.min(1, (a * a + w.ra ** 2 - o.ra ** 2) / (2 * a * w.ra)))) + 0.5 * t;
    const own = new Set(w.have);
    for (let k = Math.ceil((-g - w.at * w.way) / t); k <= Math.floor((g - w.at * w.way) / t); k++) if (!own.has(mod(k, Math.round(w.n)))) return false;
    return true;
  };
  if (faced(p, q) && faced(q, p)) {
    const t2 = TURN / q.n;
    const free = room(p, q, sides, a, p.at, ease);
    const now = mod(q.at, t2);
    const on = free.map(([lo, hi]): [number, number] => { const k = Math.round(((lo + hi) / 2 - now) / t2) * t2; return [lo - k, hi - k]; }).sort((u, v) => Math.abs((u[0] + u[1]) / 2 - now) - Math.abs((v[0] + v[1]) / 2 - now))[0];
    const slim = back / 2;
    out.pose = !on ? { both: null, move: null } : now >= on[0] && now <= on[1] ? { both: [Math.max(0, now - on[0] - slim), Math.max(0, on[1] - now - slim)], move: (on[0] + on[1]) / 2 - now } : { both: null, move: (on[0] + on[1]) / 2 - now };
  }
  return out;
}

// ───────────────────────── 온 조립 ─────────────────────────

export function findGears(shapes: readonly HoleShape[], seats: readonly FitSeat[], mm: number, onProgress: (done: number, total: number) => void = () => {}): GearResult {
  const known = shapes.map((s, i) => {
    onProgress(i, shapes.length + 1);
    return readGears(s);
  });
  const out: GearResult = { gears: [], pairs: [], odd: [], skew: 0, unread: 0 };
  seats.forEach((seat, i) => {
    const { s: scale, point, way } = placing(seat);
    if (!scale) return void out.unread++;
    const s = scale * mm;
    const big = (p: V3): V3 => point(p).map((v) => v * mm) as V3;
    const got = known[seat.shape]!;
    for (const g of got.gears) {
      const a = unit(way(g.a));
      const u = unit(way(g.u));
      // 거울에 비친 자리에서는 도는 쪽이 뒤집힌다
      const flip = dot(cross(a, u), way(cross(g.a, g.u))) < 0;
      const mid = (g.lo + g.hi) / 2;
      const half = g.half.map((v, k) => (k % 2 ? v : v * s));
      out.gears.push({
        seat: i, c: big([g.o[0] + g.a[0] * mid, g.o[1] + g.a[1] * mid, g.o[2] + g.a[2] * mid]), a, u, wide: (g.hi - g.lo) * s, n: g.n,
        have: flip ? g.have.map((k) => mod(0 - k, Math.round(g.n))) : g.have, turn: flip ? 0 - g.turn : g.turn, ra: g.ra * s, rf: g.rf * s, rb: g.rb * s, rs: g.rs * s, re: g.re * s, eta: g.eta, off: g.off * s, half, faces: g.faces,
      });
    }
    for (const x of got.odd) {
      const mid = (x.lo + x.hi) / 2;
      out.odd.push({ seat: i, why: x.why, n: x.n, c: big([x.o[0] + x.a[0] * mid, x.o[1] + x.a[1] * mid, x.o[2] + x.a[2] * mid]), a: unit(way(x.a)), r: x.r * s, faces: x.faces, ...(x.off === undefined ? {} : { off: x.off * s }) } satisfies Unread as Unread & { why: OddGear['why'] });
    }
  });
  out.gears.forEach((p, i) => out.gears.forEach((q, j) => {
    if (j <= i || p.seat === q.seat) return;
    const d = sub(q.c, p.c);
    const h = dot(d, p.a);
    const side = [d[0] - p.a[0] * h, d[1] - p.a[1] * h, d[2] - p.a[2] * h] as V3;
    const a = len(side);
    if (len(cross(p.a, q.a)) > PARALLEL) {
      if (len(d) < Math.hypot(p.ra, p.wide / 2) + Math.hypot(q.ra, q.wide / 2)) out.skew++;
      return;
    }
    const wide = Math.min(p.wide / 2, h + q.wide / 2) - Math.max(-p.wide / 2, h - q.wide / 2);
    // 한 축의 기어와, 하나가 다른 것의 속에 든 것은 짝이 아니다
    if (!(wide > 1e-4 * Math.min(p.wide, q.wide)) || a < 0.5 * Math.max(p.ra, q.ra)) return;
    const x = unit(side);
    const y = cross(p.a, x);
    /** 상대의 축을 보는 쪽(face)에서 잰 0번 이의 각과 도는 쪽. 둘째 기어도 첫 기어의 축을 기준으로 본다 */
    const wheel = (g: Gear, sign: 1 | -1): Wheel => {
      const v = cross(g.a, g.u);
      const dir = [0, 1, 2].map((k) => g.u[k]! * Math.cos(g.turn) + v[k]! * Math.sin(g.turn)) as V3;
      return { ...g, at: Math.atan2(sign * dot(dir, y), sign * dot(dir, x)), way: dot(g.a, p.a) > 0 ? 1 : -1 };
    };
    const got = meshOf(wheel(p, 1), wheel(q, -1), a);
    if (got) out.pairs.push({ p: i, q: j, wide, ...got });
  }));
  onProgress(shapes.length + 1, shapes.length + 1);
  return out;
}
