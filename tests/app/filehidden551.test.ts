// @vitest-environment jsdom
/**
 * 551차: 파일이 숨긴 형상(INVISIBILITY)을 도로 보이게 하는 길 — 해석기는 숨긴 형상을 삼각화하지 않으므로 같은 파일을 다시 해석한다(app.ts showFileHidden —
 * 곡면 품질 바꾸기와 같은 길). 실제 앱(jsdom)에서 숨김 안내 알림의 단추로 켜고, 보기 · 숨기기 · 고르기가 이어지는지, 곡면 품질을 바꿔도 켠 채인지, 내보낸 그물 수와
 * 알림 글이 맞는지, 다시 숨기면 처음과 같은지, 형상을 모두 숨긴 파일이 그대로 열리는지 본다.
 * ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 마감 안 DOM 조용함뿐. 18번: 파일 끝에 전역 · 가짜를 되돌린다.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { StepApp } from '../../src/app/app';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { packSceneNormals } from '../../src/app/normals';
import type { ParseOptions } from '../../src/app/protocol';
import { cube, StepText } from '../stepText';
import { fake2d, fakeGL } from './fakeview';

/** 워커에 부탁한 해석 선택(차례대로) */
const asked: ParseOptions[] = [];
/** 해석 워커 대신(같은 해석 함수 — statuslive476 꼴) */
class FakeWorker {
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  terminated = false;
  postMessage(m: { id: number; type: string; name?: string; bytes?: ArrayBuffer; options?: ParseOptions }): void {
    const say = (data: unknown): void => void (!this.terminated && this.onmessage?.({ data }));
    if (m.type === 'parse') {
      asked.push(m.options!);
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
/** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, statuslive476과 같음) */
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


const OFF = '파일이 숨긴 형상(INVISIBILITY)이 있습니다 — 3D에 그리지 않고 물리 속성 · 간섭 검사 · 내보내기에서도 뺐습니다.';
const ON = '파일이 숨긴 형상(INVISIBILITY)도 보이는 중입니다 — 물리 속성 · 간섭 검사 · 내보내기에도 듭니다.';

/** 뿌리 아래 판 · 못 둘 · 축. 숨긴 표현은 못(all이면 모두) */
function bytes(all = false): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const parts = (
    [
      ['판', 20],
      ['못', 5],
      ['축', 8],
    ] as const
  ).map(([n, s]) => w.product(n, [cube(w, s).solid], ctx));
  const at = [0, 30, 60, 90].map((x) => w.ax2([x, 0, 0]));
  const root = w.product('뿌리', at, ctx, 'SHAPE_REPRESENTATION');
  [parts[0]!, parts[1]!, parts[1]!, parts[2]!].forEach((p, i) => w.place(root, p, at[i]!, `자리-${i + 1}`));
  w.add('INVISIBILITY', `(${(all ? parts : [parts[1]!]).map((p) => `#${p.rep}`).join(',')})`);
  return w.bytes();
}

describe('551차 실제 앱: 파일이 숨긴 형상도 보이기 · 다시 숨기기', () => {
  let root: HTMLElement;
  let app: StepApp;
  let unlocalize: (() => void) | null = null;
  const saved = { worker: g.Worker, getContext: HTMLCanvasElement.prototype.getContext, rect: Element.prototype.getBoundingClientRect, ro: g.ResizeObserver, mm: g.matchMedia, buf: Blob.prototype.arrayBuffer, click: HTMLAnchorElement.prototype.click, url: URL.createObjectURL, revoke: URL.revokeObjectURL };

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
    g.matchMedia = (q: string) => ({
      media: q,
      matches: false,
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
    // jsdom에 없는 것: 파일 읽기 · 내려받기
    Blob.prototype.arrayBuffer ??= function (this: Blob): Promise<ArrayBuffer> {
      return new Promise((resolve, reject) => {
        const fr = new FileReader();
        fr.onload = () => resolve(fr.result as ArrayBuffer);
        fr.onerror = () => reject(fr.error);
        fr.readAsArrayBuffer(this);
      });
    };
    HTMLAnchorElement.prototype.click = () => {};
    URL.createObjectURL = () => 'blob:fake';
    URL.revokeObjectURL = () => {};
    history.replaceState(null, '', '/');
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    unlocalize = await installLocalization(root);
    await app.start();
    await settle();
  }, 30_000);

  afterAll(() => {
    unlocalize?.();
    root?.remove();
    document.body.replaceChildren();
    history.replaceState(null, '', '/');
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    Object.assign(g, { ResizeObserver: saved.ro, matchMedia: saved.mm, Worker: saved.worker });
    Object.assign(Blob.prototype, { arrayBuffer: saved.buf });
    HTMLAnchorElement.prototype.click = saved.click;
    Object.assign(URL, { createObjectURL: saved.url, revokeObjectURL: saved.revoke });
  });

  const open = async (name: string, b: Uint8Array): Promise<void> => {
    expect(await app.openFile(new File([b as BlobPart], name))).toBe(true);
    await settle();
  };
  /** 떠 있는 알림 [글, 동작 단추] — 본 것은 치운다 */
  const toasts = (): [string, string | undefined][] =>
    [...root.querySelectorAll('.toast')].map((t) => {
      const x: [string, string | undefined] = [t.children[1]!.textContent!, t.querySelector('.toast-act')?.textContent ?? undefined];
      t.remove();
      return x;
    });
  /** 그물마다 자리(+ 숨겼으면 「숨김」) */
  const drawn = (): string[] => app.doc!.scene.meshes.map((m) => `${m.matrix?.[12] ?? 0}${app.isVisible(m.id) ? '' : ' 숨김'}`);
  const tab = (): string[] => {
    app.togglePanel(true, false);
    (app as unknown as { panel: { setTab(t: string): void } }).panel.setTab('props');
    return [...root.querySelectorAll('.panel-body .btn')].map((b) => b.textContent!).filter((t) => /숨긴 형상도|다시 숨기기/.test(t));
  };

  it('알림 단추로 켜면 숨긴 못까지 그리고, 고른 것 · 숨긴 부품이 이어지며, 곡면 품질을 바꿔도 켠 채다 — 다시 숨기면 처음과 같다', async () => {
    await open('a.stp', bytes());
    expect([drawn(), tab(), asked.at(-1)!.hidden]).toEqual([['0', '90'], ['숨긴 형상도 보이기'], false]);
    toasts();
    // 「STL — 보이는 것」은 뺀 것을 말한다
    await app.exportMesh('stl', 'visible');
    expect(toasts().map(([t]) => t.includes(OFF))).toEqual([true]);
    // 축을 고르고 「모두 보이기」를 눌러도 못이 없는 까닭과 단추, 그 뒤 판을 숨긴다
    app.selectKey('0/3');
    app.showAll();
    app.setItemsVisible([app.doc!.scene.meshes[0]!.id], false);
    const btn = root.querySelector<HTMLButtonElement>('.toast .toast-act')!;
    expect(toasts()).toEqual([[OFF, '숨긴 형상도 보이기']]);
    btn.click();
    await settle();
    expect(drawn()).toEqual(['0 숨김', '30', '60', '90']);
    expect([app.doc!.hiddenShown, app.doc!.selKey, toasts(), tab(), asked.at(-1)!.hidden]).toEqual(['some', '0/3', [[ON, undefined]], [], true]);
    // 숨겨 두었던 못을 고르면 속성 탭에 되돌리는 단추(축에는 없다)
    app.selectKey('0/1');
    expect(tab()).toEqual(['다시 숨기기']);
    await app.exportMesh('stl', 'visible');
    expect(toasts().map(([t]) => t.includes('INVISIBILITY'))).toEqual([false]);
    // 곡면 품질
    const before = app.doc;
    app.setDisplay({ quality: 'fine' });
    await settle();
    expect(app.doc).not.toBe(before);
    expect([app.doc!.hiddenShown, drawn(), asked.at(-1)!.hidden]).toEqual(['some', ['0 숨김', '30', '60', '90'], true]);
    expect(toasts().map(([t]) => t.includes('다시 삼각화했습니다'))).toEqual([true]);
    // 같은 것을 또 부탁하면 다시 해석하지 않는다
    const n = asked.length;
    await app.showFileHidden(true);
    expect(asked.length).toBe(n);
    // 속성 탭 단추: 패널이 맨 위로 구르지 않고 누른 자리(초점도 새 단추로)
    const again = [...root.querySelectorAll<HTMLButtonElement>('.panel-body .btn')].find((b) => b.textContent === '다시 숨기기')!;
    const body = root.querySelector('.panel-body')!;
    again.focus();
    body.scrollTop = 186;
    again.click();
    await settle();
    expect([body.scrollTop, document.activeElement?.textContent]).toEqual([186, '숨긴 형상도 보이기']);
    expect([drawn(), app.doc!.hiddenShown, app.doc!.selKey, tab()]).toEqual([['0 숨김', '90'], undefined, '0/1', ['숨긴 형상도 보이기']]);
    expect(toasts()).toEqual([[OFF, undefined]]);
    // 새로 연 파일은 켠 것을 물려받지 않는다
    await app.showFileHidden(true);
    await open('b.stp', bytes());
    expect([drawn(), app.doc!.hiddenShown]).toEqual([['0', '90'], undefined]);
  });

  it('552차 켠 문서의 나무는 파일이 숨긴 부품 줄에 「숨김」 칩을 그대로 둔다 — 그린 줄이라 흐리지 않고 눈도 듣는다, 모두 숨긴 파일에는 없다', async () => {
    /** 나무 줄마다 [이름 · 자리, 칩, 줄 이름에 칩이 드는지, 흐린지, 눈을 누를 수 있는지] */
    const rows = async (): Promise<unknown[][]> => {
      app.togglePanel(true, false);
      (app as unknown as { panel: { setTab(t: string): void } }).panel.setTab('tree');
      await settle();
      return [...root.querySelectorAll<HTMLElement>('.tree-row')].map((r) => {
        const chip = r.querySelector('.dim-chip');
        const eye = r.querySelector<HTMLButtonElement>('.eye')!;
        return [r.querySelector('.tree-name')!.textContent, chip?.textContent ?? '', !!chip && r.getAttribute('aria-labelledby')!.split(' ').includes(chip.id), r.classList.contains('hidden-node'), !eye.disabled];
      });
    };
    await open('t.stp', bytes());
    const off = await rows();
    await app.showFileHidden(true);
    await settle();
    const on = await rows();
    // 숨긴 줄은 끈 때와 같은 줄이고, 켜면 흐리지 않으며 눈이 듣는다
    const marked = off.filter((r) => r[1]).map((r) => r[0]);
    expect(marked.length).toBeGreaterThan(0);
    expect(on.filter((r) => r[1]).map((r) => r[0])).toEqual(marked);
    expect(off.filter((r) => r[1])).toEqual(marked.map((n) => [n, '숨김', true, true, false]));
    expect(on.filter((r) => r[1])).toEqual(marked.map((n) => [n, '숨김', true, false, true]));
    expect(on.filter((r) => !r[1]).map((r) => r[0])).toEqual(off.filter((r) => !r[1]).map((r) => r[0]));
    // 눈으로 끄면 여느 줄처럼 흐려지고 칩은 그대로
    app.setItemsVisible(app.doc!.scene.meshes.filter((m) => /-h/.test(m.id)).map((m) => m.id), false);
    expect((await rows()).filter((r) => r[1])).toEqual(marked.map((n) => [n, '숨김', true, true, true]));
    await open('u.stp', bytes(true));
    expect((await rows()).filter((r) => r[1])).toEqual([]);
    toasts();
  });

  it('형상을 모두 숨긴 파일은 「그릴 형상을 찾지 못했다」 대신 숨긴 형상을 그대로 열고 그렇다고 알린다', async () => {
    const SAY = '파일이 형상을 모두 숨겨 두어(INVISIBILITY) 숨긴 형상까지 읽었습니다';
    await open('c.stp', bytes(true));
    expect([drawn(), app.doc!.hiddenShown, tab()]).toEqual([['0', '30', '60', '90'], 'all', []]);
    expect(toasts().map(([t]) => t.includes(SAY))).toContain(true);
    // 정보 탭 경고에도 남고, 곡면 품질을 바꿔도 그대로
    expect(app.doc!.scene.warnings![0]).toBe(SAY);
    app.setDisplay({ quality: 'normal' });
    await settle();
    expect([drawn().length, app.doc!.hiddenShown]).toEqual([4, 'all']);
  });
});
