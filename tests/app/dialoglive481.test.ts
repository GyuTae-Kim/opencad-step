// @vitest-environment jsdom
/**
 * 481차(리드 원칙 ⑴ — 사용자 동작의 결과로 한 번 생기는 상태는 알림 영역에, WCAG 2.2 SC 4.1.3 Status Messages): README 「남은 일」 147차 줄
 * 「표시 설정 대화 상자에서 곡면 품질을 바꾸면 다시 삼각화 진행·끝 알림이 대화 상자 바깥(모달이 막음)이라 대화 상자를 닫을 때까지 읽히지 않습니다」.
 * 표시 설정 상자는 브라우저에서 showModal로 뜨고(dialog.ts) 모달이 열린 동안 상자 밖은 inert(HTML — blocked by a modal dialog)라, 상자 밖 알림 칸
 * (알림 상자·상태 막대 알림 칸)에 든 글은 화면 읽기 프로그램에 닿지 않는다. 다시 삼각화는 상자를 닫지 않는다(app.ts showDoc — 268·328차).
 * 실제 앱(jsdom — showModal이 없으면 open 속성이라 시험은 열린 dialog.dlg를 모달로 셈)으로 예제를 연 뒤 상자에서 곡면 품질을 바꿔, 끝·실패 글이 새로 든
 * 알림 영역 가운데 읽히는 것(숨은 조상·aria-hidden·inert 없음, 모달이 열려 있으면 그 상자 안)에 정확히 한 번 있는지 센다 — 상자를 닫은 채 다시 삼각화는
 * 대조(알림 상자 하나 — 전과 같음). 진행 백분율(덮개 progressbar)은 계속 바뀌는 값이라 셈 밖(원칙 ⑵).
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

/** 참이면 다음 해석을 실패로 돌려준다(다시 삼각화 실패 길) */
let failParse = false;

/** 해석 워커 대신(같은 해석 함수 — selectlive475 꼴) */
class FakeWorker {
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  terminated = false;
  postMessage(m: { id: number; type: string; name?: string; bytes?: ArrayBuffer; options?: ParseOptions }): void {
    const say = (data: unknown): void => void (!this.terminated && this.onmessage?.({ data }));
    if (m.type === 'parse')
      setTimeout(() => {
        if (failParse) return say({ id: m.id, type: 'error', message: '시험이 낸 해석 실패' });
        void parseStepFile(m.name!, m.bytes!, () => {}, m.options).then(
          (result) => {
            packSceneNormals(result.scene);
            say({ id: m.id, type: 'done', result });
          },
          (e: unknown) => say({ id: m.id, type: 'error', message: String(e) }),
        );
      }, 0);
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

/** 상자에서 바꿈 · 실패 · 상자 없이 바꿈(대조) — 앞 둘이 이번 셈 */
const CASES: [string, { dialog: boolean; fail: boolean; want: string }][] = [
  ['표시 설정 상자에서 곡면 품질을 바꿔 다시 삼각화 — 끝 글이 열린 상자 안 알림 칸에서 한 번', { dialog: true, fail: false, want: '곡면 품질을 바꿔 다시 삼각화했습니다' }],
  ['표시 설정 상자에서 바꾼 다시 삼각화가 실패 — 실패 글이 열린 상자 안 알림 칸에서 한 번', { dialog: true, fail: true, want: '파일을 열지 못했습니다' }],
  ['상자를 닫은 채 다시 삼각화(대조 — 알림 상자 하나, 전과 같음)', { dialog: false, fail: false, want: '곡면 품질을 바꿔 다시 삼각화했습니다' }],
];

describe('481차 실제 앱: 표시 설정 상자에서 바꾼 곡면 품질의 다시 삼각화 끝·실패는 열린 모달 상자 안 알림 칸이 알린다', () => {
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
    failParse = false;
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
    failParse = c.fail;
    const next = app.displaySettings.quality === 'fine' ? 'normal' : 'fine';
    const before = new Map([...document.querySelectorAll(LIVE)].map((el) => [el, { text: el.textContent, nodes: new Set(el.childNodes) }]));
    if (c.dialog) {
      app.showDisplaySettings();
      const sel = [...document.querySelectorAll<HTMLSelectElement>('dialog.dlg select')].find((s) => s.getAttribute('aria-label') === '곡면 품질');
      if (!sel) throw new Error('곡면 품질 칸이 없음');
      sel.value = next;
      sel.dispatchEvent(new Event('change'));
    } else app.setDisplay({ quality: next });
    await until(() => plain(document.body.textContent).includes(c.want) && !document.querySelector('.busy:not([hidden])'));
    await settle();
    const modal = document.querySelector('dialog.dlg[open]');
    const fresh = [...document.querySelectorAll(LIVE)].filter((el) => {
      const b = before.get(el);
      return (!b || b.text !== el.textContent || [...el.childNodes].some((n) => !b.nodes.has(n))) && live(el) && plain(el.textContent).includes(c.want);
    });
    const heard = innermost(fresh).filter((el) => readable(el, modal));
    expect(
      { modal: !!modal, heard: heard.map((el) => `${modal?.contains(el) ? '상자 안' : '상자 밖'} ${el.className || el.tagName}: ${plain(el.textContent)}`) },
      `읽히는 알림 영역에 「${c.want}」 — 새로 든 곳: ${innermost(fresh).map((el) => el.className || el.tagName).join(', ')}`,
    ).toEqual({ modal: c.dialog, heard: [expect.stringContaining(c.want)] });
    if (c.dialog) expect(heard.every((el) => modal!.contains(el)), '열린 모달 상자 안').toBe(true);
  });
});
