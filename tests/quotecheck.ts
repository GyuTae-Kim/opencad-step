/**
 * 592차: 가공 견적(src/app/stock.ts · quote.ts)을 표에서 짓는 합성 부품(실제 CAD 파일 아님)으로 견주는 도우미. 부품마다 소재의 꼴 · 크기 · 부피 · 겉넓이 · 자르는 길이 · 구멍 · 굽힘의 답을 만든 쪽의 표에서
 * 손셈하고, 저장한 STEP을 앱의 길로 다시 읽어 셈한 줄과 맞춘다. 앱의 셈은 쓰지 않는다
 */
import { readHoles } from '../src/app/pitch';
import { type Prices, priced, quoteRows, type QuoteRow, stockAsk } from '../src/app/quote';
import { readSheet } from '../src/app/sheetmetal';
import { readStock, type StockAnswer, type StockForm } from '../src/app/stock';
import { bentStock } from '../src/app/tubes';
import { stepToScene } from '../src/index';
import { stepEdgeIndex, stepFaceIndex, stepProducts } from '../src/app/doc';
import { type Side, slope, stacked } from './cellText';
import { Moved } from './centercheck';
import { type Bore, drilled } from './holeText';
import { cross, rng, unit, type V } from './projectcheck';
import { type Bend, flatAnswer, foldSheet, line as straight, type Panel, rectangle } from './sheetText';
import { extrude, pts, rect, rev, revolve, slot, type Seg } from './solids';
import type { P3 } from './stepText';

type P2 = [number, number];
/** 만든 쪽의 답(그 파일의 길이 단위로) */
export interface Want {
  /** ties는 넓이가 같은 다른 네모들(삼각형은 어느 변에 눕혀도 같다) */
  bodies: { form: StockForm; size: number[]; section?: number; least: boolean; n: number; ties?: P2[] }[];
  volume: number;
  area: number;
  /** [바깥, 안쪽, 안쪽 윤곽의 수]. 판도 판금도 아니면 null, 판인데 잴 수 없으면 'no' */
  cut: [number, number, number] | null | 'no';
  bends: number;
  /** 지름과 깊이마다 하나 */
  holes: string[];
  /** 바디가 여럿인 부품이면 바디마다의 답: 하나를 잴 수 없어도 나머지는 앉힌다(616차 — 자 r606/nestdoc) */
  each?: Want[];
}
export interface Part {
  what: string;
  make: (w: Moved) => number[];
  want: Want;
}
export interface Job {
  unit: 'mm' | 'inch';
  parts: (Part & { rho: number | null; count: number })[];
  bytes: Uint8Array;
}

const TURN = 2 * Math.PI;
export const n5 = (v: number): string => String(Number(v.toPrecision(7)));
const bore = (r: number, h: number): string => `Ø${n5(2 * r)} ${n5(h)}`;

/** 원호 하나: 중심 · 반지름 · 시작 각 · 도는 각 */
type Bow = [cx: number, cy: number, r: number, from: number, turn: number];
/** 단면 고리의 길이와 넓이(반시계가 양수), 촘촘한 점과 원호들 */
export function ringOf(s: readonly Seg[]): { long: number; area: number; at: P2[]; bows: Bow[] } {
  let [long, area] = [0, 0];
  const at: P2[] = [];
  const bows: Bow[] = [];
  s.forEach(({ p, arc }, i) => {
    const q = s[(i + 1) % s.length]!.p;
    area += (p[0] * q[1] - p[1] * q[0]) / 2;
    if (!arc) {
      long += Math.hypot(q[0] - p[0], q[1] - p[1]);
      at.push(p);
      return;
    }
    const [cx, cy, ccw] = arc;
    const r = Math.hypot(p[0] - cx, p[1] - cy);
    const a0 = Math.atan2(p[1] - cy, p[0] - cx);
    let turn = Math.atan2(q[1] - cy, q[0] - cx) - a0;
    while (turn <= 1e-9) turn += TURN;
    if (!ccw) turn -= TURN;
    if (!ccw && turn > -1e-9) turn -= TURN;
    long += r * Math.abs(turn);
    area += (r * r * (turn - Math.sin(turn))) / 2;
    bows.push([cx, cy, r, a0, turn]);
    const n = Math.ceil(Math.abs(turn) * 60);
    for (let k = 0; k < n; k++) at.push([cx + r * Math.cos(a0 + (turn * k) / n), cy + r * Math.sin(a0 + (turn * k) / n)]);
  });
  return { long, area, at, bows };
}
/** 고리가 들어가는 가장 작은 네모 [짧은 쪽, 긴 쪽]: 껍질의 변마다 돌려 보고, 좋은 데를 좁힌다. 원호의 끝은 식으로 */
export function tightest({ at, bows }: Pick<ReturnType<typeof ringOf>, 'at' | 'bows'>): { size: P2; ties: P2[] } {
  const size = (t: number): P2 => {
    let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
    const [c, s] = [Math.cos(t), Math.sin(t)];
    for (const [x, y] of at) {
      const [u, v] = [c * x + s * y, c * y - s * x];
      x0 = Math.min(x0, u);
      x1 = Math.max(x1, u);
      y0 = Math.min(y0, v);
      y1 = Math.max(y1, v);
    }
    for (const [cx, cy, r, from, turn] of bows)
      for (const k of [0, 1, 2, 3]) {
        const a = t + (k * Math.PI) / 2;
        const past = ((((turn > 0 ? a - from : from - a) % TURN) + TURN) % TURN);
        if (past > Math.abs(turn)) continue;
        const h = (k & 1 ? c * cy - s * cx : c * cx + s * cy) + (k < 2 ? r : -r);
        if (k === 0) x1 = Math.max(x1, h);
        else if (k === 1) y1 = Math.max(y1, h);
        else if (k === 2) x0 = Math.min(x0, h);
        else y0 = Math.min(y0, h);
      }
    return [x1 - x0, y1 - y0];
  };
  const bulk = (t: number): number => size(t).reduce((n, v) => n * v, 1);
  // 껍질의 변에 닿는 각: 점 둘을 잇는 모든 방향 가운데 다른 점이 모두 한쪽에 있는 것
  const list: number[] = [0];
  const thinned = at.length > 160 ? at.filter((_, i) => i % Math.ceil(at.length / 160) === 0) : at;
  for (const a of thinned)
    for (const b of thinned) {
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (l < 1e-9) continue;
      if (thinned.every((p) => ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / l > -1e-9 * l)) list.push(Math.atan2(b[1] - a[1], b[0] - a[0]));
    }
  let best = list.reduce((m, t) => (bulk(t) < bulk(m) * (1 - 1e-12) ? t : m), 0);
  for (let step = 0.02; step > 1e-9; step /= 2) for (const t of [best - step, best + step]) if (bulk(t) < bulk(best)) best = t;
  const ties = list.filter((t) => bulk(t) < bulk(best) * (1 + 1e-6)).map((t) => size(t).sort((a, b) => a - b) as P2);
  return { size: size(best).sort((a, b) => a - b) as P2, ties };
}
const ground = (loops: readonly Seg[][]): { out: ReturnType<typeof ringOf>; inner: number; area: number; rim: number } => {
  const rings = loops.map((l) => ringOf(l));
  return { out: rings[0]!, inner: rings.slice(1).reduce((n, r) => n + r.long, 0), area: rings.reduce((n, r) => n + r.area, 0), rim: rings.reduce((n, r) => n + r.long, 0) };
};
/** 두께가 네 배를 해도 너비를 넘지 않으면 판 */
const flatEnough = (t: number, wide: number): boolean => 4 * t <= wide;

/** 돌출한 것: 판이거나, 길면 각재 · 형재, 아니면 덩어리 */
export function pressed(what: string, loops: Seg[][], h: number, holes: string[] = []): Part {
  const g = ground(loops);
  const { size: [w, l], ties } = tightest(g.out);
  const full = g.area + 1e-9 >= w * l;
  const size = [h, w, l].sort((a, b) => a - b);
  // 네모 막대는 옆으로 누운 판일 수도 있다
  const side = full && loops.length === 1 && h > w && flatEnough(size[0]!, size[1]!);
  const plate = flatEnough(h, w) || side;
  const long = h > l;
  const section = !plate && long && g.area < 0.97 * w * l;
  const corners = Math.abs(ringOf(loops[0]!).area - w * l) < 1e-6 * w * l;
  const form: StockForm = plate ? 'plate' : section ? 'shape' : size[2]! >= 2 * size[1]! && (long || full) ? 'bar' : 'block';
  return {
    what,
    make: (q) => [extrude(q, loops, 0, h)],
    want: { bodies: [{ form, size: section ? [w, l, h] : size, ...(section ? { section: g.area } : {}), least: plate || section || corners, n: 1, ...(plate && !side ? { ties } : {}) }], volume: g.area * h, area: 2 * g.area + g.rim * h, cut: side ? [2 * (size[1]! + size[2]!), 0, 0] : plate ? [g.out.long, g.inner, loops.length - 1] : null, bends: 0, holes },
  };
}
/** 593차: 밑그림을 세워 두 끝을 기운 평면(끝마다 [dz/dx, dz/dy], 없으면 직각)으로 자른 것 */
export const cutOff = (loops: readonly Seg[][], h: number, lo?: P2, hi?: P2) => (w: Moved): number[] => {
  const at: P2[] = [];
  const edges: Side[] = [];
  const cell = loops.map((l) => {
    const from = at.length;
    at.push(...l.map((s) => s.p));
    return l.map(({ arc }, i) => {
      const [a, b] = [from + i, from + ((i + 1) % l.length)];
      return arc && !arc[2] ? -edges.push([b, a, [arc[0], arc[1]]]) : edges.push(arc ? [a, b, [arc[0], arc[1]]] : [a, b]);
    });
  });
  return [stacked(w, { at, edges, cells: [cell] }, [0, h], () => false, [lo && slope(0, ...lo), hi && slope(h, ...hi)])];
};
/** 돌린 것: (r, z) 단면의 바깥 길과 안쪽 길(위에서 아래로)을 이은 것 */
export function spun(what: string, prof: P2[], holes: string[], bores: { r: number | null; through: boolean }): Part {
  const [volume, area] = prof.reduce<P2>(
    ([v, s], [r0, z0], i) => {
      const [r1, z1] = prof[(i + 1) % prof.length]!;
      return [v + (Math.PI * (z1 - z0) * (r0 * r0 + r0 * r1 + r1 * r1)) / 3, s + Math.PI * (r0 + r1) * Math.hypot(r1 - r0, z1 - z0)];
    },
    [0, 0],
  );
  const R = Math.max(...prof.map((p) => p[0]));
  const [lo, hi] = [Math.min(...prof.map((p) => p[1])), Math.max(...prof.map((p) => p[1]))];
  // 두 끝 원과 가장 굵은 원만으로 기울여 보아도 줄지 않으면 가장 작은 봉이라고 말해야 하고, 그 말은 모든 점으로 기울여 본 답과 어긋나지 않아야 한다
  const tip = (z: number): number => Math.max(...prof.filter((p) => p[1] === z).map((p) => p[0]));
  const smaller = (at: readonly P2[]): boolean =>
    Array.from({ length: 1800 }, (_, k) => ((k + 1) * Math.PI) / 3600).some((t) => {
      const reach = (c: number, s: number): number => Math.max(...at.map(([r, z]) => z * c + r * s)) - Math.min(...at.map(([r, z]) => z * c - r * s));
      return Math.max(R, reach(Math.sin(t), Math.cos(t)) / 2) ** 2 * Math.max(reach(Math.cos(t), Math.sin(t)), 2 * R * Math.sin(t)) < R * R * (hi - lo) * (1 - 1e-9);
    });
  const ends = !smaller([[tip(lo), lo], [tip(hi), hi]]);
  if (ends && smaller(prof)) throw new Error(`${what}: 끝만 본 답이 틀림`);
  // 두께가 한결같은 얇은 고리나 원판은 판. 테두리가 넓은 짧은 관은 관이다
  const even = prof.length === 4 && prof.every((p) => p[1] === lo || p[1] === hi) && new Set(prof.map((p) => p[0])).size === 2 && R * R - Math.min(...prof.map((p) => p[0])) ** 2 > 2 * R * (hi - lo);
  const plate = even && flatEnough(hi - lo, 2 * R);
  const pipe = bores.r !== null && bores.through && 2 * bores.r >= R;
  return {
    what,
    make: (w) => [revolve(w, pts(...prof))],
    want: {
      bodies: [plate ? { form: 'plate', size: [hi - lo, 2 * R, 2 * R], least: true, n: 1 } : { form: pipe ? 'tube' : 'round', size: pipe ? [2 * R, 2 * bores.r!, hi - lo] : [2 * R, hi - lo], least: ends, n: 1 }],
      volume,
      area,
      cut: plate ? [TURN * R, bores.r ? TURN * bores.r : 0, bores.r ? 1 : 0] : null,
      bends: 0,
      // 관의 안쪽은 구멍으로 세지 않는다
      holes: pipe && !plate ? [] : holes,
    },
  };
}
/** 막힌 구멍이나 단이 있는 네모판: 구멍마다 (자리, 반지름, 깊이 — 온 두께면 관통) */
export function bored(what: string, [w, l, h]: P3, list: { at: P2; r: number; deep: number }[]): Part {
  const size = [w, l, h].sort((a, b) => a - b);
  const cut = list.every((x) => x.deep >= h) && h === size[0];
  const plate = flatEnough(size[0]!, size[1]!);
  return {
    what,
    make: (q) => [drilled(q, [w, l, h], list.map((x): Bore => [...x.at, x.deep >= h ? pts([x.r, h], [x.r, 0]) : pts([x.r, h], [x.r, h - x.deep], [0, h - x.deep])]))],
    want: {
      bodies: [{ form: plate ? 'plate' : size[2]! >= 2 * size[1]! ? 'bar' : 'block', size, least: true, n: 1 }],
      volume: w * l * h - list.reduce((n, x) => n + Math.PI * x.r ** 2 * Math.min(h, x.deep), 0),
      area: 2 * (w * l + l * h + h * w) + list.reduce((n, x) => n + TURN * x.r * Math.min(h, x.deep) - (x.deep >= h ? TURN * x.r ** 2 : 0), 0),
      cut: plate ? (cut ? [2 * (w + l), list.reduce((n, x) => n + TURN * x.r, 0), list.length] : 'no') : null,
      bends: 0,
      holes: list.map((x) => bore(x.r, Math.min(h, x.deep))),
    },
  };
}
/** 판금: 표를 평면에서 이어 붙인 답에서 */
export const K = 0.4468;
export function folded(what: string, root: Panel, t: number): Part {
  const wide = (b: Bend): number => b.angle * (b.r + K * t);
  const a = flatAnswer(root, wide);
  const rings = a.loops.map((l) => ringOf(l));
  const { size, ties } = tightest(rings[0]!);
  let bends = 0;
  const holes: string[] = [];
  /** 부피 · 겉넓이: 평평한 조각과 굽힘 띠(가운데 반지름)를 더한다 */
  let [volume, skin, rim] = [0, 0, 0];
  const go = (p: Panel, first: boolean): void => {
    const r = ringOf(p.ring);
    const inside = (p.holes ?? []).reduce((n, h) => n + Math.PI * h.r ** 2, 0) + (p.slots ?? []).reduce((n, s) => n + Math.abs(ringOf(s).area), 0);
    volume += (r.area - inside) * t;
    skin += 2 * (r.area - inside);
    rim += r.long * t + (p.holes ?? []).reduce((n, h) => n + TURN * h.r * t, 0) + (p.slots ?? []).reduce((n, s) => n + ringOf(s).long * t, 0);
    if (!first) rim -= (p.ring[1]!.p[0] - p.ring[0]!.p[0]) * t;
    holes.push(...(p.holes ?? []).map((h) => bore(h.r, t)));
    for (const b of p.bends ?? []) {
      bends++;
      volume += (b.wide * b.angle * ((b.r + t) ** 2 - b.r ** 2)) / 2;
      skin += b.wide * b.angle * (2 * b.r + t);
      rim += b.angle * ((b.r + t) ** 2 - b.r ** 2) - b.wide * t;
      go(b.panel!, false);
    }
  };
  go(root, true);
  return {
    what,
    make: (w) => [foldSheet(w, root, t)],
    want: { bodies: [{ form: 'sheet', size: [t, ...size], least: true, n: 1, ties }], volume, area: skin + rim, cut: [rings[0]!.long, rings.slice(1).reduce((n, r) => n + r.long, 0), rings.length - 1], bends, holes },
  };
}
/** 바디가 여럿인 한 부품. 서로 닿지 않게 옆으로 옮겨 둔다 */
export function grouped(what: string, list: readonly Part[], apart: number): Part {
  const bodies: Want['bodies'] = [];
  for (const b of list.flatMap((p) => p.want.bodies)) {
    const had = bodies.find((x) => x.form === b.form && x.size.every((v, i) => Math.abs(v - b.size[i]!) < 1e-9));
    if (had) had.n++;
    else bodies.push({ ...b });
  }
  const cuts = list.map((p) => p.want.cut);
  const add = (get: (w: Want) => number): number => list.reduce((n, p) => n + get(p.want), 0);
  return {
    what,
    make: (w) => {
      const from = w.o;
      return list.flatMap((p, i) => {
        w.o = from.map((v, k) => v + w.m[k]![0]! * apart * i) as V;
        const got = p.make(w);
        w.o = from;
        return got;
      });
    },
    want: {
      bodies,
      volume: add((w) => w.volume),
      area: add((w) => w.area),
      cut: cuts.includes('no') ? 'no' : cuts.some((c) => c) ? cuts.reduce<[number, number, number]>((n, c) => (c && c !== 'no' ? [n[0] + c[0], n[1] + c[1], n[2] + c[2]] : n), [0, 0, 0]) : null,
      bends: add((w) => w.bends),
      holes: list.flatMap((p) => p.want.holes),
      each: list.map((p) => p.want),
    },
  };
}

/** 부품들을 조립 파일로. spin은 부품마다 제 좌표에서 돌려 그린 자세 */
export function jobOf(unitName: 'mm' | 'inch', parts: Job['parts'], R: () => number, tilted = true): Job {
  const w = new Moved();
  const ctx = w.context(unitName);
  const kids: { p: ReturnType<Moved['product']>; at: number }[] = [];
  const way = (): V => unit([R() - 0.5, R() - 0.5, R() - 0.5]);
  for (const [i, part] of parts.entries()) {
    if (tilted && i % 3) {
      const z = way();
      const x = unit(cross(z, way()));
      const y = cross(z, x);
      w.m = [0, 1, 2].map((k): P3 => [x[k]!, y[k]!, z[k]!]);
      w.o = [R() * 50, R() * 50, R() * 50];
    }
    const items = part.make(w);
    w.m = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    w.o = [0, 0, 0];
    const p = w.product(`부품 ${i + 1}`, items, ctx);
    if (part.rho) w.density(p.pd, part.rho, ctx);
    for (let n = 0; n < part.count; n++) {
      const z = way();
      kids.push({ p, at: w.ax2([i * 1000, n * 1000, 0], z, unit(cross(z, way()))) });
    }
  }
  const root = w.product('조립', kids.map((k) => k.at), ctx, 'SHAPE_REPRESENTATION');
  kids.forEach(({ p, at }, i) => w.place(root, p, at, `자리-${i}`));
  return { unit: unitName, parts, bytes: w.bytes() };
}
/** 연 문서처럼(부피까지 정확히) */
export function opened(bytes: Uint8Array) {
  // 적분의 시간 한도를 두지 않는다: 바쁜 기계에서는 한도를 넘겨 부피를 삼각형으로 재어 손셈한 무게와 어긋난다(625차)
  const scene = stepToScene(bytes, { name: 'a.stp', propsBudget: { minMs: 1e9, share: 0 } });
  return { scene, products: stepProducts(scene), faces: stepFaceIndex(scene), edges: stepEdgeIndex(scene) } as unknown as Parameters<typeof quoteRows>[0];
}
/** 검사 워커가 하는 일(구조화 복제까지) */
export function answersOf(d: ReturnType<typeof opened>, rows?: Parameters<typeof stockAsk>[1]): Map<Float32Array, StockAnswer> {
  const { keys, shapes } = stockAsk(d, rows ?? quoteRows(d, new Map()), new Map());
  const got = structuredClone(shapes).map((x): StockAnswer => {
    const sheet = readSheet(x, true);
    return { sheet, stock: bentStock(x, readStock(x)), holes: readHoles(x) };
  });
  return new Map(keys.map((k, i) => [k, structuredClone(got[i]!)]));
}

/** 줄 하나를 답과 견준다: 다른 것들의 말 */
export function differ(row: QuoteRow, { want, rho, count, what }: Job['parts'][number], p: Prices, mm: number): string[] {
  const bad: string[] = [];
  const near = (a: number, b: number, by = 2e-6): boolean => Math.abs(a - b) <= by * Math.max(Math.abs(a), Math.abs(b)) + 1e-9;
  const say = (name: string, a: unknown, b: unknown): void => void bad.push(`${what} ${name}: ${String(a)} ≠ ${String(b)}`);
  const text = (l: readonly { form: string; size: readonly number[]; least: boolean; n: number }[]): string => l.map((b) => `${b.form} ${b.size.map(n5).join('×')}${b.least ? '' : '~'} ×${b.n}`).join(' + ');
  // 넓이가 같은 네모가 여럿이면 앱이 고른 것으로 셈한다
  for (const b of want.bodies) {
    const mine = row.bodies.find((x) => x.form === b.form && near(x.size[0]!, b.size[0]!) && b.ties?.some((q) => near(q[0], x.size[1]!) && near(q[1], x.size[2]!)));
    if (mine) b.size = mine.size.slice();
  }
  const same = row.bodies.length === want.bodies.length && !row.lost && want.bodies.every((b) => row.bodies.some((x) => x.form === b.form && x.n === b.n && x.least === b.least && x.size.length === b.size.length && x.size.every((v, i) => near(v, b.size[i]!)) && near(x.section ?? 0, b.section ?? 0)));
  if (!same) say('소재', `${text(row.bodies)}${row.lost ? ' (빠짐)' : ''}`, text(want.bodies));
  if (row.count !== count) say('개수', row.count, count);
  if (!near(row.area ?? -1, want.area)) say('겉넓이', row.area, want.area);
  const kg = rho && rho * want.volume * (mm / 1000) ** 3;
  if (kg ? !near(row.kg ?? -1, kg) : row.kg !== null) say('무게', row.kg, kg);
  const cut = row.uncut ? 'no' : row.cut && [row.cut.outer, row.cut.inner, row.cut.windows];
  if (Array.isArray(cut) && Array.isArray(want.cut) ? !cut.every((v, i) => near(v, (want.cut as number[])[i]!)) : cut !== want.cut) say('자르는 길이', cut, want.cut);
  if (row.bends !== want.bends) say('굽힘', row.bends, want.bends);
  const holes = (row.holes ?? []).flatMap((x) => Array<string>(x.n).fill(bore(x.hole.d / 2, x.hole.depth))).sort();
  if (holes.length !== want.holes.length || row.drilled !== want.holes.length || want.holes.slice().sort().some((x, i) => x !== holes[i])) say('구멍', holes.join(', '), want.holes.join(', '));
  // 금액: 답의 수로 손셈
  const by = p.margin;
  const bulk = want.bodies.reduce((n, b) => {
    const s = b.size;
    if (b.form === 'round') return n + (b.n * Math.PI * (s[0]! + 2 * by) ** 2 * (s[1]! + 2 * by)) / 4;
    if (b.form === 'tube') return n + (b.n * Math.PI * ((s[0]! + 2 * by) ** 2 - Math.max(0, s[1]! - 2 * by) ** 2) * (s[2]! + 2 * by)) / 4;
    if (b.form === 'shape') return n + b.n * b.section! * (s[2]! + 2 * by);
    return n + b.n * (b.form === 'plate' || b.form === 'sheet' ? s[0]! : s[0]! + 2 * by) * (s[1]! + 2 * by) * (s[2]! + 2 * by);
  }, 0);
  const stock = rho && rho * bulk * (mm / 1000) ** 3;
  const got = priced(row, p, mm);
  if (stock ? !near(got.stockKg ?? -1, stock) : got.stockKg !== null) say('소재 무게', got.stockKg, stock);
  const metre = want.cut === 'no' ? null : want.cut ? ((want.cut[0] + want.cut[1]) * mm) / 1000 : 0;
  const terms = [[p.kg, stock], [p.metre, metre], [p.hole, want.holes.length], [p.bend, want.bends], [p.part, 1]].filter((x) => x[0] !== null) as [number, number | null][];
  const each = !terms.length || terms.some((x) => x[1] === null) ? null : terms.reduce((n, [a, b]) => n + Math.round(a * b! * 100) / 100, 0);
  if (each === null ? got.each !== null || got.all !== null : got.each === null || Math.abs(got.each - each) > 0.0101 || Math.abs(got.all! - got.each * count) > 0.0051) say('금액', `${got.each} × ${count} = ${got.all}`, each);
  return bad;
}

/** 씨 하나의 무작위 조립: 꼴 · 크기 · 자세 · 단위 · 재질 · 개수 · 값을 모두 흔든다 */
export function randomJob(seed: number): Job & { prices: Prices } {
  const R = rng(seed);
  const unitName = R() < 0.2 ? 'inch' : 'mm';
  const s = unitName === 'inch' ? 1 / 20 : 1;
  const num = (a: number, b: number): number => Number(((a + (b - a) * R()) * s).toPrecision(4));
  const pick = <T>(l: readonly T[]): T => l[Math.floor(R() * l.length)]!;
  const disc = (x: number, y: number, r: number): Seg[] => rev([{ p: [x + r, y], arc: [x, y, true] }, { p: [x - r, y], arc: [x, y, true] }]);
  /** 귀를 따거나 둥글린 네모 */
  const eared = (w: number, l: number): Seg[] => {
    const at: [P2, P2, P2][] = [[[0, 0], [0, 1], [1, 0]], [[w, 0], [-1, 0], [0, 1]], [[w, l], [0, -1], [-1, 0]], [[0, l], [1, 0], [0, -1]]];
    const most = Math.min(w, l) * 0.42;
    return at.flatMap(([p, a, b]): Seg[] => {
      const how = R();
      if (how < 0.4) return [{ p }];
      const [i, j] = how < 0.7 ? [num(1, most / s), num(1, most / s)] : [0, 0];
      const r = num(1, most / s);
      if (how < 0.7) return [{ p: [p[0] + a[0] * i, p[1] + a[1] * i] }, { p: [p[0] + b[0] * j, p[1] + b[1] * j] }];
      return [{ p: [p[0] + a[0] * r, p[1] + a[1] * r], arc: [p[0] + (a[0] + b[0]) * r, p[1] + (a[1] + b[1]) * r, true] }, { p: [p[0] + b[0] * r, p[1] + b[1] * r] }];
    });
  };
  const makers: (() => Part)[] = [
    () => {
      const [w, l, t] = [num(40, 120), num(40, 200), num(1, 9)];
      const inner: Seg[][] = [];
      const holes: string[] = [];
      if (R() < 0.7) {
        const r = num(1.5, 4);
        inner.push(disc(w * 0.3, l * 0.5, r));
        holes.push(bore(r, t));
        if (R() < 0.5) {
          inner.push(disc(w * 0.7, l * 0.5, r));
          holes.push(bore(r, t));
        }
      }
      if (R() < 0.4) inner.push(rev(slot(num(4, 8), num(1, 3)).map((q): Seg => ({ p: [q.p[0] + w / 2, q.p[1] + l * 0.68], ...(q.arc ? { arc: [q.arc[0] + w / 2, q.arc[1] + l * 0.68, q.arc[2]] } : {}) }))));
      if (R() < 0.4) inner.push(rev(rect(w * 0.45, l * 0.28, w * 0.55, l * 0.36)));
      return pressed('판', [eared(w, l), ...inner], t, holes);
    },
    () => {
      const [a, b] = [num(30, 90), num(30, 160)];
      return pressed('거싯', [pts([0, 0], [a, 0], [0, b])], num(2, 7));
    },
    () => {
      // 가운데에서 본 각마다 꼭짓점 하나인 다각형(오목한 데도 있다)
      const n = 4 + Math.floor(R() * 5);
      const c = num(15, 60);
      return pressed('다각 판', [Array.from({ length: n }, (_, i): Seg => {
        const [r, a] = [c * (0.6 + 0.7 * R()), (TURN * (i + 0.6 * R())) / n];
        return { p: [r * Math.cos(a), r * Math.sin(a)] };
      })], num(1, 3));
    },
    () => {
      // 크기가 다른 두 원을 접선으로 두른 캠
      const [r0, r1, l] = [num(12, 25), num(5, 11), num(40, 90)];
      const t = Math.acos((r0 - r1) / l);
      const on = (x: number, r: number, a: number): P2 => [x + r * Math.cos(a), r * Math.sin(a)];
      const [hole, h] = [num(2, 4), num(1, 4)];
      return pressed('캠', [[{ p: on(0, r0, t), arc: [0, 0, true] }, { p: on(0, r0, -t) }, { p: on(l, r1, -t), arc: [l, 0, true] }, { p: on(l, r1, t) }], disc(0, 0, hole)], h, [bore(hole, h)]);
    },
    () => pressed('네모 토막', [rect(0, 0, num(8, 40), num(8, 60))], num(5, 200)),
    () => {
      const [a, b, t] = [num(25, 80), num(25, 80), num(3, 6)];
      const r = num(2, 5);
      return pressed('앵글', [[{ p: [0, 0] }, { p: [a, 0] }, { p: [a, t] }, { p: [t + r, t], arc: [t + r, t + r, false] }, { p: [t, t + r] }, { p: [t, b] }, { p: [0, b] }]], num(85, 400));
    },
    () => {
      const [a, b, t] = [num(30, 60), num(40, 90), num(3, 6)];
      return pick([() => pressed('찬넬', [pts([0, 0], [a, 0], [a, t], [t, t], [t, b - t], [a, b - t], [a, b], [0, b])], num(95, 300)), () => pressed('H', [pts([0, 0], [a, 0], [a, t], [a / 2 + t, t], [a / 2 + t, b - t], [a, b - t], [a, b], [0, b], [0, b - t], [a / 2 - t, b - t], [a / 2 - t, t], [0, t])], num(95, 300))])();
    },
    () => {
      const [a, b, t] = [num(30, 60), num(30, 80), num(2, 4)];
      const soft = (x0: number, x1: number, r: number): Seg[] => [{ p: [x0 + r, x0] }, { p: [a - x1 - r, x0], arc: [a - x1 - r, x0 + r, true] }, { p: [a - x1, x0 + r] }, { p: [a - x1, b - x0 - r], arc: [a - x1 - r, b - x0 - r, true] }, { p: [a - x1 - r, b - x0] }, { p: [x0 + r, b - x0], arc: [x0 + r, b - x0 - r, true] }, { p: [x0, b - x0 - r] }, { p: [x0, x0 + r], arc: [x0 + r, x0 + r, true] }];
      const r = num(1, 4);
      return pressed('각관', [soft(0, 0, r + t), rev(soft(t, t, r))], num(85, 300));
    },
    () => {
      const steps = Array.from({ length: 1 + Math.floor(R() * 4) }, (): P2 => [num(4, 30), num(5, 60)]);
      const prof: P2[] = [[0, 0]];
      let z = 0;
      const [low, high] = [R() < 0.4, R() < 0.4];
      steps.forEach(([r, h], i) => {
        const c = Math.min(r, h) * 0.1;
        prof.push(i || !low ? [r, z] : [r - c, z]);
        if (!i && low) prof.push([r, z + c]);
        z += h;
        if (i === steps.length - 1 && high) prof.push([r, z - c], [r - c, z]);
        else prof.push([r, z]);
      });
      prof.push([0, z]);
      // 높이와 반지름이 우연히 같은 이웃은 뺀다
      return spun('단이 진 축', prof.filter((p, i) => !i || Math.hypot(p[0] - prof[i - 1]![0], p[1] - prof[i - 1]![1]) > 1e-9), [], { r: null, through: false });
    },
    () => {
      const [o, h] = [num(6, 60), num(1, 90)];
      const r = Number((o * (0.2 + 0.7 * R())).toPrecision(4));
      return spun('통', [[r, 0], [o, 0], [o, h], [r, h]], [bore(r, h)], { r, through: true });
    },
    () => {
      const [o, h] = [num(15, 60), num(20, 90)];
      const [r, q, deep] = [Number((o * 0.55).toPrecision(4)), Number((o * 0.75).toPrecision(4)), Number((h * 0.4).toPrecision(4))];
      return spun('단이 진 부싱', [[r, 0], [o, 0], [o, h], [q, h], [q, h - deep], [r, h - deep]], [bore(r, h)], { r, through: true });
    },
    () => {
      const size: P3 = [num(30, 120), num(30, 120), num(6, 50)];
      const n = 1 + Math.floor(R() * 4);
      return bored('뚫은 판', size, Array.from({ length: n }, (_, i) => ({ at: [(size[0] * (i + 0.5)) / n, size[1] * (0.35 + 0.3 * R())] as P2, r: num(1, 3), deep: R() < 0.5 ? size[2] : Number((size[2] * (0.3 + 0.4 * R())).toPrecision(4)) })));
    },
    () => {
      const [w, l, h] = [num(40, 90), num(40, 200), num(8, 50)];
      const floor = Number((h * 0.4).toPrecision(4));
      const [x0, y0, x1, y1] = [w * 0.2, l * 0.2, w * 0.8, l * 0.8];
      const size = [w, l, h].sort((a, b) => a - b);
      const plate = flatEnough(size[0]!, size[1]!);
      const [pit, round] = [(x1 - x0) * (y1 - y0), 2 * (x1 - x0 + y1 - y0)];
      return { what: '주머니', make: (q) => [extrude(q, [rect(0, 0, w, l), rev(rect(x0, y0, x1, y1))], 0, h, floor)], want: { bodies: [{ form: plate ? 'plate' : size[2]! >= 2 * size[1]! ? 'bar' : 'block', size, least: true, n: 1 }], volume: w * l * h - pit * (h - floor), area: 2 * (w * l + l * h + h * w) + round * (h - floor), cut: plate ? 'no' : null, bends: 0, holes: [] } };
    },
    () => {
      const [w, l, t] = [num(50, 140), num(40, 120), num(1, 3)];
      const Q = Math.PI / 2;
      const n = 1 + Math.floor(R() * 3);
      const wing = (edge: number, side: number): Bend => {
        const [at, wide, high] = [n === 1 && R() < 0.5 ? 0 : Number((side * 0.15).toPrecision(4)), Number((side * (R() < 0.5 ? 0.8 : 0.6)).toPrecision(4)), num(12, 40)];
        const shape = R() < 0.7 ? rectangle(wide, high) : straight([0, 0], [wide, 0], [wide * 0.8, high], [wide * 0.2, high]);
        const r = num(1.5, 3);
        return { edge, at, wide, r: num(1, 4), angle: pick([Q, Q, 1.1, 0.6]), up: R() < 0.7, panel: { ring: shape, ...(R() < 0.5 && high > 4 * r ? { holes: [{ c: [wide / 2, high / 2], r }] } : {}) } };
      };
      const bends = [0, 1, 2].slice(0, n).map((e) => wing(e, e === 1 ? l : w));
      const r = num(2, 6);
      return folded('판금', { ring: rectangle(w, l), ...(R() < 0.6 ? { holes: [{ c: [w * 0.4, l * 0.5], r }] } : {}), ...(R() < 0.4 ? { slots: [rev(rect(w * 0.6, l * 0.3, w * 0.8, l * 0.6)) as Panel['ring']] } : {}), bends }, t);
    },
    () => {
      const r = num(5, 40);
      return { what: '공', make: (w) => [revolve(w, [{ p: [0, -r], arc: [0, 0, true] }, { p: [0, r] }])], want: { bodies: [{ form: 'round', size: [2 * r, 2 * r], least: false, n: 1 }], volume: (4 / 3) * Math.PI * r ** 3, area: 4 * Math.PI * r * r, cut: null, bends: 0, holes: [] } };
    },
  ];
  const one = (): Part => (R() < 0.12 ? grouped('바디 여럿', R() < 0.5 ? Array<Part>(2).fill(pick(makers)()) : [pick(makers)(), pick(makers)()], 2000 * s) : pick(makers)());
  const parts = Array.from({ length: 5 }, () => ({ ...one(), rho: R() < 0.2 ? null : pick([7850, 2700, 8000, 1410]), count: 1 + Math.floor(R() * 4) }));
  const price = (most: number): number | null => (R() < 0.25 ? null : Number((R() * most).toPrecision(3)));
  return { ...jobOf(unitName, parts, R), prices: { kg: price(9000), metre: price(3000), hole: price(900), bend: price(1500), part: price(5000), margin: R() < 0.3 ? 0 : num(0, 5) } };
}
/** 조립 하나를 열어 줄마다 견준다 */
export function checkJob(job: Job, prices: Prices): { bad: string[]; rows: QuoteRow[] } {
  const d = opened(job.bytes);
  const rows = quoteRows(d, answersOf(d));
  const mm = job.unit === 'inch' ? 25.4 : 1;
  const bad = rows.length === job.parts.length ? rows.flatMap((row) => differ(row, job.parts[Number(row.name.slice(3)) - 1]!, prices, mm)) : [`줄 ${rows.length} ≠ ${job.parts.length}`];
  return { bad, rows };
}
