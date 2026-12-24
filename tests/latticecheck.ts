/**
 * 572차: 고른 간격으로 늘어선 줄 · 격자를 앱과 다른 셈으로 견주는 도우미. 무늬를 만들 때 줄마다의 자리(빈 자리까지) · 수 · 간격을 함께 적어 두고, 도면의 표 · 제품 탭 · CSV에 적혀야 할 글과 그어야 할 줄을
 * 그 적어 둔 답에서만 만든다(앱의 lattice.ts를 부르지 않는다). 모형으로 짓고 견주는 것은 tests/pitchcheck.ts가 피치원과 함께 한다.
 * 맞는 무늬마다 하나만 다른 것(하나 빠짐 · 구석 · 끝 · 가운데가 다른 규격 · 하나 벗어남 · 하나 더 있음)과, 줄처럼 보이지만 아닌 것(ROWS_NO)을 함께 둔다
 */
import type { Pattern, Spec } from './pitchcheck';

type P2 = [number, number];
export type RowShape = 'grid' | 'rows' | 'stagger' | 'row';
/** 적어 둔 줄 · 격자 하나(판의 좌표) */
export interface Rows {
  shape: RowShape;
  rows: number;
  /** 줄마다 자리 수가 다르면 0 */
  cols: number;
  n: number;
  a: number;
  b: number;
  gaps: number;
  other: number;
  off: number;
  spec: Spec;
  /** 같은 구멍이 이것뿐일 때만 줄(셋) · 격자(2 × 2)다 */
  only?: true;
  /** 놓인 구멍들(벗어난 것까지) */
  at: P2[];
  /** 이어 그을 직선들: 처음 구멍에서 끝 구멍까지의 자리와, 거기 같은 구멍이 있는지 */
  strands: { slots: P2[]; on: boolean[] }[];
}
const TURN = 2 * Math.PI;

/**
 * 구멍이 놓인 칸 번호들(엇갈린 줄은 반 칸씩 세어 x가 둘씩 는다)에서 답을 적는다. seat는 칸의 자리, a · b는 x · y 쪽 간격. 줄과 자리의 수는 여기서 세고, 빈 자리 · 다른 구멍 · 벗어난 구멍은 부르는 쪽이 안다
 */
export function rowsOf(shape: RowShape, spec: Spec, cells: readonly P2[], seat: (x: number, y: number) => P2, a: number, b: number, more: Partial<Rows> & { extra?: P2 } = {}): Rows {
  const { extra, ...x } = more;
  const strands: Rows['strands'] = [];
  const spans: number[] = [];
  const line = (k: 0 | 1, step: number): number => {
    const by = new Map<number, number[]>();
    for (const c of cells) by.set(c[1 - k]!, [...(by.get(c[1 - k]!) ?? []), c[k]!]);
    for (const [other, list] of by) {
      const at = [...list].sort((p, q) => p - q);
      if (!k) spans.push((at[at.length - 1]! - at[0]!) / step + 1);
      // 둘이 이어서 비면 끊는다
      for (let i = 0, j = 0; i < at.length; i = j + 1) {
        for (j = i; j + 1 < at.length && at[j + 1]! - at[j]! < 2.5 * step; j++);
        if (j === i) continue;
        const slots = Array.from({ length: (at[j]! - at[i]!) / step + 1 }, (_, q) => at[i]! + q * step);
        strands.push({ slots: slots.map((q) => (k ? seat(other, q) : seat(q, other))), on: slots.map((q) => at.includes(q)) });
      }
    }
    return by.size;
  };
  const rows = line(0, shape === 'stagger' ? 2 : 1);
  const cols = shape === 'grid' || shape === 'rows' ? line(1, 1) : 0;
  const flip = shape === 'grid' && (rows > cols || (rows === cols && b > a));
  return {
    shape,
    rows: flip ? cols : rows,
    cols: shape === 'grid' ? (flip ? rows : cols) : spans.every((v) => v === spans[0]) ? spans[0]! : 0,
    n: cells.length + (extra ? 1 : 0),
    a: flip ? b : a,
    b: shape === 'row' ? 0 : flip ? a : b,
    gaps: 0,
    other: 0,
    off: extra ? 1 : 0,
    spec,
    at: [...cells.map(([p, q]) => seat(p, q)), ...(extra ? [extra] : [])],
    strands,
    ...x,
  };
}

export const ROWS_YES = [
  '한 줄', '셋뿐', '줄 빈 자리', '줄 벗어남', '줄 덤', '줄 다른 규격', '줄 끝 다른 규격', '격자 줄', '격자 하나 빠짐', '격자 네 구석', '격자 다른 규격', '격자 벗어남', '격자 덤', '나란한 줄', '엇갈린 줄', '엇갈린 빈 자리',
  '네 귀', '테두리', 'ㄱ자', '두 간격', '밀린 두 줄', '핀 줄', '보스 줄', '줄과 피치원', '피치원을 지나는 줄',
] as const;
export const ROWS_NO = ['셋과 딴 하나', '고르지 않은 줄', '흔들린 줄', '둘 빈 줄', '마름모', '네 귀와 하나', '둘 하나 둘'] as const;
/** 원판(반지름 44)에는 들지 않는 것 */
const WIDE: readonly string[] = ['두 간격', '줄과 피치원'];
export const ROWS_DISC: readonly string[] = [...ROWS_YES, ...ROWS_NO].filter((k) => !WIDE.includes(k));

/** 무늬 하나를 c를 가운데로 ±42 안에 만든다. specs는 이 무늬만의 규격(구멍 · 다른 구멍 · 가운데 구멍 · 핀 · 보스 구멍) */
export function rowPattern(kind: string, R: () => number, c: P2, { a, b, hub, pin, boss }: Record<'a' | 'b' | 'hub' | 'pin' | 'boss', Spec>, s: number): Pattern | null {
  if (![...ROWS_YES, ...ROWS_NO].some((k) => k === kind)) return null;
  const int = (p: number, q: number): number => p + Math.floor(R() * (q - p + 1));
  const big = (p: number, q: number): number => Number(((p + (q - p) * R()) * s).toFixed(s === 1 ? 2 : 4));
  const start = R() < 0.4 ? [0, TURN / 4, TURN / 2][int(0, 2)]! : R() * TURN;
  const turn = ([x, y]: P2): P2 => [c[0] + x * Math.cos(start) - y * Math.sin(start), c[1] + x * Math.sin(start) + y * Math.cos(start)];
  /** m × k 칸의 자리(가운데가 0) */
  const seats = (k: number, m: number, p: number, q: number) => (x: number, y: number): P2 => turn([(x - (k - 1) / 2) * p, (y - (m - 1) / 2) * q]);
  const block = (k: number, m: number): P2[] => Array.from({ length: k * m }, (_, i): P2 => [i % k, Math.floor(i / k)]);
  const put = (spec: Spec, list: readonly P2[]) => list.map((at) => ({ at, spec }));
  const own = (...arrays: Rows[]): Pattern => ({ spots: [...new Map(arrays.flatMap((q) => q.at.map((at) => [at.map((v) => v.toFixed(6)).join(), { at, spec: q.spec }]))).values()], rounds: [], arrays });
  const plus = (p: Pattern, spec: Spec, ...at: P2[]): Pattern => ({ ...p, spots: [...p.spots, ...put(spec, at)] });
  const none = (list: readonly P2[]): Pattern => ({ spots: put(a, list.map(turn)), rounds: [], arrays: [] });
  const single = (m: number, p: number, spec: Spec, skip: readonly number[] = [], x: Parameters<typeof rowsOf>[6] = {}): Rows => rowsOf('row', spec, block(m, 1).filter(([i]) => !skip.includes(i)), seats(m, 1, p, 0), p, 0, x);
  const step = (m: number): number => big(9.5, Math.min(24, 76 / (m - 1)));

  if (kind === '한 줄' || kind === '핀 줄' || kind === '보스 줄') {
    // 핀은 짝수로: 원판 가운데의 핀은 테두리와 한 축이라 다른 핀과 같은 것이 아니다
    const m = kind === '핀 줄' ? 2 * int(2, 3) : int(4, kind === '한 줄' ? 8 : 6);
    return own(single(m, step(m), kind === '한 줄' ? a : kind === '핀 줄' ? pin : boss));
  }
  if (kind === '셋뿐') return own(single(3, big(12, 38), a, [], { only: true }));
  if (kind === '줄 빈 자리') {
    const m = int(6, 9);
    for (;;) {
      const skip = Array.from({ length: m - 2 }, (_, i) => i + 1).filter(() => R() < 0.3);
      const count = m - skip.length;
      const three = Array.from({ length: m - 2 }, (_, i) => i).some((i) => [i, i + 1, i + 2].every((k) => !skip.includes(k)));
      if (skip.length && count >= 5 && count * 3 >= m * 2 && three && skip.every((k) => !skip.includes(k + 1))) return own(single(m, step(m), a, skip, { gaps: skip.length }));
    }
  }
  if (kind === '줄 벗어남' || kind === '줄 덤') {
    // 카운터보어 · 접시 자리끼리 겹치면 온전한 구멍이 아니다: 반 칸 곁의 두 입이 떨어지게
    const least = 4.6 * a.mouth;
    const most = kind === '줄 덤' ? int(5, 7) : int(6, 8);
    const m = Math.min(most, Math.max(kind === '줄 덤' ? 5 : 6, Math.floor((76 * s) / least) + 1));
    const p = Math.max(big(11, Math.min(18, 76 / (m - 1))), Number(least.toFixed(4)));
    const k = int(1, m - 2);
    // 제 자리에서 반 칸을 넘게 벗어난 것은 그 자리의 구멍이 아니다(빈 자리와 사이의 하나)
    const by = kind === '줄 덤' ? 0.45 + 0.08 * R() : 0.37 + 0.08 * R();
    return own(single(m, p, a, kind === '줄 덤' ? [] : [k], { extra: turn([(k + by - (m - 1) / 2) * p, 0]) }));
  }
  if (kind === '줄 다른 규격' || kind === '줄 끝 다른 규격') {
    const m = int(5, 8);
    const [p, k] = [step(m), kind === '줄 다른 규격' ? int(1, m - 2) : [0, m - 1][int(0, 1)]!];
    const at = seats(m, 1, p, 0)(k, 0);
    return plus(own(single(m, p, a, [k], kind === '줄 다른 규격' ? { other: 1 } : {})), b, at);
  }
  if (kind === '네 귀') {
    const [p, q] = [big(34, 50), big(18, 32)];
    return own(rowsOf('grid', a, block(2, 2), seats(2, 2, p, q), p, q, { only: true }));
  }
  if (kind.startsWith('격자')) {
    const more = kind === '격자 줄' ? 0 : 1;
    const [k, m] = kind === '격자 네 구석' ? [5, int(5, 6)] : [int(3, 5), int(2 + more, 4)];
    const p = kind === '격자 네 구석' ? big(9.5, 11) : big(10, 13.5);
    const q = R() < 0.4 ? p : Number((p + (R() < 0.5 && kind !== '격자 네 구석' ? -0.6 : 0.6) * s).toFixed(5));
    const seat = seats(k, m, p, q);
    const all = block(k, m);
    const grid = (skip: (x: number, y: number) => boolean, x: Parameters<typeof rowsOf>[6] = {}): Pattern => own(rowsOf('grid', a, all.filter(([u, v]) => !skip(u, v)), seat, p, q, x));
    const [x0, y0]: P2 = [int(0, k - 1), int(0, m - 1)];
    const hit = (x: number, y: number): boolean => x === x0 && y === y0;
    if (kind === '격자 줄') return grid(() => false);
    if (kind === '격자 하나 빠짐') return grid(hit, { gaps: 1 });
    if (kind === '격자 다른 규격') return plus(grid(hit, { other: 1 }), b, seat(x0, y0));
    if (kind === '격자 네 구석') return grid((x, y) => (x === 0 || x === k - 1) && (y === 0 || y === m - 1), { gaps: 4 });
    const [u, v] = [Math.min(x0, k - 2), Math.min(y0, m - 2)];
    return kind === '격자 덤' ? grid(() => false, { extra: seat(u + 0.5, v + 0.5) }) : grid(hit, { extra: seat(x0 + 0.37 * (R() < 0.5 ? -1 : 1), y0 + 0.31 * (R() < 0.5 ? -1 : 1)) });
  }
  if (kind === '나란한 줄') {
    // 셋째 줄이 둘 모자라 네모가 아니다
    const [k, p, q] = [int(5, 6), big(10, 12), big(10, 13)];
    return own(rowsOf('rows', a, block(k, 3).filter(([x, y]) => y < 2 || x < k - 2), seats(k, 3, p, q), p, q));
  }
  if (kind === '엇갈린 줄' || kind === '엇갈린 빈 자리') {
    const lost = kind === '엇갈린 빈 자리';
    const [k, m] = [lost ? 5 : int(4, 5), int(lost ? 3 : 2, 5)];
    const p = big(11, 13.5);
    const q = R() < 0.5 ? (p * Math.sqrt(3)) / 2 : big(8, 11.5);
    const all: P2[] = Array.from({ length: m }, (_, y) => Array.from({ length: k - (y % 2) }, (_, x): P2 => [2 * x + (y % 2), y])).flat();
    const seat = (x: number, y: number): P2 => turn([(x / 2 - (k - 1) / 2) * p, (y - (m - 1) / 2) * q]);
    if (!lost) return own(rowsOf('stagger', a, all, seat, p, q));
    const [x0, y0] = all[int(0, all.length - 1)]!;
    const cells = all.filter(([x, y]) => x !== x0 || y !== y0);
    const has = (x: number, y: number): boolean => cells.some((v) => v[0] === x && v[1] === y);
    // 줄 · 두 빗금 · 세로 가운데 어느 쪽으로든 이웃 둘 사이가 비었으면 빈 자리다
    const between = [[2, 0], [1, 1], [1, -1], [0, 2]].some(([u, v]) => has(x0 - u!, y0 - v!) && has(x0 + u!, y0 + v!));
    return own(rowsOf('stagger', a, cells, seat, p, q, { gaps: Number(between) }));
  }
  if (kind === '테두리') {
    const [k, m, p] = [int(4, 5), int(4, 5), big(10, 12)];
    const seat = seats(k, m, p, p);
    const side = (len: number, at: (i: number) => P2): Rows => rowsOf('row', a, block(len, 1), (i) => at(i), p, 0);
    return own(side(k, (i) => seat(i, 0)), side(k, (i) => seat(i, m - 1)), side(m, (i) => seat(0, i)), side(m, (i) => seat(k - 1, i)));
  }
  if (kind === 'ㄱ자') {
    // 원판(반지름 44)의 테두리에 닿지 않게: 두 줄의 끝은 56까지
    const [k, m] = [int(4, 6), int(4, 6)];
    const [p, q] = [big(9.5, Math.min(12, 56 / (k - 1))), big(9.5, Math.min(12, 56 / (m - 1)))];
    const seat = (x: number, y: number): P2 => turn([x * p - 28 * s, y * q - 28 * s]);
    return own(rowsOf('row', a, block(k, 1), (x) => seat(x, 0), p, 0), rowsOf('row', a, block(m, 1), (y) => seat(0, y), q, 0));
  }
  if (kind === '두 간격') {
    const p = big(6.6, 7.8);
    const q = Number((p + 1.9 * s).toFixed(5));
    const from = -(3 * p + 12.1 * s + 3 * q) / 2;
    return own(rowsOf('row', a, block(4, 1), (x) => turn([from + x * p, 0]), p, 0), rowsOf('row', a, block(4, 1), (x) => turn([from + 3 * p + 12.1 * s + x * q, 0]), q, 0));
  }
  if (kind === '밀린 두 줄') {
    const [k, p, q] = [int(4, 5), big(11, 13), big(12, 20)];
    const line = (y: number): Rows => rowsOf('row', a, block(k, 1), (x) => turn([(x - (k - 1) / 2 + (y ? 0.27 : 0)) * p, (y - 0.5) * q]), p, 0);
    return own(line(0), line(1));
  }
  if (kind === '줄과 피치원') {
    const [m, r, k, p, o] = [int(5, 7), big(14, 18), int(4, 5), big(10, 13), turn([-20 * s, 0])];
    const ring = Array.from({ length: m }, (_, i): P2 => [o[0] + r * Math.cos((TURN * i) / m), o[1] + r * Math.sin((TURN * i) / m)]);
    const line = own(rowsOf('row', a, block(k, 1), (y) => turn([26 * s, (y - (k - 1) / 2) * p]), p, 0));
    return { spots: [...line.spots, ...put(a, ring), ...put(hub, [o])], rounds: [{ c: o, r, slots: m, gaps: 0, off: 0, n: m, spec: a, at: order(o, ring) }], arrays: line.arrays };
  }
  if (kind === '피치원을 지나는 줄') {
    // 원 위의 이웃한 두 구멍을 잇는 직선을 양쪽으로 같은 간격으로 늘인다: 두 구멍은 원에도 줄에도 든다
    const [m, r] = [[8, 10][int(0, 1)]!, big(20, 24)];
    const chord = 2 * r * Math.sin(TURN / m / 2);
    const h = r * Math.cos(TURN / m / 2);
    const ring = Array.from({ length: m }, (_, i): P2 => turn([r * Math.cos(TURN / 4 - TURN / m / 2 + (TURN * i) / m), r * Math.sin(TURN / 4 - TURN / m / 2 + (TURN * i) / m)]));
    const line = rowsOf('row', a, block(4, 1), (x) => turn([(1.5 - x) * chord, h]), chord, 0);
    return { spots: [...put(a, ring), ...put(a, [line.at[0]!, line.at[3]!]), ...put(hub, [c])], rounds: [{ c, r, slots: m, gaps: 0, off: 0, n: m, spec: a, at: order(c, ring) }], arrays: [line] };
  }
  if (kind === '셋과 딴 하나') return none([[-20 * s, 0], [-4 * s, 0], [12 * s, 0], [9 * s, 21 * s]]);
  if (kind === '고르지 않은 줄') return none([0, 9, 23, 34.3, 51.4].map((x): P2 => [(x - 25) * s, 0]));
  if (kind === '흔들린 줄') return none([0.05, -0.06, 0.08, -0.04, 0.07, -0.07].map((y, x): P2 => [(x - 2.5) * 12 * s, y * 2 * a.r]));
  if (kind === '둘 빈 줄') return none([0, 1, 2, 5, 6].map((x): P2 => [(x - 3) * 11 * s, 0]));
  if (kind === '마름모') return none([[-17, -17], [9, -9], [-9, 9], [17, 17]].map(([x, y]): P2 => [x! * s, y! * s]));
  if (kind === '네 귀와 하나') return none([[-20, -13], [20, -13], [20, 13], [-20, 13], [3, 31]].map(([x, y]): P2 => [x! * s, y! * s]));
  if (kind === '둘 하나 둘') return none([[-16, -11], [16, -11], [0, 0], [-16, 11], [16, 11]].map(([x, y]): P2 => [x! * s, y! * s]));
  return null;
}
const order = (c: P2, l: readonly P2[]): P2[] => [...l].sort((p, q) => Math.atan2(p[1] - c[1], p[0] - c[0]) - Math.atan2(q[1] - c[1], q[0] - c[0]));

/** 말이 같은 것끼리 묶어 적는 차례로: 구멍 많은 것 → 격자 · 나란한 줄 · 엇갈린 줄 · 한 줄 → 간격 */
export function groupRows(l: readonly Rows[]): Rows[][] {
  const out: Rows[][] = [];
  const near = (p: number, q: number, x: Rows): boolean => Math.abs(p - q) < 1e-3 * x.spec.r;
  for (const x of l) {
    const had = out.find(([y]) => y!.shape === x.shape && y!.rows === x.rows && near(y!.a, x.a, x) && near(y!.b, x.b, x) && y!.gaps === x.gaps && y!.other === x.other && y!.off === x.off && (x.shape === 'row' || (y!.n === x.n && y!.cols === x.cols)));
    if (had) had.push(x);
    else out.push([x]);
  }
  for (const g of out) g.sort((p, q) => q.n - p.n);
  const kinds: RowShape[] = ['grid', 'rows', 'stagger', 'row'];
  return out.sort(([p], [q]) => q!.n - p!.n || kinds.indexOf(p!.shape) - kinds.indexOf(q!.shape) || p!.a - q!.a || p!.b - q!.b);
}
/** 둥글리지 않은 수. 도면의 글(소수 셋째 자리까지)과는 sameWords로 견준다 */
const raw = (v: number): string => String(Number(v.toPrecision(12)));
const lack = (x: Rows, [gap, other, off]: readonly [string, string, string]): string[] => [...(x.gaps ? [`${gap} ${x.gaps}`] : []), ...(x.other ? [`${other} ${x.other}`] : []), ...(x.off ? [`${off} ${x.off}`] : [])];
/** 도면의 표에 적혀야 할 줄들 */
export const rowWords = (l: readonly Rows[]): string[] =>
  groupRows(l).flatMap((g) => {
    const x = g[0]!;
    const many = g.length > 1 ? `${g.length}x ` : '';
    const less = g[g.length - 1]!.n;
    const name = { grid: `Hole grid ${x.rows} x ${x.cols}`, rows: `Parallel rows ${x.rows}`, stagger: `Staggered rows ${x.rows}`, row: `Holes in a row ${less < x.n ? `${less}-` : ''}${x.n}` }[x.shape];
    return [
      many + name,
      ...(x.shape === 'rows' || x.shape === 'stagger' ? [`Holes ${x.n}`] : []),
      x.shape === 'grid' ? `Spacing ${raw(x.b)} x ${raw(x.a)}` : `Spacing ${raw(x.a)}`,
      ...(x.shape === 'rows' || x.shape === 'stagger' ? [`Row distance ${raw(x.b)}`] : []),
      ...lack(x, ['Empty positions', 'Positions with other holes', 'Holes off the spacing']),
    ];
  });
/** 제품 탭에 적혀야 할 글. 길이의 단위는 빼고 견준다 */
export const rowSay = (l: readonly Rows[]): string[] =>
  groupRows(l).map((g) => {
    const x = g[0]!;
    const less = g[g.length - 1]!.n;
    if (x.shape === 'grid') return `격자 ${g.length > 1 ? `${g.length}곳 · ` : ''}${x.rows} × ${x.cols} · ${raw(x.b)} × ${raw(x.a)} 간격`;
    if (x.shape === 'row') return g.length > 1 ? `${g.length}줄 · ${less < x.n ? `${less}~` : ''}${x.n}개씩 · ${raw(x.a)} 간격` : `한 줄 · ${x.n}개 · ${raw(x.a)} 간격`;
    return `${x.shape === 'rows' ? '나란한' : '엇갈린'} ${x.rows}줄 · ${g.length > 1 ? `${g.length}곳 · ${x.n}개씩` : `모두 ${x.n}개`} · ${raw(x.a)} 간격 · 줄 사이 ${raw(x.b)}`;
  });
/** 글자는 같고, 수는 소수 셋째 자리까지 둥글린 값인지 */
export function sameWords(got: string, want: string): boolean {
  const [g, w] = [got, want].map((v) => v.split(/(\d+(?:\.\d+)?)/)) as [string[], string[]];
  return g.length === w.length && g.every((v, i) => v === w[i] || (i % 2 === 1 && w[i]!.includes('.') && Math.abs(Number(v) - Number(w[i])) <= 5.01e-4 && (v.split('.')[1]?.length ?? 0) <= 3));
}
