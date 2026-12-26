/**
 * 부품의 두께(596차 — 순수, DOM 없음. 워커 mold.worker.ts): 겉의 자리마다 두께를 재어 가장 얇은 데와 두꺼운 데, 사용자가 넣은 한계를 벗어난 자리를 찾는다.
 *
 * 재는 법은 둘이고 귀와 리브에서 답이 다르다.
 * - ray: 면에 수직으로 들어가 맞은편으로 나올 때까지의 길이
 * - ball: 그 자리에 안쪽으로 닿는 공의 지름. 얇은 데는 맞은편 면에 닿을 때까지 키운 공, 두꺼운 데는 어느 면에도 걸리지 않는 가장 큰 공이다(판의 좁은 옆면이 두껍다고 나오지 않는다)
 * 맞은편은 두 면이 60° 안쪽으로 모이는 것만이다(OPPOSED): 그보다 벌어진 모서리는 다가갈수록 0이 되지만 얇은 벽이 아니다.
 *
 * 얇은 데를 놓치지 않게, 점을 촘촘히 찍는 데 기대지 않는다: 칸(삼각형을 나눈 조각)마다 맞은편 삼각형까지의 거리를 재어 한계보다 가까운 것이 있을 때만 더 나눠 보고, 가장 가까운 두 점에서 꼭 잰다.
 * 하는 일의 양: 칸마다 나무를 한두 번 내려간다(삼각형 수 × 깊이). 한계에 걸린 칸만 한계만 한 크기까지 나눈다. 길이는 mm, 좌표는 바디의 o에서 잰 것
 */
import { closestPtTri } from 'opencad-viewer3d/closest';
import { addScaled, cross, dist, dot, len, scale, sub, type V3 } from '../math';
import { clusters } from '../meshskin';
import { offQuadric } from '../quadric';
import { around, at, type Body, corners3, deep, type Facet, halves, isFlat, type L3, leastWay, lies, longest, middle, mix, normalAt, NUDGE, onFace, openView, type Paint, painted, planeGap, poly, shoot, weights, WHOLE, type Wood } from './wallbody';

export interface WallAsk {
  by: 'ball' | 'ray';
  /** 이보다 얇으면 · 두꺼우면(mm). null이면 가리지 않는다 */
  thin: number | null;
  thick: number | null;
}
/** 잰 자리 하나 */
export interface Spot {
  /** 두께(mm) */
  d: number;
  /** 겉의 자리와 맞은편 */
  p: V3;
  q: V3;
  /** 두 자리의 면 번호 */
  f: number;
  g: number;
  /** 가리지 않고 보이는 쪽(그 자리에서 눈으로) */
  look: V3;
  /** 두 면이 만나는 날이라 끝에서 0이 된다 */
  sharp?: true;
  /** 한계를 벗어난 자리의 넓이(mm²)와 닿은 면들 */
  area?: number;
  faces?: number[];
}
export interface WallResult {
  thinnest: Spot | null;
  thickest: Spot | null;
  thin: Spot[];
  thick: Spot[];
  paint: Paint;
  /** 잰 자리의 수 */
  count: number;
}

/** 맞은편으로 볼 두 바깥 법선의 곱: 안쪽 각 약 59°까지(60° 나사산은 아니다) */
const OPPOSED = -0.515;
// ───────────────────────── 한 자리 ─────────────────────────

interface Touch {
  d: number;
  y: V3;
  t: number;
  /** 곡면의 테두리에 닿았는지 */
  rim: boolean;
  /** 식으로 고쳤으면 닿은 자리의 바깥 법선 */
  m?: V3;
}
/** x에서 안쪽(−n)으로 닿는 공이 삼각형 u에 처음 닿는 지름과 자리. x가 그 삼각형의 바깥쪽이면 null. 지름은 |y − x|² ÷ 깊이라 삼각형 안의 한 점이나 변에서 가장 작다 */
function touch(b: Body, x: V3, n: V3, u: number, best: number): Touch | null {
  const { X, I, N } = b;
  const m0 = N[u * 3]!;
  const m1 = N[u * 3 + 1]!;
  const m2 = N[u * 3 + 2]!;
  const v0 = I[u * 3]! * 3;
  const s = m0 * (X[v0]! - x[0]) + m1 * (X[v0 + 1]! - x[1]) + m2 * (X[v0 + 2]! - x[2]);
  if (!(s > 0)) return null;
  const d = (2 * s) / (1 - (m0 * n[0] + m1 * n[1] + m2 * n[2]));
  if (!(d < best)) return null;
  const r = d / 2;
  const y0 = x[0] + r * (m0 - n[0]);
  const y1 = x[1] + r * (m1 - n[1]);
  const y2 = x[2] + r * (m2 - n[2]);
  let within = true;
  for (let i = 0; within && i < 3; i++) {
    const p = I[u * 3 + i]! * 3;
    const q = I[u * 3 + ((i + 1) % 3)]! * 3;
    const e0 = X[q]! - X[p]!;
    const e1 = X[q + 1]! - X[p + 1]!;
    const e2 = X[q + 2]! - X[p + 2]!;
    const w0 = y0 - X[p]!;
    const w1 = y1 - X[p + 1]!;
    const w2 = y2 - X[p + 2]!;
    within = (e1 * w2 - e2 * w1) * m0 + (e2 * w0 - e0 * w2) * m1 + (e0 * w1 - e1 * w0) * m2 >= 0;
  }
  if (within) return { d, y: [y0, y1, y2], t: u, rim: false };
  let out: Touch | null = null;
  for (let i = 0; i < 3; i++) {
    const p = I[u * 3 + i]! * 3;
    const q = I[u * 3 + ((i + 1) % 3)]! * 3;
    const a0 = X[p]! - x[0];
    const a1 = X[p + 1]! - x[1];
    const a2 = X[p + 2]! - x[2];
    const e0 = X[q]! - X[p]!;
    const e1 = X[q + 1]! - X[p + 1]!;
    const e2 = X[q + 2]! - X[p + 2]!;
    const A = a0 * a0 + a1 * a1 + a2 * a2;
    const B = a0 * e0 + a1 * e1 + a2 * e2;
    const C = e0 * e0 + e1 * e1 + e2 * e2;
    const H = -(a0 * n[0] + a1 * n[1] + a2 * n[2]);
    const G = -(e0 * n[0] + e1 * n[1] + e2 * n[2]);
    if (!(C > 0)) continue;
    // |a + k·e|² ÷ (H + G·k)의 바닥: CG·k² + 2CH·k + 2BH − GA = 0에서 깊이가 양수인 쪽
    const root = Math.sqrt(Math.max(0, C * C * H * H - C * G * (2 * B * H - G * A)));
    const k0 = C * H > 0 ? (G * A - 2 * B * H) / (C * H + root) : G ? (root - C * H) / (C * G) : 1;
    const k = Math.min(1, Math.max(0, k0));
    const h = H + G * k;
    if (!(h > 0)) continue;
    const g = (A + 2 * B * k + C * k * k) / h;
    if (g < best) {
      best = g;
      const bit = k === 0 ? 8 << i : k === 1 ? 8 << ((i + 1) % 3) : 1 << i;
      out = { d: g, y: [x[0] + a0 + e0 * k, x[1] + a1 + e1 * k, x[2] + a2 + e2 * k], t: u, rim: (b.rim[u]! & bit) > 0 };
    }
  }
  return out;
}

const BALL = deep();
/** 구는 중심에서, 그 밖은 축에서 c까지 */
const offAxis = (q: NonNullable<Body['q'][number]>, c: V3): number => {
  const w = sub(c, q.o);
  return len(q.kind === 'sphere' ? w : addScaled(w, q.a, -dot(w, q.a)));
};
/**
 * x에 닿는 공이 처음 닿는 것(best보다 작을 때만). skip이 참인 삼각형과 own 곡면은 보지 않고, ok가 거짓인 닿음은 버린다.
 * 식이 있는 면은 곡면마다 한 번만 식으로 푼다: 풀리면 그 곡면의 답은 그것이고(공 · 원기둥 안에서는 모든 삼각형이 함께 닿아, 하나씩 보면 삼각형 수만큼 든다), 풀리지 않으면 테두리에 닿은 것만 남는다.
 * enough보다 작은 것을 하나 찾으면 바로 끝낸다(597차 — 한계보다 작은지만 물을 때)
 */
function ball(b: Body, x: V3, n: V3, best: number, skip: (t: number) => boolean, own: number, ok?: (h: Touch) => boolean, enough = 0): Touch | null {
  let out: Touch | null = null;
  // 식의 면은 삼각형보다 가까울 수 있다
  const loose = 4 * b.rough;
  const tiny = 1e-6 * b.size;
  const solved: number[] = [own];
  const edges: number[] = [];
  const met: number[] = [];
  const [x0, x1, x2] = x;
  const [n0, n1, n2] = n;
  /** 삼각형 하나를 본다. 더 볼 것이 없으면 참 */
  const visit = (t: number): boolean => {
    const f = b.F[t]!;
    if (solved.includes(b.same[f]!) || (!b.rim[t] && edges.includes(b.same[f]!))) return false;
    const q = b.q[f];
    // 606차: x가 평면의 바깥쪽이거나 볼록하게 빈 면의 속이면 그 곡면의 어느 삼각형도 x의 살 쪽에 있지 않다. 처음 만날 때 한 번만 본다(하나씩 물으면, 안팎이 엇갈린 껍질에서 자리마다 삼각형 수백 개를 물었다)
    if (q && (q.kind === 'plane' || (q.kind !== 'torus' && b.out[f]! < 0)) && !met.includes(b.same[f]!)) {
      met.push(b.same[f]!);
      if (offQuadric(q, x).d * b.out[f]! > 4 * b.sag[f]! + 1e-6 * b.size) {
        solved.push(b.same[f]!);
        return false;
      }
    }
    if (skip(t)) return false;
    // 굽은 테두리를 자른 현과 곡선 사이의 자리는 재료 밖이다(두꺼운 데를 볼 때만)
    if (!ok && q && b.sag[f]! > 0 && offQuadric(q, x).d * b.out[f]! >= 0 && dist(closestPtTri(x, at(b, t, 0), at(b, t, 1), at(b, t, 2)), x) <= 2 * b.sag[f]!) {
      out = { d: 0, y: x, t, rim: true };
      return true;
    }
    let h = touch(b, x, n, t, best + (q ? 4 * b.sag[f]! : 0));
    if (!h) return false;
    if (q) {
      const e = edges.includes(b.same[f]!) ? null : exact(b, x, n, h, 'ball');
      if (e && !(ok && dot(e.m!, n) > OPPOSED)) {
        if (e.d < best && ok && !ok(e)) {
          // 밖을 건너 닿은 평면 · 구 · 원기둥 · 원뿔: x에 접한 채 커지는 공이 처음 닿는 크기와 자리는 하나뿐이라(공의 가운데가 그 축이나 중심에 놓인 때만 빼고) 그 곡면의 다른 삼각형도 같은 답이다.
          // 606차 앞에는 평면과 구멍의 벽만 그렇게 봐, 다른 면에 가린 큰 구의 삼각형마다 다시 물었다
          if (q.kind === 'plane' || (q.kind !== 'torus' && (b.out[f]! < 0 || offAxis(q, addScaled(x, n, -e.d / 2)) > 1e-6 * b.size))) solved.push(b.same[f]!);
          return false;
        }
        solved.push(b.same[f]!);
        h = e.d < best ? e : null;
      } else {
        if (!edges.includes(b.same[f]!)) edges.push(b.same[f]!);
        if (!h.rim) h = null;
      }
    }
    if (h && h.d < best && (!ok || ok(h))) {
      out = h;
      best = h.d;
      return best <= enough;
    }
    return false;
  };
  const wood = b.all;
  const { box, node, order, only, rimmed, slab, slabOf, lean } = wood;
  // 597차: 삼각형이 많은 평면 가운데 더 작은 공이 닿을 수 없는 것은 처음부터 뺀다. 꼭 같은 크기로 닿는 것(판의 맞은편)은 닿는 자리의 삼각형만 본다
  let far = b.boards.length > 0;
  for (const B of b.boards) {
    if (B.g === own) continue;
    const { a, o } = b.q[B.g]!;
    const mn = a[0] * n0 + a[1] * n1 + a[2] * n2;
    const s = (o[0] - x0) * a[0] + (o[1] - x1) * a[1] + (o[2] - x2) * a[2];
    const m = 2 * B.dev + 1e-8 * b.size;
    const r = s / (1 - mn);
    if (s < -m || (ok && mn > OPPOSED + 1e-6) || !((2 * (s - m)) / (1 - mn) < best)) solved.push(B.g);
    else if (s > m && best - 2 * r <= 1e-9 * best && !around(B, [x0 + r * (a[0] - n0), x1 + r * (a[1] - n1), x2 + r * (a[2] - n2)], tiny + 2 * Math.sqrt((m * best) / (1 - mn)), (t) => touch(b, x, n, t, best) !== null)) solved.push(B.g);
    else far = false;
  }
  // 상자 안의 점에 닿는 공의 지름은 (가장 가까운 거리)² ÷ (가장 깊은 깊이)보다 작지 않다
  const least = (i: number): number => {
    const v = reach(box, i);
    // 큰 평면을 모두 뺐으면 그 삼각형을 뺀 상자로도 본다(차례는 온 상자로 정해 앞서와 같은 것을 먼저 본다)
    return far && v < Infinity && reach(lean, i) === Infinity ? Infinity : v;
  };
  const reach = (box: Float32Array, i: number): number => {
    const o = i * 6;
    const a0 = box[o]! - x0;
    const a1 = box[o + 1]! - x1;
    const a2 = box[o + 2]! - x2;
    const c0 = box[o + 3]! - x0;
    const c1 = box[o + 4]! - x1;
    const c2 = box[o + 5]! - x2;
    const deep = (n0 > 0 ? -a0 * n0 : -c0 * n0) + (n1 > 0 ? -a1 * n1 : -c1 * n1) + (n2 > 0 ? -a2 * n2 : -c2 * n2);
    if (!(deep > 0)) return Infinity;
    const d0 = a0 > 0 ? a0 : c0 < 0 ? c0 : 0;
    const d1 = a1 > 0 ? a1 : c1 < 0 ? c1 : 0;
    const d2 = a2 > 0 ? a2 : c2 < 0 ? c2 : 0;
    const off = d0 * d0 + d1 * d1 + d2 * d2;
    // 597차: 지금까지 가장 작은 공(가운데 x − n·r)에 닿지 않는 상자에는 더 작은 답이 없다. x 바로 곁은 테두리의 현을 보러 든다
    const r = (best + loose) / 2;
    const e0 = Math.max(0, a0 + n0 * r, -c0 - n0 * r);
    const e1 = Math.max(0, a1 + n1 * r, -c1 - n1 * r);
    const e2 = Math.max(0, a2 + n2 * r, -c2 - n2 * r);
    if (e0 * e0 + e1 * e1 + e2 * e2 > (r + tiny) * (r + tiny) && off > loose * loose) return Infinity;
    return (off * (1 - 1e-6)) / deep;
  };
  const { i: todo, s: near } = BALL;
  let top = 0;
  todo[0] = 0;
  near[0] = least(0);
  while (top >= 0) {
    const g = near[top]!;
    const i = todo[top--]!;
    if (!(g < best + loose)) continue;
    const whole = only[i]!;
    if (ok && leastWay(wood, i, n) > OPPOSED) continue;
    if (whole >= 0) {
      if (solved.includes(whole) || (!rimmed[i] && edges.includes(whole))) continue;
      const k = slabOf[i]!;
      if (k >= 0) {
        // 한 평면의 삼각형뿐이면 지금까지 가장 작은 공이 그 평면을 자른 원만 본다
        const { a, o } = b.q[whole]!;
        const r = best / 2;
        const [c0, c1, c2] = [x0 - n0 * r, x1 - n1 * r, x2 - n2 * r];
        const m = 2 * slab[k + 5]!;
        const h = Math.max(0, Math.abs((c0 - o[0]) * a[0] + (c1 - o[1]) * a[1] + (c2 - o[2]) * a[2]) - m);
        if (h > r + m) continue;
        const round = Math.sqrt((r + m) * (r + m) - h * h) + tiny;
        const w = c0 * slab[k]! + c1 * slab[k + 1]! + c2 * slab[k + 2]!;
        if (w < slab[k + 3]! - round || w > slab[k + 4]! + round) continue;
      }
    }
    const a = node[i * 2]!;
    const count = node[i * 2 + 1]!;
    if (count) {
      for (let j = a; j < a + count; j++) {
        if (visit(order[j]!)) return out;
      }
    } else if (a !== 0xffffffff) {
      const p = only[a]! >= 0 && solved.includes(only[a]!) ? Infinity : least(a);
      const q = only[a + 1]! >= 0 && solved.includes(only[a + 1]!) ? Infinity : least(a + 1);
      const most = best + loose;
      if (p < q) {
        if (q < most) {
          todo[++top] = a + 1;
          near[top] = q;
        }
        todo[++top] = a;
        near[top] = p;
      } else {
        if (p < most) {
          todo[++top] = a;
          near[top] = p;
        }
        todo[++top] = a + 1;
        near[top] = q;
      }
    }
  }
  return out;
}

/** 닿은 자리를 그 면의 식으로 고친다. 고친 자리가 면을 벗어나면(식의 면에는 닿지 않는다) null */
function exact(b: Body, x: V3, n: V3, h: Touch, by: 'ball' | 'ray'): Touch | null {
  const g = b.F[h.t]!;
  const q = b.q[g]!;
  const side = b.out[g]!;
  let r = by === 'ball' ? h.d / 2 : h.d;
  let y = h.y;
  let m = n;
  for (let i = 0; i < 16; i++) {
    const c = addScaled(x, n, -r);
    const o = offQuadric(q, c);
    const lean = -side * dot(o.n, n);
    m = scale(o.n, side);
    // 공: 가운데에서 면까지의 거리가 반지름과 같게. 빛: 면 위의 점
    const step = by === 'ball' ? (-o.d * side - r) / (1 + lean) : (-o.d * side) / lean;
    if (!Number.isFinite(step)) return null;
    r += step;
    y = by === 'ball' ? addScaled(addScaled(x, n, -r), o.n, r * side) : addScaled(x, n, -r);
    if (Math.abs(step) < 1e-11 * b.size) break;
    if (i === 15 && Math.abs(step) > 1e-6 * b.size) return null;
  }
  const d = by === 'ball' ? 2 * r : r;
  // 원뿔의 꼭짓점 너머에는 면이 없다
  if (q.kind === 'cone' && q.r1 + dot(sub(y, q.o), q.a) * Math.tan(q.r2) < 0) return null;
  // x가 그 식의 면 위에 있으면(매끈하게 이어진 곁의 면) 제자리가 답으로 나온다
  if (by === 'ball' && !(dist(y, x) > 0.2 * d)) return null;
  return d > 0 && lies(b, y, 3 * b.sag[g]! + 1e-6 * b.size, b.same[g]!) ? { d, y, t: h.t, rim: false, m } : null;
}

/** 볼록한 식의 면에서 안쪽으로 닿는 공은 곡률보다 클 수 없다 */
function bend(b: Body, f: number, x: V3, n: V3): number {
  const q = b.q[f];
  if (!q || q.kind === 'plane') return Infinity;
  const w = sub(x, q.o);
  const off = addScaled(w, q.a, -dot(w, q.a));
  const rho = len(off);
  // 축 둘레로 휜 정도: 축에서 먼 쪽을 보는 법선의 몫 ÷ 반지름
  const ring = q.kind === 'sphere' ? 0 : rho > 0 ? dot(n, off) / (rho * rho) : 0;
  const own = q.kind === 'sphere' ? b.out[f]! / q.r1 : q.kind === 'torus' ? b.out[f]! / q.r2 : 0;
  const k = Math.max(ring, own);
  return k > 0 ? 2 / k : Infinity;
}

interface Sample {
  /** 얇은 데를 가리는 두께(맞은편이 없으면 Infinity)와 두꺼운 데를 가리는 두께 */
  thin: number;
  thick: number;
  x: V3;
  n: V3;
  y: V3;
  /** 두꺼운 쪽이 닿은 자리 */
  z: V3;
  u: number;
  v: number;
}
/** 삼각형 t의 자리 l에서 잰다. only를 주면 그쪽만 */
function sample(b: Body, t: number, l: L3, by: WallAsk['by'], only?: 'thin' | 'thick'): Sample {
  const { p: x, n } = onFace(b, t, l);
  const f = b.F[t]!;
  const back = scale(n, -1);
  const start = 1e-7 * b.size;
  const faces = (u: number): number => n[0] * b.D[u * 3]! + n[1] * b.D[u * 3 + 1]! + n[2] * b.D[u * 3 + 2]!;
  const out: Sample = { thin: Infinity, thick: 0, x, n, y: x, z: x, u: t, v: t };
  const r = shoot(b, x, back, start, 1);
  if (r) {
    const h: Touch = { d: r.s, y: addScaled(x, n, -r.s), t: r.t, rim: false };
    const q = b.q[b.F[r.t]!];
    const ray = (q && q.kind !== 'plane' && exact(b, x, n, h, 'ray')) || h;
    Object.assign(out, { thick: ray.d, z: ray.y, v: r.t });
    // 맞은편이 같은 볼록한 곡면이면(공 · 원기둥) 공은 곡률에서 멈춘다
    const own = by === 'ball' && b.q[f] && b.same[b.F[r.t]!] === b.same[f] ? bend(b, f, x, n) : Infinity;
    if (faces(r.t) <= OPPOSED) Object.assign(out, { thin: Math.min(ray.d, own), y: ray.y, u: r.t });
  }
  if (by === 'ray') return out;
  // 바디 밖을 건너 닿은 것(갈래 사이의 틈 너머)은 버린다
  const clear = (h: Touch): boolean => {
    const w = sub(h.y, x);
    const len0 = len(w);
    const m = shoot(b, x, scale(w, 1 / len0), start, 1, len0);
    return !m || m.s >= len0 - 2 * (b.sag[f]! + b.sag[b.F[h.t]!]! + b.sag[b.F[m.t]!]!) - 1e-6 * b.size;
  };
  const known = b.q[f] ? b.same[f]! : -1;
  // 바로 맞은편에 닿는 공에서 시작해 줄인다
  const far = 4 * b.size;
  const near = only === 'thick' ? null : ball(b, x, n, Math.min(far, out.thin), (u) => faces(u) > OPPOSED, known, clear);
  if (near) Object.assign(out, { thin: near.d, y: near.y, u: near.t });
  if (only === 'thin') return out;
  // 볼록한 제 면은 곡률로, 평평한 제 면은 닿지 않는다. 식이 없는 굽은 제 면은 같은 쪽을 보는 삼각형만 뺀다
  const most = Math.min(out.thin, bend(b, f, x, n));
  const h = ball(b, x, n, Math.min(far, most), (u) => b.F[u] === f && faces(u) > 0, known);
  if (h) Object.assign(out, { thick: h.d, z: h.y, v: h.t });
  else if (most === out.thin) Object.assign(out, { thick: Math.min(far, most), z: out.y, v: out.u });
  else Object.assign(out, { thick: most, z: addScaled(x, n, -most), v: t });
  return out;
}

/**
 * 597차: 삼각형 t의 자리 l에서 두꺼운 쪽이 most를 넘는지(sample(…, 'thick').thick > most와 같은 답). most만 한 공이 무엇에든 걸리는지만 보면 되므로 하나를 찾는 대로 끝내고,
 * 판의 맞은편처럼 most보다 먼 것은 보지 않는다. 좌표의 반올림만큼 most와 가까우면(만든 두께를 그대로 한계로 넣은 때) 끝자리까지 같게 처음부터 잰다
 */
function over(b: Body, t: number, l: L3, by: WallAsk['by'], most: number): boolean {
  const slack = 1e-6 * b.size;
  const [lo, hi] = [most - slack, most + slack];
  if (by === 'ball' && hi < 4 * b.size) {
    const { p: x, n } = onFace(b, t, l);
    const f = b.F[t]!;
    const faces = (u: number): number => n[0] * b.D[u * 3]! + n[1] * b.D[u * 3 + 1]! + n[2] * b.D[u * 3 + 2]!;
    const own = bend(b, f, x, n);
    if (own <= lo) return false;
    if (own > hi) {
      const h = ball(b, x, n, hi, (u) => b.F[u] === f && faces(u) > 0, b.q[f] ? b.same[f]! : -1, undefined, lo);
      if (h ? h.d <= lo : !shoot(b, x, scale(n, -1), 1e-7 * b.size, 1, hi)) return !h;
    }
  }
  return sample(b, t, l, by, 'thick').thick > most;
}

// ───────────────────────── 칸 ─────────────────────────

interface Cell extends Facet {
  /** 잰 것 가운데 가장 얇은 것과 가장 두꺼운 것(아직 재지 않았으면 null) */
  low: Sample | null;
  high: Sample | null;
  /** 가운데의 두께: 얇은 쪽 · 두꺼운 쪽 */
  mid: number;
  full: number;
  /** 더 나누지 않은 칸의 일부만 얇으면 그 얇은 점들 */
  some?: V3[];
}

/** 두 선분의 가장 가까운 점들 */
function segments(p: V3, q: V3, r: V3, s: V3): [V3, V3] {
  const [d, e, w] = [sub(q, p), sub(s, r), sub(p, r)];
  const [a, g, f] = [dot(d, d), dot(e, e), dot(e, w)];
  const c = dot(d, w);
  const h = dot(d, e);
  const den = a * g - h * h;
  const clip = (v: number): number => Math.min(1, Math.max(0, v));
  let u = den > 1e-12 * a * g ? clip((h * f - c * g) / den) : 0;
  let v = g > 0 ? (h * u + f) / g : 0;
  if (v < 0 || v > 1) {
    v = clip(v);
    u = a > 0 ? clip((h * v - c) / a) : 0;
  }
  return [addScaled(p, d, u), addScaled(r, e, v)];
}
/** 두 삼각형의 가장 가까운 거리와 앞 삼각형의 그 점(뚫고 지나가는 것은 없다고 본다) */
function apart(p: readonly [V3, V3, V3], q: readonly [V3, V3, V3]): { d: number; x: V3 } {
  let [d, x]: [number, V3] = [Infinity, p[0]];
  const take = (a: V3, c: V3): void => {
    const l = dist(a, c);
    if (l < d) [d, x] = [l, a];
  };
  for (let i = 0; i < 3; i++) {
    take(p[i]!, closestPtTri(p[i]!, ...q));
    take(closestPtTri(q[i]!, ...p), q[i]!);
    for (let j = 0; j < 3; j++) take(...segments(p[i]!, p[(i + 1) % 3]!, q[j]!, q[(j + 1) % 3]!));
  }
  return { d, x };
}
/** 평면(점 o, 바깥 법선 n)에서 재료 쪽으로 가장 얕은 점과 가장 깊은 점의 깊이 */
const depths = (o: V3, n: V3, q: readonly V3[]): [number, number] => {
  const d = q.map((v) => (o[0] - v[0]) * n[0] + (o[1] - v[1]) * n[1] + (o[2] - v[2]) * n[2]);
  return [Math.min(d[0]!, d[1]!, d[2]!), Math.max(d[0]!, d[1]!, d[2]!)];
};
/** 칸 p에서 마디 i의 띠까지의 거리(띠가 없으면 0) */
function beside({ slab, slabOf }: Wood, i: number, p: readonly V3[]): number {
  const k = slabOf[i]!;
  if (k < 0) return 0;
  const w = p.map((v) => v[0] * slab[k]! + v[1] * slab[k + 1]! + v[2] * slab[k + 2]!);
  return Math.max(0, slab[k + 3]! - Math.max(w[0]!, w[1]!, w[2]!), Math.min(w[0]!, w[1]!, w[2]!) - slab[k + 4]!) * (1 - 1e-6);
}
/** 칸 안쪽의 맞은편 삼각형 가운데 reach보다 가까운 것에서 가장 가까운 것: 거리 · 칸 위의 자리 */
function facing(b: Body, x: Cell, reach: number): { d: number; x: V3; u: number } | null {
  const p = poly(b, x);
  const n: V3 = [b.D[x.t * 3]!, b.D[x.t * 3 + 1]!, b.D[x.t * 3 + 2]!];
  const own = b.sag[b.F[x.t]!]!;
  const e = 1e-9 * b.size;
  const flat = normalAt(b, x.t);
  const lo = [0, 1, 2].map((c) => Math.min(p[0][c]!, p[1][c]!, p[2][c]!)) as V3;
  const hi = [0, 1, 2].map((c) => Math.max(p[0][c]!, p[1][c]!, p[2][c]!)) as V3;
  const { box, node, order, only } = b.all;
  let best = reach;
  let out: { d: number; x: V3; u: number } | null = null;
  const gap = (i: number): number => {
    let d2 = 0;
    for (let c = 0; c < 3; c++) {
      const d = Math.max(box[i * 6 + c]! - hi[c]!, lo[c]! - box[i * 6 + 3 + c]!);
      if (d > 0) d2 += d * d;
    }
    return Math.sqrt(d2) * (1 - 1e-6);
  };
  const stack = [0, gap(0)];
  while (stack.length) {
    const g = stack.pop()!;
    const i = stack.pop()!;
    if (!(g < best) || leastWay(b.all, i, n) > OPPOSED + 0.2) continue;
    const e0 = only[i]!;
    if (e0 >= 0 && (Math.min(planeGap(b, e0, p[0]), planeGap(b, e0, p[1]), planeGap(b, e0, p[2])) >= best - 1e-6 * b.size || beside(b.all, i, p) >= best)) continue;
    const a = node[i * 2]!;
    const count = node[i * 2 + 1]!;
    if (count) {
      for (let j = a; j < a + count; j++) {
        const u = order[j]!;
        // 굽은 면은 칸 안에서도 방향이 달라 조금 넉넉히
        if (n[0] * b.D[u * 3]! + n[1] * b.D[u * 3 + 1]! + n[2] * b.D[u * 3 + 2]! > OPPOSED + (own + b.sag[b.F[u]!]! > 0 ? 0.2 : 0)) continue;
        const q = corners3(b, u);
        // 재료 쪽에 있는 것만(틈을 사이에 두고 마주 보는 두 면이 아니라). 서로의 평면에서 이미 먼 것은 재지 않는다
        const [near, far] = depths(p[0], flat, q);
        if (!(far > e) || near >= best) continue;
        const [near2, far2] = depths(q[0], normalAt(b, u), p);
        if (!(far2 > e) || near2 >= best) continue;
        const h = apart(p, q);
        if (h.d < best) {
          best = h.d;
          out = { ...h, u };
        }
      }
    } else if (a !== 0xffffffff) {
      const [y, z] = [gap(a), gap(a + 1)];
      if (y < z) stack.push(a + 1, z, a, y);
      else stack.push(a, y, a + 1, z);
    }
  }
  return out;
}
/** 바디의 두께를 잰다. onStep은 [한 일, 모두] */
export function measureWall(b: Body, ask: WallAsk, onStep?: (done: number, total: number) => void): WallResult {
  const nt = b.A.length;
  const lim = ask.thin;
  // 넓은 삼각형을 나눌 크기: 두꺼운 한계의 절반까지(그보다 좁은 두꺼운 데는 없다시피 하다)
  const big = b.size / 48;
  const step = ask.thick === null ? big : Math.max(b.size / 256, Math.min(big, ask.thick / 2));
  const fine = lim === null ? step : Math.max(step / 16, Math.min(step, lim));
  const { rough } = b;
  // 실오라기 같은 삼각형은 곁의 것들이 같은 데를 덮으므로 넓이로 셈한 만큼만 나눈다(구멍이 많은 판은 삼각형이 거의 모두 그렇다)
  const sized = (t: number, size: number, most: number): number => Math.max(size, Math.min(most, (size * size) / Math.max(1e-9, b.H[t]!)));
  const cells: Cell[] = [];
  let count = 0;
  let best = Infinity;
  const look = (x: Cell, l: L3): Sample => {
    count++;
    const s = sample(b, x.t, l, ask.by);
    if (!x.low || s.thin < x.low.thin) x.low = s;
    if (!x.high || s.thick > x.high.thick) x.high = s;
    best = Math.min(best, s.thin);
    return s;
  };
  /** 칸의 i째 꼭짓점 바로 안쪽 */
  const near = (x: Cell, i: number): L3 => mix(x.c, [0, 1, 2].map((k) => (k === i ? 1 - 2 * NUDGE : NUDGE)) as L3);
  const center = (x: Cell): void => {
    const s = look(x, middle(x));
    [x.mid, x.full] = [s.thin, s.thick];
  };
  const split = (x: Cell, size: number, out: Cell[]): void => {
    if (longest(poly(b, x))[1] <= size) out.push(x);
    else for (const h of halves(b, x)) split(h, size, out);
  };
  for (let t = 0; t < nt; t++) {
    if (!(t % 256)) onStep?.(t / nt, 3);
    if (isFlat(b, t)) continue;
    const from = cells.length;
    split({ t, c: WHOLE(), low: null, high: null, mid: Infinity, full: 0, kind: 0 }, sized(t, step, 4 * step), cells);
    for (let i = from; i < cells.length; i++) center(cells[i]!);
  }
  // 얇은 데: 맞은편이 가까운 칸을 다시 본다
  const done: Cell[] = [];
  const settle = (x: Cell): void => {
    const wide = longest(poly(b, x))[1];
    const goal = sized(x.t, fine, step);
    const thin = (): boolean => lim !== null && x.low!.thin < lim;
    if (!x.low) center(x);
    done.push(x);
    // 한 점으로 넉넉한 잔 칸
    if (thin() && wide <= fine) return;
    // 삼각형이 곡면에서 벌어진 만큼 가까워 보이는 것은 더 얇은 것이 아니다. 가장 얇은 데를 찾으려고는 넓은 칸만 더 본다(잔 칸은 가운데로 넉넉하다)
    const reach = Math.max(lim === null ? 0 : lim + 2 * rough, best === Infinity || wide <= goal ? 0 : best * (1 - 1e-6) - 2 * rough);
    const hit = reach > 0 ? facing(b, x, reach) : null;
    if (!hit) return;
    if (!thin()) look(x, weights(b, x.t, hit.x));
    if (wide <= fine && thin()) x.some = [x.low!.x];
    if (lim === null || hit.d >= lim + 2 * rough || wide <= fine) return;
    const seen = [x.low!, ...[0, 1, 2].map((i) => look(x, near(x, i)))];
    const some = seen.filter((v) => v.thin < lim).map((v) => v.x);
    if (some.length === 4 && wide <= step) return;
    if (wide <= goal) {
      if (some.length) x.some = some;
      return;
    }
    done.pop();
    for (const h of halves(b, x)) settle({ ...h, low: null, high: null });
  };
  /** 두꺼운 한계의 경계에 걸친 칸은 1/4 크기까지 나눈다(공의 지름은 자리를 옮긴 만큼의 두 배보다 많이 바뀌지 않는다) */
  const trim = (x: Cell, most: number, out: Cell[]): void => {
    const wide = longest(poly(b, x))[1];
    const side = (l: L3): boolean => {
      count++;
      return over(b, x.t, l, ask.by, most);
    };
    const fat = x.full > most;
    // 꼭짓점은 대개 테두리에 있어 늘 얇다: 조금 안쪽의 세 점으로 갈리는지 본다
    const even = (): boolean => [0, 1, 2].every((i) => side(mix(x.c, [0, 1, 2].map((k) => (k === i ? 0.7 : 0.15)) as L3)) === fat);
    if (x.kind || wide <= sized(x.t, step / 4, 4 * step) || Math.abs(x.full - most) >= 1.4 * wide || even()) out.push(x);
    else
      for (const h of halves(b, x)) {
        const y = { ...h, low: null, high: null };
        center(y);
        trim(y, most, out);
      }
  };
  cells.forEach((x, i) => {
    if (!(i % 256)) onStep?.(1 + i / cells.length, 3);
    settle(x);
  });
  for (const x of done) x.kind = lim !== null && x.low!.thin < lim ? 1 : 0;
  if (ask.thick !== null) {
    done.splice(0).forEach((x, i, l) => {
      if (!(i % 256)) onStep?.(2 + i / l.length, 3);
      trim(x, ask.thick!, done);
    });
    for (const x of done) if (!x.kind && x.full > ask.thick) x.kind = 2;
  }
  const spot = (s: Sample, t: number, end: 'thin' | 'thick'): Spot => {
    const w = polish(b, s, t, ask.by, end);
    const [y, u] = end === 'thin' ? [w.y, w.u] : [w.z, w.v];
    const out: Spot = { d: w[end], p: w.x, q: y, f: b.F[t]!, g: b.F[u]!, look: openView(b, w.x, w.n) };
    // 두 삼각형이 만나는 날이면 끝에서 0이다
    if (end === 'thin' && w.thin < 0.05 * step && apart(corners3(b, t), corners3(b, u)).d <= 1e-7 * b.size) Object.assign(out, { d: 0, sharp: true });
    return out;
  };
  const value = (x: Cell, kind: 1 | 2): number => (kind === 1 ? x.low!.thin : -x.high!.thick);
  const order = (kind: 1 | 2) => (p: Spot, q: Spot): number => (kind === 1 ? p.d - q.d : q.d - p.d);
  const places = (kind: 1 | 2): Spot[] => {
    const some = done.filter((x) => x.kind === kind);
    // 벽의 두 쪽은 한 자리이고, 두꺼운 데는 공의 가운데가 이어진 것끼리 한 자리다
    const list = clusters(some.map((x) => [...(kind === 1 && x.some ? x.some : poly(b, x)), kind === 1 ? x.low!.y : addScaled(x.high!.x, x.high!.n, -x.high!.thick / 2)]), kind === 1 ? 1.2 * fine : step);
    return list
      .map((l) => {
        const own = l.map((i) => some[i]!).sort((p, q) => value(p, kind) - value(q, kind));
        const faces = new Set<number>();
        let area = 0;
        // 일부만 얇은 칸은 가운데가 얇을 때만 칠한다(넓이의 어림이 치우치지 않게). 그런 칸뿐이면 그대로 칠한다
        const off = (x: Cell): boolean => !!x.some && lim !== null && !(x.mid < lim);
        if (own.some((x) => !off(x))) for (const x of own) if (off(x)) x.kind = 0;
        for (const x of own) {
          const [p, q, r] = poly(b, x);
          if (x.kind) area += len(cross(sub(q, p), sub(r, p))) / 2;
          faces.add(b.F[x.t]!);
        }
        return { ...extreme(own, kind), area, faces: [...faces].sort((p, q) => p - q) };
      })
      .sort(order(kind));
  };
  /** 차례로 놓인 칸들 가운데 앞의 몇에서(면마다 하나씩) 조금씩 옮겨 본 것 가운데 가장 얇은(두꺼운) 것 */
  const extreme = (own: readonly Cell[], kind: 1 | 2): Spot => {
    const top: Cell[] = [];
    for (const x of own) {
      if (top.length === 6) break;
      if (!top.some((y) => b.F[y.t] === b.F[x.t])) top.push(x);
    }
    return top.map((x) => spot(kind === 1 ? x.low! : x.high!, x.t, kind === 1 ? 'thin' : 'thick')).sort(order(kind))[0]!;
  };
  const all = (kind: 1 | 2): Spot | null => {
    const some = done.filter((x) => (kind === 1 ? x.low!.thin < Infinity : true)).sort((p, q) => value(p, kind) - value(q, kind));
    return some.length ? extreme(some, kind) : null;
  };
  const [thinnest, thickest, thin, thick] = [all(1), all(2), places(1), places(2)];
  return { thinnest, thickest, thin, thick, paint: painted(b, done), count };
}

/** 그 삼각형 안에서 더 얇은(두꺼운) 자리로 조금씩 옮긴다 */
function polish(b: Body, s: Sample, t: number, by: WallAsk['by'], end: 'thin' | 'thick'): Sample {
  let l = weights(b, t, s.x);
  const better = (a: Sample, c: Sample): boolean => (end === 'thin' ? a.thin < c.thin - 1e-12 : a.thick > c.thick + 1e-12);
  let k = Math.min(0.25, b.size / 32 / Math.max(1e-9, longest(corners3(b, t))[1]));
  for (let i = 0; i < 40 && k > 1e-6; i++) {
    let moved = false;
    for (const [i0, i1] of [[0, 1], [1, 0], [1, 2], [2, 1], [2, 0], [0, 2]] as const) {
      const n = [...l] as L3;
      const by1 = Math.min(k, n[i0]! - NUDGE / 100);
      if (!(by1 > 0)) continue;
      n[i0] = n[i0]! - by1;
      n[i1] = n[i1]! + by1;
      // 두꺼운 쪽은 얇은 쪽에서 시작해 끝자리까지 같게 재므로 둘 다 본다
      const w = sample(b, t, n, by, end === 'thin' ? end : undefined);
      if (better(w, s)) {
        [s, l, moved] = [w, n, true];
      }
    }
    if (!moved) k /= 2;
  }
  return s;
}
