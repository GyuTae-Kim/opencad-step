/**
 * 전개도 종이의 치수(589차 — 순수, DOM 없음. 전개도 조각): 전체 크기와, 굽히는 사람이 자로 재는 굽힘선의 자리.
 *
 * - 가로 · 세로로 놓인 굽힘선은 그림의 아래 · 왼쪽에 이어진 치수 한 줄로 적는다. 눈금은 판의 양 끝, 굽힘선, 그 굽힘선에서 가장 가까운 나란한 바깥 변(판의 끝과 다를 때)이다
 * - 눈금의 자리는 가까운 쪽 끝에서 잰 값을 반올림한다. 그래서 치수의 합이 전체 치수와 꼭 같고, 양쪽 날개는 제 값 그대로이며, 반올림하고 남은 것은 판의 가운데를 지나는 칸에 든다
 * - 칸이 글보다 좁으면 글을 한 줄 밑으로 내려 지시선으로 잇는다. 한 줄에 늘어놓을 수 없으면 글을 세운다
 * - 비스듬한 굽힘선은 나란한 변(사이에 나란한 굽힘선이 있으면 그 선)까지를 그 자리에 적는다. 나란한 변이 없거나 글을 놓을 자리가 없으면 적지 않고 그 수를 돌려준다
 */
import type { P2 } from './outline';
import { type Page, textWide } from './pdf';
import { PLAIN } from './projectpdf';
import { along, type FlatBend, type FlatSheet } from './sheetflat';

/** 길이 → 적는 자리까지 반올림해 정수로, 그 정수 → 글 */
export interface Digits {
  whole(v: number): number;
  text(n: number): string;
}
/** 이어진 치수 한 줄: 눈금의 자리(0 ~ 전체)와 거기서 보조선이 시작하는 자리(다른 축), 눈금 사이마다의 글 */
export interface Chain {
  at: number[];
  from: number[];
  text: string[];
}
/** 비스듬한 굽힘선의 치수: 굽힘선 위에서 치수선을 세울 수 있는 구간과, 거기서 잰 데까지 */
export interface Slant {
  a: P2;
  b: P2;
  to: P2;
  text: string;
}
export interface BendDims {
  /** 가로로 잰 것(세로 굽힘선)과 세로로 잰 것 */
  chains: [Chain | null, Chain | null];
  slants: Slant[];
  /** 비스듬한 치수가 비켜 갈 고리들(그런 치수가 있을 때만) */
  rims: Rim[];
  /** 나란한 변이 없는 비스듬한 굽힘선의 수 */
  bare: number;
}
/** 꺾은선으로 편 고리와 그 상자 [왼쪽, 아래, 오른쪽, 위] */
export interface Rim {
  box: number[];
  pts: P2[];
}

const minus = (a: P2, b: P2): P2 => [a[0] - b[0], a[1] - b[1]];
const dot = (a: P2, b: P2): number => a[0] * b[0] + a[1] * b[1];
const step = (a: P2, d: P2, s: number): P2 => [a[0] + d[0] * s, a[1] + d[1] * s];

/** 굽힘선과 나란한 선 하나: 굽힘선에서 떨어진 거리(부호)와, 굽힘선 위에서 마주 보는 구간 */
interface Beside {
  off: number;
  lo: number;
  hi: number;
  a: P2;
  b: P2;
}
/** 줄의 폭만큼 굽힘선과 마주 보는, 나란한 선들. 마주 보는 데가 굽힘선의 20분의 1이 안 되면 자를 댈 변이 아니다 */
function besides(b: FlatBend, lines: readonly (readonly [P2, P2])[], near: number): Beside[] {
  const l = Math.hypot(...minus(b.b, b.a));
  const d: P2 = [(b.b[0] - b.a[0]) / l, (b.b[1] - b.a[1]) / l];
  return lines.flatMap(([p, q]): Beside[] => {
    const [u, v] = [minus(p, b.a), minus(q, b.a)];
    const [m, n] = [d[0] * u[1] - d[1] * u[0], d[0] * v[1] - d[1] * v[0]];
    const [s, t] = [dot(u, d), dot(v, d)];
    const [lo, hi] = [Math.max(0, Math.min(s, t)), Math.min(l, Math.max(s, t))];
    return Math.abs(m - n) > Math.max(near, Math.abs(s - t) * 1e-6) || hi - lo < l / 20 ? [] : [{ off: (m + n) / 2, lo, hi, a: p, b: q }];
  });
}
/** 자를 댈 변: 양쪽에서 마주 보는 가장 바깥 변 가운데 가까운 쪽 */
function gauge(b: FlatBend, edges: readonly (readonly [P2, P2])[], near: number): Beside | null {
  let [plus, less]: [Beside | null, Beside | null] = [null, null];
  for (const x of besides(b, edges, near)) {
    if (x.off > near && x.off > (plus?.off ?? 0)) plus = x;
    if (x.off < -near && x.off < (less?.off ?? 0)) less = x;
  }
  return plus && less ? (plus.off <= -less.off * (1 + 1e-9) ? plus : less) : (plus ?? less);
}

/** 치수로 적을 것. slack은 같은 자리로 볼 거리. 일의 양은 굽힘선 × 바깥 윤곽의 곧은 토막 */
export function bendDims(flat: FlatSheet, slack: number, { whole, text }: Digits): BendDims {
  const near = 4 * slack;
  const edges = flat.loops[0]!.segs.flatMap((s): [P2, P2][] => (s.kind === 'line' ? [[s.a, s.b]] : []));
  const lean = (b: FlatBend, k: 0 | 1): boolean => Math.abs(b.a[k] - b.b[k]) <= Math.max(near, Math.abs(b.a[1 - k]! - b.b[1 - k]!) * 1e-6);
  const chain = (k: 0 | 1): Chain | null => {
    const own = flat.bends.filter((b) => lean(b, k));
    const total = flat.size[k];
    const seats = own.flatMap((b): [number, number][] => {
      const g = gauge(b, edges, near);
      return [b, ...(g ? [g] : [])].map(({ a, b: c }) => [(a[k] + c[k]) / 2, Math.min(a[1 - k]!, c[1 - k]!)]);
    });
    seats.sort((p, q) => p[0] - q[0]);
    const all = whole(total);
    const out: Chain = { at: [0], from: [0], text: [] };
    let last = 0;
    for (const [v, from] of seats) {
      const n = out.at.length - 1;
      const now = v <= total / 2 ? whole(v) : Math.max(last, all - whole(total - v));
      if (v - out.at[n]! <= near || now === last) out.from[n] = Math.min(out.from[n]!, from);
      else if (total - v > near && now < all) {
        out.at.push(v);
        out.from.push(from);
        out.text.push(text(now - last));
        last = now;
      }
    }
    if (out.at.length < 2) return null;
    out.at.push(total);
    out.from.push(0);
    out.text.push(text(all - last));
    return out;
  };
  const lines = flat.bends.map((b): [P2, P2] => [b.a, b.b]);
  const slants: Slant[] = [];
  let bare = 0;
  for (const b of flat.bends) {
    if (lean(b, 0) || lean(b, 1)) continue;
    const g = gauge(b, edges, near);
    if (!g) {
      bare++;
      continue;
    }
    // 그 변으로 가는 길에 있는 가장 가까운 나란한 굽힘선
    const side = Math.sign(g.off);
    const to = besides(b, lines, near).reduce((m, x) => (x.off * side > near && x.off * side < m.off * side - near ? x : m), g);
    const n = whole(g.off * side) - whole((g.off - to.off) * side);
    if (!n) continue;
    const l = Math.hypot(...minus(b.b, b.a));
    const d: P2 = [(b.b[0] - b.a[0]) / l, (b.b[1] - b.a[1]) / l];
    const made: Slant = { a: step(b.a, d, to.lo), b: step(b.a, d, to.hi), to: [-d[1] * to.off, d[0] * to.off], text: text(n) };
    // 구멍이나 창으로 갈린 굽힘선은 한 번만
    if (!slants.some((x) => x.text === made.text && dot(x.to, made.to) > 0 && Math.abs(dot(minus(x.a, made.a), [-d[1], d[0]])) <= near)) slants.push(made);
  }
  return { chains: [chain(0), chain(1)], slants, rims: slants.length ? flat.loops.map((l) => rimOf(l.segs.flatMap((x, i) => along(x).slice(i ? 1 : 0)))) : [], bare };
}

export const rimOf = (pts: P2[]): Rim => ({ pts, box: pts.reduce((b, [x, y]) => [Math.min(b[0]!, x), Math.min(b[1]!, y), Math.max(b[2]!, x), Math.max(b[3]!, y)], [Infinity, Infinity, -Infinity, -Infinity]) });

/** 종이 mm. 그림에서 첫 치수선까지, 보조선이 치수선을 넘는 길이, 글과 선의 사이, 화살촉 */
const AWAY = 7;
const PAST = 1.5;
const GAP = 1;
const TIP = 2.5;
/** 이보다 짧은 칸에는 화살촉 대신 점을 찍는다 */
const TIGHT = 6;
/** 지시선이 꺾이는 데와, 내려 적은 글이 시작하는 데 */
const ELBOW = AWAY + GAP + PLAIN + 0.5;
const LOWER = ELBOW + 2.5;

/** 내려 적은 글 하나의 가운데(줄을 따라) */
interface Low {
  i: number;
  at: number;
}
interface Row {
  chain: Chain;
  /** 내려 적은 글과, 세웠는지, 판의 끝을 넘어 나간 길이 */
  low: Low[];
  stood: boolean;
  over: number;
}
/** 종이에 놓은 비스듬한 치수: 화살촉이 닿는 두 자리와 그은 선, 글의 가운데와 누운 각, 화살촉이 밖에서 가리키는지 */
interface Leaned {
  p: P2;
  q: P2;
  line: [P2, P2];
  mid: P2;
  turn: number;
  text: string;
  out: boolean;
}
/** 글이 차지하는 네모: 가운데, 글을 따라간 방향, 반 너비 · 반 높이 */
export interface Box {
  c: P2;
  d: P2;
  u: number;
  v: number;
}
export interface DimPlan {
  rows: [Row | null, Row | null];
  slants: Leaned[];
  /** 적지 못한 비스듬한 굽힘선의 수 */
  lost: number;
  /** 전체 치수선까지의 거리: 아래(가로 치수) · 왼쪽(세로 치수) */
  far: [number, number];
  /** 그림의 왼쪽 · 아래 · 오른쪽 · 위에 드는 자리 */
  pad: [number, number, number, number];
}

/** 치수 글은 숫자와 단위뿐이라 뷰어가 가진 글꼴로 적는다 */
const wide = (s: string): number => textWide(s) * PLAIN;

/** 한 줄의 글을 놓는다: 칸에 들면 칸의 가운데, 아니면 밑의 줄에 차례대로 겹치지 않게 */
function rowOf(chain: Chain, k: number): Row {
  const L = chain.at.at(-1)! * k;
  const thin = chain.text.flatMap((s, i) => (wide(s) + 1 > (chain.at[i + 1]! - chain.at[i]!) * k ? [i] : []));
  const lay = (size: (i: number) => number): Row => {
    // 자리를 앞 글들의 너비만큼 빼면 「차례가 뒤집히지 않게」만 남는다. 뒤집힌 이웃은 묶어 평균한 자리에 — 제자리에서 옮긴 거리가 가장 작다
    const sizes = thin.map(size);
    let sum = 0;
    const before = sizes.map((w) => (sum += w + 1) - w - 1);
    const heap: { y: number; n: number }[] = [];
    thin.forEach((i, j) => {
      let now = { y: ((chain.at[i]! + chain.at[i + 1]!) / 2) * k - sizes[j]! / 2 - before[j]!, n: 1 };
      while (heap.length && heap.at(-1)!.y > now.y) {
        const p = heap.pop()!;
        now = { y: (p.y * p.n + now.y * now.n) / (p.n + now.n), n: p.n + now.n };
      }
      heap.push(now);
    });
    const most = Math.max(1, L - 1 - (sum - 1));
    const y = heap.flatMap((h) => Array.from({ length: h.n }, () => Math.min(most, Math.max(1, h.y))));
    return { chain, low: thin.map((i, j) => ({ i, at: y[j]! + before[j]! + sizes[j]! / 2 })), stood: false, over: Math.max(0, sum - 1 + 2 - L) };
  };
  const flat = lay((i) => wide(chain.text[i]!));
  return flat.over ? { ...lay(() => PLAIN), stood: true } : flat;
}
const deepOf = (r: Row): number => (r.low.length ? LOWER + (r.stood ? r.low.reduce((m, x) => Math.max(m, wide(r.chain.text[x.i]!)), 0) : PLAIN) : AWAY + GAP + PLAIN);

/** 축척 k(종이 mm ÷ 도면의 길이)에서 놓을 자리. busy는 굽힘 번호의 네모들, leads는 번호의 지시선들(그림의 왼쪽 아래가 원점인 종이 mm) */
export function planDims(dims: BendDims, flat: FlatSheet, k: number, busy: readonly Box[], leads: readonly [P2, P2][] = []): DimPlan {
  const rows = dims.chains.map((c) => c && rowOf(c, k)) as DimPlan['rows'];
  const far = rows.map((r) => (r ? deepOf(r) + 3 : AWAY)) as DimPlan['far'];
  const [w, h] = flat.size.map((v) => v * k) as P2;
  const slants: Leaned[] = [];
  let lost = dims.bare;
  if (dims.slants.length) {
    const small = (p: P2): P2 => [p[0] * k, p[1] * k];
    const walls: [P2, P2][] = [
      ...leads,
      ...flat.bends.map((b): [P2, P2] => [small(b.a), small(b.b)]),
      ...rows.flatMap((r, up) => (r ? r.chain.at.map((v, i): [P2, P2] => (up ? [[0, v * k], [r.chain.from[i]! * k, v * k]] : [[v * k, 0], [v * k, r.chain.from[i]! * k]])) : [])),
    ];
    const taken = busy.slice();
    for (const s of dims.slants) {
      // 글이 갈 수 있는 데까지의 고리만: 구멍이 많아도 치수마다 그 곁의 것만 편다
      const long = wide(s.text);
      const reach = rimOf([s.a, s.b, step(s.a, s.to, 1), step(s.b, s.to, 1)]).box.map((v, i) => v + ((i < 2 ? -1 : 1) * (long + 8)) / k);
      const round = dims.rims.filter(({ box }) => box[0]! < reach[2]! && box[2]! > reach[0]! && box[1]! < reach[3]! && box[3]! > reach[1]!).flatMap(({ pts }) => pairs(pts.map(small)));
      const got = lean(s, small, long, [...walls, ...round], taken, [w, h]);
      if (!got) lost++;
      else {
        slants.push(got);
        taken.push(boxOf(got, long));
        walls.push(got.line);
      }
    }
  }
  // 번호는 오른쪽과 위로만 판 밖에 나간다
  const past = [0, 1].map((i) => busy.reduce((m, b) => Math.max(m, b.c[i]! + (i ? b.v : b.u) - [w, h][i]!), 0)) as P2;
  return { rows, slants, lost, far, pad: [far[1] + PAST + 0.5 + PLAIN, far[0] + PAST + 0.5 + PLAIN, Math.max(4, rows[0]?.over ?? 0, past[0]), Math.max(4, rows[1]?.over ?? 0, past[1])] };
}
export const pairs = (l: readonly P2[]): [P2, P2][] => l.slice(1).map((p, i) => [l[i]!, p]);
const boxOf = (s: Pick<Leaned, 'mid' | 'turn'>, long: number): Box => ({ c: s.mid, d: [Math.cos(s.turn), Math.sin(s.turn)], u: long / 2 + 0.4, v: PLAIN / 2 + 0.4 });
const cornersOf = ({ c, d, u, v }: Box): P2[] => [[-u, -v], [u, -v], [u, v], [-u, v]].map(([x, y]) => [c[0] + d[0] * x! - d[1] * y!, c[1] + d[1] * x! + d[0] * y!]);

/** 선분이 네모 안을 지나는 구간(선분을 따라 0 ~ 1). 지나지 않으면 null */
export function within([p, q]: readonly [P2, P2], { c, d, u, v }: Box): P2 | null {
  const [a, b] = [minus(p, c), minus(q, c)];
  let [lo, hi] = [0, 1];
  for (const [s, t, r] of [[dot(a, d), dot(b, d), u], [d[0] * a[1] - d[1] * a[0], d[0] * b[1] - d[1] * b[0], v]] as const) {
    if (Math.abs(t - s) < 1e-12) {
      if (Math.abs(s) >= r) return null;
      continue;
    }
    const [x, y] = [(-r - s) / (t - s), (r - s) / (t - s)];
    lo = Math.max(lo, Math.min(x, y));
    hi = Math.min(hi, Math.max(x, y));
  }
  return hi > lo ? [lo, hi] : null;
}

/** 비스듬한 치수 하나의 자리: 굽힘선을 따라 옮겨 보며, 글이 윤곽 · 굽힘선 · 번호 · 다른 글에 닿지 않는 첫 자리 */
function lean(s: Slant, small: (p: P2) => P2, long: number, walls: readonly (readonly [P2, P2])[], taken: readonly Box[], [w, h]: P2): Leaned | null {
  const [a, b, to] = [small(s.a), small(s.b), small(s.to)];
  const l = Math.hypot(...to);
  const d: P2 = [to[0] / l, to[1] / l];
  // 글은 아래나 오른쪽에서 읽힌다
  const flip = d[0] < -1e-9 || (Math.abs(d[0]) <= 1e-9 && d[1] < 0) ? -1 : 1;
  const turn = Math.atan2(d[1] * flip, d[0] * flip);
  const up: P2 = [-Math.sin(turn), Math.cos(turn)];
  const free = (x: Leaned): boolean => {
    const box = boxOf(x, long);
    if (cornersOf(box).some(([x0, y0]) => x0 < -4 || y0 < -4 || x0 > w + 4 || y0 > h + 4)) return false;
    const ring = cornersOf(box);
    return !walls.some((v) => within(v, box)) && !taken.some((o) => within(x.line, o) || within([o.c, o.c], box) || ring.some((c, i) => within([c, ring[(i + 1) % 4]!], o)));
  };
  const out = l < TIGHT;
  for (const t of [0.25, 0.75, 0.12, 0.88, 0.37, 0.63, 0.5]) {
    const p: P2 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    const q = step(p, d, l);
    // 밖에서 가리키는 화살촉은 글이 없는 쪽에도 짧은 선을 단다
    const stub = out ? TIP + GAP : 0;
    const past = stub + 1 + long / 2;
    const base = { p, q, turn, text: s.text, out };
    const tries: Leaned[] = [];
    if (l >= long + 1) for (const side of [1, -1]) tries.push({ ...base, line: [step(p, d, -stub), step(q, d, stub)], mid: step(step(p, d, l / 2), up, side * (PLAIN / 2 + GAP)) });
    tries.push({ ...base, line: [step(p, d, -stub), step(q, d, stub + 0.5)], mid: step(q, d, past) }, { ...base, line: [step(q, d, stub), step(p, d, -stub - 0.5)], mid: step(p, d, -past) });
    const got = tries.find(free);
    if (got) return got;
  }
  return null;
}

/** 치수를 지금의 펜으로 그린다. o는 그림의 왼쪽 아래(종이), total은 전체 치수의 글(가로 · 세로) */
export function drawDims(page: Page, plan: DimPlan, flat: FlatSheet, k: number, o: P2, total: readonly [string, string], busy: readonly Box[]): void {
  const put = (p: P2): P2 => [o[0] + p[0], o[1] + p[1]];
  const line = (a: P2, b: P2): void => page.line(put(a), put(b));
  const word = (text: string, mid: P2, up: boolean): void => page.text(text, mid, PLAIN, { mid: true, up });
  plan.rows.forEach((r, k0) => {
    const upright = k0 === 1;
    /** 줄을 따라 u, 그림 밖으로 d만큼 나간 자리 */
    const at = (u: number, d: number): P2 => (upright ? [-d, u] : [u, -d]);
    const L = flat.size[k0]! * k;
    const far = plan.far[k0]!;
    if (r) {
      const seats = r.chain.at.map((v) => v * k);
      // 보조선은 굽힘 번호를 비켜 끊는다. 두 끝은 전체 치수의 보조선과 하나다
      seats.slice(1, -1).forEach((u, i) => {
        const from = r.chain.from[i + 1]! * k;
        const [p, q] = [at(u, -from + GAP), at(u, AWAY + PAST)];
        const on = (t: number): P2 => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
        const cut = busy.map((b) => within([p, q], b)).filter((x) => x !== null);
        let done = 0;
        for (const [lo, hi] of [...cut, [1, 1]].sort((x, y) => x[0]! - y[0]!) as P2[]) {
          if (lo > done) line(on(done), on(lo));
          done = Math.max(done, hi);
        }
      });
      line(at(0, AWAY), at(L, AWAY));
      const dots = new Set<number>();
      seats.slice(1).forEach((v, i) => {
        const u = seats[i]!;
        if (v - u > TIGHT) page.fill([tip(put(at(u, AWAY)), upright ? [0, 1] : [1, 0]), tip(put(at(v, AWAY)), upright ? [0, -1] : [-1, 0])]);
        else dots.add(u).add(v);
        if (!r.low.some((x) => x.i === i)) word(r.chain.text[i]!, put(at((u + v) / 2, AWAY + GAP + PLAIN / 2)), upright);
      });
      for (const u of dots) page.fill([Array.from({ length: 12 }, (_, i): P2 => step(put(at(u, AWAY)), [Math.cos((i * Math.PI) / 6), Math.sin((i * Math.PI) / 6)], 0.45))]);
      for (const x of r.low) {
        const c = (seats[x.i]! + seats[x.i + 1]!) / 2;
        line(at(c, AWAY), at(c, ELBOW));
        line(at(c, ELBOW), at(x.at, LOWER - 0.5));
        word(r.chain.text[x.i]!, put(at(x.at, LOWER + (r.stood ? wide(r.chain.text[x.i]!) : PLAIN) / 2)), upright !== r.stood);
      }
    }
    for (const u of [0, L]) {
      // 내려 적은 글이 판의 끝을 넘어 나갔으면 그 줄에서 보조선을 끊는다
      if (r?.over) line(at(u, GAP), at(u, AWAY + PAST));
      line(at(u, r?.over ? far - PAST : GAP), at(u, far + PAST));
    }
    line(at(0, far), at(L, far));
    if (L > TIGHT) page.fill([tip(put(at(0, far)), upright ? [0, 1] : [1, 0]), tip(put(at(L, far)), upright ? [0, -1] : [-1, 0])]);
    // 판보다 넓은 글은 보조선 밑에
    word(total[k0]!, put(at(L / 2, far + (L < wide(total[k0]!) + 1 ? PAST + 0.5 : GAP) + PLAIN / 2)), upright);
  });
  for (const s of plan.slants) {
    const l = Math.hypot(...minus(s.q, s.p));
    const d: P2 = [(s.q[0] - s.p[0]) / l, (s.q[1] - s.p[1]) / l];
    line(...s.line);
    page.fill([tip(put(s.p), s.out ? [-d[0], -d[1]] : d), tip(put(s.q), s.out ? d : [-d[0], -d[1]])]);
    page.text(s.text, put(s.mid), PLAIN, { mid: true, turn: s.turn });
  }
}
/** 화살촉: 끝점과, 몸이 놓이는 쪽 */
export const tip = (c: P2, d: P2): P2[] => [c, [c[0] + d[0] * TIP - d[1] * 0.42, c[1] + d[1] * TIP + d[0] * 0.42], [c[0] + d[0] * TIP + d[1] * 0.42, c[1] + d[1] * TIP - d[0] * 0.42]];
