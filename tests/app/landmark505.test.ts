// @vitest-environment jsdom
/**
 * 505차(497차 「남음」 스물한째~스물셋째 — README 남은 일 335·336·337차 줄의 판단 거리를 근거로 풂):
 * - 21-a 패널 complementary가 main 안: APG Landmark Regions 「complementary landmarks should be top level landmarks (e.g. not contained
 *   within any other landmarks)」 → 패널은 이름 있는 section(region 「제품·정보 패널」 — SKP 498과 같은 꼴, 새 원문 0).
 *   banner·main·complementary·contentinfo는 다른 랜드마크 안에 들지 않는다.
 * - 21-b 상태 줄 contentinfo: APG 「common information at the bottom of each page」 — 맨 아래 공통 줄(SKP 498 「풀림 — 같음」) — 가드.
 * - 21-c search 랜드마크: HTML `search` 요소(MDN) 「form controls or other content related to performing a search or filtering operation」
 *   → 모델 트리 거르기 칸 묶음을 search 랜드마크로(label은 그대로 — label은 역할을 못 받아 감쌈). 나무 줄(결과)·도구 단추는 밖.
 * - 22 단면을 끈 뒤 숨은 숫자 칸에 남는 aria-labelledby: accname 2B 덧말(숨은 대상도 이름에 씀)·칸도 숨은 막대 안 → 어김 아님 — 가드.
 * - 23(겹친 열기·보기 링크 복사)은 race338 ①·cancel271 고침 A가 지킴(이 파일 밖).
 * 실제 앱(landmarks335 틀 — jsdom, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로). ci-guard 5번: 앱이 기다리지 않고 받는 조각은
 * beforeAll에서 먼저. 13번: 기다림은 마감 안 DOM 조용함뿐(고정 대기 0). 18·19번: 파일 끝에 전역·가짜를 되돌리고 앱 시계는 setupFiles가 비운다.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import type { PanelTab } from '../../src/app/doc';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import type { ParseOptions } from '../../src/app/protocol';
import { fake2d, fakeGL } from './fakeview';

// ───────────────────────── 랜드마크 셈(landmarks335 꼴 — HTML-AAM 암묵 역할) ─────────────────────────

const LANDMARK = new Set(['banner', 'navigation', 'main', 'complementary', 'contentinfo', 'region', 'form', 'search']);
/** APG: 이 넷은 최상위(다른 랜드마크 안에 들지 않음) */
const TOP = ['banner', 'main', 'complementary', 'contentinfo'];
const SCOPING = 'article, aside, main, nav, section, [role=article], [role=complementary], [role=main], [role=navigation], [role=region]';
const OUT_OF_COUNT = '.skip-link, .language-control, #language-menu, #opencad-analytics-choice, .viewer-host';
const tidy = (s: string | null | undefined): string => (s ?? '').replace(/\s+/g, ' ').trim();
function nameOf(el: Element): string {
  const by = el.getAttribute('aria-labelledby');
  if (by) return tidy(by.split(/\s+/).map((id) => el.ownerDocument.getElementById(id)?.textContent ?? '').join(' '));
  return tidy(el.getAttribute('aria-label'));
}
function roleOf(el: Element): string | null {
  const explicit = el.getAttribute('role')?.trim().split(/\s+/)[0];
  if (explicit) return explicit;
  switch (el.localName) {
    case 'header':
      return el.parentElement?.closest(SCOPING) ? null : 'banner';
    case 'footer':
      return el.parentElement?.closest(SCOPING) ? null : 'contentinfo';
    case 'main':
      return 'main';
    case 'nav':
      return 'navigation';
    case 'aside':
      return el.parentElement?.closest('article, aside, nav, section') && !nameOf(el) ? null : 'complementary';
    case 'section':
      return nameOf(el) ? 'region' : null;
    case 'form':
      return nameOf(el) ? 'form' : null;
    case 'search':
      return 'search';
    default:
      return null;
  }
}
const isLandmark = (el: Element): boolean => LANDMARK.has(roleOf(el) ?? '');
const hiddenEl = (el: Element): boolean => !!el.closest('[hidden], [aria-hidden="true"], [inert], template, script, style, noscript, dialog:not([open])');
const label = (el: Element): string => `${roleOf(el)}${nameOf(el) ? ` 「${nameOf(el)}」` : ''}`;
const above = (el: Element): Element | null => {
  for (let p = el.parentElement; p; p = p.parentElement) if (isLandmark(p)) return p;
  return null;
};
/** 보이는 랜드마크(DOM 차례) */
const marks = (): Element[] => [...document.body.querySelectorAll('*')].filter((el) => isLandmark(el) && !hiddenEl(el) && !el.closest(OUT_OF_COUNT));
const markText = (el: Element): string => `${label(el)}${above(el) ? ` ⊂ ${label(above(el)!)}` : ''}`;

// ───────────────────────── 실제 앱 ─────────────────────────

/** 해석 워커 대신(같은 해석 함수 — landmarks335 꼴) */
class FakeWorker {
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  terminated = false;
  postMessage(m: { id: number; type: string; name?: string; bytes?: ArrayBuffer; options?: ParseOptions }): void {
    const say = (data: unknown): void => void (!this.terminated && this.onmessage?.({ data }));
    if (m.type === 'parse')
      setTimeout(
        () =>
          void parseStepFile(m.name!, m.bytes!, () => {}, m.options).then(
            (result) => {
              packSceneNormals(result.scene);
              say({ id: m.id, type: 'done', result });
            },
            (e: unknown) => say({ id: m.id, type: 'error', message: String(e) }),
          ),
        0,
      );
    else if (m.type === 'surfaces') setTimeout(() => say({ id: m.id, type: 'surfaces', data: null }), 0);
    else if (m.type === 'props') setTimeout(() => say({ id: m.id, type: 'props', results: [], done: 0, total: 0, finished: true, timedOut: 0, ms: 0 }), 0);
  }
  terminate(): void {
    this.terminated = true;
  }
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
/** 그림 두 번 뒤 DOM이 30 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번) */
async function settle(): Promise<void> {
  await frame();
  await frame();
  let last = Date.now();
  const end = last + 15_000;
  const mo = new MutationObserver(() => (last = Date.now()));
  mo.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  try {
    while (Date.now() - last < 30 && Date.now() < end) await sleep(5);
  } finally {
    mo.disconnect();
  }
  if (Date.now() - last < 30) throw new Error('기다림 끝: DOM이 조용해지지 않음');
}

/** 거르기 칸이 든 search 랜드마크 셈(21-c) */
function searchFacts(root: HTMLElement): Record<string, unknown> {
  const all = marks().filter((el) => roleOf(el) === 'search');
  const box = root.querySelector('.tree-filter')?.closest('[role=search], search') ?? null;
  return {
    count: all.length,
    filterIn: !!box,
    labelIn: !!box?.querySelector(':scope > label.tree-search > input.tree-filter'),
    treeIn: !!box?.querySelector('[role=tree]'),
    toolsIn: !!box?.querySelector('.tree-tools'),
  };
}

/** 단면 숫자 칸의 이름 참조(22) */
function numFacts(root: HTMLElement): Record<string, unknown> {
  const num = root.querySelector<HTMLInputElement>('.section-num')!;
  const bar = num.closest('.section-bar')!;
  const refs = ['aria-labelledby', 'aria-describedby'].flatMap((a) => (num.getAttribute(a) ?? '').split(/\s+/).filter(Boolean));
  return {
    hidden: !!num.closest('[hidden]'),
    labelledby: num.getAttribute('aria-labelledby'),
    missing: refs.filter((id) => !document.getElementById(id)),
    outsideBar: refs.filter((id) => !bar.contains(document.getElementById(id))),
  };
}

const facts: Record<string, unknown> = {};

/** 505차 표 — 칸 이름 → 기대(고치기 전 코드는 21-a 셋·21-c 하나가 다름) */
const CASES: [string, string, unknown][] = [
  ['21-a', 'nested', []],
  ['21-a', 'panel', 'region 「제품·정보 패널」'],
  ['21-a', 'marks', ['banner', 'main', 'region 「3D 보기」 ⊂ main', 'region 「제품·정보 패널」 ⊂ main', 'search ⊂ region 「제품·정보 패널」', 'contentinfo']],
  ['21-b', 'footer', ['contentinfo', null, 1]],
  ['21-c', 'search', { count: 1, filterIn: true, labelIn: true, treeIn: false, toolsIn: false }],
  ['21-c', 'searchProps', 0],
  ['22', 'secOn', { hidden: false, labelledby: 'section-lbl section-pos', missing: [], outsideBar: [] }],
  ['22', 'secOff', { hidden: true, labelledby: 'section-lbl section-pos', missing: [], outsideBar: [] }],
  ['22', 'secAgain', true],
];

describe('505차 실제 앱: 랜드마크 최상위·search 랜드마크·숨은 칸 이름 참조', () => {
  let root: HTMLElement;
  let app: StepApp;
  const saved = { worker: g.Worker, getContext: HTMLCanvasElement.prototype.getContext, rect: Element.prototype.getBoundingClientRect, ro: g.ResizeObserver, mm: g.matchMedia };
  type Inner = { panel: { setTab(t: PanelTab): void; el: HTMLElement } };
  const inner = (): Inner => app as unknown as Inner;

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(landmarks335와 같은 목록)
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
    g.matchMedia = (media: string) => ({ media, matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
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
    await settle();
    if (!(await app.openSample())) throw new Error('예제가 열리지 않음');
    await settle();
    inner().panel.setTab('tree');
    await settle();

    // 21-a·21-b: 최상위여야 할 넷이 다른 랜드마크 안에 드는지·패널 역할·랜드마크 표·상태 줄
    const shown = marks();
    facts.nested = shown.filter((el) => TOP.includes(roleOf(el)!) && above(el)).map(markText);
    facts.panel = label(inner().panel.el);
    facts.marks = shown.map(markText);
    const foot = shown.filter((el) => roleOf(el) === 'contentinfo');
    facts.footer = [roleOf(root.querySelector('footer.statusbar')!), above(root.querySelector('footer.statusbar')!), foot.length];
    // 21-c: 나무 탭의 거르기 칸 묶음, 속성 탭(거르기 칸 없음)은 search 0
    facts.search = searchFacts(root);
    inner().panel.setTab('props');
    await settle();
    facts.searchProps = marks().filter((el) => roleOf(el) === 'search').length;
    inner().panel.setTab('tree');
    await settle();

    // 22: 축 단면 켬 → 끔(막대째 숨음) → 다시 켬(이름이 처음과 같음)
    app.setSectionAxis('z');
    await settle();
    facts.secOn = numFacts(root);
    const num = root.querySelector<HTMLInputElement>('.section-num')!;
    const nameOn = nameOf(num);
    app.setSectionAxis(null);
    await settle();
    facts.secOff = numFacts(root);
    app.setSectionAxis('z');
    await settle();
    facts.secAgain = !!nameOn && nameOf(num) === nameOn && !num.closest('[hidden]');
    app.setSectionAxis(null);
    await settle();
  }, 30_000);

  afterAll(() => {
    closeMenu();
    closeDialog();
    root?.remove();
    document.body.replaceChildren();
    history.replaceState(null, '', '/');
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
  });

  it.each(CASES)('%s %s', (_id, key, want) => {
    expect(facts[key], `${key}: ${JSON.stringify(facts[key])}`).toEqual(want);
  });
});
