/**
 * 깎기 표의 줄(604차 — 순수, DOM 없음): 보이는 그물들을 워커에 묻는 꼴(millAsk)과, 잰 것(mill.ts)을 부품의 형상마다 한 줄로, 그 안의 치수를 같은 것끼리 묶은 것. 사람이 넣은 한계를 벗어난 까닭도 여기서 가린다.
 * 제품 탭의 표(millview.ts)와 저장하는 파일(millpaper.ts), 가공 견적(quote.ts)이 함께 쓴다
 *
 * - 방향은 그 줄에서 지금 보는 자리의 장면 좌표로 적는다: +Z, −X, 기운 것은 세 성분
 * - 한계는 넣은 것만 견준다. 앱은 만들 수 있다거나 없다고 하지 않는다
 */
import type { FitSide } from './fittable';
import type { MillAnswer, MillItem, MillResult, MillWhat, MillWhy } from './mill';

type V3 = [number, number, number];
/** 같은 치수끼리: 앞의 것이 대표, 자리는 모두 */
export interface MillGroup extends Omit<MillItem, 'faces' | 'at'> {
  places: { faces: number[]; at: V3 }[];
}
export interface MillRow {
  no: number;
  /** 이 형상을 쓰는 부품들(번호가 작은 것부터)과 그물들 */
  sides: FitSide[];
  ids: string[];
  r: MillResult;
  groups: MillGroup[];
}
/** 사람이 넣은 한계(장면 단위, 비는 그대로). 넣지 않은 것은 null */
export interface MillLimits {
  /** 깊이가 폭(지름)의 몇 배까지 */
  ratio: number | null;
  /** 가장 가는 날의 지름 */
  tool: number | null;
  /** 가장 얇은 벽 */
  wall: number | null;
}
export type MillFault = 'deep' | 'fine' | 'thin';
export const FAULT: Record<MillFault, string> = { deep: '깊이의 비가 한계보다 큼', fine: '가장 가는 날보다 좁음', thin: '한계보다 얇음' };
/** 종류의 이름과, 크기가 무엇인지 */
export const WHAT: Record<MillWhat, string> = { corner: '안쪽 세로 모서리', sharp: '날카로운 안쪽 모서리', slot: '홈 · 포켓', wall: '벽', floor: '바닥 모서리의 둥글림', hole: '구멍', base: '벽이 마주 보지 않는 얇은 바닥' };
export const ORDER: readonly MillWhat[] = ['corner', 'sharp', 'slot', 'wall', 'base', 'hole', 'floor'];

/** 깊이가 폭의 몇 배인지(안쪽 모서리는 들어갈 날의 지름, 벽은 높이 ÷ 두께). 날카로운 모서리와 바닥은 없다 */
export const ratioOf = ({ what, size, deep }: Pick<MillItem, 'what' | 'size' | 'deep'>): number | null => (what === 'sharp' || what === 'floor' || what === 'base' ? null : deep / (what === 'corner' ? 2 * size : size));
export function faultsOf(g: Pick<MillGroup, 'what' | 'size' | 'deep' | 'near'>, l: MillLimits): MillFault[] {
  const ratio = ratioOf(g);
  const near = (v: number): number => 1e-6 * v;
  return [
    ...(l.ratio !== null && ratio !== null && g.what !== 'wall' && ratio > l.ratio + near(l.ratio) ? (['deep'] as const) : []),
    ...(l.tool !== null && ((g.what === 'corner' && 2 * g.size < l.tool - near(l.tool)) || (g.what === 'slot' && g.size < l.tool - near(l.tool))) ? (['fine'] as const) : []),
    ...(l.wall !== null && (((g.what === 'wall' || g.what === 'base') && g.size < l.wall - near(l.wall)) || (g.near !== undefined && g.near < l.wall - near(l.wall))) ? (['thin'] as const) : []),
  ];
}
/** 같은 치수끼리 묶어, 종류의 차례로, 그 안에서는 비가 큰 것(없으면 작은 것)부터 */
export function groupsOf(items: readonly MillItem[], near: number): MillGroup[] {
  const out: MillGroup[] = [];
  const eq = (a = 0, b = 0): boolean => Math.abs(a - b) <= near + 1e-6 * Math.abs(a) || (Number.isNaN(a) && Number.isNaN(b));
  for (const { faces, at, ...x } of items) {
    const had = out.find((g) => g.what === x.what && g.dir === x.dir && eq(g.size, x.size) && eq(g.deep, x.deep) && !g.through === !x.through && !g.flat === !x.flat && (g.near === undefined) === (x.near === undefined) && eq(g.near, x.near) && !g.skew === !x.skew && (g.slant === undefined) === (x.slant === undefined) && eq(g.slant, x.slant));
    if (had) had.places.push({ faces, at });
    else out.push({ ...x, places: [{ faces, at }] });
  }
  return out.sort((p, q) => ORDER.indexOf(p.what) - ORDER.indexOf(q.what) || (ratioOf(q) ?? -q.size) - (ratioOf(p) ?? -p.size) || p.size - q.size);
}
/** 깎는 방향이 같은지. 관통끼리는 거꾸로여도 같다. a와 b는 저마다의 방향(지금 부품의 좌표), 없으면 축이 어느 방향에도 없는 것 */
export function sameWay(g: Pick<MillGroup, 'through'>, q: Pick<MillGroup, 'through'>, a: V3 | undefined, b: V3 | undefined): boolean {
  if (!a || !b) return !a && !b;
  const c = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  return (g.through && q.through ? Math.abs(c) : c) > 1 - 1e-6;
}
/** 잰 답들을 줄로: 같은 형상이 한 줄이고, 부품표의 번호 차례. rest는 재지 않은 까닭마다의 수 */
export function millRows(result: readonly MillAnswer[], ids: readonly string[], shapeOf: readonly number[], side: ReadonlyMap<string, FitSide>, nameOf: (id: string) => string, near: number): { rows: MillRow[]; rest: [MillWhy, number][] } {
  const rest = new Map<MillWhy, number>();
  const by = new Map<number, MillRow>();
  ids.forEach((id, i) => {
    const k = shapeOf[i]!;
    const r = result[k]!;
    if ('why' in r) {
      rest.set(r.why, (rest.get(r.why) ?? 0) + 1);
      return;
    }
    const own = side.get(id) ?? { no: null, name: nameOf(id), body: 0 };
    const had = by.get(k);
    if (!had) {
      by.set(k, { no: 0, sides: [own], ids: [id], r, groups: groupsOf(r.items, near) });
      return;
    }
    had.ids.push(id);
    if (!had.sides.some((s) => s.no === own.no && s.name === own.name && s.body === own.body)) had.sides.push(own);
  });
  const rank = (s: FitSide): number => (s.no ?? 1e9) + s.body / 1e4;
  const rows = [...by.values()];
  for (const x of rows) x.sides.sort((p, q) => rank(p) - rank(q));
  rows.sort((p, q) => rank(p.sides[0]!) - rank(q.sides[0]!));
  rows.forEach((x, i) => (x.no = i + 1));
  return { rows, rest: [...rest].sort((p, q) => q[1] - p[1]) };
}

/** 그물 좌표의 방향과 점을 장면으로. 거울에 비친 자리도 그대로 옮긴다 */
export interface Seat {
  matrix?: ArrayLike<number>;
  origin?: ArrayLike<number>;
}
export const wayAt = ({ matrix: M }: Seat, v: V3): V3 => {
  if (!M) return v;
  const w = [0, 1, 2].map((k) => M[k]! * v[0] + M[k + 4]! * v[1] + M[k + 8]! * v[2]) as V3;
  const l = Math.hypot(...w) || 1;
  return w.map((c) => c / l) as V3;
};
export const spotAt = ({ matrix: M, origin: o }: Seat, p: V3): V3 => {
  const q = p.map((v, k) => v + (o?.[k] ?? 0)) as V3;
  return M ? ([0, 1, 2].map((k) => M[k]! * q[0] + M[k + 4]! * q[1] + M[k + 8]! * q[2] + M[k + 12]!) as V3) : q;
};
/** 방향의 글: 축과 나란하면 +Z나 −X, 아니면 세 성분 */
export function wayText(v: V3, num: (v: number, places: number) => string): string {
  const k = v.findIndex((c) => Math.abs(c) > 1 - 5e-7);
  return k < 0 ? `(${v.map((c) => num(Math.abs(c) < 5e-4 ? 0 : c, 3)).join(', ')})` : `${v[k]! < 0 ? '−' : '+'}${'XYZ'[k]}`;
}
/** 줄마다의 요약: 비가 가장 큰 것, 가장 작은 안쪽 반지름, 가장 얇은 벽과 바닥(막힌 구멍은 옆의 살과 함께 재므로 넣지 않는다), 닿지 않는 넓이 */
export function sumUp({ r, groups }: Pick<MillRow, 'r' | 'groups'>): { ratio: number | null; round: number | null; wall: number | null; base: number | null; hidden: number } {
  const least = (l: number[]): number | null => (l.length ? l.reduce((m, v) => Math.min(m, v)) : null);
  const ratios = groups.flatMap((g) => (g.what === 'wall' ? [] : [ratioOf(g) ?? 0])).filter((v) => v > 0);
  return {
    ratio: ratios.length ? ratios.reduce((m, v) => Math.max(m, v)) : null,
    round: least(groups.filter((g) => g.what === 'corner').map((g) => g.size)),
    wall: least(groups.filter((g) => g.what === 'wall').map((g) => g.size)),
    base: least(groups.flatMap((g) => (g.what === 'base' ? [g.size] : g.what === 'slot' && g.near !== undefined ? [g.near] : []))),
    hidden: r.hidden.reduce((n, h) => n + h.area, 0),
  };
}
