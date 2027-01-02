/**
 * 가공 견적의 셈(592차 — 순수, DOM 없음): 부품표의 종류마다 소재의 꼴과 크기 · 무게 · 겉넓이 · 구멍 · 굽힘 · 자르는 길이를 모으고, 사용자가 넣은 값으로 금액을 셈한다. 대화 상자(quoteview.ts)와
 * 파일(quotepaper.ts)이 이 줄을 함께 쓴다.
 *
 * - 번호 · 개수 · 질량 · 겉넓이는 부품표(bom.ts kindRows)의 것, 구멍은 구멍 표(holetable.ts)의 묶음(관의 안쪽은 소재에 있던 것이라 뺀다), 굽힘과 펼친 모양은 판금 전개도(flatjob.ts)의 것이라 서로 다른 답이 없다
 * - 자르는 길이는 판과 판금에만 있다: 두께가 한결같은 판의 윤곽(펼친 것)을 파일의 식으로 잰 길이. 두께가 고르지 않은 판(막힌 구멍 · 파낸 자리)은 모름이고 0이 아니다
 * - 금액 = 소재 무게 × kg 값 + 자르는 길이 × m 값 + 구멍 × 값 + 굽힘 × 값 + 부품 값. 넣지 않은 값의 몫은 셈하지 않고 「값 없음」이라고 적는다. 값은 넣었는데 수를 모르면(밀도 없음 …) 그 부품의
 *   금액을 비우고 합에서 뺀다. 몫마다 소수 둘째 자리로 맞춘 뒤 더해, 적힌 수끼리 더하면 적힌 합이 된다
 */
import { type KindRow, kindRows } from './bom';
import type { Fmt } from './display';
import type { StepDoc } from './doc';
import { MM } from './facedxf';
import { lay } from './flatjob';
import { fmtCount } from './format';
import type { Hole } from './holes';
import { type Bit, endWord, holeBits, holeTable, scaleOf, shapeOf } from './holetable';
import { curveOf, extremes, GW, GX, halves, type P2, type Seg } from './outline';
import { along, type FlatSheet, mapSeg } from './sheetflat';
import { hullOf, type Stock, type StockAnswer, type StockForm, type StockShape, type StockWhy, thin, turnsOf } from './stock';

type Mesh = StepDoc['scene']['meshes'][number];

/** 토막의 길이: 직선과 원은 식으로, 타원과 스플라인은 구간마다 가우스 8점으로 */
export function lengthOf(s: Seg): number {
  const far = (a: readonly number[], b: readonly number[]): number => Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!);
  if (s.kind === 'line') return far(s.a, s.b);
  if (s.kind === 'poly') return s.pts.reduce((n, p, i) => (i ? n + far(s.pts[i - 1]!, p) : 0), 0);
  const sum = (speed: (t: number) => number, a: number, b: number, parts: number): number => {
    const w = (b - a) / parts;
    let n = 0;
    for (let k = 0; k < parts; k++) for (let g = 0; g < 4; g++) for (const side of [-1, 1]) n += (GW[g]! * w * speed(a + (k + 0.5 + (side * GX[g]!) / 2) * w)) / 2;
    return Math.abs(n);
  };
  if (s.kind === 'conic') {
    const [p, q] = [Math.hypot(...s.u), Math.hypot(...s.v)];
    const turn = Math.abs(s.t1 - s.t0);
    if (Math.abs(p - q) <= 1e-9 * p && Math.abs(s.u[0] * s.v[0] + s.u[1] * s.v[1]) <= 1e-9 * p * q) return p * turn;
    return sum((t) => Math.hypot(s.v[0] * Math.cos(t) - s.u[0] * Math.sin(t), s.v[1] * Math.cos(t) - s.u[1] * Math.sin(t)), s.t0, s.t1, Math.max(1, Math.ceil(turn / 0.2)));
  }
  const two = halves(s);
  if (two) return lengthOf(two[0]) + lengthOf(two[1]);
  const c = curveOf(s);
  return s.knots.reduce((n, t, i) => (i && t > s.knots[i - 1]! ? n + sum((x) => Math.hypot(...(c.evalDerivs(x, 1)[1] as [number, number, number])), s.knots[i - 1]!, t, 4) : n), 0);
}

/**
 * 윤곽이 들어가는 가장 작은 네모 [긴 쪽, 짧은 쪽]. 곧은 변뿐이면 넓이가 가장 작은 네모는 볼록 껍질의 어느 변에 닿는다. 그래서 껍질의 변마다 재고, 둥근 데(1°씩 나눈 점들)에 닿은 것은
 * 이웃한 두 변의 각 사이에서 곡선의 식으로 다시 좁힌다. first는 먼저 재 볼 크기(전개도에 놓인 것) — 넓이가 같으면 그것을 쓴다
 */
export function leastRect(segs: readonly Seg[], first: P2): P2 {
  const at = (turn: number): P2 => {
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const g of segs)
      for (const [x, y] of extremes(mapSeg(g, (p): P2 => [c * p[0]! + s * p[1]!, c * p[1]! - s * p[0]!]))) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    return [x1 - x0, y1 - y0];
  };
  const size = ([w, h]: P2): number => w * h;
  const turns = turnsOf(hullOf(segs.flatMap((s) => along(s, Math.PI / 180)))).sort((a, b) => a[1] - b[1]);
  const steps = turns.map((t) => t[0]).sort((a, b) => a - b);
  let best: P2 = first;
  // 꺾은선으로 어림한 넓이가 1% 안에서 다투는 각들만 식으로 잰다
  for (const [turn] of turns.filter((t) => t[1] <= turns[0]![1] * 1.01).slice(0, 12)) {
    const k = steps.indexOf(turn);
    let [lo, hi] = [steps[k - 1] ?? steps[steps.length - 1]! - Math.PI / 2, steps[k + 1] ?? steps[0]! + Math.PI / 2];
    for (let i = 0; i < 40; i++) {
      const w = 0.382 * (hi - lo);
      if (size(at(lo + w)) < size(at(hi - w))) hi -= w;
      else lo += w;
    }
    for (const got of [at(turn), at((lo + hi) / 2)]) {
      const more = size(got) / size(best) - 1;
      // 넓이가 같으면 긴 쪽이 짧은 것(직각삼각형 — stock.ts와 같다)
      if (more < -1e-6 || (more <= 1e-6 && Math.max(...got) < Math.max(...best) * (1 - 1e-6))) best = got;
    }
  }
  return best[0] >= best[1] ? best : [best[1], best[0]];
}

/** 바디 하나의 소재. size의 차례는 stock.ts와 같고, 판금은 판과 같이 [두께, 짧은 쪽, 긴 쪽] */
export interface BodyStock {
  form: StockForm;
  size: number[];
  section?: number;
  least: boolean;
  rough: boolean;
  why?: StockWhy;
  /** 비스듬히 자른 두 끝의 각(593차 — stock.ts) */
  ends?: Stock['ends'];
  /** 굽힌 관 · 봉의 굽힘 수(603차 — tubes.ts). 길이는 펴서 자를 길이 */
  bent?: number;
  /** 같은 소재의 바디 수 */
  n: number;
}
export interface QuoteRow extends KindRow {
  /** 바디마다의 소재. 정하지 못한 바디가 있으면 lost */
  bodies: BodyStock[];
  lost: boolean;
  /** 규격마다의 구멍(하나에 든 수 — 관의 안쪽은 뺀다)과 그 합. 읽지 못했으면 null */
  holes: { hole: Hole; n: number }[] | null;
  drilled: number | null;
  /** 구멍으로 세지 않은 자리 */
  skips: number;
  /** 판과 판금의 자르는 길이(바깥 · 안쪽 윤곽)와 안쪽 윤곽의 수. 판도 판금도 아니면 null */
  cut: { outer: number; inner: number; windows: number } | null;
  /** 판인데 자르는 길이를 재지 못한 바디가 있음 */
  uncut: boolean;
  /** 식을 읽지 못해 꺾은선으로 잰 윤곽이 있음 */
  roughCut: boolean;
  bends: number;
  /** 깎기 표(604차 — millview.ts)를 재어 두었으면 바디마다의 깎는 방향의 수와 돌려 깎는지 */
  ways?: { dirs: number; turn: boolean }[];
  /** 전개도의 길이에 K를 쓴 판금이 있음 */
  folded: boolean;
}

/** 그물 하나 → 검사 워커의 물음. 닫힌 입체가 아니거나 면 표가 없으면 null */
export function stockShape(d: Pick<StepDoc, 'scene' | 'faces' | 'edges'>, m: Mesh): StockShape | null {
  const f = d.faces?.tables[d.faces.tableOf.get(m.id) ?? -1];
  const e = d.edges?.tables[d.edges.tableOf.get(m.id) ?? -1];
  const s = shapeOf(m, f, e, d.faces?.kinds ?? [], d.edges?.kinds ?? []);
  return s && { ...s, ...(e?.curveStart && e.curves ? { curveStart: e.curveStart, curves: e.curves } : {}), ...(f?.area ? { areas: f.area } : {}), mm: MM[d.scene.units] };
}

/** 부품 종류마다의 그물들(처음 놓인 자리의 것) */
const own = (row: KindRow, byId: ReadonlyMap<string, Mesh>): Mesh[] => (row.places[0]?.ids ?? []).flatMap((id) => byId.get(id) ?? []).filter((m) => m.positions.length >= 9);

/** 물어야 할 형상들: 서로 다른 것만, 이미 아는 것은 빼고 */
export function stockAsk(d: StepDoc, rows: readonly KindRow[], known: ReadonlyMap<Float32Array, StockAnswer>): { keys: Float32Array[]; shapes: StockShape[] } {
  const byId = new Map(d.scene.meshes.map((m) => [m.id, m]));
  const out: { keys: Float32Array[]; shapes: StockShape[] } = { keys: [], shapes: [] };
  const seen = new Set<Float32Array>();
  for (const m of rows.flatMap((r) => own(r, byId))) {
    if (seen.has(m.positions) || known.has(m.positions)) continue;
    seen.add(m.positions);
    const s = stockShape(d, m);
    if (!s) continue;
    out.keys.push(m.positions);
    out.shapes.push(s);
  }
  return out;
}

/** 비스듬히 자른 두 끝의 각: 「45° / 30°」. 한 평면으로 자른 것이 아닌 끝은 「—」. 비스듬한 끝이 없으면 빈 글 */
export const endWords = ({ ends }: Pick<BodyStock, 'ends'>, deg: (v: number) => string = (v) => v.toFixed(3)): string => (ends ?? []).map((v) => (v === null ? '—' : deg(v))).join(' / ');
const alike = (a: BodyStock, b: BodyStock): boolean => a.form === b.form && a.least === b.least && a.rough === b.rough && a.why === b.why && a.bent === b.bent && endWords(a) === endWords(b) && a.size.every((v, i) => Math.abs(v - b.size[i]!) <= 1e-6 * v) && Math.abs((a.section ?? 0) - (b.section ?? 0)) <= 1e-6 * (a.section ?? 0);

/** 견적의 줄들(부품표의 차례와 번호) */
export function quoteRows(d: StepDoc, known: ReadonlyMap<Float32Array, StockAnswer>, rows: readonly KindRow[] = kindRows(d)): QuoteRow[] {
  const byId = new Map(d.scene.meshes.map((m) => [m.id, m]));
  return rows.map((row): QuoteRow => {
    const meshes = own(row, byId);
    const out: QuoteRow = { ...row, bodies: [], lost: !meshes.length, holes: null, drilled: null, skips: 0, cut: null, uncut: false, roughCut: false, bends: 0, folded: false };
    for (const m of meshes) {
      const got = known.get(m.positions);
      const k = scaleOf(m.matrix);
      const body = got && k ? bodyOf(d, m, got, k, out) : null;
      if (!body) {
        out.lost = true;
        continue;
      }
      const had = out.bodies.find((x) => alike(x, body));
      if (had) had.n++;
      else out.bodies.push(body);
    }
    const ways = meshes.flatMap((m) => d.mill?.ways(m.id) ?? []);
    if (ways.length) out.ways = ways;
    const read = meshes.filter((m) => known.has(m.positions));
    if (read.length && read.length === meshes.length) {
      const node = { name: row.name, productId: row.id, meshIds: read.map((m) => m.id), children: [] };
      const t = holeTable({ products: [node], scene: d.scene }, read.map((m) => known.get(m.positions)!.holes), new Map(read.map((m, i) => [m.id, i])), (id) => node.meshIds.includes(id));
      if (!t.unread) {
        // 관의 안쪽은 소재에 있던 것이다. 굽힌 관의 안쪽은 구멍으로 세지 않는다(604차 — holes.ts bend)
        const pipes = out.bodies.filter((b) => b.form === 'tube');
        const bore = (x: Hole): number => pipes.reduce((n, b) => n + (!b.bent && x.through && Math.abs(x.d - b.size[1]!) <= 1e-5 * x.d ? b.n : 0), 0);
        out.holes = t.parts.filter((p) => p.node === node).flatMap((p) => p.rows.map((r) => ({ hole: r.hole, n: Math.max(0, r.per - bore(r.hole)) })).filter((x) => x.n));
        out.drilled = out.holes.reduce((n, x) => n + x.n, 0);
        out.skips = t.skips.reduce((n, x) => n + (x.why === 'bend' && pipes.some((b) => b.bent) ? 0 : x.n), 0);
      }
    }
    return out;
  });
}

/** 바디 하나의 소재. 자르는 길이와 굽힘은 줄에 더한다 */
function bodyOf(d: StepDoc, m: Mesh, { sheet, stock: found }: StockAnswer, k: number, row: QuoteRow): BodyStock | null {
  let stock = found;
  if (!('why' in sheet)) {
    const flat: FlatSheet | null = lay(d, { shape: m.positions, ids: [m.id], name: '', mirror: false, result: sheet })?.flat ?? null;
    if (flat) {
      const [long, short] = leastRect(flat.loops[0]!.segs, flat.size);
      const bent = sheet.bends.length > 0;
      if (bent || thin(sheet.t, short)) {
        const lengths = flat.loops.map((l) => l.segs.reduce((n, s) => n + lengthOf(s), 0) * k);
        const cut = (row.cut ??= { outer: 0, inner: 0, windows: 0 });
        cut.outer += lengths[0]!;
        cut.inner += lengths.reduce((n, v, i) => (i ? n + v : 0), 0);
        cut.windows += lengths.length - 1;
        row.bends += sheet.bends.length;
        row.folded ||= bent;
        row.roughCut ||= flat.rough > 0;
        return { form: bent ? 'sheet' : 'plate', size: [sheet.t, short, long].map((v) => v * k), least: true, rough: flat.rough > 0, n: 1 };
      }
    }
  }
  if (!stock) return null;
  row.bends += stock.bent ?? 0;
  if (stock.form === 'plate') row.uncut = true;
  if (stock.why === 'mixed' && !('why' in sheet)) stock = { ...stock, why: 'thick' };
  return { ...stock, size: stock.size.map((v) => v * k), ...(stock.section === undefined ? {} : { section: stock.section * k * k }), n: 1 };
}

/** 여유(한쪽)를 더한 소재: 둥근 봉 · 관 · 각재 · 덩어리는 모든 쪽에, 판과 판금은 두께를 빼고, 형재와 굽힐 관 · 봉은 길이에만 */
export function grown(b: BodyStock, by: number): number[] {
  const s = b.size;
  if (b.bent) return s.map((v, i) => (i < s.length - 1 ? v : v + 2 * by));
  if (b.form === 'tube') return [s[0]! + 2 * by, Math.max(0, s[1]! - 2 * by), s[2]! + 2 * by];
  const still = b.form === 'plate' || b.form === 'sheet' ? 1 : b.form === 'shape' ? 2 : 0;
  return s.map((v, i) => (i < still ? v : v + 2 * by));
}
/** 소재의 부피(장면 단위³) */
export function bulkOf(b: BodyStock, by = 0): number {
  const s = grown(b, by);
  if (b.form === 'round') return (Math.PI / 4) * s[0]! ** 2 * s[1]!;
  if (b.form === 'tube') return (Math.PI / 4) * (s[0]! ** 2 - s[1]! ** 2) * s[2]!;
  if (b.form === 'shape') return b.section! * s[2]!;
  return s[0]! * s[1]! * s[2]!;
}

/** 사용자가 넣는 값. 넣지 않은 것은 null. margin은 한쪽의 여유(장면 단위) */
export interface Prices {
  kg: number | null;
  metre: number | null;
  hole: number | null;
  bend: number | null;
  part: number | null;
  margin: number;
}
export type Term = 'kg' | 'metre' | 'hole' | 'bend' | 'part';
export const TERMS: readonly Term[] = ['kg', 'metre', 'hole', 'bend', 'part'];
/** 금액을 비운 까닭: stock 소재를 정하지 못함, density 밀도 없음, cut 자르는 길이를 모름, holes 구멍을 읽지 못함, unit 단위를 모름 */
export type Lack = 'stock' | 'density' | 'cut' | 'holes' | 'unit';
export interface Priced {
  /** 하나의 소재 무게(kg — 모르면 null) */
  stockKg: number | null;
  /** 하나의 몫들. null은 값을 넣지 않은 것, NaN은 수를 모르는 것 */
  terms: Record<Term, number | null>;
  /** 하나의 금액과 개수를 곱한 금액. 넣은 값이 없거나 lacks가 있으면 null */
  each: number | null;
  all: number | null;
  lacks: Lack[];
}
const cents = (v: number): number => Math.round((v + Number.EPSILON * v) * 100) / 100;
export function priced(row: QuoteRow, p: Prices, mm: number): Priced {
  const known = Number.isFinite(mm);
  const lacks: Lack[] = [];
  const stockKg = !row.lost && row.rho && known ? row.rho * row.bodies.reduce((n, b) => n + b.n * bulkOf(b, p.margin), 0) * (mm / 1000) ** 3 : null;
  const term = (price: number | null, n: number | null, why: Lack): number | null => {
    if (price === null) return null;
    if (n !== null) return cents(price * n);
    lacks.push(why);
    return NaN;
  };
  const metres = row.uncut || row.lost ? null : !row.cut ? 0 : known ? ((row.cut.outer + row.cut.inner) * mm) / 1000 : null;
  const terms: Priced['terms'] = {
    kg: term(p.kg, stockKg, row.lost ? 'stock' : !known ? 'unit' : 'density'),
    metre: term(p.metre, metres, row.lost ? 'stock' : row.uncut ? 'cut' : 'unit'),
    hole: term(p.hole, row.drilled, row.lost ? 'stock' : 'holes'),
    bend: term(p.bend, row.lost ? null : row.bends, 'stock'),
    part: term(p.part, 1, 'stock'),
  };
  const set = TERMS.filter((t) => terms[t] !== null);
  const each = set.length && !lacks.length ? cents(set.reduce((n, t) => n + terms[t]!, 0)) : null;
  return { stockKg, terms, each, all: each === null ? null : cents(each * row.count), lacks: [...new Set(lacks)] };
}

/** 켠 줄들의 합 */
export interface Sums {
  kinds: number;
  pieces: number;
  /** 아는 것만 더한 무게(kg)와, 모르는 종류의 수 */
  stockKg: number;
  kg: number;
  noKg: number;
  all: number | null;
  /** 금액을 비워 합에서 뺀 종류의 수 */
  out: number;
}
export function sumsOf(list: readonly { row: QuoteRow; cost: Priced }[]): Sums {
  const s: Sums = { kinds: list.length, pieces: 0, stockKg: 0, kg: 0, noKg: 0, all: null, out: 0 };
  for (const { row, cost } of list) {
    s.pieces += row.count;
    if (cost.stockKg === null || row.kg === null) s.noKg++;
    s.stockKg += (cost.stockKg ?? 0) * row.count;
    s.kg += (row.kg ?? 0) * row.count;
    if (cost.all !== null) s.all = cents((s.all ?? 0) + cost.all);
    if (cost.lacks.length) s.out++;
  }
  return s;
}

// ───────────────────────── 앞 판과 견주기(595차) ─────────────────────────

/** 종류 하나의 양을 개수까지 곱한 것. 모르는 것은 null */
interface Whole {
  count: number;
  stockKg: number | null;
  kg: number | null;
  cut: number | null;
  holes: number | null;
  bends: number | null;
  all: number | null;
}
interface Costed {
  row: QuoteRow;
  cost: Priced;
}
const wholeOf = ({ row: r, cost }: Costed): Whole => {
  const by = (v: number | null): number | null => (v === null ? null : v * r.count);
  return { count: r.count, stockKg: by(cost.stockKg), kg: by(r.kg), cut: by(r.uncut || r.lost ? null : r.cut ? r.cut.outer + r.cut.inner : 0), holes: by(r.drilled), bends: by(r.lost ? null : r.bends), all: cost.all };
};
/** 앞 판에서 달라진 양. was와 now는 모두 개수까지 곱한 것이고, 한쪽을 모르면 뺀다 */
export interface Turn {
  key: keyof Whole;
  was: number;
  now: number;
}
const KEYS: readonly (keyof Whole)[] = ['count', 'stockKg', 'kg', 'cut', 'holes', 'bends', 'all'];
const NOTHING: Whole = { count: 0, stockKg: 0, kg: 0, cut: 0, holes: 0, bends: 0, all: 0 };
/** 같은 값으로 볼 상대 차(질량 적분과 파일의 반올림) */
const apart = (a: number, b: number): boolean => Math.abs(a - b) > 1e-6 * Math.max(Math.abs(a), Math.abs(b));
const between = (a: Whole, b: Whole): Turn[] => KEYS.flatMap((key) => (a[key] !== null && b[key] !== null && apart(a[key], b[key]) ? [{ key, was: a[key], now: b[key] }] : []));
/** 줄 하나. was가 null이면 새 부품이다 */
export const turnsFor = (now: Costed, was: Costed | null): Turn[] => (was ? between(wholeOf(was), wholeOf(now)) : []);
/** 켠 줄들과 그 앞 판의 것, 빠진 부품을 모두 더한 것. 한쪽이라도 모르는 종류가 있는 양은 뺀다(lost에 그 이름) */
export function turnsIn(list: readonly { now: Costed; was: Costed | null }[], gone: readonly Costed[]): { turns: Turn[]; lost: (keyof Whole)[] } {
  const sum = (l: readonly Costed[]): Whole => l.map(wholeOf).reduce<Whole>((m, w) => Object.fromEntries(KEYS.map((k) => [k, m[k] === null || w[k] === null ? null : m[k] + w[k]])) as unknown as Whole, NOTHING);
  const [a, b] = [sum([...list.flatMap((x) => x.was ?? []), ...gone]), sum(list.map((x) => x.now))];
  return { turns: between(a, b), lost: KEYS.filter((k) => a[k] === null || b[k] === null) };
}
export const TURN: Record<keyof Whole, string> = { count: '개수', stockKg: '소재 무게', kg: '부품 무게', cut: '자르는 길이', holes: '구멍 수', bends: '굽힘 수', all: '금액' };
/** 「1.2 kg → 1.5 kg (+0.3 kg)」 */
export function turnText({ key, was, now }: Turn, f: Pick<Fmt, 'num' | 'len'>, kg: (v: number) => string): string {
  const say = (v: number): string => (key === 'stockKg' || key === 'kg' ? kg(v) : key === 'cut' ? f.len(v) : key === 'all' ? f.num(v, 2) : fmtCount(v));
  const more = now - was;
  return `${say(was)} → ${say(now)} (${more < 0 ? '−' : '+'}${say(Math.abs(more))})`;
}

/** 소재의 꼴 */
export const FORM: Record<StockForm, string> = { sheet: '판금', plate: '판', round: '둥근 봉', tube: '관', bar: '각재', shape: '형재', block: '덩어리' };
/** 굽힌 관과 봉은 단면의 이름으로(벤딩 표와 같은 말) */
const BENT: Partial<Record<StockForm, string>> = { round: '굽힌 봉', tube: '굽힌 관', bar: '굽힌 각봉', shape: '굽힌 각관' };
export const formText = (b: Pick<BodyStock, 'form' | 'bent'>): string => (b.bent && BENT[b.form]) || FORM[b.form];
/** 덩어리로 본 까닭(네모를 꽉 채운 것은 말하지 않는다) */
export const WHY: Record<Exclude<StockWhy, 'full'>, string> = {
  thick: '두께는 한결같지만 너비의 ¼보다 두꺼워 판으로 보지 않고 네모 소재로 쟀습니다.',
  free: '자유 곡면이 많아(주물이나 성형품일 수 있음) 네모 소재로 쟀습니다.',
  mixed: '판이나 봉, 같은 모양이 끝까지 이어지는 소재 가운데 어느 것에도 맞지 않아 네모 소재로 쟀습니다.',
};
export const LACK: Record<Lack, string> = {
  stock: '소재를 정하지 못한 형상',
  density: '밀도 없음',
  cut: '자르는 길이를 모름',
  holes: '구멍을 읽지 못함',
  unit: '길이의 단위를 모름',
};
/** 줄 밑에 적을 말 */
export function remarksOf(r: QuoteRow): string[] {
  return [
    ...(!r.places.length ? ['형상 없음'] : r.lost ? ['닫힌 입체가 아니거나 면을 읽지 못해 소재를 정하지 못한 형상이 있습니다.'] : []),
    ...(r.bodies.some((b) => !b.least) ? ['면에 맞춘 크기'] : []),
    ...[...new Set(r.bodies.flatMap((b) => (b.why && b.why !== 'full' ? [WHY[b.why]] : [])))],
    ...(r.bodies.some((b) => b.bent) ? ['굽힌 관과 봉의 길이는 가운데 선을 편 길이입니다. 늘어나는 만큼은 빼지 않았습니다.'] : []),
    ...(r.ways ?? []).map(({ dirs, turn }) => (turn ? (dirs ? `돌려 깎는 부품, 도는 면 밖은 방향 ${fmtCount(dirs)}개` : '돌려 깎는 부품') : `깎는 방향 ${fmtCount(dirs)}개`)),
    ...(r.uncut ? ['두께가 고르지 않거나 가장자리가 비스듬한 판이라 자르는 길이를 재지 못했습니다.'] : []),
    ...(r.bodies.some((b) => b.rough) || r.roughCut ? ['자유 곡면에서 어림한 크기'] : []),
    ...(!r.rho && r.places.length ? ['밀도 없음'] : r.picked && r.rho ? ['고른 재질의 밀도'] : []),
    ...(r.places.length && r.holes === null && !r.lost ? ['구멍을 읽지 못함'] : []),
  ];
}

/** 소재 크기의 글(단위 없이): 둥근 봉 Ø24 × 190 · 관 Ø30 / Ø20 × 12 · 판 200 × 120 × 12(두께가 끝) · 그 밖은 단면 × 길이 */
export function sizeText(b: Pick<BodyStock, 'form' | 'size'>, num: (v: number) => string, size: readonly number[] = b.size): string {
  const [p, q, r] = size.map(num) as [string, string, string];
  if (b.form === 'round') return `Ø${p} × ${q}`;
  if (b.form === 'tube') return `Ø${p} / Ø${q} × ${r}`;
  return b.form === 'plate' || b.form === 'sheet' ? `${r} × ${q} × ${p}` : `${p} × ${q} × ${r}`;
}
/** 구멍 규격 하나의 글 조각들: 지름 · 관통이나 막힘 · 깊이, 단과 바닥, 수. 옮길 낱말은 { ko } */
export function holeWords({ hole: x, n }: { hole: Hole; n: number }, f: Pick<Fmt, 'lenNum' | 'deg'>): (string | { ko: string })[] {
  const say = (b: Bit): string | { ko: string } => (typeof b === 'string' ? b : 'len' in b ? f.lenNum(b.len) : 'deg' in b ? (b.aside ? ` (${f.deg(b.deg)})` : f.deg(b.deg)) : 'n' in b ? fmtCount(b.n) : { ko: b.ko });
  return [`Ø${f.lenNum(x.d)} `, { ko: endWord(x) }, ` ${x.approx ? '≈ ' : ''}${f.lenNum(x.depth)}`, ...holeBits(x).flatMap((l) => [' + ', ...l.map(say)]), ` ×${fmtCount(n)}`];
}
export const holeText = (x: { hole: Hole; n: number }, f: Pick<Fmt, 'lenNum' | 'deg'>, word: (ko: string) => string): string => holeWords(x, f).map((s) => (typeof s === 'string' ? s : word(s.ko))).join('');
