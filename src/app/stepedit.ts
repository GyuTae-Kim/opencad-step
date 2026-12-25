/**
 * 사람이 고친 조립 차례(587차 — 순수, DOM 없음): 단계의 목록을 고치는 일과, 최근 문서 항목에 남기고 되읽는 꼴.
 *
 * - 단계는 어느 묶음을 짓는 것인지(track)와 거기서 놓는 덩이들(부품이거나 앞에서 지은 하위 조립)이다. 덩이는 그물의 나무 자리 낱말로 적는다: 곡면 품질을 바꿔 다시 삼각화해도 같다.
 *   같은 하위 조립을 여러 자리에 놓았으면 그 자리들의 것을 모두 적는다(한 번만 짓는다)
 * - 고치는 일은 모두 새 목록을 돌려준다. 옮기고 합치는 것은 한 묶음 안에서만 한다: 하위 조립의 부품을 그 밖에서 끼우면 하위 조립이 아니다. 하위 조립을 짓는 단계는 그것을 끼우는 단계 바로 앞에 선다(assembly.ts)
 * - 남긴 것은 부품마다 자리 낱말 · 이름 · 상자의 가운데와 크기를 함께 적는다. 설계를 고친 파일(이름이 같고 크기가 다른 파일)은 이 셋으로 짝을 짓는다: 이름과 자리가 같은 것, 이름과 크기가 같고 가장 가까운 것, 이름이 같고 가장 가까운 것, 이름만 바뀐 것의 차례
 */
import type { Box3 } from 'opencad-viewer3d/types';
import { itemBounds } from 'opencad-viewer3d/bounds';
import type { OrderEdit, OrderSheet } from './assembly';
import { sceneMm } from './display';
import type { ProductNode, StepDoc } from './doc';

/** 단계 하나. parts는 덩이마다의 자리 낱말들 */
export interface HandStep {
  track: number;
  parts: readonly (readonly string[])[];
  note?: string;
}

/** 그물 id → 나무 자리 낱말: 마디 경로와 그 마디의 몇째 그물인지(「0/2/1#0」). 나무에 없는 것은 「#3」 */
export function seatWords(d: Pick<StepDoc, 'products' | 'scene'>): Map<string, string> {
  const out = new Map<string, string>();
  const walk = (n: ProductNode, key: string): void => {
    n.meshIds.forEach((id, k) => void (out.has(id) || out.set(id, `${key}#${k}`)));
    n.children.forEach((c, i) => walk(c, `${key}/${i}`));
  };
  d.products.forEach((n, i) => walk(n, String(i)));
  let k = 0;
  for (const m of d.scene.meshes) if (!out.has(m.id)) out.set(m.id, `#${k++}`);
  return out;
}

/** 워커가 돌려준 차례 → 고칠 목록. ids는 그물의 번호마다의 id */
export const stepsOf = (sheet: OrderSheet, ids: readonly string[], words: ReadonlyMap<string, string>): HandStep[] =>
  sheet.steps.map(({ group, items, note }) => ({ track: group, parts: items.map(({ all }) => all.map((i) => words.get(ids[i]!)!)), ...(note ? { note } : {}) }));
/** 고친 목록 → 워커에 물을 꼴. 그 그물들에 없는 것(숨긴 부품)은 뺀다 */
export function askOf(steps: readonly HandStep[], ids: readonly string[], words: ReadonlyMap<string, string>): OrderEdit {
  const at = new Map(ids.map((id, i) => [words.get(id)!, i]));
  return { steps: steps.map(({ track, parts, note }) => ({ track, ids: parts.flatMap((l) => l.flatMap((w) => at.get(w) ?? [])), ...(note ? { note } : {}) })) };
}

/** 같은 묶음의 이웃한 단계(없으면 -1) */
export function beside(steps: readonly HandStep[], i: number, way: -1 | 1): number {
  for (let j = i + way; j >= 0 && j < steps.length; j += way) if (steps[j]!.track === steps[i]!.track) return j;
  return -1;
}
/** 이웃한 단계와 자리를 바꾼다 */
export function shift(steps: readonly HandStep[], i: number, way: -1 | 1): HandStep[] {
  const j = beside(steps, i, way);
  const out = [...steps];
  if (j >= 0) [out[i], out[j]] = [out[j]!, out[i]!];
  return out;
}
const joined = (a: string | undefined, b: string | undefined): { note?: string } => (a || b ? { note: [a, b].filter(Boolean).join(' / ') } : {});
/** 같은 묶음의 앞 단계와 하나로(적은 말은 이어 적는다) */
export function merge(steps: readonly HandStep[], i: number): HandStep[] {
  const j = beside(steps, i, -1);
  if (j < 0) return [...steps];
  const [a, b] = [steps[j]!, steps[i]!];
  return steps.flatMap((s, k) => (k === j ? [{ track: a.track, parts: [...a.parts, ...b.parts], ...joined(a.note, b.note) }] : k === i ? [] : [s]));
}
/** i 단계의 덩이들(parts의 번호)을 to 단계로. to가 없으면 바로 뒤에 새 단계로. 빈 단계는 없앤다 */
export function move(steps: readonly HandStep[], i: number, which: readonly number[], to?: number): HandStep[] {
  const from = steps[i]!;
  const go = new Set(which);
  const took = from.parts.filter((_, k) => go.has(k));
  if (!took.length || to === i || (to !== undefined && steps[to]?.track !== from.track)) return [...steps];
  const left = { ...from, parts: from.parts.filter((_, k) => !go.has(k)) };
  return steps.flatMap((s, k) => (k === i ? [...(left.parts.length ? [left] : []), ...(to === undefined ? [{ track: from.track, parts: took }] : [])] : k === to ? [{ ...s, parts: [...s.parts, ...took] }] : [s]));
}
/** 단계에 말 적기(빈 글이면 지운다) */
export const write = (steps: readonly HandStep[], i: number, note: string): HandStep[] => steps.map((s, k) => (k === i ? { track: s.track, parts: s.parts, ...(note ? { note } : {}) } : s));
/** 단계 · 덩이 · 말이 모두 같은지 */
export const same = (a: readonly HandStep[] | null, b: readonly HandStep[] | null): boolean => a === b || JSON.stringify(a) === JSON.stringify(b);

// ── 남기고 되읽기 ──
type V3 = [number, number, number];
/** 부품 하나: 자리 낱말, 이름, 상자의 가운데와 크기(mm. 단위를 모르면 파일의 수) */
type Seat = [word: string, name: string, ...at: V3, ...size: V3];
export interface SavedOrder {
  v: 1;
  parts: Seat[];
  /** [묶음, 말, 덩이마다 parts의 번호들…] */
  steps: [number, string, ...number[][]][];
}
function seatsIn(d: Pick<StepDoc, 'products' | 'scene'>): Seat[] {
  const mm = sceneMm(d.scene.units);
  const k = Number.isFinite(mm) ? mm : 1;
  const words = seatWords(d);
  const names = new Map<string, string>();
  const walk = (n: ProductNode): void => {
    for (const id of n.meshIds) if (!names.has(id)) names.set(id, n.name || n.productId);
    n.children.forEach(walk);
  };
  d.products.forEach(walk);
  const short = (v: number): number => Number((v * k).toPrecision(9));
  return d.scene.meshes.map((m): Seat => {
    const { min, max }: Box3 = itemBounds(m);
    const mid = [0, 1, 2].map((c) => short((min[c]! + max[c]!) / 2)) as V3;
    const size = [0, 1, 2].map((c) => short(max[c]! - min[c]!)) as V3;
    return [words.get(m.id)!, names.get(m.id) ?? m.name ?? '', ...mid, ...size];
  });
}
export function pack(steps: readonly HandStep[], d: Pick<StepDoc, 'products' | 'scene'>): SavedOrder {
  const used = new Set(steps.flatMap((s) => s.parts.flat()));
  const parts = seatsIn(d).filter(([w]) => used.has(w));
  const at = new Map(parts.map(([w], i) => [w, i]));
  return { v: 1, parts, steps: steps.map(({ track, parts: l, note }) => [track, note ?? '', ...l.map((x) => x.flatMap((w) => at.get(w) ?? []))]) };
}
const isSeat = (x: unknown): x is Seat => Array.isArray(x) && x.length === 8 && typeof x[0] === 'string' && typeof x[1] === 'string' && x.slice(2).every((v) => Number.isFinite(v));
/** 남긴 것의 꼴이 맞는지 */
export function readable(x: unknown): x is SavedOrder {
  const o = x as Partial<SavedOrder> | null;
  if (!o || typeof o !== 'object' || o.v !== 1 || !Array.isArray(o.parts) || !Array.isArray(o.steps) || !o.steps.length || !o.parts.every(isSeat)) return false;
  const n = o.parts.length;
  const seen = new Set<string>();
  return o.steps.every((s) => {
    if (!Array.isArray(s) || !Number.isInteger(s[0]) || typeof s[1] !== 'string') return false;
    return (s.slice(2) as unknown[]).every((l) => Array.isArray(l) && l.every((i) => {
      const key = `${s[0]} ${i}`;
      if (!Number.isInteger(i) || i < 0 || i >= n || seen.has(key)) return false;
      seen.add(key);
      return true;
    }));
  });
}
/** 같은 자리로 볼 차이(부품 크기의 이 몫, 적어도 mm) */
const NEAR = 1e-3;
const LEAST = 0.01;
/** 짝을 다시 고르는 횟수 */
const TURNS = 8;
/** 남긴 것을 이 문서의 차례로. own은 같은 파일인지(자리 낱말만 본다). lost는 이 문서에 없는 부품들의 이름 */
export function unpack(saved: SavedOrder, d: Pick<StepDoc, 'products' | 'scene'>, own: boolean): { steps: HandStep[]; lost: string[] } {
  const now = seatsIn(d);
  const got = new Map<number, string>();
  if (own) {
    const have = new Set(now.map(([w]) => w));
    saved.parts.forEach(([w], i) => have.has(w) && got.set(i, w));
  } else {
    const free = new Set(now.keys());
    const gap = (a: Seat, b: Seat, from: 2 | 5): number => Math.hypot(...[0, 1, 2].map((c) => (a[from + c] as number) - (b[from + c] as number)));
    const like = (a: Seat, b: Seat, from: 2 | 5): boolean => gap(a, b, from) <= Math.max(LEAST, NEAR * Math.hypot(a[5], a[6], a[7]));
    const still = (a: Seat, b: Seat): boolean => like(a, b, 2) && like(a, b, 5);
    /** 짝이 없는 것끼리 name이 같은 것들 가운데, is가 받는 것에서 가장 가까운 것 */
    const pair = (name: (x: Seat) => string, is: (a: Seat, b: Seat) => boolean): void => {
      const by = new Map<string, number[]>();
      for (const j of free) {
        const l = by.get(name(now[j]!));
        if (l) l.push(j);
        else by.set(name(now[j]!), [j]);
      }
      // 저마다 가장 가까운 것을 고르고, 여럿이 고른 것은 그 가운데 가장 가까운 것이 갖는다. 놓친 것은 남은 것에서 다시 고른다. 몇 번 뒤에는 고르는 차례대로 갖는다(차례가 뒤엉켜도 끝나게)
      let left = [...saved.parts.keys()].filter((i) => !got.has(i));
      for (let turn = 0; left.length; turn++) {
        const won = new Map<number, { i: number; far: number }>();
        const lost: number[] = [];
        for (const i of left) {
          const a = saved.parts[i]!;
          let [best, far] = [-1, Infinity];
          for (const j of by.get(name(a)) ?? []) {
            if (!free.has(j) || (turn >= TURNS && won.has(j)) || !is(a, now[j]!)) continue;
            const g = gap(a, now[j]!, 2) + gap(a, now[j]!, 5) + (now[j]![0] === a[0] ? 0 : 1e-9);
            if (g < far) [best, far] = [j, g];
          }
          if (best < 0) continue;
          const had = won.get(best);
          if (had && had.far <= far) lost.push(i);
          else {
            if (had) lost.push(had.i);
            won.set(best, { i, far });
          }
        }
        for (const [j, { i }] of won) {
          free.delete(j);
          got.set(i, now[j]![0]);
        }
        left = lost;
      }
    };
    // 자리마다 가까운 칸끼리만 견준다: 같은 나사가 수천이어도 모든 짝을 보지 않는다
    const cell = (x: Seat): string => `${x[1]}|${[2, 3, 4, 5, 6, 7].map((c) => Math.round(x[c] as number)).join()}`;
    pair(cell, still);
    pair((x) => x[1], (a, b) => still(a, b));
    // 이름이 같은 다른 부품이 있으면 크기가 같은 것끼리 먼저
    pair((x) => x[1], (a, b) => !!a[1] && like(a, b, 5));
    pair((x) => x[1], (a) => !!a[1]);
    pair(() => '', still);
  }
  const steps = saved.steps.flatMap(([track, note, ...parts]): HandStep[] => {
    const l = parts.map((x) => x.flatMap((i) => got.get(i) ?? [])).filter((x) => x.length);
    return l.length ? [{ track, parts: l, ...(note ? { note } : {}) }] : [];
  });
  // 몸체가 여럿인 부품은 하나로 센다. 몸체 하나라도 남았으면 없어진 것이 아니다
  const seat = (w: string): string => w.replace(/(.)#.*$/, '$1');
  const left = new Set(saved.parts.flatMap(([w], i) => (got.has(i) ? [seat(w)] : [])));
  const lost = new Map(saved.parts.flatMap(([w, name], i) => (got.has(i) || left.has(seat(w)) ? [] : [[seat(w), name] as const])));
  return { steps, lost: [...lost.values()] };
}
