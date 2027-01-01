/**
 * 전에 만든 부품 찾기에 넣는 값과 말(617차 — 순수, DOM 없음. 화면 madeview.ts와 파일 madepaper.ts가 함께 쓴다). 셈은 made.ts · madejob.ts
 */
import type { Viewer3d } from 'opencad-viewer3d';
import type { Annotation3d } from 'opencad-viewer3d/annotate';
import type { Fmt } from './display';
import { fmtCount } from './format';
import { unitSlip } from './made';
import type { MadeRow, MadeTarget } from './madejob';
import { safeLocalStorage } from './theme';

/** 3D에 겹쳐 놓은 것(doc.ts StepDoc.made) */
export interface MadeMarks {
  readonly tagged: boolean;
  /** 부품표의 「전에 만든 것」 칸: 그 그물들의 부품에 가장 가까운 것(없으면 빈 글). 찾은 적이 없으면 null */
  before(ids: readonly string[], label: (ko: string) => string): string | null;
  marks(v: Viewer3d): Annotation3d[];
}

export interface MadeUse {
  /** 같다고 볼 거리(mm) */
  gap: number;
  /** 같은 정도가 이만큼 넘는 것까지(%). 100이면 조금 다른 것은 보지 않는다 */
  share: number;
  /** 읽은 요약을 이 브라우저에 남긴다. 처음에는 남기지 않는다 */
  keep: boolean;
}
export const FIRST: Readonly<MadeUse> = { gap: 0.01, share: 80, keep: false };
/** 파일에 적힌 좌표의 반올림보다 가늘게는 가를 수 없다(shapesame.ts SAME_MM) */
export const gapOk = (v: number): boolean => v >= 0.003 && v <= 5;
export const SHARES: readonly [percent: number, label: string][] = [[100, '같은 것과 거울 짝만'], [90, '조금 다른 것까지: 같은 정도가 90% 넘게'], [80, '조금 다른 것까지: 같은 정도가 80% 넘게'], [60, '더 다른 것까지: 같은 정도가 60% 넘게'], [40, '많이 다른 것까지: 같은 정도가 40% 넘게']];
const KEY = 'opencad-step.made';
export function keptMade(): MadeUse {
  try {
    const x = JSON.parse(safeLocalStorage()?.getItem(KEY) ?? 'null') as Partial<Record<keyof MadeUse, unknown>> | null;
    return { gap: typeof x?.gap === 'number' && gapOk(x.gap) ? x.gap : FIRST.gap, share: SHARES.some(([p]) => p === x?.share) ? (x!.share as number) : FIRST.share, keep: x?.keep === true };
  } catch {
    // 못 읽으면 처음 값으로
    return { ...FIRST };
  }
}
export function keepMade(u: MadeUse): void {
  try {
    safeLocalStorage()?.setItem(KEY, JSON.stringify(u));
  } catch {
    // 저장소가 막혔거나 가득 차도 지금 창에서는 그대로 쓴다
  }
}

// ───────────────────────── 말 ─────────────────────────

/** 갈래의 말 */
export function kindText(r: Pick<MadeRow, 'kind' | 'mirror'>): string {
  switch (r.kind) {
    case 'same':
      return '같은 것';
    case 'mirror':
      return '거울 짝(좌우가 바뀐 것)';
    case 'scaled':
      return r.mirror ? '크기와 좌우가 다른 것' : '크기만 다른 것';
    case 'doubt':
      return r.mirror ? '거울 짝인지 가리지 못함' : '같은지 가리지 못함';
    case 'near':
      return r.mirror ? '거울에 비추면 조금 다른 것' : '조금 다른 것';
  }
}
/** 같은 정도: 다른 데가 있는데 100%라고 하지 않는다 */
export const shareText = (r: Pick<MadeRow, 'kind' | 'share'>, f: Fmt): string => `${f.num(r.kind === 'near' || r.kind === 'doubt' ? Math.min(99.9, Math.floor(r.share * 1000) / 10) : 100, 1)}%`;
/** 갈래 다음에 적을 말들. mm는 장면 단위 하나가 몇 mm인지 */
export function noteTexts(r: MadeRow, f: Fmt, mm: number): string[] {
  const slip = r.scale ? unitSlip(r.scale) : null;
  const times = r.scale ? f.num(r.scale, 4) : '';
  return [
    ...(r.scale ? [`그 파일의 것을 ${times}배 하면 겹칩니다.`] : []),
    ...(slip === 'inch' ? ['인치로 그린 것을 mm로 적은 파일일 수 있습니다.'] : slip === 'mm' ? ['mm로 그린 것을 인치로 적은 파일일 수 있습니다.'] : []),
    ...(r.kind === 'doubt' ? ['둥근 면을 삼각형으로 나눠 적은 것이라 같은지 가릴 수 없습니다.'] : []),
    ...(r.off === undefined ? [] : [`겹쳐 놓았을 때 가장 멀리 벌어진 거리 ${f.num((r.off / mm) * f.factor, Math.max(f.places, 3))}${f.unit ? ` ${f.unit}` : ''}`]),
    ...(r.mesh && r.kind !== 'doubt' ? ['삼각형으로 적은 형상이라 그물의 거리로만 견줬습니다.'] : []),
    ...(r.why === 'pose' ? ['면의 종류와 넓이는 거의 같지만 겹쳐 놓을 자리를 정하지 못했습니다. 무엇이 다른지는 모릅니다.'] : r.why === 'none' ? ['어느 면이 달라졌는지 가리지 못했습니다.'] : []),
    ...(r.many ? ['겹쳐 놓을 자리가 여럿이라 그 가운데 하나에서 본 차이입니다.'] : []),
    ...(r.trims ? ['이웃한 면이 달라져 테두리만 바뀐 면은 적지 않았습니다.'] : []),
  ];
}
/** 파일에 적혀 있지 않아 모르는 것(한 줄로) */
export const unknownText = (l: MadeRow['unknown']): string[] => (l.length > 1 ? ['재질과 치수 · 공차가 적혀 있지 않아 같은지 모릅니다.'] : l.map((k) => (k === 'material' ? '재질이 적혀 있지 않아 같은지 모릅니다.' : '치수와 공차가 적혀 있지 않아 같은지 모릅니다.')));
export const MADE_LIMITS = [
  '모양은 면마다 거리를 재어 견줍니다. 재질과 치수 · 공차는 파일에 적힌 것만 견주고, 거칠기 · 열처리 · 표면 처리는 읽지 않습니다.',
  'ZIP은 안에 든 STEP 가운데 가장 큰 것 하나만 봅니다. 닫힌 입체가 아닌 부품은 견주지 못합니다.',
] as const;
/** 찾을 부품의 이름과 수 */
export const targetText = (t: Pick<MadeTarget, 'name' | 'count'>): string => `${t.name || '—'}${t.count > 1 ? ` ×${fmtCount(t.count)}` : ''}`;
