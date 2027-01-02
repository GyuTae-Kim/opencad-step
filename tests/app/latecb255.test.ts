// @vitest-environment jsdom
/**
 * 255차(재발 막기): 끝난 뒤 늦게 도는 콜백 — setTimeout·requestAnimationFrame·약속 뒤 코드가, 그것을 건 파일·작업·창·측정이 이미 끝난 뒤에 돌아
 * 옛 상태를 건드리면 안 된다(리드가 적어 둔 기준 — 끝난 때: 새 파일 열기·분해 끄기·간섭 검사 멈춤·창 닫기·측정 끄기·Esc). 통과 꼴은 셋:
 * 끝날 때 거둠(clearTimeout·cancelAnimationFrame·terminate·AbortSignal), 콜백 머리에서 살아 있음 보기(isConnected·this.doc === d·차례 번호), 건드려도 해 없음.
 * - 감사 표(README 개발 절 255차 문단·.runtime 표와 같은 id): src 전체 .ts의 시계·그림 틀·워커 자리를 파일마다 세어 표(CLOCKS)와 같다 — 표 밖으로 새 자리가 생기면 실패.
 *   setTimeout 셈은 timing243 CLOCKS·hover239 TIMERS와 같아야 한다(hover239 표를 읽어 견준다). 자리마다(SITES)·약속 뒤 길마다(AWAITS — 여는 길·질량 속성·곡면·
 *   간섭 검사·조각 받기) 지키는 꼴의 근거 원문.
 * - 실제 앱(StepApp — jsdom, main.ts 차례: 앱 → 번역층 → start, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로 — listeners252 꼴):
 *   O1~O3(NC 239차 꼴): 여는 앞 기다림(이름이 STEP이 아닌 파일의 앞부분·최근 문서의 저장한 파일·공유 받기의 최근 목록)을 붙잡은 채 예제(또는 다른 최근 문서)를 열고
 *   놓아 주면, 늦게 끝난 앞 열기가 새 문서를 덮지 않는다(문서·제목·덮개·알림 그대로) — 고치기 전에는 차례(loadSeq)를 load에서 잡아 늦은 앞 열기가 새 차례를 받았다.
 *   O14: 분해 손질 파일 글을 읽는 동안 분해를 끄거나 다른 문서를 열면 읽은 뒤 옛 문서에 걸지 않고 새 화면에 알림이 없다.
 *   T15: 나무 줄을 손가락으로 길게 누르는 동안 다른 문서가 열리면(나무를 다시 그림) 0.5초 뒤 옛 줄의 열쇠로 새 문서 마디를 고르거나 작업 메뉴를 열지 않는다.
 *   처음부터 잡히지 않은 약속 거부·예외 0.
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저(252~254차와 같은 목록). 13번: 기다림은 vi.waitFor(조건·상한)·마감 안 DOM 조용함이고,
 *   횟수 고리는 마이크로태스크 비우기뿐(13번 예외). 나무 길게 누름만 가짜 시계(setTimeout·clearTimeout — 그 0.5초)로 센다.
 * src를 소스 글로 읽는다(ci-guard 12번 — 아래 파일의 시계·그림 틀·워커 줄과 근거 줄을 바꾸면 이 시험도).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { HOLD_MENU_MS, touchPointerEvent } from '../../src/app/aim';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { SAMPLE_NAME } from '../../src/app/files';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu, menuOpen } from '../../src/app/menu';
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

const AIM = 'src/app/aim.ts';
const APP = 'src/app/app.ts';
const CLIENT = 'src/app/client.ts';
const DOM = 'src/app/dom.ts';
const ENTPICK = 'src/app/entpick.ts';
const EXACTB = 'src/app/exactbound.ts';
const EXACTD = 'src/app/exactdist.ts';
const EXPT = 'src/app/explodetool.ts';
const KEYNAV = 'src/app/keynav.ts';
const KEYSNAP = 'src/app/keysnap.ts';
const PANEL = 'src/app/panel.ts';
const RECENT = 'src/app/recent.ts';
const RESIZE = 'src/app/resize.ts';
const TREE = 'src/app/treeview.ts';
const UPLOAD = 'src/app/upload.ts';
const WORKER = 'src/worker/parse.worker.ts';
const LANGMENU = 'node_modules/opencad-site-kit/i18n/language-menu.ts';

// ───────────────────────── 감사 표 ─────────────────────────

/** 세는 꼴(차례 그대로 CLOCKS의 수) */
const KINDS: [name: string, re: RegExp][] = [
  ['setTimeout', /\bsetTimeout\(/g],
  ['clearTimeout', /\bclearTimeout\(/g],
  ['requestAnimationFrame', /\brequestAnimationFrame\(/g],
  ['cancelAnimationFrame', /\bcancelAnimationFrame\(/g],
  ['new Worker', /\bnew Worker\(/g],
  ['terminate', /\.terminate\(\)/g],
];
/** 파일 → [setTimeout, clearTimeout, requestAnimationFrame, cancelAnimationFrame, new Worker, terminate()] — 255차 표 1(리드 셈: 16·7·9줄(부름 10)·2·2·8) */
const CLOCKS: Record<string, number[]> = {
  [AIM]: [2, 1, 0, 0, 0, 0],
  // 283차: 앱 rAF 하나(R9 — 질량 속성 맡기 미룸을 다음 그림 뒤에) 7 → 8, 알림 시계 두 자리(T8·T9)를 arm 하나로 2 → 1
  // 374차: 최근 문서 때 글 0시 시계(T18 — 다시 그릴 때 앞 것을 지움) setTimeout 5 → 6·clearTimeout 0 → 1
  [APP]: [6, 1, 8, 0, 1, 5],
  [CLIENT]: [0, 0, 0, 0, 1, 3],
  // 288차: hearLate(T17·R10 — 알림 칸 마디를 한 번 그린 뒤 알리기) setTimeout 1 → 2·rAF 1 → 2. 297차: 알림이 빠질 때 그 시계도 지움 clearTimeout 1 → 2
  // 566차: 견주기 워커(견줄 때마다 새로 — 끝나거나 멈추면 끝낸다)와 그 끝냄. 567차: 달라진 면을 모두 셈한 뒤의 끝냄(570차: 종이의 그림을 물으려고 견주기를 끌 때까지 남겨 뺌)
  'src/app/compareview.ts': [0, 0, 0, 0, 1, 1],
  // 570차: 차이 보고서의 글자를 그리는 사이 쉼(T24)
  'src/app/comparepaper.ts': [1, 0, 0, 0, 0, 0],
  [DOM]: [2, 2, 2, 1, 0, 0],
  [ENTPICK]: [1, 0, 0, 0, 0, 0],
  // 491차: 문맥 잃은 뒤 10초 할 일 안내 시계(T21)와 그 지움(dropHint — 되찾음·다음 잃음·풂)
  'src/app/gpucontext.ts': [1, 1, 0, 0, 0, 0],
  [EXACTB]: [1, 1, 0, 0, 0, 0],
  // 557차: 구멍 표의 검사 워커(찾을 때마다 새로 — 새 찾기 · 멈추기 · 다른 문서가 앞 것을 끝낸다)와 그 끝냄 둘. 560차: 구멍 번호를 다시 고르는 시계(T22)와 그 지움 셋(다시 걸기 · 끄기 · 결과 지우기)
  'src/app/holesview.ts': [1, 3, 0, 0, 1, 2],
  // 562차: 투영도 워커(저장할 때마다 새로 — 끝나거나 멈추면 끝낸다)와 0.4초 뒤 진행 알림 시계(T23)와 그 지움
  'src/app/projectrun.ts': [1, 1, 0, 0, 1, 1],
  // 582차: 조립한 방향으로 떼는 셈의 검사 워커(고를 때마다 새로 — 끝나거나 다른 방식 · 다른 문서면 끝내고 늦은 답을 버린다)
  'src/app/unmakerun.ts': [0, 0, 0, 0, 1, 1],
  // 587차: 조립 차례의 검사 워커(문서마다 하나 — 목록을 닫거나 다른 문서면 끝내고, 앞 물음의 답은 번호로 버린다)와 그 끝냄
  'src/app/steporder.ts': [0, 0, 0, 0, 1, 1],
  // 588차: 판금 전개도의 검사 워커(대화 상자를 닫거나, 답을 받거나, 받지 못하면 끝낸다)
  'src/app/flatview.ts': [0, 0, 0, 0, 1, 3],
  // 606차: 판금 찾기와 앉히기의 두 워커(끝내는 데는 work 하나)
  'src/app/nestview.ts': [0, 0, 0, 0, 2, 0],
  // 607차: 워커 하나에 한 번 묻는 틀(원판에 앉히기에서 떼어 접는 차례와 나눠 씀)과, 접는 차례의 두 워커
  'src/app/askwork.ts': [0, 0, 0, 0, 0, 1],
  'src/app/foldview.ts': [0, 0, 0, 0, 2, 0],
  // 608차: 드릴 프로그램의 구멍 찾기(검사 워커)
  'src/app/drillview.ts': [0, 0, 0, 0, 1, 0],
  // 609차: 조일 공구의 셈(끝냄은 askwork.ts)
  'src/app/wrenchview.ts': [0, 0, 0, 0, 1, 0],
  // 618차: 볼트의 앞뒤로 비어 있는 데를 재는 셈(끝냄은 askwork.ts)
  'src/app/boltlenview.ts': [0, 0, 0, 0, 1, 0],
  // 619차: 손이 끼일 데의 워커(끝냄은 askwork.ts)와 저장
  'src/app/pinchview.ts': [0, 0, 0, 0, 1, 0],
  // 611차: 용접 토치의 셈(끝냄은 askwork.ts)
  'src/app/torchview.ts': [0, 0, 0, 0, 1, 0],
  // 612차: 고이는 데의 셈(끝냄은 askwork.ts)
  'src/app/drainview.ts': [0, 0, 0, 0, 1, 0],
  // 614차: 상자에 담기의 셈(끝냄은 askwork.ts)
  'src/app/packview.ts': [0, 0, 0, 0, 1, 0],
  // 615차: 칠할 넓이의 셈(끝냄은 askwork.ts)
  'src/app/coatview.ts': [0, 0, 0, 0, 1, 0],
  // 616차: 빼는 차례의 셈(부품을 읽어 둔 채 이어 묻는다 — 묶음을 닫거나 다른 문서를 열면 끝냄)
  'src/app/pullview.ts': [0, 0, 0, 0, 1, 1],
  // 617차: 전에 만든 부품을 찾는 셈(다 찾은 뒤에도 쥐고 겹쳐 보기를 묻는다 — 멈추거나 닫거나 다른 문서를 열면 끝냄)
  'src/app/madeview.ts': [0, 0, 0, 0, 1, 1],
  // 610차: 들어 올릴 때의 구멍 찾기(검사 워커. 끝냄은 askwork.ts)
  'src/app/liftview.ts': [0, 0, 0, 0, 1, 0],
  // 626차: 호스와 케이블의 셈(부품을 쥔 채 이어 묻는다 — 묶음을 닫거나 다른 문서를 열거나 받지 못하면 끝냄)
  'src/app/hoseview.ts': [0, 0, 0, 0, 1, 2],
  // 627차: 움직일 때의 호스 셈(물음이 바뀌거나 묶음을 닫으면 끝냄)
  'src/app/hosemoveview.ts': [0, 0, 0, 0, 1, 1],
  // 589차: 고른 부품의 STEP 저장 — 견주기 워커(누를 때마다 새로 — 대화 상자를 닫거나, 답을 받거나, 받지 못하면 끝낸다)
  'src/app/stepsave.ts': [0, 0, 0, 0, 1, 3],
  // 625차: 정보를 지운 STEP — 같은 워커를 같은 꼴로(고른 것을 바꿔도 끝낸다)
  'src/app/scrubview.ts': [0, 0, 0, 0, 1, 3],
  // 591차: 끼움 표의 검사 워커(멈추거나, 답을 받거나, 받지 못하거나, 다른 문서를 열면 끝낸다)
  'src/app/findgroup.ts': [0, 0, 0, 0, 1, 4],
  // 596차: 두께와 구배의 워커(멈추거나, 답을 받거나, 받지 못하거나, 다시 재거나, 다른 문서를 열면 한곳에서 끝낸다)
  'src/app/moldview.ts': [0, 0, 0, 0, 1, 1],
  // 597차: 움직여 보기의 두 워커 — 답을 받거나 받지 못하면, 멈추거나 축을 바꾸면, 다른 문서를 열거나 닫으면 끝낸다(걸리는 데를 찾은 워커는 자세마다 물으려고 닫을 때까지 둔다)
  // 620차: 이어 움직이기를 열면 걸리는 데를 찾던 워커를 끝냄(7 → 8)
  'src/app/moveview.ts': [0, 0, 0, 0, 2, 8],
  // 621차: 이어 움직이는 동안 걸리는 데의 워커 — 이음을 바꾸거나, 멈추거나, 닫거나, 다른 문서를 열면 한곳에서 끝낸다(다 본 뒤에는 자세마다 겹친 것을 물으려고 둔다)
  'src/app/linkview.ts': [0, 0, 0, 0, 1, 1],
  // 622차: 틈을 찾는 사이의 쉼 — 틈이나 기구가 바뀌었으면 깨어나 바로 그만둔다(turn). 화면이 워커를 끝내면 함께 사라진다
  'src/worker/move.worker.ts': [1, 0, 0, 0, 0, 0],
  // 598차: 검사표의 투영도 워커(끝냄은 setjob.ts Desk가)
  'src/app/inspectview.ts': [0, 0, 0, 0, 1, 0],
  // 592차: 가공 견적의 검사 워커(대화 상자를 닫거나, 답을 받거나, 받지 못하면 한곳에서 끝낸다)
  'src/app/quoteview.ts': [0, 0, 0, 0, 1, 1],
  // 595차: 앞 판을 읽는 워커 하나와 끝내기 둘(답을 받았을 때 · 멈추거나 상자를 닫을 때) — 늦은 답은 번호와 off로 버린다
  'src/app/revise.ts': [0, 0, 0, 0, 1, 2],
  // 603차: 앞 판의 관을 찾는 검사 워커(답을 받거나, 받지 못하거나, 묶음을 지우거나, 칸을 다시 열면 끝낸다)
  'src/app/bendwas.ts': [0, 0, 0, 0, 1, 4],
  // 604차: 앞 판의 이음을 찾는 검사 워커(끝내는 데는 halt 하나)와, 깎기 표가 틀(findgroup.ts)에 건네는 워커(끝내는 것도 틀이 한다)
  'src/app/weldwas.ts': [0, 0, 0, 0, 1, 1],
  'src/app/millview.ts': [0, 0, 0, 0, 1, 0],
  // 605차: 앞 판의 깎는 방향을 재는 워커(끝내는 데는 halt 하나)와, 3D 프린트 표가 틀(findgroup.ts)에 건네는 워커(끝내는 것도 틀이 한다)
  'src/app/millwas.ts': [0, 0, 0, 0, 1, 1],
  'src/app/printview.ts': [0, 0, 0, 0, 1, 0],
  // 590차: 부품 도면 한 벌 — 투영도 워커와 검사 워커(부품을 하나씩 묻는다. 다 그리거나, 멈추거나, 상자를 닫거나, 죽으면 끝낸다)
  'src/app/setjob.ts': [0, 0, 0, 0, 2, 1],
  [KEYNAV]: [1, 0, 0, 0, 0, 0],
  [KEYSNAP]: [0, 0, 1, 0, 0, 0],
  [PANEL]: [1, 1, 0, 0, 0, 0],
  [RESIZE]: [1, 1, 0, 0, 0, 0],
  [TREE]: [1, 2, 1, 1, 0, 0],
  [WORKER]: [1, 0, 0, 0, 0, 0],
  // STEP STL 변환 쪽(앱 밖 다른 쪽): 내려받기 임시 주소 거두기(T19)
  'src/convert/tool.ts': [1, 0, 0, 0, 0, 0],
  // 규격 부품 CAD 쪽(앱 밖 다른 쪽): 내려받기 임시 주소 거두기(T20)
  'src/parts/page.ts': [1, 0, 0, 0, 0, 0],
};

/** 지키는 꼴 — 거둠: 끝날 때 거둔다, 살아 있음: 콜백 머리에서 본다, 해 없음, 앱 한 번·셈 밖, 견줌: 부르는 쪽이 차례를 견준다, 고침: 255차가 더한 살아 있음 보기 */
type Guard = '거둠' | '살아 있음' | '해 없음' | '앱 한 번' | '셈 밖' | '견줌' | '막음' | '고침';
interface Site {
  id: string;
  file: string;
  kind: 'setTimeout' | 'requestAnimationFrame';
  /** 이 줄이 맡는 부름 수 */
  n: number;
  what: string;
  guard: Guard[];
  /** 근거 원문(파일 — 없으면 그 자리 파일, 정규식) */
  proof: [file: string | null, re: RegExp][];
}
const SITES: Site[] = [
  { id: 'T1', file: AIM, kind: 'setTimeout', n: 1, what: '길게 누름 — 정밀 조준', guard: ['거둠', '살아 있음'], proof: [[null, /this\.timer = setTimeout\(\(\) => this\.start\(id\), AIM_HOLD_MS\);/], [null, /this\.heldId !== null \|\| !this\.opts\.enabled\(\)\) return;/], [null, /cancel\(\): void \{\s*this\.stopTimer\(\);/], [APP, /this\.aim\?\.cancel\(\);\s*if \(v\.measureMode\) v\.clearMeasure\(\);/]] },
  { id: 'T2', file: AIM, kind: 'setTimeout', n: 1, what: '길게 누름 — 작업 메뉴', guard: ['거둠', '살아 있음'], proof: [[null, /this\.timer = setTimeout\(\(\) => this\.hold\(id\), HOLD_MENU_MS\);/], [null, /this\.heldId !== null \|\| this\.opts\.enabled\(\)\) return;/]] },
  { id: 'T3', file: APP, kind: 'setTimeout', n: 1, what: '질량 속성 맡기 미룸(올리는 중)', guard: ['살아 있음'], proof: [[null, /setTimeout\(go, 100\)\);/], [null, /if \(this\.doc !== doc \|\| doc\.props\.state !== 'running'\) return;/]] },
  { id: 'T4', file: APP, kind: 'setTimeout', n: 1, what: '질량 속성 맡기 시작(그린 뒤)', guard: ['살아 있음'], proof: [[null, /requestAnimationFrame\(\(\) => setTimeout\(go, 0\)\);/]] },
  { id: 'T5', file: APP, kind: 'setTimeout', n: 1, what: '내려받기 주소 거두기', guard: ['해 없음'], proof: [[null, /setTimeout\(\(\) => URL\.revokeObjectURL\(a\.href\), 4000\);/]] },
  { id: 'T6', file: APP, kind: 'setTimeout', n: 1, what: '해석 워커 미리 띄우기', guard: ['앱 한 번'], proof: [[null, /else setTimeout\(warm, 500\);/]] },
  { id: 'T7', file: APP, kind: 'setTimeout', n: 1, what: '덮개 글 그릴 틈(nextPaint)', guard: ['견줌'], proof: [[null, /await nextPaint\(\);\s*if \(seq !== this\.loadSeq\) return false;/], [null, /const put = \(\) => this\.busyStage\.dataset\.stage === st &&/]] },
  // 283차: 처음(T9)·떠난 뒤 다시(T8)·탭이 다시 보인 뒤를 arm 한 자리로(올림·초점·탭 숨김이면 멈춤), 탭 숨김 듣개는 알림이 빠질 때 뗀다
  { id: 'T8·T9', file: DOM, kind: 'setTimeout', n: 1, what: '알림 닫힘 — 처음·떠난 뒤·탭이 다시 보인 뒤', guard: ['거둠', '해 없음'], proof: [[null, /clearTimeout\(timer\);\s*timer = over \|\| inside \|\| document\.hidden \? undefined : setTimeout\(close, ms\);/], [null, /if \(to\?\.isConnected && /], [null, /\n {2}arm\(\);\n {2}return close;/], [null, /const had = !!a && x\.contains\(a\);\s*x\.remove\(\);\s*offVisible\.get\(x\)\?\.\(\);/]] },
  { id: 'T10', file: ENTPICK, kind: 'setTimeout', n: 1, what: '나눠 돌리기 쉼', guard: ['거둠', '살아 있음'], proof: [[null, /return void setTimeout\(res, 0\);/], [null, /signal\.throwIfAborted\(\);/], [null, /if \(this\.ac !== ac\) return;/]] },
  { id: 'T11', file: EXACTB, kind: 'setTimeout', n: 1, what: '시간 조각', guard: ['거둠'], proof: [[null, /timer = setTimeout\(step, 0\);/], [null, /stopped = true;\s*clearTimeout\(timer\);/], [EXACTD, /if \(job !== mine\) return;/]] },
  { id: 'T12', file: KEYNAV, kind: 'setTimeout', n: 1, what: '초점 되찾기(다음 차례)', guard: ['살아 있음'], proof: [[null, /const now = document\.activeElement;\s*if \(now && now !== document\.body && \(now !== a \|\| usable\(a\)\)\) return;/], [null, /if \(to && usable\(to\)\) to\.focus\(/]] },
  { id: 'T13', file: PANEL, kind: 'setTimeout', n: 1, what: '거르기 칸 늦춤', guard: ['거둠', '해 없음'], proof: [[null, /clearTimeout\(this\.filterTimer\);\s*this\.filterTimer = window\.setTimeout\(\(\) => \{/], [null, /this\.doc === d && d\.panelTab === 'tree' && this\.filterNote/]] },
  { id: 'T14', file: RESIZE, kind: 'setTimeout', n: 1, what: '손잡이 한 번·두 번 누르기 가르기', guard: ['거둠', '해 없음'], proof: [[null, /if \(t !== null\) clearTimeout\(t\);/], [null, /this\.tap = setTimeout\(\(\) => \{/]] },
  { id: 'T15', file: TREE, kind: 'setTimeout', n: 1, what: '나무 줄 길게 누름', guard: ['거둠', '살아 있음', '고침'], proof: [[null, /p\.timer = setTimeout\(\(\) => \{/], [null, /clearTimeout\(hold\.timer\);/], [null, /const row = ev\.currentTarget as Element \| null;/], [null, /if \(hold !== p \|\| !f \|\| !row\?\.isConnected\) return;/]] },
  { id: 'T27', file: 'src/worker/move.worker.ts', kind: 'setTimeout', n: 1, what: '워커 안 틈을 찾는 사이 쉼(622차) — 깨어나면 차례가 바뀌었는지 본다', guard: ['셈 밖'], proof: [[null, /await new Promise\(\(ok\) => setTimeout\(ok, 0\)\);\s*if \(mine !== turn\) return;/]] },
  { id: 'T16', file: WORKER, kind: 'setTimeout', n: 1, what: '워커 안 해석 쉼', guard: ['셈 밖'], proof: [[null, /const pause = \(\) => new Promise<void>\(\(r\) => setTimeout\(r, 0\)\);/]] },
  // 491차: 문맥을 잃을 때마다 10초 시계 — 되찾음·다음 잃음·듣기 풂이 지우고(거둠), 울릴 때 아직 잃은 채인지 본다(살아 있음)
  { id: 'T21', file: 'src/app/gpucontext.ts', kind: 'setTimeout', n: 1, what: '문맥 잃은 뒤 10초 할 일 안내', guard: ['거둠', '살아 있음'], proof: [[null, /const dropHint = \(\): void => \{\s*clearTimeout\(hintTimer\);/], [null, /hintTimer = undefined;\s*if \(lost\) closeHint = toast\(/]] },
  // 560차: 카메라가 멈춘 뒤 지금 문서의 덧그림을 다시 그림 — 늦게 울려 다른 문서여도 그 문서의 것을 그릴 뿐(문서가 없으면 비움)
  { id: 'T22', file: 'src/app/holesview.ts', kind: 'setTimeout', n: 1, what: '카메라가 멈춘 뒤 구멍 번호 다시 고르기', guard: ['거둠', '해 없음'], proof: [[null, /clearTimeout\(settle\);\s*settle = window\.setTimeout\(redraw, 160\);/], [APP, /holesFollow\(this\.doc, \(\) => this\.drawMarks\(\)\);/]] },
  // 562차: 셈이 0.4초를 넘기면 진행 알림을 띄움 — 끝나거나 멈출 때(새 문서 포함) 지우고, 띄운 알림도 닫는다
  { id: 'T23', file: 'src/app/projectrun.ts', kind: 'setTimeout', n: 1, what: '투영도 진행 알림 띄우기', guard: ['거둠'], proof: [[null, /off = true;\s*hush\(\);\s*box\?\.close\(\);\s*w\?\.terminate\(\);/], [APP, /this\.stopDrawing\?\.\(\);\s*this\.checkWorker\?\.terminate\(\);/]] },
  // 570차: 쉰 뒤에도 글자를 마저 그리고, 다 그린 뒤 그만두었는지 본다
  { id: 'T24', file: 'src/app/comparepaper.ts', kind: 'setTimeout', n: 1, what: '차이 보고서 — 글자를 그리는 사이 쉼', guard: ['살아 있음'], proof: [[null, /await type\.warm\(words\(t\), rest\);\s*if \(s\.gone\(\)\) return null;/]] },
  { id: 'R1', file: APP, kind: 'requestAnimationFrame', n: 1, what: '질량 속성 맡기 시작(T4와 같은 go)', guard: ['살아 있음'], proof: [[null, /requestAnimationFrame\(\(\) => setTimeout\(go, 0\)\);/]] },
  { id: 'R2', file: APP, kind: 'requestAnimationFrame', n: 2, what: '새 문서를 보인 뒤 두 그림 — 맞춰 보기·홈·보기 링크', guard: ['해 없음', '살아 있음'], proof: [[null, /requestAnimationFrame\(\(\) =>\s*requestAnimationFrame\(\(\) => \{\s*this\.viewer\?\.fit\(false\);/], [null, /if \(this\.doc === doc && this\.viewer\) doc\.home = this\.viewer\.getCamera\(\);/], [null, /if \(link && this\.doc === doc\) \{/]] },
  { id: 'R3', file: APP, kind: 'requestAnimationFrame', n: 1, what: '잠금 바뀐 뒤 스냅 이름 다시 읽기', guard: ['해 없음'], proof: [[null, /if \(on\) requestAnimationFrame\(\(\) => this\.scheduleHoverSnap\(\)\);/], [null, /this\.hoverSnapRaf = nextFrame\(this\.hoverSnapRaf, \(\) => \{/]] },
  // 261차: 사용자가 패널을 열고 닫을 때만(fit — 휴대폰 ↔ 넓은 화면 경계를 넘어 저절로 닫는 길은 맞추지 않음, resize261)
  { id: 'R4', file: APP, kind: 'requestAnimationFrame', n: 2, what: '좁은 화면 패널 열고 닫은 뒤 맞춰 보기', guard: ['해 없음'], proof: [[null, /if \(fit && this\.narrow\?\.matches && this\.viewer\) requestAnimationFrame\(\(\) => requestAnimationFrame\(\(\) => this\.viewer\?\.fit\(false\)\)\);/]] },
  { id: 'R5', file: APP, kind: 'requestAnimationFrame', n: 1, what: 'nextPaint(T7)', guard: ['견줌'], proof: [[null, /return new Promise\(\(r\) => requestAnimationFrame\(\(\) => setTimeout\(r, 0\)\)\);/]] },
  { id: 'R6', file: DOM, kind: 'requestAnimationFrame', n: 1, what: 'nextFrame(앞 예약을 지우고)', guard: ['거둠'], proof: [[null, /if \(prev\) cancelAnimationFrame\(prev\);\s*return requestAnimationFrame\(cb\);/]] },
  { id: 'R7', file: KEYSNAP, kind: 'requestAnimationFrame', n: 1, what: '화살표 잠금 안내 한 줄', guard: ['해 없음'], proof: [[null, /requestAnimationFrame\(\(\) => \{\s*if \(lead\) live\.textContent = lead;/]] },
  { id: 'R8', file: TREE, kind: 'requestAnimationFrame', n: 1, what: '가상 목록 굴림', guard: ['거둠', '살아 있음'], proof: [[null, /cancelAnimationFrame\(this\.raf\);/], [null, /this\.raf \|\|= requestAnimationFrame\(\(\) => \{\s*this\.raf = 0;\s*if \(this\.list\.isConnected\) this\.update\(\);/]] },
  // 283차: 올리는 중 질량 속성 맡기 미룸(T3)을 다음 그림 뒤에 — 숨은 탭에서 그림이 멈춘 동안 시계로 헛돌지 않게(hiddentab283)
  { id: 'R9', file: APP, kind: 'requestAnimationFrame', n: 1, what: '질량 속성 맡기 미룸 — 다음 그림 뒤(T3와 같은 go)', guard: ['살아 있음'], proof: [[null, /requestAnimationFrame\(\(\) => setTimeout\(go, 100\)\);/]] },
  // 288차: 알림 칸에 넣은 마디를 한 번 그린 뒤까지 트리에서 뺐다가 되돌림 — 늦게 울려도 그 마디의 aria-hidden만 걷는다(떨어진 마디면 아무 일 없음)
  { id: 'T17', file: DOM, kind: 'setTimeout', n: 1, what: 'hearLate — 그린 뒤 알림 칸 마디 되돌리기', guard: ['해 없음'], proof: [[null, /requestAnimationFrame\(\(\) => setTimeout\(\(\) => e\.removeAttribute\('aria-hidden'\)\)\);/]] },
  { id: 'R10', file: DOM, kind: 'requestAnimationFrame', n: 1, what: 'hearLate(T17과 같은 줄)', guard: ['해 없음'], proof: [[null, /requestAnimationFrame\(\(\) => setTimeout\(\(\) => e\.removeAttribute\('aria-hidden'\)\)\);/]] },
  // 374차: 시작 화면 최근 문서 때 글을 다음 0시에 다시 씀 — 다시 그릴 때마다 앞 것을 지우고(그린 줄이 바뀌면 옛 줄을 쓰지 않음), 울릴 때 시작 화면이 숨었으면(문서를 연 뒤) 그만둠
  { id: 'T18', file: APP, kind: 'setTimeout', n: 1, what: '최근 문서 때 글 다음 0시(recentDayTurn)', guard: ['거둠', '살아 있음'], proof: [[null, /clearTimeout\(this\.recentDay\);\s*if \(!rows\.length\) return;\s*this\.recentDay = setTimeout\(\(\) => \{\s*if \(this\.startEl\.hidden\) return;/], [null, /this\.recentList\.replaceChildren\(\.\.\.rows\);\s*this\.recentCard\.hidden = !list\.length;\s*this\.recentDayTurn\(/]] },
  // STEP STL 변환 쪽: 내려받기·ZIP 저장 뒤 임시 주소 거두기 — 늦게 울려도 그 주소만 거두고 떨어진 링크를 지울 뿐(화면 글 없음)
  { id: 'T19', file: 'src/convert/tool.ts', kind: 'setTimeout', n: 1, what: 'STEP STL 변환 쪽 내려받기 임시 주소 거두기', guard: ['해 없음'], proof: [[null, /a\.click\(\);\s*a\.remove\(\);\s*setTimeout\(\(\) => URL\.revokeObjectURL\(a\.href\), 4000\);/]] },
  // 규격 부품 CAD 쪽: STEP·DXF 받기 뒤 임시 주소 거두기 — T19와 같은 꼴(늦게 울려도 그 주소만 거둔다, 화면 글 없음)
  { id: 'T20', file: 'src/parts/page.ts', kind: 'setTimeout', n: 1, what: '규격 부품 CAD 쪽 내려받기 임시 주소 거두기', guard: ['해 없음'], proof: [[null, /a\.click\(\);\s*a\.remove\(\);\s*setTimeout\(\(\) => URL\.revokeObjectURL\(a\.href\), 4000\);/]] },
];

/** 표 2 — 약속 뒤 길(여는 길·질량 속성·곡면·간섭 검사·조각 받기): 근거 원문 */
const AWAITS: [id: string, what: string, guard: Guard[], proof: [file: string, re: RegExp][]][] = [
  ['O1', '이름이 STEP이 아닌 파일의 앞부분 읽기 뒤(실패 알림 앞도)', ['고침'], [
    [APP, /async openFile\(file: File, remember = true, again\?: \(\) => unknown, notes\?: string\[\], onto: StepDoc \| null = null\): Promise<boolean> \{\s*\/\/ 255차[^\n]*\n\s*const turn = \+\+this\.openSeq;/],
    [APP, /head = new Uint8Array\(await file\.slice\(0, 64 \* 1024\)\.arrayBuffer\(\)\);\s*\} catch \(e\) \{\s*if \(turn !== this\.openSeq\) return false;/],
    [APP, /\}\s*\/\/ 255차[^\n]*\n\s*if \(turn !== this\.openSeq\) return false;\s*const kind = sniffContainer\(head\);/],
  ]],
  ['O2', '최근 문서의 저장한 파일 읽기 뒤', ['고침'], [
    [APP, /const turn = \+\+this\.openSeq;\s*const got = await this\.recent\.read\(r\.id\);/],
    // 530차: 한 파일 한도를 넘는 항목(공유 받기)은 고르기처럼 연다(remember = big — 그 사이 풀이 주석 줄과 big 한 줄)
    [APP, /if \(turn !== this\.openSeq\) return false;\s*\/\/ 225차[^\n]*\n\s*(?:\/\/[^\n]*\n\s*)*const big = r\.size > RECENT_MAX_SIZE;\s*const ok = await this\.openFile\(got\.file, big, \(\) => this\.openRecent\(r\)\);/],
  ]],
  ['O3', '공유 받기의 최근 목록 읽기 뒤', ['고침'], [[APP, /const turn = \+\+this\.openSeq;\s*const list = await this\.recent\.list\(Infinity\);\s*if \(turn !== this\.openSeq\) return false;/]]],
  ['O4·O5', '예제·주소 입구도 차례를 잡고, 받기는 load 안(차례 뒤)', ['견줌', '거둠'], [
    // 294차: 예제는 여는 동안 다시 누르면 앞 열기 그대로(그 차례를 sampleTurn에 둠 — doubletap294), 차례 잡기는 그대로
    [APP, /openSample\(\): Promise<boolean> \{\s*(?:\/\/[^\n]*\n\s*)+if \(this\.loading && this\.sampleTurn === this\.openSeq\) return Promise\.resolve\(false\);\s*\/\/ 255차[^\n]*\n\s*this\.sampleTurn = \+\+this\.openSeq;/],
    // 파일 주소로 열기(openurl): 받지 않는 주소는 기다림 없이 그 자리에서 알리고 돌아감(차례를 잡기 전 — 기다림이 없어 늦게 도는 길 없음)
    [APP, /async openUrl\(url: string\): Promise<boolean> \{\s*const target = resolveOpenUrl\(url, document\.baseURI\);\s*if \(!target\.ok\) \{[^}]*\}\s*\+\+this\.openSeq;/],
    // 302차: 받기 거절(신호가 끊긴 것 말고)은 알기 쉬운 글로 다시 던짐(net — openlink302), 받기는 그대로 load 안(다른 사이트는 openUrlInit 받기 설정)
    [APP, /const res = await fetch\(target\.url, \{ signal, \.\.\.openUrlInit\(target\) \}\)\.catch\(net\);/],
    [APP, /if \(seq !== this\.loadSeq\) return false;\s*reading = false;/],
  ]],
  ['O6~O10', 'load의 해석·그릴 틈·뷰어·catch·finally', ['견줌', '거둠'], [
    [APP, /this\.abort\?\.abort\(\);\s*this\.client\.cancel\(\);\s*const ac = new AbortController\(\);/],
    [APP, /if \(seq !== this\.loadSeq\) return false;\s*if \(!sceneHasGeometry\(res\.scene\)\)/],
    [APP, /await this\.ensureViewer\(\);\s*if \(seq !== this\.loadSeq\) return false;/],
    [APP, /\}\s*if \(this\.viewer\) return;\s*\/\/ 개체 측정/],
    [APP, /\} catch \(e\) \{\s*if \(seq !== this\.loadSeq\) return false;/],
    [APP, /\} finally \{\s*if \(seq === this\.loadSeq\) \{/],
  ]],
  ['O11·O16·O17', '최근 목록 다시 그리기·초점 돌려주기', ['살아 있음'], [
    [APP, /const seq = \+\+this\.recentSeq;\s*const list = await this\.recent\.list\(\);\s*if \(seq !== this\.recentSeq\) return;/],
    [RECENT, /if \(!held \|\| \(a !== btn && a !== document\.body\)\) return;/],
  ]],
  ['O12·O13', '최근 문서 손질 되살리기·끌어 놓은 손질 파일', ['살아 있음'], [
    [APP, /if \(got && this\.doc === d\) this\.redrawExplode\(\);/],
    [APP, /if \(!d \|\| this\.doc !== d \|\| !tool\) return;/],
  ]],
  ['O14', '손질 파일 글 읽기 뒤', ['고침'], [[EXPT, /text = await file\.text\(\);[\s\S]{0,160}\}\s*\/\/ 255차[^\n]*\n\s*if \(this\.host\.opened\(\) !== d\) return false;\s*return this\.importText\(d, text\);/]]],
  ['O15', '열기 상자·끌어 오기의 뷰어 미리 만들기', ['살아 있음'], [[APP, /if \(!this\.viewer && !this\.doc && !this\.loading\) await this\.ensureViewer\(\);/]]],
  ['P1', '질량 속성 소식', ['살아 있음', '거둠'], [
    // 267차: 워커가 멈춰 그만둔 것(broken)도 함께 넘긴다
    [APP, /applyDocProps\(doc, u, broken\);\s*if \(this\.doc !== doc\) return;/],
    [CLIENT, /if \(!to \|\| to\.id !== m\.id\) return;/],
  ]],
  ['P2', '곡면 정의 받기', ['살아 있음', '거둠'], [
    [APP, /if \(this\.doc === d\) this\.viewer\?\.clearMeasureRefine\(\);/],
    [CLIENT, /const r = this\.surfTo\.get\(m\.id\);/],
  ]],
  ['I1·K2', '간섭 검사 결과(254차 fail — 근거만)', ['거둠', '살아 있음'], [
    [APP, /if \(m\.id !== id \|\| this\.doc !== d\) return;/],
    [APP, /if \(this\.checkWorker !== w\) return;/],
    [APP, /this\.checkWorker\?\.terminate\(\);\s*this\.checkWorker = null;\s*\/\/ 부품을 끄는 중이면/],
  ]],
  ['K1·C9', '해석 워커(254차 broken — 근거만)', ['거둠', '살아 있음'], [[CLIENT, /if \(this\.worker !== w\) return;/]]],
  ['C3', '보기 링크 조각 둘', ['살아 있음'], [
    [APP, /if \(this\.doc !== d\) return;\s*if \(ok && link\.exm\)/],
    [APP, /if \(!sel \|\| this\.doc !== d\) return;/],
  ]],
  ['C7', '사전 조각(언어 바꾸기) — 고르는 동안 언어 단추를 막음', ['막음'], [[LANGMENU, /close\(true\); trigger\.disabled = true;\s*try \{ await choose\(option\.code\); \} finally \{ trigger\.disabled = false;/]]],
  ['C8', '묶어 그리기 조각 기다림', ['해 없음'], [[UPLOAD, /if \(result !== 'disposed'\) onProgress\(1, 1\);/]]],
];

describe('255차: 끝난 뒤 늦게 도는 콜백 감사 표', () => {
  it('시계·그림 틀·워커 자리 셈이 파일마다 표와 같다(표 밖 새 자리면 실패) — setTimeout 셈은 hover239 TIMERS(timing243 CLOCKS가 견주는 표)와 같다', () => {
    const got: Record<string, number[]> = {};
    for (const [f, t] of SRC) {
      const n = KINDS.map(([, re]) => [...t.matchAll(re)].length);
      if (n.some(Boolean)) got[f] = n;
    }
    expect(got).toEqual(CLOCKS);
    const total = KINDS.map((_, i) => Object.values(CLOCKS).reduce((s, n) => s + n[i]!, 0));
    // 288차: dom.ts hearLate setTimeout·rAF 하나씩 — 15·11 → 16·12. 297차: dom.ts 알림이 빠질 때 시계 지우기 clearTimeout 7 → 8
    // 374차: app.ts 최근 문서 때 글 0시 시계(T18)와 그 지움 — 16·8 → 17·9. STEP STL 변환 쪽 내려받기 주소 거두기(T19) 17 → 18, 규격 부품 CAD 쪽(T20) 18 → 19
    // 491차: gpucontext.ts 문맥 10초 안내 시계(T21)와 그 지움 — 19·9 → 20·10
    // 562차: 투영도 진행 알림 시계(T23)와 그 지움 · 투영도 워커와 그 끝냄 — 21·13·3·10 → 22·14·4·11
    // 582차: 떼는 셈 워커와 그 끝냄 — 5·12 → 6·13
    // 566차: 견주기 워커와 그 끝냄 — 4·11 → 5·12. 567차: 그 워커를 일찍 끝냄 12 → 13. 570차: 그 끝냄을 빼고(13 → 12) 차이 보고서의 쉼(T24) 22 → 23
    // 589차: 고른 부품을 STEP으로 저장하는 워커와 그 끝냄 셋 — 8·17 → 9·20
    // 590차: 부품 도면 한 벌의 두 워커와 그 끝냄 — 9·20 → 11·21
    // 591차: 끼움 표의 워커와 그 끝냄 셋 — 11·21 → 12·24
    // 592차: 가공 견적의 워커와 그 끝냄 — 12·24 → 13·25
    // 595차: 앞 판을 읽는 워커와 그 끝냄 둘 — 13·26 → 14·28
    // 596차: 두께와 구배의 워커와 그 끝냄 — 14·28 → 15·29
    // 597차: 움직여 보기의 두 워커(걸리는 데 · 끼움의 축)와 그 끝냄 — 15·29 → 17·36
    // 603차: 앞 판의 관을 찾는 워커와 그 끝냄 넷 — 18·36 → 19·40. 604차: 앞 판의 이음 하나와 끝냄 하나, 깎기 표 하나 — 21·41
    // 607차: 접는 차례의 두 워커(끝냄은 원판에 앉히기와 나눠 쓰는 askwork.ts의 하나) — 25·43 → 27·43
    // 608차: 드릴 프로그램의 구멍 찾기(끝냄은 askwork.ts) — 27·43 → 28·43
    // 609차: 조일 공구의 워커(끝냄은 askwork.ts) — 28·43 → 29·43
    // 610차: 들어 올릴 때의 구멍 찾기 — 29·43 → 30·43
    // 611차: 용접 토치의 워커(끝냄은 askwork.ts) — 30·43 → 31·43
    // 612차: 고이는 데의 워커(끝냄은 askwork.ts) — 31·43 → 32·43
    // 614차: 상자에 담기의 워커(끝냄은 askwork.ts) — 32·43 → 33·43. 615차: 칠할 넓이의 워커 — 34·43. 616차: 빼는 차례의 워커 — 35·44. 617차: 전에 만든 부품 찾기의 워커 — 36·45. 618차: 볼트의 앞뒤를 재는 워커 — 37·45. 619차: 손이 끼일 데의 워커(끝냄은 askwork.ts) — 38·45. 620차: 이어 움직이기를 열 때 걸리는 데를 찾던 워커를 끝냄 — 38·46
    // 621차: 이어 움직이는 동안 걸리는 데의 워커와 그 끝냄 — 38·46 → 39·47
    // 625차: 정보를 지운 STEP의 워커와 그 끝냄 셋 — 39·47 → 40·50
    // 622차: 틈을 찾는 사이의 쉼(워커) — setTimeout 23 → 24
    // 626차: 호스와 케이블의 워커와 그 끝냄 둘 — 40·50 → 41·52
    // 627차: 움직일 때의 호스 워커와 그 끝냄 — 41·52 → 42·53
    expect(total).toEqual([24, 14, 12, 2, 42, 53]);
    const h239 = read('tests/app/hover239.test.ts');
    const at = h239.indexOf('const TIMERS');
    const timers = Object.fromEntries([...h239.slice(at, h239.indexOf('};', at)).matchAll(/'([^']+)': \[(\d+),/g)].map((m) => [m[1]!, Number(m[2])]));
    expect(timers).toEqual(Object.fromEntries(Object.entries(CLOCKS).filter(([, n]) => n[0]).map(([f, n]) => [f, n[0]])));
  });

  it('자리마다(표 1 — setTimeout 22·rAF 12, 288·374·491·560·562차·STEP STL 변환 쪽·규격 부품 CAD 쪽) 지키는 꼴의 근거 원문이 있고, 자리 줄이 셈과 같다', () => {
    for (const kind of ['setTimeout', 'requestAnimationFrame'] as const) {
      const i = KINDS.findIndex(([k]) => k === kind);
      const want: Record<string, number> = {};
      for (const s of SITES.filter((x) => x.kind === kind)) want[s.file] = (want[s.file] ?? 0) + s.n;
      expect([kind, want]).toEqual([kind, Object.fromEntries(Object.entries(CLOCKS).filter(([, n]) => n[i]).map(([f, n]) => [f, n[i]]))]);
    }
    // 근거 원문이 없는 줄(파일 글 전체를 견줌 글로 내지 않게 모아서 본다)
    expect(SITES.flatMap((s) => s.proof.filter(([file, re]) => !re.test(textOf(file ?? s.file))).map(([file, re]) => `${s.id} ${file ?? s.file} ${re}`))).toEqual([]);
    // 건드리던 자리(고침)는 T15 하나 — 나머지는 거둠·살아 있음·해 없음·견줌·앱 한 번·셈 밖
    expect(SITES.filter((s) => s.guard.includes('고침')).map((s) => s.id)).toEqual(['T15']);
  });

  it('약속 뒤 길마다(표 2) 지키는 꼴의 근거 원문 — 여는 앞 기다림 셋(O1~O3)·손질 파일 읽기(O14)는 255차 고침', () => {
    expect(AWAITS.flatMap(([id, what, , proof]) => proof.filter(([file, re]) => !re.test(textOf(file))).map(([file, re]) => `${id} ${what} ${file} ${re}`))).toEqual([]);
    expect(AWAITS.filter(([, , g]) => g.includes('고침')).map(([id]) => id)).toEqual(['O1', 'O2', 'O3', 'O14']);
    // 555차: 함께 고른 파일(openFiles)이 여섯째 입구 — 묶은 뒤 loadSeq와 함께 견준다(race338 A17). 556차: 함께 공유한 파일(openShared)이 일곱째(race338 A19)
    // 여는 입구가 모두 차례를 먼저 잡는다(openFile·openRecent·openRecentId·openShared는 기다린 뒤 견줌)
    const app = textOf(APP);
    // 294차: 예제 입구는 잡은 차례를 sampleTurn에 둔다(`this.sampleTurn = ++this.openSeq;` — 그대로 다섯째 입구, 주소 입구만 맨 줄)
    expect([[...app.matchAll(/const turn = \+\+this\.openSeq;/g)].length, [...app.matchAll(/\n\s*\+\+this\.openSeq;/g)].length, [...app.matchAll(/this\.sampleTurn = \+\+this\.openSeq;/g)].length, [...app.matchAll(/if \(turn !== this\.openSeq\) return false;/g)].length]).toEqual([5, 1, 1, 5]);
  });
});

// ───────────────────────── 실제 앱 ─────────────────────────

const SAMPLE = new TextEncoder().encode(sampleStepText());
/** 끝나야 하는 상한(ms) */
const LIMIT_MS = 5_000;

/** 해석 워커 대신(화면 쪽 — listeners252 꼴: 같은 해석 함수) */
class FakeWorker {
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  postMessage(m: { id: number; type: string; name?: string; bytes?: ArrayBuffer; options?: ParseOptions }): void {
    setTimeout(() => {
      if (m.type === 'parse')
        void parseStepFile(m.name!, m.bytes!, () => {}, m.options).then(
          (result) => {
            packSceneNormals(result.scene);
            this.onmessage?.({ data: { id: m.id, type: 'done', result } });
          },
          (e: unknown) => this.onmessage?.({ data: { id: m.id, type: 'error', message: String(e) } }),
        );
      else if (m.type === 'surfaces') this.onmessage?.({ data: { id: m.id, type: 'surfaces', data: null } });
    }, 0);
  }
  terminate(): void {}
}

/** 앱이 쓰는 꼴만 가진 파일(jsdom File에는 arrayBuffer가 없다 — 253차와 같음). head를 주면 앞부분 읽기는 그 약속 */
function fileOf(name: string, bytes: Uint8Array, head?: Promise<ArrayBuffer>): File {
  return {
    name,
    size: bytes.length,
    type: '',
    lastModified: 0,
    arrayBuffer: async () => bytes.slice().buffer,
    slice: (s?: number, e?: number) => ({ arrayBuffer: () => head ?? Promise.resolve(bytes.slice(s, e).buffer) }),
  } as unknown as File;
}
const entry = (id: string): RecentEntry => ({ id, name: `${id}.stp`, size: SAMPLE.length, time: Date.now() });
/** 붙잡아 둔 약속과 놓는 함수 */
function held<T>(): { p: Promise<T>; give: (v: T) => void; fail: (e: unknown) => void } {
  let give!: (v: T) => void;
  let fail!: (e: unknown) => void;
  const p = new Promise<T>((r, j) => ((give = r), (fail = j)));
  return { p, give, fail };
}

/** 앱 안쪽(시험에서만 읽고 바꾼다 — 인스턴스에 덮은 것은 끝에 지워 원형으로) */
interface Inner {
  client: { busy: boolean };
  busyEl: HTMLElement;
  recent: { read: (id: string) => Promise<RecentRead>; list: () => Promise<RecentEntry[]> };
  openRecent(r: RecentEntry): Promise<boolean>;
  openRecentId(id: string): Promise<boolean>;
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;

describe('255차 실제 앱: 끝난 열기·분해·나무 누름의 늦은 콜백은 새 문서를 건드리지 않는다', () => {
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
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(252~254차와 같은 목록 — 맨 위 곁효과는 뷰어 조각의 warmMerging 하나)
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
    // jsdom에 없는 ResizeObserver·matchMedia는 하는 일 없는 꼴로(253·254차와 같음 — 넓은 화면: 패널이 열린다)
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
  const toasts = (): HTMLElement => root.querySelector<HTMLElement>('.toasts')!;
  /** 알림 칸 글(알림마다 통째) */
  const toastTexts = (): string[] => [...toasts().children].map((t) => t.textContent ?? '');
  /** 예제를 열고 다 열 때까지(상한) — 연 문서 */
  async function sample(): Promise<NonNullable<StepApp['doc']>> {
    const ok = await app.openSample();
    expect(ok).toBe(true);
    await settle();
    return app.doc!;
  }
  /** 문서 d가 그대로: 같은 문서·제목·덮개 닫힘·해석 빔·옛 파일 이름 알림 없음 */
  function expectStill(d: NonNullable<StepApp['doc']>, name: string, late: string): void {
    expect([app.doc === d, app.doc?.name, document.title.includes(name), document.title.includes(late), app.loading, inner.busyEl.hidden, inner.client.busy]).toEqual([
      true,
      name,
      true,
      false,
      null,
      true,
      false,
    ]);
    expect(toastTexts().filter((t) => t.includes(late))).toEqual([]);
  }

  it('O1 이름이 STEP이 아닌 파일의 앞부분을 읽는 동안 예제를 열면, 늦게 읽힌 그 파일(또는 그 읽기 실패 알림)이 예제를 덮지 않는다', async () => {
    for (const how of ['읽힘', '못 읽음'] as const) {
      toasts().replaceChildren();
      const head = held<ArrayBuffer>();
      const late = `late-head-${how === '읽힘' ? 'ok' : 'fail'}.dat`;
      const a = app.openFile(fileOf(late, SAMPLE, head.p));
      const s = await sample();
      if (how === '읽힘') head.give(SAMPLE.slice(0, 64 * 1024).buffer);
      else head.fail(new DOMException('The requested file could not be read', 'NotReadableError'));
      expect([how, await a]).toEqual([how, false]);
      await settle();
      expectStill(s, SAMPLE_NAME, late);
    }
  }, 20_000);

  it('O2 최근 문서의 저장한 파일을 읽는 동안 예제(또는 다른 최근 문서)를 열면, 늦게 읽힌 앞 문서가 새 문서를 덮지 않는다', async () => {
    const reads = new Map<string, ReturnType<typeof held<RecentRead>>>();
    inner.recent.read = (id: string) => {
      const h = held<RecentRead>();
      reads.set(id, h);
      return h.p;
    };
    try {
      toasts().replaceChildren();
      // ① 최근 문서 A를 누른 뒤 예제
      const a = inner.openRecent(entry('late-a'));
      const s = await sample();
      reads.get('late-a')!.give({ kind: 'ok', file: fileOf('late-a.stp', SAMPLE) });
      expect(await a).toBe(false);
      await settle();
      expectStill(s, SAMPLE_NAME, 'late-a');
      // ② 최근 문서 B·C를 차례로 누르고 C가 먼저 읽히면 C가 열리고, 늦게 읽힌 B는 버린다
      const b = inner.openRecent(entry('late-b'));
      const c = inner.openRecent(entry('late-c'));
      reads.get('late-c')!.give({ kind: 'ok', file: fileOf('late-c.stp', SAMPLE) });
      expect(await c).toBe(true);
      const cd = app.doc!;
      reads.get('late-b')!.give({ kind: 'ok', file: fileOf('late-b.stp', SAMPLE) });
      expect(await b).toBe(false);
      await settle();
      expectStill(cd, 'late-c.stp', 'late-b');
    } finally {
      Reflect.deleteProperty(inner.recent, 'read');
    }
  }, 20_000);

  it('O3 공유 받기(?recent=)가 최근 목록을 읽는 동안 시작 화면 「예제 열기」로 예제를 열면, 늦게 찾은 공유 파일이 예제를 덮지 않는다', async () => {
    const list = held<RecentEntry[]>();
    inner.recent.list = () => list.p;
    inner.recent.read = async () => ({ kind: 'ok', file: fileOf('late-share.stp', SAMPLE) });
    try {
      toasts().replaceChildren();
      const a = inner.openRecentId('late-share');
      const s = await sample();
      list.give([entry('late-share')]);
      expect(await a).toBe(false);
      await settle();
      expectStill(s, SAMPLE_NAME, 'late-share');
    } finally {
      Reflect.deleteProperty(inner.recent, 'list');
      Reflect.deleteProperty(inner.recent, 'read');
    }
  }, 20_000);

  it('O14 분해 손질 파일 글을 읽는 동안 분해를 끄거나 다른 문서를 열면, 읽은 뒤 옛 문서에 걸지 않고 새 화면에 손질 알림이 없다', async () => {
    if (!app.doc) await sample();
    for (const end of ['분해 끄기', '다른 문서 열기'] as const) {
      const a = app.doc!;
      app.toggleExplode(true);
      await vi.waitFor(
        () => {
          if (!app.tweakTool) throw new Error('분해 조각을 아직 받지 않음');
        },
        { timeout: LIMIT_MS, interval: 10 },
      );
      await settle();
      toasts().replaceChildren();
      const text = held<string>();
      const got = app.tweakTool!.importFile({ size: 8, text: () => text.p } as unknown as Blob);
      if (end === '분해 끄기') app.toggleExplode(false);
      else expect((await sample()) !== a).toBe(true);
      text.give('not json');
      expect([end, await got]).toEqual([end, false]);
      await settle();
      expect([end, toastTexts().filter((t) => t.includes('손질'))]).toEqual([end, []]);
      if (app.doc?.explode) app.toggleExplode(false);
    }
  }, 30_000);

  it('T15 나무 줄을 손가락으로 길게 누르는 동안 다른 문서가 열리면(나무를 다시 그림), 0.5초 뒤 옛 줄의 열쇠로 새 문서 마디를 고르거나 작업 메뉴를 열지 않는다', async () => {
    if (!app.doc) await sample();
    const a = app.doc!;
    const row = root.querySelector<HTMLElement>('.tree-row[data-key]');
    expect(row).not.toBeNull();
    // 다음 문서 열기를 뷰어 준비(load — ensureViewer) 앞에서 붙잡는다: 놓으면 시계 없이(마이크로태스크) 문서를 바꾼다
    const gate = held<void>();
    let entered = false;
    const own = app as unknown as G;
    own.ensureViewer = () => ((entered = true), gate.p);
    let ok: boolean | undefined;
    void app.openSample().then((v) => (ok = v));
    try {
      await vi.waitFor(
        () => {
          if (!entered) throw new Error('뷰어 준비에 아직 닿지 않음');
        },
        { timeout: LIMIT_MS, interval: 10 },
      );
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      try {
        row!.dispatchEvent(touchPointerEvent('pointerdown', 31, 40, 200));
        gate.give();
        // 마이크로태스크만 비운다(ci-guard 13번 예외 — 이벤트 고리를 넘기지 않음)
        for (let i = 0; i < 20 && app.doc === a; i++) await Promise.resolve();
        const b = app.doc!;
        expect([b !== a, row!.isConnected]).toEqual([true, false]);
        vi.advanceTimersByTime(HOLD_MENU_MS);
        expect([menuOpen(), b.selKey ?? null, b.body ?? null]).toEqual([false, null, null]);
      } finally {
        vi.useRealTimers();
        document.dispatchEvent(touchPointerEvent('pointerup', 31, 40, 200));
        closeMenu();
      }
    } finally {
      Reflect.deleteProperty(own, 'ensureViewer');
    }
    await vi.waitFor(
      () => {
        if (ok === undefined) throw new Error('열기가 아직 끝나지 않음');
      },
      { timeout: LIMIT_MS, interval: 10 },
    );
    expect(ok).toBe(true);
    await settle();
  }, 20_000);

  it('처음부터 잡히지 않은 약속 거부·예외가 없다', () => {
    expect(uncaught).toEqual([]);
  });
});
