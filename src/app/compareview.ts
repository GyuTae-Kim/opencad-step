/**
 * 앞 판과 견주기의 화면(566차 — 정보 탭 「앞 판과 견주기…」에서 파일을 고른 뒤 받는 조각): 견주기 탭과 3D 색, CSV 줄.
 *
 * - 두 파일은 견주기 워커(compare.worker.ts)가 읽어 견준다. 멈추거나 끄면 그 워커를 끝낸다. 달라진 것이 있으면 견준 뒤에도 남겨, 고른 줄의 달라진 면(567차)과 종이에 넣을 그림(570차)을 묻는다
 * - 달라진 면: 고른 줄 아래에 목록으로 적고, 3D에서는 그 부품을 색 없이 옅게 두고 그 면만 갈래 색으로 짙게 덧그린다(강조는 반투명한 부품을 따라 옅어진다). 앞 판의 면은 그 테두리의 점선이다
 * - 삼각형으로 적은 형상이 바뀐 줄은 면 대신 달라진 자리를 같은 꼴로(569차): 견주기가 넘긴 조각(patch)을 덧그린다. 무슨 면인지는 모르므로 치수는 적지 않는다
 * - 치수 · 공차 · 색 · 재질 · 속성(568차): 견줄 때 함께 셈해 온다. 고른 줄 아래에 바로 적고(comparespec.ts), 붙은 면을 같은 꼴로 강조한다. 모양이 바뀐 줄이면 달라진 면의 목록 위에 둔다
 * - 색 · 낱말은 OpenCAD SKP 뷰어의 견주기와 같다: 더해짐 파랑 · 빠짐 주황 점선 · 모양 바뀜 보라. 옮김과 치수 · 색 · 속성 바뀜은 이 앱에만 따로 있어 청록과 진분홍이다(부품 하나가 한 줄이라 한 색으로 갈린다)
 * - 지금 문서의 달라진 부품은 그 색으로, 나머지는 「나머지 흐리게」와 같은 흐림으로 둔다(looks.ts). 앞 판의 형상은 그물 셋으로 겹친다: 빠진 부품은 옅은 면과 점선, 바뀐 것과 옮긴 것은 앞 자리의 점선만
 * - 종이(570차): 「차이 보고서 PDF로 저장」은 받아 쓰는 조각(comparepaper.ts)이 만든다. 목록의 글은 이 파일의 함수를 함께 쓴다
 * - 「끄면 켜기 전과 같다」: 켤 때 보이기 · 격리 · 불투명도 · 분해 · 고른 것 · 그리기 방식 · 탭을 갈무리해 두고 끌 때 되돌린다. 카메라는 견주기가 옮긴 자리 그대로일 때만
 */
import type { CameraState, IndexRange, Mesh3d, RenderMode, Rgba, Viewer3d } from 'opencad-viewer3d';
import { fitCamera } from 'opencad-viewer3d/camera';
import type { SpecLine } from '../attrdiff';
import { type CompareRow, type RowKind, unitMm, type Why } from '../compareparts';
import type { Note, SizeName } from '../facediff';
import type { StepFaceTable } from '../scene';
import type { RowPicture } from './comparedraw';
import { type CompareDone, type CompareRequest, type CompareResponse, type DetailLine, type DetailRequest, type Layer, type LayerKey, LAYERS, type RowDetail } from './comparejob';
import { specCells, specKinds, specNodes, specNotes } from './comparespec';
import type { Fmt } from './display';
import { lonePick, resetSelection, spread, type StepDoc } from './doc';
import { h, icon } from './dom';
import { faceAt } from './faces';
import { fmtCount } from './format';
import { fileSpan, isolateText } from './ftext';
import type { Hi } from './hipaint';
import type { LookInput } from './looks';
import type { Panel } from './panel';
import { failReason, friendlyError } from './protocol';
import { growList, pickFile } from './viewerkit';
import { errorNodes } from './warnparts';

/** 앱이 넘기는 몫(StepApp) */
export interface CompareHost {
  readonly viewer: Viewer3d | null;
  readonly doc: StepDoc | null;
  readonly fmt: Fmt;
  readonly touch: boolean;
  /** 측정 · 면 고르기 중(누른 것은 그쪽 몫이다) */
  readonly measuring: boolean;
  readonly faceMode: boolean;
  /** 지금 3D 강조(paint가 넣은 것) */
  readonly hi: Hi;
  readonly renderMode: RenderMode;
  /** 지금 문서를 다시 읽는 길 */
  readonly source: { read(signal: AbortSignal, progress: (f: number, stage: string) => void, rename: (n: string) => void): Promise<ArrayBuffer> } | null;
  setRenderMode(m: RenderMode): void;
  setExplode(t: number): void;
  paint(h: Hi): void;
  selectionChanged(): void;
  applyVisibility(): void;
  applyLooks(): void;
  syncIsolate(): void;
  togglePanel(on: boolean): void;
  toast(msg: string | string[], kind: 'info' | 'error', ms: number): () => void;
  say(text: string): void;
  fail(msg: string, retry: () => unknown): (e: unknown) => void;
  saveHoles(rows: (label: (ko: string) => string) => (string | number)[][], what: 'compare'): unknown;
  /** 만든 글을 파일로 건네고 알린다 */
  saveDxf(file: { text: string; tail: string; type: string; notes: string[] }): Promise<void>;
  compare(file: File): unknown;
}

/** 갈래: 이름 · 색(없으면 3D에 칠하지 않는다) · 점선인지 · 지금 문서 부품의 불투명도 */
export const KINDS: readonly { kind: RowKind; label: string; color?: Rgba; dash?: true; alpha?: number }[] = [
  { kind: 'added', label: '더해짐', color: [0.08, 0.45, 0.95, 1], alpha: 0.75 },
  { kind: 'removed', label: '빠짐', color: [0.92, 0.4, 0.02, 1], dash: true },
  { kind: 'changed', label: '모양 바뀜', color: [0.56, 0.22, 0.82, 1], alpha: 0.6 },
  { kind: 'spec', label: '치수·색·속성 바뀜', color: [0.86, 0.12, 0.42, 1], alpha: 0.75 },
  { kind: 'moved', label: '옮김', color: [0.02, 0.52, 0.44, 1], alpha: 0.75 },
  { kind: 'renamed', label: '이름 바뀜' },
  { kind: 'unknown', label: '견주지 못함' },
];
export const kindOf = (k: RowKind): (typeof KINDS)[number] => KINDS.find((x) => x.kind === k)!;
const idOf = (l: LayerKey): string => `cmp-${l}`;
const css = (c: Rgba): string => `rgb(${c.slice(0, 3).map((v) => Math.round(v * 255)).join(' ')})`;
/** 빠진 부품의 면(옅게) */
const GHOST = 0.2;
/** 지금 차이의 앞 자리 선 */
const HERE = { color: [1, 0.72, 0.05, 0.75], width: 7, hidden: 0.45 } as const;
/** 달라진 면의 덧그림. 그동안 그 부품의 불투명도와 앞 판 테두리의 굵기 */
const NOW = 'cmp-now';
const FAINT = 0.25;
const RIM = 2.5;
/** 목록을 한 번에 그리는 줄 수 */
const ROWS = 100;
/** 견주는 방법의 설명. screen은 종이에 적지 않는 것(화면을 쓰는 법) */
export const METHODS: readonly { ko: string; screen?: true }[] = [
  { ko: '부품을 이름, 모양, 자리로 짝지어 견줍니다. 모양은 면의 식으로 견주어, 다시 내보내 번호나 차례만 바뀐 부품은 같은 것으로 봅니다.' },
  { ko: '삼각형으로만 적은 형상은 두 겉이 서로를 덮는지 견줍니다. 평평한 면을 다르게 나눈 것은 같은 것으로 보고, 둥근 면을 다르게 나눠 가릴 수 없으면 견주지 못한 것으로 적습니다.' },
  { ko: '0.003 mm보다 작은 차이는 같은 것으로 봅니다. 정확한 면으로 적은 형상이 닫힌 입체가 아니면 견주지 못한 것으로 적습니다.' },
  { ko: '모양이 바뀐 부품을 누르면 달라진 면을 적습니다. 구멍은 제품 탭의 구멍 표와 같은 방법으로 찾습니다.', screen: true },
  { ko: '치수·공차·데이텀은 붙은 면과 종류로 짝지어 견주고, 파일에 적힌 색·재질·속성도 견줍니다. 단위나 소수 자릿수만 다르게 적은 값은 같은 것으로 봅니다.' },
  { ko: '표현 PMI는 개수와 이름만 견줍니다. 레이어, 저장된 보기, 이 앱에서 바꾼 색은 견주지 않습니다.' },
];
const WHY: Record<Why, string> = {
  open: '닫힌 입체가 아니라 견주지 못했습니다.',
  facets: '둥근 면을 서로 다르게 나눈 삼각형이라 같은 모양인지 가릴 수 없습니다.',
  mixed: '한쪽 파일은 정확한 면으로, 다른 쪽은 삼각형으로 적어 둥근 면이 같은지 가릴 수 없습니다.',
  lines: '선이나 점뿐인 형상이라 견주지 못했습니다.',
  calc: '부피를 구하지 못해 견주지 못했습니다.',
};

/** [처음, 줄] 쌍에서 그 줄의 구간들 */
function rowRanges(list: Uint32Array, total: number, row: number): IndexRange[] {
  const out: IndexRange[] = [];
  for (let i = 0; i < list.length; i += 2) if (list[i + 1] === row) out.push({ start: list[i]!, count: (list[i + 2] ?? total) - list[i]! });
  return out;
}

/** 달라진 것(앱 글들). 모양이 바뀐 부품은 옮김 · 이름 바뀜도, 치수 · 색 · 재질 · 속성이 바뀐 것은 어느 줄에나 함께 */
export const rowKinds = (r: CompareRow): string[] => [
  ...(r.kind === 'spec' ? [] : [kindOf(r.kind).label]),
  ...(r.kind !== 'moved' && r.move ? ['옮김'] : []),
  ...(r.kind !== 'renamed' && r.was !== undefined ? ['이름 바뀜'] : []),
  ...specKinds(r.spec),
];

const named = (s: string): string => isolateText(s) || '(이름 없음)';

/** 세부 줄(앞의 것일수록 중요하다 — 목록에는 앞의 둘). mm: 장면 단위 1의 mm */
export function rowDetails(r: CompareRow, f: Fmt, mm: number): string[] {
  const out: string[] = [];
  const unit = f.unit ? ` ${f.unit}` : '';
  const len = (v: number): string => `${f.posNum((v / mm) * f.factor, f.places)}${unit}`;
  if (r.mirror) out.push('앞 판의 거울상입니다.');
  if (r.volume) {
    const [a, b] = r.volume.map((v) => f.vol(v / mm ** 3));
    if (a !== b) out.push(`부피 ${a} → ${b}`);
    else if (!r.mirror) out.push('부피는 같고 면의 모양이나 자리가 다릅니다.');
  }
  if (r.why) out.push(WHY[r.why]);
  if (r.gap) out.push(`두 겉이 가장 멀리 벌어진 곳은 ${len(r.gap)}입니다.`);
  if (r.move) {
    // 돌리기만 했으면 거리 0은 적지 않는다
    if (r.move.dist > 0 || !(r.move.angle > 0)) out.push(`${len(r.move.dist)} 옮겨졌습니다.`);
    if (r.move.angle > 0) out.push(`${f.posNum(r.move.angle)}° 돌아갔습니다.`);
  }
  if (r.was !== undefined) out.push(`이름 ${named(r.was)} → ${named(r.name)}`);
  if (r.hidden) out.push(r.kind === 'added' ? '앞 판에서는 파일이 숨겨 둔 형상입니다.' : '지금 문서에서는 파일이 숨겨 둔 형상입니다.');
  if (r.parts) out.push(`하위 조립의 부품 ${fmtCount(r.parts)}개`);
  if (r.body) out.push('부품에 든 바디 하나의 차이입니다.');
  if (r.tree) out.push('조립에 붙은 것입니다.');
  if (r.spec) out.push(`달라진 치수·색·속성 ${fmtCount(r.spec.length)}건`);
  if (r.count > 1) out.push(`놓인 것 ${fmtCount(r.count)}`);
  return out;
}

const SIZES: Record<SizeName, string> = { d: '지름', r: '반지름', depth: '구멍 깊이', thick: '마주 보는 면까지', boreD: '카운터보어 지름', boreDepth: '카운터보어 깊이', sinkD: '접시 자리 지름', sinkAngle: '접시 자리 각', tip: '바닥 각', angle: '전체 각' };
const DEG = new Set<SizeName>(['sinkAngle', 'tip', 'angle']);
const NOTES: Record<Note, string> = {
  opened: '막힌 구멍 → 관통 구멍',
  closed: '관통 구멍 → 막힌 구멍',
  bottom: '바닥의 꼴이 다릅니다.',
  groove: '홈이 다릅니다.',
  'bore+': '카운터보어가 더해졌습니다.',
  'bore-': '카운터보어가 빠졌습니다.',
  'sink+': '접시 자리가 더해졌습니다.',
  'sink-': '접시 자리가 빠졌습니다.',
};
const FACES: Record<Exclude<DetailLine['what'], 'hole' | 'fillet' | 'faces'>, string> = { plane: '평면', cylinder: '원기둥 면', cone: '원뿔 면', sphere: '구 면', torus: '원환 면', free: '자유 곡면', spot: '달라진 자리' };
const OPS: Record<NonNullable<DetailLine['op']>, string> = { new: '더해짐', gone: '빠짐', rim: '테두리가 다릅니다.', back: '삼각형이 뒤집혀 있습니다.', odd: '모양이나 자리가 다릅니다.', seats: '자리가 다릅니다. 어느 구멍이 어디로 옮겨졌는지는 정할 수 없습니다.' };

/** 옮길 글과 그 뒤에 그대로 적는 값 */
export type FaceBit = [ko: string, value?: string];
/** 달라진 면 한 줄의 글: 첫 조각은 무엇인지, 나머지는 어떻게 다른지(조각마다 따로 옮긴다) */
export function faceBits(l: DetailLine, f: Fmt, mm: number): FaceBit[] {
  const unit = f.unit ? ` ${f.unit}` : '';
  const len = (v: number): string => `${f.posNum((v / mm) * f.factor, f.places)}${unit}`;
  /** 화면의 자릿수로는 같아 보이면 갈릴 때까지 자릿수를 늘린다 */
  const pair = (a: number, b: number, places: number, u: string): string => {
    let [x, y] = ['', ''];
    for (let p = places; p <= places + 5 && x === y; p++) [x, y] = [f.posNum(a, p), f.posNum(b, p)];
    return `${x} → ${y}${u}`;
  };
  // 바뀐 치수는 뒤에 앞뒤 값으로 적는다
  const size = l.size && !l.was.some((w) => w.name === l.size![0]) ? `${l.size[0] === 'd' ? 'Ø' : 'R'}${len(l.size[1])}` : '';
  const name = l.what === 'hole' ? '구멍' : l.what === 'fillet' ? '필렛' : l.what === 'faces' ? `면 ${fmtCount(l.faces)}개` : FACES[l.what];
  const out: FaceBit[] = [[name, `${size}${size && l.n > 1 ? ' ' : ''}${l.n > 1 ? `×${fmtCount(l.n)}` : ''}`]];
  if (l.op) out.push([OPS[l.op]]);
  for (const { name: w, a, b } of l.was) out.push([SIZES[w], DEG.has(w) ? pair(a, b, f.decimals, '°') : pair((a / mm) * f.factor, (b / mm) * f.factor, f.places, unit)]);
  for (const n of l.notes) out.push([NOTES[n]]);
  if (l.move) out.push([`${len(l.move)} 옮겨졌습니다.`]);
  if (l.turn) out.push([`${f.posNum(l.turn)}° 기울었습니다.`]);
  if (l.gap) out.push(['가장 크게 어긋난 곳', len(l.gap)]);
  return out;
}
const WHYS: Record<NonNullable<RowDetail['why']>, string> = {
  pose: '겹치는 면이 모자라 두 판을 겹쳐 놓을 자리를 정하지 못했습니다. 어느 면이 달라졌는지는 적지 않습니다.',
  none: '어느 면이 달라졌는지 가리지 못했습니다.',
  mirror: '거울상이라 면마다 견주지 않았습니다.',
  lost: '셈하지 못한 바디가 있어 면마다 견주지 않았습니다.',
};
/** 목록 아래의 설명. paper면 3D의 강조를 말하는 줄을 뺀다 */
export const faceNotes = (x: RowDetail, paper = false): string[] => [
  ...(x.why ? [WHYS[x.why]] : []),
  ...(paper || x.why || !x.lines.length ? [] : [x.patch ? '강조한 곳이 지금 문서의 달라진 자리이고, 선은 앞 판에서 달라진 자리의 테두리입니다.' : '강조한 면이 지금 문서의 달라진 면이고, 선은 앞 판의 면 테두리입니다.']),
  ...(!x.why && x.lines.length && x.patch ? ['삼각형으로 적은 형상이라 구멍 지름 같은 치수는 적지 않습니다.'] : []),
  ...(x.facets ? ['둥근 면을 다르게 나눈 탓으로 볼 수 있는 자리는 적지 않았습니다.'] : []),
  ...(x.found ? ['부품이 옮겨지거나 돌아가 있어, 겹치는 면이 가장 많은 자리로 되돌려 놓고 면을 견줬습니다.'] : []),
  ...(x.many ? ['그런 자리가 여럿이라 그 가운데 하나에서 본 차이입니다.'] : []),
  ...(x.trims ? ['이웃한 면이 달라져 테두리만 바뀐 면은 적지 않았습니다.'] : []),
];

/** CSV 줄(머리 줄 포함). 달라진 치수 · 색 · 속성과 달라진 면(faces: 줄 → 답)은 그 부품의 줄 아래에. label은 화면 언어로 옮기는 함수 */
export function compareRows(r: Pick<CompareDone, 'rows'>, f: Fmt, mm: number, label: (ko: string) => string, faces?: ReadonlyMap<number, RowDetail | string>): (string | number)[][] {
  const num = (v: number | undefined, pow = 1): number | string => (v === undefined ? '' : Number((v * (f.factor / mm) ** pow).toPrecision(12)));
  const u = (pow: string): string => (f.unit ? ` (${f.unit}${pow})` : '');
  const [was, now] = ['(앞 판)', '(지금)'].map(label);
  return [
    [label('달라진 것'), `${label('이름')} ${now}`, `${label('이름')} ${was}`, label('개수'), `${label('옮긴 거리')}${u('')}`, `${label('돌린 각')} (°)`, `${label('부피')} ${was}${u('³')}`, `${label('부피')} ${now}${u('³')}`, `${label('값')} ${was}`, `${label('값')} ${now}`, label('비고')],
    ...r.rows.flatMap((x, k) => [[
      rowKinds(x).map(label).join(' · '),
      x.kind === 'removed' ? '' : x.name || label('(이름 없음)'),
      x.kind === 'added' ? '' : (x.was ?? x.name) || label('(이름 없음)'),
      x.count,
      num(x.move?.dist),
      x.move ? Number(x.move.angle.toPrecision(12)) : '',
      num(x.volume?.[0], 3),
      num(x.volume?.[1], 3),
      '',
      '',
      rowDetails({ kind: x.kind, name: '', count: 1, ids: [], old: [], box: x.box, ...(x.mirror ? { mirror: x.mirror } : {}), ...(x.why ? { why: x.why } : {}), ...(x.gap ? { gap: x.gap } : {}), ...(x.hidden ? { hidden: x.hidden } : {}), ...(x.parts ? { parts: x.parts } : {}), ...(x.body ? { body: x.body } : {}), ...(x.tree ? { tree: x.tree } : {}) }, f, mm)
        .map(label)
        .join(' '),
    ], ...specCells(x.spec ?? [], f, label).map(([what, n, a, b, note]) => [what, ...names(x), n, '', '', '', '', a, b, note]), ...faceRows(x, faces?.get(k))]),
  ];
  function names(x: CompareRow): [string, string] {
    return [x.name || label('(이름 없음)'), (x.was ?? x.name) || label('(이름 없음)')];
  }
  function faceRows(x: CompareRow, d: RowDetail | string | undefined): (string | number)[][] {
    if (!d) return [];
    const row = (n: number | '', move: number | undefined, turn: number | undefined, note: string): (string | number)[] => [label('달라진 면'), ...names(x), n, num(move), turn ? Number(turn.toPrecision(12)) : '', '', '', '', '', note];
    if (typeof d === 'string') return [row('', undefined, undefined, label(d))];
    // 옮긴 거리와 각은 제 칸에 있다
    return [
      ...d.lines.map((l) => row(l.n, l.move, l.turn, faceBits({ ...l, n: 1, move: 0, turn: 0 }, f, mm).map(([ko, v]) => `${label(ko)}${v ? ` ${v}` : ''}`).join(' · '))),
      ...(d.why ? [row('', undefined, undefined, label(WHYS[d.why]))] : []),
    ];
  }
}

/** 켜기 전 상태 */
type Kept = Pick<StepDoc, 'dim' | 'opacity' | 'explode' | 'isoLabel' | 'isoAs' | 'selKey' | 'pick' | 'body' | 'items' | 'face' | 'faceSel' | 'edge'> & {
  user: string[];
  layer: number[];
  isolated: Set<string> | null;
  hi: Hi;
  /** 켜며 바꾼 그리기 방식 */
  mode: RenderMode | null;
};

let seq = 0;
const GONE = '견주기 워커가 멈췄습니다(메모리가 모자랄 수 있습니다)';

export class CompareView {
  private worker: Worker | null = null;
  private readonly abort = new AbortController();
  private busy: { fraction: number; stage: string } | null = { fraction: 0, stage: '앞 판을 읽는 중' };
  private failed: string[] | null = null;
  /** 방금 실패했다(탭을 다시 볼 때는 오류 줄을 다시 읽지 않는다) */
  private fresh = false;
  private result: CompareDone | null = null;
  private readonly tab: StepDoc['panelTab'];
  private kept: Kept | null = null;
  /** 끈 갈래 */
  private readonly off = new Set<RowKind>();
  /** 지금 차이(줄 차례, −1 = 아직)와 그것을 그린 강조 — 앱의 강조가 이것이 아니면 다른 것을 고른 것이다 */
  private at = -1;
  private lit: Hi | null = null;
  /** 오가기 전 카메라와 마지막으로 옮겨 놓은 카메라 */
  private before: CameraState | null = null;
  private gone: CameraState | null = null;
  /** 줄마다 달라진 면(셈하지 못했으면 까닭 글)과, 기다리는 물음 */
  private readonly faces = new Map<number, RowDetail | string>();
  private readonly waits = new Map<number, { got: Promise<void>; done: () => void }>();
  /** 지금 차이에서 고른 줄: 치수 · 색 · 속성의 것(specs) 다음에 달라진 면(lines)이 이어진다(−1 = 모두) */
  private face = -1;
  /** 목록의 줄을 보고 있다(휴대폰에서 위의 이전 · 다음으로 온 것이 아니다) */
  private toRow = true;
  /** 줄을 보이게 굴려 둔 자리. 그 뒤에 아래 띠가 나타나거나 글이 길어져 가려지면, 그사이 굴리지 않았을 때 다시 맞춘다 */
  private put = -1;
  private readonly sized = typeof ResizeObserver === 'function' ? new ResizeObserver(() => this.toRow && this.body?.scrollTop === this.put && this.follow()) : null;
  /** 달라진 면만 덧그리느라 옅게 한 줄(−1 = 없음) */
  private faint = -1;
  /** 덧그린 면의 부품들 */
  private painted: string[] = [];
  private turn = 0;
  private saving = false;
  /** 다 견준 때 */
  private when!: Date;
  /** 종이를 만드는 중: 다 본 줄의 수 · 그림을 더 넣지 않음(few) */
  private making: { done: number; total: number; few: boolean } | null = null;
  /** 기다리는 그림 */
  private readonly draws = new Map<number, (x: RowPicture | string | null) => void>();
  private tools: HTMLElement | null = null;
  /** 색을 칠한 지금 문서의 부품 → 줄들(앞의 것이 먼저다: 하위 조립째 옮긴 줄과 그 부품의 치수가 바뀐 줄) */
  private readonly rowOf = new Map<string, number[]>();
  private readonly shown = new WeakMap<StepDoc, number>();
  private readonly grown = new WeakMap<object, number>();
  private body: HTMLElement | null = null;
  private readonly mm: number;

  constructor(
    private readonly host: CompareHost,
    private readonly panel: Pick<Panel, 'show' | 'open' | 'setTab'>,
    private readonly d: StepDoc,
    /** 고른 앞 판(부품 도면과 견적의 창이 이어 쓴다 — 595차) */
    readonly file: File,
  ) {
    this.tab = d.panelTab === 'cmp' ? 'info' : d.panelTab;
    this.mm = unitMm(d.scene.units);
  }

  // ───────────────────────── 읽고 견주기 ─────────────────────────

  async start(): Promise<void> {
    const { d, host } = this;
    d.panelTab = 'cmp';
    if (!this.panel.open) host.togglePanel(true);
    this.redraw(true);
    try {
      const data = d.original ?? new Blob([await host.source!.read(this.abort.signal, () => {}, () => {})]);
      const r = await this.run({ id: (this.turn = ++seq), old: { name: this.file.name, data: this.file }, now: { name: d.name, data }, hidden: !!d.hiddenShown, placements: d.most });
      if (!r) return;
      this.busy = null;
      this.when = new Date();
      this.apply(r);
    } catch (e) {
      if (this.abort.signal.aborted) return;
      this.busy = null;
      // 워커 파일을 받지 못했으면(새 판 배포 뒤 · 인터넷 끊김) 견주기를 닫고 받지 못한 조각의 알림과 「다시 시도」
      if (e instanceof Event) {
        this.stop();
        return host.fail('견주기 기능을 받지 못했습니다.', () => host.doc === d && host.compare(this.file))(e);
      }
      this.failed = e instanceof Failed ? e.parts : [failReason(e)];
      this.fresh = true;
    }
    const seen = this.panel.open && d.panelTab === 'cmp';
    this.redraw();
    this.fresh = false;
    if (this.failed) {
      if (!seen) host.toast(['견주지 못했습니다:', ...this.failed], 'error', 9000);
    } else if (seen) host.say(this.summary().join(' '));
    else host.toast(['앞 판과 견주기:', ...this.summary()], 'info', 9000);
  }

  /** 워커에서 돈다. 멈췄으면 null */
  private run(req: CompareRequest): Promise<CompareDone | null> {
    return new Promise((resolve, reject) => {
      if (this.abort.signal.aborted) return resolve(null);
      const w = (this.worker = new Worker(new URL('../worker/compare.worker.ts', import.meta.url), { type: 'module', name: 'opencad-step-compare' }));
      const end = (go: () => void): void => {
        w.terminate();
        if (this.worker === w) this.worker = null;
        // 더는 답이 오지 않는다
        for (const k of [...this.waits.keys()]) this.answer(k, GONE);
        this.drawn(GONE);
        go();
      };
      this.abort.signal.addEventListener('abort', () => end(() => resolve(null)));
      const dead = (message?: string): void => end(() => reject(new Error(message || GONE)));
      w.onmessage = ({ data: m }: MessageEvent<CompareResponse>) => {
        if (this.worker !== w || (m.id && m.id !== req.id)) return;
        if (m.type === 'progress') this.progress(m.fraction, m.stage);
        else if (m.type === 'detail') this.answer(m.row, m.detail ?? friendlyError(m.fail!));
        else if (m.type === 'picture') this.drawn(m.fail === undefined ? (m.picture ?? null) : friendlyError(m.fail), m.row);
        else if (m.type === 'done') {
          // 고른 줄의 달라진 면과 종이에 넣을 그림을 물을 수 있게 남긴다
          if (m.result.rows.length) resolve(m.result);
          else end(() => resolve(m.result));
        } else if (!m.id || !m.side) dead(m.message);
        else end(() => reject(new Failed([`${isolateText(m.side === 'old' ? req.old.name : req.now.name)}: 파일을 열지 못했습니다.`, friendlyError(m.message), ...(m.detail ? [m.detail] : [])])));
      };
      w.onerror = (ev) => {
        ev.preventDefault();
        if ('message' in ev) dead(ev.message);
        else end(() => reject(ev));
      };
      w.onmessageerror = () => dead();
      w.postMessage(req);
    });
  }

  /** 줄 k의 달라진 면을 묻는다(한 번만). 답이 오면 끝난다 */
  private ask(k: number): Promise<void> {
    if (this.faces.has(k)) return Promise.resolve();
    let w = this.waits.get(k);
    if (!w) {
      let done = (): void => {};
      const got = new Promise<void>((ok) => (done = ok));
      this.waits.set(k, (w = { got, done }));
      if (this.worker) this.worker.postMessage({ id: this.turn, row: k } satisfies DetailRequest);
      else this.answer(k, GONE);
    }
    return w.got;
  }
  private answer(k: number, x: RowDetail | string): void {
    this.faces.set(k, x);
    this.waits.get(k)?.done();
    this.waits.delete(k);
    if (this.abort.signal.aborted || this.at !== k || !this.here()) return;
    this.light();
    this.mark();
    if (this.toRow) this.follow();
    // 목록은 말없이 바뀌므로 결과를 상태 칸에도(위에 적은 치수 · 색 · 속성까지 센다)
    this.host.say(typeof x === 'string' ? x : x.why ? WHYS[x.why] : `차이 ${fmtCount((this.result?.rows[k]?.spec?.length ?? 0) + x.lines.length)}건을 찾았습니다.`);
  }
  /** 줄 k의 그림을 묻는다 */
  private picture(k: number): Promise<RowPicture | string | null> {
    return new Promise((ok) => {
      if (!this.worker) return ok(GONE);
      this.draws.set(k, ok);
      this.worker.postMessage({ id: this.turn, row: k, draw: true } satisfies DetailRequest);
    });
  }
  /** 기다리는 그림(줄을 말하지 않으면 모두)에 답한다 */
  private drawn(x: RowPicture | string | null, k?: number): void {
    for (const [row, ok] of [...this.draws])
      if (k === undefined || k === row) {
        this.draws.delete(row);
        ok(x);
      }
  }
  /** 그물의 면 표 */
  private table(id: string): StepFaceTable | undefined {
    return this.d.faces?.tables[this.d.faces.tableOf.get(id) ?? -1];
  }
  /** 지금 차이의 달라진 면(셈한 것만) */
  private lines(): readonly DetailLine[] {
    const x = this.faces.get(this.at);
    return x && typeof x !== 'string' ? x.lines : [];
  }

  /** 지금 차이의 달라진 치수 · 색 · 속성 */
  private specs(): readonly SpecLine[] {
    return this.result?.rows[this.at]?.spec ?? [];
  }

  private progress(fraction: number, stage: string): void {
    this.busy = { fraction, stage };
    const bar = this.body?.querySelector('progress');
    if (bar) bar.value = fraction;
    const p = this.body?.querySelector<HTMLElement>('.cmp-status');
    // 단계가 바뀔 때만 글을 바꾼다(알림 칸이라 바꿀 때마다 읽는다)
    if (p && p.dataset.stage !== stage) {
      p.dataset.stage = stage;
      p.textContent = stage;
    }
  }

  /** 끄고 켜기 전으로 되돌린다(도는 일도 멈춘다). 문서를 바꿀 때도 부른다 */
  stop(): void {
    const { d, host, kept } = this;
    const v = host.viewer;
    this.abort.abort();
    this.sized?.disconnect();
    delete d.compare;
    if (kept) {
      for (const l of LAYERS) v?.removeMesh(idOf(l));
      this.plain();
      Object.assign(d, { dim: kept.dim, opacity: kept.opacity, isoLabel: kept.isoLabel, isoAs: kept.isoAs, selKey: kept.selKey, pick: kept.pick, body: kept.body, items: kept.items, face: kept.face, faceSel: kept.faceSel, edge: kept.edge });
      refill(d.vis.userHidden, kept.user);
      refill(d.vis.layerHidden, kept.layer);
      d.vis.isolated = kept.isolated;
      host.applyVisibility();
      host.syncIsolate();
      host.setExplode(kept.explode);
      if (kept.mode && host.renderMode === 'shadedEdges') host.setRenderMode(kept.mode);
      host.paint(kept.hi);
      if (v && this.before && this.gone && near(v.getCamera(), this.gone)) void v.flyTo(this.before);
    }
    if (d.panelTab === 'cmp') d.panelTab = this.tab;
    this.redraw(true);
    if (kept) host.selectionChanged();
  }

  // ───────────────────────── 3D 보기 ─────────────────────────

  /** 갈래를 끄지 않았고 3D에 색이 있는 줄인지 */
  private colored(r: CompareRow): boolean {
    return !this.off.has(r.kind) && !!kindOf(r.kind).color;
  }

  private apply(r: CompareDone): void {
    const { d, host } = this;
    const v = host.viewer;
    this.result = r;
    // 달라진 것이 없으면 문서의 보기를 그대로 둔다
    if (!v || !r.rows.length) return;
    const mode = host.renderMode;
    const lines = mode === 'shadedEdges';
    this.kept = {
      dim: d.dim, opacity: d.opacity, explode: d.explode, isoLabel: d.isoLabel, isoAs: d.isoAs,
      selKey: d.selKey, pick: d.pick, body: d.body, items: d.items, face: d.face, faceSel: d.faceSel, edge: d.edge,
      user: [...d.vis.userHidden], layer: [...d.vis.layerHidden], isolated: d.vis.isolated, hi: host.hi, mode: lines ? null : mode,
    } as Kept;
    r.rows.forEach((x, k) => kindOf(x.kind).color && x.ids.forEach((id) => (this.rowOf.get(id) ?? this.rowOf.set(id, []).get(id)!).push(k)));
    // 숨긴 부품의 차이도 보이게 모두 켠다. 흐리게 · 불투명도 · 분해도 켜기 전 것은 거둔다
    d.vis.userHidden.clear();
    d.vis.layerHidden.clear();
    d.vis.isolated = null;
    Object.assign(d, { dim: null, opacity: new Map(), isoLabel: undefined, isoAs: undefined });
    resetSelection(d);
    host.paint({});
    if (!lines) host.setRenderMode('shadedEdges');
    for (const l of LAYERS) {
      const m = r.layers && overlay(l, r.layers[l], r.origin);
      if (!m) continue;
      v.setMesh(m);
      const color = kindOf(l).color!;
      v.setItemLooks([[idOf(l), { edgeColor: color, ...(l === 'removed' ? {} : { pickable: false }) }]]);
    }
    host.applyVisibility();
    host.syncIsolate();
    host.setExplode(0);
    host.selectionChanged();
  }

  /** 부품 겉모습(app.ts applyLooks): 달라진 것은 갈래 색, 나머지는 흐리게. 지금 차이는 색이 없는 갈래여도 흐리지 않는다 */
  looks(inp: LookInput): LookInput {
    const r = this.result;
    if (!this.kept || !r) return inp;
    const [dim, opacity, colors] = [new Set<string>(), new Map(inp.opacity), new Map<string, Rgba>()];
    const faint = spread(this.d) ? -1 : this.faint;
    this.follows();
    r.rows.forEach((x, k) => {
      const { color, alpha } = kindOf(x.kind);
      const on = this.colored(x);
      if (!on && k !== this.at) return;
      for (const id of x.ids) {
        dim.add(id);
        if (k === faint) opacity.set(id, FAINT);
        if (!on || k === faint || colors.has(id)) continue;
        colors.set(id, color!);
        if (!opacity.has(id)) opacity.set(id, alpha!);
      }
    });
    // 색 든 것이 없으면(이름만 바뀐 파일 · 갈래를 모두 끔) 흐리게 하지 않는다
    return colors.size || faint >= 0 ? { ...inp, dim, opacity, partColors: true, colors } : inp;
  }

  /** 덧그린 면의 보이기: 부품을 숨겼거나, 분해해 제자리에 남으면 거둔다(분해하면 부품을 따라가는 강조만 남는다) */
  follows(): void {
    const { d, faint } = this;
    if (faint >= 0) this.host.viewer?.setItemVisible(NOW, !spread(d) && this.painted.some((id) => d.vis.on(id)));
  }

  /** 3D에서 누른 것이 달라진 부품이면 그 줄로(앱의 고르기 대신). 겹쳐 그린 앞 판의 형상은 측정 · 면 고르기 중에도 앱에 넘기지 않는다 */
  hit(p: { id: string; index: number } | null, clicks: number, plain: boolean): boolean {
    const r = this.result;
    if (!p || !r) return false;
    const l = LAYERS.find((x) => idOf(x) === p.id);
    let k = this.rowOf.get(p.id)?.find((x) => this.colored(r.rows[x]!)) ?? -1;
    if (l) for (let i = 0, { tris } = r.layers![l]; i < tris.length && tris[i]! <= p.index; i += 2) k = tris[i + 1]!;
    const skip = this.host.measuring || this.host.faceMode || !plain;
    // 지금 차이의 달라진 면이나 달라진 치수 · 색이 붙은 면을 누르면 그 줄로. 한 면에 여럿이면 누를 때마다 다음 것으로
    const on: number[] = [];
    if (!l && !skip && this.here()) {
      const table = this.table(p.id);
      const f = table ? faceAt(table, p.index) : -1;
      const S = this.specs();
      const has = (y: { now: readonly (readonly [string, number])[] }): boolean => y.now.some(([id, g]) => id === p.id && g === f);
      this.lines().forEach((y, j) => has(y) && on.push(S.length + j));
      S.forEach((y, j) => has(y) && on.push(j));
    }
    if (skip || (!on.length && (k < 0 || !this.colored(r.rows[k]!)))) return !!l;
    if (this.panel.open) this.panel.setTab('cmp');
    if (on.length) {
      // 두 번 누르기의 둘째 누름은 첫 누름이 고른 것을 그대로 둔다
      const i = on.indexOf(this.face);
      this.toFace(on[i < 0 ? 0 : clicks === 2 ? i : (i + 1) % on.length]!, clicks === 2);
      this.follow();
      return true;
    }
    this.go(k, clicks === 2);
    this.reveal();
    return true;
  }

  /** 줄 k로: 지금 문서의 부품을 고르고 앞 자리를 굵은 선으로, 카메라를 옮긴다 */
  private go(k: number, fly = true): void {
    const { d, host } = this;
    const r = this.result!;
    const x = r.rows[k]!;
    this.at = k;
    this.face = -1;
    if (x.kind === 'changed') void this.ask(k);
    resetSelection(d);
    const one = x.ids.length ? lonePick(d.products, x.ids, 'part') : null;
    if (one) Object.assign(d, one);
    else if (x.ids.length) d.items = { ids: [...x.ids], label: named(x.name) };
    this.light();
    host.selectionChanged();
    // 작은 부품도 둘레가 보이게(전체의 1/8 밑으로 당기지 않는다)
    if (fly) this.fly(x.box, 1 / 16);
    this.mark();
  }
  /** 고른 줄의 달라진 치수 · 색 · 속성이나 달라진 면 하나로 */
  private toFace(j: number, fly = true): void {
    this.face = j;
    this.light();
    const S = this.specs();
    // 붙은 면이 없는 것(재질)은 부품으로
    const box = j < S.length ? S[j]!.box : this.lines()[j - S.length]!.box;
    if (fly) this.fly(box ?? this.result!.rows[this.at]!.box, box ? 1 / 200 : 1 / 16);
    this.mark();
  }
  /** 지금 차이를 3D에: 달라진 면이나 달라진 치수 · 색이 붙은 면을 알면 그 면(과 앞 판의 면 테두리), 아니면 부품과 그 앞 자리 */
  private light(): void {
    const { host } = this;
    const r = this.result!;
    const k = this.at;
    const segs: number[] = [];
    const S = this.specs();
    const lines = this.lines().filter((_, j) => this.face < 0 || S.length + j === this.face);
    // 모두 볼 때 다른 갈래의 줄은 그 갈래의 것을 보인다
    const spec = S.filter((l, j) => l.now.length && (this.face < 0 ? r.rows[k]!.kind === 'spec' : j === this.face));
    const drawn = lines.length > 0 || spec.length > 0;
    if (drawn) {
      const ranges = new Map<string, IndexRange[]>();
      const put = new Set<string>();
      for (const [id, f] of [...lines, ...spec].flatMap((l): readonly (readonly [string, number])[] => l.now)) {
        const t = this.table(id)?.triStart;
        // 한 면에 붙은 여럿
        if (!t || put.has(`${f}/${id}`)) continue;
        put.add(`${f}/${id}`);
        (ranges.get(id) ?? ranges.set(id, []).get(id)!).push({ start: t[f]!, count: t[f + 1]! - t[f]! });
      }
      const patch: number[] = [];
      for (const l of lines) {
        const x = this.faces.get(k) as RowDetail;
        for (let i = 6 * l.segs[0]; i < 6 * (l.segs[0] + l.segs[1]); i++) segs.push(x.edges[i]!);
        if (l.tris) for (let i = 9 * l.tris[0]; i < 9 * (l.tris[0] + l.tris[1]); i++) patch.push(x.patch![i]!);
      }
      this.lit = { ranges };
      this.painted = [...ranges.keys(), ...(patch.length ? r.rows[k]!.ids : [])];
      // 빠진 것이면 지금 문서에는 칠할 면이 없다
      if (!this.painted.length) host.viewer?.removeMesh(NOW);
      else {
        const color = kindOf(spec.length ? 'spec' : 'changed').color!;
        host.viewer?.setMesh(this.solid(ranges, color, patch));
        host.viewer?.setItemLooks([[NOW, { edgeColor: color, pickable: false }]]);
      }
    } else {
      for (const l of LAYERS) {
        const m = r.layers?.[l];
        if (m) for (const { start, count } of rowRanges(m.segs, m.edges.length / 6, k)) for (let i = 6 * start; i < 6 * (start + count); i++) segs.push(m.edges[i]!);
      }
      this.lit = { ids: r.rows[k]!.ids };
    }
    if (segs.length) this.lit.old = { segs: Float32Array.from(segs), origin: r.origin, ...HERE, ...(drawn ? { width: RIM } : {}) };
    if (!drawn) this.plain();
    else this.faint = k;
    if (this.kept) host.applyLooks();
    host.paint(this.lit);
  }
  /** 덧그린 면을 거둔다 */
  private plain(): void {
    if (this.faint >= 0) this.host.viewer?.removeMesh(NOW);
    this.faint = -1;
  }
  /** 지금 문서 그물의 삼각형 구간들과 따로 받은 삼각형들(xyz 셋씩, 이미 origin에서 잰 값)을 한 그물로 */
  private solid(ranges: ReadonlyMap<string, readonly IndexRange[]>, color: Rgba, positions: number[]): Mesh3d {
    const { origin } = this.result!;
    const indices = positions.flatMap((_, i) => (i % 3 ? [] : [i / 3]));
    for (const m of this.d.scene.meshes)
      for (const { start, count } of ranges.get(m.id) ?? []) {
        const o = m.origin ?? [0, 0, 0];
        const [M, put] = [m.matrix, new Map<number, number>()];
        for (let t = 3 * start; t < 3 * (start + count); t++) {
          const i = m.indices ? m.indices[t]! : t;
          let j = put.get(i);
          if (j === undefined) {
            put.set(i, (j = positions.length / 3));
            const [x, y, z] = [0, 1, 2].map((c) => m.positions[3 * i + c]! + o[c]!) as [number, number, number];
            for (let c = 0; c < 3; c++) positions.push((M ? M[c]! * x + M[4 + c]! * y + M[8 + c]! * z + M[12 + c]! : [x, y, z][c]!) - origin[c]!);
          }
          indices.push(j);
        }
      }
    return { id: NOW, positions: Float32Array.from(positions), indices: Uint32Array.from(indices), color: [...color], origin: [...origin], triangleEdges: false };
  }
  /** 상자(mm)로 카메라를 옮긴다. 상자는 전체 크기의 least 두 배보다 작아지지 않는다 */
  private fly([lo, hi]: CompareRow['box'], least: number): void {
    const { mm } = this;
    const v = this.host.viewer;
    if (!v || !(hi[0] >= lo[0])) return;
    const all = v.fitBounds;
    const pad = Math.max(...all.max.map((m, i) => m - all.min[i]!)) * least;
    const at = (side: 0 | 1): [number, number, number] =>
      [0, 1, 2].map((i) => {
        const c = (lo[i]! + hi[i]!) / 2 / mm;
        return side ? Math.max(hi[i]! / mm, c + pad) : Math.min(lo[i]! / mm, c - pad);
      }) as [number, number, number];
    const { width, height } = v.canvas.getBoundingClientRect();
    const cam = v.getCamera();
    this.before ??= cam;
    this.gone = fitCamera(cam, { min: at(0), max: at(1) }, width > 0 && height > 0 ? width / height : 1);
    void v.flyTo(this.gone);
  }
  /** 달라진 면까지 모두 셈한 뒤 CSV로 */
  private async save(): Promise<void> {
    if (this.saving) return;
    this.saving = true;
    const r = this.result!;
    const list = r.rows.flatMap((x, k) => (x.kind === 'changed' && !this.faces.has(k) ? [k] : []));
    if (list.length) {
      const close = this.host.toast('달라진 면을 찾는 중입니다. 끝나면 차이 목록을 저장합니다.', 'info', 60_000);
      for (const k of list) await this.ask(k);
      close();
    }
    this.saving = false;
    if (this.abort.signal.aborted) return;
    void this.host.saveHoles((label) => compareRows(r, this.host.fmt, this.mm, label, this.faces), 'compare');
  }

  /** 견준 결과를 종이로(570차): 줄마다의 그림을 받으며 만들고, 다 되면 저장한다 */
  private async paper(): Promise<void> {
    const { host, d } = this;
    if (this.making) return;
    const rows = this.rows();
    const job = (this.making = { done: 0, total: rows.length, few: false });
    // 취소하거나 견주기를 껐다
    const gone = (): boolean => this.making !== job || this.abort.signal.aborted;
    this.drawTools();
    const m = await import('./comparepaper').catch(host.fail('견주기 기능을 받지 못했습니다.', () => host.doc === d && !this.abort.signal.aborted && this.paper()));
    let made: { text: string; pages: number } | null = null;
    try {
      if (m && !gone())
        made = await m.makePaper({
          result: this.result!, rows, off: new Set(this.off), names: [this.file.name, d.name], when: this.when, mm: this.mm, faces: this.faces,
          fmt: () => host.fmt, summary: () => this.summary(), remarks: () => this.remarks(), ask: (k) => this.ask(k), picture: (k) => this.picture(k),
          gone, few: () => job.few, step: () => (job.done++, this.drawTools(true)),
        });
    } catch (e) {
      if (!gone()) host.toast(`파일로 내보내지 못했습니다: ${failReason(e)}`, 'error', 9000);
    }
    if (gone()) return;
    this.making = null;
    this.drawTools();
    if (made) await host.saveDxf({ text: made.text, tail: '-compare.pdf', type: 'application/pdf', notes: [`차이 보고서를 PDF로 저장했습니다: ${fmtCount(made.pages)}쪽.`] });
  }

  // ───────────────────────── 견주기 탭 ─────────────────────────

  private redraw(focus = false): void {
    const { d, host } = this;
    if (host.doc !== d) return;
    const held = !!document.activeElement?.closest('.panel-body') || (focus && document.activeElement === document.body);
    this.panel.show(d);
    // 누른 단추가 탭과 함께 사라졌다 — 새 탭으로
    if (held) document.getElementById(`tab-${d.panelTab}`)?.focus({ preventScroll: true });
  }

  private rows(): number[] {
    return this.result!.rows.flatMap((x, i) => (this.off.has(x.kind) ? [] : [i]));
  }

  private summary(): string[] {
    const { rows, same } = this.result!;
    const lost = rows.filter((x) => x.kind === 'unknown').length;
    const n = rows.length - lost;
    return [
      n ? `차이 ${fmtCount(n)}건을 찾았습니다.` : lost ? '견줄 수 있는 부품에서는 달라진 것이 없습니다.' : '달라진 것이 없습니다.',
      ...(same ? [`그대로인 부품은 ${fmtCount(same)}개입니다.`] : []),
      ...(lost ? [`견주지 못한 것이 ${fmtCount(lost)}건 있습니다.`] : []),
    ];
  }

  /** 두 파일을 어떻게 놓고 견줬는지 */
  private remarks(): string[] {
    const r = this.result!;
    const f = this.host.fmt;
    const [a, b] = r.units;
    const name = (u: string): string => (u === 'inch' ? 'in' : u === 'unknown' ? '모름' : u);
    const at = r.shift && `${f.posNum((r.shift.dist / this.mm) * f.factor, f.places)}${f.unit ? ` ${f.unit}` : ''}`;
    return [
      ...(r.shift ? [r.shift.angle > 0 ? `파일 전체가 ${at} 옮겨지고 ${f.posNum(r.shift.angle)}° 돌아가 있습니다. 그만큼 되돌려 놓고 견줬습니다.` : `파일 전체가 ${at} 옮겨져 있습니다. 그만큼 되돌려 놓고 견줬습니다.`] : []),
      ...(a !== b ? [`길이 단위가 다릅니다(앞 판 ${name(a)}, 지금 문서 ${name(b)}). 실제 크기로 바꿔 견줬습니다.`] : []),
      ...(a === 'unknown' || b === 'unknown' ? ['단위를 모르는 파일은 1을 1 mm로 보고 견줬습니다.'] : []),
      ...(r.partial ? ['한쪽 파일은 일부만 읽어, 읽지 못한 부품이 빠진 것이나 더해진 것으로 나올 수 있습니다.'] : []),
    ];
  }

  /** 단추들과, 종이를 만드는 중이면 나아간 만큼. step이면 그 수만 고친다 */
  private drawTools(step = false): void {
    const { host, tools, busy, result: r, making } = this;
    if (!tools) return;
    const said = (): string => `${fmtCount(making!.done)} / ${fmtCount(making!.total)}`;
    const bar = tools.querySelector('progress');
    if (step && making && bar) {
      bar.value = making.done;
      tools.querySelector('.cmp-made')!.textContent = said();
      return;
    }
    const button = (label: string, run: () => void): HTMLButtonElement => {
      const b = h('button', { type: 'button', class: 'btn small' }, label);
      b.addEventListener('click', run);
      return b;
    };
    const held = tools.contains(document.activeElement);
    const quit = (): void => {
      this.making = null;
      this.drawn(null);
      this.drawTools();
    };
    const enough = button('그림은 여기까지만 넣기', () => {
      making!.few = true;
      enough.disabled = true;
      this.drawn(null);
    });
    enough.disabled = !!making?.few;
    const cancel = button('보고서 만들기 취소', quit);
    const start = button('차이 보고서 PDF로 저장', () => void this.paper());
    tools.replaceChildren(
      ...(making
        ? [
            h('p', { class: 'cmp-making', role: 'status' }, h('span', {}, '차이 보고서를 만드는 중'), ' ', h('span', { class: 'cmp-made', 'aria-hidden': 'true' }, said())),
            h('progress', { class: 'cmp-bar', max: Math.max(1, making.total), value: making.done, 'aria-label': '차이 보고서를 만드는 중' }),
            h('div', { class: 'tree-tools' }, enough, cancel),
          ]
        : []),
      h(
        'div',
        { class: 'tree-tools' },
        busy ? null : button('다른 파일 고르기…', () => pickFile(this.body!, host.touch, (x) => void host.compare(x))),
        r && !making ? start : null,
        r?.rows.length ? button('차이 목록 CSV로 저장', () => void this.save()) : null,
        button(busy ? '취소' : '견주기 끄기', () => this.stop()),
      ),
    );
    // 누른 단추가 다른 것으로 바뀌었다. 낮은 화면에서 취소 단추가 칸 밖이면 보이게 굴린다
    if (held && making) cancel.focus();
    else if (held) start.focus({ preventScroll: true });
  }

  render(body: HTMLElement): void {
    const { d, busy, failed, result: r } = this;
    this.body = body;
    this.sized?.disconnect();
    this.sized?.observe(body);
    const status = h('p', { class: 'cmp-status', role: failed ? this.fresh && 'alert' : 'status', 'data-stage': busy?.stage ?? null });
    if (failed) status.append(...errorNodes(failed));
    else if (r) this.summary().forEach((t, i) => status.append(i ? ' ' : '', h('span', {}, t)));
    else status.append(busy!.stage);
    const notes = r ? [...this.remarks(), ...(r.layers ? [] : ['메모리가 모자라 앞 판의 형상을 3D에 겹쳐 그리지 못했습니다. 목록은 그대로 볼 수 있습니다.'])] : [];
    this.tools = h('div', {});
    this.drawTools();
    const line = (k: string, v: string): HTMLElement => h('div', { class: 'prop-row' }, h('dt', { class: 'k' }, k), fileSpan(v, 'v', v, 'dd'));
    body.append(
      section(
        '앞 판과 견주기',
        h('dl', {}, line('앞 판', this.file.name), line('지금 문서', d.name)),
        status,
        busy ? h('progress', { class: 'cmp-bar', max: 1, value: busy.fraction, 'aria-label': '앞 판과 견주기' }) : null,
        ...notes.map((t) => h('p', { class: 'hint', 'data-i18n-ui': '' }, t)),
        this.tools,
      ),
    );
    if (r?.rows.length) this.renderRows(body, r);
    if (!busy)
      body.append(
        section(
          '견주는 방법',
          ...METHODS.map(({ ko }) => h('p', { class: 'hint' }, ko)),
        ),
      );
  }

  private renderRows(body: HTMLElement, r: CompareDone): void {
    const { d, host } = this;
    const key = (k: RowKind): HTMLElement => {
      const { color, dash } = kindOf(k);
      return h('span', { class: 'cmp-key', 'aria-hidden': 'true', ...(color ? { style: `border-top: 4px ${dash ? 'dashed' : 'solid'} ${css(color)}` } : {}) });
    };
    const box = h('div', { class: 'cmp-list' });
    const list = (): void => {
      const row = (k: number): HTMLElement => {
        const x = r.rows[k]!;
        const b = h(
          'button',
          { type: 'button', class: 'cmp-row', 'data-row': k },
          key(x.kind),
          h('span', { class: 'cmp-what' }, rowKinds(x).join(' · ')),
          x.name ? fileSpan(x.name, 'cmp-name') : h('span', { class: 'cmp-name' }, '(이름 없음)'),
          // 치수 · 색 · 속성만 바뀐 줄은 무엇이 바뀌었는지 첫 것을
          x.kind === 'spec'
            ? h('small', {}, ...specNodes(x.spec![0]!, host.fmt, true), ...(x.spec!.length > 1 ? [' · ', detail('span', `외 ${fmtCount(x.spec!.length - 1)}개`)] : []))
            : h('small', {}, ...rowDetails(x, host.fmt, this.mm).slice(0, 2).flatMap((t, i) => [i ? ' · ' : null, detail('span', t)])),
        );
        b.addEventListener('click', (e) => {
          this.go(k, !(e.detail > 1));
          // 위의 세부가 길어져 밀려나도 누른 줄이 보이게
          this.toRow = true;
          this.follow();
        });
        return h('li', {}, b);
      };
      box.replaceChildren(...growList(d, this.shown, ROWS, this.rows(), h('ul', { role: 'list' }), row, (n) => `처음 ${fmtCount(n)}개만 보입니다.`));
      this.mark();
    };
    const legend = KINDS.flatMap(({ kind, label }) => {
      const n = r.rows.filter((x) => x.kind === kind).length;
      if (!n) return [];
      const cb = h('input', { type: 'checkbox' });
      cb.checked = !this.off.has(kind);
      cb.addEventListener('change', () => {
        if (cb.checked) this.off.delete(kind);
        else this.off.add(kind);
        const l = LAYERS.find((x) => x === kind);
        if (l && this.kept) host.viewer?.setItemVisible(idOf(l), cb.checked);
        if (this.at >= 0 && this.off.has(r.rows[this.at]!.kind)) this.drop();
        if (this.kept) host.applyLooks();
        list();
      });
      return [h('label', { class: 'cmp-opt' }, cb, key(kind), h('span', {}, label), h('span', { class: 'cmp-n' }, fmtCount(n)))];
    });
    const step = (label: string, by: 1 | -1): HTMLButtonElement => {
      const b = h('button', { type: 'button', class: `icon-btn ${by < 0 ? 'cmp-prev' : 'cmp-next'}`, title: label, 'aria-label': label });
      b.append(icon('chevronDown', 16));
      b.addEventListener('click', () => {
        const all = this.rows();
        if (!all.length) return;
        const i = this.here() ? all.indexOf(this.at) : -1;
        this.go(all[i < 0 ? (by > 0 ? 0 : all.length - 1) : (i + by + all.length) % all.length]!);
        this.reveal();
      });
      return b;
    };
    body.append(
      section('보일 것', ...legend),
      h('div', { class: 'cmp-nav', role: 'group', 'aria-label': '차이 오가기' }, step('이전 차이', -1), step('다음 차이', 1), h('span', { class: 'cmp-at', role: 'status' }), h('div', { class: 'cmp-here' })),
      section('차이', box),
    );
    list();
  }

  /** 앱이 고른 것을 바꾸지 않았는지(3D의 강조가 이 줄의 것 그대로인지) */
  private here(): boolean {
    return this.at >= 0 && this.host.hi === this.lit;
  }

  /** 지금 차이를 놓는다 */
  private drop(): void {
    const own = this.here();
    this.at = -1;
    if (!own) return;
    resetSelection(this.d);
    this.host.paint({});
    this.host.selectionChanged();
  }

  /** 지금 차이가 보이게 굴린다: 오가는 줄이 붙어 있으면(넓은 창) 목록의 그 줄, 아니면(휴대폰 시트) 세부가 있는 오가는 줄 */
  private reveal(): void {
    const nav = this.body?.querySelector<HTMLElement>('.cmp-nav');
    this.toRow = !nav || stuck(nav);
    if (nav && !this.toRow) this.bring(nav, true);
    else this.follow();
  }
  /** 지금 줄(달라진 면을 골랐으면 그 줄)이 보이게 */
  private follow(): void {
    this.bring(this.face >= 0 ? this.body?.querySelector('.cmp-face[aria-current]') : this.body?.querySelector('.cmp-row[aria-current]')?.parentElement);
  }

  /** 패널 본문만 굴려 el을 보이게 한다(top이면 맨 위로). 붙어 있는 오가는 줄에 가리지 않게 */
  private bring(el: Element | null | undefined, top = false): void {
    const body = this.body;
    if (!el || !body) return;
    const nav = body.querySelector<HTMLElement>('.cmp-nav');
    const [r, b] = [el.getBoundingClientRect(), body.getBoundingClientRect()];
    const over = r.top - b.top - (!top && nav && stuck(nav) ? nav.offsetHeight : 0);
    const under = r.bottom - b.bottom;
    if (top || over < 0) body.scrollTop += over;
    else if (under > 0) body.scrollTop += Math.min(over, under);
    this.put = body.scrollTop;
  }

  /** 줄 k 아래에 달라진 치수 · 색 · 속성과 달라진 면의 목록을 두고, 다른 줄의 것은 거둔다(k가 −1이면 모두). 이미 그린 것은 표시만 고친다 */
  private faceList(k: number): void {
    const body = this.body!;
    const r = k >= 0 ? this.result!.rows[k]! : null;
    const S = r?.spec ?? [];
    const x = this.faces.get(k);
    const keys = [S.length ? `${k}/spec` : '', r?.kind === 'changed' ? `${k}/${x ? 1 : 0}` : ''];
    for (const e of body.querySelectorAll<HTMLElement>('.cmp-faces')) if (!keys.includes(e.dataset.of!)) e.remove();
    let last = body.querySelector(`.cmp-row[data-row="${k}"]`);
    /** 목록 하나: 아직 없으면 만들어 앞의 것 아래에 */
    const list = (key: string, label: string, fill: (box: HTMLElement) => void): void => {
      if (!key || !last) return;
      let box = [...body.querySelectorAll<HTMLElement>('.cmp-faces')].find((e) => e.dataset.of === key);
      if (!box) {
        box = h('div', { class: 'cmp-faces', role: 'group', 'aria-label': label, 'data-of': key });
        last.after(box);
        this.sized?.observe(box);
        fill(box);
      }
      last = box;
    };
    const lines = (of: object, n: number, from: number, bits: (j: number) => (Node | string)[]): Node[] =>
      growList(of, this.grown, ROWS, Array.from({ length: n }, (_, j) => j), h('ul', { role: 'list' }), (j) => {
        const b = h('button', { type: 'button', class: 'cmp-face', 'data-face': from + j }, ...bits(j));
        b.addEventListener('click', (e) => this.toFace(from + j, !(e.detail > 1)));
        return h('li', {}, b);
      }, (m) => `처음 ${fmtCount(m)}개만 보입니다.`);
    list(keys[0]!, '달라진 치수·색·속성', (box) => box.append(...lines(S, S.length, 0, (j) => specNodes(S[j]!, this.host.fmt)), ...specNotes(S).map((t) => detail('p', t, 'hint'))));
    list(keys[1]!, '달라진 면', (box) => {
      if (!x) box.append(h('p', { class: 'hint' }, '달라진 면을 찾는 중'));
      else if (typeof x === 'string') box.append(h('p', { class: 'hint' }, x));
      else {
        const bits = (j: number): (Node | string)[] => faceBits(x.lines[j]!, this.host.fmt, this.mm).flatMap(([ko, v], i) => [h(i ? 'small' : 'b', {}, detail('span', ko), v ? ` ${v}` : ''), ' ']);
        if (x.lines.length) box.append(...lines(x, x.lines.length, S.length, bits));
        box.append(...faceNotes(x).map((t) => detail('p', t, 'hint')));
      }
    });
    for (const b of body.querySelectorAll<HTMLElement>('.cmp-face')) {
      if (Number(b.dataset.face) === this.face) b.setAttribute('aria-current', 'true');
      else b.removeAttribute('aria-current');
    }
  }

  /** 지금 차이의 표시만 다시 그린다(목록과 초점은 그대로). 고른 것이 바뀔 때마다 패널이 부른다 */
  mark(): void {
    const r = this.result;
    const nav = this.body?.querySelector<HTMLElement>('.cmp-nav');
    if (!r || !nav) return;
    const all = this.rows();
    const i = this.here() ? all.indexOf(this.at) : -1;
    if (i < 0 && this.faint >= 0) {
      this.plain();
      this.host.applyLooks();
    }
    // 알림 칸이라 글이 바뀔 때만 다시 쓴다(화면의 글은 브라우저가 옮겼을 수 있어 넣은 글과 견준다)
    const [count, now] = [nav.querySelector<HTMLElement>('.cmp-at')!, `${i < 0 ? '–' : fmtCount(i + 1)} / ${fmtCount(all.length)}`];
    if (count.dataset.at !== now) count.textContent = count.dataset.at = now;
    for (const b of this.body!.querySelectorAll<HTMLElement>('.cmp-row')) {
      if (i >= 0 && Number(b.dataset.row) === this.at) b.setAttribute('aria-current', 'true');
      else b.removeAttribute('aria-current');
    }
    const here = nav.querySelector('.cmp-here')!;
    const x = i < 0 ? null : r.rows[this.at]!;
    here.replaceChildren(
      ...(x
        ? [
            h('p', {}, h('b', {}, rowKinds(x).join(' · ')), ' ', x.name ? fileSpan(x.name) : h('span', {}, '(이름 없음)')),
            h('ul', {}, ...rowDetails(x, this.host.fmt, this.mm).map((t) => detail('li', t))),
          ]
        : [h('p', { class: 'hint' }, r.rows.some((y) => kindOf(y.kind).color) ? '차이를 누르면 그 자리로 갑니다. 3D 보기에서 색이 든 것을 눌러도 됩니다.' : '차이를 누르면 그 자리로 갑니다.')]),
    );
    this.faceList(i < 0 ? -1 : this.at);
    // 붙은 줄이 목록을 가리는 만큼 목록의 줄이 내려와 멈춘다. 세부가 길어 목록을 거의 다 덮으면 붙이지 않는다
    this.body!.style.setProperty('--cmp-nav', `${nav.offsetHeight}px`);
    nav.classList.toggle('is-tall', nav.offsetHeight * 2 > this.body!.clientHeight);
  }
}

/** 읽지 못한 까닭(조각마다 따로 옮긴다) */
class Failed extends Error {
  constructor(readonly parts: string[]) {
    super(parts.join(' '));
  }
}

/** 오가는 줄이 목록 위에 붙는 화면인지 */
const stuck = (nav: HTMLElement): boolean => getComputedStyle(nav).position === 'sticky';

/** 세부 글: 파일 이름 자리에 앱 글 「(이름 없음)」이 들 수 있다 */
const detail = (tag: 'span' | 'li' | 'p', t: string, cls?: string): HTMLElement => h(tag, { 'data-i18n-ui': '', class: cls }, t);

const section = (title: string, ...children: (HTMLElement | null)[]): HTMLElement =>
  h('section', { class: 'prop-group' }, h('h2', {}, title), ...children.filter((c): c is HTMLElement => !!c));

function refill<T>(set: Set<T>, list: readonly T[]): void {
  set.clear();
  for (const x of list) set.add(x);
}

const near = (a: CameraState, b: CameraState): boolean =>
  Math.abs(a.yaw - b.yaw) + Math.abs(a.pitch - b.pitch) < 1e-6 && Math.hypot(...a.target.map((v, i) => v - b.target[i]!)) + Math.abs(a.distance - b.distance) < 1e-6 * a.distance;

/** 덧그림 갈래 하나 → 뷰어 그물. 면이 없는 갈래는 넓이 0인 삼각형 하나로 범위만 알린다 */
function overlay(l: LayerKey, m: Layer, origin: readonly [number, number, number]): Mesh3d | null {
  if (!m.indices.length && !m.edges.length) return null;
  const c = kindOf(l).color!;
  const mesh: Mesh3d = { id: idOf(l), positions: m.positions, indices: m.indices, color: [c[0], c[1], c[2], l === 'removed' ? GHOST : 1], origin: [...origin], triangleEdges: false };
  if (!m.indices.length) {
    const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    m.edges.forEach((v, i) => {
      box[i % 3] = Math.min(box[i % 3]!, v);
      box[(i % 3) + 3] = Math.max(box[(i % 3) + 3]!, v);
    });
    mesh.positions = Float32Array.from(box);
    mesh.indices = Uint32Array.of(0, 1, 1);
  }
  if (m.edges.length) mesh.edges = m.edges;
  return mesh;
}
