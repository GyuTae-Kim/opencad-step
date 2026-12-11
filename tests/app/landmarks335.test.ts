// @vitest-environment jsdom
/**
 * 335차(WCAG 1.3.1·2.4.1 랜드마크 길 — 1.3.6(AAA)은 판단 거리, NC 324차와 같은 주제 — 재발 막기): 화면 낭독기 사용자는 랜드마크 목록(VoiceOver 로터·NVDA D 키)으로
 * 영역을 건너다닌다 — 앱 화면이 이름 있는 구역으로 갈리는지, 같은 역할 랜드마크가 둘 이상이면 이름으로 구별되는지, 보이는 내용이 모두 어느 랜드마크 안에 드는지.
 * - 실제 앱(StepApp — jsdom, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로 — inputs334 꼴): 시작 화면·최근 문서 있음·모형 연 화면·패널 탭 다섯·
 *   패널 닫힘(고른 부품 카드)·단면·분해·격리 띠·측정 띠·펼친 메뉴·대화 상자 셋(표시 설정·키 도움말·그림 저장)마다 랜드마크(HTML-AAM 암묵 역할 포함 — header·footer는
 *   sectioning 안이 아닐 때만 banner·contentinfo, section·form은 이름이 있을 때만)를 역할·이름·품은 랜드마크로 모아 표(STATES — README 개발 335차 표)와 견주고,
 *   (나) 규칙(모달 밖: main 하나·banner·contentinfo는 최상위 하나씩, 같은 역할 둘 이상은 이름으로 구별 / 모달: 대화 상자 이름 있음·안에 main 0)과
 *   (다) 랜드마크 밖 내용(보이는 글·누를 칸 — 건너뛰기 단추 빼고)을 본다(어긴 것 목록 전체를 메시지로). aria-owns로 품은 칸(도구 막대)은 따로 적는다.
 * - (라) site-kit: 언어 단추는 banner 안(랜드마크 역할 없음), 언어 목록은 body 바로 밑 role=menu(열린 동안만), 방문 통계 상자는 이름 있는 aside(소스 글 — 시험에서는 띄우지 않음).
 * - (마) 다섯 언어: 랜드마크·대화 상자 이름이 사전 넷에 있고 같은 역할끼리 겹치지 않는지 + 실제 앱을 English로 바꾸면 이름이 따라오는지.
 * - 스스로 확인: 작은 문서(banner 둘·이름 없는 nav 둘·같은 이름 region 둘·밖 글·모달 안 main·이름 없는 모달·aria-owns)로 검사기가 어김을 잡는지.
 * 셈 밖: 코어 안(.viewer-host), site-kit 안. 335차 고친 것 0(시험만).
 * ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 마감 안 DOM 조용함·조건뿐. 18·19번: 파일 끝에 전역·가짜를 되돌리고
 * 앱 시계는 setupFiles(tests/file-end-timers.ts)가 비운다.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import type { PanelTab } from '../../src/app/doc';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import type { ParseOptions } from '../../src/app/protocol';
import { fake2d, fakeGL } from './fakeview';

const ROOT = join(__dirname, '../..');
const read = (f: string): string => readFileSync(join(ROOT, f), 'utf8');

// ───────────────────────── 랜드마크 검사기 ─────────────────────────

/** 랜드마크 역할(form·region은 이름이 있을 때만 — roleOf가 거름) */
const LANDMARK = new Set(['banner', 'navigation', 'main', 'complementary', 'contentinfo', 'region', 'form', 'search']);
/** 이 안의 header·footer는 banner·contentinfo가 아니다(HTML-AAM) */
const SCOPING = 'article, aside, main, nav, section, [role=article], [role=complementary], [role=main], [role=navigation], [role=region]';
/** 셈 밖: 건너뛰기 단추(영역 밖 쪽 첫 칸이 관례 — 320차), site-kit(언어 단추·언어 목록·방문 통계 상자), 코어 안 */
const OUT_OF_COUNT = '.skip-link, .language-control, #language-menu, #opencad-analytics-choice, .viewer-host';

const tidy = (s: string | null | undefined): string => (s ?? '').replace(/\s+/g, ' ').trim();
/** 접근 이름(aria-labelledby → 가리킨 칸 글, 없으면 aria-label) */
function nameOf(el: Element): string {
  const by = el.getAttribute('aria-labelledby');
  if (by) return tidy(by.split(/\s+/).map((id) => el.ownerDocument.getElementById(id)?.textContent ?? '').join(' '));
  return tidy(el.getAttribute('aria-label'));
}
/** 역할(명시 role이 암묵 역할을 덮음 — nav[role=toolbar]는 toolbar) */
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
    case 'dialog':
      return 'dialog';
    default:
      return null;
  }
}
const isLandmark = (el: Element): boolean => LANDMARK.has(roleOf(el) ?? '');
const hiddenEl = (el: Element): boolean => !!el.closest('[hidden], [aria-hidden="true"], [inert], template, script, style, noscript, dialog:not([open])');
const tagOf = (el: Element): string => {
  const cls = (el.getAttribute('class') ?? '').split(/\s+/)[0];
  const role = el.getAttribute('role');
  return `${el.localName}${cls ? `.${cls}` : ''}${role ? `[role=${role}]` : ''}`;
};

interface Survey {
  /** 랜드마크 표: 「역할 「이름」 ⊂ 품은 랜드마크」(DOM 차례) */
  marks: string[];
  /** 모달 대화 상자 이름(없으면 null) */
  modal: string | null;
  /** 랜드마크 밖 보이는 글·누를 칸 */
  outside: string[];
  /** DOM으로는 랜드마크 밖이지만 aria-owns로 랜드마크가 품는 칸 */
  owned: string[];
  /** 랜드마크 밖 떠 있는 메뉴(role=menu — 열린 동안만) */
  popups: string[];
  /** (나) 규칙 어김 */
  bad: string[];
}

/** 한 화면의 랜드마크 목록과 규칙 판정(모달이 열렸으면 나머지는 inert — 대화 상자 안만) */
function survey(doc: Document): Survey {
  const own = new Map<Element, Element>();
  for (const o of doc.querySelectorAll('[aria-owns]')) for (const id of (o.getAttribute('aria-owns') ?? '').split(/\s+/)) {
    const k = id ? doc.getElementById(id) : null;
    if (k) own.set(k, o);
  }
  /** 가장 가까운 위 랜드마크(withOwns면 aria-owns로 옮긴 부모를 따름) */
  const above = (el: Element, withOwns = true): Element | null => {
    for (let p = (withOwns && own.get(el)) || el.parentElement; p; p = (withOwns && own.get(p)) || p.parentElement) if (isLandmark(p)) return p;
    return null;
  };
  const label = (el: Element): string => `${roleOf(el)}${nameOf(el) ? ` 「${nameOf(el)}」` : ''}`;
  const dlg = [...doc.querySelectorAll('dialog[open]')].filter((d) => !hiddenEl(d.parentElement ?? d)).at(-1) ?? null;
  const scope: Element = dlg ?? doc.body;
  const els = [...scope.querySelectorAll('*')].filter((el) => !hiddenEl(el) && !el.closest(OUT_OF_COUNT));
  const found = els.filter(isLandmark).map((el) => {
    const p = above(el);
    return { role: roleOf(el)!, name: nameOf(el), in: p && scope.contains(p) ? label(p) : null, text: label(el) };
  });
  const bad: string[] = [];
  const count = (r: string): number => found.filter((m) => m.role === r).length;
  if (dlg) {
    if (!nameOf(dlg)) bad.push('모달 대화 상자에 이름 없음');
    if (count('main')) bad.push(`모달 「${nameOf(dlg)}」 안에 main ${count('main')}`);
  } else {
    if (count('main') !== 1) bad.push(`main ${count('main')}(하나여야)`);
    for (const r of ['banner', 'contentinfo']) {
      if (count(r) !== 1) bad.push(`${r} ${count(r)}(하나여야)`);
      for (const m of found) if (m.role === r && m.in) bad.push(`${r}가 최상위가 아님(⊂ ${m.in})`);
    }
  }
  for (const r of new Set(found.map((m) => m.role))) {
    const same = found.filter((m) => m.role === r);
    if (same.length < 2) continue;
    const blank = same.filter((m) => !m.name).length;
    if (blank) bad.push(`${r} ${same.length}개 가운데 이름 없는 것 ${blank}`);
    const named = same.map((m) => m.name).filter(Boolean);
    if (new Set(named).size !== named.length) bad.push(`${r} 이름이 겹침: ${named.join('·')}`);
  }
  const outside: string[] = [];
  const owned: string[] = [];
  const popups = new Set<string>();
  if (!dlg)
    for (const el of els) {
      if (isLandmark(el)) continue;
      if (!above(el, false) && own.has(el) && above(el)) owned.push(`${tagOf(el)} → ${label(above(el)!)}`);
      if (above(el)) continue;
      const menu = el.closest('[role=menu]');
      if (menu) {
        popups.add(`${tagOf(menu)}${nameOf(menu) ? ` 「${nameOf(menu)}」` : ''}`);
        continue;
      }
      const text = tidy([...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(' '));
      if (text || el.matches('a[href], button, input, select, textarea, [tabindex], canvas, img, svg, [role]')) outside.push(`${tagOf(el)}${text ? ` 「${text.slice(0, 40)}」` : ''}`);
    }
  return { marks: found.map((m) => `${m.text}${m.in ? ` ⊂ ${m.in}` : ''}`), modal: dlg ? nameOf(dlg) : null, outside, owned, popups: [...popups], bad };
}

/** 어긴 것 목록을 한 번에(비어야 통과) */
const none = (bad: string[], table: string): void => expect(bad, `어긴 것 ${bad.length}:\n${bad.join('\n')}\n— 표 —\n${table}`).toEqual([]);

describe('335차 검사기 스스로 확인(작은 문서)', () => {
  const docOf = (html: string): Document => {
    const d = document.implementation.createHTMLDocument('');
    d.body.innerHTML = html;
    return d;
  };
  it('banner 둘·이름 없는 nav 둘·같은 이름 region 둘·밖 글·모달 안 main·이름 없는 모달을 잡고, 지키는 문서·aria-owns로 품은 칸은 통과', () => {
    const wrong = survey(docOf('<header>a</header><header>b</header><nav>x</nav><nav>y</nav><main><section aria-label="X"></section><section aria-label="X"></section></main><p>밖 글</p><footer>f</footer>'));
    expect([wrong.bad, wrong.outside]).toEqual([
      ['banner 2(하나여야)', 'banner 2개 가운데 이름 없는 것 2', 'navigation 2개 가운데 이름 없는 것 2', 'region 이름이 겹침: X·X'],
      ['p 「밖 글」'],
    ]);
    // 모달: 안에 main, 이름 없는 상자 — 밖은 inert라 셈 밖
    expect(survey(docOf('<header>h</header><main>m</main><footer>f</footer><dialog open aria-label="상자"><main>x</main></dialog>')).bad).toEqual(['모달 「상자」 안에 main 1']);
    expect(survey(docOf('<main>m</main><dialog open><p>x</p></dialog>')).bad).toEqual(['모달 대화 상자에 이름 없음']);
    // 지키는 문서: section 안 header는 banner가 아님, 이름 없는 section은 region 아님
    const ok = survey(docOf('<header>h</header><div role="toolbar" id="t"><button>b</button></div><main><section aria-label="보기"><header>안 머리</header>v</section><section>s</section></main><footer>f</footer>'));
    expect([ok.marks, ok.bad, ok.outside, ok.owned]).toEqual([['banner', 'main', 'region 「보기」 ⊂ main', 'contentinfo'], [], ['div[role=toolbar]', 'button 「b」'], []]);
    const owns = docOf('<header aria-owns="t">h</header><div role="toolbar" id="t"><button>b</button></div><main>m</main><footer>f</footer>');
    expect([survey(owns).outside, survey(owns).owned, survey(owns).bad]).toEqual([[], ['div[role=toolbar] → banner'], []]);
  });
});

// ───────────────────────── 실제 앱 ─────────────────────────

/** 해석 워커 대신(같은 해석 함수 — inputs334 꼴) */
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

// ───────────────────────── 랜드마크 표(README 개발 335차) ─────────────────────────

const START = ['banner', 'main', 'region 「3D 보기」 ⊂ main', 'contentinfo'];
// 505차: 패널은 이름 있는 section(region — APG 「complementary landmarks should be top level landmarks」, 전에는 main 안 complementary),
// 나무 탭의 거르기 칸 묶음은 search 랜드마크(HTML `search` — 「search or filtering operation」) — landmark505가 지킴
const DOC = ['banner', 'main', 'region 「3D 보기」 ⊂ main', 'region 「제품·정보 패널」 ⊂ main', 'contentinfo'];
/** 나무 탭이 보이는 화면(새 문서의 처음 탭도 나무) */
const TREE = ['banner', 'main', 'region 「3D 보기」 ⊂ main', 'region 「제품·정보 패널」 ⊂ main', 'search ⊂ region 「제품·정보 패널」', 'contentinfo'];
/** 상태 → 랜드마크 표(모달은 대화 상자 안 랜드마크 — 0이 맞음) */
const STATES: Record<string, string[]> = {
  '시작 화면': START,
  '시작 화면(최근 문서 있음)': ['banner', 'main', 'region 「3D 보기」 ⊂ main', 'region 「최근 문서」 ⊂ region 「3D 보기」', 'contentinfo'],
  '모형 연 화면': TREE,
  '패널 트리': TREE,
  '패널 속성': DOC,
  '패널 PMI': DOC,
  '패널 레이어': DOC,
  '패널 정보': DOC,
  '패널 닫힘(고른 부품 카드)': START,
  '단면': TREE,
  '분해': TREE,
  '격리 띠': TREE,
  '측정 띠': TREE,
  '펼친 메뉴(앱 설정)': TREE,
  '대화 상자 표시 설정': [],
  '대화 상자 키 도움말': [],
  '대화 상자 그림 저장': [],
};
const MODALS = ['표시 설정', '키보드로 3D 보기 다루기', '그림 저장'];
const LANGS = ['en', 'ja', 'zh-CN', 'de'] as const;

describe('335차 실제 앱: 상태마다 랜드마크 목록·규칙·랜드마크 밖 내용·다섯 언어', () => {
  let root: HTMLElement;
  let app: StepApp;
  let unlocalize: (() => void) | null = null;
  const saved = { worker: g.Worker, getContext: HTMLCanvasElement.prototype.getContext, rect: Element.prototype.getBoundingClientRect, ro: g.ResizeObserver, mm: g.matchMedia };
  type Inner = { panel: { setTab(t: PanelTab): void }; recentCard: HTMLElement; themeBtn: HTMLButtonElement };
  const inner = (): Inner => app as unknown as Inner;

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(inputs334와 같은 목록)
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
    unlocalize = await installLocalization(root);
    await app.start();
    await settle();
  });

  afterAll(() => {
    closeMenu();
    closeDialog();
    unlocalize?.();
    root?.remove();
    document.body.replaceChildren();
    history.replaceState(null, '', '/');
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
  });

  it('시작 화면·모형·패널 탭 다섯·패널 닫힘·단면·분해·격리·측정·메뉴·대화 상자 셋: 랜드마크 표대로, 규칙 어김 0, 랜드마크 밖 내용 0(도구 막대는 aria-owns로 banner가 품음), site-kit 자리', async () => {
    const bad: string[] = [];
    const table: Record<string, string[]> = {};
    const modals: string[] = [];
    const owned = new Set<string>();
    const popups = new Set<string>();
    const look = (state: string): void => {
      const s = survey(document);
      table[state] = s.marks;
      if (s.modal !== null) modals.push(s.modal);
      for (const o of s.owned) owned.add(o);
      for (const p of s.popups) popups.add(p);
      bad.push(...s.bad.map((b) => `${state}: ${b}`), ...s.outside.map((o) => `${state}: 랜드마크 밖 ${o}`));
    };
    const shown = (sel: string, state: string): void => {
      const el = root.querySelector<HTMLElement>(sel);
      if (!el || el.closest('[hidden]')) bad.push(`${state}: ${sel}가 보이지 않음 — 그 상태에 닿지 못함`);
    };

    // 시작 화면(문서 없음 — 최근 문서 목록은 jsdom에 저장소가 없어 비어 숨음), 최근 문서가 있으면 보이는 카드(이름 있는 region)
    look('시작 화면');
    inner().recentCard.hidden = false;
    look('시작 화면(최근 문서 있음)');
    inner().recentCard.hidden = true;

    // (라) site-kit: 언어 단추는 banner 안(랜드마크 역할 없음), 언어 목록은 body 바로 밑 role=menu(닫힌 동안 숨음)
    const control = root.querySelector('.language-control');
    const list = document.getElementById('language-menu');
    const kit = [control?.closest('header') ? 'header 안' : '헤더 밖', control && isLandmark(control) ? '랜드마크' : '역할 없음', list?.parentElement === document.body ? 'body 바로 밑' : '다른 자리', list?.getAttribute('role'), list?.hidden];
    expect(kit, 'site-kit 언어 단추·목록 자리').toEqual(['header 안', '역할 없음', 'body 바로 밑', 'menu', true]);

    if (!(await app.openSample())) throw new Error('예제가 열리지 않음');
    await settle();
    look('모형 연 화면');

    for (const [tab, name] of [
      ['tree', '트리'],
      ['props', '속성'],
      ['pmi', 'PMI'],
      ['layers', '레이어'],
      ['info', '정보'],
    ] as [PanelTab, string][]) {
      inner().panel.setTab(tab);
      await settle();
      look(`패널 ${name}`);
    }
    inner().panel.setTab('tree');
    await settle();

    // 고른 부품 카드(패널을 닫고 고른 채) — 트리 마지막 줄
    const key = [...root.querySelectorAll<HTMLElement>('[role=treeitem][data-key]')].at(-1)?.dataset.key;
    if (!key) throw new Error('모델 트리 줄 없음');
    app.selectKey(key);
    app.togglePanel(false, false);
    await settle();
    shown('.measure-bar', '패널 닫힘');
    look('패널 닫힘(고른 부품 카드)');
    app.togglePanel(true, false);
    await settle();

    app.setSectionAxis('z');
    await settle();
    shown('.section-bar', '단면');
    look('단면');
    app.setSectionAxis(null);
    await settle();

    app.toggleExplode(true);
    await settle();
    shown('.explode-bar', '분해');
    look('분해');
    app.toggleExplode(false);
    await settle();

    app.selectKey(key);
    app.isolateSelection('hide');
    await settle();
    shown('.iso-bar', '격리 띠');
    look('격리 띠');
    app.unisolate();
    await settle();

    app.toggleMeasure(true);
    await settle();
    shown('.measure-bar', '측정 띠');
    look('측정 띠');
    app.toggleMeasure(false);
    await settle();

    // 펼친 메뉴(앱 설정 — body 바로 밑 떠 있는 목록, 열린 동안만)
    inner().themeBtn.click();
    await settle();
    look('펼친 메뉴(앱 설정)');
    closeMenu();
    await settle();

    // 대화 상자(모달 — 나머지는 inert라 main 0이 맞음)
    for (const [state, open] of [
      ['대화 상자 표시 설정', () => app.showDisplaySettings()],
      ['대화 상자 키 도움말', () => app.showKeyHelp()],
      ['대화 상자 그림 저장', () => app.showImageDialog()],
    ] as [string, () => void][]) {
      open();
      await settle();
      if (!document.querySelector('dialog[open]')) bad.push(`${state}: 대화 상자가 열리지 않음`);
      look(state);
      closeDialog();
      await settle();
    }

    expect({ table, modals, owned: [...owned], popups: [...popups] }, `어긴 것: ${bad.join(' / ')}`).toEqual({
      table: STATES,
      modals: MODALS,
      owned: ['nav.toolbar[role=toolbar] → banner'],
      popups: ['div.menu[role=menu] 「앱 설정」'],
    });
    none(bad, Object.entries(table).map(([k, v]) => `${k}: ${v.join(' · ')}`).join('\n'));

    // (마) 다섯 언어: 이름이 사전 넷에 있고 같은 역할끼리 겹치지 않음, 실제 앱을 English로 바꾸면 이름이 따라옴
    const names = { region: ['3D 보기', '최근 문서', '제품·정보 패널'], dialog: MODALS };
    const dict = Object.fromEntries(LANGS.map((l) => [l, JSON.parse(read(`site/locales/${l}.json`)) as Record<string, string>]));
    const lang: string[] = [];
    for (const l of LANGS)
      for (const [role, keys] of Object.entries(names)) {
        const got = keys.map((n) => dict[l]![n]);
        if (got.some((v) => !v)) lang.push(`${l} ${role}: 사전에 없는 이름 ${keys.filter((_, i) => !got[i]).join('·')}`);
        if (new Set(got).size !== got.length) lang.push(`${l} ${role}: 이름이 겹침 ${got.join('·')}`);
      }
    expect(lang).toEqual([]);
    const en = dict.en!;
    const want = ['banner', 'main', `region 「${en['3D 보기']}」 ⊂ main`, `region 「${en['제품·정보 패널']}」 ⊂ main`, `search ⊂ region 「${en['제품·정보 패널']}」`, 'contentinfo'];
    (document.querySelector('.language-list [data-language="en"]') as HTMLButtonElement).click();
    await vi.waitFor(() => expect([document.documentElement.lang, survey(document).marks]).toEqual(['en', want]), { timeout: 10_000, interval: 20 });
    await settle();
    const s = survey(document);
    expect([s.marks, s.bad, s.outside]).toEqual([want, [], []]);
  }, 30_000);

  it('(라)(마) 소스 글: 방문 통계 상자는 이름 있는 aside(앱 패널 complementary와 이름으로 갈림), 번역층은 aria-label·글을 옮긴다, 대화 상자는 showModal(나머지 inert)', () => {
    const analytics = readFileSync(join(ROOT, 'node_modules/opencad-site-kit/analytics/analytics.ts'), 'utf8');
    expect(analytics).toMatch(/const box = document\.createElement\('aside'\);[\s\S]{0,120}box\.setAttribute\('aria-label', copy\.label\);/);
    const i18n = read('src/app/i18n.ts');
    expect(i18n).toContain("for (const name of ['title','aria-label','aria-description','placeholder','alt'])");
    expect(i18n).toMatch(/attributeFilter:\[[^\]]*'aria-label'/);
    expect(read('src/app/dialog.ts')).toContain("if (typeof el.showModal === 'function') el.showModal();");
  });
});
