/**
 * 열린 STEP 문서의 상태와 장면 meta(StepMeta) 읽기(순수, DOM 없음).
 * 워커에서 넘어온 meta는 구조적 복제를 거친 자료이므로 꼴을 하나씩 확인하며 읽는다.
 */
import type { CameraState, MeasureResult, Pick3d, Scene3d } from 'opencad-viewer3d';
import type { JoinedPart, StepHeader } from '../part21';
import type { StepProductProps } from '../props';
import type { StepEdgeTable, StepFaceTable, StepMeta, StepPmiPresentation, StepPmiSemantic, StepProductNode, StepSavedView } from '../scene';
import type { MeasureRecord } from './export';
import type { InterferenceResult } from './interference';
import type { EdgePick } from './edges';
import type { ExplodeTweaks } from './explodetweak';
import type { Picked, PickedMeasure } from './entpick';
import type { FacePick } from './faces';
import type { LockMeet, Refined, TrackMark } from './snap';
import { entityOf, joinedParts } from './entityid';
import { formatBytes, formatMs, fmtCount } from './format';
import { clipText } from './ftext';
import type { ParseResult, ParseSource, PropsProgress } from './protocol';
import { NO_LAYER, Visibility } from './visibility';

export type ProductNode = StepProductNode;
export type PanelTab = 'tree' | 'props' | 'layers' | 'pmi' | 'info';

/** 화면용 레이어(meta.layers) */
export interface DocLayer {
  name: string;
  description: string;
  /** 파일이 정한 처음 보이기 */
  visible: boolean;
  /** 그물·선 묶음 id */
  itemIds: string[];
}

/** 화면용 PMI(meta.pmi) */
export interface DocPmi {
  presentations: StepPmiPresentation[];
  semantic: StepPmiSemantic[];
  /** 저장된 보기 */
  views: StepSavedView[];
}

/** 면 고르기용 표(meta.faceKinds·faceTables·meshFaceTable) */
export interface FaceIndex {
  kinds: readonly string[];
  tables: StepFaceTable[];
  /** 그물 id → 표 번호 */
  tableOf: Map<string, number>;
  /** 555차: 이은 문서의 파일들(개체 번호를 그 파일의 번호로 — entityid.ts) */
  joined?: readonly JoinedPart[];
}

/** 모서리 고르기용 표(meta.edgeKinds·edgeTables·meshEdgeTable) */
export interface EdgeIndex {
  kinds: readonly string[];
  tables: StepEdgeTable[];
  /** 그물 id → 표 번호 */
  tableOf: Map<string, number>;
  /** 555차: 이은 문서의 파일들(개체 번호를 그 파일의 번호로 — entityid.ts) */
  joined?: readonly JoinedPart[];
}

/**
 * 닫힌 입체의 질량 속성(면 표 props) 적분 상태: 워커가 문서를 보인 뒤 따로 구한다(src/worker/parse.worker.ts).
 * - running: 구하는 중 — pending의 면 표는 값을 기다린다(물리 속성은 "계산 중")
 * - done: 다 구했다(또는 처음부터 장면에 들었다)
 * - stopped: 다른 파일을 여느라(또는 워커가 멈춰) 그만뒀다 — 남은 면 표는 화면용 삼각형으로 잰다
 */
export interface DocProps {
  state: 'running' | 'done' | 'stopped';
  /** 값을 기다리는 면 표 번호 */
  pending: Set<number>;
  /** 끝낸·모든 입체 수 */
  done: number;
  total: number;
  /** 시간 한도로 삼각형 값을 쓴 입체 수 */
  timedOut: number;
  /** 적분 시간(ms) */
  ms: number;
  /** 267차: stopped가 워커가 멈춰서(메모리 등 — 다른 파일을 열어서가 아니다) */
  broken?: boolean;
  /** 553차: 적분이 끝나거나 멈출 때 부른다(부품표 CSV가 기다린다) */
  ended?: () => void;
  /** 466차: 적분이 깨져(워커 소식 failed) 끝났다 — done이어도 값을 받지 못한 면 표는 pending에 남는다(그 입체는 화면용 삼각형 값, 속성 탭 안내) */
  failed?: boolean;
}

/** 고른 항목 묶음(레이어·PMI 목록에서 고른 것) */
export interface ItemSelection {
  ids: string[];
  label: string;
  /** 318차: 삼각형 범위로 칠한 묶음(의미 PMI 면·간섭 쌍) — 다시 삼각화하면 범위가 달라 carryDocState가 잇지 않는다 */
  ranges?: true;
  /** 541차: 바디 단위로 모은 묶음(이름표 「바디 N개」) — 보기 링크도 바디 낱말로 담는다 */
  bodies?: true;
}

/** 정보 탭·상태 막대에 쓰는 meta 요약 */
export interface StepInfo {
  schema: string[];
  header: StepHeader | null;
  /** 원래 파일의 길이 단위 이름(예: millimetre), 모르면 '' */
  lengthUnit: string;
  /** 520차: 519차 앞 판의 장면 단위(지금 단위와 다를 때만 — 단위 낱말 없는 옛 보기 링크 · 최근 문서 손질을 이 단위로 읽는다) */
  oldUnits?: 'mm' | 'inch' | 'm';
  entityCount: number | null;
  stats: StepMeta['stats'] | null;
  productCounts: StepMeta['productCounts'];
}

export interface StepDoc {
  readonly id: number;
  /** 파일 이름 */
  readonly name: string;
  /** 파일 크기(바이트) */
  readonly size: number;
  readonly scene: Scene3d;
  readonly products: ProductNode[];
  readonly info: StepInfo;
  /** 551차: 파일이 숨긴 형상(INVISIBILITY)도 그린 문서인지(scene.ts StepMeta.hiddenShown — 'all'이면 그린 것이 그것뿐), 아니면 없음 */
  readonly hiddenShown?: 'some' | 'all';
  /** 워커 안 해석 시간(ms) */
  readonly parseMs: number;
  /** 파일 고른 뒤 화면에 올라가기까지(ms) — 열기 끝에 채운다 */
  openMs: number;
  /** 펼친 제품 나무 마디 열쇠("0/2/1") */
  expanded: Set<string>;
  /** 나무에서 고른 마디 열쇠 */
  selKey: string | null;
  /** 3D에서 고른 것 */
  pick: Pick3d | null;
  /** 고른 몸체 하나(그물 id): 나무의 몸체 줄에서, 또는 몸체 단위로 3D에서(그때는 pick도) 골랐을 때 */
  body: string | null;
  /**
   * 두 점 측정 결과(tangentB = 둘째 점을 곡선 모서리 끝의 접선 잠금으로 찍었다 — 이름만 "접선 방향",
   * refinedA·refinedB = 그 점을 곡선 위로(true)·곡면 위로('face' — snap.ts refinedKind) 다듬어 찍었다 — 붙잡지 않은 점이면 "곡선 위 점"·"곡면 위 점",
   * trackA·trackB = 끌어온 축·첫 점 축 위 점으로 찍었다(snap.ts trackMark) — "끌어온 점에서 Z축", 모서리·면과 만나면 "… · 모서리 위"·"… · 면 위",
   * 끌어온 축끼리의 교차면 "끌어온 X축과 Y축의 교차", 첫 점 축이 모서리·면과 만나면 "X축 · 모서리 위"·"X축 · 면 위",
   * 나란함·수직에 true면 끌어온 점에서 모서리와 나란히·수직인 선 위 점으로 찍었다(snap.ts isTrackDir — "끌어온 점에서 모서리와 나란히"·"… 모서리에 수직"),
   * trackMeetA·trackMeetB = 그 선이 첫 점 축·첫 점의 나란함·다른 끌어온 점의 축·모서리·면과 만나는 점으로 찍었을 때의 이름(뷰어 조각 trackdir.ts guideSnapLabel —
   * "끌어온 점에서 모서리와 나란히 · X축 위"·"… · 모서리 위", 코어 0.29.0 trackDirs { meets }), 116차부터 첫 점에서 모서리에 수직인 방향 위 점으로 찍었을 때의
   * "모서리에 수직"도(코어 0.115.0 — 결과에는 snapB 'perpendicular'만이라 찍은 점의 perpendicularDir로 가른다),
   * lockMeetB = 잠근 선이 모서리와 만나는 점·면을 뚫는 점·끌어온 점의 축과 만나는 점으로 찍었다(snap.ts lockMeet) — "잠근 X축 · 모서리 위"·"잠근 X축 · 끌어온 점 Y축 위")
   */
  measure:
    | (MeasureResult & {
        tangentB?: boolean;
        refinedA?: Refined;
        refinedB?: Refined;
        trackA?: TrackMark | boolean;
        trackB?: TrackMark | boolean;
        trackMeetA?: string;
        trackMeetB?: string;
        lockMeetB?: LockMeet;
      })
    | null;
  panelTab: PanelTab;
  /** 레이어(없으면 빈 배열) */
  readonly layers: DocLayer[];
  readonly pmi: DocPmi;
  /** 면 표(없으면 null — 면 고르기를 못 한다) */
  readonly faces: FaceIndex | null;
  /** 모서리 표(없으면 null — 모서리 고르기를 못 한다) */
  readonly edges: EdgeIndex | null;
  /** 압축을 풀어 열었으면 그 내력 */
  readonly source: ParseSource | null;
  /** 보이기 상태(나무 눈 단추·레이어·PMI) */
  readonly vis: Visibility;
  /** 3D에서 고른 면 */
  face: FacePick | null;
  /** 3D에서 고른 모서리(면 고르기 중 모서리 가까이 눌렀을 때) */
  edge: EdgePick | null;
  /** 개체 측정: 누른 개체(0~2)와 두 개 사이 결과 */
  ent: { picks: Picked[]; result: PickedMeasure | null };
  /** 레이어·PMI 목록에서 고른 항목 */
  items: ItemSelection | null;
  /** 제품 나무 이름 거르기 */
  treeFilter: string;
  /** 제품 나무에 그리는 최대 줄 수 */
  treeLimit: number;
  /** 파일에 밀도가 없는 부품에 쓸 고른 재질 밀도(kg/m³), 안 골랐으면 null */
  density: number | null;
  /** 격리(이것만 보기·나머지 흐리게)한 것의 이름(격리 띠) */
  isoLabel?: string;
  /** 542차: 격리한 것을 무엇으로 골랐는지(나무 마디 열쇠 · 'part' · 'body') — 격리만 담은 보기 링크도 띠 이름이 센 단위로 담는다 */
  isoAs?: string;
  /** 격리의 "나머지 흐리게": 초점 항목(그 밖은 흐리고 고를 수 없다), 아니면 null */
  dim: Set<string> | null;
  /** 부품별 불투명도(그물·선 id → 0~1) */
  opacity: Map<string, number>;
  /** 분해 보기 0~1(0 = 제자리) */
  explode: number;
  /** 분해 손질(끌어 옮긴 부품의 덧이동 — 분해 조각 explodetweak.ts, 처음 끌거나 링크·저장에서 받을 때 만든다) */
  tweaks?: ExplodeTweaks;
  /** 최근 문서 항목 열쇠(파일 고르기·끌어다 놓기·최근 문서로 연 것 — 손질을 그 항목에 함께 남긴다) */
  recentKey?: string;
  /** 주소로 연 파일(?open=·주소로 열기)의 받은 주소 — 내보내기 메뉴 「파일 링크 복사」(opencad-site-kit/open-url openUrlLink). 다시 삼각화도 잇는다(carryDocState) */
  link?: string;
  /**
   * 연 원본 파일 — 내보내기 메뉴 「공유용 HTML로 저장」이 그대로 품는다(opencad-site-kit/share-html). 고르기·끌어 놓기·최근 문서·공유 받기·연결 프로그램·넣은 쪽이 넘긴 파일은
   * 그 File/Blob(바이트를 따로 들고 있지 않음), 예제·주소로 연 파일은 열 때 받은 바이트의 Blob(200 MB 넘는 주소 파일은 두지 않음 — 공유용 HTML 한도). 다시 삼각화도 잇는다
   */
  original?: Blob;
  /** 홈 뷰(처음 맞춘 보기 또는 "지금 보기를 홈으로") */
  home?: CameraState;
  /** 측정 기록(거리·고른 면 — CSV 복사용) */
  measureLog: MeasureRecord[];
  /**
   * 간섭 검사 상태·결과(돌린 적이 없으면 없음). phase 'volume' = 쌍은 찾았고(result) 겹친 부피를 구하는 중(done·total은 쌍 수),
   * stopped = 겹친 부피를 구하다 멈췄다(쌍 목록은 남는다)
   */
  interference?: { running: boolean; done: number; total: number; result?: InterferenceResult; error?: string; phase?: 'volume'; stopped?: boolean };
  /** 질량 속성 적분 상태 */
  readonly props: DocProps;
}

/** 제품 나무 기본 줄 수 제한(49차 — 나무는 보이는 줄만 DOM에 만들므로 3,000 → 50,000: 줄 목록의 메모리·목록 높이 한도) */
export const TREE_LIMIT = 50000;

let serial = 0;

export function createDoc(name: string, size: number, res: ParseResult): StepDoc {
  const products = stepProducts(res.scene);
  const layers = stepLayers(res.scene);
  const pmi = stepPmi(res.scene);
  return {
    id: ++serial,
    name,
    size,
    scene: res.scene,
    products,
    info: stepInfo(res.scene),
    hiddenShown: (res.scene.meta as { hiddenShown?: 'some' | 'all' } | undefined)?.hiddenShown,
    parseMs: res.ms,
    openMs: res.ms,
    expanded: defaultExpanded(products),
    selKey: null,
    pick: null,
    body: null,
    measure: null,
    panelTab: 'tree',
    layers,
    pmi,
    faces: stepFaceIndex(res.scene),
    edges: stepEdgeIndex(res.scene),
    source: res.source ?? null,
    vis: createVisibility(layers, pmi),
    face: null,
    edge: null,
    ent: { picks: [], result: null },
    items: null,
    treeFilter: '',
    treeLimit: TREE_LIMIT,
    density: null,
    dim: null,
    opacity: new Map(),
    explode: 0,
    measureLog: [],
    props: res.props
      ? { state: 'running', pending: new Set(res.props.tables), done: 0, total: res.props.solids, timedOut: 0, ms: 0 }
      : { state: 'done', pending: new Set(), done: 0, total: 0, timedOut: 0, ms: 0 },
  };
}

/**
 * 워커가 보낸 질량 속성 적분 소식을 문서에 넣는다: 값은 면 표(faces.tables[i].props)에, 기다리던 표에서 빼고,
 * 다 했으면 done(시간 한도 수는 정보 탭 통계에도), 'stopped'면 멈춤(남은 표는 삼각형 값)
 */
export function applyDocProps(d: StepDoc, u: PropsProgress | 'stopped', broken?: boolean): void {
  const st = d.props;
  if (st.state !== 'running') return;
  if (u === 'stopped') {
    st.state = 'stopped';
    // 267차: 워커가 멈춰 그만뒀으면 속성 탭 안내가 그 까닭(전에는 「다른 파일을 여느라」)
    if (broken) st.broken = true;
    st.ended?.();
    return;
  }
  for (const r of u.results) {
    const t = d.faces?.tables[r.table];
    if (t) t.props = r.props;
    st.pending.delete(r.table);
  }
  st.done = u.done;
  st.total = u.total;
  st.timedOut = u.timedOut;
  st.ms = u.ms;
  if (u.finished) {
    st.state = 'done';
    // 466차: 적분이 깨져 끝났으면 값을 받지 못한 표는 남긴다(고른 것에 그 입체가 있으면 속성 탭이 까닭을 알린다 — propsPendingFor)
    if (u.failed) st.failed = true;
    else st.pending.clear();
    if (d.info.stats && u.timedOut) d.info.stats.propsTimedOut = u.timedOut;
    st.ended?.();
  }
}

/** 고른 그물(null이면 모두) 가운데 질량 속성 값이 아직 없는(기다리거나 멈춘) 닫힌 입체가 있는지 */
export function propsPendingFor(d: Pick<StepDoc, 'props' | 'faces' | 'scene'>, ids: ReadonlySet<string> | null): boolean {
  const st = d.props;
  if (!st.pending.size || !d.faces) return false;
  for (const m of d.scene.meshes) {
    if (!m.closed || (ids && !ids.has(m.id))) continue;
    const ti = d.faces.tableOf.get(m.id);
    if (ti !== undefined && st.pending.has(ti)) return true;
  }
  return false;
}

/** 문서의 보이기 상태: 파일이 숨긴 레이어는 처음부터 끈다 */
export function createVisibility(layers: readonly DocLayer[], pmi: DocPmi): Visibility {
  const layersOf = new Map<string, number[]>();
  layers.forEach((l, i) => {
    for (const id of l.itemIds) layersOf.get(id)?.push(i) ?? layersOf.set(id, [i]);
  });
  const v = new Visibility(layersOf, new Set(pmi.presentations.map((p) => p.id)), layers.length > 0);
  layers.forEach((l, i) => {
    if (!l.visible) v.layerHidden.add(i);
  });
  return v;
}

/** 처음 펼침: 뿌리와 그 바로 아래(두 단계) — 몸체가 여럿인 뿌리 부품(부품 하나짜리 파일)은 몸체 줄까지 */
export function defaultExpanded(roots: readonly ProductNode[]): Set<string> {
  const exp = new Set<string>();
  roots.forEach((r, i) => {
    if (r.children.length || hasBodies(r)) exp.add(String(i));
    r.children.forEach((c, j) => {
      if (c.children.length && roots.length === 1) exp.add(`${i}/${j}`);
    });
  });
  return exp;
}

// ───────────────────────── meta 읽기 ─────────────────────────

/** meta.products를 안전하게 읽는다 */
export function stepProducts(scene: Scene3d): ProductNode[] {
  const p = (scene.meta as { products?: unknown } | undefined)?.products;
  if (!Array.isArray(p)) return [];
  const read = (x: unknown, depth: number): ProductNode | null => {
    if (!x || typeof x !== 'object' || depth > 64) return null;
    const o = x as Record<string, unknown>;
    const node: ProductNode = {
      name: String(o.name ?? ''),
      productId: String(o.productId ?? ''),
      meshIds: Array.isArray(o.meshIds) ? (o.meshIds as unknown[]).map(String) : [],
      children: [],
    };
    if (typeof o.instance === 'string' && o.instance) node.instance = o.instance;
    if (Array.isArray(o.lineIds) && o.lineIds.length) node.lineIds = (o.lineIds as unknown[]).map(String);
    if (typeof o.hidden === 'number') node.hidden = o.hidden;
    if (typeof o.def === 'number') node.def = o.def;
    if (Array.isArray(o.files) && o.files.length) node.files = o.files.map((x: { name?: unknown; at?: unknown } | null) => ({ name: String(x?.name ?? ''), ...(x?.at ? { at: String(x.at) } : {}) }));
    const props = readProps(o.props);
    if (props) node.props = props;
    if (Array.isArray(o.matrix) && o.matrix.length === 16 && o.matrix.every((v) => typeof v === 'number' && Number.isFinite(v))) node.matrix = o.matrix as number[];
    if (Array.isArray(o.children))
      for (const c of o.children) {
        const n = read(c, depth + 1);
        if (n) node.children.push(n);
      }
    return node;
  };
  return p.map((x) => read(x, 0)).filter((x): x is ProductNode => !!x);
}

const strList = (v: unknown): string[] => (Array.isArray(v) ? v.map((x) => String(x)) : []);

/** 제품 속성(meta.products[].props)을 꼴을 보며 읽는다 */
function readProps(v: unknown): StepProductProps | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const out: StepProductProps = {};
  for (const k of ['description', 'version', 'definition', 'material', 'densityText'] as const) if (typeof o[k] === 'string' && o[k]) out[k] = o[k] as string;
  if (typeof o.density === 'number' && o.density > 0 && Number.isFinite(o.density)) out.density = o.density;
  // 555차: 파일이 적은 형상 검증 값
  const check = o.check as StepProductProps['check'];
  if (check && typeof check === 'object') out.check = check;
  if (Array.isArray(o.items)) {
    const items = o.items.filter((x): x is [string, string] => Array.isArray(x) && x.length === 2).map(([a, b]) => [String(a), String(b)] as [string, string]);
    if (items.length) out.items = items;
  }
  return Object.keys(out).length ? out : null;
}

/** meta.layers를 안전하게 읽는다 */
export function stepLayers(scene: Scene3d): DocLayer[] {
  const l = (scene.meta as { layers?: unknown } | undefined)?.layers;
  if (!Array.isArray(l)) return [];
  return l
    .filter((x): x is Record<string, unknown> => !!x && typeof x === 'object')
    .map((x) => ({
      name: String(x.name ?? ''),
      description: typeof x.description === 'string' ? x.description : '',
      visible: x.visible !== false,
      itemIds: [...strList(x.meshIds), ...strList(x.lineIds)],
    }));
}

/** meta.pmi를 안전하게 읽는다 */
export function stepPmi(scene: Scene3d): DocPmi {
  const p = (scene.meta as { pmi?: unknown } | undefined)?.pmi as Record<string, unknown> | undefined;
  if (!p || typeof p !== 'object') return { presentations: [], semantic: [], views: [] };
  const rec = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object') : []);
  const joined = joinedParts(scene);
  const presentations: StepPmiPresentation[] = rec(p.presentations).map((x) => {
    const o: StepPmiPresentation = { id: String(x.id ?? ''), name: String(x.name ?? ''), type: String(x.type ?? ''), ...entityOf(joined, Number(x.stepId) || 0) };
    if (typeof x.plane === 'string' && x.plane) o.plane = x.plane;
    if (typeof x.model === 'string' && x.model) o.model = x.model;
    return o;
  });
  const semantic: StepPmiSemantic[] = rec(p.semantic).map((x) => {
    const o: StepPmiSemantic = {
      kind: x.kind === 'tolerance' || x.kind === 'datum' ? x.kind : 'dimension',
      type: String(x.type ?? ''),
      name: String(x.name ?? ''),
      value: String(x.value ?? ''),
      ...entityOf(joined, Number(x.stepId) || 0),
    };
    if (Array.isArray(x.faces) && x.faces.length) o.faces = x.faces.map(Number).filter((n) => n > 0);
    return o;
  });
  const v3 = (v: unknown): [number, number, number] | null => (Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === 'number' && Number.isFinite(n)) ? (v as [number, number, number]) : null);
  const views: StepSavedView[] = [];
  for (const x of rec(p.views)) {
    const target = v3(x.target);
    const dir = v3(x.dir);
    const up = v3(x.up);
    if (!target || !dir || !up) continue;
    const view: StepSavedView = {
      id: Number(x.id) || 0,
      name: String(x.name ?? ''),
      target,
      dir,
      up,
      distance: Number(x.distance) || 0,
      projection: x.projection === 'perspective' ? 'perspective' : 'orthographic',
      width: Number(x.width) || 0,
      height: Number(x.height) || 0,
    };
    if (Array.isArray(x.pmiIds) && x.pmiIds.length) view.pmiIds = x.pmiIds.map(String);
    views.push(view);
  }
  return { presentations, semantic, views };
}

/** meta의 면 표를 읽는다(꼴이 맞지 않으면 null) */
export function stepFaceIndex(scene: Scene3d): FaceIndex | null {
  const m = (scene.meta ?? {}) as Record<string, unknown>;
  const kinds = m.faceKinds;
  const tables = m.faceTables;
  const mt = m.meshFaceTable;
  if (!Array.isArray(kinds) || !Array.isArray(tables) || !(mt instanceof Int32Array)) return null;
  const ok = (t: unknown): t is StepFaceTable =>
    !!t && typeof t === 'object' && (t as StepFaceTable).triStart instanceof Uint32Array && (t as StepFaceTable).kinds instanceof Uint8Array && (t as StepFaceTable).params instanceof Float64Array && (t as StepFaceTable).stepIds instanceof Uint32Array;
  if (!tables.every(ok)) return null;
  const tableOf = new Map<string, number>();
  scene.meshes.forEach((mesh, i) => {
    const t = mt[i] ?? -1;
    if (t >= 0 && t < tables.length) tableOf.set(mesh.id, t);
  });
  const joined = joinedParts(scene);
  return { kinds: kinds.map(String), tables, tableOf, ...(joined ? { joined } : {}) };
}
/** meta의 모서리 표를 읽는다(꼴이 맞지 않으면 null) */
export function stepEdgeIndex(scene: Scene3d): EdgeIndex | null {
  const m = (scene.meta ?? {}) as Record<string, unknown>;
  const kinds = m.edgeKinds;
  const tables = m.edgeTables;
  const mt = m.meshEdgeTable;
  if (!Array.isArray(kinds) || !Array.isArray(tables) || !(mt instanceof Int32Array)) return null;
  const ok = (t: unknown): t is StepEdgeTable =>
    !!t && typeof t === 'object' && (t as StepEdgeTable).segStart instanceof Uint32Array && (t as StepEdgeTable).kinds instanceof Uint8Array && (t as StepEdgeTable).params instanceof Float64Array && (t as StepEdgeTable).length instanceof Float64Array;
  if (!tables.every(ok)) return null;
  const tableOf = new Map<string, number>();
  scene.meshes.forEach((mesh, i) => {
    const t = mt[i] ?? -1;
    if (t >= 0 && t < tables.length) tableOf.set(mesh.id, t);
  });
  const joined = joinedParts(scene);
  return { kinds: kinds.map(String), tables, tableOf, ...(joined ? { joined } : {}) };
}
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const numOrNull = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** meta의 머리·단위·통계 */
export function stepInfo(scene: Scene3d): StepInfo {
  const m = (scene.meta ?? {}) as Record<string, unknown>;
  const h = m.header as Record<string, unknown> | undefined;
  const header: StepHeader | null =
    h && typeof h === 'object'
      ? {
          description: strList(h.description),
          implementationLevel: str(h.implementationLevel),
          name: str(h.name),
          timeStamp: str(h.timeStamp),
          author: strList(h.author),
          organization: strList(h.organization),
          preprocessorVersion: str(h.preprocessorVersion),
          originatingSystem: str(h.originatingSystem),
          authorization: str(h.authorization),
          schemas: strList(h.schemas),
        }
      : null;
  const s = m.stats as Record<string, unknown> | undefined;
  const stats: StepMeta['stats'] | null =
    s && typeof s === 'object'
      ? {
          solids: numOrNull(s.solids) ?? 0,
          faces: numOrNull(s.faces) ?? 0,
          failedFaces: numOrNull(s.failedFaces) ?? 0,
          triangles: numOrNull(s.triangles) ?? 0,
          instances: numOrNull(s.instances) ?? 0,
          parseMs: numOrNull(s.parseMs) ?? 0,
          meshMs: numOrNull(s.meshMs) ?? 0,
          totalMs: numOrNull(s.totalMs) ?? 0,
        }
      : null;
  const productCounts = Array.isArray(m.productCounts)
    ? (m.productCounts as unknown[])
        .filter((x): x is Record<string, unknown> => !!x && typeof x === 'object')
        .map((x) => ({ name: String(x.name ?? ''), productId: String(x.productId ?? ''), instances: numOrNull(x.instances) ?? 0 }))
    : [];
  return {
    schema: strList(m.schema),
    header,
    lengthUnit: str(m.lengthUnit),
    ...(m.oldUnits === 'mm' || m.oldUnits === 'inch' || m.oldUnits === 'm' ? { oldUnits: m.oldUnits } : {}),
    entityCount: numOrNull(m.entityCount),
    stats,
    productCounts,
  };
}

/** STEP 스키마 이름 → 짧은 이름(AP203·AP214·AP242), 모르면 { } 앞부분 */
export function stepSchemaLabel(schema: string): string {
  const s = schema.toUpperCase().trim();
  if (s.startsWith('AUTOMOTIVE_DESIGN')) return 'AP214';
  if (s.startsWith('CONFIG_CONTROL_DESIGN') || s.startsWith('AP203')) return 'AP203';
  if (s.startsWith('AP242')) return 'AP242';
  if (s.startsWith('AP214')) return 'AP214';
  if (s.startsWith('AP238') || s.startsWith('INTEGRATED_CNC_SCHEMA')) return 'AP238';
  if (s.startsWith('AP209') || s.startsWith('STRUCTURAL_ANALYSIS_DESIGN')) return 'AP209';
  return schema.replace(/\s*\{.*$/, '').trim();
}

/** 스키마 목록 → "AP214"(여럿이면 쉼표) */
export function schemaSummary(schemas: readonly string[]): string {
  return [...new Set(schemas.map(stepSchemaLabel).filter(Boolean))].join(', ');
}

/** 장면 단위 → 글 */
export function unitLabel(u: Scene3d['units']): string {
  return u === 'mm' ? 'mm' : u === 'inch' ? 'in' : u === 'm' ? 'm' : '';
}

/**
 * 300차(INP — 같은 값 다시 셈): 그물 목록·제품 나무는 문서를 만든 뒤 바뀌지 않는다 — 셈을 그 목록·나무마다 쥔다. 전에는 상태 막대(docStatus)를
 * 그릴 때마다(올리기 걸음·고르기·측정마다) 그물 수·마디 수만큼 다시 훑었다(부품 1만 꼴에서 그림마다 약 1 ms, 올리기 걸음마다 쌓임)
 */
const counted = new WeakMap<object, { triangles: number; meshes: number }>();
const parts = new WeakMap<object, number>();

/** 장면 크기 요약 */
export function sceneCounts(s: Scene3d): { triangles: number; meshes: number } {
  const hit = counted.get(s.meshes);
  if (hit) return hit;
  let triangles = 0;
  for (const m of s.meshes) triangles += (m.indices ? m.indices.length : m.positions.length / 3) / 3;
  const c = { triangles: Math.round(triangles), meshes: s.meshes.length };
  counted.set(s.meshes, c);
  return c;
}

// ───────────────────────── 제품 나무 ─────────────────────────

/**
 * 목록을 끝에 하나씩 붙인다 — 펼침 인자(`out.push(...list)`)는 인자 수가 엔진 한도(Safari 65,536 · V8은 호출 쌓기 —
 * 25만이면 넘침)를 넘으면 RangeError라, 그물이 수만 개 든 마디(구조 없는 파일의 뿌리 · MAPPED_ITEM 자리)에서 멈췄다(395차)
 */
export function pushAll<T>(out: T[], list: readonly T[]): T[] {
  for (const v of list) out.push(v);
  return out;
}

/** 마디와 그 아래 모든 그물 id */
export function subtreeMeshIds(n: ProductNode, out: string[] = []): string[] {
  pushAll(out, n.meshIds);
  for (const c of n.children) subtreeMeshIds(c, out);
  return out;
}

/** 마디와 그 아래 모든 그물·선 묶음 id */
export function subtreeItemIds(n: ProductNode, out: string[] = []): string[] {
  pushAll(out, n.meshIds);
  if (n.lineIds) pushAll(out, n.lineIds);
  for (const c of n.children) subtreeItemIds(c, out);
  return out;
}

/** 그물(또는 선 묶음) id가 든 첫 마디의 경로 열쇠("0/2/1") */
export function productKeyOf(nodes: readonly ProductNode[], meshId: string, prefix = ''): string | null {
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i]!;
    const key = prefix ? `${prefix}/${i}` : String(i);
    if (n.meshIds.includes(meshId) || n.lineIds?.includes(meshId)) return key;
    const k = productKeyOf(n.children, meshId, key);
    if (k) return k;
  }
  return null;
}

/** 경로 열쇠로 마디 찾기 */
export function productAt(nodes: readonly ProductNode[], key: string): ProductNode | null {
  if (!key) return null;
  let list = nodes;
  let node: ProductNode | null = null;
  for (const part of key.split('/')) {
    if (!/^\d+$/.test(part)) return null;
    node = list[Number(part)] ?? null;
    if (!node) return null;
    list = node.children;
  }
  return node;
}

/**
 * 고른 것의 그물 id("고른 부품 보기"·두 번 누르기 확대에 쓴다):
 * 나무 마디를 골랐으면 그 아래 모두, 아니면 3D에서 고른 그물 하나, 없으면 빈 배열.
 */
export function selectionMeshIds(d: Pick<StepDoc, 'products' | 'selKey' | 'pick'> & { body?: string | null }): string[] {
  const node = d.selKey ? productAt(d.products, d.selKey) : null;
  if (node) return subtreeMeshIds(node);
  // 윤곽선(모서리)을 골랐어도 그 그물
  if (d.pick?.kind === 'mesh' || d.pick?.kind === 'edge') return [d.pick.id];
  return d.body ? [d.body] : [];
}

/**
 * 고른 것의 모든 항목 id(맞춰 보기용): 나무 마디면 그 아래 그물·선 모두, 레이어·PMI에서 골랐으면 그 항목들,
 * 아니면 3D에서 고른 항목 하나(나무 몸체 줄에서 고른 몸체).
 */
export function selectionItemIds(d: Pick<StepDoc, 'products' | 'selKey' | 'pick' | 'items'> & { body?: string | null }): string[] {
  const node = d.selKey ? productAt(d.products, d.selKey) : null;
  if (node) return subtreeItemIds(node);
  if (d.items) return d.items.ids;
  if (d.pick) return [d.pick.id];
  return d.body ? [d.body] : [];
}

/**
 * 고른 몸체 하나: 나무 몸체 줄에서 고른 것(입체·선 형상), 또는 마디·묶음 없이 3D에서 고른 그물·선 형상(몸체 단위로 누름), 아니면 null.
 * 나무에 없는 표현 PMI 선을 누른 것도 돌려주지만 나무에는 그 줄이 없다
 */
export function selectedBody(d: Pick<StepDoc, 'selKey' | 'items' | 'pick'> & { body?: string | null }): string | null {
  if (d.selKey || d.items) return null;
  if (d.pick) return d.pick.id;
  return d.body ?? null;
}

/**
 * 반투명 보기인지: 사용자가 부품 불투명도를 낮췄거나(불투명도 메뉴 — 1 미만만 남는다) 나머지 흐리게 중이다. 그동안 앱의 누르기·측정은
 * 반투명 그물의 면을 지나 그 뒤 불투명 면을 고른다(코어 0.23.0 throughTranslucent — 뒤에 불투명 면이 없으면 예전처럼 반투명 면, 흐린 부품은 원래 고르지 않는다).
 * 그 밖에는 앞 면을 고른다(파일이 정한 투명 색만 있는 문서도 그대로).
 * 66차: looks.ts에서 옮겼다(첫 화면은 이것만 쓰고 겉모습 걸기 LookSync는 뷰어 조각에서 — looks.ts가 다시 내보낸다)
 */
export function translucentView(inp: { opacity: ReadonlyMap<string, number>; dim: ReadonlySet<string> | null } | null): boolean {
  return !!inp && (inp.opacity.size > 0 || !!inp.dim);
}

/** 고르기를 모두 푼다(나무 마디·3D·몸체·묶음·면·모서리) */
export function resetSelection(d: StepDoc): void {
  d.selKey = d.pick = d.body = d.items = d.face = d.edge = null;
}

/**
 * 마디에 바로 놓인 형상 항목(몸체 줄 차례): 입체(meshIds) 다음 선 형상(lineIds — 와이어프레임 곡선·점 묶음).
 * 몸체 줄 열쇠·보기 링크 몸체 낱말의 차례("0/2.3")가 이 차례다
 */
export const nodeItems = (n: ProductNode): string[] => (n.lineIds?.length ? [...n.meshIds, ...n.lineIds] : n.meshIds);

/** 551차: 파일이 숨겼지만 그린 그물 · 선 · 점 묶음의 id인지(scene.ts — step-h1 · step-line-h2) */
export const isFileHiddenId = (id: string): boolean => /-h\d+$/.test(id);

/**
 * 553차: 보기 링크의 바디 · 레이어 번호를 셀 때 뺄 형상 — 숨긴 형상도 보이게 연 문서면 파일이 숨긴 것(받는 쪽은 숨긴 채 연다).
 * 모두 숨긴 파일('all')은 받는 쪽도 다 보이게 열어 빼지 않는다
 */
export const fileSkip = (d: Pick<StepDoc, 'hiddenShown'>): ((id: string) => boolean) | undefined => (d.hiddenShown === 'some' ? isFileHiddenId : undefined);

/** 553차: 파일대로 열면 있는 레이어의 번호(숨긴 형상만 든 레이어는 그때 없다) — 링크의 레이어 번호는 이 목록의 차례 */
export function fileLayers(d: Pick<StepDoc, 'hiddenShown' | 'layers'>): number[] {
  const skip = fileSkip(d);
  return d.layers.flatMap((l, i) => (skip && l.itemIds.every(skip) ? [] : [i]));
}

/** 나무에 몸체 줄을 둘 부품: 바로 놓인 형상(입체·선 형상)이 둘 이상 */
export const hasBodies = (n: ProductNode): boolean => n.meshIds.length + (n.lineIds?.length ?? 0) > 1;

/**
 * 몸체(형상 항목)의 파일 이름: 그물 이름 "부품 / 항목"의 항목, 선 형상(wire)은 그 표현 이름(부품 이름과 같으면 없음), 이름이 없으면 ''
 */
export function bodyName(node: ProductNode, item: { name?: string } | undefined, wire = false): string {
  const pre = `${node.name} / `;
  if (item?.name?.startsWith(pre)) return item.name.slice(pre.length);
  return wire && item?.name && item.name !== node.name ? item.name : '';
}

/** 장면 묶음의 종류 */
export type ItemKind = 'mesh' | 'line' | 'point';
type SceneItem = Scene3d['meshes'][number] | Scene3d['lines'][number] | NonNullable<Scene3d['points']>[number];
const meshMaps = new WeakMap<Scene3d, Map<string, Scene3d['meshes'][number]>>();
const itemMaps = new WeakMap<Scene3d, Map<string, [SceneItem, ItemKind]>>();
/** 그물 id → 그물(장면마다 한 번 만든다 — 큰 나무에서 줄마다 찾지 않게) */
export function meshById(scene: Scene3d, id: string): Scene3d['meshes'][number] | undefined {
  let m = meshMaps.get(scene);
  if (!m) meshMaps.set(scene, (m = new Map(scene.meshes.map((x) => [x.id, x]))));
  return m.get(id);
}
/** 묶음 id → 그물·선·점 묶음과 그 종류(장면마다 한 번 만든다) */
export function itemById(scene: Scene3d, id: string): [SceneItem, ItemKind] | undefined {
  let m = itemMaps.get(scene);
  if (!m) {
    m = new Map();
    for (const x of scene.meshes) m.set(x.id, [x, 'mesh']);
    for (const x of scene.lines) m.set(x.id, [x, 'line']);
    for (const x of scene.points ?? []) m.set(x.id, [x, 'point']);
    itemMaps.set(scene, m);
  }
  return m.get(id);
}

/** 선 형상 몸체 줄의 이름: 표현 이름, 없으면 "선 형상 2"·"점 형상 3"(마디 선 형상 차례 — 1부터) */
export function wireLabel(node: ProductNode, item: { name?: string } | undefined, kind: ItemKind | undefined, j: number): string {
  return bodyName(node, item, true) || `${kind === 'point' ? '점 형상' : '선 형상'} ${j}`;
}

/**
 * 고르기 단위(도구 막대 "고르기" 메뉴): 부품 = 형상이 놓인 나무 마디(그 아래 형상) 통째, 몸체 = 형상 항목 하나
 * (MANIFOLD_SOLID_BREP·BREP_WITH_VOIDS·면 모형 등 — 해석기가 항목마다 그물 하나를 만든다), 면 = B-rep 면·모서리(면 고르기)
 */
export type PickUnit = 'part' | 'body' | 'face';

/**
 * 누른 항목 id → 그 단위로 고를 항목 id: 몸체는 그것 하나, 부품은 그 항목이 바로 놓인 마디 아래 모두(나무에서 그 마디를 고른 것과 같다).
 * 나무에 없는 항목(표현 PMI 선 등)은 그것 하나
 */
export function unitItemIds(roots: readonly ProductNode[], id: string, unit: PickUnit): string[] {
  if (unit === 'body') return [id];
  const key = productKeyOf(roots, id);
  const node = key ? productAt(roots, key) : null;
  return node ? subtreeItemIds(node) : [id];
}

/**
 * 몸체 이름(id = 그물·선·점 묶음): 형상 항목에 이름이 있으면 그물 이름("부품 / 항목") 그대로, 없으면(그물 이름 = 부품 이름) 형상 항목이 여럿인 부품에서
 * "부품 · 몸체 2"(나무 마디의 입체 차례). 선 형상은 형상 항목이 여럿인 부품에서 "부품 / 표현 이름" 또는 "부품 · 선 형상 1"(마디 선 형상 차례).
 * file은 파일 글 조각(부품·항목 이름)에 씌울 것(59차 — 화면 글과 섞이는 곳은 ftext.ts isolateText로 방향을 가두고 번역층을 비킨다)
 */
export function bodyTitle(roots: readonly ProductNode[], scene: Scene3d, id: string, file: (s: string) => string = (s) => s): string {
  const found = itemById(scene, id);
  const name = file(found?.[0].name ?? id);
  const key = productKeyOf(roots, id);
  const node = key ? productAt(roots, key) : null;
  if (!node || !hasBodies(node)) return name;
  const i = node.meshIds.indexOf(id);
  if (i >= 0) return (found?.[0].name ?? id) !== node.name ? name : `${name} · 바디 ${i + 1}`;
  const j = node.lineIds?.indexOf(id) ?? -1;
  if (j < 0) return name;
  const own = bodyName(node, found?.[0], true);
  return own ? `${file(node.name)} / ${file(own)}` : `${file(node.name)} · ${wireLabel(node, undefined, found?.[1], j + 1)}`;
}

/**
 * 여러 개 고르기 한 번: 지금 고른 것(cur)에 ids를 더하고, 이미 모두 들어 있으면 뺀다. 고른 차례를 지킨다(먼저 고른 것 앞)
 */
export function toggledItems(cur: readonly string[], ids: readonly string[]): string[] {
  const set = new Set(cur);
  const all = ids.every((id) => set.has(id));
  for (const id of ids) {
    if (all) set.delete(id);
    else set.add(id);
  }
  const had = new Set(cur);
  return [...cur.filter((id) => set.has(id)), ...ids.filter((id) => set.has(id) && !had.has(id))];
}

/**
 * 540차: 여러 개 고르기로 남은 것이 부품 하나(형상이 바로 놓인 마디 아래 모두)면 그 마디 열쇠, 바디 하나면 그 바디 — 나무 · 3D에서 그것만 고른 것과 같다.
 * 그 밖(여럿 · 표현 PMI)은 null. 바디 단위의 하나는 부품에 바디가 하나뿐이어도 바디다
 */
export function lonePick(roots: readonly ProductNode[], ids: readonly string[], unit: PickUnit): { selKey: string } | { body: string } | null {
  const key = ids.length ? productKeyOf(roots, ids[0]!) : null;
  if (!key) return null;
  const all = new Set(unit === 'body' ? [] : unitItemIds(roots, ids[0]!, 'part'));
  if (all.size === ids.length && ids.every((id) => all.has(id))) return { selKey: key };
  return ids.length === 1 ? { body: ids[0]! } : null;
}

/**
 * 여러 개 고른 항목의 이름표: 서로 다른 부품 자리(형상이 바로 놓인 마디) 수 — "부품 3개", 몸체 단위면 항목 수 — "몸체 3개".
 * 부품 단위라도 나무 몸체 줄로 부품의 일부 몸체만 골랐으면 그것은 몸체로 센다 — "부품 2개 · 몸체 1개".
 * 539차: 표현 PMI(pmi — 나무에 없음)는 부품 · 바디가 아니라 PMI로 센다 — "부품 1개 · PMI 2개"(전에는 PMI 둘이 "부품 2개")
 */
export function multiLabel(roots: readonly ProductNode[], ids: readonly string[], unit: PickUnit = 'part', pmi?: ReadonlySet<string>): string {
  const own = pmi ? ids.filter((id) => !pmi.has(id)) : ids;
  const n = ids.length - own.length;
  if (n) return `${own.length ? `${multiLabel(roots, own, unit)} · ` : ''}PMI ${fmtCount(n)}개`;
  // 353차(숫자 꼴 ①④): 수는 셈 수 꼴 — 아래 띠가 같은 줄에 「· 1,008개」(fmtCount)를 붙여 「바디 1008개 · 1,008개」였다
  if (unit === 'body') return `바디 ${fmtCount(ids.length)}개`;
  const owner = new Map<string, [string, number]>();
  const walk = (l: readonly ProductNode[], prefix: string) =>
    l.forEach((n, i) => {
      const key = prefix ? `${prefix}/${i}` : String(i);
      const own = n.meshIds.length + (n.lineIds?.length ?? 0);
      for (const id of n.meshIds) owner.set(id, [key, own]);
      for (const id of n.lineIds ?? []) owner.set(id, [key, own]);
      walk(n.children, key);
    });
  walk(roots, '');
  const groups = new Map<string, [number, number]>();
  for (const id of ids) {
    const [k, own] = owner.get(id) ?? [id, 1];
    const g = groups.get(k);
    if (g) g[0]++;
    else groups.set(k, [1, own]);
  }
  let parts = 0;
  let bodies = 0;
  for (const [n, own] of groups.values())
    if (n >= own) parts++;
    else bodies += n;
  return bodies ? (parts ? `부품 ${fmtCount(parts)}개 · 바디 ${fmtCount(bodies)}개` : `바디 ${fmtCount(bodies)}개`) : `부품 ${fmtCount(parts)}개`;
}

/** 형상이 바로 놓인 마디(부품 자리) 수 */
export function partCount(nodes: readonly ProductNode[]): number {
  const hit = parts.get(nodes);
  if (hit !== undefined) return hit;
  let n = 0;
  const walk = (list: readonly ProductNode[]) => {
    for (const x of list) {
      if (x.meshIds.length || x.lineIds?.length) n++;
      walk(x.children);
    }
  };
  walk(nodes);
  parts.set(nodes, n);
  return n;
}

/** 제품(이름·번호)별 인스턴스 수 */
export function instanceCounts(info: StepInfo): Map<string, number> {
  const out = new Map<string, number>();
  for (const c of info.productCounts) {
    const k = productCountKey(c.name, c.productId);
    out.set(k, (out.get(k) ?? 0) + c.instances);
  }
  return out;
}

export function productCountKey(name: string, productId: string): string {
  return `${productId}\u0000${name}`;
}

// ───────────────────────── 상태 막대 ─────────────────────────

export interface StatusItem {
  text: string;
  title?: string;
}

/** 상태 막대 왼쪽: 형식·스키마·단위·파일 크기·삼각형·부품 수·읽은 시간 */
export function docStatus(d: StepDoc): StatusItem[] {
  const items: StatusItem[] = [{ text: 'STEP', title: 'ISO 10303-21 교환 구조' }];
  // 262차: 모르는 스키마 이름·스키마 목록·길이 단위 이름(CONVERSION_BASED_UNIT)은 파일 글 — 길이 한도·제어 문자 기호(ftext.ts clipText — 전에는 수만 자가 칸·말풍선에 그대로 들었다)
  const schema = clipText(schemaSummary(d.info.schema));
  if (schema) items.push({ text: schema, title: `FILE_SCHEMA: ${clipText(d.info.schema.join(', '))}` });
  const u = unitLabel(d.scene.units);
  items.push({ text: u ? `단위 ${u}` : '단위 모름', title: d.info.lengthUnit ? `파일 길이 단위: ${clipText(d.info.lengthUnit)}` : '파일에 길이 단위가 없습니다' });
  items.push({ text: formatBytes(d.size), title: `파일 크기 ${fmtCount(d.size)} 바이트` });
  const c = sceneCounts(d.scene);
  items.push({ text: `삼각형 ${fmtCount(c.triangles)}`, title: `메시 ${fmtCount(c.meshes)}개` });
  items.push({ text: `부품 ${fmtCount(partCount(d.products))}`, title: `제품 ${fmtCount(d.info.productCounts.length)}종, 놓인 형상 ${fmtCount(c.meshes)}개` });
  const st = d.info.stats;
  items.push({
    // NC·SKP 앱과 같게 워커 해석 시간을 보인다(화면에 올라가기까지는 말풍선과 정보 탭에)
    text: `읽기 ${formatMs(d.parseMs)}`,
    title: `${st ? `해석 ${formatMs(st.parseMs)} · 삼각화 ${formatMs(st.meshMs)} · ` : ''}워커 전체 ${formatMs(d.parseMs)} · 화면까지 ${formatMs(d.openMs)}`,
  });
  return items;
}

/** 다시 삼각화한 문서에 앞 문서의 상태(펼침·고르기·보이기·격리·밀도·홈 뷰·측정 기록·패널 탭)를 옮긴다 — 그물 id·나무 열쇠는 해석 순서가 같아 그대로다 */
export function carryDocState(from: StepDoc, to: StepDoc): void {
  to.expanded = new Set(from.expanded);
  to.selKey = from.selKey && productAt(to.products, from.selKey) ? from.selKey : null;
  // 고른 몸체(나무 몸체 줄·몸체 단위 3D 고르기 — 입체·선 형상)는 몸체로 잇는다(3D에서 누른 점은 새 삼각형에 맞지 않아 버린다)
  const body = selectedBody(from);
  if (!to.selKey && body && itemById(to.scene, body) && !to.vis.pmiIds.has(body)) to.body = body;
  to.panelTab = from.panelTab;
  to.treeFilter = from.treeFilter;
  to.density = from.density;
  if (from.home) to.home = from.home;
  to.measureLog = from.measureLog;
  if (from.isoLabel) to.isoLabel = from.isoLabel;
  if (from.isoAs) to.isoAs = from.isoAs;
  if (from.link) to.link = from.link;
  if (from.original && !to.original) to.original = from.original;
  const ids = new Set([...to.scene.meshes.map((m) => m.id), ...to.scene.lines.map((l) => l.id), ...(to.scene.points ?? []).map((p) => p.id)]);
  // 318차(WCAG 3.3.7): 여러 개 고르기·레이어·PMI 목록에서 고른 묶음과 「더 보기」로 늘린 나무 줄 수도 잇는다 — 전에는 곡면 품질을 바꾸면 풀려 다시 골라야 했다.
  // 같은 파일이라 그물·선 id가 같다(없어진 id는 뺀다). 삼각형 범위로 칠한 묶음(ranges)은 새 삼각형에서 범위가 달라 잇지 않는다
  const items = from.items && !from.items.ranges ? from.items.ids.filter((id) => ids.has(id)) : [];
  if (items.length) to.items = { ...from.items!, ids: items };
  to.treeLimit = from.treeLimit;
  for (const id of from.vis.userHidden) if (ids.has(id)) to.vis.userHidden.add(id);
  // 551차: 레이어는 이름으로 잇는다 — 숨긴 형상까지 그리면(hiddenShown) 그것만 든 레이어가 목록 사이에 들어와 차례가 밀린다(새 레이어는 파일대로)
  const was = new Map(from.layers.map((l, i) => [l.name, i]));
  to.layers.forEach((l, i) => {
    const j = was.get(l.name);
    if (j === undefined) return;
    if (from.vis.layerHidden.has(j)) to.vis.layerHidden.add(i);
    else to.vis.layerHidden.delete(i);
  });
  if (from.vis.layerHidden.has(NO_LAYER)) to.vis.layerHidden.add(NO_LAYER);
  for (const id of from.vis.pmiHidden) if (to.vis.pmiIds.has(id)) to.vis.pmiHidden.add(id);
  to.vis.pmiOff = from.vis.pmiOff;
  if (from.vis.isolated) to.vis.isolated = new Set([...from.vis.isolated].filter((id) => ids.has(id)));
  // 부품 겉모습(흐리게·불투명도·분해) — 코어는 새 장면에서 겉모습을 풀므로 앱이 다시 건다
  if (from.dim) to.dim = new Set([...from.dim].filter((id) => ids.has(id)));
  for (const [id, a] of from.opacity) if (ids.has(id)) to.opacity.set(id, a);
  to.explode = from.explode;
  // 분해 손질은 나무 자리 낱말로 둔다 — 같은 나무라 그대로
  if (from.tweaks) to.tweaks = from.tweaks;
  if (from.recentKey) to.recentKey = from.recentKey;
}

