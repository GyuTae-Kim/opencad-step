/**
 * 판금 전개도의 일(588차 — 590차에 대화 상자 flatview.ts에서 떼었다. DOM 없음): 부품을 지금의 K와 직접 넣은 길이로 펴고, 종이 한 쪽에 적을 것을 화면 언어로 짓는다.
 * 전개도의 창과 부품 도면 한 벌(drawset.ts)이 함께 쓰므로 같은 부품의 전개도가 같다
 */
import { translate } from '../../site/i18n-core.mjs';
import { DEFAULT_DISPLAY, fieldNum, Fmt } from './display';
import { bodyTitle, productAt, productKeyOf, type StepDoc } from './doc';
import { bendDims, type Digits } from './flatdims';
import { type FlatPage, layFlat } from './flatpaper';
import { fmtCount } from './format';
import { isolateText } from './ftext';
import { allowance, type FlatSheet, setback, type SheetPlan } from './sheetflat';
import type { SheetResult } from './sheetmetal';

/** 부품 하나: 그 형상이 놓인 그물들 */
export interface Part {
  shape: Float32Array;
  ids: string[];
  name: string;
  mirror: boolean;
  result: SheetResult;
}
/** 굽힘의 갈래: 표의 한 줄 */
interface Kind {
  key: string;
  /** 이 갈래인 굽힘들의 번호 */
  list: number[];
}
/** 형상마다의 답과, 직접 넣은 펼친 길이(형상 → 갈래 → 길이). 590차: 형상으로 찾는다 — 전에는 고른 부품 가운데 첫 자리로 찾아, 다른 자리를 고르고 열면 넣은 길이가 없었다 */
export const found = new WeakMap<StepDoc, Map<Float32Array, SheetResult>>();
const given = new WeakMap<StepDoc, Map<Float32Array, Map<string, number>>>();
/** 이 창에서 기억하는 것 */
export const memory = { k: 0.4468, paper: '', scale: 0 };

export function kindsOf(plan: SheetPlan): Kind[] {
  const by = new Map<string, Kind>();
  plan.bends.forEach((b, i) => {
    const key = [b.up ? 1 : 0, (b.angle * 180 / Math.PI).toFixed(3), b.r.toPrecision(5)].join();
    const had = by.get(key);
    if (had) had.list.push(i);
    else by.set(key, { key, list: [i] });
  });
  return [...by.values()];
}

export function partsOf(d: StepDoc, meshes: StepDoc['scene']['meshes'], known: ReadonlyMap<Float32Array, SheetResult>): Part[] {
  const by = new Map<Float32Array, [Part?, Part?]>();
  const out: Part[] = [];
  for (const { id, positions, matrix: m } of meshes) {
    const mirror = !!m && m[0]! * (m[5]! * m[10]! - m[9]! * m[6]!) - m[4]! * (m[1]! * m[10]! - m[9]! * m[2]!) + m[8]! * (m[1]! * m[6]! - m[5]! * m[2]!) < 0;
    const pair = by.get(positions) ?? by.set(positions, []).get(positions)!;
    const had = pair[+mirror];
    if (had) had.ids.push(id);
    else out.push((pair[+mirror] = { shape: positions, ids: [id], name: nameOf(d, id), mirror, result: known.get(positions)! }));
  }
  return out;
}

/** 바디가 하나인 부품은 부품의 이름만 */
export function nameOf(d: StepDoc, id: string): string {
  const key = productKeyOf(d.products, id);
  const node = key ? productAt(d.products, key) : null;
  const own = node?.meshIds.length === 1 && (node.name || node.productId);
  return own ? isolateText(own) : bodyTitle(d.products, d.scene, id, isolateText);
}

/** 판금 하나를 지금의 K와 넣은 값으로 편 것 */
export interface Laid {
  part: Part;
  plan: SheetPlan;
  kinds: Kind[];
  own: Map<string, number>;
  wide: (bend: number) => number;
  flat: FlatSheet | null;
}
export function lay(d: StepDoc, part: Part): Laid | null {
  const plan = part.result;
  if ('why' in plan) return null;
  const kinds = kindsOf(plan);
  const of = given.get(d) ?? given.set(d, new Map()).get(d)!;
  const own = of.get(part.shape) ?? of.set(part.shape, new Map()).get(part.shape)!;
  const key = plan.bends.map((_, i) => kinds.find((x) => x.list.includes(i))!.key);
  const wide = (i: number): number => own.get(key[i]!) ?? allowance(plan.bends[i]!, plan.t, memory.k);
  return { part, plan, kinds, own, wide, flat: layFlat(plan, wide, part.mirror) };
}
export const kText = (): string => fieldNum(memory.k, 4);
/** 이름 뒤의 개수 */
export const times = (p: Part): string => (p.ids.length > 1 ? ` ×${fmtCount(p.ids.length)}` : '');

/** 그림 밑에 적는 말(화면과 종이가 같다) */
export function notesOf({ plan, own }: Laid, flat: FlatSheet | null): string[] {
  return [
    '위로는 이 도면을 보는 쪽으로 굽힌다는 뜻입니다. 굽힘선은 굽히는 자리의 가운데입니다.',
    ...(own.size ? ['*는 펼친 길이나 공제값을 직접 넣은 굽힘입니다.'] : []),
    ...(plan.sunk ? [`접시 자리처럼 지름이 도중에 바뀌는 구멍 ${fmtCount(plan.sunk)}개는 가장 작은 지름으로 그렸습니다.`] : []),
    ...(plan.crossed ? [`굽힘 ${fmtCount(plan.crossed)}곳은 지나는 구멍이나 따낸 자리의 모양이 안과 밖에서 다릅니다. 이 그림에서 보이는 면의 모양입니다.`] : []),
    ...(flat?.rough ? [`곡선 ${fmtCount(flat.rough)}개는 파일의 식을 읽지 못해 꺾은선으로 그렸습니다.`] : []),
  ];
}

/** 어느 K로 폈는지: 직접 넣은 굽힘이 있으면 그것도 */
export const howLong = (l: readonly Laid[], f: Fmt): string => (l.some((x) => x.own.size) ? `펼칠 때 쓴 K 값: ${f.num(memory.k, 4)}. 길이를 직접 넣은 굽힘은 그 길이를 썼습니다.` : `펼칠 때 쓴 K 값: ${f.num(memory.k, 4)}.`);
/** 종이에 자리를 적지 못한 비스듬한 굽힘선(flatdims.ts) */
export const lostNote = (n: number): string => `비스듬한 굽힘선 ${fmtCount(n)}개는 나란한 변이 없거나 적을 자리가 없어 치수를 넣지 못했습니다. DXF로 저장하면 잴 수 있습니다.`;

/** 부품 이름을 파일 이름에(방향을 가둔 글자는 뺀다) */
export const plainName = (p: Part): string => p.name.replace(/[\u2066-\u2069]/g, '');

/** DXF 맨 앞의 주석(아스키만): K와 두께, 직접 넣은 길이 */
export const remarkOf = (x: Laid): string => `OpenCAD STEP flat pattern, K=${kText()}, thickness=${fieldNum(x.plan.t, 6)}${x.kinds.flatMap((q) => (x.own.has(q.key) ? [`, bend ${fieldNum((x.plan.bends[q.list[0]!]!.angle * 180) / Math.PI, 3)} deg R${fieldNum(x.plan.bends[q.list[0]!]!.r, 6)} length=${fieldNum(x.own.get(q.key)!, 6)}`] : [])).join('')}`;

/** 종이 한 쪽에 적을 것. show는 화면의 수 꼴(소수 자리 · 언어의 꼴)이고, 길이는 표제란의 단위(파일의 것)로 적는다 */
export function pageOf(d: StepDoc, x: Laid & { flat: FlatSheet }, show: Pick<Fmt, 'decimals' | 'locale'>, lang: string): FlatPage {
  const tr = (ko: string): string => translate(ko, lang);
  const f = new Fmt(d.scene.units, { ...DEFAULT_DISPLAY, unit: 'file', decimals: show.decimals }, show.locale, d.scene.bounds);
  const unit = f.unit ? ` (${f.unit})` : '';
  // 이어진 치수는 적는 자리까지 반올림한 정수로 더하고 뺀다: 합이 전체 치수의 글과 꼭 같다
  const ten = 10 ** f.places;
  const digits: Digits = { whole: (v) => Math.round(Number((v * f.factor).toFixed(f.places)) * ten), text: (n) => f.num(n / ten, f.places) };
  return {
    flat: x.flat,
    plan: x.plan,
    rowOf: x.plan.bends.map((_, i) => x.kinds.findIndex((q) => q.list.includes(i))),
    title: `${tr('판금 전개도')} — ${plainName({ ...x.part, name: tr(x.part.name) })}${times(x.part)}`,
    facts: [`${tr('두께')} ${f.len(x.plan.t)}`, `${tr('펼친 크기')} ${f.lenNum(x.flat.size[0])} × ${f.len(x.flat.size[1])}`, `K ${f.num(memory.k, 4)}`].join(' · '),
    size: [f.len(x.flat.size[0]), f.len(x.flat.size[1])],
    dims: bendDims(x.flat, x.plan.near, digits),
    lost: (n) => tr(lostNote(n)),
    head: [tr('굽힘 번호'), tr('개수'), tr('방향과 각'), `${tr('안쪽 반지름')}${unit}`, `${tr('펼친 길이')}${unit}`, `${tr('공제값')}${unit}`],
    rows: x.kinds.map((q, i) => {
      const b = x.plan.bends[q.list[0]!]!;
      const [wide, back] = [x.wide(q.list[0]!), setback(b, x.plan.t)];
      return [`${fmtCount(i + 1)}${x.own.has(q.key) ? '*' : ''}`, fmtCount(q.list.length), `${tr(b.up ? '위로' : '아래로')} ${f.deg((b.angle * 180) / Math.PI)}`, f.lenNum(b.r), f.lenNum(wide), back === null ? '-' : f.lenNum(back - wide)];
    }),
    notes: notesOf(x, x.flat).map((s) => tr(s)),
  };
}
