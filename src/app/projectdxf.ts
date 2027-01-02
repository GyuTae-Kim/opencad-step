/**
 * 투영도(project.ts) → DXF 글(562차 — 순수, DOM 없음. 투영도 워커 조각): 한 방향, 또는 앞 · 위 · 오른쪽 셋을 자리를 맞춰 한 장에 놓는다. 563차: 단면 평면을 정면으로 본 단면도(자른 윤곽 SECTION + 뒤에 보이는 선)
 * 도면층은 보이는 선 VISIBLE, 보이는 접선 모서리 TANGENT, 숨은 선 HIDDEN(선종류 HIDDEN). 굵은 선과 가는 선의 굵기는 0.5 · 0.25 mm
 * 563차: 고르면 중심선(centers.ts — CENTER)과 그림마다 가로 · 세로 전체 치수(dims.ts — DIMENSIONS)를 더한다. 고르지 않으면 글이 562차와 바이트까지 같다
 * 564차: 고르면 정면으로 보이는 구멍의 꼬리표와 구멍 표(holesheet.ts — HOLE_TABLE)를 더한다. 고르지 않거나 그런 구멍이 없으면 글이 563차와 바이트까지 같다
 * 572차: 고른 간격으로 늘어선 구멍 · 핀은 중심선 하나로 잇는다(lattice.ts). 줄도 격자도 없으면 글이 571차와 바이트까지 같다
 * 571차: 중심선에 볼트 구멍의 피치원(pitch.ts)을 더한다. 피치원이 없으면 글이 570차와 바이트까지 같다
 * 574차: 한 장에 단면도를 여럿 넣는다(cuts — 화면에서 고른 단면의 목록). 그림마다의 단면도에 빗금(hatch.ts — HATCH)을, 그 평면이 선으로 보이는 그림에 자르는 선과 보는 방향(cutsheet.ts — CUTTING_PLANE)을
 *        더한다. 가림 셈은 보는 방향과 자르는 깊이마다 답이 달라 나눠 쓸 수 없으므로 일의 양은 (그림 + 단면)의 수 × 부품이다. 부품마다의 이음(project.ts shapeOf) · 구멍 · 축은 형상마다 한 번만 셈해 모든 그림이
 *        나눠 쓴다. 목록이 없으면 글이 573차와 바이트까지 같다
 * 576차: 피치원마다 지름 치수 하나를 다 놓은 뒤에 더한다(pitchdims.ts). 이미 놓은 것은 옮기지 않으므로 피치원이 없으면 글이 575차와 바이트까지 같다
 * 578차: 단면 하나를 반단면으로(cuthalf.ts) — 자르지 않은 온 그림과 온단면도를 따로 셈해 반씩 잇는다. 대칭이 아니면 온단면으로 넣고 그 이름을 돌려준다. 반단면이 없으면 글이 577차와 바이트까지 같다
 * 575차: 단면 하나가 나란한 평면 여럿을 직각으로 이은 것일 수 있다(cutbend.ts). 평면마다 단면도를 따로 셈해 제 구간만 잇는다. 꺾은 단면이 없으면 글이 574차와 바이트까지 같다
 * 579차: 고르면 부품 종류마다 번호 하나와 지시선(partspot.ts · partsheet.ts — PARTS_LIST), 부품표를 더한다. 번호는 치수와 자르는 선 다음, 구멍의 꼬리표보다 먼저 놓는다(꼬리표는 구멍 곁에서 자리를 바꿀 수 있지만 번호의
 *        지시선은 그림을 가로지른다). 고르지 않거나 그린 부품이 하나뿐이면 글이 578차와 바이트까지 같다
 * 580차: 분해 보기로 떨어뜨린 자리 그대로 그린다(apart). 부품의 행렬에 옮긴 거리가 이미 들어 있어 가림 · 번호의 셈은 그대로이고, 부품마다 제자리까지 따라간 선(trails.ts — EXPLODE_LINES)을 더한다.
 *        조립한 치수가 아니므로 전체 치수 · 중심선 · 구멍 표 · 단면은 넣지 않는다(projectrun.ts가 뺀다). 고르지 않으면 글이 579차와 바이트까지 같다
 * 584차: 조립 차례(order — steppdf.ts)는 단계마다 이 셈을 한 번씩 부른다. 앞 단계까지 놓은 부품의 선(still)은 가는 선의 층에 담고, 형상마다의 이음은 쪽끼리 나눠 쓴다. 고르지 않으면 글이 583차와 바이트까지 같다
 * 595차: 앞 판을 함께 받으면(was — 부품 도면 한 벌) 앞 판에만 있는 선(PREVIOUS)과 달라진 데의 구름(REVISION_CLOUD), 번호와 달라진 것의 표(REVISIONS)를 더하고 치수와 구멍 표에 앞 값을 함께 적는다(changes.ts · revised.ts).
 *        받지 않으면 글이 594차와 바이트까지 같다(단면의 이름을 지나던 상세 그림의 원만 고쳤다)
 * 565차: 셈을 셋으로 갈라 PDF(projectpdf.ts)와 나눠 쓴다 — gather(그림 · 구멍 찾기, 용지와 상관없음) → arrange(용지 1 mm가 도면 단위로 얼마인지를 받아 틈 · 중심선 · 치수 · 꼬리표) → finish(표를 더하고 왼쪽 아래를 원점으로)
 */
import type { FaceSurfacePayload } from '../facesurf';
import { reviveFaceSurfaces } from '../facesurf';
import { type Axle, axles, centerLines, Near } from './centers';
import { type Box4, cloudsOf, drawClouds, type WasAsk } from './changes';
import { addChanges, type ChangeRow, changeText, planChanges } from './changewords';
import { brim, divide, type Half, type Halved, halve, type Uneven } from './cuthalf';
import { type Band, bandsOf, type Bend, joinBodies, joinCenters, Keeper, nearOf, reachAlong, rimLines, trimmed } from './cutbend';
import { chain, cutName, type Mark, type Slot, type Spread, spread, type Title } from './cutsheet';
import { type Closeup, closeup, drawnLong, liftTitle, ringName, ringOn, ringSegs, type Source } from './closeup';
import { type Ground, groundOf, keep, measureInner, placeDim, sameSpan, trying, type Want } from './cutdims';
import { type Dim, dimBox, dimText, outside, overall, type Sides, STYLE, wide } from './dims';
import { DIM_LAYER, type DrawLayer, dxfReal, type DrawTags, type DxfUnits, outlineDxf } from './dxf';
import { addTable, findSights, type Found, type HoleAsk, holeSheet, type Plan, planTable, planWidth, type Sheet, type SheetView, wordBox, type Words, WRITING } from './holesheet';
import { type Hatch, hatchOf, moveHatch, type Patterns, pickPatterns } from './hatch';
import type { HoleResult } from './holes';
import { chooseCuts, findInner, type Inner, shaftsOf, showsOn } from './inside';
import { shapeOf } from './holetable';
import { extremes, type P2, type Seg } from './outline';
import { acrossDims, type Board, type Wheel } from './pitchdims';
import type { Letter, SheetAsk, SheetUsed } from './paper';
import { textWide } from './pdf';
import { addParts, type Balloons, type Call, callOf, type Deck, type Need, type PartItem, PARTS, placeParts, planParts } from './partsheet';
import { findSpots, type Spot } from './partspot';
import { type Patterns as Rounds, pinRounds, readHoles } from './pitch';
import { type Drawn, type Fits, type Front, HIDDEN, joined as fused, type LineKind, type Project, type Projection, projector, type Shapes, slide, type ViewFrame } from './project';
import { cutsFor, type Eyed, revise, type Revised } from './revised';
import type { StepWords } from './stepwords';
import { type Apart, type Lane, lanesOf, sparse, strokesOf, trailsOf } from './trails';
import type { OrderEdit } from './assembly';
import type { Bough } from './unmake';
import { boxOf, type CutBody, cutBodies, type CutFrame, type CutLoop, type CutNames, type CutPart, sectionFrame } from './sectioncut';

/** 지금 보는 방향 하나, 앞 · 위 · 오른쪽 셋(제3각법 · 제1각법), 또는 단면 평면에서 본 단면도 */
export type ProjectHow = 'view' | 'third' | 'first' | 'section';
/** 도면에 넣을 단면 하나(574차): 이름과 평면(normal 쪽을 잘라 낸다). bend가 있으면 거기서 직각으로 꺾어 나란한 다음 평면으로 옮긴다(575차). half면 반단면(578차 — 꺾은 단면에는 없다) */
export interface CutAsk {
  name: string;
  normal: readonly number[];
  offset: number;
  bend?: Bend;
  half?: Half;
}
export interface ProjectRequest {
  id: number;
  type: 'project';
  how: ProjectHow;
  /** 중심선과 전체 치수를 넣는다(563차) */
  notes?: boolean;
  /** 구멍 표와 꼬리표를 넣는다(564차) */
  holes?: HoleAsk;
  /** 부품 번호와 부품표를 넣는다(579차 — 번호 차례). inks는 PDF의 기본 글꼴에 없는 글자(이어 쓰는 글이면 줄)마다의 윤곽선, font는 그런 이름을 DXF에 적을 글꼴 파일 */
  items?: { list: PartItem[]; inks?: Record<string, Letter>; font?: string };
  /** 분해 보기로 떨어뜨린 자리(580차 — how는 view). parts의 행렬에는 이미 더해져 있다 */
  apart?: Apart;
  /** 조립 차례를 한 단계씩(584차 — PDF만. how는 view이고 parts는 조립한 자리다). tree의 부품은 parts의 번호, names는 하위 조립의 이름을 표에 적을 꼴로, say는 화면 언어로 옮긴 말(585차 — 없으면 영어) */
  order?: { tree: Bough; names: Record<string, PartItem['name']>; say?: StepWords; edit?: OrderEdit };
  /** how가 view일 때 보는 틀 */
  frame: ViewFrame;
  /** how가 section일 때 단면 평면(normal 쪽을 잘라 낸다) */
  plane?: { normal: readonly number[]; offset: number };
  /** how가 section이 아닐 때 그림들과 한 장에 넣을 단면들(차례대로 — 574차) */
  cuts?: readonly CutAsk[];
  /** 바깥에서 깊이가 보이지 않는 것이 있으면 그 축을 지나는 단면을 스스로 골라 넣고(cuts가 있으면 그 자리로), 깊이 · 두께의 치수와 상세 그림을 더한다(594차 — 부품 도면 한 벌) */
  inside?: boolean;
  units: DxfUnits;
  /** 1 mm가 장면 단위로 얼마인지 */
  mm: number;
  /** 보이는 그물과 면 표 · 모서리 표 번호(없으면 -1) */
  parts: { mesh: CutPart['mesh']; face: number; edge: number }[];
  faces: Record<number, NonNullable<CutPart['faces']>>;
  edges: Record<number, NonNullable<CutPart['edges']>>;
  names: CutNames;
  surfaces: FaceSurfacePayload | null;
  /** 주면 DXF가 아니라 용지와 축척에 맞춘 PDF로(565차 — projectpdf.ts) */
  sheet?: SheetAsk;
  /** 앞 판의 부품과 달라진 것들(595차 — 앞 · 위 · 오른쪽 그림에만) */
  was?: WasAsk;
}
export interface ProjectDone {
  /** 그릴 선이 없으면 null */
  text: string | null;
  size: [number, number];
  /** 보이는 선 · 접선 모서리 · 숨은 선의 수 */
  lines: [number, number, number];
  /** 넣은 중심선 · 치수의 수(넣지 않았으면 없음) */
  notes?: [centers: number, dims: number];
  /** 그은 피치원의 수(없으면 없음 — 571차) */
  circles?: number;
  /** 피치원의 지름 치수의 수와, 놓을 자리가 없어 넣지 않은 피치원의 수(피치원이 없으면 없음 — 576차) */
  across?: [placed: number, lost: number];
  /** 고른 간격으로 늘어선 것들을 이은 중심선의 수(없으면 없음 — 572차) */
  joins?: number;
  /** 구멍 표에 적은 구멍 · 정면으로 보이지 않아 적지 않은 구멍 · 구멍을 셀 수 없는 바디의 수(넣지 않았으면 없음) */
  holes?: [tagged: number, rest: number, unread: number];
  /** 꼬리표가 너무 촘촘해 다시 놓지 않은 도면에서, 다른 구멍을 지나는 지시선의 수(579차) */
  crowded?: number;
  /** 번호를 놓은 부품 종류 · 어느 그림에도 보이지 않아 표에만 적은 종류의 수(넣지 않았으면 없음 — 579차) */
  items?: [placed: number, unseen: number];
  /** 분해도: 그은 따라간 선의 수(한 직선이 하나)와, 종이에서 서로 붙어 솎은 수(580차 — PDF만) */
  trails?: [drawn: number, crowded: number];
  /** 단면도: 잘린 몸체 · 바깥 윤곽 · 구멍 · 닫히지 않은 윤곽의 수와 가장 큰 틈. on은 잘린 몸체들이 요청의 몇 번째인지(화면 쪽이 부품의 수로 바꾼다 — 580차) */
  cut?: { parts: number; on: number[]; outer: number; holes: number; open: number; gap: number };
  /** 한 장에 넣은 단면도(목록이 있을 때만): 넣은 이름, 지나는 부품이 없어 뺀 이름, 자르는 선을 놓을 그림이 없던 이름, 닫히지 않아 빗금을 긋지 않은 자른 자리 · 닫히지 않은 윤곽의 수와 가장 큰 틈. 575차: 꺾은 단면의 이름, 그 가운데 꺾은 자리에 윤곽을 닫은 것, 꺾는 자리가 보이는 부품의 밖이라 뺀 것(있을 때만). 578차: 반단면으로 그린 것과, 양쪽이 같지 않거나(odd) 가운데 선 위에 모서리가 있어(ridge) 온단면으로 넣은 것 */
  cuts?: { on: string[]; off: string[]; loose: string[]; plain: number; open: number; gap: number; bent?: string[]; shut?: string[]; past?: string[]; half?: string[] } & { [k in Uneven]?: string[] };
  /** 스스로 넣은 단면(594차 — inside를 부탁했을 때만): 바깥에서 깊이가 보이지 않는 규격의 수와 그 가운데 단면에 들지 못한 수, 단면마다 지나는 구멍의 꼬리표와 주머니 · 빈 속의 수. 넣은 치수의 수, 놓을 자리가 없던 수, 구멍 표와 맞춰 보지 못해 적지 않은 수. 상세 그림의 이름들과 그 가운데 다음 쪽에 그린 수 */
  inside?: { found: number; rest: number; cuts: { name: string; tags: string[]; pockets: number; voids: number }[]; dims: number; lost: number; missed: number; closeups: string[]; later: number };
  /** 앞 판과 달라진 것(595차): 번호마다 보이는 선에서(show) · 숨은 선에서(faint) · 어느 그림에서도 보이지 않음(null)과, 두른 구름의 수, 앞 값을 적은 치수의 수 */
  revised?: { seen: ('show' | 'faint' | null)[]; clouds: number; dims: number };
  /** PDF: 쓴 용지 · 축척 · 쪽수 */
  sheet?: SheetUsed;
  /** 조립 차례(584차): 단계 · 따로 짓는 묶음의 수, 차례를 알 수 없던 부품(서로 물린 것 · 아무것에도 닿지 않은 것)의 수, 다른 쪽에서 본 쪽과 끼울 것이 끝내 보이지 않은 쪽의 수. 끼울 차례가 없으면 steps가 0 */
  order?: { steps: number; groups: number; hung: number; alone: number; turned: number; unseen: number; hand?: { hits: number; added: number } };
  fair: Fits;
  bent: Fits;
}
/** many: 조립 차례의 쪽이 많다(584차 — 화면 쪽이 물어 'go'로 답하면 이어서 그린다) */
export type ProjectResponse = { id: number; type: 'progress'; done: number; total: number } | { id: number; type: 'many'; steps: number; pages: number } | { id: number; type: 'project'; result: ProjectDone } | { id: number; type: 'error'; message: string };

const LAYERS: readonly DrawLayer[] = [
  { name: 'VISIBLE', color: 7, weight: 50 },
  { name: 'TANGENT', color: 8, weight: 25 },
  { name: 'HIDDEN', color: 8, dashed: true, weight: 25 },
];
/** 단면도의 층: 숨은 선이 없고, 자른 윤곽은 가장 굵게 맨 위에 */
const SECTION = 'SECTION';
const SECTION_LAYERS: readonly DrawLayer[] = [LAYERS[0]!, LAYERS[1]!, { name: SECTION, color: 7, weight: 70 }];
/** 한 장에 단면도를 넣을 때 더하는 층(574차): 빗금과, 자르는 선 · 화살표 · 단면 이름 */
const HATCH = 'HATCH';
const CUTTING = 'CUTTING_PLANE';
const CUT_LAYERS: readonly DrawLayer[] = [SECTION_LAYERS[2]!, { name: HATCH, color: 8, weight: 18 }, { name: CUTTING, color: 7, dashed: 'CENTER', weight: 25 }];
/** 자르는 선 두 끝의 굵기 */
const BOLD = 70;
/** 꺾인 데마다 양쪽으로 굵게 긋는 길이(용지 mm — 575차, 스스로 정한 것) */
const ELBOW = 3;
/** 앞 판과 달라진 부품의 층(595차): 앞 판에만 있는 선은 옅은 파선, 구름, 번호의 세모와 표 */
export const PREVIOUS = 'PREVIOUS';
const CLOUD = 'REVISION_CLOUD';
const REVISIONS = 'REVISIONS';
const WAS_LAYERS: readonly DrawLayer[] = [
  { name: PREVIOUS, color: 9, dashed: true, weight: 18 },
  { name: CLOUD, color: 1, weight: 35 },
  { name: REVISIONS, color: 7, weight: 25 },
];
/** 중심선과 치수를 넣을 때 더하는 층. 중심선은 맨 아래에 그린다 */
const NOTE_LAYERS: readonly DrawLayer[] = [
  { name: 'CENTER', color: 1, dashed: 'CENTER', weight: 25 },
  { name: DIM_LAYER, color: 7, weight: 25 },
];
/** 구멍 표와 꼬리표의 층 */
const TABLE_LAYER: DrawLayer = { name: 'HOLE_TABLE', color: 7, weight: 25 };
/** 분해도의 따라간 선의 층(580차). 번호의 지시선(가는 실선 · 끝의 점)과 헷갈리지 않게 더 가는 일점쇄선이다 */
const TRAIL_LAYER: DrawLayer = { name: 'EXPLODE_LINES', color: 8, dashed: 'CENTER', weight: 18 };
/** 종이에서 이보다(mm) 가까이 나란히 가는 따라간 선은 솎는다(PDF — 스스로 정한 것). DXF에는 확대해 볼 수 있어 모두 담는다 */
const APART = 1;
/** 조립 차례의 쪽에서 앞 단계까지 놓은 부품의 선(584차): 이번에 끼울 것이 굵은 선으로 도드라지게 가장 가늘게 */
const STILL_LAYER: DrawLayer = { name: 'PLACED', color: 8, weight: 18 };
/** 부품 번호와 부품표의 층 */
const PARTS_LAYER: DrawLayer = { name: PARTS, color: 7, weight: 25 };
/** 여는 자리 둘레가 이만큼은 보여야 정면으로 보이는 구멍이다: 다른 구멍 너머로 한 조각만 보이는 것은 뺀다. 기울거나 둥근 면에 난 구멍은 가운데 높이에서 재어 반쯤만 보이는 것으로 나온다 */
const SEEN = 0.25;
const VIEW_NAMES = ['Front', 'Top', 'Right'];
/** 단면에서 잴 것이 종이에서 이보다(mm) 작으면 상세 그림으로 크게 그린다(594차) */
const TINY = 3;
/** 용지(A3 · ANSI A — dxf.ts의 배치 용지)에 맞춰 뽑을 때 중심선이 끝에서 더 나가는 길이(mm) */
const OVER = 3;
/** 상세 그림의 글자와 단면도의 이름 사이(mm — 595차) */
const ASIDE = 2.5;
/** 중심선을 넣지 않을 때(반단면의 가운데 선만 긋는다) */
const NO_CENTERS: ReturnType<typeof centerLines> = { lines: [], arcs: [], circles: 0, wheels: [], discs: [] };
/** 단위 글 */
export const UNIT: Record<DxfUnits, string> = { mm: 'mm', inch: 'in', m: 'm', unknown: '' };
/** 치수 글의 소수 자릿수(0.01 mm 안팎) */
const DECIMALS: Record<DxfUnits, number> = { mm: 2, inch: 3, m: 5, unknown: 3 };
/** 치수를 놓는 쪽(앞 · 위 · 오른쪽 차례): 세 그림의 바깥쪽이라 그림 사이에 놓이지 않는다. 글자가 보조선 사이에 들지 않아 나갈 때도 이웃 그림과 다른 치수를 피한다 */
const SIDES: Record<ProjectHow, readonly Sides[]> = {
  view: [{ h: -1, v: -1, hOut: -1, vOut: 1 }],
  section: [{ h: -1, v: -1, hOut: -1, vOut: 1 }],
  third: [{ h: -1, v: -1, hOut: -1, vOut: 1 }, { h: 1, v: -1, hOut: 1, vOut: 1 }, { h: -1, v: 1, hOut: 1, vOut: 1 }],
  first: [{ h: 1, v: 1, hOut: 1, vOut: -1 }, { h: -1, v: 1, hOut: -1, vOut: -1 }, { h: 1, v: -1, hOut: -1, vOut: -1 }],
};
/** 표준 뷰의 틀(코어 camera.ts VIEW_DIRS와 같은 방향): 앞은 -Y에서, 위는 +Z에서, 오른쪽은 +X에서 */
export const FRONT: ViewFrame = { X: [1, 0, 0], Y: [0, 0, 1], n: [0, -1, 0] };
export const TOP: ViewFrame = { X: [1, 0, 0], Y: [0, 1, 0], n: [0, 0, 1] };
export const RIGHT: ViewFrame = { X: [0, 1, 0], Y: [0, 0, 1], n: [1, 0, 0] };
/** 세 그림 사이의 틈(가장 큰 그림의 이만큼) */
const GAP = 0.15;

/** 앞 base개가 세 그림(또는 하나)일 때 i번째 그림의 치수를 놓는 쪽 */
const sidesOf = (g: Gathered, i: number): Sides => (i < g.base ? SIDES[g.r.how][i]! : SIDES.section[0]!);

export type Job = Omit<ProjectRequest, 'id' | 'type'> & { extra?: readonly CutAsk[] };
export const NOTHING: ProjectDone = { text: null, size: [0, 0], lines: [0, 0, 0], fair: { n: 0, sag: 0 }, bent: { n: 0, sag: 0 } };
/** bend가 있으면 eyes는 평면마다의 것이다(575차). shut은 꺾은 자리에 본디 없던 윤곽을 닫은 데가 있는지, past는 부품 밖이라 뺀 꺾는 자리가 있는지.
 * want는 반단면으로 그려 달라는 것(578차). 그림을 셈한 뒤에 half · halved(그렸으면)나 fault(대칭이 아니면)를 넣는다 */
type Slice = CutFrame & { name: string; bodies: CutBody[]; bend?: Bend; steps?: { way: readonly number[]; turns: Bend['turns'] }; eyes?: Eye[]; seams?: P2[][]; shut?: boolean; past?: boolean; want?: Half; half?: { way: readonly number[]; at: number; side: 1 | -1 }; halved?: Halved; fault?: Uneven };
/** 셈할 그림 하나: 보는 틀과 자른 것(없으면 자르지 않은 그림). 꺾은 단면은 평면마다 하나이고 band는 그 평면이 맡은 구간 */
interface Eye {
  frame: ViewFrame;
  cut: { offset: number; bodies: CutBody[] } | null;
  band?: Band;
  keeper?: Keeper;
}
/** 용지와 상관없는 셈: 방향마다의 그림과 거기 정면으로 보이는 구멍 */
export interface Gathered {
  r: Job;
  parts: CutPart[];
  /** 단면도 하나만 그릴 때(how가 section) */
  cut: Slice | null;
  /** 그림들과 한 장에 넣는 단면도(574차) — frames · views · edges의 base번째부터 같은 차례로 */
  cuts: Slice[];
  base: number;
  /** 목록에 있지만 보이는 부품을 지나지 않는 단면의 이름 */
  off: string[];
  frames: ViewFrame[];
  views: (Pick<Projection, 'list' | 'seen' | 'box' | 'fair' | 'bent'> & { planes?: { depth: number; band: Band; seen: NonNullable<Projection['seen']> }[]; halved?: Halved } | null)[];
  /** 그림마다 단면의 자른 윤곽 */
  edges: CutLoop[][];
  /** 그림마다 전체 치수를 재는 점들(놓는 자리를 찾을 때 — cuts가 있을 때만) */
  ends: P2[][];
  /** 용지 1 mm의 길이마다 놓은 자르는 선(용지를 바꿔 다시 놓을 때) */
  marks: Map<string, readonly Mark[]>;
  /** 부품마다의 빗금 무늬(cuts가 있을 때만) */
  hatch: Patterns;
  /** 부품의 축(centers.ts)과 피치원 · 줄 · 격자(pitch.ts) — 형상마다 한 번만 찾아, 축척을 바꿔 다시 놓을 때도 쓴다 */
  look: (part: CutPart) => { axles: Axle[] } & Rounds;
  /** i는 몇째 그림인지 */
  sheets: (SheetView & { i: number })[];
  holes?: [tagged: number, rest: number, unread: number];
  /** 찾은 구멍을 규격마다 묶은 표(그림에 정면으로 보이지 않는 것까지 — 598차 검사표가 읽는다) */
  table?: Found['table'];
  /** 부품 종류마다 번호가 가리킬 자리(그림에 보이지 않으면 null — 579차). 넣지 않으면 null */
  spots: (Spot | null)[] | null;
  /** 분해도의 따라간 선(첫 그림의 좌표 — 580차) */
  trails: Lane[];
  /** 형상마다의 이음(project.ts shapeOf) — 같은 부품을 다른 방향에서 더 그릴 때 이어 쓴다(590차) */
  shapes: Shapes;
  /** 594차: 단면도마다 거기서 깊이를 보일 것들(cuts의 차례)과, 어느 단면에도 들지 못한 규격의 수. inside를 부탁하지 않았으면 null */
  inner: { shows: Inner[][]; found: number; rest: number } | null;
  /** 595차: 앞 판과 견준 것(앞 판을 받지 않았으면 null)과 번호마다의 글 */
  was: (Revised & { texts: string[] }) | null;
}
/** 조립 차례의 쪽 하나를 셈할 때(584차): 앞 쪽의 답을 이어 쓰는 셈(585차), 곡면의 식, 앞 단계까지 놓은 부품인지, 따라간 선을 찾는 일 */
export interface Lone {
  view: Project;
  surf: ReturnType<typeof reviveFaceSurfaces>;
  still: (part: number) => boolean;
  trails: (parts: readonly CutPart[], open: Front['open']) => [P2, P2][];
}
/** 되살린 곡면. 부품 도면 한 벌은 같은 문서의 것으로 부품마다 그린다(590차) */
const alive = new WeakMap<FaceSurfacePayload, ReturnType<typeof reviveFaceSurfaces>>();
function revived(p: FaceSurfacePayload | null): ReturnType<typeof reviveFaceSurfaces> {
  if (!p) return null;
  if (!alive.has(p)) alive.set(p, reviveFaceSurfaces(p));
  return alive.get(p)!;
}
/** 그릴 것을 찾는다. 단면이 지나는 부품이 없으면 null */
export function gather(r: Job, progress: (done: number, total: number) => void = () => undefined, one?: Lone): Gathered | null {
  const surf = one ? one.surf : revived(r.surfaces);
  const parts = r.parts.map(({ mesh, face, edge }): CutPart => ({ mesh, faces: r.faces[face] ?? null, edges: r.edges[edge] ?? null, ...(surf && face >= 0 ? { surf: (f: number) => surf(face, f) } : {}) }));
  const lone = r.how === 'section';
  const lead = r.holes || r.notes ? 1 : 0;
  // 구멍은 그림보다 먼저 찾는다: 어느 구멍의 자리가 가려졌는지 그림을 그리며 함께 본다. 571차: 표를 넣지 않아도 중심선이 피치원을 따르게 찾는다(형상마다 한 번)
  const holes = new Map<unknown, HoleResult | null>();
  const readAll = (tell: (i: number) => void): void =>
    parts.forEach(({ mesh, faces, edges }, i) => {
      tell(i);
      if (holes.has(mesh.positions)) return;
      const s = shapeOf(mesh, faces, edges, r.names.faces, r.names.edges);
      holes.set(mesh.positions, s && readHoles(s));
    });
  const looks = new Map<unknown, ReturnType<Gathered['look']>>();
  const look: Gathered['look'] = (part) => {
    const key = part.mesh.positions;
    let x = looks.get(key);
    if (!x) {
      const list = axles(part, r.names);
      const h = holes.get(key);
      const pins = pinRounds(h?.holes ?? [], list);
      looks.set(key, (x = { axles: list, rounds: [...(h?.rounds ?? []), ...pins.rounds], arrays: [...(h?.arrays ?? []), ...pins.arrays] }));
    }
    return x;
  };
  // 594차: 속에 있는 것을 보일 단면. 몇 장을 그릴지 정해야 하므로 구멍부터 읽는다
  let inner: Inner[] | null = null;
  let picked: readonly CutAsk[] | undefined;
  if (r.inside && r.holes && !lone) {
    readAll(() => undefined);
    const { table } = findSights(parts, r.holes, (p) => holes.get(p.mesh.positions), [], []);
    const seen = findInner(parts, table, (p) => look(p).axles, r.names);
    // 고른 자리가 이 부품을 지나면 그 자리로(이름은 이 도면의 차례로 다시), 하나도 지나지 않으면 스스로 고른다
    const own = (r.cuts ?? []).filter(({ normal, offset, bend }) => {
      const [from, to] = reachAlong(parts, normal);
      return [offset, ...(bend?.turns ?? []).map((t) => t.offset)].some((v) => v > from + (to - from) * 1e-6 && v < to - (to - from) * 1e-6);
    });
    // 595차: 달라진 것이 어느 그림에도 드러나지 않으면 그것을 지나는 단면(extra)을 뒤에 더한다
    picked = [...(own.length ? own : chooseCuts(seen, parts, shaftsOf(parts, (p) => look(p).axles))), ...(r.extra ?? [])].map((c, i) => ({ ...c, name: cutName(i) }));
    inner = seen.list;
  }
  const asked = (lone ? [{ name: '', ...r.plane! }] : (picked ?? r.cuts ?? [])).map((x: CutAsk): Slice => (x.bend?.turns.length ? bentSlice(parts, x, x.bend, r) : { name: x.name, ...cutBodies(parts, x, r.names, r.mm), ...(x.half ? { want: x.half } : {}) }));
  const cut = lone ? asked[0]! : null;
  if (cut && !cut.bodies.length) return null;
  const cuts = lone ? [] : asked.filter((x) => x.bodies.length);
  const own = cut ? [cut] : r.how === 'view' ? [r.frame] : [FRONT, TOP, RIGHT];
  const base = own.length;
  const frames = [...own, ...cuts];
  /** 그림마다 자른 것(자르지 않은 그림은 null) */
  const slices = [...own.map(() => cut), ...cuts];
  /** 셈할 그림들과, 그림마다 그 가운데 어느 것인지(꺾은 단면은 평면마다 하나, 반단면은 자르지 않은 온 그림과 온단면도) */
  const eyes: Eye[] = [];
  const eyesOf = slices.map((c, i) => (c?.eyes ?? [...(c?.want ? [{ frame: frames[i]!, cut: { offset: Infinity, bodies: [] } }] : []), { frame: frames[i]!, cut: c }]).map((e: Eye) => eyes.push(e) - 1));
  const slots = eyes.length + lead;
  if (lead) readAll((i) => progress(i, slots * parts.length));
  const found = r.holes && findSights(parts, r.holes, (p) => holes.get(p.mesh.positions), eyes.map((e) => e.frame), eyes.map((e) => e.cut?.offset ?? Infinity));
  // 꺾은 단면의 구멍은 가운데가 놓인 구간의 평면에서만 본다
  found?.sights.forEach((list, e) => {
    const { band, frame } = eyes[e]!;
    if (!band) return;
    const along = band.k ? frame.Y : frame.X;
    found.sights[e] = list.filter(({ at }) => {
      const v = at[0] * along[0] + at[1] * along[1] + at[2] * along[2];
      return v >= band.lo && v < band.hi;
    });
  });
  const shapes: Shapes = new Map();
  /** 부품이 하나뿐인 그림에는 번호를 넣지 않는다(조립 차례의 쪽은 끼울 것이 하나여도 넣는다) */
  const items = one || (r.items?.list ?? []).reduce((n, x) => n + x.places.length, 0) > 1 ? r.items!.list : null;
  /** 눈마다 어느 자리에 어느 부품이 보이는지 */
  const fronts: Front[] = [];
  const drawn = eyes.map(({ frame, cut: c, keeper }, i) =>
    (one?.view ?? projector(frame, r.names, r.mm, shapes, false))(parts, (done, total) => progress((i + lead) * total + done, slots * total), c ? { depth: c.offset, bodies: c.bodies, ...(keeper ? { keep: keeper.keep.bind(keeper) } : {}) } : undefined, found?.sights[i]!.map((x) => x.ring), items || r.apart ? (front) => void (fronts[i] = front) : undefined, one?.still),
  );
  slices.forEach((c, i) => {
    if (!c?.want) return;
    const [whole, behind] = eyesOf[i] as [number, number];
    const got = halve(drawn[whole]!, drawn[behind]!, c.bodies, c.want, r.mm);
    if (typeof got === 'string') {
      c.fault = got;
      eyesOf[i] = [behind];
      return;
    }
    Object.assign(c, { bodies: got.bodies, halved: got, half: { way: c.want.k ? c.Y : c.X, at: got.at, side: c.want.side } } satisfies Partial<Slice>);
    // 작은 쪽부터(cutbend.ts joinCenters가 받는 차례)
    if (!got.cut) eyesOf[i] = [behind, whole];
  });
  const edges = slices.map((c) => c?.halved?.edges ?? c?.bodies.flatMap((x) => x.loops) ?? []);
  const views = slices.map((c, i): Gathered['views'][number] => {
    const got = eyesOf[i]!.map((e) => drawn[e]!);
    const [v] = got;
    // 분해도에는 숨은 선을 넣지 않는다(580차): 떨어뜨려 보이게 한 그림이라 필요가 없고, 따라간 선의 무늬와 헷갈린다. 조립 차례의 다 끼운 그림도 같다(584차)
    if (!c && v && (r.apart || r.order)) {
      const list = v.list.filter((x) => x.kind !== HIDDEN);
      return { ...v, list, fair: remain([v.fair], list, FAIR), bent: remain([v.bent], list, BENT) };
    }
    if (!c) return v!;
    if (c.halved) {
      const { list, box, bands } = c.halved;
      const fits = (which: 'fair' | 'bent', is: (s: Seg) => boolean): Fits => remain(got.map((x) => x?.[which] ?? NOTHING.fair), list, is);
      return {
        list,
        box,
        planes: bands.map((band, k) => ({ depth: eyes[eyesOf[i]![k]!]!.cut!.offset, band, seen: got[k]?.seen ?? (() => false) })),
        halved: c.halved,
        fair: joined([...c.bodies.map((x) => x.fair), fits('fair', FAIR)]),
        bent: joined([...c.bodies.map((x) => x.bent), fits('bent', BENT)]),
      };
    }
    const list = c.eyes ? bentLines(c, got) : (v?.list ?? []);
    const b = boxOf([...edges[i]!.flatMap((x) => x.segs), ...list.map((x) => x.seg)]);
    return {
      list,
      ...(c.eyes ? { planes: c.eyes.map((e, k) => ({ depth: e.cut!.offset, band: e.band!, seen: got[k]?.seen ?? (() => false) })) } : { seen: v?.seen }),
      box: b,
      fair: joined([...c.bodies.map((x) => x.fair), ...got.flatMap((x) => (x ? [x.fair] : []))]),
      bent: joined([...c.bodies.map((x) => x.bent), ...got.flatMap((x) => (x ? [x.bent] : []))]),
    };
  });
  const names = r.how === 'view' ? ['View'] : VIEW_NAMES;
  const sheets = (found ? eyesOf : []).flatMap((mine, i): Gathered['sheets'] => {
    const v = views[i];
    const { X, Y } = frames[i]!;
    const circles = slices[i] ? circlesOf(edges[i]!.flatMap((x) => x.segs)) : null;
    const { halved } = slices[i] ?? {};
    /** 반단면: 가운데 선 위의 구멍은 두 쪽에 모두 보이므로 한 번만 적는다 */
    const told = new Set<string>();
    const spots = mine.flatMap((e, side) =>
      found!.sights[e]!.flatMap(({ tag, row, at: p, r: rad, met }, k) => {
        if (!v || (!met && !((drawn[e]?.bare?.[k] ?? 0) >= SEEN))) return [];
        const at = [X, Y].map((d) => p[0] * d[0] + p[1] * d[1] + p[2] * d[2]) as P2;
        if (halved) {
          const off = (at[halved.bands[0].k] - halved.at) * (side ? 1 : -1);
          if (off < -1e-4 * row.hole.d || told.has(tag)) return [];
          told.add(tag);
        }
        return [{ tag, row, at, r: met ? circles!(at, rad) : rad }];
      }),
    );
    const name = i < base ? names[i]! : `Section ${cuts[i - base]!.name}-${cuts[i - base]!.name}`;
    return spots.length ? [{ name: frames.length > 1 ? name : '', box: v!.box, spots, i }] : [];
  });
  // 구멍 하나가 위에서 본 그림과 단면도에 함께 보이면 한 번만 센다
  const tagged = new Set(sheets.flatMap((x) => x.spots.map((q) => q.tag))).size;
  const ends = cuts.length || r.was ? views.map((v, i) => endsOf(v, [...(v?.list ?? []).map((x) => x.seg), ...edges[i]!.flatMap((x) => x.segs)])) : [];
  const trails = r.apart && fronts[0] && views[0] ? lanesOf(one ? one.trails(parts, fronts[0].open) : trailsOf(parts, r.apart, r.names).flatMap((t) => fronts[0]!.open(t.from, t.to)), Math.hypot(views[0].box[2] - views[0].box[0], views[0].box[3] - views[0].box[1]) * 5e-4) : [];
  const spots = items && findSpots(views.map((v, i) => v && { box: v.box, lines: [...(i ? [] : trails.flatMap(strokesOf).map(([a, b]): Seg => ({ kind: 'line', a, b }))), ...v.list.filter((x) => x.kind !== HIDDEN).map((x) => x.seg), ...edges[i]!.flatMap((x) => x.segs)], eyes: eyesOf[i]!.flatMap((e, k) => (fronts[e] ? [{ front: fronts[e], ...(v.planes ? { band: v.planes[k]!.band } : {}) }] : [])) }), base, items.map((x) => x.places), parts.length, !!one);
  const hatch: Patterns = cuts.length ? pickPatterns(cuts.map((c) => c.bodies), (i) => parts[i]!.mesh.positions) : new Map();
  // 한 규격은 먼저 나온 단면에서만 잰다
  const told = new Set<number>();
  const shows = inner && cuts.map((c) => showsOn(inner!.filter((x) => !told.has(x.kind)), { normal: c.n, offset: c.offset, ...(c.steps ? { bend: { k: c.bend!.k, turns: c.steps.turns } } : {}) }, parts).filter((x) => told.add(x.kind)));
  const was = r.was && !lone ? revise(r.was, revived(r.was.surfaces), parts, frames.map((frame, i): Eyed => { const c = slices[i]; return { frame, list: views[i]?.list ?? [], edges: edges[i]!.flatMap((x) => x.segs), box: views[i]?.box ?? [0, 0, 0, 0], ...(c ? { cut: { offset: c.offset, ...(c.bend ? { bend: { k: c.bend.k, turns: c.steps!.turns } } : {}), ...(c.want ? { half: true } : {}) } } : {}) }; }), base, found || null, r.mm) : null;
  if (was && r.inside && !r.extra) {
    const extra = cutsFor(was, r.was!, revived(r.was!.surfaces), parts, r.names, r.mm);
    if (extra.length) return gather({ ...r, extra: extra.map((c) => ({ ...c, name: '' })) }, progress, one);
  }
  // 앞 판에 있다가 빠진 구멍만 보이는 그림도 표에 적는다
  for (const { view } of was?.gone ?? []) if (!sheets.some((x) => x.i === view)) sheets.push({ name: frames.length > 1 ? names[view]! : '', box: views[view]!.box, spots: [], i: view });
  sheets.sort((a, b) => a.i - b.i);
  if (was) for (const x of sheets) {
    const [ox, oy] = was.origin[x.i] ?? [x.box[0]!, x.box[1]!];
    const { X, Y } = frames[x.i]!;
    x.spots = x.spots.map((q) => {
      const a = was.of.get(q.tag);
      const p = a?.seat.at[0];
      return { ...q, old: a && p ? { row: a.row, at: [p[0] * X[0] + p[1] * X[1] + p[2] * X[2] - ox, p[0] * Y[0] + p[1] * Y[1] + p[2] * Y[2] - oy] as P2 } : null };
    });
    const gone = was.gone.flatMap((g) => (g.view === x.i ? [{ row: g.hole.row, at: [g.at[0] - ox, g.at[1] - oy] as P2 }] : []));
    if (gone.length) x.gone = gone;
  }
  return { r, parts, cut, cuts, base, was: was && { ...was, texts: r.was!.lines.map((l) => changeText(l, r.mm, r.holes?.places ?? DECIMALS[r.units], r.holes?.decimals ?? 2)) }, inner: inner && { shows: shows!, found: new Set(inner.map((x) => x.kind)).size, rest: new Set(inner.map((x) => x.kind)).size - told.size }, off: lone ? [] : asked.filter((x) => !x.bodies.length).map((x) => x.name), frames, views, edges, ends, marks: new Map(), hatch, look, sheets, spots, trails, shapes, ...(found ? { holes: [tagged, found.table.total - tagged, found.table.unread], table: found.table } : {}) };
}
/** 꺾은 단면(575차): 평면마다 자른 것을 제 구간만 남겨 잇는다. 보이는 부품의 밖에서 꺾는 자리는 뺀다 */
function bentSlice(parts: readonly CutPart[], x: CutAsk, { k, turns: want }: Bend, { names, mm }: Pick<Job, 'names' | 'mm'>): Slice {
  const frame = sectionFrame(x.normal);
  const l = Math.hypot(...x.normal);
  const way = k ? frame.Y : frame.X;
  const reach = reachAlong(parts, way);
  const near = nearOf(reach[1] - reach[0], mm);
  const { offset, turns } = trimmed(x.offset, want, reach, near);
  const past = want.length > turns.length && want.some((t) => t.at <= reach[0] + near || t.at >= reach[1] - near) ? { past: true } : {};
  const planes = [offset, ...turns.map((t) => t.offset)].map((v) => cutBodies(parts, { normal: x.normal, offset: v }, names, mm));
  if (!turns.length) return { name: x.name, ...planes[0]!, ...past };
  const bend = { k, turns };
  const bands = bandsOf(bend);
  const { bodies, seams, shut } = joinBodies(planes.map((p) => p.bodies), bands, near, mm);
  const eyes = planes.map((p, i): Eye => ({ frame, cut: p, band: bands[i]!, keeper: new Keeper(bands[i]!, near) }));
  return { name: x.name, ...frame, offset: offset / l, bodies, bend, steps: { way, turns: turns.map((t) => ({ at: t.at, offset: t.offset / l })) }, eyes, seams, ...(shut ? { shut } : {}), ...past };
}
/** 꺾은 단면의 뒤에 보이는 선: 평면마다의 것에, 꺾은 자리에 꼭 놓여 양쪽에서 모두 보이는 선을 더하고 한 직선 · 한 원이면 잇는다 */
function bentLines({ bend, eyes, seams }: Slice, got: readonly (Projection | null)[]): Drawn[] {
  const reach = eyes!.flatMap((e) => e.cut!.bodies.flatMap((b) => b.loops.flatMap((l) => l.segs)));
  const box = boxOf(reach);
  const near = Math.hypot(box[2] - box[0], box[3] - box[1]) * 1e-6 || 1e-6;
  const rims = bend!.turns.flatMap((t, j) => rimLines(eyes![j]!.keeper!.rims.hi, eyes![j + 1]!.keeper!.rims.lo, bend!.k, t.at, seams![j]!, near));
  return fused([...got.flatMap((v) => v?.list ?? []), ...rims], near);
}
/** 전체 치수를 재는 점들 */
function endsOf(v: Gathered['views'][number] | undefined, segs: readonly Seg[]): P2[] {
  const own = segs.flatMap(extremes);
  return v?.halved ? brim(own, v.box, v.halved.bands[0].k, v.halved.at) : own;
}
const joined = (list: readonly Fits[]): Fits => ({ n: list.reduce((n, f) => n + f.n, 0), sag: list.reduce((m, f) => Math.max(m, f.sag), 0) });

/** 맞춘 곡선으로 적은 토막인지 */
const FAIR = (s: Seg): boolean => s.kind === 'spline' && s.degree === 3;
const BENT = (s: Seg): boolean => s.kind === 'poly';
/** 남은 토막 가운데 맞춘 곡선의 수(버린 토막의 것은 세지 않는다) */
const remain = (fits: readonly Fits[], list: readonly Drawn[], is: (s: Seg) => boolean): Fits => {
  const { n, sag } = joined(fits);
  const left = Math.min(n, list.filter((x) => is(x.seg)).length);
  return { n: left, sag: left ? sag : 0 };
};

/** 자리를 맞춰 놓은 도면. finish 앞에는 도면 좌표 그대로, 뒤에는 왼쪽 아래가 원점 */
export interface Arranged {
  g: Gathered;
  /** 그림마다 옮길 거리 */
  at: P2[];
  /** 용지 1 mm가 도면 단위로 얼마인지와, 그것을 셈한 도면 배율(DIMSCALE — DXF) */
  paper: number;
  scale: number;
  dims: Dim[];
  dec: number;
  /** 정면으로 보이는 피치원들과 그림마다의 둥근 것들, 그 지름 치수와 놓지 못한 수(settle이 넣는다 — 576차) */
  wheels: Wheel[];
  discs: Board['views'][number]['discs'][];
  across: Dim[];
  lost: number;
  /** 단면의 치수와 상세 그림(settle이 넣는다 — 594차): 놓은 것은 across · loops · names에 함께 들고, 여기에는 그 수와 이름, 그림 곁에 자리가 없던 상세 그림(PDF는 다음 쪽에) */
  close: { dims: number; lost: number; missed: number; names: string[]; later: Closeup[] };
  /** 중심선 — finish가 그림의 선과 표의 줄을 뒤에 더한다. beat는 피치원이나 늘어선 구멍들의 첫 구멍까지의 거리와 구멍 사이의 거리(선을 따라) */
  loops: { segs: Drawn['seg'][]; hole: false; layer: string; open?: true; whole?: true; beat?: P2; bold?: number }[];
  centers: number;
  /** 그은 피치원의 수 */
  circles: number;
  /** 늘어선 것들을 이은 중심선의 수 */
  joins: number;
  /** 꼬리표(finish가 표를 더한다) */
  sheet: Sheet | null;
  /** 구름의 번호(finish가 달라진 것의 표를 더한다 — 595차)와 구름의 수 */
  rev: Sheet | null;
  clouds: number;
  /** 부품 번호(finish가 부품표를 더한다 — 579차) */
  balloons: Balloons | null;
  /** 그은 따라간 선과 솎은 수(580차) */
  trails: [drawn: number, crowded: number];
  /** 단면도의 빗금 · 자르는 선의 화살촉 · 단면 이름과 제목 · 자르는 선을 놓지 못한 단면(cuts가 있을 때만 든다) */
  hatches: Hatch[];
  tips: [P2, P2, P2][];
  names: Words[];
  /** names 가운데 단면도 위의 글(같은 것 — 상세의 원이 지나면 옮긴다) */
  heads: Title[];
  loose: string[];
  /** 모두를 두르는 상자 */
  lo: P2;
  hi: P2;
  /** 그림들의 크기(치수까지 넣은 도면의 크기가 아니다) */
  size: P2;
}
/** 부품 번호를 놓을 두 쪽: 전체 치수가 없는 쪽(0 왼쪽 · 1 아래 · 2 오른쪽 · 3 위). 위에서 본 그림은 앞에서 본 그림과 마주 보지 않는 쪽부터 */
const sidesFor = (g: Gathered, i: number): Need['sides'] => {
  const { h, v } = sidesOf(g, i);
  const [a, b] = [h < 0 ? 3 : 1, v < 0 ? 2 : 0] as const;
  return i === 1 && g.base > 1 ? [b, a] : [a, b];
};
/** 부품 번호의 크기와 그림마다 비워 둘 둘레(579차). 넣지 않으면 null */
function calls(g: Gathered, paper: number, below?: number): Call | null {
  const { spots, views, r } = g;
  if (!spots || !(paper > 0)) return null;
  const needs = views.map((v, i): Need => ({ n: spots.filter((x) => x?.view === i).length, size: v ? [(v.box[2] - v.box[0]) / paper, (v.box[3] - v.box[1]) / paper] : [0, 0], sides: sidesFor(g, i) }));
  return callOf(needs, r.items!.list.reduce((m, x) => Math.max(m, String(x.no).length), 1), below);
}
/** 단면도까지 놓을 자리(574차 — cutsheet.ts). area는 그림이 쓸 용지의 크기(mm). 축척을 바꾸며 여러 번 묻는다 */
export function spreadOut(g: Gathered, paper: number, area: P2): Spread {
  const { r, views, frames, ends } = g;
  const call = calls(g, paper);
  const slots = views.map((v, i): Slot | null => v && { frame: frames[i]!, box: v.box, ...(r.notes ? { dims: { sides: sidesOf(g, i), ends: ends[i]!, ...(g.was ? { was: g.was.spans[i]!, ...(r.sheet ? { broad: textWide } : {}) } : {}) } } : {}), ...(g.was?.reach[i] ? { more: g.was.reach[i]! } : {}), ...(call ? { pad: call.pads[i]! } : {}) });
  return spread(slots, g.base, g.cuts, r.how as 'view' | 'third' | 'first', paper, area, DECIMALS[r.units], g.marks);
}
/**
 * 그림들을 놓고 중심선 · 치수 · 꼬리표를 더한다. fixed는 용지 1 mm가 도면 단위로 얼마인지(PDF의 축척) — 없으면 DXF의 배치 용지(A3 · ANSI A)에서 구멍 표의 너비 room을 뺀 데 맞춘다.
 * area는 PDF에서 그림이 쓸 용지의 크기(mm — 단면도를 여럿 놓을 때만 쓴다)
 */
export function arrange(g: Gathered, fixed?: number, room = 0, area?: P2): Arranged {
  const { r, parts, cuts, base, frames, views, edges, sheets } = g;
  const [front, top, right] = views;
  const width = (v: (typeof views)[number] | undefined, k: 0 | 1): number => (v ? v.box[k + 2]! - v.box[k]! : 0);
  let gap = GAP * Math.max(...views.flatMap((v) => [width(v, 0), width(v, 1)]));
  // 위에서 본 그림은 앞에서 본 그림과 X를, 오른쪽에서 본 그림은 Z를 맞춘다(제3각법은 본 쪽에, 제1각법은 맞은편에)
  const third = r.how === 'third';
  const place = (): P2[] => [
    [0, 0],
    [0, front && top ? (third ? front.box[3] + gap - top.box[1] : front.box[1] - gap - top.box[3]) : 0],
    [front && right ? (third ? front.box[2] + gap - right.box[0] : front.box[0] - gap - right.box[2]) : 0, 0],
  ];
  const dec = DECIMALS[r.units];
  const inch = r.units === 'inch';
  /** 용지에 맞춰 뽑을 때 치수 글자와 중심선이 읽히는 배율(유효 숫자 둘) */
  const fit = (span: P2): number => Number(Math.max(span[0] / ((inch ? 11 : 420) - room), span[1] / (inch ? 8.5 : 297)).toPrecision(2)) || 1;
  let [scale, centers, circles, joins, paper] = [1, 0, 0, 0, fixed ?? 1];
  let spot: Spread | null = null;
  // 앞 판의 선이 그림 밖으로 나오면 그만큼 띄워야 해서, 앞 판을 받은 도면은 단면이 없어도 같은 길로 놓는다
  if (cuts.length || g.was) {
    const seat: P2 = area ?? (inch ? [(11 - room) * 25, 8.5 * 25] : [420 - room, 297]);
    if (!fixed) {
      // 글과 표시가 차지하는 자리는 배율을 따라 커진다: 그림만 놓은 배율에서 몇 번 넓혀 본다(글이 자리를 다 쓰는 도면에서 끝없이 커지지 않게 반 배까지)
      const bare = fit(spreadOut(g, 0, seat).span);
      scale = bare;
      for (let k = 0; k < 4; k++) {
        const more = Math.min(fit(spreadOut(g, inch ? scale / 25 : scale, seat).span), bare * 1.5);
        if (more <= scale) break;
        scale = more;
      }
      paper = inch ? scale / 25 : scale;
    }
    spot = spreadOut(g, paper, seat);
  }
  let at = spot?.at ?? place();
  const ends = (): [P2, P2] => [
    [0, 1].map((k) => Math.min(...views.map((v, i) => (v ? v.box[k]! + at[i]![k]! : Infinity)))) as P2,
    [0, 1].map((k) => Math.max(...views.map((v, i) => (v ? v.box[k + 2]! + at[i]![k]! : -Infinity)))) as P2,
  ];
  let [lo, hi] = ends();
  const loops: Arranged['loops'] = [];
  const dims: Dim[] = [];
  const wheels: Wheel[] = [];
  const discs: Arranged['discs'] = views.map(() => []);
  const tips: Arranged['tips'] = [];
  const names: Words[] = [...(spot?.titles ?? [])];
  let sheet: Sheet | null = null;
  let balloons: Balloons | null = null;
  let size: P2 = spot?.size ?? [hi[0] - lo[0], hi[1] - lo[1]];
  const lanes = fixed ? sparse(g.trails, APART * paper) : g.trails;
  if ((r.notes || sheets.length || spot || g.spots || lanes.length) && views.some((v) => v)) {
    if (!spot) {
      /** 세 그림 사이에 놓을 번호가 들 만큼 벌린 틈(579차) */
      const widened = (p: number): number => {
        const pads = calls(g, p)?.pads;
        if (!pads || !front) return gap;
        const [a, b] = [sidesFor(g, 0), pads];
        return Math.max(gap, ...[[1, a[0]], [2, a[1]]].map(([i, s]) => (views[i!] ? (b[0]![s!]! + b[i!]![(s! + 2) % 4]! + 2 * OVER) * p : 0)));
      };
      if (!fixed) {
        scale = fit(size);
        paper = inch ? scale / 25 : scale;
        if (g.spots) {
          // 번호가 쓸 둘레는 배율을 따라 커진다(단면도를 여럿 놓을 때처럼 반 배까지 넓혀 본다)
          const bare = scale;
          for (let k = 0; k < 4; k++) {
            const pads = calls(g, paper)!.pads;
            const wide = widened(paper) - gap;
            const more = Math.min(fit([0, 1].map((q) => size[q]! + (views[1 + (1 - q)] ? wide : 0) + Math.max(0, ...pads.map((p) => p[q]! + p[q + 2]!)) * paper) as P2), bare * 1.5);
            if (more <= scale) break;
            scale = more;
            paper = inch ? scale / 25 : scale;
          }
        }
      }
      gap = widened(paper);
      // 앞에서 본 그림이 낮아 세로 치수의 글자가 위(아래)에서 본 그림 쪽으로 나가면 그 글자와 그쪽 화살촉이 들 만큼 벌린다
      if (r.notes && front && top) gap = Math.max(gap, outside(width(front, 1), dec, paper) && (outside(width(front, 1), dec, paper) + 9) * paper);
      at = place();
      [lo, hi] = ends();
      size = [hi[0] - lo[0], hi[1] - lo[1]];
    }
    const layer = NOTE_LAYERS[0]!.name;
    /** 그림마다 치수와 자르는 선의 표시가 차지하는 점들 */
    const around: P2[][] = views.map(() => []);
    /** 그림마다의 중심선(그림의 좌표) */
    const axes: (readonly [P2, P2, ...unknown[]])[][] = views.map(() => []);
    views.forEach((v, i) => {
      if (!v || !(r.notes || v.halved)) return;
      const segs = [...v.list.map((x) => x.seg), ...edges[i]!.flatMap((x) => x.segs)];
      const [dx, dy] = at[i]!;
      const go = (p: P2): P2 => [p[0] + dx, p[1] + dy];
      const cut = g.cut ?? cuts[i - base];
      const lines = (c?: { depth: number; seen: NonNullable<Projection['seen']> }): ReturnType<typeof centerLines> => centerLines(parts, frames[i]!, OVER * paper, segs, v.box, g.look, c);
      const lone = !r.notes ? NO_CENTERS : v.planes ? joinCenters(v.planes.map(lines), v.planes.map((p) => p.band), OVER * paper, 1e-6 * Math.hypot(width(v, 0), width(v, 1))) : lines(cut ? { depth: cut.offset, seen: v.seen ?? (() => false) } : undefined);
      // 반단면: 두 쪽 사이의 중심선은 중심선을 넣지 않는 도면에도 긋는다(없으면 어디까지가 단면인지 알 수 없다)
      const got = v.halved ? { ...lone, lines: divide(lone.lines, { k: v.halved.bands[0].k, box: v.box, at: v.halved.at }, OVER * paper) } : lone;
      for (const { c, r: w, at: first, step, t0, t1 } of got.arcs) loops.push({ segs: [{ kind: 'conic', c: go(c), u: [w, 0], v: [0, w], t0, t1 }], hole: false, layer, beat: [(first - t0) * w, step * w] });
      for (const [a, b, beat] of got.lines) loops.push({ segs: [{ kind: 'line', a: go(a), b: go(b) }], hole: false, layer, ...(beat ? { beat } : {}) });
      axes[i] = got.lines;
      centers += got.lines.length;
      circles += got.circles;
      for (const w of got.wheels) wheels.push({ ...w, view: i, c: go(w.c) });
      discs[i] = got.discs.map((x) => ({ ...x, p: go(x.p) }));
      joins += got.lines.filter((l) => l[2]).length;
      if (!r.notes) return;
      const own = overall(endsOf(v, segs).map(go), v.box.map((w, k) => w + at[i]![k % 2]!), sidesOf(g, i), paper, dec, spot?.away[i], g.was?.spans[i], r.sheet ? textWide : undefined);
      dims.push(...own);
      around[i]!.push(...own.flatMap((d) => dimBox(d, paper)));
    });
    for (const m of spot?.marks ?? []) {
      const [dx, dy] = at[m.view]!;
      const go = (p: P2): P2 => [p[0] + dx, p[1] + dy];
      const path = [m.line[0], ...(m.bends ?? []), m.line[1]];
      const elbows: [P2, P2][] = [];
      path.slice(1).forEach((q, k) => {
        const p = path[k]!;
        // 꺾인 데는 굵은 귀, 그사이는 가는 선
        const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
        const far = Math.min(ELBOW * paper, l / 2) / (l || 1);
        const [s, e] = [k ? far : 0, k < path.length - 2 ? far : 0];
        const on = (t: number): P2 => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
        const [a, b] = [s ? on(s) : p, e ? on(1 - e) : q];
        if (s) elbows.push([p, a]);
        if (e) elbows.push([b, q]);
        for (const [c, d] of chain([a, b], axes[m.view]!, paper)) loops.push({ segs: [{ kind: 'line', a: go(c), b: go(d) }], hole: false, layer: CUTTING });
      });
      for (const [a, b] of [...m.strokes, ...elbows]) loops.push({ segs: [{ kind: 'line', a: go(a), b: go(b) }], hole: false, layer: CUTTING, bold: BOLD });
      tips.push(...m.tips.map((t) => t.map(go) as [P2, P2, P2]));
      names.push(...m.words.map((w) => ({ ...w, at: go(w.at) })));
      around[m.view]!.push(...[...m.strokes.flat(), ...m.tips.flat()].map(go), ...m.words.flatMap((w) => wordBox({ ...w, at: go(w.at) })));
    }
    const trails = lanes.flatMap(strokesOf).map(([a, b]): [P2, P2] => [[a[0] + at[0]![0], a[1] + at[0]![1]], [b[0] + at[0]![0], b[1] + at[0]![1]]]);
    for (const [a, b] of trails) loops.push({ segs: [{ kind: 'line', a, b }], hole: false, layer: TRAIL_LAYER.name });
    /** 치수 글과 자르는 선의 이름 · 단면도의 제목 */
    const texts = [...dims.map((d) => dimBox(d, paper).slice(-2).flat()), ...names.map((w) => wordBox(w).flat())];
    const rings = views.map((v, i): Pick<Deck, 'box' | 'ring'> | null => {
      if (!v) return null;
      const box = v.box.map((w, k) => w + at[i]![k % 2]!);
      const over = r.notes || v.halved ? OVER * paper : 0;
      const [a, b]: [P2, P2] = [[box[0]! - over, box[1]! - over], [box[2]! + over, box[3]! + over]];
      grow(a, b, around[i]!);
      return { box, ring: [...a, ...b] };
    });
    const straight = (is: (l: Arranged['loops'][number]) => boolean): [P2, P2][] => loops.flatMap((l) => (l.layer === CUTTING && is(l) ? l.segs.flatMap((s): [P2, P2][] => (s.kind === 'line' ? [[s.a, s.b]] : [])) : []));
    // 헷갈리게 놓인 번호가 남으면 글자를 한 단씩 두 번까지 줄여 본다(비워 둔 둘레는 처음 크기의 것이라 넉넉하다)
    for (let [call, k] = [calls(g, paper), 0]; call && k < 3 && (!balloons || balloons.tangled); k++, call = calls(g, paper, call.h)) {
      const { sides, rows } = call;
      const decks = rings.map((x, i): Deck | null => {
        const list = g.spots!.flatMap((q, n) => (q?.view === i ? [{ no: r.items!.list[n]!.no, at: q.at.map(({ p, clear }) => ({ p: [p[0] + at[i]![0], p[1] + at[i]![1]] as P2, clear })) }] : []));
        return x && { ...x, sides: sides[i]!, rows: rows[i]!, list };
      });
      const next = placeParts(decks, { bars: [...dims.flatMap((d) => [...d.lines.slice(2), ...sharp(d.tips)]), ...sharp(tips), ...straight((l) => !!l.bold)], thin: [...dims.flatMap((d) => d.lines.slice(0, 2)), ...straight((l) => !l.bold), ...trails], words: texts }, call, paper);
      if (!balloons || next.tangled < balloons.tangled) balloons = next;
    }
    grow(lo, hi, [...dims.flatMap((d) => dimBox(d, paper)), ...loops.flatMap((l) => l.segs.flatMap(extremes)), ...tips.flat(), ...names.flatMap(wordBox), ...(balloons ? sheetEnds(balloons) : [])]);
    // 앞 판에만 있는 선(꼬리표와 구름의 번호가 피한다)
    g.was?.ghosts.forEach((l, i) => { for (const s of l) loops.push({ hole: false, layer: PREVIOUS, segs: [slide(s, at[i]![0], at[i]![1])] }); });
    if (sheets.length) {
      const art: Seg[] = loops.flatMap((l) => l.segs);
      views.forEach((v, i) => {
        for (const { seg } of v?.list ?? []) art.push(slide(seg, at[i]![0], at[i]![1]));
      });
      edges.forEach((list, i) => {
        for (const x of list) for (const s of x.segs) art.push(slide(s, at[i]![0], at[i]![1]));
      });
      for (const [a, b] of [...dims.flatMap((d) => [...d.lines, ...sharp(d.tips)]), ...sharp(tips)]) art.push({ kind: 'line', a, b });
      const moved = sheets.filter((x) => x.spots.length).map((x): SheetView => {
        const [dx, dy] = at[x.i]!;
        return { ...x, box: x.box.map((w, k) => w + (k % 2 ? dy : dx)), spots: x.spots.map((q) => ({ ...q, at: [q.at[0] + dx, q.at[1] + dy] })) };
      });
      for (const [a, b] of balloons?.lines ?? []) art.push({ kind: 'line', a, b });
      // 빠진 구멍만 있으면 꼬리표 없이 표만
      sheet = moved.length ? holeSheet({ views: moved }, art, [...texts, ...roundBoxes(balloons)], paper, balloons?.lines) : { words: [], lines: [], dots: [] };
      grow(lo, hi, sheetEnds(sheet));
    }
  }
  let rev: Sheet | null = null;
  let clouds = 0;
  if (g.was) {
    // 달라진 데의 구름과 번호
    const boxes = views.map((v, i) => (v ? v.box.map((w, k) => w + at[i]![k % 2]!) : [Infinity, Infinity, -Infinity, -Infinity]));
    const list = cloudsOf(g.was.marks, (i, b) => b.map((w, k) => w + at[i]![k % 2]!) as Box4, paper);
    const art: Seg[] = [...loops.filter((l) => !l.bold).flatMap((l) => l.segs), ...views.flatMap((v, i) => (v?.list ?? []).map((x) => slide(x.seg, at[i]![0], at[i]![1]))), ...edges.flatMap((l, i) => l.flatMap((x) => x.segs.map((s) => slide(s, at[i]![0], at[i]![1])))), ...originRings(sheet)];
    const bars: [P2, P2][] = [...dims.flatMap((d) => [...d.lines, ...sharp(d.tips)]), ...sharp(tips), ...loops.flatMap((l) => (l.bold ? l.segs.flatMap((s): [P2, P2][] => (s.kind === 'line' ? [[s.a, s.b]] : [])) : [])), ...(sheet?.lines ?? [])];
    const words = [...dims.map((d) => dimBox(d, paper).slice(-2).flat()), ...names.map((w) => wordBox(w).flat()), ...(sheet?.words ?? []).map((w) => wordBox(w).flat())];
    const got = drawClouds(list, art, bars, words, boxes, paper);
    for (const s of got.arcs) loops.push({ segs: [s], hole: false, layer: CLOUD });
    rev = got.sheet;
    clouds = list.length;
    grow(lo, hi, [...loops.flatMap((l) => l.segs.flatMap(extremes)), ...sheetEnds(rev)]);
  }
  return { g, at, paper, scale, dims, dec, wheels, discs, across: [], lost: 0, close: { dims: 0, lost: 0, missed: 0, names: [], later: [] }, loops, centers, circles, joins, sheet, rev, clouds, balloons, trails: [lanes.length, g.trails.length - lanes.length], hatches: [], tips, names, heads: spot?.titles ?? [], loose: spot?.loose ?? [], lo, hi, size };
}
/** 부품 번호의 동그라미와 지시선 끝의 점이 차지하는 상자들 */
/** 구멍 표의 원점(0,0)에 두른 작은 원들. 치수와 달라진 것의 번호(601차)가 비킨다 */
const originRings = (sheet: Sheet | null): Seg[] => (sheet?.dots ?? []).map(({ c, r }): Seg => ({ kind: 'conic', c, u: [r, 0], v: [0, r], t0: 0, t1: 2 * Math.PI }));
const roundBoxes = (x: Balloons | null): number[][] => [...(x?.dots ?? []), ...(x?.pins ?? [])].map(({ c, r }) => [c[0] - r, c[1] - r, c[0] + r, c[1] + r]);
/** 화살촉의 세 변 */
const sharp = (l: readonly [P2, P2, P2][]): [P2, P2][] => l.flatMap(([p, q, w]): [P2, P2][] => [[p, q], [q, w], [w, p]]);
/**
 * 같은 원끼리 모은 것(작은 원부터): 축 방향 · 축의 자리 · 반지름이 같으면 다른 그림에 보여도 하나다. 한 그림에 나뉘어 있으면(꺾은 단면의 평면마다) 그은 구간을 모은다
 */
function sameRounds({ g: { frames }, wheels, at, size }: Arranged): Wheel[][] {
  const out: Wheel[][] = [];
  const table = new Near<{ q: number[]; n: number[]; list: Wheel[] }>(Math.max(size[0], size[1], 1e-9) * 1e-2);
  for (const w of wheels) {
    const { X, Y, n } = frames[w.view]!;
    const [u, v] = [w.c[0] - at[w.view]![0], w.c[1] - at[w.view]![1]];
    const q = [0, 1, 2].map((k) => u * X[k]! + v * Y[k]!);
    const [x, y] = [q[0]! + 0.61 * q[1]! + 0.29 * q[2]! + 0.53 * w.r, 0.37 * q[0]! - 0.43 * q[1]! + 0.83 * q[2]! + 0.47 * w.r];
    const near = 1e-4 * w.r;
    const own = table.find(x, y, (o) => Math.abs(o.list[0]!.r - w.r) <= near && Math.hypot(o.q[0]! - q[0]!, o.q[1]! - q[1]!, o.q[2]! - q[2]!) <= near && Math.abs(o.n[0]! * n[0]! + o.n[1]! * n[1]! + o.n[2]! * n[2]!) > (1 - 1e-9) * Math.hypot(...o.n) * Math.hypot(...n));
    const had = own?.list.find((o) => o.view === w.view);
    if (had) had.on = [...had.on, ...w.on];
    else if (own) own.list.push({ ...w });
    else out.push(table.add(x, y, { q, n: [...n], list: [{ ...w }] }).list);
  }
  return out.sort((a, b) => a[0]!.r - b[0]!.r);
}
/** 상세 그림을 쪽의 어디에 놓을지(없으면 null)와 글의 너비(글자 높이의 배수). DXF면 없다 */
export interface Seat {
  at: (size: P2) => P2 | null;
  wide: (text: string) => number;
  /** 지금까지 놓은 것과 more를 모두 두른 상자가 용지보다 커지지 않는 데까지(626차) */
  slack: (more: readonly (readonly number[])[]) => number[];
}
/**
 * 놓기를 마친 도면을 마무리하는 것(한 번만 부른다): 다른 구멍을 지나는 지시선만 꺾어 다시 놓고(576차), 피치원의 지름 치수를 더하고(576차 — 이미 놓은 것은 옮기지 않는다), 그 뒤에 빗금(글 둘레를 비운다).
 * room은 지름 치수가 벗어나지 않을 상자, tables는 그림들 곁에 놓을 표의 상자들(PDF)
 * 594차: view는 그림의 축척(종이 ÷ 실물 — DXF는 1), seat는 상세 그림의 상자를 놓을 데(왼쪽 아래)를 찾는 일이다. 없으면(DXF) 그림들의 오른쪽에 차례로 놓는다
 */
export function settle(d: Arranged, room: readonly number[], tables: readonly (readonly number[])[] = [], view = 1, seat?: Seat): Arranged {
  const { g, at, paper, dims, dec, wheels, discs, loops, sheet, rev, balloons, tips, names, lo, hi } = d;
  const { cuts, views, edges, base } = g;
  /** 새로 놓는 것이 가로지르지 않을 선(전체 치수 · 자르는 선의 굵은 토막과 화살촉)과, 이미 놓은 글 */
  const bars: [P2, P2][] = [...dims.flatMap((x) => [...x.lines, ...sharp(x.tips)]), ...sharp(tips), ...loops.flatMap((l) => (l.bold ? l.segs.flatMap((s): [P2, P2][] => (s.kind === 'line' ? [[s.a, s.b]] : [])) : [])), ...(balloons?.lines ?? []), ...(rev?.lines ?? [])];
  const fixed = [...dims.map((x) => dimBox(x, paper).slice(-2).flat()), ...tables, ...roundBoxes(balloons), ...(rev?.words ?? []).map((w) => wordBox(w).flat())];
  const words = [...fixed, ...names.map((w) => wordBox(w).flat())];
  sheet?.bend?.(bars, words, [...lo, ...hi]);
  if (wheels.length) {
    const go = (i: number) => (s: Seg): Seg => slide(s, at[i]![0], at[i]![1]);
    const got = acrossDims(sameRounds(d), {
      art: [...loops.flatMap((l) => (l.bold || l.segs[0]!.kind === 'conic' ? [] : l.segs)), ...views.flatMap((v, i) => (v?.list ?? []).map((x) => x.seg).map(go(i))), ...edges.flatMap((l, i) => l.flatMap((x) => x.segs).map(go(i))), ...originRings(sheet)],
      bars: [...bars, ...(sheet?.lines ?? [])],
      words: [...words, ...(sheet?.words ?? []).map((w) => wordBox(w).flat())],
      views: views.map((v, i) => ({ box: v ? v.box.map((w, k) => w + at[i]![k % 2]!) : [Infinity, Infinity, -Infinity, -Infinity], discs: discs[i]! })),
      room,
      edge: [...lo, ...hi],
      paper,
      dec,
    });
    d.across = got.dims;
    d.lost = got.lost;
    grow(lo, hi, got.dims.flatMap((x) => dimBox(x, paper)));
  }
  if (g.inner) insideDims(d, room, bars, fixed, view, seat);
  cuts.forEach((c, k) => {
    const [{ box }, [dx, dy]] = [views[base + k]!, at[base + k]!];
    const own = (sheet?.words ?? []).map((w) => wordBox(w).flat().map((v, i) => v - (i % 2 ? dy : dx))).filter((b) => b[0]! >= box[0] && b[1]! >= box[1] && b[2]! <= box[2] && b[3]! <= box[3]);
    for (const { mid, text, turn, tilt } of d.across) {
      const [x, y, w, h] = [mid[0] - dx, mid[1] - dy, (wide(text) * paper) / 2, (STYLE.text * paper) / 2];
      if (x >= box[0] && y >= box[1] && x <= box[2] && y <= box[3]) own.push([x - w, y - h, x + w, y + h, (turn ?? tilt)!]);
    }
    // 상세의 원에 붙인 글자가 자른 자리에 놓였으면 그 둘레도(595차)
    for (const w of names) {
      const [a, b] = wordBox(w) as [P2, P2];
      if (a[0] - dx >= box[0] && a[1] - dy >= box[1] && b[0] - dx <= box[2] && b[1] - dy <= box[3]) own.push([a[0] - dx, a[1] - dy, b[0] - dx, b[1] - dy]);
    }
    for (const { part, loops: rings } of c.bodies) {
      const x = hatchOf(rings, g.hatch.get(part)!, [box[0], box[1]], paper, own);
      if (x) d.hatches.push(moveHatch(x, dx, dy));
    }
  });
  return d;
}
/** 단면의 치수와 상세 그림(594차 — cutdims.ts · closeup.ts). bars · words는 이미 놓은 것들(names의 글은 빼고) */
function insideDims(d: Arranged, room: readonly number[], bars: readonly [P2, P2][], words: readonly (readonly number[])[], view: number, seat?: Seat): void {
  const { g, at, paper, dec, loops, sheet, names, lo, hi, close } = d;
  const { cuts, views, edges, base } = g;
  const put = (i: number) => (s: Seg): Seg => slide(s, at[i]![0], at[i]![1]);
  const boxes = views.map((v, i) => (v ? v.box.map((w, k) => w + at[i]![k % 2]!) : [Infinity, Infinity, -Infinity, -Infinity]));
  const fresh = (but: readonly Words[] = [], within: readonly number[] = room): Ground =>
    groundOf(
      [...loops.filter((l) => !l.bold).flatMap((l) => l.segs), ...views.flatMap((v, i) => (v?.list ?? []).map((x) => put(i)(x.seg))), ...edges.flatMap((l, i) => l.flatMap((x) => x.segs).map(put(i)))],
      [...bars, ...(sheet?.lines ?? []), ...d.across.flatMap((x) => [...x.lines, ...sharp(x.tips)])],
      [...words, ...names.filter((w) => !but.includes(w)).map((w) => wordBox(w).flat()), ...(sheet?.words ?? []).map((w) => wordBox(w).flat()), ...d.across.map((x) => textBox(x, paper))],
      { room: within, shun: [], paper, dec, ...(seat ? { broad: seat.wide } : {}) },
    );
  type Spot = { k: number; x: Inner; wants: Want[]; tiny: boolean };
  const all = g.inner!.shows.flatMap((list, k) =>
    list.flatMap((x): Spot[] => {
      const box = boxes[base + k]!;
      const { wants: seen, missed } = measureInner(x, cuts[k]!, cuts[k]!.bodies.filter((b) => b.part === x.part).flatMap((b) => b.loops.map((l) => l.segs)), Math.max(box[2]! - box[0]!, box[3]! - box[1]!), cuts[k]!.steps && { k: cuts[k]!.bend!.k, at: cuts[k]!.steps!.turns.map((t) => t.at) });
      close.missed += missed;
      const wants = cuts[k]!.steps ? straight(g, x, cuts[k]!, seen) : seen;
      const olds = wants.length ? g.was?.values(x, cuts[k]!.n) : undefined;
      for (const w of wants) {
        const v = olds?.get(w.key);
        if (v && sameSpan(w, v) && dimText(v.value, dec) !== dimText(w.value, dec)) w.was = v.value;
      }
      return wants.length ? [{ k, x, wants, tiny: Math.min(...wants.map(drawnLong)) < TINY * paper }] : [];
    }),
  );
  /** 그림 곁에 모두 놓아 본다. must면 들어가는 것만이라도 */
  const beside = (g2: Ground, { k, wants }: Spot, must: boolean): Dim[] | null => {
    const i = base + k;
    const [dx, dy] = at[i]!;
    const own = trying({ ...g2, shun: boxes.filter((_, j) => j !== i) });
    const got = wants.map((w) => placeDim({ ...w, a: [w.a[0] + dx, w.a[1] + dy], b: [w.b[0] + dx, w.b[1] + dy] }, own));
    if (!must && got.includes(null)) return null;
    keep(own);
    return got.flatMap((x) => x ?? []);
  };
  /** n번째 글자의 상세 그림. stuck은 옮기지 못한 그 단면도의 이름과 그 밑의 글 */
  const enlarge = ({ k, x, wants }: Spot, n: number, stuck: readonly Words[] = []): Closeup | null => {
    const c = cuts[k]!;
    const view2 = views[base + k]!;
    const flat = (p: readonly number[]): P2 => [p[0]! * c.X[0] + p[1]! * c.X[1] + p[2]! * c.X[2], p[0]! * c.Y[0] + p[1]! * c.Y[1] + p[2]! * c.Y[2]];
    const source: Source = {
      cuts: c.bodies.map((b) => ({ loops: b.loops, pattern: g.hatch.get(b.part) })),
      lines: [...(g.was?.ghosts[base + k] ?? []).map((seg) => ({ seg, layer: PREVIOUS })), ...view2.list.filter((v) => v.kind !== HIDDEN).map((v) => ({ seg: v.seg, layer: LAYERS[v.kind]!.name }))],
      axis: x.half ? null : [flat(x.a), flat(x.b)],
      base: [view2.box[0], view2.box[1]],
    };
    return closeup(wants, source, view2.box, n, view, { section: SECTION, hatch: HATCH, mark: CUTTING, center: g.r.notes ? NOTE_LAYERS[0]!.name : null }, { paper, dec, ...(seat ? { broad: seat.wide } : {}) }, seat?.wide, shy(base + k, stuck));
  };
  /** 단면도 i의 원이 비킬 이웃 그림의 글자(자르는 선의 이름 · 꼬리표)들. 단면도의 제목은 원이 지나면 제목을 옮기고(liftTitle), 옮길 데가 없는 것(stuck)만 비킨다 */
  const shy = (i: number, stuck: readonly Words[]): number[][] => names.flatMap((w) => (d.heads.some((h) => h === w) && !stuck.includes(w) ? [] : [wordBox({ ...w, ...(seat ? { wide: seat.wide(w.text) } : {}) }).flat().map((v, q) => v - at[i]![q % 2]!)]));
  let [col, down, wide] = [hi[0], hi[1], 0];
  /** 단면도에서 상세 그림 하나로 옮길 데를 원으로 두르고 글자를 적는다 */
  const mark = (got: Closeup, i: number, ground: Ground): void => {
    const o: P2 = [got.c[0] + at[i]![0], got.c[1] + at[i]![1]];
    for (const s of ringSegs(o, got.r, [...words, ...(sheet?.words ?? []).map((w) => wordBox(w).flat()), ...d.across.filter((x) => !x.zoom).map((x) => textBox(x, paper)), ...names.map((w) => wordBox({ ...w, ...(seat ? { wide: w.wide ?? seat.wide(w.text) } : {}) }).flat())], paper)) loops.push({ segs: [s], hole: false, layer: CUTTING, bold: 25 });
    ringOn(ground, o, got.r);
    names.push(ringName(o, got.r, got.name, ground, boxes[i]!));
  };
  const seatCloseup = (got: Closeup): void => {
    close.names.push(got.name);
    close.lost += got.lost;
    close.dims += got.dims.length;
    const size: P2 = [got.box[2] - got.box[0], got.box[3] - got.box[1]];
    let spot: P2 | null;
    if (seat) spot = seat.at(size);
    else {
      // DXF: 그림들의 오른쪽에 위에서 아래로, 그림보다 길어지면 다음 단으로
      if (down < hi[1] && down - size[1] < lo[1]) [col, down, wide] = [col + wide + 10 * paper, hi[1], 0];
      spot = [col + 12 * paper, down - size[1]];
      down -= size[1] + 8 * paper;
      wide = Math.max(wide, size[0]);
    }
    if (!spot) {
      close.later.push(got);
      return;
    }
    const [mx, my] = [spot[0] - got.box[0], spot[1] - got.box[1]];
    loops.push(...got.loops.map((l) => ({ ...l, segs: l.segs.map((s) => slide(s, mx, my)) })));
    for (const dim of got.dims) moveDim(dim, mx, my);
    d.across.push(...got.dims);
    names.push(...got.names.map((w): Words => ({ ...w, at: [w.at[0] + mx, w.at[1] + my] })));
    if (seat) grow(lo, hi, [spot, [spot[0] + size[0], spot[1] + size[1]]]);
  };
  // 어느 것이 그림 곁에 들지 않는지 먼저 놓아 보고, 그것들의 원부터 두른 뒤에 나머지를 놓는다: 치수의 글이 원에 걸치지 않게
  const draft = fresh();
  const ground = fresh();
  const rest: Spot[] = [];
  const later: { spot: Spot; got: Closeup }[] = [];
  for (const s of all) {
    if (!s.tiny && beside(draft, s, false)) {
      rest.push(s);
      continue;
    }
    const got = enlarge(s, cuts.length + later.length);
    if (!got) rest.push(s);
    else {
      later.push({ spot: s, got });
      const i = base + s.k;
      ringOn(ground, [got.c[0] + at[i]![0], got.c[1] + at[i]![1]], got.r);
    }
  }
  for (const s of rest) {
    const got = beside(ground, s, true)!;
    d.across.push(...got);
    close.dims += got.length;
    close.lost += s.wants.length - got.length;
  }
  // 상세 그림의 자리는 원을 모두 두른 뒤에: 먼저 놓은 상세가 쪽의 끝에 붙어 있으면, 뒤에 두른 원이 맞은편에서 쪽을 벗어날 수 있다
  // 595차: 원이 단면도의 이름을 지나면 이름을 원 밖으로 먼저 옮기고, 원의 글자는 그 뒤에
  const rings = later.map(({ spot: { k }, got: { c, r } }) => ({ c: [c[0] + at[base + k]![0], c[1] + at[base + k]![1]] as P2, r }));
  let last = ground;
  cuts.forEach((_, k) => {
    const own = d.heads.filter((w) => w.view === base + k);
    const lift = (within?: readonly number[]): ReturnType<typeof liftTitle> => liftTitle(own, rings, boxes, base + k, () => fresh(own, within), seat?.wide);
    let g2 = lift();
    if (g2 === 'stuck' && seat) {
      // 626차: room은 남은 자리의 반씩이다. 한쪽으로 더 나가도 모두가 용지에 들면 그리로 옮기고, 그만큼 맞은편의 자리를 줄인다
      const round = rings.map(({ c, r }) => [c[0] - r, c[1] - r, c[0] + r, c[1] + r]);
      const got = lift(seat.slack(round));
      if (got && got !== 'stuck') g2 = { ...got, room: seat.slack(round).map((v, i) => (i < 2 ? Math.max(v, room[i]!) : Math.min(v, room[i]!))) };
    }
    if (g2 === 'stuck') {
      // 601차: 이름 위가 용지의 끝이라 옮길 데가 없으면, 두른 것이 다 드는 데까지 원을 줄인다
      later.forEach((l, i) => {
        const less = l.spot.k === k ? enlarge(l.spot, cuts.length + i, own) : null;
        if (less && less.lost <= l.got.lost) l.got = less;
      });
    } else if (g2) last = g2;
  });
  // 원의 글자가 단면도의 이름에 이어진 글로 읽히지 않게 이름 둘레를 넓게 비운다
  for (const w of later.length ? d.heads : []) last.field.fill(wordBox({ ...w, ...(seat ? { wide: seat.wide(w.text) } : {}) }).flat().map((v, i) => v / paper + (i < 2 ? -ASIDE : ASIDE)), WRITING);
  for (const { spot, got } of later) mark(got, base + spot.k, last);
  for (const { got } of later) seatCloseup(got);
  // 598차: PDF는 글의 너비를 실제로 적히는 너비로 놓았으니 도면의 크기도 그것으로 잰다. DXF의 어림(더 넓다)으로 재면 용지에 꼭 맞게 놓은 상세 그림의 앞 값이 용지보다 큰 것으로 세어져, 그림 전체가 자리 밖으로 밀렸다
  grow(lo, hi, [...d.across.flatMap((x) => dimBox(x, paper, seat?.wide)), ...loops.flatMap((l) => l.segs.flatMap(extremes)), ...names.flatMap(wordBox)]);
}
/** 꺾은 단면에서 잰 두께(바닥 · 벽) 가운데 꺾는 자리를 건너간 것은, 저쪽 평면의 다른 구멍까지 잰 것일 수 있다: 그 축을 지나는 곧은 평면에서도 같은 값인 것만 남긴다(595차) */
function straight(g: Gathered, x: Inner, c: Slice, wants: readonly Want[]): Want[] {
  const k = c.bend!.k;
  const over = (w: Want): boolean => (w.key === 'floor' || w.key === 'wall') && c.steps!.turns.some((t) => (w.a[k] - t.at) * (w.b[k] - t.at) < 0);
  if (!wants.some(over)) return [...wants];
  const offset = (c.n[0] * (x.a[0] + x.b[0]) + c.n[1] * (x.a[1] + x.b[1]) + c.n[2] * (x.a[2] + x.b[2])) / 2;
  const loops = cutBodies(g.parts, { normal: c.n, offset }, g.r.names, g.r.mm).bodies.filter((b) => b.part === x.part).flatMap((b) => b.loops.map((l) => l.segs));
  const box = boxOf(loops.flat());
  const real = new Map(measureInner(x, c, loops, Math.max(box[2] - box[0], box[3] - box[1])).wants.map((w) => [w.key, w.value]));
  return wants.filter((w) => !over(w) || Math.abs((real.get(w.key) ?? Infinity) - w.value) <= 1e-4 * w.value);
}
/** 치수 글을 두르는 상자(누웠으면 그것까지) */
function textBox(x: Dim, paper: number): number[] {
  const own = dimBox(x, paper).slice(x.lines.length * 2 + x.tips.length * 3);
  return [0, 1, 2, 3].map((i) => own.reduce((m, p) => (i < 2 ? Math.min(m, p[i]!) : Math.max(m, p[i - 2]!)), i < 2 ? Infinity : -Infinity));
}
/** 상자 lo · hi를 점들이 들게 넓힌다 */
function grow(lo: P2, hi: P2, pts: readonly P2[]): void {
  for (const p of pts)
    for (const k of [0, 1] as const) {
      lo[k] = Math.min(lo[k], p[k]);
      hi[k] = Math.max(hi[k], p[k]);
    }
}
const sheetEnds = (x: Sheet): P2[] => [...x.words.flatMap(wordBox), ...x.lines.flat(), ...x.dots.flatMap(({ c, r }): P2[] => [[c[0] - r, c[1] - r], [c[0] + r, c[1] + r]])];

/** 왼쪽 아래를 원점으로 옮기고 그림의 선까지 차례로 담는다(한 번만 부른다). put은 구멍 표를, list는 부품표를, changes는 달라진 것의 표를 도면 안에 더하는 일 */
export function finish(d: Arranged, put?: (sheet: Sheet) => void, list?: (sheet: Balloons) => void, changes?: (sheet: Sheet) => void): { loops: Arranged['loops']; lines: ProjectDone['lines']; whole: P2 } {
  const { g, at, loops, dims, sheet, balloons, rev, lo, hi } = d;
  if (balloons) {
    list?.(balloons);
    grow(lo, hi, sheetEnds(balloons));
  }
  if (sheet) {
    put?.(sheet);
    grow(lo, hi, sheetEnds(sheet));
  }
  if (rev) {
    changes?.(rev);
    grow(lo, hi, sheetEnds(rev));
  }
  for (const x of [sheet, balloons, rev]) for (const w of x?.words ?? []) w.at = [w.at[0] - lo[0], w.at[1] - lo[1]];
  for (const x of balloons?.pins ?? []) x.c = [x.c[0] - lo[0], x.c[1] - lo[1]];
  for (const l of loops) l.segs = l.segs.map((x) => slide(x, -lo[0], -lo[1]));
  d.hatches = d.hatches.map((h) => moveHatch(h, -lo[0], -lo[1]));
  d.tips = d.tips.map((t) => t.map((p): P2 => [p[0] - lo[0], p[1] - lo[1]]) as [P2, P2, P2]);
  d.names = d.names.map((w) => ({ ...w, at: [w.at[0] - lo[0], w.at[1] - lo[1]] }));
  for (const x of [...dims, ...d.across]) moveDim(x, -lo[0], -lo[1]);
  const lines: ProjectDone['lines'] = [0, 0, 0];
  // 숨은 선부터 적는다: 뒤에 적은 것이 위에 그려진다
  for (const kind of [2, 1, 0] satisfies LineKind[])
    g.views.forEach((v, i) => {
      for (const x of v?.list ?? []) {
        if (x.kind !== kind) continue;
        lines[kind]++;
        loops.push({ segs: [slide(x.seg, at[i]![0] - lo[0], at[i]![1] - lo[1])], hole: false, layer: x.still && !kind ? STILL_LAYER.name : LAYERS[kind]!.name });
      }
    });
  g.edges.forEach((list, i) => {
    for (const { segs, open } of list) loops.push({ segs: segs.map((x) => slide(x, at[i]![0] - lo[0], at[i]![1] - lo[1])), hole: false, layer: SECTION, whole: true, ...(open ? { open } : {}) });
  });
  for (const [x, layer] of [[sheet, TABLE_LAYER.name], [balloons, PARTS], [rev, REVISIONS]] as const) {
    const own = { hole: false, layer } as const;
    for (const [a, b] of x?.lines ?? []) loops.push({ ...own, segs: [slide({ kind: 'line', a, b }, -lo[0], -lo[1])] });
    for (const { c, r: w } of x?.dots ?? []) loops.push({ ...own, segs: [slide({ kind: 'conic', c, u: [w, 0], v: [0, w], t0: 0, t1: 2 * Math.PI }, -lo[0], -lo[1])] });
  }
  return { loops, lines, whole: [hi[0] - lo[0], hi[1] - lo[1]] };
}
/** 달라진 것의 표의 줄: 번호 · 글 · 구름을 두른 그림의 이름 */
export function changeRows({ was, cuts, base }: Pick<Gathered, 'was' | 'cuts' | 'base'>): ChangeRow[] {
  const name = (i: number): string => (i < base ? VIEW_NAMES[i]! : `${cuts[i - base]!.name}-${cuts[i - base]!.name}`);
  return was!.texts.map((text, k) => ({ no: k + 1, text, views: [...new Set(was!.marks.flatMap((m) => (m.no === k + 1 ? [name(m.view)] : [])))] }));
}
/** 도면에 쓰는 층(차례대로) */
export const layersOf = ({ g: { r, cut, cuts, views, was }, sheet, balloons }: Arranged): readonly DrawLayer[] => {
  const still = views[0]?.list.some((x) => x.still);
  const layers = cut ? SECTION_LAYERS : cuts.length ? [...LAYERS, ...CUT_LAYERS] : r.apart ? [STILL_LAYER, ...LAYERS.slice(0, 2)].slice(still ? 0 : 1) : LAYERS;
  const lines = r.notes ? NOTE_LAYERS : cuts.some((c) => c.halved) ? NOTE_LAYERS.slice(0, 1) : r.apart ? [TRAIL_LAYER] : [];
  return lines.length || sheet || balloons || was ? [...(was ? WAS_LAYERS.slice(0, 1) : []), ...layers, ...lines, ...(sheet ? [TABLE_LAYER] : []), ...(balloons ? [PARTS_LAYER] : []), ...(was ? WAS_LAYERS.slice(1) : [])] : layers;
};
/** 알림에 적을 수 */
export function tally({ g, size, centers, circles, joins, dims, across, lost, close, loose, sheet, trails, clouds }: Arranged, lines: ProjectDone['lines']): Omit<ProjectDone, 'text'> {
  const { r, cut, cuts, off, views } = g;
  const rounds = across.filter((x) => x.turn !== undefined).length;
  const edges = g.edges.flat();
  const wide = (list: readonly CutBody[]): number => list.reduce((m, x) => Math.max(m, x.gap), 0);
  const open = edges.filter((x) => x.open && !x.split).length;
  /** 그런 단면이 있을 때만 그 이름들 */
  const named = (key: 'bent' | 'shut' | 'past' | 'half' | Uneven, is: (c: Slice) => boolean): { [k in typeof key]?: string[] } => (cuts.some(is) ? { [key]: cuts.filter(is).map((c) => c.name) } : {});
  const [fair, bent] = (['fair', 'bent'] as const).map((k) => joined(views.flatMap((v) => v?.[k] ?? []))) as [Fits, Fits];
  return {
    size,
    lines,
    ...(r.notes ? { notes: [centers, dims.length] as [number, number] } : {}),
    ...(circles ? { circles } : {}),
    ...(rounds + lost ? { across: [rounds, lost] as [number, number] } : {}),
    ...(joins ? { joins } : {}),
    ...(g.holes ? { holes: g.holes } : {}),
    ...(g.inner ? { inside: { found: g.inner.found, rest: g.inner.rest, cuts: cuts.map((c, k) => ({ name: c.name, tags: g.inner!.shows[k]!.flatMap((x) => x.hole?.tag ?? []), pockets: g.inner!.shows[k]!.filter((x) => x.half && !x.shut).length, voids: g.inner!.shows[k]!.filter((x) => x.shut).length })), dims: close.dims, lost: close.lost, missed: close.missed, closeups: close.names, later: close.later.length } } : {}),
    ...(g.was ? { revised: { seen: g.was.seen, clouds, dims: [...dims, ...across].filter((x) => x.was).length } } : {}),
    ...(sheet?.left ? { crowded: sheet.left } : {}),
    ...(g.spots ? { items: [g.spots.filter((x) => x).length, g.spots.filter((x) => !x).length] as [number, number] } : {}),
    ...(r.apart ? { trails } : {}),
    ...(cut ? { cut: { parts: cut.bodies.length, on: cut.bodies.map((x) => x.part), outer: edges.filter((x) => !x.hole).length, holes: edges.filter((x) => x.hole).length, open, gap: wide(cut.bodies) } } : {}),
    ...(cuts.length || off.length ? { cuts: { on: cuts.map((c) => c.name), off, loose, plain: cuts.reduce((n, c) => n + c.bodies.filter((x) => x.loops.some((l) => l.open)).length, 0), open, gap: wide(cuts.flatMap((c) => c.bodies)), ...named('bent', (c) => !!c.bend), ...named('shut', (c) => !!c.shut), ...named('past', (c) => !!c.past), ...named('half', (c) => !!c.halved), ...named('odd', (c) => c.fault === 'odd'), ...named('ridge', (c) => c.fault === 'ridge') } } : {}),
    fair,
    bent,
  };
}

export function projectionDxf(r: Job, progress?: (done: number, total: number) => void): ProjectDone {
  const g = gather(r, progress);
  if (!g) return NOTHING;
  const inch = r.units === 'inch';
  const plan: Plan | null = g.sheets.length ? planTable(g.sheets, UNIT[r.units], r.holes!, inch ? 212.5 : 297) : null;
  /** 부품표는 구멍 표의 왼쪽에 */
  const list = g.spots && planParts(r.items!.list, (i) => !!g.spots![i], inch ? 212.5 : 297);
  /** 달라진 것의 표는 맨 오른쪽에(595차) */
  const rows = g.was && planChanges(changeRows(g), inch ? 212.5 : 297);
  // 표가 오른쪽에 붙으면 그만큼 좁은 데 그림이 든다(넓은 표도 용지의 반까지만 친다)
  const beside = (plan ? planWidth(plan) : 0) + (list ? planWidth(list) : 0) + (rows ? planWidth(rows) : 0);
  const d = arrange(g, undefined, beside ? (inch ? Math.min(beside / 25, 5.5) : Math.min(beside, 210)) : 0);
  // 배치 용지에 맞춘 배율은 이미 정했다: 지름 치수가 조금 나가도 다른 것은 그대로다. 구멍 표는 그 뒤에 오른쪽에 붙는다
  const more = 30 * d.paper;
  settle(d, [d.lo[0] - more, d.lo[1] - more, d.hi[0] + more, d.hi[1] + more]);
  const top = d.hi[1];
  const { loops, lines, whole } = finish(d, plan ? (sheet) => addTable(plan, sheet, [d.hi[0], top], d.paper) : undefined, list ? (sheet) => addParts(list, sheet, d.hi, d.paper) : undefined, rows ? (sheet) => addChanges(rows, sheet, [d.hi[0], top], d.paper) : undefined);
  const tags: DrawTags | undefined = d.balloons ? { layer: PARTS, list: d.balloons.words, pins: d.balloons.pins, ...(r.items!.font ? { font: r.items!.font } : {}) } : undefined;
  const done = tally(d, lines);
  if (!loops.length) return { ...NOTHING, lines, fair: done.fair, bent: done.bent };
  const unit = UNIT[r.units] && ` ${UNIT[r.units]}`;
  const fits = ([['cubic splines', done.fair], ['polylines', done.bent]] as const).filter(([, f]) => f.n).map(([how, f]) => `; ${f.n} curve(s) written as ${how}, max deviation ${dxfReal(f.sag, 6)}${unit}`);
  const what = `${g.cut ? 'section view' : r.apart ? 'exploded view (parts moved apart, not assembled positions)' : r.how === 'view' ? 'one view' : `front, top, right (${r.how}-angle)`}${g.cuts.length ? `; sections ${g.cuts.map((c) => `${c.name}-${c.name}`).join(', ')}` : ''}${g.was ? '; compared with the previous file' : ''}`;
  return {
    text: outlineDxf({ loops, size: whole }, r.units, `OpenCAD STEP projection: ${what}${fits.join('')}`, layersOf(d), r.notes ? { list: [...d.dims, ...d.across], scale: d.scale, dec: d.dec } : undefined, d.sheet ? { layer: TABLE_LAYER.name, list: d.sheet.words } : undefined, g.cuts.length ? { hatch: HATCH, hatches: d.hatches, layer: CUTTING, tips: d.tips, names: d.names } : undefined, tags, d.rev ? { layer: REVISIONS, list: d.rev.words } : undefined),
    ...done,
  };
}
/** 자른 윤곽에서 가운데가 같은 원을 찾아 준다: 반지름이 r보다 작지 않은 것 가운데 가장 작은 것(단면이 카운터보어를 지나면 그 원이 그려져 있다), 없으면 r */
function circlesOf(segs: readonly Seg[]): (at: P2, r: number) => number {
  const rounds = segs.flatMap((s) => (s.kind === 'conic' ? [{ c: s.c, r: Math.hypot(...s.u) }] : []));
  const cell = Math.max(1e-9, rounds.reduce((m, x) => Math.max(m, x.r), 0)) * 1e-3;
  const at = new Map<string, typeof rounds>();
  for (const x of rounds) {
    const key = `${Math.floor(x.c[0] / cell)} ${Math.floor(x.c[1] / cell)}`;
    const had = at.get(key);
    if (had) had.push(x);
    else at.set(key, [x]);
  }
  return ([x, y], r) => {
    let best = Infinity;
    const [i, j] = [Math.floor(x / cell), Math.floor(y / cell)];
    for (const a of [i - 1, i, i + 1]) for (const b of [j - 1, j, j + 1]) for (const q of at.get(`${a} ${b}`) ?? []) if (q.r > r * (1 - 1e-4)) best = Math.min(best, q.r);
    return best === Infinity ? r : best;
  };
}
function moveDim(d: Dim, dx: number, dy: number): void {
  const go = (p: P2): P2 => [p[0] + dx, p[1] + dy];
  [d.a, d.b, d.at, d.mid] = [d.a, d.b, d.at, d.mid].map(go) as [P2, P2, P2, P2];
  d.lines = d.lines.map(([a, b]) => [go(a), go(b)]);
  d.tips = d.tips.map(([a, b, c]) => [go(a), go(b), go(c)]);
}
