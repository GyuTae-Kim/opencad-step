/**
 * 접는 차례의 물음과 말(607차 — DOM 없음): 워커와 주고받는 꼴, 이 브라우저에 남기는 공구의 값, 부품 하나를 접을 판으로 바꾸는 일, 그리고 걸음마다의 말. 화면(foldview.ts)과 종이(foldpaper.ts)가 같은 말을 쓴다
 */
import { type Fmt, sceneMm } from './display';
import type { StepDoc } from './doc';
import type { Laid } from './flatjob';
import { fmtCount } from './format';
import { Bench, type Brake, type Fold, type FoldAnswer, sheetOf, type Stuck, veeOf, type Why } from './foldorder';
import type { SheetPlan } from './sheetflat';
import { safeLocalStorage } from './theme';

export type FoldRequest = { id: number; type: 'order'; plan: SheetPlan; wide: number[]; k: number; brake: Brake };
export type FoldResponse = { id: number; type: 'progress'; part: number } | { id: number; type: 'order'; answer: FoldAnswer } | { id: number; type: 'error'; message: string };

/** 넣는 값: 공구와, 재질의 인장 강도(N/mm² — 없으면 힘을 적지 않는다) */
export interface FoldUse {
  brake: Brake;
  strong: number | null;
}
/** 앱이 정한 처음 값 */
const START: FoldUse = { brake: { vee: 8, punch: 'straight', tip: 88, high: 120, body: 20, back: 20, dieWide: 40, dieHigh: 80, beam: 80, long: 3000 }, strong: null };
const KEY = 'opencad-step.brake';
/** 이 브라우저에 남긴 값. 없거나 깨졌으면 처음 값 */
export function keptUse(): FoldUse {
  try {
    const x = JSON.parse(safeLocalStorage()?.getItem(KEY) ?? 'null') as Partial<FoldUse> | null;
    const brake = Object.fromEntries(Object.entries(START.brake).map(([k, v]) => {
      const had = (x?.brake as unknown as Record<string, unknown> | undefined)?.[k];
      return [k, k === 'punch' ? (had === 'goose' ? had : 'straight') : typeof had === 'number' && had > 0 && Number.isFinite(had) ? had : v];
    })) as unknown as Brake;
    return { brake, strong: typeof x?.strong === 'number' && x.strong > 0 ? x.strong : null };
  } catch {
    return { brake: { ...START.brake }, strong: null };
  }
}
export function keepUse(x: FoldUse): void {
  try {
    safeLocalStorage()?.setItem(KEY, JSON.stringify(x));
  } catch {
    // 저장소가 막혔거나 가득 차도 지금 창에서는 그대로 쓴다
  }
}

/** 장면의 길이 하나가 몇 mm인지(단위가 없는 파일은 mm로 본다) */
export const mmOf = (d: StepDoc): number => sceneMm(d.scene.units) || 1;
export const benchOf = (d: StepDoc, x: Laid, brake: Brake): Bench => new Bench(sheetOf(x.plan, x.wide, mmOf(d)), brake);
export const askOf = (d: StepDoc, x: Laid, brake: Brake): Omit<FoldRequest, 'id' | 'type'> => ({ plan: x.plan, wide: x.plan.bends.map((_, i) => x.wide(i)), k: mmOf(d), brake });

/** 굽힘마다의 번호: 접는 차례이고, 접지 못한 것은 그 뒤를 잇는다 */
export function numbersOf(a: FoldAnswer, many: number): number[] {
  const out = Array.from({ length: many }, () => 0);
  [...a.steps, ...a.left].forEach((x, i) => x.bends.forEach((b) => (out[b] = i + 1)));
  return out;
}

/** 재질의 인장 강도 × 이 값 × 두께² × 길이 ÷ V 홈의 폭(N). Bystronic이 적은 575 × 두께² ÷ V ÷ 12 × 길이(인치 · 짧은 톤, 60,000 psi)를 옮긴 것: 575 × 2000 ÷ 12 ÷ 60000 = 1.597 */
export const PRESS = 1.6;
export const forceOf = (x: Fold, b: Bench, strong: number): number => (PRESS * strong * b.sheet.t ** 2 * x.long) / b.V / 1000;

/** 화면 언어로 옮기기 전의 말들: 하나하나가 사전의 한 줄이다 */
const HITS: Record<Exclude<Stuck, 'tip' | 'round' | 'long' | 'short'>, (at: string) => string> = {
  punch: (at) => `${at} 접었을 때 펀치에 닿음`,
  ram: (at) => `${at} 접었을 때 펀치 위의 램에 닿음`,
  die: (at) => `${at} 접었을 때 다이에 닿음`,
  bed: (at) => `${at} 접었을 때 다이 밑의 받침에 닿음`,
  sheet: (at) => `${at} 접었을 때 이미 접은 다른 데에 닿음`,
  load: () => '펀치를 감싸게 되어 접을 자리에 판을 넣을 수 없음',
  trap: () => '접은 뒤 펀치를 감싸고 양옆도 막혀 판을 뺄 수 없음',
};
export interface Talk {
  f: Fmt;
  /** mm → 화면의 길이 */
  len: (mm: number) => string;
  no: readonly number[];
  bench: Bench;
  use: FoldUse;
}
export const talkOf = (d: StepDoc, f: Fmt, bench: Bench, use: FoldUse, no: readonly number[]): Talk => ({ f, len: (v) => f.len(v / mmOf(d)), no, bench, use });

/** 접지 못하는 까닭 */
export function whyText(w: Why, { f, len, no }: Talk): string[] {
  const [has, need] = [w.has ?? 0, w.need ?? 0];
  if (w.why === 'tip') return [`공구의 끝 각보다 뾰족하게 접음: 안쪽 각 ${f.deg(has)}, 끝 각 ${f.deg(need)}`];
  if (w.why === 'round') return [`안쪽 반지름이 V 홈에 견줘 큼: 반지름 ${len(has)}, V 홈의 폭 ${len(need)}`];
  if (w.why === 'long') return [`굽힘선이 김: ${len(has)}, 접을 수 있는 길이 ${len(need)}`];
  if (w.why === 'short') return [`V 홈의 어깨에 걸리지 않음: 굽힘선에서 평평한 데 ${len(has)}, 있어야 하는 것 ${len(need)}`];
  return [w.bend === undefined || w.bend < 0 ? '가장 넓은 판' : `굽힘 ${fmtCount(no[w.bend]!)}의 날개`, HITS[w.why](f.deg(Math.round(w.at ?? 0)))];
}
/** 앞 걸음에서 판을 어떻게 놓는지 */
export function moveText(x: Fold, first: boolean, { f }: Talk, mirror: boolean): string[] {
  const turn = mirror ? -x.turn : x.turn;
  const half = Math.abs(Math.abs(turn) - 180) < 1;
  const list = [
    ...(x.flip ? [x.flip === 'over' ? '앞뒤로 뒤집기' : '좌우로 뒤집기'] : []),
    ...(turn ? [half ? '반 바퀴 돌리기' : turn > 0 ? `시계 반대쪽으로 ${f.deg(turn)} 돌리기` : `시계 방향으로 ${f.deg(-turn)} 돌리기`] : []),
  ];
  return [...(first ? ['처음 놓기'] : list.length ? list : ['놓은 그대로']), x.up ? '전개도에서 보이는 면이 위' : '전개도에서 보이는 면이 아래'];
}
/** 이보다 높은 데에만 닿으면 손가락의 높이를 말한다(mm): 이만큼은 어느 손가락이나 닿는다 */
const TIP = 5;
export function gaugeText(x: Fold, { len }: Talk): string[] {
  if (x.gauge === null) return ['백게이지에 댈 곧은 변이 없음: 금을 그어 맞춤'];
  return [`백게이지 ${len(x.gauge)}`, ...(x.low ? ['아래로 접은 날개에 손가락을 낮춰 댐'] : []), ...(x.high > TIP ? [x.low ? `손가락이 다이 윗면에서 ${len(x.high)} 아래까지 닿아야 맞는 값: 짧으면 기운 데에 닿아 판이 더 들어감` : `손가락이 다이 윗면에서 ${len(x.high)} 위까지 닿아야 맞는 값: 짧으면 기운 데에 닿아 판이 더 들어감`] : [])];
}
/** 공구의 길이 · 힘 · 재어 볼 치수 */
export function factText(x: Fold, { f, len, bench, use }: Talk): string[] {
  const [line, tool] = [x.line[1] - x.line[0], x.tool[1] - x.tool[0]];
  const kn = use.strong === null ? null : forceOf(x, bench, use.strong);
  return [
    ...(x.outer === null ? [] : [`접은 뒤 댄 변까지 바깥 치수 ${len(x.outer)}`]),
    `굽힘선 ${len(line)}`,
    ...(tool < line - 0.05 ? [`펀치의 길이 ${len(tool)} 이하`] : []),
    ...(kn === null ? [] : [`힘 약 ${f.num(kn, kn < 10 ? 1 : 0)} kN(${f.num(kn / 9.80665, kn < 100 ? 1 : 0)} t)`]),
  ];
}
/** 판을 펀치에 넣고 빼는 길(610차). 곧게 되면 말하지 않는다. mirror는 거울에 비친 자리의 부품이라 왼쪽과 오른쪽이 바뀐다 */
function pathText({ into, off }: Fold, { len }: Talk, mirror: boolean): string[] {
  const [a, b] = [into, off].map((x) => ({ ...x, right: x.right !== mirror, long: len(Math.ceil(x.slide)) })) as [Fold['off'] & { long: string }, Fold['off'] & { long: string }];
  return [
    ...(a.way === 'side' ? [a.right ? `판을 오른쪽에서 ${a.long} 밀어 넣어야 함` : `판을 왼쪽에서 ${a.long} 밀어 넣어야 함`] : a.way === 'sway' ? ['펀치를 덜 올린 채 판을 앞뒤로 움직여 넣어야 함'] : []),
    ...(b.way === 'side' ? [b.right ? `접은 뒤 판을 오른쪽으로 ${b.long} 밀어야 펀치에서 빠짐` : `접은 뒤 판을 왼쪽으로 ${b.long} 밀어야 펀치에서 빠짐`] : b.way === 'sway' ? ['접은 뒤 펀치를 조금씩 올리며 판을 앞뒤로 움직여야 빠짐'] : []),
    ...(a.loose || b.loose ? ['옆으로 밀기 전에 판을 공구에서 띄워야 지나감'] : []),
  ];
}
/** 접히기는 하지만 살필 것 */
export function careText(x: Fold, talk: Talk, mirror: boolean): string[] {
  const { len } = talk;
  return [
    ...pathText(x, talk, mirror),
    ...(x.holes ? [x.hole > 0 ? `구멍 ${fmtCount(x.holes)}개가 V 홈 안에 들어 늘어날 수 있음(가장 가까운 것이 굽힘선에서 ${len(x.hole)})` : `구멍 ${fmtCount(x.holes)}개가 V 홈 안에 들어 늘어날 수 있음(굽힘선에 걸친 것이 있음)`] : []),
    ...(x.bare > 0.5 ? [`V 홈의 두 어깨가 받치지 않는 길이 ${len(x.bare)}: 덜 접힐 수 있음`] : []),
    ...(x.bends.length > 1 ? [`한 줄에 놓인 굽힘 ${fmtCount(x.bends.length)}곳을 한 번에 접음`] : []),
  ];
}
/** 모두 대어 봤는지 */
export const seenText = (a: FoldAnswer, own: boolean): string => (own ? '직접 정한 차례입니다.' : a.all ? `모든 차례를 대어 봤습니다: 접는 모습 ${fmtCount(a.tried)}개.` : `굽힘이 많아 모든 차례를 대어 보지는 못했습니다: 접는 모습 ${fmtCount(a.tried)}개만 봤습니다.`);
export const doneText = (a: FoldAnswer, own: boolean): string => (a.done ? '닿지 않고 끝까지 접습니다.' : own ? '이 차례로는 닿는 데가 있습니다.' : a.all ? '이 공구로는 어떤 차례로도 끝까지 접지 못합니다.' : '끝까지 접는 차례를 찾지 못했습니다.');

/** 공구의 값을 적는 칸들: 이름과 단위(배 · 도 · 길이) */
export const FIELDS: readonly { key: Exclude<keyof Brake, 'punch'>; name: string; unit: 'times' | 'deg' | 'len'; goose?: true }[] = [
  { key: 'vee', name: 'V 홈의 폭 ÷ 두께', unit: 'times' },
  { key: 'tip', name: '펀치와 V 홈의 끝 각', unit: 'deg' },
  { key: 'high', name: '펀치의 끝에서 램까지', unit: 'len' },
  { key: 'body', name: '펀치의 두께', unit: 'len' },
  { key: 'back', name: '펀치가 물러난 깊이', unit: 'len', goose: true },
  { key: 'dieWide', name: '다이의 폭', unit: 'len' },
  { key: 'dieHigh', name: '다이의 높이', unit: 'len' },
  { key: 'beam', name: '램과 받침의 앞뒤 폭', unit: 'len' },
  { key: 'long', name: '접을 수 있는 가장 긴 길이', unit: 'len' },
];
export const PUNCH: Record<Brake['punch'], string> = { straight: '곧은 펀치', goose: '거위목 펀치' };
/** 셈하지 않은 것과 본 것: 화면과 종이에 함께 */
export const LIMITS = [
  '튕겨 돌아오는 각, 기계의 휨, 백게이지의 손가락이 닿는지는 셈하지 않았습니다. 처음 한 장은 천천히 접어 확인하십시오.',
  '판을 펀치에 넣고 빼는 길은 앞뒤와 위아래로 움직이거나 굽힘선을 따라 곧게 미는 것만 봅니다. 판을 기울이는 것과 램이 얼마나 올라가는지는 보지 않습니다. 오른쪽과 왼쪽은 기계 앞에 선 사람의 것입니다.',
  '펀치와 다이는 굽힘선의 길이만큼만 놓는 것으로 봅니다. 공구와 0.5 mm보다 가까우면 닿는 것으로 칩니다.',
  '백게이지의 거리는 접기 전의 판에서 굽힘선의 가운데부터 댄 변까지이고, 이미 접은 날개에 대면 그 바깥 면까지입니다.',
] as const;
/** 옆모습의 쪽과 선, 입체의 색 */
export const SIDE = '옆모습은 앞(사람 쪽)이 오른쪽입니다. 가는 점선은 접기 전의 판, 왼쪽의 네모는 백게이지입니다.';
export const SOLID = '입체에서 파란 띠는 그 걸음에 접은 자리이고, 짙은 회색은 전개도에서 보이지 않는 면입니다. 옆모습의 붉은 판은 그 자리에서 공구나 다른 데에 닿은 것입니다.';
export const FORCE = '힘은 인장 강도 × 1.6 × 두께² × 굽힘선 길이 ÷ V 홈의 폭으로 어림한 값입니다.';
/** 넣은 값을 다시 셈할 수 있게 */
export function termsOf({ f, len, bench, use }: Talk, tr: (ko: string) => string): string[] {
  const { m, V, sheet } = bench;
  const { wide } = veeOf(m, sheet.t);
  return [
    `${tr('V 홈의 폭')} ${len(V)} (${tr(`두께의 ${f.num(m.vee, 2)}배`)})`, tr(PUNCH[m.punch]),
    ...FIELDS.filter((x) => x.key !== 'vee' && (!x.goose || m.punch === 'goose')).map((x) => `${tr(x.name)} ${x.unit === 'deg' ? f.deg(m[x.key]) : len(x.key === 'dieWide' ? wide : m[x.key])}`),
    ...(use.strong === null ? [] : [`${tr('인장 강도')} ${f.num(use.strong, 0)} N/mm²`]),
  ];
}
