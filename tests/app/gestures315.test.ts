// @vitest-environment jsdom
/**
 * 315차(재발 막기): 한 손가락·한 번 누름 감사(WCAG 2.5.1 몸짓·2.5.4 움직임 작동 — NC 304차와 같은 주제). 한 손만 쓰거나 손 떨림·보조 기구(스타일러스 하나·
 * 스위치·머리 마우스)를 쓰는 사람은 두 손가락 벌리기·두 손가락 끌기·길 그리기를 못 한다. 여러 손가락 몸짓으로만 되는 일마다 한 손가락·한 번 누름 길이 화면에 있는지 본다.
 * - 315차 감사(.runtime 표 G1~G14): 3D 확대·축소는 두 손가락 벌리기(코어)뿐이었다 — 휴대폰에는 휠·확대 키가 없고 「전체 보기」·「맞춰 보기」는 정해진 배율.
 *   「표준 뷰」 메뉴(휴대폰 도구 막대에도 있음) 「홈 뷰」 다음에 「확대」·「축소」(코어 zoomBy(0.8)·zoomBy(1.25) — 두 손가락 벌리기와 같은 zoomCamera)를 더했다.
 *   3D 이동(두 손가락 끌기)은 부품·면을 가운데로(두 번 누름·「맞춰 보기」·「정면」 — 「확대」가 그 가운데로 다가간다), 임의 이동 단추는 사용자 결정 거리(코어 panBy 없음).
 *   한 손가락 끌기(돌리기·손잡이·밀대·분해 손질)는 2.5.7 차수(236차 targetsize234 DRAGS), 쓸어 넘기기·기기 움직임 듣기는 0곳.
 * - 1부 정적 글: 몸짓 표(GESTURES — 일마다 몸짓 자리와 한 손가락 길 자리가 원문에 있는지), 기기 움직임(devicemotion·deviceorientation) 듣기·터치·제스처 듣개 0,
 *   몸짓 넘김 줄(aim.ts·explodedrag.ts·explodebar.ts)과 코어 두 손가락 처리가 그대로((바) 몸짓을 없애지 않음), 새 원문 둘이 다섯 언어로.
 * - 2부 실제 앱(StepApp — jsdom 휴대폰 가짜(좁은 화면·손가락 기기), 실제 코어·가짜 WebGL2, 해석은 가짜 Worker — 280차 꼴): 휴대폰 도구 막대 「표준 뷰」 → 「확대」·「축소」가
 *   카메라 거리를 0.8·1.25배로(보는 방향·대상점 그대로), 표준 뷰 「앞」이 코어 setView('front')와 같은 보기 방향, 「전체 보기」가 코어 fit과 같은 카메라,
 *   「보기 설정」 → 「그리기 모드…」 → 「분해 보기」와 분해 밀대가 분해 정도를. 이름(보이는 글)이 하나뿐인지, 앱이 기기 움직임·터치 듣개를 걸지 않는지. 어긴 것 목록 전체를 메시지로.
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저(280차 목록). 13번: 기다림은 마감 안 DOM 조용함·카메라 멈춤뿐(횟수 고리 없음).
 *   18·19번: 이 파일이 건 시계·가짜(matchMedia·창 크기·듣개 기록)는 파일 끝에 모두 되돌린다. 12번: src를 소스 글로 읽는다(아래 파일의 줄을 바꾸면 이 시험도).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { CameraState } from 'opencad-viewer3d';
import { VIEW_LABELS } from 'opencad-viewer3d/viewkeys';
import { catalogs } from '../../site/i18n.mjs';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu, menuOpen } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { errorText, type ParseOptions } from '../../src/app/protocol';
import { fake2d, fakeGL } from './fakeview';

const ROOT = join(__dirname, '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
/** dir 아래 .ts·.mjs·.js 전부(저장소 기준 경로, 이름 차례) */
function codeFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir))
    .sort()
    .flatMap((f) => (statSync(join(ROOT, dir, f)).isDirectory() ? codeFiles(`${dir}/${f}`) : /\.(ts|mjs|js)$/.test(f) ? [`${dir}/${f}`] : []));
}

const APP = 'src/app/app.ts';
const TOOLBAR = 'src/app/toolbar.ts';
const AIM = 'src/app/aim.ts';
const DRAG = 'src/app/explodedrag.ts';
const BAR = 'src/app/explodebar.ts';
const CORE = 'node_modules/opencad-viewer3d/src/viewer.ts';
const LANGS = ['en', 'ja', 'zh-CN', 'de'] as const;
const ZOOM_LABELS = ['확대', '축소'] as const;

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

/** 315차 몸짓 표(.runtime 표 G1~G11 — G12 쓸어 넘기기·G13 기기 움직임은 아래 0곳 셈, G14 뷰 큐브는 코어 몫) */
interface Gesture {
  id: string;
  what: string;
  /** multi = 여러 손가락, handover = 한 손가락 일 중 둘째 손가락을 코어 두 손가락으로 넘김, drag = 한 손가락 끌기(2.5.7), hold = 길게 누르기(한 점) */
  kind: 'multi' | 'handover' | 'drag' | 'hold';
  /** 몸짓 자리(저장소 경로, 정규식) */
  at: [string, RegExp];
  /** 한 손가락·한 번 누름 길(저장소 경로, 정규식) — 없으면 빈 목록(= 어김) */
  tap: [string, RegExp][];
  verdict: 'fixed' | 'alt' | '2.5.7' | 'point';
}
const GESTURES: Gesture[] = [
  {
    id: 'G1',
    what: '3D 확대·축소(임의 배율) — 두 손가락 벌리기·오므리기',
    kind: 'multi',
    at: [CORE, /this\.cam = zoomCamera\(this\.cam, t\.dist \/ dist, this\.zoomAnchor\(f2, cx, cy, false\), this\.zoomLimits\(\)\);/],
    tap: [
      [TOOLBAR, /\{ label: '확대', sep: true, run: \(\) => H\.zoomBy\?\.\(0\.8\) \},\s*\{ label: '축소', run: \(\) => H\.zoomBy\?\.\(1\.25\) \},/],
      [APP, /\n {2}zoomBy\(f: number\): void \{\n {4}this\.viewer\?\.zoomBy\(f\);\n {2}\}/],
      [CORE, /zoomBy\(factor: number\): void \{\n {4}this\.finishAnim\(\);\n {4}this\.cam = zoomCamera\(this\.cam, factor, this\.cam\.target, this\.zoomLimits\(\)\);/],
    ],
    verdict: 'fixed',
  },
  {
    id: 'G2',
    what: '3D 이동 — 두 손가락 끌기(부품·면을 가운데로: 두 번 누름·「맞춰 보기」·면 「정면」·「전체 보기」)',
    kind: 'multi',
    at: [CORE, /this\.cam = panCamera\(this\.cam, f, cx - t\.cx, cy - t\.cy\);/],
    tap: [
      [APP, /if \(p && e\.clicks === 2 && !v\.measureMode\) this\.fitSelection\(\);/],
      [APP, /this\.selFit\.addEventListener\('click', \(\) => this\.fitSelection\(\)\);/],
      ['src/app/facepick.ts', /button\('정면', '고른 면을 정면으로 보기', icon\('focus', 16\), \(\) => host\.lookAtFace\(\)\)/],
      [TOOLBAR, /this\.add\('fit', '전체 보기', '전체 보기 \(F\)', \(\) => H\.fit\(\)/],
    ],
    verdict: 'alt',
  },
  {
    id: 'G3',
    what: '정밀 조준 중 둘째 손가락 → 코어 두 손가락(G1·G2의 길)',
    kind: 'handover',
    at: [AIM, /if \(this\.presses\.size\) \{\n {6}this\.stopTimer\(\);\n {6}this\.rejoin\(\);\n {4}\}/],
    tap: [[TOOLBAR, /\{ label: '확대', sep: true, run: \(\) => H\.zoomBy\?\.\(0\.8\) \}/]],
    verdict: 'fixed',
  },
  {
    id: 'G4',
    what: '분해 끌기 중 둘째 손가락 → 코어 두 손가락(끌기는 앞 자리로 — G1·G2의 길)',
    kind: 'handover',
    at: [DRAG, /end: \(p, why\) => this\.released\(p, why\),[\s\S]*if \(a\.live\) this\.opts\.end\(why === 'up'\);/],
    tap: [[TOOLBAR, /\{ label: '축소', run: \(\) => H\.zoomBy\?\.\(1\.25\) \}/]],
    verdict: 'fixed',
  },
  {
    id: 'G5',
    what: '분해 「스냅」 — 끄는 동안 둘째 손가락으로 누름',
    kind: 'multi',
    at: [BAR, /this\.snapBtn\.addEventListener\('pointerup', \(e\) => \{\n {6}if \(e\.pointerType !== 'touch' \|\| e\.isPrimary\) return;/],
    tap: [[BAR, /this\.snapBtn\.addEventListener\('click', \(e\) => \{\n {6}if \(touched >= 0 && e\.timeStamp - touched < 800\) touched = -1;\n {6}else toggle\(\);/]],
    verdict: 'alt',
  },
  { id: 'G6', what: '3D 임의 돌리기 — 한 손가락 끌기(표준 뷰 메뉴·뷰 큐브)', kind: 'drag', at: [CORE, /'orbit'/], tap: [[TOOLBAR, /\.\.\.VIEW_MENU\.map\(/]], verdict: '2.5.7' },
  { id: 'G7', what: '패널·시트 크기 손잡이 끌기', kind: 'drag', at: ['src/app/resize.ts', /addEventListener\('pointermove', \(e\) => this\.move\(e\)\)/], tap: [['src/app/resize.ts', /173차\(WCAG 2\.5\.7 끄는 동작\)/]], verdict: '2.5.7' },
  { id: 'G8', what: '단면 손잡이 끌기', kind: 'drag', at: ['src/app/sectionbar.ts', /this\.handle\.addEventListener\('pointermove'/], tap: [['src/app/sectionbar.ts', /type: 'number', class: 'section-num'/]], verdict: '2.5.7' },
  { id: 'G9', what: '분해 정도 밀대 끌기', kind: 'drag', at: [APP, /type: 'range', class: 'explode-slider'/], tap: [['src/app/toolbar.ts', /\{ label: '분해 보기', checked: H\.explodeOpen, toggle: true, run: \(\) => H\.toggleExplode\(\) \}/]], verdict: '2.5.7' },
  { id: 'G10', what: '분해 손질 옮기기 — 부품 끌기', kind: 'drag', at: [DRAG, /t\.addEventListener\('pointermove', move, true\)/], tap: [['src/app/explodetool.ts', /label: '거리로 옮기기…', hint: 'Enter'/]], verdict: '2.5.7' },
  {
    id: 'G11',
    what: '작업 메뉴·정밀 조준·나무 줄 메뉴 — 길게 누르기(한 점·길 없음 — 2.5.1 몸짓 아님)',
    kind: 'hold',
    at: [AIM, /export const HOLD_MENU_MS = 500;/],
    tap: [[APP, /'aria-label': '작업 메뉴', 'aria-haspopup': 'menu'/]],
    verdict: 'point',
  },
];

describe('315차 한 손가락·한 번 누름(정적 글)', () => {
  it('(가)(나) 몸짓 표 — 일마다 몸짓 자리와 한 손가락·한 번 누름 길이 원문에 있고, 여러 손가락으로만 되는 일 0', () => {
    const bad: string[] = [];
    for (const x of GESTURES) {
      if (!x.at[1].test(read(x.at[0]))) bad.push(`${x.id} ${x.what}: 몸짓 자리 없음 ${x.at[0]} ${x.at[1]}`);
      if (!x.tap.length) bad.push(`${x.id} ${x.what}: 한 손가락 길 없음`);
      for (const [f, re] of x.tap) if (!re.test(read(f))) bad.push(`${x.id} ${x.what}: 한 손가락 길 없음 — ${f} ${re}`);
    }
    // 「확대」·「축소」는 표준 뷰 메뉴의 「홈 뷰」 다음·뷰 목록 앞(휴대폰에서 굴리지 않고 닿음 — 끝은 277차 키 도움말 자리)
    const tb = read(TOOLBAR);
    const order = ["label: '홈 뷰', hint: 'Home'", "label: '확대'", "label: '축소'", '...VIEW_MENU.map(', "label: '지금 보기를 홈 뷰로'", "label: '키보드로 3D 보기 다루기'"].map((s) => tb.indexOf(s));
    if (order.some((at, i) => at < 0 || (i > 0 && at < order[i - 1]!))) bad.push(`표준 뷰 메뉴 차례(홈 뷰 → 확대 → 축소 → 뷰 → 홈 뷰로 → 키 도움말): ${order.join('·')}`);
    // 도구 막대 호스트의 확대 함수(선택 — 시험 호스트는 없어도 된다), 앱이 그 함수를 갖는다(new Toolbar(this))
    if (!/\n {2}zoomBy\?\(factor: number\): void;/.test(tb)) bad.push('ToolbarHost에 zoomBy?(factor) 없음');
    if (!read(APP).includes('this.toolbar = new Toolbar(this);')) bad.push('앱이 도구 막대 호스트가 아님');
    expect(
      [GESTURES.map((x) => `${x.id} ${x.kind} ${x.verdict}`), bad],
      bad.join('\n'),
    ).toEqual([
      ['G1 multi fixed', 'G2 multi alt', 'G3 handover fixed', 'G4 handover fixed', 'G5 multi alt', 'G6 drag 2.5.7', 'G7 drag 2.5.7', 'G8 drag 2.5.7', 'G9 drag 2.5.7', 'G10 drag 2.5.7', 'G11 hold point'],
      [],
    ]);
  });

  it('(다)(나) 기기 움직임(devicemotion·deviceorientation)·터치·제스처 듣개 0 — 앱 src·코어 src·index.html, 두 손가락 몸짓은 그대로(바)', () => {
    const bad: string[] = [];
    const files = [...codeFiles('src'), ...codeFiles('node_modules/opencad-viewer3d/src'), 'index.html'];
    for (const f of files)
      read(f)
        .split('\n')
        .forEach((l, i) => {
          if (/devicemotion|deviceorientation/i.test(l)) bad.push(`${f}:${i + 1} 기기 움직임: ${l.trim().slice(0, 80)}`);
          if (f.startsWith('src/') && /addEventListener\(\s*'(touchstart|touchmove|touchend|gesturestart|gesturechange|gestureend)'/.test(l)) bad.push(`${f}:${i + 1} 터치·제스처 듣개(쓸어 넘기기 후보)`);
        });
    // (바) 몸짓 자체를 없애지 않았다: 코어 두 손가락 이동·확대, 넘김 줄
    const core = read(CORE);
    if (!/if \(this\.pointers\.size < 2 \|\| !this\.touch\) return;/.test(core)) bad.push('코어 두 손가락 처리 줄이 없음');
    expect([files.length > 100, bad], bad.join('\n')).toEqual([true, []]);
  });

  it('(마) 새 원문 「확대」·「축소」가 네 사전에 있고 한글 없이 서로 다른 값, 앱 원문에 그대로', () => {
    const bad: string[] = [];
    for (const lang of LANGS) {
      const cat = (catalogs as Record<string, Record<string, string>>)[lang]!;
      const vals = ZOOM_LABELS.map((k) => cat[k]);
      for (const [i, v] of vals.entries()) if (!v || /[가-힣]/.test(v)) bad.push(`${lang} ${ZOOM_LABELS[i]}: ${v ?? '없음'}`);
      if (vals[0] && vals[0] === vals[1]) bad.push(`${lang}: 확대·축소가 같은 값 ${vals[0]}`);
      for (const [i, v] of vals.entries()) {
        const twins = Object.keys(cat).filter((k) => k !== ZOOM_LABELS[i] && v && cat[k] === v);
        if (twins.length) bad.push(`${lang} ${ZOOM_LABELS[i]}: 같은 값 열쇠 ${twins.join('·')}`);
      }
    }
    for (const k of ZOOM_LABELS) if (!read(TOOLBAR).includes(`label: '${k}'`)) bad.push(`toolbar.ts에 원문 「${k}」 없음`);
    expect(bad, bad.join('\n')).toEqual([]);
  });
});

// ───────────────────────── 2부: 실제 앱(휴대폰) ─────────────────────────

/** 해석 워커 대신(화면 쪽 — 278·280차 꼴: 같은 해석 함수) */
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

/** 휴대폰 가짜(app.ts NARROW·PHONE·COARSE — 좁은 화면·손가락 기기), 그 밖 질의(색 모드·홈 화면 앱 등)는 아님 */
const PHONE_QUERIES = new Set(['(max-width: 759.98px)', '(max-width: 759.98px), (pointer: coarse) and (max-height: 499.98px)', '(pointer: coarse)']);
function fakeMatchMedia(q: string): unknown {
  return { matches: PHONE_QUERIES.has(q), media: q, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => true };
}

/** 앱이 거는 듣개 종류(기기 움직임·터치·제스처 — 걸면 안 됨) */
const MOTION_TYPES = /^(devicemotion|deviceorientation|deviceorientationabsolute|touchstart|touchmove|touchend|gesturestart|gesturechange|gestureend)$/;

describe('315차 실제 앱(휴대폰): 두 손가락 일을 한 손가락·한 번 누름으로', () => {
  let root: HTMLElement;
  let app: StepApp;
  let unlocalize: (() => void) | null = null;
  const saved = {
    href: location.href,
    lang: document.documentElement.lang,
    worker: g.Worker,
    getContext: HTMLCanvasElement.prototype.getContext,
    rect: Element.prototype.getBoundingClientRect,
    ro: g.ResizeObserver,
    mm: g.matchMedia,
    listen: EventTarget.prototype.addEventListener,
    iw: Object.getOwnPropertyDescriptor(window, 'innerWidth'),
    ih: Object.getOwnPropertyDescriptor(window, 'innerHeight'),
  };
  /** 시험 동안 걸린 기기 움직임·터치·제스처 듣개 */
  const motion: string[] = [];
  const uncaught: string[] = [];
  const onRejection = (r: unknown): void => void uncaught.push(`unhandledRejection: ${errorText(r)}`);
  const onException = (e: unknown): void => void uncaught.push(`uncaughtException: ${errorText(e)}`);
  const onWindowError = (ev: ErrorEvent): void => void uncaught.push(`window error: ${ev.message}`);

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(280차와 같은 목록)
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
    const listen = saved.listen;
    EventTarget.prototype.addEventListener = function (this: EventTarget, type: string, ...rest: unknown[]): void {
      if (MOTION_TYPES.test(type)) motion.push(`${(this as { constructor?: { name?: string } }).constructor?.name ?? '?'} ${type}`);
      return (listen as (...a: unknown[]) => void).call(this, type, ...rest);
    } as typeof EventTarget.prototype.addEventListener;
    Object.defineProperty(window, 'innerWidth', { value: 375, configurable: true, writable: true });
    Object.defineProperty(window, 'innerHeight', { value: 812, configurable: true, writable: true });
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
      return { left: 0, top: 0, right: 375, bottom: 600, width: 375, height: 600, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
    };
  });

  afterAll(() => {
    closeMenu();
    closeDialog();
    unlocalize?.();
    root?.remove();
    process.off('unhandledRejection', onRejection);
    process.off('uncaughtException', onException);
    window.removeEventListener('error', onWindowError);
    EventTarget.prototype.addEventListener = saved.listen;
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
    if (saved.iw) Object.defineProperty(window, 'innerWidth', saved.iw);
    if (saved.ih) Object.defineProperty(window, 'innerHeight', saved.ih);
    history.replaceState(null, '', saved.href);
    document.documentElement.lang = saved.lang;
  });

  const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  /** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, 280차 꼴) */
  async function settle(): Promise<void> {
    let last = Date.now();
    const end = last + 15_000;
    const mo = new MutationObserver(() => (last = Date.now()));
    mo.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
    try {
      await frame();
      await frame();
      while (Date.now() - last < 40 && Date.now() < end) await new Promise((r) => setTimeout(r, Math.max(1, 40 - (Date.now() - last))));
    } finally {
      mo.disconnect();
    }
    if (Date.now() - last < 40) throw new Error('기다림 끝: DOM이 조용해지지 않음');
  }
  /** 카메라가 그림 세 번 잇달아 그대로일 때까지(움직임 — 마감 5 s, 13번) */
  async function stableCam(): Promise<CameraState> {
    const v = app.viewer!;
    const end = Date.now() + 5_000;
    let last = JSON.stringify(v.getCamera());
    let same = 0;
    while (same < 3 && Date.now() < end) {
      await frame();
      const now = JSON.stringify(v.getCamera());
      same = now === last ? same + 1 : 0;
      last = now;
    }
    if (same < 3) throw new Error('기다림 끝: 카메라가 멈추지 않음');
    return v.getCamera();
  }
  /** 앱 → 번역층 → start(main.ts 차례) → 예제 */
  async function ready(): Promise<void> {
    if (app?.doc) return;
    history.replaceState(null, '', '/');
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    unlocalize = await installLocalization(root);
    await app.start();
    await settle();
    expect(await app.openSample()).toBe(true);
    await settle();
  }
  const tool = (name: string): HTMLButtonElement | null => root.querySelector<HTMLButtonElement>(`.toolbar [data-tool="${name}"]`);
  const items = (): HTMLButtonElement[] => [...document.querySelectorAll<HTMLButtonElement>('.menu[role="menu"] .menu-item')];
  const labelOf = (b: Element): string => b.querySelector('.menu-label')?.textContent ?? '';
  /** 열린 메뉴에서 그 글의 항목을 누른다(없으면 null) */
  function choose(label: string): boolean {
    const b = items().find((x) => labelOf(x) === label);
    b?.click();
    return !!b;
  }
  const near = (a: number, b: number, eps = 1e-9): boolean => Math.abs(a - b) <= eps * Math.max(1, Math.abs(a), Math.abs(b));
  const sameDir = (a: CameraState, b: CameraState): boolean => near(a.yaw, b.yaw) && near(a.pitch, b.pitch) && a.target.every((x, i) => near(x, b.target[i]!));

  it('(가)(라) 휴대폰 도구 막대 「표준 뷰」 → 「확대」·「축소」: 카메라 거리 0.8배·1.25배(보는 방향·대상점 그대로 — 두 손가락 벌리기와 같은 zoomCamera), 이름은 보이는 글 하나뿐', async () => {
    await ready();
    const bad: string[] = [];
    const views = tool('views');
    // 휴대폰에서 보이는 단추(넓은 화면 전용 아님)·이름 = 보이는 글
    if (!views) bad.push('「표준 뷰」 단추 없음');
    else {
      if (views.classList.contains('wide-only')) bad.push('「표준 뷰」가 넓은 화면 전용(휴대폰에서 숨음)');
      if (views.disabled) bad.push('「표준 뷰」가 꺼져 있음');
      if (views.hasAttribute('aria-label') || views.textContent?.trim() !== '표준 뷰') bad.push(`「표준 뷰」 이름 ${views.getAttribute('aria-label') ?? views.textContent}`);
    }
    const d0 = await stableCam();
    const zoom = async (label: string): Promise<CameraState | null> => {
      views?.click();
      await settle();
      if (!menuOpen()) {
        bad.push(`${label}: 표준 뷰 메뉴가 열리지 않음`);
        return null;
      }
      // 메뉴 안 이름: 그 항목이 하나뿐(role menuitem, 이름 = 보이는 글), 화면의 다른 단추에 같은 이름이 없다(313차 — 같은 이름·다른 일 0)
      const hits = items().filter((b) => labelOf(b) === label);
      if (hits.length !== 1) bad.push(`${label}: 메뉴 항목 ${hits.length}개(항목: ${items().map(labelOf).join('·')})`);
      else if (hits[0]!.getAttribute('role') !== 'menuitem' || hits[0]!.textContent?.trim() !== label || hits[0]!.disabled) bad.push(`${label}: 항목 꼴 ${hits[0]!.getAttribute('role')} 「${hits[0]!.textContent}」 disabled ${hits[0]!.disabled}`);
      const others = [...document.querySelectorAll('button, a[href], [role=button]')].filter((b) => !b.closest('.menu') && (b.getAttribute('aria-label') ?? b.textContent?.trim()) === label);
      if (others.length) bad.push(`${label}: 메뉴 밖 같은 이름 ${others.length}`);
      if (!choose(label)) {
        closeMenu();
        return null;
      }
      await settle();
      return stableCam();
    };
    const d1 = await zoom('확대');
    if (d1 && (!near(d1.distance / d0.distance, 0.8) || !sameDir(d0, d1))) bad.push(`확대: 거리 ${d0.distance} → ${d1.distance}(0.8배여야), 방향·대상점 그대로여야`);
    const d2 = await zoom('축소');
    if (d2 && (!near(d2.distance / d0.distance, 1) || !sameDir(d0, d2))) bad.push(`축소: 거리 ${d0.distance} → ${d2.distance}(처음 거리여야 — 1.25배)`);
    expect([bad, uncaught], bad.join('\n')).toEqual([[], []]);
  }, 30_000);

  it('(가) 한 손가락 길로 같은 상태: 「표준 뷰」 → 「앞」 = 코어 setView(front)의 보는 방향, 「전체 보기」 = 코어 fit, 「보기 설정」 → 「그리기 모드…」 → 「분해 보기」·분해 밀대 = 분해 정도', async () => {
    await ready();
    const bad: string[] = [];
    const v = app.viewer!;
    // 보는 방향(한 손가락 끌기 돌리기의 정해진 방향 — 2.5.7 차수 대안)
    tool('views')?.click();
    await settle();
    if (!choose(VIEW_LABELS.front)) bad.push(`표준 뷰 메뉴에 ${VIEW_LABELS.front} 없음`);
    await settle();
    const front = await stableCam();
    await v.setView('top', false);
    await v.setView('front', false);
    const want = v.getCamera();
    if (!near(front.yaw, want.yaw) || !near(front.pitch, want.pitch)) bad.push(`${VIEW_LABELS.front}: yaw·pitch ${front.yaw}·${front.pitch} — 코어 ${want.yaw}·${want.pitch}`);
    // 전체 보기(보기 맞추기 — 확대·이동을 처음 맞춤으로)
    v.zoomBy(0.5);
    tool('fit')?.click();
    await settle();
    const fitted = await stableCam();
    v.zoomBy(0.5);
    await v.fit(false);
    const fitWant = v.getCamera();
    if (!near(fitted.distance, fitWant.distance, 1e-6) || !sameDir(fitted, fitWant)) bad.push(`전체 보기: 거리 ${fitted.distance} — 코어 fit ${fitWant.distance}`);
    // 분해 정도: 휴대폰 「보기 설정」(좁은 화면 전용) → 「그리기 모드…」(같은 자리에 다시 엶) → 「분해 보기」 = 50%, 밀대 한 번 누름(트랙 — input) = 80%
    const more = tool('sliders');
    if (!more?.classList.contains('narrow-only')) bad.push('「보기 설정」이 좁은 화면 전용 단추가 아님');
    more?.click();
    await settle();
    if (!choose('그리기 모드…')) bad.push('보기 설정 메뉴에 「그리기 모드…」 없음');
    await settle();
    if (!choose('분해 보기')) bad.push('그리기 모드 메뉴에 「분해 보기」 없음');
    await settle();
    const half = app.doc?.explode;
    const slider = root.querySelector<HTMLInputElement>('.explode-slider');
    if (!slider) bad.push('분해 밀대 없음');
    else {
      slider.value = '80';
      slider.dispatchEvent(new Event('input', { bubbles: true }));
      await settle();
    }
    const eighty = app.doc?.explode;
    if (half !== 0.5 || eighty !== 0.8) bad.push(`분해 정도: 「분해 보기」 ${half}(0.5여야) · 밀대 80 ${eighty}(0.8이어야)`);
    if (slider && slider.getAttribute('aria-valuetext') !== '80%') bad.push(`분해 밀대 값 글 ${slider.getAttribute('aria-valuetext')}`);
    app.toggleExplode(false);
    await settle();
    expect([bad, uncaught], bad.join('\n')).toEqual([[], []]);
  }, 30_000);

  it('(다) 앱을 열고 문서·메뉴·분해를 쓰는 동안 기기 움직임·터치·제스처 듣개를 걸지 않는다(움직임으로만 되는 일 0 — 끌 길이 필요 없음)', async () => {
    await ready();
    expect([motion, uncaught]).toEqual([[], []]);
  });
});
