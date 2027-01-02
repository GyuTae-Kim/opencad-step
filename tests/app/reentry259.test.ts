// @vitest-environment jsdom
/**
 * 259차(재발 막기): 연타·재진입 — 오래 걸리는(await가 있는) 일을 시작하는 버튼·메뉴·키·끌어다 놓기를 빠르게 두 번 누르거나, 그 일이 끝나기 전에 같은 일·다른 일을
 * 또 시작해도 (가) 잡히지 않은 예외·약속 거부가 없고, (나) 같은 일을 두 번 하지 않거나(막음) 둘째가 첫째를 바르게 대신하며(마지막 것이 이김) 결과가 두 벌이거나 섞이지 않고,
 * (다) 바쁨 표시·덮개·막음이 남지 않고, (라) 초점이 갈 곳이 있다(리드가 적어 둔 기준).
 * - 감사 표(README 개발 절 259차 문단·.runtime 표와 같은 id): src 전체 .ts의 `void this.<일>(` 자리를 파일·이름마다 세어 표(CALLS)와 같다 — 표 밖으로 새 자리가 생기면 실패.
 *   자리마다 지키는 꼴(차례·깃발·막음·멱등·차례대로)의 근거 원문(GUARDS)과 259차 고침 줄(FIXES).
 * - 실제 앱(StepApp — jsdom, main.ts 차례: 앱 → 번역층 → start, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로, 간섭 검사 워커는 붙잡음 — latecb255 꼴):
 *   머리 줄 「예제 열기」 두 번·예제를 여는 사이 끌어 놓기·취소 바로 뒤 다시 열기·다시 삼각화 중 곡면 품질 또 바꿈(통과 — 근거),
 *   최근 문서 같은 줄 두 번(없음·못 읽음 알림 두 벌), 간섭 검사 중 보이는 메시가 하나일 때 다시 누름(「검사 중」이 남음), hashchange 둘(늦게 깬 앞 링크가
 *   뒤 링크 위에 고른 것·격리를 덮음), 손질 파일 두 번 놓기(뒤 파일이 알림 없이 버려짐) — 고치기 전 실패. 처음부터 잡히지 않은 약속 거부·예외 0.
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저(252~258차와 같은 목록). 13번: 기다림은 vi.waitFor(조건·상한)·마감 안 DOM 조용함뿐(횟수 고리 없음),
 *   기다림의 길이는 붙잡아 둔 약속으로 정한다.
 * src를 소스 글로 읽는다(ci-guard 12번 — 아래 파일의 부르는 자리·근거 줄을 바꾸면 이 시험도).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { productAt, productKeyOf, subtreeMeshIds } from '../../src/app/doc';
import { SAMPLE_NAME } from '../../src/app/files';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { errorText, type ParseOptions } from '../../src/app/protocol';
import type { RecentEntry, RecentRead } from '../../src/app/recent';
import { sampleStepText } from '../../src/app/sample';
import { fake2d, fakeGL } from './fakeview';
import { fastApp } from './idle';

const ROOT = join(__dirname, '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
/** src 아래 .ts 전부(저장소 기준 경로, 이름 차례) */
function tsFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir))
    .sort()
    .flatMap((f) => (statSync(join(ROOT, dir, f)).isDirectory() ? tsFiles(`${dir}/${f}`) : f.endsWith('.ts') ? [`${dir}/${f}`] : []));
}
const SRC: [file: string, text: string][] = tsFiles('src').map((f) => [f, read(f)]);
const textOf = (file: string): string => SRC.find(([f]) => f === file)?.[1] ?? read(file);

const APP = 'src/app/app.ts';
const CLIENT = 'src/app/client.ts';
const EXPT = 'src/app/explodetool.ts';
const IMAGEDLG = 'src/app/imagedlg.ts';
const MENU = 'src/app/menu.ts';
const RECENT = 'src/app/recent.ts';
const LANGMENU = 'node_modules/opencad-site-kit/i18n/language-menu.ts';

// ───────────────────────── 감사 표 ─────────────────────────

/** 파일 → `void this.<이름>(` 이름마다 부르는 수(259차 표 — 리드 셈 app.ts 28줄, 259차 V23이 끌어 놓은 손질 파일을 차례대로 잇는 줄로 바꿔 27 + app.ts 밖 둘) */
const CALLS: Record<string, Record<string, number>> = {
  [APP]: {
    // 462차: 문서를 연 뒤·hashchange 두 부름이 안내 메서드 applyAddressView 안 한 줄로(V27 — 늦게 깬 앞 링크는 그대로 applyingLink로 그만둠, hashnotice462)
    applyViewLink: 1,
    contextMenuAt: 1,
    copyMeasureCsv: 1,
    copyPmiCsv: 1,
    copyViewLink: 1,
    // 파일 주소로 열기(openurl): 내보내기 메뉴 「파일 링크 복사」·「주소로 열기」 상자의 열기(V28·V29)
    copyFileLink: 1,
    // 556차: GLB 둘(보이는 것 · 고른 것 — STL·OBJ와 같은 메뉴) 4 → 6
    exportMesh: 6,
    loadExplode: 1,
    openFile: 1,
    // 555차: 고르기 · 끌어 놓기 · 연결 프로그램은 함께 받은 파일을 보는 openFiles로(openFile 3 → 1 + 3) — 차례 번호(openSeq · loadSeq)가 지킨다
    openFiles: 3,
    openRecent: 1,
    openUrl: 1,
    openSample: 2,
    // 274차: 되살린 쪽(pageshow persisted)의 다시 읽기 하나를 더해 5 — 차례 번호(V5·V6 recentSeq)가 지킨다.
    // 283차: 숨었던 탭이 보일 때(visibilitychange)의 다시 읽기 하나를 더해 6 — 같은 차례 번호, 초점은 recentFocus(V5·V6 꼴)
    refreshRecent: 6,
    restoreTweaks: 1,
    retessellate: 2,
    saveImage: 1,
    // 공유용 HTML로 저장(sharehtml): 내보내기 메뉴 항목(V30)
    saveShareHtml: 1,
    // 553차: 내보내기 메뉴 「부품표 CSV로 저장」(V33)
    saveBomCsv: 1,
    // 558차: 내보내기 메뉴 「면 윤곽 DXF로 저장」(다시 누르면 파일 하나 더 — 부품표와 같음)
    saveFaceDxf: 1,
    // 559차: 내보내기 메뉴 「단면 윤곽 DXF로 저장」
    saveSectionDxf: 1,
    // 562차: 내보내기 메뉴 「투영도 DXF로 저장…」(세 항목이 한 줄 — V34)
    // 565차: 투영도 PDF 대화 상자의 「저장」 하나 더(1 → 2 — V35)
    saveProjection: 2,
    // 565차: 내보내기 메뉴 「투영도 PDF로 저장…」(V35)
    // 587차: 조립 차례의 목록에서 여는 것 하나 더(1 → 2)
    showPdfDialog: 2,
    // 587차: 알림의 「목록 보기」와 PDF 대화 상자의 「차례 고치기…」(V39 — 이미 열린 목록이면 그 탭을 보일 뿐)
    showSteps: 2,
    // 574차: 투영도 메뉴 「도면에 넣을 단면…」(V38)
    showCuts: 1,
    // 위챗 알림(wechat): 시작·언어 바꿈(V31 — 차례 번호로 마지막 것만 띠를 넣음)
    showWeChat: 2,
    savePng: 1,
    // 551차: 숨긴 형상 안내 알림의 「숨긴 형상도 보이기」(V32)
    showFileHidden: 1,
    // 562차: 투영도에 그릴 부품이 없음 하나 더(1 → 2)
    // 587차: 앞 파일의 차례를 이었다는 알림(2 → 3)
    toast: 3,
  },
  [EXPT]: { enterDistance: 1, importFile: 1 },
  // 567차: 고른 줄의 달라진 면을 묻기와 차이 CSV(V36). 570차: 차이 보고서 PDF(V37)
  'src/app/compareview.ts': { ask: 1, paper: 1, save: 1 },
  // 598차: 검사표 — 다시 열면 앞의 읽기를 끝내고(seq), 저장은 누른 때의 표를 떠 두고, 들이기는 고른 파일마다
  'src/app/inspectview.ts': { begin: 1, paper: 1, taken: 2 },
  // 628차: 가닥의 표 파일 — 고를 때마다 번호(turn)를 올려 앞 파일의 표가 뒤늦게 들어오지 않는다
  'src/app/wiresview.ts': { load: 1 },
  // 624차: 「두 면 사이 잇기」 — 다시 누르거나 면을 고치면 번호(seeking)가 바뀌어 앞의 찾기는 쉬는 데에서 그만둔다
  'src/app/stackview.ts': { join: 1 },
  // 617차: 전에 만든 부품 찾기 — 찾는 중이면 돌려보내고(phase), 겹쳐 보기는 번호를 올려 앞 물음의 답을 버린다
  'src/app/madeview.ts': { find: 1, show: 1 },
  // 587차: 조립 차례의 셈(V39 — 번호를 올려 앞 물음의 답은 버린다)
  'src/app/steporder.ts': { run: 3 },
  // STEP STL 변환 쪽(앱 밖 다른 쪽): 파일을 넣거나 다시 변환할 때 차례 돌리기(Q1 — 돌고 있으면 돌려보냄)
  'src/convert/queue.ts': { pump: 2 },
};

/** 지키는 꼴 — 차례: 차례 번호, 깃발: 바쁨 깃발로 둘째 거절, 막음: 누른 메뉴·상자가 명령 앞에서 닫힘·단추 disabled, 멱등, 차례대로, 살아 있음, 동기(셈 밖) */
type Guard = '차례' | '깃발' | '막음' | '멱등' | '차례대로' | '살아 있음' | '동기';
const GUARDS: [id: string, what: string, guard: Guard[], proof: [file: string, re: RegExp][]][] = [
  ['V1·V24·V25', '파일 열기(고르기·끌어 놓기·연결 프로그램) — 입구 차례', ['차례'], [[APP, /const turn = \+\+this\.openSeq;\s*const attempt = beginOpen\('local'/]]],
  // 294차: 예제를 여는 동안 둘째 누름은 앞 열기 그대로(sampleTurn 깃발 — 앞 해석을 끊고 처음부터 다시 하지 않음, doubletap294). 다른 입구가 그사이 차례를 올렸으면 새로 연다
  ['V2·V3', '예제 열기 두 번 — 여는 동안 둘째는 앞 열기 그대로(294차), 다른 열기 뒤면 차례를 올리고 앞 받기·해석을 버림, 덮개는 마지막 load가 닫음', ['깃발', '차례'], [
    [APP, /openSample\(\): Promise<boolean> \{\s*(?:\/\/[^\n]*\n\s*)+if \(this\.loading && this\.sampleTurn === this\.openSeq\) return Promise\.resolve\(false\);\s*\/\/ 255차[^\n]*\n\s*this\.sampleTurn = \+\+this\.openSeq;/],
    [APP, /const seq = \+\+this\.loadSeq;\s*this\.abort\?\.abort\(\);\s*this\.client\.cancel\(\);/],
    [APP, /\} finally \{\s*if \(seq === this\.loadSeq\) \{\s*this\.abort = null;\s*this\.setLoading\(null\);/],
  ]],
  ['V4', '최근 문서 손질 되살리기', ['살아 있음'], [[APP, /if \(got && this\.doc === d\) this\.redrawExplode\(\);/]]],
  ['V5·V6', '최근 목록 다시 그리기 — 마지막 차례만 그림, 지우기는 멱등, 초점은 누른 단추·body일 때만', ['차례', '멱등'], [
    [APP, /const seq = \+\+this\.recentSeq;\s*const list = await this\.recent\.list\(\);\s*if \(seq !== this\.recentSeq\) return;/],
    [APP, /this\.recentList\.replaceChildren\(/],
    [RECENT, /if \(!held \|\| \(a !== btn && a !== document\.body\)\) return;/],
  ]],
  ['V8·V22', '다시 삼각화 — 여는 중이면 돌려보내고 load 끝이 지금 값과 견줌', ['차례대로'], [
    [APP, /if \(!src \|\| !d \|\| this\.loading \|\| src\.quality === this\.display\.quality\) return false;/],
    [APP, /if \(done\) void this\.retessellate\(\);/],
    [APP, /if \(seq !== this\.loadSeq\) return false;\s*reading = false;\s*const size = buf\.byteLength;\s*\/\/ 177차[^\n]*\n\s*const quality = this\.display\.quality;/],
  ]],
  ['V10', '분해 조각 받기 — 같은 약속', ['멱등'], [[APP, /return \(this\.explodeLoad \?\?= import\('\.\/explodebar'\)/]]],
  ['V11·V12·E1', '알림·작업 메뉴·거리 칸 — await 없음', ['동기'], [
    [APP, /contextMenuAt\(clientX: number, clientY: number, pointerType\?: string\): boolean \{/],
    [EXPT, /enterDistance\(\): boolean \{/],
  ]],
  ['V13', '그림 저장 대화 상자 — 저장 앞에서 닫힘', ['막음'], [[IMAGEDLG, /closeDialog\(\);\s*save\(\{ \.\.\.o \}\);/]]],
  ['V14~V21', '내보내기 메뉴(PNG·STL·OBJ·GLB·CSV·보기 링크) — 고르면 명령 앞에서 메뉴가 닫힘', ['막음'], [[MENU, /closeMenu\(\);\s*if \(hadFocus\) back\(\);[\s\S]{0,500}it\.run\(\);/]]],
  ['E2', '손질 파일 고르기 — 읽은 뒤 그 문서인지', ['살아 있음'], [[EXPT, /if \(this\.host\.opened\(\) !== d\) return false;\s*return this\.importText\(d, text\);/]]],
  ['X1', '간섭 검사 두 번 — 새 차례, 앞 워커 소식은 버림', ['차례'], [
    [APP, /const id = \+\+this\.checkSeq;/],
    [APP, /if \(m\.id !== id \|\| this\.doc !== d\) return;/],
    [APP, /if \(this\.checkWorker !== w\) return;/],
  ]],
  ['X2', '질량 속성 — 받는 곳 하나', ['차례'], [[CLIENT, /this\.propsTo = \{ id, onUpdate \};/]]],
  ['X3', '곡면 정의 받기 — 받는 동안 0(바쁨)', ['깃발'], [
    [APP, /if \(this\.faceSurfs\.has\(d\) \|\| !this\.surfDocs\.has\(d\) \|\| this\.doc !== d\) return;\s*this\.faceSurfs\.set\(d, 0\);/],
  ]],
  ['X4', '언어 바꾸기 — 고르는 동안 언어 단추를 막고 finally에서 풂(site-kit)', ['막음'], [[LANGMENU, /close\(true\); trigger\.disabled = true;\s*try \{ await choose\(option\.code\); \} finally \{ trigger\.disabled = false;/]]],
  ['X5', '취소 두 번 — 여는 것이 없으면 돌아감', ['멱등'], [[APP, /cancel\(\): void \{\s*if \(!this\.loading\) return;/]]],
  // 파일 주소로 열기(openurl): 상자는 열기 앞에서 닫혀 둘째 누름이 없고(모달), 주소 입구도 차례를 잡는다(다른 열기와 겹치면 load 차례가 앞 받기를 버림)
  ['V28', '「주소로 열기」 상자의 열기 — 상자를 닫은 뒤 openUrl(입구 차례)', ['막음', '차례'], [
    [APP, /box\.close\(\);\s*void this\.openUrl\(input\.value\);/],
    [APP, /\+\+this\.openSeq;\s*\/\/ 352차\(①\)/],
  ]],
  ['V29', '파일 링크 복사 — 같은 링크 글을 다시 쓸 뿐', ['멱등'], [[APP, /const url = openUrlLink\(location\.href, link\);/]]],
  // 공유용 HTML로 저장(sharehtml): 메뉴가 명령 앞에서 닫히고(V14~V21과 같은 메뉴), 두 번 고르면 같은 파일을 한 번 더 건넬 뿐 — 기다린 뒤 같은 문서인지 본다
  ['V30', '공유용 HTML로 저장 — 메뉴가 닫힌 뒤 시작, 같은 문서일 때만 건넴', ['막음', '살아 있음'], [[APP, /if \(!share \|\| this\.doc !== d\) return;/]]],
  ['V32', '숨긴 형상도 보이기 · 다시 숨기기 — 여는 중이거나 이미 그 상태면 돌려보냄', ['깃발', '멱등'], [[APP, /if \(!src \|\| !d \|\| this\.loading \|\| !!d\.hiddenShown === on\) return;/]]],
  ['V33', '부품표 CSV로 저장 — 부피를 구하는 동안 다시 눌러도 한 번만 저장', ['막음', '깃발'], [[APP, /if \(d\.props\.csv\) return;\s*d\.props\.csv = true;/]]],
  // 562차: 셈이 도는 동안 다시 고르면 앞 셈을 멈추고(워커를 끝내고 null로 풂) 새로 — 두 파일이 겹쳐 나오지 않는다
  ['V34', '투영도 DXF로 저장 — 메뉴가 닫힌 뒤 시작, 다시 고르면 앞 셈을 멈춤', ['막음', '차례'], [
    [APP, /this\.stopDrawing\?\.\(\);\s*const job = x\.runProjection\(/],
    ['src/app/projectrun.ts', /stop = \(\) => end\(\(\) => resolve\(null\)\);/],
  ]],
  // 570차: 만드는 동안에는 시작 단추가 빠지고, 다시 불려도 버린다
  ['V37', '차이 보고서 PDF로 저장 — 만드는 동안 다시 불러도 한 번만', ['깃발'], [['src/app/compareview.ts', /if \(this\.making\) return;/], ['src/app/compareview.ts', /r && !making \? start : null,/]]],
  // 567차: 달라진 면을 셈하는 동안 다시 누르면 버린다. 같은 줄을 다시 물어도 물음은 한 번이다
  ['V36', '견준 차이 CSV로 저장 — 달라진 면을 기다리는 동안 다시 눌러도 한 번만 저장', ['깃발'], [
    ['src/app/compareview.ts', /if \(this\.saving\) return;\s*this\.saving = true;/],
    ['src/app/compareview.ts', /if \(this\.faces\.has\(k\)\) return Promise\.resolve\(\);\s*let w = this\.waits\.get\(k\);\s*if \(!w\) \{/],
  ]],
  // 574차: 메뉴가 닫힌 뒤 상자를 연다. 두 번 불려도 openDialog가 앞 상자를 닫고 하나만 둔다. 더하기는 이미 있는 단면이면 더하지 않는다
  ['V38', '도면에 넣을 단면 — 같은 단면을 두 번 더하지 않음', ['막음'], [['src/app/cutlist.ts', /if \(at < 0\) d\.cuts = \[\.\.\.list,/]]],
  // 587차: 셈하는 동안 누른 것은 받지 않는다(보이는 단계의 번호가 곧 바뀐다)
  ['V39', '조립 차례 고치기 — 셈하는 동안 다시 누르면 버리고, 목록은 문서마다 하나', ['깃발', '차례'], [['src/app/stepview.ts', /if \(this\.order\.busy !== null\) return;/], ['src/app/stepview.ts', /d\.stepList \?\?= new StepList\(/], ['src/app/steporder.ts', /const id = \+\+this\.seq;/]]],
  // 565차: 대화 상자의 「저장」은 상자를 닫고 부른다 — 둘째 누름이 닿을 단추가 없고, 셈은 V34와 같은 길
  ['V35', '투영도 PDF로 저장 — 메뉴가 닫힌 뒤 상자를 열고, 저장은 상자를 닫은 뒤 시작', ['막음', '차례'], [
    ['src/app/pdfdlg.ts', /closeDialog\(\);\s*save\(o\.how\);/],
    [APP, /\(how\) => void this\.saveProjection\(how, true\)/],
  ]],
  ['V31', '위챗 알림 띠 — 시작·언어 바꿈이 겹쳐도 마지막 차례만 띠 하나(앞 띠는 걷고 갈아 끼움)', ['차례'], [[APP, /if \(!m \|\| turn !== this\.wechatSeq\) return;/], [APP, /this\.wechatBar\?\.remove\(\);\s*this\.wechatBar = bar;/]]],
  ['Q1', 'STEP STL 변환 쪽 차례 — 파일 넣기·다시 변환이 겹쳐도 하나씩(돌고 있으면 돌려보내고 도는 고리가 새 파일까지 돈다), 다시 변환·비우기는 차례 번호로 늦은 결과를 버림', ['깃발', '차례'], [
    ['src/convert/queue.ts', /private async pump\(\): Promise<void> \{\s*if \(this\.running\) return;\s*this\.running = true;/],
    ['src/convert/queue.ts', /const live = \(\) => round === this\.round;/],
  ]],
];

/** 259차 고침(어김 꼴 넷 — 표 V7·V9·V27·V23·X1) */
const FIXES: [id: string, what: string, proof: [file: string, re: RegExp][]][] = [
  ['V7', '최근 문서 같은 줄을 읽는 동안 다시 누르면 둘째는 버림(바쁨 깃발 — 읽기가 끝나면 풂)', [
    [APP, /if \(this\.recentReading === r\.id\) return false;\s*this\.recentReading = r\.id;\s*const turn = \+\+this\.openSeq;\s*const got = await this\.recent\.read\(r\.id\);\s*if \(this\.recentReading === r\.id\) this\.recentReading = null;/],
  ]],
  ['V9·V27', '거는 보기 링크를 앱에 두고 두 기다림(분해·낱말 조각) 뒤 마지막 링크가 아니면 그만둠', [
    [APP, /if \(!v \|\| !d\) return;\s*\/\/ 259차[^\n]*\n\s*this\.applyingLink = link;/],
    [APP, /if \(this\.applyingLink !== link\) return;\s*if \(this\.doc !== d\) return;\s*if \(ok && link\.exm\)/],
    [APP, /const sel = await this\.linker\(\(\) => this\.applyViewLink\(link\)\);\s*if \(this\.applyingLink !== link\) return;\s*if \(!sel \|\| this\.doc !== d\) return;/],
  ]],
  ['V23', '끌어 놓은 손질 파일은 차례대로(앞 놓기를 끝까지 마친 뒤 — 줄은 거절되지 않게)', [[APP, /return void \(this\.tweakDrops = this\.tweakDrops\.then\(\(\) => this\.dropTweaks\(f, d\)\)\.catch\(console\.error\)\);/]]],
  ['X1', '앞 검사는 새 검사를 시작할 때만 멈춤(거절한 둘째는 건드리지 않음)', [
    [APP, /if \(meshes\.length < 2\) \{\s*this\.toast\('보이는 메시가 둘 이상이어야 간섭을 검사합니다\.', 'warn'\);\s*return;\s*\}\s*\/\/ 259차[^\n]*\n\s*this\.checkWorker\?\.terminate\(\);\s*const id = \+\+this\.checkSeq;/],
  ]],
];

describe('259차: 연타·재진입 감사 표', () => {
  it('`void this.<일>(` 자리가 파일·이름마다 표와 같다(표 밖 새 자리면 실패) — app.ts 49(274차 +1·283차 +1·462차 −1·파일 주소로 열기 +2·공유용 HTML +1·위챗 +2·551차 +1·553차 +1·555차 +1·556차 +2·558차 +1·559차 +1·562차 +2·565차 +2·574차 +1)·app.ts 밖 일곱(분해 도구 둘·STEP STL 변환 쪽 차례 둘·567차 견주기 둘·570차 하나)', () => {
    const got: Record<string, Record<string, number>> = {};
    for (const [f, t] of SRC) {
      for (const m of t.matchAll(/void this\.([a-zA-Z]+)\(/g)) {
        const at = (got[f] ??= {});
        at[m[1]!] = (at[m[1]!] ?? 0) + 1;
      }
    }
    expect(got).toEqual(CALLS);
    // 파일 주소로 열기(openurl): 파일 링크 복사·주소로 열기 상자 열기를 더해 28 → 30. 공유용 HTML로 저장(sharehtml) 30 → 31. 위챗 알림(wechat) 31 → 33. 551차 숨긴 형상도 보이기 33 → 34. 553차 부품표 CSV 34 → 35. 555차 함께 놓은 파일 35 → 36
    expect(Object.values(CALLS[APP]!).reduce((s, n) => s + n, 0)).toBe(49);
  });

  it('자리마다 지키는 꼴의 근거 원문이 있다', () => {
    expect(GUARDS.flatMap(([id, what, , proof]) => proof.filter(([file, re]) => !re.test(textOf(file))).map(([file, re]) => `${id} ${what} ${file} ${re}`))).toEqual([]);
  });

  it('259차 고침 줄(최근 문서 같은 줄 두 번·보기 링크 겹침·손질 파일 겹쳐 놓기·검사 중 거절한 둘째)', () => {
    expect(FIXES.flatMap(([id, what, proof]) => proof.filter(([file, re]) => !re.test(textOf(file))).map(([file, re]) => `${id} ${what} ${file} ${re}`))).toEqual([]);
    // 앞 검사를 끝내는 줄은 runInterference에 하나(거절 앞에는 없음)
    const run = /\n {2}runInterference\(\): void \{\n([\s\S]*?)\n {2}\}\n/.exec(textOf(APP))?.[1] ?? '';
    expect(run.match(/this\.checkWorker\?\.terminate\(\);/g)).toHaveLength(1);
    expect(run.indexOf('this.checkWorker?.terminate();') > run.indexOf('if (meshes.length < 2)')).toBe(true);
  });
});

// ───────────────────────── 실제 앱 ─────────────────────────

const SAMPLE = new TextEncoder().encode(sampleStepText());
/** 끝나야 하는 상한(ms) */
const LIMIT_MS = 5_000;
const NOT_FOUND = '저장해 둔 파일을 찾지 못해 목록에서 지웠습니다.';
const NOT_READ = '저장해 둔 파일을 지금 읽지 못했습니다. 잠시 뒤 다시 눌러 보세요.';
const ONE_MESH = '보이는 메시가 둘 이상이어야 간섭을 검사합니다.';
const CANCELLED = '열기를 취소했습니다.';
const BAD_TWEAK = '손질 파일을 읽지 못했습니다 — 이 앱에서 내보낸 분해 손질 JSON이 아닙니다.';
const OLD_TWEAK = '판 9의 손질 파일이라 불러오지 않았습니다 — 이 앱은 판 2까지 읽습니다.';

/** 해석·검사 워커 대신(화면 쪽): 해석은 같은 해석 함수로, 검사는 붙잡아 둔다(응답 없음 — 오래 걸리는 검사) */
class FakeWorker {
  static made: FakeWorker[] = [];
  /** 받은 해석 요청 수 */
  static parses = 0;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  terminated = false;
  readonly kind: 'parse' | 'check';
  constructor(_url: unknown, opts?: { name?: string }) {
    this.kind = opts?.name?.includes('check') ? 'check' : 'parse';
    FakeWorker.made.push(this);
  }
  postMessage(m: { id: number; type: string; name?: string; bytes?: ArrayBuffer; options?: ParseOptions }): void {
    if (this.kind === 'check') return;
    if (m.type === 'parse') FakeWorker.parses++;
    setTimeout(() => {
      if (this.terminated) return;
      if (m.type === 'parse')
        void parseStepFile(m.name!, m.bytes!, () => {}, m.options).then(
          (result) => {
            packSceneNormals(result.scene);
            if (!this.terminated) this.onmessage?.({ data: { id: m.id, type: 'done', result } });
          },
          (e: unknown) => this.onmessage?.({ data: { id: m.id, type: 'error', message: String(e) } }),
        );
      else if (m.type === 'surfaces') this.onmessage?.({ data: { id: m.id, type: 'surfaces', data: null } });
    }, 0);
  }
  terminate(): void {
    this.terminated = true;
  }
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
/** 글을 붙잡아 둘 수 있는 손질 파일(JSON) */
function tweakFile(name: string, text: () => Promise<string>): File {
  return { name, size: 64, type: 'application/json', lastModified: 0, text } as unknown as File;
}
const entry = (id: string): RecentEntry => ({ id, name: `${id}.stp`, size: SAMPLE.length, time: Date.now() });
/** 붙잡아 둔 약속과 놓는 함수 */
function held<T>(): { p: Promise<T>; give: (v: T) => void } {
  let give!: (v: T) => void;
  const p = new Promise<T>((r) => (give = r));
  return { p, give };
}
/** 창에 파일을 끌어다 놓는다(앱 bindWindow drop — 창 어디에나) */
function drop(file: File): void {
  const ev = new Event('drop', { cancelable: true });
  Object.defineProperty(ev, 'dataTransfer', { value: { types: ['Files'], files: [file] } });
  window.dispatchEvent(ev);
}

/** 앱 안쪽(시험에서만 읽고 바꾼다 — 인스턴스에 덮은 것은 끝에 지워 원형으로) */
interface Inner {
  client: { busy: boolean };
  busyEl: HTMLElement;
  source: { quality: string } | null;
  checkWorker: unknown;
  recent: { read: (id: string) => Promise<RecentRead>; remove: (id: string) => Promise<void> };
  openRecent(r: RecentEntry): Promise<boolean>;
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;

describe('259차 실제 앱: 두 번 누르거나 끝나기 전에 또 시작해도 하나만 하거나 마지막 것이 이기고, 알림·바쁨·초점이 남지 않는다', () => {
  let root: HTMLElement;
  let app: StepApp;
  let inner: Inner;
  let unlocalize: (() => void) | null = null;
  const saved = { worker: g.Worker, getContext: HTMLCanvasElement.prototype.getContext, rect: Element.prototype.getBoundingClientRect, ro: g.ResizeObserver, mm: g.matchMedia };
  /** 잡히지 않은 약속 거부·예외(process·창) */
  const uncaught: string[] = [];
  const onRejection = (r: unknown): void => void uncaught.push(`unhandledRejection: ${errorText(r)}`);
  const onException = (e: unknown): void => void uncaught.push(`uncaughtException: ${errorText(e)}`);
  const onWindowError = (ev: ErrorEvent): void => void uncaught.push(`window error: ${ev.message}`);

  beforeAll(async () => {
    fast = fastApp();
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(252~258차와 같은 목록 — 맨 위 곁효과는 뷰어 조각의 warmMerging 하나)
    await import('opencad-viewer3d/mergegl');
    await import('opencad-viewer3d/pickpreview');
    await import('../../src/app/viewerkit');
    await import('../../src/app/tangent');
    await import('../../src/app/export');
    await import('../../src/app/selink');
    await import('../../src/app/explodebar');
    await import('../../src/app/sample');
    await import('../../src/facesurf');
    process.on('unhandledRejection', onRejection);
    process.on('uncaughtException', onException);
    window.addEventListener('error', onWindowError);
    // jsdom에 없는 ResizeObserver·matchMedia는 하는 일 없는 꼴로(253~258차와 같음 — 넓은 화면: 패널이 열린다)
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
    // main.ts와 같은 차례: 앱 → 번역층 → start
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    inner = app as unknown as Inner;
    unlocalize = await installLocalization(root);
    await app.start();
  });

  afterAll(() => {
    closeMenu();
    closeDialog();
    unlocalize?.();
    root.remove();
    process.off('unhandledRejection', onRejection);
    process.off('uncaughtException', onException);
    window.removeEventListener('error', onWindowError);
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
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
  const titleSample = (): HTMLButtonElement => [...root.querySelectorAll<HTMLButtonElement>('.title-actions button')].find((b) => b.textContent?.includes('예제 열기'))!;
  /** 다 열었음: 문서 있음·덮개 닫힘·해석 빔 */
  const idle = (): boolean => !!app.doc && !app.loading && inner.busyEl.hidden && !inner.client.busy;
  /** 예제를 열고 다 열 때까지 — 연 문서 */
  async function sample(): Promise<NonNullable<StepApp['doc']>> {
    expect(await app.openSample()).toBe(true);
    await settle();
    return app.doc!;
  }
  const lastCheck = (): FakeWorker => FakeWorker.made.filter((w) => w.kind === 'check').at(-1)!;

  it('V2·V3 머리 줄 「예제 열기」를 연달아 두 번 누르면 해석 한 번·문서 하나·덮개 닫힘·오류 알림 없음(둘째가 첫째를 차례로 대신)', async () => {
    toasts().replaceChildren();
    const parses = FakeWorker.parses;
    const btn = titleSample();
    btn.click();
    btn.click();
    await until('예제가 아직 열리지 않음', idle);
    await settle();
    expect([app.doc?.name, FakeWorker.parses - parses, app.loading, inner.busyEl.hidden, errorToasts()]).toEqual([SAMPLE_NAME, 1, null, true, 0]);
  }, 20_000);

  it('V7 최근 문서 같은 줄을 읽는 동안 또 누르면(두 번 누름) 있으면 하나만 열린다', async () => {
    const reads: ReturnType<typeof held<RecentRead>>[] = [];
    inner.recent.read = () => {
      const h = held<RecentRead>();
      reads.push(h);
      return h.p;
    };
    try {
      toasts().replaceChildren();
      const parses = FakeWorker.parses;
      const r = entry('r259-ok');
      const a = inner.openRecent(r);
      const b = inner.openRecent(r);
      for (const h of reads) h.give({ kind: 'ok', file: fileOf('r259-ok.stp', SAMPLE) });
      const got = [await a, await b];
      await until('최근 문서가 아직 열리지 않음', idle);
      await settle();
      expect([got.filter(Boolean).length, app.doc?.name, FakeWorker.parses - parses, inner.busyEl.hidden, errorToasts()]).toEqual([1, 'r259-ok.stp', 1, true, 0]);
    } finally {
      Reflect.deleteProperty(inner.recent, 'read');
    }
  }, 20_000);

  it('V7 최근 문서 같은 줄을 읽는 동안 또 누르면, 저장한 파일이 없거나 못 읽어도 알림·목록 지우기는 한 번', async () => {
    for (const kind of ['missing', 'error'] as const) {
      const reads: ReturnType<typeof held<RecentRead>>[] = [];
      let removed = 0;
      inner.recent.read = () => {
        const h = held<RecentRead>();
        reads.push(h);
        return h.p;
      };
      inner.recent.remove = async () => void removed++;
      try {
        toasts().replaceChildren();
        const r = entry(`r259-${kind}`);
        const a = inner.openRecent(r);
        const b = inner.openRecent(r);
        for (const h of reads) h.give({ kind });
        expect([kind, await a, await b]).toEqual([kind, false, false]);
        await settle();
        expect([kind, count(NOT_FOUND), count(NOT_READ), removed]).toEqual(kind === 'missing' ? [kind, 1, 0, 1] : [kind, 0, 1, 0]);
      } finally {
        Reflect.deleteProperty(inner.recent, 'read');
        Reflect.deleteProperty(inner.recent, 'remove');
      }
    }
  }, 20_000);

  // 둘째 바꿈이 해석 앞(파일을 다시 읽는 사이)이면 그 해석이 지금 값을 읽어 한 번(load — 읽은 뒤 품질을 잡는다), 해석 뒤면 load 끝이 견줘 한 번 더(178차) — 많아야 두 번
  it('V22 다시 삼각화 중 곡면 품질을 또 바꾸면 마지막 품질로 끝난다(해석 앞이면 한 번)·덮개 닫힘', async () => {
    if (!app.doc) await sample();
    toasts().replaceChildren();
    const name = app.doc!.name;
    const parses = FakeWorker.parses;
    try {
      app.setDisplay({ quality: 'fine' });
      expect(!!app.loading).toBe(true);
      app.setDisplay({ quality: 'finest' });
      await until('마지막 품질로 아직 끝나지 않음', () => idle() && inner.source?.quality === 'finest');
      await settle();
      expect([app.doc?.name, inner.source?.quality, FakeWorker.parses - parses, inner.busyEl.hidden, errorToasts()]).toEqual([name, 'finest', 1, true, 0]);
    } finally {
      app.setDisplay({ quality: 'normal' });
      await until('보통 품질로 아직 돌아오지 않음', () => idle() && inner.source?.quality === 'normal');
      await settle();
    }
  }, 30_000);

  it('V24 예제를 여는 사이 STEP 파일을 끌어다 놓으면 놓은 파일만 열린다(해석 한 번)', async () => {
    toasts().replaceChildren();
    const parses = FakeWorker.parses;
    titleSample().click();
    drop(fileOf('drop259.stp', SAMPLE));
    await until('놓은 파일이 아직 열리지 않음', () => idle() && app.doc?.name === 'drop259.stp');
    await settle();
    expect([app.doc?.name, FakeWorker.parses - parses, errorToasts()]).toEqual(['drop259.stp', 1, 0]);
  }, 20_000);

  it('X5 여는 중 「취소」를 두 번 누르고 바로 다시 열면 취소 알림 하나·덮개 닫힘·초점은 3D 보기, 다시 연 예제가 열린다', async () => {
    if (!app.doc) await sample();
    toasts().replaceChildren();
    titleSample().click();
    expect(!!app.loading).toBe(true);
    const cancel = inner.busyEl.querySelector<HTMLButtonElement>('button')!;
    cancel.focus();
    cancel.click();
    cancel.click();
    app.cancel();
    expect([app.loading, inner.busyEl.hidden, count(CANCELLED), document.activeElement === app.viewerRef?.canvas]).toEqual([null, true, 1, true]);
    const before = app.doc;
    titleSample().click();
    await until('다시 연 예제가 아직 열리지 않음', () => idle() && app.doc !== before);
    await settle();
    expect([app.doc?.name, count(CANCELLED), errorToasts(), inner.busyEl.contains(document.activeElement)]).toEqual([SAMPLE_NAME, 1, 0, false]);
  }, 20_000);

  it('X1 간섭 검사를 두 번 누르면 앞 검사를 멈추고 새 검사 하나만 돈다', async () => {
    if (!app.doc) await sample();
    toasts().replaceChildren();
    try {
      app.runInterference();
      const w1 = lastCheck();
      app.runInterference();
      const w2 = lastCheck();
      expect([w1 !== w2, w1.terminated, w2.terminated, app.doc!.interference?.running, inner.checkWorker === w2, toastTexts()]).toEqual([true, true, false, true, true, []]);
    } finally {
      app.clearInterference();
    }
  });

  it('X1 간섭 검사 중 이것만 보기로 보이는 메시가 하나일 때 다시 누르면 「둘 이상」 알림 하나 — 「검사 중」이면 도는 검사 워커가 있다', async () => {
    if (!app.doc) await sample();
    const d = app.doc!;
    // 그물 하나만 품은 마디(이것만 보기로 보이는 메시가 하나)
    const key = d.scene.meshes.map((m) => productKeyOf(d.products, m.id)).find((k) => !!k && subtreeMeshIds(productAt(d.products, k)!).length === 1);
    expect(key).toBeTruthy();
    toasts().replaceChildren();
    try {
      app.runInterference();
      const w = lastCheck();
      app.selectKey(key!);
      expect(app.isolateSelection('hide')).toBe(true);
      expect(d.scene.meshes.filter((m) => app.isVisible(m.id)).length).toBe(1);
      app.runInterference();
      expect([count(ONE_MESH), d.interference?.running, lastCheck() === w, w.terminated, inner.checkWorker === w]).toEqual([1, true, true, false, true]);
    } finally {
      app.unisolate();
      app.clearSelection();
      app.clearInterference();
    }
  });

  it('V27 열린 문서에 보기 링크가 잇달아 오면(hashchange 둘) 늦게 깬 앞 링크가 뒤 링크 위에 고른 것·격리를 덮지 않는다', async () => {
    if (!app.doc) await sample();
    const d = app.doc!;
    const key = d.scene.meshes.map((m) => productKeyOf(d.products, m.id)).find((k) => !!k)!;
    app.selectKey(key);
    app.isolateSelection('hide');
    const one = new URL(app.viewLinkUrl(null).url).hash;
    app.unisolate();
    app.clearSelection();
    const two = new URL(app.viewLinkUrl(null).url).hash;
    expect([one.includes('sel:'), one.includes('iso:'), two.includes('sel:')]).toEqual([true, true, false]);
    const base = location.pathname + location.search;
    toasts().replaceChildren();
    try {
      history.replaceState(null, '', base + one);
      window.dispatchEvent(new Event('hashchange'));
      history.replaceState(null, '', base + two);
      window.dispatchEvent(new Event('hashchange'));
      await settle();
      expect([app.doc === d, d.selKey ?? null, !!d.vis.isolated, !!d.dim, errorToasts()]).toEqual([true, null, false, false, 0]);
    } finally {
      history.replaceState(null, '', base);
      app.unisolate();
      app.clearSelection();
    }
  }, 20_000);

  it('V23 손질 파일을 읽는 사이 또 놓으면 뒤 파일도 제 결과를 알리고(알림 없이 버려지지 않음) 막대는 처음처럼 닫힌다', async () => {
    if (!app.doc) await sample();
    await until('분해 조각을 아직 받지 않음', () => !!app.tweakTool);
    if (app.explodeOpen) app.toggleExplode(false);
    await settle();
    toasts().replaceChildren();
    const a = held<string>();
    const b = held<string>();
    let asked = false;
    drop(tweakFile('a259.json', () => a.p));
    drop(
      tweakFile('b259.json', () => {
        asked = true;
        return b.p;
      }),
    );
    a.give('not json');
    await settle();
    await until('뒤 파일을 아직 읽지 않음', () => asked);
    b.give('{"format":"opencad-step-explode","v":9}');
    await settle();
    expect([count(BAD_TWEAK), count(OLD_TWEAK), app.explodeOpen, errorToasts()]).toEqual([1, 1, false, 0]);
  }, 20_000);

  it('처음부터 잡히지 않은 약속 거부·예외가 없다', () => {
    expect(uncaught).toEqual([]);
  });
});
