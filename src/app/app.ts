/**
 * OpenCAD STEP 뷰어 앱: 화면 골격(제목 막대·보기 도구 막대·3D 보기·패널·상태 막대)과 문서 열기·고르기·키 처리.
 *
 * - 한 번에 문서 하나를 연다(새로 열면 바꾼다). 해석은 웹 워커(src/worker/parse.worker.ts)에서 하고
 *   진행률·단계는 3D 보기 위 덮개에 보이며, 덮개의 취소 단추는 워커를 끝낸다.
 * - Viewer3d는 처음 문서를 열 때 하나 만들어 계속 쓴다(WebGL 문맥 수 한계). 코어 입구는 열기 상자·끌어 오기·문서 열기를 시작할 때
 *   나눠 받는다(core.ts — 첫 화면 JS를 줄인다). 받은 뒤 파일을 고르는 동안 뷰어(WebGL 문맥·셰이더)를 미리 만든다.
 * - 키: 캔버스에 초점이 있으면 뷰어가 F·1~7·Esc를 직접 받는다. 그 밖(입력 칸 제외)에서는 창이 받아
 *   `Viewer3d.handleKey`로 넘긴다(뷰어 키 규칙은 코어 것을 그대로 쓴다). F7·Ctrl/⌘+O·Esc 순서는 앱이 정한다.
 * - 면 고르기: 도구 막대의 "면 고르기"를 켜거나 Alt(⌥)를 누른 채 누르면(onPick의 e.altKey), 부품 고르기와 함께 누른 B-rep 면을 찾아
 *   면 자체(highlightRanges — 면 표의 삼각형 범위)와 경계 모서리(setHighlightSegments)를 강조하고 종류·넓이·법선 등을 패널 아래 띠에 보인다.
 *   고른 것의 3D 강조는 paint 하나로 그리고 기억한다(65차 — 뷰어 조각 hipaint.ts, 겹친 것 목록 줄 미리 강조를 닫으면 되돌린다).
 *   3D에서 두 번 누르면(e.clicks) 나무처럼 그 부품으로 맞춰 본다.
 * - 단면: 도구 막대·단면 막대에서 바꾸고, 막대 표시는 코어 onSectionChange 알림으로만 맞춘다(새 문서에서 꺼짐 등).
 * - 보이기: 나무 눈 단추·레이어·PMI 켜고 끄기를 doc.vis(visibility.ts)가 함께 따져 뷰어 setItemVisible로 넘긴다.
 * - 휴대폰·터치: 측정·면 고르기 중에는 3D 보기 아래 가운데 띠(measure.ts)에 안내·거리·고른 면 치수와 다시 재기·끝내기 단추를 두고,
 *   길게 누르면 손가락 위 십자선으로 정밀 조준한다(aim.ts — 코어 포인터 처리를 그대로 쓴다).
 *   코어 거리 글상자는 이 띠·위 띠·단면 막대·뷰 큐브와 십자선을 비켜 그린다(labelavoid.ts — 접선 조각).
 * - 최근 문서: 파일 고르기·끌어다 놓기로 잘 연 파일을 이 브라우저(IndexedDB, recent.ts)에 남겨 시작 화면에서 다시 연다
 *   (휴대폰 브라우저가 뒤로 간 탭을 버렸다가 다시 불러와도 파일 앱을 다시 거치지 않게). 예제·주소로 연 것과 넣은 화면(iframe)에서 부모 페이지가 넘긴 것은 남기지 않는다.
 */
import type { MeasureResult, Pick3d, PickEvent, Projection, RenderMode, SectionAxis, SectionState, SnapPoint, ViewName, Viewer3d } from 'opencad-viewer3d';
import { loadCurveTangents, loadViewerCore } from './core';
import { isStepXml, isStepXmlName, sniffContainer, STEP_XML_MESSAGE } from '../archive';
import { ParseCancelled, ParseClient, placeLimit } from './client';
import { beginOpen, showAnalyticsSettings, trackExport, type InputKind, type OpenAttempt } from 'opencad-site-kit/analytics';
import type { TouchAim } from './aim';
import { ChunkGone, closeWatch, h, hearLate, icon, iconButton, loadFailed, nextFrame, OFFLINE_NOTE, offlineBare, offlineNoted, once, page, pushToast } from './dom';
import { clipText, fileSpan, isolateText } from './ftext';
import { DEFAULT_DISPLAY, Fmt, MAX_DECIMALS, numberLocale, QUALITY_OPTIONS, readDisplaySettings, savedScale, screenLanguage, writeDisplaySettings, type DisplaySettings } from './display';
import { closeDialog, dialogOpen, dialogSay, openDialog, selectRow } from './dialog';
import { applyDocProps, bodyTitle, carryDocState, docStatus, fileLayers, itemById, lonePick, multiLabel, productAt, resetSelection, sceneNow, selectionItemIds, spread, subtreeItemIds, toggledItems, translucentView, unitItemIds, type PickUnit, type StepDoc } from './doc';
import type { Picked } from './entpick';
import type { Hi } from './hipaint';
import { ADD_PARTS, OUTSIDE } from '../messages';
import { entityId, joinedParts } from './entityid';
import type { EdgePick } from './edges';
import type { FileNote } from './facedxf';
import type { FacePick } from './faces';
import type { StepSavedView } from '../scene';
import { boxIsEmpty } from 'opencad-viewer3d/bounds';
import { EMBED_ACCEPT, OPEN_REFUSED, OPEN_SAME_SITE, SAMPLE_NAME, downloadName, isOpenableName, isStepName, OPEN_ACCEPT, parseStartQuery, stemName, withoutOnceParams } from './files';
import { canUseServiceWorker, consumeLaunchFiles, registerServiceWorker, whenVisible, type SwContainer } from 'opencad-site-kit/pwa/client';
import { acceptEmbeddedFiles, isFramed } from 'opencad-site-kit/embed/app';
import { openUrlFinalAllowed, openUrlInit, openUrlLink, resolveOpenUrl } from 'opencad-site-kit/open-url';
import type { ShareLanguage } from 'opencad-site-kit/share-html';
import type { WeChatLanguage } from 'opencad-site-kit/wechat';
import { formatBytes, fmtCount, fmtPercent, stageLabel } from './format';
import { arrowOwner, controlOf, isTextTarget, markKeys, readLetterKeys, routeKey, shortcutKey, writeLetterKeys } from './keys';
import { closeMenu, leaveMenu, openMenu, openMenuAt, type MenuItem } from './menu';
import { Panel } from './panel';
import { emptyReason, errorText, failReason, friendlyError, IFC_MESSAGE, ifcViewerUrl, sceneHasGeometry, sniffStep, type MeshFormat } from './protocol';
import { RECENT_MAX_SIZE, recentFocus, recentId, RecentStore, recentTimeLabel, untilNextDay, type RecentEntry } from './recent';
import type { SectionBar } from './sectionbar';
import type { CurveSnap, LockName } from './snap';
import type { TangentLock } from './tangent';
import type { FaceSurfaceLookup } from './facesnap';
import type { ExplodeAxis, ExplodeMode, ExplodeView } from './explode';
import type { ExplodeControls } from './explodebar';
import type { ExplodeTweakTool } from './explodetool';
import type { MeasureRecord } from './export';
import type { DrawHow, DrawOptions } from './pdfdlg';
import { decodeViewLink, scaleViewLink, viewUrl, type ViewLink } from './viewlink';
import { triRanges, withTris, type CheckRequest, type CheckResponse, type InterferencePair } from './interference';
import { translate as translateCatalog } from '../../site/i18n-core.mjs';
import { PanelResizer } from './resize';
import { readStoredTheme, resolveTheme, safeLocalStorage, THEME_KEY, writeStoredTheme, type Theme } from './theme';
import { isLineMode, profilesFor, showAxes, Toolbar } from './toolbar';
import type { LookInput, LookSync, PartGroup } from './looks';
import { filterRows, nodeLabel, revealKey, selectFromPick } from './tree';
import { errorNodes, warningNodes } from './warnparts';

const NARROW = '(max-width: 759.98px)';
/**
 * 휴대폰: 좁은 화면이거나 손가락 기기의 낮은 가로 화면(폭은 760px을 넘을 수 있다).
 * 한 줄 도구 막대(styles.css)·작은 뷰 큐브·처음엔 닫힌 패널로 3D 보기 자리를 지킨다
 */
const PHONE = `${NARROW}, (pointer: coarse) and (max-height: 499.98px)`;
/** 손가락이 주인 기기(휴대폰·태블릿): 안내 글·파일 고르기를 맞춘다 */
const COARSE = '(pointer: coarse)';
const TOOLS_URL = 'https://gyutae-kim.github.io/opencad';
const REPO_URL = 'https://github.com/GyuTae-Kim/opencad-step';
/**
 * 공유용 HTML에 넣을 수 있는 가장 큰 파일 — opencad-site-kit/share-html의 SHARE_HTML_MAX_BYTES와 같은 값(시험이 견준다). 그 모듈은 요소 원문을 품어 커서
 * 누를 때 나눠 받으므로 값만 여기 둔다. 이보다 큰 예제·주소 파일은 열 때 바이트를 붙잡아 두지 않는다(load)
 */
const SHARE_LIMIT = 200 * 1024 * 1024;
/** 「공유용 HTML로 저장」 말풍선 — 무엇을 만드는지와 파일이 그대로 든다는 것(개인정보 안내 한 줄). OpenCAD IFC 뷰어와 같은 글 */
const SHARE_HINT = '받는 사람이 설치 없이 브라우저에서 바로 보는 HTML 파일 하나로 저장합니다. 보기 화면은 인터넷에서 OpenCAD 앱을 불러옵니다. 파일이 그대로 들어가므로 받는 사람이 원본 파일도 꺼낼 수 있습니다.';
/** 556차: 내보내기 메뉴 GLB 두 줄의 말풍선 */
const GLB_HINT = '부품의 색·투명도와 조립 구조·이름까지 한 파일에 담습니다(glTF 2.0, 단위 m). 모서리 선과 PMI는 넣지 않습니다.';
// The initial title comes from the shared site metadata generated into HTML.
const APP_TITLE = document.title;
/** 555차: 함께 고른 파일 여럿을 묶은 ZIP(openFiles)의 읽기 → 다시 읽어도(곡면 품질 등) 이어 갈 알림(쓰지 않은 파일 이름 등) */
const readNotes = new WeakMap<object, string[]>();
/** 556차: 부품 파일을 더할 조립 — 이름과 다시 읽는 길(source의 두 칸) */
type PartsOf = Pick<NonNullable<StepApp['source']>, 'name' | 'read'>;
/** 뷰 큐브 한 변(CSS 화소): 넓은 화면은 코어 기본, 좁은 화면(760px 미만)은 작게 */
const WIDE_CUBE = 112;
const NARROW_CUBE = 76;
/** 화면 방향 분해(가로·세로·평면 — 카메라 각으로 방향을 정한다. explode.ts isScreenAxis와 같다: 첫 화면에 분해 조각을 들이지 않게 따로 둔다) */
const screenAxis = (a: ExplodeAxis): boolean => a === 'sx' || a === 'sy' || a === 'sp';
/** 277차(WCAG 3.3.7): 단면이 켜진 동안 축마다 마지막 상태(위치·뒤집기 — StepApp.setSectionAxis가 다시 채운다). 모듈 안 변수(저장소에 쓰지 않음), 꺼져 있던 단면을 켜면 비운다 */
let secAxes: Partial<Record<SectionAxis, SectionState>> = {};
/** 287차: 휴대폰 시트(패널)가 열린 동안의 닫기 감시(dom.ts closeWatch — 뒤로 단추·뒤로 몸짓으로 시트를 닫는다). togglePanel이 다시 만들고 거둔다 */
let sheetWatch: { destroy(): void } | null = null;

interface Loading {
  name: string;
  fraction: number;
  stage: string;
  /** 248차: 주소로 받는 동안 받은 양(「1.2 MB / 3.4 MB」) — 단계 칸(알림 칸) 밖 백분율 자리에 */
  amount?: string;
  /** 350차(진행 표시 ③): 받는 크기를 모름(content-length 없음·전송 압축) — 막대는 값 없는 모름 꼴(aria-valuenow 없음), 상태 막대도 받은 양 */
  unknown?: boolean;
}

/** 350차(진행 표시 ①): 주소 받기가 진행을 알리면 막대 앞 몫(0~30%)이 받기, 해석은 그 뒤(30~100%) — 전에는 받기가 0~100%를 다 쓰고 해석이 0%부터 다시였다 */
const READ_SHARE = 0.3;
/**
 * 503차(WCAG 2.2.1 — 지운 최근 문서를 되살리는 길은 그 알림의 「되돌리기」뿐이라 알림 시간이 기준에 걸림): 「…지웠습니다」 알림은 20시간 넘게 남긴다
 * (20 Hour Exception — 문맥 잃음 안내와 같은 24시간, setTimeout 한도 안). 전에는 10초 — 올림·초점·숨은 탭이면 멈췄지만 끄기·고치기·늘이기가 아니었다
 */
const RECENT_UNDO_MS = 24 * 60 * 60 * 1000;
/**
 * 504차(WCAG 2.2.1 — 503차와 같은 근거): 열기 오류 알림의 「IFC 뷰어 열기」·「원래 주소 열기」도 같은 일을 할 다른 길이 앱 안에 없어(시작 화면 오류 칸은 글만)
 * 같은 20 Hour Exception 값으로 남긴다(같은 셈 한 곳). 전에는 9초 — 올림·초점이면 멈췄지만 끄기·고치기·늘이기가 아니었다. 동작 없는 오류 알림은 9초 그대로
 */
const SOLE_ACTION_MS = RECENT_UNDO_MS;

/** window.opencadApp.state 꼴(자동 확인용) */
export interface AppState {
  docName: string | null;
  loading: boolean;
  loaded: boolean;
  error: string | null;
  progress: number;
  stage: string;
  theme: Theme;
  panelOpen: boolean;
  panelTab: string | null;
  renderMode: RenderMode;
  projection: Projection;
  grid: boolean;
  measuring: boolean;
  /** 측정 종류: 두 점(코어) · 개체(면·모서리·꼭짓점 두 개) */
  measureKind: MeasureKind;
  /** 개체 측정: 누른 개체 이름과 결과 줄(값은 장면 단위·도) */
  entity: { picks: string[]; lines: { label: string; unit: string; value: number }[] } | null;
  /** 정밀 조준 중(터치 길게 누르기) */
  aiming: boolean;
  triangles: number;
  meshes: number;
  products: string[];
  warnings: number;
  selKey: string | null;
  picked: string | null;
  /** 나무 몸체 줄에서 고른 몸체(그물 id) */
  body: string | null;
  /** 면 고르기 모드 */
  faceMode: boolean;
  /** 고르기 단위(부품·몸체·면)와 여러 개 고르기(손가락 기기용 — 누르기마다 더하고 빼기) */
  pickUnit: PickUnit;
  multiPick: boolean;
  /** 고른 항목 id(숨기기·격리·맞춰 보기·물리 속성·내보내기가 쓰는 것) */
  selection: string[];
  /** 고른 면(종류·STEP 번호·넓이) */
  face: { kind: string; stepId: number; area: number; boundarySegments: number } | null;
  /** 고른 모서리(종류·STEP 번호·길이·반지름) */
  edge: { kind: string; stepId: number; length: number; radius: number | null; segments: number } | null;
  /** 선 묶음(곡선·PMI)·레이어·표현 PMI 수 */
  lines: number;
  layers: number;
  pmi: number;
  /** 압축을 풀어 열었으면 그 형식들 */
  containers: string[];
  /** 단면(꺼져 있으면 null) */
  section: { axis: string | null; t: number; position: number; flip: boolean } | null;
  /** 두 점 측정의 방향 잠금(축·모서리와 나란히·수직, 없으면 null — 코어 0.10.0 추론 잠금) */
  measureLock: LockName | null;
  /** 질량 속성 적분(워커가 문서를 보인 뒤 따로): 상태·끝낸·모든 입체 수·적분 시간 ms */
  props: { state: 'running' | 'done' | 'stopped'; done: number; total: number; ms: number } | null;
}

/** 측정 종류 */
export type MeasureKind = 'points' | 'entities';

export class StepApp {
  doc: StepDoc | null = null;
  /** 뷰어(뷰어 조각의 작업 메뉴 contextAt도 쓴다 — 그 밖은 앱만) */
  viewer: Viewer3d | null = null;
  private readonly client = new ParseClient();
  loading: Loading | null = null;
  private loadSeq = 0;
  /**
   * 255차: 여는 입구(파일·최근 문서·공유 받기·예제·주소)마다 먼저 잡는 차례. loadSeq는 load에서 잡혀, 그 앞 기다림(이름이 STEP이 아닌 파일의 앞부분·
   * 저장한 파일·최근 목록 읽기) 뒤 늦게 끝난 앞 열기가 그 사이 시작한 새 열기를 버리고 열렸다(NC 239차 꼴). 기다린 뒤 이 차례가 바뀌었으면 그만둔다
   */
  private openSeq = 0;
  /** 294차: 예제 열기가 잡은 입구 차례(openSample — 같은 차례로 여는 동안 다시 누르면 앞 열기 그대로) */
  private sampleTurn = 0;
  private abort: AbortController | null = null;
  /** 346차: 여는 중 카드의 닫기 감시(dom.ts closeWatch — 안드로이드 뒤로 단추·뒤로 몸짓 = 「취소」). setLoading이 카드와 같은 수명으로 만들고 거둔다 */
  private busyWatch: { destroy(): void } | null = null;
  private lastError: string | null = null;
  /** 마지막 오류의 문장 조각(시작 화면에 조각마다 번역되게) */
  private lastErrorParts: string[] = [];
  /** 544차: 떠 있는 열기 실패 알림을 닫는 함수들(showError) — 다음 문서를 다 열면 닫는다. 559차: 연 뒤 알림(그리지 못한 부품 · 끊긴 파일)도 */
  private errorCloses: (() => void)[] = [];
  private theme: Theme;
  private storedTheme: Theme | null;
  private readonly systemDark: MediaQueryList | null;
  private readonly narrow: MediaQueryList | null;
  private readonly phone: MediaQueryList | null;
  private readonly coarse: MediaQueryList | null;
  /** 정밀 조준(터치 길게 누르기, 뷰어를 만들 때 붙인다 — 코어와 함께 받는 viewerkit.ts 조각) */
  private aim: TouchAim | null = null;
  /** 표시 설정(길이 단위·소수 자리) — 이 브라우저에 기억한다 */
  private display: DisplaySettings = { ...DEFAULT_DISPLAY };
  /** 172차: 한 글자 단축키(H·I·F·1~7)를 3D 보기 밖 초점에서도 받는지(앱 설정 메뉴 — 기본 켬, 끄면 3D 보기 안에서만: WCAG 2.1.4) — 이 브라우저에 기억한다 */
  private letterKeys = readLetterKeys(safeLocalStorage());
  /** 수 꼴(표시 설정·장면 단위·화면 언어) */
  fmt: Fmt = new Fmt();

  panelOpen: boolean;

  // ── 화면 요소 ──
  readonly root: HTMLElement;
  private readonly toolbar: Toolbar;
  private readonly panel: Panel;
  private readonly viewEl: HTMLElement;
  private readonly hostEl: HTMLElement;
  private readonly startEl: HTMLElement;
  private readonly startError: HTMLElement;
  private readonly busyEl: HTMLElement;
  private readonly busyName: HTMLElement;
  private readonly busyStage: HTMLElement;
  private readonly busyBar: HTMLElement;
  private readonly busyPct: HTMLElement;
  private readonly dropEl: HTMLElement;
  private readonly toasts: HTMLElement;
  private readonly docNameEl: HTMLElement;
  private readonly statusDoc: HTMLElement;
  private readonly statusSel: HTMLElement;
  /** 측정 중 커서 아래 붙잡을 점의 종류(상태 막대 — 코어 measureHoverSnap) */
  private readonly statusSnap: HTMLElement;
  private readonly themeBtn: HTMLButtonElement;
  private readonly fileInput: HTMLInputElement;
  private readonly resizer: PanelResizer;
  /** 면 고르기 모드(도구 막대 "고르기" 메뉴의 면·모서리, Alt + 누르기) */
  faceMode = false;
  /** 몸체 단위 고르기: 누르면 부품(나무 마디) 통째 대신 형상 항목(입체) 하나를 고른다 — 면 고르기를 끄면 이 단위로 돌아온다 */
  bodyPick = false;
  /** 여러 개 고르기: 누르기마다(나무 줄도) 고른 것에 더하고 이미 있으면 뺀다 — Ctrl·⌘·Shift + 누르기를 손가락 기기에서 */
  multiPick = false;
  /** 측정 종류(측정 띠에서 고른다): 두 점(코어 측정) · 개체(앱이 잰다) */
  measureKind: MeasureKind = 'points';
  /** 개체 측정 중(코어 측정 모드는 꺼 두고 고르기 알림으로 개체를 모은다) */
  private entMeasuring = false;
  private readonly measureKindBtns = new Map<MeasureKind, HTMLButtonElement>();
  private readonly measureKindSeg: HTMLElement;
  // ── 단면 막대·손잡이 ── 226차: 뷰어 조각(sectionbar.ts)에서 뷰어를 만들 때 만든다(ensureViewer — 그 전에는 없음, 단면은 뷰어가 있어야 켜진다)
  private sectionBar: SectionBar | null = null;
  // ── 측정 띠(휴대폰·터치) ──
  private readonly measureBar: HTMLElement;
  private readonly selFit: HTMLButtonElement;
  private readonly selProps: HTMLButtonElement;
  /** 고른 부품 카드: 여러 개 고르기 시작, 작업 메뉴(숨기기·이것만 보기…) */
  private readonly selMulti: HTMLButtonElement;
  private readonly selMore: HTMLButtonElement;
  /** 면 고르기 띠의 단추와 여러 면 고르기(558차 — 뷰어 조각 facepick.ts, 뷰어를 만들 때) */
  private faceBar: InstanceType<typeof import('./viewerkit').FaceBar> | null = null;
  /** 작업 메뉴를 연 자리의 B-rep 면(정면으로 보기·면으로 자르기 — 뷰어 조각 ctxmenu.ts contextAt이 잡는다) */
  ctxFace: FacePick | null = null;
  /** 문서마다 두 점 측정 붙잡기 점(원·원호 중심) */
  private readonly snapCenters = new WeakMap<object, SnapPoint[]>();
  /** 주소 해시의 보기 링크(다음에 연 문서에 한 번 적용) */
  private pendingView: ViewLink | null = null;
  /** 259차: 지금 거는 보기 링크(applyViewLink — 조각을 기다리는 사이 다른 링크가 오면 앞 것은 그만둔다) */
  private applyingLink: ViewLink | null = null;
  /** 연 문서를 다시 읽을 방법(곡면 품질을 바꿔 다시 삼각화)과 그 문서를 해석한 곡면 품질(177차) */
  source: { name: string; read: (signal: AbortSignal, progress: (fraction: number, stage: string) => void, rename: (name: string) => void) => Promise<ArrayBuffer>; input: InputKind; quality: DisplaySettings['quality']; hidden: boolean; all: boolean } | null = null;
  /** 556차: 부품 파일을 더할 조립(「부품 파일 더하기」로 고르기 상자를 연 동안 — 상자는 「파일 열기」와 하나를 함께 쓴다) */
  private addTo: PartsOf | null = null;
  /** 큰 장면을 GPU에 나눠 올리는 중이면 0~1 */
  private upload: number | null = null;
  private readonly measureText: HTMLElement;
  /** 측정 띠의 커서 아래 붙잡을 점 종류(알림 영역 밖 — 마우스 이동마다 읽어 주지 않게) */
  private readonly measureHoverEl: HTMLElement;
  /** 지금 보이는 커서 아래 붙잡기 이름과 다음 프레임에 읽기 예약 */
  private hoverSnapText: string | null = null;
  private hoverSnapRaf = 0;
  private readonly measureClear: HTMLButtonElement;
  private readonly measureClose: HTMLButtonElement;
  /** 측정 띠의 방향 잠금 단추(Shift가 없는 손가락 기기 — 끝점을 잡는 동안·잠갔을 때만) */
  private readonly measureLock: HTMLButtonElement;
  /** 지금 보이는 잠금 상태(잠근 방향·찍은 점 수 — 바뀔 때만 상태 막대·띠를 고친다) */
  private lockKey = '';
  /** "잠글 방향이 없습니다" 알림 닫기(잠금이 걸리면 거둔다) */
  private lockFailClose: (() => void) | null = null;
  /**
   * 곡선 모서리 끝의 접선 잠금(tangent.ts — 뷰어를 만들 때 나눠 받는다, 받기 전·못 받으면 null이라 코어 판정만).
   * 125차: 키보드 붙잡기(keysnap.ts — 고르기 호스트로 이 앱을 준다)가 알림 이름에 읽어 private를 뗐다(바꾸는 것은 없다)
   */
  tangents: TangentLock | null = null;
  /** 뷰 큐브 면(코어 CUBE_FACES — 뷰어 조각)과 그 한국어 글(61차 — 뷰어 조각을 받은 뒤 화면 언어로 바꾼다, relabelCube) */
  private cube: { faces: readonly { label: string }[]; ko: string[] } | null = null;
  /** 뷰어 조각(viewerkit.ts): 개체 측정 계산(entpick.ts)과 작업 메뉴 항목(ctxmenu.ts — 52차). 뷰어를 만들기 전에 채우므로 뷰어가 있으면 늘 있다 */
  private ent: typeof import('./viewerkit') | null = null;
  /** 끌어온 점 나란함·수직의 기준 선분 거르기 만들기(trackdir.ts straightEdgeFilter — 코어와 같은 viewerkit 조각, 뷰어를 만들기 전에 채운다) */
  private trackDirEdgeOf: typeof import('./trackdir').straightEdgeFilter | null = null;
  /**
   * 같은 조각의 안내 선 위 점 이름(trackdir.ts guideSnapLabel — 끌어온 점 안내 선이 만나는 점(코어 0.29.0 trackDirs { meets }),
   * 116차부터 첫 점에서 모서리에 수직인 방향 위 점(0.115.0 perpendicularDir — 「모서리에 수직」), 둘 다 아니면 null이라 snap.ts 이름 그대로)
   */
  private guideLabelOf: typeof import('./trackdir').guideSnapLabel | null = null;
  /** 같은 조각의 곡선 붙잡기 만들기(curvesnap.ts curveSnap — 받기 전·못 받으면 null이라 꺾은선 위 점 그대로) */
  private curveSnapOf: typeof import('./tangent').curveSnap | null = null;
  /** 같은 조각의 개체 측정 최소 거리 다듬기(exactdist.ts — 받기 전·못 받으면 null이라 삼각형 값 ≈ 그대로) */
  private exactOf: Pick<typeof import('./tangent'), 'entRefine'> | null = null;
  /** 같은 조각의 거리 글상자 비키기(labelavoid.ts — 받기 전에는 정밀 조준 자리만 코어에 바로) */
  private labelAvoid: InstanceType<typeof import('./tangent').LabelAvoid> | null = null;
  /** 문서마다 곡선 붙잡기(곡선 위로 다듬기·곡선 가운데 점) */
  private readonly curveSnaps = new WeakMap<object, CurveSnap | null>();
  /** 면 표에 식이 없는 곡면을 워커에 남긴 문서와, 받은 곡면 정의(축이 곡면을 뚫는 점 — 받는 중이면 0) */
  private readonly surfDocs = new WeakSet<StepDoc>();
  private readonly faceSurfs = new WeakMap<StepDoc, FaceSurfaceLookup | 0 | null>();
  /** 559차: 마지막 곡면 정의 받기가 끝나는 때(단면 윤곽 저장이 기다린다) */
  private surfWait: Promise<void> | null = null;
  private barMode: 'measure' | 'face' | 'select' | 'multi' | null = null;
  /** 측정 띠 글 칸에 마지막으로 넣은 글(번역 전 HTML) */
  private barSrc = '';
  /** 화면 읽기 프로그램에만 알리는 칸(문서를 다 열었을 때 — 53차) */
  private readonly sayEl = h('div', { class: 'sr-only', role: 'status' });
  private readonly aimLayer: HTMLElement;
  // ── 격리 띠(이것만 보기·나머지 흐리게 중) ──
  private readonly isoBar: HTMLElement;
  private readonly isoText: HTMLElement;
  private readonly isoLabel: HTMLElement;
  /** 격리 띠 「격리 풀기」(220차 — 172차 설정을 바꾸면 단축키 값을 다시 단다) */
  private readonly isoOff: HTMLElement;
  // ── 부품 겉모습(불투명도·흐리게·부품 색·분해) ──
  /** 부품 색 구분(같은 제품은 같은 색) — 문서를 바꿔도 켜 둔다 */
  partColors = false;
  /**
   * 코어에 건 겉모습(바뀐 그물만 다시 만들어 건다 — looks.ts LookSync) — 새 장면이면 비운다(코어가 푼다).
   * 66차: 뷰어를 만들 때 뷰어 조각에서 만든다(looks.ts를 첫 화면 JS에서 뺐다 — 겉모습은 뷰어가 있어야 건다)
   */
  private lookSync: LookSync | null = null;
  /** 분해 보기로 옮겨 그린 그물의 이동량(정면으로 보기가 보이는 자리의 면을 본다 — 물을 때 만든다) */
  private get lookMoves(): ReadonlyMap<string, readonly [number, number, number]> {
    return this.lookSync?.moves() ?? new Map();
  }
  /** 코어 누르기 알림(뷰어를 만들 때 단다 — 반투명 보기가 바뀌면 같은 함수에 선택만 다시 단다). 64차: 겹친 것 고르기 목록에서 고른 것도 이리로(ctxmenu.ts) */
  pickCb: ((p: Pick3d | null, e: PickEvent) => void) | null = null;
  /** 3D에 그린 고른 것의 강조(65차 — paint, 겹친 것 목록 줄 미리 강조를 닫으면 이것으로 되돌린다: ctxmenu.ts) */
  hi: Hi = {};
  /** 키보드로 3D 붙잡기·고르기(62차 — keysnap.ts): 화면 언어·반투명 너머 고르기가 바뀌면 다시 건다. 118차: 알림 영역(live)·마우스 Tab 돌리기 차례 이름(cycleLabel)도 */
  private keySnap: ReturnType<typeof import('./keysnap').installKeySnap> | null = null;
  /** 마우스·펜이 3D 보기 위에 있는지(62차 — 3D 보기가 받은 화살표를 방향 잠금과 가상 커서가 나눠 쓴다, keys.ts arrowOwner) */
  private pointerIn = false;
  /** 누르기·측정이 반투명 그물 너머를 고르는지(코어 0.23.0 throughTranslucent — looks.ts translucentView) */
  pickThrough = false;
  // ── 분해 막대 ──
  private readonly explodeBar: HTMLElement;
  private readonly explodeSlider: HTMLInputElement;
  private readonly explodeValue: HTMLElement;
  private readonly explodeOpts: HTMLElement;
  /** 분해 막대를 열었는지(문서를 바꾸면 닫는다) */
  explodeOpen = false;
  /** 분해 방식: 조립 단계별(바깥 조립부터 한 단계씩) · 한꺼번에 · 조립한 방향으로(582차) — 이 창에서 마지막에 고른 것 */
  explodeMode: ExplodeMode = 'step';
  /** 분해 방향: 사방(기본) · 장면 X·Y·Z축 하나로만 · 화면 가로·세로·평면 — 이 창에서 마지막에 고른 것. 조립한 방향으로면 'way'이고, 고른 방향은 sideAxis에 둔다 */
  explodeAxis: ExplodeAxis = 'free';
  private sideAxis: ExplodeAxis = 'free';
  /** 화면 방향 분해의 카메라 각(분해를 켜거나 화면 방향을 고를 때 정한다 — 돌려 보는 동안 계획이 흔들리지 않게, 보기 링크에도 담는다) */
  explodeView: ExplodeView | null = null;
  /** 분해 조각(explodebar.ts·explode.ts — 방식·방향 단추·단계 글·계획, 첫 화면 JS 밖, 문서를 열 때 받는다) */
  private explodeUi: ExplodeControls | null = null;
  private explodeLoad: Promise<unknown> | null = null;
  /** 분해 손질 도구(같은 조각의 explodetool.ts — 부품 끌기·옮기기·되돌리기·링크·최근 문서에 남기기) */
  tweakTool: ExplodeTweakTool | null = null;
  // ── 최근 문서(시작 화면) ──
  private readonly recent = new RecentStore();
  // 317차(WCAG 1.3.1): 글머리표를 지운 목록(styles.css list-style: none)은 WebKit·VoiceOver가 목록 뜻을 빼 역할을 밝힌다(시작 화면 안내 줄도)
  private readonly recentList = h('ul', { class: 'recent-list', role: 'list' });
  private readonly recentCard = h('section', { class: 'recent', 'aria-labelledby': 'recent-title', hidden: true });
  private recentSeq = 0;
  /** 374차: 최근 문서 때 글을 다음 0시에 그 자리에서 다시 쓰는 시계(recentDayTurn — 하나만) */
  private recentDay: ReturnType<typeof setTimeout> | undefined;
  /** 313차: 설명 칸 id 셈(알림 글·최근 문서 줄의 크기·때 — 같은 이름 단추를 설명으로 가른다, 문서 안에서 겹치지 않게) */
  private descIds = 0;
  /** 259차: 저장한 파일을 읽는 중인 최근 문서 항목(같은 줄을 두 번 누르면 둘째는 버린다) */
  private recentReading: string | null = null;
  /** 259차: 끌어 놓은 손질 파일을 차례대로 받는 줄(앞 놓기를 끝까지 마친 뒤 다음) */
  private tweakDrops: Promise<unknown> = Promise.resolve();
  /** 시작 화면 「파일 열기」(최근 문서를 다 지운 뒤 키보드 초점을 받는다 — 142차) */
  private startOpen: HTMLElement | null = null;
  /** 위챗 안 브라우저 알림 띠(시작 화면 맨 위 — showWeChat)와 그 차례(언어를 바꾸는 사이 늦게 받은 앞 띠를 넣지 않게) */
  private wechatBar: HTMLElement | null = null;
  private wechatSeq = 0;

  constructor(root: HTMLElement) {
    root.addEventListener('languagechange', () => {
      this.relabelCube();
      if (this.viewer) this.viewer.setViewCubeSize(this.viewer.viewCubeSize);
      // 시각 표기(오후 3:04 ↔ 3:04 PM)를 새 언어로
      void this.refreshRecent();
      // 수 꼴(소수점·자리 구분)을 새 언어로
      this.refreshFmt();
      // 키보드 붙잡기 알림 글 틀도(62차)
      this.keySnap?.sync();
      // 위챗 안 브라우저 알림 띠도 새 언어로(위챗 밖이면 아무것도 하지 않는다)
      void this.showWeChat();
    });
    this.root = root;
    this.systemDark = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;
    this.narrow = typeof matchMedia === 'function' ? matchMedia(NARROW) : null;
    this.phone = typeof matchMedia === 'function' ? matchMedia(PHONE) : null;
    this.coarse = typeof matchMedia === 'function' ? matchMedia(COARSE) : null;
    this.storedTheme = readStoredTheme(safeLocalStorage());
    this.display = readDisplaySettings(safeLocalStorage());
    this.fmt = new Fmt('mm', this.display, numberLocale(screenLanguage()));
    this.theme = resolveTheme(this.storedTheme, this.systemDark?.matches ?? true);
    this.panelOpen = !this.phone?.matches;
    this.applyTheme();

    // ── 제목 막대 ──
    // 휴대폰은 accept의 확장자(.stp 등)를 시스템 형식으로 못 바꾸면 파일을 흐리게 해 못 고르게 한다(iOS) — 거르지 않고 고른 뒤 앞부분을 보고 가린다
    // 555차: 여럿을 함께 고를 수 있다(조립과 부품 파일 — openFiles)
    this.fileInput = h('input', { type: 'file', multiple: true, accept: this.coarse?.matches ? null : OPEN_ACCEPT, hidden: true, 'aria-hidden': 'true', tabindex: '-1' });
    this.fileInput.addEventListener('change', () => {
      const files = [...(this.fileInput.files ?? [])];
      this.fileInput.value = '';
      const to = this.addTo;
      this.addTo = null;
      if (files.length) void this.openFiles(files, !(to && isFramed()), to);
    });
    // 220차: 말풍선 키 글을 단축키 값과 같게(⌘ — 앱 말풍선 다수 꼴 「Ctrl·⌘+」)
    const openBtn = iconButton('open', '열기', { title: 'STEP 파일 열기 (Ctrl·⌘+O)', cls: 'primary' });
    // 219차(WCAG 4.1.2): 같은 일을 하는 앱 키(keys.ts open — Ctrl·⌘ 둘)를 단축키로 알린다(218차 캔버스 값과 같은 꼴)
    openBtn.setAttribute('aria-keyshortcuts', 'Control+O Meta+O');
    // 294차: 두 번 누름의 둘째는 버린다(once — 크롬은 고르기 창 요청을 줄 세워 첫 창을 닫으면 둘째 창이 떴고, 예제는 열린 것을 처음부터 다시 열었다)
    openBtn.addEventListener('click', once(() => this.pickFile()));
    const sampleBtn = iconButton('sample', '예제 열기', { title: '예제 조립 모형 열기' });
    sampleBtn.addEventListener('click', once(() => void this.openSample()));
    this.themeBtn = iconButton('moon', '테마', { title: '', hideLabel: true });
    this.themeBtn.setAttribute('aria-haspopup', 'menu');
    this.themeBtn.setAttribute('aria-expanded', 'false');
    // 295차: 갈 테마는 열 때 정한다 — 전에는 글(열 때 테마)과 누름(누를 때 테마를 뒤집음)이 따로 읽어, 메뉴를 연 채 다른 탭·시스템이 테마를 바꾸면
    // 「어두운 테마로 바꾸기」가 밝게 바꿨다(열린 메뉴는 그대로 둔다 — 이미 그 테마면 고름만 기억)
    this.themeBtn.addEventListener('click', () => {
      const to: Theme = this.theme === 'dark' ? 'light' : 'dark';
      openMenu(this.themeBtn, [
        { label: to === 'light' ? '밝은 테마로 바꾸기' : '어두운 테마로 바꾸기', run: () => this.setTheme(to) },
        { label: '표시 설정…', run: () => this.showDisplaySettings() },
        // 172차(WCAG 2.1.4 문자 키 단축키): 끄면 수식 글쇠 없는 한 글자 키는 3D 보기에 초점이 있을 때만 듣는다(onKey — 음성 입력이 친 글자가 명령으로 돌지 않게)
        { label: '3D 보기 밖에서도 한 글자 단축키(H·I·F·1~7)', toggle: true, checked: this.letterKeys, run: () => this.setLetterKeys(!this.letterKeys) },
        // 다른 웹페이지에 넣은 화면(iframe)에서는 방문 통계를 켜지 않으므로 설정 항목도 뺀다
        ...(isFramed() ? [] : [{ label: '방문 통계 설정', run: showAnalyticsSettings }]),
        // 309차: 홈 화면 앱 창에는 새로 고침 단추가 없어(당겨서 새로 고침도 막음 — styles.css) 문서를 연 뒤 시작 화면(최근 문서)으로 돌아갈 길이 없었다 — 그 창에서만
        ...(standaloneWindow() ? [{ label: '새로 고침', run: () => page.reload() }] : []),
      ], '앱 설정');
    });
    this.applyTheme();
    // 494차(WCAG 3.2.5 — 기법 G201 보기 1, NC 497·SKP 483과 같은 꼴): 새 창으로 가는 링크는 접근 이름 끝에 「(새 창)」(보이는 글이 이름 앞머리 — 2.5.3)
    const tools = h('a', { class: 'btn link', href: TOOLS_URL, target: '_blank', rel: 'noopener', title: 'OpenCAD 도구 모음', 'aria-label': 'OpenCAD 도구 (새 창)' }, icon('apps'), h('span', { class: 'btn-label' }, 'OpenCAD 도구'));
    const gh = h('a', { class: 'btn link', href: REPO_URL, target: '_blank', rel: 'noopener', title: 'GitHub 소스 코드', 'aria-label': 'GitHub 소스 코드 (새 창)' }, icon('code'), h('span', { class: 'btn-label' }, 'GitHub'));
    // 276차: 파일 이름이라 브라우저 쪽 번역도 옮기지 않는다(번역층은 .doc-name으로 건너뛰지만 번역기는 translate="no"만 안다)
    this.docNameEl = h('span', { class: 'doc-name', translate: 'no' });
    // 290차: 끌리지 않게 — 크롬·파이어폭스는 페이지 그림 끌기에 파일('Files')을 실어, 머리 줄 그림을 잘못 끌면 「놓으면 STEP 파일을 엽니다」 덮개가 뜨고 놓으면 그 그림을 열어 오류 알림이 났다
    const favicon = h('img', { class: 'brand-icon', src: './favicon.svg', alt: '', width: '20', height: '20', draggable: 'false' });
    // 바로 다음 칸인 도구 막대(role=toolbar — 랜드마크 아님)도 banner가 품는다(175차 — WCAG 1.3.1·2.4.1: 랜드마크로 옮겨 다니면 도구 막대를 건너뛰어 듣지 못했다.
    // DOM·Tab·읽는 차례와 모양은 그대로, 품은 칸은 header 안 칸들 뒤에 읽힌다)
    const title = h(
      'header',
      { class: 'titlebar', 'aria-owns': 'view-tools' },
      h('h1', { class: 'brand' }, favicon, h('b', {}, 'OpenCAD'), h('span', {}, '\u00a0STEP 뷰어')),
      this.docNameEl,
      h('div', { class: 'title-actions' }, openBtn, sampleBtn, this.themeBtn, tools, gh),
    );

    // ── 도구 막대·패널 ──
    this.toolbar = new Toolbar(this);
    this.panel = new Panel(this);

    // ── 3D 보기 ──
    this.hostEl = h('div', { class: 'viewer-host' });
    // 212차: 앱 글 칸(오류 알림 글 칸과 같은 글 — 틀이 잡은 까닭도 옮긴다).
    // 244차(WCAG 4.1.3): 알림 영역이 아니다 — 같은 글을 같은 차례 오류 알림(role=alert)이 알려, 전에는 role=alert인 이 칸과 두 번 읽혔다(문서가 없는 동안 남아 보이는 칸)
    this.startError = h('div', { class: 'start-error', hidden: true, 'data-i18n-ui': '' });
    this.startEl = this.buildStart();
    // 여는 파일 이름(파일 글 — 번역하지 않음, 방향은 styles.css .busy-name이 가둔다)
    this.busyName = h('div', { class: 'busy-name', translate: 'no' });
    // 화면 읽기 프로그램에는 단계가 바뀔 때만 알린다(53차 — 전에는 진행 카드 전체가 status라 백분율이 바뀔 때마다 파일 이름·백분율·"취소"까지 다시 읽었다.
    // 진행률은 progressbar의 aria-valuenow로 물어볼 수 있다)
    this.busyStage = h('div', { class: 'busy-stage', role: 'status' });
    this.busyBar = h('div', { class: 'busy-fill' });
    this.busyPct = h('span', { class: 'busy-pct' });
    const cancel = h('button', { type: 'button', class: 'btn' }, '취소');
    // 294차: 두 번 누름의 둘째가 걷힌 덮개 밑 시작 화면(끌어 놓기 칸·「예제 열기」)을 누르지 않게 — 그 칸들도 once
    cancel.addEventListener('click', once(() => this.cancel()));
    this.busyEl = h(
      'div',
      { class: 'busy', hidden: true },
      h(
        'div',
        { class: 'busy-card' },
        this.busyName,
        h('div', { class: 'busy-row' }, this.busyStage, this.busyPct),
        h('div', { class: 'busy-bar', role: 'progressbar', 'aria-label': '해석 진행률', 'aria-valuemin': '0', 'aria-valuemax': '100' }, this.busyBar),
        h('div', { class: 'busy-actions' }, cancel),
      ),
    );
    this.dropEl = h('div', { class: 'drop-hint', hidden: true, 'aria-hidden': 'true' }, h('div', {}, icon('upload', 40), h('p', {}, '놓으면 STEP 파일을 엽니다')));
    this.toasts = h('div', { class: 'toasts', 'aria-live': 'polite' });
    // ── 측정 띠(좁은 화면·터치에서 측정·면 고르기 중): 안내·결과를 크게 보이고, Esc 대신 다시 재기·끝내기 단추 ──
    this.measureText = h('div', { class: 'mb-text', 'aria-live': 'polite' });
    // 좁은 휴대폰은 아이콘만(52차 — 이름은 aria-label)
    this.measureClear = h('button', { type: 'button', class: 'mb-btn', title: '찍은 점과 결과 지우기', 'aria-label': '다시 재기' }, icon('reset', 16), h('span', {}, '다시 재기'));
    this.measureClear.addEventListener('click', () => {
      if (this.entMeasuring) this.clearEntities();
      else this.viewer?.clearMeasure();
      this.refreshBar();
    });
    // 측정 종류(두 점 · 개체)
    this.measureKindSeg = h('div', { class: 'seg mb-kind', role: 'radiogroup', 'aria-label': '측정 종류' });
    for (const [k, label, title] of [
      ['points', '두 점', '두 점 사이 거리와 dx·dy·dz'],
      ['entities', '개체', '면·모서리·꼭짓점 두 개 사이 거리·각(평행 면 거리, 구멍 축 거리 등)'],
    ] as const) {
      const b = h('button', { type: 'button', class: 'seg-btn', role: 'radio', 'aria-checked': 'false', title }, label);
      b.addEventListener('click', () => this.setMeasureKind(k));
      this.measureKindBtns.set(k, b);
      this.measureKindSeg.append(b);
    }
    // 고른 부품 카드(측정·면 고르기가 아닐 때): 맞춰 보기 — 321차(WCAG 3.2.4): 그림은 같은 일(도구 막대·패널 아래 띠 「고른 부품 보기」)의 focus(전에는 「전체 보기」의 fit)
    this.selFit = h('button', { type: 'button', class: 'mb-btn', title: '고른 부품 보기', 'aria-label': '맞춰 보기' }, icon('focus', 16), h('span', {}, '맞춰 보기'));
    this.selFit.addEventListener('click', () => this.fitSelection());
    // 고른 부품 카드: 속성(패널 속성 탭을 연다 — 휴대폰은 아래 시트)
    this.selProps = h('button', { type: 'button', class: 'mb-btn', title: '고른 부품의 속성', 'aria-label': '속성' }, icon('info', 16), h('span', {}, '속성'));
    this.selProps.addEventListener('click', () => this.showProps());
    // 고른 부품 카드: 여러 개 고르기(손가락 기기에서 Ctrl·⌘·Shift 대신) — 지금 고른 것에서 이어 더한다
    this.selMulti = h('button', { type: 'button', class: 'mb-btn', title: '여러 개 고르기: 누르면 더하고, 다시 누르면 뺍니다', 'aria-label': '여러 개 고르기' }, icon('multi', 16), h('span', {}, '여러 개'));
    this.selMulti.addEventListener('click', () => this.toggleMultiPick(true));
    // 여러 개 고르기 띠: 고른 것 전체에 대한 작업 메뉴(맞춰 보기·숨기기·이것만 보기·흐리게·불투명도·고르기 풀기)
    // 183차(WCAG 4.1.2): 메뉴는 이 버튼 자리 화면 점에 열고, 이 버튼을 연 버튼으로 넘겨 펼침(aria-expanded)이 열고 닫을 때 함께 바뀐다(menu.ts openMenuAt owner)
    this.selMore = h('button', { type: 'button', class: 'mb-btn', title: '고른 것으로 할 일(숨기기·이것만 보기 등)', 'aria-label': '작업 메뉴', 'aria-haspopup': 'menu', 'aria-expanded': 'false' }, icon('more', 16), h('span', {}, '작업'));
    this.selMore.addEventListener('click', () => {
      const r = this.selMore.getBoundingClientRect();
      this.openContextMenu(r.left, r.top, this.selMore);
    });
    // 방향 잠금(코어 0.10.0 추론 잠금 — Shift가 없는 손가락 기기): 끝점을 잡는 동안 누르면 지금 방향을 잠그고 다시 누르면 푼다.
    // 정밀 조준 중 다른 손가락으로 누르면 둘째 손가락이라 click이 오지 않으므로 손가락·펜은 누르는 순간에 받는다
    this.measureLock = h('button', { type: 'button', class: 'mb-btn icon mb-lock', title: '지금 방향 잠그기(다시 누르면 풀기)', 'aria-label': '방향 잠금', 'aria-pressed': 'false', hidden: true }, icon('lock', 16));
    // 278차: 마우스 누름은 앞 손가락·펜 누름의 click 거르기를 거둔다(나무 줄 길게 누르기와 같은 꼴 — 2-in-1 기기에서 손가락으로 누른 1초 안 마우스 click이 버려졌다)
    let lockPressedAt = -Infinity;
    // 298차: 손가락·펜도 주 누름(button 0)만 — 전에는 펜 옆 단추(오른쪽 누름 2)·지우개(5) 누름에도 잠금이 뒤집혔다(click이 오지 않는 누름, 같은 누름에 브라우저 메뉴)
    this.measureLock.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' || e.button !== 0) return void (lockPressedAt = -Infinity);
      e.preventDefault();
      lockPressedAt = performance.now();
      this.toggleMeasureLock();
    });
    this.measureLock.addEventListener('click', () => {
      if (performance.now() - lockPressedAt < 1000) return;
      this.toggleMeasureLock();
    });
    this.measureClose = h('button', { type: 'button', class: 'mb-btn icon' }, icon('close', 16));
    // 294차: 두 번 누름의 둘째는 버린다(once) — 여러 개 고르기·면 고르기를 끝내면 띠가 고른 부품 카드로 남아(패널을 닫은 휴대폰 꼴) 같은 자리 ✕가 「고르기 풀기」라
    // 둘째 누름이 모은 것·고른 것까지 풀었다
    this.measureClose.addEventListener(
      'click',
      once(() => {
        if (this.measuring) this.toggleMeasure(false);
        else if (this.faceMode) this.toggleFaceMode(false);
        else if (this.multiPick) this.toggleMultiPick(false);
        else if (this.clearSelection()) this.selectionChanged();
      }),
    );
    this.measureHoverEl = h('span', { class: 'mb-hover', 'aria-hidden': 'true', title: '커서 아래 스냅할 점', hidden: true });
    // 알림은 글 칸(mb-text)만(53차 — 전에는 띠 전체도 status라 겹친 알림 영역이 되고 단추 이름까지 읽혔다)
    this.measureBar = h('div', { class: 'measure-bar', hidden: true }, this.measureKindSeg, this.measureText, this.measureHoverEl, h('div', { class: 'mb-acts' }, this.measureLock, this.measureClear, this.selFit, this.selProps, this.selMulti, this.selMore, this.measureClose));
    // 정밀 조준 십자선 층(캔버스 위, 누르기는 받지 않는다)
    this.aimLayer = h('div', { class: 'aim-layer', 'aria-hidden': 'true' });
    // 격리 띠(3D 보기 위 가운데): 무엇만 보이는지와 격리 풀기.
    // 알림은 바뀌는 글 칸(이름표·이름)만(145차 — 전에는 띠 전체가 status라 「격리 풀기」 버튼 이름까지 읽혔다, 53차 측정 띠와 같은 꼴)
    this.isoText = h('span', { class: 'iso-text', role: 'status', 'data-i18n-ui': '' });
    // 219차: 격리 띠는 격리 중에만 보이고 그동안 I(keys.ts isolate)는 격리를 푼다 — 같은 일을 하는 앱 키를 단축키로 알린다(값은 아래 markKeys)
    this.isoOff = h('button', { type: 'button', class: 'mb-btn', title: '격리 풀기 (I)' }, icon('eye', 16), h('span', {}, '격리 풀기'));
    this.isoOff.addEventListener('click', () => this.unisolate());
    this.isoLabel = h('span', { class: 'iso-label', role: 'status' }, '이것만 보기');
    this.isoBar = h('div', { class: 'iso-bar', hidden: true }, this.isoLabel, this.isoText, this.isoOff);
    // 220차: 격리 띠는 3D 보기 밖이라 172차 설정을 끄면 I가 듣지 않아 값에서 뺀다(setLetterKeys가 다시 단다). 221차: 말풍선(좁은 창에서는 이름)도 「(I)」 없이
    markKeys(this.isoOff, 'I', this.letterKeys, '격리 풀기');
    // 분해 막대(3D 보기 위 가운데): 분해 정도 0~100%와 닫기(제자리로)
    this.explodeSlider = h('input', { type: 'range', class: 'explode-slider', min: '0', max: '100', step: '1', value: '0', 'aria-label': '분해 정도' });
    this.explodeSlider.addEventListener('input', () => this.setExplode(Number(this.explodeSlider.value) / 100));
    this.explodeValue = h('span', { class: 'explode-val' }, '0%');
    const explodeOff = h('button', { type: 'button', class: 'icon-btn', title: '분해 끄기(제자리로)', 'aria-label': '분해 끄기(제자리로)' });
    explodeOff.append(icon('close', 16));
    explodeOff.addEventListener('click', () => this.toggleExplode(false));
    // 분해 방식(조립 단계별 · 한꺼번에)과 지금 벌리는 단계는 분해 조각을 받으면 끼운다
    this.explodeOpts = h('div', { class: 'explode-opts' });
    this.explodeBar = h(
      'div',
      { class: 'explode-bar', role: 'group', 'aria-label': '분해 보기', hidden: true },
      icon('explode', 16),
      h('span', { class: 'explode-label' }, '분해'),
      this.explodeSlider,
      this.explodeValue,
      this.explodeOpts,
      explodeOff,
    );
    const topBars = h('div', { class: 'top-bars' }, this.explodeBar, this.isoBar);
    // 226차: 단면 손잡이(조준 층 뒤)·단면 막대(끌어 놓기 안내 뒤)는 뷰어를 만들 때 이 차례 그대로 끼운다(ensureViewer — 숨은 두 칸이라 시작 화면에 보이는 것은 같다)
    // 329차(WCAG 3.2.3·2.4.3): 알림 칸은 측정 띠 앞 — 측정 띠가 보이면 알림은 늘 그 위에 떠서(styles.css) DOM·Tab도 보이는 위아래대로(둘 다 absolute라 화면 그대로)
    this.viewEl = h('section', { class: 'view', 'aria-label': '3D 보기' }, this.hostEl, this.aimLayer, this.startEl, this.busyEl, this.dropEl, topBars, this.toasts, this.measureBar);

    // ── 상태 막대 ──
    this.statusDoc = h('div', { class: 'status-doc' });
    // 211차: 앱 글 칸(i18n.ts uiTranslate) — 말풍선은 번역 전 글 통째라 틀 「고른 것: {0}」이 묶음 이름표·PMI 종류를 그대로 끼워 다른 언어에서 한국어로 남았다
    this.statusSel = h('div', { class: 'status-sel', 'data-i18n-ui': '' });
    this.statusSnap = h('div', { class: 'status-snap', title: '커서 아래 스냅할 점', hidden: true });
    const status = h('footer', { class: 'statusbar' }, this.statusDoc, this.statusSnap, this.statusSel, this.sayEl);

    const workspace = h('main', { class: 'workspace' }, this.viewEl, this.panel.el);
    this.resizer = new PanelResizer(root, this.panel.el, workspace, this.narrow, safeLocalStorage());
    this.panel.el.prepend(this.resizer.el);
    // 320차(WCAG 2.4.1 블록 건너뛰기): 쪽 첫 Tab 칸 — 화면 낭독기 없이 키보드로 오는 사람은 영역으로 옮겨 다니지 못해 문서마다 제목 막대 여섯·도구 막대 한 칸을 지나야
    // 본문에 닿았다. 누르면 여는 중이면 「취소」, 문서가 있으면 3D 보기, 없으면 「파일 열기」로(초점이 갈 때만 보인다 — styles.css). 주소 해시는 보기 링크 자리라
    // 쪽 안 닻 대신 단추(href="#" 링크는 이동하지 않는 가짜 링크 — 새 탭·방문 통계)
    const skip = h('button', { type: 'button', class: 'btn skip-link' }, '본문으로 건너뛰기');
    skip.addEventListener('click', () => (this.loading ? cancel : this.doc ? this.viewer?.canvas : this.startOpen)?.focus());
    root.replaceChildren(skip, title, this.toolbar.el, workspace, status, this.fileInput);
    root.classList.add('app');

    this.bindWindow();
    this.updateAll();
  }

  // ───────────────────────── 시작 화면 ─────────────────────────

  private buildStart(): HTMLElement {
    // 220차(WCAG 4.1.2): 같은 일을 하는 앱 키(keys.ts open → pickFile — 머리 줄 열기와 같은 값)
    const open = h('button', { type: 'button', class: 'btn primary large', 'aria-keyshortcuts': 'Control+O Meta+O' }, icon('open'), h('span', {}, '파일 열기'));
    // 294차: 두 번 누름의 둘째는 버린다(once — 머리 줄 열기와 같은 까닭, 여는 중 「취소」를 두 번 누르면 둘째가 걷힌 덮개 밑 이 칸들을 눌렀다)
    open.addEventListener('click', once(() => this.pickFile()));
    this.startOpen = open;
    const sample = h('button', { type: 'button', class: 'btn large' }, icon('sample'), h('span', {}, '예제 열기'));
    sample.addEventListener('click', once(() => void this.openSample()));
    // 파일 주소로 열기(포럼·메신저·GitHub의 공개 파일 주소를 붙여 넣기 — opencad-site-kit/open-url 규칙): 두 단추 밑에 작게.
    // 두 번 누름의 둘째는 버린다(once — 둘째가 막 뜬 모달 상자의 배경을 눌러 상자를 닫았다)
    const byUrl = h('button', { type: 'button', class: 'btn small', 'aria-haspopup': 'dialog' }, '주소로 열기');
    byUrl.addEventListener('click', once(() => this.showOpenAddress()));
    const drop = h(
      'div',
      { class: 'dropzone' },
      icon('upload', 44),
      h('p', { class: 'drop-title fine-only' }, 'STEP 파일을 여기에 끌어다 놓으세요'),
      h('p', { class: 'dim fine-only' }, '또는'),
      h('p', { class: 'drop-title coarse-only' }, 'STEP 파일을 골라 여세요'),
      h('div', { class: 'start-actions' }, open, sample),
      h('p', { class: 'start-url' }, byUrl),
    );
    drop.addEventListener('click', (e) => {
      // 294차: 두 번 누름의 둘째는 버린다(once와 같은 셈)
      if (e.target === drop && e.detail < 2) this.pickFile();
    });
    const clearRecent = h('button', { type: 'button', class: 'recent-clear' }, '모두 지우기');
    clearRecent.addEventListener(
      'click',
      once(() => {
        // 다 지우면 카드째 숨는다 — 키보드로 눌렀으면 초점을 「파일 열기」로(142차, recentFocus)
        const back = recentFocus(clearRecent, this.recentList, open);
        this.forgetRecent(back);
      }),
    );
    // 332차(WCAG 2.2.6): 브라우저가 사이트 자료를 지우면(비공개 창 닫기·Safari 7일·저장 공간 압박) 최근 문서가 말없이 사라지고 빈 카드는 숨어 까닭도 남지 않았다 —
    // 둘째 안내로 미리 알린다(persist()는 Firefox가 권한 물음 창을 띄워 저절로 부르지 않는다)
    this.recentCard.append(
      h('div', { class: 'recent-head' }, h('h3', { id: 'recent-title' }, '최근 문서'), clearRecent),
      this.recentList,
      h('p', { class: 'recent-note' }, icon('lock', 14), h('span', {}, '파일은 이 기기의 이 브라우저에만 남고 서버로 보내지 않습니다.')),
      h('p', { class: 'recent-note' }, icon('info', 14), h('span', {}, '브라우저가 사이트 자료를 지우면 사라집니다(비공개 창을 닫을 때, Safari에서 7일 동안 열지 않을 때, 저장 공간이 모자랄 때).')),
    );
    // 시작 페이지 안내(site/start-guide.html — 예제로 따라 하기·결과 읽는 법·자주 보는 알림): 빌드가 최초 HTML에 넣은 절을 시작 화면 카드 끝으로 옮긴다
    // (앱이 뿌리를 갈기 전이라 아직 있다 — 언어 쪽은 이미 그 언어, 언어를 바꾸면 화면 번역층이 원문을 거꾸로 찾아 옮긴다). 없으면(시험·개발) 빈 자리
    const guide = document.getElementById('start-guide');
    return h(
      'div',
      { class: 'start' },
      h(
        'div',
        { class: 'start-card' },
        h('h2', {}, 'STEP 3D 모델 보기'),
        h('p', { class: 'lead' }, 'STEP(ISO 10303-21) 파일을 열어 돌려 보고, 부품을 고르고, 거리를 잽니다.'),
        drop,
        this.startError,
        this.recentCard,
        h(
          'ul',
          { class: 'start-facts', role: 'list' },
          // 327차(WCAG 3.1.4 약어): 이 줄의 약어 셋(AP·B-rep·PMI) 풀이를 말풍선에 — 보이는 글 그대로
          h('li', {}, icon('info', 16), h('span', { title: 'AP203·AP214·AP242: STEP 응용 프로토콜 · B-rep: 경계 표현(면과 모서리로 나타낸 정확한 형상) · PMI: 제품 제조 정보(치수·공차·주석)' }, '지원 형식: STEP AP203 · AP214 · AP242 (B-rep·조립·색·단위·레이어·와이어프레임·PMI) — .stp .step .p21, 압축 .stp.gz .stpZ .zip')),
          h('li', {}, icon('lock', 16), h('span', {}, '파일은 이 브라우저 밖으로 나가지 않습니다. 읽기와 그리기를 모두 이 컴퓨터에서 하고, 주소로 여는 파일도 OpenCAD 서버를 거치지 않고 그 사이트에서 바로 받습니다.')),
          h('li', { class: 'fine-only' }, icon('views', 16), h('span', {}, '끌기 회전 · 오른쪽 끌기 이동 · 휠 확대 · F 전체 보기 · 1~7 표준 뷰 · F7 격자')),
          h('li', { class: 'coarse-only' }, icon('views', 16), h('span', {}, '한 손가락 끌기 회전 · 두 손가락 이동·확대 · 측정·면 고르기는 길게 눌러 정밀 조준')),
        ),
        guide,
      ),
    );
  }

  // ───────────────────────── 열기 ─────────────────────────

  /** 556차: 연 조립에 모자란 부품 파일을 골라 잇는다(to — 부품이 모두 다른 파일에 있어 열지 못한 조립) */
  pickParts(to: PartsOf | null = this.source): void {
    this.pickFile(to);
  }

  /** 열기 상자(고르는 동안 3D 뷰어 코어를 받아 뷰어를 미리 만든다) */
  pickFile(to: PartsOf | null = null): void {
    this.addTo = to;
    this.fileInput.click();
    this.prepareViewer();
  }

  /**
   * 곧 문서를 열 것 같을 때(열기 상자·끌어 오기): 코어 입구를 받기 시작하고, 받으면 열린 문서가 없을 때 뷰어를 미리 만든다
   * (WebGL 문맥·셰이더 준비가 첫 열기를 늦추지 않게). 실패는 조용히 넘긴다 — 열 때 ensureViewer가 알기 쉬운 오류로 알린다
   */
  private prepareViewer(): void {
    if (this.viewer) return;
    void loadViewerCore()
      .then(async () => {
        if (!this.viewer && !this.doc && !this.loading) await this.ensureViewer();
      })
      .catch(() => undefined);
  }

  /**
   * 파일 열기. 확장자가 STEP이 아니면 앞부분을 보고 가린다: STEP 글·gzip·ZIP(워커가 푼다)은 열고,
   * STEP-XML(.stpx)과 그 밖의 것은 알기 쉬운 이유로 거절한다. remember면 잘 열었을 때 최근 문서에 남긴다(고르기·끌어다 놓기).
   * again(225차): 받지 못한 조각 오류 알림의 「다시 시도」 — 최근 문서만(저장한 파일을 다시 읽는다). 고르기·끌어다 놓기·연결 프로그램·넣은 쪽이 넘긴 파일은
   * 앱이 바이트를 따로 두지 않아(잘 연 뒤에야 최근 문서에 남긴다) 없음 — 「다시 여십시오」, 301차부터 받지 못한 조각이면 「새로 고침」(load·loadFailed)
   */
  async openFile(file: File, remember = true, again?: () => unknown, notes?: string[], onto: StepDoc | null = null): Promise<boolean> {
    // 255차: 여는 입구의 차례(openSeq)
    const turn = ++this.openSeq;
    const attempt = beginOpen('local', file.name.split('.').pop() ?? 'other');
    // 알림 글 속 파일 이름은 방향을 가두고 번역층이 건드리지 않게(ftext.ts)
    const fname = isolateText(file.name);
    if (isStepXmlName(file.name)) {
      attempt.error('unsupported');
      this.showError([`${fname}:`, STEP_XML_MESSAGE]);
      return false;
    }
    if (!isStepName(file.name)) {
      let head: Uint8Array;
      try {
        head = new Uint8Array(await file.slice(0, 64 * 1024).arrayBuffer());
      } catch (e) {
        if (turn !== this.openSeq) return false;
        this.showError([`${fname}: 파일을 읽지 못했습니다.`, friendlyError(errorText(e))]);
        attempt.error('read_error');
        return false;
      }
      // 255차: 앞부분을 읽는 사이 다른 열기를 시작했으면 그만둔다(늦게 읽힌 이 파일이 새 열기를 덮지 않게 — 실패 알림도)
      if (turn !== this.openSeq) return false;
      const kind = sniffContainer(head);
      if (kind === 'xml') {
        attempt.error('unsupported');
        this.showError([`${fname}:`, isStepXml(head) ? STEP_XML_MESSAGE : 'XML 파일입니다. STEP Part 21(.stp·.step) 파일만 열 수 있습니다.']);
        return false;
      }
      if (kind !== 'step' && kind !== 'gzip' && kind !== 'zip') {
        attempt.error('unsupported');
        const sn = sniffStep(head);
        this.showError([`${fname}: STEP 파일(.stp·.step·.p21, 압축 .stp.gz·.stpZ·.zip)만 열 수 있습니다.`, ...(sn.ok ? [] : [sn.reason])]);
        return false;
      }
    }
    const read = () => file.arrayBuffer();
    if (notes) readNotes.set(read, notes);
    const ok = await this.load(file.name, read, 'local', attempt, onto, again, !!onto && this.source?.hidden, !!onto && this.source?.all);
    // 최근 문서 항목(같은 이름·크기)에 남긴 분해 손질을 받고, 이 문서에서 끌어 옮긴 것을 그 항목에 남긴다
    const d = ok ? this.doc : null;
    if (d) {
      d.recentKey = recentId(file.name, file.size);
      // 공유용 HTML로 저장이 품을 원본(고른·끌어 놓은·최근 문서·공유 받기·넣은 쪽이 넘긴 그 파일 — 바이트를 따로 들지 않는다)
      d.original = file;
      void this.restoreTweaks(d);
    }
    // 498차: 60 MB가 넘어 최근 문서에 남기지 않는 파일은 그 열기에 한 번 알린다(NN/g 「Visibility of system status」 — 결과가 있는 일을 알리지 않고 하지 않음;
    // 전에는 말없이 빠져 목록에서 찾지 못함). 저장소가 없으면(비공개 창 등) 최근 문서가 없으니 알리지 않는다
    if (ok && remember && this.recent.backend && file.size > RECENT_MAX_SIZE) this.toast('60 MB가 넘는 파일은 최근 문서에 남기지 않습니다.');
    if (ok && remember)
      void this.recent.add(file.name, file).then((saved) => {
        if (saved) void this.refreshRecent();
      });
    return ok;
  }

  /**
   * 555차: 함께 받은 파일들(고르기 · 끌어 놓기 · 연결 프로그램 · 넣은 쪽). 이름으로 열 만한 것이 여럿이면 워커가 조립과 그 부품 파일을 찾아 묶고(bundle.ts), 그 묶음을 연다 —
   * 형상이 다른 파일에 있는 부품이 제자리에 놓인다. 조립이 없으면 전처럼 하나만(firstFile).
   * 556차: to면 그 조립(연 문서)에 files를 더한다 — 다른 워커에서 잇는다(연 문서의 적분 · 곡면 정의를 쥔 워커는 그대로). 이을 것이 없으면 연 문서를 두고 까닭만 알린다
   */
  async openFiles(files: File[], remember = true, to: PartsOf | null = null): Promise<boolean> {
    const many = to ? files : files.filter((x) => isOpenableName(x.name));
    if (to || many.length > 1) {
      const name = to?.name ?? many[0]!.name;
      const turn = ++this.openSeq;
      const seq = ++this.loadSeq;
      this.abort?.abort();
      this.client.cancel();
      const show = (fraction: number, stage: string) => seq === this.loadSeq && this.setLoading({ name, fraction, stage: stageLabel(stage) });
      show(0, '파일 읽는 중');
      const client = to ? new ParseClient() : this.client;
      const ac = (this.abort = new AbortController());
      if (to) ac.signal.addEventListener('abort', () => client.dispose());
      try {
        const own = to && [new File([(to === this.source && this.doc?.original) || (await to.read(ac.signal, () => {}, () => {}))], name)];
        if (seq !== this.loadSeq) return false;
        const got = await client.bundle(own ? [...own, ...many] : many, show, !!to);
        // 기다리는 사이 다른 것을 열기 시작했으면(255차 차례) 버린다
        if (seq !== this.loadSeq || turn !== this.openSeq) return false;
        if (got) {
          // 누른 패널 단추는 새 문서에 없다 — 초점은 3D 보기로(패널 새 본문의 같은 차례 칸, 곧 부품 찾기 글 칸으로 가지 않게)
          if (this.panel?.el.contains(document.activeElement)) this.viewer?.canvas.focus({ preventScroll: true });
          // 557차: 연 문서에 더했으면 보기 · 숨김 · 고른 것 · 측정 기록을 이어 간다
          return await this.openFile(new File([got.blob], got.name), remember, undefined, got.notes, to && to.read === this.source?.read ? this.doc : null);
        }
      } catch (e) {
        if (seq !== this.loadSeq || e instanceof ParseCancelled) return false;
        this.showError([`${isolateText(name)}: 함께 고른 파일을 읽지 못했습니다.`, friendlyError(errorText(e))]);
        return false;
      } finally {
        if (to) client.dispose();
        if (seq === this.loadSeq) this.setLoading(null);
      }
      if (to) {
        this.toast('고른 파일 가운데 이 조립에 모자란 부품 파일이 없습니다 — 조립이 가리키는 이름과 같은 STEP 파일을 고르십시오.', 'warn', 8000);
        return false;
      }
    }
    const f = this.firstFile(files);
    return !!f && this.openFile(f, remember);
  }

  /**
   * 여러 파일을 받으면(끌어 놓기·넣은 쪽이 넘김) 이름으로 열 만한 첫 파일(없으면 첫 파일)을 고르고, 하나만 연다고 알린다(268차 끌어 놓기 알림).
   * 303차: 넣은 쪽이 넘긴 파일도 이 길로 — 전에는 첫 파일만 말없이 열었다
   */
  private firstFile(files: File[]): File | undefined {
    const f = files.find((x) => isOpenableName(x.name)) ?? files[0];
    if (files.length > 1) this.oneOfMany(f?.name ?? '');
    return f;
  }

  /** 여럿 가운데 하나만 연다는 알림(firstFile — 530차: 공유 받기 ?files=도, 서비스 워커가 같은 규칙으로 고른 파일) */
  private oneOfMany(name: string): void {
    this.toast(`한 번에 파일 하나만 엽니다 — ${isolateText(name)}을(를) 엽니다.`);
  }

  // ───────────────────────── 최근 문서 ─────────────────────────

  /** 시작 화면의 최근 문서 목록을 다시 그린다(비었으면 카드를 숨긴다) */
  private async refreshRecent(): Promise<void> {
    const seq = ++this.recentSeq;
    const list = await this.recent.list();
    if (seq !== this.recentSeq) return;
    const now = Date.now();
    const locale = screenLanguage();
    const rows = list.map((r) => this.recentRow(r, now, locale));
    this.recentList.replaceChildren(...rows);
    this.recentCard.hidden = !list.length;
    this.recentDayTurn(
      list.map((r, i) => [r, rows[i]!.querySelector<HTMLElement>('.recent-meta')!] as const),
      now,
    );
  }

  /**
   * 374차(DWG 484차 꼴): 줄의 때 글(recentTimeLabel — 그린 날 기준: 오늘이면 시각만, 올해면 연도 없이)을 다음 0시(이 기기 시각) 1초 뒤에 그 자리에서 다시 쓴다.
   * 전에는 시작 화면을 숨기지 않고 켜 둔 채 0시를 넘기면 어제 연 파일이 날짜 없이 시각만(해를 넘기면 연도 없이) 남았다 — 다시 그리는 길이 시작·남김·지움·
   * 언어 바꿈·되살림(274차)·탭이 다시 보임(283차)뿐이었다. 줄을 새로 만들지 않아 줄의 키보드 초점은 그대로. 그릴 때마다 앞 시계를 거두고 다시 건다(빈 목록은
   * 걸지 않음). 울릴 때 시작 화면이 숨었으면(문서를 연 뒤) 쓰지도 다시 걸지도 않는다. 잠든 사이 늦게 울리면 울린 때 시각으로 쓴다(탭이 다시 보일 때도 맞춤 — 283차)
   */
  private recentDayTurn(rows: readonly (readonly [RecentEntry, HTMLElement])[], now: number): void {
    clearTimeout(this.recentDay);
    if (!rows.length) return;
    this.recentDay = setTimeout(() => {
      if (this.startEl.hidden) return;
      const at = Date.now();
      const locale = screenLanguage();
      for (const [r, meta] of rows) meta.textContent = recentMeta(r, at, locale);
      this.recentDayTurn(rows, at);
    }, untilNextDay(now) + 1000);
  }

  private recentRow(r: RecentEntry, now: number, locale: string): HTMLElement {
    // 파일 이름은 번역하지 않는다(방향 가둠·길이 한도 — ftext.ts). 238차(WCAG 1.4.12): 말줄임 이름은 말풍선에 전체(글 간격을 넓히면 더 일찍 잘려 다시 볼 곳이 없었다)
    // 313차(WCAG 2.4.6): 이름이 같은 파일 둘(크기가 달라 다른 줄)이면 ✕ 이름도 같아 그 줄의 크기·때 칸을 ✕ 설명으로(줄마다 다른 id)
    const meta = `recent-meta-${++this.descIds}`;
    const open = h('button', { type: 'button', class: 'recent-open' }, fileSpan(r.name, 'recent-name', r.name), h('span', { class: 'recent-meta', id: meta }, recentMeta(r, now, locale)));
    // 저장한 파일이 없어 이 줄을 지우면(openRecent) ✕와 같은 자리로(148차 — 전에는 다시 그린 목록에서 누른 버튼이 빠져 초점이 문서로 빠졌다)
    open.addEventListener('click', once(() => void this.openRecent(r, recentFocus(open, this.recentList, this.startOpen))));
    const del = h('button', { type: 'button', class: 'icon-btn recent-del', title: '목록에서 지우기', 'aria-label': `최근 문서에서 지우기: ${isolateText(r.name)}`, 'aria-describedby': meta });
    del.append(icon('close', 16));
    // 294차: 두 번 누름의 둘째는 버린다(once) — 지우고 다시 그리면 다음 줄이 이 자리로 올라와 둘째 누름이 그 줄 ✕까지 지웠다
    del.addEventListener(
      'click',
      once(() => {
        // 다시 그리면 이 줄이 빠진다 — 키보드로 눌렀으면 초점을 그 자리에 온 줄(끝 줄이면 앞 줄)의 열기 버튼, 목록이 비면 「파일 열기」로(142차, recentFocus)
        const back = recentFocus(del, this.recentList, this.startOpen);
        this.forgetRecent(back, r);
      }),
    );
    return h('li', { class: 'recent-row' }, open, del);
  }

  /**
   * 314차(되돌리기 어려운 일 — 휴대폰에서 옆 단추를 잘못 누른 ✕·「모두 지우기」): 지우기 전에 그 파일 바이트·항목을 읽어 두고(recent.ts keep — r이 없으면 모두),
   * 지우고 다시 그려 초점을 돌려준 뒤(142차 back) 「…지웠습니다」 알림에 「되돌리기」(10초 — 올림·초점이면 멈춤, 알림 칸이라 화면 낭독기가 읽는다). 누르면 차례·크기·
   * 마지막 연 때·분해 손질 그대로 다시 넣는다. ✕ 알림 글에 파일 이름(줄 여럿을 지워도 알림끼리 갈린다 — 313차). 합이 한 파일 한도를 넘거나 읽지 못하면 알림 없이 지금처럼.
   * 530차: 한 파일 한도를 넘는 공유 받기 항목을 연 뒤 목록에서 뺄 때도(openRecent — 한도를 넘어 바이트를 읽지 않고 알림 없이, back은 할 일 없음)
   */
  private forgetRecent(back: () => void, r?: RecentEntry): void {
    void this.recent.keep(r && [r.id]).then((undo) => (r ? this.recent.remove(r.id) : this.recent.clear()).then(() => this.refreshRecent()).then(back).then(() => undo && this.toast(r ? `${isolateText(r.name)}을(를) 최근 문서에서 지웠습니다.` : '최근 문서를 모두 지웠습니다.', 'info', RECENT_UNDO_MS, { label: '되돌리기', run: () => void undo().then(() => this.refreshRecent()) })));
  }

  /**
   * 최근 문서 다시 열기(다시 남기지 않고 순서만 맨 앞으로). 파일이 없으면 목록에서 지우고,
   * 잠깐 못 읽었으면(저장소 오류 — 휴대폰이 뒤에서 연결을 끊는 등) 항목을 남겨 다시 누를 수 있게 한다
   */
  private async openRecent(r: RecentEntry, back?: () => void): Promise<boolean> {
    // 259차: 같은 줄을 읽는 동안 또 누르면(두 번 누름) 둘째는 버린다 — 없음·못 읽음 알림과 목록 지우기가 두 벌이었다(읽기는 던지지 않는다 — recent.ts read)
    if (this.recentReading === r.id) return false;
    this.recentReading = r.id;
    const turn = ++this.openSeq;
    const got = await this.recent.read(r.id);
    if (this.recentReading === r.id) this.recentReading = null;
    if (got.kind === 'missing') {
      this.toast('저장해 둔 파일을 찾지 못해 목록에서 지웠습니다.', 'warn');
      await this.recent.remove(r.id);
      void this.refreshRecent().then(back);
      return false;
    }
    if (got.kind === 'error') {
      this.toast('저장해 둔 파일을 지금 읽지 못했습니다. 잠시 뒤 다시 눌러 보세요.', 'warn');
      return false;
    }
    // 255차: 읽는 사이 다른 열기를 시작했으면 그만둔다(위 두 알림은 그 항목에 대한 사실이라 그대로 — 목록에서 지우기도)
    if (turn !== this.openSeq) return false;
    // 225차: 조각을 받지 못한 오류 알림의 「다시 시도」는 저장한 파일을 다시 읽어 처음부터(load)
    // 530차: 한 파일 한도(60 MB)를 넘는 항목 — 공유 받기가 넘기려고 넣어 둔 것(서비스 워커는 크기로 거절하지 않는다 — 2026-11-02 원칙)은 고르기·끌어 놓기처럼 연다
    // (remember — 한도를 넘어 남기지 않고 같은 알림 「60 MB가 넘는 파일은 최근 문서에 남기지 않습니다.」). 잘 열면 목록에서 뺀다(✕와 같은 forgetRecent — 한도를 넘어
    // 바이트를 읽지 않고 되돌리기 없이). 열지 못하면 작은 파일처럼 남겨 다시 누를 수 있게
    const big = r.size > RECENT_MAX_SIZE;
    const ok = await this.openFile(got.file, big, () => this.openRecent(r));
    if (ok && big) this.forgetRecent(() => undefined, r);
    else if (ok) void this.recent.touch(r.id).then(() => this.refreshRecent());
    return ok;
  }

  /**
   * 최근 문서를 id로 열기(공유 받기 — 서비스 워커가 넣은 파일). 530차: files는 공유 시트가 넘긴 파일 수(?files= — 서비스 워커가 끌어 놓기와 같은 규칙으로 하나만 넣었다):
   * 둘 이상이면 끌어 놓기와 같은 「한 번에 파일 하나만」 알림(전에는 첫 파일만 말없이 — STEP이 아니면 그 파일을 열다 실패)
   */
  private async openRecentId(id: string, files = 1): Promise<boolean> {
    const turn = ++this.openSeq;
    const list = await this.recent.list(Infinity);
    if (turn !== this.openSeq) return false;
    const r = list.find((x) => x.id === id);
    if (!r) {
      this.toast('공유한 파일을 찾지 못했습니다.', 'warn');
      return false;
    }
    if (files > 1) this.oneOfMany(r.name);
    return this.openRecent(r);
  }

  /**
   * 556차: 함께 공유한 파일 여럿(서비스 워커가 모두 넣었다) — 함께 고른 것처럼(openFiles: 조립과 부품 파일이면 잇고 아니면 하나만). 넘기려고만 넣은 항목은 연 뒤 최근 문서에서
   * 빼고, 열지 못했으면 첫 파일만 남겨 다시 누를 수 있게
   */
  private async openShared(ids: string[]): Promise<boolean> {
    const turn = ++this.openSeq;
    const files = (await Promise.all(ids.map((id) => this.recent.read(id)))).flatMap((x) => (x.kind === 'ok' ? [x.file] : []));
    if (turn !== this.openSeq) return false;
    if (!files.length) {
      this.toast('공유한 파일을 찾지 못했습니다.', 'warn');
      return false;
    }
    const ok = await this.openFiles(files);
    if (!ok) await this.recent.touch(ids[0]!);
    await this.recent.dropPassed(ids, ok ? this.doc?.recentKey : undefined);
    await this.refreshRecent();
    return ok;
  }

  /** 예제 모형 열기 */
  openSample(): Promise<boolean> {
    // 294차: 예제를 여는 동안 또 누르면(머리 줄 「예제 열기」 — 시작 화면 것은 여는 중 덮개가 가린다; 반응이 없어 다시 누름) 앞 열기를 그대로 둔다 —
    // 전에는 앞 해석을 끊고(워커째) 처음부터 다시 읽었다. 그사이 다른 입구가 열기를 시작했으면(차례가 바뀜) 예제를 새로 연다
    if (this.loading && this.sampleTurn === this.openSeq) return Promise.resolve(false);
    // 255차: 입구의 차례 — 그 앞 기다림 중인 열기(파일 앞부분·최근 문서)를 버린다
    this.sampleTurn = ++this.openSeq;
    // 예제 모형 글쓴이(sample.ts·stepText.ts)는 누를 때 받는다 — 첫 화면 스크립트를 줄이려고(서비스 워커가 미리 담아 오프라인에서도 연다).
    // 224차: 받지 못하면(오프라인에서 새 판과 옛 캐시가 엇갈림 등) 까닭(브라우저 TypeError — 영어 글)은 콘솔에만, 열기 오류 알림은 알기 쉬운 글(ensureViewer 꼴 —
    // 전에는 영어 까닭 글이 알림·시작 화면 오류 줄에 그대로 들어갔다). 다시 열기는 시작 화면·메뉴의 「예제 열기」 그대로
    // 225차: 그 알림에 「다시 시도」(예제 열기를 처음부터 — 또 받지 못하면 「새로 고침」, load·dom.ts loadFailed). 까닭은 표지 오류의 cause로 넘겨 loadFailed가 콘솔에
    return this.load(
      SAMPLE_NAME,
      async () =>
        (
          await import('./sample').catch((e: unknown) => {
            throw new ChunkGone('예제 모형을 받지 못했습니다.', { cause: e });
          })
        ).sampleStepBytes().buffer as ArrayBuffer,
      'sample',
      undefined,
      null,
      () => this.openSample(),
    );
  }

  /**
   * 주소의 파일 열기(?open=·시작 화면 「주소로 열기」·자동화 API). 주소는 opencad-site-kit/open-url 규칙(resolveOpenUrl — 문서 기준 주소로 풂)으로 본다:
   * 받지 않는 주소(빈 값·http·https 밖·다른 사이트의 http·사용자 이름·암호가 든 주소)는 까닭 글 오류 알림. 다른 사이트 파일은 쿠키·보낸 쪽 주소 없이(openUrlInit) 받는다.
   * 다른 사이트 확인 창은 부르는 쪽(start — ?open=)이 먼저 띄운다 — 주소로 열기는 사용자가 직접 넣은 주소라 묻지 않는다. 받는 동안 진행률(크기를 모르면 받은 양)을 보인다.
   * 잘 열면 문서에 받은 주소(link — 「파일 링크 복사」)를 남긴다.
   * 225차: 뷰어 조각을 받지 못한 오류 알림의 「다시 시도」는 주소에서 다시 받기부터(load)
   */
  async openUrl(url: string): Promise<boolean> {
    const target = resolveOpenUrl(url, document.baseURI);
    if (!target.ok) {
      this.showError([OPEN_REFUSED[target.reason]]);
      return false;
    }
    ++this.openSeq;
    // 352차(①): 받기 전 이름은 준 주소의 끝(끝이 빈 주소면 model.stp — 전에는 호스트·폴더 이름) — 받은 뒤 서버 이름·넘겨진 끝 주소로(rename)
    const name = downloadName(null, target.url) || 'model.stp';
    const ok = await this.load(name, async (signal, progress, rename) => {
      // 302차: 받기가 끊기면(오프라인·도중 끊김·넘겨진 곳이 막음 — 브라우저 TypeError 「Failed to fetch」 등 영어 글이 알림에 그대로 들어갔다) 알기 쉬운 글로(까닭은 cause).
      // 다른 사이트에서 응답을 받기 전에 끊기면(CORS 막힘과 연결 끊김을 브라우저가 가르지 않는다) 그 사이트 이름 글과 「원래 주소 열기」(load — SiteFetchFailed).
      // 취소·다른 열기(신호 끊김 — AbortError)는 그대로 load가 조용히 거둔다
      let answered = false;
      const net = (e: unknown): never => {
        throw signal.aborted ? e : target.crossOrigin && !answered ? new SiteFetchFailed(target.host, new URL(url, document.baseURI).href, e) : new Error('주소에서 파일을 받지 못했습니다 — 인터넷 연결을 확인하십시오.', { cause: e });
      };
      const res = await fetch(target.url, { signal, ...openUrlInit(target) }).catch(net);
      answered = true;
      // 302차: 넘겨진(redirect) 끝 주소도 본다(openUrlFinalAllowed) — 같은 사이트에서 시작했으면 같은 사이트만(확인 창 없이 다른 사이트로 새지 않게),
      // 다른 사이트에서 시작했으면 https만(GitHub 릴리스 파일처럼 파일 서버로 넘기는 곳이 흔하다)
      if (!openUrlFinalAllowed(res.url, target, document.baseURI)) throw new Error(target.crossOrigin ? OPEN_REFUSED.insecure : OPEN_SAME_SITE);
      // 352차(④): 200 아닌 2xx(204·205 빈 몸·206 부분 몸)도 다 받은 파일이 아니다 — 있는 「HTTP n」 글로(전에는 빈 파일·잘린 파일로 해석했다)
      if (!res.ok || res.status > 203) throw new Error(`주소에서 파일을 받지 못했습니다(HTTP ${res.status}).`);
      rename(downloadName(res.headers.get('content-disposition'), res.url, target.url) || name);
      // 352차(③): 전송 압축(content-encoding)이면 content-length는 압축 크기 — 처음부터 크기 모름 꼴(전에는 몸의 몇 분의 1에서 받기 몫이 다 차고 모름 꼴로 되감겼다)
      const enc = res.headers.get('content-encoding');
      const total = enc && enc !== 'identity' ? 0 : Number(res.headers.get('content-length')) || 0;
      if (!res.body) return res.arrayBuffer().catch(net);
      const reader = res.body.getReader();
      const chunks: Uint8Array[] = [];
      let got = 0;
      let last = 0;
      for (;;) {
        const { done, value } = await reader.read().catch(net);
        if (done) break;
        chunks.push(value);
        got += value.length;
        const now = performance.now();
        if (now - last > 80) {
          last = now;
          // 전송 압축(content-encoding)이면 받은 양이 머리 크기를 넘을 수 있다 — 그때는 양만 보인다
          if (total > 0 && got <= total) progress(got / total, `받기 ${formatBytes(got)} / ${formatBytes(total)}`);
          else progress(0, `받기 ${formatBytes(got)}`);
        }
      }
      const out = new Uint8Array(got);
      let p = 0;
      for (const c of chunks) {
        out.set(c, p);
        p += c.length;
      }
      return out.buffer;
    }, 'url', undefined, null, () => this.openUrl(url));
    if (ok && this.doc) this.doc.link = target.url;
    // 493차: 받은 주소를 둔 뒤 주소 줄을 맞춘다(같은 링크면 그대로, 다른 주소면 앞 ?open을 뺌 — fitAddress)
    if (ok) this.fitAddress();
    return ok;
  }

  /**
   * 다른 사이트의 파일 열기 확인(?open= — 받기 전에): 사이트 이름과 주소 전체(고정폭, 길면 줄바꿈 — 512차부터 1,000자에서 자르지 않음: 10만 자도 7 ms)를 보이고 「열기」면 true,
   * 「취소」·Esc(dialog cancel)·닫기·바깥 누르기면 false(onClose 하나가 받는다 — 상자를 닫는 길이 모두 그리로 온다)
   */
  confirmSite(host: string, url: string): Promise<boolean> {
    return new Promise((resolve) => {
      let ok = false;
      const go = h('button', { type: 'button', class: 'btn primary' }, '열기');
      const stop = h('button', { type: 'button', class: 'btn' }, '취소');
      const box = openDialog(
        '다른 사이트의 파일 열기',
        [
          h('p', { class: 'dlg-text' }, `${isolateText(host)}에서 파일을 받아 이 브라우저에서 엽니다. 파일은 OpenCAD 서버를 거치지 않지만, 그 사이트에는 이 기기의 인터넷 주소(IP)가 전해집니다.`),
          h('code', { class: 'dlg-url', translate: 'no', dir: 'ltr' }, url),
          h('div', { class: 'dlg-actions' }, stop, go),
        ],
        { onClose: () => resolve(ok) },
      );
      // 두 번 누름의 둘째는 버린다(once — 닫힌 상자 밑 시작 화면 칸을 누르지 않게)
      go.addEventListener(
        'click',
        once(() => {
          ok = true;
          box.close();
        }),
      );
      stop.addEventListener('click', once(() => box.close()));
    });
  }

  /**
   * 시작 화면 「주소로 열기」 상자: 파일 주소(type=url — 붙여 넣기 안내 「GitHub 파일 주소도 됩니다」)를 받아 openUrl과 같은 흐름으로 연다.
   * 사용자가 직접 넣은 주소라 다른 사이트 확인 창은 띄우지 않는다. 받지 않는 주소는 상자 안에 까닭 글(?open=과 같은 글 — OPEN_REFUSED)을 보이고 칸으로 초점을 돌려준다
   */
  showOpenAddress(): void {
    // 안내·까닭 글 칸 id(313차 descIds 셈 — 상자를 열 때마다 새로)
    const hintId = `open-url-hint-${++this.descIds}`;
    const errorId = `open-url-error-${this.descIds}`;
    // 받는 값은 파일 주소(글자·기호 — 사용자 자신의 정보가 아님): 주소 자판(type·inputmode url), 앞선 값 목록·자동 대문자·자동 고침·맞춤법 끔(334차 칸 표 꼴)
    const input = h('input', { type: 'url', class: 'dlg-input', inputmode: 'url', autocomplete: 'off', spellcheck: 'false', autocapitalize: 'off', autocorrect: 'off', enterkeyhint: 'go', placeholder: 'https://', 'aria-describedby': hintId }) as HTMLInputElement;
    const say = h('p', { class: 'dlg-error', id: errorId, role: 'alert', 'data-i18n-ui': '', hidden: true });
    const form = h(
      'form',
      { class: 'dlg-form', novalidate: '' },
      h('label', { class: 'dlg-row dlg-field' }, h('span', { class: 'dlg-label' }, '파일 주소'), input),
      h('span', { class: 'dlg-hint', id: hintId }, 'GitHub 파일 주소도 됩니다.'),
      say,
      h('div', { class: 'dlg-actions' }, h('button', { type: 'submit', class: 'btn primary' }, '열기')),
    );
    const box = openDialog('주소로 열기', [form]);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const t = resolveOpenUrl(input.value, document.baseURI);
      if (!t.ok) {
        say.textContent = OPEN_REFUSED[t.reason];
        say.hidden = false;
        input.setAttribute('aria-invalid', 'true');
        input.setAttribute('aria-describedby', `${hintId} ${errorId}`);
        input.focus();
        return;
      }
      box.close();
      void this.openUrl(input.value);
    });
    input.focus();
  }

  /** 열고 있는 것을 멈춘다 */
  cancel(): void {
    if (!this.loading) return;
    this.loadSeq++;
    // 461차: 그 전에 시작해 아직 기다리는 여는 입구(최근 문서 읽기·공유 받기 목록·이름이 STEP이 아닌 파일 앞부분 — 255차 차례)도 버린다(말없이 — 알림은 아래 하나).
    // 전에는 덮개의 열기만 멈춰 그 사이 누른 최근 문서가 읽은 뒤 열렸다. 덮개가 없으면(위 줄) 「취소」 단추·Esc·뒤로 단추가 여기 오지 않아 입구 기다림은 그대로
    this.openSeq++;
    this.abort?.abort();
    this.abort = null;
    this.client.cancel();
    this.setLoading(null);
    // 271차: 곡면 품질 설정은 연 문서의 값으로(setDisplay — 기억도, 같은 값이라 다시 삼각화하지 않는다) — 다시 삼각화(곡면 품질 바꿈)를 그만두면 설정만 새 값으로 남아,
    // 같은 값을 다시 골라도 바뀜이 없어 다시 하지 못했다
    this.keepDocQuality();
    this.toast('열기를 취소했습니다.');
  }

  /** 271·286차: 곡면 품질 설정을 연 문서의 값으로(취소·실패 — 연 문서가 없으면 그대로) */
  private keepDocQuality(): void {
    const q = this.source?.quality;
    if (q && this.display.quality !== q) this.setDisplay({ quality: q });
  }

  private async load(
    name: string,
    /** 352차: rename — 받은 뒤 문서 이름을 바꿈(주소 열기 — 서버 이름·넘겨진 끝 주소) */
    read: (signal: AbortSignal, progress: (fraction: number, stage: string) => void, rename: (name: string) => void) => Promise<ArrayBuffer>,
    input: InputKind = 'local',
    attempt: OpenAttempt = beginOpen(input, name.split('.').pop() ?? 'other'),
    /** 같은 파일을 다시 삼각화하거나(곡면 품질) 부품 파일을 더할 때(557차) 앞 문서 — 보기·고르기·보이기를 이어 간다 */
    carry: StepDoc | null = null,
    /** 225차: 열 때 받는 조각(ChunkGone — 예제·3D 보기)을 받지 못한 오류 알림의 「다시 시도」 — 그 문서 열기를 처음부터(예제·주소·최근 문서). 없으면 지금처럼 */
    again?: () => unknown,
    /** 551차: 파일이 숨긴 형상(INVISIBILITY)도 그린다(showFileHidden) */
    hidden = false,
    /** 608차: 조립 자리를 해석기의 한도까지 놓는다(placeAll) */
    all = false,
  ): Promise<boolean> {
    let reading = true;
    // 178차: 다 열었는지(finally에서 곡면 품질을 견줄 때)
    let done = false;
    // 267차: 해석이 워커에 적분 거리·곡면 정의를 남겼는지(그 뒤 화면 쪽에서 실패하면 워커째 버린다)
    let left = false;
    // 464차: 해석을 마치고 화면에 올리는 단계인지 — 그 단계의 메모리 꼴 실패는 열기 단계 글(「…끝까지 읽지 못했습니다」 — 파일은 다 읽었다)이 아니라 단계를 가리지 않는 글(friendlyError)
    let shown = false;
    // 290차: 메뉴 안 초점은 연 곳으로(Esc와 같은 끝 — 메뉴를 연 채 끌어 놓은 파일이 열리면 초점이 메뉴와 함께 body로 날아갔다)
    leaveMenu();
    // 328차(WCAG 2.2.4 끼어듦): 덮개가 뜰 때 대화 상자가 열려 있었는지 — 새 문서를 보일 때(showDoc) 그때 열려 있던 상자만 닫는다(268차 — 앞 문서로 만든 칸).
    // 여는 동안 사용자가 연 상자(「표시 설정」 곡면 품질 바꾸기 — 177·286차)는 그대로(전에는 뒤에서 끝난 열기가 그 상자를 닫아 초점과 하던 자리를 잃었다)
    const dlg = dialogOpen();
    // 544차: 이 열기를 시작할 때 떠 있던 실패 알림 수(다 열면 닫는다 — 여는 동안 새로 뜬 것은 읽을 틈이 있게 그대로)
    const errs = this.errorCloses.length;
    const seq = ++this.loadSeq;
    this.abort?.abort();
    this.client.cancel();
    const ac = new AbortController();
    this.abort = ac;
    // 271차: 해석을 마치고 화면에 올리기 전에 그만두면(취소·다른 열기 — 둘 다 이 신호를 끊는다) 그 해석이 워커에 남긴 적분 거리·곡면 정의를 워커째 버린다(아래 267차 실패 길과 같게 —
    // 전에는 기다리는 해석이 없어 client.cancel이 돌아가 워커가 쥔 채 남았고, 남은 앞 문서가 두 점 측정을 켜면 그만둔 파일의 곡면 정의를 받을 수 있었다). 읽기·해석 중은 그대로
    ac.signal.addEventListener('abort', () => left && !done && this.client.dispose());
    const t0 = performance.now();
    // 511차(350차 남은 것 — NC와 같은 글): 주소 열기는 첫 응답 전에도 받는 중 — 얼마나 걸릴지 모르니 모름 꼴(전에는 「파일 읽는 중」 0%에 멈춰 있었다)
    this.setLoading(input === 'url' ? { name, fraction: 0, stage: stageLabel('받기'), unknown: true } : { name, fraction: 0, stage: '파일 읽는 중' });
    // 첫 문서면 3D 뷰어 코어를 읽기·해석과 함께 받기 시작한다(실패는 ensureViewer가 알린다).
    // 535차: 받으면 3D 보기도 그때 만든다 — 만들지 못하면(WebGL2 없음 등) 받기를 끊고 해석을 그만둬 그 까닭을 바로 알린다(전에는 큰 파일도 끝까지 읽고 해석한 뒤
    // 올리는 단계에서야 알렸다). 받지 못한 조각(ChunkGone)과 올리는 단계에 든 뒤의 실패는 전처럼 아래 ensureViewer가 알린다
    let noView: unknown = null;
    if (!this.viewer)
      void loadViewerCore().then(
        () =>
          this.ensureViewer().catch((e: unknown) => {
            if (seq !== this.loadSeq || shown || e instanceof ChunkGone) return;
            // 알림 글·기록은 올리는 단계의 실패와 같게(464차 글 · 'parse_error' — 전에 끝에서 알리던 그대로)
            noView = e;
            reading = false;
            shown = true;
            ac.abort();
            this.client.cancel();
          }),
        () => undefined,
      );
    // 350차(진행 표시 ①): 해석 진행이 놓일 자리 — 받기가 진행을 알렸으면 막대 앞 몫(READ_SHARE) 뒤
    let base = 0;
    try {
      const buf = await read(ac.signal, (fraction, stage) => {
        // 248차(WCAG 4.1.3): 주소 받기의 받은 양(「받기 …」)은 단계 글에 넣지 않는다 — 단계 칸은 알림 칸이라 받은 양이 바뀔 때마다(80 ms) 다시 알렸다
        const got = stage.startsWith('받기 ');
        // 350차(①·③): 받기는 막대 앞 몫에, 크기를 모르는 받기(0 — openUrl)는 모름 꼴
        base = READ_SHARE;
        if (seq === this.loadSeq) this.setLoading({ name, fraction: fraction * base, stage: stageLabel(got ? '받기' : stage), amount: got ? stage.slice(3) : undefined, unknown: !fraction });
      }, (n) => (name = n));
      // 535차: 읽는 동안 3D 보기를 만들지 못했으면 해석하지 않는다(끊지 못하는 읽기 — 고른 파일. 그사이 다른 열기를 시작했으면 catch가 말없이 끝낸다)
      if (noView) throw noView;
      // 공유용 HTML로 저장(saveShareHtml)이 품을 원본: 해석에 넘기면 바이트가 비워지므로(워커로 이전) 예제·주소로 받은 바이트는 그 전에 Blob으로 둔다.
      // 고른 파일(local)은 openFile이 그 File을 둔다(바이트를 두 벌 들지 않게). 다시 삼각화는 앞 문서의 것을 잇는다(carryDocState)
      const kept = input !== 'local' && buf.byteLength <= SHARE_LIMIT ? new Blob([buf]) : undefined;
      if (seq !== this.loadSeq) return false;
      reading = false;
      const size = buf.byteLength;
      // 177차: 해석에 쓰는 곡면 품질 — 다 열면 source에 남겨, 끝(finally — 178차)에서 그새 바뀐 설정과 견준다(retessellate)
      const quality = this.display.quality;
      const most = all ? undefined : placeLimit(this.coarse?.matches);
      const res = await this.client.parse(
        name,
        buf,
        (f, stage) => {
          if (seq === this.loadSeq) this.setLoading({ name, fraction: base + f * (1 - base), stage: stageLabel(stage) });
        },
        { ...QUALITY_OPTIONS[quality], hidden, placements: most },
      );
      if (seq !== this.loadSeq) return false;
      if (!sceneHasGeometry(res.scene)) {
        attempt.error('empty');
        throw Object.assign(new Error('그릴 형상(B-rep·삼각형)을 찾지 못했습니다.'), { detail: emptyReason(res.scene) });
      }
      // 555차: 함께 고른 파일을 묶은 것이면 묶음에 담지 않은 파일의 알림도
      res.scene.warnings?.unshift(...(readNotes.get(read) ?? []));
      left = !!(res.props || res.surfaces);
      shown = true;
      // 510차(Apple HIG Progress indicators — SKP 504차와 같게): 첫 문서가 3D 보기 코어를 아직 받는 중이면 얼마나 걸릴지 모르므로 모름 꼴.
      // 전에는 받는 동안 100%에 멈춰 있어 다 열렸는데 나오지 않는 것처럼 보였다
      this.setLoading({ name, fraction: 1, stage: '화면에 올리는 중', unknown: !this.viewer });
      await nextPaint();
      if (seq !== this.loadSeq) return false;
      await this.ensureViewer();
      if (seq !== this.loadSeq) return false;
      const doc = this.ent!.createDoc(name, size, res);
      if (!res.whole) doc.most = most;
      if (kept) doc.original = kept;
      if (res.surfaces) this.surfDocs.add(doc);
      // 557차: 부품 파일을 더한 문서는 그물 번호가 달라 앞 문서의 것을 새 번호로 바꿔 잇는다
      const more = !!carry && read !== this.source?.read;
      // 566차: 앞 문서의 견주기를 먼저 끈다 — 이어 갈 문서면 켜기 전 보기를 잇는다
      this.doc?.compare?.stop();
      this.doc?.order?.stop();
      this.showDoc(doc, more ? this.ent!.addedTo(carry, doc) : carry, dlg, more);
      this.source = { name, read, input, quality, hidden, all: !doc.most };
      // 493차: 주소 줄의 문서 인자를 새 문서에 맞춘다(주소로 연 문서는 받은 주소를 둔 뒤 openUrl이)
      if (input !== 'url') this.fitAddress();
      doc.openMs = performance.now() - t0;
      this.lastError = null;
      // 544차: 앞 파일의 실패 알림은 새 문서를 보이면 지난 일 — 전에는 9초(「원래 주소 열기」 등은 24시간)까지 새 문서 위에 남아 이 문서가 실패한 것처럼 보였다
      for (const close of this.errorCloses.splice(0, errs)) close();
      this.updateAll();
      // 다 열었음을 화면 읽기 프로그램에 알린다(53차 — 단계 알림 뒤 끝을 알리지 않았다. 문장 하나라 번역 사전의 "{0}을(를) 열었습니다."로 옮긴다)
      this.say(`${isolateText(name)}을(를) 열었습니다.`, !carry);
      this.startProps(doc);
      // 끊긴 파일·조립 자리 상한·그 밖의 경고 알림(뷰어 조각의 opennotice.ts — 58차에 앱 입구에서 옮김)
      const note = this.ent!.openNotice(res.scene.warnings ?? [], joinedParts(res.scene));
      // 559차: 다음 문서를 다 열면 닫는다 — 전에는 그 부품 파일을 더한 뒤에도 「…그리지 못했습니다」가 제 시간까지 남았다
      if (note) this.errorCloses.push(this.toast(note.text, note.kind ?? 'warn', note.ms, note.parts && { label: ADD_PARTS, run: () => this.pickParts() }));
      attempt.success();
      done = true;
      return true;
    } catch (e) {
      if (seq !== this.loadSeq) return false;
      // 535차: 3D 보기를 만들지 못해 끊은 열기(받기 끊음 · 해석 그만둠)는 그 까닭으로
      if (noView) e = noView;
      if (e instanceof ParseCancelled || (e instanceof DOMException && e.name === 'AbortError')) return false;
      // 286차(취소 — 271차와 같게): 다시 삼각화(곡면 품질 바꿈)나 여는 중 품질을 바꾼 열기가 실패하면 곡면 품질 설정도 남은 연 문서의 값으로 — 전에는 설정만 새 값으로 남아
      // (설정 상자·저장소) 연 문서와 어긋나고, 같은 값을 다시 골라도 바뀜이 없어 다시 하지 못했다(로컬 파일을 연 뒤 디스크에서 고치면 다시 읽기가 NotReadableError)
      this.keepDocQuality();
      attempt.error(reading ? (input === 'url' ? 'fetch_error' : 'read_error') : 'parse_error');
      // 267차: 해석 뒤 화면 쪽(문서 만들기·3D 보기)에서 실패하면(메모리 등) 그 해석이 워커에 남긴 적분 거리·곡면 정의를 워커째 버린다 —
      // 전에는 워커가 쥔 채 남아 메모리를 돌려받지 못했고, 앞 문서가 두 점 측정을 켜면 새 파일의 곡면 정의를 받았다(다음 열기는 새 워커)
      if (left) this.client.dispose();
      // 조각마다 따로 번역되게(파일 이름은 그대로) 문장 단위로 나눠 보인다
      const detail = (e as { detail?: string } | null)?.detail;
      const parts = [`${isolateText(name)}: 파일을 열지 못했습니다.`, friendlyError(errorText(e), shown), ...(detail ? [detail] : [])];
      // 225차(WCAG 3.3.1): 조각을 받지 못했고 다시 열 길이 있으면 오류 알림에 「다시 시도」(그 문서 열기를 처음부터 — 또 받지 못하면 「새로 고침」, dom.ts loadFailed)
      // 301차: 다시 열 길이 없는 파일(고르기·끌어 놓기·연결 프로그램)도 받지 못한 조각이면 「새로 고침」(새 판 배포 뒤 옛 조각은 다시 열어도 또 404 — loadFailed)
      // 310차: 연결이 끊긴 때는 새로 고침 대신(loadFailed) 「연결되면 다시」 조각(n)을 뒤에 — 조각마다 번역
      if (e instanceof ChunkGone) loadFailed(e, parts.join(' '), again, (_, a, n) => this.showError(n ? [...parts, n] : parts, a));
      // IFC(건축 BIM) 파일이면 같은 사이트의 OpenCAD IFC 뷰어를 새 탭으로 여는 단추(파일은 넘기지 않는다 — 그 앱에서 다시 고른다). 까닭 조각(parts[1] — friendlyError는
      // IFC 안내를 그대로 둔다)으로 가린다(오류 값을 다시 글로 풀면 내부 꼴 값이 콘솔에 두 번). 언어 쪽은 화면 언어(screenLanguage — 번역층이 고른 언어)
      else if (parts[1] === IFC_MESSAGE) this.showError(parts, { label: 'IFC 뷰어 열기', run: () => window.open(ifcViewerUrl(screenLanguage()), '_blank', 'noopener') }, SOLE_ACTION_MS);
      // 다른 사이트에서 받지 못함(CORS 막힘·연결 끊김): 그 사이트의 원래 주소(사용자가 받은 링크의 파일 주소 — GitHub 파일 쪽이면 그 쪽)를 새 창으로 — 거기서 내려받아 직접 연다
      // 504차: 두 단추는 같은 일을 할 다른 길이 없어 알림을 24시간 남긴다(SOLE_ACTION_MS — WCAG 2.2.1 20 Hour Exception)
      else if (e instanceof SiteFetchFailed) this.showError(parts, { label: '원래 주소 열기', run: () => window.open(e.page, '_blank', 'noopener') }, SOLE_ACTION_MS);
      // 556차: 부품이 모두 다른 파일에 있는 조립 — 이 파일에 그 부품 파일들을 더해 연다
      else if (detail?.startsWith(OUTSIDE)) this.showError(parts, { label: ADD_PARTS, run: () => this.pickParts({ name, read }) }, SOLE_ACTION_MS);
      else this.showError(parts);
      return false;
    } finally {
      if (seq === this.loadSeq) {
        this.abort = null;
        this.setLoading(null);
        // 178차: 다 열었으면(여는 길 다섯·다시 삼각화가 모두 여기를 지난다) 여는 동안 바꾼 곡면 품질을 retessellate가 견줘 다르면 지금 값으로 한 번 더 —
        // 끝날 때마다 지금 값 하나와 견주므로 여러 번 바꿔도 한 번. 취소·다른 파일 열기는 차례가 바뀌어, 실패는 done이 아니라 하지 않는다
        if (done) void this.retessellate();
      }
    }
  }

  /**
   * 문서를 다 보인 뒤(그린 다음 틈, 큰 장면은 GPU에 나눠 올리기를 마친 뒤) 워커에 닫힌 입체의 질량 속성 적분을 맡긴다.
   * 그동안 물리 속성 표는 "계산 중"이고, 끝낸 입체의 값이 오는 대로(4번/초까지) 속성 탭을 고친다.
   * 다른 파일을 열면 워커가 그만둔다(client.ts — 'stopped')
   */
  private startProps(doc: StepDoc): void {
    if (doc.props.state !== 'running') return;
    let last = 0;
    const go = () => {
      if (this.doc !== doc || doc.props.state !== 'running') return;
      if (this.upload !== null) {
        // 283차: 올리기는 그림(rAF)이 돌아야 끝난다(코어 나눠 올리기·whenMerged) — 다음 그림 뒤에 다시 본다(숨은 탭에서 그림이 멈춘 동안 시계로 헛돌지 않게)
        requestAnimationFrame(() => setTimeout(go, 100));
        return;
      }
      // 267차: broken — 워커가 멈춰(메모리 등) 그만뒀다(속성 탭 안내가 「다른 파일을 여느라」가 아니게)
      const ok = this.client.integrateProps((u, broken) => {
        applyDocProps(doc, u, broken);
        if (this.doc !== doc) return;
        const now = performance.now();
        if (u !== 'stopped' && !u.finished && now - last < 250) return;
        last = now;
        this.panel.onProps();
      });
      if (!ok) {
        applyDocProps(doc, 'stopped');
        this.panel.onProps();
      }
    };
    requestAnimationFrame(() => setTimeout(go, 0));
  }

  /** 문서를 뷰어에 올린다(뷰어는 load가 ensureViewer로 먼저 만든다). dlg: 덮개가 뜰 때 대화 상자가 열려 있었는지(328차 — 그때 연 상자만 닫는다) */
  private showDoc(doc: StepDoc, carry: StepDoc | null = null, dlg = true, more = false): void {
    const v = this.viewer;
    if (!v) throw new Error('3D 보기를 만들지 못했습니다.');
    // 앞 문서의 투영도와 간섭 검사는 결과를 쓸 곳이 없다 — 워커를 멈춘다(돌던 채로 CPU를 쓰지 않게)
    this.stopDrawing?.();
    this.checkWorker?.terminate();
    this.checkWorker = null;
    // 부품을 끄는 중이면 앞 문서에서 취소한다(장면을 바꾸기 전에 — 앞 자리로)
    this.tweakTool?.cancel();
    // 아주 큰 장면은 GPU 올리기를 프레임마다 나눠(코어 incremental) 화면이 멈추지 않게 한다. 몫은 그물 수에 맞춘다(뷰어 조각의 upload.ts — 프레임마다
    // 올린 그물을 다시 그리므로 고정 8 ms면 그물 수의 제곱으로 늘었다. 뷰어를 만들며 조각을 받았다)
    // 59차: 앞 두 걸음은 8 ms로 올려 첫 그림을 57차만큼 빨리 보이고 그다음부터 그물 수에 맞춘 몫(stepBudgetMs).
    // 61차: 걸음마다 몫·다시 그리기 간격을 코어 0.51.0 공개 선택(incremental.budgetMs 함수·redrawMs — upload.ts uploadOptions)으로 준다
    const { triangles: tris, budgetMs } = this.ent!.sceneUpload(doc.scene.meshes);
    this.upload = null;
    // 61차: 코어가 깨진 입력(해석기가 거르지 못한 NaN·한도 밖 좌표, 없는 정점 색인 등)을 빼거나 고쳐 그리면(코어 0.50.0 — setScene 안에서 알린다)
    // 그 알림을 이 문서의 경고 목록 끝에 더한다(정보 탭·연 뒤 알림의 경고 수)
    const offIssues = v.onSceneIssues((list) => {
      const lines = this.ent!.sceneIssueLines(list);
      if (lines.length) doc.scene.warnings = [...(doc.scene.warnings ?? []), ...lines];
    });
    const onProgress = (done: number, total: number) => {
      // 350차(진행 표시 ③): 묶어 그리기 조각을 기다리는 한 걸음(holdUpload 0/1 — 조각 받기·굽기 1~4초)은 길이를 모른다 — 「0%」 대신 백분율 없이(NaN — updateStatus)
      this.upload = done < total ? (total > 1 ? done / total : NaN) : null;
      this.updateStatus();
    };
    v.setScene(doc.scene, { keepView: !!carry, ...(budgetMs ? { incremental: this.ent!.uploadOptions(), onProgress } : {}) });
    // 69차: 한 번에 올리는 장면을 코어(0.56.0)가 묶어 그리기 조각이 올 때까지 미루면 그동안 상태 표시줄에 "화면에 올리는 중"(뷰어 조각 upload.ts)
    if (!budgetMs) this.ent!.holdUpload(v, onProgress);
    offIssues();
    if (carry) carryDocState(carry, doc);
    // 코어는 새 장면에서 묶음 겉모습을 모두 푼다 — 문서의 겉모습을 다시 건다(아래 this.doc = doc 뒤)
    this.lookSync?.clear();
    if (!carry) {
      this.explodeOpen = false;
      this.multiPick = false;
    }
    this.paint();
    // 개체 측정 덧그림은 장면을 바꿔도 남으므로 지운다(새 문서는 개체가 비어 있다)
    v.setAnnotations(null);
    this.aim?.cancel();
    if (v.measureMode) v.clearMeasure();
    // 260차: 개체 측정 최소 거리(앞 문서의 측정 짝 d.ent·누른 면의 경계 배열과 그 답을 쥔다)를 멈추고 놓는다 — 새 문서는 새 짝(EntClosest.cancel 「문서 바꾸기」)
    this.entClosest?.cancel();
    this.entClosest = null;
    this.doc = doc;
    this.tangents?.reset();
    this.fmt = this.makeFmt();
    this.syncMeasureSnap();
    // 559차: 부품 파일을 더했으면 처음 맞춘 홈 뷰도 더한 부품까지
    if (more) this.ent!.growHome(v, doc);
    // 파일이 숨긴 레이어 등 처음 보이기
    this.applyVisibility();
    this.applyLooks();
    this.syncExplode();
    // 새 장면은 단면이 꺼진 채로 온다(코어 setScene → onSectionChange가 막대를 맞춘다). 문서가 바뀐 것만 다시 그린다
    this.syncSection(v.section);
    this.syncIsolate();
    this.ent!.placedBar(this.isoBar, doc, () => this.placeAll(), () => this.viewer?.canvas.focus({ preventScroll: true }));
    this.panel.show(doc);
    this.panel.setOpen(this.panelOpen);
    document.title = `${isolateText(doc.name)} - OpenCAD STEP 뷰어`;
    // 문서가 있을 때만 쓰는 작은 조각(내보내기·보기 링크 고른 것)을 미리 받아 둔다 — 눌렀을 때 기다리지 않게(공유 시트·클립보드)
    void Promise.all([import('./export'), import('./selink'), this.loadExplode()]).catch(() => {});
    if (carry) {
      // 다시 삼각화: 카메라·단면은 그대로(keepView), 고른 것·격리를 다시 그린다
      this.paint({ ids: selectionItemIds(doc) });
      // 551차: 숨긴 형상도 보이기 · 다시 숨기기도 이 길이다
      if (more) {
        if (dlg) closeDialog();
      } else if (carry.most !== doc.most) {
        // 608차: 해석기의 한도로도 모자라면 띠가 말한다
        if (!this.ent!.partialNote(doc)) this.toast('남은 조립 자리도 놓았습니다.');
      } else if (carry.hiddenShown !== doc.hiddenShown) this.toast(doc.hiddenShown ? this.ent!.FILE_SHOWN_NOTE : this.ent!.FILE_HIDDEN_NOTE);
      else this.toast(`곡면 품질을 바꿔 다시 삼각화했습니다(삼각형 ${fmtCount(Math.round(tris))}개).`);
      return;
    }
    // 268차: 앞 문서로 연 대화 상자는 닫는다(load의 closeMenu와 같은 꼴 — 연 채 놓은 파일이 뒤에서 열려 「표시 설정」이 앞 문서 단위로 만든 「파일 단위」 칸·안내로 남았다).
    // 다시 삼각화(위 carry)는 그 상자의 곡면 품질에서 시작하니 닫지 않는다. 328차: 덮개가 뜬 뒤(여는 동안) 사용자가 연 상자도 닫지 않는다(load — dlg)
    if (dlg) closeDialog();
    // 좁은 화면에서 시트가 보기 높이를 바꾸므로 크기가 정해진 뒤 다시 맞춘다
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        this.viewer?.fit(false);
        // 처음 맞춘 보기가 홈 뷰
        if (this.doc === doc && this.viewer) doc.home = this.viewer.getCamera();
        // 주소의 보기 링크(카메라·단면·고른 것·분해)
        const link = this.pendingView;
        if (link && this.doc === doc) {
          this.pendingView = null;
          // 225차(WCAG 3.3.1·4.1.3): 다 건 뒤에만 안내한다 — 고른 것(보기 링크 조각)·분해(분해 조각)를 받지 못했으면 받지 못함 알림과 「다시 시도」가 대신
          // (전에는 걸기 시작하자마자 「적용했습니다」가 떠 뒤따른 받지 못함 알림과 어긋났다)
          // 445차: 고른 것이 이 문서에서 풀리지 않은 링크(다른 파일의 링크 등)는 고른 것을 뺀 안내
          // 462차: 안내 줄은 applyAddressView 한 곳(열린 문서에서 해시만 바뀐 링크도 같은 안내 — hashchange)
          this.applyAddressView(link);
        }
      }),
    );
  }

  /**
   * 뷰어를 만든다(첫 문서 — 코어 입구를 받을 때까지 기다린다). 이미 있으면 그대로.
   * 뷰어는 this.viewer로 쓴다(약속의 값으로 돌려주지 않는다 — 시험의 가짜 뷰어처럼 then이 있는 것도 그대로 두게)
   */
  private async ensureViewer(): Promise<void> {
    if (this.viewer) return;
    let core: Awaited<ReturnType<typeof loadViewerCore>>;
    try {
      core = await loadViewerCore();
    } catch (e) {
      // 나눠 받는 코어 조각을 받지 못했다(오프라인에서 새 판 등) — 다음 열기에서 다시 받는다(core.ts).
      // 225차: 표지 오류(ChunkGone)라 다시 열 길(예제·주소·최근 문서)이 있으면 열기 오류 알림에 「다시 시도」(load)
      throw new ChunkGone('3D 보기를 받지 못했습니다. 인터넷 연결을 확인한 뒤 다시 여십시오.', { cause: e });
    }
    if (this.viewer) return;
    // 개체 측정 계산은 같은 조각에 들어 있다(첫 화면 JS 밖 — 뷰어의 누르기로만 쓴다). 끌어온 점 나란함·수직의 기준 선분 거르기도
    this.ent = core;
    this.trackDirEdgeOf = core.straightEdgeFilter;
    this.guideLabelOf = core.guideSnapLabel;
    // 제품 나무·부품별 보이기 표의 가상 목록(나무 조각 treeview.ts)도 같은 조각에 들어 있다 — 패널은 문서를 보일 때(이 뒤) 그린다
    this.panel.kit = core;
    // 속성 탭의 물리 속성 계산도(53차 — physics.ts를 첫 화면 JS에서 이 조각으로 옮겼다)
    this.panel.phys = core;
    // ── 단면 막대(단면을 켜면 3D 보기 왼쪽 위에): 축 · 위치 슬라이더 · 위치 숫자 · 뒤집기 · 끄기, 3D 보기 위 끌기 손잡이 ──
    // 226차: 이 조각(sectionbar.ts — 첫 화면 JS에서 옮김)에서 만들어 3D 보기의 전과 같은 자리에 끼운다 — 손잡이는 조준 층 뒤, 막대는 끌어 놓기 안내 뒤
    // (휴대폰 흐름 쌓기는 막대가 위 띠 묶음 앞이어야 하고, 같은 z의 그리는 차례도 그대로 — a11ymedia 시험). 막대·손잡이를 읽는 길(syncSection·onCameraChange)은
    // 모두 뷰어 뒤라 받기 전에 부르지 않는다. 뷰어 만들기가 실패해 다시 오면 만든 것을 그대로 쓴다(두 번 끼우지 않는다)
    if (!this.sectionBar) {
      const bar = (this.sectionBar = new core.SectionBar(this));
      this.aimLayer.after(bar.handle);
      this.dropEl.after(bar.el);
      this.faceBar = new core.FaceBar(this);
      this.measureClose.before(...this.faceBar.els);
    }
    // 뷰 큐브 면 글을 화면 언어로(61차 — 첫 화면의 번역층 i18n.ts에서 옮김: 코어 viewcube 모듈은 이 조각에만)
    this.cube ??= { faces: core.CUBE_FACES, ko: core.CUBE_FACES.map((f) => f.label) };
    this.relabelCube();
    // 움직임 줄이기(55차 — WCAG 2.3.3)를 켠 사용자에게는 카메라를 날리지 않고 바로 옮긴다. 61차: 코어 0.48.0 animate 'auto'가 선호를 듣고
    // 연 뒤 설정을 바꿔도 따른다 — 표준 뷰·전체 보기·뷰 큐브와 앱이 옮기는 홈 뷰·면 정면·저장된 보기(flyTo) 모두
    const v = new core.Viewer3d(this.hostEl, { theme: this.theme, viewCubeSize: this.cubeSize(), animate: 'auto' });
    // 누르기 알림은 반투명 보기(부품 불투명도를 낮췄거나 나머지 흐리게)인 동안 반투명 그물 너머 불투명 면을 고른다(코어 0.23.0 — 겉모습이 바뀔 때 선택만 다시 단다)
    // 558차: 맥 Ctrl+누르기로 작업 메뉴를 연 누름 — 떼면서 온 고르기가 방금 고른 것을 다시 빼지 않게
    let ctrlMenu = NaN;
    this.pickCb = (p, e) => {
      if (e.ctrlKey && ctrlMenu === downAt) return;
      // 62차: 가상 커서 Enter(pointerType 'keyboard')로 고른 것은 초점을 3D 보기에 둔다(패널로 옮기지 않는다 — 이어서 화살표·Tab)
      if (e.pointerType === 'keyboard') queueMicrotask(() => document.activeElement !== v.canvas && v.canvas.focus({ preventScroll: true }));
      // 566차: 앞 판과 견주는 중 색이 든 부품 · 겹쳐 그린 앞 판이면 그 차이로
      if (this.doc?.compare?.hit(p, e.clicks, !(e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || this.multiPick))) return;
      // 개체 측정: 고르기 대신 누른 면·모서리·꼭짓점을 모은다
      if (this.entMeasuring) {
        this.onEntityPick(p, e.pointerType);
        return;
      }
      // Ctrl·⌘·Shift + 누르기, 여러 개 고르기 모드의 누르기: 누른 부품(몸체 단위면 몸체)을 더하거나 뺀다 — 면 고르기 밖에서.
      // 여러 개 고르기 모드에서 빈 곳을 누르면 고른 것을 그대로 둔다(손가락이 빗나가 모은 것을 잃지 않게 — 풀기는 작업 메뉴·Esc)
      const additive = e.ctrlKey || e.metaKey || e.shiftKey || this.multiPick;
      if (additive && !this.faceMode && !e.altKey && !v.measureMode && (p || this.multiPick)) {
        if (p && e.clicks <= 1 && this.doc) this.toggleInSelection(unitItemIds(this.doc.products, p.id, this.pickUnit), this.bodyPick ? p.id : undefined);
        return;
      }
      // 558차: 면 고르기에서도 — 누른 면을 더하거나 뺀다(두 번 누르기의 둘째는 되돌리지 않게 버린다)
      if (this.faceMode && (additive || this.faceBar!.adding)) {
        if (e.clicks <= 1) this.onPick(p, true, true);
        return;
      }
      // 가상 커서 Tab으로 겹친 것을 돌려 고른 둘째 이후 후보(코어 0.47.0 e.cycle — 앞 면 뒤의 면·모서리)는 B-rep 면·모서리 선택으로(면 표로 그 면 통째)
      this.onPick(p, this.faceMode || e.altKey || !!e.cycle);
      // 두 번 누르기: 나무에서처럼 그 부품으로 맞춰 본다
      if (p && e.clicks === 2 && !v.measureMode) this.fitSelection();
    };
    this.pickThrough = translucentView(this.doc);
    v.onPick(this.pickCb, { throughTranslucent: this.pickThrough });
    // 키보드로 3D 붙잡기·고르기(62차 — keysnap.ts): 화살표 가상 커서·Tab 후보·Enter 찍기, 알림은 화면 밖 알림 영역에(화면 언어 틀)
    this.keySnap = core.installKeySnap(v, {
      tr: translateUi,
      pickThrough: () => this.pickThrough,
      announced: (a) => {
        if (a.reason === 'commit' && v.measureMode) this.refreshBar();
        this.scheduleHoverSnap();
      },
      // 64차: 커서를 켠 동안 Shift+F10·메뉴 키는 커서 자리 작업 메뉴(겹친 것 고르기…)
      menuAt: (x, y) => this.contextMenuAt(x, y, 'keyboard'),
      // 65차: Tab 후보를 겹친 것 목록과 같은 묶음(B-rep 면·모서리, 여러 개 고르기면 고르기 단위 — 코어 0.53.0 group)으로.
      // 66차: 그물 면 후보는 그 B-rep 면을 3D에 표식(코어 0.54.0 facePreview·faceRanges) — 모두 keysnap.ts가 이 고르기 상태로 만든다
      pick: this,
    });
    v.onMeasure((m) => this.onMeasure(m));
    // 3D 보기 위 측정 글도 표시 단위·소수 자리·화면 언어로(캔버스 글이라 이름표는 직접 번역)
    v.setMeasureFormat((m) => core.measureLabelLines(m, this.fmt, translateUi));
    // 단면 막대·도구 막대는 코어 알림으로만 맞춘다(막대·메뉴 조작, 손잡이 끌기, 새 장면에서 꺼짐, 범위 바뀜)
    v.onSectionChange((st) => this.syncSection(st));
    // 카메라가 바뀌면 단면 손잡이 자리를 다시 잡는다
    v.onCameraChange(() => {
      this.sectionBar?.place();
      if (this.doc) this.ent?.holesFollow(this.doc, () => this.drawMarks());
    });
    // 그래픽 문맥을 잃으면(GPU 다시 시작·오래 숨긴 탭) 되찾을 때까지 안내하고(알림 칸 한도에 밀리지 않게 — 144차), 되찾으면 거둔다(코어 0.25.0 — gpucontext.ts)
    core.watchGraphicsContext(v, (msg, kind, ms, keep) => this.toast(msg, kind, ms, undefined, keep));
    // 키보드 길잡이(53차 — keynav.ts): 패널 탭·라디오 묶음·도구 막대 화살표, 띠·막대·패널을 닫을 때 초점 돌려주기
    core.installKeyNav(this.root);
    // 측정·면 고르기 중 길게 눌러 정밀 조준(떼면 코어가 십자선 자리를 누른 것으로 처리한다)
    // 측정·면 고르기가 아니면 길게 눌러 작업 메뉴(오른쪽 누르기와 같다) — 분해 중 부품이면 잡아서 끌고, 그대로 떼면 작업 메뉴
    this.aim = new core.TouchAim(v.canvas, {
      enabled: () => !!this.doc && (v.measureMode || this.entMeasuring || this.faceMode),
      layer: this.aimLayer,
      onHold: (x, y, id) => !!this.tweakTool?.grab(x, y, id) || this.contextMenuAt(x, y),
      // 조준 중 코어 거리 글상자가 십자선·손가락을 비켜 그린다(코어 0.13.0), 마치면 끈다 — 접선 조각을 받은 뒤에는 화면 요소 자리와 합쳐
      labelAvoid: (a) => (this.labelAvoid ? this.labelAvoid.aim(a) : v.setMeasureLabelAvoid(a)),
    });
    // 오른쪽 누르기(끌어 이동하지 않았을 때)로 작업 메뉴. 코어는 캔버스의 기본 메뉴만 막는다.
    // 264차: 오른쪽이 아닌 누름은 옛 오른쪽 누름(창 밖에서 떼어 contextmenu가 오지 않은 것)을 비운다 — 아래 글쇠 판정이 그 누름을 걸린 것으로 보지 않게
    let rightDown: { x: number; y: number } | null = null;
    let downAt = -1e9;
    this.hostEl.addEventListener('pointerdown', (e) => {
      downAt = e.timeStamp;
      rightDown = e.button === 2 ? { x: e.clientX, y: e.clientY } : null;
    });
    this.hostEl.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      // 494차: 오른쪽 누름 없이 와도 가리키는 장치(마우스·펜)의 것이면 누른 자리(맥 Ctrl+누르기·Windows 펜 누르고 있기 — e.x·y = clientX·Y) — Pointer Events 4
      // §3.3.12: contextmenu는 PointerEvent, pointerType은 그 누름의 것·글쇠면 ''(손가락은 아래에서 돌아감). Firefox·Safari는 MouseEvent(pointerType 없음 — MDN)라 아래 옛 길
      const pt = (e as PointerEvent).pointerType;
      const d = rightDown ?? (pt ? e : null);
      ctrlMenu = d === e && e.ctrlKey ? downAt : NaN;
      rightDown = null;
      // 터치 길게 누르기의 contextmenu는 TouchAim이 이미 다뤘다
      if (pt === 'touch') return;
      // 누르기 없이 온 것(3D 보기에 초점이 있을 때 메뉴 글쇠·Shift+F10 — 53차, 전에는 버렸다): 고른 것(없으면 빈 자리)의 작업 메뉴를 3D 보기 가운데에.
      // 그 자리를 고르지는 않는다. 가상 커서를 켠 동안은 그 키를 keysnap.ts가 먼저 받아 커서 자리 메뉴를 연다(64차 — 메뉴로 초점이 옮겨 여기는 건너뛴다).
      // 264차: 오른쪽 누름이 걸려 있으면 누른 지 1초가 지났어도 그 누름의 것 — Windows는 contextmenu가 단추를 뗄 때 와서, 1초 넘게 오른쪽으로 끌어 옮기거나(코어 이동)
      // 누른 채 탭을 숨겼다 돌아와 떼면 글쇠로 읽어 3D 보기 가운데 작업 메뉴가 떴다(끌었으면 열지 않음·안 끌었으면 누른 자리 — 아래)
      if (!d && e.timeStamp - downAt > 1000 && document.activeElement === v.canvas) {
        if (this.doc && !this.loading && !v.measureMode && !this.entMeasuring) {
          const r = v.canvas.getBoundingClientRect();
          this.openContextMenu(r.left + r.width / 2, r.top + r.height / 2);
        }
        return;
      }
      if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 5) return;
      this.contextMenuAt(e.clientX, e.clientY);
    });
    // 첫 측정 점은 코어 알림이 없어(결과가 생길 때만) 떼기 뒤에 띠를 맞춘다(코어 듣기 다음, 버블 단계).
    // 손가락으로 편 뷰 큐브 자리는 거리 글상자 비키기가 코어 알림으로 맞춘다(65차 — labelavoid.ts, 코어 0.53.0 onViewCubeExpandedChange)
    this.hostEl.addEventListener('pointerup', () => v.measureMode && this.refreshBar());
    // 커서 아래 붙잡을 점의 종류(교차점·수직 발·X축 방향 등): 코어가 미리 보기 값이 바뀐 그림 뒤 한 번 알린다(코어 0.103.0 onMeasureHoverChange — 108차).
    // 포인터 이동·떠남(정밀 조준의 십자선 미리 보기도 캔버스에 pointermove를 보낸다)·가상 커서 키와, 코어가 포인터 밖에서 다시 구하거나 버린 것
    // (보이기·묶음 보이기·겉모습·단면·새 장면·붙잡기 선택·곡면 정의 뒤) 모두 — 106차 sceneSnap 여섯 곳과 포인터 이동·떠남 뒤 다음 프레임 읽기를 이것으로 걷었다.
    // 값이 같으면 오지 않는다(읽어도 같은 이름). 측정이 꺼져 있으면 바로 돌아간다(끌 때는 toggleMeasure가 읽는다)
    v.onMeasureHoverChange(() => v.measureMode && this.showHoverSnap());
    // Shift를 뗀 채 움직이면 Shift로 건 곡선 접선 잠금도 푼다(코어가 제 Shift 잠금을 푸는 것과 같다)
    // 218차: 마우스가 3D 보기에 들고 나거나 캔버스 초점이 바뀌면 캔버스가 받는 화살표의 임자가 바뀐다(cursorArrows) — 잠금 안내도
    this.hostEl.addEventListener('pointermove', (e) => {
      if (!e.shiftKey) this.tangentShift(false);
      const was = this.pointerIn;
      this.pointerIn = e.pointerType !== 'touch';
      if (was !== this.pointerIn) this.refreshLock();
    });
    this.hostEl.addEventListener('pointerleave', () => {
      this.pointerIn = false;
      this.refreshLock();
    });
    for (const t of ['focus', 'blur']) v.canvas.addEventListener(t, () => this.refreshLock());
    this.viewer = v;
    // 분해 조각을 먼저 받았으면 끌기 손짓도 단다(코어 포인터 맡기 훅 — 길게 눌러 잡은 손가락은 정밀 조준 뒤 같은 캡처 단계에서 듣는다)
    this.tweakTool?.attach(v);
    // 곡선 모서리 끝의 접선 잠금과 곡선 위로 다듬기는 측정에서만 쓰므로 뷰어를 만들 때 나눠 받는다
    // (받지 못하면 다음 뷰어에서 다시 — 그동안 코어 판정과 꺾은선 위 점만). 받으면 붙잡기 선택을 다시 준다(refine·곡선 가운데 점).
    // 122차: 접선 잠금은 3D 보기 캔버스의 포인터 자리를 들어 같은 누름의 Shift+Tab 되돌리기를 둔다
    void loadCurveTangents().then(
      (m) => {
        this.tangents ??= new m.TangentLock(() => (this.doc ? { meshes: sceneNow(this.doc).meshes, ex: this.doc.edges } : null), v.canvas);
        // 거리 글상자가 측정 띠·위 띠·단면 막대·뷰 큐브를 비켜 그리게(휴대폰에서 띠·큐브 밑으로 들어가던 것)
        this.labelAvoid ??= new m.LabelAvoid(v, this.viewEl);
        this.exactOf ??= m;
        if (this.curveSnapOf) return;
        this.curveSnapOf = m.curveSnap;
        this.syncMeasureSnap();
      },
      () => undefined,
    );
  }

  /** 뷰 큐브 면 글을 지금 화면 언어로(뷰어 조각을 받기 전에는 할 일 없음 — 61차, 60차까지 i18n.ts canvasLabels) */
  private relabelCube(): void {
    const c = this.cube;
    if (c) c.faces.forEach((f, i) => (f.label = translateUi(c.ko[i]!)));
  }

  /** 뷰 큐브 크기: 휴대폰(좁은 화면·낮은 가로 화면)에서는 작게 */
  private cubeSize(): number {
    return this.phone?.matches ? NARROW_CUBE : WIDE_CUBE;
  }

  // ───────────────────────── 고르기 ─────────────────────────

  /** add(558차): 누른 면을 고른 면들에 더하거나 뺀다(여러 면 고르기 — facepick.ts) */
  onPick(p: Pick3d | null, wantFace = this.faceMode, add = wantFace && !!this.faceBar?.adding): void {
    const d = this.doc;
    if (!d) return;
    if (this.viewer?.measureMode) return;
    if (add) return this.faceBar!.press(p);
    resetSelection(d);
    d.pick = p && (this.lookSync?.atRest(p) ?? p);
    if (p) {
      const isPmi = d.vis.pmiIds.has(p.id);
      // 몸체 단위: 나무 마디(부품 통째) 대신 누른 형상 항목 하나 — 나무에서는 그 부품을 펼쳐 몸체 줄을 고름으로(부품 줄은 일부 고름) 표시한다
      const body = this.bodyPick && !wantFace;
      const s = isPmi ? null : selectFromPick(d.products, d.expanded, p.id, body);
      d.selKey = body ? null : (s?.key ?? null);
      if (s) d.expanded = s.expanded;
      // 이름 거르기 중이면 고른 마디가 보이지 않을 때 거르기를 푼다
      if (s && d.treeFilter.trim() && !filterRows(d.products, d.treeFilter, d.expanded, Infinity).rows.some((r) => r.key === s.key)) d.treeFilter = '';
      if (s && d.panelTab !== 'tree' && d.panelTab !== 'layers' && d.panelTab !== 'props' && this.panel.open) this.panel.setTab('tree');
      // 잘린 면(단면 채움)을 누르면 면 고르기 대신 부품만(아래 띠에 "단면" 표시)
      if (p.kind === 'mesh' && wantFace && !p.section) d.face = this.findFace(d, p);
      if (d.face) d.faceSel = [{ face: d.face, pick: p }];
      // 윤곽선(모서리)을 눌렀으면(면 고르기 중에만 코어가 고른다) 그 B-rep 모서리
      if (p.kind === 'edge' && wantFace) d.edge = this.findEdge(d, p);
      this.ent!.logPick(d);
    }
    // 면·모서리를 골랐으면 그것만(나무에서는 부품이 골라져 있다), 부품 단위는 숨기기·격리·맞춰 보기가 쓰는 것(그 마디 아래 몸체 모두 — 몸체가 여럿인 부품도 통째로)
    this.paint(d.face || d.edge ? { face: d.face, edge: d.edge } : { ids: p ? (d.selKey && !wantFace ? selectionItemIds(d) : [p.id]) : null });
    this.selectionChanged(true);
  }

  /**
   * 고른 것의 3D 강조를 그리고 기억한다(65차 — 뷰어 조각 hipaint.ts paintHi: 항목 강조·면/모서리 구간과 경계 선·그 밖 구간을 함께.
   * 64차까지 showFace와 highlight를 곳곳에서 따로 불렀다). 빈 것이면 모두 푼다
   */
  paint(h: Hi = {}): void {
    this.hi = h;
    if (this.viewer) this.ent?.paintHi(this.viewer, h);
  }

  /** 누른 삼각형의 B-rep 면 · 누른 윤곽선 선분의 B-rep 모서리(facepick.ts) */
  findFace(d: StepDoc, p: Pick3d): FacePick | null {
    return this.ent!.findFace(d, p);
  }

  private findEdge(d: StepDoc, p: Pick3d): EdgePick | null {
    return this.ent!.findEdge(d, p, this.curveSnapFor(d));
  }

  // ───────────────────────── 단면 ─────────────────────────

  /** 지금 단면 축(꺼져 있거나 축 단면이 아니면 null) */
  get sectionAxis(): SectionAxis | null {
    return this.viewer?.section?.axis ?? null;
  }

  /**
   * 단면 축 고르기(null = 끄기). 같은 축을 다시 고르면 위치·방향을 지키고, 처음이면 가운데(0.5).
   * 277차(WCAG 3.3.7 중복 입력): 켜진 동안 다른 축을 보고 돌아오면 그 축의 앞 위치·뒤집기(secAxes — 전에는 가운데·+쪽이라 다시 맞춰야 했다). 끄고 다시 켜면 처음
   */
  setSectionAxis(axis: SectionAxis | null): void {
    const v = this.viewer;
    if (!v || !this.doc) return;
    if (!axis) v.setSection(null);
    else {
      const cur = v.section;
      // 470차: 기억은 단면이 켜져 있는 동안만 — 꺼지면(어느 길로든·새 문서) syncSection이 비운다. 전에는 여기서 꺼진 채 축 단추로 켤 때만 비워,
      // 면으로 자르기처럼 다른 길로 켠 뒤 축을 고르면 끄기 전·앞 파일의 위치·뒤집기가 걸렸다
      const m = secAxes;
      if (cur?.axis) m[cur.axis] = cur;
      const p = m[axis];
      v.setSectionAxis(axis, p ? p.t : 0.5, { flip: p?.flip });
    }
  }

  /** 단면 위치(장면 범위 안 0~1) */
  setSectionPosition(t: number): void {
    this.viewer?.setSectionPosition(Math.max(0, Math.min(1, t)));
  }

  /** 단면 막대·손잡이·도구 막대를 단면 상태에 맞춘다(코어 onSectionChange 알림에서 — 코어가 버린 측정 미리 보기의 스냅 이름은 코어 미리 보기 알림이 읽는다) */
  private syncSection(st: SectionState | null): void {
    // 470차: 단면이 꺼지면 축 기억도 비운다(277차 「끄고 다시 켜면 처음」을 켜는 길과 상관없이 — 새 문서도 setScene이 단면을 꺼 여기로)
    if (!st) secAxes = {};
    this.sectionBar?.sync(st);
    this.toolbar.refresh();
    this.syncMarks();
  }

  /** 단면이 켜져 있는지(축 단면이든 면 단면이든) */
  get sectionOn(): boolean {
    return !!this.viewer?.section;
  }

  /** 560차: 켜 둔 단면의 성질(넓이 · 도심 · 단면 2차 모멘트 — sectionprops.ts)을 셈해 속성 탭과 3D 단면 위에 보인다. 분해 보기면 접고 제자리 형상에서 */
  async sectionProps(): Promise<void> {
    const d = this.doc;
    if (!d || !this.sectionOn) return;
    const x = await this.exporter(() => void (this.doc === d && this.sectionProps()));
    this.fetchFaceSurfaces(d);
    await this.surfWait;
    const v = this.viewer;
    if (!x || this.doc !== d || !v?.section) return;
    if (d.explode) this.collapseExplode();
    const sheet = x.sectionProps(d, v.section, (id) => v.isVisible(id), this.faceSurfs.get(d) || null);
    if (!sheet) {
      this.toast('단면이 지나는 보이는 부품이 없습니다. 단면 위치나 보이는 부품을 바꾼 뒤 다시 누르십시오.', 'warn', 6000);
      return;
    }
    this.ent!.openSheet(d, sheet, v);
    this.drawMarks();
    if (d.panelTab === 'props') this.panel.redraw();
    else this.panel.setTab('props');
    this.togglePanel(true);
    this.ent!.showSheet(d);
  }

  /** 574차: 켜 둔 단면을 투영도에 넣을 단면에 더한다(cutlist.ts) */
  async addCut(): Promise<void> {
    const d = this.doc;
    const plane = this.viewer?.section;
    if (!d || !plane) return;
    const x = await this.exporter(() => void (this.doc === d && this.addCut()));
    if (x && this.doc === d) x.addCut(this, d, plane);
  }

  /** 단면 · 보이기(shown) · 분해가 바뀌었으면 셈해 둔 단면 성질과 3D의 축을 지우고, 구멍 번호를 다시 고른다 */
  private syncMarks(shown = false): void {
    const [d, v, E] = [this.doc, this.viewer, this.ent];
    if (!d || !v || !E) return;
    const stale = E.staleSheet(d, v);
    if (E.holesTagged(d, shown) || stale) this.drawMarks();
  }

  /** 3D 덧그림: 개체 측정, 단면의 도심 · 축, 구멍 번호 */
  drawMarks(): void {
    const d = this.doc;
    const E = this.ent;
    const v = this.viewer;
    v?.setAnnotations(d && E ? [...(d.ent.picks.length ? E.pickedAnnotations(d.ent.picks, d.ent.result, this.fmt) : []), ...E.sheetMarks(d), ...E.holeMarks(d, v, this.fmt)] : null);
  }

  // ───────────────────────── 면 기준 보기·자르기, 홈 뷰 ─────────────────────────

  /** 면을 정면으로 보기(평면은 바깥 법선 쪽에서, 축이 있는 면은 축 방향에서). 분해 보기면 옮겨 그린 자리의 면을 본다 */
  lookAtFace(face: FacePick | null = this.doc?.face ?? null): boolean {
    const v = this.viewer;
    // 63차: 면 기준 보기·자르기 계산(viewhelp.ts)은 뷰어 조각에서(첫 화면 JS 밖 — 뷰어가 있으면 조각도 있다)
    const E = this.ent;
    if (!v || !E || !face) return false;
    const move = this.lookMoves.get(face.meshId);
    if (move) face = E.movedFace(face, move);
    const cam = v.getCamera();
    const dir = E.faceViewDir(face, E.cameraBack(cam));
    if (!dir) {
      this.toast('이 면은 정면 방향을 정할 수 없습니다(평면과 원기둥·원뿔·원환 면만).', 'warn');
      return false;
    }
    // 카메라 옮기기는 코어 flyTo(0.32초 — 움직임 줄이기면 바로, 61차에 앱 고리에서 옮김)
    void v.flyTo(E.cameraLooking(cam, dir, E.faceBox(face), v.canvas.clientWidth / Math.max(1, v.canvas.clientHeight)));
    return true;
  }

  /** 면으로 자르기(평면은 그 자리에서, 축이 있는 면은 축을 지나며 눈 쪽 절반을). 분해 보기면 접고 제자리 형상에서 자른다(측정과 같이) */
  sectionByFace(face: FacePick | null = this.doc?.face ?? null): boolean {
    const v = this.viewer;
    const E = this.ent;
    if (!v || !E || !face) return false;
    const pl = E.faceSectionPlane(face, E.cameraBack(v.getCamera()));
    if (!pl) {
      this.toast('이 면으로는 자를 평면을 정할 수 없습니다(평면이거나 축이 있는 면만).', 'warn');
      return false;
    }
    if (this.doc?.explode) {
      this.collapseExplode();
      this.toast('분해를 접고 제자리 형상에서 자릅니다.');
    }
    v.setSection(pl);
    return true;
  }

  /** 홈 뷰(처음 연 보기 또는 정해 둔 보기) */
  goHome(): void {
    const v = this.viewer;
    const d = this.doc;
    if (!v || !d) return;
    if (d.home) void v.flyTo(d.home);
    else v.fit();
  }

  /** 지금 보기를 홈 뷰로 */
  setHome(): void {
    const v = this.viewer;
    const d = this.doc;
    if (!v || !d) return;
    d.home = v.getCamera();
    d.homeSet = true;
    this.toast('지금 보기를 홈 뷰로 정했습니다.');
  }

  /** 키보드로 3D 보기 다루기(62차 — 가상 커서 키 표는 viewerkit 조각 keysnap.ts) */
  showKeyHelp(): void {
    const v = this.viewer;
    if (v && this.ent) openDialog('키보드로 3D 보기 다루기', this.ent.keyHelpBody(v));
  }

  /** 고르기 단위(도구 막대 "고르기" 메뉴): 면은 면 고르기 모드, 부품·몸체는 면 고르기를 끄고 그 단위로 */
  get pickUnit(): PickUnit {
    return this.faceMode ? 'face' : this.bodyPick ? 'body' : 'part';
  }

  setPickUnit(u: PickUnit): void {
    if (u === 'face') {
      this.toggleFaceMode(true);
      return;
    }
    const changed = this.bodyPick !== (u === 'body');
    this.bodyPick = u === 'body';
    if (this.faceMode) this.toggleFaceMode(false);
    // 543차: 단위 알림은 지금 단위 것 하나만 — 전에는 앞 단위 알림이 3.5초를 채워 거푸 바꾸면 서로 다른 단위의 알림이 셋까지 쌓였다(375px은 맨 위 것이 3D 보기 위로 잘림)
    this.unitSaid?.();
    this.unitSaid = undefined;
    // 고른 것은 그대로 두고(이미 고른 부품·몸체), 다음 누르기부터 새 단위로 고른다
    if (changed) this.unitSaid = this.toast(u === 'body' ? '바디 단위로 고릅니다 — 바디가 여럿인 부품에서 누른 바디 하나만 고릅니다.' : '부품 단위로 고릅니다.');
    // 66차: 켜진 가상 커서의 후보 묶음도 새 단위로(여러 개 고르기 묶음 열쇠 — 부품·몸체)
    if (changed) this.keySnap?.sync();
    this.toolbar.refresh();
    this.refreshBar();
  }

  /**
   * 여러 개 고르기 켜고 끄기(손가락 기기에서 Ctrl·⌘·Shift + 누르기 대신): 켜 있는 동안 3D·나무에서 누를 때마다 고른 것에 더하고
   * 이미 있으면 뺀다. 측정·면 고르기를 켜면 꺼진다. 끄면 고른 것은 그대로 둔다
   */
  toggleMultiPick(set?: boolean): void {
    // 558차: 면 고르기 중에 뒤집으면 여러 면 고르기를
    if (this.faceMode && set === undefined) return this.faceBar?.toggle();
    const on = set ?? !this.multiPick;
    if (on === this.multiPick) return;
    this.multiPick = on;
    if (on) {
      if (this.measuring) this.toggleMeasure(false);
      if (this.faceMode) this.toggleFaceMode(false);
    }
    // 66차: 켜진 가상 커서의 후보를 새 묶음으로(여러 개 고르기는 고르기 단위 — 65차까지는 커서를 옮길 때까지 앞 묶음)
    this.keySnap?.sync();
    this.toolbar.refresh();
    this.panel.onSelection();
    this.refreshBar();
  }

  /** 543차: 떠 있는 고르기 단위 알림을 닫는 함수(setPickUnit) — 단위를 또 바꾸거나 면 고르기를 켜면 부른다(이미 닫혔으면 아무 일도 하지 않음) */
  private unitSaid?: () => void;

  get faceAdding(): boolean {
    return !!this.faceBar?.adding;
  }

  /** 면 고르기 모드 켜고 끄기 */
  toggleFaceMode(on = !this.faceMode): void {
    if (on !== this.faceMode) this.aim?.cancel();
    // 543차: 면 고르기를 켜면 앞 「바디 단위로 고릅니다」 알림을 닫는다 — 전에는 면을 고르는 동안 「면 고르기: 면을 누르면 …」 안내와 함께 남아 말이 서로 달랐다
    if (on) this.unitSaid?.();
    if (on && this.multiPick) {
      this.multiPick = false;
      this.panel.onSelection();
    }
    this.faceMode = on;
    if (on && this.measuring) this.toggleMeasure(false);
    if (on) this.collapseExplode();
    // 면 고르기 중에는 모서리 가까이 누르면 모서리(윤곽선)를 고른다. 66차: 켜진 가상 커서의 후보도 새 묶음·모서리 선택으로
    this.viewer?.setPickEdges(on);
    this.keySnap?.sync();
    if (!on && (this.doc?.face || this.doc?.edge)) {
      const d = this.doc;
      d.face = d.edge = null;
      d.faceSel = [];
      // 511차: 고른 것은 부품(selKey)이니 강조도 그 부품 통째 — 전에는 누른 바디 하나만 남아 숨기기·격리·맞춰 보기가 쓰는 것과 달랐다(onPick 부품 단위와 같게)
      this.paint({ ids: d.pick ? selectionItemIds(d) : null });
      this.selectionChanged();
    }
    this.toolbar.refresh();
    this.refreshBar();
    if (on && this.doc && !this.doc.faces) this.toast('이 문서에는 면 정보가 없어 면을 고를 수 없습니다.', 'warn');
  }

  /** 자동 확인용: 캔버스 점(CSS 화소)에서 고르기 */
  pickAt(x: number, y: number, face = false): Pick3d | null {
    const v = this.viewer;
    if (!v) return null;
    // 반투명 보기면 반투명 그물 너머(누르기 알림과 같은 고르기)
    const p = v.pick(x, y, { throughTranslucent: this.pickThrough });
    this.onPick(p, face || this.faceMode);
    return p;
  }

  private onMeasure(m: MeasureResult | null): void {
    const d = this.doc;
    if (!d) return;
    // 둘째 점을 곡선 접선 잠금으로 찍었으면 결과 이름을 "접선 방향"으로(코어 결과는 나란함), 곡선 위로 다듬어 찍은 점이면 "곡선 위 점",
    // 붙잡지 않은 면 위 점을 곡면 위로 다듬어 찍었으면(코어 0.21.0 'onFace' — 선분 식별자가 없다) "곡면 위 점"
    // (코어 0.14.0 — 결과에는 싣지 않고 찍은 점 measurePoints에만 있다)
    const pts = m ? (this.viewer?.measurePoints ?? []) : [];
    // 끌어온 축(코어 0.16.0)·모서리 위·축끼리의 교차(0.17.0)·첫 점 축과 모서리·축과 면(0.18.0)으로 찍은 점: 결과에는 축만 실리므로
    // 찍은 점의 trackFrom·trackOther·segment·face로 가른다
    // (둘째 점의 첫 점 축 방향은 결과의 directionB로도 본다 — 첫 점 축 위 나란한 자리는 그 축 방향 그대로)
    // 끌어온 점에서 모서리와 나란히·수직(코어 0.27.0 trackDirs)으로 찍은 점도 결과에는 나란함·수직만 실리므로 찍은 점의 trackFrom으로 가른다(isTrackDir)
    const tA = m?.snapA === 'axis' ? this.ent!.trackMark(pts[0]) : this.ent!.isTrackDir(pts[0]);
    const tB = m?.snapB === 'axis' && pts[1] ? this.ent!.trackMark({ ...pts[1], direction: pts[1].direction ?? m.directionB }) : this.ent!.isTrackDir(pts[1]);
    // 끌어온 점 안내 선이 만나는 점(코어 0.29.0 trackDirs { meets })으로 찍었으면 찍은 점의 axis·direction·trackOther·segment·face로 "… · X축 위" 같은 이름(뷰어 조각),
    // 첫 점에서 모서리에 수직인 방향 위 점(0.115.0 — 결과에는 snapB 'perpendicular'만, 찍은 점에 perpendicularDir)이면 "모서리에 수직"(116차 — 수직 발 「수직점」과 가름)
    const mA = m ? (this.guideLabelOf?.(pts[0], d.edges) ?? null) : null;
    const mB = m ? (this.guideLabelOf?.(pts[1], d.edges) ?? null) : null;
    // 잠근 선이 모서리와 만나는 점·면을 뚫는 점(0.19.0)·끌어온 점의 축과 만나는 점(0.21.0): 결과에는 잠금만 실리므로 찍은 점의 segment·face·trackOther·trackFrom으로
    const meet = m?.lockedB ? this.ent!.lockMeet(pts[1]) : null;
    const rA = this.ent!.refinedKind(pts[0]);
    const rB = this.ent!.refinedKind(pts[1]);
    d.measure = m
      ? {
          ...m,
          ...(this.tangents?.result(m) ? { tangentB: true } : {}),
          ...(rA ? { refinedA: rA } : {}),
          ...(rB ? { refinedB: rB } : {}),
          ...(tA ? { trackA: tA } : {}),
          ...(tB ? { trackB: tB } : {}),
          ...(mA ? { trackMeetA: mA } : {}),
          ...(mB ? { trackMeetB: mB } : {}),
          ...(meet ? { lockMeetB: meet } : {}),
        }
      : m;
    // 측정 기록(CSV 복사용, 이 문서 동안)
    if (m) logMeasure(d, { type: 'distance', a: [...m.a], b: [...m.b], distance: m.distance, dx: m.dx, dy: m.dy, dz: m.dz });
    this.panel.onMeasure();
    this.updateStatus();
  }

  /** 나무 마디 고르기(그 아래 형상을 모두 강조) */
  selectKey(key: string | null): void {
    const d = this.doc;
    if (!d) return;
    const node = key ? productAt(d.products, key) : null;
    resetSelection(d);
    d.selKey = node ? key : null;
    this.paint({ ids: node ? subtreeItemIds(node) : null });
    this.selectionChanged();
  }

  /** 나무 몸체 줄: 몸체(입체·선 형상) 하나 고르기(null = 풀기) — 몸체 단위로 3D에서 누른 것과 같다 */
  selectBody(id: string | null): void {
    const d = this.doc;
    if (!d) return;
    resetSelection(d);
    d.body = id && itemById(d.scene, id) ? id : null;
    this.paint({ ids: d.body ? [d.body] : null });
    this.selectionChanged();
  }

  /** 몸체를 고르고 그것으로 맞춰 보기 */
  fitBody(id: string): void {
    if (this.doc?.body !== id) this.selectBody(id);
    this.fitSelection();
  }

  /** 레이어·PMI 목록에서 항목 묶음 고르기(강조), fit이면 맞춰 보기 */
  selectItems(ids: readonly string[] | null, label: string, fit = false): void {
    const d = this.doc;
    if (!d) return;
    resetSelection(d);
    d.items = ids && ids.length ? { ids: [...ids], label } : null;
    this.paint({ ids: d.items?.ids });
    this.selectionChanged();
    if (fit && d.items) this.viewer?.fitItems(d.items.ids);
  }

  /**
   * 여러 개 고르기: 지금 고른 것(나무 마디·누른 부품·묶음)에 ids를 더하고, 이미 모두 들어 있으면 뺀다.
   * 고른 것은 (둘 이상이면) 항목 묶음(d.items)이 되어 숨기기·이것만 보기·맞춰 보기·물리 속성 합·STL/OBJ 내보내기가 그대로 쓴다
   */
  toggleInSelection(ids: readonly string[], reveal?: string): void {
    const d = this.doc;
    if (!d || !ids.length) return;
    const list = toggledItems(selectionItemIds(d), ids);
    resetSelection(d);
    // 540차: 하나만 남았으면 나무 · 3D에서 그것을 고른 것과 같게(이름 · 속성 · 보기 링크). 전에는 묶음 「부품 1개」라 속성 탭이 「여러 개를 골랐습니다」였다
    const unit = this.bodyPick ? 'body' : 'part';
    const one = lonePick(d.products, list, unit);
    if (one) Object.assign(d, one);
    else if (list.length) d.items = { ids: list, label: this.pickLabel(d, list, unit), ...(this.bodyPick && { bodies: true }) };
    // 몸체 단위로 3D에서 더한 몸체는 나무에서 그 부품을 펼쳐 몸체 줄을 보인다
    const s = reveal && list.includes(reveal) ? selectFromPick(d.products, d.expanded, reveal, true) : null;
    if (s) d.expanded = s.expanded;
    this.paint({ ids: list });
    this.selectionChanged(!!s);
  }

  /** 나무 마디를 고르고 그 아래 형상(보이는 것)으로 맞춰 보기 */
  fitKey(key: string): void {
    const d = this.doc;
    if (!d) return;
    if (d.selKey !== key || d.pick) this.selectKey(key);
    this.fitSelection();
  }

  /** 고른 것이 있는지(나무 마디, 3D에서 고른 항목, 레이어·PMI에서 고른 묶음) */
  get hasSelection(): boolean {
    return !!this.doc && selectionItemIds(this.doc).length > 0;
  }

  /** 파일에 밀도가 없는 부품에 쓸 재질 밀도(kg/m³) — 속성 탭 다시 그리기 */
  setDensity(kgm3: number | null): void {
    if (!this.doc) return;
    this.doc.density = kgm3 && kgm3 > 0 ? kgm3 : null;
    this.panel.redraw();
  }

  /** 의미 PMI가 가리키는 B-rep 면을 강조하고 그 그물로 맞춰 본다(찾았으면 true) */
  showPmiFaces(stepIds: readonly number[], label: string): boolean {
    const d = this.doc;
    const v = this.viewer;
    if (!d || !v) return false;
    const ranges = this.ent!.faceRangesByStepId(d.faces, d.scene.meshes.map((m) => m.id), stepIds);
    if (!ranges.size) {
      // 551차: 숨긴 부품의 면일 수 있다
      this.toastHidden('이 PMI에 이어진 면을 화면에서 찾지 못했습니다.', ...this.ent!.leftOut(d));
      return false;
    }
    this.showRanges(ranges, label);
    return true;
  }

  private showRanges(ranges: ReturnType<typeof import('./faces').faceRangesByStepId>, label: string): void {
    const d = this.doc!;
    const ids = [...ranges.keys()];
    resetSelection(d);
    // 318차: 면 범위로 칠한 묶음 — 다시 삼각화는 잇지 않는다(carryDocState)
    d.items = { ids, label, ranges: true };
    this.paint({ ranges });
    this.selectionChanged();
    this.viewer!.fitItems(ids);
    this.syncMarks();
  }

  /** 557차: 구멍 표에서 고른 줄의 면들 */
  showFaces(faces: ReadonlyMap<string, readonly number[]>, label: string): void {
    this.showRanges(this.ent!.faceRanges(this.doc!, faces), label);
  }

  /** 저장된 보기 적용: 카메라(투영·방향·대상·크기)와 그 보기의 표현 PMI만 보이기 */
  applySavedView(view: StepSavedView): void {
    const v = this.viewer;
    const d = this.doc;
    const E = this.ent;
    if (!v || !d || !E) return;
    const cam = v.getCamera();
    // 위·아래에서 똑바로 보는 보기는 방향만으로 돌림(yaw)을 정할 수 없다 — 보기의 위쪽(up)이 화면 위가 되게(63차: 코어 dirToAngles는 뷰어 조각에서)
    const a = E.dirToAngles(view.dir, Math.atan2(-view.up[0], view.up[1]));
    // 544차: 파일이 적은 보기 창(가로 × 세로)이 화면에 다 들게 — 화면이 창보다 좁으면 가로로 맞춘다. 전에는 세로만 맞춰 휴대폰(390px)에서 창 가로 24 가운데 7.5만 보였다.
    // 중심 투영은 파일의 눈 거리를 쓰되 지금 시야각으로 창이 다 들지 않으면 그만큼 물러난다
    const fit = Math.max(view.height, (view.width * v.canvas.clientHeight) / Math.max(1, v.canvas.clientWidth)) / 2 / Math.tan(cam.fovY / 2);
    const distance = Math.max(view.projection === 'perspective' ? view.distance : 0, fit) || cam.distance;
    v.setProjection(view.projection);
    void v.flyTo({ ...v.getCamera(), target: [...view.target], distance, yaw: a.yaw, pitch: a.pitch, projection: view.projection });
    if (view.pmiIds?.length) {
      const show = new Set(view.pmiIds);
      d.vis.pmiOff = false;
      for (const id of d.vis.pmiIds) d.vis.setPmi(id, show.has(id));
      this.applyVisibility([...d.vis.pmiIds]);
      this.hiddenNote(view.pmiIds);
      this.panel.onVisibility();
    }
    this.toolbar.refresh();
  }

  // ───────────────────────── 간섭 검사(워커) ─────────────────────────

  private checkWorker: Worker | null = null;
  private checkSeq = 0;

  /** 보이는 그물끼리 간섭 검사(워커). 다시 부르면 앞의 검사를 멈추고 새로 */
  runInterference(): void {
    const d = this.doc;
    const v = this.viewer;
    if (!d || !v) return;
    const meshes = sceneNow(d).meshes.filter((m) => v.isVisible(m.id));
    if (meshes.length < 2) {
      this.toast('보이는 메시가 둘 이상이어야 간섭을 검사합니다.', 'warn');
      return;
    }
    // 259차: 앞 검사는 새 검사를 시작할 때만 멈춘다(검사 중 보이는 메시가 하나일 때 다시 누르면 앞 워커만 끝내 「검사 중」이 남았다)
    this.checkWorker?.terminate();
    const id = ++this.checkSeq;
    d.interference = { running: true, done: 0, total: 0 };
    this.panel.onInterference();
    let w: Worker;
    try {
      w = new Worker(new URL('../worker/check.worker.ts', import.meta.url), { type: 'module', name: 'opencad-step-check' });
    } catch (e) {
      // 356차: 만들지 못한 까닭도 failReason(메모리 꼴·내부 꼴 「모름」 — 전에는 errorText라 「[object Object]」가 간섭 줄에, 빈 글이면 줄 없이 끝났다)
      d.interference = { running: false, done: 0, total: 0, error: failReason(e) };
      this.panel.onInterference();
      return;
    }
    this.checkWorker = w;
    // 워커가 멈추면(onerror) — 254차: 주고받는 것을 풀지 못하거나(messageerror — 이쪽, 워커 쪽은 id 0 오류) 요청을 보내지 못해도 같은 길로 검사를 끝낸다
    // (「검사 중」에 남지 않게). 이미 끝낸 워커의 늦은 알림은 버린다
    // 267차: 메모리 꼴 글(복제 실패·RangeError)은 알기 쉬운 메모리 글로(전에는 영어 그대로 「검사하지 못했습니다: Data cannot be cloned…」)
    // 301차: 워커 파일을 받지 못했으면(gone — 아래 onerror) 「검사 중」을 거두고 받지 못한 조각 알림(다시 시도 = 검사를 처음부터, 또 받지 못하면 새로 고침 — 224·225차 fail)
    // 463차: 말없이 죽으면(워커 쪽 id 0 빈 오류·messageerror·빈 ErrorEvent) 해석 워커(client.ts broken)와 같은 꼴로 메모리 짐작을 함께(전에는 「검사 워커가 멈췄습니다」뿐)
    const fail = (message?: string, gone?: Event): void => {
      if (this.checkWorker !== w) return;
      d.interference = gone ? undefined : { running: false, done: 0, total: 0, error: message ? failReason(message) : '검사 워커가 멈췄습니다(메모리가 모자랄 수 있습니다)' };
      w.terminate();
      this.checkWorker = null;
      this.panel.onInterference();
      if (gone) this.fail('간섭 검사 기능을 받지 못했습니다.', () => this.runInterference())(gone);
    };
    w.onmessage = (ev: MessageEvent<CheckResponse>) => {
      // 338차(겹친 일): 끈 워커(결과 지우기·다시 검사·새 문서)가 늦게 보낸 소식은 버린다(오류 길 fail과 같은 꼴) — id는 워커마다 제 검사 번호라 끈 워커의 소식도 통과해
      // 지운 결과가 다시 열리거나 앞 검사의 「간섭 N쌍」 알림이 새 검사 위에 떴다(브라우저는 끈 워커의 소식을 대개 버린다 — 오류 길과 같게 앱이 스스로)
      if (this.checkWorker !== w) return;
      const m = ev.data;
      if (m.type === 'error' && !m.id) return fail();
      if (m.id !== id || this.doc !== d) return;
      // 겹친 부피를 구하는 동안(phase 'volume')은 먼저 받은 쌍 목록을 그대로 보인다
      if (m.type === 'progress') d.interference = m.phase && d.interference?.result ? { ...d.interference, done: m.done, total: m.total, phase: m.phase } : { running: true, done: m.done, total: m.total };
      else if (m.type === 'pairs') {
        d.interference = { running: true, done: 0, total: 0, result: m.result, phase: 'volume' };
        const n = m.result.pairs.length;
        const inside = m.result.pairs.filter((p) => p.inside).length;
        this.toast(n ? (inside ? `간섭 ${fmtCount(n)}쌍을 찾았습니다(안에 든 것 ${fmtCount(inside)}쌍 포함).` : `간섭 ${fmtCount(n)}쌍을 찾았습니다.`) : '간섭을 찾지 못했습니다(맞닿음은 간섭으로 치지 않습니다).', n ? 'warn' : 'info');
      } else {
        // 351차(옮김 감사 ③): 겹친 부피 결과(done)에는 강조 삼각형이 없다 — 먼저 받은 쌍 목록의 것을 잇는다(검사 워커가 같은 목록을 두 번 복제해 보내지 않게)
        const was = d.interference?.result?.pairs;
        d.interference = m.type === 'done' ? { running: false, done: 0, total: 0, result: { ...m.result, pairs: m.result.pairs.map((p, i) => withTris(p, was?.[i])) } } : { running: false, done: 0, total: 0, error: failReason(m.message) };
        w.terminate();
        if (this.checkWorker === w) this.checkWorker = null;
      }
      this.panel.onInterference();
    };
    w.onerror = (ev) => {
      ev.preventDefault();
      // 301차: 까닭 글이 없는 error(ErrorEvent가 아닌 Event — 워커 파일을 받지 못함: 새 판 배포 뒤 옛 조각 404) — 전에는 「검사 워커가 멈췄습니다」, 다시 눌러도 같았다
      if ('message' in ev) fail(ev.message);
      else fail(undefined, ev);
    };
    w.onmessageerror = () => fail();
    try {
      const req: CheckRequest = {
        id,
        type: 'interference',
        meshes: this.ent!.checkMeshes(meshes, d.faces),
      };
      w.postMessage(req);
    } catch (e) {
      // 큰 메시를 복제하다 막히면(DataCloneError — 메모리) 던지고 「검사 중」에 남았다 — 워커를 못 만들 때와 같은 꼴(errorText)
      fail(errorText(e));
    }
  }

  /** 간섭 검사 멈추기·결과 지우기(겹친 부피를 구하는 중이면 그것만 멈추고 찾은 쌍 목록은 남긴다) */
  clearInterference(): void {
    this.checkWorker?.terminate();
    this.checkWorker = null;
    const st = this.doc?.interference;
    if (st?.running && st.result) {
      this.doc!.interference = { running: false, done: 0, total: 0, result: st.result, stopped: true };
      this.panel.onInterference();
      return;
    }
    if (this.doc) this.doc.interference = undefined;
    // 간섭 구간 강조만 거둔다(고른 면·모서리 강조는 그대로 — 64차까지는 그 구간도 지웠다)
    this.paint({ ...this.hi, ranges: null });
    this.panel.onInterference();
  }

  /** 간섭 한 쌍: 교차 삼각형을 강조하고 두 그물로 맞춰 본다(안에 든 쌍은 안쪽 부품 통째로 강조하고 그것으로 맞춰 본다) */
  showInterference(p: InterferencePair): void {
    const d = this.doc;
    const v = this.viewer;
    if (!d || !v) return;
    resetSelection(d);
    d.items = { ids: [p.a, p.b], label: this.ent!.interferenceLabel(d, p), ranges: true };
    this.paint(p.inside ? { ids: [p.a] } : { ranges: { [p.a]: triRanges(p.trisA), [p.b]: triRanges(p.trisB) } });
    this.selectionChanged();
    v.fitItems(p.inside ? [p.a] : [p.a, p.b]);
  }

  /** 패널을 열고 속성 탭으로 */
  showProps(): void {
    if (!this.doc) return;
    if (!this.panelOpen) this.togglePanel(true);
    this.panel.setTab('props');
  }

  /** 고른 것으로 맞춰 보기(코어 fitItems: 숨긴 것은 빼고, 보이는 것이 없으면 전체 보기) */
  fitSelection(): void {
    const d = this.doc;
    const v = this.viewer;
    if (!d || !v) return;
    const ids = selectionItemIds(d);
    if (ids.length) v.fitItems(ids);
  }

  selectionChanged(reveal = false): void {
    this.panel.onSelection(reveal);
    // 분해 막대가 열렸으면 막대도(거리 칸은 고른 것에 묶인다 — 45차), syncExplode가 도구 막대도 맞춘다
    if (this.explodeOpen) this.syncExplode();
    else this.toolbar.refresh();
    this.updateStatus();
  }

  clearSelection(): boolean {
    const d = this.doc;
    if (!d || (!d.selKey && !d.pick && !d.body && !d.items && !d.face && !d.edge)) return false;
    this.selectKey(null);
    return true;
  }

  /**
   * 모든 항목(그물·선·점)의 뷰어 보이기를 doc.vis에 맞춘다(ids를 주면 그것만 — 거는 고리는 뷰어 조각의 looks.ts putVisibility, 106차에 옮김).
   * 측정 중이면 코어가 다음 그림에서 미리 보기를 다시 구하고 그 뒤 알림으로 스냅 이름을 읽는다(108차)
   */
  applyVisibility(ids?: readonly string[]): void {
    const v = this.viewer;
    const d = this.doc;
    if (!v || !d) return;
    this.ent!.putVisibility(v, d.vis, d.scene, ids);
    // 567차: 견주기가 부품에 덧그린 면도 함께
    d.compare?.follows();
    d.mold?.follows();
    this.syncMarks(true);
  }

  /**
   * 눈·「숨기기」·부품별 보이기로 켜고 끄기. 512차: 켜면 실제로 보인다 — 격리 중이면 격리에 더하고(격리 띠 이름은 「부품 2개」 꼴로) 레이어가 꺼졌으면 알린다.
   * 전에는 격리 밖·부품별로 끈 부품의 눈을 켜도 아무 일도 없고 안내도 없었다. all = 하나하나 모두 보이게(부품별), 아니면 마디가 켜질 만큼(visibility.ts show any)
   */
  setItemsVisible(ids: readonly string[], on: boolean, all = false): void {
    const d = this.doc;
    if (!d) return;
    if (!on) d.vis.setUser(ids, false);
    else if (d.vis.show(ids, !all)) {
      d.isoLabel = this.pickLabel(d, [...d.vis.isolated!]);
      d.isoAs = 'part';
      this.syncIsolate();
    }
    this.applyVisibility(ids);
    if (on) this.hiddenNote(ids);
    this.panel.onVisibility();
  }

  /** 켰는데 보이지 않는 까닭을 알린다(looks.ts hiddenNote — 512차: 눈뿐 아니라 부품별·PMI 상자·저장된 보기·모두 보이기·격리·레이어도) */
  private hiddenNote(ids?: readonly string[] | null, layer?: number | null): void {
    const d = this.doc!;
    const t = this.ent!.hiddenNote(d.vis, d.scene, ids, layer, d.hiddenShown ? [] : d.products);
    if (t) this.toastHidden(t);
  }

  /** 551차: 숨긴 형상 안내가 든 알림이면 그것도 보이는 단추를 붙인다 */
  private toastHidden(...t: string[]): void {
    const E = this.ent!;
    if (t.includes(E.FILE_HIDDEN_NOTE)) this.toast(t, 'warn', 9000, { label: E.SHOW_FILE_HIDDEN, run: () => void this.showFileHidden(true) });
    else this.toast(t.join(' '), 'warn');
  }

  /**
   * 551차: 파일이 숨긴 형상(INVISIBILITY)도 그려 보이기 · 다시 숨기기 — 해석기가 숨긴 형상은 삼각화하지 않으므로 같은 파일을 다시 해석한다
   * (보기 · 고르기 · 숨기기는 곡면 품질 바꾸기 retessellate처럼 잇는다). 켠 것은 실제로 보이게(격리 중이면 격리에 더하고 레이어가 꺼졌으면 알린다)
   */
  async showFileHidden(on: boolean): Promise<void> {
    const src = this.source;
    const d = this.doc;
    if (!src || !d || this.loading || !!d.hiddenShown === on) return;
    const body = this.panel.el.querySelector('.panel-body')!;
    const top = body.scrollTop;
    if (!(await this.load(src.name, src.read, src.input, { success() {}, error() {} }, d, undefined, on, src.all))) return;
    if (on) this.setItemsVisible(this.ent!.fileHiddenIds(this.doc!.scene), true, true);
    // 새 문서의 패널은 맨 위로 굴러 있다 — 속성 탭에서 눌렀으면 그 단추(초점이 돌아온 자리)가 보이던 자리로
    if (body.contains(document.activeElement)) body.scrollTop = top;
  }

  /** 608차: 낮은 한도(client.ts placeLimit)에서 멈춘 조립 자리를 해석기의 한도까지 모두 놓는다 — 같은 파일을 다시 해석한다(보기 · 고르기는 showFileHidden처럼 잇는다) */
  async placeAll(): Promise<void> {
    const src = this.source;
    const d = this.doc;
    // 누른 단추(띠 · 정보 탭)는 새 문서에 없다 — 초점은 3D 보기로
    if (src && !src.all) this.viewer?.canvas.focus({ preventScroll: true });
    if (src && d && !this.loading && !src.all) await this.load(src.name, src.read, src.input, { success() {}, error() {} }, d, undefined, src.hidden, true);
  }

  setGroupVisible(group: string, on: boolean): void {
    this.setItemsVisible(this.groups().find((g) => g.name === group)?.ids ?? [], on, true);
  }

  /** 레이어 켜고 끄기(NO_LAYER = 레이어 없음) */
  setLayerVisible(layer: number, on: boolean): void {
    const d = this.doc;
    if (!d) return;
    d.vis.setLayer(layer, on);
    this.applyVisibility();
    if (on) this.hiddenNote(null, layer);
    this.panel.onVisibility();
  }

  setAllLayersVisible(on: boolean): void {
    const d = this.doc;
    if (!d) return;
    d.layers.forEach((_, i) => d.vis.setLayer(i, on));
    d.vis.setLayer(-1, on);
    this.applyVisibility();
    if (on) this.hiddenNote(null, null);
    this.panel.onVisibility();
  }

  /** 표현 PMI 하나(id) 또는 모두(null) 켜고 끄기 */
  setPmiVisible(id: string | null, on: boolean): void {
    const d = this.doc;
    if (!d) return;
    if (id === null) d.vis.pmiOff = !on;
    else d.vis.setPmi(id, on);
    this.applyVisibility(id === null ? [...d.vis.pmiIds] : [id]);
    if (on) this.hiddenNote(id === null ? [...d.vis.pmiIds] : [id]);
    this.panel.onVisibility();
  }

  /** 숨긴 부품·묶음 모두 보이기, 격리도 푼다(레이어·PMI 켜고 끄기는 그대로) */
  showAll(): void {
    const v = this.viewer;
    const d = this.doc;
    if (!v || !d) return;
    const ids = [...d.vis.userHidden];
    d.vis.userHidden.clear();
    if (d.vis.isolated) {
      d.vis.isolated = null;
      this.applyVisibility();
    } else this.applyVisibility(ids);
    this.hiddenNote();
    if (d.dim) {
      d.dim = null;
      this.applyLooks();
    }
    this.syncIsolate();
    this.panel.onVisibility();
  }

  // ───────────────────────── 숨기기·격리·작업 메뉴 ─────────────────────────

  /** 고른 것 숨기기(H) — 고르기는 푼다 */
  hideSelection(): boolean {
    const d = this.doc;
    if (!d) return false;
    const ids = selectionItemIds(d);
    if (!ids.length) return false;
    this.clearSelection();
    this.setItemsVisible(ids, false);
    this.selectionChanged();
    return true;
  }

  /** 격리 중인지(이것만 보기·나머지 흐리게) */
  get isolated(): boolean {
    return !!this.doc?.vis.isolated || !!this.doc?.dim;
  }

  /**
   * 고른 것만 보기(I, mode 'hide') 또는 나머지 흐리게(mode 'dim' — 다른 부품은 반투명하고 고를 수 없다).
   * 이미 격리 중이면 푼다
   */
  isolateSelection(mode: 'hide' | 'dim' = 'hide'): boolean {
    const d = this.doc;
    if (!d) return false;
    if (d.vis.isolated || d.dim) {
      this.unisolate();
      return true;
    }
    const ids = selectionItemIds(d);
    if (!ids.length) {
      // 550차: 형상이 없는 마디(파일이 숨긴 부품 등)를 골랐으면 고르라는 말은 틀리다
      this.toast(d.selKey ? '고른 부품에 3D로 보일 형상이 없습니다.' : '먼저 부품을 고르십시오(3D에서 누르거나 모델 트리에서).');
      return false;
    }
    this.isolate(ids, this.selectionName(d), mode, this.pickedAs(d));
    return true;
  }

  /** 격리 걸기(고른 것 — isolateSelection, 보기 링크가 담은 것 — applyViewLink) */
  private isolate(ids: readonly string[], label: string, mode: 'hide' | 'dim', as: string): void {
    const d = this.doc!;
    // 512차: 숨긴 것을 모델 트리·보기 링크·간섭 쌍에서 골라 격리하면 빈 화면이었다 — 격리할 것이 하나도 보이지 않으면 보이게(레이어로 꺼졌으면 알림)
    if (!ids.some((id) => d.vis.visible(id))) this.setItemsVisible(ids, true);
    d.isoLabel = label;
    d.isoAs = as;
    if (mode === 'dim') {
      d.dim = new Set(ids);
      this.applyLooks();
    } else {
      d.vis.isolated = new Set(ids);
      this.applyVisibility();
    }
    this.syncIsolate();
    this.panel.onVisibility();
  }

  /** 격리 풀기(이것만 보기·나머지 흐리게 모두) */
  unisolate(): void {
    const d = this.doc;
    if (!d || (!d.vis.isolated && !d.dim)) return;
    if (d.vis.isolated) {
      d.vis.isolated = null;
      this.applyVisibility();
    }
    if (d.dim) {
      d.dim = null;
      this.applyLooks();
    }
    this.syncIsolate();
    this.panel.onVisibility();
  }

  /** 격리 띠 맞추기 */
  syncIsolate(): void {
    const d = this.doc;
    const on = !!d?.vis.isolated || !!d?.dim;
    // 289차(WCAG 4.1.3 — 288차 판정표 L6): 띠가 숨김에서 보이는 차례면 두 칸의 글을 span 하나로 싸 한 번 그린 뒤 더한 글로(hearLate — 보이는 글·폭 그대로).
    // 전에는 칸(role=status)이 글과 함께 트리에 생겨 무엇만 보이는지를 읽지 않았다
    const late = on && this.isoBar.hidden;
    this.isoBar.hidden = !on;
    this.isoLabel.textContent = d?.dim ? '나머지 흐리게' : '이것만 보기';
    this.isoText.textContent = on ? (d!.isoLabel ?? '') : '';
    if (late) for (const c of [this.isoLabel, this.isoText]) hearLate([c.appendChild(h('span', {}, ...c.childNodes))]);
    // 좁은 띠에서 말줄임된 이름을 말풍선으로(180차 — README 55차 「말풍선에 전체」, 59차 상태 막대 꼴). 209차: 번역하는 칸(전에는 translate=no라 「부품 3개」·「… · 바디 2」가
    // 다른 언어에서 한국어로 남았다) — 파일 글 조각은 selectionName이 FSI…PDI로 가둬 번역층이 그대로 끼운다(고른 부품 카드 이름과 같은 꼴)
    this.isoText.title = this.isoText.textContent ?? '';
    this.toolbar.refresh();
  }

  // ───────────────────────── 부품 겉모습(불투명도·부품 색·분해) ─────────────────────────

  /**
   * 문서의 겉모습(불투명도·흐리게·부품 색·분해)을 코어에 건다 — 바뀐 그물만 겉모습을 다시 만들어 한 목록으로(looks.ts LookSync — 코어 0.33.0 setItemLooks).
   * 끌기 한 번(부품 하나 옮기기)이면 그 부품의 겉모습만 새로 만든다
   */
  applyLooks(): void {
    const v = this.viewer;
    const d = this.doc;
    if (!v || !d) return;
    // 분해 양: 분해 조각을 받았으면 그 계획으로, 아직이면 받은 뒤 다시 건다(문서를 열 때 미리 받으므로 보통은 이미 있다)
    const ui = d.explode > 0 ? this.explodeUi : null;
    // 224차: 받지 못하면 같은 글(전과 같은 원문)에 「다시 시도」(다시 걸기 — 받으면 단추를 끼우고 벌린다), 밀대를 움직일 때마다 쌓이던 같은 알림은 하나로
    if (d.explode > 0 && !ui) void this.loadExplode().catch(this.fail('분해 보기를 받지 못했습니다.', () => this.applyLooks()));
    const inp: LookInput = {
      items: [...d.scene.meshes, ...d.scene.lines, ...(d.scene.points ?? [])],
      products: d.products,
      opacity: d.opacity,
      dim: d.dim,
      partColors: this.partColors,
      ...(ui ? { moves: ui.moves(d, this.explodeMode, d.explode, this.explodeAxis, this.explodeView, d.tweaks) } : {}),
      fixed: d.vis.pmiIds,
    };
    (this.lookSync ??= new this.ent!.LookSync()).apply(v, [d.compare, d.mold, d.move, d.lens].reduce((x, y) => y?.looks(x) ?? x, inp));
    this.syncPickThrough();
  }

  /**
   * 반투명 보기(looks.ts translucentView — 부품 불투명도를 낮췄거나 나머지 흐리게)가 바뀌었으면 누르기 알림의 선택을 다시 달고
   * 측정 붙잡기는 반투명 너머 고르기만 바꾼다(코어 0.24.0 setMeasurePickThrough — 측정 중 격리 띠로 나머지 흐리게를 풀어도
   * 찍은 점·Shift·화살표 잠금·끌어온 점이 남는다. 붙잡기가 꺼져 있을 때만 붙잡기 선택을 다시 준다)
   */
  private syncPickThrough(): void {
    const v = this.viewer;
    const on = translucentView(this.doc);
    if (!v || on === this.pickThrough) return;
    this.pickThrough = on;
    if (this.pickCb) v.onPick(this.pickCb, { throughTranslucent: on });
    // 가상 커서의 겹친 것 고르기도 같은 선택으로(62차 — 코어 0.47.0 pickCycle)
    this.keySnap?.sync();
    this.ent!.syncMeasurePickThrough(v, on, () => this.syncMeasureSnap());
  }

  /** 고른 것의 불투명도(1 또는 null = 되돌리기) */
  setSelectionOpacity(alpha: number | null): void {
    const d = this.doc;
    if (!d) return;
    const ids = selectionItemIds(d);
    if (!ids.length) return;
    for (const id of ids) {
      if (alpha === null || alpha >= 1) d.opacity.delete(id);
      else d.opacity.set(id, Math.max(0.02, alpha));
    }
    this.applyLooks();
  }

  /** 모든 부품 불투명도 되돌리기 */
  resetOpacity(): void {
    const d = this.doc;
    if (!d || !d.opacity.size) return;
    d.opacity.clear();
    this.applyLooks();
  }

  /** 부품 색 구분 켜고 끄기(같은 제품은 같은 색) */
  togglePartColors(on = !this.partColors): void {
    this.partColors = on;
    this.applyLooks();
    this.toolbar.refresh();
  }

  /** 597차: 움직여 본 자세가 바뀌었다(moveview.ts). 앞 자리에서 재던 것을 거두고 붙잡을 점을 새 자리로 */
  reposed(): void {
    const v = this.viewer;
    if (!v || !this.doc) return;
    if (this.entMeasuring) this.clearEntities();
    else if (v.measureMode) {
      v.clearMeasure();
      this.syncMeasureSnap();
    }
    this.syncMarks();
  }

  /** 분해 정도(0~1) */
  setExplode(t: number): void {
    const d = this.doc;
    if (!d) return;
    const k = Math.max(0, Math.min(1, t));
    if (k > 0) d.move?.rest();
    if (k > 0 && (this.measuring || this.faceMode)) {
      // 측정·면 정보는 제자리 형상으로 잰다
      if (this.measuring) this.toggleMeasure(false);
      if (this.faceMode) this.toggleFaceMode(false);
      this.toast('분해 보기 동안은 측정·면 고르기를 끕니다(제자리 형상으로 잽니다).');
    }
    d.explode = k;
    this.applyLooks();
    this.syncExplode();
  }

  /** 분해 방식 바꾸기(조립 단계별 · 한꺼번에 · 조립한 방향으로) — 분해 정도는 그대로. 조립한 방향으로에서 돌아오면 앞에 고른 방향으로 */
  setExplodeMode(mode: ExplodeMode): void {
    if (this.explodeMode === mode) return;
    this.tweakTool?.cancel();
    this.putExplode(mode);
    this.applyLooks();
    this.syncExplode();
  }

  private putExplode(mode: ExplodeMode, axis?: ExplodeAxis): void {
    if (this.explodeAxis !== 'way') this.sideAxis = this.explodeAxis;
    this.explodeMode = mode;
    this.explodeAxis = mode === 'way' ? 'way' : (axis ?? this.sideAxis);
  }

  /**
   * 분해 방향 바꾸기(사방 · X·Y·Z축 하나로만 · 화면 가로·세로·평면) — 분해 정도·방식은 그대로.
   * 화면 방향은 지금 카메라로 정한다(같은 화면 방향을 다시 고르면 지금 카메라로 다시 맞춘다)
   */
  setExplodeAxis(axis: ExplodeAxis): void {
    const screen = screenAxis(axis);
    if (this.explodeAxis === axis && !screen) return;
    this.tweakTool?.cancel();
    this.explodeAxis = axis;
    if (screen) this.aimExplode();
    this.applyLooks();
    this.syncExplode();
  }

  /** 화면 방향 분해의 카메라 각을 지금 카메라로 */
  private aimExplode(): void {
    const c = this.viewer?.getCamera();
    this.explodeView = c ? { yaw: c.yaw, pitch: c.pitch } : null;
  }

  /**
   * 분해 조각 받기(한 번, 못 받으면 다음에 다시) — 받으면 방식·방향 단추와 손질 칸을 막대에 끼우고, 뷰어 캔버스에 끌기 손짓을 달고,
   * 지금 문서의 분해를 다시 건다
   */
  private loadExplode(): Promise<unknown> {
    return (this.explodeLoad ??= import('./explodebar').then(
      (m) => {
        const tool = (this.tweakTool = new m.ExplodeTweakTool({
          live: () => {
            const v = this.viewer;
            const d = this.doc;
            return v && d && this.explodeOpen && d.explode > 0 && !this.loading && !this.explodeUi?.waiting && !v.measureMode && !this.entMeasuring && !this.faceMode ? { doc: d, viewer: v } : null;
          },
          opened: () => (this.explodeOpen ? this.doc : null),
          setup: () => ({ mode: this.explodeMode, axis: this.explodeAxis, view: this.explodeView }),
          pick: (x, y, pointerType) => this.viewer?.pick(x, y, { pointerType, throughTranslucent: this.pickThrough }) ?? null,
          select: (p) => {
            if (this.multiPick && this.doc) this.toggleInSelection(unitItemIds(this.doc.products, p.id, this.pickUnit), this.bodyPick ? p.id : undefined);
            else this.onPick(p, false);
          },
          plan: (d) => this.explodeUi!.plan(d, this.explodeMode, this.explodeAxis, this.explodeView),
          redraw: () => this.redrawExplode(),
          looks: () => this.applyLooks(),
          toast: (msg, kind, ms) => void this.toast(msg, kind, ms),
          menu: (x, y) => void this.contextMenuAt(x, y),
          recent: this.recent,
          deliver: (b, name) => this.deliver(b, name),
          aim: (axis, view) => {
            this.putExplode(axis === 'way' ? 'way' : this.explodeMode === 'way' ? 'step' : this.explodeMode, axis);
            if (view) this.explodeView = view;
          },
          fmt: () => this.fmt,
        }));
        this.explodeUi = new m.ExplodeControls(
          (k) => this.setExplodeMode(k),
          (k) => this.setExplodeAxis(k),
          tool,
          {
            ready: () => this.redrawExplode(),
            say: (t) => this.say(t),
            lost: (e, again) => this.fail('떼는 차례를 찾는 기능을 받지 못했습니다.', again)(e),
            // 587차: 조립 차례 고치기
            parts: (d) => this.ent!.partsFor(d, d.scene.meshes, () => this.measured(d, '부피를 구하는 중입니다 — 끝나면 조립 차례를 셈합니다.')),
            store: () => this.recent.backend,
            list: () => this.showSteps(),
            tell: (t) => void this.toast(t, 'info', 9000, { label: '목록 보기', run: () => void this.showSteps() }),
          },
        );
        this.explodeOpts.append(...this.explodeUi.els);
        if (this.viewer) tool.attach(this.viewer);
        if (this.doc?.explode) this.applyLooks();
        this.syncExplode();
      },
      (e: unknown) => {
        this.explodeLoad = null;
        throw e;
      },
    ));
  }

  /**
   * 최근 문서 항목(같은 이름·크기)에 남긴 분해 손질 받기(분해 조각 — 받았으면 다시 그린다).
   * 225차(WCAG 3.3.1·4.1.3): 조각을 받지 못했는데 그 항목에 손질이 있으면 분해 알림과 「다시 시도」(이것을 처음부터 — 전에는 손질이 알림 없이 빠지고,
   * 분해를 켤 때 뜨는 applyLooks 알림의 다시 시도는 되살리지 않아 이 문서 동안 손질이 빠졌다). 손질이 없는 항목은 조용히(빠지는 것이 없다)
   */
  private restoreTweaks(d: StepDoc): Promise<unknown> {
    return this.loadExplode()
      .then(() => this.tweakTool?.restore(d))
      .then(
        (got) => {
          if (got && this.doc === d) this.redrawExplode();
          // 587차: 고친 조립 차례도
          void this.explodeUi?.recall(d, () => this.doc === d);
        },
        (e) =>
          this.recent.list().then((l) => {
            if (this.doc === d && l.some((r) => r.id === d.recentKey && r.explode)) this.fail('분해 보기를 받지 못했습니다.', () => this.restoreTweaks(d))(e);
          }),
      );
  }

  /** 분해 막대 열고 닫기(닫으면 제자리로, 열 때 화면 방향이면 지금 카메라로 방향을 정한다) */
  toggleExplode(on = !this.explodeOpen): void {
    if (!on) this.tweakTool?.cancel();
    const opening = on && !this.explodeOpen && !!this.doc;
    this.explodeOpen = on && !!this.doc;
    if (opening && screenAxis(this.explodeAxis)) this.aimExplode();
    if (!this.explodeOpen && this.doc?.explode) this.setExplode(0);
    else if (this.explodeOpen && this.doc && !this.doc.explode) this.setExplode(0.5);
    this.syncExplode();
  }

  /**
   * 끌어다 놓은 분해 손질 파일 받기: 분해 막대를 열고 받는다(받지 못하면 닫혀 있던 막대는 다시 닫는다).
   * 224차: 분해 조각을 받지 못하면 알림과 「다시 시도」(그 파일로 다시 — 전에는 아무 알림 없이 끝났다)
   */
  private async dropTweaks(f: File, d = this.doc): Promise<void> {
    await this.loadExplode().catch(this.fail('분해 보기를 받지 못했습니다.', () => this.dropTweaks(f)));
    const tool = this.tweakTool;
    if (!d || this.doc !== d || !tool) return;
    const was = this.explodeOpen;
    if (!was) this.toggleExplode(true);
    if (!(await tool.importFile(f, d)) && !was && this.doc === d) this.toggleExplode(false);
  }

  /** 측정·면 고르기를 켜면 분해를 접는다(제자리 형상으로 잰다) */
  collapseExplode(): void {
    if (!this.doc?.explode) return;
    this.tweakTool?.cancel();
    this.doc.explode = 0;
    this.applyLooks();
    this.syncExplode();
  }

  private syncExplode(): void {
    const d = this.doc;
    const t = d?.explode ?? 0;
    this.explodeBar.hidden = !this.explodeOpen || !d;
    if (document.activeElement !== this.explodeSlider) this.explodeSlider.value = String(Math.round(t * 100));
    const pct = `${Math.round(t * 100)}%`;
    this.explodeValue.textContent = pct;
    // 146차: 브라우저는 0~100 막대 값에 %를 붙이지 않는다 — 옆 값 글을 화면 읽기 값으로(단면 막대·NC 140차 꼴)
    this.explodeSlider.setAttribute('aria-valuetext', pct);
    // 방식·방향 단추와 지금 벌리는 단계, 손질 칸(조각을 받은 뒤)
    this.explodeUi?.sync(d, this.explodeMode, this.explodeOpen, this.explodeAxis, this.explodeView, this.tweakTool?.state(d, this.explodeAxis));
    this.hostEl.classList.toggle('explode-moving', !!this.tweakTool?.on && this.explodeOpen && t > 0);
    this.toolbar.refresh();
    this.syncMarks();
  }

  /** 분해 겉모습 다시 걸기와 막대 맞추기(손질 도구가 부른다) */
  private redrawExplode(): void {
    this.applyLooks();
    this.syncExplode();
  }

  /**
   * 화면 점(client 좌표)에서 작업 메뉴: 그 자리 항목을 고르고(이미 고른 것이 그 자리 겹친 후보면 그대로) 메뉴를 연다 — 겹친 후보가 둘 이상이면 맨 위에 "겹친 것 고르기…".
   * 64차: 뷰어 조각 ctxmenu.ts contextAt으로 옮겼다(pointerType은 후보 허용 거리 — 가상 커서 자리면 'keyboard'). 열었으면 true
   */
  contextMenuAt(clientX: number, clientY: number, pointerType?: string): boolean {
    return !!this.ent?.contextAt(this, clientX, clientY, pointerType);
  }

  /**
   * 작업 메뉴 열기(화면 점, 나무 줄에서도 쓴다). 항목은 뷰어 조각의 ctxmenu.ts가 만든다(52차 — 뷰어가 있어야 열리므로 첫 화면 JS 밖,
   * 손가락 기기에서 고른 것이 있으면 덜 쓰는 항목을 "그 밖의 작업…"으로 접는다). owner는 메뉴를 연 메뉴 버튼(183차 — 그 펼침을 함께, menu.ts openMenuAt)
   * 469차: 화면 점이 아닌 메뉴(나무 줄·여러 개 띠 「작업」·메뉴 키)는 고른 면(d.face)만 — 전에는 마지막 3D 오른쪽 누름의 면(ctxFace)을 넘겨, 다른 파일을 연 뒤나
   * 다른 부품의 나무 줄 메뉴가 그 면으로 정면 보기·자르기를 했다(3D 화면 점 메뉴는 ctxmenu.ts contextAt이 그 자리 면으로 — 그대로)
   */
  openContextMenu(clientX: number, clientY: number, owner?: HTMLElement): void {
    const items = this.ent?.contextItems(this, null, { x: clientX, y: clientY }) ?? [];
    if (items.length) openMenuAt(clientX, clientY, items, '작업 메뉴', undefined, owner);
  }

  isVisible(id: string): boolean {
    return this.viewer?.isVisible(id) ?? true;
  }

  groups(): PartGroup[] {
    const d = this.doc;
    return d && this.ent ? this.ent.partGroups(d.scene, d.vis, d.products) : [];
  }

  // ───────────────────────── 보기 명령(도구 막대) ─────────────────────────

  get hasDoc(): boolean {
    return !!this.doc && !!this.viewer;
  }

  get projection(): Projection {
    return this.viewer?.getProjection() ?? 'perspective';
  }

  get renderMode(): RenderMode {
    return this.viewer?.getRenderMode() ?? 'shadedEdges';
  }

  get measuring(): boolean {
    return !!this.viewer?.measureMode || this.entMeasuring;
  }

  /** 손가락이 주인 기기인지: 안내에서 키(Esc) 설명을 빼고 길게 누르기(정밀 조준)를 알린다 */
  get touch(): boolean {
    return !!this.coarse?.matches;
  }

  /** 172차 설정 「3D 보기 밖에서도 한 글자 단축키」(220차 — 도구 막대·작업 메뉴가 3D 보기 밖 값에서 한 글자 키를 뺄지) */
  get lettersOutside(): boolean {
    return this.letterKeys;
  }

  /**
   * 172차 설정을 켜고 끈다(이 브라우저에 기억). 220차(WAI-ARIA — 값은 그 버튼이 받는 키만): 3D 보기 밖 버튼(격리 풀기·도구 막대 전체 보기)의 단축키 값을 다시 단다
   * (메뉴 항목은 열 때 그 설정으로 단다). 221차: 말풍선(격리 풀기·전체 보기·표준 뷰)·메뉴 키 글도 같은 키만
   */
  private setLetterKeys(on: boolean): void {
    this.letterKeys = writeLetterKeys(safeLocalStorage(), on);
    markKeys(this.isoOff, 'I', on, '격리 풀기');
    this.toolbar.refresh();
  }

  fit(): void {
    this.viewer?.fit();
  }

  setView(v: ViewName): void {
    this.viewer?.setView(v);
  }

  /** 315차: 표준 뷰 메뉴 「확대」·「축소」(두 손가락 벌리기의 한 번 누름 길 — 코어 zoomBy, 대상점 쪽) */
  zoomBy(f: number): void {
    this.viewer?.zoomBy(f);
  }

  /** 501차(WCAG 2.5.7): 표준 뷰 메뉴 「모형을 왼쪽으로」 등(끌기로만 되던 화면 이동의 한 번 누름 길 — 계산은 나눠 받는 조각 viewhelp panView) */
  panBy(dx: number, dy: number): void {
    const v = this.viewer;
    if (v && this.ent) v.setCamera(this.ent.panView(v.getCamera(), dx, dy));
  }

  setProjection(p: Projection): void {
    this.viewer?.setProjection(p);
    this.toolbar.refresh();
  }

  setRenderMode(m: RenderMode): void {
    this.viewer?.setRenderMode(m);
    this.applyProfiles();
    this.toolbar.refresh();
  }

  /** 숨은선 모드에서 가려진 모서리를 흐린 점선으로(코어 hiddenEdges) */
  hiddenEdges = false;
  /** 외곽선(실루엣) 강조(코어 profiles) — 사용자가 켠 것. 선 모드(와이어프레임·숨은선)는 이것과 상관없이 1화소로 늘 켠다(profilesOn) */
  profiles = false;

  /**
   * 외곽선을 그리는지: 사용자가 켰거나 선 모드. 선 모드는 B-rep 모서리만 그려(삼각형 변 없음, 코어 0.7.1) 모서리가 없는 매끈한 면(원환 고리·구)은
   * 외곽선이 없으면 사라진다 — Fusion처럼 실루엣을 모서리와 같은 1화소로 함께 그린다(코어 0.7.2, profilesFor)
   */
  get profilesOn(): boolean {
    return this.profiles || isLineMode(this.renderMode);
  }

  private applyProfiles(): void {
    this.viewer?.setRenderOptions({ profiles: profilesFor(this.renderMode, this.profiles) });
  }

  toggleHiddenEdges(on = !this.hiddenEdges): void {
    this.hiddenEdges = on;
    this.viewer?.setRenderOptions({ hiddenEdges: on });
    this.toolbar.refresh();
  }

  toggleProfiles(on = !this.profiles): void {
    this.profiles = on;
    this.applyProfiles();
    this.toolbar.refresh();
  }

  /** 주변 가림(62차 — 코어 0.49.0 화면 공간 SSAO, 기본 끔): 구석·틈을 어둡게. 카메라를 옮기는 동안은 그리지 않는다(0.50.0 moving 'off' — 휴대폰·큰 조립) */
  ambientOcclusion = false;
  toggleAmbientOcclusion(on = !this.ambientOcclusion): void {
    this.ambientOcclusion = on;
    this.viewer?.setAmbientOcclusion(on ? { moving: 'off' } : null);
    this.toolbar.refresh();
  }

  // 격자·뷰 큐브·좌표축 상태는 뷰어(코어)가 든다. 뷰어가 아직 없으면 코어 기본값(켜짐)

  get gridOn(): boolean {
    return this.viewer?.gridVisible ?? true;
  }

  get cubeOn(): boolean {
    return this.viewer?.viewCubeVisible ?? true;
  }

  get axesOn(): boolean {
    return this.viewer?.axesVisible ?? true;
  }

  toggleGrid(): void {
    const v = this.viewer;
    if (!v) return;
    v.setGridVisible(!v.gridVisible);
    this.toolbar.refresh();
  }

  toggleCube(): void {
    const v = this.viewer;
    if (!v) return;
    v.setViewCubeVisible(!v.viewCubeVisible);
    // 글상자가 비킬 뷰 큐브 자리(viewCubeRect — 감추면 null)
    this.labelAvoid?.update();
    this.toolbar.refresh();
  }

  toggleAxes(): void {
    const v = this.viewer;
    if (!v) return;
    // 141차: 왼쪽 아래 좌표축 표시와 함께 격자의 장면 안 X·Y축선도(전에는 격자를 켠 채 끄면 축선이 남았다)
    showAxes(v, !v.axesVisible);
    this.toolbar.refresh();
  }

  /**
   * 두 점 측정 붙잡기(코어 0.8.0 setMeasureSnap): 측정 중에만 윤곽선도 고르고(면 고르기 밖에서는 pickEdges가 꺼져 있다),
   * 모든 원·원호 중심을 늘 후보로, 고른 모서리에는 곡선 가운데 점·끝점·중심을 더한다. 코어의 선분 가운데 점은 곡선 모서리에서
   * 현의 가운데라 쓰지 않는다(곧은 모서리의 가운데 점은 모서리 표가 같은 점을 준다).
   * 코어 0.9.0 추론 붙잡기(교차점·수직 발·축 방향)도 켠다 — 원 중심이 512개를 넘으면 코어가 점 색인(BVH)으로 찾는다.
   * 모서리 표가 있으면 끌어온 점에서 곧은 모서리와 나란히·수직(코어 0.27.0 trackDirs — 곡선을 나눈 현은 0.28.0 거르기로 뺀다)도 켜고,
   * 첫 점의 "모서리와 나란히"도 같은 거르기로 곧은 모서리만 기준으로 받는다(0.29.0 parallelEdge). 116차: 같은 기준에 첫 점에서 수직인 방향(0.115.0 perpendicularDirs)과
   * 마우스 미리 보기 Tab 후보 돌리기(0.116.0 tabCycle)도 measureSnapOptions가 켠다
   */
  private syncMeasureSnap(): void {
    const v = this.viewer;
    const d = this.doc;
    if (!v) return;
    if (!d) {
      v.setMeasureSnap(null);
      return;
    }
    const now = sceneNow(d);
    let centers = this.snapCenters.get(now);
    if (!centers) this.snapCenters.set(now, (centers = this.ent!.circleCenters(now.meshes, d.edges)));
    // 기준 선분 거르기는 모서리 표가 있을 때만(붙잡기 선택을 다시 줄 때마다 새로 — 코어도 그때 받은 기준을 잊는다)
    const edge = d.edges && this.trackDirEdgeOf ? this.trackDirEdgeOf(d.edges) : null;
    // 접점(43차)은 접선 조각을 받은 뒤 곡선 붙잡기(curveSnapFor)와 함께 — 첫 점은 코어가 pointsFor에 넘긴다(61차 — 코어 0.38.0 pointsForFirst)
    // 코어가 미리 보기를 버린다 — 곡선 계산 조각을 받은 뒤·새 문서에서 마우스를 멈춘 채여도 스냅 이름은 코어 미리 보기 알림이 비운다(108차)
    v.setMeasureSnap(this.ent!.measureSnapOptions(now.meshes, d.edges, centers, this.curveSnapFor(d), translucentView(d), edge, true));
  }

  /** 문서의 곡선 붙잡기(곡선 계산 조각을 받기 전이면 null — 문서마다 한 번 만든다) */
  private curveSnapFor(d: StepDoc): CurveSnap | null {
    const make = this.curveSnapOf;
    if (!make) return null;
    const now = sceneNow(d);
    let c = this.curveSnaps.get(now);
    if (c === undefined) this.curveSnaps.set(now, (c = make(now.meshes, d.edges, d.faces, this.surfDocs.has(d) ? (t, f) => this.faceSurfaceAt(d, t, f) : null)));
    return c;
  }

  /** 면 표에 식이 없는 곡면 정의(받기 전이면 받기 시작하고 undefined — 그동안 그 면은 삼각형 위 점) */
  private faceSurfaceAt(d: StepDoc, t: number, f: number) {
    const s = this.faceSurfs.get(d);
    if (s === undefined) this.fetchFaceSurfaces(d);
    return s ? s(t, f) : s === null ? null : undefined;
  }

  /**
   * 해석 워커에 남은 곡면 정의를 받아 곡면 조각(facesurf.ts — 곡면 계산과 함께 나눠 받는다)으로 되살린다
   * (두 점 측정을 켤 때·처음 쓸 때 한 번 — 지금 문서만, 못 받으면 null).
   * 받으면 코어가 기억한 다듬기 결과(받기 전 refineFace의 null)만 비운다(코어 0.21.0 clearMeasureRefine — 잠금·끌어온 점·찍은 점은 그대로,
   * 지금 미리 보기부터 곡면 위로). 그사이 다른 문서로 바꿨으면 비우지 않는다(그 문서의 붙잡기 선택이 이미 새로 들어갔다)
   */
  private fetchFaceSurfaces(d: StepDoc): void {
    if (this.faceSurfs.has(d) || !this.surfDocs.has(d) || this.doc !== d) return;
    this.faceSurfs.set(d, 0);
    this.surfWait = Promise.all([this.client.faceSurfaces(), loadCurveTangents().then((m) => m.loadFaceSurfaces())]).then(
      ([p, m]) => {
        this.faceSurfs.set(d, m.reviveFaceSurfaces(p));
        // 코어는 그 커서 자리 미리 보기를 곡면 위로 다시 구한다 — 이름이 바뀌면 코어 미리 보기 알림이 읽는다(108차)
        if (this.doc === d) this.viewer?.clearMeasureRefine();
        // 개체 측정 결과가 곡면 정의를 기다리던 "≈"면 곡면 위로 다시 잰다
        if (this.doc === d && d.ent.result?.approx) this.measureEntityPair(d);
      },
      () => {
        this.faceSurfs.set(d, null);
      },
    );
  }

  /**
   * 다음 프레임에 커서 아래 붙잡을 점을 읽어 상태 막대·측정 띠에 보인다(가상 커서 알림·Shift 뗌·창 흐려짐·잠금 바뀜 뒤 — 앱 쪽 잠금 안내도 맞춘다).
   * 미리 보기 값이 바뀐 것은 코어 알림(onMeasureHoverChange — 108차)이 그 그림 뒤 읽으므로, 이 예약이 코어 그림보다 먼저 돌아 옛 점을 읽어도 그 알림이 고친다
   */
  private scheduleHoverSnap(): void {
    this.hoverSnapRaf = nextFrame(this.hoverSnapRaf, () => {
      this.hoverSnapRaf = 0;
      this.showHoverSnap();
    });
  }

  /**
   * 상태 막대·측정 띠의 스냅 이름(코어 measureHoverSnap)과 잠금 안내를 맞춘다. 코어 미리 보기 알림(측정 중 — 108차), 다음 프레임 읽기, 측정 켜고 끄기가 부른다.
   * 코어 0.99.0~0.102.0은 마우스 미리 보기를 포인터 밖에서 다시 구하거나 버려도(보이기·겉모습·단면·새 장면·붙잡기 선택·곡면 정의) 알리지 않아
   * 106차에 장면을 바꾼 자리 여섯 곳에서 다음 프레임에 읽었다(sceneSnap — 108차에 걷음)
   */
  private showHoverSnap(): void {
    const v = this.viewer;
    // 첫 점 뒤 마지막으로 본 잠글 것이 곡선 접선인지 남긴다(커서가 떠난 뒤 ↓·잠금 단추 — 코어의 "마지막으로 본 방향"과 같은 차례)
    if (v && this.doc && !this.entMeasuring) this.tangents?.track(v);
    // Shift를 누르고 떼거나 이동의 shiftKey로 코어가 건·푼 잠금도 여기서 맞춘다
    this.refreshLock();
    // 끌어온 점 안내 선이 만나는 점(코어 0.29.0 trackDirs { meets })이면 만난 것을 덧붙인 이름(뷰어 조각의 trackdir.ts — "… · X축 위"·"… · 모서리 위"),
    // 첫 점에서 모서리에 수직인 방향 위 점(0.115.0 perpendicularDir)이면 "모서리에 수직"(116차 — 같은 뷰어 조각 이름, Tab으로 돌린 후보도 같은 알림·같은 길)
    const h = v?.measureHoverSnap;
    const name = v && this.doc && v.measureMode && !this.entMeasuring ? (this.guideLabelOf?.(h, this.doc.edges) ?? this.ent!.hoverSnapLabel(h, !!this.tangents?.locked(v))) : null;
    // 118차: 마우스 미리 보기 Tab으로 돌린 동안(코어 0.118.0 cycle)만 이름 뒤에 차례·수 「끝점 2/4」(뷰어 조각 keysnap.ts — 가상 커서 알림과 같은 틀 'order').
    // 이름 마디는 한국어 그대로(번역층이 옮긴다)·차례 마디는 따로 넣고, 같은 글을 화면 언어로 가상 커서 알림 영역에 — Tab을 누른 때만이라 마우스 이동으로는 알리지 않는다
    const c = name && h?.cycle ? this.keySnap?.cycleLabel(name, h.cycle) : undefined;
    const text = c ? c.parts.join('') : name;
    if (text === this.hoverSnapText) return;
    this.hoverSnapText = text;
    for (const el of [this.statusSnap, this.measureHoverEl]) {
      el.hidden = !text;
      if (c) el.replaceChildren(...c.parts);
      else el.textContent = text ?? '';
    }
    if (c) this.keySnap!.live.textContent = c.said;
  }

  /**
   * 잠금 상태가 바뀌었으면(잠근 방향·찍은 점 수·커서 아래에 Shift로 잠글 방향이 있는지·가상 커서가 켜졌는지) 상태 막대·측정 띠의 잠금 안내와 잠금 단추를 고친다.
   * 잠금이 걸렸으면 "잠글 방향이 없습니다" 알림을 거둔다(띠의 잠금 안내와 어긋나지 않게 — 다른 알림은 둔다)
   */
  private refreshLock(): void {
    const v = this.viewer;
    const on = !!v && !!this.doc && v.measureMode && !this.entMeasuring;
    const lock = on ? this.ent!.viewerLockName(v, this.tangents) : null;
    if (lock) this.dropLockFail();
    const can = on && !lock && v.measurePointCount === 1 && (!!v.measureHoverLock || !!this.tangents?.now(v));
    // 217차: 가상 커서를 켜고 끄면(코어 'start'·'end' 알림 → 다음 프레임) 안내도 그때 맞는 키로(켜진 동안 X·Y·Z·L — snap.ts lockHint).
    // 218차: 커서 켜짐 대신 화살표 임자(cursorArrows — 마우스가 들고 날 때·캔버스 초점이 바뀔 때도 부른다)
    const key = on ? `${lock}|${v.measurePointCount}|${can}|${this.cursorArrows()}` : '';
    if (key === this.lockKey) return;
    this.lockKey = key;
    this.updateStatus();
    // 코어는 잠금이 바뀐 다음 그림에서 커서 아래 점을 다시 구한다 — 그 뒤 붙잡은 점 이름("… · 잠금")도 다시 읽는다
    if (on) requestAnimationFrame(() => this.scheduleHoverSnap());
  }

  private dropLockFail(): void {
    this.lockFailClose?.();
    this.lockFailClose = null;
  }

  /** 지금 측정 잠금 안내(상태 막대·측정 띠 — 안내 글과 따로) */
  private measureLockHint(): string | null {
    const v = this.viewer;
    if (!v || !this.doc || !v.measureMode || this.entMeasuring) return null;
    return this.ent!.viewerLockHint(v, this.touch, this.tangents, this.cursorArrows());
  }

  /**
   * 218차: 3D 보기가 받은 화살표가 가상 커서 몫인지(keys.ts arrowOwner — 커서가 켜졌거나, 3D 보기에 초점이 있고 마우스·펜이 밖이면 화살표는 커서 켜기·옮기기).
   * 그동안 두 점 측정 방향 잠금은 X·Y·Z·L(뷰어 조각 keysnap.ts lockKey가 고르기 호스트 — 앱 자신 — 에서 읽는다)이고 잠금 안내도 그 키. 초점이 3D 보기 밖이면 화살표는 앱 잠금(onKey)
   */
  cursorArrows(): boolean {
    const v = this.viewer;
    return !!v && arrowOwner(!!v.keyboardCursor, this.pointerIn || document.activeElement !== v.canvas) === 'core';
  }

  /**
   * 곡선 모서리 끝의 접선 잠금 Shift(tangent.ts key): 창 keydown 캡처 단계에서 코어보다 먼저 모든 키를 받는다 — Shift 누름은 커서 아래가 곡선 위면 접선으로 잠그고
   * (코어는 잠금이 있으면 Shift를 넘긴다 — 곡선 위가 아니면 아무것도 하지 않아 코어가 제 판정으로 잠근다), 122차: 그 누름 뒤 첫 Shift+Tab은 접선 잠금을 되돌려
   * 코어 마우스 Tab 돌리기에 넘기고 다른 키는 되돌리기를 버린다(코어 0.120.0이 남긴 앱 몫). 뗌(false)은 keyup·창 흐려짐·Shift 없이 움직임.
   * 코어 Tab 돌리기가 그 Shift+Tab을 받았으면 true(사건은 tangent.ts가 멈춘다)
   */
  private tangentShift(ev: KeyboardEvent | false): boolean {
    const v = this.viewer;
    const t = this.tangents;
    if (!v || !t || !this.doc || this.entMeasuring) return false;
    const r = ev ? t.key(v, ev) : +t.shiftUp(v);
    if (r) this.refreshLock();
    return r > 1;
  }

  /** ↓·잠금 단추의 지금 방향: 곡선 접선이 먼저(tangent.ts — 커서 아래가 그 곡선 위일 때), 아니면 코어 판정 */
  private lockNow(v: Viewer3d): boolean {
    return this.tangents ? this.tangents.lockNow(v) : v.setMeasureInferenceLock(true);
  }

  /** 측정 잠금 풀기(앱이 건 접선 잠금 기록도) */
  private unlockMeasure(v: Viewer3d): void {
    v.setMeasureInferenceLock(false);
    this.tangents?.forget();
  }

  /** 잠글 방향이 없을 때 알림(손가락 기기는 정밀 조준으로 맞추는 법) */
  private lockFailed(): void {
    this.dropLockFail();
    this.lockFailClose = this.toast(
      this.touch ? '잠글 방향이 없습니다: 길게 눌러 조준하며 축·모서리와 나란한 방향에 맞춘 뒤 누르십시오' : '잠글 방향이 없습니다: 커서를 축·모서리와 나란한 방향에 맞춘 뒤 누르십시오',
      'warn',
      3200,
    );
  }

  /** 측정 띠 잠금 단추: 잠겼으면 풀고, 아니면 지금 방향을 잠근다(코어가 정한다 — 없으면 맞추는 법을 알린다) */
  private toggleMeasureLock(): void {
    const v = this.viewer;
    if (!v?.measureMode || this.entMeasuring) return;
    if (v.measureInferenceLock) this.unlockMeasure(v);
    else if (!this.lockNow(v)) this.lockFailed();
    this.refreshLock();
  }

  /** 두 점 측정 중 화살표(→·←·↑ X·Y·Z축, ↓ 지금 방향 — 같은 키로 풀기). 패널·메뉴에 초점이 있으면 그쪽 키. 처리했으면 true */
  private arrowMeasureLock(ev: KeyboardEvent): boolean {
    if (ev.shiftKey || !ev.key.startsWith('Arrow')) return false;
    const t = ev.target;
    if (t instanceof Element && t !== document.body && t !== document.documentElement && !this.hostEl.contains(t)) return false;
    // 270차: 누르고 있는 되풀이는 받는지만(같은 키로 풀기라 반복마다 잠금 ↔ 풀기가 뒤집혔다 — keysnap.ts lockKey X·Y·Z·L과 같은 hold)
    return this.lockArrow(ev.key, ev.repeat);
  }

  /** 두 점 측정 방향 잠금 키 하나(화살표 이름 — 216차: 가상 커서가 켜진 동안의 X·Y·Z·L도 뷰어 조각 keysnap.ts lockKey가 그 화살표로). 받으면 true, hold(되풀이)면 받는지만 */
  lockArrow(key: string, hold = false): boolean {
    const v = this.viewer;
    if (!v?.measureMode || this.entMeasuring) return false;
    const want = this.ent!.arrowLock(key, v.measurePointCount, v.measureInferenceLock);
    if (want === null || hold) return want !== null;
    if (want === false) this.unlockMeasure(v);
    else if (want === true) {
      if (!this.lockNow(v)) this.lockFailed();
    } else {
      this.tangents?.forget();
      if (!v.setMeasureInferenceLock(want)) this.lockFailed();
    }
    this.refreshLock();
    return true;
  }

  toggleMeasure(on = !this.measuring): void {
    const v = this.viewer;
    if (!v) return;
    if (on !== this.measuring) this.aim?.cancel();
    if (on) this.multiPick = false;
    const ent = on && this.measureKind === 'entities';
    // 측정은 제자리 형상으로(분해를 접는다)
    if (on) this.collapseExplode();
    // 축이 곡면을 뚫는 점에 쓸 곡면 정의를 미리 받는다(B-스플라인 등이 있는 문서만)
    if (on && !ent && this.doc) this.fetchFaceSurfaces(this.doc);
    // 두 점은 코어 측정 모드, 개체는 코어 측정을 끄고 고르기 알림(윤곽선 포함)으로 모은다
    v.setMeasureMode(on && !ent);
    this.setEntMeasuring(ent);
    this.tangents?.reset();
    if (this.doc && !on) this.doc.measure = null;
    if (on) {
      this.paint();
      if (this.faceMode) this.faceMode = false;
      if (this.doc) resetSelection(this.doc);
      this.panel.onSelection();
    }
    v.setPickEdges(ent || this.faceMode);
    // 66차: 개체 측정을 켜고 끄면(모서리 고르기·면 고르기 끔) 켜진 가상 커서의 후보도 다시(두 점 측정은 코어 측정 후보 — 코어가 다시 구하지 않는다)
    this.keySnap?.sync();
    this.showHoverSnap();
    this.panel.onMeasure();
    this.toolbar.refresh();
    this.updateStatus();
  }

  /** 측정 종류 바꾸기(측정 중이면 그 종류로 다시 시작) */
  setMeasureKind(k: MeasureKind): void {
    if (this.measureKind === k) return;
    this.measureKind = k;
    if (this.measuring) {
      this.toggleMeasure(false);
      this.toggleMeasure(true);
    } else this.refreshBar();
  }

  /** 개체 측정 켜고 끄기(끄면 누른 개체·덧그림을 지운다) */
  private setEntMeasuring(on: boolean): void {
    const v = this.viewer;
    if (this.entMeasuring && !on) this.clearEntities();
    this.entMeasuring = on;
    if (v) v.canvas.style.cursor = on || v.measureMode ? 'crosshair' : '';
    // 최소 거리를 곡면 위로 다듬을 곡면 정의를 미리 받는다(B-스플라인 등 — 두 개체를 누르기 전에)
    if (on && this.doc) this.fetchFaceSurfaces(this.doc);
  }

  /** 개체 측정: 누른 개체와 결과·강조·덧그림 지우기 */
  clearEntities(): void {
    const d = this.doc;
    if (d) d.ent = { picks: [], result: null };
    this.entClosest?.cancel();
    this.drawMarks();
    this.paint({ ...this.hi, ranges: null });
    this.panel.onMeasure();
    this.updateStatus();
  }

  /** 누른 것 → 개체(면·모서리·꼭짓점·가운데 점·단면·점) — E는 코어 조각의 개체 측정 계산 */
  private toPicked(E: typeof import('./viewerkit'), d: StepDoc, v: Viewer3d, p: Pick3d, pointerType: string): Picked | null {
    if (p.section && p.normal) return E.pickedSection(p.id, [...p.point], [...p.normal]);
    if (p.kind === 'edge') {
      const ep = this.findEdge(d, p);
      if (!ep) return E.pickedPoint(p.id, [...p.point], '모서리 위 점');
      // 화면에서 끝점·가운데 점 가까이면 그 점(터치는 넓게)
      const snap = E.snapOnEdge(ep, p.point, (q) => v.project(q), pointerType === 'touch' ? 18 : 9);
      return E.pickedEdge(ep, [...p.point], snap);
    }
    if (p.kind === 'mesh') {
      const fp = this.findFace(d, p);
      return fp ? E.pickedFace(fp, [...p.point]) : E.pickedPoint(p.id, [...p.point], '면 위 점');
    }
    return E.pickedPoint(p.id, [...p.point]);
  }

  /** 개체 측정의 누르기: 둘째 개체면 재고, 셋째면 새로 시작한다(빈 곳은 무시) */
  private onEntityPick(p: Pick3d | null, pointerType: string): void {
    const d = this.doc;
    const v = this.viewer;
    const E = this.ent;
    if (!d || !v || !p || !E) return;
    const picked = this.toPicked(E, d, v, p, pointerType);
    if (!picked) return;
    if (d.ent.picks.length >= 2) d.ent = { picks: [], result: null };
    d.ent.picks.push(picked);
    if (d.ent.picks.length === 2) this.measureEntityPair(d, false);
    else {
      d.ent.result = null;
      this.entClosest?.cancel();
    }
    this.showEntities();
    this.panel.onMeasure();
    this.updateStatus();
  }

  /** 개체 측정 최소 거리 나눠 돌리기(62차 — viewerkit 조각 EntClosest, 측정 짝마다) */
  private entClosest: InstanceType<typeof import('./viewerkit').EntClosest> | null = null;

  /**
   * 누른 두 개체를 잰다(해석적으로 못 재는 최소 거리는 곡선 접선 조각을 받았으면 B-rep 곡면·곡선 정의로 다듬는다 — exactdist.ts).
   * 62차: 그 최소 거리(고른 두 개체 사이·부품 사이)는 코어 나눠 돌리기(EntClosest — closestPointsAsync)로 구한다 — 구하는 동안은 결과 없이(누른 개체 이름만)
   * 두고, 다 구하면 다시 잰다(46차 받기와 같은 꼴). 짝을 처음 잴 때 측정 기록에 남기고, 다시 재면 그 줄 값을 고친다.
   * show면 강조·덧그림·패널도 다시(곡면 정의를 받은 뒤·최소 거리를 다 구한 뒤 다시 잴 때)
   */
  private measureEntityPair(d: StepDoc, show = true): void {
    const v = this.viewer;
    const E = this.ent;
    if (!v || !E || d.ent.picks.length !== 2) return;
    const [a, b] = d.ent.picks as [Picked, Picked];
    const diag = this.sceneDiag(d);
    const meshOf = (id: string) => sceneNow(d).meshes.find((m) => m.id === id);
    const again = () => this.doc === d && this.measureEntityPair(d);
    const near = (this.entClosest ??= new E.EntClosest()).get(d.ent, a, b, v, meshOf, again);
    if (!near) {
      d.ent.result = null;
      if (show) this.showEntities();
      return;
    }
    d.ent.result = E.measurePicked(a, b, {
      size: E.armSize(a, b, diag),
      ...near,
      // 곡면·곡선 다듬기(접선 조각 exactdist.ts entRefine — 부품 사이 오목한 자리 받기는 시간 조각으로, 받으면 다시 잰다 — 그때 최소 거리는 EntClosest가 기억한 답)
      ...this.exactOf?.entRefine(d, diag, this.surfDocs.has(d) ? (t, f) => this.faceSurfaceAt(d, t, f) : null, again),
    });
    // 처음 잰 짝이면 측정 기록에 남기고, 곡면 정의를 받은 뒤 다시 쟀으면 이 짝의 측정 기록 줄도 그 값으로(CSV에 앞의 "≈" 값이 남지 않게)
    const rows = this.entLogged.get(d.ent);
    if (!rows) {
      const fresh = d.ent.result.lines.map((l): EntityRecord => ({ type: 'entity', label: l.label, unit: l.unit, value: l.value, ...(l.approx ? { approx: true } : {}), a: a.title, b: b.title }));
      for (const r of fresh) logMeasure(d, r);
      this.entLogged.set(d.ent, fresh);
    } else
      d.ent.result.lines.forEach((l, i) => {
        const r = rows[i];
        if (r?.label !== l.label) return;
        r.value = l.value;
        if (l.approx) r.approx = true;
        else delete r.approx;
      });
    if (!show) return;
    this.showEntities();
    this.panel.onMeasure();
    this.updateStatus();
  }

  /** 개체 측정 짝(d.ent)마다 남긴 측정 기록 줄(다시 잴 때 값을 고친다) */
  private entLogged = new WeakMap<StepDoc['ent'], EntityRecord[]>();
  private diagOf = new WeakMap<StepDoc, number>();
  /** 장면 범위 대각선(문서마다 한 번 잰다) */
  private sceneDiag(d: StepDoc): number {
    let r = this.diagOf.get(d);
    if (r === undefined) {
      // 63차: 코어 sceneBounds는 뷰어 조각에서(개체 측정 중에만 부른다 — 조각을 받은 뒤)
      const b = d.scene.bounds && !boxIsEmpty(d.scene.bounds) ? d.scene.bounds : this.ent!.sceneBounds(d.scene);
      r = boxIsEmpty(b) ? 0 : Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]);
      this.diagOf.set(d, r);
    }
    return r;
  }

  /** 개체 측정 강조(누른 면 삼각형·모서리 윤곽선)와 덧그림(거리·각 선, 값 글, 원 중심) */
  private showEntities(): void {
    const v = this.viewer;
    const d = this.doc;
    const E = this.ent;
    if (!v || !d || !E) return;
    const ranges = new Map<string, { prims: { start: number; count: number }[]; edges: { start: number; count: number }[] }>();
    for (const p of d.ent.picks) {
      const r = ranges.get(p.meshId) ?? { prims: [], edges: [] };
      if (p.what === 'face' && p.face) r.prims.push({ start: p.face.triStart, count: p.face.triangles });
      else if (p.what === 'edge' && p.edge) r.edges.push({ start: p.edge.segStart, count: p.edge.segCount });
      else continue;
      ranges.set(p.meshId, r);
    }
    this.paint({ ranges: ranges.size ? ranges : null });
    this.drawMarks();
  }

  /**
   * 지금 화면을 PNG로(손가락 기기는 공유 시트가 되면 공유, 아니면 내려받기).
   * 359차: 그림을 기다리는 사이 문서가 바뀌면(다른 파일 열기·곡면 품질 다시 읽기 — showDoc) 떠난 문서의 그림은 건네지 않는다(알림·기록 없이 — 늦게 온 결과 버림).
   * 큰 그림 저장·STL/OBJ·CSV 둘도 같은 꼴(기다림 바로 뒤 같은 문서 확인)
   */
  async savePng(): Promise<void> {
    const v = this.viewer;
    const d = this.doc;
    if (!v || !d) return;
    try {
      const b = await v.toBlob('image/png');
      if (this.doc !== d) return;
      // 279차: 파일 이름은 다듬은 줄기 + 꼴(filename.ts safeFileName — 금지·제어·방향 글자·예약 이름·255바이트·빈 이름; 뷰어 조각 — 뷰어가 있으면 있다)
      const how = await this.deliver(b, this.ent!.safeFileName(stemName(d.name), '.png'));
      if (how === 'cancelled') return;
      trackExport('png');
      this.toast(how === 'shared' ? '지금 화면 그림을 공유했습니다.' : '지금 화면을 PNG로 저장했습니다.');
    } catch (e) {
      this.toast(imageSaveFailed(e), 'error');
    }
  }

  /** 큰 그림 저장 선택(이 세션 동안 기억) */
  private imageOpts = { scale: 2, transparent: false, overlays: true };

  /** 그림 저장 대화 상자: 크기(1~4배, 실제 화소 — 4096² 한도), 바탕(테마·투명), 덧그림(측정·좌표축·단면 표시) — 본문은 viewerkit 조각(imagedlg.ts, 62차) */
  showImageDialog(): void {
    const v = this.viewer;
    if (!v || !this.doc || !this.ent) return;
    openDialog(
      '그림 저장',
      this.ent.imageDialogBody(v, this.imageOpts, (o) => {
        this.imageOpts = o;
        void this.saveImage(o);
      }),
      { cls: 'image' },
    );
  }

  /** 화면 밖에서 다시 그린 큰·투명 그림 저장(손가락 기기는 공유 시트) */
  async saveImage(o: { scale: number; transparent: boolean; overlays: boolean }): Promise<void> {
    const v = this.viewer;
    const d = this.doc;
    if (!v || !d) return;
    // 544차: 덧그림 「형상만」은 바닥 격자와 축선도 뺀다(전에는 투명 그림에도 남았다) — 코어는 이 부름 안에서 바로 그리므로 그동안만 끄고, 화면을 다시 그리기 전에 되돌린다
    if (!o.overlays && v.gridVisible) {
      v.setGridVisible(false);
      queueMicrotask(() => v.setGridVisible(true));
    }
    try {
      const size = v.snapshotSize({ scale: o.scale });
      const b = await v.toBlob({ type: 'image/png', scale: o.scale, transparent: o.transparent, overlays: o.overlays });
      if (this.doc !== d) return;
      const how = await this.deliver(b, this.ent!.imageFileName(stemName(d.name), o));
      if (how === 'cancelled') return;
      trackExport('png');
      this.toast(how === 'shared' ? `그림을 공유했습니다(${size.width} × ${size.height} 화소).` : `PNG를 저장했습니다(${size.width} × ${size.height} 화소).`);
    } catch (e) {
      this.toast(imageSaveFailed(e), 'error');
    }
  }

  // ───────────────────────── 내보내기·공유·보기 링크 ─────────────────────────

  /** 파일 건네기: 손가락 기기에서 파일 공유가 되면 공유 시트, 아니면 내려받기 */
  private async deliver(blob: Blob, name: string): Promise<'shared' | 'saved' | 'cancelled'> {
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    if (this.touch && typeof nav.share === 'function' && typeof File === 'function') {
      const file = new File([blob], name, { type: blob.type || 'application/octet-stream' });
      try {
        if (nav.canShare?.({ files: [file] })) {
          await nav.share({ files: [file], title: name });
          return 'shared';
        }
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
        // 공유가 막히면(권한·형식) 내려받기로
      }
    }
    const a = h('a', { href: URL.createObjectURL(blob), download: name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    return 'saved';
  }

  /**
   * 224차: 내보내기 조각(STL·OBJ·CSV — export.ts)을 받는다. 받지 못하면 알림과 「다시 시도」(retry — 그 명령을 처음부터)를 띄우고 undefined
   * (전에는 처리하지 않은 거절로 아무 알림 없이 끝났다)
   */
  private exporter(retry: () => unknown) {
    return import('./export').catch(this.fail('내보내기 기능을 받지 못했습니다.', retry));
  }

  /** 보이는(또는 고른 것 가운데 보이는) 그물을 STL·OBJ·GLB(556차 — 색 · 제품 나무까지)로 */
  async exportMesh(format: MeshFormat, which: 'visible' | 'selected'): Promise<void> {
    const d = this.doc;
    const v = this.viewer;
    if (!d || !v) return;
    const pick = which === 'selected' ? new Set(selectionItemIds(d)) : null;
    const meshes = d.scene.meshes.filter((m) => (!pick || pick.has(m.id)) && v.isVisible(m.id));
    if (!meshes.length) {
      this.toast('내보낼 형상이 없습니다(보이는 메시가 없음).', 'warn');
      return;
    }
    const u = this.doc?.scene.units ?? 'unknown';
    const head = `OpenCAD STEP viewer - ${d.name} - units ${u}`;
    const x = await this.exporter(() => this.exportMesh(format, which));
    if (!x) return;
    // 359차: 조각을 받는 사이 문서가 바뀌면(다른 파일 열기·다시 읽기) 떠난 문서의 메시는 건네지 않는다(savePng 꼴)
    if (this.doc !== d) return;
    // 257차: 아주 큰 모형의 STL 버퍼·OBJ 글(RangeError — 휴대폰은 한도가 작다)이나 임시 주소(메모리)가 실패하면 실패 알림
    // (전에는 메뉴가 버린 약속의 처리하지 않은 거절로 아무 알림 없이 끝났다)
    // 515차: 원점에서 1 km 넘게 먼 모형의 STL은 원점 가까이로 옮겨 담고 알린다(export.ts farShift — 전에는 32비트 좌표라 1e7 mm 둘레에서 1 mm 눈금으로 뭉개졌다)
    const shift = format === 'stl' ? x.farShift(meshes, u) : null;
    const glb = format === 'glb';
    try {
      const blob = new Blob(glb ? x.meshesToGlb(meshes, d.products, stemName(d.name), u).parts : [shift ? x.meshesToStl(meshes, head, shift) : x.meshesToObj(meshes, head)], { type: glb ? 'model/gltf-binary' : `model/${format}` });
      if ((await this.deliver(blob, this.ent!.safeFileName(stemName(d.name), `${this.ent!.partialTail(d)}${pick ? '-selection' : ''}.${format}`))) === 'cancelled') return;
    } catch (e) {
      this.toast(exportFailed(e), 'error');
      return;
    }
    // 방문 통계에는 GLB 갈래가 없다(opencad-site-kit ExportFormat)
    if (format !== 'glb') trackExport(format);
    let tris = 0;
    for (const m of meshes) tris += Math.floor((m.indices ? m.indices.length : m.positions.length / 3) / 3);
    const done = `${format.toUpperCase()}로 내보냈습니다: 메시 ${fmtCount(meshes.length)}개 · 삼각형 ${fmtCount(tris)}개 · 단위 ${glb ? 'm' : u === 'unknown' ? '모름' : u === 'inch' ? 'in' : u}.`;
    const far = shift && x.farNote(shift);
    const cut = this.ent!.partialNote(d);
    // 551차: 내보낸 범위(모두 · 고른 부품)에 파일이 숨긴 형상이 있으면 뺐다고(격리 중이거나 여러 개를 고른 것이면 고른 만큼이라 말하지 않는다)
    const at = pick && d.selKey ? productAt(d.products, d.selKey) : null;
    const notes = [...(cut ? [cut] : []), ...(far ? [far] : []), ...(glb ? x.glbNotes(u) : []), ...x.viewNotes(!!v.section, spread(d), glb && (this.partColors || translucentView(d))), ...this.ent!.leftOut(d, at ? [at] : pick || d.vis.isolated ? [] : d.products)];
    this.toast(notes.length ? [done, ...notes] : done, far || cut ? 'warn' : 'info', notes.length ? 9000 : 3500);
  }

  /**
   * 글을 클립보드로(안 되면 파일로 건넨다). 257차: 건넸으면 true — 공유를 그만두면 알림 없이, 파일로도 건네지 못하면(임시 주소 — 메모리) 실패 알림과 false
   * (전에는 처리하지 않은 거절로 아무 알림 없이 끝났고, 그만둔 공유에도 「…파일로 저장했습니다」 알림과 내보내기 기록이 남았다)
   */
  private async copyText(text: string, fileName: string, what: string): Promise<boolean> {
    // 230차(WCAG 3.1.2): what은 원문(한국어 앱 낱말) — 앱 글 칸 알림이라 번역층이 틀 값도 옮긴다(전에는 화면 언어로 미리 옮긴 낱말을 끼워, 알림이 떠 있는 동안 언어를 바꾸면 앞 언어 낱말이 남았다)
    try {
      await navigator.clipboard.writeText(text);
      this.toast(`${what}을(를) 클립보드에 복사했습니다.`, 'info', 3500, undefined, false, true);
      return true;
    } catch {
      try {
        if ((await this.deliver(new Blob([text], { type: fileName.endsWith('.csv') ? 'text/csv' : 'text/plain' }), fileName)) === 'cancelled') return false;
      } catch (e) {
        this.toast(exportFailed(e), 'error');
        return false;
      }
      this.toast(`클립보드를 쓸 수 없어 ${what}을(를) 파일로 저장했습니다.`, 'warn', 3500, undefined, false, true);
      return true;
    }
  }

  /** 측정 기록(거리·고른 면)을 CSV로 복사 */
  async copyMeasureCsv(): Promise<void> {
    const d = this.doc;
    if (!d || !d.measureLog.length) return;
    const x = await this.exporter(() => this.copyMeasureCsv());
    if (!x) return;
    if (this.doc !== d) return;
    const rows = x.measureRows(d.measureLog, this.fmt, (k) => translateUi(k));
    const ok = await this.copyText(`\ufeff${x.toCsv(rows)}`, this.ent!.safeFileName(stemName(d.name), '-measure.csv'), '측정 기록 CSV');
    // 257차: 내보내기 기록은 건넸을 때만(공유를 그만두거나 파일로도 건네지 못하면 남기지 않는다)
    if (ok) trackExport('csv');
  }

  /** 의미 PMI 표를 CSV로 복사 */
  async copyPmiCsv(): Promise<void> {
    const d = this.doc;
    if (!d || !d.pmi.semantic.length) return;
    const rows: (string | number)[][] = [[translateUi('종류'), translateUi('이름'), translateUi('값'), translateUi('이어진 면 수'), 'STEP #']];
    // 226차: 종류 이름 표는 뷰어 조각(pmiview.ts — 문서가 있으면 조각도 있다: 문서는 showDoc에서만 두고 그 앞에 뷰어를 만든다)
    for (const x of d.pmi.semantic) rows.push([translateUi(this.ent!.semanticLabel(x.type)), x.name, x.value, x.faces?.length ?? 0, x.file ? `${x.stepId} (${x.file})` : x.stepId]);
    const x = await this.exporter(() => this.copyPmiCsv());
    if (!x) return;
    if (this.doc !== d) return;
    const ok = await this.copyText(`\ufeff${x.toCsv(rows)}`, this.ent!.safeFileName(stemName(d.name), '-pmi.csv'), 'PMI 표 CSV');
    if (ok) trackExport('csv');
  }

  /**
   * 553차: 부품표(bom.ts — 파일의 제품 구조에 놓인 부품을 모두 센다)를 CSV 파일로. 표라서 클립보드가 아니라 파일로 건넨다(붙여 넣으면 쉼표 글이 한 칸에 들어간다).
   * 부피를 아직 적분하는 중이면 끝난 뒤에 — 근삿값이 섞인 표를 말없이 건네지 않는다. 그새 다른 문서를 열면 그만둔다
   */
  async saveBomCsv(): Promise<void> {
    const d = this.doc;
    if (!d) return;
    const x = await this.exporter(() => this.saveBomCsv());
    if (!x || this.doc !== d) return;
    if (d.props.state === 'running') {
      const wait = this.measured(d, '부피를 구하는 중입니다 — 끝나면 부품표를 저장합니다.');
      // 기다리는 동안 다시 눌러도 한 번만 저장한다
      if (d.props.csv) return;
      d.props.csv = true;
      const same = await wait;
      d.props.csv = false;
      if (!same) return;
    }
    const b = this.ent!.bomRows(d, this.fmt, (k) => translateUi(k));
    if (!(await this.saveRows(x, b.rows, '-parts.csv'))) return;
    // 자리 수 · 깊이 한도로 다 놓지 못한 파일(해석 경고)이면 개수가 모자란다
    const cut = this.ent!.partialNote(d);
    const notes = [...(b.hidden && !d.hiddenShown ? ['파일이 숨긴 부품도 세고 "비고" 칸에 적었습니다.'] : []), ...(cut ? [cut] : [])];
    this.toast([`부품표를 CSV로 저장했습니다: 부품 ${fmtCount(b.kinds)}종 · ${fmtCount(b.pieces)}개.`, ...notes], cut ? 'warn' : 'info', notes.length ? 9000 : 3500);
  }

  /** 면 표에 식이 없는 곡면의 정의(그런 면이 없는 문서면 null) */
  surfacesOf(d: StepDoc): ReturnType<ParseClient['faceSurfaces']> | null {
    return this.surfDocs.has(d) ? this.client.faceSurfaces() : null;
  }

  /** 부피 적분이 끝나거나 멈추기를 기다린다: 부품의 종류와 번호는 부피까지 보고 가른다(bom.ts). 그사이 다른 문서를 열었으면 false */
  async measured(d: StepDoc, why: string): Promise<boolean> {
    if (d.props.state === 'running') {
      const close = this.toast(why, 'info', 9000);
      const { ended } = d.props;
      await new Promise<void>((ok) => (d.props.ended = () => (ended?.(), ok())));
      close();
    }
    return this.doc === d;
  }

  /** 566차: 연 문서를 고른 앞 판과 견준다(compareview.ts — 셈은 견주기 워커) */
  async compare(file: File): Promise<void> {
    const d = this.doc;
    const m = await import('./compareview').catch(this.fail('견주기 기능을 받지 못했습니다.', () => void (this.doc === d && this.compare(file))));
    if (!m || !d || this.doc !== d) return;
    d.compare?.stop();
    await (d.compare = new m.CompareView(this, this.panel, d, file)).start();
  }

  /** 557차: 구멍 표를 CSV 파일로(560차: 구멍 자리 · 단면 성질도, 566차: 견준 차이도) */
  async saveHoles(rows: (label: (ko: string) => string) => (string | number)[][], what?: 'section' | 'seats' | 'compare'): Promise<void> {
    const d = this.doc;
    const x = await this.exporter(() => this.saveHoles(rows, what));
    if (!x || !d || this.doc !== d) return;
    const [tail, note] =
      what === 'section'
        ? ['-section.csv', '단면 성질을 CSV로 저장했습니다.']
        : what === 'seats'
          ? ['-hole-positions.csv', '구멍 자리를 CSV로 저장했습니다.']
          : what
            ? ['-compare.csv', '차이 목록을 CSV로 저장했습니다.']
            : ['-holes.csv', '구멍 표를 CSV로 저장했습니다.'];
    if (await this.saveRows(x, rows((k) => translateUi(k)), tail!)) this.toast(note!);
  }

  /** 560차: 단면 성질을 탭으로 나눈 글로 복사(표 프로그램에 붙이면 칸이 나뉜다) */
  async copySheet(text: (label: (ko: string) => string) => string): Promise<void> {
    await this.copyText(text((k) => translateUi(k)), this.ent!.safeFileName(stemName(this.doc!.name), '-section.txt'), '단면 성질');
  }

  /** 558차: 고른 평평한 면의 윤곽을 실제 크기 DXF로(facedxf.ts). 만들 수 없는 면이면 까닭만 */
  async saveFaceDxf(faces?: readonly FacePick[]): Promise<void> {
    const d = this.doc;
    if (!d) return;
    const pick = faces ?? this.ent!.chosenFaces(d);
    const x = await this.exporter(() => void (this.doc === d && this.saveFaceDxf(pick)));
    if (!x || this.doc !== d) return;
    await this.saveDxf(x.faceDxf(d, pick));
  }

  /** 559차: 켜 둔 단면이 자른 자리의 윤곽을 실제 크기 DXF로(sectiondxf.ts — 보이는 부품만). 면 표에 식이 없는 곡면은 정의를 받은 뒤에 */
  async saveSectionDxf(): Promise<void> {
    const d = this.doc;
    const plane = this.viewer?.section;
    if (!d || !plane) return;
    const x = await this.exporter(() => void (this.doc === d && this.saveSectionDxf()));
    this.fetchFaceSurfaces(d);
    await this.surfWait;
    const v = this.viewer;
    if (!x || !v || this.doc !== d) return;
    const r = x.sectionDxf(d, plane, (id) => v.isVisible(id), this.faceSurfs.get(d) || null);
    await this.saveDxf(r.text ? { ...r, notes: [...r.notes, ...x.viewNotes(false, spread(d))] } : r);
  }

  /** 587차: 조립 차례의 목록을 패널에(stepview.ts). 분해 보기가 그 차례를 따라간다 */
  async showSteps(): Promise<void> {
    const d = this.doc;
    const again = this.fail('조립 차례를 받지 못했습니다.', () => void (this.doc === d && this.showSteps()));
    const m = await this.loadExplode().then(() => import('./stepview')).catch(again);
    if (m && d && this.doc === d) m.openSteps(this, this.panel, d, this.explodeUi!.orderFor(d));
  }

  /** 587차: 그 목록에서 투영도 PDF 대화 상자로 */
  stepsPdf(): void {
    this.draw.how = 'steps';
    void this.showPdfDialog();
  }

  /** 그리는 중인 투영도를 멈추는 함수(562차) */
  private stopDrawing: (() => void) | null = null;

  /** 투영도에 넣을 것(563차 중심선 · 전체 치수, 564차 구멍 표 · 꼬리표, 579차 부품 번호 · 부품표)과 PDF의 그림 · 용지 · 축척(565차). 이 창에서만 기억한다 */
  private draw: DrawOptions = { notes: true, holes: true, parts: true, how: 'third', paper: '', scale: 0 };

  /** 562차: 보이는 부품을 지금 보는 방향, 또는 앞 · 위 · 오른쪽에서 본 선을 실제 크기 DXF로(projectrun.ts — 셈은 투영도 워커). 563차: 켜 둔 단면의 단면도도. 565차: pdf면 고른 용지와 축척의 PDF로. 앞의 것이 아직 돌면 멈추고 새로. 580차: kind가 apart면 지금 보는 방향을 분해 보기로 벌린 자리(누른 때의 것 — 다시 시도해도 그대로)로. 584차: steps면 조립 차례를 한 쪽에 한 단계씩(PDF만) */
  async saveProjection(kind: DrawHow, pdf = false, apart = kind === 'apart' ? this.lookMoves : null): Promise<void> {
    const steps = kind === 'steps';
    const how = steps || kind === 'apart' ? 'view' : kind;
    const d = this.doc;
    const v = this.viewer;
    if (!d || !v) return;
    const meshes = d.scene.meshes.filter((m) => v.isVisible(m.id));
    const [cam, plane, sliced] = [v.getCamera(), v.section, how === 'section'];
    // 574차: 누른 때의 목록(바꾸면 새 배열이라 기다리는 동안에도 그대로)
    const cuts = (!sliced && !apart && !steps && d.cuts?.length && d.cuts) || null;
    if ((sliced && !plane) || apart?.size === 0) return;
    if (!meshes.length) return void this.toast('내보낼 형상이 없습니다(보이는 메시가 없음).', 'warn');
    const again = (): void => void (this.doc === d && this.saveProjection(kind, pdf, apart));
    const x = await this.exporter(again);
    if (!x || this.doc !== d) return;
    // 579차: 부품 번호와 부품표
    const parts = steps || this.draw.parts ? await this.ent!.partsFor(d, meshes, (why) => this.measured(d, why)) : undefined;
    if (parts === null || this.doc !== d) return;
    this.stopDrawing?.();
    const job = x.runProjection(d, meshes, cam, { how, steps, ...(steps && d.order?.steps ? { hand: d.order.steps } : {}), ...(apart ? { apart } : {}), notes: this.draw.notes, ...(this.draw.holes ? { holes: this.display } : {}), ...(parts ? { parts } : {}), ...(pdf ? { sheet: x.sheetAsk(this.draw, this.ent!.paperName(d)) } : {}), ...(sliced && plane ? { plane: { normal: plane.normal, offset: plane.offset } } : {}), ...(cuts ? { cuts: x.cutAsks(cuts) } : {}) }, this.surfacesOf(d), (msg, stop) => this.toast(msg, 'info', 864e5, { label: '멈추기', run: stop }, true));
    this.stopDrawing = job.stop;
    const r = await job.done.catch((e: unknown) => void (e instanceof Event ? this.fail('투영도 기능을 받지 못했습니다.', again)(e) : this.toast(exportFailed(e), 'error')));
    if (this.stopDrawing === job.stop) this.stopDrawing = null;
    if (r && this.doc === d) await this.saveDxf(r.text ? { ...r, notes: [...r.notes, ...(cuts ? x.strayNote(d, cuts, plane) : []), ...x.viewNotes(!!plane && !sliced && !cuts, !apart && !steps && spread(d))] } : r);
  }

  /** 565차: 투영도 PDF 대화 상자 — 본문은 내보내기 조각(pdfdlg.ts) */
  async showPdfDialog(): Promise<void> {
    const d = this.doc;
    const x = await this.exporter(() => void (this.doc === d && this.showPdfDialog()));
    if (x && d && this.doc === d) openDialog('투영도 PDF로 저장', x.pdfDialogBody(this.draw, this.sectionOn, this.lookMoves.size > 0, x.cutBlock(this, d), (how) => void this.saveProjection(how, true), x.piecesOf(d.products, d.scene.meshes.filter((m) => this.isVisible(m.id))) > 1, () => void this.showSteps(), !!d.order?.steps), { cls: 'image', note: this.ent!.partialNote(d) });
  }

  /** 574차: 도면에 넣을 단면의 목록 */
  async showCuts(): Promise<void> {
    const d = this.doc;
    const x = await this.exporter(() => void (this.doc === d && this.showCuts()));
    if (x && d && this.doc === d) x.openCuts(this, d);
  }

  /** 투영도 메뉴(내보내기 메뉴의 「투영도 DXF로 저장…」 — 항목은 뷰어 조각 projectmenu.ts). 켜고 끄는 항목을 누르면 다시 연 메뉴에서도 초점이 그 항목(focus째)이다 */
  private openProjectMenu(at: HTMLElement, focus = 0): void {
    const items = this.ent!.projectItems(
      this.draw,
      { cuts: this.doc?.cuts?.length ?? 0, sliced: this.sectionOn, apart: this.lookMoves.size > 0 },
      (how) => void this.saveProjection(how),
      (i) => this.openProjectMenu(at, i),
      () => void this.showCuts(),
    );
    openMenu(at, items, '투영도 DXF로 저장');
    // openMenu는 켜진 첫 항목에 초점을 준다: 앞 항목을 끄면 뒤 항목으로 가므로 늘 다시 준다
    document.querySelectorAll<HTMLElement>('.menu .menu-item')[focus]?.focus({ preventScroll: true });
  }

  /** 만든 DXF · PDF를 건네고 알린다(글이 없으면 만들지 못한 까닭만) */
  async saveDxf({ text, tail, name, type, notes }: Omit<FileNote, 'text'> & { text?: string | Blob }): Promise<void> {
    const cut = this.ent!.partialNote(this.doc!);
    if (!text) this.toast(notes, 'warn', 6000);
    else if (await this.saveText(text, type ?? 'image/vnd.dxf', tail!, name)) this.toast(cut ? [...notes, cut] : notes, cut ? 'warn' : 'info', notes.length > 1 || cut ? 9000 : 5000);
  }

  /** 줄들을 CSV 파일로 건넨다. 건넸으면 true */
  private async saveRows(x: Pick<typeof import('./export'), 'toCsv'>, rows: (string | number)[][], tail: string): Promise<boolean> {
    if (!(await this.saveText(`\ufeff${x.toCsv(rows)}`, 'text/csv', tail))) return false;
    trackExport('csv');
    return true;
  }

  /** 글을 파일로 건넨다. 건넸으면 true. 다 놓지 못한 조립의 CSV는 끝에 그 말을 한 줄 더 적는다 */
  private async saveText(body: string | Blob, type: string, tail: string, name?: string): Promise<boolean> {
    const d = this.doc!;
    const cut = type === 'text/csv' && this.ent!.partialNote(d);
    try {
      return (await this.deliver(new Blob([body, ...(cut ? [`"${translateUi(cut)}"\r\n`] : [])], { type }), name ?? this.ent!.safeFileName(stemName(d.name), `${this.ent!.partialTail(d)}${tail}`))) !== 'cancelled';
    } catch (e) {
      this.toast(exportFailed(e), 'error');
      return false;
    }
  }

  /**
   * 224차: 보기 링크 고른 것 낱말 조각(selink.ts)을 받는다. 받지 못하면 알림과 「다시 시도」(retry — 그 명령을 처음부터)를 띄우고 undefined
   * (전에는 처리하지 않은 거절로 링크를 복사하지 않거나 받은 링크의 고른 것·격리가 빠진 채 아무 알림이 없었다)
   */
  private linker(retry: () => unknown) {
    return import('./selink').catch(this.fail('보기 링크 기능을 받지 못했습니다.', retry));
  }

  /**
   * 484차: 보기 링크의 바탕 주소 — 주소 줄의 문서 인자는 지금 문서를 가리킬 때만 담는다(?open은 지금 문서를 받은 주소일 때, ?sample은 예제일 때).
   * 전에는 ?open=A(·?sample)로 연 뒤 B를 열고 보기 링크를 복사하면 `?open=A#view=…` — 받는 사람의 앱은 A(예제)를 받아 B의 보기를 얹었다.
   * 493차: 주소 줄도 이 판정 한 곳으로 맞춘다(fitAddress)
   */
  private viewBase(): string {
    const here = location.href;
    const q = parseStartQuery(new URL(here).search, document.baseURI);
    const link = this.doc?.link;
    const drop = [...((q.open !== null || q.openError !== null) && (!link || q.open !== link) ? ['open'] : []), ...(q.sample && this.source?.input !== 'sample' ? ['sample'] : [])];
    return drop.length ? new URL(withoutOnceParams(here, drop), here).href : here;
  }

  /**
   * 493차(리드 결정 12-11 — 12-10 결정 고침, SKP 483과 같은 꼴): 새로 연 문서가 주소의 링크 파일(?open)·예제(?sample)가 아니면 주소 줄에서 그 인자만 뺀다
   * (판정은 viewBase 한 곳 — 근거 MDN History replaceState: 지금 기록 항목을 고침, 주소는 지금 상태). 전에는 ?open=A로 연 뒤 B를 열어도 주소가 A를 가리켜
   * 새로 고침·북마크가 A를 열었다. 그 링크 문서에 이미 건 보기 해시(#view= — 이 문서에 걸 보기가 아님)도 view만 뺀다(남기면 새로 고친 뒤 여는 문서에 앞 문서 보기를 얹음).
   * 링크 문서를 보는 동안·같은 링크를 다시 열 때·열기 실패는 주소 그대로(부르는 자리가 성공한 새 문서 뒤뿐). 던지면 주소 그대로(303차 i18n.ts — 열기 성공 길을 깨지 않게)
   */
  private fitAddress(): void {
    const here = location.href;
    const base = this.viewBase();
    if (base === here) return;
    try { history.replaceState(history.state, '', this.pendingView ? base : viewUrl(base, {})); } catch { /* 주소는 그대로 */ }
  }

  /**
   * 지금 보기(카메라·단면·고른 것 — 나무 마디·몸체·여러 개, 분해 정도·방식)를 담은 주소 — 파일은 담지 않는다.
   * 나무 마디 하나가 아닌 고른 것은 자리 낱말 모듈(sel — selink.ts)로 바꾸고, 글 한도를 넘으면 앞의 것만 담아 담은·고른 형상 수를 함께 돌려준다
   */
  viewLinkUrl(sel: typeof import('./selink') | null): { url: string; kept: number; total: number; tweakCut?: boolean; isoCut?: boolean; hidCut?: boolean; pmiCut?: boolean; movCut?: boolean } {
    const v = this.viewer;
    const d = this.doc;
    const base = this.viewBase();
    const link: ViewLink = {};
    if (v) {
      const c = v.getCamera();
      link.cam = { target: c.target, distance: c.distance, yaw: c.yaw, pitch: c.pitch, projection: c.projection };
      const st = v.section;
      if (st) link.sec = { normal: st.normal, offset: st.offset };
    }
    // 520차: 519차 앞 판과 장면 단위가 다른 문서(데시미터 · 피트 등)면 값의 단위 낱말(unit) — 받는 쪽이 낱말 없는 링크를 그 옛 단위로 읽는다
    const units = d?.scene.units;
    if (d?.info.oldUnits && units && units !== 'unknown') link.unit = units;
    // 553차: 숨긴 형상도 보이게 연 문서(hiddenShown)의 링크는 파일대로 연 꼴로 — 받는 쪽은 숨긴 채 연다. 전에는 숨긴 바디 · 레이어까지 센 번호라 받는 쪽에서 다른 것을 가리켰다
    const skip = d ? sel?.fileSkip(d) : undefined;
    const ids = d ? selectionItemIds(d).filter((id) => !skip?.(id)) : [];
    let kept = ids.length;
    // 517차: 고른 표현 PMI(나무에 없어 sel 낱말에 들지 않는다 — PMI 탭 차례 번호로). 전에는 담지 않아 PMI만 고르면 받는 쪽이 아무것도 고르지 않았다
    const pickedPmi = d ? ids.filter((id) => d.vis.pmiIds.has(id)) : [];
    if (d?.selKey) link.sel = [d.selKey];
    else if (d && ids.length && sel) {
      // 541차: 낱말은 이름표가 센 단위(부품 · 바디)까지만 묶어 받는 쪽도 같은 이름 — 다 들지 않으면 예전처럼 조립까지 묶어 더 담는다
      const words = (unit?: 'part' | 'body') => sel.fitTokens(sel.selectionTokens(d.products, ids, unit, skip));
      let fit = words(this.pickedAs(d) as 'part' | 'body');
      if (fit.dropped && d.items) fit = words();
      if (fit.tokens.length) link.sel = fit.tokens;
      if (fit.dropped) kept = sel.resolveTokens(d.products, fit.tokens, skip).ids.filter((id) => !skip?.(id)).length + pickedPmi.length;
    }
    if (d && pickedPmi.length) {
      link.psel = this.pmiSpans(d, new Set(pickedPmi));
      if (viewUrl(base, link).length > 1940) {
        delete link.psel;
        kept -= pickedPmi.length;
      }
    }
    // 515차: 끈 레이어(파일 처음과 다를 때만) — 전에는 담지 않아 받는 쪽이 보낸 쪽이 끈 레이어를 보거나 켠 레이어(파일이 숨긴 것)를 보지 못했다
    const lay = d && this.layersOff(d);
    if (lay) link.lay = lay;
    // 512차: 격리한 것이 지금 고른 것과 다르면(격리한 뒤 다른 것을 고르거나 고르기를 풂) 격리한 것을 따로 담는다 — 전에는 받는 쪽이 고른 것을 격리하거나(다른 그림)
    // 고른 것이 없으면 격리가 빠졌다. 같으면 전과 같은 iso:1
    // 513차: 「나머지 흐리게」도(dim: — 전에는 담기지 않아 받는 쪽이 모두 불투명하게 봤다)
    // 543차: 형상은 같아도 격리할 때와 다른 길로 골랐으면(부품 둘을 격리한 뒤 나무에서 그 조립 줄을 누름 등) 따로 담는다 — 전에는 iso:1이라 받는 쪽 격리 띠가 「부품 2개」 대신
    // 고른 것의 이름(「핀 묶음 · 핀 묶음-1」)이었다. 다 들지 않으면 전처럼 iso:1(그림은 같다)
    const iso = d?.vis.isolated ?? d?.dim;
    const way = d?.vis.isolated ? 'iso' : 'dim';
    let isoCut = false;
    const same = !!iso && !!(link.sel || link.psel) && !this.isoApart(d!, false);
    if (same && (!sel || !this.isoApart(d!))) link[way] = true;
    else if (iso && sel) {
      const t = sel.isoTokens(d!.products, [...iso], 1940 - viewUrl(base, link).length, d!.isoAs, skip);
      if (t?.length) link[way] = t;
      // 517차: 격리한 표현 PMI도(나무 낱말에 들지 않는다 — 전에는 PMI만 격리하면 격리가 빠지고, 부품과 함께면 받는 쪽이 그 PMI를 숨겼다). 다 들어가야 담는다
      const pk = way === 'iso' ? 'piso' : 'pdim';
      if (t && [...iso].some((id) => d!.vis.pmiIds.has(id))) {
        link[pk] = this.pmiSpans(d!, iso);
        if (viewUrl(base, link).length > 1940) {
          delete link[way];
          delete link[pk];
          isoCut = true;
        }
      } else if (!t) isoCut = true;
      if (isoCut && same) isoCut = !(link[way] = true);
    }
    // 515차: 숨긴 것(눈·숨기기·부품별 보이기)도 — 격리처럼 다 들어가야 담는다(일부만 담으면 받는 쪽이 다른 그림)
    let hidCut = false;
    if (d?.vis.userHidden.size && sel) {
      const t = sel.isoTokens(d.products, [...d.vis.userHidden], 1940 - viewUrl(base, link).length, undefined, skip);
      if (t) link.hid = t;
      else hidCut = true;
    }
    // 516차: 끈 표현 PMI(상자 · 「숨기기」 · 「표현 PMI 보이기」 — 나무에 없어 hid에 들지 않는다)도 — 전에는 담지 않아 받는 쪽이 보낸 쪽이 끈 PMI를 봤다. 숨김처럼 다 들어가야 담는다
    let pmiCut = false;
    const pmi = d && this.pmiOffs(d);
    if (pmi) {
      link.pmi = pmi;
      if (viewUrl(base, link).length > 1940) {
        delete link.pmi;
        pmiCut = true;
      }
    }
    let tweakCut = false;
    if (d && d.explode > 0) {
      const a = this.explodeAxis;
      link.exp = { t: d.explode, mode: this.explodeMode, ...(a !== 'free' && a !== 'way' ? { axis: a } : {}), ...(screenAxis(a) && this.explodeView ? { view: this.explodeView } : {}) };
      // 끌어 옮긴 손질(지금 방향 것): 링크 전체를 2,000자 안쪽으로 — 남은 자리(1,500자까지)를 넘으면 담지 않고 알린다
      const s = this.tweakTool?.link(d, 1995 - viewUrl(base, link).length);
      if (s) link.exm = s;
      tweakCut = s === null;
    }
    // 597차: 움직여 본 자세. 부품을 다 담지 못하면 담지 않는다
    const mv = d?.move?.link();
    const own = mv && sel ? sel.isoTokens(d!.products, mv.ids, 1800 - viewUrl(base, link).length, undefined, skip) : null;
    if (mv && own?.length) link.mov = { ...mv, ids: own };
    return { url: viewUrl(base, link), kept, total: ids.length, ...(tweakCut ? { tweakCut } : {}), ...(isoCut ? { isoCut } : {}), ...(hidCut ? { hidCut } : {}), ...(pmiCut ? { pmiCut } : {}), ...(mv && !link.mov ? { movCut: true } : {}) };
  }

  /** 516차: 끈 표현 PMI(PMI 탭 차례 번호, 이웃은 범위 — 상자 · 「숨기기」로 끈 것)와 「표현 PMI 보이기」 끔, 모두 켜져 있으면 null(보기 링크에 담지 않는다) */
  private pmiOffs(d: StepDoc): ViewLink['pmi'] | null {
    const hid = this.pmiSpans(d, { has: (id) => d.vis.userHidden.has(id) || d.vis.pmiHidden.has(id) });
    return d.vis.pmiOff || hid.length ? { off: d.vis.pmiOff, hid } : null;
  }

  /** 517차: 표현 PMI 가운데 set에 든 것의 PMI 탭 차례 번호(0부터, 이웃은 범위 하나 — 516차 끈 PMI · 517차 고른 · 격리한 PMI) */
  private pmiSpans(d: StepDoc, set: Pick<ReadonlySet<string>, 'has'>): [number, number][] {
    const out: [number, number][] = [];
    d.pmi.presentations.forEach((p, i) => {
      if (!set.has(p.id)) return;
      const r = out[out.length - 1];
      if (r?.[1] === i - 1) r[1] = i;
      else out.push([i, i]);
    });
    return out;
  }

  /**
   * 517차: 링크로 받은 고른 것 · 격리한 것 · 539차 여러 개 고르기의 이름 — 표현 PMI 하나는 PMI 탭에서 누른 것과 같은 「PMI 이름」, 그 밖은 multiLabel(PMI는 PMI로 셈).
   * 전에는 여러 개 고르기만 multiLabel을 바로 불러 PMI 하나가 「부품 1개」(받은 링크는 「PMI 폭 20」)였다
   */
  private pickLabel(d: StepDoc, ids: readonly string[], unit?: PickUnit): string {
    const p = ids.length === 1 ? d.pmi.presentations.find((x) => x.id === ids[0]) : undefined;
    return p ? `PMI ${p.name ? isolateText(p.name) : this.ent!.pmiTypeLabel(p.type)}` : multiLabel(d.products, ids, unit, d.vis.pmiIds);
  }

  /** 517차: PMI 번호 범위들 → 이 문서의 표현 PMI id(없는 번호는 건너뛴다 — 516차 putPmi와 같음) */
  private pmiAt(d: StepDoc, spans: readonly [number, number][] | undefined): string[] {
    return (spans ?? []).flatMap(([a, b]) => d.pmi.presentations.slice(a, b + 1).map((x) => x.id));
  }

  /** 516차: 받은 링크의 표현 PMI 켜고 끄기를 링크대로(없으면 모두 켬 — 파일 처음). 「숨기기」로 끈 PMI도 PMI 끔으로 받는다(숨긴 것은 hid가 정한다). 이 문서에 없는 번호는 건너뛴다 */
  private putPmi(d: StepDoc, p: ViewLink['pmi']): void {
    const was = d.vis.pmiOff;
    d.vis.pmiOff = !!p?.off;
    this.putVis(d.vis.pmiHidden, this.pmiAt(d, p?.hid), was !== d.vis.pmiOff);
  }

  /** 515차: 끈 레이어 번호(레이어 없음 −1이 앞, 레이어 탭 차례), 레이어가 없거나 파일 처음과 같으면 null(보기 링크에 담지 않는다) */
  private layersOff(d: StepDoc): number[] | null {
    const at = fileLayers(d);
    const off = [-1, ...at].filter((i) => d.vis.layerHidden.has(i));
    return at.length && off.join() !== this.layersFirst(d).filter((i) => at.includes(i)).join() ? off.map((i) => at.indexOf(i)) : null;
  }


  /** 파일이 처음 끈 레이어 번호(createVisibility와 같음) */
  private layersFirst(d: StepDoc): number[] {
    return d.layers.flatMap((l, i) => (l.visible ? [] : [i]));
  }

  /** 515차: 받은 링크의 숨긴 것(userHidden — 눈·숨기기·부품별) · 끈 레이어(layerHidden) · 516차 끈 PMI(pmiHidden)를 링크대로(같으면 그대로 — force면 다시 그림) */
  private putVis<T>(set: Set<T>, want: readonly T[], force = false): void {
    if (!force && set.size === new Set(want).size && want.every((x) => set.has(x))) return;
    set.clear();
    for (const x of want) set.add(x);
    this.applyVisibility();
    this.panel.onVisibility();
  }

  /** 고른 것의 이름표가 세는 단위(보기 링크 낱말 — 541차 · 격리 542차): 나무 마디 열쇠, 바디 하나 · 바디로 모은 것이면 'body', 그 밖의 묶음은 'part' */
  private pickedAs(d: StepDoc): string {
    return d.selKey ?? (!d.items || d.items.bodies ? 'body' : 'part');
  }

  /** 격리 중(이것만 보기 · 나머지 흐리게)이고 격리한 것이 지금 고른 것과 다른지(보기 링크 — 512차). byName이면 형상이 같아도 고른 단위(이름)가 다르면 참(543차) */
  private isoApart(d: StepDoc, byName = true): boolean {
    const iso = d.vis.isolated ?? d.dim;
    const ids = selectionItemIds(d);
    return !!iso && (ids.length !== iso.size || !ids.every((id) => iso.has(id)) || (byName && !!d.isoAs && d.isoAs !== this.pickedAs(d)));
  }

  async copyViewLink(): Promise<void> {
    const d = this.doc;
    if (!d) return;
    // 나무 마디 하나는 기다리지 않고(클립보드 쓰기는 누른 직후여야 하는 브라우저가 있다), 그 밖의 고른 것은 낱말 모듈(문서를 열 때 미리 받음)을 받아
    const sel = (!d.selKey && selectionItemIds(d).length) || this.isoApart(d) || d.vis.userHidden.size || d.move?.posed ? await this.linker(() => this.copyViewLink()) : null;
    // 224차: 낱말 조각을 받지 못했으면(알림과 다시 시도는 linker) 고른 것을 뺀 링크를 복사하지 않는다
    if (sel === undefined) return;
    const { url, kept, total, tweakCut, isoCut, hidCut, pmiCut, movCut } = this.viewLinkUrl(sel);
    // 고른 것이 많아 일부만 담았거나 손질을 담지 못했으면 알림에 덧붙인다(조각마다 따로 번역되게)
    const cut = [
      ...(kept < total ? [`고른 것이 많아 형상 ${fmtCount(total)}개 가운데 ${fmtCount(kept)}개만 담았습니다.`] : []),
      ...(isoCut ? ['격리한 부품이 많아 격리는 링크에 담지 못했습니다 — 받는 쪽은 모든 부품을 봅니다.'] : []),
      ...(movCut ? ['움직인 부품이 많아 움직인 자세는 링크에 담지 못했습니다 — 받는 쪽은 제자리에서 봅니다.'] : []),
      ...(hidCut ? ['숨긴 부품이 많아 숨김은 링크에 담지 못했습니다 — 받는 쪽은 숨긴 부품도 봅니다.'] : []),
      ...(pmiCut ? ['끈 PMI가 많아 PMI 켜고 끄기는 링크에 담지 못했습니다 — 받는 쪽은 모든 PMI를 봅니다.'] : []),
      ...(d.hiddenShown === 'some' ? ['파일이 숨긴 형상(INVISIBILITY)은 링크에 담지 않았습니다 — 받는 쪽은 파일대로 숨긴 채 봅니다.'] : []),
      ...(tweakCut ? ['끌어 옮긴 부품이 많아 손질은 링크에 담지 못했습니다 — 받는 쪽은 손질 없이 벌립니다.'] : []),
    ];
    // 손질을 담지 못했으면 손질 파일로 건네는 길(알림 단추 — 분해 조각의 손질 도구)
    const act = tweakCut ? { label: '파일로 내보내기', run: () => void this.tweakTool?.exportFile(d) } : undefined;
    const ms = tweakCut ? 9000 : cut.length ? 6000 : 3500;
    // 485차: 링크가 지금 문서의 ?open·?sample을 담으면(484차 viewBase) 받는 사람의 앱이 그 파일을 받는다 — 전에는 그때도 「파일은 담지 않으니」라 했다
    const q = parseStartQuery(new URL(url).search, document.baseURI);
    try {
      await navigator.clipboard.writeText(url);
      this.toast([q.open !== null || q.sample ? '보기 링크를 복사했습니다(카메라·단면·고른 것·분해 — 받는 사람이 누르면 이 앱에서 같은 파일을 열고 이 보기로 맞춥니다).' : '보기 링크를 복사했습니다(카메라·단면·고른 것·분해 — 파일은 담지 않으니 받는 사람도 같은 파일을 여십시오).', ...cut], cut.length ? 'warn' : 'info', ms, act);
    } catch {
      // 303차: 다른 웹페이지에 넣은 화면(iframe — allow 속성에 clipboard-write가 없으면 Chrome이 거절)에는 주소 막대가 없다 — 보이지 않는 틀 주소에 넣고
      // 「주소 막대에 넣었습니다」라 알려 링크가 조용히 사라졌다. 틀 안이면 주소를 바꾸지 않고 복사하지 못했다고 알린다. 309차: 홈 화면 앱 창도 주소 막대가 없다
      const noBar = isFramed() || standaloneWindow();
      if (!noBar) history.replaceState(history.state, '', url);
      this.toast([noBar ? '클립보드를 쓸 수 없어 보기 링크를 복사하지 못했습니다.' : '클립보드를 쓸 수 없어 주소 막대에 보기 링크를 넣었습니다.', ...cut], 'warn', ms, act);
    }
  }

  /**
   * 공유용 HTML로 저장(opencad-site-kit/share-html): 받는 사람이 설치 없이 아무 브라우저에서 이 앱으로 모형을 보는 HTML 한 파일 — 연 원본 바이트 그대로
   * (문서의 original — 고른 파일·최근 문서는 그 File, 예제·주소로 연 파일은 열 때 받은 바이트), 이름은 원본 이름 + .html, 언어는 지금 화면 언어.
   * 공유 모듈은 요소 원문을 품어 커서 누를 때 나눠 받는다(받지 못하면 알림과 「다시 시도」 — fail). 건네기는 앱 deliver — 손가락 기기는 공유 시트, 그 밖은 내려받기.
   * 빈 파일·200 MB 넘는 파일은 그 까닭 글, 그 밖 실패는 내보내기 실패 글. 다 건네면(취소 아님) 방문 통계 내보내기 html(export_complete — 파일 이름·내용은 보내지 않음)
   */
  async saveShareHtml(): Promise<void> {
    const d = this.doc;
    if (!d) return;
    const share = await import('opencad-site-kit/share-html').catch(this.fail('공유용 HTML 기능을 받지 못했습니다.', () => this.saveShareHtml()));
    // 조각을 받는 사이 문서가 바뀌면(다른 파일 열기·다시 읽기) 떠난 문서는 건네지 않는다(359차 꼴)
    if (!share || this.doc !== d) return;
    const lang = screenLanguage();
    // 원본이 없는 문서는 200 MB 넘는 주소 파일뿐(load가 두지 않음) — 그 까닭 글로
    try {
      if (!d.original) throw new share.ShareHtmlError('too-large');
      const html = await share.shareHtml({ app: 'step', name: d.name, data: d.original, lang: (['en', 'ja', 'zh-CN', 'de'].includes(lang) ? lang : 'ko') as ShareLanguage });
      if (this.doc !== d) return;
      if ((await this.deliver(html, share.shareHtmlName(d.name))) === 'cancelled') return;
      trackExport('html');
      // 553차: 파일이 숨긴 형상도 원본 바이트에 그대로라 받는 사람이 켜 볼 수 있다
      this.toast(['공유용 HTML로 저장했습니다. 받는 사람이 원본 파일도 꺼낼 수 있습니다.', ...(this.ent!.fileHidden(d.products) !== null ? ['파일이 숨긴 형상(INVISIBILITY)도 들어 있어 받는 사람이 켜 볼 수 있습니다.'] : [])]);
    } catch (e) {
      const code = e instanceof share.ShareHtmlError ? e.code : null;
      this.toast(code === 'empty' ? '빈 파일은 공유용 HTML로 만들 수 없습니다.' : code === 'too-large' ? '200 MB보다 큰 파일은 공유용 HTML로 만들 수 없습니다.' : exportFailed(e), 'error');
    }
  }

  /**
   * 주소로 연 파일의 공유 링크(앱 주소 + ?open=<받은 주소> — opencad-site-kit/open-url openUrlLink: 지금 언어 주소 그대로, 다른 인자·해시는 뺌)를 클립보드에.
   * 받는 사람이 누르면 이 앱이 같은 파일을 연다(다른 사이트 파일이면 받기 전에 확인 창). 클립보드를 쓸 수 없으면 보기 링크와 같은 길(주소 막대 — 틀 안·홈 화면 앱 창은 못 함)
   */
  async copyFileLink(): Promise<void> {
    const link = this.doc?.link;
    if (!link) return;
    const url = openUrlLink(location.href, link);
    try {
      await navigator.clipboard.writeText(url);
      this.toast('파일 링크를 복사했습니다(받는 사람이 누르면 이 앱에서 같은 파일을 엽니다).');
    } catch {
      const noBar = isFramed() || standaloneWindow();
      if (!noBar) history.replaceState(history.state, '', url);
      this.toast(noBar ? '클립보드를 쓸 수 없어 파일 링크를 복사하지 못했습니다.' : '클립보드를 쓸 수 없어 주소 막대에 파일 링크를 넣었습니다.', 'warn');
    }
  }

  /** 597차: 링크에 담긴 움직인 자세를 건다. 이 문서에 없는 부품이 있으면 제자리에 두고 알린다(일부만 옮기면 다른 자세가 된다) */
  private async openPose(d: StepDoc, mov: NonNullable<ViewLink['mov']>, again: () => unknown): Promise<boolean> {
    const sel = await this.linker(again);
    if (!sel || this.doc !== d) return false;
    const { ids, missing } = sel.resolveTokens(d.products, mov.ids, sel.fileSkip(d));
    if (!ids.length || missing) {
      d.move?.rest();
      this.toast('링크에서 움직인 부품이 이 문서에 없어 제자리로 보입니다.', 'warn');
      return false;
    }
    const done = await this.ent!.openMove(d, this, () => this.doc === d, { ...mov, ids }, again);
    if (done && d.panelTab === 'tree') this.panel.redraw();
    return done;
  }

  /**
   * 보기 링크 적용(지금 문서에): 카메라·단면·분해는 바로, 고른 것(마디·몸체·여러 개)과 격리는 자리 낱말을 푼 뒤.
   * 225차: 다 걸었으면 true — 고른 것·분해 조각을 받지 못했거나(그 알림과 다시 시도가 대신) 그새 다른 문서면 아니다(주소의 보기 안내는 true일 때만 — showDoc)
   * 445차: 고른 것이 이 문서에서 풀리지 않았으면(다른 파일의 링크 등) 나머지를 다 걸었을 때 'missing'(주소의 보기 안내가 고른 것을 뺀다)
   * 446차: 고른 것 낱말 가운데 일부만 풀렸으면(풀린 것만 고른다) 'partial'(안내가 빠진 고른 것이 있다고 알린다)
   * 518차: 고른 것이 없거나 이 문서에서 하나도 풀리지 않으면 앞서 고른 것을 푼다(고른 것도 링크대로)
   */
  async applyViewLink(link: ViewLink): Promise<boolean | 'missing' | 'partial' | undefined> {
    const v = this.viewer;
    const d = this.doc;
    if (!v || !d) return;
    // 259차: 조각을 기다리는 사이 다른 링크가 오면(hashchange 둘) 앞 것은 깬 자리에서 그만둔다 — 늦게 깬 앞 링크가 뒤 링크 위에 손질·고른 것·격리를 덮었다
    this.applyingLink = link;
    let ok = true;
    // 520차: 링크 값을 이 문서 단위로(linkInUnits — 손질은 아래 applyLink에 같은 배율)
    const { at, k } = this.linkInUnits(d, link);
    if (at.cam) {
      v.setProjection(at.cam.projection);
      v.setCamera({ ...v.getCamera(), ...at.cam, target: [...at.cam.target] });
    }
    if (at.sec) v.setSection(at.sec);
    // 분해는 링크대로(방식·방향과 정도 — 분해 조각을 아직 받지 않았으면 받은 뒤 걸린다, 방향이 없는 링크는 사방), 링크에 없으면 접는다.
    // 화면 방향은 링크에 담긴 카메라 각으로(없으면 위에서 맞춘 링크의 카메라 — 곧 지금 카메라로)
    if (link.exp) {
      this.tweakTool?.cancel();
      this.putExplode(link.exp.mode, link.exp.axis ?? 'free');
      if (screenAxis(this.explodeAxis)) {
        if (link.exp.view) this.explodeView = { ...link.exp.view };
        else this.aimExplode();
      }
      this.explodeOpen = true;
      this.setExplode(link.exp.t);
      // 손질(exm)이 있으면 그 방향의 손질을 링크대로(없는 링크는 이 문서의 손질 그대로 — 34차까지의 링크) — 분해 조각을 받은 뒤(setExplode가 시작한 같은 받기를 기다린다).
      // 225차(WCAG 3.3.1·4.1.3): 받지 못하면 분해가 빠져 다 걸지 못함(주소의 보기 안내 없음). 손질이 있으면 분해 알림의 다시 시도를 이 링크로 — 손질까지 처음부터
      // (같은 받기의 뒤 손잡이라 setExplode → applyLooks 알림을 갈아 끼운다 — 받기 한 번·알림 하나. 전에는 손질이 알림 없이 빠지고 남은 알림의 다시 시도는 손질을 걸지 않았다),
      // 손질이 없으면 applyLooks 알림 그대로(다시 시도 = 벌리기)
      ok = !!(await this.loadExplode().then(() => true, link.exm ? this.fail('분해 보기를 받지 못했습니다.', () => this.applyViewLink(link)) : () => false));
      if (this.applyingLink !== link) return;
      if (this.doc !== d) return;
      if (ok && link.exm) {
        this.tweakTool?.applyLink(d, link.exm, k);
        this.redrawExplode();
      }
    } else if (d.explode || this.explodeOpen) this.toggleExplode(false);
    // 597차: 움직여 본 자세도 링크대로(없으면 제자리)
    if (at.mov) ok = (await this.openPose(d, at.mov, () => this.applyViewLink(link))) && ok;
    else d.move?.rest();
    if (this.applyingLink !== link || this.doc !== d) return;
    this.toolbar.refresh();
    // 515차: 끈 레이어는 링크대로(없으면 파일 처음 — 낱말 조각 없이 바로). 이 문서에 없는 번호는 건너뛴다
    let off = this.layersFirst(d);
    if (link.lay) {
      const file = fileLayers(d);
      off = [...link.lay.flatMap((i) => (i < 0 ? [i] : (file[i] ?? []))), ...off.filter((i) => !file.includes(i))];
    }
    this.putVis(d.vis.layerHidden, off);
    // 516차: 표현 PMI 켜고 끄기도 링크대로(없으면 모두 켬)
    this.putPmi(d, link.pmi);
    // 링크에 격리가 없으면 고른 것이 없거나 이 문서에서 풀리지 않아도 앞서 한 격리를 푼다(149차 — README 보기 링크. 전에는 아래 격리 줄 앞에서 돌아가 남았다)
    const iso = link.dim || link.iso;
    const mode = link.dim || link.pdim ? 'dim' : 'hide';
    const isoTokens = Array.isArray(iso) ? iso : null;
    // 517차: 고른 · 격리한 표현 PMI(PMI 탭 차례 번호 — 이 문서에 없는 번호는 건너뛴다)
    const pmiSel = this.pmiAt(d, link.psel);
    const pmiIsoSpans = mode === 'dim' ? link.pdim : link.piso;
    const pmiIso = this.pmiAt(d, pmiIsoSpans);
    // 518차: 고른 것도 링크대로 — 고른 것이 없는 링크는 받는 쪽이 앞서 고른 것(부품 · PMI · 여러 개 · 면)을 푼다(전에는 격리 · 숨김 · 레이어 · PMI만 링크대로 바뀌고 고른 것은 남았다)
    if (!link.sel && !isoTokens && !link.hid && !link.psel && !pmiIsoSpans) {
      this.unisolate();
      this.putVis(d.vis.userHidden, []);
      this.clearSelection();
      return ok;
    }
    // 224차: 낱말 조각을 받지 못하면 알림과 「다시 시도」(링크를 처음부터 다시 적용)만 — 고른 것·격리는 그대로(카메라·단면·분해는 이미 걸었다)
    const sel = await this.linker(() => this.applyViewLink(link));
    if (this.applyingLink !== link) return;
    if (!sel || this.doc !== d) return;
    const skip = sel.fileSkip(d);
    const r = link.sel ? sel.resolveTokens(d.products, link.sel, skip) : null;
    const picks = [...(r?.ids ?? []), ...pmiSel];
    // 512차: 고른 것과 따로 담긴 격리(iso:낱말) — 고른 것이 이 문서에 없어도 격리는 링크대로
    const own = isoTokens && sel.resolveTokens(d.products, isoTokens, skip);
    // 515차: 숨긴 것도 링크대로(없으면 숨긴 것 없음) — 격리 앞에(격리할 것이 모두 숨었는지를 링크의 숨김으로 본다)
    const hid = link.hid ? sel.resolveTokens(d.products, link.hid, skip).ids : [];
    this.putVis(d.vis.userHidden, hid);
    if (picks.length) {
      // 몸체 낱말이 가리킨 부품을 펼쳐 몸체 줄을 보인다(많으면 앞의 100개만)
      for (const k of r?.open.slice(0, 100) ?? []) {
        d.expanded = revealKey(d.expanded, k);
        d.expanded.add(k);
      }
      // 512차: 접힌 조립 안의 마디 하나도 펼쳐 그 줄을 보인다(3D에서 누른 것과 같게 — 전에는 고른 것이 나무에 보이지 않았다)
      if (r?.key && !pmiSel.length) {
        d.expanded = revealKey(d.expanded, r.key);
        this.selectKey(r.key);
      } else if (r?.body && !pmiSel.length) this.selectBody(r.body);
      else {
        // 541차: 바디 낱말뿐이면 바디 단위로 모은 것 — 이름표도 바디로 센다(전에는 PMI와 함께 고른 하나뿐인 바디가 「부품 1개」)
        const bodies = !!link.sel?.every((t) => t.includes('.'));
        this.selectItems(picks, this.pickLabel(d, picks, bodies ? 'body' : 'part'));
        if (bodies && d.items) d.items.bodies = true;
      }
      this.panel.onSelection(true);
    } else this.clearSelection(); // 518차: 링크에 고른 것이 없거나 이 문서에서 하나도 풀리지 않음 — 앞서 고른 것을 남기지 않는다
    // 격리는 링크대로: 열린 문서에서 해시만 바뀌어도 앞서 한 격리를 풀고 링크의 고른 것으로 다시
    if (own || pmiIsoSpans || picks.length || !iso) this.unisolate();
    // 542차: 바디 낱말뿐이면 바디로 센다(고른 것의 541차와 같음 — 옛 링크의 바디 낱말은 부품의 일부라 전과 같은 이름)
    const isoAs = own?.key ?? (isoTokens?.every((t) => t.includes('.')) ? 'body' : 'part');
    const isoUnit = isoAs === 'body' ? 'body' : 'part';
    if (pmiIso.length) this.isolate([...(own?.ids ?? []), ...pmiIso], this.pickLabel(d, [...(own?.ids ?? []), ...pmiIso], isoUnit), mode, isoUnit);
    else if (own?.ids.length) this.isolate(own.ids, this.selectionName({ ...d, selKey: own.key ?? null, pick: null, body: own.body ?? null, items: own.key || own.body ? null : { ids: own.ids, label: multiLabel(d.products, own.ids, isoUnit) } }), mode, isoAs);
    else if (iso === true && picks.length) this.isolateSelection(mode);
    // 격리할 것이 모두 숨어 격리가 보이게 했어도 링크의 숨김대로(보낸 쪽이 격리한 뒤 숨겼다)
    this.putVis(d.vis.userHidden, hid);
    // 445차: 고른 것을 걸지 못함 — 안내가 고른 것을 빼게(전에는 true라 「고른 것」까지 적용했다고 했다). 517차: 고른 · 격리한 표현 PMI도 함께 센다
    if (r || link.psel ? !picks.length : (own || pmiIsoSpans) && !own?.ids.length && !pmiIso.length) return ok && 'missing';
    // 446차: 낱말 일부가 이 문서에 없으면(전에는 true라 고른 것을 다 걸었다고 했다). 517차: 이 문서에 없는 PMI 번호도(범위가 가리킨 수보다 적게 풀림)
    const lost = [link.psel, pmiIsoSpans].some((s, i) => (s ?? []).reduce((n, [a, b]) => n + b - a + 1, 0) > ([pmiSel, pmiIso][i]?.length ?? 0));
    return ok && (r?.missing || own?.missing || lost ? 'partial' : true);
  }

  /**
   * 520차: 받은 보기 링크를 이 문서 단위로 — 단위 낱말(unit)이 없으면 519차 앞 판의 장면 단위(doc oldUnits)로 적힌 것. 카메라 · 단면은 바꾼 링크(at)로, 손질은 배율 k로.
   * 전에는 519차가 장면 단위를 바꾼 데시미터 · 밀 · 피트 · 야드 · 마일 파일에서 옛 판이 만든 링크가 25.4배 · 39.37배 다른 크기로 걸렸다
   */
  private linkInUnits(d: StepDoc, link: ViewLink): { at: ViewLink; k: number } {
    const k = savedScale(link.unit, d.info.oldUnits, d.scene.units);
    return { at: scaleViewLink(link, k), k };
  }

  /**
   * 주소의 보기 링크를 걸고 다 건 뒤 결과대로 안내(225차 — 받지 못함·그새 다른 링크면 안내 없음 · 445차 고른 것 없음 · 446차 일부만).
   * 462차: 문서를 연 뒤(showDoc)와 열린 문서에서 해시만 바뀐 때(hashchange)가 함께 쓴다 — 전에는 hashchange 길이 돌려준 값을 보지 않았다
   */
  private applyAddressView(link: ViewLink): void {
    void this.applyViewLink(link).then((ok) => ok && this.toast(ok === 'missing' ? '주소의 보기(카메라·단면·분해)를 적용했습니다. 링크의 고른 것은 이 문서에 없습니다.' : ok === 'partial' ? '주소의 보기(카메라·단면·고른 것 일부·분해)를 적용했습니다. 링크의 고른 것 가운데 일부는 이 문서에 없습니다.' : '주소의 보기(카메라·단면·고른 것·분해)를 적용했습니다.'));
  }

  /** 내보내기 메뉴 항목(도구 막대·휴대폰 보기 설정). at: 하위 메뉴를 다시 열 단추 */
  exportItems(at?: HTMLElement): MenuItem[] {
    const d = this.doc;
    const sel = !!d && selectionItemIds(d).length > 0;
    return [
      { label: 'PNG 그림', run: () => void this.savePng() },
      { label: 'PNG 크게·투명 배경…', run: () => this.showImageDialog() },
      { label: 'STL — 보이는 것', sep: true, run: () => void this.exportMesh('stl', 'visible') },
      { label: 'STL — 고른 것', disabled: !sel, run: () => void this.exportMesh('stl', 'selected') },
      { label: 'OBJ — 보이는 것', run: () => void this.exportMesh('obj', 'visible') },
      { label: 'OBJ — 고른 것', disabled: !sel, run: () => void this.exportMesh('obj', 'selected') },
      { label: 'GLB — 보이는 것', title: GLB_HINT, run: () => void this.exportMesh('glb', 'visible') },
      { label: 'GLB — 고른 것', title: GLB_HINT, disabled: !sel, run: () => void this.exportMesh('glb', 'selected') },
      ...(d && this.ent ? [this.ent.stepItem(this, sel)] : []),
      { label: '면 윤곽 DXF로 저장', sep: true, title: '면 고르기로 고른 평평한 면의 바깥 윤곽과 구멍을 실제 크기 2D 도면으로 저장합니다.', disabled: !d?.face, run: () => void this.saveFaceDxf() },
      ...(d && this.ent ? [this.ent.flatItem(this), this.ent.foldItem(this), this.ent.nestItem(this), this.ent.drillItem(this)] : []),
      { label: '단면 윤곽 DXF로 저장', title: '켜 둔 단면이 자른 자리의 바깥 윤곽과 구멍을 실제 크기 2D 도면으로 저장합니다. 보이는 부품만 담습니다.', disabled: !this.sectionOn, run: () => void this.saveSectionDxf() },
      { label: '투영도 DXF로 저장…', title: '보이는 부품을 한 방향에서 본 보이는 선과 숨은 선을 실제 크기 2D 도면으로 저장합니다. 도면층 VISIBLE·TANGENT(매끈하게 이어진 모서리)·HIDDEN으로 나눕니다. 중심선·전체 치수와 구멍 표를 넣거나, 켜 둔 단면에서 본 단면도로 저장할 수도 있습니다.', disabled: !d, run: () => at && this.openProjectMenu(at) },
      { label: '투영도 PDF로 저장…', title: '보이는 부품을 앞·위·오른쪽이나 지금 보는 방향에서 본 그림, 또는 켜 둔 단면의 단면도를 용지와 축척에 맞춘 PDF로 저장합니다. 축척대로 인쇄하면 도면의 크기를 자로 잴 수 있습니다.', disabled: !d, run: () => void this.showPdfDialog() },
      ...(d && this.ent ? [this.ent.drawingsItem(this), this.ent.quoteItem(this)] : []),
      { label: '측정 기록 CSV 복사', sep: true, disabled: !d?.measureLog.length, run: () => void this.copyMeasureCsv() },
      { label: 'PMI 표 CSV 복사', disabled: !d?.pmi.semantic.length, run: () => void this.copyPmiCsv() },
      { label: '부품표 CSV로 저장', title: '파일의 제품 구조에 놓인 부품을 모두 세어 이름·개수·재질·부피·질량을 적습니다. 화면에서 숨긴 부품도 셉니다.', disabled: !d?.products.length, run: () => void this.saveBomCsv() },
      { label: '보기 링크 복사', sep: true, run: () => void this.copyViewLink() },
      // 주소로 연 파일(?open=·주소로 열기)만 — 끌어 놓기·파일 고르기로 연 파일은 주소가 없다
      ...(d?.link ? [{ label: '파일 링크 복사', run: () => void this.copyFileLink() }] : []),
      // 공유용 HTML(opencad-site-kit/share-html): 연 문서가 있을 때만 — 말풍선은 무엇을 만드는지(파일이 그대로 든다는 것까지)
      ...(d ? [{ label: '공유용 HTML로 저장', title: SHARE_HINT, sep: true, run: () => void this.saveShareHtml() }] : []),
    ];
  }

  togglePanel(on = !this.panelOpen, fit = true): void {
    this.panelOpen = on;
    this.panel.setOpen(on);
    this.toolbar.refresh();
    // 고른 부품 카드는 패널이 닫혀 있을 때만(열면 패널 아래 띠가 같은 것을 보인다)
    this.refreshBar();
    // 287차: 휴대폰 시트로 보이는 동안 안드로이드 뒤로 단추·뒤로 몸짓은 시트를 닫는다(닫기 단추와 같은 끝 — 시트 안 초점은 도구 막대 패널 단추로, keynav 꼴).
    // 전에는 받는 것이 없어 시트를 연 채 앱을 떠났다(연 문서·보기가 사라짐). 여닫을 때마다 앞 감시를 거두고, 넓은 화면 옆 패널은 만들지 않는다(데스크톱 Esc 차례 그대로)
    sheetWatch?.destroy();
    sheetWatch =
      on && this.phone?.matches && this.panel.open
        ? closeWatch(() => {
            const had = this.panel.el.contains(document.activeElement);
            this.togglePanel(false);
            if (had) this.root.querySelector<HTMLElement>('.toolbar [data-tool=panel]')?.focus({ preventScroll: true });
          })
        : null;
    if (fit && this.narrow?.matches && this.viewer) requestAnimationFrame(() => requestAnimationFrame(() => this.viewer?.fit(false)));
  }

  // ───────────────────────── 표시 설정(단위·소수 자리) ─────────────────────────

  /** 지금 문서·설정·언어로 수 꼴 만들기 */
  private makeFmt(): Fmt {
    return new Fmt(this.doc?.scene.units ?? 'mm', this.display, numberLocale(screenLanguage()), this.doc?.scene.bounds);
  }

  /** 수 꼴을 다시 만들고 숫자가 든 화면(패널·띠·상태 막대·단면 값)을 다시 그린다 */
  refreshFmt(): void {
    this.fmt = this.makeFmt();
    // 코어 측정 글을 새 꼴로 다시 그린다(같은 함수를 다시 넘기면 다시 그린다)
    this.viewer?.setMeasureFormat((m) => this.ent!.measureLabelLines(m, this.fmt, translateUi));
    // 개체 측정 덧그림 글도 새 단위·자리 수로
    if (this.entMeasuring && this.doc?.ent.picks.length) this.showEntities();
    this.panel.redraw();
    this.updateStatus();
    if (this.viewer) this.syncSection(this.viewer.section);
  }

  /** 표시 설정 바꾸기(기억한다). 곡면 품질이 바뀌면 연 문서를 다시 삼각화한다 */
  setDisplay(next: Partial<DisplaySettings>): void {
    const quality = this.display.quality;
    this.display = { ...this.display, ...next };
    writeDisplaySettings(safeLocalStorage(), next);
    this.refreshFmt();
    if (this.display.quality !== quality) void this.retessellate();
  }

  /** 연 문서를 지금 곡면 품질로 다시 삼각화(같은 파일을 다시 읽는다 — 보기·고르기·보이기는 이어 간다). 연 문서가 이미 그 품질이면 하지 않는다 */
  async retessellate(): Promise<boolean> {
    const src = this.source;
    const d = this.doc;
    // 177·178차: 품질을 견주는 곳은 여기 하나 — setDisplay와 load 끝(다 연 뒤·다시 삼각화를 마친 뒤)이 부른다. 여는 중(loading)에 부르면 돌려보내고 그 load의 끝이 다시 부른다
    if (!src || !d || this.loading || src.quality === this.display.quality) return false;
    return this.load(src.name, src.read, src.input, { success() {}, error() {} }, d, undefined, src.hidden, src.all);
  }

  get displaySettings(): DisplaySettings {
    return { ...this.display };
  }

  /** 표시 설정 대화 상자: 길이 단위·소수 자리(바로 적용) */
  showDisplaySettings(): void {
    const u = this.doc?.scene.units;
    const file = u === 'mm' ? 'mm' : u === 'inch' ? 'in' : u === 'm' ? 'm' : '';
    const known = u !== 'unknown';
    const unit = selectRow(
      '길이 단위',
      [
        ['file', file ? `파일 단위 (${file})` : '파일 단위'],
        ['mm', '밀리미터 (mm)'],
        ['in', '인치 (in)'],
      ],
      this.display.unit,
      (v) => this.setDisplay({ unit: v === 'mm' || v === 'in' ? v : 'file' }),
      known ? '측정(3D 보기 위 글자 포함)·면 정보·속성·단면 값에 씁니다.' : '이 파일은 길이 단위를 모릅니다 — 값을 바꾸지 않고 그대로 보입니다.',
    );
    const decimals = selectRow(
      '소수 자리',
      Array.from({ length: MAX_DECIMALS + 1 }, (_, i): [string, string] => [String(i), String(i)]),
      String(this.display.decimals),
      (v) => this.setDisplay({ decimals: Number(v) }),
    );
    const quality = selectRow(
      '곡면 품질',
      [
        ['normal', '보통(빠름)'],
        ['fine', '세밀(각 10°)'],
        ['finest', '아주 세밀(각 5°)'],
      ],
      this.display.quality,
      (v) => this.setDisplay({ quality: v === 'fine' || v === 'finest' ? v : 'normal' }),
      '곡면을 나누는 삼각형을 촘촘히 해 둥근 면이 매끈해지고 부피·측정 점이 정확해집니다. 바꾸면 연 파일을 다시 삼각화합니다(큰 파일은 오래 걸리고 메모리를 더 씁니다).',
    );
    openDialog('표시 설정', [unit, decimals, quality]);
  }

  // ───────────────────────── 테마 ─────────────────────────

  /** save: 이 탭이 고를 때만 기억한다(285차 — 다른 탭이 고른 값을 따라갈 때는 쓰지 않는다) */
  setTheme(t: Theme | null, save = true): void {
    this.storedTheme = t;
    if (save) writeStoredTheme(safeLocalStorage(), t);
    this.theme = resolveTheme(t, this.systemDark?.matches ?? true);
    this.applyTheme();
  }

  private applyTheme(): void {
    document.documentElement.dataset.theme = this.theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', this.theme === 'dark' ? '#232830' : '#ffffff');
    this.viewer?.setTheme(this.theme);
    if (this.themeBtn) {
      const dark = this.theme === 'dark';
      const label = '앱 설정';
      this.themeBtn.title = label;
      this.themeBtn.setAttribute('aria-label', label);
      const svg = this.themeBtn.querySelector('svg');
      svg?.replaceWith(icon(dark ? 'sun' : 'moon'));
    }
  }

  // ───────────────────────── 창 이벤트 ─────────────────────────

  private bindWindow(): void {
    // 키: bubble 단계(캔버스가 받은 키는 뷰어가 전파를 멈춘다)
    window.addEventListener('keydown', (ev) => this.onKey(ev));
    // 곡선 접선 잠금의 Shift는 캡처 단계에서(캔버스의 코어 키 듣기가 먼저 꺾은선 토막 방향으로 잠그기 전에) — 122차: 모든 키를 먼저 넘긴다
    // (그 누름 뒤 첫 Shift+Tab은 접선 잠금을 되돌려 코어 Tab 돌리기에 — 받았으면 아래 키를 보지 않음, 다른 키는 되돌리기를 버림).
    // 분해 손질 거리(43차)도: 끄는 동안 숫자 글쇠는 막대의 거리 칸으로(코어의 1~7 표준 뷰 키보다 먼저), 막 끈 뒤 Enter는 그 칸으로.
    // 154차: 모달 대화 상자가 열린 동안은 아무것도 받지 않는다(대화 상자 안 Shift+Tab이 뒤 측정을 접선으로 잠그지 않게 — onKey와 같은 규칙)
    // 291차: 누르고 있는 Enter는 브라우저가 되풀이마다 초점 단추·링크·메뉴 항목을 다시 눌렀다(켜고 끄는 단추·눈 단추가 반복마다 뒤집히고, 메뉴 단추는 연 메뉴의 항목 →
    // 연 단추 → 다시 열기를 되풀이) — 글 칸 밖의 Enter 되풀이는 막기만 한다(처음 한 번은 그대로, 대화 상자 안도. 글 칸의 Enter는 그 칸 몫)
    window.addEventListener(
      'keydown',
      (ev) => {
        if (ev.repeat && ev.key === 'Enter' && !isTextTarget(ev.target)) return void ev.preventDefault();
        if (dialogOpen()) return;
        if (this.tangentShift(ev) || ev.ctrlKey || ev.metaKey || ev.altKey || ev.key === 'Shift') return;
        if (
          this.tweakTool?.key(ev.key, ev.target) ||
          // 62차: 3D 보기가 받은 화살표는 코어 가상 커서가 쓴다 — 두 점 측정에서 가상 커서가 꺼져 있고 마우스·펜이 3D 보기 위면 방향 잠금이 먼저(코어보다 앞, keys.ts arrowOwner)
          (ev.target === this.viewer?.canvas && arrowOwner(!!this.viewer.keyboardCursor, this.pointerIn) === 'lock' && this.arrowMeasureLock(ev)) ||
          // 216차: 가상 커서가 켜진 동안은 X·Y·Z·L이 그 방향 잠금(커서가 꺼졌을 때의 → · ← · ↑ · ↓ — 받는 조건·되풀이·알림은 뷰어 조각 keysnap.ts lockKey)
          this.keySnap?.lockKey(ev)
        ) {
          ev.preventDefault();
          ev.stopPropagation();
        }
      },
      true,
    );
    // Shift를 떼거나 창이 흐려지면 코어가 Shift 잠금을 스스로 푼다(앱이 Shift로 건 접선 잠금은 앱이) — 다음 프레임에 잠금 안내를 맞춘다.
    // 291차: 뗄 때·누른 채 창을 떠날 때 누르고 있던 키의 되풀이가 미룬 쓰기(패널 크기·분해 손질)를 한 번에(letGo)
    window.addEventListener('keyup', (ev) => {
      this.letGo();
      if (ev.key !== 'Shift') return;
      this.tangentShift(false);
      this.scheduleHoverSnap();
    });
    window.addEventListener('blur', () => {
      this.letGo();
      this.tangentShift(false);
      this.scheduleHoverSnap();
    });
    // 끌어다 놓기: 창 어디에나
    let depth = 0;
    const hasFiles = (e: DragEvent) => !!e.dataTransfer && [...e.dataTransfer.types].includes('Files');
    window.addEventListener('dragenter', (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth++;
      this.dropEl.hidden = false;
      this.prepareViewer();
    });
    // 268차: 파일이 아닌 것(다른 페이지·앱 안의 링크·그림·글)은 글 칸 밖에 놓지 못하게 한다(dropEffect none — 놓을 수 없음 표시). 전에는 막지 않아 브라우저가
    // 놓은 링크·그림 주소로 옮겨 가 연 모형·분해·측정을 잃었다. 글 칸에 글을 놓는 기본 동작은 그대로
    window.addEventListener('dragover', (e) => {
      const files = hasFiles(e);
      if (!files && isTextTarget(e.target)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = files ? 'copy' : 'none';
    });
    window.addEventListener('dragleave', (e) => {
      if (!hasFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (!depth) this.dropEl.hidden = true;
    });
    // 268차: 끌기가 끝난 줄을 놓기와 창 밖 dragleave 셈으로만 알아, 그 dragleave를 잃으면(Esc로 그만둘 때 보내지 않는 브라우저, 끄는 사이 포인터 밑 알림이 닫혀
    // 빠진 칸의 dragleave는 창에 오지 않음) 덮개가 끌기 뒤에도 남아 3D 보기를 가렸다. 끄는 동안에는 포인터 사건이 오지 않으니 끌기 뒤 첫 움직임에 걷는다
    window.addEventListener('pointermove', () => {
      if (!depth) return;
      depth = 0;
      this.dropEl.hidden = true;
    });
    window.addEventListener('drop', (e) => {
      if (!hasFiles(e)) {
        if (!isTextTarget(e.target)) e.preventDefault();
        return;
      }
      e.preventDefault();
      depth = 0;
      this.dropEl.hidden = true;
      // 여러 개를 놓으면 이름으로 열 만한 첫 파일(없으면 첫 파일 — firstFile)
      // 268차: 여러 개면 무엇을 받는지 먼저 알린다 — 전에는 아래 손질 파일 갈래가 이 알림 앞에서 돌아가, 문서를 연 채 놓은 손질 파일 여럿의 나머지가 알림 없이 버려졌다
      const files = [...(e.dataTransfer?.files ?? [])];
      // 357차: Files 꼴인데 목록이 비면(메일 첨부·사진 앱 같은 약속 파일·폴더를 빈 목록으로 주는 브라우저) 전에는 덮개만 걷히고 아무 일 없이 끝나
      // 놓은 것이 왜 열리지 않는지 알 길이 없었다 — 까닭과 다른 길(파일 열기)을 알린다(공유 받기 실패와 같은 꼴·시간)
      // (toast는 닫기 함수를 돌려줄 뿐 약속이 아니라 `void` 없이 — reentry259·rejections286의 void 자리 표 밖)
      if (!files.length) {
        this.toast('놓은 것에서 파일을 받지 못했습니다 — 파일 열기로 여십시오.', 'warn', 8000);
        return;
      }
      // 555차: 열 만한 것이 여럿이면 조립과 부품 파일일 수 있다
      if (files.filter((x) => isOpenableName(x.name)).length > 1) return void this.openFiles(files);
      const f = this.firstFile(files);
      // 문서를 연 채 놓은 JSON은 분해 손질 파일로 받는다. 259차: 차례대로 — 앞 놓기를 끝까지 마친 뒤(막대 열고 닫기를 그 놓기가 쥔다 — 앞 파일을 읽는 사이 또 놓으면
      // 앞 것이 막대를 닫아 뒤 것이 알림 없이 버려졌다). 줄은 거절되지 않게 둔다(하나가 던져도 다음 놓기는 받는다 — 까닭은 콘솔에)
      // 290차: 놓을 때의 문서에 건다 — 전에는 차례가 올 때의 문서를 읽어, 앞 손질 파일을 받는 사이 다른 STEP을 놓으면 줄에 선 손질 파일이 새 문서에 걸렸다(분해 막대·손질·알림)
      const d = this.doc;
      if (f && d && /\.json$/i.test(f.name)) return void (this.tweakDrops = this.tweakDrops.then(() => this.dropTweaks(f, d)).catch(console.error));
      if (f) void this.openFile(f);
    });
    // 시스템 테마가 바뀌면(사용자가 고르지 않았을 때만) 따라간다
    this.systemDark?.addEventListener('change', () => {
      if (this.storedTheme) return;
      this.theme = resolveTheme(null, this.systemDark?.matches ?? true);
      this.applyTheme();
    });
    // 285차(같은 앱을 연 다른 탭·홈 화면 앱 창): 다른 탭이 고른 테마도 따라간다(storage 사건 — 쓴 탭이 아닌 탭에만 온다). 화면 전체에 걸린 값이라 전에는 다시 열 때까지
    // 탭마다 다른 테마로 남았다. 읽어 따르기만 하고 쓰지 않는다. 표시 설정·한 글자 키·패널 크기는 다시 열 때 읽는다(쓰기는 바꾼 열쇠만 — 266차, 다른 탭 값을 지우지 않음)
    // 295차: 다른 탭이 저장소를 비우면(clear — key null) 그것도 — 전에는 비운 뒤에도 이 탭이 옛 고름을 쥐어 시스템 바뀜까지 무시했다(새로 고치면 시스템을 따름).
    // 값은 사건의 저장소가 아니라 테마를 남기는 저장소에서 다시 읽는다(세션 저장소를 비운 사건이면 저장 값 그대로 — 테마 그대로)
    window.addEventListener('storage', (e) => {
      if (e.key === THEME_KEY || e.key === null) this.setTheme(readStoredTheme(safeLocalStorage()), false);
    });
    // 275차: 인쇄(Ctrl+P·브라우저 메뉴) 동안 3D 보기를 지금 화면 그림으로 바꿔 두고 인쇄 뒤 걷는다 — WebGL 캔버스는 코어가 그린 뒤 버퍼를 비우고(코어 설정)
    // 쪽 비율로 늘어나 빈 칸·찌그러진 그림으로 찍힐 수 있었다(그림은 뷰어 조각 imagedlg.ts printShot). beforeprint가 두 번 와도 그림은 하나
    let printing = false;
    let unshot: (() => void) | null = null;
    const unprint = (): void => {
      printing = false;
      unshot?.();
      unshot = null;
    };
    window.addEventListener('beforeprint', () => {
      unprint();
      printing = true;
      if (this.doc && this.viewer) unshot = this.ent?.printShot(this.viewer) ?? null;
    });
    window.addEventListener('afterprint', unprint);
    // 371차(SKP 376 꼴): 연결이 돌아오면 끊긴 때 받지 못한 조각 글에 단 「인터넷 연결이 끊겼습니다 — 연결되면 다시 …」(310차 OFFLINE_NOTE)를 뗀다 — 전에는 연결된 뒤에도
    // 시작 화면 오류 칸은 다음 열기가 될 때까지, 떠 있는 알림은 닫힐 때까지 그 글이었다. 알림은 글 칸(둘째 자식 — 313차)의 끝 조각과 그 앞 빈칸만, 단추는 그대로(누를 때 다시 받기)
    window.addEventListener('online', () => {
      for (const t of offlineNoted()) {
        const n = t.children[1]?.lastElementChild;
        n?.previousSibling?.remove();
        n?.remove();
      }
      // 372차: 끊긴 때 다시 열 길이 없어 단추 없이 뜬 받기 실패 알림(고른·끌어 놓은 파일의 열기 오류)에 연결된 때와 같은 「새로 고침」(301차 — 310차가 끊긴 때 뺀 까닭은
      // 끊긴 채 다시 읽기뿐). toast()의 단추와 같은 꼴: 닫기 앞 자리 · 글 칸 설명(313차) · 두 번 누름 버림(294차) · 누르면 닫고 할 일(또 받지 못하면 할 일만 새로 — 289차)
      for (const [t, close, a] of offlineBare()) {
        const btn = h('button', { type: 'button', class: 'btn small toast-act', 'aria-describedby': t.children[1]?.id }, a.label);
        btn.addEventListener(
          'click',
          once(() => {
            close();
            a.run();
          }),
        );
        t.lastElementChild?.before(btn);
      }
      if (!this.lastErrorParts.includes(OFFLINE_NOTE)) return;
      this.lastErrorParts = this.lastErrorParts.filter((p) => p !== OFFLINE_NOTE);
      this.lastError = this.lastErrorParts.join(' ');
      this.updateAll();
    });
    // 휴대폰 ↔ 넓은 화면을 넘나들면 패널 기본값을 다시 정한다(휴대폰을 세로에서 가로로 돌려도 패널이 저절로 열리지 않게).
    // 261차: 창 크기가 바뀐 것뿐이라 맞춰 둔 카메라는 그대로 두고(전에는 좁은 화면이 되면 전체 보기로 돌아갔다), 저절로 닫힌 패널 안 초점은 도구 막대 패널 단추로(keynav 구조와 같은 곳).
    // 275차: 인쇄 동안 쪽 폭으로 다시 잰 질의(브라우저가 인쇄를 시작할 때 돌린다)와 인쇄 뒤 앞 값으로 돌아온 알림은 패널을 여닫지 않는다 — 값이 바뀔 때만
    // (전에는 닫아 둔 패널이 인쇄 뒤 열리고, 열린 패널 안 초점이 인쇄 동안 도구 막대로 옮겨진 채 남았다)
    let was = this.phone?.matches;
    // 282차: 폭이 그대로이고 글 칸에 초점이 있으면 화면 자판이 높이만 줄인 것(레이아웃 높이까지 줄이는 브라우저 — 앱 안 웹뷰 등, 태블릿 가로가 높이 500px 밑으로) —
    // 패널 기본값을 바꾸지 않는다(전에는 패널을 닫고 초점을 도구 막대로 옮겨 쓰던 거르기·밀도 칸과 자판이 사라졌다 — 메뉴 261차 「폭이 그대로면 높이만」 꼴)
    let wide = innerWidth;
    this.phone?.addEventListener('change', () => {
      if (printing || this.phone?.matches === was || (innerWidth === wide && isTextTarget(document.activeElement))) return;
      was = this.phone?.matches;
      wide = innerWidth;
      this.viewer?.setViewCubeSize(this.cubeSize());
      const had = this.panel.el.contains(document.activeElement);
      this.togglePanel(!this.phone?.matches, false);
      if (had && !this.panel.open) this.root.querySelector<HTMLElement>('.toolbar [data-tool=panel]')?.focus({ preventScroll: true });
      this.keepFocus();
      // 뷰 큐브 크기가 바뀌었다(캔버스 크기가 바뀌면 LabelAvoid가 다시 잰다 — 그대로여도 큐브 자리는 새로)
      this.labelAvoid?.update();
    });
    // 278차: 손가락 ↔ 마우스가 바뀌면(2-in-1 기기에서 키보드를 떼거나 마우스를 꽂음 — 손가락 질의 change) 처음 한 번 정한 파일 고르기 거르개와
    // 측정·면 고르기 안내(키 설명·길게 누르기 — 띠·상태 막대·패널 아래 띠)를 지금 입력 방식으로. 전에는 다음 측정·고르기 사건 전까지 옛 방식 글이었다
    this.coarse?.addEventListener('change', () => {
      if (this.coarse?.matches) this.fileInput.removeAttribute('accept');
      else this.fileInput.accept = OPEN_ACCEPT;
      this.updateStatus();
      this.panel.onMeasure();
      this.keepFocus();
    });
  }

  /**
   * 325차(WCAG 2.5.6 동시 입력 방식·2.4.3): 휴대폰·손가락 판정이 바뀌어(2-in-1에 키보드·트랙패드를 붙이고 뗌, 창 폭) 초점 칸이 숨으면 — 넓은 화면 마우스 꼴의
   * 면 고르기·고른 부품 띠(styles.css), 휴대폰 꼴의 넓은 화면 전용 도구 단추, 손가락 휴대폰의 나무 도구 줄 ↔ ⋯ — 도구 막대 Tab 멈춤·패널 고른 탭(보이면),
   * 아니면 3D 보기로(keynav 되찾기와 같은 곳). 전에는 문서로 빠져 다음 Tab이 처음부터 돌았다(concurrent325)
   */
  private keepFocus(): void {
    const a = document.activeElement as HTMLElement | null;
    if (a?.checkVisibility?.() !== false || !this.root.contains(a)) return;
    const to = a.closest('[role=toolbar], .panel')?.querySelector<HTMLElement>('[role=toolbar] > [tabindex="0"], [role=tab][aria-selected=true]');
    (to?.checkVisibility() ? to : this.viewer?.canvas)?.focus({ preventScroll: true });
  }

  /** 291차: 누르고 있던 키의 되풀이가 미룬 쓰기 — 패널 크기(resize.ts)·분해 손질(explodetool — 최근 문서 항목)를 한 번(창 keyup·blur가 부른다) */
  private letGo(): void {
    this.resizer.flush();
    this.tweakTool?.flush();
  }

  private onKey(ev: KeyboardEvent): void {
    if (ev.defaultPrevented) return;
    const action = routeKey({ key: shortcutKey(ev), ctrl: ev.ctrlKey, meta: ev.metaKey, alt: ev.altKey, shift: ev.shiftKey, inText: isTextTarget(ev.target), control: controlOf(ev.target), hasDoc: this.hasDoc, viewOnly: !this.letterKeys && !this.hostEl.contains(ev.target as Node), modal: dialogOpen() });
    if (!action) return;
    // 270차: 키를 누르고 있으면 브라우저가 같은 키를 되풀이(repeat)로 다시 보낸다 — 켜고 끄기(F7 격자·I 격리)는 반복마다 뒤집혀 뗀 때 상태가 반복 수에 달렸고,
    // 한 번만 할 일(Ctrl/⌘+O 고르기 창·Home 홈 뷰·Esc 한 단계 — 대화 상자를 닫은 뒤 되풀이가 측정·고르기까지 풀었다)은 반복마다 다시 돌았다. 처음 한 번만 하고
    // 되풀이는 막기만 한다(Ctrl/⌘+O 되풀이가 브라우저 열기로 새지 않게). 되돌리기·다시 하기와 코어 보기 키(가상 커서 화살표 등 — 되풀이가 맞음)는 그대로
    if (ev.repeat && !/^(viewer|undo|redo)$/.test(action)) return void ev.preventDefault();
    const v = this.viewer;
    // 부품을 끄는 중 Esc는 그 끌기만 취소한다(앞 자리로)
    if (action === 'escape' && this.tweakTool?.dragging) {
      this.tweakTool.cancel();
      ev.preventDefault();
      return;
    }
    // 두 점 측정 방향 잠금: 화살표(→·←·↑ 축, ↓ 지금 방향)
    if (action === 'viewer' && this.arrowMeasureLock(ev)) {
      ev.preventDefault();
      return;
    }
    // 263차: 라틴 밖 자판(한글 ㄹ·키릴 а — 입력기가 가로챈 Process도)의 글자 키는 코어 보기 키(F 전체 보기)도 물리 키 글자로 받게 그 글자로 넘긴다
    // (코어는 적힌 글자만 읽는다 — 3D 보기가 받은 ㄹ도 코어가 막지 않아 여기로 온다. 코어 0.94.0은 객체 키 사건을 받고, 막기는 원래 사건에)
    const key = shortcutKey(ev);
    if (action === 'viewer' && key !== ev.key) {
      v?.handleKey({ key, code: ev.code, target: ev.target, shiftKey: ev.shiftKey, repeat: ev.repeat, preventDefault: () => ev.preventDefault() } as unknown as KeyboardEvent);
      return;
    }
    switch (action) {
      case 'open':
        ev.preventDefault();
        this.pickFile();
        return;
      case 'viewer':
        // F·1~7 등 뷰어 키: 코어 규칙대로(처리하면 코어가 preventDefault). Shift는 코어가 측정 방향을 잠근다
        // (0.10.0 방향 추론, 0.12.0부터 모서리 끝에서 그 모서리의 다른 끝·가운데 점을 가리킬 때 그 모서리 방향도)
        v?.handleKey(ev);
        if (ev.key === 'Shift' && !ev.repeat) this.refreshLock();
        return;
      case 'grid':
        this.toggleGrid();
        break;
      case 'hide':
        if (!this.hideSelection()) return;
        break;
      case 'isolate':
        if (!this.isolateSelection()) return;
        break;
      case 'home':
        this.goHome();
        break;
      case 'undo':
        // 분해 손질 한 단계(분해 막대가 열려 있고 되돌릴 것이 있을 때만 — 아니면 브라우저 기본 동작 그대로). 291차: 되풀이면 최근 문서 남기기는 뗄 때(letGo)
        if (!this.tweakTool?.undo(ev.repeat)) return;
        break;
      case 'redo':
        // 되돌린 분해 손질 다시 하기(Ctrl/⌘+Shift+Z·Ctrl+Y — 다시 할 것이 없으면 브라우저 기본 동작 그대로)
        if (!this.tweakTool?.redo(ev.repeat)) return;
        break;
      case 'escape':
        // 대화 상자·메뉴 닫기 → 해석 취소 → 측정 지우기(점이 있으면 코어가)·끄기 → 고르기 풀기
        if (closeDialog()) break;
        if (closeMenu()) break;
        if (this.loading) {
          this.cancel();
          break;
        }
        if (this.entMeasuring) {
          // 누른 개체가 있으면 지우고, 없으면 측정을 끝낸다
          if (this.doc?.ent.picks.length) this.clearEntities();
          else this.toggleMeasure(false);
          break;
        }
        if (v?.measureMode) {
          if (v.measurePointCount > 0 && v.handleKey(ev)) return;
          this.toggleMeasure(false);
          break;
        }
        // 여러 개 고르기는 먼저 끄고(고른 것은 둔다), 한 번 더 누르면 고르기를 푼다
        if (this.multiPick) {
          this.toggleMultiPick(false);
          break;
        }
        if (this.clearSelection()) break;
        return;
    }
    ev.preventDefault();
  }

  // ───────────────────────── 상태 ─────────────────────────

  private setLoading(l: Loading | null): void {
    // 157차: 숨어 있던 카드를 보이는 차례면 단계 칸(알림 칸)은 비운 채 한 번 그린 뒤(nextPaint) 첫 글을 넣는다 — 숨긴 칸은 접근성 트리에 없어
    // 숨김을 푸는 같은 차례에 넣은 글은 프로그램에 따라 읽지 않았다(nextFrame은 그 프레임의 스타일·그리기 전에 돌아 숨김 풀기와 한 번에 간다).
    // 빈 한 장은 다른 것을 움직이지 않는다(.busy-row 양 끝 맞춤 — 백분율은 오른쪽 그대로, 줄 높이 같음)
    const late = !!l && this.busyEl.hidden;
    // 189차: 카드를 숨기는 차례(「취소」 누름·Esc·다 열림·실패 — 모두 여기)에 초점이 카드 안(「취소」)이었으면 숨긴 뒤 알림 칸과 같은 곳(166차)으로 — 3D 보기, 문서 전이면 「파일 열기」
    // (WCAG 2.4.3 — 전에는 숨은 버튼과 함께 문서로 빠졌다). 카드 밖이면 그대로(시작 화면에서 연 문서는 앞서 updateAll이 3D 보기로)
    const had = !l && this.busyEl.contains(document.activeElement);
    // 350차: 앞 여는 중 상태(상태 막대가 지금 보이는 글 — 아래에서 견준다)
    const was = this.loading;
    this.loading = l;
    this.busyEl.hidden = !l;
    // 346차(긴 작업 취소 — 287차 판정 (나) 꼴): 카드가 떠 있는 동안 안드로이드 뒤로 단추·뒤로 몸짓(닫기 요청)은 「취소」와 같은 길 — 전에는 받는 칸이 없어 브라우저가
    // 앞 쪽으로 가 앱을 떠났다(여는 파일과 앞 문서·보기를 함께 잃음). 카드를 거두면(다 열림·실패·취소·다른 열기의 끝) 감시도 거둔다(남으면 다음 뒤로 단추 한 번을 먹는다)
    if (l) this.busyWatch ??= closeWatch(() => this.cancel());
    else {
      this.busyWatch?.destroy();
      this.busyWatch = null;
    }
    if (had) (this.doc ? this.viewer?.canvas : this.startOpen)?.focus({ preventScroll: true });
    if (l) {
      // 238차(WCAG 1.4.12): 말줄임 이름(.busy-name)은 말풍선에 전체 — 글 간격을 넓히면 더 일찍 잘리고 카드가 떠 있는 동안 다시 볼 곳이 없었다
      // 350차(진행 표시 ④): 진행 알림(해석 60 ms·받기 80 ms)마다 같은 값을 다시 쓰지 않는다 — 이름·백분율 자리·막대 폭·값·값 글·상태 막대는 바뀔 때만
      // (전에는 알릴 때마다 모두 다시 써 정수 백분율이 그대로여도 진행 막대 값이 바뀜으로 났다 — 화면 낭독기의 진행 막대 알림)
      if (this.busyName.title !== clipText(l.name)) this.busyName.textContent = this.busyName.title = clipText(l.name);
      // Keep stage messages separate from punctuation so every progress stage
      // uses its catalog entry, including worker-provided stage names.
      // 알림 칸이므로 단계가 바뀔 때만 바꾼다(진행할 때마다 같은 글을 다시 넣으면 다시 읽는다)
      if (this.busyStage.dataset.stage !== l.stage) {
        const st = l.stage;
        this.busyStage.dataset.stage = st;
        // 늦게 넣을 때 그사이 다음 단계가 왔거나 카드를 닫았으면 넣지 않는다
        const put = () => this.busyStage.dataset.stage === st && this.busyStage.replaceChildren(document.createTextNode(st), document.createTextNode('…'));
        if (late) {
          this.busyStage.replaceChildren();
          void nextPaint().then(put);
        } else put();
      }
      // 248차: 받은 양이 있으면 백분율 대신 그 글(알림 칸 밖 — 진행은 막대 aria-valuenow, 크기를 모르는 받기는 늘 「0%」였다)
      // 510차: 받은 양도 모르면(코어 기다림) 백분율 자리는 빈칸 — 단계 글만
      const pct = l.amount ?? (l.unknown ? '' : fmtPercent(l.fraction));
      const w = `${Math.round(Math.max(0.02, l.unknown ? 0 : l.fraction) * 1000) / 10}%`;
      if (this.busyBar.style.width !== w) this.busyBar.style.width = w;
      const bar = this.busyBar.parentElement;
      if (bar) {
        // 350차(③): 크기를 모르는 받기는 값 없는 막대(모름 — aria-valuenow 없음)
        const now = l.unknown ? null : String(Math.round(l.fraction * 100));
        if (bar.getAttribute('aria-valuenow') !== now) {
          if (now === null) bar.removeAttribute('aria-valuenow');
          else bar.setAttribute('aria-valuenow', now);
        }
        // 342차(WCAG 4.1.2): 막대 값 글은 그 보이는 글 — 백분율 자리와 함께 바꾼다(견줌은 값 글로 — 화면 글은 브라우저 번역이 바꿀 수 있다, 276차 (라))
        if ((bar.getAttribute('aria-valuetext') ?? '') !== pct) {
          this.busyPct.textContent = pct;
          if (pct) bar.setAttribute('aria-valuetext', pct);
          else bar.removeAttribute('aria-valuetext');
        }
      }
    } else delete this.busyStage.dataset.stage;
    // 350차(④): 상태 막대 문서 칸은 그 글(이름·백분율 — 크기를 모르면 받은 양)이 바뀔 때만 다시 그린다(카드를 띄우고 거둘 때는 늘)
    if (!l || !was || l.name !== was.name || (l.unknown ? l.amount : fmtPercent(l.fraction)) !== (was.unknown ? was.amount : fmtPercent(was.fraction))) this.updateStatus();
  }

  /**
   * 오류 알림: 문장 조각(번역층이 조각마다 옮긴다 — 한 글로 이으면 뒤 조각이 변수로 잡혀 한국어로 남는다).
   * 225차: action이면 알림에 단추(받지 못한 조각의 「다시 시도」·「새로 고침」 — load), 닫는 함수를 돌려준다(같은 글 알림 하나 — dom.ts loadFailed)
   * 504차: ms — 같은 일을 할 다른 길이 없는 단추면 SOLE_ACTION_MS(load의 IFC·다른 사이트 갈래), 그 밖은 9초
   */
  private showError(parts: string[], action?: { label: string; run: () => void }, ms = 9000): () => void {
    this.lastErrorParts = parts;
    this.lastError = parts.join(' ');
    const close = this.toast(parts, 'error', ms, action);
    this.errorCloses.push(close);
    this.updateAll();
    return close;
  }

  /**
   * 잠깐 보이는 알림(action을 주면 단추 하나 — 누르면 닫고 실행한다, keep이면 알림 칸 한도(셋)에 밀리지 않음 — 144차).
   * ms 뒤 닫는 시계는 pushToast가 맡아 마우스가 올라 있거나 초점이 그 안이면 멈춘다(160차). 닫는 함수도 pushToast가 돌려준다 — 닫히는 알림 안에
   * 초점이 있었으면 알림 칸에 들어오기 전 자리로, 없으면 3D 보기(문서 전이면 시작 화면 「파일 열기」)로 돌려준다(166차). 동작은 닫은 뒤라 명령이 옮긴 초점이 남는다.
   * 212차: 오류 글 칸은 앱 글 칸(data-i18n-ui) — 해석 일의 「압축을 풀었지만 STEP 글이 아닙니다. {까닭}」처럼 틀이 잡은 까닭(앱 글)도 옮긴다(파일 이름·ZIP 항목 이름은 갇혀 그대로).
   * 230차: ui면 안내·경고 알림도 앱 글 칸(복사 알림 — 틀이 잡은 앱 낱말을 원문으로 받아 언어를 바꿔도 새 언어로)
   * 336차(WCAG 3.1.2): 오류 알림 글의 날 오류 글(브라우저·엔진 영어 예외 문구)은 lang="en" 마디로(warnparts.ts warningNodes raw — 시작 화면 오류 칸도)
   * 522차: 오류 알림 글 조각은 1,000자에서 자르고 「전체 값 보기」(errorNodes — 시작 화면 오류 칸도)
   */
  toast(msg: string | string[], kind: 'info' | 'warn' | 'error' = 'info', ms = 3500, action?: { label: string; run: () => void }, keep = false, ui = kind === 'error'): () => void {
    const close = h('button', { type: 'button', class: 'icon-btn', 'aria-label': '알림 닫기' });
    close.append(icon('close', 14));
    const act = action ? h('button', { type: 'button', class: 'btn small toast-act' }, action.label) : null;
    const t = h('div', { class: `toast ${kind}`, role: kind === 'error' ? 'alert' : 'status', 'data-keep': keep }, icon(kind === 'info' ? 'info' : 'warn', 16), h('span', { 'data-i18n-ui': ui }, ...(kind === 'error' ? errorNodes(msg) : Array.isArray(msg) ? msg.flatMap((m, i) => (i ? [' ', h('span', {}, ...warningNodes(m))] : [h('span', {}, ...warningNodes(m))])) : [msg])), act, close);
    const remove = pushToast(this.toasts, t, 3, ms, () => (this.doc ? this.viewer?.canvas : this.startOpen));
    // 313차(WCAG 2.4.6·4.1.2): 알림이 둘 이상 떠 있으면 ✕·동작 단추가 같은 이름(「알림 닫기」·「다시 시도」)이라 그 알림 글 칸을 설명으로(알림마다 다른 id —
    // 글 칸은 번역층이 옮기는 칸이라 다섯 언어 그대로). 글 칸은 아이콘 다음 둘째 자식
    const say = t.children[1];
    // 481차(WCAG 4.1.3): 모달 상자가 열린 동안(표시 설정에서 바꾼 다시 삼각화의 끝·실패 등) 상자 밖 알림은 읽히지 않아(inert) 글 칸 사본을 상자 안 알림 칸에도 — id를 붙이기 전에
    // 522차: 사본에서는 「전체 값 보기」 단추를 뺀다(보이지 않는 칸이라 Tab이 닿으면 안 된다 — 글만 읽힌다)
    if (say && dialogOpen()) {
      const copy = say.cloneNode(true);
      if (copy instanceof Element) for (const b of copy.querySelectorAll('button')) b.remove();
      dialogSay(copy);
    }
    if (say) {
      say.id = `toast-msg-${++this.descIds}`;
      for (const b of [act, close]) b?.setAttribute('aria-describedby', say.id);
    }
    // 294차: 두 번 누름의 둘째는 버린다(once) — 알림 칸은 아래에 붙은 세로 줄이라 닫힌 알림 자리로 위 알림이 내려와 둘째 누름이 그 알림을 닫거나 실행했다
    act?.addEventListener(
      'click',
      once(() => {
        remove();
        action!.run();
      }),
    );
    close.addEventListener('click', once(remove));
    return remove;
  }

  /**
   * 224차(WCAG 3.3.1·4.1.3): 열 때 받는 조각(export·selink·explodebar·사전)을 받지 못한 길의 catch — 경고 알림과 「다시 시도」(dom.ts loadFailed: 까닭은 콘솔에만,
   * 같은 글 알림은 하나로). retry는 그 명령을 처음부터 다시(또 받지 못하면 같은 길로 알림을 갈아 끼운다). 언어 사전은 main.ts가 이것으로 잇는다(i18n.ts)
   */
  fail(msg: string, retry: () => unknown, key?: string): (e: unknown) => undefined {
    // 310차: 연결이 끊긴 때는 「연결되면 다시」 조각(n)을 글 뒤에(조각마다 번역 — dom.ts loadFailed)
    // 448차: key — 「다시 시도」를 누른 것의 기억 열쇠(없으면 글 — 언어 사전은 언어 코드, main.ts)
    return (e) => loadFailed(e, msg, retry, (m, a, n) => this.toast(n ? [m, n] : m, 'warn', 8000, a), undefined, key);
  }

  /**
   * 244차(WCAG 4.1.3): 화면 읽기 프로그램에만 알리는 칸(상태 막대 안 role=status — 53차 「열었습니다」)에 글 하나. 패널(PanelHost say)이 이름 거르기 결과 수를 넘긴다
   * (다시 그린 본문의 새 줄은 알림 영역이 아니다). 번역층이 칸 글을 옮긴다. 475차: 띠 글 조각(조각마다 번역 — refreshBar)도
   */
  say(text: string | Node[], dlg = true): void {
    const t = h('span', {}, ...(typeof text === 'string' ? [text] : text));
    // 482차(WCAG 4.1.3 — 481차 toast 꼴): 모달 상자가 열린 동안(여는 동안 연 「표시 설정」 — 328차) 이 칸은 상자 밖(inert)이라 사본을 상자 안 알림 칸에도.
    // dlg 거짓: 같은 동작의 알림 상자가 이미 상자 안에 알렸을 때(다시 삼각화 — 같은 칸을 덮지 않게 하나만)
    if (dlg && dialogOpen()) dialogSay(t.cloneNode(true));
    // 288차(WCAG 4.1.3): 같은 글을 다시 알릴 때(같은 파일을 다시 열었음·같은 거르기 결과 수) 그대로 넣으면 칸 글이 바뀌지 않아 읽지 않았다 — 늘 한 번 그린 뒤 더한 글로
    // (보이지 않는 칸이라 한 그림 늦어도 보이는 것은 같다)
    hearLate([t]);
    this.sayEl.replaceChildren(t);
  }

  private updateAll(): void {
    const d = this.doc;
    // 시작 화면의 단추(파일 열기·예제 열기·최근 문서)로 열었으면 초점을 3D 보기로 넘긴다(53차 — 시작 화면이 숨으며 초점이 body로 날아갔다)
    const fromStart = !!d && !this.startEl.hidden && this.startEl.contains(document.activeElement);
    this.startEl.hidden = !!d;
    // 문서가 없을 때 시작 화면 뒤에 미리 만든 캔버스로 초점이 가지 않게
    this.hostEl.inert = !d;
    if (fromStart) this.viewer?.canvas.focus({ preventScroll: true });
    this.startError.hidden = !this.lastError || !!d;
    this.startError.replaceChildren(...(this.lastError ? errorNodes(this.lastErrorParts) : []));
    this.docNameEl.textContent = d ? clipText(d.name) : '';
    this.docNameEl.title = d ? clipText(d.name) : '';
    if (!d) document.title = APP_TITLE;
    this.toolbar.refresh();
    this.panel.setOpen(this.panelOpen);
    this.updateStatus();
  }

  private updateStatus(): void {
    const d = this.doc;
    this.statusDoc.innerHTML = '';
    if (this.loading) {
      // 350차(진행 표시 ③): 크기를 모르는 받기는 「0%」 대신 받은 양, 묶어 그리기 조각 기다림(NaN — showDoc)은 백분율 없이
      // 510차: 받은 양도 모르면(첫 문서의 코어 기다림) 단계 글만(있는 원문 — 문서 이름은 여는 중 카드에)
      const l = this.loading;
      this.statusDoc.append(h('span', {}, l.unknown && !l.amount ? l.stage : `${isolateText(l.name)} 여는 중… ${l.unknown ? l.amount : fmtPercent(l.fraction)}`));
    } else if (d) {
      if (this.upload !== null) this.statusDoc.append(h('span', {}, Number.isNaN(this.upload) ? '화면에 올리는 중' : `화면에 올리는 중 ${fmtPercent(this.upload)}`));
      for (const it of docStatus(d)) this.statusDoc.append(h('span', { title: it.title ?? null }, it.text));
    } else {
      this.statusDoc.append(h('span', {}, 'STEP 파일을 열거나 끌어다 놓으세요'));
    }
    const sel = d ? this.selectionText(d) : [];
    const detail = d && sel.length ? this.selectionDetail(d) : [];
    const sp = d?.measure ? this.ent!.snapPair(d.measure) : null;
    // 측정 방향 잠금 안내는 따로 둔다(번역이 안내 글을 한 덩어리로 찾게)
    const lock = this.measureLockHint();
    this.statusSel.replaceChildren(
      ...sel,
      ...detail.flatMap((x) => [' · ', h('span', {}, x)]),
      ...(sp ? [' · ', h('span', {}, sp[0]), ' → ', h('span', {}, sp[1])] : []),
      ...(lock ? [' · ', h('span', { class: 'st-lock' }, lock)] : []),
    );
    // 좁은 막대에서 말줄임된 고른 것 이름을 말풍선으로(59차 — 말풍선이 없어 긴 이름을 볼 수 없었다)
    this.statusSel.title = this.statusSel.textContent ?? '';
    this.refreshBar();
  }

  /**
   * 측정 띠: 측정 중이면 다음에 누를 곳 안내나 결과(거리와 dx·dy·dz), 면 고르기 중이면 고른 면의 종류·주요 치수·넓이,
   * 둘 다 아니고 패널이 닫혀 있으면 고른 부품의 이름과 외형 크기(고른 부품 카드)
   */
  private refreshBar(): void {
    const d = this.doc;
    const v = this.viewer;
    // 여러 개 고르기 중에는 패널(나무)을 열어도 띠를 둔다(무엇을 모았는지와 끝내기 — 넓은 화면도)
    const mode = !d || !v || this.loading ? null : this.measuring ? 'measure' : this.faceMode ? 'face' : this.multiPick ? 'multi' : !this.panelOpen && selectionItemIds(d).length ? 'select' : null;
    // 288차: 띠가 숨김에서 보이는 차례(아래 hearLate — 띠가 없으면 그 앞에서 돌아감)
    const shown = this.measureBar.hidden;
    this.measureBar.hidden = !mode;
    // 측정 중에는 넓은 화면에도 띠를 보인다(측정 종류 고르기)
    this.measureBar.classList.toggle('measuring', mode === 'measure');
    // 558차: 여러 면 고르기 중에도 넓은 화면에 띠를 보인다
    const many = mode === 'multi' || (mode === 'face' && this.faceAdding);
    this.measureBar.classList.toggle('multi', many);
    this.measureKindSeg.hidden = mode !== 'measure';
    for (const [k, b] of this.measureKindBtns) {
      const on = k === this.measureKind;
      b.classList.toggle('on', on);
      b.setAttribute('aria-checked', String(on));
    }
    if (mode !== this.barMode) {
      this.barMode = mode;
      this.barSrc = '';
      // ✕ 이름은 같은 일을 하는 다른 자리 이름과 같게(169차 — WCAG 3.2.4: 고른 부품 카드는 작업 메뉴와 같은 「고르기 풀기」, 전에는 「선택 해제」)
      const close = mode === 'face' ? '면 고르기 끝내기' : mode === 'select' ? '고르기 풀기' : mode === 'multi' ? '여러 개 고르기 끝내기' : '측정 끝내기';
      this.measureClose.title = close;
      this.measureClose.setAttribute('aria-label', close);
      this.measureClear.hidden = mode !== 'measure';
      if (mode !== 'measure') this.measureLock.hidden = true;
      this.selFit.hidden = mode !== 'select' && mode !== 'multi';
      this.selProps.hidden = mode !== 'select' && mode !== 'multi';
      this.selMulti.hidden = mode !== 'select';
      this.selMore.hidden = mode !== 'multi';
    }
    if (d && (mode === 'select' || mode === 'multi')) {
      const none = !selectionItemIds(d).length;
      this.selFit.disabled = none;
      this.selProps.disabled = none;
    }
    this.faceBar?.refresh(mode === 'face');
    // 띠가 보이는 동안 측정 결과·고른 것은 띠 글 칸이 알리고 패널 아래 띠는 알리지 않는다(53차 — 둘 다 알려 같은 결과를 두세 번 읽었다).
    // 147차: 넓은 화면·마우스는 측정·여러 개 고르기만 띠를 보인다(styles.css) — 면 고르기·고른 부품 카드는 띠 글 칸이 숨어 읽히지 않으니 패널 아래 띠가 알린다
    this.panel.footLive(!(mode === 'measure' || many || (!!mode && (!!this.narrow?.matches || this.touch))));
    const E = this.ent;
    if (!mode || !d || !v || !E) return;
    const fm = this.fmt;
    const t = h('div');
    /** 마우스를 따라 바뀌는 잠금 안내(알림 밖 — 아래 lockText 줄) */
    let hover = '';
    if (mode === 'measure' && this.entMeasuring) {
      this.measureLock.hidden = true;
      // 개체 측정 글(viewerkit 조각 entpick.ts entityBar — 62차에 앱 입구에서 옮김. 개체 측정은 뷰어가 있어야 켠다)
      t.append(...E.entityBar(d.ent, fm, this.touch));
      this.measureClear.disabled = !d.ent.picks.length;
    } else if (mode === 'measure') {
      if (d.measure) {
        const m = E.measureLines(d.measure, fm);
        t.append(h('b', { class: 'mb-value' }, m.value), h('span', { class: 'mb-sub' }, m.axes));
        // 붙잡은 종류(끝점·가운데 점·중심 — 이름마다 따로 번역되게 조각으로)
        const sp = this.ent!.snapPair(d.measure);
        if (sp) t.append(h('span', { class: 'mb-sub mb-snap' }, h('span', {}, sp[0]), ' → ', h('span', {}, sp[1])));
      } else t.append(h('span', { class: 'mb-hint' }, E.measureHint(v.measurePointCount, false, this.touch)));
      // 방향 잠금: 안내는 따로(키보드 기기는 Shift·화살표, 잠갔으면 잠근 방향), 단추는 끝점을 잡는 동안과 잠갔을 때
      const lockText = this.measureLockHint();
      // 288차(WCAG 4.1.3): 잠그지 않고 가상 커서도 아닌 동안의 안내(Shift·화살표 ↔ 화살표)는 마우스가 지나는 자리에 잠글 방향이 있는지를 따라 바뀐다 — 띠 글(알림 칸)에는
      // 알리지 않는 빈 칸으로 두고 글은 넣은 뒤 그 자리에(244차 스냅 이름 칸 꼴, 상태 막대에 같은 글). 전에는 마우스를 옮기는 동안 띠 글 전체를 초당 여러 번 다시 읽었다
      if (lockText && !v.measureInferenceLock && !this.cursorArrows()) hover = lockText;
      if (lockText) t.append(h('span', { class: `mb-sub mb-lock-hint${v.measureInferenceLock ? ' on' : ''}`, 'aria-hidden': !!hover && 'true' }, hover ? '' : lockText));
      const locked = !!v.measureInferenceLock;
      this.measureLock.hidden = !(v.measurePointCount === 1 || locked);
      this.measureLock.setAttribute('aria-pressed', String(locked));
      this.measureLock.classList.toggle('on', locked);
      this.measureLock.title = locked ? '방향 잠금 풀기' : '지금 방향 잠그기(다시 누르면 풀기)';
      this.measureClear.disabled = !d.measure && !v.measurePointCount;
    } else if (d.face || d.edge) t.append(...E.pickText(d, fm));
    else if (mode === 'face') t.append(h('span', { class: 'mb-hint' }, this.faceBar!.hint()));
    else if (mode === 'multi' && !selectionItemIds(d).length) t.append(h('span', { class: 'mb-hint' }, E.multiHint(this.bodyPick)));
    else {
      // 부품 이름은 파일 글이라 FSI…PDI로 가둬(selectionName) 번역층이 그대로 두고 화면 글("몸체 2"·"부품 3개")만 옮긴다. 휴대폰 띠는 두 줄까지(말풍선에 전체)
      const nm = this.selectionName(d);
      t.append(h('b', { class: 'mb-value mb-name', title: nm, 'data-i18n-ui': '' }, nm));
      const size = E.selectionSize(d.scene, selectionItemIds(d));
      if (mode === 'multi') t.append(h('span', { class: 'mb-sub' }, E.multiHint(this.bodyPick)));
      // 화면용 삼각형으로 잰 범위라 곡면은 실제보다 조금 작을 수 있어 근삿값(≈)으로 보인다. 정확한 지름은 면 고르기
      // 이름표는 같은 값의 패널 물리 속성 줄과 같은 「외형 크기」(207차 — 「크기」는 그림 저장·정보 탭 파일 크기가 함께 써서 일본어·중국어·독일어가 말풍선·패널 줄과 다른 낱말이었다)
      if (size)
        t.append(
          h('span', { class: 'mb-sub', title: '화면에 그리는 삼각형으로 잰 외형 크기입니다. 구멍·원기둥의 정확한 지름은 면 고르기로 확인하십시오.' }, h('span', {}, '외형 크기'), ` ≈ ${fm.lenNum(size[0])} × ${fm.lenNum(size[1])} × ${fm.lenNum(size[2])}${fm.unit ? ` ${fm.unit}` : ''}`),
        );
    }
    // 글 칸은 알림 영역이라 만든 글(번역 전)이 그대로면 바꾸지 않는다(53차 — 띠를 맞출 때마다 같은 결과를 다시 넣어 두 번 읽었다). 띠 종류가 바뀌면 다시 넣는다
    const was = this.barSrc;
    const src = t.innerHTML;
    if (src !== this.barSrc) {
      this.barSrc = src;
      this.measureText.replaceChildren(...t.childNodes);
    }
    // 475차(WCAG 4.1.3): 넓은 화면·마우스에서 패널을 닫으면 띠 글 칸(숨은 띠 — styles.css)도 패널 아래 띠(숨은 패널)도 읽지 않아 고른 면·부품 결과가 상태 막대에만 보였다 —
    // 상태 막대 알림 칸(say)이 띠 글 칸과 같은 글을 그 칸처럼 만든 글이 바뀔 때만 알린다(상태 막대에 보이는 고른 결과만 — 면 고르기 안내 글은 뺌)
    if (this.barSrc !== was && !this.panelOpen && !this.narrow?.matches && !this.touch && (mode === 'select' || (mode === 'face' && !many && !!(d.face || d.edge)))) this.say([...this.measureText.cloneNode(true).childNodes]);
    // 잠금 안내 칸은 두 점 측정 글의 끝 칸
    if (hover) this.measureText.lastChild!.textContent = hover;
    // 288차(WCAG 4.1.3): 띠가 숨김에서 보이는 차례면 넣은 글을 한 번 그린 뒤 읽게 한다(띠와 함께 트리에 새로 생긴 글은 읽지 않아 측정·면 고르기를 켤 때 첫 안내가 빠졌다)
    if (shown) hearLate(this.measureText.children);
  }

  /**
   * 고른 것의 이름(고른 부품 카드 제목·격리 띠). 59차: 이름·자리 이름은 파일 글이라 FSI…PDI로 가둔다(ftext.ts — 닫지 않은 RLO가 " · 자리 이름"을 뒤집고,
   * 사전 열쇠와 같은 이름을 번역층이 바꿨다). 묶음 이름표는 만들 때 가뒀다
   */
  private selectionName(d: StepDoc): string {
    const node = d.selKey ? productAt(d.products, d.selKey) : null;
    if (node) {
      const n = nodeLabel(node);
      return `${node.name || node.productId ? isolateText(n.name) : n.name}${n.instance ? ` · ${isolateText(n.instance)}` : ''}`;
    }
    const id = d.pick?.id ?? d.body;
    // 537차: 3D에서 누른 표현 PMI는 PMI 탭에서 누른 것 · 받은 보기 링크와 같은 「PMI 이름」(이름 없으면 종류 — pickLabel). 전에는 선 형상 이름(「폭 20」 · 이름 없으면 「PMI」)이라
    // 격리 띠 · 고른 것 카드가 길마다 달랐고 격리한 보기 링크의 받는 쪽 이름과도 달랐다
    if (id && d.vis.pmiIds.has(id)) return this.pickLabel(d, [id]);
    if (id) return bodyTitle(d.products, d.scene, id, isolateText);
    return d.items?.label ?? '';
  }

  /**
   * 상태 막대 오른쪽: 거리·측정 안내 또는 고른 것(이름) — 고른 면·모서리는 조각마다 따로 번역되게 덧붙인다.
   * 묶음(레이어·PMI·간섭 쌍·여러 개)의 이름표는 화면 글("레이어"·"부품 3개")을 품어 "고른 것"과 따로 옮긴다(틀이 이름표를 통째로 잡아 "레이어"가 남았다)
   * 237차(WCAG 3.1.2): 이 칸은 앱 글 칸(211차 data-i18n-ui)이라 틀이 잡은 이름표·PMI 종류도 옮긴다. 「고른 것」 + 「: 」 + 이름표 조각은 사이 쌍점이 사전 밖이라
   * 중국어 화면에서 같은 칸의 「已选：…」·막대 말풍선(통째 글 — 틀 값)과 꼴이 갈렸다(「已选: …」) — 있는 틀 「고른 것: {0}」 하나로 잇는다(한국어 글 그대로)
   * 538차: 3D에서 누른 표현 PMI도 「고른 것: 」 + selectionName(537차 「PMI 이름」 — 이름 없으면 「PMI 종류」)이라 PMI 탭에서 누른 것 · 받은 보기 링크와 같은 글이다
   * (전에는 3D 길만 틀 「고른 PMI: {0}」 — 「고른 PMI: 폭 20」 ↔ 「고른 것: PMI 폭 20」)
   */
  private selectionText(d: StepDoc): (Node | string)[] {
    const fm = this.fmt;
    if (d.measure) return [`거리 ${fm.len(d.measure.distance)}`.trim()];
    if (this.entMeasuring) return ['개체 측정'];
    if (this.measuring) return ['측정: 두 점을 누르십시오'];
    if (d.selKey && productAt(d.products, d.selKey)) return [`고른 것: ${this.selectionName(d)}`];
    if (d.items) return [`고른 것: ${d.items.label}`];
    return d.pick || d.body ? [`고른 것: ${this.selectionName(d)}`] : [];
  }

  /** 고른 면·모서리 조각(종류 이름, 치수) — 측정 중이 아닐 때만 */
  private selectionDetail(d: StepDoc): string[] {
    const fm = this.fmt;
    if (this.entMeasuring) {
      const l = d.ent.result?.lines[0];
      return l ? [l.label, this.ent!.lineValue(l, fm)] : d.ent.picks.map((p) => p.title);
    }
    if (d.measure || this.measuring) return [];
    return d.face || d.edge ? this.ent!.pickDetail(d, fm) : [];
  }

  // ───────────────────────── 자동 확인 ─────────────────────────

  get viewerRef(): Viewer3d | null {
    return this.viewer;
  }

  snapshot(): AppState {
    const d = this.doc;
    let triangles = 0;
    if (d) for (const m of d.scene.meshes) triangles += (m.indices ? m.indices.length : m.positions.length / 3) / 3;
    return {
      docName: d?.name ?? null,
      loading: !!this.loading,
      loaded: !!d && !this.loading,
      error: this.lastError,
      progress: this.loading?.fraction ?? (d ? 1 : 0),
      stage: this.loading?.stage ?? '',
      theme: this.theme,
      panelOpen: this.panel.open,
      panelTab: d?.panelTab ?? null,
      renderMode: this.renderMode,
      projection: this.projection,
      grid: this.gridOn,
      measuring: this.measuring,
      measureKind: this.measureKind,
      entity: this.entMeasuring && d ? { picks: d.ent.picks.map((p) => p.title), lines: (d.ent.result?.lines ?? []).map((l) => ({ label: l.label, unit: l.unit, value: l.value })) } : null,
      aiming: !!this.aim?.aiming,
      triangles: Math.round(triangles),
      meshes: d?.scene.meshes.length ?? 0,
      products: d ? d.products.map((p) => p.name) : [],
      warnings: d?.scene.warnings?.length ?? 0,
      selKey: d?.selKey ?? null,
      picked: d?.pick?.id ?? null,
      body: d?.body ?? null,
      faceMode: this.faceMode,
      pickUnit: this.pickUnit,
      multiPick: this.multiPick,
      selection: d ? selectionItemIds(d) : [],
      face: d?.face ? { kind: d.face.kind, ...entityId(d.face), area: d.face.area, boundarySegments: d.face.boundary.length / 6 } : null,
      edge: d?.edge ? { kind: d.edge.kind, ...entityId(d.edge), length: d.edge.length, radius: d.edge.radius ?? null, segments: d.edge.segCount } : null,
      lines: d?.scene.lines.length ?? 0,
      layers: d?.layers.length ?? 0,
      pmi: d?.pmi.presentations.length ?? 0,
      containers: d?.source?.containers ?? [],
      section: (() => {
        const st = this.viewer?.section;
        return st ? { axis: st.axis, t: st.t, position: st.position, flip: st.flip } : null;
      })(),
      measureLock: this.viewer?.measureMode ? this.ent!.viewerLockName(this.viewer, this.tangents) : null,
      props: d ? { state: d.props.state, done: d.props.done, total: d.props.total, ms: d.props.ms } : null,
    };
  }

  /**
   * 위챗 안 브라우저 알림 띠(opencad-site-kit/wechat — 유입 ⑤): 위챗(MicroMessenger) 안에서만 그 모듈을 나눠 받아(첫 화면 JS 밖) 시작 화면 맨 위에
   * 「저장·내보내기는 ··· → 브라우저에서 열기 뒤에」 띠와 안내 쪽 링크를 넣는다. 다른 웹페이지에 넣은 화면(iframe)에서는 띄우지 않는다.
   * 화면 언어를 바꾸면 그 언어 띠로 갈아 끼운다 — 띠 글은 site-kit 글(앱 사전 밖)이라 앱 번역층이 건너뛰게(data-i18n-skip). 닫으면 그 탭에서는 다시 만들지 않고(site-kit이 탭 저장소에 적음),
   * 모듈을 받지 못하면 조용히 둔다(보태는 안내일 뿐 — 하던 일과 상관없음)
   */
  private async showWeChat(): Promise<void> {
    if (isFramed() || !/MicroMessenger/i.test(navigator.userAgent)) return;
    const turn = ++this.wechatSeq;
    const m = await import('opencad-site-kit/wechat').catch(() => null);
    if (!m || turn !== this.wechatSeq) return;
    const lang = screenLanguage();
    const bar = m.weChatNotice({ lang: (['en', 'ja', 'zh-CN', 'de'].includes(lang) ? lang : 'ko') as WeChatLanguage });
    this.wechatBar?.remove();
    this.wechatBar = bar;
    if (!bar) return;
    bar.setAttribute('data-i18n-skip', '');
    this.startEl.querySelector('.start-card')?.prepend(bar);
  }

  /** 시작 주소 인자(?open=·?sample) 처리 */
  async start(): Promise<void> {
    void this.refreshRecent();
    void this.showWeChat();
    // 홈 화면 앱: 오프라인 서비스 워커와 새 판 알림, 데스크톱 "연결 프로그램"으로 연 파일
    // (공용 도구 — 배포 빌드에서만 등록하고, 앱으로 돌아오면 새 판을 확인한다. 언어 페이지는 <base href="../">라 document.baseURI가 앱 뿌리)
    // 303차: 넣은 화면(iframe)이면 먼저 거른다(canUseServiceWorker도 false — 같은 판정) — 공용 도구가 넣은 화면 판정보다 navigator.serviceWorker를 먼저 읽어, 출처 없는 틀
    // (sandbox — allow-same-origin 없음)에서 Chrome이 SecurityError를 던져 start가 여기서 끝났다(부모 파일 받기·보기 링크·주소 인자가 모두 빠지고 부모는 준비 글을 기다리다 시간 끝)
    if (!import.meta.env.DEV && !isFramed() && canUseServiceWorker(location, navigator)) {
      const sw = navigator.serviceWorker as unknown as SwContainer;
      let off: (() => void) | undefined;
      // 301차: 판이 또 바뀌면(A→B→C — 기다리던 B는 버려짐) 앞 알림(버려진 워커에 보냄 — 눌러도 아무 일 없음)을 떼고 하나만. 알린 뒤 다른 탭이 새 판을 골라
      // 이 탭도 넘겨받았으면(맡은 워커가 바뀜 — 기다리는 워커가 없어 apply가 아무 일도 못 함, site-kit 몫) 바로 다시 읽는다
      void registerServiceWorker(sw, new URL('sw.js', document.baseURI), (apply, was = sw.controller) => {
        off?.();
        off = this.toast('새 버전이 있습니다.', 'info', 60_000, { label: '새로 고침', run: () => (sw.controller === was ? apply() : page.reload()) });
      }, undefined, { onVisible: whenVisible });
    }
    // 309차: 여럿(한 번에 「연결 프로그램」)이면 끌어 놓기와 같은 firstFile — 전에는 첫 파일만 말없이(STEP이 아니면 그 파일을 열다 실패)
    consumeLaunchFiles((files) => void this.openFiles(files));
    // 다른 웹페이지에 넣었을 때(iframe) 부모 페이지가 넘긴 파일(공용 도구 embed/app): 열기를 마치면 풀리는 Promise를 돌려주고, 최근 문서에는 남기지 않는다.
    // 확장자 거르개(accept — 준비 글 accept·STEP이 아닌 파일은 부모에게 unsupported)는 넣는 쪽 페이지와의 약속이라 그대로(NC·SKP·DWG와 같음 — 그때 틀 화면은 조용하다, README 남은 일).
    // 303차 (나): 크기 상한(공용 도구 기본 1 GiB — 말없이 too-large)은 푼다(2026-11-02 크기로 거절하지 않음). 여럿이면 끌어 놓기와 같은 길(firstFile — 이름으로 열 만한 첫 파일·
    // 「한 번에 파일 하나만」 — 전에는 첫 것만 말없이).
    // (마): 부모 페이지에 초점이 있으면(이 틀은 아님) 틀 안에 남은 지난 초점(시작 화면 「파일 열기」·패널 칸·진행 상자 「취소」)을 풀어 둔다 — 틀이 초점을 잃어도
    // activeElement는 남아, 열기·다시 그리기가 그 자리로 초점을 돌려주며(53·189차) 부모 페이지의 입력·굴림·단축키를 빼앗았다. 틀에 초점이 있으면 그대로
    acceptEmbeddedFiles(
      (files) => {
        if (!document.hasFocus()) (document.activeElement as HTMLElement | null)?.blur();
        return this.openFiles(files, false);
      },
      { accept: EMBED_ACCEPT, maxBytes: Infinity },
    );
    // 보기 링크(#view=…): 다음에 여는 문서에 적용, 문서가 열린 뒤 바뀌면 바로.
    // 302차: view가 있는데 읽을 칸이 하나도 없으면(잘림·고친 링크 — 깨진 퍼센트·NaN·꼴이 아닌 몸) 한 줄 경고 — 전에는 조용히 지나가(258차) 받은 사람이 링크가 깨진 줄 몰랐다.
    // 칸 하나라도 읽히면 그 칸만 걸고(나머지는 viewlink.ts가 버림), view가 없는 해시는 그대로 조용히
    const hashView = (): ViewLink | null => {
      const h = location.hash;
      // 500차(NN/g 오류 메시지 「Concisely and precisely describe the issue」): 남은 칸만 걸 때 버린 칸이 있으면 같은 자리 경고 — 전에는 말없이 빼고 「적용했습니다」만
      const dropped: string[] = [];
      const link = decodeViewLink(h, dropped);
      if (link ? dropped.length : /(?:^#|&)view=/.test(h)) this.toast(link ? '주소의 보기 링크 일부를 읽지 못했습니다(잘렸거나 바뀐 링크) — 읽은 칸만 적용합니다.' : '주소의 보기 링크를 읽지 못했습니다(잘렸거나 바뀐 링크).', 'warn');
      return link;
    };
    this.pendingView = hashView();
    window.addEventListener('hashchange', () => {
      const link = hashView();
      if (!link) return;
      // 462차: 열린 문서면 처음 여는 길과 같은 안내까지(전에는 돌려준 값을 보지 않아 고른 것이 없거나 일부만 있어도 알림이 없었다)
      if (this.doc && !this.loading) this.applyAddressView(link);
      else this.pendingView = link;
    });
    // 274차(뒤로·앞으로 가기): 브라우저가 멈춰 둔 그대로 되살린 쪽(bfcache — persisted)은 떠난 사이 다른 탭이 바꾼 최근 문서를 모르고, 시각 글은 그린 날 기준(같은 날이면
    // 시각만)이라 날이 바뀐 뒤 돌아오면 어제 시각을 오늘처럼 보였다 — 되살릴 때 다시 읽는다(첫 읽기는 그대로)
    window.addEventListener('pageshow', (e) => {
      if (e.persisted) void this.refreshRecent();
    });
    // 283차: 숨었던 탭이 다시 보일 때도(다른 탭·앱에 갔다 옴·휴대폰 화면 켬 — 그사이 날이 바뀌었거나 다른 탭이 남긴·지운 문서) 같은 까닭으로 다시 읽는다.
    // 목록 줄에 초점이 있었으면 같은 자리 줄로(142차 recentFocus — 다시 그리면 누른 줄이 빠진다), 목록 밖이면 그대로.
    // 292차: 숨을 때(다른 탭으로·탭 닫기 — 창 blur가 오지 않을 수 있다)는 누르고 있던 키의 되풀이가 미룬 쓰기(패널 크기·분해 손질)를 한 번(letGo — 291차 keyup·blur와 같은 길)
    document.addEventListener('visibilitychange', () => {
      const a = document.activeElement as HTMLElement;
      if (!document.hidden) void this.refreshRecent().then(this.recentList.contains(a) ? recentFocus(a, this.recentList, this.startOpen) : undefined);
      else {
        this.letGo();
        // 373차: 누른 채 숨으면 그 손가락의 pointercancel·pointerup이 오지 않는다 — 누름 장부(정밀 조준·길게 누르기 aim.ts·나무 줄 길게 누르기)를 비운다
        this.aim?.release();
        this.ent?.releaseHold();
        // 375차(DWG 485차 꼴): 끄던 손잡이(패널 크기·단면)와 마우스로 끄던 분해 부품도 — 돌아와 단추 없이 지나기만 해도 끌기가 이어졌다(분해는 Esc처럼 앞 자리로)
        this.resizer.release();
        this.sectionBar?.release();
        this.tweakTool?.cancel();
      }
    });
    // 302차: 상대 ?open= 주소는 문서 기준 주소(document.baseURI — 언어 쪽은 <base href="../">로 앱 뿌리, sw.js 등록과 같은 꼴)로 푼다. 전에는 페이지 주소 기준이라
    // 언어를 바꾼 뒤(i18n.ts — ?open=을 그대로 둔 채 /en/로) 새로 고치거나 그 주소를 보내면 ?open=models/a.stp가 /en/models/a.stp로 풀려 받지 못했다
    const q = parseStartQuery(location.search, document.baseURI);
    if (q.openError) this.showError([q.openError]);
    // 공유 받기(?recent=·?share-error=)는 한 번만: 주소에서 지운다(다시 읽어도 또 열지 않게). 302차: 빈 값도(이름이 있으면 — 알리고 지운다)
    if (q.recent !== null || q.shareError !== null) history.replaceState(history.state, '', withoutOnceParams(location.href));
    // 530차: 이 판 서비스 워커는 크기로 거절하지 않는다(too-big은 새 판으로 바뀌기 전 옛 워커가 보낸 것 — 그 글 그대로)
    if (q.shareError !== null) this.toast(q.shareError === 'too-big' ? '공유한 파일이 60MB보다 커서 받지 못했습니다 — 파일 열기로 여십시오.' : '공유한 파일을 받지 못했습니다 — 파일 열기로 여십시오.', 'warn', 8000);
    if (q.recent !== null) await (q.recents ? this.openShared(q.recents) : this.openRecentId(q.recent, q.files));
    // 다른 사이트 파일(opencad-site-kit/open-url — 포럼·메신저의 「이 파일 보기」 링크)은 받기 전에 확인 창. 취소하면 시작 화면 그대로, ?open은 한 번 쓰는 인자처럼 지운다
    // (새로 고쳐도 같은 창이 다시 뜨지 않게). 열면 ?open은 남긴다(같은 사이트처럼 새로 고침·북마크가 다시 연다 — 다시 묻는다)
    else if (q.open && q.openSite && !(await this.confirmSite(q.openSite, q.open))) history.replaceState(history.state, '', withoutOnceParams(location.href, ['open']));
    else if (q.open) await this.openUrl(q.openPage ?? q.open);
    else if (q.sample) await this.openSample();
    else {
      // 첫 화면이 그려진 뒤 해석 워커를 미리 띄운다. 3D 뷰어 코어는 첫 화면 JS를 줄이려고 여기서 받지 않고
      // 열기 상자·끌어 오기(prepareViewer)·문서 열기(load)를 시작할 때 받는다
      const warm = () => this.client.warm();
      const idle = (window as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
      if (idle) idle(warm, { timeout: 2000 });
      else setTimeout(warm, 500);
    }
  }
}

/** 최근 문서 줄의 「크기 · 때」 글(374차: 그릴 때와 0시에 다시 쓸 때 같은 꼴) */
function recentMeta(r: RecentEntry, now: number, locale: string): string {
  return `${formatBytes(r.size)} · ${recentTimeLabel(r.time, now, locale)}`;
}

/**
 * 다른 사이트에서 파일을 받지 못함(?open=·주소로 열기 — CORS 막힘과 연결 끊김을 브라우저가 가르지 않는다, TypeError): 그 사이트 이름 글.
 * load가 오류 알림에 「원래 주소 열기」(page — 받은 링크의 파일 주소, 새 창)를 단다. 까닭은 cause
 */
class SiteFetchFailed extends Error {
  constructor(
    host: string,
    readonly page: string,
    cause: unknown,
  ) {
    super(`${isolateText(host)}에서 파일을 받지 못했습니다. 그 사이트가 다른 사이트의 파일 읽기를 막았거나 인터넷 연결이 끊겼습니다. 파일을 내려받아 직접 여십시오.`, { cause });
  }
}

/** 덮개 글이 그려질 틈을 준다 */
function nextPaint(): Promise<void> {
  return new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
}

/** 측정 기록의 개체 측정 한 줄 */
type EntityRecord = Extract<MeasureRecord, { type: 'entity' }>;

/** 측정 기록에 한 줄(이 문서 동안 — 349차: 500줄 넘으면 앞 줄을 버리던 한도를 거둠, 사용자 정책 「자르지 않음」 — 한 줄 수백 바이트) */
function logMeasure(d: StepDoc, r: MeasureRecord): void {
  d.measureLog.push(r);
}

/**
 * 파일·클립보드로 나가는 글(DOM 밖이라 번역층이 못 바꾼다)을 지금 화면 언어로. 276차: 번역층이 고른 언어(screenLanguage) — 브라우저 쪽 번역이 `<html lang>`을
 * 사전 없는 언어로 바꾸면 캔버스 측정 글·CSV 머리가 한국어 원문이 되었다(캔버스 글은 번역기도 못 옮긴다)
 */
function translateUi(ko: string): string {
  return translateCatalog(ko, screenLanguage());
}

/**
 * 그림 저장 실패 알림. 까닭(코어 Error 글 — 「3D 보기 문맥이 없어 그림을 만들 수 없습니다」 등)은 틀 「그림을 저장하지 못했습니다: {0}」의 자리 값이다.
 * 115차는 번역층이 틀 값을 그대로 두어 끼우기 전에 화면 언어로 옮겼다. 230차(WCAG 3.1.2): 오류 알림은 앱 글 칸(212차)이라 번역층이 틀 값도 옮기므로 원문 그대로 끼운다
 * (미리 옮긴 까닭은 알림이 떠 있는 동안 언어를 바꾸면 앞 언어로 남았다). 267차: 메모리 꼴 까닭(큰 그림 버퍼·임시 주소)은 알기 쉬운 메모리 글(failReason — 전에는 영어 그대로)
 */
function imageSaveFailed(e: unknown): string {
  return `그림을 저장하지 못했습니다: ${failReason(e)}`;
}

/** 257차: 파일 내보내기 실패 알림(STL·OBJ·복사 뒤 파일 — 분해 손질 도구도 같은 틀). 까닭은 틀 「파일로 내보내지 못했습니다: {0}」의 자리 값(그림 실패 틀과 같은 꼴). 267차: 메모리 꼴은 failReason */
function exportFailed(e: unknown): string {
  return `파일로 내보내지 못했습니다: ${failReason(e)}`;
}

/**
 * 309차: 홈 화면에 더한 앱·설치 앱 창(Android·데스크톱 display-mode standalone, iOS navigator.standalone)인지 — 그 창에는 주소창·뒤로·새로 고침이 없다.
 * 부를 때마다 지금 값(보기 링크 대체 길·앱 설정 메뉴를 열 때)이라 목록·change 듣기를 두지 않는다
 */
function standaloneWindow(): boolean {
  return (typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches) || (navigator as { standalone?: boolean }).standalone === true;
}
