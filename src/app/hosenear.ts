/**
 * 호스와 케이블이 부품에서 얼마나 떨어져 지나는지(626차 — 순수, DOM 없음. 워커 hose.worker.ts): 가운데 줄(hose.ts)에서 부품의 겉까지의 가장 가까운 거리에서 바깥 지름의 반을 뺀 것.
 *
 * - 멀리 있다고 말하는 쪽으로 틀리지 않는다: 굽은 면은 삼각형보다 볼록하다. 가까운 삼각형을 면의 식(평면 · 원기둥 · 원뿔 · 구 · 원환)에 대어 잘게 나눠, 면이 삼각형에서 벗어날 수 있는 만큼을 뺀 값을 적는다(1,000분의 1 mm까지).
 *   두 면이 만나는 모서리는 두 면 모두의 위로 옮긴다: 평면에 난 둥근 구멍의 테두리도 현이 아니라 원이다. 식이 없는 자유 곡면은 나눌 수 없어 법선에서 어림한 만큼을 빼고 rough로 알린다
 * - 끝과 클램프가 붙은 부품은 거기서 닿아 있는 것이 맞다: 둘 틈만큼 떨어지는 데까지(많아야 바깥 지름의 REACH배)는 빼고 잰다. 그 뒤에 다시 가까워지는 것은 다른 부품과 똑같이 말한다
 * - 겉에 닿지 않고 부품의 속으로만 지나는 것은 안팎을 세어 닿는 것으로 친다
 * - 서로 다른 줄끼리와, 제 몸끼리(따라간 길이로 바깥 지름과 둘 틈을 더한 것의 네 배보다 먼 데)도 본다
 * 좌표는 mm이고 heart를 뺀 것. 일의 양: 줄의 상자에 가까운 부품마다 나무를 한 번 훑고, 가장 가까운 삼각형 몇을 나눈다
 */
import { type Bvh, buildBvh, countRayHits } from 'opencad-viewer3d/bvh';
import { closestPtSeg, closestPtTri, closestSegSeg, closestSegTri } from 'opencad-viewer3d/closest';
import { shapeKind } from '../facekind';
import type { V3 } from '../math';
import { add, type Cubic, dot, len, type Line, longOf, routeOf, splitLine, type Stop, sub, type Tight, tightest, unit } from './hose';

/** 놓인 그물 하나. kinds는 면 꼴의 이름 번호, names는 물음의 것 */
export interface HoseBody {
  part: string;
  positions: Float32Array;
  indices?: Uint32Array;
  normals?: ArrayLike<number>;
  matrix?: readonly number[];
  origin?: readonly number[];
  closed: boolean;
  table?: { triStart: ArrayLike<number>; kinds: ArrayLike<number>; params: ArrayLike<number>; like?: ArrayLike<number> };
}
export interface HoseLine {
  /** mm. part는 끝과 클램프가 붙은 부품 */
  stops: (Stop & { part?: string })[];
  /** 바깥 지름과 둘 틈(mm). 넣지 않았으면 null */
  od: number | null;
  room: number | null;
}
export interface HoseBodies {
  bodies: HoseBody[];
  names: readonly string[];
  /** 장면 단위 하나가 몇 mm인지 */
  mm: number;
}
export type HoseAsk = { id: number; type: 'hose'; first?: HoseBodies; on: number[]; lines: HoseLine[] };
/** 가까운 데 하나: 겉에서 겉까지(0보다 작으면 파고듦), 줄 위의 점과 상대의 점, 줄을 따라간 길이 */
export interface Close {
  gap: number;
  at: V3;
  to: V3;
  s: number;
  /** 자유 곡면이라 어림(적힌 값보다 멀 수 있다) */
  rough?: true;
  /** 부품의 속을 지난다 */
  within?: true;
}
export interface HoseDone {
  route: Cubic[];
  long: number[];
  tight: Tight[];
  /** 가까운 부품들: 둘 틈보다 가깝거나(틈을 넣지 않았으면 닿는 것) 가장 가까운 것 하나. 가까운 차례. 바깥 지름이 없으면 null */
  near: (Close & { body: number })[] | null;
  /** 다른 줄과의 사이(두 줄 모두 지름이 있을 때) */
  others: (Close & { line: number })[];
  self: Close | null;
  /** 둘 틈보다 가까운 데들(줄을 따라간 길이 — 3D의 색) */
  bad: [number, number][];
}
export type HoseAnswer = { id: number; type: 'hose'; lines: (HoseDone | null)[] } | { id: number; type: 'error'; message: string };

/** 끝이 붙은 부품을 빼고 잴 가장 먼 데(바깥 지름의 몇 배)와, 제 몸끼리 볼 가장 가까운 데(바깥 지름과 둘 틈을 더한 것의 몇 배) */
export const [REACH, LOOP] = [3, 4];
/** 줄을 토막으로 나누며 벗어나도 되는 만큼과, 거리를 좁힐 만큼(mm) */
const DEV = 5e-4;
const FINE = 1e-3;
/** 부품 하나에서 삼각형을 나누는 수의 끝 */
const MOST = 40_000;

// ───────────────────────── 줄의 토막들 ─────────────────────────

/** 이어진 토막 여덟 개씩의 공으로 묶은 줄 */
class Poly {
  readonly a: V3[] = [];
  readonly b: V3[] = [];
  readonly s: [number, number][] = [];
  private readonly balls: { c: V3; r: number }[] = [];
  readonly c: V3;
  readonly r: number;
  /** most보다 긴 토막은 나눈다 */
  constructor(line: Line, ranges: readonly (readonly [number, number])[], most = Infinity) {
    for (const [lo, hi] of ranges)
      for (let i = 1; i < line.at.length; i++) {
        const [s0, s1] = [line.s[i - 1]!, line.s[i]!];
        const [x, y] = [Math.max(lo, s0), Math.min(hi, s1)];
        if (!(y > x)) continue;
        const [p, q] = [line.at[i - 1]!, line.at[i]!];
        const on = (s: number): V3 => (s === s0 ? p : s === s1 ? q : add(p, sub(q, p), (s - s0) / (s1 - s0)));
        const many = Math.max(1, Math.ceil((y - x) / most));
        for (let k = 0; k < many; k++) {
          const [u, v] = [x + ((y - x) * k) / many, k + 1 === many ? y : x + ((y - x) * (k + 1)) / many];
          this.a.push(on(u));
          this.b.push(on(v));
          this.s.push([u, v]);
        }
      }
    for (let i = 0; i < this.a.length; i += 8) this.balls.push(ball([...this.a.slice(i, i + 8), ...this.b.slice(i, i + 8)]));
    const all = ball([...this.a, ...this.b]);
    [this.c, this.r] = [all.c, all.r];
  }
  get size(): number {
    return this.a.length;
  }
  /** cut 안에서 가장 가까운 토막까지. 재는 법은 토막마다의 제곱 */
  private least(c: V3, r: number, cut: number, of: (a: V3, b: V3) => { d2: number; c1: V3; c2: V3 }): { d: number; i: number; c1: V3; c2: V3 } | null {
    let best: { d: number; i: number; c1: V3; c2: V3 } | null = null;
    let far = cut;
    this.balls.forEach((x, k) => {
      if (len(sub(x.c, c)) - x.r - r > far) return;
      for (let i = 8 * k; i < Math.min(8 * k + 8, this.a.length); i++) {
        const h = of(this.a[i]!, this.b[i]!);
        const d = Math.sqrt(h.d2);
        if (d <= far && (!best || d < best.d)) [far, best] = [d, { d, i, c1: h.c1, c2: h.c2 }];
      }
    });
    return best;
  }
  toPoint(p: V3, cut = Infinity): number {
    return this.least(p, 0, cut, (a, b) => {
      const c1 = closestPtSeg(p, a, b) as V3;
      const w = sub(p, c1);
      return { d2: dot(w, w), c1, c2: p };
    })?.d ?? Infinity;
  }
  toTri(a: V3, b: V3, c: V3, cut: number): ReturnType<Poly['least']> {
    const m = ball([a, b, c]);
    return this.least(m.c, m.r, cut, (p, q) => closestSegTri(p, q, a, b, c) as { d2: number; c1: V3; c2: V3 });
  }
  toPoly(o: Poly): { d: number; i: number; c1: V3; c2: V3 } | null {
    let best: { d: number; i: number; c1: V3; c2: V3 } | null = null;
    o.balls.forEach((x, k) => {
      if (best && len(sub(x.c, this.c)) - x.r - this.r > best.d) return;
      for (let j = 8 * k; j < Math.min(8 * k + 8, o.size); j++) {
        const [p, q] = [o.a[j]!, o.b[j]!];
        const m = ball([p, q]);
        const h = this.least(m.c, m.r, best?.d ?? Infinity, (a, b) => closestSegSeg(a, b, p, q) as { d2: number; c1: V3; c2: V3 });
        if (h && (!best || h.d < best.d)) best = h;
      }
    });
    return best;
  }
  /** 제 몸끼리: 따라간 길이로 apart보다 먼 데 사이 */
  toSelf(apart: number, cut: number): { d: number; i: number; c1: V3; c2: V3 } | null {
    let best: { d: number; i: number; c1: V3; c2: V3 } | null = null;
    let far = cut;
    for (let k = 0; k < this.balls.length; k++)
      for (let l = k; l < this.balls.length; l++) {
        if (len(sub(this.balls[k]!.c, this.balls[l]!.c)) - this.balls[k]!.r - this.balls[l]!.r > far) continue;
        for (let i = 8 * k; i < Math.min(8 * k + 8, this.size); i++)
          for (let j = Math.max(i + 1, 8 * l); j < Math.min(8 * l + 8, this.size); j++) {
            if (this.s[j]![0] - this.s[i]![1] < apart) continue;
            const h = closestSegSeg(this.a[i]!, this.b[i]!, this.a[j]!, this.b[j]!);
            const d = Math.sqrt(h.d2);
            if (d < far) [far, best] = [d, { d, i, c1: h.c1 as V3, c2: h.c2 as V3 }];
          }
      }
    return best;
  }
  /** 토막 i 위의 점 p까지 줄을 따라간 길이 */
  along(i: number, p: V3): number {
    const [a, b, [x, y]] = [this.a[i]!, this.b[i]!, this.s[i]!];
    const l = len(sub(b, a));
    return l > 0 ? x + (y - x) * Math.min(1, len(sub(p, a)) / l) : x;
  }
}
/** 점들을 두르는 공(상자의 가운데) */
function ball(l: readonly V3[]): { c: V3; r: number } {
  const [lo, hi]: [V3, V3] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  for (const p of l) for (const k of [0, 1, 2] as const) [lo[k], hi[k]] = [Math.min(lo[k], p[k]), Math.max(hi[k], p[k])];
  const c = [0, 1, 2].map((k) => (lo[k]! + hi[k]!) / 2) as V3;
  return { c, r: l.reduce((m, p) => Math.max(m, len(sub(p, c))), 0) };
}

// ───────────────────────── 면의 식 ─────────────────────────

/** 그물 좌표의 면: 점을 그 면 위로 옮기는 일과, 면 위의 세 점을 이은 삼각형이 면에서 벗어날 수 있는 만큼 */
interface Skin {
  onto(p: V3): V3;
  sag(a: V3, b: V3, c: V3): number;
}
const bare = (): number => 0;
function skinOf(kind: string, p: ArrayLike<number>, o: number): Skin | null {
  // 평면의 점은 이미 그 위에 있다
  if (kind === 'polygon' || kind === 'triangulated') return { onto: (x) => x, sag: bare };
  const [r, r2] = [p[o]!, p[o + 1]!];
  const axis = unit([p[o + 2]!, p[o + 3]!, p[o + 4]!]);
  const c: V3 = [p[o + 5]!, p[o + 6]!, p[o + 7]!];
  const split = (q: V3): { h: number; w: V3; l: number } => {
    const d = sub(q, c);
    const h = dot(d, axis);
    const w = add(d, axis, -h);
    return { h, w, l: len(w) };
  };
  /** 안에서 가장 깊은 데를 몇 점에서 보고, 그 사이에 더 깊은 데가 있을 만큼을 더한다 */
  const looked = (off: (q: V3) => number) => (a: V3, b: V3, d: V3): number => {
    let most = 0;
    for (const [x, y] of [[1 / 3, 1 / 3], [0.5, 0.5], [0.5, 0], [0, 0.5], [0.25, 0.25], [0.5, 0.25], [0.25, 0.5]] as const) most = Math.max(most, off(add(add(a, sub(b, a), x), sub(d, a), y)));
    return 1.5 * most;
  };
  if (kind === 'plane') return { onto: (x) => add(x, axis, -split(x).h), sag: bare };
  if (kind === 'sphere') {
    const q = Math.abs(r);
    return { onto: (x) => add(c, unit(sub(x, c)), q), sag: (a, b, d) => Math.max(0, q - len(closestPtTri([...c], [...a], [...b], [...d]).map((v, k) => v - c[k]!) as V3)) };
  }
  if (kind === 'cylinder') {
    const q = Math.abs(r);
    return {
      onto: (x) => { const { h, w, l } = split(x); return l > 0 ? add(add(c, axis, h), w, q / l) : x; },
      // 축 쪽에서 본 삼각형에서 축에 가장 가까운 데는 변 위다. 축과 나란한 변이 있으면 그 삼각형은 선으로 접혀, 삼각형까지의 거리로는 재지 못한다
      sag: (a, b, d) => { const [x, y, z] = [split(a).w, split(b).w, split(d).w]; return Math.max(0, q - Math.min(...([[x, y], [y, z], [z, x]] as const).map(([u, v]) => len(closestPtSeg([0, 0, 0], u, v) as V3)) as V3)); },
    };
  }
  if (kind === 'cone') {
    const [s, k] = [Math.sin(r2), Math.cos(r2)];
    const off = (x: V3): number => { const { h, l } = split(x); return (l - (r + h * (s / k))) * k; };
    return { onto: (x) => { const { h, w, l } = split(x); if (!(l > 0)) return x; const e = off(x); return add(add(add(c, axis, h), w, 1), add([0, 0, 0], unit(w), k), -e).map((v, i) => v + axis[i]! * s * e) as V3; }, sag: looked((x) => Math.abs(off(x))) };
  }
  if (kind === 'torus' && r > 0 && r2 > 0) {
    const middle = (x: V3): V3 => add(c, unit(split(x).w), r);
    return { onto: (x) => { const m = middle(x); return add(m, unit(sub(x, m)), r2); }, sag: looked((x) => Math.abs(len(sub(x, middle(x))) - r2)) };
  }
  return null;
}

// ───────────────────────── 부품 ─────────────────────────

interface Form {
  P: Float32Array;
  I: Uint32Array | undefined;
  N: ArrayLike<number> | undefined;
  tree: Bvh;
  faceOf(t: number): number;
  skin(f: number): Skin | null;
  /** 어느 삼각형도 이보다 면에서 벗어나지 않는다(그물의 단위) */
  worst: number;
  /** 삼각형 번호 × 3 + 변 → 그 변에서 만나는 다른 면의 식 */
  beside: Map<number, Skin | null>;
}
const vertex = (P: ArrayLike<number>, i: number): V3 => [P[i * 3]!, P[i * 3 + 1]!, P[i * 3 + 2]!];
function formOf(b: HoseBody, names: readonly string[]): Form {
  const { positions: P, indices: I, table: T } = b;
  const n = (I ? I.length : P.length / 3) / 3;
  const skins = new Map<number, Skin | null>();
  const face = T && Int32Array.from({ length: n });
  if (T && face) for (let f = 0; f + 1 < T.triStart.length; f++) face.fill(f, T.triStart[f]!, T.triStart[f + 1]!);
  const skin = (f: number): Skin | null => {
    if (!T) return null;
    if (!skins.has(f)) skins.set(f, skinOf(shapeKind(T as never, f, names), T.params, f * 8));
    return skins.get(f)!;
  };
  const form: Form = { P, I, N: b.normals, tree: buildBvh('triangle', P, I), faceOf: (t) => (face ? face[t]! : 0), skin, worst: 0, beside: new Map() };
  for (let t = 0; t < n; t++) form.worst = Math.max(form.worst, sagOf(form, t, ...corners(form, t)));
  return form;
}
const corners = ({ P, I }: Pick<Form, 'P' | 'I'>, t: number): [V3, V3, V3] => [0, 1, 2].map((k) => vertex(P, I ? I[t * 3 + k]! : t * 3 + k)) as [V3, V3, V3];
/** 삼각형 t가 면에서 벗어날 수 있는 만큼. 식이 없으면 세 꼭짓점의 법선이 돌아간 각과 변의 길이에서 어림한다 */
function sagOf(f: Form, t: number, a: V3, b: V3, c: V3): number {
  const skin = f.skin(f.faceOf(t));
  // 꼭짓점은 32비트라 면에서 그만큼 벗어나 있다
  if (skin) return skin.sag === bare ? 0 : skin.sag(a, b, c) * (1 + 1e-6) + grain(a);
  const long = Math.max(len(sub(a, b)), len(sub(b, c)), len(sub(c, a)));
  if (!f.N) return 0.1 * long;
  const wide = f.N.length / (f.P.length / 3);
  const [x, y, z] = [0, 1, 2].map((k) => { const i = (f.I ? f.I[t * 3 + k]! : t * 3 + k) * wide; return unit([f.N![i]!, f.N![i + 1]!, f.N![i + 2]!]); }) as [V3, V3, V3];
  return 0.25 * long * Math.max(len(sub(x, y)), len(sub(y, z)), len(sub(z, x)));
}

const grain = (a: V3): number => 1e-7 * (Math.abs(a[0]) + Math.abs(a[1]) + Math.abs(a[2]));
/** 삼각형 t의 변 k(꼭짓점 k와 k + 1)에서 만나는 다른 면의 식. 같은 면의 안쪽 변이거나 맞닿은 삼각형이 없으면 null */
function besideOf(f: Form, t: number, k: number): Skin | null {
  const key = t * 3 + k;
  const had = f.beside.get(key);
  if (had !== undefined) return had;
  const tri = corners(f, t);
  const [a, b] = [tri[k]!, tri[(k + 1) % 3]!];
  const near = 4 * grain(a) + 1e-9;
  const mid = add(a, sub(b, a), 0.5);
  const { box, node, order, count } = f.tree;
  const same = (p: V3, q: V3): boolean => Math.abs(p[0] - q[0]) <= near && Math.abs(p[1] - q[1]) <= near && Math.abs(p[2] - q[2]) <= near;
  let got: Skin | null = null;
  const todo = count ? [0] : [];
  for (let n = todo.pop(); n !== undefined && !got; n = todo.pop()) {
    if ([0, 1, 2].some((c) => mid[c]! < box[n! * 6 + c]! - near || mid[c]! > box[n! * 6 + c + 3]! + near)) continue;
    const [x, many] = [node[n * 2]!, node[n * 2 + 1]!];
    if (!many) {
      todo.push(x, x + 1);
      continue;
    }
    for (let j = x; j < x + many; j++) {
      const o = order[j]!;
      if (o === t || f.faceOf(o) === f.faceOf(t)) continue;
      const q = corners(f, o);
      if (q.some((p) => same(p, a)) && q.some((p) => same(p, b))) got = f.skin(f.faceOf(o));
    }
  }
  f.beside.set(key, got);
  return got;
}
/** 두 면이 만나는 데로: 번갈아 옮긴다 */
function meet(p: V3, x: Skin, y: Skin | null): V3 {
  if (!y) return x.onto(p);
  let q = p;
  for (let i = 0; i < 40; i++) {
    const next = x.onto(y.onto(q));
    const moved = len(sub(next, q));
    q = next;
    if (moved < 1e-12 + 1e-10 * len(sub(q, p))) break;
  }
  return q;
}

/** 놓인 부품 하나(mm, heart를 뺀 자리) */
class Solid {
  readonly lo: V3 = [Infinity, Infinity, Infinity];
  readonly hi: V3 = [-Infinity, -Infinity, -Infinity];
  private readonly m: readonly number[];
  /** 배율(가장 큰 것)과, 한결같은지 */
  private readonly by: number;
  private readonly even: boolean;
  constructor(readonly body: HoseBody, readonly form: Form, mm: number, heart: V3) {
    const M = body.matrix ?? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    const o = body.origin ?? [0, 0, 0];
    const put = (x: number, y: number, z: number, w: number): V3 => [0, 1, 2].map((k) => (M[k]! * x + M[k + 4]! * y + M[k + 8]! * z + M[k + 12]! * w) * mm) as V3;
    const cols = [put(1, 0, 0, 0), put(0, 1, 0, 0), put(0, 0, 1, 0)];
    this.m = [...cols.flat(), ...sub(put(o[0]!, o[1]!, o[2]!, 1), heart)];
    const l = cols.map(len);
    this.by = Math.max(...(l as V3));
    this.even = l.every((v) => Math.abs(v - this.by) < 1e-6 * this.by) && [[0, 1], [1, 2], [2, 0]].every(([i, j]) => Math.abs(dot(cols[i!]!, cols[j!]!)) < 1e-6 * this.by ** 2);
    if (!this.even) this.by = Math.hypot(...(l as V3));
    const { tree: { box, count } } = form;
    if (count) for (let k = 0; k < 8; k++) this.go([box[k & 1 ? 3 : 0]!, box[k & 2 ? 4 : 1]!, box[k & 4 ? 5 : 2]!]).forEach((v, i) => void ((this.lo[i] = Math.min(this.lo[i]!, v)), (this.hi[i] = Math.max(this.hi[i]!, v))));
  }
  go(p: V3): V3 {
    const { m } = this;
    return [0, 1, 2].map((k) => m[k]! * p[0] + m[k + 3]! * p[1] + m[k + 6]! * p[2] + m[k + 9]!) as V3;
  }
  /** 줄에서 겉까지: 실제는 d보다 가깝지 않다. cut보다 멀면 null */
  nearest(line: Poly, cut: number, stop = false): { d: number; i: number; c1: V3; c2: V3; rough: boolean } | null {
    const { form, by, even } = this;
    const { box, node, order, count } = form.tree;
    if (!count || !line.size) return null;
    let most = cut;
    const list: Leaf[] = [];
    /** 면이 이 삼각형에서 벗어나는 만큼. 이웃한 면을 알면 모서리가 현에서 벗어나는 만큼까지 */
    const off = (x: Pick<Leaf, 't' | 'tri' | 'skin' | 'edges'>, sag: number): { sag: number; mids: [V3, V3, V3] | null } => {
      const { tri, skin, edges } = x;
      if (!skin || !edges) return { sag, mids: null };
      const half = ([[0, 1], [1, 2], [2, 0]] as const).map(([u, v]) => add(tri[u], sub(tri[v], tri[u]), 0.5));
      const mids = half.map((m, k) => meet(m, skin, edges[k]!)) as [V3, V3, V3];
      return { sag: Math.max(sag, ...(mids.map((m, k) => (edges[k] ? 1.5 * len(sub(m, half[k]!)) * by : 0)) as V3)), mids };
    };
    const push = (t: number, tri: [V3, V3, V3], skin: Skin | null, own: number, edges: Leaf['edges'] = null): void => {
      const [a, b, c] = tri.map((v) => this.go(v)) as [V3, V3, V3];
      const { sag, mids } = off({ t, tri, skin, edges }, own);
      const h = line.toTri(a, b, c, most + sag);
      if (!h) return;
      // 이웃한 면을 아직 모르면 모서리가 벗어날 만큼을 넉넉히(평면에 난 구멍의 테두리는 현보다 멀다)
      most = Math.min(most, h.d + sag + (edges || !skin ? 0 : 3 * form.worst * by));
      up(list, { low: Math.max(0, h.d - sag), d: h.d, sag, t, tri, skin, edges, mids, i: h.i, c1: h.c1, c2: h.c2 });
    };
    const reach = (n: number): number => {
      const [lo, hi] = [[box[n * 6]!, box[n * 6 + 1]!, box[n * 6 + 2]!], [box[n * 6 + 3]!, box[n * 6 + 4]!, box[n * 6 + 5]!]] as [V3, V3];
      const r = (len(sub(hi, lo)) / 2 + form.worst) * by;
      return line.toPoint(this.go([0, 1, 2].map((k) => (lo[k]! + hi[k]!) / 2) as V3), most + r) - r;
    };
    const todo: [number, number][] = [[0, 0]];
    for (let x = todo.pop(); x; x = todo.pop()) {
      const [n, low] = x;
      if (low > most) continue;
      const [a, many] = [node[n * 2]!, node[n * 2 + 1]!];
      if (many) {
        for (let j = a; j < a + many; j++) {
          const t = order[j]!;
          const tri = corners(form, t);
          const skin = form.skin(form.faceOf(t));
          push(t, tri, even ? skin : null, sagOf(form, t, ...tri) * by);
        }
        if (stop && list.length && list[0]!.low + 2 * list[0]!.sag <= cut) break;
        continue;
      }
      const [p, q] = [reach(a), reach(a + 1)];
      const next: [number, number][] = [[a, p], [a + 1, q]];
      if (p < q) next.reverse();
      for (const v of next) if (v[1] <= most) todo.push(v);
    }
    // ── 가장 가까울 수 있는 삼각형부터, 면이 벗어날 만큼이 작아질 때까지 나눈다 ──
    let turns = 0;
    for (let x = down(list); x; x = down(list)) {
      // 꼭짓점이 32비트라 거친 만큼보다 잘게는 좁혀지지 않는다
      const fine = Math.max(FINE, 2e-4 * x.low) + 2 * grain(x.tri[0]) * by;
      const done = (rough: boolean): NonNullable<ReturnType<Solid['nearest']>> => ({ d: x!.low, i: x!.i, c1: x!.c1, c2: x!.c2, rough });
      if (stop) return done(false);
      const { skin, tri, t } = x;
      if (!skin) return done(x.sag > fine);
      if (!x.edges) {
        // 이웃한 면을 찾아 다시 줄을 세운다
        push(t, tri, skin, x.sag, [0, 1, 2].map((k) => besideOf(form, t, k)) as NonNullable<Leaf['edges']>);
        continue;
      }
      if (x.sag <= fine) return done(false);
      // 줄을 둘러싼 벽처럼 어디나 같은 거리인 데가 끝없이 넓을 때: 거기까지 좁힌 값은 실제보다 멀지 않다
      if (++turns > MOST) return done(true);
      const [a, b, c] = tri;
      const [p, q, r] = x.mids!;
      const [e, g, h] = x.edges;
      for (const [t3, l] of [[[a, p, r], [e, null, h]], [[p, b, q], [e, g, null]], [[r, q, c], [null, g, h]], [[p, q, r], [null, null, null]]] as [[V3, V3, V3], NonNullable<Leaf['edges']>][]) push(t, t3, skin, skin.sag === bare ? 0 : (skin.sag(...t3) * (1 + 1e-6) + grain(a)) * by, l);
    }
    return null;
  }
  /** 점이 닫힌 부품의 속인지(세 쪽으로 세어 둘 이상) */
  holds(p: V3): boolean {
    const { m, body, form } = this;
    if (!body.closed || p.some((v, k) => v < this.lo[k]! || v > this.hi[k]!)) return false;
    const inv = back(m, p);
    return [[0.577, 0.211, 0.789], [-0.383, 0.871, 0.307], [0.113, -0.459, -0.881]].filter((d) => countRayHits(form.tree, form.P, form.I, inv, d) % 2 === 1).length > 1;
  }
}
/** 그물의 자리로 되돌린다 */
function back(m: readonly number[], p: V3): V3 {
  const [a, b, c] = [0, 3, 6].map((i): V3 => [m[i]!, m[i + 1]!, m[i + 2]!]) as [V3, V3, V3];
  const w = sub(p, [m[9]!, m[10]!, m[11]!]);
  const x = (u: V3, v: V3): V3 => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const det = dot(a, x(b, c));
  return [dot(w, x(b, c)) / det, dot(w, x(c, a)) / det, dot(w, x(a, b)) / det];
}
interface Leaf {
  low: number;
  d: number;
  sag: number;
  t: number;
  tri: [V3, V3, V3];
  /** 이 삼각형이 놓인 면(식이 없으면 null)과, 변마다 만나는 다른 면(아직 찾지 않았으면 null) */
  skin: Skin | null;
  edges: [Skin | null, Skin | null, Skin | null] | null;
  /** 변마다 가운데를 면 위로 옮긴 것 */
  mids: [V3, V3, V3] | null;
  i: number;
  c1: V3;
  c2: V3;
}
/** 가까운 것부터 꺼내는 더미 */
function up(l: Leaf[], x: Leaf): void {
  let i = l.push(x) - 1;
  while (i) {
    const k = (i - 1) >> 1;
    if (l[k]!.low <= x.low) break;
    l[i] = l[k]!;
    i = k;
  }
  l[i] = x;
}
function down(l: Leaf[]): Leaf | undefined {
  const top = l[0];
  const x = l.pop();
  if (!top || !l.length) return top;
  let i = 0;
  for (;;) {
    let k = 2 * i + 1;
    if (k >= l.length) break;
    if (k + 1 < l.length && l[k + 1]!.low < l[k]!.low) k++;
    if (l[k]!.low >= x!.low) break;
    l[i] = l[k]!;
    i = k;
  }
  l[i] = x!;
  return top;
}

// ───────────────────────── 답 ─────────────────────────

/** 부품들을 쥐고 물음마다 답한다: 줄만 바뀌면 나무를 다시 짓지 않는다 */
export class HoseNear {
  private readonly heart: V3;
  private readonly solids: (Solid | null)[];
  private readonly forms = new Map<Float32Array, Form>();
  private readonly balls: { c: V3; r: number }[] = [];
  constructor(private readonly all: HoseBodies) {
    const { bodies, mm } = all;
    const first = bodies.find((b) => b.positions.length);
    const [M, o, p] = [first?.matrix, first?.origin ?? [0, 0, 0], first ? vertex(first.positions, 0) : ([0, 0, 0] as V3)];
    const q = add(p, [o[0]!, o[1]!, o[2]!]);
    this.heart = (M ? [0, 1, 2].map((k) => M[k]! * q[0] + M[k + 4]! * q[1] + M[k + 8]! * q[2] + M[k + 12]!) : q).map((v) => Math.round(v * mm)) as V3;
    this.solids = bodies.map(() => null);
  }
  /** 부품을 두른 공(나무를 짓기 앞에 꼭짓점만 훑는다). 굽은 면이 꼭짓점들의 상자에서 나올 만큼을 더한다 */
  private round(i: number): { c: V3; r: number } {
    const had = this.balls[i];
    if (had) return had;
    const { positions: P, matrix: M, origin: o = [0, 0, 0] } = this.all.bodies[i]!;
    const [lo, hi]: [V3, V3] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
    for (let k = 0; k < P.length; k += 3) {
      const [x, y, z] = [P[k]! + o[0]!, P[k + 1]! + o[1]!, P[k + 2]! + o[2]!];
      const q: V3 = M ? [M[0]! * x + M[4]! * y + M[8]! * z + M[12]!, M[1]! * x + M[5]! * y + M[9]! * z + M[13]!, M[2]! * x + M[6]! * y + M[10]! * z + M[14]!] : [x, y, z];
      for (const c of [0, 1, 2] as const) [lo[c], hi[c]] = [Math.min(lo[c], q[c]), Math.max(hi[c], q[c])];
    }
    const { mm } = this.all;
    return (this.balls[i] = { c: [0, 1, 2].map((k) => ((lo[k]! + hi[k]!) / 2) * mm - this.heart[k]!) as V3, r: P.length ? 0.52 * mm * len(sub(hi, lo)) : -Infinity });
  }
  private solid(i: number): Solid {
    const b = this.all.bodies[i]!;
    let form = this.forms.get(b.positions);
    if (!form) this.forms.set(b.positions, (form = formOf(b, this.all.names)));
    return (this.solids[i] ??= new Solid(b, form, this.all.mm, this.heart));
  }
  /** 줄마다의 답. 줄을 지을 수 없으면 null */
  answer(lines: readonly HoseLine[], on: readonly number[]): (HoseDone | null)[] {
    const { heart } = this;
    const real = (p: V3): V3 => add(p, heart);
    const made = lines.map((l) => {
      const route = routeOf(l.stops.map((s) => ({ ...s, p: sub(s.p, heart) })));
      return route && { route, line: splitLine(route, DEV) };
    });
    const polys = made.map((m) => m && new Poly(m.line, [[0, Infinity]]));
    return lines.map((l, no): HoseDone | null => {
      const m = made[no];
      if (!m) return null;
      const long = m.route.map((q) => longOf(q));
      const out: HoseDone = {
        route: m.route.map((q) => q.map(real) as unknown as Cubic), long, others: [], self: null, near: null, bad: [],
        tight: m.route.map((q) => { const t = tightest(q); return { ...t, at: real(t.at) }; }),
      };
      const { od } = l;
      if (od === null) return out;
      const whole = polys[no]!;
      const close = (h: { d: number; i: number; c1: V3; c2: V3; rough?: boolean }, p: Poly, r: number, more: number): Close => ({ gap: h.d - r - more, at: real(h.c1), to: real(h.c2), s: p.along(h.i, h.c1), ...(h.rough ? { rough: true as const } : {}) });
      out.near = this.around(l, m.line, whole, on, close);
      lines.forEach((o, k) => {
        if (k === no || !polys[k] || o.od === null) return;
        const h = whole.toPoly(polys[k]!);
        if (h) out.others.push({ ...close(h, whole, (od + o.od) / 2, 2 * DEV), line: k });
      });
      out.others.sort((a, b) => a.gap - b.gap);
      const wide = od + (l.room ?? 0);
      // 토막이 길면 어디부터가 먼 데인지 흐려진다: 잘게 나눈 줄로
      const own = new Poly(m.line, [[0, Infinity]], wide / 8).toSelf((LOOP - 0.25) * wide, wide);
      if (own) out.self = close(own, whole, od, 2 * DEV);
      // 둘 틈보다 가까운 데들을 줄을 따라
      const need = od / 2 + (l.room ?? 0);
      const near = out.near.filter((x) => x.gap < (l.room ?? 0)).map((x) => x.body);
      const total = long.reduce((n, v) => n + v, 0);
      const step = Math.max(od / 4, total / 300);
      if (near.length)
        for (let s = 0; s < total; s += step) {
          const bit = new Poly(m.line, [[s, Math.min(total, s + step)]]);
          if (!near.some((b) => !this.spared(l, m.line, b).some(([x, y]) => s + step > x && s < y) && this.solid(b).nearest(bit, need + DEV, true))) continue;
          const last = out.bad[out.bad.length - 1];
          if (last && last[1] >= s - 1e-9) last[1] = Math.min(total, s + step);
          else out.bad.push([s, Math.min(total, s + step)]);
        }
      return out;
    });
  }
  /** 이 부품을 빼고 잴 데들(줄을 따라간 길이): 거기에 붙은 끝과 클램프에서 둘 틈만큼 떨어지는 데까지 */
  private readonly known = new WeakMap<Line, Map<number, [number, number][]>>();
  private spared(l: HoseLine, line: Line, body: number): [number, number][] {
    let by = this.known.get(line);
    if (!by) this.known.set(line, (by = new Map()));
    const had = by.get(body);
    if (had) return had;
    const { part } = this.all.bodies[body]!;
    const total = line.s[line.s.length - 1]!;
    const od = l.od!;
    const need = od / 2 + (l.room ?? 0) + 0.02 * od;
    const out = l.stops.flatMap((stop, i): [number, number][] => {
      if (stop.part !== part) return [];
      const home = line.s[line.on.indexOf(i)]!;
      return ([1, -1] as const).map((way): [number, number] => {
        let far = 0;
        const end = Math.min(REACH * od, way > 0 ? total - home : home);
        while (far < end) {
          const s = home + way * far;
          const spot = new Poly(line, [[Math.max(0, s - 1e-3), Math.min(total, s + 1e-3)]]);
          if (!this.solid(body).nearest(spot, need)) break;
          far = Math.min(end, far + od / 16);
        }
        return way > 0 ? [home, home + far] : [home - far, home];
      });
    });
    by.set(body, out);
    return out;
  }
  private around(l: HoseLine, line: Line, whole: Poly, on: readonly number[], close: (h: { d: number; i: number; c1: V3; c2: V3; rough?: boolean }, p: Poly, r: number, more: number) => Close): (Close & { body: number })[] {
    const r = l.od! / 2;
    const need = r + (l.room ?? 0) + DEV;
    const total = line.s[line.s.length - 1]!;
    const held = new Set(l.stops.flatMap((s) => s.part ?? []));
    /** 빠진 데를 뺀 나머지 */
    const rest = (cut: readonly (readonly [number, number])[]): [number, number][] => {
      let left: [number, number][] = [[0, total]];
      for (const [x, y] of cut) left = left.flatMap(([a, b]) => [[a, Math.min(b, x)], [Math.max(a, y), b]] as [number, number][]).filter(([a, b]) => b - a > 1e-9);
      return left;
    };
    const order = on.map((i) => { const { c, r: wide } = this.round(i); return { i, far: whole.toPoint(c) - wide }; }).sort((a, b) => a.far - b.far);
    const out: (Close & { body: number })[] = [];
    let best = Infinity;
    for (const { i, far } of order) {
      if (far > Math.max(best, need)) break;
      const body = this.solid(i);
      const look = (ranges: [number, number][], cut: number): (Close & { body: number }) | null => {
        if (!ranges.length) return null;
        const p = ranges.length === 1 && ranges[0]![0] === 0 && ranges[0]![1] === total ? whole : new Poly(line, ranges);
        // 겉을 지나지 않아도 속에 들어 있을 수 있다: 이어진 데마다 첫 점 하나
        for (const [a] of ranges) {
          const k = p.s.findIndex(([x]) => x >= a - 1e-9);
          if (k >= 0 && body.holds(p.a[k]!)) return { ...close({ d: 0, i: k, c1: p.a[k]!, c2: p.a[k]! }, p, r, 0), body: i, within: true };
        }
        const h = body.nearest(p, cut);
        return h && { ...close(h, p, r, DEV), body: i };
      };
      let got: (Close & { body: number }) | null;
      if (held.has(body.body.part)) {
        got = look(rest(this.spared(l, line, i)), need);
        if (!got || got.gap >= (l.room ?? 0)) {
          // 닿은 데에서 막 떨어진 자리가 아니라, 바깥 지름의 REACH배보다 먼 데의 가장 가까운 것
          const zones = l.stops.flatMap((s, k): [number, number][] => { if (s.part !== body.body.part) return []; const home = line.s[line.on.indexOf(k)]!; return [[home - REACH * l.od!, home + REACH * l.od!]]; });
          got = look(rest(zones), Math.max(best, need));
        }
      } else got = look([[0, total]], Math.max(best, need));
      if (!got) continue;
      out.push(got);
      best = Math.min(best, got.gap + r + DEV);
    }
    out.sort((a, b) => a.gap - b.gap);
    return out.filter((x, k) => k === 0 || x.gap < (l.room ?? 0));
  }
}
