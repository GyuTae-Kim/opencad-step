/**
 * STEP → Scene3d.
 *
 * 제품 구조: PRODUCT_DEFINITION ← PRODUCT_DEFINITION_SHAPE ← SHAPE_DEFINITION_REPRESENTATION → 표현(SHAPE_REPRESENTATION…),
 * 표현끼리는 SHAPE_REPRESENTATION_RELATIONSHIP(같은 좌표)로 잇고, 조립은 NEXT_ASSEMBLY_USAGE_OCCURRENCE(부모→자식)와
 * CONTEXT_DEPENDENT_SHAPE_REPRESENTATION(REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION → ITEM_DEFINED_TRANSFORMATION)
 * 또는 MAPPED_ITEM(REPRESENTATION_MAP)으로 자식을 놓는다. 같은 형상 항목은 한 번만 삼각화하고 Mesh3d.matrix로 여러 번 놓는다.
 * 표현마다 맥락 단위가 다르면 장면 단위(뿌리 표현의 길이 단위)로 바꾼다.
 *
 * 덧붙여(meta 선택 필드·scene.lines): 레이어(PRESENTATION_LAYER_ASSIGNMENT — layers.ts), 와이어프레임·곡선 형상(wire.ts →
 * LineSet3d), 표현 PMI 선과 의미 PMI 목록(pmi.ts), 면 표(그물 삼각형 → B-rep 면, 면 단위 고르기용).
 */
import type { Box3, LineSet3d, Mesh3d, PointSet3d, Rgba, Scene3d } from 'opencad-viewer3d/types';
import { boundedSurfaces, BrepMesher, EDGE_KINDS, EDGE_PARAMS, type EdgeTableData, FACE_KINDS, FACE_PARAMS, type FaceTableData, isMeshableType, isTessellatedType, type ItemMesh, needsOrigin, packTable, relativeFloat32 } from './brep';
import { scaleCurveRecords } from './edgecurve';
import { Geometry, MAX_COORD } from './geometry';
import { readLayers } from './layers';
import { type ExternalFile, outsideWarning, readExternalFiles, uriFile } from './extfiles';
import { ALL_HIDDEN, TRUNCATED_WARNING } from './messages';
import { frameMatrix, identity, invert, isIdentity, makeFrame, type M4, mul, normalize, transformPoint, type V3 } from './math';
import { isA, num, partOf, refId, refList, StepFile, StepRef, text } from './part21';
import { scaleProps } from './massprops';
import { DEFAULT_PROPS_BUDGET, MassPropsJob, type PropsBudget, type PropsResult, type PropsTarget } from './propsjob';
import { findAnnotations, productDefinitionOf, semanticPmi, type StepPmiSemantic } from './pmi';
import { styleTextHeight, textLiterals, textSegments } from './pmitext';
import type { Surface } from './surfaces';
import type { GlyphSource } from './strokefont';
import { atPlace, readProductProps, type StepProductProps } from './props';
import { readSavedViews } from './savedviews';
import { type ContextColor, overColor, readStyles } from './styles';
import { type ContextUnits, contextUnits, DEFAULT_UNITS, oldSceneUnitOf, sceneUnitMm, sceneUnitOf } from './units';
import { isWireItemType, type WireGeom, WireSampler } from './wire';

export type { StepPmiSemantic } from './pmi';
/** 면 표(meta.faceTables의 한 칸): 그물 삼각형 → B-rep 면. 뜻은 brep.ts FaceTableData */
export type StepFaceTable = FaceTableData;
/** 모서리 표(meta.edgeTables의 한 칸): 윤곽선 선분 → B-rep 모서리. 뜻은 brep.ts EdgeTableData */
export type StepEdgeTable = EdgeTableData;
export { EDGE_KINDS, EDGE_PARAMS, EDGE_TANGENTS, FACE_KINDS, FACE_PARAMS } from './brep';
export { scaleProps } from './massprops';
export { MassPropsJob, type PropsResult } from './propsjob';

/**
 * 장면에 놓는 자리(제품 나무 마디·따라간 표현·그물 자리·선 형상 자리) 상한. 같은 하위 조립(또는 사상 항목)을 층마다 두 번씩 쓰면 자리가 층 수의
 * 거듭제곱이 된다(깊이 상한 32면 40억) — 57차 퍼징의 합성 조립은 깊이 20(자리 약 200만)에서 해석기만 2.5 GB를 넘었다.
 * 25만 자리(부품 하나에 셋쯤 — 부품 자리 8만 개쯤)는 해석기에서 수백 MB·1~2초이고, 로컬 실제 표본 1,765쌍에서 그물 자리가 가장 많은 파일도 31개다.
 * 넘으면 더 놓지 않고 경고를 남긴다
 */
export const MAX_PLACEMENTS = 250_000;

/** 시험·퍼징용: 덧붙은 부분을 읽다가 잡은 예외를 알린다(앱은 쓰지 않는다 — 경고 "읽지 못해 뺀 부분"만 남는다) */
export const partErrorHook: { onError?: (e: unknown) => void } = {};

export interface StepOptions {
  /** 장면 이름(기본: 파일 머리의 FILE_NAME 또는 'STEP') */
  name?: string;
  /** 부품 크기(꼭짓점 상자 대각선) 대비 현 높이. 기본 0.001 */
  tolerance?: number;
  /** 절대 현 높이(모형 단위). 주면 tolerance 대신 */
  chordTolerance?: number;
  /** 이웃 접선·법선 사이 최대 각(도). 기본 20 */
  angleTolerance?: number;
  /** 진행률(0~1)과 단계 이름 */
  onProgress?: (fraction: number, stage: string) => void;
  /** 면 경계 모서리 선(Mesh3d.edges)을 만들지. 기본 true */
  edges?: boolean;
  /** 와이어프레임·곡선 형상(GEOMETRIC_CURVE_SET 등)을 scene.lines로 그릴지. 기본 true */
  curves?: boolean;
  /**
   * 551차: 파일이 숨긴 형상(INVISIBILITY)도 그릴지. 기본 false. 그린 것의 id는 따로 세어(step-h1 · step-line-h2) 나머지 그물 · 선의 id가 그리지 않은 판과 같다
   * (앱이 다시 해석해도 고르기 · 숨기기 · 격리를 잇는다). 숨긴 주석(표현 PMI)은 그대로 그리지 않는다
   */
  hidden?: boolean;
  /** 표현 PMI(주석 선)를 scene.lines로 그리고 의미 PMI를 meta.pmi에 모을지. 기본 true */
  pmi?: boolean;
  /** 면 표(meta.faceTables·meta.meshFaceTable)를 만들지. 기본 true */
  faceTable?: boolean;
  /**
   * 닫힌 입체의 질량 속성(면 표 props — 곡면 적분)을 구할지. 기본 true(면 표가 있을 때만).
   * stepToScene은 삼각화를 마친 뒤 끝까지 적분하고, stepToSceneDeferred는 적분 거리(MassPropsJob)만 돌려준다
   */
  props?: boolean;
  /**
   * 질량 속성 적분 시간 한도: 적분에 쓴 시간이 minMs + share × 삼각화 시간을 넘으면 남은 입체는 화면용 삼각형으로 구한다
   * (기본 1500 ms, 0.5 — propsjob.ts)
   */
  propsBudget?: PropsBudget;
  /**
   * PMI 글자 가운데 내장 획 글꼴(숫자·영문·기호)에 없는 글자(한글·일본어·중국어 등)의 모양(선택).
   * 해석기는 DOM에 기대지 않으므로 부르는 쪽이 준다 — 앱 워커는 브라우저 글꼴 윤곽선(src/app/glyphs.ts). 없으면 빈 상자
   */
  glyphs?: GlyphSource | null;
}

/** 화면 패널용 제품 나무 마디 */
export interface StepProductNode {
  /** 제품 이름(PRODUCT.name, 없으면 id) */
  name: string;
  /** 제품 번호(PRODUCT.id) */
  productId: string;
  /** 553차: 제품 정의(PRODUCT_DEFINITION) 번호 — 이름과 번호가 같아도 다른 부품인지 가린다(부품표에서 그리지 않은 자리를 같은 부품 줄에 센다) */
  def?: number;
  /** 이 자리(인스턴스)의 이름(NEXT_ASSEMBLY_USAGE_OCCURRENCE.name/id), 뿌리면 없음 */
  instance?: string;
  /** 이 자리에 바로 놓인 그물 id */
  meshIds: string[];
  /** 이 자리에 바로 놓인 선(와이어프레임·곡선 형상) 묶음 id — 있을 때만 */
  lineIds?: string[];
  /** 550차: 이 자리에서 파일이 숨겨(INVISIBILITY) 그리지 않은 입체 · 면 형상 수. 숨긴 것이 선 형상뿐이면 0, 없으면 칸도 없다 — 화면이 이름만 남은 까닭을 말한다 */
  hidden?: number;
  /** 554차: 이 자리와 그 아래에 형상이 없고 파일이 그 형상을 다른 파일에 있다고 적었으면 그 파일들(외부 참조 — extfiles.ts). 그 아래 마디에는 따로 적지 않는다 */
  files?: ExternalFile[];
  children: StepProductNode[];
  /** 제품 속성(설명·판·재질·밀도·사용자 속성) — 있을 때만, 같은 제품의 자리끼리 함께 쓴다 */
  props?: StepProductProps;
  /** 이 자리의 세계 변환(열 우선 4×4, 장면 단위) — 단위 행렬이 아닐 때만 */
  matrix?: number[];
}

/** 레이어(PRESENTATION_LAYER_ASSIGNMENT, 이름이 같으면 합친다). 한 형상이 여러 레이어에 들면 그 레이어 모두의 목록에 있다(513차) */
export interface StepLayer {
  name: string;
  description: string;
  /** 파일이 레이어를 숨겼으면(INVISIBILITY) false — 그물은 그대로 만들고 화면이 처음에 숨긴다 */
  visible: boolean;
  meshIds: string[];
  /** 선 묶음(곡선·PMI) id */
  lineIds: string[];
}

/** 표현 PMI 주석 하나(scene.lines의 선 묶음 하나) */
export interface StepPmiPresentation {
  /** LineSet3d id */
  id: string;
  name: string;
  /** STEP 개체 이름(ANNOTATION_CURVE_OCCURRENCE·TESSELLATED_ANNOTATION_OCCURRENCE 등) */
  type: string;
  /** 담긴 주석 평면(ANNOTATION_PLANE) 이름 */
  plane?: string;
  /** 담긴 제도 모형(DRAUGHTING_MODEL) 이름 */
  model?: string;
  /** STEP 인스턴스 번호 */
  stepId: number;
}

/** 저장된 보기(장면 좌표·단위) */
export interface StepSavedView {
  /** CAMERA_MODEL 번호 */
  id: number;
  name: string;
  target: [number, number, number];
  /** 대상 → 눈(단위) */
  dir: [number, number, number];
  up: [number, number, number];
  /** 눈과 대상 사이(중심 투영), 평행이면 0 */
  distance: number;
  projection: 'orthographic' | 'perspective';
  /** 보기 창 가로 크기(장면 단위), 모르면 0(544차) */
  width: number;
  /** 보기 창 세로 크기(장면 단위), 모르면 0 */
  height: number;
  /** 이 보기의 제도 모형에 든 표현 PMI 선 묶음 id(있을 때만) */
  pmiIds?: string[];
}

export interface StepPmi {
  presentations: StepPmiPresentation[];
  semantic: StepPmiSemantic[];
  /** 저장된 보기(있을 때만) */
  views?: StepSavedView[];
}

/** meta에 넣는 요약 */
export interface StepMeta {
  format: 'STEP';
  schema: string[];
  header: StepFile['header'];
  /** 제품 나무(뿌리들) */
  products: StepProductNode[];
  /** 제품별 인스턴스 수 */
  productCounts: { name: string; productId: string; instances: number }[];
  entityCount: number;
  stats: {
    solids: number;
    faces: number;
    failedFaces: number;
    triangles: number;
    instances: number;
    parseMs: number;
    meshMs: number;
    totalMs: number;
    /** 시간 한도를 넘어 질량 속성을 곡면 적분 대신 삼각형으로 구한 입체 수(0이면 없음) */
    propsTimedOut?: number;
    /** 질량 속성 적분 시간(ms) — 적분을 마친 장면만 */
    propsMs?: number;
  };
  /** 길이 단위 이름(원래 파일) */
  lengthUnit: string;
  /** 520차: 519차 앞 판의 장면 단위(지금 단위와 다를 때만 — units.ts oldSceneUnitOf) */
  oldUnits?: 'mm' | 'inch' | 'm';
  /** 레이어(있을 때만) */
  layers?: StepLayer[];
  /** PMI(있을 때만) */
  pmi?: StepPmi;
  /** 551차: 파일이 숨긴 형상도 그렸으면(StepOptions.hidden) 'some', 그린 것이 숨긴 형상뿐이면 'all' */
  hiddenShown?: 'some' | 'all';
  /** 면 표 종류 이름(FACE_KINDS, 면 표가 있을 때만) */
  faceKinds?: readonly string[];
  /** 면 표들(같은 형상을 여러 자리에 놓으면 표 하나를 함께 쓴다) */
  faceTables?: StepFaceTable[];
  /** scene.meshes와 같은 순서로 그물마다 면 표 번호(-1 = 없음) */
  meshFaceTable?: Int32Array;
  /** 모서리 표 종류 이름(EDGE_KINDS) */
  edgeKinds?: readonly string[];
  /** 모서리 표들(면 표처럼 같은 형상이면 함께 쓴다) */
  edgeTables?: StepEdgeTable[];
  /** scene.meshes와 같은 순서로 그물마다 모서리 표 번호(-1 = 없음) */
  meshEdgeTable?: Int32Array;
}

interface RepInfo {
  id: number;
  type: string;
  items: number[];
  units: ContextUnits;
}

const DEFAULT_COLOR: Rgba = [0.75, 0.75, 0.78, 1];

/**
 * STEP 바이트 → 장면. 닫힌 입체의 질량 속성(면 표 props)은 삼각화를 마친 뒤 끝까지 적분해 넣는다(props: false면 없다).
 * 장면을 먼저 보이고 질량 속성은 나중에 구하려면 stepToSceneDeferred
 */
export function stepToScene(bytes: Uint8Array, opts: StepOptions = {}): Scene3d {
  const { scene, props } = stepToSceneDeferred(bytes, opts);
  if (props) {
    props.run();
    applyProps(scene, props.take(), props);
  }
  return scene;
}

/** 장면과, 닫힌 입체가 있으면 그 질량 속성 적분 거리(면 표 props는 아직 없다 — run()·take() 뒤 applyProps) */
export interface DeferredScene {
  scene: Scene3d;
  props: MassPropsJob | null;
  /** 면 표에 식이 없는 곡면(회전·밀기·B-스플라인·띄운 곡면)이 있으면 면 표마다 그 곡면들(앱 워커가 측정에 보낸다 — src/facesurf.ts) */
  surfaces?: FaceSurfaceSet | null;
}

/**
 * 면 표 하나의 곡면 정의: 면마다 곡면(형상 항목 좌표, 식이 있는 면·평면은 null)과 그물 좌표로 옮기는 장면 단위 배율 k·항목 묶음 원점 origin
 * (그물 좌표 = (항목 좌표 − origin)·k)
 */
export interface FaceSurfaceTable {
  surfs: readonly (Surface | null)[];
  k: number;
  origin: readonly [number, number, number];
}

/** 장면의 면 표(meta.faceTables) 차례로 곡면 정의(없는 표는 null) */
export interface FaceSurfaceSet {
  tables: (FaceSurfaceTable | null)[];
}

/**
 * 구한 질량 속성을 장면의 면 표(meta.faceTables)에 넣는다. job을 주면 다 끝났을 때 시간 한도 수·적분 시간을 meta.stats에 적는다
 * (stepToScene은 적분 시간을 totalMs에도 더한다)
 */
export function applyProps(scene: Scene3d, results: readonly PropsResult[], job?: Pick<MassPropsJob, 'finished' | 'timedOut' | 'ms'>): void {
  const meta = scene.meta as unknown as StepMeta | undefined;
  const tables = meta?.faceTables;
  if (!tables) return;
  for (const r of results) {
    const t = tables[r.table];
    if (t) t.props = r.props;
  }
  if (job?.finished && meta) {
    if (job.timedOut) meta.stats.propsTimedOut = job.timedOut;
    meta.stats.propsMs = Math.round(job.ms);
    meta.stats.totalMs = Math.round(meta.stats.totalMs + job.ms);
  }
}

/** STEP 바이트 → 장면과 질량 속성 적분 거리(적분은 부르는 쪽이 MassPropsJob.run으로 — 앱 워커는 문서를 보인 뒤 나눠서) */
export function stepToSceneDeferred(bytes: Uint8Array, opts: StepOptions = {}): DeferredScene {
  const t0 = now();
  const progress = opts.onProgress ?? (() => {});
  progress(0, '읽기');
  const f = new StepFile(bytes);
  const tParse = now();
  progress(0.05, '구조');
  const warnings: string[] = [];
  if (f.truncated) warnings.push(TRUNCATED_WARNING);
  if (f.skipped) warnings.push(`문법 오류로 건너뛴 문장 ${f.skipped}개`);
  // 517차: 문법은 맞지만 개체 번호가 이 앱의 한도(part21.ts ID_LIMIT)를 넘은 문장 — 전에는 위 「문법 오류」에 함께 세었다
  if (f.overLimit) warnings.push(`개체 번호가 이 앱의 한도(4,294,967,295)를 넘어 건너뛴 문장 ${f.overLimit}개`);
  /**
   * 덧붙은 부분(색·레이어·제품 속성·PMI·형상 항목 하나·선 형상 하나)을 읽다가 오류가 나면 그 부분만 빼고 나머지는 연다.
   * 깨진 파일에서 한 곳의 예외가 파일 전체를 못 열게 했다(57차 퍼징) — 뺀 곳 수는 경고로 남긴다
   */
  let partErrors = 0;
  const guard = <T>(fallback: T, fn: () => T): T => {
    try {
      return fn();
    } catch (e) {
      partErrors++;
      partErrorHook.onError?.(e);
      return fallback;
    }
  };
  const styles = guard<ReturnType<typeof readStyles>>({ colors: new Map(), sides: new Map(), hidden: new Set(), contextHidden: [], curveColors: new Map(), curveColorOf: () => undefined, contextColors: [] }, () => readStyles(f));
  const geom = new Geometry(f);
  const mesher = new BrepMesher(f, geom, (id) => styles.colors.get(id), {
    relTol: opts.tolerance ?? 0.001,
    absTol: opts.chordTolerance,
    angle: ((opts.angleTolerance ?? 20) * Math.PI) / 180,
    faceTable: opts.faceTable !== false,
    props: opts.props,
  }, (id) => styles.sides.get(id));
  /** 해석기를 만든 때 — 질량 속성 적분 시간 한도(삼각화 시간)의 기준 */
  const tMesher = now();
  const wantCurves = opts.curves !== false;
  const wantPmi = opts.pmi !== false;
  const wantFaces = opts.faceTable !== false;
  const wire = new WireSampler(f, geom, mesher, {
    relTol: opts.tolerance ?? 0.001,
    absTol: opts.chordTolerance,
    angle: ((opts.angleTolerance ?? 20) * Math.PI) / 180,
  });
  // ── 레이어 ──
  const layerIdx = guard<ReturnType<typeof readLayers>>({ layers: [], layerOf: new Map() }, () => readLayers(f));
  const layerOf = layerIdx.layerOf;
  const hasLayers = layerIdx.layers.length > 0;
  const layerMeshes: string[][] = layerIdx.layers.map(() => []);
  const layerLines: string[][] = layerIdx.layers.map(() => []);
  /** 지금 따라가는 표현·사상 항목에서 물려받은 레이어들(빈 목록 = 없음) */
  const noLayer: readonly number[] = [];
  let curLayer = noLayer;
  /** 형상 항목이 든 레이어들: 항목 → 껍질·첫 면(몇 단계) → 물려받은 것 가운데 배정이 있는 가장 가까운 단계의 것 모두(513차 — 전에는 처음 하나) */
  const itemLayer = (item: number): readonly number[] => {
    if (!hasLayers) return noLayer;
    const direct = layerOf.get(item);
    if (direct) return direct;
    let cur = f.get(item);
    for (let hop = 0; hop < 2 && cur && !cur.parts; hop++) {
      const next = refId(cur.args[1]) || refList(cur.args[1])[0] || 0;
      if (!next) break;
      const l = layerOf.get(next);
      if (l) return l;
      cur = f.get(next);
    }
    return curLayer;
  };

  // ── 표현 ──
  const repCache = new Map<number, RepInfo | null>();
  const ctxCache = new Map<number, ContextUnits>();
  const rep = (id: number): RepInfo | null => {
    const hit = repCache.get(id);
    if (hit !== undefined) return hit;
    const e = f.get(id);
    let r: RepInfo | null = null;
    if (e) {
      const args = e.parts ? (e.parts.find((p) => p.type.endsWith('REPRESENTATION') && p.args.length >= 3)?.args ?? null) : e.args;
      if (args && Array.isArray(args[1]) && args[2] instanceof StepRef) {
        const ctx = refId(args[2]);
        let u = ctxCache.get(ctx);
        if (!u) ctxCache.set(ctx, (u = contextUnits(f, ctx)));
        r = { id, type: e.type, items: refList(args[1]), units: u };
      }
    }
    repCache.set(id, r);
    return r;
  };

  // ── 제품 구조 ──
  const pdReps = new Map<number, number[]>(); // PRODUCT_DEFINITION → 표현
  const repOwner = new Map<number, number>(); // 표현 → PRODUCT_DEFINITION
  /** 제품 고리(제품 정의 모양·그 정의)를 읽지 못한 모양 정의 표현의 표현 — 끝에 어느 길로도 그려지지 않았으면 읽지 못해 뺀 부분으로 센다(398차) */
  const unlinkedReps: number[] = [];
  for (const id of f.idsOfType('SHAPE_DEFINITION_REPRESENTATION')) {
    const e = f.get(id);
    if (!e) continue;
    const pds = f.get(refId(e.args[0]));
    const r = refId(e.args[1]);
    if (!pds || !r) {
      if (r) unlinkedReps.push(r);
      continue;
    }
    const def = refId(pds.args[2]);
    if (!f.get(def)) {
      unlinkedReps.push(r);
      continue;
    }
    const dt = f.typeOf(def);
    if (!dt.startsWith('PRODUCT_DEFINITION') || dt.startsWith('PRODUCT_DEFINITION_SHAPE')) continue;
    // 533차: 표현 하나인 제품(대개)은 꼭 맞는 배열 — 빈 배열에 push하면 칸 17개를 잡아 부품마다 장면을 만드는 동안 쥐었다
    const l = pdReps.get(def);
    if (l) l.push(r);
    else pdReps.set(def, [r]);
    if (!repOwner.has(r)) repOwner.set(r, def);
  }
  const srrLinks = new Map<number, number[]>();
  for (const id of f.idsOfType('SHAPE_REPRESENTATION_RELATIONSHIP')) {
    const e = f.get(id);
    if (!e) continue;
    if (e.parts && partOf(e, 'REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION')) continue;
    const args = e.parts ? (partOf(e, 'REPRESENTATION_RELATIONSHIP')?.args ?? partOf(e, 'SHAPE_REPRESENTATION_RELATIONSHIP')?.args ?? []) : e.args;
    const r1 = refId(args[2]);
    const r2 = refId(args[3]);
    if (!r1 || !r2) continue;
    for (const [a, b] of [
      [r1, r2],
      [r2, r1],
    ] as const) {
      let l = srrLinks.get(a);
      if (!l) srrLinks.set(a, (l = []));
      l.push(b);
    }
  }
  /** 표현들과 같은 좌표로 이어진 표현들(다른 제품의 표현은 넘지 않는다 — pd가 없으면 제품의 표현은 모두 넘지 않음) */
  const linkedReps = (start: readonly number[], pd: number | undefined): number[] => {
    const seen = new Set<number>(start);
    const queue = [...start];
    while (queue.length) {
      const r = queue.shift()!;
      for (const o of srrLinks.get(r) ?? []) {
        if (seen.has(o)) continue;
        const owner = repOwner.get(o);
        if (owner !== undefined && owner !== pd) continue;
        seen.add(o);
        queue.push(o);
      }
    }
    return [...seen];
  };
  /** 제품의 표현들(같은 좌표로 이어진 것 포함, 다른 제품의 표현은 넘지 않는다) */
  const repsOfPd = (pd: number): number[] => linkedReps(pdReps.get(pd) ?? [], pd);

  interface Usage {
    nauo: number;
    child: number;
    name: string;
  }
  const children = new Map<number, Usage[]>();
  const isChild = new Set<number>();
  for (const id of f.idsOfType('NEXT_ASSEMBLY_USAGE_OCCURRENCE')) {
    const e = f.get(id);
    if (!e) continue;
    const parent = refId(e.args[3]);
    const child = refId(e.args[4]);
    if (!parent || !child) continue;
    let l = children.get(parent);
    if (!l) children.set(parent, (l = []));
    l.push({ nauo: id, child, name: text(e.args[1]) || text(e.args[0]) || text(e.args[5]) });
    isChild.add(child);
  }
  // NAUO → 자리 변환 관계
  const nauoRel = new Map<number, number>();
  for (const id of f.idsOfType('CONTEXT_DEPENDENT_SHAPE_REPRESENTATION')) {
    const e = f.get(id);
    if (!e) continue;
    const pds = f.get(refId(e.args[1]));
    if (!pds) continue;
    nauoRel.set(refId(pds.args[2]), refId(e.args[0]));
  }

  const productName = (pd: number): { name: string; id: string } => {
    const e = f.get(pd);
    const form = e ? f.get(refId(e.args[2])) : undefined;
    const prod = form ? f.get(refId(form.args[2])) : undefined;
    const id = prod ? text(prod.args[0]) : '';
    let name = prod ? text(prod.args[1]) : '';
    if (!name) name = id || (e ? text(e.args[1]) || text(e.args[0]) : '');
    // 554차: 다른 파일의 개체를 가리킨 부품(셋째 판 REFERENCE 절)은 그 파일 이름으로 — 전에는 아래 길로 이 조립 파일의 이름이 붙었다
    const uri = e ? undefined : f.references.get(pd);
    if (uri !== undefined) name = uriFile(uri)?.name ?? uri;
    // 이름이 비면 표현 이름, 그다음 파일 머리 이름
    if (!name) for (const r of pdReps.get(pd) ?? []) if (!name) name = text(f.get(r)?.args[0]);
    if (!name) name = baseName(f.header.name);
    // 그래도 없으면 제품 정의의 STEP 번호(#n — 앱 낱말 없이, 묶음 열쇠라 비우지 않는다). 209차: 전에는 「제품 #n」이 파일 글 칸에 들어가 다른 언어에서 한국어로 남았다
    return { name: name || `#${pd}`, id };
  };

  // ── 단위 ──
  let sceneUnits: 'mm' | 'inch' | 'm' | 'unknown' = 'unknown';
  let sceneMm = 1;
  let lengthUnit = '';
  let oldUnits: StepMeta['oldUnits'];
  const pickUnits = (u: ContextUnits) => {
    if (sceneUnits !== 'unknown' || !u.known) return;
    sceneUnits = sceneUnitOf(u.lengthMm);
    sceneMm = sceneUnitMm(sceneUnits);
    lengthUnit = u.lengthName;
    // 520차: 519차 앞 판의 장면 단위가 지금과 다르면(데시미터 · 밀 · 피트 · 야드 · 마일 등) 남긴다 — 단위 낱말 없는 옛 보기 링크 · 최근 문서 손질을 그 단위로 읽게
    const old = oldSceneUnitOf(u.lengthMm);
    if (old !== sceneUnits) oldUnits = old;
  };

  // ── 변환 ──
  /** 배치 행렬(표현 단위 → 장면 단위) */
  const placement = (id: number, repUnits: ContextUnits): M4 | null => {
    const e = f.get(id);
    if (!e) return null;
    const k = repUnits.lengthMm / sceneMm;
    if (e.type === 'AXIS2_PLACEMENT_3D' || e.type === 'AXIS2_PLACEMENT_2D' || e.type === 'AXIS1_PLACEMENT') {
      const fr = geom.frame(id);
      if (!fr) return null;
      return frameMatrix({ ...fr, o: [fr.o[0] * k, fr.o[1] * k, fr.o[2] * k] });
    }
    if (e.type.startsWith('CARTESIAN_TRANSFORMATION_OPERATOR')) {
      // 끝에서부터: (… axis1, axis2, local_origin, scale[, axis3])
      // 403차(리드): 복합 꼴(대칭 부품 등 — `(CARTESIAN_TRANSFORMATION_OPERATOR(a1,a2,o,s) CARTESIAN_TRANSFORMATION_OPERATOR_3D(a3) …)`)은
      // 부분마다 제 칸만 적으므로 두 부분의 칸을 이어 단순 꼴과 같은 끝 차례로 읽는다(전에는 칸을 못 읽어 원점·배율 1로 그렸다)
      const cto3 = e.parts ? partOf(e, 'CARTESIAN_TRANSFORMATION_OPERATOR_3D') : undefined;
      const a = e.parts ? [...(partOf(e, 'CARTESIAN_TRANSFORMATION_OPERATOR')?.args ?? []), ...(cto3?.args ?? [])] : e.args;
      const is3 = e.parts ? !!cto3 : e.type.endsWith('_3D');
      const n = a.length;
      // 403차: local_origin(스키마상 꼭 있는 칸)이나 참조로 준 축을 읽지 못하면 원점·기본 축으로 채우지 않고 읽지 못한 배치(null) —
      // 전에는 원점 (0, 0, 0)·기본 축으로 채워 사상 항목이 원점에 말없이 그려졌다(geom.frame 57차 꼴). 생략한 축(`$`)은 스키마 기본 축
      const axis = (i: number): V3 | null | undefined => {
        const v = a[i];
        return v instanceof StepRef ? (geom.direction(v.id) ?? undefined) : null;
      };
      const ax3 = is3 ? axis(n - 1) : null;
      // 407차: 배율 칸이 `$`(생략)·`*`(유도 — DERIVED 기호)면 스키마 기본 1. 0·음수(스키마 규칙은 배율 > 0)·수가 아닌 칸(글·열거·참조)은
      // 읽지 못한 배치(null) — 전에는 0이나 수가 아닌 칸을 `|| 1`로 1로 바꾸고 음수는 그대로 써서 부품을 배율 1·점 대칭 거울로 말없이 그렸다
      const sv = a[is3 ? n - 2 : n - 1];
      const sc = sv == null || typeof sv === 'symbol' ? 1 : num(sv);
      if (!(sc > 0 && Number.isFinite(sc))) return null;
      // 491차: 복합 꼴에 축마다 배율 부분(CARTESIAN_TRANSFORMATION_OPERATOR_3D_NON_UNIFORM — STEP 스키마 밖, IFC 개체)이 들면 IFC 뜻
      // (Scl2 := NVL(scale2, Scl)·Scl3 := NVL(scale3, Scl), WR Scl2·Scl3 > 0)대로 셈해 고른 배율과 다르거나 0 이하면 읽지 못한 배치(null) —
      // 전에는 그 부분을 읽지 않아 축마다 늘여야 할 모양을 고른 배율로 말없이 그렸다. 생략·같은 값은 IFC 뜻도 고른 배율이라 그대로
      const nu = e.parts ? partOf(e, 'CARTESIAN_TRANSFORMATION_OPERATOR_3D_NON_UNIFORM')?.args : undefined;
      if (nu) {
        const [sv2, sv3] = nu;
        const s2 = sv2 == null || typeof sv2 === 'symbol' ? sc : num(sv2);
        const s3 = sv3 == null || typeof sv3 === 'symbol' ? sc : num(sv3);
        if (!(Math.abs(s2 - sc) <= 1e-10 * sc && Math.abs(s3 - sc) <= 1e-10 * sc)) return null;
      }
      const org = geom.point(refId(a[is3 ? n - 3 : n - 2]));
      const ax2 = axis(is3 ? n - 4 : n - 3);
      const ax1 = axis(is3 ? n - 5 : n - 4);
      if (!org || ax1 === undefined || ax2 === undefined || ax3 === undefined) return null;
      const o3: V3 = [org[0] * k, org[1] * k, org[2] * k];
      // 438차: y는 규격 base_axis의 second_proj_axis — axis2에서 z·x 성분을 뺀 투영. dim 3 갈래에는 손 방향 맞춤이 없어 axis2가
      // z × x와 반대 쪽이면 왼손 틀(거울 — 대칭 복사한 부품; 거울 행렬은 코어 법선 행렬·앱 내보내기 감기 뒤집기가 받는다).
      // 전에는 늘 z × x(makeFrame)라 왼손 연산자를 돌린 꼴로 그렸다.
      // 488차: 생략한 축도 규격 base_axis(dim 3)대로 — z = axis3(생략이면 makeFrame 기본 (0,0,1)), axis2 생략이면 (0,1,0)의 투영.
      // 전에는 axis3 생략을 z = axis1 × axis2, axis2 생략을 y = z × x로 셈해 규격의 거울을 돌린 꼴로 그렸다. strict(규격 길)는
      // axis1이 z와 나란하거나 y 투영이 0 길이면(규격 normalise가 값을 정하지 않는 규격 밖 파일) null — 그때와 3D가 아닌 연산자
      // (base_axis를 부르지 않음)는 옛 길(z = axis1 × axis2 · 투영이 0 길이면 y = z × x)
      const frameOf = (z: V3 | null, y2: V3 | null, strict: boolean) => {
        const fr = makeFrame(o3, z, ax1);
        if (strict && ax1) {
          const a = normalize(ax1);
          if (!(a[0] * fr.x[0] + a[1] * fr.x[1] + a[2] * fr.x[2] > 1e-10)) return null;
        }
        if (!y2) return fr;
        const v = normalize(y2);
        const dz = v[0] * fr.z[0] + v[1] * fr.z[1] + v[2] * fr.z[2];
        const dx = v[0] * fr.x[0] + v[1] * fr.x[1] + v[2] * fr.x[2];
        const py: V3 = [v[0] - dz * fr.z[0] - dx * fr.x[0], v[1] - dz * fr.z[1] - dx * fr.x[1], v[2] - dz * fr.z[2] - dx * fr.x[2]];
        if (Math.hypot(py[0], py[1], py[2]) > 1e-10) fr.y = normalize(py);
        else if (strict) return null;
        return fr;
      };
      const fr = (is3 ? frameOf(ax3, ax2 ?? [0, 1, 0], true) : null) ?? frameOf(ax3 ?? (ax1 && ax2 ? crossV(ax1, ax2) : null), ax2, false)!;
      const m = frameMatrix(fr, sc);
      return m;
    }
    return null;
  };
  /** 배치가 어느 표현의 항목인지 */
  const itemOf = (repIds: number[], item: number) => repIds.some((r) => rep(r)?.items.includes(item));

  /**
   * NAUO 자리의 자식→부모 변환. 405차: 자리 변환 관계(CONTEXT_DEPENDENT_SHAPE_REPRESENTATION)가 있는데 그 표현 관계·변환 연산자·배치를
   * 읽지 못하면 null(읽지 못한 자리) — 전에는 `identity()`로 놓아 하위 조립이 부모 원점에 말없이 그려졌다(403차 사상 항목 꼴).
   * 자리 변환 관계가 없는 쓰임·변환 부분이 없는 표현 관계는 그대로 단위 변환(자리 값을 주지 않은 것 — 옛 동작)
   */
  const nauoTransform = (nauo: number, parentPd: number, childPd: number): M4 | null => {
    if (!nauoRel.has(nauo)) return identity();
    const rel = f.get(nauoRel.get(nauo)!);
    if (!rel) return null;
    const rr = rel.parts ? (partOf(rel, 'REPRESENTATION_RELATIONSHIP')?.args ?? []) : rel.args;
    const rwt = rel.parts ? partOf(rel, 'REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION') : undefined;
    if (rel.parts ? !rwt : rel.args.length < 5) return identity();
    const r1 = refId(rr[2]);
    const r2 = refId(rr[3]);
    const opId = rwt ? refId(rwt.args[0]) : refId(rel.args[rel.args.length - 1]);
    const op = f.get(opId);
    if (!op) return null;
    const childReps = repsOfPd(childPd);
    const parentReps = repsOfPd(parentPd);
    const u1 = rep(r1)?.units ?? DEFAULT_UNITS;
    const u2 = rep(r2)?.units ?? DEFAULT_UNITS;
    if (op.type === 'ITEM_DEFINED_TRANSFORMATION') {
      const i1 = refId(op.args[2]);
      const i2 = refId(op.args[3]);
      // 어느 배치가 자식 표현 것인지: 항목 소속 → 표현 순서 순으로 판단
      let childItem = i1;
      let parentItem = i2;
      let cu = u1;
      let pu = u2;
      const swap = () => {
        childItem = i2;
        parentItem = i1;
        cu = u2;
        pu = u1;
      };
      const i1Child = itemOf(childReps, i1);
      const i2Child = itemOf(childReps, i2);
      const i1Parent = itemOf(parentReps, i1);
      const i2Parent = itemOf(parentReps, i2);
      if (i2Child && !i1Child && (i1Parent || !i2Parent)) swap();
      else if (!(i1Child && !i2Child) && !childReps.includes(r1) && (childReps.includes(r2) || parentReps.includes(r1))) swap();
      const mc = placement(childItem, cu);
      const mp = placement(parentItem, pu);
      // 406차: 자식 쪽 배치의 역행렬이 특이하면(배율이 아주 작거나 커서) 읽지 못한 자리 — 전에는 단위로 보고 부모 쪽 배치에 그렸다
      const ic = mc && invert(mc);
      if (!ic || !mp) return null;
      return mul(mp, ic);
    }
    // 554차: 변환 연산자는 rep_1의 좌표를 rep_2의 좌표로 옮긴다 — 원점의 길이 단위는 rep_2의 것이고, 관계가 뒤집혔으면(rep_1이 부모) 거꾸로 푼다
    // (근거: OCCT STEPControl_ActorRead ComputeSRRWT를 읽음 — Rep2의 단위로 읽고 뒤집힌 관계면 Trsf.Inverted). 전에는 자식의 단위로 읽어 mm 조립의 인치 부품이
    // 25.4배 먼 자리에 놓였고, 뒤집힌 관계는 거꾸로 옮겼다
    const m = placement(opId, u2);
    return m && !childReps.includes(r1) && (childReps.includes(r2) || parentReps.includes(r1)) ? invert(m) : m;
  };

  // ── 자리별 색 덮어쓰기(CONTEXT_DEPENDENT_OVER_RIDING_STYLED_ITEM) ──
  // 지금 따라가는 길(NAUO·표현 관계·사상 항목)의 개체 수. 덮어쓰기의 context가 모두 길에 있으면 그 자리에서만 쓴다
  const onPath = new Map<number, number>();
  const pathPush = (ids: readonly number[]) => {
    for (const x of ids) if (x) onPath.set(x, (onPath.get(x) ?? 0) + 1);
  };
  const pathPop = (ids: readonly number[]) => {
    for (const x of ids) {
      if (!x) continue;
      const n = (onPath.get(x) ?? 0) - 1;
      if (n > 0) onPath.set(x, n);
      else onPath.delete(x);
    }
  };
  // 길에 오를 수 있는 개체: NAUO·그 자리 변환 관계·사상 항목. context가 이 밖의 것(표현·묶음·층 등 — 스키마가 허용한다)만이면
  // 어느 자리 길에도 나타나지 않으니 예전처럼 항목 전체에 쓴다(섞여 있으면 길에 오를 수 있는 것만 맞춘다)
  const pathable = new Set<number>(f.idsOfType('MAPPED_ITEM'));
  for (const l of children.values()) for (const u of l) pathable.add(u.nauo);
  for (const x of nauoRel.values()) pathable.add(x);
  // 553차: 한 자리에 여럿이 맞으면 더 좁게 가리킨 것(맥락의 자리가 많은 것)이 앞선다 — 하위 조립 자리 전체를 빨강으로, 그 가운데 한 부품만 노랑으로 덮어쓴 파일에서
  // 전에는 파일에 먼저 적힌 빨강이 둘 다 칠했다. 쓰임과 그 자리 변환 관계를 함께 적은 것은 자리 하나로 센다. 자리 수가 같으면 덮어쓰기를 덮어쓴 것, 그다음 파일 차례
  const relNauo = new Map<number, number>();
  for (const [n, x] of nauoRel) relNauo.set(x, n);
  const overridesOf = new Map<number, { c: ContextColor; need: number[]; places: number }[]>();
  for (const c of styles.contextColors) {
    let l = overridesOf.get(c.item);
    if (!l) overridesOf.set(c.item, (l = []));
    const need = c.context.filter((x) => pathable.has(x));
    l.push({ c, need, places: new Set(need.map((x) => relNauo.get(x) ?? x)).size });
  }
  for (const l of overridesOf.values()) if (l.length > 1) l.sort((a, b) => b.places - a.places || b.c.rank - a.c.rank);
  const over = overColor;
  /** 이 자리에서 항목(표현·형상 항목)에 쓸 덮어쓰기: 길이 맞는 것 가운데 좁은 것 먼저, 없으면 길과 상관없는 것 */
  const contextOverride = (item: number): ContextColor | undefined => {
    const l = overridesOf.get(item);
    let got: ContextColor | undefined;
    if (l)
      for (const o of l) {
        if (!o.need.every((x) => onPath.has(x))) continue;
        got = over(got, o.c);
        if (o.c.color && !o.c.sides?.some((s) => !s?.color)) break;
      }
    return got;
  };
  /** 552차: 면을 대상으로 한 자리별 덮어쓰기가 있는지(없으면 자리마다 면 표를 훑지 않는다) */
  const faceOverrides = [...overridesOf.keys()].some((x) => /(^|_)FACE(_SURFACE)?$/.test(f.typeOf(x)));
  /** 같은 그물에 같은 면 덮어쓰기를 한 자리끼리 나눠 쓰는 정점 색 */
  const paintCache = new Map<ItemMesh, Map<string, Float32Array>>();
  /**
   * 552차: 이 자리에서 덮어쓴 면(CONTEXT_DEPENDENT_OVER_RIDING_STYLED_ITEM의 항목이 ADVANCED_FACE · 삼각형 형식 면)을 칠한 정점 색 — 전에는 표현 · 입체만 보아
   * 면 하나에 건 자리별 색을 말없이 버렸다. 덮어쓴 면이 없으면 null. 면에 바로 건 것이라 몸 전체 덮어쓰기(body)보다 앞선다. 정점은 면마다 따로다(brep.ts vertsAtFaceStart).
   * 몸의 투명도만 덮어쓴 자리는 파일의 면 색에도 그 투명도를 준다(전에는 면 색이 있는 부품만 불투명하게 남았다)
   */
  const paintFaces = (m: ItemMesh, color: Rgba, body: ContextColor | undefined): Float32Array | null => {
    const t = m.faceTable;
    const hit: [number, ContextColor][] = [];
    if (faceOverrides && t) {
      for (let k = 0; k < t.stepIds.length; k++) {
        const o = contextOverride(t.stepIds[k]!);
        if (o) hit.push([k, o]);
      }
    }
    const base = body?.color ? undefined : m.colors;
    const fade = base && body ? body.alpha : 1;
    if (!hit.length && fade >= 1) return null;
    const key = `${base ? fade : color.join(',')}|${hit.map(([k, o]) => `${k}:${o.color?.join(',') ?? ''}/${o.alpha}`).join(';')}`;
    let made = paintCache.get(m);
    if (!made) paintCache.set(m, (made = new Map()));
    let out = made.get(key);
    if (out) return out;
    out = base ? base.slice() : new Float32Array((m.positions.length / 3) * 4);
    if (!base) for (let v = 0; v < out.length; v += 4) out.set(color, v);
    else if (fade < 1) for (let v = 3; v < out.length; v += 4) out[v] = Math.min(out[v]!, fade);
    for (const [k, o] of hit) {
      for (let i = t!.triStart[k]! * 3; i < t!.triStart[k + 1]! * 3; i++) {
        const v = m.indices[i]! * 4;
        if (o.color) out.set(o.color, v);
        else out[v + 3] = Math.min(out[v + 3]!, o.alpha);
      }
    }
    made.set(key, out);
    return out;
  };
  // 549차: 파일이 숨긴 표현 · 사상 항목 · 자리 — 그 아래는 마디(이름)만 두고 그리지 않는다. 전에는 입체 · 선에 바로 건 숨김만 보아, 표현이나 조립의 자리를 숨긴 파일이 다 보였다
  const hiddenAt = new Map<number, number[][]>();
  for (const { item, context } of styles.contextHidden) {
    const l = hiddenAt.get(item);
    const need = context.filter((x) => pathable.has(x));
    // 이 파일의 자리로 풀리지 않는 맥락(제도 보기 등)이면 숨기지 않는다 — 부품이 모든 자리에서 말없이 사라지지 않게
    if (!need.length) continue;
    if (l) l.push(need);
    else hiddenAt.set(item, [need]);
  }
  /** 지금 따라가는 길에서 숨긴 윗마디 수 */
  let under = 0;
  /** 파일이 숨겨 그리지 않은 항목(홀로 있는 입체 길이 원점에 그리지 않게, 모두 숨긴 파일이면 그 까닭을 알리게) */
  const hiddenItems = new Set<number>();
  const hiddenHere = (item: number): boolean => styles.hidden.has(item) || !!hiddenAt.get(item)?.some((need) => need.every((x) => onPath.has(x)));
  /** 따라가는 표현·사상 항목에서 물려받은 덮어쓰기 */
  let curOverride: ContextColor | undefined;

  // ── 그물 캐시와 인스턴스 ──
  const meshCache = new Map<number, ItemMesh | null>();
  const meshes: Mesh3d[] = [];
  const productCount = new Map<number, number>();
  let solids = 0;
  let faces = 0;
  let failedFaces = 0;
  let triangles = 0;
  const failReasons = new Map<string, number>();
  let totalFaceEstimate = 0;
  let facesDone = 0;
  const onFace = () => {
    facesDone++;
    if ((facesDone & 63) === 0 && totalFaceEstimate > 0) progress(0.1 + 0.85 * Math.min(1, facesDone / totalFaceEstimate), '삼각화');
  };
  const scaledMeshes = new Map<string, ItemMesh>();
  /** 면 표 → 그 질량 속성을 구할(곡면 정의를 보낼) 항목 그물과 장면 단위 배율 */
  const tableSource = new Map<FaceTableData, { m: ItemMesh; k: number }>();
  const getMesh = (item: number, units: ContextUnits): ItemMesh | null => {
    let m = meshCache.get(item);
    if (m === undefined) {
      geom.angleFactor = units.angleRad;
      m = guard(null, () => mesher.meshItem(item, onFace));
      geom.trim();
      // 좌표가 수가 아니거나 화면 float32를 넘는 그물(깨진 파일)은 그리지 않는다 — 경계 상자·카메라가 무한·NaN이 되어 문서 전체가 안 보인다
      if (m && !finiteCoords(m.positions, m.origin)) {
        m = null;
        partErrors++;
      }
      meshCache.set(item, m);
      if (m) {
        solids++;
        faces += m.faces;
        failedFaces += m.failedFaces;
        triangles += m.triangles;
        for (const [k, v] of m.failures) failReasons.set(k, (failReasons.get(k) ?? 0) + v);
      }
    }
    if (!m) return null;
    const k = units.lengthMm / sceneMm;
    if (k === 1) {
      if ((m.propsJob || m.faceSurfaces) && m.faceTable) tableSource.set(m.faceTable, { m, k: 1 });
      return m;
    }
    const key = `${item}@${k}`;
    let sm = scaledMeshes.get(key);
    if (!sm) {
      const pos = m.positions.map((x) => x * k);
      const edges = m.edges.map((x) => x * k);
      sm = { ...m, positions: pos, edges, bbox: m.bbox ? [scaleV(m.bbox[0], k), scaleV(m.bbox[1], k)] : null };
      if (m.faceTable) sm.faceTable = scaleFaceTable(m.faceTable, k);
      if ((m.propsJob || m.faceSurfaces) && sm.faceTable) tableSource.set(sm.faceTable, { m, k });
      if (m.edgeTable) sm.edgeTable = scaleEdgeTable(m.edgeTable, k);
      if (m.origin) sm.origin = scaleV(m.origin, k);
      scaledMeshes.set(key, sm);
    }
    return sm;
  };
  let meshSeq = 0;
  /** 551차: 파일이 숨겼지만 그린 그물 · 선 · 점 묶음 수(StepOptions.hidden — id도 이것으로 센다) */
  let hiddenSeq = 0;
  /** 장면에 놓은 자리(제품 나무 마디·그물·선 형상) 수 — MAX_PLACEMENTS를 넘으면 더 따라가지 않는다 */
  let placed = 0;
  let capped = false;
  /** 조립 깊이 상한(32단)에서 멈춘 자리 수와 그 제품 정의(429차 — 전에는 말없이 빠지고 그 부품의 PMI는 원점에 그려졌다) */
  let deepCut = 0;
  const deepPd = new Set<number>();
  const full = (): boolean => {
    if (placed < MAX_PLACEMENTS) return false;
    capped = true;
    return true;
  };
  const faceTables: FaceTableData[] = [];
  const faceTableOf = new Map<FaceTableData, number>();
  const meshFaceTable: number[] = [];
  const edgeTables: EdgeTableData[] = [];
  const edgeTableOf = new Map<EdgeTableData, number>();
  const meshEdgeTable: number[] = [];
  /** 378차: 그물 상자(그물마다 한 번 — 단위 배율을 곱한 그물이면 곱한 좌표로) */
  const meshBox = new Map<ItemMesh, [V3, V3] | null>();
  /** 그물을 이 행렬로 놓은 세계 좌표(상자 꼭짓점 여덟)가 모두 수이고 VIEW_LIMIT 안인지(389차 — 전에는 MAX_COORD) */
  const placedOk = (m: ItemMesh, matrix: M4): boolean => {
    let bb = meshBox.get(m);
    if (bb === undefined) meshBox.set(m, (bb = boxOfPositions(m.positions)));
    if (!bb) return true;
    const o = m.origin ?? [0, 0, 0];
    for (let c = 0; c < 8; c++) {
      const p = transformPoint(matrix, [(c & 1 ? bb[1][0] : bb[0][0]) + o[0], (c & 2 ? bb[1][1] : bb[0][1]) + o[1], (c & 4 ? bb[1][2] : bb[0][2]) + o[2]]);
      if (!(Math.abs(p[0]) <= VIEW_LIMIT && Math.abs(p[1]) <= VIEW_LIMIT && Math.abs(p[2]) <= VIEW_LIMIT)) return false;
    }
    return true;
  };
  const instance = (item: number, r: RepInfo, matrix: M4, node: StepProductNode, inheritedColor: Rgba | undefined) => {
    const off = under > 0 || hiddenHere(item);
    if (off) {
      hiddenItems.add(item);
      node.hidden = (node.hidden ?? 0) + 1;
      if (!opts.hidden) return;
    }
    const m = getMesh(item, r.units);
    if (!m) return;
    // 378차: 나올 수 없는 배치·배율(변환 연산자 배율 1E300, 길이 단위 배율 1E300 등)로 세계 좌표가 MAX_COORD 밖인 자리는 놓지 않고 읽지 못한 부분으로 센다.
    // 행렬 칸은 float64로 유한해 좌표 검사를 지났지만 화면 float32에서 무한이 되고, 경계 상자가 그 값으로 커져 카메라가 맞추면 멀쩡한 다른 부품까지 안 보였다(경고 없이)
    // 389차: 한도를 코어와 같은 VIEW_LIMIT로 — 그 사이 값은 코어가 그 그물만 빼며 3D 보기 경고만 냈다(해석 경고 없이)
    if (!placedOk(m, matrix)) {
      partErrors++;
      return;
    }
    placed++;
    const id = off ? `step-h${++hiddenSeq}` : `step-${++meshSeq}`;
    const itemName = text(f.get(item)?.args[0]);
    // 자리별 덮어쓰기(이 항목 또는 따라온 표현): 파일 색보다 앞선다
    const ov = over(contextOverride(item), curOverride);
    const base = m.color ?? styles.colors.get(item) ?? inheritedColor ?? DEFAULT_COLOR;
    const color: Rgba = ov ? (ov.color ? [ov.color[0], ov.color[1], ov.color[2], Math.min(ov.color[3], ov.alpha)] : [base[0], base[1], base[2], Math.min(base[3], ov.alpha)]) : base;
    const mesh: Mesh3d = {
      id,
      name: itemName && itemName !== node.name ? `${node.name} / ${itemName}` : node.name,
      positions: m.positions,
      normals: m.normals,
      indices: m.indices,
      color,
      group: node.name,
      // 544차: 닫힌 입체라도 거울 배치면 양면 — 코어는 행렬이 감기를 뒤집어도 감기로 뒷면을 버려, 앞면이 사라지고 속만 보였다
      doubleSided: !m.closed || mirrored(matrix),
    };
    // 554차: 두 쪽 색이 다른 곡면 묶음(backColor)에서 한쪽만 적었거나 두 쪽을 달리 적은 덮어쓰기는 쪽마다 — 전에는 앞면만 덮은 양식(.POSITIVE.)이 뒷면 색까지 지웠다.
    // 면마다 앞뒤가 섞여 뒤집힌 묶음(sided 없음)은 뒷면 색이 그물마다 하나라 가를 수 없어 처음 적힌 색 하나로
    const two = m.backColor && m.sided && ov?.sides ? (m.sided < 0 ? ([ov.sides[1], ov.sides[0]] as const) : ov.sides) : null;
    const front = two ? (two[0] ? { ...ov!, color: two[0].color, alpha: two[0].alpha } : undefined) : ov;
    if (two) mesh.color = front?.color ? [front.color[0], front.color[1], front.color[2], Math.min(front.color[3], front.alpha)] : front ? [base[0], base[1], base[2], Math.min(base[3], front.alpha)] : base;
    if (m.colors && !front?.color) mesh.colors = m.colors;
    const painted = paintFaces(m, mesh.color as Rgba, front);
    if (painted) mesh.colors = painted;
    const behind = two ? two[1] : ov;
    if (m.backColor && (two || !ov?.color)) {
      const c = behind?.color ?? m.backColor;
      mesh.backColor = behind ? [c[0], c[1], c[2], Math.min(c[3] ?? 1, behind.alpha)] : m.backColor;
    }
    if (opts.edges !== false && m.edges.length) mesh.edges = m.edges;
    // B-rep 면 그물: 와이어프레임·숨은선에 삼각형 변을 그리지 않고 B-rep 모서리만(코어 0.7.1) — 모서리 없는 매끈한 닫힌 면(원환 고리 등)이
    // 숨은선에서 촘촘한 삼각형 그물로 보이지 않게. 모서리 선을 끈 해석(edges: false)·삼각형 형식·다각 고리 면은 삼각형 변 그대로
    if (m.triangleEdges === false && opts.edges !== false) mesh.triangleEdges = false;
    if (!isIdentity(matrix)) mesh.matrix = matrix;
    // 닫힌 입체(틈 없이 맞물린 삼각형) — 단면에서 잘린 면을 채운다
    if (m.solid) mesh.closed = true;
    if (m.origin) mesh.origin = [m.origin[0], m.origin[1], m.origin[2]];
    meshes.push(mesh);
    node.meshIds.push(id);
    if (hasLayers) {
      for (const li of itemLayer(item)) layerMeshes[li]!.push(id);
    }
    let ti = -1;
    if (wantFaces && m.faceTable) {
      const t = m.faceTable;
      ti = faceTableOf.get(t) ?? -1;
      if (ti < 0) {
        ti = faceTables.length;
        faceTables.push(t);
        faceTableOf.set(t, ti);
      }
    }
    meshFaceTable.push(ti);
    let ei = -1;
    if (wantFaces && m.edgeTable && mesh.edges) {
      const t = m.edgeTable;
      ei = edgeTableOf.get(t) ?? -1;
      if (ei < 0) {
        ei = edgeTables.length;
        edgeTables.push(t);
        edgeTableOf.set(t, ei);
      }
    }
    meshEdgeTable.push(ei);
  };

  // ── 선 형상(와이어프레임·곡선) ──
  const lines: LineSet3d[] = [];
  const points: PointSet3d[] = [];
  let lineSeq = 0;
  const wireCache = new Map<string, WireGeom | null>();
  const wireOf = (item: number, units: ContextUnits): WireGeom | null => {
    const k = units.lengthMm / sceneMm;
    const key = `${item}@${k}`;
    let w = wireCache.get(key);
    if (w === undefined) {
      geom.angleFactor = units.angleRad;
      const base = guard(null, () => wire.sample(item));
      w = base && k !== 1 ? { segs: base.segs.map((x) => x * k), points: base.points.map((x) => x * k) } : base;
      geom.trim();
      // 좌표가 수가 아니거나 너무 큰 선 형상(잘림 매개변수 1E30짜리 직선 등 — 깨진 파일)은 그리지 않는다
      if (w && !(finiteCoords(w.segs) && finiteCoords(w.points))) {
        w = null;
        partErrors++;
      }
      wireCache.set(key, w);
    }
    return w;
  };
  interface WireAgg {
    segs: number[];
    pts: number[];
    color: Rgba | undefined;
    layers: readonly number[];
    /** 551차: 파일이 숨긴 것(따로 묶어 id도 따로) */
    off: boolean;
  }
  /** 표현 하나를 따라가는 동안 모은 선(색·레이어별) → 선 묶음으로 */
  const flushWire = (aggs: Map<string, WireAgg>, name: string, node: StepProductNode) => {
    for (const a of aggs.values()) {
      // 자리 변환을 거쳐 좌표가 너무 커진 항목은 addWire가 항목마다 이미 뺐다(379차)
      if (a.segs.length) {
        const id = `step-line-${a.off ? `h${++hiddenSeq}` : ++lineSeq}`;
        const o = originOf(a.segs);
        const ls: LineSet3d = { id, name, positions: relativeFloat32(a.segs, o), group: node.name };
        if (o) ls.origin = o;
        if (a.color) ls.color = a.color;
        lines.push(ls);
        (node.lineIds ??= []).push(id);
        for (const li of a.layers) layerLines[li]!.push(id);
      }
      if (a.pts.length) {
        const id = `step-point-${a.off ? `h${++hiddenSeq}` : ++lineSeq}`;
        const o = originOf(a.pts);
        const ps: PointSet3d = { id, name, positions: relativeFloat32(a.pts, o), group: node.name };
        if (o) ps.origin = o;
        if (a.color) ps.color = a.color;
        points.push(ps);
        (node.lineIds ??= []).push(id);
        for (const li of a.layers) layerLines[li]!.push(id);
      }
    }
  };
  const addWire = (aggs: Map<string, WireAgg>, item: number, r: RepInfo, matrix: M4, node: StepProductNode) => {
    const off = under > 0 || hiddenHere(item);
    if (off) {
      hiddenItems.add(item);
      node.hidden ??= 0;
      if (!opts.hidden) return;
    }
    const w = wireOf(item, r.units);
    if (!w) return;
    placed++;
    pickUnits(r.units);
    const color = styles.curveColors.get(item);
    const layers = itemLayer(item);
    const key = `${color ? color.join(',') : ''}|${layers.join()}${off ? '|h' : ''}`;
    let a = aggs.get(key);
    if (!a) aggs.set(key, (a = { segs: [], pts: [], color, layers, off }));
    const s0 = a.segs.length;
    const p0 = a.pts.length;
    appendWorld(a.segs, w.segs, matrix);
    appendWorld(a.pts, w.points, matrix);
    // 자리 변환(깨진 파일의 배율 등)을 거쳐 좌표가 VIEW_LIMIT 밖이 된 항목은 그 항목만 뺀다 — 묶음 통째로 빼면 같은 표현의
    // 멀쩡한 선·점까지 안 보였다(379차). 389차: 한도를 MAX_COORD에서 코어와 같은 VIEW_LIMIT로 — wireOf는 MAX_COORD만 보므로 단위 행렬 자리도 본다
    if (!(finiteCoords(a.segs, undefined, s0, VIEW_LIMIT) && finiteCoords(a.pts, undefined, p0, VIEW_LIMIT))) {
      a.segs.length = s0;
      a.pts.length = p0;
      partErrors++;
    }
  };

  const visitedReps = new Set<number>();
  const consumedNauo = new Set<number>();
  /** 지금 따라가는 길의 표현(사상 항목이 자기·조상 표현을 비추는 순환 — 깨진 파일 — 을 끊는다) */
  const repPath = new Set<number>();
  /** 표현 하나의 항목들 */
  const visitRep = (repId: number, matrix: M4, node: StepProductNode, pd: number, depth: number, color: Rgba | undefined) => {
    const r = rep(repId);
    if (!r || repPath.has(repId)) return;
    if (depth > 32) {
      deepCut++;
      return;
    }
    if (full()) return;
    // 표현을 따라가는 것도 자리로 센다 — 끝의 형상을 읽지 못해 그물이 생기지 않는 깨진 조립도 거듭제곱으로 따라가 멈췄다(57차 퍼징 둘째 판)
    placed++;
    repPath.add(repId);
    visitedReps.add(repId);
    const prevLayer = curLayer;
    const off = +hiddenHere(repId);
    under += off;
    const rl = hasLayers ? layerOf.get(repId) : undefined;
    if (rl !== undefined) curLayer = rl;
    const prevOverride = curOverride;
    curOverride = over(contextOverride(repId), curOverride);
    let wires: Map<string, WireAgg> | null = null;
    const hasBrep = r.items.some((it) => {
      const t = f.typeOf(it);
      return isMeshableType(t) && !isTessellatedType(t);
    });
    for (const it of r.items) {
      if (full()) break;
      const t = f.typeOf(it);
      if (isMeshableType(t)) {
        // B-rep과 같은 표현에 함께 있는 삼각형 근사(geometric_link 있음)는 겹치므로 건너뛴다
        if (hasBrep && isTessellatedType(t) && hasGeometricLink(f, it)) continue;
        pickUnits(r.units);
        instance(it, r, matrix, node, color);
      } else if (t === 'MAPPED_ITEM') {
        // 사상 원천이나 사상된 표현을 읽지 못하면 그 자리(하위 조립·부품 한 벌)를 빼고 읽지 못한 부분으로 센다(397차 — 전에는 말없이 건너뜀)
        const mi = f.get(it);
        const src = mi ? f.get(refId(mi.args[1])) : undefined;
        if (!mi || !src) {
          partErrors++;
          continue;
        }
        const mappedRep = refId(src.args[1]);
        const mr = rep(mappedRep);
        if (!mr) {
          partErrors++;
          continue;
        }
        const mo = placement(refId(src.args[0]), mr.units);
        const mt = placement(refId(mi.args[2]), r.units);
        // 사상 원천·대상 배치를 읽지 못하면 단위 변환(원점)에 놓지 않고 같은 길로 뺀다(403차 — 전에는 `identity()`로 원점에 말없이 그림)
        // 406차: 사상 원천 배치의 역행렬이 특이하면(배율이 아주 작거나 커서) 같은 길로 뺀다 — 전에는 단위로 보고 대상 배치에 배율 1로 그렸다
        const io = mo && invert(mo);
        if (!io || !mt) {
          partErrors++;
          continue;
        }
        const T = mul(mt, io);
        const owner = repOwner.get(mappedRep);
        const use = owner !== undefined ? children.get(pd)?.find((u) => u.child === owner && !consumedNauo.has(u.nauo)) : undefined;
        const col = styles.colors.get(it) ?? color;
        const saveLayer = curLayer;
        const ml = hasLayers ? layerOf.get(it) : undefined;
        if (ml !== undefined) curLayer = ml;
        const link = [it, use?.nauo ?? 0];
        pathPush(link);
        const saveOverride = curOverride;
        curOverride = over(contextOverride(it), curOverride);
        const off = +hiddenHere(it);
        under += off;
        if (use && owner !== undefined) {
          consumedNauo.add(use.nauo);
          // 553차: 사상 항목으로 놓인 자리도 그 자리에 붙은 속성을 읽는다(전에는 쓰임 번호를 넘기지 않아 빠졌다)
          const child = makeNode(owner, use.name, use.nauo);
          node.children.push(child);
          visitPd(owner, mul(matrix, T), child, depth + 1, col);
        } else if (!repPath.has(mappedRep)) {
          // 441차: 원천 표현에 같은 좌표로 이은 표현(SRR — 형상을 이은 표현에 둔 꼴)도 같은 행렬로 놓는다(제품 쪽 repsOfPd 꼴 — 다른 제품의 표현은 넘지 않음).
          // 전에는 원천 표현 하나만 보아 사상 자리마다 형상이 빠졌다. 원천이 지금 길에 있으면(자기·조상을 비추는 고리) 옛 동작대로 통째로 끊는다
          const M = mul(matrix, T);
          for (const lr of linkedReps([mappedRep], owner)) visitRep(lr, M, node, pd, depth + 1, col);
        }
        under -= off;
        curOverride = saveOverride;
        pathPop(link);
        curLayer = saveLayer;
      } else {
        // 527차: 형상 묶음 안의 곡선 경계 곡면(GEOMETRICALLY_BOUNDED_SURFACE_SHAPE_REPRESENTATION)은 그물로 — 묶음의 곡선 · 점은 아래 선 그림 그대로(선 그림은 그 곡면을 건너뜀)
        if (t === 'GEOMETRIC_SET' && boundedSurfaces(f, it).length) {
          pickUnits(r.units);
          instance(it, r, matrix, node, color);
        }
        if (wantCurves && isWireItemType(f, it)) addWire((wires ??= new Map()), it, r, matrix, node);
      }
    }
    if (wires) flushWire(wires, text(f.get(repId)?.args[0]) || node.name, node);
    curLayer = prevLayer;
    curOverride = prevOverride;
    under -= off;
    repPath.delete(repId);
  };
  const productProps = guard(new Map<number, StepProductProps>(), () => readProductProps(f));
  const makeNode = (pd: number, instanceName?: string, nauo = 0): StepProductNode => {
    placed++;
    const pn = productName(pd);
    productCount.set(pd, (productCount.get(pd) ?? 0) + 1);
    const n: StepProductNode = { name: pn.name, productId: pn.id, def: pd, meshIds: [], children: [] };
    if (instanceName !== undefined) n.instance = instanceName;
    // 552차: 자리(조립 쓰임)에 붙은 속성은 그 자리의 마디에만. 553차: 재질 · 밀도도(그 자리에서는 부품 것보다 앞선다)
    const pp = atPlace(productProps.get(pd), nauo ? productProps.get(nauo) : undefined);
    if (pp) n.props = pp;
    return n;
  };
  const path = new Set<number>();
  /** 제품 정의의 첫 자리 세계 변환(PMI를 그 부품 자리에 놓는다) */
  const pdWorld = new Map<number, M4>();
  /** 자리 변환을 읽지 못한 쓰임 아래의 제품 정의(405차) — 다른 자리에 놓이지 않았으면 PMI·저장된 보기도 원점에 놓지 않는다 */
  const lostPd = new Set<number>();
  /** 자리 변환을 읽지 못한 쓰임 아래: 모델 트리 마디(이름)만 만들고 형상은 그리지 않는다(405차) */
  const visitLost = (pd: number, node: StepProductNode, depth: number) => {
    if (path.has(pd) || depth > 32) return;
    path.add(pd);
    lostPd.add(pd);
    for (const use of children.get(pd) ?? []) {
      if (full()) break;
      const child = makeNode(use.child, use.name, use.nauo);
      node.children.push(child);
      visitLost(use.child, child, depth + 1);
    }
    path.delete(pd);
  };
  const visitPd = (pd: number, matrix: M4, node: StepProductNode, depth: number, color: Rgba | undefined) => {
    if (path.has(pd)) return;
    if (depth > 32) {
      deepCut++;
      deepPd.add(pd);
      return;
    }
    path.add(pd);
    if (!pdWorld.has(pd)) pdWorld.set(pd, matrix);
    if (!isIdentity(matrix) && !node.matrix) node.matrix = Array.from(matrix);
    const reps = repsOfPd(pd);
    for (const r of reps) visitRep(r, matrix, node, pd, depth, color);
    // 조립의 표현을 모두 숨겼으면 그 아래 부품도
    const off = +(reps.length > 0 && reps.every(hiddenHere));
    under += off;
    for (const use of children.get(pd) ?? []) {
      if (consumedNauo.has(use.nauo)) continue;
      if (full()) break;
      const T = nauoTransform(use.nauo, pd, use.child);
      const child = makeNode(use.child, use.name, use.nauo);
      node.children.push(child);
      // 405차: 자리 변환을 읽지 못한 쓰임은 마디(이름)만 남기고 그 아래 형상은 빼서 「읽지 못해 뺀 부분」에 센다(전: 부모 원점에 말없이)
      if (!T) {
        // 554차: 다른 파일의 개체인 부품은 배치도 그 파일에 있어 읽을 것이 없다
        if (!f.references.has(use.child)) partErrors++;
        visitLost(use.child, child, depth + 1);
        continue;
      }
      // 자리로 가는 길: NAUO와 그 자리 변환 관계(CONTEXT_DEPENDENT_SHAPE_REPRESENTATION의 표현 관계)
      const link = [use.nauo, nauoRel.get(use.nauo) ?? 0];
      pathPush(link);
      visitPd(use.child, mul(matrix, T), child, depth + 1, color);
      pathPop(link);
    }
    under -= off;
    path.delete(pd);
  };

  // 뿌리 단위 먼저 정한다(변환 행렬이 장면 단위를 쓴다)
  const pdIds = f.idsOfType('PRODUCT_DEFINITION').concat(
    f.idsOfType('PRODUCT_DEFINITION_WITH_ASSOCIATED_DOCUMENTS'),
    f.idsOfType('COMPOSITE_ASSEMBLY_DEFINITION'),
    f.idsOfType('COMPOSITE_ASSEMBLY_SEQUENCE_DEFINITION'),
  );
  const roots = pdIds.filter((pd) => !isChild.has(pd) && (pdReps.has(pd) || children.has(pd)));
  for (const pd of roots) {
    for (const r of repsOfPd(pd)) {
      const ri = rep(r);
      if (ri) pickUnits(ri.units);
    }
  }
  if (sceneUnits === 'unknown') for (const u of ctxCache.values()) pickUnits(u);
  if (sceneUnits === 'unknown') {
    // 첫 표현 맥락
    for (const id of f.idsOfType('GEOMETRIC_REPRESENTATION_CONTEXT')) {
      pickUnits(contextUnits(f, id));
      if (sceneUnits !== 'unknown') break;
    }
  }

  // 진행률용 면 수 추정
  totalFaceEstimate = f.idsOfType('ADVANCED_FACE').length + f.idsOfType('FACE_SURFACE').length + f.idsOfType('FACE').length + f.idsOfType('COMPLEX_TRIANGULATED_FACE').length + f.idsOfType('TRIANGULATED_FACE').length;
  progress(0.1, '삼각화');
  const tMesh0 = now();
  const products: StepProductNode[] = [];
  for (const pd of roots) {
    const node = makeNode(pd);
    products.push(node);
    visitPd(pd, identity(), node, 0, undefined);
  }
  // 554차: 형상이 다른 파일에 있는 부품 — 형상(그리지 못한 것 · 숨긴 것 포함)이 있는 마디나 그 아래에 있는 마디에는 적지 않는다(도면 · CAD 원본을 가리키는 문서일 뿐)
  const outside = guard(new Map<number, ExternalFile[]>(), () => {
    const ownerOf = (r: number): number | undefined => repOwner.get(r) ?? linkedReps([r], undefined).flatMap((x) => srrLinks.get(x) ?? []).map((x) => repOwner.get(x)).find((x) => x !== undefined);
    return readExternalFiles(f, ownerOf);
  });
  const outsideParts = new Map<number, { name: string; files: ExternalFile[] }>();
  if (outside.size) {
    const shaped = (pd: number): boolean => repsOfPd(pd).some((r) => rep(r)?.items.some((it) => isMeshableType(f.typeOf(it)) || f.typeOf(it) === 'MAPPED_ITEM' || isWireItemType(f, it)));
    const tell = (n: StepProductNode): boolean => {
      let has = n.meshIds.length > 0 || !!n.lineIds || n.hidden !== undefined || shaped(n.def!);
      for (const c of n.children) if (tell(c)) has = true;
      const files = has ? undefined : outside.get(n.def!);
      if (!files) return has;
      n.files = files;
      outsideParts.set(n.def!, { name: n.name, files });
      return true;
    };
    products.forEach(tell);
  }
  // 429차: 깊이 상한에서 멈춘 제품 정의와 그 아래 제품 정의 — 놓인 자리가 없으니 그 PMI·보기는 원점에 놓지 않고, 그 표현은 구조 밖 형상으로 원점에 그리지 않는다(깊이 경고에 셈)
  const deepBelow = new Set<number>();
  for (const stack = [...deepPd]; stack.length; ) {
    const pd = stack.pop()!;
    if (deepBelow.has(pd)) continue;
    deepBelow.add(pd);
    for (const use of children.get(pd) ?? []) stack.push(use.child);
  }
  // 430차: 장면 한도에 걸렸으면 제품 구조 안(뿌리에서 닿는) 제품 정의 — 그 가운데 놓인 자리가 없는 것은 한도 밖이라 그 PMI·보기를 원점에 놓지 않는다(장면 한도 경고에 듦)
  const inTree = new Set<number>();
  if (capped) {
    for (const stack = [...roots]; stack.length; ) {
      const pd = stack.pop()!;
      if (inTree.has(pd)) continue;
      inTree.add(pd);
      for (const use of children.get(pd) ?? []) stack.push(use.child);
    }
  }
  // 431차: 놓인 자리가 없는 부품(자리 변환을 읽지 못한 쓰임 아래 — 405차 lostPd, 깊이 상한 아래 — 429차 deepBelow)과 그 아래 부품의 표현 — 같은 좌표로 이은 표현까지.
  // 그물이 0일 때 아래 구조 밖 형상 길·홀로 있는 입체 길이 그것을 원점에 그리지 않는다(이미 읽지 못해 뺀 부분·깊이 경고에 셈). 전에는 자리 못 읽은 부품의 표현과
  // 깊이 상한 아래 부품의 이은 표현(제품 정의 모양에 바로 잇지 않은 것)을 원점에 그렸다
  const unplacedReps = new Set<number>();
  if (!meshes.length && (lostPd.size || deepBelow.size)) {
    const seen = new Set<number>();
    for (const stack = [...lostPd, ...deepBelow]; stack.length; ) {
      const pd = stack.pop()!;
      if (seen.has(pd) || pdWorld.has(pd)) continue;
      seen.add(pd);
      for (const r of repsOfPd(pd)) unplacedReps.add(r);
      for (const use of children.get(pd) ?? []) stack.push(use.child);
    }
  }
  // 440·441차: 사상으로만 놓이는 표현 — 다른 표현의 사상 항목이 가리키는 사상 원천과, 그 원천에 같은 좌표로 이은 표현(441차 — 사상 방문이 같은 행렬로 따라간다).
  // 그물이 0이면(사상 항목의 배치를 읽지 못해 뺐으면 — 읽지 못해 뺀 부분에 셈) 구조 밖 형상 길·홀로 있는 입체 길이 이것을 제 좌표에 그리지 않는다. 전에는 행렬 없이 제 좌표에 그렸다.
  // 모양 정의 표현으로도 쓰인 표현(제품 정의 모양에 바로 이은 표현 — 제자리로 쓰임)은 빼고, 그런 원천에 이은 표현도 세지 않는다.
  // 원천 무리(원천과 이은 표현) 안의 사상 항목(자기를 비추는 고리)은 그 원천을 놓지 못하므로 세지 않는다 — 다른 표현이 비추지 않으면 쓰이지 않는 원천처럼 지금 길대로 그린다
  let mappedOnly: Set<number> | undefined;
  const mappedOnlyReps = (): Set<number> => {
    if (mappedOnly) return mappedOnly;
    const out = new Set<number>();
    mappedOnly = out;
    if (!f.idsOfType('REPRESENTATION_MAP').length) return out;
    const sdrReps = new Set<number>([...repOwner.keys(), ...unlinkedReps]);
    const groups = new Map<number, number[]>();
    for (const h of f.allIds()) {
      const ht = f.typeOf(h);
      if (!ht.endsWith('REPRESENTATION') && ht !== 'COMPLEX') continue;
      for (const it of rep(h)?.items ?? []) {
        if (f.typeOf(it) !== 'MAPPED_ITEM') continue;
        const mi = f.get(it);
        const map = mi ? f.get(refId(mi.args[1])) : undefined;
        const r = map ? refId(map.args[1]) : 0;
        if (!r || sdrReps.has(r)) continue;
        let group = groups.get(r);
        if (!group) groups.set(r, (group = linkedReps([r], undefined)));
        if (group.includes(h)) continue;
        for (const g of group) if (!sdrReps.has(g)) out.add(g);
      }
    }
    return out;
  };
  // 442차: 사상 방문이 같은 행렬로 따라가는 제품 고리를 못 읽은 모양 정의 표현(398차) — 사상 원천 무리(원천과 같은 좌표로 이은 표현, 사상 방문과 같은 linkedReps 셈)에 든
  // unlinkedReps. 원천 무리 안의 사상 항목(자기를 비추는 고리)은 440·441차처럼 세지 않는다. 그런 표현이 없거나 사상 원천이 없으면 훑지 않는다.
  // 값은 구조 밖 형상 길에서 그 표현을 도는 차례(1부터 — 443차)
  const mappedUnlinkedReps = (): Map<number, number> => {
    const out = new Map<number, number>();
    if (!unlinkedReps.length || !f.idsOfType('REPRESENTATION_MAP').length) return out;
    const unlinked = new Set(unlinkedReps);
    const groups = new Map<number, number[]>();
    /** 사상 항목을 든 표현 → 그 사상이 놓는 원천 무리의 표현 */
    const placesInto: [number, number][] = [];
    for (const h of f.allIds()) {
      const ht = f.typeOf(h);
      if (!ht.endsWith('REPRESENTATION') && ht !== 'COMPLEX') continue;
      for (const it of rep(h)?.items ?? []) {
        if (f.typeOf(it) !== 'MAPPED_ITEM') continue;
        const mi = f.get(it);
        const map = mi ? f.get(refId(mi.args[1])) : undefined;
        const r = map ? refId(map.args[1]) : 0;
        if (!r) continue;
        let group = groups.get(r);
        if (!group) groups.set(r, (group = linkedReps([r], repOwner.get(r))));
        if (group.includes(h)) continue;
        for (const g of group) {
          if (unlinked.has(g)) out.set(g, 1);
          placesInto.push([h, g]);
        }
      }
    }
    // 443차: 미룬 표현이 사상으로(가운데 사상 원천을 거쳐도) 다른 미룬 표현을 놓으면 놓이는 쪽은 놓는 쪽 다음 차례 — 전에는 미룬 표현을 모두 한 차례에서 개체 차례로 돌아,
    // 놓이는 쪽이 먼저 적혔고 놓는 쪽의 바깥 사상 배치를 못 읽었으면 놓이는 쪽을 제 좌표에 그린 뒤 사상 자리에 또 그렸다(같은 구조가 번호 차례에 따라 다른 그림).
    // 서로 놓는 고리(깨진 파일)는 미룬 표현 수 + 33번 돌고 멈춘다
    const rank = new Map<number, number>(out);
    for (let round = 0, moved = out.size > 0; moved && round < out.size + 33; round++) {
      moved = false;
      for (const [h, g] of placesInto) {
        const from = rank.get(h);
        if (from === undefined) continue;
        const to = from + (out.has(g) ? 1 : 0);
        if (to <= (rank.get(g) ?? 0)) continue;
        rank.set(g, to);
        moved = true;
      }
    }
    for (const g of out.keys()) out.set(g, rank.get(g)!);
    return out;
  };
  // 제품 구조 밖의 형상(구조가 없거나 이어지지 않은 표현)
  if (!meshes.length) {
    const mappedReps = new Set<number>();
    for (const id of f.idsOfType('REPRESENTATION_MAP')) {
      const e = f.get(id);
      if (e) mappedReps.add(refId(e.args[1]));
    }
    const onlyMapped = mappedOnlyReps();
    const orphan: StepProductNode = { name: opts.name ?? 'STEP', productId: '', meshIds: [], children: [] };
    // 제품 구조에서 선 형상을 하나도 못 찾았으면 구조 밖 선 형상도 찾는다
    const orphanWires = wantCurves && lines.length === 0 && points.length === 0;
    // 442차: 사상 원천 무리에 든 제품 고리를 못 읽은 모양 정의 표현은 끝으로 미룬다(개체 차례를 한 번 돈 뒤 꼬리로 — 443차: 차례 값이 작은 것부터, 같은 값은 개체 차례로) — 전에는
    // 그 표현이 사상 항목을 든 표현보다 먼저 적혔으면 제 좌표에 한 번 그리고 뒤 사상 방문이 사상 자리마다 또 그려, 같은 구조가 개체 번호 차례에 따라 다른 그림이었다. 사상 방문이 놓지
    // 않았으면(사상 배치를 모두 못 읽음 — 읽지 못해 뺀 부분에 셈) 440차 판단대로 제 좌표에 그린다
    const later = mappedUnlinkedReps();
    const byRank = new Map<number, number[]>();
    let lastRank = 0;
    for (const id of later.size ? f.allIds() : []) {
      const k = later.get(id);
      if (k === undefined) continue;
      let l = byRank.get(k);
      if (!l) byRank.set(k, (l = []));
      l.push(id);
      lastRank = Math.max(lastRank, k);
    }
    const tail: number[] = [];
    for (let k = 1; k <= lastRank; k++) for (const id of byRank.get(k) ?? []) tail.push(id);
    for (let q = 0; q < f.count + tail.length; q++) {
      const id = q < f.count ? f.allIds()[q]! : tail[q - f.count]!;
      if (q < f.count && later.has(id)) continue;
      if (visitedReps.has(id) || mappedReps.has(id) || unplacedReps.has(id)) continue;
      if (onlyMapped.has(id)) continue;
      const t = f.typeOf(id);
      if (!t.endsWith('REPRESENTATION') && t !== 'COMPLEX') continue;
      if (t === 'DRAUGHTING_MODEL' || t === 'MECHANICAL_DESIGN_GEOMETRIC_PRESENTATION_REPRESENTATION') continue;
      // 527차: PCURVE의 정의 표현(ISO 10303-43 definitional_representation — 문맥이 parametric_representation_context)은 곡면의 매개변수(u, v) 공간 2D 곡선이다.
      // 제품에 잇지 않은 표현으로 읽혀 z = 0 평면에 모형 좌표 선으로 그려졌다(곡선 경계 곡면 파일의 선 408개 점이 모두 z = 0)
      if (t === 'DEFINITIONAL_REPRESENTATION') continue;
      const r = rep(id);
      if (!r || !r.items.some((it) => isMeshableType(f.typeOf(it)) || f.typeOf(it) === 'MAPPED_ITEM' || (orphanWires && isWireItemType(f, it)))) continue;
      visitRep(id, identity(), orphan, 0, 0, undefined);
    }
    if (orphan.meshIds.length || orphan.lineIds?.length) products.push(orphan);
  }
  // 제품에 잇지 못한 모양 정의 표현의 형상이 위 어느 길로도 그려지지 않았으면 읽지 못해 뺀 부분으로 센다(398차 — 전에는 말없이 빠짐; 그물이 0이면 아래 홀로 있는 입체 길이 그린다)
  if (meshes.length && !full()) {
    for (const r of new Set(unlinkedReps)) {
      if (visitedReps.has(r)) continue;
      if (rep(r)?.items.some((it) => isMeshableType(f.typeOf(it)) || f.typeOf(it) === 'MAPPED_ITEM' || (wantCurves && isWireItemType(f, it)))) partErrors++;
    }
  }
  // 표현 밖에 홀로 있는 입체(표현이 없는 파일)
  // 429차: 깊이 상한에서 멈춘 조립이 있으면 타지 않는다 — 그 입체는 멈춘 자리 아래 표현 안에 있어 원점에 그리게 된다(깊이 경고에 셈)
  // 430차: 장면 한도에 걸린 파일도 같다 — 그 입체는 한도 밖 부품의 표현 안에 있다(장면 한도 경고에 듦)
  // 551차: 숨긴 형상만 그린 판(StepOptions.hidden)도 이 길을 탄다 — 그리지 않은 판과 같은 입체가 나오게
  if (!meshSeq && !deepCut && !capped) {
    const lone: StepProductNode = { name: opts.name ?? 'STEP', productId: '', meshIds: [], children: [] };
    const used = new Set<number>();
    // 431차: 자리 변환을 읽지 못한 쓰임 아래 부품의 표현에 든 입체도 원점에 그리지 않는다(읽지 못해 뺀 부분에 셈)
    const unplacedItems = new Set<number>();
    for (const r of unplacedReps) for (const it of rep(r)?.items ?? []) unplacedItems.add(it);
    // 440·441차: 사상으로만 놓이는 표현(사상 원천과 그 SRR 이은 표현 — 위 mappedOnlyReps)의 입체도 제 좌표에 그리지 않는다
    for (const r of mappedOnlyReps()) for (const x of rep(r)?.items ?? []) unplacedItems.add(x);
    // 549차: 숨긴 표현 · 자리 아래의 입체도(hiddenItems)
    for (const x of hiddenItems) unplacedItems.add(x);
    for (const t of ['MANIFOLD_SOLID_BREP', 'BREP_WITH_VOIDS', 'FACETED_BREP', 'SHELL_BASED_SURFACE_MODEL', 'TESSELLATED_SOLID']) {
      for (const id of f.idsOfType(t)) {
        if (used.has(id) || unplacedItems.has(id)) continue;
        used.add(id);
        instance(id, { id: 0, type: '', items: [], units: DEFAULT_UNITS }, identity(), lone, undefined);
      }
    }
    if (lone.meshIds.length) products.push(lone);
  }
  // ── PMI ──
  let pmiMeta: StepPmi | undefined;
  let pmiText = 0;
  if (wantPmi) {
    const anns = guard([], () => findAnnotations(f, (id) => rep(id)?.items ?? null));
    // 417차: 규격 밖 PMI 값(수 아님·뒤집힌 ± 공차·음수 기하 공차 크기)은 그 값만 빼고 읽지 못해 뺀 부분으로 센다(전: 「?」·뒤집힌 공차를 말없이)
    const semantic = guard([], () => semanticPmi(f, undefined, () => partErrors++));
    const rawViews = guard([], () => readSavedViews(f, geom, () => partErrors++));
    if (anns.length || semantic.length || rawViews.length) {
      pmiMeta = { presentations: [], semantic };
      // 제도 모형 → 놓을 자리(그 모형이 딸린 제품의 첫 자리)와 단위
      let links: Map<number, number[]> | null = null;
      const allLinks = (): Map<number, number[]> => {
        if (links) return links;
        links = new Map();
        for (const t of ['REPRESENTATION_RELATIONSHIP', 'SHAPE_REPRESENTATION_RELATIONSHIP']) {
          for (const id of f.idsOfType(t)) {
            const e = f.get(id);
            if (!e || (e.parts && partOf(e, 'REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION'))) continue;
            const args = e.parts ? (partOf(e, 'REPRESENTATION_RELATIONSHIP')?.args ?? []) : e.args;
            const a = refId(args[2]);
            const b = refId(args[3]);
            if (!a || !b) continue;
            for (const [x, y] of [
              [a, b],
              [b, a],
            ] as const) {
              let l = links.get(x);
              if (!l) links.set(x, (l = []));
              l.push(y);
            }
          }
        }
        return links;
      };
      const ownerOfRep = (start: number): number => {
        const direct = repOwner.get(start);
        if (direct !== undefined) return direct;
        const L = allLinks();
        const seen = new Set([start]);
        const queue = [start];
        while (queue.length && seen.size < 64) {
          const x = queue.shift()!;
          for (const y of L.get(x) ?? []) {
            if (seen.has(y)) continue;
            const o = repOwner.get(y);
            if (o !== undefined) return o;
            seen.add(y);
            queue.push(y);
          }
        }
        return 0;
      };
      let dmia: Map<number, number> | null = null;
      const placeOf = new Map<number, { m: M4 | null; deep?: boolean; cap?: boolean; k: number; angle: number; name: string }>();
      const place = (model: number) => {
        let p = placeOf.get(model);
        if (p) return p;
        const r = model ? rep(model) : null;
        const u = r?.units.known ? r.units : null;
        let pd = model ? ownerOfRep(model) : 0;
        if (!pd && model) {
          if (!dmia) {
            dmia = new Map();
            for (const id of f.idsOfType('DRAUGHTING_MODEL_ITEM_ASSOCIATION')) {
              const e = f.get(id);
              if (!e) continue;
              const dm = refId(e.args[3]);
              if (dm && !dmia.has(dm)) {
                const owner = productDefinitionOf(f, refId(e.args[2]));
                if (owner) dmia.set(dm, owner);
              }
            }
          }
          pd = dmia.get(model) ?? 0;
        }
        // 제도 모형 개체가 없을 수 있다(깨진 파일 — 57차 퍼징의 TypeError)
        const me = model ? f.get(model) : undefined;
        // 405차: 자리 변환을 읽지 못한 쓰임 아래에만 있는 부품이면 원점에 놓지 않는다(m null — 그 주석·보기를 빼고 센다)
        const lostHere = !!pd && lostPd.has(pd) && !pdWorld.has(pd);
        // 429차: 깊이 상한에서 멈춘 조립 아래에만 있는 부품도 원점에 놓지 않는다(m null · deep — 그 주석·보기를 빼고 깊이 경고에 센다)
        const deepHere = !!pd && !lostHere && deepBelow.has(pd) && !pdWorld.has(pd);
        // 430차: 장면 한도로 방문하지 못한 부품도 원점에 놓지 않는다(m null · cap — 그 주석·보기는 빼고 장면 한도 경고에 든다)
        const capHere = !!pd && !lostHere && !deepHere && inTree.has(pd) && !pdWorld.has(pd);
        p = { m: lostHere || deepHere || capHere ? null : (pd && pdWorld.get(pd)) || identity(), k: u ? u.lengthMm / sceneMm : 1, angle: u ? u.angleRad : 1, name: me ? text(me.args[0]) || text(partOf(me, 'REPRESENTATION')?.args[0]) : '' };
        if (deepHere) p.deep = true;
        if (capHere) p.cap = true;
        placeOf.set(model, p);
        return p;
      };
      let pmiSeq = 0;
      /** 제도 모형 → 그 모형에 든 표현 PMI 선 묶음 id(저장된 보기용) */
      const modelPmi = new Map<number, string[]>();
      // 주석 하나를 읽다가 오류가 나면 그 주석만 뺀다(guard)
      const addAnnotation = (a: (typeof anns)[number]): void => {
        if (styles.hidden.has(a.id)) return;
        const pl = place(a.model);
        geom.angleFactor = pl.angle;
        const w = a.item ? wire.sample(a.item) : null;
        // 글자(TEXT_LITERAL): 내장 획 글꼴로 선분(곡선과 함께 들어 있어도)
        const lits = a.item ? textLiterals(f, a.item) : [];
        const txt = lits.length ? textSegments(f, geom, lits, styleTextHeight(f, a.styles), opts.glyphs) : null;
        if (txt && txt.drawn < lits.length) pmiText += lits.length - txt.drawn;
        const raw = [...(w?.segs ?? []), ...(txt?.segs ?? [])];
        if (!raw.length) {
          if (!lits.length && (a.type === 'ANNOTATION_TEXT_OCCURRENCE' || (a.item && f.typeOf(a.item).startsWith('TEXT_LITERAL')))) pmiText++;
          return;
        }
        if (!pl.m) {
          if (pl.deep) deepCut++;
          else if (!pl.cap) partErrors++;
          return;
        }
        const segs: number[] = [];
        appendWorld(segs, pl.k === 1 ? raw : raw.map((x) => x * pl.k), pl.m);
        // 389차: 놓은 세계 좌표는 코어와 같은 VIEW_LIMIT로 — 넘으면 그 주석만 뺀다
        if (!finiteCoords(segs, undefined, 0, VIEW_LIMIT)) {
          partErrors++;
          return;
        }
        const id = `step-pmi-${++pmiSeq}`;
        const o = originOf(segs);
        const ls: LineSet3d = { id, name: a.name || 'PMI', positions: relativeFloat32(segs, o) };
        if (o) ls.origin = o;
        const col = styles.curveColorOf(a.styles);
        if (col) ls.color = col;
        lines.push(ls);
        if (hasLayers) {
          for (const li of layerOf.get(a.id) ?? layerOf.get(a.item) ?? noLayer) layerLines[li]!.push(id);
        }
        const pres: StepPmiPresentation = { id, name: a.name, type: a.type, stepId: a.id };
        if (a.plane) pres.plane = a.plane;
        if (pl.name) pres.model = pl.name;
        pmiMeta!.presentations.push(pres);
        (modelPmi.get(a.model) ?? modelPmi.set(a.model, []).get(a.model)!).push(id);
      };
      for (const a of anns) guard(undefined, () => addAnnotation(a));
      // 저장된 보기: 카메라가 든 제도 모형 자리·단위로 옮기고, 그 모형의 표현 PMI를 함께
      if (rawViews.length) {
        const views: StepSavedView[] = [];
        for (const rv of rawViews) {
          guard(undefined, () => {
            const pl = place(rv.model);
            const k = pl.k;
            const m = pl.m;
            if (!m) {
              if (pl.deep) deepCut++;
              else if (!pl.cap) partErrors++;
              return;
            }
            const pt = (p: V3): V3 => transformPoint(m, [p[0] * k, p[1] * k, p[2] * k]);
            const dv = (d: V3): V3 => normalize([m[0]! * d[0] + m[4]! * d[1] + m[8]! * d[2], m[1]! * d[0] + m[5]! * d[1] + m[9]! * d[2], m[2]! * d[0] + m[6]! * d[1] + m[10]! * d[2]]);
            const v: StepSavedView = { id: rv.id, name: rv.name, target: pt(rv.target), dir: dv(rv.dir), up: dv(rv.up), distance: rv.distance * k, projection: rv.projection, width: rv.width * k, height: rv.height * k };
            // 카메라 값이 수가 아니면(깨진 파일) 그 보기는 뺀다 — 화면 카메라가 NaN이 된다.
            // 387차: 코어가 쓸 수 있는 값(|값| ≤ VIEW_LIMIT 1e15)만 — 넘으면 그 보기를 고를 때 앱 카메라(대상·거리)가 먼 곳을 본다
            if (![...v.target, ...v.dir, ...v.up, v.distance, v.width, v.height].every((x) => Math.abs(x) <= VIEW_LIMIT)) {
              partErrors++;
              return;
            }
            const ids = modelPmi.get(rv.model);
            if (ids?.length) v.pmiIds = ids;
            views.push(v);
          });
        }
        pmiMeta.views = views;
      }
    }
  }
  const tMesh = now();

  // 경고
  const unsupported = new Map<string, number>();
  for (const m of [geom.unsupported, mesher.unsupported]) for (const [k, v] of m) unsupported.set(k, (unsupported.get(k) ?? 0) + v);
  for (const [k, v] of [...unsupported].sort((a, b) => b[1] - a[1])) warnings.push(`지원하지 않는 개체 ${k} ${v}개`);
  if (failedFaces) {
    // 511차(자르지 말 것): 까닭은 모두 — 전에는 많은 넷만 적어 개수의 합이 못 한 면 수보다 적은데도 더 있다는 말이 없었다
    const why = [...failReasons]
      .sort((a, b) => b[1] - a[1])
      .map(([k, v]) => `${k} ${v}`)
      .join(', ');
    warnings.push(`삼각화하지 못한 면 ${failedFaces}개 / ${faces}개 (${why})`);
  }
  if (wire.unbounded) warnings.push(`끝이 없는 곡선(LINE 등) ${wire.unbounded}개는 그리지 않았다`);
  const skippedSurf = wire.skipped.get('곡면') ?? 0;
  if (skippedSurf) warnings.push(`선 형상 묶음 안의 곡면 ${skippedSurf}개는 그리지 않았다(경계가 없는 곡면)`);
  if (pmiText) warnings.push(`PMI 글자(ANNOTATION_TEXT 등) ${pmiText}개는 그리지 못했다(글이 비었거나 배치가 없음)`);
  if (outsideParts.size) warnings.push(outsideWarning([...outsideParts.values()]));
  if (capped) warnings.push(`조립 자리가 ${MAX_PLACEMENTS}개를 넘어 나머지는 놓지 않았다(같은 하위 조립을 층마다 거듭 쓴 파일일 수 있음)`);
  // 429차: 조립 깊이 상한(32단)에서 멈춘 자리(제품·사상 항목)와 그 아래 부품의 PMI·저장된 보기 — 전에는 말없이 빠지고 PMI는 원점에 그려졌다
  if (deepCut) warnings.push(`조립 깊이가 32단을 넘는 자리 ${deepCut}곳은 놓지 않았다(형상·PMI)`);
  // 402차: 읽지 못한 점이 있어 그리지 않은 선 형상·PMI의 다각 고리
  partErrors += wire.broken;
  // 409차: VECTOR 크기를 읽지 못해 뺀 매개변수로 자른 선(와이어·주석·합성 곡선 토막·PCURVE 2D 선)
  // 410차: 반축·초점 거리를 읽지 못해(수 아님·스키마 밖) 뺀 와이어 쌍곡선·포물선
  partErrors += geom.badDims.size;
  if (partErrors) warnings.push(`읽지 못해 뺀 부분 ${partErrors}곳(형상·선·PMI·색·레이어·속성 — 읽다가 오류가 났거나 좌표가 잘못됨)`);
  if (!meshes.length && !lines.length && !points.length) {
    // 549차: 형상이 있는데 파일이 모두 숨긴 것이면 그렇게 — 「제품 구조만 있고 형상이 없는 파일」이라고 하면 틀린 말이다(emptyReason)
    if (hiddenItems.size) warnings.push(ALL_HIDDEN);
    warnings.push('그릴 형상을 찾지 못했다(B-rep·삼각형 형식 없음)');
  }

  // 경계 상자
  let bounds: Box3 | undefined;
  const lo: V3 = [Infinity, Infinity, Infinity];
  const hi: V3 = [-Infinity, -Infinity, -Infinity];
  for (const m of meshes) {
    const bb = boxOfPositions(m.positions);
    if (!bb) continue;
    const o = m.origin ?? [0, 0, 0];
    const corners: V3[] = [];
    for (let c = 0; c < 8; c++) corners.push([(c & 1 ? bb[1][0] : bb[0][0]) + o[0], (c & 2 ? bb[1][1] : bb[0][1]) + o[1], (c & 4 ? bb[1][2] : bb[0][2]) + o[2]]);
    for (const c of corners) {
      const p = m.matrix ? transformPoint(m.matrix, c) : c;
      for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k]!, p[k]!);
        hi[k] = Math.max(hi[k]!, p[k]!);
      }
    }
  }
  // 선·점(이미 세계 좌표)
  for (const set of [...lines, ...points]) {
    const p = set.positions;
    const o = set.origin ?? [0, 0, 0];
    for (let i = 0; i + 2 < p.length; i += 3)
      for (let k = 0; k < 3; k++) {
        const v = p[i + k]! + o[k]!;
        if (v < lo[k]!) lo[k] = v;
        if (v > hi[k]!) hi[k] = v;
      }
  }
  if (Number.isFinite(lo[0])) bounds = { min: lo, max: hi };

  const productCounts = [...productCount].map(([pd, n]) => {
    const pn = productName(pd);
    return { name: pn.name, productId: pn.id, instances: n };
  });
  const meta: StepMeta = {
    format: 'STEP',
    schema: f.header.schemas,
    header: f.header,
    products,
    productCounts,
    entityCount: f.count,
    stats: {
      solids,
      faces,
      failedFaces,
      triangles,
      instances: meshes.length,
      parseMs: Math.round(tParse - t0),
      meshMs: Math.round(tMesh - tMesh0),
      totalMs: Math.round(now() - t0),
    },
    lengthUnit: lengthUnit || (sceneUnits === 'unknown' ? '' : sceneUnits),
    ...(oldUnits ? { oldUnits } : {}),
    ...(hiddenSeq ? { hiddenShown: meshes.length + lines.length + points.length > hiddenSeq ? 'some' : 'all' } : {}),
  };
  if (hasLayers) {
    const layers: StepLayer[] = [];
    layerIdx.layers.forEach((l, i) => {
      if (layerMeshes[i]!.length || layerLines[i]!.length) layers.push({ name: l.name, description: l.description, visible: l.visible, meshIds: layerMeshes[i]!, lineIds: layerLines[i]! });
    });
    if (layers.length) meta.layers = layers;
  }
  if (pmiMeta && (pmiMeta.presentations.length || pmiMeta.semantic.length || pmiMeta.views?.length)) meta.pmi = pmiMeta;
  if (wantFaces && faceTables.length) {
    meta.faceKinds = FACE_KINDS;
    meta.faceTables = faceTables;
    meta.meshFaceTable = Int32Array.from(meshFaceTable);
  }
  if (wantFaces && edgeTables.length) {
    meta.edgeKinds = EDGE_KINDS;
    meta.edgeTables = edgeTables;
    meta.meshEdgeTable = Int32Array.from(meshEdgeTable);
  }
  progress(1, '완료');
  const scene: Scene3d = {
    name: opts.name ?? (baseName(f.header.name) || 'STEP'),
    units: sceneUnits,
    meshes,
    lines,
    warnings,
    meta: meta as unknown as Record<string, unknown>,
  };
  if (points.length) scene.points = points;
  if (bounds) scene.bounds = bounds;
  // 질량 속성 적분 거리: 면 표 차례로 항목마다 한 번(같은 항목을 다른 단위로 놓으면 표마다 배율)
  let props: MassPropsJob | null = null;
  if (wantFaces && opts.props !== false) {
    const targets = new Map<ItemMesh, PropsTarget>();
    faceTables.forEach((t, index) => {
      const src = tableSource.get(t);
      if (!src?.m.propsJob) return;
      let tg = targets.get(src.m);
      if (!tg) targets.set(src.m, (tg = { item: src.m.propsJob, tables: [] }));
      tg.tables.push({ index, k: src.k });
    });
    if (targets.size) props = new MassPropsJob([...targets.values()], tMesh - tMesher, opts.propsBudget ?? DEFAULT_PROPS_BUDGET);
  }
  // 면 표에 식이 없는 곡면(측정 refineFace — 앱 워커가 남겨 두었다가 화면이 달라면 보낸다)
  let surfaces: FaceSurfaceSet | null = null;
  if (wantFaces) {
    const tables = faceTables.map((t): FaceSurfaceTable | null => {
      const src = tableSource.get(t);
      const s = src?.m.faceSurfaces;
      return src && s ? { surfs: s, k: src.k, origin: src.m.origin ?? [0, 0, 0] } : null;
    });
    if (tables.some((t) => t)) surfaces = { tables };
  }
  return { scene, props, surfaces };
}

function baseName(path: string): string {
  const b = path.split(/[\\/]/).pop() ?? '';
  return b.replace(/\.(stp|step|p21)$/i, '');
}

/**
 * 좌표(와 원점)가 모두 수이고 절댓값이 MAX_COORD 안인지 — 화면은 float32 좌표·경계 상자를 쓰므로 하나라도 넘으면 문서 전체가 안 보인다.
 * from: 이 칸부터만 본다(묶음에 방금 덧붙인 항목 하나만 볼 때). limit: 자리에 놓은 세계 좌표는 VIEW_LIMIT로 본다(389차)
 */
function finiteCoords(a: ArrayLike<number>, origin?: readonly number[], from = 0, limit = MAX_COORD): boolean {
  for (let i = from; i < a.length; i++) if (!(Math.abs(a[i]!) <= limit)) return false;
  if (origin) for (const v of origin) if (!(Math.abs(v) <= limit)) return false;
  return true;
}

/**
 * 저장된 보기 카메라 값(대상·방향·위·거리·창 높이) 한도 — 코어 opencad-viewer3d의 좌표 한도 COORD_LIMIT(1e15)와 같은 수
 * (코어 상수를 해석기 쪽으로 끌어오지 않으려고 수로 둠). 카메라는 그 값을 그대로 쓰므로 1e15 밖이면 그 보기만 빼고
 * 「읽지 못해 뺀 부분」으로 센다(387차). 자리에 놓은 그물 상자·선·점·PMI 주석의 세계 좌표도 이 한도로 본다(389차 — 전에는
 * MAX_COORD(1e30) 안이면 놓고 코어가 그 항목만 빼며 3D 보기 경고만 냈다). 점 읽기·잘림 매개변수·반지름은 MAX_COORD 그대로.
 */
const VIEW_LIMIT = 1e15;

/** 선·점 묶음(세계 좌표 xyz…)이 큰 좌표면 묶음 원점(상자 가운데), 아니면 undefined — 기준은 brep.ts needsOrigin */
function originOf(src: readonly number[]): [number, number, number] | undefined {
  if (src.length < 3) return undefined;
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i + 2 < src.length; i += 3)
    for (let k = 0; k < 3; k++) {
      const v = src[i + k]!;
      if (v < lo[k]!) lo[k] = v;
      if (v > hi[k]!) hi[k] = v;
    }
  return needsOrigin(lo, hi) ? [(lo[0]! + hi[0]!) / 2, (lo[1]! + hi[1]!) / 2, (lo[2]! + hi[2]!) / 2] : undefined;
}

/** 형상 항목 좌표 xyz… → 세계 좌표로 out 뒤에 붙인다 */
function appendWorld(out: number[], src: readonly number[], m: M4): void {
  if (isIdentity(m)) {
    for (const v of src) out.push(v);
    return;
  }
  for (let i = 0; i + 2 < src.length; i += 3) {
    const x = src[i]!;
    const y = src[i + 1]!;
    const z = src[i + 2]!;
    out.push(m[0]! * x + m[4]! * y + m[8]! * z + m[12]!, m[1]! * x + m[5]! * y + m[9]! * z + m[13]!, m[2]! * x + m[6]! * y + m[10]! * z + m[14]!);
  }
}

/** 단위를 바꾼 그물의 면 표(길이 매개변수만 배율, 원뿔 반각은 그대로) — 배율을 곱하지 않은 칸까지 새 버퍼 하나에(534차 packTable) */
function scaleFaceTable(t: FaceTableData, k: number): FaceTableData {
  const params = new Float64Array(t.params);
  const cone = FACE_KINDS.indexOf('cone');
  for (let i = 0; i < t.kinds.length; i++) {
    const o = i * FACE_PARAMS;
    params[o] = params[o]! * k;
    if (t.kinds[i] !== cone) params[o + 1] = params[o + 1]! * k;
    for (let q = 5; q < 8; q++) params[o + q] = params[o + q]! * k;
  }
  const out: FaceTableData = { ...t, params };
  if (t.area) out.area = t.area.map((a) => a * k * k);
  if (t.perimeter) out.perimeter = t.perimeter.map((x) => x * k);
  if (t.props) out.props = scaleProps(t.props, k);
  return packTable(out);
}


/** 단위를 바꾼 그물의 모서리 표(반지름·중심·길이에 배율) — 배율을 곱하지 않은 칸까지 새 버퍼 하나에(534차 packTable) */
function scaleEdgeTable(t: EdgeTableData, k: number): EdgeTableData {
  const params = new Float64Array(t.params);
  for (let i = 0; i < t.kinds.length; i++) {
    const o = i * EDGE_PARAMS;
    params[o] = params[o]! * k;
    params[o + 1] = params[o + 1]! * k;
    for (let q = 5; q < 8; q++) params[o + q] = params[o + q]! * k;
  }
  const out: EdgeTableData = { ...t, params, length: t.length.map((x) => x * k) };
  if (t.curveStart && t.curves) out.curves = scaleCurveRecords(t.curveStart, t.curves, t.kinds, EDGE_KINDS, k);
  return packTable(out);
}

function hasGeometricLink(f: StepFile, id: number): boolean {
  const e = f.get(id);
  if (!e) return false;
  if (e.type === 'TESSELLATED_SOLID' || e.type === 'TESSELLATED_SHELL') return e.args[2] instanceof StepRef;
  return isA(e, 'TRIANGULATED_FACE') || isA(e, 'COMPLEX_TRIANGULATED_FACE') ? e.args[4] instanceof StepRef : false;
}

function boxOfPositions(p: Float32Array): [V3, V3] | null {
  if (!p.length) return null;
  const lo: V3 = [Infinity, Infinity, Infinity];
  const hi: V3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i += 3)
    for (let k = 0; k < 3; k++) {
      const v = p[i + k]!;
      if (v < lo[k]!) lo[k] = v;
      if (v > hi[k]!) hi[k] = v;
    }
  return [lo, hi];
}

function scaleV(a: V3, k: number): V3 {
  return [a[0] * k, a[1] * k, a[2] * k];
}

function crossV(a: V3, b: V3): V3 {
  return normalize([a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]);
}

/** 거울 배치(3×3 행렬식 < 0)인지 */
function mirrored(m: M4): boolean {
  const c = crossV([m[0]!, m[1]!, m[2]!], [m[4]!, m[5]!, m[6]!]);
  return c[0] * m[8]! + c[1] * m[9]! + c[2] * m[10]! < 0;
}

function now(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}
