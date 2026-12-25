/**
 * 단면도의 치수(594차 — 순수, DOM 없음. 투영도 워커 조각): 단면이 지나는 구멍 · 주머니 · 관에서 단마다의 지름과 깊이, 바닥과 벽의 두께를 재어 자른 윤곽 곁에 놓는다.
 *
 * - 재는 것은 그려진 자른 윤곽이다: 축에서 반지름만큼 떨어진 나란한 직선이 벽이고, 그 끝이 단 · 바닥 · 여는 자리다. 구멍 표(holes.ts)의 값과 같을 때만 적는다. 다르거나 벽을 찾지 못하면 적지 않고 그 수를 센다
 * - 지름은 축에 직각으로 구멍 안이나 여는 자리 바깥에, 깊이와 두께는 축을 따라 벽 곁에 놓는다. 글은 아무것에도 닿지 않고(빗금은 글 둘레를 비운다) 치수선은 다른 글을 지나지 않는다
 * - 벽의 두께는 가장 얇은 쪽 하나. 바닥이 원뿔이면 바닥 두께를 적지 않는다(뾰족한 끝에서 재는 값은 쓰지 않는다)
 *
 * 일의 양: 치수마다 놓아 볼 자리 백 남짓 × 그 둘레의 칸. 윤곽의 직선은 재는 것마다 한 번 훑는다
 */
import { type Dim, dimText, STYLE, wasText, wide } from './dims';
import { alongside, ART, Field, LEADER, trail, WRITING } from './holesheet';
import type { Inner } from './inside';
import type { P2, Seg } from './outline';
import type { ViewFrame } from './project';

/** 잴 것 하나(그림의 좌표): 두 점과 재는 방향 w(길이 1) */
export interface Want {
  /** 무엇을 잰 것인지(595차 — 앞 판의 같은 것을 찾을 때) */
  key: string;
  a: P2;
  b: P2;
  w: P2;
  value: number;
  /** 앞 판의 값(적힌 글이 달라질 때만 — 595차) */
  was?: number;
  round?: true;
  /** 두 점이 벽이나 바닥을 따라 이만큼 옮겨도 되는 것: 그 안에 놓은 치수선에는 보조선이 필요 없다(구멍 안의 지름) */
  run?: P2;
  /** 먼저 볼 쪽(w에 직각인 방향의 부호) */
  side?: 1 | -1;
}
export interface Measured {
  wants: Want[];
  /** 구멍 표와 맞지 않거나 윤곽에서 찾지 못해 적지 않은 것 */
  missed: number;
}

const dot3 = (a: readonly number[], b: readonly number[]): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const dot = (a: P2, b: P2): number => a[0] * b[0] + a[1] * b[1];
const add = (p: P2, d: P2, t: number): P2 => [p[0] + d[0] * t, p[1] + d[1] * t];
const by = (d: P2, t: number): P2 => [d[0] * t, d[1] * t];
/** 관의 벽을 재어 볼 자리의 수 */
const WALL = 15;
/** 직선 토막(축을 따라 s, 옆으로 t) */
type Bar = { s0: number; t0: number; s1: number; t1: number };

/** 직각으로 볼 각과, 윤곽의 끝점이 그물 꼭짓점(float32)에서 온 만큼의 눈금 */
const SQUARE = 1e-4;
const grainOf = (p: P2, q: P2): number => Math.max(Math.abs(p[0]), Math.abs(p[1]), Math.abs(q[0]), Math.abs(q[1])) * 2 ** -21;
/** o에서 d 쪽으로 간 반직선이 토막들과 만나는 거리(가까운 것부터). d에 직각인 직선이 아니면(곡선 · 기운 면) line이 거짓 */
function cast(o: P2, d: P2, segs: readonly Seg[], from: number): { t: number; line: boolean }[] {
  const out: { t: number; line: boolean }[] = [];
  for (const s of segs) {
    const pts = trail(s, 1e9);
    const line = s.kind === 'line';
    for (let i = 1; i < pts.length; i++) {
      const [p, q] = [pts[i - 1]!, pts[i]!];
      const [x, y] = [(p[0] - o[0]) * d[1] - (p[1] - o[1]) * d[0], (q[0] - o[0]) * d[1] - (q[1] - o[1]) * d[0]];
      if (x > 0 === y > 0) continue;
      const k = x / (x - y);
      const t = (p[0] + (q[0] - p[0]) * k - o[0]) * d[0] + (p[1] + (q[1] - p[1]) * k - o[1]) * d[1];
      if (t > from) out.push({ t, line: line && Math.abs((q[0] - p[0]) * d[0] + (q[1] - p[1]) * d[1]) < SQUARE * Math.hypot(q[0] - p[0], q[1] - p[1]) + grainOf(p, q) });
    }
  }
  return out.sort((a, b) => a.t - b.t);
}

/** o에서 d 쪽으로 far만큼 간 데를 지나며 d에 직각인 직선들 가운데, 거기서 e 쪽으로 이어진 구간(o에서 잰 두 끝). 치수를 벽이나 바닥을 따라 옮겨도 되는 만큼이다 */
function facing(o: P2, d: P2, e: P2, far: number, segs: readonly Seg[], near: number): P2 | null {
  const list = segs
    .flatMap((s): P2[] => {
      if (s.kind !== 'line') return [];
      const [p, q] = [s.a, s.b].map((v): P2 => [v[0] - o[0], v[1] - o[1]]) as [P2, P2];
      return Math.abs(dot(p, d) - far) <= near && Math.abs(dot(q, d) - far) <= near ? [[Math.min(dot(p, e), dot(q, e)), Math.max(dot(p, e), dot(q, e))]] : [];
    })
    .sort((a, b) => a[0] - b[0]);
  let on: P2 | null = null;
  for (const [a, b] of list) {
    if (on && a <= on[1] + near) on[1] = Math.max(on[1], b);
    else if (on && on[1] >= -near) break;
    else on = [a, b];
  }
  return on && on[0] <= near && on[1] >= -near ? on : null;
}
/** 구멍 안의 점 o에서 바닥 쪽 d로: 처음 만난 바닥까지의 거리와, 그 아래 살의 두께(맞은편도 나란한 면일 때만) */
function floorOf(o: P2, d: P2, segs: readonly Seg[]): { o: P2; s: number; under: number } | null {
  const [floor, under] = cast(o, d, segs, 0);
  return floor?.line ? { o, s: floor.t, under: under?.line ? under.t - floor.t : 0 } : null;
}
/** 단면도에서 그것 하나를 잰다. loops는 그 몸체의 자른 윤곽(고리마다의 토막), size는 그림의 크기. turns는 꺾는 자리들: 거기서 윤곽을 닫은 선은 부품의 면이 아니라 두께를 재지 않는다 */
export function measureInner(x: Inner, { X, Y }: Pick<ViewFrame, 'X' | 'Y'>, loops: readonly (readonly Seg[])[], size: number, turns?: { k: 0 | 1; at: readonly number[] }): Measured {
  const flat = (p: readonly number[]): P2 => [dot3(p, X), dot3(p, Y)];
  const [A, B] = [flat(x.a), flat(x.b)];
  const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
  if (!(L > 0)) return { wants: [], missed: 1 };
  const u: P2 = [(B[0] - A[0]) / L, (B[1] - A[1]) / L];
  const v: P2 = [-u[1], u[0]];
  const real = (s: Seg): Seg => (s.kind === 'line' && turns?.at.some((v2) => Math.abs(s.a[turns.k] - v2) < size * 1e-6 && Math.abs(s.b[turns.k] - v2) < size * 1e-6) ? { kind: 'poly', pts: [s.a, s.b] } : s);
  const segs = loops.flat().map(real);
  return x.half ? pocket(x, A, u, v, L, loops, segs, size) : bored(x, A, u, v, L, segs, size);
}

function bored(x: Inner, o: P2, u: P2, v: P2, L: number, segs: readonly Seg[], size: number): Measured {
  const at = (s: number, t: number): P2 => add(add(o, u, s), v, t);
  const hole = x.hole?.hole;
  const near = Math.max(size * 1e-6, x.r * 2e-4);
  const same = (a: number, b: number): boolean => Math.abs(a - b) <= Math.max(near, Math.abs(b) * 1e-4);
  const bars = segs.flatMap((g): Bar[] => {
    if (g.kind !== 'line') return [];
    const [[s0, t0], [s1, t1]] = [g.a, g.b].map((p): P2 => { const d: P2 = [p[0] - o[0], p[1] - o[1]]; return [dot(d, u), dot(d, v)]; }) as [P2, P2];
    return [{ s0, t0, s1, t1 }];
  });
  /** 반지름 r인 벽이 그려진 구간들(축의 한쪽마다) */
  const walls = (r: number): [P2[], P2[]] =>
    [1, -1].map((side) => {
      const list = bars.flatMap((g): P2[] => (Math.abs(g.t0 * side - r) <= near && Math.abs(g.t1 * side - r) <= near ? [[Math.min(g.s0, g.s1), Math.max(g.s0, g.s1)]] : [])).sort((p, q) => p[0] - q[0]);
      const out: P2[] = [];
      for (const [p, q] of list) {
        const last = out[out.length - 1];
        if (last && p <= last[1] + near) last[1] = Math.max(last[1], q);
        else out.push([p, q]);
      }
      return out.filter(([p, q]) => q > -x.r * 4 - near && p < L + x.r * 4 + near && q - p > near);
    }) as [P2[], P2[]];
  const wants: Want[] = [];
  let missed = 0;
  /** 두 벽이 함께 있는 구간 */
  const both = ([p, q]: [P2[], P2[]]): P2[] => p.flatMap(([a, b]) => q.flatMap(([c, d]): P2[] => (Math.min(b, d) - Math.max(a, c) > near ? [[Math.max(a, c), Math.min(b, d)]] : [])));
  const across = (key: string, r: number, span: P2 | undefined): void => {
    if (!span) return void missed++;
    wants.push({ key, a: at(span[0], -r), b: at(span[0], r), w: v, value: 2 * r, round: true, run: by(u, span[1] - span[0]) });
  };
  if (!hole) {
    // 막힌 빈 속: 가장 굵은 벽의 지름과 길이
    const w = walls(x.r);
    const span = both(w).sort((p, q) => q[1] - q[0] - (p[1] - p[0]))[0];
    across('d', x.r, span);
    if (span) wants.push({ key: 'long', a: at(span[0], x.r), b: at(span[1], x.r), w: u, value: span[1] - span[0], side: 1 });
    return { wants, missed };
  }
  const bore = walls(hole.d / 2);
  /** 구멍의 꼴이 그려진 끝(여는 자리)과 깊은 끝: 축의 한쪽마다 */
  const most = x.r + near;
  const mouth = ([1, -1] as const).map((side) => {
    let [lo, hi] = [Infinity, -Infinity];
    let [rl, rh] = [0, 0];
    for (const g of bars) {
      if (![g.t0 * side, g.t1 * side].every((t) => t > near && t <= most)) continue;
      for (const [s, t] of [[g.s0, g.t0], [g.s1, g.t1]] as const) {
        if (s < -4 * x.r - near || s > L + 4 * x.r + near) continue;
        if (s < lo - near || (s < lo + near && t * side > rl)) [lo, rl] = [Math.min(lo, s), t * side];
        if (s > hi + near || (s > hi - near && t * side > rh)) [hi, rh] = [Math.max(hi, s), t * side];
      }
    }
    return { side, lo, hi, rl, rh };
  });
  across('d', hole.d / 2, both(bore).sort((p, q) => q[1] - q[0] - (p[1] - p[0]))[0]);
  /** 여는 자리(또는 맞은편)에서 깊이 deep인 데까지: 벽이 거기서 끝나는 쪽 */
  const down = (key: string, r: number, deep: number, ends: [P2[], P2[]], back: boolean): boolean => {
    for (const k of [1, 0] as const) {
      const { side, lo, hi, rl, rh } = mouth[k]!;
      const end = ends[k].map(([p, q]) => (back ? hi - p : q - lo)).find((d) => same(d, deep));
      if (end === undefined) continue;
      const [from, to] = back ? [hi, hi - end] : [lo, lo + end];
      wants.push({ key, a: at(from, side * (back ? rh : rl)), b: at(to, side * r), w: u, value: deep, side });
      return true;
    }
    return false;
  };
  // 평평한 바닥은 바닥의 선에서: 바닥의 모서리를 둥글렸으면 벽이 바닥까지 닿지 않는다
  const aside = hole.d * 0.137;
  const foot = hole.bottom === 'flat' && bore.flat().length ? floorOf(at(Math.max(...bore.flat().map((p) => (p[0] + p[1]) / 2)), aside), u, segs) : null;
  if (!hole.through && !down('depth', hole.d / 2, hole.depth, bore, false)) {
    const m = foot && mouth.find(({ lo }) => same(foot.s + dot([foot.o[0] - o[0], foot.o[1] - o[1]], u) - lo, hole.depth));
    const [p, q] = (m && facing(foot.o, u, v, foot.s, segs, near)) || [0, 0];
    if (!m) missed++;
    else wants.push({ key: 'depth', a: at(m.lo, m.side * m.rl), b: add(add(foot.o, u, foot.s), v, m.side > 0 ? q : p), w: u, value: hole.depth, side: m.side });
  }
  const times = new Map<string, number>();
  for (const s of hole.steps) {
    if (s.kind === 'key') continue;
    const nth = (times.get(s.kind) ?? 0) + 1;
    times.set(s.kind, nth);
    const key = `${s.kind}${nth}`;
    const w = walls(s.d / 2);
    if (s.kind === 'sink') {
      if (s.d < 1.5 * hole.d) continue;
      // 접시 자리: 여는 자리의 지름
      const k = mouth.every((m) => same(m.rl, s.d / 2)) ? 'lo' : mouth.every((m) => same(m.rh, s.d / 2)) ? 'hi' : null;
      if (!k) missed++;
      else wants.push({ key, a: at(mouth[1]![k], -s.d / 2), b: at(mouth[0]![k], s.d / 2), w: v, value: s.d, round: true });
      continue;
    }
    if (s.kind === 'groove') {
      const span = both(w).find(([p, q]) => same(q - p, s.depth!));
      across(key, s.d / 2, span);
      if (span) wants.push({ key: `${key} long`, a: at(span[0], s.d / 2), b: at(span[1], s.d / 2), w: u, value: span[1] - span[0], side: 1 });
      continue;
    }
    const front = down(`${key} depth`, s.d / 2, s.depth!, w, false);
    const back = front || (hole.through && down(`${key} depth`, s.d / 2, s.depth!, w, true));
    if (!back) missed++;
    else across(key, s.d / 2, both(w).find(([p, q]) => (front ? same(q - mouth[0]!.lo, s.depth!) || same(q - mouth[1]!.lo, s.depth!) : same(mouth[0]!.hi - p, s.depth!) || same(mouth[1]!.hi - p, s.depth!))));
  }
  // 평평한 바닥의 두께
  if (foot?.under) {
    const o2 = add(foot.o, u, foot.s);
    const [p, q] = facing(o2, u, v, foot.under, segs, near) ?? [0, 0];
    const [a, b] = facing(foot.o, u, v, foot.s, segs, near) ?? [0, 0];
    const [from, to] = [Math.max(p, a * 0.9), Math.min(q, b * 0.9)];
    wants.push({ key: 'floor', a: add(o2, v, from), b: add(add(o2, v, from), u, foot.under), w: u, value: foot.under, run: by(v, to - from) });
  }
  // 관의 벽 두께: 벽을 따라 고른 자리에서 재어 가장 많은 값(같으면 얇은 쪽)
  if (x.tube) {
    const r = hole.d / 2;
    const found: { s: number; t: number; span: P2; n: number }[] = [];
    const spans = both(bore);
    const whole = spans.reduce((n, [p, q]) => n + q - p, 0);
    for (const span of spans) {
      const n = Math.max(1, Math.round((WALL * (span[1] - span[0])) / whole));
      for (let k = 0; k < n; k++) {
        const s = span[0] + ((span[1] - span[0]) * (k + 0.5)) / n;
        const [hit] = cast(at(s, r + near), v, segs, 0);
        if (!hit?.line) continue;
        const had = found.find((f) => same(hit.t + near, f.t));
        if (had) had.n++;
        else found.push({ s, t: hit.t + near, span, n: 1 });
      }
    }
    const got = found.sort((p, q) => q.n - p.n || p.t - q.t)[0];
    if (got) {
      const o2 = at(got.s, r);
      const [p, q] = facing(o2, v, u, got.t, segs, near) ?? [0, 0];
      const [from, to] = [Math.max(p, got.span[0] - got.s), Math.min(q, got.span[1] - got.s)];
      wants.push({ key: 'wall', a: add(o2, u, from), b: add(add(o2, u, from), v, got.t), w: v, value: got.t, run: by(u, to - from) });
    }
  }
  return { wants, missed };
}

/** 주머니: 바닥의 토막에서 양쪽 벽을 따라 올라간 데까지가 깊이 */
function pocket(x: Inner, o: P2, u: P2, v: P2, L: number, loops: readonly (readonly Seg[])[], segs: readonly Seg[], size: number): Measured {
  const at = (s: number, t: number): P2 => add(add(o, u, s), v, t);
  const near = size * 1e-6;
  const of = (p: P2): P2 => { const d: P2 = [p[0] - o[0], p[1] - o[1]]; return [dot(d, u), dot(d, v)]; };
  const reach = x.r;
  let best: { loop: readonly Seg[]; i: number; t: P2 } | null = null;
  for (const loop of loops)
    loop.forEach((g, i) => {
      if (g.kind !== 'line') return;
      const [p, q] = [of(g.a), of(g.b)];
      if (Math.abs(p[0] - L) > near * 10 || Math.abs(q[0] - L) > near * 10 || Math.min(Math.abs(p[1]), Math.abs(q[1])) > reach) return;
      if (!best || Math.abs(q[1] - p[1]) > Math.abs(best.t[1] - best.t[0])) best = { loop, i, t: [p[1], q[1]] };
    });
  if (!best) return { wants: [], missed: 1 };
  const { loop, i, t } = best as { loop: readonly Seg[]; i: number; t: P2 };
  const wants: Want[] = [];
  /** 바닥에서 step 쪽으로, 여는 쪽으로 오르는 동안 따라간다. 벽은 그 가운데 가장 긴 직선 */
  const climb = (step: 1 | -1): { rim: P2; wall: [P2, P2] | null } => {
    let rim: P2 = [L, step > 0 ? t[1] : t[0]];
    let wall: [P2, P2] | null = null;
    for (let k = 1; k < loop.length; k++) {
      const g = loop[(i + step * k + loop.length * k) % loop.length]!;
      const pts = trail(g, 1e9);
      const [p, q] = (step > 0 ? [pts[0]!, pts[pts.length - 1]!] : [pts[pts.length - 1]!, pts[0]!]).map(of) as [P2, P2];
      if (!(q[0] < p[0] - near * 10)) break;
      if (g.kind === 'line' && (!wall || p[0] - q[0] > wall[0][0] - wall[1][0])) wall = [p, q];
      rim = q;
    }
    return { rim, wall };
  };
  const sides = [climb(1), climb(-1)].filter((c) => c.rim[0] < L - near * 10);
  if (!sides.length) return { wants, missed: 1 };
  // 낮은 쪽 벽까지가 깊이다
  const low = sides.reduce((m, c) => (c.rim[0] > m.rim[0] + near * 10 ? c : m));
  const foot = low.wall?.[0] ?? [L, low.rim[1]];
  wants.push({ key: 'depth', a: at(...low.rim), b: at(L, foot[1]), w: u, value: L - low.rim[0] });
  const mid = (t[0] + t[1]) / 2;
  const [floor, under] = cast(at(L - near * 4, mid + (t[1] - t[0]) * 0.0137), u, segs, 0);
  if (!x.shut && floor && under?.line) {
    const thick = under.t - floor.t;
    const o2 = at(L, mid + (t[1] - t[0]) * 0.0137);
    const [low2, high] = [Math.min(...t), Math.max(...t)].map((x2) => x2 - mid - (t[1] - t[0]) * 0.0137) as P2;
    const [p, q] = facing(o2, u, v, thick, segs, near * 10) ?? [0, 0];
    const [from, to] = [Math.max(p, low2 * 0.9), Math.min(q, high * 0.9)];
    wants.push({ key: 'floor', a: add(o2, v, from), b: add(add(o2, v, from), u, thick), w: u, value: thick, run: by(v, to - from) });
  }
  // 벽의 두께: 얇은 쪽. 주머니 폭의 반보다 두꺼운 것은 벽이 아니라 몸이다
  const walls = sides.flatMap(({ wall }) => {
    if (!wall || Math.abs(wall[0][1] - wall[1][1]) > near * 10) return [];
    const way = wall[0][1] > mid ? 1 : -1;
    const s = (wall[0][0] + wall[1][0]) / 2;
    const d: P2 = [v[0] * way, v[1] * way];
    const [inner, outer] = cast(at(s, wall[0][1] - way * near * 4), d, segs, 0);
    if (!inner || !outer?.line) return [];
    const thick = outer.t - inner.t;
    const [p, q] = facing(at(s, wall[0][1]), d, u, thick, segs, near * 10) ?? [0, 0];
    return [{ s: [Math.max(Math.min(wall[0][0], wall[1][0]), s + p), Math.min(Math.max(wall[0][0], wall[1][0]), s + q)] as P2, t: wall[0][1], way, wide: thick }];
  });
  const thin = walls.reduce<(typeof walls)[number] | null>((m, w) => (!m || w.wide < m.wide - near * 10 ? w : m), null);
  if (thin && thin.wide <= Math.abs(t[1] - t[0]) / 2) wants.push({ key: 'wall', a: at(thin.s[0], thin.t), b: at(thin.s[0], thin.t + thin.way * thin.wide), w: v, value: thin.wide, run: by(u, thin.s[1] - thin.s[0]) });
  return { wants, missed: 0 };
}

/** 벽과 바닥의 두께는 한 자리에서 잰다. 벽은 관이면 가장 긴 데, 주머니면 얇은 쪽에서 잰다: 단의 높이나 주머니의 자리가 바뀌면 앞 판에서는 다른 벽을 쟀을 수 있다. 같은 쪽이고 두 구간이 반 넘게 겹칠 때만 같은 벽이다(595차) */
export function sameSpan(now: Want, old: Want): boolean {
  if ((now.key !== 'wall' && now.key !== 'floor') || !now.run || !old.run) return true;
  if (dot([now.b[0] - now.a[0], now.b[1] - now.a[1]], [old.b[0] - old.a[0], old.b[1] - old.a[1]]) < 0) return false;
  const l = Math.hypot(...now.run);
  if (!(l > 0)) return true;
  const u: P2 = [now.run[0] / l, now.run[1] / l];
  const [[a, b], [c, d]] = [now, old].map((w) => { const t = dot(w.a, u); const e = t + dot(w.run!, u); return [Math.min(t, e), Math.max(t, e)]; }) as [P2, P2];
  return Math.min(b, d) - Math.max(a, c) > 0.5 * Math.max(b - a, d - c);
}
/** 이미 놓인 것들의 바탕(종이 mm). 한 번 만들어 치수마다 더해 간다 */
export interface Ground {
  field: Field;
  straight: { a: P2; b: P2 }[];
  /** 벗어나지 않을 상자와, 들어가지 않을 다른 그림의 상자들 */
  room: readonly number[];
  shun: readonly (readonly number[])[];
  /** 도면 좌표 ↔ 종이 mm */
  paper: number;
  dec: number;
  /** 도면에 적힌 길이 ÷ 실물(상세 그림이면 그 배율) */
  zoom?: number;
  /** 앞 값을 함께 적은 긴 글의 너비(글자 높이의 배수 — PDF. 없으면 DXF의 어림) */
  broad?: (text: string) => number;
  /** 놓아 보기: 여기 든 것도 함께 피하고, 놓은 것은 바탕이 아니라 여기에만 적는다. 모두 놓였으면 keep이 바탕에 옮긴다 */
  trial?: { field: Field; straight: { a: P2; b: P2 }[]; done: ((g: Pick<Ground, 'field' | 'straight'>) => void)[] };
}
/** 놓아 볼 바탕 */
export const trying = (g: Ground): Ground => ({ ...g, trial: { field: new Field(g.field.cell), straight: [], done: [] } });
/** 놓아 본 것들을 바탕에 옮긴다 */
export const keep = (g: Ground): void => {
  for (const f of g.trial?.done ?? []) f(g);
};
export function groundOf(art: readonly Seg[], bars: readonly (readonly [P2, P2])[], words: readonly (readonly number[])[], rest: Pick<Ground, 'room' | 'shun' | 'paper' | 'dec' | 'zoom' | 'broad'>): Ground {
  const { paper } = rest;
  const g: Ground = { field: new Field(STYLE.text / 5), straight: [], ...rest };
  const go = (p: P2): P2 => [p[0] / paper, p[1] / paper];
  for (const s of art) {
    const pts = trail(s, g.field.cell * 2 * paper).map(go);
    for (let i = 1; i < pts.length; i++) {
      g.field.line(pts[i - 1]!, pts[i]!, ART);
      if (s.kind === 'line') g.straight.push({ a: pts[i - 1]!, b: pts[i]! });
    }
  }
  for (const [a, b] of bars) {
    g.field.line(go(a), go(b), LEADER);
    g.straight.push({ a: go(a), b: go(b) });
  }
  for (const w of words) g.field.fill(w.map((v) => v / paper), WRITING);
  return g;
}

const { text: TALL, arrow: ARROW, gap: GAP, exo: EXO, exe: EXE } = STYLE;
/** 글 둘레에 비울 틈, 두 점에서 치수선까지 볼 거리들(종이 mm) */
const CLEAR = 0.65;
const LEVELS = [5, 7, 9, 11, 13, 16, 19, 22, 26, 30, 35, 41, 48];
/** 나란한 선과 이만큼 안에 붙어 이보다 길게 가면 겹친 것이다 */
const BESIDE = 1.5;
const LONG = 0.5;
/** 자리의 값: 보조선이 필요한 것, 글이 화살촉 밖으로 나가는 것, 그림 선을 하나 지나는 것, 먼저 볼 쪽이 아닌 것 */
const [POSTS, OUT, OVER, WRONG] = [2, 3, 1.5, 4];

/** 치수 하나를 놓는다. 놓을 데가 없으면 null. 놓으면 바탕에 더한다. 앞 값까지 적을 자리가 없으면 지금 값만 */
export const placeDim = ({ was, ...x }: Want, g: Ground): Dim | null => (was === undefined ? null : seatDim({ ...x, was }, g)) ?? seatDim(x, g);
function seatDim(x: Want, g: Ground): Dim | null {
  const { room, shun, paper, dec, trial } = g;
  const straight = trial ? [...g.straight, ...trial.straight] : g.straight;
  const hits = (a: P2, b: P2, mask: number): boolean => g.field.hits(a, b, mask) || !!trial?.field.hits(a, b, mask);
  const zoom = g.zoom ?? 1;
  const sign = x.round ? 'Ø' : '';
  const was = x.was === undefined ? '' : wasText(sign, x.was, dec);
  const text = `${sign}${dimText(x.value, dec)}${was}`;
  const long = was && g.broad ? g.broad(text) * TALL : wide(text);
  const value = Math.abs(dot([x.b[0] - x.a[0], x.b[1] - x.a[1]], x.w)) / paper;
  const { w } = x;
  const q: P2 = [-w[1], w[0]];
  const [a, b] = [x.a, x.b].map((p): P2 => [p[0] / paper, p[1] / paper]) as [P2, P2];
  const [ta, qa, tb, qb] = [dot(a, w), dot(a, q), dot(b, w), dot(b, q)];
  const at = (t: number, s: number): P2 => [w[0] * t + q[0] * s, w[1] * t + q[1] * s];
  const box = room.map((v) => v / paper);
  const holds = ([px, py]: P2): boolean => px >= box[0]! && py >= box[1]! && px <= box[2]! && py <= box[3]!;
  const turn0 = Math.atan2(w[1], w[0]);
  const turn = turn0 > Math.PI / 2 + 1e-9 ? turn0 - Math.PI : turn0 <= -Math.PI / 2 + 1e-9 ? turn0 + Math.PI : turn0;
  const read: P2 = [Math.cos(turn), Math.sin(turn)];
  const rise: P2 = [-read[1], read[0]];
  const fits = value >= long + 2 * GAP;
  const arrows = value >= 2 * ARROW + 2 * GAP;
  /** 글을 치수선 밖에 둘 때 화살촉에서 나가는 만큼. 앞 값까지 적은 긴 글은 안에 들어도 막히면 밖을 본다 */
  const out = (arrows ? ARROW : 2 * ARROW) + GAP + long;
  /** 치수선의 자리들: 구멍 안(보조선 없이)과 바깥 */
  const levels: { s: number; cost: number }[] = [];
  const [low, high] = [Math.min(qa, qb), Math.max(qa, qb)];
  /** 벽을 따라 옮길 수 있는 데의 두 끝 */
  const ends: P2 = [qa, qa + (x.run ? dot(x.run, q) / paper : 0)];
  if (x.run) {
    const way = ends[1] < ends[0] ? -1 : 1;
    for (const k of [0.5, 0.35, 0.65, 0.2, 0.8, 0.1, 0.9]) levels.push({ s: ends[0] + (ends[1] - ends[0]) * k, cost: Math.abs(k - 0.5) * 2 });
    for (const [i, d] of LEVELS.entries()) levels.push({ s: ends[0] - way * d, cost: POSTS + 2 + i }, { s: ends[1] + way * d, cost: POSTS + 4 + i });
  } else
    for (const [i, d] of LEVELS.entries())
      for (const side of [1, -1] as const) levels.push({ s: side > 0 ? high + d : low - d, cost: POSTS + i + (x.side && x.side !== side ? WRONG : 0) });
  let best: { cost: number; dim: Dim; lines: [P2, P2][]; corners: P2[]; tips: P2[][] } | null = null;
  const inside = (s: number): boolean => !!x.run && s >= Math.min(...ends) - 1e-6 && s <= Math.max(...ends) + 1e-6;
  for (const { s, cost } of levels)
    for (const way of !fits ? [1, -1] : was ? [0, 1, -1] : [0]) {
      const reach = way ? out : 0;
      if (best && cost >= best.cost) continue;
      const [t0, t1] = [Math.min(ta, tb), Math.max(ta, tb)];
      const lines: [P2, P2][] = [];
      if (!inside(s)) for (const [t, own] of [[ta, qa], [tb, qb]] as const) {
        // 옮길 수 있으면 치수선에 가까운 끝에서
        const from = x.run && Math.abs(s - ends[1]) < Math.abs(s - ends[0]) ? ends[1] : own;
        const side = Math.sign(s - from) || 1;
        if (Math.abs(s - from) > EXO + EXE) lines.push([at(t, from + side * EXO), at(t, s + side * EXE)]);
      }
      const posts = lines.length;
      if (arrows) lines.push([at(t0 + ARROW - (way < 0 ? ARROW + reach : 0), s), at(t1 - ARROW + (way > 0 ? ARROW + reach : 0), s)]);
      else lines.push([at(t0, s), at(t1, s)], [at(t0 - ARROW, s), at(t0 - (way < 0 ? Math.max(2 * ARROW, reach) : 2 * ARROW), s)], [at(t1 + ARROW, s), at(t1 + (way > 0 ? Math.max(2 * ARROW, reach) : 2 * ARROW), s)]);
      const tips = ([[t0, arrows ? 1 : -1], [t1, arrows ? -1 : 1]] as const).map(([t, d]): [P2, P2, P2] => [at(t, s), at(t + d * ARROW, s + ARROW / 6), at(t + d * ARROW, s - ARROW / 6)]);
      // 글의 가운데: 치수선 위로 띄운다. 안에 들면 가운데, 넓으면 중심선을 비켜 반쪽에도
      const seats = way ? [way > 0 ? t1 + reach - long / 2 : t0 - reach + long / 2] : value > 2 * (long + 2 * GAP + ARROW) ? [(t0 + t1) / 2, t0 + value * 0.25, t0 + value * 0.75] : [(t0 + t1) / 2];
      for (const [i, t] of seats.entries()) {
        const mid = at(t, s);
        const c: P2 = [mid[0] + rise[0] * (GAP + TALL / 2), mid[1] + rise[1] * (GAP + TALL / 2)];
        const corner = (m: number, n: number): P2 => [c[0] + read[0] * m + rise[0] * n, c[1] + read[1] * m + rise[1] * n];
        const [hw, hh] = [long / 2 + CLEAR, TALL / 2 + CLEAR / 2];
        const corners = [corner(-hw, -hh), corner(hw, -hh), corner(hw, hh), corner(-hw, hh)];
        if (![...corners, ...lines.flat(), ...tips.flat()].every(holds)) continue;
        if (corners.some((p) => shun.some((r) => p[0] > r[0]! / paper && p[0] < r[2]! / paper && p[1] > r[1]! / paper && p[1] < r[3]! / paper))) continue;
        let blocked = false;
        for (let y = -hh; !blocked; y = Math.min(hh, y + 0.4)) {
          blocked = hits(corner(-hw, y), corner(hw, y), ART | WRITING | LEADER);
          if (y >= hh) break;
        }
        if (blocked || lines.some(([m, n]) => hits(m, n, WRITING)) || tips.some(([p, m, n]) => hits(m, n, WRITING | LEADER) || hits(add(p, [m[0] / 2 + n[0] / 2 - p[0], m[1] / 2 + n[1] / 2 - p[1]], 0.3), [(m[0] + n[0]) / 2, (m[1] + n[1]) / 2], WRITING | LEADER))) continue;
        // 치수선이 나란한 선에 붙으면 읽히지 않는다(보조선은 벽을 늘인 것이라 괜찮다)
        const main = lines.slice(posts);
        if (straight.some((o) => main.some(([m, n]) => alongside(m, n, o.a, o.b, BESIDE) > LONG))) continue;
        const over = straight.filter((o) => lines.some(([m, n]) => cut(m, n, o.a, o.b))).length;
        const total = cost + i * 0.5 + (way ? OUT : 0) + Math.min(over, 8) * OVER;
        if (best && total >= best.cost) continue;
        const back = (p: P2): P2 => [p[0] * paper, p[1] * paper];
        best = { cost: total, lines, corners, tips, dim: { a: x.a, b: x.b, at: back(at(tb, s)), upright: false, mid: back(c), value: x.value, text, ...(was ? { was } : {}), lines: lines.map((l) => l.map(back) as [P2, P2]), tips: tips.map((l) => l.map(back) as [P2, P2, P2]), tilt: turn, ...(zoom === 1 ? {} : { zoom }) } };
      }
    }
  if (!best) return null;
  const { dim, lines, corners, tips } = best;
  const write = ({ field, straight: list }: Pick<Ground, 'field' | 'straight'>): void => {
    for (const [m, n] of lines) {
      field.line(m, n, ART);
      list.push({ a: m, b: n });
    }
    for (const [p, m, n] of tips) for (const [i, j] of [[p, m], [m, n], [n, p]] as [P2, P2][]) field.line(i, j, LEADER);
    const [c0, c1, c2, c3] = corners as [P2, P2, P2, P2];
    for (let k = 0; k <= 1; k += 0.1) field.line(add(c0, [c3[0] - c0[0], c3[1] - c0[1]], k), add(c1, [c2[0] - c1[0], c2[1] - c1[1]], k), WRITING);
  };
  write(trial ?? g);
  trial?.done.push(write);
  return dim;
}
/** 두 토막이 가로질러 만나는지(끝이 닿기만 한 것은 아니다) */
function cut(a: P2, b: P2, c: P2, d: P2): boolean {
  const side = (p: P2, q: P2, r: P2): number => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return side(a, b, c) * side(a, b, d) < -1e-9 && side(c, d, a) * side(c, d, b) < -1e-9;
}
