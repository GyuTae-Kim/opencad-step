/**
 * 591차: 끼움 표(src/app/fits.ts)를 답을 손으로 아는 합성 조립으로 견주는 도우미(실제 CAD 파일 아님). 부품을 놓고 저장한 STEP을 앱의 길로 다시 읽어 찾은 짝을 한 줄 글로 적는다
 */
import { findFits, type FitResult } from '../src/app/fits';
import { fitAsk } from '../src/app/fittable';
import { load, Moved } from './centercheck';
import { type Bore, BOTTOM, box, drilled, hexa, TOP } from './holeText';
import { cross, rng, unit, type V } from './projectcheck';
import { extrude, pts, rect, rev, revolve, slot, turned, type Seg } from './solids';
import type { P3 } from './stepText';

export const n4 = (v: number): string => String(Number(v.toFixed(4)) + 0);

/** 조립 하나를 짓는 글쓴이: 부품을 만들어 자리에 놓는다 */
export class Kit {
  readonly w = new Moved();
  readonly ctx: number;
  private readonly kids: { p: ReturnType<Moved['product']>; at: number }[] = [];
  readonly names: string[] = [];
  constructor(unit: 'mm' | 'inch' = 'mm') {
    this.ctx = this.w.context(unit);
  }
  part(name: string, solid: (w: Moved) => number): { name: string; p: ReturnType<Moved['product']> } {
    return { name, p: this.w.product(name, [solid(this.w)], this.ctx) };
  }
  put({ name, p }: ReturnType<Kit['part']>, at: P3 = [0, 0, 0], z: P3 = [0, 0, 1], x: P3 = [1, 0, 0]): this {
    this.kids.push({ p, at: this.w.ax2(at, z, x) });
    this.names.push(name);
    return this;
  }
  /** 만들어 바로 놓기 */
  add(name: string, solid: (w: Moved) => number, at?: P3, z?: P3, x?: P3): this {
    return this.put(this.part(name, solid), at, z, x);
  }
  load(): ReturnType<typeof load> {
    const root = this.w.product('조립', this.kids.map((k) => k.at), this.ctx, 'SHAPE_REPRESENTATION');
    this.kids.forEach(({ p, at }, i) => this.w.place(root, p, at, `자리-${i}`));
    return load(this.w);
  }
}

/** 바닥이 z = 0인 원기둥 · 통 · 볼트(자루 끝이 0, 머리는 자루 위) */
export const rod = (r: number, h: number) => (w: Moved): number => revolve(w, pts([0, 0], [r, 0], [r, h], [0, h]));
export const tube = (r: number, R: number, h: number) => (w: Moved): number => revolve(w, pts([r, 0], [R, 0], [R, h], [r, h]));
export const bolt = (r: number, l: number, R: number, h: number) => (w: Moved): number => revolve(w, pts([0, 0], [r, 0], [r, l], [R, l], [R, l + h], [0, l + h]));
/** (r, z) 단면을 돌린 것 */
export const round = (...p: [number, number][]) => (w: Moved): number => revolve(w, pts(...p));
/** 가운데가 원점인 네모판에 뚫은 구멍들 */
export const plate = (size: P3, ...bores: Bore[]) => (w: Moved): number => drilled(w, size, bores.map(([x, y, p]): Bore => [x + size[0] / 2, y + size[1] / 2, p]), [-size[0] / 2, -size[1] / 2]);
export const through = (r: number, h: number): Seg[] => pts([r, h], [r, 0]);

/** 찾은 짝마다 한 줄: 「볼트→판 8/9」에 어긋남 · 기울기 · 길이가 있으면 덧붙인다. 맞댄 구멍은 「판=판」 */
export function lines({ list }: FitResult, names: readonly string[]): string[] {
  return list
    .map((x) => {
      const pin = x.kind === 'pin';
      const swap = !pin && (names[x.a]! > names[x.b]! || (names[x.a] === names[x.b] && x.da > x.db));
      const [a, b, da, db] = swap ? [x.b, x.a, x.db, x.da] : [x.a, x.b, x.da, x.db];
      return `${names[a]}${pin ? '→' : '='}${names[b]} ${n4(da)}/${n4(db)}${n4(x.off) === '0' ? '' : ` 어긋남 ${n4(x.off)}`}${n4(x.tilt) === '0' ? '' : ` 기울기 ${n4(x.tilt)}`}${pin ? ` 길이 ${n4(x.len)}` : ''}${x.slot ? ' 장공' : ''}${x.half ? ' 반쪽' : ''}`;
    })
    .sort();
}
export function fitsOf(k: Kit): FitResult & { said: string[] } {
  const d = k.load();
  const { ask, ids } = fitAsk(d, () => true);
  const r = findFits(...(structuredClone([ask.shapes, ask.seats]) as [typeof ask.shapes, typeof ask.seats]));
  const at = d.scene.meshes.map((m) => m.id);
  return { ...r, said: lines(r, ids.map((id) => k.names[at.indexOf(id)]!)) };
}

/** 있어야 할 짝 하나: 만든 쪽의 표에서 손셈한 값 */
export interface Want {
  kind: 'pin' | 'holes';
  a: string;
  b: string;
  da: number;
  db: number;
  off: number;
  tilt: number;
  len?: number;
}
/** 구멍 판 하나의 그 자리: 가운데에서 비켜난 만큼과, 볼트가 지나는(또는 비어 있는) 구멍의 반지름 */
interface Seat {
  part: string;
  r: number;
  d: [number, number];
  z0: number;
  z1: number;
  /** 옆으로 긴 장공이면 가운데 선의 반 길이(x 쪽) */
  slot?: number;
  /** 입구가 아닌 끝 */
  shut?: 'lo' | 'hi';
}
export interface Built {
  d: ReturnType<typeof load>;
  names: string[];
  want: Want[];
  /** 구멍 지름의 반보다 가늘게 지은 축의 수 */
  loose: number;
  what: Set<string>;
  s: number;
}
const CELLS = ['볼트', '빈 구멍', '부싱', '베어링', '장공', '큰 구멍', '단 축', '올려놓음', '기운 축', '안쪽 홈', '반쪽 집', '깎은 축', '토막'] as const;

/**
 * seed의 무작위 조립. 판 하나 ~ 넷을 틈을 두거나 맞대어 쌓고, 칸(40 간격)마다 표에서 고른 것을 끼운다: 판마다의 구멍 반지름 · 비켜난 만큼, 축의 반지름 · 높이. 답은 그 표에서 바로 적는다(앱의 찾기를 부르지 않는다).
 * 온 조립의 자세 · 자리 · 단위 · 거울에 비친 판 · 원기둥을 적는 꼴 · 부품을 놓는 차례도 함께 바꾼다
 */
export function randomFits(seed: number, only?: (typeof CELLS)[number]): Built {
  const R = rng(seed * 7919);
  const pick = <T>(l: readonly T[]): T => l[Math.floor(R() * l.length)]!;
  const inch = seed % 5 === 4;
  const s = inch ? 0.05 : 1;
  const what = new Set<string>([inch ? 'inch' : 'mm']);
  const num = (a: number, b: number): number => Number(((a + (b - a) * R()) * s).toFixed(inch ? 5 : 3));
  const k = new Kit(inch ? 'inch' : 'mm');
  if (!inch) k.w.form = pick(['', '', '', '돌출', '회전', 'B-스플라인'] as const);
  const want: Want[] = [];
  let loose = 0;
  // 온 조립의 자세와 자리
  const free = R() < 0.4;
  if (free) what.add('기운 자세');
  const z = free ? unit([R() - 0.5, R() - 0.5, R() - 0.5].map((v) => Number(v.toFixed(3)))) : pick<V>([[0, 0, 1], [0, 0, -1], [1, 0, 0], [0, 1, 0]]);
  const x = unit(cross(z, Math.abs(z[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0]));
  const y = cross(z, x);
  const far = seed % 7 === 3 ? 40_000 * s : 0;
  if (far) what.add('먼 자리');
  const o: V = [far + num(-50, 50), num(-50, 50) - far, num(-50, 50)];
  const at = (p: readonly number[]): P3 => [0, 1, 2].map((i) => o[i]! + x[i]! * p[0]! + y[i]! * p[1]! + z[i]! * p[2]!) as P3;
  const way = (p: readonly number[]): P3 => [0, 1, 2].map((i) => x[i]! * p[0]! + y[i]! * p[1]! + z[i]! * p[2]!) as P3;
  const jobs: (() => void)[] = [];
  /** 판의 좌표(가운데가 칸의 축)에 놓기. 축은 dir을 준다 */
  const put = (name: string, solid: (w: Moved) => number, p: readonly number[], dir: readonly number[] = [0, 0, 1], side: readonly number[] = [1, 0, 0]): void => void jobs.push(() => k.add(name, solid, at(p), way(dir), way(side)));
  /** 옆으로 비켜난 만큼(most는 mm로 적은 가장 먼 거리) */
  const shift = (most: number): [number, number] => {
    if (R() < 0.45) return [0, 0];
    const [t, l] = [R() * 2 * Math.PI, num(0.02, most)];
    return [Number((l * Math.cos(t)).toFixed(6)), Number((l * Math.sin(t)).toFixed(6))];
  };
  const far2 = (p: readonly number[], q: readonly number[]): number => Math.hypot(p[0]! - q[0]!, p[1]! - q[1]!);

  // 판들: 두께와 아래 판까지의 틈(맞댐 · 조금 · 많이)
  const layers = 1 + Math.floor(R() * 4);
  const decks: { z0: number; z1: number; name: string; bores: { x: number; y: number; prof: Seg[] }[]; loops: Seg[][] }[] = [];
  for (let i = 0, h = 0; i < layers; i++) {
    const g = i ? pick([0, 0, 0, num(0.2, 1), 30 * s]) : 0;
    if (g > 20 * s) what.add('멀리 떨어진 판');
    else if (g) what.add('조금 뜬 판');
    const t = num(6, 16);
    decks.push({ z0: h + g, z1: h + g + t, name: `판${i + 1}`, bores: [], loops: [] });
    h += g + t;
  }
  const top = decks[layers - 1]!.z1;
  // 다른 꼴의 원기둥은 길이가 ±99로 정해져 있다
  if (top > 80) k.w.form = '';
  if (k.w.form) what.add('다른 꼴의 원기둥');
  const cells = 1 + Math.floor(R() * 4);
  /** 축 a가 자리들을 지나는 짝 */
  const pin = (a: string, r: number, d: readonly number[], q: Seat, len = q.z1 - q.z0): void => void want.push({ kind: 'pin', a, b: q.part, da: 2 * r, db: 2 * q.r, off: q.slot ? Math.hypot(Math.max(0, Math.abs(d[0]! - q.d[0]) - q.slot), d[1]! - q.d[1]) : far2(d, q.d), tilt: 0, len });
  /** 쌓인 차례의 구멍들: 맞댔거나 구멍 반지름보다 가깝거나(through면 거리와 상관없이) */
  const stack = (l: readonly Seat[], through: (p: Seat, q: Seat) => boolean): void => {
    for (let i = 0; i + 1 < l.length; i++) {
      const [p, q] = [l[i]!, l[i + 1]!];
      const least = Math.min(p.r, q.r);
      const off = p.slot || q.slot ? slotted(p, q) : far2(p.d, q.d);
      if (off >= least || p.part === q.part) continue;
      if (through(p, q) || (q.z0 - p.z1 < least && p.shut !== 'hi' && q.shut !== 'lo')) want.push({ kind: 'holes', a: p.part, b: q.part, da: 2 * p.r, db: 2 * q.r, off, tilt: 0 });
    }
  };
  /** 가로로 긴 장공과 원 · 장공 */
  const slotted = (p: Seat, q: Seat): number => Math.hypot(Math.max(0, Math.abs(p.d[0] - q.d[0]) - (p.slot ?? 0) - (q.slot ?? 0)), p.d[1] - q.d[1]);
  const hole = (r: number, i: number): Seg[] => pts([r, decks[i]!.z1 - decks[i]!.z0], [r, 0]);

  for (let c = 0; c < cells; c++) {
    const X = 40 * s * c;
    const kind = only ?? pick(CELLS);
    what.add(kind);
    const drill = (i: number, r: number, d: [number, number], prof = hole(r, i), more: Partial<Seat> = {}): Seat => {
      const D = decks[i]!;
      D.bores.push({ x: X + d[0], y: d[1], prof });
      return { part: D.name, r, d, z0: D.z0, z1: D.z1, ...more };
    };
    const all = decks.map((_, i) => i);
    if (kind === '볼트' || kind === '장공') {
      const r = num(2, 4);
      const e = shift(1);
      const lone = kind === '장공' ? Math.floor(R() * layers) : -1;
      const tapped = layers > 1 && R() < 0.4;
      const seats: Seat[] = [];
      let sunk = 0;
      const [head, high] = [Number((1.6 * r).toFixed(5)), Number((1.1 * r).toFixed(5))];
      for (const i of all) {
        const D = decks[i]!;
        if (i === lone) {
          const l = num(2, 5);
          const R0 = r + num(0.05, 1);
          const d = shift(0.8);
          D.loops.push(slot(2 * l, R0).map(({ p, arc }) => ({ p: [p[0] + X + d[0], p[1] + d[1]], ...(arc ? { arc: [arc[0] + X + d[0], arc[1] + d[1], arc[2]] as [number, number, boolean] } : {}) })));
          seats.push({ part: D.name, r: R0, d, z0: D.z0, z1: D.z1, slot: l });
        } else if (!i && tapped) {
          // 나사 구멍: 골지름으로 그려 볼트와 지름이 겹친다. 밑은 뚫지 않는다
          const t = D.z1 - D.z0;
          const r0 = Number((0.85 * r).toFixed(5));
          const deep = Number((t * 0.7).toFixed(5));
          what.add('나사 구멍');
          seats.push({ ...drill(i, r0, [0, 0], pts([r0, t], [r0, t - deep], [0, t - deep - r0 / 2])), z0: D.z1 - deep, shut: 'lo' });
        } else {
          const R0 = r + (R() < 0.15 ? 0 : num(0.05, 1));
          // 볼트가 비켜난 것까지 더해도 두 축이 서로의 원 안에 있게
          const d = shift((0.9 * r) / s - 1);
          if (i === layers - 1 && R() < 0.4) {
            // 머리가 드는 카운터보어
            what.add('카운터보어');
            const t = D.z1 - D.z0;
            const Rb = head + num(0.2, 1) + Math.hypot(...d) + Math.hypot(...e);
            sunk = Number((t * 0.45).toFixed(5));
            seats.push({ ...drill(i, R0, d, pts([Rb, t], [Rb, t - sunk], [R0, t - sunk], [R0, 0])), z1: D.z1 - sunk });
            const q: Seat = { part: D.name, r: Rb, d, z0: D.z1 - sunk, z1: D.z1 };
            pin(`볼트${c}`, head, e, q, Math.min(sunk, high));
          } else seats.push(drill(i, R0, d));
        }
      }
      if (tapped) e.splice(0, 2, 0, 0), want.forEach((w) => w.a === `볼트${c}` && (w.off = Math.hypot(...seats[layers - 1]!.d)));
      const under = top - sunk;
      let foot = tapped ? seats[0]!.z0 + 0.5 * s : -8 * s;
      const rings: Seat[] = [];
      if (!sunk && R() < 0.5) {
        what.add('와셔');
        const [t, d, ri] = [num(1, 2), shift(0.5), r + num(0.05, 0.4)];
        put(`와셔${c}`, tube(ri, head + s, t), [X + d[0], d[1], top]);
        rings.push({ part: `와셔${c}`, r: ri, d, z0: top, z1: top + t });
      }
      const seat = under + rings.reduce((n, q) => n + q.z1 - q.z0, 0);
      const low: Seat[] = [];
      if (!tapped && R() < 0.6) {
        what.add('너트');
        const [t, ri] = [num(4, 6), pick([r, Number((0.86 * r).toFixed(5))])];
        put(`너트${c}`, tube(ri, head, t), [X + e[0], e[1], -t]);
        low.push({ part: `너트${c}`, r: ri, d: [...e], z0: -t, z1: 0 });
      }
      foot = Number(foot.toFixed(6));
      put(`볼트${c}`, bolt(r, seat - foot, head, high), [X + e[0], e[1], foot]);
      const row = [...low, ...seats, ...rings];
      for (const q of row) pin(`볼트${c}`, r, e, q, Math.min(q.z1, seat) - Math.max(q.z0, foot));
      stack(row, () => true);
    } else if (kind === '빈 구멍' || kind === '큰 구멍') {
      const big = kind === '큰 구멍';
      const row: Seat[] = [];
      for (const i of all) {
        const t = decks[i]!.z1 - decks[i]!.z0;
        const r = big ? num(14, 15) : num(2, 5);
        const d = big ? shift(1) : shift((0.8 * r) / s);
        const how = big ? 0 : R();
        if (how > 0.85) {
          what.add('구멍 없는 판');
          row.push({ part: '', r: 0, d: [0, 0], z0: 0, z1: 0 });
        } else if (how > 0.7) {
          // 위에서 판 막힌 구멍
          what.add('막힌 구멍');
          const deep = Number((t * 0.8).toFixed(5));
          row.push(drill(i, r, d, pts([r, t], [r, t - deep], [0, t - deep]), { shut: 'lo' }));
        } else if (how > 0.55) {
          what.add('모따기');
          const q = Number((0.15 * r).toFixed(5));
          row.push(drill(i, r, d, pts([r + q, t], [r, t - q], [r, q], [r + q, 0])));
        } else row.push(drill(i, r, d));
      }
      for (let i = 0, from = 0; i <= row.length; i++)
        if (i === row.length || !row[i]!.part) {
          stack(row.slice(from, i), () => false);
          from = i + 1;
        }
      if (big) {
        const r = num(2, 3);
        if (R() < 0.5) {
          // 한가운데를 지나는 가는 축: 가늘다고 센다. 맞댄 구멍은 그대로이고, 축이 이은 것으로 치지 않는다
          what.add('가는 축');
          put(`핀${c}`, rod(r, top + 10 * s), [X, 0, -5 * s]);
          loose += layers;
        } else for (const [px, py] of [[7, 0], [-5, 6], [-3, -7]]) put(`핀${c}`, rod(r, top + 10 * s), [X + px! * s, py! * s, -5 * s]);
      }
    } else if (kind === '부싱' || kind === '베어링') {
      const r = num(3, 5);
      const e = shift(0.3);
      const on = new Set(all.filter(() => R() < 0.6));
      if (!on.size) on.add(0);
      const row: Seat[] = [];
      for (const i of all) {
        const D = decks[i]!;
        const t = D.z1 - D.z0;
        if (!on.has(i)) {
          const R0 = r + num(0.1, 1);
          const d = shift((0.8 * r) / s);
          const q = drill(i, R0, d);
          pin(`축${c}`, r, e, q);
          row.push(q);
          continue;
        }
        const d = shift(0.8);
        // 끼운 고리들: 안지름 · 바깥지름이 차례로 커진다
        const n = kind === '부싱' ? 1 : 2;
        const l = R() < 0.5 ? t : Number((t * 0.7).toFixed(5));
        if (l < t) what.add('짧은 부싱');
        let [name, ro, od]: [string, number, [number, number]] = [`축${c}`, r, e];
        for (let q = 0; q < n; q++) {
          const ri = Number((ro + (q ? 0.25 * ro : pick([0, num(0.01, 0.3), -0.004 * s]))).toFixed(6));
          const out = Number((ri * 1.25).toFixed(6));
          const m = `고리${c}${i}${q}`;
          const own = q ? d : ([...e] as [number, number]);
          put(m, tube(ri, out, l), [X + own[0], own[1], D.z0]);
          const ring: Seat = { part: m, r: ri, d: own, z0: D.z0, z1: D.z0 + l };
          pin(name, ro, od, ring);
          if (!q) row.push(ring);
          [name, ro, od] = [m, out, own];
        }
        const R0 = Number((ro + pick([0, num(0.01, 0.3), -0.004 * s])).toFixed(6));
        const q = drill(i, R0, d);
        pin(name, ro, od, q, l);
      }
      put(`축${c}`, rod(r, top + 10 * s), [X + e[0], e[1], -5 * s]);
      stack(row, () => true);
    } else if (kind === '단 축') {
      const small = num(2, 4);
      const big = small + num(1, 2);
      const e = shift(0.4);
      const turnAt = Math.floor(R() * layers);
      const shoulder = decks[turnAt]!.z1;
      const row = all.map((i) => {
        const r = i <= turnAt ? small : big;
        const q = drill(i, r + num(0.05, 0.9), shift((0.7 * r) / s));
        pin(`축${c}`, r, e, q);
        return q;
      });
      put(`축${c}`, round([0, -5 * s], [small, -5 * s], [small, shoulder], [big, shoulder], [big, top + 5 * s], [0, top + 5 * s]), [X + e[0], e[1], 0]);
      stack(row, () => true);
    } else if (kind === '올려놓음') {
      const r = num(2, 5);
      const row = all.map((i) => drill(i, r + num(0, 0.4), [0, 0]));
      put(`축${c}`, rod(Number((r * pick([0.9, 1.5])).toFixed(5)), 12 * s), [X, 0, top]);
      stack(row, () => false);
    } else if (kind === '기운 축') {
      const r = num(3, 5);
      const deg = Number((0.1 + 1.9 * R()).toFixed(3));
      const [t, u] = [(deg * Math.PI) / 180, R() * 2 * Math.PI];
      const lean: V = [Math.sin(t) * Math.cos(u), Math.sin(t) * Math.sin(u), Math.cos(t)];
      const i = Math.floor(R() * layers);
      const D = decks[i]!;
      const mid = (D.z0 + D.z1) / 2;
      const h = (D.z1 - D.z0) / 2;
      const d: [number, number] = [0, 0];
      const q = drill(i, r + num(0.3, 1), d);
      // 다른 판에는 닿지 않게 그 판의 위아래로 0.1씩만 나간 토막
      const l = 2 * h + 0.2 * s;
      put(`축${c}`, rod(r, l / Math.cos(t)), [X - (lean[0] * (l / 2)) / lean[2], -(lean[1] * (l / 2)) / lean[2], mid - l / 2], lean, unit(cross([0, 1, 0], lean)));
      want.push({ kind: 'pin', a: `축${c}`, b: q.part, da: 2 * r, db: 2 * q.r, off: h * Math.tan(t), tilt: deg, len: 2 * h });
    } else if (kind === '안쪽 홈') {
      const r = num(3, 6);
      const e = shift(0.2);
      const row = all.map((i) => {
        const t = decks[i]!.z1 - decks[i]!.z0;
        const R0 = r + num(0.05, 0.4);
        const [a, b] = [Number((0.4 * t).toFixed(5)), Number((0.6 * t).toFixed(5))];
        const q = drill(i, R0, [0, 0], pts([R0, t], [R0, b], [R0 + 1.5 * s, b], [R0 + 1.5 * s, a], [R0, a], [R0, 0]));
        pin(`축${c}`, r, e, q, t - (b - a));
        return q;
      });
      put(`축${c}`, rod(r, top + 10 * s), [X + e[0], e[1], -5 * s]);
      stack(row, () => true);
    } else if (kind === '반쪽 집') {
      const r = num(4, 7);
      const R0 = r + num(0.02, 0.3);
      const l = num(8, 14);
      const e = shift(0.2);
      const z0 = top + 3 * s;
      const w0 = 12 * s;
      const half = (w: Moved): number => extrude(w, [[{ p: [-w0, 0] }, { p: [-w0, -w0] }, { p: [w0, -w0] }, { p: [w0, 0] }, { p: [R0, 0], arc: [0, 0, false] }, { p: [-R0, 0] }]], 0, l);
      put(`집${c}`, half, [X, 0, z0]);
      put(`집${c}`, half, [X, 0, z0], [0, 0, 1], [-1, 0, 0]);
      put(`축${c}`, rod(r, l + 2 * s), [X + e[0], e[1], z0 - s]);
      for (let q = 0; q < 2; q++) pin(`축${c}`, r, e, { part: `집${c}`, r: R0, d: [0, 0], z0, z1: z0 + l });
    } else if (kind === '깎은 축') {
      const r = num(4, 6);
      const cut = r * (0.3 + 0.5 * R());
      const a = Math.sqrt(r * r - cut * cut);
      const row = all.map((i) => {
        const q = drill(i, r + num(0.02, 0.5), shift(0.5));
        pin(`축${c}`, r, [0, 0], q);
        return q;
      });
      put(`축${c}`, (w) => extrude(w, [[{ p: [cut, a], arc: [0, 0, true] }, { p: [cut, -a] }]], -5 * s, top + 5 * s), [X, 0, 0]);
      stack(row, () => true);
    } else {
      // 귀를 둥글린 토막이 주머니에
      const [a, b, r] = [num(8, 10), num(6, 9), num(2, 4)];
      const box = (m: number): Seg[] => [[-a - m, -b - m, 1, 1], [a + m, -b - m, -1, 1], [a + m, b + m, -1, -1], [-a - m, b + m, 1, -1]].flatMap(([px, py, ux, uy], i): Seg[] => {
        const c0: [number, number] = [px! + ux! * (r + m), py! + uy! * (r + m)];
        const [p, q]: [number, number][] = i % 2 ? [[c0[0], py!], [px!, c0[1]]] : [[px!, c0[1]], [c0[0], py!]];
        return [{ p, arc: [...c0, true] }, { p: q }];
      });
      const g = num(0.05, 0.3);
      const z0 = top + 2 * s;
      put(`주머니${c}`, (w) => extrude(w, [rect(-16 * s, -14 * s, 16 * s, 14 * s), rev(box(g))], 0, 8 * s, 3 * s), [X, 0, z0]);
      put(`토막${c}`, (w) => extrude(w, [box(0)], 0, 9 * s), [X, 0, z0 + 3 * s]);
    }
  }

  // 판을 만든다: 거울에 비춰 놓을 판은 뒤집어 그린다
  const flips = new Set<string>();
  decks.forEach((D, i) => {
    const t = D.z1 - D.z0;
    const flip = seed % 3 === i % 3 && R() < 0.5;
    if (flip) flips.add(D.name), what.add('거울에 비친 판');
    const m = flip ? -1 : 1;
    const [x0, x1] = [-20 * s, (40 * cells - 20) * s];
    put(
      D.name,
      (w) => {
        const [a, b] = flip ? [-x1, -x0] : [x0, x1];
        if (D.loops.length) {
          // 장공이 있는 판은 돌출로: 다른 구멍은 관통 원만 있을 때 고리로, 단이 있으면 칸을 나눈 판으로
          return slotPlate(w, [a, -20 * s, b, 20 * s], t, D.loops.map((l) => rev(flip ? rev(l.map(({ p, arc }) => ({ p: [-p[0], p[1]] as [number, number], ...(arc ? { arc: [-arc[0], arc[1], !arc[2]] as [number, number, boolean] } : {}) }))) : l)), D.bores.map((q): Bore => [m * q.x, q.y, q.prof]));
        }
        return drilled(w, [b - a, 40 * s, t], D.bores.map((q): Bore => [m * q.x - a, q.y + 20 * s, q.prof]), [a, -20 * s]);
      },
      [0, 0, D.z0],
    );
  });
  // 놓는 차례를 섞는다
  for (let i = jobs.length - 1; i > 0; i--) {
    const j = Math.floor(R() * (i + 1));
    [jobs[i], jobs[j]] = [jobs[j]!, jobs[i]!];
  }
  for (const j of jobs) j();
  const d = k.load();
  d.scene.meshes.forEach((m, i) => {
    if (!flips.has(k.names[i]!)) return;
    const M = [...m.matrix!];
    for (let q = 0; q < 3; q++) M[q] = -M[q]!;
    m.matrix = Float64Array.from(M);
  });
  return { d, names: k.names, want, loose, what, s };
}

/** 장공(안쪽 고리)과 회전면 구멍이 함께 난 판 */
function slotPlate(w: Moved, [x0, y0, x1, y1]: readonly [number, number, number, number], t: number, loops: readonly Seg[][], bores: readonly Bore[]): number {
  const [top, bottom]: [number[][], number[][]] = [[], []];
  const faces: number[] = [];
  for (const L of loops) {
    const at = (i: number, z: number): P3 => [...L[i % L.length]!.p, z];
    const n = L.length;
    const [B, T] = [0, t].map((z) => L.map((_, i) => w.vertex(at(i, z)))) as [number[], number[]];
    const curve = (i: number, z: number, V: number[]): [number, boolean] => {
      const { arc, p } = L[i]!;
      const j = (i + 1) % n;
      if (!arc) return [w.edge(V[i]!, V[j]!, w.line(at(i, z), at(j, z))), true];
      return [w.edge(V[arc[2] ? i : j]!, V[arc[2] ? j : i]!, w.circle([arc[0], arc[1], z], Math.hypot(p[0] - arc[0], p[1] - arc[1]))), arc[2]];
    };
    const [eb, et] = [L.map((_, i) => curve(i, 0, B)), L.map((_, i) => curve(i, t, T))];
    const up = L.map((_, i) => w.edge(B[i]!, T[i]!, w.line(at(i, 0), at(i, t))));
    bottom.push([...eb].reverse().map(([e, f]) => w.oe(e, !f)));
    top.push(et.map(([e, f]) => w.oe(e, f)));
    L.forEach(({ arc, p }, i) => {
      const j = (i + 1) % n;
      const q = L[j]!.p;
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const surf = arc ? w.add('CYLINDRICAL_SURFACE', `'',#${w.ax2([arc[0], arc[1], 0])},${Math.hypot(p[0] - arc[0], p[1] - arc[1])}`) : w.plane(at(i, 0), [(q[1] - p[1]) / l, -(q[0] - p[0]) / l, 0], [0, 0, 1]);
      faces.push(w.face([w.bound(w.loop([w.oe(...eb[i]!), w.oe(up[j]!, true), w.oe(et[i]![0], !et[i]![1]), w.oe(up[i]!, false)]))], surf, arc ? arc[2] : true));
    });
  }
  for (const [bx, by, prof] of bores) {
    const q = turned(w, prof, [bx, by], true);
    faces.push(...q.faces);
    top.push([w.oe(q.ring[0]!, false)]);
    const last = q.ring[prof.length - 1]!;
    if (last) bottom.push([w.oe(last, true)]);
  }
  return w.solid([...hexa(w, box(x0, y0, 0, x1, y1, t), { [TOP]: top, [BOTTOM]: bottom }), ...faces], '');
}

/** 찾은 것과 있어야 할 것을 하나씩 맞춘다: 놓친 것 · 헛짝 · 값이 다른 것 */
export function compareFits({ d, names, want, loose, s }: Built): { bad: string[]; pins: number; holes: number } {
  const { ask, ids } = fitAsk(d, () => true);
  const r = findFits(...(structuredClone([ask.shapes, ask.seats]) as [typeof ask.shapes, typeof ask.seats]));
  const at = d.scene.meshes.map((m) => m.id);
  const nameOf = (i: number): string => names[at.indexOf(ids[i]!)]!;
  const got = r.list.map((q): Want => ({ kind: q.kind, a: nameOf(q.a), b: nameOf(q.b), da: q.da, db: q.db, off: q.off, tilt: q.tilt, ...(q.kind === 'pin' ? { len: q.len } : {}) }));
  const say = (q: Want): string => `${q.a}${q.kind === 'pin' ? '→' : '='}${q.b} ${n4(q.da / s)}/${n4(q.db / s)} 어긋남 ${n4(q.off / s)} 기울기 ${n4(q.tilt)}${q.len === undefined ? '' : ` 길이 ${n4(q.len / s)}`}`;
  // 원점에서 먼 조립은 글로 적은 자리의 끝자리까지만 같다
  const near = (p: number, q: number): boolean => Math.abs(p - q) <= 2e-4 * s;
  const fit = (p: Want, q: Want): boolean => p.a === q.a && p.b === q.b && near(p.da, q.da) && near(p.db, q.db) && near(p.off, q.off) && Math.abs(p.tilt - q.tilt) < 2e-3 && (p.len === undefined || near(p.len, q.len!));
  const left = [...got];
  const bad: string[] = [];
  for (const q of want) {
    const back: Want = { ...q, a: q.b, b: q.a, da: q.db, db: q.da };
    const i = left.findIndex((p) => p.kind === q.kind && (fit(p, q) || (q.kind === 'holes' && fit(p, back))));
    if (i < 0) bad.push(`놓침 ${say(q)}`);
    else left.splice(i, 1);
  }
  for (const q of left) bad.push(`헛짝 ${say(q)}`);
  if (r.loose !== loose) bad.push(`가는 축 ${r.loose} ≠ ${loose}`);
  if (r.unread) bad.push(`못 읽은 부품 ${r.unread}`);
  return { bad, pins: want.filter((q) => q.kind === 'pin').length, holes: want.filter((q) => q.kind === 'holes').length };
}
