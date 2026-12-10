// @vitest-environment jsdom
/**
 * 476차(475차 꼴 넓히기 — 사용자가 한 일의 결과로 화면에 보이는 상태 글이 바뀌는데 알림 영역에는 안 들어가는 자리): app.ts에서 보이는 글을 바꾸는 자리
 * (textContent·replaceChildren)와 알리는 자리(say·aria-live·role=status·toast)를 견주니 코드 읽기로는 빠진 자리가 없었다. 그 가운데 사용자 동작의 결과이고
 * 화면 폭·패널에 따라 갈릴 수 있는 둘 — 격리 띠(이것만 보기·나머지 흐리게 — 두 칸 role=status, 289차 hearLate)와 toast(홈 뷰 정하기·고르기 단위 바꾸기) — 를
 * 실제 앱(jsdom)으로 세어 굳힌다(WCAG 2.2 SC 4.1.3 Status Messages — 보이는 상태 글은 초점 없이도 보조 기술이 알 수 있어야 함).
 * 셈(selectlive475 꼴): 동작 뒤 글이 새로 들어간 알림 영역 가운데 보이는 것(숨은 조상·aria-hidden·inert 없음)에 바란 글마다 정확히 하나(안에 든 알림 영역은 바깥 하나로 셈).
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

/** 해석 워커 대신(같은 해석 함수 — selectlive475 꼴) */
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
/** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, selectlive475와 같음) */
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
const plain = (s: string | null | undefined): string => (s ?? '').replace(ISOLATES, '').trim();

/** 알림 영역(aria-live가 off가 아닌 것·role status/alert/log) */
const LIVE = '[aria-live], [role="status"], [role="alert"], [role="log"]';
const live = (el: Element): boolean => (el.getAttribute('aria-live') ?? 'polite') !== 'off';

/** 보이는지: 숨은 조상(hidden)·aria-hidden·inert가 없고, 3D 보기 위 띠는 넓은 화면·마우스에서 측정·여러 개 고르기일 때만(selectlive475와 같은 styles.css 규칙) */
function shown(el: Element, narrow: boolean): boolean {
  for (let e: Element | null = el; e; e = e.parentElement) {
    if ((e as HTMLElement).hidden || e.getAttribute('aria-hidden') === 'true' || (e as HTMLElement).inert) return false;
    if (e.classList.contains('measure-bar') && !narrow && !e.classList.contains('measuring') && !e.classList.contains('multi')) return false;
  }
  return true;
}

type Act = 'hide' | 'dim' | 'home' | 'body';
/** 넓은 화면·패널 닫힘 넷이 이번 셈, 패널 열림·좁은 화면은 대조 */
const CASES: [string, { narrow: boolean; open: boolean; act: Act }][] = [
  ['넓은 화면 · 패널 닫힘 · 이것만 보기(I) — 격리 띠', { narrow: false, open: false, act: 'hide' }],
  ['넓은 화면 · 패널 닫힘 · 나머지 흐리게 — 격리 띠', { narrow: false, open: false, act: 'dim' }],
  ['넓은 화면 · 패널 닫힘 · 지금 보기를 홈 뷰로 — toast', { narrow: false, open: false, act: 'home' }],
  ['넓은 화면 · 패널 닫힘 · 바디 단위로 고르기 — toast', { narrow: false, open: false, act: 'body' }],
  ['넓은 화면 · 패널 열림 · 이것만 보기(대조)', { narrow: false, open: true, act: 'hide' }],
  ['좁은 화면 · 패널 닫힘 · 이것만 보기(대조)', { narrow: true, open: false, act: 'hide' }],
];

describe('476차 실제 앱: 격리 띠·toast로 보이는 상태 글은 화면 폭·패널과 상관없이 보이는 알림 영역 하나가 알린다', () => {
  let root: HTMLElement;
  let app: StepApp;
  let unlocalize: (() => void) | null = null;
  let narrowOn = false;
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
    // 폭 조건(max-width)만 바꿀 수 있게 — 손가락(pointer: coarse)은 늘 아님(마우스)
    g.matchMedia = (q: string) => ({
      media: q,
      get matches(): boolean {
        return narrowOn && q.includes('max-width');
      },
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
    });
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
    narrowOn = false;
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

  it.each(CASES)('%s', async (_, c) => {
    // 앞 셈을 풀고(격리·고르기 단위·고른 것) 폭·패널을 맞춘 뒤 3D에서 부품 하나를 고름
    app.unisolate();
    app.setPickUnit('part');
    app.selectKey(null);
    app.toggleFaceMode(false);
    await settle();
    narrowOn = c.narrow;
    app.togglePanel(c.open, false);
    await settle();
    const d: StepDoc = app.doc!;
    app.onPick({ kind: 'mesh', id: d.scene.meshes[0]!.id, index: 0, point: [0, 0, 0] } as unknown as Parameters<StepApp['onPick']>[0]);
    await settle();
    const name = plain((app as unknown as { selectionName(x: StepDoc): string }).selectionName(d));
    expect(name, '고른 것 이름').not.toBe('');
    const regions = [...root.querySelectorAll(LIVE)];
    const before = new Map(regions.map((el) => [el, { text: el.textContent, nodes: new Set(el.childNodes) }]));
    // 사용자 동작(키 I·작업 메뉴 「나머지 흐리게」·홈 뷰 단추·고르기 메뉴 「바디」가 부르는 앱 메서드)
    if (c.act === 'hide' || c.act === 'dim') expect(app.isolateSelection(c.act), '격리').toBe(true);
    else if (c.act === 'home') app.setHome();
    else app.setPickUnit('body');
    await settle();
    if (c.act === 'hide' || c.act === 'dim') expect(app.isolated, '격리 중').toBe(true);
    const wants = c.act === 'hide' ? ['이것만 보기', name] : c.act === 'dim' ? ['나머지 흐리게', name] : c.act === 'home' ? ['지금 보기를 홈 뷰로 정했습니다.'] : ['바디 단위로 고릅니다'];
    const fresh = [...root.querySelectorAll(LIVE)].filter((el) => {
      const b = before.get(el);
      return (!b || b.text !== el.textContent || [...el.childNodes].some((n) => !b.nodes.has(n))) && live(el) && shown(el, c.narrow);
    });
    // 안에 든 알림 영역은 바깥 하나로 셈(바뀐 바깥 영역이 함께 읽음)
    const outer = fresh.filter((el) => !fresh.some((o) => o !== el && o.contains(el)));
    const heard = Object.fromEntries(wants.map((w) => [w, outer.filter((el) => plain(el.textContent).includes(w)).map((el) => `${el.className || el.tagName}: ${plain(el.textContent)}`)]));
    expect({ panelOpen: app.panelOpen, heard }, `알림 영역 — 바란 글 ${wants.join(' / ')}`).toEqual({
      panelOpen: c.open,
      heard: Object.fromEntries(wants.map((w) => [w, [expect.stringContaining(w)]])),
    });
  });
});
