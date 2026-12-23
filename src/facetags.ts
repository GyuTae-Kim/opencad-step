/**
 * 두 판의 같은 면에 같은 번호를 매긴다(568차 — 순수, 견주기 워커에서 돈다). PMI와 색이 「같은 면」에 붙어 있는지 볼 바탕이다.
 *
 * 개체 번호 · 면 차례 · 면을 적은 꼴 · 이음선 자리는 다시 내보내면 달라지므로 겹쳐 놓은 자리에서 본다:
 *   1. 넓이 · 넓이 가운데 · 둘러싼 상자가 맞는 면끼리 하나씩(서로 가장 가까운 것만)
 *   2. 나눈 꼴이 다른 면(원기둥 하나 ↔ 반쪽 둘)은 한쪽 면 위의 점이 놓이는 상대 면과 한 묶음으로
 * 모양이 바뀐 부품은 facediff.ts가 짝지은 면(지름이 바뀐 구멍 · 옮겨진 면)을 먼저 받는다. 짝이 없는 면은 저마다 제 번호다
 */
import type { FaceRef } from './facediff';
import { addScaled, cross, dist, dot, len, type M4, scale, sub, transformPoint, type V3 } from './math';
import { Near, type Shape } from './shapesame';

/** 바디/면 → 번호 */
export interface FaceTags {
  old: Map<string, number>;
  now: Map<string, number>;
}
export const faceKey = (b: number, f: number): string => `${b}/${f}`;

interface Look {
  at: FaceRef;
  A: number;
  K: V3;
  lo: V3;
  hi: V3;
  /** 상자의 대각선 */
  R: number;
  /** 세모꼴 꼭짓점 */
  tri: V3[];
}

/** 모양의 면들(M으로 옮긴 자리) */
function looks(s: Shape, M: M4 | null): Look[] {
  return s.bodies.flatMap(({ job, xf }, b) => {
    const out: Look[] = [];
    for (let f = 0; f < job.faces.length; f++) {
      const x: Look = { at: [b, f], A: 0, K: [0, 0, 0], lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity], R: 0, tri: [] };
      for (let i = job.faceTri[f]! * 3; i < job.faceTri[f + 1]! * 3; i++) {
        const k = job.I[i]! * 3;
        const p0 = transformPoint(xf, [job.P[k]!, job.P[k + 1]!, job.P[k + 2]!]);
        const p = M ? transformPoint(M, p0) : p0;
        x.tri.push(p);
        for (let c = 0; c < 3; c++) [x.lo[c], x.hi[c]] = [Math.min(x.lo[c]!, p[c]!), Math.max(x.hi[c]!, p[c]!)];
      }
      if (!x.tri.length) continue;
      for (let i = 0; i < x.tri.length; i += 3) {
        const [p, q, r] = [x.tri[i]!, x.tri[i + 1]!, x.tri[i + 2]!];
        const a = len(cross(sub(q, p), sub(r, p))) / 2;
        x.A += a;
        for (const v of [p, q, r]) x.K = addScaled(x.K, v, a / 3);
      }
      x.K = x.A > 0 ? scale(x.K, 1 / x.A) : x.tri[0]!;
      x.R = dist(x.lo, x.hi);
      out.push(x);
    }
    return out;
  });
}

/** 점 p에서 세모꼴 (a, b, c)까지의 거리 */
function toTri(p: V3, a: V3, b: V3, c: V3): number {
  const n = cross(sub(b, a), sub(c, a));
  const nn = dot(n, n);
  const inside = nn > 0 && [[a, b], [b, c], [c, a]].every(([u, v]) => dot(cross(sub(v!, u!), sub(p, u!)), n) >= 0);
  if (inside) return Math.abs(dot(sub(p, a), n)) / Math.sqrt(nn);
  let d = Infinity;
  for (const [u, v] of [[a, b], [b, c], [c, a]] as const) {
    const e = sub(v, u);
    const t = Math.max(0, Math.min(1, dot(sub(p, u), e) / (dot(e, e) || 1)));
    d = Math.min(d, dist(p, addScaled(u, e, t)));
  }
  return d;
}

/** 두 모양의 면에 번호를 매긴다. T는 앞 모양 → 지금 모양, links는 이미 짝지은 면들 */
export function faceTags(old: Shape, now: Shape, T: M4, links: readonly (readonly [readonly FaceRef[], readonly FaceRef[]])[] = []): FaceTags {
  const [A, B] = [looks(old, T), looks(now, null)];
  const tol = Math.max(old.tol, now.tol);
  const up = Array.from({ length: A.length + B.length }, (_, i) => i);
  const root = (i: number): number => {
    let r = i;
    while (up[r] !== r) r = up[r]!;
    while (up[i] !== r) [up[i], i] = [r, up[i]!];
    return r;
  };
  const join = (i: number, j: number): void => {
    up[root(i)] = root(j);
  };
  const index = (l: readonly Look[], from: number): Map<string, number> => new Map(l.map((x, i) => [faceKey(...x.at), i + from]));
  const [ia, ib] = [index(A, 0), index(B, A.length)];
  const done = new Set<number>();
  const look = (i: number): Look => (i < A.length ? A[i]! : B[i - A.length]!);

  // 이미 짝지은 것: 수가 같으면 가운데를 맞춘 자리에서 가까운 것끼리, 다르면 한 묶음으로
  for (const [p, q] of links) {
    const [l, m] = [p.flatMap((f) => ia.get(faceKey(...f)) ?? []), q.flatMap((f) => ib.get(faceKey(...f)) ?? [])];
    if (!l.length || !m.length) continue;
    for (const i of [...l, ...m]) done.add(i);
    if (l.length !== m.length) {
      for (const i of [...l, ...m]) join(i, l[0]!);
      continue;
    }
    const mean = (x: readonly number[]): V3 => scale(x.reduce((s, i) => addScaled(s, look(i).K, 1), [0, 0, 0] as V3), 1 / x.length);
    const t = sub(mean(m), mean(l));
    const left = new Set(m);
    for (const i of l) {
      const to = addScaled(look(i).K, t, 1);
      let [hit, d] = [-1, Infinity];
      for (const j of left) {
        const e = dist(look(j).K, to) + Math.abs(Math.sqrt(look(j).A) - Math.sqrt(look(i).A));
        if (e < d) [hit, d] = [j, e];
      }
      left.delete(hit);
      join(i, hit);
    }
  }

  // 1. 서로 가장 가까운 것끼리. 화면용 세모꼴에서 잰 값이라 둥근 면은 이음선 자리에 따라 조금 다르다
  const cell = Math.max(now.R / 8, 100 * tol);
  const grid = (l: readonly Look[], from: number): Near<number> => {
    const n = new Near<number>([cell, cell, cell]);
    l.forEach((x, i) => n.add(x.K, i + from));
    return n;
  };
  const [ga, gb] = [grid(A, 0), grid(B, A.length)];
  const off = (x: Look, y: Look): number => {
    const e = 4 * tol + 0.05 * Math.min(x.R, y.R);
    if (Math.abs(x.A - y.A) > 0.1 * Math.max(x.A, y.A) + 4 * tol * (x.R + y.R)) return Infinity;
    const [k, b] = [dist(x.K, y.K), Math.max(dist(x.lo, y.lo), dist(x.hi, y.hi))];
    return k > e || b > 2.5 * e ? Infinity : k + b + Math.abs(x.A - y.A) / Math.max(x.R, y.R, tol);
  };
  const best = (i: number, n: Near<number>): number => {
    const x = look(i);
    const e = Math.min(cell, 4 * tol + 0.05 * x.R);
    let [hit, d] = [-1, Infinity];
    for (const j of n.find(x.K, [e, e, e])) {
      const v = done.has(j) ? Infinity : off(x, look(j));
      if (v < d) [hit, d] = [j, v];
    }
    return hit;
  };
  for (let round = 0; round < 8; round++) {
    const pairs = A.flatMap((_, i): [number, number][] => {
      const j = done.has(i) ? -1 : best(i, gb);
      return j >= 0 && best(j, ga) === i ? [[i, j]] : [];
    });
    for (const [i, j] of pairs) {
      join(i, j);
      done.add(i);
      done.add(j);
    }
    if (!pairs.length) break;
  }

  // 2. 남은 면은 그 위의 점이 놓인 상대 면과. 겹친 자리의 어긋남은 화면용 세모꼴의 현 높이만큼이다
  const eps = 4 * tol + 0.005 * now.R;
  const settle = (x: Look, i: number, l: readonly Look[], from: number): void => {
    const n = x.tri.length / 3;
    const step = Math.max(1, Math.ceil(n / 24));
    const near = l.flatMap((y, j) => ([0, 1, 2].every((c) => y.lo[c]! <= x.hi[c]! + eps && y.hi[c]! >= x.lo[c]! - eps) ? [j] : []));
    const hits = new Map<number, number>();
    let all = 0;
    for (let t = 0; t < n; t += step) {
      const [a, b, c] = [x.tri[3 * t]!, x.tri[3 * t + 1]!, x.tri[3 * t + 2]!];
      const p = scale(addScaled(addScaled(a, b, 1), c, 1), 1 / 3);
      const u = cross(sub(b, a), sub(c, a));
      let [hit, d] = [-1, eps];
      for (const j of near) {
        const y = l[j]!;
        if (![0, 1, 2].every((k) => p[k]! >= y.lo[k]! - eps && p[k]! <= y.hi[k]! + eps)) continue;
        for (let q = 0; q < y.tri.length; q += 3) {
          const [e, f, g] = [y.tri[q]!, y.tri[q + 1]!, y.tri[q + 2]!];
          const v = cross(sub(f, e), sub(g, e));
          if (Math.abs(dot(u, v)) <= 0.7 * len(u) * len(v)) continue;
          const s = toTri(p, e, f, g);
          if (s < d) [hit, d] = [j, s];
        }
      }
      all++;
      if (hit >= 0) hits.set(hit, (hits.get(hit) ?? 0) + 1);
    }
    for (const [j, k] of hits) if (k * 5 >= all) join(i, j + from);
  };
  A.forEach((x, i) => done.has(i) || settle(x, i, B, A.length));
  B.forEach((x, j) => done.has(j + A.length) || settle(x, j + A.length, A, 0));

  const out = (m: Map<string, number>): Map<string, number> => new Map([...m].map(([k, i]) => [k, root(i)]));
  return { old: out(ia), now: out(ib) };
}
