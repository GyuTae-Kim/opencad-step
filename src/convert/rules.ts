/**
 * STEP STL 변환 쪽(step-stl-converter/)의 저장 형식·곡면 품질·이름·실패 안내 — 화면 없이 시험하는 순수 함수(쪽 첫 화면이 받는 가벼운 몫).
 *
 * - 저장 형식: STL(이진 — 기본) · OBJ, 556차 GLB(색 · 조립 구조까지). 바이트는 앱 「내보내기」와 같은 함수(app/export.ts meshesToStl·meshesToObj)가 워커 안에서 만든다(meshjob.ts).
 * - 곡면 품질: 앱 「표시 설정」의 곡면 품질 가운데 보통(앱 기본)·세밀(각 10°)과 같은 삼각화 값(app/display.ts QUALITY_OPTIONS).
 * - 저장 이름은 원래 이름에서 STEP·압축 확장자를 떼고 .stl·.obj(앱 내보내기와 같은 이름 다듬기 — app/filename.ts safeFileName).
 *   ZIP 안에서는 같은 이름(대소문자 무시)을 「이름(2).확장자」로 나눈다.
 * - 실패 안내는 앱 열기 오류와 같은 글(「파일을 열지 못했습니다.」 + 까닭 — app/protocol.ts friendlyError).
 */
import { isStepXml, isStepXmlName, sniffContainer, STEP_XML_MESSAGE } from '../archive';
import { QUALITY_OPTIONS } from '../app/display';
import { safeFileName } from '../app/filename';
import { fmtCount } from '../app/format';
import { isStepName, stemName } from '../app/files';
import { errorText, friendlyError, sniffStep, type MeshFormat, type ParseOptions } from '../app/protocol';

export type MeshQuality = 'normal' | 'fine';

export interface MeshTarget {
  format: MeshFormat;
  quality: MeshQuality;
  /** 552차: 파일이 숨긴 형상(INVISIBILITY) · 레이어도 넣는다(켰을 때만 true) */
  hidden?: true;
}

/** 처음 고른 설정: STL(이진)·보통 */
export const DEFAULT_TARGET: MeshTarget = { format: 'stl', quality: 'normal' };

/** 고르기 단추 값 → 설정(모르는 값은 처음 값) */
export function meshTarget(format: string | undefined, quality: string | undefined, hidden = false): MeshTarget {
  return { format: format === 'obj' || format === 'glb' ? format : 'stl', quality: quality === 'fine' ? 'fine' : 'normal', ...(hidden ? { hidden } : {}) };
}

/** 결과 칸 제목의 형식 글과 곡면 품질 이름(앱 「표시 설정」 곡면 품질과 같은 이름 — 사전에 있는 원문) */
export const FORMAT_TITLE: Readonly<Record<MeshFormat, string>> = { stl: 'STL로 변환', obj: 'OBJ로 변환', glb: 'GLB로 변환' };
export const QUALITY_LABEL: Readonly<Record<MeshQuality, string>> = { normal: '보통(빠름)', fine: '세밀(각 10°)' };

/** 변환한 파일 하나(차례가 쥐는 결과) */
export interface MeshFile {
  blob: Blob;
  /** 저장 이름(outputName) */
  name: string;
  triangles: number;
  meshes: number;
  /** 파일에 적은 좌표의 단위(mm·inch·m·unknown — STL·OBJ는 장면 단위, GLB는 늘 m) */
  units: string;
  /** 515차: 원점에서 먼 모형이라 STL에서 뺀 거리(장면 단위 — 옮기지 않았으면 없음) */
  shift?: [number, number, number];
  /**
   * 결과 줄 밑에 보이는 알림 — 앱 열기 정보 탭 경고와 같은 줄(protocol.ts MeshResult.warnings). 523차: 압축을 풀며 남긴 알림(ZIP 안 STEP 여럿 가운데 가장 큰 것만 바꿈),
   * 524차: 해석기 경고 모두(끊긴 파일 · 조립 자리 상한 등 — 일부만 든 결과를 말없이 「완료」로 두지 않는다)
   */
  notes?: string[];
}

/** 결과 줄의 단위 글(앱 내보내기 알림과 같은 꼴 — 인치는 in, 모르면 「단위 모름」) */
export function unitText(units: string): string {
  return units === 'unknown' || !units ? '단위 모름' : `단위 ${units === 'inch' ? 'in' : units}`;
}

/** 515차: 원점에서 먼 모형의 STL을 옮긴 거리(뺀 거리의 반대 — 단위는 결과 줄의 단위 글) */
export function movedText(shift: readonly number[]): string {
  return `원점 가까이로 옮김(X ${fmtCount(0 - shift[0]!)}, Y ${fmtCount(0 - shift[1]!)}, Z ${fmtCount(0 - shift[2]!)})`;
}

/** 해석은 됐지만 넣을 삼각형이 없다(워커 결과의 empty) — 화면이 emptyFailure로 알린다 */
export class MeshEmpty extends Error {
  constructor(readonly empty: { geometry: boolean; reason: string }) {
    super('');
    this.name = 'MeshEmpty';
  }
}

/** 변환 조각(첫 파일에서 받는 몫)을 받지 못했다(까닭은 cause) */
export class MakerGone extends Error {
  constructor(cause: unknown) {
    super('', { cause });
    this.name = 'MakerGone';
  }
}

/** 차례가 던진 것 → 안내(빈 결과·조각 받기 실패·그 밖의 해석 오류) */
export function meshFailure(e: unknown): Failure {
  if (e instanceof MeshEmpty) return emptyFailure(e.empty);
  if (e instanceof MakerGone) return loadFailure();
  return convertFailure(e);
}

/** 552차: 숨긴 형상도 넣는 선택의 이름(설정 칸 · 결과 칸 제목) */
export const HIDDEN_LABEL = '숨긴 형상도 넣기';

/** 해석 워커에 넘길 삼각화 선택(앱 표시 설정의 곡면 품질과 같은 값) */
export function qualityOptions(q: MeshQuality): ParseOptions {
  return QUALITY_OPTIONS[q];
}
/** 설정 → 해석 워커에 넘길 선택(숨긴 형상도 넣으면 앱의 「숨긴 형상도 보이기」와 같은 선택) */
export const targetOptions = (t: MeshTarget): ParseOptions => (t.hidden ? { ...qualityOptions(t.quality), hidden: true } : qualityOptions(t.quality));

/** 내려받을 파일의 MIME(앱 내보내기와 같다) */
export const MESH_MIME: Readonly<Record<MeshFormat, string>> = { stl: 'model/stl', obj: 'model/obj', glb: 'model/gltf-binary' };

/**
 * 저장 이름: 원래 이름에서 STEP · 압축 STEP 확장자를 떼고 고른 형식의 확장자 — 앱 내보내기와 같은 함수(app/files.ts stemName · safeFileName — 바꿀 글자는 _, 비면 model).
 * 523차: 앱과 같은 함수로(전에는 이 쪽만 떼던 꼴이 따로 있어 「Bracket#2.stp.gz」가 여기서는 「Bracket#2.stl」, 앱에서는 「Bracket.stl」)
 */
export function outputName(name: string, format: MeshFormat): string {
  return safeFileName(stemName(name), `.${format}`);
}

/**
 * ZIP 안 이름: 경로 나눔(/ \)과 제어 글자는 「_」로(폴더가 생기지 않게), 같은 이름(대소문자 무시 — Windows·macOS 기본 파일 시스템)은
 * 둘째부터 「이름(2).확장자」. 견줄 때는 유니코드 정규화도 맞춘다(486차 — macOS가 넘기는 NFD 「가」와 NFC 「가」는 보기에 같은 이름) —
 * 이름 글자는 받은 그대로 둔다
 */
export function zipEntryNames(names: readonly string[]): string[] {
  const taken = new Set<string>();
  const key = (s: string) => s.normalize('NFC').toLowerCase();
  return names.map((name) => {
    const safe = name.replace(/[\\/\u0000-\u001f\u007f]/g, '_') || 'model';
    const dot = safe.lastIndexOf('.');
    const stem = dot > 0 ? safe.slice(0, dot) : safe;
    const ext = dot > 0 ? safe.slice(dot) : '';
    let out = safe;
    for (let i = 2; taken.has(key(out)); i++) out = `${stem}(${i})${ext}`;
    taken.add(key(out));
    return out;
  });
}

/** 「모두 ZIP으로 받기」 파일 이름(STEP-STL.zip·STEP-OBJ-fine.zip) */
export function zipFileName(t: MeshTarget): string {
  return `STEP-${t.format.toUpperCase()}${t.quality === 'fine' ? '-fine' : ''}.zip`;
}

/** 방문 통계의 열기 오류 갈래(opencad-site-kit/analytics OpenError — 앱 열기 app.ts load와 같은 나눔) */
export type FailureKind = 'empty' | 'unsupported' | 'parse_error' | 'read_error';

export interface Failure {
  /** 무엇이 문제인지(사전에 있는 원문) */
  message: string;
  /** 까닭·할 일(사전에 있는 원문 — 모르는 브라우저·해석기 글이면 그 글 그대로) */
  hint: string;
  /** 덧붙임(그릴 형상이 없는 까닭 — 앱 열기 알림의 셋째 조각). 없으면 빈 글 */
  detail: string;
  /** 읽기(해석)는 됐다(바꿀 면이 없음) — 방문 통계에는 열기 성공 */
  opened: boolean;
  kind: FailureKind;
}

/** 앱 열기 실패 머리 글(app.ts load — 「{이름}: 파일을 열지 못했습니다.」에서 이름은 결과 줄에 따로 있다) */
export const OPEN_FAILED = '파일을 열지 못했습니다.';
/** 그릴 형상이 없을 때(app.ts load와 같은 글) */
export const NO_GEOMETRY = '그릴 형상(B-rep·삼각형)을 찾지 못했습니다.';
/** 선·점은 있고 면이 없을 때(STL·OBJ·GLB에는 삼각형만 넣는다) */
export const NO_FACES = '바꿀 면이 없습니다.';
export const NO_FACES_HINT = '이 파일에는 선·점만 있거나 면이 파일이 숨긴 레이어에만 있습니다. STL·OBJ·GLB에는 면(삼각형)만 들어갑니다 — STEP 뷰어로 열어 확인하십시오.';
/** 변환 조각(첫 파일에서 받는 몫)을 받지 못했을 때 */
export const LOAD_FAILED_HINT = '변환 기능을 받지 못했습니다. 인터넷 연결을 확인하고 페이지를 새로 고친 뒤 다시 넣으십시오.';

/** 열기 오류의 방문 통계 갈래: STEP이 아님·IFC·STEP-XML·압축 안에 STEP 없음은 unsupported, 빈 파일은 empty, 그 밖은 parse_error */
function failureKind(text: string): FailureKind {
  if (/^빈 파일|빈 ZIP|^압축을 풀었지만 빈/.test(text)) return 'empty';
  if (/STEP 파일이 아닙니다|STEP-XML|IFC\(|gzip으로 압축된 파일|zip 압축 파일|STEP 파일이 없습니다|STEP 글이 아닙니다/.test(text)) return 'unsupported';
  return 'parse_error';
}

/** 해석·쓰기 실패(워커 오류 값) → 안내. 앱 열기 알림과 같은 조각: 「파일을 열지 못했습니다.」 + friendlyError(까닭) */
export function convertFailure(e: unknown): Failure {
  const hint = friendlyError(errorText(e));
  return { message: OPEN_FAILED, hint, detail: '', opened: false, kind: failureKind(hint) };
}

/** 해석은 됐지만 삼각형이 없음: 형상이 아예 없으면 앱 열기와 같은 글(+ 까닭), 선·점만 있으면 바꿀 면이 없다 */
export function emptyFailure(empty: { geometry: boolean; reason: string }): Failure {
  if (!empty.geometry) return { message: OPEN_FAILED, hint: NO_GEOMETRY, detail: empty.reason, opened: true, kind: 'empty' };
  return { message: NO_FACES, hint: NO_FACES_HINT, detail: '', opened: true, kind: 'empty' };
}

/** 변환 조각을 받지 못함(lazyWork) */
export function loadFailure(): Failure {
  return { message: OPEN_FAILED, hint: LOAD_FAILED_HINT, detail: '', opened: false, kind: 'parse_error' };
}

/** STEP으로 열 수 없는 꼴(앱 열기 app.ts openFile과 같은 판정 글 — 파일 이름은 결과 줄에 따로 있다) */
export const ONLY_STEP = 'STEP 파일(.stp·.step·.p21, 압축 .stp.gz·.stpZ·.zip)만 열 수 있습니다.';
const XML_ONLY = 'XML 파일입니다. STEP Part 21(.stp·.step) 파일만 열 수 있습니다.';

/** 앞 64 KiB 읽기 — 앱 openFile이 확장자가 STEP이 아닌 파일에서 보는 길이 */
const HEAD_BYTES = 64 * 1024;

/**
 * 바이트를 읽기 전에 거른다(앱 열기 app.ts openFile과 같은 판정): STEP-XML 이름은 거절, 확장자가 STEP(.stp·.step·.p21)이면 통과,
 * 그 밖(압축 .gz·.stpZ·.zip과 이름 없는 꼴)은 앞부분을 보고 STEP 글·gzip·ZIP만 통과(해석 워커가 푼다). 통과면 null
 */
export async function admitFile(file: Pick<File, 'name' | 'slice'>): Promise<Failure | null> {
  const unsupported = (message: string, hint: string): Failure => ({ message, hint, detail: '', opened: false, kind: 'unsupported' });
  if (isStepXmlName(file.name)) return unsupported(OPEN_FAILED, STEP_XML_MESSAGE);
  if (isStepName(file.name)) return null;
  const head = new Uint8Array(await file.slice(0, HEAD_BYTES).arrayBuffer());
  const kind = sniffContainer(head);
  if (kind === 'xml') return unsupported(OPEN_FAILED, isStepXml(head) ? STEP_XML_MESSAGE : XML_ONLY);
  if (kind === 'step' || kind === 'gzip' || kind === 'zip') return null;
  const sn = sniffStep(head);
  const f = unsupported(ONLY_STEP, sn.ok ? '' : sn.reason);
  return kind === 'empty' ? { ...f, kind: 'empty' } : f;
}

/** 큰 파일 기준: 넘으면 미리 알리고(크기로 막지 않는다), 읽지 못하면 메모리 탓으로 본다 */
export const BIG_FILE_BYTES = 100 * 1024 * 1024;

/** 파일 바이트를 읽지 못했을 때(옮김·지움·메모리) — 앱 열기와 같은 글(app.ts openFile 「파일을 읽지 못했습니다.」 + 까닭) */
export function readFailure(e: unknown, size: number): Failure {
  const gone = typeof DOMException !== 'undefined' && e instanceof DOMException && e.name === 'NotFoundError';
  const hint = size > BIG_FILE_BYTES && !gone ? friendlyError('out of memory') : friendlyError(errorText(e));
  return { message: '파일을 읽지 못했습니다.', hint, detail: '', opened: false, kind: 'read_error' };
}
