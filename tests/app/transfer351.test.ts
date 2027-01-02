// @vitest-environment jsdom
/**
 * 351차(창↔워커 큰 자료 복제·옮김 감사 — NC 340차와 같은 주제, 리드가 적어 둔 기준): 큰 자료(파일 바이트·해석 결과 장면·질량 속성 값·곡면 정의·간섭 검사 그물·간섭 결과)가
 * 창과 워커 사이를 postMessage로 오갈 때 ① 옮김 대신 복제로 두 벌 생기지 않는지(둠은 옮김 표의 까닭 — 보낸 쪽이 계속 씀), ② 옮겨 떼어진 버퍼(byteLength 0)를 보낸 쪽이
 * 다시 읽지 않는지(다시 읽기·다시 해석·적분·곡면 정의가 그대로), ③ 같은 큰 자료를 두 번 복제하지 않는지, ④ 큰 글을 글로 보내지 않는지, ⑤ 작은 알림이 큰 자료를 싣지 않는지.
 * - 1부 소스 글: src `postMessage(` 11줄과 감싼 `post(` 줄마다 옮김 목록 유무가 옮김 표(.runtime/r351/progress.md T1~T11)와 같다 — 새 자리는 판정과 함께 표에 더해야 통과.
 * - 2부 실제 앱(StepApp — jsdom, 실제 코어·가짜 WebGL2): 가짜 Worker가 실제 워커 본문(parse.worker·check.worker — 가짜 self, workerend254 꼴)과 이어 주며 메시지를
 *   브라우저처럼 structuredClone(m, { transfer })로 건넨다(옮긴 버퍼는 보낸 쪽에서 떼어져 byteLength 0 — 그동안 propsflow 꼴 시험은 옮김 없이 복제만 했다).
 *   건네기 전에 메시지 안 버퍼를 훑어 옮김·복제 바이트를 센다(영역을 가리지 않는 꼴 — Object.prototype.toString·ArrayBuffer.isView).
 *   길: 파일 열기·여러 파일·다시 읽기(곡면 품질 두 번)·계산 켜기(질량 속성 적분·곡면 정의·간섭 검사)·다른 영역(창)이 만든 파일 버퍼. 큰 버퍼는 만들지 않고 작은 모형으로 비율만.
 *   jsdom 환경에서도 structuredClone은 이 영역으로 받는다 — 화면 쪽 판정(doc.ts isFaceTable의 instanceof)이 같은 영역이라 다시 담지 않아도 된다(문서가 열림으로 확인).
 * 어긴 것 목록 전체를 메시지로 낸다. ci-guard 5번(앱이 기다리지 않고 받는 조각은 먼저)·13번(기다림은 조건과 마감)·18·19번(가짜는 파일 끝에 되돌림 — 앱 시계는 setupFiles).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import type { StepDoc } from '../../src/app/doc';
import { closeMenu } from '../../src/app/menu';
import { stepToScene, type StepFaceTable, type StepMeta } from '../../src/scene';
import { cube, StepText } from '../stepText';
import { roofBlock } from './facescene';
import { fake2d, fakeGL } from './fakeview';

const ROOT = join(__dirname, '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
const LIMIT_MS = 8_000;

/**
 * 옮김 표(T1~T11): [파일, 줄 조각, 옮김 목록이 있는가, 까닭] — src의 postMessage(·감싼 post( 줄은 모두 여기 있어야 한다(한 줄이 둘 이상에 걸리면 안 된다)
 */
const SITES: [file: string, at: string, transfer: boolean, why: string][] = [
  ['src/app/client.ts', "w.postMessage(req, 'bytes' in body ? [body.bytes] : []);", true, 'T1 파일 바이트 — 옮김(크기는 옮기기 전에 읽고, 다시 읽기는 read()가 새 버퍼). 555차 bundle은 File 참조뿐(바이트 없음)'],
  ['src/app/client.ts', 'w.postMessage(req);', false, 'T6 곡면 정의·적분 요청 — id·type뿐'],
  ['src/worker/parse.worker.ts', 'ctx.postMessage(msg, transfer);', true, '감싼 post — 옮김 목록을 받아 넘김'],
  ['src/worker/parse.worker.ts', "post({ id, type: 'progress'", false, 'T5 진행 — 수·단계 글'],
  ['src/worker/parse.worker.ts', 'post(msg(results), collectTransfers(results, TRANSFER_MAX));', true, 'T3 끝낸 입체 값 — 옮김(take()가 비움)'],
  ['src/worker/parse.worker.ts', 'post(msg([]));', false, 'T3 값을 꺼내지 못한 드문 길 — 값 없음'],
  ['src/worker/parse.worker.ts', "post({ id: req.id, type: 'surfaces', data });", false, 'T4 둠 — 워커가 같은 곡면으로 질량 속성을 적분하는 중일 수 있다(facesurf.ts)'],
  ['src/worker/parse.worker.ts', "post({ id: req.id, type: 'surfaces', data: null });", false, 'T4 실패 길 — 값 없음'],
  ['src/worker/parse.worker.ts', "post({ id: req.id, type: 'done', result }, collectTransfers(result, TRANSFER_MAX));", true, 'T2 장면 — 옮김(4,096개 넘는 작은 버퍼만 복제 — 48차 측정)'],
  ['src/worker/parse.worker.ts', "post({ id: req.id, type: 'done', result });", false, 'T2 이전이 막힌 드문 길 — 복사로'],
  ['src/worker/parse.worker.ts', "post({ id: req.id, type: 'error', message: errorText(e) });", false, '오류 글'],
  ['src/worker/parse.worker.ts', "post({ id: req.id, type: 'mesh', result }, result.data.byteLength ? [result.data] : []);", true, 'T12 STEP STL 변환 쪽 STL·OBJ 바이트 — 옮김(워커에 남기지 않음, 빈 결과는 목록 없음)'],
  ['src/worker/parse.worker.ts', "post({ id: req.id, type: 'bundle', result:", false, '555차 묶은 ZIP — Blob 참조와 글(버퍼 없음)'],
  ['src/worker/parse.worker.ts', "post({ id: 0, type: 'error', message: '' })", false, '풀지 못함 알림'],
  ['src/app/app.ts', 'w.postMessage(req);', false, 'T7 둠 — 간섭 검사 그물(positions·indices)과 면 표(546차)는 문서가 그리기·고르기·측정·단면·내보내기에 계속 쓴다(옮기면 떼어짐)'],
  ['src/worker/check.worker.ts', "type: 'progress', done, total", false, 'T8 진행 — 수'],
  ['src/worker/check.worker.ts', "type: 'pairs', result", false, 'T9 쌍 목록 — 수 배열(옮길 버퍼 없음)'],
  ['src/worker/check.worker.ts', "type: 'done', result", false, 'T9 겹친 부피 — 351차: 강조 삼각형은 다시 싣지 않음(③)'],
  ['src/worker/check.worker.ts', "type: 'error', message: e instanceof Error", false, 'T10 오류 글'],
  ['src/worker/check.worker.ts', "ctx.onmessageerror = () => ctx.postMessage({ id: 0, type: 'error', message: '' }", false, 'T10 풀지 못함 알림'],
  ['src/app/setjob.ts', 'if (fresh && this.first) w.postMessage({ id: 0, ...this.first() });', false, 'T21 곡면의 식(590차) — 워커를 새로 띄울 때마다 보내므로 복제'],
  ['src/app/setjob.ts', 'w.postMessage({ id, ...what });', false, 'T21 부품 하나의 그물 · 면 표 · 모서리 표(590차) — 문서가 계속 쓰는 것이라 복제(T7과 같음)'],
  ['src/worker/project.worker.ts', "type: 'part', result: drawPart(", false, 'T21 그 부품의 쪽 — 글(버퍼 없음)'],
  ['src/worker/project.worker.ts', "type: 'read', result: readOne(", false, 'T27 검사표에 적을 구멍과 전체 치수(598차) — 수와 글(버퍼 없음)'],
  ['src/app/stepsave.ts', "type: 'extract', file:", false, 'T20 원본(589차) — Blob 참조와 고른 부품의 번호 · 자리(버퍼 없음)'],
  ['src/app/scrubview.ts', 'w.postMessage(ask);', false, 'T62 원본(625차) — Blob 참조와 담을 부품의 번호 · 자리 · 견줄 수(버퍼 없음). 626차: 보이지 않는 부품을 찾을 그물 — 문서가 계속 쓰는 정점이라 복제(T7과 같음)'],
  ['src/app/hoseview.ts', "this.worker.postMessage({ id, type: 'hose',", false, 'T63 호스와 케이블(626차) — 처음 한 번의 부품은 문서가 계속 쓰는 정점 · 면 표라 복제(T7과 같음), 그 뒤로는 줄의 수뿐'],
  ['src/app/hosemoveview.ts', "w.postMessage({ id, type: 'ride',", false, 'T64 움직일 때의 호스(627차) — 기구와 붙잡은 자리의 수뿐(버퍼 없음)'],
  ['src/worker/hose.worker.ts', 'const tell = (m: HoseAnswer | RideAnswer): void => ctx.postMessage(m);', false, 'T63 줄마다의 답(626차) · 구간마다의 답(627차) — 수뿐(버퍼 없음)'],
  ['src/worker/compare.worker.ts', 'const tell = (m: StepAnswer | ScrubAnswer | UnseenAnswer): void => ctx.postMessage(m);', false, 'T20 저장할 파일 — Blob 참조와 글(버퍼 없음). 625차: 정보를 지운 STEP과 남은 글자의 목록도'],
  ['src/app/flatview.ts', "type: 'sheets', shapes }", false, 'T19 판금을 찾을 형상(588차) — 문서가 계속 쓰는 정점 · 면 표라 복제(T7과 같음)'],
  ['src/worker/check.worker.ts', "type: 'sheets', sheets }", false, 'T19 펼칠 조각과 윤곽 — 수 배열(옮길 버퍼 없음)'],
  ['src/app/findgroup.ts', 'w.postMessage({ id, ...ask });', false, 'T22 끼움 · 체결 부품을 찾을 형상과 자리(591 · 593차) — 문서가 계속 쓰는 정점 · 면 표라 복제(T7과 같음)'],
  ['src/worker/check.worker.ts', "type: 'fits', result }", false, 'T22 찾은 짝 — 수(옮길 버퍼 없음)'],
  ['src/worker/check.worker.ts', "type: 'gears', result }", false, 'T22 읽은 기어와 맞물림(630차) — 수와 이 하나의 반쪽 점들(작아 복제)'],
  ['src/worker/check.worker.ts', "type: 'glands', result }", false, 'T22 찾은 홈과 O링(629차) — 수(옮길 버퍼 없음)'],
  ['src/worker/check.worker.ts', "type: 'fasteners', result }", false, 'T22 찾은 꼴과 볼트가 지나는 것(593차) — 수(옮길 버퍼 없음)'],
  ['src/app/millwas.ts', 'w.postMessage({ id, ...ask });', false, 'T30 앞 판의 깎는 방향을 잴 형상(605차) — 견준 뒤에도 앞 판의 장면이 쓰는 정점 · 면 표라 복제(T28과 같음)'],
  ['src/worker/print.worker.ts', 'const say = (m: PrintResponse, transfer: Transferable[] = []): void => ctx.postMessage(m, transfer);', true, 'T31 놓는 쪽마다의 값과 삼각형마다의 칠(605차) — 칠의 버퍼는 옮김, 나머지는 수'],
  ['src/app/weldwas.ts', 'w.postMessage({ id, ...ask } satisfies WeldRequest);', false, 'T28 앞 판에서 이음을 찾을 형상(604차) — 견준 뒤에도 앞 판의 장면이 쓰는 정점 · 면 표라 복제(T7과 같음)'],
  ['src/worker/mill.worker.ts', 'const say = (m: MillResponse, transfer: Transferable[] = []): void => ctx.postMessage(m, transfer);', true, 'T29 방향과 치수의 값, 칠할 칸의 배열(604차) — 칠의 버퍼는 옮김, 나머지는 수'],
  ['src/app/bendwas.ts', "type: 'tubes', shapes: ask.shapes.map(", false, 'T27 앞 판에서 관을 찾을 형상(603차) — 견준 뒤에도 앞 판의 장면이 쓰는 정점 · 면 표라 복제(T7과 같음)'],
  ['src/worker/check.worker.ts', "type: 'welds', result }", false, 'T22 찾은 이음의 선과 길이(603차) — 수(옮길 버퍼 없음)'],
  ['src/app/quoteview.ts', "type: 'stocks', shapes }", false, 'T23 소재를 찾을 형상(592차) — 문서가 계속 쓰는 정점 · 면 표라 복제(T7과 같음)'],
  ['src/app/askwork.ts', 'w.postMessage(ask(id));', false, 'T34 판금을 찾을 형상과, 앉힐 부품의 꺾은선(606차) · 접을 판의 조각과 이음(607차) · 구멍을 찾을 형상(608차) — 문서와 창이 계속 쓰므로 복제(T7과 같음)'],
  ['src/worker/pack.worker.ts', 'const say = (m: PackResponse): void => ctx.postMessage(m);', false, 'T39 놓인 자리와 방향의 수들(614차) — 옮길 버퍼가 없음'],
  ['src/worker/coat.worker.ts', "const say = (m: CoatResponse): void => ctx.postMessage(m, m.type === 'coat' ? m.found.coat.bodies.flatMap(", true, 'T40 나눈 면의 삼각형과 상태(615차) — 그 버퍼를 옮김'],
  ['src/worker/pull.worker.ts', 'const say = (m: PullWorkerResponse): void => ctx.postMessage(m);', false, 'T41 찾은 볼트 · 끼움과 걸음(616차) — 수 몇 개씩의 객체라 옮길 버퍼가 없음'],
  ['src/worker/made.worker.ts', 'const say = (m: MadeResponse, transfer: Transferable[] = []): void => ctx.postMessage(m, transfer);', true, 'T42 겹쳐 그릴 모서리와 삼각형(617차) — 그 버퍼 셋을 옮김. 찾은 줄과 요약은 수 몇 개씩의 객체'],
  ['src/app/madeview.ts', "this.open().postMessage({ id: turn, type: 'find',", false, 'T43 지금 문서와 고른 파일들(617차) — File · Blob 참조와 수(버퍼 없음)'],
  ['src/app/madeview.ts', "this.open().postMessage({ id, type: 'show',", false, 'T43 겹쳐 볼 파일 하나(617차) — File · Blob 참조와 수(버퍼 없음)'],
  ['src/worker/drain.worker.ts', "const say = (m: DrainResponse): void => ctx.postMessage(m, m.type === 'drain' ? m.result.pools.map((p) => p.skin.buffer) : []);", true, 'T38 고임마다의 겉(612차) — 그 버퍼를 옮김'],
  ['src/worker/pinch.worker.ts', "const say = (m: PinchResponse): void => ctx.postMessage(m, m.type === 'pinches' ? m.answer.list.flatMap((p) => [p.spots.buffer, ...(p.twin ?? []).map((t) => t.spots.buffer)]) : []);", true, 'T44 물리는 데마다의 칸(619차. 둘 다 움직이면 상대 쪽의 칸까지 — 623차) — 그 버퍼를 옮김'],
  ['src/worker/torch.worker.ts', 'const say = (m: TorchResponse): void => ctx.postMessage(m);', false, 'T37 이음마다의 답과 진행(611차) — 수 몇 개씩의 객체라 옮길 버퍼가 없음'],
  ['src/worker/wrench.worker.ts', 'const say = (m: WrenchResponse): void => ctx.postMessage(m);', false, 'T36 볼트마다의 답과 진행(609차) — 수 몇 개씩의 객체라 옮길 버퍼가 없음'],
  ['src/worker/fold.worker.ts', 'const say = (m: FoldResponse): void => ctx.postMessage(m);', false, 'T35 접는 걸음과 진행(607차) — 수 몇 개씩의 객체라 옮길 버퍼가 없음'],
  ['src/worker/nest.worker.ts', 'const say = (m: NestResponse): void => ctx.postMessage(m);', false, 'T34 놓은 자리와 진행(606차) — 수 몇 개씩의 객체라 옮길 버퍼가 없음'],
  ['src/worker/check.worker.ts', "type: 'tubes', result }", false, 'T23 찾은 관의 가운데 선(602차) — 수(옮길 버퍼 없음)'],
  ['src/worker/check.worker.ts', "type: 'stocks', list }", false, 'T23 찾은 소재 · 판금 · 구멍 — 수 배열(옮길 버퍼 없음)'],
  ['src/app/revise.ts', "type: 'revise', old: { name: file.name, data: file }", false, 'T24 앞 판의 파일과 지금 문서의 원본(595차) — Blob 참조(버퍼 없음)'],
  ['src/worker/compare.worker.ts', 'const tell = (m: ReviseResponse, transfer: Transferable[] = []): void => ctx.postMessage(m, transfer);', true, 'T24 읽은 앞 판의 장면과 견준 답 — 큰 버퍼는 옮김(T2와 같은 문턱), 진행과 오류는 글'],
  ['src/app/moldview.ts', 'w.postMessage({ id, shapes: this.ids.map(', false, 'T25 두께와 구배를 잴 바디(596차) — 문서가 계속 쓰는 정점 · 면 표라 복제(T7과 같음)'],
  ['src/app/linkview.ts', "this.worker.postMessage({ id: ++this.seq, type: 'gap',", false, 'T60 보려는 틈이 바뀌면 다시 묻기(622차) — 수 하나'],
  ['src/app/linkview.ts', 'w.postMessage({ id: ++this.seq, type, gap: this.wanted(), ...this.sent!.ask } satisfies MoveRequest);', false, 'T60 이어 움직이는 동안 걸리는 데를 찾을 바디들(621차) — 문서가 계속 쓰는 정점 · 면 표라 복제(T7과 같음)'],
  ['src/app/linkview.ts', "this.worker.postMessage({ id: ++this.seq, type: 'pose',", false, 'T60 지금 자세와 볼 짝의 번호(621차) — 수 몇 개'],
  ['src/app/moveview.ts', 'w.postMessage({ id: ++this.seq, ...ask });', false, 'T26 끼움의 축을 찾을 형상(597차) — 문서가 계속 쓰는 정점 · 면 표라 복제(T7과 같음)'],
  ['src/app/moveview.ts', "w.postMessage({ id, type, shapes,", false, 'T26 걸리는 데를 찾을 바디들(597차) — 문서가 계속 쓰는 정점 · 면 표라 복제(T7과 같음)'],
  ['src/app/moveview.ts', "this.worker!.postMessage({ id: ++this.seq, type: 'pose',", false, 'T26 지금 자세와 볼 짝의 번호(597차) — 수 몇 개'],
  ['src/worker/move.worker.ts', 'const say = (m: MoveResponse): void => ctx.postMessage(m);', false, 'T26 걸린 자리들과 진행(597차) — 수와 글'],
  ['src/worker/mold.worker.ts', 'const say = (m: MoldResponse, transfer: Transferable[] = []): void => ctx.postMessage(m, transfer);', true, 'T25 자리와 면의 값, 칠할 칸의 배열(596차) — 칠의 버퍼는 옮김, 진행과 오류는 글'],
  ['src/app/holesview.ts', "type: 'holes', shapes }", false, 'T13 구멍 찾기 형상(557차) — 문서가 계속 쓰는 정점 · 면 표라 복제(T7과 같음)'],
  ['src/worker/check.worker.ts', "type: 'holes', holes }", false, 'T13 찾은 구멍 — 수 배열(옮길 버퍼 없음)'],
  ['src/app/unmakerun.ts', "type: 'unmake', ...ask }", false, 'T17 떼는 차례를 찾을 그물 · 면 표(582차) — 문서가 계속 쓰므로 복제(T7과 같음)'],
  ['src/worker/check.worker.ts', "type: 'unmade', result }", false, 'T17 부품마다 옮길 거리 — 수 배열(옮길 버퍼 없음)'],
  ['src/app/steporder.ts', "type: 'order', ...(shape", false, 'T18 조립 차례를 셈할 그물 · 면 표와 고친 단계(587차) — 문서가 계속 쓰므로 복제(T7과 같음)'],
  ['src/worker/check.worker.ts', "type: 'ordered', sheet:", false, 'T18 단계마다의 그물 번호와 옮길 거리 — 수 배열(옮길 버퍼 없음)'],
  ['src/app/projectrun.ts', "type: 'project', ...projectRequest(", false, 'T14 투영할 그물 · 면 표 · 모서리 표(562차) — 문서가 계속 쓰므로 복제(T7과 같음)'],
  ['src/worker/project.worker.ts', "type: 'progress', done, total", false, 'T14 진행 — 수'],
  ['src/worker/project.worker.ts', "type: 'project', result: draw(tell) }", false, 'T14 만든 DXF 글과 수(옮길 버퍼 없음)'],
  ['src/worker/project.worker.ts', "type: 'many', steps", false, 'T14 조립 차례의 쪽이 많다(584차) — 수 둘'],
  ['src/app/projectrun.ts', "type: 'go' }", false, 'T14 그려도 된다는 답(584차)'],
  ['src/worker/project.worker.ts', "type: 'error', message: e instanceof Error", false, 'T14 오류 글'],
  ['src/worker/project.worker.ts', "ctx.onmessageerror = () => ctx.postMessage({ id: 0, type: 'error', message: '' }", false, 'T14 풀지 못함 알림'],
  ['src/app/compareview.ts', 'w.postMessage(req);', false, 'T15 견줄 두 파일(566차) — File·Blob 참조와 글(버퍼 없음)'],
  ['src/app/compareview.ts', 'this.worker.postMessage({ id: this.turn, row: k } satisfies', false, 'T15 달라진 면을 물을 줄(567차) — 수 둘'],
  ['src/app/compareview.ts', 'this.worker.postMessage({ id: this.turn, row: k, draw: true }', false, 'T15 그림을 물을 줄(570차) — 수 둘과 깃발'],
  ['src/worker/compare.worker.ts', 'const post = (m: CompareResponse, transfer: Transferable[] = []): void => ctx.postMessage(m, transfer);', true, 'T15 달라진 것과 겹쳐 그릴 앞 판의 형상 · 달라진 면의 테두리(567차) — 옮김(워커에 남길 까닭이 없다), 진행 · 오류는 수와 글'],
  ['src/app/entpick.ts', 'ch.port2.postMessage(0);', false, 'T11 MessageChannel 신호 — 0'],
];
/** dir 아래 .ts 전부(저장소 기준 경로, 이름 차례) */
function tsFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir))
    .sort()
    .flatMap((n) => (statSync(join(ROOT, dir, n)).isDirectory() ? tsFiles(`${dir}/${n}`) : n.endsWith('.ts') ? [`${dir}/${n}`] : []));
}

/** 줄의 첫 보내기 호출(postMessage( 또는 감싼 post()이 받는 인자 수(괄호·대괄호·중괄호·따옴표 안 쉼표는 세지 않음) */
function argCount(line: string): number {
  const m = /\b(?:postMessage|post)\(/.exec(line);
  if (!m) return 0;
  let depth = 0;
  let args = 1;
  let quote = '';
  for (let i = m.index + m[0].length; i < line.length; i++) {
    const c = line[i]!;
    if (quote) {
      if (c === quote && line[i - 1] !== '\\') quote = '';
      continue;
    }
    if (c === "'" || c === '"' || c === '`') quote = c;
    else if ('([{'.includes(c)) depth++;
    else if (')]}'.includes(c)) {
      if (depth === 0) return line.slice(m.index + m[0].length, i).trim() ? args : 0;
      depth--;
    } else if (c === ',' && depth === 0) args++;
  }
  return args;
}

describe('351차 1부 소스 글: 보내기 자리마다 옮김 목록 유무가 옮김 표와 같다', () => {
  it('postMessage( 64줄(615차 하나 + 614차 하나 + 612차 하나 + 611차 하나 + 609차 하나 + 607차 하나 + 606차 둘 + 605차 둘 + 604차 둘 + 603차 둘 + 602차 하나 + 598차 하나 + 앞 차수까지 48: 리드 셈 11 + 557차 둘 + 562차 다섯 + 566차 둘 + 567차 하나 + 570차 하나 + 582차 둘 + 584차 둘 + 587차 둘 + 588차 둘 + 589차 둘 + 590차 셋 + 591차 둘 + 592차 둘 + 593차 하나 + 595차 둘 + 596차 둘 + 597차 넷)·감싼 post( 줄 — 표 밖 자리 0·판정 어긋남 0·낡은 표 줄 0, new Worker 파일 12, 옮김 목록 판정(collectTransfers)은 해석·견주기 워커 안에서만', () => {
    const bad: string[] = [];
    const used = new Set<number>();
    let calls = 0;
    const src = tsFiles('src');
    for (const f of src) {
      read(f)
        .split('\n')
        .forEach((line, i) => {
          // 감싼 post(는 그것을 둔 해석 워커에서만 센다(다른 파일의 post(는 다른 뜻)
          const call = line.includes('postMessage(') || (f === 'src/worker/parse.worker.ts' && /\bpost\(/.test(line));
          if (/^\s*(?:\/\/|\*)/.test(line) || !call || /function post\(/.test(line)) return;
          if (line.includes('postMessage(')) calls++;
          const hits = SITES.map((s, k) => [s, k] as const).filter(([s]) => s[0] === f && line.includes(s[1]));
          if (hits.length !== 1) return void bad.push(`표 밖 자리(또는 겹침 ${hits.length}) ${f}:${i + 1} ${line.trim()}`);
          const [s, k] = hits[0]!;
          used.add(k);
          if (argCount(line) >= 2 !== s[2]) bad.push(`판정 어긋남 ${f}:${i + 1} 옮김 목록 ${argCount(line) >= 2 ? '있음' : '없음'} — 표는 ${s[2] ? '있음' : '없음'}(${s[3]})`);
        });
    }
    SITES.forEach((s, k) => {
      if (!used.has(k)) bad.push(`낡은 표 줄: ${s[0]} ${s[1]}`);
    });
    if (calls !== 78) bad.push(`postMessage( 줄 ${calls} — 78이어야(630차 하나 + 629차 하나 + 627차 하나 + 626차 둘 + 625차 하나 + 622차 하나 + 621차 둘 + 619차 하나 + 617차 셋 + 616차 하나 + 615차 하나 + 614차 하나 + 612차 하나 + 611차 하나 + 리드 셈 48 + 598차 하나 + 602차 하나 + 603차 둘 + 604차 둘 + 605차 둘 + 606차 둘 + 607차 하나 + 609차 하나)`);
    const workers = src.filter((f) => read(f).includes('new Worker('));
    if (workers.join(' ') !== 'src/app/app.ts src/app/bendwas.ts src/app/boltlenview.ts src/app/client.ts src/app/coatview.ts src/app/compareview.ts src/app/drainview.ts src/app/drillview.ts src/app/findgroup.ts src/app/flatview.ts src/app/foldview.ts src/app/holesview.ts src/app/hosemoveview.ts src/app/hoseview.ts src/app/inspectview.ts src/app/liftview.ts src/app/linkview.ts src/app/madeview.ts src/app/millview.ts src/app/millwas.ts src/app/moldview.ts src/app/moveview.ts src/app/nestview.ts src/app/packview.ts src/app/pinchview.ts src/app/printview.ts src/app/projectrun.ts src/app/pullview.ts src/app/quoteview.ts src/app/revise.ts src/app/scrubview.ts src/app/setjob.ts src/app/steporder.ts src/app/stepsave.ts src/app/torchview.ts src/app/unmakerun.ts src/app/weldwas.ts src/app/wrenchview.ts') bad.push(`new Worker 파일: ${workers.join(' ')}`);
    // 옮김 목록을 만드는 판정(instanceof ArrayBuffer·isView)은 워커가 만든 것만 본다 — 다른 창(영역)이 없다
    for (const f of ['src/app/app.ts', 'src/app/client.ts', 'src/app/entpick.ts', 'src/worker/check.worker.ts', 'src/worker/project.worker.ts']) if (read(f).includes('collectTransfers')) bad.push(`collectTransfers를 화면·검사 워커에서 부름: ${f}`);
    // ③ 고침 근거: 겹친 부피 결과는 강조 삼각형 없이 보내고, 화면이 먼저 받은 쌍 목록의 것을 잇는다
    if (!/type: 'done', result: \{ \.\.\.result, pairs: result\.pairs\.map\(volumePair\) \}/.test(read('src/worker/check.worker.ts'))) bad.push('③ 근거 원문 없음: check.worker done — pairs.map(volumePair)');
    if (!/result: \{ \.\.\.m\.result, pairs: m\.result\.pairs\.map\(\(p, i\) => withTris\(p, was\?\.\[i\]\)\) \}/.test(read('src/app/app.ts'))) bad.push('③ 근거 원문 없음: app.ts done — withTris(p, was?.[i])');
    expect(bad, `어긴 것 ${bad.length}:\n${bad.join('\n')}`).toEqual([]);
  });
});

type Msg = { id: number; type: string } & Record<string, unknown>;
/** 워커 본문이 쓰는 self(가짜 — 받기·보내기) */
interface Ctx {
  onmessage: ((ev: { data: unknown }) => unknown) | null;
  onmessageerror: ((ev: { data: unknown }) => unknown) | null;
  postMessage: (m: unknown, transfer?: Transferable[]) => void;
}
/** 메시지 하나의 무게: 옮긴·복제한 버퍼 바이트, 수 배열의 수, 글 글자, 복제한 버퍼(같은 것을 두 번 복제하는지 — ③) */
interface Weight {
  flow: string;
  dir: string;
  type: string;
  moved: number;
  copied: number;
  nums: number;
  text: number;
  copiedBufs: ArrayBuffer[];
}
const log: Weight[] = [];
let flow = '';
/** 영역(창)을 가리지 않는 ArrayBuffer 판정 */
const isBuffer = (v: unknown): v is ArrayBuffer => Object.prototype.toString.call(v) === '[object ArrayBuffer]';

/**
 * structuredClone이 돌려준 것을 이 영역(앱과 워커 본문이 도는 곳)으로 다시 담는다 — 이 jsdom 시험 환경은 structuredClone이 만든 형식 배열이
 * 전역 형식 배열과 다른 영역이라(받는 쪽 instanceof Float64Array·Int16Array가 거짓 — NC 340 시험 흠) 그대로 건네면 화면이 적분 값·곡면 정의·그물을 버린다.
 * 버퍼를 함께 쓰던 배열은 다시 담아도 같은 버퍼를 함께 쓴다(브라우저 복제와 같게). 보낸 쪽 떼어짐은 structuredClone의 옮김이 이미 했다
 */
function home(root: unknown): unknown {
  const bufs = new Map<ArrayBuffer, ArrayBuffer>();
  const buf = (b: ArrayBuffer): ArrayBuffer => {
    let out = bufs.get(b);
    if (!out) {
      out = new ArrayBuffer(b.byteLength);
      new Uint8Array(out).set(new Uint8Array(b));
      bufs.set(b, out);
    }
    return out;
  };
  const seen = new Map<object, unknown>();
  const walk = (v: unknown): unknown => {
    if (v === null || typeof v !== 'object') return v;
    if (seen.has(v)) return seen.get(v);
    let out: unknown = v;
    if (isBuffer(v)) out = buf(v);
    else if (ArrayBuffer.isView(v)) {
      const make = (globalThis as unknown as Record<string, new (b: ArrayBuffer, at: number, n: number) => unknown>)[Object.prototype.toString.call(v).slice(8, -1)]!;
      out = new make(buf(v.buffer as ArrayBuffer), v.byteOffset, (v as unknown as { length: number }).length);
    }
    seen.set(v, out);
    if (out === v) for (const k of Object.keys(v)) (v as Record<string, unknown>)[k] = walk((v as Record<string, unknown>)[k]);
    return out;
  };
  return walk(root);
}

/** 보내기 직전(옮기면 떼어지므로 그 앞에) 메시지 안 버퍼·수·글을 센다 */
function weigh(dir: string, m: Msg, transfer: readonly unknown[]): void {
  const moving = new Set(transfer);
  const seen = new Set<object>();
  const bufs = new Set<ArrayBuffer>();
  let nums = 0;
  let text = 0;
  const stack: unknown[] = [m];
  while (stack.length) {
    const v = stack.pop();
    if (typeof v === 'string') text += v.length;
    if (v === null || typeof v !== 'object' || seen.has(v)) continue;
    seen.add(v);
    if (isBuffer(v)) bufs.add(v);
    else if (ArrayBuffer.isView(v)) bufs.add(v.buffer as ArrayBuffer);
    else if (Array.isArray(v)) for (const x of v) typeof x === 'number' ? nums++ : stack.push(x);
    else stack.push(...Object.values(v));
  }
  const w: Weight = { flow, dir, type: m.type, moved: 0, copied: 0, nums, text, copiedBufs: [] };
  for (const b of bufs) {
    if (moving.has(b)) w.moved += b.byteLength;
    else {
      w.copied += b.byteLength;
      w.copiedBufs.push(b);
    }
  }
  log.push(w);
}

const parseCtx: Ctx = { onmessage: null, onmessageerror: null, postMessage: (m, t) => back('parse', m as Msg, t) };
const checkCtx: Ctx = { onmessage: null, onmessageerror: null, postMessage: (m, t) => back('check', m as Msg, t) };
/** 워커 본문이 보낸 것을 건넬 가짜 Worker(마지막으로 요청을 보낸 것) */
const live: Record<'parse' | 'check', FakeWorker | null> = { parse: null, check: null };

/** 워커 → 화면: 세고, 브라우저처럼 옮기며(워커 쪽 버퍼가 떼어짐) 다음 틈에 건넨다 */
function back(kind: 'parse' | 'check', m: Msg, transfer: Transferable[] = []): void {
  weigh(`${kind}→화면`, m, transfer);
  const data = home(structuredClone(m, { transfer }));
  const w = live[kind];
  setTimeout(() => w?.reply(data), 0);
}

/** 가짜 Worker(화면 쪽) — 이름(opencad-step-parse·opencad-step-check)으로 갈래를 가르고 실제 워커 본문에 옮겨 건넨다 */
class FakeWorker {
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  terminated = false;
  readonly kind: 'parse' | 'check';
  constructor(_url: unknown, opts?: { name?: string }) {
    this.kind = opts?.name?.includes('check') ? 'check' : 'parse';
  }
  postMessage(m: Msg, transfer: Transferable[] = []): void {
    weigh(`화면→${this.kind}`, m, transfer);
    const data = home(structuredClone(m, { transfer }));
    live[this.kind] = this;
    const ctx = this.kind === 'parse' ? parseCtx : checkCtx;
    setTimeout(() => {
      if (!this.terminated) void ctx.onmessage?.({ data });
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

/** 화면이 읽은 파일 버퍼(옮긴 뒤 떼어졌는지 — 옮김이 실제로 일어났는지 시험 차림) */
const reads: ArrayBuffer[] = [];
/** 앱이 쓰는 꼴만 가진 파일(jsdom File에는 arrayBuffer가 없다 — progress350과 같음). 읽을 때마다 새 버퍼(브라우저 꼴), make가 있으면 그 영역의 버퍼 */
function fileOf(name: string, bytes: Uint8Array, make: (n: number) => ArrayBuffer = (n) => new ArrayBuffer(n)): File {
  return {
    name,
    size: bytes.length,
    type: '',
    lastModified: 0,
    arrayBuffer: async () => {
      const b = make(bytes.length);
      new Uint8Array(b).set(bytes);
      reads.push(b);
      return b;
    },
    slice: (s?: number, e?: number) => ({ arrayBuffer: async () => bytes.slice(s, e).buffer }),
  } as unknown as File;
}
/** 다른 창(영역)이 만든 버퍼 — 넣은 쪽(부모 페이지) File의 arrayBuffer()는 그 페이지 영역의 ArrayBuffer다(NC 340 꼴) */
const foreign = (n: number): ArrayBuffer => runInNewContext(`new ArrayBuffer(${n})`) as ArrayBuffer;

/** 겹친 닫힌 상자 둘(간섭 — 겹친 부피)과 B-스플라인 지붕 블록(곡면 정의 — 식 없는 곡면), 셋 다 닫힌 입체(질량 속성 적분) */
function model(): Uint8Array {
  const w = new StepText();
  const mm = w.context('mm');
  const root = w.product('asm', [w.ax2([0, 0, 0])], mm, 'SHAPE_REPRESENTATION');
  w.place(root, w.product('a', [cube(w, 10).solid], mm), w.ax2([0, 0, 0]), 'a');
  w.place(root, w.product('b', [cube(w, 10).solid], mm), w.ax2([5, 2, 3]), 'b');
  w.place(root, w.product('roof', [roofBlock(w, 12, 8)], mm), w.ax2([40, 0, 0]), 'roof');
  return w.bytes();
}
const MODEL = model();

const tablesOf = (s: { meta?: unknown }) => ((s.meta as StepMeta).faceTables ?? []) as StepFaceTable[];
const bits = (p: Float64Array | undefined) => (p ? Array.from(new Uint8Array(p.buffer, p.byteOffset, p.byteLength)) : null);
const fmt = (ws: Weight[]): string => ws.map((w) => `${w.dir} ${w.type} 옮김 ${w.moved} · 복제 ${w.copied} · 수 ${w.nums} · 글 ${w.text}`).join(' / ') || '(없음)';

type G = Record<string, unknown>;
const g = globalThis as unknown as G;

describe('351차 2부 실제 앱: 옮김은 그대로 옮기고, 떼어진 버퍼를 다시 읽지 않고, 같은 큰 자료를 두 번 복제하지 않는다', () => {
  let root: HTMLElement;
  let app: StepApp;
  const saved = { worker: g.Worker, getContext: HTMLCanvasElement.prototype.getContext, rect: Element.prototype.getBoundingClientRect, ro: g.ResizeObserver, mm: g.matchMedia };
  type Inner = { firstFile(files: File[]): File | undefined; fetchFaceSurfaces(d: StepDoc): void; faceSurfs: { get(d: StepDoc): unknown }; display: { quality: 'normal' | 'fine' | 'finest' } };
  const inner = (): Inner => app as unknown as Inner;
  const until = (what: string, ok: () => boolean): Promise<void> =>
    vi.waitFor(
      () => {
        if (!ok()) throw new Error(what);
      },
      { timeout: LIMIT_MS, interval: 5 },
    );

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(workerend254·progress350과 같은 목록)
    await import('opencad-viewer3d/mergegl');
    await import('opencad-viewer3d/pickpreview');
    await import('../../src/app/viewerkit');
    await import('../../src/app/tangent');
    await import('../../src/app/export');
    await import('../../src/app/selink');
    await import('../../src/app/explodebar');
    await import('../../src/app/sample');
    await import('../../src/facesurf');
    // 워커 본문은 들여올 때 self를 잡는다(workerend254 꼴) — 둘을 각자의 가짜 self로
    vi.stubGlobal('self', parseCtx);
    await import('../../src/worker/parse.worker');
    vi.stubGlobal('self', checkCtx);
    await import('../../src/worker/check.worker');
    vi.unstubAllGlobals();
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
    history.replaceState(null, '', '/');
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    await app.start();
  });

  afterAll(() => {
    vi.unstubAllGlobals();
    closeMenu();
    closeDialog();
    root.remove();
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
    // 곡면 품질 기억(표시 설정)을 남기지 않는다
    localStorage.clear();
  });

  it('(나) 파일 열기·여러 파일·다시 읽기·계산 켜기(적분·곡면 정의·간섭)·다른 영역 버퍼: ① 복제는 표의 둠뿐 ② 떼어진 버퍼를 다시 읽지 않음 ③ 두 번 복제 0 ④⑤', async () => {
    const bad: string[] = [];
    const of = (f: string, dir: string, type: string): Weight[] => log.filter((w) => w.flow === f && w.dir === dir && w.type === type);
    /** 파일 바이트 하나가 옮겨지고(복제 0) 그 해석 결과도 모두 옮겨졌는지(①) — 화면이 읽은 버퍼는 떼어졌는지(시험 차림) */
    const opened = (what: string): void => {
      const req = of(flow, '화면→parse', 'parse');
      if (req.length !== 1 || req[0]!.moved !== MODEL.length || req[0]!.copied) bad.push(`① ${what} 해석 요청: ${fmt(req)} — 파일 바이트 ${MODEL.length} 옮김·복제 0이어야`);
      // ④ 파일 글은 바이트로(워커가 디코드) — 요청의 글은 파일 이름뿐
      if (req[0] && req[0].text > 256) bad.push(`④ ${what} 해석 요청에 글 ${req[0].text}자`);
      if (reads.at(-1)?.byteLength !== 0) bad.push(`${what}: 옮긴 파일 버퍼가 화면 쪽에서 떼어지지 않음(시험 차림 — 옮김 흉내)`);
      const done = of(flow, 'parse→화면', 'done');
      if (done.length !== 1 || !done[0]!.moved || done[0]!.copied) bad.push(`① ${what} 해석 결과: ${fmt(done)} — 장면 버퍼 모두 옮김(4,096개 밑)·복제 0이어야`);
      if (app.doc?.size !== MODEL.length) bad.push(`② ${what}: 문서 크기 ${app.doc?.size} — 옮기기 전에 읽은 ${MODEL.length}이어야`);
    };

    // F1 파일 열기 — 열고 나면 질량 속성 적분이 저절로(계산 켜기 ①): 해석 결과를 옮겨(워커 쪽 장면 버퍼가 떼어진 뒤에도) 워커 적분 값이 한 번에 구한 값과 비트까지 같다(②)
    flow = 'F1 파일 열기';
    expect(await app.openFile(fileOf('parts.stp', MODEL), false)).toBe(true);
    const d1 = app.doc!;
    opened(flow);
    await until('F1 적분 끝', () => d1.props.state === 'done');
    const inline = stepToScene(MODEL, { name: 'parts.stp' });
    const want = tablesOf(inline).map((t) => bits(t.props));
    if (want.filter(Boolean).length !== 3) bad.push(`시험 차림: 한 번에 구한 질량 속성 ${want.filter(Boolean).length} — 닫힌 입체 셋이어야`);
    if (JSON.stringify(tablesOf(d1.scene).map((t) => bits(t.props))) !== JSON.stringify(want)) bad.push('② F1 적분: 워커가 장면을 옮긴 뒤 구한 질량 속성이 한 번에 구한 값과 다름(떼어진 버퍼를 읽음)');
    const props = log.filter((w) => w.flow === flow && w.type === 'props');
    if (!props.some((w) => w.dir === 'parse→화면' && w.moved) || props.some((w) => w.copied)) bad.push(`① F1 적분 값: ${fmt(props)} — 옮김·복제 0이어야`);

    // F1 계산 켜기 ② — 곡면 정의(두 점 측정을 켤 때 한 번): 복제(둠 T4 — 워커가 같은 곡면으로 적분 중일 수 있음), 옮긴 장면 뒤에도 되살아남
    flow = 'F1 곡면 정의';
    inner().fetchFaceSurfaces(d1);
    await until('F1 곡면 정의 받음', () => ![undefined, 0].includes(inner().faceSurfs.get(d1) as number));
    if (!inner().faceSurfs.get(d1)) bad.push('② F1 곡면 정의: 받지 못함(null) — 옮긴 장면 뒤에도 워커가 들고 있어야');
    const surf = of(flow, 'parse→화면', 'surfaces');
    if (surf.length !== 1 || surf[0]!.moved || !surf[0]!.copied) bad.push(`① F1 곡면 정의: ${fmt(surf)} — 복제(둠 T4)여야`);

    // F1 계산 켜기 ③ — 간섭 검사: 보이는 그물의 positions·indices와 면 표(546차)를 한 번 복제(둠 T7 — 문서가 계속 씀), 쌍 목록의 강조 삼각형은 한 번만(③), 문서 그물은 그대로
    flow = 'F1 간섭 검사';
    const meshBufs = new Set<ArrayBuffer>();
    for (const m of d1.scene.meshes) {
      meshBufs.add(m.positions.buffer as ArrayBuffer);
      if (m.indices) meshBufs.add(m.indices.buffer as ArrayBuffer);
      // 546차: 닫힌 입체는 면 표의 삼각형 범위·종류·식도(같은 부품의 자리끼리는 하나 — 워커가 곡면을 나눈 현 때문에 생긴 교차를 가른다)
      const t = m.closed ? d1.faces?.tables[d1.faces.tableOf.get(m.id) ?? -1] : undefined;
      if (t) for (const a of [t.triStart, t.kinds, t.params]) meshBufs.add(a.buffer as ArrayBuffer);
    }
    const meshBytes = [...meshBufs].reduce((n, b) => n + b.byteLength, 0);
    const before = d1.scene.meshes.map((m) => Array.from(m.positions));
    app.runInterference();
    await until('F1 간섭 검사 끝', () => d1.interference?.running === false).catch(() => bad.push(`F1 간섭 검사가 끝나지 않음: 상태 ${JSON.stringify(d1.interference)?.slice(0, 200)} · 지금 문서 ${app.doc === d1} · 보이는 그물 ${d1.scene.meshes.filter((m) => app.viewerRef?.isVisible(m.id)).length}/${d1.scene.meshes.length} · 메시지 ${fmt(log.filter((w) => w.flow === flow))}`));
    const req = of(flow, '화면→check', 'interference');
    if (req.length !== 1 || req[0]!.moved || req[0]!.copied !== meshBytes) bad.push(`① F1 간섭 요청: ${fmt(req)} — 보이는 그물(과 546차 면 표) 버퍼 ${meshBytes} B 한 번 복제(둠 T7)여야`);
    if (JSON.stringify(d1.scene.meshes.map((m) => Array.from(m.positions))) !== JSON.stringify(before)) bad.push('② F1 간섭: 문서 그물 좌표가 바뀜(떼어짐) — 그리기·내보내기가 계속 쓴다');
    const [pairs] = of(flow, 'check→화면', 'pairs');
    const [done] = of(flow, 'check→화면', 'done');
    if (!pairs?.nums) bad.push(`시험 차림: 간섭 쌍 목록 ${fmt(of(flow, 'check→화면', 'pairs'))} — 겹친 상자 둘의 강조 삼각형이 있어야`);
    if (!done || done.nums) bad.push(`③ F1 간섭: 쌍 목록(pairs)의 강조 삼각형 수 ${pairs?.nums}를 겹친 부피 결과(done)가 다시 복제 — ${fmt(done ? [done] : [])}`);
    const r = d1.interference?.result;
    const p0 = r?.pairs[0];
    if (!p0 || !p0.trisA.length || !p0.trisB.length || p0.volume === undefined) bad.push(`F1 간섭 결과: 쌍 ${r?.pairs.length} · 강조 ${p0?.trisA.length}/${p0?.trisB.length} · 부피 ${p0?.volume} — 강조 삼각형과 겹친 부피가 함께 있어야`);
    app.clearInterference();

    // F2 여러 파일: 이름으로 열 만한 첫 파일 하나만(해석 요청 하나)
    flow = 'F2 여러 파일';
    const pick = inner().firstFile([fileOf('two-a.stp', MODEL), fileOf('two-b.txt', new Uint8Array(4))]);
    expect(await app.openFile(pick!, false)).toBe(true);
    opened(flow);

    // F3 다시 읽기(곡면 품질 두 번 — 같은 파일을 read()로 다시): 새 버퍼를 옮긴다(앞에서 떼어진 버퍼가 아님 — ②)
    const q0 = inner().display.quality;
    for (const q of ['fine', q0] as const) {
      flow = `F3 다시 읽기 ${q}`;
      const was = app.doc;
      app.setDisplay({ quality: q });
      await until(`${flow}: 다시 연 문서`, () => app.doc !== was && !app.loading);
      opened(flow);
    }

    // F4 다른 영역(창)의 파일 버퍼: 옮김 목록에 그대로(DataCloneError 0)
    flow = 'F4 다른 영역 버퍼';
    expect(await app.openFile(fileOf('other.stp', MODEL, foreign), false)).toBe(true);
    opened(flow);

    // ⑤ 진행 알림은 큰 자료를 싣지 않는다 · ③ 한 길에서 같은 버퍼를 두 번 복제하지 않는다
    for (const w of log.filter((x) => x.type === 'progress')) if (w.moved || w.copied || w.nums || w.text > 64) bad.push(`⑤ ${w.flow} ${w.dir} 진행: ${fmt([w])}`);
    const flows = [...new Set(log.map((w) => w.flow))];
    for (const f of flows) {
      const twice = new Set<ArrayBuffer>();
      const once = new Set<ArrayBuffer>();
      for (const w of log.filter((x) => x.flow === f)) for (const b of w.copiedBufs) (once.has(b) ? twice : once).add(b);
      if (twice.size) bad.push(`③ ${f}: 같은 버퍼 ${twice.size}개를 두 번 복제`);
    }
    // 옮김 표 요약(비율 — 파일 바이트당)
    const sum = (ws: Weight[], k: 'moved' | 'copied'): number => ws.reduce((n, w) => n + w[k], 0);
    console.log(
      `\n[transfer351 — 파일 ${MODEL.length} B] · 복제가 형식 배열을 다른 영역으로 줌(다시 담음): ${!(structuredClone(new Float64Array(1)) instanceof Float64Array)}\n${flows
        .map((f) => {
          const ws = log.filter((w) => w.flow === f);
          return `${f}: 메시지 ${ws.length} · 옮김 ${sum(ws, 'moved')} B(×${(sum(ws, 'moved') / MODEL.length).toFixed(2)}) · 복제 ${sum(ws, 'copied')} B(×${(sum(ws, 'copied') / MODEL.length).toFixed(2)}) · 수 배열 ${ws.reduce((n, w) => n + w.nums, 0)}`;
        })
        .join('\n')}`,
    );
    expect(bad, `어긴 것 ${bad.length}:\n${bad.join('\n')}`).toEqual([]);
  });
});
