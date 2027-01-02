/**
 * 끼움 찾기(591차 — 순수, DOM 없음. 검사 워커 check.worker.ts가 화면 밖에서 돌린다): 조립에서 한 축에 놓인 축(바깥 원기둥)과 구멍(안쪽 원기둥)의 짝, 맞댄 두 구멍의 짝을 찾아
 * 지름과 두 축이 어긋난 거리를 잰다. 값은 삼각형이 아니라 면의 식에서 나온다(높이만 그물에서 읽는다).
 *
 * - 벽: 면 표의 원기둥을 같은 축 · 반지름 · 안팎끼리 이은 것. 안쪽 벽은 가장 넓은 빈 각이 210°까지(반쪽 베어링 집 · 반원 홈), 바깥 벽은 170°까지(D 자로 깎은 축)다.
 *   그래서 네 귀를 둥글린 토막과 주머니는 축도 구멍도 아니다. 마주 보는 두 반원 벽은 장공 하나로 읽고, 어긋남은 장공의 가운데 선에서 잰다
 * - 짝: 두 축이 5° 안으로 나란하고, 함께 지나는 높이의 두 끝에서 저마다 상대의 원 안에 든다. 볼트가 구멍의 한쪽으로 밀렸거나 벽을 파고들어도 짝이고, 큰 구멍 속에 비켜선 핀은 아니다
 * - 빼는 것: ① 두 벽 사이에 다른 벽이 있다(관 속의 관) ② 이어진 단 가운데 더 꼭 맞는 단에도 들었다(카운터보어를 지나는 자루, 안쪽 홈을 지나는 축)
 *   ③ 사이에 끼운 부품이 있다(부싱 · 베어링 — 축과 하우징은 짝이 아니다) ④ 축이 구멍 지름의 반보다 가늘다(수만 센다) ⑤ 지름이 겹치는데 그 자리에 축의 살이 없다(속이 빈 통)
 * - 맞댄 구멍: 두 입구가 마주 보고 구멍 반지름보다 가깝거나, 한 축이 잇달아 지난다. 입구는 구멍 표(holes.ts)가 찾은 것이라 막힌 바닥은 입구가 아니다. 부싱을 끼운 구멍은 부싱의 구멍이 대신한다
 *
 * 일의 양: 형상마다 삼각형 한 번(그리고 구멍 찾기), 벽마다 상자 나무에서 축이 걸치는 것만. 거르는 셈은 한 벽에 걸친 짝끼리만 견준다. 살이 있는지는 지름이 겹친 짝마다 축 부품의 삼각형 한 번
 */
import { shapeKind } from '../facekind';
import { findHoles, type HoleResult, type HoleShape } from './holes';
import { Boxes } from './project';

export type V3 = [number, number, number];
/** 놓인 그물 하나: 몇 번째 형상인지와 세계 변환 */
export interface FitSeat {
  shape: number;
  matrix?: readonly number[];
  origin?: readonly number[];
}
/** 검사 워커에 보내는 것과 받는 것 */
export interface FitRequest {
  id: number;
  type: 'fits';
  shapes: HoleShape[];
  seats: FitSeat[];
}
export interface FitResponse {
  id: number;
  type: 'fits';
  result: FitResult;
}
export interface Fit {
  /** 축과 구멍 · 맞댄 구멍끼리 */
  kind: 'pin' | 'holes';
  /** 축(맞댄 구멍이면 첫째 구멍)과 구멍의 자리 차례 */
  a: number;
  b: number;
  /** 지름(장면 단위). 장공이면 폭 */
  da: number;
  db: number;
  /** 두 축이 어긋난 거리: 함께 지나는 높이에서 가장 먼 것 */
  off: number;
  /** 두 축의 각(도) */
  tilt: number;
  /** 함께 지나는 길이. 맞댄 구멍이면 두 입구 사이의 거리(겹쳤으면 음수) */
  len: number;
  /** 가운데 점과 구멍의 축 */
  at: V3;
  dir: V3;
  /** 강조할 면들(제 형상의 면 번호) */
  fa: number[];
  fb: number[];
  /** a가 장공(1), b가 장공(2) */
  slot: number;
  /** 구멍이 반쪽 벽이다 */
  half?: true;
}
export interface FitResult {
  list: Fit[];
  /** 구멍 지름의 반보다 가늘어 짝으로 치지 않은 자리 */
  loose: number;
  /** 삼각형 면뿐이거나 비틀어 놓아 읽지 못한 자리 */
  unread: number;
}

const TURN = 2 * Math.PI;
/** 한 줄로 볼 각과, 짝으로 볼 두 축의 각 */
const PARALLEL = 1e-4;
const LEAN = Math.sin((5 * Math.PI) / 180);
/** 가장 넓은 빈 각: 안쪽 벽 · 바깥 벽 */
const HOLE_GAP = (210 * Math.PI) / 180;
const PIN_GAP = (170 * Math.PI) / 180;
/** 반지름이 같다고 볼 몫 */
const SAME = 1e-6;

export const dot = (a: ArrayLike<number>, b: ArrayLike<number>): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const sub = (a: ArrayLike<number>, b: ArrayLike<number>): V3 => [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!];
/** a + b·k */
export const along = (a: V3, b: V3, k: number): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const len = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
export const unit = (a: V3): V3 => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
/** a에 수직인 성분 */
export const across = (p: V3, a: V3): V3 => along(p, a, -dot(p, a));
const rootOf = (up: Int32Array, i: number): number => {
  while (up[i] !== i) i = up[i] = up[up[i]!]!;
  return i;
};

/** 원기둥 벽 하나 */
export interface Wall {
  /** 축 위의 점과 방향, 높이(점에서 잰 것) */
  o: V3;
  a: V3;
  lo: number;
  hi: number;
  r: number;
  /** 구멍의 벽인지 */
  hole: boolean;
  /** 같은 부품에서 축이 같은 벽끼리 같은 번호 */
  line: number;
  faces: number[];
  /** 장공이면 다른 끝의 축까지 */
  slot?: V3;
  half?: true;
  /** 벽이 덮지 않은 가장 넓은 각(라디안). 온 바퀴면 0에 가깝다(629차 — gland.ts) */
  gap?: number;
}
/** 구멍의 입구 하나 */
export interface Mouth {
  at: V3;
  out: V3;
  r: number;
  /** 593차: 여는 쪽의 지름의 반(단이나 모따기가 있으면 r보다 넓다) */
  wide: number;
  depth: number;
  faces: number[];
  /** 그 구멍 벽들의 축 번호 */
  line: number;
  slot?: V3;
  /** 장공의 끝에서 바깥으로 살짝 나간 자리(형상의 좌표). 살 속이면 막힌 바닥이라 입구가 아니다. 떨어져 있는 것과 맞댈 때만 본다 */
  tip?: V3;
}
export interface Shape {
  walls: Wall[];
  mouths: Mouth[];
  unread: boolean;
}

/** 직선(점과 방향)들을 같은 것끼리 묶어 번호로. 기준점에서 내린 발을 수 하나로 바꿔 늘어놓고 곁의 것만 견준다 */
export function lines(list: readonly { o: V3; a: V3 }[], from: V3, near: number): Int32Array {
  const foot = list.map(({ o, a }) => across(sub(o, from), a));
  const key = foot.map((f) => f[0] * 0.618034 + f[1] * 0.754878 + f[2] * 0.56984);
  const order = list.map((_, i) => i).sort((p, q) => key[p]! - key[q]!);
  const up = Int32Array.from(list, (_, i) => i);
  order.forEach((i, n) => {
    for (let m = n + 1; m < order.length && key[order[m]!]! - key[i]! <= 2 * near; m++) {
      const j = order[m]!;
      if (rootOf(up, i) !== rootOf(up, j) && len(cross(list[i]!.a, list[j]!.a)) < PARALLEL && len(sub(foot[i]!, foot[j]!)) <= near) up[rootOf(up, j)] = rootOf(up, i);
    }
  });
  return up.map((_, i) => rootOf(up, i));
}

/** 형상 하나의 벽과 입구. found를 주면 구멍을 찾지 않고 그것을 쓴다(벽만 볼 때 — gland.ts) */
export function readShape(s: HoleShape, found: Pick<HoleResult, 'holes' | 'bent' | 'unread'> = findHoles(s)): Shape {
  const { positions: P, indices: I, triStart, params } = s;
  const vert = (t: number): V3 => {
    const v = (I ? I[t]! : t) * 3;
    return [P[v]!, P[v + 1]!, P[v + 2]!];
  };
  const { holes: straight, bent = [], unread } = found;
  // 굽힌 관의 끝에도 마개나 이음관을 끼운다(604차)
  const holes = [...straight, ...bent];
  const out: Shape = { walls: [], mouths: [], unread: !!unread };
  const own: { f: number; o: V3; a: V3; r: number; hole: boolean }[] = [];
  for (let f = 0; f < s.kinds.length; f++) {
    if (triStart[f + 1]! <= triStart[f]! || shapeKind(s, f, s.faceNames) !== 'cylinder') continue;
    const o: V3 = [params[f * 8 + 5]!, params[f * 8 + 6]!, params[f * 8 + 7]!];
    const a = unit([params[f * 8 + 2]!, params[f * 8 + 3]!, params[f * 8 + 4]!]);
    // 면이 축을 보면 구멍의 벽이다
    let sum = 0;
    for (let t = triStart[f]! * 3; t < triStart[f + 1]! * 3; t += 3) {
      const [p, q, r] = [vert(t), vert(t + 1), vert(t + 2)];
      sum += dot(cross(sub(q, p), sub(r, p)), across(sub([(p[0] + q[0] + r[0]) / 3, (p[1] + q[1] + r[1]) / 3, (p[2] + q[2] + r[2]) / 3], o), a));
    }
    own.push({ f, o, a, r: params[f * 8]!, hole: sum < 0 });
  }
  if (!own.length) return out;
  const [lo, hi]: [V3, V3] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  for (let i = 0; i < P.length; i++) {
    lo[i % 3] = Math.min(lo[i % 3]!, P[i]!);
    hi[i % 3] = Math.max(hi[i % 3]!, P[i]!);
  }
  const size = len(sub(hi, lo)) || 1;
  const from = lo.map((v, k) => (v + hi[k]!) / 2) as V3;
  const near = size * 1e-5;
  const line = lines(own, from, near);
  const groups = new Map<number, typeof own>();
  own.forEach((x, i) => {
    const had = groups.get(line[i]!);
    if (had) had.push(x);
    else groups.set(line[i]!, [x]);
  });
  /** 반원 벽과 둥근 쪽의 가운데 방향 */
  const halves: { w: Wall; u: V3 }[] = [];
  let no = 0;
  for (const list of groups.values()) {
    const { o, a } = list[0]!;
    const x = unit(cross(a, Math.abs(a[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0]));
    const y = cross(a, x);
    const spans = list.map((q) => {
      let [z0, z1] = [Infinity, -Infinity];
      const arcs: [number, number][] = [];
      for (let t = triStart[q.f]! * 3; t < triStart[q.f + 1]! * 3; t += 3) {
        const at = [0, 1, 2].map((c) => {
          const d = sub(vert(t + c), o);
          const z = dot(d, a);
          z0 = Math.min(z0, z);
          z1 = Math.max(z1, z);
          return Math.atan2(dot(d, y), dot(d, x));
        });
        const by = at.map((v) => v - at[0]! - TURN * Math.round((v - at[0]!) / TURN));
        const [p, w] = [at[0]! + Math.min(...(by as V3)), Math.max(...(by as V3)) - Math.min(...(by as V3))];
        arcs.push([p - TURN * Math.floor(p / TURN), w]);
      }
      return { ...q, z0, z1, arcs };
    });
    spans.sort((p, q) => Number(p.hole) - Number(q.hole) || p.r - q.r || p.z0 - q.z0);
    for (let i = 0, j = 0; i < spans.length; i = j) {
      const first = spans[i]!;
      let top = first.z1;
      for (j = i + 1; j < spans.length; j++) {
        const q = spans[j]!;
        if (q.hole !== first.hole || q.r - first.r > Math.min(near, first.r * 1e-3) || q.z0 > top + near) break;
        top = Math.max(top, q.z1);
      }
      const { gap, mid } = widest(spans.slice(i, j).flatMap((q) => q.arcs));
      const w: Wall = { o, a, lo: first.z0, hi: top, r: first.r, hole: first.hole, line: no, faces: spans.slice(i, j).map((q) => q.f), gap };
      if (w.hole && Math.abs(gap - Math.PI) < 0.1) halves.push({ w, u: along(x.map((v) => -v * Math.cos(mid)) as V3, y, -Math.sin(mid)) });
      else if (gap <= (w.hole ? HOLE_GAP : PIN_GAP)) out.walls.push(w);
    }
    no++;
  }
  // 마주 보는 두 반원 벽은 장공 하나다: 두 축을 잇는 직선 위에서 서로 바깥을 볼 때
  const middle = halves.map(({ w, u }) => ({ o: along(w.o, w.a, (w.lo + w.hi) / 2), a: u }));
  const rows = new Map<number, number[]>();
  lines(middle, from, near).forEach((k, i) => rows.set(k, [...(rows.get(k) ?? []), i]));
  const used = new Set<number>();
  for (const row of rows.values()) {
    const u = middle[row[0]!]!.a;
    const at = (i: number): number => dot(sub(middle[i]!.o, middle[row[0]!]!.o), u);
    row.sort((p, q) => at(p) - at(q));
    for (let k = 0; k + 1 < row.length; k++) {
      const [i, j] = [row[k]!, row[k + 1]!];
      const [p, q] = [halves[i]!, halves[j]!];
      const same = Math.abs(p.w.r - q.w.r) <= near && len(cross(p.w.a, q.w.a)) < PARALLEL && Math.abs(p.w.hi - p.w.lo - (q.w.hi - q.w.lo)) <= 0.1 * (p.w.hi - p.w.lo);
      if (used.has(i) || !same || dot(p.u, u) > 0 || dot(q.u, u) < 0 || at(j) - at(i) <= near) continue;
      used.add(i).add(j);
      const slot = along([0, 0, 0], u, at(j) - at(i));
      const w: Wall = { ...p.w, faces: [...p.w.faces, ...q.w.faces], slot };
      out.walls.push(w);
      for (const side of [-1, 1] as const) {
        const end = along(w.o, w.a, side < 0 ? w.lo : w.hi);
        out.mouths.push({ at: end, out: along([0, 0, 0], w.a, side), r: w.r, wide: w.r, depth: w.hi - w.lo, faces: w.faces, line: w.line, slot, tip: along(along(end, slot, 0.4871), w.a, side * Math.max(near, w.r * 1e-3)) });
      }
    }
  }
  halves.forEach(({ w }, i) => {
    if (!used.has(i)) out.walls.push({ ...w, half: true });
  });
  const lineOf = new Map(out.walls.flatMap((w) => (w.hole ? w.faces.map((f) => [f, w.line] as const) : [])));
  for (const h of holes) {
    const at = lineOf.get(h.faces.find((f) => lineOf.has(f)) ?? -1) ?? -1;
    h.mouths.forEach((m, i) => out.mouths.push({ at: m.at, out: i ? (h.out.map((v) => 0 - v) as V3) : h.out, r: h.d / 2, wide: m.d / 2, depth: h.depth, faces: h.faces, line: at }));
  }
  return out;
}

/** 호들(처음 각, 너비)이 덮지 않은 가장 넓은 각과 그 가운데 */
function widest(arcs: [number, number][]): { gap: number; mid: number } {
  arcs.sort((p, q) => p[0] - q[0]);
  let end = -Infinity;
  for (const [p, w] of arcs) end = Math.max(end, p + w - TURN);
  let [gap, mid] = [0, 0];
  for (const [p, w] of arcs) {
    if (p - end > gap) [gap, mid] = [p - end, (p + end) / 2];
    end = Math.max(end, p + w);
  }
  return { gap, mid };
}

/** 점(형상의 좌표)이 살 속인지: 비스듬한 광선이 지나는 삼각형의 홀짝 */
export function solidAt({ positions: P, indices: I }: HoleShape, p: V3): boolean {
  const d: V3 = [0.5377, 0.6183, 0.5732];
  let odd = false;
  for (let t = 0, n = I ? I.length : P.length / 3; t < n; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => {
      const v = (I ? I[t + k]! : t + k) * 3;
      return [P[v]! - p[0], P[v + 1]! - p[1], P[v + 2]! - p[2]] as V3;
    }) as [V3, V3, V3];
    const [u, v, w] = [dot(d, cross(a, b)), dot(d, cross(b, c)), dot(d, cross(c, a))];
    if ((u > 0) !== (v > 0) || (v > 0) !== (w > 0)) continue;
    const n3 = cross(sub(b, a), sub(c, a));
    if (dot(a, n3) / dot(d, n3) > 0) odd = !odd;
  }
  return odd;
}

/** 놓인 자리의 변환: 점 · 방향 옮기기와 배율(세 축이 같고 수직이 아니면 0) */
export function placing({ matrix: M, origin = [0, 0, 0] }: FitSeat): { s: number; point: (p: V3) => V3; way: (v: V3) => V3; back: (p: V3) => V3 } {
  const cols = M ? ([0, 4, 8].map((i) => [M[i]!, M[i + 1]!, M[i + 2]!]) as [V3, V3, V3]) : ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as [V3, V3, V3]);
  const move: V3 = M ? [M[12]!, M[13]!, M[14]!] : [0, 0, 0];
  const l = cols.map(len);
  const s = l[0]!;
  const skew = [[0, 1], [1, 2], [2, 0]].some(([i, j]) => Math.abs(dot(cols[i!]!, cols[j!]!)) > 1e-5 * s * s) || l.some((v) => Math.abs(v - s) > 1e-5 * s);
  const way = (v: V3): V3 => along(along(along([0, 0, 0], cols[0], v[0]), cols[1], v[1]), cols[2], v[2]);
  const base = along(way([origin[0]!, origin[1]!, origin[2]!]), move, 1);
  return { s: skew ? 0 : s, point: (p) => along(way(p), base, 1), way, back: (p) => cols.map((c) => dot(c, sub(p, base)) / (s * s)) as V3 };
}

/** 두 끝이 c와 c + v인 토막에서 점 p까지(한 평면 안) */
export const toSeg = (p: V3, c: V3, v?: V3): number => {
  const d = sub(p, c);
  return v ? len(along(d, v, -Math.max(0, Math.min(1, dot(d, v) / dot(v, v))))) : len(d);
};
/** 한 평면에 비춘 두 원(장공)의 가운데 사이 */
function apart(p: V3, u: V3 | undefined, q: V3, v: V3 | undefined): number {
  if (u && v) {
    const n = cross(u, v);
    const d = sub(q, p);
    const l = dot(n, n);
    const [s, t] = [dot(cross(d, v), n) / l, dot(cross(d, u), n) / l];
    if (l > 1e-12 * dot(u, u) * dot(v, v) && s >= 0 && s <= 1 && t >= 0 && t <= 1) return 0;
  }
  return Math.min(toSeg(p, q, v), toSeg(q, p, u), ...(u ? [toSeg(along(p, u, 1), q, v)] : []), ...(v ? [toSeg(along(q, v, 1), p, u)] : []));
}

/** 놓인 벽: 자리 차례와, 축이 같은 벽끼리의 번호(자리마다 다르다) */
interface Placed extends Wall {
  seat: number;
}
interface Pair {
  e: number;
  w: number;
  off: number;
  tilt: number;
  /** 함께 지나는 높이: 구멍의 축에서, 축의 축에서 */
  onW: [number, number];
  onE: [number, number];
}
const share = ([a, b]: readonly [number, number], [c, d]: readonly [number, number]): number => Math.min(b, d) - Math.max(a, c);

export function findFits(shapes: readonly HoleShape[], seats: readonly FitSeat[], onProgress: (done: number, total: number) => void = () => {}): FitResult {
  const total = shapes.length + 1;
  const read = shapes.map((s, i) => {
    onProgress(i, total);
    return readShape(s);
  });
  onProgress(shapes.length, total);
  const out: FitResult = { list: [], loose: 0, unread: 0 };
  const walls: Placed[] = [];
  const mouths: (Mouth & { seat: number; own: Mouth })[] = [];
  const places = seats.map(placing);
  let line = 0;
  seats.forEach((q, seat) => {
    const { s, point, way } = places[seat]!;
    const x = read[q.shape]!;
    if (!s || x.unread) {
      out.unread++;
      return;
    }
    let most = -1;
    for (const w of x.walls) {
      walls.push({ ...w, o: point(w.o), a: unit(way(w.a)), lo: w.lo * s, hi: w.hi * s, r: w.r * s, line: line + w.line, seat, ...(w.slot ? { slot: way(w.slot) } : {}) });
      most = Math.max(most, w.line);
    }
    for (const m of x.mouths) mouths.push({ ...m, at: point(m.at), out: unit(way(m.out)), r: m.r * s, depth: m.depth * s, line: m.line < 0 ? -1 : m.line + line, seat, own: m, ...(m.slot ? { slot: way(m.slot) } : {}) });
    line += most + 1;
  });

  if (!walls.length) return out;
  // ── 축이 서로의 원 안에 든 짝 모두(제 부품 안의 것도 — 거르는 데 쓴다) ──
  const pins = walls.flatMap((w, i) => (w.hole ? [] : [i]));
  const bores = walls.flatMap((w, i) => (w.hole ? [i] : []));
  /** 점들을 감싼 상자의 두 귀 */
  const box = (ends: readonly V3[], more: number): [V3, V3] => {
    const side = (far: 1 | -1): V3 => [0, 1, 2].map((k) => far * ends.reduce((m, p) => Math.max(m, far * p[k]!), -Infinity) + far * more) as V3;
    return [side(-1), side(1)];
  };
  const spine = (w: Wall): V3[] => [w.lo, w.hi].flatMap((h) => {
    const p = along(w.o, w.a, h);
    return w.slot ? [p, along(p, w.slot, 1)] : [p];
  });
  /** 원점에서 먼 조립도 상자 나무(float32)에서 놓치지 않게 */
  const base = walls[0]!.o;
  const flat = ([lo, hi]: [V3, V3]): number[] => [lo[0] - base[0], lo[1] - base[1], hi[0] - base[0], hi[1] - base[1], hi[2] - base[2]].map((v, k) => v + (k < 2 ? -1 : 1) * Math.abs(v) * 1e-6);
  const pairs: Pair[] = [];
  const byPin = new Map<number, Pair[]>();
  const byBore = new Map<number, Pair[]>();
  const put = <K>(m: Map<K, Pair[]>, k: K, p: Pair): void => {
    const had = m.get(k);
    if (had) had.push(p);
    else m.set(k, [p]);
  };
  const tree = new Boxes(Float32Array.from(bores.flatMap((i) => flat(box(spine(walls[i]!), walls[i]!.r)))));
  for (const e of pins) {
    const E = walls[e]!;
    const [p0, p1] = [along(E.o, E.a, E.lo), along(E.o, E.a, E.hi)];
    const [x0, y0, x1, y1] = flat(box([p0, p1], 0)) as [number, number, number, number];
    tree.query(x0, y0, x1, y1, Math.min(p0[2], p1[2]) - base[2] - Math.abs(Math.min(p0[2], p1[2]) - base[2]) * 1e-6, (k) => {
      const w = bores[k]!;
      const W = walls[w]!;
      const least = Math.min(E.r, W.r);
      const lean = len(cross(E.a, W.a));
      if (lean > LEAN) return;
      const [h0, h1] = [dot(sub(p0, W.o), W.a), dot(sub(p1, W.o), W.a)];
      const [a, b] = [Math.max(W.lo, Math.min(h0, h1)), Math.min(W.hi, Math.max(h0, h1))];
      if (!(b - a > least * 1e-3)) return;
      const t = (h: number): number => E.lo + ((E.hi - E.lo) * (h - h0)) / (h1 - h0);
      const off = Math.max(...[a, b].map((h) => toSeg(along(E.o, E.a, t(h)), along(W.o, W.a, h), W.slot)));
      if (off >= least) return;
      const [ta, tb] = [t(a), t(b)];
      const p: Pair = { e, w, off, tilt: (Math.asin(lean) * 180) / Math.PI, onW: [a, b], onE: [Math.min(ta, tb), Math.max(ta, tb)] };
      pairs.push(p);
      put(byPin, e, p);
      put(byBore, w, p);
    });
  }

  // ── ① 두 벽 사이에 다른 벽이 있으면(함께 지나는 높이의 반 넘게) 짝이 아니다 ──
  const near = pairs.filter((p) => {
    const [r, R] = [walls[p.e]!.r, walls[p.w]!.r];
    const [least, most] = [Math.min(r, R) * (1 + SAME), Math.max(r, R) * (1 - SAME)];
    const between = (v: number): boolean => v > least && v < most;
    const half = (x: [number, number]): number => (x[1] - x[0]) / 2;
    return walls[p.e]!.seat !== walls[p.w]!.seat && !byBore.get(p.w)!.some((q) => between(walls[q.e]!.r) && share(q.onW, p.onW) > half(p.onW)) && !byPin.get(p.e)!.some((q) => between(walls[q.w]!.r) && share(q.onE, p.onE) > half(p.onE));
  });
  const live = new Set(near);
  /** 축이 같은 벽 묶음 → 거기서 나가는 짝과 들어오는 짝 */
  const from = new Map<number, Pair[]>();
  for (const p of near) put(from, walls[p.e]!.line, p);
  /** 같은 부품의 두 벽이 단으로 이어졌는지(사이의 모따기 · 원뿔까지) */
  const joined = (p: Wall, q: Wall): boolean => {
    if (p.line !== q.line) return false;
    const h = [q.lo, q.hi].map((v) => dot(sub(along(q.o, q.a, v), p.o), p.a));
    return -share([p.lo, p.hi], [Math.min(...(h as [number, number])), Math.max(...(h as [number, number]))]) <= 2 * Math.abs(p.r - q.r) + p.r * 1e-3;
  };
  const kept = near.filter((p) => {
    const [E, W] = [walls[p.e]!, walls[p.w]!];
    // ② 이어진 단 가운데 더 꼭 맞는 단에도 들었으면
    if (byPin.get(p.e)!.some((q) => live.has(q) && walls[q.w]!.r < W.r * (1 - SAME) && walls[q.w]!.r >= E.r * (1 - SAME) && joined(walls[q.w]!, W))) return false;
    if (byBore.get(p.w)!.some((q) => live.has(q) && walls[q.e]!.r > E.r * (1 + SAME) && walls[q.e]!.r <= W.r * (1 + SAME) && joined(walls[q.e]!, E))) return false;
    // ③ 축에 끼운 부품이(여럿이 겹쳐도) 다시 그 구멍에 들었고, 그 두께의 가운데가 축과 구멍의 사이면
    const seen = new Set([E.line]);
    const todo = (from.get(E.line) ?? []).map((q) => ({ q, inner: walls[q.w]!.r }));
    for (let x = todo.pop(); x; x = todo.pop()) {
      const C = walls[x.q.w]!;
      if (seen.has(C.line) || C.seat === W.seat || C.seat === E.seat) continue;
      seen.add(C.line);
      for (const q of from.get(C.line) ?? []) {
        const mid = (x.inner + walls[q.e]!.r) / 2;
        if (walls[q.w]!.line === W.line && E.r < mid && mid < W.r) return false;
        todo.push({ q, inner: x.inner });
      }
    }
    // ④ 구멍 지름의 반보다 가늘면
    if (E.r < W.r / 2) {
      out.loose++;
      return false;
    }
    // ⑤ 지름이 많이 겹치면 구멍의 벽 바로 바깥에 축의 살이 있어야 한다(적게 겹친 것은 살갗끼리 닿은 것이라 속이 비었어도 짝이다. 삼각형으로 나눈 축은 그만큼 가늘기도 하다)
    if (E.r > W.r * 1.08) {
      const x = unit(cross(W.a, Math.abs(W.a[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0]));
      const y = cross(W.a, x);
      const c = along(W.o, W.a, (p.onW[0] + p.onW[1]) / 2);
      const far = W.r + Math.min(E.r - W.r, 0.1 * W.r) / 2;
      const hits = [0.3, 2.4, 4.5].filter((t) => solidAt(shapes[seats[E.seat]!.shape]!, places[E.seat]!.back(along(along(c, x, far * Math.cos(t)), y, far * Math.sin(t)))));
      if (hits.length < 2) return false;
    }
    return true;
  });

  // ── 같은 두 부품이 같은 축에서 같은 치수로 되풀이되면(안쪽 홈으로 갈린 구멍 · 홈이 난 축) 한 자리 ──
  const same = (a: number, b: number, r: number): boolean => Math.abs(a - b) <= r * 1e-4;
  const spots = new Map<string, { p: Pair; more: Pair[] }[]>();
  const uniq: { p: Pair; more: Pair[] }[] = [];
  for (const p of kept) {
    const [E, W] = [walls[p.e]!, walls[p.w]!];
    const key = `${E.line} ${W.line}`;
    const list = spots.get(key) ?? [];
    const had = list.find(({ p: q }) => same(walls[q.e]!.r, E.r, E.r) && same(walls[q.w]!.r, W.r, E.r) && same(q.off, p.off, E.r) && !walls[q.w]!.slot === !W.slot);
    if (had) had.more.push(p);
    else {
      const x = { p, more: [] };
      uniq.push(x);
      spots.set(key, [...list, x]);
    }
  }
  for (const { p, more } of uniq) {
    const [E, W] = [walls[p.e]!, walls[p.w]!];
    out.list.push({
      kind: 'pin', a: E.seat, b: W.seat, da: 2 * E.r, db: 2 * W.r, off: p.off, tilt: p.tilt,
      len: [p, ...more].reduce((n, q) => n + q.onW[1] - q.onW[0], 0),
      at: along(E.o, E.a, (p.onE[0] + p.onE[1]) / 2), dir: W.a,
      fa: [...new Set([p, ...more].flatMap((q) => walls[q.e]!.faces))], fb: [...new Set([p, ...more].flatMap((q) => walls[q.w]!.faces))],
      slot: W.slot ? 2 : 0, ...(W.half ? { half: true as const } : {}),
    });
  }

  // ── 맞댄 구멍: 마주 보는 두 입구 가운데 서로에게 가장 가까운 것 ──
  const holes = new Map<string, Fit[]>();
  /** p · q는 두 구멍의 축 번호. 같은 두 구멍을 같은 높이에서 이미 적었으면(입구로 찾은 것을 축이 또 지난다) 한 번만 */
  const add = (x: Fit, p: number, q: number): void => {
    const key = p < q ? `${p} ${q}` : `${q} ${p}`;
    const list = holes.get(key) ?? [];
    if (list.some((y) => Math.abs(dot(sub(y.at, x.at), x.dir)) <= Math.min(x.da, x.db) / 2 + Math.abs(x.len) / 2)) return;
    holes.set(key, [...list, x]);
    out.list.push(x);
  };
  // 부싱 · 베어링처럼 제 구멍이 있는 부품을 끼운 구멍은 그 부품의 구멍이 대신한다
  const bored = new Set(bores.map((i) => walls[i]!.line));
  const filled = new Set(kept.flatMap((p) => (bored.has(walls[p.e]!.line) ? [walls[p.w]!.line] : [])));
  const open = mouths.filter((m) => !filled.has(m.line));
  const closed = new Map<Mouth, boolean>();
  /** 장공의 막힌 바닥인지(형상마다 한 번) */
  const shut = ({ own, seat }: (typeof mouths)[number]): boolean => {
    let x = closed.get(own);
    if (x === undefined) closed.set(own, (x = !!own.tip && solidAt(shapes[seats[seat]!.shape]!, own.tip)));
    return x;
  };
  if (open.length) {
    const net = new Boxes(Float32Array.from(open.flatMap((m) => flat(box(m.slot ? [m.at, along(m.at, m.slot, 1)] : [m.at], m.r)))));
    /** 입구마다: 마주 보는 입구들(가까운 것부터, 같은 거리면 반지름이 비슷한 것부터) */
    const best = open.map((m, i) => {
      let top: { j: number; gap: number; off: number; miss: number } | null = null;
      const [x0, y0, x1, y1] = flat(box(m.slot ? [m.at, along(m.at, m.slot, 1)] : [m.at], m.r)) as [number, number, number, number];
      net.query(x0, y0, x1, y1, m.at[2] - base[2] - 2 * m.r, (j) => {
        const q = open[j]!;
        if (j === i || q.seat === m.seat || dot(m.out, q.out) > 0 || len(cross(m.out, q.out)) > LEAN) return;
        const least = Math.min(m.r, q.r);
        const gap = dot(sub(q.at, m.at), m.out);
        if (gap > least || gap < -Math.min(least / 4, Math.min(m.depth, q.depth) / 2)) return;
        // 두 축을 사이의 가운데 높이까지 뻗어 잰다
        const p = along(m.at, m.out, gap / 2);
        const o = along(q.at, q.out, dot(sub(p, q.at), m.out) / dot(q.out, m.out));
        const off = apart(p, m.slot, o, q.slot);
        if (off >= least) return;
        const [far, miss] = [Math.abs(gap), Math.abs(m.r - q.r)];
        // 닿아 있으면 사이에 바닥이 있을 수 없다
        if (far > least * 1e-3 && (shut(m) || shut(q))) return;
        const tie = top && Math.abs(far - Math.abs(top.gap)) <= least * 1e-3;
        if (!top || (tie ? miss < top.miss : far < Math.abs(top.gap))) top = { j, gap, off, miss };
      });
      return top as { j: number; gap: number; off: number; miss: number } | null;
    });
    best.forEach((x, i) => {
      if (!x || i > x.j || best[x.j]?.j !== i) return;
      const [m, q] = [open[i]!, open[x.j]!];
      add({ kind: 'holes', a: m.seat, b: q.seat, da: 2 * m.r, db: 2 * q.r, off: x.off, tilt: (Math.asin(len(cross(m.out, q.out))) * 180) / Math.PI, len: x.gap, at: along(m.slot ? (q.slot ? along(m.at, m.slot, 0.5) : along(q.at, m.out, -x.gap)) : m.at, m.out, x.gap / 2), dir: m.out, fa: m.faces, fb: q.faces, slot: (m.slot ? 1 : 0) | (q.slot ? 2 : 0) }, m.line, q.line);
    });
  }
  // ── 한 축이 잇달아 지나는 두 구멍 ──
  const lined = new Map<number, Pair[]>();
  for (const p of kept) if (!walls[p.w]!.half) put(lined, walls[p.e]!.line, p);
  for (const list of lined.values()) {
    const { o, a } = walls[list[0]!.e]!;
    const row = list
      .map((p) => {
        const W = walls[p.w]!;
        const h = [W.lo, W.hi].map((v) => dot(sub(along(W.o, W.a, v), o), a)) as [number, number];
        return { W, lo: Math.min(...h), hi: Math.max(...h) };
      })
      .sort((p, q) => p.lo + p.hi - q.lo - q.hi);
    for (let i = 0; i + 1 < row.length; i++) {
      const [p, q] = [row[i]!, row[i + 1]!];
      const least = Math.min(p.W.r, q.W.r);
      if (p.W.seat === q.W.seat || q.lo - p.hi < -Math.min(least / 4, (p.hi - p.lo) / 2, (q.hi - q.lo) / 2)) continue;
      const h = (p.hi + q.lo) / 2;
      const at = [p.W, q.W].map((W) => along(W.o, W.a, (h - dot(sub(W.o, o), a)) / dot(W.a, a))) as [V3, V3];
      const off = apart(at[0], p.W.slot, at[1], q.W.slot);
      if (off >= least) continue;
      add({ kind: 'holes', a: p.W.seat, b: q.W.seat, da: 2 * p.W.r, db: 2 * q.W.r, off, tilt: (Math.asin(len(cross(p.W.a, q.W.a))) * 180) / Math.PI, len: q.lo - p.hi, at: along(o, a, h), dir: a, fa: p.W.faces, fb: q.W.faces, slot: (p.W.slot ? 1 : 0) | (q.W.slot ? 2 : 0) }, p.W.line, q.W.line);
    }
  }
  onProgress(total, total);
  return out;
}
