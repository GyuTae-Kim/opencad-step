// @vitest-environment jsdom
/**
 * 469차: 화면 점이 아닌 작업 메뉴(나무 줄 오른쪽 누름·여러 개 띠 「작업」 단추)는 앞서 3D 보기에서 오른쪽으로 누른 면(ctxFace)을 쓰지 않는다.
 * 고치기 전에는 openContextMenu가 마지막 3D 오른쪽 누름의 면을 그대로 넘겨, 파일 A에서 면을 오른쪽으로 누른 뒤 파일 B를 열고 나무 줄로 메뉴를 열면
 * 「정면으로 보기」·「이 면으로 자르기」가 파일 A의 면으로 돌았다(새 문서에서 그 값을 비우는 곳이 없었다). 한 파일 안에서도 다른 부품의 나무 줄 메뉴가
 * 앞서 누른 부품의 면으로 돌았다. 화면 점이 아닌 메뉴는 고른 면(면 고르기 — d.face)만 쓴다(메뉴 키 길이 이미 그 값을 비우고 열던 꼴).
 * - 실제 앱(StepApp — jsdom, main.ts 차례: 앱 → 번역층 → start, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로 — cancelentry461 꼴).
 *   메뉴 항목이 부른 면은 앱 인스턴스의 lookAtFace를 덮어 받는다(시험 끝에 지워 원형으로).
 * - 대조: 처음 연 파일의 나무 줄 메뉴(앞서 누른 면 없음)·3D 보기 오른쪽 누름 메뉴(그 자리 면 — ctxmenu.ts contextAt)는 그대로.
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저(cancelentry461과 같은 목록). 13번: 기다림은 마감 안 DOM 조용함(settle).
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

/** 면을 대상으로 하는 작업 메뉴 항목(ctxmenu.ts contextItems) */
const FACE_ITEMS = ['정면으로 보기', '이 면으로 자르기', '축을 지나게 자르기'];
const B_NAME = 'b469.stp';

/** 파일 B: 예제(파일 A)와 겹치지 않는 자리의 붙은 두 상자(가운데 화면 점이 큰 상자 면에 닿게) */
function fileB(): Uint8Array {
  const w = new StepText();
  const ctx = w.context('mm');
  const box = w.product('상자', [cube(w, 40, [1000, 1000, 1000], '').solid], ctx);
  const post = w.product('기둥', [cube(w, 10, [1040, 1000, 1000], '').solid], ctx);
  const pBox = w.ax2([0, 0, 0]);
  const pPost = w.ax2([0, 0, 0]);
  const root = w.product('B 조립', [pBox, pPost], ctx, 'SHAPE_REPRESENTATION');
  w.place(root, box, pBox, '상자-1');
  w.place(root, post, pPost, '기둥-1');
  return w.bytes(B_NAME);
}
const B_BYTES = fileB();

/** 해석 워커 대신(화면 쪽 — cancelentry461 꼴: 같은 해석 함수) */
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

/** 앱이 쓰는 꼴만 가진 파일(jsdom File에는 arrayBuffer가 없다 — cancelentry461과 같음) */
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
  selMore: HTMLButtonElement;
  panel: { setTab(tab: string): void };
}

/** 앞서 파일 A(예제)의 3D 보기에서 면을 오른쪽으로 누른 뒤, 화면 점이 아닌 메뉴를 여는 길 */
const STALE_CASES = [
  ['파일 B를 열고 나무 줄 오른쪽 누름', 'B', 'row'],
  ['파일 B를 열고 고른 뒤 여러 개 띠 「작업」 단추', 'B', 'more'],
  ['같은 파일 A에서 다른 부품의 나무 줄 오른쪽 누름', 'A', 'row'],
] as const;

type G = Record<string, unknown>;
const g = globalThis as unknown as G;

describe('469차 실제 앱: 화면 점이 아닌 작업 메뉴는 앞서 3D 보기에서 누른 면(다른 파일·다른 부품의 것)으로 돌지 않는다', () => {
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
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(cancelentry461과 같은 목록)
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
  /** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, cancelentry461과 같음) */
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

  async function openA(): Promise<void> {
    expect(await app.openSample()).toBe(true);
    await settle();
  }
  async function openB(): Promise<void> {
    expect(await app.openFile(fileOf(B_NAME, B_BYTES), false)).toBe(true);
    await settle();
    expect(app.doc?.name).toBe(B_NAME);
  }
  /** 3D 보기 가운데를 오른쪽으로 누른 메뉴(그 자리 면 — ctxmenu.ts contextAt)를 열고 닫는다 — 누른 면 */
  function rightClickCenter(): NonNullable<StepApp['ctxFace']> {
    expect(app.contextMenuAt(400, 300)).toBe(true);
    const f = app.ctxFace;
    expect(!!f && !!(f.normal || f.axis)).toBe(true);
    closeMenu();
    return f!;
  }
  /** 나무 줄(아래 단계 부품 줄 가운데 고르지 않은 첫 줄) */
  async function partRow(): Promise<HTMLElement> {
    const find = (): HTMLElement | undefined =>
      [...root.querySelectorAll<HTMLElement>('.tree-row[aria-level="2"]')].find((r) => !r.classList.contains('sel') && !r.classList.contains('part-sel') && !r.hasAttribute('aria-expanded'));
    if (!find()) {
      inner.panel.setTab('tree');
      await settle();
    }
    const row = find();
    expect(row).toBeTruthy();
    return row!;
  }
  /** 연 메뉴의 면 항목 글과, 「정면으로 보기」가 있으면 눌러 그 항목이 부른 면(A 면 · 누른 면 · 그 밖) */
  function faceRun(fa: unknown): { items: string[]; hits: string[] } {
    const own = app as unknown as G;
    const hits: string[] = [];
    own.lookAtFace = (f: unknown): boolean => (hits.push(f === fa ? 'A 면' : f === app.ctxFace ? '누른 면' : '그 밖'), true);
    try {
      const labels = [...document.querySelectorAll<HTMLElement>('.menu[role="menu"] .menu-label')];
      const items = labels.map((l) => l.textContent ?? '').filter((t) => FACE_ITEMS.includes(t));
      labels.find((l) => l.textContent === '정면으로 보기')?.parentElement?.click();
      return { items, hits };
    } finally {
      closeMenu();
      Reflect.deleteProperty(own, 'lookAtFace');
    }
  }
  function rowMenu(row: HTMLElement): void {
    row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 20, clientY: 20, button: 2 }));
  }

  it('대조 — 처음 연 파일(앞서 누른 면 없음)의 나무 줄 메뉴에는 면 항목이 없다', async () => {
    await openB();
    expect(app.ctxFace).toBeNull();
    rowMenu(await partRow());
    expect(faceRun(null)).toEqual({ items: [], hits: [] });
  }, 20_000);

  it.each(STALE_CASES)('파일 A 3D 보기에서 면을 오른쪽으로 누른 뒤 %s — 메뉴에 면 항목이 없고 A의 면으로 돌지 않는다', async (_what, where, how) => {
    await openA();
    const fa = rightClickCenter();
    if (where === 'B') await openB();
    const row = await partRow();
    if (how === 'row') rowMenu(row);
    else {
      app.selectKey(row.dataset.key!);
      inner.selMore.click();
    }
    expect(faceRun(fa)).toEqual({ items: [], hits: [] });
  }, 20_000);

  it('대조 — 파일 B 3D 보기 오른쪽 누름 메뉴는 그 자리 면(B의 면)으로 정면 보기·자르기', async () => {
    if (app.doc?.name !== B_NAME) await openB();
    const fb = rightClickCenter();
    expect(app.contextMenuAt(400, 300)).toBe(true);
    expect(app.ctxFace).toStrictEqual(fb);
    expect(faceRun(null)).toEqual({ items: ['정면으로 보기', '이 면으로 자르기'], hits: ['누른 면'] });
  }, 20_000);

  it('처음부터 잡히지 않은 약속 거부·예외가 없다', () => {
    expect(uncaught).toEqual([]);
  });
});
