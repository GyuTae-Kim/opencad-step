/**
 * O링 자리 찾기(629차 — 순수, DOM 없음. 검사 워커 check.worker.ts가 화면 밖에서 돌린다): 축에 판 네모난 홈과 그것을 덮는 구멍, 구멍에 판 네모난 홈과 그 속의 축, 그리고 그려진 O링(면이 모두 한 원환인 바디).
 * 홈의 치수는 삼각형이 아니라 면의 식에서 나온다. 눌린 몫의 셈은 oring.ts다.
 *
 * - 홈: 온 바퀴인 원기둥 바닥의 두 끝에서 단면을 따라 걷는다(바닥 모서리의 둥글림이나 모따기 → 옆벽 → 입구의 둥글림이나 모따기 → 옆의 원기둥). 옆벽은 축에 수직이거나 10°까지 벌어진 것만이다: 더브테일 · V홈 · 둥근 바닥은 아니다
 * - 맞은편: 홈의 너비를 모두 덮는 온 바퀴의 벽 가운데 가장 가까운 것. 덮지 못하거나 옆이 열렸으면 자리로 치지 않고 센다
 * - O링 자리라고 말하는 것은 O링이 그려진 홈뿐이다. O링이 없는 홈은 멈춤 링 · 여유 홈 · 기름 홈과 꼴로 가릴 수 없다: 따로 모아 두고, 사람이 O링을 넣을 때만 셈한다. 다른 부품이 든 홈과, 맞은편이 홈의 깊이의 반보다 먼 홈은 거기에도 넣지 않는다
 * - O링과 함께 홈에 든 네모난 고리는 백업 링이다: 그만큼 홈의 너비와 부피가 준다
 * - 홈을 찾지 못한 O링은 몇 개인지와 까닭을 알린다(말없이 빠지지 않게)
 * 길이는 모두 mm. 일의 양: 형상마다 삼각형 한 번, 단이 있는 축마다 면의 꼭짓점 한 번, 홈마다 모든 벽
 */
import { shapeKind } from '../facekind';
import { across, along, cross, dot, type FitSeat, len, placing, readShape, sub, unit, type V3, type Wall } from './fits';
import type { HoleShape } from './holes';

export interface GlandRequest {
  id: number;
  type: 'glands';
  shapes: HoleShape[];
  seats: FitSeat[];
  /** 장면 단위 하나가 몇 mm인지 */
  mm: number;
}
export interface GlandResponse {
  id: number;
  type: 'glands';
  result: GlandResult;
}
/** 홈의 꼴과 치수(mm) */
export interface Groove {
  /** 축에 판 홈(바깥 원기둥) · 구멍에 판 홈 */
  kind: 'shaft' | 'bore';
  /** 바닥의 지름과, 두 옆의 지름(낮은 쪽 · 높은 쪽) */
  floor: number;
  lands: [number, number];
  /** 바닥에서 잰 너비(모서리를 둥글리기 전의 두 옆벽 사이)와, 깊이 1에 벌어지는 너비 */
  width: number;
  draft: number;
  /** 바닥 모서리의 둥글림이 차지한 부피와, 가장 큰 둥글림의 반지름 */
  cut: number;
  round: number;
}
/** 백업 링 하나: 너비와 부피 */
export interface Backing {
  seat: number;
  wide: number;
  volume: number;
}
/** 그려진 O링: 안지름과 굵기 */
export interface Ring {
  id: number;
  cs: number;
}
export interface Gland extends Groove {
  /** 홈이 있는 부품 · 맞은편 부품 · O링의 자리 차례 */
  a: number;
  b: number;
  o: number | null;
  /** 맞은편의 지름 */
  mate: number;
  ring: Ring | null;
  backs: Backing[];
  /** 그려진 대로 두 축이 어긋난 거리와 각(도) */
  off: number;
  tilt: number;
  /** 홈의 가운데(장면 좌표)와 축, 강조할 면들 */
  at: V3;
  dir: V3;
  fa: number[];
  fb: number[];
  /** 셈하지 않는 까닭: O링이 둘 이상 들었음 · 백업 링이 아닌 다른 것이 함께 들었음 */
  odd?: 'twin' | 'other';
}
/** 자리로 치지 않은 홈의 까닭: 맞은편이 없음 · 홈을 다 덮지 않음 · 맞은편의 옆이 열림 · 맞은편이 멂 · 다른 부품이 듦 */
export type GrooveSkip = 'bare' | 'part' | 'open' | 'far' | 'other';
export interface GlandResult {
  /** O링이 그려진 자리와, O링이 없는 홈 */
  list: Gland[];
  skips: Partial<Record<GrooveSkip, number>>;
  /** 홈을 찾지 못한 O링의 자리들과 까닭: 네모난 홈이 아님(평면의 고리 홈 · 더브테일 · 두 부품이 만나 이루는 홈) · 맞은편을 찾지 못함 */
  lost: { seat: number; why: 'groove' | 'mate' }[];
  /** 읽지 못한 바디 */
  unread: number;
}

/** 축을 따라 나란한지 볼 각과, 짝으로 볼 각 */
const PARALLEL = 1e-4;
const LEAN = Math.sin((5 * Math.PI) / 180);
/** 온 바퀴로 볼 빈 각 */
const SHUT = 0.02;
/** 옆벽이 축에 수직인 데서 벌어질 수 있는 기울기 */
const DRAFT = Math.tan((10.01 * Math.PI) / 180);

/** 그린 O링이 홈보다 이 몫까지 작거나 커도 그 홈의 것으로 본다 */
const SMALL = 0.75;

type P2 = [r: number, z: number];
/** 단면의 토막 하나: 두 끝과, 원호면 그 가운데와 반지름 */
interface Bit {
  f: number;
  kind: 'plane' | 'cylinder' | 'cone' | 'torus';
  ends: [P2, P2];
  arc?: { c: P2; r: number; from: number; to: number };
}
/** 형상 하나에서 찾은 홈(형상의 좌표와 단위) */
interface Found extends Groove {
  o: V3;
  a: V3;
  lo: number;
  hi: number;
  faces: number[];
}
interface Read {
  walls: Wall[];
  grooves: Found[];
  ring: { c: V3; a: V3; R: number; r: number } | null;
  unread: boolean;
}

/** 한 축을 도는 면들의 단면 토막 */
function bitsOf(s: HoleShape, o: V3, a: V3, near: number): Bit[] {
  const { positions: P, indices: I, triStart, params } = s;
  const out: Bit[] = [];
  for (let f = 0; f < s.kinds.length; f++) {
    const kind = shapeKind(s, f, s.faceNames);
    if (kind !== 'plane' && kind !== 'cylinder' && kind !== 'cone' && kind !== 'torus') continue;
    const [r1, r2] = [params[f * 8]!, params[f * 8 + 1]!];
    const way = unit([params[f * 8 + 2]!, params[f * 8 + 3]!, params[f * 8 + 4]!]);
    const c: V3 = sub([params[f * 8 + 5]!, params[f * 8 + 6]!, params[f * 8 + 7]!], o);
    if (len(cross(way, a)) > PARALLEL || (kind !== 'plane' && len(across(c, a)) > near)) continue;
    const z0 = dot(c, a);
    // 꼭짓점들의 범위: 원기둥과 원뿔은 높이, 평면은 반지름, 원환은 관을 도는 각
    let [lo, hi]: [P2, P2] = [[Infinity, 0], [-Infinity, 0]];
    let [from, to] = [Infinity, -Infinity];
    let mid = NaN;
    for (let t = triStart[f]! * 3; t < triStart[f + 1]! * 3; t++) {
      const v = (I ? I[t]! : t) * 3;
      const d = sub([P[v]!, P[v + 1]!, P[v + 2]!], o);
      const z = dot(d, a);
      const r = len(across(d, a));
      if (kind === 'torus') {
        const w = Math.atan2(z - z0, r - r1);
        if (Number.isNaN(mid)) mid = w;
        const x = w - 2 * Math.PI * Math.round((w - mid) / (2 * Math.PI));
        [from, to] = [Math.min(from, x), Math.max(to, x)];
      } else {
        const k = kind === 'plane' ? r : z;
        if (k < lo[0]) lo = [k, r];
        if (k > hi[0]) hi = [k, r];
      }
    }
    if (kind === 'torus') {
      if (!(to - from > 1e-3) || to - from > Math.PI) continue;
      const on = (w: number): P2 => [r1 + r2 * Math.cos(w), z0 + r2 * Math.sin(w)];
      out.push({ f, kind, ends: [on(from), on(to)], arc: { c: [r1, z0], r: r2, from, to } });
    } else if (hi[0] - lo[0] > near) out.push({ f, kind, ends: kind === 'plane' ? [[lo[0], z0], [hi[0], z0]] : kind === 'cylinder' ? [[r1, lo[0]], [r1, hi[0]]] : [[lo[1], lo[0]], [hi[1], hi[0]]] });
  }
  return out;
}
const same = (p: P2, q: P2, near: number): boolean => Math.abs(p[0] - q[0]) <= near && Math.abs(p[1] - q[1]) <= near;

/** 단면의 닫힌 길이 도는 부피(파푸스 — 곧은 토막에서는 꼭 맞는다) */
function spun(path: readonly P2[]): number {
  let n = 0;
  path.forEach((p, i) => {
    const q = path[(i + 1) % path.length]!;
    n += (p[0] * p[0] + p[0] * q[0] + q[0] * q[0]) * (q[1] - p[1]);
  });
  return Math.abs((Math.PI / 3) * n);
}
/** 원호의 점들(반지름의 1만분의 1 안) */
const ARC = 48;
const arcPoints = ({ c, r, from, to }: NonNullable<Bit['arc']>, back: boolean): P2[] => Array.from({ length: ARC + 1 }, (_, i): P2 => { const w = from + ((to - from) * (back ? ARC - i : i)) / ARC; return [c[0] + r * Math.cos(w), c[1] + r * Math.sin(w)]; });

/** 바닥의 한 끝에서 옆의 원기둥까지 걷는다. up은 벽이 서는 쪽(축의 홈이면 밖으로 1, 구멍의 홈이면 안으로 −1), out은 홈 밖으로 나가는 쪽 */
function walk(bits: readonly Bit[], floor: P2, up: 1 | -1, out: 1 | -1, near: number): { side: (r: number) => number; slope: number; land: number; cut: number; round: number; faces: number[] } | null {
  let at = floor;
  const path: { b: Bit; to: P2; back: boolean }[] = [];
  const faces: number[] = [];
  let land = NaN;
  for (let n = 0; n < 8; n++) {
    const next = bits.flatMap((b) => ([0, 1] as const).flatMap((k) => (same(b.ends[k], at, near) ? [{ b, to: b.ends[k ? 0 : 1], back: k === 1 }] : []))).filter(({ b, to }) => !faces.includes(b.f) && !same(to, at, near));
    // 첫 걸음에서는 바닥 자신을 뺀다
    const step = next.find(({ b }) => !(b.kind === 'cylinder' && Math.abs(b.ends[0][0] - floor[0]) <= near));
    if (!step) break;
    // 나뉜 면(반쪽 둘)은 같은 토막이다
    for (const b of bits) if (b.kind === step.b.kind && ((same(b.ends[0], step.b.ends[0], near) && same(b.ends[1], step.b.ends[1], near)) || (same(b.ends[1], step.b.ends[0], near) && same(b.ends[0], step.b.ends[1], near)))) faces.push(b.f);
    if (step.b.kind === 'cylinder') {
      land = step.b.ends[0][0];
      break;
    }
    // 홈의 꼭대기를 넘어 도로 내려간다
    if ((step.to[0] - at[0]) * up < 0 - near) break;
    path.push(step);
    at = step.to;
  }
  if (Number.isNaN(land)) land = at[0];
  const deep = (land - floor[0]) * up;
  if (!(deep > near)) return null;
  // 옆벽: 가장 많이 서 있는 곧은 토막
  const rise = (x: (typeof path)[number]): number => Math.abs(x.b.ends[1][0] - x.b.ends[0][0]);
  const k = path.reduce((m, x, i) => (!x.b.arc && (m < 0 || rise(x) > rise(path[m]!)) ? i : m), -1);
  const wall = path[k];
  if (!wall || rise(wall) < deep / 2) return null;
  const [[ra, za], [rb, zb]] = wall.back ? [wall.b.ends[1], wall.b.ends[0]] : wall.b.ends;
  /** 깊이가 1 얕아질 때 홈 밖으로 벌어지는 만큼 */
  const slope = ((zb - za) * out) / ((rb - ra) * up);
  if (slope < -1e-6 || slope > DRAFT) return null;
  const side = (r: number): number => za + out * slope * (r - ra) * up;
  // 바닥 모서리: 네모난 귀와, 걸어온 길 사이
  const corner: P2[] = [[floor[0], side(floor[0])], floor];
  let round = 0;
  for (const { b, to, back } of path.slice(0, k)) {
    corner.push(...(b.arc ? arcPoints(b.arc, back) : [to]));
    if (b.arc) round = Math.max(round, b.arc.r);
  }
  return { side, slope: Math.max(0, slope), land, cut: k ? spun(corner) : 0, round, faces };
}

/** 면이 모두 한 원환이고 온 관이면 O링이다 */
function ringOf(s: HoleShape): Read['ring'] {
  const { params } = s;
  const many = s.kinds.length;
  if (!many) return null;
  for (let f = 0; f < many; f++) {
    if (shapeKind(s, f, s.faceNames) !== 'torus') return null;
    for (let k = 0; k < 2; k++) if (Math.abs(params[f * 8 + k]! - params[k]!) > 1e-6 * params[0]!) return null;
  }
  const [R, r] = [params[0]!, params[1]!];
  return R > r && r > 0 ? { c: [params[5]!, params[6]!, params[7]!], a: unit([params[2]!, params[3]!, params[4]!]), R, r } : null;
}

function read(s: HoleShape): Read {
  const ring = ringOf(s);
  const plain = s.faceNames.length > 0 && Array.from(s.kinds, (_, f) => shapeKind(s, f, s.faceNames)).some((k) => k === 'polygon' || k === 'triangulated' || k === 'unknown');
  const out: Read = { walls: [], grooves: [], ring, unread: plain };
  if (ring || plain) return out;
  out.walls = readShape(s, { holes: [] }).walls.filter((w) => !w.slot);
  const P = s.positions;
  const [lo, hi]: [V3, V3] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  for (let i = 0; i < P.length; i++) {
    lo[i % 3] = Math.min(lo[i % 3]!, P[i]!);
    hi[i % 3] = Math.max(hi[i % 3]!, P[i]!);
  }
  const near = (len(sub(hi, lo)) || 1) * 1e-5;
  const byLine = new Map<number, Wall[]>();
  for (const w of out.walls) byLine.set(w.line, [...(byLine.get(w.line) ?? []), w]);
  for (const list of byLine.values()) {
    // 한 축의 벽들은 기준점과 방향이 같다(fits.ts). 홈의 바닥이면 두 옆에 저마다 더 나온(구멍이면 더 좁은) 벽이 있다: 카운터보어마다 면을 훑지 않는다
    const beside = (w: Wall, side: 1 | -1): boolean => list.some((q) => q.hole === w.hole && (w.hole ? q.r < w.r : q.r > w.r) && (side > 0 ? q.hi > w.hi : q.lo < w.lo));
    const floors = list.filter((w) => !w.half && (w.gap ?? 1) < SHUT && beside(w, 1) && beside(w, -1));
    if (!floors.length) continue;
    const { o, a } = list[0]!;
    const bits = bitsOf(s, o, a, near);
    for (const w of floors) {
      const [z0, z1] = [w.lo, w.hi];
      const up = w.hole ? -1 : 1;
      const [p, q] = [walk(bits, [w.r, z0], up, -1, near), walk(bits, [w.r, z1], up, 1, near)];
      if (!p || !q) continue;
      const [b0, b1] = [p.side(w.r), q.side(w.r)];
      out.grooves.push({
        kind: w.hole ? 'bore' : 'shaft', floor: 2 * w.r, lands: [2 * p.land, 2 * q.land], width: b1 - b0, draft: p.slope + q.slope, cut: p.cut + q.cut, round: Math.max(p.round, q.round),
        o, a, lo: b0, hi: b1, faces: [...new Set([...w.faces, ...p.faces, ...q.faces])],
      });
    }
  }
  return out;
}

/** 놓인 벽과, 이름 붙인 축에서의 높이 */
interface Placed {
  seat: number;
  w: Wall;
  o: V3;
  a: V3;
  r: number;
  lo: number;
  hi: number;
}

export function findGlands(shapes: readonly HoleShape[], seats: readonly FitSeat[], mm: number, onProgress: (done: number, total: number) => void = () => {}): GlandResult {
  const known = shapes.map((s, i) => {
    onProgress(i, shapes.length + 1);
    return read(s);
  });
  const out: GlandResult = { list: [], skips: {}, lost: [], unread: 0 };
  const walls: Placed[] = [];
  const grooves: (Found & { seat: number; s: number })[] = [];
  const rings: { seat: number; c: V3; a: V3; R: number; r: number; used: boolean; home: (typeof grooves)[number] | null }[] = [];
  seats.forEach((q, seat) => {
    const { s: scale, point, way } = placing(q);
    const x = known[q.shape]!;
    if (!scale || x.unread) return void out.unread++;
    const s = scale * mm;
    const big = (p: V3): V3 => point(p).map((v) => v * mm) as V3;
    for (const w of x.walls) walls.push({ seat, w, o: big(w.o), a: unit(way(w.a)), r: w.r * s, lo: w.lo * s, hi: w.hi * s });
    for (const g of x.grooves) grooves.push({ ...g, seat, s, o: big(g.o), a: unit(way(g.a)), lo: g.lo * s, hi: g.hi * s, floor: g.floor * s, lands: [g.lands[0] * s, g.lands[1] * s], width: g.width * s, cut: g.cut * s ** 3, round: g.round * s });
    if (x.ring) rings.push({ seat, c: big(x.ring.c), a: unit(way(x.ring.a)), R: x.ring.R * s, r: x.ring.r * s, used: false, home: null });
  });
  /** 부품마다의 벽들(홈 속에 든 것을 볼 때) */
  const bySeat = new Map<number, Placed[]>();
  for (const w of walls) bySeat.set(w.seat, [...(bySeat.get(w.seat) ?? []), w]);

  // O링마다 그것이 든 홈: 높이가 홈의 너비 안이고, 지름이 가장 가까운 것. 늘어나기 전의 크기로 그린 O링은 홈의 바닥보다 작을 수 있다
  for (const x of rings) {
    let least = Infinity;
    for (const g of grooves) {
      if (len(cross(x.a, g.a)) > LEAN) continue;
      const d = sub(x.c, g.o);
      const z = dot(d, g.a);
      const top = (g.lands[0] + g.lands[1]) / 4;
      const deep = Math.abs(top - g.floor / 2);
      const [r0, r1] = [Math.min(top, g.floor / 2), Math.max(top, g.floor / 2)];
      if (z < g.lo || z > g.hi || len(across(d, g.a)) > Math.max(x.r, deep) || x.R + x.r < SMALL * r0 || x.R - x.r > r1 / SMALL) continue;
      const far = Math.abs(x.R - (r0 + r1) / 2);
      if (far < least) [least, x.home] = [far, g];
    }
  }
  for (const g of grooves) {
    const { o, a } = g;
    const shaft = g.kind === 'shaft';
    const mid = along(o, a, (g.lo + g.hi) / 2);
    const top = shaft ? Math.max(...g.lands) / 2 : Math.min(...g.lands) / 2;
    const deep = Math.abs(top - g.floor / 2);
    const tol = 1e-4 * g.width + 1e-5;
    /** 홈의 축에서 본 벽: 나란하면 높이의 범위와, 홈의 가운데에서 두 축이 어긋난 거리 */
    const seen = (w: Placed): { lo: number; hi: number; off: number; lean: number } | null => {
      const lean = len(cross(w.a, a));
      if (lean > LEAN) return null;
      const c = dot(w.a, a);
      const ends = [w.lo, w.hi].map((h) => dot(sub(along(w.o, w.a, h), o), a)) as [number, number];
      // 벽의 축이 홈의 가운데 높이를 지나는 점
      const p = along(w.o, w.a, dot(sub(mid, w.o), a) / c);
      return { lo: Math.min(...ends), hi: Math.max(...ends), off: len(sub(p, mid)), lean };
    };
    // ── 그려진 O링 ──
    const own = rings.filter((x) => x.home === g);
    // ── 맞은편: 홈을 덮는 가장 가까운 벽 ──
    let best: { w: Placed; at: NonNullable<ReturnType<typeof seen>> } | null = null;
    let why: GrooveSkip = 'bare';
    for (const w of walls) {
      if (w.seat === g.seat || w.w.hole !== shaft) continue;
      // 억지로 겹쳐 그린 것은 옆의 지름보다 조금 안쪽일 수 있다. 바닥보다 안쪽이면 맞은편이 아니다
      if (shaft ? w.r < top - deep / 2 : w.r > top + deep / 2) continue;
      if (best && (shaft ? w.r >= best.w.r : w.r <= best.w.r)) continue;
      const at = seen(w);
      if (!at || at.off >= deep + Math.abs(w.r - top)) continue;
      if (Math.min(at.hi, g.hi) - Math.max(at.lo, g.lo) <= tol) continue;
      if (at.lo > g.lo + tol || at.hi < g.hi - tol) {
        if (why === 'bare') why = 'part';
        continue;
      }
      if (w.w.half || (w.w.gap ?? 1) > SHUT) {
        why = 'open';
        continue;
      }
      best = { w, at };
    }
    const skip = (k: GrooveSkip): void => void (out.skips[k] = (out.skips[k] ?? 0) + 1);
    if (!best) {
      skip(why);
      continue;
    }
    const { w: mate, at } = best;
    if (!own.length && Math.abs(mate.r - top) > deep / 2) {
      skip('far');
      continue;
    }
    // ── 홈 속의 다른 부품 ──
    const inside: Backing[] = [];
    let other = false;
    for (const [seat, list] of bySeat) {
      if (seat === g.seat || seat === mate.seat) continue;
      let [z0, z1, r0, r1] = [Infinity, -Infinity, Infinity, 0];
      for (const w of list) {
        const x = seen(w);
        if (!x || x.off > deep) continue;
        [z0, z1] = [Math.min(z0, x.lo), Math.max(z1, x.hi)];
        if (w.w.hole) r0 = Math.min(r0, w.r);
        else r1 = Math.max(r1, w.r);
      }
      // 홈의 너비 안에 있고, 홈의 깊이에 걸친 고리
      if (!(z1 > z0) || z0 < g.lo - 20 * tol || z1 > g.hi + 20 * tol || !(r1 > r0) || (shaft ? r0 >= top : r1 <= top)) continue;
      const [q0, q1] = shaft ? [g.floor / 2, mate.r] : [mate.r, g.floor / 2];
      if (r1 > q1 * 1.02 + deep / 4 || r0 < q0 * 0.98 - deep / 4) other = true;
      inside.push({ seat, wide: z1 - z0, volume: Math.PI * (r1 * r1 - r0 * r0) * (z1 - z0) });
    }
    if (!own.length && inside.length) {
      skip('other');
      continue;
    }
    for (const x of own) x.used = true;
    const x = own[0];
    out.list.push({
      kind: g.kind, floor: g.floor, lands: g.lands, width: g.width, draft: g.draft, cut: g.cut, round: g.round,
      a: g.seat, b: mate.seat, o: x?.seat ?? null, mate: 2 * mate.r, ring: x ? { id: 2 * (x.R - x.r), cs: 2 * x.r } : null, backs: inside,
      off: at.off, tilt: (Math.asin(Math.min(1, at.lean)) * 180) / Math.PI, at: mid.map((v) => v / mm) as V3, dir: a, fa: g.faces, fb: mate.w.faces, ...(own.length > 1 ? { odd: 'twin' as const } : own.length && other ? { odd: 'other' as const } : {}),
    });
  }
  for (const x of rings) if (!x.used) out.lost.push({ seat: x.seat, why: x.home ? 'mate' : 'groove' });
  onProgress(shapes.length + 1, shapes.length + 1);
  return out;
}
