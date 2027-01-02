// @vitest-environment jsdom
/**
 * 338차(겹친 비동기 일 견딤 감사 — 경쟁 상태, NC 327·SKP 341차와 같은 주제): 사용자가 한 일이 끝나기 전에 다음 일을 하면(여는 도중 다른 파일 열기·읽기 취소,
 * 늦게 받는 분해 막대 조각이 오기 전에 막대 닫기, 언어를 잇달아 바꾸기, 같은 일을 빠르게 두 번, 워커가 앞 문서·끈 일의 답·오류를 늦게 보냄) 늦게 끝난 앞 일이
 * 뒤 일의 결과를 덮거나·닫은 것을 다시 열거나·앞 문서의 결과·오류를 뒤 문서에 섞지 않는다(리드가 적어 둔 기준 — .runtime/r338/race-table.md와 같은 id).
 * - 1부 소스 글: 기다림 줄 셈(파일마다 — 표 밖 새 자리면 실패)·사이에 다른 일을 할 수 있는 자리 35의 막는 꼴 근거 원문(338차 고침 둘 — L1 언어 바꾸기는 마지막으로 고른
 *   언어만, W1 간섭 검사 워커 소식은 지금 워커 것만)·「지금 워커가 있을 때만」 버리는 느슨한 꼴(NC 327차 어김 꼴) 0.
 * - 2부 실제 앱(StepApp — jsdom, main.ts 차례: 앱 → 번역층 → start, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로 — 붙잡은 이름만 손으로 끝낸다):
 *   가짜 워커는 끈(terminate) 뒤에도 늦은 소식·오류를 보낸다(브라우저보다 나쁜 쪽 — 앱이 스스로 버리는지 본다). 분해 막대 조각·사전 조각은 vi.doMock 공장이 붙잡거나 거절한다.
 *   ① A 해석 중 B 열기 → B 끝 → A 끝 ② A 열기 → 취소 → A 끝 ③ 분해 막대 열기 → 조각 전 닫기 → 조각 옴 ⑤ 내보내기 두 번(두 파일 — 설계) ⑥ 다시 검사·결과 지우기·
 *   새 문서 뒤 앞 검사 워커의 늦은 소식 ⑦ 끈 워커의 늦은 오류(onerror·onmessageerror 함께) ④ 언어를 잇달아 바꿈(받지 못함 알림의 「다시 시도」와 언어 메뉴가 겹침).
 *   어긴 것 목록 전체를 메시지로 낸다.
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저(252~337차와 같은 목록). 13번: 기다림은 vi.waitFor(조건·상한)·마감 안 DOM 조용함뿐.
 *   18·19번: 파일 끝에 가짜·붙잡은 조각을 되돌리고 앱 시계는 setupFiles(tests/file-end-timers.ts)가 비운다. 12·17번: src/app .ts·site-kit 언어 메뉴를 소스 글로 읽는다.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { errorText, type ParseOptions } from '../../src/app/protocol';
import { sampleStepText } from '../../src/app/sample';
import { fake2d, fakeGL } from './fakeview';
import { fastApp } from './idle';

const ROOT = join(__dirname, '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
const APP = 'src/app/app.ts';
const CLIENT = 'src/app/client.ts';
const I18N = 'src/app/i18n.ts';
const RECENT = 'src/app/recent.ts';
const EXPT = 'src/app/explodetool.ts';
const ENTPICK = 'src/app/entpick.ts';
const EXACTD = 'src/app/exactdist.ts';
const UPLOAD = 'src/app/upload.ts';
const IMAGEDLG = 'src/app/imagedlg.ts';
const MENU = 'src/app/menu.ts';
const LANGMENU = 'node_modules/opencad-site-kit/i18n/language-menu.ts';
const TS = readdirSync(join(ROOT, 'src/app'))
  .filter((f) => f.endsWith('.ts'))
  .sort()
  .map((f) => [`src/app/${f}`, read(`src/app/${f}`)] as const);
const textOf = (f: string): string => TS.find(([p]) => p === f)?.[1] ?? read(f);

// ───────────────────────── 1부: 소스 글 ─────────────────────────

/** 기다림 꼴(리드 grep과 같은 꼴 — 줄 단위, 주석 줄 포함; onmessageerror는 onmessage·onerror에 걸림) */
const WAIT = /await import\(|await this\.|fetch\(|postMessage|onmessage|onerror|\.then\(/;
/** 파일 → 기다림 줄 수(338차 표 — 79줄·8파일, 주석 줄 7: app 둘·client 하나·protocol 넷) */
const WAITS: Record<string, number> = {
  // 535차: 첫 문서 load가 코어를 받으면 3D 보기를 만들어 보는 줄(A15) 53 → 54. 551차: 숨긴 형상도 보이기(A16) 54 → 55. 553차: 부품표 CSV의 조각 받기(C5)·건네기(C6) 55 → 57
  // 555차: 함께 고른 파일 묶기(A17)와 묶은 것 열기(openFile이 제 차례를 잡는다) 57 → 59
  // 556차: 함께 공유한 파일 읽기 · 열기 · 정리(A19) 59 → 61
  // 557차: 구멍 표 CSV의 조각 받기 · 건네기(C7)와 부품표 CSV가 함께 쓰는 건네기(C6) 61 → 64
  // 558차: 윤곽 DXF의 조각 받기 · 건네기(C8)와 글 건네기를 나눈 줄(C6) 64 → 67
  // 559차: 단면 윤곽 DXF의 조각 · 곡면 정의 받기와 건네기(C9), 두 DXF가 함께 쓰는 건네기(C8) 67 → 71
  // 560차: 단면 성질의 조각 · 곡면 정의 받기(C10)와 값 복사(copyText가 받는다) 71 → 74
  // 562차: 투영도 DXF의 조각 받기 · 건네기(C11) 74 → 76. 565차: 투영도 PDF 대화 상자의 조각 받기(C12) 76 → 77
  // 566차: 앞 판과 견주기 조각 받기 하나 더 77 → 78
  // 574차: 도면에 넣을 단면을 더하기와 그 목록의 조각 받기(C14) 78 → 80
  // 579차: 부품표를 넣는 투영도도 부피 적분이 끝나기를 기다린다(C11) 80 → 81
  // 587차: 조립 차례의 목록 조각 받기(C15) 81 → 82
  // 597차: 보기 링크의 움직인 자세 — 낱말 조각과 묶음의 조각을 받는 자리(C21) 82 → 85
  // 608차: 조립 자리 모두 놓기(A20) 85 → 86
  [APP]: 86,
  // 567차: 고른 줄의 달라진 면을 묻는 줄과, 저장 앞에 모두 기다리는 줄(W7) 5 → 7. 570차: 차이 보고서의 조각 받기와 줄의 그림을 묻는 줄(W8) 7 → 9
  'src/app/compareview.ts': 9,
  // 557차: 구멍 찾기 워커의 듣개 셋과 요청(W5)
  'src/app/holesview.ts': 4,
  // 562차: 투영도 워커의 듣개 셋과 요청, 곡면 정의를 기다림(W6)
  // 584차 +1: 조립 차례의 쪽이 많아 물은 답(go — 답하기 전에 멈췄으면 보내지 않는다)
  'src/app/projectrun.ts': 6,
  // 582차: 떼는 셈 워커의 듣개 셋과 요청(W9)
  'src/app/unmakerun.ts': 4,
  // 587차: 조립 차례 워커의 듣개 셋과 요청, 부품 번호를 기다림, 최근 문서에 쓰는 차례(W10)
  'src/app/steporder.ts': 6,
  // 588차: 판금 전개도 조각을 받기(C16)와 그 검사 워커의 듣개 둘 · 요청(W11)
  // 589차: 고른 부품의 STEP 저장 조각을 받기(C17)와 그 워커의 듣개 셋 · 요청(W12)
  // 591차: 끼움 표 — 워커의 듣개와 요청(W14), 부품 번호를 기다림 · 저장 조각을 받은 뒤(W14)
  // 593차: 듣개와 요청, 번호를 기다림은 나눠 쓰는 틀(findgroup.ts)에, 저장 조각을 받은 뒤는 두 표에(W14)
  'src/app/findgroup.ts': 5,
  // 602차: 저장할 때 받는 조각을 기다린 뒤 그 문서가 아직 열려 있는지 본다(W14)
  // 603차: 앞 판과 견주는 조각을 받은 뒤에도 같은 물음
  'src/app/bendview.ts': 2,
  // 603차: 앞 판의 관 찾기 — 늦은 답은 워커와 번호로 버린다(W20). 저장 조각을 받은 뒤 그 문서가 아직 열려 있는지(W14)
  'src/app/bendwas.ts': 4,
  'src/app/panelview.ts': 1,
  // 604차: 앞 판과 견주는 조각을 받은 뒤에도 같은 물음(1 → 2). 앞 판의 이음 찾기(W20)와 깎기 표의 저장(W14)도 같은 꼴
  // 611차: 용접 토치의 조각을 받는 자리도(2 → 3 — 그 표가 아직 열려 있고 칸이 없을 때만)
  'src/app/weldview.ts': 3,
  'src/app/weldwas.ts': 4,
  // 605차: 깎기 표의 앞 판 칸을 받은 뒤에도 같은 물음(1 → 2). 앞 판을 재는 워커(W20)와 3D 프린트 표의 저장(W14)도 같은 꼴
  'src/app/millview.ts': 2,
  'src/app/millwas.ts': 4,
  'src/app/printview.ts': 1,
  'src/app/fitsview.ts': 1,
  'src/app/fastview.ts': 3,
  'src/app/wrenchview.ts': 1,
  // 618차: 볼트 종류 줄이기의 파일 — 그새 표를 다시 찾았으면 저장하지 않음
  // 620차: 공구까지 본 마지막 답이 온 뒤 값을 고쳤으면(reads가 다름) 버림
  'src/app/boltlenview.ts': 2,
  // 611차: 용접 토치의 저장(그 문서의 같은 칸일 때만)
  'src/app/torchview.ts': 1,
  // 610차: 들어 올릴 때의 묶음(C25) · 부피를 기다림과 저장(그 문서의 같은 묶음일 때만)
  'src/app/hosetool.ts': 1,
  // 630차: 기어의 이 — 줄과 칸의 조각(문서가 그대로이고 그 자리가 붙어 있을 때만), 저장하는 조각(문서가 그대로일 때만)
  'src/app/gearview.ts': 2,
  // 629차: O링 자리 — 줄과 칸의 조각(문서가 그대로이고 그 자리가 붙어 있을 때만), 저장하는 조각(문서가 그대로일 때만)
  'src/app/oringview.ts': 2,
  'src/app/hoseview.ts': 5,
  'src/app/hosemoveview.ts': 4,
  'src/app/lifttool.ts': 1,
  // 614차: 상자에 담기의 묶음과 저장, 부피 기다리기(그 문서의 같은 묶음일 때만 — C28)
  'src/app/packtool.ts': 1,
  'src/app/packview.ts': 2,
  // 615차: 칠할 넓이의 묶음과 저장, 부피 기다리기(그 문서의 같은 묶음일 때만 — C29)
  'src/app/coattool.ts': 1,
  'src/app/coatview.ts': 2,
  // 616차: 빼는 차례의 묶음과 저장, 부피 기다리기(그 문서의 같은 묶음일 때만 — C30)
  'src/app/pulltool.ts': 1,
  'src/app/pullview.ts': 2,
  // 617차: 전에 만든 부품 찾기 — 묶음과 저장, 워커의 답(물은 번호의 것만), 요약의 수, 지금 문서 다시 읽기(그새 다시 찾았으면 버림 — C31). 파일을 하나씩 읽는 일은 워커 안에서 차례대로
  'src/app/madejob.ts': 2,
  'src/app/madekeep.ts': 2,
  'src/app/madetool.ts': 1,
  'src/app/madeview.ts': 11,
  // 612차: 고이는 데의 묶음과 저장(그 문서의 같은 묶음일 때만 — C27)
  'src/app/draintool.ts': 1,
  'src/app/drainview.ts': 1,
  'src/app/liftview.ts': 2,
  'src/app/drillview.ts': 1,
  // 590차: 부품 도면 한 벌의 조각을 받기(C18)와 두 워커의 듣개 넷 · 요청 둘(W13), 다 그린 뒤(W13)
  // 592차: 가공 견적의 조각을 받기(C19)
  // 606차: 원판에 앉히기 조각도(4 → 5)
  'src/app/projectmenu.ts': 8,
  // 596차: 두께와 구배 — 묶음의 조각을 받은 뒤(C20), 워커의 듣개 셋과 요청 · 저장 조각을 받은 뒤(W17)
  'src/app/moldtool.ts': 1,
  'src/app/moldview.ts': 5,
  // 597차: 움직여 보기 — 묶음의 조각을 받은 뒤(C21), 두 워커의 듣개 여섯과 요청 셋(W18)
  'src/app/movetool.ts': 2,
  // 603차: CSV 조각을 받은 뒤 그 묶음이 아직 열려 있는지
  // 619차: 손이 끼일 데의 묶음을 받는 사이 닫았거나 이미 열었으면 열지 않음, 그 파일은 그새 닫았으면 저장하지 않음
  // 620차: 이어 움직이기의 묶음을 받는 사이 닫았거나 이미 열었으면 열지 않음, 그 파일은 그새 닫았으면 저장하지 않음
  'src/app/moveview.ts': 12,
  // 621차: 걸리는 데를 찾는 워커 — 이음이 바뀌었으면(그 표가 아니거나 그 워커가 아니면) 온 답을 버린다
  // 622차: 보려는 틈이 바뀌면 같은 워커에 다시 묻기(앞 틈의 답은 버린다 — 6 → 7)
  'src/app/linkview.ts': 7,
  'src/app/pinchview.ts': 1,
  // 598차: 검사표 — 묶음의 조각을 받은 뒤(C22), 읽고 저장하고 들이는 넷(C23)
  'src/app/inspecttool.ts': 1,
  // 599차: 공차 쌓기 — 묶음의 조각을 받은 뒤(C24)
  'src/app/stacktool.ts': 1,
  // 600차: 저장하는 조각을 받은 뒤 — 묶음을 닫았거나 다른 문서면 그만둔다(C25)
  'src/app/stackview.ts': 1,
  'src/app/inspectview.ts': 4,
  // 592차: 가공 견적의 워커 듣개 셋과 요청(W15)
  'src/app/quoteview.ts': 4,
  'src/app/drawset.ts': 1,
  // 595차: 앞 판을 읽는 워커의 듣개 셋과 요청, 다 읽은 뒤(W16)
  'src/app/revise.ts': 4,
  'src/app/revisefield.ts': 1,
  'src/app/setjob.ts': 5,
  'src/app/flatview.ts': 3,
  // 606차: 저장(W25). 607차: 워커의 듣개 셋과 요청은 접는 차례와 나눠 쓰는 askwork.ts에
  'src/app/nestview.ts': 1,
  'src/app/askwork.ts': 4,
  'src/app/stepsave.ts': 4,
  // 625차: 정보를 지운 STEP의 조각을 받기(C62)와 그 워커의 듣개 셋 · 요청(W62)
  'src/app/scrubview.ts': 4,
  [CLIENT]: 7,
  [ENTPICK]: 3,
  [EXACTD]: 1,
  [EXPT]: 1,
  'src/app/protocol.ts': 4,
  // 492차: 최근 문서 넣기가 가득 차 거절되면 가장 오래된 것을 지우고 다시 넣는 줄 하나 더(같은 add 안 차례 — 두 탭은 266차처럼 저장소 거래가 가림) 14 → 15
  // 556차: 넘기려고만 넣은 항목 빼기(dropPassed — 한 줄에 하나씩 차례로) 15 → 16
  [RECENT]: 16,
  [UPLOAD]: 1,
};

/** 막는 꼴 — 차례·살아 있음(문서·워커 같음)·깃발·막음(메뉴·단추)·지금 상태로·해 없음·사실(그 일에 대한 알림)·셈 밖·고침(338차)·판단 */
type Guard = '차례' | '살아 있음' | '깃발' | '막음' | '지금 상태로' | '해 없음' | '사실' | '셈 밖' | '고침' | '판단';
/** 사이에 사용자가 다른 일을 할 수 있는 자리 35(race-table.md와 같은 id)와 근거 원문 */
const SITES: [id: string, guard: Guard[], proof: [file: string, re: RegExp][]][] = [
  ['A1', ['살아 있음'], [[APP, /if \(!this\.viewer && !this\.doc && !this\.loading\) await this\.ensureViewer\(\);/]]],
  ['A2', ['차례'], [[APP, /if \(turn !== this\.openSeq\) return false;\s*const kind = sniffContainer\(head\);/]]],
  ['A3', ['차례'], [[APP, /const ok = await this\.load\(file\.name, read, 'local', attempt, onto, again, !!onto && this\.source\?\.hidden, !!onto && this\.source\?\.all\);\s*(?:\/\/[^\n]*\n\s*)*const d = ok \? this\.doc : null;/]]],
  ['A17', ['차례'], [[APP, /const got = await client\.bundle\(own \? \[\.\.\.own, \.\.\.many\] : many, show, !!to\);\s*\/\/[^\n]*\n\s*if \(seq !== this\.loadSeq \|\| turn !== this\.openSeq\) return false;/]]],
  // 556차: 부품 파일 더하기 — 연 조립의 원본을 읽는 사이 다른 것을 열거나 그만두면 묶기를 시작하지 않는다. 함께 공유한 파일들 — 최근 문서에서 읽는 사이 다른 것을 열면 버리고,
  // 연 뒤의 정리(넘기려고만 넣은 항목 빼기)는 그 id들에 대한 일이라 지금 문서와 상관없다
  ['A18', ['차례'], [[APP, /await to\.read\(ac\.signal, \(\) => \{\}, \(\) => \{\}\)\)\], name\)\];\s*if \(seq !== this\.loadSeq\) return false;/]]],
  ['A19', ['차례', '사실'], [[APP, /\(x\.kind === 'ok' \? \[x\.file\] : \[\]\)\);\s*if \(turn !== this\.openSeq\) return false;/], [APP, /await this\.recent\.dropPassed\(ids, ok \? this\.doc\?\.recentKey : undefined\);/]]],
  ['A4', ['차례'], [[APP, /const seq = \+\+this\.loadSeq;\s*this\.abort\?\.abort\(\);\s*this\.client\.cancel\(\);\s*const ac = new AbortController\(\);/]]],
  ['A5', ['차례'], [[APP, /QUALITY_OPTIONS\[quality\], hidden, placements: most \},\s*\);\s*if \(seq !== this\.loadSeq\) return false;/]]],
  ['A6', ['차례'], [[APP, /await nextPaint\(\);\s*if \(seq !== this\.loadSeq\) return false;\s*await this\.ensureViewer\(\);\s*if \(seq !== this\.loadSeq\) return false;/]]],
  ['A7', ['차례', '깃발'], [[APP, /if \(this\.recentReading === r\.id\) return false;\s*this\.recentReading = r\.id;\s*const turn = \+\+this\.openSeq;/]]],
  ['A8', ['차례'], [[APP, /const turn = \+\+this\.openSeq;\s*const list = await this\.recent\.list\(Infinity\);\s*if \(turn !== this\.openSeq\) return false;/]]],
  // 파일 주소로 열기(openurl): ?open 갈래 앞에 다른 사이트 확인 창 갈래(A10) — 차례는 그대로. 530차: 공유 받기 파일 수(q.files — 「한 번에 파일 하나만」 알림)를 함께 넘김
  ['A9', ['차례'], [[APP, /if \(q\.recent !== null\) await \(q\.recents \? this\.openShared\(q\.recents\) : this\.openRecentId\(q\.recent, q\.files\)\);\s*(?:\/\/[^\n]*\n\s*)*else if \(q\.open && q\.openSite && !\(await this\.confirmSite\(q\.openSite, q\.open\)\)\) history\.replaceState\([^\n]*\n\s*else if \(q\.open\) await this\.openUrl\(q\.openPage \?\? q\.open\);\s*else if \(q\.sample\) await this\.openSample\(\);/]]],
  // 파일 주소로 열기(openurl): 다른 사이트 확인 창을 기다리는 동안 — 모달(밑 화면을 누를 수 없음)이고, 그새 끌어 놓은 파일이 열리면 그 열기가 상자를 닫아(load dlg·showDoc closeDialog)
  // 「취소」와 같은 길(받기 없이 ?open만 지움)
  ['A10', ['막음', '지금 상태로'], [[APP, /\{ onClose: \(\) => resolve\(ok\) \},/], [APP, /if \(dlg\) closeDialog\(\);/]]],
  // 파일 주소로 열기(openurl): 주소 열기가 끝난 뒤 받은 주소(link)를 문서에 — load가 true면 그 문서를 막 보인 차례(그 사이 다른 일 없음)
  ['A11', ['차례'], [[APP, /\}, 'url', undefined, null, \(\) => this\.openUrl\(url\)\);\s*if \(ok && this\.doc\) this\.doc\.link = target\.url;/]]],
  // 공유용 HTML로 저장(sharehtml): 공유 모듈 받기·HTML 만들기 사이에 다른 파일을 열면 떠난 문서는 건네지 않는다(359차 꼴), 건넨 뒤에는 기록·알림만(그 일에 대한 사실)
  ['A12', ['살아 있음'], [[APP, /if \(!share \|\| this\.doc !== d\) return;/], [APP, /const html = await share\.shareHtml\([^\n]*\n\s*if \(this\.doc !== d\) return;/]]],
  ['A13', ['사실'], [[APP, /if \(\(await this\.deliver\(html, share\.shareHtmlName\(d\.name\)\)\) === 'cancelled'\) return;\s*trackExport\('html'\);/]]],
  // 위챗 알림(wechat): 띠 모듈을 받는 사이 언어를 바꾸면(다시 부름) 늦게 받은 앞 차례는 띠를 넣지 않는다 — 마지막 차례가 지금 화면 언어로 하나만
  ['A14', ['차례'], [[APP, /const turn = \+\+this\.wechatSeq;\s*const m = await import\('opencad-site-kit\/wechat'\)\.catch\(\(\) => null\);\s*if \(!m \|\| turn !== this\.wechatSeq\) return;/]]],
  // 535차: 첫 문서를 여는 동안 코어를 받으면 3D 보기를 만들어 본다 — 그사이 다른 열기·취소(차례)거나 올리는 단계에 들었으면(그 단계의 ensureViewer가 알림) 열기를 끊지 않는다
  ['A15', ['차례'], [[APP, /this\.ensureViewer\(\)\.catch\(\(e: unknown\) => \{\s*if \(seq !== this\.loadSeq \|\| shown \|\| e instanceof ChunkGone\) return;/]]],
  // 551차: 파일이 숨긴 형상도 보이기 — 여는 중이면 부르지 않고, 다시 해석하는 사이 다른 파일을 열거나 취소하면 load가 false라 새 문서를 건드리지 않는다
  ['A16', ['막음', '차례'], [[APP, /if \(!src \|\| !d \|\| this\.loading \|\| !!d\.hiddenShown === on\) return;[^!]*!;\s*const top = body\.scrollTop;\s*if \(!\(await this\.load\([^\n]*, on, src\.all\)\)\) return;/]]],
  // 608차: 조립 자리 모두 놓기 — 여는 중이거나 이미 모두 놓은 문서면 부르지 않고, 다시 해석하는 사이 다른 파일을 열면 load가 그만둔다(뒤에 할 일 없음)
  ['A20', ['막음', '차례'], [[APP, /if \(src && d && !this\.loading && !src\.all\) await this\.load\([^\n]*, src\.hidden, true\);/]]],
  ['R1', ['차례', '살아 있음'], [[APP, /const seq = \+\+this\.recentSeq;\s*const list = await this\.recent\.list\(\);\s*if \(seq !== this\.recentSeq\) return;/], [RECENT, /if \(!held \|\| \(a !== btn && a !== document\.body\)\) return;/]]],
  ['R2', ['사실'], [[APP, /this\.toast\('저장해 둔 파일을 찾지 못해 목록에서 지웠습니다\.', 'warn'\);\s*await this\.recent\.remove\(r\.id\);/]]],
  ['D1', ['살아 있음'], [[APP, /applyDocProps\(doc, u, broken\);\s*if \(this\.doc !== doc\) return;/], [CLIENT, /if \(!to \|\| to\.id !== m\.id\) return;/]]],
  ['D2', ['살아 있음'], [[APP, /if \(got && this\.doc === d\) this\.redrawExplode\(\);/]]],
  ['D3', ['살아 있음'], [[APP, /if \(!d \|\| this\.doc !== d \|\| !tool\) return;/], [APP, /this\.tweakDrops = this\.tweakDrops\.then\(\(\) => this\.dropTweaks\(f, d\)\)/]]],
  ['D4', ['살아 있음'], [[APP, /if \(this\.doc === d\) this\.viewer\?\.clearMeasureRefine\(\);/]]],
  ['D5', ['차례', '살아 있음'], [[APP, /if \(this\.applyingLink !== link\) return;\s*if \(this\.doc !== d\) return;/]]],
  ['D6', ['지금 상태로'], [[APP, /if \(this\.viewer\) tool\.attach\(this\.viewer\);\s*if \(this\.doc\?\.explode\) this\.applyLooks\(\);\s*this\.syncExplode\(\);/]]],
  ['D7', ['해 없음'], [[APP, /this\.tangents \?\?= new m\.TangentLock\(/]]],
  ['W1', ['살아 있음', '고침'], [[APP, /w\.onmessage = \(ev: MessageEvent<CheckResponse>\) => \{\s*(?:\/\/[^\n]*\n\s*)*if \(this\.checkWorker !== w\) return;\s*const m = ev\.data;/], [APP, /if \(m\.id !== id \|\| this\.doc !== d\) return;/]]],
  ['W2', ['살아 있음'], [[APP, /const fail = \(message\?: string, gone\?: Event\): void => \{\s*if \(this\.checkWorker !== w\) return;/]]],
  ['W3', ['차례'], [[CLIENT, /const id = \+\+this\.seq;/], [CLIENT, /const p = this\.pending\.get\(m\.id\);\s*if \(!p\) return;/]]],
  ['W4', ['살아 있음'], [[CLIENT, /const broken = \(message\?: string \| Error\): void => \{\s*if \(this\.worker !== w\) return;/]]],
  ['C1', ['막음', '사실'], [[IMAGEDLG, /closeDialog\(\);\s*save\(\{ \.\.\.o \}\);/], [MENU, /closeMenu\(\);\s*if \(hadFocus\) back\(\);[\s\S]{0,500}it\.run\(\);/]]],
  ['C2', ['막음', '사실'], [[APP, /const x = await this\.exporter\(\(\) => this\.exportMesh\(format, which\)\);\s*if \(!x\) return;/]]],
  ['C3', ['막음', '사실'], [[APP, /const x = await this\.exporter\(\(\) => this\.copyMeasureCsv\(\)\);\s*if \(!x\) return;/], [APP, /const x = await this\.exporter\(\(\) => this\.copyPmiCsv\(\)\);\s*if \(!x\) return;/]]],
  // 553차: 부품표 CSV — 조각을 받거나 부피 적분이 끝나기를 기다리는 사이 다른 파일을 열면 그만두고(적분을 멈춰도 ended가 풀려 매달리지 않는다), 다시 눌러도 한 번만
  ['C5', ['막음', '살아 있음', '깃발'], [[APP, /const x = await this\.exporter\(\(\) => this\.saveBomCsv\(\)\);\s*if \(!x \|\| this\.doc !== d\) return;/], [APP, /if \(d\.props\.csv\) return;\s*d\.props\.csv = true;\s*const same = await wait;\s*d\.props\.csv = false;\s*if \(!same\) return;/], [APP, /await new Promise<void>\(\(ok\) => \(d\.props\.ended = \(\) => \(ended\?\.\(\), ok\(\)\)\)\);\s*close\(\);\s*\}\s*return this\.doc === d;/]]],
  ['C6', ['사실'], [[APP, /'-parts\.csv'\)\)\) return;/], [APP, /tail\}`\)\)\) !== 'cancelled';/]]],
  // 558차: 고른 면 윤곽 DXF — 조각을 받는 사이 다른 파일을 열면 그만둔다(알림의 「다시 시도」도 그 문서일 때만)
  ['C8', ['막음', '살아 있음'], [[APP, /const x = await this\.exporter\(\(\) => void \(this\.doc === d && this\.saveFaceDxf\(pick\)\)\);\s*if \(!x \|\| this\.doc !== d\) return;/]]],
  // 559차: 단면 윤곽 DXF — 누른 때의 단면으로 저장한다. 조각과 곡면 정의를 받는 사이 다른 파일을 열면 그만둔다
  ['C9', ['막음', '살아 있음'], [[APP, /const x = await this\.exporter\(\(\) => void \(this\.doc === d && this\.saveSectionDxf\(\)\)\);\s*this\.fetchFaceSurfaces\(d\);\s*await this\.surfWait;\s*const v = this\.viewer;\s*if \(!x \|\| !v \|\| this\.doc !== d\) return;/]]],
  // 557차: 구멍 표 CSV — 조각을 받는 사이 다른 파일을 열면 그만둔다. 구멍 찾기 — 새 찾기 · 멈추기 · 다른 문서면 그 워커의 늦은 답을 버린다
  ['C7', ['막음', '살아 있음'], [[APP, /const x = await this\.exporter\(\(\) => this\.saveHoles\(rows, what\)\);\s*if \(!x \|\| !d \|\| this\.doc !== d\) return;/]]],
  // 560차: 단면 성질 — 조각과 곡면 정의를 받는 사이 다른 파일을 열거나 단면을 끄면 그만둔다. 셈은 받은 뒤의 단면으로 한 번에
  ['C10', ['막음', '살아 있음'], [[APP, /const x = await this\.exporter\(\(\) => void \(this\.doc === d && this\.sectionProps\(\)\)\);\s*this\.fetchFaceSurfaces\(d\);\s*await this\.surfWait;\s*const v = this\.viewer;\s*if \(!x \|\| this\.doc !== d \|\| !v\?\.section\) return;/]]],
  ['W5', ['살아 있음'], [['src/app/holesview.ts', /if \(st\.worker !== w \|\| \(m\.id && m\.id !== id\)\) return;/], ['src/app/holesview.ts', /if \(states\.get\(d\) !== st\) return;/]]],
  // 562차: 투영도 DXF(579차: 부품표를 넣으면 부피 적분이 끝나기도 기다린다) — 조각을 받는 사이 다른 파일을 열면 그만둔다. 다시 누르면 앞 셈을 멈추고, 새 문서가 뜨면 멈춘다(done이 null로 풀림). 끝난 뒤에도 같은 문서일 때만 건넨다
  ['C11', ['막음', '살아 있음'], [[APP, /const x = await this\.exporter\(again\);\s*if \(!x \|\| this\.doc !== d\) return;\s*\/\/[^\n]*\n\s*const parts = [^\n]*await this\.ent!\.partsFor\([^\n]*\n\s*if \(parts === null \|\| this\.doc !== d\) return;\s*this\.stopDrawing\?\.\(\);/], [APP, /if \(r && this\.doc === d\) await this\.saveDxf\(/]]],
  // 565차: 투영도 PDF 대화 상자 — 조각을 받는 사이 다른 파일을 열면 열지 않는다
  ['C12', ['막음', '살아 있음'], [[APP, /const x = await this\.exporter\(\(\) => void \(this\.doc === d && this\.showPdfDialog\(\)\)\);\s*if \(x && d && this\.doc === d\) openDialog\(/]]],
  ['W6', ['살아 있음'], [['src/app/projectrun.ts', /\.then\(\(s\) => \{\s*if \(off\) return;/], ['src/app/projectrun.ts', /if \(off \|\| \(m\.id && m\.id !== id\)\) return;/]]],
  // 582차: 조립한 방향으로 떼는 셈 — 다른 방식 · 다른 문서 · 막대를 닫으면 워커를 끝내고 늦은 답을 버린다. 답은 셈을 시킨 장면의 것으로 둔다
  ['W9', ['살아 있음'], [['src/app/unmakerun.ts', /if \(off \|\| \(m\.id && m\.id !== id\)\) return;/], ['src/app/explodebar.ts', /if \(this\.busy !== scene\) return;/]]],
  // 587차: 조립 차례 — 고칠 때마다 번호를 올려 앞 물음의 답을 버리고, 저장소에는 앞의 쓰기가 끝난 뒤에 쓴다. 조각을 받는 사이 다른 파일을 열면 열지 않는다
  // 588차: 판금 전개도 — 조각을 받는 사이 다른 파일을 열면 열지 않고, 대화 상자를 닫으면 워커를 끝내고 그리지 않는다
  ['C16', ['살아 있음'], [['src/app/projectmenu.ts', /if \(m && d && app\.doc === d\) m\.openFlat\(app, d\);/]]],
  ['C17', ['살아 있음'], [['src/app/projectmenu.ts', /if \(m && d && app\.doc === d\) m\.openStepSave\(app, d\);/]]],
  ['C62', ['살아 있음'], [['src/app/projectmenu.ts', /if \(m && d && app\.doc === d\) m\.openScrub\(app, d\);/]]],
  ['C18', ['살아 있음'], [['src/app/projectmenu.ts', /if \(m && d && app\.doc === d\) await m\.openSet\(app, d\);/]]],
  ['C19', ['살아 있음'], [['src/app/projectmenu.ts', /if \(m && d && app\.doc === d\) await m\.openQuote\(app, d\);/]]],
  ['C26', ['살아 있음'], [['src/app/projectmenu.ts', /if \(m && d && app\.doc === d\) m\.openNest\(app, d\);/]]],
  ['C20', ['살아 있음'], [['src/app/moldtool.ts', /if \(!m \|\| d\.mold \|\| !tools\.isConnected\) return;/]]],
  ['W17', ['차례', '살아 있음'], [['src/app/moldview.ts', /if \(this\.worker !== w \|\| \(m\.id && m\.id !== id\)\) return;/], ['src/app/moldview.ts', /if \(m && d\.mold === this\) void host\.saveDxf/]]],
  ['C21', ['살아 있음'], [['src/app/movetool.ts', /if \(!live\(\)\) return null;/], ['src/app/app.ts', /if \(this\.applyingLink !== link \|\| this\.doc !== d\) return;\n    this\.toolbar\.refresh\(\);/]]],
  ['C24', ['살아 있음'], [['src/app/stacktool.ts', /if \(!m \|\| !tools\.isConnected\) return;/]]],
  ['C28', ['살아 있음'], [['src/app/packtool.ts', /if \(!m \|\| !tools\.isConnected\) return;/], ['src/app/packview.ts', /same && d\.pack === this && this\.weigh\(\)/], ['src/app/packview.ts', /if \(!m \|\| d\.pack !== this\) return;/]]],
  ['C29', ['살아 있음'], [['src/app/coattool.ts', /if \(!m \|\| !tools\.isConnected\) return;/], ['src/app/coatview.ts', /same && d\.coat === this && go\(\)/], ['src/app/coatview.ts', /if \(!m \|\| d\.coat !== this\) return;/]]],
  ['C30', ['살아 있음'], [['src/app/pulltool.ts', /if \(!m \|\| !tools\.isConnected\) return;/], ['src/app/pullview.ts', /same && d\.pull === this && go\(\)/], ['src/app/pullview.ts', /if \(!m \|\| d\.pull !== this\) return;/]]],
  ['C31', ['살아 있음'], [['src/app/madetool.ts', /if \(!m \|\| !tools\.isConnected\) return;/], ['src/app/madeview.ts', /if \(this\.worker === w\) this\.hear\(m\);/], ['src/app/madeview.ts', /if \(this\.turn !== turn \|\| this\.phase !== 'busy'\) return;/], ['src/app/madeview.ts', /if \(this\.asked !== id\) return;/], ['src/app/madeview.ts', /if \(!m \|\| d\.made !== this\) return;/]]],
  ['C27', ['살아 있음'], [['src/app/draintool.ts', /if \(!m \|\| !tools\.isConnected\) return;/], ['src/app/drainview.ts', /if \(!m \|\| d\.drain !== this\) return;/]]],
  ['C25', ['살아 있음'], [['src/app/lifttool.ts', /if \(!m \|\| !tools\.isConnected\) return;/], ['src/app/liftview.ts', /same && d\.lift === this && this\.weigh\(\)/], ['src/app/liftview.ts', /if \(!m \|\| d\.lift !== this\) return;/]]],
  ['C22', ['살아 있음'], [['src/app/inspecttool.ts', /if \(!m \|\| !tools\.isConnected\) return;/]]],
  ['C23', ['차례', '살아 있음'], [['src/app/inspectview.ts', /if \(mine !== this\.seq\) return;/], ['src/app/inspectview.ts', /if \(!m \|\| d\.inspect !== this\) return;/], ['src/app/inspectview.ts', /if \(d\.inspect === this\) await host\.saveDxf/]]],
  ['W18', ['차례', '살아 있음'], [['src/app/linkview.ts', /if \(this\.worker !== w \|\| this\.table !== t\) return;/], ['src/app/moveview.ts', /if \(this\.worker !== w\) return;/], ['src/app/moveview.ts', /if \(this\.finder !== w \|\| ev\.data\.type === 'progress'\) return;/]]],
  ['W15', ['살아 있음'], [['src/app/quoteview.ts', /if \(off \|\| \(m\.id && m\.id !== id\)\) return;/], ['src/app/quoteview.ts', /if \(!dlg\.el\.isConnected \|\| host\.doc !== d\) return;/]]],
  ['W16', ['차례', '살아 있음'], [['src/app/revise.ts', /if \(m\.id && m\.id !== id\) return;/], ['src/app/revise.ts', /if \(off\) return null;/], ['src/app/revisefield.ts', /if \(cancel !== mine\) return;/]]],
  ['W20', ['차례'], [['src/app/bendwas.ts', /if \(worker !== w \|\| \(m\.id && m\.id !== id\) \|\| m\.type === 'progress'\) return;/], ['src/app/weldwas.ts', /if \(worker !== w \|\| \(m\.id && m\.id !== id\) \|\| m\.type === 'progress'\) return;/], ['src/app/millwas.ts', /if \(worker !== w \|\| \(m\.id && m\.id !== id\) \|\| m\.type === 'progress'\) return;/]]],
  ['W14', ['살아 있음'], [['src/app/findgroup.ts', /if \(st\.worker !== w \|\| \(m\.id && m\.id !== id\)\) return;/], ['src/app/findgroup.ts', /if \(states\.get\(d\) !== st\) return;/], ['src/app/findgroup.ts', /\(\) => drawn\?\.d === d, /], ['src/app/fitsview.ts', /if \(m && open\(\)\) void host\.saveDxf/], ['src/app/fastview.ts', /if \(m && open\(\)\) void host\.saveDxf/], ['src/app/bendview.ts', /if \(m && open\(\)\) await host\.saveDxf/], ['src/app/bendview.ts', /if \(!m \|\| !open\(\)\) return;/], ['src/app/weldview.ts', /if \(m && open\(\)\) await host\.saveDxf/], ['src/app/weldview.ts', /if \(!m \|\| !open\(\)\) return;/], ['src/app/millview.ts', /if \(m && open\(\)\) await host\.saveDxf/], ['src/app/millview.ts', /if \(!m \|\| !open\(\)\) return;/], ['src/app/printview.ts', /if \(m && open\(\)\) await host\.saveDxf/], ['src/app/moveview.ts', /if \(m && answer && d\.move === this\) void host\.saveDxf/], ['src/app/panelview.ts', /if \(m && pairs && \(host as \{ doc\?: StepDoc \| null \}\)\.doc === d\) void host\.saveDxf/]]],
  ['W13', ['차례', '살아 있음'], [['src/app/setjob.ts', /if \(m\.id && m\.id !== id\) return;/], ['src/app/drawset.ts', /if \(!file \|\| job !== mine \|\| !dlg\.el\.isConnected\) return;/]]],
  ['W12', ['살아 있음'], [['src/app/stepsave.ts', /if \(worker !== w \|\| \(m\.id && m\.id !== id\)\) return;/], ['src/app/stepsave.ts', /if \(!dlg\.el\.isConnected \|\| host\.doc !== d\) return;/]]],
  // 626차: 호스와 케이블 — 답이 오기 전에 줄을 고치면 그 답은 버리고 마지막 것만 다시 묻는다. 닫거나 다른 문서를 열면 워커를 끝낸다
  ['W63', ['차례', '살아 있음'], [['src/app/hoseview.ts', /if \(this\.worker !== w \|\| \(m\.id && m\.id !== this\.id\)\) return;/], ['src/app/hoseview.ts', /if \(this\.again \|\| !this\.busy\) return void \(this\.again && this\.ask\(\)\);/], ['src/app/hosetool.ts', /if \(!m \|\| !tools\.isConnected\) return;/], ['src/app/hoseview.ts', /if \(!m \|\| d\.hose !== this\) return;/]]],
  // 627차: 움직일 때의 호스 — 줄이나 움직임이 바뀌면 앞의 셈을 끝내고 새로 묻는다. 멈춰 있을 때의 답이 온 뒤에만 묻는다
  ['W64', ['차례', '살아 있음'], [['src/app/hosemoveview.ts', /if \(this\.worker !== w \|\| \(m\.id && m\.id !== id\)\) return;/], ['src/app/hosemoveview.ts', /if \(this\.waiting\) return this\.show\(\);/], ['src/app/hoseview.ts', /this\.ride\.drop\(\);/]]],
  ['W62', ['차례', '살아 있음'], [['src/app/scrubview.ts', /if \(worker !== w \|\| \(m\.id && m\.id !== ask\.id\)\) return;/], ['src/app/scrubview.ts', /if \(dlg\.el\.isConnected && host\.doc === d\) take\(/], ['src/app/scrubview.ts', /if \(signal\.aborted\) return;/]]],
  ['W11', ['살아 있음'], [['src/app/flatview.ts', /if \(m\.id && m\.id !== id\) return;/], ['src/app/flatview.ts', /if \(dlg\.el\.isConnected\) box\.replaceChildren\(\.\.\.drawn\(/]]],
  // 607차: 접는 차례 — 값이나 부품을 바꾸면 앞의 셈을 끝내고 새로 묻는다. 창을 닫거나 다른 문서를 열면 그리지 않는다
  ['W26', ['차례', '살아 있음'], [['src/app/foldview.ts', /halt\?\.\(\);\n {4}halt = null;/], ['src/app/foldview.ts', /if \(dlg\.el\.isConnected && host\.doc === d\) box\.replaceChildren\(/], ['src/app/foldview.ts', /closeDialog\(\);\n {6}if \(host\.doc !== d\) return;/]]],
  ['W25', ['살아 있음'], [['src/app/askwork.ts', /if \(off \|\| \(m\.id && m\.id !== id\)\) return;/], ['src/app/nestview.ts', /if \(dlg\.el\.isConnected && host\.doc === d\) box\.replaceChildren\(/], ['src/app/nestview.ts', /closeDialog\(\);\n {6}if \(host\.doc !== d\) return;/]]],
  ['W10', ['차례', '살아 있음'], [['src/app/steporder.ts', /if \(this\.worker !== w \|\| \(m\.id && m\.id !== this\.seq\)\) return;/], ['src/app/steporder.ts', /if \(this\.seq !== id\) return;/], ['src/app/steporder.ts', /writing = writing\.then\(/]]],
  ['C15', ['살아 있음'], [[APP, /if \(m && d && this\.doc === d\) m\.openSteps\(/]]],
  // 574차: 도면에 넣을 단면 — 누른 때의 평면을 더한다. 조각을 받는 사이 다른 파일을 열면 더하지도 열지도 않는다
  ['C14', ['막음', '살아 있음'], [[APP, /if \(x && this\.doc === d\) x\.addCut\(this, d, plane\);/], [APP, /if \(x && d && this\.doc === d\) x\.openCuts\(this, d\);/]]],
  // 566차: 앞 판과 견주기 — 조각을 받는 사이 다른 파일을 열면 그만둔다. 멈추거나 새 문서가 뜨면 그 워커를 끝내고 늦은 답을 버린다
  ['C13', ['살아 있음'], [[APP, /const m = await import\('\.\/compareview'\)\.catch\([^\n]*\n\s*if \(!m \|\| !d \|\| this\.doc !== d\) return;/]]],
  ['W8', ['살아 있음'], [['src/app/compareview.ts', /if \(gone\(\)\) return;\s*this\.making = null;/], ['src/app/comparepaper.ts', /const p = await s\.picture\(k\);\s*if \(s\.gone\(\)\) return null;/]]],
  ['W7', ['살아 있음'], [['src/app/compareview.ts', /if \(this\.worker !== w \|\| \(m\.id && m\.id !== req\.id\)\) return;/], ['src/app/compareview.ts', /if \(this\.abort\.signal\.aborted\) return resolve\(null\);/], ['src/app/compareview.ts', /if \(this\.abort\.signal\.aborted \|\| this\.at !== k \|\| !this\.here\(\)\) return;/], ['src/app/compareview.ts', /await this\.ask\(k\);\s*close\(\);\s*\}\s*this\.saving = false;\s*if \(this\.abort\.signal\.aborted\) return;/]]],
  ['C4', ['판단'], [[APP, /void Promise\.all\(\[import\('\.\/export'\), import\('\.\/selink'\), this\.loadExplode\(\)\]\)\.catch\(\(\) => \{\}\);/]]],
  [
    'L1',
    ['막음', '고침'],
    [
      [LANGMENU, /close\(true\); trigger\.disabled = true;/],
      // 448차: 받지 못한 언어 코드도 넘김(「다시 시도」 기억 열쇠 — langretry448), 그 사이 풀이 한 줄
      [I18N, /let want = language;\s*(?:\/\/[^\n]*\n\s*)?const fail = \(e: unknown, code: string\): void => \{\s*if \(code === want\) failed\?\.\(e, \(\) => void changeLanguage\(code\), code\);\s*\};/],
      [I18N, /want = next;\s*try \{ await loadLanguage\(next\); \} catch \(e\) \{ fail\(e, next\); return; \}\s*if \(next !== want\) return;/],
    ],
  ],
  ['L2', ['셈 밖'], [[I18N, /try \{ await loadLanguage\(language\); \} catch \(e\) \{ fail\(e, language\); language = 'ko'; \}/]]],
  ['S1', ['살아 있음'], [[APP, /const put = \(\) => this\.busyStage\.dataset\.stage === st &&/]]],
  ['T1', ['살아 있음'], [[EXPT, /if \(this\.host\.opened\(\) !== d\) return false;/]]],
  ['T2', ['사실'], [[EXPT, /how = await this\.host\.deliver\(/]]],
  ['T3', ['해 없음'], [[EXPT, /return !!data && this\.of\(d\)\.absorb\(data, /]]],
  ['M1', ['살아 있음'], [[ENTPICK, /if \(this\.ac !== ac\) return;/]]],
  ['M2', ['살아 있음'], [[EXACTD, /if \(job !== mine\) return;/]]],
  ['U1', ['해 없음'], [[UPLOAD, /if \(result !== 'disposed'\) onProgress\(1, 1\);/]]],
];

describe('338차 1부: 겹치는 일 표(소스 글)', () => {
  // 파일 주소로 열기(openurl): app.ts 기다림 줄 둘 더(다른 사이트 확인 창 — A10, 주소 열기 끝 — A11) 79 → 81
  // 공유용 HTML로 저장(sharehtml): 공유 모듈 받기(A12)·건네기(A13) 둘 더 81 → 83. 위챗 알림(wechat): 띠 모듈 받기(A14) 83 → 84. 492차 최근 문서 자리 내기 84 → 85.
  // 535차: 첫 문서 load의 코어 받기 뒤 3D 보기 만들기(A15) 85 → 86. 551차: 숨긴 형상도 보이기(A16) 86 → 87. 553차: 부품표 CSV(C5·C6) 87 → 89
  it('기다림 줄(await import·await this.·fetch·postMessage·onmessage·onerror·.then)이 파일마다 표와 같다(표 밖 새 자리면 그 자리의 막는 꼴을 정해 표에)', () => {
    const got: Record<string, number> = {};
    for (const [f, t] of TS) {
      const n = t.split('\n').filter((l) => WAIT.test(l)).length;
      if (n) got[f] = n;
    }
    expect(got).toEqual(WAITS);
  });

  it('사이에 다른 일을 할 수 있는 자리마다 막는 꼴의 근거 원문이 있다 — 338차 고침 둘(L1·W1), 판단 거리 하나(C4)', () => {
    const missing = SITES.flatMap(([id, , proof]) => proof.filter(([f, re]) => !re.test(textOf(f))).map(([f, re]) => `${id} ${f} ${re}`));
    expect(missing, `근거 원문이 없는 자리 ${missing.length}:\n${missing.join('\n')}`).toEqual([]);
    expect(new Set(SITES.map(([id]) => id)).size).toBe(SITES.length);
    expect([SITES.filter(([, g]) => g.includes('고침')).map(([id]) => id), SITES.filter(([, g]) => g.includes('판단')).map(([id]) => id)]).toEqual([['W1', 'L1'], ['C4']]);
  });

  it('워커 같음 확인은 모두 엄격 — 「지금 워커가 있을 때만」 버리는 느슨한 꼴(this.x && this.x !== w — NC 327차 어김) 0, 간섭 검사 워커 둘(소식·오류)·해석 워커 하나', () => {
    const loose = TS.flatMap(([f, t]) => [...t.matchAll(/this\.(\w+) && this\.\1 !== \w+\)/g)].map((m) => `${f}: ${m[0]}`));
    const app = textOf(APP);
    expect([loose, app.split('if (this.checkWorker !== w) return;').length - 1, textOf(CLIENT).split('if (this.worker !== w) return;').length - 1]).toEqual([[], 2, 1]);
  });
});

// ───────────────────────── 2부: 실제 앱 ─────────────────────────

const SAMPLE = new TextEncoder().encode(sampleStepText());
/** 끝나야 하는 상한(ms) */
const LIMIT_MS = 5_000;
const LOCALE = (l: string): string => join(ROOT, `site/locales/${l}.json`);
const EXPLODEBAR = join(ROOT, 'src/app/explodebar.ts');
/** 브라우저가 조각을 받지 못할 때의 까닭 글(Chrome 꼴 — 영어) */
const REASON = 'Failed to fetch dynamically imported module: https://example.test/opencad-step/assets/x-0.js';

/** 붙잡아 둔 약속과 놓는 함수 */
function held(): { p: Promise<void>; give: () => void } {
  let give!: () => void;
  const p = new Promise<void>((r) => (give = r));
  return { p, give };
}
/** 조각 공장이 보는 깃발과 붙잡은 약속(vi.doMock 공장 — 던진 공장은 기억하지 않아 다음 받기에 다시 부른다) */
const H = { explodeAsked: 0, explodeGate: held(), jaFails: true, zhFails: true, deGate: held(), enGate: held() };

/** 해석·검사 워커 대신(화면 쪽): 해석은 같은 해석 함수로(붙잡은 이름만 손으로 끝냄), 검사는 손으로 소식을 보낸다. 끈 뒤에도 손으로 보내는 소식은 그대로 보낸다 */
class FakeWorker {
  static made: FakeWorker[] = [];
  /** 해석을 붙잡을 파일 이름과 붙잡은 요청 */
  static hold = new Set<string>();
  static held = new Map<string, { w: FakeWorker; id: number }>();
  /** 마지막 해석 결과(늦은 소식에 싣는다) */
  static last: unknown = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  terminated = false;
  /** 검사 워커가 받은 요청 번호 */
  req = 0;
  readonly kind: 'parse' | 'check';
  constructor(_url: unknown, opts?: { name?: string }) {
    this.kind = opts?.name?.includes('check') ? 'check' : 'parse';
    FakeWorker.made.push(this);
  }
  postMessage(m: { id: number; type: string; name?: string; bytes?: ArrayBuffer; options?: ParseOptions }): void {
    if (this.kind === 'check') return void (this.req = m.id);
    if (m.type === 'parse' && FakeWorker.hold.has(m.name!)) return void FakeWorker.held.set(m.name!, { w: this, id: m.id });
    setTimeout(() => {
      if (this.terminated) return;
      if (m.type === 'parse')
        void parseStepFile(m.name!, m.bytes!, () => {}, m.options).then(
          (result) => {
            packSceneNormals(result.scene);
            FakeWorker.last = result;
            if (!this.terminated) this.onmessage?.({ data: { id: m.id, type: 'done', result } });
          },
          (e: unknown) => this.onmessage?.({ data: { id: m.id, type: 'error', message: String(e) } }),
        );
      else if (m.type === 'surfaces') this.onmessage?.({ data: { id: m.id, type: 'surfaces', data: null } });
    }, 0);
  }
  /** 손으로 소식 보내기(끈 뒤에도 — 브라우저보다 나쁜 쪽) */
  emit(data: unknown): void {
    this.onmessage?.({ data });
  }
  terminate(): void {
    this.terminated = true;
  }
}
/** 붙잡은 해석을 늦게 끝낸다(그 워커가 이미 끈 것이어도 끝 소식을 보낸다) — 그 워커 */
function release(name: string): FakeWorker {
  const h = FakeWorker.held.get(name)!;
  FakeWorker.held.delete(name);
  FakeWorker.hold.delete(name);
  h.w.emit({ id: h.id, type: 'done', result: FakeWorker.last });
  return h.w;
}

/** 앱이 쓰는 꼴만 가진 파일(jsdom File에는 arrayBuffer가 없다 — 253차와 같음) */
function fileOf(name: string, bytes: Uint8Array): File {
  return {
    name,
    size: bytes.length,
    type: '',
    lastModified: 0,
    arrayBuffer: async () => bytes.slice().buffer,
    slice: (s?: number, e?: number) => ({ arrayBuffer: async () => bytes.slice(s, e).buffer }),
  } as unknown as File;
}

/** 앱 안쪽(시험에서만 읽고 바꾼다 — 인스턴스에 덮은 것은 끝에 지워 원형으로) */
interface Inner {
  client: { busy: boolean };
  busyEl: HTMLElement;
  checkWorker: unknown;
  explodeBar: HTMLElement;
  explodeOpts: HTMLElement;
  recent: { add: (name: string, file: Blob) => Promise<boolean> };
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;

describe('338차 2부 실제 앱: 늦게 끝난 앞 일은 뒤 일의 결과를 덮지 않고, 닫은 것을 다시 열지 않고, 앞 문서·끈 일의 결과·오류를 섞지 않는다', () => {
  let root: HTMLElement;
  let app: StepApp;
  let inner: Inner;
  let unlocalize: (() => void) | null = null;
  const saved = { worker: g.Worker, getContext: HTMLCanvasElement.prototype.getContext, rect: Element.prototype.getBoundingClientRect, ro: g.ResizeObserver, mm: g.matchMedia, href: '', create: URL.createObjectURL, revoke: URL.revokeObjectURL };
  /** 잡히지 않은 약속 거부·예외(process·창) */
  const uncaught: string[] = [];
  const onRejection = (r: unknown): void => void uncaught.push(`unhandledRejection: ${errorText(r)}`);
  const onException = (e: unknown): void => void uncaught.push(`uncaughtException: ${errorText(e)}`);
  const onWindowError = (ev: ErrorEvent): void => void uncaught.push(`window error: ${ev.message}`);
  /** 사전을 받지 못한 알림(번역층 failed — main.ts처럼 앱 알림도 띄운다) */
  const fails: string[] = [];
  /** 최근 문서에 남긴 이름 */
  const added: string[] = [];
  /** 여러 it이 잇는 워커(①② 해석 A·C, ⑥ 검사 w2·w3) */
  const late: Record<string, FakeWorker> = {};

  beforeAll(async () => {
    fast = fastApp();
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(252~337차와 같은 목록 — 맨 위 곁효과는 뷰어 조각의 warmMerging 하나)
    await import('opencad-viewer3d/mergegl');
    await import('opencad-viewer3d/pickpreview');
    await import('../../src/app/viewerkit');
    await import('../../src/app/tangent');
    await import('../../src/app/export');
    await import('../../src/app/selink');
    await import('../../src/app/explodebar');
    await import('../../src/app/sample');
    await import('../../src/facesurf');
    // 분해 막대 조각은 붙잡고(③에서 놓는다 — 미리 받은 실제 모듈을 돌려준다), 사전 조각은 ④의 차례대로(일본어·중국어는 처음 받지 못함, 독일어는 늦게, 영어는 늦게 받지 못함)
    vi.doMock(EXPLODEBAR, async () => {
      H.explodeAsked++;
      await H.explodeGate.p;
      return vi.importActual(EXPLODEBAR);
    });
    vi.doMock(LOCALE('ja'), async () => {
      if (H.jaFails) throw new TypeError(REASON);
      return vi.importActual(LOCALE('ja'));
    });
    vi.doMock(LOCALE('zh-CN'), async () => {
      if (H.zhFails) throw new TypeError(REASON);
      return vi.importActual(LOCALE('zh-CN'));
    });
    vi.doMock(LOCALE('de'), async () => {
      await H.deGate.p;
      return vi.importActual(LOCALE('de'));
    });
    vi.doMock(LOCALE('en'), async () => {
      await H.enGate.p;
      throw new TypeError(REASON);
    });
    process.on('unhandledRejection', onRejection);
    process.on('uncaughtException', onException);
    window.addEventListener('error', onWindowError);
    saved.href = location.href;
    // jsdom에 없는 ResizeObserver·matchMedia는 하는 일 없는 꼴로(253~337차와 같음 — 넓은 화면: 패널이 열린다)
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
    // main.ts와 같은 차례: 앱 → 번역층(받지 못함은 앱 알림과 「다시 시도」) → start
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    inner = app as unknown as Inner;
    unlocalize = await installLocalization(root, (e, retry) => {
      fails.push(errorText(e));
      app.fail('고른 언어를 받지 못했습니다.', retry)(e);
    });
    await app.start();
    inner.recent.add = (name: string) => {
      added.push(name);
      return Promise.resolve(false);
    };
  });

  afterAll(() => {
    // 붙잡은 조각을 모두 놓는다(이미 놓았으면 아무 일 없음)
    H.explodeGate.give();
    H.deGate.give();
    H.enGate.give();
    for (const p of [EXPLODEBAR, LOCALE('ja'), LOCALE('zh-CN'), LOCALE('de'), LOCALE('en')]) vi.doUnmock(p);
    Reflect.deleteProperty(inner.recent, 'add');
    closeMenu();
    closeDialog();
    unlocalize?.();
    root.remove();
    history.replaceState(null, '', saved.href);
    process.off('unhandledRejection', onRejection);
    process.off('uncaughtException', onException);
    window.removeEventListener('error', onWindowError);
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
    URL.createObjectURL = saved.create;
    URL.revokeObjectURL = saved.revoke;
    fast.restore();
  });

  let fast: ReturnType<typeof fastApp>;
  /** 앱이 할 일이 없을 때까지(idle.ts) */
  const settle = (): Promise<void> => fast.settle();
  /** 조건이 설 때까지(상한) */
  const until = (what: string, ok: () => boolean): Promise<void> =>
    vi.waitFor(
      () => {
        if (!ok()) throw new Error(what);
      },
      { timeout: LIMIT_MS, interval: 10 },
    );
  const toasts = (): HTMLElement => root.querySelector<HTMLElement>('.toasts')!;
  /** 알림 칸 글(알림마다 통째) */
  const toastTexts = (): string[] => [...toasts().children].map((t) => t.textContent ?? '');
  const count = (text: string): number => toastTexts().filter((t) => t.includes(text)).length;
  const errorToasts = (): number => toasts().querySelectorAll('.toast.error').length;
  const lastCheck = (): FakeWorker => FakeWorker.made.filter((w) => w.kind === 'check').at(-1)!;
  /** 늘 같은 꼴: 다 열었음(덮개 닫힘·해석 빔) */
  const idle = (): [unknown, boolean, boolean] => [app.loading, inner.busyEl.hidden === true, inner.client.busy];
  /** 기대와 다르면 어긴 것 한 줄 */
  const want = (bad: string[], what: string, got: unknown, ok: unknown): void => {
    if (JSON.stringify(got) !== JSON.stringify(ok)) bad.push(`${what}: ${JSON.stringify(got)} — ${JSON.stringify(ok)}여야`);
  };

  it('① 파일 A를 해석하는 동안 B를 열고 B가 다 열린 뒤 A의 해석이 늦게 끝나도 화면·제목·최근 문서는 B — A의 알림 없음', async () => {
    const bad: string[] = [];
    FakeWorker.hold.add('race-a.stp');
    const a = app.openFile(fileOf('race-a.stp', SAMPLE));
    await until('A 해석 요청이 아직 워커에 닿지 않음', () => FakeWorker.held.has('race-a.stp'));
    const okB = await app.openFile(fileOf('race-b.stp', SAMPLE));
    await settle();
    late.a = release('race-a.stp');
    const okA = await a;
    await settle();
    want(bad, 'A·B 열기 결과', [okA, okB], [false, true]);
    want(bad, '문서·제목에 B·제목에 A', [app.doc?.name, document.title.includes('race-b.stp'), document.title.includes('race-a')], ['race-b.stp', true, false]);
    want(bad, '최근 문서에 남긴 것', added, ['race-b.stp']);
    want(bad, 'A 이름 알림·오류 알림', [toastTexts().filter((t) => t.includes('race-a')), errorToasts()], [[], 0]);
    want(bad, '덮개·해석(다 열었음)', idle(), [null, true, false]);
    want(bad, 'A의 워커는 끝냄', late.a.terminated, true);
    expect(bad, `어긴 것 ${bad.length}:\n${bad.join('\n')}`).toEqual([]);
  }, 20_000);

  it('② 파일 C를 여는 동안 「취소」하고 C의 해석이 늦게 끝나도 앞 문서(B) 그대로 — 취소 알림 하나, C의 문서·알림 없음', async () => {
    const bad: string[] = [];
    const before = app.doc;
    toasts().replaceChildren();
    FakeWorker.hold.add('race-c.stp');
    const c = app.openFile(fileOf('race-c.stp', SAMPLE));
    await until('C 해석 요청이 아직 워커에 닿지 않음', () => FakeWorker.held.has('race-c.stp'));
    app.cancel();
    const okC = await c;
    late.c = release('race-c.stp');
    await settle();
    want(bad, 'C 열기 결과·앞 문서 그대로·제목', [okC, app.doc === before, document.title.includes('race-b.stp'), document.title.includes('race-c')], [false, true, true, false]);
    want(bad, '취소 알림·C 알림·오류 알림', [count('열기를 취소했습니다.'), toastTexts().filter((t) => t.includes('race-c')), errorToasts()], [1, [], 0]);
    want(bad, '최근 문서·덮개·해석', [added, ...idle()], [['race-b.stp'], null, true, false]);
    want(bad, 'C의 워커는 끝냄', late.c.terminated, true);
    expect(bad, `어긴 것 ${bad.length}:\n${bad.join('\n')}`).toEqual([]);
  }, 20_000);

  it('③ 분해 막대를 열었다 조각이 오기 전에 닫으면, 늦게 온 조각은 막대를 다시 열지 않고 초점도 옮기지 않는다(조각은 막대에 칸만 끼움)', async () => {
    const bad: string[] = [];
    const d = app.doc!;
    // 문서를 보일 때 미리 받기 시작한 분해 조각을 공장이 붙잡고 있다(한 번만 받음)
    want(bad, '붙잡은 분해 조각 받기·손질 도구 없음', [H.explodeAsked, app.tweakTool], [1, null]);
    const canvas = app.viewer!.canvas;
    canvas.focus();
    app.toggleExplode(true);
    const opened = !inner.explodeBar.hidden;
    app.toggleExplode(false);
    const focus = document.activeElement;
    toasts().replaceChildren();
    H.explodeGate.give();
    await until('분해 조각이 아직 오지 않음', () => !!app.tweakTool);
    await settle();
    want(bad, '연 막대·늦게 온 뒤 막대 숨김·분해 열림·분해 정도', [opened, inner.explodeBar.hidden, app.explodeOpen, d.explode], [true, true, false, 0]);
    want(bad, '초점 그대로·알림 없음·막대에 끼운 칸', [document.activeElement === focus, toastTexts(), inner.explodeOpts.children.length > 0], [true, [], true]);
    expect(bad, `어긴 것 ${bad.length}:\n${bad.join('\n')}`).toEqual([]);
  }, 20_000);

  it('⑤ 내보내기(STL)를 빠르게 두 번 고르면 두 파일·알림 둘(설계 — 메뉴가 명령 앞에서 닫혀 같은 항목을 다시 고르려면 메뉴를 다시 연다), 잡히지 않은 거부 없음', async () => {
    const names: string[] = [];
    // jsdom에 없는 임시 주소는 하는 일 없는 꼴로(건넨 뒤 4초 거두기 시계가 늦게 울려도 되게 — 파일 끝에 되돌림)
    URL.createObjectURL = () => 'blob:race338';
    URL.revokeObjectURL = () => undefined;
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      names.push(this.download);
    });
    try {
      toasts().replaceChildren();
      await Promise.all([app.exportMesh('stl', 'visible'), app.exportMesh('stl', 'visible')]);
      expect([names, count('STL로 내보냈습니다'), errorToasts()]).toEqual([['race-b.stl', 'race-b.stl'], 2, 0]);
    } finally {
      click.mockRestore();
    }
  });

  it('⑥ 간섭 검사를 다시 누르거나 결과를 지우거나 새 문서를 연 뒤 앞 검사 워커가 늦게 보낸 쌍·끝 소식은 버린다(지운 결과가 다시 열리지 않고 「간섭 N쌍」 알림 없음)', async () => {
    const bad: string[] = [];
    const d = app.doc!;
    const [ia, ib] = d.scene.meshes.map((m) => m.id);
    const one = { pairs: [{ a: ia, b: ib, count: 1, trisA: [0], trisB: [0] }], tested: 1, ms: 1 };
    const none = { pairs: [], tested: 1, ms: 1 };
    toasts().replaceChildren();
    // (가) 두 번 눌러 앞 검사(w1)를 멈춘 뒤 w1의 늦은 쌍·끝
    app.runInterference();
    const w1 = lastCheck();
    app.runInterference();
    const w2 = lastCheck();
    w1.emit({ id: w1.req, type: 'pairs', result: one });
    w1.emit({ id: w1.req, type: 'done', result: one });
    await settle();
    want(bad, '(가) 다시 검사한 뒤 앞 워커의 늦은 쌍·끝 — 검사 중·결과·「간섭」 알림·지금 워커', [d.interference?.running, !!d.interference?.result, count('간섭'), inner.checkWorker === w2], [true, false, 0, true]);
    // 지금 검사(w2)는 그대로 끝난다(마지막 것이 이김)
    toasts().replaceChildren();
    w2.emit({ id: w2.req, type: 'pairs', result: none });
    w2.emit({ id: w2.req, type: 'done', result: none });
    await settle();
    want(bad, '(가) 지금 검사의 끝 — 검사 중·쌍 수·「찾지 못함」 알림·워커', [d.interference?.running, d.interference?.result?.pairs.length, count('간섭을 찾지 못했습니다'), inner.checkWorker], [false, 0, 1, null]);
    // (나) 결과 지우기 뒤 끝낸 워커(w2)의 늦은 쌍·끝
    app.clearInterference();
    toasts().replaceChildren();
    w2.emit({ id: w2.req, type: 'pairs', result: one });
    w2.emit({ id: w2.req, type: 'done', result: one });
    await settle();
    want(bad, '(나) 결과를 지운 뒤 늦은 쌍·끝 — 간섭 상태·「간섭」 알림', [d.interference ?? null, count('간섭')], [null, 0]);
    // (다) 검사 중 새 문서를 연 뒤 앞 문서 검사 워커(w3)의 늦은 쌍·끝
    app.runInterference();
    const w3 = lastCheck();
    const okD = await app.openFile(fileOf('race-d.stp', SAMPLE));
    await settle();
    const d2 = app.doc!;
    toasts().replaceChildren();
    w3.emit({ id: w3.req, type: 'pairs', result: one });
    w3.emit({ id: w3.req, type: 'done', result: one });
    await settle();
    want(bad, '(다) 새 문서 뒤 앞 문서 검사의 늦은 쌍·끝 — 연 문서·새 문서 간섭·「간섭」 알림·워커 끝냄·지금 워커', [okD && d2 !== d, d2.interference ?? null, count('간섭'), w3.terminated, inner.checkWorker], [true, null, 0, true, null]);
    late.w2 = w2;
    late.w3 = w3;
    expect(bad, `어긴 것 ${bad.length}:\n${bad.join('\n')}`).toEqual([]);
  }, 20_000);

  it('⑦ 끈 워커(지운 검사·앞 문서 검사·끊은 해석 둘)가 늦게 보낸 오류(onerror — 까닭 있음·없음, onmessageerror — 함께)는 지금 문서에 알림을 띄우지 않는다', async () => {
    const bad: string[] = [];
    const d = app.doc!;
    toasts().replaceChildren();
    for (const k of ['w2', 'w3', 'a', 'c']) {
      const w = late[k]!;
      w.onerror?.(new Event('error'));
      w.onerror?.({ message: `late ${k} boom`, preventDefault() {} });
      w.onmessageerror?.(new Event('messageerror'));
    }
    await settle();
    want(bad, '알림·오류 알림', [toastTexts(), errorToasts()], [[], 0]);
    want(bad, '문서 그대로·간섭 상태·지금 검사 워커·덮개·해석', [app.doc === d, d.interference ?? null, inner.checkWorker, ...idle()], [true, null, null, null, true, false]);
    expect(bad, `어긴 것 ${bad.length}:\n${bad.join('\n')}`).toEqual([]);
  }, 20_000);

  it('④ 언어를 잇달아 바꾸면(앞 사전이 늦게 옴 — 받지 못함 알림의 「다시 시도」는 언어 단추를 끄지 않아 메뉴와 겹친다) 마지막에 고른 언어로 남고, 늦게 실패한 앞 언어는 알림을 띄우지 않는다', async () => {
    const bad: string[] = [];
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const pick = (code: string): void => document.querySelector<HTMLButtonElement>(`.language-list [data-language="${code}"]`)!.click();
    const trigger = (): HTMLButtonElement => root.querySelector<HTMLButtonElement>('.language-control .language-trigger')!;
    const checked = (): string | null | undefined => document.querySelector('.language-list [aria-checked="true"]')?.getAttribute('data-language');
    const lang = (): string => document.documentElement.lang;
    const act = (): HTMLButtonElement => toasts().querySelector<HTMLButtonElement>('.toast-act')!;
    try {
      // (가) 일본어 사전을 받지 못함(알림과 「다시 시도」) → 메뉴로 독일어(사전이 늦게 옴) → 그사이 알림의 「다시 시도」로 일본어 → 독일어 사전이 옴
      toasts().replaceChildren();
      pick('ja');
      await until('일본어 받지 못함 알림이 아직 없음', () => fails.length === 1 && !!act());
      const retryJa = act();
      H.jaFails = false;
      pick('de');
      const blocked = trigger().disabled;
      retryJa.click();
      await until('일본어로 아직 바뀌지 않음', () => lang() === 'ja');
      H.deGate.give();
      await until('독일어 메뉴 고르기가 아직 끝나지 않음', () => !trigger().disabled);
      await settle();
      want(bad, '(가) 메뉴 고르는 동안 언어 단추 끔·마지막 언어(<html lang>·메뉴 고름)', [blocked, lang(), checked()], [true, 'ja', 'ja']);
      // (나) 연결이 끊긴 동안 중국어 사전을 받지 못함 → 메뉴로 영어(사전이 늦게 와 받지 못함) → 그사이 알림의 「다시 시도」로 중국어 → 영어 받지 못함이 늦게 옴.
      // 연결돼 있으면 「다시 시도」를 누른 글의 다음 알림은 「새로 고침」(225차 — (가)에서 누름)이라, 끊긴 동안 누른 것은 넘기지 않는 310차 길로 둘째 「다시 시도」를 연다
      const onLine = Object.getOwnPropertyDescriptor(navigator, 'onLine');
      Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => false });
      try {
        toasts().replaceChildren();
        pick('zh-CN');
        await until('중국어 받지 못함 알림이 아직 없음', () => fails.length === 2 && !!act());
        const retryZh = act();
        H.zhFails = false;
        pick('en');
        retryZh.click();
        await until('중국어로 아직 바뀌지 않음', () => lang() === 'zh-CN');
        H.enGate.give();
        await until('영어 메뉴 고르기가 아직 끝나지 않음', () => !trigger().disabled);
        await settle();
        want(bad, '(나) 마지막 언어·메뉴 고름·받지 못함 알림 수·남은 「다시 시도」', [lang(), checked(), fails.length, toasts().querySelectorAll('.toast-act').length], ['zh-CN', 'zh-CN', 2, 0]);
      } finally {
        if (onLine) Object.defineProperty(navigator, 'onLine', onLine);
        else Reflect.deleteProperty(navigator, 'onLine');
      }
    } finally {
      errors.mockRestore();
    }
    expect(bad, `어긴 것 ${bad.length}:\n${bad.join('\n')}`).toEqual([]);
  }, 20_000);

  it('처음부터 잡히지 않은 약속 거부·예외가 없다', () => {
    expect(uncaught).toEqual([]);
  });
});
