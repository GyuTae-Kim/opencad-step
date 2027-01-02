/**
 * 움직일 때의 호스와 케이블(627차 — 순수, DOM 없음. 워커 hose.worker.ts): 문이 열리고 팔이 도는 동안, 줄을 붙잡은 두 자리 사이마다 줄이 얼마나 길어야 하는지 · 얼마나 급하게 굽는지를 움직이는 범위 모두에서 찾는다.
 *
 * - 붙잡은 자리(끝과 클램프)는 저마다의 부품과 함께 옮겨 간다. 구간은 잇달은 두 자리 사이이고, 그 사이의 줄의 길이는 달라지지 않는다(클램프에서 미끄러지지 않는 것으로 본다)
 * - 드는 길이 = 쪽과 굽힘 반지름을 지키며 이을 수 있는 가장 짧은 길(hosereach.ts). 반지름을 모르면 두 자리의 곧은 거리
 * - 반지름 = 둔 길이의 줄이 그 자세에서 아무리 잘 놓여도 가장 급한 데에서 넘을 수 없는 값(bestBend). 둘로 막힌다: 팽팽할수록 두 끝에서 급하게 꺾이고(드는 길이가 둔 길이와 같아지는 반지름), 남을수록 크게 접힌다(leastBend).
 *   늘어진 줄이 실제로 놓이는 꼴은 지어내지 않는다: 실제는 이보다 급할 수 있고, 덜 급할 수는 없다
 *   멈춰 있는 줄(hoseroute.ts)의 반지름은 앱이 그은 줄 하나의 것이라 이것과 다르다
 * - 628차: 끝 이음에서 곧게 나갈 길이(lead)가 있으면 그 뒤부터 굽는 것으로 본다. 두 자리는 굽기 시작하는 데이고, 드는 길이와 거리에는 그 곧은 길이를 더해 돌려준다. 꼬이는 각은 hosetwist.ts
 * - 가장 나쁜 자세를 걸음 사이에서 놓치지 않게: 두 자리가 서로 조금씩만(각 3°, 거리 2%) 움직이도록 걸음을 나누고, 값이 곧게 이어지지 않는 데를 더 나누고, 봉우리마다 둘레를 좁혀 집는다
 * 길이는 mm, 자세는 라디안이나 장면 단위. 일의 양: 구간의 수 × 걸음의 수(수백) × 줄 하나를 긋는 일
 */
import type { V3 } from '../math';
import { len, longOf, splitLine, sub, unit } from './hose';
import { type Hint, shortest, traceOf } from './hosereach';
import { spansOf } from './hoseroute';
import { anySide, carried, type Grip, type Twist, twistOf } from './hosetwist';
import { follow, type Mech, type Path, type Pose } from './linkage';
import { type Odd, type Placing, placeOf } from './linkplace';
import { poseMatrix, posed } from './moveask';

/** 한 축의 움직임(자리는 장면 단위) */
export interface OneMove {
  kind: 'turn' | 'slide';
  o: V3;
  a: V3;
}
/** 이음으로 이어진 기구(linkask.ts Built에서 자리를 내는 데 쓰는 것) */
export interface ManyMove extends Placing {
  odd: Map<number, Odd>;
  mech: Mech;
}
/** 줄을 붙잡은 자리: 조립된 자리와, 줄이 지나가는 쪽 · 함께 움직이는 링크(0은 가만히) */
export interface Hold {
  p: V3;
  dir: V3;
  link: number;
}
export interface RideSpan {
  a: Hold;
  b: Hold;
  /** 가운데 줄의 가장 작은 굽힘 반지름과, 이 구간에 둔 길이. 모르면 null */
  R: number | null;
  long: number | null;
  /** 두 끝에서 곧게 나갈 길이의 합. a와 b는 그만큼 나간 자리이고 long에는 들지 않는다 */
  lead?: number;
}
export interface RideAsk {
  id: number;
  type: 'ride';
  /** 장면 단위 하나가 몇 mm인지 */
  mm: number;
  move: OneMove | ManyMove;
  from: number;
  to: number;
  spans: RideSpan[];
}
/** 값 하나와 그 자세 */
export interface When {
  v: number;
  s: number;
}
export interface RideDone {
  /** 드는 길이가 가장 긴 때와 가장 짧은 때 */
  need: When;
  least: When;
  /** 두 자리의 곧은 거리가 가장 먼 때와 가장 가까운 때 */
  far: When;
  near: When;
  /** 둔 길이로 아무리 잘 놓여도 넘을 수 없는 반지름이 가장 작은 때(가운데 줄. 닿지 못하면 0, 곧으면 Infinity). 둔 길이를 모르면 null */
  tight: When | null;
  /** 둔 길이가 모자라는 자세들 */
  short: [number, number][];
  /** 가장 가까운 때, 남은 길이 때문에 어떻게 늘어져도 넘을 수 없는 반지름: 둔 길이로, 그리고 모자라지 않는 가장 짧은 길이(need)로 */
  loose: number | null;
  looseLeast: number;
  /** 그래프: 자세와 드는 길이, 자세와 반지름(둔 길이를 모르면 빈 목록) */
  line: { s: number[]; need: number[] };
  bend: { s: number[]; r: number[] };
  /** 두 자리가 줄 둘레로 서로 돈 각(함께 움직이면 0). 조립된 자리에서 잴 수 없으면 null */
  twist: Twist | null;
  /** 본 자세의 수 */
  looked: number;
}
export type RideAnswer = { id: number; type: 'ride'; spans: RideDone[] } | { id: number; type: 'error'; message: string };

/** 걸음마다 두 자리가 서로 돌아도 되는 각과, 옮겨 가도 되는 거리(구간의 크기의 몫) */
const [TURN, SHIFT] = [0.055, 0.02];
/** 가운데가 두 끝을 이은 것에서 이만큼(가장 큰 값의 몫) 벗어나면 더 나눈다. 많아야 DEEP번, 모두 MANY자세쯤까지 */
const [BOW, DEEP, MANY] = [1.5e-3, 6, 1200];
/** 그래프의 점: 길이와 반지름 */
const [PLOT, ARCS] = [200, 48];

/**
 * 길이 long인 줄의 두 끝이 d만큼 떨어져 있을 때, 줄이 어떻게 놓여도 가장 급한 데의 반지름이 넘을 수 없는 값. 어디서도 반지름 r보다 급하지 않은 줄의 두 끝은, 같은 길이의 반지름 r인 원호의 두 끝보다 가까울 수 없다(슈어의 정리 — 한 바퀴까지).
 * 원호의 두 끝의 거리가 꼭 d가 되는 반지름이 그 값이다
 */
export function leastBend(long: number, d: number): number {
  if (!(long > d * (1 + 1e-12))) return Infinity;
  // sin θ ÷ θ = d ÷ long, 0 < θ ≤ π. 작은 쪽의 각으로 두면 반지름을 크게 말하게 된다: 큰 쪽으로 좁힌다
  let [lo, hi] = [0, Math.PI];
  const want = Math.max(0, d) / long;
  for (let i = 0; i < 60; i++) {
    const m = (lo + hi) / 2;
    if (Math.sin(m) / m > want) lo = m;
    else hi = m;
  }
  return long / (2 * hi);
}

/** 자세마다 링크가 놓이는 행렬과, 링크가 돈 각(한 바퀴를 넘게 세는 것) */
export interface Rider {
  at(link: number, s: number): number[];
  turned(link: number, s: number): number;
  /** 갈 수 있는 데까지 */
  from: number;
  to: number;
  /** 꼭 볼 자세들(기구를 푼 걸음) */
  knots: number[];
  /** 범위 밖의 자세도 낼 수 있는지(한 축의 움직임) */
  free?: true;
}
export function riderOf(move: RideAsk['move'], from: number, to: number): Rider | null {
  if (!('mech' in move)) return { from, to, free: true, knots: [from, to], at: (link, s) => poseMatrix(move, link ? s : 0), turned: (link, s) => (link && move.kind === 'turn' ? s : 0) };
  const path: Path | null = follow(move.mech, from, to);
  if (!path) return null;
  let [was, held]: [number, Pose[]] = [NaN, []];
  const poses = (s: number): Pose[] => {
    if (s !== was) [was, held] = [s, path.at(s)];
    return held;
  };
  return {
    from: path.down.end, to: path.up.end, knots: path.knots,
    at: (link, s) => placeOf(move, poses(s), link),
    turned: (link, s) => { const p = poses(s); const x = move.odd.get(link); return p[link]!.t + (x?.spin ? Math.abs(p[link]!.t - p[x.c]!.t) : 0); },
  };
}
/** 그 자세에서 붙잡은 자리와 쪽(mm) */
export function heldAt(r: Pick<Rider, 'at'>, h: Hold, s: number, mm: number): { p: V3; dir: V3 } {
  const M = r.at(h.link, s);
  return { p: posed(M, h.p.map((c) => c / mm)).map((c) => c * mm) as V3, dir: unit(posed(M, h.dir, true)) };
}
type Spot1 = { p: V3; dir: V3 };
/** 반지름 R을 지키며 드는 길이. quick이면 어림(실제보다 짧지 않다) */
function needOf(a: Spot1, b: Spot1, R: number | null, hint?: Hint, quick = false): number {
  const chord = len(sub(b.p, a.p));
  if (R === null || !(chord > 0)) return chord;
  const way = shortest(a.p, a.dir, b.p, b.dir, R, hint, quick);
  // 길을 찾지 못하면 앱이 긋는 줄의 길이로
  return Math.max(chord, way ? way.mm : (spansOf([a, b], null)?.flat() ?? []).reduce((n, q) => n + longOf(q), 0));
}
/** 그 반지름으로 long 안에 이을 수 있는지. 어림으로 안 되면 끝까지 찾는다 */
const fits = (a: Spot1, b: Spot1, R: number, long: number, hint: Hint = {}, quick = false): boolean => { const most = long * (1 + 1e-9); return needOf(a, b, R, hint, true) <= most || (!quick && needOf(a, b, R, hint) <= most); };
/** 길이 long인 줄이 아무리 잘 놓여도 넘을 수 없는 반지름: fine의 몫 안에서 작은 쪽. 닿지 못하면 0. quick이면 어림(실제보다 작을 수 있다) */
export function bestBend(a: Spot1, b: Spot1, long: number, hint: Hint = {}, quick = false, fine = 1e-5): number {
  const d = len(sub(b.p, a.p));
  const cap = leastBend(long, d);
  // 꼭 맞는 길이는 쪽이 줄과 나란할 때만 곧게 놓인다
  if (!(cap < Infinity)) return d <= long * (1 + 1e-9) && fits(a, b, long, long, hint) ? Infinity : 0;
  if (fits(a, b, cap, long, hint, true)) return cap;
  let lo = 0;
  let hi = cap;
  /** 이을 수 있던 마지막 길: 반지름을 키워도 그 길을 이어 간다 */
  let good: Hint = { ...hint };
  const over = (R: number, full = false): number => {
    const own = { ...good };
    const v = needOf(a, b, R, own, !full) - long;
    if (v <= 1e-9 * long) good = own;
    return v;
  };
  for (let turn = 0; turn < 10; turn++) {
    // 드는 길이는 반지름에 따라 거의 곧게 는다: 두 끝을 이어 짚고, 더디면 반으로
    let [f, g] = [lo ? over(lo) : d - long, over(hi)];
    if (g <= 1e-9 * long) return hi;
    for (let i = 0; i < 60 && hi - lo > fine * lo; i++) {
      if (hi < 1e-9 * long) return 0;
      const by = i % 3 === 2 || !(g > f) ? 0.5 : Math.min(0.95, Math.max(0.05, -f / (g - f)));
      const m = lo + (hi - lo) * by;
      const v = over(m);
      if (v <= 1e-9 * long) [lo, f] = [m, v];
      else [hi, g] = [m, v];
    }
    if (quick || !(lo > 0)) break;
    // 어림이 더 짧은 길을 놓쳤는지: 조금 더 큰 반지름들로 끝까지 찾아 본다
    const next = [1.03, 1.005, 1.0005].map((k) => Math.min(cap, lo * k)).find((R) => R > lo && over(R, true) <= 1e-9 * long);
    if (next === undefined) break;
    [lo, hi] = [next, cap];
  }
  Object.assign(hint, good);
  return lo;
}
/**
 * 그 자세에서 3D에 그릴 줄의 점들(mm): 둔 길이를 알면 그 길이로 가장 덜 급하게 놓을 때의 것(닿지 못하면 곧은 줄), 모르면 반지름을 지키는 가장 짧은 것, 둘 다 모르면 앱이 긋는 줄.
 * 실제로 늘어진 꼴이 아니다
 */
export function shownLine(a: Spot1, b: Spot1, R: number | null, long: number | null, best = long === null ? 0 : bestBend(a, b, long)): V3[] {
  const r = long === null ? R : best;
  if (r === null) { const l = spansOf([a, b], null); return l ? splitLine(l.flat(), 0.05).at : [a.p, b.p]; }
  const way = r > 0 && Number.isFinite(r) ? shortest(a.p, a.dir, b.p, b.dir, r) : null;
  return way ? traceOf(a.p, a.dir, b.p, b.dir, r, way) : [a.p, b.p];
}

/** 한 자세의 값들 */
interface Spot {
  s: number;
  chord: number;
  need: number;
}

/** 구간 하나 */
export function rideSpan(r: Rider, x: RideSpan, mm: number): RideDone {
  const seen = new Map<number, Spot>();
  const ends = (s: number): [Spot1, Spot1] => [heldAt(r, x.a, s, mm), heldAt(r, x.b, s, mm)];
  let most = 0;
  const [hint, hint2]: [Hint, Hint] = [{}, {}];
  const look = (s: number): Spot => {
    const had = seen.get(s);
    if (had) return had;
    const [a, b] = ends(s);
    const spot = { s, chord: len(sub(b.p, a.p)), need: needOf(a, b, x.R, hint, true) };
    // 어림은 실제보다 짧지 않다: 끝까지 찾은 것 가운데 가장 긴 것보다 짧으면 그대로 두고, 길면 끝까지 찾는다. 다른 길이 더 짧아지는 데를 놓치지 않게 이따금 찾기도 한다
    if (spot.need > most || seen.size % 32 === 0) most = Math.max(most, (spot.need = needOf(a, b, x.R, hint)));
    seen.set(s, spot);
    return spot;
  };
  // ── 걸음: 두 자리가 서로 조금씩만 움직이게 ──
  /** a에 앉아서 본 b의 자리와 쪽, 서로 돈 각 */
  const seat = (s: number): { p: V3; d: V3; t: number } => {
    const A = r.at(x.a.link, s);
    const B = r.at(x.b.link, s);
    const back = (v: V3): V3 => [0, 1, 2].map((c) => v[0] * A[4 * c]! + v[1] * A[4 * c + 1]! + v[2] * A[4 * c + 2]!) as V3;
    const [p, o] = [posed(B, x.b.p.map((c) => c / mm)), posed(A, x.a.p.map((c) => c / mm))];
    return { p: back(sub(p, o)), d: back(posed(B, x.b.dir, true)), t: r.turned(x.b.link, s) - r.turned(x.a.link, s) };
  };
  type Seat = ReturnType<typeof seat> & { s: number };
  const sit = (s: number): Seat => ({ s, ...seat(s) });
  const first = [...new Set([r.from, ...(r.from < 0 && r.to > 0 ? [0] : []), ...r.knots, r.to])].sort((a, b) => a - b).map(sit);
  const size = first.reduce((m, q) => Math.max(m, len(q.p)), 1e-9);
  /** 많아야 한 걸음에 허락한 만큼의 몇 배를 갔는지 */
  const far = (a: Seat, b: Seat): number => Math.max(Math.abs(b.t - a.t) / TURN, len(sub(b.p, a.p)) / (SHIFT * size), len(sub(b.d, a.d)) / TURN);
  const steps: number[] = [first[0]!.s];
  let last = first[0]!;
  let gone = 0;
  const fill = (a: Seat, b: Seat, deep: number): void => {
    if (deep < 14 && far(a, b) > 1) {
      const m = sit((a.s + b.s) / 2);
      fill(a, m, deep + 1);
      fill(m, b, deep + 1);
    } else steps.push(b.s);
  };
  first.slice(1).forEach((q, i, all) => {
    gone += far(first[i]!, q);
    // 촘촘한 걸음은 성기게: 지나온 만큼을 더해 세므로 한 바퀴를 건너뛰지 않는다
    if (gone < 0.5 && i + 1 < all.length && q.s !== 0) return;
    fill(last, q, 0);
    [last, gone] = [q, 0];
  });
  // 한 쪽으로만 아주 길게 도는 것(벨트 · 나사)도 적어도 이만큼은
  const even = 48;
  for (let i = 1; i < even; i++) steps.push(r.from + ((r.to - r.from) * i) / even);
  // 두 자리가 같은 것에 붙어 함께 가면 어느 자세나 같다: 처음 자리에서 한 번만
  const same = x.a.link === x.b.link;
  let list = (same ? [Math.min(r.to, Math.max(r.from, 0))] : [...new Set(steps)].sort((a, b) => a - b)).map(look);
  const big = list.reduce((m, q) => Math.max(m, q.need), 1e-9);
  // ── 곧게 이어지지 않는 데를 더 나눈다: 뾰족한 봉우리와 길이 바뀌는 데 ──
  const more: Spot[] = [];
  const split = (a: Spot, b: Spot, deep: number): void => {
    if (deep > DEEP || seen.size > MANY || !(b.s - a.s > 1e-9 * (1 + Math.abs(a.s)))) return;
    const m = look((a.s + b.s) / 2);
    const bow = (u: number, v: number, w: number): boolean => Math.abs(v - (u + w) / 2) > BOW * big;
    if (!bow(a.need, m.need, b.need) && !bow(a.chord, m.chord, b.chord)) return;
    more.push(m);
    split(a, m, deep + 1);
    split(m, b, deep + 1);
  };
  list.forEach((q, i) => i && split(list[i - 1]!, q, 0));
  list = [...list, ...more].sort((a, b) => a.s - b.s);

  /** 가장 큰 값과 그 자세: 봉우리마다, 그 높이가 지금 가장 큰 것을 넘을 수 있으면 둘레를 좁힌다 */
  const top = (of: (q: Spot) => number): When => {
    let best: When = { v: -Infinity, s: 0 };
    const put = (q: Spot): number => {
      const v = of(q);
      // 같은 값이면 처음 자리에 가까운 쪽
      if (v > best.v || (v === best.v && Math.abs(q.s) < Math.abs(best.s))) best = { v, s: q.s };
      return v;
    };
    const vals = list.map(put);
    vals.forEach((v, i) => {
      const [u, w] = [vals[i - 1] ?? -Infinity, vals[i + 1] ?? -Infinity];
      if (v < u || v < w || (v === u && v === w)) return;
      const reach = Math.max(Number.isFinite(u) ? v - u : 0, Number.isFinite(w) ? v - w : 0);
      if (!(v + reach >= best.v)) return;
      let [a, b] = [list[Math.max(0, i - 1)]!.s, list[Math.min(list.length - 1, i + 1)]!.s];
      const G = 0.6180339887498949;
      let [p, q] = [b - G * (b - a), a + G * (b - a)];
      let [f, g] = [put(look(p)), put(look(q))];
      for (let k = 0; k < 26 && b - a > 1e-10 * (1 + Math.abs(a)); k++) {
        if (f >= g) {
          [b, q, g] = [q, p, f];
          p = b - G * (b - a);
          f = put(look(p));
        } else {
          [a, p, f] = [p, q, g];
          q = a + G * (b - a);
          g = put(look(q));
        }
      }
    });
    return best;
  };
  const turnBack = (w: When): When => ({ v: 0 - w.v, s: w.s });
  const need = top((q) => q.need);
  const least = turnBack(top((q) => 0 - q.need));
  const [farAt, near] = [top((q) => q.chord), turnBack(top((q) => 0 - q.chord))];
  // ── 둔 길이로 가장 급한 때 ──
  const { long } = x;
  let tight: When | null = null;
  const bend = (s: number): number => bestBend(...ends(s), long!, hint2);
  if (long !== null) {
    // 드는 길이가 긴 때와 두 자리가 가까운 때부터 보고, 지금까지의 가장 작은 반지름으로 이을 수 있는 자세는 건너뛴다
    const order = [need.s, near.s, farAt.s, ...list.map((q) => q.s)];
    for (const s of order) {
      const [a, b] = ends(s);
      if (tight && leastBend(long, len(sub(b.p, a.p))) >= tight.v && fits(a, b, tight.v, long, hint2)) continue;
      tight = { v: bend(s), s };
      if (!tight.v) break;
    }
    const at = list.findIndex((q) => q.s >= tight!.s);
    let [a, b] = [list[Math.max(0, at - 1)]!.s, list[Math.min(list.length - 1, at + 1)]!.s];
    const G = 0.6180339887498949;
    let least1: When = tight!;
    const put = (s: number): number => { const v = bestBend(...ends(s), long, hint2, true); if (v < least1.v) least1 = { v, s }; return v; };
    if (tight!.v > 0 && b > a) {
      let [p, q] = [b - G * (b - a), a + G * (b - a)];
      let [f, g] = [put(p), put(q)];
      for (let k = 0; k < 18; k++) {
        if (f <= g) {
          [b, q, g] = [q, p, f];
          p = b - G * (b - a);
          f = put(p);
        } else {
          [a, p, f] = [p, q, g];
          q = a + G * (b - a);
          g = put(q);
        }
      }
      // 어림으로 짚은 자세를 끝까지
      const v = bend(least1.s);
      if (v < tight!.v) tight = { v, s: least1.s };
    }
  }

  // ── 모자라는 자세들 ──
  const short: [number, number][] = [];
  if (x.long !== null) {
    const slack = 1e-6 + 1e-9 * x.long;
    const lack = (s: number): boolean => look(s).need > x.long! + slack;
    /** a는 모자라지 않고 b는 모자란다: 바뀌는 데를 모자라는 쪽에서 */
    const edge = (a: number, b: number): number => {
      let [u, v] = [a, b];
      for (let i = 0; i < 40 && Math.abs(v - u) > 1e-9 * (1 + Math.abs(u)); i++) {
        const m = (u + v) / 2;
        if (lack(m)) v = m;
        else u = m;
      }
      return v;
    };
    const marks = [...new Set([...list.map((q) => q.s), need.s])].sort((a, b) => a - b);
    const on = marks.map(lack);
    marks.forEach((s, i) => {
      if (!on[i]) return;
      if (!on[i - 1]) short.push([i ? edge(marks[i - 1]!, s) : s, s]);
      const now = short[short.length - 1]!;
      now[1] = on[i + 1] === false ? edge(marks[i + 1]!, s) : s;
    });
  }
  // ── 그래프 ──
  const pick = (many: number, own: readonly number[]): number[] => {
    const every = Math.max(1, Math.ceil(list.length / many));
    return [...new Set([...list.filter((_, i) => i % every === 0 || i === list.length - 1).map((q) => q.s), ...own])].sort((a, b) => a - b);
  };
  const [at, arcs] = [pick(PLOT, [need.s]), long === null ? [] : pick(ARCS, [tight!.s])];
  const lead = x.lead ?? 0;
  const more1 = (w: When): When => ({ v: w.v + lead, s: w.s });
  return {
    need: more1(need), least: more1(least), far: more1(farAt), near: more1(near), short, tight,
    twist: same ? { v: 0, s: list[0]!.s, hidden: false } : twistIn(r, x, mm, list.map((q) => q.s)),
    loose: long === null ? null : leastBend(long, near.v), looseLeast: leastBend(need.v, near.v),
    line: { s: at, need: at.map((s) => look(s).need + lead) }, // 그래프의 것은 어림이라 실제보다 작을 수 있다. 어느 자세나 가장 급한 때보다는 덜 급한 것을 앞에서 보았다
    bend: { s: arcs, r: arcs.map((s) => Math.max(tight!.v, bestBend(...ends(s), long!, hint2, true, 1e-3))) },
    looked: seen.size,
  };
}
/** 그 구간의 꼬이는 각. poses는 두 자리가 서로 조금씩만 움직인 걸음들 */
function twistIn(r: Rider, x: RideSpan, mm: number, poses: readonly number[]): Twist | null {
  const side = anySide(x.a.dir);
  const own = (h: Hold, n: V3) => (s: number): Grip => ({ ...heldAt(r, h, s, mm), side: posed(r.at(h.link, s), n, true) });
  // 조립된 자리에서 줄을 따라 옮겨 온 쪽이 둘째 자리의 옆이다: 거기서 꼬임이 0이다
  const other = carried({ ...x.a, side }, { ...x.b, side });
  if (!other) return null;
  const [a, b] = [own(x.a, side), own(x.b, other)];
  const home = r.free ? 0 : Math.min(r.to, Math.max(r.from, 0));
  // 조립된 자리가 범위 밖이면 거기서부터 따라간다
  const to = home < r.from ? r.from : home > r.to ? r.to : home;
  const way = Array.from({ length: to === home ? 0 : 200 }, (_, i) => home + ((to - home) * i) / 200);
  return twistOf((s) => [a(s), b(s)], [...new Set([...way, home, ...poses])].sort((p, q) => p - q), home, r.from, r.to);
}
/** 물음의 구간들. 기구가 움직일 수 없으면 오류 */
export function ride(ask: Omit<RideAsk, 'id' | 'type'>): RideDone[] {
  const r = riderOf(ask.move, ask.from, ask.to);
  if (!r) throw new Error('처음 자리에서 기구가 어느 쪽으로 갈지 정해지지 않습니다');
  return ask.spans.map((x) => rideSpan(r, x, ask.mm));
}
