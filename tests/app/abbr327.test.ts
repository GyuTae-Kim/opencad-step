// @vitest-environment jsdom
/**
 * 327차(WCAG 3.1.4 약어 + 3.1.3 낯선 낱말 — 둘 다 AAA라 판단 거리, NC 316·SKP 330차와 같은 주제): 인지 장애·CAD를 처음 쓰는 사람·외국어 사용자는
 * 「PMI」·「B-rep」·「AP242」 같은 약어를 모르면 화면을 읽지 못한다. 풀이가 화면 어디에도 없던 약어만 작게 고쳤다(.runtime 표 A1~A13·T1~T14).
 * - 소스 글: 사전 열쇠(한국어 원문)와 사전 밖 UI 글(파일 머리 이름 칸·재료 이름·스키마 판)의 약어 꼴 낱말이 모두 표(ABBR)에 판정과 함께 있다 —
 *   새 약어가 UI 원문에 들면 풀이 자리를 판정해 표에. 고친 약어의 풀이 원문(S1·S2)은 그 자리 소스에, 지킨 용어의 풀이 원문(TERMS)도 소스에.
 * - 실제 앱 상태(첫 화면·모형 연 화면·PMI 탭(의미 표)·정보 탭): 고친 약어(PMI·B-rep·AP2xx)가 그 상태에서 처음 보이는 자리마다 풀이 글이
 *   제 칸·조상의 title·aria-description 또는 <abbr title>로 닿는다. 상태 줄 스키마 칸 「AP214」·정보 탭 「형식 STEP AP…」 값은 판단 거리(풀이는 시작 화면 — JUDGED).
 * - (라) 다섯 언어: 새 원문 둘의 번역이 사전 넷에 한글 없이, 약어를 남기고 펼친 꼴(FULL)을 품는다.
 * 327차에 고친 것: PMI 탭 단추 title(= 접근 설명)·정보 탭 PMI 줄 이름 <abbr title> = S1, 시작 화면 「지원 형식」 줄 title = S2(AP·B-rep·PMI).
 * 셈 밖: 단위·키 이름·GD&T 기호 글자·축 이름·고유 이름(표 'out'), 코어 안(성능 줄·뷰 큐브), site-kit 안, 사용자 문서 글(.ftext·translate=no — 부품·PMI 이름).
 * ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 마감 안 DOM 조용함뿐. 18·19번: 파일 끝에 전역·가짜를 되돌리고
 * 앱 시계는 setupFiles(tests/file-end-timers.ts)가 비운다. 12·17번: src/app 셋(app·panel·infoview)과 사전 넷을 소스 글로 읽는다.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { StepApp } from '../../src/app/app';
import { parseStepFile } from '../../src/app/job';
import { packSceneNormals } from '../../src/app/normals';
import type { PanelTab } from '../../src/app/doc';
import type { ParseOptions } from '../../src/app/protocol';
import { fake2d, fakeGL } from './fakeview';
import { fastApp } from './idle';

const ROOT = join(__dirname, '../..');
const LANGS = ['en', 'ja', 'zh-CN', 'de'] as const;
const read = (f: string): string => readFileSync(join(ROOT, f), 'utf8');

/** 새 원문 둘(327차) */
const S1 = 'PMI(제품 제조 정보): 모형에 담은 치수·공차·데이텀·주석';
const S2 = 'AP203·AP214·AP242: STEP 응용 프로토콜 · B-rep: 경계 표현(면과 모서리로 나타낸 정확한 형상) · PMI: 제품 제조 정보(치수·공차·주석)';

/** 고친 약어: 이름 → [보이는 글에서 찾는 꼴, 풀이 글(한국어 — 다른 언어는 FULL)] */
const FIXED: Record<string, [RegExp, string]> = {
  PMI: [/(?<![A-Za-z])PMI(?![A-Za-z])/, '제품 제조 정보'],
  'B-rep': [/B-rep/, '경계 표현'],
  AP: [/(?<![A-Za-z])AP2\d\d(?!\d)/, '응용 프로토콜'],
};
/** (라) 펼친 꼴(언어마다) */
const FULL: Record<(typeof LANGS)[number], Record<keyof typeof FIXED, RegExp>> = {
  en: { PMI: /product and manufacturing information/i, 'B-rep': /boundary representation/i, AP: /application protocols?/i },
  ja: { PMI: /製品製造情報/, 'B-rep': /境界表現/, AP: /アプリケーションプロトコル/ },
  'zh-CN': { PMI: /产品制造信息/, 'B-rep': /边界表示/, AP: /应用协议/ },
  de: { PMI: /Produkt- und Fertigungsinformationen/, 'B-rep': /Begrenzungsfl/, AP: /Anwendungsprotokoll/ },
};

type Verdict = 'fix' | 'ok' | 'judge' | 'out';
/** 약어 표: 낱말 → [판정, 풀이 자리·까닭]. fix = 풀이가 화면 어디에도 없어 327차에 고침, ok = 풀이가 둘레 글·말풍선에 있음, judge = 판단 거리(둠), out = 셈 밖 */
const ABBR: Record<string, [Verdict, string]> = {
  PMI: ['fix', 'S1 — PMI 탭 단추 title·정보 탭 줄 <abbr>, S2 — 시작 화면'],
  'B-rep': ['fix', 'S2 — 시작 화면 · 속성 탭은 title 「곡면과 모서리 곡선을 적분해 …」'],
  AP203: ['fix', 'S2 — 시작 화면 · 정보 탭 형식 줄은 판단 거리'],
  AP214: ['fix', 'S2 — 시작 화면 · 정보 탭 형식 줄은 판단 거리'],
  AP242: ['fix', 'S2 — 시작 화면 · 정보 탭 형식 줄은 판단 거리'],
  AP209: ['judge', '정보 탭 형식 줄(스키마 판) — 갈래 풀이 「STEP 응용 프로토콜」은 시작 화면'],
  AP238: ['judge', '정보 탭 형식 줄(스키마 판) — 갈래 풀이 「STEP 응용 프로토콜」은 시작 화면'],
  STEP: ['ok', '형식·앱 이름 — 시작 화면 리드 「STEP(ISO 10303-21) 파일」'],
  STP: ['ok', '확장자 이름 — 「STEP·STP」로 함께'],
  // 파일 주소로 열기(openurl): 다른 사이트 확인 창 본문 「인터넷 주소(IP)」 — 풀이가 바로 앞
  // 630차: 기어의 모듈을 고르는 칸 — 「지름 피치(DP) 12」
  DP: ['ok', '기어의 모듈과 압력각의 짝 「지름 피치(DP) 12」 — 풀이가 바로 앞'],
  IP: ['ok', '다른 사이트 확인 창 「이 기기의 인터넷 주소(IP)」 — 풀이가 곁'],
  // 공유용 HTML로 저장(sharehtml): 파일 형식 이름 — 메뉴 항목 말풍선이 무엇을 만드는지(브라우저에서 바로 보는 파일 하나) 풀이
  HTML: ['ok', '내보내기 메뉴 「공유용 HTML로 저장」 — 말풍선 「…브라우저에서 바로 보는 HTML 파일 하나로…」가 풀이'],
  'STEP-XML': ['judge', '형식 이름 — 오류 글 안 「ISO 10303-28, .stpx」 곁'],
  XML: ['judge', '형식 이름 — 오류 글'],
  PNG: ['judge', '형식 이름 — 「그림」·「저장」 곁'],
  STL: ['judge', '형식 이름 — 내보내기 메뉴'],
  OBJ: ['judge', '형식 이름 — 내보내기 메뉴'],
  // 556차: 새 내보내기 형식 — 무엇을 담는지가 메뉴 말풍선과 변환 쪽 선택지에 있다
  GLB: ['ok', '메뉴 말풍선 「부품의 색·투명도와 조립 구조·이름까지 한 파일에 …」 · 변환 쪽 선택지 바로 밑 같은 풀이'],
  glTF: ['judge', '형식 규격 이름 — GLB 풀이 안(판 번호와 함께)'],
  CSV: ['judge', '형식 이름 — 「복사」 곁'],
  ZIP: ['judge', '형식 이름 — 「압축」 곁'],
  JSON: ['judge', '형식 이름 — 「파일」 곁'],
  IFC: ['judge', '형식 이름 — 「건축 BIM」 곁'],
  DWG: ['judge', '다른 OpenCAD 앱 형식 이름'],
  DXF: ['judge', '다른 OpenCAD 앱 형식 이름'],
  SKP: ['judge', '다른 OpenCAD 앱 형식 이름'],
  NC: ['judge', '다른 OpenCAD 앱 형식 이름'],
  AES: ['judge', '오류 괄호 안 세부 — 「암호」 곁'],
  CRC: ['judge', '오류 괄호 안 세부 — 「손상되었습니다」 뒤'],
  HTTP: ['judge', '오류 괄호 안 세부 — 「받지 못했습니다」 뒤'],
  GPU: ['judge', '오류 글 — 「그림 저장용 … 버퍼」'],
  WebGL2: ['judge', '기술 이름 — 「3D 보기를 열 수 없습니다」 맥락'],
  JavaScript: ['judge', '기술 이름 — 요구 사항 글'],
  DecompressionStream: ['judge', '기술 이름 — 오류 글'],
  createImageBitmap: ['judge', '기술 이름 — 오류 글'],
  CAD: ['judge', '널리 쓰는 약어'],
  BIM: ['judge', '널리 쓰는 약어 — 「건축」 곁'],
  I1: ['ok', '보이는 이름 「주 관성 모멘트」, title 풀이'],
  I2: ['ok', '보이는 이름 「주 관성 모멘트」, title 풀이'],
  I3: ['ok', '보이는 이름 「주 관성 모멘트」, title 풀이'],
  PA: ['ok', '한국어 재료 이름 「나일론」 곁'],
  PMMA: ['ok', '한국어 재료 이름 「아크릴」 곁'],
  ABS: ['judge', '재료 업계 이름이 곧 약어'],
  PLA: ['judge', '재료 업계 이름이 곧 약어'],
  FILE_NAME: ['judge', 'STEP 머리 개체 이름 — 머리글 「파일 머리」 맥락(3.1.3)'],
  FILE_DESCRIPTION: ['judge', 'STEP 머리 개체 이름 — 머리글 「파일 머리」 맥락(3.1.3)'],
  FILE_SCHEMA: ['judge', 'STEP 머리 개체 이름 — 머리글 「파일 머리」 맥락(3.1.3)'],
  PRESENTATION_LAYER_ASSIGNMENT: ['ok', '레이어 탭 풀이 문장 안 개체 이름'],
  INVISIBILITY: ['ok', '숨김 칩 말풍선 「파일이 숨긴 레이어(INVISIBILITY)」'],
  ANNOTATION_TEXT: ['ok', '경고 문장 안 개체 이름 — 「PMI 글자(…)」'],
  LINE: ['ok', '경고 문장 안 개체 이름 — 「끝이 없는 곡선(LINE 등)」'],
  ISO: ['out', '표준 기관 이름(ISO 10303-21)'],
  'ISO-10303-21': ['out', '파일 머리 글'],
  'END-ISO-10303-21': ['out', '파일 끝 글'],
  F7: ['out', '키 이름'],
  MB: ['out', '단위'],
  XY: ['out', '축 평면 이름'],
  YZ: ['out', '축 평면 이름'],
  ZX: ['out', '축 평면 이름'],
  OpenCAD: ['out', '고유 이름'],
  GitHub: ['out', '고유 이름'],
  SketchUp: ['out', '고유 이름'],
  MIT: ['out', '라이선스 이름'],
  // 560차: 3D 구멍 번호 안내의 보기
  A1: ['out', '번호의 보기(「A1, A2처럼 붙입니다」 — 줄인 말이 아님)'],
  A2: ['out', '번호의 보기(위와 같음)'],
  // 565차: 투영도 PDF — 형식 이름과 용지 크기 이름
  PDF: ['judge', '형식 이름 — 내보내기 메뉴 「투영도 PDF로 저장…」(DXF와 같은 꼴)'],
  A4: ['out', '용지 크기 이름(ISO 216 — 프린터 · 문구에 적힌 그대로)'],
  A3: ['out', '용지 크기 이름(위와 같음)'],
  CPU: ['out', '코어 성능 줄(코어 안)'],
  // STEP STL 변환 쪽 안내(step-stl-converter/index.html)·ZIP 실패 알림
  MTL: ['ok', '「색·재질 파일(MTL)」 — 풀이가 바로 앞(STEP STL 변환 쪽 안내)'],
  PrusaSlicer: ['out', '고유 이름(슬라이서 제품 — STEP STL 변환 쪽 안내)'],
  GB: ['out', '단위(ZIP 4GB 한도 알림)'],
  // 규격 부품 CAD 쪽(standard-parts/index.html 정적 안내·치수 표 출처·사이트 정보)
  KS: ['out', '표준 기관 이름(KS B 1003·KS B 1311 — ISO와 같은 꼴)'],
  DIN: ['out', '표준 기관 이름(DIN 6885-1)'],
  M3: ['out', '나사 호칭(미터 보통 나사 — 규격 기호, 치수 표 첫 칸과 같은 꼴)'],
  M10: ['out', '나사 호칭(위와 같음 — 「M10 볼트」)'],
  M24: ['out', '나사 호칭(위와 같음 — 「M3~M24」)'],
  R12: ['judge', 'DXF 판 이름 — 「DXF 도면은 R12 형식」 곁(AP209·AP238 형식 줄과 같은 판단 거리)'],
  OUTLINE: ['ok', 'DXF 레이어 이름 — 풀이가 바로 앞(「외형선 OUTLINE」)'],
  // 606차: 원판에 앉힌 DXF의 도면층 둘
  LABELS: ['ok', 'DXF 레이어 이름 — 풀이가 바로 앞(「부품 번호는 LABELS」)'],
  SHEET: ['ok', 'DXF 레이어 이름 — 풀이가 바로 앞(「원판의 테두리는 SHEET」)'],
  // 607차: 접는 차례의 번호를 적은 전개도 DXF의 도면층
  BEND_ORDER: ['ok', 'DXF 레이어 이름 — 풀이가 바로 앞(「차례의 번호는 BEND_ORDER」)'],
  // 608차: 드릴 프로그램 — 기계의 글에 그대로 나오는 낱말. 풀이가 같은 줄에 있다
  X0: ['ok', '프로그램의 원점 — 풀이가 바로 앞(「원점(X0 Y0)」)'],
  Y0: ['ok', '위와 같음'],
  M8: ['ok', '프로그램의 낱말 — 풀이가 바로 앞(「절삭유 켜기(M8)」)'],
  M29: ['ok', '프로그램의 낱말 — 풀이가 바로 뒤(「리지드 탭」)'],
  G20: ['ok', '프로그램의 낱말 — 풀이가 바로 앞(「인치(G20)」)'],
  G21: ['ok', '프로그램의 낱말 — 풀이가 바로 앞(「mm(G21)」)'],
  G98: ['ok', '프로그램의 낱말 — 풀이가 바로 앞(「안전 높이로 돌아갑니다(G98)」)'],
  HIDDEN: ['ok', 'DXF 레이어 이름 — 풀이가 바로 앞(「숨은선 HIDDEN」)'],
  // 562차: 투영도 DXF 메뉴 설명 — HIDDEN도 같은 글의 「숨은 선」
  VISIBLE: ['ok', 'DXF 도면층 이름 — 풀이가 같은 글 앞(「보이는 선과 숨은 선」)'],
  TANGENT: ['ok', 'DXF 도면층 이름 — 풀이가 바로 뒤(「매끈하게 이어진 모서리」)'],
  CENTER: ['ok', 'DXF 레이어 이름 — 풀이가 바로 앞(「중심선 CENTER」)'],
  // 563차: 투영도 DXF 하위 메뉴의 설명 — CENTER도 같은 글의 「볼트 구멍의 피치원은 도면층 CENTER에」
  DIMENSIONS: ['ok', 'DXF 도면층 이름 — 풀이가 바로 앞(「전체 치수는 도면층 DIMENSIONS에」)'],
  HATCH: ['ok', 'DXF 도면층 이름 — 풀이가 바로 앞(「빗금은 도면층 HATCH에」)'],
  CUTTING_PLANE: ['ok', 'DXF 도면층 이름 — 풀이가 바로 앞(「자르는 선은 CUTTING_PLANE에」)'],
  HOLE_TABLE: ['ok', 'DXF 도면층 이름 — 풀이가 바로 앞(「구멍 표」 항목의 「도면층은 HOLE_TABLE이고」)'],
  EXPLODE_LINES: ['ok', 'DXF 도면층 이름 — 풀이가 바로 앞(「분해한 자리로」 항목의 「제자리까지 가는 일점쇄선으로 잇습니다(도면층 EXPLODE_LINES)」)'],
  // 588차: 판금 전개도 DXF의 도면층
  HOLES: ['ok', 'DXF 도면층 이름 — 풀이가 바로 앞(「구멍은 HOLES」)'],
  // 602차: 벤딩 표 — 세 좌표축의 이름, 가운데 선 DXF의 도면층
  XYZ: ['ok', '좌표 — 풀이가 바로 앞(「꺾인 점의 XYZ」, 표의 머리가 X · Y · Z)'],
  CENTERLINE: ['ok', 'DXF 도면층 이름 — 풀이가 바로 앞(「가운데 선은 CENTERLINE」)'],
  BEND_POINTS: ['ok', 'DXF 도면층 이름 — 풀이가 바로 앞(「꺾인 점을 이은 선은 BEND_POINTS」)'],
  BEND_UP: ['ok', 'DXF 도면층 이름 — 풀이가 앞뒤(「굽힘선은 BEND_UP(위로)」)'],
  BEND_DOWN: ['ok', 'DXF 도면층 이름 — 풀이가 바로 뒤(「BEND_DOWN(아래로)」)'],
  PARTS_LIST: ['ok', 'DXF 도면층 이름 — 풀이가 바로 앞(「부품 번호·부품표」 항목의 「도면층은 PARTS_LIST입니다」)'],
  SECTION: ['ok', 'DXF 도면층 이름 — 풀이가 바로 앞(「자른 윤곽은 도면층 SECTION에」)'],
  THIN: ['ok', 'DXF 레이어 이름 — 풀이가 바로 앞(「가는 실선 THIN」)'],
  DIM: ['ok', 'DXF 레이어 이름 — 풀이가 바로 앞(「치수 DIM」)'],
  AutoCAD: ['out', '고유 이름(캐드 제품)'],
  LibreCAD: ['out', '고유 이름(캐드 제품)'],
  DraftSight: ['out', '고유 이름(캐드 제품)'],
  SolidWorks: ['out', '고유 이름(캐드 제품)'],
  CATIA: ['out', '고유 이름(캐드 제품)'],
  FreeCAD: ['out', '고유 이름(캐드 제품)'],
  SKF: ['out', '고유 이름(베어링 제조사 — 치수 출처)'],
  NSK: ['out', '고유 이름(베어링 제조사 — 치수 출처)'],
  H7: ['out', '도면의 끼움 기호(ISO 286) — 적을 꼴의 보기로 든 것, 624차'],
  'McMaster-Carr': ['out', '고유 이름(부품 판매사 — 소켓 치수의 출처, 613차)'],
  JTEKT: ['out', '고유 이름(베어링 제조사 — 치수 출처, 「JTEKT(Koyo)」)'],
};
/** 사전 밖 UI 글(한글 없음 — 번역하지 않는 이름 칸·재료·스키마 판): 낱말 → 소스 파일 */
const UI_LITERALS: [string, string][] = [
  ['FILE_NAME', 'src/app/infoview.ts'],
  ['FILE_DESCRIPTION', 'src/app/infoview.ts'],
  ['FILE_SCHEMA', 'src/app/infoview.ts'],
  ['ABS', 'src/app/physics.ts'],
  ['PLA', 'src/app/physics.ts'],
  ['AP209', 'src/app/doc.ts'],
  ['AP238', 'src/app/doc.ts'],
];
/** (나) 풀이가 있는 용어: 용어 → [풀이 원문 조각, 소스 파일] */
const TERMS: [string, string, string][] = [
  ['간섭', '보이는 부품끼리 서로 뚫고 지나가거나 한 부품이 다른 부품 안에 든 곳을 찾습니다(맞닿음은 간섭이 아님)', 'src/app/panel.ts'],
  ['단면', '단면 보기: 축(X·Y·Z)에 수직인 평면으로 잘라 봅니다', 'src/app/toolbar.ts'],
  ['바디', '바디(한 부품 안의 입체 하나)', 'src/app/toolbar.ts'],
  ['면·모서리', '면·모서리(종류·넓이·지름·길이', 'src/app/toolbar.ts'],
  ['와이어프레임', '와이어프레임·곡선 형상(선·점 묶음)', 'src/app/infoview.ts'],
  ['B-rep 곡면(속성)', '곡면과 모서리 곡선을 적분해 반올림 오차 수준으로 맞는 값입니다.', 'src/app/physics.ts'],
];
/** 판단 거리로 둔 처음 자리(상태 · 약어 → 까닭) */
const JUDGED: Record<string, string> = {
  '모형 연 화면 · AP': '상태 줄 스키마 칸 「AP214」 — 풀이는 시작 화면 S2(칸 말풍선은 파일 스키마 원문 「FILE_SCHEMA: …」 — 262차·filetext262가 고정, 옆 「STEP」 칸 말풍선이 교환 구조)',
  'PMI 탭 · AP': '상태 줄 스키마 칸 — 위와 같음',
  '정보 탭 · AP': '「형식 STEP AP…」 값 칸 — 풀이는 시작 화면 S2(값 칸 title은 말줄임 값 전체라 둠)',
};

/** 약어 꼴 낱말: 대문자 둘 넘게 든 라틴 낱말·대문자+수(I1·F7)·B-rep */
function abbrWords(s: string): string[] {
  return (s.match(/[A-Za-z][A-Za-z0-9]*(?:[-_][A-Za-z0-9]+)*/g) ?? []).filter((w) => (w.match(/[A-Z]/g)?.length ?? 0) >= 2 || /^[A-Z]\d+$/.test(w) || w === 'B-rep');
}

/** 해석 워커 대신(같은 해석 함수 — linkpurpose324 꼴) */
class FakeWorker {
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  terminated = false;
  postMessage(m: { id: number; type: string; name?: string; bytes?: ArrayBuffer; options?: ParseOptions }): void {
    const say = (data: unknown): void => void (!this.terminated && this.onmessage?.({ data }));
    if (m.type === 'parse')
      setTimeout(
        () =>
          void parseStepFile(m.name!, m.bytes!, () => {}, m.options).then(
            (result) => {
              packSceneNormals(result.scene);
              say({ id: m.id, type: 'done', result });
            },
            (e: unknown) => say({ id: m.id, type: 'error', message: String(e) }),
          ),
        0,
      );
    else if (m.type === 'surfaces') setTimeout(() => say({ id: m.id, type: 'surfaces', data: null }), 0);
    else if (m.type === 'props') setTimeout(() => say({ id: m.id, type: 'props', results: [], done: 0, total: 0, finished: true, timedOut: 0, ms: 0 }), 0);
  }
  terminate(): void {
    this.terminated = true;
  }
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;
let fast: ReturnType<typeof fastApp>;
/** 앱이 할 일이 없을 때까지(idle.ts) */
const settle = (): Promise<void> => fast.settle();

const norm = (s: string | null | undefined): string => (s ?? '').replace(/\s+/g, ' ').trim();

/** 풀이 글이 그 칸에 닿는지: 제 칸·조상의 title·aria-description·aria-describedby 글, 또는 조상 <abbr title> */
function reaches(el: Element, full: string): boolean {
  for (let e: Element | null = el; e; e = e.parentElement) {
    if (`${e.getAttribute('title') ?? ''} ${e.getAttribute('aria-description') ?? ''}`.includes(full)) return true;
    const by = e.getAttribute('aria-describedby');
    if (by && by.split(/\s+/).some((id) => document.getElementById(id)?.textContent?.includes(full))) return true;
  }
  return false;
}

interface Hit {
  abbr: string;
  text: string;
  reached: boolean;
  where: string;
}
/** 한 상태에서 고친 약어가 보이는 글 자리(문서 차례 — 코어·site-kit·숨김·사용자 문서 글 뺌) */
function scan(root: HTMLElement): Hit[] {
  const hits: Hit[] = [];
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const el = n.parentElement!;
    if (el.closest('.viewer-host, .language-control, [aria-hidden="true"], [hidden], [translate="no"], .ftext, script, style')) continue;
    for (const [abbr, [re, full]] of Object.entries(FIXED))
      if (re.test(n.textContent ?? '')) {
        const at = el.closest('[id], [class]');
        hits.push({ abbr, text: norm(el.textContent).slice(0, 60), reached: reaches(el, full), where: `${el.localName}${at?.id ? `#${at.id}` : at ? `.${String(at.className).split(' ')[0]}` : ''}` });
      }
  }
  return hits;
}

// ───────────────────────── 소스 글·사전 ─────────────────────────

describe('327차 소스 글·사전: 약어 표(가)·풀이 원문 자리·용어 풀이(나)·다섯 언어(라)', () => {
  const cats = LANGS.map((l) => [l, JSON.parse(read(`site/locales/${l}.json`)) as Record<string, string>] as const);
  const keys = Object.keys(cats[0]![1]);

  it('사전 열쇠와 사전 밖 UI 글의 약어 꼴 낱말이 모두 표(ABBR)에 판정과 함께 — 새 약어는 풀이 자리를 판정해 표에', () => {
    const words = new Set(keys.flatMap(abbrWords));
    const bad: string[] = [];
    for (const [w, f] of UI_LITERALS) {
      if (!read(f).includes(`'${w}'`)) bad.push(`사전 밖 UI 글 「${w}」가 ${f}에 없음`);
      words.add(w);
    }
    for (const w of words) if (!ABBR[w]) bad.push(`표 밖 약어 「${w}」(${keys.find((k) => abbrWords(k).includes(w)) ?? 'UI 글'}) — 풀이 자리를 판정해 ABBR에`);
    for (const w of Object.keys(ABBR)) if (!words.has(w)) bad.push(`표의 「${w}」가 원문에 없음 — 표에서 빼기`);
    const count = (v: Verdict) => Object.values(ABBR).filter(([x]) => x === v).length;
    // STEP STL 변환 쪽: MTL(ok)·PrusaSlicer·GB(out)를 더해 59 → 62. 규격 부품 CAD 쪽: 레이어 이름 다섯(ok)·R12(judge)·기관·호칭·제품·제조사 이름 열넷(out) — 62 → 82
    // 파일 주소로 열기(openurl): IP(ok)를 더해 82 → 83. 공유용 HTML로 저장(sharehtml): HTML(ok)을 더해 83 → 84
    // 556차: GLB(ok)·glTF(judge)를 더해 84 → 86. 560차: 번호의 보기 A1·A2(out) 86 → 88. 562차: 도면층 이름 둘(ok) 88 → 90. 563차: 도면층 이름 둘(ok) 90 → 92. 564차: 도면층 이름 하나(ok) 92 → 93. 565차: PDF(judge)와 용지 이름 A4 · A3(out) 93 → 96. 574차: 도면층 이름 둘(ok) 96 → 98
    // 613차: 소켓 치수의 출처 McMaster-Carr(out)를 더해 116 → 117
    // 624차: 공차 쌓기의 끼움 기호 H7(out — 도면의 기호를 그대로)를 더해 117 → 118
    // 630차: 기어의 지름 피치 DP(ok)를 더해 118 → 119
    expect([bad, words.size, count('fix'), count('ok'), count('judge'), count('out')], bad.join('\n')).toEqual([[], 119, 5, 46, 33, 35]);
  });

  it('고친 약어의 풀이 원문이 그 자리 소스에(PMI 탭·정보 탭 S1, 시작 화면 S2), 지킨 용어의 풀이 원문도 소스에', () => {
    const bad: string[] = [];
    const has = (f: string, s: string, what: string) => void (!read(f).includes(s) && bad.push(`${f}: ${what} 「${s.slice(0, 40)}…」 없음`));
    has('src/app/panel.ts', `'${S1}'`, 'PMI 탭 title');
    has('src/app/infoview.ts', `'${S1}'`, '정보 탭 PMI 줄 abbr');
    has('src/app/infoview.ts', "h('abbr'", '정보 탭 PMI 줄 abbr');
    has('src/app/app.ts', `title: '${S2}'`, '시작 화면 지원 형식 줄 title');
    for (const [term, text, f] of TERMS) has(f, text, `용어 「${term}」 풀이`);
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('(라) 새 원문 둘의 번역: 사전 넷에 한글 없이, 약어를 남기고 펼친 꼴을 품는다(영어·독일어도 약어만 두지 않음)', () => {
    const bad: string[] = [];
    for (const [l, cat] of cats)
      for (const [key, need] of [
        [S1, ['PMI']],
        [S2, ['AP203', 'AP214', 'AP242', 'B-rep', 'PMI']],
      ] as const) {
        const v = cat[key];
        if (typeof v !== 'string' || /[가-힣]/.test(v)) {
          bad.push(`${l}: 「${key.slice(0, 20)}…」 → ${v}`);
          continue;
        }
        for (const a of need) {
          if (!v.toLowerCase().includes(a.toLowerCase())) bad.push(`${l}: ${a} 약어가 값에 없음 — ${v}`);
          const name = a.startsWith('AP') ? 'AP' : a;
          if (!FULL[l][name as keyof typeof FIXED].test(v)) bad.push(`${l}: ${a} 펼친 꼴 ${FULL[l][name as keyof typeof FIXED]} 없음 — ${v}`);
        }
      }
    expect(bad, bad.join('\n')).toEqual([]);
  });
});

// ───────────────────────── 실제 앱 ─────────────────────────

describe('327차 실제 앱: 고친 약어가 처음 보이는 자리마다 풀이가 닿는다(첫 화면·모형 연 화면·PMI 탭·정보 탭)', () => {
  let root: HTMLElement;
  let app: StepApp;
  const saved = { worker: g.Worker, getContext: HTMLCanvasElement.prototype.getContext, rect: Element.prototype.getBoundingClientRect, ro: g.ResizeObserver, mm: g.matchMedia };
  const states: [string, Hit[]][] = [];
  const tabs: Record<string, { name: string; title: string | null }> = {};
  const panel = (): { setTab(t: PanelTab): void } => (app as unknown as { panel: { setTab(t: PanelTab): void } }).panel;

  beforeAll(async () => {
    fast = fastApp();
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(linkpurpose324와 같은 목록)
    await import('opencad-viewer3d/mergegl');
    await import('opencad-viewer3d/pickpreview');
    await import('../../src/app/viewerkit');
    await import('../../src/app/tangent');
    await import('../../src/app/export');
    await import('../../src/app/selink');
    await import('../../src/app/explodebar');
    await import('../../src/app/sample');
    await import('../../src/facesurf');
    g.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
    g.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
    g.Worker = FakeWorker;
    const gls = new WeakMap<object, unknown>();
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = function (this: HTMLCanvasElement, type: string): unknown {
      if (type === '2d') return fake2d();
      if (type !== 'webgl2') return null;
      let gl = gls.get(this);
      if (!gl) gls.set(this, (gl = fakeGL(this)));
      return gl;
    };
    Element.prototype.getBoundingClientRect = function (): DOMRect {
      return { left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
    };
    history.replaceState(null, '', '/');
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    await app.start();
    await settle();
    // ① 첫 화면(시작 화면 지원 형식 줄)
    states.push(['첫 화면', scan(root)]);
    // ② 모형 연 화면(예제 — PMI 표현·의미 있음) — 나무 탭, ③ PMI 탭(의미 표), ④ 정보 탭
    if (!(await app.openSample())) throw new Error('예제가 열리지 않음');
    await settle();
    for (const [tab, label] of [
      ['tree', '모형 연 화면'],
      ['pmi', 'PMI 탭'],
      ['info', '정보 탭'],
    ] as [PanelTab, string][]) {
      panel().setTab(tab);
      await settle();
      states.push([label, scan(root)]);
      const t = document.getElementById('tab-pmi');
      tabs[label] = { name: norm(t?.textContent), title: t?.getAttribute('title') ?? null };
    }
  });

  afterAll(() => {
    root?.remove();
    document.body.replaceChildren();
    history.replaceState(null, '', '/');
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
    fast.restore();
  });

  it('상태 넷에서 약어마다 처음 보이는 자리에 풀이가 닿는다(판단 거리 JUDGED만 뺌) — 자리 표 전체를 메시지로', () => {
    const bad: string[] = [];
    const table: string[] = [];
    const firsts: string[] = [];
    for (const [state, hits] of states) {
      const seen = new Set<string>();
      for (const h of hits) {
        table.push(`${state} · ${h.abbr} · ${h.where} 「${h.text}」 ${h.reached ? '풀이 닿음' : '풀이 없음'}`);
        if (seen.has(h.abbr)) continue;
        seen.add(h.abbr);
        firsts.push(`${state} · ${h.abbr}`);
        const judged = JUDGED[`${state} · ${h.abbr}`];
        if (!h.reached && !judged) bad.push(`${state}: ${h.abbr} 처음 자리 ${h.where} 「${h.text}」에 풀이 「${FIXED[h.abbr]![1]}」가 닿지 않음`);
        if (h.reached && judged) bad.push(`${state}: ${h.abbr} 판단 거리였던 자리에 풀이가 닿음 — JUDGED에서 빼기`);
      }
    }
    expect([bad, firsts], `${bad.join('\n')}\n— 자리 표 —\n${table.join('\n')}`).toEqual([
      [],
      ['첫 화면 · PMI', '첫 화면 · B-rep', '첫 화면 · AP', '모형 연 화면 · PMI', '모형 연 화면 · AP', 'PMI 탭 · PMI', 'PMI 탭 · AP', '정보 탭 · PMI', '정보 탭 · AP'],
    ]);
  });

  it('PMI 탭 단추: 접근 이름은 보이는 글 「PMI」 그대로(2.5.3), 풀이는 title(= 접근 설명) — 정보 탭 PMI 줄 이름은 <abbr title>', () => {
    const info = states.find(([s]) => s === '정보 탭')![1].filter((h) => h.abbr === 'PMI' && h.where.startsWith('abbr'));
    const abbr = [...document.querySelectorAll('.prop-row dt abbr')].map((a) => [norm(a.textContent), a.getAttribute('title')]);
    expect([Object.values(tabs), abbr, info.length > 0 && info.every((h) => h.reached)]).toEqual([
      [
        { name: 'PMI', title: S1 },
        { name: 'PMI', title: S1 },
        { name: 'PMI', title: S1 },
      ],
      [['PMI', S1]],
      true,
    ]);
  });
});
