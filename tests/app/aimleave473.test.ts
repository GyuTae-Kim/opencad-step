// @vitest-environment jsdom
/**
 * 473차: 472차 「다른 앱 후보」 — 터치 정밀 조준(aim.ts)은 십자선 미리 보기를 펜 꼴 pointermove로 캔버스에 보내 앱의 「포인터가 3D 보기 위」
 * (app.ts `pointerIn` — 마우스·펜이면 참)를 켜고, 조준을 마치며 보내는 펜 꼴 pointerleave는 올라가지 않아(aim.ts `touchPointerEvent` bubbles false)
 * 3D 보기 틀(`hostEl`)의 떠남 듣기에 닿지 않는다. 그 뒤 키보드 화살표가 가상 커서 대신 방향 잠금(218차)이 되는지를 실제 앱으로 센다.
 * - 규격 근거(W3C Pointer Events Level 3 — 글로만 읽음): §4.2.6 호버가 없는 장치는 pointerup 뒤 pointerout, 이어 pointerleave를 「MUST」 보냄 ·
 *   §4.1.3.3 흐름을 막으면 pointercancel → pointerout → pointerleave · §4.2.9 pointerleave는 「요소와 그 모든 자손 밖으로」 나갈 때, 올라가지 않음 —
 *   손을 떼면 포인터가 모든 요소 밖이라 캔버스와 조상(3D 보기 틀 포함)이 저마다 받는다. 앱 틀의 떠남 듣기는 포인터 종류를 가리지 않는다.
 * - 472차 keyenter472의 'aim-leave'는 캔버스에 올라가는 보통 Event 하나였다 — 여기서는 규격 꼴(터치 PointerEvent · 올라가지 않음 · 조상마다 따로).
 * - 표: 뗌(pointerup) · 흐름 막음(pointercancel)은 화살표가 커서를 켜고 Enter가 점을 찍는다(가드 — 앱 코드 0) · 대조(규격 밖 꼴 — 떠남이 캔버스에만)는
 *   앱이 포인터가 3D 보기 위라 보아 화살표 = 방향 잠금, 첫 Enter = 커서 켬(472차 「떠남 없이」와 같은 길).
 * - 실제 앱(StepApp — jsdom, main.ts 차례: 앱 → 번역층 → start, 실제 코어 · 가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로 — keyenter472 틀).
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저(keyenter472와 같은 목록). 13번: 기다림은 마감 안 조건 · DOM 조용함(settle).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { touchPointerEvent } from '../../src/app/aim';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { errorText, type ParseOptions } from '../../src/app/protocol';
import { cube, StepText } from '../../src/app/stepText';
import { fake2d, fakeGL } from './fakeview';

const NAME = 'aim473.stp';

/** 작은 상자 하나(가운데가 3D 보기 가운데에 오도록 원점 둘레) */
function boxFile(): Uint8Array {
  const w = new StepText();
  const ctx = w.context('mm');
  w.product('상자', [cube(w, 40, [-20, -20, -20], '').solid], ctx);
  return w.bytes(NAME);
}
const BYTES = boxFile();

/** 해석 워커 대신(화면 쪽 — keyenter472 꼴: 같은 해석 함수) */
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

/** 앱이 쓰는 꼴만 가진 파일(jsdom File에는 arrayBuffer가 없다 — keyenter472와 같음) */
function fileOf(name: string, bytes: Uint8Array): File {
  return {
    name,
    size: bytes.length,
    type: '',
    lastModified: 0,
    arrayBuffer: async () => bytes.slice().buffer,
    slice: (s?: number, e?: number) => ({ arrayBuffer: () => Promise.resolve(bytes.slice(s, e).buffer) }),
  } as unknown as File;
}

/** 앱 안쪽(시험에서만 읽는다 — 가상 커서 알림 영역) */
interface Inner {
  keySnap: { live: HTMLElement } | null;
}

const POINTED = /^(첫|둘째) 점을 찍었습니다/;
const CURSOR_ON = /^가상 커서를 켰습니다/;

/**
 * [무엇, 조준을 끝내는 터치 이벤트, 떠남(pointerleave)을 받는 곳('all' = 캔버스와 조상마다 · 'canvas' = 캔버스에만),
 *  화살표 뒤 커서가 켜졌는지, 그 뒤 Enter로 찍힌 점 수, Enter 뒤 알림 글].
 */
const AIM_CASES = [
  ['조준해 손을 뗌(pointerup) → 브라우저가 pointerout 뒤 캔버스와 조상마다 터치 pointerleave(규격 §4.2.6 · §4.2.9) — 화살표가 커서를 켜고 Enter가 점을 찍음', 'pointerup', 'all', true, 1, POINTED],
  ['조준 중 브라우저가 흐름을 막음(pointercancel) → pointerout 뒤 캔버스와 조상마다 터치 pointerleave(규격 §4.1.3.3) — 화살표가 커서를 켜고 Enter가 점을 찍음', 'pointercancel', 'all', true, 1, POINTED],
  ['대조(규격 밖 꼴) — 손을 뗀 뒤 pointerleave가 캔버스에만(조상에 안 감): 앱은 포인터가 3D 보기 위라 보아 화살표 = 방향 잠금, 첫 Enter = 커서 켬(점 0)', 'pointerup', 'canvas', false, 0, CURSOR_ON],
] as const;

type G = Record<string, unknown>;
const g = globalThis as unknown as G;

describe('473차 실제 앱: 터치 정밀 조준을 마친 뒤 브라우저가 보내는 떠남으로 화살표가 가상 커서를 켠다', () => {
  let root: HTMLElement;
  let app: StepApp;
  let inner: Inner;
  let unlocalize: (() => void) | null = null;
  const saved = { worker: g.Worker, getContext: HTMLCanvasElement.prototype.getContext, rect: Element.prototype.getBoundingClientRect, ro: g.ResizeObserver, mm: g.matchMedia };
  /** 잡히지 않은 약속 거부 · 예외(process · 창) */
  const uncaught: string[] = [];
  const onRejection = (r: unknown): void => void uncaught.push(`unhandledRejection: ${errorText(r)}`);
  const onException = (e: unknown): void => void uncaught.push(`uncaughtException: ${errorText(e)}`);
  const onWindowError = (ev: ErrorEvent): void => void uncaught.push(`window error: ${ev.message}`);

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(keyenter472와 같은 목록)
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
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    inner = app as unknown as Inner;
    unlocalize = await installLocalization(root);
    await app.start();
    expect(await app.openFile(fileOf(NAME, BYTES), false)).toBe(true);
  });

  afterAll(() => {
    closeMenu();
    closeDialog();
    unlocalize?.();
    root.remove();
    process.off('unhandledRejection', onRejection);
    process.off('uncaughtException', onException);
    window.removeEventListener('error', onWindowError);
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
  });

  const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  /** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, keyenter472와 같음) */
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
  /** 조건이 설 때까지(마감 5 s — ci-guard 13번: 횟수가 아니라 시간과 조건) */
  async function until(ok: () => boolean): Promise<void> {
    const end = Date.now() + 5_000;
    while (!ok() && Date.now() < end) await new Promise((r) => setTimeout(r, 10));
    expect(ok()).toBe(true);
  }
  /** 3D 보기에 초점을 두고 키 하나(코어가 받는다) */
  function key(k: string): void {
    const c = app.viewer!.canvas;
    if (document.activeElement !== c) c.focus();
    c.dispatchEvent(new KeyboardEvent('keydown', { key: k, code: k, bubbles: true, cancelable: true }));
  }

  /**
   * 측정을 켜고 터치로 길게 눌러 조준한 뒤 그 손가락을 끝내고(뗌 · 막음), 브라우저가 보내는 경계 이벤트를 규격 꼴로 보낸다:
   * pointerout(올라감)을 캔버스에, pointerleave(올라가지 않음)를 캔버스와(‘all’이면) 그 조상마다 따로.
   */
  async function aimThenEnd(end: 'pointerup' | 'pointercancel', reach: 'all' | 'canvas'): Promise<void> {
    app.setMeasureKind('points');
    app.toggleMeasure(true);
    await settle();
    const c = app.viewer!.canvas;
    c.dispatchEvent(touchPointerEvent('pointerdown', 73, 400, 300));
    await until(() => app.snapshot().aiming);
    c.dispatchEvent(touchPointerEvent(end, 73, 400, 300));
    c.dispatchEvent(touchPointerEvent('pointerout', 73, 400, 300));
    for (let el: Element | null = c; el; el = reach === 'all' ? el.parentElement : null) el.dispatchEvent(touchPointerEvent('pointerleave', 73, 400, 300));
    await settle();
    await until(() => !!inner.keySnap && !app.snapshot().aiming);
  }
  /** 측정을 끄고 커서를 끈 뒤 초점을 놓는다 */
  async function tidy(): Promise<void> {
    const v = app.viewer!;
    app.toggleMeasure(false);
    if (v.keyboardCursor) key('Escape');
    (document.activeElement as HTMLElement | null)?.blur();
    await settle();
  }

  it.each(AIM_CASES)('%s', async (_what, end, reach, cursorOn, added, said) => {
    try {
      await aimThenEnd(end, reach);
      const v = app.viewer!;
      const at0 = v.measurePointCount;
      key('ArrowUp');
      await settle();
      const arrow = { cursor: !!v.keyboardCursor, added: v.measurePointCount - at0 };
      key('Enter');
      await settle();
      const enter = { added: v.measurePointCount - at0, said: inner.keySnap!.live.textContent ?? '' };
      expect({ arrow, enter }).toEqual({ arrow: { cursor: cursorOn, added: 0 }, enter: { added, said: expect.stringMatching(said) } });
    } finally {
      await tidy();
    }
  }, 20_000);

  it('처음부터 잡히지 않은 약속 거부 · 예외가 없다', () => {
    expect(uncaught).toEqual([]);
  });
});
