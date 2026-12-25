/**
 * 끼움 표의 셈(591차 — 순수, DOM 없음): 찾은 짝(fits.ts)을 부품표의 번호로 묶어 줄로 만들고, 사용자가 넣은 한계를 벗어난 것을 가리고, CSV 줄을 만든다. 제품 탭의 표(fitsview.ts)와
 * PDF(fitspaper.ts)가 이 줄을 함께 쓴다.
 *
 * - 한 줄은 같은 부품 종류의 짝에서 지름 · 어긋남 · 기울기까지 같은 자리들이다. 볼트 열둘 가운데 하나만 밀렸으면 그것은 다른 줄이다
 * - 틈은 구멍 지름 − 축 지름이다. 음수면 지름이 겹친 것이고, 억지 끼움인지 나사인지 틀린 치수인지는 말하지 않는다
 * - 한계는 사용자가 넣은 것뿐이다. 비워 두면 가리지 않는다
 */
import type { PartAsk } from './bom';
import type { Fmt } from './display';
import type { StepDoc } from './doc';
import type { Fit, FitRequest, FitResult } from './fits';
import { holeShape } from './holetable';

/** 한계(장면 단위). 없으면 null */
export interface FitLimits {
  min: number | null;
  max: number | null;
  off: number | null;
}
/** 짝의 한쪽: 부품표의 번호(제품 구조에 없으면 null) · 이름, 바디가 여럿인 부품이면 몇째 바디인지 */
export interface FitSide {
  no: number | null;
  name: string;
  body: number;
}
export interface FitRow {
  kind: Fit['kind'];
  a: FitSide;
  b: FitSide;
  da: number;
  db: number;
  off: number;
  tilt: number;
  /** 축과 구멍: 지름의 틈과 가장 좁은 쪽의 틈(음수면 벽과 겹친다) */
  gap: number | null;
  tight: number | null;
  /** 맞댄 구멍: 두 구멍을 곧게 지날 수 있는 가장 굵은 지름 */
  pass: number | null;
  slot: number;
  half: boolean;
  places: Fit[];
}
export type FitFault = 'low' | 'high' | 'off';

/** 보이는 그물들 → 검사 워커의 물음. 같은 형상은 한 번만 보낸다. skipped는 닫힌 입체가 아니거나 면 표가 없어 보내지 않은 그물의 수 */
export function fitAsk(d: Pick<StepDoc, 'scene' | 'faces' | 'edges'>, shown: (id: string) => boolean): { ask: Omit<FitRequest, 'id'>; ids: string[]; skipped: number } {
  const ask: Omit<FitRequest, 'id'> = { type: 'fits', shapes: [], seats: [] };
  const ids: string[] = [];
  const known = new Map<object, number>();
  let skipped = 0;
  for (const m of d.scene.meshes) {
    if (!shown(m.id)) continue;
    let shape = known.get(m.positions);
    if (shape === undefined) {
      const s = holeShape(m, d.faces, d.edges);
      known.set(m.positions, (shape = s ? ask.shapes.push(s) - 1 : -1));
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

const near = (a: number, b: number, by: number): boolean => Math.abs(a - b) <= by;

/** 그물마다 부품표의 번호 · 이름 · 몇째 바디 */
export function sidesOf(parts: Pick<PartAsk, 'list'>): Map<string, FitSide> {
  const side = new Map<string, FitSide>();
  for (const { no, name, id, places } of parts.list) for (const own of places) own.forEach((m, i) => side.set(m, { no, name: name && id && id !== name ? `${name} (${id})` : name || id, body: own.length > 1 ? i + 1 : 0 }));
  return side;
}
/** 짝들을 줄로: 축과 구멍이 먼저, 그 안에서 부품 번호 · 지름 · 어긋남의 차례 */
export function fitRows(r: Pick<FitResult, 'list'>, ids: readonly string[], parts: Pick<PartAsk, 'list'>, nameOf: (id: string) => string): FitRow[] {
  const side = sidesOf(parts);
  const sideOf = (k: number): FitSide => side.get(ids[k]!) ?? { no: null, name: nameOf(ids[k]!), body: 0 };
  const key = (s: FitSide): string => `${s.no ?? s.name}/${s.body}`;
  const rank = (s: FitSide): number => (s.no ?? 1e9) + s.body / 1e4;
  const groups = new Map<string, FitRow[]>();
  for (const was of r.list) {
    let x = was;
    let [a, b] = [sideOf(x.a), sideOf(x.b)];
    if (x.kind === 'holes' && (rank(a) > rank(b) || (rank(a) === rank(b) && x.da > x.db))) {
      x = { ...x, a: x.b, b: x.a, da: x.db, db: x.da, fa: x.fb, fb: x.fa, slot: ((x.slot & 1) << 1) | (x.slot >> 1) };
      [a, b] = [b, a];
    }
    const k = `${x.kind} ${key(a)} ${key(b)} ${x.slot} ${x.half ?? ''}`;
    const list = groups.get(k) ?? [];
    groups.set(k, list);
    const by = Math.min(x.da, x.db) * 1e-5;
    const had = list.find((q) => near(q.da, x.da, by) && near(q.db, x.db, by) && near(q.off, x.off, by) && near(q.tilt, x.tilt, 1e-3));
    if (had) {
      had.places.push(x);
      continue;
    }
    const pin = x.kind === 'pin';
    const { da, db, off, tilt } = x;
    list.push({ kind: x.kind, a, b, da, db, off, tilt, gap: pin ? db - da : null, tight: pin ? (db - da) / 2 - off : null, pass: pin ? null : Math.min(da, db, (da + db) / 2 - off), slot: x.slot, half: !!x.half, places: [x] });
  }
  return [...groups.values()].flat().sort((p, q) => Number(p.kind === 'holes') - Number(q.kind === 'holes') || rank(p.a) - rank(q.a) || rank(p.b) - rank(q.b) || p.da - q.da || p.db - q.db || p.off - q.off);
}

/** 넣은 한계를 벗어난 까닭들. 셈의 끝자리만큼 넘은 것은 벗어난 것이 아니다 */
export function faults(x: FitRow, l: FitLimits): FitFault[] {
  const by = Math.min(x.da, x.db) * 1e-7;
  return [
    ...(x.gap !== null && l.min !== null && x.gap < l.min - by ? (['low'] as const) : []),
    ...(x.gap !== null && l.max !== null && x.gap > l.max + by ? (['high'] as const) : []),
    ...(l.off !== null && x.off > l.off + by ? (['off'] as const) : []),
  ];
}
export const FAULT: Record<FitFault, string> = { low: '틈이 최소보다 작음', high: '틈이 최대보다 큼', off: '어긋남이 최대보다 큼' };

/** 어긋난 축이 구멍의 벽을 파고드는지(지름은 겹치지 않는데) */
export const bites = (x: FitRow): boolean => x.gap !== null && x.gap >= 0 && x.tight! < -x.da * 1e-6;
/** 세 자리까지 적었을 때 0이 아닌 기울기 */
export const leans = (x: Pick<FitRow, 'tilt'>): boolean => x.tilt >= 5e-4;

/** CSV 줄(머리 줄 포함): 자리마다 한 줄. label은 화면 언어로 옮기는 함수 */
export function fitCsv(rows: readonly FitRow[], ids: readonly string[], l: FitLimits, f: Pick<Fmt, 'factor' | 'unit'>, nameOf: (id: string) => string, label: (ko: string) => string = (x) => x): (string | number)[][] {
  const u = (ko: string): string => `${label(ko)}${f.unit ? ` (${f.unit})` : ''}`;
  const n = (v: number | null): string | number => (v === null ? '' : Number((v * f.factor).toFixed(6)) + 0);
  const set = l.min !== null || l.max !== null || l.off !== null;
  return [
    [label('종류'), `${label('번호')} 1`, `${label('이름')} 1`, `${label('지름')} 1${f.unit ? ` (${f.unit})` : ''}`, `${label('번호')} 2`, `${label('이름')} 2`, `${label('지름')} 2${f.unit ? ` (${f.unit})` : ''}`, u('틈'), u('어긋남'), `${label('기울기')} (°)`, u('좁은 쪽 틈'), u('곧게 지나는 지름'), u('끼운 길이'), u('X'), u('Y'), u('Z'), ...(set ? [label('한계')] : []), label('비고')],
    ...rows.flatMap((x) =>
      x.places.map((p) => [
        label(x.kind === 'pin' ? '축과 구멍' : '맞댄 구멍'),
        x.a.no ?? '',
        nameOf(ids[p.a]!),
        n(p.da),
        x.b.no ?? '',
        nameOf(ids[p.b]!),
        n(p.db),
        n(x.gap === null ? null : p.db - p.da),
        n(p.off),
        Number(p.tilt.toFixed(4)) + 0,
        n(x.tight === null ? null : (p.db - p.da) / 2 - p.off),
        n(x.pass),
        n(x.kind === 'pin' ? p.len : null),
        ...p.at.map(n),
        ...(set ? [faults(x, l).map((q) => label(FAULT[q])).join('; ')] : []),
        remarks(x).map(label).join('; '),
      ]),
    ),
  ];
}
/** 줄에 덧붙일 말 */
export const remarks = (x: FitRow): string[] => [
  ...(x.gap !== null && x.gap < -x.da * 1e-7 ? ['지름이 겹침'] : []),
  ...(bites(x) ? ['어긋나서 벽과 겹침'] : []),
  ...(x.slot & 1 ? ['1은 장공의 폭'] : []),
  ...(x.slot & 2 ? ['2는 장공의 폭'] : []),
  ...(x.half ? ['반쪽 벽'] : []),
];
