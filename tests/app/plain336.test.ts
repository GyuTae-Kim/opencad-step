// @vitest-environment jsdom
/**
 * 336차(쉬운 말·날 오류 글 감사 — WCAG 3.1.2 부분 언어(AA)는 고침, 3.1.5 읽기 수준(AAA)은 판단 거리, NC 325차와 같은 주제 — 재발 막기):
 * 앱이 보이는 오류 글에 브라우저·엔진이 낸 날 영어 예외 문구(err.message·String(e) — NotReadableError·TypeError·SecurityError·zlib 글·워커 ErrorEvent 글)가
 * 화면 언어 글 마디에 lang 없이 섞이면 화면 낭독기가 영어를 화면 언어 발음으로 읽는다. 날 글은 진단에 쓰여 지우지 않고 lang="en" 파일 글 마디(ftext — 번역하지 않음·
 * 방향 가둠)로 감싼다(warnparts.ts warningNodes(w, true)). 한국어 틀 끝 자리(「그림을 저장하지 못했습니다: {0}」 등 — 사전 넷 모두 끝)의 날 글은 앞 글을 FSI로 끝내
 * 번역층이 그 자리를 갇힌 값으로 끼운다(i18n.ts uiTranslate). 새 원문 0.
 * - 1부 소스 글: src/app의 오류 값 잇는 줄 표(SITES — README 개발 336차 표, 24줄·8파일 — 보임 16·값 만들기 6·셈 밖 2). 새 자리는 판정과 함께 표에 적어야 통과.
 * - 2부 조각: 날 글 꼴(통째·틀 끝)·날 글이 아닌 꼴(한국어 끝·가둔 파일 이름·숫자)·틀 끝 자리가 네 사전 모두 끝이고 FSI를 단 앞 글이 그 틀로 옮겨지는지.
 * - 3부 실제 앱(StepApp — jsdom, 실제 코어·가짜 WebGL2, 해석·검사는 가짜 Worker, 번역층은 main.ts 차례): 한국어 화면에서 앞부분 읽기 실패·해석 워커 날 글·압축 풀기
 *   날 글 꼬리(오류 알림·시작 화면 오류 칸), 간섭 검사 날 글(제품 탭 줄·패널을 닫으면 알림 상자), 독일어 화면으로 바꿔 간섭 줄·그림 저장·내보내기·워커 날 글 —
 *   날 글이 lang="en" 마디 하나에 그대로 있고 그 밖 글에 섞이지 않으며 원문(그 언어)이 있는지(어긴 것 목록 전체를 메시지로).
 * ci-guard 5번: 앱이 기다리지 않고 받는 조각·사전은 beforeAll에서 먼저. 13번: 기다림은 마감 안 조건·DOM 조용함. 18·19번: 파일 끝에 전역·가짜를 되돌리고
 * 앱 시계는 setupFiles(tests/file-end-timers.ts)가 비운다. 15번: FSI·PDI는 String.fromCharCode로.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { catalogs, translate } from '../../site/i18n.mjs';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { errorText, failReason, friendlyError, type ParseOptions } from '../../src/app/protocol';
import { sampleStepText } from '../../src/app/sample';
import { warningNodes } from '../../src/app/warnparts';
import { fake2d, fakeGL } from './fakeview';
import { fastApp } from './idle';

const ROOT = join(__dirname, '../..');
const FSI = String.fromCharCode(0x2068);
const PDI = String.fromCharCode(0x2069);
/** 파일 이름 방향 가둠(ftext.ts isolateText) */
const I = (s: string): string => FSI + s + PDI;
/** 어긴 것 목록을 한 번에(비어야 통과) */
const none = (bad: string[]): void => expect(bad, `어긴 것 ${bad.length}:\n${bad.join('\n')}`).toEqual([]);

// ───────────────────────── 1부 소스 글: 오류 값 잇는 줄 표 ─────────────────────────

/** 오류 값을 잇는 꼴(err.message·String(e)·statusText·오류 글 도우미·간섭 오류 값) — 주석 줄은 셈 밖 */
const JOIN = /errorText\(|failReason\(|friendlyError\(|\b(?:e|err|error|ev|m)\.message\b|String\((?:e|err|error)\)|\.statusText\b|\berror\.name\b|\$\{(?:e|err|error)\}|\bst\.error\b|, err\]/;
type Kind = '보임' | '값' | '셈 밖';
/** 표(README 개발 336차): 파일 · 줄을 가리는 조각 · 갈래 · 보이는 자리(조건) · 판정 */
const SITES: [file: string, snippet: string, kind: Kind, where: string][] = [
  ['app.ts', '}: 파일을 읽지 못했습니다.`, friendlyError(errorText(e))', '보임', '오류 알림·시작 화면 오류 칸 — STEP 이름이 아닌 파일의 앞부분 읽기 실패(NotReadableError)'],
  ['app.ts', '파일을 열지 못했습니다.`, friendlyError(errorText(e), shown)', '보임', '오류 알림·시작 화면 오류 칸 — 읽기·해석·압축·워커 실패(client.ts 넷이 이 길 · 464차: 해석 뒤 올리기 단계 표시 shown)'],
  ['app.ts', '함께 고른 파일을 읽지 못했습니다.`, friendlyError(errorText(e))', '보임', '오류 알림·시작 화면 오류 칸 — 함께 고른 파일에서 조립 찾기·묶기 실패(메모리·4 GB 넘음 — 555차)'],
  ['app.ts', 'error: failReason(e) }', '보임', '간섭 줄·알림 상자 — 검사 워커를 만들지 못함(356차: failReason — 내부 꼴은 「모름」)'],
  ['app.ts', 'error: message ? failReason(message)', '보임', '간섭 줄·알림 상자 — 워커 ErrorEvent 글(메모리 꼴이 아니면 그대로)'],
  ['app.ts', 'error: failReason(m.message)', '보임', '간섭 줄·알림 상자 — 검사 오류 응답'],
  ['app.ts', 'fail(ev.message)', '보임', '간섭 — 워커 ErrorEvent 글을 위 줄로'],
  ['app.ts', 'fail(errorText(e));', '보임', '간섭 — 요청 복제 실패를 위 줄로'],
  ['app.ts', '그림을 저장하지 못했습니다: ${failReason(e)}', '보임', '오류 알림 — 그림 저장 틀 끝 자리'],
  ['app.ts', '파일로 내보내지 못했습니다: ${failReason(e)}`;', '보임', '오류 알림 — 내보내기 틀 끝 자리'],
  ['client.ts', 'new Error(String(e))', '보임', '열기 실패 길 — 해석 요청 보내기 실패'],
  ['client.ts', 'return broken(m.message)', '보임', '열기 실패 길 — 워커 id 0 오류'],
  ['client.ts', 'p.reject(new Error(m.message))', '보임', '열기 실패 길 — 해석 오류 응답(엔진·압축 글)'],
  ['client.ts', "'message' in ev ? ev.message", '보임', '열기 실패 길 — 워커 ErrorEvent 글'],
  ['explodetool.ts', "파일로 내보내지 못했습니다: ${failReason(e)}`, 'error'", '보임', '오류 알림 — 분해 손질 내보내기 틀 끝 자리'],
  ['panel.ts', "['검사하지 못했습니다:', err]", '보임', '간섭 알림 상자(패널 닫힘·다른 탭)'],
  ['panelview.ts', "'검사하지 못했습니다:')", '보임', '간섭 줄(제품 탭)'],
  ['flatview.ts', 'fail(m.message ? failReason(m.message) : gone)', '보임', '판금 전개도의 대화 상자 — 워커 안 오류(588차)'],
  ['flatview.ts', "fail('message' in ev ? (ev.message ? failReason(ev.message) : gone)", '보임', '판금 전개도의 대화 상자 — 워커 멈춤 · 받지 못함'],
  ['flatview.ts', 'fail(failReason(errorText(e)));', '보임', '판금 전개도의 대화 상자 — 요청 복제 실패'],
  ['flatview.ts', '파일로 내보내지 못했습니다: ${failReason(errorText(e))}', '보임', '판금 전개도를 저장하지 못한 알림'],
  ['askwork.ts', "if (m.type === 'error') lose(message ? failReason(message) : GONE);", '보임', '원판에 앉히기 · 접는 차례의 대화 상자 — 워커 안 오류(606 · 607차)'],
  ['askwork.ts', "lose('message' in ev ? (ev.message ? failReason(ev.message) : GONE)", '보임', '원판에 앉히기 · 접는 차례의 대화 상자 — 워커 멈춤 · 받지 못함(606 · 607차)'],
  ['askwork.ts', 'lose(failReason(errorText(e)));', '보임', '원판에 앉히기 · 접는 차례의 대화 상자 — 요청 복제 실패(606 · 607차)'],
  ['foldview.ts', '파일로 내보내지 못했습니다: ${failReason(errorText(e))}', '보임', '접는 차례를 저장하지 못한 알림(607차)'],
  ['drillview.ts', '파일로 내보내지 못했습니다: ${failReason(errorText(e))}', '보임', '드릴 프로그램을 저장하지 못한 알림(608차)'],
  ['nestview.ts', '파일로 내보내지 못했습니다: ${failReason(errorText(e))}', '보임', '원판의 배치를 저장하지 못한 알림(606차)'],
  ['findgroup.ts', '(e: unknown) => finish({ error: failReason(errorText(e)) }),', '보임', '끼움 표 · 체결 부품 표 묶음의 오류 줄 — 부품 번호를 정하지 못함(591차)'],
  ['findgroup.ts', '} else finish({ error: m.message ? failReason(m.message) : gone });', '보임', '끼움 표 · 체결 부품 표 묶음의 오류 줄 — 워커 안 오류'],
  ['findgroup.ts', "'message' in ev ? (ev.message ? failReason(ev.message) : gone)", '보임', '끼움 표 · 체결 부품 표 묶음의 오류 줄 — 워커 멈춤 · 받지 못함'],
  ['findgroup.ts', '    finish({ error: failReason(errorText(e)) });', '보임', '끼움 표 · 체결 부품 표 묶음의 오류 줄 — 요청 복제 실패'],
  ['findgroup.ts', "kind.failed), ' ', ...warningNodes(st.error, true)", '보임', '끼움 표 · 체결 부품 표 묶음의 오류 줄(위 넷을 그리는 자리)'],
  ['moldview.ts', 'else end(() => this.tell(m.message ? failReason(m.message) : lost));', '보임', '두께와 구배 묶음의 오류 줄 — 워커 안 오류(596차)'],
  ['moldview.ts', "this.tell('message' in ev ? (ev.message ? failReason(ev.message) : lost)", '보임', '두께와 구배 묶음의 오류 줄 — 워커 멈춤 · 받지 못함'],
  ['moldview.ts', 'this.tell(failReason(errorText(e)));', '보임', '두께와 구배 묶음의 오류 줄 — 요청 복제 실패'],
  ['boltlenview.ts', 'fail(failReason(errorText(e))));', '보임', '볼트 종류 줄이기의 상태 줄 — 공구까지 함께 고르는 셈이 던진 오류(620차)'],
  ['moveview.ts', "else if (m.type === 'error') fail(m.message ? failReason(m.message) : lost);", '보임', '움직여 보기 묶음의 오류 줄 — 워커 안 오류(597차)'],
  ['linkview.ts', "else if (m.type === 'error') fail(m.message ? failReason(m.message) : lost);", '보임', '이어 움직이는 동안 걸리는 데의 오류 줄 — 워커 안 오류(621차)'],
  ['linkview.ts', "fail('message' in ev ? (ev.message ? failReason(ev.message) : lost)", '보임', '이어 움직이는 동안 걸리는 데의 오류 줄 — 워커 멈춤 · 받지 못함(621차)'],
  ['linkview.ts', 'fail(failReason(errorText(e)));', '보임', '이어 움직이는 동안 걸리는 데의 오류 줄 — 요청 복제 실패(621차)'],
  ['moveview.ts', "fail('message' in ev ? (ev.message ? failReason(ev.message) : lost)", '보임', '움직여 보기 묶음의 오류 줄 — 워커 멈춤 · 받지 못함'],
  ['moveview.ts', 'this.tell(failReason(errorText(e)));', '보임', '움직여 보기 묶음의 오류 줄 — 요청 복제 실패'],
  ['stackview.ts', '`공차 쌓기를 저장하지 못했습니다: ${failReason(errorText(e))}`', '보임', '공차 쌓기의 그림이나 표를 만들지 못한 알림(600차)'],
  ['packview.ts', '`상자에 담은 것을 저장하지 못했습니다: ${failReason(errorText(e))}`', '보임', '상자에 담기의 그림이나 표를 만들지 못한 알림(614차)'],
  ['coatview.ts', '`칠할 넓이를 저장하지 못했습니다: ${failReason(errorText(e))}`', '보임', '칠할 넓이의 그림이나 표를 만들지 못한 알림(615차)'],
  ['pullview.ts', '`빼는 차례를 저장하지 못했습니다: ${failReason(errorText(e))}`', '보임', '빼는 차례의 그림이나 표를 만들지 못한 알림(616차)'],
  ['madejob.ts', "say({ type: 'file', file: i, parts: 0, rows: [], fail: errorText(e) });", '보임', '전에 만든 부품 찾기 — 읽지 못한 파일의 까닭(화면과 종이가 friendlyError로 적음, 617차)'],
  ['madepaper.ts', "return `${tr('읽지 못함')}: ${tr(friendlyError(s.fail))}`;", '보임', '엑셀의 본 파일 — 읽지 못한 까닭(617차)'],
  ['madepaper.ts', '[tr(friendlyError(x.state!.fail!))]', '보임', 'PDF의 읽지 못한 파일 — 그 까닭(617차)'],
  ['madeview.ts', "lose('message' in ev ? (ev.message ? failReason(ev.message) : GONE)", '보임', '전에 만든 부품 찾기의 오류 줄 — 워커 멈춤 · 받지 못함(617차)'],
  ['madeview.ts', 'if (this.turn === turn) this.broken(failReason(errorText(e)));', '보임', '전에 만든 부품 찾기의 오류 줄 — 지금 문서를 다시 읽지 못함(617차)'],
  ['madeview.ts', 'return this.broken(m.message ? friendlyError(m.message) : GONE);', '보임', '전에 만든 부품 찾기의 오류 줄 — 워커 안 오류(617차)'],
  ['madeview.ts', "span(friendlyError(f.state!.fail!))", '보임', '읽지 못한 파일의 목록 — 파일마다의 까닭(617차)'],
  ['madeview.ts', '`찾은 것을 저장하지 못했습니다: ${failReason(errorText(e))}`', '보임', '전에 만든 부품 찾기의 표를 만들지 못한 알림(617차)'],
  ['madeview.ts', 'if (this.asked === id) this.broken(failReason(errorText(e)));', '보임', '전에 만든 부품 찾기의 오류 줄 — 겹쳐 보려고 지금 문서를 다시 읽지 못함(617차)'],
  ['drainview.ts', '`액이 고이는 데를 저장하지 못했습니다: ${failReason(errorText(e))}`', '보임', '고이는 데의 그림이나 표를 만들지 못한 알림(612차)'],
  ['hoseview.ts', 'this.lose(m.message ? failReason(m.message) : GONE)', '보임', '호스와 케이블의 오류 줄 — 워커 안 오류(626차)'],
  ['hoseview.ts', "this.lose('message' in ev ? (ev.message ? failReason(ev.message) : GONE)", '보임', '호스와 케이블의 오류 줄 — 워커 멈춤 · 받지 못함(626차)'],
  ['hoseview.ts', 'this.lose(failReason(errorText(e)))', '보임', '호스와 케이블의 오류 줄 — 요청 복제 실패(626차)'],
  ['hoseview.ts', '`호스와 케이블을 저장하지 못했습니다: ${failReason(errorText(e))}`', '보임', '호스와 케이블의 그림이나 표를 만들지 못한 알림(626차)'],
  ['wiresview.ts', '`표를 읽지 못했습니다: ${failReason(errorText(e))}`', '보임', '가닥의 표 파일을 읽지 못한 까닭(628차)'],
  ['hosemoveview.ts', "if (m.type === 'error') return lose(m.message ? failReason(m.message) : GONE);", '보임', '움직일 때의 오류 줄 — 워커 안 오류(627차)'],
  ['hosemoveview.ts', "if (this.worker === w) lose('message' in ev ? (ev.message ? failReason(ev.message) : GONE)", '보임', '움직일 때의 오류 줄 — 워커 멈춤 · 받지 못함(627차)'],
  ['hosemoveview.ts', 'lose(failReason(errorText(e)));', '보임', '움직일 때의 오류 줄 — 요청 복제 실패(627차)'],
  ['liftview.ts', '`들어 올릴 때를 저장하지 못했습니다: ${failReason(errorText(e))}`', '보임', '들어 올릴 때의 그림이나 표를 만들지 못한 알림(610차)'],
  ['inspectview.ts', 'void this.begin().catch((e: unknown) => this.say(failReason(errorText(e)), true));', '보임', '검사표 묶음의 오류 줄 — 부품을 읽지 못함(워커 안 오류 · 멈춤, 598차)'],
  ['inspectview.ts', '`검사표를 저장하지 못했습니다: ${failReason(errorText(e))}`', '보임', '검사표의 도면을 그리지 못한 알림(598차)'],
  ['inspectview.ts', '`표를 읽지 못했습니다: ${failReason(errorText(e))}`', '보임', '들인 표를 읽지 못한 알림(598차)'],
  ['millwas.ts', 'return wrong(m.message ? failReason(m.message) : lost);', '보임', '깎기 표의 앞 판 — 워커 안 오류(605차)'],
  ['millwas.ts', "wrong('message' in ev && ev.message ? failReason(ev.message) : lost);", '보임', '깎기 표의 앞 판 — 워커 멈춤 · 받지 못함(605차)'],
  ['millwas.ts', 'wrong(failReason(errorText(e)));', '보임', '깎기 표의 앞 판 — 요청 복제 실패(605차)'],
  ['weldwas.ts', 'return wrong(m.message ? failReason(m.message) : lost);', '보임', '용접 표의 앞 판 — 워커 안 오류(604차)'],
  ['weldwas.ts', "wrong('message' in ev && ev.message ? failReason(ev.message) : lost);", '보임', '용접 표의 앞 판 — 워커 멈춤 · 받지 못함(604차)'],
  ['weldwas.ts', 'wrong(failReason(errorText(e)));', '보임', '용접 표의 앞 판 — 요청 복제 실패(604차)'],
  ['bendwas.ts', 'return wrong(m.message ? failReason(m.message) : gone);', '보임', '벤딩 표의 앞 판 — 워커 안 오류(603차)'],
  ['bendwas.ts', "wrong('message' in ev && ev.message ? failReason(ev.message) : gone);", '보임', '벤딩 표의 앞 판 — 워커 멈춤 · 받지 못함(603차)'],
  ['bendwas.ts', 'wrong(failReason(errorText(e)));', '보임', '벤딩 표의 앞 판 — 요청 복제 실패(603차)'],
  ['quoteview.ts', 'end(() => on.fail(message ? failReason(message) : gone))', '보임', '가공 견적의 대화 상자 — 찾지 못한 까닭(592차)'],
  ['quoteview.ts', 'else fail(m.message);', '값', '가공 견적 — 워커 안 오류(위 줄로)'],
  ['quoteview.ts', "if ('message' in ev) fail(ev.message);", '값', '가공 견적 — 워커 멈춤(위 줄로)'],
  ['quoteview.ts', 'fail(errorText(e));', '값', '가공 견적 — 요청 복제 실패(위 줄로)'],
  ['revise.ts', 'reject(new Unread([failReason(message || GONE)]));', '보임', '앞 판의 칸 — 워커 안 오류나 멈춤의 까닭(595차)'],
  ['revise.ts', 'else if (!m.id || !m.side) dead(m.message);', '값', '앞 판의 칸 — 견주다 난 오류(위 줄로)'],
  ['revise.ts', '파일을 열지 못했습니다.`, friendlyError(m.message)', '보임', '앞 판의 칸 — 어느 쪽 파일을 왜 읽지 못했는지'],
  ['revise.ts', "if ('message' in ev) dead(ev.message);", '값', '앞 판의 칸 — 워커 멈춤(위 줄로)'],
  ['revise.ts', 'new Unread([failReason(errorText(e))])', '보임', '앞 판의 칸 — 원본을 읽지 못함 · 요청 복제 실패'],
  ['setjob.ts', "if ('message' in m) reject(new Error(m.message || gone));", '값', '부품 도면 — 워커 안 오류(590차 — 부품표의 까닭이 된다)'],
  ['setjob.ts', "end('message' in ev ? new Error(ev.message || gone) : ev);", '값', '부품 도면 — 워커가 죽음 · 받지 못함(590차)'],
  ['setjob.ts', 'made.set(k, { why: failReason(errorText(e)) });', '보임', '부품 도면의 부품표 — 그 부품을 그리지 못한 까닭(590차)'],
  ['drawset.ts', '...warningNodes(failReason(errorText(e)), true)', '보임', '부품 도면의 상자 — 저장하지 못한 까닭(590차)'],
  ['scrubview.ts', 'fail(m.message ? failReason(m.message) : gone, what)', '보임', '정보를 지운 STEP의 상자 — 워커 안 오류(626차: 보이지 않는 부품 찾기도)와 확인에서 걸린 까닭(625차)'],
  ['scrubview.ts', "fail('message' in ev ? (ev.message ? failReason(ev.message) : gone)", '보임', '정보를 지운 STEP의 상자 — 워커 멈춤 · 받지 못함(625차)'],
  ['scrubview.ts', 'fail(failReason(errorText(e)))', '보임', '정보를 지운 STEP의 상자 — 원본을 읽지 못함 · 요청 복제 실패(625차)'],
  ['stepsave.ts', 'fail(m.message ? failReason(m.message) : gone)', '보임', '고른 부품의 STEP 저장 상자 — 워커 안 오류(589차)'],
  ['stepsave.ts', "fail('message' in ev ? (ev.message ? failReason(ev.message) : gone)", '보임', '고른 부품의 STEP 저장 상자 — 워커 멈춤 · 받지 못함'],
  ['stepsave.ts', 'fail(failReason(errorText(e)))', '보임', '고른 부품의 STEP 저장 상자 — 원본을 읽지 못함 · 요청 복제 실패'],
  ['holesview.ts', 'finish({ error: m.message ? failReason(m.message) : gone })', '보임', '구멍 표 묶음의 오류 줄 — 워커 안 오류(557차)'],
  ['holesview.ts', "'message' in ev ? (ev.message ? failReason(ev.message) : gone)", '보임', '구멍 표 묶음의 오류 줄 — 워커 멈춤 · 받지 못함'],
  ['holesview.ts', 'finish({ error: failReason(errorText(e)) })', '보임', '구멍 표 묶음의 오류 줄 — 요청 복제 실패'],
  ['holesview.ts', "'구멍을 찾지 못했습니다:'), ' ', ...warningNodes(st.error, true)", '보임', '구멍 표 묶음의 오류 줄(위 셋을 그리는 자리)'],
  ['projectrun.ts', 'else fail(m.message);', '보임', '오류 알림 — 투영도 워커 안 오류(562차: 거절한 값을 app.ts가 exportFailed로 적음)'],
  ['projectrun.ts', "if ('message' in ev) fail(ev.message);", '보임', '오류 알림 — 투영도 워커 ErrorEvent 글(위와 같은 길)'],
  ['unmakerun.ts', "end(() => on.fail(message ? failReason(message) :", '보임', '오류 알림 — 떼는 차례를 찾지 못한 까닭(582차: 분해 막대가 「떼는 차례를 찾지 못했습니다: {0}」으로 적음)'],
  ['unmakerun.ts', 'else fail(m.message);', '보임', '떼는 셈 — 워커 안 오류를 위 줄로'],
  ['unmakerun.ts', "if ('message' in ev) fail(ev.message);", '보임', '떼는 셈 — 워커 ErrorEvent 글을 위 줄로'],
  ['unmakerun.ts', 'fail(errorText(e));', '보임', '떼는 셈 — 요청 복제 실패를 위 줄로'],
  ['steporder.ts', '(this.failed = message ? failReason(message) :', '보임', '조립 차례의 목록 · 분해 막대 — 떼는 차례를 찾지 못한 까닭(587차)'],
  ['steporder.ts', 'else fail(m.message);', '보임', '조립 차례 — 워커 안 오류를 위 줄로'],
  ['steporder.ts', "if ('message' in ev) fail(ev.message);", '보임', '조립 차례 — 워커 ErrorEvent 글을 위 줄로'],
  ['steporder.ts', 'fail(errorText(e));', '보임', '조립 차례 — 요청 복제 실패를 위 줄로'],
  ['compareview.ts', 'e instanceof Failed ? e.parts : [failReason(e)]', '보임', '견주기 탭의 상태 줄 · 오류 알림 — 견주지 못한 까닭(566차)'],
  ['compareview.ts', 'dead(m.message)', '보임', '견주기 — 워커 안 오류를 위 줄로'],
  ['compareview.ts', 'friendlyError(m.message)', '보임', '견주기 — 두 파일 가운데 읽지 못한 쪽의 까닭(열기 오류와 같은 꼴)'],
  ['compareview.ts', 'friendlyError(m.fail!)', '보임', '견주기 — 고른 줄 아래, 달라진 면을 셈하지 못한 까닭(567차)'],
  ['compareview.ts', 'friendlyError(m.fail), m.row)', '보임', '차이 보고서의 그림 칸 — 그리지 못한 까닭(570차)'],
  ['compareview.ts', '파일로 내보내지 못했습니다: ${failReason(e)}', '보임', '오류 알림 — 차이 보고서를 만들지 못함(570차)'],
  ['compareview.ts', 'dead(ev.message)', '보임', '견주기 — 워커 ErrorEvent 글을 위 줄로'],
  ['comparejob.ts', 'new ReadFailed(side, errorText(e))', '보임', '견주기 — 워커가 읽지 못한 파일의 까닭(화면이 friendlyError로)'],
  ['protocol.ts', 'export function errorText(', '값', 'errorText — 오류 값 → 글'],
  ['protocol.ts', 'const m = e instanceof Error ? e.message || e.name : String(e);', '값', 'errorText(356차: 두 줄을 한 줄로 — 내부 꼴이면 빈 글, rawerror356)'],
  ['protocol.ts', 'export function failReason(', '값', 'failReason — 메모리 꼴만 원문으로'],
  ['protocol.ts', 'const m = errorText(e);', '값', 'failReason'],
  ['protocol.ts', 'export function friendlyError(', '값', 'friendlyError — 메모리·깊이 꼴만 원문으로'],
  ['edgecross.ts', '`${mesh.id}:${e}`', '셈 밖', '메시 모서리 열쇠(오류 값 아님)'],
  ['stepText.ts', 'E${e}`', '셈 밖', 'STEP 수 지수(오류 값 아님)'],
];

describe('336차 1부 소스 글: 오류 값 잇는 줄 표', () => {
  it('src/app의 오류 값 잇는 줄이 표와 하나씩 맞는다 — 새 자리는 판정과 함께 표에', () => {
    const dir = join(ROOT, 'src/app');
    const bad: string[] = [];
    const used = new Map<number, number>();
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.ts')).sort()) {
      readFileSync(join(dir, f), 'utf8')
        .split('\n')
        .forEach((line, i) => {
          const t = line.trim();
          if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*') || !JOIN.test(line)) return;
          const rows = SITES.flatMap(([file, snip], k) => (file === f && line.includes(snip) ? [k] : []));
          if (rows.length !== 1) bad.push(`${f}:${i + 1} 표 줄 ${rows.length}개(1이어야) — ${t.slice(0, 120)}`);
          for (const k of rows) used.set(k, (used.get(k) ?? 0) + 1);
        });
    }
    SITES.forEach(([file, snip], k) => used.get(k) !== 1 && bad.push(`표 줄 ${file} 「${snip}」이 ${used.get(k) ?? 0}줄에 걸림(1이어야)`));
    none(bad);
  });
});

// ───────────────────────── 2부 조각: 날 글 꼴 ─────────────────────────

type Shape = string | { lang: string | null; translate: string | null; cls: string; text: string | null };
const shape = (nodes: (string | HTMLElement)[]): Shape[] =>
  nodes.map((n) => (typeof n === 'string' ? n : { lang: n.getAttribute('lang'), translate: n.getAttribute('translate'), cls: n.className, text: n.textContent }));
const en = (text: string): Shape => ({ lang: 'en', translate: 'no', cls: 'ftext', text });
const GZ_HEAD = '압축을 풀지 못했습니다(파일이 손상되었거나 잘렸을 수 있습니다). ';
/** 틀 끝 자리에 날 글이 드는 틀(사전 넷 모두 {0}이 끝이어야 FSI를 단 앞 글이 그 틀로 옮겨진다) */
const TAIL_KEYS = ['그림을 저장하지 못했습니다: {0}', '파일로 내보내지 못했습니다: {0}', `${GZ_HEAD}{0}`];
const LANGS = ['en', 'ja', 'zh-CN', 'de'] as const;
const CAT = catalogs as unknown as Record<string, Record<string, string>>;

describe('336차 2부 조각: 오류 글 조각의 날 글은 lang="en" 파일 글 마디, 그 밖은 그대로', () => {
  it('통째 날 글·틀 끝 날 글은 lang="en" 마디(끝이면 앞 글 끝 FSI·뒤 PDI), 한국어 끝·가둔 파일 이름·수·raw 끔은 그대로', () => {
    const raw: [string, Shape[]][] = [
      ['TypeError: Failed to fetch', [en('TypeError: Failed to fetch')]],
      ["Cannot read properties of undefined (reading 'faces')", [en("Cannot read properties of undefined (reading 'faces')")]],
      [`${GZ_HEAD}incorrect header check`, [`${GZ_HEAD}${FSI}`, en('incorrect header check'), PDI]],
      ['그림을 저장하지 못했습니다: NotAllowedError: Write permission denied.', [`그림을 저장하지 못했습니다: ${FSI}`, en('NotAllowedError: Write permission denied.'), PDI]],
    ];
    const kept = [
      '그림을 저장하지 못했습니다: 3D 보기 문맥이 없어 그림을 만들 수 없습니다',
      '주소에서 파일을 받지 못했습니다(HTTP 404).',
      '그림을 만들지 못했습니다(3200×2400)',
      `ZIP 안에 STEP 파일(.stp·.step·.p21)이 없습니다. 들어 있는 파일: ${I('readme.txt')}`,
      `${I('a.stpx')}:`,
      `${I('gone.stp')}: 파일을 열지 못했습니다.`,
      '검사 워커가 멈췄습니다',
      '메모리가 모자랍니다. 다른 탭을 닫고 다시 해 보십시오.',
      '12 345',
    ];
    expect([...raw.map(([w]) => shape(warningNodes(w, true))), ...kept.map((w) => shape(warningNodes(w, true)))]).toEqual([...raw.map(([, s]) => s), ...kept.map((w) => [w])]);
    // 글은 그대로(가둠 글자만 더함), raw를 끄면(기본 — 해석기 경고 목록) 날 글도 그대로
    for (const [w] of raw) {
      const p = document.createElement('p');
      p.append(...warningNodes(w, true));
      expect(p.textContent!.split(FSI).join('').split(PDI).join('')).toBe(w);
    }
    expect(warningNodes('TypeError: Failed to fetch')).toEqual(['TypeError: Failed to fetch']);
  });

  it('틀 끝 자리 셋은 네 사전 모두 {0}이 끝이고, FSI를 단 앞 글이 그 틀로 옮겨진다(가둔 자리 값 — 한국어 없음)', () => {
    const bad: string[] = [];
    for (const key of TAIL_KEYS)
      for (const lang of LANGS) {
        const v = CAT[lang]![key];
        if (!v?.endsWith('{0}')) bad.push(`${lang} 「${key}」: 값 ${JSON.stringify(v)} — 자리가 끝이 아님`);
        const got = translate(`${key.slice(0, -3)}${FSI}`, lang);
        if (got !== v?.replace('{0}', FSI)) bad.push(`${lang} 「${key}」: 앞 글 + FSI → ${JSON.stringify(got)}`);
        if (/[가-힣]/.test(got)) bad.push(`${lang} 「${key}」: 한국어가 남음`);
      }
    none(bad);
  });
});

// ───────────────────────── 3부 실제 앱 ─────────────────────────

/** 날 글(브라우저·엔진 예외 문구 — 영어) */
const RAW_WORKER = "Cannot read properties of undefined (reading 'faces')";
const RAW_GZ = 'incorrect header check';
const RAW_CHECK = "Cannot read properties of null (reading 'positions')";
const NOT_READABLE = 'The requested file could not be read, typically due to permission problems that have occurred after a reference to a file was acquired.';
const TAINTED = "Failed to execute 'toBlob' on 'HTMLCanvasElement': Tainted canvases may not be exported.";
const NOT_URL = "Failed to execute 'createObjectURL' on 'URL': Overload resolution failed.";
const SAMPLE = new TextEncoder().encode(sampleStepText());

/** 해석·검사 워커 대신: 이름이 crash로 시작하면 날 글, .gz면 엔진의 압축 풀기 글 + 날 글 꼬리, 그 밖은 같은 해석 함수(inputs334 꼴). 검사는 늘 날 글 */
class FakeWorker {
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  terminated = false;
  readonly check: boolean;
  constructor(_url: unknown, opts?: { name?: string }) {
    this.check = !!opts?.name?.includes('check');
  }
  postMessage(m: { id: number; type: string; name?: string; bytes?: ArrayBuffer; options?: ParseOptions }): void {
    const say = (data: unknown): void => void (!this.terminated && this.onmessage?.({ data }));
    const later = (f: () => void): void => void setTimeout(f, 0);
    if (this.check) return later(() => say({ id: m.id, type: 'error', message: RAW_CHECK }));
    if (m.type === 'parse') {
      if (m.name!.startsWith('crash')) return later(() => say({ id: m.id, type: 'error', message: RAW_WORKER }));
      if (m.name!.endsWith('.gz')) return later(() => say({ id: m.id, type: 'error', message: `${GZ_HEAD}${RAW_GZ}` }));
      return later(
        () =>
          void parseStepFile(m.name!, m.bytes!, () => {}, m.options).then(
            (result) => {
              packSceneNormals(result.scene);
              say({ id: m.id, type: 'done', result });
            },
            (e: unknown) => say({ id: m.id, type: 'error', message: errorText(e) }),
          ),
      );
    }
    if (m.type === 'surfaces') return later(() => say({ id: m.id, type: 'surfaces', data: null }));
    if (m.type === 'props') later(() => say({ id: m.id, type: 'props', results: [], done: 0, total: 0, finished: true, timedOut: 0, ms: 0 }));
  }
  terminate(): void {
    this.terminated = true;
  }
}

/** 앱이 쓰는 꼴만 가진 로컬 파일(jsdom File에는 arrayBuffer가 없다 — lowmem267 꼴). head면 앞부분 읽기가 던진다 */
function fileOf(name: string, head?: unknown): File {
  return {
    name,
    size: SAMPLE.length,
    type: '',
    lastModified: 0,
    arrayBuffer: async () => SAMPLE.slice().buffer,
    slice: (s?: number, e?: number) => ({
      arrayBuffer: async () => {
        if (head) throw head;
        return SAMPLE.slice(s, e).buffer;
      },
    }),
  } as unknown as File;
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;
let fast: ReturnType<typeof fastApp>;
/** 앱이 할 일이 없을 때까지(idle.ts) */
const settle = (): Promise<void> => fast.settle();

/** el 안에서 lang 마디(el 안의 것) 밖 글 */
function outsideLang(el: Element): string {
  let s = '';
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const a = n.parentElement?.closest('[lang]');
    if (!(a && el.contains(a))) s += n.nodeValue ?? '';
  }
  return s;
}

/**
 * 한 칸 감사: 날 글 raw가 lang="en"·translate="no" 마디 하나에 그대로 있고, 그 마디 밖 글에 섞이지 않으며, 원문 head(그 화면 언어)가 있는지.
 * 한국어가 아닌 화면이면 마디 밖 글에 한국어가 남지 않는지도(번역층이 FSI를 단 앞 글을 틀로 옮겼는지)
 */
function audit(where: string, el: Element | null | undefined, raw: string, head: string, lang: string): string[] {
  if (!el) return [`${where}: 칸이 없음`];
  const bad: string[] = [];
  const marks = [...el.querySelectorAll('[lang]')];
  const hit = marks.filter((x) => x.textContent === raw);
  if (hit.length !== 1) bad.push(`${where}: 날 글을 그대로 품은 lang 마디 ${hit.length}개(1이어야) — lang 마디 ${marks.length}개 ${JSON.stringify(marks.map((x) => x.textContent))}`);
  for (const x of hit) if (x.getAttribute('lang') !== 'en' || x.getAttribute('translate') !== 'no') bad.push(`${where}: 날 글 마디 lang=${x.getAttribute('lang')} translate=${x.getAttribute('translate')}`);
  const out = outsideLang(el);
  if (out.includes(raw)) bad.push(`${where}: 날 글이 lang 없이 화면 언어 글 마디에 섞임 — ${JSON.stringify(out)}`);
  if (!out.includes(head)) bad.push(`${where}: 원문 ${JSON.stringify(head)}이 없음 — ${JSON.stringify(out)}`);
  if (lang !== 'ko' && /[가-힣]/.test(out)) bad.push(`${where}: ${lang} 화면에 한국어가 남음 — ${JSON.stringify(out)}`);
  return bad;
}

describe('336차 3부 실제 앱: 오류 알림·시작 화면 오류 칸·간섭 줄의 날 글이 lang="en" 마디에(한국어·독일어 화면)', () => {
  let root: HTMLElement;
  let app: StepApp;
  let unlocalize: (() => void) | null = null;
  const saved = {
    worker: g.Worker,
    getContext: HTMLCanvasElement.prototype.getContext,
    rect: Element.prototype.getBoundingClientRect,
    ro: g.ResizeObserver,
    mm: g.matchMedia,
    create: Object.getOwnPropertyDescriptor(URL, 'createObjectURL'),
    revoke: Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL'),
  };
  /** 임시 주소: throws면 그것을 던진다 */
  const urls = { throws: null as unknown };
  const uncaught: string[] = [];
  const onRejection = (r: unknown): void => void uncaught.push(`unhandledRejection: ${errorText(r)}`);
  const onException = (e: unknown): void => void uncaught.push(`uncaughtException: ${errorText(e)}`);

  beforeAll(async () => {
    fast = fastApp();
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각·언어 메뉴가 받는 사전을 먼저(inputs334·latecells229와 같은 목록)
    await import('opencad-viewer3d/mergegl');
    await import('opencad-viewer3d/pickpreview');
    await import('../../src/app/viewerkit');
    await import('../../src/app/tangent');
    await import('../../src/app/export');
    await import('../../src/app/selink');
    await import('../../src/app/explodebar');
    await import('../../src/facesurf');
    await Promise.all([import('../../site/locales/en.json'), import('../../site/locales/ja.json'), import('../../site/locales/zh-CN.json'), import('../../site/locales/de.json')]);
    process.on('unhandledRejection', onRejection);
    process.on('uncaughtException', onException);
    g.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
    g.matchMedia = (media: string) => ({ media, matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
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
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      writable: true,
      value(): string {
        if (urls.throws) throw urls.throws;
        return 'blob:fake';
      },
    });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, writable: true, value: () => undefined });
    history.replaceState(null, '', '/');
    // main.ts와 같은 차례: 앱 → 번역층 → start
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    unlocalize = await installLocalization(root);
    await app.start();
    await settle();
  }, 20_000);

  afterAll(() => {
    closeMenu();
    closeDialog();
    unlocalize?.();
    root?.remove();
    document.body.replaceChildren();
    history.replaceState(null, '', '/');
    document.documentElement.lang = 'ko';
    process.off('unhandledRejection', onRejection);
    process.off('uncaughtException', onException);
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
    const put = (o: object, k: string, d: PropertyDescriptor | undefined): void => void (d ? Object.defineProperty(o, k, d) : Reflect.deleteProperty(o, k));
    put(URL, 'createObjectURL', saved.create);
    put(URL, 'revokeObjectURL', saved.revoke);
    fast.restore();
  });

  /** 마지막 오류 알림의 글 칸(아이콘 다음 span — 앱 글 칸) */
  const lastError = (): Element | null | undefined => [...root.querySelectorAll('.toasts .toast.error')].at(-1)?.querySelector(':scope > span');
  const startError = (): Element | null => root.querySelector('.start-error');
  /** 날 글을 품은 간섭 줄(제품 탭) */
  const checkLine = (): Element | undefined => [...root.querySelectorAll('.hint')].find((p) => p.textContent?.includes(RAW_CHECK));
  /** 그 언어 사전의 틀 값에서 자리를 뺀 앞 글 */
  const head = (lang: string, key: string, fill = ''): string => (lang === 'ko' ? key : CAT[lang]![key]!).replace('{0}', fill);
  async function open(name: string, fail?: unknown): Promise<boolean> {
    const ok = await app.openFile(fileOf(name, fail));
    await settle();
    return ok;
  }
  async function interference(): Promise<void> {
    app.runInterference();
    await vi.waitFor(
      () => {
        if (app.doc?.interference?.running !== false) throw new Error('검사 중에 남음');
      },
      { timeout: 5_000, interval: 10 },
    );
    await settle();
  }
  /** 언어 메뉴로 바꾸고 화면 언어·번역층이 가라앉을 때까지(마감 5초 — latecells229 switchTo 꼴) */
  async function switchTo(code: string): Promise<void> {
    document.querySelector<HTMLButtonElement>(`.language-list [data-language="${code}"]`)!.click();
    const end = Date.now() + 5_000;
    while (document.documentElement.lang !== code && Date.now() < end) await settle();
    await settle();
    expect(document.documentElement.lang).toBe(code);
  }

  it('한국어 화면: 열기 실패 셋(오류 알림·시작 화면 칸)·간섭 검사(줄·알림 상자), 독일어 화면: 간섭 줄·그림 저장·내보내기·워커 날 글 — 날 글은 lang="en" 마디 하나, 원문은 그 언어', async () => {
    const bad: string[] = [];
    // ── 한국어: 문서 없이 열기 실패(오류 알림 + 시작 화면 오류 칸) ──
    const gone = new DOMException(NOT_READABLE, 'NotReadableError');
    const opens: [id: string, name: string, fail: unknown, raw: string, head: string][] = [
      ['앞부분 읽기 실패', 'gone.bin', gone, friendlyError(errorText(gone)), `${I('gone.bin')}: 파일을 읽지 못했습니다.`],
      ['해석 워커 날 글', 'crash.stp', undefined, RAW_WORKER, `${I('crash.stp')}: 파일을 열지 못했습니다.`],
      ['압축 풀기 날 글 꼬리', 'bad.stp.gz', undefined, RAW_GZ, GZ_HEAD],
    ];
    for (const [id, name, fail, raw, h] of opens) {
      if (await open(name, fail)) bad.push(`ko ${id}: 열림(실패해야)`);
      bad.push(...audit(`ko ${id} 오류 알림`, lastError(), raw, h, 'ko'), ...audit(`ko ${id} 시작 화면 오류 칸`, startError(), raw, h, 'ko'));
    }
    // ── 예제를 열고 간섭 검사(패널 열림 — 제품 탭 줄, 닫힘 — 알림 상자) ──
    if (!(await app.openSample())) throw new Error('예제가 열리지 않음');
    await settle();
    await interference();
    bad.push(...audit('ko 간섭 줄', checkLine(), RAW_CHECK, '검사하지 못했습니다:', 'ko'));
    app.togglePanel(false);
    await settle();
    await interference();
    bad.push(...audit('ko 간섭 알림 상자', lastError(), RAW_CHECK, '검사하지 못했습니다:', 'ko'));
    app.togglePanel(true);
    await settle();
    // ── 독일어로 바꿈: 그려진 간섭 줄은 다시 옮겨지고, 새 실패 알림은 그 언어 원문 + lang="en" 날 글 ──
    await switchTo('de');
    bad.push(...audit('de 간섭 줄', checkLine(), RAW_CHECK, CAT.de!['검사하지 못했습니다:']!, 'de'));
    const v = (app as unknown as { viewer: object }).viewer;
    const tainted = new DOMException(TAINTED, 'SecurityError');
    Object.defineProperty(v, 'toBlob', {
      configurable: true,
      writable: true,
      value: (): never => {
        throw tainted;
      },
    });
    try {
      await app.savePng();
      await settle();
    } finally {
      Reflect.deleteProperty(v, 'toBlob');
    }
    bad.push(...audit('de 그림 저장', lastError(), failReason(tainted), head('de', '그림을 저장하지 못했습니다: {0}', FSI), 'de'));
    urls.throws = new TypeError(NOT_URL);
    try {
      await app.exportMesh('stl', 'visible');
      await settle();
    } finally {
      urls.throws = null;
    }
    bad.push(...audit('de 내보내기', lastError(), NOT_URL, head('de', '파일로 내보내지 못했습니다: {0}', FSI), 'de'));
    if (await open('crash2.stp')) bad.push('de 해석 워커 날 글: 열림(실패해야)');
    bad.push(...audit('de 해석 워커 날 글', lastError(), RAW_WORKER, head('de', '{0}: 파일을 열지 못했습니다.', I('crash2.stp')), 'de'));
    if (await open('bad2.stp.gz')) bad.push('de 압축 풀기 날 글 꼬리: 열림(실패해야)');
    bad.push(...audit('de 압축 풀기 날 글 꼬리', lastError(), RAW_GZ, head('de', `${GZ_HEAD}{0}`, FSI), 'de'));
    none(bad);
    expect(uncaught).toEqual([]);
  }, 30_000);
});
