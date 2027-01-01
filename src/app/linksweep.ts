/**
 * 이어 움직이는 동안 걸리는 데(621차 — 순수, DOM 없음. 워커 move.worker.ts): 이음으로 이어진 기구(linkage.ts)를 끄는 동안, 움직이는 부품끼리와 가만히 있는 부품에 처음 닿는 끄는 값 · 짝 · 자리를 짝마다 찾는다.
 *
 * - 핀이나 미끄럼을 나눠 가진 두 링크는 서로에 대해 그 축 둘레로 돌거나 그쪽으로 밀리기만 한다: 움직여 보기(movesweep.ts)의 셈 그대로 걸리는 각을 구하고, 끄는 값이 처음 그 각을 지나는 데로 옮긴다.
 *   그 축의 원기둥과 미끄러지는 면은 움직여도 제자리라 걸림이 아니고, 같은 짝의 다른 데(어깨 · 너트)는 걸림이다
 * - 이어지지 않은 짝은 한 평면에서 아무렇게나 움직인다. 걸음을 나눠 보지 않는다: 두 조각의 거리는 그동안 움직인 길보다 많이 줄 수 없으므로 떨어진 만큼씩만 건너뛴다. 길은 자세의 표(Way)에서 재는데,
 *   표는 기구의 걸음(그 사이에 다른 갈래로 건너뛰지 않는 것이 확실한 길이)마다 곡선이 자세와 TOL의 1/200까지 맞을 때까지 나눈 것이라, 빠르기가 끝없이 커지는 죽는 점 앞에서도 저절로 잘아진다
 * - 맞닿아 나란히 가는 것에서 잔걸음을 걷지 않게, 가까워지는 쪽의 빠르기와 그 바뀜으로도 건너뛴다(가장 가까운 두 점을 잇는 쪽으로 두 볼록한 조각은 그만큼 갈라져 있다)
 * - 맞닿아 미끄러지는 것 · 얕게 스치는 것 · 둥근 면은 movesweep.ts와 같다: 한쪽을 TOL만큼 줄여 닿는 때를 찾고 줄인 만큼을 되돌린다
 * - 처음부터 겹쳐 있던 짝은 따로 세고, 겹친 데와 떨어진 다른 데에 새로 닿는 것만 적는다
 * - 걸리지 않는 짝이 얼마까지 다가오는지(622차)는 걸리는 데를 다 찾은 뒤 near가 linknear.ts로 찾는다. 걸리기 앞과 걸린 뒤를 나눈다: 걸린 뒤의 자세는 막는 부품을 뺐을 때의 것이다
 * - 움직이는 평면에 수직인 면(판의 위아래)은 서로 높이가 바뀌지 않아 새로 닿지 않는다. 그 둘레는 옆면이 맡는다
 *
 * 하는 일의 양: 짝마다 두 나무에서 그동안 만날 수 있는 마디의 짝 × (움직인 길 ÷ 그때의 거리). 길이는 mm, 각은 라디안
 */
import { closestPtTri } from 'opencad-viewer3d/closest';
import { cross, normalize, scale, type V3 } from '../math';
import { findInterference } from './interference';
import { follow, type Mech, type Path, type Pose, type Shared, sharedBy } from './linkage';
import { poseMatrix } from './moveask';
import { Gap, LESS, type Near, type Still, within } from './linknear';
import { aim, comes, EXACT, G, MEET, put, type Rel, ring, rings, steps, U, Way } from './linkway';
import { between, type Flat, spot } from './movenear';
import { bites, blend, BULGE, FINE, type MotionShape, Part, type Piece, shrunk, solidOf, sweep, thinOf, TOL, TOUCH } from './movesweep';
import type { Band } from './teeth';
import { type Body, bodyOf } from './wallbody';

export interface LinkAsk {
  shapes: readonly MotionShape[];
  /** 바디마다의 링크(0은 가만히 있는 것) */
  links: readonly number[];
  /** 장면 단위 → mm */
  mm: number;
  plane: { o: V3; u: V3; v: V3; n: V3 };
  mech: Mech;
  /** 이음의 자리(mech의 site)마다의 틈(장면 단위) */
  gaps: readonly number[];
  /** 뒤쪽 끝과 앞쪽 끝. 라디안이나 장면 단위 */
  from: number;
  to: number;
  /** 맞물려 있는데 이의 둘레를 가르지 못해 보지 않을 바디의 짝(shapes의 차례) */
  skip?: readonly (readonly [number, number])[];
  /** 맞물려 있어 이의 둘레끼리는 보지 않을 바디의 짝과, 그 두 둘레(장면 단위 — 623차) */
  teeth?: readonly { a: number; b: number; bands: readonly [Band, Band] }[];
}
export interface LinkHit {
  /** 두 바디(받은 차례. a의 링크 번호가 크다) */
  a: number;
  b: number;
  /** 처음 닿는 끄는 값 */
  s: number;
  /** 그 자세에서 닿은 자리와 두 면 */
  at: V3;
  fa: number;
  fb: number;
  approx?: true;
  held?: true;
}
export interface LinkHits {
  up: LinkHit[];
  down: LinkHit[];
  tol: number;
  /** 처음부터 겹쳐 있던 짝 */
  held: [number, number][];
  /** 본 짝과 볼 짝의 수. 다 보았으면 같다 */
  seen: number;
  pairs: number;
  /** 가까워지는 데. 걸리는 데를 다 찾기 전에는 없다 */
  near?: LinkNear;
}
/** 다가오는 짝 하나. 길이와 자리는 장면 단위 */
export interface LinkGap {
  /** 두 바디(받은 차례. a의 링크 번호가 크다) */
  a: number;
  b: number;
  /** 가장 가까워지는 틈과 그 자세(걸리는 짝이면 0과 걸리는 자세) */
  d: number;
  s: number;
  /** 그 자세의 두 자리와 두 면. p가 a 쪽 */
  p: V3;
  q: V3;
  fa: number;
  fb: number;
  /** 위아래로 떨어진 면끼리의 틈 */
  over?: true;
  /** over일 때, 높이가 겹치는 면끼리는 이만큼 다가온다 */
  side?: { d: number; s: number };
  /** 처음 자리에 이미 이만큼 가까운 다른 데가 있다(거기는 더 다가오지 않는다) */
  start?: number;
  /** 넣은 틈보다 좁은 범위들(자세가 작은 쪽부터) */
  narrow: [number, number][];
  /** 여기서 걸리는 짝이다 */
  hit?: true;
  /** 식이 없는 굽은 면의 틈이면 true, 곡선으로 끝나는 평면의 가장자리면 rim */
  approx?: true | 'rim';
}
/** 한쪽으로 가는 동안의 한 토막: 걸리기 앞(past가 거짓)과 걸린 뒤 */
export interface NearPart {
  from: number;
  to: number;
  past: boolean;
  /** 이보다 멀리 지나가는 것은 찾지 않았다: 기구의 크기 ÷ WIDE나 넣은 틈 */
  reach: number;
  /** 가까운 것부터. 넣은 틈보다 좁아지는 짝은 모두, 나머지는 가장 가까운 MANY쌍까지 */
  list: LinkGap[];
  /** 처음 자리에서 이미 넣은 틈보다 가깝고 더 다가오지 않아 뺀 짝의 수 */
  always: number;
}
export interface LinkNear {
  /** 물은 틈(없으면 가장 가까운 것만 찾는다) */
  gap: number | null;
  up: NearPart[];
  down: NearPart[];
  seen: number;
  pairs: number;
  /** 셈이 너무 많아 끝까지 보지 못한 짝의 수 */
  tired: number;
}
/** 짝 하나에서 거리를 재는 횟수의 한도. 면이 아주 많은 두 부품이 나란히 붙어 가면 끝이 없다: 그치고 몇 쌍인지 말한다 */
const ENOUGH = 1.5e7;
/** 넣은 틈이 없어도 보일 가장 가까운 짝의 수 */
export const MANY = 5;
/** 움직이는 부품들이 차지하는 크기의 이만큼의 1보다 멀리 지나가는 것은 가까워지는 것이 아니다. 더 먼 것은 틈을 넣어 본다 */
const WIDE = 12;

// ───────────────────────── 처음 닿는 때 ─────────────────────────

/** 처음부터 겹쳐 있던 짝에서 새로 닿는 데를 찾을 때 둥근 면을 먼저 이만큼까지만 다가가 본다(mm) */
const ROUGH = 0.01;
/** 그런 짝 하나에서 거리를 재는 횟수의 한도. 겹친 채로 둥근 면을 온통 훑고 지나가면 끝이 없다: 그치고, 빠진 것이 있을 수 있다고 말한다(bumpCares) */
const PATIENCE = 1e6;

interface Touch {
  s: number;
  /** 줄인 만큼을 되돌린 때 */
  real: number;
  /** 가만히 둔 쪽의 좌표 */
  x: V3;
  a: Piece;
  b: Piece;
}
/** x(가만히 둔 쪽의 좌표)의 둘레에서 두 바디가 at 바로 앞에서 이미 겹쳐 있는지: 겹친 데가 옮겨 가거나 자라는 것이지 새로 닿는 것이 아니다 */
function grows(A: Part, B: Part, w: Way, tol: number, x: V3, at: number, by: number): boolean {
  // 그 자리가 by만큼 오기 바로 앞
  w.look(at);
  w.drift(at);
  const fast = Math.hypot(w.vx - w.vt * (x[1] - w.y), w.vy + w.vt * (x[0] - w.x));
  const s = Math.max(0, at - by / (fast || Infinity));
  w.look(s);
  const [p, q] = [x[0] - w.x, x[1] - w.y];
  const y: V3 = [w.c[0] + w.cos * p + w.sin * q, w.c[1] - w.sin * p + w.cos * q, x[2]];
  // 벽이 상대의 벽을 얕은 각으로 가로지르거나 둥근 것을 막 자르기 시작하면, 겹친 데의 끝은 벽보다 훨씬 빨리 옮겨 간다
  const r = Math.max(0.05, 25 * by);
  const fine = by / 8;
  const other = about(B, x, r, fine).map((v) => thinOf(v, 0));
  return about(A, y, r, fine).some((v) => {
    steps.looks += other.length;
    put(w, thinOf(v, tol), s);
    const mine = Float64Array.from(G);
    return other.some((b) => !(between(false, mine, b, 0) > 1e-6));
  });
}
/** 바디에서 이의 둘레에 든 면들: 모든 꼭짓점이 이뿌리와 이끝, 그 높이 안에 있는 것과, 이의 옆면을 덮는 평평한 윗면과 밑면 */
function teethOf({ b, P, q }: Part, { at, dir, r, z }: Band, mm: number): Uint8Array {
  const n = b.q.length;
  const [lo, hi] = [r[0] * mm, r[1] * mm];
  const slack = 1e-3 + 1e-6 * b.size;
  /** 면마다: 둘레 밖에 나온 꼭짓점이 있는지 · 높이 밖에 나온 꼭짓점이 있는지 · 둘레에 든 꼭짓점이 있는지 */
  const [off, high, on] = [new Uint8Array(n), new Uint8Array(n), new Uint8Array(n)];
  for (let t = 0; t < b.F.length; t++) for (let i = 0; i < 3; i++) {
    const v = b.I[t * 3 + i]! * 3;
    const [x, y] = [P[v]! - at[0] * mm, P[v + 1]! - at[1] * mm];
    const d = dir ? dir[0] * y - dir[1] * x : Math.hypot(x, y);
    const f = b.F[t]!;
    if (d < lo - slack || d > hi + slack) off[f] = 1;
    else if (d > lo + slack && d < hi - slack) on[f] = 1;
    if (P[v + 2]! < z[0] * mm - slack || P[v + 2]! > z[1] * mm + slack) high[f] = 1;
  }
  return Uint8Array.from(off, (out, f) => (!high[f] && (!out || (on[f] && q[f]?.kind === 'plane' && Math.hypot(q[f]!.a[0], q[f]!.a[1]) < 1e-6)) ? 1 : 0));
}
/** 두 바디에서 저마다 이의 둘레인 면들: 그것끼리는 보지 않는다 */
type Teeth = readonly [Uint8Array, Uint8Array];
/** A가 B에 처음 닿는 때(lo 뒤 · top 앞). held면 처음부터 겹쳐 있던 짝이라 겹친 데와 떨어진 데에 새로 닿는 것만 */
function first(A: Part, B: Part, w: Way, tol: number, eps: number, lo: number, top: number, held: boolean, teeth: Teeth | null = null, fine = tol * FINE): Touch | null {
  const [ta, tb] = [A.facing('front'), B.facing('front')];
  if (!ta.count || !tb.count) return null;
  let best = top;
  let out: Touch | null = null;
  const spent = held ? steps.looks + PATIENCE : Infinity;
  /** 닿은 채로 가는 동안을 지나, 다시 떨어지는 데(끝까지 떨어지지 않으면 Infinity) */
  const leaves = (a: Flat, b: Flat, from: number): number => {
    const rho = Math.hypot(a[0]! - w.c[0], a[1]! - w.c[1]);
    let by = 0.02;
    for (let s = from; ; by = Math.min(0.5, by * 1.3)) {
      s = w.near(s, by, rho, 1);
      if (!(s < best)) return Infinity;
      put(w, a, s);
      steps.looks++;
      if (between(false, G, b, 0) > 2 * eps) return s;
    }
  };
  /** 겹친 것이 속에서 저쪽 벽으로 나가는 것이 아니라, 앞을 보는 데가 밖에서 상대의 살로 들어가는 것인지 */
  const enters = (a: Piece, b: Piece, x: V3, y: V3, s: number): boolean => {
    w.look(s);
    w.drift(s);
    const v = [w.vx - w.vt * (y[1] - w.y), w.vy + w.vt * (y[0] - w.x)] as const;
    const [m, n] = [A.normal(a.f, a.n, x), B.normal(b.f, b.n, y)];
    return v[0] * (w.cos * m[0] - w.sin * m[1]) + v[1] * (w.sin * m[0] + w.cos * m[1]) > 0 && v[0] * n[0] + v[1] * n[1] < 0;
  };
  const flat = (a: Piece, b: Piece, p: Flat, q: Flat, from: number): void => {
    for (let s = from; s < best && steps.looks < spent; ) {
      const t = comes(w, p, q, s, best, 0, eps);
      if (!(t < best)) return;
      const rho = Math.hypot(p[0]! - w.c[0], p[1]! - w.c[1]);
      if (!U[3]) {
        // 처음 본 때에 이미 닿아 있다: 바로 앞에서 떨어져 있었는지
        const was = w.near(t, 8 * eps, rho, -1);
        put(w, p, was);
        const d = was < t ? between(false, G, q, 0) : 0;
        if (d > eps / 4) aim(d);
        else if (held) {
          s = leaves(p, q, t);
          continue;
        }
      }
      put(w, p, t);
      const d = between(false, G, q, 0);
      const x: V3 = [spot[0]!, spot[1]!, spot[2]!];
      const y: V3 = [spot[3]!, spot[4]!, spot[5]!];
      const [e, f] = [x[0] - w.x, x[1] - w.y];
      const back: V3 = [w.c[0] + w.cos * e + w.sin * f, w.c[1] - w.sin * e + w.cos * f, x[2]];
      // 구멍의 테두리를 자른 현과 원 사이는 면이 아니다
      const room = 3 * fine + 2 * tol;
      if (!A.on(a.f, back, room) || !B.on(b.f, y, room) || (held && (!enters(a, b, back, y, t) || grows(A, B, w, tol, y, t, Math.max(2 * eps, 8 * fine))))) {
        s = leaves(p, q, t);
        continue;
      }
      put(w, p, t);
      w.drift(t);
      const n: V3 = [U[0]!, U[1]!, U[2]!];
      const rate = -(n[0] * (w.vx - w.vt * (x[1] - w.y)) + n[1] * (w.vy + w.vt * (x[0] - w.x)));
      const own = shrunk(a, tol);
      const dA = blend(own.p, a.n, back, own.d);
      const dB = b.w ? ((o) => blend(o.p, b.n, y, o.d))(shrunk(b, 0)) : null;
      const deep = n[0] * (w.cos * dA[0] - w.sin * dA[1] - (dB?.[0] ?? 0)) + n[1] * (w.sin * dA[0] + w.cos * dA[1] - (dB?.[1] ?? 0)) + n[2] * (dA[2] - (dB?.[2] ?? 0));
      best = t;
      out = { s: t, real: rate > 1e-9 * (Math.abs(w.vt) * rho + Math.hypot(w.vx, w.vy)) ? Math.max(0, t + (d - Math.max(0, deep)) / rate) : t, x: y, a, b };
      return;
    }
  };
  const pair = (a: Piece, b: Piece, since: number): void => {
    let from = since;
    const [p, q] = [thinOf(a, tol), thinOf(b, 0)];
    if (held && from < best && steps.looks < spent) {
      // 서로 꿰뚫은 두 조각 사이에서 새로 닿는 것은 겹친 데가 자라는 것이다: 떨어질 때까지 나누지 않는다
      put(w, p, from);
      if (!(between(false, G, q, 0) > 0)) from = leaves(p, q, from);
    }
    if (!(from < best) || steps.looks > spent) return;
    const [x, y] = [a.dev > fine ? a.dev : 0, b.dev > fine ? b.dev : 0];
    if (!x && !y) return flat(a, b, p, q, from);
    // 굽은 조각은 벌어진 만큼 더 다가온다. 그래도 닿을 수 없으면 나누지 않는다
    const t = comes(w, p, q, from, best, BULGE * (a.dev + b.dev) + 1e-7, eps);
    if (!(t < best)) return;
    const kids = x >= y ? A.halves(a).map((h) => [h, b] as const) : B.halves(b).map((h) => [a, h] as const);
    const off = kids.map(([g, h]) => {
      put(w, thinOf(g, tol), t);
      return between(false, G, thinOf(h, 0), 0);
    });
    for (const i of off[0]! <= off[1]! ? [0, 1] : [1, 0]) pair(kids[i]![0], kids[i]![1], t);
  };
  const apart = (i: number, j: number): boolean => ta.box[i * 6 + 4]! > tb.box[j * 6 + 5]! - 1e-6 || tb.box[j * 6 + 4]! > ta.box[i * 6 + 5]! - 1e-6;
  const visit = (i: number, j: number, from: number): void => {
    if (!(from < best)) return;
    const [ka, kb] = [ta.kid[i * 2]!, tb.kid[j * 2]!];
    if (ka < 0 && kb < 0) {
      for (let m = ~ka; m < ta.kid[i * 2 + 1]!; m++) for (let n = ~kb; n < tb.kid[j * 2 + 1]!; n++) {
        const [a, b] = [ta.at(m), tb.at(n)];
        if (!teeth || !teeth[0][a.f] || !teeth[1][b.f]) pair(a, b, from);
      }
      return;
    }
    // 큰 쪽을 나눠, 먼저 가까워지는 것부터
    const left = kb < 0 || (ka >= 0 && ring(ta, i)[2] >= ring(tb, j)[2]);
    const next = [0, 1].flatMap((k): [number, number, number][] => {
      const [p, q] = left ? [ka + k, j] : [i, kb + k];
      const t = apart(p, q) ? Infinity : rings(w, ring(ta, p), ring(tb, q), from, best);
      return t < best ? [[p, q, t]] : [];
    });
    if (next.length > 1 && next[1]![2] < next[0]![2]) next.reverse();
    for (const [p, q, t] of next) visit(p, q, t);
  };
  if (apart(0, 0)) return null;
  const t = rings(w, ring(ta, 0), ring(tb, 0), lo, best);
  if (t < best) visit(0, 0, t);
  return out;
}
/** x에서 r 안에 드는 조각들. 둥근 면은 fine까지 다가간 것으로 */
function about(P: Part, x: V3, r: number, fine: number): Piece[] {
  const t = P.facing('front');
  const out: Piece[] = [];
  const split = (v: Piece): void => {
    const q = closestPtTri(x, ...v.p);
    if (Math.hypot(q[0] - x[0], q[1] - x[1], q[2] - x[2]) > r + BULGE * v.dev) return;
    if (v.dev <= fine) out.push(v);
    else for (const h of P.halves(v)) split(h);
  };
  const todo = [0];
  while (todo.length) {
    const i = todo.pop()!;
    if ([0, 1, 2].some((c) => t.box[i * 6 + c * 2]! > x[c]! + r || t.box[i * 6 + c * 2 + 1]! < x[c]! - r)) continue;
    const k = t.kid[i * 2]!;
    if (k >= 0) todo.push(k, k + 1);
    else for (let n = ~k; n < t.kid[i * 2 + 1]!; n++) split(t.at(n));
  }
  return out;
}

// ───────────────────────── 모두 ─────────────────────────

/** 바디를 두른 것(평면의 틀에서): 높이와 위에서 본 원 */
interface Hull {
  lo: V3;
  hi: V3;
  c: [number, number];
  r: number;
}
/** 점들을 두른 것. pad는 두 쪽으로 더할 만큼(가장 먼 데까지의 몫으로도) */
function wrap(each: (visit: (x: number, y: number, z: number) => void) => void, pad: number, share = 0): Hull | null {
  const [lo, hi]: [V3, V3] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  each((x, y, z) => {
    if (x < lo[0]) lo[0] = x;
    if (x > hi[0]) hi[0] = x;
    if (y < lo[1]) lo[1] = y;
    if (y > hi[1]) hi[1] = y;
    if (z < lo[2]) lo[2] = z;
    if (z > hi[2]) hi[2] = z;
  });
  if (!(lo[0] <= hi[0])) return null;
  const c: [number, number] = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2];
  let r = 0;
  each((x, y) => (r = Math.max(r, (x - c[0]) ** 2 + (y - c[1]) ** 2)));
  r = Math.sqrt(r);
  const by = pad + share * Math.max(r, (hi[2] - lo[2]) / 2);
  return { lo: lo.map((v) => v - by) as V3, hi: hi.map((v) => v + by) as V3, c, r: r + by };
}
function hullOf(b: Body, E: readonly [V3, V3, V3], o: V3): Hull | null {
  const [ax, ay, az] = [b.o[0] - o[0], b.o[1] - o[1], b.o[2] - o[2]];
  // 둥근 면은 화면의 꼭짓점보다 현만큼 더 나온다
  return wrap((visit) => {
    for (let i = 0; i < b.X.length; i += 3) {
      const [x, y, z] = [b.X[i]! + ax, b.X[i + 1]! + ay, b.X[i + 2]! + az];
      visit(E[0][0] * x + E[0][1] * y + E[0][2] * z, E[1][0] * x + E[1][1] * y + E[1][2] * z, E[2][0] * x + E[2][1] * y + E[2][2] * z);
    }
  }, 2 * b.sag.reduce((m, v) => Math.max(m, v), 0));
}
/** 형상을 풀기 전에 그물의 점만으로 두른 것. 팔각형으로 적은 원도 반지름의 8%밖에 덜 나오지 않는다 */
function roughOf({ positions: P, matrix: m, origin: at }: MotionShape, mm: number, E: readonly [V3, V3, V3], o: V3): Hull | null {
  const M = m ?? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  // 행렬과 틀을 한 번에: 점마다 곱셈 아홉
  const rows = E.map((e) => [0, 1, 2, 3].map((c) => (e[0] * M[c * 4]! + e[1] * M[c * 4 + 1]! + e[2] * M[c * 4 + 2]!) * mm)) as [number[], number[], number[]];
  const [a, b, c] = rows.map((q, i) => [...q.slice(0, 3), q[3]! - (E[i]![0] * o[0] + E[i]![1] * o[1] + E[i]![2] * o[2])]) as [number[], number[], number[]];
  const [ox, oy, oz] = [at?.[0] ?? 0, at?.[1] ?? 0, at?.[2] ?? 0];
  return wrap((visit) => {
    for (let i = 0; i < P.length; i += 3) {
      const [x, y, z] = [P[i]! + ox, P[i + 1]! + oy, P[i + 2]! + oz];
      visit(a[0]! * x + a[1]! * y + a[2]! * z + a[3]!, b[0]! * x + b[1]! * y + b[2]! * z + b[3]!, c[0]! * x + c[1]! * y + c[2]! * z + c[3]!);
    }
  }, 0, 0.08);
}
const layered = (p: Hull, q: Hull): boolean => p.lo[2] < q.hi[2] - 1e-6 && q.lo[2] < p.hi[2] - 1e-6;
/** 링크의 자세(장면 단위) → 바디에 곱할 행렬(열 우선 4×4) */
const matrixAt = ({ o, u, v, n }: LinkAsk['plane'], { x, y, t }: Pose): number[] => {
  const m = poseMatrix({ kind: 'turn', o, a: n }, t);
  for (let k = 0; k < 3; k++) m[12 + k] = m[12 + k]! + x * u[k]! + y * v[k]!;
  return m;
};
const times = (T: readonly number[], m: ArrayLike<number> | undefined): number[] => (m ? Array.from({ length: 16 }, (_, i) => [0, 1, 2, 3].reduce((q, k) => q + T[(i % 4) + k * 4]! * m[k + (i >> 2) * 4]!, 0)) : [...T]);

/** 걸리는 데와 틈이 함께 쓰는 것: 링크마다의 바디와 두른 것, 두 링크 사이의 길, 평면의 틀에서 본 바디 */
interface Stage {
  hulls: (Hull | null)[];
  own: number[][];
  tol: number;
  eps: number;
  /** 물은 자세 하나가 길의 단위로 얼마인지(라디안이면 1, 길이면 mm) */
  unit: number;
  ways: readonly (readonly [sign: 1 | -1, end: number])[];
  meshed: ReadonlySet<number>;
  /** 맞물린 두 바디의 이의 둘레(맞물리지 않았으면 null) */
  teethOf(a: number, b: number): Teeth | null;
  solve(k: number): { body: Body; hull: Hull } | null;
  wayOf(i: number, j: number, c: readonly [number, number], reach: number, sign: 1 | -1, end: number): Way;
  world(x: V3, j: number, s: number): V3;
  partOf(k: number): Part;
  /** 나눠 가진 이음에 대해 움직여도 제자리인 면들 */
  stillOf(k: number, shared: Shared): Still;
}
/** 거의 위아래로 떨어진 두 자리인지 */
const upright = ({ over, d, x, y }: Near): boolean => over && Math.abs(x[2] - y[2]) >= 0.7 * d;
/** 기구와 바디들을 두고, 걸리는 데와 자세마다의 겹침을 답한다 */
export class LinkSweep {
  readonly path: Path | null;
  private readonly poses = new Map<number, Pose[]>();
  constructor(private readonly ask: LinkAsk) {
    this.path = follow(ask.mech, ask.from, ask.to);
  }
  private pose(s: number): Pose[] {
    const had = this.poses.get(s);
    if (had) return had;
    const got = this.path!.at(s);
    if (this.poses.size > 20000) this.poses.clear();
    this.poses.set(s, got);
    return got;
  }
  /** s의 자세에서 겹친 짝들(간섭 검사와 같은 눈) */
  overlaps(s: number, pairs: readonly [number, number][]): [number, number][] {
    const { shapes, links, plane } = this.ask;
    if (!this.path) return [];
    const at = this.path.at(s).map((q) => matrixAt(plane, q));
    return pairs.filter(([a, b]) => {
      const met = findInterference([solidOf(shapes[a]!, 'a', times(at[links[a]!]!, shapes[a]!.matrix)), solidOf(shapes[b]!, 'b', times(at[links[b]!]!, shapes[b]!.matrix))]).pairs[0];
      return !!met && !met.snug;
    });
  }
  private stage: Stage | null = null;
  private set(path: Path): Stage {
    if (this.stage) return this.stage;
    const { shapes, links, mm, plane, mech, skip = [] } = this.ask;
    /** 맞물려 있어 보지 않는 짝 */
    const meshed = new Set(skip.flatMap(([a, b]) => [a * shapes.length + b, b * shapes.length + a]));
    const unit = mech.drive.kind === 'turn' ? 1 : mm;
    const o = scale(plane.o, mm);
    const E: [V3, V3, V3] = [plane.u, plane.v, plane.n];
    // 온 조립의 바디를 모두 풀지 않는다: 거칠게 두른 것이 만나는 바디만
    const hulls = shapes.map((s) => roughOf(s, mm, E, o));
    const solved = new Map<number, { body: Body; hull: Hull } | null>();
    const solve = (k: number): { body: Body; hull: Hull } | null => {
      let had = solved.get(k);
      if (had === undefined) {
        const body = bodyOf(shapes[k]!, mm, false);
        const hull = body && hullOf(body, E, o);
        solved.set(k, (had = body && hull ? { body, hull } : null));
      }
      return had;
    };
    const own = Array.from({ length: mech.links }, (_, i) => links.flatMap((l, k) => (l === i && hulls[k] ? [k] : [])));
    const size = hulls.reduce((m, h) => (h ? Math.max(m, h.hi[0] - h.lo[0], h.hi[1] - h.lo[1], h.hi[2] - h.lo[2]) : m), 0);
    const tol = Math.max(TOL, 2e-6 * size);
    const ways = ([[1, path.up.end], [-1, 0 - path.down.end]] as const).filter(([, end]) => end > 0);
    /** 그 짝의 두 링크 사이의 길. c는 움직이는 쪽의 기준점(mm) */
    const routes = new Map<string, Way>();
    const wayOf: Stage['wayOf'] = (i, j, c, reach, sign, end) => {
      const key = `${i}|${j}|${c.join()}|${reach}|${sign}`;
      const had = routes.get(key);
      if (had) return had;
      const of = (s: number): Rel => {
        const q = this.pose((sign * s) / unit);
        const [a, b] = [q[i]!, q[j]!];
        const [ca, sa] = [Math.cos(a.t), Math.sin(a.t)];
        const [x, y] = [ca * c[0] - sa * c[1] + (a.x - b.x) * mm, sa * c[0] + ca * c[1] + (a.y - b.y) * mm];
        const [cb, sb] = [Math.cos(b.t), Math.sin(b.t)];
        return [a.t - b.t, cb * x + sb * y, cb * y - sb * x];
      };
      const knots = path.knots.map((k) => sign * k * unit).filter((k) => k > 0 && k < end * unit).sort((p, q) => p - q);
      const made = new Way(of, [0, ...knots, end * unit], c, reach, tol * EXACT);
      routes.set(key, made);
      return made;
    };
    const world = (x: V3, j: number, s: number): V3 => {
      const q = this.pose(s)[j]!;
      const [c, k] = [Math.cos(q.t), Math.sin(q.t)];
      const [a, b] = [c * x[0] - k * x[1] + q.x * mm, k * x[0] + c * x[1] + q.y * mm];
      return [0, 1, 2].map((i) => (o[i]! + E[0][i]! * a + E[1][i]! * b + E[2][i]! * x[2]) / mm) as V3;
    };
    const parts = new Map<number, Part>();
    const partOf = (k: number): Part => parts.get(k) ?? parts.set(k, new Part(solve(k)!.body, E, o, false, tol, 0, true)).get(k)!;
    const gears = new Map<number, Teeth>();
    const mates = new Map((this.ask.teeth ?? []).flatMap(({ a, b, bands: [p, q] }) => [[a * shapes.length + b, [p, q]], [b * shapes.length + a, [q, p]]] as const));
    const teeth: Stage['teethOf'] = (a, b) => {
      const key = a * shapes.length + b;
      const two = mates.get(key);
      if (!two) return null;
      const had = gears.get(key) ?? ([teethOf(partOf(a), two[0], mm), teethOf(partOf(b), two[1], mm)] as const);
      gears.set(key, had);
      return had;
    };
    const stills = new Map<string, Still>();
    const stillOf: Stage['stillOf'] = (k, shared) => {
      const turn = shared.kind === 'turn';
      const key = `${k}|${turn ? `t${shared.at.join()}` : `s${shared.dir.join()}`}`;
      let had = stills.get(key);
      if (!had) {
        const z = turn ? plane.n : normalize(plane.u.map((c, m) => c * shared.dir[0] + plane.v[m]! * shared.dir[1]) as V3);
        const at = turn ? (o.map((c, m) => c + (plane.u[m]! * shared.at[0] + plane.v[m]! * shared.at[1]) * mm) as V3) : o;
        const one = new Part(solve(k)!.body, turn ? E : [plane.n, cross(z, plane.n), z], at, turn, tol, shared.gap * mm);
        had = { still: one.still, round: turn ? one.rounds() : new Uint8Array(one.still.length) };
        stills.set(key, had);
      }
      return had;
    };
    return (this.stage = { hulls, own, tol, eps: tol * MEET, unit, ways, meshed, teethOf: teeth, solve, wayOf, world, partOf, stillOf });
  }
  /** 짝마다 처음 걸리는 데. onPart는 짝 하나(나눠 가진 이음이 있는 것은 그 셈의 한 걸음)마다 부르고, 그때까지의 답은 부르는 쪽이 물을 때만 짓는다 */
  run(onPart?: (answer: () => LinkHits) => void): LinkHits {
    const { ask, path } = this;
    const { shapes, mm, plane, mech, gaps } = ask;
    const out: LinkHits = { up: [], down: [], tol: TOL / mm, held: [], seen: 0, pairs: 0 };
    if (!path) return out;
    const { hulls, own, tol, eps, unit, ways, meshed, teethOf: teeth, solve, wayOf, world, partOf } = this.set(path);
    const o = scale(plane.o, mm);
    const E: [V3, V3, V3] = [plane.u, plane.v, plane.n];
    const many = mech.links;
    out.tol = tol / mm;
    for (let i = 1; i < many; i++) for (let j = 0; j < i; j++) out.pairs += own[i]!.length * own[j]!.length;
    const answer = (): LinkHits => ({ ...out, up: [...out.up].sort((p, q) => p.s - q.s), down: [...out.down].sort((p, q) => q.s - p.s), held: [...out.held] });
    const step = (n: number): void => {
      out.seen += n;
      onPart?.(answer);
    };
    const list = (sign: 1 | -1): LinkHit[] => (sign > 0 ? out.up : out.down);

    for (let i = 1; i < many; i++) for (let j = 0; j < i; j++) {
      let [mine, other] = [own[i]!, own[j]!];
      if (!mine.length || !other.length) continue;
      const shared = sharedBy(mech, gaps, i, j);
      if (shared) {
        const n = mine.length * other.length;
        // 그 축 둘레로 도는(그쪽으로 밀리는) 만큼과, 그 값이 길을 따라 바뀌는 것
        const turn = shared.kind === 'turn';
        /** 높이를 나눠 가지고, 축에서 떨어진 만큼(미는 줄에서 비켜난 만큼)이 겹치는 것끼리만 */
        const meets = (p: Hull, q: Hull): boolean => {
          if (!layered(p, q)) return false;
          if (shared.kind === 'slide') return Math.abs((p.c[0] - q.c[0]) * shared.dir[1] - (p.c[1] - q.c[1]) * shared.dir[0]) <= p.r + q.r;
          const [x, y] = [shared.at[0] * mm, shared.at[1] * mm];
          return Math.abs(Math.hypot(p.c[0] - x, p.c[1] - y) - Math.hypot(q.c[0] - x, q.c[1] - y)) <= p.r + q.r;
        };
        other = other.filter((b) => mine.some((a) => meets(hulls[a]!, hulls[b]!)));
        mine = mine.filter((a) => other.some((b) => meets(hulls[a]!, hulls[b]!)));
        if (!mine.length) {
          step(n);
          continue;
        }
        const reach = mine.reduce((m, k) => Math.max(m, Math.hypot(hulls[k]!.c[0], hulls[k]!.c[1]) + hulls[k]!.r), 1);
        const rel = ways.map(([sign, end]) => ({ sign, w: wayOf(i, j, [0, 0], reach, sign, end) }));
        const row: Rel = turn ? [1, 0, 0] : [0, shared.dir[0], shared.dir[1]];
        const less: Rel = [0 - row[0], 0 - row[1], 0 - row[2]];
        const spans = rel.map((x) => x.w.span(row));
        const k = turn ? 1 : mm;
        const [lo, hi] = [Math.min(0, ...spans.map((x) => x[0])), Math.max(0, ...spans.map((x) => x[1]))];
        // 서로에 대해 가만히 있으면 새로 닿을 수 없다
        const still = 1e-7 / (turn ? reach : 1);
        if (hi - lo > still) {
          const full = (v: number): number => (turn ? Math.max(-2 * Math.PI, Math.min(2 * Math.PI, v)) : v);
          const axis = turn ? plane.o.map((c, m) => c + plane.u[m]! * shared.at[0] + plane.v[m]! * shared.at[1]) as V3 : plane.o;
          const a = turn ? plane.n : normalize(plane.u.map((c, m) => c * shared.dir[0] + plane.v[m]! * shared.dir[1]) as V3);
          const start = out.seen;
          const got = sweep({ shapes: [...mine, ...other].map((q) => shapes[q]!), moving: mine.length, mm, motion: { kind: shared.kind, o: axis, a }, from: full(lo) / k, to: full(hi) / k, give: shared.gap * mm, only: true }, (done, total) => {
            out.seen = start + Math.floor((n * done) / total);
            onPart?.(answer);
          });
          out.seen = start;
          const name = (q: number): number => (q < mine.length ? mine[q]! : other[q - mine.length]!);
          for (const [p, q] of got.held) out.held.push([name(p), name(q)]);
          const both = new Map<string, { up?: NonNullable<typeof got.up>['hits'][number]; down?: NonNullable<typeof got.up>['hits'][number] }>();
          for (const x of got.up?.hits ?? []) both.set(`${x.a}|${x.b}`, { up: x });
          for (const x of got.down?.hits ?? []) both.set(`${x.a}|${x.b}`, { ...both.get(`${x.a}|${x.b}`), down: x });
          for (const { up, down } of both.values()) for (const { sign, w } of rel) {
            const [one, two] = [name((up ?? down)!.a), name((up ?? down)!.b)];
            // 축이나 홈을 나눠 가진 채 맞물렸다는 짝: 이 셈은 이의 둘레를 가르지 않으므로 통째로 뺀다
            if (meshed.has(one * shapes.length + two) || teeth(one, two)) continue;
            // 처음부터 맞닿은 것은 그쪽으로 조금이라도 가야 걸린다
            const s1 = up ? w.past(row, up.s * k + still) : null;
            const s2 = down ? w.past(less, down.s * k + still) : null;
            const hit = s1 !== null && (s2 === null || s1 <= s2) ? up! : s2 !== null ? down! : null;
            if (!hit) continue;
            const go = hit === up ? s1! : s2!;
            const s = (sign * go) / unit;
            const at = hit.at.map((c, m) => c * mm - o[m]!) as V3;
            const x = E.map((e) => e[0] * at[0] + e[1] * at[1] + e[2] * at[2]) as V3;
            // 겹친 데가 자라거나 옮겨 가는 것인지는 줄인 조각이 정말 닿은 자세에서 본다(623차): 스치듯 닿으면 되돌린 자세는 몇 도씩 앞이라 그 자리가 아직 비어 보인다
            const met = hit.held ? (hit === up ? w.past(row, (hit.raw ?? hit.s) * k + still) : w.past(less, (hit.raw ?? hit.s) * k + still)) : null;
            if (hit.held && (grows(partOf(name(hit.a)), partOf(name(hit.b)), w, tol / 1000, x, go, 2 * tol) || (met !== null && met > go && grows(partOf(name(hit.a)), partOf(name(hit.b)), w, tol / 1000, x, met, 2 * tol)))) continue;
            list(sign).push({ a: name(hit.a), b: name(hit.b), s, at: world(x, j, s), fa: hit.fa, fb: hit.fb, ...(hit.approx ? { approx: true } : {}), ...(hit.held ? { held: true } : {}) });
          }
        }
        step(n);
        continue;
      }
      for (const a of mine) {
        const H = hulls[a]!;
        const rel = ways.map(([sign, end]) => ({ sign, w: wayOf(i, j, H.c, H.r, sign, end) }));
        for (const b of other) {
          const K = hulls[b]!;
          step(1);
          if (!layered(H, K) || meshed.has(a * shapes.length + b)) continue;
          const near = rel.map(({ sign, w }) => ({ sign, w, from: rings(w, [...H.c, H.r], [...K.c, K.r], 0, w.end * (1 + 1e-12)) })).filter((x) => x.from < Infinity);
          if (!near.length) continue;
          const [p, q] = [solve(a)?.hull, solve(b)?.hull];
          if (!p || !q || !layered(p, q)) continue;
          const mesh = teeth(a, b);
          const close = !mesh && [0, 1, 2].every((c) => p.lo[c]! <= q.hi[c]! + TOUCH && p.hi[c]! >= q.lo[c]! - TOUCH);
          const met = close ? findInterference([solidOf(shapes[a]!, 'a'), solidOf(shapes[b]!, 'b')]).pairs[0] : undefined;
          const [A, B] = [partOf(a), partOf(b)];
          // 맞물린 이는 모형에서 조금 겹쳐 있기도 하다: 그 둘레를 뺀 나머지가 처음부터 닿아 있는지만
          const inside = mesh ? !!first(A, B, near[0]!.w, tol, eps, 0, near[0]!.w.near(0, tol / 10, H.r, 1), false, mesh) : !!met && bites(A, B, tol);
          const held = inside && !met?.snug;
          if (held) out.held.push([a, b]);
          for (const { sign, w, from } of near) {
            const end = w.end;
            // 끝에서 TOL보다 얕게 겹친 것은 닿은 것으로 치지 않는다
            let c: Touch | null = null;
            if (!inside) {
              const hit = first(A, B, w, tol, eps, from, end, false, mesh);
              // 찾은 때 바로 앞만 덜 줄여 다시 본다
              c = hit && (first(A, B, w, tol / 10, eps, Math.max(0, hit.real - 2 * (hit.s - hit.real)), hit.s * (1 + 1e-12) + 1e-15, false, mesh) ?? hit);
            }
            // 겹친 채로 가는 짝은 둥근 면을 지나온 데마다 나누게 되므로 거칠게 먼저 보고, 그 둘레만 잘게 본다(비스듬히 스치면 ROUGH보다 훨씬 늦게 나온다). 거기에 없으면 겹친 데가 자란 것이다
            for (let at = from, i = 0; inside && !c && at < end && i < 5; i++) {
              const hit = first(A, B, w, tol, eps, at, end, true, mesh, ROUGH);
              if (!hit) break;
              c = first(A, B, w, tol / 10, eps, w.near(hit.s, 100 * ROUGH, H.r, -1), w.near(hit.s, 5 * ROUGH, H.r, 1), true, mesh);
              at = w.near(hit.s, 5 * ROUGH, H.r, 1);
            }
            if (!c) continue;
            const s = Math.min(end, c.real);
            if (inside && w.near(0, 20 * tol, H.r, 1) > s) continue;
            list(sign).push({ a, b, s: (sign * s) / unit, at: world(c.x, j, (sign * s) / unit), fa: c.a.f, fb: c.b.f, ...(A.free[c.a.f] || B.free[c.b.f] ? { approx: true } : {}), ...(held ? { held: true } : {}) });
          }
        }
      }
    }
    out.seen = out.pairs;
    return answer();
  }
  /**
   * 걸리지 않는 짝이 얼마까지 다가오는지(run의 답을 받아). gap(장면 단위)을 넣으면 그보다 좁아지는 짝을 모두, 넣지 않으면 가장 가까운 것만.
   * 처음부터 겹쳐 있던 짝과 맞물린 짝은 보지 않는다. 가까울 만한 짝부터 보고, 더 가까워질 수 없는 짝은 두른 것만으로 버린다.
   * 짝 하나마다 쉬어 간다(그때까지의 답을 짓는 함수를 낸다): 그사이 워커가 자세의 겹침을 답하고, 틈이 바뀌면 그만둔다
   */
  *seek(hits: LinkHits, gap: number | null): Generator<() => LinkNear, LinkNear> {
    const { ask, path } = this;
    const { shapes, mm, mech, gaps } = ask;
    const out: LinkNear = { gap, up: [], down: [], seen: 0, pairs: 0, tired: 0 };
    if (!path) return out;
    const { hulls, own, tol, unit, ways, meshed, teethOf: teeth, solve, wayOf, world, partOf, stillOf } = this.set(path);
    /** 그친 셈들 */
    const spent = new Set<Gap>();
    const tire = (g: Gap): void => {
      if (g.tired) spent.add(g);
      out.tired = spent.size;
    };
    const name = (a: number, b: number): number => a * shapes.length + b;
    const held = new Set(hits.held.flatMap(([a, b]) => [name(a, b), name(b, a)]));
    const pairs: { a: number; b: number; i: number; j: number }[] = [];
    for (let i = 1; i < mech.links; i++) for (let j = 0; j < i; j++) for (const a of own[i]!) for (const b of own[j]!) if (!held.has(name(a, b)) && !meshed.has(name(a, b))) pairs.push({ a, b, i, j });
    const want = gap === null ? 0 : gap * mm;
    // 기구의 크기: 움직이는 바디들이 조립된 자리에서 차지하는 것(온 조립이 아니라)
    const box = own.slice(1).flat().reduce(([a, b, c, d], k) => { const { lo, hi } = hulls[k]!; return [Math.min(a, lo[0]), Math.max(b, hi[0]), Math.min(c, lo[1]), Math.max(d, hi[1])] as const; }, [Infinity, -Infinity, Infinity, -Infinity] as readonly [number, number, number, number]);
    const size = Math.max(1, box[1] - box[0], box[3] - box[2]);
    const stages = ways.flatMap(([sign, end]) => {
      const list = (sign > 0 ? hits.up : hits.down).filter((x) => !x.held);
      const stop = list.length ? Math.min(end, Math.abs(list[0]!.s)) : end;
      // 처음부터 맞닿아 걸리는 쪽에는 걸리기 앞이 없다
      return [[0, stop], [stop, end]].filter(([p, q]) => q! - p! > 1e-9 * end).map(([from, to]) => ({ sign, end, from: from!, to: to!, past: from! > 0 || to! > stop, hit: new Map(list.map((x) => [name(x.a, x.b), x])) }));
    });
    out.pairs = pairs.length * stages.length;
    for (const { sign, end, from, to, past, hit } of stages) {
      const part: NearPart = { from: sign * from, to: sign * to, past, reach: 0, list: [], always: 0 };
      (sign > 0 ? out.up : out.down).push(part);
      /** 줄 하나: 틈(mm)과 그 셈, 찾은 자리(걸리는 짝이면 없다) */
      interface Row { a: number; b: number; j: number; d: number; g: Gap | null; got: Near | null; side: Near | null; gap: LinkGap | null }
      const rows: Row[] = [];
      const order = (): void => {
        rows.sort((p, q) => p.d - q.d);
      };
      /** 더 가까운 것이 나와 줄에 들지 않게 된 것은 버린다 */
      const trim = (): void => {
        order();
        while (rows.length > MANY && rows[rows.length - 1]!.d >= want) rows.pop();
      };
      const gapOf = ({ a, b, j, g, got, side, gap }: Row): LinkGap => {
        if (gap || !g || !got) return gap!;
        const [A, B] = [partOf(a), partOf(b)];
        const s = (sign * got.s) / unit;
        const approx: LinkGap['approx'] = A.free[got.a.f] || B.free[got.b.f] ? true : A.vague(got.a.f, this.undo(g.w, got)) || B.vague(got.b.f, got.y) ? 'rim' : undefined;
        return { a, b, d: got.d > tol ? got.d / mm : 0, s, p: world(got.x, j, s), q: world(got.y, j, s), fa: got.a.f, fb: got.b.f, narrow: [], ...(upright(got) ? { over: true } : {}), ...(side ? { side: { d: side.d / mm, s: (sign * side.s) / unit } } : {}), ...(approx ? { approx } : {}) };
      };
      const tell = (): LinkNear => {
        order();
        part.list = rows.map(gapOf);
        return { ...out, up: out.up.map((x) => ({ ...x, list: [...x.list] })), down: out.down.map((x) => ({ ...x, list: [...x.list] })) };
      };
      // 몇 자세에서 두른 것끼리의 거리로 줄 세운다
      const lined = pairs.map((x) => {
        const [H, K] = [hulls[x.a]!, hulls[x.b]!];
        const w = wayOf(x.i, x.j, H.c, H.r, sign, end);
        const h = Math.max(0, H.lo[2] - K.hi[2], K.lo[2] - H.hi[2]);
        let m = Infinity;
        for (let k = 0; k <= 8; k++) {
          w.look((from + (k * (to - from)) / 8) * unit);
          m = Math.min(m, Math.hypot(w.x - K.c[0], w.y - K.c[1]));
        }
        return { ...x, w, h, far: Math.hypot(Math.max(0, m - H.r - K.r), h) };
      }).sort((p, q) => p.far - q.far);
      const most = Math.max(want, size / WIDE);
      part.reach = most / mm;
      /** 걸리는 짝의 줄 */
      const met: Row[] = [];
      let todo: (typeof lined[number] & { g?: Gap })[] = lined;
      // 가까운 데부터 찾고, 줄이 모자라면 넓혀 간다: 처음부터 먼 데까지 보면 다가오지 않는 짝마다 모든 조각을 재게 된다
      for (const wide of [Math.max(want, size / 80), most]) {
        const later: typeof todo = [];
        for (const x of todo) {
          const { a, b, i, j, w, h } = x;
          if (todo === lined) out.seen++;
          yield tell;
          /** 이보다 먼 것은 적을 줄이 아니다 */
          const kth = rows.length < MANY ? Infinity : rows[MANY - 1]!.d;
          const limit = Math.min(wide, Math.max(want, kth));
          const [H, K] = [hulls[a]!, hulls[b]!];
          if (within(w, [...H.c, H.r], [...K.c, K.r], h, from * unit, to * unit, limit) === Infinity) {
            if (limit < kth) later.push(x);
            continue;
          }
          const [p, q] = [solve(a), solve(b)];
          if (!p || !q) continue;
          const shared = x.g ? null : sharedBy(mech, gaps, i, j);
          const g = (x.g ??= new Gap(partOf(a), partOf(b), w, tol, H.r, from * unit, to * unit, shared && [stillOf(a, shared), stillOf(b, shared)], teeth(a, b)));
          const bump = hit.get(name(a, b));
          const at = bump && Math.abs(bump.s);
          if (bump && at! >= from && at! <= to * (1 + 1e-12)) {
            // 걸리는 짝: 틈은 0이고, 넣은 틈보다 좁아지는 것이 언제부터인지만 말한다
            if (!want) continue;
            const l = g.rest(ENOUGH).narrow(want, (s) => s > at! * unit && this.overlaps((sign * s) / unit, [[a, b]]).length > 0);
            if (!l.some(([x, y]) => x <= at! * unit * (1 + 1e-9) + 1e-9 && y >= at! * unit * (1 - 1e-9) - 1e-9)) l.push([at! * unit, at! * unit]);
            tire(g);
            met.push({ a, b, j, d: 0, g: null, got: null, side: null, gap: { a, b, d: 0, s: bump.s, p: bump.at, q: bump.at, fa: bump.fa, fb: bump.fb, narrow: this.signed(l, sign, unit), hit: true, ...(bump.approx ? { approx: true } : {}) } });
            continue;
          }
          const got = g.rest(ENOUGH).least(limit);
          tire(g);
          if (!got) {
            if (limit < kth) later.push(x);
            if (want && todo === lined && g.begin(want) !== null) part.always++;
            continue;
          }
          rows.push({ a, b, j, d: got.d, g, got, side: null, gap: null });
          trim();
        }
        if (rows.length >= MANY || !later.length || wide === most) break;
        todo = later;
      }
      // 적을 줄만 끝까지 다듬는다
      for (const x of [...rows]) {
        const { g, got } = x;
        if (!g || !got) continue;
        yield tell;
        g.rest(ENOUGH);
        x.got = g.least(Infinity, { near: got })!;
        x.d = x.got.d > tol ? x.got.d : 0;
        const beside = upright(got) ? g.least(Math.max(want, rows[rows.length - 1]!.d, 4 * got.d), { side: true }) : null;
        x.side = beside && g.least(Infinity, { near: beside, side: true });
        // 이어진 짝에서만 나온다. 포개져 미끄러지는 판(위아래)은 말할 것이 아니다
        const start = g.begin(x.d + LESS, true);
        x.gap = { ...gapOf(x), ...(start === null ? {} : { start: start / mm }), ...(x.d < want ? { narrow: this.signed(g.narrow(want), sign, unit) } : {}) };
        tire(g);
      }
      order();
      part.list = [...met, ...rows].map(gapOf);
    }
    out.seen = out.pairs;
    return out;
  }
  /** 쉬지 않고 끝까지 */
  near(hits: LinkHits, gap: number | null): LinkNear {
    const it = this.seek(hits, gap);
    for (;;) {
      const r = it.next();
      if (r.done) return r.value;
    }
  }
  /** 길의 값을 물은 자세로: 작은 쪽부터 */
  private signed(l: readonly (readonly [number, number])[], sign: 1 | -1, unit: number): [number, number][] {
    const out = l.map(([p, q]): [number, number] => (sign > 0 ? [p / unit, q / unit] : [0 - q / unit, 0 - p / unit]));
    return sign > 0 ? out : out.reverse();
  }
  /** 움직이는 쪽의 자리를 제 좌표로 되돌린다 */
  private undo(w: Way, { x, s }: Near): V3 {
    w.look(s);
    const [p, q] = [x[0] - w.x, x[1] - w.y];
    return [w.c[0] + w.cos * p + w.sin * q, w.c[1] - w.sin * p + w.cos * q, x[2]];
  }
}
