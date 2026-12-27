/**
 * 원판에 앉힐 부품을 모으고 앉힌 것을 세는 일(606차 — 순수, DOM 없음): 문서의 그물 → 두께와 재질이 같은 것끼리의 묶음(판금은 전개도 flatjob.ts의 것), 묶음 → 워커의 물음, 놓은 자리 → 장수 · 쓴 몫 ·
 * 자르는 길이 · 뚫는 수 · 금액. 앉히기의 창(nestview.ts)과 저장하는 파일(nestpaper.ts), 가공 견적의 줄(nestline.ts)이 함께 쓴다.
 *
 * - 길이는 mm다(단위를 모르는 파일은 그 수 그대로). 화면과 파일에 적을 때 문서의 단위로 되돌린다
 * - 개수는 놓인 자리마다 센다(하위 조립을 여러 번 썼으면 그만큼). 거울에 비친 자리는 다른 부품이다: 뒤집어 놓아도 된다고 하지 않으면 같은 것으로 자를 수 없다
 * - 자르는 길이는 바깥 윤곽과 구멍의 둘레를 파일의 식으로 잰 것이고, 뚫는 수는 윤곽마다 한 번이다(나란한 변을 함께 자르는 것은 셈하지 않는다)
 */
import { type KindRow, kindRows } from './bom';
import type { StepDoc } from './doc';
import { sceneMm } from './display';
import { lay, nameOf } from './flatjob';
import { scaleOf } from './holetable';
import { boxOf, type Fault, faults, goBy, type NestAsk, type NestPart, type NestResult, type P2, placeOf, poseOf, restOf, scrap, type Seat, sizeAt, type Stock, within } from './nest';
import { type Conic, curveOf, flip, onConic, type Seg } from './outline';
import { lengthOf } from './quote';
import { type FlatSheet, mapSeg, type SheetPlan } from './sheetflat';
import type { SheetFail, SheetResult } from './sheetmetal';
import { thin } from './stock';

/** 앉힐 부품 하나. label은 배치도와 표의 번호(부품표의 번호, 한 번호에 모양이 여럿이면 3-1 · 3-2) */
export interface NestKind {
  label: string;
  name: string;
  /** 그 형상이 놓인 그물들 */
  ids: string[];
  mirror: boolean;
  /** 펼친 모양(mm)과 굽힘 */
  flat: FlatSheet;
  plan: SheetPlan;
  /** 앉힐 때 쓰는 꺾은선과, 다시 잴 때 쓰는 더 고운 꺾은선 */
  part: NestPart;
  fine: NestPart;
  /** 구멍을 뺀 넓이(mm²) · 윤곽의 길이(mm) · 윤곽의 수 */
  area: number;
  cut: number;
  loops: number;
  /** 번호를 적을 자리와, 거기서 가장자리까지 */
  spot: { at: P2; r: number };
}
export interface NestGroup {
  key: string;
  /** 두께(mm)와 재질(없으면 빈 글) */
  t: number;
  material: string;
  kinds: NestKind[];
}
/** 앉히지 않은 까닭: 판금 전개도의 까닭에 더해, lap 펼치면 겹침, block 판으로 보기에는 두꺼움, skew 축마다 다르게 늘린 자리 */
export type NestWhy = SheetFail | 'lap' | 'block' | 'skew';

/** 꺾은선이 벗어나도 되는 만큼(mm): 앉힐 때와 다시 잴 때 */
const [ROUGH, FINE] = [0.05, 0.004];
const TURN = 2 * Math.PI;

/** 고리 하나를 꺾은선으로. dev는 곡선에서 벗어난 만큼의 위 한계 */
export function pathOf(segs: readonly Seg[], tol: number): { pts: P2[]; dev: number } {
  const pts: P2[] = [];
  let dev = 0;
  const round = (s: Conic): void => {
    const r = Math.max(Math.hypot(...s.u), Math.hypot(...s.v));
    const span = s.t1 - s.t0;
    const n = Math.max(1, Math.ceil(Math.abs(span) / (2 * Math.acos(Math.max(0.5, 1 - tol / r)))));
    dev = Math.max(dev, r * (1 - Math.cos(Math.abs(span) / n / 2)));
    const ts = Array.from({ length: n }, (_, i) => i / n);
    // 가장 왼쪽 · 오른쪽 · 위 · 아래인 점은 꼭 넣는다: 두른 네모가 식의 것과 같게
    for (const k of [0, 1] as const) for (let t = Math.atan2(s.v[k], s.u[k]) - 2 * TURN, i = 0; i < 10; i++, t += Math.PI) if ((t - s.t0) / span > 1e-9 && (t - s.t0) / span < 1 - 1e-9) ts.push((t - s.t0) / span);
    ts.sort((a, b) => a - b).forEach((t, i) => void ((i && t - ts[i - 1]! < 1e-9) || pts.push(onConic(s, s.t0 + span * t))));
  };
  for (const s of segs) {
    if (s.kind === 'line') pts.push(s.a);
    else if (s.kind === 'poly') for (let i = 0; i < s.pts.length - 1; i++) pts.push(s.pts[i]!);
    else if (s.kind === 'conic') round(s);
    else {
      const c = curveOf(s);
      const at = (t: number): P2 => {
        const [p] = c.evalDerivs(t, 0) as unknown as [readonly number[]];
        return [p[0]!, p[1]!];
      };
      const rec = (a: number, p: P2, b: number, q: P2, deep: number): void => {
        const off = [0.25, 0.5, 0.75].reduce((m, w) => {
          const x = at(a + (b - a) * w);
          const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
          return Math.max(m, l > 0 ? Math.abs((q[0] - p[0]) * (x[1] - p[1]) - (q[1] - p[1]) * (x[0] - p[0])) / l : Math.hypot(x[0] - p[0], x[1] - p[1]));
        }, 0);
        if (off > 0.7 * tol && deep < 12) {
          const m = (a + b) / 2;
          const x = at(m);
          rec(a, p, m, x, deep + 1);
          rec(m, x, b, q, deep + 1);
        } else {
          pts.push(p);
          dev = Math.max(dev, tol, off);
        }
      };
      const ks = [...new Set(s.knots)];
      ks.slice(1).forEach((b, i) => rec(ks[i]!, at(ks[i]!), b, at(b), 0));
    }
  }
  return { pts: pts.filter((p, i) => Math.hypot(p[0] - pts[(i + 1) % pts.length]![0], p[1] - pts[(i + 1) % pts.length]![1]) > 1e-9), dev };
}
export function partOf(flat: FlatSheet, n: number, tol: number): NestPart {
  const all = flat.loops.map((l) => pathOf(l.segs, tol));
  return { loops: all.map((x) => x.pts), size: flat.size, dev: all.reduce((m, x) => Math.max(m, x.dev), 0), n };
}
/** 가장자리와 굽힘선에서 가장 먼 속의 자리(칸 열둘 × 열둘로 찾아 두 번 좁힌다) */
export function spotOf(part: NestPart, bends: readonly { a: P2; b: P2 }[] = []): NestKind['spot'] {
  const p = poseOf(part, 0, 0, false);
  const E = [...p.E, ...bends.flatMap(({ a, b }) => [...a, ...b])];
  const far = (x: number, y: number): number => {
    if (!within(p.E, 0, 0, x, y)) return -1;
    let d = Infinity;
    for (let k = 0; k < E.length; k += 4) {
      const [ax, ay, bx, by] = [E[k]!, E[k + 1]!, E[k + 2]! - E[k]!, E[k + 3]! - E[k + 1]!];
      const t = Math.min(1, Math.max(0, ((x - ax) * bx + (y - ay) * by) / (bx * bx + by * by || 1)));
      d = Math.min(d, Math.hypot(x - ax - bx * t, y - ay - by * t));
    }
    return d;
  };
  let [at, r]: [P2, number] = [[p.w / 2, p.h / 2], -1];
  let [cx, cy, w, h] = [p.w / 2, p.h / 2, p.w, p.h];
  for (let round = 0; round < 3; round++) {
    for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) {
      const q: P2 = [cx + ((i + 0.5) / 12 - 0.5) * w, cy + ((j + 0.5) / 12 - 0.5) * h];
      const d = far(...q);
      if (d > r * (1 + 1e-9)) [at, r] = [q, d];
    }
    [cx, cy] = at;
    [w, h] = [w / 6, h / 6];
  }
  return { at, r: Math.max(0, r) };
}
const zoomed = (f: FlatSheet, k: number): FlatSheet => {
  if (k === 1) return f;
  const go = (p: readonly number[]): P2 => [p[0]! * k, p[1]! * k];
  return { ...f, loops: f.loops.map((l) => ({ ...l, segs: l.segs.map((s) => mapSeg(s, go)) })), bends: f.bends.map((b) => ({ ...b, a: go(b.a), b: go(b.b) })), size: go(f.size), area: f.area * k * k };
};

/** 켠 그물들을 두께와 재질마다의 묶음으로(두꺼운 것부터가 아니라 얇은 것부터). known은 형상마다의 판금 답(굽힌 곳이 없는 판까지 읽은 것) */
export function gather(d: StepDoc, ids: ReadonlySet<string>, known: ReadonlyMap<Float32Array, SheetResult>, rows: readonly KindRow[] = kindRows(d)): { groups: NestGroup[]; rest: [NestWhy, number][] } {
  const mm = sceneMm(d.scene.units) || 1;
  const rowOf = new Map(rows.flatMap((r) => r.places.flatMap((p) => p.ids.map((id): [string, KindRow] => [id, r]))));
  const rest = new Map<NestWhy, number>();
  const lose = (why: NestWhy): void => {
    rest.set(why, (rest.get(why) ?? 0) + 1);
  };
  interface Kept extends NestKind {
    row: KindRow | undefined;
    shape: Float32Array;
    k: number;
    t: number;
    material: string;
  }
  const kept: Kept[] = [];
  const missed = new Map<Float32Array, NestWhy>();
  for (const m of d.scene.meshes) {
    if (!ids.has(m.id)) continue;
    const row = rowOf.get(m.id);
    const material = row?.material ?? '';
    const result = known.get(m.positions);
    if (!result || 'why' in result) {
      lose(result?.why ?? 'mesh');
      continue;
    }
    const k = scaleOf(m.matrix);
    if (!k) {
      lose('skew');
      continue;
    }
    const M = m.matrix;
    const mirror = !!M && M[0]! * (M[5]! * M[10]! - M[9]! * M[6]!) - M[4]! * (M[1]! * M[10]! - M[9]! * M[2]!) + M[8]! * (M[1]! * M[6]! - M[5]! * M[2]!) < 0;
    const had = kept.find((x) => x.shape === m.positions && x.mirror === mirror && x.row === row && x.material === material && Math.abs(x.k - k) <= 1e-6 * k);
    if (had) {
      had.ids.push(m.id);
      continue;
    }
    const name = nameOf(d, m.id);
    const lost = missed.get(m.positions);
    const laid = lost ? null : lay(d, { shape: m.positions, ids: [m.id], name, mirror, result });
    const flat = laid?.flat && zoomed(laid.flat, k * mm);
    const t = result.t * k * mm;
    if (!flat || (!result.bends.length && !thin(t, Math.min(...flat.size)))) {
      const why = lost ?? (flat ? 'block' : 'lap');
      missed.set(m.positions, why);
      lose(why);
      continue;
    }
    const part = partOf(flat, 0, ROUGH);
    kept.push({
      label: '', name, ids: [m.id], mirror, flat, plan: result, part, fine: partOf(flat, 0, FINE), area: flat.area,
      cut: flat.loops.reduce((n, l) => n + l.segs.reduce((v, s) => v + lengthOf(s), 0), 0), loops: flat.loops.length, spot: spotOf(part, flat.bends), row, shape: m.positions, k, t, material,
    });
  }
  // 번호: 부품표의 것. 한 번호에 모양이 여럿이면 3-1 · 3-2
  let loose = rows.length;
  const by = new Map<number, Kept[]>();
  for (const x of kept) {
    const no = x.row?.no ?? ++loose;
    by.set(no, [...(by.get(no) ?? []), x]);
  }
  for (const [no, l] of by) l.forEach((x, i) => (x.label = l.length > 1 ? `${no}-${i + 1}` : String(no)));
  const order = new Map([...by].flatMap(([no, l]) => l.map((x, i): [Kept, number] => [x, no + i / 1e4])));
  const groups: (NestGroup & { kinds: Kept[] })[] = [];
  for (const x of kept.sort((a, b) => order.get(a)! - order.get(b)!)) {
    const g = groups.find((q) => q.material === x.material && Math.abs(q.t - x.t) <= Math.max(2e-3, 1e-5 * x.t));
    if (g) g.kinds.push(x);
    else groups.push({ key: `${x.material} ${x.t.toFixed(3)}`, t: x.t, material: x.material, kinds: [x] });
  }
  return { groups: groups.sort((a, b) => a.t - b.t || (a.material < b.material ? -1 : 1)), rest: [...rest].sort((a, b) => b[1] - a[1]) };
}

/** 창에 넣은 것(길이는 mm) */
export interface NestUse {
  sheet: P2;
  /** 608차: 그 밖의 원판. 수가 있으면 남은 토막이다 */
  more: Stock[];
  gap: number;
  edge: number;
  turns: NestAsk['turns'];
  flip: boolean;
  how: NestAsk['how'];
  /** 조립의 몇 벌 */
  sets: number;
}
export interface NestPrices {
  /** 원판 한 장 · 자르는 길이 1 m · 뚫기 1번 */
  sheet: number | null;
  metre: number | null;
  pierce: number | null;
}
/** 묶음 하나의 물음. off는 끈 부품의 자리, across는 결에 직각으로 놓을 부품의 자리 */
export function askOf(g: NestGroup, use: NestUse, off: ReadonlySet<number>, across: ReadonlySet<number>, how: 'part' | 'fine' = 'part', price: number | null = null): NestAsk {
  const { sheet, more, gap, edge, turns, flip } = use;
  return { sheet, gap, edge, turns, flip, how: use.how, ...(more.length ? { more, price } : {}), parts: g.kinds.map((k, i) => ({ ...k[how], n: off.has(i) ? 0 : k.ids.length * use.sets, ...(across.has(i) ? { across: true } : {}) })) };
}
export type NestRequest = { id: number; type: 'nests'; asks: NestAsk[] };
/** best는 몇째 묶음의 지금까지 가장 나은 답 */
export type NestResponse = { id: number; type: 'progress'; at: number; part: number } | { id: number; type: 'best'; at: number; result: NestResult } | { id: number; type: 'nests' } | { id: number; type: 'error'; message: string };

/** 원판 한 장(같은 배치가 여럿이면 그 번호들) */
export interface Layout {
  seats: Seat[];
  /** 원판의 크기와 그 번호(nest.ts sizeAt) */
  size: P2;
  of: number;
  /** 몇째 원판들인지(0부터) */
  nos: number[];
  /** 부품이 차지한 넓이 · 자르는 길이 · 뚫는 수(한 장) */
  area: number;
  cut: number;
  loops: number;
  /** 남는 가장 넓은 네모 [x, y, 가로, 세로] */
  rest: readonly [number, number, number, number] | null;
}
export function layouts(g: NestGroup, ask: NestAsk, sheets: readonly Seat[][], of: readonly number[]): Layout[] {
  const out: (Layout & { key: string })[] = [];
  sheets.forEach((seats, no) => {
    const own = of[no] ?? 0;
    const key = `${own} ${seats.map((s) => `${s.part} ${s.x.toFixed(3)} ${s.y.toFixed(3)} ${s.turn} ${s.flip}`).sort((a, b) => (a < b ? -1 : 1)).join()}`;
    const had = out.find((x) => x.key === key);
    if (had) {
      had.nos.push(no);
      return;
    }
    const sum = (of: (k: NestKind) => number): number => seats.reduce((n, s) => n + of(g.kinds[s.part]!), 0);
    const size = sizeAt(ask, own);
    out.push({ key, seats, size, of: own, nos: [no], area: sum((k) => k.area), cut: sum((k) => k.cut), loops: sum((k) => k.loops), rest: restOf({ sheet: size, gap: ask.gap }, seats.map((s) => [s.x, s.y, ...boxOf(ask.parts[s.part]!, s)])) });
  });
  return out;
}
export interface NestSum {
  /** 새 원판의 장수와, 쓴 남은 토막의 수 */
  sheets: number;
  scraps: number;
  /** 넓이의 합으로만 본 새 원판의 하한(남은 토막은 모두 꽉 채운 것으로) */
  least: number;
  pieces: number;
  /** 온 원판의 넓이의 합 */
  room: number;
  /** 값을 넣지 않아 금액에서 빠진 새 원판의 장수(넣은 값이 하나도 없으면 0) */
  unpriced: number;
  /** 온 원판의 넓이 가운데 부품의 몫 */
  used: number;
  cut: number;
  loops: number;
  money: number | null;
}
const cents = (v: number): number => Math.round((v + Number.EPSILON * v) * 100) / 100;
export function sumOf(ask: NestAsk, all: readonly Layout[], p: NestPrices): NestSum {
  const sum = (of: (l: Layout) => number): number => all.reduce((n, l) => n + of(l) * l.nos.length, 0);
  const inner = ([w, h]: P2): number => Math.max(0, w - 2 * ask.edge) * Math.max(0, h - 2 * ask.edge);
  const worth = (l: Layout): number | null => (l.of ? ask.more![l.of - 1]!.price : p.sheet);
  const [sheets, scraps, area, cut, loops, room] = [sum((l) => Number(!scrap(ask, l.of))), sum((l) => Number(scrap(ask, l.of))), sum((l) => l.area), sum((l) => l.cut), sum((l) => l.loops), sum((l) => l.size[0] * l.size[1])];
  const priced = all.some((l) => worth(l) !== null);
  const terms = [priced ? cents(sum((l) => worth(l) ?? 0)) : null, p.metre === null ? null : cents((p.metre * cut) / 1000), p.pierce === null ? null : cents(p.pierce * loops)].filter((v): v is number => v !== null);
  const more = ask.more ?? [];
  const biggest = Math.max(inner(ask.sheet), ...more.map((x) => (x.n === null ? inner(x.size) : 0)));
  const old = more.reduce((n, x) => n + (x.n ?? 0) * inner(x.size), 0);
  return {
    sheets, scraps, least: biggest > 0 ? Math.max(0, Math.ceil((area - old) / biggest - 1e-9)) : 0, pieces: sum((l) => l.seats.length), room, used: room ? area / room : 0, cut, loops,
    unpriced: priced ? sum((l) => Number(!scrap(ask, l.of) && worth(l) === null)) : 0, money: terms.length ? cents(terms.reduce((n, v) => n + v, 0)) : null,
  };
}
/** 묶음 하나의 지금: 넣은 것과 앉힌 것 */
export interface NestTab {
  g: NestGroup;
  use: NestUse;
  /** 원판 한 장의 값 */
  price: number | null;
  /** 끈 부품과, 결에 직각으로 놓을 부품의 자리 */
  off: Set<number>;
  across: Set<number>;
  sheets: Seat[][];
  /** 원판마다의 크기(nest.ts sizeAt의 번호 — sheets와 같은 차례) */
  of: number[];
  /** 부품마다 사람이 원판에서 뺀 수와, 원판에 들어가지 않은 수 */
  out: number[];
  left: number[];
  all: Layout[];
  sum: NestSum;
  /** 어긋난 데(sheet는 몇째 배치인지) */
  faults: Fault[];
  /** 되돌릴 앞의 배치들 */
  past: { sheets: Seat[][]; of: number[]; out: number[] }[];
}
const measured = new WeakMap<Seat[], Fault[]>();
/** 놓은 자리가 바뀐 뒤 셀 것을 다시 센다. 고운 꺾은선으로 처음부터 재고, 바뀌지 않은 원판은 앞의 답을 쓴다 */
export function settle(t: NestTab, metre: NestPrices): void {
  t.of = t.of.filter((_, i) => t.sheets[i]!.length);
  t.sheets = t.sheets.filter((l) => l.length);
  const ask = askOf(t.g, t.use, t.off, t.across);
  t.all = layouts(t.g, ask, t.sheets, t.of);
  t.sum = sumOf(ask, t.all, { ...metre, sheet: t.price });
  const fine = askOf(t.g, t.use, t.off, t.across, 'fine');
  const got = fine.parts.map(() => 0);
  for (const l of t.sheets) for (const s of l) got[s.part]!++;
  t.faults = [
    // 같은 배치는 한 번만 잰다
    ...t.all.flatMap(({ seats, size }, sheet) => {
      let had = measured.get(seats);
      if (!had) measured.set(seats, (had = faults({ ...fine, sheet: size }, [seats])));
      return had.map((x) => ({ ...x, sheet }));
    }),
    ...fine.parts.flatMap((p, a): Fault[] => (got[a]! + (t.out[a] ?? 0) + (t.left[a] ?? 0) === p.n ? [] : [{ sheet: -1, why: 'count', a, d: got[a]! }])),
  ];
}
/** 원판 번호의 글: 「1」 · 「1 ~ 3」 · 「1, 4」 */
export function numbersText(nos: readonly number[]): string {
  const runs: [number, number][] = [];
  for (const n of nos) {
    const last = runs[runs.length - 1];
    if (last && n === last[1] + 1) last[1] = n;
    else runs.push([n, n]);
  }
  return runs.map(([a, b]) => (a === b ? `${a + 1}` : `${a + 1}–${b + 1}`)).join(', ');
}
/** 돌려 놓는 법과 놓는 법의 글(화면의 고르기 칸과 종이의 조건이 같다) */
/** 배치도(화면 · 종이)의 두 굽힘선. 뒤집어 놓은 부품은 놓인 그대로의 쪽이다(placed) */
export const BENDS = '굽힘선: 일점쇄선은 위로(보는 쪽으로), 점선은 아래로 굽힙니다.';
export const TURNS: Record<NestAsk['turns'], string> = { grain: '돌리지 않거나 반 바퀴만(결 방향)', quarter: '90°씩', fine: '15°씩' };
export const HOW: Record<NestAsk['how'], string> = { shape: '윤곽 그대로(오목한 데와 큰 구멍 안에도)', box: '두른 네모로' };

/** 놓은 부품의 윤곽(원과 곡선은 식 그대로)과 굽힘선을 원판의 자리로. 뒤집어 놓은 것은 굽히는 쪽도 뒤집힌다 */
export function placed(k: NestKind, s: Seat): { loops: { segs: Seg[]; hole: boolean }[]; bends: { a: P2; b: P2; up: boolean; no: number }[]; spot: P2 } {
  const m = placeOf(k.part, s);
  const go = (p: readonly number[]): P2 => goBy(m, p);
  return {
    // 뒤집으면 도는 쪽도 바꿔 재료가 왼쪽에 남게
    loops: k.flat.loops.map((l) => ({ hole: l.hole, segs: s.flip ? l.segs.map((x) => flip(mapSeg(x, go))).reverse() : l.segs.map((x) => mapSeg(x, go)) })),
    bends: k.flat.bends.map((b) => ({ a: go(b.a), b: go(b.b), no: b.no, up: k.plan.bends[b.no]!.up !== s.flip })),
    spot: go(k.spot.at),
  };
}

/** 앉힌 것(문서마다). 창을 닫았다 열어도 옮긴 자리가 남고, 가공 견적이 합을 읽는다 */
export const nested = new WeakMap<StepDoc, NestTab[]>();
