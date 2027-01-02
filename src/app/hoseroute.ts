/**
 * 놓인 그대로의 줄을 구간마다 고른다(628차 — 순수, DOM 없음. 워커 hose.worker.ts). 구간은 잇달은 두 자리 사이이고, 대개 hose.ts의 곡선 하나다. 그것으로 모자란 데를 여기서 더한다.
 *
 * - 쪽이 상대와 어긋나 되돌아가야 하는 두 자리는 곡선 하나로 이으면 뾰족하게 접히고, 줄의 길이를 실제로 드는 것보다 짧게 말한다(마주 보고 되돌아가면 두 점의 곧은 거리만큼). 그런 구간은 원호와 곧은 토막으로 돌아가는 길
 *   (hosereach.ts)로 잇는다: 굽힘 반지름을 알면 그것을 지키는 가장 짧은 것, 모르면 굽은 정도와 길이를 함께 보아 고른 것
 * - 굽힘 반지름을 지키려고 몇 바퀴를 돌아야 하는 데(클램프 둘이 너무 가까움)에서는 그렇게 돌리지 않는다: 곡선 하나로 두고, 모자란 반지름을 말한다
 * - 끝 이음에서 곧게 나갈 길이(lead)가 있으면 그만큼 곧게 간 뒤부터 굽는다. 곧은 토막은 그 끝의 구간에 든다
 * 일의 양: 점의 수에 비례. 접히는 구간마다 가장 짧은 길을 한 번(굽힘 반지름을 모르면 다섯 번)
 */
import type { V3 } from '../math';
import { add, type Cubic, cross, len, longOf, routeOf, type Stop, sub, tightest, unit } from './hose';
import { shortest, type Way } from './hosereach';

/** 지나갈 자리. lead는 그 끝에서 곧게 나갈(들어올) 길이 */
export type Seat = Stop & { lead?: number };
/** 굽기 시작하는(끝나는) 자리 */
export function bentFrom(stops: readonly Seat[]): Stop[] {
  const last = stops.length - 1;
  return stops.map((s, i) => (s.lead && s.dir && (i === 0 || i === last) ? { p: add(s.p, s.dir, i ? 0 - s.lead : s.lead), dir: s.dir } : { p: s.p, ...(s.dir ? { dir: s.dir } : {}) }));
}
const straight = (p: V3, q: V3): Cubic => [p, add(p, sub(q, p), 1 / 3), add(p, sub(q, p), 2 / 3), q];

/** 원호 하나(축 k 둘레로 각 a)를 곡선들로: 30°마다. 반지름의 어긋남은 1만분의 3보다 작다 */
function bows(p: V3, t: V3, n: V3, a: number, R: number, out: Cubic[]): { p: V3; t: V3; n: V3 } {
  const many = Math.ceil(a / (Math.PI / 6) - 1e-9);
  if (many < 1) return { p, t, n };
  const step = a / many;
  const [c, s, h] = [Math.cos(step), Math.sin(step), (4 / 3) * Math.tan(step / 4) * R];
  for (let i = 0; i < many; i++) {
    const q = add(add(p, t, R * s), n, R * (1 - c));
    const [u, m] = [add([t[0] * c, t[1] * c, t[2] * c], n, s), add([n[0] * c, n[1] * c, n[2] * c], t, 0 - s)];
    out.push([p, add(p, t, h), add(q, u, 0 - h), q]);
    [p, t, n] = [q, u, m];
  }
  return { p, t, n };
}
const sideOf = (u: V3): [V3, V3] => {
  const e = unit(cross(u, Math.abs(u[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0]));
  return [e, cross(u, e)];
};
const mix = (e: V3, f: V3, x: number, y: number): V3 => add([e[0] * x, e[1] * x, e[2] * x], f, y);
const back = (q: Cubic): Cubic => [q[3], q[2], q[1], q[0]];
const minus = (v: V3): V3 => [0 - v[0], 0 - v[1], 0 - v[2]];
/** hosereach.ts의 길을 곡선들로 옮긴다 */
export function curvesOf(p: V3, u: V3, q: V3, v: V3, R: number, w: Way): Cubic[] {
  const out: Cubic[] = [];
  if (w.x) {
    // 원호 다섯: 굽은 쪽의 각은 비틀리지 않게 옮긴 틀에서 잰 것
    let [at, t, [e, f]] = [p, u, sideOf(u)];
    for (let i = 0; i < w.x.length; i += 2) {
      const [turn, a] = [w.x[i]!, w.x[i + 1]!];
      const n = mix(e, f, Math.cos(turn), Math.sin(turn));
      const b = mix(f, e, Math.cos(turn), 0 - Math.sin(turn));
      const got = bows(at, t, n, a, R, out);
      [at, t] = [got.p, got.t];
      // 굽은 평면에 수직인 쪽은 그대로다
      [e, f] = [mix(got.n, b, Math.cos(turn), 0 - Math.sin(turn)), mix(got.n, b, Math.sin(turn), Math.cos(turn))];
    }
  } else {
    const arm = (o: V3, t: V3, [x, y]: readonly [number, number], to: Cubic[]): V3 => {
      const [e, f] = sideOf(t);
      const a = Math.hypot(x, y);
      return a > 1e-9 ? bows(o, t, mix(e, f, x / a, y / a), a, R, to).p : o;
    };
    const tail: Cubic[] = [];
    const a = arm(p, u, w.a, out);
    const b = arm(q, minus(v), w.b, tail);
    if (len(sub(b, a)) > 1e-7 * R) out.push(straight(a, b));
    out.push(...tail.reverse().map(back));
  }
  // 끝자리의 어긋남(반지름의 1억분의 1)을 없앤다: 끝과 쪽은 넣은 것 그대로다
  const last = out[out.length - 1];
  if (!last) return [];
  out[out.length - 1] = [last[0], last[1], add(q, v, 0 - len(sub(last[3], last[2]))), q];
  return out;
}

/** 두 점 사이의 곧은 거리의 이 몫보다 급하게 굽으면 다른 길을 찾아 본다 */
const SHARP = 1 / 5;
/** 굽힘 반지름을 모를 때 대어 볼 반지름(곧은 거리의 몫) */
const TRY = [0.1, 0.15, 0.2, 0.3, 0.4];
/** 굽힘 반지름을 지키는 길은 그보다 이만큼 완만하게: 곡선으로 옮긴 어긋남과 가장 급한 데를 작은 쪽으로 적는 만큼 */
const EASY = 1.002;

/** 구간마다의 곡선들. R은 가운데 줄의 가장 작은 굽힘 반지름(모르면 null). 줄을 지을 수 없으면 null(hose.ts routeOf) */
export function spansOf(seats: readonly Seat[], R: number | null): Cubic[][] | null {
  const stops = bentFrom(seats);
  const plain = routeOf(stops);
  if (!plain) return null;
  const spans = plain.map((q): Cubic[] => {
    const c = len(sub(q[3], q[0]));
    const r = tightest(q).r;
    // 넣은 반지름을 지키거나, 모를 때는 눈에 띄게 급하지 않으면 그대로
    if (r >= (R === null ? SHARP * c : R * (1 - 1e-9))) return [q];
    const [u, v] = [unit(sub(q[1], q[0])), unit(sub(q[3], q[2]))];
    let best: { l: Cubic[]; cost: number } = { l: [q], cost: c / r + longOf(q) / c };
    for (const k of R === null ? TRY.map((x) => x * c) : [R * EASY]) {
      const w = shortest(q[0], u, q[3], v, k);
      if (w && c / k + w.mm / c < best.cost) {
        const l = curvesOf(q[0], u, q[3], v, k, w);
        if (l.length) best = { l, cost: c / k + w.mm / c };
      }
    }
    return best.l;
  });
  const [a, z] = [seats[0]!, seats[seats.length - 1]!];
  if (a.lead) spans[0]!.unshift(straight(a.p, stops[0]!.p));
  if (z.lead) spans[spans.length - 1]!.push(straight(stops[stops.length - 1]!.p, z.p));
  return spans;
}
