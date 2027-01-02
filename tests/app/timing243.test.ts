// @vitest-environment jsdom
/**
 * 243차(WCAG 2.2.1 Timing Adjustable — 재발 막기): 앱이 띄우고 시간이 지나면 저절로 닫는 내용은 읽고 누를 시간이 모자랄 수 있다. 기준(리드가 적어 둔 것):
 * (가) 누를 것(동작 단추)이 든 내용은 시간으로 닫지 않거나, 올림·초점이 든 동안 시간을 멈추고 떠난 뒤 처음 시간 이상을 다시 준다(동작을 다른 자리에서도 할 수 있으면 그 근거),
 * (나) 읽기만 하는 내용은 같은 글이 다른 자리에 남거나 올림·초점 동안 멈추면 통과(둘 다 아니고 오류·경고면 고칠 거리), (다) 닫는 데 시간을 쓰지 않는 길(✕·Esc).
 * 일이 끝나면 닫히는 것(여는 중 덮개·진행 막대)과 사건으로 닫히는 것(한도 셋에 밀림·다른 동작에 거둠)은 셈 밖.
 * - 시간으로 닫는 길은 알림 칸 공통 도우미 하나(dom.ts pushToast의 setTimeout(close, ms) — 283차부터 처음·다시 셈·탭이 다시 보인 뒤를 arm 하나로): 앱 toast가 모든 알림을 그리로 넘기고(160차),
 *   올림·초점이면 멈추고 둘 다 떠나면 처음 시간을 다시 센다. 감사 표(ROWS — README 개발 절 243차 문단): 갈래 17, 띄우는 자리 62(동작 든 자리 11·읽기만 51), 어기는 것 0.
 * - 띄우는 자리 셈(소스 글): src 전체 .ts에서 알림을 부르는 꼴(this.toast·host.toast·showError·fail·문맥 안내 toast)을 파일마다 세어 ROWS의 자리 수 + 넘기는 자리(PASS)와 같다
 *   — 새 알림 자리가 생기면 갈래에 넣어야 통과. pushToast를 부르는 자리는 앱 toast 하나.
 * - 시계 자리(CLOCKS — setTimeout 자리마다 일, hover239 TIMERS와 같은 셈이어야 함 — 이 시험이 그 표도 읽어 견준다): 보이는 내용을 닫는 것은 pushToast 둘뿐,
 *   setInterval·animationend·transitionend·@keyframes는 모름 꼴 막대 하나(510차), requestIdleCallback은 해석 워커 미리 띄우기 하나, 스타일시트 전환은 진행 막대 폭·손잡이 색뿐.
 * - 실제 앱 알림(StepApp toast·fail·showError·문맥 안내, jsdom·가짜 시계): 갈래·시간마다 끝 무렵에 올리거나 동작 단추(없으면 ✕)에 초점을 두면 10분이 지나도 남고(동작 단추도),
 *   떠나면 처음 시간을 다시 준 뒤 닫히며, ✕는 시간을 쓰지 않고 곧 닫는다. 받기 실패의 둘째 단추(새로 고침)도, 문맥 잃음 안내는 20시간이 지나도 남는다.
 * src를 소스 글로 읽는다(ci-guard 12번 — 알림 부르는 줄·시계 줄을 바꾸면 이 시험도).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { h } from '../../src/app/dom';
import { CONTEXT_RESTORED_MESSAGE, watchGraphicsContext } from '../../src/app/gpucontext';
import { StepApp } from '../../src/app/app';
import { IFC_MESSAGE } from '../../src/app/protocol';

const ROOT = join(__dirname, '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
/** src 아래 .ts 전부(저장소 기준 경로, 이름 차례) */
function tsFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir))
    .sort()
    .flatMap((f) => (statSync(join(ROOT, dir, f)).isDirectory() ? tsFiles(`${dir}/${f}`) : f.endsWith('.ts') ? [`${dir}/${f}`] : []));
}
const SRC: [file: string, text: string][] = tsFiles('src').map((f) => [f, read(f)]);
const textOf = (file: string): string => SRC.find(([f]) => f === file)?.[1] ?? '';
/** 줄머리 주석(/** … *\/·//)을 뺀 코드 */
const codeOf = (t: string): string => t.replace(/^\s*\/\*[\s\S]*?\*\//gm, '').replace(/^\s*\/\/.*$/gm, '');

const APP = 'src/app/app.ts';
const DOM = 'src/app/dom.ts';
const MAIN = 'src/app/main.ts';
const EXPT = 'src/app/explodetool.ts';
const BAR = 'src/app/explodebar.ts';
const PANEL = 'src/app/panel.ts';
const SECT = 'src/app/sectionbar.ts';
const PROPS = 'src/app/propsview.ts';
const GPU = 'src/app/gpucontext.ts';
const NOTICE = 'src/app/opennotice.ts';

// ───────────────────────── 감사 표 ─────────────────────────

type Kind = 'info' | 'warn' | 'error';
/** 판정 — 가: 동작이 든 내용(올림·초점이면 멈춤·떠나면 처음 시간), 나: 읽기만(멈춤 또는 다른 자리), keep: 20시간 넘음(되찾으면 닫음) */
type Verdict = '가' | '나' | 'keep';
interface Row {
  id: string;
  what: string;
  /** 종류·시간(ms) — 갈래 안에서 바뀌면 여럿 */
  times: [Kind, number][];
  /** 든 동작(단추 글) — null이면 읽기만 */
  action: string | null;
  /** 같은 글·같은 동작이 남는 다른 자리(없으면 null — 멈춤으로 통과) */
  elsewhere: string | null;
  verdict: Verdict;
  /** 띄우는 자리 수(「파일 부르는 꼴」 → 수) */
  sites: Record<string, number>;
  /** 근거 원문(파일·정규식·맞는 수 — 없으면 하나 이상) */
  proof: [file: string, re: RegExp, count?: number][];
}
const H = 60 * 60 * 1000;
const ROWS: Row[] = [
  {
    id: 'A1',
    // 301차: 판이 또 바뀌면 앞 알림을 떼고 하나만, 다른 탭이 고른 새 판으로 넘겨받았으면 누름이 바로 다시 읽기(swupdate301)
    what: '새 판 알림(사이트 키트가 같은 워커에 한 번 — 판이 바뀌면 하나만)',
    times: [['info', 60_000]],
    action: '새로 고침',
    elsewhere: null,
    verdict: '가',
    sites: { [`${APP} toast`]: 1 },
    proof: [[APP, /off = this\.toast\('새 버전이 있습니다\.', 'info', 60_000, \{ label: '새로 고침', run: \(\) => \(sw\.controller === was \? apply\(\) : page\.reload\(\)\) \}\)/]],
  },
  {
    id: 'A2',
    // 301차: 간섭 검사 워커 파일을 받지 못함 하나 더(6 → 7 — swupdate301)
    what: '열 때 받는 조각(내보내기·보기 링크·분해 넷·언어 사전·간섭 검사 워커·투영도 워커·견주기·떼는 차례)을 받지 못함 — 또 받지 못하면 같은 글 알림 하나에 「새로 고침」(225차)',
    times: [['warn', 8000]],
    action: '다시 시도',
    elsewhere: '같은 명령을 다시(내보내기 메뉴·보기 링크 단추·분해 단추·언어 메뉴·간섭 검사 단추·「앞 판과 견주기…」)',
    verdict: '가',
    // 공유용 HTML로 저장(sharehtml): 공유 모듈을 받지 못함 하나 더(7 → 8 — 다시 시도는 그 저장을 처음부터)
    // 562차: 투영도 워커 파일을 받지 못함 하나 더(8 → 9 — 다시 시도는 그 저장을 처음부터)
    // 566차: 앞 판과 견주기 조각을 받지 못함 하나 더(9 → 10 — 다시 시도는 그 파일과 처음부터)
    // 582차: 조립한 방향으로 떼는 셈의 검사 워커 파일을 받지 못함 하나 더(10 → 11 — 다시 시도는 그 셈을 처음부터)
    // 587차: 조립 차례의 목록 조각을 받지 못함 하나 더(11 → 12 — 다시 시도는 그 목록 열기를 처음부터)
    // 588차: 판금 전개도 조각을 받지 못함(projectmenu.ts). 589차: 고른 부품의 STEP 저장 조각도. 590차: 부품 도면 조각도. 592차: 가공 견적 조각도. 606차: 원판에 앉히는 조각도. 607차: 접는 차례 조각도. 625차: 정보를 지운 STEP 조각도(7 → 8)
    sites: { [`${APP} fail`]: 12, [`${MAIN} fail`]: 1, 'src/app/projectmenu.ts fail': 8 },
    proof: [
      // 310차: 연결이 끊긴 때 「연결되면 다시」 조각(n)을 같은 알림 글 뒤에(offline310) — 자리·시간·동작 그대로
      // 448차: 끝 인자 key(「다시 시도」 기억 열쇠 — 언어 사전은 언어 코드, langretry448)
      [APP, /return \(e\) => loadFailed\(e, msg, retry, \(m, a, n\) => this\.toast\(n \? \[m, n\] : m, 'warn', 8000, a\), undefined, key\);/],
      [APP, /if \(gone\) this\.fail\('간섭 검사 기능을 받지 못했습니다\.', \(\) => this\.runInterference\(\)\)\(gone\);/],
      [APP, /e instanceof Event \? this\.fail\('투영도 기능을 받지 못했습니다\.', again\)\(e\) : /],
      // 301차: 다시 열 길(retry)이 없으면 처음부터 새로 고침
      [DOM, /tried\.has\(key\) \|\| !retry \? \{ label: '새로 고침', run: reload \} : \{ label: '다시 시도', run: \(\) => \(tried\.add\(key\), retry\(\)\) \}/],
      [MAIN, /app\.fail\('고른 언어를 받지 못했습니다\.', retry, code\)\(e\)/],
    ],
  },
  {
    id: 'A3',
    // 301차: 해석 워커 파일도(client.ts ChunkGone), 다시 열 길이 없는 파일은 처음부터 「새로 고침」(swupdate301)
    what: '열기 오류 — 예제 모형·3D 보기·해석 워커 조각을 받지 못함(role=alert)',
    times: [['error', 9000]],
    action: '다시 시도',
    elsewhere: '문서가 없으면 시작 화면 오류 칸에 같은 글·시작 화면 「파일 열기」·예제 단추',
    verdict: '가',
    sites: { [`${APP} showError`]: 1 },
    proof: [
      // 310차: 연결이 끊긴 때 「연결되면 다시」 조각(n)을 오류 글 뒤에(offline310)
      [APP, /if \(e instanceof ChunkGone\) loadFailed\(e, parts\.join\(' '\), again, \(_, a, n\) => this\.showError\(n \? \[\.\.\.parts, n\] : parts, a\)\);/],
      // 504차: showError가 시간 인자(기본 9초)를 받아 넘긴다 — 다시 시도는 기본값(다른 길이 있음)
      [APP, /private showError\(parts: string\[\], action\?: \{ label: string; run: \(\) => void \}, ms = 9000\): \(\) => void \{/],
      [APP, /const close = this\.toast\(parts, 'error', ms, action\);/],
      [APP, /this\.startError\.hidden = !this\.lastError \|\| !!d;/],
    ],
  },
  {
    id: 'A4',
    what: '보기 링크 복사 — 손질을 링크에 담지 못함(고른 것만 잘리면 경고 6초·온전하면 안내 3.5초 — 그때는 동작 없음)',
    times: [['warn', 9000]],
    action: '파일로 내보내기',
    elsewhere: '분해 막대 ⋯ 메뉴 「손질 내보내기(JSON 파일)」',
    verdict: '가',
    sites: { [`${APP} toast`]: 2 },
    proof: [
      [APP, /const act = tweakCut \? \{ label: '파일로 내보내기', run: \(\) => void this\.tweakTool\?\.exportFile\(d\) \} : undefined;\s*const ms = tweakCut \? 9000 : cut\.length \? 6000 : 3500;/],
      // 485차: 링크가 지금 문서의 ?open·?sample을 담으면 「받는 사람이 누르면 … 같은 파일을 열고」 글(viewlinktoast485) — 같은 알림 자리·시간·동작
      [APP, /this\.toast\(\[q\.open !== null \|\| q\.sample \? '보기 링크를 복사했습니다[^']*' : '보기 링크를 복사했습니다[^']*', \.\.\.cut\], cut\.length \? 'warn' : 'info', ms, act\);/],
      // 303차: 넣은 화면(iframe — 주소 막대 없음)이면 같은 알림 자리의 글만 「복사하지 못했습니다」로(embed303). 309차: 홈 화면 앱 창도(noBar — standalone309)
      [APP, /this\.toast\(\[noBar \? '클립보드를 쓸 수 없어 보기 링크를 복사하지 못했습니다\.' : '클립보드를 쓸 수 없어 주소 막대에 보기 링크를 넣었습니다\.', \.\.\.cut\], 'warn', ms, act\);/],
      [BAR, /\{ label: '손질 내보내기\(JSON 파일\)', disabled: !this\.anyTweak, run: \(\) => tweak\.exportFile\?\.\(\) \}/],
    ],
  },
  {
    id: 'A5',
    // 314차(undo314): 잘못 누른 최근 문서 ✕·「모두 지우기」 뒤 「되돌리기」 — 읽어 둔 바이트는 이 알림 동안만 쥔다(닫히면 지운 그대로 — 있던 동작)
    // 503차(remain503): 되살리는 다른 길이 없어(elsewhere null) WCAG 2.2.1이 그 알림에 걸림 — 멈춤은 끄기·고치기·늘이기가 아니라 10초 → 24시간(20 Hour Exception → keep)
    what: '최근 문서 ✕·「모두 지우기」 뒤 「…지웠습니다」(파일 바이트를 읽어 둔 때만)',
    times: [['info', 24 * H]],
    action: '되돌리기',
    elsewhere: null,
    verdict: 'keep',
    sites: { [`${APP} toast`]: 1 },
    proof: [
      [APP, /const RECENT_UNDO_MS = 24 \* 60 \* 60 \* 1000;/],
      [APP, /undo && this\.toast\(r \? `\$\{isolateText\(r\.name\)\}을\(를\) 최근 문서에서 지웠습니다\.` : '최근 문서를 모두 지웠습니다\.', 'info', RECENT_UNDO_MS, \{ label: '되돌리기', run: \(\) => void undo\(\)\.then\(\(\) => this\.refreshRecent\(\)\) \}\)/],
    ],
  },
  {
    id: 'A6',
    // IFC 뷰어 단추(PR #502): IFC(건축 BIM) 파일 열기 오류 알림에 「IFC 뷰어 열기」(새 탭 — 파일은 넘기지 않음). 같은 동작이 남는 다른 자리는 없다(시작 화면 오류 칸은 글만)
    // 504차(soleaction504): 다른 길이 없어(elsewhere null) WCAG 2.2.1이 그 알림에 걸림 — 9초 → 24시간(503차 A5와 같은 20 Hour Exception 값 → keep)
    what: '열기 오류 — IFC(건축 BIM) 파일(role=alert) — OpenCAD IFC 뷰어를 새 탭으로',
    times: [['error', 24 * H]],
    action: 'IFC 뷰어 열기',
    elsewhere: null,
    verdict: 'keep',
    sites: { [`${APP} showError`]: 1 },
    proof: [
      [APP, /else if \(parts\[1\] === IFC_MESSAGE\) this\.showError\(parts, \{ label: 'IFC 뷰어 열기', run: \(\) => window\.open\(ifcViewerUrl\(screenLanguage\(\)\), '_blank', 'noopener'\) \}, SOLE_ACTION_MS\);/],
      [APP, /const SOLE_ACTION_MS = RECENT_UNDO_MS;/],
      [APP, /const close = this\.toast\(parts, 'error', ms, action\);/],
    ],
  },
  {
    id: 'A7',
    // 파일 주소로 열기(openurl): 다른 사이트에서 받지 못함(CORS 막힘·끊김) 오류 알림의 「원래 주소 열기」(받은 링크의 주소를 새 창 — 거기서 내려받아 직접 연다).
    // 같은 동작이 남는 다른 자리는 없다(시작 화면 오류 칸은 글만) — 504차(soleaction504): 올림·초점 멈춤(가) 대신 24시간(A6과 같은 값 → keep)
    what: '열기 오류 — 다른 사이트에서 파일을 받지 못함(role=alert) — 원래 주소를 새 창으로',
    times: [['error', 24 * H]],
    action: '원래 주소 열기',
    elsewhere: null,
    verdict: 'keep',
    sites: { [`${APP} showError`]: 1 },
    proof: [
      [APP, /else if \(e instanceof SiteFetchFailed\) this\.showError\(parts, \{ label: '원래 주소 열기', run: \(\) => window\.open\(e\.page, '_blank', 'noopener'\) \}, SOLE_ACTION_MS\);/],
      [APP, /const SOLE_ACTION_MS = RECENT_UNDO_MS;/],
      [APP, /const close = this\.toast\(parts, 'error', ms, action\);/],
    ],
  },
  {
    id: 'A9',
    // 556차: 부품이 모두 다른 파일에 있어 그릴 것이 없는 조립 — 그 파일에 부품 파일들을 더해 연다. 문서가 없어 정보 탭이 없으므로 같은 동작이 남는 다른 자리가 없다(A6·A7과 같은 24시간)
    what: '열기 오류 — 부품이 모두 다른 파일에 있는 조립(role=alert) — 부품 파일을 골라 잇기',
    times: [['error', 24 * H]],
    action: '부품 파일 더하기',
    elsewhere: null,
    verdict: 'keep',
    sites: { [`${APP} showError`]: 1 },
    proof: [[APP, /else if \(detail\?\.startsWith\(OUTSIDE\)\) this\.showError\(parts, \{ label: ADD_PARTS, run: \(\) => this\.pickParts\(\{ name, read \}\) \}, SOLE_ACTION_MS\);/]],
  },
  {
    id: 'E1',
    // 파일 주소로 열기(openurl): 받지 않는 주소의 까닭 글(openUrl — OPEN_REFUSED) 하나 더(6 → 7). 555차: 함께 고른 파일을 읽지 못한 까닭(openFiles) 하나 더(7 → 8)
    what: '파일 열기 오류(showError — role=alert)',
    times: [['error', 9000]],
    action: null,
    elsewhere: '문서가 없으면 시작 화면 오류 칸(같은 글) — 문서를 연 채면 알림뿐',
    verdict: '나',
    sites: { [`${APP} showError`]: 8 },
    // 504차: 동작 없는 오류는 시간 인자 기본값(9초)
    proof: [[APP, /private showError\(parts: string\[\], action\?: \{ label: string; run: \(\) => void \}, ms = 9000\): \(\) => void \{\s*this\.lastErrorParts = parts;/]],
  },
  {
    id: 'E2',
    what: '간섭 검사 오류(패널이 그 탭을 보이지 않을 때만)',
    times: [['error', 9000]],
    action: null,
    elsewhere: '제품 탭 간섭 줄',
    verdict: '나',
    sites: { [`${PANEL} host.toast`]: 1 },
    proof: [[PANEL, /if \(err && !\(this\.open && d\?\.panelTab === 'tree'\)\) this\.host\.toast\?\.\(\['검사하지 못했습니다:', err\], 'error', 9000\);/]],
  },
  {
    // 562차: 투영도를 셈하는 0.4초 뒤에 뜨고 끝나거나 멈추면 닫힌다 — 시간으로는 닫지 않는다(24시간), 문맥을 잃은 알림처럼 다른 알림에 밀리지 않는다(keep)
    id: 'A10',
    what: '투영도 진행 알림(끝나면 닫음 — 「멈추기」)',
    times: [['info', 24 * H]],
    action: '멈추기',
    elsewhere: null,
    verdict: 'keep',
    sites: { [`${APP} toast`]: 1 },
    proof: [[APP, /\(msg, stop\) => this\.toast\(msg, 'info', 864e5, \{ label: '멈추기', run: stop \}, true\)/], ['src/app/projectrun.ts', /hush\(\);\s*box\?\.close\(\);\s*w\?\.terminate\(\);/]],
  },
  {
    // 574차: 더한 것은 내보내기의 투영도 메뉴와 PDF 대화 상자의 목록에 남는다. 글이 둘이라 더할 때는 9초
    id: 'A11',
    what: '도면에 넣을 단면을 더함 · 이미 넣은 단면(「목록 보기」)',
    times: [
      ['info', 9000],
      ['info', 6000],
    ],
    action: '목록 보기',
    elsewhere: '내보내기 메뉴 「투영도 DXF로 저장…」의 「도면에 넣을 단면…」',
    verdict: '가',
    sites: { ['src/app/cutlist.ts host.toast']: 2 },
    proof: [
      ['src/app/cutlist.ts', /const show = \{ label: '목록 보기', run: \(\) => void \(host\.doc === d && openCuts\(host, d\)\) \};/],
      ['src/app/cutlist.ts', /'info', 9000, show\);/],
      ['src/app/cutlist.ts', /'info', 6000, show\);/],
      // 580차: 메뉴의 항목들은 projectmenu.ts로 옮겼다
      [APP, /this\.ent!\.projectItems\([^;]*\(\) => void this\.showCuts\(\),\s*\);/],
      ['src/app/projectmenu.ts', /`도면에 넣을 단면 \$\{fmtCount\(cuts\)\}개…` : '도면에 넣을 단면…'.*run: list \}/],
    ],
  },
  {
    id: 'E3',
    // 257차: 파일 내보내기 실패(STL·OBJ·복사 뒤 파일 — app.ts exportFailed, 분해 손질 JSON — explodetool)도 같은 꼴(오류 기본 시간)
    what: '그림 저장·공유·파일 내보내기 실패(기본 시간 — 다른 오류는 9초, 보고 둔 것)',
    times: [['error', 3500]],
    action: null,
    elsewhere: null,
    verdict: '나',
    // 공유용 HTML로 저장(sharehtml): 빈 파일·200 MB 넘음·내보내기 실패 글 한 자리 더(4 → 5 — 같은 오류 기본 시간). 553차: 부품표 CSV를 건네지 못함 하나 더(5 → 6). 562차: 투영도를 만들지 못함 하나 더(6 → 7)
    sites: { [`${APP} toast`]: 7, [`${EXPT} host.toast`]: 1 },
    proof: [
      [APP, /this\.toast\(code === 'empty' \? '빈 파일은 공유용 HTML로 만들 수 없습니다\.' : code === 'too-large' \? '200 MB보다 큰 파일은 공유용 HTML로 만들 수 없습니다\.' : exportFailed\(e\), 'error'\);/],
      [APP, /this\.toast\(imageSaveFailed\(e\), 'error'\);/g, 2],
      [APP, /this\.toast\(exportFailed\(e\), 'error'\);/g, 3],
      [APP, /again\)\(e\) : this\.toast\(exportFailed\(e\), 'error'\)\)\);/],
      // 267차: 까닭은 failReason(메모리 꼴은 알기 쉬운 메모리 글 — lowmem267)
      [EXPT, /this\.host\.toast\(`파일로 내보내지 못했습니다: \$\{failReason\(e\)\}`, 'error'\);/],
    ],
  },
  {
    id: 'A8',
    // 551차: 파일이 숨긴 형상(INVISIBILITY)이 있어 켜도 보이지 않는 까닭 — 「모두 보이기」 · 숨긴 부품의 PMI 면
    what: '숨긴 형상 안내(다시 해석해 숨긴 형상도 그린다)',
    times: [['warn', 9000]],
    action: '숨긴 형상도 보이기',
    elsewhere: '속성 탭(고른 부품 · 모형 전체) 숨김 안내 밑 같은 단추',
    verdict: '가',
    sites: { [`${APP} toast`]: 1 },
    proof: [
      [APP, /this\.toast\(t, 'warn', 9000, \{ label: E\.SHOW_FILE_HIDDEN, run: \(\) => void this\.showFileHidden\(true\) \}\);/],
      [PROPS, /SHOW_FILE_HIDDEN/g, 2],
    ],
  },
  {
    id: 'A12',
    // 587차: 이름이 같은 앞 파일에서 고친 조립 차례를 이 파일에 이어 썼다(빠진 부품의 수)
    what: '앞 파일의 고친 조립 차례를 이었음',
    times: [['info', 9000]],
    action: '목록 보기',
    elsewhere: '분해 막대의 「조립 차례」 — 목록 위에 빠진 부품의 이름과 새 부품을 넣은 단계가 남는다',
    verdict: '가',
    sites: { [`${APP} toast`]: 1 },
    proof: [[APP, /tell: \(t\) => void this\.toast\(t, 'info', 9000, \{ label: '목록 보기', run: \(\) => void this\.showSteps\(\) \}\),/]],
  },
  {
    id: 'W1',
    what: '칸 값 거절(분해 거리·단면 위치·밀도)',
    times: [['warn', 5000]],
    action: null,
    elsewhere: '칸 — 분해 거리는 aria-invalid·설명(242차), 단면·밀도는 보이던 값으로 되돌림(155차)',
    verdict: '나',
    // 496차: 받는 끝 밖(단면 위치 — 장면 범위, 밀도 — 100 g/cm³ 넘음) 경고 둘을 더함(같은 warn·5초, 칸 되돌림 — fields496)
    sites: { [`${EXPT} host.toast`]: 1, [`${SECT} host.toast`]: 2, [`${PROPS} host.toast`]: 2 },
    proof: [
      [EXPT, /this\.host\.toast\(msg, 'warn', 5000\);\s*\/\/[^\n]*\n\s*this\.field\?\.invalid\?\.\(msg\);/],
      [SECT, /this\.host\.toast\?\.\('단면 위치를 읽지 못했습니다 — 수 하나를 쳐 넣으십시오\.', 'warn', 5000\);/],
      [SECT, /this\.host\.toast\?\.\('단면 위치가 모형 범위 밖입니다 — 모형 안의 위치를 쳐 넣으십시오\.', 'warn', 5000\);/],
      [PROPS, /host\.toast\?\.\('밀도를 바꾸지 않았습니다 — 0보다 큰 수를 쳐 넣으십시오\(g\/cm³\)\.', 'warn', 5000\);/],
      [PROPS, /host\.toast\?\.\('밀도를 바꾸지 않았습니다 — 100 g\/cm³ 이하인 수를 쳐 넣으십시오\.', 'warn', 5000\);/],
    ],
  },
  {
    id: 'W2',
    what: '손질 파일 거절·내보내기 한도',
    times: [['warn', 6000]],
    action: null,
    elsewhere: null,
    verdict: '나',
    sites: { [`${EXPT} host.toast`]: 4 },
    proof: [[EXPT, /'warn',\s*6000,?\s*\)/g, 4]],
  },
  {
    id: 'W3',
    what: '손질 불러옴(건너뛴 것이 있으면 경고)',
    times: [
      ['info', 3500],
      ['warn', 7000],
    ],
    action: null,
    elsewhere: '분해 화면(받은 손질 자리)',
    verdict: '나',
    sites: { [`${EXPT} host.toast`]: 1 },
    proof: [[EXPT, /this\.host\.toast\(msg, plain \? 'info' : 'warn', plain \? 3500 : 7000\);/]],
  },
  {
    id: 'W4',
    what: '열기 경고(해석기 경고·끊긴 파일·조립 자리 상한)',
    times: [
      ['warn', 3500],
      ['warn', 6000],
      ['warn', 8000],
      ['warn', 10000],
    ],
    // 556차: 모자란 부품이 있으면(10초) 그 파일을 골라 잇는 단추
    action: '부품 파일 더하기',
    elsewhere: '패널 「정보」 탭 해석기 경고 목록 · 「모자란 부품 파일」 줄의 같은 단추(속성 탭 안내 밑에도)',
    verdict: '가',
    sites: { [`${APP} toast`]: 1 },
    proof: [
      [APP, /if \(note\) this\.errorCloses\.push\(this\.toast\(note\.text, note\.kind \?\? 'warn', note\.ms, note\.parts && \{ label: ADD_PARTS, run: \(\) => this\.pickParts\(\) \}\)\);/],
      [NOTICE, /ms: 6000 \}/],
      [NOTICE, /ms: 8000 \}/],
      [NOTICE, /ms: 3500 \}/],
      [NOTICE, /ms: 10000, \.\.\.\(names\.startsWith\(OUTSIDE\) \? \{ parts: true \} : \{\}\) \}/],
    ],
  },
  {
    id: 'W5',
    what: '잠글 방향 없음(다른 동작에 먼저 거둠)',
    times: [['warn', 3200]],
    action: null,
    elsewhere: null,
    verdict: '나',
    sites: { [`${APP} toast`]: 1 },
    proof: [[APP, /this\.lockFailClose = this\.toast\(\s*this\.touch \? '잠글 방향이 없습니다[^']*' : '잠글 방향이 없습니다[^']*',\s*'warn',\s*3200,\s*\);/]],
  },
  {
    id: 'W6',
    // 357차: Files 꼴 빈 목록 놓기(약속 파일·폴더 — emptydrop357)도 같은 꼴·시간의 받지 못함 알림 하나 더(1 → 2)
    what: '공유 받기 실패·빈 목록 놓기',
    times: [['warn', 8000]],
    action: null,
    elsewhere: null,
    verdict: '나',
    sites: { [`${APP} toast`]: 3 },
    // 302차: 빈 ?share-error=도 공유 실패(이름이 있으면 — openlink302)
    proof: [
      [APP, /if \(q\.shareError !== null\) this\.toast\([^;]*'warn', 8000\);/],
      [APP, /if \(!files\.length\) \{\s*this\.toast\('놓은 것에서 파일을 받지 못했습니다 — 파일 열기로 여십시오\.', 'warn', 8000\);\s*return;\s*\}/],
      // 556차: 부품 파일 더하기로 고른 것에 이 조립의 모자란 부품이 없음(연 문서는 그대로)
      [APP, /if \(to\) \{\s*this\.toast\('고른 파일 가운데 이 조립에 모자란 부품 파일이 없습니다 — [^']+', 'warn', 8000\);\s*return false;\s*\}/],
    ],
  },
  {
    id: 'W7',
    // 302차: 읽을 칸이 없는 보기 링크 경고(app.ts start hashView — openlink302) 하나 더(11 → 12)
    what: '경고(기본 시간 — 최근 문서·공유 파일·면 정면/자르기·면 정보·PMI 면·간섭 메시·레이어 꺼짐·내보낼 형상·클립보드 대신 파일·내보낼 손질·깨진 보기 링크·링크에서 움직인 부품이 없음)',
    times: [['warn', 3500]],
    action: null,
    elsewhere: '레이어 꺼짐은 레이어 탭·최근 문서는 목록에서 빠짐·클립보드 대신 파일은 저장한 파일, 나머지 없음',
    verdict: '나',
    // 파일 주소로 열기(openurl): 파일 링크 복사의 클립보드 대신 주소 막대·못 함 경고(보기 링크와 같은 꼴) 하나 더(12 → 13)
    // 551차: PMI 면 · 레이어 꺼짐 경고 둘을 toastHidden 하나로(13 → 12 — 숨긴 형상 안내가 들면 A8). 556차: 함께 공유한 파일을 찾지 못함(openShared) 하나 더(12 → 13). 562차: 투영도에 그릴 부품이 없음 하나 더(13 → 14)
    // 597차: 보기 링크에서 움직인 부품이 이 문서에 없음 하나 더(14 → 15)
    sites: { [`${APP} toast`]: 15, [`${EXPT} host.toast`]: 1 },
    proof: [
      [APP, /, 'warn'\);/g, 14],
      [APP, /this\.toast\(`클립보드를 쓸 수 없어 \$\{what\}을\(를\) 파일로 저장했습니다\.`, 'warn', 3500, undefined, false, true\);/],
      [EXPT, /this\.host\.toast\('내보낼 분해 손질이 없습니다\.', 'warn'\);/],
    ],
  },
  {
    id: 'I1',
    what: '간섭 결과(0쌍 안내·n쌍 경고)',
    times: [
      ['info', 3500],
      ['warn', 3500],
    ],
    action: null,
    elsewhere: '제품 탭 간섭 묶음(쌍 목록)',
    verdict: '나',
    sites: { [`${APP} toast`]: 1 },
    proof: [[APP, /'간섭을 찾지 못했습니다\(맞닿음은 간섭으로 치지 않습니다\)\.', n \? 'warn' : 'info'\);/]],
  },
  {
    id: 'I2',
    what: '결과 안내(저장·복사·내보내기·공유·고르기 단위·홈 뷰·다시 삼각화·되찾음 등)',
    times: [
      ['info', 3500],
      ['info', 6000],
      ['warn', 6000],
    ],
    action: null,
    elsewhere: '결과가 화면·파일·클립보드·단추 상태에 남음(152차)',
    verdict: '나',
    // 파일 주소로 열기(openurl): 「파일 링크를 복사했습니다」 하나 더(13 → 14). 공유용 HTML로 저장(sharehtml): 「공유용 HTML로 저장했습니다」 하나 더(14 → 15)
    // 498차: 60 MB가 넘어 최근 문서에 남기지 않는 파일 알림 하나 더(15 → 16 — recentfields498)
    // 551차: 숨긴 형상도 보이기 · 다시 숨기기의 끝 하나 더(16 → 17)
    // 582차: 조립한 방향으로 떼는 셈의 알림 하나 더(분해 도구 3 → 4, 6초 — 뺄 것이 없음 · 셈하지 못함은 분해 막대의 단계 글 자리에 남는다)
    // 608차: 「남은 조립 자리도 놓았습니다」(모두 놓기의 끝 — 다 놓지 못한 것은 거둘 때까지 남는 띠) 하나 더(17 → 18)
    sites: { [`${APP} toast`]: 18, [`${EXPT} host.toast`]: 4, [`${GPU} toast`]: 1 },
    proof: [
      [APP, /toast\(msg: string \| string\[\], kind: 'info' \| 'warn' \| 'error' = 'info', ms = 3500,/],
      [GPU, /toast\(CONTEXT_RESTORED_MESSAGE, 'info', 3500\);/],
    ],
  },
  {
    id: 'I3',
    // 553차: 부피를 구하는 중이면 기다림을 알리고 끝나면 닫는다, 저장 안내는 숨긴 부품·모자란 자리 덧말이 있을 때 9초
    what: '부품표 CSV(부피를 기다림 — 끝나면 닫음·저장 안내, 자리를 다 놓지 못한 파일이면 경고) · 구멍 표 CSV 저장 안내(557차) · 면 윤곽 DXF 저장 안내와 저장하지 않는 까닭(558차) · 단면 성질을 셈할 부품이 없음(560차)',
    times: [
      ['info', 9000],
      ['info', 3500],
      ['info', 5000],
      ['warn', 6000],
      ['warn', 9000],
    ],
    action: null,
    elsewhere: '저장한 파일(숨긴 부품은 비고 칸)·자리 한도 경고는 정보 탭',
    verdict: '나',
    sites: { [`${APP} toast`]: 6 },
    proof: [
      [APP, /this\.toast\('단면이 지나는 보이는 부품이 없습니다\. 단면 위치나 보이는 부품을 바꾼 뒤 다시 누르십시오\.', 'warn', 6000\);/],
      [APP, /if \(!text\) this\.toast\(notes, 'warn', 6000\);\s*else if \(await this\.saveText\([^\n]*\) this\.toast\(cut \? \[\.\.\.notes, cut\] : notes, cut \? 'warn' : 'info', notes\.length > 1 \|\| cut \? 9000 : 5000\);/],
      [APP, /this\.measured\(d, '부피를 구하는 중입니다 — 끝나면 부품표를 저장합니다\.'\);/],
      [APP, /const close = this\.toast\(why, 'info', 9000\);/],
      [APP, /, \.\.\.notes\], cut \? 'warn' : 'info', notes\.length \? 9000 : 3500\);/],
    ],
  },
  {
    id: 'I4',
    // 566차: 견주기 탭을 보고 있으면 알림 대신 그 탭의 상태 줄
    // 567차: 저장 앞에 달라진 면을 찾는 동안의 알림(끝나면 닫는다)
    // 570차: 차이 보고서를 만들지 못한 까닭 — 단추가 되돌아와 다시 누를 수 있다
    what: '앞 판과 견주기의 끝 · 견주지 못한 까닭(패널이 그 탭을 보이지 않을 때만) · 저장 앞에 달라진 면을 찾는 중 · 차이 보고서를 만들지 못함',
    times: [
      ['info', 60_000],
      ['info', 9000],
      ['error', 9000],
    ],
    action: null,
    elsewhere: '견주기 탭의 상태 줄',
    verdict: '나',
    sites: { ['src/app/compareview.ts host.toast']: 4 },
    proof: [
      ['src/app/compareview.ts', /const close = this\.host\.toast\('달라진 면을 찾는 중입니다\. 끝나면 차이 목록을 저장합니다\.', 'info', 60_000\);/],
      ['src/app/compareview.ts', /if \(!gone\(\)\) host\.toast\(`파일로 내보내지 못했습니다: \$\{failReason\(e\)\}`, 'error', 9000\);/],
      ['src/app/compareview.ts', /if \(!seen\) host\.toast\(\['견주지 못했습니다:', \.\.\.this\.failed\], 'error', 9000\);/],
      ['src/app/compareview.ts', /else host\.toast\(\['앞 판과 견주기:', \.\.\.this\.summary\(\)\], 'info', 9000\);/],
    ],
  },
  {
    id: 'I5',
    what: '검사표(598차): 이 브라우저에 남기지 못함 · 표를 들이지 않은 까닭 · 저장하지 못하거나 읽지 못한 까닭',
    times: [
      ['warn', 8000],
      ['error', 8000],
    ],
    action: null,
    elsewhere: '검사표 묶음의 번호와 값은 그대로 남아 다시 누를 수 있다',
    verdict: '나',
    sites: { ['src/app/inspectview.ts host.toast']: 5 },
    proof: [
      ['src/app/inspectview.ts', /this\.host\.toast\?\.\('이 브라우저에 검사표를 남기지 못했습니다\./],
      ['src/app/inspectview.ts', /host\.toast\?\.\(`표를 읽지 못했습니다: /],
    ],
  },
  {
    id: 'I63',
    what: '호스와 케이블(626차): 그림이나 표를 만들지 못한 까닭',
    times: [['error', 8000]],
    action: null,
    elsewhere: '고른 끝과 넣은 값은 묶음에 그대로 남아 다시 누를 수 있다',
    verdict: '나',
    sites: { ['src/app/hoseview.ts host.toast']: 1 },
    proof: [['src/app/hoseview.ts', /host\.toast\?\.\(\[`호스와 케이블을 저장하지 못했습니다: /]],
  },
  {
    id: 'I7',
    what: '들어 올릴 때(610차): 그림이나 표를 만들지 못한 까닭',
    times: [['error', 8000]],
    action: null,
    elsewhere: '고른 걸 자리와 넣은 값은 묶음에 그대로 남아 다시 누를 수 있다',
    verdict: '나',
    sites: { ['src/app/liftview.ts host.toast']: 1 },
    proof: [['src/app/liftview.ts', /host\.toast\?\.\(\[`들어 올릴 때를 저장하지 못했습니다: /]],
  },
  {
    id: 'I12',
    what: '전에 만든 부품 찾기(617차): 찾은 것의 표를 만들지 못한 까닭',
    times: [['error', 8000]],
    action: null,
    elsewhere: '찾은 것은 묶음에 그대로 남아 다시 누를 수 있다',
    verdict: '나',
    sites: { ['src/app/madeview.ts host.toast']: 1 },
    proof: [['src/app/madeview.ts', /host\.toast\?\.\(\[`찾은 것을 저장하지 못했습니다: /]],
  },
  {
    id: 'I11',
    what: '이 부품을 빼려면(616차): 그림이나 표를 만들지 못한 까닭',
    times: [['error', 8000]],
    action: null,
    elsewhere: '찾은 차례와 고른 것은 묶음에 그대로 남아 다시 누를 수 있다',
    verdict: '나',
    sites: { ['src/app/pullview.ts host.toast']: 1 },
    proof: [['src/app/pullview.ts', /host\.toast\?\.\(\[`빼는 차례를 저장하지 못했습니다: /]],
  },
  {
    id: 'I10',
    what: '칠할 넓이(615차): 그림이나 표를 만들지 못한 까닭',
    times: [['error', 8000]],
    action: null,
    elsewhere: '셈한 답과 정한 것은 묶음에 그대로 남아 다시 누를 수 있다',
    verdict: '나',
    sites: { ['src/app/coatview.ts host.toast']: 1 },
    proof: [['src/app/coatview.ts', /host\.toast\?\.\(\[`칠할 넓이를 저장하지 못했습니다: /]],
  },
  {
    id: 'I9',
    what: '상자에 담기(614차): 그림이나 표를 만들지 못한 까닭',
    times: [['error', 8000]],
    action: null,
    elsewhere: '담은 답과 넣은 값은 묶음에 그대로 남아 다시 누를 수 있다',
    verdict: '나',
    sites: { ['src/app/packview.ts host.toast']: 1 },
    proof: [['src/app/packview.ts', /host\.toast\?\.\(\[`상자에 담은 것을 저장하지 못했습니다: /]],
  },
  {
    id: 'I8',
    what: '액이 고이는 데(612차): 그림이나 표를 만들지 못한 까닭',
    times: [['error', 8000]],
    action: null,
    elsewhere: '고른 걸 자리와 넣은 값은 묶음에 그대로 남아 다시 누를 수 있다',
    verdict: '나',
    sites: { ['src/app/drainview.ts host.toast']: 1 },
    proof: [['src/app/drainview.ts', /host\.toast\?\.\(\[`액이 고이는 데를 저장하지 못했습니다: /]],
  },
  {
    id: 'I6',
    what: '공차 쌓기(600차): 그림이나 표를 만들지 못한 까닭',
    times: [['error', 8000]],
    action: null,
    elsewhere: '고른 면과 공차는 묶음에 그대로 남아 다시 누를 수 있다',
    verdict: '나',
    sites: { ['src/app/stackview.ts host.toast']: 1 },
    proof: [['src/app/stackview.ts', /host\.toast\?\.\(\[`공차 쌓기를 저장하지 못했습니다: /]],
  },
  {
    id: 'K1',
    // 491차: 잃은 뒤 10초 안에 되찾지 못하면 할 일 안내(info · data-keep — 되찾거나 풀면 닫음, stuckcontext491)를 더해 자리 1 → 2
    what: '그래픽 문맥 잃음·끝내 못 되찾을 때 할 일 안내(data-keep — 되찾으면 닫음)',
    times: [
      ['warn', 24 * H],
      ['info', 24 * H],
    ],
    action: null,
    elsewhere: null,
    verdict: 'keep',
    sites: { [`${GPU} toast`]: 2 },
    proof: [
      [GPU, /const LOST_MS = 24 \* 60 \* 60 \* 1000;/],
      [GPU, /close = toast\(CONTEXT_LOST_MESSAGE, 'warn', LOST_MS, true\);/],
      [GPU, /if \(lost\) closeHint = toast\(CONTEXT_STUCK_MESSAGE, 'info', LOST_MS, true\);/],
      [APP, /core\.watchGraphicsContext\(v, \(msg, kind, ms, keep\) => this\.toast\(msg, kind, ms, undefined, keep\)\);/],
    ],
  },
];
/** 넘기는 자리(띄우는 자리 아님 — 문맥 안내 어댑터·분해 손질 호스트·showError·fail의 몸통) */
const PASS: Record<string, [count: number, proof: RegExp[]]> = {
  [`${APP} toast`]: [
    4,
    [
      /core\.watchGraphicsContext\(v, \(msg, kind, ms, keep\) => this\.toast\(msg, kind, ms, undefined, keep\)\);/,
      /toast: \(msg, kind, ms\) => void this\.toast\(msg, kind, ms\),/,
      /const close = this\.toast\(parts, 'error', ms, action\);/,
      // 310차: 끊긴 때 덧붙임 조각(n — offline310) · 448차: 끝 인자 key(langretry448)
      /loadFailed\(e, msg, retry, \(m, a, n\) => this\.toast\(n \? \[m, n\] : m, 'warn', 8000, a\), undefined, key\)/,
    ],
  ],
};

/** 알림을 부르는 꼴(파일 → 「꼴 → 수」): this.toast·(this.)host.toast(?.)·this.showError·this/app.fail('…')·문맥 안내 toast(CONTEXT_…) */
const LAUNCH = /(?<![\w.])(?:(?:this\.)?host\.toast(?:\?\.)?\(|this\.toast\(|this\.showError\(|(?:this|app)\.fail\('|toast\(CONTEXT_)/g;
const calleeOf = (m: string): string => (m.includes('host.toast') ? 'host.toast' : m.includes('showError') ? 'showError' : m.includes('fail') ? 'fail' : 'toast');
function launches(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [f, t] of SRC) for (const m of codeOf(t).matchAll(LAUNCH)) out[`${f} ${calleeOf(m[0])}`] = (out[`${f} ${calleeOf(m[0])}`] ?? 0) + 1;
  return out;
}

/** setTimeout 자리(파일 → 원문 차례의 [첫 인자 머리, 일, 보이는 내용을 닫나]) — hover239 TIMERS와 같은 셈 */
const CLOCKS: Record<string, [head: string, what: string, closes: boolean][]> = {
  'src/app/aim.ts': [
    ['() =>', '길게 누름 셈 — 정밀 조준(누르는 동안)', false],
    ['() =>', '길게 누름 셈 — 작업 메뉴(누르는 동안)', false],
  ],
  [APP]: [
    // 374차: 시작 화면 최근 문서 때 글을 다음 0시에 그 자리에서 다시 씀(닫지 않음 — recentmidnight374)
    ['() =>', '최근 문서 때 글 다음 0시(recentDayTurn)', false],
    ['go', '질량 속성 맡기 미룸(올리는 중)', false],
    ['go', '질량 속성 맡기 시작(그린 뒤)', false],
    ['() =>', '내려받기 주소 거두기', false],
    ['warm', '해석 워커 미리 띄우기(requestIdleCallback 없을 때)', false],
    ['r', '덮개 글 그릴 틈(nextPaint)', false],
  ],
  // 283차: 처음·떠난 뒤·탭이 다시 보인 뒤를 arm 한 자리로(올림·초점·탭 숨김이면 멈춤)
  // 288차: hearLate — 알림 칸에 넣은 마디를 한 번 그린 뒤 되돌림(보이는 것을 닫지 않음)
  // 570차: 차이 보고서의 글자를 25개 그릴 때마다 한 번 쉼(닫지 않음)
  'src/app/comparepaper.ts': [['ok', '차이 보고서의 글자를 그리는 사이 쉼', false]],
  [DOM]: [
    ['close', '알림 닫힘 — 처음·떠난 뒤·탭이 다시 보인 뒤 처음 시간(올림·초점·탭 숨김이면 멈춤)', true],
    ['() =>', 'hearLate — 그린 뒤 알림 칸 마디 되돌리기', false],
  ],
  'src/app/entpick.ts': [['res', '나눠 돌리기 쉼', false]],
  // 491차: 문맥을 잃은 뒤 10초 — 되찾지 못했으면 할 일 안내를 띄움(닫지 않음 — 되찾음·풂이 시계와 안내를 거둠, stuckcontext491)
  [GPU]: [['() =>', '문맥 잃은 뒤 10초 할 일 안내(잃을 때마다 새 시계)', false]],
  'src/app/exactbound.ts': [['step', '시간 조각', false]],
  'src/app/holesview.ts': [['redraw', '카메라가 멈춘 뒤 구멍 번호 다시 고르기(560차)', false]],
  'src/app/keynav.ts': [['() =>', '초점 되찾기(다음 차례)', false]],
  [PANEL]: [['() =>', '거르기 칸 늦춤(친 글로 다시 그림)', false]],
  // 562차: 투영도 셈이 0.4초를 넘기면 진행 알림을 띄움(닫지 않음 — 끝나거나 멈추면 지움)
  'src/app/projectrun.ts': [['() =>', '투영도 진행 알림 띄우기', false]],
  'src/app/resize.ts': [['() =>', '손잡이 한 번·두 번 누르기 가르기', false]],
  'src/app/treeview.ts': [['() =>', '나무 길게 누름 셈', false]],
  'src/worker/parse.worker.ts': [['r', '해석 쉼', false]],
  // 622차: 이어 움직이는 동안의 틈을 찾는 사이 쉼(닫지 않음)
  'src/worker/move.worker.ts': [['ok', '틈을 찾는 사이 쉼', false]],
  // STEP STL 변환 쪽: 내려받기 임시 주소 거두기(앱 내려받기와 같은 일 — 닫지 않음)
  'src/convert/tool.ts': [['() =>', '내려받기 주소 거두기(STEP STL 변환 쪽)', false]],
  // 규격 부품 CAD 쪽: STEP·DXF 내려받기 임시 주소 거두기(닫지 않음)
  'src/parts/page.ts': [['() =>', '내려받기 주소 거두기(규격 부품 CAD 쪽)', false]],
};

describe('243차: 시간으로 닫는 자리 감사 표(WCAG 2.2.1)', () => {
  // 257차: 파일 내보내기 실패 알림 셋(E3)을 더해 62 → 65·읽기만 51 → 54
  // 301차: 간섭 검사 워커 파일을 받지 못함(A2 fail)을 더해 65 → 66·동작 든 자리 11 → 12
  // 302차: 깨진 보기 링크 경고(W7)를 더해 66 → 67·읽기만 54 → 55
  // 314차: 최근 문서 지운 뒤 「되돌리기」(A5)를 더해 갈래 17 → 18·67 → 68·동작 든 자리 12 → 13(undo314)
  // 357차: 빈 목록 놓기 알림(W6)을 더해 68 → 69·읽기만 55 → 56(emptydrop357)
  // IFC 뷰어 단추(PR #502): IFC 안내 오류 알림의 「IFC 뷰어 열기」(A6 — app.ts load catch의 showError)를 더해 갈래 18 → 19·69 → 70·동작 든 자리 13 → 14
  // 파일 주소로 열기(openurl): 「원래 주소 열기」(A7)·받지 않는 주소(E1)·파일 링크 복사 안내(I2)·대체 길 경고(W7)를 더해 갈래 19 → 20·70 → 74·동작 든 자리 14 → 15·읽기만 56 → 59
  // 공유용 HTML로 저장(sharehtml): 공유 모듈 받지 못함(A2)·까닭 글(E3)·저장 안내(I2)를 더해 74 → 77·동작 든 자리 15 → 16·읽기만 59 → 61
  // 491차: 문맥을 끝내 못 되찾을 때 할 일 안내(K1)를 더해 77 → 78·읽기만 61 → 62
  // 496차: 숫자 칸 받는 끝 밖 경고 둘(W1 — 단면 위치·밀도, fields496)을 더해 78 → 80·읽기만 62 → 64
  // 498차: 60 MB가 넘어 최근 문서에 남기지 않는 파일 알림(I2 — recentfields498)을 더해 80 → 81·읽기만 64 → 65
  // 551차: 숨긴 형상 안내(A8)를 더해 갈래 20 → 21·81 → 82·동작 든 자리 16 → 17(읽기만은 W7 −1 · I2 +1)
  // 553차: 부품표 CSV의 기다림·저장 안내(I3)와 건네지 못함(E3)을 더해 갈래 21 → 22·82 → 85·읽기만 65 → 68
  // 555차: 함께 고른 파일을 읽지 못한 까닭(E1)을 더해 85 → 86·읽기만 68 → 69
  // 556차: 부품이 모두 다른 파일에 있는 조립(A9)·고른 파일에 모자란 부품이 없음(W6)·함께 공유한 파일을 찾지 못함(W7)을 더하고 열기 경고(W4)에 단추가 들어 갈래 22 → 23·86 → 89·동작 든 자리 17 → 19·읽기만 69 → 70
  // 558차: 면 윤곽 DXF의 저장 안내 · 저장하지 않는 까닭(I3)을 더해 90 → 92·읽기만 71 → 73
  // 560차: 단면이 지나는 보이는 부품이 없음(I3)을 더해 92 → 93·읽기만 73 → 74
  // 562차: 투영도의 진행(A10) · 워커를 받지 못함(A2) · 만들지 못함(E3) · 그릴 부품이 없음(W7)을 더해 갈래 23 → 24·93 → 97·동작 든 자리 19 → 21·읽기만 74 → 76
  // 566차: 견주기 조각을 받지 못함(A2) · 견주기 끝 · 견주지 못함(I4)을 더해 갈래 24 → 25·97 → 100·동작 든 자리 21 → 22·읽기만 76 → 78
  // 567차: 저장 앞에 달라진 면을 찾는 중(I4)을 더해 100 → 101·읽기만 78 → 79
  // 570차: 차이 보고서를 만들지 못함(I4)을 더해 101 → 102·읽기만 79 → 80
  // 582차: 떼는 셈의 워커를 받지 못함(A2) · 떼는 셈의 알림(I2)을 더해 104 → 106·동작 든 자리 24 → 25·읽기만 80 → 81. 587차: 조립 차례의 목록을 받지 못함(A2) · 앞 파일의 차례를 이었음(A12)을 더해 106 → 108·동작 든 자리 25 → 27
  it('알림을 띄우는 자리가 파일·부르는 꼴마다 갈래의 자리 수 + 넘기는 자리와 같다(새 자리면 갈래에 넣어야 통과) — 어기는 것 0', () => {
    const want: Record<string, number> = {};
    for (const r of ROWS) for (const [k, n] of Object.entries(r.sites)) want[k] = (want[k] ?? 0) + n;
    for (const [k, [n]] of Object.entries(PASS)) want[k] = (want[k] ?? 0) + n;
    expect(launches()).toEqual(want);
    // 판정: 20시간 넘는 것은 keep(2.2.1 20 Hour Exception — 503차부터 동작이 든 A5도, 504차부터 A6·A7도), 그 밖 동작이 든 갈래는 (가), 읽기만은 (나) — 모두 멈춤(아래 dom.ts)으로 통과
    for (const r of ROWS) expect([r.id, r.verdict], r.what).toEqual([r.id, r.times.every(([, ms]) => ms >= 20 * H) ? 'keep' : r.action ? '가' : '나']);
    // 알림 칸에 넣는 자리는 앱 toast 하나(다른 모듈이 알림 칸을 따로 만들지 않음)
    expect(SRC.flatMap(([f, t]) => [...codeOf(t).matchAll(/(?<!function )\bpushToast\(/g)].map(() => f))).toEqual([APP]);
  });

  it('갈래마다 시간·동작·다른 자리의 근거 원문, 모든 알림에 ✕, 시계는 pushToast가 맡아 올림·초점이면 멈추고 떠나면 처음 시간', () => {
    for (const r of ROWS)
      for (const [file, re, n] of r.proof) {
        const got = re.global ? [...textOf(file).matchAll(re)].length : re.test(textOf(file)) ? 1 : 0;
        expect(got, `${r.id} ${file} ${re}`).toBe(n ?? 1);
      }
    for (const re of PASS[`${APP} toast`]![1]) expect(textOf(APP)).toMatch(re);
    const app = textOf(APP);
    expect(app).toContain("const close = h('button', { type: 'button', class: 'icon-btn', 'aria-label': '알림 닫기' });");
    expect(app).toContain('const remove = pushToast(this.toasts, t, 3, ms, () => (this.doc ? this.viewer?.canvas : this.startOpen));');
    // 294차: 두 번 누름의 둘째는 버린다(once — 닫힌 알림 자리로 내려온 다음 알림을 닫지 않게, doubletap294)
    expect(app).toContain("close.addEventListener('click', once(remove));");
    const dom = textOf(DOM);
    expect(dom).toMatch(/const close = \(\): void => drop\(t, pressed\);/);
    // 283차: 올림·초점에 탭 숨김을 더해 멈추고(arm 하나 — 처음·떠난 뒤·탭이 다시 보인 뒤), 탭 숨김 듣개는 알림마다 하나(빠질 때 뗌 — hiddentab283)
    expect(dom).toMatch(/timer = over \|\| inside \|\| document\.hidden \? undefined : setTimeout\(close, ms\);/);
    expect(dom).toMatch(/on\('pointerenter', \(\) => \(over = true\)\);\s*on\('pointerleave', \(\) => \(over = false\)\);\s*on\('focusin', \(\) => \(inside = true\)\);/);
    // 297차: 떼는 함수가 그 알림 시계도 지운다(일찍 닫은 알림의 시계가 남지 않게 — contextlost297)
    expect(codeOf(dom)).toMatch(/on\('focusout', \(e\) => \(inside = t\.contains\(\(e as FocusEvent\)\.relatedTarget as Node \| null\)\)\);\s*document\.addEventListener\('visibilitychange', arm\);\s*offVisible\.set\(t, \(\) => \(clearTimeout\(timer\), document\.removeEventListener\('visibilitychange', arm\)\)\);\s*arm\(\);/);
  });

  it('시계 자리: setTimeout 21(570차 — 차이 보고서의 쉼 하나, 562차 — 투영도 진행 하나, 560차 — 구멍 번호 하나, 283차 — 알림 둘을 하나로, 288차 — hearLate 하나, 374차 — 최근 문서 0시 하나, 491차 — 문맥 10초 안내 하나 — 도구 쪽 내려받기 주소 거두기 둘은 따로)가 표와 같고(hover239 TIMERS와 같은 셈) 보이는 내용을 닫는 것은 pushToast 하나뿐 — setInterval·animationend·transitionend 0, requestIdleCallback은 앱 하나', () => {
    const got: Record<string, string[]> = {};
    for (const [f, t] of SRC) {
      const heads = [...t.matchAll(/\bsetTimeout\(\s*(\(\)\s*=>|[\w.]+)/g)].map((m) => m[1]!.replace(/\s+/g, ' '));
      if (heads.length) got[f] = heads;
    }
    expect(got).toEqual(Object.fromEntries(Object.entries(CLOCKS).map(([f, s]) => [f, s.map(([hd]) => hd)])));
    expect(Object.entries(CLOCKS).flatMap(([f, s]) => s.filter(([, , c]) => c).map(([hd]) => `${f} ${hd}`))).toEqual([`${DOM} close`]);
    // hover239(239차)의 시간 닫힘 표와 같은 수
    const h239 = read('tests/app/hover239.test.ts');
    const at = h239.indexOf('const TIMERS');
    const timers = Object.fromEntries([...h239.slice(at, h239.indexOf('};', at)).matchAll(/'([^']+)': \[(\d+),/g)].map((m) => [m[1]!, Number(m[2])]));
    expect(timers).toEqual(Object.fromEntries(Object.entries(CLOCKS).map(([f, s]) => [f, s.length])));
    expect(SRC.filter(([, t]) => /\bsetInterval\(|animationend|transitionend/.test(t)).map(([f]) => f)).toEqual([]);
    expect(SRC.filter(([, t]) => /requestIdleCallback/.test(t)).map(([f]) => f)).toEqual([APP]);
    expect(textOf(APP)).toMatch(/const warm = \(\) => this\.client\.warm\(\);[\s\S]{0,300}if \(idle\) idle\(warm, \{ timeout: 2000 \}\);\s*else setTimeout\(warm, 500\);/);
  });

  it('스타일시트: 시간으로 숨기는 움직임 없음(@keyframes는 여는 중 모름 꼴 막대 하나 — 510차, 전환은 진행 막대 폭·손잡이 색뿐 — 움직임 줄이기면 0초), 알림은 올릴 수 있다(알림 칸만 pointer-events: none)', () => {
    const css = read('src/app/styles.css').replace(/\/\*[\s\S]*?\*\//g, '');
    expect([...css.matchAll(/@keyframes\s+([\w-]+)/g)].map((m) => m[1])).toEqual(['busy-slide']);
    expect([...css.matchAll(/(?:^|[{;\s])((?:transition|animation)[\w-]*)\s*:\s*([^;{}]+);/g)].map((m) => [m[1], m[2]!.trim()])).toEqual([
      ['transition', 'width 0.15s ease-out'],
      ['animation', 'busy-slide 1.2s ease-in-out infinite alternate'],
      ['transition', 'background 0.12s'],
      ['transition-duration', '0s !important'],
      ['animation-duration', '0s !important'],
      ['animation-iteration-count', '1 !important'],
    ]);
    expect(css).toMatch(/\n\.toasts \{[^}]*pointer-events: none;/);
    expect(css).toMatch(/\n\.toast \{[^}]*pointer-events: auto;/);
  });
});

// ───────────────────────── 실제 앱 알림(가짜 시계) ─────────────────────────

const TEN_MIN = 10 * 60 * 1000;
interface AppPrivate {
  showError(parts: string[], action?: { label: string; run: () => void }): () => void;
}
let app: StepApp;
let root: HTMLElement;
let out: HTMLButtonElement;
const box = (): HTMLElement => root.querySelector<HTMLElement>('.toasts')!;
const latest = (): HTMLElement => box().lastElementChild as HTMLElement;
const xOf = (t: Element): HTMLButtonElement => t.querySelector<HTMLButtonElement>('button.icon-btn[aria-label="알림 닫기"]')!;

beforeAll(() => {
  root = h('div', { id: 'app' });
  out = h('button', { type: 'button' }, '밖');
  document.body.append(out, root);
  app = new StepApp(root);
});
afterAll(() => {
  root.remove();
  out.remove();
});
afterEach(() => {
  for (const t of [...box().children]) xOf(t)?.click();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** 갈래의 알림을 실제 앱 길로 띄운다(받기 실패는 fail, 열기 오류는 showError, 나머지는 toast) */
function launch(r: Row, kind: Kind, ms: number): HTMLElement {
  const run = (): void => {};
  if (r.id === 'A2') app.fail('내보내기 기능을 받지 못했습니다.', run)(new TypeError('Failed to fetch dynamically imported module'));
  else if (r.id === 'A3') (app as unknown as AppPrivate).showError(['예제 모형을 받지 못했습니다.'], { label: r.action!, run });
  else if (r.id === 'A6') (app as unknown as AppPrivate).showError(['house.ifc: 파일을 열지 못했습니다.', IFC_MESSAGE], { label: r.action!, run });
  else if (r.id === 'A7') (app as unknown as AppPrivate).showError(['part.stp: 파일을 열지 못했습니다.', 'files.example에서 파일을 받지 못했습니다.'], { label: r.action!, run });
  else if (r.id === 'E1') (app as unknown as AppPrivate).showError(['a.stp: 파일을 읽지 못했습니다.', '파일이 비어 있습니다.']);
  else app.toast(`${r.id} ${r.what}`, kind, ms, r.action ? { label: r.action, run } : undefined);
  return latest();
}

const CASES: [name: string, row: Row, kind: Kind, ms: number][] = ROWS.filter((r) => r.verdict !== 'keep').flatMap((r) =>
  r.times.map(([kind, ms]): [string, Row, Kind, number] => [`${r.id} ${kind} ${ms}ms${r.action ? ` · 「${r.action}」` : ''}`, r, kind, ms]),
);

describe('243차: 실제 앱 알림 — 올림·초점 동안 남고 떠나면 처음 시간, ✕는 곧(가짜 시계)', () => {
  it.each(CASES)('%s', (_, r, kind, ms) => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    // 올림: 끝 1 ms 전에 올리면 10분이 지나도 남고(동작 단추도), 떠나면 처음 시간을 다시
    let t = launch(r, kind, ms);
    expect([t.className, t.getAttribute('role'), t.querySelector('.toast-act')?.textContent ?? null, !!xOf(t)]).toEqual([`toast ${kind}`, kind === 'error' ? 'alert' : 'status', r.action, true]);
    vi.advanceTimersByTime(ms - 1);
    t.dispatchEvent(new Event('pointerenter'));
    vi.advanceTimersByTime(TEN_MIN);
    expect([t.isConnected, t.querySelector('.toast-act')?.textContent ?? null]).toEqual([true, r.action]);
    t.dispatchEvent(new Event('pointerleave'));
    vi.advanceTimersByTime(ms - 1);
    expect(t.isConnected).toBe(true);
    vi.advanceTimersByTime(1);
    expect(t.isConnected).toBe(false);
    // 초점: 끝 1 ms 전에 동작 단추(없으면 ✕)로 가면 10분이 지나도 남고, 밖으로 떠나면 처음 시간을 다시(초점은 옮기지 않음)
    out.focus();
    t = launch(r, kind, ms);
    const btn = t.querySelector<HTMLButtonElement>('.toast-act') ?? xOf(t);
    vi.advanceTimersByTime(ms - 1);
    btn.focus();
    vi.advanceTimersByTime(TEN_MIN);
    expect([t.isConnected, document.activeElement]).toEqual([true, btn]);
    out.focus();
    vi.advanceTimersByTime(ms - 1);
    expect(t.isConnected).toBe(true);
    vi.advanceTimersByTime(1);
    expect([t.isConnected, document.activeElement]).toEqual([false, out]);
    // ✕: 시간을 쓰지 않고 곧 닫는다
    t = launch(r, kind, ms);
    xOf(t).click();
    expect([t.isConnected, box().children.length]).toEqual([false, 0]);
  });

  it('A2 받기 실패: 「다시 시도」로 또 받지 못하면 같은 글 알림 하나에 「새로 고침」 — 그 알림도 올림 동안 남고 떠나면 8초', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const msg = '보기 링크 기능을 받지 못했습니다.';
    let tries = 0;
    const retry = (): void => {
      tries++;
      app.fail(msg, retry)(new TypeError('Failed to fetch dynamically imported module'));
    };
    app.fail(msg, retry)(new TypeError('Failed to fetch dynamically imported module'));
    latest().querySelector<HTMLButtonElement>('.toast-act')!.click();
    const t = latest();
    expect([tries, box().children.length, t.textContent?.includes(msg), t.querySelector('.toast-act')?.textContent]).toEqual([1, 1, true, '새로 고침']);
    t.dispatchEvent(new Event('pointerenter'));
    vi.advanceTimersByTime(TEN_MIN);
    expect(t.isConnected).toBe(true);
    t.dispatchEvent(new Event('pointerleave'));
    vi.advanceTimersByTime(7999);
    expect(t.isConnected).toBe(true);
    vi.advanceTimersByTime(1);
    expect(t.isConnected).toBe(false);
  });

  it('K1 문맥 잃음 안내(앱 어댑터 꼴): 올리지 않아도 20시간이 지나도 남고(data-keep), 되찾으면 닫고 되찾음 안내는 3.5초', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    let lost = (): void => {};
    let back = (): void => {};
    const v = {
      onContextLost: (f: () => void) => ((lost = f), () => {}),
      onContextRestore: (f: () => void) => ((back = f), () => {}),
    } as unknown as Parameters<typeof watchGraphicsContext>[0];
    const off = watchGraphicsContext(v, (msg, kind, ms, keep) => app.toast(msg, kind, ms, undefined, keep));
    lost();
    const t = latest();
    expect([t.className, t.hasAttribute('data-keep')]).toEqual(['toast warn', true]);
    vi.advanceTimersByTime(20 * H);
    expect(t.isConnected).toBe(true);
    back();
    const r = latest();
    expect([t.isConnected, r.querySelector('span')?.textContent]).toEqual([false, CONTEXT_RESTORED_MESSAGE]);
    vi.advanceTimersByTime(3499);
    expect(r.isConnected).toBe(true);
    vi.advanceTimersByTime(1);
    expect(r.isConnected).toBe(false);
    off();
  });
});
