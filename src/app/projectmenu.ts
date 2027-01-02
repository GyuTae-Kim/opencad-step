/**
 * 투영도 DXF 메뉴의 항목들과 588차 판금 전개도의 항목(뷰어 조각 viewerkit.ts에 든다). 580차: 문서를 연 뒤에만 여는 메뉴라, 긴 말풍선 글을 첫 화면 JS(app.ts)에서 옮겼다.
 * o는 넣을 것(누르면 바로 바꾼다), on은 목록에 든 단면의 수 · 켜 둔 단면이 있는지 · 분해 보기로 벌린 부품이 있는지. again은 켜고 끈 뒤 그 항목(몇째)에 초점을 두고 메뉴를 다시 여는 일, list는 단면 목록을 여는 일
 */
import type { StepDoc } from './doc';
import type { DrillHost } from './drillview';
import type { SetHost } from './drawset';
import type { FlatHost } from './flatview';
import type { FoldHost } from './foldview';
import { fmtCount } from './format';
import type { MenuItem } from './menu';
import type { DrawHow, DrawOptions } from './pdfdlg';
import type { NestHost } from './nestview';
import type { QuoteHost } from './quoteview';
import type { ScrubHost } from './scrubview';
import type { StepHost } from './stepsave';

export function projectItems(o: DrawOptions, { cuts, sliced, apart }: { cuts: number; sliced: boolean; apart: boolean }, go: (how: Exclude<DrawHow, 'steps'>) => void, again: (focus: number) => void, list: () => void): MenuItem[] {
  const flip = (key: 'notes' | 'holes' | 'parts', i: number) => (): void => {
    o[key] = !o[key];
    again(i);
  };
  return [
    { label: '중심선·전체 치수 넣기', title: '구멍과 축의 중심선과 볼트 구멍의 피치원은 도면층 CENTER에, 그림마다 가로·세로 전체 치수와 피치원의 지름은 도면층 DIMENSIONS에 넣습니다.', checked: o.notes, toggle: true, run: flip('notes', 0) },
    { label: '구멍 표·꼬리표 넣기', title: '정면으로 보이는 구멍 곁에 제품 탭의 구멍 표와 같은 A1, A2를 적고, 그 위치·지름·깊이를 도면 오른쪽 표에 적습니다. 도면층은 HOLE_TABLE이고, 표의 글은 어느 CAD에서나 읽히게 영어로 적습니다.', checked: o.holes, toggle: true, run: flip('holes', 1) },
    { label: '부품 번호·부품표 넣기', title: '부품 종류마다 번호 하나를 지시선으로 가리키고, 번호·이름·개수를 도면 오른쪽 표에 적습니다. 번호는 부품표 CSV와 같고 도면층은 PARTS_LIST입니다.', checked: o.parts, toggle: true, run: flip('parts', 2) },
    { label: cuts ? `도면에 넣을 단면 ${fmtCount(cuts)}개…` : '도면에 넣을 단면…', title: '단면 도구로 고른 단면을 여럿 더해 두면 다른 그림과 한 장에 단면도 A–A, B–B로 넣습니다. 빗금은 도면층 HATCH에, 자르는 선은 CUTTING_PLANE에 담습니다.', run: list },
    { label: '지금 보는 방향', title: '화면의 방향에서 평행하게 본 모양입니다. 원근은 담지 않습니다.', sep: true, run: () => go('view') },
    { label: '지금 보는 방향 — 분해한 자리로', title: '분해 보기로 벌린 자리 그대로 그리고, 부품마다 제자리까지 가는 일점쇄선으로 잇습니다(도면층 EXPLODE_LINES). 조립한 치수가 아니므로 전체 치수·중심선·구멍 표·단면도는 넣지 않습니다. 숨은 선도 뺍니다.', disabled: !apart, run: () => go('apart') },
    { label: '앞·위·오른쪽 — 제3각법', title: '위에서 본 그림을 앞에서 본 그림의 위에, 오른쪽에서 본 그림을 그 오른쪽에 놓습니다. 한국·미국·일본에서 흔히 쓰는 배치입니다.', sep: true, run: () => go('third') },
    { label: '앞·위·오른쪽 — 제1각법', title: '위에서 본 그림을 앞에서 본 그림의 아래에, 오른쪽에서 본 그림을 그 왼쪽에 놓습니다. 유럽·중국에서 흔히 쓰는 배치입니다.', run: () => go('first') },
    { label: '켜 둔 단면의 단면도', title: '켜 둔 단면을 정면으로 본 그림입니다. 자른 윤곽은 도면층 SECTION에, 그 뒤에 보이는 선은 VISIBLE에 담고 숨은 선은 담지 않습니다.', sep: true, disabled: !sliced, run: () => go('section') },
  ];
}

/** 판금 전개도를 여는 앱(588차) */
type FlatApp = FlatHost & { readonly doc: StepDoc | null; fail(msg: string, retry: () => unknown): (e: unknown) => undefined };
/** 588차: 판금 전개도 대화 상자(flatview.ts)를 받아 연다 — 고른 부품만, 고른 것이 없으면 보이는 부품에서 찾는다 */
export async function showFlat(app: FlatApp): Promise<void> {
  const d = app.doc;
  const m = await import('./flatview').catch(app.fail('전개도 기능을 받지 못했습니다.', () => void (app.doc === d && showFlat(app))));
  if (m && d && app.doc === d) m.openFlat(app, d);
}
/** 내보내기 메뉴의 항목(긴 말풍선 글을 첫 화면 JS에 두지 않는다) */
export const flatItem = (app: FlatApp): MenuItem => ({ label: '판금 전개도…', title: '판금 부품을 펼친 모양과 굽힘선을 DXF나 PDF로 저장합니다. 고른 부품이 있으면 그것만 펼칩니다.', run: () => void showFlat(app) });

/** 고른 부품의 STEP 저장을 여는 앱(589차) */
type SaveApp = StepHost & Pick<FlatApp, 'fail'>;
/** 589차: 고른 부품을 STEP으로 저장하는 대화 상자(stepsave.ts)를 받아 연다 */
export async function showStepSave(app: SaveApp): Promise<void> {
  const d = app.doc;
  const m = await import('./stepsave').catch(app.fail('저장 기능을 받지 못했습니다.', () => void (app.doc === d && showStepSave(app))));
  if (m && d && app.doc === d) m.openStepSave(app, d);
}
/** 625차: 부품을 빼고 정보를 지운 STEP의 대화 상자(scrubview.ts)를 받아 연다 */
export async function showScrub(app: SaveApp & ScrubHost): Promise<void> {
  const d = app.doc;
  const m = await import('./scrubview').catch(app.fail('정보를 지우는 기능을 받지 못했습니다.', () => void (app.doc === d && showScrub(app))));
  if (m && d && app.doc === d) m.openScrub(app, d);
}
export const stepItems = (app: SaveApp & ScrubHost, on: boolean): MenuItem[] => [
  { label: 'STEP — 고른 것…', title: '고른 부품이나 하위 조립만 담은 STEP 파일을 만듭니다. 원본의 형상을 그대로 옮겨 다른 CAD에서도 곡면으로 열립니다.', disabled: !on, run: () => void showStepSave(app) },
  { label: 'STEP — 정보를 지워서…', title: '보내기 전에 숨기거나 고른 부품을 빼고, 부품 이름과 만든 사람, 속성, PMI를 지운 STEP 파일을 만듭니다. 남은 글자를 모두 보인 뒤 저장합니다.', disabled: !app.doc?.products.length, run: () => void showScrub(app) },
];

/** 부품 도면 한 벌을 여는 앱(590차) */
type SetApp = SetHost & Pick<FlatApp, 'fail'>;
/** 590차: 부품마다 도면 한 쪽씩 저장하는 대화 상자(drawset.ts)를 받아 연다 */
export async function showSet(app: SetApp): Promise<void> {
  const d = app.doc;
  const m = await import('./drawset').catch(app.fail('부품 도면 기능을 받지 못했습니다.', () => void (app.doc === d && showSet(app))));
  if (m && d && app.doc === d) await m.openSet(app, d);
}
export const drawingsItem = (app: SetApp): MenuItem => ({ label: '부품 도면 한 벌…', title: '부품표의 종류마다 도면을 한 쪽씩 그려 PDF 하나로 저장합니다. 첫 쪽은 부품표이고, 판금이면 전개도도 넣습니다. 부품마다 DXF로 저장할 수도 있습니다.', disabled: !app.doc?.products.length, run: () => void showSet(app) });

/** 가공 견적을 여는 앱(592차) */
type QuoteApp = QuoteHost & Pick<FlatApp, 'fail'>;
/** 592차: 부품마다의 소재 · 가공의 수와 금액을 보이는 대화 상자(quoteview.ts)를 받아 연다 */
export async function showQuote(app: QuoteApp): Promise<void> {
  const d = app.doc;
  const m = await import('./quoteview').catch(app.fail('가공 견적 기능을 받지 못했습니다.', () => void (app.doc === d && showQuote(app))));
  if (m && d && app.doc === d) await m.openQuote(app, d);
}
export const quoteItem = (app: QuoteApp): MenuItem => ({ label: '가공 견적 표…', title: '부품마다 소재의 꼴과 크기, 무게, 구멍과 굽힘의 수, 자르는 길이를 세고, 넣은 값으로 금액을 냅니다. CSV나 PDF로 저장합니다.', disabled: !app.doc?.products.length, run: () => void showQuote(app) });

/** 원판에 앉히기를 여는 앱(606차) */
type NestApp = NestHost & Pick<FlatApp, 'fail'>;
/** 606차: 판과 판금을 원판에 앉히는 대화 상자(nestview.ts)를 받아 연다 */
export async function showNest(app: NestApp): Promise<void> {
  const d = app.doc;
  const m = await import('./nestview').catch(app.fail('원판에 앉히는 기능을 받지 못했습니다.', () => void (app.doc === d && showNest(app))));
  if (m && d && app.doc === d) m.openNest(app, d);
}
export const nestItem = (app: NestApp): MenuItem => ({ label: '원판에 앉히기…', title: '판과 판금을 두께와 재질마다 모아 원판에 앉히고, 드는 장수와 쓴 몫을 셉니다. 원판마다의 배치를 DXF나 PDF로 저장합니다. 고른 부품이 있으면 그것만 앉힙니다.', run: () => void showNest(app) });

/** 접는 차례를 여는 앱(607차) */
type FoldApp = FoldHost & Pick<FlatApp, 'fail'>;
/** 607차: 판금을 절곡기에서 접는 차례를 찾는 대화 상자(foldview.ts)를 받아 연다 */
export async function showFold(app: FoldApp): Promise<void> {
  const d = app.doc;
  const m = await import('./foldview').catch(app.fail('접는 차례 기능을 받지 못했습니다.', () => void (app.doc === d && showFold(app))));
  if (m && d && app.doc === d) m.openFold(app, d);
}
export const foldItem = (app: FoldApp): MenuItem => ({ label: '접는 차례…', title: '판금을 절곡기에서 어떤 차례로 접어야 이미 접은 날개가 펀치나 다이에 닿지 않는지 찾고, 차례마다의 옆모습과 백게이지의 거리를 보입니다. 고른 부품이 있으면 그것만 봅니다.', run: () => void showFold(app) });

/** 드릴 프로그램을 여는 앱(608차) */
type DrillApp = DrillHost & Pick<FlatApp, 'fail'>;
/** 608차: 구멍에서 드릴 프로그램을 짓는 대화 상자(drillview.ts)를 받아 연다 */
export async function showDrill(app: DrillApp): Promise<void> {
  const d = app.doc;
  const m = await import('./drillview').catch(app.fail('드릴 프로그램 기능을 받지 못했습니다.', () => void (app.doc === d && showDrill(app))));
  if (m && d && app.doc === d) m.openDrill(app, d);
}
export const drillItem = (app: DrillApp): MenuItem => ({ label: '드릴 프로그램…', title: '부품의 구멍을 한쪽에서 뚫는 머시닝센터 프로그램(Fanuc)을 짓습니다. 지은 글을 도로 읽어 모형의 구멍과 같을 때만 저장합니다. 고른 부품이 있으면 그것만 봅니다.', run: () => void showDrill(app) });
