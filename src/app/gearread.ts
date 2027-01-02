/**
 * 기어의 이 읽기(630차 — 순수, DOM 없음. 검사 워커 check.worker.ts가 화면 밖에서 돌린다): 부품의 단면에서 축 둘레로 고르게 되풀이되는 이를 찾아, 온 바퀴의 잇수 · 이끝원과 이뿌리원 · 너비와, 옆면의 점에 가장 잘 맞는 인벌류트의 기초원을 낸다.
 * 두 기어의 맞물림은 gearmesh.ts, 모듈과 압력각의 짝과 말은 gearask.ts다.
 *
 * - 점은 면 위의 꼭짓점만 쓴다: 옆면의 식이 자유 곡면이어도 된다. 축에 나란한 옆면이면 높이와 상관없이 한 곡선에 놓인다. 평면인 토막은 그 사이도 면 위라 함께 본다(꺾은선이나 곧은 선으로 어림해 그린 이가 점에서만 맞는 것을 인벌류트라고 하지 않게)
 * - 잇수는 이의 간격으로 낸다: 이가 몇 개 빠진 부채꼴에서 있는 이만 세지 않는다
 * - 인벌류트: 기초원에서 굴린 각 t에서 반지름 r = rb√(1 + t²), 돌아간 각 t − atan t. 이의 반 각 H(r) = η − (tan φ − φ), cos φ = rb ÷ r. rb와 η 둘만 맞추고, 어긋남은 옆면에 수직으로 rb × (각의 차)다
 * - 기어라고 하지 않는 것: 이가 낮은 것(스플라인 · 풀리 · 스프로킷 · 널링 · 다각형 — 이의 높이가 간격의 0.48배가 안 됨), 너무 뾰족한 것(세레이션), 옆면이 인벌류트에서 이의 높이의 0.002배 넘게 벗어났거나 곧은 선에도 그만큼 잘 맞는 것. 이가 높고 고른데 읽지 못하는 것은 까닭과 함께 돌려준다
 * - 아직 읽지 않는 것: 비스듬한 이(헬리컬) · 베벨 · 안쪽 이 · 랙. 앞의 셋은 알아보고 그렇게 말한다
 * 길이는 그 형상의 단위. 일의 양: 축의 방향과 높이마다 삼각형 한 번(형상마다 많아야 축 아홉 × 높이 다섯), 이의 둘레의 점 × 맞추는 횟수
 */
import { shapeKind } from '../facekind';
import { across, along, cross, dot, len, lines, sub, unit, type V3 } from './fits';
import type { HoleShape } from './holes';

export type P2 = [x: number, y: number];
/** 읽은 기어 하나(형상의 좌표와 단위) */
export interface GearShape {
  /** 축 위의 점과 방향, 각을 재는 가로 방향 */
  o: V3;
  a: V3;
  u: V3;
  /** 이의 너비: 점에서 축을 따라 */
  lo: number;
  hi: number;
  /** 온 바퀴의 잇수(부채꼴이 온 바퀴를 나누어떨어지지 않으면 소수) */
  n: number;
  /** 있는 이의 차례와, 0번 이의 가운데 각. 이 k의 가운데는 turn + 2π·k ÷ n */
  have: number[];
  turn: number;
  /** 이끝 · 이뿌리 · 기초원의 반지름, 인벌류트인 데의 처음과 끝 */
  ra: number;
  rf: number;
  rb: number;
  rs: number;
  re: number;
  /** 기초원에서 이의 반 각과, 인벌류트에서 벗어난 가장 큰 거리(옆면에 수직으로) */
  eta: number;
  off: number;
  /** 이뿌리의 가운데에서 이끝의 가운데까지 반쪽의 점들: 반지름 · 이의 가운데에서 잰 각 */
  half: Float64Array;
  /** 이의 면들(강조할 것) */
  faces: number[];
}
/** 읽지 못하는 까닭: 비스듬한 이 · 원뿔꼴 · 옆면이 축에 나란하지 않음 · 안쪽 이 · 인벌류트가 아님 · 이가 낮거나 뾰족해 기어로 보지 않음 */
export type GearWhy = 'helix' | 'bevel' | 'draft' | 'inner' | 'shape' | 'low';
export interface OddGear {
  why: GearWhy;
  n: number;
  o: V3;
  a: V3;
  lo: number;
  hi: number;
  /** 가장 먼 데의 반지름 */
  r: number;
  /** 인벌류트가 아니면 가장 가까운 인벌류트에서 벗어난 거리 */
  off?: number;
  faces: number[];
}
export interface GearRead {
  gears: GearShape[];
  odd: OddGear[];
}

const TURN = 2 * Math.PI;
/** 이의 높이 ÷ 간격이 이보다 낮으면 기어가 아니다: 기어는 2.25 ÷ π = 0.72, 낮은 이도 1.8 ÷ π = 0.57이고 인벌류트 스플라인은 0.43을 넘지 않는다 */
const TALL = 0.48;
/** 인벌류트로 볼 벗어남(이의 높이의 몫) */
const TRUE = 0.002;
/** 온 바퀴의 잇수로 볼 가장 적은 수, 있어야 할 이의 수 */
const [LEAST, SEEN] = [5, 4];
/** 옆면이 축에 나란하다고 볼 기울기 */
const UPRIGHT = 2e-3;
/** 인벌류트의 각 함수 */
export const inv = (t: number): number => Math.tan(t) - t;
/** 기초원이 rb일 때 반지름 r에서의 그 값(기초원 안이면 0) */
export const invAt = (r: number, rb: number): number => { const t = Math.sqrt(Math.max(0, (r / rb) ** 2 - 1)); return t - Math.atan(t); };

// ───────────────────────── 자르기 ─────────────────────────

/** 자른 둘레 하나: 살을 왼쪽에 두고 도는 점들. f는 앞 점에서 그 점까지의 면, tilt는 그 토막의 면이 축에서 기운 만큼(법선과 축의 내적) */
interface Loop {
  p: P2[];
  f: number[];
  tilt: number[];
}
interface Frame {
  o: V3;
  u: V3;
  v: V3;
  a: V3;
}
/** 면 하나의 높이의 범위와 축에서의 거리의 범위 */
interface Body {
  s: HoleShape;
  tris: number;
  faceOf: Int32Array;
  at: (corner: number) => number;
}
function bodyOf(s: HoleShape): Body {
  const I = s.indices;
  const tris = (I ? I.length : s.positions.length / 3) / 3;
  const faceOf = new Int32Array(tris);
  for (let f = 0; f < s.kinds.length; f++) faceOf.fill(f, s.triStart[f]!, s.triStart[f + 1]!);
  return { s, tris, faceOf, at: I ? (c) => I[c]! * 3 : (c) => c * 3 };
}
/** 축에 수직인 평면(높이 z)으로 자른 닫힌 둘레들. exact면 점을 자른 자리가 아니라 지나간 모서리의 두 끝(면 위의 점)을 축을 따라 내려다본 자리로 적는다: 옆면이 축에 나란할 때만 맞다 */
function loopsAt({ s: { positions: P }, tris, faceOf, at }: Body, { o, u, v, a }: Frame, z: number): { rough: Loop[]; exact: Loop[] } {
  const ids = new Map<string, number>();
  /** 같은 자리의 꼭짓점은 한 번호로(면마다 꼭짓점을 따로 둔다) */
  const weld = (i: number): number => { const k = `${P[i]!} ${P[i + 1]!} ${P[i + 2]!}`; let n = ids.get(k); if (n === undefined) ids.set(k, (n = ids.size)); return n; };
  const flat = (i: number): P2 => { const d: V3 = [P[i]! - o[0], P[i + 1]! - o[1], P[i + 2]! - o[2]]; return [dot(d, u), dot(d, v)]; };
  const base = dot(o, a) + z;
  const high = (i: number): number => P[i]! * a[0] + P[i + 1]! * a[1] + P[i + 2]! * a[2] - base;
  /** 지나간 모서리마다: 자른 자리와 두 끝(평면 아래 · 위) */
  interface Node { p: P2; ends: [P2, P2]; next: string | null; f: number; tilt: number; open: boolean }
  const nodes = new Map<string, Node>();
  const node = (i: number, j: number, hi: number, hj: number): string => {
    const [p, q] = [weld(i), weld(j)];
    const k = p < q ? `${p} ${q}` : `${q} ${p}`;
    if (!nodes.has(k)) {
      const [A, B] = [flat(i), flat(j)];
      const t = hi / (hi - hj);
      nodes.set(k, { p: [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t], ends: hi > 0 ? [B, A] : [A, B], next: null, f: -1, tilt: 0, open: false });
    }
    return k;
  };
  for (let t = 0; t < tris; t++) {
    const c = [at(t * 3), at(t * 3 + 1), at(t * 3 + 2)] as const;
    const h = [high(c[0]), high(c[1]), high(c[2])] as const;
    if (h[0] > 0 === h[1] > 0 && h[0] > 0 === h[2] > 0) continue;
    // 살을 왼쪽에 두고: 아래로 내려가는 모서리에서 올라오는 모서리로
    let [from, to] = ['', ''];
    for (let k = 0; k < 3; k++) {
      const m = (k + 1) % 3;
      if (h[k]! > 0 === h[m]! > 0) continue;
      const id = node(c[k]!, c[m]!, h[k]!, h[m]!);
      if (h[k]! > 0) from = id;
      else to = id;
    }
    const n = cross([P[c[1]]! - P[c[0]]!, P[c[1] + 1]! - P[c[0] + 1]!, P[c[1] + 2]! - P[c[0] + 2]!], [P[c[2]]! - P[c[0]]!, P[c[2] + 1]! - P[c[0] + 1]!, P[c[2] + 2]! - P[c[0] + 2]!]);
    const q = nodes.get(from)!;
    if (q.next !== null) q.open = true;
    [q.next, q.f, q.tilt] = [to, faceOf[t]!, Math.abs(dot(n, a)) / (len(n) || 1)];
  }
  const used = new Set<string>();
  const [rough, exact]: [Loop[], Loop[]] = [[], []];
  // 그물의 좌표는 반 정밀도다: 위아래의 같은 자리도 끝자리는 다르다
  const near = (p: P2, q: P2): boolean => Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) <= 1e-6 * (Math.abs(p[0]) + Math.abs(p[1])) + 1e-12;
  for (const first of nodes.keys()) {
    if (used.has(first)) continue;
    const walk: Node[] = [];
    let k: string | null = first;
    while (k !== null && !used.has(k)) {
      used.add(k);
      const q: Node = nodes.get(k)!;
      walk.push(q);
      k = q.next;
    }
    if (k !== first || walk.length < 3 || walk.some((q) => q.open)) continue;
    // 축에 나란한 모서리에서 시작하면 첫 점의 차례를 짐작하지 않아도 된다. 없으면 두 끝이 가장 가까운 데에서
    const wide = (q: Node): number => Math.abs(q.ends[0][0] - q.ends[1][0]) + Math.abs(q.ends[0][1] - q.ends[1][1]);
    const from = walk.reduce((m, q, i) => (wide(q) < wide(walk[m]!) ? i : m), 0);
    const ring = [...walk.slice(from), ...walk.slice(0, from)];
    const [one, two]: [Loop, Loop] = [{ p: [], f: [], tilt: [] }, { p: [], f: [], tilt: [] }];
    const add = (l: Loop, p: P2, { f, tilt }: Pick<Node, 'f' | 'tilt'>): void => {
      l.p.push(p);
      l.f.push(f);
      l.tilt.push(tilt);
    };
    const before = (i: number): Node => ring[(i + ring.length - 1) % ring.length]!;
    ring.forEach((q, i) => add(one, q.p, before(i)));
    // 아래의 꼭짓점과 위의 꼭짓점은 저마다 가는 쪽의 차례로 늘어서 있다(나눈 수는 다를 수 있다). 한 곡선 위의 것이므로 가까운 것부터 섞는다
    const rows = ([0, 1] as const).map((k) => ring.flatMap((q, i) => (i && near(q.ends[k], ring[i - 1]!.ends[k]) ? [] : [{ p: q.ends[k], by: before(i) }])));
    for (const l of rows) if (l.length > 1 && near(l[0]!.p, l[l.length - 1]!.p)) l.pop();
    const [low, up] = rows as [(typeof rows)[number], (typeof rows)[number]];
    let last = low[0]!.p;
    let go: P2 = [0, 0];
    for (let a = 0, b = 0; a < low.length || b < up.length;) {
      const [x, y] = [low[a], up[b]];
      const both = x && y && near(x.p, y.p);
      const away = (q: { p: P2 }): number => Math.hypot(q.p[0] - last[0], q.p[1] - last[1]);
      // 한쪽만 온 길 쪽에 있으면 뒤처진 것이다: 먼저 적어 따라잡게 한다(귀에서는 두 줄에 그 귀가 함께 있어 나란히 간다)
      const late = (q: { p: P2 }): boolean => (q.p[0] - last[0]) * go[0] + (q.p[1] - last[1]) * go[1] < 0;
      const pick = !y ? x! : !x ? y : late(x) !== late(y) ? (late(x) ? x : y) : away(x) <= away(y) ? x : y;
      if (both || pick === x) a++;
      if (both || pick === y) b++;
      go = [pick.p[0] - last[0], pick.p[1] - last[1]];
      last = pick.p;
      add(two, last, pick.by);
    }
    rough.push(one);
    exact.push(two);
  }
  return { rough, exact };
}
// ───────────────────────── 고르게 선 이 ─────────────────────────

/** 둘레에서 찾은 고른 이 */
interface Row {
  /** 안쪽으로 난 이 */
  inner: boolean;
  n: number;
  have: number[];
  turn: number;
  /** 이끝과 이뿌리 */
  tip: number;
  root: number;
  /** 이마다: 차례, 이끝의 점 번호와 양옆의 이뿌리의 점 번호, 옆에 이가 더 있는지(아래 · 위) */
  teeth: { k: number; top: number; from: number; to: number; beside: [boolean, boolean] }[];
  /** 가운데에서 본 점들 */
  r: Float64Array;
  /** 이은 각 */
  w: Float64Array;
}
/** 둘레의 반지름이 커졌다 작아지는 데에서 고른 이를 찾는다 */
function rowOf({ p }: Loop, [cx, cy]: P2, inner: boolean): Row | null {
  const many = p.length;
  const r = new Float64Array(many);
  const w = new Float64Array(many);
  let start = 0;
  let far = 0;
  for (let i = 0; i < many; i++) {
    r[i] = Math.hypot(p[i]![0] - cx, p[i]![1] - cy);
    far = Math.max(far, r[i]!);
  }
  const sign = inner ? -1 : 1;
  for (let i = 1; i < many; i++) if (sign * r[i]! > sign * r[start]!) start = i;
  // 가장 높은 데에서 시작해 한 바퀴: 이만큼 오르내려야 이로 본다
  const step = 0.005 * (inner ? r[start]! : far);
  const turn = (i: number, j: number): number => { const [a, b, c, d] = [p[i]![0] - cx, p[i]![1] - cy, p[j]![0] - cx, p[j]![1] - cy]; return Math.atan2(a * d - b * c, a * c + b * d); };
  const at = (k: number): number => (start + k) % many;
  w[start] = Math.atan2(p[start]![1] - cy, p[start]![0] - cx);
  for (let k = 1; k < many; k++) w[at(k)] = w[at(k - 1)]! + turn(at(k - 1), at(k));
  const round = w[at(many - 1)]! + turn(at(many - 1), start) - w[start]!;
  const tops: number[] = [0];
  const pits: number[] = [];
  let [up, best] = [false, 0];
  for (let k = 1; k <= many; k++) {
    const v = sign * r[at(k)]!;
    const b = sign * r[at(best)]!;
    if (up ? v > b : v < b) best = k;
    else if (Math.abs(v - b) > step) {
      if (up) tops.push(best);
      else pits.push(best);
      [up, best] = [!up, k];
    }
  }
  if (!up && pits.length < tops.length) pits.push(best);
  if (tops.length > pits.length) tops.pop();
  if (tops.length < SEEN) return null;
  // 이끝의 반지름이 같은 것이 가장 많은 무리
  const order = tops.map((k, i) => ({ i, v: r[at(k)]! })).sort((x, y) => x.v - y.v);
  const wide = 0.3 * step;
  let pick: [number, number] = [0, 0];
  for (let i = 0, j = 0; i < order.length; i++) {
    while (j < order.length && order[j]!.v - order[i]!.v <= wide) j++;
    if (j - i > pick[1] - pick[0]) pick = [i, j];
  }
  const own = new Set(order.slice(...pick).map((x) => x.i));
  if (own.size < SEEN) return null;
  const list = [...own].sort((x, y) => x - y);
  const pit = (i: number): number => pits[(i + pits.length) % pits.length]!;
  const gaps = list.filter((i) => own.has((i + 1) % tops.length)).map((i) => r[at(pit(i))]!).sort((x, y) => x - y);
  if (gaps.length < SEEN - 1) return null;
  const tip = order[pick[inner ? 0 : 1] - (inner ? 0 : 1)]!.v;
  const root = gaps[gaps.length >> 1]!;
  const mid = (tip + root) / 2;
  /** 이끝에서 한쪽으로 내려가며 가운데 높이를 지나는 각 */
  const edge = (from: number, to: number): number | null => {
    const way = Math.sign(to - from);
    for (let k = from; k !== to; k += way) {
      const [i, j] = [((at(0) + k) % many + many) % many, ((at(0) + k + way) % many + many) % many];
      if (sign * (r[i]! - mid) >= 0 === sign * (r[j]! - mid) >= 0) continue;
      const t = (r[i]! - mid) / (r[i]! - r[j]!);
      return w[i]! + (way > 0 ? turn(i, j) : turn(i, j)) * t;
    }
    return null;
  };
  const teeth: { c: number; half: number; i: number; from: number; to: number }[] = [];
  for (const i of list) {
    const top = tops[i]!;
    const [from, to] = [i ? pits[i - 1]! : pits[pits.length - 1]! - many, pits[i]!];
    const [a, b] = [edge(top, from), edge(top, to)];
    if (a === null || b === null) return null;
    // from이 한 바퀴 앞이면 각도 그만큼 앞이다
    const lo = from < 0 && a > w[at(top)]! + Math.PI ? a - Math.abs(round) : from < 0 && a < w[at(top)]! - Math.PI ? a + Math.abs(round) : a;
    // 바깥 이는 도는 쪽이 살을 왼쪽에 둔 쪽(각이 는다), 안쪽 이는 그 반대다
    if ((b - lo) * sign <= 0) continue;
    teeth.push({ c: (lo + b) / 2, half: Math.abs(b - lo) / 2, i, from, to });
  }
  if (teeth.length < SEEN) return null;
  teeth.sort((x, y) => mod(x.c, TURN) - mod(y.c, TURN));
  const diff = teeth.map((x, i) => mod(teeth[(i + 1) % teeth.length]!.c - x.c, TURN));
  const least = diff.reduce((m, d) => Math.min(m, d), Infinity);
  const even = diff.filter((d) => d < 1.03 * least);
  if (!(least > 1e-6) || even.length < SEEN - 1) return null;
  const mean = even.reduce((n, d) => n + d, 0) / even.length;
  const near = Math.round(TURN / mean);
  const n = Math.abs(TURN / mean - near) < 0.01 ? near : TURN / mean;
  if (n < LEAST - 0.01) return null;
  const pitch = TURN / n;
  const half = teeth.map((x) => x.half).sort((x, y) => x - y)[teeth.length >> 1]!;
  const first = teeth[0]!.c;
  const k = teeth.map((x) => mod(x.c - first, TURN) / pitch);
  // 부채꼴이 온 바퀴를 나누지 않으면 마지막은 첫 이와 맞지 않아도 된다
  const held = k.map(Math.round);
  const shift = k.reduce((m, v, i) => m + v - held[i]!, 0) / k.length;
  if (k.some((v, i) => Math.abs(v - held[i]! - shift) > 0.02) || teeth.some((x) => Math.abs(x.half - half) > 0.02 * pitch) || half < 0.1 * pitch || half > 0.4 * pitch) return null;
  return {
    inner, n, have: held, turn: first + shift * pitch, tip, root, r, w,
    teeth: teeth.map((x, i) => ({ k: held[i]!, top: tops[x.i]!, from: x.from, to: x.to, beside: [own.has((x.i - 1 + tops.length) % tops.length), own.has((x.i + 1) % tops.length)] })),
  };
}
const mod = (v: number, by: number): number => { const x = v % by; return x < 0 ? x + by : x; };
/** 가장 높은 점에서 k째 점의 번호(rowOf의 차례) */
function startOf(row: Row): number {
  let s = 0;
  const sign = row.inner ? -1 : 1;
  for (let i = 1; i < row.r.length; i++) if (sign * row.r[i]! > sign * row.r[s]!) s = i;
  return s;
}

// ───────────────────────── 인벌류트 맞추기 ─────────────────────────

/** 접어 모은 옆면의 점: 반지름과, 이의 가운데에서 잰 각, 어느 쪽 옆면인지 */
type Spot = readonly [r: number, h: number, side: 0 | 1];
/** 맞춘 것: eta는 두 쪽의 것. 이의 가운데를 꺾은선에서 어림했으므로 두 쪽이 조금 다를 수 있다(가운데를 그 차의 반만큼 옮긴다) */
interface Fit {
  rb: number;
  eta: [number, number];
  off: number;
}
/** 점들에 맞는 기초원: 어긋남의 제곱의 합이 가장 작은 rb와, 쪽마다의 η */
function fit(l: readonly Spot[]): Fit | null {
  let low = Infinity;
  for (const [r] of l) low = Math.min(low, r);
  let rb = 0.94 * low;
  for (let i = 0; i < 60; i++) {
    const S = [[0, 0, 0, 0, 0], [0, 0, 0, 0, 0]] as [number[], number[]];
    for (const [r, h, side] of l) {
      const g = Math.sqrt(Math.max(0, r * r - rb * rb)) / (rb * rb);
      const y = h + invAt(r, rb);
      const q = S[side];
      q[0]!++;
      q[1]! += g;
      q[2]! += y;
      q[3]! += g * g;
      q[4]! += g * y;
    }
    // rb를 조금 키우면 그 값은 g만큼 준다: y = η + g·Δ. η는 쪽마다 따로다
    let [up, down, all] = [0, 0, 0];
    for (const [n, sg, sy, sgg, sgy] of S as unknown as [number, number, number, number, number][]) if (n) [up, down, all] = [up + sgy - (sg * sy) / n, down + sgg - (sg * sg) / n, all + sgg];
    if (!(down > 1e-16 * all)) return null;
    const next = Math.min(low * (1 - 1e-12), Math.max(0.3 * low, rb + Math.max(-0.1 * rb, Math.min(0.1 * rb, up / down))));
    const done = Math.abs(next - rb) <= 1e-13 * rb;
    rb = next;
    if (done) break;
  }
  const ends = [[Infinity, -Infinity], [Infinity, -Infinity]] as [[number, number], [number, number]];
  for (const [r, h, side] of l) {
    const y = h + invAt(r, rb);
    ends[side] = [Math.min(ends[side][0], y), Math.max(ends[side][1], y)];
  }
  const held = ends.filter(([a]) => a < Infinity);
  const mid = ends.map(([a, b]) => (a + b) / 2);
  return { rb, eta: [ends[0][0] < Infinity ? mid[0]! : mid[1]!, ends[1][0] < Infinity ? mid[1]! : mid[0]!], off: (rb * Math.max(...held.map(([a, b]) => b - a))) / 2 };
}
/** 점들에 가장 잘 맞는 곧은 선에서 벗어난 거리: 잇수가 많으면 곧은 옆면도 인벌류트와 거의 같다 */
function straight(l: readonly Spot[], eta: Fit['eta']): number {
  const at = l.map(([r, h, side]): P2 => [r * Math.cos(h - eta[side]), r * Math.sin(h - eta[side])]);
  const [mx, my] = at.reduce<P2>(([a, b], [x, y]) => [a + x / at.length, b + y / at.length], [0, 0]);
  const [xx, xy, yy] = at.reduce<[number, number, number]>(([a, b, c], [x, y]) => [a + (x - mx) ** 2, b + (x - mx) * (y - my), c + (y - my) ** 2], [0, 0, 0]);
  const t = Math.atan2(2 * xy, xx - yy) / 2;
  const [lo, hi] = at.reduce<P2>(([a, b], [x, y]) => { const d = (y - my) * Math.cos(t) - (x - mx) * Math.sin(t); return [Math.min(a, d), Math.max(b, d)]; }, [Infinity, -Infinity]);
  return (hi - lo) / 2;
}
/** 옆면 가운데 인벌류트인 데를 찾아 넓힌다. 가장 길게 이어지는 것 */
function involute(all: readonly Spot[], root: number, tip: number): (Fit & { rs: number; re: number }) | { off: number } {
  const h = tip - root;
  const most = TRUE * h;
  const l = [...all].sort((p, q) => p[0] - q[0]);
  let best: (Fit & { rs: number; re: number }) | null = null;
  let least = Infinity;
  for (const [a, b] of [[0.5, 0.9], [0.35, 0.75], [0.2, 0.6]] as const) {
    let [lo, hi] = [l.findIndex((q) => q[0] >= root + a * h), l.findLastIndex((q) => q[0] <= root + b * h)];
    // 반지름이 다른 점이 넷은 있어야 한다: 미지수가 둘이라 셋이면 무엇이든 거의 맞는다
    let many = 0;
    for (let i = lo; i <= hi && lo >= 0; i++) if (i === lo || l[i]![0] - l[i - 1]![0] > 1e-4 * h) many++;
    if (many < 4) {
      // 성기게 나뉜 옆면: 이끝에서 아래로 점 넷까지
      hi = l.length - 1;
      for (lo = hi, many = 1; lo > 0 && many < 5; lo--) if (l[lo]![0] - l[lo - 1]![0] > 1e-4 * h) many++;
      if (many > 4) lo++;
      if (many < 4) continue;
    }
    if (lo < 0 || hi - lo < 3) continue;
    let got = fit(l.slice(lo, hi + 1));
    if (!got) continue;
    least = Math.min(least, got.off);
    if (got.off > most) continue;
    for (let pass = 0; pass < 6; pass++) {
      const now: Fit = got;
      // 맞춘 것이 몇 배로 벗어나지 않는 데까지: 이뿌리의 둥글림이나 이끝의 모따기에서 그친다. 이끝 쪽은 더 좁게 본다(모따기까지 인벌류트라고 하면 물림률이 커진다)
      const room = (k: number): number => Math.min(most, Math.max(k * now.off, 0.25 * most));
      const ok = ([r, v, side]: Spot, k: number): boolean => r > now.rb && now.rb * Math.abs(v + invAt(r, now.rb) - now.eta[side]) <= room(k);
      let [x, y] = [lo, hi];
      while (x > 0 && ok(l[x - 1]!, 4)) x--;
      while (y < l.length - 1 && ok(l[y + 1]!, 2)) y++;
      if (x === lo && y === hi) break;
      const next = fit(l.slice(x, y + 1));
      if (!next || next.off > most) break;
      [got, lo, hi] = [next, x, y];
    }
    const [rs, re] = [l[lo]![0], l[hi]![0]];
    if (!best || re - rs > best.re - best.rs) best = { ...got, rs, re };
  }
  if (!best) return { off: least };
  const { rs, re, eta, off } = best;
  // 이끝의 모따기나 둥글림보다 훨씬 아래에서 그쳤으면 옆면이 거기서 꺾인 것이다: 성긴 꺾은선의 한 토막만 맞은 것을 인벌류트라고 하지 않는다
  if (tip - re > 0.15 * h) return { off: Math.max(most, fit(l.filter(([r]) => r >= rs))?.off ?? 0) };
  // 곧은 선에도 그만큼 잘 맞으면 인벌류트라고 할 근거가 없다
  return re - rs >= 0.35 * h && off < 0.5 * straight(l.filter(([r]) => r >= rs && r <= re), eta) ? best : { off: Math.max(off, most) };
}
/** 이의 두께와 빈 데의 너비가 같은 원에서의 압력각이 이보다 크면 기어로 보지 않는다: 전위 1.2에 압력각 27°인 것까지 */
const steepest = (n: number): number => { const t = (27 * Math.PI) / 180; return inv(t) + (2.4 * Math.tan(t)) / n; };

// ───────────────────────── 형상 하나 ─────────────────────────

export function readGears(s: HoleShape): GearRead {
  const out: GearRead = { gears: [], odd: [] };
  const P = s.positions;
  const body = bodyOf(s);
  if (body.tris < 30 || !s.kinds.length) return out;
  const [lo, hi]: [V3, V3] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  for (let i = 0; i < P.length; i++) {
    lo[i % 3] = Math.min(lo[i % 3]!, P[i]!);
    hi[i % 3] = Math.max(hi[i % 3]!, P[i]!);
  }
  const size = len(sub(hi, lo)) || 1;
  const mid = lo.map((v, k) => (v + hi[k]!) / 2) as V3;
  const near = size * 1e-5;
  // ── 축이 될 만한 선: 둥근 면의 축을 면이 많은 것부터, 없으면 평면의 법선과 단면의 가운데 ──
  const own: { o: V3; a: V3 }[] = [];
  const flats: { a: V3; area: number }[] = [];
  for (let f = 0; f < s.kinds.length; f++) {
    const kind = shapeKind(s, f, s.faceNames);
    const a = unit([s.params[f * 8 + 2]!, s.params[f * 8 + 3]!, s.params[f * 8 + 4]!]);
    if (kind === 'cylinder' || kind === 'cone') own.push({ o: [s.params[f * 8 + 5]!, s.params[f * 8 + 6]!, s.params[f * 8 + 7]!], a });
    else if (kind === 'plane') {
      let area = 0;
      for (let t = s.triStart[f]!; t < s.triStart[f + 1]!; t++) {
        const [x, y, z] = [body.at(t * 3), body.at(t * 3 + 1), body.at(t * 3 + 2)];
        area += len(cross([P[y]! - P[x]!, P[y + 1]! - P[x + 1]!, P[y + 2]! - P[x + 2]!], [P[z]! - P[x]!, P[z + 1]! - P[x + 1]!, P[z + 2]! - P[x + 2]!]));
      }
      const had = flats.find((q) => Math.abs(dot(q.a, a)) > 1 - 1e-8);
      if (had) had.area += area;
      else if (flats.length < 64) flats.push({ a, area });
    }
  }
  const count = new Map<number, number>();
  const line = own.length ? lines(own, mid, near) : new Int32Array(0);
  line.forEach((k) => count.set(k, (count.get(k) ?? 0) + 1));
  const away = (k: number): number => len(across(sub(mid, own[k]!.o), own[k]!.a));
  const axes: { o: V3 | null; a: V3; many?: true }[] = [...count].sort(([p, m], [q, n]) => Number(n >= 2 * SEEN) - Number(m >= 2 * SEEN) || (m >= 2 * SEEN ? n - m : 0) || away(p) - away(q)).slice(0, 8).map(([k, m]) => ({ ...own[k]!, ...(m >= 2 * SEEN ? { many: true as const } : {}) }));
  flats.sort((p, q) => q.area - p.area);
  if (flats[0]) axes.push({ o: null, a: flats[0].a });
  const cuts = new Map<string, ReturnType<typeof loopsAt>>();
  for (const axis of axes) {
    // 찾았으면 이끝이나 이뿌리의 둥근 면이 여럿 도는 다른 축만 더 본다: 둥글림마다의 축으로는 보지 않는다
    if (!axis.many && (out.gears.length || out.odd.length)) break;
    const a = axis.a;
    const u = unit(cross(a, Math.abs(a[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
    // 방향이 같으면 자르는 틀도 같게: 나란한 축은 자른 것을 나눠 쓴다
    const frame: Frame = { o: mid, u, v: cross(a, u), a };
    const c: P2 | null = axis.o && [dot(sub(axis.o, mid), u), dot(sub(axis.o, mid), frame.v)];
    for (const [z0, z1] of rangesOf(body, frame, c)) {
      const cut = (z: number): ReturnType<typeof loopsAt> => {
        const k = [...a, z].map((v) => v.toFixed(7)).join(' ');
        let got = cuts.get(k);
        if (!got) cuts.set(k, (got = loopsAt(body, frame, z)));
        return got;
      };
      const z = z0 + 0.487 * (z1 - z0);
      const { rough, exact } = cut(z);
      rough.forEach((loop, i) => {
        for (const inner of [false, true]) {
          const at = c ?? middle(loop.p);
          const row = rowOf(loop, at, inner);
          if (!row) continue;
          const high = Math.abs(row.tip - row.root);
          const pitch = (TURN / row.n) * ((row.tip + row.root) / 2);
          const faces = new Set<number>();
          let [lean, all] = [0, 0];
          const s0 = startOf(row);
          const many = loop.p.length;
          for (const t of row.teeth) for (let k = t.from + 1; k <= t.to; k++) {
            const q = mod(s0 + k, many);
            const b = mod(q - 1, many);
            if (Math.abs((row.r[q]! + row.r[b]!) / 2 - row.root) < 0.02 * high) continue;
            const l = Math.hypot(loop.p[q]![0] - loop.p[b]![0], loop.p[q]![1] - loop.p[b]![1]);
            [lean, all] = [lean + l * loop.tilt[q]!, all + l];
            faces.add(loop.f[q]!);
          }
          const axisAt = along(along(mid, u, at[0]), frame.v, at[1]);
          const odd = (why: GearWhy, off?: number): void => { out.odd.push({ why, n: row.n, o: axisAt, a, lo: z0, hi: z1, r: Math.max(row.tip, row.root), faces: [...faces], ...(off === undefined ? {} : { off }) }); };
          // 위아래를 다르게 나눈 곡선에서는 삼각형이 조금씩 기운다: 온 너비에서 옮겨 간 거리도 이의 높이에 견주어 본다
          if (lean > UPRIGHT * all && (lean / all) * (z1 - z0) > 0.015 * high) {
            if (high < TALL * pitch) continue;
            const other = cut(z0 + 0.713 * (z1 - z0)).rough.map((l) => rowOf(l, at, inner)).find((q) => q && Math.abs(q.n - row.n) < 0.01);
            odd(!other ? 'draft' : Math.abs(other.tip - row.tip) > 0.02 * high ? (Math.abs(other.root - row.root) > 0.02 * high ? 'bevel' : 'draft') : Math.abs(mod(other.turn - row.turn + 0.5 * (TURN / row.n), TURN / row.n) - 0.5 * (TURN / row.n)) > 1e-3 * (TURN / row.n) ? 'helix' : 'draft');
            continue;
          }
          // 둥근 면을 나눈 현도 자른 자리에서는 고르게 오르내린다: 면 위의 점에서도 이여야 한다
          if (!rowOf(exact[i]!, at, inner)) {
            // 현의 높낮이라기에는 높다: 둘레를 잇지 못한 것이니 말없이 빠뜨리지 않는다
            if (high >= TALL * pitch) odd('shape');
            continue;
          }
          if (high < TALL * pitch) {
            // 육각 머리나 별 모양 손잡이까지 세지는 않는다
            if (row.n >= 8 && Number.isInteger(row.n)) odd('low');
            continue;
          }
          if (inner) {
            odd('inner');
            continue;
          }
          const got = spur(s, exact[i]!, at);
          if (!got || 'off' in got && !('rb' in got)) {
            // 너무 뾰족한 이는 어긋남이 0이다
            if (got?.off !== 0) odd('shape', got?.off);
            else if (row.n >= 8) odd('low');
            continue;
          }
          out.gears.push({ ...got, o: axisAt, a, u, lo: z0, hi: z1, faces: [...faces] });
        }
      });
    }
  }
  return tidy(out, near);
}
/** 이 하나의 옆면이 모두 접힌 것에서 기초원을 맞춘다 */
function spur(s: HoleShape, loop: Loop, at: P2): Omit<GearShape, 'o' | 'a' | 'u' | 'lo' | 'hi' | 'faces'> | { off: number } | null {
  const row = rowOf(loop, at, false);
  if (!row) return null;
  const { n, r, w, turn, tip, root } = row;
  const many = r.length;
  const s0 = startOf(row);
  const pitch = TURN / n;
  const spots: Spot[] = [];
  const kinds = Array.from(s.kinds, (_, f) => shapeKind(s, f, s.faceNames));
  const high = tip - root;
  let deep = root;
  let half: number[] | null = null;
  for (const t of row.teeth) {
    const c = turn + t.k * pitch;
    /** 이의 가운데에서 잰 각: 한 바퀴 어긋난 것은 되돌린다 */
    const off = (v: number): number => v - c - TURN * Math.round((v - c) / TURN);
    for (const way of [-1, 1] as const) {
      // 부채꼴의 끝처럼 옆에 이가 없으면 옆면이 잘렸을 수 있다
      if (!t.beside[way < 0 ? 0 : 1]) continue;
      const end = way < 0 ? t.from : t.to;
      const l: { q: Spot; f: number; p: P2 }[] = [];
      for (let k = t.top; k !== end + way; k += way) {
        const i = mod(s0 + k, many);
        l.push({ q: [r[i]!, way * off(w[i]!), way < 0 ? 0 : 1], f: loop.f[way > 0 ? i : mod(i + 1, many)]!, p: loop.p[i]! });
      }
      if (!half && way > 0) half = [...l].reverse().flatMap((x) => [x.q[0], x.q[1]]);
      const per = new Map<number, number>();
      l.forEach((x, i) => { if (i) per.set(x.f, (per.get(x.f) ?? 1) + 1); });
      // 옆면은 이끝의 귀에서 이뿌리에 닿는 데까지
      const top = l.findLastIndex((x) => x.q[0] >= tip - 1e-5 * high);
      const low = l.findIndex((x, i) => i > top && x.q[0] <= root + 1e-5 * high);
      l.forEach((x, i) => {
        if (i < top) return;
        const side = low < 0 || i <= low;
        if (side) spots.push(x.q);
        // 평면인 토막과, 점이 셋이 안 되는 곧은 토막은 그 사이도 면 위다
        const was = l[i - 1];
        if (!was || i === top || !(kinds[x.f] === 'plane' || (kinds[x.f] !== 'cylinder' && per.get(x.f)! <= 3))) return;
        for (const m of [0.25, 0.5, 0.75]) {
          const p: P2 = [was.p[0] + (x.p[0] - was.p[0]) * m - at[0], was.p[1] + (x.p[1] - was.p[1]) * m - at[1]];
          deep = Math.min(deep, Math.hypot(...p));
          if (side) spots.push([Math.hypot(...p), way * off(Math.atan2(p[1], p[0])), way < 0 ? 0 : 1]);
        }
      });
    }
  }
  if (!half) return null;
  const got = involute(spots, root, tip);
  if (!('rb' in got)) return got;
  const eta = (got.eta[0] + got.eta[1]) / 2;
  // 이의 두께가 간격의 반인 데의 압력각
  if (eta - pitch / 4 > steepest(n)) return { off: 0 };
  const shift = (got.eta[1] - got.eta[0]) / 2;
  half.forEach((v, i) => { if (i % 2) half![i] = v - shift; });
  return { n, have: row.have, turn: mod(turn + shift, TURN), ra: tip, /* 이뿌리가 곧은 선이면 그 가운데가 가장 깊다 */ rf: deep, rb: got.rb, eta, off: got.off, rs: got.rs, re: got.re, half: Float64Array.from(half) };
}
/** 둘레의 넓이의 가운데 */
function middle(p: readonly P2[]): P2 {
  let [A, x, y] = [0, 0, 0];
  const [ox, oy] = p[0]!;
  p.forEach((q, i) => {
    const b = p[(i + 1) % p.length]!;
    const k = (q[0] - ox) * (b[1] - oy) - (b[0] - ox) * (q[1] - oy);
    [A, x, y] = [A + k, x + k * (q[0] + b[0] - 2 * ox), y + k * (q[1] + b[1] - 2 * oy)];
  });
  return A ? [ox + x / (3 * A), oy + y / (3 * A)] : [ox, oy];
}
/** 이가 있을 만한 높이들: 축을 따라 같은 데에 걸친 면들의 반지름 쪽 길이를 더해 큰 것부터 */
function rangesOf({ s, at }: Body, { o, u, v, a }: Frame, c: P2 | null): [number, number][] {
  const P = s.positions;
  const list: { z0: number; z1: number; deep: number }[] = [];
  let far = 0;
  for (let f = 0; f < s.kinds.length; f++) {
    let [z0, z1, r0, r1] = [Infinity, -Infinity, Infinity, 0];
    for (let k = s.triStart[f]! * 3; k < s.triStart[f + 1]! * 3; k++) {
      const i = at(k);
      const d: V3 = [P[i]! - o[0], P[i + 1]! - o[1], P[i + 2]! - o[2]];
      const z = dot(d, a);
      const r = Math.hypot(dot(d, u) - (c?.[0] ?? 0), dot(d, v) - (c?.[1] ?? 0));
      [z0, z1, r0, r1] = [Math.min(z0, z), Math.max(z1, z), Math.min(r0, r), Math.max(r1, r)];
    }
    far = Math.max(far, r1);
    if (z1 > z0) list.push({ z0, z1, deep: r1 - r0 });
  }
  const tiny = 1e-4 * far;
  const sums: { z0: number; z1: number; deep: number }[] = [];
  const key = new Map<string, (typeof sums)[number]>();
  for (const x of list) {
    if (x.z1 - x.z0 <= 10 * tiny) continue;
    const k = `${Math.round(x.z0 / tiny / 4)} ${Math.round(x.z1 / tiny / 4)}`;
    const had = key.get(k);
    if (had) had.deep += x.deep;
    else {
      const fresh = { ...x };
      key.set(k, fresh);
      sums.push(fresh);
    }
  }
  return sums.filter((x) => x.deep > 0.15 * far).sort((p, q) => q.deep - p.deep).slice(0, 5).map((x) => [x.z0, x.z1]);
}
/** 여러 축과 높이에서 같은 것을 두 번 찾은 것을 하나로, 너비가 이어진 것은 잇는다 */
function tidy({ gears, odd }: GearRead, near: number): GearRead {
  const same = (p: { o: V3; a: V3 }, q: { o: V3; a: V3 }): boolean => Math.abs(dot(p.a, q.a)) > 1 - 1e-8 && len(across(sub(p.o, q.o), p.a)) <= 20 * near;
  const meet = (p: { lo: number; hi: number }, q: { lo: number; hi: number }): boolean => p.lo <= q.hi + near && q.lo <= p.hi + near;
  const list: GearShape[] = [];
  for (const g of gears) {
    const had = list.find((q) => same(q, g) && dot(q.a, g.a) > 0 && meet(q, g) && Math.abs(q.n - g.n) < 0.01 && Math.abs(q.ra - g.ra) <= 20 * near && Math.abs(q.rf - g.rf) <= 20 * near);
    if (had) Object.assign(had, { lo: Math.min(had.lo, g.lo), hi: Math.max(had.hi, g.hi), faces: [...new Set([...had.faces, ...g.faces])] });
    else list.push({ ...g });
  }
  const rest: OddGear[] = [];
  for (const x of odd) {
    // 읽은 기어와 같은 둘레면 이미 말한 것이다
    if (list.some((g) => same(g, x) && Math.abs(g.ra - x.r) <= 20 * near)) continue;
    if (!rest.some((q) => same(q, x) && Math.abs(q.n - x.n) < 0.01 && Math.abs(q.r - x.r) <= 0.02 * q.r)) rest.push(x);
  }
  return { gears: list, odd: rest };
}
