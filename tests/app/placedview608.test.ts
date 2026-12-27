// @vitest-environment jsdom
/**
 * 608차: 큰 조립은 낮은 한도(client.ts placeLimit)에서 먼저 멈춘다. 실제 앱(jsdom)에서 모두 몇 자리 가운데 몇 자리인지와 「모두 놓기」가 뜨는지, 수를 내는 패널 · 대화 상자 ·
 * 저장하는 파일이 빠진 부품이 있다고 함께 말하는지, 모두 놓으면 그 말이 없어지고 고른 것이 이어지는지 본다. 워커에 넘어가는 한도만 작은 값으로 바꿔 작은 조립으로 본다.
 * ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 마감 안 DOM 조용함뿐. 18번: 파일 끝에 전역 · 가짜를 되돌린다.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { StepApp } from '../../src/app/app';
import { placeLimit } from '../../src/app/client';
import { closeDialog } from '../../src/app/dialog';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { packSceneNormals } from '../../src/app/normals';
import { PARTIAL, paperName } from '../../src/app/placed';
import { showQuote } from '../../src/app/projectmenu';
import type { ParseOptions } from '../../src/app/protocol';
import { cube, StepText } from '../stepText';
import { fake2d, fakeGL } from './fakeview';
import { fastApp } from './idle';

/** 앱이 넘긴 한도 대신: 작은 조립으로 한도에 닿게 */
const SMALL = 20;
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
          void parseStepFile(m.name!, m.bytes!, () => {}, m.options!.placements ? { ...m.options, placements: SMALL } : m.options).then(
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
let fast: ReturnType<typeof fastApp>;
/** 앱이 할 일이 없을 때까지(idle.ts) */
const settle = (): Promise<void> => fast.settle();


/** 내려받은 이름과 그 바이트 */
const saves: string[] = [];
const blobs: Blob[] = [];

/** 부품 셋을 담은 하위 조립 넷: 자리는 뿌리 1 + 4 × (1 + 3) = 17 */
function bytes(): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const part = w.product('판', [cube(w, 5).solid], ctx);
  const sub = w.product('묶음', [], ctx, 'SHAPE_REPRESENTATION');
  for (let i = 0; i < 3; i++) w.place(sub, part, w.ax2([i * 10, 0, 0]), `판-${i + 1}`);
  const root = w.product('조립', [], ctx, 'SHAPE_REPRESENTATION');
  for (let i = 0; i < 4; i++) w.place(root, sub, w.ax2([0, i * 10, 0]), `묶음-${i + 1}`);
  return w.bytes();
}

describe('608차 실제 앱: 조립 자리를 다 놓지 못한 문서', () => {
  let root: HTMLElement;
  let app: StepApp;
  let unlocalize: (() => void) | null = null;
  const saved = { worker: g.Worker, getContext: HTMLCanvasElement.prototype.getContext, rect: Element.prototype.getBoundingClientRect, ro: g.ResizeObserver, mm: g.matchMedia, buf: Blob.prototype.arrayBuffer, click: HTMLAnchorElement.prototype.click, url: URL.createObjectURL, revoke: URL.revokeObjectURL };

  beforeAll(async () => {
    fast = fastApp();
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
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement): void {
      saves.push(this.download);
    };
    URL.createObjectURL = (b) => (blobs.push(b as Blob), 'blob:fake');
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
    fast.restore();
  });

  /** 떠 있는 알림의 글(본 것은 치운다) */
  const toasts = (): string[] => [...root.querySelectorAll('.toast')].map((t) => (t.remove(), t.children[1]!.textContent!));
  const bar = (): HTMLElement | null => root.querySelector('.placed-bar');
  const first = (tab: string): string | undefined => {
    app.togglePanel(true, false);
    (app as unknown as { panel: { setTab(t: string): void } }).panel.setTab(tab);
    return root.querySelector('.panel-body > .placed-line')?.textContent ?? undefined;
  };
  const csv = async (): Promise<[string, string]> => {
    await app.saveBomCsv();
    return [saves.at(-1)!, new TextDecoder().decode(await blobs.at(-1)!.arrayBuffer())];
  };

  it('기기에 맞춘 한도로 열고, 띠 · 패널 · 상자 · 저장하는 파일이 빠진 부품이 있다고 말한다', async () => {
    expect(await app.openFile(new File([bytes() as BlobPart], 'a.stp'))).toBe(true);
    await settle();
    expect(asked.at(-1)!.placements).toBe(100_000);
    const n = app.doc!.scene.meshes.length;
    expect(n).toBeGreaterThan(2);
    expect(n).toBeLessThan(12);
    const line = '조립 자리 17개 가운데 앞의 8개만 놓았습니다.';
    expect([bar()!.querySelector('.placed-text')!.textContent, bar()!.querySelector('.mb-btn')!.textContent, toasts()]).toEqual([line, '모두 놓기', []]);
    expect([first('tree'), first('props'), first('info')]).toEqual([PARTIAL, PARTIAL, `${line}모두 놓기`]);
    const [name, text] = await csv();
    expect([name, text.endsWith(`\r\n"${PARTIAL}"\r\n`), toasts().some((t) => t.includes(PARTIAL))]).toEqual(['a-partial-parts.csv', true, true]);
    await app.exportMesh('stl', 'visible');
    expect([saves.at(-1), toasts().some((t) => t.includes(PARTIAL))]).toEqual(['a-partial.stl', true]);
    await showQuote(app as unknown as Parameters<typeof showQuote>[0]);
    expect(document.querySelector('dialog .dlg-note')?.textContent).toBe(PARTIAL);
    closeDialog();
    expect(paperName(app.doc!)).toBe('a.stp (빠진 부품 있음)');
    // 띠를 거둬도 정보 탭에 단추가 남는다
    bar()!.querySelector<HTMLElement>('.icon-btn')!.click();
    expect([bar(), first('info')]).toEqual([null, `${line}모두 놓기`]);
  });

  it('「모두 놓기」는 같은 파일을 해석기의 한도까지 다시 읽어 고른 것을 잇고, 곡면 품질을 바꿔도 모두 놓은 채다', async () => {
    app.selectKey('0/0/1');
    root.querySelector<HTMLElement>('.placed-line button')!.click();
    await settle();
    expect([asked.at(-1)!.placements, app.doc!.scene.meshes.length, app.doc!.selKey, bar(), first('tree'), toasts()]).toEqual([undefined, 12, '0/0/1', null, undefined, ['남은 조립 자리도 놓았습니다.']]);
    const [name, text] = await csv();
    expect([name, text.includes(PARTIAL)]).toEqual(['a-parts.csv', false]);
    closeDialog();
    app.setDisplay({ quality: 'fine' });
    await settle();
    expect([asked.at(-1)!.placements, app.doc!.scene.meshes.length]).toEqual([undefined, 12]);
  });

  it('메모리가 4 GB 이하이거나 모르는 손가락 기기는 5만 자리', () => {
    const was = g.matchMedia;
    const at = (deviceMemory: number | undefined, coarse: boolean): number => {
      Object.defineProperty(navigator, 'deviceMemory', { value: deviceMemory, configurable: true });
      g.matchMedia = (q: string) => ({ media: q, matches: coarse });
      return placeLimit();
    };
    expect([at(8, true), at(undefined, false), at(4, false), at(undefined, true)]).toEqual([100_000, 100_000, 50_000, 50_000]);
    Reflect.deleteProperty(navigator, 'deviceMemory');
    g.matchMedia = was;
  });
});
