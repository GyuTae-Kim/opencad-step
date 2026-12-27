/**
 * 빼기 구배(596차 — 순수, DOM 없음. 워커 mold.worker.ts): 고른 방향으로 금형을 벌릴 때 면마다 기운 각과, 구배가 모자란 데, 어느 쪽으로도 빠지지 않는 데를 찾는다.
 *
 * - 각은 면이 빼는 방향과 나란한 데서 0°, 빼는 쪽을 똑바로 보면 90°, 반대쪽을 보면 −90°다. 평면 · 원기둥 · 원뿔 · 구 · 원환은 식으로(가장 작은 것과 큰 것이 꼭짓점 사이에 있어도),
 *   나머지 굽은 면은 꼭짓점의 법선으로, 삼각형으로 적은 면은 삼각형으로 잰다
 * - 빼는 쪽을 보는 자리는 그쪽으로, 반대쪽을 보는 자리는 반대쪽으로 빠져야 한다. 그 길을 다른 살이 막으면 뒤로 걸린 것이다. 나란한(0°) 자리와 거의 나란한 자리는 두 쪽이 다 막혀야 걸린 것이다
 * - 삼각형이 곡면에서 벌어진 만큼(과 파일 반올림 0.002 mm)보다 얕게 막은 것은 막은 것으로 보지 않는다(blind)
 * 하는 일의 양: 칸마다 빛 한두 번. 위를 덮은 것이 있는 칸만 경계에서 1/8까지 나눈다. 길이는 mm, 각은 도
 */
import { addScaled, cross, dot, len, normalize, scale, sub, type V3 } from '../math';
import { type Body, corners3, type Facet, halves, isFlat, type L3, leastWay, lies, longest, middle, mix, normalAt, NUDGE, onFace, openView, type Paint, painted, poly, shoot, WHOLE } from './wallbody';

/** 칠의 종류: 빼는 쪽으로 빠짐 · 반대쪽으로 빠짐 · 구배가 모자람 · 뒤로 걸림 */
export const [UP, DOWN, LACK, HOOK] = [1, 2, 3, 4] as const;
export interface DraftFace {
  f: number;
  /** 가장 작은 각과 가장 큰 각(도) */
  lo: number;
  hi: number;
  /** 넓이(mm²): 모두 · 모자란 데 · 걸린 데 */
  area: number;
  lack: number;
  hook: number;
  /** 각이 한계보다 작은 데가 있다(칸보다 좁은 띠까지) */
  short: boolean;
  /** 식으로 재지 않았다 */
  approx: boolean;
  /** 걸린 자리, 없으면 가장 덜 기운 자리(o에서 잰 것)와 그 자리가 가리지 않고 보이는 쪽 */
  p: V3;
  look: V3;
}
export interface DraftResult {
  faces: DraftFace[];
  paint: Paint;
  /** 이보다 얕게 걸린 데는 보지 못한다(mm) */
  blind: number;
}
const ROUNDING = 2e-3;
const DEG = 180 / Math.PI;
const deg = (s: number): number => Math.asin(Math.min(1, Math.max(-1, s))) * DEG;

/** p에서 d로 나아가는 길을 살이 막는지. own은 떠난 면의 번호(깎기 표 mill.ts도 쓴다) */
export function blocked(b: Body, x: V3, n: V3, d: V3, own: number): boolean {
  const p = addScaled(x, n, 1e-6 * b.size);
  let from = 1e-6 * b.size;
  for (let i = 0; i < 64; i++) {
    const m = shoot(b, p, d, from, -1);
    const out = shoot(b, p, d, m ? m.s : from, 1);
    // 곡면 위의 점은 삼각형의 살 속일 수 있다: 들어가기 앞서 나오는 데가 있으면 처음부터 살 속이다
    const first = i ? null : shoot(b, p, d, from, 1, m ? m.s : Infinity);
    if (!m && !first) return false;
    const [s, end, t] = first ? [0, first.s, first.t] : [m!.s, out ? out.s : m!.s + b.size, m!.t];
    const tol = 2 * (b.sag[own]! + b.sag[b.F[t]!]!) + ROUNDING;
    // 막은 살 속으로 깊이 들어가는지: 얕게 스치는 것은 삼각형이 곡면에서 벌어진 탓이다
    if ([0.5, 0.25, 0.75, 0.1, 0.9].some((k) => !lies(b, addScaled(p, d, s + (end - s) * k), tol))) return true;
    if (!first && !out) return false;
    from = end;
  }
  return true;
}

/** 법선 둘 사이를 지나는 곡면에서 p와의 곱이 가장 작은 것과 큰 것. a가 있으면 그 축 둘레로 도는 것(원기둥 · 원뿔 · 원환의 둘레) */
function between(n1: V3, n2: V3, p: V3, a: V3 | null, put: (s: number) => void): void {
  const h = a ? dot(n1, a) : 0;
  const ring = a && Math.abs(h - dot(n2, a)) < 1e-7;
  const m = ring ? a : normalize(cross(n1, n2));
  if (!(len(m) > 0)) return;
  const flat = (v: V3): V3 => addScaled(v, m, -dot(v, m));
  const [e1, e2, e] = [normalize(flat(n1)), normalize(flat(n2)), flat(p)];
  const l = len(e);
  if (!(l > 1e-12) || !(len(cross(e1, e2)) > 1e-12)) return;
  const mid = [e1[0] + e2[0], e1[1] + e2[1], e1[2] + e2[2]] as V3;
  for (const s of [1, -1]) {
    const u = scale(e, s / l);
    if (dot(cross(e1, u), m) * dot(cross(u, e2), m) >= 0 && dot(u, mid) > 0) put(ring ? h * dot(p, m) + s * l * Math.sqrt(Math.max(0, 1 - h * h)) : s * l);
  }
}
/** 면의 각이 가장 작은 것과 큰 것(사인) */
function reach(b: Body, f: number, tris: readonly number[], p: V3): [number, number] {
  let [lo, hi] = [Infinity, -Infinity];
  const put = (s: number): void => {
    lo = Math.min(lo, s);
    hi = Math.max(hi, s);
  };
  const q = b.q[f];
  if (q?.kind === 'plane') {
    put(dot(q.a, p));
    return [lo, hi];
  }
  const a = q && q.kind !== 'sphere' ? q.a : null;
  for (const t of tris) {
    const n = [0, 1, 2].map((i): V3 => {
      const w = [0, 1, 2].map((k) => (k === i ? 1 : 0)) as L3;
      const e = onFace(b, t, w).n;
      // 원뿔의 꼭짓점에는 법선이 없다
      return Math.abs(len(e) - 1) < 1e-6 ? e : onFace(b, t, w.map((v) => (v ? 1 - 2 * NUDGE : NUDGE)) as L3).n;
    }) as [V3, V3, V3];
    for (let i = 0; i < 3; i++) {
      put(dot(n[i]!, p));
      if (q || b.VN) between(n[i]!, n[(i + 1) % 3]!, p, a, put);
    }
    // 빼는 방향을 똑바로 보는 자리가 삼각형 안에 있는지
    const side = [0, 1, 2].map((i) => dot(cross(n[i]!, n[(i + 1) % 3]!), p));
    const sum = dot(n[0], p) + dot(n[1], p) + dot(n[2], p);
    if (side.every((v) => v > 1e-12) && sum > 0) put(1);
    if (side.every((v) => v < -1e-12) && sum < 0) put(-1);
    const back = [0, 1, 2].map((i) => -side[i]!);
    if (back.every((v) => v > 1e-12) && sum > 0) put(1);
    if (back.every((v) => v < -1e-12) && sum < 0) put(-1);
  }
  return [lo, hi];
}

/** 빼는 방향 p(단위)와 넣은 각(도, null이면 모자란 데를 가리지 않는다)으로 면마다 잰다 */
export function draftOf(b: Body, p: V3, limit: number | null, onStep?: (done: number, total: number) => void): DraftResult {
  const nt = b.A.length;
  const nf = b.q.length;
  const step = b.size / 64;
  const fine = step / 8;
  const least = limit === null ? 0 : limit - 1e-3;
  const back = scale(p, -1);
  const done: Facet[] = [];
  const faces: DraftFace[] = Array.from({ length: nf }, (_, f) => ({ f, lo: 0, hi: 0, area: 0, lack: 0, hook: 0, short: false, approx: !b.q[f], p: [0, 0, 0], look: [0, 0, 1] }));
  const worst = new Float64Array(nf).fill(Infinity);
  const tris: number[][] = Array.from({ length: nf }, () => []);
  /** 칸의 한 자리. open이면 빠질 길에 아무것도 없다고 이미 안다 */
  const look = (x: Facet, l: L3, open: boolean): number => {
    const { p: at, n } = onFace(b, x.t, l);
    const s = dot(n, p);
    const angle = deg(s);
    const f = b.F[x.t]!;
    const level = Math.abs(angle) < 1e-3;
    // 거의 나란한 면은 반올림만큼 뒤로 기울어 있을 수 있어 두 쪽을 다 본다(더 기운 면의 반대쪽은 제 살이 막는다)
    const hook = !open && blocked(b, at, n, s > 0 ? p : back, f) && (Math.abs(angle) > 2 || blocked(b, at, n, s > 0 ? back : p, f));
    // 표의 줄을 누르면 갈 자리: 걸린 데를 먼저, 다음은 가장 덜 기운 데
    const rank = hook ? -1 : Math.abs(angle);
    if (rank < worst[f]!) {
      worst[f] = rank;
      Object.assign(faces[f]!, { p: at, look: n });
    }
    return hook ? HOOK : Math.abs(angle) < least ? LACK : s > 0 ? UP : level ? LACK : DOWN;
  };
  const inset = b.sag.map((v) => 5 * (v + b.rough) + 2 * ROUNDING);
  /** 칸의 i째 귀 곁. by는 안으로 들일 몫(칸의 가장 긴 변에서) */
  const near = (c: Facet['c'], i: number, by: number): L3 => mix(c, [0, 1, 2].map((k) => (k === i ? 1 - 2 * Math.max(NUDGE, Math.min(0.15, by)) : Math.max(NUDGE, Math.min(0.15, by)))) as L3);
  const settle = (x: Facet): void => {
    const c = poly(b, x);
    const wide = longest(c)[1];
    const open = !covers(b, x, c, wide, p);
    // 종류가 갈리거나, 덮은 것이 있는데 다 걸린 것이 아니면 나눈다
    if (!open && wide > step) {
      for (const h of halves(b, x)) settle(h);
      return;
    }
    x.kind = look(x, middle(x), open);
    if (wide > fine && (!open || b.bent[b.F[x.t]!])) {
      // 덮인 칸의 귀는 보지 못하는 폭(blind)보다 안에서 본다: 테두리 바로 곁은 막은 살의 끝도 얕아 막히지 않은 것으로 나와, 구멍마다 두 테두리를 모두 잘게 나눴다(605차)
      const all = [0, 1, 2].map((i) => look(x, near(x.c, i, open ? 0 : inset[b.F[x.t]!]! / wide), open));
      if (all.some((k) => k !== x.kind) || (!open && x.kind !== HOOK)) {
        for (const h of halves(b, x)) settle(h);
        return;
      }
    }
    done.push(x);
  };
  const split = (x: Facet): void => {
    // 평평하고 길이 트인 삼각형은 나눌 것 없이 한 칸이다(덮은 것이 있으면 settle이 나눈다)
    if (!b.bent[b.F[x.t]!] || longest(poly(b, x))[1] <= step) settle(x);
    else for (const h of halves(b, x)) split(h);
  };
  for (let t = 0; t < nt; t++) {
    if (!(t % 256)) onStep?.(t, nt);
    if (isFlat(b, t)) continue;
    tris[b.F[t]!]!.push(t);
    split({ t, c: WHOLE(), kind: 0 });
  }
  for (const x of done) {
    const [u, v, w] = poly(b, x);
    const area = len(cross(sub(v, u), sub(w, u))) / 2;
    const e = faces[b.F[x.t]!]!;
    e.area += area;
    if (x.kind === LACK) e.lack += area;
    if (x.kind === HOOK) e.hook += area;
  }
  for (const e of faces) {
    if (!tris[e.f]!.length) continue;
    const [lo, hi] = reach(b, e.f, tris[e.f]!, p);
    Object.assign(e, { lo: deg(lo), hi: deg(hi) });
    const small = lo <= 0 && hi >= 0 ? 0 : Math.min(Math.abs(e.lo), Math.abs(e.hi));
    e.short = small < Math.max(least, 1e-3);
    e.look = openView(b, e.p, e.look);
  }
  return { faces: faces.filter((e) => tris[e.f]!.length), paint: painted(b, done), blind: b.sag.reduce((m, v) => Math.max(m, v), 0) * 4 + ROUNDING };
}

/** 칸이 빠질 길(빼는 쪽을 보면 그쪽, 아니면 반대쪽. 나란하면 두 쪽 모두)에 걸친 삼각형이 있는지. 넉넉히 본다: 없다고 하면 정말 없다 */
function covers(b: Body, x: Facet, c: readonly [V3, V3, V3], wide: number, p: V3): boolean {
  const s = dot(normalAt(b, x.t), p);
  const hit = (d: V3): boolean => shaded(b, x, c, wide, d);
  return hit(s > 0 ? p : scale(p, -1)) && (Math.abs(deg(s)) > 2 + (b.bent[b.F[x.t]!] ? 45 : 0) || hit(s > 0 ? scale(p, -1) : p));
}
/** 칸에서 d로 나아가는 길에 걸친 삼각형이 있는지(넉넉히) */
export function shaded(b: Body, x: Facet, c: readonly [V3, V3, V3], wide: number, d: V3): boolean {
  const own = b.F[x.t]!;
  // 가는 삼각형의 법선은 좌표의 끝자리에 흔들린다(48 × 0.2 mm에서 2e-5): 평면이면 식의 것으로
  const n = b.q[own]?.kind === 'plane' ? b.q[own]!.a : normalAt(b, x.t);
  const m = [0, 1, 2].map((k) => (c[0][k]! + c[1][k]! + c[2][k]!) / 3) as V3;
  const { box, node, order, only } = b.all;
  const stack = [0];
  while (stack.length) {
    const i = stack.pop()!;
    // 빼는 방향을 똑바로 보는 평면이 뒤에 있으면 그 삼각형들은 볼 것 없다
    const e = only[i]! < 0 ? null : b.q[only[i]!];
    if (e && e.kind === 'plane' && Math.abs(dot(e.a, d)) > 1 - 1e-9 && dot(sub(e.o, m), d) <= ROUNDING) continue;
    const o = i * 6;
    const [h0, h1, h2] = [(box[o + 3]! - box[o]!) / 2, (box[o + 4]! - box[o + 1]!) / 2, (box[o + 5]! - box[o + 2]!) / 2];
    const w: V3 = [box[o]! + h0 - m[0], box[o + 1]! + h1 - m[1], box[o + 2]! + h2 - m[2]];
    const r = Math.sqrt(h0 * h0 + h1 * h1 + h2 * h2) + wide;
    const along = dot(w, d);
    if (along < -r || dot(w, w) - along * along > r * r || leastWay(b.all, i, d) > -1e-5) continue;
    // 평평한 칸이면 그 평면 너머로 나온 것만 막는다(604차 — 구멍이 많은 판의 윗면에서 옆으로 볼 때 밑의 구멍을 모두 들렀다)
    if (!b.bent[own] && w[0] * n[0] + w[1] * n[1] + w[2] * n[2] + h0 * Math.abs(n[0]) + h1 * Math.abs(n[1]) + h2 * Math.abs(n[2]) <= ROUNDING) continue;
    const a = node[i * 2]!;
    const count = node[i * 2 + 1]!;
    if (!count) {
      if (a !== 0xffffffff) stack.push(a, a + 1);
      continue;
    }
    for (let j = a; j < a + count; j++) {
      const t = order[j]!;
      const lean = -(d[0] * b.D[t * 3]! + d[1] * b.D[t * 3 + 1]! + d[2] * b.D[t * 3 + 2]!);
      if (!(lean > 1e-5)) continue;
      const q = corners3(b, t);
      const tol = 2 * (b.sag[own]! + b.sag[b.F[t]!]!) + ROUNDING;
      // 0.1° 안에서 나란한 삼각형이 막는 깊이는 제 길이 × 기운 만큼이다(좌표의 반올림에 흔들린 구멍 벽). 더 기운 것은 여럿이 모여 깊어질 수 있어 그대로 본다
      if (lean < 2e-3 && longest(q)[1] * lean <= tol) continue;
      // 칸의 평면보다 앞(빠질 쪽)에 있고, 빼는 쪽에서 본 그림이 겹치는 것
      if (q.some((v) => dot(sub(v, m), d) > tol) && q.some((v) => dot(sub(v, m), n) > (b.bent[own] ? -wide : tol)) && over(c, q, d, tol)) return true;
    }
  }
  return false;
}
/** 두 삼각형을 d로 내려다본 그림이 겹치는지(변마다 가르는 선이 있는지). pad 안에서 스치는 것도 겹친 것이다: 빼는 방향과 나란한 벽은 선으로 보이고, 그 끝의 턱과는 스치기만 한다 */
function over(a: readonly V3[], c: readonly V3[], d: V3, pad: number): boolean {
  // 가운데끼리 잇는 쪽으로도(607차): 옆에서 본 가는 그림 둘이 한 줄로 놓이면, 멀리 떨어져 있어도 변에 수직인 쪽에서는 겹쳐 보인다
  const way = [0, 1, 2].map((k) => (c[0]![k]! + c[1]![k]! + c[2]![k]! - a[0]![k]! - a[1]![k]! - a[2]![k]!) / 3) as V3;
  const u = addScaled(way, d, -dot(way, d));
  const [h, g] = [a.map((v) => dot(v, u)), c.map((v) => dot(v, u))];
  if (Math.min(g[0]!, g[1]!, g[2]!) - Math.max(h[0]!, h[1]!, h[2]!) > pad * len(u)) return false;
  for (const [p, q] of [[a, c], [c, a]] as const)
    for (let i = 0; i < 3; i++) {
      const m = cross(sub(p[(i + 1) % 3]!, p[i]!), d);
      const l = len(m);
      if (!(l > 0)) continue;
      const own = dot(sub(p[(i + 2) % 3]!, p[i]!), m);
      const far = q.map((v) => dot(sub(v, p[i]!), m) * Math.sign(own || 1));
      if (far.every((v) => v < -pad * l)) return false;
    }
  return true;
}
