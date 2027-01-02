/**
 * 250차(WCAG 1.3.3 Sensory Characteristics·1.3.2 Meaningful Sequence — 재발 막기): 리드가 적어 둔 기준 둘.
 * (가) 안내 글이 모양·크기·자리·방향·색·소리만으로 대상을 가리키면 실패 — 대상의 보이는 이름(단추 글·탭·패널·묶음 제목·칸 이름표·영역 이름)이 함께 있으면 통과.
 *   셈 밖: 3D 장면 안 자리·보기 이름(위·앞·오른쪽 보기 — 보기 이름 자체가 방향인 고유 기능), 좌표축 이름, 마우스 단추·키 이름(장치의 이름), 3D 위 덧그림, 모형 형상.
 *   셈: 화면 글 원문 = 네 사전 열쇠(한국어 원문). 자리·모양·색·소리 낱말 그물(KEY_NET)에 걸리는 열쇠가 표(SENSE — 18줄)와 같은지(새 열쇠면 판정을 적어야 통과,
 *   없어진 줄도 실패), 줄마다 그 원문이 쓰이는 src·코어 원문 자리, 통과 줄은 보이는 이름 원문을 소스 글로 견준다. src 코드 줄(주석 밖)의 그물 줄 13도 표의 앱 원문과 같다.
 * (나) 화면의 읽는 차례와 DOM 차례가 뜻을 바꿀 만큼 다르면 실패 — styles.css의 차례·자리 선언(order·grid-area·grid-row·grid-column·grid-template-areas·*-reverse·
 *   position: absolute|fixed)이 표(SEQ — 38줄)와 같은지(미디어·선택자·선언), 통과 줄은 DOM 차례 근거 원문(app.ts·sectionbar.ts·panel.ts 등)을 견준다.
 *   셈 밖: 숨긴 이름(1px 꼴)·꾸밈·aria-hidden 덧그림·3D 그림판(250차는 알림 칸도 「DOM 끝이 알림 영역 관례」로 셈 밖 — 329차에 측정 띠 앞으로 옮겨 통과, navorder329).
 * - 250차 결과: (가) 통과 5·셈 밖 13·실패 0, (나) 통과 19·셈 밖 19·실패 0 — 고친 것 0(src 그대로). 표·근거는 README 개발 절 250차 문단·.runtime/r250.
 * src·코어·사이트 키트 원문·styles.css·사전을 소스 글로 읽는다(ci-guard 12번 — 안내 원문·DOM 차례·CSS 차례 규칙을 바꾸면 이 시험도).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
function tsFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir))
    .sort()
    .flatMap((f) => (statSync(join(ROOT, dir, f)).isDirectory() ? tsFiles(`${dir}/${f}`) : f.endsWith('.ts') ? [`${dir}/${f}`] : []));
}
const SRC: [file: string, text: string][] = tsFiles('src').map((f) => [f, read(f)]);
const texts = new Map<string, string>(SRC);
const textOf = (file: string): string => {
  let t = texts.get(file);
  if (t === undefined) texts.set(file, (t = read(file)));
  return t;
};
const LANGS = ['en', 'ja', 'zh-CN', 'de'] as const;
const CATALOGS = LANGS.map((l): [string, Record<string, string>] => [l, JSON.parse(read(`site/locales/${l}.json`)) as Record<string, string>]);

const APP = 'src/app/app.ts';
const DIALOG = 'src/app/dialog.ts';
const EXTOOL = 'src/app/explodetool.ts';
const I18N = 'src/app/i18n.ts';
const KEYSNAP = 'src/app/keysnap.ts';
const MEASURE = 'src/app/measure.ts';
const MENU = 'src/app/menu.ts';
const PANEL = 'src/app/panel.ts';
/** 580차: 투영도 DXF 메뉴의 글은 app.ts에서 이 파일로 옮겼다 */
const DRAW = 'src/app/projectmenu.ts';
const PDFDLG = 'src/app/pdfdlg.ts';
const PROPS = 'src/app/propsview.ts';
const RESIZE = 'src/app/resize.ts';
const SECT = 'src/app/sectionbar.ts';
const TOOLBAR = 'src/app/toolbar.ts';
const TREE = 'src/app/treeview.ts';
const AIM = 'src/app/aim.ts';
const CORE_VIEWKEYS = 'node_modules/opencad-viewer3d/src/viewkeys.ts';
const CORE_VIEWER = 'node_modules/opencad-viewer3d/src/viewer.ts';
const CORE_KEYSNAP = 'node_modules/opencad-viewer3d/src/keysnap.ts';
const KIT_LANGMENU = 'node_modules/opencad-site-kit/i18n/language-menu.ts';

// ───────────────────────── (가) 안내 원문 ─────────────────────────

/**
 * 자리·모양·색·소리 낱말 그물(리드 낱말 오른쪽·왼쪽·위쪽·아래쪽·위의·아래의·옆의·빨간·파란·초록·노란·동그란·네모·세모·아이콘을 + 자리 낱말).
 * 「위」·「아래」는 앞이 빈칸·괄호·가운뎃점(낱말 처음)이고 뒤가 「의·에서·에 」이거나 빈칸 + 「점」 밖 글자일 때만 — 「단위·범위·하위」와 스냅 이름 「면 위 점」(기하의 위)은 뺀다.
 */
const KEY_NET = /오른쪽|왼쪽|위쪽|아래쪽|위아래|좌우|옆의|옆에|(?:^|[ (·])(?:위|아래)(?:의|에서|에 | [^점])|빨간|빨강|파란|파랑|초록|노란|노랑|주황|보라|회색|동그|네모|세모|둥근|아이콘|모양|소리|구석/;
/** src 코드 줄에서 같은 그물(낱말 처음에 따옴표·백틱도 — 원문이 따옴표로 시작) */
const SRC_NET = /오른쪽|왼쪽|위쪽|아래쪽|위아래|좌우|옆의|옆에|(?:^|[ (·'`])(?:위|아래)(?:의|에서|에 | [^점])|빨간|빨강|파란|파랑|초록|노란|노랑|주황|보라|회색|동그|네모|세모|둥근|아이콘|모양|소리|구석/;

/** pass 통과(보이는 이름이 함께) · out 셈 밖 — 실패(fail)는 0 */
type Mark = 'pass' | 'fail' | 'out';
/** 갈래: name 칸·묶음 이름 · region 영역 이름 · overlay 3D 위 덧그림 · shape 모형 형상 · mouse 마우스 단추 · scene 3D 장면 안 자리 · key 키 이름 · view 보기 이름 */
type Basis = 'name' | 'region' | 'overlay' | 'shape' | 'mouse' | 'scene' | 'key' | 'view';
interface Sense {
  id: string;
  /** 사전 열쇠(한국어 원문) */
  key: string;
  /** 원문이 쓰이는 자리: [파일, 그 파일에 든 글] */
  at: [file: string, text: string][];
  mark: Mark;
  basis: Basis;
  /** 통과 근거 — 원문에 든 낱말(word)이 보이는 이름 원문(text — 그 파일에 듦)에도 든다 */
  names?: { word: string; file: string; text: string }[];
  why: string;
}
const SENSE: Sense[] = [
  {
    id: 'A1',
    key: '{0}줄 가운데 처음 {1}줄만 보입니다. 더 보거나, 접거나, 위 칸에서 이름으로 거르십시오.',
    at: [[PANEL, '줄만 보입니다. 더 보거나, 접거나, 위 칸에서 이름으로 거르십시오.`']],
    mark: 'pass',
    basis: 'name',
    names: [
      { word: '거르', file: PANEL, text: "const tip = '이름·자리 이름·제품 번호로 거르기'" },
      { word: '이름', file: PANEL, text: "const tip = '이름·자리 이름·제품 번호로 거르기'" },
    ],
    why: '「위 칸」을 무엇을 하는 칸(이름으로 거르기)과 함께 부름 — 칸 이름·자리 글 「…로 거르기」, 「모델 트리」 묶음의 거르기 칸 하나(빠듯 — 보고)',
  },
  {
    id: 'A2',
    key: '여러 개를 골랐습니다 — 아래 물리 속성은 고른 것의 합입니다.',
    at: [[PROPS, "'여러 개를 골랐습니다 — 아래 물리 속성은 고른 것의 합입니다.'"]],
    mark: 'pass',
    basis: 'name',
    names: [{ word: '물리 속성', file: PROPS, text: "h('span', {}, '물리 속성')" }],
    why: '「아래」 묶음을 제목 「물리 속성」으로 함께 부름',
  },
  {
    id: 'A3',
    key: '파일에 밀도가 없습니다 — 아래에서 재질을 고르면 질량과 관성 모멘트를 보입니다.',
    at: [[PROPS, "'파일에 밀도가 없습니다 — 아래에서 재질을 고르면 질량과 관성 모멘트를 보입니다.'"]],
    mark: 'pass',
    basis: 'name',
    names: [{ word: '재질', file: PROPS, text: "selectRow('재질(밀도가 없는 부품)'" }],
    why: '「아래에서」 고를 칸을 이름표 「재질(…)」로 함께 부름',
  },
  {
    id: 'A4',
    key: '단면 보기: 축(X·Y·Z)에 수직인 평면으로 잘라 봅니다 — 위치 끌기·뒤집기는 3D 보기 위 막대에서',
    at: [[TOOLBAR, "'단면 보기: 축(X·Y·Z)에 수직인 평면으로 잘라 봅니다 — 위치 끌기·뒤집기는 3D 보기 위 막대에서'"]],
    mark: 'pass',
    basis: 'name',
    names: [
      { word: '위치', file: SECT, text: "'aria-label': '단면 위치'" },
      { word: '뒤집기', file: SECT, text: "'aria-label': '잘라 내는 쪽 뒤집기'" },
      { word: '단면 보기', file: SECT, text: "'aria-label': '단면 보기'" },
      { word: '3D 보기', file: APP, text: "'aria-label': '3D 보기'" },
    ],
    why: '막대 안 칸을 이름 「단면 위치」·「잘라 내는 쪽 뒤집기」의 낱말로, 자리를 영역 이름 「3D 보기」로 부름(막대 = 묶음 「단면 보기」)',
  },
  {
    id: 'A5',
    key: '두 점 측정에서 가상 커서가 꺼져 있고 마우스가 3D 보기 위에 있으면 화살표는 방향 잠금입니다(→ X축 · ← Y축 · ↑ Z축 · ↓ 지금 방향).',
    at: [[KEYSNAP, "'두 점 측정에서 가상 커서가 꺼져 있고 마우스가 3D 보기 위에 있으면 화살표는 방향 잠금입니다(→ X축 · ← Y축 · ↑ Z축 · ↓ 지금 방향).'"]],
    mark: 'pass',
    basis: 'region',
    names: [{ word: '3D 보기', file: APP, text: "'aria-label': '3D 보기'" }],
    why: '마우스 자리(조건)를 영역 이름 「3D 보기」로 부름, 화살표는 키 이름',
  },
  {
    id: 'A6',
    key: '측정(3D 보기 위 글자 포함)·면 정보·속성·단면 값에 씁니다.',
    at: [[APP, "'측정(3D 보기 위 글자 포함)·면 정보·속성·단면 값에 씁니다.'"]],
    mark: 'out',
    basis: 'overlay',
    why: '단위가 쓰이는 곳 풀이 — 3D 위 측정 글상자(찾아 누르라는 안내 아님)',
  },
  {
    id: 'A7',
    key: '곡면을 나누는 삼각형을 촘촘히 해 둥근 면이 매끈해지고 부피·측정 점이 정확해집니다. 바꾸면 연 파일을 다시 삼각화합니다(큰 파일은 오래 걸리고 메모리를 더 씁니다).',
    at: [[APP, "'곡면을 나누는 삼각형을 촘촘히 해 둥근 면이 매끈해지고 부피·측정 점이 정확해집니다. 바꾸면 연 파일을 다시 삼각화합니다(큰 파일은 오래 걸리고 메모리를 더 씁니다).'"]],
    mark: 'out',
    basis: 'shape',
    why: '「둥근 면」은 모형 곡면 — 화면 칸을 가리키지 않음',
  },
  {
    id: 'A8',
    key: '끌기 회전 · 오른쪽 끌기 이동 · 휠 확대 · F 전체 보기 · 1~7 표준 뷰 · F7 격자',
    at: [[APP, "'끌기 회전 · 오른쪽 끌기 이동 · 휠 확대 · F 전체 보기 · 1~7 표준 뷰 · F7 격자'"]],
    mark: 'out',
    basis: 'mouse',
    why: '「오른쪽 끌기」는 마우스 오른쪽 단추(장치의 이름)',
  },
  {
    id: 'A9',
    key: '커서 아래 스냅할 점',
    at: [[APP, "title: '커서 아래 스냅할 점'"]],
    mark: 'out',
    basis: 'scene',
    why: '3D 보기 커서 자리의 점(측정 띠·상태 막대 말풍선)',
  },
  {
    id: 'A10',
    key: '측정: 모형 위 두 점을 누르십시오(꼭짓점·모서리 중간점·원 중심 가까우면 붙습니다) · 길게 누르면 정밀 조준',
    at: [[MEASURE, "'측정: 모형 위 두 점을 누르십시오(꼭짓점·모서리 중간점·원 중심 가까우면 붙습니다) · 길게 누르면 정밀 조준'"]],
    mark: 'out',
    basis: 'scene',
    why: '누를 것은 3D 모형 위 점(이름 「모형」)',
  },
  {
    id: 'A11',
    key: '측정: 모형 위 두 점을 누르십시오(꼭짓점·모서리 중간점·원 중심 가까우면 붙습니다). Esc = 지우기',
    at: [[MEASURE, "'측정: 모형 위 두 점을 누르십시오(꼭짓점·모서리 중간점·원 중심 가까우면 붙습니다). Esc = 지우기'"]],
    mark: 'out',
    basis: 'scene',
    why: '누를 것은 3D 모형 위 점(이름 「모형」)',
  },
  {
    id: 'A12',
    key: '패널 높이 바꾸기(끌기·위아래 화살표, 두 번 누르면 기본)',
    at: [[RESIZE, "'패널 높이 바꾸기(끌기·위아래 화살표, 두 번 누르면 기본)'"]],
    mark: 'out',
    basis: 'key',
    why: '「위아래 화살표」는 키 이름',
  },
  {
    id: 'A13',
    key: '패널 폭 바꾸기(끌기·좌우 화살표, 두 번 누르면 기본)',
    at: [[RESIZE, "'패널 폭 바꾸기(끌기·좌우 화살표, 두 번 누르면 기본)'"]],
    mark: 'out',
    basis: 'key',
    why: '「좌우 화살표」는 키 이름',
  },
  {
    id: 'A14',
    key: '표준 뷰 (1 앞 · 2 뒤 · 3 왼쪽 · 4 오른쪽 · 5 위 · 6 아래 · 7 남동 등각)',
    at: [
      [TOOLBAR, '`표준 뷰 (${keyHelp})`'],
      [CORE_VIEWKEYS, "left: '왼쪽'"],
    ],
    mark: 'out',
    basis: 'view',
    why: '표준 뷰 말풍선(코어 VIEW_LABELS로 만듦) — 보기 이름이 곧 방향',
  },
  { id: 'A15', key: '오른쪽', at: [[CORE_VIEWKEYS, "right: '오른쪽'"]], mark: 'out', basis: 'view', why: '보기 이름(코어 표준 뷰·뷰 큐브)' },
  { id: 'A16', key: '왼쪽', at: [[CORE_VIEWKEYS, "left: '왼쪽'"]], mark: 'out', basis: 'view', why: '보기 이름(코어 표준 뷰·뷰 큐브)' },
  {
    id: 'A17',
    key: '뷰 큐브: 면·모서리·구석을 누르면 그 방향으로 봅니다',
    at: [[CORE_VIEWER, "cube.title = '뷰 큐브: 면·모서리·구석을 누르면 그 방향으로 봅니다'"]],
    mark: 'out',
    basis: 'view',
    why: '코어 뷰 큐브(이름 「뷰 큐브」) — 면·구석이 곧 보기 방향',
  },
  {
    id: 'A18',
    key: '가상 커서 알림 — 잠근 선 위 {0}',
    at: [
      [KEYSNAP, "export const KEYED_PREFIX = '가상 커서 알림 — '"],
      [CORE_KEYSNAP, "lockedKind: '잠근 선 위 {0}'"],
    ],
    mark: 'out',
    basis: 'scene',
    why: '가상 커서 알림 틀 — 잠근 방향선 위의 점(3D 기하)',
  },
  // 501차(pan501 — WCAG 2.5.7 한 번 누름 화면 이동): 표준 뷰 메뉴 항목 — 낱말이 곧 모형이 움직일 방향(화면 칸을 가리키지 않음). 「위로」·「아래로」는 그물 밖
  { id: 'A19', key: '모형을 오른쪽으로', at: [[TOOLBAR, "{ label: '모형을 오른쪽으로', run: () => H.panBy?.(0.2, 0) }"]], mark: 'out', basis: 'view', why: '화면 이동 메뉴 항목 — 모형이 움직일 방향' },
  { id: 'A20', key: '모형을 왼쪽으로', at: [[TOOLBAR, "{ label: '모형을 왼쪽으로', run: () => H.panBy?.(-0.2, 0) }"]], mark: 'out', basis: 'view', why: '화면 이동 메뉴 항목 — 모형이 움직일 방향' },
  // 557차: 구멍 표 — 구멍 바닥의 꼴 이름과 셈 규칙(모형의 모양 자체를 말함, 화면 칸을 가리키지 않음). 564차: 바닥 이름은 holetable.ts로, 도면의 영어 낱말 표(holesheet.ts)에도
  ...(
    [
      ['둥근 바닥', "ball: '둥근 바닥'", 'src/app/holetable.ts'],
      ['바닥 모양', "label('바닥 모양')", 'src/app/holesview.ts'],
      ['이어진 단은 한 구멍으로, 다른 구멍이 가로질러 끊은 같은 축·지름의 벽도 한 구멍으로 셉니다. 빈 곳을 사이에 둔 벽은 따로 셉니다. 나사인지는 모양으로 알 수 없어 적지 않습니다.', '나사인지는 모양으로 알 수 없어 적지 않습니다.', 'src/app/holesview.ts'],
    ] as const
  ).map(([key, at, file], i): Sense => ({ id: `A${21 + i}`, key, at: [[file, at], ...(i ? [] : [['src/app/holesheet.ts', "'둥근 바닥': 'Round bottom'"] as [string, string]])], mark: 'out', basis: 'shape', why: '구멍의 꼴(모형) — 화면 칸을 가리키지 않음' })),
  // 560차: 단면 성질 — 자른 자리의 꼴과 그 위의 좌표 방향(3D 단면에 축을 그리고 모형 축 이름도 값 줄에 적는다). 화면 칸을 가리키지 않음
  ...(
    [
      ['도심(단면 왼쪽 아래에서)', 'scene'],
      ['보이는 부품만 셈합니다. x축은 단면에서 오른쪽, y축은 위쪽이고 둘 다 도심을 지납니다(3D 보기에 그린 축, 단면 윤곽 DXF와 같은 방향).', 'scene'],
      // 561차: 앞 줄의 「둥근 단면」이 빠지고 식이 있는 단면의 꼴 이름(네모)이 이 줄에
      ['비틀림 상수는 식이 있는 단면(원 · 동심 고리 · 타원 · 네모 · 정삼각형)에만 적습니다. 그 밖의 단면에서 극관성 모멘트는 비틀림 상수가 아닙니다.', 'shape'],
      ['합계는 모양만 더한 값입니다. 재질의 차이는 넣지 않았고 겹친 부품은 두 번 셉니다.', 'shape'],
    ] as const
  ).map(([key, basis], i): Sense => ({ id: `A${24 + i}`, key, at: [['src/app/sectionview.ts', `'${key}'`]], mark: 'out', basis, why: '단면의 꼴과 그 위의 좌표축 — 화면 칸을 가리키지 않음' })),
  // 562차: 투영도 DXF — 보기 이름(앞·위·오른쪽)과 저장한 도면 안에서 그림을 놓는 자리. 화면 칸을 가리키지 않음. 564차: 구멍 표(도면 안의 자리)와 그 알림
  ...(
    [
      ['화면의 방향에서 평행하게 본 모양입니다. 원근은 담지 않습니다.', 'shape', DRAW],
      ['앞·위·오른쪽 — 제3각법', 'view', DRAW],
      ['앞·위·오른쪽 — 제1각법', 'view', DRAW],
      ['위에서 본 그림을 앞에서 본 그림의 위에, 오른쪽에서 본 그림을 그 오른쪽에 놓습니다. 한국·미국·일본에서 흔히 쓰는 배치입니다.', 'view', DRAW],
      ['위에서 본 그림을 앞에서 본 그림의 아래에, 오른쪽에서 본 그림을 그 왼쪽에 놓습니다. 유럽·중국에서 흔히 쓰는 배치입니다.', 'view', DRAW],
      ['크기는 앞·위·오른쪽에서 본 세 그림을 제3각법으로 놓은 전체입니다.', 'view', 'src/app/projectrun.ts'],
      ['크기는 앞·위·오른쪽에서 본 세 그림을 제1각법으로 놓은 전체입니다.', 'view', 'src/app/projectrun.ts'],
      ['정면으로 보이는 구멍 곁에 제품 탭의 구멍 표와 같은 A1, A2를 적고, 그 위치·지름·깊이를 도면 오른쪽 표에 적습니다. 도면층은 HOLE_TABLE이고, 표의 글은 어느 CAD에서나 읽히게 영어로 적습니다.', 'view', DRAW],
      ['앞·위·오른쪽에서 정면으로 보이는 구멍이 없어 구멍 표를 넣지 않았습니다.', 'view', 'src/app/projectrun.ts'],
      // 565차: 투영도 PDF — 메뉴 설명과, 인쇄한 종이에서 「50 mm」라고 적힌 눈금의 자리(보기 이름 둘은 대화 상자에도)
      ['보이는 부품을 앞·위·오른쪽이나 지금 보는 방향에서 본 그림, 또는 켜 둔 단면의 단면도를 용지와 축척에 맞춘 PDF로 저장합니다. 축척대로 인쇄하면 도면의 크기를 자로 잴 수 있습니다.', 'view', APP],
      ['인쇄 창에서 배율을 100%(실제 크기)로 두어야 축척대로 나옵니다. 용지 왼쪽 아래의 50 mm 눈금을 자로 재어 확인하십시오.', 'view', PDFDLG],
    ] as const
  ).map(([key, basis, file], i): Sense => ({ id: `A${28 + i}`, key, at: [[file, `'${key}'`], ...(key.startsWith('앞·위·오른쪽 — ') ? [[PDFDLG, `'${key}'`] as [string, string]] : [])], mark: 'out', basis, why: '모형을 본 방향과 저장한 도면 안의 자리 — 화면 칸을 가리키지 않음' })),
  // 579차: 투영도의 부품 번호와 부품표
  { id: 'P1', key: '부품 종류마다 번호 하나를 지시선으로 가리키고, 번호·이름·개수를 도면 오른쪽 표에 적습니다. 번호는 부품표 CSV와 같고 도면층은 PARTS_LIST입니다.', at: [[DRAW, '부품 종류마다 번호 하나를 지시선으로 가리키고, 번호·이름·개수를 도면 오른쪽 표에 적습니다. 번호는 부품표 CSV와 같고 도면층은 PARTS_LIST입니다.']], mark: 'out', basis: 'view', why: '저장한 도면 안의 자리 — 화면 칸을 가리키지 않음' },
  // 566차: 앞 판과 견주기 — 「모양」은 견주는 부품의 형상(차이 갈래는 색과 함께 낱말로도 적는다). 화면 칸을 가리키지 않음
  ...(
    [
      ['모양 바뀜', "label: '모양 바뀜'", 'src/app/compareview.ts'],
      ['부품을 이름, 모양, 자리로 짝지어 견줍니다. 모양은 면의 식으로 견주어, 다시 내보내 번호나 차례만 바뀐 부품은 같은 것으로 봅니다.', "'부품을 이름, 모양, 자리로 짝지어", 'src/app/compareview.ts'],
      ['부피는 같고 면의 모양이나 자리가 다릅니다.', "'부피는 같고 면의 모양이나 자리가 다릅니다.'", 'src/app/compareview.ts'],
      ['앞 판의 STEP 파일을 골라 더해지거나 빠진 부품, 모양이나 자리가 바뀐 부품을 찾습니다.', "title: '앞 판의 STEP 파일을 골라 더해지거나 빠진 부품, 모양이나 자리가", 'src/app/infoview.ts'],
      // 567차: 달라진 면 — 「모양」「자리」는 부품의 면
      ['모양이나 자리가 다릅니다.', "odd: '모양이나 자리가 다릅니다.'", 'src/app/compareview.ts'],
      ['모양이 바뀐 부품을 누르면 달라진 면을 적습니다. 구멍은 제품 탭의 구멍 표와 같은 방법으로 찾습니다.', "'모양이 바뀐 부품을 누르면 달라진 면을 적습니다.", 'src/app/compareview.ts'],
      // 569차: 삼각형으로만 적은 부품 — 「둥근 면」은 부품의 곡면
      ['둥근 면을 서로 다르게 나눈 삼각형이라 같은 모양인지 가릴 수 없습니다.', "facets: '둥근 면을 서로 다르게", 'src/app/compareview.ts'],
      ['한쪽 파일은 정확한 면으로, 다른 쪽은 삼각형으로 적어 둥근 면이 같은지 가릴 수 없습니다.', "mixed: '한쪽 파일은 정확한 면으로, 다른 쪽은 삼각형으로 적어 둥근", 'src/app/compareview.ts'],
      ['둥근 면을 다르게 나눈 탓으로 볼 수 있는 자리는 적지 않았습니다.', "'둥근 면을 다르게 나눈 탓으로", 'src/app/compareview.ts'],
      ['삼각형으로만 적은 형상은 두 겉이 서로를 덮는지 견줍니다. 평평한 면을 다르게 나눈 것은 같은 것으로 보고, 둥근 면을 다르게 나눠 가릴 수 없으면 견주지 못한 것으로 적습니다.', "'삼각형으로만 적은 형상은 두 겉이 서로를 덮는지 견줍니다. 평평한 면을 다르게 나눈 것은 같은 것으로 보고, 둥근", 'src/app/compareview.ts'],
      // 570차: 차이 보고서 — 「앞·오른쪽·위」는 부품을 본 방향, 「모양」은 부품의 형상
      ['앞·오른쪽·위에서 비스듬히 본 그림입니다. 달라진 면이 다른 쪽에서 더 잘 보이는 부품은 그쪽에서 봅니다.', "'앞·오른쪽·위에서 비스듬히 본 그림입니다.", 'src/app/comparepaper.ts'],
      ['모양이 바뀐 부품의 앞 판은 지금 자리로 옮겨 그립니다. 옮긴 부품은 지금 그림에 앞 자리를 가는 점선으로 겹쳐 그립니다.', "'모양이 바뀐 부품의 앞 판은 지금 자리로", 'src/app/comparepaper.ts'],
    ] as const
  ).map(([key, at, file], i): Sense => ({ id: `A${40 + i}`, key, at: [[file, at]], mark: 'out', basis: 'shape', why: '견주는 부품의 형상(모형) — 화면 칸을 가리키지 않음' })),
  // STEP STL 변환 쪽(step-stl-converter/index.html 정적 안내): 「둥근 면」은 모형 곡면(A7과 같은 꼴 — 화면 칸을 가리키지 않음)
  ...[
    '둥근 면을 나누는 삼각형의 촘촘함입니다. 세밀할수록 매끈하지만 파일이 커지고 오래 걸립니다.',
    '둥근 면을 더 촘촘히 나눠 매끈하게 만듭니다',
    '둥근 면이 각져 보여요.',
    '원통·구·자유 곡면은 삼각형 여러 개로 나눠 근사합니다. 곡면 품질에서 「세밀(각 10°)」을 고르면 둥근 면을 더 촘촘히 나눠 매끈해지지만 삼각형이 늘어 파일이 커집니다. STEP 뷰어 화면에 보이는 삼각형과 같은 것입니다.',
  ].map((key, i): Sense => ({ id: `C${i + 1}`, key, at: [['step-stl-converter/index.html', key]], mark: 'out', basis: 'shape', why: '「둥근 면」은 모형 곡면(STEP STL 변환 쪽 안내) — 화면 칸을 가리키지 않음' })),
  // 575차: 이은 단면 — 단면도(도면의 그림) 안에서 평면이 바뀌는 방향과, 목록에서 바로 앞줄의 단면(단추가 제 줄 안에 있고 줄마다 이름 A–A가 보인다)
  ...(
    [
      ['위 단면과 잇기', 'name', '목록에서 바로 앞줄의 단면 — 단추 자신의 이름이고, 두 줄 모두 단면 이름이 보임'],
      ['위아래로 나누기', 'view', '단면도에서 평면을 바꾸는 방향 — 화면 칸을 가리키지 않음'],
      ['좌우로 나누기', 'view', '단면도에서 평면을 바꾸는 방향 — 화면 칸을 가리키지 않음'],
      ['단면도의 아래에서 위로 가며 평면을 바꿉니다. 꺾는 자리는 새로 고릅니다', 'view', '단면도에서 평면을 바꾸는 방향 — 화면 칸을 가리키지 않음'],
      ['단면도의 왼쪽에서 오른쪽으로 가며 평면을 바꿉니다. 꺾는 자리는 새로 고릅니다', 'view', '단면도에서 평면을 바꾸는 방향 — 화면 칸을 가리키지 않음'],
    ] as const
  ).map(([key, basis, why], i): Sense => ({ id: `E${i + 1}`, key, at: [['src/app/cutlist.ts', key]], mark: 'out', basis, why })),
  // 578차: 반단면 — 단면도(도면의 그림)에서 어느 쪽 반을 자르는지와, 자른 모양의 대칭
  ...(
    [
      ['반단면 — 오른쪽을 자름', 'view', 'cutlist'],
      ['반단면 — 왼쪽을 자름', 'view', 'cutlist'],
      ['반단면 — 위쪽을 자름', 'view', 'cutlist'],
      ['반단면 — 아래쪽을 자름', 'view', 'cutlist'],
      ['{0}: 가운데 선 위에 모서리가 있어 반단면으로 그리지 않습니다 — 거기에는 중심선만 그어 그 모서리가 도면에서 사라집니다.', 'view', 'cutlist'],
      ['{0}: 자른 모양이 위아래로 대칭이 아니라 반단면으로 그릴 수 없습니다 — 반만 그리면 나머지 반도 같은 모양으로 읽힙니다.', 'shape', 'cutlist'],
      ['{0}: 자른 모양이 좌우로 대칭이 아니라 반단면으로 그릴 수 없습니다 — 반만 그리면 나머지 반도 같은 모양으로 읽힙니다.', 'shape', 'cutlist'],
      ['좌우나 위아래가 대칭인 부품은 반단면으로 바꾸면 가운데 선의 한쪽은 겉모습, 다른 쪽은 단면으로 그립니다. 저장할 때 겉모습까지 대칭인지 다시 보고, 아니면 온단면으로 넣고 알립니다.', 'shape', 'cutlist'],
      ['가운데 선의 양쪽 모양이 같지 않아 반단면 대신 온단면으로 넣었습니다: {0}.', 'shape', 'projectrun'],
      ['가운데 선 위에 모서리가 있어 반단면 대신 온단면으로 넣었습니다: {0}.', 'view', 'projectrun'],
    ] as const
  ).map(([key, basis, file], i): Sense => ({ id: `H${i + 1}`, key, at: [[`src/app/${file}.ts`, key.replace('{0}: ', '').replace(': {0}.', '')]], mark: 'out', basis, why: basis === 'shape' ? '부품을 자른 모양의 대칭 — 화면 칸을 가리키지 않음' : '도면의 단면도 안에서 자르는 쪽이나 가운데 선 — 화면 칸을 가리키지 않음' })),
  // 588차: 판금 전개도 — 부품을 펼친 모양과, 구멍이 안쪽 면 · 바깥 면에서 다른 모양
  { id: 'J1', key: '판금 부품을 펼친 모양과 굽힘선을 DXF나 PDF로 저장합니다. 고른 부품이 있으면 그것만 펼칩니다.', at: [[DRAW, '판금 부품을 펼친 모양과 굽힘선을 DXF나 PDF로 저장합니다.']], mark: 'out', basis: 'shape', why: '부품을 펼친 모양 — 화면 칸을 가리키지 않음' },
  { id: 'J2', key: '굽힘 {0}곳은 지나는 구멍이나 따낸 자리의 모양이 안과 밖에서 다릅니다. 이 그림에서 보이는 면의 모양입니다.', at: [['src/app/flatjob.ts', '곳은 지나는 구멍이나 따낸 자리의 모양이 안과 밖에서 다릅니다.']], mark: 'out', basis: 'shape', why: '구멍의 모양이 판의 안쪽 면과 바깥 면에서 다르다는 말 — 화면 칸을 가리키지 않음' },
  // 606차: 원판에 앉히기 — 배치도에서 부품을 옮기는 쪽(단추의 이름 그대로가 하는 일)과, 네모를 재는 법
  ...(['왼쪽으로', '오른쪽으로', '왼쪽 끝까지 밀기', '아래 끝까지 밀기'] as const).map(
    (key, i): Sense => ({ id: `Z${i + 1}`, key, at: [['src/app/nestview.ts', key]], mark: 'out', basis: 'shape', why: '원판 위에서 부품을 옮기는 쪽 — 화면 칸을 가리키지 않음' }),
  ),
  { id: 'Z5', key: '두른 네모로', at: [['src/app/nestask.ts', '두른 네모로']], mark: 'out', basis: 'shape', why: '부품을 두른 네모로 앉히는 법 — 화면 칸을 가리키지 않음' },
  { id: 'Z6', key: '남는 토막은 부품을 두른 네모에서 부품 사이만큼 뗀 가장 넓은 빈 네모입니다. 자르는 길이는 윤곽의 길이이고, 윤곽마다 한 번 뚫는 것으로 셉니다.', at: [['src/app/nestview.ts', '남는 토막은 부품을 두른 네모에서'], ['src/app/nestpaper.ts', '남는 토막은 부품을 두른 네모에서']], mark: 'out', basis: 'shape', why: '남는 토막을 재는 법 — 화면 칸을 가리키지 않음' },
  // 607차: 접는 차례 — 옆모습의 쪽 · 선 · 색은 그림을 읽는 법이고, 같은 것을 걸음의 글(백게이지의 거리 · 닿은 데와 까닭)이 말한다
  { id: 'Z7', key: '옆모습은 앞(사람 쪽)이 오른쪽입니다. 가는 점선은 접기 전의 판, 왼쪽의 네모는 백게이지입니다.', at: [['src/app/foldask.ts', '옆모습은 앞(사람 쪽)이']], mark: 'out', basis: 'shape', why: '그림의 범례 — 백게이지의 거리와 놓는 법은 걸음의 글에 있음' },
  { id: 'Z8', key: '입체에서 파란 띠는 그 걸음에 접은 자리이고, 짙은 회색은 전개도에서 보이지 않는 면입니다. 옆모습의 붉은 판은 그 자리에서 공구나 다른 데에 닿은 것입니다.', at: [['src/app/foldask.ts', '입체에서 파란 띠는']], mark: 'out', basis: 'shape', why: '그림의 범례 — 닿은 데와 까닭은 걸음의 글에 있음' },
  { id: 'Z9', key: '{0} 접었을 때 펀치 위의 램에 닿음', at: [['src/app/foldask.ts', '접었을 때 펀치 위의 램에 닿음']], mark: 'out', basis: 'shape', why: '기계에서 펀치 위에 있는 램 — 화면 칸을 가리키지 않음' },
  { id: 'Z10', key: '좌우로 뒤집기', at: [['src/app/foldask.ts', '좌우로 뒤집기']], mark: 'out', basis: 'shape', why: '손에 든 판을 뒤집는 쪽 — 화면 칸을 가리키지 않음' },
  { id: 'Z11', key: '아래의 차례로 접은 뒤에', at: [['src/app/foldview.ts', '아래의 차례로 접은 뒤에']], mark: 'out', basis: 'shape', why: '읽는 차례에서 바로 뒤에 오는 걸음의 목록' },
  { id: 'Z12', key: '어느 모양에서도 접지 못함', at: [['src/app/foldview.ts', '어느 모양에서도 접지 못함']], mark: 'out', basis: 'shape', why: '접어 가는 판의 모양 — 화면 칸의 꼴이 아님' },
  // 610차: 접는 차례의 판을 넣고 빼는 길 — 기계 앞에 선 사람의 오른쪽과 왼쪽(안내 글이 그렇다고 말한다)
  { id: 'Z25', key: '접은 뒤 판을 오른쪽으로 {0} 밀어야 펀치에서 빠짐', at: [['src/app/foldask.ts', '접은 뒤 판을 오른쪽으로']], mark: 'out', basis: 'shape', why: '기계에서 판을 미는 쪽 — 화면 칸을 가리키지 않음' },
  { id: 'Z26', key: '접은 뒤 판을 왼쪽으로 {0} 밀어야 펀치에서 빠짐', at: [['src/app/foldask.ts', '접은 뒤 판을 왼쪽으로']], mark: 'out', basis: 'shape', why: '기계에서 판을 미는 쪽 — 화면 칸을 가리키지 않음' },
  { id: 'Z27', key: '판을 오른쪽에서 {0} 밀어 넣어야 함', at: [['src/app/foldask.ts', '판을 오른쪽에서']], mark: 'out', basis: 'shape', why: '기계에서 판을 미는 쪽 — 화면 칸을 가리키지 않음' },
  { id: 'Z28', key: '판을 왼쪽에서 {0} 밀어 넣어야 함', at: [['src/app/foldask.ts', '판을 왼쪽에서']], mark: 'out', basis: 'shape', why: '기계에서 판을 미는 쪽 — 화면 칸을 가리키지 않음' },
  { id: 'Z29', key: '판을 펀치에 넣고 빼는 길은 앞뒤와 위아래로 움직이거나 굽힘선을 따라 곧게 미는 것만 봅니다. 판을 기울이는 것과 램이 얼마나 올라가는지는 보지 않습니다. 오른쪽과 왼쪽은 기계 앞에 선 사람의 것입니다.', at: [['src/app/foldask.ts', '판을 펀치에 넣고 빼는 길은']], mark: 'out', basis: 'shape', why: '오른쪽과 왼쪽이 누구의 것인지 말하는 글' },
  { id: 'Z13', key: '옆에서 본 모습: {0}', at: [['src/app/foldview.ts', '옆에서 본 모습: ']], mark: 'out', basis: 'shape', why: '그림의 이름 — 옆에서 본 그림' },
  { id: 'Z14', key: '접은 모양: {0}', at: [['src/app/foldview.ts', '접은 모양: ']], mark: 'out', basis: 'shape', why: '그림의 이름 — 접은 판의 입체' },
  // 608차: 드릴 프로그램 — 그림의 범례와, 부품과 기계의 자리를 말하는 낱말
  { id: 'Z15', key: '공구 쪽에서 내려다본 그림입니다. 파란 구멍은 이 프로그램이 뚫고, 점선 구멍은 고르지 않았거나 까닭이 있어 뺀 것입니다. X와 Y를 적은 두 선은 프로그램의 축이고, 만나는 데가 원점입니다.', at: [['src/app/drillview.ts', '공구 쪽에서 내려다본 그림입니다.']], mark: 'out', basis: 'shape', why: '그림의 범례 — 뺀 구멍과 까닭은 규격의 줄에 번호로 적힘' },
  { id: 'Z16', key: '곁의 벽이나 위의 구멍 때문에 접근 높이를 {0} 올림', at: [['src/app/drillask.ts', '곁의 벽이나 위의 구멍 때문에']], mark: 'out', basis: 'shape', why: '부품에서 그 구멍의 위에 있는 구멍 — 화면 칸을 가리키지 않음' },
  { id: 'Z17', key: '두른 네모의 가운데', at: [['src/app/drillask.ts', '두른 네모의 가운데']], mark: 'out', basis: 'shape', why: '부품을 두른 네모 — 화면 칸의 꼴이 아님' },
  { id: 'Z18', key: '바이스와 클램프, 공구의 길이와 홀더는 모릅니다. OpenCAD NC에서 프로그램을 열어 움직임을 보고, 기계에서는 부품 위에서 한 번 헛돌려 확인하십시오.', at: [['src/app/drillask.ts', '바이스와 클램프']], mark: 'out', basis: 'shape', why: '기계에 물린 부품의 위 — 화면 칸을 가리키지 않음' },
  { id: 'Z19', key: '왼쪽 아래 모서리', at: [['src/app/drillask.ts', '왼쪽 아래 모서리']], mark: 'out', basis: 'shape', why: '공구 쪽에서 본 부품의 모서리 — 화면 칸을 가리키지 않음' },
  { id: 'Z20', key: '오른쪽 아래 모서리', at: [['src/app/drillask.ts', '오른쪽 아래 모서리']], mark: 'out', basis: 'shape', why: '위와 같음' },
  { id: 'Z21', key: '왼쪽 위 모서리', at: [['src/app/drillask.ts', '왼쪽 위 모서리']], mark: 'out', basis: 'shape', why: '위와 같음' },
  { id: 'Z22', key: '오른쪽 위 모서리', at: [['src/app/drillask.ts', '오른쪽 위 모서리']], mark: 'out', basis: 'shape', why: '위와 같음' },
  { id: 'Z23', key: '위에 살이 있어 공구가 내려가지 못함', at: [['src/app/drillask.ts', '위에 살이 있어 공구가 내려가지 못함']], mark: 'out', basis: 'shape', why: '부품에서 그 구멍의 위 — 화면 칸을 가리키지 않음' },
  { id: 'Z24', key: '이 프로그램에 없는 위의 구멍을 먼저 뚫어 두어야 함: {0}', at: [['src/app/drillask.ts', '이 프로그램에 없는 위의 구멍을 먼저']], mark: 'out', basis: 'shape', why: '부품에서 그 구멍의 위에 있는 구멍 — 번호를 함께 적음' },
  // 614차: 상자에 담기 — 부품을 두른 네모와, 부품의 위에 얹는 일. 화면의 칸을 가리키는 글이 아니다
  { id: 'Z31', key: '두른 네모', at: [['src/app/packpaper.ts', "tr('두른 네모')"]], mark: 'out', basis: 'shape', why: '부품을 두른 네모 — 화면 칸의 꼴이 아님' },
  { id: 'Z32', key: '밑이 받쳐지는지도 두른 네모로 봅니다. 윗면이 평평하지 않은 부품 위에 얹을 때는 받침을 대거나 「위에 얹어도 됨」을 끄십시오.', at: [['src/app/packask.ts', '밑이 받쳐지는지도 두른 네모로 봅니다.']], mark: 'out', basis: 'shape', why: '부품의 윗면 — 화면에서 누를 것은 칸의 이름으로 적음' },
  { id: 'Z33', key: '부품을 두른 네모로 담습니다. 비스듬히 넣거나 빈 속에 다른 부품을 넣으면 더 적게 들 수도 있습니다.', at: [['src/app/packask.ts', '부품을 두른 네모로 담습니다.']], mark: 'out', basis: 'shape', why: '담는 법 — 화면 칸을 가리키지 않음' },
  { id: 'Z34', key: '위에 얹어도 됨', at: [['src/app/packview.ts', "'위에 얹어도 됨'"]], mark: 'out', basis: 'shape', why: '부품의 위 — 화면 칸을 가리키지 않음' },
  { id: 'Z35', key: '위에 얹어도 됨: {0}', at: [['src/app/packview.ts', '위에 얹어도 됨: ${p.tag}']], mark: 'out', basis: 'shape', why: '위와 같음' },
  { id: 'Z36', key: '위에 얹지 않음', at: [['src/app/packpaper.ts', "tr('위에 얹지 않음')"]], mark: 'out', basis: 'shape', why: '위와 같음' },
  { id: 'Z37', key: '자리는 앞 왼쪽 아래의 안쪽 귀에서 잰 것입니다. 그림의 왼쪽 귀가 그 자리이고, 오른쪽 아래로 가로, 오른쪽 위로 세로입니다. 아래 것부터 위에서 내려 넣습니다.', at: [['src/app/packpaper.ts', '자리는 앞 왼쪽 아래의 안쪽 귀에서 잰 것입니다.']], mark: 'out', basis: 'shape', why: '종이 그림의 축 — 같은 자리를 밑의 표가 수로 적음' },
  // 611차: 용접 토치 — 종이 그림의 세 색(같은 답을 밑의 표가 글로 적는다)
  { id: 'Z30', key: '그림의 번호는 용접 표의 이음 번호입니다. 초록은 댈 수 있는 데, 노랑은 넣는 길을 모르는 데, 빨강은 댈 수 없는 데입니다.', at: [['src/app/torchpaper.ts', '그림의 번호는 용접 표의 이음 번호입니다.']], mark: 'out', basis: 'shape', why: '종이에 저장한 그림의 범례 — 화면 칸을 가리키지 않고, 이음마다의 답은 같은 종이의 표에 글로 있음' },
  // 592차: 가공 견적 — 소재의 꼴
  ...['둥근 봉', '두께는 한결같지만 너비의 ¼보다 두꺼워 판으로 보지 않고 네모 소재로 쟀습니다.', '자유 곡면이 많아(주물이나 성형품일 수 있음) 네모 소재로 쟀습니다.', '판이나 봉, 같은 모양이 끝까지 이어지는 소재 가운데 어느 것에도 맞지 않아 네모 소재로 쟀습니다.'].map(
    (key, i): Sense => ({ id: `Q${i + 1}`, key, at: [['src/app/quote.ts', key]], mark: 'out', basis: 'shape', why: '부품을 깎을 소재의 꼴 — 화면 칸을 가리키지 않음' }),
  ),
  // 595차: 앞 판과 달라진 부품 — 「모양」은 부품의 형상(갈래는 색 없이 낱말로만 적는다)
  ...(
    [
      ['모양 모름', 'revise', "unknown: '모양 모름'"],
      ['모양 전체', 'revise'],
      ['모양을 견줄 수 없는 부품 {0}종', 'revise', '모양을 견줄 수 없는 부품 ${'],
      ['모양을 견줄 수 없는 부품입니다.', 'revise'],
      ['모양이 바뀌었습니다.', 'revise'],
      ['모양이 바뀐 부품 {0}종', 'revise', '모양이 바뀐 부품 ${fmtCount(k)}종'],
      ['모양이 바뀐 부품 {0}종의 도면에 달라진 곳을 구름과 번호로 두르고, 앞 판의 값을 함께 적었습니다.', 'setjob', '모양이 바뀐 부품 ${'],
    ] as [string, string, string?][]
  ).map(([key, file, at], i): Sense => ({ id: `R${i + 1}`, key, at: [[`src/app/${file}.ts`, at ?? key]], mark: 'out', basis: 'shape', why: '앞 판과 견준 부품의 형상 — 화면 칸을 가리키지 않음' })),
  // 617차: 전에 만든 부품 찾기 — 부품의 좌우 · 둥근 면 · 모양은 견준 부품의 것이고, 겹쳐 보기는 누른 줄의 답이다
  ...(
    [
      ['거울 짝(좌우가 바뀐 것)', 'madeask'],
      ['크기와 좌우가 다른 것', 'madeask'],
      ['둥근 면을 삼각형으로 나눠 적은 것이라 같은지 가릴 수 없습니다.', 'madeask'],
      ['모양은 면마다 거리를 재어 견줍니다. 재질과 치수 · 공차는 파일에 적힌 것만 견주고, 거칠기 · 열처리 · 표면 처리는 읽지 않습니다.', 'madeask'],
      ['줄을 누르면 지금 부품 위에 겹쳐 봅니다. 다른 것은 「전에 만든 것 → 지금 부품」의 차례로 적습니다.', 'madeview'],
      ['지금 부품 위에 겹쳐 봅니다', 'madeview'],
    ] as [string, string][]
  ).map(([key, file], i): Sense => ({ id: `M${i + 1}`, key, at: [[`src/app/${file}.ts`, key]], mark: 'out', basis: 'shape', why: '견준 부품의 형상과 3D에 겹치는 일 — 화면 칸을 가리키지 않음' })),
  // 593차: 체결 부품 표 — 볼트와 봉의 꼴, 길이를 재는 자리
  ...([['둥근머리 볼트', '둥근머리 볼트'], ['둥근머리 볼트 {0}', '둥근머리 볼트'], ['끝에 공구 홈이 있는 둥근 봉인데 나사 구멍에 들어 있지 않음'], ['두 부품의 구멍에 끼운 둥근 봉이라 핀인지 축인지 모름'], ['턱이 진 둥근 봉의 가는 데가 나사의 골지름과 같아 스터드 볼트인지 축인지 모름']] as const).map(
    ([key, at], i): Sense => ({ id: `B${i + 1}`, key, at: [['src/app/fastwords.ts', at ?? key]], mark: 'out', basis: 'shape', why: '볼트와 봉의 꼴 이름 — 화면 칸을 가리키지 않음' }),
  ),
  ...['조이는 두께는 머리 밑에서 첫 너트나 나사 구멍의 입구까지이고, 접시머리는 머리 위에서 잽니다. 조이는 두께와 물린 길이, 나온 길이를 더하면 볼트의 길이입니다.'].map(
    (key): Sense => ({ id: 'B9', key, at: [['src/app/fastview.ts', key], ['src/app/fastpaper.ts', key]], mark: 'out', basis: 'shape', why: '볼트에서 길이를 재는 자리 — 화면 칸을 가리키지 않음' }),
  ),
  // 625차: 정보를 지운 STEP — 부품의 모양을 옮긴다는 말
  ...['담을 부품의 모양과 자리, 색만 원본에서 옮기고 나머지는 새로 적습니다. 만든 사람 · 회사 · 날짜 · 프로그램 · 원래 파일 이름 · 설명 · 속성 · 재료 · PMI · 레이어와 파일이 숨긴 형상은 담지 않습니다. 하위 조립은 풀어 한 층으로 놓습니다.', '속을 완전히 감추지는 못합니다. 남긴 부품의 모양은 원본 그대로라 구멍과 빈자리에서 속을 짐작할 수 있고, 부품을 뺀 자리는 비어 보입니다.'].map(
    (key, i): Sense => ({ id: `X${i + 1}`, key, at: [['src/app/scrubview.ts', key]], mark: 'out', basis: 'shape', why: '부품의 모양 — 화면 칸을 가리키지 않음' }),
  ),
];

/** src 코드 줄(주석 줄 밖 — 첫 글자가 * 나 / 가 아닌 줄)에서 그물에 걸리는 줄 */
function srcHits(src: [string, string][]): [file: string, line: string][] {
  return src.flatMap(([f, t]) =>
    t.split('\n').flatMap((l): [string, string][] => {
      const m = /^\s*[^*/\s]/.exec(l);
      return m && SRC_NET.test(l.slice(m[0].length)) ? [[f, l]] : [];
    }),
  );
}

describe('감각 특성 — 자리·모양·색·소리 낱말이 든 안내 원문(WCAG 1.3.3, 250차)', () => {
  // STEP STL 변환 쪽 안내 넷(C1~C4 — 모형 곡면)을 더해 18 → 22·셈 밖 13 → 17. 501차 화면 이동 메뉴 둘(A19·A20)로 24·셈 밖 19·보기 6
  it('네 사전 열쇠 가운데 그물에 걸리는 원문 = 감사 표(언어마다 같음), 실패 판정 0', () => {
    const keys = SENSE.map((r) => r.key).sort();
    expect(new Set(keys).size).toBe(SENSE.length);
    expect(new Set(SENSE.map((r) => r.id)).size).toBe(SENSE.length);
    for (const [lang, cat] of CATALOGS) {
      expect(Object.keys(cat).filter((k) => KEY_NET.test(k)).sort(), lang).toEqual(keys);
      for (const r of SENSE) expect(cat[r.key], `${lang} ${r.id}`).toBeTruthy();
    }
    expect(SENSE.filter((r) => r.mark === 'fail').map((r) => r.id)).toEqual([]);
  });

  it('줄마다 원문 자리(src·코어 원문)에 그 글이 있고, 통과 줄은 보이는 이름의 낱말이 원문과 이름 원문에 함께 든다', () => {
    for (const r of SENSE) {
      expect(r.at.length, r.id).toBeGreaterThan(0);
      for (const [file, text] of r.at) expect(textOf(file), `${r.id} ${file}`).toContain(text);
      if (r.mark === 'pass') {
        expect(r.basis === 'name' || r.basis === 'region', r.id).toBe(true);
        expect(r.names?.length ?? 0, r.id).toBeGreaterThan(0);
        for (const n of r.names ?? []) {
          expect(r.key, `${r.id} ${n.word}`).toContain(n.word);
          expect(n.text, `${r.id} ${n.word}`).toContain(n.word);
          expect(textOf(n.file), `${r.id} ${n.file}`).toContain(n.text);
        }
      } else expect(r.names, r.id).toBeUndefined();
      expect(r.why.length, r.id).toBeGreaterThan(0);
    }
  });

  // 501차: toolbar.ts 화면 이동 메뉴 줄 둘(A19·A20)로 13 → 15
  it('src 코드 줄의 그물 줄 108 = 표의 앱 원문 줄(줄마다 표 원문 하나 이상, 그물에 걸리는 앱 원문마다 줄 하나 이상), 정적 쪽·사이트 정보는 0', () => {
    const hits = srcHits(SRC);
    expect(hits.length).toBe(108);
    const appAt = SENSE.flatMap((r) => r.at.filter(([f]) => f.startsWith('src/')).map(([f, t]): [string, string, string] => [r.id, f, t]));
    for (const [f, l] of hits) expect(appAt.some(([, af, t]) => af === f && l.includes(t)), `${f}: ${l.trim()}`).toBe(true);
    for (const [id, f, t] of appAt) if (SRC_NET.test(t)) expect(hits.some(([hf, l]) => hf === f && l.includes(t)), `${id} ${f}`).toBe(true);
    expect(new Set(hits.map(([f]) => f))).toEqual(new Set([APP, DRAW, 'src/app/drillask.ts', 'src/app/drillview.ts', 'src/app/foldask.ts', 'src/app/foldview.ts', 'src/app/flatjob.ts', 'src/app/nestask.ts', 'src/app/nestpaper.ts', 'src/app/nestview.ts', 'src/app/packask.ts', 'src/app/packpaper.ts', 'src/app/packview.ts', 'src/app/cutlist.ts', 'src/app/quote.ts', 'src/app/revise.ts', 'src/app/scrubview.ts', 'src/app/setjob.ts', 'src/app/fastwords.ts', 'src/app/fastview.ts', 'src/app/fastpaper.ts', 'src/app/comparepaper.ts', 'src/app/compareview.ts', 'src/app/infoview.ts', 'src/app/madeask.ts', 'src/app/madeview.ts', 'src/app/holesheet.ts', 'src/app/holetable.ts', 'src/app/holesview.ts', PDFDLG, 'src/app/projectrun.ts', 'src/app/sectionview.ts', KEYSNAP, MEASURE, PANEL, PROPS, RESIZE, TOOLBAR, 'src/app/torchpaper.ts']));
    for (const f of ['index.html', 'site/metadata.json']) expect(KEY_NET.test(read(f).replace(/<!--[\s\S]*?-->/g, '')), f).toBe(false);
  });

  it('셈이 비지 않음 — 그물은 자리·모양·색만으로 부르는 글을 잡고 기하의 「위」·「단위」 꼴은 거르며, 표 밖 원문·주석 밖 줄을 잡는다', () => {
    for (const s of ['오른쪽 위 버튼을 누르세요', '아래 띠에서 값을 고치십시오', '빨간 칸을 누르십시오', '동그란 아이콘을 누르십시오', '왼쪽의 목록', '위의 칸'])
      expect(KEY_NET.test(s), s).toBe(true);
    for (const s of ['면 위 점', '단위 {0}', '하위 조립', '범위 크기', 'X축 위', '부품 색 구분']) expect(KEY_NET.test(s), s).toBe(false);
    const fake: [string, string][] = [
      ['src/app/x.ts', "  // 오른쪽 위 주석\n   * 아래 띠 주석\n  h('p', {}, '오른쪽 위 단추를 누르십시오'),\n  title: `아래 띠에서 고르십시오`,"],
    ];
    expect(srcHits(fake).map(([, l]) => l.trim())).toEqual(["h('p', {}, '오른쪽 위 단추를 누르십시오'),", 'title: `아래 띠에서 고르십시오`,']);
  });
});

// ───────────────────────── (나) CSS 차례·자리 규칙 ─────────────────────────

const CSS = read('src/app/styles.css');
/** 스타일시트 규칙(주석 뺌 — 감싼 @media 머리·선택자 낱낱·선언 이름과 값 — focusobscured240 꼴) */
function blocksOf(css: string): { media: string | null; sels: string[]; decl: [string, string][] }[] {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out: { media: string | null; sels: string[]; decl: [string, string][] }[] = [];
  const stack: { head: string; from: number }[] = [];
  let last = 0;
  for (const m of text.matchAll(/[{}]/g)) {
    const i = m.index ?? 0;
    if (m[0] === '{') stack.push({ head: text.slice(last, i).trim(), from: i + 1 });
    else {
      const b = stack.pop();
      if (b && !b.head.startsWith('@'))
        out.push({
          media: stack.find((s) => s.head.startsWith('@media'))?.head ?? null,
          sels: b.head.split(',').map((s) => s.replace(/\s+/g, ' ').trim()),
          decl: text
            .slice(b.from, i)
            .split(';')
            .map((d) => d.trim())
            .filter(Boolean)
            .map((d): [string, string] => [d.slice(0, d.indexOf(':')).trim(), d.slice(d.indexOf(':') + 1).trim()]),
        });
    }
    last = i + 1;
  }
  return out;
}
/** 차례·자리를 바꾸는 선언(리드 grep 꼴을 선언 이름으로 — `border:`·`.vgrid-row` 같은 글자 겹침은 빠진다) */
const ORDER_PROP = /^(?:order|grid-area|grid-row|grid-column|grid-(?:row|column)-(?:start|end)|grid-template-areas)$/;
const moves = (p: string, v: string): boolean => ORDER_PROP.test(p) || /-reverse\b/.test(v) || (p === 'position' && /^(?:absolute|fixed)\b/.test(v));
/** `미디어(없으면 —) ⟩ 선택자 ⟩ 선언` 줄 */
function seqDecls(css: string): string[] {
  return blocksOf(css).flatMap((b) => b.decl.filter(([p, v]) => moves(p, v)).map(([p, v]) => `${b.media ?? '—'} ⟩ ${b.sels.join(', ')} ⟩ ${p}: ${v}`));
}

const M760 = '@media (max-width: 759.98px)';
const MPHONE = '@media (max-width: 759.98px), (pointer: coarse) and (max-height: 499.98px)';
const MSHEET = '@media (pointer: coarse) and (max-width: 759.98px)';
const TREE_GRID = '.prop-group:has(> .tree-tools > .tree-more-btn)';
/** 보기(3D 보기 section) 자식 DOM 차례(329차: 알림 칸이 측정 띠 앞 — 보이는 위아래 차례, navorder329) */
const VIEW_DOM: [string, string] = [APP, 'this.hostEl, this.aimLayer, this.startEl, this.busyEl, this.dropEl, topBars, this.toasts, this.measureBar)'];
const TREE_DOM: [string, string] = [PANEL, "section('모델 트리', search, filterInfo, tools, this.tree?.el ?? null, more)"];
const EXPLODE_DOM: [string, string] = [APP, 'this.explodeOpts,\n      explodeOff,\n    );'];

interface Seq {
  id: string;
  media: string | null;
  sel: string;
  decl: string;
  mark: Mark;
  /** DOM 차례 근거 원문(통과 줄은 하나 이상) */
  dom?: [file: string, text: string][];
  why: string;
}
const HIDDEN_LABEL = '숨긴 이름(1px·clip — 화면 자리 없음, 이름은 그대로 읽힘)';
const SEQ: Seq[] = [
  { id: 'S1', media: M760, sel: '.measure-bar.measuring .mb-text', decl: 'order: 3', mark: 'pass', dom: [[APP, "this.measureKindSeg, this.measureText, this.measureHoverEl, h('div', { class: 'mb-acts' }"]], why: '휴대폰 측정 띠: 글 칸(aria-live, Tab 칸 없음)만 둘째 줄 — DOM 종류 → 글 → 단추 = 넓은 화면 차례' },
  { id: 'S2', media: M760, sel: '.section-slider', decl: 'order: 9', mark: 'pass', dom: [[SECT, "icon('section', 16), axes, this.faceTag, this.slider, value, this.flipBtn, props, add, dxf, close)"]], why: '휴대폰 단면 막대: 밀대만 둘째 줄 — 밀대와 숫자 칸은 같은 값, DOM = 넓은 화면 차례' },
  { id: 'S3', media: MSHEET, sel: `${TREE_GRID} > *`, decl: 'grid-column: 1 / -1', mark: 'pass', dom: [TREE_DOM], why: '시트 모델 트리 묶음: 거르기 결과 수(글)와 ⋯ 단추만 자리 바뀜 — Tab(거르기 칸 → ⋯ → 나무) 화면 그대로' },
  // 505차: 격자 칸은 거르기 칸을 감싼 search 랜드마크(.tree-find — 안의 label.tree-search 그대로)
  { id: 'S4', media: MSHEET, sel: `${TREE_GRID} > .tree-find`, decl: 'grid-column: 1', mark: 'pass', dom: [TREE_DOM], why: '거르기 칸 왼쪽 칸(같은 줄)' },
  { id: 'S5', media: MSHEET, sel: `${TREE_GRID} > .tree-tools`, decl: 'grid-column: 2', mark: 'pass', dom: [TREE_DOM], why: '⋯ 단추를 거르기 칸 옆 — DOM에서도 거르기 칸 뒤' },
  { id: 'S6', media: MSHEET, sel: `${TREE_GRID} > .tree-tools`, decl: 'grid-row: 2', mark: 'pass', dom: [TREE_DOM], why: '〃' },
  { id: 'S7', media: null, sel: '.dlg-hint', decl: 'grid-column: 1 / -1', mark: 'pass', dom: [[DIALOG, "h('span', { class: 'dlg-label' }, label), sel, hint ? h('span', { class: 'dlg-hint', id }, hint) : null)"]], why: '대화 상자 줄 풀이를 다음 줄 전체 폭 — 넓이만(자리 바꿈 없음)' },
  { id: 'S8', media: null, sel: '.explode-bar > .icon-btn', decl: 'order: 1', mark: 'pass', dom: [EXPLODE_DOM], why: '분해 끄기 단추를 맨 뒤 — DOM에서도 맨 뒤' },
  { id: 'S9', media: MPHONE, sel: '.explode-opts', decl: 'order: 2', mark: 'pass', dom: [EXPLODE_DOM], why: '휴대폰 분해 막대: 갈래 묶음 둘째 줄, 끄기는 윗줄 끝 — 홀로 서는 단추, DOM = 넓은 화면 차례' },
  { id: 'S12', media: '@media (min-width: 360px) and (max-width: 599.98px)', sel: '.section-bar .icon-btn', decl: 'order: 10', mark: 'pass', dom: [[SECT, "icon('section', 16), axes, this.faceTag, this.slider, value, this.flipBtn, props, add, dxf, close)"]], why: '546차 휴대폰 단면 「뒤집기」: 밀대 줄의 끄기 앞 — DOM에서도 끄기 바로 앞(둘은 같은 10)' },
  { id: 'S10', media: M760, sel: '.section-dxf, .section-bar > .icon-btn:last-child', decl: 'order: 10', mark: 'pass', dom: [[SECT, "icon('section', 16), axes, this.faceTag, this.slider, value, this.flipBtn, props, add, dxf, close)"]], why: '543차 휴대폰 단면 끄기: 밀대 줄 끝 — DOM에서도 막대 맨 끝. 559차 「DXF」는 DOM에서도 바로 그 앞' },
  { id: 'S11', media: MPHONE, sel: '.explode-axes, .explode-tweak, .explode-steps', decl: 'order: 1', mark: 'pass', dom: [['src/app/explodebar.ts', "this.els = [seg, axes, this.stage, tw, h('div', { class: 'seg explode-steps' }, list)];"]], why: '544차 휴대폰 분해 갈래: 단계 글(Tab 칸 없음)만 방식 단추 옆으로 — 단추 묶음 차례는 DOM 그대로' },
  { id: 'S13', media: null, sel: '.cmp-row small', decl: 'grid-column: 2 / -1', mark: 'pass', dom: [['src/app/compareview.ts', "h('small', {}, ...rowDetails(x, host.fmt, this.mm)"]], why: '566차 견주기 목록 줄의 세부: 갈래 · 이름 아래 둘째 줄 — DOM에서도 그 뒤(줄 하나가 단추라 Tab 하나)' },
  { id: 'S14', media: null, sel: '.cut-more', decl: 'grid-column: 2 / -1', mark: 'pass', dom: [['src/app/cutlist.ts', "more.length ? h('div', { class: 'cut-more'"]], why: '575차 도면에 넣을 단면의 줄: 꺾는 자리 칸과 잇기 · 풀기는 이름 · 자리 · 단추 셋 아래 둘째 줄 — DOM에서도 그 뒤' },
  { id: 'S18', media: '@media (max-width: 479.98px)', sel: '.set-told .set-states', decl: 'grid-row: 2', mark: 'pass', dom: [['src/app/drawset.ts', "class: 'set-states'"]], why: '595차 휴대폰 부품 도면의 줄: 바뀐 갈래의 글을 이름 아래 둘째 줄로(개수는 윗줄 끝) — 줄 하나가 이름표 하나라 Tab도 하나, 갈래와 개수는 어느 차례로 읽어도 뜻이 같다' },
  { id: 'S19', media: '@media (max-width: 479.98px)', sel: '.set-told .set-states', decl: 'grid-column: 3 / -1', mark: 'pass', dom: [['src/app/drawset.ts', "class: 'set-states'"]], why: '〃' },
  // 586차: 분해 막대가 열린 동안 단면 막대 · 분해 막대 · 3D 화면이 저마다 한 칸 — 세운 창은 위아래, 낮은 창은 분해 막대가 왼쪽
  { id: 'S15', media: null, sel: '.view:has(.explode-bar:not([hidden])) .section-bar', decl: 'grid-area: cut', mark: 'pass', dom: [[APP, 'this.dropEl.after(bar.el);'], VIEW_DOM], why: '단면 막대는 맨 위 줄 — DOM에서도 위 띠 묶음 앞' },
  { id: 'S16', media: null, sel: '.view:has(.explode-bar:not([hidden])) .top-bars', decl: 'grid-area: dock', mark: 'pass', dom: [VIEW_DOM], why: '위 띠 묶음은 그 아래(낮은 창은 왼쪽) — DOM 단면 막대 뒤·알림과 측정 띠 앞' },
  { id: 'S17', media: null, sel: '.view:has(.explode-bar:not([hidden])) .viewer-host, .view:has(.explode-bar:not([hidden])) .section-handle, .view:has(.explode-bar:not([hidden])) .toasts, .view:has(.explode-bar:not([hidden])) .measure-bar', decl: 'grid-area: model', mark: 'pass', dom: [VIEW_DOM], why: '3D 화면과 거기 얹힌 것은 남은 칸 — 3D 그림판만 DOM이 앞이고(전부터 막대가 그 위쪽에 떠 있던 것과 같은 위아래), 알림 · 측정 띠는 DOM에서도 막대 뒤' },
  { id: 'P1', media: null, sel: '.sr-only', decl: 'position: absolute !important', mark: 'out', why: '화면에서 숨긴 칸' },
  { id: 'P2', media: null, sel: '.viewer-host', decl: 'position: absolute', mark: 'out', dom: [[APP, "this.hostEl = h('div', { class: 'viewer-host' });"], VIEW_DOM], why: '3D 그림판 감싸개(보기 바탕, DOM 첫째) — 안의 뷰 큐브 등은 코어 몫' },
  { id: 'P3', media: null, sel: '.aim-layer', decl: 'position: absolute', mark: 'out', dom: [[APP, "this.aimLayer = h('div', { class: 'aim-layer', 'aria-hidden': 'true' });"]], why: '조준 층(aria-hidden 꾸밈)' },
  { id: 'P4', media: null, sel: '.aim-reticle', decl: 'position: absolute', mark: 'out', dom: [[AIM, "el.className = 'aim-reticle';"]], why: '조준 십자선(조준 층 안 — 꾸밈)' },
  { id: 'P5', media: null, sel: '.start', decl: 'position: absolute', mark: 'pass', dom: [VIEW_DOM], why: '시작 화면(보기 가운데 — 보기 본문, 문서가 없을 때만)' },
  { id: 'P6', media: null, sel: '.busy', decl: 'position: absolute', mark: 'pass', dom: [VIEW_DOM], why: '여는 중 카드(보기 가운데)' },
  { id: 'P7', media: null, sel: '.drop-hint', decl: 'position: absolute', mark: 'out', dom: [[APP, "this.dropEl = h('div', { class: 'drop-hint', hidden: true, 'aria-hidden': 'true' }"]], why: '끌어 놓기 안내(끄는 동안 — aria-hidden)' },
  { id: 'P8', media: null, sel: '.section-bar', decl: 'position: absolute', mark: 'pass', dom: [[APP, 'this.dropEl.after(bar.el);'], VIEW_DOM], why: '단면 막대(왼쪽 위) — DOM 끌어 놓기 안내 뒤·위 띠 묶음 앞' },
  // 329차(WCAG 3.2.3·2.4.3 — navorder329): 250차는 「DOM 끝이 알림 영역 관례」로 셈 밖이었다 — 측정 띠가 보이면 알림은 늘 그 위에 떠 Tab이 아래 띠 → 위 알림으로 거슬러, 측정 띠 앞으로 옮겨 통과
  { id: 'P9', media: null, sel: '.toasts', decl: 'position: absolute', mark: 'pass', dom: [[APP, "this.toasts = h('div', { class: 'toasts', 'aria-live': 'polite' });"], VIEW_DOM], why: '알림 칸(아래 가운데 — 측정 띠가 보이면 그 위) — DOM 위 띠 묶음 뒤·측정 띠 앞(aria-live 알림은 자리와 상관없이 읽힘)' },
  { id: 'P10', media: null, sel: '.measure-bar', decl: 'position: absolute', mark: 'pass', dom: [VIEW_DOM], why: '측정 띠(아래) — DOM 위 띠 묶음·알림 칸 뒤(3D 보기 끝)' },
  { id: 'P11', media: null, sel: '.panel-resizer', decl: 'position: absolute', mark: 'pass', dom: [[APP, 'this.panel.el.prepend(this.resizer.el);']], why: '패널 크기 손잡이(패널 왼쪽·위 끝) — DOM 패널 첫째' },
  { id: 'P12', media: null, sel: '.panel-resizer::after', decl: 'position: absolute', mark: 'out', why: '손잡이 줄 그림(꾸밈)' },
  { id: 'P13', media: null, sel: '.vlist > *', decl: 'position: absolute', mark: 'pass', dom: [[TREE, 'this.list.insertBefore(el, k < have.length ? this.shown.get(have[k]!)! : null);']], why: '가상 목록 줄(top = 차례 × 줄 높이) — DOM에 차례대로 끼움' },
  { id: 'P14', media: null, sel: '.menu', decl: 'position: fixed', mark: 'pass', dom: [[MENU, 'document.body.append(el);'], [MENU, "(usable.find((b) => b.classList.contains('checked')) ?? usable[0])?.focus({ preventScroll: true });"]], why: '떠 있는 메뉴(body 끝) — 열면 초점이 메뉴로, Tab·Esc 닫으면 연 단추로(246차)' },
  { id: 'P15', media: '@media (max-width: 1100px)', sel: '.title-actions .btn.link .btn-label', decl: 'position: absolute', mark: 'out', why: HIDDEN_LABEL },
  { id: 'P16', media: '@media (max-width: 1269.98px)', sel: '.toolbar .btn-label', decl: 'position: absolute', mark: 'out', why: HIDDEN_LABEL },
  { id: 'P17', media: '@media (max-width: 1329.98px)', sel: ':lang(zh) .toolbar .btn-label', decl: 'position: absolute', mark: 'out', why: HIDDEN_LABEL },
  { id: 'P18', media: '@media (max-width: 1579.98px)', sel: ':lang(en) .toolbar .btn-label, :lang(ja) .toolbar .btn-label', decl: 'position: absolute', mark: 'out', why: HIDDEN_LABEL },
  { id: 'P19', media: '@media (max-width: 1799.98px)', sel: ':lang(de) .toolbar .btn-label', decl: 'position: absolute', mark: 'out', why: HIDDEN_LABEL },
  { id: 'P20', media: M760, sel: '.title-actions .btn:not(.primary) .btn-label', decl: 'position: absolute', mark: 'out', why: HIDDEN_LABEL },
  { id: 'P21', media: MPHONE, sel: '.toolbar .btn-label', decl: 'position: absolute', mark: 'out', why: HIDDEN_LABEL },
  { id: 'P22', media: null, sel: '.language-control-floating', decl: 'position: fixed', mark: 'pass', dom: [[I18N, "const host = root.querySelector('.titlebar, .topbar, header');"]], why: '언어 단추 — 앱은 제목 막대 안(떠 있는 꼴은 제목 막대가 없을 때만)' },
  { id: 'P23', media: null, sel: '.language-list', decl: 'position: fixed', mark: 'pass', dom: [[KIT_LANGMENU, 'document.body.append(menu);'], [KIT_LANGMENU, 'items[Math.max(0, index)]?.focus();']], why: '언어 목록(사이트 키트 — body 끝) — 열면 초점이 목록으로' },
  { id: 'P24', media: '@media (max-width: 767px)', sel: '.titlebar .title-actions .btn-label', decl: 'position: absolute', mark: 'out', why: HIDDEN_LABEL },
  { id: 'P25', media: '@media (pointer: coarse) and (max-width: 420px)', sel: '.brand b', decl: 'position: absolute', mark: 'out', why: HIDDEN_LABEL },
  { id: 'P26', media: '@media (max-width: 374.98px)', sel: '.brand b, .brand > span', decl: 'position: absolute', mark: 'out', why: HIDDEN_LABEL },
  { id: 'P27', media: null, sel: '.top-bars', decl: 'position: absolute', mark: 'pass', dom: [VIEW_DOM], why: '위 띠 묶음(분해·격리 — 위 가운데) — DOM 단면 막대 뒤·측정 띠 앞' },
  { id: 'P28', media: null, sel: '.explode-dist', decl: 'position: absolute', mark: 'out', dom: [[EXTOOL, "'aria-hidden': 'true' }, ...lines.map(row), ...tip)"]], why: '끄는 동안 옮긴 거리(커서 따라감 — aria-hidden 덧그림)' },
  { id: 'P29', media: null, sel: '.section-handle', decl: 'position: absolute', mark: 'out', dom: [[SECT, "this.handle = h('div', { class: 'section-handle', title: '끌어서 단면 옮기기', hidden: true, 'aria-hidden': 'true' });"]], why: '단면 손잡이(3D 자리 따라감 — aria-hidden)' },
  // 320차(WCAG 2.4.1): 쪽 첫 Tab 칸 — 초점 때 제목 막대 왼쪽 위(화면 첫 자리) = DOM 앱 뿌리 맨 앞(bypass320)
  { id: 'P30', media: null, sel: '.skip-link', decl: 'position: absolute', mark: 'pass', dom: [[APP, 'root.replaceChildren(skip, title, this.toolbar.el, workspace, status, this.fileInput);']], why: '건너뛰기 단추(초점 때 왼쪽 위) — DOM 앱 뿌리 맨 앞' },
  { id: 'P31', media: null, sel: '.explode-bar > .icon-btn', decl: 'position: absolute', mark: 'pass', dom: [EXPLODE_DOM], why: '543차 분해 끄기: 첫 줄 오른쪽 끝(닫기 단추의 보통 자리) — 홀로 서는 단추, DOM 맨 끝(휴대폰은 static으로 S9 그대로)' },
];
const seqLine = (r: Seq): string => `${r.media ?? '—'} ⟩ ${r.sel} ⟩ ${r.decl}`;

describe('의미 있는 순서 — 스타일시트의 차례·자리 규칙과 DOM 차례(WCAG 1.3.2, 250차)', () => {
  it('styles.css 차례·자리 선언 = 감사 표(미디어·선택자·선언), 실패 판정·뒤집은 차례(-reverse) 0', () => {
    expect(seqDecls(CSS).sort()).toEqual(SEQ.map(seqLine).sort());
    expect(new Set(SEQ.map((r) => r.id)).size).toBe(SEQ.length);
    expect(SEQ.filter((r) => r.mark === 'fail' || /-reverse/.test(r.decl)).map((r) => r.id)).toEqual([]);
  });

  it('통과 줄은 DOM 차례 근거 원문이 그 파일에 있고, 근거를 둔 셈 밖 줄도 그 원문이 있다', () => {
    for (const r of SEQ) {
      if (r.mark === 'pass') expect(r.dom?.length ?? 0, r.id).toBeGreaterThan(0);
      for (const [file, text] of r.dom ?? []) expect(textOf(file), `${r.id} ${file}`).toContain(text);
      expect(r.why.length, r.id).toBeGreaterThan(0);
    }
  });

  it('셈이 비지 않음 — 선언 가름은 order·grid 자리·-reverse·absolute·fixed를 잡고 border·.vgrid-row·relative·sticky는 거른다', () => {
    const fake = '.a { border: 0; order: 2 } .vgrid-row { display: grid } @media (x) { .b, .c { flex-direction: row-reverse; grid-area: k } } .d { position: relative } .e { position: sticky } .f { position: fixed }';
    expect(seqDecls(fake)).toEqual(['— ⟩ .a ⟩ order: 2', '@media (x) ⟩ .b, .c ⟩ flex-direction: row-reverse', '@media (x) ⟩ .b, .c ⟩ grid-area: k', '— ⟩ .f ⟩ position: fixed']);
  });
});
