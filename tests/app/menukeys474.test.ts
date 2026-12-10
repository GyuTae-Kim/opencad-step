// @vitest-environment jsdom
/**
 * 474차(221차에 보고 둔 것 — 다른 언어 화면의 메뉴 키 글 꼴): 작업 메뉴 끝의 분해 손질 항목(되돌리기·다시 하기)은 키 글(kbd — translate="no")을 보이고,
 * 분해 막대의 같은 일 버튼은 말풍선 끝 괄호로 같은 키를 말한다. 말풍선은 사전 열쇠라 번역층이 그 언어 꼴(en·ja·zh 「Ctrl/⌘+」, de 「Strg/⌘+」·「Umschalt」,
 * 갈래 「or」·「・」·「或」·「oder」)로 옮기는데, 메뉴 키 글은 한글이 없어 사전 밖이라 다른 언어 화면에서도 한국어 원문 꼴 「Ctrl·⌘+Z」로 남아
 * 같은 화면 안 같은 키가 두 꼴로 보였다(독일어는 「Ctrl」과 「Strg」). 실제 앱(jsdom)으로 화면 언어마다 작업 메뉴를 열어 키 글이 그 언어 말풍선의 끝 괄호와
 * 같은지 본다 — 한국어 화면은 전과 같은 원문 꼴(대조).
 * 고침: 메뉴 키 글 = 분해 막대 말풍선 원문(explodetool.ts UNDO_TIP·REDO_TIP — explodebar.ts title과 한 원문)을 앱 번역(translateUi와 같은 길)으로 옮긴 글의 끝 괄호.
 * ci-guard 5번: 앱이 기다리지 않고 받는 조각·사전은 beforeAll에서 먼저. 13번: 기다림은 vi.waitFor(조건·상한)·마감 안 DOM 조용함뿐.
 * 18·19번: 파일 끝에 전역·가짜를 되돌리고 앱 시계는 setupFiles(tests/file-end-timers.ts)가 비운다.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import type { StepDoc } from '../../src/app/doc';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import type { ParseOptions } from '../../src/app/protocol';
import { fake2d, fakeGL } from './fakeview';

/** 해석 워커 대신(같은 해석 함수 — consistent321 꼴) */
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
const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
/** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, consistent321과 같음) */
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

/** 같은 일의 두 칸: 작업 메뉴 항목(aria-keyshortcuts 값으로 찾음)과 분해 막대 버튼(클래스) */
const PAIRS = [
  { what: '손질 되돌리기', keys: 'Control+Z Meta+Z', btn: '.explode-undo' },
  { what: '손질 다시 하기', keys: 'Control+Shift+Z Meta+Shift+Z Control+Y', btn: '.explode-redo' },
] as const;

/** 화면 언어 · 한국어 화면이면 키 글이 원문 꼴(대조 — 전과 같음) */
const LANGS: [string, string[] | null][] = [
  ['ko', ['Ctrl·⌘+Z', 'Ctrl·⌘+Shift+Z·Ctrl+Y']],
  ['en', null],
  ['ja', null],
  ['zh-CN', null],
  ['de', null],
];

describe('474차 실제 앱: 작업 메뉴의 분해 손질 키 글은 그 화면 언어의 같은 키 말풍선 꼴', () => {
  let root: HTMLElement;
  let app: StepApp;
  let unlocalize: (() => void) | null = null;
  const saved = { worker: g.Worker, getContext: HTMLCanvasElement.prototype.getContext, rect: Element.prototype.getBoundingClientRect, ro: g.ResizeObserver, mm: g.matchMedia };

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각·언어를 바꿀 때 받는 사전(JSON — 곁효과 없음)을 먼저
    await import('opencad-viewer3d/mergegl');
    await import('opencad-viewer3d/pickpreview');
    await import('../../src/app/viewerkit');
    await import('../../src/app/tangent');
    await import('../../src/app/export');
    await import('../../src/app/selink');
    await import('../../src/app/explodebar');
    await import('../../src/app/sample');
    await import('../../src/facesurf');
    await Promise.all([import('../../site/locales/en.json'), import('../../site/locales/ja.json'), import('../../site/locales/zh-CN.json'), import('../../site/locales/de.json')]);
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
    if (!(await app.openSample())) throw new Error('예제가 열리지 않음');
    await settle();
    // 분해를 켜고 손질 한 단계(keyrepeat291 꼴 — 계획의 단위 낱말 하나를 옮김): 작업 메뉴 끝에 손질 되돌리기·다시 하기가 붙는다
    app.toggleExplode(true);
    await until('분해 조각을 아직 받지 않음', () => !!app.tweakTool && app.explodeOpen);
    app.setExplode(1);
    await settle();
    const tool = app.tweakTool!;
    const d: StepDoc = app.doc!;
    const axis = app.explodeAxis;
    const plan = (tool as unknown as { host: { plan(x: StepDoc): { units: Map<string, { level: number }> } } }).host.plan(d);
    const tok = [...plan.units].find(([, u]) => u.level)?.[0];
    if (!tok) throw new Error('분해 계획에 옮길 단위가 없음');
    const tw = tool.of(d);
    tw.begin(axis);
    tw.put(tok, [1, 0, 0]);
    tw.commit();
    await settle();
  }, 30_000);

  afterAll(() => {
    closeMenu();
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

  it.each(LANGS)('%s: 메뉴 키 글 = 분해 막대 말풍선 끝 괄호(같은 키·같은 꼴)', async (lang, ko) => {
    closeMenu();
    if (document.documentElement.lang !== lang) {
      (document.querySelector(`.language-list [data-language="${lang}"]`) as HTMLButtonElement).click();
      await until(`화면 언어 ${lang}`, () => document.documentElement.lang === lang);
    }
    await settle();
    app.openContextMenu(10, 10);
    await settle();
    const rows = PAIRS.map((p) => {
      const item = document.querySelector<HTMLElement>(`.menu [aria-keyshortcuts="${p.keys}"]`);
      const tip = document.querySelector<HTMLElement>(p.btn)?.getAttribute('title') ?? '';
      return { what: p.what, label: item?.querySelector('.menu-label')?.textContent ?? null, kbd: item?.querySelector('kbd')?.textContent ?? null, tip: /\(([^()]*)\)$/.exec(tip)?.[1] ?? null };
    });
    closeMenu();
    // 그 언어로 옮겨진 화면인지(항목 이름·말풍선이 한국어 원문이 아님 — 한국어 화면은 원문)
    for (const r of rows) {
      expect(r.label, `${lang} ${r.what} 항목`).not.toBeNull();
      expect(r.tip, `${lang} ${r.what} 말풍선 끝 괄호`).not.toBeNull();
      expect(/[가-힣]/.test(r.label!), `${lang} ${r.what} 항목 이름 「${r.label}」`).toBe(lang === 'ko');
    }
    if (ko) expect(rows.map((r) => [r.kbd, r.tip])).toEqual(ko.map((k) => [k, k]));
    expect(
      rows.filter((r) => r.kbd !== r.tip).map((r) => `${r.what}: 메뉴 「${r.kbd}」 — 말풍선 「${r.tip}」`),
      lang,
    ).toEqual([]);
  });
});
