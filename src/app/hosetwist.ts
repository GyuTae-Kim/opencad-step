/**
 * 움직이는 동안 줄의 두 자리가 줄 둘레로 서로 돈 각(628차 — 순수, DOM 없음. 워커 hose.worker.ts): 줄은 두 끝이 물려 있어, 자리가 돌면 그만큼 꼬인다. 길이 1 m에 몇 도인지까지만 알린다.
 *
 * - 조립된 자리에서 꼬이지 않게 물린 것으로 본다. 자세마다 첫 자리의 옆을 가리키는 쪽을 줄을 따라 비틀리지 않게 옮겨, 둘째 자리의 것과 얼마나 어긋났는지를 잰다. 한 바퀴를 넘는 것도 센다
 * - 줄을 따라 옮기는 것은 「나가는 쪽 → 두 자리를 잇는 곧은 쪽 → 들어가는 쪽」의 차례다. 한 평면에서 굽는 줄은 평면 안에서 어떻게 굽든 답이 같다. 평면을 벗어나 늘어진 줄은 그 꼴만큼 다를 수 있다
 * - 나가는 쪽이 상대의 거의 반대편일 때는 어느 쪽으로 돌아가는지에 따라 답이 갈린다: 그런 자세는 빼고 재고, 뺐다고 알린다
 */
import type { V3 } from '../math';
import { cross, dot, len, sub, unit } from './hose';

/** 그 자세에서 붙잡은 자리 하나: 자리 · 지나가는 쪽 · 옆을 가리키는 쪽(함께 돈다) */
export interface Grip {
  p: V3;
  dir: V3;
  side: V3;
}
export interface Twist {
  /** 가장 많이 꼬인 때의 각(라디안, 0 이상)과 그 자세 */
  v: number;
  s: number;
  /** 되돌아 나가 잴 수 없던 자세가 있는지 */
  hidden: boolean;
}
/** 되돌아 나간다고 볼 각의 코사인(반대편에서 15°) */
const BACK = -Math.cos(Math.PI / 12);
/** 쪽 u에 수직인 v를, u가 w로 바로 돌아가는 만큼 돌린다 */
export function carry(u: V3, w: V3, v: V3): V3 {
  const k = cross(u, w);
  const c = dot(u, w);
  // 로드리게스: v·c + k×v + k(k·v) ÷ (1 + c)
  const [x, d] = [cross(k, v), dot(k, v) / (1 + c)];
  return [v[0] * c + x[0] + k[0] * d, v[1] * c + x[1] + k[1] * d, v[2] * c + x[2] + k[2] * d];
}
export const anySide = (u: V3): V3 => unit(cross(u, Math.abs(u[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0]));
/** 첫 자리의 옆을 둘째 자리까지 옮긴 것. 되돌아 나가거나 두 자리가 겹치면 null */
export function carried(a: Grip, b: Grip): V3 | null {
  const d = sub(b.p, a.p);
  if (!(len(d) > 1e-9)) return null;
  const w = unit(d);
  if (dot(a.dir, w) < BACK || dot(b.dir, w) < BACK) return null;
  return carry(w, b.dir, carry(a.dir, w, a.side));
}
/** 둘째 자리의 옆이, 줄을 따라 옮겨 온 첫 자리의 옆에서 돌아간 각(−π ~ π) */
function turnOf(a: Grip, b: Grip): number | null {
  const n = carried(a, b);
  return n && Math.atan2(dot(cross(n, b.side), b.dir), dot(n, b.side));
}
/**
 * 자세들(작은 것부터. 조립된 자리 home이 들어 있다)에서 가장 많이 꼬인 때. 잇달은 자세는 두 자리가 서로 조금씩만 움직인 것이어야 한다. 조립된 자리를 잴 수 없으면 null
 */
export function twistOf(at: (s: number) => readonly [Grip, Grip], poses: readonly number[], home: number, from: number, to: number): Twist | null {
  const first = at(home);
  const zero = turnOf(...first);
  if (zero === null) return null;
  const out: Twist = { v: 0, s: home, hidden: false };
  const near = (raw: number, was: number): number => raw - 2 * Math.PI * Math.round((raw - was) / (2 * Math.PI));
  const walk = (list: readonly number[]): void => {
    let was = zero;
    let prev = home;
    const put = (s: number, v: number): number => {
      const size = Math.abs(v - zero);
      if (s >= from && s <= to && size > out.v * (1 + 1e-9) + 1e-9) [out.v, out.s] = [size, s];
      return size;
    };
    list.forEach((s, i) => {
      const raw = turnOf(...at(s));
      if (raw === null) {
        if (s >= from && s <= to) out.hidden = true;
        return;
      }
      const before = was;
      const now = (was = near(raw, was));
      const size = put(s, now);
      const next = list[i + 1];
      const more = next === undefined ? null : turnOf(...at(next));
      // 걸음 사이의 봉우리: 둘레를 좁힌다
      if (next !== undefined && more !== null && size > Math.abs(before - zero) && size > Math.abs(near(more, now) - zero) && size > out.v * (1 - 1e-2)) {
        let [a, b] = [prev, next];
        for (let k = 0; k < 24; k++) {
          const [p, q] = [a + 0.382 * (b - a), a + 0.618 * (b - a)];
          const [f, g] = [p, q].map((x) => { const r = turnOf(...at(x)); return r === null ? 0 : put(x, near(r, now)); });
          if (f! > g!) b = q;
          else a = p;
        }
      }
      prev = s;
    });
  };
  walk(poses.filter((s) => s > home));
  walk(poses.filter((s) => s < home).reverse());
  return out;
}
