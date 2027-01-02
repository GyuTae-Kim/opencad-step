/**
 * O링 자리에 넣은 값을 남기기(630차 — O링 자리 조각): O링의 크기 · 공차 · 좋은 범위를 파일 이름으로 이 브라우저에 남기고, 다시 찾거나 파일을 다시 열면 같은 자리를 찾아 잇는다.
 *
 * - 자리는 부품의 이름과 홈의 쪽 · 치수 · 놓인 데로 알아본다: 부품표의 번호는 부품이 늘면 밀린다. 모두 같은 것을 먼저 잇고, 남은 것은 같은 부품의 같은 쪽 홈 가운데 치수와 놓인 데가 가장 가까운 것에 이으면서 무엇이 얼마에서 얼마로 달라졌는지 말한다
 * - 지름이 다섯에 하나 넘게 다르면 다른 홈이다. 잇지 못한 값은 버리지 않고 그대로 둔다: 부품을 숨기고 찾은 것일 수 있다
 * - 공차의 글은 넣을 때의 화면 단위다. 단위를 바꾸면 글도 그 단위로 바꾼다: 0.05 mm로 넣은 것을 0.05 in로 읽지 않는다
 */
import { dec, show, type Tol } from './inspect';
import { type OGood, type ORow, type OSet, freshGood, freshSet, landOf } from './oringask';
import type { Size } from './oring';
import { safeLocalStorage } from './theme';

/** 값을 넣은 자리 하나. 이름은 파일의 것 그대로 */
export interface KeptSeat {
  a: [name: string, body: number];
  b: [name: string, body: number];
  kind: 'shaft' | 'bore' | 'face';
  sizes: Record<'floor' | 'mate' | 'land' | 'width', number>;
  ring: { id: number; cs: number } | null;
  /** 홈의 가운데(장면의 좌표). 치수가 같은 홈이 여럿일 때 가른다 */
  at: [number, number, number] | null;
  set: OSet;
}
export interface KeptRings {
  v: 1;
  /** 공차의 글이 적힌 단위: 1 mm가 얼마인지 */
  k: number;
  good: OGood;
  seats: KeptSeat[];
}
/** 달라진 자리: 치수마다 전과 지금(mm), 그린 O링이 생기거나 없어졌으면 ring */
export interface Moved {
  row: ORow;
  sizes: [Size, number, number][];
  ring?: 'new' | 'gone';
}

const keyOf = (file: string): string => `opencad-step.oring.${file}`;
export function saveRings(file: string, x: KeptRings | null): boolean {
  try {
    const store = safeLocalStorage();
    if (x) store?.setItem(keyOf(file), JSON.stringify(x));
    else store?.removeItem(keyOf(file));
    return !!store;
  } catch {
    return false;
  }
}
const num = (v: unknown, least: number): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= least ? v : null);
const side = (v: unknown): v is [string, number] => Array.isArray(v) && typeof v[0] === 'string' && num(v[1], 0) !== null;
const tolOf = (v: unknown): Tol | null => {
  if (!v || typeof v !== 'object') return null;
  const t = v as Record<string, unknown>;
  const out: Tol = {};
  for (const q of ['low', 'high', 'min', 'max'] as const) {
    if (typeof t[q] !== 'string') continue;
    if (!dec(t[q])) return null;
    out[q] = t[q];
  }
  if (typeof t.fit === 'string') out.fit = t.fit;
  return Object.keys(out).length ? out : null;
};
/** 남긴 것. 없거나 깨졌으면 null */
export function loadRings(file: string): KeptRings | null {
  try {
    const x = JSON.parse(safeLocalStorage()?.getItem(keyOf(file)) ?? 'null') as KeptRings | null;
    if (x?.v !== 1 || !Array.isArray(x.seats) || !num(x.k, 1e-12)) return null;
    const two = (v: unknown): [number | null, number | null] => (Array.isArray(v) ? [num(v[0], -1), num(v[1], -1)] : [null, null]);
    const g = x.good;
    const seats = x.seats.flatMap((s): KeptSeat[] => {
      const z = s?.sizes;
      if (!side(s?.a) || !side(s.b) || !['shaft', 'bore', 'face'].includes(s.kind) || !z || [z.floor, z.land, z.width].some((v) => num(v, 1e-12) === null) || num(z.mate, s.kind === 'face' ? -1e9 : 1e-12) === null) return [];
      const ring = s.ring && num(s.ring.id, 1e-12) && num(s.ring.cs, 1e-12) ? { id: s.ring.id, cs: s.ring.cs } : null;
      const tol = Object.fromEntries(Object.entries(s.set?.tol ?? {}).flatMap(([q, v]) => { const t = tolOf(v); return t ? [[q, t]] : []; }));
      const at = Array.isArray(s.at) && s.at.length === 3 && s.at.every((v) => Number.isFinite(v)) ? s.at : null;
      return [{ a: s.a, b: s.b, kind: s.kind, sizes: z, ring, at, set: { on: s.set?.on === true, id: num(s.set?.id, 1e-12), cs: num(s.set?.cs, 1e-12), backs: num(s.set?.backs, 1e-12), tol, ...(s.set?.press === 'in' || s.set?.press === 'out' ? { press: s.set.press } : {}) } }];
    });
    return { v: 1, k: x.k, seats, good: { ...freshGood(), squeeze: two(g?.squeeze), stretch: two(g?.stretch), fill: num(g?.fill, 0), gap: num(g?.gap, 0), slip: g?.slip !== false } };
  } catch {
    return null;
  }
}

/** 넣은 것이 있는지 */
const used = (s: OSet): boolean => s.on || s.id !== null || s.cs !== null || s.backs !== null || !!s.press || Object.values(s.tol).some((t) => t);
/** 지금 표의 값과, 이번에 잇지 못한 것(rest)을 함께 남길 꼴로. 아무것도 없으면 null */
export function packRings(rows: readonly ORow[], sets: ReadonlyMap<string, OSet>, good: OGood, rest: readonly KeptSeat[], k: number): KeptRings | null {
  const seats = rows.flatMap((x): KeptSeat[] => {
    const set = sets.get(x.key);
    const { g } = x;
    return set && used(set) ? [{ a: [x.a.name, x.a.body], b: [x.b.name, x.b.body], kind: g.kind, sizes: { floor: g.floor, mate: g.mate, land: landOf(g), width: g.width }, ring: g.ring && { ...g.ring }, at: [...g.at], set }] : [];
  });
  const said = !good.slip || good.fill !== null || good.gap !== null || [...good.squeeze, ...good.stretch].some((v) => v !== null);
  return seats.length || rest.length || said ? { v: 1, k, good, seats: [...seats, ...rest] } : null;
}

const same = (p: number, q: number): boolean => Math.abs(p - q) <= 1e-5 * Math.max(Math.abs(p), Math.abs(q)) + 1e-6;
/** 같은 홈을 고친 것으로 볼 지름의 차(몫) */
const FAR = 0.2;
/** 그린 O링이 다른 만큼과, 놓인 데가 다른 만큼(홈의 지름의 몫으로, 반까지) */
const ringOff = (p: KeptSeat['ring'], q: KeptSeat['ring']): number => (p && q ? Math.abs(p.id - q.id) / Math.max(p.id, q.id) + Math.abs(p.cs - q.cs) / Math.max(p.cs, q.cs) : !p === !q ? 0 : 0.1);
const placeOff = ({ at, sizes }: KeptSeat, x: ORow): number => (at ? x.places.reduce((m, g) => Math.min(m, (0.5 * Math.hypot(g.at[0] - at[0], g.at[1] - at[1], g.at[2] - at[2])) / Math.max(sizes.land, 1e-9)), 0.5) : 0);
/** 남긴 값들을 지금 찾은 줄에 잇는다. rest는 잇지 못한 것 */
export function placeRings(kept: readonly KeptSeat[], rows: readonly ORow[]): { sets: Map<string, OSet>; moved: Moved[]; rest: KeptSeat[] } {
  const sizesOf = ({ g }: ORow): KeptSeat['sizes'] => ({ floor: g.floor, mate: g.mate, land: landOf(g), width: g.width });
  const keys = ['floor', 'mate', 'land', 'width'] as const;
  const pairs = kept.flatMap((s, i) => rows.flatMap((x, j) => {
    if (x.g.kind !== s.kind || x.a.name !== s.a[0] || x.a.body !== s.a[1] || x.b.name !== s.b[0] || x.b.body !== s.b[1]) return [];
    const z = sizesOf(x);
    const off = keys.map((q) => Math.abs(z[q] - s.sizes[q]) / Math.max(1e-9, z[q], s.sizes[q]));
    // 너비는 지름보다 자주, 크게 고친다. 평면의 홈은 안쪽 벽의 지름으로 가른다: 깊이와 틈은 고치는 것이다
    return (s.kind === 'face' ? off[2]! > FAR : off[0]! > FAR || off[1]! > FAR) ? [] : [{ i, j, d: off.reduce((n, v) => n + (v > 1e-5 ? v : 0), 0) + ringOff(s.ring, x.g.ring) + placeOff(s, x) }];
  })).sort((p, q) => p.d - q.d || p.i - q.i || p.j - q.j);
  const [took, held] = [new Set<number>(), new Set<number>()];
  const sets = new Map<string, OSet>();
  const moved: Moved[] = [];
  for (const { i, j } of pairs) {
    if (took.has(i) || held.has(j)) continue;
    took.add(i);
    held.add(j);
    const [s, x] = [kept[i]!, rows[j]!];
    sets.set(x.key, { ...freshSet(), ...s.set, tol: { ...s.set.tol } });
    const [z, r] = [sizesOf(x), x.g.ring];
    const sizes: Moved['sizes'] = keys.flatMap((q) => (same(z[q], s.sizes[q]) ? [] : [[q, s.sizes[q], z[q]]]));
    // 크기를 넣었으면 그린 O링의 크기는 쓰이지 않는다
    if (s.ring && r) for (const q of ['id', 'cs'] as const) if (s.set[q] === null && !same(r[q], s.ring[q])) sizes.push([q, s.ring[q], r[q]]);
    const ring = !s.ring === !r ? {} : { ring: r ? 'new' as const : 'gone' as const };
    if (sizes.length || ring.ring) moved.push({ row: x, sizes, ...ring });
  }
  return { sets, moved, rest: kept.filter((_, i) => !took.has(i)) };
}

/** 공차의 글을 by배 한 단위로. 바꾸며 생긴 끝자리의 거칠기는 지운다(0.05 mm를 인치로 바꿨다 되돌려도 0.05다) */
export function scaleTol(t: Tol, by: number): Tol {
  const one = (s: string): string => {
    const v = Number(s) * by;
    const tidy = Number(v.toPrecision(9));
    return show(dec(String(Math.abs(tidy - v) <= 2e-11 * Math.abs(v) ? tidy : Number(v.toPrecision(12))))!);
  };
  return { ...t, ...Object.fromEntries((['low', 'high', 'min', 'max'] as const).flatMap((q) => (t[q] === undefined ? [] : [[q, one(t[q])]]))) };
}
export const scaleSet = (s: OSet, by: number): OSet => ({ ...s, tol: Object.fromEntries(Object.entries(s.tol).map(([q, t]) => [q, t && scaleTol(t, by)])) });
