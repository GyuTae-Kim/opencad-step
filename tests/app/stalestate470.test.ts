// @vitest-environment jsdom
/**
 * 470차: 한 입력 길이 채운 앱 상태를 다른 길·다른 파일이 읽는 자리(469차 ctxFace 꼴 넓히기) — 469차가 코드 읽기로만 「맞음」이라 한 셋을 실제 앱으로 센다.
 * - 단면 축 기억(app.ts 모듈 secAxes — 277차: 켜진 동안 다른 축을 보고 돌아오면 그 축의 앞 위치·뒤집기, 끄고 다시 켜면 처음): 축 단추로 켤 때만
 *   (단면이 꺼져 있으면) 비웠다. 면으로 자르기(sectionByFace)처럼 축 단추가 아닌 길로 켠 뒤 축을 고르면 옛 기억이 그대로 쓰여, 파일 A에서 옮기고 뒤집은
 *   X 단면의 위치·뒤집기가 파일 B의 첫 X 단면에(같은 파일에서도 끈 뒤 면으로 자르고 X를 고르면 끄기 전 값이) 걸리는지 본다 — 기대: 처음이면 가운데·+쪽.
 * - 대조: 277차 켜진 동안 다녀오기(앞 위치·뒤집기 되살림)·다른 파일에서 축 단추로 바로 켜기(가운데)는 그대로.
 * - 나무 거르기 칸(값은 문서 몫 d.treeFilter, Ctrl·⌘+F 칸은 마지막에 그린 나무의 것 — treeview.ts findFilter)·측정 기록(d.measureLog)은 가드.
 * - 실제 앱(StepApp — jsdom, main.ts 차례: 앱 → 번역층 → start, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로 — ctxface469 꼴).
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저(ctxface469와 같은 목록). 13번: 기다림은 마감 안 조건·DOM 조용함(settle).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { errorText, type ParseOptions } from '../../src/app/protocol';
import { cube, StepText } from '../../src/app/stepText';
import { fake2d, fakeGL } from './fakeview';

const B_NAME = 'b470.stp';

/**
 * 파일 B: 예제(파일 A)와 겹치지 않는 자리의 붙은 두 상자(ctxface469 꼴)를 비스듬히 돌려 둔 것 — 가운데 화면 점의 면으로 자른 평면이 어느 축에도 서지 않게
 * (축에 선 평면이면 코어가 축 단면으로 받아 「같은 축을 다시 고름」 길이 된다)
 */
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

/** 해석 워커 대신(화면 쪽 — ctxface469 꼴: 같은 해석 함수) */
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

/** 앱이 쓰는 꼴만 가진 파일(jsdom File에는 arrayBuffer가 없다 — ctxface469와 같음) */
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

/** 앱 안쪽(시험에서만 읽는다) */
interface Inner {
  panel: { setTab(tab: string): void };
}

/**
 * 단면 꼴: [무엇, 시작 파일, 길, 기대(X 단면의 범위 안 위치·뒤집기)]. 앞서 X를 옮기고(0.2 — 대조 「켜진 동안」은 0.3) 뒤집은 뒤 Y로 바꿔 X를 기억시킨다.
 * 면으로 자르기는 늘 파일 B(비스듬한 면)에서. 길 — 'other-face': 다른 파일을 열고 면으로 자른 뒤 X · 'same-off-face': 같은 파일에서 끄고 면으로 자른 뒤 X ·
 * 'same-on': 켜진 채 X(277차) · 'other-axis': 다른 파일을 열고 축 단추로 바로 X
 */
const SECTION_CASES = [
  ['다른 파일 B를 열고 면으로 자른 뒤 X — 처음이면 가운데·+쪽(파일 A의 위치·뒤집기 아님)', 'A', 'other-face', { t: 0.5, flip: false }],
  ['같은 파일에서 끄고 면으로 자른 뒤 X — 끄고 다시 켜면 처음(끄기 전 위치·뒤집기 아님)', 'B', 'same-off-face', { t: 0.5, flip: false }],
  ['대조(277차) — 켜진 채 X로 돌아오면 앞 위치·뒤집기', '', 'same-on', { t: 0.3, flip: true }],
  ['대조 — 다른 파일을 열고 축 단추로 바로 X는 가운데·+쪽', '', 'other-axis', { t: 0.5, flip: false }],
] as const;

type G = Record<string, unknown>;
const g = globalThis as unknown as G;

describe('470차 실제 앱: 한 길이 채운 상태(단면 축 기억·나무 거르기·측정 기록)가 다른 파일·다른 길에 쓰이지 않는다', () => {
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
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(ctxface469와 같은 목록)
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
  /** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, ctxface469와 같음) */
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
  /** 지금과 다른 파일을 연다(A ↔ B) */
  async function openOther(): Promise<void> {
    if (app.doc?.name === B_NAME) await openA();
    else await openB();
  }
  /** 축 단추로 X를 켜고 옮겨 뒤집은 뒤 Y로(277차 — 앱이 X의 위치·뒤집기를 기억) */
  function memorizeX(t: number): void {
    app.setSectionAxis(null);
    app.setSectionAxis('x');
    app.viewer!.setSectionAxis('x', t, { flip: true });
    app.setSectionAxis('y');
    expect(app.sectionAxis).toBe('y');
  }
  /** 단면을 끄고 3D 보기 가운데 면(오른쪽 누름 메뉴의 면 — ctxmenu.ts contextAt)으로 자른다 — 축 단추가 아닌 길로 켠 단면(축 없음) */
  function cutByFace(): void {
    app.setSectionAxis(null);
    expect(app.contextMenuAt(400, 300)).toBe(true);
    const f = app.ctxFace;
    closeMenu();
    expect(!!f).toBe(true);
    expect(app.sectionByFace(f)).toBe(true);
    expect({ on: app.sectionOn, axis: app.sectionAxis }).toEqual({ on: true, axis: null });
  }
  /** 지금 X 단면의 범위 안 위치(소수 셋째 자리)·뒤집기 */
  function xState(): { axis: string | null; t: number; flip: boolean } {
    const s = app.viewer!.section!;
    return { axis: s.axis, t: Math.round(s.t * 1000) / 1000, flip: s.flip };
  }

  it.each(SECTION_CASES)('단면 축 기억 — %s', async (_what, start, how, want) => {
    if (start === 'A' && (!app.doc || app.doc.name === B_NAME)) await openA();
    else if (start === 'B' && app.doc?.name !== B_NAME) await openB();
    else if (!app.doc) await openA();
    memorizeX(how === 'same-on' ? 0.3 : 0.2);
    if (how === 'other-face' || how === 'other-axis') await openOther();
    if (how === 'other-face' || how === 'same-off-face') cutByFace();
    app.setSectionAxis('x');
    expect(xState()).toEqual({ axis: 'x', ...want });
  }, 20_000);

  it('나무 거르기 — 파일 A에서 거른 글은 파일 B의 칸·줄에 남지 않고 Ctrl+F는 B의 칸으로 간다', async () => {
    if (!app.doc) await openA();
    app.setSectionAxis(null);
    inner.panel.setTab('tree');
    await settle();
    const fa = root.querySelector<HTMLInputElement>('.tree-filter');
    expect(fa).toBeTruthy();
    fa!.value = '없는 이름 470';
    fa!.dispatchEvent(new Event('input', { bubbles: true }));
    await until(() => app.doc?.treeFilter === '없는 이름 470');
    await settle();
    await openOther();
    inner.panel.setTab('tree');
    await settle();
    const fb = root.querySelector<HTMLInputElement>('.tree-filter');
    expect(fb).toBeTruthy();
    expect({ same: fb === fa, value: fb!.value, filter: app.doc!.treeFilter, rows: root.querySelectorAll('.tree-row').length > 0 }).toEqual({ same: false, value: '', filter: '', rows: true });
    (document.activeElement as HTMLElement | null)?.blur();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', code: 'KeyF', ctrlKey: true, bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(fb);
    fb!.blur();
  }, 20_000);

  it('측정 기록 — 앞 파일의 측정 기록은 다른 파일의 측정 기록 CSV에 들지 않는다', async () => {
    if (!app.doc) await openA();
    const own = app as unknown as G;
    const copied: string[] = [];
    own.copyText = async (text: string): Promise<boolean> => (copied.push(text), true);
    try {
      app.doc!.measureLog.push({ type: 'distance', a: [0, 0, 0], b: [470, 0, 0], distance: 470, dx: 470, dy: 0, dz: 0 });
      // 대조: 기록한 파일에서는 그 줄이 CSV로 나간다
      await app.copyMeasureCsv();
      expect(copied.length).toBe(1);
      expect(copied[0]).toContain('470');
      await openOther();
      await app.copyMeasureCsv();
      expect({ log: app.doc!.measureLog.length, copied: copied.length }).toEqual({ log: 0, copied: 1 });
    } finally {
      Reflect.deleteProperty(own, 'copyText');
    }
  }, 20_000);

  it('처음부터 잡히지 않은 약속 거부·예외가 없다', () => {
    expect(uncaught).toEqual([]);
  });
});
