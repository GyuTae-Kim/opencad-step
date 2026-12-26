/**
 * 바닥에 남은 살(605차 — 깎기 표 mill.ts가 부른다. 순수, DOM 없음): 홈 · 포켓 · 막힌 구멍의 바닥에서 깎는 방향으로 곧장 더 들어갈 때, 살이 처음 끝나는 데까지의 가장 얇은 데.
 *
 * - 자리를 찍어 재지 않는다: 바닥의 삼각형마다 그 밑에서 등을 보이는 삼각형과 깎는 방향으로 내려다본 그림이 겹치는 데를 잘라, 그 귀에서 잰다(두 평면 사이의 거리는 귀에서 가장 작다). 좁게 겹친 데도 놓치지 않는다
 * - 바닥 밑에서 처음 만나는 면이 살의 끝이므로 가장 가까운 것이 답이다. 굽은 면은 찾은 자리 둘레에서 식으로 다시 잰다
 * - 등을 보이는 면은 바닥과 이루는 각이 59°보다 작은 것만이고(두께 wall.ts와 같다), 바닥과 모서리를 나눠 쓰는 면은 보지 않는다(날카롭게 끝나는 가장자리는 늘 0이다)
 * 하는 일의 양: 바닥의 삼각형마다 나무를 한 번 내려간다. 길이는 mm, 자리는 바디의 가운데(b.o)에서
 */
import { addScaled, cross, dot, normalize, sub, type V3 } from '../math';
import { offQuadric } from '../quadric';
import { around, type Body, corners3, isFlat, lies } from './wallbody';

type P2 = readonly [number, number];
/** 바닥과 등진 면으로 볼 기울기 */
const FACING = 0.515;

/** 볼록한 두 다각형(반시계)이 겹친 데의 귀들 */
function clip(p: readonly P2[], q: readonly P2[], slack: number): P2[] {
  let out: P2[] = [...p];
  for (let i = 0; i < q.length && out.length; i++) {
    const [a, b] = [q[i]!, q[(i + 1) % q.length]!];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (!(l > 0)) return [];
    const side = ([x, y]: P2): number => ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / l - slack;
    const next: P2[] = [];
    out.forEach((u, k) => {
      const v = out[(k + 1) % out.length]!;
      const [s, t] = [side(u), side(v)];
      if (s >= 0) next.push(u);
      if (s >= 0 !== t >= 0) next.push([u[0] + ((v[0] - u[0]) * s) / (s - t), u[1] + ((v[1] - u[1]) * s) / (s - t)]);
    });
    out = next;
  }
  return out;
}

/** 면 floors의 d를 보는 데에서 −d로 잰 가장 얇은 살. skip이 참인 면은 보지 않는다. 밑이 끝까지 비었으면(닫히지 않은 겉) null */
export function restOf(b: Body, floors: ReadonlySet<number>, tris: readonly number[], d: V3, skip: (f: number) => boolean): { s: number; p: V3; f: number } | null {
  const x = normalize(cross(Math.abs(d[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], d));
  const y = cross(d, x);
  const flat = (p: V3): P2 => [dot(p, x), dot(p, y)];
  /** 평면이면 식의 법선으로: 가는 삼각형의 법선은 끝자리에 흔들린다 */
  const face = (t: number): V3 => (b.q[b.F[t]!]?.kind === 'plane' ? b.q[b.F[t]!]!.a : [b.N[t * 3]!, b.N[t * 3 + 1]!, b.N[t * 3 + 2]!]);
  const tiny = 1e-6 * b.size;
  let best = Infinity;
  let got: { p: V3; t: number; u: number } | null = null;
  const { box, node, order } = b.few;
  for (const t of tris) {
    if (isFlat(b, t)) continue;
    const n = face(t);
    if (!(dot(n, d) > FACING)) continue;
    const T = corners3(b, t);
    const A = T.map(flat);
    const [a0, a1, b0, b1] = [Math.min(A[0]![0], A[1]![0], A[2]![0]), Math.max(A[0]![0], A[1]![0], A[2]![0]), Math.min(A[0]![1], A[1]![1], A[2]![1]), Math.max(A[0]![1], A[1]![1], A[2]![1])];
    const heights = T.map((p) => dot(p, d));
    const [low, high] = [Math.min(heights[0]!, heights[1]!, heights[2]!), Math.max(heights[0]!, heights[1]!, heights[2]!)];
    const visit = (u: number): boolean => {
      const f = b.F[u]!;
      if (isFlat(b, u) || floors.has(f) || skip(f)) return false;
      const m = face(u);
      const k = dot(m, d);
      if (!(k < -FACING)) return false;
      const U = corners3(b, u);
      const over = clip(A, U.map(flat).reverse(), tiny);
      for (const [i, j] of over) {
        // 두 삼각형의 평면에서 그 자리의 높이
        const at = (o: V3, w: V3, c: number): number => dot(o, d) + (dot(w, x) * (dot(o, x) - i) + dot(w, y) * (dot(o, y) - j)) / c;
        const top = at(T[0], n, dot(n, d));
        const s = top - at(U[0], m, k);
        if (s > tiny && s < best) {
          best = s;
          got = { p: addScaled(addScaled([d[0] * top, d[1] * top, d[2] * top], x, i), y, j), t, u };
        }
      }
      return false;
    };
    // 큰 평면은 바둑판으로: 바닥과 나란한 것만(기운 것은 자리가 옮겨진다)
    for (const B of b.boards) {
      const q = b.q[B.g]!;
      const c = dot(q.a, d);
      if (!(c < -FACING)) continue;
      const far = high - dot(q.o, d);
      if (c < -1 + 1e-9 && (far < 0 || low - dot(q.o, d) >= best - tiny)) continue;
      const mid: V3 = [0, 1, 2].map((v) => (T[0][v]! + T[1][v]! + T[2][v]!) / 3) as V3;
      const s = dot(sub(q.o, mid), q.a) / -c;
      around(B, addScaled(mid, d, -s), T.reduce((r, p) => Math.max(r, Math.hypot(p[0] - mid[0], p[1] - mid[1], p[2] - mid[2])), 0) / -c, visit);
    }
    const stack = order.length ? [0] : [];
    while (stack.length) {
      const i = stack.pop()!;
      const o = i * 6;
      const half: V3 = [(box[o + 3]! - box[o]!) / 2, (box[o + 4]! - box[o + 1]!) / 2, (box[o + 5]! - box[o + 2]!) / 2];
      const mid: V3 = [box[o]! + half[0], box[o + 1]! + half[1], box[o + 2]! + half[2]];
      const wide = (w: V3): number => half[0] * Math.abs(w[0]) + half[1] * Math.abs(w[1]) + half[2] * Math.abs(w[2]) + tiny;
      const [u, v, h] = [dot(mid, x), dot(mid, y), dot(mid, d)];
      const [r0, r1, r2] = [wide(x), wide(y), wide(d)];
      if (u - r0 > a1 || u + r0 < a0 || v - r1 > b1 || v + r1 < b0 || h - r2 > high || low - h - r2 >= best - tiny) continue;
      const [a, count] = [node[i * 2]!, node[i * 2 + 1]!];
      if (count) for (let j = a; j < a + count; j++) visit(order[j]!);
      else if (a !== 0xffffffff) stack.push(a, a + 1);
    }
  }
  if (!got) return null;
  const { p, t, u } = got as { p: V3; t: number; u: number };
  return { s: best, p, f: b.F[u]!, ...(b.bent[b.F[t]!] || b.bent[b.F[u]!] ? finer(b, p, best, b.F[t]!, b.F[u]!, d, x, y) : {}) };
}
/** 굽은 면이면 찾은 자리 둘레에서 두 면의 식으로 가장 얇은 데를 */
function finer(b: Body, p: V3, s: number, f: number, g: number, d: V3, x: V3, y: V3): { s: number; p: V3 } | null {
  /** o를 지나 d를 따라가는 선이 면 h를 만나는 자리(곁에서) */
  const onto = (o: V3, h: number): V3 | null => {
    const q = b.q[h];
    if (!q) return null;
    let at = o;
    for (let i = 0; i < 12; i++) {
      const w = offQuadric(q, at);
      const k = dot(w.n, d);
      if (Math.abs(k) < 0.1) return null;
      at = addScaled(at, d, -w.d / k);
      if (Math.abs(w.d) < 1e-10 * b.size) break;
    }
    return lies(b, at, 3 * b.sag[h]! + 1e-6 * b.size, b.same[h]!) ? at : null;
  };
  const look = (o: V3): { s: number; p: V3 } | null => {
    const top = onto(o, f);
    const low = top && onto(addScaled(top, d, -s), g);
    return low && { s: dot(sub(top!, low), d), p: top! };
  };
  let best = look(p);
  if (!best) return null;
  for (let step = 0.05 * b.size; step > 1e-7 * b.size; ) {
    let moved = false;
    // 면의 끝을 따라 미끄러지게 여러 쪽으로
    for (let k = 0; k < 24; k++) {
      const next = look(addScaled(addScaled(best.p, x, step * Math.cos((k * Math.PI) / 12)), y, step * Math.sin((k * Math.PI) / 12)));
      if (next && next.s > 0 && next.s < best.s - 1e-12) [best, moved] = [next, true];
    }
    if (!moved) step /= 2;
  }
  // 식의 자리가 찾은 것과 딴판이면 다른 데로 넘어간 것이다
  return best.s < s + 4 * (b.sag[f]! + b.sag[g]!) + 1e-3 ? best : null;
}
