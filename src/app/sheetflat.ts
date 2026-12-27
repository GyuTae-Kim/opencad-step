/**
 * 판금 전개의 자리 셈(588차 — 순수, DOM 없음. 검사 워커와 전개도 조각이 함께 쓴다): 알아본 판금(sheetmetal.ts)의 조각들을 한 평면에 놓는다.
 *
 * - 평평한 조각은 제 모양 그대로 돌리고 옮기기만 한다(원은 원으로 남는다). 굽힘 띠는 가로가 각(라디안)이라, 펼친 길이 ÷ 각을 곱하면 펼친 자리다. 띠의 곡선은 조절점째 늘어나므로
 *   K를 바꿔도 형상을 다시 읽지 않는다
 * - 굽힘 하나의 펼친 길이 = 각 × (안쪽 반지름 + K × 두께). 사람이 그 굽힘의 길이를 넣었으면 그 값이다
 */
import { extremes, flip, green, onConic, type P2, type Seg, segEnd, segStart } from './outline';

export interface SheetBend {
  /** 안쪽 반지름(장면 단위) · 굽힌 각(라디안 — 펴진 판이 0) · 보이는 면 쪽으로 올라오는지 */
  r: number;
  angle: number;
  up: boolean;
  /** 띠 가운데의 가로 자리(라디안)와, 거기서 재료 위에 놓인 구간들(세로) */
  mid: number;
  runs: P2[];
}
/** 윤곽의 토막: on은 어느 조각의 좌표인지. soft는 파일의 식 없이 화면 꺾은선을 쓴 것 */
export interface SheetSeg {
  on: number;
  seg: Seg;
  soft: boolean;
}
/** 조각 from에 to를 붙인다: 맞닿은 선 위의 한 점과 그 선의 방향을 두 조각의 좌표로 */
export interface SheetJoin {
  from: number;
  to: number;
  a: P2;
  u: P2;
  b: P2;
  v: P2;
}
export interface SheetPlan {
  /** 두께와, 같은 자리로 볼 거리(파일 좌표의 반올림) */
  t: number;
  near: number;
  /** 조각마다 굽힘의 번호(평평하면 −1). 0번부터 놓는다 */
  parts: number[];
  joins: SheetJoin[];
  bends: SheetBend[];
  /** 바깥 윤곽이 먼저 */
  loops: SheetSeg[][];
  /** 607차: 조각마다의 고리(제 좌표, 재료가 왼쪽)와, 토막이 이웃 조각과 이어지는 선인지. 접는 차례(foldorder.ts)가 접은 모양을 짓는 데 쓴다 */
  skins: { seg: Seg; seam: boolean }[][][];
  /** 두 면의 지름이 다른 구멍(접시 자리 — 작은 쪽을 그린다)의 수와, 접은 채 뚫은 구멍이나 따낸 곳이 지나 안과 밖의 모양이 다른 굽힘의 수 */
  sunk: number;
  crossed: number;
}

/** 조각 하나의 자리: 가로 배율 w를 곱한 뒤 (c, s)로 돌리고 (x, y)로 옮긴다 */
export interface Seat {
  w: number;
  c: number;
  s: number;
  x: number;
  y: number;
}
export const seatAt = ({ w, c, s, x, y }: Seat, p: readonly number[]): P2 => [x + c * w * p[0]! - s * p[1]!, y + s * w * p[0]! + c * p[1]!];

/** 점을 옮기는 일차식으로 토막 전체를(원 · 타원의 두 축은 원점을 뺀 만큼) */
export function mapSeg(s: Seg, go: (p: readonly number[]) => P2): Seg {
  if (s.kind === 'line') return { kind: 'line', a: go(s.a), b: go(s.b) };
  if (s.kind === 'poly') return { ...s, pts: s.pts.map(go) };
  if (s.kind === 'spline') return { ...s, ctrl: s.ctrl.map((q) => [...go(q), q[2]]) };
  const o = go([0, 0]);
  const dir = (v: P2): P2 => {
    const q = go(v);
    return [q[0] - o[0], q[1] - o[1]];
  };
  return { ...s, c: go(s.c), u: dir(s.u), v: dir(s.v) };
}

/** 조각들의 자리. wide는 굽힘 번호 → 펼친 길이 */
export function seatsOf({ parts, joins, bends }: Pick<SheetPlan, 'parts' | 'joins' | 'bends'>, wide: (bend: number) => number): Seat[] {
  const out = parts.map((b): Seat => ({ w: b < 0 ? 1 : wide(b) / bends[b]!.angle, c: 1, s: 0, x: 0, y: 0 }));
  for (const j of joins) out[j.to] = joined(out[j.from]!, out[j.to]!.w, j);
  return out;
}
/** 맞닿은 선이 겹치게 놓은 자리 */
export function joined(from: Seat, w: number, { a, u, b, v }: SheetJoin): Seat {
  const [c0, s0] = [u[0] * v[0] + u[1] * v[1], v[0] * u[1] - v[1] * u[0]];
  const [c, s] = [from.c * c0 - from.s * s0, from.s * c0 + from.c * s0];
  const p = seatAt(from, a);
  const q = seatAt({ w, c, s, x: 0, y: 0 }, b);
  return { w, c, s, x: p[0] - q[0], y: p[1] - q[1] };
}

/** 토막을 따라가는 점들(끝점 포함) — 겹침을 보고 화면에 그릴 때 */
export function along(s: Seg, step = Math.PI / 24): P2[] {
  if (s.kind === 'line') return [s.a, s.b];
  if (s.kind === 'poly') return s.pts;
  if (s.kind === 'conic') {
    const n = Math.max(1, Math.ceil(Math.abs(s.t1 - s.t0) / step));
    return Array.from({ length: n + 1 }, (_, i) => onConic(s, s.t0 + ((s.t1 - s.t0) * i) / n));
  }
  return splinePoints(s, 8);
}
/** 매듭 구간마다 n으로 나눈 점들(드 부어) */
function splinePoints({ degree: p, knots: U, ctrl }: Extract<Seg, { kind: 'spline' }>, n: number): P2[] {
  const out: P2[] = [];
  for (let k = p; k < ctrl.length; k++) {
    if (!(U[k + 1]! > U[k]!)) continue;
    for (let i = out.length ? 1 : 0; i <= n; i++) out.push(splineAt(p, U, ctrl, k, U[k]! + ((U[k + 1]! - U[k]!) * i) / n));
  }
  return out;
}
export function splineAt(p: number, U: readonly number[], ctrl: readonly (readonly [number, number, number])[], k: number, t: number): P2 {
  const d = Array.from({ length: p + 1 }, (_, j) => {
    const [x, y, w] = ctrl[k - p + j]!;
    return [x * w, y * w, w];
  });
  for (let r = 1; r <= p; r++)
    for (let j = p; j >= r; j--) {
      const i = k - p + j;
      const f = (t - U[i]!) / (U[i + p - r + 1]! - U[i]!);
      d[j] = d[j]!.map((v, q) => (1 - f) * d[j - 1]![q]! + f * v);
    }
  const [x, y, w] = d[p] as [number, number, number];
  return [x / w, y / w];
}

const len2 = (a: P2, b: P2): number => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** 굽힘선 하나: 두 끝(펼친 자리)과 굽힘의 번호 */
export interface FlatBend {
  no: number;
  a: P2;
  b: P2;
}
export interface FlatSheet {
  loops: { segs: Seg[]; hole: boolean }[];
  bends: FlatBend[];
  size: P2;
  /** 바깥 윤곽의 넓이에서 구멍을 뺀 것 */
  area: number;
  /** 식 없이 꺾은선으로 적은 토막의 수 */
  rough: number;
}

/**
 * 펼친 그림. 펼치면 서로 겹치면 null. 긴 변들이 놓인 방향을 가로로 눕히고 왼쪽 아래를 원점으로 옮긴다
 * tidy는 이어진 토막을 다듬는 일(outline.ts finish — 나눠 적은 원호를 하나로, 끝점을 붙인다)
 */
export function flatten(plan: SheetPlan, wide: (bend: number) => number, tidy: (segs: SheetSeg[]) => Seg[]): FlatSheet | null {
  const seats = seatsOf(plan, wide);
  const put = plan.loops.map((l) => l.map((x) => ({ ...x, seg: mapSeg(x.seg, (p) => seatAt(seats[x.on]!, p)) })));
  // 이웃한 토막의 끝이 벌어진 만큼이 파일 좌표의 반올림이다
  const loose = put.reduce((m, l) => l.reduce((n, x, i) => Math.max(n, len2(segEnd(x.seg), segStart(l[(i + 1) % l.length]!.seg))), m), 0);
  const raw = put.map((l) => straight(tidy(l), 4 * loose));
  const lines = plan.parts.flatMap((no, on): FlatBend[] => (no < 0 ? [] : plan.bends[no]!.runs.map(([lo, hi]) => ({ no, a: seatAt(seats[on]!, [plan.bends[no]!.mid, lo]), b: seatAt(seats[on]!, [plan.bends[no]!.mid, hi]) }))));
  const turn = levelOf(raw.flat(), lines);
  const spin = (t: number): { loops: Seg[][]; bends: FlatBend[]; box: number[] } => {
    const [c, s] = [Math.cos(t), Math.sin(t)].map((v) => (Math.abs(v) < 1e-12 ? 0 : v)) as [number, number];
    const go = (p: readonly number[]): P2 => [c * p[0]! + s * p[1]!, c * p[1]! - s * p[0]!];
    const loops = raw.map((l) => l.map((x) => mapSeg(x, go)));
    const box = loops[0]!.flatMap(extremes).reduce<number[]>((b, [x, y]) => [Math.min(b[0]!, x), Math.min(b[1]!, y), Math.max(b[2]!, x), Math.max(b[3]!, y)], [Infinity, Infinity, -Infinity, -Infinity]);
    return { loops, bends: lines.map((l) => ({ ...l, a: go(l.a), b: go(l.b) })), box };
  };
  let d = spin(turn);
  if (d.box[3]! - d.box[1]! > (d.box[2]! - d.box[0]!) * (1 + 1e-9)) d = spin(turn + Math.PI / 2);
  const [x0, y0, x1, y1] = d.box as [number, number, number, number];
  const go = (p: readonly number[]): P2 => [p[0]! - x0, p[1]! - y0];
  const loops = d.loops.map((l, i) => ({ segs: l.map((x) => mapSeg(x, go)), hole: i > 0 }));
  if (crossing(loops.map((l) => l.segs), Math.hypot(x1 - x0, y1 - y0), plan.near)) return null;
  return {
    loops,
    bends: d.bends.map((l) => ({ ...l, a: go(l.a), b: go(l.b) })),
    size: [x1 - x0, y1 - y0],
    area: loops.reduce((n, l) => n + l.segs.reduce((m, x) => m + green(x), 0), 0),
    rough: plan.loops.reduce((n, l) => n + l.filter((x, i) => x.soft && !l[(i + l.length - 1) % l.length]!.soft).length + (l.every((x) => x.soft) ? 1 : 0), 0),
  };
}

/** 한 직선 위에 이어진 곧은 토막을 하나로(평평한 조각과 굽힘 띠가 만나는 데마다 나뉘어 있다). 만나는 점이 이은 선에서 slack이나 길이의 1e-7배까지 벗어난 것 */
function straight(segs: Seg[], slack: number): Seg[] {
  const out = segs.slice();
  for (let i = 0; out.length > 2 && i < out.length; ) {
    const k = (i + 1) % out.length;
    const [p, q] = [out[i]!, out[k]!];
    if (p.kind === 'line' && q.kind === 'line') {
      const [l, m] = [len2(p.a, p.b), len2(q.a, q.b)];
      const off = Math.abs((p.b[0] - p.a[0]) * (q.b[1] - p.a[1]) - (p.b[1] - p.a[1]) * (q.b[0] - p.a[0])) / (l || 1);
      const on = (p.b[0] - p.a[0]) * (q.b[0] - q.a[0]) + (p.b[1] - p.a[1]) * (q.b[1] - q.a[1]);
      if (l === 0 || m === 0 || (on > 0 && (off * l) / (l + m) <= Math.max(slack, (l + m) * 1e-7))) {
        out[i] = { kind: 'line', a: p.a, b: q.b };
        out.splice(k, 1);
        if (k < i) i--;
        continue;
      }
    }
    i++;
  }
  return out;
}

/** 곧은 토막과 굽힘선이 가장 길게 놓인 방향(라디안, 0 이상 π/2 미만) */
function levelOf(segs: readonly Seg[], bends: readonly FlatBend[]): number {
  const by: { at: number; n: number }[] = [];
  for (const [a, b] of [...segs.flatMap((s): [P2, P2][] => (s.kind === 'line' ? [[s.a, s.b]] : [])), ...bends.map((l): [P2, P2] => [l.a, l.b])]) {
    const q = Math.PI / 2;
    const at = ((Math.atan2(b[1] - a[1], b[0] - a[0]) % q) + q) % q;
    const had = by.find((x) => Math.min(Math.abs(x.at - at), q - Math.abs(x.at - at)) < 1e-6);
    if (had) had.n += len2(a, b);
    else by.push({ at, n: len2(a, b) });
  }
  const best = by.reduce((m, x) => (x.n > m.n * (1 + 1e-9) ? x : m), { at: 0, n: 0 }).at;
  return Math.PI / 2 - best < 1e-9 ? 0 : best;
}

/**
 * 펼친 판이 어디선가 두 겹인지: 윤곽이 스스로나 서로 가로지르거나, 토막마다 바로 안쪽 점을 윤곽이 두 번 감싼다(변이 꼭 맞게 포개진 두 날개는 가로지르는 데가 없다).
 * 귀나 변을 맞대기만 한 것(slack 안)은 겹침이 아니다. loops는 재료를 왼쪽에 둔 고리들이다
 * 일의 양: 칸에 든 선분끼리와, 점마다 그 가로줄에 걸친 선분만 본다
 */
export function crossing(loops: readonly (readonly Seg[])[], size: number, slack: number): boolean {
  const S: { a: P2; b: P2 }[] = [];
  const inner: P2[] = [];
  for (const loop of loops) {
    const runs = loop.map((s) => along(s));
    runs.forEach((run, k) => {
      // 606차: 앞 토막의 끝점을 그대로 이어 쓴다. 두 원호가 만나는 점을 저마다 셈하면 높이가 1e-14쯤 달라, 변의 가운데와 높이가 같은 구멍(판의 가운데에 뚫은 구멍)에서 드나듦을 한 번 잘못 세어 겹친다고 했다
      const was = runs[(k + runs.length - 1) % runs.length]!;
      const pts = [was[was.length - 1]!, ...run.slice(1)];
      const m = (pts.length - 1) >> 1;
      pts.forEach((b, i) => {
        const a = pts[i - 1];
        if (!a || !(len2(a, b) > 0)) return;
        S.push({ a, b });
        const l = len2(a, b) / (4 * slack);
        if (i === m + 1) inner.push([(a[0] + b[0]) / 2 - (b[1] - a[1]) / l, (a[1] + b[1]) / 2 + (b[0] - a[0]) / l]);
      });
    });
  }
  const n = Math.min(400, Math.max(1, Math.ceil(Math.sqrt(S.length))));
  const cell = (size * (1 + 1e-9)) / n || 1;
  const at = (v: number): number => Math.floor(v / cell);
  const grid = new Map<number, number[]>();
  const rows = new Map<number, number[]>();
  const push = (m: Map<number, number[]>, key: number, i: number): void => {
    const had = m.get(key);
    if (had) had.push(i);
    else m.set(key, [i]);
  };
  for (const [i, { a, b }] of S.entries()) {
    const l = len2(a, b);
    for (let y = at(Math.min(a[1], b[1]) - slack); y <= at(Math.max(a[1], b[1]) + slack); y++) {
      push(rows, y, i);
      for (let x = at(Math.min(a[0], b[0]) - slack); x <= at(Math.max(a[0], b[0]) + slack); x++) {
        // 비스듬한 긴 선은 지나는 칸에만
        if (Math.abs((b[0] - a[0]) * ((y + 0.5) * cell - a[1]) - (b[1] - a[1]) * ((x + 0.5) * cell - a[0])) / l > cell * 0.71 + slack) continue;
        const key = x * 1000 + y;
        if (grid.get(key)?.some((j) => cuts(S[j]!, S[i]!, slack))) return true;
        push(grid, key, i);
      }
    }
  }
  return inner.some(([x, y]) => {
    let turns = 0;
    for (const i of rows.get(at(y)) ?? []) {
      const { a, b } = S[i]!;
      if (a[1] <= y === b[1] <= y) continue;
      if (a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) > x) turns += b[1] > a[1] ? 1 : -1;
    }
    return turns > 1;
  });
}
/** 두 선분이 slack보다 깊이 가로지르는지 */
function cuts(p: { a: P2; b: P2 }, q: { a: P2; b: P2 }, slack: number): boolean {
  const side = (l: { a: P2; b: P2 }, c: P2): number => ((l.b[0] - l.a[0]) * (c[1] - l.a[1]) - (l.b[1] - l.a[1]) * (c[0] - l.a[0])) / len2(l.a, l.b);
  const [a, b, c, d] = [side(p, q.a), side(p, q.b), side(q, p.a), side(q, p.b)];
  const deep = (x: number, y: number): boolean => (x > slack && y < -slack) || (x < -slack && y > slack);
  return deep(a, b) && deep(c, d);
}

/** K로 셈한 펼친 길이 */
export const allowance = (b: Pick<SheetBend, 'r' | 'angle'>, t: number, k: number): number => b.angle * (b.r + k * t);
/** 굽힘 공제 = 두 바깥 치수의 합 − 펼친 길이: 2 (안쪽 반지름 + 두께) tan(각 ÷ 2) − 펼친 길이. 180° 이상은 두 바깥 면이 만나지 않아 없다 */
export const setback = (b: Pick<SheetBend, 'r' | 'angle'>, t: number): number | null => (b.angle < Math.PI - 1e-6 ? 2 * (b.r + t) * Math.tan(b.angle / 2) : null);

/** 거울에 비친 자리의 부품: 좌우를 뒤집은 그림(올라오는 쪽은 그대로다) */
export function mirrored(s: FlatSheet): FlatSheet {
  const go = (p: readonly number[]): P2 => [s.size[0] - p[0]!, p[1]!];
  return { ...s, loops: s.loops.map((l) => ({ ...l, segs: l.segs.map((x) => flip(mapSeg(x, go))).reverse() })), bends: s.bends.map((b) => ({ ...b, a: go(b.a), b: go(b.b) })) };
}
