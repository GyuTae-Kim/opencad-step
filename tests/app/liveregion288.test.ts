// @vitest-environment jsdom
/**
 * 288차(재발 막기): 화면 낭독기(VoiceOver·TalkBack·NVDA) 알림 칸 홍수·누락 견딤. 알림 칸(aria-live·role=status·role=alert)이 바뀌면 그 글을 읽는다 —
 * 리드가 적어 둔 기준: (가) 끌기(측정·밀대·카메라)·재생·진행 동안 알림 칸 글이 초당 여러 번 바뀌면 어김(진행률은 progressbar aria-valuenow, 알림 칸에는 단계가 바뀔 때만),
 * (나) 같은 글을 다시 알려야 할 때(같은 동작 두 번) 두 번째가 「바뀜」이 아니면 어김, (다) role=alert·assertive는 오류(잃는 일)에만,
 * (라) 같은 글을 두 알림 칸이 읽으면 어김, (마) 칸이 숨김에서 보이는(트리에 생기는) 차례에 글이 든 채라 처음 알림이 빠지면 어김.
 * - 1부 정적 글: 알림 칸 자리 표(.runtime/r288 (A) 표·README 288차 문단 — 새 자리면 실패), (다) alert 두 자리와 'error' 알림 자리가 모두 실패 글, 고침 줄.
 * - 2부 실제 앱(StepApp — jsdom, main.ts 차례: 앱 → 번역층 → start → 예제, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로 — 282·287차 꼴).
 *   창은 넓은 화면 마우스(1280×800). 알림 칸마다 MutationObserver로 「듣는 글」(칸이 트리 밖이면 null — [hidden]·aria-hidden 조상·aria-live off,
 *   아니면 aria-hidden 마디를 뺀 글)이 비지 않은 다른 글로 바뀐 때(= 읽힘)를 센다. 안쪽 알림 칸(알림 상자 안 알림마다의 role)은 바깥 칸의 더함으로 본다.
 *   끌기·진행은 가짜 시계(16.7 ms × 60 = 1초)로 흉내 낸다. 시험은 어긴 것 목록 전체를 메시지로 낸다.
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저(287차와 같은 목록). 13번: 기다림은 마감 안 DOM 조용함·조건뿐.
 *   18·19번: 이 파일이 건 시계·관찰자·가짜 시계는 파일 끝에 모두 비우고, 가짜(matchMedia·Worker·getContext·뷰어 값 덮어쓰기)는 지운다.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { MeasureResult, Viewer3d } from 'opencad-viewer3d';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { errorText, type ParseOptions } from '../../src/app/protocol';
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
/** 줄머리 주석(/** … *\/·//)을 뺀 코드(252차 listeners252와 같은 꼴) */
const codeOf = (t: string): string => t.replace(/^\s*\/\*[\s\S]*?\*\//gm, '').replace(/^\s*\/\/.*$/gm, '');

// ───────────────────────── 18번: 이 파일이 건 시계 ─────────────────────────

type Timer = ReturnType<typeof setTimeout>;
const real = {
  setTimeout: globalThis.setTimeout,
  clearTimeout: globalThis.clearTimeout,
  setInterval: globalThis.setInterval,
  clearInterval: globalThis.clearInterval,
  raf: globalThis.requestAnimationFrame,
  caf: globalThis.cancelAnimationFrame,
};
const clocks = { timeouts: new Set<Timer>(), intervals: new Set<Timer>(), frames: new Set<number>() };
type G = Record<string, unknown>;
const g = globalThis as unknown as G;

beforeAll(() => {
  g.setTimeout = (fn: unknown, ms?: number, ...args: unknown[]): Timer => {
    const id: Timer = real.setTimeout(() => {
      clocks.timeouts.delete(id);
      if (typeof fn === 'function') (fn as (...a: unknown[]) => void)(...args);
    }, ms);
    clocks.timeouts.add(id);
    return id;
  };
  g.clearTimeout = (id: Timer | undefined): void => {
    if (id !== undefined) clocks.timeouts.delete(id);
    real.clearTimeout(id);
  };
  g.setInterval = (fn: unknown, ms?: number, ...args: unknown[]): Timer => {
    const id: Timer = real.setInterval(() => {
      if (typeof fn === 'function') (fn as (...a: unknown[]) => void)(...args);
    }, ms);
    clocks.intervals.add(id);
    return id;
  };
  g.clearInterval = (id: Timer | undefined): void => {
    if (id !== undefined) clocks.intervals.delete(id);
    real.clearInterval(id);
  };
  if (typeof real.raf === 'function') {
    g.requestAnimationFrame = (fn: FrameRequestCallback): number => {
      const id = real.raf.call(globalThis, (t: number) => {
        clocks.frames.delete(id);
        fn(t);
      });
      clocks.frames.add(id);
      return id;
    };
    g.cancelAnimationFrame = (id: number): void => {
      clocks.frames.delete(id);
      real.caf.call(globalThis, id);
    };
  }
});

afterAll(() => {
  vi.useRealTimers();
  for (const id of clocks.timeouts) real.clearTimeout(id);
  for (const id of clocks.intervals) real.clearInterval(id);
  if (typeof real.caf === 'function') for (const id of clocks.frames) real.caf.call(globalThis, id);
  clocks.timeouts.clear();
  clocks.intervals.clear();
  clocks.frames.clear();
  Object.assign(g, { setTimeout: real.setTimeout, clearTimeout: real.clearTimeout, setInterval: real.setInterval, clearInterval: real.clearInterval });
  if (typeof real.raf === 'function') Object.assign(g, { requestAnimationFrame: real.raf, cancelAnimationFrame: real.caf });
});

// ───────────────────────── 1부: 정적 글 ─────────────────────────

const APP = 'src/app/app.ts';
const PANEL = 'src/app/panel.ts';
const DOM = 'src/app/dom.ts';

/** 알림 칸을 만드는 꼴(aria-live 값·role status/alert·진행 막대)과 쓰지 않는 꼴(assertive·atomic·relevant·busy) */
const SITE = {
  live: /'aria-live'/g,
  role: /role: [^,}\n]*'(?:status|alert)'/g,
  progress: /'progressbar'/g,
  never: /assertive|'aria-(?:atomic|relevant|busy)'/g,
};
/** 알림 칸 자리 표(파일 → 꼴 → 수, 판정표 id): 새 자리는 .runtime/r288 (A) 표·README 288차 문단에 판정을 적어야 통과 */
const SITES: Record<string, [Partial<Record<keyof typeof SITE, number>>, string]> = {
  // L10 파일 주소로 열기: 「주소로 열기」 상자의 까닭 글(role=alert — 받지 않는 주소를 낼 때만 글을 넣는 오류 칸, 상자 안이라 알림 칸 대신)
  [APP]: [{ live: 2, role: 6, progress: 1 }, 'L1 sayEl·L2 단계 칸·L3 진행 막대·L4 알림 상자와 알림마다 role·L5 측정 띠 글·L6 격리 띠 둘·L10 주소로 열기 까닭 글'],
  [PANEL]: [{ live: 2 }, 'L7 아래 띠(만들 때 polite·footLive 켬끔)'],
  'src/app/keysnap.ts': [{ live: 1 }, 'L8 가상 커서 알림(셈 밖 — 코어 알림 글)'],
  'src/app/flatview.ts': [{ role: 3 }, 'L16 판금 전개도의 대화 상자(588차): 찾는 중(role=status), 찾지 못한 까닭과 받지 않은 수의 까닭 글(role=alert — 오류일 때만)'],
  'src/app/nestview.ts': [{ role: 4 }, 'L33 원판에 앉히기의 대화 상자(606차): 찾는 중과 앉히는 중(role=status — 사용자가 연 뒤 · 누른 뒤), 찾지 못한 까닭과 받지 않은 수의 까닭 글(role=alert — 오류일 때만)'],
  'src/app/drillview.ts': [{ role: 4 }, 'L35 드릴 프로그램의 대화 상자(608차): 찾는 중과 지은 답의 한 줄(role=status — 사용자가 연 뒤 · 값을 바꾼 뒤), 찾지 못한 까닭과 받지 않은 수의 까닭 글(role=alert — 오류일 때만)'],
  'src/app/foldview.ts': [{ role: 4 }, 'L34 접는 차례의 대화 상자(607차): 찾는 중과 찾은 답의 한 줄(role=status — 사용자가 연 뒤 · 값을 바꾼 뒤), 찾지 못한 까닭과 받지 않은 수의 까닭 글(role=alert — 오류일 때만)'],
  'src/app/bendview.ts': [{ role: 1 }, 'L26 벤딩 표(602차): 받지 않은 늘어남 · 스프링백 · 척이 무는 길이의 까닭(role=alert — 오류일 때만). 찾은 수는 say로'],
  'src/app/millwas.ts': [{ role: 2 }, 'L31 깎기 표의 앞 판(605차): 재는 중(role=status — 사용자가 고른 뒤), 재지 못한 까닭(role=alert — 오류일 때만)'],
  'src/app/printview.ts': [{ role: 1 }, 'L32 3D 프린트 표(605차): 받지 않은 조건과 판의 크기의 까닭(role=alert — 오류일 때만). 찾은 수는 say로'],
  'src/app/millview.ts': [{ role: 1 }, 'L30 깎기 표(604차): 받지 않은 한계와 깊이의 까닭(role=alert — 오류일 때만). 찾은 수는 say로'],
  'src/app/weldwas.ts': [{ role: 2 }, 'L29 용접 표의 앞 판(604차): 앞 판에서 찾는 중(role=status — 사용자가 고른 뒤), 찾지 못한 까닭(role=alert — 오류일 때만)'],
  'src/app/bendwas.ts': [{ role: 2 }, 'L27 벤딩 표의 앞 판(603차): 앞 판에서 찾는 중(role=status — 사용자가 고른 뒤), 찾지 못한 까닭(role=alert — 오류일 때만)'],
  'src/app/weldview.ts': [{ role: 2 }, 'L28 용접 표(603차): 켠 이음의 수와 길이 · 용착 부피 · 금액의 합(role=status — 사용자가 켜고 끄거나 값을 바꿀 때), 받지 않은 길이와 값의 까닭(role=alert — 오류일 때만). 찾은 수는 say로'],
  'src/app/fitsview.ts': [{ role: 2 }, 'L19 끼움 표(591차): 한계를 벗어난 자리의 수(role=status — 사용자가 한계를 바꿀 때), 받지 않은 한계의 까닭(role=alert — 오류일 때만)'],
  'src/app/findgroup.ts': [{ role: 1 }, 'L19 끼움 표와 체결 부품 표의 틀(593차): 찾지 못한 까닭(role=alert — 오류일 때만)'],
  'src/app/wrenchtries.ts': [{ role: 3 }, 'L40 여러 공구를 견주기(613차): 대어 보는 중(role=status — 사용자가 누른 뒤), 셈하지 못한 까닭과 빈 이름의 까닭(role=alert — 오류일 때만)'],
  'src/app/wrenchview.ts': [{ role: 2 }, 'L36 조일 공구(609차): 대어 보는 중과 답의 수(role=status — 사용자가 연 뒤 · 치수를 바꾼 뒤), 받지 않은 치수의 까닭(role=alert — 오류일 때만)'],
  'src/app/hoseview.ts': [{ role: 7 }, 'L63 호스와 케이블(626차): 줄을 놓지 못한 까닭(628차) · 두 끝을 고르라는 말 · 셈하는 중 · 걸리는 데가 있는지(role=status — 사용자가 고르거나 값을 바꾼 뒤), 다시 열 때 찾지 못한 끝(role=status), 받지 않은 수와 고르지 않은 까닭 · 셈하지 못함(role=alert — 오류일 때만)'],
  'src/app/gearpane.ts': [{ role: 2 }, 'L67 기어의 이(630차): 펼친 맞물림이 끼는지 · 걸리는지(role=status — 사용자가 줄을 누르거나 짝을 고른 뒤), 받지 않은 압력각과 모듈의 까닭(role=alert — 오류일 때만). 찾은 수는 say로'],
  'src/app/oringpane.ts': [{ role: 5 }, 'L66 O링 자리(629차): 지난번과 달라지거나 없어진 자리의 수(role=status — 630차, 사용자가 찾은 뒤), 펼친 줄의 답이 걸리는지 · 무엇이 비었는지(role=status — 사용자가 공차나 범위를 바꾼 뒤), 받지 않은 수와 공차의 까닭(role=alert — 오류일 때만). 찾은 수는 say로'],
  'src/app/wiresview.ts': [{ role: 4 }, 'L65 여러 가닥의 배선(628차): 셈하는 중 · 두 끝을 고르라는 말 · 길을 모르는 가닥이 있는지(role=status — 사용자가 표나 값을 바꾼 뒤), 읽지 못한 줄과 그 까닭(role=alert — 오류일 때만)'],
  'src/app/hosemoveview.ts': [{ role: 6 }, 'L64 움직일 때의 호스(627차): 움직임을 읽지 못한 까닭 · 보지 않는 줄인 까닭(628차) · 셈하는 중 · 셈하지 않은 까닭 · 걸리는 데가 있는지(role=status — 사용자가 움직임이나 값을 바꾼 뒤)'],
  'src/app/scrubview.ts': [{ role: 4 }, 'L62 정보를 지운 STEP(625차): 보이지 않는 부품을 찾은 수(role=status — 626차), 만들어 확인하는 중과 확인한 답(role=status — 누른 뒤, 나아간 백분율은 숨김), 만들지 못한 까닭(role=alert — 오류일 때만)'],
  'src/app/linkview.ts': [{ role: 11 }, 'L47 이어 움직이기(620차): 끼움에서 축을 찾는 중 · 셈하지 않은 것 · 어디까지 움직이는지(role=status — 이음을 고른 뒤), 더할 이음과 점을 고르지 않은 까닭(role=alert — 오류일 때만). 621차: 걸리는 데를 찾는 중과 어디서 무엇이 걸리는지(role=status), 찾지 못한 까닭(role=alert — 오류일 때만). 622차: 받지 않은 잇수 · 틈의 까닭(role=alert — 오류일 때만)'],
  'src/app/pinchview.ts': [{ role: 4 }, 'L46 손이 끼일 데(619차): 찾는 중 · 비어 있는 값과 멈춤 · 물리는 데의 수(role=status — 사용자가 누른 뒤), 받지 않은 값의 까닭(role=alert — 오류일 때만)'],
  'src/app/boltlenview.ts': [{ role: 6 }, 'L45 볼트 종류 줄이기(618차): 바꾼 길이로 공구를 대어 보는 중 · 멈춤 · 그 합(role=status — 누른 뒤, 619차), 재는 중 · 비어 있는 값 · 종류의 수(role=status — 사용자가 연 뒤 · 값을 바꾼 뒤), 받지 않은 한계와 읽지 못한 길이의 까닭(role=alert — 오류일 때만)'],
  'src/app/torchview.ts': [{ role: 2 }, 'L38 용접 토치(611차): 대어 보는 중과 답의 수(role=status — 사용자가 연 뒤 · 치수를 바꾼 뒤), 받지 않은 치수의 까닭(role=alert — 오류일 때만)'],
  'src/app/packview.ts': [{ role: 4 }, 'L41 상자에 담기(614차): 부피를 기다리는 중 · 재고 담는 중과 답의 수 · 넣는 차례(role=status — 사용자가 연 뒤 · 값을 바꾸거나 차례를 밟은 뒤), 받지 않은 수와 묶지 못한 까닭(role=alert — 오류일 때만)'],
  'src/app/coatview.ts': [{ role: 5 }, 'L42 칠할 넓이(615차): 부피를 기다리는 중 · 찾는 중과 칠할 넓이 · 멈춤과 까닭(role=status — 사용자가 연 뒤 · 값을 바꾼 뒤), 받지 않은 수와 고른 면이 없음(role=alert — 오류일 때만)'],
  'src/app/pullview.ts': [{ role: 8 }, 'L43 이 부품을 빼려면(616차): 부피를 기다리는 중 · 찾는 중 · 고르라는 말 · 답의 합 · 곧게 나오지 않음 · 지금 걸음(role=status — 사용자가 연 뒤 · 값이나 걸음을 바꾼 뒤), 받지 않은 수와 고른 부품이 없음(role=alert — 오류일 때만)'],
  'src/app/madeview.ts': [{ role: 5 }, 'L44 전에 만든 부품 찾기(617차): 파일을 고르라는 말 · 읽는 단계 · 다 본 뒤의 합 · 겹쳐 놓을 파일을 읽는 중(role=status — 사용자가 누른 뒤), 받지 않은 수와 고른 부품이 없음 · 워커 멈춤(role=alert — 오류일 때만)'],
  'src/app/drainview.ts': [{ role: 7 }, 'L39 액이 고이는 데(612차): 셈하는 중 · 답의 합 · 셈하지 않은 까닭 · 자세를 바꾼 것(role=status — 사용자가 연 뒤 · 값이나 자세를 바꾼 뒤), 받지 않은 수의 까닭(role=alert — 오류일 때만)'],
  'src/app/liftview.ts': [{ role: 5 }, 'L37 들어 올릴 때(610차): 부피를 기다리는 중 · 구멍을 찾는 중 · 매달렸을 때의 자세나 아직 셈하지 않는 까닭(role=status — 사용자가 연 뒤 · 값을 바꾼 뒤), 받지 않은 수와 더하지 못한 자리의 까닭(role=alert — 오류일 때만)'],
  'src/app/fastview.ts': [{ role: 2 }, 'L21 체결 부품 표(593차): 살펴볼 볼트의 수(role=status — 사용자가 한계를 바꿀 때), 받지 않은 한계의 까닭(role=alert — 오류일 때만)'],
  'src/app/moldview.ts': [{ role: 3 }, 'L22 두께와 구배(596차): 재는 중(role=status), 재지 못한 까닭(role=alert — 오류일 때만, 멈춤과 고르라는 말은 status)과 받지 않은 한계의 까닭(role=alert — 오류일 때만)'],
  'src/app/moveview.ts': [{ role: 6 }, 'L23 움직여 보기(597차. 손이 끼일 데가 좁은 자세인지도 — 623차): 찾는 중(role=status), 찾지 못한 까닭(role=alert — 오류일 때만, 멈춤과 고르라는 말은 status)과 받지 않은 범위의 까닭(role=alert — 오류일 때만)'],
  'src/app/stackview.ts': [{ role: 3 }, 'L25 공차 쌓기(599차): 사슬이 되지 않는 까닭(role=status — 면을 더한 뒤), 사슬을 기억하거나 열거나 검사표의 값을 넣은 뒤의 말(role=status — 600차), 받지 않은 공차 · 잰 값 · 요구와 더하지 못한 면의 까닭(role=alert — 오류일 때만). 값을 바꾼 뒤의 새 범위는 앱의 알리는 칸(say)이 말한다'],
  'src/app/inspectview.ts': [{ role: 6 }, 'L24 검사표(598차): 여는 중과 판정마다의 수 · 이어 쓴 번호와 들인 값의 말(role=status — 사용자가 열거나 값을 적은 뒤), 열지 못한 까닭과 받지 않은 공차 · 이름 · 일반 공차의 까닭(role=alert — 오류일 때만)'],
  'src/app/quoteview.ts': [{ role: 3 }, 'L20 가공 견적(592차): 켠 부품의 수와 무게 · 금액의 합(role=status — 사용자가 켜고 끄거나 값을 바꿀 때), 찾지 못한 까닭과 받지 않은 값의 까닭(role=alert — 오류일 때만). 나아간 만큼은 진행 막대'],
  'src/app/revisefield.ts': [{ role: 3 }, 'L21 앞 판의 칸(595차): 읽는 단계와 견준 결과(role=status — 사용자가 고른 뒤), 읽지 못한 까닭(role=alert — 오류일 때만). 나아간 만큼은 진행 막대'],
  'src/app/drawset.ts': [{ role: 2 }, 'L18 부품 도면 한 벌(590차): 켠 부품의 수 · 쪽수(role=status — 사용자가 켜고 끌 때)와 저장하지 못한 까닭(role=alert — 오류일 때만). 나아간 만큼은 진행 막대와 알림 아닌 글'],
  'src/app/stepsave.ts': [{ role: 2 }, 'L17 고른 부품의 STEP 저장(589차): 옮기는 중(role=status — 나아간 백분율은 숨김)과 저장하지 못한 까닭(role=alert — 오류일 때만)'],
  'src/app/holesview.ts': [{ role: 1 }, 'L12 구멍 찾기 오류 줄(role=alert — 갈아 끼울 때만, 557차)'],
  'src/app/compareview.ts': [{ role: 3 }, 'L13 앞 판과 견주기의 상태 줄(role=status — 단계와 결과, 끝난 때의 실패만 alert)과 차이를 오갈 때의 차례 「3 / 12」(role=status, 566차), 차이 보고서를 만드는 중(role=status — 나아간 수는 숨김, 570차)'],
  'src/app/cutlist.ts': [{ role: 1 }, 'L14 꺾는 자리를 받지 않은 까닭 글(role=alert — 받지 않는 수를 낼 때만 글을 넣는 오류 칸, 상자 안이라 알림 칸 대신, 575차)'],
  'src/app/stepview.ts': [{ role: 2 }, 'L15 조립 차례의 상태 줄(role=status — 셈하는 중. 나아간 수는 숨김)과 셈하지 못한 까닭(role=alert — 갈아 끼울 때만, 587차)'],
  'src/app/placed.ts': [{ role: 1 }, 'L36 조립 자리를 다 놓지 못한 문서의 띠(608차): 모두 몇 자리 가운데 몇 자리인지(role=status — 문서를 연 뒤 한 번)'],
  'src/app/panelview.ts': [{ role: 1 }, 'L9 간섭 검사 오류 줄(role=alert — 갈아 끼울 때만)'],
  // 481차: 모달 상자가 열린 동안 상자 밖 알림은 읽히지 않아(inert) 알림 글 사본을 넣는 상자 안 칸(dialogSay — 상태 막대 sayEl 꼴, README 개발 481차 문단)
  'src/app/dialog.ts': [{ role: 1 }, 'L11 대화 상자 안 알림 칸(role=status — 상자가 열린 동안의 알림 사본)'],
};

describe('288차 알림 칸(정적 글 — 판정표 바탕)', () => {
  const files = tsFiles('src');

  it('(ㄱ) 알림 칸 자리 표: aria-live·role status/alert·진행 막대가 표와 같고, assertive·aria-atomic·relevant·busy는 없다', () => {
    const got: Record<string, Partial<Record<keyof typeof SITE, number>>> = {};
    for (const f of files) {
      const code = codeOf(read(f));
      for (const [k, re] of Object.entries(SITE) as [keyof typeof SITE, RegExp][]) {
        const n = [...code.matchAll(re)].length;
        if (n) (got[f] ??= {})[k] = n;
      }
    }
    expect(got).toEqual(Object.fromEntries(Object.entries(SITES).map(([f, [n]]) => [f, n])));
  });

  it('(다) role=alert는 오류에만: 알림은 kind error만 alert, 간섭 검사는 오류 줄만 — error 알림 자리는 모두 실패 글(하지 못했습니다·실패 까닭·열기 오류)', () => {
    const app = codeOf(read(APP));
    const alerts = files.flatMap((f) =>
      codeOf(read(f))
        .split('\n')
        .filter((l) => /'alert'/.test(l))
        .map((l) => [f, l.includes("role: kind === 'error' ? 'alert' : 'status'") || (l.includes('else if (st.error)') && l.includes("role: fresh && 'alert'")) || l.includes("role: failed ? this.fresh && 'alert' : 'status'") || l.includes("role: bad ? 'alert' : 'status'") || l.includes("role: 'alert' }, h('span', {}, '판과 판금을 찾지 못했습니다:')") || l.includes("role: 'alert' }, `떼는 차례를 찾지 못했습니다: ${order.failed}`)") || l.includes("role: 'alert' }, h('span', {}, '판금 부품을 찾지 못했습니다:')") || l.includes("role: 'alert' }, h('span', {}, '앞 판의 관을 찾지 못했습니다:')") || l.includes("role: 'alert' }, h('span', {}, '앞 판의 이음을 찾지 못했습니다:')") || l.includes("role: 'alert' }, h('span', {}, '앞 판의 깎는 방향을 재지 못했습니다:')") || (l.includes("class: 'dlg-error'") && l.includes("role: 'alert'"))] as const),
    );
    // 'error' 종류 알림을 띄우는 줄(형 글 — kind?: 'info' | 'warn' | 'error' — 과 알림을 만드는 줄은 뺌)
    const errorToasts = files.flatMap((f) =>
      codeOf(read(f))
        .split('\n')
        .filter((l) => /toast/.test(l) && /'error'/.test(l) && !/kind\??: |kind === 'error'/.test(l))
        .map((l) => [f, l.trim()] as const),
    );
    // 504차: showError 몸의 오류 알림 줄은 시간 인자 ms(기본 9초)를 넘긴다
    const notFailure = errorToasts.filter(([, l]) => !/못했습니다|Failed\(e\)|this\.toast\(parts, 'error', ms, action\)/.test(l)).map(([f, l]) => `${f}: ${l}`);
    expect({
      alerts,
      errorToasts: errorToasts.map(([f]) => f).sort(),
      notFailure,
      // showError(열기 실패)만 parts로 오류 알림
      showError: /\n {2}private showError\(parts: string\[\], [^\n]*\n[^\n]*\n[^\n]*\n {4}const close = this\.toast\(parts, 'error', ms, action\);/.test(app),
    }).toEqual({
      // 알림(kind error만 alert)·주소로 열기 상자 까닭 글(받지 않는 주소일 때만 글)·간섭 검사 · 구멍 찾기 · 견주기 오류 줄(갈아 끼울 때만) · 꺾는 자리 까닭 글(575차) 여섯 자리뿐
      alerts: [
        [APP, true],
        [APP, true],
        ['src/app/bendview.ts', true],
        ['src/app/bendwas.ts', true],
        ['src/app/boltlenview.ts', true],
        ['src/app/boltlenview.ts', true],
        ['src/app/coatview.ts', true],
        ['src/app/compareview.ts', true],
        ['src/app/cutlist.ts', true],
        ['src/app/drainview.ts', true],
        ['src/app/drawset.ts', true],
        ['src/app/drillview.ts', false],
        ['src/app/drillview.ts', true],
        ['src/app/fastview.ts', true],
        ['src/app/findgroup.ts', true],
        ['src/app/fitsview.ts', true],
        ['src/app/flatview.ts', true],
        ['src/app/flatview.ts', true],
        ['src/app/foldview.ts', false],
        ['src/app/foldview.ts', true],
        ['src/app/gearpane.ts', true],
        ['src/app/holesview.ts', true],
        ['src/app/hoseview.ts', true],
        ['src/app/inspectview.ts', true],
        ['src/app/inspectview.ts', true],
        ['src/app/inspectview.ts', true],
        ['src/app/inspectview.ts', true],
        ['src/app/liftview.ts', true],
        ['src/app/linkview.ts', false],
        ['src/app/linkview.ts', true],
        ['src/app/linkview.ts', true],
        ['src/app/linkview.ts', true],
        ['src/app/linkview.ts', true],
        ['src/app/linkview.ts', true],
        ['src/app/madeview.ts', true],
        ['src/app/millview.ts', true],
        ['src/app/millwas.ts', true],
        ['src/app/moldview.ts', true],
        ['src/app/moldview.ts', true],
        ['src/app/moveview.ts', true],
        ['src/app/moveview.ts', true],
        ['src/app/nestview.ts', true],
        ['src/app/nestview.ts', true],
        ['src/app/oringpane.ts', true],
        ['src/app/packview.ts', true],
        ['src/app/panelview.ts', true],
        ['src/app/pinchview.ts', true],
        ['src/app/printview.ts', true],
        ['src/app/pullview.ts', true],
        ['src/app/quoteview.ts', true],
        ['src/app/quoteview.ts', true],
        ['src/app/revisefield.ts', true],
        ['src/app/scrubview.ts', true],
        ['src/app/stackview.ts', true],
        ['src/app/stepsave.ts', true],
        ['src/app/stepview.ts', true],
        ['src/app/torchview.ts', true],
        ['src/app/weldview.ts', true],
        ['src/app/weldwas.ts', true],
        ['src/app/wiresview.ts', true],
        ['src/app/wrenchtries.ts', true],
        ['src/app/wrenchtries.ts', true],
        ['src/app/wrenchview.ts', true],
      ],
      // 공유용 HTML로 저장(sharehtml): 빈 파일·200 MB 넘음·내보내기 실패 글(exportFailed) 한 줄 더(5 → 6) — 모두 실패 글. 553차 부품표 CSV를 건네지 못함(exportFailed) 6 → 7. 562차 투영도를 만들지 못함(exportFailed) 7 → 8. 566차 앞 판과 견주지 못함(탭을 보지 않을 때). 570차 차이 보고서를 만들지 못함
      errorToasts: [APP, APP, APP, APP, APP, APP, APP, APP, 'src/app/coatview.ts', 'src/app/compareview.ts', 'src/app/compareview.ts', 'src/app/drainview.ts', 'src/app/explodetool.ts', 'src/app/hoseview.ts', 'src/app/inspectview.ts', 'src/app/inspectview.ts', 'src/app/liftview.ts', 'src/app/madeview.ts', 'src/app/packview.ts', PANEL, 'src/app/pullview.ts', 'src/app/stackview.ts'],
      notFailure: [],
      showError: true,
    });
  });

  it('고침 줄: hearLate는 dom.ts 한 곳(앱 say·측정 띠·격리 띠, 아래 띠가 부름 — 격리·아래 띠는 289차), 측정 띠 잠금 안내는 마우스를 따라 바뀌는 동안 알림 밖 빈 칸 + 그 자리 글, 열기 끝 알림도 say, 받지 못한 조각 알림은 같은 글이 떠 있으면 그대로(289차)', () => {
    const calls: Record<string, number> = {};
    for (const f of files) {
      const n = codeOf(read(f)).split('hearLate(').length - 1;
      if (n) calls[f] = n;
    }
    const app = codeOf(read(APP));
    const bar = /\n {2}private refreshBar\(\): void \{\n[\s\S]*?\n {2}\}\n/.exec(app)?.[0] ?? '';
    // 475차: say가 띠 글 조각(노드)도 받는다(refreshBar — 넓은 화면·패널 닫힘의 고른 결과, selectlive475)
    // 482차: say의 둘째 인자 dlg(모달 상자가 열렸으면 상자 안 알림 칸에도 사본 — 다시 삼각화는 거짓, dialogsay482)
    const say = /\n {2}say\(text: string \| Node\[\], dlg = true\): void \{\n[\s\S]*?\n {2}\}\n/.exec(app)?.[0] ?? '';
    const iso = /\n {2}syncIsolate\(\): void \{\n[\s\S]*?\n {2}\}\n/.exec(app)?.[0] ?? '';
    const foot = /\n {2}private renderFoot\(\): void \{\n[\s\S]*?\n {2}\}\n/.exec(codeOf(read(PANEL)))?.[0] ?? '';
    expect({
      calls,
      define: /\nexport function hearLate\(els: Iterable<Element>\): void \{/.test(read(DOM)),
      hover: [bar.includes("'aria-hidden': !!hover && 'true'"), bar.includes('if (hover) this.measureText.lastChild!.textContent = hover;')],
      barShown: [bar.includes('const shown = this.measureBar.hidden;'), bar.includes('if (shown) hearLate(this.measureText.children);')],
      say: [say.includes('hearLate([t]);'), app.includes('this.say(`${isolateText(name)}을(를) 열었습니다.`, !carry);'), app.includes('this.sayEl.replaceChildren(`')],
      iso: [iso.includes('const late = on && this.isoBar.hidden;'), iso.includes("if (late) for (const c of [this.isoLabel, this.isoText]) hearLate([c.appendChild(h('span', {}, ...c.childNodes))]);")],
      foot: [foot.includes('const late = f.hidden;'), foot.includes('if (late) hearLate(lines);')],
      // 310차: 끊긴 때 다시 열 길이 없으면 단추(act)가 없다 — 그때는 같은 글 알림을 떼고 새로(act &&, offline310)
      burst:
        /\n {2}const was = failing\.get\(msg\)\?\.deref\(\);\n {2}const on = was && toastOf\.get\(was\)\?\.parentElement \? actOf\.get\(was\) : undefined;\n {2}if \(act && on\?\.label === act\.label\) return void \(on\.run = act\.run\);\n {2}failing\.get\(msg\)\?\.deref\(\)\?\.\(\);/.test(
          codeOf(read(DOM)),
        ),
    }).toEqual({
      // 481차: 대화 상자 안 알림 칸(dialog.ts dialogSay)도 같은 글을 다시 알릴 때 읽게 한 그림 뒤에
      calls: { [APP]: 3, [DOM]: 1, [PANEL]: 1, 'src/app/dialog.ts': 1, 'src/app/placed.ts': 1 },
      define: true,
      hover: [true, true],
      barShown: [true, true],
      say: [true, true, false],
      iso: [true, true],
      foot: [true, true],
      burst: true,
    });
  });
});

// ───────────────────────── 2부: 실제 앱 ─────────────────────────

/** 해석 워커 대신(화면 쪽 — 282·287차 꼴: 같은 해석 함수) */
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

/** 넓은 화면 마우스(휴대폰 질의·손가락 거짓) */
const fakeMatchMedia = (q: string): unknown => ({
  matches: false,
  media: q,
  onchange: null,
  addEventListener: () => {},
  removeEventListener: () => {},
  addListener: () => {},
  removeListener: () => {},
  dispatchEvent: () => true,
});

/** 마우스 포인터 사건(jsdom에 PointerEvent가 없으면 MouseEvent에 포인터 칸을 붙인다 — hover239 꼴) */
function mouse(type: string, x: number, y: number, buttons = 0): MouseEvent {
  const init = { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, button: type === 'pointermove' ? -1 : 0, buttons };
  const e = typeof PointerEvent === 'function' ? new PointerEvent(type, { ...init, pointerId: 1, pointerType: 'mouse', isPrimary: true }) : new MouseEvent(type, init);
  if (typeof PointerEvent !== 'function') {
    Object.defineProperty(e, 'pointerId', { value: 1 });
    Object.defineProperty(e, 'pointerType', { value: 'mouse' });
    Object.defineProperty(e, 'isPrimary', { value: true });
  }
  return e;
}

/** 알림 칸(aria-live off도 칸 — 그동안 듣지 않음) */
const LIVE = '[role=status], [role=alert], [role=log], [aria-live]';
/** 화면 낭독기가 듣는 글: 칸이 트리 밖([hidden]·aria-hidden 조상·aria-live off·문서 밖)이면 null, 아니면 aria-hidden 마디를 뺀 글 */
function heard(el: Element): string | null {
  if (!el.isConnected || el.closest('[hidden], [aria-hidden="true"]') || el.getAttribute('aria-live') === 'off') return null;
  const walk = (n: Node): string =>
    n.nodeType === Node.TEXT_NODE ? (n.nodeValue ?? '') : n instanceof Element && n.getAttribute('aria-hidden') === 'true' ? '' : [...n.childNodes].map(walk).join('');
  return walk(el).replace(/\s+/g, ' ').trim();
}
/** 칸 이름(시험 글) */
const nameOf = (el: Element): string => el.classList[0] ?? el.tagName.toLowerCase();

interface Said {
  who: string;
  text: string;
  /** 앞 듣는 글(null = 트리 밖에서 글이 든 채 나타남 — (마)) */
  from: string | null;
  alert: boolean;
}

/** 바깥 알림 칸마다 듣는 글이 비지 않은 다른 글로 바뀐 때(= 읽힘)를 모은다 */
class Watch {
  private readonly said: Said[] = [];
  private readonly last = new Map<Element, string | null>();
  private readonly mo: MutationObserver;
  constructor(private readonly root: Element) {
    this.mo = new MutationObserver(() => this.sample());
    this.mo.observe(root, { subtree: true, childList: true, characterData: true, attributes: true });
    this.sample(true);
  }
  sample(quiet = false): void {
    this.mo.takeRecords();
    const regions = [...this.root.querySelectorAll(LIVE)].filter((el) => !el.parentElement?.closest(LIVE));
    for (const el of regions) {
      const now = heard(el);
      const was = this.last.has(el) ? this.last.get(el)! : null;
      if (now === was) continue;
      this.last.set(el, now);
      if (!quiet && now) this.said.push({ who: nameOf(el), text: now, from: was, alert: el.getAttribute('role') === 'alert' });
    }
    for (const el of [...this.last.keys()]) if (!regions.includes(el)) this.last.set(el, null);
  }
  take(): Said[] {
    this.sample();
    return this.said.splice(0);
  }
  stop(): void {
    this.mo.disconnect();
  }
}

/** 시험이 들여다보는 앱 안(비공개 칸·길) */
interface Inner {
  viewer: Viewer3d | null;
  panelOpen: boolean;
  showHoverSnap(): void;
  updateStatus(): void;
  setLoading(l: { name: string; fraction: number; stage: string } | null): void;
  onMeasure(m: MeasureResult | null): void;
}

describe('288차 실제 앱: 알림 칸 홍수·누락', () => {
  let root: HTMLElement;
  let app: StepApp;
  let inner: Inner;
  let watch: Watch | null = null;
  let unlocalize: (() => void) | null = null;
  const stubbed: string[] = [];
  const saved = {
    href: location.href,
    lang: document.documentElement.lang,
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
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(287차와 같은 목록)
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
    g.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
    g.matchMedia = fakeMatchMedia;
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
      return { left: 0, top: 0, right: 1000, bottom: 600, width: 1000, height: 600, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
    };
  });

  afterEach(() => {
    vi.useRealTimers();
    // 18·19번: 뷰어 값 덮어쓰기를 걷는다(코어 값으로)
    const v = inner?.viewer as unknown as Record<string, unknown> | null;
    for (const k of stubbed.splice(0)) if (v) Reflect.deleteProperty(v, k);
  });

  afterAll(() => {
    watch?.stop();
    vi.useRealTimers();
    closeMenu();
    closeDialog();
    unlocalize?.();
    root?.remove();
    process.off('unhandledRejection', onRejection);
    process.off('uncaughtException', onException);
    window.removeEventListener('error', onWindowError);
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
    history.replaceState(null, '', saved.href);
    document.documentElement.lang = saved.lang;
    fast.restore();
  });

  let fast: ReturnType<typeof fastApp>;
  /** 앱이 할 일이 없을 때까지(idle.ts) */
  const settle = (): Promise<void> => fast.settle();
  /** 넓은 화면 마우스로 앱 → 번역층 → start(main.ts 차례) → 예제 */
  async function ready(): Promise<void> {
    if (app?.doc) return;
    history.replaceState(null, '', '/');
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    inner = app as unknown as Inner;
    unlocalize = await installLocalization(root);
    await app.start();
    await settle();
    expect(await app.openSample()).toBe(true);
    await settle();
    watch = new Watch(root);
  }
  /** 뷰어 값 덮어쓰기(이 시험 동안 — afterEach가 걷음) */
  const stub = (k: string, get: () => unknown): void => {
    Object.defineProperty(inner.viewer!, k, { configurable: true, get });
    stubbed.push(k);
  };
  /** 가짜 시계(1초 = 60 그림) — 그림·미룸·시각만 */
  const fakeClock = (): void => void vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
  /** 칸마다 읽힌 수 */
  const countBy = (s: Said[]): Record<string, number> => s.reduce<Record<string, number>>((o, x) => ((o[x.who] = (o[x.who] ?? 0) + 1), o), {});
  const list = (s: Said[]): string => s.map((x) => `${x.who}: ${x.text}`).join(' / ');
  const canvas = (): HTMLCanvasElement => inner.viewer!.canvas;

  it('(가) 두 점 측정 첫 점 뒤 마우스를 옮기는 동안(포인터 사건 60번 · 1초): 측정 띠 글 칸이 커서 아래 잠글 방향을 따라 다시 읽히지 않는다 — 칸마다 1초에 한 번 넘지 않음', async () => {
    await ready();
    const bad: string[] = [];
    app.toggleMeasure(true);
    await settle();
    // 코어 값: 첫 점을 찍었고(끝점을 잡는 중) 가상 커서·잠금 없음, 커서 아래 잠글 방향(축·모서리)은 마우스 자리마다
    let lockable = false;
    stub('measurePointCount', () => 1);
    stub('measureHoverLock', () => (lockable ? { kind: 'axis', axis: 'x', direction: [1, 0, 0] } : null));
    inner.updateStatus();
    await settle();
    const hint = root.querySelector('.mb-text')?.textContent ?? '';
    if (!/끝점을 누르십시오/.test(hint)) bad.push(`첫 점 뒤 띠 글이 아님: ${hint}`);
    watch!.take();
    fakeClock();
    for (let i = 0; i < 60; i++) {
      lockable = i % 2 === 0;
      canvas().dispatchEvent(mouse('pointermove', 300 + i * 5, 300));
      // 코어 미리 보기 알림(onMeasureHoverChange — 커서 아래 붙잡을 점이 바뀐 그림 뒤)
      inner.showHoverSnap();
      await vi.advanceTimersByTimeAsync(17);
      watch!.sample();
    }
    const during = watch!.take();
    await vi.advanceTimersByTimeAsync(1000);
    const after = watch!.take();
    vi.useRealTimers();
    // 보이는 띠 글은 마우스를 따라 그대로 바뀐다(보는 사람 몫 — 상태 막대와 같은 글)
    const seen = root.querySelector('.mb-text .mb-lock-hint')?.textContent ?? '';
    for (const [who, n] of Object.entries(countBy(during))) if (n > 1) bad.push(`끄는 1초 동안 ${who} ${n}번 읽힘: ${list(during.filter((x) => x.who === who).slice(0, 4))} …`);
    for (const [who, n] of Object.entries(countBy(after))) if (n > 1) bad.push(`끝난 뒤 1초에 ${who} ${n}번 읽힘`);
    if (!/화살표로 축 잠금|Shift·화살표로 방향 잠금/.test(seen)) bad.push(`보이는 잠금 안내가 없음: ${seen}`);
    app.toggleMeasure(false);
    await settle();
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('(가) 카메라 끌기·분해 밀대 끌기(사건 60번 · 1초)는 알림 칸을 바꾸지 않고, 해석 진행(60번)은 단계 칸만 단계가 바뀔 때 — 진행률은 진행 막대 값', async () => {
    await ready();
    const bad: string[] = [];
    // 카메라 끌기(고르기 모드 — 누른 채 옮김)
    watch!.take();
    fakeClock();
    canvas().dispatchEvent(mouse('pointerdown', 400, 300, 1));
    for (let i = 1; i <= 60; i++) {
      canvas().dispatchEvent(mouse('pointermove', 400 + i * 4, 300 + i, 1));
      await vi.advanceTimersByTimeAsync(17);
      watch!.sample();
    }
    canvas().dispatchEvent(mouse('pointerup', 640, 360));
    await vi.advanceTimersByTimeAsync(1000);
    vi.useRealTimers();
    const cam = watch!.take();
    if (cam.length) bad.push(`카메라 끌기: ${list(cam)}`);
    // 분해 밀대 끌기
    app.toggleExplode(true);
    await settle();
    watch!.take();
    const slider = root.querySelector<HTMLInputElement>('.explode-slider')!;
    fakeClock();
    for (let i = 1; i <= 60; i++) {
      slider.value = String(i);
      slider.dispatchEvent(new Event('input', { bubbles: true }));
      await vi.advanceTimersByTimeAsync(17);
      watch!.sample();
    }
    await vi.advanceTimersByTimeAsync(1000);
    vi.useRealTimers();
    const exp = watch!.take();
    if (exp.length) bad.push(`분해 밀대: ${list(exp)}`);
    app.toggleExplode(false);
    await settle();
    // 해석 진행: 단계 셋(읽기 10·구조 10·삼각화 40), 진행률은 매번
    watch!.take();
    const bar = root.querySelector<HTMLElement>('.busy-bar')!;
    const values = new Set<string | null>();
    fakeClock();
    for (let i = 0; i < 60; i++) {
      inner.setLoading({ name: 'a.stp', fraction: i / 60, stage: i < 10 ? '읽기' : i < 20 ? '구조' : '삼각화' });
      values.add(bar.getAttribute('aria-valuenow'));
      await vi.advanceTimersByTimeAsync(17);
      watch!.sample();
    }
    const prog = watch!.take();
    inner.setLoading(null);
    await vi.advanceTimersByTimeAsync(1000);
    vi.useRealTimers();
    watch!.take();
    const stages = prog.filter((x) => x.who === 'busy-stage').map((x) => x.text);
    if (stages.join('|') !== '읽기…|구조…|삼각화…') bad.push(`단계 칸이 단계마다 한 번이 아님: ${stages.join('|')}`);
    const other = prog.filter((x) => x.who !== 'busy-stage');
    if (other.length) bad.push(`진행 중 다른 알림 칸: ${list(other)}`);
    if (values.size < 50) bad.push(`진행 막대 값이 진행마다 바뀌지 않음(${values.size})`);
    await settle();
    expect([bad, uncaught], bad.join('\n')).toEqual([[], []]);
  });

  it('(나)·(라) 같은 동작 두 번: 같은 문서를 다시 열기(열었습니다)·같은 측정값·같은 안내 알림 — 두 번째도 읽히고, 같은 글을 읽는 알림 칸은 하나', async () => {
    await ready();
    const bad: string[] = [];
    // 같은 문서를 다시 열기(다시 읽기·같은 예제·최근 문서 — 열기 끝 알림 글이 같다)
    watch!.take();
    expect(await app.openSample()).toBe(true);
    await settle();
    const reopened = watch!.take().filter((x) => /열었습니다\.$/.test(x.text));
    if (reopened.length !== 1) bad.push(`다시 연 끝 알림이 한 번이 아님(${reopened.length}): ${list(reopened)}`);
    else if (reopened[0]!.who !== 'sr-only') bad.push(`열기 끝을 읽는 칸: ${reopened[0]!.who}`);
    // 같은 측정값을 두 번(코어 차례: 결과 → 새 첫 점(결과 지움) → 같은 결과)
    app.toggleMeasure(true);
    await settle();
    watch!.take();
    const m = { a: [0, 0, 0], b: [10, 0, 0], distance: 10, dx: 10, dy: 0, dz: 0, snapA: 'vertex', snapB: 'vertex' } as unknown as MeasureResult;
    inner.onMeasure(m);
    watch!.sample();
    inner.onMeasure(null);
    watch!.sample();
    inner.onMeasure(m);
    await settle();
    const results = watch!.take().filter((x) => /dx 10/.test(x.text));
    if (results.length !== 2) bad.push(`같은 측정값 두 번이 두 번 읽히지 않음(${results.length}): ${list(results)}`);
    const readers = new Set(results.map((x) => x.who));
    if (readers.size !== 1 || !readers.has('mb-text')) bad.push(`측정 결과를 읽는 칸: ${[...readers].join(', ')}`);
    app.toggleMeasure(false);
    await settle();
    // 같은 안내 알림 두 번(고른 것 없이 「이것만 보기」 — 누름 사이에 그림)
    watch!.take();
    app.isolateSelection();
    await settle();
    app.isolateSelection();
    await settle();
    const tips = watch!.take().filter((x) => /먼저 부품을 고르십시오/.test(x.text));
    if (tips.length !== 2) bad.push(`같은 안내 두 번이 두 번 읽히지 않음(${tips.length})`);
    for (const x of root.querySelectorAll<HTMLButtonElement>('.toasts button.icon-btn[aria-label="알림 닫기"]')) x.click();
    await settle();
    expect([bad, uncaught], bad.join('\n')).toEqual([[], []]);
  });

  it('(마) 숨었던 칸이 보이는 차례에는 듣는 글이 비어 있고 한 번 그린 뒤 읽힌다: 측정 띠(측정 켬)·단계 칸(여는 중)·아래 띠(처음 고름)·격리 띠(이것만 보기) — 뒤 둘은 289차', async () => {
    await ready();
    const bad: string[] = [];
    /** 트리 밖에서 글이 든 채 나타난 칸(alert는 붙는 순간 알리므로 뺌) */
    const born = (s: Said[]): string[] => s.filter((x) => x.from === null && !x.alert).map((x) => `${x.who}: ${x.text}`);
    // 측정 띠(넓은 화면도 측정 중에는 보임)
    watch!.take();
    app.toggleMeasure(true);
    watch!.sample();
    bad.push(...born(watch!.take()).map((x) => `측정 켬 — ${x}`));
    await settle();
    const hint = watch!.take().filter((x) => x.who === 'mb-text');
    if (hint.length !== 1 || !/잴 시작점/.test(hint[0]!.text)) bad.push(`측정 띠 첫 안내가 한 번 그린 뒤 읽히지 않음: ${list(hint)}`);
    app.toggleMeasure(false);
    await settle();
    // 아래 띠(패널 — 넓은 화면은 열려 있음): 아무것도 고르지 않았다가 처음 고름 — 289차 고침(288차 판정표 L7 둠이던 것)
    app.selectKey(null);
    await settle();
    watch!.take();
    app.selectKey('0');
    watch!.sample();
    bad.push(...born(watch!.take()).map((x) => `처음 고름 — ${x}`));
    await settle();
    const foot = watch!.take().filter((x) => x.who === 'panel-foot');
    if (foot.length !== 1) bad.push(`아래 띠 첫 글이 한 번 그린 뒤 한 번 읽히지 않음(${foot.length}): ${list(foot)}`);
    // 단계 칸(157차 — 숨었던 카드는 빈 칸을 그린 뒤 첫 단계)
    inner.setLoading({ name: 'a.stp', fraction: 0, stage: '읽기' });
    watch!.sample();
    bad.push(...born(watch!.take()).map((x) => `여는 중 — ${x}`));
    await settle();
    inner.setLoading(null);
    await settle();
    // 격리 띠(이것만 보기): 두 칸(role=status)이 띠와 함께 보이는 차례 — 289차 고침(288차 판정표 L6 둠이던 것)
    watch!.take();
    app.isolateSelection();
    watch!.sample();
    bad.push(...born(watch!.take()).map((x) => `격리 — ${x}`));
    await settle();
    const iso = countBy(watch!.take().filter((x) => x.who.startsWith('iso-')));
    if (Object.keys(iso).length !== 2 || iso['iso-label'] !== 1 || iso['iso-text'] !== 1) bad.push(`격리 띠 두 칸이 한 번 그린 뒤 한 번씩 읽히지 않음: ${JSON.stringify(iso)}`);
    app.unisolate();
    app.selectKey(null);
    await settle();
    expect([bad, uncaught], bad.join('\n')).toEqual([[], []]);
  });

  it('(가) 289차: 분해 조각을 받지 못한 채 분해 밀대를 끄는 동안(input 60번 · 1초) 「분해 보기를 받지 못했습니다」 알림은 한 번만 붙는다 — 전에는 input마다 갈아 끼워(새 알림) 거듭 읽혔다', async () => {
    await ready();
    const bad: string[] = [];
    const a = app as unknown as { explodeUi: unknown; explodeLoad: Promise<unknown> | null };
    app.toggleExplode(true);
    await settle();
    const keep = [a.explodeUi, a.explodeLoad] as const;
    // 받지 못한 조각(모듈 지도가 실패를 기억 — 다시 받아도 곧 거절)
    const gone = Promise.reject(new TypeError('Failed to fetch dynamically imported module: https://example.test/assets/explodebar-0.js'));
    gone.catch(() => {});
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const box = root.querySelector('.toasts')!;
    let added = 0;
    const count = (rs: MutationRecord[]): void => {
      for (const r of rs) for (const n of r.addedNodes) if (n instanceof Element && n.textContent?.includes('분해 보기를 받지 못했습니다.')) added++;
    };
    const mo = new MutationObserver(count);
    mo.observe(box, { childList: true });
    a.explodeUi = null;
    a.explodeLoad = gone;
    const slider = root.querySelector<HTMLInputElement>('.explode-slider')!;
    fakeClock();
    try {
      for (let i = 1; i <= 60; i++) {
        slider.value = String(i);
        slider.dispatchEvent(new Event('input', { bubbles: true }));
        await vi.advanceTimersByTimeAsync(17);
      }
      count(mo.takeRecords());
    } finally {
      vi.useRealTimers();
      mo.disconnect();
      a.explodeUi = keep[0];
      a.explodeLoad = keep[1];
    }
    const shown = [...box.children].filter((t) => t.textContent?.includes('분해 보기를 받지 못했습니다.')).length;
    if (added !== 1 || shown !== 1) bad.push(`끄는 1초 동안 「분해 보기를 받지 못했습니다」 알림이 ${added}번 붙음(남은 것 ${shown}) — 붙을 때마다 읽힘`);
    if (errors.mock.calls.length < 60) bad.push(`받지 못함이 input마다 나지 않음(${errors.mock.calls.length} — 시험 잘못)`);
    errors.mockRestore();
    for (const x of root.querySelectorAll<HTMLButtonElement>('.toasts button.icon-btn[aria-label="알림 닫기"]')) x.click();
    app.toggleExplode(false);
    await settle();
    watch!.take();
    expect([bad, uncaught], bad.join('\n')).toEqual([[], []]);
  });
});
