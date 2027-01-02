// @vitest-environment jsdom
/**
 * 284차(재발 막기): 문서를 거듭 열고 닫을 때 새는 것 — 사용자는 한 탭에서 STEP 파일을 수십 개 차례로 연다(부품 라이브러리 훑기 — 끌어 놓기·최근 문서·예제).
 * 문서마다 거는 것(창·문서·몸 듣개, 워커, object URL, ResizeObserver·MutationObserver, setTimeout·rAF, 코어 뷰어·장면)을 다음 문서를 열 때 거두지 않으면
 * 열 때마다 메모리·사건 처리가 쌓이고 옛 문서의 늦은 부름이 새 문서 상태를 건드린다(리드가 적어 둔 기준). (가) 문서를 열 때마다 창·문서·몸 듣개가 늘면 어김
 * (앱 평생 하나는 둠), (나) 문서마다 만든 워커·관찰자·되풀이 시계·rAF 고리를 다음 문서에서 끝내지 않으면 어김(워커 하나를 다시 쓰면 둠), (다) object URL을
 * 거두지 않으면 어김, (라) 닫은 문서의 늦은 부름(시계·약속·워커 답)이 새 문서 상태를 바꾸면 어김, (마) 코어 뷰어·장면 버림을 앱이 부르지 않으면 어김
 * (코어 안·site-kit 안·브라우저 GC 시점은 셈 밖).
 * - 1부 소스 글: 감사 표(ROWS — README 개발 절 284차 문단·.runtime 표와 같은 id)의 거는 자리와 거두는 자리(늦은 부름은 「그새 다른 문서면」 근거) 원문,
 *   워커·object URL·관찰자 만들기·setInterval·몸 듣개·뷰어 버림·장면 바꾸기 자리 셈.
 * - 2부 실제 앱(StepApp — jsdom, main.ts 차례: 앱 → 번역층 → start, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로, 간섭 검사는 같은 findInterference로):
 *   window·document·document.body의 addEventListener·removeEventListener를 vi.spyOn으로 감싸 살아 있는 듣개를 세고, Worker·ResizeObserver·MutationObserver·
 *   URL.createObjectURL·revokeObjectURL·requestAnimationFrame은 가짜·감쌈으로 만든·끝낸 수를, 기다리는 setTimeout은 공용 파일 끝 시계 기록(file-end-timers)으로 센다.
 *   같은 작은 STEP 문서를 다섯 번 차례로 열고(앞 문서는 다음 열기가 닫는다) 열 때마다 패널 탭·간섭 검사·STL 내보내기를 한 번씩 쓴 뒤, 「열기 한 번에 느는 수」가
 *   0인지(앱 평생 몫은 첫 열기 뒤에 모두 걸려 있다 — 첫 열기 뒤 셈과 둘째~다섯째 뒤 셈이 같다) 단언한다 — 어긴 것 목록 전체를 메시지로.
 *   (라)는 문서 A의 간섭 검사 답·질량 속성 답·검사 워커 오류를 B를 연 뒤 늦게 건네 B가 그대로인지, (마)는 뷰어가 하나이고 버리지 않으며 장면만 바꾸는지.
 *   셈이 비지 않는지: 패널이 앞 가상 목록을 놓지 않게 하면(dropLists를 비움) 열기 한 번에 관찰자(RO)가 느는 것을 잡는다(284차 감사에서 어긴 것은 0 — 고침 없음).
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 마감 안 DOM 조용함·가짜 setTimeout(간섭 검사 답·알림 시계·주소 거두기 4초).
 *   18·19번: spy·가짜·감쌈은 파일 끝에서 되돌린다(가짜 시계는 열기마다 finally). 12번: src를 소스 글로 읽는다(아래 파일의 거는·거두는 줄을 바꾸면 이 시험도).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { Viewer3d } from 'opencad-viewer3d';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import type { StepDoc } from '../../src/app/doc';
import { installLocalization } from '../../src/app/i18n';
import { findInterference, type CheckRequest } from '../../src/app/interference';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { Panel } from '../../src/app/panel';
import { errorText, type ParseOptions } from '../../src/app/protocol';
import { sampleStepText } from '../../src/app/sample';
import { fileTimers } from '../file-end-timers';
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
/** 줄머리 주석(/** … *\/·//)을 뺀 코드(252차 listeners252·283차 hiddentab283과 같은 꼴) */
const codeOf = (t: string): string => t.replace(/^\s*\/\*[\s\S]*?\*\//gm, '').replace(/^\s*\/\/.*$/gm, '');
const SRC: [file: string, code: string][] = tsFiles('src').map((f) => [f, codeOf(read(f))]);
const codeAt = (file: string): string => SRC.find(([f]) => f === file)?.[1] ?? '';
/** 파일마다 맞는 수(0은 뺌) */
const count = (re: RegExp): Record<string, number> =>
  Object.fromEntries(SRC.map(([f, t]): [string, number] => [f, t.match(new RegExp(re.source, `${re.flags.replace('g', '')}g`))?.length ?? 0]).filter(([, n]) => n > 0));

const APP = 'src/app/app.ts';
const CLIENT = 'src/app/client.ts';
const DOM = 'src/app/dom.ts';
const ETOOL = 'src/app/explodetool.ts';
const EXACTB = 'src/app/exactbound.ts';
const I18N = 'src/app/i18n.ts';
const KEYNAV = 'src/app/keynav.ts';
const LAVOID = 'src/app/labelavoid.ts';
const MAIN = 'src/app/main.ts';
const MENU = 'src/app/menu.ts';
const PANEL = 'src/app/panel.ts';
const RESIZE = 'src/app/resize.ts';
const TREE = 'src/app/treeview.ts';
const UPLOAD = 'src/app/upload.ts';

// ───────────────────────── 1부: 감사 표 ─────────────────────────

type Kind = '듣개' | '워커' | 'URL' | '관찰자' | '시계' | '늦은 부름' | '코어 버림';
/** 거는 때: 앱이 사는 동안 한 번 · 문서를 열 때마다(패널 그리기 포함) · 동작마다(알림·메뉴·끌기·검사·내보내기) */
type When = '앱 평생' | '문서마다' | '동작마다';
interface Row {
  id: string;
  kind: Kind;
  when: When;
  file: string;
  /** 거는 자리 원문 */
  at: string;
  /** 거두는 자리(늦은 부름은 「그새 다른 문서면」 근거) 원문 — 앱 평생은 한 번 거는 근거 */
  off: [file: string, text: string];
}

const ROWS: Row[] = [
  { id: 'L1', kind: '듣개', when: '앱 평생', file: APP, at: 'private bindWindow(): void {', off: [APP, 'this.bindWindow();'] },
  { id: 'L2', kind: '듣개', when: '앱 평생', file: APP, at: "window.addEventListener('hashchange', () => {", off: [MAIN, 'void app.start();'] },
  { id: 'L3', kind: '듣개', when: '앱 평생', file: APP, at: 'this.viewer = v;', off: [APP, 'private async ensureViewer(): Promise<void> {\n    if (this.viewer) return;'] },
  { id: 'L4', kind: '듣개', when: '앱 평생', file: TREE, at: 'holdBound = true;', off: [TREE, 'findBound = true;'] },
  { id: 'L5', kind: '듣개', when: '동작마다', file: DOM, at: "document.addEventListener('visibilitychange', arm);", off: [DOM, 'offVisible.get(x)?.();'] },
  { id: 'L6', kind: '듣개', when: '동작마다', file: MENU, at: "document.addEventListener('pointerdown', onDown, true);", off: [MENU, "document.removeEventListener('pointerdown', onDown, true);"] },
  { id: 'L7', kind: '듣개', when: '동작마다', file: ETOOL, at: 'private listenAlt(): void {', off: [ETOOL, "window.removeEventListener('blur', blur);"] },
  { id: 'K1', kind: '워커', when: '앱 평생', file: CLIENT, at: 'if (this.worker) return this.worker;', off: [CLIENT, 'w.terminate();'] },
  { id: 'K2', kind: '워커', when: '동작마다', file: APP, at: "w = new Worker(new URL('../worker/check.worker.ts', import.meta.url), { type: 'module', name: 'opencad-step-check' });", off: [APP, 'this.checkWorker?.terminate();\n    this.checkWorker = null;'] },
  { id: 'K3', kind: '워커', when: '문서마다', file: APP, at: "ac.signal.addEventListener('abort', () => left && !done && this.client.dispose());", off: [APP, 'if (left) this.client.dispose();'] },
  { id: 'U1', kind: 'URL', when: '동작마다', file: APP, at: "const a = h('a', { href: URL.createObjectURL(blob), download: name });", off: [APP, 'setTimeout(() => URL.revokeObjectURL(a.href), 4000);'] },
  // STEP STL 변환 쪽(앱 밖 다른 쪽): 내려받기·ZIP 저장마다 임시 주소 — 앱 U1과 같은 거둠
  { id: 'U2', kind: 'URL', when: '동작마다', file: 'src/convert/tool.ts', at: "const a = h('a', { href: URL.createObjectURL(blob), download: name, hidden: true });", off: ['src/convert/tool.ts', 'setTimeout(() => URL.revokeObjectURL(a.href), 4000);'] },
  // 규격 부품 CAD 쪽(앱 밖 다른 쪽): STEP·DXF 받기마다 임시 주소 — U2와 같은 거둠
  { id: 'U3', kind: 'URL', when: '동작마다', file: 'src/parts/page.ts', at: 'a.href = URL.createObjectURL(blob);', off: ['src/parts/page.ts', 'setTimeout(() => URL.revokeObjectURL(a.href), 4000);'] },
  { id: 'K4', kind: '워커', when: '동작마다', file: 'src/app/holesview.ts', at: "name: 'opencad-step-holes' });", off: ['src/app/holesview.ts', 'if (busy && busy !== d) stop();'] },
  // 562차: 투영도 워커 — 저장할 때마다 새로, 끝나거나 멈추면 끝낸다. 새 문서가 뜨면 멈춘다
  { id: 'K5', kind: '워커', when: '동작마다', file: 'src/app/projectrun.ts', at: "name: 'opencad-step-project' });", off: [APP, 'this.stopDrawing?.();\n    this.checkWorker?.terminate();'] },
  // 582차: 떼는 셈 워커 — 조립한 방향으로를 고를 때 문서마다 한 번, 끝나거나 다른 방식 · 다른 문서면 끝낸다
  { id: 'K7', kind: '워커', when: '문서마다', file: 'src/app/unmakerun.ts', at: "name: 'opencad-step-unmake' });", off: ['src/app/explodebar.ts', 'this.ways.get(this.busy)?.stop?.();'] },
  // 587차: 조립 차례의 워커 — 문서마다 하나, 목록을 닫거나 새 문서가 뜨면 끝낸다
  // 588차: 판금 전개도의 워커 — 대화 상자를 열 때마다 하나, 닫으면 끝낸다
  { id: 'K9', kind: '워커', when: '문서마다', file: 'src/app/flatview.ts', at: "name: 'opencad-step-sheets' }));", off: ['src/app/flatview.ts', 'onClose: () => worker?.terminate()'] },
  // 589차: 고른 부품의 STEP 저장 워커 — 누를 때마다 하나, 대화 상자를 닫으면 끝낸다
  // 591차: 끼움 표(593차: 체결 부품 표도 — 둘 가운데 하나만 돈다)의 워커 — 누를 때마다 하나, 답을 받거나 멈추거나 다른 문서를 열면 끝낸다
  { id: 'K13', kind: '워커', when: '동작마다', file: 'src/app/findgroup.ts', at: "type: 'module', name: kind.worker });", off: ['src/app/findgroup.ts', 'if (busy && busy.d !== d) {\n      const old = busy;\n      busy = null;\n      old.stop();'] },
  // 592차: 가공 견적의 워커 — 아직 모르는 형상이 있을 때 열면 하나, 답을 받거나 대화 상자를 닫으면 끝낸다
  { id: 'K17', kind: '워커', when: '동작마다', file: 'src/app/moldview.ts', at: "name: 'opencad-step-mold' });", off: ['src/app/moldtool.ts', 'if (last && last !== d.mold) {'] },
  { id: 'K18', kind: '워커', when: '동작마다', file: 'src/app/moveview.ts', at: "name: 'opencad-step-move' });", off: ['src/app/movetool.ts', 'if (!last || last === d.move) return;'] },
  // 621차: 이어 움직이는 동안 걸리는 데의 워커 — 이음이 정해질 때마다 하나(앞의 것을 끝내고), 칸을 닫거나 다른 문서를 열면 끝낸다
  { id: 'K44', kind: '워커', when: '동작마다', file: 'src/app/linkview.ts', at: "name: 'opencad-step-move' });", off: ['src/app/moveview.ts', 'this.links?.halt();'] },
  // 598차: 검사표의 투영도 워커 — 부품을 읽고 도면을 그릴 때 하나(setjob.ts Desk), 다시 열거나 묶음을 닫거나 다른 문서를 열면 끝낸다
  { id: 'K19', kind: '워커', when: '동작마다', file: 'src/app/inspectview.ts', at: "name: 'opencad-step-inspect' })", off: ['src/app/inspecttool.ts', 'if (last && last !== d.inspect) {'] },
  { id: 'K14', kind: '워커', when: '동작마다', file: 'src/app/quoteview.ts', at: "name: 'opencad-step-quote' });", off: ['src/app/quoteview.ts', 'onClose: () => (stop?.(), field.stop())'] },
  { id: 'K25', kind: '워커', when: '문서마다', file: 'src/app/nestview.ts', at: "name: 'opencad-step-plates' }),", off: ['src/app/nestview.ts', 'onClose: () => stop?.()'] },
  { id: 'K26', kind: '워커', when: '동작마다', file: 'src/app/nestview.ts', at: "name: 'opencad-step-nest' }),", off: ['src/app/nestview.ts', 'hold(cut);'] },
  { id: 'K27', kind: '워커', when: '문서마다', file: 'src/app/foldview.ts', at: "name: 'opencad-step-folds' }),", off: ['src/app/foldview.ts', 'onClose: () => stop?.()'] },
  { id: 'K28', kind: '워커', when: '동작마다', file: 'src/app/foldview.ts', at: "name: 'opencad-step-fold' }),", off: ['src/app/foldview.ts', 'hold(halt);'] },
  { id: 'K30', kind: '워커', when: '동작마다', file: 'src/app/wrenchview.ts', at: "name: 'opencad-step-wrench' }),", off: ['src/app/wrenchview.ts', 'this.stop?.();'] },
  { id: 'K32', kind: '워커', when: '동작마다', file: 'src/app/torchview.ts', at: "name: 'opencad-step-torch' }),", off: ['src/app/torchview.ts', 'this.stop?.();'] },
  { id: 'K34', kind: '워커', when: '문서마다', file: 'src/app/packview.ts', at: "name: 'opencad-step-pack' }),", off: ['src/app/packtool.ts', 'last.drop();'] },
  { id: 'K35', kind: '워커', when: '문서마다', file: 'src/app/coatview.ts', at: "name: 'opencad-step-coat' }),", off: ['src/app/coattool.ts', 'last.drop();'] },
  { id: 'K36', kind: '워커', when: '문서마다', file: 'src/app/pullview.ts', at: "name: 'opencad-step-pull' });", off: ['src/app/pulltool.ts', 'last.drop();'] },
  { id: 'K37', kind: '워커', when: '문서마다', file: 'src/app/madeview.ts', at: "name: 'opencad-step-made' }));", off: ['src/app/madetool.ts', 'last.drop();'] },
  { id: 'K38', kind: '워커', when: '동작마다', file: 'src/app/boltlenview.ts', at: "name: 'opencad-step-wrench' }),", off: ['src/app/boltlenview.ts', 'this.stop?.();'] },
  { id: 'K39', kind: '워커', when: '동작마다', file: 'src/app/pinchview.ts', at: "name: 'opencad-step-pinch' }),", off: ['src/app/pinchview.ts', 'this.stop?.();'] },
  { id: 'K33', kind: '워커', when: '문서마다', file: 'src/app/drainview.ts', at: "name: 'opencad-step-drain' }),", off: ['src/app/draintool.ts', 'last.drop();'] },
  { id: 'K63', kind: '워커', when: '문서마다', file: 'src/app/hoseview.ts', at: "name: 'opencad-step-hose' }));", off: ['src/app/hosetool.ts', 'last.drop();'] },
  // 627차: 움직일 때의 셈. 호스의 묶음이 닫히거나 다른 문서를 열면 함께 끝낸다
  { id: 'K64', kind: '워커', when: '문서마다', file: 'src/app/hosemoveview.ts', at: "name: 'opencad-step-hose-move' }));", off: ['src/app/hoseview.ts', 'this.ride.drop();'] },
  { id: 'K31', kind: '워커', when: '문서마다', file: 'src/app/liftview.ts', at: "name: 'opencad-step-lift' }),", off: ['src/app/lifttool.ts', 'last.drop();'] },
  { id: 'K29', kind: '워커', when: '문서마다', file: 'src/app/drillview.ts', at: "name: 'opencad-step-drill' }),", off: ['src/app/drillview.ts', 'onClose: () => stop?.()'] },
  // 595차: 앞 판을 읽는 워커 — 파일을 고를 때마다 하나, 답을 받거나 멈추거나 상자를 닫으면 끝낸다
  { id: 'K21', kind: '워커', when: '동작마다', file: 'src/app/weldwas.ts', at: "name: 'opencad-step-welds' }));", off: ['src/app/weldwas.ts', 'field.stop();\n      halt();'] },
  { id: 'K23', kind: '워커', when: '동작마다', file: 'src/app/millwas.ts', at: "name: 'opencad-step-mills' }));", off: ['src/app/millwas.ts', 'field.stop();\n      halt();'] },
  { id: 'K24', kind: '워커', when: '동작마다', file: 'src/app/printview.ts', at: "new Worker(new URL('../worker/print.worker.ts', import.meta.url), { type: 'module', name })", off: ['src/app/findgroup.ts', 'st.worker?.terminate();'] },
  { id: 'K22', kind: '워커', when: '동작마다', file: 'src/app/millview.ts', at: "new Worker(new URL('../worker/mill.worker.ts', import.meta.url), { type: 'module', name })", off: ['src/app/findgroup.ts', 'st.worker?.terminate();'] },
  { id: 'K20', kind: '워커', when: '동작마다', file: 'src/app/bendwas.ts', at: "name: 'opencad-step-tubes' }));", off: ['src/app/bendwas.ts', 'field.stop();\n      worker?.terminate();'] },
  { id: 'K15', kind: '워커', when: '동작마다', file: 'src/app/revise.ts', at: "name: 'opencad-step-revise' }));", off: ['src/app/revise.ts', '.finally(() => worker?.terminate())'] },
  // 590차: 부품 도면 한 벌의 두 워커 — 저장을 누를 때마다 하나씩(죽으면 다시), 다 그리거나 멈추거나 상자를 닫으면 끝낸다
  { id: 'K11', kind: '워커', when: '동작마다', file: 'src/app/setjob.ts', at: "name: 'opencad-step-parts' })", off: ['src/app/setjob.ts', 'this.worker?.terminate();'] },
  { id: 'K12', kind: '워커', when: '동작마다', file: 'src/app/setjob.ts', at: "name: 'opencad-step-part-sheets' })", off: ['src/app/setjob.ts', 'this.worker?.terminate();'] },
  { id: 'K10', kind: '워커', when: '동작마다', file: 'src/app/stepsave.ts', at: "name: 'opencad-step-extract' }));", off: ['src/app/stepsave.ts', 'abort.abort();\n      worker?.terminate();'] },
  // 625차: 정보를 지운 STEP의 워커 — 누를 때마다 하나, 고른 것을 바꾸거나 대화 상자를 닫으면 끝낸다
  { id: 'K62', kind: '워커', when: '동작마다', file: 'src/app/scrubview.ts', at: "name: 'opencad-step-scrub' }));", off: ['src/app/scrubview.ts', 'abort.abort();\n    worker?.terminate();'] },
  { id: 'K8', kind: '워커', when: '문서마다', file: 'src/app/steporder.ts', at: "name: 'opencad-step-order' });", off: [APP, 'this.doc?.order?.stop();'] },
  // 566차: 견주기 워커 — 견줄 때마다 새로, 끝나거나 멈추면 끝낸다. 새 문서가 뜨면 견주기를 끈다
  { id: 'K6', kind: '워커', when: '동작마다', file: 'src/app/compareview.ts', at: "name: 'opencad-step-compare' }));", off: [APP, 'this.doc?.compare?.stop();'] },
  { id: 'O1', kind: '관찰자', when: '앱 평생', file: I18N, at: 'const titleObserver = new MutationObserver(() => {', off: [I18N, 'observer.disconnect(); titleObserver.disconnect();'] },
  { id: 'O2', kind: '관찰자', when: '앱 평생', file: KEYNAV, at: 'const mo = new MutationObserver(', off: [KEYNAV, 'mo.disconnect();'] },
  { id: 'O3', kind: '관찰자', when: '동작마다', file: MENU, at: 'const sized = typeof ResizeObserver', off: [MENU, 'sized?.disconnect();'] },
  { id: 'O4', kind: '관찰자', when: '앱 평생', file: RESIZE, at: 'const ro = new ResizeObserver(() => this.value());', off: [APP, 'this.resizer = new PanelResizer(root,'] },
  { id: 'O5', kind: '관찰자', when: '앱 평생', file: LAVOID, at: 'const ro = new ResizeObserver(() => this.update());', off: [APP, 'this.labelAvoid ??= new m.LabelAvoid(v, this.viewEl);'] },
  { id: 'O6', kind: '관찰자', when: '문서마다', file: TREE, at: '(this.ro = new ResizeObserver(this.onResize)).observe(scroller);', off: [TREE, 'this.ro?.disconnect();'] },
  { id: 'O8', kind: '관찰자', when: '동작마다', file: 'src/app/compareview.ts', at: 'private readonly sized = typeof ResizeObserver', off: ['src/app/compareview.ts', 'this.sized?.disconnect();\n    delete d.compare;'] },
  { id: 'O7', kind: '관찰자', when: '문서마다', file: PANEL, at: 'private dropLists(): void {', off: [PANEL, "this.dropLists();\n    this.body.innerHTML = '';"] },
  { id: 'T1', kind: '시계', when: '문서마다', file: APP, at: 'requestAnimationFrame(() => setTimeout(go, 0));', off: [APP, "if (this.doc !== doc || doc.props.state !== 'running') return;"] },
  { id: 'T2', kind: '시계', when: '동작마다', file: EXACTB, at: 'timer = setTimeout(step, 0);', off: [APP, 'this.entClosest?.cancel();\n    this.entClosest = null;\n    this.doc = doc;'] },
  { id: 'T3', kind: '시계', when: '문서마다', file: TREE, at: 'this.raf ||= requestAnimationFrame(() => {', off: [TREE, 'cancelAnimationFrame(this.raf);'] },
  { id: 'D1', kind: '늦은 부름', when: '문서마다', file: APP, at: 'const turn = ++this.openSeq;', off: [APP, 'if (turn !== this.openSeq) return false;'] },
  { id: 'D2', kind: '늦은 부름', when: '문서마다', file: APP, at: 'const seq = ++this.loadSeq;', off: [APP, 'if (seq !== this.loadSeq) return false;'] },
  { id: 'D3', kind: '늦은 부름', when: '문서마다', file: APP, at: 'const ok = this.client.integrateProps((u, broken) => {', off: [APP, 'applyDocProps(doc, u, broken);\n        if (this.doc !== doc) return;'] },
  { id: 'D4', kind: '늦은 부름', when: '동작마다', file: APP, at: 'w.onmessage = (ev: MessageEvent<CheckResponse>) => {', off: [APP, 'if (m.id !== id || this.doc !== d) return;'] },
  { id: 'D5', kind: '늦은 부름', when: '문서마다', file: APP, at: 'requestAnimationFrame(() =>\n      requestAnimationFrame(() => {', off: [APP, 'if (this.doc === doc && this.viewer) doc.home = this.viewer.getCamera();'] },
  { id: 'D6', kind: '늦은 부름', when: '문서마다', file: APP, at: 'void this.applyViewLink(link).then(', off: [APP, 'if (this.applyingLink !== link) return;\n      if (this.doc !== d) return;'] },
  { id: 'D7', kind: '늦은 부름', when: '문서마다', file: APP, at: '.then(() => this.tweakTool?.restore(d))', off: [APP, 'if (got && this.doc === d) this.redrawExplode();'] },
  { id: 'D8', kind: '늦은 부름', when: '동작마다', file: APP, at: 'await this.loadExplode().catch(this.fail(', off: [APP, '!was && this.doc === d'] },
  { id: 'D9', kind: '늦은 부름', when: '동작마다', file: APP, at: 'Promise.all([this.client.faceSurfaces(), loadCurveTangents().then((m) => m.loadFaceSurfaces())]).then(', off: [APP, 'if (this.faceSurfs.has(d) || !this.surfDocs.has(d) || this.doc !== d) return;'] },
  { id: 'D10', kind: '늦은 부름', when: '동작마다', file: APP, at: 'const seq = ++this.recentSeq;', off: [APP, 'if (seq !== this.recentSeq) return;'] },
  { id: 'D11', kind: '늦은 부름', when: '문서마다', file: CLIENT, at: 'w.onmessage = (ev: MessageEvent<ParseResponse>) => {', off: [CLIENT, 'if (!to || to.id !== m.id) return;'] },
  { id: 'D12', kind: '늦은 부름', when: '문서마다', file: UPLOAD, at: 'void v.whenMerged().then((result) => {', off: [UPLOAD, "if (result !== 'disposed') onProgress(1, 1);"] },
  { id: 'C1', kind: '코어 버림', when: '앱 평생', file: APP, at: 'v.setScene(doc.scene, {', off: [APP, 'offIssues();'] },
];

describe('284차 감사 표(소스 글): 문서마다·동작마다 거는 것과 거두는 자리', () => {
  it('줄마다 거는 자리·거두는 자리(늦은 부름은 「그새 다른 문서면」 근거) 원문이 있고, 워커·object URL·관찰자 만들기·setInterval·몸 듣개·뷰어 버림·장면 바꾸기 자리 셈이 표와 같다', () => {
    const off: string[] = [];
    for (const r of ROWS) {
      if (!codeAt(r.file).includes(r.at)) off.push(`${r.id}(${r.kind}·${r.when}): ${r.file}에 거는 자리 「${r.at}」 없음`);
      if (!codeAt(r.off[0]).includes(r.off[1])) off.push(`${r.id}(${r.kind}·${r.when}): ${r.off[0]}에 거두는 자리 「${r.off[1]}」 없음`);
    }
    if (new Set(ROWS.map((r) => r.id)).size !== ROWS.length) off.push('표 id가 겹침');
    const want: [string, RegExp, Record<string, number>][] = [
      // 워커: 해석 하나(다시 씀)·간섭 검사(검사마다)·구멍 표(찾을 때마다 — 557차)·투영도(저장할 때마다 — 562차)·견주기(견줄 때마다 — 566차)
      ['new Worker(', /\bnew Worker\(/g, { [APP]: 1, 'src/app/bendwas.ts': 1, 'src/app/boltlenview.ts': 1, [CLIENT]: 1, 'src/app/coatview.ts': 1, 'src/app/compareview.ts': 1, 'src/app/drainview.ts': 1, 'src/app/drillview.ts': 1, 'src/app/findgroup.ts': 1, 'src/app/flatview.ts': 1, 'src/app/foldview.ts': 2, 'src/app/holesview.ts': 1, 'src/app/hosemoveview.ts': 1, 'src/app/hoseview.ts': 1, 'src/app/inspectview.ts': 1, 'src/app/liftview.ts': 1, 'src/app/linkview.ts': 1, 'src/app/madeview.ts': 1, 'src/app/millview.ts': 1, 'src/app/millwas.ts': 1, 'src/app/moldview.ts': 1, 'src/app/moveview.ts': 2, 'src/app/nestview.ts': 2, 'src/app/packview.ts': 1, 'src/app/pinchview.ts': 1, 'src/app/printview.ts': 1, 'src/app/projectrun.ts': 1, 'src/app/pullview.ts': 1, 'src/app/quoteview.ts': 1, 'src/app/revise.ts': 1, 'src/app/scrubview.ts': 1, 'src/app/setjob.ts': 2, 'src/app/steporder.ts': 1, 'src/app/stepsave.ts': 1, 'src/app/torchview.ts': 1, 'src/app/unmakerun.ts': 1, 'src/app/weldwas.ts': 1, 'src/app/wrenchview.ts': 1 }],
      ['createObjectURL(', /\bcreateObjectURL\(/g, { [APP]: 1, 'src/convert/tool.ts': 1, 'src/parts/page.ts': 1 }],
      ['revokeObjectURL(', /\brevokeObjectURL\(/g, { [APP]: 1, 'src/convert/tool.ts': 1, 'src/parts/page.ts': 1 }],
      ['new ResizeObserver(', /\bnew ResizeObserver\(/g, { 'src/app/compareview.ts': 1, [LAVOID]: 1, [MENU]: 1, [RESIZE]: 1, [TREE]: 1 }],
      ['new MutationObserver(', /\bnew MutationObserver\(/g, { [I18N]: 2, [KEYNAV]: 1 }],
      ['setInterval(', /\bsetInterval\(/g, {}],
      ['몸 듣개', /\.body\.addEventListener\(/g, {}],
      // 코어 뷰어는 ensureViewer 한 곳에서 한 번 만들고 버리지 않는다(문서마다 장면만 바꾼다)
      ['뷰어 버림', /(?:this\.viewer\??|\bv)\.dispose\(/g, {}],
      ['.setScene(', /\.setScene\(/g, { [APP]: 1 }],
      ['new core.Viewer3d(', /new core\.Viewer3d\(/g, { [APP]: 1 }],
    ];
    for (const [name, re, w] of want) {
      const got = count(re);
      if (JSON.stringify(got) !== JSON.stringify(w)) off.push(`${name}: ${JSON.stringify(got)} — 표 ${JSON.stringify(w)}`);
    }
    expect(off).toEqual([]);
  });
});

// ───────────────────────── 2부: 실제 앱 ─────────────────────────

const SAMPLE = new TextEncoder().encode(sampleStepText());
const NAME = 'reopen284.stp';
const OPENS = 5;
/** 열 때마다 그리는 패널 탭(가상 목록 — 나무·부품별 보이기·PMI 표) */
const TABS = ['props', 'info', 'layers', 'pmi', 'tree'];

type Msg = { id: number; type: string } & Record<string, unknown>;
/** 간섭 검사 답을 보내지 않고 붙잡는다((라) — 시험이 늦게 건넨다) */
let holdChecks = false;

/** 가짜 Worker(화면 쪽): 해석은 같은 해석 함수로, 간섭 검사는 같은 findInterference로, 질량 속성 요청은 받기만(번호를 적는다), 곡면은 없음 */
class FakeWorker {
  static readonly made: FakeWorker[] = [];
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  terminated = false;
  readonly kind: 'parse' | 'check';
  /** 받은 해석 요청 번호(질량 속성 적분 거리의 번호 — 늦은 질량 속성 답에 쓴다) */
  readonly parses: number[] = [];
  /** 마지막 간섭 검사 요청 */
  last: CheckRequest | null = null;
  constructor(_url: unknown, opts?: { name?: string }) {
    this.kind = opts?.name?.includes('check') ? 'check' : 'parse';
    FakeWorker.made.push(this);
  }
  postMessage(m: Msg): void {
    if (this.kind === 'check') {
      const req = (this.last = m as unknown as CheckRequest);
      if (holdChecks) return;
      setTimeout(() => {
        if (this.terminated) return;
        const result = findInterference(req.meshes);
        this.reply({ id: req.id, type: 'pairs', result });
        this.reply({ id: req.id, type: 'done', result });
      }, 0);
      return;
    }
    if (m.type === 'props') return;
    if (m.type === 'parse') this.parses.push(m.id);
    setTimeout(() => {
      if (this.terminated) return;
      if (m.type === 'parse')
        void parseStepFile(m.name as string, m.bytes as ArrayBuffer, () => {}, m.options as ParseOptions | undefined).then(
          (result) => {
            packSceneNormals(result.scene);
            this.reply({ id: m.id, type: 'done', result });
          },
          (e: unknown) => this.reply({ id: m.id, type: 'error', message: String(e) }),
        );
      else if (m.type === 'surfaces') this.reply({ id: m.id, type: 'surfaces', data: null });
    }, 0);
  }
  /** 워커가 보낸 것을 화면에 건넨다(끝낸 워커는 건네지 않는다 — 브라우저 꼴) */
  reply(data: unknown): void {
    if (!this.terminated) this.onmessage?.({ data });
  }
  terminate(): void {
    this.terminated = true;
  }
}

/** 앱이 쓰는 꼴만 가진 파일(jsdom File에는 arrayBuffer가 없다 — 253·260차와 같음) */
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

// ── 세는 것 ──

/** 살아 있는 듣개: 대상 이름(window·document·body) → (사건|캡처|처리기 번호) */
const live = new Map<string, Set<string>>();
const fnIds = new WeakMap<object, number>();
let nextFn = 1;
function track(label: string, type: string, fn: unknown, opts: unknown, on: boolean): void {
  if (!fn || (typeof fn !== 'function' && typeof fn !== 'object')) return;
  let id = fnIds.get(fn as object);
  if (!id) fnIds.set(fn as object, (id = nextFn++));
  const capture = typeof opts === 'boolean' ? opts : !!(opts as { capture?: boolean } | null | undefined)?.capture;
  const k = `${type}|${capture ? 1 : 0}|${id}`;
  const s = live.get(label) ?? new Set<string>();
  live.set(label, s);
  if (!on) return void s.delete(k);
  s.add(k);
  // AbortController로 한꺼번에 떼는 꼴({ signal })도 센다
  const signal = (opts as { signal?: AbortSignal } | null | undefined)?.signal;
  signal?.addEventListener('abort', () => s.delete(k));
}
const mo = { made: 0, live: new Set<object>() };
const ro = { made: 0, live: new Set<object>() };
const urls = { made: 0, live: new Set<string>() };
const frames = new Set<number>();

interface Snap {
  window: number;
  document: number;
  body: number;
  /** 살아 있는 워커(끝내지 않은 것) — 해석·간섭 검사 */
  parse: number;
  check: number;
  /** observe한 뒤 disconnect하지 않은 관찰자 */
  mo: number;
  ro: number;
  /** 거두지 않은 object URL */
  urls: number;
  /** 기다리는 setTimeout(공용 파일 끝 시계 기록)·그림 틀 */
  timeouts: number;
  frames: number;
}
function snap(): Snap {
  const n = (k: string): number => live.get(k)?.size ?? 0;
  const workers = (k: 'parse' | 'check'): number => FakeWorker.made.filter((w) => w.kind === k && !w.terminated).length;
  return {
    window: n('window'),
    document: n('document'),
    body: n('body'),
    parse: workers('parse'),
    check: workers('check'),
    mo: mo.live.size,
    ro: ro.live.size,
    urls: urls.live.size,
    timeouts: fileTimers()?.pending.size ?? -1,
    frames: frames.size,
  };
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;
const NativeMO = MutationObserver;

describe('284차 실제 앱: 같은 문서를 거듭 열고 닫아도 듣개·워커·관찰자·object URL·시계가 쌓이지 않고, 닫은 문서의 늦은 답이 새 문서를 바꾸지 않는다', () => {
  let root: HTMLElement;
  let app: StepApp;
  let unlocalize: (() => void) | null = null;
  const restores: (() => void)[] = [];
  const saved = {
    worker: g.Worker,
    getContext: HTMLCanvasElement.prototype.getContext,
    rect: Element.prototype.getBoundingClientRect,
    click: Object.getOwnPropertyDescriptor(HTMLAnchorElement.prototype, 'click'),
    create: Object.getOwnPropertyDescriptor(URL, 'createObjectURL'),
    revoke: Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL'),
    mo: g.MutationObserver,
    ro: g.ResizeObserver,
    mm: g.matchMedia,
    raf: g.requestAnimationFrame as (cb: FrameRequestCallback) => number,
    caf: g.cancelAnimationFrame as (id: number) => void,
  };
  const dispose = vi.spyOn(Viewer3d.prototype, 'dispose');
  /** 잡히지 않은 약속 거부·예외(process·창) */
  const uncaught: string[] = [];
  const onRejection = (r: unknown): void => void uncaught.push(`unhandledRejection: ${errorText(r)}`);
  const onException = (e: unknown): void => void uncaught.push(`uncaughtException: ${errorText(e)}`);
  const onWindowError = (ev: ErrorEvent): void => void uncaught.push(`window error: ${ev.message}`);

  /** 대상의 addEventListener·removeEventListener를 vi.spyOn으로 감싸 센다(진짜도 부른다) */
  function watch(target: EventTarget, label: string): void {
    const add = target.addEventListener.bind(target);
    const remove = target.removeEventListener.bind(target);
    const a = vi.spyOn(target, 'addEventListener').mockImplementation((type: string, fn: EventListenerOrEventListenerObject | null, opts?: boolean | AddEventListenerOptions) => {
      track(label, type, fn, opts, true);
      add(type, fn, opts);
    });
    const r = vi.spyOn(target, 'removeEventListener').mockImplementation((type: string, fn: EventListenerOrEventListenerObject | null, opts?: boolean | EventListenerOptions) => {
      track(label, type, fn, opts, false);
      remove(type, fn, opts);
    });
    restores.push(() => {
      a.mockRestore();
      r.mockRestore();
      // 원형에서 온 것을 감쌌으면 되돌린 뒤 남은 제 것을 지운다(원형 그대로)
      for (const k of ['addEventListener', 'removeEventListener'] as const)
        if (Object.prototype.hasOwnProperty.call(target, k) && (target as unknown as G)[k] === EventTarget.prototype[k]) Reflect.deleteProperty(target, k);
    });
  }

  beforeAll(async () => {
    fast = fastApp();
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(252~283차와 같은 목록 — 맨 위 곁효과는 뷰어 조각의 warmMerging 하나)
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
    // 앱을 만들기 전에 감싼다(앱 평생 몫도 첫 열기 뒤 셈에 든다). 앞 없는 addEventListener는 전역 — window와 다르면 같은 이름으로 함께
    watch(window, 'window');
    if ((globalThis as unknown) !== window) watch(globalThis as unknown as EventTarget, 'window');
    watch(document, 'document');
    watch(document.body, 'body');
    g.MutationObserver = function (cb: MutationCallback): MutationObserver {
      const o = new NativeMO(cb);
      mo.made++;
      const observe = o.observe.bind(o);
      const disconnect = o.disconnect.bind(o);
      o.observe = (t: Node, opt?: MutationObserverInit) => {
        mo.live.add(o);
        observe(t, opt);
      };
      o.disconnect = () => {
        mo.live.delete(o);
        disconnect();
      };
      return o;
    };
    g.ResizeObserver = class {
      constructor() {
        ro.made++;
      }
      observe(): void {
        ro.live.add(this);
      }
      unobserve(): void {}
      disconnect(): void {
        ro.live.delete(this);
      }
    };
    // fastApp의 그림(곧바로 부름)을 감싼다
    const fr = { raf: g.requestAnimationFrame as typeof saved.raf, caf: g.cancelAnimationFrame as typeof saved.caf };
    g.requestAnimationFrame = (cb: FrameRequestCallback): number => {
      const id = fr.raf((t) => {
        frames.delete(id);
        cb(t);
      });
      frames.add(id);
      return id;
    };
    g.cancelAnimationFrame = (id: number): void => {
      frames.delete(id);
      fr.caf(id);
    };
    // jsdom에 없는 matchMedia는 하는 일 없는 꼴로(넓은 화면 — 마우스 기기: 패널이 열린다)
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
    // 내려받기: jsdom 이동 대신 하는 일 없음, object URL은 만든·거둔 것을 센다(jsdom에 없다 — export257 꼴)
    Object.defineProperty(HTMLAnchorElement.prototype, 'click', {
      configurable: true,
      writable: true,
      value(this: HTMLAnchorElement): void {
        if (!this.download) HTMLElement.prototype.click.call(this);
      },
    });
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      writable: true,
      value(): string {
        const u = `blob:reopen284-${++urls.made}`;
        urls.live.add(u);
        return u;
      },
    });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, writable: true, value: (u: string) => void urls.live.delete(u) });
    // main.ts와 같은 차례: 앱 → 번역층 → start
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    unlocalize = await installLocalization(root);
    await app.start();
    await settle();
  });

  afterAll(() => {
    vi.useRealTimers();
    closeMenu();
    closeDialog();
    unlocalize?.();
    root.remove();
    process.off('unhandledRejection', onRejection);
    process.off('uncaughtException', onException);
    window.removeEventListener('error', onWindowError);
    for (const f of restores.splice(0).reverse()) f();
    dispose.mockRestore();
    g.MutationObserver = saved.mo;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.requestAnimationFrame = saved.raf;
    g.cancelAnimationFrame = saved.caf;
    g.Worker = saved.worker;
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    const put = (o: object, k: string, d: PropertyDescriptor | undefined): void => void (d ? Object.defineProperty(o, k, d) : Reflect.deleteProperty(o, k));
    put(HTMLAnchorElement.prototype, 'click', saved.click);
    put(URL, 'createObjectURL', saved.create);
    put(URL, 'revokeObjectURL', saved.revoke);
    fast.restore();
  });

  let fast: ReturnType<typeof fastApp>;
  /** 앱이 할 일이 없을 때까지(idle.ts) */
  const settle = (): Promise<void> => fast.settle();
  const toastTexts = (): string[] => [...root.querySelectorAll('.toast')].map((t) => t.textContent ?? '');

  /** 한 번: 같은 문서를 열고(앞 문서는 이 열기가 닫는다) 패널 탭·간섭 검사·STL 내보내기를 쓴 뒤 알림 시계·주소 거두기(4초)까지 흘리고 센다 */
  async function cycle(n: number): Promise<Snap> {
    expect([n, await app.openFile(fileOf(NAME, SAMPLE), false)]).toEqual([n, true]);
    await settle();
    const d: StepDoc = app.doc!;
    for (const k of TABS) root.querySelector<HTMLButtonElement>(`.panel #tab-${k}`)?.click();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      app.runInterference();
      await app.exportMesh('stl', 'visible');
      // 간섭 검사 답(0 ms)·결과·내보내기 알림 시계(3.5초)·내려받기 주소 거두기(4초)
      await vi.advanceTimersByTimeAsync(10_000);
    } finally {
      vi.useRealTimers();
    }
    expect([n, d.interference?.running, !!d.interference?.result, toastTexts()]).toEqual([n, false, true, []]);
    await settle();
    // 잠깐 걸린 시계(코어 BVH 짓기 — 장면을 바꾼 뒤 200 ms, 코어가 바꿀 때마다 앞 것을 지운다)가 다 울릴 때까지(마감 3초 — ci-guard 13번). 쌓이는 되풀이 시계면
    // 마감까지 남아 아래 셈에 늘어난 수로 드러난다
    const end = Date.now() + 3_000;
    while ((fileTimers()?.pending.size ?? 0) > 0 && Date.now() < end) await new Promise((r) => setTimeout(r, 20));
    return snap();
  }

  it('같은 작은 STEP 문서를 다섯 번 차례로 열고 닫아도(열 때마다 패널 탭·간섭 검사·STL 내보내기) 열기 한 번에 느는 듣개·워커·관찰자·object URL·시계·그림 틀이 0이고, 해석 워커 하나를 다시 쓰며 뷰어 하나를 버리지 않고 장면만 바꾼다', async () => {
    const after: Snap[] = [];
    const viewers = new Set<unknown>();
    const scenes: unknown[] = [];
    for (let i = 1; i <= OPENS; i++) {
      after.push(await cycle(i));
      viewers.add(app.viewer);
      scenes.push(app.viewer?.scene?.meshes);
    }
    // 통과한 시험의 console 글은 보이지 않는다 — 잰 수는 stderr로 바로(260차 꼴)
    process.stderr.write(`[284 열기 1~${OPENS} 뒤] ${JSON.stringify(after)} · 만든 워커 해석 ${FakeWorker.made.filter((w) => w.kind === 'parse').length}·간섭 검사 ${FakeWorker.made.filter((w) => w.kind === 'check').length} · 관찰자 MO ${mo.made}·RO ${ro.made} · object URL ${urls.made}\n`);
    const off: string[] = [];
    const first = after[0]!;
    for (let i = 1; i < after.length; i++)
      for (const k of Object.keys(first) as (keyof Snap)[]) if (after[i]![k] > first[k]) off.push(`열기 ${i + 1} 뒤 ${k}: 첫 열기 뒤 ${first[k]} → ${after[i]![k]}(열기 한 번에 ${(after[i]![k] - first[k]) / i})`);
    // (나) 워커: 해석 워커는 하나를 다시 쓴다(만든 수 1), 간섭 검사 워커는 검사마다 만들고 끝낸다(살아 있는 것 0)
    const parseMade = FakeWorker.made.filter((w) => w.kind === 'parse').length;
    const checkMade = FakeWorker.made.filter((w) => w.kind === 'check').length;
    if (parseMade !== 1) off.push(`해석 워커를 ${parseMade}개 만듦(하나를 다시 써야)`);
    if (checkMade !== OPENS) off.push(`간섭 검사 워커 ${checkMade}개(검사마다 하나 — ${OPENS}이어야)`);
    // (다) 내보내기마다 주소 하나, 모두 거둠
    if (urls.made !== OPENS) off.push(`내려받기 주소 ${urls.made}개(내보내기마다 하나 — ${OPENS}이어야)`);
    // (마) 뷰어 하나·버리지 않음·문서마다 장면을 바꿈(코어가 쥔 장면은 지금 문서 것)
    if (viewers.size !== 1) off.push(`뷰어 ${viewers.size}개`);
    if (dispose.mock.calls.length) off.push(`뷰어 버림 ${dispose.mock.calls.length}번`);
    if (new Set(scenes).size !== OPENS) off.push(`코어가 쥔 장면 메시 목록 ${new Set(scenes).size}가지(열기마다 새 장면이어야)`);
    if (app.viewer?.scene?.meshes !== app.doc?.scene.meshes) off.push('코어가 쥔 장면이 지금 문서 것이 아님');
    // 셈이 비지 않는지: 앱 평생 창 듣개(bindWindow 8·hashchange·pageshow·인쇄 둘·keynav resize·나무 Ctrl+F)·문서 듣개(visibilitychange·나무 길게 누름)·관찰자(번역층 둘·keynav)·
    // 가상 목록 RO·패널 크기 RO·해석 워커 하나가 잡힌다
    if (!(first.window >= 12 && first.document >= 2 && first.mo >= 3 && first.ro >= 2 && first.parse === 1)) off.push(`셈이 빔: ${JSON.stringify(first)}`);
    expect(off).toEqual([]);
  }, 30_000);

  it('(라) 닫은 문서 A의 늦은 답 — 간섭 검사 워커 답·오류와 질량 속성 답이 B를 연 뒤 와도 B의 간섭 검사·질량 속성·알림은 그대로', async () => {
    expect(await app.openFile(fileOf('a284.stp', SAMPLE), false)).toBe(true);
    await settle();
    const A = app.doc!;
    holdChecks = true;
    try {
      app.runInterference();
    } finally {
      holdChecks = false;
    }
    const wA = FakeWorker.made.at(-1)!;
    const reqA = wA.last!;
    const parse = FakeWorker.made.find((w) => w.kind === 'parse' && !w.terminated)!;
    // A의 해석 요청 번호(질량 속성 적분 거리의 번호 — 늦은 질량 속성 답이 이 번호로 온다)
    const idA = parse.parses.at(-1);
    expect(await app.openFile(fileOf('b284.stp', SAMPLE), false)).toBe(true);
    await settle();
    const B = app.doc!;
    const props = (d: StepDoc): string => JSON.stringify(d.props);
    const before = { interference: B.interference, props: props(B), a: props(A), toasts: toastTexts() };
    // 끝낸 워커가 끝나기 전에 보낸 답(브라우저 줄에 남은 것) 꼴 — 앱이 단 처리기를 직접 부른다
    const result = findInterference(reqA.meshes);
    wA.onmessage?.({ data: { id: reqA.id, type: 'pairs', result } });
    wA.onmessage?.({ data: { id: reqA.id, type: 'done', result } });
    wA.onerror?.({ message: 'late', preventDefault() {} });
    // 해석 워커(다시 쓰는 하나)의 A 번호 질량 속성 답
    parse.onmessage?.({ data: { id: idA, type: 'props', results: [], done: 1, total: 1, finished: true, timedOut: false, ms: 1 } });
    await settle();
    expect([wA.kind, wA.terminated, B !== A, B.name, idA !== undefined && idA !== parse.parses.at(-1), B.interference, props(B) === before.props, props(A) === before.a, toastTexts()]).toEqual([
      'check',
      true,
      true,
      'b284.stp',
      true,
      before.interference,
      true,
      true,
      before.toasts,
    ]);
  }, 15_000);

  it('셈이 비지 않는지: 패널이 앞 가상 목록을 놓지 않으면(dropLists를 비움) 열기 한 번에 관찰자(RO)가 는다고 잡는다', async () => {
    const P = Panel.prototype as unknown as { dropLists: () => void };
    const drop = P.dropLists;
    const a = await cycle(OPENS + 1);
    P.dropLists = () => {};
    let b: Snap;
    try {
      b = await cycle(OPENS + 2);
    } finally {
      P.dropLists = drop;
    }
    expect(b.ro - a.ro).toBeGreaterThanOrEqual(1);
  }, 15_000);

  it('처음부터 잡히지 않은 약속 거부·예외 0', () => {
    expect(uncaught).toEqual([]);
  });
});
