// @vitest-environment jsdom
/**
 * 482차(리드 원칙 ⑴ — 사용자 동작의 결과로 한 번 생기는 상태는 알림 영역에, WCAG 2.2 SC 4.1.3 Status Messages): 481차 다음 후보
 * 「모달 상자가 열린 동안 상태 막대 알림 칸 say(「…을(를) 열었습니다.」)도 상자 밖이라 읽히지 않음」.
 * 여는 동안(덮개가 뜬 뒤) 사용자가 연 상자는 열기가 끝나도 닫지 않는다(app.ts load의 dlg·showDoc — 328차). 그 상자가 showModal로 열린 동안 상자 밖은 inert
 * (HTML — blocked by a modal dialog)라 상태 막대 알림 칸(sayEl)에 든 열기 끝 글은 화면 읽기 프로그램에 닿지 않는다.
 * 실제 앱(jsdom — showModal이 없으면 open 속성이라 시험은 열린 dialog.dlg를 모달로 셈, 481차 꼴)으로 예제를 여는 동안(해석 요청을 문으로 잡음 — interrupt328 (라) 꼴)
 * 「표시 설정」을 열고 문을 연 뒤, 「을(를) 열었습니다」가 새로 든 알림 영역 가운데 읽히는 것(숨은 조상·aria-hidden·inert 없음, 모달이 열려 있으면 그 상자 안)에
 * 정확히 한 번 있는지 센다. 대조: 상자 없이 열기(상태 막대 알림 칸 하나 — 전과 같음).
 * 가드(하나만): 상자에서 곡면 품질을 바꾼 다시 삼각화는 알림 상자 사본(481차)이 상자 안 칸에 남고 같은 동작의 「열었습니다」 사본은 들지 않는다(같은 칸을 덮지 않음).
 * ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 마감 안 조건·DOM 조용함뿐.
 * 18·19번: 파일 끝에 전역·가짜·저장소를 되돌리고 앱 시계는 setupFiles(tests/file-end-timers.ts)가 비운다.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import type { ParseOptions } from '../../src/app/protocol';
import { fake2d, fakeGL } from './fakeview';

/** 해석 차례를 멈추는 문(여는 동안 상자를 열려고 — interrupt328 꼴) */
const gate = { on: false, held: [] as (() => void)[] };
/** 문을 열고 잡아 둔 해석을 보낸다 */
function release(): void {
  gate.on = false;
  for (const go of gate.held.splice(0)) go();
}

/** 해석 워커 대신(같은 해석 함수 — dialoglive481 꼴) */
class FakeWorker {
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  terminated = false;
  postMessage(m: { id: number; type: string; name?: string; bytes?: ArrayBuffer; options?: ParseOptions }): void {
    const say = (data: unknown): void => void (!this.terminated && this.onmessage?.({ data }));
    if (m.type === 'parse') {
      const go = (): void =>
        void setTimeout(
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
      if (gate.on) gate.held.push(go);
      else go();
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
/** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, dialoglive481과 같음) */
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
/** 조건이 설 때까지(마감 15 s — ci-guard 13번) */
async function until(cond: () => boolean): Promise<void> {
  const end = Date.now() + 15_000;
  while (!cond()) {
    if (Date.now() > end) throw new Error('기다림 끝: 조건이 서지 않음');
    await new Promise((r) => setTimeout(r, 10));
  }
}

/** 파일 글을 가두는 방향 표시(FSI…PDI — 59차)는 견줄 때 뺀다(날 글자 대신 수로 — ci-guard 15번) */
const ISOLATES = new RegExp(`[${String.fromCharCode(0x2066)}-${String.fromCharCode(0x2069)}]`, 'g');
const plain = (s: string | null | undefined): string => (s ?? '').replace(ISOLATES, '').trim();

/** 알림 영역(aria-live가 off가 아닌 것·role status/alert/log) */
const LIVE = '[aria-live], [role="status"], [role="alert"], [role="log"]';
const live = (el: Element): boolean => (el.getAttribute('aria-live') ?? 'polite') !== 'off';

/** 읽히는지: 모달 상자가 열려 있으면 그 상자 안(HTML — 모달 밖은 inert)이고, 숨은 조상(hidden)·aria-hidden·inert가 없음 */
function readable(el: Element, modal: Element | null): boolean {
  if (modal && !modal.contains(el)) return false;
  for (let e: Element | null = el; e; e = e.parentElement) if ((e as HTMLElement).hidden || e.getAttribute('aria-hidden') === 'true' || (e as HTMLElement).inert) return false;
  return true;
}
/** 겹친 알림 영역(알림 상자 칸 안 알림 하나)은 가장 안쪽 하나로 센다 */
const innermost = (els: Element[]): Element[] => els.filter((e) => !els.some((o) => o !== e && e.contains(o)));

const OPENED = '을(를) 열었습니다';
const RETESS = '곡면 품질을 바꿔 다시 삼각화했습니다';
/** 여는 동안 상자를 열고 끝냄(이번 셈) · 상자 없이 열기(대조) · 상자에서 다시 삼각화(가드 — 하나만) */
const CASES: [string, { dialog: boolean; retess: boolean; want: string; none: string | null }][] = [
  ['여는 동안 연 「표시 설정」을 연 채 열기가 끝남 — 「열었습니다」가 열린 상자 안 알림 칸에서 한 번', { dialog: true, retess: false, want: OPENED, none: null }],
  ['상자 없이 열기(대조 — 상태 막대 알림 칸 하나, 전과 같음)', { dialog: false, retess: false, want: OPENED, none: null }],
  ['상자에서 곡면 품질을 바꾼 다시 삼각화(가드 — 하나만: 상자 안 칸은 다시 삼각화 글, 같은 동작의 「열었습니다」 사본 0)', { dialog: true, retess: true, want: RETESS, none: OPENED }],
];

describe('482차 실제 앱: 모달 상자가 열린 채 끝난 열기의 「열었습니다」는 열린 상자 안 알림 칸이 알린다(다시 삼각화는 알림 상자 사본 하나만)', () => {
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
    // 넓은 화면·마우스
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
    release();
    closeDialog();
    closeMenu();
    unlocalize?.();
    root?.remove();
    document.body.replaceChildren();
    history.replaceState(null, '', '/');
    localStorage.clear();
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
  });

  it.each(CASES)('%s', async (_, c) => {
    closeDialog();
    await settle();
    const before = new Map([...document.querySelectorAll(LIVE)].map((el) => [el, { text: el.textContent, nodes: new Set(el.childNodes) }]));
    if (c.retess) {
      app.showDisplaySettings();
      const sel = [...document.querySelectorAll<HTMLSelectElement>('dialog.dlg select')].find((s) => s.getAttribute('aria-label') === '곡면 품질');
      if (!sel) throw new Error('곡면 품질 칸이 없음');
      sel.value = app.displaySettings.quality === 'fine' ? 'normal' : 'fine';
      sel.dispatchEvent(new Event('change'));
      await until(() => plain(document.body.textContent).includes(c.want) && !document.querySelector('.busy:not([hidden])'));
    } else {
      gate.on = true;
      try {
        const p = app.openSample();
        await until(() => gate.held.length === 1);
        if (c.dialog) app.showDisplaySettings();
        release();
        if (!(await p)) throw new Error('예제가 열리지 않음');
      } finally {
        release();
      }
    }
    await settle();
    const modal = document.querySelector('dialog.dlg[open]');
    /** 글이 새로 든 알림 영역 가운데 읽히는 것(가장 안쪽) */
    const heard = (text: string): string[] =>
      innermost(
        [...document.querySelectorAll(LIVE)].filter((el) => {
          const b = before.get(el);
          return (!b || b.text !== el.textContent || [...el.childNodes].some((n) => !b.nodes.has(n))) && live(el) && plain(el.textContent).includes(text);
        }),
      )
        .filter((el) => readable(el, modal))
        .map((el) => `${modal?.contains(el) ? '상자 안' : '상자 밖'} ${el.className || el.tagName}: ${plain(el.textContent)}`);
    expect({ modal: !!modal, heard: heard(c.want), none: c.none ? heard(c.none) : [] }, `읽히는 알림 영역에 「${c.want}」 한 번${c.none ? `, 「${c.none}」 0` : ''}`).toEqual({
      modal: c.dialog,
      heard: [expect.stringContaining(c.want)],
      none: [],
    });
    if (c.dialog) expect(heard(c.want).every((s) => s.startsWith('상자 안')), '열린 모달 상자 안').toBe(true);
  });
});
