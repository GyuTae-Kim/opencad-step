/**
 * 판을 원판에 앉히는 셈(606차 — 순수, DOM 없음. 워커 nest.worker.ts와 앉히기의 창이 함께 쓴다). 길이는 mm, 원판의 왼쪽 아래가 원점이다.
 *
 * - 네모로: 부품을 두른 네모를 빈 네모들(더 키울 수 없는 것 모두)에 놓는다. 놓는 차례와 고르는 법을 바꿔 가며 여러 번 해 보고 가장 적은 장수를 쓴다. 열 개까지는 한 장 덜 쓰는 놓기가 있는지를 네모의 변을
 *   이어 붙인 자리마다 대어 본다(걸음의 수까지)
 * - 윤곽 그대로: 원판을 칸으로 나눠 부품이 걸치는 칸을 넉넉히 칠하고(윤곽에서 사이의 반만큼까지), 겹치지 않는 가장 왼쪽 자리를 찾은 뒤, 칸이 아니라 윤곽으로 재며 왼쪽과 아래로 닿을 때까지 민다.
 *   오목한 데와 큰 구멍 안에도 들어간다. 네모로 놓은 것보다 장수가 많거나 남는 토막이 작으면 네모로 놓은 것을 쓴다
 * - 가장 적은 장수라고 약속하지 않는다. 넓이의 합으로만 본 하한(leastSheets)을 함께 보인다
 * - 608차: 남은 토막(수가 정해진 것)을 작은 것부터 먼저 채우고, 새 원판의 크기가 여럿이면 한 크기로만 · 두 크기를 이어 쓴 것을 네모로 대어 보고 나은 셋을 끝까지 앉힌 뒤, 원판마다 거기 든 것이 더 싼 크기에 드는지
 *   본다. 싼 쪽은 모든 크기에 값을 넣었으면 값, 아니면 넓이다
 * - 곡선은 꺾은선으로 보고, 꺾은선이 곡선에서 벗어난 만큼(dev) 더 벌린다. 다 놓은 뒤 faults가 다른 길로(윤곽끼리의 거리를 처음부터) 다시 잰다
 * 일의 양: 한 번 앉히는 데 (부품의 수) × (놓는 각의 수) × (원판의 가로줄의 수). 같은 부품은 앞서 찾은 자리부터 이어 본다: 원판은 차기만 한다
 */
export type P2 = [number, number];

export interface NestPart {
  /** 꺾은선으로 바꾼 윤곽: 바깥(반시계)이 먼저, 구멍들. 왼쪽 아래가 원점이다 */
  loops: P2[][];
  /** 두른 네모 */
  size: P2;
  /** 꺾은선이 참 곡선에서 벗어난 만큼 */
  dev: number;
  n: number;
  /** 결에 직각으로(긴 쪽을 원판의 세로로) 놓는다 — turns가 grain일 때만 */
  across?: boolean;
}
/** grain 돌리지 않거나 반 바퀴만, quarter 90°씩, fine 15°씩(윤곽 그대로일 때만 — 네모로는 90°씩) */
export type Turns = 'grain' | 'quarter' | 'fine';
export interface NestAsk {
  parts: NestPart[];
  sheet: P2;
  /** 부품 사이와 원판 가장자리의 여유 */
  gap: number;
  edge: number;
  turns: Turns;
  /** 뒤집어 놓아도 되는지 */
  flip: boolean;
  how: 'box' | 'shape';
  /** 이미 놓은 것(손으로 옮긴 것까지). 그대로 두고 빈 데와 새 원판에 parts의 수만큼 더 앉힌다. fixedOf는 그 원판마다의 크기(of와 같은 번호) */
  fixed?: Seat[][];
  fixedOf?: number[];
  /** 608차: 기본 원판(sheet) 말고 쓸 수 있는 것. n이 있으면 그 수만큼 있는 남은 토막, null이면 얼마든지 사는 다른 크기 */
  more?: Stock[];
  /** 기본 원판 한 장의 값 */
  price?: number | null;
}
export interface Stock {
  size: P2;
  n: number | null;
  price: number | null;
}
/** 원판의 크기: 0은 기본, 그 밖은 more의 (번호 − 1)째 */
export const sizeAt = (ask: Pick<NestAsk, 'sheet' | 'more'>, of: number): P2 => (of ? ask.more![of - 1]!.size : ask.sheet);
/** 남은 토막인지 */
export const scrap = (ask: Pick<NestAsk, 'more'>, of: number): boolean => of > 0 && ask.more![of - 1]!.n !== null;
/** 새 원판의 크기들 가운데 싼 것을 무엇으로 고르는지: 모든 크기에 값이 있으면 값, 아니면 넓이 */
const byPrice = (ask: Pick<NestAsk, 'more' | 'price'>): boolean => typeof ask.price === 'number' && (ask.more ?? []).every((x) => x.n !== null || x.price !== null);
const costAt = (ask: NestAsk, of: number): number => (scrap(ask, of) ? 0 : !ask.more?.some((x) => x.n === null) ? 1 : byPrice(ask) ? (of ? ask.more[of - 1]!.price! : ask.price!) : sizeAt(ask, of)[0] * sizeAt(ask, of)[1]);
/** 놓은 자리: (뒤집고) turn도만큼 반시계로 돌린 것을 두른 네모의 왼쪽 아래 */
export interface Seat {
  part: number;
  x: number;
  y: number;
  turn: number;
  flip: boolean;
}
export interface NestResult {
  sheets: Seat[][];
  /** 원판마다의 크기(sizeAt의 번호) */
  of: number[];
  /** 원판에 들어가지 않는 부품 */
  left: { part: number; n: number }[];
}

/** 부품 하나를 한 쪽으로 놓은 꼴: 두른 네모의 왼쪽 아래가 원점 */
export interface Pose {
  part: number;
  turn: number;
  flip: boolean;
  w: number;
  h: number;
  loops: P2[][];
  /** 꼭짓점과 다음 꼭짓점 xyxy */
  E: Float64Array;
  dev: number;
  /** 넓이의 가운데의 x */
  mid: number;
}
const TINY = 1e-9;
/** 닿은 것으로 볼 어긋남(mm)과, 다시 잴 때 봐주는 만큼 */
const TOUCH = 1e-7;
export const SLACK = 0.01;

const turned = (turn: number): [number, number] => {
  const q = ((turn % 360) + 360) % 360;
  return q % 90 ? [Math.cos((q * Math.PI) / 180), Math.sin((q * Math.PI) / 180)] : ([[1, 0], [0, 1], [-1, 0], [0, -1]] as const)[q / 90]!.slice() as [number, number];
};
/** 자리의 점을 옮기는 식: p → (a·x + c·y + e, b·x + d·y + f). 윤곽 · 굽힘선 · 이름이 모두 이것을 쓴다 */
export interface Place {
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  f: number;
}
export const goBy = ({ a, b, c, d, e, f }: Place, p: readonly number[]): P2 => [a * p[0]! + c * p[1]! + e, b * p[0]! + d * p[1]! + f];
export function placeOf(part: Pick<NestPart, 'loops' | 'size'>, seat: Pick<Seat, 'x' | 'y' | 'turn' | 'flip'>): Place {
  const [c, s] = turned(seat.turn);
  const k = seat.flip ? -1 : 1;
  const m: Place = { a: k * c, b: k * s, c: -s, d: c, e: 0, f: 0 };
  // 90°씩이면 두른 네모의 식 그대로, 비스듬하면 꺾은선에서
  const pts: readonly P2[] = seat.turn % 90 ? part.loops[0]! : [[0, 0], [part.size[0], 0], part.size, [0, part.size[1]]];
  let [x, y] = [Infinity, Infinity];
  for (const p of pts) {
    const q = goBy(m, p);
    if (q[0] < x) x = q[0];
    if (q[1] < y) y = q[1];
  }
  return { ...m, e: seat.x - x, f: seat.y - y };
}
export function poseOf(part: NestPart, no: number, turn: number, flip: boolean, keep: (hole: P2[]) => boolean = () => true): Pose {
  const m = placeOf(part, { x: 0, y: 0, turn, flip });
  const loops = part.loops.filter((l, i) => !i || keep(l)).map((l) => {
    const q = l.map((p) => goBy(m, p));
    return flip ? q.reverse() : q;
  });
  let [w, h] = turn % 180 ? [part.size[1], part.size[0]] : part.size;
  if (turn % 90) {
    [w, h] = [0, 0];
    for (const p of loops[0]!) {
      if (p[0] > w) w = p[0];
      if (p[1] > h) h = p[1];
    }
  }
  const E = new Float64Array(loops.reduce((n, l) => n + l.length, 0) * 4);
  let k = 0;
  for (const l of loops)
    for (let i = 0; i < l.length; i++) {
      const [p, q] = [l[i]!, l[i + 1 === l.length ? 0 : i + 1]!];
      E[k++] = p[0];
      E[k++] = p[1];
      E[k++] = q[0];
      E[k++] = q[1];
    }
  let [area, mid] = [0, 0];
  for (let i = 0; i < E.length; i += 4) {
    const c = E[i]! * E[i + 3]! - E[i + 1]! * E[i + 2]!;
    area += c;
    mid += (c * (E[i]! + E[i + 2]!)) / 3;
  }
  return { part: no, turn, flip, w, h, loops, E, dev: part.dev, mid: mid / area };
}
/** 놓아도 되는 각들 */
export function anglesOf(part: Pick<NestPart, 'across'>, turns: Turns, box: boolean): number[] {
  if (turns === 'grain') return part.across ? [90, 270] : [0, 180];
  return turns === 'fine' && !box ? Array.from({ length: 24 }, (_, i) => i * 15) : [0, 90, 180, 270];
}
/** 서로 다른 꼴만: 네모는 반 바퀴, 원은 얼마를 돌려도 같다 */
function posesOf(ask: NestAsk, no: number, keep: (hole: P2[]) => boolean): Pose[] {
  const part = ask.parts[no]!;
  const out: Pose[] = [];
  for (const flip of ask.flip ? [false, true] : [false])
    for (const turn of anglesOf(part, ask.turns, false)) {
      const p = poseOf(part, no, turn, flip, keep);
      if (holdsAny(ask, p.w, p.h, turn % 90 ? p.dev : 0) && !out.some((q) => alike(p, q))) out.push(p);
    }
  return out;
}
/** 두 꼴의 꼭짓점이 모두 서로의 변 위(꺾은선이 벗어난 만큼 안)에 있는지 */
function alike(p: Pose, q: Pose): boolean {
  const near = 3 * p.dev + 1e-3;
  if (Math.abs(p.w - q.w) > near || Math.abs(p.h - q.h) > near || p.loops.length !== q.loops.length) return false;
  const on = (a: Float64Array, b: Float64Array): boolean => {
    for (let i = 0; i < a.length; i += 4) {
      let hit = false;
      for (let k = 0; k < b.length && !hit; k += 4) hit = far2(a[i]!, a[i + 1]!, b[k]!, b[k + 1]!, b[k + 2]!, b[k + 3]!) <= near * near;
      if (!hit) return false;
    }
    return true;
  };
  return on(p.E, q.E) && on(q.E, p.E);
}
const holds = (ask: Pick<NestAsk, 'sheet' | 'edge'>, w: number, h: number, dev = 0): boolean => w + 2 * (ask.edge + dev) <= ask.sheet[0] + 1e-6 && h + 2 * (ask.edge + dev) <= ask.sheet[1] + 1e-6;
const holdsAny = (ask: Pick<NestAsk, 'sheet' | 'edge' | 'more'>, w: number, h: number, dev = 0): boolean => holds(ask, w, h, dev) || !!ask.more?.some((x) => holds({ sheet: x.size, edge: ask.edge }, w, h, dev));

/** 다각형의 넓이(구멍은 음수) */
export const areaOf = (l: readonly P2[]): number => l.reduce((n, p, i) => n + p[0] * l[(i + 1) % l.length]![1] - p[1] * l[(i + 1) % l.length]![0], 0) / 2;
/** 넓이의 합으로만 본 하한 */
export function leastSheets(area: number, ask: Pick<NestAsk, 'sheet' | 'edge'>): number {
  const room = (ask.sheet[0] - 2 * ask.edge) * (ask.sheet[1] - 2 * ask.edge);
  return room > 0 ? Math.ceil(area / room - 1e-9) : 0;
}

// ───────────────────────── 빈 네모 ─────────────────────────

type Rect = [x: number, y: number, w: number, h: number];
/** 네모들을 놓고 남은, 더 키울 수 없는 빈 네모들 */
export class Room {
  free: Rect[];
  constructor(w: number, h: number) {
    this.free = [[0, 0, w, h]];
  }
  take(x: number, y: number, w: number, h: number): void {
    const made: Rect[] = [];
    this.free = this.free.filter((r) => {
      const [a, b, c, d] = r;
      if (x >= a + c - TINY || x + w <= a + TINY || y >= b + d - TINY || y + h <= b + TINY) return true;
      if (x > a + TINY) made.push([a, b, x - a, d]);
      if (x + w < a + c - TINY) made.push([x + w, b, a + c - x - w, d]);
      if (y > b + TINY) made.push([a, b, c, y - b]);
      if (y + h < b + d - TINY) made.push([a, y + h, c, b + d - y - h]);
      return false;
    });
    const inside = (p: Rect, q: Rect): boolean => p[0] >= q[0] - TINY && p[1] >= q[1] - TINY && p[0] + p[2] <= q[0] + q[2] + TINY && p[1] + p[3] <= q[1] + q[3] + TINY;
    made.forEach((r, i) => {
      if (!this.free.some((q) => inside(r, q)) && !made.some((q, j) => j !== i && inside(r, q) && (j < i || !inside(q, r)))) this.free.push(r);
    });
  }
  /** 가장 넓은 빈 네모 */
  widest(): Rect | null {
    return this.free.reduce<Rect | null>((m, r) => (!m || r[2] * r[3] > m[2] * m[3] + TINY ? r : m), null);
  }
}
/** 부품을 두른 네모에서 사이만큼 뗀 가장 넓은 빈 네모(원판의 끝에서 끝까지) */
export function restOf(ask: Pick<NestAsk, 'sheet' | 'gap'>, boxes: readonly Rect[]): Rect | null {
  const room = new Room(...ask.sheet);
  for (const [x, y, w, h] of boxes) room.take(x - ask.gap, y - ask.gap, w + 2 * ask.gap, h + 2 * ask.gap);
  return room.widest();
}

interface Item {
  part: number;
  /** 놓는 각마다의 네모(사이만큼 키운 것) */
  ways: { turn: number; w: number; h: number }[];
}
/** 놓지 못한 것이 적은 쪽, 새 원판의 값(크기가 하나면 장수)이 적은 쪽, 같으면 마지막 원판에서 부품이 차지한 길이가 짧은 쪽 */
type Score = [lost: number, cost: number, tail: number];
const WORST: Score = [Infinity, Infinity, Infinity];
const better = (a: Score, b: Score): boolean => a[0] < b[0] || (a[0] === b[0] && (a[1] < b[1] - 1e-9 * Math.abs(b[1]) || (a[1] <= b[1] + 1e-9 * Math.abs(b[1]) && a[2] < b[2] - 1e-6)));
/** 원판을 쓰는 차례: 크기의 번호들. 다 쓰면 마지막 크기를 되풀이한다 */
type Plan = readonly number[];
interface Laying {
  sheets: Seat[][];
  of: number[];
  lost: number[];
  score: Score;
}
/** 빈 원판(쓰지 않은 토막)을 빼고 셈한다. fixed는 처음부터 있던 원판의 수 */
function laying(ask: NestAsk, sheets: Seat[][], of: readonly number[], lost: number[], tail: number): Laying {
  const on = sheets.flatMap((l, i) => (l.length ? [i] : []));
  return { sheets: on.map((i) => sheets[i]!), of: on.map((i) => of[i]!), lost, score: [lost.length, on.reduce((n, i) => n + costAt(ask, of[i]!), 0), tail] };
}

const RULES: readonly ((r: Rect, w: number, h: number) => number)[] = [
  // 왼쪽부터, 짧은 쪽이 꼭 맞게, 넓이가 꼭 맞게
  (r, w) => (r[0] + w) * 1e6 + r[1],
  (r, w, h) => Math.min(r[2] - w, r[3] - h) * 1e6 + Math.max(r[2] - w, r[3] - h),
  (r, w, h) => r[2] * r[3] - w * h,
];
const ORDERS: readonly ((w: number, h: number) => number)[] = [(w, h) => w * h, (w, h) => Math.max(w, h), (w, h) => Math.min(w, h), (w, h) => w + h];

/** 네모로 앉힌다. done은 한 일의 몫 */
function* boxes(ask: NestAsk, items: readonly Item[], plan: Plan): Generator<number, Laying> {
  const roomAt = (k: number): P2 => {
    const [w, h] = sizeAt(ask, plan[Math.min(k, plan.length - 1)]!);
    return [w - 2 * ask.edge + ask.gap, h - 2 * ask.edge + ask.gap];
  };
  const kindAt = (k: number): number => plan[Math.min(k, plan.length - 1)]!;
  let best: Laying = { sheets: [], of: [], lost: [], score: WORST };
  const seat = (it: Item, turn: number, x: number, y: number): Seat => ({ part: it.part, x: x + ask.edge, y: y + ask.edge, turn, flip: false });
  const keep = (sheets: Seat[][], lost: number[], tail: number): void => {
    const now = laying(ask, sheets, sheets.map((_, k) => kindAt(k)), lost, tail);
    if (better(now.score, best.score)) best = now;
  };
  let tried = 0;
  for (const size of ORDERS) {
    const order = items.map((it, i) => ({ it, i, s: size(it.ways[0]!.w, it.ways[0]!.h) })).sort((a, b) => b.s - a.s || a.it.part - b.it.part || a.i - b.i).map((x) => x.it);
    for (const rule of RULES) {
      const rooms: Room[] = [];
      const sheets: Seat[][] = [];
      const lost: number[] = [];
      let tail = 0;
      for (const it of order) {
        for (let k = 0; ; k++) {
          if (k === rooms.length) {
            // 되풀이하는 크기의 빈 원판에도 들지 않으면 놓을 데가 없다
            if (k >= plan.length && !it.ways.some((w) => w.w <= roomAt(k)[0] + 1e-6 && w.h <= roomAt(k)[1] + 1e-6)) {
              lost.push(it.part);
              break;
            }
            rooms.push(new Room(...roomAt(k)));
            sheets.push([]);
            tail = 0;
          }
          let [most, got]: [number, { r: Rect; w: Item['ways'][number] } | null] = [Infinity, null];
          for (const r of rooms[k]!.free)
            for (const w of it.ways) {
              if (w.w > r[2] + 1e-6 || w.h > r[3] + 1e-6) continue;
              const v = rule(r, w.w, w.h);
              if (v < most) [most, got] = [v, { r, w }];
            }
          if (!got) continue;
          const { r, w } = got;
          rooms[k]!.take(r[0], r[1], w.w, w.h);
          sheets[k]!.push(seat(it, w.turn, r[0], r[1]));
          if (k === rooms.length - 1) tail = Math.max(tail, r[0] + w.w);
          break;
        }
      }
      keep(sheets, lost, tail);
      yield ++tried / (ORDERS.length * RULES.length);
    }
  }
  // 몇 개뿐이면 한 장 덜 쓰는 놓기를 끝까지 찾아본다
  while (plan.length === 1 && !best.score[0] && items.length <= 10 && best.sheets.length > 1) {
    const fewer = squeeze(items, ...roomAt(0), best.sheets.length - 1);
    if (!fewer) break;
    keep(fewer.map((l) => l.map(({ it, turn, x, y }) => seat(it, turn, x, y))), [], 0);
  }
  return best;
}

interface Laid {
  it: Item;
  turn: number;
  x: number;
  y: number;
  w: number;
  h: number;
}
/** 네모들을 n장에 넣는 놓기. 왼쪽 아래로 다 밀어 놓은 것만 보면 되므로, 자리는 다른 네모들의 변을 이어 붙인 길이뿐이다. 걸음의 수까지 찾아 없거나 다 보지 못했으면 null */
export function squeeze(items: readonly Item[], W: number, H: number, n: number, steps = 400_000): Laid[][] | null {
  const sums = (dim: 'w' | 'h', most: number): number[] => {
    let got = [0];
    for (const it of items) {
      const next = new Set(got.map((v) => Math.round(v * 1e6) / 1e6));
      for (const v of got) for (const w of it.ways) if (v + w[dim] < most - 1e-6) next.add(Math.round((v + w[dim]) * 1e6) / 1e6);
      got = [...next];
      if (got.length > 600) return [];
    }
    return got.sort((a, b) => a - b);
  };
  const [X, Y] = [sums('w', W), sums('h', H)];
  if (!X.length || !Y.length) return null;
  const order = items.slice().sort((a, b) => b.ways[0]!.w * b.ways[0]!.h - a.ways[0]!.w * a.ways[0]!.h);
  const area = order.map((it) => it.ways[0]!.w * it.ways[0]!.h);
  const sheets: Laid[][] = Array.from({ length: n }, () => []);
  if (area.reduce((s, v) => s + v, 0) > n * W * H + 1e-6) return null;
  let left = steps;
  const go = (i: number): boolean => {
    if (i === order.length) return true;
    const it = order[i]!;
    for (let k = 0; k < n; k++) {
      const own = sheets[k]!;
      // 빈 원판은 모두 같다
      if (k && !own.length && !sheets[k - 1]!.length) break;
      for (const w of it.ways)
        for (const x of X) {
          if (x + w.w > W + 1e-6) break;
          for (const y of Y) {
            if (y + w.h > H + 1e-6) break;
            if (left-- <= 0) return false;
            if (own.some((q) => x < q.x + q.w - 1e-6 && x + w.w > q.x + 1e-6 && y < q.y + q.h - 1e-6 && y + w.h > q.y + 1e-6)) continue;
            own.push({ it, turn: w.turn, x, y, w: w.w, h: w.h });
            if (go(i + 1)) return true;
            own.pop();
          }
        }
    }
    return false;
  };
  return go(0) ? sheets.map((l) => l.slice()) : null;
}

// ───────────────────────── 윤곽 그대로 ─────────────────────────

/** 꼴이 걸치는 칸: 가로줄마다 [시작, 끝) 둘씩. y0은 첫 줄이 원점에서 몇째인지 */
interface Mask {
  y0: number;
  rows: Int32Array[];
}
/** 꼴 p를 (x, y)에 놓고 윤곽에서 r까지 넓힌 것이 조금이라도 닿는 칸들 */
function maskOf(p: Pose, x: number, y: number, r: number, cell: number): Mask {
  const y0 = Math.floor((y - r) / cell);
  const y1 = Math.floor((y + p.h + r) / cell);
  const runs: number[][] = Array.from({ length: y1 - y0 + 1 }, () => []);
  const { E } = p;
  for (let k = 0; k < E.length; k += 4) {
    let [ax, ay, bx, by] = [E[k]! + x, E[k + 1]! + y, E[k + 2]! + x, E[k + 3]! + y];
    if (ay > by) [ax, ay, bx, by] = [bx, by, ax, ay];
    for (let j = Math.floor((ay - r) / cell); j <= Math.floor((by + r) / cell); j++) {
      // 이 줄에서 r 안에 닿는 변의 토막
      const lo = Math.max(ay, j * cell - r);
      const hi = Math.min(by, (j + 1) * cell + r);
      const at = (v: number): number => (by - ay > 1e-12 ? ax + ((bx - ax) * (v - ay)) / (by - ay) : v === lo ? ax : bx);
      const [p0, p1] = by - ay > 1e-12 ? [at(Math.min(lo, by)), at(Math.max(hi, ay))] : [ax, bx];
      runs[j - y0]?.push(Math.floor((Math.min(p0, p1) - r) / cell), Math.floor((Math.max(p0, p1) + r) / cell) + 1);
    }
  }
  // 속: 줄의 가운데에서 드나드는 자리 사이
  const cuts: number[][] = runs.map(() => []);
  for (let k = 0; k < E.length; k += 4) {
    const [ax, ay, bx, by] = [E[k]! + x, E[k + 1]! + y, E[k + 2]! + x, E[k + 3]! + y];
    if (ay === by) continue;
    const [lo, hi] = ay < by ? [ay, by] : [by, ay];
    for (let j = Math.max(y0, Math.ceil(lo / cell - 0.5)); (j + 0.5) * cell < hi; j++) cuts[j - y0]?.push(ax + ((bx - ax) * ((j + 0.5) * cell - ay)) / (by - ay));
  }
  const rows = runs.map((l, j) => {
    const c = cuts[j]!.sort((a, b) => a - b);
    for (let i = 0; i + 1 < c.length; i += 2) l.push(Math.floor(c[i]! / cell), Math.floor(c[i + 1]! / cell) + 1);
    const pairs = Array.from({ length: l.length / 2 }, (_, i): P2 => [l[i * 2]!, l[i * 2 + 1]!]).sort((a, b) => a[0] - b[0]);
    const out: number[] = [];
    for (const [a, b] of pairs) {
      if (out.length && a <= out[out.length - 1]!) out[out.length - 1] = Math.max(out[out.length - 1]!, b);
      else out.push(a, b);
    }
    return Int32Array.from(out);
  });
  return { y0, rows };
}

/** 원판 하나: 걸친 칸과 놓은 꼴들 */
class Board {
  readonly bits: Uint32Array;
  readonly wide: number;
  seats: Seat[] = [];
  poses: { p: Pose; x: number; y: number }[] = [];
  /** 꼴 → 가로줄마다 앞서 찾은 가장 왼쪽 자리(−1이면 이제 들어갈 데가 없다). 원판은 차기만 하므로 거기서부터 본다 */
  readonly known = new Map<Pose, Int32Array>();
  tail = 0;
  constructor(
    /** 가장자리 여유를 뺀 크기 */
    readonly W: number,
    readonly H: number,
    readonly of: number,
    readonly nx: number,
    readonly ny: number,
    readonly pad: number,
  ) {
    this.wide = Math.ceil((nx + 2 * pad) / 32) + 1;
    this.bits = new Uint32Array(this.wide * (ny + 2 * pad));
  }
  put(p: Board['poses'][number], seat: Seat, mask: Mask): void {
    this.poses.push(p);
    this.seats.push(seat);
    this.paint(mask);
    this.tail = Math.max(this.tail, p.x + p.p.w);
  }
  paint({ y0, rows }: Mask): void {
    rows.forEach((l, i) => {
      const j = y0 + i + this.pad;
      if (j < 0 || j >= this.ny + 2 * this.pad) return;
      const base = j * this.wide;
      for (let k = 0; k < l.length; k += 2) {
        const a = Math.max(0, l[k]! + this.pad);
        const b = Math.min(this.wide * 32, l[k + 1]! + this.pad);
        for (let w = a >> 5; w << 5 < b; w++) {
          const lo = Math.max(a - (w << 5), 0);
          const hi = Math.min(b - (w << 5), 32);
          this.bits[base + w] = this.bits[base + w]! | (hi - lo === 32 ? -1 : ((1 << (hi - lo)) - 1) << lo);
        }
      }
    });
  }
  /** 줄 j의 [a, b)에서 가장 오른쪽에 찬 칸(없으면 −1) */
  private last(j: number, a: number, b: number): number {
    const base = j * this.wide;
    for (let w = (b - 1) >> 5; w >= a >> 5; w--) {
      let v = this.bits[base + w]!;
      if (!v) continue;
      const hi = b - (w << 5);
      if (hi < 32) v &= (1 << hi) - 1;
      const lo = a - (w << 5);
      if (lo > 0) v &= -1 << lo;
      if (v) return (w << 5) + 31 - Math.clz32(v);
    }
    return -1;
  }
  /** 가로줄 y에 놓을 때 겹치지 않는 가장 왼쪽 칸(from부터, most까지). 없으면 −1 */
  leftmost({ y0, rows }: Mask, y: number, from: number, most: number): number {
    let x = from;
    const n = rows.length;
    for (let i = 0, clean = 0; clean < n; i = i + 1 === n ? 0 : i + 1) {
      const l = rows[i]!;
      let hit = false;
      for (let k = l.length - 2; k >= 0; k -= 2) {
        const at = this.last(y + y0 + i + this.pad, x + l[k]! + this.pad, x + l[k + 1]! + this.pad);
        if (at < 0) continue;
        // 그 칸이 이 토막의 왼쪽으로 벗어날 때까지는 어디든 겹친다
        x = at - this.pad - l[k]! + 1;
        if (x > most) return -1;
        hit = true;
        break;
      }
      clean = hit ? 0 : clean + 1;
      if (hit) i = i ? i - 1 : n - 1;
    }
    return x;
  }
}

/** 변 a–b에서 r까지 부푼 것이 높이 y의 가로줄에서 side 쪽(1 오른쪽, −1 왼쪽)으로 가장 멀리 닿는 데. 닿지 않으면 ∓∞ */
function reach(ax: number, ay: number, bx: number, by: number, r: number, y: number, side: 1 | -1): number {
  let out = -Infinity;
  const e = r - TOUCH;
  const da = y - ay;
  const db = y - by;
  if (da > -e && da < e) out = side * ax + Math.sqrt(r * r - da * da);
  if (db > -e && db < e) out = Math.max(out, side * bx + Math.sqrt(r * r - db * db));
  const l = Math.hypot(bx - ax, by - ay);
  if (l > 0) {
    // 변을 side 쪽 법선으로 r만큼 민 것
    let nx = (by - ay) / l;
    let ny = (ax - bx) / l;
    if (nx * side < 0) [nx, ny] = [-nx, -ny];
    const [y0, y1] = [ay + ny * r, by + ny * r];
    if (Math.abs(y1 - y0) > TINY && y > Math.min(y0, y1) + TINY && y < Math.max(y0, y1) - TINY) out = Math.max(out, side * (ax + nx * r + ((bx - ax) * (y - y0)) / (y1 - y0)));
  }
  return side * out;
}
type Put = Board['poses'][number];
/** 놓인 것들에 닿을 때까지 왼쪽(axis 0)이나 아래(axis 1)로 밀 수 있는 거리 */
function slideBy(me: Put, others: readonly Put[], gap: number, edge: number, axis: 0 | 1): number {
  const [o, q] = [axis, 1 - axis];
  let most = (axis ? me.y : me.x) - edge;
  const [mx, my] = axis ? [me.y, me.x] : [me.x, me.y];
  const [mw, mh] = axis ? [me.p.h, me.p.w] : [me.p.w, me.p.h];
  const A = me.p.E;
  for (const t of others) {
    const r = Math.max(gap + me.p.dev + t.p.dev, 1e-5);
    const [tx, ty] = axis ? [t.y, t.x] : [t.x, t.y];
    const [tw, th] = axis ? [t.p.h, t.p.w] : [t.p.w, t.p.h];
    if (ty > my + mh + r || ty + th < my - r || tx > mx + mw + r || tx + tw < mx - most - r) continue;
    const B = t.p.E;
    // 내 꼭짓점이 저쪽 변에, 저쪽 꼭짓점이 내 변에 닿는 데
    for (const [P, Q, px, py, qx, qy, side] of [[A, B, mx, my, tx, ty, 1], [B, A, tx, ty, mx, my, -1]] as const) {
      for (let i = 0; i < P.length; i += 4) {
        const x = P[i + o]! + px;
        const y = P[i + q]! + py;
        for (let k = 0; k < Q.length; k += 4) {
          const ay = Q[k + q]! + qy;
          const by = Q[k + 2 + q]! + qy;
          if ((ay > y + r && by > y + r) || (ay < y - r && by < y - r)) continue;
          const at = reach(Q[k + o]! + qx, ay, Q[k + 2 + o]! + qx, by, r, y, side);
          const go = side * (x - at);
          if (go > -1e-6 && go < most) most = Math.max(0, go);
        }
      }
    }
  }
  return Math.max(0, most);
}

/** 원판에 놓은 부품 하나(seat째)를 왼쪽이나 아래로, 이웃이나 가장자리에 닿을 때까지 민 자리 */
export function pushed(ask: Pick<NestAsk, 'parts' | 'gap' | 'edge'>, l: readonly Seat[], seat: number, axis: 0 | 1): Seat {
  const put = l.map((s): Put => ({ p: poseOf(ask.parts[s.part]!, s.part, s.turn, s.flip), x: s.x, y: s.y }));
  const by = slideBy(put[seat]!, put.filter((_, i) => i !== seat), ask.gap, ask.edge + (l[seat]!.turn % 90 ? ask.parts[l[seat]!.part]!.dev : 0), axis);
  const s = l[seat]!;
  return axis ? { ...s, y: s.y - by } : { ...s, x: s.x - by };
}

/** 되풀이할 때마다 같은 답이 나오는 섞기 */
function shaker(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function* shapes(ask: NestAsk, items: readonly number[], base: Laying | null, plan: Plan, few = false): Generator<number | Laying, Laying> {
  const { gap, edge, fixed = [], fixedOf = [] } = ask;
  const inner = (of: number): P2 => {
    const [w, h] = sizeAt(ask, of);
    return [w - 2 * edge, h - 2 * edge];
  };
  const kindAt = (n: number): number => (n < fixed.length ? (fixedOf[n] ?? 0) : plan[Math.min(n - fixed.length, plan.length - 1)]!);
  const [W, H] = [...plan, ...fixedOf].map(inner).reduce(([a, b], [c, d]) => [Math.max(a, c), Math.max(b, d)]);
  const still = new Map<string, Pose>();
  const stay = (s: Seat): Pose => {
    const key = `${s.part} ${s.turn} ${s.flip}`;
    let p = still.get(key);
    if (!p) still.set(key, (p = poseOf(ask.parts[s.part]!, s.part, s.turn, s.flip)));
    return p;
  };
  const kinds = [...new Set(items)];
  // 어느 부품도 들어가지 못하는 구멍은 메운 것으로 본다
  const least = kinds.reduce((m, k) => Math.min(m, slimOf(ask.parts[k]!)), Infinity) + 2 * gap;
  const poses = new Map(kinds.map((k) => [k, posesOf(ask, k, (l) => Math.min(...spanOf(l)) >= least)]));
  const long = Math.max(W, H);
  const cell = Math.max(long / (items.length > 60 ? 500 : 900), Math.sqrt((W * H) / 400_000));
  const r = gap / 2;
  const grow = (p: Pose): number => r + p.dev + 1e-6;
  const pad = Math.ceil((r + ask.parts.reduce((m, p) => Math.max(m, p.dev), 0) + 1e-6) / cell) + 2;
  const blank = (n: number): Board => {
    const of = kindAt(n);
    const [w, h] = inner(of);
    return new Board(w, h, of, Math.ceil(w / cell) + 1, Math.ceil(h / cell) + 1, pad);
  };
  const masks = new Map<Pose, Mask>();
  for (const l of poses.values()) for (const p of l) masks.set(p, maskOf(p, 0, 0, grow(p), cell));
  const tailOf = (l: readonly Seat[]): number => l.reduce((m, s) => Math.max(m, s.x + boxOf(ask.parts[s.part]!, s)[0]), 0);
  let best: Laying = base ? { ...base, score: [base.score[0], base.score[1], base.sheets.length ? tailOf(base.sheets[base.sheets.length - 1]!) : 0] } : { sheets: [], of: [], lost: [], score: WORST };
  const net = (k: number): number => ask.parts[k]!.loops.reduce((n, l) => n + areaOf(l), 0);
  const box = (k: number): number => ask.parts[k]!.size[0] * ask.parts[k]!.size[1];
  const keys: readonly ((k: number) => number)[] = [box, box, net, net, (k) => ask.parts[k]!.size[0], (k) => Math.min(...ask.parts[k]!.size)];
  const many = kinds.reduce((n, k) => n + poses.get(k)!.length, 0) / kinds.length;
  const tries = few ? keys.length : Math.max(6, Math.min(48, Math.floor(10_000 / (items.length * many))));
  /** 넓이의 하한까지 줄였으면 남는 토막만 나아진다: 여덟 번 잇달아 그대로면 그만한다 */
  const floor = ask.more?.length ? 0 : leastSheets(items.reduce((n, k) => n + net(k), 0), ask);
  let idle = 0;
  const random = shaker(items.length * 7919 + 1);
  for (let t = 0; t < tries && !(!best.score[0] && best.score[1] <= floor && idle >= 8); t++) {
    const key = keys[t % keys.length]!;
    // 처음 여섯은 차례 그대로, 그 뒤는 크기를 조금씩 흔들어
    const mix = t < keys.length ? 0 : 0.35;
    const order = items.map((k, i) => ({ k, i, s: key(k) * (1 + mix * (random() - 0.5)) })).sort((a, b) => b.s - a.s || a.k - b.k || a.i - b.i);
    // 오른쪽 끝이 가장 왼쪽인 쪽으로(같으면 살이 왼쪽에 몰린 쪽: 오목한 데가 빈 쪽을 보게)와, 살이 가장 왼쪽에 몰린 쪽으로를 번갈아
    const goal = (p: Pose, x: number): number => (t & 1 ? x + p.mid + 1e-3 * p.w : x + p.w + 1e-3 * p.mid);
    const boards = fixed.map((l, n) => {
      const b = blank(n);
      for (const s of l) b.put({ p: stay(s), x: s.x, y: s.y }, s, maskOf(stay(s), s.x - edge, s.y - edge, grow(stay(s)), cell));
      return b;
    });
    let worse = false;
    const lost: number[] = [];
    let cost = boards.reduce((n, b) => n + costAt(ask, b.of), 0);
    for (let i = 0; i < order.length; i++) {
      const { k } = order[i]!;
      const over = (b: Board, p: Pose): boolean => {
        const e = p.turn % 90 ? p.dev : 0;
        return p.w + e > b.W + 1e-6 || p.h + e > b.H + 1e-6;
      };
      for (let n = 0; ; n++) {
        if (n === boards.length) {
          const b = blank(n);
          if (n >= fixed.length + plan.length && poses.get(k)!.every((p) => over(b, p))) {
            lost.push(k);
            break;
          }
          boards.push(b);
        }
        const b = boards[n]!;
        let got: { p: Pose; x: number; y: number; at: number } | null = null;
        for (const p of poses.get(k)!) {
          if (over(b, p)) continue;
          const m = masks.get(p)!;
          const e = p.turn % 90 ? p.dev : 0;
          const right = Math.floor((b.W - p.w - e + 1e-6) / cell);
          const up = Math.floor((b.H - p.h - e + 1e-6) / cell);
          let own = b.known.get(p);
          if (!own) b.known.set(p, (own = new Int32Array(up + 1)));
          for (let y = 0; y <= up; y++) {
            const from = own[y]!;
            // 앞서 찾은 자리보다 왼쪽은 없다: 이미 찾은 답보다 오른쪽이면 볼 것도 없다
            if (from < 0 || (got && goal(p, from * cell) > got.at - 1e-9)) continue;
            const x = b.leftmost(m, y, from, right);
            own[y] = x;
            if (x >= 0 && (!got || goal(p, x * cell) < got.at - 1e-9)) got = { p, x: x * cell, y: y * cell, at: goal(p, x * cell) };
          }
        }
        if (!got) {
          // 빈 원판에도 칸으로는 들어가지 않는 것(꼭 맞는 크기)은 귀에
          const p = b.seats.length ? undefined : poses.get(k)!.find((q) => !over(b, q));
          if (!p) continue;
          got = { p, x: p.turn % 90 ? p.dev : 0, y: p.turn % 90 ? p.dev : 0, at: 0 };
        }
        const me: Put = { p: got.p, x: got.x + edge, y: got.y + edge };
        const e = edge + (got.p.turn % 90 ? got.p.dev : 0);
        [me.x, me.y] = [Math.max(me.x, e), Math.max(me.y, e)];
        for (let s = 0; s < 8; s++) {
          const dx = slideBy(me, b.poses, gap, e, 0);
          me.x -= dx;
          const dy = slideBy(me, b.poses, gap, e, 1);
          me.y -= dy;
          if (dx + dy < 1e-4) break;
        }
        if (!b.seats.length) cost += costAt(ask, b.of);
        b.put(me, { part: k, x: me.x, y: me.y, turn: me.p.turn, flip: me.p.flip }, maskOf(me.p, me.x - edge, me.y - edge, grow(me.p), cell));
        break;
      }
      // 이미 찾은 것보다 많이 쓰면 그만 본다
      if (lost.length > best.score[0] || (lost.length === best.score[0] && cost > best.score[1] * (1 + 1e-9))) {
        worse = true;
        break;
      }
      yield (t + (i + 1) / order.length) / tries;
    }
    idle++;
    if (worse) continue;
    const now = laying(ask, boards.map((b) => b.seats), boards.map((b) => b.of), lost, boards.reduce((m, b) => (b.seats.length ? b.tail : m), 0));
    if (better(now.score, best.score)) {
      best = now;
      idle = 0;
      yield best;
    }
  }
  return best;
}
const spanOf = (l: readonly P2[]): P2 => {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of l) {
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  return [x1 - x0, y1 - y0];
};
/** 부품이 지나갈 수 있는 가장 좁은 틈의 아래 한계: 넓이 ÷ 가장 긴 길이 */
const slimOf = (p: NestPart): number => areaOf(p.loops[0]!) / Math.hypot(...p.size);
/** 놓은 부품을 두른 네모의 크기 */
export function boxOf(part: Pick<NestPart, 'loops' | 'size'>, seat: Pick<Seat, 'turn' | 'flip'>): P2 {
  if (seat.turn % 90 === 0) return seat.turn % 180 ? [part.size[1], part.size[0]] : [part.size[0], part.size[1]];
  const m = placeOf(part, { x: 0, y: 0, turn: seat.turn, flip: seat.flip });
  return part.loops[0]!.reduce<P2>((b, p) => {
    const q = goBy(m, p);
    return [Math.max(b[0], q[0]), Math.max(b[1], q[1])];
  }, [0, 0]);
}

/** 원판을 쓰는 차례들: 남은 토막(작은 것부터) 뒤에 새 원판을 한 크기로만, 두 크기를 이어. most는 부품의 수, sheets는 그 크기로만 쓸 때의 장수를 재는 일 */
function plansOf(ask: NestAsk, most: number, sheets: (plan: Plan) => number): Plan[] {
  const more = ask.more ?? [];
  const area = (k: number): number => sizeAt(ask, k)[0] * sizeAt(ask, k)[1];
  const used = (k: number): number => (ask.fixedOf ?? []).filter((x) => x === k).length;
  const first = more
    .flatMap((x, i) => (x.n === null ? [] : [{ k: i + 1, n: Math.min(most, Math.max(0, x.n - used(i + 1))) }]))
    .sort((a, b) => area(a.k) - area(b.k))
    .flatMap(({ k, n }) => Array.from({ length: n }, () => k));
  const free = [0, ...more.flatMap((x, i) => (x.n === null ? [i + 1] : []))];
  const out: Plan[] = free.map((k) => [...first, k]);
  if (free.length > 1)
    for (const k of free) {
      const n = sheets([...first, k]);
      // 큰 조립에서도 차례의 수는 짝마다 여덟까지
      const cuts = [...new Set(Array.from({ length: Math.min(8, n - 1) }, (_, i) => Math.round(((i + 1) * (n - 1)) / Math.min(8, n - 1))))];
      for (const j of free) if (j !== k) for (const c of cuts) out.push([...first, ...Array.from({ length: c }, () => k), j]);
    }
  return out;
}
/** 끝까지 돌려 마지막 답만 */
function drain<T, R>(run: Generator<T, R>): R {
  for (let s = run.next(); ; s = run.next()) if (s.done) return s.value;
}

/** 앉힌다. 도는 동안 한 일의 몫(0 ~ 1)이나 지금까지 가장 나은 답을 내놓는다 */
export function* nest(ask: NestAsk): Generator<number | NestResult, NestResult> {
  const left: NestResult['left'] = [];
  const items: Item[] = [];
  const list: number[] = [];
  ask.parts.forEach((p, part) => {
    if (!(p.n > 0)) return;
    const ways: Item['ways'] = [];
    for (const turn of anglesOf(p, ask.turns, true)) {
      const [w, h] = turn % 180 ? [p.size[1], p.size[0]] : p.size;
      if (holdsAny(ask, w, h) && !ways.some((q) => Math.abs(q.w - w - ask.gap) < TINY && Math.abs(q.h - h - ask.gap) < TINY)) ways.push({ turn, w: w + ask.gap, h: h + ask.gap });
    }
    // 비스듬히만 들어가는 긴 것
    if (!ways.length && !(ask.how === 'shape' && posesOf(ask, part, () => false).length)) {
      left.push({ part, n: p.n });
      return;
    }
    for (let i = 0; i < p.n; i++) {
      list.push(part);
      if (ways.length) items.push({ part, ways });
    }
  });
  if (!list.length) return { sheets: ask.fixed ?? [], of: ask.fixedOf ?? (ask.fixed ?? []).map(() => 0), left };
  /** 놓지 못한 것(토막에만 드는데 토막이 모자란 것)을 들어가지 않는 것과 함께 */
  const say = (x: Laying): NestResult => ({ sheets: x.sheets, of: x.of, left: [...left, ...[...new Set(x.lost)].map((part) => ({ part, n: x.lost.filter((k) => k === part).length }))] });
  const whole = items.length === list.length;
  const part = ask.how === 'box' ? 1 : 0.1;
  let base: Laying | null = null;
  let plans: Plan[] = [[0]];
  if (items.length && whole && !ask.fixed) {
    if (ask.more?.length) {
      plans = plansOf(ask, items.length, (p) => drain(boxes(ask, items, p)).sheets.length);
      const all: { plan: Plan; x: Laying }[] = [];
      for (const plan of plans) {
        all.push({ plan, x: drain(boxes(ask, items, plan)) });
        yield (part * all.length) / plans.length;
      }
      all.sort((a, b) => (better(a.x.score, b.x.score) ? -1 : better(b.x.score, a.x.score) ? 1 : 0));
      plans = all.slice(0, 3).map((x) => x.plan);
      base = all[0]!.x;
    } else {
      const run = boxes(ask, items, plans[0]!);
      for (let s = run.next(); ; s = run.next()) {
        if (s.done) {
          base = s.value;
          break;
        }
        yield s.value * part;
      }
    }
  } else if (ask.more?.length) plans = plansOf(ask, list.length, () => 1);
  const byBox = (set: readonly number[], of: number): Laying => drain(boxes(ask, set.flatMap((k) => items.find((x) => x.part === k) ?? []), [of]));
  if (ask.how === 'box' && !ask.fixed) return say(base ? cheaper(ask, base, byBox) : { sheets: [], of: [], lost: [], score: WORST });
  if (base) yield say(base);
  let best = base;
  for (const [i, plan] of plans.entries()) {
    const run = shapes(ask, list, best, plan);
    for (let s = run.next(); ; s = run.next()) {
      if (s.done) {
        best = s.value;
        break;
      }
      yield typeof s.value === 'number' ? part + (1 - part) * ((i + s.value) / plans.length) : say(s.value);
    }
  }
  return say(cheaper(ask, best!, (set, of) => drain(shapes({ ...ask, fixed: [] }, set, null, [of], true)), ask.fixed?.length));
}
/** 새 원판마다, 거기 든 것이 모두 더 싼 크기 한 장에 드는지. 손으로 놓은 원판(앞의 kept장)은 그대로 둔다 */
function cheaper(ask: NestAsk, x: Laying, lay: (set: readonly number[], of: number) => Laying, kept = 0): Laying {
  const free = [0, ...(ask.more ?? []).flatMap((s, i) => (s.n === null ? [i + 1] : []))].sort((a, b) => costAt(ask, a) - costAt(ask, b));
  if (free.length < 2) return x;
  const [sheets, of] = [x.sheets.slice(), x.of.slice()];
  sheets.forEach((l, n) => {
    if (n < kept || scrap(ask, of[n]!)) return;
    for (const k of free) {
      if (costAt(ask, k) >= costAt(ask, of[n]!) * (1 - 1e-9)) return;
      const y = lay(l.map((s) => s.part), k);
      if (y.lost.length || y.sheets.length !== 1 || y.sheets[0]!.length !== l.length) continue;
      [sheets[n], of[n]] = [y.sheets[0]!, k];
      return;
    }
  });
  return { ...x, sheets, of };
}

// ───────────────────────── 다시 재기 ─────────────────────────

export interface Fault {
  sheet: number;
  /** near 두 부품의 사이가 좁음(겹치면 0), edge 가장자리의 여유가 모자람, count 놓은 수가 다름 */
  why: 'near' | 'edge' | 'count';
  /** 원판에서 몇째 자리인지 */
  a: number;
  b?: number;
  /** 잰 거리 */
  d: number;
}
const far2 = (px: number, py: number, ax: number, ay: number, bx: number, by: number): number => {
  const [x, y] = [bx - ax, by - ay];
  const l = x * x + y * y;
  const t = l > 0 ? Math.min(1, Math.max(0, ((px - ax) * x + (py - ay) * y) / l)) : 0;
  return (px - ax - x * t) ** 2 + (py - ay - y * t) ** 2;
};
/** 점이 다각형들(바깥과 구멍)의 속에 있는지 */
export function within(E: Float64Array, dx: number, dy: number, x: number, y: number): boolean {
  let on = false;
  for (let k = 0; k < E.length; k += 4) {
    const [ay, by] = [E[k + 1]! + dy, E[k + 3]! + dy];
    if (ay > y !== by > y && x < E[k]! + dx + ((E[k + 2]! - E[k]!) * (y - ay)) / (by - ay)) on = !on;
  }
  return on;
}
/** 두 놓인 것의 가장 가까운 거리. 닿거나 품으면 0, 변끼리 SLACK보다 깊이 가로지르면 −1. most보다 멀면 most */
export function apart(p: Put, q: Put, most: number): number {
  if (p.x > q.x + q.p.w + most || q.x > p.x + p.p.w + most || p.y > q.y + q.p.h + most || q.y > p.y + p.p.h + most) return most;
  let best = most * most;
  /** a의 변 가운데 b를 두른 네모에서 most 안의 것만 */
  const near = (a: Put, b: Put): number[] => {
    const { E } = a.p;
    const [x0, x1, y0, y1] = [b.x - most - a.x, b.x + b.p.w + most - a.x, b.y - most - a.y, b.y + b.p.h + most - a.y];
    const out: number[] = [];
    for (let k = 0; k < E.length; k += 4) if ((E[k]! >= x0 || E[k + 2]! >= x0) && (E[k]! <= x1 || E[k + 2]! <= x1) && (E[k + 1]! >= y0 || E[k + 3]! >= y0) && (E[k + 1]! <= y1 || E[k + 3]! <= y1)) out.push(k);
    return out;
  };
  const [A, B] = [p.p.E, q.p.E];
  const [some, others] = [near(p, q), near(q, p)];
  for (const i of some) {
    const [ax, ay, bx, by] = [A[i]! + p.x, A[i + 1]! + p.y, A[i + 2]! + p.x, A[i + 3]! + p.y];
    const [x0, x1, y0, y1] = [Math.min(ax, bx) - most, Math.max(ax, bx) + most, Math.min(ay, by) - most, Math.max(ay, by) + most];
    for (const k of others) {
      const [cx, cy, dx, dy] = [B[k]! + q.x, B[k + 1]! + q.y, B[k + 2]! + q.x, B[k + 3]! + q.y];
      if ((cx < x0 && dx < x0) || (cx > x1 && dx > x1) || (cy < y0 && dy < y0) || (cy > y1 && dy > y1)) continue;
      const side = (px: number, py: number, qx: number, qy: number, rx: number, ry: number): number => (qx - px) * (ry - py) - (qy - py) * (rx - px);
      const [s0, s1, s2, s3] = [side(ax, ay, bx, by, cx, cy), side(ax, ay, bx, by, dx, dy), side(cx, cy, dx, dy, ax, ay), side(cx, cy, dx, dy, bx, by)];
      if (((s0 > 0 && s1 < 0) || (s0 < 0 && s1 > 0)) && ((s2 > 0 && s3 < 0) || (s2 < 0 && s3 > 0))) {
        const [l, m] = [SLACK * Math.hypot(bx - ax, by - ay), SLACK * Math.hypot(dx - cx, dy - cy)];
        if (Math.min(Math.abs(s0), Math.abs(s1)) > l && Math.min(Math.abs(s2), Math.abs(s3)) > m) return -1;
        best = 0;
      }
      best = Math.min(best, far2(ax, ay, cx, cy, dx, dy), far2(bx, by, cx, cy, dx, dy), far2(cx, cy, ax, ay, bx, by), far2(dx, dy, ax, ay, bx, by));
    }
  }
  // 변이 만나지 않으면 한쪽이 다른 쪽을 통째로 품었는지
  if (within(B, q.x, q.y, A[0]! + p.x, A[1]! + p.y) || within(A, p.x, p.y, B[0]! + q.x, B[1]! + q.y)) return 0;
  return Math.sqrt(best);
}
/**
 * 놓은 것을 처음부터 다시 잰다. 거리는 꺾은선이 벗어난 만큼을 뺀 것이고, 넣은 값보다 SLACK 넘게 좁은 것만 어긋난 것이다. only를 주면 그 자리와 다른 것들 사이만(옮긴 부품 하나).
 * 일의 양: 원판마다 두른 네모가 가까운 짝의 (변의 수)²
 */
export function faults(ask: Pick<NestAsk, 'parts' | 'sheet' | 'gap' | 'edge'>, sheets: readonly (readonly Seat[])[], only?: { sheet: number; seat: number }, counts?: readonly number[]): Fault[] {
  const out: Fault[] = [];
  const cache = new Map<string, Pose>();
  const poseAt = (s: Seat): Pose => {
    const key = `${s.part} ${s.turn} ${s.flip}`;
    let p = cache.get(key);
    if (!p) cache.set(key, (p = poseOf(ask.parts[s.part]!, s.part, s.turn, s.flip)));
    return p;
  };
  sheets.forEach((l, sheet) => {
    if (only && only.sheet !== sheet) return;
    const put = l.map((s): Put => ({ p: poseAt(s), x: s.x, y: s.y }));
    put.forEach((a, i) => {
      if (!only || only.seat === i) {
        const dev = a.p.turn % 90 ? a.p.dev : 0;
        const d = Math.min(a.x, a.y, ask.sheet[0] - a.x - a.p.w, ask.sheet[1] - a.y - a.p.h) - dev;
        if (d < ask.edge - SLACK) out.push({ sheet, why: 'edge', a: i, d });
      }
      for (let k = i + 1; k < put.length; k++) {
        if (only && only.seat !== i && only.seat !== k) continue;
        const b = put[k]!;
        const dev = a.p.dev + b.p.dev;
        const d = apart(a, b, ask.gap + dev + 1);
        // 사이를 0으로 넣었으면 변이 스치는 것은 겹친 것이 아니다
        if (d < 0 || d - dev < ask.gap - SLACK || (d === 0 && overlaps(a, b))) out.push({ sheet, why: 'near', a: i, b: k, d: Math.max(0, d - dev) });
      }
    });
  });
  if (counts) {
    const got = counts.map(() => 0);
    for (const l of sheets) for (const s of l) got[s.part]!++;
    counts.forEach((n, a) => {
      if (got[a] !== n) out.push({ sheet: -1, why: 'count', a, d: got[a]! });
    });
  }
  return out;
}
/** 맞닿은 두 부품이 SLACK보다 깊이 겹치는지: 변마다 가운데에서 안쪽으로 SLACK만큼 든 점이 저쪽의 속인지 */
function overlaps(p: Put, q: Put): boolean {
  return ([[p, q], [q, p]] as const).some(([a, b]) => {
    const { E } = a.p;
    for (let k = 0; k < E.length; k += 4) {
      const [x, y] = [E[k + 2]! - E[k]!, E[k + 3]! - E[k + 1]!];
      const l = Math.hypot(x, y);
      if (!(l > 4 * SLACK)) continue;
      for (const t of [0.02, 0.5, 0.98]) if (within(b.p.E, b.x, b.y, E[k]! + a.x + x * t - (y / l) * SLACK, E[k + 1]! + a.y + y * t + (x / l) * SLACK)) return true;
    }
    return false;
  });
}
