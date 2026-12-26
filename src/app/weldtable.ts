/**
 * 용접 표의 셈(603차 — 순수, DOM 없음): 보이는 그물들을 검사 워커에 묻는 꼴(weldAsk)과, 찾은 이음(weld.ts)을 부품표의 번호로 묶은 줄, 사람이 정한 것으로 셈한 용접 길이와 용착 부피.
 * 제품 탭의 표(weldview.ts)와 저장하는 파일(weldpaper.ts), 가공 견적(quoteview.ts)이 함께 쓴다
 *
 * - 한 줄은 같은 부품 종류의 짝에서 꼴 · 쪽마다의 길이 · 두께 · 각까지 같은 이음들이다. 정하는 것도 줄마다 하나다
 * - 처음에는 모두 켜되, 볼트로 죈 짝과 축과 구멍으로 끼운 짝은 끈다. 다리 길이 · 쪽 · 끊는 길이는 사람이 넣은 것만 쓴다: 앱은 크기를 권하지 않는다
 * - 끊어서 때우면 한 쪽(닫힌 둘레는 그 둘레)마다 간격(앞 토막의 시작에서 다음 토막의 시작까지)으로 들어가는 토막의 수 × 토막의 길이다. 쪽이 토막보다 짧으면 그 쪽은 끝까지
 * - 두 이음이 같은 금을 나눠 가지면(세 부품이 모인 데 — weld.ts) 합에는 번호가 앞선 켠 이음에서 한 번만 센다(604차). 이음마다의 길이는 그대로 적고 겹친 만큼을 따로 말한다
 * - 용착 부피는 다리 길이의 제곱의 반 × 용접 길이다(볼록한 살과 각에 따른 차이는 넣지 않는다). 맞대기는 홈의 꼴을 모르므로 셈하지 않고 그렇게 적는다
 */
import { sceneMm } from './display';
import type { StepDoc } from './doc';
import type { FitSide } from './fittable';
import { holeShape } from './holetable';
import type { WeldJoint, WeldKind, WeldRequest, WeldResult, WeldWhy } from './weld';

/** 보이는 그물들 → 검사 워커의 물음. 같은 형상은 한 번만 보낸다. gap은 mm */
export function weldAsk(d: Pick<StepDoc, 'scene' | 'faces' | 'edges'>, shown: (id: string) => boolean, gap: number): { ask: Omit<WeldRequest, 'id'>; ids: string[]; skipped: number } {
  const mm = 1 / (sceneMm(d.scene.units) || 1);
  const ask: Omit<WeldRequest, 'id'> = { type: 'welds', shapes: [], seats: [], gap: gap * mm, mm };
  const ids: string[] = [];
  const known = new Map<object, number>();
  let skipped = 0;
  for (const m of d.scene.meshes) {
    if (!shown(m.id)) continue;
    let shape = known.get(m.positions);
    if (shape === undefined) {
      const s = holeShape(m, d.faces, d.edges);
      const e = d.edges?.tables[d.edges.tableOf.get(m.id) ?? -1];
      known.set(m.positions, (shape = s && e ? ask.shapes.push({ ...s, ...(e.curveStart && e.curves ? { curveStart: e.curveStart, curves: e.curves } : {}) }) - 1 : -1));
    }
    if (shape < 0) {
      skipped++;
      continue;
    }
    ids.push(m.id);
    ask.seats.push({ shape, ...(m.matrix ? { matrix: Array.from(m.matrix) } : {}), ...(m.origin ? { origin: [...m.origin] } : {}) });
  }
  return { ask, ids, skipped };
}

/** 어디를: 한쪽(가장 긴 쪽) · 모든 쪽 · 두 끝까지 돌려서 */
export type WeldWhere = 'one' | 'all' | 'round';
/** 사람이 정한 것. 길이는 장면 단위이고 넣지 않은 것은 null */
export interface WeldPick {
  on: boolean;
  where: WeldWhere;
  leg: number | null;
  /** 끊어서: 토막의 길이와 간격(시작에서 시작까지) */
  bead: number | null;
  pitch: number | null;
}
export interface WeldRow {
  /** 이음 번호(1부터) */
  no: number;
  a: FitSide;
  b: FitSide;
  kind: WeldKind;
  why?: WeldWhy;
  /** 첫 자리의 이음(길이 · 두께 · 각은 줄의 모든 자리가 같다) */
  joint: WeldJoint;
  places: WeldJoint[];
  pick: WeldPick;
}
export const KIND: Record<WeldKind, string> = { fillet: '필릿', butt: '맞대기', lap: '겹치기', corner: '귀', saddle: '새들' };
export const WHY: Record<WeldWhy, string> = { bolt: '볼트로 죈 짝', fit: '축과 구멍으로 끼운 짝' };
export const WHERE: Record<WeldWhere, string> = { one: '한쪽', all: '양쪽', round: '한 바퀴 돌려' };

/** 이음들을 줄로: 부품 번호의 차례, 그 안에서 긴 것부터. mm는 장면 단위로 1 mm */
export function weldRows(r: Pick<WeldResult, 'joints'>, ids: readonly string[], side: ReadonlyMap<string, FitSide>, nameOf: (id: string) => string, mm: number, first: Omit<WeldPick, 'on'>): WeldRow[] {
  const sideOf = (k: number): FitSide => side.get(ids[k]!) ?? { no: null, name: nameOf(ids[k]!), body: 0 };
  const rank = (s: FitSide): number => (s.no ?? 1e9) + s.body / 1e4;
  const near = (a: number, b: number): boolean => a === b || Math.abs(a - b) <= 0.02 * mm + 1e-5 * Math.max(a, b);
  const same = (p: WeldJoint, q: WeldJoint): boolean =>
    p.kind === q.kind && p.why === q.why && !p.line === !q.line && p.sides.length === q.sides.length && p.sides.every((s, i) => near(s.long, q.sides[i]!.long)) && near(p.round, q.round) && near(p.ta, q.ta) && near(p.tb, q.tb) && p.angle.every((v, i) => Math.abs(v - q.angle[i]!) < 2e-3);
  const groups = new Map<string, WeldRow[]>();
  for (const was of r.joints) {
    let x = was;
    // 끝과 옆이 갈리지 않는 짝(맞대기 · 겹치기)은 번호가 작은 부품을 앞에
    if ((x.kind === 'butt' || x.kind === 'lap') && rank(sideOf(x.a)) > rank(sideOf(x.b))) x = { ...x, a: x.b, b: x.a, ta: x.tb, tb: x.ta, faces: [x.faces[1], x.faces[0]] };
    const [a, b] = [sideOf(x.a), sideOf(x.b)];
    const key = `${a.no ?? a.name}/${a.body} ${b.no ?? b.name}/${b.body}`;
    const list = groups.get(key) ?? [];
    groups.set(key, list);
    const had = list.find((q) => same(q.joint, x));
    if (had) had.places.push(x);
    else list.push({ no: 0, a, b, kind: x.kind, ...(x.why ? { why: x.why } : {}), joint: x, places: [x], pick: { ...first, on: !x.why } });
  }
  const rows = [...groups.values()].flat().sort((p, q) => Number(!!p.why) - Number(!!q.why) || rank(p.a) - rank(q.a) || rank(p.b) - rank(q.b) || q.joint.sides[0]!.long - p.joint.sides[0]!.long);
  rows.forEach((x, i) => (x.no = i + 1));
  return rows;
}
/** 자리의 이름: 줄의 번호, 자리가 여럿이면 3-2 */
export const placeNo = (x: WeldRow, i: number): string => (x.places.length > 1 ? `${x.no}-${i + 1}` : String(x.no));

const TINY = 1e-6;
/** 고를 수 있는 것: 쪽이 하나뿐이면 양쪽이 없고, 끝이 없으면 돌릴 것이 없다 */
export const wheres = ({ joint: j }: Pick<WeldRow, 'joint'>): WeldWhere[] => {
  const all = j.sides.reduce((n, s) => n + s.long, 0);
  return ['one', ...(j.sides.length > 1 ? (['all'] as const) : []), ...(j.round > all * (1 + TINY) ? (['round'] as const) : [])];
};
/** 정한 쪽들의 길이. 고른 것이 이 이음에 없으면(쪽이 하나뿐인데 양쪽) 있는 데까지 */
export function reaches(x: Pick<WeldRow, 'joint' | 'pick'>): number[] {
  const { sides, round } = x.joint;
  const { where } = x.pick;
  if (where === 'round' && wheres(x).includes('round')) return [round];
  return where === 'one' ? [sides[0]!.long] : sides.map((s) => s.long);
}
/** 끊어서 때운 토막의 수. 끊지 않거나 쪽이 토막보다 짧으면 0 */
export const beads = (long: number, { bead, pitch }: Pick<WeldPick, 'bead' | 'pitch'>): number => (bead === null || pitch === null || pitch <= bead || long <= bead ? 0 : Math.floor((long - bead) / pitch + 1e-9) + 1);
/** 한 자리의 이음 길이와 용접 길이, 토막의 수, 용착 부피(다리 길이를 넣지 않았거나 맞대기면 null) */
export function weldOf(x: Pick<WeldRow, 'joint' | 'pick' | 'kind'>): { seam: number; weld: number; beads: number; volume: number | null } {
  const l = reaches(x);
  let [weld, n] = [0, 0];
  for (const v of l) {
    const k = beads(v, x.pick);
    n += k;
    weld += k ? k * x.pick.bead! : v;
  }
  return { seam: l.reduce((s, v) => s + v, 0), weld, beads: n, volume: x.kind === 'butt' || x.pick.leg === null ? null : (x.pick.leg ** 2 / 2) * weld };
}
/** 켠 이음들에서 앞의 이음이 이미 센 용접 길이(604차): 줄마다 자리의 차례로. 같은 금은 고른 쪽끼리 겹칠 때만이다 */
export function weldTwice(rows: readonly WeldRow[]): Map<WeldRow, { seam: number; weld: number }[]> {
  const out = new Map<WeldRow, { seam: number; weld: number }[]>();
  const took = new Map<number, ReadonlySet<number>>();
  for (const x of rows) {
    if (!x.pick.on) continue;
    const w = weldOf(x);
    const { where } = x.pick;
    const round = where === 'round' && wheres(x).includes('round');
    const sides = new Set([...(where === 'one' ? [0] : x.joint.sides.map((_, i) => i)), ...(round ? [-1] : [])]);
    out.set(x, x.places.map((j) => {
      const runs = (j.shared ?? []).filter((s) => sides.has(s.side) && took.get(s.joint)?.has(s.theirs)).sort((p, q) => p.side - q.side || p.from - q.from);
      let [seam, side, end] = [0, NaN, 0];
      for (const s of runs) {
        if (s.side !== side) [side, end] = [s.side, 0];
        seam += Math.max(0, s.to - Math.max(end, s.from));
        end = Math.max(end, s.to);
      }
      took.set(j.nth, sides);
      return { seam, weld: w.seam > 0 ? (seam * w.weld) / w.seam : 0 };
    }));
  }
  return out;
}
export interface WeldSums {
  /** 켠 이음의 자리 수와, 이음 길이 · 용접 길이의 합 */
  places: number;
  seam: number;
  weld: number;
  /** 용착 부피의 합과, 셈하지 못한 자리(맞대기 · 다리 길이를 넣지 않은 것) */
  volume: number;
  butt: number;
  noLeg: number;
  /** 두 이음에 겹쳐 한 번만 센 이음 길이(604차) */
  twice: number;
}
/** 줄의 모든 자리에서 앞의 이음이 이미 센 것 */
export const twiceOf = (m: ReturnType<typeof weldTwice>, x: WeldRow, k: 'seam' | 'weld'): number => (m.get(x) ?? []).reduce((n, v) => n + v[k], 0);
export function weldSums(rows: readonly WeldRow[]): WeldSums {
  const s: WeldSums = { places: 0, seam: 0, weld: 0, volume: 0, butt: 0, noLeg: 0, twice: 0 };
  const twice = weldTwice(rows);
  for (const x of rows) {
    if (!x.pick.on) continue;
    const n = x.places.length;
    const w = weldOf(x);
    const [seam, weld] = [twiceOf(twice, x, 'seam'), twiceOf(twice, x, 'weld')];
    s.places += n;
    s.seam += w.seam * n - seam;
    s.weld += w.weld * n - weld;
    s.twice += seam;
    if (w.volume !== null) s.volume += w.volume * n - (x.pick.leg! ** 2 / 2) * weld;
    else if (x.kind === 'butt') s.butt += n;
    else s.noLeg += n;
  }
  return s;
}
/** 사용자가 넣은 1 m의 값과 1분에 용접하는 길이(mm). 넣지 않은 것은 null */
export interface WeldRates {
  metre: number | null;
  speed: number | null;
}
const cents = (v: number): number => Math.round((v + Number.EPSILON * v) * 100) / 100;
/** 용접하는 시간(분)과 금액. 단위를 모르거나 넣지 않았으면 null. mm는 장면 단위로 1 mm */
export function weldCost(s: Pick<WeldSums, 'weld'>, r: WeldRates, mm: number): { minutes: number | null; money: number | null } {
  const long = s.weld / mm;
  return { minutes: r.speed ? long / r.speed : null, money: r.metre === null ? null : cents((r.metre * long) / 1000) };
}

// ───────────────────────── 고친 판에 이어지기 ─────────────────────────

/** 남긴 줄 하나: 두 부품의 이름과 꼴 · 길이 · 첫 자리(장면 단위 — mm로), 정한 것 */
export interface KeptWeld {
  a: string;
  b: string;
  kind: WeldKind;
  long: number;
  at: [number, number, number];
  pick: WeldPick;
}
const nameKey = (s: FitSide): string => `${s.name}/${s.body}`;
export const keptWeld = (x: WeldRow, mm: number): KeptWeld => ({
  a: nameKey(x.a), b: nameKey(x.b), kind: x.kind, long: x.joint.sides[0]!.long / mm, at: x.joint.at.map((v) => v / mm) as KeptWeld['at'],
  pick: { ...x.pick, leg: x.pick.leg === null ? null : x.pick.leg / mm, bead: x.pick.bead === null ? null : x.pick.bead / mm, pitch: x.pick.pitch === null ? null : x.pick.pitch / mm },
});
/**
 * 남긴 것을 지금의 줄에 잇는다. 이름이 같은 두 부품(앞뒤가 바뀐 것도)의 이음끼리, 꼴이 같은 것 가운데 자리와 길이가 가장 가까운 것부터 하나씩. 돌려주는 것은 이은 줄의 수와, 짝을 찾지 못한 남긴 것의 수
 */
export function carryWelds(rows: readonly WeldRow[], kept: readonly KeptWeld[], mm: number): { joined: number; lost: number } {
  const ties: { x: WeldRow; k: number; off: number }[] = [];
  rows.forEach((x) =>
    kept.forEach((k, i) => {
      const [p, q] = [nameKey(x.a), nameKey(x.b)];
      if (!((k.a === p && k.b === q) || (k.a === q && k.b === p)) || k.kind !== x.kind) return;
      const move = x.places.reduce((m, j) => Math.min(m, Math.hypot(...j.at.map((v, c) => v / mm - k.at[c]!))), Infinity);
      ties.push({ x, k: i, off: move + Math.abs(x.joint.sides[0]!.long / mm - k.long) });
    }),
  );
  const [done, used] = [new Set<WeldRow>(), new Set<number>()];
  for (const { x, k } of ties.sort((p, q) => p.off - q.off)) {
    if (done.has(x) || used.has(k)) continue;
    done.add(x);
    used.add(k);
    const { pick } = kept[k]!;
    const by = (v: number | null): number | null => (v === null ? null : v * mm);
    x.pick = { on: pick.on, where: pick.where, leg: by(pick.leg), bead: by(pick.bead), pitch: by(pick.pitch) };
  }
  return { joined: done.size, lost: kept.length - used.size };
}
