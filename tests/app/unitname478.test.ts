// @vitest-environment jsdom
/**
 * 478차(477차 다음 후보 — 숫자 칸 옆 단위 글이 칸 이름·설명에 들지 않음): 칸 옆에 보이는 단위 글(「mm」·「g/cm³」)이 화면 읽기 프로그램이 읽는 칸의 이름·설명·값 글
 * 어디에도 없으면 「옮길 거리, 12」처럼 단위 없이 읽힌다(WCAG 2.2 SC 1.3.1 Info and Relationships · 3.3.2 Labels or Instructions). 이 앱의 숫자 칸 셋 —
 * 단면 위치 칸(설명 aria-describedby = 단위 글 — 174차)·속성 탭 밀도 칸(이름에 「(g/cm³)」)·분해 거리 칸(이름 「옮길 거리(…)」, 설명은 title 안내뿐 — 단위 없음) — 을
 * 실제 앱(jsdom — barlive477 틀)으로 센다. 고치기 전 분해 거리 칸 둘(빈 칸·오류 뒤)이 실패.
 * 고침(explodebar.ts): 단면 칸 241차 꼴 — 칸 aria-labelledby = 「칸 자신(제 aria-label) · 단위 span」으로 이름 뒤에 단위. aria-describedby로 잇지 않은 까닭: HTML-AAM §4.2 —
 * 설명은 aria-describedby가 있으면 title을 쓰지 않아(첫 설명 근원만) 받는 꼴 안내(「수를 쳐 넣고 Enter…」 — 136·206차)가 설명에서 빠진다. 그래서 안내가 설명에 남는지도 센다.
 * 이름·설명 셈(이 시험의 작은 꼴): 이름 = aria-labelledby 글 이어 붙임(칸 자신이면 제 aria-label) → 없으면 aria-label → 감싼 label 글. 설명 = aria-describedby 글 → 없으면
 * 이름으로 쓰지 않은 title.
 * ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 마감 안 DOM 조용함뿐.
 * 18·19번: 파일 끝에 전역·가짜를 되돌리고 앱 시계는 setupFiles(tests/file-end-timers.ts)가 비운다.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { StepApp } from '../../src/app/app';
import type { StepDoc } from '../../src/app/doc';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import type { ParseOptions } from '../../src/app/protocol';
import { fake2d, fakeGL } from './fakeview';

/** 해석 워커 대신(같은 해석 함수 — barlive477 꼴) */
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
/** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, barlive477과 같음) */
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

/** 파일 글을 가두는 방향 표시(FSI…PDI — 59차)는 견줄 때 뺀다(날 글자 대신 수로 — ci-guard 15번) */
const ISOLATES = new RegExp(`[${String.fromCharCode(0x2066)}-${String.fromCharCode(0x2069)}]`, 'g');
const plain = (s: string | null | undefined): string => (s ?? '').replace(ISOLATES, '').replace(/\s+/g, ' ').trim();
const ids = (el: Element, attr: string): string[] => (el.getAttribute(attr) ?? '').split(/\s+/).filter(Boolean);

/** 칸 이름(위 머리 주석의 작은 꼴) */
function nameOf(el: Element): string {
  const by = ids(el, 'aria-labelledby');
  if (by.length) return plain(by.map((id) => (id === el.id ? (el.getAttribute('aria-label') ?? '') : (document.getElementById(id)?.textContent ?? ''))).join(' '));
  const label = el.getAttribute('aria-label');
  if (label) return plain(label);
  return plain(el.closest('label')?.textContent);
}
/** 칸 설명(HTML-AAM §4.2 — aria-describedby가 있으면 그것만, 없으면 이름으로 쓰지 않은 title) */
function descOf(el: Element): string {
  const by = ids(el, 'aria-describedby');
  if (by.length) return plain(by.map((id) => document.getElementById(id)?.textContent ?? '').join(' '));
  const title = plain(el.getAttribute('title'));
  return title && title !== nameOf(el) ? title : '';
}
/** 보이는 단위 글이 읽히는지: 이름·설명·값 글 가운데 하나에 듦 */
const reads = (el: Element, unit: string): boolean => [nameOf(el), descOf(el), el.getAttribute('aria-valuetext') ?? ''].some((s) => s.includes(unit));

type Act = 'secAxis' | 'dist' | 'distBad' | 'density';
/** 대조 둘(이미 읽힘)과 셈 둘(분해 거리 칸 — 고치기 전 단위 없음) */
const CASES: [string, Act][] = [
  ['대조 · 단면 위치 칸(축 단면 X) — 단위 글이 설명(174차), 이름 「X = 단면 위치(숫자)」', 'secAxis'],
  ['분해 거리 칸(끌지 않고 연 빈 칸 「옮길 거리」) — 보이는 단위 글이 읽히고 받는 꼴 안내(title)는 설명으로 남음', 'dist'],
  ['분해 거리 칸에 못 읽는 글 Enter 뒤 — 설명은 오류 글(242차 그대로), 단위 글은 여전히 읽힘', 'distBad'],
  ['대조 · 속성 탭 밀도 칸 — 단위 「g/cm³」가 이름', 'density'],
];

describe('478차 실제 앱: 숫자 칸 옆 단위 글이 칸 이름·설명에 드는지(화면 읽기 프로그램이 단위와 함께 읽음)', () => {
  let root: HTMLElement;
  let app: StepApp;
  let unlocalize: (() => void) | null = null;
  const saved = { worker: g.Worker, getContext: HTMLCanvasElement.prototype.getContext, rect: Element.prototype.getBoundingClientRect, ro: g.ResizeObserver, mm: g.matchMedia };

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저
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
    // 넓은 화면·마우스(폭·손가락 조건 모두 아님)
    g.matchMedia = (q: string) => ({ media: q, matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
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

  const q = <T extends Element = HTMLElement>(sel: string): T => {
    const el = root.querySelector<T>(sel);
    if (!el) throw new Error(`없음: ${sel}`);
    return el;
  };
  const tool = (): { enterDistance(): boolean } => (app as unknown as { tweakTool: { enterDistance(): boolean } }).tweakTool;
  /** 단면을 끄고 분해 막대를 연 채 첫 부품을 고름(barlive477 꼴) */
  async function openExplode(): Promise<void> {
    app.setSectionAxis(null);
    if (!app.explodeOpen) app.toggleExplode(true);
    await settle();
    app.selectKey(null);
    const d: StepDoc = app.doc!;
    app.onPick({ kind: 'mesh', id: d.scene.meshes[0]!.id, index: 0, point: [0, 0, 0] } as unknown as Parameters<StepApp['onPick']>[0]);
    await settle();
    expect(app.explodeOpen, '분해 막대 열림').toBe(true);
  }

  it.each(CASES)('%s', async (_, act) => {
    if (act === 'secAxis') {
      if (app.explodeOpen) app.toggleExplode(false);
      app.setSectionAxis('x');
      await settle();
      const num = q<HTMLInputElement>('#section-pos');
      const unit = plain(q('.section-unit').textContent);
      expect(unit, '보이는 단위 글').not.toBe('');
      expect({ name: nameOf(num), desc: descOf(num), reads: reads(num, unit) }).toEqual({ name: 'X = 단면 위치(숫자)', desc: unit, reads: true });
      return;
    }
    if (act === 'density') {
      if (app.explodeOpen) app.toggleExplode(false);
      app.setSectionAxis(null);
      (app as unknown as { panel: { setTab(t: string): void } }).panel.setTab('props');
      await settle();
      const inp = q<HTMLInputElement>('input.dlg-input[type="number"]');
      const unit = plain(inp.placeholder);
      expect({ unit, seen: plain(inp.closest('label')?.querySelector('.dlg-label')?.textContent).includes(unit), name: nameOf(inp), reads: reads(inp, unit) }).toEqual({
        unit: 'g/cm³',
        seen: true,
        name: '밀도 직접 입력(g/cm³)',
        reads: true,
      });
      return;
    }
    await openExplode();
    expect(tool().enterDistance(), '거리 칸 열기').toBe(true);
    await settle();
    const input = q<HTMLInputElement>('.explode-num');
    const unitEl = q('.explode-unit');
    const unit = plain(unitEl.textContent);
    expect({ unit: unit !== '', shown: !unitEl.hidden && !q('.explode-distance').hidden }, '보이는 단위 글').toEqual({ unit: true, shown: true });
    if (act === 'dist') {
      expect({ name: nameOf(input), desc: descOf(input), reads: reads(input, unit) }).toEqual({
        name: expect.stringMatching(/^옮길 거리/),
        desc: plain(input.title),
        reads: true,
      });
      expect(plain(input.title), '받는 꼴 안내').toMatch(/^옮길 거리 — /);
      return;
    }
    input.value = 'abc';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await settle();
    const msg = plain(q('.explode-error').textContent);
    expect(msg, '오류 글').not.toBe('');
    expect({ invalid: input.getAttribute('aria-invalid'), desc: descOf(input), reads: reads(input, unit) }).toEqual({ invalid: 'true', desc: msg, reads: true });
  });
});
