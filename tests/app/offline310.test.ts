// @vitest-environment jsdom
/**
 * 310차(재발 막기): 오프라인·끊긴 네트워크 견딤. 휴대폰 사용자는 현장·지하철·비행기에서 앱을 연다 — 한 번 연 뒤(서비스 워커가 담음) 네트워크 없이 다시 열거나,
 * 열린 채 끊기거나 아주 느려진다. 리드가 적어 둔 기준: (가) 첫 화면에 쓰는 파일이 모두 미리 담기에, (나) 늦게 받는 조각(import()·워커)도 — 못 받으면 끊긴 때는
 * 「연결이 끊겨 … 연결되면 다시」 꼴, 다시 누르면 다시 받고, 끊긴 동안 「새로 고침」을 권하지 않는다(서비스 워커가 맡지 않은 쪽이면 다시 읽기가 브라우저의 연결 없음 쪽 —
 * 연 문서를 잃는다), (다) 네트워크가 있어야 하는 일은 까닭을 알리고 앱을 막지 않음, (라) 로컬 파일 열기는 네트워크 없이, (마) 안내가 낭독·다섯 언어, (바) 온라인·서비스 워커·
 * 미리 담기 그대로. README 개발 절 310차 문단·.runtime/r310 표(#1~#30)와 같은 번호.
 * 고치기 전 실패: 끊긴 때 받지 못한 조각 알림이 「새로 고침」을 권하고(다시 열 길이 없으면 처음부터, 있으면 다시 시도 한 번 뒤) 연결 까닭이 없었다(#8·#11~#15·#17·#18·#28).
 * - 1부 소스 글(빌드 산출물 없이): src의 import()·new Worker 자리 표와 미리 담기 규칙(tools/site.mjs offline → site-kit serviceWorkerValues 기본 거르개) —
 *   그 자리 이름의 가짜 dist 목록으로 미리 담을 목록을 만들어 조각·워커·사전·첫 화면·아이콘·manifest가 모두 드는지, 서비스 워커 본문이 담은 것 먼저·이동은 담은 쪽인지.
 * - 2부 dom.ts loadFailed(jsdom — navigator.onLine 가짜): 끊긴 때 단추·덧붙임 글·누른 글 셈, 연결된 뒤 다시 시도, 온라인은 225차 그대로.
 * - 3부 실제 앱(StepApp — standalone309·swupdate301 꼴: 실제 코어·가짜 WebGL2, 해석은 가짜 Worker): onLine 거짓·fetch 거절에서 로컬 파일·설치 앱 파일 열기,
 *   해석·간섭 검사 워커 파일을 받지 못함(까닭 글 없는 Event), ?open= 받기 — 알림 글(영어 원문·빈 글·엉뚱한 까닭 0)·새로 고침 0·처리 안 된 거절 0·다시 누르면 다시 받기.
 *   시험은 어긴 것 목록 전체를 메시지로 낸다.
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저(standalone309와 같은 목록). 13번: 기다림은 vi.waitFor(조건·상한)·마감 안 DOM 조용함뿐.
 *   18·19번: 가짜(navigator.onLine·fetch·Worker·WebGL2·matchMedia·launchQueue·page.reload)는 파일 끝에 모두 되돌리고, 시계는 공용 설정(file-end-timers)이 비운다.
 * src·tools·public·사전을 소스 글로 읽는다(ci-guard 12번).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { serviceWorkerValues } from 'opencad-site-kit/pwa/sw-plugin';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { translate } from '../../site/i18n.mjs';
import { offline } from '../../tools/site.mjs';
import { serviceWorkerSource } from '../../tools/sw-source.mjs';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import * as domNow from '../../src/app/dom';
import { isolateText } from '../../src/app/ftext';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { errorText, type ParseOptions } from '../../src/app/protocol';
import { sampleStepText } from '../../src/app/sample';
import { fake2d, fakeGL } from './fakeview';
import { fastApp } from './idle';

type Dom = typeof import('../../src/app/dom');
type Act = { label: string; run: () => void };

const ROOT = join(__dirname, '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
/** dir 아래 .ts 전부(저장소 기준 경로, 이름 차례) */
function tsFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir))
    .sort()
    .flatMap((f) => (statSync(join(ROOT, dir, f)).isDirectory() ? tsFiles(`${dir}/${f}`) : f.endsWith('.ts') ? [`${dir}/${f}`] : []));
}
/** 주석 줄을 뺀 글(줄 머리 // · * 꼴) */
const codeOf = (t: string): string => t.replace(/^\s*(?:\/\/|\*|\/\*).*$/gm, '');

/** 끊긴 때 덧붙이는 글(dom.ts — 새 원문) */
const NOTE = '인터넷 연결이 끊겼습니다 — 연결되면 다시 시도하십시오.';
const EXPORT = '내보내기 기능을 받지 못했습니다.';
const SELINK = '보기 링크 기능을 받지 못했습니다.';
const PARSE_GONE = '파일 해석 기능을 받지 못했습니다.';
const CHECK_GONE = '간섭 검사 기능을 받지 못했습니다.';
const VIEWER_GONE = '3D 보기를 받지 못했습니다. 인터넷 연결을 확인한 뒤 다시 여십시오.';
const URL_FAIL = '주소에서 파일을 받지 못했습니다 — 인터넷 연결을 확인하십시오.';
const RETRY = '다시 시도';
const RELOAD = '새로 고침';
/** 브라우저가 조각을 받지 못할 때의 까닭 글(Chrome 꼴 — 영어) */
const REASON = 'Failed to fetch dynamically imported module: https://example.test/opencad-step/assets/x-0.js';

/** 네트워크 가짜(파일 전체 — 3부 앞에서 건다): onLine 값과 fetch */
const net = { online: true, fetches: 0 };
type G = Record<string, unknown>;
const g = globalThis as unknown as G;

/** 잡히지 않은 약속 거부·예외(process·창 — 파일 전체) */
const uncaught: string[] = [];
const onRejection = (r: unknown): void => void uncaught.push(`unhandledRejection: ${errorText(r)}`);
const onException = (e: unknown): void => void uncaught.push(`uncaughtException: ${errorText(e)}`);
const onWindowError = (ev: ErrorEvent): void => void uncaught.push(`window error: ${ev.message}`);
const saved = {
  onLine: Object.getOwnPropertyDescriptor(navigator, 'onLine'),
  fetch: g.fetch,
};
beforeAll(() => {
  process.on('unhandledRejection', onRejection);
  process.on('uncaughtException', onException);
  window.addEventListener('error', onWindowError);
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => net.online });
  g.fetch = async (): Promise<Response> => {
    net.fetches++;
    if (!net.online) throw new TypeError('Failed to fetch');
    throw new TypeError('시험에서 받을 것이 없음');
  };
});
afterAll(() => {
  process.off('unhandledRejection', onRejection);
  process.off('uncaughtException', onException);
  window.removeEventListener('error', onWindowError);
  // ci-guard 19번: 네트워크 가짜를 거둔다(같은 조각의 다른 파일에 새지 않게)
  if (saved.onLine) Object.defineProperty(navigator, 'onLine', saved.onLine);
  else Reflect.deleteProperty(navigator, 'onLine');
  g.fetch = saved.fetch;
  net.online = true;
});

// ───────────────────────── 1부: 소스 글 ─────────────────────────

/** src의 나눠 받는 조각(import('…') — 타입 자리 typeof import 빼고) 자리 표: 파일 → 원문 차례의 받는 이름 */
const DYNAMIC: Record<string, string[]> = {
  // 566차: 앞 판과 견주기의 화면은 앞 판을 고른 뒤 받는다
  // 공유용 HTML로 저장(sharehtml): 공유 모듈(요소 원문을 품어 큼)은 누를 때 받는다. 위챗 알림(wechat): 위챗 안에서만 시작 화면 띠 모듈을 받는다
  'src/app/app.ts': ['./sample', './export', './selink', './explodebar', './export', './compareview', './stepview', './selink', 'opencad-site-kit/share-html', 'opencad-site-kit/wechat'],
  // 587차: 조립 차례의 목록은 분해 막대의 단추를 누를 때 받는다
  // 602차: 벤딩 표의 PDF · 엑셀 · CSV · DXF를 만드는 조각은 저장을 누를 때 받는다
  // 603차: 앞 판과 견주는 칸도 누를 때 받는다
  'src/app/bendview.ts': ['./bendwas', './bendpaper'],
  // 570차: 차이 보고서를 만드는 조각은 단추를 누를 때 받는다
  // 618차: 볼트 종류 줄이기의 파일
  'src/app/boltlenview.ts': ['./boltlenpaper'],
  // 615차: 칠할 넓이의 묶음과 그 파일
  'src/app/coattool.ts': ['./coatview'],
  'src/app/coatview.ts': ['./coatpaper'],
  'src/app/compareview.ts': ['./comparepaper'],
  'src/app/core.ts': ['./tangent', './viewerkit'],
  // 612차: 액이 고이는 데의 묶음과 그 파일
  'src/app/draintool.ts': ['./drainview'],
  'src/app/drainview.ts': ['./drainpaper'],
  // 591차: 끼움 표의 CSV · PDF를 만드는 조각은 저장을 누를 때 받는다. 593차: 체결 부품 표도
  'src/app/fastview.ts': ['./fastpaper', './wrenchview', './boltlenview'],
  'src/app/fitsview.ts': ['./fitspaper'],
  // 630차: 기어의 이 — 찾은 뒤에 받는 줄과 칸, 저장할 때 받는 파일
  'src/app/gearview.ts': ['./gearpane', './gearpaper'],
  // 626차: 호스와 케이블의 묶음과 그 파일
  'src/app/hosetool.ts': ['./hoseview'],
  'src/app/hoseview.ts': ['./hosepaper'],
  'src/app/i18n.ts': ['../../site/locales/en.json', '../../site/locales/ja.json', '../../site/locales/zh-CN.json', '../../site/locales/de.json'],
  // 598차: 검사표는 도구 단추를 누를 때, 그 PDF · 엑셀 · CSV와 표 읽기는 저장하거나 들일 때 받는다
  'src/app/inspecttool.ts': ['./inspectview'],
  'src/app/inspectview.ts': ['./inspectpaper'],
  // 610차: 들어 올릴 때의 묶음과 그 파일
  'src/app/lifttool.ts': ['./liftview'],
  'src/app/liftview.ts': ['./liftpaper'],
  // 620차: 이어 움직이기의 파일
  'src/app/linkview.ts': ['./linkpaper'],
  // 617차: 전에 만든 부품 찾기의 묶음과 그 파일
  'src/app/madetool.ts': ['./madeview'],
  'src/app/madeview.ts': ['./madepaper'],
  // 604차: 깎기 표의 PDF · 엑셀 · CSV
  // 605차: 깎기 표의 앞 판. 3D 프린트 표의 PDF · 엑셀 · CSV · STL(printview.ts)
  'src/app/millview.ts': ['./millwas', './millpaper'],
  // 596차: 두께와 구배는 도구 단추를 누를 때, 그 CSV는 저장을 누를 때 받는다
  'src/app/moldtool.ts': ['./moldview'],
  'src/app/moldview.ts': ['./moldpaper'],
  // 597차: 움직여 보기는 도구 단추를 누르거나 자세를 담은 링크를 열 때 받는다
  'src/app/movetool.ts': ['./moveview'],
  // 588차: 판금 전개도의 대화 상자는 내보내기 메뉴의 항목을 누를 때 받는다
  // 589차: 고른 부품의 STEP 저장도
  // 590차: 부품 도면 한 벌도. 592차: 가공 견적도
  // 603차: 걸리는 부품의 CSV
  'src/app/moveview.ts': ['./linkview', './pinchview', './hitcsv'],

  // 629차: O링 자리 — 찾은 뒤에 받는 줄과 칸, 저장할 때 받는 파일
  'src/app/oringview.ts': ['./oringpane', './oringpaper'],
  // 614차: 상자에 담기의 묶음과 그 파일
  'src/app/packtool.ts': ['./packview'],
  'src/app/packview.ts': ['./packpaper'],
  'src/app/panelview.ts': ['./hitcsv'],
  // 619차: 손이 끼일 데의 파일
  'src/app/pinchview.ts': ['./pinchpaper'],
  'src/app/printview.ts': ['./printpaper'],
  'src/app/projectmenu.ts': ['./flatview', './stepsave', './scrubview', './drawset', './quoteview', './nestview', './foldview', './drillview'],
  // 616차: 이 부품을 빼려면의 묶음과 그 파일
  'src/app/pulltool.ts': ['./pullview'],
  'src/app/pullview.ts': ['./pullpaper'],
  // 599차: 공차 쌓기는 도구 단추를 누를 때 받는다
  'src/app/stacktool.ts': ['./stackview'],
  // 600차: 그 그림과 표(PDF · 엑셀 · CSV)는 저장을 누를 때
  'src/app/stackview.ts': ['./stackpaper'],
  'src/app/tangent.ts': ['../facesurf'],
  // 611차: 용접 토치의 PDF · CSV
  'src/app/torchview.ts': ['./torchpaper'],
  // 603차: 용접 표의 PDF · 엑셀 · CSV
  'src/app/weldview.ts': ['./weldwas', './weldpaper', './torchview'],
  // 609차: 조일 공구의 CSV
  'src/app/wrenchview.ts': ['./fastpaper'],
  // STEP STL 변환 쪽: 변환기(해석 워커 손님·STL·OBJ 쓰기)는 첫 파일을 넣을 때 받는다(page.ts lazyWork)
  'src/convert/main.ts': ['./make'],
};
/** 워커 파일(new Worker(new URL('…'))) 자리 표 */
const WORKERS: Record<string, string[]> = {
  'src/app/app.ts': ['../worker/check.worker.ts'],
  // 603차: 앞 판의 관 찾기 — 받지 못하면 그 칸에 까닭
  'src/app/bendwas.ts': ['../worker/check.worker.ts'],
  // 618차: 볼트의 앞뒤로 비어 있는 데 — 받지 못하면 그 칸에 까닭
  'src/app/boltlenview.ts': ['../worker/wrench.worker.ts'],
  'src/app/client.ts': ['../worker/parse.worker.ts'],
  // 566차: 앞 판과 견주기 — 받지 못하면 견주기를 닫고 알림과 「다시 시도」
  // 615차: 칠할 넓이의 셈 — 받지 못하면 그 묶음에 까닭
  'src/app/coatview.ts': ['../worker/coat.worker.ts'],
  'src/app/compareview.ts': ['../worker/compare.worker.ts'],
  // 612차: 고이는 데의 셈 — 받지 못하면 그 묶음에 까닭
  'src/app/drainview.ts': ['../worker/drain.worker.ts'],
  // 557차: 구멍 표 — 받지 못하면 묶음의 오류 줄(다시 누르면 처음부터)
  // 591차: 끼움 표 · 593차: 체결 부품 표 — 받지 못하면 묶음의 오류 줄(다시 누르면 처음부터)
  'src/app/drillview.ts': ['../worker/check.worker.ts'],
  'src/app/findgroup.ts': ['../worker/check.worker.ts'],
  // 588차: 판금 전개도 — 받지 못하면 대화 상자에 까닭
  'src/app/flatview.ts': ['../worker/check.worker.ts'],
  // 607차: 접는 차례 — 받지 못하면 대화 상자에 까닭
  'src/app/foldview.ts': ['../worker/check.worker.ts', '../worker/fold.worker.ts'],
  'src/app/holesview.ts': ['../worker/check.worker.ts'],
  // 627차: 움직일 때의 호스 — 받지 못하면 그 칸의 오류 줄
  'src/app/hosemoveview.ts': ['../worker/hose.worker.ts'],
  // 626차: 호스와 케이블 — 받지 못하면 그 묶음의 오류 줄
  'src/app/hoseview.ts': ['../worker/hose.worker.ts'],
  // 598차: 검사표 — 부품을 읽는 투영도 워커를 받지 못하면 묶음의 오류 줄, 저장할 때면 알림
  'src/app/inspectview.ts': ['../worker/project.worker.ts'],
  // 610차: 들어 올릴 때의 구멍 찾기 — 받지 못하면 그 묶음에 까닭
  'src/app/liftview.ts': ['../worker/check.worker.ts'],
  // 621차: 이어 움직이는 동안 걸리는 데 — 받지 못하면 그 칸의 오류 줄과 「걸리는 데 다시 찾기」
  'src/app/linkview.ts': ['../worker/move.worker.ts'],
  // 617차: 전에 만든 부품을 찾는 셈 — 받지 못하면 그 묶음에 까닭
  'src/app/madeview.ts': ['../worker/made.worker.ts'],
  // 604차: 깎기 표 — 받지 못하면 묶음의 오류 줄(다시 누르면 처음부터)
  'src/app/millview.ts': ['../worker/mill.worker.ts'],
  // 605차: 앞 판의 깎는 방향 — 받지 못하면 그 칸에 까닭
  'src/app/millwas.ts': ['../worker/mill.worker.ts'],
  // 596차: 두께와 구배 — 받지 못하면 묶음의 오류 줄과 「다시 재기」
  'src/app/moldview.ts': ['../worker/mold.worker.ts'],
  // 597차: 움직여 보기 — 걸리는 데를 찾는 워커를 받지 못하면 묶음의 오류 줄과 「다시 찾기」, 끼움의 축을 찾는 워커를 받지 못하면 그 축이 목록에 없을 뿐이다
  'src/app/moveview.ts': ['../worker/check.worker.ts', '../worker/move.worker.ts'],
  // 606차: 원판에 앉히기 — 받지 못하면 대화 상자에 까닭
  'src/app/nestview.ts': ['../worker/check.worker.ts', '../worker/nest.worker.ts'],
  // 605차: 3D 프린트 표 — 받지 못하면 틀(findgroup.ts)이 까닭을 적는다
  // 614차: 상자에 담기의 셈 — 받지 못하면 그 묶음에 까닭
  'src/app/packview.ts': ['../worker/pack.worker.ts'],
  // 619차: 손이 끼일 데 — 받지 못하면 그 칸에 까닭
  'src/app/pinchview.ts': ['../worker/pinch.worker.ts'],
  'src/app/printview.ts': ['../worker/print.worker.ts'],
  // 562차: 투영도 DXF — 받지 못하면 알림과 「다시 시도」
  'src/app/projectrun.ts': ['../worker/project.worker.ts'],
  // 616차: 빼는 차례의 셈 — 받지 못하면 그 묶음에 까닭
  'src/app/pullview.ts': ['../worker/pull.worker.ts'],
  // 592차: 가공 견적 — 받지 못하면 대화 상자에 까닭(다시 열면 처음부터)
  'src/app/quoteview.ts': ['../worker/check.worker.ts'],
  // 595차: 앞 판과 견주기(부품 도면 · 견적의 창) — 받지 못하면 그 칸에 까닭(다시 고르면 처음부터)
  'src/app/revise.ts': ['../worker/compare.worker.ts'],
  // 625차: 정보를 지운 STEP — 받지 못하면 대화 상자에 까닭(단추를 다시 누르면 처음부터)
  'src/app/scrubview.ts': ['../worker/compare.worker.ts'],
  // 590차: 부품 도면 한 벌 — 받지 못하면 그리기를 그치고 대화 상자에 까닭(단추를 다시 누르면 처음부터)
  'src/app/setjob.ts': ['../worker/project.worker.ts', '../worker/check.worker.ts'],
  // 587차: 조립 차례 — 받지 못하면 목록에 까닭과 「다시 시도」, 알림에도
  'src/app/steporder.ts': ['../worker/check.worker.ts'],
  // 589차: 고른 부품의 STEP 저장 — 받지 못하면 대화 상자에 까닭(단추를 다시 누르면 처음부터)
  'src/app/stepsave.ts': ['../worker/compare.worker.ts'],
  // 611차: 용접 토치 — 받지 못하면 그 칸에 까닭
  'src/app/torchview.ts': ['../worker/torch.worker.ts'],
  // 582차: 조립한 방향으로 떼는 셈 — 받지 못하면 알림과 「다시 시도」
  'src/app/unmakerun.ts': ['../worker/check.worker.ts'],
  // 604차: 앞 판의 이음 찾기 — 받지 못하면 그 칸에 까닭
  'src/app/weldwas.ts': ['../worker/check.worker.ts'],
  // 609차: 조일 공구 — 받지 못하면 그 칸에 까닭
  'src/app/wrenchview.ts': ['../worker/wrench.worker.ts'],
};
/** 받지 못할 때의 길(자리마다 — 표에 든 원문이 있어야): 알림과 다시 시도·약속 비우기·조용히 미리 받기 */
const FAIL_PATHS: [file: string, text: string][] = [
  ['src/app/app.ts', "throw new ChunkGone('예제 모형을 받지 못했습니다.', { cause: e });"],
  ['src/app/app.ts', "void Promise.all([import('./export'), import('./selink'), this.loadExplode()]).catch(() => {});"],
  ['src/app/app.ts', "return import('./export').catch(this.fail('내보내기 기능을 받지 못했습니다.', retry));"],
  ['src/app/app.ts', "return import('./selink').catch(this.fail('보기 링크 기능을 받지 못했습니다.', retry));"],
  // 공유용 HTML로 저장(sharehtml): 받지 못하면 알림과 「다시 시도」(그 명령을 처음부터 — 내보내기 조각과 같은 꼴)
  ['src/app/app.ts', "await import('opencad-site-kit/share-html').catch(this.fail('공유용 HTML 기능을 받지 못했습니다.', () => this.saveShareHtml()));"],
  // 위챗 알림(wechat): 보태는 안내 띠라 받지 못하면 조용히 둔다(하던 일과 상관없음 — 다음 언어 바꿈·새로 고침에 다시 받는다)
  ['src/app/app.ts', "const m = await import('opencad-site-kit/wechat').catch(() => null);"],
  ['src/app/app.ts', 'this.explodeLoad = null;'],
  ['src/app/app.ts', "throw new ChunkGone('3D 보기를 받지 못했습니다. 인터넷 연결을 확인한 뒤 다시 여십시오.', { cause: e });"],
  ['src/app/app.ts', "if (gone) this.fail('간섭 검사 기능을 받지 못했습니다.', () => this.runInterference())(gone);"],
  ['src/app/app.ts', "lost: (e, again) => this.fail('떼는 차례를 찾는 기능을 받지 못했습니다.', again)(e)"],
  ['src/app/app.ts', "this.fail('투영도 기능을 받지 못했습니다.', again)(e)"],
  ['src/app/projectmenu.ts', "const m = await import('./flatview').catch(app.fail('전개도 기능을 받지 못했습니다.', () => void (app.doc === d && showFlat(app))));"],
  ['src/app/projectmenu.ts', "const m = await import('./nestview').catch(app.fail('원판에 앉히는 기능을 받지 못했습니다.', () => void (app.doc === d && showNest(app))));"],
  ['src/app/nestview.ts', "'원판에 앉히는 기능을 받지 못했습니다. 새로 고친 뒤 다시 여십시오.'"],
  ['src/app/projectmenu.ts', "const m = await import('./foldview').catch(app.fail('접는 차례 기능을 받지 못했습니다.', () => void (app.doc === d && showFold(app))));"],
  ['src/app/foldview.ts', "'접는 차례 기능을 받지 못했습니다. 새로 고친 뒤 다시 여십시오.'"],
  ['src/app/projectmenu.ts', "const m = await import('./drillview').catch(app.fail('드릴 프로그램 기능을 받지 못했습니다.', () => void (app.doc === d && showDrill(app))));"],
  ['src/app/drillview.ts', "'드릴 프로그램 기능을 받지 못했습니다. 새로 고친 뒤 다시 여십시오.'"],
  ['src/app/projectmenu.ts', "const m = await import('./stepsave').catch(app.fail('저장 기능을 받지 못했습니다.', () => void (app.doc === d && showStepSave(app))));"],
  ['src/app/projectmenu.ts', "const m = await import('./scrubview').catch(app.fail('정보를 지우는 기능을 받지 못했습니다.', () => void (app.doc === d && showScrub(app))));"],
  ['src/app/scrubview.ts', "gone) : '정보를 지우는 기능을 받지 못했습니다.', what);"],
  ['src/app/projectmenu.ts', "const m = await import('./drawset').catch(app.fail('부품 도면 기능을 받지 못했습니다.', () => void (app.doc === d && showSet(app))));"],
  ['src/app/projectmenu.ts', "const m = await import('./quoteview').catch(app.fail('가공 견적 기능을 받지 못했습니다.', () => void (app.doc === d && showQuote(app))));"],
  ['src/app/quoteview.ts', "else end(() => on.fail('가공 견적 기능을 받지 못했습니다. 새로 고친 뒤 다시 여십시오.'));"],
  ['src/app/moldtool.ts', "void import('./moldview').catch(host.fail?.('두께와 구배 기능을 받지 못했습니다.', open))"],
  ['src/app/moldview.ts', "const again = host.fail?.('두께와 구배 저장 기능을 받지 못했습니다.', () => this.save(what));"],
  ['src/app/moldview.ts', "'두께와 구배 기능을 받지 못했습니다. 새로 고친 뒤 다시 누르십시오.'"],
  ['src/app/movetool.ts', '.catch(host.fail?.(NO_KIT, open))'],
  ['src/app/movetool.ts', '.catch(host.fail?.(NO_KIT, again))'],
  ['src/app/stacktool.ts', "void import('./stackview').catch(host.fail?.('공차 쌓기 기능을 받지 못했습니다.', open))"],
  ['src/app/packtool.ts', "void import('./packview').catch(host.fail?.('상자에 담기 기능을 받지 못했습니다.', open))"],
  ['src/app/packview.ts', "void import('./packpaper').catch(host.fail?.('상자에 담기의 저장 기능을 받지 못했습니다.', () => this.save(what)))"],
  ['src/app/packview.ts', "'상자에 담기 기능을 받지 못했습니다. 새로 고친 뒤 다시 누르십시오.'"],
  ['src/app/coattool.ts', "void import('./coatview').catch(host.fail?.('칠할 넓이를 셈하는 기능을 받지 못했습니다.', open))"],
  ['src/app/coatview.ts', "void import('./coatpaper').catch(host.fail?.('칠할 넓이의 저장 기능을 받지 못했습니다.', () => this.save(what)))"],
  ['src/app/coatview.ts', "'칠할 넓이를 셈하는 기능을 받지 못했습니다. 새로 고친 뒤 다시 누르십시오.'"],
  ['src/app/pulltool.ts', "void import('./pullview').catch(host.fail?.('빼는 차례를 셈하는 기능을 받지 못했습니다.', open))"],
  ['src/app/pullview.ts', "void import('./pullpaper').catch(host.fail?.('빼는 차례의 저장 기능을 받지 못했습니다.', () => this.save(what)))"],
  ['src/app/pullview.ts', "'빼는 차례를 셈하는 기능을 받지 못했습니다. 새로 고친 뒤 다시 누르십시오.'"],
  ['src/app/madetool.ts', "void import('./madeview').catch(host.fail?.('전에 만든 부품을 찾는 기능을 받지 못했습니다.', open))"],
  ['src/app/madeview.ts', "void import('./madepaper').catch(host.fail?.('전에 만든 부품의 저장 기능을 받지 못했습니다.', () => this.save(what)))"],
  ['src/app/madeview.ts', "'전에 만든 부품을 찾는 기능을 받지 못했습니다. 새로 고친 뒤 다시 누르십시오.'"],
  ['src/app/draintool.ts', "void import('./drainview').catch(host.fail?.('액이 고이는 데를 보는 기능을 받지 못했습니다.', open))"],
  ['src/app/drainview.ts', "void import('./drainpaper').catch(host.fail?.('액이 고이는 데의 저장 기능을 받지 못했습니다.', () => this.save(what)))"],
  ['src/app/drainview.ts', "'액이 고이는 데를 보는 기능을 받지 못했습니다. 새로 고친 뒤 다시 누르십시오.'"],
  ['src/app/hosetool.ts', "void import('./hoseview').catch(host.fail?.('호스와 케이블 기능을 받지 못했습니다.', open))"],
  ['src/app/hoseview.ts', "void import('./hosepaper').catch(host.fail?.('호스와 케이블의 저장 기능을 받지 못했습니다.', () => this.save(what)))"],
  ['src/app/hoseview.ts', "'호스와 케이블 기능을 받지 못했습니다. 새로 고친 뒤 다시 누르십시오.'"],
  ['src/app/hosemoveview.ts', "'호스와 케이블 기능을 받지 못했습니다. 새로 고친 뒤 다시 누르십시오.'"],
  ['src/app/lifttool.ts', "void import('./liftview').catch(host.fail?.('들어 올릴 때의 기능을 받지 못했습니다.', open))"],
  ['src/app/liftview.ts', "void import('./liftpaper').catch(host.fail?.('들어 올릴 때의 저장 기능을 받지 못했습니다.', () => this.save(what)))"],
  ['src/app/liftview.ts', "'들어 올릴 때의 기능을 받지 못했습니다. 새로 고친 뒤 다시 누르십시오.'"],
  ['src/app/stackview.ts', "void import('./stackpaper').catch(host.fail?.('공차 쌓기 저장 기능을 받지 못했습니다.', () => this.save(what)))"],
  ['src/app/inspecttool.ts', "void import('./inspectview').catch(host.fail?.('검사표 기능을 받지 못했습니다.', open))"],
  ['src/app/inspectview.ts', ".catch(this.host.fail?.('검사표 저장 기능을 받지 못했습니다.', again));"],
  ['src/app/inspectview.ts', "[e instanceof Event ? '검사표 저장 기능을 받지 못했습니다.'"],
  ['src/app/moveview.ts', "'움직여 보기 기능을 받지 못했습니다. 새로 고친 뒤 다시 누르십시오.'"],
  ['src/app/gearview.ts', "void import('./gearpane').catch(host.fail?.('기어의 이 기능을 받지 못했습니다.', load))"],
  ['src/app/gearview.ts', "const again = host.fail?.('기어의 이 저장 기능을 받지 못했습니다.', save(what));"],
  ['src/app/gearview.ts', "'기어의 이 기능을 받지 못했습니다. 새로 고친 뒤 다시 누르십시오.'"],
  ['src/app/oringview.ts', "void import('./oringpane').catch(host.fail?.('O링 자리 기능을 받지 못했습니다.', load))"],
  ['src/app/oringview.ts', "const again = host.fail?.('O링 자리 저장 기능을 받지 못했습니다.', save(what));"],
  ['src/app/oringview.ts', "'O링 자리 기능을 받지 못했습니다. 새로 고친 뒤 다시 누르십시오.'"],
  ['src/app/bendview.ts', "const again = host.fail?.('벤딩 표 저장 기능을 받지 못했습니다.', save(what));"],
  ['src/app/bendview.ts', "'벤딩 표 기능을 받지 못했습니다. 새로 고친 뒤 다시 누르십시오.'"],
  ['src/app/bendview.ts', "const again = host.fail?.('견주기 기능을 받지 못했습니다.', past);"],
  ['src/app/moveview.ts', "const again = host.fail?.('CSV 저장 기능을 받지 못했습니다.', () => this.save());"],
  ['src/app/moveview.ts', ".catch(host.fail?.('손이 끼일 데를 보는 기능을 받지 못했습니다.', () => this.openPinch()))"],
  ['src/app/moveview.ts', ".catch(host.fail?.('이어 움직이기 기능을 받지 못했습니다.', () => this.openLinks()))"],
  ['src/app/linkview.ts', "'움직여 보기 기능을 받지 못했습니다. 새로 고친 뒤 다시 누르십시오.'"],
  ['src/app/linkview.ts', "void import('./linkpaper').catch(host.fail?.('이어 움직이기의 저장 기능을 받지 못했습니다.', () => this.save(what)))"],
  ['src/app/pinchview.ts', "void import('./pinchpaper').catch(host.fail?.('손이 끼일 데의 저장 기능을 받지 못했습니다.', () => this.save(what)))"],
  ['src/app/pinchview.ts', "'손이 끼일 데를 보는 기능을 받지 못했습니다. 새로 고친 뒤 다시 누르십시오.'"],
  ['src/app/panelview.ts', "const again = host.fail?.('CSV 저장 기능을 받지 못했습니다.', save);"],
  ['src/app/weldview.ts', "const retry = host.fail?.('견주기 기능을 받지 못했습니다.', past);"],
  ['src/app/millview.ts', "const retry = host.fail?.('견주기 기능을 받지 못했습니다.', past);"],
  ['src/app/printview.ts', "const retry = host.fail?.('3D 프린트 표 저장 기능을 받지 못했습니다.', save(what));"],
  ['src/app/printview.ts', "'3D 프린트 표 기능을 받지 못했습니다. 새로 고친 뒤 다시 누르십시오.'"],
  ['src/app/millview.ts', "const retry = host.fail?.('깎기 표 저장 기능을 받지 못했습니다.', save(what));"],
  ['src/app/millview.ts', "'깎기 표 기능을 받지 못했습니다. 새로 고친 뒤 다시 누르십시오.'"],
  ['src/app/weldview.ts', "const retry = host.fail?.('용접 표 저장 기능을 받지 못했습니다.', save(what));"],
  ['src/app/weldview.ts', "'용접 표 기능을 받지 못했습니다. 새로 고친 뒤 다시 누르십시오.'"],
  ['src/app/fitsview.ts', "const again = host.fail?.('끼움 표 저장 기능을 받지 못했습니다.', save(what));"],
  ['src/app/fitsview.ts', "'끼움 표 기능을 받지 못했습니다. 새로 고친 뒤 다시 누르십시오.'"],
  ['src/app/fastview.ts', "const again = host.fail?.('체결 부품 표 저장 기능을 받지 못했습니다.', save(what));"],
  ['src/app/fastview.ts', "'체결 부품 표 기능을 받지 못했습니다. 새로 고친 뒤 다시 누르십시오.'"],
  ['src/app/fastview.ts', "const again = host.fail?.('조일 공구 기능을 받지 못했습니다.', reach);"],
  ['src/app/fastview.ts', "const again = host.fail?.('볼트 종류 줄이기 기능을 받지 못했습니다.', fewer);"],
  ['src/app/boltlenview.ts', "const again = host.fail?.('체결 부품 표 저장 기능을 받지 못했습니다.', save);"],
  ['src/app/boltlenview.ts', "'볼트 종류 줄이기 기능을 받지 못했습니다. 새로 고친 뒤 다시 누르십시오.'"],
  ['src/app/wrenchview.ts', "const again = host.fail?.('체결 부품 표 저장 기능을 받지 못했습니다.', () => this.save());"],
  ['src/app/weldview.ts', "const retry = host.fail?.('용접 토치 기능을 받지 못했습니다.', reach);"],
  ['src/app/torchview.ts', "const again = host.fail?.('용접 토치 저장 기능을 받지 못했습니다.', () => this.save(what));"],
  ['src/app/torchview.ts', "'용접 토치 기능을 받지 못했습니다. 새로 고친 뒤 다시 누르십시오.'"],
  ['src/app/wrenchview.ts', "'조일 공구 기능을 받지 못했습니다. 새로 고친 뒤 다시 누르십시오.'"],
  ['src/app/findgroup.ts', "finish({ error: 'message' in ev ? (ev.message ? failReason(ev.message) : gone) : kind.missing });"],
  ['src/app/drawset.ts', "e instanceof Event ? ['부품 도면 기능을 받지 못했습니다.']"],
  ['src/app/app.ts', "const m = await import('./compareview').catch(this.fail('견주기 기능을 받지 못했습니다.', () => void (this.doc === d && this.compare(file))));"],
  ['src/app/app.ts', "const again = this.fail('조립 차례를 받지 못했습니다.', () => void (this.doc === d && this.showSteps()));"],
  ['src/app/compareview.ts', "return host.fail('견주기 기능을 받지 못했습니다.', () => host.doc === d && host.compare(this.file))(e);"],
  ['src/app/compareview.ts', "await import('./comparepaper').catch(host.fail('견주기 기능을 받지 못했습니다.', () => host.doc === d && !this.abort.signal.aborted && this.paper()));"],
  ['src/app/core.ts', 'if (pending === p) pending = null;'],
  ['src/app/core.ts', 'if (tangents === p) tangents = null;'],
  ['src/app/i18n.ts', 'try { await loadLanguage(next); } catch (e) { fail(e, next); return; }'],
  // 448차: 받지 못한 언어 코드를 「다시 시도」 기억 열쇠로(langretry448)
  ['src/app/main.ts', "app.fail('고른 언어를 받지 못했습니다.', retry, code)(e)"],
  ['src/app/client.ts', "new ChunkGone('파일 해석 기능을 받지 못했습니다.')"],
  // STEP STL 변환 쪽: 변환기를 받지 못하면 그 파일은 「변환 기능을 받지 못했습니다…」로 끝나고 약속을 비워 다음 파일에서 다시 받는다
  ['src/convert/page.ts', 'ready = undefined;\n          throw new MakerGone(e);'],
];

/** 받는 이름 → 빌드 결과 이름 머리(./export → export, ../worker/parse.worker.ts → parse.worker, …/en.json → en) */
const chunkOf = (spec: string): string => spec.split('/').pop()!.replace(/\.(?:ts|json)$/, '');

describe('310차 1부 소스 글: 늦게 받는 조각 자리와 미리 담기 규칙', () => {
  it('(나) import()·워커 자리 표가 src와 같고, 자리마다 받지 못할 때의 길(알림과 다시 시도·약속 비우기·조용한 미리 받기)이 있다 — 새 자리면 표와 길을 정해야 통과', () => {
    const bad: string[] = [];
    const dyn: Record<string, string[]> = {};
    const wrk: Record<string, string[]> = {};
    for (const f of tsFiles('src')) {
      const t = codeOf(read(f));
      const d = [...t.matchAll(/(?<!typeof )\bimport\(\s*'([^']+)'\s*\)/g)].map((m) => m[1]!);
      const w = [...t.matchAll(/new Worker\(new URL\('([^']+)'/g)].map((m) => m[1]!);
      if (d.length) dyn[f] = d;
      if (w.length) wrk[f] = w;
    }
    if (JSON.stringify(dyn) !== JSON.stringify(DYNAMIC)) bad.push(`import() 자리: ${JSON.stringify(dyn)}`);
    if (JSON.stringify(wrk) !== JSON.stringify(WORKERS)) bad.push(`워커 자리: ${JSON.stringify(wrk)}`);
    for (const [f, s] of FAIL_PATHS) if (!read(f).includes(s)) bad.push(`${f}: 받지 못할 때의 길 없음 — ${s}`);
    // 끊김을 가리는 곳은 받지 못한 조각 알림 한 곳(dom.ts)뿐, 다시 받기는 누를 때(listeners252). 371차: online 듣개는 앱 한 곳(app.ts — 연결이 돌아오면 끊김 덧붙임만
    // 떼고 다시 받지 않음, online371), offline 듣개 0
    const reads = tsFiles('src').filter((f) => /navigator\.onLine/.test(codeOf(read(f))));
    if (JSON.stringify(reads) !== JSON.stringify(['src/app/dom.ts'])) bad.push(`navigator.onLine 읽는 파일: ${JSON.stringify(reads)}`);
    const ears = tsFiles('src').flatMap((f) => [...read(f).matchAll(/addEventListener\(\s*'(online|offline)'/g)].map((m) => `${f} ${m[1]}`));
    if (JSON.stringify(ears) !== JSON.stringify(['src/app/app.ts online'])) bad.push(`online·offline 듣개: ${ears.join(', ')}`);
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('(가)(나) 미리 담기: offline 설정은 판 이름·본문만(거르개·쓸 때만 받기·따로 판 폴더 없음) — 기본 규칙으로 늦게 받는 조각·워커·사전 넷·첫 화면 JS·CSS·페이지 다섯·아이콘·manifest가 모두 든다(빠지는 것은 맵·sw.js·사이트맵·.nojekyll·공유 그림뿐)', () => {
    const bad: string[] = [];
    if (JSON.stringify(Object.keys(offline).sort()) !== JSON.stringify(['source', 'version'])) bad.push(`offline 설정 열쇠: ${Object.keys(offline).join(', ')} — 미리 담기 규칙이 바뀌면 이 표와 담는 바이트를 다시`);
    const langs = readdirSync(join(ROOT, 'site/locales')).map((f) => f.replace(/\.json$/, '')).sort();
    // 빌드가 만드는 꼴의 dist 목록(이름 지문은 가짜): 조각·워커·사전은 표 자리 이름, 코어가 나눠 받는 조각(mergegl·pickpreview)과 함께 쓰는 조각(camera·filename)
    const chunks = [...new Set([...Object.values(DYNAMIC).flat(), ...Object.values(WORKERS).flat()].map(chunkOf)).add('index').add('mergegl').add('pickpreview').add('camera').add('filename')];
    const assets = chunks.flatMap((c) => [`assets/${c}-Ab12Cd34.js`, `assets/${c}-Ab12Cd34.js.map`]).concat('assets/index-Ef56Gh78.css');
    const pub = readdirSync(join(ROOT, 'public'));
    const files = [...assets, ...pub, 'index.html', ...langs.flatMap((l) => [`${l}/index.html`, `${l}/manifest.webmanifest`]), 'sw.js', 'sitemap.xml'].sort();
    const v = serviceWorkerValues(files, () => '', offline);
    const pre = new Set(v.precache);
    const left = files.filter((f) => !v.files.includes(f));
    const want = [...assets.filter((a) => a.endsWith('.map')), '.nojekyll', 'og-opencad.jpg', 'sitemap.xml', 'sw.js'].sort();
    if (JSON.stringify(left.sort()) !== JSON.stringify(want)) bad.push(`미리 담기 밖: ${JSON.stringify(left)}`);
    for (const a of assets.filter((x) => !x.endsWith('.map'))) if (!pre.has(a)) bad.push(`조각이 미리 담기 밖: ${a}`);
    for (const p of ['./', ...langs.map((l) => `${l}/`), 'manifest.webmanifest', ...langs.map((l) => `${l}/manifest.webmanifest`)]) if (!pre.has(p)) bad.push(`페이지·manifest가 미리 담기 밖: ${p}`);
    // 첫 화면이 부르는 아이콘(index.html)과 홈 화면 아이콘(manifest icons)
    const index = read('index.html');
    const manifest = JSON.parse(read('public/manifest.webmanifest')) as { icons?: { src: string }[] };
    const icons = [...index.matchAll(/<link rel="(?:icon|apple-touch-icon|manifest)"[^>]*href="\.\/([^"]+)"/g)].map((m) => m[1]!).concat((manifest.icons ?? []).map((i) => i.src.replace(/^\.\//, '')));
    if (icons.length < 4) bad.push(`(시험 차림) 아이콘 ${icons.length}개만 찾음`);
    for (const i of icons) if (!pre.has(i)) bad.push(`아이콘·manifest가 미리 담기 밖: ${i}`);
    // 첫 화면 글꼴·그림 주소는 스타일시트에 없다(시스템 글꼴) — 생기면 미리 담기를 다시 볼 것
    if (/@font-face|url\(/.test(read('src/app/styles.css').replace(/\/\*[\s\S]*?\*\//g, ''))) bad.push('styles.css에 @font-face·url( — 미리 담기에 드는지 볼 것');
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('(가)(바) 서비스 워커 본문: 미리 담은 것·빌드 결과는 담은 것 먼저, 이동은 네트워크 먼저·안 되면 담은 쪽(경로 → 앱 뿌리), 옛 판 캐시는 이 앱 것만 지움(301차 그대로)', () => {
    const sw = serviceWorkerSource({ version: 'v310', urls: ['./', 'assets/index-a.js'] });
    const bad: string[] = [];
    for (const s of [
      "if (!PRECACHE_PATHS.has(url.pathname) && !rel.startsWith('assets/')) return;",
      "caches.match(req, { ignoreSearch: url.pathname.endsWith('.webmanifest') }).then(",
      ".catch(() => caches.match(new Request(url.origin + url.pathname)).then((hit) => hit || caches.match(new URL('./', self.registration.scope).href)).then((hit) => hit || Response.error())),",
      "keys.filter((k) => k.startsWith('opencad-step-') && k !== CACHE)",
      'thisVersion(html) && caches.open(CACHE)',
    ])
      if (!sw.includes(s)) bad.push(`sw 본문에 없음: ${s}`);
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('(나)(마) 끊긴 때의 받지 못한 조각 알림(dom.ts 한 곳): 「새로 고침」 대신 다시 시도(있으면)와 「연결되면 다시」 덧붙임 — 새 원문은 네 사전에 한글 없는 값으로, 같은 언어의 다른 값과 겹치지 않음', () => {
    const bad: string[] = [];
    const dom = read('src/app/dom.ts');
    for (const s of [`export const OFFLINE_NOTE = '${NOTE}';`, 'const off = navigator.onLine === false;', "off && !msg.includes('연결') ? OFFLINE_NOTE : undefined"]) if (!dom.includes(s)) bad.push(`dom.ts에 없음: ${s}`);
    for (const l of ['en', 'ja', 'zh-CN', 'de']) {
      const cat = JSON.parse(read(`site/locales/${l}.json`)) as Record<string, string>;
      const t = translate(NOTE, l);
      if (!cat[NOTE] || t === NOTE || /[가-힣]/.test(t)) bad.push(`${l}: ${NOTE} → ${cat[NOTE]}`);
      const twins = Object.keys(cat).filter((k) => k !== NOTE && cat[NOTE] && cat[k] === cat[NOTE]);
      if (twins.length) bad.push(`${l}: 새 원문 값이 다른 원문과 같음 — ${twins.join(' / ')}`);
    }
    expect(bad, bad.join('\n')).toEqual([]);
  });
});

// ───────────────────────── 2부: dom.ts loadFailed ─────────────────────────

describe('310차 2부: 받지 못한 조각 알림(dom.ts loadFailed) — 끊긴 때와 연결된 뒤', () => {
  // 다시 시도를 누른 글은 dom.ts 모듈 안에 기억한다 — 3부 실제 앱이 같은 모듈을 쓰므로 모듈을 새로 받지 않고(vi.resetModules 없음) 시험마다 다른 글을 쓴다
  const dom: Dom = domNow;
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    document.body.replaceChildren();
    net.online = true;
  });

  /** 앱 알림 칸 꼴(같은 글 알림 하나 — pushToast): 알림마다 [글, 덧붙임, 단추] */
  function harness() {
    const box = dom.h('div');
    document.body.append(box);
    const reload = vi.fn();
    const show = (msg: string, action?: Act, note?: string): (() => void) => {
      const act = action ? dom.h('button', { type: 'button', class: 'toast-act' }, action.label) : null;
      const close = dom.pushToast(box, dom.h('div', { class: 'toast warn', role: 'status', 'data-msg': msg, 'data-note': note }, dom.h('span', {}, ...(note ? [msg, ' ', note] : [msg])), act), 3);
      act?.addEventListener('click', () => {
        close();
        action!.run();
      });
      return close;
    };
    const shown = (): [string | undefined, string | null, string | null][] =>
      [...box.children].map((t) => [(t as HTMLElement).dataset.msg, (t as HTMLElement).dataset.note ?? null, t.querySelector('.toast-act')?.textContent ?? null]);
    const press = (): void => (box.querySelector('.toast-act') as HTMLButtonElement | null)?.click();
    return { show, shown, press, reload };
  }

  it('끊긴 때: 다시 열 길이 있으면 「다시 시도」+덧붙임(거듭 받지 못해도 알림 하나, 끊긴 동안 누르면 또 「다시 시도」 — 새로 고침 0), 연결된 뒤 누르면 다시 받는다 · 연결된 뒤 또 못 받으면 225차대로 「새로 고침」', () => {
    const bad: string[] = [];
    const { show, shown, press, reload } = harness();
    let retries = 0;
    // 앱 명령 꼴: 받지 못하면 알림, 다시 시도는 그 명령을 처음부터(연결돼 있으면 받는다)
    const command = (msg: string, okOnline: boolean): undefined => (net.online && okOnline ? undefined : dom.loadFailed(new TypeError(REASON), msg, () => (retries++, command(msg, okOnline)), show, reload));
    net.online = false;
    command(EXPORT, true);
    command(EXPORT, true);
    if (JSON.stringify(shown()) !== JSON.stringify([[EXPORT, NOTE, RETRY]])) bad.push(`끊김 — 처음·거듭: ${JSON.stringify(shown())}`);
    press();
    press();
    if (JSON.stringify(shown()) !== JSON.stringify([[EXPORT, NOTE, RETRY]]) || retries !== 2) bad.push(`끊긴 동안 다시 시도 두 번: ${JSON.stringify(shown())} · 다시 시도 ${retries}번`);
    net.online = true;
    press();
    if (shown().length || retries !== 3) bad.push(`연결된 뒤 다시 시도: 남은 알림 ${JSON.stringify(shown())} · 다시 시도 ${retries}번(받아야 알림 없음)`);
    // 다른 글: 끊긴 동안 누른 뒤 연결됐는데 또 받지 못함(모듈 지도가 실패를 기억 — 225차) → 그 다시 시도는 누른 글로 쳐 「새로 고침」
    net.online = false;
    command(SELINK, false);
    press();
    if (JSON.stringify(shown()) !== JSON.stringify([[SELINK, NOTE, RETRY]])) bad.push(`끊긴 동안 누른 뒤: ${JSON.stringify(shown())}`);
    net.online = true;
    press();
    if (JSON.stringify(shown()) !== JSON.stringify([[SELINK, null, RELOAD]])) bad.push(`연결된 뒤 누르고 또 받지 못함: ${JSON.stringify(shown())}`);
    if (reload.mock.calls.length) bad.push(`끊긴 동안 새로 고침 ${reload.mock.calls.length}번`);
    press();
    if (reload.mock.calls.length !== 1) bad.push(`연결된 뒤 「새로 고침」을 눌러 다시 읽기 ${reload.mock.calls.length}번`);
    expect([bad, uncaught], bad.join('\n')).toEqual([[], []]);
  });

  it('끊긴 때 다시 열 길이 없으면(고른·끌어 놓은·연결 프로그램 파일) 단추 없이 덧붙임만 — 글에 연결 안내가 이미 있으면(3D 보기) 덧붙이지 않는다 · 온라인은 225·301차 그대로(처음부터 새로 고침, 덧붙임 0)', () => {
    const bad: string[] = [];
    const { show, shown, reload } = harness();
    const picked = `${isolateText('picked.stp')}: 파일을 열지 못했습니다. ${PARSE_GONE}`;
    const viewer = `${isolateText('picked.stp')}: 파일을 열지 못했습니다. ${VIEWER_GONE}`;
    net.online = false;
    dom.loadFailed(new TypeError(REASON), picked, undefined, show, reload);
    dom.loadFailed(new TypeError(REASON), viewer, undefined, show, reload);
    if (JSON.stringify(shown()) !== JSON.stringify([[picked, NOTE, null], [viewer, null, null]])) bad.push(`끊김 — 다시 열 길 없음: ${JSON.stringify(shown())}`);
    // 같은 글이 또(끊긴 채 다시 고름) — 앞 알림을 떼고 하나
    dom.loadFailed(new TypeError(REASON), picked, undefined, show, reload);
    if (shown().filter(([m]) => m === picked).length !== 1) bad.push(`같은 글 알림 ${shown().filter(([m]) => m === picked).length}개`);
    document.body.replaceChildren();
    const on = harness();
    net.online = true;
    dom.loadFailed(new TypeError(REASON), picked, undefined, on.show, on.reload);
    if (JSON.stringify(on.shown()) !== JSON.stringify([[picked, null, RELOAD]])) bad.push(`온라인 — 다시 열 길 없음: ${JSON.stringify(on.shown())}`);
    if (reload.mock.calls.length || on.reload.mock.calls.length) bad.push('누르지 않았는데 다시 읽음');
    expect([bad, uncaught], bad.join('\n')).toEqual([[], []]);
  });
});

// ───────────────────────── 3부: 실제 앱 ─────────────────────────

const SAMPLE = new TextEncoder().encode(sampleStepText());
const PARSE = 'opencad-step-parse';
const CHECK = 'opencad-step-check';
/** 끝나야 하는 상한(ms) */
const LIMIT_MS = 5_000;
/** 받지 못하는 워커 이름(이 이름으로 만든 워커는 스크립트를 받지 못한다 — swupdate301 꼴) */
const gone = new Set<string>();
/** 워커를 만든 수(이름마다 — 다시 누르면 다시 받는지) */
const made = new Map<string, number>();

class FakeWorker {
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  private readonly dead: boolean;
  private terminated = false;
  constructor(_url: unknown, opts?: { name?: string }) {
    const name = opts?.name ?? '';
    made.set(name, (made.get(name) ?? 0) + 1);
    this.dead = gone.has(name);
    // 브라우저: 워커 스크립트를 받지 못하면 ErrorEvent가 아닌 Event('error')를 워커 객체에 쏜다(까닭 글 없음)
    if (this.dead) setTimeout(() => this.onerror?.(new Event('error', { cancelable: true })), 0);
  }
  postMessage(m: { id: number; type: string; name?: string; bytes?: ArrayBuffer; options?: ParseOptions }): void {
    if (this.dead || m.type === 'interference') return;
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

/** 앱이 쓰는 꼴만 가진 파일(jsdom File에는 arrayBuffer가 없다 — 253·309차와 같음) */
function fileOf(name: string, bytes: Uint8Array = SAMPLE): File {
  return {
    name,
    size: bytes.length,
    type: '',
    lastModified: 0,
    arrayBuffer: async () => bytes.slice().buffer,
    slice: (s?: number, e?: number) => ({ arrayBuffer: async () => bytes.slice(s, e).buffer }),
  } as unknown as File;
}

/** 앱 안쪽(시험에서만 읽는다) */
interface Inner {
  client: { dispose(): void };
  busyEl: HTMLElement;
}
type LaunchParams = { files?: { getFile(): Promise<File> }[]; targetURL?: string };

describe('310차 3부 실제 앱: 끊긴 채(onLine 거짓·받기 거절) 로컬 파일 열기와 받지 못한 조각', () => {
  let root: HTMLElement;
  let app: StepApp;
  let inner: Inner;
  let unlocalize: (() => void) | null = null;
  let reloads = 0;
  let consumer: ((p: LaunchParams) => void) | null = null;
  const keep = {
    worker: g.Worker,
    getContext: HTMLCanvasElement.prototype.getContext,
    rect: Element.prototype.getBoundingClientRect,
    ro: g.ResizeObserver,
    mm: g.matchMedia,
    lq: Object.getOwnPropertyDescriptor(globalThis, 'launchQueue'),
    href: location.href,
  };

  beforeAll(async () => {
    fast = fastApp();
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(standalone309와 같은 목록)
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
    g.matchMedia = () => ({ matches: false, media: '', onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => true });
    Object.defineProperty(globalThis, 'launchQueue', { configurable: true, writable: true, value: { setConsumer: (fn: (p: LaunchParams) => void) => void (consumer = fn) } });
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
    vi.restoreAllMocks();
    vi.spyOn(domNow.page, 'reload').mockImplementation(() => void reloads++);
    // 한 번 연 뒤 끊긴 채 다시 연 앱(main.ts 차례: 앱 → 번역층 → start)
    net.online = false;
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    inner = app as unknown as Inner;
    unlocalize = await installLocalization(root);
    await app.start();
  });

  afterAll(() => {
    app?.clearInterference();
    closeMenu();
    closeDialog();
    unlocalize?.();
    root?.remove();
    vi.restoreAllMocks();
    // ci-guard 18·19번: 가짜를 모두 되돌린다
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = keep.getContext;
    Element.prototype.getBoundingClientRect = keep.rect;
    g.ResizeObserver = keep.ro;
    g.matchMedia = keep.mm;
    g.Worker = keep.worker;
    if (keep.lq) Object.defineProperty(globalThis, 'launchQueue', keep.lq);
    else Reflect.deleteProperty(globalThis, 'launchQueue');
    gone.clear();
    net.online = true;
    history.replaceState(null, '', keep.href);
    fast.restore();
  });

  let fast: ReturnType<typeof fastApp>;
  /** 앱이 할 일이 없을 때까지(idle.ts) */
  const settle = (): Promise<void> => fast.settle();
  /** 다 끝날 때까지(열기 덮개 닫힘) */
  const idle = async (): Promise<void> => {
    await vi.waitFor(
      () => {
        if (app.loading !== null) throw new Error('여는 중');
      },
      { timeout: LIMIT_MS, interval: 10 },
    );
    await settle();
  };
  /** 알림 [글, 단추 글(없으면 null), 역할, 요소] */
  const toasts = (): [string, string | null, string | null, HTMLElement][] =>
    [...root.querySelectorAll<HTMLElement>('.toasts > .toast')].map((t) => [t.querySelector(':scope > span')?.textContent ?? '', t.querySelector('.toast-act')?.textContent ?? null, t.getAttribute('role'), t]);
  const press = (t: HTMLElement): void => (t.querySelector('.toast-act') as HTMLButtonElement | null)?.click();
  /** 알림마다 어긴 것(영어 원문·빈 글·엉뚱한 까닭·끊긴 동안 「새로 고침」·낭독 역할 없음) */
  const oddToasts = (): string[] =>
    toasts().flatMap(([text, act, role]) => [
      ...(text.trim() ? [] : ['빈 알림 글']),
      ...(/Failed to fetch|TypeError|dynamically imported|is not defined/.test(text) ? [`영어 원문: ${text}`] : []),
      ...(/메모리|새 버전|워커가 멈췄습니다/.test(text) ? [`엉뚱한 까닭: ${text}`] : []),
      ...(act === RELOAD && !net.online ? [`끊긴 동안 「새로 고침」: ${text}`] : []),
      ...(role === 'status' || role === 'alert' ? [] : [`낭독 역할 없음(${role}): ${text}`]),
    ]);

  it('(라) 끊긴 채 로컬 파일 열기·설치 앱 파일 열기(launchQueue)는 네트워크를 기다리지 않고 열린다 — 받기 0·오류 알림 0', async () => {
    const bad: string[] = [];
    const f0 = net.fetches;
    if (!(await app.openFile(fileOf('offline310.stp')))) bad.push(`고른 파일이 열리지 않음 — 알림 ${JSON.stringify(toasts().map(([s, a]) => [s, a]))}`);
    await idle();
    if (app.doc?.name !== 'offline310.stp') bad.push(`연 문서: ${app.doc?.name ?? '없음'}`);
    if (!consumer) bad.push('launchQueue 소비자를 걸지 않음');
    else {
      consumer({ files: [{ getFile: async () => fileOf('launch310.stp') }] });
      await vi.waitFor(
        () => {
          if (app.doc?.name !== 'launch310.stp') throw new Error('설치 앱 파일이 열리지 않음');
        },
        { timeout: LIMIT_MS, interval: 10 },
      );
      await idle();
    }
    if (net.fetches !== f0) bad.push(`로컬 파일을 여는 동안 받기 ${net.fetches - f0}번`);
    const errs = toasts().filter(([, , role]) => role === 'alert');
    if (errs.length) bad.push(`오류 알림: ${JSON.stringify(errs.map(([s]) => s))}`);
    bad.push(...oddToasts());
    expect([bad, uncaught], bad.join('\n')).toEqual([[], []]);
  });

  it('(나)(라) 끊긴 채 해석 워커 파일을 받지 못하면(조각이 담기지 않은 드문 때) 열기 오류는 연결 까닭과 함께, 「새로 고침」 없이(다시 열 길 없는 고른 파일) — 연 문서·덮개 그대로', async () => {
    const bad: string[] = [];
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const r0 = reloads;
    const before = app.doc?.name;
    inner.client.dispose();
    gone.add(PARSE);
    try {
      if (await app.openFile(fileOf('gone310.stp'))) bad.push('고른 파일이 열림(시험 잘못)');
      await idle();
      const want = `${isolateText('gone310.stp')}: 파일을 열지 못했습니다. ${PARSE_GONE} ${NOTE}`;
      const got = toasts().filter(([s]) => s.startsWith(isolateText('gone310.stp')));
      if (JSON.stringify(got.map(([s, a, r]) => [s, a, r])) !== JSON.stringify([[want, null, 'alert']])) bad.push(`고른 파일 열기 오류 알림: ${JSON.stringify(got.map(([s, a, r]) => [s, a, r]))}`);
      if (!inner.busyEl.hidden) bad.push('여는 중 덮개가 남음');
      if (app.doc?.name !== before) bad.push(`연 문서가 바뀜: ${before} → ${app.doc?.name}`);
      if (reloads !== r0) bad.push(`다시 읽음 ${reloads - r0}번`);
      bad.push(...oddToasts());
    } finally {
      gone.delete(PARSE);
      errors.mockRestore();
    }
    for (const [, , , el] of toasts()) (el.querySelector('button.icon-btn') as HTMLButtonElement | null)?.click();
    expect([bad, uncaught], bad.join('\n')).toEqual([[], []]);
  }, 30_000);

  it('(나) 끊긴 채 간섭 검사 워커 파일을 받지 못하면 「다시 시도」와 연결 까닭 — 끊긴 동안 누르면 다시 받고(워커 새로) 또 「다시 시도」(새로 고침 0), 연결된 뒤 누르면 검사가 선다', async () => {
    const bad: string[] = [];
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const r0 = reloads;
    const d = app.doc;
    if ((d?.scene.meshes.length ?? 0) < 2) bad.push(`메시 ${d?.scene.meshes.length ?? 0}개 — 간섭 검사를 시작하지 못함(시험 잘못)`);
    gone.add(CHECK);
    const m0 = made.get(CHECK) ?? 0;
    const want = `${CHECK_GONE} ${NOTE}`;
    const mine = (): [string, string | null, string | null, HTMLElement][] => toasts().filter(([s]) => s.startsWith(CHECK_GONE));
    try {
      app.runInterference();
      await settle();
      if (JSON.stringify(mine().map(([s, a, r]) => [s, a, r])) !== JSON.stringify([[want, RETRY, 'status']])) bad.push(`간섭 검사 알림: ${JSON.stringify(mine().map(([s, a, r]) => [s, a, r]))}`);
      if (d?.interference) bad.push(`간섭 상태가 남음: ${JSON.stringify(d.interference)}`);
      if (mine()[0]) press(mine()[0]![3]);
      await settle();
      if (JSON.stringify(mine().map(([s, a]) => [s, a])) !== JSON.stringify([[want, RETRY]])) bad.push(`끊긴 동안 다시 시도 뒤 알림: ${JSON.stringify(mine().map(([s, a]) => [s, a]))}`);
      if ((made.get(CHECK) ?? 0) !== m0 + 2) bad.push(`검사 워커를 만든 수 ${(made.get(CHECK) ?? 0) - m0}(처음·다시 시도 — 2여야)`);
      bad.push(...oddToasts());
      // 연결됨: 워커 파일도 받을 수 있다 — 누르면 검사가 선다(알림 없음)
      net.online = true;
      gone.delete(CHECK);
      if (mine()[0]) press(mine()[0]![3]);
      await settle();
      if (mine().length) bad.push(`연결된 뒤 다시 시도: 남은 알림 ${JSON.stringify(mine().map(([s, a]) => [s, a]))}`);
      if (!d?.interference?.running) bad.push(`연결된 뒤 검사가 서지 않음: ${JSON.stringify(d?.interference)}`);
      if (reloads !== r0) bad.push(`다시 읽음 ${reloads - r0}번`);
    } finally {
      app.clearInterference();
      gone.delete(CHECK);
      net.online = false;
      errors.mockRestore();
    }
    expect([bad, uncaught], bad.join('\n')).toEqual([[], []]);
  }, 30_000);

  it('(다) 끊긴 채 ?open= 받기는 연결 까닭 글로 끝나고(302차) 연 문서·앱은 그대로 — 처리 안 된 거절 0', async () => {
    const bad: string[] = [];
    const before = app.doc?.name;
    const url = new URL('models/offline310.stp', location.href).href;
    if (await app.openUrl(url)) bad.push('받지 못했는데 열림');
    await idle();
    const got = toasts().filter(([s]) => s.includes(URL_FAIL));
    if (got.length !== 1 || got[0]![1] !== null) bad.push(`?open= 알림: ${JSON.stringify(toasts().map(([s, a]) => [s, a]))}`);
    if (app.doc?.name !== before) bad.push(`연 문서가 바뀜: ${before} → ${app.doc?.name}`);
    bad.push(...oddToasts());
    expect([bad, uncaught], bad.join('\n')).toEqual([[], []]);
  });
});
