/**
 * 고른 간격으로 늘어선 줄과 격자 찾기(572차 — 순수, DOM 없음. pitch.ts가 부른다): 한 평면 위의 같은 구멍(핀)들의 자리만 보고 한 줄 · 네모 격자 · 엇갈린 줄을 가린다. 규칙의 표는 README의 572차 문단
 *
 * - 한 줄: 같은 간격으로 넷부터(하나씩 빈 자리는 건너고, 둘이 이어서 비면 끊는다). 셋이 빈틈없이 이어진 데가 있어야 한다. 셋은 같은 구멍이 그 셋뿐일 때만 — 여럿 가운데 셋은 우연히도 고르게 놓인다
 * - 격자: 줄과 나란한 줄이 직각으로 옆에 있으면(둘 이상 나란해야) 네 이웃을 따라 번진 뒤 두른 네모를 본다. 가로 세로 어느 줄도 절반 넘게 차고 이어서 둘이 비지 않았으며, 모두 2/3 이상 찼으면 하나의 격자다.
 *   가장자리에 덧붙은 구멍 하나는 떼고 본다. 네모가 아니면(둥글게 · 세모로 자른 판) 나란한 줄들로, 반 칸씩 비켜난 것은 엇갈린 줄들로 말한다 — 하나만 든 줄은 맨 앞과 맨 뒤에만(직각으로 만난 두 줄은 줄 둘이다).
 *   하나 걸러 놓인 줄이 섞였으면 간격이 다른 두 줄이라 격자가 아니다. 넷이 직사각형인 것은 같은 구멍이 그 넷뿐일 때만
 * - 빈 자리 · 벗어난 것: 피치원과 같은 말 — 맞는 것이 다섯부터이고 자리의 2/3 이상일 때만. 다른 규격의 구멍이 자리에 꼭 맞게 놓였으면 맞는 것은 넷부터다. 벗어난 것은 하나까지이고 나머지 자리는 다 차 있어야 한다
 * - 사이에 같은 구멍이 둘 이상 더 있으면 줄도 격자도 아니다(하나 걸러 고른 것). 격자의 구멍 절반이 간격보다 가까운 이웃을 두어도 아니다(네모난 테두리를 빗겨 골라 이은 것). 많은 구멍을 말하는 것부터 고르고, 절반 넘게 이미 말한 구멍이면 버린다 — 네모난 테두리의 귀는 두 줄에 함께 든다
 * - 허용 값: 고르게 맞춘(최소 제곱) 자리에서 구멍 지름의 100분의 1 안
 *
 * 셈: 같은 규격 구멍이 n개일 때 ALL개까지는 두 구멍의 짝을 모두 보고(n²), 넘으면 가까운 여덟, 거기서 말하지 못한 구멍만 가까운 예순넷을 본다. 찾은 줄마다 모든 구멍을 한 번씩 훑으므로
 * 격자로 뚫은 판에서는 (줄 수) × n ≒ n의 1.5제곱이다
 */
export type P2 = [number, number];
/** grid 네모 격자, rows 나란한 줄들(네모가 아닌 격자), stagger 엇갈린 줄들, row 한 줄 */
export type LatticeShape = 'grid' | 'rows' | 'stagger' | 'row';
/** 한 직선 위에 이어진 것들: 고르게 맞춘 두 끝과 간격, 거기 놓인 번호(차례대로) */
export interface Strand {
  from: P2;
  to: P2;
  step: number;
  on: number[];
}
export interface Lattice {
  shape: LatticeShape;
  /** 줄 수(격자는 적은 쪽)와 한 줄의 자리 수(줄마다 다르면 0) */
  rows: number;
  cols: number;
  /** 줄을 따라 잰 간격과 줄 사이의 간격(한 줄이면 0) */
  a: number;
  b: number;
  /** 놓인 것들의 번호. 벗어난 것이 있으면 맨 뒤 */
  on: number[];
  off: boolean;
  /** 비어 있는 자리와, 규격이 다른 구멍이 놓인 자리의 수 */
  gaps: number;
  other: number;
  strands: Strand[];
}
/** 이보다 많으면 가까운 이웃만 잇는다 */
const ALL = 240;

const minus = (p: P2, q: P2): P2 => [p[0] - q[0], p[1] - q[1]];
const plus = (p: P2, q: P2, t = 1): P2 => [p[0] + q[0] * t, p[1] + q[1] * t];
const dot = (p: P2, q: P2): number => p[0] * q[0] + p[1] * q[1];
const len = (p: P2): number => Math.hypot(p[0], p[1]);
type Box = [number, number, number, number];
const NONE: Box = [Infinity, -Infinity, Infinity, -Infinity];
const widen = (b: Box, x: number, y: number): Box => [Math.min(b[0], x), Math.max(b[1], x), Math.min(b[2], y), Math.max(b[3], y)];

/** 점마다(of를 주면 그것만) 가까운 것 many개를 가까운 차례로: 넓은 쪽으로 차례를 세워 양쪽으로 훑는다 */
export function nearest(P: readonly P2[], many: number, see: (i: number, near: readonly { j: number; l: number }[]) => void, of?: readonly number[]): void {
  const n = P.length;
  const [x0, x1, y0, y1] = P.reduce((b, [x, y]) => widen(b, x, y), NONE);
  const k = x1 - x0 >= y1 - y0 ? 0 : 1;
  const order = P.map((_, i) => i).sort((a, b) => P[a]![k] - P[b]![k]);
  const seat = new Int32Array(n);
  order.forEach((i, at) => (seat[i] = at));
  for (const i of of ?? order) {
    const near: { j: number; l: number }[] = [];
    const look = (j: number): boolean => {
      if (near.length === many && Math.abs(P[j]![k] - P[i]![k]) > near[many - 1]!.l) return false;
      const l = len(minus(P[j]!, P[i]!));
      let s = near.length;
      for (; s > 0 && near[s - 1]!.l > l; s--);
      if (s < many) near.splice(s, 0, { j, l });
      if (near.length > many) near.pop();
      return true;
    };
    for (let s = seat[i]! - 1; s >= 0 && look(order[s]!); s--);
    for (let s = seat[i]! + 1; s < n && look(order[s]!); s++);
    see(i, near);
  }
}

/** 자리 하나: 줄을 따라 잰 반 칸의 수 x, 줄 번호 y, 거기 놓인 것 i(비었으면 -1) */
interface Seat {
  x: number;
  y: number;
  i: number;
}
/** 고르게 맞춘 자리의 식: o + w · x/2 + h · y */
interface Fit {
  o: P2;
  w: P2;
  h: P2;
}
const spotOf = ({ o, w, h }: Fit, { x, y }: Pick<Seat, 'x' | 'y'>): P2 => plus(plus(o, w, x / 2), h, y);
const keyOf = (x: number, y: number): number => (x + 2 ** 25) * 2 ** 26 + y + 2 ** 25;
const boxOf = (list: readonly Seat[]): Box => list.reduce((b, s) => widen(b, s.x, s.y), NONE);
/** 가로줄(y가 같은 것)이나 세로줄(x가 같은 것)로 나눈다 */
function lines(list: readonly Seat[], k: 'x' | 'y'): Seat[][] {
  const by = new Map<number, Seat[]>();
  for (const s of list) {
    const had = by.get(s[k]);
    if (had) had.push(s);
    else by.set(s[k], [s]);
  }
  return [...by.values()];
}

/** 자리들의 최소 제곱. 한 줄이면 h는 0 */
function fitted(P: readonly P2[], seats: readonly Seat[]): Fit {
  const mean = (f: (s: Seat) => number): number => seats.reduce((v, s) => v + f(s), 0) / seats.length;
  const [mx, my] = [mean((s) => s.x / 2), mean((s) => s.y)];
  const c: P2 = [mean((s) => P[s.i]![0]), mean((s) => P[s.i]![1])];
  let [xx, xy, yy] = [0, 0, 0];
  let [px, py]: [P2, P2] = [[0, 0], [0, 0]];
  for (const { x, y, i } of seats) {
    const [u, v, p] = [x / 2 - mx, y - my, minus(P[i]!, c)];
    [xx, xy, yy] = [xx + u * u, xy + u * v, yy + v * v];
    [px, py] = [plus(px, p, u), plus(py, p, v)];
  }
  const det = xx * yy - xy * xy;
  const mix = (p: P2, s: number, q: P2, t: number): P2 => [p[0] * s + q[0] * t, p[1] * s + q[1] * t];
  const w = yy > 0 ? mix(px, yy / det, py, -xy / det) : mix(px, 1 / xx, py, 0);
  const h: P2 = yy > 0 ? mix(py, xx / det, px, -xy / det) : [0, 0];
  return { o: plus(plus(c, w, -mx), h, -my), w, h };
}

/**
 * 고른 줄과 격자들. P는 한 평면 위의 같은 것들의 자리, d는 그 지름, tol은 피치원과 같은 허용 값(지름의 200분의 1), said는 이미 말한 것(피치원 위의 구멍),
 * others는 규격이 다른 구멍들(빈 자리에 놓였는지 본다)
 */
export function latticesOf(P: readonly P2[], d: number, tol: number, said: ReadonlySet<number>, others: readonly { p: P2; d: number }[]): Lattice[] {
  const n = P.length;
  if (n < 3 || said.size > n - 2) return [];
  const cell = d / 4;
  const spot = (v: number): number => Math.floor(v / cell);
  /** 자리를 칸에 담고, p에서 r 안의 것마다 보여 주는 함수를 돌려준다 */
  const board = (list: readonly P2[]): ((p: P2, r: number, see: (i: number, l: number) => void) => void) => {
    const table = new Map<number, number[]>();
    list.forEach(([x, y], i) => {
      const key = keyOf(spot(x), spot(y));
      const had = table.get(key);
      if (had) had.push(i);
      else table.set(key, [i]);
    });
    return (p, r, see) => {
      for (let x = spot(p[0] - r); x <= spot(p[0] + r); x++)
        for (let y = spot(p[1] - r); y <= spot(p[1] + r); y++)
          for (const i of table.get(keyOf(x, y)) ?? []) {
            const l = len(minus(list[i]!, p));
            if (l <= r) see(i, l);
          }
    };
  };
  const around = board(P);
  const strange = board(others.map((x) => x.p));
  /** 규격이 다른 구멍이 자리에 꼭 맞게 놓였는지 */
  const fits = (p: P2): boolean => {
    let yes = false;
    strange(p, 2 * tol, () => (yes = true));
    return yes;
  };
  const find = (p: P2, r = 6 * tol): number | undefined => {
    let got: number | undefined;
    let best = Infinity;
    around(p, r, (i, l) => l < best && ([got, best] = [i, l]));
    return got;
  };

  /** 구멍마다 가장 가까운 이웃까지의 거리 */
  const close = new Float64Array(n);
  nearest(P, 1, (i, [x]) => (close[i] = x!.l));

  /** 자리에서 벗어난 것 하나까지는 빼고 맞춘다. 둘부터는 맨 처음 벗어난 것의 차례 */
  const settle = (seats: readonly Seat[]): { fit: Fit; seats: readonly Seat[] } | number => {
    let left = seats;
    let first = -1;
    for (let k = 0; k < 2 && left.length > 2; k++) {
      const fit = fitted(P, left);
      let [worst, far] = [-1, 2 * tol];
      left.forEach((s, at) => {
        const l = len(minus(P[s.i]!, spotOf(fit, s)));
        if (l > far) [worst, far] = [at, l];
      });
      if (worst < 0) return { fit, seats: left };
      if (!k) first = worst;
      left = left.filter((_, at) => at !== worst);
    }
    return first;
  };
  /** 빈 자리(empty)와, 자리가 아닌 데에 놓인 같은 것(stray)을 규칙에 대어 본다. 줄 · 격자가 아니면 null */
  const judge = (fit: Fit, seats: readonly Seat[], empty: readonly Seat[], stray: ReadonlySet<number>): Pick<Lattice, 'on' | 'off' | 'gaps' | 'other'> | null => {
    const count = seats.length;
    const [lost] = stray;
    if (stray.size > 1 || (empty.length && count * 3 < (count + empty.length) * 2)) return null;
    const spots = empty.map((s) => spotOf(fit, s));
    const kinds = spots.map((p) => others.some((x) => len(minus(x.p, p)) < x.d / 2));
    const own = kinds.filter((k) => k).length;
    if (count < 5 && (lost !== undefined || (empty.length ? count < 4 || !spots.some(fits) : count < 4 && n > 3))) return null;
    // 벗어난 것이 빈 자리 곁(반 칸이 못 되게 비켜난 것)이면 그 자리의 것이다(피치원과 같다)
    const its = (k: number): boolean => {
      const r = minus(P[lost!]!, spots[k]!);
      return !kinds[k] && [fit.w, fit.h].every((v) => Math.abs(dot(r, v)) <= 0.49 * dot(v, v));
    };
    const beside = lost !== undefined && spots.some((_, k) => its(k));
    if (lost !== undefined && empty.length > Number(beside)) return null;
    return { on: [...seats.map((s) => s.i), ...stray], off: lost !== undefined, gaps: empty.length - own - Number(beside), other: own };
  };
  /** 자리가 아닌 데에 놓인 같은 것: within이 참인 데와, 빈 자리의 곁(지름 안. 격자면 반 칸 안까지 — 귀의 구멍이 바깥으로 벗어난 것) */
  const strays = (fit: Fit, seats: readonly Seat[], empty: readonly Seat[], within: (x: number, y: number) => boolean): Set<number> => {
    const mine = new Set(seats.map((s) => s.i));
    const out = new Set<number>();
    const [ww, hh] = [dot(fit.w, fit.w), dot(fit.h, fit.h)];
    P.forEach((p, i) => {
      const r = minus(p, fit.o);
      if (!mine.has(i) && within((2 * dot(r, fit.w)) / ww, hh ? dot(r, fit.h) / hh : (r[0] * fit.w[1] - r[1] * fit.w[0]) / Math.sqrt(ww))) out.add(i);
    });
    for (const s of empty) {
      const o = spotOf(fit, s);
      around(o, hh ? Math.max(d, Math.sqrt(ww + hh) / 2) : d, (i, l) => {
        const r = minus(P[i]!, o);
        if (!mine.has(i) && (l <= d || (Math.abs(dot(r, fit.w)) <= 0.49 * ww && Math.abs(dot(r, fit.h)) <= 0.49 * hh))) out.add(i);
      });
    }
    return out;
  };
  /** 줄에서 하나만 걸러 놓인 줄이 있는지: 셋 이상이거나 그 간격으로 줄 밖까지 이어지면 간격이 다른 줄이다 */
  const skips = (fit: Fit, list: readonly (readonly Seat[])[], k: 'x' | 'y'): boolean => {
    const cell = k === 'x' ? 2 : 1;
    return list.some((l) => {
      if (l.length < 2 || l.some((s, at) => at && s[k] - l[at - 1]![k] !== 2 * cell)) return false;
      const beyond = (s: Seat, to: number): boolean => find(spotOf(fit, { ...s, [k]: s[k] + to * cell })) !== undefined;
      return l.length > 2 || beyond(l[0]!, -2) || beyond(l[1]!, 2);
    });
  };
  /** 한 직선 위의 것들을 이은 가닥. 둘이 이어서 비면 끊는다 */
  const strand = (fit: Fit, list: readonly Seat[], k: 'x' | 'y'): Strand[] => {
    const cell = k === 'x' ? 2 : 1;
    const runs: Seat[][] = [];
    for (const s of list) {
      const last = runs[runs.length - 1];
      if (last && s[k] - last[last.length - 1]![k] < 2.5 * cell) last.push(s);
      else runs.push([s]);
    }
    return runs.flatMap((l) => (l.length > 1 ? [{ from: spotOf(fit, l[0]!), to: spotOf(fit, l[l.length - 1]!), step: len(k === 'x' ? fit.w : fit.h), on: l.map((s) => s.i) }] : []));
  };

  /** 한 줄에서 규칙에 맞는 가장 긴 데들 */
  const row = (all: readonly Seat[]): Lattice[] => {
    if (all.length < 3) return [];
    const got = settle(all);
    if (typeof got === 'number') return [...row(all.slice(0, got)), ...row(all.slice(got + 1))];
    const { fit, seats } = got;
    const a = len(fit.w);
    /** 빈틈없이 이어진 토막들의 [처음, 끝] */
    const runs: [number, number][] = [];
    seats.forEach((s, k) => {
      if (k && s.x - seats[k - 1]!.x === 2) runs[runs.length - 1]![1] = k;
      else runs.push([k, k]);
    });
    const spans = runs.flatMap(([from], k) => runs.slice(k).map(([, to]) => [from, to] as const)).sort(([a, b], [c, e]) => e - c - (b - a));
    const done: (readonly [number, number])[] = [];
    return spans.flatMap(([from, to]): Lattice[] => {
      if (to - from < 2 || done.some(([x, y]) => x <= from && to <= y)) return [];
      const list = seats.slice(from, to + 1);
      const [x0, x1] = [list[0]!.x, list[list.length - 1]!.x];
      const empty = list.flatMap((s, k) => (k && s.x - list[k - 1]!.x > 2 ? [{ x: s.x - 2, y: 0, i: -1 }] : []));
      if (empty.length && list.length * 3 < (list.length + empty.length) * 2) return [];
      const ok = judge(fit, list, empty, strays(fit, list, empty, (x, y) => x > x0 && x < x1 && Math.abs(y) <= d / 2));
      if (!ok) return [];
      done.push([from, to]);
      return [{ shape: 'row', rows: 1, cols: (x1 - x0) / 2 + 1, a, b: 0, ...ok, strands: strand(fit, list, 'x') }];
    });
  };

  /** 줄에서 번진 자리들을 네모 격자나 나란한 줄들로. half면 이웃한 줄이 반 칸 비켜나 있다 */
  const block = (all: readonly Seat[], half: boolean): Lattice | null => {
    const got = all.length > 3 ? settle(all) : 0;
    if (typeof got === 'number') return null;
    const { fit } = got;
    const seats = [...got.seats].sort((p, q) => p.y - q.y || p.x - q.x);
    const [a, b] = [len(fit.w), len(fit.h)];
    const whole = boxOf(seats);
    // 두 방향이 직각인지: 짧은 쪽 끝에서 벌어진 거리로
    const cell = 0.9 * Math.min(a, half ? Math.hypot(a / 2, b) : b);
    if (seats.reduce((k, s) => k + Number(close[s.i]! < cell), 0) * 2 >= seats.length) return null;
    if (!(a > 0 && b > 0) || (Math.abs(dot(fit.w, fit.h)) / (a * b)) * Math.min(((whole[1] - whole[0]) / 2) * a, (whole[3] - whole[2]) * b) > 2 * tol) return null;
    /** 절반 넘게 차지 않은 줄(자리가 둘이면 하나만 있어도 된다) */
    const thin = (count: number, slots: number): boolean => (slots > 2 ? count * 2 <= slots : !count);
    const square = (box: Box): Lattice | null => {
      const [x0, x1, y0, y1] = box;
      const [w, h] = [(x1 - x0) / 2 + 1, y1 - y0 + 1];
      const mine = seats.filter((s) => s.x >= x0 && s.x <= x1 && s.y >= y0 && s.y <= y1);
      // 성긴 네모는 자리를 하나씩 보지 않는다
      if (w < 2 || h < 2 || w * h * 2 > mine.length * 3) return null;
      const [rows, cols] = [lines(mine, 'y'), lines(mine, 'x')];
      if (rows.length < h || cols.length < w || rows.some((l) => thin(l.length, w)) || cols.some((l) => thin(l.length, h))) return null;
      const at = new Set(mine.map((s) => keyOf(s.x, s.y)));
      const empty: Seat[] = [];
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x += 2) if (!at.has(keyOf(x, y))) empty.push({ x, y, i: -1 });
      const bare = new Set(empty.map((s) => keyOf(s.x, s.y)));
      if (empty.some((s) => (w > 2 && bare.has(keyOf(s.x + 2, s.y))) || (h > 2 && bare.has(keyOf(s.x, s.y + 1)))) || (empty.length && (skips(fit, rows, 'x') || skips(fit, cols, 'y')))) return null;
      if (mine.length === 4 && n > 4 && !empty.length) return null;
      const [ex, ey] = [d / a, d / 2 / b];
      const ok = judge(fit, mine, empty, strays(fit, mine, empty, (x, y) => x > x0 - ex && x < x1 + ex && y > y0 - ey && y < y1 + ey));
      if (!ok) return null;
      const flip = h > w || (h === w && b > a + tol);
      return { shape: 'grid', rows: flip ? w : h, cols: flip ? h : w, a: flip ? b : a, b: flip ? a : b, ...ok, strands: [...rows.flatMap((l) => strand(fit, l, 'x')), ...cols.flatMap((l) => strand(fit, l, 'y'))] };
    };
    let peeled: Lattice | null = null;
    if (!half) {
      const full = square(whole);
      if (full) return full;
      // 절반 넘게 차지 않은 가장자리 줄을 떼어 낸 네모
      let [box, left] = [whole, seats];
      for (let cut = true; cut && left.length > 3; ) {
        const [x0, x1, y0, y1] = box;
        const slack = (k: 'x' | 'y', v: number, slots: number): boolean => thin(left.reduce((m, s) => m + Number(s[k] === v), 0), slots);
        const [w, h] = [(x1 - x0) / 2 + 1, y1 - y0 + 1];
        const next = left.filter((s) => !((s.x === x0 && slack('x', x0, h)) || (s.x === x1 && slack('x', x1, h)) || (s.y === y0 && slack('y', y0, w)) || (s.y === y1 && slack('y', y1, w))));
        cut = next.length < left.length;
        left = next;
        box = boxOf(left);
      }
      if (left.length > 3 && left.length < seats.length) peeled = square(box);
      if (peeled && seats.length - left.length < 2) return peeled;
    }
    // 네모가 아니면 줄마다 이어진 데까지
    const list = lines(seats, 'y');
    if (seats.length < 5 || list.filter((l) => l.length > 1).length < 2 || !list.some((l) => l.length > 2) || list.slice(1, -1).some((l) => l.length < 2)) return peeled;
    const span = new Map(list.map((l) => [l[0]!.y, [l[0]!.x, l[l.length - 1]!.x] as P2]));
    const empty: Seat[] = [];
    const cols = half ? [] : lines(seats, 'x');
    /** 이어서 둘이 비었거나 절반 넘게 차지 않은 줄(테두리만 뚫은 네모의 안쪽 줄) */
    const broken = (k: 'x' | 'y', cell: number) => (l: readonly Seat[]): boolean => thin(l.length, (l[l.length - 1]![k] - l[0]![k]) / cell + 1) || l.some((s, at) => at > 0 && s[k] - l[at - 1]![k] > 2 * cell);
    if (list.some(broken('x', 2)) || cols.some(broken('y', 1))) return peeled;
    // 빈 자리는 어느 쪽 줄에서 보아도 사이가 빈 것: 줄의 방향을 어느 쪽으로 잡아도 같은 수가 된다. 엇갈린 줄은 빗금 두 방향과, 직각으로 하나 건너 줄도 본다(세로로 보면 그것이 줄이다)
    const at = new Set(seats.map((s) => keyOf(s.x, s.y)));
    const between = (key: (s: Seat) => number, dx: number, dy: number): void => {
      const last = new Map<number, Seat>();
      for (const s of seats) {
        const from = last.get(key(s));
        last.set(key(s), s);
        for (let [x, y] = from ? [from.x + dx, from.y + dy] : [s.x, s.y]; x !== s.x || y !== s.y; [x, y] = [x + dx, y + dy]) {
          if (!at.has(keyOf(x, y))) empty.push({ x, y, i: -1 });
          at.add(keyOf(x, y));
        }
      }
    };
    between((s) => s.y, 2, 0);
    if (!half) between((s) => s.x, 0, 1);
    else {
      for (const g of [1, -1]) between((s) => s.x - g * s.y, g, 1);
      between((s) => s.x, 0, 2);
    }
    if (empty.length && skips(fit, list, 'x')) return peeled;
    const [ex, ey] = [d / a, d / 2 / b];
    const within = (x: number, y: number): boolean => {
      const q = span.get(y);
      return !!q && x > q[0] - ex && x < q[1] + ex;
    };
    const ok = judge(fit, seats, empty, strays(fit, seats, empty, (x, y) => (Math.abs(y - Math.round(y)) <= ey && within(x, Math.round(y))) || (within(x, Math.floor(y)) && within(x, Math.floor(y) + 1))));
    if (!ok) return peeled;
    const each = new Set([...span.values()].map(([x0, x1]) => (x1 - x0) / 2 + 1));
    return { shape: half ? 'stagger' : 'rows', rows: list.length, cols: each.size > 1 ? 0 : [...each][0]!, a, b, ...ok, strands: [...list.flatMap((l) => strand(fit, l, 'x')), ...cols.flatMap((l) => strand(fit, l, 'y'))] };
  };

  /** 두 구멍의 짝에서 시작하는 줄과 격자의 후보들 */
  const from = (each: (see: (i: number, j: number) => void) => void): Lattice[] => {
    /** 줄로 이어 본 짝들과, 그 짝에서 번져 본 줄 사이의 간격들(반 칸 비켜난 것은 음수) */
    const edges = new Set<number>();
    const edge = (i: number, j: number): number => Math.min(i, j) * n + Math.max(i, j);
    const spread = new Map<number, number[]>();
    const list: Lattice[] = [];
    const known = new Set<string>();
    const put = (x: Lattice | null): void => {
      if (!x) return;
      const key = `${x.shape} ${x.rows} ${Math.round(x.a / d)} ${x.gaps} ${x.other} ${[...x.on].sort((p, q) => p - q).join()}`;
      if (!known.has(key)) list.push(x);
      known.add(key);
    };
    each((i, j) => {
      if (edges.has(edge(i, j))) return;
      const [p, q] = [P[i]!, P[j]!];
      const w = minus(q, p);
      // 옆자리에 같은 구멍이나 꼭 맞는 다른 구멍이 있어야 하고, 가운데에 같은 구멍이 있으면 하나 걸러 고른 것이다
      if (len(w) < d / 2 || ![plus(q, w), plus(p, w, -1)].some((s) => find(s) !== undefined || fits(s)) || find(plus(p, w, 0.5)) !== undefined) return;
      const run = [i, j];
      for (const way of [1, -1])
        for (let g: number | undefined = 0; g !== undefined; ) {
          const [e, f] = way > 0 ? [run[0]!, run[run.length - 1]!] : [run[run.length - 1]!, run[0]!];
          g = find(plus(P[f]!, minus(P[f]!, P[e]!), 1 / (run.length - 1)));
          if (g !== undefined) run.splice(way > 0 ? run.length : 0, 0, g);
        }
      run.forEach((v, k) => k && edges.add(edge(run[k - 1]!, v)));
      const step = plus([0, 0], minus(P[run[run.length - 1]!]!, P[run[0]!]!), 1 / (run.length - 1));
      // 하나씩 빈 자리는 건너며 늘린다
      const seats: Seat[] = run.map((v, k) => ({ x: 2 * k, y: 0, i: v }));
      for (const way of [1, -1])
        for (let miss = 1; miss < 3; miss++) {
          const end = seats[way > 0 ? seats.length - 1 : 0]!;
          const g = find(plus(P[end.i]!, step, way * miss));
          if (g === undefined) continue;
          seats.splice(way > 0 ? seats.length : 0, 0, { x: end.x + 2 * way * miss, y: 0, i: g });
          miss = 0;
        }
      for (const x of row(seats)) put(x);
      if (run.length < 3) return;
      // 나란한 이웃 줄(이 줄의 자리와 둘이 맞는 것) 가운데 가장 가까운 것: 양쪽으로, 곧은 것과 반 칸 비켜난 것
      const a = len(step);
      const u = plus([0, 0], step, 1 / a);
      const sides: number[][] = [[], [], [], []];
      for (const s of P) {
        const r = minus(s, P[run[0]!]!);
        const v = r[1] * u[0] - r[0] * u[1];
        if (Math.abs(v) <= d / 2) continue;
        for (const half of [0, 1]) {
          const x = dot(r, u) / a - half / 2;
          const k = Math.round(x);
          if (Math.abs(x - k) * a <= 6 * tol && k >= -half && k < run.length) sides[half * 2 + Number(v > 0)]!.push(Math.abs(v));
        }
      }
      sides.forEach((all, side) => {
        const half = side > 1;
        all.sort((x, y) => x - y);
        const b = all.find((v, k) => all[k + 1]! - v <= 6 * tol);
        if (b === undefined || spread.get(edge(run[0]!, run[1]!))?.some((v) => Math.abs(v - (half ? -b : b)) <= 12 * tol)) return;
        const h: P2 = side % 2 ? [-u[1] * b, u[0] * b] : [u[1] * b, -u[0] * b];
        const ways = half ? [[2, 0], [-2, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]] : [[2, 0], [-2, 0], [0, 1], [0, -1]];
        const seen = new Set(run);
        const queue: Seat[] = run.map((g, k) => ({ x: 2 * k, y: 0, i: g }));
        for (const s of queue)
          for (const [dx, dy] of ways) {
            const g = find(plus(plus(P[s.i]!, step, dx! / 2), h, dy!));
            if (g === undefined || seen.has(g)) continue;
            seen.add(g);
            queue.push({ x: s.x + dx!, y: s.y + dy!, i: g });
          }
        const at = new Map(queue.map((s) => [keyOf(s.x, s.y), s.i]));
        for (const s of queue) {
          const next = at.get(keyOf(s.x + 2, s.y));
          if (next !== undefined) spread.set(edge(s.i, next), [...(spread.get(edge(s.i, next)) ?? []), half ? -b : b]);
        }
        put(block(queue, half));
      });
    });
    return list;
  };

  /** 거의 같으면 0인 견줌 */
  const less = (x: number, y: number): number => (Math.abs(x - y) <= 2 * tol ? 0 : x - y);
  const mid = (on: readonly number[], k: 0 | 1): number => on.reduce((v, i) => v + P[i]![k], 0) / on.length;
  const all = P.map((_, i) => i);
  const heart: P2 = [mid(all, 0), mid(all, 1)];
  /** 같은 구멍 모두의 한가운데에서 얼마나 떨어졌는지: 판을 돌리거나 뒤집어도 같은 값이다 */
  const far = ({ on }: Lattice): number => len(minus([mid(on, 0), mid(on, 1)], heart));
  /** 정사각 격자는 45도로 엇갈린 줄들이기도 하다: 줄이 적은 쪽으로 말한다 */
  const upright = (x: Lattice): boolean => x.shape !== 'stagger' || less(2 * x.b, x.a) === 0;
  /** 첫 가닥의 방향: 가로 세로와 나란한 것, 가로, 오른쪽 위로 가는 것 먼저 */
  const ways = ({ strands: [s] }: Lattice): number[] => {
    if (!s) return [0, 0, 0];
    const r = minus(s.to, s.from);
    const [x, y] = [Math.abs(r[0]) / len(r), Math.abs(r[1]) / len(r)];
    return [Math.round(Math.min(x, y) * 1e4), Math.round(y * 1e4), Number(r[0] * r[1] < 0)];
  };
  /** 격자는 덧붙은 구멍 하나를 떼고 보았으므로 하나 모자라는 것까지 앞선다 */
  const worth = (x: Lattice): number => x.on.length + Number(x.shape === 'grid');
  const taken = new Set(said);
  const out: Lattice[] = [];
  const choose = (list: Lattice[]): void => {
    list.sort(
      (x, y) =>
        worth(y) - worth(x) ||
        Number(y.shape === 'grid') - Number(x.shape === 'grid') ||
        Number(upright(y)) - Number(upright(x)) ||
        (upright(x) ? x.rows - y.rows : 0) ||
        Number(x.off) - Number(y.off) ||
        x.gaps + x.other - y.gaps - y.other ||
        less(x.a, y.a) ||
        x.rows - y.rows ||
        less(x.b, y.b) ||
        less(far(x), far(y)) ||
        less(mid(x.on, 0), mid(y.on, 0)) ||
        less(mid(x.on, 1), mid(y.on, 1)) ||
        ways(x).reduce((v, w, k) => v || w - ways(y)[k]!, 0),
    );
    for (const x of list) {
      if (x.on.reduce((k, i) => k + Number(!taken.has(i)), 0) * 2 < x.on.length) continue;
      for (const i of x.on) taken.add(i);
      out.push(x);
    }
  };
  if (n === 4) {
    // 넷뿐이면 직사각형인지 바로 본다: 첫 것에서 가장 먼 것이 마주 보는 귀다
    const far = [1, 2, 3].reduce((m, i) => (len(minus(P[i]!, P[0]!)) > len(minus(P[m]!, P[0]!)) ? i : m), 1);
    const [q, r] = [1, 2, 3].filter((i) => i !== far);
    const x = block([{ x: 0, y: 0, i: 0 }, { x: 2, y: 0, i: q! }, { x: 0, y: 1, i: r! }, { x: 2, y: 1, i: far }], false);
    if (x) choose([x]);
  }
  if (n <= ALL)
    choose(
      from((see) => {
        for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) see(i, j);
      }),
    );
  else
    for (const many of [8, 64]) {
      const left = P.flatMap((_, i) => (taken.has(i) ? [] : [i]));
      if (left.length > 1) choose(from((see) => nearest(P, many, (i, near) => near.forEach(({ j }) => see(i, j)), left)));
    }
  return out;
}
