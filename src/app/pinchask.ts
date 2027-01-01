/**
 * 손이 끼일 데의 물음과 말(619차 — 순수, DOM 없음): 넣은 굵기와 움직임(moveview.ts)을 워커의 물음으로 옮기고, 화면(pinchview.ts) · PDF · CSV · 엑셀(pinchpaper.ts)이 함께 쓰는 말을 둔다. 셈은 pinch.ts, 이어 움직일 때는 linkpinch.ts(623차)
 */
import type { Viewer3d } from 'opencad-viewer3d';
import type { Annotation3d } from 'opencad-viewer3d/annotate';
import type { Rgba } from 'opencad-viewer3d/types';
import type { Fmt } from './display';
import { meshById, type StepDoc } from './doc';
import { fmtCount } from './format';
import type { LinkPinchAsk } from './linkpinch';
import { shapeOf } from './moldshape';
import { posed, type V3 } from './moveask';
import type { Girth, Pinch, PinchAnswer, PinchAsk } from './pinch';
import { safeLocalStorage } from './theme';
import type { SkinShape } from './pinchskin';

export interface PinchRequest {
  id: number;
  type: 'pinch';
  ask: PinchAsk | LinkPinchAsk;
}
export type PinchResponse = { id: number; type: 'pinches'; answer: PinchAnswer } | { id: number; type: 'progress'; done: number; total: number } | { id: number; type: 'error'; message: string };

/** 넣은 굵기 한 줄(mm). 굵기가 비었으면 보지 않는다 */
export interface Part {
  name: string;
  d: number | null;
  open: number | null;
  shut: number | null;
}
export interface PinchUse {
  parts: Part[];
  way: PinchAsk['way'];
  /** 밖에서 들어올 수 없는 데는 목록에서 뺀다 */
  outer: boolean;
}
const KEY = 'opencad-step.pinch';
/** 앱이 적어 두는 이름. 사람이 적은 이름과 달리 화면 언어로 옮긴다 */
export const NAMES: readonly string[] = ['손가락', '손', '팔'];
/** 처음에는 이름만 있다: 굵기는 규격이나 잰 값을 사람이 넣는다 */
export const startUse = (): PinchUse => ({ parts: NAMES.map((name) => ({ name, d: null, open: null, shut: null })), way: 'both', outer: true });
/** 줄 하나가 틀렸으면 까닭. 굵기가 비었으면 보지 않으므로 틀리지 않다 */
export function partWrong({ d, open, shut }: Part): string | null {
  if ([d, open, shut].some((v) => v !== null && !(v > 0))) return '굵기와 틈은 0보다 큰 수입니다.';
  if (d === null) return null;
  if (open !== null && open < d) return '늘 벌어져 있어야 할 틈은 몸의 굵기보다 좁을 수 없습니다.';
  return shut !== null && shut > d ? '늘 막혀 있어야 할 틈은 몸의 굵기보다 넓을 수 없습니다.' : null;
}
/** 이 브라우저에 남긴 값. 없거나 깨진 것은 처음 값 */
export function keptUse(): PinchUse {
  const start = startUse();
  try {
    const x = JSON.parse(safeLocalStorage()?.getItem(KEY) ?? 'null') as Partial<PinchUse> | null;
    const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);
    const parts = (Array.isArray(x?.parts) ? x.parts : []).flatMap((p): Part[] => {
      const q: Part = { name: typeof p?.name === 'string' ? p.name.slice(0, 40) : '', d: num(p?.d), open: num(p?.open), shut: num(p?.shut) };
      return partWrong(q) ? [] : [q];
    });
    return { parts: parts.length ? parts : start.parts, way: x?.way === 'up' || x?.way === 'down' ? x.way : 'both', outer: x?.outer !== false };
  } catch {
    return start;
  }
}
export function keepUse(x: PinchUse): void {
  try {
    safeLocalStorage()?.setItem(KEY, JSON.stringify(x));
  } catch {
    // 저장소가 막혔거나 가득 차도 지금 창에서는 그대로 쓴다
  }
}

/** 바디 하나: 면 표가 있으면 그것으로, 없으면(닫히지 않았거나 그물뿐) 삼각형만. 삼각형이 없으면 null */
export function skinOf(d: Pick<StepDoc, 'scene' | 'faces'>, id: string): SkinShape | null {
  const own = shapeOf(d, id);
  if (own) return own;
  const m = meshById(d.scene, id);
  const n = m ? Math.floor((m.indices?.length ?? m.positions.length / 3) / 3) : 0;
  if (!m || !n) return null;
  return {
    positions: m.positions, ...(m.indices ? { indices: m.indices } : {}), ...(m.normals instanceof Float32Array ? { normals: m.normals } : {}),
    triStart: Uint32Array.of(0, n), kinds: Uint8Array.of(0), params: new Float64Array(8), faceNames: ['mesh'], ...(m.closed ? {} : { open: true as const }), ...(m.matrix ? { matrix: Array.from(m.matrix) } : {}), ...(m.origin ? { origin: [...m.origin] } : {}),
  };
}
/** 움직여 보기가 건네는 움직임. 자세는 라디안이나 장면 단위가 아니라 화면의 것(도 · 장면 단위) */
export interface Moving {
  kind: 'turn' | 'slide';
  o: [number, number, number];
  a: [number, number, number];
  axis: string;
  lo: number;
  hi: number;
  ids: readonly string[];
  /** 이어 움직일 때(linkview.ts) */
  link?: Linking;
}
/** 이음으로 이어진 기구: 셈에 보낼 것과, 그물마다의 링크(0은 가만히 있는 것) */
export interface Linking extends Pick<LinkPinchAsk, 'plane' | 'mech' | 'free'> {
  linkOf(mesh: string): number;
  /** 그 자세(라디안이나 장면 단위)에서 링크가 놓이는 행렬 */
  at(link: number, s: number): number[];
}
export const RAD = Math.PI / 180;
export const poseK = (m: Pick<Moving, 'kind'>): number => (m.kind === 'turn' ? RAD : 1);
/** 넣은 굵기 가운데 볼 것 */
export const seenParts = (u: PinchUse): Part[] => u.parts.filter((p) => p.d !== null);
export function pinchAsk(d: Pick<StepDoc, 'scene' | 'faces'>, m: Moving, shown: (id: string) => boolean, u: PinchUse, mm: number): { ask: PinchRequest['ask']; moving: number; ids: string[]; girths: Part[] } {
  const { link } = m;
  const own = new Set(link ? d.scene.meshes.flatMap((x) => (link.linkOf(x.id) ? [x.id] : [])) : m.ids);
  const all = d.scene.meshes.filter((x) => own.has(x.id) || shown(x.id)).map((x) => x.id);
  const ids = [...all.filter((id) => own.has(id)), ...all.filter((id) => !own.has(id))];
  const girths = seenParts(u);
  const k = poseK(m);
  const moving = all.filter((id) => own.has(id)).length;
  const both = { shapes: ids.map((id) => skinOf(d, id)), mm, from: m.lo * k, to: m.hi * k, way: u.way, girths: girths.map((p): Girth => ({ d: p.d!, open: p.open, shut: p.shut })) };
  return { ids, girths, moving, ask: link ? { ...both, links: ids.map((id) => link.linkOf(id)), plane: link.plane, mech: link.mech, free: link.free } : { ...both, moving, motion: { kind: m.kind, o: m.o, a: m.a } } };
}

/** 답 하나: 물은 값과 함께 둔다 */
export interface PinchTable {
  use: PinchUse;
  move: Moving;
  girths: Part[];
  ids: string[];
  /** 보이는 것(밖에서 들어올 수 없는 것을 뺐으면 뺀 뒤) */
  list: Pinch[];
  /** 밖에서 들어올 수 없어 뺀 것의 수 */
  hidden: number;
  answer: PinchAnswer;
  /** 면의 표 없이 삼각형으로만 본 것과, 아예 보지 못한 것의 수 */
  rough: number;
  unread: number;
}
/** 공을 댄 부품도 움직이면, 조립된 자리의 점이 s의 자세(라디안이나 장면 단위)에서 놓이는 데 */
export const seatAt = (t: Pick<PinchTable, 'move'>, x: Pick<Pinch, 'link'>, p: V3, s: number): V3 => (x.link ? posed(t.move.link!.at(x.link, s), p) : p);
/** 처음 물리는 자세에서 공의 가운데 */
export const ballOf = (t: Pick<PinchTable, 'move'>, x: Pinch): V3 => seatAt(t, x, x.ball, x.first);
/** 막대 밑에 그을, 그 굵기보다 좁은 자세들(라디안이나 장면 단위): 겹치는 것은 하나로 */
export function pinchedOf(t: PinchTable | null): [number, number][] {
  return (t?.list ?? []).map((x): [number, number] => [...x.tight]).sort((p, q) => p[0] - q[0]).reduce<[number, number][]>((out, x) => {
    const last = out[out.length - 1];
    if (last && x[0] <= last[1] + 1e-9 * (1 + Math.abs(last[1]))) last[1] = Math.max(last[1], x[1]);
    else out.push(x);
    return out;
  }, []);
}
/** 3D에 칠한 자리(doc.ts StepDoc.pinch) */
export interface PinchMarks {
  readonly tagged: boolean;
  marks(v: Viewer3d): Annotation3d[];
}

// ───────────────────────── 말 ─────────────────────────

/** 굵기마다의 색: 3D의 자리와 종이의 네모에. 줄 앞의 점은 styles.css의 같은 색(.pinch-dot · .pinch-1 …)이다 */
export const COLORS: readonly Rgba[] = [[0.84, 0.12, 0.38, 1], [0.93, 0.55, 0.05, 1], [0.42, 0.25, 0.82, 1], [0, 0.5, 0.55, 1], [0.55, 0.35, 0.1, 1], [0.2, 0.55, 0.15, 1]];
export const colorOf = (girth: number): Rgba => COLORS[girth % COLORS.length]!;
export const WAYS = { both: '갔다가 되돌아옴', up: '처음에서 끝으로만', down: '끝에서 처음으로만' } as const;
/** 셈하지 않은 것: 화면과 종이에 */
/** 물리는 데가 없다는 답이 괜찮다는 말로 읽히지 않게: 덜 연 범위에서는 아무 데도 없다고 나온다 */
const RANGE = '넣은 범위 안에서 한 번도 그 굵기만큼 벌어지지 않는 데는 적지 않습니다. 기구가 실제로 벌어지는 끝까지 범위에 넣으십시오.';
export const PINCH_LIMITS = [
  RANGE,
  '굵기는 지름이 그만큼인 공으로 봅니다. 물리는 힘과 빠르기, 어느 안전 규격에 맞는지는 말하지 않습니다.',
  '보이는 부품만 봅니다. 숨긴 부품과 파일에 없는 것(덮개 · 배선 · 작업대)은 모릅니다. 함께 움직이는 부품끼리의 틈은 바뀌지 않아 보지 않습니다.',
  '두 면이 85°보다 벌어져 공을 옆으로 밀기만 하는 데는 적지 않습니다. 공이 들 여유가 굵기의 1/10보다 좁은 데는 놓칠 수 있습니다.',
  '가만히 있는 부품과의 사이는 손이 그 부품에 닿아 있을 때를 봅니다. 움직이는 부품에 얹혀 끌려 들어가다 끼는 데는 적지 않습니다.',
  '밖에서의 깊이는 그 자세의 부품들을 두른 볼록한 껍질의 밖에서 공의 가운데까지 지나온 가장 짧은 길입니다. 넓이와 깊이는 칸으로 어림한 값입니다.',
] as const;
/** 이어 움직일 때 더하는 말(623차) */
const LINKED = [
  '이어 움직이는 부품끼리도 봅니다. 둘 다 움직이는 데에서는 공을 두 부품에 번갈아 대어 보고, 같은 데는 한 줄로 적습니다.',
  '이음의 둘레처럼 넣은 굵기가 한 번도 들지 못하는 데는 적지 않습니다.',
  '가드와 사람이 어디에 서는지는 보지 않습니다. 목록에 없다고 안전한 데가 아닙니다.',
] as const;
export const limitsFor = (m: Pick<Moving, 'link'>): readonly string[] => (m.link ? [...PINCH_LIMITS, ...LINKED] : PINCH_LIMITS);
export const BOTH = '둘 다 움직임';
export const PAST = '걸리는 자세를 지난 뒤 물리는 데';
/** 줄 하나의 말들을 짓는 데 쓰는 것: 길이(장면 단위 → 글) · 자세 · 넓이 */
export interface Talk {
  len(v: number): string;
  pose(s: number): string;
  area(v: number): string;
  mm: number;
}
export const talkOf = (f: Fmt, m: Moving, mm: number): Talk => ({
  len: (v) => f.len(v), pose: (s) => (m.kind === 'turn' ? `${f.num(s / RAD, 1)}°` : f.len(s)), area: (v) => `${f.num(v * f.factor ** 2, 0)}${f.unit ? ` ${f.unit}²` : ''}`, mm,
});
/** 굵기의 이름: 사람이 적은 이름은 옮기지 않게 따로 */
export const sizeText = (p: Part, k: Talk): string => `Ø${k.len(p.d! / k.mm)}`;
/** 이 자리가 넣은 틈보다 좁아지기만 하고 몸의 굵기까지는 좁아지지 않는지 */
export const mild = (x: Pinch, p: Part, mm: number): boolean => x.gap * mm >= p.d! - 1e-6;
/** 언제 */
export function whenText(x: Pinch, p: Part, k: Talk): string {
  if (x.always) return `들어 있는 동안 늘 넣은 틈보다 좁음(${k.pose(x.at)}에서 가장 좁음)`;
  const [a, b] = [k.pose(x.first), k.pose(x.last)];
  if (mild(x, p, k.mm)) return x.way > 0 ? (a === b ? `끝으로 갈 때 ${a}에서 넣은 틈보다 좁아짐` : `끝으로 갈 때 ${a}부터 ${b}까지 넣은 틈보다 좁아짐`) : a === b ? `되돌아올 때 ${a}에서 넣은 틈보다 좁아짐` : `되돌아올 때 ${a}부터 ${b}까지 넣은 틈보다 좁아짐`;
  return x.way > 0 ? (a === b ? `끝으로 갈 때 ${a}에서 물림` : `끝으로 갈 때 ${a}부터 ${b}까지 물림`) : a === b ? `되돌아올 때 ${a}에서 물림` : `되돌아올 때 ${a}부터 ${b}까지 물림`;
}
/** 그 굵기보다 좁은 동안 */
export const tightText = (x: Pinch, k: Talk): string | null => (x.always || x.tight[0] === x.tight[1] ? null : `좁은 동안 ${k.pose(x.tight[0])} ~ ${k.pose(x.tight[1])}`);
export const gapText = (x: Pinch, k: Talk): string => (x.gap * k.mm < 0.01 ? `${k.pose(x.at)}에서 맞닿음` : `가장 좁은 틈 ${k.len(x.gap)}(${k.pose(x.at)}에서)`);
/** 이 줄의 부품보다 더 좁아지는 다른 움직이는 부품(뒤에 그 이름을 붙인다) */
export const besideText = (x: Pinch, k: Talk): string => `이 둘레에서 더 좁아지는 다른 움직이는 부품까지 ${k.len(x.beside!.gap)}(${k.pose(x.beside!.at)}에서):`;
export const areaText = (x: Pinch, k: Talk): string => (x.area > 0 ? `닿는 넓이 약 ${k.area(x.area)}` : '모서리에서 물림');
export function entryText(x: Pinch, k: Talk): string {
  if (x.entry === 'no') return '밖에서 들어올 수 없음';
  if (x.entry === 'maybe') return '밖에서 들어올 수 있는지 모름';
  return x.deep! * k.mm < 0.5 ? '밖에 드러나 있음' : `밖에서 들어올 수 있음: ${k.pose(x.seen!)}에서 약 ${k.len(x.deep!)} 안`;
}
/** 안전하게 하려면: 늘 벌리기와 늘 막기 */
export function cureText(x: Pinch, p: Part, k: Talk): string[] {
  const [open, shut] = [(p.open ?? p.d!) / k.mm, (p.shut ?? p.d!) / k.mm];
  return [`늘 ${k.len(open)}까지 벌리려면 ${k.len(up(open - x.gap, k))} 더 벌려야 함`, `늘 막으려면 가장 벌어지는 ${k.len(x.wide)}도 ${k.len(shut)}보다 좁아야 함`];
}
/** 모자라게 말하지 않게 0.01 mm까지 올린다 */
const up = (v: number, k: Talk): number => Math.ceil(v * k.mm * 100 - 1e-6) / 100 / k.mm;
export const ROUGH = '식이 없는 굽은 면이나 그물이라 어림값';
/** 갈 수 있는 데의 것과, 걸리는 자세를 지난 뒤의 것 */
export const freeList = (t: PinchTable): Pinch[] => t.list.filter((x) => !x.past);
export const pastList = (t: PinchTable): Pinch[] => t.list.filter((x) => x.past);
export const sumText = (t: PinchTable): string => (freeList(t).length ? `물리는 데 ${fmtCount(freeList(t).length)}곳` : t.hidden ? '넣은 범위에서는 밖에서 들어올 수 있는 데에 물리는 곳이 없습니다.' : '넣은 범위에서는 이 굵기가 들어갔다가 물리는 데를 찾지 못했습니다.');
/** 범위를 덜 넣었을지 모른다는 말: 굵기마다 그만큼은 벌어지지 않는 짝, 물리는 데가 없으면 늘 */
export function rangeTexts(t: PinchTable, k: Talk): string[] {
  return [
    ...t.girths.flatMap((p, g) => {
      const own = t.answer.narrow.filter((x) => x.girth === g);
      return own.length ? [`${k.len((p.shut ?? p.d!) / k.mm)}만큼은 한 번도 벌어지지 않아 적지 않은 데가 두 부품 ${fmtCount(own.length)}쌍에 있습니다(가장 벌어질 때 약 ${k.len(Math.max(...own.map((x) => x.gap)))}). 더 벌어지는 기구면 범위를 넓혀 다시 찾으십시오.`] : [];
    }),
    ...(freeList(t).length ? [] : [RANGE]),
  ];
}
/** 이어 움직일 때: 어디까지가 갈 수 있는 데인지 */
function linkTexts(t: PinchTable, k: Talk): string[] {
  const { link } = t.move;
  if (!link) return [];
  const past = pastList(t).length;
  return [
    link.free ? `부딪히지 않고 움직이는 ${k.pose(link.free[0])} ~ ${k.pose(link.free[1])}에서 찾은 것입니다.` : '걸리는 데를 다 찾기 전이라, 부품이 걸려 갈 수 없는 자세의 것이 섞여 있을 수 있습니다.',
    ...(past ? [`걸리는 자세를 지난 뒤 물리는 데 ${fmtCount(past)}곳은 막는 부품이 없다고 치고 끝까지 움직였을 때의 것이라 따로 적습니다.`] : []),
  ];
}
/** 답 밑에 적는 말들 */
export function careTexts(t: PinchTable, k: Talk): string[] {
  const maybe = t.list.filter((x) => x.entry === 'maybe').length;
  return [
    ...linkTexts(t, k),
    ...rangeTexts(t, k),
    ...(t.hidden ? [`밖에서 들어올 수 없어 뺀 데 ${fmtCount(t.hidden)}곳`] : []),
    ...(maybe ? [`밖에서 들어올 수 있는지 모르는 데 ${fmtCount(maybe)}곳도 적었습니다. 직접 보십시오.`] : []),
    ...(t.rough ? [`면의 식이 없는 부품 ${fmtCount(t.rough)}개는 삼각형으로 봐 그 둘레의 틈은 어림값입니다.`] : []),
    ...(t.unread ? [`겉이 없는 부품 ${fmtCount(t.unread)}개는 보지 못했습니다.`] : []),
    ...(t.answer.cells.length ? [`물리는 데의 테두리는 ${t.answer.cells.map((c) => k.len(c)).join(' · ')} 칸으로 봅니다(굵기마다).`] : []),
  ];
}
