/**
 * 바닥에 남은 살(605차 — 깎기 표 mill.ts가 부른다. 순수, DOM 없음): 홈 · 포켓 · 막힌 구멍의 바닥에서 깎는 방향으로 곧장 더 들어갈 때, 살이 처음 끝나는 데까지의 가장 얇은 데.
 *
 * - 자리를 찍어 재지 않는다: 바닥의 삼각형마다 그 밑에서 등을 보이는 삼각형과 깎는 방향으로 내려다본 그림이 겹치는 데를 잘라, 그 귀에서 잰다(두 평면 사이의 거리는 귀에서 가장 작다). 좁게 겹친 데도 놓치지 않는다
 * - 바닥 밑에서 처음 만나는 면이 살의 끝이므로 가장 가까운 것이 답이다. 굽은 면은 찾은 자리 둘레에서 식으로 다시 잰다
 * - 등을 보이는 면은 바닥과 이루는 각이 59°보다 작은 것만이고(두께 wall.ts와 같다), 바닥과 모서리를 나눠 쓰는 면은 보지 않는다(날카롭게 끝나는 가장자리는 늘 0이다)
 * - 606차 aslant: 바닥의 테두리(벽과 만나는 귀)와 둥글린 귀에서 비스듬히 밑으로 가장 가까운 겉까지. 곧장 밑과 곧장 옆은 두꺼워도 바깥 모를 딴 데나 옆에서 판 홈의 귀가 가까우면 거기가 가장 얇다
 * 하는 일의 양: 바닥의 삼각형마다 나무를 한 번 내려간다. 길이는 mm, 자리는 바디의 가운데(b.o)에서
 */
import { closestPtTri, closestTriTri } from 'opencad-viewer3d/closest';
import { addScaled, cross, dist, dot, normalize, scale, sub, type V3 } from '../math';
import { offQuadric } from '../quadric';
import { around, type Body, corners3, isFlat, lies, planeGap } from './wallbody';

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

/** 바닥에 나란한 데서 이만큼은 밑으로 가야 비스듬한 것이다(10° 안팎의 기운 바깥 벽은 벽의 두께다) */
const DOWN = 0.17;
/** 곧장 밑의 두께보다 이 몫은 얇아야 적는다: 살짝 기운 밑면에서는 둘이 같은 말이다 */
export const THINNER = 0.99;

/** 삼각형 A의 점에서 B의 점으로 갈 때 d 쪽으로 가는 길이의 가장 작은 것 */
function span(A: readonly V3[], B: readonly V3[], d: V3): number {
  return Math.min(dot(B[0]!, d), dot(B[1]!, d), dot(B[2]!, d)) - Math.max(dot(A[0]!, d), dot(A[1]!, d), dot(A[2]!, d));
}

/** p에서 r 안에 닿는 상자의 삼각형마다 visit. visit이 참을 돌려주면 그친다 */
function close(b: Body, lo: V3, hi: V3, r: () => number, visit: (t: number) => boolean): boolean {
  const { box, node, order } = b.few;
  for (const B of b.boards) {
    const mid = scale([lo[0] + hi[0], lo[1] + hi[1], lo[2] + hi[2]], 0.5);
    const half = dist(lo, hi) / 2;
    if (planeGap(b, B.g, mid) <= half + r() + B.dev && around(B, mid, half + r(), visit)) return true;
  }
  const stack = order.length ? [0] : [];
  while (stack.length) {
    const i = stack.pop()!;
    const o = i * 6;
    let far = 0;
    for (let c = 0; c < 3; c++) far += Math.max(0, box[o + c]! - hi[c]!, lo[c]! - box[o + 3 + c]!) ** 2;
    if (far > r() ** 2) continue;
    const [a, count] = [node[i * 2]!, node[i * 2 + 1]!];
    if (count) {
      for (let j = a; j < a + count; j++) if (visit(order[j]!)) return true;
    } else if (a !== 0xffffffff) stack.push(a, a + 1);
  }
  return false;
}

/**
 * 바닥 floors의 테두리와 굽은 데에서, d의 맞은편으로 비스듬히 살을 지나 나오는 가장 가까운 데(606차). least보다 가까운 것만. onto(f, p)는 면 f에서 p에 가장 가까운 자리(식으로, 모르면 null).
 * 평평한 바닥의 안쪽에서 가장 가까운 데는 언제나 곧장 밑이라 테두리만 본다. 찾은 자리는 그 둘레의 삼각형 가운데서도 가장 가까워야 한다: 삼각형을 나눈 금 위의 점은 그 면을 따라 더 가까워지면 답이 아니다
 */
export function aslant(b: Body, floors: ReadonlySet<number>, tris: readonly number[], d: V3, skip: (f: number) => boolean, least: number, onto: (f: number, p: V3) => V3 | null): { s: number; p: V3; f: number } | null {
  const tiny = 1e-6 * b.size;
  let best = least;
  let got: { p: V3; q: V3; t: number; u: number } | null = null;
  const facing = (t: number): V3 => (b.q[b.F[t]!]?.kind === 'plane' ? b.q[b.F[t]!]!.a : [b.N[t * 3]!, b.N[t * 3 + 1]!, b.N[t * 3 + 2]!]);
  for (const t of tris) {
    const n = facing(t);
    if (isFlat(b, t) || !(dot(n, d) > -1e-6) || !(b.bent[b.F[t]!] || b.rim[t])) continue;
    const T = corners3(b, t);
    const [lo, hi] = [Math.min, Math.max].map((m) => [0, 1, 2].map((c) => m(T[0][c]!, T[1][c]!, T[2][c]!)) as V3) as [V3, V3];
    close(b, lo, hi, () => best, (u) => {
      const f = b.F[u]!;
      if (isFlat(b, u) || floors.has(f) || skip(f)) return false;
      const U = corners3(b, u);
      // 어느 두 점을 이어도 밑으로 가지 않거나, 살 쪽이 아니거나, 저쪽 면을 안에서 만나지 않으면 거리를 재지 않는다(아래의 세 조건을 꼭짓점으로 미리 — 609차)
      if (span(T, U, d) >= 0 || span(T, U, n) >= 0 || span(U, T, facing(u)) >= 0) return false;
      const { c1, c2, d2 } = closestTriTri(T, U);
      const s = Math.sqrt(d2);
      if (!(s > tiny && s < best - tiny)) return false;
      const g = scale(sub(c2, c1), 1 / s);
      if (!(dot(g, d) < -DOWN) || !(dot(g, n) < -0.05) || !(dot(g, facing(u)) > 1e-3)) return false;
      // 평평한 면에서는 그 면을 따라 조금 옮긴 자리도 면 위면 답이 아니다: 바늘처럼 가는 삼각형은 이웃으로 넘어가도 끝자리만큼만 가까워져, 바깥 옆벽의 금을 답으로 냈다(612차)
      if (!b.bent[f]) {
        const m = facing(u);
        const w = addScaled(sub(c1, c2), m, s * dot(g, m));
        const l = Math.hypot(w[0], w[1], w[2]);
        const o = addScaled(c2, w, (20 * tiny) / (l || 1));
        if (l > 1e-3 * s && close(b, o, o, () => tiny, (k) => dist(closestPtTri(o, ...corners3(b, k)), o) <= tiny)) return false;
      }
      if (close(b, c2, c2, () => tiny, (k) => !isFlat(b, k) && dist(closestPtTri(c2, ...corners3(b, k)), c2) <= tiny && dist(closestPtTri(c1, ...corners3(b, k)), c1) < s - tiny)) return false;
      best = s;
      got = { p: c1, q: c2, t, u };
      return false;
    });
  }
  if (!got) return null;
  const at = got as { p: V3; q: V3; t: number; u: number };
  const [f, g] = [b.F[at.t]!, b.F[at.u]!];
  // 두 면의 식과 모서리의 곡선 위에서 번갈아 가장 가까운 데로
  let [p, q]: [V3, V3] = [at.p, at.q];
  for (let i = 0; i < 200; i++) {
    const p1 = onto(f, q);
    const q1 = p1 && onto(g, p1);
    if (!q1) return { s: best, p: at.p, f: g };
    const moved = dist(p1!, p) + dist(q1, q);
    [p, q] = [p1!, q1];
    if (moved < 1e-9 * b.size) break;
  }
  const s = dist(p, q);
  // 식의 자리가 찾은 것과 딴판이면 다른 데로 넘어간 것이다(평평한 면도 둥근 테두리는 처진다)
  return Math.abs(s - best) <= 8 * b.rough + 1e-3 && dot(sub(q, p), d) < -DOWN * s ? { s, p, f: g } : { s: best, p: at.p, f: g };
}
