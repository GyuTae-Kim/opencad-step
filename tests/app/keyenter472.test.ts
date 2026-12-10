// @vitest-environment jsdom
/**
 * 472차: 471차가 시험을 만들다 본 것 — 파일 A(예제)에서 가상 커서로 Enter를 눌러도 측정 첫 점이 찍히지 않음 — 이
 * 사용자가 닿는 잘못인지, 시험 앞 조건(가짜 WebGL·앞 시험이 남긴 상태)인지 실제 앱으로 가른다(키보드만 쓰는 사용자 — WCAG 2.1.1 키보드 길).
 * - 이미 있는 keysnap.test(「실제 코어: 앞면 가운데 …」)는 코어 뷰어 + installKeySnap(앱 아님)으로 상자 앞면 가운데에서 Enter가 첫 점을 찍는 것을 지킨다.
 * - 여기서는 실제 앱(StepApp — jsdom, main.ts 차례: 앱 → 번역층 → start, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로 —
 *   fileswitch471 틀)으로 사용자 순서마다: 측정을 켜고 → 가상 커서를 켜고(화살표 또는 Enter) → Enter → 찍은 점 +1 · 알림 「첫/둘째 점을 찍었습니다」.
 * - 순서: 예제를 연 직후 · 파일 B를 연 직후 · 커서를 켠 채 새 문서 · 터치 정밀 조준 뒤(브라우저처럼 손을 떼면 떠남 / 떠남 없이 — 471차 시험 꼴) ·
 *   마우스가 3D 보기 위 / 위였다 밖으로.
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저(fileswitch471과 같은 목록). 13번: 기다림은 마감 안 조건·DOM 조용함(settle).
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
import { hoverSnapLabel } from '../../src/app/snap';
import { cube, StepText } from '../../src/app/stepText';
import { fake2d, fakeGL } from './fakeview';

const B_NAME = 'b472.stp';

/** 파일 B: 예제(파일 A)와 겹치지 않는 자리의 붙은 두 상자를 비스듬히 돌려 둔 것(fileswitch471과 같은 꼴) */
function fileB(): Uint8Array {
  const w = new StepText();
  const ctx = w.context('mm');
  const box = w.product('상자', [cube(w, 40, [1000, 1000, 1000], '').solid], ctx);
  const post = w.product('기둥', [cube(w, 10, [1040, 1000, 1000], '').solid], ctx);
  const pBox = w.ax2([0, 0, 0], [1, 1, 1], [1, -1, 0]);
  const pPost = w.ax2([0, 0, 0], [1, 1, 1], [1, -1, 0]);
  const root = w.product('B 조립', [pBox, pPost], ctx, 'SHAPE_REPRESENTATION');
  w.place(root, box, pBox, '상자-1');
  w.place(root, post, pPost, '기둥-1');
  return w.bytes(B_NAME);
}
const B_BYTES = fileB();

/** 해석 워커 대신(화면 쪽 — fileswitch471 꼴: 같은 해석 함수) */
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

/** 앱이 쓰는 꼴만 가진 파일(jsdom File에는 arrayBuffer가 없다 — fileswitch471과 같음) */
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

/**
 * 사용자 순서: [무엇, 앞 조건, 커서를 켜는 키, Enter 앞 오른쪽 화살표 수(걸음 5화소), Enter 앞 스냅 이름(null이면 보지 않음)].
 * 'A'·'B': 그 파일을 열고 측정을 켠 직후(마우스는 3D 보기 밖) · 'A-B': 측정을 켠 채 파일 A에서 커서를 켜 두고 파일 B를 연 뒤 ·
 * 'aim-leave': 터치로 길게 눌러 조준하고 손을 뗀 뒤 브라우저처럼 떠남(pointerleave) · 'aim-stay': 떠남 없이(471차 시험 꼴 — 정밀 조준이 코어에 보낸
 * 펜 꼴 움직임으로 앱은 「포인터가 3D 보기 위」) · 'mouse-in': 마우스가 3D 보기 위 · 'mouse-out': 마우스가 3D 보기 위였다 밖으로.
 * 오른쪽 6·12번은 471차 진단 자리(예제 가운데 「곡면 위 점」 → 30화소 「꼭짓점」 → 60화소 「끝점」).
 */
const ENTER_CASES = [
  ['예제(파일 A)를 열고 측정을 켠 직후 — 화살표로 커서를 켜고 가운데(471차 진단 「곡면 위 점」)에서 Enter', 'A', 'ArrowUp', 0, '곡면 위 점'],
  ['예제(파일 A)를 열고 측정을 켠 직후 — 화살표로 커서를 켜고 오른쪽 30화소(471차 진단 「꼭짓점」)에서 Enter', 'A', 'ArrowUp', 6, '꼭짓점'],
  ['예제(파일 A)를 열고 측정을 켠 직후 — 화살표로 커서를 켜고 오른쪽 60화소(471차 진단 「끝점」)에서 Enter', 'A', 'ArrowUp', 12, '끝점'],
  ['예제(파일 A)를 열고 측정을 켠 직후 — Enter로 커서를 켜고 Enter', 'A', 'Enter', 0, null],
  ['파일 B를 열고 측정을 켠 직후 — 화살표로 커서를 켜고 Enter', 'B', 'ArrowUp', 0, null],
  ['측정을 켠 채 파일 A에서 커서를 켜 두고 파일 B를 연 뒤 Enter', 'A-B', 'ArrowUp', 0, null],
  ['터치로 정밀 조준해 손을 뗀 뒤(브라우저처럼 떠남) — 화살표로 커서를 켜고 Enter', 'aim-leave', 'ArrowUp', 0, null],
  ['터치로 정밀 조준해 손을 뗀 뒤 떠남 없이(471차 시험 꼴) — Enter로 커서를 켜고 Enter', 'aim-stay', 'Enter', 0, null],
  ['마우스가 3D 보기 위인 채 — Enter로 커서를 켜고 Enter', 'mouse-in', 'Enter', 0, null],
  ['마우스가 3D 보기 위였다 밖으로 — 화살표로 커서를 켜고 Enter', 'mouse-out', 'ArrowUp', 0, null],
] as const;

type G = Record<string, unknown>;
const g = globalThis as unknown as G;

describe('472차 실제 앱: 측정 중 가상 커서 Enter가 사용자 순서마다 점을 찍는다', () => {
  let root: HTMLElement;
  let app: StepApp;
  let inner: Inner;
  let unlocalize: (() => void) | null = null;
  const saved = { worker: g.Worker, getContext: HTMLCanvasElement.prototype.getContext, rect: Element.prototype.getBoundingClientRect, ro: g.ResizeObserver, mm: g.matchMedia };
  /** 잡히지 않은 약속 거부·예외(process·창) */
  const uncaught: string[] = [];
  const onRejection = (r: unknown): void => void uncaught.push(`unhandledRejection: ${errorText(r)}`);
  const onException = (e: unknown): void => void uncaught.push(`uncaughtException: ${errorText(e)}`);
  const onWindowError = (ev: ErrorEvent): void => void uncaught.push(`window error: ${ev.message}`);

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(fileswitch471과 같은 목록)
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
  /** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, fileswitch471과 같음) */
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

  async function openA(): Promise<void> {
    expect(await app.openSample()).toBe(true);
    await settle();
    expect(app.doc?.name).not.toBe(B_NAME);
  }
  async function openB(): Promise<void> {
    expect(await app.openFile(fileOf(B_NAME, B_BYTES), false)).toBe(true);
    await settle();
    expect(app.doc?.name).toBe(B_NAME);
  }
  /** 그 파일을 열어 두고(이미 열려 있으면 그대로) 측정을 끈다 */
  async function fresh(start: 'A' | 'B'): Promise<void> {
    if (start === 'A' && (!app.doc || app.doc.name === B_NAME)) await openA();
    else if (start === 'B' && app.doc?.name !== B_NAME) await openB();
    app.setMeasureKind('points');
    app.toggleMeasure(false);
  }
  /** 3D 보기에 초점을 두고 키 하나(코어가 받는다) */
  function key(k: string): void {
    const c = app.viewer!.canvas;
    if (document.activeElement !== c) c.focus();
    c.dispatchEvent(new KeyboardEvent('keydown', { key: k, code: k, bubbles: true, cancelable: true }));
  }
  /** 포인터가 3D 보기를 떠남(브라우저는 손을 떼거나 마우스가 나가면 보낸다 — 앱은 3D 보기 틀에서 듣는다) */
  function leave(): void {
    app.viewer!.canvas.dispatchEvent(new Event('pointerleave', { bubbles: true }));
  }

  /** 그 파일을 열고 측정을 켠 뒤 앞 조건(조준·마우스)을 만든다 */
  async function prepare(how: (typeof ENTER_CASES)[number][1]): Promise<void> {
    await fresh(how === 'B' ? 'B' : 'A');
    app.toggleMeasure(true);
    await settle();
    const c = app.viewer!.canvas;
    if (how === 'aim-leave' || how === 'aim-stay') {
      c.dispatchEvent(touchPointerEvent('pointerdown', 72, 400, 300));
      await until(() => app.snapshot().aiming);
      c.dispatchEvent(touchPointerEvent('pointerup', 72, 400, 300));
      await settle();
      if (how === 'aim-leave') leave();
    } else if (how === 'mouse-in' || how === 'mouse-out') {
      c.dispatchEvent(touchPointerEvent('pointermove', 1, 400, 300, 'mouse'));
      await settle();
      if (how === 'mouse-out') leave();
    } else leave();
    await until(() => !!inner.keySnap);
  }
  /** 측정을 끄고 커서를 끈 뒤 초점을 놓는다 */
  async function tidy(): Promise<void> {
    const v = app.viewer!;
    app.toggleMeasure(false);
    if (v.keyboardCursor) key('Escape');
    (document.activeElement as HTMLElement | null)?.blur();
    await settle();
  }
  const said = (): string => inner.keySnap!.live.textContent ?? '';

  it.each(ENTER_CASES)('%s', async (_what, how, start, rights, want) => {
    try {
      await prepare(how);
      const v = app.viewer!;
      key(start);
      await until(() => !!v.keyboardCursor);
      await settle();
      if (how === 'A-B') await openB();
      for (let i = 0; i < rights; i++) key('ArrowRight');
      await settle();
      const before = v.measurePointCount;
      const name = hoverSnapLabel(v.measureHoverSnap, false);
      key('Enter');
      const got = { name: want === null ? null : name, added: v.measurePointCount - before, said: said() };
      expect(got, JSON.stringify({ before, name, cursor: v.keyboardCursor })).toEqual({ name: want, added: 1, said: expect.stringMatching(/^(첫|둘째) 점을 찍었습니다/) });
    } finally {
      await tidy();
    }
  }, 20_000);

  it('471차 시험 꼴 그대로 — 조준 뒤 떠남이 없으면 앱은 포인터가 3D 보기 위라 보아 화살표는 방향 잠금(218차): 커서가 켜지지 않고, 첫 Enter는 커서를 켜고(점 0), 둘째 Enter가 점을 찍는다', async () => {
    try {
      await prepare('aim-stay');
      const v = app.viewer!;
      const at0 = v.measurePointCount;
      key('ArrowUp');
      await settle();
      const arrow = { cursor: !!v.keyboardCursor, added: v.measurePointCount - at0 };
      key('Enter');
      await settle();
      const first = { cursor: !!v.keyboardCursor, added: v.measurePointCount - at0, said: said() };
      key('Enter');
      const second = { added: v.measurePointCount - at0, said: said() };
      expect({ arrow, first, second }).toEqual({
        arrow: { cursor: false, added: 0 },
        first: { cursor: true, added: 0, said: expect.stringMatching(/^가상 커서를 켰습니다/) },
        second: { added: 1, said: expect.stringMatching(/^(첫|둘째) 점을 찍었습니다/) },
      });
    } finally {
      await tidy();
    }
  }, 20_000);

  it('처음부터 잡히지 않은 약속 거부·예외가 없다', () => {
    expect(uncaught).toEqual([]);
  });
});
