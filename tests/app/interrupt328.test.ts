// @vitest-environment jsdom
/**
 * 328차(WCAG 2.2.4 끼어듦 — AAA라 판단 거리, NC 317차와 같은 주제): 화면 낭독기·주의력 장애·인지 장애 사용자는 하던 일 가운데 앱이 스스로 내는
 * 말하기·알림·초점 이동이 끼어들면 하던 자리를 잃는다. 급하지 않은 것이 급한 꼴(상자를 닫고 초점을 옮김)로 끼어든 것만 작게 고쳤다(.runtime/r328 표).
 * - 소스 글: 뒤에서 끝난 일(해석·간섭 검사 워커, 서비스 워커, 그래픽 장치)이 띄우는 알림 자리 표(BACKGROUND — 급함·끄는 길·판정)와 스스로 초점을 주는
 *   자리 수(FOCUS — 파일마다 판정). 새 자리가 생기면 판정해 표에. 4.1.3 알림 칸 자리 표는 288차 liveregion288이 고정한다(다시 만들지 않음).
 * - 실제 앱(StepApp — jsdom, 가짜 Worker가 같은 해석 함수의 진척을 알림마다 따로 보내고, 간섭 검사 워커 알림은 시험이 넣는다):
 *   (나) 읽기 진척·간섭 검사 진척·단면 밀대 끌기·모델 트리 거르기 동안 알림 칸(aria-live·role=status·alert) 듣는 글이 바뀐 수,
 *   (라) 뒤에서 끝난 열기·간섭 검사가 사용자가 옮긴 초점(앱 설정 메뉴·「표시 설정」 상자·거르기 칸)을 빼앗지 않는지, 시작 화면에서 연 문서는 3D 보기로(53차 그대로).
 * 328차에 고친 것: 새 문서를 보일 때(showDoc) 늘 닫던 대화 상자(268차 — 앞 문서로 만든 칸)를 덮개가 뜰 때 열려 있던 것만 — 여는 동안 연 「표시 설정」
 * (곡면 품질 바꾸기 — 177·286차)은 그대로. 판단 거리(둠): 알림 한도(셋)로 빠지는 알림 안 초점(166차 — toast.test가 고정), 작은 파일의 단계 잇달아 읽힘,
 * 160 ms보다 천천히 친 거르기의 글자마다 결과 수.
 * ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 마감 안 조건·DOM 조용함뿐. 18·19번: 파일 끝에 전역·가짜를 되돌리고
 * 앱 시계는 setupFiles(tests/file-end-timers.ts)가 비운다. 12·17번: src/app의 app·panel·panelview·gpucontext와 초점 자리 파일을 소스 글로 읽는다.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog, dialogOpen } from '../../src/app/dialog';
import type { PanelTab } from '../../src/app/doc';
import { stageLabel } from '../../src/app/format';
import { parseStepFile } from '../../src/app/job';
import { closeMenu, menuOpen } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import type { ParseOptions } from '../../src/app/protocol';
import { fake2d, fakeGL } from './fakeview';
import { fastApp } from './idle';

const ROOT = join(__dirname, '../..');
const read = (f: string): string => readFileSync(join(ROOT, f), 'utf8');
/** 줄머리 주석(/** … *\/·//)을 뺀 코드(252차 listeners252·288차 liveregion288과 같은 꼴) */
const codeOf = (t: string): string => t.replace(/^\s*\/\*[\s\S]*?\*\//gm, '').replace(/^\s*\/\/.*$/gm, '');
const norm = (s: string | null | undefined): string => (s ?? '').replace(/\s+/g, ' ').trim();

// ───────────────────────── 소스 글 ─────────────────────────

type Urgency = 'polite' | 'alert';
/**
 * (가)·(다) 사용자가 그 자리에서 누르지 않았는데 뜨는 알림(뒤에서 끝난 일·브라우저 사건): [파일, 코드 조각, 띄우는 것, 급함, 끄는 길, 판정].
 * 알림(toast)은 kind error만 role=alert(긴급), 나머지는 role=status(polite) — 모든 알림에 ✕, 시간 알림은 마우스·초점이 있거나 탭이 숨으면 멈춘다(160·283차)
 */
const BACKGROUND: [string, string, string, Urgency, string, string][] = [
  ['src/app/app.ts', "this.busyStage = h('div', { class: 'busy-stage', role: 'status' })", '해석 워커 단계(읽기 진척)', 'polite', '「취소」·Esc', '판단 거리 — 단계가 바뀔 때만(진척률은 진행 막대 값), 작은 파일은 단계가 잇달아'],
  // 482차: 둘째 인자 !carry — 모달 상자가 열렸으면 상자 안 알림 칸에도 사본(다시 삼각화는 알림 상자 사본 하나만 — dialogsay482)
  ['src/app/app.ts', 'this.say(`${isolateText(name)}을(를) 열었습니다.`, !carry)', '열기 끝', 'polite', '— (한 줄)', '지킴 — 끝날 때 한 번'],
  ['src/app/app.ts', "if (note) this.errorCloses.push(this.toast(note.text, note.kind ?? 'warn', note.ms, note.parts && { label: ADD_PARTS, run: () => this.pickParts() }))", '열기 끝 경고(끊긴 파일 등) · 555차 이은 조립 알림(info)', 'polite', '✕·시간', '지킴'],
  ['src/app/app.ts', "'간섭을 찾지 못했습니다(맞닿음은 간섭으로 치지 않습니다).', n ? 'warn' : 'info')", '간섭 검사 워커가 쌍을 찾음', 'polite', '✕·시간', '지킴 — 진척은 알림 밖(319차)'],
  ['src/app/panel.ts', "this.host.toast?.(['검사하지 못했습니다:', err], 'error', 9000)", '간섭 검사 실패(패널 닫힘)', 'alert', '✕·시간', '지킴 — 하던 일 실패'],
  ['src/app/findgroup.ts', "role: fresh && 'alert'", '끼움 · 체결 부품 찾기 실패 줄(워커 알림 때만 — 591 · 593차)', 'alert', '「결과 지우기」', '지킴 — 하던 일 실패'],
  ['src/app/moldview.ts', "role: bad ? 'alert' : 'status'", '두께와 구배를 재지 못한 줄(워커 알림 때만 alert — 596차)', 'alert', '「결과 지우기」', '지킴 — 하던 일 실패'],
  ['src/app/moveview.ts', "role: bad ? 'alert' : 'status'", '움직여 보기에서 찾지 못한 줄(워커 알림 때만 alert — 597차)', 'alert', '「제자리로 하고 닫기」', '지킴 — 하던 일 실패'],
  ['src/app/holesview.ts', "role: fresh && 'alert'", '구멍 찾기 실패 줄(워커 알림 때만 — 557차)', 'alert', '「결과 지우기」', '지킴 — 하던 일 실패'],
  ['src/app/compareview.ts', "role: failed ? this.fresh && 'alert' : 'status'", '앞 판과 견주기 실패 줄(끝난 때만 — 566차)', 'alert', '「다른 파일 고르기…」·「견주기 끄기」', '지킴 — 하던 일 실패'],
  ['src/app/compareview.ts', "host.toast(['견주지 못했습니다:', ...this.failed], 'error', 9000)", '앞 판과 견주기 실패(탭을 보지 않을 때 — 566차)', 'alert', '✕·시간', '지킴 — 하던 일 실패'],
  ['src/app/compareview.ts', "host.toast(['앞 판과 견주기:', ...this.summary()], 'info', 9000)", '앞 판과 견주기 끝(탭을 보지 않을 때 — 566차)', 'polite', '✕·시간', '지킴 — 진척은 알림 밖'],
  ['src/app/compareview.ts', "`파일로 내보내지 못했습니다: ${failReason(e)}`, 'error', 9000)", '차이 보고서를 만들지 못함(570차)', 'alert', '✕·시간', '지킴 — 하던 일 실패'],
  ['src/app/panelview.ts', "role: fresh && 'alert'", '간섭 검사 실패 줄(워커 알림 때만)', 'alert', '「결과 지우기」', '지킴 — 하던 일 실패'],
  ['src/app/app.ts', 'this.toast(`곡면 품질을 바꿔 다시 삼각화했습니다(삼각형 ${fmtCount(Math.round(tris))}개).`)', '다시 삼각화 끝', 'polite', '✕·시간', '지킴'],
  // 445차: 고른 것이 이 문서에서 풀리지 않은 링크('missing')는 고른 것을 뺀 안내 — 같은 알림 자리·같은 급함
  // 446차: 고른 것 낱말 일부만 풀린 링크('partial')는 일부가 없다는 안내 — 같은 알림 자리·같은 급함
  ['src/app/app.ts', "ok && this.toast(ok === 'missing' ? '주소의 보기(카메라·단면·분해)를 적용했습니다. 링크의 고른 것은 이 문서에 없습니다.' : ok === 'partial' ? '주소의 보기(카메라·단면·고른 것 일부·분해)를 적용했습니다. 링크의 고른 것 가운데 일부는 이 문서에 없습니다.' : '주소의 보기(카메라·단면·고른 것·분해)를 적용했습니다.')", '보기 링크를 다 건 뒤', 'polite', '✕·시간', '지킴'],
  ['src/app/app.ts', 'else this.showError(parts);', '열기 실패', 'alert', '✕·시간(9초)', '지킴 — 하던 일 실패'],
  ['src/app/app.ts', "(m, a, n) => this.toast(n ? [m, n] : m, 'warn', 8000, a)", '조각 받기 실패', 'polite', '✕·「다시 시도」·시간', '지킴'],
  ['src/app/app.ts', "off = this.toast('새 버전이 있습니다.', 'info', 60_000", '새 판(서비스 워커)', 'polite', '✕·「새로 고침」·60초', '지킴 — 판마다 하나(301차)'],
  ['src/app/gpucontext.ts', "close = toast(CONTEXT_LOST_MESSAGE, 'warn', LOST_MS, true)", '그래픽 장치 잃음', 'polite', '✕·되찾으면 닫힘', '지킴'],
  ['src/app/gpucontext.ts', "close = toast(CONTEXT_RESTORED_MESSAGE, 'info', 3500)", '그래픽 장치 되찾음', 'polite', '✕·시간', '지킴'],
];

/** (라) 스스로 초점을 주는 자리(주석 뺀 코드의 `.focus(`) — 파일마다 수와 판정. 뒤에서 끝난 일이 부르는 길은 「숨거나 빠지는 칸 안 초점일 때만」이면 지킴 */
const FOCUS: Record<string, [number, string]> = {
  // 파일 주소로 열기(openurl): 「주소로 열기」 상자의 주소 칸 둘(사용자가 연 상자·사용자가 낸 주소의 까닭 글 뒤 — 뒤에서 끝난 일이 아님)
  // 608차: 조립 자리의 「모두 놓기」와 그 띠의 ✕(둘 다 사용자가 누름 — 누른 단추가 없어져 3D 보기로)
  'src/app/app.ts': [13, '건너뛰기·키보드 고르기·시트 뒤로(사용자), 휴대폰 판정·keepFocus(숨는 칸 안만 — 325차), 덮개 닫힘(덮개 안만 — 189차), 연 뒤(시작 화면 안만 — 53차), 주소로 열기 상자 주소 칸(사용자), 부품 파일을 더해 연 뒤(누른 패널 단추 안만 — 556차), 투영도 메뉴에서 켜고 끈 항목(사용자 — 564차): NC 317차 꼴 없음'],
  'src/app/dom.ts': [2, '빠지는 알림 안 초점만 들어오기 전 자리로(166차) — 한도(셋)로 빠질 때는 판단 거리'],
  'src/app/panel.ts': [5, '간섭 묶음이 빠질 때 그 안만(142차)·탭(사용자)·다시 그린 본문·갈아 끼운 묶음의 같은 칸(53·139차)'],
  'src/app/recent.ts': [1, '다시 그린 목록의 같은 자리 줄(그 안만 — 142·283차)'],
  'src/app/menu.ts': [4, '메뉴 열기·닫기·화살표(사용자)'],
  'src/app/keynav.ts': [2, '화살표(사용자)·숨은 칸 되찾기(그 안만)'],
  'src/app/dialog.ts': [1, '상자를 닫으면 연 단추로'],
  'src/app/explodebar.ts': [3, '숫자 칸(사용자)·띠가 숨을 때 그 안만'],
  'src/app/treeview.ts': [3, '나무 줄·거르기(사용자)·같은 줄 되찾기'],
  'src/app/ctxmenu.ts': [1, '작업 메뉴(사용자)'],
  'src/app/explodetool.ts': [1, '분해 숫자 칸 바로 가기(사용자)'],
  'src/app/fulltext.ts': [1, '「전체 값 보기」를 누른 자리에 연 글 칸(사용자 — 512차)'],
  'src/app/holesview.ts': [1, '구멍 표를 갈아 끼우거나 빠질 때 그 안 초점만 같은 차례 단추 · 도구 단추로(557차)'],
  'src/app/compareview.ts': [3, '누른 단추가 탭과 함께 사라질 때 패널 본문 안(또는 고르기 창이 닫혀 놓친) 초점만 새 탭으로(566차) · 차이 보고서를 시작하고 끝낼 때 그 단추 줄 안에 있던 초점만 바뀐 단추로(570차)'],
  'src/app/cutlist.ts': [1, '도면에 넣을 단면의 차례를 바꾸거나 빼거나 더한 뒤 그 줄의 단추로(사용자가 누른 그 자리 — 574차)'],
  'src/app/findgroup.ts': [2, '끼움 표나 체결 부품 표를 갈아 끼우거나 빠질 때 그 안 초점만 묶음의 단추 · 도구 단추로, 줄을 누르면 다시 그린 그 줄로(사용자가 누른 그 자리 — 591차)'],
  'src/app/drawset.ts': [2, '부품 도면을 그리기 시작하면 숨는 저장 단추에서 멈추는 단추로, 저장하지 못하면 되돌아온 저장 단추로(사용자가 연 상자 안 — 590차)'],
  'src/app/revisefield.ts': [2, '앞 판을 고르면 사라진 고르기 단추에서 멈추는 단추로, 다 읽거나 멈추거나 빼면 그 자리에 선 단추로(사용자가 연 상자 안 — 595차)'],
  'src/app/moldview.ts': [1, '재는 것(두께 · 구배)을 바꾸면 새로 선 그 고르기 칸으로(사용자가 고른 그 자리 — 596차)'],
  'src/app/moldtool.ts': [1, '「결과 지우기」로 묶음이 빠지면 도구 단추로(사용자가 누른 그 자리 — 596차)'],
  'src/app/moveview.ts': [3, '움직임이나 축을 바꾸면 새로 선 그 고르기 칸으로(사용자가 고른 그 자리 — 597차), 「손이 끼일 데 보기」를 누르면 연 칸의 첫 굵기 칸으로(619차), 「이어 움직이기」를 누르면 연 칸의 첫 이음 상자로(620차)'],
  'src/app/linkview.ts': [8, '센 잇수를 칸에 넣으면 「이음 더하기」로(622차). 이음 · 종류 · 가만히 있는 부품을 고르거나, 더할 이음의 부품과 축을 고르거나, 점의 길을 더하고 빼면 다시 그린 그 자리로(사용자가 누른 그 자리 — 620차). 걸리는 데를 더 찾아 줄을 다시 그릴 때는 거기 초점이 있었을 때만 같은 줄로(621차)'],
  'src/app/pinchview.ts': [3, '볼 몸을 더하거나 빼거나 줄을 누르면 다시 그린 그 자리로(사용자가 누른 그 자리 — 619차)'],
  'src/app/movetool.ts': [1, '「제자리로 하고 닫기」로 묶음이 빠지면 도구 단추로(사용자가 누른 그 자리 — 597차)'],
  'src/app/inspectview.ts': [3, '시료를 바꾸면 그 고르기 칸으로, 줄을 빼거나 시료를 더하면 첫 칸으로, 잰 값에서 Enter면 다음 줄로(사용자가 누른 그 자리 — 598차)'],
  'src/app/stackview.ts': [3, '틈을 재는 방향을 바꾸면 다시 선 그 고르기 칸으로(사용자가 누른 그 자리 — 599차), 「줄 더하기」를 누르면 새로 선 그 줄의 이름 칸으로, 칸을 새로 그리면 초점이 있던 그 이름의 단추로(초점이 묶음 안에 있을 때만 — 624차)'],
  'src/app/stacktool.ts': [1, '공차 쌓기를 닫으면 도구 단추로(사용자가 누른 그 자리 — 599차)'],
  'src/app/inspecttool.ts': [1, '검사표를 닫으면 도구 단추로(사용자가 누른 그 자리 — 598차)'],
  'src/app/millview.ts': [2, '한계를 바꾸거나 줄을 펴 목록을 다시 그리면 같은 차례의 단추로(604차), 달라진 것만 보기는 다시 선 그 상자로(605차) — 사용자가 누른 그 자리'],
  'src/app/printview.ts': [3, '자세를 고르면 다시 그린 같은 단추로, 원래 자리로 보기는 보던 자세의 단추로, 목록을 다시 그리면 같은 차례의 단추로(사용자가 누른 그 자리 — 605차)'],
  'src/app/nestview.ts': [4, '앉히기를 멈추면 숨는 단추에서 다시 켜진 「앉히기」로, 배치를 다시 그리면 누른 그 단추로(사용자가 누른 그 자리 — 606차). 608차: 원판의 크기를 더하거나 빼면 그 줄의 첫 칸이나 더하는 단추로(사용자가 누른 그 자리)'],
  'src/app/foldview.ts': [1, '차례를 손으로 바꾸면 다시 그린 목록에서 옮긴 걸음의 단추로(사용자가 누른 그 자리 — 607차)'],
  'src/app/wrenchtries.ts': [2, '여러 공구를 견주는 셈이 끝나거나 멈추면 · 치수를 넣거나 제 공구를 남기고 지우면 다시 그린 그 단추로(사용자가 누른 그 자리), 이름이 비었으면 이름 칸으로(613차)'],
  'src/app/wrenchview.ts': [2, '공구를 고르면 다시 그린 줄의 그 단추로(사용자가 누른 그 자리 — 609차), 치수를 되돌리면 다시 그린 그 단추로(610차)'],
  'src/app/boltlenview.ts': [3, '살 수 있는 길이나 「바꾸지 않음」을 바꾸면 다시 그린 그 칸으로(사용자가 누른 그 자리 — 618차). 공구까지 본 답이 뒤에서 오면 그때 초점이 이 목록의 칸에 있을 때만 다시 그린 같은 칸으로(쓰던 글도 그대로 — 620차)'],
  'src/app/torchview.ts': [2, '구간을 고르면 다시 그린 줄의 그 단추로, 치수를 되돌리면 다시 그린 그 단추로(사용자가 누른 그 자리 — 611차)'],
  'src/app/liftview.ts': [3, '걸 자리를 빼거나 찾은 짝을 쓰면 걸 자리를 더하는 단추로(사용자가 누른 단추가 없어짐 — 610차), 걸이와 줄을 처음 값으로 되돌리면 다시 선 첫 칸으로(611차)'],
  'src/app/packtool.ts': [1, '상자에 담기를 닫으면 도구 단추로(사용자가 누른 그 자리 — 614차)'],
  'src/app/packview.ts': [5, '상자를 빼면 상자를 더하는 단추로(누른 단추가 없어짐), 더하면 그 상자의 첫 칸으로, 눕히기 · 얹기를 바꾸거나 상자를 고르거나 넣는 차례를 밟으면 다시 그린 그 자리로(사용자가 누른 그 자리 — 614차)'],
  'src/app/coattool.ts': [1, '칠할 넓이를 닫으면 도구 단추로(사용자가 누른 그 자리 — 615차)'],
  'src/app/coatview.ts': [1, '가리기 · 칠하기 · 나사로 정하기를 바꾸면 다시 그린 그 확인란으로(사용자가 누른 그 자리 — 615차)'],
  'src/app/pulltool.ts': [1, '빼는 차례를 닫으면 도구 단추로(사용자가 누른 그 자리 — 616차)'],
  'src/app/pullview.ts': [3, '걸음을 넘기거나 고르면 다시 그린 그 단추로, 조립 차례로 뒤집으면 그 확인란으로(사용자가 누른 그 자리 — 616차)'],
  'src/app/madetool.ts': [1, '전에 만든 부품 찾기를 닫으면 도구 단추로(사용자가 누른 그 자리 — 617차)'],
  'src/app/madeview.ts': [4, '다시 그린 묶음에서 초점이 있던 그 단추로(그 안에 초점이 있었을 때만), 요약을 지우면 그 확인란으로 · 멈추면 찾기로(사용자가 누른 그 자리 — 617차)'],
  'src/app/draintool.ts': [1, '액이 고이는 데를 닫으면 도구 단추로(사용자가 누른 그 자리 — 612차)'],
  'src/app/hosetool.ts': [1, '호스와 케이블을 닫으면 도구 단추로(사용자가 누른 그 자리 — 626차)'],
  'src/app/hoseview.ts': [2, '끝이나 지나갈 데를 바꿔 칸을 새로 그리면 누르던 이름의 단추로, 답이 와 줄의 목록을 다시 그리면 거기 있던 초점만 같은 줄로(다른 칸에 있으면 두고 감 — 626차)'],
  'src/app/gearpane.ts': [1, '모듈과 압력각을 고르거나 넣어 그 칸을 새로 그리면 쓰던 그 칸으로(630차)'],
  'src/app/oringpane.ts': [2, '「O링 자리로 셈하기」를 켜거나 꺼 그 줄의 칸을 새로 그리면 누르던 그 상자로(629차), 「넣은 값 지우기」를 눌러 모두 새로 그리면 그 단추로(630차)'],
  'src/app/wiresview.ts': [2, '끝의 이름이나 표가 바뀌어 그 칸들을 새로 그리면 거기 있던 초점만 같은 칸으로, 답을 다시 그리면 누르던 가닥이나 토막으로(다른 데 있으면 두고 감 — 628차)'],
  'src/app/hosemoveview.ts': [1, '붙잡은 데나 둔 길이가 바뀌어 그 칸들을 새로 그리면 거기 있던 초점만 같은 칸으로(다른 데 있으면 두고 감 — 627차)'],
  'src/app/lifttool.ts': [1, '들어 올릴 때를 닫으면 도구 단추로(사용자가 누른 그 자리 — 610차)'],
  'src/app/weldview.ts': [1, '정한 것을 바꿔 목록을 다시 그리면 같은 차례의 칸으로(사용자가 누른 그 자리 — 603차)'],
  'src/app/quoteview.ts': [1, '앞 판을 고르거나 빼서 견적의 창을 다시 그릴 때 「앞 판」 칸의 단추로(사용자가 누른 그 자리 — 595차)'],
  'src/app/scrubview.ts': [2, '보이지 않는 부품을 찾고 나면 첫 상자로(누른 단추가 꺼졌다가 켜진다 — 626차). 정보를 지운 STEP을 만들어 확인하고 나면 저장 단추로 — 누른 단추가 꺼져 초점이 나가 있을 때만, 그사이 다른 칸으로 옮겨 갔으면 두고 감(625차)'],
  'src/app/stepview.ts': [2, '조립 차례를 고치면 고친 단계의 단추로, 목록을 닫으면 고른 탭으로(사용자가 누른 그 자리 — 587차)'],
  'src/app/sectionview.ts': [1, '단면 성질 묶음을 다시 그릴 때 그 안 초점만 같은 차례 칸으로(560차)'],
  'src/app/panelview.ts': [2, '긴 목록 「N줄 더 보기」를 누른 뒤 새로 보인 첫 줄(사용자 — 511차)·간섭 쌍 목록 ↑↓(사용자 — 548차)'],
};

describe('328차 소스 글: 뒤에서 뜨는 알림 자리(가)·(다), 스스로 초점을 주는 자리(라), 고침 줄', () => {
  it('뒤에서 뜨는 알림 자리가 모두 그 파일 코드에 있고, alert는 하던 일 실패뿐 — assertive 0', () => {
    const bad: string[] = [];
    for (const [f, snip, what, urgency, , verdict] of BACKGROUND) {
      if (!codeOf(read(f)).includes(snip)) bad.push(`${f}: 「${what}」 자리 「${snip.slice(0, 50)}…」 없음 — 바뀌었으면 급함·끄는 길을 다시 판정해 표에`);
      const alertish = /'error'|showError|'alert'/.test(snip);
      if (alertish !== (urgency === 'alert')) bad.push(`${f}: 「${what}」 급함 ${urgency}가 코드와 다름`);
      if (urgency === 'alert' && !verdict.includes('실패')) bad.push(`${f}: 「${what}」 alert인데 실패가 아님 — 급하지 않은 끼어듦`);
    }
    const src = readdirSync(join(ROOT, 'src/app')).filter((f) => f.endsWith('.ts'));
    for (const f of src) if (/assertive/.test(codeOf(read(`src/app/${f}`)))) bad.push(`src/app/${f}: assertive — 데이터를 잃는 일만 긴급(role=alert 알림)`);
    const n = (u: Urgency) => BACKGROUND.filter(([, , , x]) => x === u).length;
    expect([bad, n('polite'), n('alert')], bad.join('\n')).toEqual([[], 11, 10]);
  });

  it('스스로 초점을 주는 자리 수가 파일마다 표(FOCUS)와 같다 — 새 자리는 뒤에서 끝난 일이 부르는지 판정해 표에', () => {
    const got: Record<string, number> = {};
    for (const f of readdirSync(join(ROOT, 'src/app')).filter((x) => x.endsWith('.ts')).sort()) {
      const k = (codeOf(read(`src/app/${f}`)).match(/\.focus\(/g) ?? []).length;
      if (k) got[`src/app/${f}`] = k;
    }
    const want = Object.fromEntries(Object.entries(FOCUS).map(([f, [k]]) => [f, k]));
    const bad = Object.keys({ ...got, ...want })
      .filter((f) => got[f] !== want[f])
      .map((f) => `${f}: .focus( ${got[f] ?? 0}곳 — 표 ${want[f] ?? 0}곳`);
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('고침 줄(328차): 덮개가 뜰 때 대화 상자가 열려 있었는지를 load가 재어 showDoc이 그때 연 상자만 닫는다', () => {
    // 557차: 부품 파일을 더한 새 문서(상태를 이어 가는 갈래)도 닫는다 1 → 2
    const app = codeOf(read('src/app/app.ts'));
    expect([app.includes('const dlg = dialogOpen();'), app.includes('this.showDoc(doc, more ? this.ent!.addedTo(carry, doc) : carry, dlg, more);'), app.includes('if (dlg) closeDialog();'), app.split('closeDialog();').length - 1]).toEqual([true, true, true, 2]);
  });
});

// ───────────────────────── 실제 앱 ─────────────────────────

/** 해석 차례를 멈추는 문(여는 동안에 할 일을 넣으려고) */
const gate = { on: false, held: [] as (() => void)[] };
/** 가짜 해석 워커가 보낸 진척 알림 */
const sent = { progress: 0, stages: [] as string[] };
/** 간섭 검사 워커(시험이 알림을 넣는다) */
const checks: { w: FakeWorker; id: number }[] = [];

/** 해석 워커 대신(같은 해석 함수 — abbr327 꼴). 진척은 진짜 워커처럼 알림마다 따로(setTimeout 0 — 차례 그대로) */
class FakeWorker {
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  terminated = false;
  say(data: unknown): void {
    if (!this.terminated) this.onmessage?.({ data });
  }
  postMessage(m: { id: number; type: string; name?: string; bytes?: ArrayBuffer; options?: ParseOptions }): void {
    const later = (data: unknown): void => void setTimeout(() => this.say(data), 0);
    if (m.type === 'parse') {
      const go = (): void =>
        void setTimeout(
          () =>
            void parseStepFile(
              m.name!,
              m.bytes!,
              (fraction, stage) => {
                sent.progress++;
                sent.stages.push(stage);
                later({ id: m.id, type: 'progress', fraction, stage });
              },
              m.options,
            ).then(
              (result) => {
                packSceneNormals(result.scene);
                later({ id: m.id, type: 'done', result });
              },
              (e: unknown) => later({ id: m.id, type: 'error', message: String(e) }),
            ),
          0,
        );
      if (gate.on) gate.held.push(go);
      else go();
    } else if (m.type === 'interference') checks.push({ w: this, id: m.id });
    else if (m.type === 'surfaces') later({ id: m.id, type: 'surfaces', data: null });
    else if (m.type === 'props') later({ id: m.id, type: 'props', results: [], done: 0, total: 0, finished: true, timedOut: 0, ms: 0 });
  }
  terminate(): void {
    this.terminated = true;
  }
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;
const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0));
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
let fast: ReturnType<typeof fastApp>;
/** 앱이 할 일이 없을 때까지(idle.ts) */
const settle = (): Promise<void> => fast.settle();
/** 조건을 마감(10 s) 안에서 기다린다(ci-guard 13번) */
async function until(what: string, ok: () => boolean): Promise<void> {
  const end = Date.now() + 10_000;
  while (!ok()) {
    if (Date.now() > end) throw new Error(`기다림 끝: ${what}`);
    await sleep(5);
  }
}

/** 알림 칸(바깥 칸 — 안쪽 칸은 바깥 칸 글의 더함) */
const LIVE = '[aria-live]:not([aria-live="off"]), [role="status"], [role="alert"]';
/** 화면 낭독기가 듣는 글: 칸이나 조상이 숨었으면 null, 아니면 aria-hidden·숨은 마디를 뺀 글 */
function heard(el: Element): string | null {
  for (let e: Element | null = el; e; e = e.parentElement) if ((e as HTMLElement).hidden || e.getAttribute('aria-hidden') === 'true') return null;
  const c = el.cloneNode(true) as Element;
  for (const x of c.querySelectorAll('[aria-hidden="true"], [hidden]')) x.remove();
  return norm(c.textContent);
}
const nameOf = (el: Element): string => `${el.parentElement?.classList[0] ?? el.parentElement?.localName}>${el.classList[0] ?? el.localName}`;
interface Said {
  who: string;
  text: string;
}
/** 알림 칸마다 듣는 글이 비지 않은 다른 글로 바뀐 때(= 읽힘)를 모은다(288차 Watch 꼴 — 문서 전체) */
class Watch {
  private readonly said: Said[] = [];
  private readonly last = new Map<Element, string | null>();
  private readonly mo = new MutationObserver(() => this.sample());
  constructor() {
    this.mo.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
    this.sample(true);
  }
  sample(quiet = false): void {
    this.mo.takeRecords();
    for (const el of [...document.querySelectorAll(LIVE)].filter((x) => !x.parentElement?.closest(LIVE))) {
      const now = heard(el);
      if (now === (this.last.get(el) ?? null)) continue;
      this.last.set(el, now);
      if (!quiet && now) this.said.push({ who: nameOf(el), text: now });
    }
  }
  take(): Said[] {
    this.sample();
    return this.said.splice(0);
  }
  stop(): void {
    this.mo.disconnect();
  }
}
const show = (s: Said[]): string => s.map((x) => `${x.who} 「${x.text.slice(0, 40)}」`).join(' · ') || '없음';
const where = (el: Element | null): string => (el ? `${el.localName}${el.className ? `.${String(el.className).split(' ')[0]}` : ''} 「${norm(el.textContent).slice(0, 20)}」` : 'null');

/** 시험이 들여다보는 앱 안 */
interface Inner {
  themeBtn: HTMLElement;
  startOpen: HTMLElement;
  viewer: { canvas: HTMLCanvasElement } | null;
  panel: { el: HTMLElement; setTab(t: PanelTab): void };
}

describe('328차 실제 앱: 진척 동안 알림 칸 바뀜(나), 뒤에서 끝난 일이 사용자가 옮긴 초점을 빼앗지 않음(라)', () => {
  let root: HTMLElement;
  let app: StepApp;
  let watch: Watch;
  const inner = (): Inner => app as unknown as Inner;
  const filter = (): HTMLInputElement => inner().panel.el.querySelector<HTMLInputElement>('.tree-filter')!;
  const saved = { worker: g.Worker, getContext: HTMLCanvasElement.prototype.getContext, rect: Element.prototype.getBoundingClientRect, ro: g.ResizeObserver, mm: g.matchMedia };
  /** 표에 적을 셈(메시지에 함께) */
  const counts: string[] = [];
  /** 해석 문을 연다(멈춘 해석을 모두 보낸다) */
  const release = (): void => {
    gate.on = false;
    for (const go of gate.held.splice(0)) go();
  };

  beforeAll(async () => {
    fast = fastApp();
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(abbr327과 같은 목록)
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
    watch = new Watch();
  });

  afterAll(() => {
    // 표(.runtime/r328 (나))에 적을 셈 — 통과한 실행에서도 남게(inp300·listeners252 꼴의 한 줄)
    console.info(`328차 셈 — ${counts.join(' / ')}`);
    release();
    watch?.stop();
    closeMenu();
    closeDialog();
    app?.clearInterference();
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

  it('(나)·(라) 시작 화면에서 연 첫 문서: 읽기 진척 동안 알림 칸은 단계가 바뀔 때만·끝에 「열었습니다」 한 번, 초점은 숨는 시작 화면에서 3D 보기로', async () => {
    const bad: string[] = [];
    inner().startOpen.focus();
    if (document.activeElement !== inner().startOpen) bad.push('시험 차림: 시작 화면 「파일 열기」에 초점이 가지 않음');
    watch.take();
    sent.progress = 0;
    sent.stages = [];
    if (!(await app.openSample())) throw new Error('예제가 열리지 않음');
    await settle();
    const said = watch.take();
    const stages = said.filter((s) => s.who.endsWith('>busy-stage')).map((s) => s.text);
    const opened = said.filter((s) => /열었습니다\.$/.test(s.text));
    const other = said.filter((s) => !s.who.endsWith('>busy-stage') && !/열었습니다\.$/.test(s.text));
    const labels = ['파일 읽는 중', ...sent.stages.map(stageLabel), '화면에 올리는 중'].filter((l, i, a) => l !== a[i - 1]);
    counts.push(`읽기 진척: 워커 진척 알림 ${sent.progress}번(단계 ${labels.length}) → 단계 칸 ${stages.length}번 [${stages.join(' → ')}] + 「열었습니다」 ${opened.length}번 + 그 밖 ${other.length}`);
    if (!sent.progress) bad.push('시험 차림: 가짜 워커가 진척을 보내지 않음');
    if (stages.length > labels.length) bad.push(`단계 칸이 단계 수(${labels.length})보다 많이 읽힘: ${stages.length}`);
    if (stages.some((t, i) => t === stages[i - 1])) bad.push(`같은 단계를 잇달아 다시 읽음: ${stages.join(' → ')}`);
    if (opened.length !== 1) bad.push(`「열었습니다」 ${opened.length}번(끝날 때 한 번이어야)`);
    if (other.length) bad.push(`여는 동안 다른 알림 칸이 읽힘: ${show(other)}`);
    if (document.activeElement !== inner().viewer?.canvas) bad.push(`시작 화면에서 연 문서의 초점이 3D 보기가 아님: ${where(document.activeElement)}`);
    expect(bad, `${bad.join('\n')}\n${counts.join('\n')}`).toEqual([]);
  }, 20_000);

  it('(라) 여는 동안 연 앱 설정 메뉴: 뒤에서 끝난 열기가 메뉴를 닫거나 초점을 옮기지 않는다', async () => {
    const bad: string[] = [];
    gate.on = true;
    try {
      const p = app.openSample();
      await until('해석 요청', () => gate.held.length === 1);
      inner().themeBtn.click();
      const at = document.activeElement;
      if (!menuOpen() || !at?.closest('.menu')) bad.push(`시험 차림: 앱 설정 메뉴가 열리지 않음(초점 ${where(at)})`);
      release();
      if (!(await p)) bad.push('둘째 열기가 끝나지 않음');
      await settle();
      if (!menuOpen()) bad.push('뒤에서 끝난 열기가 여는 동안 연 메뉴를 닫음');
      if (document.activeElement !== at) bad.push(`뒤에서 끝난 열기가 초점을 ${where(at)}에서 ${where(document.activeElement)}로 옮김`);
    } finally {
      release();
      closeMenu();
    }
    expect(bad, bad.join('\n')).toEqual([]);
  }, 20_000);

  // 덮개가 뜰 때(열기 전) 열려 있던 상자를 새 문서를 보일 때 닫는 268차 길은 dragdrop268 K22·dragdrop290 Q5가 그대로 지킨다(여기서 다시 열지 않음 — 시험 시간)
  it('(라) 여는 동안 연 「표시 설정」은 뒤에서 끝난 열기가 닫지 않고 초점도 그대로(328차 고침)', async () => {
    const bad: string[] = [];
    gate.on = true;
    try {
      const p = app.openSample();
      await until('해석 요청', () => gate.held.length === 1);
      app.showDisplaySettings();
      const sel = document.querySelector<HTMLSelectElement>('dialog select');
      sel?.focus();
      if (!dialogOpen() || !sel || document.activeElement !== sel) bad.push('시험 차림: 「표시 설정」 상자 칸에 초점이 가지 않음');
      release();
      if (!(await p)) bad.push('셋째 열기가 끝나지 않음');
      await settle();
      if (!dialogOpen() || !sel?.isConnected) bad.push('뒤에서 끝난 열기가 여는 동안 연 「표시 설정」을 닫음(268차 닫기가 여는 동안 연 상자까지)');
      if (document.activeElement !== sel) bad.push(`뒤에서 끝난 열기가 초점을 상자 칸에서 ${where(document.activeElement)}로 옮김`);
    } finally {
      release();
      closeDialog();
    }
    expect(bad, bad.join('\n')).toEqual([]);
  }, 20_000);

  it('(나)·(라) 간섭 검사 진척(워커 알림 30번): 알림 칸 바뀜 0, 쌍이 오면 알림 하나·끝 0 — 거르기 칸에 둔 초점 그대로', async () => {
    const bad: string[] = [];
    inner().panel.setTab('tree');
    await settle();
    filter().focus();
    watch.take();
    app.runInterference();
    await settle();
    const c = checks.at(-1);
    if (!c) throw new Error('간섭 검사 워커가 요청을 받지 않음');
    const start = watch.take();
    for (let i = 1; i <= 30; i++) {
      c.w.say({ id: c.id, type: 'progress', done: i, total: 30 });
      await tick();
    }
    await settle();
    const during = watch.take();
    c.w.say({ id: c.id, type: 'pairs', result: { pairs: [], tested: 3, ms: 1 } });
    await settle();
    const pairs = watch.take();
    c.w.say({ id: c.id, type: 'done', result: { pairs: [], tested: 3, ms: 1, volumes: { done: 0, left: 0, ms: 0 } } });
    await settle();
    const done = watch.take();
    counts.push(`간섭 검사: 시작 ${start.length} · 진척 30번 동안 ${during.length} · 쌍 ${pairs.length}(${show(pairs)}) · 끝 ${done.length}`);
    if (start.length || during.length) bad.push(`검사 시작·진척 동안 알림 칸이 읽힘: ${show([...start, ...during])}`);
    if (pairs.length !== 1) bad.push(`쌍이 왔을 때 알림 ${pairs.length}번(한 번이어야): ${show(pairs)}`);
    if (done.length) bad.push(`끝(겹친 부피)에 또 알림: ${show(done)}`);
    if (!document.activeElement?.classList.contains('tree-filter')) bad.push(`뒤에서 끝난 간섭 검사가 초점을 거르기 칸에서 ${where(document.activeElement)}로 옮김`);
    app.clearInterference();
    await settle();
    expect(bad, `${bad.join('\n')}\n${counts.join('\n')}`).toEqual([]);
  }, 20_000);

  it('(나) 단면 밀대 끌기(input 30번): 알림 칸 바뀜 0(위치는 밀대 aria-valuetext — 물어볼 때만)', async () => {
    app.setSectionAxis('x');
    await settle();
    const slider = root.querySelector<HTMLInputElement>('.section-slider');
    if (!slider) throw new Error('단면 밀대가 없음');
    watch.take();
    for (let i = 1; i <= 30; i++) {
      slider.value = String(300 + i * 10);
      slider.dispatchEvent(new Event('input', { bubbles: true }));
      await tick();
    }
    await settle();
    const said = watch.take();
    counts.push(`단면 밀대: input 30번 → 알림 칸 ${said.length}번`);
    app.setSectionAxis(null);
    await settle();
    expect([said.length, show(said)]).toEqual([0, '없음']);
  }, 20_000);

  it('(나) 모델 트리 거르기: 160 ms 안에 잇달아 친 네 글자는 멈춘 뒤 결과 수 한 번 — 160 ms보다 천천히 친 두 글자는 글자마다(판단 거리 — polite·늦춤 160 ms는 244차가 고정)', async () => {
    const type = (v: string): void => {
      const f = filter();
      f.value = v;
      f.dispatchEvent(new Event('input', { bubbles: true }));
    };
    filter().focus();
    watch.take();
    // 빨리 친 글자는 사이 기다림 없이(부하에 따라 30 ms 잠이 160 ms를 넘어 갈리지 않게)
    for (const v of ['q', 'qz', 'qzx', 'qzxw']) type(v);
    await sleep(170);
    await settle();
    const fast = watch.take();
    for (const v of ['qzxwa', 'qzxwab']) {
      type(v);
      await sleep(170);
      await settle();
    }
    const slow = watch.take();
    const said = (s: Said[]): number => s.filter((x) => x.who === 'statusbar>sr-only').length;
    counts.push(`거르기: 잇달아 친 네 글자 → ${said(fast)}번, 천천히(170 ms 넘게) 친 두 글자 → ${said(slow)}번`);
    expect([said(fast), fast.length, said(slow), slow.length, document.activeElement?.classList.contains('tree-filter')], `${show(fast)}\n${show(slow)}\n${counts.join('\n')}`).toEqual([1, 1, 2, 2, true]);
  }, 20_000);
});
