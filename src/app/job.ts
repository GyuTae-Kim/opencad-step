/**
 * 해석 일(워커 안에서 돈다 — DOM 없음): 파일 바이트 → (압축이면 풀고) → STEP인지 가리고 → Scene3d.
 * 워커(src/worker/parse.worker.ts)는 메시지만 주고받고 실제 일은 여기서 한다(Node 시험에서도 부를 수 있게).
 */
import { isStepXml, sniffContainer, STEP_XML_MESSAGE, unpackStep } from '../archive';
import { type FaceSurfaceSet, type MassPropsJob, stepToScene, stepToSceneDeferred, type StepMeta, type StepOptions } from '../scene';
import { type Assembly, joinStep, type StepSource } from '../join';
import { ALL_HIDDEN, ALL_SHOWN } from '../messages';
import { browserGlyphs } from './glyphs';
import { headSchemas, IFC_MESSAGE, sceneHasGeometry, sniffStep, type ParseOptions, type ParseResult, type ParseSource } from './protocol';

/** 압축 풀기가 차지하는 진행률 몫(압축 파일일 때) */
const UNPACK_SHARE = 0.15;

/**
 * STEP 글인지 가린다(아니면 알기 쉬운 이유로 던진다). IFC(건축 BIM)도 같은 Part 21 글이라 머리만으로는 통과한다 — 다 읽고 "형상 없음"이라 하기 전에 알기 쉽게 거절한다
 */
function checkStep(bytes: Uint8Array, packed: boolean): Uint8Array {
  const head = bytes.subarray(0, 64 * 1024);
  const sniff = sniffStep(head);
  if (!sniff.ok) throw new Error(packed ? `압축을 풀었지만 STEP 글이 아닙니다. ${sniff.reason}` : sniff.reason);
  const schemas = headSchemas(head);
  if (schemas.length && schemas.every((x) => x.startsWith('IFC'))) throw new Error(IFC_MESSAGE);
  return bytes;
}

/** 555차: 함께 받은 파일들에서 조립을 찾아 잇는다(join.ts — STEP이 아닌 파일은 읽지 못한 것으로) */
export const joinFiles = (list: StepSource[], onProgress?: (fraction: number) => void, own?: number): Promise<Assembly | null> =>
  joinStep(list.map((s) => ({ ...s, read: async () => checkStep(await s.read(), false) })), onProgress, own);

/**
 * 파일 하나 해석. progress(0~1, 단계 이름)를 부른다. 압축 STEP(gzip·ZIP)은 '압축 풀기' 단계로 먼저 푼다.
 * STEP이 아니면(STEP-XML 포함) 알기 쉬운 오류를 던진다.
 * 551차: 파일이 형상을 모두 숨겨 두었으면(INVISIBILITY) 숨긴 형상까지 그려 다시 해석하고 그렇다고 알린다 — 전에는 볼 것이 있는데도 열지 못했다.
 * onProps를 주면 닫힌 입체의 질량 속성을 적분하지 않고 적분 거리(MassPropsJob)를 넘긴다(결과 props에 기다리는 면 표) —
 * 워커가 문서를 보인 뒤 따로 적분한다. 주지 않으면 장면 면 표에 질량 속성까지 넣어 돌려준다.
 * onSurfaces를 주면(onProps와 함께) 면 표에 식이 없는 곡면을 넘긴다(결과 surfaces에 그 면 수 — 측정 refineFace용, 워커가 화면 요청 때 보낸다).
 */
export async function parseStepFile(
  name: string,
  data: ArrayBuffer | Uint8Array,
  progress: (fraction: number, stage: string) => void = () => {},
  options: ParseOptions = {},
  onProps?: (job: MassPropsJob) => void,
  onSurfaces?: (set: FaceSurfaceSet) => void,
): Promise<ParseResult> {
  const t0 = performance.now();
  let bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  const head = bytes.subarray(0, 64 * 1024);
  const kind = sniffContainer(head);
  let source: ParseSource | undefined;
  let joined: Assembly | undefined;
  let notes: string[] = [];
  let base = 0;
  let sceneName = name.replace(/^.*[\\/]/, '');
  if (kind === 'xml' && isStepXml(head)) throw new Error(STEP_XML_MESSAGE);
  if (kind === 'gzip' || kind === 'zip') {
    progress(0, '압축 풀기');
    const u = await unpackStep(bytes, (f) => progress(f * UNPACK_SHARE, '압축 풀기'), joinFiles);
    source = { containers: u.containers, packedSize: u.packedSize, size: u.joined?.size ?? u.bytes.length };
    if (u.entry) {
      source.entry = u.entry;
      sceneName = u.entry.replace(/^.*[\\/]/, '');
    } else sceneName = sceneName.replace(/\.gz$/i, '').replace(/\.stpz$/i, '.stp');
    notes = u.notes;
    if (notes.length) source.notes = notes;
    bytes = u.bytes;
    joined = u.joined;
    base = UNPACK_SHARE;
  }
  const doc = joined?.file ?? checkStep(bytes, !!source);
  const stepOpts: StepOptions = {
    name: sceneName,
    onProgress: (f, stage) => progress(base + f * (1 - base), stage),
    ...(options.tolerance ? { tolerance: options.tolerance } : {}),
    ...(options.angleTolerance ? { angleTolerance: options.angleTolerance } : {}),
    ...(options.hidden ? { hidden: true } : {}),
    ...(options.placements ? { placements: options.placements } : {}),
    ...(options.pmiSplit ? { pmiSplit: true } : {}),
    // 내장 획 글꼴에 없는 PMI 글자(한글 등)는 브라우저 글꼴 윤곽선으로(워커의 OffscreenCanvas — Node에서는 없어 예전처럼 빈 상자)
    glyphs: browserGlyphs(),
  };
  let scene: ParseResult['scene'];
  let job: MassPropsJob | null = null;
  let surfaces: FaceSurfaceSet | null | undefined = null;
  let whole: true | undefined;
  for (let all = false; ; ) {
    if (onProps) ({ scene, props: job, surfaces } = stepToSceneDeferred(doc, stepOpts));
    else scene = stepToScene(doc, stepOpts);
    const has = sceneHasGeometry(scene);
    // 608차: 낮은 한도까지 놓은 앞부분에 그릴 것이 없으면(형상이 뒤쪽 부품에만 있음) 해석기의 한도까지
    if (!has && stepOpts.placements && (scene.meta as unknown as StepMeta).cut) {
      delete stepOpts.placements;
      whole = true;
      continue;
    }
    if (all && has) scene.warnings = [ALL_SHOWN, ...(scene.warnings ?? [])];
    if (all || has || !scene.warnings?.includes(ALL_HIDDEN)) break;
    all = stepOpts.hidden = true;
  }
  if (notes.length) scene.warnings = [...notes, ...(scene.warnings ?? [])];
  const res: ParseResult = { scene, ms: performance.now() - t0, ...(whole ? { whole } : {}) };
  if (source) res.source = source;
  if (job && onProps) {
    res.props = { tables: job.tables(), solids: job.total };
    onProps(job);
  }
  if (surfaces && onSurfaces) {
    res.surfaces = surfaces.tables.reduce((n, t) => n + (t ? t.surfs.filter((s) => s).length : 0), 0);
    onSurfaces(surfaces);
  }
  return res;
}
