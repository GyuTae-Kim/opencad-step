/**
 * 호스와 케이블이 부품에서 얼마나 떨어져 지나는지(626차 — 순수, DOM 없음. 워커 hose.worker.ts): 가운데 줄(hose.ts)에서 부품의 겉까지의 가장 가까운 거리에서 바깥 지름의 반을 뺀 것.
 *
 * - 멀리 있다고 말하는 쪽으로 틀리지 않는다: 굽은 면은 삼각형보다 볼록하다. 가까운 삼각형을 면의 식(평면 · 원기둥 · 원뿔 · 구 · 원환)에 대어 잘게 나눠, 면이 삼각형에서 벗어날 수 있는 만큼을 뺀 값을 적는다(1,000분의 1 mm까지).
 *   두 면이 만나는 모서리는 두 면 모두의 위로 옮긴다: 평면에 난 둥근 구멍의 테두리도 현이 아니라 원이다. 식이 없는 자유 곡면은 나눌 수 없어 법선에서 어림한 만큼을 빼고 rough로 알린다
 * - 끝과 클램프가 붙은 부품은 거기서 닿아 있는 것이 맞다: 둘 틈만큼 떨어지는 데까지(많아야 바깥 지름의 REACH배)는 빼고 잰다. 그 뒤에 다시 가까워지는 것은 다른 부품과 똑같이 말한다
 * - 겉에 닿지 않고 부품의 속으로만 지나는 것은 안팎을 세어 닿는 것으로 친다
 * - 서로 다른 줄끼리와, 제 몸끼리(따라간 길이로 바깥 지름과 둘 틈을 더한 것의 네 배보다 먼 데)도 본다
 * - 628차: 다른 줄의 한 점에 붙인 끝은 그 줄을 먼저 놓은 뒤 그 위에서 자리를 낸다. 여러 가닥이 지나는 줄은 토막마다 묶음의 지름으로 재고, 이어진 줄끼리는 갈라지는 데에서 처음 떨어질 때까지를 빼고 잰다
 * 좌표는 mm이고 heart를 뺀 것. 일의 양: 줄의 상자에 가까운 부품마다 나무를 한 번 훑고, 가장 가까운 삼각형 몇을 나눈다
 */
import { type Bvh, buildBvh, countRayHits } from 'opencad-viewer3d/bvh';
import { closestPtSeg, closestPtTri, closestSegSeg, closestSegTri } from 'opencad-viewer3d/closest';
import { shapeKind } from '../facekind';
import type { V3 } from '../math';
import { add, alongLine, type Cubic, cross, dot, len, type Line, longOf, pointAt, slopeAt, splitLine, sub, type Tight, tightest, unit } from './hose';
import { type Seat, spansOf } from './hoseroute';
import { bowsOf, shortest } from './hosereach';
import { type Kink, netOf, type NetDone, type NetEnd, type WireAsk, type WireDone } from './wires';
import type { Packed } from './wirepack';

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
  stops: (Seat & { part?: string })[];
  /** 바깥 지름과 둘 틈(mm). 넣지 않았으면 null */
  od: number | null;
  room: number | null;
  /** 가운데 줄의 가장 작은 굽힘 반지름(628차): 되돌아가야 하는 구간을 이것을 지키게 잇는다. 모르면 비운다 */
  R?: number | null;
  /** 다른 줄에 붙인 끝(628차): 그 줄의 번호와, 그 줄의 첫 끝에서 줄을 따라간 길이. 그 끝의 자리와 쪽은 stops의 것을 쓰지 않는다 */
  ties?: readonly [HoseTie | null, HoseTie | null];
}
export interface HoseTie {
  line: number;
  at: number | 'from' | 'to';
}
/** 여러 가닥의 배선(628차): 줄마다 두 끝의 이름(붙인 끝은 null)과 가닥들 */
export interface NetAsk {
  tags: readonly (readonly [Tag | null, Tag | null])[];
  wires: readonly WireAsk[];
}
export type Tag = { tag: string; twice?: true };
/** 줄을 놓지 못한 까닭: 서로를 붙잡아 돎 · 붙은 자리가 그 줄보다 멂 · 붙은 줄을 놓지 못함 · 점이 겹침 */
export type Stuck = 'loop' | 'past' | 'line' | 'same';
export interface HoseBodies {
  bodies: HoseBody[];
  names: readonly string[];
  /** 장면 단위 하나가 몇 mm인지 */
  mm: number;
}
export type HoseAsk = { id: number; type: 'hose'; first?: HoseBodies; on: number[]; lines: (HoseLine | null)[]; net?: NetAsk };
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
  /** 곡선들과, 구간(잇달은 두 자리 사이)마다 그 첫 곡선의 번호. 길이와 가장 급한 데는 구간마다 */
  route: Cubic[];
  seg: number[];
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
export interface HoseWhole {
  lines: (HoseDone | null)[];
  stuck: (Stuck | null)[];
  net: NetDone | null;
}
export type HoseAnswer = ({ id: number; type: 'hose' } & HoseWhole) | { id: number; type: 'error'; message: string };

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

/** 놓인 줄 하나: 토막들과, 자리마다 줄을 따라간 길이 */
interface Laid {
  spans: Cubic[][];
  route: Cubic[];
  seg: number[];
  line: Line;
  home: number[];
  /** 곡선마다의 길이와 모두 */
  longs: number[];
  total: number;
}
/** 줄을 따라 s만큼 간 점: 곡선의 식에서 */
const pointOn = (m: Pick<Laid, 'route' | 'longs'>, s: number): V3 => { const { i, t } = placeOn(m, s); return pointAt(m.route[i]!, t); };
/** 줄을 따라 s만큼 간 데의 곡선 번호와 그 위의 자리 */
function placeOn({ route, longs }: Pick<Laid, 'route' | 'longs'>, s: number): { i: number; t: number } {
  let i = 0;
  while (i < route.length - 1 && s > longs[i]!) s -= longs[i++]!;
  const q = route[i]!;
  if (!(s > 0)) return { i, t: 0 };
  if (!(s < longs[i]!)) return { i, t: 1 };
  let [lo, hi] = [0, 1];
  let t = s / longs[i]!;
  for (let k = 0; k < 60 && hi - lo > 1e-13; k++) {
    const miss = longOf(q, 0, t) - s;
    if (Math.abs(miss) < 1e-10 * longs[i]!) break;
    if (miss > 0) hi = t;
    else lo = t;
    const next = t - miss / (len(slopeAt(q, t)) || 1);
    t = next > lo && next < hi ? next : (lo + hi) / 2;
  }
  return { i, t };
}
const mix = (a: V3, b: V3, t: number): V3 => add(a, sub(b, a), t);
/** 곡선을 t에서 둘로 */
function halves(c: Cubic, t: number): [Cubic, Cubic] {
  const [a, b, d] = [mix(c[0], c[1], t), mix(c[1], c[2], t), mix(c[2], c[3], t)];
  const [e, f] = [mix(a, b, t), mix(b, d, t)];
  const m = mix(e, f, t);
  return [[c[0], a, e, m], [m, f, d, c[3]]];
}
/** 줄의 a ~ b에서 가장 급한 데 */
function tightIn(m: Laid, a: number, b: number): Tight {
  const [p, q] = [placeOn(m, a), placeOn(m, b)];
  let best: Tight = { r: Infinity, t: 0, at: pointAt(m.route[p.i]!, p.t) };
  for (let i = p.i; i <= q.i; i++) {
    const [t0, t1] = [i === p.i ? p.t : 0, i === q.i ? q.t : 1];
    if (!(t1 - t0 > 1e-9)) continue;
    const head = t1 < 1 ? halves(m.route[i]!, t1)[0] : m.route[i]!;
    const x = tightest(t0 > 0 ? halves(head, t0 / t1)[1] : head);
    if (x.r < best.r) best = x;
  }
  return best;
}
/** 이보다 많이 꺾이면(라디안) 굽힘 반지름을 모르고는 길이를 말하지 않는다. 덜 꺾이면 둥글게 도는 것이 모난 것보다 짧다 */
const SQUARE = Math.PI / 2 + 1e-3;
/** 굽힘 반지름을 모를 때, 꺾이는 데 둘을 한 번에 도는 것으로 볼 사이(바깥 지름의 몇 배). 넉넉히 잡아 모르는 것을 안다고 하지 않는다 */
const LOOSE = 20;
/** 꺾이는 데의 한쪽 다리: 꺾이는 데에서 물러난 만큼(0 ~ long)의 점과 가는 쪽, 거기까지 줄이 굽은 각의 합 */
export interface Leg {
  long: number;
  at: (s: number) => { p: V3; d: V3 };
  turned: (s: number) => number;
}
const angle = (u: V3, v: V3): number => Math.atan2(len(cross(u, v)), dot(u, v));
/** 물러나 볼 데: 곧은 두 다리에서 드는 만큼의 몇 배와, 다리의 끝 */
const [BACK_OFF, NEAR_OFF, PART_OFF] = [[1.02, 1.25, 1.6, 2.2, 3.5], [0.85, 1, 1.15, 1.4], [0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.85, 0.9, 0.95, 1]];
/**
 * 두 줄을 따라가다 이 자리에서 둥글게 옮겨 탈 수 있는 가장 큰 반지름(629차). 놓인 줄보다 더 돌지 않는 길만 본다: 바깥으로 벌렸다 드는 길이나 한 바퀴를 도는 길은 줄을 따라간 것이 아니다.
 * 두 다리가 곧으면 짧은 다리 ÷ tan(각 ÷ 2)이다. 굽은 다리와 꺾이는 데가 둘인 데는 물러날 자리를 몇 대어 보고, 못 찾으면 모자란다고 한다. need까지 되면 need를 낸다. mid는 사이의 짧은 다리들까지 도는 각의 합과 그 다리들의 길이
 */
export function widestTurn(a: Leg, b: Leg, need: number, mid: { turn: number; long: number } | null = null): number {
  const turn = angle(a.at(0).d, b.at(0).d);
  const [ca, cb] = [a.turned(a.long), b.turned(b.long)];
  const t = Math.tan(Math.min(turn, Math.PI) / 2);
  if (!mid && ca + cb < 1e-7) return turn > Math.PI - 1e-9 ? 0 : Math.min(need, t > 1e-12 ? Math.min(a.long, b.long) / t : need);
  const fits = (r: number): boolean => {
    // 곧은 다리는 끝까지와, 상대가 굽은 데에서 거의 다 돌아 온 때를 위해 가까운 데. 굽은 다리는 드는 만큼의 둘레와, 다른 다리가 짧으면 그 길이의 둘레, 다리를 고르게 나눈 데
    const off = (l: Leg, bent: number, other: Leg): number[] => (bent < 1e-7 ? [l.long, 0.25 * l.long] : [...new Set([...BACK_OFF.map((k) => k * r * Math.min(t, 50)), ...NEAR_OFF.map((k) => k * other.long), ...PART_OFF.map((k) => k * l.long)].map((v) => Math.min(l.long, v)))]);
    for (const x of off(a, ca, b)) for (const y of off(b, cb, a)) {
      const [p, q] = [a.at(x), b.at(y)];
      // 안쪽으로 둥글린 길은 놓인 줄보다 더 돌지도, 더 길지도 않다
      const [turned, long] = [a.turned(x) + b.turned(y) + (mid?.turn ?? turn) + 2e-6, (x + y + (mid?.long ?? 0)) * (1 + 1e-9)];
      if (bowsOf(p.p, p.d, q.p, q.d, r).some((w) => w.turn <= turned && w.mm <= long)) return true;
    }
    return false;
  };
  if (fits(need)) return need;
  let [lo, hi] = [0, need];
  for (let i = 0; i < 12; i++) {
    const m = (lo + hi) / 2;
    if (fits(m)) lo = m;
    else hi = m;
  }
  return lo;
}
/**
 * 가닥이 다른 줄로 옮겨 가며 꺾이는 데마다: 꺾이는 각과, 반지름 R을 지키며 돌 때 토막의 합보다 더 드는 길이. 꺾이는 데의 앞뒤로 같은 줄을 따라가는 만큼(많아야 6R) 물러난 두 자리 사이의 가장 짧은 길과 견준다.
 * 두 다리가 R·tan(각 ÷ 2)보다 길면 둥글게 도는 것이 더 짧아 더 들지 않는다. 꺾이는 데 둘의 사이가 2R보다 가까우면 한 번에 도는 것으로 본다(곧은 모퉁이 둘로도 되돌아선다)
 * 629차: 줄을 따라 돌 수 있는 가장 큰 반지름이 R보다 작으면 room에 적는다. 그때 물러나는 것은 클램프와 지나갈 점, 곧게 나갈 길이의 앞까지다(거기서는 묶음과 함께 간다). 꺾이는 데 둘이 한 다리를 나눠 쓰면 드는 만큼의 몫으로 나눈다
 */
function kinksOf(net: NetDone, path: WireDone['path'], made: readonly (Laid | null)[], { R, od }: Pick<WireAsk, 'R' | 'od'>, lines: readonly (HoseLine | null)[]): Kink[] {
  const legs: { line: number; back: boolean; from: number; to: number; long: number; knot: number }[] = [];
  for (const { part, back } of path) {
    const p = net.parts[part]!;
    const last = legs[legs.length - 1];
    const [from, to] = back ? [p.b, p.a] : [p.a, p.b];
    // 줄기를 따라 곧장 지나는 갈림은 꺾이는 데가 아니다. 고리를 돌아 같은 줄을 거꾸로 타는 길은 하나뿐인 길이 될 수 없다
    if (last && last.line === p.line && last.back === back) [last.to, last.long] = [to, last.long + p.b - p.a];
    else legs.push({ line: p.line, back, from, to, long: p.b - p.a, knot: back ? p.v : p.u });
  }
  type L = (typeof legs)[number];
  const spot = (q: L, s: number): { p: V3; d: V3 } => {
    const m = made[q.line]!;
    const { i, t } = placeOn(m, s);
    const d = unit(slopeAt(m.route[i]!, t));
    return { p: pointAt(m.route[i]!, t), d: q.back ? sub([0, 0, 0], d) : d };
  };
  /** 꺾이는 데에서 다리를 따라 처음 붙잡힌 데까지(들어온 다리면 거꾸로) */
  const free = (q: L, coming: boolean): number => {
    const [at, way] = coming ? [q.to, q.back ? 1 : -1] : [q.from, q.back ? -1 : 1];
    const { home, total } = made[q.line]!;
    const { stops } = lines[q.line]!;
    return home.reduce((n, s, k) => {
      const far = (s - at) * way;
      // 줄의 끝은 곧게 나갈 길이의 앞까지
      const end = k === 0 || k === home.length - 1;
      // 이 다리 안에 있는 것만: 지나온 갈림의 뒤에 있는 끝과 클램프는 이 가닥을 붙잡지 않는다
      return far > 1e-6 * total && far <= q.long * (1 + 1e-9) ? Math.min(n, Math.max(0, far - ((end && stops[k]!.lead) || 0))) : n;
    }, q.long);
  };
  const legOf = (q: L, coming: boolean, long: number): Leg => {
    const [at, way] = coming ? [q.to, q.back ? 1 : -1] : [q.from, q.back ? -1 : 1];
    const go = (s: number): { p: V3; d: V3 } => spot(q, at + way * s);
    // 다리가 굽은 각: 서른둘로 나눠 더하고, 나눈 데의 사이는 그 자리의 쪽으로 잰다
    const N = 32;
    const ways = [go(0).d];
    const sum = [0];
    for (let i = 1; i <= N; i++) {
      ways.push(go((long * i) / N).d);
      sum.push(sum[i - 1]! + angle(ways[i - 1]!, ways[i]!));
    }
    return { long, at: go, turned: (s) => { const k = long > 0 ? Math.min(N, Math.floor((s / long) * N)) : 0; return sum[k]! + angle(ways[k]!, go(Math.min(s, long)).d); } };
  };
  const near = R ? 2 * R : od === null ? Infinity : LOOSE * od;
  const turnOf = (a: number, b: number): number => Math.acos(Math.max(-1, Math.min(1, dot(spot(legs[a]!, legs[a]!.to).d, spot(legs[b]!, legs[b]!.from).d))));
  // 모퉁이 i ~ j: 다리 i − 1에서 들어와 다리 j로 나간다
  const groups: [number, number][] = [];
  for (let i = 1; i < legs.length; ) {
    let j = i;
    while (j + 1 < legs.length && legs[j]!.long < near) j++;
    groups.push([i, j]);
    i = j + 1;
  }
  /** 꺾임 k에서 물러날 수 있는 만큼. 옆의 꺾임과 나눠 쓰는 다리는 곧은 다리에서 드는 만큼의 몫이다. 옆이 혼자서도 돌 수 없으면 거기서 말하므로 나누지 않는다 */
  const share = (k: number, coming: boolean): number => {
    const q = legs[coming ? k - 1 : k]!;
    const own = free(q, coming);
    const other = coming ? k - 1 : k + 1;
    if (other < 1 || other >= legs.length || own < q.long) return own;
    const [m, o] = [k, other].map((n) => Math.tan(Math.min(turnOf(n - 1, n), Math.PI - 1e-6) / 2)) as [number, number];
    return m * R! > own || o * R! > own ? own : (own * m) / (m + o || 1);
  };
  const out: Kink[] = [];
  groups.forEach(([i, j]) => {
    const knots = [...new Set(legs.slice(i, j + 1).map((q) => q.knot))];
    if (!R) {
      let most = 0;
      for (let a = i - 1; a < j; a++) for (let b = a + 1; b <= j; b++) most = Math.max(most, turnOf(a, b));
      if (most > SQUARE) out.push({ knots, turn: most, more: null });
      return;
    }
    const [a, b] = [legs[i - 1]!, legs[j]!];
    const [l1, l2] = [Math.min(6 * R, a.long), Math.min(6 * R, b.long)];
    const [x, y] = [spot(a, a.to + (a.back ? l1 : -l1)), spot(b, b.from + (b.back ? -l2 : l2))];
    const way = shortest(x.p, x.d, y.p, y.d, R);
    const drawn = l1 + l2 + legs.slice(i, j).reduce((n, q) => n + q.long, 0);
    // 온 길로 꼭 되돌아가 두 자리가 겹치면: 한자리에서 반대로 도는 데 드는 길이(원호 셋, 7π/3)
    const more = Math.max(0, (way ? way.mm : ((7 * Math.PI) / 3) * R) - drawn);
    // 저마다 따로 돌거나, 가까운 둘이면 사이의 다리를 비껴 한 번에 돌거나
    let room = Infinity;
    for (let k = i; k <= j; k++) room = Math.min(room, widestTurn(legOf(legs[k - 1]!, true, share(k, true)), legOf(legs[k]!, false, share(k, false)), R));
    if (j > i && room < R) {
      const mids = { turn: 0, long: 0 };
      for (let k = i; k <= j; k++) {
        mids.turn += turnOf(k - 1, k);
        if (k === j) continue;
        const { long } = legs[k]!;
        mids.turn += legOf(legs[k]!, false, long).turned(long);
        mids.long += long;
      }
      room = Math.max(room, widestTurn(legOf(a, true, share(i, true)), legOf(b, false, share(j, false)), R, mids));
    }
    const tight = room < R * (1 - 1e-6);
    if (more > 1e-6 || tight) out.push({ knots, turn: turnOf(i - 1, j), more: more > 1e-6 ? more : 0, ...(tight ? { room } : {}) });
  });
  return out;
}
/** 굵기가 하나인 데: 줄을 따라 a ~ b */
interface Piece {
  l: HoseLine & { od: number };
  a: number;
  b: number;
  poly: Poly;
}
/** 부품들을 쥐고 물음마다 답한다: 줄만 바뀌면 나무를 다시 짓지 않는다 */
export class HoseNear {
  private readonly heart: V3;
  private readonly solids: (Solid | null)[];
  private readonly forms = new Map<Float32Array, Form>();
  /** 담아 본 묶음들(굵기의 목록마다) */
  private readonly packs = new Map<string, Packed>();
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
  /** 줄을 놓는다: 다른 줄에 붙인 끝은 그 줄을 먼저 놓고 그 위의 점에서 시작한다 */
  private lay(lines: readonly (HoseLine | null)[]): { made: (Laid | null)[]; stuck: (Stuck | null)[] } {
    const { heart } = this;
    const made: (Laid | null)[] = lines.map(() => null);
    const stuck: (Stuck | null)[] = lines.map(() => null);
    /** 0 아직 · 1 놓는 중 · 2 놓음 */
    const state = lines.map(() => 0);
    const one = (i: number): Laid | null => {
      if (state[i] === 2) return made[i]!;
      if (state[i] === 1) return (stuck[i] = 'loop'), null;
      state[i] = 1;
      const l = lines[i];
      const fail = (why: Stuck | null): null => {
        stuck[i] ??= why;
        state[i] = 2;
        return null;
      };
      // 끝을 고르지 않은 줄
      if (!l) return fail(null);
      const seats = l.stops.map((s): Seat => ({ ...s, p: sub(s.p, heart) }));
      for (const k of [0, 1] as const) {
        const tie = l.ties?.[k];
        if (!tie) continue;
        const on = lines[tie.line] && one(tie.line);
        if (!on) return fail(stuck[tie.line] === 'loop' ? 'loop' : 'line');
        const s = tie.at === 'from' ? 0 : tie.at === 'to' ? on.total : tie.at;
        if (!(s <= on.total + 1e-6)) return fail('past');
        seats[k ? seats.length - 1 : 0] = { p: pointOn(on, s) };
      }
      // 붙인 끝의 쪽: 다음 자리를 바라본다
      for (const k of [0, 1] as const) if (l.ties?.[k]) {
        const [at, to] = k ? [seats.length - 1, seats.length - 2] : [0, 1];
        const w = sub(seats[to]!.p, seats[at]!.p);
        if (!(len(w) > 1e-4)) return fail('same');
        seats[at]!.dir = unit(k ? sub([0, 0, 0], w) : w);
      }
      // 클램프의 쪽은 앞뒤 자리를 보아 지나가는 쪽으로(붙인 끝이 없으면 hoseask.ts가 이미 돌렸다)
      if (l.ties) seats.forEach((s, n) => { if (s.dir && n && n < seats.length - 1 && dot(s.dir, sub(seats[n + 1]!.p, seats[n - 1]!.p)) < 0) s.dir = sub([0, 0, 0], s.dir); });
      const spans = spansOf(seats, l.R ?? null);
      if (!spans) return fail('same');
      const route = spans.flat();
      const line = splitLine(route, DEV);
      const seg = spans.map((_, n) => spans.slice(0, n).reduce((m, q) => m + q.length, 0));
      const longs = route.map((q) => longOf(q));
      state[i] = 2;
      // home: 자리마다 줄을 따라간 길이
      return (made[i] = { spans, route, line, seg, home: [...seg, route.length].map((k) => line.s[line.on.indexOf(k)]!), longs, total: longs.reduce((n, v) => n + v, 0) });
    };
    lines.forEach((_, i) => one(i));
    return { made, stuck };
  }
  /** 줄마다의 답. 줄을 지을 수 없으면 null */
  answer(lines: readonly HoseLine[], on: readonly number[]): (HoseDone | null)[] {
    return this.whole(lines, on).lines;
  }
  whole(lines: readonly (HoseLine | null)[], on: readonly number[], ask?: NetAsk): HoseWhole {
    const { heart } = this;
    const real = (p: V3): V3 => add(p, heart);
    const { made, stuck } = this.lay(lines);
    const spot = (t: HoseTie): number => (t.at === 'from' ? 0 : t.at === 'to' ? made[t.line]!.total : t.at);
    const net = ask ? netOf(made.map((m, i) => m && { long: m.total, ends: [0, 1].map((k): NetEnd => { const t = lines[i]!.ties?.[k]; return t ? { line: t.line, s: spot(t) } : (ask.tags[i]![k] ?? { tag: '' }); }) as [NetEnd, NetEnd] }), ask.wires, this.packs) : null;
    // 묶음이 굽는 데의 가장 작은 반지름(가운데 줄)
    for (const p of net?.parts ?? []) if (p.wires.length) { const t = tightIn(made[p.line]!, p.a, p.b); p.tight = { r: t.r, at: real(t.at) }; }
    const turned = new Map<string, Kink[]>();
    net?.wires.forEach((w, i) => {
      if (w.path.length < 2) return;
      const { R = null, od } = ask!.wires[i]!;
      const key = JSON.stringify([w.path, R, R ? 0 : od]);
      if (!turned.has(key)) turned.set(key, kinksOf(net, w.path, made, { R, od }, lines));
      w.kinks = turned.get(key)!;
    });
    // ── 굵기가 하나인 데로 나눈다: 가닥이 지나는 토막은 묶음의 지름, 아니면 넣은 바깥 지름 ──
    const pieces = made.map((m, i): Piece[] => {
      if (!m) return [];
      const l = lines[i]!;
      const end = m.line.s[m.line.s.length - 1]!;
      const own = net?.parts.filter((p) => p.line === i) ?? [];
      const sizes: [number, number, number | null][] = own.some((p) => p.wires.length || p.maybe.length) ? own.map((p) => [p.a, p.b === m.total ? end : p.b, p.wires.length || p.maybe.length ? (p.hi === null ? null : Math.max(p.hi, l.od ?? 0)) : l.od]) : [[0, end, l.od]];
      return sizes.flatMap(([a, b, od]) => (od === null ? [] : [{ l: { ...l, od }, a, b, poly: new Poly(m.line, [[a, sizes.length === 1 ? Infinity : b]]) }]));
    });
    // ── 이어진 줄의 무리와, 줄마다 갈라지는 데들 ──
    const kin = lines.map((_, i) => i);
    const head = (i: number): number => (kin[i] === i ? i : (kin[i] = head(kin[i]!)));
    const forks: number[][] = lines.map(() => []);
    lines.forEach((l, i) => l?.ties?.forEach((t, k) => {
      if (!t || !made[i] || !made[t.line]) return;
      kin[head(i)] = head(t.line);
      forks[i]!.push(k ? made[i]!.total : 0);
      forks[t.line]!.push(spot(t));
    }));
    /** 이어진 줄 k와 잴 때 줄 i에서 뺄 데: 갈라지는 데마다 앞뒤로, 상대에게서 둘 틈만큼 처음 떨어질 때까지 */
    const widest = (i: number): number => pieces[i]!.reduce((n, x) => Math.max(n, x.l.od), 0);
    const whole = made.map((m) => m && new Poly(m.line, [[0, Infinity]]));
    const parted = (i: number, k: number): [number, number][] => {
      const need = (widest(i) + widest(k)) / 2 + (lines[i]!.room ?? 0) + 0.02 * widest(i);
      const { line, total } = made[i]!;
      const step = Math.max(widest(i) / 4, total / 2000);
      const close = (s: number): boolean => whole[k]!.toPoint(alongLine(line, s), need) < need;
      return forks[i]!.map((s): [number, number] => {
        let [lo, hi] = [s, s];
        while (lo > 0 && close(lo)) lo -= step;
        while (hi < total && close(hi)) hi += step;
        return [lo, hi];
      });
    };
    const done = lines.map((l, no): HoseDone | null => {
      const m = made[no];
      if (!m || !l) return null;
      const long = m.spans.map((x, i) => m.longs.slice(m.seg[i]!, m.seg[i]! + x.length).reduce((n, v) => n + v, 0));
      const out: HoseDone = {
        route: m.route.map((q) => q.map(real) as unknown as Cubic), seg: m.seg, long, others: [], self: null, near: null, bad: [],
        tight: m.spans.map((x) => { const t = x.map(tightest).reduce((a, b) => (b.r < a.r ? b : a)); return { ...t, at: real(t.at) }; }),
      };
      const own = pieces[no]!;
      if (!own.length) return out;
      const room = l.room ?? 0;
      const od = own.reduce((n, x) => Math.max(n, x.l.od), 0);
      const close = (h: { d: number; i: number; c1: V3; c2: V3; rough?: boolean }, p: Poly, r: number, more: number): Close => ({ gap: h.d - r - more, at: real(h.c1), to: real(h.c2), s: p.along(h.i, h.c1), ...(h.rough ? { rough: true as const } : {}) });
      const by = new Map<number, Close & { body: number }>();
      for (const x of own) for (const h of this.around(x, m, on, close)) if (!(by.get(h.body)?.gap! <= h.gap)) by.set(h.body, h);
      out.near = [...by.values()].sort((a, b) => a.gap - b.gap).filter((x, k) => k === 0 || x.gap < room);
      lines.forEach((_, k) => {
        if (k === no) return;
        let best: (Close & { line: number }) | null = null;
        // 이어진 줄끼리는 갈라지는 데에서 닿아 있는 것이 맞다
        const cut = head(no) === head(k) && own.length && pieces[k]!.length ? parted(no, k) : [];
        for (const x of own) for (const y of pieces[k]!) {
          const p = cut.length ? new Poly(m.line, cut.reduce<[number, number][]>((l, [u, v]) => l.flatMap(([a, b]) => ([[a, Math.min(b, u)], [Math.max(a, v), b]] as [number, number][]).filter(([a, b]) => b - a > 1e-9)), [[x.a, x.b]])) : x.poly;
          const h = p.size ? p.toPoly(y.poly) : null;
          const got = h && { ...close(h, p, (x.l.od + y.l.od) / 2, 2 * DEV), line: k };
          if (got && (!best || got.gap < best.gap)) best = got;
        }
        if (best) out.others.push(best);
      });
      out.others.sort((a, b) => a.gap - b.gap);
      const wide = od + room;
      // 토막이 길면 어디부터가 먼 데인지 흐려진다: 잘게 나눈 줄로
      const fine = new Poly(m.line, [[0, Infinity]], wide / 8);
      const self = fine.toSelf((LOOP - 0.25) * wide, wide);
      if (self) out.self = close(self, fine, od, 2 * DEV);
      // 둘 틈보다 가까운 데들을 줄을 따라
      const near = out.near.filter((x) => x.gap < room).map((x) => x.body);
      const total = m.line.s[m.line.s.length - 1]!;
      const step = Math.max(od / 4, total / 300);
      if (near.length)
        for (let s = 0; s < total; s += step) {
          const x = own.find((q) => s < q.b) ?? own[own.length - 1]!;
          if (s + step < x.a) continue;
          const bit = new Poly(m.line, [[s, Math.min(total, s + step)]]);
          if (!near.some((b) => !this.spared(x.l, m, b).some(([a, z]) => s + step > a && s < z) && this.solid(b).nearest(bit, x.l.od / 2 + room + DEV, true))) continue;
          const last = out.bad[out.bad.length - 1];
          if (last && last[1] >= s - 1e-9) last[1] = Math.min(total, s + step);
          else out.bad.push([s, Math.min(total, s + step)]);
        }
      return out;
    });
    return { lines: done, stuck, net };
  }
  /** 이 부품을 빼고 잴 데들(줄을 따라간 길이): 거기에 붙은 끝과 클램프에서 둘 틈만큼 떨어지는 데까지 */
  private readonly known = new WeakMap<HoseLine, Map<number, [number, number][]>>();
  private spared(l: HoseLine, { line, home: homes }: Laid, body: number): [number, number][] {
    let by = this.known.get(l);
    if (!by) this.known.set(l, (by = new Map()));
    const had = by.get(body);
    if (had) return had;
    const { part } = this.all.bodies[body]!;
    const total = line.s[line.s.length - 1]!;
    const od = l.od!;
    const need = od / 2 + (l.room ?? 0) + 0.02 * od;
    const out = l.stops.flatMap((stop, i): [number, number][] => {
      if (stop.part !== part) return [];
      const home = homes[i]!;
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
  private around({ l, a: from, b: to, poly: whole }: Piece, m: Laid, on: readonly number[], close: (h: { d: number; i: number; c1: V3; c2: V3; rough?: boolean }, p: Poly, r: number, more: number) => Close): (Close & { body: number })[] {
    const { line } = m;
    const r = l.od / 2;
    const need = r + (l.room ?? 0) + DEV;
    const held = new Set(l.stops.flatMap((s) => s.part ?? []));
    /** 빠진 데를 뺀 나머지 */
    const rest = (cut: readonly (readonly [number, number])[]): [number, number][] => {
      let left: [number, number][] = [[from, to]];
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
        const p = ranges.length === 1 && ranges[0]![0] === from && ranges[0]![1] === to ? whole : new Poly(line, ranges);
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
        got = look(rest(this.spared(l, m, i)), need);
        if (!got || got.gap >= (l.room ?? 0)) {
          // 닿은 데에서 막 떨어진 자리가 아니라, 바깥 지름의 REACH배보다 먼 데의 가장 가까운 것
          const zones = l.stops.flatMap((s, k): [number, number][] => { if (s.part !== body.body.part) return []; const home = m.home[k]!; return [[home - REACH * l.od, home + REACH * l.od]]; });
          got = look(rest(zones), Math.max(best, need));
        }
      } else got = look([[from, to]], Math.max(best, need));
      if (!got) continue;
      out.push(got);
      best = Math.min(best, got.gap + r + DEV);
    }
    out.sort((a, b) => a.gap - b.gap);
    return out.filter((x, k) => k === 0 || x.gap < (l.room ?? 0));
  }
}
