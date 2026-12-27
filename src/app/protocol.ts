/**
 * 해석 워커(src/worker/parse.worker.ts)와 화면 사이의 메시지 꼴과 도움 함수(순수 함수, DOM 없음).
 *
 * 파일 바이트는 화면 → 워커로 이전(transfer)하고, 결과 장면의 형식 배열은 워커 → 화면으로 이전한다(복사 없이).
 * STEP은 같은 그물을 여러 자리에 놓으므로(Mesh3d.matrix) 여러 그물이 같은 버퍼를 가리킨다 —
 * 이전 목록에는 버퍼마다 한 번만 넣는다(같은 버퍼를 두 번 넣으면 postMessage가 실패한다).
 */
import type { Scene3d } from 'opencad-viewer3d/types';
import type { FaceSurfacePayload } from '../facesurf';
import { OUTSIDE, TRUNCATED_WARNING } from '../messages';

export interface ParseRequest {
  id: number;
  type: 'parse';
  /** 파일 이름(장면 이름) */
  name: string;
  /** 파일 바이트(이전된다) */
  bytes: ArrayBuffer;
  /** 삼각화 선택(곡면 품질) */
  options?: ParseOptions;
}

/**
 * 질량 속성 적분 요청: 워커가 해석(id)과 함께 남긴 적분 거리를 면 단위로 나눠 적분하고 'props' 응답으로 보낸다.
 * 앱은 문서를 보인 뒤 보낸다. 워커는 새 해석 요청을 받으면 앞 문서의 적분을 그만둔다
 */
export interface PropsRequest {
  id: number;
  type: 'props';
}

/**
 * 곡면 정의 요청: 해석(id)의 면 표에 식이 없는 곡면(B-스플라인 등 — 측정에서 축이 곡면을 뚫는 점을 그 곡면 위로 옮긴다)을 'surfaces' 응답으로 받는다.
 * 그 해석의 것이 워커에 없으면(새 해석을 받았다) data는 null
 */
export interface SurfacesRequest {
  id: number;
  type: 'surfaces';
}

/** 구한 질량 속성 하나: 면 표 번호(meta.faceTables) → 값(massprops.ts PROPS_LEN칸, 장면 단위) */
export interface PropsValue {
  table: number;
  props: Float64Array;
}

/** 질량 속성 적분 진행(이번에 끝낸 입체의 값, 끝낸·모든 입체 수, 다 했는지, 시간 한도로 삼각형 값을 쓴 입체 수, 적분 시간 ms) */
export interface PropsProgress {
  results: PropsValue[];
  done: number;
  total: number;
  finished: boolean;
  timedOut: number;
  ms: number;
  /** 466차: 적분이 깨져(던짐·값을 보내지 못함) 남은 입체를 값 없이 끝냈다 — 그 입체는 화면용 삼각형으로 잰다(깨지지 않았으면 칸 없음) */
  failed?: boolean;
}

/** 삼각화 선택: 크기 대비 현 높이(기본 0.001)와 이웃 법선 사이 최대 각(도, 기본 20) */
export interface ParseOptions {
  tolerance?: number;
  angleTolerance?: number;
  /** 551차: 파일이 숨긴 형상(INVISIBILITY)도 그린다(scene.ts StepOptions.hidden). 552차: 변환 쪽은 숨긴 레이어의 그물까지 넣는다(convert/meshjob.ts) */
  hidden?: boolean;
  /** 608차: 조립 자리의 한도(scene.ts StepOptions.placements — 없으면 해석기의 한도까지) */
  placements?: number;
  /** 568차: 의미 PMI 값의 몫도(scene.ts StepOptions.pmiSplit — 견주기 워커만) */
  pmiSplit?: boolean;
}

/** 삼각형 파일 형식(앱 내보내기와 STEP STL 변환 쪽 — export.ts meshesToStl·meshesToObj, 556차 glb.ts meshesToGlb) */
export type MeshFormat = 'stl' | 'obj' | 'glb';

/**
 * 삼각형 파일 요청(STEP STL 변환 쪽 — src/convert): 파일을 해석해 워커 안에서 STL(이진)·OBJ 바이트로 바꿔 그 바이트만 돌려받는다.
 * 장면은 화면으로 넘기지 않고, 질량 속성 적분 거리·곡면 정의도 워커에 남기지 않는다(앞 해석이 남긴 것도 버린다 — 파일마다 한 벌만)
 */
export interface MeshRequest {
  id: number;
  type: 'mesh';
  /** 파일 이름(STL 머리·OBJ 주석에 적는다) */
  name: string;
  /** 파일 바이트(이전된다) */
  bytes: ArrayBuffer;
  format: MeshFormat;
  /** 삼각화 선택(곡면 품질) */
  options?: ParseOptions;
}

/** 555차: 함께 고른 파일들에서 조립과 그 부품 파일을 찾아 ZIP 하나로 묶는 요청(app/bundle.ts) */
export interface BundleRequest {
  id: number;
  type: 'bundle';
  files: readonly File[];
  /** 556차: 첫 파일(연 조립)에 나머지를 더한다 */
  add?: boolean;
}

/** 묶은 ZIP. notes: 그 ZIP을 다시 열어서는 나오지 않는 알림(쓰지 않은 파일 등) */
export interface BundleResult {
  name: string;
  blob: Blob;
  notes: string[];
}

/** 삼각형 파일 결과 */
export interface MeshResult {
  /** STL·OBJ 바이트(이전된다). 삼각형이 없으면 빈 버퍼 */
  data: ArrayBuffer;
  /** 넣은 삼각형 수(0이면 바꿀 면이 없다 — empty) */
  triangles: number;
  /** 넣은 그물 수(OBJ의 o 묶음 수) */
  meshes: number;
  /** 장면 단위(Scene3d.units — STL에는 단위가 없어 머리 글에만 적는다) */
  units: string;
  /**
   * 삼각형이 없을 때(triangles 0): geometry — 그릴 형상(선·점)은 있다(면이 없거나 파일이 숨긴 레이어에만 있음), reason — 그릴 형상이 아예 없는 까닭
   * (emptyReason — 없으면 빈 글)
   */
  empty?: { geometry: boolean; reason: string };
  /** 압축을 풀어 열었으면 그 내력 */
  source?: ParseSource;
  /** 515차: 원점에서 먼 모형이라 STL에서 뺀 거리(장면 단위 — export.ts farShift, 옮기지 않았으면 없음) */
  shift?: [number, number, number];
  /** 524차: 해석기 경고(앱 열기 정보 탭과 같은 줄 — 압축 풀기 알림이 맨 앞, job.ts). 없으면 없음 */
  warnings?: string[];
}

export type ParseResponse =
  | { id: number; type: 'progress'; fraction: number; stage: string }
  | { id: number; type: 'done'; result: ParseResult }
  | { id: number; type: 'error'; message: string }
  | ({ id: number; type: 'props' } & PropsProgress)
  | { id: number; type: 'surfaces'; data: FaceSurfacePayload | null }
  | { id: number; type: 'mesh'; result: MeshResult }
  | { id: number; type: 'bundle'; result: BundleResult | null };

export interface ParseResult {
  scene: Scene3d;
  /** 워커 안 해석 시간(ms) */
  ms: number;
  /** 압축을 풀어 열었으면 그 내력(gzip·ZIP) */
  source?: ParseSource;
  /** 608차: 부른 한도(ParseOptions.placements)까지 놓은 데에 그릴 것이 없어 해석기의 한도까지 놓았다 */
  whole?: true;
  /**
   * 질량 속성을 나중에 구하면(워커) 값을 기다리는 면 표 번호와 입체 수 — 면 표 props는 아직 없다(PropsRequest로 구한다).
   * 없으면 장면에 이미 들었거나 구할 것이 없다
   */
  props?: { tables: number[]; solids: number };
  /** 면 표에 식이 없는 곡면을 워커가 남겼으면 그 면 수(SurfacesRequest로 받는다) */
  surfaces?: number;
}

/** 압축 STEP을 풀어 연 내력 */
export interface ParseSource {
  /** 풀었던 압축 형식(바깥부터) */
  containers: ('gzip' | 'zip')[];
  /** ZIP 안에서 연 항목 이름 */
  entry?: string;
  /**
   * 523차: 풀면서 남긴 알림(ZIP 안 STEP이 여럿이라 가장 큰 하나만 연 것 — 고른 이름 · 나머지 이름 모두, archive.ts unpackStep). 앱은 장면 경고 맨 앞(정보 탭)으로 보이고
   * STL 변환 쪽은 결과 줄 밑에 보인다(전에는 변환 쪽에 오지 않아 나머지 STEP을 말없이 건너뛰었다). 없으면 빈칸
   */
  notes?: string[];
  /** 압축된 파일 크기(바이트) */
  packedSize: number;
  /** 풀어 낸 STEP 글 크기(바이트) */
  size: number;
}

/**
 * 해석 워커가 화면으로 옮기는(이전) 버퍼 수 한도. Chrome은 이전 목록이 길면 보내는 쪽 postMessage 시간이 개수의 제곱으로 는다
 * (작은 버퍼 3.5만 개 0.23초, 7만 개 0.88초, 14만 개 3.4초 — 48차 측정, 이전 없이 복사하면 0.01~0.04초).
 * 부품이 수천 개인 조립은 그물·면 표·모서리 표마다 작은 형식 배열이라 수만 개가 된다 — 큰 것부터 이만큼만 옮기고 나머지는 복사한다
 */
export const TRANSFER_MAX = 4096;

/**
 * 값 안의 모든 ArrayBuffer(형식 배열의 버퍼 포함)를 한 번씩 모은다 — postMessage 이전 목록.
 * 일반 객체·배열·Map·Set을 따라 들어가고, 같은 객체는 한 번만 본다. SharedArrayBuffer와 빈 버퍼는 넣지 않는다.
 * max보다 많으면 큰 버퍼부터 max개만(나머지는 postMessage가 복사한다 — 구조적 복제는 복사한 버퍼의 공유도 지킨다)
 */
export function collectTransfers(value: unknown, max = Infinity): ArrayBuffer[] {
  const out = new Set<ArrayBuffer>();
  const seen = new Set<object>();
  const stack: unknown[] = [value];
  while (stack.length) {
    const v = stack.pop();
    if (v === null || typeof v !== 'object') continue;
    if (seen.has(v)) continue;
    seen.add(v);
    if (v instanceof ArrayBuffer) {
      if (v.byteLength > 0) out.add(v);
      continue;
    }
    if (ArrayBuffer.isView(v)) {
      const b = v.buffer;
      if (b instanceof ArrayBuffer && b.byteLength > 0) out.add(b);
      continue;
    }
    if (Array.isArray(v)) {
      for (const x of v) if (x !== null && typeof x === 'object') stack.push(x);
      continue;
    }
    if (v instanceof Map) {
      for (const [k, x] of v) {
        stack.push(k);
        stack.push(x);
      }
      continue;
    }
    if (v instanceof Set) {
      for (const x of v) stack.push(x);
      continue;
    }
    for (const x of Object.values(v)) if (x !== null && typeof x === 'object') stack.push(x);
  }
  const all = [...out];
  return all.length > max ? all.sort((a, b) => b.byteLength - a.byteLength).slice(0, max) : all;
}

/** 장면에 그릴 것이 있는지(그물·선분·점) */
export function sceneHasGeometry(s: Scene3d): boolean {
  return (
    s.meshes.some((m) => m.positions.length >= 9) ||
    s.lines.some((l) => l.positions.length >= 6) ||
    (s.points ?? []).some((p) => p.positions.length >= 3)
  );
}

/**
 * 356차(오류 글의 날 원문 감사 ②): 값을 알 수 없는 내부 꼴 — 「[object Object]」·「undefined」·「null」·빈 글·이름만 남은 「TypeError」·「NotFoundError」
 * (워커 사건 글의 「Uncaught 」·「uncaught exception: 」 머리 포함). 전에는 오류 알림·시작 화면 칸·간섭 줄·알림 칸에 그대로 들어갔다(336차 lang="en" 마디로)
 */
const INTERNAL = /^(uncaught (exception: )?)?(\[object \w*\]|undefined|null|\w*(error|exception):?)?$/i;

/**
 * 오류 값 → 사람이 읽는 글. 356차: 내부 꼴이면 빈 글(부르는 쪽이 있는 글로 — friendlyError 「알 수 없는 오류로…」·failReason 「모름」), 값은 콘솔에만.
 * 모르는 날 문장(브라우저·엔진 영어 예외 문구)은 그대로 — 336차 판단(진단에 쓰여 lang="en" 마디로)
 */
export function errorText(e: unknown): string {
  const m = e instanceof Error ? e.message || e.name : String(e);
  if (!INTERNAL.test(m.trim())) return m;
  console.warn(e);
  return '';
}

export type SniffResult = { ok: true } | { ok: false; reason: string };

const MAGIC = 'ISO-10303-21';

/**
 * 파일 앞부분을 보고 STEP(ISO 10303-21 교환 구조) 글인지 가린다.
 * 앞의 BOM·공백·주석(/* *\/) 다음에 `ISO-10303-21;`이 와야 한다. gzip·zip 압축 파일은 알기 쉬운 이유를 돌려준다.
 */
export function sniffStep(head: Uint8Array): SniffResult {
  if (head.length === 0) return { ok: false, reason: '빈 파일입니다.' };
  if (head[0] === 0x1f && head[1] === 0x8b) return { ok: false, reason: 'gzip으로 압축된 파일입니다(.stpZ 등). 압축을 푼 .stp 파일을 여십시오.' };
  if (head[0] === 0x50 && head[1] === 0x4b && head[2] === 0x03 && head[3] === 0x04)
    return { ok: false, reason: 'zip 압축 파일입니다(.stpx·.zip 등). 압축을 푼 .stp 파일을 여십시오.' };
  let i = 0;
  if (head[0] === 0xef && head[1] === 0xbb && head[2] === 0xbf) i = 3;
  const n = Math.min(head.length, 64 * 1024);
  while (i < n) {
    const c = head[i]!;
    if (c === 0x20 || c === 0x09 || c === 0x0a || c === 0x0d || c === 0x0c) {
      i++;
      continue;
    }
    if (c === 0x2f && head[i + 1] === 0x2a) {
      // 주석 건너뛰기
      let j = i + 2;
      while (j + 1 < n && !(head[j] === 0x2a && head[j + 1] === 0x2f)) j++;
      i = j + 2;
      continue;
    }
    break;
  }
  if (i >= n) return { ok: false, reason: 'STEP 파일이 아닙니다(ISO-10303-21 머리가 없습니다).' };
  for (let k = 0; k < MAGIC.length; k++) {
    if (head[i + k] !== MAGIC.charCodeAt(k)) return { ok: false, reason: 'STEP 파일이 아닙니다(ISO-10303-21 머리가 없습니다).' };
  }
  return { ok: true };
}

/** IFC(건축 BIM) 안내 — Part 21 글이지만 기계 CAD STEP이 아니다. 오류 알림에 「IFC 뷰어 열기」 단추가 붙는다(ifcViewerUrl) */
export const IFC_MESSAGE = 'IFC(건축 BIM) 파일입니다. 이 앱은 기계 CAD STEP(AP203·AP214·AP242)만 엽니다 — OpenCAD IFC 뷰어로 여십시오.';

/**
 * IFC 파일을 받았을 때 여는 OpenCAD IFC 뷰어(같은 사이트의 새 앱). 화면 언어(display.ts screenLanguage — 번역층이 고른 언어)가 언어 쪽(en·ja·zh-CN·de)이면
 * IFC 뷰어도 그 언어 쪽, 한국어·사전 없는 언어는 뿌리(주소를 읽지 않는다 — 258차 주소 감사 표 밖)
 */
export function ifcViewerUrl(lang: string): string {
  return `https://gyutae-kim.github.io/opencad-ifc/${['en', 'ja', 'zh-CN', 'de'].includes(lang) ? `${lang}/` : ''}`;
}

/** 파일 앞부분 FILE_SCHEMA의 스키마 이름들(대문자, 없으면 빈 배열) */
export function headSchemas(head: Uint8Array): string[] {
  const n = Math.min(head.length, 64 * 1024);
  let text = '';
  for (let i = 0; i < n; i++) text += String.fromCharCode(head[i]!);
  const m = /FILE_SCHEMA\s*\(\s*\(([^;]*?)\)\s*\)\s*;/i.exec(text);
  if (!m) return [];
  return [...m[1]!.matchAll(/'([^']*)'/g)].map((x) => x[1]!.trim().toUpperCase()).filter(Boolean);
}

/**
 * 그릴 형상이 없을 때 까닭 한 문장: 끊긴 파일이면 그것(면 실패·형상 없음은 그 결과), 제품 구조만 있으면 그렇다고,
 * 아니면 해석기 경고 가운데 첫 것(형상 없음이라는 같은 말은 빼고). 없으면 undefined
 */
export function emptyReason(s: Pick<Scene3d, 'warnings' | 'meta'>): string | undefined {
  const w = s.warnings ?? [];
  if (w.includes(TRUNCATED_WARNING)) return TRUNCATED_WARNING;
  const other = w.filter((x) => !x.startsWith('그릴 형상을 찾지 못했다'));
  // 다른 경고 없이 형상이 없는데 제품 나무는 있다 — 제품 구조(PRODUCT…)만 내보낸 파일
  if (!other.length && ((s.meta as { products?: unknown[] } | undefined)?.products?.length ?? 0) > 0)
    return '제품 구조만 있고 형상이 없는 파일입니다 — CAD에서 형상(솔리드·면)을 함께 내보내 보십시오.';
  // 554차: 부품의 형상이 모두 다른 파일에 있는 조립이면 그 파일 이름들 — 전에는 위 글이라, 형상을 함께 내보냈는데도 다시 내보내라고 했다
  return other.find((x) => x.startsWith(OUTSIDE)) ?? other[0];
}

/**
 * 메모리가 모자란 꼴의 오류 글. 267차: V8의 글 길이·Map/Set 크기 한도, SpiderMonkey(Firefox)·구조적 복제 실패(DataCloneError — Firefox·Safari 글)를 더했다
 * (전에는 그 글이 영어 그대로 알림에 들어갔다). JavaScriptCore(Safari)는 「Out of memory」
 */
const MEMORY = /out of memory|allocation (failed|size)|Invalid (typed )?array length|Invalid string length|array buffer length|maximum size|not be cloned/i;

/** 267차: 단계를 가리지 않는 메모리 글(failReason) — 464차: 해석 뒤 화면에 올리는 단계의 열기 실패(friendlyError shown)도 이 글. STEP STL 변환 쪽 ZIP 실패도 */
export const MEMORY_ANY = '메모리가 모자랍니다. 다른 탭을 닫고 다시 해 보십시오.';

/**
 * 267차: 메모리가 모자란 오류면 단계를 가리지 않는 알림 글(그림 저장·내보내기·간섭 검사 — 열기 글은 「파일을 끝까지 읽지 못했습니다」라 단계가 틀림), 아니면 errorText.
 * 356차: 내부 꼴(errorText 빈 글)이면 있는 낱말 「모름」(틀 「…: {0}」의 자리 값 — 전에는 「[object Object]」, 빈 글이면 간섭 실패가 줄·알림 없이 끝났다)
 */
export function failReason(e: unknown): string {
  const m = errorText(e);
  return MEMORY.test(m) ? MEMORY_ANY : m || '모름';
}

/**
 * 워커·해석기 오류 글 → 화면에 보일 알기 쉬운 글.
 * 464차: shown — 해석을 마치고 화면에 올리는 단계(3D 보기·문서 만들기·보이기)의 실패면 메모리 꼴은 단계를 가리지 않는 글(MEMORY_ANY) —
 * 전에는 그 단계도 열기 글 「…끝까지 읽지 못했습니다」(파일은 이미 다 읽었다). 그 밖 꼴은 단계와 상관없이 같다
 */
export function friendlyError(message: string, shown = false): string {
  const m = message.trim();
  if (MEMORY.test(m)) return shown ? MEMORY_ANY : '메모리가 모자라 파일을 끝까지 읽지 못했습니다. 다른 탭을 닫거나 더 작은 파일로 해 보십시오.';
  if (/Maximum call stack|too much recursion/i.test(m)) return '파일 구조가 너무 깊어 읽지 못했습니다.';
  if (/WebGL2/i.test(m)) return m;
  if (!m) return '알 수 없는 오류로 파일을 열지 못했습니다.';
  return m;
}
