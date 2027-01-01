/**
 * 볼트를 조일 공구가 들어가고 도는지(609차 — 순수, DOM 없음. 워커 wrench.worker.ts가 화면 밖에서 돌린다): 볼트의 머리와 너트마다 축을 세운 좌표(높이는 공구 쪽이 +)에서, 다른 부품들의 삼각형이 공구를 막는지 본다.
 *
 * - 공구는 원기둥(소켓 · 스패너의 머리 · 육각 렌치의 세운 팔)과 축에서 뻗은 네모 막대(자루)로 본다. 막대가 막히는 각은 삼각형을 공구의 높이로 자른 조각과 돌아가는 네모가 만나는 구간을 식으로 푼다: 각을 띄엄띄엄 대어 보지 않는다
 * - 된다고 하려면 셋이 다 되어야 한다: 끼운 자리가 비고, 들어 올려 빼는 길이 비고(위로 곧게, 아니면 자루 쪽으로 곧게, 스패너는 옆으로도), 그 사이에서 넣은 각만큼 돈다. 끼울 수 없는 각에서 끝나는 구간은 세지 않는다
 * - 육각이 아닌 홈(십자 · 별 · 일자)은 곧은 드라이버로 본다(610차): 날대와 손잡이의 원기둥이 홈의 위로 들어가는지만. 홈의 꼴과 날의 크기가 맞는지는 모른다
 * - 곧은 길만 본다. 굽은 길로 넣는 것은 말하지 않는다. 손이 들어가는지는 보지 않는다
 * - 곡면은 삼각형의 현만큼 안쪽으로 그려진다: 볼록한 면은 그만큼(pad) 부풀려 본다. 볼트와 축이 같은 우물의 벽은 식의 반지름으로 본다
 * - 너트가 있으면 한쪽을 돌리는 동안 다른 쪽을 잡아야 한다. 읽지 못한 것이 있으면 「모름」이다
 *
 * 일의 양: 볼트의 끝마다 공구가 닿는 거리에 상자가 걸치는 부품의 삼각형을 한 번 옮기고, 공구와 높이의 띠마다 그 가운데 가까운 것. 안 되는 것은 볼트를 하나씩 빼고 다시, 고칠 치수를 이분으로 열 번씩
 */
import { shapeKind } from '../facekind';
import { cross, dot, type FitSeat, placing, sub, unit, type V3 } from './fits';
import type { HoleShape } from './holes';

export type WrenchShape = Pick<HoleShape, 'positions' | 'indices'> & { faces?: Pick<HoleShape, 'triStart' | 'kinds' | 'params' | 'faceNames' | 'like'> };
/** 돌리는 데 하나: 볼트의 머리나 너트. 길이는 mm, 높이는 o에서 u 쪽 */
export interface End {
  o: V3;
  u: V3;
  /** 공구가 무는 육각이나 홈(rec — s는 홈을 두른 원의 지름). 모르면 까닭 */
  drive: { how: 'out' | 'in' | 'rec'; s: number; lo: number; hi: number } | 'plain' | 'named';
  /** 끼울 때 지나는 원기둥: 반지름, 제자리에서 부품 위로 나온 높이의 띠, 끼우려고 물러난 거리. 볼트는 자루의 반지름과, 부품에 묻힌 머리의 높이도 */
  body: { r: number; lo: number; hi: number; back: number; stem?: number; sunk?: number };
  /** 너트 밖으로 나온 볼트 끝의 높이 */
  tip: number;
}
export interface Joint {
  /** 머리(없으면 너트만)와 너트 */
  ends: End[];
  /** 볼트와 그 너트 · 와셔 */
  own: number[];
  /** 조이는 부품과 나사 구멍이 난 부품 */
  held: number[];
}
export interface OutSize {
  /** 소켓의 바깥지름 · 길이 · 속 깊이 */
  wide: number;
  long: number;
  deep: number;
  /** 스패너 머리의 폭 · 두께, 가운데에서 자루 끝까지 */
  jaw: number;
  thick: number;
  arm: number;
}
export interface InSize {
  /** 육각 렌치의 두 길이(바깥에서 바깥까지) */
  long: number;
  short: number;
}
export interface DriverSize {
  /** 날대의 지름 · 길이, 손잡이의 지름 · 길이 */
  blade: number;
  reach: number;
  grip: number;
  hand: number;
}
export interface Tools {
  /** 공구와 부품 사이에 둘 여유 */
  gap: number;
  /** 연장대의 길이(없으면 0)와 지름, 라쳇 자루의 길이와 굵기 */
  extend: number;
  extendWide: number;
  handle: number;
  handleThick: number;
  /** 한 번에 돌려야 하는 각(도) */
  turn: { socket: number; spanner: number; key: number };
  /** 맞변(mm, 소수 둘째 자리) → 치수 */
  out: Record<string, OutSize>;
  in: Record<string, InSize>;
  /** 홈의 지름 → 드라이버의 치수 */
  rec: Record<string, DriverSize>;
}
export interface WrenchAsk {
  shapes: WrenchShape[];
  seats: FitSeat[];
  /** 장면 단위 하나가 몇 mm인지 */
  mm: number;
  joints: Joint[];
  tools: Tools;
}
export type ToolKind = 'socket' | 'spanner' | 'keyLong' | 'keyShort' | 'driver';
/** 안 되는 까닭: deep 볼트 끝이 소켓 속보다 김, short 끼우는 팔이 홈보다 짧음, seat 끼운 자리가 막힘, lift 들어 올릴 데가 막힘, path 밖에서 오는 곧은 길이 없음, turn 도는 각이 모자람, again 돌고 나서 다시 끼울 수 없음 */
export type Why = 'deep' | 'short' | 'seat' | 'lift' | 'path' | 'turn' | 'again';
export type Dim = 'wide' | 'long' | 'deep' | 'jaw' | 'thick' | 'arm' | 'short' | 'extend' | 'handle' | 'blade' | 'reach' | 'grip' | 'hand';
export interface Say {
  tool: ToolKind;
  ok: boolean;
  /** 끼워서 잡고 있을 수는 있는지 */
  hold: boolean;
  /** 한 번에 도는 가장 큰 구간: 처음 각과 크기(라디안, 축의 틀에서). 끼우지 못하면 크기 0 */
  from: number;
  turn: number;
  why?: Why;
  /** 막는 부품들. 되면 한 바퀴를 다 돌지 못하게 하는 것 */
  hits: number[];
  /** 모자란 만큼(mm): deep · short · seat(반지름) · lift */
  by?: number;
  /** 이 치수 하나를 이렇게 바꾸면 되는 것(대어 봄) */
  fix: { dim: Dim; value: number }[];
  /** 자루가 놓이는 높이와 길이 · 폭, 머리의 반지름과 높이의 띠(3D에) */
  bar: { lo: number; hi: number; long: number; wide: number };
  head: { r: number; lo: number; hi: number };
}
export interface PathSay {
  ok: boolean;
  why?: 'lift' | 'path';
  hits: number[];
}
export interface EndSay {
  /** 볼트나 너트를 제자리까지 넣는 길 */
  path: PathSay;
  tools: Say[];
  unknown?: 'plain' | 'named';
}
export type State = 'yes' | 'order' | 'before' | 'no' | 'unknown';
export interface JointSay {
  state: State;
  /** 다 놓인 채로 본 답 */
  ends: EndSay[];
  /** order · before: 막는 것을 뺀 채로 본 답 */
  then?: EndSay[];
  /** 이 볼트보다 뒤에 끼워야 하는 볼트들(번호)과 뒤에 놓아야 하는 부품들(자리) */
  later: number[];
  parts: number[];
  /** 서로 먼저여야 하는 볼트들과 물려 차례를 정하지 못함 */
  knot?: true;
}
export interface WrenchResult {
  joints: JointSay[];
  /** 조이는 차례(볼트의 번호들). 앞뒤가 매인 볼트가 없으면 비었다 */
  order: number[];
}

// ───────────────────────── 각의 모음 ─────────────────────────

const TURN = 2 * Math.PI;
type Arcs = [number, number][];
const mod = (v: number): number => {
  const r = v % TURN;
  return r < 0 ? r + TURN : r;
};
/** 이보다 좁은 틈(라디안)은 셈의 끝자리다: 두 구간의 이음매에 남은 실금을 끼울 수 있는 각으로 보면, 덮개 밑에서도 한 바퀴를 돈다고 한다 */
const HAIR = 1e-9;
/** 겹친 것을 합쳐 0 ~ 2π의 차례로. 처음이 끝보다 크지 않아야 한다 */
export function tidy(list: readonly (readonly [number, number])[]): Arcs {
  const cut: Arcs = [];
  for (const [a, b] of list) {
    if (b - a >= TURN - 1e-12) return [[0, TURN]];
    const p = mod(a);
    const q = p + (b - a);
    if (q >= TURN) cut.push([p, TURN], [0, q - TURN]);
    else cut.push([p, q]);
  }
  cut.sort((x, y) => x[0] - y[0]);
  const out: Arcs = [];
  for (const [a, b] of cut) {
    const last = out[out.length - 1];
    if (last && a <= last[1] + HAIR) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}
const flip = (a: Arcs): Arcs => {
  const out: Arcs = [];
  let at = 0;
  for (const [p, q] of a) {
    if (p > at + HAIR) out.push([at, p]);
    at = Math.max(at, q);
  }
  if (at < TURN - HAIR) out.push([at, TURN]);
  return out;
};
const both = (a: Arcs, b: Arcs): Arcs => flip(tidy([...flip(a), ...flip(b)]));
/** 한 바퀴의 이음매에서 갈린 것을 이은 구간들: 처음 각과 크기 */
export function runs(a: Arcs): { from: number; size: number }[] {
  const out = a.map(([p, q]) => ({ from: p, size: q - p }));
  if (out.length > 1 && a[0]![0] === 0 && a[a.length - 1]![1] === TURN) {
    const last = out.pop()!;
    out[0] = { from: last.from, size: last.size + out[0]!.size };
  }
  return out;
}

// ───────────────────────── 삼각형 ─────────────────────────

type P2 = [number, number];
/** 돌아가는 볼록 다각형(시계 반대 방향, 각 0에서의 자리): 꼭짓점과, 변마다 안쪽을 보는 법선의 각 · 축에서 변까지의 거리 · 그 법선 */
export interface Wing {
  pts: readonly P2[];
  sides: readonly (readonly [turn: number, at: number, nx: number, ny: number])[];
  far: number;
}
/** 끝없이 가는 길은 이만큼으로(mm) */
const LONG = 1e6;
/** 점들을 두른 볼록 다각형 */
export function wingOf(list: readonly P2[]): Wing {
  const l = [...list].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (q: readonly P2[]): P2[] => {
    const out: P2[] = [];
    for (const p of q) {
      while (out.length > 1 && (out[out.length - 1]![0] - out[out.length - 2]![0]) * (p[1] - out[out.length - 2]![1]) - (out[out.length - 1]![1] - out[out.length - 2]![1]) * (p[0] - out[out.length - 2]![0]) <= 0) out.pop();
      out.push(p);
    }
    return out.slice(0, -1);
  };
  const pts = [...half(l), ...half(l.reverse())];
  return {
    pts,
    sides: pts.map((a, i) => {
      const b = pts[(i + 1) % pts.length]!;
      const l = Math.hypot(a[1] - b[1], b[0] - a[0]);
      const [nx, ny] = [(a[1] - b[1]) / l, (b[0] - a[0]) / l];
      return [Math.atan2(ny, nx), nx * a[0] + ny * a[1], nx, ny] as const;
    }),
    far: Math.max(...pts.map((p) => Math.hypot(p[0], p[1]))),
  };
}
const rect = (long: number, c: number): P2[] => [[0, -c], [long, -c], [long, c], [0, c]];
/** meets가 쓰는 자리: 자른 다각형의 x, y */
let [MX, MY, NX, NY] = [new Float64Array(64), new Float64Array(64), new Float64Array(64), new Float64Array(64)];
/** θ만큼 돌린 날개가 볼록 다각형과 겹치는지: 다각형을 거꾸로 돌려 날개의 변마다 자른다 */
function meets(poly: readonly P2[], theta: number, wing: Wing): boolean {
  const c = Math.cos(theta), s = Math.sin(theta);
  let n = poly.length;
  for (let i = 0; i < n; i++) {
    const x = poly[i]![0], y = poly[i]![1];
    MX[i] = x * c + y * s;
    MY[i] = y * c - x * s;
  }
  for (const [, at, nx, ny] of wing.sides) {
    let m = 0;
    for (let i = 0; i < n; i++) {
      const j = i + 1 < n ? i + 1 : 0;
      const ax = MX[i]!, ay = MY[i]!, bx = MX[j]!, by = MY[j]!;
      const u = ax * nx + ay * ny - at, v = bx * nx + by * ny - at;
      if (u >= 0) {
        NX[m] = ax;
        NY[m++] = ay;
      }
      if (u >= 0 !== v >= 0) {
        const t = u / (u - v);
        NX[m] = ax + (bx - ax) * t;
        NY[m++] = ay + (by - ay) * t;
      }
    }
    if (!m) return false;
    n = m;
    [MX, MY, NX, NY] = [NX, NY, MX, MY];
  }
  return true;
}
/** 축 둘레로 도는 날개가 볼록 다각형에 닿는 각들. near는 축에서 다각형까지의 거리(속이면 0) */
export function blocked(poly: readonly P2[], near: number, wing: Wing): Arcs {
  if (near >= wing.far) return [];
  const at: number[] = [];
  poly.forEach((a, i) => {
    // 다각형의 꼭짓점이 날개의 변 위에
    const rho = Math.hypot(a[0], a[1]);
    const phi = Math.atan2(a[1], a[0]);
    for (const [turn, k] of wing.sides) if (rho > 0 && Math.abs(k) <= rho) at.push(phi - turn - Math.acos(k / rho), phi - turn + Math.acos(k / rho));
    // 날개의 꼭짓점이 다각형의 변 위에
    const b = poly[(i + 1) % poly.length]!;
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const l2 = dx * dx + dy * dy;
    if (!(l2 > 0)) return;
    const h = a[0] * dx + a[1] * dy;
    for (const [x, y] of wing.pts) {
      const disc = h * h - l2 * (rho * rho - x * x - y * y);
      if (!(disc >= 0)) continue;
      for (const w of [-1, 1]) {
        const t = (w * Math.sqrt(disc) - h) / l2;
        if (t >= 0 && t <= 1) at.push(Math.atan2(a[1] + dy * t, a[0] + dx * t) - Math.atan2(y, x));
      }
    }
  });
  if (!at.length) return meets(poly, 0, wing) ? [[0, TURN]] : [];
  const list = at.map(mod).sort((p, q) => p - q);
  const out: [number, number][] = [];
  list.forEach((p, i) => {
    const q = i + 1 < list.length ? list[i + 1]! : list[0]! + TURN;
    if (q - p > 1e-12 && meets(poly, (p + q) / 2, wing)) out.push([p, q]);
  });
  return tidy(out);
}
/** 원점에서 볼록 다각형까지. 속이면 0 */
function away(p: readonly P2[]): number {
  let best = Infinity;
  let [plus, minus] = [false, false];
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length]!;
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const l = dx * dx + dy * dy;
    const t = l > 0 ? Math.min(1, Math.max(0, -(a[0] * dx + a[1] * dy) / l)) : 0;
    best = Math.min(best, Math.hypot(a[0] + dx * t, a[1] + dy * t));
    const side = a[0] * b[1] - a[1] * b[0];
    if (side > 0) plus = true;
    if (side < 0) minus = true;
  });
  return plus !== minus ? 0 : best;
}

/** 형상 하나: 삼각형마다 볼록한 곡면의 부풀림(형상의 길이), 원기둥 면마다의 축과 반지름 */
export interface Read {
  P: ArrayLike<number>;
  I: ArrayLike<number> | undefined;
  n: number;
  pad: Float32Array;
  face: Uint32Array | null;
  drums: Map<number, { o: V3; a: V3; r: number }>;
  mid: V3;
  r: number;
  /** 삼각형마다 두른 공(가운데와 반지름): 멀리 있는 것을 귀마다 옮겨 보지 않고 버린다(618차) */
  balls: Float64Array;
}
/** 매끈한 곡면에서 이웃한 두 삼각형이 꺾인 만큼 진짜 면은 현의 밖에 있다: 폭 b인 조각이 δ씩 꺾이면 (b/2)·tan(δ/4) */
export function readForm(s: WrenchShape): Read {
  const [P, I, f] = [s.positions, s.indices, s.faces];
  const n = Math.floor((I ? I.length : P.length / 3) / 3);
  const pad = new Float32Array(n);
  const drums: Read['drums'] = new Map();
  let face: Uint32Array | null = null;
  const smooth = new Set<number>();
  if (f) {
    face = new Uint32Array(n);
    for (let k = 0; k + 1 < f.triStart.length; k++) face.fill(k, f.triStart[k]!, f.triStart[k + 1]!);
    for (let k = 0; k < f.kinds.length; k++) {
      const kind = shapeKind(f as HoleShape, k, f.faceNames);
      if (kind !== 'plane') smooth.add(k);
      const p = f.params;
      if (kind === 'cylinder') drums.set(k, { r: p[k * 8]!, a: unit([p[k * 8 + 2]!, p[k * 8 + 3]!, p[k * 8 + 4]!]), o: [p[k * 8 + 5]!, p[k * 8 + 6]!, p[k * 8 + 7]!] });
    }
  }
  const [lo, hi]: [V3, V3] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  for (let i = 0; i < P.length; i++) {
    const [v, k] = [P[i]!, i % 3];
    if (v < lo[k]!) lo[k] = v;
    if (v > hi[k]!) hi[k] = v;
  }
  const mid = lo.map((v, k) => (v + hi[k]!) / 2) as V3;
  const vert = (t: number, c: number): V3 => {
    const v = (I ? I[t * 3 + c]! : t * 3 + c) * 3;
    return [P[v]!, P[v + 1]!, P[v + 2]!];
  };
  /** 같은 면에서 변을 나눠 가진 이웃. 면의 표가 없으면 35°보다 덜 꺾인 것 */
  const edges = new Map<string, number>();
  for (let t = 0; t < n; t++) {
    if (face && !smooth.has(face[t]!)) continue;
    const q = [vert(t, 0), vert(t, 1), vert(t, 2)];
    const names = q.map((p) => p.join());
    for (let c = 0; c < 3; c++) {
      const [i, j] = [c, (c + 1) % 3];
      const key = `${face ? face[t] : ''}|${names[i]! < names[j]! ? `${names[i]}|${names[j]}` : `${names[j]}|${names[i]}`}`;
      const had = edges.get(key);
      if (had === undefined) {
        edges.set(key, t);
        continue;
      }
      const e = [vert(had, 0), vert(had, 1), vert(had, 2)];
      const n1 = cross(sub(q[1]!, q[0]!), sub(q[2]!, q[0]!));
      const n2 = cross(sub(e[1]!, e[0]!), sub(e[2]!, e[0]!));
      const [l1, l2, le] = [Math.hypot(...n1), Math.hypot(...n2), Math.hypot(...sub(q[j]!, q[i]!))];
      if (!(l1 > 0 && l2 > 0 && le > 0)) continue;
      const turn = Math.acos(Math.min(1, Math.max(-1, dot(n1, n2) / l1 / l2)));
      if (!face && turn > (35 * Math.PI) / 180) continue;
      // 이웃의 셋째 점이 이 평면의 안쪽이면 볼록하다
      if (e.reduce((m, p) => Math.min(m, dot(sub(p, q[0]!), n1) / l1), 0) >= -1e-9 * le) continue;
      const b = Math.max(l1, l2) / le;
      const by = (b / 2) * Math.tan(turn / 4);
      pad[t] = Math.max(pad[t]!, by);
      pad[had] = Math.max(pad[had]!, by);
    }
  }
  const balls = new Float64Array(n * 4);
  for (let t = 0; t < n; t++) {
    const [a, b, c] = [vert(t, 0), vert(t, 1), vert(t, 2)];
    const m: V3 = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];
    balls.set(m, t * 4);
    balls[t * 4 + 3] = Math.max(Math.hypot(...sub(a, m)), Math.hypot(...sub(b, m)), Math.hypot(...sub(c, m)));
  }
  return { P, I, n, pad, face, drums, mid, r: Math.hypot(...sub(hi, mid)), balls };
}

/** 축의 틀로 옮긴 삼각형들: 가까운 것부터 */
interface Near {
  P: Float64Array;
  seat: Int32Array;
  pad: Float64Array;
  /** 축이 같은 원기둥의 반지름(아니면 0) */
  exact: Float64Array;
  lo: Float64Array;
  hi: Float64Array;
  /** 축에서 그림자까지의 거리 */
  r: Float64Array;
  order: number[];
}

/**
 * 축이 같은 우물의 테두리에 붙은 평평한 면은 원이 아니라 그 현까지 그려져, 공구가 걸리는 것으로 보인다: 꼭짓점이 모두 그 원이나 밖에 있고 가장 가까운 데가 현과 호 사이면 원의 반지름으로 본다.
 * 그물은 원을 많아야 20°씩 나누므로 현은 반지름의 98.4%보다 안으로 들어오지 않는다. 그보다 깊으면 진짜로 깎이지 않은 살이다
 */
function rimOf(tri: readonly P2[], d: number, round: ReadonlyMap<number, number>): number {
  const far = tri.map((p) => Math.hypot(p[0], p[1]));
  for (const r of round.values()) if (d < r && d > 0.984 * r && far.every((v) => v > (1 - 1e-4) * r) && far.some((v) => v < (1 + 1e-4) * r)) return r;
  return 0;
}
/** 끝 하나의 틀 */
export function frameAt(u: V3): [V3, V3] {
  const x = unit(cross(u, Math.abs(u[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0]));
  return [x, cross(u, x)];
}

class Around {
  private far: Near | null = null;
  private readonly near: Near;
  constructor(
    private readonly world: World,
    private readonly end: End,
    private readonly own: ReadonlySet<number>,
    private readonly reach: number,
    /** 이보다 낮은 데와, 옆으로 나갈 때 볼 가장 높은 데 */
    private readonly low: number,
    private readonly high: number,
  ) {
    this.near = this.take(0, reach, Infinity);
  }
  private take(from: number, to: number, top: number): Near {
    const { end, own, low } = this;
    const { reads, seats, mm } = this.world;
    const [X, Y] = frameAt(end.u);
    const U = end.u;
    const o = end.o;
    const [P, seat, pad, exact, lo, hi, r]: number[][] = [[], [], [], [], [], [], []];
    seats.forEach((q, i) => {
      if (own.has(i)) return;
      const f = reads[q.shape]!;
      const c = sub(q.mid, o);
      const h = dot(c, U);
      const side = Math.hypot(dot(c, X), dot(c, Y));
      if (side - q.r > to || h + q.r < low || h - q.r > top || side + q.r < from) return;
      const k = q.scale * mm;
      // 형상 → 틀: 열두 수
      const M = [X, Y, U].map((e) => [...q.cols.map((v) => dot(e, v) * mm), dot(e, sub(q.base, o))]);
      const go = (p: ArrayLike<number>, v: number, m: readonly number[]): number => m[0]! * p[v]! + m[1]! * p[v + 1]! + m[2]! * p[v + 2]! + m[3]!;
      const round = new Map<number, number>();
      for (const [g, d] of f.drums) {
        const a = M.map((m) => dot(m.slice(0, 3), d.a));
        if (Math.hypot(a[0]!, a[1]!) > 1e-4 * Math.hypot(...a)) continue;
        if (Math.hypot(go(d.o, 0, M[0]!), go(d.o, 0, M[1]!)) <= 1e-4 * d.r * k + 1e-6) round.set(g, d.r * k);
      }
      const grow = Math.max(Math.hypot(...q.cols[0]!), Math.hypot(...q.cols[1]!), Math.hypot(...q.cols[2]!)) * mm;
      for (let t = 0; t < f.n; t++) {
        if (Math.hypot(go(f.balls, t * 4, M[0]!), go(f.balls, t * 4, M[1]!)) - f.balls[t * 4 + 3]! * grow * 1.01 > to) continue;
        const z = [0, 0, 0];
        const xy = [0, 0, 0, 0, 0, 0];
        let [z0, z1] = [Infinity, -Infinity];
        for (let c2 = 0; c2 < 3; c2++) {
          const v = (f.I ? f.I[t * 3 + c2]! : t * 3 + c2) * 3;
          const w = go(f.P, v, M[2]!);
          z[c2] = w;
          if (w < z0) z0 = w;
          if (w > z1) z1 = w;
        }
        if (z1 <= low || z0 >= top) continue;
        for (let c2 = 0; c2 < 3; c2++) {
          const v = (f.I ? f.I[t * 3 + c2]! : t * 3 + c2) * 3;
          xy[c2 * 2] = go(f.P, v, M[0]!);
          xy[c2 * 2 + 1] = go(f.P, v, M[1]!);
        }
        const tri: P2[] = [[xy[0]!, xy[1]!], [xy[2]!, xy[3]!], [xy[4]!, xy[5]!]];
        const d = away(tri);
        if (d > to || (from > 0 && Math.max(...tri.map((p) => Math.hypot(p[0], p[1]))) < from)) continue;
        for (let c2 = 0; c2 < 3; c2++) P.push(xy[c2 * 2]!, xy[c2 * 2 + 1]!, z[c2]!);
        seat.push(i);
        pad.push(f.pad[t]! * k);
        exact.push((f.face && round.get(f.face[t]!)) || (round.size ? rimOf(tri, d, round) : 0));
        lo.push(z0);
        hi.push(z1);
        r.push(d);
      }
    });
    return { P: Float64Array.from(P), seat: Int32Array.from(seat), pad: Float64Array.from(pad), exact: Float64Array.from(exact), lo: Float64Array.from(lo), hi: Float64Array.from(hi), r: Float64Array.from(r), order: r.map((_, i) => i).sort((a, b) => r[a]! - r[b]!) };
  }
  /** 높이의 띠 lo ~ hi에 든 조각들을 가까운 것부터. on이 참을 돌려주면 그만둔다 */
  private each(list: Near, lo: number, hi: number, most: number, has: Has, on: (poly: P2[], t: number) => boolean | void): void {
    for (const t of list.order) {
      if (list.r[t]! - list.pad[t]! >= most) {
        // 부풀림이 다르므로 거리로는 끊지 않는다
        if (list.r[t]! >= most + this.world.pad) return;
        continue;
      }
      if (list.hi[t]! <= lo || list.lo[t]! >= hi || !has(list.seat[t]!)) continue;
      const poly = slab(list.P, t * 9, lo, hi);
      if (poly.length > 1 && on(poly, t)) return;
    }
  }
  /** 원기둥이 막히는지: 부품마다 축에서 가장 가까운 거리(반지름 안의 것만) */
  disc(r: number, lo: number, hi: number, has: Has): Map<number, number> {
    const out = new Map<number, number>();
    const { near } = this;
    this.each(near, lo, hi, r, has, (poly, t) => {
      const d = near.exact[t]! || Math.max(0, away(poly) - near.pad[t]!);
      if (d < r - 1e-9 && d < (out.get(near.seat[t]!) ?? Infinity)) out.set(near.seat[t]!, d);
    });
    return out;
  }
  /** 원기둥이 지나는 데에서 가장 낮은 것의 높이(from보다 위) */
  roof(r: number, from: number, has: Has): number {
    let best = Infinity;
    const { near } = this;
    this.each(near, from, Infinity, r, has, (poly, t) => {
      if (near.lo[t]! >= best || (near.exact[t]! || away(poly) - near.pad[t]!) >= r) return;
      // 자른 조각 가운데 반지름 안에 드는 가장 낮은 데: 띠를 반으로 좁혀 간다
      let [a, b] = [Math.max(from, near.lo[t]! - 1e-6), Math.min(best, near.hi[t]! + 1e-6)];
      const inside = (h: number): boolean => {
        const q = slab(near.P, t * 9, from, h);
        return q.length > 1 && away(q) - near.pad[t]! < r;
      };
      if (!inside(b)) return;
      for (let i = 0; i < 30 && b - a > 1e-6; i++) inside((a + b) / 2) ? (b = (a + b) / 2) : (a = (a + b) / 2);
      best = Math.min(best, b);
    });
    return best;
  }
  /** 날개가 막히는 각들과 막는 부품들. wide는 이미 막힌 각인지 어림할 때 쓰는 옆으로의 폭 */
  bar(shape: readonly P2[], wide: number, lo: number, hi: number, has: Has, hits?: Set<number>): Arcs {
    let out: Arcs = [];
    const wings = new Map<number, Wing>();
    /** 부푼 만큼 넓힌 날개: 꼭짓점을 두 방향으로 밀어 두른다(모서리에서 조금 넉넉하다) */
    const wingAt = (pad: number): Wing => {
      const key = Math.ceil(pad * 1e3) / 1e3;
      return wings.get(key) ?? wings.set(key, wingOf(key ? shape.flatMap(([x, y]) => [[x - key, y - key], [x + key, y - key], [x + key, y + key], [x - key, y + key]] as P2[]) : shape)).get(key)!;
    };
    const { far } = wingAt(0);
    const whole = (): boolean => out.length === 1 && out[0]![1] - out[0]![0] >= TURN - 2 * HAIR;
    const look = (list: Near): void =>
      this.each(list, lo, hi, far, has, (poly, t) => {
        const pad = list.pad[t]!;
        const d = away(poly);
        // 이미 막힌 각 안에 통째로 들면 건너뛴다
        if (out.length && d > wide + pad) {
          const base = Math.atan2(poly[0]![1], poly[0]![0]);
          let [a, b] = [0, 0];
          for (const [x, y] of poly) {
            let g = Math.atan2(y, x) - base;
            if (g > Math.PI) g -= TURN;
            if (g < -Math.PI) g += TURN;
            a = Math.min(a, g);
            b = Math.max(b, g);
          }
          const by = Math.asin(Math.min(1, (wide + 2 * pad) / d));
          if (tidy([[base + a - by, base + b + by]]).every(([p, q]) => out.some(([x, y]) => x <= p && y >= q))) return;
        }
        const got = blocked(poly, d, wingAt(pad));
        if (!got.length) return;
        hits?.add(list.seat[t]!);
        out = tidy([...out, ...got]);
        return whole();
      });
    look(this.near);
    if (far > this.reach && !whole()) look((this.far ??= this.take(this.reach, Infinity, this.high)));
    return out;
  }
}
type Has = (seat: number) => boolean;
/** 삼각형을 높이의 띠로 잘라 위에서 본 조각 */
function slab(P: Float64Array, k: number, lo: number, hi: number): P2[] {
  let p: V3[] = [[P[k]!, P[k + 1]!, P[k + 2]!], [P[k + 3]!, P[k + 4]!, P[k + 5]!], [P[k + 6]!, P[k + 7]!, P[k + 8]!]];
  for (const [at, w] of [[lo, 1], [hi, -1]] as const) {
    if (!Number.isFinite(at)) continue;
    const next: V3[] = [];
    for (let i = 0; i < p.length; i++) {
      const [a, b] = [p[i]!, p[(i + 1) % p.length]!];
      const [u, v] = [(a[2] - at) * w, (b[2] - at) * w];
      if (u > 0) next.push(a);
      if (u > 0 !== v > 0) {
        const t = u / (u - v);
        next.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, at]);
      }
    }
    p = next;
  }
  return p.map(([x, y]) => [x, y]);
}

interface World {
  reads: Read[];
  seats: { shape: number; mid: V3; r: number; scale: number; cols: V3[]; base: V3 }[];
  mm: number;
  /** 가장 큰 부풀림(mm) */
  pad: number;
}
function worldOf(ask: Pick<WrenchAsk, 'shapes' | 'seats' | 'mm'>, step: () => void): World {
  const reads = ask.shapes.map((s) => {
    step();
    return readForm(s);
  });
  const { mm } = ask;
  let pad = 0;
  const seats = ask.seats.map((q) => {
    const { point, way, s } = placing(q);
    const cols = ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as V3[]).map(way);
    const scale = s || Math.max(...cols.map((c) => Math.hypot(...c)));
    const f = reads[q.shape]!;
    pad = Math.max(pad, f.pad.reduce((m, v) => Math.max(m, v), 0) * scale * mm);
    return { shape: q.shape, mid: point(f.mid).map((v) => v * mm) as V3, r: f.r * scale * mm, scale, cols, base: point([0, 0, 0]).map((v) => v * mm) as V3 };
  });
  return { reads, seats, mm, pad };
}

// ───────────────────────── 공구 ─────────────────────────

/** 맞변의 열쇠(0.01 mm까지). 3/8″ = 9.525처럼 반올림의 경계에 걸린 맞변이 끝자리 때문에 둘로 갈리지 않게 살짝 올려 자른다 */
export const sizeKey = (s: number): string => String(Math.round(s * 100 + 0.01) / 100);
/** 공구의 꼴: 원기둥들과 막대들(끼운 자리의 높이), 빼려고 들어 올리는 길이 */
interface Form {
  discs: { r: number; lo: number; hi: number }[];
  bar: { long: number; c: number; lo: number; hi: number };
  lift: number;
  /** 육각의 맞변 */
  flat: number;
  /** 라쳇이면 빼지 않고 되돌린다 */
  ratchet: boolean;
  /** 옆으로 뺄 수 있는 스패너: 턱이 자루에서 틀어진 각 */
  slide?: number;
  need: number;
}
/** 양구 스패너의 턱은 자루에서 15° 틀어져 있다(뒤집어 쓰면 30°마다 물린다) */
const SLANT = Math.PI / 12;
const EPS = 0.01;

/** 이 치수의 공구를 그 육각에 끼운 꼴. 볼 자리가 여럿이면 여럿. 끼울 수 없으면 까닭 */
function formsOf(kind: ToolKind, e: End, t: Tools): Form[] | { why: 'deep' | 'short'; by: number } {
  const d = e.drive as Exclude<End['drive'], string>;
  const c = t.gap;
  const low = d.lo + EPS;
  if (kind === 'socket') {
    const x = t.out[sizeKey(d.s)]!;
    const deep = Math.max(d.hi, e.tip) - d.lo - x.deep;
    if (deep > 1e-6) return { why: 'deep', by: deep };
    const top = d.lo + x.long;
    const at = top + t.extend;
    return [{
      discs: [{ r: x.wide / 2 + c, lo: low, hi: top }, ...(t.extend > 0 ? [{ r: t.extendWide / 2 + c, lo: top, hi: at }] : []), { r: t.handleThick / 2 + c, lo: at, hi: at + t.handleThick }],
      bar: { long: t.handle + c, c: t.handleThick / 2 + c, lo: at - (t.extend > 0 ? c : 0), hi: at + t.handleThick }, lift: Math.max(d.hi, e.tip) - d.lo, flat: d.s, ratchet: true, need: t.turn.socket,
    }];
  }
  if (kind === 'spanner') {
    const x = t.out[sizeKey(d.s)]!;
    // 바닥에 붙이거나, 육각의 윗면에 맞춘다
    const spots = [...new Set([Math.max(d.lo, d.hi - x.thick), d.lo])];
    return spots.map((at): Form => ({ discs: [{ r: x.jaw / 2 + c, lo: at + EPS, hi: at + x.thick + c }], bar: { long: x.arm + c, c: barOf(x) / 2 + c, lo: at + EPS, hi: at + x.thick + c }, lift: d.hi - at, flat: d.s, ratchet: false, slide: SLANT, need: t.turn.spanner }));
  }
  if (kind === 'driver') {
    const x = t.rec[sizeKey(d.s)]!;
    const by = d.hi - d.lo - x.reach;
    if (by > 1e-6) return { why: 'short', by };
    const at = d.lo + x.reach;
    const r = x.blade / 2 + c;
    // 도는 막대가 없다: 날대 속에 든 작은 막대라, 날대가 들어가면 한 바퀴를 돈다
    return [{ discs: [{ r, lo: d.hi + EPS, hi: at }, { r: x.grip / 2 + c, lo: at, hi: at + x.hand + c }], bar: { long: r / 2, c: r / 4, lo: d.hi + EPS, hi: at }, lift: d.hi - d.lo, flat: d.s, ratchet: true, need: 0 }];
  }
  const x = t.in[sizeKey(d.s)]!;
  const [down, side] = kind === 'keyShort' ? [x.short, x.long] : [x.long, x.short];
  const by = d.hi - d.lo - (down - d.s);
  if (by > 1e-6) return { why: 'short', by };
  return [{ discs: [{ r: d.s / Math.sqrt(3) + c, lo: d.hi + EPS, hi: d.lo + down }], bar: { long: side - d.s / 2 + c, c: d.s / 2 + c, lo: Math.max(d.hi, d.lo + down - d.s - c) + EPS, hi: d.lo + down + c }, lift: d.hi - d.lo, flat: d.s, ratchet: false, need: t.turn.key }];
}
/** 스패너 자루의 폭: 머리 폭의 0.45배로 본다(앱이 정한 값) */
export const barOf = (x: Pick<OutSize, 'jaw'>): number => 0.45 * x.jaw;

const FULL: Arcs = [[0, TURN]];
/** 공구 하나를 대어 본다. quick이면 되는지만: 넣은 각만큼 돌면 더 넓은 구간을 찾지 않는다 */
function fit(a: Around, f: Form, has: Has, quick = false): Omit<Say, 'tool' | 'fix' | 'bar' | 'head'> {
  const { discs, bar, lift } = f;
  const none = (why: Why, hits: Iterable<number>, by?: number): ReturnType<typeof fit> => ({ ok: false, hold: false, from: 0, turn: 0, why, hits: [...new Set(hits)], ...(by === undefined ? {} : { by }) });
  // ── 끼운 자리와 들어 올릴 자리 ──
  let stuck: ReturnType<typeof fit> | null = null;
  for (const [why, up] of [['seat', 0], ['lift', lift]] as const) {
    const hits = new Map<number, number>();
    let [by, over] = [0, false];
    for (const d of discs)
      for (const [seat, r] of a.disc(d.r, d.lo, d.hi + up, has)) {
        hits.set(seat, r);
        // 어떤 공구로도 비킬 수 없게 축 가까이까지 덮은 것은 높이가 모자란 것이다
        if (r < 0.6 * f.flat) over = true;
        by = Math.max(by, why === 'seat' ? d.r - r : 0);
      }
if (!hits.size) continue;
    const short = (): ReturnType<typeof fit> => none('lift', hits.keys(), Math.max(...(over ? [discs[discs.length - 1]!.hi + lift - a.roof(0.6 * f.flat, discs[0]!.lo, has)] : []), ...discs.map((d) => d.hi + lift - a.roof(d.r, d.lo, has))));
    if (why === 'seat') return over ? short() : none(why, hits.keys(), by);
    // 들어 올리지 못해도 스패너는 옆으로 끼울 수 있다
    if (!f.slide) return short();
    stuck = short();
  }
  const hits = new Set<number>();
  const arm = rect(bar.long, bar.c);
  const free = (lo: number, hi: number): Arcs => flip(a.bar(arm, bar.c, lo, hi, has, hits));
  const seated = free(bar.lo, bar.hi);
  if (!seated.length) return none('turn', hits);
  const lifted: Arcs = stuck ? [] : lift > 0 ? free(bar.lo, bar.hi + lift) : seated;
  // ── 밖에서 들어오는 길: 위로 곧게 ──
  const shut = new Set<number>();
  const tall = discs.flatMap((d) => [...a.disc(d.r, d.lo, Infinity, has).keys()]);
  tall.forEach((s) => shut.add(s));
  const over = tall.length ? [] : flip(a.bar(arm, bar.c, bar.lo, Infinity, has, shut));
  const need = (f.need * Math.PI) / 180 - 1e-9;
  /** 끼울 수 있는 각들(doors)로 도는 가장 큰 구간 */
  const best = (doors: Arcs, slides: Arcs): { from: number; turn: number; hold: boolean } => {
    let got = { from: 0, turn: 0, hold: false };
    const put = (from: number, turn: number): void => {
      if (!got.hold || turn > got.turn + 1e-12) got = { from: mod(from), turn: Math.min(turn, TURN), hold: true };
    };
    const inside = (r: { from: number; size: number }, set: Arcs): [number, number][] =>
      set.flatMap(([p, q]) => {
        const at = mod(p - r.from);
        return at <= r.size + 1e-12 ? [[at, Math.min(r.size, at + q - p)] as [number, number]] : at + q - p > TURN ? [[0, Math.min(r.size, at + q - p - TURN)] as [number, number]] : [];
      });
    // 들어 올린 채로 되돌리거나, 라쳇이면 끼운 채로
    for (const r of runs(f.ratchet ? seated : lifted)) if (inside(r, both(f.ratchet ? seated : lifted, both(lifted, doors))).length) put(r.from, r.size);
    if (!f.ratchet) {
      // 밖으로 뺐다가 다시 끼우는 것: 구간에서 끼울 수 있는 첫 각과 끝 각 사이
      const all = both(seated, tidy([...both(lifted, doors), ...slides]));
      for (const r of runs(seated)) {
        const l = r.size >= TURN - 1e-9 && all.length ? [[0, TURN] as [number, number]] : inside(r, all);
        if (l.length) {
          const [p, q] = [l.reduce((m, x) => Math.min(m, x[0]), Infinity), l.reduce((m, x) => Math.max(m, x[1]), 0)];
          put(r.from + p, q - p);
        }
      }
    }
    return got;
  };
  let got = best(over, []);
  if (got.turn < (quick ? need : TURN - 1e-9)) {
    // 들어 올린 뒤 자루 쪽으로 곧게 빼기
    let out: Arcs = stuck ? [] : FULL;
    for (const d of [...discs, { r: bar.c, lo: bar.lo, hi: bar.hi }]) if (out.length) out = both(out, flip(a.bar(rect(LONG, d.r), d.r, d.lo + lift, d.hi + lift, has, shut)));
    // 스패너는 턱을 따라 옆으로도
    const slides: Arcs = [];
    if (f.slide)
      for (const w of [-1, 1]) {
        // 턱의 방향을 0으로 본 자루: 머리가 지나는 길과, 자루가 비스듬히 끌려 가는 자리
        const g = -w * f.slide;
        const [cg, sg] = [Math.cos(g), Math.sin(g)];
        const at = arm.map(([x, y]): P2 => [x * cg - y * sg, x * sg + y * cg]);
        const d = discs[0]!;
        const way = both(flip(a.bar(rect(LONG, d.r), d.r, d.lo, d.hi, has)), flip(a.bar([...at, ...at.map(([x, y]): P2 => [x + LONG, y])], bar.long, bar.lo, bar.hi, has)));
        slides.push(...way.map(([p, q]): [number, number] => [p - w * f.slide!, q - w * f.slide!]));
      }
    got = best(tidy([...over, ...out]), tidy(slides));
  }
  if (got.turn >= need) return { ok: true, ...got, hits: got.turn >= TURN - 1e-9 ? [] : [...hits] };
  if (stuck && !got.hold) return stuck;
  const widest = runs(seated).reduce((m, r) => (r.size > m.size ? r : m), { from: 0, size: 0 });
  if (widest.size < need) return { ok: false, hold: got.hold, from: got.hold ? got.from : widest.from, turn: got.hold ? got.turn : widest.size, why: 'turn', hits: [...hits] };
  return { ok: false, ...got, why: got.hold ? 'again' : 'path', hits: [...new Set([...shut, ...hits])] };
}

const KINDS: Record<'out' | 'in' | 'rec', readonly ToolKind[]> = { out: ['socket', 'spanner'], in: ['keyShort', 'keyLong'], rec: ['driver'] };
const SIDE: Record<ToolKind, 'out' | 'in' | 'rec'> = { socket: 'out', spanner: 'out', keyShort: 'in', keyLong: 'in', driver: 'rec' };
/** 공구마다 바꿔 볼 치수와 그 가장 작은 값(맞변에서). 연장대는 길어지는 쪽이다 */
const DIMS: Record<ToolKind, readonly Dim[]> = { socket: ['deep', 'wide', 'long', 'handle', 'extend'], spanner: ['jaw', 'thick', 'arm'], keyShort: ['short', 'long'], keyLong: ['long', 'short'], driver: ['blade', 'reach', 'grip', 'hand'] };
const leastOf = (dim: Dim, s: number, kind: ToolKind): number => (kind === 'driver' ? (dim === 'blade' ? s : dim === 'grip' ? 15 : 40) : kind === 'keyShort' || kind === 'keyLong' ? 2 * s : dim === 'wide' ? 1.25 * s : dim === 'jaw' ? 1.7 * s : dim === 'thick' ? 2 : dim === 'long' ? 15 : 40);
function withDim(t: Tools, kind: ToolKind, s: number, dim: Dim, value: number): Tools {
  if (dim === 'handle' || dim === 'extend') return { ...t, [dim]: value };
  const [side, key] = [SIDE[kind], sizeKey(s)] as const;
  const x = { ...t[side][key]!, [dim]: value } as OutSize & InSize & DriverSize;
  // 짧은 소켓은 속도 그만큼 얕다
  if (kind === 'socket' && dim === 'long') x.deep = Math.min(x.deep, value);
  return { ...t, [side]: { ...t[side], [key]: x } };
}
export const dimOf = (t: Tools, kind: ToolKind, s: number, dim: Dim): number => (dim === 'handle' || dim === 'extend' ? t[dim] : (t[SIDE[kind]][sizeKey(s)] as unknown as Record<Dim, number>)[dim]);

/** 드라이버의 손잡이: 3D에서 막대 자리에 원기둥으로 그린다 */
const driverBar = ({ discs }: Form, c: number): Say['bar'] => ({ lo: discs[1]!.lo, hi: discs[1]!.hi - c, long: discs[1]!.r - c, wide: 2 * (discs[1]!.r - c) });
function sayTool(a: Around, e: End, kind: ToolKind, t: Tools, has: Has, quick = false): Omit<Say, 'fix'> {
  const s = (e.drive as { s: number }).s;
  const forms = formsOf(kind, e, t);
  if (!Array.isArray(forms)) return { tool: kind, ok: false, hold: false, from: 0, turn: 0, why: forms.why, by: forms.by, hits: [], bar: { lo: 0, hi: 0, long: 0, wide: 0 }, head: { r: 0, lo: 0, hi: 0 } };
  let best: Omit<Say, 'fix'> | null = null;
  for (const f of forms) {
    const x = fit(a, f, has, quick);
    const c = t.gap;
    const [d] = f.discs;
    const now = { tool: kind, ...x, bar: kind === 'driver' ? driverBar(f, c) : { lo: f.bar.lo, hi: f.bar.hi, long: f.bar.long - c, wide: 2 * (f.bar.c - c) }, head: { r: kind === 'keyLong' || kind === 'keyShort' ? s / 2 : d!.r - c, lo: d!.lo, hi: d!.hi } };
    if (!best || Number(x.ok) > Number(best.ok) || (x.ok === best.ok && (Number(x.hold) > Number(best.hold) || (x.hold === best.hold && x.turn > best.turn)))) best = now;
    if (x.ok && (quick || x.turn >= TURN - 1e-9)) break;
  }
  return best!;
}
/** 치수 하나만 바꿔 되는 값: 줄이는 것은 되는 가장 큰 값, 연장대 · 속 깊이 · 끼우는 팔은 되는 가장 작은 값 */
function fixesOf(a: Around, e: End, x: Omit<Say, 'fix'>, t: Tools, has: Has): Say['fix'] {
  const { s } = e.drive as { s: number };
  const kind = x.tool;
  const ok = (dim: Dim, v: number): boolean => sayTool(a, e, kind, withDim(t, kind, s, dim, v), has, true).ok;
  const out: Say['fix'] = [];
  for (const dim of DIMS[kind]) {
    const now = dimOf(t, kind, s, dim);
    const more = dim === 'extend' || dim === 'reach' || dim === 'deep' || (x.why === 'short' && dim === DIMS[kind][0]);
    if (dim === 'deep' && x.why !== 'deep') continue;
    if (x.why === 'deep' && dim !== 'deep') continue;
    let [good, bad] = more ? [dim === 'extend' || dim === 'reach' ? now + 600 : now + x.by!, now] : [leastOf(dim, s, kind), now];
    if ((!more && good >= now) || !ok(dim, good)) continue;
    for (let i = 0; i < 11 && Math.abs(good - bad) > 0.05; i++) ok(dim, (good + bad) / 2) ? (good = (good + bad) / 2) : (bad = (good + bad) / 2);
    // 말할 때 반올림해도 되는 쪽으로: 0.1 mm
    out.push({ dim, value: more ? Math.ceil(good * 10 - 1e-6) / 10 : Math.floor(good * 10 + 1e-6) / 10 });
  }
  return out;
}

/** 볼트나 너트를 넣는 길: 물러난 거리만큼 들어 올리고, 위로나 옆으로 곧게 */
function pathOf(a: Around, e: End, has: Has): PathSay {
  const { r, lo, hi, back, stem, sunk = 0 } = e.body;
  const low = lo + EPS;
  const up = a.disc(r, low, hi + back, has);
  if (up.size) return { ok: false, why: 'lift', hits: [...up.keys()] };
  const tall = a.disc(r, low, Infinity, has);
  if (!tall.size) return { ok: true, hits: [] };
  const hits = new Set(tall.keys());
  let out = flip(a.bar(rect(LONG, r), r, Math.max(lo, lo + back - sunk) + EPS, hi + back, has, hits));
  if (stem && out.length) out = both(out, flip(a.bar(rect(LONG, stem), stem, low, lo + back, has, hits)));
  return out.length ? { ok: true, hits: [] } : { ok: false, why: 'path', hits: [...hits] };
}

/** 끝 하나의 둘레: 이 공구들이 닿는 데까지 */
function around(world: World, e: End, own: ReadonlySet<number>, list: readonly Tools[]): Around {
  const d = typeof e.drive === 'string' ? null : e.drive;
  let [reach, tall] = [0, 0];
  for (const t of list) {
    const x = d && t[d.how][sizeKey(d.s)]!;
    const arms = !x ? [0] : 'arm' in x ? [t.handle, x.arm, x.wide, x.jaw] : 'grip' in x ? [x.blade, x.grip] : [x.long, x.short];
    const high = !x ? 0 : 'grip' in x ? x.reach + x.hand + d!.hi - d!.lo : 'arm' in x ? Math.max(x.long, x.thick) + t.extend + t.handleThick + Math.max(d!.hi, e.tip) - d!.lo : x.long + d!.hi - d!.lo;
    reach = Math.max(reach, Math.max(...arms, e.body.r) + t.gap + t.handleThick + 5);
    tall = Math.max(tall, Math.max(e.body.hi + e.body.back, (d?.hi ?? 0) + high + t.extend) + t.gap + 700);
  }
  return new Around(world, e, own, reach, Math.min(e.body.lo, d?.lo ?? 0), tall);
}

/** 대어 볼 공구 하나(613차): 맞변의 열쇠와, 넣은 치수에서 바꿀 것 */
export interface Trial {
  tool: 'socket' | 'spanner' | 'key';
  key: string;
  dims: Partial<OutSize & InSize>;
}
/** 볼트의 끝 하나에 공구 하나를 대어 본 답. 육각 렌치는 두 쪽 가운데 나은 것 */
export interface TrySay {
  end: number;
  trial: number;
  say: Omit<Say, 'fix'>;
}
/** 다 놓인 채로 공구마다 볼트마다 되는지. 맞변이 같은 끝에만 대어 본다 */
export function tryTools(ask: WrenchAsk, trials: readonly Trial[], onProgress: (done: number, total: number) => void = () => {}): TrySay[][] {
  const { joints, tools } = ask;
  const total = ask.shapes.length + joints.length;
  let done = 0;
  const world = worldOf(ask, () => onProgress(done++, total));
  const own = trials.map(({ tool, key, dims }): Tools => {
    const side = tool === 'key' ? 'in' : 'out';
    const x = { ...tools[side][key]!, ...dims } as OutSize & InSize;
    // 소켓의 속은 길이보다 깊을 수 없다
    if (tool === 'socket') x.deep = Math.min(x.deep, x.long);
    return { ...tools, [side]: { ...tools[side], [key]: x } };
  });
  const score = (x: Omit<Say, 'fix'>): number => Number(x.ok) * 100 + Number(x.hold) * 10 + x.turn;
  return joints.map((j) => {
    onProgress(done++, total);
    return j.ends.flatMap((e, end): TrySay[] => {
      const { drive: d } = e;
      if (typeof d === 'string') return [];
      const mine = trials.flatMap((t, i) => ((t.tool === 'key') === (d.how === 'in') && d.how !== 'rec' && t.key === sizeKey(d.s) ? [i] : []));
      if (!mine.length) return [];
      const view = around(world, e, new Set(j.own), mine.map((i) => own[i]!));
      return mine.map((trial) => {
        const { tool } = trials[trial]!;
        const says = (tool === 'key' ? KINDS.in : [tool]).map((k) => sayTool(view, e, k, own[trial]!, () => true));
        return { end, trial, say: says.reduce((m, x) => (score(x) > score(m) ? x : m)) };
      });
    });
  });
}

/** 부품을 차례로 빼며 볼트마다 대어 보는 눈(616차): 그 볼트를 풀 때 이미 없는 것(자리)들을 빼고 본 답 */
export function wrenchEyes(ask: WrenchAsk): (joint: number, gone: ReadonlySet<number>) => EndSay[] {
  const world = worldOf(ask, () => {});
  const known = new Map<number, Around[]>();
  return (joint, gone) => {
    const j = ask.joints[joint]!;
    let views = known.get(joint);
    if (!views) known.set(joint, (views = j.ends.map((e) => around(world, e, new Set(j.own), [ask.tools]))));
    const has: Has = (s) => !gone.has(s);
    return j.ends.map((e, i): EndSay => {
      const path = pathOf(views[i]!, e, has);
      if (typeof e.drive === 'string') return { path, tools: [], unknown: e.drive };
      return { path, tools: KINDS[e.drive.how].map((k) => ({ ...sayTool(views[i]!, e, k, ask.tools, has), fix: [] })) };
    });
  };
}

type Maybe = 0 | 1 | 2;
/** 볼트 하나를 조일 수 있는지(2 됨, 1 모름, 0 안 됨): 어느 한 끝을 돌리고 나머지를 잡는다 */
export function verdict(ends: readonly EndSay[]): Maybe {
  if (ends.some((e) => !e.path.ok)) return 0;
  const turn = (e: EndSay): Maybe => (e.unknown ? 1 : e.tools.some((t) => t.ok) ? 2 : 0);
  const hold = (e: EndSay): Maybe => (e.unknown ? 1 : e.tools.some((t) => t.hold || t.ok) ? 2 : 0);
  return ends.reduce<Maybe>((m, _, i) => Math.max(m, ends.reduce<Maybe>((n, q, k) => Math.min(n, k === i ? turn(q) : hold(q)) as Maybe, 2)) as Maybe, ends.length ? 0 : 1);
}

export function findWrench(ask: WrenchAsk, onProgress: (done: number, total: number) => void = () => {}): WrenchResult {
  const { joints, tools } = ask;
  const total = ask.shapes.length + joints.length;
  let done = 0;
  const world = worldOf(ask, () => onProgress(done++, total));
  /** 볼트와 너트 · 와셔의 자리 → 볼트의 번호 */
  const whose = new Map<number, number>();
  joints.forEach((j, i) => j.own.forEach((s) => whose.set(s, i)));
  const out = joints.map((j, me): JointSay => {
    onProgress(done++, total);
    const own = new Set(j.own);
    const views = j.ends.map((e) => around(world, e, own, [tools]));
    const look = (has: Has): EndSay[] =>
      j.ends.map((e, i) => {
        const path = pathOf(views[i]!, e, has);
        if (typeof e.drive === 'string') return { path, tools: [], unknown: e.drive };
        return { path, tools: KINDS[e.drive.how].map((k) => ({ ...sayTool(views[i]!, e, k, tools, has), fix: [] })) };
      });
    const all: Has = () => true;
    const ends = look(all);
    const now = verdict(ends);
    const say: JointSay = { state: now === 2 ? 'yes' : now ? 'unknown' : 'no', ends, later: [], parts: [] };
    // 안 되는 공구마다 무엇을 줄이면 되는지
    ends.forEach((e, i) => e.tools.forEach((t) => !t.ok && (t.fix = fixesOf(views[i]!, j.ends[i]!, t, tools, all))));
    if (now) return say;
    // ── 다른 볼트가 없으면 되는가, 조이지 않는 부품이 없으면 되는가 ──
    const mine = new Set(j.held);
    const other = (s: number): number | undefined => {
      const k = whose.get(s);
      return k === me ? undefined : k;
    };
    const bare: Has = (s) => other(s) === undefined;
    const alone: Has = (s) => bare(s) && mine.has(s);
    const [first, second] = [verdict(look(bare)), verdict(look(alone))];
    if (!first && !second) return say;
    const name = (l: readonly EndSay[]): number[] => l.flatMap((e) => [...e.path.hits, ...e.tools.flatMap((t) => t.hits)]);
    /** 없애면 되는 것들(of가 이름을 준 것 가운데): 막은 것으로 적힌 것부터 빼 보고, 되면 하나씩 되돌려 없어도 되는 것을 남긴다. 다 빼도 안 되면 null */
    const clear = <T>(base: Has, of: (s: number) => T | undefined): T[] | null => {
      const without = (gone: ReadonlySet<T>): EndSay[] => look((s) => base(s) && !(of(s) !== undefined && gone.has(of(s)!)));
      let gone = new Set<T>();
      for (let seen = without(gone); !verdict(seen); seen = without(gone)) {
        const more = name(seen).flatMap((s) => (of(s) === undefined || gone.has(of(s)!) ? [] : [of(s)!]));
        if (!more.length) return null;
        gone = new Set([...gone, ...more]);
      }
      for (const x of [...gone]) {
        const less = new Set([...gone].filter((y) => y !== x));
        if (verdict(without(less))) gone = less;
      }
      return [...gone];
    };
    const part = (s: number): number | undefined => (mine.has(s) || own.has(s) || other(s) !== undefined ? undefined : s);
    if (first) {
      say.later = clear(all, other) ?? [];
      if (!say.later.length) return say;
    } else {
      // 볼트를 모두 뺀 데서 부품을 가린 뒤, 볼트를 되돌려 본다
      const parts = clear(bare, part);
      if (!parts) return say;
      say.parts = parts;
      const gone = new Set(parts);
      const later = clear((s) => !gone.has(s), other);
      if (!later) return { ...say, parts: [] };
      say.later = later;
    }
    const [gone, after] = [new Set(say.parts), new Set(say.later)];
    say.then = look((s) => !gone.has(s) && !(other(s) !== undefined && after.has(other(s)!)));
    say.state = verdict(say.then) === 2 ? (first ? 'order' : 'before') : 'unknown';
    return say;
  });
  // ── 차례: 서로 먼저여야 하는 것을 가리고, 앞뒤가 매인 것만 세운다 ──
  const after = out.map((x) => x.later);
  const order: number[] = [];
  const state = new Uint8Array(out.length);
  const stack: number[] = [];
  const knots = new Set<number>();
  const visit = (i: number): void => {
    state[i] = 1;
    stack.push(i);
    for (const k of after[i]!) {
      if (state[k] === 1) for (let q = stack.length - 1; q >= 0; q--) {
        knots.add(stack[q]!);
        if (stack[q] === k) break;
      }
      else if (!state[k]) visit(k);
    }
    stack.pop();
    state[i] = 2;
    order.unshift(i);
  };
  const tied = new Set(after.flatMap((l, i) => (l.length ? [i, ...l] : [])));
  for (let i = out.length - 1; i >= 0; i--) if (tied.has(i) && !state[i]) visit(i);
  for (const i of knots) Object.assign(out[i]!, { knot: true, state: 'no' satisfies State });
  onProgress(total, total);
  return { joints: out, order: knots.size ? order.filter((i) => !knots.has(i)) : order };
}

// ───────────────────────── 길이를 바꿀 자리(618차) ─────────────────────────

/** 길이를 바꿔 볼 볼트 하나. 길이는 mm이고, 높이는 볼트의 길이를 재는 자리(o)에서 끝(a) 쪽으로 잰다 */
export interface Reach {
  o: V3;
  a: V3;
  seat: number;
  /** 볼트와 그 너트 · 와셔: 머리 쪽 길을 볼 때는 뺀다 */
  own: number[];
  /** 나사의 반지름, 머리의 반지름과 높이 */
  r: number;
  head: { r: number; hi: number };
  /** 물리기 시작하는 자리 */
  from: number;
  /** 지나는 부품마다 그 살이 끝나는 자리. 막힌 구멍이 난 부품은 null(바닥은 구멍의 깊이로 안다) */
  past: [seat: number, hi: number | null][];
}
/** 끝 쪽에서 처음 막는 것(ahead)과 머리를 곧게 물릴 수 있는 만큼(behind). 물리기 전에 이미 뚫고 있는 부품이 있으면 pierced */
export interface Room {
  ahead: { z: number; seat: number } | null;
  behind: { z: number; seat: number } | null;
  pierced: number | null;
}
/** 일의 양: 볼트마다 그 둘레에 상자가 걸치는 부품의 삼각형을 두 쪽으로 한 번씩 */
export function roomsOf(ask: Pick<WrenchAsk, 'shapes' | 'seats' | 'mm'> & { reaches: readonly Reach[] }, onProgress: (done: number, total: number) => void = () => {}): Room[] {
  const total = ask.shapes.length + ask.reaches.length;
  let done = 0;
  const world = worldOf(ask, () => onProgress(done++, total));
  return ask.reaches.map((x) => {
    onProgress(done++, total);
    const look = (u: V3, own: readonly number[], r: number): Around => new Around(world, { o: x.o, u, drive: 'plain', body: { r, lo: 0, hi: 0, back: 0 }, tip: 0 }, new Set(own), r + world.pad + 1, 0, 0);
    /** 반지름 r이 지날 때 from보다 위에서 처음 막는 것 */
    const first = (view: Around, r: number, from: number, has: Has): { z: number; seat: number } | null => {
      const z = view.roof(r, from, has);
      if (!Number.isFinite(z)) return null;
      const near = view.disc(r, Math.max(from, z - 1e-3), z + 1e-3, has);
      return { z, seat: [...near].reduce((m, q) => (q[1] < m[1] ? q : m), [-1, Infinity])[0] };
    };
    const least = (l: readonly ({ z: number; seat: number } | null)[]): { z: number; seat: number } | null => l.reduce((m, q) => (q && (!m || q.z < m.z) ? q : m), null);
    const on = look(x.a, [x.seat], x.r);
    const met = new Map(x.past);
    const other: Has = (s) => !met.has(s);
    const through = first(on, 0.98 * x.r, EPS, other);
    // 호칭대로 그린 다른 나사 구멍은 반지름이 볼트와 같다: 꼭 맞는 구멍도 막는 것으로 친다
    const wide = 1.02 * x.r;
    const ahead = least([
      first(on, wide, Math.max(EPS, x.from), other),
      // 지나온 부품도 그 구멍을 나온 뒤에 다른 데가 막을 수 있다(ㄷ자로 굽은 판의 건너편)
      ...[...met].map(([seat, hi]) => (hi === null ? null : first(on, wide, hi + Math.max(0.05, 0.04 * x.r), (s) => s === seat))),
    ]);
    const off = look(x.a.map((c) => 0 - c) as V3, x.own, x.head.r);
    const roof = first(off, 0.99 * x.head.r, x.head.hi + EPS, () => true);
    return { ahead, behind: roof && { z: roof.z - x.head.hi, seat: roof.seat }, pierced: through && through.z < x.from - 0.05 ? through.seat : null };
  });
}
