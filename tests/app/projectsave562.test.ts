// @vitest-environment jsdom
/**
 * 562차: 실제 앱(jsdom)에서 — 투영도 DXF 저장(내보내기 메뉴의 하위 메뉴), 숨긴 부품 · 켜 둔 단면 · 분해 보기, 오래 걸릴 때의 알림과 「멈추기」, 실패
 * 563차: 중심선 · 전체 치수를 켜고 끄기, 켜 둔 단면의 단면도.
 * 564차: 구멍 표 · 꼬리표를 켜고 끄기, 알림의 문장마다 한 줄.
 * 565차: 용지와 축척을 고르는 PDF 대화 상자 — 고른 것을 기억하고 DXF 메뉴와 나눠 쓴다.
 * ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 마감 안 DOM 조용함뿐. 18번: 파일 끝에 전역 · 가짜를 되돌린다.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { translate } from '../../site/i18n.mjs';
import { StepApp } from '../../src/app/app';
import { screenLanguage, setScreenLanguage } from '../../src/app/display';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import type { ProjectRequest } from '../../src/app/projectdxf';
import { drawProjection } from '../../src/app/projectpdf';
import { packSceneNormals } from '../../src/app/normals';
import { projectNote } from '../../src/app/projectrun';
import { assembling } from '../../src/app/steppdf';
import { packFaceSurfaces } from '../../src/facesurf';
import type { FaceSurfaceSet } from '../../src/scene';
import { readDxf } from '../dxfread';
import { listOf } from '../partcheck';
import { urn } from '../projectcheck';
import { drilled } from '../holeText';
import { isText, readPdf } from '../pdfread';
import { extrude, FreeText, pts, rect } from '../solids';
import { StepText } from '../stepText';
import { fake2d, fakeGL } from './fakeview';
import { fastApp } from './idle';

/** 투영도 워커가 답하는 꼴: 바로 · 풀어 줄 때까지 잡음 · 오류 · 워커 파일을 받지 못함 · 말없이 죽음 */
let answer: 'now' | 'hold' | 'error' | 'gone' | 'dead' = 'now';
/** 잡아 둔 워커마다 이어 갈 일 */
let held: { w: FakeWorker; go: () => void }[] = [];
let drawn = 0;
/** 구조화 복제처럼: 원형은 잃고 같은 객체를 함께 가리키는 것은 지킨다(jsdom의 structuredClone은 형식 배열이 다른 창의 것이라 instanceof가 틀린다) */
function sent<T>(v: T, seen = new Map<unknown, unknown>()): T {
  if (typeof v !== 'object' || v === null) return v;
  let out = seen.get(v);
  if (out) return out as T;
  seen.set(v, (out = ArrayBuffer.isView(v) ? (v as unknown as Float32Array).slice() : Array.isArray(v) ? [] : {}));
  if (!ArrayBuffer.isView(v)) for (const k of Object.keys(v)) (out as Record<string, unknown>)[k] = sent((v as Record<string, unknown>)[k], seen);
  return out as T;
}
/** 해석 워커 · 투영도 워커 대신(같은 함수) */
class FakeWorker {
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: Event) => void) | null = null;
  onmessageerror = null;
  gone = false;
  private set: FaceSurfaceSet | null = null;
  constructor(
    readonly url: URL | string,
    readonly opt?: { name?: string },
  ) {}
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
    else if (m.type === 'project') {
      drawn++;
      const req = sent(m) as unknown as ProjectRequest;
      const go = (): void => say({ id: m.id, type: 'project', result: req.order ? assembling(req, req.sheet!).draw() : drawProjection(req) });
      if (answer === 'hold') {
        held.push({ w: this, go });
        say({ id: m.id, type: 'progress', done: 3, total: 10 });
      } else if (answer === 'now') setTimeout(go, 0);
      else setTimeout(() => (answer === 'error' ? say({ id: m.id, type: 'error', message: 'boom' }) : answer === 'gone' ? this.onerror?.(new Event('error')) : say({ id: 0, type: 'error', message: '' })), 0);
    } else if (m.type === 'surfaces') setTimeout(() => say({ id: m.id, type: 'surfaces', data: this.set && sent(packFaceSurfaces(this.set)) }), 0);
    else if (m.type === 'props') setTimeout(() => say({ id: m.id, type: 'props', results: [], done: 0, total: 0, finished: true, timedOut: 0, ms: 0 }), 0);
  }
  terminate(): void {
    this.gone = true;
  }
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;
/** 앱이 할 일이 없을 때까지(564차 — idle.ts). beforeAll이 넣는다 */
let fast: ReturnType<typeof fastApp>;
const settle = (): Promise<void> => fast.settle();
const saves: string[] = [];
const blobs: Blob[] = [];
const plain = (s: string | null | undefined): string => (s ?? '').replace(/[\u2068\u2069]/g, '');

/** 판(40 × 30 × 5) 뒤(+Y)에 네모(20 × 10 × 20), 그 옆에 옆면이 자유 곡면인 병(반지름 10 → 6, 높이 25) */
function doc(): Uint8Array {
  const w = new StepText();
  const c = w.context();
  const at = ([[0, 0, 0], [0, 40, 0], [70, 20, 0]] as const).map((o) => w.ax2([...o]));
  const root = w.product('조립', at, c, 'SHAPE_REPRESENTATION');
  const plate = w.product('판', [extrude(w, [rect(0, 0, 40, 30)], 0, 5)], c);
  const post = w.product('기둥', [extrude(w, [rect(10, 0, 30, 10)], 0, 20)], c);
  const jar = w.product('병', [urn(w, [10, 12, 6], 25)], c);
  [plate, post, jar].forEach((p, i) => w.place(root, p, at[i]!, `자리-${i + 1}`));
  return w.bytes();
}

/** 구멍 난 판(60 × 40 × 10): 위에서 지름 8 관통 둘 · 지름 5 깊이 8 막힘. 그 아래에 세워 둔 옆판은 구멍이 X를 본다 */
function drilledPlate(): Uint8Array {
  const w = new FreeText();
  const c = w.context();
  const at = [w.ax2([0, 0, 0]), w.ax2([0, 5, -30], [1, 0, 0], [0, 1, 0])];
  const root = w.product('조립', at, c, 'SHAPE_REPRESENTATION');
  const plate = w.product('판', [drilled(w, [60, 40, 10], [[10, 10, pts([4, 10], [4, 0])], [50, 10, pts([4, 10], [4, 0])], [30, 30, pts([2.5, 10], [2.5, 2], [0, 2])]])], c);
  const side = w.product('옆판', [drilled(w, [20, 10, 6], [[10, 5, pts([1.5, 6], [1.5, 0])]])], c);
  [plate, side].forEach((p, i) => w.place(root, p, at[i]!, `자리-${i + 1}`));
  return w.bytes();
}

/** 판(40 × 30 × 5) 위에 얹은 네모(20 × 10 × 8) */
function stacked(): Uint8Array {
  const w = new StepText();
  const c = w.context();
  const at = [w.ax2([0, 0, 0]), w.ax2([0, 0, 5])];
  const root = w.product('조립', at, c, 'SHAPE_REPRESENTATION');
  const list = [w.product('판', [extrude(w, [rect(0, 0, 40, 30)], 0, 5)], c), w.product('네모', [extrude(w, [rect(10, 10, 30, 20)], 0, 8)], c)];
  list.forEach((p, i) => w.place(root, p, at[i]!, `자리-${i + 1}`));
  return w.bytes();
}

describe('562차 실제 앱: 투영도 DXF', () => {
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
    fast.restore();
  });

  const open = async (b: Uint8Array): Promise<void> => {
    expect(await app.openFile(new File([b as BlobPart], 'a.stp'))).toBe(true);
    app.togglePanel(true);
    await settle();
  };
  const toasts = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('.toast')];
  const texts = (): string[] => toasts().map((x) => plain(x.textContent));
  const stopper = (): HTMLButtonElement | undefined => toasts().flatMap((t) => [...t.querySelectorAll<HTMLButtonElement>('.toast-act')]).find((b) => b.textContent === '멈추기');
  const anchor = (): HTMLButtonElement => document.querySelector<HTMLButtonElement>('.toolbar [data-tool=image]')!;
  const items = (): HTMLButtonElement[] => [...document.querySelectorAll<HTMLButtonElement>('.menu .menu-item')];
  const name = (b: Element): string => plain(b.querySelector('.menu-label')?.textContent ?? b.textContent);
  /** 도구 막대 「내보내기」 → 「투영도 DXF로 저장…」 */
  const menu = async (): Promise<void> => {
    anchor().click();
    items().find((b) => name(b).includes('투영도 DXF로 저장…'))!.click();
    await settle();
  };
  /** 그 메뉴의 항목 */
  const pick = async (label: string): Promise<void> => {
    await menu();
    items().find((b) => name(b).includes(label))!.click();
  };
  /** 부르고 저장이나 까닭 알림이 하나 더 나올 때까지 */
  const run = async (go: () => unknown): Promise<void> => {
    const n = [saves.length, drawn];
    const last = toasts().at(-1);
    void go();
    await vi.waitFor(() => expect(saves.length > n[0]! || (toasts().at(-1) !== last && !stopper())).toBe(true), { timeout: 10_000 });
    await settle();
  };
  const file = async () => {
    const text = new TextDecoder().decode(await blobs.at(-1)!.arrayBuffer());
    return { text, dxf: readDxf(text.replace(/^999\r\n.*\r\n/, '')) };
  };
  const id = (i: number): string => app.doc!.scene.meshes[i]!.id;

  it('내보내기 메뉴의 하위 메뉴에서 지금 보는 방향 · 제3각법 · 제1각법을 고른다', async () => {
    anchor().click();
    expect(items().map(name)).toContain('투영도 DXF로 저장…');
    items().find((b) => name(b) === '투영도 DXF로 저장…')!.click();
    await settle();
    expect(document.querySelector('.menu')!.getAttribute('aria-label')).toBe('투영도 DXF로 저장');
    expect(items().map(name)).toEqual(['중심선·전체 치수 넣기', '구멍 표·꼬리표 넣기', '부품 번호·부품표 넣기', '도면에 넣을 단면…', '지금 보는 방향', '지금 보는 방향 — 분해한 자리로', '앞·위·오른쪽 — 제3각법', '앞·위·오른쪽 — 제1각법', '켜 둔 단면의 단면도']);
    // 처음에는 켜져 있다. 끄면 메뉴가 그 자리에 다시 열리고 초점도 그 항목이다. 켜 둔 단면과 벌린 부품이 없어 단면도와 분해도(580차)는 흐리다
    const state = () => items().map((b) => [b.getAttribute('role'), b.getAttribute('aria-checked'), b.disabled, b === document.activeElement]);
    const rest = [false, false, true, false, false, true].map((off) => ['menuitem', null, off, false]);
    const flip = (on: [boolean, boolean, boolean], focus: 0 | 1 | 2) => [...on.map((v, i) => ['menuitemcheckbox', String(v), false, i === focus]), ...rest];
    expect(state()).toEqual(flip([true, true, true], 0));
    items()[1]!.click();
    await settle();
    expect(state()).toEqual(flip([true, false, true], 1));
    items()[1]!.click();
    await settle();
    expect(state()).toEqual(flip([true, true, true], 1));
    items()[0]!.click();
    await settle();
    expect(document.querySelector('.menu')!.getAttribute('aria-label')).toBe('투영도 DXF로 저장');
    expect(state()).toEqual(flip([false, true, true], 0));
    // 579차: 부품 번호와 부품표는 아래의 제 시험에서만 켠다
    items()[2]!.click();
    await settle();
    expect(state()).toEqual(flip([false, true, false], 2));
    expect(drawn).toBe(0);
    void app.viewerRef!.setView('front', false);
    await run(() => items()[4]!.click());
    expect(saves).toEqual(['a-view.dxf']);
    expect(blobs[0]!.type).toBe('image/vnd.dxf');
    expect(texts().at(-1)).toContain('투영도를 DXF로 저장했습니다: 부품 3개 · 보이는 선 ');
    const { text, dxf } = await file();
    // 판 뒤의 기둥은 판(높이 5) 위로 나온 데만 보인다. 병은 가로 60 밖에서 가장 넓다
    const at = dxf.entities.filter((e) => e.type === 'LINE').map((e) => `${e.layer[0]} ${e.at.map((p) => p.map((v) => Number(v.toFixed(3))).join()).sort().join(' → ')}`);
    for (const x of ['H 10,0 → 10,5', 'H 30,0 → 30,5', 'V 10,20 → 10,5', 'V 30,20 → 30,5', 'V 10,20 → 30,20', 'V 0,5 → 40,5', 'V 60,0 → 80,0', 'V 64,25 → 76,25']) expect.soft(at).toContain(x);
    // 병의 옆 윤곽선은 곡면 정의로 구한다: 삼각형의 현이면 높이마다의 반지름에서 0.01보다 벗어난다
    const side = dxf.entities.filter((e) => e.type === 'SPLINE');
    expect(side).toHaveLength(2);
    const rad = (t: number): number => (1 - t) ** 2 * 10 + 2 * t * (1 - t) * 12 + t * t * 6;
    for (const e of side) expect(e.at.reduce((v, [x, y]) => Math.max(v, Math.abs(Math.abs(x - 70) - rad(y / 25))), 0)).toBeLessThan(1.1e-3);
    expect(text).toMatch(/^999\r\nOpenCAD STEP projection: one view/);
  });

  it('563차: 켜면 도면층 둘에 중심선과 치수를 더하고 알림이 그 수와 방향을 말한다. 끄면 없다', async () => {
    expect(texts().at(-1)).not.toContain('전체 치수');
    expect((await file()).dxf.layers).toEqual(['0', 'VISIBLE', 'TANGENT', 'HIDDEN']);
    await menu();
    items()[0]!.click();
    await settle();
    await run(() => items()[4]!.click());
    // 병 하나만 둥글다: 앞에서 본 그림에는 축을 따라 하나
    expect(texts().at(-1)).toContain('크기 80.5 × 25 mm. 중심선 1개와 전체 치수 2개를 넣었습니다. 이 방향에서 정면으로 보이는 구멍이 없어 구멍 표를 넣지 않았습니다.');
    const { dxf } = await file();
    expect([dxf.layers.slice(-2), dxf.dims.length, dxf.entities.filter((e) => e.layer === 'CENTER').length]).toEqual([['CENTER', 'DIMENSIONS'], 2, 1]);
    void app.viewerRef!.setView('swIso', false);
    await run(() => pick('지금 보는 방향'));
    expect(texts().at(-1)).toContain('전체 치수 2개를 넣었습니다. 이 방향에서 그을 중심선은 없습니다. 그림의 가로·세로가 축과 나란하지 않아 전체 치수는 부품이 아니라 이 그림의 크기입니다.');
    // 축을 따라 보아도 화면을 돌렸으면 그림의 크기다. 90°는 부품의 크기다
    void app.viewerRef!.setView('top', false);
    for (const [turn, note] of [[Math.PI / 6, true], [Math.PI / 2, false]] as const) {
      const cam = app.viewerRef!.getCamera();
      app.viewerRef!.setCamera({ ...cam, yaw: turn });
      await run(() => app.saveProjection('view'));
      expect(texts().at(-1)!.includes('축과 나란하지 않아')).toBe(note);
    }
    void app.viewerRef!.setView('front', false);
  });

  it('563차: 켜 둔 단면의 단면도는 화면에 남은 쪽을 정면으로 그리고, 단면을 뒤집으면 반대쪽을 그린다', async () => {
    app.setSectionAxis('z');
    app.viewerRef!.setSectionPosition(3, { world: true });
    await settle();
    await run(() => pick('켜 둔 단면의 단면도'));
    expect(saves.at(-1)).toBe('a-section-view.dxf');
    // 판 · 기둥 · 병이 모두 잘린다. 병은 바닥에서 넓어지므로 자른 자리 아래로는 가려지고, 뒤에 보이는 선이 없다
    expect(texts().at(-1)).toMatch(/단면도를 DXF로 저장했습니다: 자른 부품 3개 · 자른 윤곽 3개 · 구멍 0개 · 뒤에 보이는 선 0개 · 크기 80(\.\d+)? × 50(\.\d+)? mm\. /);
    expect(texts().at(-1)).not.toContain('단면은 보기만 자르므로');
    const cut = (await file()).dxf;
    expect(cut.layers).toEqual(['0', 'VISIBLE', 'TANGENT', 'SECTION', 'CENTER', 'DIMENSIONS']);
    expect(cut.entities.filter((e) => e.layer === 'SECTION').map((e) => e.type).sort()).toEqual(['CIRCLE', 'LWPOLYLINE', 'LWPOLYLINE']);
    app.viewerRef!.flipSection();
    await settle();
    await run(() => pick('켜 둔 단면의 단면도'));
    // 위쪽을 아래에서 보면 병의 가장 넓은 자리(높이 8쯤)가 자른 자리 바깥으로 보인다
    expect(texts().at(-1)).toContain('자른 부품 3개 · 자른 윤곽 3개 · 구멍 0개 · 뒤에 보이는 선 1개');
    app.viewerRef!.setSectionPosition(-40, { world: true });
    app.setSectionAxis(null);
    await settle();
    const n = [saves.length, drawn];
    await app.saveProjection('section');
    expect([saves.length, drawn]).toEqual(n);
  });

  it('숨긴 부품은 그리지도 가리지도 않고, 켜 둔 단면과 분해 보기는 따르지 않는다고 말한다', async () => {
    app.viewerRef!.setItemVisible(id(0), false);
    app.viewerRef!.setItemVisible(id(2), false);
    app.setSectionAxis('z');
    app.viewerRef!.setSectionPosition(3, { world: true });
    app.setExplode(0.5);
    await settle();
    await run(() => pick('지금 보는 방향'));
    expect(texts().at(-1)).toContain('부품 1개 · 보이는 선 4개 · 숨은 선 0개 · 크기 20 × 20 mm. ');
    expect(texts().at(-1)).toContain('단면은 보기만 자르므로 자르지 않은 온전한 부품을 담았습니다.');
    expect(texts().at(-1)).toContain('분해해 벌린 자리가 아니라 원래 조립 자리로 담았습니다.');
    app.setExplode(0);
    app.setSectionAxis(null);
    app.viewerRef!.setItemVisible(id(1), false);
    await settle();
    const n = [saves.length, drawn];
    await run(() => app.saveProjection('third'));
    expect(texts().at(-1)).toContain('내보낼 형상이 없습니다(보이는 메시가 없음).');
    expect([saves.length, drawn]).toEqual(n);
    [0, 1, 2].forEach((i) => app.viewerRef!.setItemVisible(id(i), true));
    await run(() => pick('제3각법'));
    expect(saves.at(-1)).toBe('a-3views.dxf');
    expect(texts().at(-1)).toContain('크기는 앞·위·오른쪽에서 본 세 그림을 제3각법으로 놓은 전체입니다.');
    await run(() => pick('제1각법'));
    expect(texts().at(-1)).toContain('제1각법');
  });

  it('580차: 벌린 자리 그대로 지금 보는 방향을 DXF와 PDF로 저장한다. 자리는 누른 때의 것이고, 분해를 끄면 고를 수 없다', async () => {
    const n = drawn;
    app.setExplode(0);
    await app.saveProjection('apart');
    expect(drawn).toBe(n);
    app.setExplode(1);
    await settle();
    void app.viewerRef!.setView('front', false);
    // 누른 뒤에 접어도 누른 때의 자리로 그린다
    await run(() => {
      const p = app.saveProjection('apart');
      app.setExplode(0);
      return p;
    });
    expect(saves.at(-1)).toBe('a-exploded.dxf');
    expect(texts().at(-1)).toMatch(/분해도를 DXF로 저장했습니다: 부품 3개 · 보이는 선 \d+개 · 크기 .*\. 분해 보기로 벌린 자리 그대로 그렸습니다\./);
    expect(texts().at(-1)).not.toContain('원래 조립 자리로');
    const { dxf } = await file();
    expect(dxf.layers).toEqual(['0', 'VISIBLE', 'TANGENT', 'EXPLODE_LINES']);
    // 병은 조립의 가운데에서 오른쪽으로 벌어진다: 판의 왼쪽 끝에서 병의 오른쪽 끝까지가 조립했을 때의 80보다 넓다
    const xs = dxf.entities.filter((e) => e.type === 'LINE').flatMap((e) => e.at.map((p) => p[0]));
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(110);
    const show = async (): Promise<HTMLSelectElement[]> => {
      await app.showPdfDialog();
      await settle();
      return [...document.querySelectorAll<HTMLSelectElement>('dialog.dlg .dlg-row select')];
    };
    app.setExplode(1);
    await settle();
    const rows = await show();
    expect([...rows[0]!.options].map((o) => o.value)).toEqual(['third', 'first', 'view', 'apart', 'steps']);
    const seen = (): number => rows.filter((r) => !r.closest('[hidden]')).length;
    const all = seen();
    rows[0]!.value = 'apart';
    rows[0]!.dispatchEvent(new Event('change'));
    // 넣지 않는 것을 고르는 두 줄은 감춘다
    expect(seen()).toBe(all - 2);
    await run(() => document.querySelector<HTMLButtonElement>('dialog.dlg .dlg-actions button')!.click());
    expect([saves.at(-1), texts().at(-1)!.includes('분해도를 PDF로 저장했습니다: 용지 ')]).toEqual(['a-exploded.pdf', true]);
    app.setExplode(0);
    await settle();
    const [how] = await show();
    expect([how!.value, how!.options.length]).toEqual(['view', 4]);
    how!.value = 'third';
    how!.dispatchEvent(new Event('change'));
    document.querySelector<HTMLButtonElement>('dialog.dlg .dlg-close')!.click();
  });

  it('564차: 정면으로 보이는 구멍에 속성 탭의 표와 같은 꼬리표를 붙이고 표를 더한다. 끄면 넣지 않는다. 알림은 문장마다 한 줄이다', async () => {
    await open(drilledPlate());
    void app.viewerRef!.setView('top', false);
    await run(() => pick('지금 보는 방향'));
    const said = [...toasts().at(-1)!.children[1]!.children].map((x) => plain(x.textContent));
    expect(said).toEqual([
      expect.stringMatching(/^투영도를 DXF로 저장했습니다: .* · 크기 60 × 40 mm\.$/), expect.stringMatching(/^중심선 \d+개와 전체 치수 2개를 넣었습니다\.$/),
      '구멍 3개에 꼬리표를 붙이고 구멍 표에 적었습니다. 꼬리표는 제품 탭의 구멍 표·3D 번호와 같습니다.', '기울었거나 가려져 정면으로 보이지 않는 구멍 1개는 넣지 않았습니다.',
    ]);
    // 조각 사이의 빈칸은 그대로(번역 · 낭독기)이고, 저장한 도면에 꼬리표 · 표가 있다
    expect(texts().at(-1)).toContain(' mm. 중심선 ');
    const { dxf } = await file();
    expect(dxf.layers.at(-1)).toBe('HOLE_TABLE');
    expect(dxf.words.map((w) => w.text)).toEqual(expect.arrayContaining(['A1', 'B1', 'B2', 'TAG', 'SIZE', '%%c5 Blind 8', '%%c8 Through 10']));
    await menu();
    items()[1]!.click();
    await settle();
    await run(() => items()[4]!.click());
    expect(texts().at(-1)).not.toContain('구멍 표');
    const off = (await file()).dxf;
    expect([off.words.length, off.layers.includes('HOLE_TABLE')]).toEqual([0, false]);
    await menu();
    items()[1]!.click();
    await settle();
    await run(() => items()[4]!.click());
    expect((await file()).dxf.words).toHaveLength(dxf.words.length);
    await open(doc());
    void app.viewerRef!.setView('front', false);
  });

  it('565차: PDF는 대화 상자에서 그림 · 용지 · 축척을 골라 저장하고, 고른 것은 닫아도 남으며 넣을 것은 DXF 메뉴와 함께 쓴다', async () => {
    const box = (): HTMLElement | null => document.querySelector<HTMLElement>('dialog.dlg');
    const rows = (): HTMLSelectElement[] => [...box()!.querySelectorAll<HTMLSelectElement>('.dlg-row select')];
    const show = async (): Promise<void> => {
      anchor().click();
      items().find((b) => name(b) === '투영도 PDF로 저장…')!.click();
      await vi.waitFor(() => expect(box()).toBeTruthy(), { timeout: 10_000 });
    };
    const set = (i: number, v: string): void => {
      rows()[i]!.value = v;
      rows()[i]!.dispatchEvent(new Event('change', { bubbles: true }));
    };
    const save = (): void => box()!.querySelector<HTMLButtonElement>('.dlg-actions button')!.click();
    await open(drilledPlate());
    await show();
    expect(plain(box()!.querySelector('.dlg-title')!.textContent)).toBe('투영도 PDF로 저장');
    expect(rows().map((r) => [r.getAttribute('aria-label'), r.selectedOptions[0]!.textContent, r.options.length])).toEqual([
      ['그림', '앞·위·오른쪽 — 제3각법', 4], ['용지', '자동', 15], ['축척', '자동(용지에 들어가는 가장 큰 축척)', 16], ['중심선·전체 치수', '넣기', 2], ['구멍 표·꼬리표', '넣기', 2], ['부품 번호·부품표', '넣지 않기', 2],
    ]);
    expect([...rows()[1]!.options].slice(1, 5).map((o) => o.textContent)).toEqual(['A4 가로', 'A4 세로', 'A3 가로', 'A3 세로']);
    // 566차: 북미 용지
    expect([...rows()[1]!.options].slice(-4).map((o) => o.textContent)).toEqual(['Letter 가로', 'Letter 세로', 'Tabloid 가로', 'Tabloid 세로']);
    await run(save);
    expect([box(), saves.at(-1), blobs.at(-1)!.type]).toEqual([null, 'a-3views.pdf', 'application/pdf']);
    const said = [...toasts().at(-1)!.children[1]!.children].map((x) => plain(x.textContent));
    expect(said).toEqual([
      '투영도를 PDF로 저장했습니다: 용지 A4(297 × 210 mm) · 축척 1:1 · 부품 2개.', expect.stringMatching(/^중심선 \d+개와 전체 치수 6개를 넣었습니다\.$/), '구멍 4개에 꼬리표를 붙이고 구멍 표에 적었습니다. 꼬리표는 제품 탭의 구멍 표·3D 번호와 같습니다.',
    ]);
    const read = async () => readPdf(new TextDecoder().decode(await blobs.at(-1)!.arrayBuffer()));
    const pdf = await read();
    expect([pdf.title, pdf.pages.length]).toEqual(['a.stp', 1]);
    const words = pdf.pages[0]!.marks.flatMap((m) => (isText(m) ? [m.text] : []));
    // 표제란의 날짜는 오늘(이 기기의 날짜)
    expect(words[1]).toMatch(/^20\d\d-[01]\d-[0-3]\d$/);
    expect(words).toEqual(expect.arrayContaining(['a.stp', '1:1', 'Hole table (mm)', 'A1', 'Ø5 Blind 8']));
    // 고르고 저장하지 않고 닫아도 남는다
    await show();
    set(0, 'view');
    set(1, 'A3P');
    set(2, '5');
    set(3, 'off');
    box()!.querySelector<HTMLButtonElement>('.dlg-close')!.click();
    void app.viewerRef!.setView('top', false);
    await show();
    expect(rows().map((r) => r.value)).toEqual(['view', 'A3P', '5', 'off', 'on', 'off']);
    await run(save);
    expect(texts().at(-1)).toContain('투영도를 PDF로 저장했습니다: 용지 A3(297 × 420 mm) · 축척 2:1 · 부품 2개. 고른 축척(5:1)으로는 용지에 다 들지 않아, 들어가는 축척(2:1)으로 저장했습니다. 구멍 3개');
    expect(saves.at(-1)).toBe('a-view.pdf');
    await menu();
    expect(items().slice(0, 3).map((b) => b.getAttribute('aria-checked'))).toEqual(['false', 'true', 'false']);
    items()[0]!.click();
    await settle();
    // 켜고 끄면 메뉴가 다시 열린다
    items()[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(items()).toEqual([]);
    // 단면도는 단면을 켰을 때만 고를 수 있고, 골라 둔 뒤 끄면 세 그림으로 돌아온다
    app.setSectionAxis('z');
    app.viewerRef!.setSectionPosition(5, { world: true });
    await settle();
    await show();
    expect([...rows()[0]!.options].map((o) => o.value)).toEqual(['third', 'first', 'view', 'steps', 'section']);
    set(0, 'section');
    set(2, '0');
    await run(save);
    expect(saves.at(-1)).toBe('a-section-view.pdf');
    expect(texts().at(-1)).toContain('단면도를 PDF로 저장했습니다: 용지 A3(297 × 420 mm) · 축척 2:1 · 자른 부품 1개.');
    app.setSectionAxis(null);
    await settle();
    await show();
    expect([rows()[0]!.value, rows()[0]!.options.length]).toEqual(['third', 4]);
    // 584차: 조립 차례를 고르면 넣지 않는 것의 줄을 숨기고 무엇을 그리는지 적는다. 부품 번호를 넣지 않기로 두었어도 번호를 놓는다
    await open(stacked());
    await show();
    const shown = (): (string | null)[] => rows().flatMap((r) => (r.closest<HTMLElement>('.dlg-row')!.hidden ? [] : [r.getAttribute('aria-label')]));
    const about = box()!.querySelector<HTMLElement>('p.dlg-hint')!;
    expect(about.hidden).toBe(true);
    set(0, 'steps');
    set(1, '');
    expect([shown(), about.hidden]).toEqual([['그림', '용지', '축척'], false]);
    await run(save);
    expect([saves.at(-1), texts().at(-1)]).toEqual(['a-assembly-steps.pdf', expect.stringMatching(/^조립 차례를 PDF로 저장했습니다: 용지 A4\(\d+ × \d+ mm\) · 단계 1개 · 모두 2쪽 · 부품 2개\. 파일에는 조립 차례가 없어/)]);
    expect((await read()).pages.map((p) => p.marks.flatMap((m) => (isText(m) && /^(Step|Parts)/.test(m.text) ? [m.text] : [])))).toEqual([['Step 1 of 1', 'Parts for this step'], ['Parts list']]);
    // 부품이 하나만 보이면 고를 수 없고, 골라 두었으면 지금 보는 방향으로 돌아온다
    app.setItemsVisible([id(1)], false);
    await settle();
    await show();
    expect([rows()[0]!.value, [...rows()[0]!.options].map((o) => o.value)]).toEqual(['view', ['third', 'first', 'view']]);
    set(0, 'third');
    box()!.querySelector<HTMLButtonElement>('.dlg-close')!.click();
    await open(doc());
    void app.viewerRef!.setView('front', false);
  });

  it('579차: 켜면 부품마다 번호를 놓고 부품표를 더하며, 번호와 이름은 그때 저장한 부품표 CSV의 것이다', async () => {
    await menu();
    items()[2]!.click();
    await settle();
    // 켜면 메뉴가 그 자리에 다시 열린다
    await run(() => items().find((b) => name(b).includes('제3각법'))!.click());
    expect(texts().at(-1)).toContain('부품 번호 3개를 놓고 이름·개수를 부품표에 적었습니다. 번호는 부품표 CSV와 같습니다.');
    const { dxf } = await file();
    expect(dxf.layers.at(-1)).toBe('PARTS_LIST');
    await run(() => app.saveBomCsv());
    const csv = new TextDecoder().decode(await blobs.at(-1)!.arrayBuffer()).split('\r\n').slice(1, -1).map((l) => l.split(',').slice(0, 2).join(' '));
    // DXF에는 우리말을 유니코드 번호로 적는다
    expect(listOf(dxf).map((l) => l.replace(/ 1$/, '').replace(/\\U\+([\dA-F]{4})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16))))).toEqual(csv);
    // 부품 하나만 보이면 넣지 않는다
    app.viewerRef!.setItemVisible(id(0), false);
    app.viewerRef!.setItemVisible(id(2), false);
    await run(() => app.saveProjection('third'));
    expect([(await file()).dxf.layers.includes('PARTS_LIST'), texts().at(-1)!.includes('부품표')]).toEqual([false, false]);
    [0, 2].forEach((i) => app.viewerRef!.setItemVisible(id(i), true));
    await menu();
    items()[2]!.click();
    await settle();
    items()[2]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  });

  it('오래 걸리면 나아간 만큼과 「멈추기」를 보이고, 멈추면 파일 없이 워커를 끝낸다. 다시 부르면 앞의 것을 멈춘다', async () => {
    const n = saves.length;
    held = [];
    answer = 'hold';
    void app.saveProjection('view');
    await vi.waitFor(() => expect(stopper()).toBeTruthy(), { timeout: 10_000 });
    const wait = stopper()!.closest<HTMLElement>('.toast')!;
    expect(plain(wait.textContent)).toContain('투영도의 보이는 선과 숨은 선을 가르는 중입니다.');
    const pct = wait.querySelector<HTMLElement>('[aria-hidden=true].num')!;
    expect(pct.textContent).toBe('30%');
    // 글 칸 안 끝에 붙는다 — 칸 밖이면 좁은 화면에서 백분율만 다음 줄로 떨어지고 단추가 왼쪽으로 밀렸다
    expect(pct.parentElement).toBe(wait.children[1]);
    stopper()!.click();
    await settle();
    expect([stopper(), held[0]!.w.gone, saves.length]).toEqual([undefined, true, n]);
    // 끝낸 워커의 늦은 답은 버린다
    held[0]!.w.gone = false;
    held[0]!.go();
    await settle();
    expect(saves).toHaveLength(n);
    // 앞의 것이 도는 동안 다시 부르면 앞의 것만 멈추고 새것이 저장된다
    void app.saveProjection('view');
    await vi.waitFor(() => expect(held).toHaveLength(2), { timeout: 10_000 });
    void app.saveProjection('first');
    await vi.waitFor(() => expect(held).toHaveLength(3), { timeout: 10_000 });
    expect([held[1]!.w.gone, held[2]!.w.gone]).toEqual([true, false]);
    await run(() => held[2]!.go());
    expect(saves.slice(n)).toEqual(['a-3views.dxf']);
    expect([held[2]!.w.gone, stopper()]).toEqual([true, undefined]);
    // 도는 동안 다른 파일을 열면 멈춘다
    void app.saveProjection('view');
    await vi.waitFor(() => expect(held).toHaveLength(4), { timeout: 10_000 });
    await open(doc());
    expect([held[3]!.w.gone, saves.length]).toEqual([true, n + 1]);
    answer = 'now';
  });

  it('셈하다 던지거나 워커가 죽거나 워커 파일을 받지 못하면 까닭을 말하고, 받지 못한 것은 다시 시도할 수 있다', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const n = saves.length;
      answer = 'error';
      await run(() => app.saveProjection('view'));
      expect(texts().at(-1)).toContain('파일로 내보내지 못했습니다: boom');
      answer = 'dead';
      await run(() => app.saveProjection('view'));
      expect(texts().at(-1)).toContain('파일로 내보내지 못했습니다: 검사 워커가 멈췄습니다(메모리가 모자랄 수 있습니다)');
      answer = 'gone';
      // 580차: 벌린 자리로 누른 것은, 접은 뒤에 다시 시도해도 누른 때의 자리다
      app.setExplode(1);
      await run(() => app.saveProjection('apart'));
      app.setExplode(0);
      expect(texts().at(-1)).toContain('투영도 기능을 받지 못했습니다.');
      expect(saves).toHaveLength(n);
      answer = 'now';
      const again = toasts().at(-1)!.querySelector<HTMLButtonElement>('.toast-act')!;
      expect(again.textContent).toBe('다시 시도');
      await run(() => again.click());
      expect(saves.slice(n)).toEqual(['a-exploded.dxf']);
    } finally {
      quiet.mockRestore();
      answer = 'now';
    }
  });

  it('새 화면 글은 네 언어로 모두 옮겨진다', () => {
    const list = [
      '투영도를 DXF로 저장했습니다: 부품 2개 · 보이는 선 30개 · 숨은 선 4개 · 크기 100 × 60 mm.',
      '크기는 앞·위·오른쪽에서 본 세 그림을 제3각법으로 놓은 전체입니다.', '크기는 앞·위·오른쪽에서 본 세 그림을 제1각법으로 놓은 전체입니다.',
      '이 방향에서 그릴 선이 없어 저장하지 않았습니다.', '투영도의 보이는 선과 숨은 선을 가르는 중입니다.', '투영도 기능을 받지 못했습니다.',
      ...app.exportItems().filter((x) => x.label.includes('투영도')).flatMap((x) => [x.label, x.title!]),
    ];
    expect(list).toHaveLength(10);
    anchor().click();
    items().find((b) => name(b) === '투영도 DXF로 저장…')!.click();
    list.push('투영도 DXF로 저장', ...items().flatMap((b) => [name(b), b.title]));
    expect(list).toHaveLength(29);
    list.push(
      '단면도를 DXF로 저장했습니다: 자른 부품 2개 · 자른 윤곽 3개 · 구멍 1개 · 뒤에 보이는 선 12개 · 크기 100 × 60 mm.', '중심선 7개와 전체 치수 6개를 넣었습니다.',
      '전체 치수 2개를 넣었습니다. 이 방향에서 그을 중심선은 없습니다.', '그림의 가로·세로가 축과 나란하지 않아 전체 치수는 부품이 아니라 이 그림의 크기입니다.',
      '구멍 7개에 꼬리표를 붙이고 구멍 표에 적었습니다. 꼬리표는 제품 탭의 구멍 표·3D 번호와 같습니다.', '이 방향에서 정면으로 보이는 구멍이 없어 구멍 표를 넣지 않았습니다.', '단면에서 정면으로 보이는 구멍이 없어 구멍 표를 넣지 않았습니다.',
      '앞·위·오른쪽에서 정면으로 보이는 구멍이 없어 구멍 표를 넣지 않았습니다.', '기울었거나 가려져 정면으로 보이지 않는 구멍 2개는 넣지 않았습니다.', '닫힌 입체가 아니거나 삼각형 면뿐인 바디 3개는 구멍을 세지 않았습니다.',
      '투영도를 PDF로 저장했습니다: 용지 A3(420 × 297 mm) · 축척 1:2 · 부품 3개.', '단면도를 PDF로 저장했습니다: 용지 A4(210 × 297 mm) · 축척 2:1 · 자른 부품 3개.', '고른 축척(5:1)으로는 용지에 다 들지 않아, 들어가는 축척(2:1)으로 저장했습니다.',
      '구멍 표는 그림 곁에 들 자리가 없어 다음 쪽에 적었습니다(모두 3쪽).', '구멍이 촘촘해 꼬리표의 글자 높이를 0.9 mm로 줄였습니다. 더 큰 용지나 축척을 고르면 커집니다.', '단위를 모르는 파일이라 파일의 1을 1 mm로 보고 축척을 맞췄습니다.',
      '투영도 PDF로 저장', '그림', '용지', '축척', '자동', '자동은 A4나 A3를 씁니다. 축척을 직접 고르면 그 축척으로 들어가는 가장 작은 A 계열 용지를 씁니다.', 'A4 가로', 'A0 세로', '자동(용지에 들어가는 가장 큰 축척)', '중심선·전체 치수', '구멍 표·꼬리표', '넣기', '넣지 않기',
      '인쇄 창에서 배율을 100%(실제 크기)로 두어야 축척대로 나옵니다. 용지 왼쪽 아래의 50 mm 눈금을 자로 재어 확인하십시오.', '정면으로 보이는 구멍에 제품 탭과 같은 꼬리표(A1, A2)를 붙이고 위치·지름·깊이를 표에 적습니다. 도면의 글은 영어입니다.',
      // 579차: 부품 번호와 부품표
      '부품 번호·부품표', '부품 번호 6개를 놓고 이름·개수를 부품표에 적었습니다. 번호는 부품표 CSV와 같습니다.', '어느 그림에도 보이지 않는 부품 2종은 부품표에만 적고 *를 붙였습니다. 그 부품을 지나는 단면을 도면에 넣으면 번호가 놓입니다.',
      '부품표의 개수는 그린 부품만 센 8개입니다. 부품표 CSV는 10개입니다.', '제품 구조에 이어지지 않은 형상 3개는 부품표에 넣지 않았습니다.', '부품표는 그림 곁에 들 자리가 없어 다음 쪽에 적었습니다(모두 2쪽).',
      '부품 종류가 많아 부품 번호의 글자 높이를 1.25 mm로 줄였습니다. 더 큰 용지를 고르면 커집니다.', '구멍이 너무 촘촘해 꼬리표 2,300개는 지시선이 다른 구멍을 지납니다. 지시선 끝의 화살촉이 제 구멍을 가리킵니다.', '부피를 구하는 중입니다 — 끝나면 투영도를 저장합니다.',
      '부품 종류마다 번호 하나를 가장 넓게 보이는 그림에 지시선으로 가리키고, 번호·이름·개수를 표에 적습니다. 번호는 부품표 CSV와 같습니다. 그린 부품이 하나뿐이면 넣지 않습니다.',
      // 580차: 분해도
      '분해도를 DXF로 저장했습니다: 부품 10개 · 보이는 선 60개 · 크기 100 × 60 mm.', '분해도를 PDF로 저장했습니다: 용지 A3(420 × 297 mm) · 축척 1:2 · 부품 10개.',
      '분해 보기로 벌린 자리 그대로 그렸습니다. 부품 사이의 거리가 조립한 치수가 아니므로 전체 치수·중심선·구멍 표·단면도는 넣지 않았고, 숨은 선도 뺐습니다.', '벌린 부품을 제자리와 가는 일점쇄선 5개로 이었습니다.',
      '서로 붙어 읽히지 않는 일점쇄선 20개는 넣지 않았습니다. 더 큰 용지나 축척을 고르면 더 들어가고, DXF에는 모두 담습니다.', '가려서 보이지 않는 부품 2종은 부품표에만 적고 *를 붙였습니다. 분해 정도나 보는 방향을 바꿔 보이게 하면 번호가 놓입니다.',
    );
    for (const lang of ['en', 'de', 'ja', 'zh-CN']) for (const t of list) expect.soft(translate(t, lang), `${lang}: ${t}`).not.toMatch(/[가-힣]/);
    expect(translate(list[0]!, 'en')).toBe('Projection saved as DXF. Parts: 2 · visible lines: 30 · hidden lines: 4 · size 100 × 60 mm.');
    expect(translate(list[29]!, 'en')).toBe('Section view saved as DXF. Cut parts: 2 · cut outlines: 3 · holes: 1 · visible lines behind the cut: 12 · size 100 × 60 mm.');
    expect(translate(list[30]!, 'en')).toBe('Center lines added: 7 · overall dimensions: 6.');
    expect(translate(list[39]!, 'en')).toBe('Projection saved as PDF: paper A3 (420 × 297 mm) · scale 1:2 · parts: 3.');
    expect(translate('A0 세로', 'de')).toBe('A0 Hochformat');
  });

  it('알림의 크기와 차이는 화면 언어의 소수점으로 적고, 맞춘 곡선이 있으면 그 차이보다 잔 자리를 보이지 않는다', () => {
    const done = { text: 'x', size: [120.123456, 7.5] as [number, number], lines: [30, 1, 4] as [number, number, number], fair: { n: 0, sag: 0 }, bent: { n: 2, sag: 0.0123 } };
    const said = (lang: string): string => {
      setScreenLanguage(lang);
      try {
        return projectNote(done, 'view', 1200, 'mm').notes.map((t) => translate(t, lang)).join(' / ');
      } finally {
        setScreenLanguage(before);
      }
    };
    const before = screenLanguage();
    expect(said('ko')).toBe('투영도를 DXF로 저장했습니다: 부품 1,200개 · 보이는 선 31개 · 숨은 선 4개 · 크기 120.1 × 7.5 mm. / 곡선 2개는 식을 읽지 못했거나 스플라인으로 맞추지 못해 꺾은선으로 적었습니다(곡선과의 차이 약 0.012 mm).');
    // 고치기 전에는 독일어 화면의 크기와 차이가 120.1 · 0.012였다
    expect(said('de')).toMatch(/ 120,1 × 7,5 mm\. \/ .*\(Abweichung von der Kurve etwa 0,012 mm\)\.$/);
    expect(said('ja')).toContain('（曲線との差は約 0.012 mm）');
    expect(screenLanguage()).toBe(before);
  });
});
