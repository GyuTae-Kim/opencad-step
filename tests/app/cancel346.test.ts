// @vitest-environment jsdom
/**
 * 346차(긴 작업 취소 감사 — NC 335차와 같은 주제, 리드가 적어 둔 기준): 사용자를 기다리게 하는 긴 작업을 사용자가 멈출 수 있는지(카드 「취소」·Esc·안드로이드 뒤로 단추·
 * 다른 파일 열기·「멈추기」), 멈추면 일이 실제로 멈추는지(워커 terminate·AbortSignal — 결과만 버리고 일은 계속 도는 꼴이 아닌지), 멈춘 뒤 상태가 깨끗한지
 * (카드·진행 표시가 내려가고 앞 문서·보기 그대로이거나 시작 화면, 늦게 온 결과는 버림), 멈춤 알림이 한 번 이하이고 초점이 갈 곳으로 가는지.
 * - 1부 소스 글: 긴 작업 표 16(.runtime/r346/longtask-table.md와 같은 id)마다 판정의 근거 원문, 멈춤 줄 셈(terminate·AbortController·signal.aborted·.abort() — 파일마다 18줄)·
 *   Esc 줄 7, 346차 고침(여는 중 카드의 닫기 감시 — setLoading이 카드와 같은 수명으로 만들고 거둔다).
 * - 2부 실제 앱(StepApp — jsdom, main.ts 차례: 앱 → 번역층 → start, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로 — 붙잡은 이름만 쥔다, race338 꼴).
 *   크롬 120+ 닫기 감시 흉내(backbutton287 꼴 — 만든 차례로 쌓고 뒤로 단추는 맨 위 하나에 닫기 요청)와 주소 받기 가짜(조각을 쥔 받기 — 신호가 끊기면 AbortError, cancel271 꼴).
 *   일마다 시작 → 끝나기 전에 멈춤 → ① 워커 끝냄·받기 끊김 ② 카드·loading·해석 빔 ③ 앞 문서·보기 그대로/시작 화면 ④ 늦게 온 결과 버림 ⑤ 멈춤 알림 한 번 이하·초점.
 *   어긴 것 목록 전체를 메시지로 낸다.
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저(race338과 같은 목록). 13번: 기다림은 vi.waitFor(조건·상한)·마감 안 DOM 조용함뿐.
 *   18·19번: 가짜(Worker·CloseWatcher·fetch·getContext 등)는 파일 끝에 되돌리고 앱 시계는 setupFiles(tests/file-end-timers.ts)가 비운다. 12·17번: src를 소스 글로 읽는다.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import type { StepDoc } from '../../src/app/doc';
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
/** dir 아래 .ts 전부(저장소 기준 경로, 이름 차례) */
function tsFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir))
    .sort()
    .flatMap((f) => (statSync(join(ROOT, dir, f)).isDirectory() ? tsFiles(`${dir}/${f}`) : f.endsWith('.ts') ? [`${dir}/${f}`] : []));
}
/** 줄머리 주석을 뺀 코드(287차 backbutton287과 같은 꼴) */
const codeOf = (t: string): string => t.replace(/^\s*\/\*[\s\S]*?\*\//gm, '').replace(/^\s*\/\/.*$/gm, '');

const APP = 'src/app/app.ts';
const CLIENT = 'src/app/client.ts';
const ENTPICK = 'src/app/entpick.ts';
const EXACTD = 'src/app/exactdist.ts';
const I18N = 'src/app/i18n.ts';
const JOB = 'src/app/job.ts';
const MENU = 'src/app/menu.ts';
const WORKER = 'src/worker/parse.worker.ts';

// ───────────────────────── 1부: 소스 글 ─────────────────────────

/** 멈춤 줄(리드 grep과 같은 꼴 — 줄 단위, 주석 줄 포함) */
const STOP = /terminate\(|AbortController|signal\.aborted|\.abort\(\)/;
/**
 * 파일 → 멈춤 줄 수(346차 표 — 18줄·3파일). STEP STL 변환 쪽 tool.ts 둘(화면을 거둘 때 듣개를 한꺼번에 떼는 AbortController·abort() — 일 멈춤은 L17의
 * 해석 워커 멈춤이 client.ts L1 길을 그대로 쓴다)을 더해 20줄·4파일
 */
// 535차: 첫 문서를 여는 동안 3D 보기를 만들지 못하면 그 열기의 받기를 끊는 줄(ac.abort() — L1·L3과 같은 길, 해석은 client.cancel) 하나 더해 21줄
// 556차: openFiles의 멈춤 신호(부품 파일 더하기가 띄운 워커를 끝낸다 — L18) 하나 더해 23줄
// 557차: 구멍 찾기 워커를 끝내는 줄 둘(L19) 더해 25줄
// 562차: 투영도 워커를 끝내는 줄 하나(L20) 더해 26줄
// 566차: 앞 판과 견주기 — 워커를 끝내는 줄과 멈춤 신호 넷(L21) 더해 31줄
// 567차: 달라진 면을 모두 셈하면 워커를 놓는 줄과, 늦은 답 · 저장 앞에서 멈춤을 보는 줄 둘(L21) 더해 34줄. 570차: 바뀐 줄을 다 셈해도 워커를 남기고(종이의 그림을 물으려고 −1), 종이를 만들다 멈췄는지 보는 줄 둘(L22)을 더해 35줄
// 582차: 조립한 방향으로 떼는 셈의 워커를 끝내는 줄 하나(L23) 더해 36줄
// 587차: 조립 차례를 고치는 동안 두는 워커를 끝내는 줄 하나(L24) 더해 37줄
// 616차: 빼는 차례를 셈하려고 두는 워커를 끝내는 줄 하나 더해 — 묻는 동안의 멈추기는 askwork.ts, 묶음을 닫거나 다른 문서를 열면 pullview.ts drop()
// 617차: 전에 만든 부품 찾기 — 멈추기 · 닫기 · 다른 문서 열기는 워커를 끝낸다(madeview.ts end), 다시 찾으면 앞 워커를 끝내고 새로
const STOPS: Record<string, number> = { [APP]: 13, [CLIENT]: 3, [ENTPICK]: 5, 'src/convert/tool.ts': 2, 'src/app/holesview.ts': 2, 'src/app/moldview.ts': 1, 'src/app/moveview.ts': 8, 'src/app/linkview.ts': 1, 'src/app/hoseview.ts': 2, 'src/app/hosemoveview.ts': 1, 'src/app/projectrun.ts': 1, 'src/app/compareview.ts': 9, 'src/app/unmakerun.ts': 1, 'src/app/steporder.ts': 1, 'src/app/flatview.ts': 3, 'src/app/askwork.ts': 1, 'src/app/stepsave.ts': 7, 'src/app/scrubview.ts': 8, 'src/app/setjob.ts': 1, 'src/app/findgroup.ts': 4, 'src/app/quoteview.ts': 1, 'src/app/revise.ts': 2, 'src/app/revisefield.ts': 1, 'src/app/bendwas.ts': 4, 'src/app/weldwas.ts': 1, 'src/app/millwas.ts': 1, 'src/app/pullview.ts': 1, 'src/app/madeview.ts': 2 };

/** 판정: 멈춤(일이 실제로 멈춤) · 결과만 버림(끊을 수단이 없거나 한도가 짧아 끝까지 가고 차례로 버림 — 둠) · 둠(멈추는 길 없음 — 짧음) */
type Verdict = '멈춤' | '결과만 버림' | '둠';
/** 긴 작업 16(longtask-table.md와 같은 id) — 일·멈추는 길·판정·근거 원문 */
const TASKS: [id: string, what: string, ways: string, verdict: Verdict, proof: [file: string, text: string][]][] = [
  ['L1', 'STEP 해석(해석 워커)', '단추·Esc·뒤로·다른 열기', '멈춤', [[CLIENT, 'this.worker?.terminate();\n    this.worker = null;\n    this.fail(new ParseCancelled());'], [APP, 'const seq = ++this.loadSeq;\n    this.abort?.abort();\n    this.client.cancel();']]],
  ['L2', 'ZIP·gzip 풀기(해석 워커 — 해석과 한 요청)', 'L1과 같음', '멈춤', [[WORKER, "import { parseStepFile } from '../app/job';"], [JOB, 'unpackStep']]],
  // 555차: 함께 고른 파일에서 조립 찾기 · 묶기 — 같은 해석 워커라 L1과 같은 길(ParseClient.cancel — 워커 끝냄)로 멈춘다. 556차 부품 파일 더하기는 따로 띄운 워커 — 같은 신호로 끝낸다
  ['L18', '함께 고른 파일 잇기(해석 워커 bundle)', 'L1과 같음', '멈춤', [[APP, 'const got = await client.bundle(own ? [...own, ...many] : many, show, !!to);'], [WORKER, 'await bundleStep(req.files,'], [APP, "if (to) ac.signal.addEventListener('abort', () => client.dispose());"]]],
  ['L3', '주소 받기', '단추·Esc·뒤로·다른 열기', '멈춤', [[APP, 'const res = await fetch(target.url, { signal, ...openUrlInit(target) }).catch(net);']]],
  ['L4', '로컬 파일 읽기', '단추·Esc·뒤로·다른 열기', '결과만 버림', [[APP, "const read = () => file.arrayBuffer();"], [APP, "const ok = await this.load(file.name, read, 'local', attempt, onto, again, !!onto && this.source?.hidden, !!onto && this.source?.all);"], [APP, 'if (seq !== this.loadSeq) return false;\n      reading = false;']]],
  ['L5', '예제 받기', '단추·Esc·뒤로·다른 열기', '결과만 버림', [[APP, "await import('./sample').catch((e: unknown) => {"]]],
  ['L6', '최근 문서 읽기', '다른 열기(차례)', '결과만 버림', [[APP, 'const got = await this.recent.read(r.id);']]],
  ['L7', '화면에 올리기(첫 문서 — 뷰어 조각)', '단추·Esc·뒤로·다른 열기', '결과만 버림', [[APP, "ac.signal.addEventListener('abort', () => left && !done && this.client.dispose());"]]],
  ['L8', '다시 읽기(곡면 품질)', '단추·Esc·뒤로·다른 열기', '멈춤', [[APP, 'return this.load(src.name, src.read, src.input, { success() {}, error() {} }, d, undefined, src.hidden, src.all);'], [APP, "this.keepDocQuality();\n    this.toast('열기를 취소했습니다.');"]]],
  ['L8b', '다시 읽기(조립 자리 모두 놓기 — 608차)', '단추·Esc·뒤로·다른 열기', '멈춤', [[APP, 'd, undefined, src.hidden, true);']]],
  ['L9', '질량 속성 적분(해석 워커)', '다른 열기·워커 멈춤', '멈춤', [[WORKER, 'while (props === entry) {'], [CLIENT, 'this.stopProps();\n    this.lastDone = 0;']]],
  ['L10', '간섭 검사(검사 워커)', '「멈추기」·새 문서', '멈춤', [[APP, 'clearInterference(): void {\n    this.checkWorker?.terminate();']]],
  ['L19', '구멍 찾기(검사 워커 — 557차)', '「멈추기」·다시 누르기·새 문서', '멈춤', [['src/app/holesview.ts', 'const st = busy && states.get(busy);\n  if (st) {\n    st.worker?.terminate();'], ['src/app/holesview.ts', 'if (busy && busy !== d) stop();']]],
  ['L20', '투영도 DXF(투영도 워커 — 562차)', '「멈추기」·다시 저장·새 문서', '멈춤', [['src/app/projectrun.ts', 'hush();\n      box?.close();\n      w?.terminate();'], ['src/app/projectrun.ts', 'stop = () => end(() => resolve(null));'], [APP, 'this.stopDrawing?.();\n    const job = x.runProjection(']]],
  ['L21', '앞 판과 견주기(견주기 워커 — 566차)', '「취소」·「견주기 끄기」·다시 견주기·새 문서', '멈춤', [['src/app/compareview.ts', 'const v = host.viewer;\n    this.abort.abort();'], ['src/app/compareview.ts', "this.abort.signal.addEventListener('abort', () => end(() => resolve(null)));"], ['src/app/compareview.ts', 'this.saving = false;\n    if (this.abort.signal.aborted) return;'], [APP, 'this.doc?.compare?.stop();']]],
  ['L23', '조립한 방향으로 떼는 셈(검사 워커 — 582차)', '다른 방식·막대 닫기·새 문서', '멈춤', [['src/app/unmakerun.ts', 'off = true;\n    w?.terminate();'], ['src/app/explodebar.ts', "if (this.busy && (mode !== 'way' || !open || d?.scene !== this.busy)) this.halt();"]]],
  ['L24', '조립 차례를 고치는 셈(검사 워커 — 587차)', '목록 닫기·새 문서(고치는 동안은 떼는 셈을 다시 하지 않게 둔다)', '멈춤', [['src/app/steporder.ts', 'stop(): void {\n    this.worker?.terminate();'], [APP, 'this.doc?.order?.stop();'], ['src/app/stepview.ts', 'order.release();']]],
  ['L25', '판금 찾기(검사 워커 — 588차)', '대화 상자 닫기(Esc·바깥·닫기)', '멈춤', [['src/app/flatview.ts', 'onClose: () => worker?.terminate()']]],
  ['L26', '고른 부품의 STEP 저장(견주기 워커 — 589차)', '대화 상자 닫기(Esc·바깥·닫기)', '멈춤', [['src/app/stepsave.ts', 'abort.abort();\n      worker?.terminate();']]],
  ['L63', '호스와 케이블의 셈(호스 워커 — 626차)', '묶음 닫기 · 새 문서(줄을 고치면 앞의 답이 온 뒤 마지막 것만 묻는다)', '멈춤', [['src/app/hoseview.ts', 'drop(): void {\n    this.worker?.terminate();'], ['src/app/hosetool.ts', 'last.drop();\n    last = null;']]],
  ['L64', '움직일 때의 호스 셈(호스 워커를 하나 더 — 627차)', '묶음 닫기 · 새 문서 · 줄이나 움직임을 고침(앞의 셈은 끝내고 새로 띄운다)', '멈춤', [['src/app/hosemoveview.ts', 'drop(): void {\n    this.worker?.terminate();'], ['src/app/hoseview.ts', 'this.ride.drop();']]],
  ['L62', '정보를 지운 STEP 만들기와 밖에서 보이지 않는 부품 찾기(견주기 워커 — 625 · 626차)', '대화 상자 닫기(Esc·바깥·닫기) · 담을 것이나 이름을 바꿈', '멈춤', [['src/app/scrubview.ts', 'abort.abort();\n    worker?.terminate();'], ['src/app/scrubview.ts', 'const show = (): void => {\n    stop();']]],
  ['L28', '끼움 · 체결 부품 찾기(검사 워커 — 591 · 593차)', '「멈추기」·다시 누르기·다른 표·새 문서', '멈춤', [['src/app/findgroup.ts', 'stop: (): void => {\n      st.worker?.terminate();'], ['src/app/findgroup.ts', 'if (busy && busy.d !== d) {\n      const old = busy;\n      busy = null;\n      old.stop();']]],
  ['L29', '가공 견적의 소재 찾기(검사 워커 — 592차)', '대화 상자 닫기(Esc·바깥·닫기)', '멈춤', [['src/app/quoteview.ts', 'onClose: () => (stop?.(), field.stop())'], ['src/app/quoteview.ts', '    off = true;\n    w?.terminate();']]],
  ['L31', '두께와 구배 재기(두께 워커 — 596차)', '「멈추기」 · 한계나 방향을 바꿈 · 「결과 지우기」 · 새 문서', '멈춤', [['src/app/moldview.ts', 'stop(): void {\n    this.worker?.terminate();\n    this.worker = null;'], ['src/app/moldtool.ts', 'last.stop();\n    last = null;']]],
  ['L39', '이어 움직이는 동안 걸리는 데 찾기(움직임 워커 — 621차)', '「멈추기」(거기까지 본 것은 남음) · 이음이나 축, 범위를 바꿈 · 「이음 없이 보기」 · 「제자리로 하고 닫기」 · 새 문서', '멈춤', [['src/app/linkview.ts', '    this.worker?.terminate();\n    this.worker = null;\n    this.asking = 0;'], ['src/app/moveview.ts', 'this.links?.halt();']]],
  ['L32', '움직여 보기의 걸리는 데 찾기와 끼움의 축 찾기(움직임 워커 · 검사 워커 — 597차)', '「멈추기」 · 축이나 범위를 바꿈 · 「이어 움직이기」를 엶(620차) · 「제자리로 하고 닫기」 · 새 문서', '멈춤', [['src/app/moveview.ts', '    this.worker?.terminate();\n    this.finder?.terminate();\n    this.worker = this.finder = null;'], ['src/app/movetool.ts', 'last.stop();\n  last = null;']]],
  ['L33', '앞 판에서 굽힌 관 찾기(검사 워커 — 603차)', '「결과 지우기」·다시 찾기·칸을 다시 열기', '멈춤', [['src/app/bendwas.ts', 'field.stop();\n      worker?.terminate();'], ['src/app/bendview.ts', 'gone: (d, host) => {\n    quit?.();']]],
  ['L34', '앞 판에서 용접할 이음 찾기(검사 워커 — 604차)', '「결과 지우기」·다시 찾기·칸을 다시 열기', '멈춤', [['src/app/weldwas.ts', 'field.stop();\n      halt();'], ['src/app/weldview.ts', 'gone: (d, host) => {\n    quit?.();']]],
  ['L35', '앞 판의 깎는 방향 재기(깎기 표 워커 — 605차)', '「결과 지우기」·다시 재기·칸을 다시 열기', '멈춤', [['src/app/millwas.ts', 'field.stop();\n      halt();'], ['src/app/millview.ts', 'gone: (d, host) => {\n    quit?.();']]],
  ['L36', '판금 찾기와 원판에 앉히기(검사 워커 · 앉히기 워커 — 606차)', '「멈추고 이 결과 쓰기」(그때까지 찾은 배치를 씀) · 창을 닫기', '멈춤', [['src/app/nestview.ts', "onClose: () => stop?.() });"], ['src/app/nestview.ts', "cease.addEventListener('click', () => halt?.());"]]],
  ['L37', '접는 차례 찾기(검사 워커 · 접는 차례 워커 — 607차)', '창을 닫거나 값 · 부품을 바꾸면 앞의 셈을 끝냄', '멈춤', [['src/app/foldview.ts', "onClose: () => stop?.() });"], ['src/app/foldview.ts', 'halt?.();'], ['src/app/askwork.ts', 'w?.terminate();']]],
  ['L38', '드릴 프로그램의 구멍 찾기(검사 워커 — 608차)', '대화 상자 닫기(Esc·바깥·닫기)', '멈춤', [['src/app/drillview.ts', "onClose: () => stop?.() });"], ['src/app/askwork.ts', 'w?.terminate();']]],
  ['L30', '앞 판을 읽어 견주기(견주기 워커 — 595차)', '「멈추기」 단추, 대화 상자 닫기(Esc·바깥·닫기)', '멈춤', [['src/app/revise.ts', 'off = true;\n      worker?.terminate();'], ['src/app/revisefield.ts', 'stop: () => { cancel?.(); cancel = null; }']]],
  ['L27', '부품 도면 한 벌(투영도 워커 · 검사 워커 — 590차)', '「멈추고 그때까지 저장」 단추, 대화 상자 닫기(Esc·바깥·닫기)', '멈춤', [['src/app/drawset.ts', 'onClose: () => (job?.cancel(), was.stop())'], ['src/app/setjob.ts', 'this.worker?.terminate();']]],
  ['L22', '차이 보고서 PDF(570차)', '「보고서 만들기 취소」·「견주기 끄기」·새 문서', '멈춤', [['src/app/compareview.ts', 'const gone = (): boolean => this.making !== job || this.abort.signal.aborted;'], ['src/app/compareview.ts', 'const quit = (): void => {\n      this.making = null;\n      this.drawn(null);'], ['src/app/comparepaper.ts', 'if (s.gone()) return null;']]],
  ['L11', '정확 거리(코어 나눠 돌리기)', 'Esc·다른 짝·새 문서', '멈춤', [[ENTPICK, 'cancel(): void {\n    this.ac?.abort();'], [APP, 'this.entClosest?.cancel();\n    this.drawMarks();']]],
  ['L12', '오목 자리 받기(일 150 ms 한도)', '다른 짝(그 길은 멈춤)·지우기·새 문서', '결과만 버림', [[EXACTD, 'j?.run?.cancel();'], [EXACTD, 'if (job !== mine) return;']]],
  // 359차: 그림 저장·STL/OBJ는 기다림(뷰어 그림·조각 받기) 바로 뒤 같은 문서 확인 — 다른 열기·다시 읽기로 문서가 바뀌면 결과만 버림(stale359)
  ['L13', '그림 저장(1~4배)', '다른 열기·다시 읽기(문서가 바뀌면 — 359차)', '결과만 버림', [[APP, "const b = await v.toBlob({ type: 'image/png', scale: o.scale, transparent: o.transparent, overlays: o.overlays });\n      if (this.doc !== d) return;"]]],
  ['L14', 'STL·OBJ·GLB 내보내기(조각 받기 뒤 메인 동기)', '다른 열기·다시 읽기(조각 받는 사이 — 359차)', '결과만 버림', [[APP, 'x.meshesToStl(meshes, head, shift)'], [APP, '떠난 문서의 메시는 건네지 않는다(savePng 꼴)\n    if (this.doc !== d) return;']]],
  ['L15', '인쇄 준비', '브라우저 인쇄 창 취소', '멈춤', [[APP, "window.addEventListener('afterprint', unprint);"]]],
  ['L16', '언어 사전 받기', '없음(나중 고름이 이김)', '둠', [[I18N, 'if (next !== want) return;']]],
  // STEP STL 변환 쪽: 파일마다 해석 워커 mesh 요청 — 목록을 비우거나 설정을 바꿔 다시 변환하면 돌던 해석을 L1과 같은 길(ParseClient.cancel — 워커 끝냄)로 멈춘다
  ['L17', 'STEP STL 변환(해석 워커 mesh — 파일마다)', '「목록 비우기」·「이 설정으로 다시 변환」', '멈춤', [['src/convert/tool.ts', 'queue.clear();\n    spec.abort?.();'], ['src/convert/make.ts', 'cancel(): void {\n    this.client.cancel();']]],
];

describe('346차 1부: 긴 작업 표(소스 글)', () => {
  it('멈춤 줄(terminate·AbortController·signal.aborted·.abort())이 파일마다 표와 같다, src/app Esc 줄 7(표 밖 새 자리면 그 일의 멈추는 길을 표에)', () => {
    const got: Record<string, number> = {};
    let esc = 0;
    for (const f of tsFiles('src')) {
      const lines = read(f).split('\n');
      const n = lines.filter((l) => STOP.test(l)).length;
      if (n) got[f] = n;
      if (f.startsWith('src/app/')) esc += lines.filter((l) => l.includes("'Escape'")).length;
    }
    expect([got, esc]).toEqual([STOPS, 7]);
  });

  it('긴 작업마다 판정의 근거 원문이 있다 — 멈춤·결과만 버림·둠', () => {
    const missing = TASKS.flatMap(([id, , , , proof]) => proof.filter(([f, text]) => !read(f).includes(text)).map(([f, text]) => `${id} ${f} ${JSON.stringify(text)}`));
    expect(missing, `근거 원문이 없는 일 ${missing.length}:\n${missing.join('\n')}`).toEqual([]);
    const by = (v: Verdict): string[] => TASKS.filter(([, , , x]) => x === v).map(([id]) => id);
    expect(new Set(TASKS.map(([id]) => id)).size).toBe(TASKS.length);
    expect([by('멈춤'), by('결과만 버림'), by('둠')]).toEqual([
      ['L1', 'L2', 'L18', 'L3', 'L8', 'L8b', 'L9', 'L10', 'L19', 'L20', 'L21', 'L23', 'L24', 'L25', 'L26', 'L63', 'L64', 'L62', 'L28', 'L29', 'L31', 'L39', 'L32', 'L33', 'L34', 'L35', 'L36', 'L37', 'L38', 'L30', 'L27', 'L22', 'L11', 'L15', 'L17'],
      ['L4', 'L5', 'L6', 'L7', 'L12', 'L13', 'L14'],
      ['L16'],
    ]);
  });

  it('346차 고침: 여는 중 카드의 닫기 감시 — setLoading이 카드를 보일 때 만들고(「취소」와 같은 길) 거둘 때 destroy, 닫기 감시를 부르는 곳은 메뉴·휴대폰 시트·여는 중 카드', () => {
    const body = /private setLoading\(l: Loading \| null\): void \{[\s\S]*?\n {2}\}\n/.exec(read(APP))?.[0] ?? '';
    const calls: Record<string, number> = {};
    for (const f of tsFiles('src')) {
      const n = codeOf(read(f)).split('closeWatch(').length - 1;
      if (n) calls[f] = n;
    }
    expect({
      make: body.includes('this.busyWatch ??= closeWatch(() => this.cancel());'),
      destroy: body.includes('this.busyWatch?.destroy();\n      this.busyWatch = null;'),
      calls,
    }).toEqual({ make: true, destroy: true, calls: { [APP]: 2, 'src/app/dom.ts': 1, [MENU]: 1 } });
  });
});

// ───────────────────────── 2부: 실제 앱 ─────────────────────────

const SAMPLE = new TextEncoder().encode(sampleStepText());
/** ZIP 머리(PK 03 04)만 있는 묶음 — 해석 워커에 닿으면 붙잡는다(푸는 중) */
const ZIP = new Uint8Array([0x50, 0x4b, 0x03, 0x04, ...new Array<number>(60).fill(0)]);
/** 끝나야 하는 상한(ms) */
const LIMIT_MS = 5_000;
const CANCELLED = '열기를 취소했습니다.';
/** 늘 같은 꼴: 카드가 내려감(loading 없음·카드 숨김·해석 빔) */
const IDLE = [null, true, false];

/** 해석·검사 워커 대신(화면 쪽): 해석은 같은 해석 함수로(붙잡은 이름만 쥔다), 검사는 손으로 소식을 보낸다. 받은 요청 갈래를 차례로 적는다 */
class FakeWorker {
  static made: FakeWorker[] = [];
  /** 해석을 붙잡을 파일 이름과 붙잡은 요청 */
  static hold = new Set<string>();
  static held = new Map<string, { w: FakeWorker; id: number }>();
  /** 마지막 해석 결과(늦은 끝 소식에 싣는다) */
  static last: unknown = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  terminated = false;
  /** 검사 워커가 받은 요청 번호 */
  req = 0;
  /** 받은 요청 갈래(parse·props·surfaces·interference) */
  readonly got: string[] = [];
  readonly kind: 'parse' | 'check';
  constructor(_url: unknown, opts?: { name?: string }) {
    this.kind = opts?.name?.includes('check') ? 'check' : 'parse';
    FakeWorker.made.push(this);
  }
  postMessage(m: { id: number; type: string; name?: string; bytes?: ArrayBuffer; options?: ParseOptions }): void {
    this.got.push(m.type);
    if (this.kind === 'check') return void (this.req = m.id);
    if (m.type === 'parse' && FakeWorker.hold.has(m.name!)) return void FakeWorker.held.set(m.name!, { w: this, id: m.id });
    setTimeout(() => {
      if (this.terminated) return;
      // 워커 본문처럼 적분 되부름(onProps)을 준다 — 결과에 기다리는 면 표(props)가 실려 문서가 「계산 중」이 되고 적분 요청을 보낸다(가짜는 받기만 한다)
      if (m.type === 'parse')
        void parseStepFile(m.name!, m.bytes!, () => {}, m.options, () => {}).then(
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

/** 크롬 120+ 닫기 감시 흉내(backbutton287 꼴): 만든 차례대로 쌓고, 닫기 요청(뒤로 단추)은 맨 위 하나만 닫는다 */
const stack: FakeWatcher[] = [];
const seen = { made: 0, destroyed: 0, closed: 0 };
class FakeWatcher extends EventTarget {
  private active = true;
  constructor() {
    super();
    seen.made++;
    stack.push(this);
  }
  private drop(): boolean {
    if (!this.active) return false;
    this.active = false;
    stack.splice(stack.indexOf(this), 1);
    return true;
  }
  destroy(): void {
    if (this.drop()) seen.destroyed++;
  }
  /** 스펙 차례: 감시를 먼저 거두고(그 뒤 destroy는 아무 일 없음) close 사건 */
  requestClose(): void {
    if (!this.drop()) return;
    seen.closed++;
    this.dispatchEvent(new Event('close'));
  }
}
/** 안드로이드 뒤로 단추·뒤로 몸짓: 맨 위 닫기 감시에 닫기 요청 — 없으면 false(브라우저가 앞 쪽으로 — 앱을 떠남) */
const back = (): boolean => {
  const w = stack.at(-1);
  w?.requestClose();
  return !!w;
};

/** 주소 받기 가짜: 조각을 쥔 받기(신호가 끊기면 AbortError) — 받은 신호와 기다리는 읽기 수 */
const net = { waiting: 0, signals: [] as AbortSignal[] };
const slowFetch = async (_url: string, init?: { signal?: AbortSignal }): Promise<unknown> => {
  const signal = init?.signal;
  if (signal) net.signals.push(signal);
  return {
    ok: true,
    status: 200,
    headers: { get: (k: string): string | null => (k.toLowerCase() === 'content-length' ? String(SAMPLE.length) : null) },
    body: {
      getReader: () => ({
        read: (): Promise<{ done: boolean; value?: Uint8Array }> => {
          net.waiting++;
          return new Promise((_, reject) => signal?.addEventListener('abort', () => reject(new DOMException('The operation was aborted.', 'AbortError'))));
        },
      }),
    },
  };
};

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
  startEl: HTMLElement;
  startOpen: HTMLElement | null;
  checkWorker: unknown;
  entMeasuring: boolean;
  entClosest: { busy: boolean } | null;
  measureEntityPair(d: StepDoc, show?: boolean): void;
  panel: { el: HTMLElement; setTab(t: 'tree' | 'props'): void };
  recent: { add: (name: string, file: Blob) => Promise<boolean> };
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;

describe('346차 2부 실제 앱: 긴 작업을 멈추면 일이 실제로 멈추고, 카드가 내려가며 앞 상태 그대로, 늦은 결과는 버리고 알림은 한 번 이하', () => {
  let root: HTMLElement;
  let app: StepApp;
  let inner: Inner;
  let unlocalize: (() => void) | null = null;
  const saved = {
    worker: g.Worker,
    watcher: Object.getOwnPropertyDescriptor(globalThis, 'CloseWatcher'),
    fetch: g.fetch,
    getContext: HTMLCanvasElement.prototype.getContext,
    rect: Element.prototype.getBoundingClientRect,
    ro: g.ResizeObserver,
    mm: g.matchMedia,
    href: '',
  };
  /** 잡히지 않은 약속 거부·예외(process·창) */
  const uncaught: string[] = [];
  const onRejection = (r: unknown): void => void uncaught.push(`unhandledRejection: ${errorText(r)}`);
  const onException = (e: unknown): void => void uncaught.push(`uncaughtException: ${errorText(e)}`);
  const onWindowError = (ev: ErrorEvent): void => void uncaught.push(`window error: ${ev.message}`);

  beforeAll(async () => {
    fast = fastApp();
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(race338과 같은 목록 — 맨 위 곁효과는 뷰어 조각의 warmMerging 하나)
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
    saved.href = location.href;
    // jsdom에 없는 ResizeObserver·matchMedia는 하는 일 없는 꼴로(race338과 같음 — 넓은 화면: 패널이 열린다)
    g.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
    g.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
    g.Worker = FakeWorker;
    g.CloseWatcher = FakeWatcher;
    g.fetch = slowFetch;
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
    inner.recent.add = () => Promise.resolve(false);
  });

  afterAll(() => {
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
    g.fetch = saved.fetch;
    if (saved.watcher) Object.defineProperty(globalThis, 'CloseWatcher', saved.watcher);
    else Reflect.deleteProperty(globalThis, 'CloseWatcher');
    stack.length = 0;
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
  const cancelBtn = (): HTMLButtonElement => inner.busyEl.querySelector<HTMLButtonElement>('button')!;
  /** 카드 상태: [loading, 카드 숨김, 해석 중] */
  const card = (): [unknown, boolean, boolean] => [app.loading, inner.busyEl.hidden === true, inner.client.busy];
  /** 초점이 있는 칸에서 키 누름(브라우저 꼴 — 그 칸에서 창으로 올라감) */
  const key = (k: string): void => void (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  /** 기대와 다르면 어긴 것 한 줄 */
  const want = (bad: string[], what: string, got: unknown, ok: unknown): void => {
    if (JSON.stringify(got) !== JSON.stringify(ok)) bad.push(`${what}: ${JSON.stringify(got)} — ${JSON.stringify(ok)}여야`);
  };

  it('① L1 첫 문서를 해석하는 중 Esc(초점은 카드 「취소」) → 워커 끝냄·카드 내려감·시작 화면·늦은 끝 버림·취소 알림 하나·초점 「파일 열기」', async () => {
    const bad: string[] = [];
    toasts().replaceChildren();
    FakeWorker.hold.add('first.stp');
    const p = app.openFile(fileOf('first.stp', SAMPLE));
    await until('first 해석 요청이 아직 워커에 닿지 않음', () => FakeWorker.held.has('first.stp'));
    const during = [!inner.busyEl.hidden, stack.length];
    cancelBtn().focus();
    key('Escape');
    const ok = await p;
    const said = [count(CANCELLED), errorToasts()];
    const w = release('first.stp');
    await settle();
    want(bad, '카드가 뜬 동안 — 카드 보임·닫기 감시(뒤로 단추를 받을 칸)', during, [true, 1]);
    want(bad, '① 해석 워커 끝냄', w.terminated, true);
    want(bad, '② 카드·loading·해석', card(), IDLE);
    want(bad, '③ 시작 화면(문서 없음·시작 칸 보임)', [app.doc, inner.startEl.hidden], [null, false]);
    want(bad, '④ 열기 결과·늦은 끝 뒤 문서', [ok, app.doc?.name ?? null], [false, null]);
    want(bad, '⑤ 취소 알림·오류 알림·초점 「파일 열기」·남은 닫기 감시', [...said, document.activeElement === inner.startOpen, stack.length], [1, 0, true, 0]);
    expect(bad, `어긴 것 ${bad.length}:\n${bad.join('\n')}`).toEqual([]);
  }, 20_000);

  it('② L2 문서 A를 연 뒤 ZIP을 푸는(해석 워커) 중 「취소」 단추 → 워커 끝냄·카드 내려감·A 그대로·늦은 끝 버림·취소 알림 하나·초점 3D 보기', async () => {
    const bad: string[] = [];
    const okA = await app.openFile(fileOf('a.stp', SAMPLE));
    await settle();
    const A = app.doc;
    want(bad, '보통 열기 뒤 — 열기 결과·카드·남은 닫기 감시', [okA, card(), stack.length], [true, IDLE, 0]);
    toasts().replaceChildren();
    FakeWorker.hold.add('pack.zip');
    const p = app.openFile(fileOf('pack.zip', ZIP));
    await until('ZIP 해석 요청이 아직 워커에 닿지 않음', () => FakeWorker.held.has('pack.zip'));
    const during = [app.loading?.name, stack.length];
    const btn = cancelBtn();
    btn.focus();
    btn.click();
    const ok = await p;
    const said = [count(CANCELLED), errorToasts()];
    const w = release('pack.zip');
    await settle();
    want(bad, '카드가 뜬 동안 — 이름·닫기 감시', during, ['pack.zip', 1]);
    want(bad, '① 해석 워커 끝냄', w.terminated, true);
    want(bad, '② 카드·loading·해석', card(), IDLE);
    want(bad, '③ 앞 문서 A·제목', [app.doc === A, document.title.includes('a.stp'), document.title.includes('pack')], [true, true, false]);
    want(bad, '④ 열기 결과', ok, false);
    want(bad, '⑤ 취소 알림·오류 알림·초점 3D 보기·남은 닫기 감시', [...said, document.activeElement === app.viewer?.canvas, stack.length], [1, 0, true, 0]);
    expect(bad, `어긴 것 ${bad.length}:\n${bad.join('\n')}`).toEqual([]);
  }, 20_000);

  it('③ 안드로이드 뒤로 단추·뒤로 몸짓(닫기 요청): L1 해석 중·L3 주소 받기 중 카드가 떠 있으면 「취소」와 같은 길 — 앱을 떠나지 않고 워커 끝냄·받기 끊김·A 그대로·알림 하나', async () => {
    const bad: string[] = [];
    const A = app.doc;
    // (가) 해석 중
    toasts().replaceChildren();
    FakeWorker.hold.add('back.stp');
    const p1 = app.openFile(fileOf('back.stp', SAMPLE));
    await until('back 해석 요청이 아직 워커에 닿지 않음', () => FakeWorker.held.has('back.stp'));
    const stayed1 = back();
    // 받는 칸이 없으면(고치기 전) 브라우저가 앱을 떠난다 — 다음 일을 위해 시험이 대신 멈춘다
    if (!stayed1) app.cancel();
    const ok1 = await p1;
    const said1 = [count(CANCELLED), errorToasts()];
    const w1 = release('back.stp');
    await settle();
    want(bad, '(가) 해석 중 뒤로 단추 — 앱에 머묾(닫기 감시가 받음)', stayed1, true);
    want(bad, '(가) ① 워커 끝냄 ② 카드 ③ A 그대로 ④ 열기 결과', [w1.terminated, card(), app.doc === A, ok1], [true, IDLE, true, false]);
    want(bad, '(가) ⑤ 취소 알림·오류 알림·남은 닫기 감시', [...said1, stack.length], [1, 0, 0]);
    // (나) 주소 받기 중
    toasts().replaceChildren();
    net.waiting = 0;
    const p2 = app.openUrl('files/slow.stp');
    await until('받기가 아직 조각을 기다리지 않음', () => net.waiting === 1);
    const sig = net.signals.at(-1)!;
    const stayed2 = back();
    if (!stayed2) app.cancel();
    const ok2 = await p2;
    const said2 = [count(CANCELLED), errorToasts()];
    await settle();
    want(bad, '(나) 주소 받기 중 뒤로 단추 — 앱에 머묾', stayed2, true);
    want(bad, '(나) ① 받기 끊김 ② 카드 ③ A 그대로 ④ 열기 결과', [sig.aborted, card(), app.doc === A, ok2], [true, IDLE, true, false]);
    want(bad, '(나) ⑤ 취소 알림·오류 알림·남은 닫기 감시', [...said2, stack.length], [1, 0, 0]);
    // (다) 카드가 없으면 닫기 감시 0 — 뒤로 단추는 브라우저 몫(287차 (다) 그대로)
    want(bad, '(다) 카드 없음 — 닫기 감시·뒤로 단추', [stack.length, back()], [0, false]);
    expect(bad, `어긴 것 ${bad.length}:\n${bad.join('\n')}`).toEqual([]);
  }, 20_000);

  it('④ L3 주소 받기 중 다른 파일 열기(NC 335차 꼴) → 앞 받기 끊김·새 파일 B가 열림·앞 열기는 조용히 끝남(취소·오류 알림 0)', async () => {
    const bad: string[] = [];
    toasts().replaceChildren();
    net.waiting = 0;
    const pu = app.openUrl('files/late.stp');
    await until('받기가 아직 조각을 기다리지 않음', () => net.waiting === 1);
    const sig = net.signals.at(-1)!;
    const okB = await app.openFile(fileOf('b.stp', SAMPLE));
    const okU = await pu;
    await settle();
    want(bad, '① 앞 받기 끊김', sig.aborted, true);
    want(bad, '② 카드·loading·해석', card(), IDLE);
    want(bad, '③ 새 문서 B·제목', [okB, app.doc?.name, document.title.includes('late')], [true, 'b.stp', false]);
    want(bad, '④ 앞 열기 결과', okU, false);
    want(bad, '⑤ 취소 알림·오류 알림·남은 닫기 감시', [count(CANCELLED), errorToasts(), stack.length], [0, 0, 0]);
    expect(bad, `어긴 것 ${bad.length}:\n${bad.join('\n')}`).toEqual([]);
  }, 20_000);

  it('⑤ L9 질량 속성 적분 중(문서 B) 다른 파일 C를 열면 그 워커가 새 해석을 받아 적분을 그만두고, C를 해석하는 중 D를 열면 C의 워커를 끝낸다 — D가 열리고 늦은 C 끝은 버림', async () => {
    const bad: string[] = [];
    const B = app.doc!;
    const wb = FakeWorker.made.filter((w) => w.kind === 'parse').at(-1)!;
    await until('B 적분 요청이 아직 워커에 없음', () => wb.got.includes('props'));
    const before = [B.props?.state, wb.got.at(-1)];
    toasts().replaceChildren();
    FakeWorker.hold.add('c.stp');
    const pc = app.openFile(fileOf('c.stp', SAMPLE));
    await until('C 해석 요청이 아직 워커에 닿지 않음', () => FakeWorker.held.has('c.stp'));
    const wc = FakeWorker.held.get('c.stp')!.w;
    const stopped = [B.props?.state, wc === wb, wb.got.slice(-2)];
    const okD = await app.openFile(fileOf('d.stp', SAMPLE));
    const okC = await pc;
    release('c.stp');
    await settle();
    want(bad, '적분 중(B)·마지막 요청', before, ['running', 'props']);
    want(bad, '① 새 해석이 적분을 멈춤(워커 본문은 새 해석에서 적분 고리를 끝냄) — B 적분 상태·같은 워커·받은 차례', stopped, ['stopped', true, ['props', 'parse']]);
    want(bad, '① C 해석 워커 끝냄', wc.terminated, true);
    want(bad, '② 카드·loading·해석', card(), IDLE);
    want(bad, '③④ D가 열림·C 열기 결과·늦은 C 끝 뒤 문서', [okD, okC, app.doc?.name], [true, false, 'd.stp']);
    want(bad, '⑤ 취소 알림·오류 알림·남은 닫기 감시', [count(CANCELLED), errorToasts(), stack.length], [0, 0, 0]);
    expect(bad, `어긴 것 ${bad.length}:\n${bad.join('\n')}`).toEqual([]);
  }, 20_000);

  it('⑥ L11 두 면의 최소 거리를 코어가 나눠 구하는 중 Esc → 신호 끊김(일이 멈춤)·누른 것 지움·문서 그대로·알림 0', async () => {
    const bad: string[] = [];
    const d = app.doc!;
    const v = app.viewer!;
    const [ia, ib] = d.scene.meshes.map((m) => m.id);
    const signals: AbortSignal[] = [];
    // 코어 나눠 돌리기 대신: 신호를 받아 두고 끊기면 AbortError(끝나지 않는 큰 그물 — 인스턴스에만 덮고 끝에 지운다)
    Object.defineProperty(v, 'closestPointsAsync', {
      configurable: true,
      value: (_a: string, _b: string, o: { signal: AbortSignal }): Promise<never> => {
        signals.push(o.signal);
        return new Promise((_, reject) => o.signal.addEventListener('abort', () => reject(new DOMException('The operation was aborted.', 'AbortError'))));
      },
    });
    try {
      app.setMeasureKind('entities');
      app.toggleMeasure(true);
      await settle();
      toasts().replaceChildren();
      const face = (id: string): unknown => ({ meshId: id, what: 'face', title: '면', entity: null, point: [0, 0, 0], face: { meshId: id, triStart: 0, triangles: 1 } });
      (d.ent.picks as unknown[]).push(face(ia!), face(ib!));
      inner.measureEntityPair(d, false);
      const during = [signals.length, inner.entClosest?.busy, d.ent.result];
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      await settle();
      want(bad, '구하는 중 — 코어 요청·바쁨·결과', during, [1, true, null]);
      want(bad, '① 신호 끊김', signals[0]?.aborted, true);
      want(bad, '② 바쁨·누른 것·결과', [inner.entClosest?.busy, d.ent.picks.length, d.ent.result], [false, 0, null]);
      want(bad, '③ 문서 그대로·개체 측정 켜짐', [app.doc === d, inner.entMeasuring], [true, true]);
      want(bad, '⑤ 알림·오류 알림', [toastTexts(), errorToasts()], [[], 0]);
    } finally {
      app.toggleMeasure(false);
      app.setMeasureKind('points');
      Reflect.deleteProperty(v, 'closestPointsAsync');
    }
    expect(bad, `어긴 것 ${bad.length}:\n${bad.join('\n')}`).toEqual([]);
  }, 20_000);

  it('⑦ L10 간섭 검사 중 나무 탭 「멈추기」 → 검사 워커 끝냄·「검사 중」 빠짐·늦은 쌍 버림·알림 0·초점 「간섭 검사」', async () => {
    const bad: string[] = [];
    const d = app.doc!;
    const [ia, ib] = d.scene.meshes.map((m) => m.id);
    inner.panel.setTab('tree');
    await settle();
    toasts().replaceChildren();
    app.runInterference();
    await settle();
    const w = lastCheck();
    const stop = [...inner.panel.el.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === '멈추기');
    const during = [d.interference?.running, !!stop, inner.panel.el.textContent!.includes('검사 중')];
    stop?.focus();
    stop?.click();
    await settle();
    const after = [d.interference ?? null, inner.panel.el.textContent!.includes('검사 중'), inner.checkWorker, document.activeElement?.textContent];
    w.emit({ id: w.req, type: 'pairs', result: { pairs: [{ a: ia, b: ib, count: 1, trisA: [0], trisB: [0] }], tested: 1, ms: 1 } });
    await settle();
    want(bad, '검사 중 — 상태·「멈추기」·글', during, [true, true, true]);
    want(bad, '① 검사 워커 끝냄', w.terminated, true);
    want(bad, '② 간섭 상태·「검사 중」 글·지금 워커·⑤ 초점 「간섭 검사」', after, [null, false, null, '간섭 검사']);
    want(bad, '③④ 문서 그대로·늦은 쌍 뒤 간섭 상태', [app.doc === d, d.interference ?? null], [true, null]);
    want(bad, '⑤ 알림·오류 알림', [toastTexts(), errorToasts()], [[], 0]);
    expect(bad, `어긴 것 ${bad.length}:\n${bad.join('\n')}`).toEqual([]);
  }, 20_000);

  it('처음부터 잡히지 않은 약속 거부·예외가 없다', () => {
    expect(uncaught).toEqual([]);
  });
});
