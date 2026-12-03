// @vitest-environment jsdom
/**
 * 320차(WCAG 2.4.1 블록 건너뛰기 — 재발 막기, NC 309·SKP 323차와 같은 주제): 키보드·스위치 사용자는 Tab마다 한 칸씩 지나간다. 화면 낭독기 없이 오는 사람은
 * 영역(header·main 등)으로 옮겨 다니지 못해, 문서를 열 때마다 제목 막대 여섯 칸(열기·예제 열기·테마·OpenCAD 도구·GitHub·언어)과 도구 막대 한 칸을 지나야
 * 본문(3D 보기·시작 화면)에 닿았다 — 영역이 맞아도 건너뛰기 길(링크·단추·키)이 있어야 지킴(G1·ARIA11 — 리드가 적어 둔 기준).
 * - 고친 것: 앱 뿌리 맨 앞 「본문으로 건너뛰기」 단추(app.ts — 주소 해시는 보기 링크 자리(hashchange)라 쪽 안 닻이 없어 이동하지 않는 href="#" 링크 대신 단추).
 *   누르면 여는 중이면 「취소」, 문서가 있으면 3D 보기, 없으면 시작 화면 「파일 열기」로 초점(주소 그대로). 초점이 없으면 .sr-only와 같은 1화소 자름, 초점이 가면
 *   제목 막대 왼쪽 위(styles.css — z 2: 제목 막대 칸 위, 3D 보기 덮개·띠·알림·메뉴·언어 목록 밑, 대화 상자는 맨 위 층).
 * - 실제 앱(StepApp — jsdom, main.ts 차례: 앱 → 번역층 → start, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로 — 여는 중을 붙들 문을 둠):
 *   Tab 차례(DOM 차례 · tabIndex ≥ 0 · 흐림·숨김·inert 밖 · 그 화면 폭에서 숨는 도구 막대 단추 뺌 — jsdom은 배치를 하지 않는다)의 쪽 첫 칸과 본문 첫 칸까지 Tab 수(넓은·좁은 화면),
 *   건너뛰기 단추를 누르면 초점이 본문 대상으로 가는지(문서 없음·여는 중·문서 있음·다시 여는 중), 주소 그대로, 영역 목록과 이름. 어긴 것 목록 전체를 메시지로 낸다.
 * - 스타일시트 글: 숨김 꼴·초점 때 자리(안전 영역 안)·쌓임 차례 / 사전 넷: 201차에 뺀 옛 번역 그대로 되살림.
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 vi.waitFor(조건·상한)·마감 안 DOM 조용함뿐. 18·19번: 파일 끝에 전역·가짜를 되돌리고
 *   앱 시계는 setupFiles(tests/file-end-timers.ts)가 비운다. 12·17번: styles.css·dialog.ts·사전 넷을 소스 글로 읽는다.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import type { ParseOptions } from '../../src/app/protocol';
import { fake2d, fakeGL } from './fakeview';

const ROOT = join(__dirname, '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
const SKIP = '본문으로 건너뛰기';

// ───────────────────────── 소스 글 ─────────────────────────

/** 스타일시트 규칙(주석 뺌 — 감싼 @media 머리·선택자 낱낱·선언, focusobscured240 꼴) */
function blocksOf(css: string): { media: string | null; sels: string[]; decl: Record<string, string> }[] {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out: { media: string | null; sels: string[]; decl: Record<string, string> }[] = [];
  const stack: { head: string; from: number }[] = [];
  let last = 0;
  for (const m of text.matchAll(/[{}]/g)) {
    const i = m.index ?? 0;
    if (m[0] === '{') stack.push({ head: text.slice(last, i).trim(), from: i + 1 });
    else {
      const b = stack.pop();
      if (b && !b.head.startsWith('@'))
        out.push({
          media: stack.find((s) => s.head.startsWith('@media'))?.head ?? null,
          sels: b.head.split(',').map((s) => s.replace(/\s+/g, ' ').trim()),
          decl: Object.fromEntries(
            text
              .slice(b.from, i)
              .split(';')
              .map((d) => d.trim())
              .filter(Boolean)
              .map((d) => [d.slice(0, d.indexOf(':')).trim(), d.slice(d.indexOf(':') + 1).trim()]),
          ),
        });
    }
    last = i + 1;
  }
  return out;
}

describe('320차 소스 글: 건너뛰기 단추의 꼴·쌓임 차례·다섯 언어', () => {
  it('초점이 없으면 1화소 자름(.sr-only 꼴), 초점이 가면 크기·자름을 풀고 안전 영역 안 왼쪽 위 — z는 제목 막대 칸 위·덮개·띠·알림·메뉴·언어 목록 밑(대화 상자는 맨 위 층)', () => {
    const bad: string[] = [];
    const blocks = blocksOf(read('src/app/styles.css'));
    const rule = (sel: string): Record<string, string> => Object.assign({}, ...blocks.filter((b) => b.media === null && b.sels.includes(sel)).map((b) => b.decl));
    const base = rule('.skip-link');
    // 초점 규칙은 .btn 올림 규칙(.btn:hover:not(:disabled) — 비치는 바탕)과 같은 무게로 그 뒤에 — 올려 둬도 바탕이 불투명
    const focus = rule('.btn.skip-link:focus');
    const want = (r: Record<string, string>, name: string, kv: Record<string, string>): void => {
      for (const [k, v] of Object.entries(kv)) if (r[k] !== v) bad.push(`${name} ${k}: ${r[k]} (기대 ${v})`);
    };
    want(base, '.skip-link', { position: 'absolute', 'z-index': '2', width: '1px', height: '1px', overflow: 'hidden', clip: 'rect(0 0 0 0)', 'white-space': 'nowrap' });
    want(focus, '.btn.skip-link:focus', { width: 'auto', height: 'auto', overflow: 'visible', clip: 'auto', background: 'var(--bg-panel)' });
    const at = (sel: string): number => blocks.findIndex((b) => b.media === null && b.sels.includes(sel));
    if (!(at('.btn.skip-link:focus') > at('.btn:hover:not(:disabled)') && at('.skip-link') > at('.btn'))) bad.push('건너뛰기 규칙이 .btn·.btn 올림 규칙 앞(같은 무게라 덮임)');
    if (!/env\(safe-area-inset-top, 0px\)/.test(focus.top ?? '') || !/env\(safe-area-inset-left, 0px\)/.test(focus.left ?? '')) bad.push(`초점 때 자리가 안전 영역 밖: top ${focus.top} left ${focus.left}`);
    const inMedia = blocks.filter((b) => b.media !== null && b.sels.some((s) => s.includes('skip-link'))).map((b) => `${b.media} ${b.sels.join(', ')}`);
    if (inMedia.length) bad.push(`미디어 조건 안 규칙: ${inMedia.join(' | ')}`);
    // 쌓임: 덮개·띠·알림·메뉴·언어 단추·목록보다 밑, 제목 막대 칸(z 없음 — 단추는 position: relative)보다 위
    const z = Number(base['z-index']);
    const over = ['.start', '.section-handle', '.measure-bar', '.busy', '.drop-hint', '.section-bar', '.top-bars', '.toasts', '.aim-layer', '.menu', '.language-control-floating', '.language-list'];
    for (const s of over) {
      const v = Number(rule(s)['z-index']);
      if (!(z < v)) bad.push(`z ${z}가 ${s} ${v}보다 밑이 아님`);
    }
    if (!(z > 0)) bad.push(`z ${z} — 제목 막대 단추(position: relative)에 덮임`);
    for (const s of ['.titlebar', '.title-actions', '.btn', '.brand']) if (rule(s)['z-index'] !== undefined) bad.push(`${s}에 z ${rule(s)['z-index']}`);
    // 대화 상자는 맨 위 층(showModal), 방문 통계 상자는 사이트 키트 인라인 z 10000
    if (!read('src/app/dialog.ts').includes("if (typeof el.showModal === 'function') el.showModal();")) bad.push('대화 상자가 맨 위 층이 아님');
    if (!/z-index:10000/.test(read('node_modules/opencad-site-kit/analytics/analytics.ts'))) bad.push('방문 통계 상자 z 10000 아님');
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('(마) 사전 넷: 「본문으로 건너뛰기」 — 201차(#234)에 쓰는 곳이 없어 뺀 옛 번역 그대로', () => {
    const got = Object.fromEntries(['en', 'ja', 'zh-CN', 'de'].map((l) => [l, (JSON.parse(read(`site/locales/${l}.json`)) as Record<string, string>)[SKIP]]));
    expect(got).toEqual({ en: 'Skip to content', ja: '本文へスキップ', 'zh-CN': '跳转到正文', de: 'Zum Inhalt springen' });
  });
});

// ───────────────────────── 실제 앱 ─────────────────────────

/** 해석 워커 대신(같은 해석 함수) — hold면 해석을 붙들어 두고(여는 중 덮개가 떠 있음) 시험이 놓는다 */
class FakeWorker {
  static hold = false;
  static held: (() => void)[] = [];
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  terminated = false;
  postMessage(m: { id: number; type: string; name?: string; bytes?: ArrayBuffer; options?: ParseOptions }): void {
    const say = (data: unknown): void => void (!this.terminated && this.onmessage?.({ data }));
    if (m.type === 'parse') {
      const run = (): void =>
        void parseStepFile(m.name!, m.bytes!, () => {}, m.options).then(
          (result) => {
            packSceneNormals(result.scene);
            say({ id: m.id, type: 'done', result });
          },
          (e: unknown) => say({ id: m.id, type: 'error', message: String(e) }),
        );
      if (FakeWorker.hold) FakeWorker.held.push(run);
      else setTimeout(run, 0);
    } else if (m.type === 'surfaces') setTimeout(() => say({ id: m.id, type: 'surfaces', data: null }), 0);
    else if (m.type === 'props') setTimeout(() => say({ id: m.id, type: 'props', results: [], done: 0, total: 0, finished: true, timedOut: 0, ms: 0 }), 0);
  }
  terminate(): void {
    this.terminated = true;
  }
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;
const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
/** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, motion319와 같음) */
async function settle(): Promise<void> {
  await frame();
  await frame();
  let last = Date.now();
  const end = last + 15_000;
  const mo = new MutationObserver(() => (last = Date.now()));
  mo.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  try {
    while (Date.now() - last < 40 && Date.now() < end) await new Promise((r) => setTimeout(r, 10));
  } finally {
    mo.disconnect();
  }
  if (Date.now() - last < 40) throw new Error('기다림 끝: DOM이 조용해지지 않음');
}
const until = (what: string, ok: () => boolean): Promise<void> =>
  vi.waitFor(
    () => {
      if (!ok()) throw new Error(what);
    },
    { timeout: 10_000, interval: 5 },
  );

type Width = 'wide' | 'narrow';
/** Tab 멈춤이 될 수 있는 칸 */
const TABBABLE = 'a[href], button, input, select, textarea, [tabindex]';
/** 그 화면 폭에서 스타일시트가 숨기는 칸(넓은 화면 = 좁은 화면 전용 「보기 설정」, 좁은 화면 = 넓은 화면 전용 단추 — 760px 문턱, 둘 다 마우스라 손가락 전용 안내 숨김) */
const OFF: Record<Width, string> = { wide: '.toolbar .narrow-only, .coarse-only', narrow: '.toolbar .wide-only, .coarse-only' };
/** inert 조상(jsdom이 inert를 속성으로 두지 않으면 값으로) */
function inertUp(el: Element | null): boolean {
  for (; el; el = el.parentElement) if (el.hasAttribute('inert') || (el as HTMLElement).inert === true) return true;
  return false;
}
/** Tab 차례(DOM 차례 — tabindex 양수 0) */
const stops = (width: Width): HTMLElement[] =>
  [...document.body.querySelectorAll<HTMLElement>(TABBABLE)].filter(
    (el) => el.tabIndex >= 0 && !(el as HTMLButtonElement).disabled && !el.closest('[hidden]') && !inertUp(el) && !el.closest(OFF[width]),
  );
const nameOf = (el: Element | null | undefined): string => {
  if (!el) return '없음';
  const t = (el.getAttribute('aria-label') ?? el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 24);
  return `${el.localName}「${t}」`;
};

describe('320차 실제 앱: 쪽 첫 Tab은 건너뛰기 단추이고 누르면 본문 첫 칸으로(문서 없음·여는 중·문서 있음·다시 여는 중)', () => {
  let root: HTMLElement;
  let app: StepApp;
  let unlocalize: (() => void) | null = null;
  const saved = { worker: g.Worker, getContext: HTMLCanvasElement.prototype.getContext, rect: Element.prototype.getBoundingClientRect, ro: g.ResizeObserver, mm: g.matchMedia };
  const q = <T extends Element>(s: string): T | null => root.querySelector<T>(s);
  /** 표(보고·README — 화면·너비·본문 첫 칸까지 Tab 수) */
  const table: string[] = [];

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(motion319와 같은 목록)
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
    FakeWorker.hold = false;
    FakeWorker.held = [];
  });

  /**
   * 한 화면: 넓은·좁은 폭마다 쪽 첫 칸이 건너뛰기 단추이고, 그 뒤 제목 막대 여섯·도구 막대 한 칸 이하를 지나 본문(main) 첫 칸이 target인지,
   * 건너뛰기를 누르면 초점이 target으로 가고 주소는 그대로인지
   */
  function check(state: string, target: HTMLElement | null, bad: string[]): void {
    for (const width of ['wide', 'narrow'] as Width[]) {
      const list = stops(width);
      const first = list[0];
      const body = list.findIndex((el) => !!el.closest('main'));
      const lead = list.slice(0, body);
      const at = target ? list.indexOf(target) : -1;
      table.push(`${state} ${width}: 본문 첫 칸 ${nameOf(list[body])}까지 Tab ${body + 1}${at !== body ? `·${nameOf(target)}까지 Tab ${at + 1}` : ''}(앞: ${lead.map(nameOf).join(' · ')})`);
      if (!first?.classList.contains('skip-link') || first.textContent !== SKIP) bad.push(`${state} ${width}: 쪽 첫 Tab이 건너뛰기가 아님 — ${nameOf(first)}`);
      const header = lead.filter((el) => el.closest('header')).length;
      const tools = lead.filter((el) => el.closest('.toolbar')).length;
      if (header !== 6 || tools > 1 || lead.length !== 1 + header + tools) bad.push(`${state} ${width}: 본문 앞 칸 ${lead.length}(제목 막대 ${header}·도구 막대 ${tools}) — ${lead.map(nameOf).join(' · ')}`);
      // 여는 중은 덮개 밑 칸(시작 화면·3D 보기)이 「취소」보다 앞이라 본문 첫 칸이 아니어도 된다 — 닿기만(건너뛰기가 바로 데려간다)
      if (!target || at < body || (!state.includes('여는 중') && at !== body)) bad.push(`${state} ${width}: 본문 대상 ${nameOf(target)}이 Tab ${at + 1}(본문 첫 칸 ${nameOf(list[body])} Tab ${body + 1})`);
    }
    const skip = q<HTMLButtonElement>('.skip-link');
    if (!skip) return void bad.push(`${state}: 건너뛰기 단추 없음`);
    if (skip.localName !== 'button' || skip.type !== 'button' || skip.parentElement !== root || root.firstElementChild !== skip) bad.push(`${state}: 앱 뿌리 맨 앞 단추가 아님 — ${skip.outerHTML.slice(0, 80)}`);
    const href = location.href;
    skip.focus();
    skip.click();
    if (document.activeElement !== target) bad.push(`${state}: 누른 뒤 초점 ${nameOf(document.activeElement)} — 기대 ${nameOf(target)}`);
    if (location.href !== href) bad.push(`${state}: 주소가 바뀜 ${href} → ${location.href}`);
  }

  it('(가)(다) 문서 없음(시작 화면): 쪽 첫 Tab = 건너뛰기, 누르면 「파일 열기」 — 영역은 banner·main(3D 보기 region)·contentinfo, 건너뛰기는 영역 밖 맨 앞', async () => {
    const bad: string[] = [];
    const open = [...root.querySelectorAll<HTMLButtonElement>('.start-actions button')].find((b) => b.textContent === '파일 열기') ?? null;
    check('문서 없음', open, bad);
    // (나) 영역(HTML-AAM — 명시 role이 암묵 역할을 덮음, section은 이름이 있을 때만)과 이름
    const IMPLICIT: Record<string, string> = { header: 'banner', main: 'main', footer: 'contentinfo', aside: 'complementary', nav: 'navigation' };
    const marks = [...root.querySelectorAll('header, main, footer, aside, nav, section, [role]')]
      .filter((e) => !e.closest('[hidden]'))
      .map((e) => {
        const r = e.getAttribute('role');
        const role = r ? (/^(banner|main|contentinfo|complementary|navigation|region|search|form)$/.test(r) ? r : null) : e.localName === 'section' ? (e.hasAttribute('aria-label') || e.hasAttribute('aria-labelledby') ? 'region' : null) : (IMPLICIT[e.localName] ?? null);
        return role ? `${role}${e.getAttribute('aria-label') ? ` 「${e.getAttribute('aria-label')}」` : ''}` : null;
      })
      .filter(Boolean);
    table.push(`영역(문서 없음): ${marks.join(' · ')}`);
    if (JSON.stringify(marks) !== JSON.stringify(['banner', 'main', 'region 「3D 보기」', 'contentinfo'])) bad.push(`영역: ${marks.join(' · ')}`);
    if (q('.skip-link')?.closest('header, main, footer, aside, nav, section, [role]')) bad.push('건너뛰기가 영역 안');
    expect(bad, `${bad.join('\n')}\n— 표 —\n${table.join('\n')}`).toEqual([]);
  });

  it('(다) 여는 중(문서 없음 → 예제, 다시 여는 중): 건너뛰기를 누르면 「취소」 — 문서 있음: 3D 보기 캔버스(도구 막대 Tab 멈춤 하나 뒤)', async () => {
    const bad: string[] = [];
    const busy = (): HTMLElement => q<HTMLElement>('.busy')!;
    const cancel = (): HTMLButtonElement | null => q<HTMLButtonElement>('.busy-actions button');
    const loadHeld = async (state: string): Promise<void> => {
      FakeWorker.hold = true;
      const opened = app.openSample();
      await until(`${state}: 덮개`, () => !busy().hidden && FakeWorker.held.length > 0);
      check(state, cancel(), bad);
      FakeWorker.hold = false;
      FakeWorker.held.shift()!();
      if ((await opened) !== true) bad.push(`${state}: 예제가 열리지 않음`);
      await settle();
    };
    await loadHeld('여는 중(문서 없음)');
    check('문서 있음', q<HTMLCanvasElement>('.viewer-host canvas'), bad);
    await loadHeld('다시 여는 중(문서 있음)');
    expect(bad, `${bad.join('\n')}\n— 표 —\n${table.join('\n')}`).toEqual([]);
  });
});
