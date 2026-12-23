// @vitest-environment jsdom
/**
 * 559차: 실제 앱(jsdom)에서 — 켜 둔 단면의 윤곽 DXF 저장(단면 막대 단추 · 내보내기 메뉴), 숨긴 부품 · 분해 보기 · 뒤집기, 저장하지 않는 까닭, 곡면 정의를 다 받은 뒤에 저장하기.
 * ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 마감 안 DOM 조용함뿐. 18번: 파일 끝에 전역 · 가짜를 되돌린다.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { translate } from '../../site/i18n.mjs';
import { StepApp } from '../../src/app/app';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { packSceneNormals } from '../../src/app/normals';
import { packFaceSurfaces } from '../../src/facesurf';
import type { FaceSurfaceSet } from '../../src/scene';
import { loopsOf, readDxf } from '../dxfread';
import { drilled } from '../holeText';
import { arched, pts, revolve } from '../solids';
import { StepText } from '../stepText';
import { fake2d, fakeGL } from './fakeview';

/** 곡면 정의를 보내는 때(null이면 바로) */
let hold: Promise<void> | null = null;
/** 해석 워커 대신(같은 함수) */
class FakeWorker {
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror = null;
  onmessageerror = null;
  private gone = false;
  private set: FaceSurfaceSet | null = null;
  postMessage(m: { id: number; type: string; name?: string; bytes?: ArrayBuffer; options?: object }): void {
    const say = (data: unknown): void => void (!this.gone && this.onmessage?.({ data }));
    if (m.type === 'parse')
      setTimeout(
        () =>
          void parseStepFile(m.name!, m.bytes!, () => {}, m.options, () => {}, (set) => void (this.set = set)).then((result) => {
            packSceneNormals(result.scene);
            say({ id: m.id, type: 'done', result });
          }),
        0,
      );
    else if (m.type === 'surfaces') void (hold ?? Promise.resolve()).then(() => say({ id: m.id, type: 'surfaces', data: this.set && packFaceSurfaces(this.set) }));
    else if (m.type === 'props') setTimeout(() => say({ id: m.id, type: 'props', results: [], done: 0, total: 0, finished: true, timedOut: 0, ms: 0 }), 0);
  }
  terminate(): void {
    this.gone = true;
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
const saves: string[] = [];
const blobs: Blob[] = [];
const plain = (s: string | null | undefined): string => (s ?? '').replace(/[\u2068\u2069]/g, '');

/** 판(40 × 30 × 5, Ø8 관통 구멍) · 관(Ø20 · 안 Ø14 · 높이 30) · 포물선 지붕(20 × 20 · 높이 30) */
function doc(): Uint8Array {
  const w = new StepText();
  const c = w.context();
  const at = [0, 80, 120].map((x) => w.ax2([x, 0, 0]));
  const root = w.product('조립', at, c, 'SHAPE_REPRESENTATION');
  const plate = w.product('판', [drilled(w, [40, 30, 5], [[20, 15, pts([4, 5], [4, 0])]])], c);
  const tube = w.product('관', [revolve(w, pts([7, 0], [10, 0], [10, 30], [7, 30]))], c);
  const roof = w.product('지붕', [arched(w, 30)], c);
  [plate, tube, roof].forEach((p, i) => w.place(root, p, at[i]!, `자리-${i + 1}`));
  return w.bytes();
}

describe('559차 실제 앱: 단면 윤곽 DXF', () => {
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
    await import('../../src/facesurf');
    g.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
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
    await open(doc());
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

  const open = async (b: Uint8Array): Promise<void> => {
    expect(await app.openFile(new File([b as BlobPart], 'a.stp'))).toBe(true);
    app.togglePanel(true);
    await settle();
  };
  const toasts = (): string[] => [...document.querySelectorAll('.toast')].map((x) => plain(x.textContent));
  const button = (): HTMLButtonElement => document.querySelector<HTMLButtonElement>('.section-dxf')!;
  const menu = () => app.exportItems().find((x) => x.label === '단면 윤곽 DXF로 저장')!;
  /** 부르고 저장이나 까닭 알림이 하나 더 나올 때까지 */
  const run = async (go: () => void): Promise<void> => {
    const n = [saves.length, toasts().length];
    const last = toasts().at(-1);
    go();
    await vi.waitFor(() => expect(saves.length > n[0]! || toasts().length !== n[1] || toasts().at(-1) !== last).toBe(true), { timeout: 10_000 });
    await settle();
  };
  const file = async () => {
    const text = new TextDecoder().decode(await blobs.at(-1)!.arrayBuffer());
    return { text, dxf: readDxf(text.replace(/^999\r\n.*\r\n/, '')) };
  };
  const cutZ = (z: number): void => {
    app.setSectionAxis('z');
    app.viewerRef!.setSectionPosition(z, { world: true });
  };

  it('단면을 켜기 전에는 메뉴가 꺼져 있고 막대가 없다. 켜면 막대 단추로, 곡면 정의를 다 받은 뒤에 저장한다', async () => {
    expect(menu().disabled).toBe(true);
    expect(document.querySelector<HTMLElement>('.section-bar')!.hidden).toBe(true);
    await app.saveSectionDxf();
    expect(saves).toEqual([]);
    cutZ(3);
    await settle();
    expect(menu().disabled).toBe(false);
    expect([button().textContent, button().getAttribute('aria-label'), button().title]).toEqual(['DXF', '단면 윤곽 DXF로 저장', '자른 자리의 윤곽을 실제 크기 DXF로 저장']);
    let free = (): void => {};
    hold = new Promise((r) => (free = r));
    button().click();
    await settle();
    expect(saves).toEqual([]);
    await run(free);
    hold = null;
    expect(saves).toEqual(['a-section.dxf']);
    expect(blobs[0]!.type).toBe('image/vnd.dxf');
    const { text, dxf } = await file();
    expect(dxf.entities.map((e) => `${e.layer} ${e.type}`).sort()).toEqual(['HOLES CIRCLE', 'HOLES CIRCLE', 'OUTLINE CIRCLE', 'OUTLINE LINE', 'OUTLINE LINE', 'OUTLINE LINE', 'OUTLINE LWPOLYLINE', 'OUTLINE SPLINE']);
    expect(loopsOf(dxf.entities).map((l) => l.area).sort((a, b) => b - a)).toEqual([expect.closeTo(1200, 6), expect.closeTo(200 + 400 / 3, 0), ...[100, 49, 16].map((v) => expect.closeTo(v * Math.PI, 5))]);
    // 부품 셋의 자리(판 0 ~ 40 · 관 70 ~ 90 · 지붕 120 ~ 140)가 그대로다
    expect(toasts().at(-1)).toContain('단면 윤곽을 DXF로 저장했습니다: 부품 3개 · 바깥 윤곽 3개 · 구멍 2개 · 크기 140 × 40 mm.');
    const said = /곡선 1개는 원이나 타원이 아니어서 3차 스플라인으로 적었습니다\(곡선과의 차이 ([\d.]+) mm 이하\)/.exec(toasts().at(-1)!);
    expect(Number(said![1])).toBeLessThanOrEqual(0.01);
    expect(text).toMatch(/^999\r\nOpenCAD STEP section: 1 curve\(s\) written as cubic splines/);
  });

  it('숨긴 부품은 담지 않고, 뒤집으면 아래에서 올려다본 모양, 분해 보기면 조립 자리라고 말한다', async () => {
    const id = (i: number): string => app.doc!.scene.meshes[i]!.id;
    app.viewerRef!.setItemVisible(id(2), false);
    await run(() => menu().run!());
    expect(toasts().at(-1)).toContain('부품 2개 · 바깥 윤곽 2개 · 구멍 2개 · 크기 90 × 40 mm.');
    const first = (await file()).dxf;
    const at = (x: typeof first): number[][] => x.entities.filter((e) => e.type === 'CIRCLE').map((e) => [e.c.get(10)![0]!, e.c.get(20)![0]!]).sort((a, b) => a[0]! - b[0]!);
    const near = (...v: number[][]) => v.map((q) => q.map((x) => expect.closeTo(x, 6)));
    // 판의 구멍은 (20, 15), 관의 가운데는 (80, 0) — 왼쪽 아래가 (0, -10)
    expect(at(first)).toEqual(near([20, 25], [80, 10], [80, 10]));
    app.viewerRef!.flipSection();
    await run(() => button().click());
    // 아래에서 올려다보면 위아래가 바뀐다(오른쪽은 그대로 +X)
    expect(at((await file()).dxf)).toEqual(near([20, 15], [80, 30], [80, 30]));
    app.setExplode(0.5);
    await settle();
    await run(() => button().click());
    expect(toasts().at(-1)).toContain('분해해 벌린 자리가 아니라 원래 조립 자리로 담았습니다.');
    app.setExplode(0);
    await settle();
  });

  it('지나는 부품이 없거나 모두 숨겨져 있으면 파일 없이 까닭을 말한다', async () => {
    const n = saves.length;
    app.viewerRef!.setItemVisible(app.doc!.scene.meshes[1]!.id, false);
    cutZ(20);
    await run(() => button().click());
    expect(toasts().at(-1)).toContain('단면이 지나는 부품이 모두 숨겨져 있어 저장하지 않았습니다. 부품을 보이게 하고 다시 저장하십시오.');
    app.viewerRef!.setSectionPosition(200, { world: true });
    await run(() => button().click());
    expect(toasts().at(-1)).toContain('단면이 지나는 부품이 없어 저장하지 않았습니다. 단면 위치를 부품 안으로 옮기십시오.');
    expect(saves).toHaveLength(n);
  });

  it('새 화면 글은 네 언어로 모두 옮겨진다', () => {
    const texts = [
      '단면 윤곽을 DXF로 저장했습니다: 부품 2개 · 바깥 윤곽 3개 · 구멍 4개 · 크기 100 × 60 mm.',
      '곡선 2개는 원이나 타원이 아니어서 꺾은선으로 적었습니다(곡선과의 차이 0.01 mm 이하).',
      '곡선 3개는 원이나 타원이 아니어서 3차 스플라인으로 적었습니다(곡선과의 차이 0.0011 mm 이하).',
      '윤곽 1개는 닫히지 않습니다. 파일의 면이 그 자리에서 이어져 있지 않습니다.',
      '단면이 지나는 부품이 모두 숨겨져 있어 저장하지 않았습니다. 부품을 보이게 하고 다시 저장하십시오.',
      '단면이 지나는 부품이 없어 저장하지 않았습니다. 단면 위치를 부품 안으로 옮기십시오.',
      '단면 윤곽 DXF로 저장', '자른 자리의 윤곽을 실제 크기 DXF로 저장', '켜 둔 단면이 자른 자리의 바깥 윤곽과 구멍을 실제 크기 2D 도면으로 저장합니다. 보이는 부품만 담습니다.',
    ];
    for (const lang of ['en', 'de', 'ja', 'zh-CN']) {
      for (const t of texts) expect.soft(translate(t, lang), `${lang}: ${t}`).not.toMatch(/[가-힣]/);
      // 눈에 보이는 이름표가 이름에 들어 있다(WCAG 2.5.3)
      expect.soft(translate('단면 윤곽 DXF로 저장', lang)).toContain('DXF');
    }
    expect(translate('단면 윤곽을 DXF로 저장했습니다: 부품 2개 · 바깥 윤곽 3개 · 구멍 4개 · 크기 100 × 60 mm.', 'en')).toBe('Section outline saved as DXF. Parts: 2 · outer outlines: 3 · holes: 4 · size 100 × 60 mm.');
  });
});
