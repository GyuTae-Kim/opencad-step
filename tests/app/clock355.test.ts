// @vitest-environment jsdom
/**
 * 355차 (A) 시간 재기 감사(벽시계 대 단조 시계 — NC 344차와 같은 주제, 공통 기준 topic-nc344): 걸린 시간·한도·간격·두 번 누름 사이를 벽시계(Date.now()·new Date())로 재면
 * 사용자가 시계를 돌리거나 NTP가 맞추거나 잠자기에서 깨어 시계가 뛸 때(앞·뒤) 음수 시간·끝나지 않는 기다림·곧바로 끝남이 난다.
 * 355차 셈(README 개발 355차 (A) 표 — .runtime/r355/clock-table.md와 같은 id): src 시계 읽기 28줄 + 서비스 워커 원문(tools/sw-source.mjs) 1줄 —
 * 단조 11(performance.now())·대체 7(performance.now()가 없으면 Date.now() — 같은 줄)·벽 5(최근 문서 시각 — 남기기·보이기)·사건 시각 6(timeStamp — 브라우저는 단조).
 * ① 차이를 벽시계로 재는 자리 0 · ② 시각을 보이거나 남기는 자리(최근 문서·공유 받기)는 벽시계 그대로 · ③ 두 시계를 섞어 빼는 줄 0 ·
 * ④ Date 대체 7은 빌드 목표 es2022(지원 브라우저·워커 모두 performance.now)에서 돌지 않는 길 — 돈다면 한도 둘은 workClock(뒤로 0·앞으로 1초), 걸린 시간 글은 음수 가능(둠) ·
 * ⑤ 한쪽 시계만 움직이는 시험 11파일은 모두 앱이 그 길에서 읽는 시계(거짓 통과 0) — jsdom 사건 timeStamp는 Date.now(브라우저와 다름)라 timeStamp 길은 Date 뜀으로 재지 않는다.
 * 고친 것 0 — 이 시험이 소스 글 표(새 시계 자리는 판정과 함께 표에)와 실제 앱·워커 계산 확인(가짜 시계로 Date만 1시간 앞·뒤로 — performance.now는 진짜 그대로)으로 고정한다.
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 vi.waitFor(조건·상한)·마감 안 DOM 조용함뿐. 가짜 시계·spy·가짜 전역은 그 시험 끝에 거둔다(351차 격리).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { Mesh3d } from 'opencad-viewer3d/types';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { touchPointerEvent } from '../../src/app/aim';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { formatBytes } from '../../src/app/format';
import { findInterference } from '../../src/app/interference';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { overlapVolumes } from '../../src/app/overlap';
import { errorText, type ParseOptions } from '../../src/app/protocol';
import { recentTimeLabel, RecentStore, type RecentBackend, type RecentEntry } from '../../src/app/recent';
import { stepToScene, stepToSceneDeferred } from '../../src/scene';
import { WORK_STEP_MAX_MS, workClock } from '../../src/workclock';
import { cube, cylinder, StepText } from '../stepText';
import { fake2d, fakeGL } from './fakeview';
import { fastApp } from './idle';

const ROOT = join(__dirname, '../..');
const SELF = 'tests/app/clock355.test.ts';
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
/** dir 아래 ext에 맞는 파일 전부(저장소 기준 경로, 이름 차례) */
function walk(dir: string, ext: RegExp): string[] {
  return readdirSync(join(ROOT, dir))
    .sort()
    .flatMap((f) => (statSync(join(ROOT, dir, f)).isDirectory() ? walk(`${dir}/${f}`, ext) : ext.test(f) ? [`${dir}/${f}`] : []));
}
/** 줄머리 주석(//·/*·*)을 비운 줄들(줄 차례 그대로) */
const codeLines = (t: string): string[] => t.split('\n').map((l) => (/^\s*(?:\/\/|\*|\/\*)/.test(l) ? '' : l));
const HOUR = 3_600_000;
/** 끝나야 하는 상한(ms) */
const LIMIT_MS = 5_000;
const WAIT = { timeout: LIMIT_MS, interval: 10 };

// ───────────────────────── 시계 표(소스 글) ─────────────────────────

const APP = 'src/app/app.ts';
const RECENT = 'src/app/recent.ts';
const JOB = 'src/app/job.ts';
const SCENE = 'src/scene.ts';
const PJOB = 'src/propsjob.ts';
const OVL = 'src/app/overlap.ts';
const INTF = 'src/app/interference.ts';
const EXD = 'src/app/exactdist.ts';
const EXB = 'src/app/exactbound.ts';
const CHK = 'src/worker/check.worker.ts';
const PRS = 'src/worker/parse.worker.ts';
const EBAR = 'src/app/explodebar.ts';
const TREE = 'src/app/treeview.ts';
const SW = 'tools/sw-source.mjs';

/** mono 단조(차이·한도·간격) · fallback 단조, 없으면 Date(같은 줄) · wall 벽(시각을 남기거나 보임) · event 사건 시각(브라우저는 단조) */
type Kind = 'mono' | 'fallback' | 'wall' | 'event';
/** 시계를 읽는 줄(README 개발 355차 (A) 표와 같은 id — 같은 글 두 줄은 두 번) */
const SITES: [id: string, file: string, has: string, kind: Kind, what: string][] = [
  ['C1', APP, 'lockPressedAt = performance.now();', 'mono', '방향 잠금 단추: 손가락·펜으로 누른 때'],
  ['C1', APP, 'if (performance.now() - lockPressedAt < 1000) return;', 'mono', '그 누름의 click 거르기(1초)'],
  ['C2', APP, 'const now = Date.now();', 'wall', '최근 문서 줄 시각 글의 지금(남긴 때와 같은 날·해인지 — 남긴 때가 벽시계)'],
  // 374차: 시작 화면을 켜 둔 채 0시를 넘기면 줄 때 글을 그 자리에서 다시 쓴다(recentmidnight374) — 울린 때의 지금(잠든 사이 늦게 울려도 그때 시각)
  ['C2', APP, 'const at = Date.now();', 'wall', '0시 뒤 최근 문서 줄 때 글을 다시 쓸 때의 지금(374차)'],
  ['C3', APP, 'const now = performance.now();', 'mono', '주소 받기 진행 글(248차 받은 양) 80 ms 거르기'],
  ['C3', APP, 'const now = performance.now();', 'mono', '질량 속성 탭 고침 250 ms 거르기(위와 같은 글)'],
  ['C4', APP, 'const t0 = performance.now();', 'mono', '열기 시작'],
  ['C4', APP, 'doc.openMs = performance.now() - t0;', 'mono', '열기 걸린 시간(정보 탭 「읽은 시간」·말풍선 「화면까지」)'],
  ['C5', APP, 'downAt = e.timeStamp;', 'event', '3D 보기를 누른 때(264차 F1)'],
  ['C5', APP, 'if (!d && e.timeStamp - downAt > 1000', 'event', '누른 지 1초 넘어 온 contextmenu는 글쇠로 읽지 않음'],
  ['C6', RECENT, 'const t = new Date(time);', 'wall', '최근 문서 시각 글: 남긴 때'],
  ['C6', RECENT, 'const n = new Date(now);', 'wall', '최근 문서 시각 글: 지금(같은 날·해 견줌)'],
  // 374차: 때 글이 바뀌는 경계(다음 0시 — 이 기기 벽 시각이 경계 자체라 벽시계가 맞다; 시계가 뛰어 일찍·늦게 울리면 울린 때 시각으로 다시 쓰고 다시 건다)
  ['C6', RECENT, 'const next = new Date(now);', 'wall', '최근 문서 때 글이 바뀌는 다음 0시(374차 untilNextDay)'],
  ['C7', RECENT, '() => Date.now(),', 'wall', '최근 문서 남긴 때(IndexedDB에 저장)'],
  ['C8', SW, 'time: pass ? 0 : Date.now() }', 'wall', '공유 받기(서비스 워커)로 남긴 최근 문서 때 — 앱 C7과 같은 꼴'],
  ['C9', JOB, 'const t0 = performance.now();', 'mono', '해석 시작(워커)'],
  ['C9', JOB, 'ms: performance.now() - t0', 'mono', '해석 걸린 시간(워커 전체 — 말풍선)'],
  ['C10', SCENE, 'return typeof performance', 'fallback', '해석·삼각화·전체 걸린 시간(정보 탭 통계)·질량 속성 한도 몫'],
  ['C11', PJOB, 'const now = (): number => (', 'fallback', '질량 속성 시간 한도·조각(workClock — 걸음 사이 0~1초)'],
  ['C12', OVL, 'workClock(() => (', 'fallback', '겹친 부피 4초 한도(workClock)'],
  ['C13', INTF, 'const t0 = typeof performance', 'fallback', '간섭 검사 시작'],
  ['C13', INTF, 'ms: Math.round((typeof performance', 'fallback', '간섭 검사 걸린 시간(결과 줄 「· n ms」)'],
  ['C14', EXD, 'const now = () => (', 'fallback', '정확한 최소 거리 다듬기 한도(걸음 100 상한)'],
  ['C15', EXD, 'const clock = () => (', 'fallback', '고른 개체·부품 사이 거리 한도(30 ms)·받기 한도'],
  ['C16', EXB, 'const clock: Now = () => performance.now();', 'mono', '오목한 자리 받기 한도·조각'],
  ['C17', CHK, 'const now = performance.now();', 'mono', '간섭 진행 100 ms 거르기(워커)'],
  ['C22', 'src/worker/project.worker.ts', 'const now = performance.now();', 'mono', '투영도 진행 100 ms 거르기(워커 — 562차)'],
  ['C24', 'src/worker/compare.worker.ts', 'const t = performance.now();', 'mono', '견주기 진행 100 ms 거르기(워커 — 566차)'],
  ['C28', 'src/worker/mold.worker.ts', 'let last = performance.now();', 'mono', '두께와 구배 진행 100 ms 거르기의 처음(워커 — 596차)'],
  ['C28', 'src/worker/mold.worker.ts', 'const now = performance.now();', 'mono', '두께와 구배 진행 100 ms 거르기(워커 — 596차)'],
  ['C56', 'src/worker/move.worker.ts', 'let told = performance.now();', 'mono', '이어 움직이는 동안 걸리는 데의 진행 100 ms 거르기의 처음(워커 — 621차)'],
  ['C56', 'src/worker/move.worker.ts', 'if (performance.now() - told < 100) return;', 'mono', '이어 움직이는 동안 걸리는 데의 진행 100 ms 거르기(워커 — 621차)'],
  ['C56', 'src/worker/move.worker.ts', 'told = performance.now();', 'mono', '그 진행을 마지막으로 보낸 때(워커 — 621차)'],
  ['C57', 'src/app/linkview.ts', 'this.began = performance.now();', 'mono', '이어 움직이는 동안 걸리는 데를 찾기 시작한 때(621차 — 남은 시간의 어림)'],
  ['C57', 'src/app/linkview.ts', 'const spent = performance.now() - this.began;', 'mono', '그때부터 지난 시간(621차)'],
  ['C29', 'src/worker/move.worker.ts', 'let last = performance.now();', 'mono', '움직여 보기 진행 100 ms 거르기의 처음(워커 — 597차)'],
  ['C29', 'src/worker/move.worker.ts', 'const now = performance.now();', 'mono', '움직여 보기 진행 100 ms 거르기(워커 — 597차)'],
  ['C30', 'src/app/inspectstore.ts', 'const at = Date.now();', 'wall', '검사표를 남긴 때(같은 부품의 표가 여럿이면 나중 것을 — 598차). 새 열쇠의 이름도 이 수'],
  ['C31', 'src/app/stackkeep.ts', 'const at = Date.now();', 'wall', '공차 쌓기의 사슬을 기억한 때(목록은 최근 것부터 — 600차). 새 열쇠의 이름도 이 수'],
  ['C35', 'src/worker/print.worker.ts', 'const now = performance.now();', 'mono', '3D 프린트 표 진행 100 ms 거르기(워커 — 605차)'],
  ['C36', 'src/worker/nest.worker.ts', 'const now = performance.now();', 'mono', '원판에 앉히기 진행 100 ms 거르기(워커 — 606차)'],
  ['C41', 'src/worker/pack.worker.ts', 'const t = performance.now();', 'mono', '상자에 담기의 진행 100 ms 거르기(워커 — 614차)'],
  ['C42', 'src/worker/coat.worker.ts', 'const t = performance.now();', 'mono', '칠할 넓이의 진행 100 ms 거르기(워커 — 615차)'],
  ['C43', 'src/worker/pull.worker.ts', 'const t = performance.now();', 'mono', '빼는 차례의 진행 100 ms 거르기(워커 — 616차)'],
  ['C44', 'src/worker/made.worker.ts', 'const t = performance.now();', 'mono', '전에 만든 부품을 찾는 진행 100 ms 거르기(워커 — 617차)'],
  ['C45', 'src/worker/pinch.worker.ts', 'const now = performance.now();', 'mono', '손이 끼일 데의 진행 100 ms 거르기(워커 — 619차)'],
  ['C40', 'src/worker/drain.worker.ts', 'const t = performance.now();', 'mono', '덜 고이는 자세 찾기의 진행 100 ms 거르기(워커 — 612차)'],
  ['C39', 'src/worker/torch.worker.ts', 'const now = performance.now();', 'mono', '용접 토치 진행 100 ms 거르기(워커 — 611차)'],
  ['C38', 'src/worker/wrench.worker.ts', 'const now = performance.now();', 'mono', '조일 공구 진행 100 ms 거르기(워커 — 609차)'],
  ['C37', 'src/worker/fold.worker.ts', 'const now = performance.now();', 'mono', '접는 차례 찾기 진행 100 ms 거르기(워커 — 607차)'],
  ['C34', 'src/worker/mill.worker.ts', 'const now = performance.now();', 'mono', '깎기 표 진행 100 ms 거르기(워커 — 604차)'],
  ['C33', 'src/app/weldkeep.ts', 'const at = Date.now();', 'wall', '용접 표에 정한 것을 남긴 때(이름이 맞는 것이 여럿이면 나중 것을 — 603차)'],
  ['C32', 'src/app/moveview.ts', 'const t0 = performance.now();', 'mono', '움직여 보기를 셈하기 시작한 때(600차 — 남은 시간의 어림)'],
  ['C32', 'src/app/moveview.ts', 'const spent = performance.now() - t0;', 'mono', '그때부터 지난 시간(600차)'],
  ['C23', 'src/app/pdfdlg.ts', 'now = new Date()', 'wall', '투영도 PDF 표제란의 날짜(저장한 날 — 565차)'],
  ['C27', 'src/app/setjob.ts', 'const from = performance.now();', 'mono', '부품 도면 한 벌을 그리기 시작한 때(590차 — 남은 시간의 어림)'],
  ['C27', 'src/app/setjob.ts', 'const ran = performance.now() - from;', 'mono', '그때부터 지난 시간(590차)'],
  ['C26', 'src/app/stepjob.ts', 'now = new Date()', 'wall', '저장한 STEP의 머리에 적는 만든 때(589차)'],
  ['C26', 'src/app/scrubjob.ts', 'now = new Date()', 'wall', '정보를 지운 STEP의 머리에 새로 적는 만든 때(625차)'],
  ['C25', 'src/app/compareview.ts', 'this.when = new Date();', 'wall', '차이 보고서에 적는 견준 때(570차)'],
  ['C18', PRS, 'const now = performance.now();', 'mono', '해석 진행 60 ms 거르기(워커)'],
  ['C19', EBAR, 'touched = e.timeStamp;', 'event', '분해 손질 단추를 손가락으로 누른 때'],
  ['C19', EBAR, 'e.timeStamp - touched < 800', 'event', '그 누름의 click 거르기(0.8초)'],
  ['C20', TREE, 'heldUp = up.timeStamp;', 'event', '나무 줄 길게 누름을 뗀 때'],
  ['C20', TREE, 'e.timeStamp - heldUp < 800', 'event', '길게 누름 뒤 click 거르기(0.8초)'],
  // STEP STL 변환 쪽 「모두 ZIP으로 받기」: 항목마다 만든 때를 DOS 날짜·시각으로 남긴다(시각을 남기는 자리 — 벽시계가 맞음)
  ['C21', 'src/convert/zip.ts', 'dosTime(e.modified ?? new Date())', 'wall', 'ZIP 항목에 남기는 만든 때(STEP STL 변환 쪽)'],
];
/** 시계 읽기(진짜 시계·사건 시각 — clockjump264 감사 표와 같은 꼴에 new Date(를 더함) */
const CLOCK = /\bperformance\.now\(\)|\bDate\.now\(\)|\bnew Date\(|\b(?:e|up)\.timeStamp\b/;
/** 대체 꼴(한 줄 안에서 한 시계만 고른다) */
const FALLBACK = "typeof performance !== 'undefined' ? performance.now() : Date.now()";

describe('355차 (A) 시계 표(소스 글)', () => {
  const FILES = [...walk('src', /\.ts$/), SW];
  const LINES = FILES.flatMap((f) => codeLines(read(f)).filter((l) => CLOCK.test(l)).map((l): [string, string] => [f, l.trim()]));
  const rowOf = (f: string, l: string): (typeof SITES)[number] | undefined => SITES.find(([, rf, has]) => rf === f && l.includes(has));

  it('시계를 읽는 줄(src .ts 전부 + 서비스 워커 원문)이 표와 하나하나 같다 — 표 밖 새 자리면 실패(무엇을 재는지·어느 시계가 맞는지 판정해 표에)', () => {
    const key = (f: string, has: string): string => `${f} ${has}`;
    const want = new Map<string, number>();
    for (const [, f, has] of SITES) want.set(key(f, has), (want.get(key(f, has)) ?? 0) + 1);
    const got = new Map<string, number>();
    const lost: string[] = [];
    for (const [f, l] of LINES) {
      const r = rowOf(f, l);
      if (!r) lost.push(`${f}: ${l}`);
      else got.set(key(f, r[2]), (got.get(key(f, r[2])) ?? 0) + 1);
    }
    const off = [...want].filter(([k, n]) => got.get(k) !== n).map(([k, n]) => `${k} — 표 ${n}·소스 ${got.get(k) ?? 0}`);
    expect([LINES.length, lost, off]).toEqual([SITES.length, [], []]);
  });

  it('①③ 차이·한도·간격은 단조 시계(performance.now()·사건 timeStamp)로 — 벽시계는 시각을 남기거나 보이는 자리(②)만, 두 시계를 섞어 빼는 줄 0(대체는 같은 줄 안 한 시계)', () => {
    const count = (l: string, s: string): number => l.split(s).length - 1;
    const bad: string[] = [];
    for (const [f, l] of LINES) {
      const r = rowOf(f, l);
      if (!r) continue;
      const perf = count(l, 'performance.now()');
      const wall = count(l, 'Date.now()') + count(l, 'new Date(');
      const ev = /\.timeStamp\b/.test(l);
      const ok =
        r[3] === 'mono'
          ? perf >= 1 && wall === 0 && !ev
          : r[3] === 'fallback'
            ? count(l, FALLBACK) === 1 && perf === 1 && wall === 1 && !ev
            : r[3] === 'wall'
              ? wall >= 1 && perf === 0 && !ev
              : ev && perf === 0 && wall === 0;
      if (!ok) bad.push(`${r[0]} ${r[3]} ${f}: ${l}`);
    }
    const kinds = (k: Kind): number => SITES.filter((s) => s[3] === k).length;
    // 374차: 벽 둘 더함(C2 0시 뒤 다시 쓸 때의 지금·C6 다음 0시) 5 → 7. STEP STL 변환 쪽 ZIP 항목 시각(C21) 7 → 8. 562차: 투영도 워커의 진행 거르기(C22) 단조 11 → 12, 566차: 견주기 워커의 진행 거르기(C24) 12 → 13. 565차: PDF 표제란의 날짜(C23) 벽 8 → 9. 570차: 차이 보고서의 견준 때(C25) 9 → 10. 590차: 부품 도면의 남은 시간(C27) 단조 13 → 15
    // 619차: 손이 끼일 데 워커의 진행 거르기(C45) 단조 32 → 33
    // 621차: 이어 움직이는 동안 걸리는 데의 진행 거르기(C56) 셋과 남은 시간(C57) 둘 — 단조 33 → 38
    expect([bad, kinds('mono'), kinds('fallback'), kinds('wall'), kinds('event')]).toEqual([[], 38, 7, 15, 6]);
    // 벽시계 자리는 모두 남기는 시각(최근 문서 남긴 때·시각 글·시각 글이 바뀌는 0시, ZIP 항목 만든 때, PDF 표제란의 날짜, 견준 때, 저장한 STEP의 머리) — 걸린 시간·한도·간격 자리에 벽시계 0
    expect(SITES.filter((s) => s[3] === 'wall').map((s) => s[0])).toEqual(['C2', 'C2', 'C6', 'C6', 'C6', 'C7', 'C8', 'C30', 'C31', 'C33', 'C23', 'C26', 'C26', 'C25', 'C21']);
  });

  it('④ Date 대체 7줄은 빌드 목표 es2022(지원 브라우저·워커 모두 performance.now)에서 돌지 않는 길 — 한도 둘(C11·C12)은 workClock으로 뒤로 0·앞으로 1초', () => {
    expect([/target: 'es2022'/.test(read('vite.config.ts')), read(PJOB).includes('private readonly clock = workClock(now);'), read(OVL).includes(`workClock(() => (${FALLBACK}))`)]).toEqual([true, true, true]);
    // 대체 Date 꼴 바탕 시계가 1시간 뒤로·앞으로 뛰면: 뒤로는 0, 앞으로는 한 걸음 상한(1초)만 센다
    let base = 1_000_000;
    const c = workClock(() => base);
    const seen: number[] = [];
    for (const step of [10, -HOUR, 10, HOUR, 10]) {
      base += step;
      seen.push(c());
    }
    expect(seen).toEqual([10, 10, 20, 20 + WORK_STEP_MAX_MS, 30 + WORK_STEP_MAX_MS]);
  });
});

// ───────────────────────── ⑤ 가짜 시계로 한쪽 시계만 움직이는 시험 ─────────────────────────

/** Date를 움직이는 꼴(인자 없는 useFakeTimers는 vitest 4에서 Date·performance 둘 다) */
const MOVES_DATE = /\buseFakeTimers\(\)|\bsetSystemTime\(|\bspyOn\(Date, ?'now'\)|toFake: \[[^\]]*'Date'/;
/** performance.now를 움직이는 꼴 */
const MOVES_PERF = /\buseFakeTimers\(\)|\bspyOn\(performance, ?'now'\)|toFake: \[[^\]]*'performance'/;
/** 한쪽 시계만 움직이는 시험 파일 → 그 길에서 앱이 읽는 시계(같으면 거짓 통과 아님) */
const ONE_SIDED: Record<string, string> = {
  'tests/app/bfcache274.test.ts': 'Date만 — 최근 문서 시각 글(앱도 Date: C2·C6·C7)',
  'tests/app/hiddentab283.test.ts': 'Date만 — 최근 문서 시각 글(앱도 Date: C2·C6·C7)',
  'tests/app/holdupload.test.ts': 'performance만 — 큰 장면 나눠 올리기 몫(코어 올리기 — performance)',
  'tests/app/idle311.test.ts': 'performance만 — 가만둔 동안 그리기 멈춤(rAF·코어 — performance)',
  'tests/app/keyrepeat291.test.ts': 'performance만 — 키 반복 동안 그리기(rAF·코어 — performance)',
  'tests/app/liveregion288.test.ts': 'performance만 — 알림 칸 그림 뒤 알리기(rAF — performance)',
  'tests/app/moveview600.test.ts': 'performance만 — 움직여 보기의 남은 시간(앱도 performance: C32 — 600차)',
  'tests/app/recentmidnight374.test.ts': 'Date만 — 최근 문서 때 글을 0시에 다시 씀(앱도 Date: C2·C6 — 374차)',
  'tests/app/motion319.test.ts': 'performance만 — 움직임 줄이기 동안 그리기(rAF·코어 — performance)',
  'tests/app/remain248.test.ts': 'performance만 — 주소 받기 진행 글 80 ms 거르기(앱도 performance: C3)',
  'tests/app/response352.test.ts': 'performance만 — 주소 받기 진행 글 80 ms 거르기(앱도 performance: C3)',
  'tests/app/valuetext342.test.ts': 'performance만 — 주소 받기 진행 글 80 ms 거르기(앱도 performance: C3)',
  'tests/drawset590.test.ts': 'performance만 — 부품 도면의 남은 시간(앱도 performance: C27 — 590차)',
  'tests/clock339.test.ts': '셈 밖 — 판정 꼴 견본 글(문자열) 속 낱말, 시계를 바꾸지 않음',
};

describe('355차 (A) ⑤ 가짜 시계', () => {
  it('한쪽 시계만 움직이는 시험 파일은 판정 표와 같다(모두 앱이 그 길에서 읽는 시계 — 거짓 통과 0), jsdom 사건 timeStamp는 Date를 따른다(브라우저는 단조 — 표)', () => {
    const files = walk('tests', /\.ts$/).filter((f) => f !== SELF);
    const moves = files.map((f): [string, boolean, boolean] => {
      const c = codeLines(read(f)).join('\n');
      return [f, MOVES_DATE.test(c), MOVES_PERF.test(c)];
    });
    expect(moves.filter(([, d, p]) => d !== p).map(([f]) => f)).toEqual(Object.keys(ONE_SIDED).sort());
    expect(Object.values(ONE_SIDED).filter((why) => why.length < 8)).toEqual([]);
    // 셈이 비지 않았는지(정규식이 낡으면 위 같음이 헛되다): 355차 셈 Date 8·performance 15파일
    expect([moves.filter(([, d]) => d).length >= 8, moves.filter(([, , p]) => p).length >= 15]).toEqual([true, true]);
    const T = Date.UTC(2026, 11, 5, 3, 0);
    let stamp = 0;
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(T);
      stamp = new Event('clock355').timeStamp;
    } finally {
      vi.useRealTimers();
    }
    expect(stamp).toBe(T);
  });
});

// ───────────────────────── 워커 계산(가짜 Date — performance.now는 진짜) ─────────────────────────

/** 닫힌 입체 둘(질량 속성 적분 — 정육면체·원기둥) */
function solids(): Uint8Array {
  const w = new StepText();
  const mm = w.context('mm');
  const parts = [w.product('cube', [cube(w, 10).solid], mm), w.product('cyl', [cylinder(w, 5, 20)], mm)];
  const root = w.product('asm', [w.ax2([0, 0, 0])], mm, 'SHAPE_REPRESENTATION');
  parts.forEach((p, i) => w.place(root, p, w.ax2([i * 40, 0, 0]), `p${i}`));
  return w.bytes();
}

/** 정육면체 셋(겹침 — clockjump264·overlap.test와 같은 조립: a ∩ b·a ∩ c·b ∩ c) */
function cubes(): (Mesh3d & { id: string })[] {
  const w = new StepText();
  const ctx = w.context();
  const parts: [string, Parameters<StepText['ax2']>][] = [
    ['a', [[0, 0, 0]]],
    ['b', [[5, 5, 5]]],
    ['c', [[5, -3, 0]]],
  ];
  const g = parts.map(([, a]) => w.ax2(...a));
  const root = w.product('asm', g, ctx, 'SHAPE_REPRESENTATION');
  parts.forEach(([name], i) => w.place(root, w.product(name, [cube(w, 10).solid], ctx), g[i]!, `${name}-${i}`));
  return stepToScene(w.bytes()).meshes.map((m, i) => ({ ...m, id: `m${i}` }));
}
/** 간섭·겹친 부피가 함께 쓰는 그물(읽기만 — 파일에서 한 번) */
const CUBES = cubes();

/** Date만 가짜로 두고 run 안에서 jump()마다 시계를 1시간 뒤로·2시간 앞으로 번갈아 뛴다(performance.now는 진짜 그대로) */
async function withJumps<T>(run: (jump: () => void) => T | Promise<T>): Promise<{ out: T; jumps: number }> {
  vi.useFakeTimers({ toFake: ['Date'] });
  let jumps = 0;
  try {
    const out = await run(() => vi.setSystemTime(Date.now() + (jumps++ % 2 ? 2 * HOUR : -HOUR)));
    return { out, jumps };
  } finally {
    vi.useRealTimers();
  }
}
const fine = (v: number | undefined): boolean => v !== undefined && Number.isFinite(v) && v >= 0 && v < LIMIT_MS;

describe('355차 (나) 워커 계산: 도중에 시계가 1시간 뒤로·앞으로 뛰어도 같은 결과·음수 없음·한도로 끝냄 없음', () => {
  it('해석 걸린 시간(C9 job.ts·C10 scene.ts) — 해석 진행마다 시계가 뛰어도 ms·해석/삼각화/전체 ms는 0 이상 한도 안', async () => {
    const bytes = solids();
    const { out: res, jumps } = await withJumps((jump) => parseStepFile('clock355.stp', bytes, () => jump()));
    const st = (res.scene.meta as unknown as { stats: { parseMs: number; meshMs: number; totalMs: number } }).stats;
    expect([jumps > 1, fine(res.ms), fine(st.parseMs), fine(st.meshMs), fine(st.totalMs)]).toEqual([true, true, true, true, true]);
  });

  it('간섭 검사 걸린 시간(C13) — 쌍을 볼 때마다 시계가 뛰어도 같은 쌍·같은 셈, ms 0 이상', async () => {
    const plain = findInterference(CUBES);
    const { out: r, jumps } = await withJumps((jump) => findInterference(CUBES, { onProgress: jump }));
    const pairs = (x: typeof plain): string[] => x.pairs.map((p) => `${p.a} ${p.b} ${p.count} ${p.inside ? 'in' : ''}`);
    expect([jumps > 1, pairs(r), r.tested, fine(r.ms)]).toEqual([true, pairs(plain), plain.tested, true]);
  });

  it('겹친 부피 4초 한도(C12) — 쌍 사이마다 시계가 뛰어도 남은 쌍 0·같은 부피·ms 0 이상', async () => {
    const pairs = (): { a: string; b: string; volume?: number; volumeErr?: number }[] => [
      { a: 'm0', b: 'm1' },
      { a: 'm0', b: 'm2' },
      { a: 'm1', b: 'm2' },
    ];
    const plain = pairs();
    const r0 = overlapVolumes(CUBES, plain);
    const jumped = pairs();
    const { out: r1, jumps } = await withJumps((jump) => overlapVolumes(CUBES, jumped, { onProgress: jump }));
    expect([jumps > 1, r0.left, r1.left, r1.done, fine(r1.ms), jumped.map((p) => p.volume)]).toEqual([true, 0, 0, 3, true, plain.map((p) => p.volume)]);
  });

  it('질량 속성 시간 한도(C11) — 면 하나마다 끊어(조각 0 ms) 그 사이마다 시계가 뛰어도 한도로 끝낸 입체 0·같은 값', async () => {
    const bytes = solids();
    const plain = stepToSceneDeferred(bytes).props!;
    expect(plain.run()).toBe(true);
    const job = stepToSceneDeferred(bytes).props!;
    const { out: slices, jumps } = await withJumps((jump) => {
      let n = 1;
      while (!job.run(0)) {
        jump();
        n++;
      }
      return n;
    });
    const vals = (j: typeof job): number[][] =>
      j
        .take()
        .sort((x, y) => x.table - y.table)
        .map((r) => Array.from(r.props));
    expect([slices > 1, jumps, plain.timedOut, job.timedOut, vals(job)]).toEqual([true, slices - 1, 0, 0, vals(plain)]);
  });
});

// ───────────────────────── 실제 앱 ─────────────────────────

/** 해석 워커가 해석을 맡을 때 시계를 뛸 만큼(여는 도중 시계 뜀 — 0이면 그대로) */
const worker = { parseJump: 0, jumped: false };

/** 해석·검사 워커 대신(화면 쪽 — clockjump264 꼴): 해석은 같은 해석 함수로, 검사는 받기만 */
class FakeWorker {
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  terminated = false;
  readonly kind: 'parse' | 'check';
  constructor(_url: unknown, opts?: { name?: string }) {
    this.kind = opts?.name?.includes('check') ? 'check' : 'parse';
  }
  postMessage(m: { id: number; type: string; name?: string; bytes?: ArrayBuffer; options?: ParseOptions }): void {
    if (this.kind === 'check') return;
    setTimeout(() => {
      if (this.terminated) return;
      if (m.type === 'parse') {
        if (worker.parseJump) {
          vi.setSystemTime(Date.now() + worker.parseJump);
          worker.jumped = true;
        }
        void parseStepFile(m.name!, m.bytes!, () => {}, m.options).then(
          (result) => {
            packSceneNormals(result.scene);
            if (!this.terminated) this.onmessage?.({ data: { id: m.id, type: 'done', result } });
          },
          (e: unknown) => this.onmessage?.({ data: { id: m.id, type: 'error', message: String(e) } }),
        );
      } else if (m.type === 'surfaces') this.onmessage?.({ data: { id: m.id, type: 'surfaces', data: null } });
    }, 0);
  }
  terminate(): void {
    this.terminated = true;
  }
}

/** 시험용 메모리 저장소(IndexedDB 대신 — recent.test 꼴) */
function memoryBackend(): RecentBackend {
  const meta = new Map<string, RecentEntry>();
  const bytes = new Map<string, Blob>();
  return {
    entries: async () => [...meta.values()].map((e) => ({ ...e })),
    put: async (entry, data) => void (meta.set(entry.id, { ...entry }), bytes.set(entry.id, data)),
    touch: async (entry) => void meta.set(entry.id, { ...entry }),
    data: async (id) => bytes.get(id) ?? null,
    remove: async (ids) => {
      for (const id of ids) meta.delete(id), bytes.delete(id);
    },
    clear: async () => (meta.clear(), bytes.clear()),
  };
}
const blob = (n: number): Blob => new Blob([new Uint8Array(n)]);

type Read = { done: boolean; value?: Uint8Array };
/** 가짜 주소 받기(remain248 꼴): 몸통 읽기를 시험이 조각마다 넘긴다 */
function feed(total: number) {
  const waiting: ((r: Read) => void)[] = [];
  const res = {
    ok: true,
    status: 200,
    headers: { get: (k: string): string | null => (k.toLowerCase() === 'content-length' ? String(total) : null) },
    body: { getReader: () => ({ read: () => new Promise<Read>((r) => waiting.push(r)) }) },
  };
  return {
    res,
    /** 받기 고리가 다음 조각을 기다리는지 */
    ready: (): boolean => waiting.length === 1,
    push: (n: number | null): void => waiting.shift()!(n === null ? { done: true } : { done: false, value: new Uint8Array(n) }),
  };
}

/** 앱 안쪽(시험에서만 읽고 바꾼다 — 바꾼 것은 그 시험 끝에 되돌린다) */
interface Inner {
  panel: { setTab(t: string): void };
  recent: RecentStore;
  recentList: HTMLElement;
  refreshRecent(): Promise<void>;
  measureLock: HTMLButtonElement;
  toggleMeasureLock(): void;
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;

describe('355차 (나) 실제 앱: 가짜 시계로 Date만 1시간 앞·뒤로 뛰어도 걸린 시간·거르기·시각 글이 그대로', () => {
  let root: HTMLElement;
  let app: StepApp;
  let inner: Inner;
  const saved = {
    worker: g.Worker,
    getContext: HTMLCanvasElement.prototype.getContext,
    rect: Element.prototype.getBoundingClientRect,
    ro: g.ResizeObserver,
    mm: g.matchMedia,
  };
  /** 잡히지 않은 약속 거부·예외(process·창) */
  const uncaught: string[] = [];
  const onRejection = (r: unknown): void => void uncaught.push(`unhandledRejection: ${errorText(r)}`);
  const onException = (e: unknown): void => void uncaught.push(`uncaughtException: ${errorText(e)}`);
  const onWindowError = (ev: ErrorEvent): void => void uncaught.push(`window error: ${ev.message}`);

  beforeAll(async () => {
    fast = fastApp();
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(clockjump264와 같은 목록)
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
    // jsdom에 없는 ResizeObserver·matchMedia는 하는 일 없는 꼴로(넓은 화면 — 패널이 열린다)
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
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    inner = app as unknown as Inner;
    await app.start();
  });

  afterAll(() => {
    closeMenu();
    closeDialog();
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

  it('여는 도중(해석을 맡을 때) 시계를 1시간 뒤로 돌려도 열기 걸린 시간(C4 — 정보 탭 「읽은 시간」)·해석 통계(C10)는 0 이상 한도 안', async () => {
    let ok: boolean | undefined;
    worker.jumped = false;
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      worker.parseJump = -HOUR;
      ok = await app.openSample();
    } finally {
      worker.parseJump = 0;
      vi.useRealTimers();
    }
    await settle();
    inner.panel.setTab('info');
    await settle();
    const shown =
      [...root.querySelectorAll('.prop-row')].find((r) => r.querySelector('dt')?.textContent === '읽은 시간')?.querySelector('dd')?.textContent ?? '';
    const st = app.doc?.info.stats;
    expect([ok, worker.jumped, fine(app.doc?.openMs), /\d/.test(shown) && !/-|NaN/.test(shown), fine(st?.parseMs), fine(st?.meshMs), fine(st?.totalMs)]).toEqual([
      true,
      true,
      true,
      true,
      true,
      true,
      true,
    ]);
  }, 30_000);

  it('방향 잠금 단추(C1) — 손가락으로 누른 뒤 시계가 1시간 앞으로·뒤로 뛰어도 그 누름의 click은 거른다(누름만 한 번씩 셈)', () => {
    let calls = 0;
    const spy = vi.spyOn(inner, 'toggleMeasureLock').mockImplementation(() => void calls++);
    const steps: [string, number][] = [];
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      for (const [name, jump] of [
        ['앞으로 1시간', HOUR],
        ['뒤로 1시간', -HOUR],
      ] as const) {
        inner.measureLock.dispatchEvent(touchPointerEvent('pointerdown', 71, 10, 10, 'touch'));
        vi.setSystemTime(Date.now() + jump);
        inner.measureLock.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
        steps.push([name, calls]);
      }
    } finally {
      vi.useRealTimers();
      spy.mockRestore();
    }
    expect(steps).toEqual([
      ['앞으로 1시간', 1],
      ['뒤로 1시간', 2],
    ]);
  });

  it('최근 문서(C2·C6·C7 — 벽시계가 맞음) — 남긴 뒤 시계를 1시간 뒤로·앞으로 돌려도 줄 시각 글은 남긴 때의 시각(「-n분」·NaN·미래 꼴 없음)', async () => {
    const before = inner.recent;
    inner.recent = new RecentStore(memoryBackend());
    const T = new Date(2026, 11, 5, 12, 0).getTime();
    const metas: string[] = [];
    let added = false;
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      vi.setSystemTime(T);
      added = await inner.recent.add('noon.stp', blob(10));
      for (const jump of [-HOUR, HOUR]) {
        vi.setSystemTime(T + jump);
        await inner.refreshRecent();
        metas.push(inner.recentList.querySelector('.recent-meta')?.textContent ?? '');
      }
    } finally {
      vi.useRealTimers();
      inner.recent = before;
      await inner.refreshRecent();
    }
    const lang = document.documentElement.lang || 'ko';
    const want = [recentTimeLabel(T, T - HOUR, lang), recentTimeLabel(T, T + HOUR, lang)];
    expect([added, metas.map((m) => m.split(' · ')[1]), metas.filter((m) => /NaN|Invalid|-\s?\d/.test(m)), want[0] === want[1]]).toEqual([true, want, [], true]);
  });

  it('주소 받기 진행 글(C3 — 248차 받은 양) — 조각마다 시계가 1시간 앞으로 뛰어도 80 ms 거르기는 단조 시계로(그동안 단조 시계가 서 있으면 첫 조각 글 그대로)', async () => {
    const total = 3_000_000;
    const amount = (got: number): string => `${formatBytes(got)} / ${formatBytes(total)}`;
    const f = feed(total);
    vi.stubGlobal('fetch', vi.fn(async () => f.res));
    const pct = root.querySelector<HTMLElement>('.busy-pct')!;
    const seen: string[] = [];
    let opened: Promise<boolean> | null = null;
    try {
      opened = app.openUrl('files/clock355.stp');
      await vi.waitFor(() => expect(f.ready()).toBe(true), WAIT);
      const t = performance.now();
      const spy = vi.spyOn(performance, 'now').mockReturnValue(t);
      vi.useFakeTimers({ toFake: ['Date'] });
      try {
        for (const n of [500_000, 500_000, 500_000]) {
          vi.setSystemTime(Date.now() + HOUR);
          f.push(n);
          await vi.waitFor(() => expect(f.ready()).toBe(true), WAIT);
          seen.push(pct.textContent ?? '');
        }
      } finally {
        vi.useRealTimers();
        spy.mockRestore();
      }
    } finally {
      app.cancel();
      if (f.ready()) f.push(null);
      vi.unstubAllGlobals();
    }
    expect(await opened).toBe(false);
    expect(seen).toEqual([amount(5e5), amount(5e5), amount(5e5)]);
  });

  it('처음부터 잡히지 않은 약속 거부·예외가 없다', () => {
    expect(uncaught).toEqual([]);
  });
});
