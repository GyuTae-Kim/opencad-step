// @vitest-environment jsdom
/**
 * 242차(WCAG 3.3.1 Error Identification·3.3.3 Error Suggestion — 재발 막기): 사용자가 값을 넣는 칸에 받을 수 없는 값을 넣으면
 * (가) 오류가 글로 알려지고(색·모양만이 아니라), (나) 그 칸에 이어지며(aria-invalid·aria-describedby 등), (다) 고칠 길(받는 꼴·범위)이 제안된다.
 * 받지 못한 값을 보이던 값으로 되돌리고 그 값이 칸에 보이면 오류가 아닌 것 — 그때는 되돌렸다는 것이 화면 읽기에도 들리는지(알림 칸 role=status)만 본다.
 * - 표(README 개발 절 242차 문단·.runtime/r242 표): src에서 값을 받는 칸을 만드는 자리(h('input'|'select'|'textarea', …)) 15 — 파일 · 칸 꼴(type·class)마다 판정.
 *   표 밖에 새 칸이 생기면 실패한다(그 칸의 받을 수 없는 값 처리를 보고 표에 더한다). contenteditable·createElement 입력 칸·index.html 입력 칸은 0(textarea는 읽기 전용 하나 — 512차).
 *   오류 글·맞춤 칸은 그 처리 코드가 그대로인지 소스 글로 본다(ci-guard 12번 — 그 줄을 바꾸면 이 시험도).
 * - 242차에 고친 것: 분해 거리 칸(explodebar.ts — 43·45차)은 받지 못한 글을 Enter로 걸면 경고 알림(까닭·받는 꼴)을 내고 칸에 그 글을 그대로 두어(고름) 다시 쳐 넣게 하는데,
 *   칸에는 오류 표시가 없어(aria-invalid·설명 이음 없음) 알림이 5초 뒤 사라지면 칸으로 돌아와도 무엇이 틀렸는지 다시 들을 길이 없었다
 *   → 받지 못한 글이 칸에 남는 동안만 aria-invalid="true" + aria-describedby → 숨은 글 칸(그 알림과 같은 원문 — 있는 사전 열쇠, 번역층이 옮김).
 *   고쳐 쓰면(input)·떠나면(보일 값으로 되돌림)·Esc·맞는 값이면 뗀다. 새 원문 0.
 * - 단면 위치 숫자 칸·밀도 칸(155차)은 보이던 값으로 되돌리고 경고 알림(keynav·physpanel 155차 시험) — 맞춤이라 둠.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Mesh3d, Viewer3d } from 'opencad-viewer3d';
import { Fmt } from '../../src/app/display';
import type { ProductNode, StepDoc } from '../../src/app/doc';
import { h } from '../../src/app/dom';
import { explodePlan, type ExplodeAxis } from '../../src/app/explode';
import { ExplodeControls, ExplodeTweakTool } from '../../src/app/explodebar';
import type { TweakHost } from '../../src/app/explodetool';
import { installLocalization } from '../../src/app/i18n';
import { translate } from '../../site/i18n.mjs';

const ROOT = join(__dirname, '../..');
const LANGS = ['ko', 'en', 'ja', 'zh-CN', 'de'];
const noop = (): void => {};

// ───────────────────────── 표(소스 글) ─────────────────────────

/** 판정: error 받지 못한 글이 칸에 남음(칸에 오류를 잇는다) · revert 보이던 값으로 되돌리고 알림 · any 어떤 값도 받음 · none 받을 수 없는 값을 넣을 길 없음 · out 숨은 파일 칸(값을 치지 않음) */
type Verdict = 'error' | 'revert' | 'any' | 'none' | 'out';
const TABLE: [site: string, verdict: Verdict, what: string][] = [
  // 파일 주소로 열기(openurl): 받지 않는 주소는 글이 칸에 남은 채 aria-invalid + 상자 안 까닭 글(role=alert) 설명, 칸으로 초점(분해 거리 칸과 같은 꼴)
  ['src/app/app.ts input.dlg-input[url]', 'error', '「주소로 열기」 주소 칸 — 받지 않는 주소(빈 값·http·https 밖·다른 사이트 http·사용자 이름·암호)는 aria-invalid + 까닭 글 설명, 상자 그대로'],
  ['src/app/explodebar.ts input.explode-num[text]', 'error', '분해 거리 칸 — 받지 못한 글이 칸에 남는 동안 aria-invalid + 알림 글 설명(242차), 떠나면 되돌림 + 알림'],
  ['src/app/sectionbar.ts input.section-num[number]', 'revert', '단면 위치 숫자 칸 — 빈 칸·읽지 못한 글은 보이던 위치로 되돌리고 경고 알림(155차), 범위 밖 수는 코어가 받는 값'],
  ['src/app/propsview.ts input.dlg-input[number]', 'revert', '밀도 직접 입력 — 0·음수·읽지 못한 글은 보이던 값으로 되돌리고 경고 알림(155차)'],
  ['src/app/cutlist.ts input[number]', 'revert', '이은 단면의 꺾는 자리 — 읽지 못한 글과 이웃한 꺾는 자리를 넘는 수는 까닭 글(role=alert)로 알리고, 떠나면 보이던 값으로 되돌림(575차)'],
  ['src/app/flatview.ts input[number]', 'revert', '판금 전개도의 K 값 · 펼친 길이 · 공제값 — 받지 않는 수는 까닭 글(role=alert)로 알리고 보이던 값으로 되돌림, 비우면 K로(588차)'],
  ['src/app/nestview.ts input.dlg-input[number]', 'revert', '원판에 앉히기의 벌 수 · 사이 · 여유 · 원판의 크기 · 값(606차) — 받지 않는 수는 까닭 글(role=alert)로 알리고 앉히기에 쓰지 않음, 비우면 값은 없음'],
  ['src/app/nestview.ts input[checkbox]', 'none', '원판에 앉히기(606차): 뒤집어 놓아도 되는지(켬·끔)'],
  ['src/app/nestview.ts input[checkbox]', 'none', '원판에 앉히기(606차): 앉힐 부품(켬·끔)'],
  ['src/app/nestview.ts input[checkbox]', 'none', '원판에 앉히기(606차): 결에 직각으로 놓을 부품(켬·끔)'],
  ['src/app/nestview.ts input[number]', 'revert', '배치에서 한 번에 옮기는 거리(606차) — 0보다 크지 않으면 쓰던 거리로 되돌림'],
  ['src/app/nestview.ts select.dlg-select[select]', 'none', '배치에서 옮길 부품(606차) — 그 원판에 놓인 것뿐'],
  ['src/app/foldview.ts input.dlg-input[number]', 'revert', '접는 차례의 공구와 인장 강도(607차) — 받지 않는 수는 까닭 글(role=alert)로 알리고 쓰던 값으로 셈함, 인장 강도는 비울 수 있음'],
  ['src/app/drillview.ts input.dlg-input[number]', 'revert', '드릴 프로그램의 높이 · 공구의 값 · 나사 깊이(608차) — 받지 않는 수는 까닭 글(role=alert)로 알리고 쓰던 값으로 지음, 회전수와 이송은 비면 무엇이 없는지 말하고 짓지 않음'],
  ['src/app/drillview.ts input[checkbox]', 'none', '드릴 프로그램의 센터 · 절삭유 · M29(608차) — 틀린 값이 없다'],
  ['src/app/drillview.ts input[checkbox]', 'none', '드릴 프로그램에 넣을 구멍의 규격(608차) — 틀린 값이 없다'],
  ['src/app/wrenchview.ts input[checkbox]', 'none', '조일 공구(609차): 바로 조일 수 없는 것만 보기(켬·끔). 치수의 칸은 findgroup.ts의 것'],
  ['src/app/boltlenview.ts input.dlg-input[text]', 'error', '살 수 있는 길이들(618차) — 읽지 못한 토막을 칸 밑에 적고(role=alert) 셈하지 않음. 한계의 수 칸은 findgroup.ts의 것'],
  ['src/app/boltlenview.ts input[checkbox]', 'none', '볼트 종류 줄이기(618차): 이 줄의 볼트를 바꾸지 않음(켬·끔)'],
  ['src/app/boltlenview.ts input[checkbox]', 'none', '볼트 종류 줄이기(620차): 바꾸면 공구가 나빠지는 길이는 빼고 고르기(켬·끔)'],
  ['src/app/linkview.ts input[checkbox]', 'none', '이어 움직이기(620차): 이음으로 쓸지, 가만히 있는 부품인지(켬·끔)'],
  ['src/app/linkview.ts select.dlg-select[select]', 'none', '이어 움직이기(620차): 이음의 종류(목록에서만)'],
  ['src/app/pinchview.ts input.dlg-input[text]', 'none', '손이 끼일 데(619차): 볼 몸의 이름(아무 글이나 · 40자까지). 굵기와 틈의 수 칸은 findgroup.ts의 것'],
  ['src/app/pinchview.ts input[checkbox]', 'none', '손이 끼일 데(619차): 밖에서 들어올 수 있는 데만 보기(켬·끔)'],
  ['src/app/torchview.ts input[checkbox]', 'none', '용접 토치(611차): 끝까지 댈 수 없는 것만 보기 · 3D에 색으로 보이기(켬·끔). 치수와 각의 칸은 findgroup.ts의 것'],
  ['src/app/packview.ts input[checkbox]', 'none', '상자에 담기(614차): 눕혀도 되는지 · 위에 얹어도 되는지(켬·끔). 상자와 완충의 수 칸은 findgroup.ts의 것'],
  ['src/app/coatview.ts input[checkbox]', 'none', '칠할 넓이(615차): 가릴 것 · 가리기 · 칠하기 · 나사로 정하기 · 3D의 색 · 견적에 쓰기(켬·끔). 틈과 두께의 수 칸은 findgroup.ts의 것'],
  ['src/app/pullview.ts input[checkbox]', 'none', '이 부품을 빼려면(616차): 조립 차례로 보기(켬·끔). 옆으로 남길 틈의 수 칸은 findgroup.ts의 것'],
  ['src/app/madeview.ts input[checkbox]', 'none', '전에 만든 부품 찾기(617차): 읽은 요약을 남길지(켬·끔). 거리의 수 칸은 findgroup.ts, 파일 칸은 infoview.ts의 것'],
  ['src/app/wiresview.ts input.dlg-input[text]', 'error', '여러 가닥의 배선: 끝의 이름 — 비우면 까닭을 적고 전의 이름을 지킴(628차)'],
  ['src/app/wiresview.ts input.dlg-input[text]', 'error', '여러 가닥의 배선: 더할 가닥의 이름 · 바깥 지름 · 굽힘 반지름 — 수로 읽지 못하면 까닭을 적고 더하지 않음(628차)'],
  ['src/app/wiresview.ts textarea[textarea]', 'error', '가닥의 표(628차) — 읽지 못한 줄이 있으면 줄의 번호와 까닭을 적고, 적은 글은 그대로 두고 답은 내지 않음'],
  ['src/app/oringpane.ts input[checkbox]', 'none', 'O링 자리(629차): 한쪽으로 쏠릴 수 있음 · O링 자리로 셈하기(켬·끔)'],
  ['src/app/oringpane.ts input.dlg-input[text]', 'error', 'O링 자리의 공차(629차) — 읽지 못하거나 한쪽뿐이면 까닭을 적고 앞의 것을 그대로 씀. 범위와 크기의 칸은 findgroup.ts의 것'],
  ['src/app/hoseview.ts input.dlg-input[text]', 'any', '호스와 케이블의 줄 이름 — 어떤 글도 받음(비우면 「줄 1」, 626차). 지름 · 길이 · 여유의 칸은 findgroup.ts의 것'],
  ['src/app/liftview.ts input[checkbox]', 'none', '들어 올릴 때(610차): 매달린 자세를 3D에 겹쳐 보기(켬·끔). 무게 · 길이 · 한도의 칸은 findgroup.ts의 것'],
  ['src/app/fastview.ts input[checkbox]', 'none', '살펴볼 것만 보기(켬·끔, 593차)'],
  ['src/app/findgroup.ts input.dlg-input[number]', 'error', '끼움 표와 체결 부품 표(593차)의 한계 셋씩 — 받지 않는 수는 까닭 글(role=alert)로 알리고 앞의 한계를 그대로 씀, 비우면 가리지 않음(591차)'],
  ['src/app/bendview.ts input[checkbox]', 'none', '벤딩 표(602차): 3D에 번호 보이기 · 뒤 끝에서부터 읽기 · 첫 끝에서 재기(켬·끔)'],
  ['src/app/millview.ts input[checkbox]', 'none', '깎기 표(605차): 앞 판에서 달라진 것만 보기(켬·끔)'],
  ['src/app/printview.ts select.dlg-select[select]', 'none', '3D 프린트 표(605차): 앞세울 것 — 고를 수 있는 셋뿐. 조건과 판의 칸은 findgroup.ts의 것'],
  ['src/app/millview.ts input[checkbox]', 'none', '깎기 표(604차): 3D에 깎는 방향의 색과 화살 보이기(켬·끔). 한계 칸은 findgroup.ts의 것'],
  ['src/app/weldview.ts input[checkbox]', 'none', '용접 표(603차): 줄마다의 「용접함」 · 3D에 이음의 번호와 선 보이기(켬·끔). 다리 길이 · 토막 · 값의 칸은 findgroup.ts의 것'],
  ['src/app/weldview.ts select.dlg-select[select]', 'none', '용접할 쪽(그 이음에 있는 쪽 가운데 고르기, 603차)'],
  ['src/app/fitsview.ts input[checkbox]', 'none', '한계를 벗어난 것만 보기(켬·끔, 591차)'],
  ['src/app/moldview.ts select.dlg-select[select]', 'none', '두께와 구배의 재는 것 · 재는 법 · 빼는 방향(정한 것 가운데 고르기, 596차). 한계 칸은 findgroup.ts의 것'],
  ['src/app/moveview.ts input.dlg-input[number]', 'any', '움직여 보기의 지금 각 · 길이(597차) — 범위 밖이면 가장 가까운 끝, 읽지 못한 글은 지금 값으로 되돌림. 범위 칸은 findgroup.ts의 것'],
  ['src/app/moveview.ts input[checkbox]', 'none', '함께 움직일 부품(켬, 597차)'],
  ['src/app/moveview.ts input.move-slider[range]', 'none', '움직이는 막대(범위 안의 값뿐, 597차)'],
  ['src/app/moveview.ts select.dlg-select[select]', 'none', '움직임 · 축(정한 것 가운데 고르기, 597차)'],
  ['src/app/wrenchtries.ts input.dlg-input[text]', 'error', '제 공구의 이름(613차) — 비었으면 칸 밑에 까닭을 적고 남기지 않음'],
  ['src/app/wrenchtries.ts select.dlg-select[select]', 'none', '어느 공구로 남길지(이 볼트들의 맞변에 맞는 것 가운데 고르기, 613차)'],
  ['src/app/stackview.ts input.dlg-input[text]', 'error', '공차 쌓기(599차): 공차 · 잰 값 · 요구하는 틈 — 읽지 못한 글이면 그 칸 밑에 까닭을 적고 전의 값을 지킴(적은 글은 칸에 그대로)'],
  ['src/app/stackview.ts input.dlg-input[text]', 'error', '기억할 사슬의 이름(600차) — 비었으면 칸 밑에 까닭을 적고 기억하지 않음'],
  ['src/app/stackview.ts input.dlg-input[text]', 'any', '직접 넣은 줄의 이름(624차) — 어떤 글도 받음(표와 그림에 그대로 적는다)'],
  ['src/app/stackview.ts select.dlg-select[select]', 'none', '파일의 치수와 형상이 다를 때 셈할 값(둘 가운데 고르기, 고르기 전에는 답을 비움 — 624차)'],
  ['src/app/stackview.ts input[checkbox]', 'none', '3D에 화살표 보이기(600차)'],
  ['src/app/stackview.ts input[checkbox]', 'none', '제곱합으로 셈한 범위도 보기 · 두 축을 곧게 잰 거리에 붙은 공차(599차) · 조립하면 맞닿는 것으로 셈하기(624차)'],
  ['src/app/stackview.ts select.dlg-select[select]', 'none', '검사표의 시료(있는 것 가운데 고르기, 600차)'],
  ['src/app/stackview.ts select.dlg-select[select]', 'none', '틈을 재는 방향(정한 것 가운데 고르기, 599차)'],
  ['src/app/inspectview.ts input.dlg-input[text]', 'error', '검사표(598차): 공차 칸은 읽지 못한 글이면 칸 밑에 까닭을 적고 전의 공차를 지킴, 잰 값 칸은 적은 글을 그대로 두고 판정에 「읽지 못함」으로 적음, 공칭은 까닭을 적음, 나머지(이름 · 판 · 사람 · 날짜)는 어떤 글이든'],
  ['src/app/inspectview.ts input[checkbox]', 'none', '3D에 번호 보이기(598차)'],
  ['src/app/inspectview.ts select.dlg-select[select]', 'none', '시료 · 그림 놓기(정한 것 가운데 고르기, 598차)'],
  ['src/app/inspectview.ts textarea[textarea]', 'error', '일반 공차의 표(598차) — 읽지 못한 줄이 있으면 그 줄의 번호와 까닭을 칸 밑에 적고 전의 표를 지킴'],
  ['src/app/quoteview.ts input.dlg-input[number]', 'error', '가공 견적의 값 다섯과 여유 — 음수와 읽지 못한 글은 까닭 글(role=alert)로 알리고 앞의 값을 그대로 씀, 비우면 값 없음(592차)'],
  ['src/app/quoteview.ts input[checkbox]', 'none', '견적에 넣을 부품(켬·끔, 592차)'],
  ['src/app/drawset.ts input[checkbox]', 'none', '부품 도면 한 벌에 넣을 부품(켬·끔, 590차)'],
  ['src/app/drawset.ts input.dlg-input[search]', 'any', '부품 도면 한 벌의 부품 찾기 — 어떤 글도 받음(맞는 것이 없으면 「찾는 이름의 부품이 없습니다.」, 590차)'],
  ['src/app/cutlist.ts select[select]', 'none', '단면마다 온단면 · 반단면(목록 안 값만 — 대칭이 아니라 그릴 수 없는 것을 고르면 앞의 값으로 되돌리고 까닭 글, 578차)'],
  ['src/app/scrubview.ts input[checkbox]', 'none', '밖에서 보이지 않는 부품을 뺄지(켬·끔, 626차)'],
  ['src/app/scrubview.ts input.dlg-input[text]', 'any', '정보를 지운 STEP의 새 조립 이름 — 어떤 글도 받음(비우면 assembly. 원본에 있던 글이면 만든 뒤 그렇다고 말함, 625차)'],
  ['src/app/stepview.ts input[text]', 'any', '조립 차례의 「할 일」 — 어떤 글도 받음(그대로 PDF와 분해 막대에 적는다, 587차)'],
  ['src/app/panel.ts input.tree-filter[search]', 'any', '이름 거르기 — 어떤 글도 받음(맞는 마디가 없으면 결과 안내 「맞는 마디가 없습니다.」)'],
  ['src/app/app.ts input.explode-slider[range]', 'none', '분해 정도 밀대(0~100 — 브라우저가 범위 안으로만)'],
  ['src/app/sectionbar.ts input.section-slider[range]', 'none', '단면 위치 밀대(0~1000)'],
  ['src/app/dialog.ts select.dlg-select[select]', 'none', '고르기 칸(selectRow — 표시 설정·그림 저장·속성 탭 재질, 목록 안 값만)'],
  ['src/app/panelview.ts input[checkbox]', 'none', '레이어 보이기(켬·끔)'],
  ['src/app/pmiview.ts input[checkbox]', 'none', '표현 PMI 모두 보이기'],
  ['src/app/pmiview.ts input[checkbox]', 'none', '표현 PMI 줄 보이기'],
  ['src/app/treeview.ts input[checkbox]', 'none', '부품 보이기'],
  ['src/app/holesview.ts input[checkbox]', 'none', '3D에 구멍 번호 표시(켬·끔 — 560차)'],
  ['src/app/compareview.ts input[checkbox]', 'none', '앞 판과 견주기의 보일 갈래(켬·끔 — 566차)'],
  // 512차: 잘린 파일 글의 「전체 값 보기」가 여는 글 칸(fulltext.ts)
  ['src/app/fulltext.ts textarea[textarea]', 'none', '긴 파일 글 전체(읽기 전용 — 고르고 복사만, 넣는 값 없음)'],
  ['src/app/app.ts input[file]', 'out', '파일 열기(숨은 칸 — 열지 못한 파일은 오류 알림)'],
  ['src/app/infoview.ts input[file]', 'out', '앞 판 고르기(숨은 칸 — 열지 못한 파일은 견주기 탭의 오류 줄, 566차)'],
  ['src/app/explodetool.ts input.explode-file[file]', 'out', '손질 불러오기(숨은 칸 — 받지 못한 파일은 경고 알림)'],
];
/** 오류 글·맞춤 칸의 처리 코드(그대로인지) */
const PROOF: [file: string, re: RegExp][] = [
  ['src/app/app.ts', /say\.textContent = OPEN_REFUSED\[t\.reason\];\s*say\.hidden = false;\s*input\.setAttribute\('aria-invalid', 'true'\);\s*input\.setAttribute\('aria-describedby', `\$\{hintId\} \$\{errorId\}`\);/],
  ['src/app/explodebar.ts', /this\.distInput\.setAttribute\('aria-invalid', 'true'\);\s*this\.distInput\.setAttribute\('aria-describedby', this\.distError\.id\)/],
  ['src/app/explodetool.ts', /this\.host\.toast\(msg, 'warn', 5000\);\s*(?:\/\/[^\n]*\n\s*)*this\.field\?\.invalid\?\.\(msg\)/],
  ['src/app/sectionbar.ts', /this\.num\.value = this\.shown;\s*this\.host\.toast\?\.\('단면 위치를 읽지 못했습니다 — 수 하나를 쳐 넣으십시오\.'/],
  ['src/app/propsview.ts', /inp\.value = shown;\s*host\.toast\?\.\('밀도를 바꾸지 않았습니다 — 0보다 큰 수를 쳐 넣으십시오\(g\/cm³\)\.'/],
  ['src/app/flatview.ts', /tell\(refused\(\)\);\s*refresh\(\);\s*num\.value = value\(\);/],
  ['src/app/cutlist.ts', /tell\(why\);[\s\S]{0,400}?num\.value = show\(\);/],
];

function tsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) out.push(...tsFiles(p));
    else if (n.endsWith('.ts')) out.push(p);
  }
  return out;
}
const SOURCES = tsFiles(join(ROOT, 'src')).map((f) => [relative(ROOT, f), readFileSync(f, 'utf8')] as const);

/** 값을 받는 칸을 만드는 자리(파일 · 칸 꼴 — input은 type·class, 속성 묶음은 그 문장 끝 쌍반점까지) */
function fieldSites(): string[] {
  const out: string[] = [];
  for (const [f, t] of SOURCES)
    for (const m of t.matchAll(/\bh\(\s*'(input|select|textarea)'\s*,\s*\{/g)) {
      const attrs = t.slice(m.index, t.indexOf(';', m.index));
      const type = /\btype:\s*'(\w+)'/.exec(attrs)?.[1] ?? m[1];
      const cls = /\bclass:\s*'([\w-]+)'/.exec(attrs)?.[1];
      out.push(`${f} ${m[1]}${cls ? `.${cls}` : ''}[${type}]`);
    }
  return out.sort();
}

describe('242차: 값을 받는 칸 표(소스 글)', () => {
  it('src에서 값을 받는 칸을 만드는 자리가 표와 같다(새 칸이면 받을 수 없는 값 처리를 보고 표에) — 다른 길(contenteditable·createElement·innerHTML·index.html)은 0', () => {
    expect(fieldSites()).toEqual(TABLE.map(([s]) => s).sort());
    const other: string[] = [];
    for (const [f, t] of SOURCES) {
      if (/createElement\(\s*['"](?:input|select|textarea)['"]/.test(t)) other.push(`${f} createElement`);
      if (/contentEditable\s*=|['"]contenteditable['"]\s*:|setAttribute\(\s*['"]contenteditable/.test(t)) other.push(`${f} contenteditable`);
      if (/<(?:input|select|textarea)\b/.test(t)) other.push(`${f} 글 마크업`);
    }
    expect(other).toEqual([]);
    expect(readFileSync(join(ROOT, 'index.html'), 'utf8')).not.toMatch(/<(?:input|select|textarea)\b/i);
    // 셈이 비지 않음: 쳐 넣는 칸 여섯(오류 글 둘 — 파일 주소로 열기 주소 칸 더함·맞춤 셋 — 575차 꺾는 자리 칸 더함·모두 받음 셋 — 587차 할 일 칸 · 590차 부품 찾기 칸 더함, 591차 오류 글에 끼움 표의 한계 칸, 592차 가공 견적의 값 칸, 607차 되돌리는 것에 접는 차례의 공구 칸, 608차 드릴 프로그램의 수 칸, 613차 오류 글에 제 공구의 이름, 624차 모두 받음에 공차 쌓기의 직접 넣은 줄의 이름)
    expect(TABLE.filter(([, v]) => v === 'error' || v === 'revert' || v === 'any').map(([, v]) => v)).toEqual(['error', 'error', 'revert', 'revert', 'revert', 'revert', 'revert', 'revert', 'revert', 'revert', 'error', 'error', 'error', 'error', 'error', 'any', 'error', 'any', 'error', 'error', 'error', 'any', 'error', 'error', 'error', 'any', 'any', 'any', 'any']);
  });

  it('오류 글·맞춤 칸의 처리 코드가 그대로다(분해 거리 칸 aria-invalid·설명, 단면·밀도 칸 되돌림 + 알림)', () => {
    for (const [file, re] of PROOF) expect(readFileSync(join(ROOT, file), 'utf8'), file).toMatch(re);
  });
});

// ───────────────────────── 분해 거리 칸(실제 손질 도구 + 실제 막대, 사건으로) ─────────────────────────

const box = (id: string, c: [number, number, number]): Mesh3d => ({
  id,
  positions: Float32Array.from([c[0] - 1, c[1] - 1, c[2] - 1, c[0] + 1, c[1] + 1, c[2] + 1, c[0] + 1, c[1] - 1, c[2] - 1]),
  indices: Uint32Array.from([0, 1, 2]),
  color: [0.7, 0.7, 0.7, 1],
});
const N = (name: string, meshIds: string[] = [], children: ProductNode[] = []): ProductNode => ({ name, productId: name, meshIds, children });

/** 손질 도구가 알리는 받지 못한 글(explodetool.ts TYPED_HELP·FRESH_HELP·방향 없음·너무 멂 — 있는 사전 열쇠) */
const LINE = '거리를 읽지 못했습니다 — 수 하나를 쳐 넣으십시오(음수는 반대쪽, 25mm처럼 단위를 붙여도 됩니다).';
const FREE = '거리를 읽지 못했습니다 — ΔX; ΔY; ΔZ 세 수를 쳐 넣으십시오.';
const DIR = '아직 끈 방향이 없어 거리 하나로는 옮기지 못합니다 — 성분으로 쳐 넣으십시오.';
const FAR = '너무 멀어 옮기지 않았습니다 — 조립 대각선의 20배까지 옮깁니다.';

/** 문서 하나(부품 a·b, b를 고름)·손질 도구·분해 막대·알림 칸(앱 toast 꼴 — 경고는 role=status, 칸은 aria-live) */
function rig(axis: ExplodeAxis) {
  const meshes = [box('a', [-3, 0, 0]), box('b', [3, 0, 0])];
  const products = [N('R', [], [N('a', ['a']), N('b', ['b'])])];
  const doc = { id: 1, name: 'f.stp', size: 10, scene: { units: 'mm' }, products, vis: { pmiIds: new Set() }, explode: 0.5, selKey: '0/1', items: null, pick: null, body: null } as unknown as StepDoc;
  const plan = explodePlan(meshes, products, 'all', axis);
  const canvas = document.createElement('canvas');
  const viewer = { canvas, getCamera: () => ({ target: [0, 0, 0], distance: 40, yaw: 0, pitch: 0, projection: 'perspective', fovY: 0.7 }) } as unknown as Viewer3d;
  const toasts = h('div', { class: 'toasts', 'aria-live': 'polite' });
  const host = {
    live: () => ({ doc, viewer }),
    opened: () => doc,
    setup: () => ({ mode: 'all', axis, view: null }),
    pick: () => null,
    select: noop,
    plan: () => plan,
    redraw: noop,
    looks: noop,
    toast: (m: string, kind = 'info') => void toasts.append(h('div', { class: `toast ${kind}`, role: kind === 'error' ? 'alert' : 'status' }, h('span', {}, m))),
    menu: noop,
    aim: noop,
    fmt: () => new Fmt('mm'),
  } as unknown as TweakHost;
  const tool = new ExplodeTweakTool(host);
  const bar = new ExplodeControls(noop, noop, tool);
  const root = h('div', {}, toasts, ...bar.els);
  document.body.append(root);
  const input = root.querySelector<HTMLInputElement>('.explode-num')!;
  return {
    root,
    input,
    /** 끌기 없이 고른 것 옮기기 칸을 열고 들어간다(3D 보기에서 Enter — 앱 창 keydown이 손질 도구에 넘기는 길) */
    open: () => expect(tool.key('Enter', canvas)).toBe(true),
    /** 마지막 알림 글 */
    told: () => toasts.lastElementChild?.textContent ?? null,
    plan,
  };
}
const key = (el: HTMLElement, k: string): void => void el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
/** 쳐 넣고 Enter */
const type = (el: HTMLInputElement, s: string): void => {
  el.value = s;
  key(el, 'Enter');
};
/** 칸의 오류 표시: aria-invalid·설명 글(aria-describedby가 가리키는 칸 — 없으면 null, 가리킨 칸이 없으면 '?')·값·초점 */
const state = (el: HTMLInputElement) => {
  const id = el.getAttribute('aria-describedby');
  return { invalid: el.getAttribute('aria-invalid'), said: id ? (document.getElementById(id)?.textContent ?? '?') : null, value: el.value, focused: document.activeElement === el };
};

const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0));
/** 그 언어가 되고 번역층이 가라앉을 때까지(ci-guard 13번 — 시간과 조건, labelname241 꼴) */
async function settle(code: string): Promise<void> {
  const end = Date.now() + 5000;
  while (document.documentElement.lang !== code && Date.now() < end) await tick();
  let changed = false;
  const watch = new MutationObserver(() => (changed = true));
  watch.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
  for (let quiet = 0; quiet < 5 && Date.now() < end; ) {
    changed = false;
    await tick();
    quiet = changed ? 0 : quiet + 1;
  }
  watch.disconnect();
  expect(document.documentElement.lang).toBe(code);
}

beforeAll(async () => {
  // 번역층이 언어를 바꿀 때 받는 사전 조각을 미리(ci-guard 5번 — JSON이라 곁효과 없음)
  await Promise.all([import('../../site/locales/en.json'), import('../../site/locales/ja.json'), import('../../site/locales/zh-CN.json'), import('../../site/locales/de.json')]);
});

afterEach(() => {
  document.body.innerHTML = '';
  history.replaceState(null, '', '/');
});

describe('242차: 분해 거리 칸 — 받지 못한 글이 칸에 남으면 그 칸에 오류를 잇는다(다섯 언어)', () => {
  it.each(LANGS)('%s: Enter로 받지 못한 글 → (가) 경고 알림 글 (나) 칸에 aria-invalid와 같은 글 설명 (다) 그 글이 받는 꼴을 말함, 칸 이름은 그대로', async (code) => {
    const r = rig('x');
    history.replaceState(null, '', `/?lang=${code}`);
    const dispose = await installLocalization(r.root);
    try {
      await settle(code);
      r.open();
      // 칸 이름(끌기 없이 연 빈 칸 — 축 하나)은 그 언어 사전 값 그대로(오류 표시가 이름을 바꾸지 않음)
      const name = code === 'ko' ? '옮길 거리(숫자)' : translate('옮길 거리(숫자)', code);
      type(r.input, 'abc');
      await settle(code);
      const want = code === 'ko' ? LINE : translate(LINE, code);
      // (가) 글로(알림 칸 — status, aria-live)
      expect(r.told()).toBe(want);
      expect(r.root.querySelector('.toasts')!.getAttribute('aria-live')).toBe('polite');
      // (나) 칸에 이음: 받지 못한 글이 칸에 남고(고름 — 다시 쳐 넣게) aria-invalid, 설명 = 그 알림 글(언어마다 같은 사전 값)
      expect(state(r.input)).toEqual({ invalid: 'true', said: want, value: 'abc', focused: true });
      expect([r.input.selectionStart, r.input.selectionEnd]).toEqual([0, 3]);
      expect(r.input.getAttribute('aria-label')).toBe(name);
      // 설명 칸은 숨은 글(보이는 글은 알림 칸) — 화면 읽기 이음만
      expect(document.getElementById(r.input.getAttribute('aria-describedby')!)!.hidden).toBe(true);
      // (다) 고칠 길: 받는 꼴(수 하나·음수·단위)
      expect(LINE).toContain('수 하나를 쳐 넣으십시오');
      if (code !== 'ko') expect(want).not.toMatch(/[가-힣]/);
    } finally {
      dispose();
    }
  });

  it('칸에 남는 동안만 — 고쳐 쓰면(input)·떠나면(보일 값으로 되돌림)·Esc·맞는 값이면 뗀다. 알림 글은 방향마다 받는 꼴(너무 멂·방향 없음·성분 수), 막대마다 따로', () => {
    const r = rig('x');
    r.open();
    expect(state(r.input)).toEqual({ invalid: null, said: null, value: '', focused: true });
    // 너무 멂: 범위(조립 대각선의 20배)를 알린다
    type(r.input, String(Math.ceil(r.plan.size * 20 + 1)));
    expect(state(r.input)).toMatchObject({ invalid: 'true', said: FAR, focused: true });
    expect(r.told()).toBe(FAR);
    // 고쳐 쓰면 뗀다(앞 글의 오류 — 다시 Enter로 건다)
    r.input.value = '9';
    r.input.dispatchEvent(new Event('input', { bubbles: true }));
    expect(state(r.input)).toEqual({ invalid: null, said: null, value: '9', focused: true });
    // 떠나면 보일 값으로 되돌리고 뗀다(되돌린 값이 칸에 보임 — 알림은 이미 나감)
    type(r.input, 'abc');
    expect(state(r.input)).toMatchObject({ invalid: 'true', said: LINE });
    r.input.blur();
    expect(state(r.input)).toEqual({ invalid: null, said: null, value: '', focused: false });
    // Esc: 쳐 넣던 것을 버리고 칸을 떠난다 — 뗀다
    r.open();
    type(r.input, '1;2;3;4');
    expect(state(r.input)).toMatchObject({ invalid: 'true', said: LINE });
    key(r.input, 'Escape');
    expect(state(r.input)).toEqual({ invalid: null, said: null, value: '', focused: false });
    // 맞는 값: 걸고 칸을 떠난다 — 오류 표시 없음
    r.open();
    type(r.input, 'abc');
    type(r.input, '12');
    expect(state(r.input)).toEqual({ invalid: null, said: null, value: '12', focused: false });
    // 사방(끌기 없이 연 빈 칸 — 다른 막대): 수 하나는 방향이 없다고, 개수가 틀리면 세 수를 — 설명은 제 막대의 글 칸(id가 막대마다 하나)
    const f = rig('free');
    f.open();
    type(f.input, '5');
    expect(state(f.input)).toMatchObject({ invalid: 'true', said: DIR, focused: true });
    type(f.input, '1;2');
    expect(state(f.input)).toMatchObject({ invalid: 'true', said: FREE, focused: true });
    expect(f.input.getAttribute('aria-describedby')).not.toBe(r.input.getAttribute('aria-describedby') ?? '');
    expect(state(r.input).invalid).toBeNull();
    // 이 막대도 떠나면 되돌리고 뗀다
    f.input.blur();
    expect(state(f.input)).toEqual({ invalid: null, said: null, value: '', focused: false });
  });
});
