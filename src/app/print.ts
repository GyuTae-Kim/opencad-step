/**
 * 3D 프린트 표의 셈(605차 — 순수, DOM 없음. 워커 print.worker.ts): 바디 하나를 평평한 면마다 바닥에 놓아 보며 닿는 넓이 · 받침 · 다리 · 높이 · 무게중심을 재고, 얇은 벽 · 좁은 틈 · 작은 구멍 · 막힌 빈 속을 찾는다. 뽑힌다거나 안 뽑힌다고 하지 않는다.
 *
 * - 놓는 쪽: 부품이 모두 그 평면의 한쪽에 있는 평평한 면(볼록 껍질에 놓인 면)만이다. 한 평면의 여러 면은 함께 닿는다. 파일의 자세(아래가 −Z)는 닿는 면이 없어도 넣는다
 * - 받침이 드는 면: 바닥과 이루는 각이 넣은 각보다 작은 아랫면. 평면은 통째로, 굽은 면은 각의 경계에서 잘게 나눠 그 몫만. 바닥에 닿은 면은 뺀다
 * - 다리: 수평한 아랫면에서, 받치는 벽에 수직으로 가면 맞은편 벽에도 걸리는 데(넣은 길이까지). 받침과 따로 센다. 한쪽만 걸린 턱과 직각으로 만난 두 벽에 걸친 귀는 다리가 아니다
 * - 받침의 부피: 받침이 드는 면에서 곧장 아래로 부품이나 바닥을 처음 만나는 데까지의 기둥을 더한 것. 기울여 놓은 격자의 자리마다 높이를 재어, 면마다의 참 넓이에 고르게 나눈다. 받침의 속을 성기게 채우는 몫은 모른다
 * - 층 계단: 수평하지도 서 있지도 않은 면은 층마다 계단이 진다. 그 높이(층 × 법선의 위쪽 몫)를 온 겉에 고르게 나눈 값을 층의 두께 1에 대해
 * - 얇은 벽과 좁은 틈은 두께(wall.ts)의 들어가는 공으로 잰다. 틈은 안팎을 바꾼 바디의 두께다
 * 하는 일의 양: 놓는 쪽마다 삼각형 한 바퀴와 격자 자리 4만쯤. 길이는 mm, 자리는 바디의 가운데(b.o)에서 잰다
 */
import { weldExact } from '../analysis';
import { addScaled, cross, dot, len, normalize, scale, sub, type V3 } from '../math';
import { offQuadric } from '../quadric';
import { findHoles, type HoleShape } from './holes';
import { measureWall, type Spot } from './wall';
import { type Body, bodyOf, corners3, type Facet, halves, isFlat, type L3, longest, mix, onFace, poly, shoot, WHOLE } from './wallbody';
import { normalAt as edgeNormal, type Solid, solidOf, type WeldShape } from './weld';

/** 사람이 넣는 것(길이는 장면 단위). null이면 보지 않는다 */
export interface PrintAsk {
  /** 바닥과 이루는 각이 이보다 작은 아랫면에 받침이 든다(도) */
  angle: number;
  /** 다리로 건널 수 있는 길이. null이면 길이와 상관없이 다리로 센다 */
  span: number | null;
  thin: number | null;
  gap: number | null;
  hole: number | null;
}
/** 놓는 쪽 하나 */
export interface Pose {
  /** 바닥을 보는 쪽(부품의 좌표)과 바닥의 높이(그쪽으로 잰 자리) */
  d: V3;
  level: number;
  /** 바닥에 닿는 면들과 넓이 */
  faces: number[];
  touch: number;
  high: number;
  /** 받침이 드는 넓이와 받침의 부피, 다리의 넓이와 그 밑의 부피, 가장 긴 다리 */
  over: number;
  hold: number;
  bridge: number;
  under: number;
  span: number;
  /** 받침이나 다리인 면들 */
  hung: number[];
  /** 무게중심에서 바닥에 닿은 데를 두른 테두리까지(밖이면 음수) */
  stand: number;
  /** 층 계단의 평균 높이 ÷ 층의 두께 */
  stair: number;
  /** 바닥에 비친 그림의 볼록 테두리 xy(반시계) */
  foot: number[];
  /** 파일의 자세 */
  now?: true;
  /** 삼각형마다: 0 그 밖 · 1 닿음 · 2 받침 · 3 다리. 나눈 것은 넓은 쪽 */
  paint: Uint8Array;
}
export interface PrintResult {
  poses: Pose[];
  thin: Spot[];
  gap: Spot[];
  holes: { d: number; deep: number; at: V3; faces: number[] }[];
  /** 막힌 빈 속: 부피와 그 가운데, 면들 */
  voids: { volume: number; at: V3; faces: number[] }[];
  /** 서로 떨어진 덩어리의 수 */
  lumps: number;
  volume: number;
}
export type PrintAnswer = PrintResult | { why: 'mesh' };
type P2 = [number, number];
const DEG = Math.PI / 180;
/** 한 평면으로 볼 거리와 각 */
const FLAT = 2e-3;
const SAME = 1 - 1e-9;
/** 격자의 자리 수 */
const GRID = 40000;
/** 격자를 돌려 놓는 각: 부품의 모서리와 나란하지 않게 */
const TILT = 0.3047;
export const [TOUCH, HOLD, BRIDGE] = [1, 2, 3] as const;

/** 형상 하나를 잰다. down은 파일의 자세에서 아래(부품의 좌표). 길이와 자리는 받은 형상의 좌표로 돌려준다 */
export function readPrint(s: WeldShape & HoleShape & { normals?: Float32Array }, mm: number, ask: PrintAsk, down: V3 | null, onStep: (done: number) => void = () => {}): PrintResult | null {
  const b = bodyOf(s, mm);
  if (!b) return null;
  const by = (v: number | null): number | null => (v === null ? null : v * mm);
  const out = (p: V3): V3 => p.map((v, c) => (v + b.o[c]!) / mm) as V3;
  const spot = (x: Spot): Spot => ({ ...x, d: x.d / mm, p: out(x.p), q: out(x.q), ...(x.area === undefined ? {} : { area: x.area / mm / mm }) });
  const poses = posesOf(b, solidOf(s), mm, { angle: ask.angle, span: by(ask.span) }, down, (v) => onStep(0.5 * v));
  const found = findHoles(s).holes;
  const small = ask.hole === null ? [] : found.filter((q) => q.d < ask.hole! * (1 - 1e-6));
  const thin = ask.thin === null ? [] : measureWall(b, { by: 'ball', thin: ask.thin * mm, thick: null }, (d, n) => onStep(0.5 + (0.25 * d) / n)).thin;
  const air = ask.gap === null ? null : bodyOf(s, mm, true, true);
  // 작은 구멍으로 적은 것은 틈으로 다시 적지 않는다
  const told = new Set(small.flatMap((q) => q.faces));
  const gap = air ? measureWall(air, { by: 'ball', thin: ask.gap! * mm, thick: null }, (d, n) => onStep(0.75 + (0.25 * d) / n)).thin.filter((x) => !(x.faces ?? [x.f, x.g]).every((f) => told.has(f))) : [];
  const { voids, lumps, volume } = shells(b);
  return {
    poses: poses.map((p) => ({ ...p, level: (p.level + dot(b.o, p.d)) / mm, touch: p.touch / mm ** 2, high: p.high / mm, over: p.over / mm ** 2, hold: p.hold / mm ** 3, bridge: p.bridge / mm ** 2, under: p.under / mm ** 3, span: p.span / mm, stand: p.stand / mm, foot: p.foot.map((v) => v / mm) })),
    thin: thin.map(spot), gap: gap.map(spot), holes: small.map((q) => ({ d: q.d, deep: q.depth, at: q.mouths[0]!.at, faces: q.faces })),
    voids: voids.map((v) => ({ ...v, volume: v.volume / mm ** 3, at: out(v.at) })), lumps, volume: volume / mm ** 3,
  };
}

/** 겉을 이어진 조각으로 나눠, 속이 빈 것(부피가 음수)과 떨어진 덩어리를 */
export function shells(b: Body): { voids: PrintResult['voids']; lumps: number; volume: number } {
  const weld = weldExact(Float32Array.from(b.X));
  const up = Int32Array.from({ length: weld.length }, (_, i) => i);
  const root = (i: number): number => {
    for (; up[i] !== i; ) i = up[i] = up[up[i]!]!;
    return i;
  };
  const nt = b.A.length;
  for (let t = 0; t < nt; t++) for (let i = 1; i < 3; i++) up[root(weld[b.I[t * 3]!]!)] = root(weld[b.I[t * 3 + i]!]!);
  const all = new Map<number, { v: number; m: V3; faces: Set<number> }>();
  for (let t = 0; t < nt; t++) {
    const k = root(weld[b.I[t * 3]!]!);
    const x = all.get(k) ?? { v: 0, m: [0, 0, 0] as V3, faces: new Set<number>() };
    const [p, q, r] = corners3(b, t);
    const v = dot(p, cross(q, r)) / 6;
    x.v += v;
    x.m = addScaled(x.m, [p[0] + q[0] + r[0], p[1] + q[1] + r[1], p[2] + q[2] + r[2]], v / 4);
    x.faces.add(b.F[t]!);
    all.set(k, x);
  }
  const list = [...all.values()];
  const some = 1e-9 * b.size ** 3;
  return {
    voids: list.flatMap((x) => (x.v < -some ? [{ volume: -x.v, at: scale(x.m, 1 / x.v), faces: [...x.faces] }] : [])).sort((p, q) => q.volume - p.volume),
    lumps: list.filter((x) => x.v > some).length, volume: list.reduce((n, x) => n + x.v, 0),
  };
}

/** 무게중심 */
function centre(b: Body): V3 {
  let [v, m]: [number, V3] = [0, [0, 0, 0]];
  for (let t = 0; t < b.A.length; t++) {
    const [p, q, r] = corners3(b, t);
    const w = dot(p, cross(q, r)) / 6;
    v += w;
    m = addScaled(m, [p[0] + q[0] + r[0], p[1] + q[1] + r[1], p[2] + q[2] + r[2]], w / 4);
  }
  return v ? scale(m, 1 / v) : m;
}
/** 점들의 볼록 테두리(반시계) */
export function hullOf(pts: readonly P2[]): P2[] {
  const l = [...pts].sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const half = (list: readonly P2[]): P2[] => {
    const out: P2[] = [];
    for (const p of list) {
      for (; out.length > 1; out.pop()) {
        const [a, c] = [out[out.length - 2]!, out[out.length - 1]!];
        if ((c[0] - a[0]) * (p[1] - a[1]) - (c[1] - a[1]) * (p[0] - a[0]) > 1e-12) break;
      }
      out.push(p);
    }
    return out;
  };
  const [low, top] = [half(l), half([...l].reverse())];
  return [...low.slice(0, -1), ...top.slice(0, -1)];
}
/** 점에서 볼록 테두리까지(안이면 +). 테두리가 선이나 점이면 0보다 크지 않다 */
function inset(h: readonly P2[], [x, y]: P2): number {
  if (h.length < 3) return -h.reduce((m, [a, c], i) => {
    const [d, e] = h[(i + 1) % h.length]!;
    const l = (d - a) ** 2 + (e - c) ** 2;
    const u = l > 0 ? Math.min(1, Math.max(0, ((x - a) * (d - a) + (y - c) * (e - c)) / l)) : 0;
    return Math.min(m, Math.hypot(a + (d - a) * u - x, c + (e - c) * u - y));
  }, Infinity);
  let [side, off] = [Infinity, Infinity];
  h.forEach(([a, c], i) => {
    const [d, e] = h[(i + 1) % h.length]!;
    const l = Math.hypot(d - a, e - c);
    if (!(l > 0)) return;
    side = Math.min(side, ((d - a) * (y - c) - (e - c) * (x - a)) / l);
    const u = Math.min(1, Math.max(0, ((x - a) * (d - a) + (y - c) * (e - c)) / l / l));
    off = Math.min(off, Math.hypot(a + (d - a) * u - x, c + (e - c) * u - y));
  });
  return side >= 0 ? side : -off;
}
/** d를 아래로 놓은 자세의 바닥 좌표축(오른손: x × y = 위) */
export function floorAxes(d: V3): [V3, V3] {
  const up = scale(d, -1);
  const x = normalize(cross(Math.abs(up[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0], up));
  return [x, cross(up, x)];
}

export function posesOf(b: Body, x: Solid, mm: number, ask: { angle: number; span: number | null }, down: V3 | null, onStep: (done: number) => void = () => {}): Pose[] {
  const nf = b.q.length;
  const area = new Float64Array(nf);
  for (let t = 0; t < b.A.length; t++) area[b.F[t]!] = area[b.F[t]!]! + b.A[t]!;
  const tol = Math.max(FLAT, 1e-6 * b.size);
  /** 그 평면 너머에 아무것도 없는지 */
  const bears = (d: V3, h: number): boolean => {
    for (let i = 0; i < b.X.length; i += 3) if (b.X[i]! * d[0] + b.X[i + 1]! * d[1] + b.X[i + 2]! * d[2] > h + tol) return false;
    return true;
  };
  const list: { d: V3; now?: true }[] = [];
  b.q.forEach((q, f) => {
    if (q?.kind !== 'plane' || !(area[f]! > 0) || !(len(q.a) > 0.5) || list.some((p) => dot(p.d, q.a) > SAME)) return;
    if (bears(q.a, dot(q.o, q.a))) list.push({ d: q.a });
  });
  // 식이 없는 면(삼각형으로만 적은 부품)은 한 평면에 놓인 삼각형들을 모아 본다. 매끈한 곡면의 삼각형 하나하나는 놓는 쪽이 아니다: 온 겉의 1/100보다 넓을 때만
  const total = area.reduce((n, v) => n + v, 0);
  const loose = new Map<string, { d: V3; h: number; area: number }>();
  for (let t = 0; t < b.A.length; t++) {
    if (b.q[b.F[t]!] || isFlat(b, t)) continue;
    const n: V3 = [b.N[t * 3]!, b.N[t * 3 + 1]!, b.N[t * 3 + 2]!];
    const h = dot(n, corners3(b, t)[0]);
    const key = [...n.map((v) => Math.round(v * 1e4)), Math.round(h / (10 * tol))].join();
    const had = loose.get(key) ?? { d: n, h, area: 0 };
    had.area += b.A[t]!;
    loose.set(key, had);
  }
  for (const { d, h, area: some } of loose.values()) if (some > 0.01 * total && !list.some((p) => dot(p.d, d) > 1 - 1e-6) && bears(d, h)) list.push({ d });
  const own = down && list.find((p) => dot(p.d, down) > SAME);
  if (own) own.now = true;
  else if (down) list.push({ d: down, now: true });
  const mid = centre(b);
  /** 형상의 점을 바디의 자리로 */
  const put = (p: readonly number[]): V3 => [p[0]! * mm - b.o[0], p[1]! * mm - b.o[1], p[2]! * mm - b.o[2]];
  return list.map(({ d, now }, i) => {
    onStep(i / list.length);
    return { ...poseOf(b, x, put, area, total, mid, d, ask, tol), ...(now ? { now } : {}) };
  });
}

/** 칸 하나: 그림의 넓이(바닥에 비친)와 종류 */
interface Piece extends Facet {
  c3: [V3, V3, V3];
  f: number;
}
function poseOf(b: Body, x: Solid, put: (p: readonly number[]) => V3, area: Float64Array, total: number, mid: V3, d: V3, { angle, span }: { angle: number; span: number | null }, tol: number): Omit<Pose, 'now'> {
  const up = scale(d, -1);
  const [ax, ay] = floorAxes(d);
  const flat = (p: V3): P2 => [dot(p, ax), dot(p, ay)];
  let [level, top] = [-Infinity, Infinity];
  for (let i = 0; i < b.X.length; i += 3) {
    const h = b.X[i]! * d[0] + b.X[i + 1]! * d[1] + b.X[i + 2]! * d[2];
    if (h > level) level = h;
    if (h < top) top = h;
  }
  const nf = b.q.length;
  // ── 바닥에 닿는 면 ──
  const onFloor = new Uint8Array(nf);
  let touch = 0;
  b.q.forEach((q, f) => {
    if (q?.kind !== 'plane' || !(area[f]! > 0) || !(dot(q.a, d) > SAME) || Math.abs(dot(q.o, d) - level) > tol) return;
    onFloor[f] = 1;
    touch += area[f]!;
  });
  /** 식이 없는 면에서 바닥에 놓인 삼각형 */
  const lying = (t: number): boolean => !b.q[b.F[t]!] && b.N[t * 3]! * d[0] + b.N[t * 3 + 1]! * d[1] + b.N[t * 3 + 2]! * d[2] > 1 - 1e-6 && corners3(b, t).every((p) => dot(p, d) > level - tol);
  const rest: P2[] = [];
  const all: P2[] = [];
  for (let i = 0; i < b.X.length; i += 3) {
    const p: V3 = [b.X[i]!, b.X[i + 1]!, b.X[i + 2]!];
    all.push(flat(p));
    if (dot(p, d) > level - tol) rest.push(all[all.length - 1]!);
  }
  // ── 누운 아랫면 ──
  const steep = Math.cos((angle - 1e-4) * DEG);
  const pieces: Piece[] = [];
  const paint = new Uint8Array(b.A.length);
  let stairs = 0;
  const floors = new Set<number>([...onFloor.keys()].filter((f) => onFloor[f]));
  /** 굽은 면: 귀마다 바닥과 이루는 각을 재어, 넣은 각의 금에서 자른다. 한 칸에서 법선이 10° 안으로 돌 때까지, 법선이 가장 많이 도는 변에서 먼저 나눈다(가늘고 긴 삼각형을 길이로 잘게 자르지 않게) */
  const settle = (t: number, c: Facet['c'], left = 12): void => {
    const n = c.map((l) => {
      const v = onFace(b, t, l).n;
      return Math.abs(len(v) - 1) < 1e-6 ? v : onFace(b, t, mix(c, [1 / 3, 1 / 3, 1 / 3])).n;
    }) as [V3, V3, V3];
    const turns = [dot(n[0], n[1]), dot(n[1], n[2]), dot(n[2], n[0])];
    const i = turns[0]! <= turns[1]! && turns[0]! <= turns[2]! ? 0 : turns[1]! <= turns[2]! ? 1 : 2;
    if (turns[i]! < 0.985 && left) {
      const [p, q, r] = [c[i]!, c[(i + 1) % 3]!, c[(i + 2) % 3]!];
      const m = p.map((v, k) => (v + q[k]!) / 2) as L3;
      settle(t, [p, m, r], left - 1);
      settle(t, [m, q, r], left - 1);
      return;
    }
    const lean = n.map((v) => Math.acos(Math.min(1, Math.max(-1, dot(v, d)))) - angle * DEG);
    const kept: L3[] = [];
    for (let i = 0; i < 3; i++) {
      const k = (i + 1) % 3;
      if (lean[i]! < 0) kept.push(c[i]!);
      if (lean[i]! < 0 !== lean[k]! < 0) {
        const w = lean[i]! / (lean[i]! - lean[k]!);
        kept.push(c[i]!.map((v, m) => v + (c[k]![m]! - v) * w) as L3);
      }
    }
    for (let i = 2; i < kept.length; i++) {
      const own: Facet['c'] = [kept[0]!, kept[i - 1]!, kept[i]!];
      // 귀는 현이 아니라 곡면 위의 자리로
      pieces.push({ t, c: own, kind: HOLD, c3: own.map((l) => onFace(b, t, l).p) as [V3, V3, V3], f: b.F[t]! });
    }
  };
  for (let t = 0; t < b.A.length; t++) {
    if (isFlat(b, t)) continue;
    const f = b.F[t]!;
    const q = b.q[f];
    const n = q?.kind === 'plane' ? q.a : ([b.D[t * 3]!, b.D[t * 3 + 1]!, b.D[t * 3 + 2]!] as V3);
    const lift = Math.abs(dot(n, d));
    if (lift < SAME) stairs += lift * b.A[t]!;
    if (onFloor[f]) paint[t] = TOUCH;
    else if (lying(t)) {
      paint[t] = TOUCH;
      touch += b.A[t]!;
      floors.add(f);
    }
    else if (!b.bent[f]) {
      if (dot(n, d) > steep) pieces.push({ t, c: WHOLE(), kind: HOLD, c3: corners3(b, t), f });
    } else settle(t, WHOLE());
  }
  // ── 수평한 아랫면은 다리인지 ──
  const level2 = new Map<number, Piece[]>();
  for (const p of pieces) if (!b.bent[p.f] && dot(b.q[p.f]?.kind === 'plane' ? b.q[p.f]!.a : up, d) > SAME) level2.set(p.f, [...(level2.get(p.f) ?? []), p]);
  let longestSpan = 0;
  if (level2.size) {
    const split = bridges(b, x, put, d, flat, level2, steep, span, onFloor);
    longestSpan = split.span;
    const keep = pieces.filter((p) => !level2.has(p.f));
    pieces.length = 0;
    for (const p of [...keep, ...split.pieces]) pieces.push(p);
  }
  const size = (p: Piece): number => len(cross(sub(p.c3[1], p.c3[0]), sub(p.c3[2], p.c3[0]))) / 2;
  const sums = [0, 0, 0, 0];
  const share = new Map<number, [number, number]>();
  for (const p of pieces) {
    const v = size(p);
    sums[p.kind] = sums[p.kind]! + v;
    const s = share.get(p.t) ?? [0, 0];
    s[p.kind === HOLD ? 0 : 1] += v;
    share.set(p.t, s);
  }
  for (const [t, [h, g]] of share) if (h + g > b.A[t]! / 2) paint[t] = h >= g ? HOLD : BRIDGE;
  const { hold, under } = drops(b, pieces, d, level, ax, ay);
  return {
    d, level, faces: [...floors], touch, high: level - top, over: sums[HOLD]!, hold, bridge: sums[BRIDGE]!, under, span: longestSpan, hung: [...new Set(pieces.map((p) => p.f))],
    stand: inset(hullOf(rest), flat(mid)), stair: stairs / total, foot: hullOf(all).flat(), paint,
  };
}
/** 수평한 아랫면들에서 마주 보는 두 벽에 걸린 데를 가른다. 일의 양: 칸마다 테두리의 토막 × 살필 쪽 */
function bridges(b: Body, x: Solid, put: (p: readonly number[]) => V3, d: V3, flat: (p: V3) => P2, faces: ReadonlyMap<number, Piece[]>, steep: number, limit: number | null, onFloor: Uint8Array): { pieces: Piece[]; span: number } {
  /** 이어진 한 평면은 한 천장이다 */
  const up = new Map<number, number>([...faces.keys()].map((f) => [f, f]));
  const root = (f: number): number => (up.get(f) === f ? f : root(up.get(f)!));
  const plane = (f: number, g: number): boolean => faces.has(g) && Math.abs(dot(sub(b.q[f]!.o, b.q[g]!.o), d)) < FLAT;
  /** 천장의 테두리 한 토막 */
  interface Rim {
    a: P2;
    c: P2;
    /** 바깥으로 나가는 쪽과, 벽이 받치는지 */
    n: P2;
    held: boolean;
  }
  const rims = new Map<number, Rim[]>();
  for (const e of x.edges) for (const i of [0, 1] as const) {
    const [f, g] = [e.faces[i]!, e.faces[1 - i]!.f];
    if (!faces.has(f.f)) continue;
    if (plane(f.f, g)) {
      up.set(root(f.f), root(g));
      continue;
    }
    // 이웃 면이 이 모서리에서 아래로 내려가면 벽이 받친다. 접해 이어지는 오목한 둥글림도 내려간다
    const u = 0.5;
    const local = e.at(u);
    const w = cross(edgeNormal(x, g, local), e.tan(u));
    const s = e.faces[1 - i]!.s;
    const inn = normalize([w[0] * s, w[1] * s, w[2] * s]);
    const fall = dot(inn, d);
    const lies = Math.abs(fall) < 0.02 && !!b.bent[g] && b.out[g]! < 0;
    const lean = dot(edgeNormal(x, g, local), d);
    const held = lies || (fall > 0.02 && (lean <= steep || !!onFloor[g]));
    const T = e.tan(u);
    const own = cross(edgeNormal(x, f.f, local), T);
    const list = rims.get(f.f) ?? [];
    rims.set(f.f, list);
    const pts = e.pts.map((p) => flat(put(p)));
    const inward = flat([own[0] * f.s, own[1] * f.s, own[2] * f.s]);
    const along = flat(T);
    const left = along[0] * inward[1] - along[1] * inward[0] > 0;
    for (let k = 1; k < pts.length; k++) {
      const [a, c] = [pts[k - 1]!, pts[k]!];
      const l = Math.hypot(c[0] - a[0], c[1] - a[1]);
      if (l > 0) list.push({ a, c, n: left ? [(c[1] - a[1]) / l, -(c[0] - a[0]) / l] : [-(c[1] - a[1]) / l, (c[0] - a[0]) / l], held });
    }
  }
  const out: Piece[] = [];
  let most = 0;
  const groups = new Map<number, number[]>();
  for (const f of faces.keys()) groups.set(root(f), [...(groups.get(root(f)) ?? []), f]);
  for (const list of groups.values()) {
    const walls = list.flatMap((f) => rims.get(f) ?? []);
    const held = walls.filter((w) => w.held);
    const own = list.flatMap((f) => faces.get(f)!);
    if (held.length < 2) {
      out.push(...own);
      continue;
    }
    // 살필 쪽: 받치는 벽들에 수직인 것(둥근 벽은 고르게 서른둘까지)
    const ways: P2[] = [];
    const every = Math.max(1, Math.floor(held.length / 64));
    for (const { n } of held.filter((_, i) => !(i % every))) if (ways.length < 32 && !ways.some((v) => Math.abs(v[0] * n[0] + v[1] * n[1]) > 0.9995)) ways.push(n);
    // 쪽마다 테두리의 토막을 그 쪽에 수직인 자리로 나눠 담는다: 한 자리에서 만날 수 있는 토막만 본다
    const roads = ways.map((w) => {
      const side = walls.map(({ a, c }) => [a, c].map(([x2, y2]) => y2 * w[0] - x2 * w[1]) as P2);
      const lo = side.reduce((m, q) => Math.min(m, q[0], q[1]), Infinity);
      const hi = side.reduce((m, q) => Math.max(m, q[0], q[1]), -Infinity);
      const n = Math.min(256, 4 * walls.length);
      const by = (hi - lo) / n || 1;
      const bins: number[][] = Array.from({ length: n }, () => []);
      const seat = (v: number): number => Math.min(n - 1, Math.max(0, Math.floor((v - lo) / by)));
      side.forEach(([p, q], k) => {
        for (let v = seat(Math.min(p, q) - 1e-9 * b.size); v <= seat(Math.max(p, q) + 1e-9 * b.size); v++) bins[v]!.push(k);
      });
      return { w, near: (v: number): readonly number[] => bins[seat(v)]! };
    });
    /** 그 자리에서 가장 짧은 다리(없으면 Infinity). any면 한계 안의 것을 하나 찾는 대로 */
    const bridge = (p: P2, any: boolean): number => {
      let least = Infinity;
      for (const { w, near } of roads) {
        // 앞뒤로 처음 만나는 테두리
        let [ahead, behind, h, g] = [Infinity, Infinity, -1, -1];
        for (const k of near(p[1] * w[0] - p[0] * w[1])) {
          const q = walls[k]!;
          const [ex, ey] = [q.c[0] - q.a[0], q.c[1] - q.a[1]];
          const m = w[0] * ey - w[1] * ex;
          if (Math.abs(m) < 1e-12) continue;
          const [ox, oy] = [q.a[0] - p[0], q.a[1] - p[1]];
          const v = (ox * w[1] - oy * w[0]) / m;
          if (v < -1e-9 || v > 1 + 1e-9) continue;
          const at = (ox * ey - oy * ex) / m;
          if (at > 0 && at < ahead) [ahead, h] = [at, k];
          if (at < 0 && -at < behind) [behind, g] = [-at, k];
        }
        if (h < 0 || g < 0 || ahead + behind >= least || !walls[h]!.held || !walls[g]!.held) continue;
        const [m, n] = [walls[h]!.n, walls[g]!.n];
        if (m[0] * n[0] + m[1] * n[1] > -0.5 || m[0] * w[0] + m[1] * w[1] < 0.7 || -(n[0] * w[0] + n[1] * w[1]) < 0.7) continue;
        least = ahead + behind;
        if (any && (limit === null || least <= limit)) return least;
      }
      return least;
    };
    const wide = own.reduce((m, p) => Math.max(m, longest(p.c3)[1]), 0);
    const fine = Math.max(b.size / 512, wide / 256);
    const settle = (p: Piece): void => {
      const l = longest(p.c3)[1];
      const c = p.c3.map(flat) as [P2, P2, P2];
      const m: P2 = [(c[0][0] + c[1][0] + c[2][0]) / 3, (c[0][1] + c[1][1] + c[2][1]) / 3];
      const spots = l > fine ? [m, ...c.map((q): P2 => [q[0] + (m[0] - q[0]) * 1e-3, q[1] + (m[1] - q[1]) * 1e-3])] : [m];
      const got = spots.map((q, i) => bridge(q, i > 0));
      const on = got.map((v) => v < Infinity && (limit === null || v <= limit * (1 + 1e-6)));
      if (l > fine && (l > wide / 6 || on.some((v) => v !== on[0]))) {
        for (const h of halves(b, p)) settle({ ...h, c3: poly(b, h) });
        return;
      }
      if (on[0]) most = Math.max(most, got[0]!);
      out.push({ ...p, kind: on[0] ? BRIDGE : HOLD });
    };
    for (const p of own) settle(p);
  }
  return { pieces: out, span: most };
}

/** 받침과 다리의 칸에서 곧장 아래로 처음 만나는 데까지의 부피 */
function drops(b: Body, pieces: readonly Piece[], d: V3, level: number, ax: V3, ay: V3): { hold: number; under: number } {
  if (!pieces.length) return { hold: 0, under: 0 };
  const [cs, sn] = [Math.cos(TILT), Math.sin(TILT)];
  const u: V3 = [0, 1, 2].map((k) => ax[k]! * cs + ay[k]! * sn) as V3;
  const v: V3 = [0, 1, 2].map((k) => ay[k]! * cs - ax[k]! * sn) as V3;
  const to = (p: V3): V3 => [dot(p, u), dot(p, v), level - dot(p, d)];
  /** 묶음: 면과 종류마다의 참 넓이(바닥에 비친)와 격자 자리의 높이의 합 */
  const bins = new Map<number, { real: number; n: number; sum: number; kind: number; first: Piece }>();
  const tris = pieces.map((p) => p.c3.map(to) as [V3, V3, V3]);
  const shadow = (t: readonly [V3, V3, V3]): number => Math.abs((t[1][0] - t[0][0]) * (t[2][1] - t[0][1]) - (t[1][1] - t[0][1]) * (t[2][0] - t[0][0])) / 2;
  let whole = 0;
  let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
  tris.forEach((t, i) => {
    const key = pieces[i]!.f * 4 + pieces[i]!.kind;
    const s = shadow(t);
    const bin = bins.get(key) ?? { real: 0, n: 0, sum: 0, kind: pieces[i]!.kind, first: pieces[i]! };
    bin.real += s;
    bins.set(key, bin);
    whole += s;
    for (const p of t) [x0, x1, y0, y1] = [Math.min(x0, p[0]), Math.max(x1, p[0]), Math.min(y0, p[1]), Math.max(y1, p[1])];
  });
  if (!(whole > 0)) return { hold: 0, under: 0 };
  const cell = Math.max(Math.sqrt(whole / GRID), Math.sqrt(((x1 - x0) * (y1 - y0)) / 4e6));
  const [nu, nv] = [Math.ceil((x1 - x0) / cell) + 1, Math.ceil((y1 - y0) / cell) + 1];
  /** 삼각형이 덮은 격자 자리마다(자리는 칸의 가운데). 변 위의 자리는 한 삼각형만 */
  const raster = (t: readonly [V3, V3, V3], visit: (k: number, z: number) => void): void => {
    const lo = Math.max(0, Math.ceil((Math.min(t[0][1], t[1][1], t[2][1]) - y0) / cell - 0.5));
    const hi = Math.min(nv - 1, Math.floor((Math.max(t[0][1], t[1][1], t[2][1]) - y0) / cell - 0.5));
    for (let j = lo; j <= hi; j++) {
      const y = y0 + (j + 0.5) * cell;
      const hit: P2[] = [];
      for (let i = 0; i < 3; i++) {
        const [p, q] = [t[i]!, t[(i + 1) % 3]!];
        if (p[1] <= y === q[1] <= y) continue;
        // 나눠 쓰는 변은 어느 쪽에서 보든 같은 자리가 나오게 낮은 끝부터
        const [s, e] = p[1] < q[1] || (p[1] === q[1] && p[0] < q[0]) ? [p, q] : [q, p];
        const w = (y - s[1]) / (e[1] - s[1]);
        hit.push([s[0] + (e[0] - s[0]) * w, s[2] + (e[2] - s[2]) * w]);
      }
      if (hit.length !== 2) continue;
      const [p, q] = hit[0]![0] < hit[1]![0] ? [hit[0]!, hit[1]!] : [hit[1]!, hit[0]!];
      const from = Math.max(0, Math.ceil((p[0] - x0) / cell - 0.5));
      for (let i = from; i < nu; i++) {
        const xx = x0 + (i + 0.5) * cell;
        if (!(xx < q[0])) break;
        visit(j * nu + i, p[1] + (q[1] - p[1]) * ((xx - p[0]) / (q[0] - p[0])));
      }
    }
  };
  // 자리마다 받침의 꼭대기들을 늘어놓고, 위를 보는 삼각형으로 그 밑의 가장 높은 것을 찾는다
  const [cells, tops, keys]: [number[], number[], number[]] = [[], [], []];
  tris.forEach((t, i) => raster(t, (k, z) => {
    cells.push(k);
    tops.push(z);
    keys.push(pieces[i]!.f * 4 + pieces[i]!.kind);
  }));
  const head = new Int32Array(nu * nv).fill(-1);
  const next = new Int32Array(cells.length);
  cells.forEach((k, i) => {
    next[i] = head[k]!;
    head[k] = i;
  });
  const floor = new Float64Array(cells.length);
  const under = new Int32Array(cells.length).fill(-1);
  /** 굽은 면의 삼각형은 현이다: 그 자리의 높이를 식으로 */
  const curved = (f: number, k: number, z: number): number => {
    const q = b.q[f];
    if (!q || q.kind === 'plane') return z;
    const o = addScaled(scale(u, x0 + ((k % nu) + 0.5) * cell), v, y0 + (Math.floor(k / nu) + 0.5) * cell);
    let at = z;
    for (let i = 0; i < 4; i++) {
      const w = offQuadric(q, addScaled(o, d, level - at));
      const k2 = -dot(w.n, d);
      if (Math.abs(k2) < 0.2) return z;
      at -= w.d / k2;
    }
    return Math.abs(at - z) <= 8 * b.sag[f]! ? at : z;
  };
  const slack = 1e-6 * b.size;
  for (let t = 0; t < b.A.length; t++) {
    if (isFlat(b, t) || !(b.N[t * 3]! * d[0] + b.N[t * 3 + 1]! * d[1] + b.N[t * 3 + 2]! * d[2] < -1e-9)) continue;
    const c = corners3(b, t).map(to) as [V3, V3, V3];
    if (Math.max(c[0][0], c[1][0], c[2][0]) < x0 || Math.min(c[0][0], c[1][0], c[2][0]) > x1 || Math.max(c[0][1], c[1][1], c[2][1]) < y0 || Math.min(c[0][1], c[1][1], c[2][1]) > y1) continue;
    raster(c, (k, z) => {
      for (let i = head[k]!; i >= 0; i = next[i]!) if (z < tops[i]! + slack && z > floor[i]!) [floor[i], under[i]] = [z, b.F[t]!];
    });
  }
  keys.forEach((key, i) => {
    const bin = bins.get(key)!;
    bin.n++;
    // 두 면이 한 금에서 만나는 바로 곁은 높이가 0이다: 좌표의 끝자리만큼 뒤바뀌어도 그 밑의 바닥까지로 세지 않는다
    bin.sum += Math.max(0, curved(key >> 2, cells[i]!, tops[i]!) - (under[i]! < 0 ? 0 : curved(under[i]!, cells[i]!, floor[i]!)));
  });
  const total = { hold: 0, under: 0 };
  for (const { real, n, sum, kind, first } of bins.values()) {
    let mean = n ? sum / n : 0;
    if (!n) {
      // 격자의 자리가 하나도 들지 않은 작은 면: 가운데에서 빛으로
      const c = [0, 1, 2].map((k) => (first.c3[0][k]! + first.c3[1][k]! + first.c3[2][k]!) / 3) as V3;
      const h = level - dot(c, d);
      mean = Math.min(h, shoot(b, addScaled(c, d, 1e-6 * b.size), d, 0, -1)?.s ?? Infinity);
    }
    total[kind === HOLD ? 'hold' : 'under'] += real * mean;
  }
  return total;
}
