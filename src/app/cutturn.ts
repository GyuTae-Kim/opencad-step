/**
 * 이은 단면을 어디에서 꺾을지(575차 — 순수, DOM 없음. 내보내기 조각): 나란한 평면들이 보이는 부품을 자른 윤곽을 보고 평면의 차례 · 꺾는 축 · 꺾는 자리를 고른다. 사용자는 목록(cutlist.ts)에서 고칠 수 있다.
 *
 * - 윤곽이 꺾이거나 돌아서는 자리(구멍의 벽 · 단 · 부품의 끝)를 평면마다 모은다. 꺾는 자리는 그런 자리 사이의 한가운데이고, 그 평면에만 있는 것이 제 구간에 남는 몫을 평면마다 더해 가장 큰 것을 고른다:
 *   구멍이 많은 평면 하나만 온전히 남기지 않고 평면마다 제 구멍이 보인다
 * - 그 몫이 같으면 사이가 넓은 데서, 차례는 받은 대로를 앞세운다
 * - 꺾는 축은 잘린 자리가 긴 쪽이다. 그쪽으로는 평면마다 다른 것이 없고 다른 쪽으로는 있을 때만 다른 쪽을 쓴다
 */
import { reachAlong, type Turn } from './cutbend';
import { extremes } from './outline';
import { cutBodies, type CutNames, type CutPart, sectionFrame } from './sectioncut';

/** 평면들의 위치(구간 차례)와 꺾는 자리 */
export interface Picked {
  offsets: number[];
  k: 0 | 1;
  at: number[];
}
/** 남는 몫이 평면 하나 치에 반을 넘어야 그 축으로 가를 것이 있는 것이다 */
const HALF = 0.5;
/** 사이 [lo, hi]의 가운데 곁에서 화면에 보일 때 가장 짧은 수(factor는 화면에 보이는 배율) */
function neat(lo: number, hi: number, factor: number): number {
  const mid = ((lo + hi) / 2) * factor;
  for (let e = 2; e > -6; e--)
    for (const m of [1, 0.5]) {
      const step = 10 ** e * m;
      const v = Number((Math.round(mid / step) * step).toPrecision(12));
      if (Math.abs(v - mid) <= Math.abs(hi - lo) * factor * 0.1) return v / factor;
    }
  return mid / factor;
}
/** 가까운 것끼리는 하나로(차례대로) */
const distinct = (list: number[], near: number): number[] => list.sort((a, b) => a - b).filter((v, i, l) => !i || v - l[i - 1]! > near);

/** offsets는 이을 평면들(normal 쪽의 위치). only를 주면 그 축으로만 꺾는다. 일의 양은 평면 수 × (자른 윤곽의 토막 + 꺾을 수 있는 자리) */
export function pickTurns(parts: readonly CutPart[], names: CutNames, mm: number, normal: readonly number[], offsets: readonly number[], factor: number, only?: 0 | 1): Picked {
  const frame = sectionFrame(normal);
  const points = new Map([...new Set(offsets)].map((o) => [o, cutBodies(parts, { normal, offset: o }, names, mm).bodies.flatMap((b) => b.loops.flatMap((l) => l.segs.flatMap(extremes)))]));
  const spread = ([0, 1] as const).map((k) => {
    const list = [...points.values()].flat().map((p) => p[k]);
    return list.reduce((m, v) => Math.max(m, v), -Infinity) - list.reduce((m, v) => Math.min(m, v), Infinity);
  }) as [number, number];
  let found: Picked | null = null;
  for (const k of only === undefined ? (spread[1] > spread[0] ? ([1, 0] as const) : ([0, 1] as const)) : [only]) {
    let best: (Picked & { score: number }) | null = null;
    const [lo, hi] = reachAlong(parts, k ? frame.Y : frame.X);
    // 보이는 부품이 없으면 어디든 차례만 맞게
    const reach = lo < hi ? ([lo, hi] as const) : ([0, offsets.length] as const);
    const near = (reach[1] - reach[0]) * 1e-5;
    const own = new Map([...points].map(([o, list]) => [o, distinct(list.map((p) => p[k]), near)]));
    const all = distinct([...own.values()].flat(), near);
    const gaps = all.slice(1).map((v, i) => [all[i]!, v] as const);
    /** 다른 평면에는 없는 자리들 */
    const lone = new Map([...own].map(([o, l]) => {
      const rest = distinct([...own].flatMap(([x, m]) => (x === o ? [] : m)), near);
      let j = 0;
      return [o, l.filter((v) => {
        while (j < rest.length && rest[j]! < v - near) j++;
        return !(rest[j]! <= v + near);
      })];
    }));
    // 그것들의 가운데 차례로도 놓아 본다
    const heart = new Map([...lone].map(([o, l]) => [o, l.reduce((n, v) => n + v, 0) / l.length]));
    const planes = [...lone.values()].filter((l) => l.length).length;
    const orders = [[...offsets], ...([...heart.values()].some(Number.isNaN) ? [] : [[...offsets].sort((a, b) => heart.get(a)! - heart.get(b)!)])];
    for (const order of orders) {
      const n = order.length;
      let at = order.slice(1).map((_, i) => reach[0] + ((reach[1] - reach[0]) * (i + 1)) / n);
      let kept = 0;
      if (gaps.length >= n - 1) {
        /** 틈마다 그보다 앞에 있는 몫(그 평면의 것 모두가 1) */
        const before = order.map((o) => {
          const l = lone.get(o)!;
          let j = 0;
          return gaps.map(([, hi]) => {
            while (j < l.length && l[j]! < hi - near) j++;
            return j / (l.length || 1);
          });
        });
        const wide = gaps.map(([lo, hi]) => ((hi - lo) / (all[all.length - 1]! - all[0]!)) * 1e-6);
        // 앞의 b개 평면까지 놓고 틈 g에서 꺾을 때 남는 가장 많은 수와, 그 앞에서 꺾은 틈
        const from: number[][] = [];
        let score = gaps.map((_, g) => before[0]![g]! + wide[g]!);
        for (let b = 1; b < n - 1; b++) {
          let [top, where] = [-Infinity, -1];
          from.push([]);
          score = gaps.map((_, g) => {
            const v = top + before[b]![g]! + wide[g]!;
            from[b - 1]!.push(where);
            const here = score[g]! - before[b]![g]!;
            if (here > top) [top, where] = [here, g];
            return v;
          });
        }
        const last = lone.get(order[n - 1]!)!.length ? 1 : 0;
        let g = 0;
        const end = (i: number): number => score[i]! + last - before[n - 1]![i]!;
        gaps.forEach((_, i) => {
          if (end(i) > end(g) + 1e-12) g = i;
        });
        kept = end(g);
        const picks = [g];
        for (let b = n - 3; b >= 0; b--) picks.unshift(from[b]![picks[0]!]!);
        at = picks.map((i) => neat(...gaps[i]!, factor));
      }
      const score = kept / (planes || 1);
      if (!best || score > best.score + 1e-3) best = { score, offsets: order, k, at };
    }
    const { score, ...got } = best!;
    if (!found || score > HALF) found = got;
    if (score > HALF) break;
  }
  return found!;
}
/** 고른 것 → 목록에 적을 꺾는 자리들 */
export const turnsOf = ({ offsets, at }: Pick<Picked, 'offsets' | 'at'>): Turn[] => at.map((v, i) => ({ at: v, offset: offsets[i + 1]! }));
