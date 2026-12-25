/**
 * 579차: 투영도의 부품 번호와 부품표를 앱과 다른 셈으로 견주는 도우미. 조립을 상자 · 원기둥(축은 z)과 그 축으로 난 관통 구멍으로 짓고, 저장한 DXF를 되읽어 번호마다 지시선 끝의 점에서 보는 쪽으로 쏜 줄이
 * 처음 만나는 부품을 식으로 구한다. 그림이 도면의 어디에 놓였는지도 도면의 끝과 손셈한 크기에서 낸다. 앱의 가림 · 자리 셈을 쓰지 않는다
 */
import { partAsk } from '../src/app/bom';
import { viewFrame } from '../src/app/projectrun';
import { camera, load, type Loaded } from './centercheck';
import type { Dxf } from './dxfread';
import { cross, dot, type V } from './projectcheck';
import { extrude, FreeText, rect, rev, type Seg } from './solids';

type P2 = [number, number];
type Span = [number, number];
/** r이면 원기둥, 아니면 상자 [x0, y0, x1, y1]. 구멍은 [x, y, r] */
export interface Lump {
  r?: number;
  box?: [number, number, number, number];
  z: Span;
  holes?: [number, number, number][];
}
export interface Item {
  name: string;
  lumps: Lump[];
  /** 놓은 자리: 원점, z축, x축 */
  at: [o: V, z?: V, x?: V][];
}
const disc = (x: number, y: number, r: number): Seg[] => [{ p: [x - r, y], arc: [x, y, true] }, { p: [x + r, y], arc: [x, y, true] }];
/** 부품들을 놓은 조립의 STEP을 읽은 문서 */
export function assemble(items: readonly Item[], unit: 'mm' | 'inch' = 'mm'): Loaded {
  const w = new FreeText();
  const c = w.context(unit);
  const seats = items.flatMap((p) => p.at.map((s) => w.ax2(...s)));
  const root = w.product('조립', seats, c, 'SHAPE_REPRESENTATION');
  let k = 0;
  for (const p of items) {
    const own = w.product(p.name, p.lumps.map((b) => extrude(w, [b.r ? disc(0, 0, b.r) : rect(...b.box!), ...(b.holes ?? []).map(([x, y, r]) => rev(disc(x, y, r)))], ...b.z)), c);
    for (const _ of p.at) w.place(root, own, seats[k]!, `자리-${k++}`);
  }
  return load(w);
}
/** 앱이 넘기는 부품 목록(보이는 그물만) */
export const asked = (d: Loaded, shown: (id: string) => boolean = () => true): ReturnType<typeof partAsk> => partAsk(d as never, shown);

// ── 손셈 ──
const minus = (a: Span[], [p, q]: Span): Span[] => a.flatMap(([s, e]): Span[] => (q <= s || p >= e ? [[s, e]] : [...(p > s ? [[s, p] as Span] : []), ...(q < e ? [[q, e] as Span] : [])]));
const slab = (o: number, d: number, [lo, hi]: Span): Span | null => {
  if (Math.abs(d) < 1e-12) return o > lo && o < hi ? [-1e9, 1e9] : null;
  const [a, b] = [(lo - o) / d, (hi - o) / d];
  return a < b ? [a, b] : [b, a];
};
const meet = (a: Span | null, b: Span | null): Span | null => (a && b && Math.min(a[1], b[1]) - Math.max(a[0], b[0]) > 1e-9 ? [Math.max(a[0], b[0]), Math.min(a[1], b[1])] : null);
/** 줄 o + t·d가 z축과 나란한 원기둥을 지나는 구간 */
function round(o: V, d: V, x: number, y: number, r: number): Span | null {
  const [p, q] = [o[0] - x, o[1] - y];
  const [A, B, C] = [d[0] ** 2 + d[1] ** 2, p * d[0] + q * d[1], p * p + q * q - r * r];
  if (A < 1e-14) return C < 0 ? [-1e9, 1e9] : null;
  const D = B * B - A * C;
  return D <= 0 ? null : [(-B - Math.sqrt(D)) / A, (-B + Math.sqrt(D)) / A];
}
const frame = ([, z = [0, 0, 1], x = [1, 0, 0]]: Item['at'][number]): [V, V, V] => [x, cross(z, x), z];
/** 점 q를 지나 n 쪽에서 보는 줄이 처음 만나는 부품의 이름(top보다 앞은 잘려 나갔다). 없으면 null */
export function seenAt(items: readonly Item[], q: V, n: V, top = Infinity): string | null {
  let best: { name: string; z: number } | null = null;
  for (const p of items)
    for (const s of p.at) {
      const f = frame(s);
      const o = f.map((e) => dot(q.map((v, k) => v - s[0][k]!), e)) as V;
      const d = f.map((e) => dot(n, e)) as V;
      for (const b of p.lumps) {
        const sides = b.r ? round(o, d, 0, 0, b.r) : meet(slab(o[0], d[0], [b.box![0], b.box![2]]), slab(o[1], d[1], [b.box![1], b.box![3]]));
        const one = meet(slab(o[2], d[2], b.z), sides);
        let list: Span[] = one ? [one] : [];
        for (const [x, y, r] of b.holes ?? []) {
          const h = round(o, d, x, y, r);
          if (h) list = minus(list, h);
        }
        for (const [lo, hi] of list) if (lo + dot(q, n) < top - 1e-9 && (!best || Math.min(hi + dot(q, n), top) > best.z)) best = { name: p.name, z: Math.min(hi + dot(q, n), top) };
      }
    }
  return best?.name ?? null;
}
/** 방향 d로 가장 먼 거리 */
function reach(items: readonly Item[], d: V): number {
  let m = -Infinity;
  for (const p of items)
    for (const s of p.at) {
      const e = frame(s).map((v) => dot(v, d)) as V;
      for (const b of p.lumps) m = Math.max(m, dot(s[0], d) + Math.max(e[2] * b.z[0], e[2] * b.z[1]) + (b.r ? b.r * Math.hypot(e[0], e[1]) : Math.max(e[0] * b.box![0], e[0] * b.box![2]) + Math.max(e[1] * b.box![1], e[1] * b.box![3])));
    }
  return m;
}
const least = (items: readonly Item[], d: V): number => -reach(items, d.map((v) => -v) as V);

// ── 도면 ──
export interface Ball {
  no: string;
  c: P2;
  r: number;
  /** 지시선이 끝나는 점과, 동그라미에 닿는 점 */
  at: P2;
  e: P2;
}
/** 번호들: 동그라미마다 가운데의 글 하나, 테두리에 닿는 지시선 하나, 그 다른 끝의 채운 점 하나 */
export function balls(dxf: Dxf): Ball[] {
  const own = dxf.entities.filter((e) => e.layer === 'PARTS_LIST');
  const words = dxf.words.filter((w) => w.layer === 'PARTS_LIST' && w.mid);
  const lines = own.filter((e) => e.type === 'LINE').map((e) => e.ends!);
  const pins = own.filter((e) => e.type === 'LWPOLYLINE').map((e): P2 => [(e.c.get(10)![0]! + e.c.get(10)![1]!) / 2, e.c.get(20)![0]!]);
  const rings = own.filter((e) => e.type === 'CIRCLE');
  if (rings.length !== words.length || pins.length !== words.length) throw new Error(`동그라미 ${rings.length} · 글 ${words.length} · 점 ${pins.length}`);
  return rings.map((x): Ball => {
    const [c, r]: [P2, number] = [[x.c.get(10)![0]!, x.c.get(20)![0]!], x.c.get(40)![0]!];
    const near = (a: P2, b: P2): boolean => Math.hypot(a[0] - b[0], a[1] - b[1]) < r * 1e-3;
    const [t, l] = [words.filter((w) => near(w.at, c)), lines.filter(([, b]) => Math.abs(Math.hypot(b[0] - c[0], b[1] - c[1]) - r) < r * 1e-4)];
    const at = pins.filter((p) => l.some(([a]) => near(a, p)));
    if (t.length !== 1 || l.length !== 1 || at.length !== 1) throw new Error(`동그라미 하나에 글 ${t.length} · 지시선 ${l.length} · 점 ${at.length}`);
    return { no: t[0]!.text, c, r, at: at[0]!, e: l[0]![1] };
  });
}
/** 부품표의 줄: 번호 · 이름(나눈 줄은 |로) · 개수 */
export function listOf(dxf: Dxf): string[] {
  const all = dxf.words.filter((x) => x.layer === 'PARTS_LIST' && !x.mid);
  const col = (head: string): typeof all => all.filter((x) => x.text === head);
  const [names, many] = [col('NAME'), col('QTY')];
  return col('NO.').flatMap((n, i) => {
    const under = (h: (typeof all)[number]): typeof all => all.filter((x) => Math.abs(x.at[0] - h.at[0]) < h.h * 0.1 && x.at[1] < h.at[1] - h.h * 0.1).sort((a, b) => b.at[1] - a.at[1]);
    const rows = under(n);
    return rows.map((r, k) => {
      const inRow = (l: typeof all): string => l.filter((x) => x.at[1] < r.at[1] + r.h && x.at[1] > (rows[k + 1]?.at[1] ?? -Infinity) + r.h).map((x) => x.text).join('|');
      return `${r.text} ${inRow(under(names[i]!))} ${inRow(under(many[i]!))}`;
    });
  });
}
const FRONT: [V, V, V] = [[1, 0, 0], [0, 0, 1], [0, -1, 0]];
const TOP: [V, V, V] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
const RIGHT: [V, V, V] = [[0, 1, 0], [0, 0, 1], [1, 0, 0]];
/** 번호마다 지시선 끝의 점 위에 맨 앞으로 보이는 부품의 이름(어느 그림에도 들지 않으면 null) */
export function pointed(items: readonly Item[], dxf: Dxf, how: 'third' | 'first' | 'view', n: V = [0, -1, 0]): Map<string, string | null> {
  const pts = dxf.entities.filter((e) => ['VISIBLE', 'TANGENT', 'HIDDEN'].includes(e.layer)).flatMap((e): P2[] => (e.type === 'CIRCLE' ? [[-1, 0], [1, 0], [0, 1], [0, -1]].map(([a, b]) => [e.c.get(10)![0]! + a! * e.c.get(40)![0]!, e.c.get(20)![0]! + b! * e.c.get(40)![0]!]) : e.at));
  const [x0, y0, x1, y1] = pts.reduce(([a, b, c, d], [x, y]) => [Math.min(a, x), Math.min(b, y), Math.max(c, x), Math.max(d, y)], [Infinity, Infinity, -Infinity, -Infinity]) as [number, number, number, number];
  const f = viewFrame(camera(n));
  const views: { f: [V, V, V]; o: P2 }[] =
    how === 'view'
      ? [{ f: [f.X, f.Y, f.n], o: [x0 - least(items, f.X), y0 - least(items, f.Y)] }]
      : ([[FRONT, how === 'third' ? [0, 0] : [1, 1]], [TOP, how === 'third' ? [0, 1] : [1, 0]], [RIGHT, how === 'third' ? [1, 0] : [0, 1]]] as [[V, V, V], [number, number]][]).map(([g, [right, up]]) => ({ f: g, o: [right ? x1 - reach(items, g[0]) : x0 - least(items, g[0]), up ? y1 - reach(items, g[1]) : y0 - least(items, g[1])] }));
  return new Map(
    balls(dxf).map(({ no, at }) => {
      const hits = views.flatMap(({ f: [X, Y, m], o }) => seenAt(items, [0, 1, 2].map((k) => X[k]! * (at[0] - o[0]) + Y[k]! * (at[1] - o[1])) as V, m) ?? []);
      return [no, hits.length === 1 ? hits[0]! : null];
    }),
  );
}
const crossing = (a: P2, b: P2, c: P2, d: P2): boolean => {
  const s = (p: P2, q: P2, r: P2): number => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return s(a, b, c) * s(a, b, d) < 0 && s(c, d, a) * s(c, d, b) < 0;
};
const toward = (p: P2, a: P2, b: P2): number => {
  const d = [b[0] - a[0], b[1] - a[1]] as const;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / (d[0] ** 2 + d[1] ** 2 || 1)));
  return Math.hypot(p[0] - a[0] - t * d[0], p[1] - a[1] - t * d[1]);
};
/** 헷갈리게 놓인 것들: 지시선끼리 엇갈림, 다른 동그라미나 다른 점을 지남, 치수선 · 꼬리표의 지시선을 가로지름, 동그라미끼리나 글 · 그림의 선과 겹침 */
export function tangled(dxf: Dxf): string[] {
  const all = balls(dxf);
  const bad: string[] = [];
  // 보조선 둘 다음의 선이 치수선이다
  const dims = dxf.dims.flatMap((d) => dxf.blocks.get(d.block)!.filter((x) => x.type === 'LINE').slice(2).map((x): [P2, P2] => [[x.c.get(10)![0]!, x.c.get(20)![0]!], [x.c.get(11)![0]!, x.c.get(21)![0]!]]));
  const tags = dxf.entities.filter((e) => e.layer === 'HOLE_TABLE' && e.type === 'LINE').map((e) => e.ends!);
  const words = dxf.words.filter((w) => w.layer !== 'PARTS_LIST').map(({ at, h, text, mid }) => ({ c: (mid ? at : [at[0] + (text.length * h) / 2, at[1] + h / 2]) as P2, w: (text.length * h) / 2, h: h / 2 }));
  const art = dxf.entities.filter((e) => e.layer !== 'PARTS_LIST' && e.type === 'LINE').map((e) => e.ends!);
  all.forEach((a, i) => {
    all.forEach((b, j) => {
      if (i === j) return;
      if (j > i && crossing(a.at, a.e, b.at, b.e)) bad.push(`${a.no} × ${b.no}`);
      if (toward(b.c, a.at, a.e) < b.r) bad.push(`${a.no}이 동그라미 ${b.no}를 지남`);
      if (toward(b.at, a.at, a.e) < a.r * 0.05) bad.push(`${a.no}이 점 ${b.no}를 지남`);
      if (j > i && Math.hypot(a.c[0] - b.c[0], a.c[1] - b.c[1]) < a.r + b.r) bad.push(`동그라미 ${a.no} ${b.no}`);
    });
    if ([...dims, ...tags].some(([p, q]) => crossing(a.at, a.e, p, q))) bad.push(`${a.no}이 치수선이나 꼬리표의 지시선을 지남`);
    if (words.some((w) => Math.abs(w.c[0] - a.c[0]) < w.w + a.r && Math.abs(w.c[1] - a.c[1]) < w.h + a.r)) bad.push(`동그라미 ${a.no}와 글`);
    if (art.some(([p, q]) => toward(a.c, p, q) < a.r)) bad.push(`동그라미 ${a.no}와 선`);
  });
  return bad;
}

/** 볼트 구멍의 자리 */
const HOLES: [number, number, number][] = [[10, 10, 3.3], [70, 10, 3.3], [10, 50, 3.3], [70, 50, 3.3]];
/** 밑판 · 가스켓 · 덮개를 볼트 넷으로 죄고, 덮개의 구멍에 축을, 밑판 속에 핀 둘을 넣었다 */
export const BOX: Item[] = [
  { name: 'Base', lumps: [{ box: [0, 0, 80, 60], z: [0, 10], holes: [...HOLES, [25, 30, 2], [55, 30, 2]] }], at: [[[0, 0, 0]]] },
  { name: 'Gasket', lumps: [{ box: [0, 0, 80, 60], z: [0, 1], holes: HOLES }], at: [[[0, 0, 10]]] },
  { name: 'Cover', lumps: [{ box: [0, 0, 80, 60], z: [0, 8], holes: [...HOLES, [40, 30, 9]] }], at: [[[0, 0, 11]]] },
  { name: 'Bolt', lumps: [{ r: 3, z: [-19, 0] }, { r: 5, z: [0, 4] }], at: HOLES.map(([x, y]) => [[x, y, 19] as V]) },
  { name: 'Shaft', lumps: [{ r: 8, z: [0, 40] }], at: [[[40, 30, 11]]] },
  { name: 'Pin', lumps: [{ r: 2, z: [0, 5] }], at: [[[25, 30, 2]], [[55, 30, 2]]] },
];
