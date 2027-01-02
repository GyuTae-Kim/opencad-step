// @vitest-environment jsdom
/**
 * 286차(재발 막기): 처리하지 않은 약속 거절·잡히지 않은 오류 전수 감사(리드가 적어 둔 기준 — 224·257·260·267차가 한 곳씩 고친 것을 한 번에 훑음):
 * (가) 거절될 수 있는 약속(파일 읽기·워커 답·조각 받기·클립보드·공유·IndexedDB·fetch)을 void·then만으로 버려 알림 없이 끝나면 어김,
 * (나) 오류 뒤 「여는 중」 덮개·진행·바쁨 상태가 남으면 어김, (다) 오류가 반쯤 바뀐 상태(문서·패널·설정·주소·최근 목록 일부만)를 남기면 어김,
 * (라) 전역 unhandledrejection·error 처리 — 판단: 콘솔만(일반 실패 원문이 사전에 없고, 코어·site-kit이 앱과 같은 조각에 묶여 앱 것만 가릴 수 없다).
 * - 1부(소스 글): src의 모든 `void 부름(`·`.catch(`·`.then(` 줄이 감사 표(SITES — 파일마다 줄 조각과 그 수)에 든다 — 새 자리는 표에 넣어 판정하게(없으면 실패),
 *   표의 조각이 그 수만큼 남아 있다. 전역 unhandledrejection·창 error 듣개 0(판단 그대로). 고침 줄(G1·G2).
 * - 2부(실제 앱 — cancel271 꼴: jsdom·실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 실제 워커 본문으로):
 *   G1 다시 삼각화(표시 설정 「곡면 품질」)가 파일 다시 읽기 실패(NotReadableError — 연 뒤 디스크에서 고친 로컬 파일)로 끝나면 오류 알림·덮개 닫힘과 함께
 *   곡면 품질 설정이 연 문서의 값으로 돌아가고(설정 상자·저장소), 같은 값을 다시 고르면 다시 삼각화한다(271차 취소 길과 같게).
 *   여는 중 품질을 바꾼 뒤 그 열기가 실패해도 같다(앞 문서 그대로).
 * - 3부(뷰어 조각 EntClosest): 누른 면 모양을 만들다 던지면(큰 면 BVH 메모리 — 약속 전에 던져 .catch에 닿지 않음) 「구하는 중」에 남지 않고 later 한 번(답 없음 —
 *   누른 점 사이 거리로). 멈춘 짝(cancel)은 그대로 later 없음.
 * - 처리하지 않은 거절·잡히지 않은 예외 0(process·창).
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저(271차와 같은 목록). 13번: 끝남은 vi.waitFor 상한, 다시 그리기는 마감 안에서 DOM이 조용할 때까지,
 *   마이크로태스크만 비우는 고리는 예외. 18·19번: 가짜(Worker·캔버스·관찰자·matchMedia)와 듣개는 파일 끝에 되돌린다.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { readDisplaySettings } from '../../src/app/display';
import { EntClosest, type Picked } from '../../src/app/entpick';
import type { FacePick } from '../../src/app/faces';
import { installLocalization } from '../../src/app/i18n';
import { closeMenu } from '../../src/app/menu';
import { errorText } from '../../src/app/protocol';
import { sampleStepText } from '../../src/app/sample';
import { fake2d, fakeGL } from './fakeview';
import { fastApp } from './idle';

const ROOT = join(__dirname, '../..');
const SRC = join(ROOT, 'src');
const read = (rel: string): string => readFileSync(join(ROOT, rel), 'utf8');

// ───────────────────────── 1부: 소스 글 ─────────────────────────

/**
 * 감사 표(.runtime/r286 progress (A) 표의 id): 파일 → [줄 조각, 줄 수, id]. 줄마다 표 차례대로 처음 맞는 조각에 센다(eq면 앞뒤 빈칸을 뗀 줄 전체가 같아야).
 * P1~P26은 처리됨·거절 안 됨(근거는 표 — P26은 302차), K는 약속 아님(값 버림). 새 자리는 표에 판정과 함께 더한다
 */
type Site = [needle: string, count: number, id: string, eq?: true];
const SITES: Record<string, Site[]> = {
  // 557차: 구멍 표 CSV(app.ts saveHoles — 부품표 CSV와 같은 건네기: 조각 받기는 exporter, 건네기는 saveRows의 try·catch)
  'src/app/holesview.ts': [
    ['void host.saveHoles((label) => holeRows(t, f, label))', 1, 'P17'],
    // 560차: 구멍 자리 CSV도 같은 길
    ["f, label), 'seats')", 1, 'P17'],
  ],
  // 566차: 앞 판과 견주기 — compare는 조각 받기를 알림으로 받고(P17), 읽고 견주는 일의 거절은 compareview.ts start의 try·catch가 받는다(거절 안 함). 카메라 옮기기는 P14
  'src/app/compareview.ts': [
    ['void v.flyTo(', 2, 'P14'],
    ['void host.compare(x)', 1, 'P17'],
    ['void this.host.saveHoles((label) => compareRows(', 1, 'P17'],
    // 567차: 달라진 면을 묻는 일과 그것을 기다려 저장하는 일 — 답이 없으면 까닭 글로 풀어(answer) 거절하지 않는다
    ['void this.ask(k)', 1, 'P2'],
    ['void this.save()', 1, 'P2'],
    // 570차: 차이 보고서 — 조각 받기는 알림으로 받고, 만드는 일의 거절은 paper의 try·catch가 알림으로 적는다
    ["const m = await import('./comparepaper').catch(host.fail('견주기 기능을 받지 못했습니다.'", 1, 'P17'],
    ['void this.paper()', 1, 'P17'],
  ],
  'src/app/infoview.ts': [['void old.compare(x)', 1, 'P17']],
  'src/compareparts.ts': [['return void put(', 1, 'K']],
  'src/app/app.ts': [
    ["const m = await import('./compareview').catch(this.fail('견주기 기능을 받지 못했습니다.'", 1, 'P17'],
    // 314차: ✕·「모두 지우기」 두 줄을 forgetRecent 한 줄로(keep·remove·clear·refreshRecent·되돌리기 모두 안에서 받아 거절 안 함 — undo314)
    ['void this.recent.keep(r && [r.id]).then(', 1, 'P2'],
    ['void this.recent.touch(r.id).then(', 1, 'P2'],
    ['void this.recent.add(file.name, file).then(', 1, 'P2'],
    ['void this.refreshRecent()', 6, 'P1'],
    ['void this.openFile(', 1, 'P3'],
    // 555차: 묶기 실패는 안에서 받아 알리고(취소는 말없이), 여는 것은 openFile이 받는다
    ['void this.openFiles(', 3, 'P3'],
    ['void this.openSample()', 2, 'P4'],
    ['void this.openRecent(', 1, 'P6'],
    // 535차: 첫 문서 load의 코어 받기는 then의 둘째 인자로 거절을 받고(전과 같음 — 끝의 ensureViewer가 알림) 받으면 3D 보기를 만들어 본다 —
    // 그 거절은 바로 뒤 catch가 받아 열기를 끊는다(거절 안 함). prepareViewer와 둘
    ['void loadViewerCore()', 2, 'P7'],
    ['this.ensureViewer().catch((e: unknown) => {', 1, 'P7'],
    ['.then(async () => {', 1, 'P7', true],
    ['.catch(() => undefined);', 1, 'P7', true],
    ["await import('./sample').catch(", 1, 'P4'],
    ['void this.restoreTweaks(d)', 1, 'P15'],
    ['void this.retessellate()', 2, 'P9'],
    // 551차: 숨긴 형상도 보이기 — retessellate와 같은 load(안에서 받아 거절 안 함)
    ['void this.showFileHidden(true)', 1, 'P9'],
    ["void Promise.all([import('./export'), import('./selink'), this.loadExplode()]).catch(() => {})", 1, 'P10'],
    // 462차: 문서를 연 뒤·hashchange 두 줄이 안내 메서드 applyAddressView 한 줄로(그 안 then이 받음 — 거절 안 함, hashnotice462)
    ['void this.applyViewLink(link)', 1, 'P11'],
    ['void loadCurveTangents().then(', 1, 'P12'],
    ['void v.flyTo(', 3, 'P14'],
    ["void this.loadExplode().catch(this.fail('분해 보기를 받지 못했습니다.'", 1, 'P15'],
    ["await this.loadExplode().catch(this.fail('분해 보기를 받지 못했습니다.'", 1, 'P15'],
    ["import('./explodebar').then(", 1, 'P15'],
    ['.then(() => this.tweakTool?.restore(d))', 1, 'P15', true],
    ['.then(', 1, 'P15', true],
    ['this.recent.list().then((l) => {', 1, 'P15'],
    ['Promise.all([this.client.faceSurfaces(), loadCurveTangents().then((m) => m.loadFaceSurfaces())]).then(', 1, 'P13'],
    ['void this.saveImage(o)', 1, 'P17'],
    ["return import('./export').catch(this.fail('내보내기 기능을 받지 못했습니다.'", 1, 'P17'],
    ["return import('./selink').catch(this.fail('보기 링크 기능을 받지 못했습니다.'", 1, 'P11'],
    ['void this.tweakTool?.exportFile(d)', 1, 'P17'],
    ['await this.loadExplode().then(() => true, ', 1, 'P11'],
    ['void this.savePng()', 1, 'P17'],
    // 556차: GLB 둘 더(4 → 6)
    ['void this.exportMesh(', 6, 'P17'],
    ['void this.copyMeasureCsv()', 1, 'P17'],
    ['void this.copyPmiCsv()', 1, 'P17'],
    // 553차: 부품표 CSV — 조각 받기는 exporter가 알림으로 받고, 건네기는 try·catch 안(exportFailed)
    ['void this.saveBomCsv()', 1, 'P17'],
    // 558차: 윤곽 DXF — 조각 받기는 exporter, 건네기는 saveText의 try·catch(면 띠 단추 · 작업 메뉴 · 내보내기 메뉴)
    ['void this.saveFaceDxf()', 1, 'P17'],
    // 559차: 단면 윤곽 DXF — 같은 길(곡면 정의는 받지 못해도 풀리는 약속 surfWait로 기다린다)
    ['void this.saveSectionDxf()', 1, 'P17'],
    // 562차: 투영도 DXF — 조각 받기는 exporter, 셈의 거절(워커 오류 · 워커 파일을 받지 못함)은 그 자리의 catch가 알림으로, 건네기는 saveText의 try·catch
    ['void this.saveProjection(how)', 1, 'P17'],
    // 565차: 투영도 PDF — 대화 상자를 여는 길의 조각 받기는 exporter, 저장은 바로 위와 같은 길
    // 587차: 조립 차례의 목록에서 여는 것까지 둘
    ['void this.showPdfDialog()', 2, 'P17'],
    // 587차: 조립 차례의 목록 — 조각 받기의 거절은 그 자리의 catch(알림과 다시 시도), 앞 차례 잇기(recall)는 storedOrder의 try·catch가 받아 null로 끝난다
    ['tell: (t) => void this.toast(t,', 1, 'P17'],
    ["const m = await this.loadExplode().then(() => import('./stepview')).catch(again);", 1, 'P17'],
    ['void this.explodeUi?.recall(', 1, 'P18'],
    // 574차: 도면에 넣을 단면의 목록 — 조각 받기만 기다린다
    ['void this.showCuts()', 1, 'P17'],
    ['void this.saveProjection(how, true)', 1, 'P17'],
    ['const r = await job.done.catch((e: unknown) => void (e instanceof Event ?', 1, 'P17'],
    ["if (!meshes.length) return void this.toast('내보낼 형상이 없습니다(보이는 메시가 없음).', 'warn');", 1, 'K', true],
    ['void this.copyViewLink()', 1, 'P17'],
    // 파일 주소로 열기(openurl): 파일 링크 복사(P17 꼴 — writeText는 try 안, catch는 알림만)·「주소로 열기」 상자의 열기(P31 — openUrl은 받지 않는 주소를 기다림 없이 알리고,
    // 받기·해석 실패는 load catch가 받는다: 거절 안 함)
    ['void this.copyFileLink()', 1, 'P17'],
    ['void this.openUrl(input.value)', 1, 'P31'],
    // 공유용 HTML로 저장(sharehtml): 공유 모듈 받기는 내보내기 조각과 같은 꼴(P17 — 받지 못하면 알림과 다시 시도, 약속은 undefined로 풀림), 메뉴 항목 부름도 P17(안은 try·catch)
    ["const share = await import('opencad-site-kit/share-html').catch(this.fail('공유용 HTML 기능을 받지 못했습니다.'", 1, 'P17'],
    ['void this.saveShareHtml()', 1, 'P17'],
    // 위챗 알림(wechat): 띠 모듈 받기는 거절을 null로 받고(P32 — 조용히), 부르는 두 자리(시작·언어 바꿈)는 그 함수가 던지지 않는다
    ["const m = await import('opencad-site-kit/wechat').catch(() => null);", 1, 'P32'],
    ['void this.showWeChat()', 2, 'P32'],
    ['this.tweakDrops = this.tweakDrops.then(() => this.dropTweaks(f, d)).catch(console.error)', 1, 'P16'],
    ['void nextPaint().then(put)', 1, 'P25'],
    // 302차: 주소 받기(openUrl)의 fetch·read·arrayBuffer 거절을 알기 쉬운 글로 바꿔 다시 던짐(신호가 끊긴 AbortError는 그대로) — load의 await 안이라 load catch가 받는다(거부 아님)
    ['.catch(net)', 3, 'P26'],
    ['void registerServiceWorker(', 1, 'P20'],
    ['void this.toast(msg, kind, ms)', 1, 'K'],
    ['void this.contextMenuAt(x, y)', 1, 'K'],
    // 291차: 창 캡처의 Enter 되풀이 막기 한 줄을 더해 둘(270차 onKey 되풀이 막기와 같은 꼴 — 약속 아님)
    ['return void ev.preventDefault()', 2, 'K'],
  ],
  // 555차: 4 GB를 넘은 묶음의 글만 바꿔 다시 던진다 — 워커가 오류 글로 돌려보낸다
  'src/app/bundle.ts': [['.catch((e: unknown) => {', 1, 'P3']],
  'src/app/core.ts': [['p.catch(() => {', 2, 'P8', true]],
  'src/app/ctxmenu.ts': [['void H.clearSelection()', 1, 'K'], ['void H.saveFaceDxf(chosenFaces(d, f))', 1, 'P17']],
  'src/app/facepick.ts': [['void host.saveFaceDxf()', 1, 'P17']],
  // 560차: 단면 성질 — 조각 받기는 exporter(받지 못하면 알림), 곡면 정의 받기는 실패해도 없는 채로 끝난다(surfWait), 셈은 모두 앱 안. 복사는 copyText가 받는다
  'src/app/sectionbar.ts': [
    ['void host.saveSectionDxf?.()', 1, 'P17'],
    ['void host.sectionProps?.()', 1, 'P17'],
    ['void host.addCut?.()', 1, 'P17'],
  ],
  'src/app/sectionview.ts': [
    ['void host.sectionProps()', 1, 'P17'],
    ['void host.copySheet((label)', 1, 'P17'],
    ["void host.saveHoles((label) => sheetRows(d, f, label), 'section')", 1, 'P17'],
  ],
  // 562차: 투영도 워커 — 곡면 정의를 기다려 워커를 띄운다. 거절은 모두 done의 거절로 모여 위 catch가 받는다(P33)
  'src/app/projectrun.ts': [
    ['void Promise.resolve(surfaces)', 1, 'P33', true],
    ['.then((s) => {', 1, 'P33', true],
    ['.catch((e: unknown) => end(() => reject(e)));', 1, 'P33', true],
  ],
  'src/app/entpick.ts': [
    ['return void setTimeout(res, 0)', 1, 'K'],
    ['await pickedJob().catch(orNull)', 1, 'P23'],
    ['await v.closestPointsAsync(A.meshId, B.meshId, opts).catch(orNull)', 1, 'P23'],
    ['run().then(', 1, 'P23', true],
  ],
  'src/app/exactdist.ts': [['p.run.done.then(', 1, 'P24', true]],
  'src/app/explodetool.ts': [
    ['void this.enterDistance()', 1, 'K'],
    ['void this.importFile(f)', 1, 'P18'],
    ['void storeTweaks(', 1, 'P18'],
  ],
  // 587차: 조립 차례 — 셈의 거절은 목록의 까닭 줄로(워커 듣개와 try·catch), 저장소에 쓰는 일은 안에서 잡는다
  // 588차: 판금 전개도 — 조각 받기의 거절은 그 자리의 catch(알림과 다시 시도), 저장의 거절은 까닭 알림으로
  'src/app/projectmenu.ts': [
    ["const m = await import('./flatview').catch(app.fail('전개도 기능을 받지 못했습니다.'", 1, 'P17'],
    ['run: () => void showFlat(app) })', 1, 'P17'],
    // 589차: 고른 부품의 STEP 저장도 같은 길
    ["const m = await import('./stepsave').catch(app.fail('저장 기능을 받지 못했습니다.'", 1, 'P17'],
    ['run: () => void showStepSave(app) },', 1, 'P17'],
    // 625차: 정보를 지운 STEP도 같은 길
    ["const m = await import('./scrubview').catch(app.fail('정보를 지우는 기능을 받지 못했습니다.'", 1, 'P17'],
    ['run: () => void showScrub(app) },', 1, 'P17'],
    // 590차: 부품 도면 한 벌도 같은 길
    ["const m = await import('./drawset').catch(app.fail('부품 도면 기능을 받지 못했습니다.'", 1, 'P17'],
    ['run: () => void showSet(app) })', 1, 'P17'],
    // 592차: 가공 견적도 같은 길
    ["const m = await import('./quoteview').catch(app.fail('가공 견적 기능을 받지 못했습니다.'", 1, 'P17'],
    ['run: () => void showQuote(app) })', 1, 'P17'],
    // 606차: 원판에 앉히기
    ["const m = await import('./foldview').catch(app.fail('접는 차례 기능을 받지 못했습니다.'", 1, 'P17'],
    ["const m = await import('./nestview').catch(app.fail('원판에 앉히는 기능을 받지 못했습니다.'", 1, 'P17'],
    ['run: () => void showNest(app) })', 1, 'P17'],
    // 607차: 접는 차례
    ['run: () => void showFold(app) })', 1, 'P17'],
    // 608차: 드릴 프로그램
    ["const m = await import('./drillview').catch(app.fail('드릴 프로그램 기능을 받지 못했습니다.'", 1, 'P17'],
    ['run: () => void showDrill(app) })', 1, 'P17'],
  ],
  // 596차: 두께와 구배 — 조각을 받지 못하면 그 자리의 catch(알림과 다시 시도), 건네기는 saveText의 try·catch, 카메라 옮기기는 코어가 거절하지 않는다
  'src/app/moldtool.ts': [["void import('./moldview').catch(host.fail?.(", 1, 'P17']],
  // 597차: 움직여 보기 — 조각을 받지 못하면 그 자리의 catch(알림과 다시 시도), 카메라 옮기기는 코어가 거절하지 않는다
  'src/app/movetool.ts': [['const view = await make(d, host, live).catch(host.fail?.(NO_KIT, again));', 1, 'P17'], ['void make(d, host, () => tools.isConnected, button).catch(host.fail?.(NO_KIT, open)).then(', 1, 'P17']],
  'src/app/moveview.ts': [
    ['void v.flyTo(cameraLooking(cam, cameraBack(cam), box,', 1, 'P14'],
    ["void import('./hitcsv').catch(again).then((m) => {", 1, 'P17'],
    ['void host.saveDxf?.(m.moveCsv(', 1, 'P17'],
    ["void import('./pinchview')", 1, 'P17'],
    [".catch(host.fail?.('손이 끼일 데를 보는 기능을 받지 못했습니다.',", 1, 'P17'],
    // 620차: 이어 움직이기의 칸
    ["void import('./linkview')", 1, 'P17'],
    [".catch(host.fail?.('이어 움직이기 기능을 받지 못했습니다.',", 1, 'P17'],
    ['.then((m) => {', 2, 'P17'],
  ],
  // 620차: 이어 움직이기 — 저장의 조각(받지 못하면 알림과 다시 시도)
  'src/app/linkview.ts': [
    ["void import('./linkpaper').catch(host.fail?.(", 1, 'P17'],
    ['void host.saveDxf?.(await m.linkFile(', 1, 'P17'],
  ],
  // 622차: 이어 움직이는 동안의 틈 — 쉬어 가며 찾는 일의 거절은 그 자리의 catch가 오류 답으로 보낸다
  'src/worker/move.worker.ts': [['void gaps(sweep, hits, req.id, gap).catch(fail);', 1, 'P17']],
  // 619차: 손이 끼일 데 — 저장의 조각(받지 못하면 알림과 다시 시도), 시점 옮기기
  'src/app/pinchview.ts': [
    ["void import('./pinchpaper').catch(host.fail?.(", 1, 'P17'],
    ['void host.saveDxf?.(await m.pinchFile(', 1, 'P17'],
    ['void v.flyTo(', 1, 'P14'],
  ],
  // 598차: 검사표 — 조각을 받지 못하면 그 자리의 catch(알림과 다시 시도), 읽기의 거절은 묶음의 오류 줄, 저장과 들이기는 저마다 try·catch
  // 599차: 공차 쌓기 — 조각을 받지 못하면 그 자리의 catch(알림과 다시 시도)
  'src/app/stacktool.ts': [["void import('./stackview').catch(host.fail?.(", 1, 'P17']],
  // 610차: 들어 올릴 때 — 묶음과 저장의 조각(받지 못하면 알림과 다시 시도), 부피 기다리기(measured는 던지지 않음), 시점 옮기기
  // 614차: 상자에 담기 — 묶음과 저장의 조각(받지 못하면 알림과 다시 시도), 부피 기다리기(measured는 던지지 않음), 시점 옮기기
  // 615차: 칠할 넓이 — 묶음과 저장의 조각(받지 못하면 알림과 다시 시도), 부피 기다리기(measured는 던지지 않음)
  // 616차: 이 부품을 빼려면 — 묶음과 저장의 조각(받지 못하면 알림과 다시 시도), 부피 기다리기(measured는 던지지 않음), 시점 옮기기
  // 617차: 전에 만든 부품 찾기 — 묶음과 저장의 조각(받지 못하면 알림과 다시 시도), 요약의 수 · 지우기 · 남기기(madekeep.ts는 던지지 않음), 찾기와 겹쳐 보기(제 안에서 잡음), 시점 옮기기
  'src/app/madetool.ts': [["void import('./madeview').catch(host.fail?.(", 1, 'P17']],
  'src/app/madeview.ts': [
    ["void import('./madepaper').catch(host.fail?.(", 1, 'P17'],
    ['void countSums().then(', 1, 'P17'],
    ['void clearSums().then(', 1, 'P17'],
    ['void saveSum(sumKey(f.file), m.sum).then(countSums).then(', 1, 'P17'],
    ['void this.find()', 1, 'P17'],
    ['void this.show(r)', 1, 'P17'],
    ['void v.flyTo(', 1, 'P17'],
  ],
  'src/app/pulltool.ts': [["void import('./pullview').catch(host.fail?.(", 1, 'P17']],
  'src/app/pullview.ts': [
    ["void import('./pullpaper').catch(host.fail?.(", 1, 'P17'],
    ['void host.measured(d, why).then(', 1, 'P17'],
    ['void v.flyTo(', 1, 'P17'],
  ],
  'src/app/coattool.ts': [["void import('./coatview').catch(host.fail?.(", 1, 'P17']],
  'src/app/coatview.ts': [
    ["void import('./coatpaper').catch(host.fail?.(", 1, 'P17'],
    ['void host.measured(d, why).then(', 1, 'P17'],
  ],
  'src/app/packtool.ts': [["void import('./packview').catch(host.fail?.(", 1, 'P17']],
  'src/app/packview.ts': [
    ["void import('./packpaper').catch(host.fail?.(", 1, 'P17'],
    ['void host.measured(d, why).then(', 1, 'P17'],
    ['void v.flyTo(', 1, 'P4'],
  ],
  // 612차: 고이는 데 — 묶음과 저장의 조각(받지 못하면 알림과 다시 시도), 시점 옮기기
  'src/app/draintool.ts': [["void import('./drainview').catch(host.fail?.(", 1, 'P17']],
  'src/app/drainview.ts': [
    ["void import('./drainpaper').catch(host.fail?.(", 1, 'P17'],
    ['void v.flyTo(', 1, 'P4'],
  ],
  'src/app/hosetool.ts': [["void import('./hoseview').catch(host.fail?.(", 1, 'P17']],
  // 628차: 가닥의 표 파일 읽기 — load가 스스로 받아 표 밑에 까닭을 적는다
  'src/app/gearview.ts': [["void import('./gearpane').catch(host.fail?.(", 1, 'P17'], ["void import('./gearpaper').catch(again)", 1, 'P17']],
  'src/app/oringview.ts': [["void import('./oringpane').catch(host.fail?.(", 1, 'P17'], ["void import('./oringpaper').catch(again)", 1, 'P17']],
  'src/app/wiresview.ts': [['(f) => void this.load(f)', 1, 'P17']],
  'src/app/hoseview.ts': [["void import('./hosepaper').catch(host.fail?.(", 1, 'P17'], ['void v.flyTo(cameraLooking(cam, cameraBack(cam), box,', 1, 'P17']],
  'src/app/lifttool.ts': [["void import('./liftview').catch(host.fail?.(", 1, 'P17']],
  'src/app/liftview.ts': [
    ["void import('./liftpaper').catch(host.fail?.(", 1, 'P17'],
    ["void host.measured(d, '부피를 구하는 중입니다 — 끝나면 무게중심을 셈합니다.')", 1, 'P17'],
    ['void v.flyTo(cameraLooking(cam, cameraBack(cam), box,', 1, 'P17'],
  ],
  // 600차: 저장 — 조각을 받지 못하면 그 자리의 catch, 만들다 난 오류는 then 안의 try·catch가 알림으로
  // 624차: 「두 면 사이 잇기」는 받아 둔 그물만 읽는 셈이다(워커도 받기도 없다)
  'src/app/stackview.ts': [["void import('./stackpaper').catch(host.fail?.(", 1, 'P17'], ['() => void this.join()', 1, 'P17']],
  'src/app/inspecttool.ts': [["void import('./inspectview').catch(host.fail?.(", 1, 'P17']],
  'src/app/inspectview.ts': [
    ['void this.begin().catch((e: unknown) => this.say(', 1, 'P17'],
    ["return import('./inspectpaper').catch(this.host.fail?.(", 1, 'P17'],
    ['void this.paper(() => this.out(what)).then(async (m) => {', 1, 'P17'],
    ['(file) => void this.taken(file)', 1, 'P17'],
    ['await this.paper(() => void this.taken(file));', 1, 'P17'],
  ],
  // 엑셀에 담긴 파일을 풀 때 쓰는 쪽의 거절(깨진 바이트) — 같은 까닭의 거절을 읽는 쪽이 받아 「엑셀 파일을 읽지 못했습니다.」로 말한다
  'src/app/xlsx.ts': [['void pen.write(body).catch(() => {});', 1, 'P17'], ['void pen.close().catch(() => {});', 1, 'P17']],
  'src/app/moldview.ts': [
    ["void import('./moldpaper').catch(again).then(", 1, 'P17'],
    ['if (m && d.mold === this) void host.saveDxf?.(', 1, 'P17'],
    ['void v.flyTo(cameraLooking(v.getCamera(), look, box,', 1, 'P14'],
  ],
  // 592차: 가공 견적의 건네기는 saveText의 try·catch
  'src/app/quoteview.ts': [['if (host.doc === d) void host.saveDxf(file);', 1, 'P17']],
  // 595차: 앞 판을 읽지 못한 거절은 둘째 인자(그 칸의 까닭 줄)로. 도면 안의 표는 값을 버리는 넣기뿐
  'src/app/revise.ts': [['done: done.catch((e: unknown) => {', 1, 'P17']],
  'src/app/revisefield.ts': [['job.done.then(', 1, 'P17']],
  'src/app/changewords.ts': [
    ['void out.words.push({', 1, 'P17'],
    ['void out.lines.push([', 1, 'P17'],
  ],
  'src/app/flatview.ts': [['void job.catch((e: unknown) => host.saveDxf(', 1, 'P17']],
  // 608차: 드릴 프로그램의 파일(건네다 실패하면 그 까닭을 알림으로)
  'src/app/drillview.ts': [['void Promise.resolve(file).then((x) => host.saveDxf(x)).catch(', 1, 'P17']],
  // 607차: 접는 차례의 파일(그 자리에서 지어 건넨다. 짓다 실패하면 그 까닭을 알림으로)
  'src/app/foldview.ts': [
    ['void host.saveDxf(foldFile(', 1, 'P17'],
    ['void host.saveDxf({ notes: [`파일로 내보내지 못했습니다:', 1, 'P17'],
  ],
  // 606차: 파일을 만들다 실패하면 그 까닭을 알림으로
  'src/app/nestview.ts': [
    ['void nestFile(what satisfies NestWhat, d, tabs, prices(), f)', 1, 'P17'],
    ['.then((x) => host.saveDxf(x))', 1, 'P17'],
    ['.catch((e: unknown) => host.saveDxf({ notes: [`파일로 내보내지 못했습니다:', 1, 'P17'],
  ],
  // 591차: 끼움 표 — 번호를 정하지 못한 거절은 둘째 인자(묶음의 오류 줄)로, 저장 조각을 받지 못하면 그 자리의 catch(알림과 다시 시도), 건네기는 saveText의 try·catch. 카메라 옮기기는 P14
  // 593차: 번호 기다리기와 카메라는 나눠 쓰는 틀(findgroup.ts)에, 저장은 표마다. 체결 부품 표도 같은 길
  'src/app/findgroup.ts': [
    ['void partsFor(d, ids.map(', 1, 'P17'],
    ['void v.flyTo(cameraLooking(cam, look, box,', 1, 'P14'],
  ],
  // 603차: 걸리는 부품의 CSV와 용접 표 — 저장 조각을 받지 못하면 그 자리의 catch, 건네기는 saveText의 try·catch, 카메라 옮기기는 P14
  'src/app/panelview.ts': [
    ["void import('./hitcsv').catch(again).then((m) => {", 1, 'P17'],
    ['void host.saveDxf?.(m.clashCsv(', 1, 'P17'],
  ],
  // 604차: 깎기 표 — 용접 표와 같은 길
  'src/app/millview.ts': [
    ['void v.flyTo(cameraLooking(v.getCamera(), wayAt(m, way),', 1, 'P14'],
    ["void import('./millpaper')", 1, 'P17'],
    // 605차: 앞 판과 견주는 칸의 조각도
    ["void import('./millwas').catch(retry).then((m) => {", 1, 'P17'],
    ['.catch(retry)', 1, 'P17'],
    ['.then(async (m) => {', 1, 'P17'],
  ],
  // 605차: 3D 프린트 표 — 깎기 표와 같은 길
  'src/app/printview.ts': [
    ['void v.flyTo(cameraLooking(cam, side, box,', 1, 'P14'],
    ["void import('./printpaper')", 1, 'P17'],
    ['.catch(retry)', 1, 'P17'],
    ['.then(async (m) => {', 1, 'P17'],
  ],
  'src/app/weldview.ts': [
    ['return void v.removeMesh?.(SEAMS);', 1, 'K'],
    ['void v.flyTo(cameraLooking(v.getCamera(), j.out,', 1, 'P14'],
    ["void import('./weldpaper')", 1, 'P17'],
    // 604차: 앞 판과 견주는 칸의 조각도
    ["void import('./weldwas').catch(retry).then((m) => {", 1, 'P17'],
    // 611차: 용접 토치의 조각도(1 → 2)
    ["void import('./torchview')", 1, 'P17'],
    ['.catch(retry)', 2, 'P17'],
    ['.then(async (m) => {', 1, 'P17'],
    ['.then((m) => {', 1, 'P17'],
  ],
  'src/app/bendview.ts': [
    ["void import('./bendpaper')", 1, 'P17'],
    // 603차: 앞 판과 견주는 칸의 조각도(1 → 2)
    ['.catch(again)', 2, 'P17'],
    ['.then(async (m) => {', 1, 'P17'],
  ],
  'src/app/fitsview.ts': [
    ["void import('./fitspaper')", 1, 'P17'],
    ['.catch(again)', 1, 'P17'],
    ['.then((m) => {', 1, 'P17'],
    ['void host.saveDxf?.(what', 1, 'P17'],
  ],
  // 611차: 용접 토치의 PDF · CSV(받지 못하면 알림과 다시 시도)
  'src/app/torchview.ts': [
    ["void import('./torchpaper')", 1, 'P17'],
    ['.catch(again)', 1, 'P17'],
    ['.then((m) => {', 1, 'P17'],
    ['void host.saveDxf?.(what', 1, 'P17'],
  ],
  // 609차: 조일 공구의 조각과 그 CSV(받지 못하면 알림과 다시 시도)
  'src/app/wrenchview.ts': [
    ["void import('./fastpaper')", 1, 'P17'],
    ['.catch(again)', 1, 'P17'],
    ['.then((m) => {', 1, 'P17'],
    ['void host.saveDxf?.(m.wrenchCsvFile(', 1, 'P17'],
  ],
  'src/app/boltlenview.ts': [
    // 620차: 공구까지 함께 고르기 — 셈이 던지면 그 자리의 catch가 까닭을 상태 줄에 적고 공구를 보지 않은 답으로 둔다
    ['void pickTools(this.table!, t,', 1, 'P17'],
    ['}).catch((e: unknown) => this.reads === mine && fail(', 1, 'P17'],
    ["void import('./boltlenpaper')", 1, 'P17'],
    ['.catch(again)', 1, 'P17'],
    ['.then(async (m) => {', 1, 'P17'],
    ['void host.saveDxf?.(await m.lenFile(', 1, 'P17'],
  ],
  'src/app/fastview.ts': [
    ["void import('./wrenchview')", 1, 'P17'],
    ["void import('./boltlenview')", 1, 'P17'],
    ["void import('./fastpaper')", 1, 'P17'],
    ['.catch(again)', 3, 'P17'],
    ['.then((m) => {', 3, 'P17'],
    ['void host.saveDxf?.(what', 1, 'P17'],
  ],
  // 590차: 부품마다의 실패는 부품표의 까닭으로, 그 밖의 거절은 둘째 인자(상자의 까닭 줄)로
  'src/app/drawset.ts': [
    ['mine.done.then(', 1, 'P17'],
    ['void host.saveDxf(file);', 1, 'P17'],
  ],
  // 589차: 원본 읽기와 워커 띄우기의 거절은 상자의 까닭 줄로, 건네기는 saveText의 try·catch
  'src/app/stepsave.ts': [
    ['void host.saveDxf({', 1, 'P17'],
    ['void run().catch((e: unknown) => abort.signal.aborted ||', 1, 'P17'],
  ],
  // 625차: 정보를 지운 STEP — 같은 꼴(거절은 상자의 까닭 줄로, 건네기 둘은 saveText의 try·catch)
  'src/app/scrubview.ts': [
    ['void host.saveDxf({', 2, 'P17'],
    ['void run().catch((e: unknown) => signal.aborted ||', 1, 'P17'],
  ],
  'src/app/steporder.ts': [
    ['void this.run();', 3, 'P18'],
    ['writing = writing.then(async () => {', 1, 'P18'],
  ],
  'src/app/i18n.ts': [['void changeLanguage(code)', 1, 'P19']],
  'src/app/main.ts': [
    ['void app.start()', 1, 'P20'],
    ['void installLocalization(', 1, 'P19'],
  ],
  // STEP STL 변환 쪽(앱 밖 다른 쪽): 번역층(P19와 같음 — 사전을 받지 못하면 failed로 알림), 변환기 받기(P27 — 거절은 MakerGone으로 그 파일 실패 안내),
  // 차례 돌리기(P28 — run이 거르기·읽기·일 오류를 모두 잡는다), ZIP 만들기(P29 — try·catch·finally로 오류 칸)
  'src/convert/main.ts': [['void installLocalization(', 1, 'P19']],
  'src/convert/page.ts': [['const w = await (ready ??= load().then(', 1, 'P27']],
  'src/convert/queue.ts': [['void this.pump();', 2, 'P28']],
  'src/convert/tool.ts': [["on(zip, 'click', () => void zipAll());", 1, 'P29']],
  // 규격 부품 CAD 쪽(앱 밖 다른 쪽): 번역층(P19와 같음), 「3D 뷰어에서 보기」(P30 — openViewer가 저장소 거절을 try·catch로 잡아 「넘기지 못했습니다」, 그 뒤는 던지지 않는 글쓰기·주소 옮기기)
  'src/parts/main.ts': [['void installLocalization(', 1, 'P19']],
  'src/parts/page.ts': [['void openViewer()', 1, 'P30']],
  'src/app/treeview.ts': [
    ['void findToFilter(ev)', 1, 'K'],
    ['return void ev.preventDefault()', 1, 'K'],
  ],
  'src/app/upload.ts': [
    ['void v.whenMerged().then(', 1, 'P21'],
    ['void kit.preloadMerging()', 1, 'P21'],
  ],
  'src/worker/parse.worker.ts': [['void integrate(props)', 1, 'P22']],
};
const PROMISE_SITE = /void [A-Za-z_$][\w$.?!]*\(|\.catch\(|\.then\(/;
const GLOBAL_HANDLER = /unhandledrejection|addEventListener\(\s*['"]error['"]|window\.onerror|self\.onerror|globalThis\.onerror/;

function tsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) out.push(...tsFiles(p));
    else if (n.endsWith('.ts')) out.push(relative(ROOT, p).split('\\').join('/'));
  }
  return out.sort();
}
/** 주석이 아닌 줄(앞뒤 빈칸을 뗌)과 줄 번호 */
function codeLines(rel: string): [number, string][] {
  return read(rel)
    .split('\n')
    .map((l, i): [number, string] => [i + 1, l.trim()])
    .filter(([, l]) => l && !l.startsWith('//') && !l.startsWith('*') && !l.startsWith('/*'));
}

describe('286차 1부: 약속 자리 감사 표·전역 처리 판단·고침 줄(소스 글)', () => {
  it('src의 void 부름·.catch·.then 줄이 모두 감사 표에 들고, 표의 조각이 그 수만큼 남아 있다(새 자리는 표에 판정과 함께)', () => {
    const bad: string[] = [];
    const files = tsFiles(SRC);
    for (const rel of files) {
      const table = SITES[rel] ?? [];
      const got = new Map<Site, number>();
      for (const [n, line] of codeLines(rel)) {
        if (!PROMISE_SITE.test(line)) continue;
        const hit = table.find(([needle, , , eq]) => (eq ? line === needle : line.includes(needle)));
        if (!hit) bad.push(`표에 없는 자리 ${rel}:${n} ${line}`);
        else got.set(hit, (got.get(hit) ?? 0) + 1);
      }
      for (const s of table) if ((got.get(s) ?? 0) !== s[1]) bad.push(`${rel} ${s[2]} 「${s[0]}」 ${s[1]}줄이어야 하는데 ${got.get(s) ?? 0}줄`);
    }
    for (const rel of Object.keys(SITES)) if (!files.includes(rel)) bad.push(`표의 파일이 없음 ${rel}`);
    expect(bad).toEqual([]);
  });

  it('(라) 전역 unhandledrejection·창 error 듣개는 두지 않는다(콘솔만 — 판단 그대로)', () => {
    const found = tsFiles(SRC).flatMap((rel) => codeLines(rel).flatMap(([n, l]) => (GLOBAL_HANDLER.test(l) ? [`${rel}:${n} ${l}`] : [])));
    expect(found).toEqual([]);
  });

  it('고침 줄: G1 load 실패·취소가 곡면 품질 설정을 연 문서 값으로(메서드 하나), G2 EntClosest가 멈춘 것이 아닌 실패에 바쁨을 푼다', () => {
    const app = read('src/app/app.ts');
    const ent = read('src/app/entpick.ts');
    const bad: string[] = [];
    if (!/\n {2}private keepDocQuality\(\): void \{\n\s*const q = this\.source\?\.quality;\n\s*if \(q && this\.display\.quality !== q\) this\.setDisplay\(\{ quality: q \}\);\n {2}\}\n/.test(app)) bad.push('G1 keepDocQuality 메서드');
    if (!/\n {2}cancel\(\): void \{[\s\S]*?this\.setLoading\(null\);[\s\S]*?this\.keepDocQuality\(\);\s*this\.toast\('열기를 취소했습니다\.'\);/.test(app)) bad.push('G1 cancel이 keepDocQuality');
    // 파일 주소로 열기(openurl): catch 끝 갈래에 다른 사이트 받기 실패(SiteFetchFailed — 「원래 주소 열기」) 한 줄이 더해져 catch 몸 상한 1500 → 2000. 556차: 부품이 모두 다른 파일에 있는 조립의 갈래(「부품 파일 더하기」) 두 줄 2000 → 2400
    if (!/if \(e instanceof ParseCancelled \|\| \(e instanceof DOMException && e\.name === 'AbortError'\)\) return false;[\s\S]{0,600}?this\.keepDocQuality\(\);[\s\S]{0,2400}?\} finally \{/.test(app)) bad.push('G1 load catch가 keepDocQuality');
    if ((app.match(/this\.keepDocQuality\(\);/g) ?? []).length !== 2) bad.push('G1 부름 둘(cancel·load catch)');
    if (!/run\(\)\.then\([\s\S]{0,700}?\(\) => \{\s*(?:\/\/[^\n]*\n\s*)*if \(this\.ac !== ac \|\| signal\.aborted\) return;\s*this\.busy = false;\s*later\(\);\s*\},\s*\);/.test(ent)) bad.push('G2 EntClosest 거절 처리기');
    expect(bad).toEqual([]);
  });
});

// ───────────────────────── 2부: 실제 앱 ─────────────────────────

const SAMPLE = new TextEncoder().encode(sampleStepText());

type Msg = { id: number; type: string } & Record<string, unknown>;
/** 워커 본문이 쓰는 self(가짜 — 받기·보내기) */
interface Ctx {
  onmessage: ((ev: { data: unknown }) => unknown) | null;
  onmessageerror: ((ev: { data: unknown }) => unknown) | null;
  postMessage: (m: unknown, transfer?: unknown[]) => void;
}
const parseCtx: Ctx = { onmessage: null, onmessageerror: null, postMessage: (m) => setTimeout(() => live?.reply(m as Msg), 0) };
/** 본문이 보낸 것을 받을 가짜 Worker(마지막으로 본문에 건넨 것) */
let live: FakeWorker | null = null;

/** 가짜 해석 Worker(화면 쪽) — 실제 워커 본문(parse.worker)에 건넨다. 검사 워커는 이 시험에서 만들지 않는다 */
class FakeWorker {
  static parses = 0;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  terminated = false;
  postMessage(m: Msg): void {
    if (m.type === 'parse') FakeWorker.parses++;
    setTimeout(() => {
      if (this.terminated) return;
      live = this;
      void parseCtx.onmessage?.({ data: m });
    }, 0);
  }
  /** 끝낸 워커는 건네지 않는다(브라우저 꼴) */
  reply(data: Msg): void {
    if (!this.terminated) this.onmessage?.({ data });
  }
  terminate(): void {
    this.terminated = true;
  }
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;
const saved = { worker: g.Worker };

beforeAll(async () => {
  // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(271차와 같은 목록)
  await import('opencad-viewer3d/mergegl');
  await import('opencad-viewer3d/pickpreview');
  await import('../../src/app/viewerkit');
  await import('../../src/app/tangent');
  await import('../../src/app/export');
  await import('../../src/app/selink');
  await import('../../src/app/explodebar');
  await import('../../src/facesurf');
  // 워커 본문은 들여올 때 self를 잡는다(254·267·271차 꼴)
  vi.stubGlobal('self', parseCtx);
  await import('../../src/worker/parse.worker');
  vi.unstubAllGlobals();
  g.Worker = FakeWorker;
});

afterAll(() => {
  g.Worker = saved.worker;
});

/** 앱이 쓰는 꼴만 가진 로컬 파일(jsdom File에는 arrayBuffer가 없다 — 253·271차와 같음). state.broken이면 읽기가 NotReadableError(연 뒤 디스크에서 고친 파일), wait는 읽기를 쥔 약속 */
function fileOf(name: string, state: { broken: boolean } = { broken: false }, wait?: Promise<void>): File {
  return {
    name,
    size: SAMPLE.length,
    type: '',
    lastModified: 0,
    arrayBuffer: async () => {
      await wait;
      if (state.broken) throw new DOMException('The requested file could not be read, typically due to permission problems that have occurred after a reference to a file was acquired.', 'NotReadableError');
      return SAMPLE.slice().buffer;
    },
    slice: (s?: number, e?: number) => ({ arrayBuffer: async () => SAMPLE.slice(s, e).buffer }),
  } as unknown as File;
}

/** 앱 안쪽(시험에서만 읽는다) */
interface Inner {
  client: { busy: boolean };
  source: { name: string; quality: string } | null;
  busyEl: HTMLElement;
}

describe('286차 2부 실제 앱: 다시 삼각화·열기 실패 뒤 곡면 품질 설정이 연 문서와 같고 덮개가 닫히며 다시 할 수 있다(G1)', () => {
  let root: HTMLElement;
  let app: StepApp;
  let inner: Inner;
  let unlocalize: (() => void) | null = null;
  const view = {
    getContext: HTMLCanvasElement.prototype.getContext,
    rect: Element.prototype.getBoundingClientRect,
    ro: g.ResizeObserver,
    mm: g.matchMedia,
  };
  /** A의 읽기 상태(다시 읽기에서 깨뜨린다) */
  const aState = { broken: false };

  beforeAll(async () => {
    fast = fastApp();
    // jsdom에 없는 ResizeObserver·matchMedia는 하는 일 없는 꼴로(253~285차와 같음 — 넓은 화면: 패널이 열린다)
    g.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
    g.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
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
    // 앞 문서 A(예제와 같은 바이트 — 보통 품질)
    expect(await app.openFile(fileOf('a286.stp', aState))).toBe(true);
    await until('A 적분 중', () => app.doc?.props.state === 'done');
    await settle();
  }, 20_000);

  afterAll(() => {
    closeMenu();
    closeDialog();
    unlocalize?.();
    root.remove();
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = view.getContext;
    Element.prototype.getBoundingClientRect = view.rect;
    g.ResizeObserver = view.ro;
    g.matchMedia = view.mm;
    fast.restore();
  });

  let fast: ReturnType<typeof fastApp>;
  /** 앱이 할 일이 없을 때까지(idle.ts) */
  const settle = (): Promise<void> => fast.settle();
  /** 조건이 설 때까지(상한 5 s) */
  function until(what: string, ok: () => boolean): Promise<void> {
    return vi.waitFor(
      () => {
        if (!ok()) throw new Error(what);
      },
      { timeout: 5_000, interval: 10 },
    );
  }
  const toasts = (): HTMLElement => root.querySelector<HTMLElement>('.toasts')!;
  /** 알림 [종류, 글](차례 그대로) */
  const shown = (): [string, string][] =>
    [...toasts().children].map((t) => [['info', 'warn', 'error'].find((k) => t.classList.contains(k)) ?? '?', t.querySelector(':scope > span')?.textContent ?? '']);
  /** 다 끝남: 여는 중 아님·덮개 닫힘·해석 빔 */
  const idle = (): boolean => !app.loading && inner.busyEl.hidden && !inner.client.busy;
  /** 표시 설정 상자의 「곡면 품질」 칸(열어서 읽고 — 고르면 바꾼다) */
  function pickQuality(value?: string): string | undefined {
    app.showDisplaySettings();
    const sel = document.querySelector<HTMLSelectElement>('dialog select[aria-label="곡면 품질"]');
    const now = sel?.value;
    if (sel && value !== undefined) {
      sel.value = value;
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    }
    return now;
  }
  /** 곡면 품질을 보통으로 되돌린다(뒤 시험이 같은 출발점에서) */
  async function backToNormal(): Promise<void> {
    aState.broken = false;
    app.setDisplay({ quality: 'normal' });
    await until('보통 품질로 아직 돌아오지 않음', () => idle() && inner.source?.quality === 'normal');
    closeDialog();
    await settle();
  }

  it('G1(다) 다시 삼각화가 파일 다시 읽기 실패로 끝나면 오류 알림·덮개 닫힘, 곡면 품질 설정이 연 문서 값(보통)으로 — 같은 값을 다시 고르면 다시 삼각화', async () => {
    const d = app.doc!;
    expect([d.name, inner.source?.quality, app.displaySettings.quality]).toEqual(['a286.stp', 'normal', 'normal']);
    toasts().replaceChildren();
    const bad: string[] = [];
    const parses = FakeWorker.parses;
    try {
      aState.broken = true;
      // 표시 설정 상자에서 「세밀」을 고른다 → 다시 읽기가 실패
      pickQuality('fine');
      if (!app.loading) bad.push('고른 뒤 다시 삼각화가 시작되지 않음');
      await until('실패한 다시 삼각화가 아직 끝나지 않음', () => idle());
      await settle();
      const errors = shown().filter(([k, t]) => k === 'error' && t.includes('파일을 열지 못했습니다.'));
      if (errors.length !== 1) bad.push(`오류 알림 ${errors.length}개(하나여야): ${JSON.stringify(shown())}`);
      if (!inner.busyEl.hidden || app.loading) bad.push('「여는 중」 덮개가 남음');
      if (app.doc !== d) bad.push('연 문서가 바뀜');
      if (FakeWorker.parses !== parses) bad.push('실패한 읽기 뒤에 해석을 보냄');
      if (inner.source?.quality !== 'normal') bad.push(`연 문서 품질 ${inner.source?.quality}`);
      if (app.displaySettings.quality !== 'normal') bad.push(`곡면 품질 설정이 연 문서 값으로 돌아가지 않음: ${app.displaySettings.quality}`);
      if (readDisplaySettings(localStorage).quality !== 'normal') bad.push(`저장한 곡면 품질 ${readDisplaySettings(localStorage).quality}`);
      closeDialog();
      const picked = pickQuality();
      if (picked !== 'normal') bad.push(`다시 연 설정 상자의 곡면 품질 ${picked}`);
      // 다시 하기: 파일을 읽을 수 있게 되면 같은 값(세밀)을 다시 골라 다시 삼각화(전에는 설정이 이미 그 값이라 바뀜이 없었다)
      aState.broken = false;
      pickQuality('fine');
      if (!app.loading) bad.push('같은 값(세밀)을 다시 골라도 다시 삼각화하지 않음');
      else await until('다시 삼각화가 아직 끝나지 않음', () => idle() && inner.source?.quality === 'fine');
    } finally {
      await backToNormal();
    }
    expect(bad).toEqual([]);
  }, 30_000);

  it('G1(다) 여는 중 곡면 품질을 바꾼 뒤 그 열기가 읽기 실패로 끝나면 앞 문서 그대로·설정도 앞 문서 값(보통)·덮개 닫힘', async () => {
    const d = app.doc!;
    toasts().replaceChildren();
    const bad: string[] = [];
    let fail!: (e: unknown) => void;
    const wait = new Promise<void>((_, rej) => (fail = rej));
    try {
      const p = app.openFile(fileOf('b286.stp', { broken: false }, wait));
      if (!app.loading) bad.push('B 열기가 시작되지 않음');
      // 여는 중에 「세밀」 — 그때 부른 다시 삼각화는 여는 중이라 돌려보낸다(그 열기의 끝이 견준다 — 178차)
      app.setDisplay({ quality: 'fine' });
      fail(new DOMException('The requested file could not be read.', 'NotReadableError'));
      if ((await p) !== false) bad.push('B 열기가 false가 아님');
      await until('B 열기가 아직 끝나지 않음', () => idle());
      await settle();
      if (!shown().some(([k, t]) => k === 'error' && t.includes('b286.stp') && t.includes('파일을 열지 못했습니다.'))) bad.push(`B 오류 알림 없음: ${JSON.stringify(shown())}`);
      if (!inner.busyEl.hidden || app.loading) bad.push('「여는 중」 덮개가 남음');
      if (app.doc !== d || inner.source?.name !== 'a286.stp') bad.push('앞 문서가 바뀜');
      if (app.displaySettings.quality !== inner.source?.quality) bad.push(`곡면 품질 설정 ${app.displaySettings.quality} ≠ 연 문서 ${inner.source?.quality}`);
    } finally {
      await backToNormal();
    }
    expect(bad).toEqual([]);
  }, 30_000);
});

// ───────────────────────── 3부: 뷰어 조각 EntClosest ─────────────────────────

describe('286차 3부: 개체 측정 최소 거리(EntClosest)가 멈춘 것이 아닌 실패에 「구하는 중」으로 남지 않는다(G2)', () => {
  /** 마이크로태스크만 비운다(ci-guard 13번 예외 — 이벤트 고리를 넘기지 않음): 던진 run의 거절 처리기까지 */
  async function microtasks(): Promise<void> {
    for (let i = 0; i < 20; i++) await Promise.resolve();
  }
  // 면(해석적으로 못 잼 — 곡면)과 다른 그물의 점: 고른 개체 사이·부품 사이 둘 다 찾는 짝. 면 모양은 앱이 만든다(pickedShape — meshOf)
  const face = { meshId: 'm1', face: 0, stepId: 1, kind: 'b_spline_surface', triStart: 0, triangles: 1, area: 1, perimeter: 1, exact: false, center: [0, 0, 0], boundary: new Float32Array(0) } as FacePick;
  const A: Picked = { meshId: 'm1', what: 'face', title: '면', entity: null, point: [0, 0, 0], face };
  const B: Picked = { meshId: 'm2', what: 'point', title: '점', entity: null, point: [1, 0, 0] };
  const v = { closestPointsAsync: async () => null };
  /** 큰 면의 BVH를 만들다 메모리가 모자람(코어 closestPart·buildBvh — 동기로 던짐) */
  const meshOf = (): never => {
    throw new RangeError('Array buffer allocation failed');
  };

  it('면 모양을 만들다 던지면 later 한 번·바쁨 풂(다시 물으면 답 없음 — 누른 점 사이 거리로), 멈춘 짝은 later 없음', async () => {
    const bad: string[] = [];
    const E = new EntClosest();
    const key = {};
    const later = vi.fn();
    if (E.get(key, A, B, v as never, meshOf, later) !== null) bad.push('처음 물음이 null이 아님(구하기 시작 전)');
    await microtasks();
    if (later.mock.calls.length !== 1) bad.push(`later ${later.mock.calls.length}번(한 번이어야 — 「구하는 중」에 남음)`);
    const near = E.get(key, A, B, v as never, meshOf, later);
    if (!near) bad.push('다시 물어도 null(바쁨이 남음)');
    else if (near.closest?.(A, B) !== null || near.parts?.('m1', 'm2') !== null) bad.push('답 없음(null)이 아님');
    // 멈춘 짝(cancel — 새 짝·지우기·문서 바꾸기): 그대로 later 없음
    const E2 = new EntClosest();
    const later2 = vi.fn();
    E2.get({}, A, B, v as never, meshOf, later2);
    E2.cancel();
    await microtasks();
    if (later2.mock.calls.length) bad.push(`멈춘 짝의 later ${later2.mock.calls.length}번`);
    expect(bad).toEqual([]);
  });
});

// ───────────────────────── 끝: 처리하지 않은 거절·예외 ─────────────────────────

/** 잡히지 않은 약속 거부·예외(process·창) — 파일 처음부터(위 describe의 beforeAll보다 먼저 건다) */
const uncaught: string[] = [];
const onRejection = (r: unknown): void => void uncaught.push(`unhandledRejection: ${errorText(r)}`);
const onException = (e: unknown): void => void uncaught.push(`uncaughtException: ${errorText(e)}`);
const onWindowError = (ev: ErrorEvent): void => void uncaught.push(`window error: ${ev.message}`);
process.on('unhandledRejection', onRejection);
process.on('uncaughtException', onException);
window.addEventListener('error', onWindowError);
afterAll(() => {
  process.off('unhandledRejection', onRejection);
  process.off('uncaughtException', onException);
  window.removeEventListener('error', onWindowError);
});

describe('286차 끝', () => {
  it('처음부터 처리하지 않은 약속 거절·잡히지 않은 예외가 없다', async () => {
    await new Promise((r) => setTimeout(r, 0));
    expect(uncaught).toEqual([]);
  });
});
