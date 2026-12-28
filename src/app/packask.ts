/**
 * 상자에 담기의 물음과 말(614차 — 순수, DOM 없음. 화면 packview.ts와 파일 packpaper.ts가 함께 쓴다): 보이는 부품들을 담을 것으로, 넣은 값을 물음으로, 답을 상자마다의 줄로. 길이는 mm, 무게는 kg이고 셈은 pack.ts · hug.ts
 *
 * - 개수와 번호는 부품표(bom.ts kindRows — 가공 견적의 표와 같다), 무게와 무게중심은 들어 올릴 때(liftask.ts loadOf)의 것이다. 다시 세거나 재지 않는다
 * - 무게를 모르는 것은 0으로 보지 않는다: 그것이 든 상자의 무게는 아는 만큼만 더하고 앞에 「≥」를 단다
 */
import type { Viewer3d } from 'opencad-viewer3d';
import type { Annotation3d } from 'opencad-viewer3d/annotate';
import type { KindRow } from './bom';
import type { Fmt } from './display';
import type { StepDoc } from './doc';
import { fmtCount } from './format';
import { type Hug, type HugSeat, type HugShape, inHug } from './hug';
import { loadOf, mmOf, UPS } from './liftask';
import type { Bin, Case, Goods, Joinery, Misfit, PackAnswer, PackJob, Spot, V3 } from './pack';
import { panelsOf, put } from './pack';
import { safeLocalStorage } from './theme';

export type PackRequest = { id: number; type: 'hugs'; shapes: HugShape[]; pieces: HugSeat[][]; mm: number; up: V3 } | { id: number; type: 'pack'; job: PackJob };
/** 담을 것마다 두 네모: 어느 쪽으로든 눕힌 것과, 위쪽을 그대로 둔 것 */
export type Hugs = readonly (readonly [Hug | null, Hug | null])[];
export type PackResponse = { id: number; type: 'progress'; done: number; total: number } | { id: number; type: 'hugs'; hugs: Hugs } | { id: number; type: 'pack'; answer: PackAnswer } | { id: number; type: 'error'; message: string };

// ───────────────────────── 담을 것 ─────────────────────────

/** 하나로 묶은 것: 이름과 그물들 */
export interface Bundle {
  ids: ReadonlySet<string>;
  /** 묶을 때 고른 부품의 수 */
  parts: number;
}
export interface Piece {
  /** 그림과 표에 적는 표시: 부품표의 번호, 묶음이면 A · B … */
  tag: string;
  no: number | null;
  name: string;
  /** 묶음이나 통째면 든 부품의 수 */
  parts: number;
  /** 한 벌에 몇 개 */
  count: number;
  /** 하나의 그물들(놓인 첫 자리) */
  ids: string[];
  /** 모르면 null. 묶음에서 일부만 알면 known에 아는 만큼 */
  kg: number | null;
  known: number;
  rough: boolean;
  /** 무게중심(파일의 자리, mm) */
  g: V3 | null;
}
/** 0 → A, 26 → AA */
export const letter = (i: number): string => (i < 26 ? '' : letter(Math.floor(i / 26) - 1)) + String.fromCharCode(65 + (i % 26));
export function piecesOf(d: StepDoc, rows: readonly KindRow[], shown: (id: string) => boolean, typed: ReadonlyMap<number, number>, what: PackUse['what'], bundles: readonly Bundle[]): Piece[] {
  const merged = (ids: ReadonlySet<string>, tag: string, name: string): Piece[] => {
    const load = loadOf(d, rows, (id) => ids.has(id) && shown(id), typed);
    if (!load.pieces) return [];
    return [{ tag, no: null, name, parts: load.pieces, count: 1, ids: [...load.ids], kg: load.kg, known: load.kinds.reduce((n, k) => n + (k.kg ?? 0) * k.count, 0), rough: load.kinds.some((k) => k.rough), g: load.g }];
  };
  if (what === 'whole') return merged(new Set(d.scene.meshes.map((m) => m.id)), 'A', '');
  const taken = new Set(bundles.flatMap((b) => [...b.ids]));
  const own = bundles.flatMap((b, i) => merged(b.ids, letter(i), ''));
  const each = rows.flatMap((r): Piece[] => {
    // 바디가 여럿인 부품에서 일부를 숨긴 자리는 다른 것이다
    const kinds = new Map<string, { ids: string[]; places: KindRow['places'] }>();
    for (const p of r.places) {
      const on = p.ids.map((id) => shown(id) && !taken.has(id));
      if (!on.includes(true)) continue;
      const key = on.map(Number).join('');
      const had = kinds.get(key);
      if (had) had.places.push(p);
      else kinds.set(key, { ids: p.ids.filter((_, i) => on[i]), places: [p] });
    }
    return [...kinds.values()].map(({ ids, places }) => {
      const load = loadOf(d, [{ ...r, places: [places[0]!] }], (id) => ids.includes(id), typed);
      const k = load.kinds[0]!;
      return { tag: String(r.no), no: r.no, name: r.name, parts: 1, count: places.length, ids, kg: k.kg, known: k.kg ?? 0, rough: k.rough, g: load.g };
    });
  });
  return [...own, ...each];
}
/** 담을 것들의 형상(같은 형상은 한 번) */
export function hugAsk(d: Pick<StepDoc, 'scene'>, pieces: readonly Piece[], up: V3): Omit<Extract<PackRequest, { type: 'hugs' }>, 'id'> {
  const meshes = new Map(d.scene.meshes.map((m) => [m.id, m]));
  const shapes: HugShape[] = [];
  const known = new Map<Float32Array, number>();
  const seats = pieces.map((p) =>
    p.ids.map((id): HugSeat => {
      const m = meshes.get(id)!;
      let shape = known.get(m.positions);
      if (shape === undefined) known.set(m.positions, (shape = shapes.push({ positions: m.positions, ...(m.normals ? { normals: m.normals } : {}), ...(m.indices ? { indices: m.indices } : {}) }) - 1));
      return { shape, ...(m.matrix ? { matrix: Array.from(m.matrix) } : {}), ...(m.origin ? { origin: Array.from(m.origin) } : {}) };
    }),
  );
  return { type: 'hugs', shapes, pieces: seats, mm: mmOf(d), up };
}

// ───────────────────────── 넣는 값 ─────────────────────────

/** 가진 상자 한 줄. 비운 것은 null(크기를 다 넣어야 쓴다) */
export interface BoxRow {
  l: number | null;
  w: number | null;
  h: number | null;
  thick: number | null;
  tare: number | null;
  load: number | null;
}
export interface PackUse {
  what: 'each' | 'whole';
  sets: number;
  up: V3;
  box: 'made' | 'own';
  boxes: BoxRow[];
  /** 맞춰 짤 때: 판의 두께와 밀도(g/cm³), 맞대는 법, 바깥 치수와 무게의 한도 */
  thick: number;
  rho: number | null;
  corner: Joinery['corner'];
  ends: Joinery['ends'];
  maxL: number | null;
  maxW: number | null;
  maxH: number | null;
  load: number | null;
  between: number;
  wall: number;
  /** 밑면이 받쳐지는 몫(%) */
  hold: number;
  deckL: number | null;
  deckW: number | null;
  deckH: number | null;
  deckKg: number | null;
}
/** 앱이 정한 처음 값 */
export const START: PackUse = { what: 'each', sets: 1, up: UPS[0]!, box: 'made', boxes: [], thick: 12, rho: null, corner: 'long', ends: 'over', maxL: null, maxW: null, maxH: null, load: null, between: 10, wall: 20, hold: 70, deckL: null, deckW: null, deckH: null, deckKg: null };
export const EMPTY_BOX: BoxRow = { l: null, w: null, h: null, thick: null, tare: null, load: null };
/** 넣어도 되는 값인지. null은 비워도 되는 칸에서만 */
export type NumKey = 'sets' | 'thick' | 'rho' | 'maxL' | 'maxW' | 'maxH' | 'load' | 'between' | 'wall' | 'hold' | 'deckL' | 'deckW' | 'deckH' | 'deckKg';
const EMPTY = new Set<string>(['rho', 'maxL', 'maxW', 'maxH', 'load', 'deckL', 'deckW', 'deckH', 'deckKg']);
export function wrongOf(k: NumKey | keyof BoxRow, v: number | null): string | null {
  if (v === null) return EMPTY.has(k) || k === 'tare' || k === 'thick' || k in EMPTY_BOX ? null : '값을 넣으십시오.';
  if (k === 'sets') return Number.isInteger(v) && v > 0 ? null : '벌의 수는 1이거나 그보다 큰 정수입니다.';
  if (k === 'hold') return v >= 50 && v <= 100 ? null : '밑면이 받쳐지는 몫은 50%에서 100%까지입니다.';
  if (k === 'between' || k === 'wall' || k === 'thick' || k === 'tare') return v >= 0 ? null : '0이거나 그보다 큰 수를 넣으십시오.';
  return v > 0 ? null : '0보다 큰 수를 넣으십시오.';
}
const KEY = 'opencad-step.pack';
/** 이 브라우저에 남기는 것: 상자와 판과 완충과 팔레트. 무엇을 담을지와 몇 벌 · 위쪽은 파일마다 다르다 */
const KEPT = ['thick', 'rho', 'maxL', 'maxW', 'maxH', 'load', 'between', 'wall', 'hold', 'deckL', 'deckW', 'deckH', 'deckKg'] as const;
export function keptPack(): Partial<PackUse> {
  try {
    const x = JSON.parse(safeLocalStorage()?.getItem(KEY) ?? 'null') as Record<string, unknown> | null;
    if (!x || typeof x !== 'object') return {};
    const good = (k: NumKey | keyof BoxRow, v: unknown): v is number | null => (v === null || (typeof v === 'number' && Number.isFinite(v))) && !(v === null && !EMPTY.has(k) && !(k in EMPTY_BOX && !(k in START))) && !wrongOf(k, v as number | null);
    const boxes = Array.isArray(x.boxes) ? (x.boxes as Record<string, unknown>[]).flatMap((b): BoxRow[] => (b && typeof b === 'object' ? [Object.fromEntries((Object.keys(EMPTY_BOX) as (keyof BoxRow)[]).map((k) => [k, typeof b[k] === 'number' && good(k, b[k]) ? b[k] : null])) as unknown as BoxRow] : [])) : [];
    return {
      ...Object.fromEntries(KEPT.filter((k) => k in x && good(k, x[k])).map((k) => [k, x[k]])),
      ...(x.box === 'made' || x.box === 'own' ? { box: x.box } : {}), ...(x.corner === 'long' || x.corner === 'short' ? { corner: x.corner } : {}), ...(x.ends === 'over' || x.ends === 'inside' ? { ends: x.ends } : {}), ...(boxes.length ? { boxes } : {}),
    };
  } catch {
    return {};
  }
}
export function keepPack(u: PackUse): void {
  try {
    safeLocalStorage()?.setItem(KEY, JSON.stringify({ ...Object.fromEntries(KEPT.filter((k) => u[k] !== START[k]).map((k) => [k, u[k]])), box: u.box, corner: u.corner, ends: u.ends, boxes: u.boxes }));
  } catch {
    // 저장소가 막혔거나 가득 차도 지금 창에서는 그대로 쓴다
  }
}
/** 크기를 다 넣은 상자들 */
export const fullBoxes = (u: PackUse): BoxRow[] => u.boxes.filter((b) => b.l !== null && b.w !== null && b.h !== null);
export const deckOf = (u: PackUse): boolean => u.deckL !== null && u.deckW !== null && u.deckH !== null;

/** 물음: 눕히지 않을 것은 위쪽을 둔 네모, 나머지는 두른 네모. 맞춰 짤 안 치수는 자의 눈금(1 mm, 화면이 인치면 1/16″)까지 올린다 */
export function jobOf(pieces: readonly Piece[], hugs: Hugs, u: PackUse, stands: ReadonlySet<string>, tops: ReadonlySet<string>, inch = false): PackJob {
  return {
    goods: pieces.map((p, i): Goods => ({ size: hugs[i]![stands.has(p.tag) ? 1 : 0]!.size, kg: p.kg ?? (p.known > 0 ? p.known : null), count: p.count * u.sets, lie: !stands.has(p.tag), bear: !tops.has(p.tag) })),
    care: { between: u.between, wall: u.wall, hold: u.hold / 100 },
    own: u.box === 'own' ? fullBoxes(u).map((b) => ({ size: [b.l!, b.w!, b.h!], load: b.load, thick: b.thick ?? 0, tare: b.tare })) : null,
    made: { max: [u.maxL, u.maxW, u.maxH], load: u.load, joinery: { thick: u.thick, corner: u.corner, ends: u.ends }, rho: u.rho === null ? null : u.rho * 1000, round: inch ? 25.4 / 16 : 1 },
    deck: deckOf(u) ? { size: [u.deckL!, u.deckW!, u.deckH!], load: u.deckKg } : null,
  };
}

// ───────────────────────── 답 ─────────────────────────

/** 묶음의 이름은 말로 짓는다 */
export const pieceName = (p: Piece, what: PackUse['what']): string => (p.no !== null ? p.name || '—' : what === 'whole' ? `조립 통째로(부품 ${fmtCount(p.parts)}개)` : `묶음(부품 ${fmtCount(p.parts)}개)`);
/** 답과, 그것을 물은 때의 것들 */
export interface Packing {
  use: PackUse;
  pieces: Piece[];
  hugs: Hug[];
  job: PackJob;
  answer: PackAnswer;
}
/** 상자 하나의 줄 */
export interface BoxSum {
  bin: Bin;
  box: Case;
  /** 담긴 갈래와 수(부품표의 차례) */
  holds: { piece: number; count: number }[];
  /** 담긴 것의 무게(아는 만큼)와 모르는 것의 수, 상자까지의 무게, 무게를 다 아는지 */
  net: number;
  unknown: number;
  gross: number;
  sure: boolean;
  rough: boolean;
  /** 상자의 안쪽 귀에서 잰 무게중심(담긴 것의 무게를 다 알 때) */
  g: V3 | null;
  /** 부품을 두른 네모의 부피 ÷ 안의 부피 */
  full: number;
}
/** 놓인 것의 무게중심(상자의 안쪽 귀에서) */
export const heartOf = (p: Packing, s: Spot): V3 | null => {
  const g = p.pieces[s.goods]!.g;
  return g && put(inHug(p.hugs[s.goods]!, g), p.job.goods[s.goods]!.size, s.turn, s.at);
};
export function sumOf(p: Packing, i: number): BoxSum {
  const bin = p.answer.bins[i]!;
  const box = p.answer.cases[bin.space]!;
  const count = new Map<number, number>();
  for (const s of bin.spots) count.set(s.goods, (count.get(s.goods) ?? 0) + 1);
  const holds = [...count].sort((a, b) => a[0] - b[0]).map(([piece, n]) => ({ piece, count: n }));
  const net = holds.reduce((n, h) => n + p.pieces[h.piece]!.known * h.count, 0);
  const unknown = holds.reduce((n, h) => n + (p.pieces[h.piece]!.kg === null ? h.count : 0), 0);
  let g: V3 | null = [0, 0, 0];
  for (const s of bin.spots) {
    const [c, kg] = [heartOf(p, s), p.pieces[s.goods]!.kg];
    g = g && c && kg !== null ? (g.map((v, k) => v + c[k]! * kg) as V3) : null;
  }
  return {
    bin, box, holds, net, unknown, gross: net + (box.tare ?? 0), sure: !unknown && box.tare !== null, rough: holds.some((h) => p.pieces[h.piece]!.rough), g: g && net > 0 ? (g.map((v) => v / net) as V3) : null,
    full: bin.spots.reduce((n, s) => n + s.size[0] * s.size[1] * s.size[2], 0) / (box.size[0] * box.size[1] * box.size[2]),
  };
}
/** 팔레트 하나: 상자의 번호들(0부터)과 단의 수, 무게 */
export interface PalletSum {
  spots: Spot[];
  tiers: number;
  high: number;
  kg: number;
  sure: boolean;
}
export const palletsOf = (p: Packing, sums: readonly BoxSum[]): PalletSum[] =>
  (p.answer.pallets?.bins ?? []).map(({ spots }) => {
    // 단: 밑의 높이가 다른 것끼리(0.5 mm)
    const feet = spots.map((s) => s.at[2]).sort((a, b) => a - b);
    return { spots, tiers: feet.filter((v, i) => !i || v - feet[i - 1]! > 0.5).length, high: spots.reduce((m, s) => Math.max(m, s.at[2] + s.size[2]), 0), kg: spots.reduce((n, s) => n + sums[s.goods]!.gross, 0), sure: spots.every((s) => sums[s.goods]!.sure) };
  });
/** 한 상자 안의 넣는 차례를 그림 몇 장으로 나눈 것: 밑의 높이가 같은 것(완충의 반 안)이 한 켜 */
export function layersOf(b: Bin, slack: number): number[] {
  const ends: number[] = [];
  b.spots.forEach((s, i) => {
    if (i && s.at[2] - b.spots[i - 1]!.at[2] > Math.max(0.5, slack)) ends.push(i);
  });
  return [...ends, b.spots.length];
}

// ───────────────────────── 말 ─────────────────────────

/** 직접 읽은 팔레트의 크기(가로 × 세로 mm) */
export const DECKS: readonly (readonly [number, number])[] = [[1200, 1000], [1200, 800], [1219, 1016], [1165, 1165], [1100, 1100], [1067, 1067]];
export const DECK_NOTE = '고를 수 있는 크기는 ISO 6780의 2003년판 여섯 가지를 옮긴 표(위키백과 「Pallet」, 2026-12-28에 읽음)의 것입니다. 쓰는 팔레트를 재어 확인하십시오.';
export const CORNER: Record<Joinery['corner'], string> = { long: '긴 판이 끝을 덮음', short: '짧은 판이 끝을 덮음' };
export const ENDS: Record<Joinery['ends'], string> = { over: '옆판을 덮음', inside: '옆판 안에 듦' };
export const PACK_LIMITS = [
  '부품을 두른 네모로 담습니다. 비스듬히 넣거나 빈 속에 다른 부품을 넣으면 더 적게 들 수도 있습니다.',
  '밑이 받쳐지는지도 두른 네모로 봅니다. 윗면이 평평하지 않은 부품 위에 얹을 때는 받침을 대거나 「위에 얹어도 됨」을 끄십시오.',
  '푸는 법에 따라 답이 다릅니다. 이 수의 상자에 들어간다는 뜻이고, 가장 적다는 뜻은 아닙니다.',
  '상자와 판의 힘, 손으로 들 수 있는 무게, 묶는 법은 보지 않습니다. 무거운 것은 자격이 있는 사람이 확인하십시오.',
] as const;
/** 가장 적은 수의 말 */
export const leastText = (a: PackAnswer): string[] => [`부피로는 적어도 ${fmtCount(a.least.volume)}개`, `무게로는 적어도 ${fmtCount(a.least.weight)}개`, a.bins.length === Math.max(a.least.volume, a.least.weight) ? '이보다 적은 수로는 담을 수 없습니다.' : '그 사이의 수로 담을 수 있는지는 모릅니다.'];
export type Talk = { f: Fmt; len: (mm: number) => string; num: (mm: number) => string; dims: (v: readonly number[]) => string };
export const talkOf = (d: Pick<StepDoc, 'scene'>, f: Fmt): Talk => {
  const mm = mmOf(d);
  const num = (v: number): string => f.lenNum(v / mm);
  return { f, len: (v) => f.len(v / mm), num, dims: (v) => `${v.map(num).join(' × ')}${f.unit ? ` ${f.unit}` : ''}` };
};
/** 셈하지 못한 것이 있으면 앞에 ≥, 어림한 부피면 ≈ */
export const kgText = (v: number, x: { sure: boolean; rough: boolean }, kg: (v: number) => string): string => `${x.sure ? (x.rough ? '≈ ' : '') : '≥ '}${kg(v)}`;
/** 들지 않는 까닭 */
export function misfitText(m: Misfit, p: Packing, t: Talk, kg: (v: number) => string): string[] {
  const s = p.job.own ? p.answer.cases[m.space] : null;
  const lie = p.job.goods[m.goods]!.lie;
  return [
    ...(s ? [`가장 가까운 상자 ${t.dims(s.size)}에서`] : ['넣은 한도에서']),
    ...m.over.flatMap((v, k) => (v > 0 ? [[`가로가 ${t.len(v)} 모자람`, `세로가 ${t.len(v)} 모자람`, `높이가 ${t.len(v)} 모자람`][k]!] : [])),
    ...(m.kg > 0 ? [`담을 수 있는 무게를 ${kg(m.kg)} 넘음`] : []),
    ...(lie ? [] : ['세운 채로 봄']),
  ];
}
export const panelRows = (p: Packing, i: number): { name: string; size: [number, number]; count: number }[] => {
  const x = panelsOf(p.answer.cases[p.answer.bins[i]!.space]!.size, p.job.made.joinery);
  return [{ name: '바닥과 뚜껑', size: x.floor, count: 2 }, { name: '긴 옆판', size: x.long, count: 2 }, { name: '짧은 옆판', size: x.short, count: 2 }];
};
/** 3D에 겹친 것(doc.ts StepDoc.pack) */
export interface PackMarks {
  readonly tagged: boolean;
  marks(v: Viewer3d): Annotation3d[];
}
