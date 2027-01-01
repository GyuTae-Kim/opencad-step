/**
 * 굽힌 관과 봉 알아보기(602차 — 순수, DOM 없음. 검사 워커 check.worker.ts가 화면 밖에서 돌린다): 닫힌 입체 하나가 처음부터 끝까지 단면이 같은 관 · 봉 · 각관이면 그 가운데 선을
 * 곧은 길이와 굽힘(각 · 가운데 선의 반지름 · 도는 축)의 차례로 돌려준다. 벤딩 표의 셈(XYZ · 보냄 · 돌림)은 bendtable.ts.
 *
 * - 벽: 둥근 것은 반지름이 같은 원기둥(곧은 데)과 관 반지름이 그것과 같은 원환(굽은 데), 네모난 것은 곧은 모서리에 수직으로 자른 단면이 네모인 것. 다른 꼴(회전면 · B-스플라인)로 적힌 원기둥과 원환도 quadric.ts가
 *   알아본 것은 같다
 * - 가운데 선: 곧은 데 한 자리에서 앞뒤로 따라간다. 앞쪽에서 가장 먼저 만나는, 도는 축이 진행 방향에 수직이고 벽의 반지름이 맞는 굽은 면이 다음 굽힘이고, 그 면이 이어지는 데까지가 굽힘 각이다. 굽은 뒤의
 *   방향과 자리는 거기 있는 원기둥의 축(파일의 값)에 맞춘다: float32 꼭짓점에서 잰 각의 끝자리가 뒤의 굽힘으로 쌓이지 않는다
 * - 끝: 벽을 자른 평면이 가운데 선과 만나는 데까지. 한 평면으로 자른 것이 아니면 벽이 닿는 가장 먼 데까지이고 그렇다고 알린다
 * - 붙은 것(606차): 굽힌 관이나 봉의 두 끝에 한 바디로 붙은 플랜지 · 너트 · 머리는 떼어 놓고 벽이 거기에 들어가는 데까지를 관으로 본다. 관이 그 속에 얼마나 들었는지는 한 바디에서 알 수 없어, 붙은 것의 크기를 함께 돌려준다.
 *   축을 따라 관 굵기의 네 배, 옆으로 여덟 배까지다. 가운데에 두른 고리처럼 그 앞에 관이 다시 나오는 것은 끝이 아니다
 * - 확인: 그물의 모든 꼭짓점이 그 가운데 선을 따라간 단면 안에 있고(밖으로 나온 플랜지나 머리가 없고), 관이면 빈 속으로 들어온 것이 없고, 바깥벽의 넓이가 온 벽의 ¾ 이상일 때만 관이나 봉이다
 * - 굽힌 판(속이 찬 네모이고 넓은 쪽이 두께의 네 배 이상)과 굽히지 않은 봉(핀 · 축 · 각재)은 넣지 않는다
 * 일의 양: 토막의 수(굽힘의 두 배 남짓) × 꼭짓점의 수
 */
import { shapeKind } from '../facekind';
import { beyond, cross, dot, go, planOf, type Tube, type TubeBend, type TubeEnd, type TubeSection, turn, unit, type V3 } from './bendtable';
import type { SheetShape } from './sheetmetal';
import { type Stock, thin } from './stock';

/** mesh 닫힌 입체의 면으로 읽을 수 없음, none 같은 굵기로 이어지는 벽이 없음, thick 굵기가 한결같지 않음, joined 끝에 붙은 것이 다른 끝이나 관의 다른 데에도 이어짐, free 자유 곡면이 섞임, ring 끝이 없는 고리, plate 굽힌 판, bar 굽힌 데가 없는 봉, short 길이가 굵기의 두 배보다 짧음 */
export type TubeFail = 'mesh' | 'none' | 'thick' | 'joined' | 'free' | 'ring' | 'plate' | 'bar' | 'short';
export type TubeResult = Tube | { why: TubeFail };
export type TubeRequest = { id: number; type: 'tubes'; shapes: SheetShape[] };
export type TubeResponse = { id: number; type: 'progress'; done: number; total: number } | { id: number; type: 'tubes'; result: TubeResult[] } | { id: number; type: 'error'; message: string };

const sub = (a: ArrayLike<number>, b: ArrayLike<number>): V3 => [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!];
const len = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
/** d와 같은 쪽을 보는 n */
const along = (n: V3, d: V3): V3 => (dot(n, d) < 0 ? [0 - n[0], 0 - n[1], 0 - n[2]] : n);
const TURN = 2 * Math.PI;
const TWO = 2;
/** 파일 좌표의 반올림(mm — 소수 넷째 자리로 적은 인치 파일까지)과, 나란하다고 볼 각 */
const ROUNDING = 5e-3;
const SAME = 2e-3;
/** 이보다 많은 벽이 남아 있어야 관이다 */
const LEFT = 0.75;
const FREE = new Set(['revolution', 'bspline', 'offset', 'extrusion', 'unknown']);

/** 단면: 가운데가 0인 (x, y)에서 바깥벽까지의 부호 있는 거리(안이 음수), 둘레, 방향 (x, y)로 벽까지, 가장 먼 데까지 */
interface Shape {
  off(x: number, y: number): number;
  /** 방향 (x, y)로 가장 먼 데까지에 그 길이를 곱한 것 */
  far(x: number, y: number): number;
  round: number;
  reach: number;
  /** 벽 위의 세 점을 이은 삼각형의 가운데가 벽에서 안으로 들어갈 수 있는 만큼(20°로 나눈 호의 처짐의 세 배쯤). 이보다 깊으면 벽을 가로지른 것이다 */
  sag: number;
  /** 도는 축을 보는 방향 (x, y)로 벽까지의 길이(둥근 것은 null — 원환으로 본다). 네모의 두 방향이 아니면 NaN */
  toward(x: number, y: number): number | null;
}
const circle = (r: number): Shape => ({ off: (x, y) => Math.hypot(x, y) - r, far: (x, y) => r * Math.hypot(x, y), round: TURN * r, reach: r, sag: 0.05 * r, toward: () => null });
const box = (hw: number, hh: number, c: number): Shape => ({
  off: (x, y) => {
    const [a, b] = [Math.abs(x) - hw + c, Math.abs(y) - hh + c];
    return (a > 0 && b > 0 ? Math.hypot(a, b) : Math.max(a, b)) - c;
  },
  far: (x, y) => Math.abs(x) * (hw - c) + Math.abs(y) * (hh - c) + c * Math.hypot(x, y),
  round: 4 * (hw + hh) - (8 - TURN) * c,
  reach: Math.hypot(hw - c, hh - c) + c,
  sag: 0.05 * c,
  toward: (x, y) => (Math.abs(x) > 1 - SAME ? hw : Math.abs(y) > 1 - SAME ? hh : NaN),
});

/** 가운데 선 위의 한 자리: 점 · 방향 · 단면의 x축 */
interface Spot {
  c: V3;
  d: V3;
  x: V3;
}
interface Leg {
  at: Spot;
  long: number;
  bend: (TubeBend & { o: V3; group: number }) | null;
}
/** 한 축의 둘레로 도는 면들 */
interface Round {
  o: V3;
  a: V3;
  /** 원기둥이면 r은 반지름이고 tube는 0. 원환이면 큰 반지름 · 관 반지름. at은 원환 중심의 축 위 자리, lo · hi는 면이 축을 따라 놓인 데(o에서) */
  walls: { f: number; r: number; tube: number; at: number; lo: number; hi: number }[];
}

/**
 * 가공 견적의 소재(603차): 굽힌 관과 봉은 부품을 두른 네모 덩어리가 아니라, 가운데 선의 길이(비스듬한 끝에서 더 나온 만큼을 더해)로 자른 관이나 봉이다. 굽힌 데가 없거나 관이 아니면 받은 답 그대로.
 * 넓은 쪽이 평평하고 얇은 것은 속이 빈 것(부피가 넓은 면 × 두께의 90%를 넘지 않음)만 본다: 구멍이 많은 판에서 관을 찾는 셈은 크고, 속이 찬 것은 판에서 자를 수도 있다
 */
export function bentStock(s: SheetShape, was: Stock | null): Stock | null {
  if (was?.form === 'bar' || was?.form === 'shape' || (was?.form === 'plate' && !hollow(s, was.size[0]!))) return was;
  if (!mayBend(s)) return was;
  const t = readTube(s);
  // 플랜지나 너트가 한 바디로 붙은 것은 관 하나로 깎지 않는다
  if ('why' in t || !t.bends.length || t.ends.some((e) => e.fit)) return was;
  const long = planOf(t).long + beyond(t);
  const { section: q, ends } = t;
  const tilts = ends.map((e) => (e.shaped ? null : (e.tilt * 180) / Math.PI)) as [number | null, number | null];
  const rest = { least: true, rough: false, bent: t.bends.length, ...(tilts.some((v) => v === null || v > 0.115) ? { ends: tilts } : {}) };
  if (q.kind === 'round') return q.wall === null ? { form: 'round', size: [q.d, long], ...rest } : { form: 'tube', size: [q.d, q.d - 2 * q.wall, long], ...rest };
  const size = [Math.min(q.w, q.h), Math.max(q.w, q.h), long];
  if (q.wall === null) return { form: 'bar', size, ...rest };
  const area = (w: number, h: number, c: number): number => w * h - (4 - Math.PI) * c * c;
  return { form: 'shape', size, section: area(q.w, q.h, q.corner) - area(q.w - 2 * q.wall, q.h - 2 * q.wall, Math.max(0, q.corner - q.wall)), ...rest };
}
/** 깎는 부품이 아니라 굽힌 관이나 봉인지(깎기 표가 거른다). 플랜지나 너트가 한 바디로 붙은 것도 깎아 만들지 않는다 */
export function bentTube(s: SheetShape): boolean {
  if (!mayBend(s)) return false;
  const t = readTube(s);
  return !('why' in t) && t.bends.length > 0;
}
/**
 * 굽힌 관이나 봉일 수 있는지(아니면 단면을 마흔 번 잘라 보지 않는다 — 구멍 900개인 덩어리에서 1.5초). 굽힌 데에는 단면의 반지름을 관 반지름으로 한 원환이나, 바깥벽의 볼록한 원기둥이 있다.
 * 부피를 겉넓이로 나눈 값은 속이 찬 봉에서 가장 커서, 둥근 것은 반지름의 반, 네모난 것은 가로 × 세로 ÷ (2 × (가로 + 세로))를 넘지 못한다. 가로는 바깥벽의 반지름보다 작고, 세로는 그 벽의 높이에 둥글린 모(원환) 둘을 더한 것이다
 */
function mayBend(s: SheetShape): boolean {
  const { positions: P, indices: I, triStart, params: fp } = s;
  let volume = 0;
  let area = 0;
  let ring = 0;
  const outer: [r: number, high: number][] = [];
  const at = (i: number): V3 => {
    const v = (I ? I[i]! : i) * 3;
    return [P[v]!, P[v + 1]!, P[v + 2]!];
  };
  const o = at(0);
  for (let f = 0; f < s.kinds.length; f++) {
    const kind = shapeKind(s, f, s.faceNames);
    const round = kind === 'cylinder' ? fp[f * 8]! : 0;
    const a = unit([fp[f * 8 + 2]!, fp[f * 8 + 3]!, fp[f * 8 + 4]!]);
    const b: V3 = [fp[f * 8 + 5]!, fp[f * 8 + 6]!, fp[f * 8 + 7]!];
    let [lo, hi, out] = [Infinity, -Infinity, 0];
    for (let t = triStart[f]! * 3; t < triStart[f + 1]! * 3; t += 3) {
      const [p, q, r] = [at(t), at(t + 1), at(t + 2)];
      const n = cross(sub(q, p), sub(r, p));
      volume += dot(sub(p, o), n) / 6;
      area += len(n) / 2;
      if (!round) continue;
      for (const c of [p, q, r]) {
        const h = dot(sub(c, b), a);
        lo = Math.min(lo, h);
        hi = Math.max(hi, h);
        out += dot(go(sub(c, b), a, -h), n);
      }
    }
    if (kind === 'torus') ring = Math.max(ring, fp[f * 8 + 1]!);
    // 구멍의 벽은 오목하다
    else if (round && out > 0) outer.push([round, hi - lo]);
  }
  const most = outer.reduce((m, [r, h]) => Math.max(m, (r * (h + 2 * ring)) / (2 * (r + h + 2 * ring))), ring / 2);
  // 벽의 구멍과 나눈 현의 몫으로 1.3배까지
  return 1.3 * most * area >= Math.abs(volume);
}
/** 두께 t인 판으로 본 것의 속이 비었는지: 그물의 부피를, 가장 넓은 방향의 평평한 면(두 쪽)의 넓이 × 두께의 반과 견준다 */
function hollow({ positions: P, indices: I, triStart }: SheetShape, t: number): boolean {
  let volume = 0;
  const ways: { n: V3; area: number }[] = [];
  const n3 = triStart[triStart.length - 1]! * 3;
  const o: V3 = [P[0]!, P[1]!, P[2]!];
  for (let i = 0; i < n3; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => {
      const v = (I ? I[i + k]! : i + k) * 3;
      return [P[v]! - o[0], P[v + 1]! - o[1], P[v + 2]! - o[2]] as V3;
    }) as [V3, V3, V3];
    const n = cross(sub(b, a), sub(c, a));
    volume += dot(a, n) / 6;
    const l = len(n);
    if (!(l > 0)) continue;
    const u = go([0, 0, 0], n, 1 / l);
    const had = ways.find((w) => Math.abs(dot(w.n, u)) > 1 - 1e-6);
    if (had) had.area += l / 2;
    else if (ways.length < 64) ways.push({ n: u, area: l / 2 });
  }
  return Math.abs(volume) < 0.9 * (ways.reduce((m, w) => Math.max(m, w.area), 0) / 2) * t;
}

export function readTube(s: SheetShape): TubeResult {
  const { positions: P, indices: I, triStart, params: fp } = s;
  const nf = s.kinds.length;
  const nv = P.length / 3;
  const v3 = (a: ArrayLike<number>, i: number): V3 => [a[i]!, a[i + 1]!, a[i + 2]!];
  const at = (t: number): number => (I ? I[t]! : t) * 3;
  const lo: V3 = [Infinity, Infinity, Infinity];
  const hi: V3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < nv * 3; i++) {
    const [v, k] = [P[i]!, i % 3];
    if (v < lo[k]!) lo[k] = v;
    if (v > hi[k]!) hi[k] = v;
  }
  const size = len(sub(hi, lo));
  if (!nf || !(size > 0 && size < Infinity)) return { why: 'mesh' };
  const near = Math.max(ROUNDING * s.mm, size * 1e-6);
  /** 그물의 허용 거리(크기의 1/1000)만큼: 비스듬히 잘린 둥근 벽의 안쪽 꼭짓점은 끝 곡선의 현을 따라 놓여 자른 평면을 이만큼 넘기도 하고, 굽은 벽의 삼각형은 가운데가 이만큼 안으로 처진다 */
  const loose = size * 1.5e-3;
  const kinds = Array.from({ length: nf }, (_, f) => shapeKind(s, f, s.faceNames));
  const axis = (f: number): V3 => unit(v3(fp, f * 8 + 2));
  const base = (f: number): V3 => v3(fp, f * 8 + 5);
  const area = Float64Array.from({ length: nf }, (_, f) => {
    let n = 0;
    for (let t = triStart[f]! * 3; t < triStart[f + 1]! * 3; t += 3) n += len(cross(sub(v3(P, at(t + 1)), v3(P, at(t))), sub(v3(P, at(t + 2)), v3(P, at(t))))) / 2;
    return n;
  });
  const total = area.reduce((n, v) => n + v, 0);
  const faces = Array.from({ length: nf }, (_, f) => f);
  const planes = faces.filter((f) => kinds[f] === 'plane' && area[f]! > 0);

  // ── 축마다 그 둘레로 도는 면 ──
  const rounds: Round[] = [];
  /** 축에서 부품의 가운데에 가장 가까운 점의 칸 → 거기 있는 축들(구멍이 수만 개인 판에서도 면마다 둘레의 칸 스물일곱만 본다) */
  const cells = new Map<string, Round[]>();
  const wideCell = 8 * near;
  const heart = go(lo, sub(hi, lo), 0.5);
  for (const f of faces) {
    const torus = kinds[f] === 'torus';
    if (!torus && kinds[f] !== 'cylinder') continue;
    const [a, o] = [axis(f), base(f)];
    const w = sub(o, heart);
    const spot = go(w, a, -dot(w, a)).map((v) => Math.floor(v / wideCell)) as V3;
    let g: Round | undefined;
    for (let k = 0; k < 27 && !g; k++) g = cells.get(`${spot[0] - 1 + (k % 3)},${spot[1] - 1 + (Math.floor(k / 3) % 3)},${spot[2] - 1 + Math.floor(k / 9)}`)?.find((x) => len(cross(x.a, a)) < SAME && len(cross(sub(o, x.o), x.a)) < near);
    if (!g) {
      rounds.push((g = { o, a, walls: [] }));
      const key = spot.join();
      cells.set(key, [...(cells.get(key) ?? []), g]);
    }
    let [from, to] = [Infinity, -Infinity];
    for (let t = triStart[f]! * 3; t < triStart[f + 1]! * 3; t++) {
      const v = dot(sub(v3(P, at(t)), g.o), g.a);
      if (v < from) from = v;
      if (v > to) to = v;
    }
    g.walls.push({ f, r: fp[f * 8]!, tube: torus ? fp[f * 8 + 1]! : 0, at: dot(sub(o, g.o), g.a), lo: from, hi: to });
  }

  /** 면들이 축 둘레로 각 0(x쪽)에서 y쪽으로 끊기지 않고 덮는 각 */
  const spanOf = (list: readonly number[], o: V3, x: V3, y: V3, slack: number): number => {
    const runs: [number, number][] = [];
    const angle = (i: number): number => {
      const q = sub(v3(P, i), o);
      return Math.atan2(dot(q, y), dot(q, x));
    };
    for (const f of list)
      for (let t = triStart[f]! * 3; t < triStart[f + 1]! * 3; t += 3) {
        const a = angle(at(t));
        let [p, q] = [a, a];
        for (const k of [1, 2]) {
          let b = angle(at(t + k)) - a;
          b = a + b - TURN * Math.round(b / TURN);
          if (b < p) p = b;
          if (b > q) q = b;
        }
        const back = TURN * Math.floor((p + slack) / TURN);
        runs.push([p - back, q - back]);
        // 0을 걸친 것은 한 바퀴 앞에도
        if (q - back > TURN - slack) runs.push([p - back - TURN, q - back - TURN]);
      }
    runs.sort((p, q) => p[0] - q[0]);
    let end = 0;
    for (const [p, q] of runs) {
      if (p > end + slack) break;
      if (q > end) end = q;
    }
    return end;
  };

  /** 곧은 데의 자리에서 본 점: [진행 방향, 단면의 x, 단면의 y] */
  const seen = (p: ArrayLike<number>, { c, d, x }: Spot): V3 => {
    const q = sub(p, c);
    return [dot(q, d), dot(q, x), dot(q, cross(d, x))];
  };
  /** 굽은 데를 t만큼 지난 자리 */
  const past = ({ c, d, x }: Spot, o: V3, a: V3, t: number): Spot => ({ c: go(o, turn(sub(c, o), a, t), 1), d: turn(d, a, t), x: turn(x, a, t) });

  /** 자리의 방향을 거기 있는 벽의 축에 맞춘다: 둥근 것은 같은 반지름의 원기둥, 네모난 것은 진행 방향에 나란한 두 평면 */
  const settle = (at0: Spot, shape: Shape, r: number | null): Spot => {
    let { c, d } = at0;
    if (r !== null) {
      const g = rounds.find((x) => len(cross(x.a, d)) < SAME && len(cross(sub(c, x.o), x.a)) < TWO * near && x.walls.some((w) => !w.tube && Math.abs(w.r - r) < near));
      if (!g) return at0;
      d = along(g.a, d);
      c = go(g.o, g.a, dot(sub(c, g.o), g.a));
    } else {
      // 이 단면의 두 쪽에 놓인 평면만(다른 다리의 거의 나란한 면이 아니라)
      const y = cross(d, at0.x);
      const sides = planes.flatMap((f) => {
        const n = axis(f);
        return Math.abs(dot(n, d)) < SAME && Math.abs(Math.abs(dot(sub(base(f), c), n)) - shape.toward(dot(n, at0.x), dot(n, y))!) < TWO * near + SAME * shape.reach ? [n] : [];
      });
      const other = sides.find((n) => len(cross(n, sides[0]!)) > 0.5);
      if (!other) return at0;
      const q = unit(cross(sides[0]!, other));
      d = along(q, d);
    }
    return { c, d, x: unit(go(at0.x, d, -dot(at0.x, d))) };
  };

  /** 축 g의 둘레로 도는 굽은 벽이 now의 진행 방향을 스치는 자리(s만큼 앞): 축까지의 e · 반지름 R · 축을 따른 높이 */
  const touching = (g: Round, now: Spot, shape: Shape, r: number | null, most: number): { s: number; high: number; e: V3; R: number; give: number; list: Round['walls'] } | null => {
    if (Math.abs(dot(g.a, now.d)) > SAME) return null;
    const s = dot(sub(g.o, now.c), now.d);
    if (s > most) return null;
    const w = sub(g.o, go(now.c, now.d, s));
    const high = dot(w, g.a);
    const e = go(w, g.a, -high);
    const R = len(e);
    // 스플라인으로 적은 짧은 호는 좌표의 반올림이 축의 자리를 반지름의 만분의 셋까지 민다
    const give = near + 3e-4 * R;
    if (R < near) return null;
    const y = cross(now.d, now.x);
    const wide = shape.toward(dot(e, now.x) / R, dot(e, y) / R);
    // 둥근 것은 관의 중심이 이 원 위에 있는 원환, 네모난 것은 바깥벽과 안쪽 벽의 원기둥. 한 축에 두 굽힘이 나란히 놓이기도 하니(되돌아온 다리) 이 자리를 지나는 것만
    const list = g.walls.filter((x) => (r !== null ? x.tube > 0 && Math.abs(x.tube - r) < near && Math.abs(x.r - R) < give && Math.abs(x.at + high) < give : !x.tube && Math.abs(Math.abs(x.r - R) - wide!) < near && x.lo < near - high && x.hi > 0 - near - high));
    return list.length && (r !== null || list.some((x) => x.r > R)) ? { s, high, e, R, give, list } : null;
  };

  /**
   * 곧은 데 없이 다음 굽힘으로 넘어가는 자리의 진행 방향(610차): 맞출 원기둥이 없으니 두 굽힘의 축에서. 방향은 두 축에 모두 수직이고, 두 축이 나란하거나 거의 나란하면 한 축과 두 중심을 이은 줄에 수직이다. 꼭짓점(float32)에서 잰 각은
   * 원점에서 5 m 떨어진 부품에서 0.01°까지 어긋난다. 두 중심이 반지름의 1/4보다 가까우면 파일의 반올림이 더 크게 흔들어 쓰지 않는다
   */
  const seam = (at0: Spot, bend: NonNullable<Leg['bend']>, shape: Shape, r: number | null): V3 | null => {
    for (const [group, g] of rounds.entries()) {
      const hit = group === bend.group ? null : touching(g, at0, shape, r, bend.r);
      if (!hit || Math.abs(hit.s) > TWO * hit.give) continue;
      let d = cross(bend.axis, g.a);
      if (len(d) < 0.25) {
        // 넘어가는 점에서 두 중심으로 가는 쪽이 모두 진행 방향에 수직이라, 두 축이 몇 도 어긋나도 두 중심을 이은 줄은 수직이다(611차)
        const w = sub(go(g.o, g.a, -hit.high), bend.o);
        const line = go(w, bend.axis, -dot(w, bend.axis));
        if (len(line) < bend.r / 4) continue;
        d = cross(bend.axis, line);
      }
      const u = unit(d);
      if (len(cross(u, at0.d)) < SAME) return along(u, at0.d);
    }
    // 굽힘이 끝난 데서 바로 잘렸으면 자른 평면의 법선(그 평면이 도는 축을 품을 때만 — 굽힘의 가운데를 비스듬히 자른 것이 아니라)
    const cap = planes.find((f) => len(cross(axis(f), at0.d)) < SAME && Math.abs(dot(axis(f), bend.axis)) < 1e-4 && Math.abs(dot(sub(base(f), at0.c), at0.d)) < TWO * near && Math.abs(dot(sub(base(f), bend.o), axis(f))) < near);
    return cap === undefined ? null : along(axis(cap), at0.d);
  };

  /**
   * 꼭짓점마다의 번호(614차): 반올림(near) 안에 놓인 것은 같은 번호. 두 끝이 마주 보는 틀이나 고리에서는 저쪽 끝의 벽이 이 다리의 줄에 그대로 놓여, 자리만 보면 틈 너머까지 한 벽으로 보인다 — 같은 꼭짓점으로 이어진 것만 이 다리의 벽이다.
   * 칸은 near의 다섯 배이고, 점에서 near의 반까지의 칸(많아야 여덟)에 모두 넣는다: near 안의 두 점은 적어도 한 칸을 함께 쓴다
   */
  let marks: Int32Array | null = null;
  function spotIds(): Int32Array {
    if (marks) return marks;
    const root = Int32Array.from({ length: nv }, (_, i) => i);
    const find = (i: number): number => {
      while (root[i] !== i) i = root[i] = root[root[i]!]!;
      return i;
    };
    const cell = 5 * near;
    // 한 축에 200,002칸까지(near는 크기의 백만분의 하나보다 작지 않다)라 셋을 이은 수가 2^53을 넘지 않는다
    const side = 200_010;
    const spots = new Map<number, number>();
    for (let i = 0; i < nv; i++) {
      const [a, b] = [-1, 1].map((k) => [0, 1, 2].map((c) => Math.floor((P[i * 3 + c]! - lo[c]! + (k * near) / 2) / cell) + 1)) as [V3, V3];
      for (let x = a[0]; x <= b[0]; x++)
        for (let y = a[1]; y <= b[1]; y++)
          for (let z = a[2]; z <= b[2]; z++) {
            const key = (x * side + y) * side + z;
            const had = spots.get(key);
            if (had === undefined) spots.set(key, i);
            else root[find(i)] = find(had);
          }
    }
    for (let i = 0; i < nv; i++) root[i] = find(i);
    return (marks = root);
  }
  /** 벽(꼭짓점의 번호 walls)에서 시작해, 단면 안에 모두 놓이고 꼭짓점을 나눠 가진 면으로 번져 간 것(614차). 이 끝의 면은 여기에 들고, 앞을 가로지르는 다른 다리의 끝은 거기까지의 벽이 단면 밖으로 나가 들지 않는다 */
  function linked(now: Spot, shape: Shape, walls: ReadonlySet<number>): Uint8Array {
    const id = spotIds();
    const list = new Map<number, number[]>();
    const got = new Uint8Array(nf);
    const todo: number[] = [];
    const own: number[][] = [];
    for (const f of faces) {
      const ids = new Set<number>();
      let ok = triStart[f + 1]! > triStart[f]!;
      for (let t = triStart[f]! * 3; ok && t < triStart[f + 1]! * 3; t++) {
        const i = id[at(t) / 3]!;
        if (ids.has(i)) continue;
        ids.add(i);
        const w = seen(v3(P, at(t)), now);
        ok = shape.off(w[1], w[2]) < TWO * near;
      }
      own.push(ok ? [...ids] : []);
      if (!ok) continue;
      let on = false;
      for (const i of ids) {
        if (walls.has(i)) on = true;
        const had = list.get(i);
        if (had) had.push(f);
        else list.set(i, [f]);
      }
      if (on) got[f] = todo.push(f) && 1;
    }
    for (let f = todo.pop(); f !== undefined; f = todo.pop())
      for (const i of own[f]!)
        for (const g of list.get(i)!)
          if (!got[g]) {
            got[g] = 1;
            todo.push(g);
          }
    return got;
  }

  /** 다른 꼴(스플라인 · 회전면)로 적어 식을 맞춰 낸 면인지: 축이 파일의 값이 아니다 */
  const fitted = (f: number): boolean => !!s.like?.[f];
  /** 그 자리를 지나는 곧은 둥근 벽의 길이(없으면 0) */
  const wallAt = ({ c, d }: Spot, r: number): number => {
    let long = 0;
    for (const g of rounds) {
      if (len(cross(g.a, d)) >= SAME || len(cross(sub(c, g.o), g.a)) >= TWO * near) continue;
      const h = dot(sub(c, g.o), g.a);
      for (const w of g.walls) if (!w.tube && Math.abs(w.r - r) < near && w.lo < h + near && w.hi > h - near) long = Math.max(long, w.hi - w.lo);
    }
    return long;
  };

  type Trace = { legs: Leg[]; end: TubeEnd; face: V3 } | 'ring';
  /** 한 자리에서 진행 방향으로 끝까지 */
  function trace(from: Spot, shape: Shape, r: number | null): Trace {
    const legs: Leg[] = [];
    let now = from;
    for (;;) {
      let best: { s: number; bend: NonNullable<Leg['bend']> } | null = null;
      // 벽이 이어지는 데까지만: 끝을 지나 저 앞에 다른 다리의 굽힘이 이 줄에 맞게 놓이기도 한다
      const far = wallTo(now, shape);
      rounds.forEach((g, group) => {
        const hit = touching(g, now, shape, r, far + TWO * near);
        if (!hit || (best && hit.s >= best.s) || hit.s < -hit.give) return;
        const { s, high, e, R, give, list } = hit;
        const angle = spanOf(list.map((x) => x.f), g.o, [0 - e[0] / R, 0 - e[1] / R, 0 - e[2] / R], now.d, (TWO * give) / R + 1e-6);
        if (angle * R < 4 * near) return;
        best = { s, bend: { angle, r: R, axis: unit(cross(now.d, e)), o: go(g.o, g.a, -high), group } };
      });
      if (!best) break;
      const { s: s0, bend } = best as { s: number; bend: NonNullable<Leg['bend']> };
      const s = Math.max(0, s0);
      if (bend.angle > TURN - 1e-3) return 'ring';
      // 굽힘이 시작하는 자리는 축에서 내린 발이다: 반올림만큼 뒤에 있는 것을 0으로 두면 잇달은 굽힘마다 쌓여 끝 평면을 지나친다(611차)
      const from0 = { ...now, c: go(now.c, now.d, s0) };
      const bent = past(from0, bend.o, bend.axis, bend.angle);
      let next = settle(bent, shape, r);
      if (next === bent) {
        const d = seam(bent, bend, shape, r);
        if (d) next = past(from0, bend.o, bend.axis, bend.angle + Math.asin(dot(cross(bent.d, d), bend.axis)));
      }
      // 두 방향이 파일의 값이면 그 사이의 각도 파일의 값이다(반 바퀴를 넘은 것은 접어서)
      const fine = Math.atan2(dot(cross(now.d, next.d), bend.axis), dot(now.d, next.d));
      const exact = fine + TURN * Math.round((bend.angle - fine) / TURN);
      if (Math.abs(exact - bend.angle) < SAME) bend.angle = exact;
      // 스플라인으로 적은 작은 굽힘은 활꼴이 얕아 좌표의 반올림이 도는 축을 크게 기울인다(621차 — r 13.79를 4.89° 굽힌 데에서 0.19°). 앞뒤 곧은 벽이 그 활꼴보다 길게 벌어지면 축은 두 벽의 방향에 수직인 쪽이다
      if (r !== null && next !== bent && rounds[bend.group]!.walls.some((w) => w.tube && fitted(w.f))) {
        const wide = Math.sin(bend.angle) * Math.min(wallAt(now, r), wallAt(next, r));
        if (wide > bend.r * (1 - Math.cos(bend.angle))) bend.axis = along(unit(cross(now.d, next.d)), bend.axis);
      }
      legs.push({ at: now, long: s, bend });
      if (legs.length > 1000) return 'ring';
      // 처음 자리로 돌아왔으면 끝이 없다
      if (len(sub(next.c, from.c)) < near && dot(next.d, from.d) > 1 - 1e-6) return 'ring';
      const first = legs.length > 1 && dot(next.d, from.d) > 1 - 1e-6 ? seen(from.c, next) : null;
      // 다음 곧은 데는 굽힘의 가운데에서 그 축에 내린 발에서 시작한다: 삼각형에서 잰 각으로 돌린 자리는 먼 자리의 큰 굽힘에서 그 줄을 따라 몇 µm 밀려, 곧은 데가 그만큼 짧게 나왔다(612차)
      now = { ...next, c: go(next.c, next.d, dot(sub(bend.o, next.c), next.d)) };
      if (first && first[0] > 0 && Math.hypot(first[1], first[2]) < near && wallTo(now, shape) > first[0] + near) return 'ring';
    }
    const [long, end, face] = endOf(now, shape);
    legs.push({ at: now, long, bend: null });
    return { legs, end, face };
  }

  /** 벽의 삼각형들(세 꼭짓점이 모두 바깥벽 위)이 now에서 꼭짓점을 나눠 가지며 이어지는 데까지. tips에 그 꼭짓점들 */
  function wallTo(now: Spot, shape: Shape, tips?: Set<number>): number {
    const runs: [number, number, number][] = [];
    for (let t = 0; t < triStart[nf]! * 3; t += 3) {
      let [p, q] = [Infinity, -Infinity];
      let [x, y] = [0, 0];
      for (let k = 0; k < 3; k++) {
        const w = seen([P[at(t + k)]!, P[at(t + k) + 1]!, P[at(t + k) + 2]!], now);
        if (Math.abs(shape.off(w[1], w[2])) > TWO * near) {
          p = NaN;
          break;
        }
        if (w[0] < p) p = w[0];
        if (w[0] > q) q = w[0];
        x += w[1] / 3;
        y += w[2] / 3;
      }
      if (q > -near && p <= q && shape.off(x, y) > -shape.sag - TWO * near) runs.push([p, q, t]);
    }
    // 이 자리를 지나는 것에서 시작해, 앞에 놓인 차례로 이어 간다. 뒤에 놓인 것을 거쳐 이어지는 것이 있어 늘지 않을 때까지(대개 두 번)
    const id = spotIds();
    const mine = tips ?? new Set<number>();
    let left = runs.sort((p, q) => p[0] - q[0]);
    let far = 0;
    for (let had = -1; left.length !== had; ) {
      had = left.length;
      left = left.filter(([p, q, t]) => {
        const ids = [id[at(t) / 3]!, id[at(t + 1) / 3]!, id[at(t + 2) / 3]!];
        if (p > near && !ids.some((i) => mine.has(i))) return true;
        for (const i of ids) mine.add(i);
        if (q > far) far = q;
        return false;
      });
    }
    return far;
  }
  /** 벽(꼭짓점의 번호 tips)이 그친 far에서 단면 밖으로 퍼지는 면이 있는지: 한쪽 꼭짓점은 벽의 끝에, 다른 쪽은 단면 밖에 놓인 삼각형 */
  function swells(now: Spot, shape: Shape, far: number, tips: ReadonlySet<number>): boolean {
    const id = spotIds();
    for (let t = 0; t < triStart[nf]! * 3; t += 3) {
      let [on, out] = [false, false];
      for (let k = 0; k < 3; k++) {
        const w = seen([P[at(t + k)]!, P[at(t + k) + 1]!, P[at(t + k) + 2]!], now);
        if (w[0] < far - TWO * near) {
          on = false;
          break;
        }
        const v = shape.off(w[1], w[2]);
        if (v > 8 * near) out = true;
        else if (Math.abs(v) <= TWO * near && w[0] < far + TWO * near && tips.has(id[at(t + k) / 3]!)) on = true;
      }
      if (on && out) return true;
    }
    return false;
  }
  /** 끝까지의 길이와 끝의 꼴, 끝을 자른 평면의 법선(바깥쪽) */
  function endOf(now: Spot, shape: Shape): [number, TubeEnd, V3] {
    const tips = new Set<number>();
    const far = wallTo(now, shape, tips);
    // 곧은 데가 없이 굽은 데에서 바로 잘렸으면 벽의 삼각형이 없다: 그 자리의 단면에 놓인 꼭짓점에서 시작한다
    const id = spotIds();
    for (let i = 0; !far && i < nv; i++) {
      const w = seen(v3(P, i * 3), now);
      if (Math.abs(w[0]) < TWO * near && Math.abs(shape.off(w[1], w[2])) < TWO * near) tips.add(id[i]!);
    }
    if (swells(now, shape, far, tips)) return [far, { tilt: 0, more: 0, shaped: false, fit: { long: 0, wide: 0 } }, now.d];
    const caps: { s: number; tilt: number; area: number; n: V3 }[] = [];
    const mine = linked(now, shape, tips);
    for (const f of planes) {
      if (!mine[f]) continue;
      const n = axis(f);
      const k = dot(n, now.d);
      if (Math.abs(k) < 0.05) continue;
      const s0 = dot(sub(base(f), now.c), n) / k;
      const side = Math.sign(k);
      const slope = shape.reach * Math.tan(Math.acos(Math.min(1, Math.abs(k))));
      if (s0 < -near || s0 < far - slope - near || s0 > far + slope + shape.reach) continue;
      let top = -Infinity;
      for (let t = triStart[f]! * 3; t < triStart[f + 1]! * 3; t++) top = Math.max(top, seen(v3(P, at(t)), now)[0]);
      // 벽의 끝까지 닿은 면만. 모따기한 끝은 벽보다 그만큼 더 나온다
      let over = false;
      for (const i of tips) if (side * dot(sub(v3(P, i * 3), base(f)), n) > loose) over = true;
      if (top > far - near && !over) caps.push({ s: s0, tilt: Math.acos(Math.min(1, Math.abs(k))), area: area[f]!, n: go([0, 0, 0], n, side) });
    }
    caps.sort((a, b) => a.s - b.s || b.area - a.area);
    const main = caps[0];
    // 같은 평면이 여러 조각이면 하나로, 다른 평면이 더 있으면 한 평면으로 자른 것이 아니다
    if (main && caps.every((x) => Math.abs(x.s - main.s) < TWO * near && Math.abs(x.tilt - main.tilt) < SAME)) {
      const [k, i, j] = seen(go(now.c, main.n, 1), now);
      return [Math.max(0, main.s), main.tilt < SAME ? { tilt: 0, more: 0, shaped: false } : { tilt: main.tilt, more: shape.far(i, j) / k, shaped: false }, main.n];
    }
    let tip = far;
    for (const f of faces)
      for (let t = triStart[f]! * 3; mine[f] && t < triStart[f + 1]! * 3; t++) {
        const s0 = seen(v3(P, at(t)), now)[0];
        if (s0 > tip && s0 < far + TWO * shape.reach) tip = s0;
      }
    return [tip, { tilt: 0, more: 0, shaped: true }, now.d];
  }

  /** 곧은 데 한 자리에서 앞뒤로 따라가 가운데 선을 잇고, 부품이 모두 그 안인지 본다 */
  function follow(from: Spot, shape: Shape, r: number | null, inner: readonly number[], wanted?: number | null): TubeResult {
    const back: Spot = { c: from.c, d: [0 - from.d[0], 0 - from.d[1], 0 - from.d[2]], x: from.x };
    const [a, b] = [trace(back, shape, r), trace(from, shape, r)];
    if (a === 'ring' || b === 'ring') return { why: 'ring' };
    // 뒤로 간 것을 뒤집어 앞으로 간 것에 잇는다: 첫 곧은 데는 둘의 합
    const straights = [...a.legs.map((l) => l.long).reverse()];
    straights[straights.length - 1]! += b.legs[0]!.long;
    straights.push(...b.legs.slice(1).map((l) => l.long));
    const bends: TubeBend[] = [
      ...a.legs.flatMap(({ bend }) => (bend ? [{ angle: bend.angle, r: bend.r, axis: [0 - bend.axis[0], 0 - bend.axis[1], 0 - bend.axis[2]] as V3 }] : [])).reverse(),
      ...b.legs.flatMap(({ bend }) => (bend ? [{ angle: bend.angle, r: bend.r, axis: bend.axis }] : [])),
    ];
    const last = a.legs[a.legs.length - 1]!;
    const p = go(last.at.c, last.at.d, last.long);
    const d: V3 = [0 - last.at.d[0], 0 - last.at.d[1], 0 - last.at.d[2]];
    const ends: [TubeEnd, TubeEnd] = [a.end, b.end];

    // ── 확인 ──
    /** tip은 끝까지의 길이(끝이 아니면 hi). 거기서 hi까지는 모따기처럼 조금 더 나온 것을 받는 여유다 */
    const pieces: { at: Spot; lo: number; tip: number; hi: number; bend: Leg['bend'] }[] = [];
    let way: V3 = d;
    [a, b].forEach((side) =>
      side.legs.forEach((l, i) => {
        const free = i === side.legs.length - 1;
        const more = free ? side.end.more + loose : near;
        pieces.push({ at: l.at, lo: -near, tip: l.long + (free ? side.end.more + TWO * near : more), hi: l.long + more, bend: null });
        if (l.bend) pieces.push({ at: { ...l.at, c: go(l.at.c, l.at.d, l.long) }, lo: (-TWO * near) / l.bend.r, tip: Infinity, hi: l.bend.angle + (TWO * near) / l.bend.r, bend: l.bend });
      }),
    );
    /** 점이 단면의 바깥벽에서 떨어진 거리(안이 음수). way에 그 자리의 진행 방향. 끝 너머의 여유는 다른 데에 들지 않은 점만 쓴다: 큰 고리에서 두 끝이 그 여유보다 가까이 마주 보면 저쪽 끝의 점이 이 끝의 속으로 보인다(620차) */
    const offAt = (p0: V3): number => {
      let best = Infinity;
      let past = true;
      for (const x of pieces) {
        let q = p0;
        let to = x.at.d;
        if (x.bend) {
          const { o, axis: ax } = x.bend;
          const w = sub(p0, o);
          const e = sub(x.at.c, o);
          let t = Math.atan2(dot(w, x.at.d), dot(w, unit(e)));
          if (t < x.lo) t += TURN;
          if (t > x.hi) continue;
          q = go(o, turn(w, ax, -t), 1);
          to = turn(x.at.d, ax, t);
        }
        const w = seen(q, x.at);
        if (!x.bend && (w[0] < x.lo || w[0] > x.hi)) continue;
        const v = shape.off(w[1], w[2]);
        const over = w[0] > x.tip;
        if (over ? past && v < best : past || v < best) {
          best = v;
          way = to;
        }
        past &&= over;
      }
      return best;
    };
    const wide = TWO * near + shape.reach * 1e-5;
    /** 두 끝에 붙은 것과, 그것이 시작하는 자리 */
    const fits = [a, b].flatMap(({ legs, end }) => (end.fit ? [{ ...legs[legs.length - 1]!, fit: end.fit }] : []));
    if (fits.length && !bends.length) return { why: 'thick' };
    /** 단면 밖의 자리마다: 이어진 덩이의 우두머리. 자리가 같은 꼭짓점은 하나다 */
    const lump: number[] = [];
    const head = (i: number): number => {
      let r0 = i;
      while (lump[r0] !== r0) r0 = lump[r0] = lump[lump[r0]!]!;
      return r0;
    };
    const spots = new Map<string, number>();
    /** 꼭짓점마다: 단면 밖이면 그 자리의 번호, 바깥벽 위면 −1, 속이면 −2 */
    const where = new Int32Array(nv);
    for (let i = 0; i < nv; i++) {
      const v = offAt(v3(P, i * 3));
      if (v <= wide) where[i] = v < -wide ? -TWO : -1;
      else if (!fits.length) return { why: 'thick' };
      else {
        const key = `${P[i * 3]},${P[i * 3 + 1]},${P[i * 3 + 2]}`;
        const had = spots.get(key);
        where[i] = had ?? lump.length;
        if (had === undefined) {
          spots.set(key, lump.length);
          lump.push(lump.length);
        }
      }
    }
    /** 덩이가 벽에 붙은 데: 자리의 번호와 끝(fits의 차례 — 끝이 아닌 데면 −1) */
    const roots: [number, number][] = [];
    for (let t = 0; fits.length && t < triStart[nf]! * 3; t += 3) {
      const ids = [0, 1, 2].map((k) => at(t + k) / 3);
      const off = ids.map((i) => where[i]!).filter((k) => k >= 0);
      for (const k of off) lump[head(k)] = head(off[0]!);
      for (const i of off.length ? ids : []) {
        if (where[i] !== -1) continue;
        const end = fits.findIndex((x) => {
          const [k, u, v] = seen(v3(P, i * 3), x.at);
          return Math.abs(k - x.long) < TWO * near && Math.abs(shape.off(u, v)) <= TWO * near;
        });
        roots.push([off[0]!, end]);
      }
    }
    /** 바깥벽을 따라온 것인지. 관의 안벽을 따라오면 바깥벽이 두 끝에 붙은 한 덩이로 보인다 */
    const outward = (): boolean => {
      for (let t = 0; t < triStart[nf]! * 3; t += 3) {
        if ([0, 1, 2].some((k) => where[at(t + k) / 3] !== -1)) continue;
        const q = [0, 1, 2].map((k) => v3(P, at(t + k))) as [V3, V3, V3];
        const n = cross(sub(q[1], q[0]), sub(q[2], q[0]));
        const mid: V3 = [0, 1, 2].map((k) => (q[0][k]! + q[1][k]! + q[2][k]!) / 3) as V3;
        const v = offAt(mid);
        if (len(n) > 0 && v !== Infinity && Math.abs(dot(n, way)) < 0.5 * len(n)) return offAt(go(mid, n, (0.01 * shape.reach) / len(n))) > v;
      }
      return false;
    };
    /** 덩이가 붙은 끝. 가까운 끝의 것으로 치지 않는다: 크게 굽은 관에서는 플랜지의 귀가 저쪽 끝에 더 가깝다. 두 끝이 한 덩이에 붙었으면 어디까지가 어느 끝의 것인지 말할 수 없다 */
    const owner = new Map<number, number>();
    for (const [k, end] of roots) {
      if ((owner.get(head(k)) ?? end) !== end) return { why: outward() ? 'joined' : 'thick' };
      owner.set(head(k), end);
    }
    for (let i = 0; i < nv; i++) {
      if (where[i]! < 0) continue;
      const x = fits[owner.get(head(where[i]!)) ?? -1];
      if (!x) return { why: 'thick' };
      const w = seen(v3(P, i * 3), x.at);
      const [k, r1] = [w[0] - x.long, Math.hypot(w[1], w[2])];
      if (k < -TWO * near || k > 8 * shape.reach || r1 > 8 * shape.reach) return { why: 'thick' };
      x.fit.long = Math.max(x.fit.long, k);
      x.fit.wide = Math.max(x.fit.wide, TWO * r1);
    }
    /** 붙은 것의 점인지(벽이 거기로 들어가는 테두리는 아니다) */
    const attached = (p0: V3): boolean =>
      fits.some(({ at: spot, long: l, fit }) => {
        const [k, u, v] = seen(p0, spot);
        return k > l - TWO * near && k < l + fit.long + TWO * near && TWO * Math.hypot(u, v) < fit.wide + TWO * near && (k > l + TWO * near || shape.off(u, v) > wide);
      });
    // 붙은 것 너머에 같은 벽이 다시 나오면 끝이 아니라 가운데에 두른 고리다
    for (let t = 0; fits.length && t < triStart[nf]! * 3; t += 3) {
      const q = [0, 1, 2].map((k) => v3(P, at(t + k))) as [V3, V3, V3];
      const n = cross(sub(q[1], q[0]), sub(q[2], q[0]));
      for (const x of fits) {
        const w = q.map((p0) => seen(p0, x.at));
        const m = [0, 1, 2].map((c) => (w[0]![c]! + w[1]![c]! + w[2]![c]!) / 3) as V3;
        const [, u, v] = seen(go(x.at.c, n, 1), x.at);
        if (w.every((k) => k[0] > x.long - near && k[0] <= x.long + x.fit.long + near && Math.abs(shape.off(k[1], k[2])) < TWO * near) && m[0] > x.long + near && shape.off(m[1], m[2]) > -shape.sag - TWO * near && u * m[1] + v * m[2] > 0) return { why: 'thick' };
      }
    }
    let wall = 0;
    for (let t = 0; t < triStart[nf]! * 3; t += 3) {
      const q = [0, 1, 2].map((k) => v3(P, at(t + k))) as [V3, V3, V3];
      if (q.some((x) => Math.abs(offAt(x)) > wide)) continue;
      const n = cross(sub(q[1], q[0]), sub(q[2], q[0]));
      const mid: V3 = [0, 1, 2].map((k) => (q[0][k]! + q[1][k]! + q[2][k]!) / 3) as V3;
      const depth = offAt(mid);
      if (depth === Infinity || depth < -shape.sag - loose || Math.abs(dot(n, way)) > 0.5 * len(n)) continue;
      wall += len(n) / 2;
    }
    const long = straights.reduce((n, v) => n + v, 0) + bends.reduce((n, x) => n + x.angle * x.r, 0);
    if (!(wall > LEFT * shape.round * long)) return { why: 'thick' };
    const t = wanted === null ? null : innerWall((x) => (attached(x) ? Infinity : offAt(x)), inner, (v) => 0.6 * long * (shape.round - (r !== null ? TURN : 8) * v));
    if (t === false || (wanted && (t === null || Math.abs(t - wanted) > 4 * near))) return { why: 'thick' };
    if (t === null && !bends.length) return { why: 'bar' };
    if (!bends.length && long < 4 * Math.min(shape.reach, shape.toward(1, 0) ?? Infinity)) return { why: 'short' };
    // 따낸 데: 바깥벽에서의 깊이가 고르지 않으면서 어느 끝에도 닿지 않는 면(구멍의 벽 · 홈의 옆면). 끝에 닿은 것은 끝을 자른 면이나 모따기다
    const tips = [a, b].map(({ legs, face }) => {
      const { at: spot, long: l } = legs[legs.length - 1]!;
      return { spot, face, tip: go(spot.c, spot.d, l) };
    });
    const notched = (f: number): boolean => {
      let [least, most] = [Infinity, -Infinity];
      for (let q = triStart[f]! * 3; q < triStart[f + 1]! * 3; q++) {
        const x = v3(P, at(q));
        for (const { spot, face, tip } of tips) {
          const w = seen(x, spot);
          if (Math.abs(dot(sub(x, tip), face)) < TWO * near && shape.off(w[1], w[2]) < wide) return false;
        }
        if (attached(x)) continue;
        const v = offAt(x);
        if (v < least) least = v;
        if (v > most) most = v;
      }
      return most - least > 4 * near;
    };
    const section: TubeSection = r !== null ? { kind: 'round', d: TWO * r, wall: t } : { kind: 'box', w: TWO * shape.toward(1, 0)!, h: TWO * shape.toward(0, 1)!, corner: 0, wall: t };
    return { section, p, d, straights: straights.map((v) => (v < near ? 0 : v)), bends, ends, cut: faces.some(notched) };

  }

  /** 관의 두께: 바깥벽에서 안으로 같은 깊이에 놓인 벽. 봉이면 null, 빈 속으로 들어온 것이 있으면 false */
  const innerWall = (off: (p: V3) => number, list: readonly number[], least: (t: number) => number): number | null | false => {
    /** 깊이마다의 넓이와 넓이 × 깊이. 깊이는 면의 가장 얕은 데와 깊은 데의 가운데: 좌표의 반올림으로 꼭짓점마다 조금씩 다르다 */
    const depth: { v: number; area: number; sum: number }[] = [];
    for (const f of list) {
      let [shallow, most] = [Infinity, -Infinity];
      for (let t = triStart[f]! * 3; t < triStart[f + 1]! * 3; t++) {
        const q = -off(v3(P, at(t)));
        // 붙은 것의 속까지 이어진 안벽
        if (q === -Infinity) continue;
        if (q < shallow) shallow = q;
        if (q > most) most = q;
        if (most - shallow > 4 * near) break;
      }
      const v = (shallow + most) / 2;
      if (most - shallow > 4 * near || !(v > 4 * near)) continue;
      const had = depth.find((x) => Math.abs(x.v - v) < 4 * near);
      if (had) {
        had.area += area[f]!;
        had.sum += area[f]! * v;
      } else depth.push({ v, area: area[f]!, sum: area[f]! * v });
    }
    const main = depth.reduce<(typeof depth)[number] | null>((m, x) => (m && m.area >= x.area ? m : x), null);
    const [t, n] = main ? [main.sum / main.area, main.area] : [0, 0];
    if (!(n > 0 && n > least(t))) return null;
    for (let i = 0; i < nv * 3; i += 3) if (-off([P[i]!, P[i + 1]!, P[i + 2]!]) > t + 4 * near) return false;
    return t;
  };

  let why: TubeFail | null = null;
  const keep = (x: TubeFail): void => {
    if (!why || why === 'none' || x === 'ring' || x === 'joined') why = x;
  };
  // ── 둥근 것: 굵은 벽(원기둥의 반지름 · 원환의 관 반지름)부터 ──
  const thick: { r: number; n: number }[] = [];
  for (const g of rounds)
    for (const { f, r, tube } of g.walls) {
      const v = tube || r;
      const had = thick.find((x) => Math.abs(x.r - v) < near);
      if (had) had.n += area[f]!;
      else thick.push({ r: v, n: area[f]! });
    }
  thick.sort((p, q) => q.n - p.n);
  for (const { r, n } of thick.slice(0, 4)) {
    // 넓고 두꺼운 플랜지가 두 끝에 붙은 짧은 관은 벽이 온 겉의 열여섯에 하나쯤이다(619차 — 전에는 여덟에 하나). 관인지는 따라가 보아야 알고, 그런 것은 관이 아니어도 까닭으로 삼지 않는다
    if (n < 0.06 * total) break;
    const straight = rounds.flatMap((g) => g.walls.filter((w) => !w.tube && Math.abs(w.r - r) < near).map((w) => ({ g, w }))).sort((p, q) => area[q.w.f]! - area[p.w.f]!)[0];
    let from: Spot;
    if (straight) {
      const { g, w } = straight;
      // 가장 넓은 삼각형의 가운데에서 시작한다(한 축에 두 다리가 놓인 것도 있다)
      let [mid, most] = [0, -1];
      for (let t = triStart[w.f]! * 3; t < triStart[w.f + 1]! * 3; t += 3) {
        const q = [0, 1, 2].map((k) => v3(P, at(t + k))) as [V3, V3, V3];
        const a = len(cross(sub(q[1], q[0]), sub(q[2], q[0])));
        if (a > most) [mid, most] = [q.reduce((m, x) => m + dot(sub(x, g.o), g.a), 0) / 3, a];
      }
      const x = unit(cross(g.a, Math.abs(g.a[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0]));
      from = { c: go(g.o, g.a, mid), d: g.a, x };
    } else {
      const { g, w } = rounds.flatMap((q) => q.walls.filter((z) => Math.abs(z.tube - r) < near).map((z) => ({ g: q, w: z }))).sort((p, q) => area[q.w.f]! - area[p.w.f]!)[0]!;
      // 곧은 데가 없으면 굽은 데가 시작하는 자리에서
      const c = go(g.o, g.a, w.at);
      const same = g.walls.filter((z) => Math.abs(z.tube - r) < near && Math.abs(z.r - w.r) < near && Math.abs(z.at - w.at) < near).map((z) => z.f);
      const e = sub(v3(P, at(triStart[w.f]! * 3)), c);
      const x = unit(go(e, g.a, -dot(e, g.a)));
      const y = cross(g.a, x);
      const slack = (TWO * near) / w.r + 1e-6;
      const down = spanOf(same, c, x, [0 - y[0], 0 - y[1], 0 - y[2]], slack);
      if (down + spanOf(same, c, x, y, slack) > TURN - 1e-3) {
        keep('ring');
        continue;
      }
      const u = turn(x, g.a, -down);
      from = { c: go(c, u, w.r), d: cross(g.a, u), x: g.a };
      // 그 자리도 꼭짓점에서 잰 것이라, 앞의 굽힘이나 자른 평면에 맞춘다
      const d = seam(from, { angle: 0, r: w.r, axis: g.a, o: c, group: rounds.indexOf(g) }, circle(r), r);
      if (d) from = { c: go(c, cross(d, g.a), w.r), d, x: g.a };
    }
    const got = follow(from, circle(r), r, rounds.flatMap((g) => g.walls.filter((w) => (w.tube || w.r) < r - near).map((w) => w.f)));
    if (!('why' in got)) return got;
    if (n >= 0.2 * total || got.why === 'joined') keep(got.why);
  }

  // ── 네모난 것: 가장 긴 곧은 모서리에 수직으로 자른 단면 ──
  const lines: { a: V3; b: V3; l: number }[] = [];
  for (let e = 0; e < s.edgeKinds.length; e++) {
    if (s.edgeNames[s.edgeKinds[e]!] !== 'line') continue;
    const [a, b] = [v3(s.edgeParams, e * 8), v3(s.edgeParams, e * 8 + 5)];
    lines.push({ a, b, l: len(sub(b, a)) });
  }
  lines.sort((p, q) => q.l - p.l);
  /** 방향마다의 모서리(긴 것부터). 가장 긴 것이 곧은 데가 아니라 뒤 끝의 단면의 변이기도 하니(직각으로 굽은 짧은 관) 방향마다 여럿을 번갈아 본다 */
  const ways: { d: V3; list: { a: V3; b: V3 }[]; tried: { c: V3; wide: number }[] }[] = [];
  for (const { a, b, l } of planes.length > 3 ? lines : []) {
    if (!(l > 8 * near)) break;
    const d = unit(sub(b, a));
    const had = ways.find((x) => len(cross(x.d, d)) < SAME);
    if (had && had.list.length < 8) had.list.push({ a, b });
    else if (!had && ways.length < 6) ways.push({ d, list: [{ a, b }], tried: [] });
  }
  // 굽은 데의 둥글린 모는 원환이다: 곧은 데가 없는 관에서 이것을 빼면 안벽의 넓이가 모자라 봉으로 본다
  const walls = faces.filter((f) => kinds[f] === 'plane' || kinds[f] === 'cylinder' || kinds[f] === 'torus');
  /** 잘라 볼 수(하나가 삼각형 수만큼의 일이다) */
  let left = 40;
  for (const k of [0.4871, 0.3313, 0.6719])
    for (let i = 0; i < 8; i++)
      for (const way of ways.slice()) {
        const line = way.list[i];
        if (!line || left-- <= 0) continue;
        const got = squareAt(go(line.a, sub(line.b, line.a), k), way.d);
        if (!got) continue;
        // 이미 따라가 본 단면이면 답도 같다
        const [c, wide] = [got.from.c, got.shape.reach];
        if (way.tried.some((x) => Math.abs(x.wide - wide) < TWO * near && len(cross(sub(c, x.c), way.d)) < TWO * near)) continue;
        const res = follow(got.from, got.shape, null, walls, got.wall);
        // 처음부터 끝까지 얇은 네모인 것은 판이다
        if (got.plate && (!('why' in res) || res.why === 'bar')) return { why: 'plate' };
        if ('why' in res && (res.why === 'bar' || res.why === 'ring')) return res;
        if (!('why' in res)) return { ...res, section: { ...(res.section as Extract<TubeSection, { kind: 'box' }>), corner: got.corner } };
        keep(res.why);
        // 단면이 네모인 자리를 다섯까지 따라갔는데 아니면 이 방향은 그만 본다. 하나로 그만두면, 끝면의 변이 첫 곧은 데보다 긴 짧은 각봉에서 끝면 쪽만 보고 만다(608차). 굽은 데서 시작해 잇달아 굽힌 각봉은 끝면과 이음의 단면이 셋이라 넷째에야 곧은 데가 나온다(610차)
        if (way.tried.push({ c, wide }) > 4) ways.splice(ways.indexOf(way), 1);
      }
  // ── 곧은 데가 단면보다 짧거나 아예 없는 네모난 것(611차): 긴 모서리는 모두 단면의 변이라 위에서 곧은 데가 나오지 않는다. 굽힘이 시작하는 자리의 단면에서 시작한다 ──
  // 굽은 벽(축에서 바깥으로 보는 원기둥)의 끝 모서리는 도는 축에 나란하고, 그 자리의 진행 방향은 축과 축에서 그 모서리로 가는 쪽에 모두 수직이다. 넓은 벽 여섯의 끝 둘씩만 본다
  const curved = planes.length > 1 ? rounds.flatMap((g, group) => g.walls.filter((w) => !w.tube).map((w) => ({ g, w, group }))).sort((p, q) => area[q.w.f]! - area[p.w.f]!) : [];
  const cutAt: Spot[] = [];
  for (const { g, w, group } of curved.slice(0, 6)) {
    let ends = 0;
    for (const { a, b, l } of lines) {
      if (ends > 1 || !(l > 8 * near)) break;
      const out = (p: V3): V3 => go(sub(p, g.o), g.a, -dot(sub(p, g.o), g.a));
      const e = out(a);
      const high = dot(sub(a, g.o), g.a);
      if (Math.abs(len(e) - w.r) > near || len(sub(out(b), e)) > near || high < w.lo - near || high > w.hi + near) continue;
      ends++;
      const d0 = unit(cross(g.a, e));
      // 굽은 데가 바로 잘린 끝이면 그 평면은 끝면에 겹쳐 자른 것이 없거나 끝면을 가로지른다: 반올림만큼 안쪽을 잘라 보고 제자리로 되돌린다(615차). 어느 쪽이 안쪽인지는 잘라 보아야 안다
      const capped = planes.some((f) => len(cross(axis(f), d0)) < SAME && Math.abs(dot(sub(base(f), a), d0)) < near);
      for (const step of capped ? [near, 0 - near, 0] : [0]) {
        const cut = squareAt(go(a, d0, step), d0);
        const got = cut && { ...cut, from: { ...cut.from, c: go(cut.from.c, d0, 0 - step) } };
        if (!got || cutAt.some((x) => len(sub(x.c, got.from.c)) < TWO * near && Math.abs(dot(x.d, got.from.d)) > 1 - SAME)) continue;
        cutAt.push(got.from);
        // 모서리에서 잰 방향은 스플라인으로 적은 벽에서 0.02°까지 어긋난다: 짧은 곧은 데의 평면이나 앞의 굽힘에 맞춘다
        let from = settle(got.from, got.shape, null);
        if (from === got.from) {
          const { c, x } = from;
          const o = go(g.o, g.a, dot(sub(c, g.o), g.a));
          const d = seam(from, { angle: 0, r: len(sub(c, o)), axis: g.a, o, group }, got.shape, null);
          if (d) from = { c, d, x: unit(go(x, d, -dot(x, d))) };
        }
        const res = follow(from, got.shape, null, walls, got.wall);
        if (!('why' in res)) return got.plate ? { why: 'plate' } : { ...res, section: { ...(res.section as Extract<TubeSection, { kind: 'box' }>), corner: got.corner } };
        keep(res.why);
      }
    }
  }

  /** 점 m을 지나고 d에 수직인 평면으로 자른 것 가운데 m이 든 조각이 네모(모를 둥글린 것도)면 그 단면 */
  function squareAt(m: V3, d: V3): { from: Spot; shape: Shape; wall: number | null; corner: number; plate: boolean } | null {
    const cuts: [V3, V3][] = [];
    const [u0, v0] = [unit(cross(d, Math.abs(d[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0])), cross(d, unit(cross(d, Math.abs(d[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0])))];
    const level0 = dot(m, d);
    const height = (i: number): number => P[i]! * d[0] + P[i + 1]! * d[1] + P[i + 2]! * d[2] - level0;
    for (let t = 0; t < triStart[nf]! * 3; t += 3) {
      const h = [height(at(t)), height(at(t + 1)), height(at(t + 2))];
      if (h[0]! < 0 === h[1]! < 0 && h[1]! < 0 === h[2]! < 0) continue;
      const q = [0, 1, 2].map((k) => v3(P, at(t + k))) as [V3, V3, V3];
      const out: V3[] = [];
      for (let k = 0; k < 3; k++) {
        const [i, j] = [k, (k + 1) % 3];
        if (h[i]! < 0 === h[j]! < 0) continue;
        out.push(go(q[i]!, sub(q[j]!, q[i]!), h[i]! / (h[i]! - h[j]!)));
      }
      if (out.length === 2) cuts.push([out[0]!, out[1]!]);
    }
    // 끝이 맞닿은 토막끼리 묶는다
    const cell = 4 * near;
    const key = (x: number, y: number): number => x * 2 ** 26 + y;
    const root = cuts.map((_, i) => i);
    const find = (i: number): number => {
      while (root[i] !== i) i = root[i] = root[root[i]!]!;
      return i;
    };
    const spots = new Map<number, { p: V3; i: number }[]>();
    cuts.forEach((c, i) => {
      for (const p of c) {
        const [i0, j0] = [dot(p, u0) / cell, dot(p, v0) / cell];
        const [x, y] = [Math.floor(i0), Math.floor(j0)];
        // 칸이 닿는 거리의 네 배라, 점에서 가까운 쪽의 칸 넷이면 모자라지 않는다
        const [p0, q0] = [i0 - x < 0.5 ? x - 1 : x, j0 - y < 0.5 ? y - 1 : y];
        for (let k = 0; k < 4; k++) for (const o of spots.get(key(p0 + (k & 1), q0 + (k >> 1))) ?? []) if (len(sub(o.p, p)) < near) root[find(i)] = find(o.i);
        const list = spots.get(key(x, y));
        if (list) list.push({ p, i });
        else spots.set(key(x, y), [{ p, i }]);
      }
    });
    const mine = cuts.findIndex((c) => c.some((p) => len(sub(p, m)) < TWO * near));
    if (mine < 0) return null;
    const spans = new Map<number, [number, number, number, number]>();
    cuts.forEach((c, i) => {
      const b = spans.get(find(i)) ?? [Infinity, Infinity, -Infinity, -Infinity];
      for (const p of c) {
        const [i0, j0] = [dot(p, u0), dot(p, v0)];
        b[0] = Math.min(b[0], i0);
        b[1] = Math.min(b[1], j0);
        b[2] = Math.max(b[2], i0);
        b[3] = Math.max(b[3], j0);
      }
      spans.set(find(i), b);
    });
    // m이 안쪽 벽의 모서리에 있으면 그것을 두른 바깥벽으로
    const own = spans.get(find(mine))!;
    const [outer] = [...spans].filter(([, b]) => b[0] < own[0] - near && b[1] < own[1] - near && b[2] > own[2] + near && b[3] > own[3] + near).sort(([, p], [, q]) => p[2] - p[0] - (q[2] - q[0]));
    const home = outer?.[0] ?? find(mine);
    const ring = cuts.filter((_, i) => find(i) === home);
    const side = ring.reduce((p, q) => (len(sub(q[1], q[0])) > len(sub(p[1], p[0])) ? q : p));
    const x = unit(sub(side[1], side[0]));
    const y = cross(d, x);
    const boxOf = (list: readonly [V3, V3][]): [number, number, number, number] => {
      const b: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
      for (const p of list.flat()) {
        const [i, j] = [dot(sub(p, m), x), dot(sub(p, m), y)];
        b[0] = Math.min(b[0], i);
        b[1] = Math.min(b[1], j);
        b[2] = Math.max(b[2], i);
        b[3] = Math.max(b[3], j);
      }
      return b;
    };
    const b = boxOf(ring);
    const [hw, hh] = [(b[2] - b[0]) / 2, (b[3] - b[1]) / 2];
    if (!(Math.min(hw, hh) > 4 * near)) return null;
    const c = go(go(m, x, (b[0] + b[2]) / 2), y, (b[1] + b[3]) / 2);
    const flat = ring.flat().map((p) => [Math.abs(dot(sub(p, c), x)), Math.abs(dot(sub(p, c), y))] as const);
    // 모의 반지름: 진행 방향에 나란하고 두 쪽에 함께 닿는 원기둥의 것(자른 점들에서는 닿는 자리가 흐리다)
    let corner = 0;
    for (const g of rounds) {
      if (len(cross(g.a, d)) > SAME) continue;
      const q = sub(g.o, c);
      const [i, j] = [hw - Math.abs(dot(go(q, d, -dot(q, d)), x)), hh - Math.abs(dot(go(q, d, -dot(q, d)), y))];
      for (const w of g.walls) if (!w.tube && w.r > corner && w.r < Math.min(hw, hh) + near && Math.abs(i - w.r) < TWO * near && Math.abs(j - w.r) < TWO * near) corner = w.r;
    }
    // 이 자리에 곧은 데가 없으면 모는 굽은 데의 원환이다: 관 반지름의 원이 이 단면에 놓인 중심에서
    for (const g of corner ? [] : rounds) {
      if (Math.abs(dot(g.a, d)) > SAME) continue;
      for (const w of g.walls) {
        const q = w.tube > corner && w.tube < Math.min(hw, hh) + near ? go(sub(g.o, c), g.a, w.at) : null;
        if (!q || Math.abs(dot(q, d)) > TWO * near) continue;
        for (const side of [w.r, 0 - w.r]) {
          const p = go(q, cross(g.a, d), side);
          if (Math.abs(hw - Math.abs(dot(p, x)) - w.tube) < TWO * near && Math.abs(hh - Math.abs(dot(p, y)) - w.tube) < TWO * near) corner = w.tube;
        }
      }
    }
    const shape = box(hw, hh, corner);
    if (flat.some(([i, j]) => Math.abs(shape.off(i, j)) > TWO * near + 0.04 * corner)) return null;
    // 안쪽 벽: 같은 가운데에 두께가 네 쪽 모두 같은 네모
    const holes = new Map<number, [V3, V3][]>();
    cuts.forEach((q, i) => {
      if (find(i) === home || shape.off(dot(sub(q[0], c), x), dot(sub(q[0], c), y)) > -near) return;
      const list = holes.get(find(i));
      if (list) list.push(q);
      else holes.set(find(i), [q]);
    });
    let wall: number | null = null;
    if (holes.size > 1) return null;
    for (const list of holes.values()) {
      const q = boxOf(list);
      const gaps = [q[0] - b[0], q[1] - b[1], b[2] - q[2], b[3] - q[3]];
      if (gaps.some((g) => Math.abs(g - gaps[0]!) > 4 * near)) return null;
      wall = gaps[0]!;
    }
    return { from: { c, d, x }, shape, wall, corner, plate: wall === null && thin(TWO * Math.min(hw, hh), TWO * Math.max(hw, hh)) };
  }
  const free = faces.reduce((n, f) => n + (FREE.has(kinds[f]!) ? area[f]! : 0), 0);
  return { why: why === 'ring' || why === 'plate' || why === 'bar' || why === 'short' || why === 'joined' ? why : free > 0.05 * total ? 'free' : (why ?? 'none') };
}
