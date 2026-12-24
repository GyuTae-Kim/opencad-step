/**
 * 모양이 바뀐 부품의 두 판을 겹칠 자리(567차 — 순수, 견주기 워커에서 돈다): 바뀌지 않은 면들이 같은 바탕 곡면에 가장 많이 놓이는 강체 옮김을 찾는다.
 *
 * 모양이 같을 때의 자리 찾기(shapesame.ts findPose)는 무게중심과 관성으로 맞춰, 한 곳만 바뀌어도 쓸 수 없다. 여기서는 곡면의 식만 본다:
 * 돌림은 방향이 다른 두 묶음의 짝으로, 옮김은 그 돌림에서 짝이 될 수 있는 묶음들이 바라는 거리를 모아 가장 많이 겹치는 것으로 후보를 내고, 후보마다 겹치는 묶음을 센다.
 * 겹친 곡면들이 자리를 하나로 묶는지는 아주 작은 움직임 여섯(돌림 셋 · 옮김 셋) 가운데 그 곡면들을 제자리에 두는 것이 남는지로 가린다
 */
import { add, addScaled, cross, dist, dot, identity, len, type M4, normalize, scale, sub, transformPoint, type V3 } from './math';
import { settle, type Skin } from './meshskin';
import { areaFit, DIFFERENT, type Group, Groups, Near, type Shape, skinOf, thin, turnGroup } from './shapesame';

/** 아주 작은 움직임: 돌림(모양 크기를 곱한 값) · 옮김 */
export type Drift = readonly number[];
const side = (v: V3): V3 => normalize(cross(v, Math.abs(v[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0]));

/** 점 p가 n 쪽으로 움직이지 않는다는 줄 */
const pin = (p: V3, n: V3, C: V3, size: number): Drift => [...scale(cross(sub(p, C), n), 1 / size), ...n];
/** 곡면이 제자리에 남으려면 지켜야 할 줄들(회전 · 돌출 곡면은 축 a와 축 위 점 q로) */
export function pins(g: Pick<Group, 'k' | 'a' | 'q' | 'R'> | { k: 'swept' | 'turned' | 'any'; a: V3; q: V3; R: number }, C: V3, size: number): Drift[] {
  const { k, a, q } = g;
  const R = Math.max(g.R, size * 1e-3);
  if (k === 'any') return Array.from({ length: 6 }, (_, i) => Array.from({ length: 6 }, (_, j) => +(i === j)));
  if (k === 3) return ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as V3[]).map((n) => pin(q, n, C, size));
  const u = side(a);
  const v = cross(a, u);
  if (k === 0) return [q, addScaled(q, u, R), addScaled(q, v, R)].map((p) => pin(p, a, C, size));
  const out = [u, v].flatMap((n) => [pin(q, n, C, size), pin(addScaled(q, a, R), n, C, size)]);
  // 원기둥은 축을 따라 밀거나 돌려도 그대로고, 돌출 곡면은 밀기만, 원뿔 · 원환 · 회전 곡면은 돌리기만
  if (k === 'swept') out.push([...scale(a, 1), 0, 0, 0]);
  else if (k !== 1) out.push(pin(q, a, C, size));
  return out;
}
/** 줄들을 모두 지키는 움직임(0 고윳값의 방향들) — 야코비 돌림 */
export function free6(rows: readonly Drift[]): Drift[] {
  const n = 6;
  const a = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => rows.reduce((s, r) => s + r[i]! * r[j]!, 0)));
  const v = a.map((_, i) => a.map((_, j) => +(i === j)));
  const most = a.reduce((m, r, i) => Math.max(m, r[i]!), 0);
  for (let sweep = 0; sweep < 40; sweep++) {
    let off = 0;
    for (let p = 0; p < n; p++)
      for (let q = p + 1; q < n; q++) {
        const x = a[p]![q]!;
        off = Math.max(off, Math.abs(x));
        if (Math.abs(x) <= 1e-15 * most) continue;
        const th = (a[q]![q]! - a[p]![p]!) / (2 * x);
        const t = (th < 0 ? -1 : 1) / (Math.abs(th) + Math.hypot(th, 1));
        const c = 1 / Math.hypot(t, 1);
        const s = t * c;
        for (let k = 0; k < n; k++) [a[k]![p], a[k]![q]] = [c * a[k]![p]! - s * a[k]![q]!, s * a[k]![p]! + c * a[k]![q]!];
        for (let k = 0; k < n; k++) [a[p]![k], a[q]![k]] = [c * a[p]![k]! - s * a[q]![k]!, s * a[p]![k]! + c * a[q]![k]!];
        for (let k = 0; k < n; k++) [v[k]![p], v[k]![q]] = [c * v[k]![p]! - s * v[k]![q]!, s * v[k]![p]! + c * v[k]![q]!];
      }
    if (off <= 1e-15 * most) break;
  }
  return a.flatMap((r, i) => (r[i]! <= 1e-9 ? [v.map((q) => q[i]!)] : []));
}
/** 움직임 m이 줄들을 지키는지 */
export const keeps = (m: Drift, rows: readonly Drift[]): boolean => rows.every((r) => Math.abs(r.reduce((s, x, i) => s + x * m[i]!, 0)) <= 1e-5);

/** 모양 하나의 묶음 찾기 */
export function carriers(b: Shape, tol: number): Groups {
  const x = new Groups(b.C, tol);
  for (const g of b.groups) x.put(g);
  return x;
}

/** 자리 하나의 점수: 같은 곡면에 놓인 묶음마다 1, 테두리까지 같으면 1 더 */
function score(groups: readonly Group[], T: M4, at: Groups, tol: number, slack: number): number {
  let n = 0;
  for (const g0 of groups) {
    const g = turnGroup(g0, T);
    const hit = at.on(g, slack);
    if (hit.length) n += hit.some((h) => areaFit(g, h, tol) !== DIFFERENT) ? 2 : 1;
  }
  return n;
}

/** 방향까지 같은 종류인지(넓이는 보지 않는다) */
const kin = (g: Group, h: Group, tol: number): boolean => g.k === h.k && g.sg === h.sg && (g.k === 0 || g.k === 2 || Math.abs(g.r - h.r) <= tol) && Math.abs(g.r2 - h.r2) <= tol && Math.abs(g.ta - h.ta) * Math.max(g.R, h.R) <= 3 * tol;
/** 평평한 면이 길쭉한 쪽(고르게 퍼졌으면 null) */
function wide(g: Group): V3 | null {
  if (g.k !== 0) return null;
  const u = side(g.a);
  const v = cross(g.a, u);
  const at = (p: V3, q: V3): number => {
    const [xx, yy, zz, xy, yz, zx] = g.m2;
    return p[0] * (xx * q[0] + xy * q[1] + zx * q[2]) + p[1] * (xy * q[0] + yy * q[1] + yz * q[2]) + p[2] * (zx * q[0] + yz * q[1] + zz * q[2]);
  };
  const [a, b, c] = [at(u, u), at(u, v), at(v, v)];
  if (Math.hypot(a - c, 2 * b) < 1e-3 * (a + c)) return null;
  const t = Math.atan2(2 * b, a - c) / 2;
  return add(scale(u, Math.cos(t)), scale(v, Math.sin(t)));
}
const twoWay = (g: Group): boolean => g.k === 1 || g.k === 4;
const frame = (x: V3, y: V3): V3[] => {
  const z = normalize(cross(x, y));
  return [x, cross(z, x), z];
};
function turnOf(A: readonly V3[], B: readonly V3[]): M4 {
  const m = identity();
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) m[j * 4 + i] = B[0]![i]! * A[0]![j]! + B[1]![i]! * A[1]![j]! + B[2]![i]! * A[2]![j]!;
  return m;
}
/** 살펴볼 돌림 · 묶음 짝의 수(넘으면 고르게 뽑는다) */
const MAX_TURNS = 240;
const MAX_VOTES = 200_000;

/** 자주 나온 값들: 가까운 것끼리 모아 무게가 큰 차례로 */
interface Vote {
  /** 처음 값과 무게를 준 평균 */
  first: V3;
  v: V3;
  w: number;
}
class Votes {
  private readonly near: Near<Vote>;
  readonly list: Vote[] = [];
  constructor(private readonly eps: number) {
    this.near = new Near([eps * 8, eps * 8, eps * 8]);
  }
  add(v: V3, w: number): void {
    const hit = this.near.find(v, [this.eps, this.eps, this.eps]).find((c) => dist(c.v, v) <= this.eps);
    // 무게를 준 평균: 조금 옮겨진 구멍 하나가 자리를 끌고 가지 않게
    if (hit) {
      hit.w += w;
      hit.v = addScaled(hit.v, sub(v, hit.v), w / hit.w);
    } else {
      const c = { first: v, v, w };
      this.near.add(v, c);
      this.list.push(c);
    }
  }
  top(n: number): V3[] {
    return [...this.list].sort((p, q) => q.w - p.w).slice(0, n).flatMap((c) => (dist(c.first, c.v) > this.eps / 16 ? [c.v, c.first] : [c.v]));
  }
  get weight(): number {
    return this.list.reduce((m, c) => Math.max(m, c.w), 0);
  }
}

/** 가장 많이 겹치는 자리들(점수가 같은 것 모두). near는 이 돌림에 가까운 것을 앞에 둔다 */
export function bestPoses(a: Shape, b: Shape, tol: number, near: M4, slack: number): M4[] {
  const [A, B] = [a.groups, b.groups].map((l) => l.filter((g) => !thin(g, tol))) as [Group[], Group[]];
  const at = carriers(b, tol);
  // 드문 묶음부터: b에 짝이 될 수 있는 것이 적을수록 후보가 적다
  const rank = A.filter((g) => g.k !== 3)
    .map((g) => ({ g, mates: B.filter((h) => kin(g, h, tol)) }))
    .filter((x) => x.mates.length)
    .sort((p, q) => p.mates.length * (twoWay(p.g) ? 2 : 1) - q.mates.length * (twoWay(q.g) ? 2 : 1) || q.g.R - p.g.R);
  const turns: M4[] = [];
  const known = new Near<M4>([0.05, 0.05, 0.05, 0.05]);
  const addTurn = (T: M4): void => {
    const key = [T[0]!, T[5]!, T[1]!, T[9]!];
    if (turns.length >= MAX_TURNS || known.find(key, [1e-4, 1e-4, 1e-4, 1e-4]).some((t) => t.every((v, i) => i > 11 || Math.abs(v - T[i]!) <= 1e-4))) return;
    known.add(key, T);
    turns.push(T);
  };
  const signs = (g: Group): V3[] => (twoWay(g) ? [g.a, scale(g.a, -1)] : [g.a]);
  const aim = (one: (typeof rank)[number], from: typeof rank): void => {
    const lean = (least: number): typeof rank => from.filter((r) => len(cross(r.g.a, one.g.a)) > least).slice(0, 3);
    const twos = lean(0.2).concat(lean(0.2).length ? [] : lean(0.01));
    if (!twos.length) {
      // 방향이 하나뿐인 부품(축 부품 · 돌출체): 축 둘레의 돌림은 테두리까지 같은 면의 길쭉한 쪽으로
      const x = wide(one.g);
      for (const h of one.mates)
        for (const v of signs(h)) {
          addTurn(turnOf(frame(one.g.a, side(one.g.a)), frame(v, side(v))));
          const y = x && Math.abs(one.g.A - h.A) <= 3 * tol * (one.g.P + h.P) ? wide(h) : null;
          if (y) for (const w of [y, scale(y, -1)]) addTurn(turnOf(frame(one.g.a, x!), frame(v, w)));
        }
      return;
    }
    // 드문 것이 하필 빠진 구멍이면 반지름이 같은 다른 구멍을 짝으로 안다: 둘째는 셋까지 바꾸어 본다
    for (const two of twos) {
      const F = frame(one.g.a, two.g.a);
      const angle = dot(one.g.a, two.g.a);
      for (const h of one.mates) for (const v of signs(h)) for (const i of two.mates) for (const w of signs(i)) if (Math.abs(dot(v, w) - angle) <= 2e-3) addTurn(turnOf(F, frame(v, w)));
    }
  };
  for (const one of rank.slice(0, 3)) aim(one, rank);

  let top = 0;
  let best: M4[] = [];
  let big = false;
  const probe = A.filter((_, i) => i % Math.ceil(A.length / 60) === 0);
  let seen = 0;
  const test = (T: M4): void => {
    if (probe.length < A.length) {
      const n = score(probe, T, at, tol, slack);
      if (n < seen * 0.8) return;
      seen = Math.max(seen, n);
    }
    const n = score(A, T, at, tol, slack);
    if (n < top || !n) return;
    if (n > top) [top, best] = [n, []];
    if (!best.some((t) => t.every((v, i) => Math.abs(v - T[i]!) <= (i > 11 ? 4 * tol : 1e-4)))) best.push(T);
  };
  const step = Math.max(1, Math.ceil((A.length * B.length) / MAX_VOTES));
  for (let i = 0; ; i++) {
    if (i === turns.length) {
      // 드문 것으로 찾은 자리에서 겹치는 것이 모자라면(드문 것들이 모두 바뀐 것) 가장 넓은 평면들로도
      if (big || top >= Math.min(A.length, B.length)) break;
      big = true;
      const flat = rank.filter((r) => r.g.k === 0).sort((p, q) => q.g.A - p.g.A);
      if (flat[0]) aim(flat[0], flat);
      if (!turns.length) turns.push(identity());
      if (i === turns.length) break;
    }
    const R = turns[i]!;
    // 묶음 짝마다 바라는 옮김: 평면은 법선 쪽 하나, 원기둥은 축에 수직인 둘, 나머지는 셋 모두
    const spots = new Votes(1.5 * tol);
    const lines: { a: V3; v: Votes }[] = [];
    const planes: { a: V3; v: Votes }[] = [];
    const slot = (l: typeof lines, d: V3): (typeof lines)[number] => {
      let x = l.find((y) => len(cross(y.a, d)) <= 1e-3);
      if (!x) l.push((x = { a: d, v: new Votes(1.5 * tol) }));
      return x;
    };
    for (let j = 0; j < A.length; j += step) {
      const g = turnGroup(A[j]!, R);
      for (const h of B) {
        if (!kin(g, h, tol)) continue;
        if (g.k !== 3 && (len(cross(g.a, h.a)) * Math.max(g.R, h.R) > 3 * tol || (!twoWay(g) && dot(g.a, h.a) < 0))) continue;
        const d = sub(h.q, g.q);
        const w = Math.abs(g.A - h.A) <= tol * (g.P + h.P) ? 3 : 1;
        // 넓이까지 같으면 그 면의 가운데도 제자리일 수 있다
        if (w > 1) spots.add(sub(h.K, g.K), w);
        if (g.k === 0) {
          const p = slot(planes, h.a);
          p.v.add([dot(d, p.a), 0, 0], w);
        } else if (g.k === 1) {
          const l = slot(lines, h.a);
          l.v.add(addScaled(d, l.a, -dot(d, l.a)), w);
        } else if (g.k === 2) spots.add(addScaled(d, h.a, (g.r - h.r) / h.ta), w);
        else spots.add(d, w);
      }
    }
    const put = (t: V3): void => {
      const T = R.slice();
      [T[12], T[13], T[14]] = t;
      test(T);
    };
    for (const t of spots.top(6)) put(t);
    planes.sort((p, q) => q.v.weight - p.v.weight);
    lines.sort((p, q) => q.v.weight - p.v.weight);
    for (const l of lines.slice(0, 2)) {
      const cut = planes.find((p) => Math.abs(dot(p.a, l.a)) > 0.3);
      for (const e of l.v.top(4)) {
        if (!cut) put(e);
        else for (const c of cut.v.top(4)) put(addScaled(e, l.a, (c[0] - dot(e, cut.a)) / dot(cut.a, l.a)));
      }
    }
    const [p0] = planes;
    if (!p0) continue;
    const p1 = planes.find((p) => len(cross(p.a, p0.a)) > 0.2);
    const n = p1 && cross(p0.a, p1.a);
    const p2 = n && planes.find((p) => Math.abs(dot(p.a, n)) > 0.1);
    for (const [c0] of p0.v.top(4))
      for (const [c1] of p1 ? p1.v.top(4) : [[0]])
        for (const [c2] of p2 ? p2.v.top(4) : [[0]]) {
          if (!p1 || !n) put(scale(p0.a, c0!));
          else {
            // n0·t = c0, n1·t = c1, n2·t = c2(셋째가 없으면 나머지 방향으로는 옮기지 않는다)
            const third = p2?.a ?? n;
            const t = add(add(scale(cross(p1.a, third), c0!), scale(cross(third, p0.a), c1!)), scale(n, c2!));
            put(scale(t, 1 / dot(p0.a, cross(p1.a, third))));
          }
        }
  }
  // 지금 놓인 것에서 덜 돌고 덜 옮겨진 것부터
  const cost = (T: M4): [number, number] => {
    const D = [0, 1, 2].map((i) => [0, 1, 2].map((j) => [0, 1, 2].reduce((s, k) => s + T[k * 4 + i]! * near[k * 4 + j]!, 0)));
    const angle = Math.atan2(Math.hypot(D[2]![1]! - D[1]![2]!, D[0]![2]! - D[2]![0]!, D[1]![0]! - D[0]![1]!) / 2, (D[0]![0]! + D[1]![1]! + D[2]![2]! - 1) / 2);
    return [Math.round(angle * 1e4), dist(transformPoint(T, a.C), transformPoint(near, a.C))];
  };
  return best.map((T) => ({ T, c: cost(T) })).sort((p, q) => p.c[0] - q.c[0] || p.c[1] - q.c[1]).map((x) => x.T);
}

/** 평면을 모으는 삼각형 수(넓은 것부터)와 평면 수 */
const MAX_FACETS = 4000;
const MAX_PLANES = 40;
/** 삼각형 겉에서 같은 평면에 놓인 것끼리 모은 묶음들(넓은 것부터) — 둥근 면의 삼각형도 저마다 평면이다 */
function planesOf(s: Skin): Group[] {
  const order = Array.from(s.A, (_, t) => t).filter((t) => s.H[t]! > 3 * s.tol).sort((x, y) => s.A[y]! - s.A[x]!).slice(0, MAX_FACETS);
  const at = (t: number, i: number): V3 => {
    const v = s.I[t * 3 + i]! * 3;
    return [s.X[v]!, s.X[v + 1]!, s.X[v + 2]!];
  };
  const list: { n: V3; p: V3; tris: number[] }[] = [];
  for (const t of order) {
    const n: V3 = [s.N[t * 3]!, s.N[t * 3 + 1]!, s.N[t * 3 + 2]!];
    const q = [at(t, 0), at(t, 1), at(t, 2)];
    const on = list.find((x) => dot(n, x.n) > 0.99 && q.every((v) => Math.abs(dot(sub(v, x.p), x.n)) <= s.tol));
    if (on) on.tris.push(t);
    else if (list.length < MAX_PLANES) list.push({ n, p: q[0]!, tris: [t] });
  }
  return list.map(({ n, tris }): Group => {
    let [A, K]: [number, V3] = [0, [0, 0, 0]];
    for (const t of tris) [A, K] = [A + s.A[t]!, addScaled(K, add(add(at(t, 0), at(t, 1)), at(t, 2)), s.A[t]! / 3)];
    K = scale(K, 1 / A);
    const m2 = [0, 0, 0, 0, 0, 0] as Group['m2'];
    let [P, R] = [0, 0];
    for (const t of tris) {
      const q = [0, 1, 2].map((i) => sub(at(t, i), K));
      const m = add(add(q[0]!, q[1]!), q[2]!);
      ([[0, 0], [1, 1], [2, 2], [0, 1], [1, 2], [2, 0]] as const).forEach(([j, k], i) => void (m2[i]! += (s.A[t]! / 12) * (q.reduce((x, v) => x + v[j]! * v[k]!, 0) + m[j]! * m[k]!)));
      q.forEach((v, i) => ([P, R] = [P + dist(v, q[(i + 1) % 3]!) / 2, Math.max(R, len(v))]));
    }
    K = add(K, s.o);
    return { k: 0, sg: 1, r: 0, r2: 0, ta: 0, a: n, q: K, K, A, m1: [0, 0, 0], m2, P, R, T: A, err: 0, at: [] };
  });
}
/** 삼각형으로 본 두 모양이 가장 많이 겹치는 자리들(가까운 것부터 몇). 옮긴 구멍의 조각이 겉면보다 많을 수 있어 넓은 평면들만으로도 본다 */
export function skinPoses(a: Shape, b: Shape, near: M4): M4[] {
  const [p, q] = [skinOf(a), skinOf(b)];
  if (!p || !q) return [];
  const [x, y] = [planesOf(p), planesOf(q)];
  const wide = (l: Group[]): Group[] => [...l].sort((g, h) => h.A - g.A).slice(0, 8);
  const from = (g: Group[], h: Group[]): M4[] => bestPoses({ ...a, groups: g }, { ...b, groups: h }, Math.max(a.tol, b.tol), near, 1).slice(0, 4);
  return [...from(x, y), ...from(wide(x), wide(y))].map((T) => {
    // 맞닿은 꼭짓점만 남기며 몇 번 고친다
    let S = T;
    for (let i = 0; i < 6; i++) S = settle(p, q, S, true, true)!;
    return S;
  });
}
