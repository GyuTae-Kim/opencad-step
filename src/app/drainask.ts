/**
 * 액이 고이는 데의 물음과 말(612차 — 화면 drainview.ts와 종이 drainpaper.ts가 함께 쓴다): 보이는 부품들을 워커의 물음으로, 답을 줄로. 넣은 값(틈 · 적지 않을 양 · 기울일 수 있는 각)은 이 브라우저에 남긴다
 */
import type { Viewer3d } from 'opencad-viewer3d';
import type { Annotation3d } from 'opencad-viewer3d/annotate';
import type { Fmt } from './display';
import type { StepDoc } from './doc';
import type { DrainAsk, DrainResult, DrainShape, Pool, Pose } from './drain';
import type { FitSeat, V3 } from './fits';
import { fmtCount } from './format';
import { sheetShape } from './flatpaper';
import { mmOf, upText } from './liftask';
import { safeLocalStorage } from './theme';
import { readTube } from './tubes';

export type DrainWhat = 'liquid' | 'air';
/** 넣는 값. pass는 mm, least는 mm³, swing은 도 */
export interface DrainUse {
  what: DrainWhat;
  up: V3;
  pass: number;
  least: number;
  swing: number;
}
export interface DrainRequest {
  id: number;
  type: 'drain';
  ask: DrainAsk;
  /** 있으면 이만큼(라디안) 안에서 덜 고이는 자세를 찾는다 */
  swing?: number;
}
export type DrainResponse = { id: number; type: 'progress'; done: number; total: number } | { id: number; type: 'drain'; result: DrainResult } | { id: number; type: 'pose'; now: Pose; best: Pose } | { id: number; type: 'error'; message: string };

const KEY = 'opencad-step.drain';
const KEPT = ['pass', 'least', 'swing'] as const;
/** 앱이 정한 처음 값: 틈 1 mm, 1 cm³보다 적은 것은 적지 않음, 30°까지 */
export const START = { pass: 1, least: 1000, swing: 30 } as const;
export const drainOk = (k: (typeof KEPT)[number], v: number): boolean => (k === 'least' ? v >= 0 : k === 'pass' ? v >= 0.05 : v > 0 && v <= 90);
export function keptDrain(): Pick<DrainUse, (typeof KEPT)[number]> {
  let x: Record<string, unknown> | null = null;
  try {
    x = JSON.parse(safeLocalStorage()?.getItem(KEY) ?? 'null') as Record<string, unknown> | null;
  } catch {
    // 못 읽으면 처음 값으로
  }
  const get = (k: (typeof KEPT)[number]): number => {
    const v = x?.[k];
    return typeof v === 'number' && Number.isFinite(v) && drainOk(k, v) ? v : START[k];
  };
  return { pass: get('pass'), least: get('least'), swing: get('swing') };
}
export function keepDrain({ pass, least, swing }: DrainUse): void {
  try {
    safeLocalStorage()?.setItem(KEY, JSON.stringify({ pass, least, swing }));
  } catch {
    // 저장소가 막혔거나 가득 차도 지금 창에서는 그대로 쓴다
  }
}

/** 보이는 부품들 → 물음. 공기는 뒤집어 묻는다. ids는 자리마다의 부품 */
export function drainAsk(d: Pick<StepDoc, 'scene'>, shown: (id: string) => boolean, u: DrainUse): { ask: DrainAsk; ids: string[] } {
  const [shapes, seats, ids]: [DrainShape[], FitSeat[], string[]] = [[], [], []];
  const known = new Map<Float32Array, number>();
  for (const m of d.scene.meshes) {
    if (!shown(m.id)) continue;
    let shape = known.get(m.positions);
    if (shape === undefined) known.set(m.positions, (shape = shapes.push({ positions: m.positions, ...(m.indices ? { indices: m.indices } : {}) }) - 1));
    seats.push({ shape, ...(m.matrix ? { matrix: Array.from(m.matrix) } : {}), ...(m.origin ? { origin: Array.from(m.origin) } : {}) });
    ids.push(m.id);
  }
  const s = u.what === 'air' ? -1 : 1;
  return { ask: { shapes, seats, mm: mmOf(d), up: u.up.map((v) => s * v) as V3, pass: u.pass, least: u.least }, ids };
}

/** 고임의 꼴 */
export type PoolKind = 'shut' | 'tube' | 'one' | 'many';
export const KIND: Record<DrainWhat, Record<PoolKind, string>> = {
  liquid: { shut: '막힌 빈 속', tube: '관이나 테두리 속에 고임', one: '한 부품에 고임', many: '부품 사이에 고임' },
  air: { shut: '막힌 빈 속', tube: '관이나 테두리 속에 갇힘', one: '한 부품에 갇힘', many: '부품 사이에 갇힘' },
};
export function kindOf(d: StepDoc, ids: readonly string[], p: Pool): PoolKind {
  if (!p.lip) return 'shut';
  // 옆을 한 부품이 다 둘렀고 바닥이 다른 부품이거나, 두른 부품이 관이다(눕거나 기운 관은 바닥도 관이다)
  if (p.round >= 0) {
    if (p.floor !== p.round) return 'tube';
    const mesh = d.scene.meshes.find((m) => m.id === ids[p.round]);
    const s = mesh && sheetShape(d, mesh);
    const t = s ? readTube(s) : null;
    if (t && !('why' in t) && t.section.wall !== null) return 'tube';
  }
  return p.parts.length > 1 ? 'many' : 'one';
}
export const WORDS: Record<DrainWhat, { name: string; none: string; low: string; lip: string; hole: string }> = {
  liquid: { name: '고이는 액', none: '이 자세에서는 고이는 데가 없습니다.', low: '가장 낮은 자리', lip: '넘치는 자리', hole: '빼는 구멍을 하나 뚫는다면' },
  air: { name: '갇히는 공기', none: '이 자세에서는 공기가 갇히는 데가 없습니다.', low: '가장 높은 자리', lip: '공기가 나가는 자리', hole: '공기 구멍을 하나 뚫는다면' },
};
/** 부피(mm³, 유효 숫자 넷)와 자리(mm)를 화면의 단위로 */
export const volOf = (d: Pick<StepDoc, 'scene'>, f: Fmt, v: number): string => f.vol(Number((v / mmOf(d) ** 3).toPrecision(4)));
export const spotOf = (d: Pick<StepDoc, 'scene'>, f: Fmt, p: V3): string => `(${f.pt(p.map((v) => v / mmOf(d)))})`;
/** 맨 위의 한 줄: 넘치는 것과 막힌 것을 따로 */
export function sumText(d: Pick<StepDoc, 'scene'>, f: Fmt, what: DrainWhat, pools: readonly Pool[]): string[] {
  const [out, shut] = [pools.filter((p) => p.lip), pools.filter((p) => !p.lip)];
  const all = (l: readonly Pool[]): string => volOf(d, f, l.reduce((n, p) => n + p.volume, 0));
  return [
    out.length ? (what === 'air' ? `공기가 갇히는 데 ${fmtCount(out.length)}곳, 모두 ${all(out)}` : `고이는 데 ${fmtCount(out.length)}곳, 모두 ${all(out)}`) : WORDS[what].none,
    ...(shut.length ? [`막힌 빈 속 ${fmtCount(shut.length)}곳, 모두 ${all(shut)}`] : []),
  ];
}
/** 본 자세 하나(견주기) */
export interface Seen {
  what: DrainWhat;
  up: V3;
  n: number;
  volume: number;
  shut: number;
}
export const seenText = (d: Pick<StepDoc, 'scene'>, f: Fmt, x: Seen): string => `${upText(x.up, f)} · ${volOf(d, f, x.volume)}`;
/** 영국 아연도금협회의 설계 글(612차에 읽음)이 막힌 속에는 반드시 구멍을 내라고 하고, 막힌 데의 공기와 물기가 끓어 터질 수 있다고 한다 */
export const SHUT_CARE = '막힌 속의 공기나 물기는 뜨거운 액에서 끓어 터질 수 있습니다. 녹은 아연에 담그기 전에 구멍을 내고 도금하는 곳에 물으십시오.';
/** 넣은 값에 가까운 틈 곁의 고임(613차): 틈이 막아 줘서 남는 것과, 부풀려 본 양을 끝까지 되돌리지 못한 것 */
export const NEAR = '넣은 값에 가까운 틈이 막아 줘서 남습니다. 조금만 더 벌어지면 새어 나갑니다.';
export const ROUGH = '틈이 넣은 값에 가까워 양은 어림입니다. 실제는 더 많을 수 있습니다.';
export const careOf = (p: Pick<Pool, 'near' | 'rough'>): string[] => [...(p.near ? [NEAR] : []), ...(p.rough ? [ROUGH] : [])];
/** 큰 모형에서 한 높이로 본 폭(mm)이 이보다 넓으면 알린다 */
const STEP = 0.05;
export const stepText = (d: Pick<StepDoc, 'scene'>, f: Fmt, step: number): string | null => (step > STEP ? `모형이 커서 높이 ${f.len(Number((step / mmOf(d)).toPrecision(2)))} 안의 것을 한 높이로 봤습니다. 깊이와 양이 그만큼 어긋날 수 있습니다.` : null);
export const DRAIN_LIMITS = [
  '천천히 꺼내 멈춘 뒤에 남는 양입니다. 겉에 묻은 액과 빠지는 데 걸리는 시간은 보지 않습니다.',
  '숨긴 부품은 없는 것으로 봅니다. 볼트를 숨기면 그 구멍으로 샌다고 봅니다.',
  '구멍의 크기와 규격에 맞는지, 뚫은 뒤의 강도는 말하지 않습니다.',
] as const;
/** 3D에 겹친 것(doc.ts StepDoc.drain) */
export interface DrainMarks {
  readonly tagged: boolean;
  marks(v: Viewer3d): Annotation3d[];
}
