// @vitest-environment jsdom
/**
 * 574차: 실제 앱(jsdom)에서 — 단면을 도면에 넣을 목록에 더하고 빼고 차례를 바꾸기, 목록이 붙는 문서, 저장한 DXF · PDF에 든 단면도, 셈을 기다리는 동안 바뀌는 것.
 * ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 마감 안 DOM 조용함뿐. 18번: 파일 끝에 전역 · 가짜를 되돌린다.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { translate } from '../../site/i18n.mjs';
import { StepApp } from '../../src/app/app';
import type { SavedCut } from '../../src/app/cutlist';
import { cutName } from '../../src/app/cutsheet';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { packSceneNormals } from '../../src/app/normals';
import type { ProjectRequest } from '../../src/app/projectdxf';
import { drawProjection } from '../../src/app/projectpdf';
import { projectNote } from '../../src/app/projectrun';
import { packFaceSurfaces } from '../../src/facesurf';
import type { FaceSurfaceSet } from '../../src/scene';
import { type Dxf, readDxf } from '../dxfread';
import { drilled } from '../holeText';
import { isText, readPdf } from '../pdfread';
import { extrude, FreeText, pts, rect } from '../solids';
import { fake2d, fakeGL } from './fakeview';
import { fastApp } from './idle';

/** 잡아 두면 풀어 줄 때까지 답하지 않는다 */
let hold = false;
let held: (() => void)[] = [];
/** 구조화 복제처럼: 원형은 잃고 같은 객체를 함께 가리키는 것은 지킨다 */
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
    else if (m.type === 'project') {
      const req = sent(m) as unknown as ProjectRequest;
      const go = (): void => say({ id: m.id, type: 'project', result: drawProjection(req) });
      if (hold) held.push(go);
      else setTimeout(go, 0);
    } else if (m.type === 'surfaces') setTimeout(() => say({ id: m.id, type: 'surfaces', data: this.set && sent(packFaceSurfaces(this.set)) }), 0);
    else if (m.type === 'props') setTimeout(() => say({ id: m.id, type: 'props', results: [], done: 0, total: 0, finished: true, timedOut: 0, ms: 0 }), 0);
  }
  terminate(): void {
    this.gone = true;
  }
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;
let fast: ReturnType<typeof fastApp>;
const settle = (): Promise<void> => fast.settle();
const saves: string[] = [];
const blobs: Blob[] = [];
const plain = (s: string | null | undefined): string => (s ?? '').replace(/[\u2068\u2069]/g, '');

/** 구멍 둘을 뚫은 판(60 × 40 × 10) 위에 네모(20 × 10 × 20) */
function doc(): Uint8Array {
  const w = new FreeText();
  const c = w.context();
  const at = [w.ax2([0, 0, 0]), w.ax2([0, 0, 10])];
  const root = w.product('조립', at, c, 'SHAPE_REPRESENTATION');
  const plate = w.product('판', [drilled(w, [60, 40, 10], [[10, 10, pts([4, 10], [4, 0])], [50, 30, pts([3, 10], [3, 0])]])], c);
  const post = w.product('기둥', [extrude(w, [rect(20, 5, 40, 15)], 0, 20)], c);
  [plate, post].forEach((p, i) => w.place(root, p, at[i]!, `자리-${i + 1}`));
  return w.bytes();
}

describe('574차 실제 앱: 도면에 넣을 단면', () => {
  let root: HTMLElement;
  let app: StepApp;
  let unlocalize: (() => void) | null = null;
  const saved = { worker: g.Worker, getContext: HTMLCanvasElement.prototype.getContext, rect: Element.prototype.getBoundingClientRect, ro: g.ResizeObserver, mm: g.matchMedia, buf: Blob.prototype.arrayBuffer, click: HTMLAnchorElement.prototype.click, url: URL.createObjectURL, revoke: URL.revokeObjectURL };

  beforeAll(async () => {
    fast = fastApp();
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
    await open();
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

  const open = async (): Promise<void> => {
    expect(await app.openFile(new File([doc() as BlobPart], 'a.stp'))).toBe(true);
    await settle();
  };
  const toasts = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('.toast')];
  const said = (): string => plain(toasts().at(-1)?.textContent);
  const box = (): HTMLElement | null => document.querySelector<HTMLElement>('dialog.dlg');
  const rows = (): string[] => [...document.querySelectorAll('.cut-rows li')].map((x) => plain([x.children[0], x.children[1]].map((y) => y!.textContent).join(' ')));
  const items = (): HTMLButtonElement[] => [...document.querySelectorAll<HTMLButtonElement>('.menu .menu-item')];
  const name = (b: Element): string => plain(b.querySelector('.menu-label')?.textContent ?? b.textContent);
  const focus = (): string => plain(document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent);
  const barAdd = (): HTMLButtonElement => document.querySelector<HTMLButtonElement>('.section-bar .section-add')!;
  const plus = (): HTMLButtonElement => [...box()!.querySelectorAll('button')].find((b) => b.textContent === '켜 둔 단면 더하기')!;
  const press = (label: string): void => box()!.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!.click();
  const close = (): void => box()!.querySelector<HTMLButtonElement>('.dlg-close')!.click();
  const cut = async (axis: 'x' | 'y' | 'z', at: number, flip = false): Promise<void> => {
    app.setSectionAxis(null);
    app.setSectionAxis(axis);
    app.viewerRef!.setSectionPosition(at, { world: true });
    if (flip) app.viewerRef!.flipSection();
    await settle();
  };
  const run = async (go: () => unknown): Promise<void> => {
    const n = saves.length;
    void go();
    await vi.waitFor(() => expect(saves.length).toBeGreaterThan(n), { timeout: 10_000 });
    await settle();
  };
  const text = async (): Promise<string> => new TextDecoder().decode(await blobs.at(-1)!.arrayBuffer());
  const dxf = async (): Promise<Dxf> => readDxf((await text()).replace(/^999\r\n.*\r\n/, ''));
  const heads = (d: Dxf): string[] => d.words.filter((w) => /^SECTION/.test(w.text)).map((w) => w.text);

  it('단면 막대에서 더하면 이름 · 자리 · 보는 쪽이 목록에 들고, 같은 단면은 두 번 들지 않는다', async () => {
    await cut('x', 10);
    barAdd().click();
    await settle();
    expect(said()).toContain('도면에 넣을 단면에 더했습니다: A–A(모두 1개). 내보내기의 투영도 DXF·PDF가 다른 그림과 한 장에 넣습니다.');
    barAdd().click();
    await settle();
    expect(said()).toContain('도면에 이미 넣은 단면입니다: A–A.');
    // 뒤집으면 다른 단면이다
    app.viewerRef!.flipSection();
    await settle();
    barAdd().click();
    await cut('z', 5);
    // 도구 막대 「단면」 메뉴에서도(휴대폰은 이 길뿐이다)
    document.querySelector<HTMLButtonElement>('.toolbar [data-tool=section]')!.click();
    items().find((b) => name(b) === '도면에 더하기')!.click();
    await settle();
    expect(app.doc!.cuts).toHaveLength(3);
    toasts().at(-1)!.querySelector<HTMLButtonElement>('.toast-act')!.click();
    await settle();
    expect(rows()).toEqual(['A–A X = 10 mm +X 쪽에서 봄', 'B–B X = 10 mm −X 쪽에서 봄', 'C–C Z = 5 mm +Z 쪽에서 봄']);
    // 켜 둔 단면이 이미 들어 있으면 더할 수 없다
    expect(plus().disabled).toBe(true);
  });

  it('차례를 바꾸면 이름이 새로 붙고, 빼면 초점이 남은 줄로 간다. 다 빼면 안내가 나온다', async () => {
    press('위로 옮기기: C–C');
    expect(rows()).toEqual(['A–A X = 10 mm +X 쪽에서 봄', 'B–B Z = 5 mm +Z 쪽에서 봄', 'C–C X = 10 mm −X 쪽에서 봄']);
    expect(focus()).toBe('위로 옮기기: B–B');
    press('위로 옮기기: B–B');
    // 맨 위에서는 위로가 흐려져 같은 줄의 아래로에
    expect([focus(), box()!.querySelector<HTMLButtonElement>('.cut-up')!.disabled]).toEqual(['아래로 옮기기: A–A', true]);
    press('빼기: C–C');
    expect([rows(), focus()]).toEqual([['A–A Z = 5 mm +Z 쪽에서 봄', 'B–B X = 10 mm +X 쪽에서 봄'], '빼기: B–B']);
    press('빼기: A–A');
    press('빼기: A–A');
    const none = box()!.querySelector<HTMLElement>('.cut-none')!;
    expect([rows(), none.hidden, focus()]).toEqual([[], false, '켜 둔 단면 더하기']);
    plus().click();
    expect([rows(), none.hidden, plus().disabled, focus()]).toEqual([['A–A Z = 5 mm +Z 쪽에서 봄'], true, true, '빼기: A–A']);
    close();
    app.setSectionAxis(null);
    await settle();
    await app.showCuts();
    expect(plus().disabled).toBe(true);
    close();
  });

  it('투영도 DXF는 목록의 단면도를 함께 넣고, 켜 둔 단면이 목록에 없으면 그 말을 한다. 켜 둔 단면의 단면도에는 목록을 넣지 않는다', async () => {
    app.doc!.cuts = undefined;
    await run(() => app.saveProjection('third'));
    const none = await text();
    await cut('x', 10);
    await app.addCut();
    await cut('y', 500);
    app.doc!.cuts = [...app.doc!.cuts!, { normal: [0, 1, 0], offset: 500 }, { normal: [0.6, 0, 0.8], offset: 20 }, { normal: [0.48, 0.6, 0.64], offset: 25 }];
    await cut('z', 5);
    await run(() => app.saveProjection('third'));
    expect(heads(await dxf())).toEqual(['SECTION A-A', 'SECTION C-C', 'SECTION D-D']);
    const lines = [...toasts().at(-1)!.children[1]!.children].map((x) => plain(x.textContent));
    expect(lines).toEqual(expect.arrayContaining([
      '단면도 3개를 함께 넣었습니다: A–A, C–C, D–D.', '단면 1개는 보이는 부품을 지나지 않아 넣지 않았습니다: B–B.',
      '단면 1개는 선으로 보이는 그림이 없어, 자르는 선 대신 평면의 방향과 위치를 단면도에 적었습니다: D–D.', '지금 켜 둔 단면은 도면에 넣을 단면에 더하지 않아 그리지 않았습니다.',
    ]));
    expect(said()).not.toContain('단면은 보기만 자르므로');
    await run(() => app.saveProjection('section'));
    const alone = await dxf();
    expect([heads(alone), alone.hatches.length, saves.at(-1)]).toEqual([[], 0, 'a-section-view.dxf']);
    // 목록을 비우면 처음과 바이트까지 같다
    app.doc!.cuts = [];
    await run(() => app.saveProjection('third'));
    expect(await text()).toBe(none);
    expect(said()).toContain('단면은 보기만 자르므로 자르지 않은 온전한 부품을 담았습니다.');
    app.setSectionAxis(null);
  });

  it('DXF 메뉴와 PDF 대화 상자에서 목록을 열고, PDF에도 같은 단면도가 든다', async () => {
    await cut('x', 10);
    await app.addCut();
    await cut('y', 10);
    document.querySelector<HTMLButtonElement>('.toolbar [data-tool=image]')!.click();
    items().find((b) => name(b) === '투영도 DXF로 저장…')!.click();
    await settle();
    items().find((b) => name(b) === '도면에 넣을 단면 1개…')!.click();
    await vi.waitFor(() => expect(box()).toBeTruthy(), { timeout: 10_000 });
    // 상자의 제목과 같은 이름표는 한 번만 보인다
    const label = (): boolean => !!box()!.querySelector<HTMLElement>('#cut-title')!.hidden;
    expect([plain(box()!.querySelector('.dlg-title')!.textContent), rows(), label()]).toEqual(['도면에 넣을 단면', ['A–A X = 10 mm +X 쪽에서 봄'], true]);
    close();
    await app.showPdfDialog();
    expect(label()).toBe(false);
    plus().click();
    expect(rows()).toEqual(['A–A X = 10 mm +X 쪽에서 봄', 'B–B Y = 10 mm +Y 쪽에서 봄']);
    const block = box()!.querySelector<HTMLElement>('.cut-block')!;
    const pick = box()!.querySelector<HTMLSelectElement>('.dlg-row select')!;
    const shown: boolean[] = [];
    for (const v of ['section', 'first', 'third']) {
      pick.value = v;
      pick.dispatchEvent(new Event('change', { bubbles: true }));
      shown.push(!block.hidden);
    }
    expect(shown).toEqual([false, true, true]);
    await run(() => box()!.querySelector<HTMLButtonElement>('.dlg-actions button')!.click());
    const words = readPdf(await text()).pages[0]!.marks.flatMap((m) => (isText(m) ? [m.text] : []));
    expect(words.filter((w) => /^SECTION/.test(w))).toEqual(['SECTION A-A', 'SECTION B-B']);
    expect(said()).toContain('단면도 2개를 함께 넣었습니다: A–A, B–B.');
    app.setSectionAxis(null);
  });

  it('셈을 기다리는 동안 목록 · 단면 · 보이는 부품 · 단위 · 언어를 바꿔도 누른 때의 도면이다', async () => {
    await run(() => app.saveProjection('third'));
    const want = await text();
    expect(want).toContain('SECTION B-B');
    const list = app.doc!.cuts!;
    const id = app.doc!.scene.meshes[1]!.id;
    const swaps: [string, () => unknown, () => unknown][] = [
      ['목록에서 뺌', () => (app.doc!.cuts = []), () => (app.doc!.cuts = list)],
      ['차례', () => (app.doc!.cuts = [list[1]!, list[0]!]), () => (app.doc!.cuts = list)],
      ['이음(575차)', () => (app.doc!.cuts = [{ ...list[0]!, bend: { k: 0, turns: [{ at: 20, offset: 30 }] } }]), () => (app.doc!.cuts = list)],
      ['반단면(578차)', () => (app.doc!.cuts = [{ ...list[0]!, half: { k: 0, side: 1 } }, list[1]!]), () => (app.doc!.cuts = list)],
      ['단면 옮김', () => cut('z', 3), () => app.setSectionAxis(null)],
      ['부품 숨김', () => app.viewerRef!.setItemVisible(id, false), () => app.viewerRef!.setItemVisible(id, true)],
      ['단위', () => app.setDisplay({ unit: 'in' }), () => app.setDisplay({ unit: 'file' })],
      ['언어', () => (document.documentElement.lang = 'en'), () => (document.documentElement.lang = 'ko')],
    ];
    const got: [string, boolean][] = [];
    for (const [what, go, back] of swaps) {
      held = [];
      hold = true;
      const n = saves.length;
      void app.saveProjection('third');
      await vi.waitFor(() => expect(held).toHaveLength(1), { timeout: 10_000 });
      await go();
      hold = false;
      held[0]!();
      await vi.waitFor(() => expect(saves.length).toBe(n + 1), { timeout: 10_000 });
      got.push([what, (await text()) === want]);
      await back();
      await settle();
    }
    expect(got).toEqual(swaps.map(([what]) => [what, true]));
  });

  it('곡면 품질을 바꿔 다시 삼각화하면 목록이 이어지고, 다른 파일을 열면 비며 그리던 도면은 저장하지 않는다', async () => {
    const list = app.doc!.cuts!;
    expect(list).toHaveLength(2);
    const was = app.doc;
    app.setDisplay({ quality: 'fine' });
    await vi.waitFor(() => expect(app.doc !== was && !app.loading).toBe(true), { timeout: 10_000 });
    await settle();
    expect(app.doc!.cuts).toEqual(list);
    app.setDisplay({ quality: 'normal' });
    await vi.waitFor(() => expect(!app.loading && app.doc!.cuts === list).toBe(true), { timeout: 10_000 });
    await settle();
    held = [];
    hold = true;
    const n = saves.length;
    void app.saveProjection('third');
    await vi.waitFor(() => expect(held).toHaveLength(1), { timeout: 10_000 });
    await open();
    hold = false;
    held[0]!();
    await settle();
    expect([saves.length, app.doc!.cuts]).toEqual([n, undefined]);
    await app.showCuts();
    expect(rows()).toEqual([]);
    close();
  });

  it('575차: 나란한 두 줄을 이으면 꺾는 자리가 골라지고, 고치거나 앞뒤를 바꾸거나 도로 풀 수 있다', async () => {
    app.doc!.cuts = undefined;
    for (const [axis, at] of [['y', 10], ['y', 30], ['x', 10]] as const) {
      await cut(axis, at);
      await app.addCut();
    }
    await app.showCuts();
    const act = (label: string): HTMLButtonElement[] => [...box()!.querySelectorAll<HTMLButtonElement>('.cut-more button')].filter((b) => b.textContent === label);
    const field = (i = 0): HTMLInputElement => box()!.querySelectorAll<HTMLInputElement>('.cut-at')[i]!;
    const wrong = (): string | null => (box()!.querySelector<HTMLElement>('.dlg-error')!.hidden ? null : plain(box()!.querySelector('.dlg-error')!.textContent));
    const type = (e: HTMLInputElement, v: string): void => {
      e.value = v;
      e.dispatchEvent(new Event('change', { bubbles: true }));
    };
    // 방향이 다른 셋째 줄은 이을 수 없다
    expect(act('위 단면과 잇기').map((b) => plain(b.closest('li')!.querySelector('b')!.textContent))).toEqual(['B–B']);
    act('위 단면과 잇기')[0]!.click();
    // +Y 쪽에서 보면 왼쪽이 X가 큰 쪽: 구멍(X = 50)을 지나는 Y = 30이 먼저다. 구멍의 벽(X = 47)과 기둥의 끝(X = 40) 사이에서 꺾는다
    expect([rows(), field().value, document.activeElement === field(), plain(field().closest('label')!.textContent)]).toEqual([['A–A Y = 30 → 10 mm +Y 쪽에서 봄', 'B–B X = 10 mm +X 쪽에서 봄'], '43', true, '꺾는 자리 1: X =mm']);
    type(field(), '45');
    expect([app.doc!.cuts![0]!.bend!.turns, wrong()]).toEqual([[{ at: -45, offset: 10 }], null]);
    type(field(), '');
    expect([field().value, wrong()]).toEqual(['45', '꺾는 자리를 읽지 못했습니다 — 수 하나를 쳐 넣으십시오.']);
    close();
    await run(() => app.saveProjection('third'));
    const d = await dxf();
    // 판: 폭 15와 45에서 구멍의 지름 6과 8을 뺀 것 × 10, 기둥 20 × 20, X = 10의 판 40 − 8
    expect([heads(d), d.hatches.map((h) => Math.round(h.area)).sort((a, b) => a - b)]).toEqual([['SECTION A-A', 'SECTION B-B'], [320, 400, 460]]);
    expect(said()).toContain('나란한 평면을 꺾어 이은 단면: A–A.');
    // 이은 단면의 평면 하나를 켜 두었으면 그리지 않았다는 말을 하지 않고, 같은 평면을 다시 더해 되돌아올 수 있다
    await cut('y', 30);
    await run(() => app.saveProjection('third'));
    expect(said()).not.toContain('지금 켜 둔 단면은');
    await app.showCuts();
    press('앞뒤 평면 바꾸기: A–A 꺾는 자리 1');
    expect([rows()[0], focus()]).toEqual(['A–A Y = 10 → 30 mm +Y 쪽에서 봄', '앞뒤 평면 바꾸기: A–A 꺾는 자리 1']);
    press('앞뒤 평면 바꾸기: A–A 꺾는 자리 1');
    plus().click();
    press('위로 옮기기: C–C');
    act('위 단면과 잇기')[0]!.click();
    expect([rows().length, box()!.querySelectorAll('.cut-at').length]).toEqual([2, 2]);
    // 이웃한 꺾는 자리를 넘는 수는 받지 않는다(왼쪽이 X가 큰 쪽)
    type(field(1), '59');
    expect(wrong()).toBe('꺾는 자리의 차례가 뒤바뀝니다 — 이웃한 꺾는 자리 사이의 수를 쳐 넣으십시오.');
    act('위아래로 나누기')[0]!.click();
    expect([app.doc!.cuts![0]!.bend!.k, focus(), plain(field().closest('label')!.textContent), wrong()]).toEqual([1, '좌우로 나누기', '꺾는 자리 1: Z =mm', null]);
    act('풀기')[0]!.click();
    expect([rows(), focus()]).toEqual([['A–A Y = 30 mm +Y 쪽에서 봄', 'B–B Y = 10 mm +Y 쪽에서 봄', 'C–C X = 10 mm +X 쪽에서 봄'], '위 단면과 잇기']);
    close();
    app.setSectionAxis(null);
  });

  it('578차: 자른 모양이 대칭이면 반단면을 고를 수 있고, 아니면 받지 않고 까닭을 말한다. 겉모습만 다르면 온단면으로 넣고 저장 알림이 말한다', async () => {
    app.doc!.cuts = undefined;
    for (const [axis, at] of [['y', 20], ['x', 45], ['y', 10]] as const) {
      await cut(axis, at);
      await app.addCut();
    }
    await app.showCuts();
    const how = (i: number): HTMLSelectElement => box()!.querySelectorAll<HTMLSelectElement>('.cut-half')[i]!;
    const pick = (i: number, v: string): void => {
      how(i).value = v;
      how(i).dispatchEvent(new Event('change', { bubbles: true }));
    };
    const wrong = (): string | null => (box()!.querySelector<HTMLElement>('.dlg-error')!.hidden ? null : plain(box()!.querySelector('.dlg-error')!.textContent));
    pick(0, 'right');
    expect([app.doc!.cuts![0]!.half, how(0).value, document.activeElement === how(0), focus(), wrong()]).toEqual([{ k: 0, side: 1 }, 'right', true, '그리는 법: A–A', null]);
    // Y = 10은 한쪽 구멍만 지난다
    pick(2, 'left');
    expect([app.doc!.cuts![2]!.half, how(2).value, wrong()]).toEqual([undefined, 'full', 'C–C: 자른 모양이 좌우로 대칭이 아니라 반단면으로 그릴 수 없습니다 — 반만 그리면 나머지 반도 같은 모양으로 읽힙니다.']);
    // X = 45에서 잘린 것은 네모뿐이라 대칭이지만, 그 뒤의 기둥이 한쪽에 있다
    pick(1, 'left');
    expect([app.doc!.cuts![1]!.half, wrong()]).toEqual([{ k: 0, side: -1 }, null]);
    // 반단면은 이웃한 단면과 잇지 않는다
    press('위로 옮기기: C–C');
    const joins = (): string[] => [...box()!.querySelectorAll('.cut-join')].map((b) => plain(b.closest('li')!.querySelector('b')!.textContent));
    expect(joins()).toEqual([]);
    pick(0, 'full');
    expect([joins(), 'half' in app.doc!.cuts![0]!]).toEqual([['B–B'], false]);
    pick(0, 'left');
    close();
    await run(() => app.saveProjection('third'));
    const d = await dxf();
    // A: 판의 반 30 × 10, B: 판에서 구멍 8을 뺀 것과 기둥, C: 온단면 40 × 10
    expect([heads(d), d.hatches.map((h) => Math.round(h.area)).sort((a, b) => a - b)]).toEqual([['SECTION A-A', 'SECTION B-B', 'SECTION C-C'], [300, 400, 400, 520]]);
    expect(said()).toContain('가운데 선의 한쪽만 자른 반단면: A–A. 다른 쪽은 자르지 않은 겉모습입니다.');
    expect(said()).toContain('가운데 선의 양쪽 모양이 같지 않아 반단면 대신 온단면으로 넣었습니다: C–C.');
    app.setSectionAxis(null);
  });

  it('이름에 쓰지 않는 글자를 건너뛰고, 다 쓰면 두 글자로 이어진다', () => {
    expect(Array.from({ length: 20 }, (_, i) => cutName(i)).join('')).toBe('ABCDEFGHJKLMNPRTUVWY');
    expect([20, 39, 40, 419, 420].map(cutName)).toEqual(['AA', 'AY', 'BA', 'YY', 'AAA']);
  });

  it('새 화면 글은 네 언어로 모두 옮겨진다', async () => {
    await cut('x', 10);
    await app.addCut();
    app.doc!.cuts = [...app.doc!.cuts!, { normal: [0.6, 0, 0.8], offset: 20 }];
    await app.showCuts();
    const slant = [...box()!.querySelectorAll('.cut-place span')].map((e) => e.textContent!);
    close();
    // 575차: 이은 단면 셋(가로 · 세로 · 기운 것)과 이을 수 있는 줄
    const [x, tilt]: [number[], number[]] = [[1, 0, 0], [0.6, 0, 0.8]];
    app.doc!.cuts = [{ normal: x, offset: 10, bend: { k: 0, turns: [{ at: 20, offset: 50 }] } }, { normal: x, offset: 10, bend: { k: 1, turns: [{ at: 5, offset: 50 }] } }, ...([0, 1] as const).map((k) => ({ normal: tilt, offset: 20, bend: { k, turns: [{ at: 5, offset: 25 }] } }))] as unknown as SavedCut[];
    await app.showCuts();
    const list = [...new Set([...box()!.querySelectorAll<HTMLElement>('*')].flatMap((e) => [e.title, e.getAttribute('aria-label') ?? '', e.children.length ? '' : (e.textContent ?? '')]).filter((t) => /[가-힣]/.test(t)))];
    expect(list.length).toBeGreaterThan(24);
    list.push(...slant, '꺾는 자리를 읽지 못했습니다 — 수 하나를 쳐 넣으십시오.', '꺾는 자리의 차례가 뒤바뀝니다 — 이웃한 꺾는 자리 사이의 수를 쳐 넣으십시오.');
    close();
    // 578차: 그리는 법과 받지 않는 까닭 셋
    app.doc!.cuts = [{ normal: [1, 0, 0], offset: 10 }];
    await app.showCuts();
    const ways = box()!.querySelector<HTMLSelectElement>('.cut-half')!;
    list.push(ways.getAttribute('aria-label')!, ...[...ways.options].map((o) => o.text), ...['가운데 선 위에 모서리가 있어 반단면으로 그리지 않습니다 — 거기에는 중심선만 그어 그 모서리가 도면에서 사라집니다.', ...['좌우로', '위아래로'].map((way) => `자른 모양이 ${way} 대칭이 아니라 반단면으로 그릴 수 없습니다 — 반만 그리면 나머지 반도 같은 모양으로 읽힙니다.`)].map((t) => `A–A: ${t}`));
    close();
    const done = { text: 'x', size: [1, 1] as [number, number], lines: [1, 0, 0] as [number, number, number], fair: { n: 0, sag: 0 }, bent: { n: 0, sag: 0 } };
    list.push(
      barAdd().title, barAdd().getAttribute('aria-label')!, '도면에 더하기', '도면에 넣을 단면…', '도면에 넣을 단면 3개…', '도면에 넣을 단면에 더했습니다: A–A(모두 1개).', '내보내기의 투영도 DXF·PDF가 다른 그림과 한 장에 넣습니다.', '목록 보기', '도면에 이미 넣은 단면입니다: B–B.',
      '넣은 단면이 없습니다. 단면을 켜고 자를 자리를 맞춘 뒤 더하십시오.', '지금 켜 둔 단면은 도면에 넣을 단면에 더하지 않아 그리지 않았습니다.',
      ...projectNote({ ...done, cuts: { on: ['A', 'B'], off: ['C'], loose: ['B'], plain: 1, open: 2, gap: 0.01, bent: ['A'], shut: ['A'], past: ['B'], half: ['A'], odd: ['B'], ridge: ['C'] } }, 'third', 2, 'mm').notes,
    );
    document.querySelector<HTMLButtonElement>('.toolbar [data-tool=image]')!.click();
    items().find((b) => name(b) === '투영도 DXF로 저장…')!.click();
    await settle();
    list.push(items().find((b) => name(b).startsWith('도면에 넣을 단면'))!.title);
    items()[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    const left = ['en', 'de', 'ja', 'zh-CN'].flatMap((lang) => list.filter((t) => /[가-힣]/.test(translate(plain(t), lang))).map((t) => `${lang}: ${t}`));
    expect(left).toEqual([]);
    expect(['앞뒤 평면 바꾸기: A–A 꺾는 자리 1', '꺾는 자리 1: X =', '나란한 평면을 꺾어 이은 단면: A–A, C–C.'].map((t) => translate(t, 'en'))).toEqual(['Swap planes: A–A, bend 1', 'Bend 1: X =', 'Sections joined from parallel planes with bends: A–A, C–C.']);
    expect(['위로 옮기기: B–B', '(0.6, 0, 0.8) 쪽에서 봄', '단면도 2개를 함께 넣었습니다: A–A, B–B.'].map((t) => translate(t, 'en'))).toEqual(['Move up: B–B', 'seen from the (0.6, 0, 0.8) side', 'Section views added: 2 (A–A, B–B).']);
    app.setSectionAxis(null);
  });
});
