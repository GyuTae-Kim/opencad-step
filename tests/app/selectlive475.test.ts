// @vitest-environment jsdom
/**
 * 475차(473차 후보 표 3번 — README 「남은 일」 147차 줄 「넓은 화면·마우스에서 패널을 닫은 채 면을 고르거나 부품을 고르면 결과는 상태 막대에만 보이고 읽히지 않습니다」):
 * 고른 결과를 알리는 자리는 둘이다 — 3D 보기 위 띠의 글 칸(aria-live)과 패널 아래 띠(aria-live — 앱 footLive가 켜고 끔). 넓은 화면·마우스는 측정·여러 개 고르기만
 * 띠를 보이고(styles.css — `.measure-bar.measuring`·`.multi`만 display) 패널을 닫으면 패널 아래 띠도 숨어(panel.ts setOpen — hidden), 면 고르기·고른 부품 카드의
 * 결과는 상태 막대(알림 영역 아님)에만 보였다(WCAG 2.2 SC 4.1.3 Status Messages — 보이는 상태 글은 초점 없이도 보조 기술이 알 수 있어야 함).
 * 실제 앱(jsdom)으로 3D 누르기(onPick)로 고른 뒤, 글이 새로 들어간 알림 영역 가운데 보이는 것(숨은 조상·aria-hidden·inert 없음, 넓은 화면 띠는 위 CSS 규칙)에
 * 고른 결과가 정확히 한 번 있는지 센다 — 패널을 연 넓은 화면(패널 아래 띠)·좁은 화면(띠)은 대조(전과 같음), 두 번 알리지 않음(53차)도 함께.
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

/** 해석 워커 대신(같은 해석 함수 — menukeys474 꼴) */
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
/** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, menukeys474와 같음) */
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

/**
 * 보이는지: 숨은 조상(hidden)·aria-hidden·inert가 없고, 3D 보기 위 띠는 넓은 화면·마우스에서 측정·여러 개 고르기일 때만(styles.css 886·903줄 — jsdom은 미디어 조건을 셈하지 않아 그 규칙을 여기에)
 */
function shown(el: Element, narrow: boolean): boolean {
  for (let e: Element | null = el; e; e = e.parentElement) {
    if ((e as HTMLElement).hidden || e.getAttribute('aria-hidden') === 'true' || (e as HTMLElement).inert) return false;
    if (e.classList.contains('measure-bar') && !narrow && !e.classList.contains('measuring') && !e.classList.contains('multi')) return false;
  }
  return true;
}

/** 넓은 화면(패널이 옆 칸)·좁은 화면(띠) × 패널 열림·닫힘 × 부품·면 — 앞 둘이 이번 셈, 나머지는 대조 */
const CASES: [string, { narrow: boolean; open: boolean; face: boolean }][] = [
  ['넓은 화면 · 패널 닫힘 · 3D에서 부품 고르기(고른 부품 카드)', { narrow: false, open: false, face: false }],
  ['넓은 화면 · 패널 닫힘 · 면 고르기', { narrow: false, open: false, face: true }],
  ['넓은 화면 · 패널 열림 · 3D에서 부품 고르기(대조 — 패널 아래 띠)', { narrow: false, open: true, face: false }],
  ['넓은 화면 · 패널 열림 · 면 고르기(대조 — 패널 아래 띠)', { narrow: false, open: true, face: true }],
  ['좁은 화면 · 패널 닫힘 · 3D에서 부품 고르기(대조 — 3D 보기 위 띠)', { narrow: true, open: false, face: false }],
  ['좁은 화면 · 패널 닫힘 · 면 고르기(대조 — 3D 보기 위 띠)', { narrow: true, open: false, face: true }],
];

describe('475차 실제 앱: 3D에서 고른 면·부품 결과는 화면 폭·패널과 상관없이 보이는 알림 영역 하나가 알린다', () => {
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
    // 앞 셈을 풀고 폭·패널을 맞춘 뒤 면 고르기를 켬
    app.selectKey(null);
    app.toggleFaceMode(false);
    await settle();
    narrowOn = c.narrow;
    app.togglePanel(c.open, false);
    if (c.face) app.toggleFaceMode(true);
    await settle();
    const regions = [...root.querySelectorAll(LIVE)];
    const before = new Map(regions.map((el) => [el, { text: el.textContent, nodes: new Set(el.childNodes) }]));
    const d: StepDoc = app.doc!;
    const id = d.scene.meshes[0]!.id;
    app.onPick({ kind: 'mesh', id, index: 0, point: [0, 0, 0] } as unknown as Parameters<StepApp['onPick']>[0]);
    await settle();
    if (c.face) expect(!!(d.face || d.edge), '면을 고르지 못함').toBe(true);
    // 고른 결과 글: 면은 띠의 값 글(종류·주요 치수), 부품은 고른 것 이름(상태 막대와 같은 이름)
    const want = c.face ? plain(root.querySelector('.measure-bar .mb-value')?.textContent) : plain((app as unknown as { selectionName(x: StepDoc): string }).selectionName(d));
    expect(want, '고른 결과 글').not.toBe('');
    const status = plain((app as unknown as { statusSel: HTMLElement }).statusSel.textContent);
    const heard = [...root.querySelectorAll(LIVE)].filter((el) => {
      const b = before.get(el);
      const fresh = !b || b.text !== el.textContent || [...el.childNodes].some((n) => !b.nodes.has(n));
      return fresh && live(el) && shown(el, c.narrow) && plain(el.textContent).includes(want);
    });
    expect(
      { panelOpen: app.panelOpen, heard: heard.map((el) => `${el.className || el.tagName}: ${plain(el.textContent)}`) },
      `알림 영역에 「${want}」 — 상태 막대 「${status}」`,
    ).toEqual({ panelOpen: c.open, heard: [expect.stringContaining(want)] });
  });

  it('545차 분해한 채 누른 점은 제자리 좌표: 벌려 그린 만큼 빼서 같은 띠의 면 · 축 좌표와 같은 자리(전에는 벌려 그린 자리의 좌표)', async () => {
    app.toggleFaceMode(false);
    app.togglePanel(true, false);
    const inner = app as unknown as { lookMoves: ReadonlyMap<string, readonly number[]> };
    const at = (): string => plain([...root.querySelectorAll('.panel-foot .dim > span')].find((e) => /^(점|Point) /.test(plain(e.textContent)))?.textContent);
    const m = app.doc!.scene.meshes;
    app.setExplode(1);
    await settle();
    const id = m.map((x) => x.id).find((k) => inner.lookMoves.has(k))!;
    const d = inner.lookMoves.get(id)!;
    expect(Math.hypot(...d)).toBeGreaterThan(1);
    app.onPick({ kind: 'mesh', id, index: 0, point: [1 + d[0]!, 2 + d[1]!, 3 + d[2]!] } as unknown as Parameters<StepApp['onPick']>[0]);
    await settle();
    expect(at()).toMatch(/ 1, 2, 3 mm$/);
    app.setExplode(0);
    app.onPick({ kind: 'mesh', id, index: 0, point: [4, 5, 6] } as unknown as Parameters<StepApp['onPick']>[0]);
    await settle();
    expect(at()).toMatch(/ 4, 5, 6 mm$/);
  });
});
