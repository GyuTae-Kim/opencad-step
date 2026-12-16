// @vitest-environment jsdom
/**
 * 511차(리드가 정한 주제 — 「같은 일을 하는 길이 둘인데 한 길만 맞음」): 실제 앱(jsdom)에서 같은 결과여야 하는 길을 견준다.
 * ① 고른 부품의 강조: 3D에서 부품 단위로 누른 것 · 모델 트리에서 고른 것 · 면 고르기로 누른 뒤 면 고르기를 끈 것(고르기 메뉴 「부품」·여러 개 고르기로 꺼도)은
 *    모두 같은 부품을 고른 것(selectionItemIds)이라 3D 강조도 그 부품의 바디 모두 — 전에는 면 고르기를 끈 길만 누른 바디 하나를 칠해, 숨기기·격리가 쓰는 것과 달랐다.
 * ② 표현 PMI 숨기기: PMI 탭 상자 · 「숨기기」(H·작업 메뉴). 어느 길로 숨겨도 상자는 꺼짐·「표현 PMI 보이기」는 섞임이고, 상자 · 「표현 PMI 보이기」 · 저장된 보기로
 *    되돌아온다 — 전에는 H로 숨기면 상자가 켜진 채였고 세 길 모두 되돌리지 못했다(모델 트리 「모두 보이기」만).
 * ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 마감 안 DOM 조용함뿐. 18·19번: 파일 끝에 전역·가짜를 되돌리고 앱 시계는 setupFiles가 비운다.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Pick3d } from 'opencad-viewer3d';
import { StepApp } from '../../src/app/app';
import { selectionItemIds } from '../../src/app/doc';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import type { PanelTab } from '../../src/app/doc';
import type { ParseOptions } from '../../src/app/protocol';
import { cube, StepText } from '../stepText';
import { fake2d, fakeGL } from './fakeview';

/** 해석 워커 대신(같은 해석 함수 — menukeys474 꼴) */
class FakeWorker {
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  terminated = false;
  postMessage(m: { id: number; type: string; name?: string; bytes?: ArrayBuffer; options?: ParseOptions }): void {
    const say = (data: unknown): void => void (!this.terminated && this.onmessage?.({ data }));
    if (m.type === 'parse')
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
/** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, menukeys474와 같음) */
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

describe('511차 실제 앱: 같은 일을 하는 길은 같은 결과', () => {
  let root: HTMLElement;
  let app: StepApp;
  let unlocalize: (() => void) | null = null;
  let narrowOn = false;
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
    // 폭 조건(max-width)만 바꿀 수 있게 — 손가락(pointer: coarse)은 늘 아님(마우스)
    g.matchMedia = (q: string) => ({
      media: q,
      get matches(): boolean {
        return narrowOn && q.includes('max-width');
      },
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
    narrowOn = false;
    closeMenu();
    unlocalize?.();
    root?.remove();
    document.body.replaceChildren();
    history.replaceState(null, '', '/');
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
  });


  /** 앱이 쓰는 꼴만 가진 파일(jsdom File에는 arrayBuffer가 없다 — progress350과 같음) */
  const fileOf = (name: string, bytes: Uint8Array): File =>
    ({ name, size: bytes.length, type: '', lastModified: 0, arrayBuffer: async () => bytes.slice().buffer, slice: (s?: number, e?: number) => ({ arrayBuffer: async () => bytes.slice(s, e).buffer }) }) as unknown as File;
  const inner = (): { hi: { ids?: readonly string[] | null; face?: unknown }; panel: { setTab(t: PanelTab): void } } => app as unknown as { hi: { ids?: readonly string[] | null; face?: unknown }; panel: { setTab(t: PanelTab): void } };

  it('① 바디가 둘인 부품: 면 고르기를 끈 뒤 강조도 3D 부품 고르기·모델 트리와 같이 부품 통째(숨기기·격리가 쓰는 것과 같음)', async () => {
    const w = new StepText();
    const mm = w.context('mm');
    const asm = w.product('asm', [w.ax2([0, 0, 0])], mm, 'SHAPE_REPRESENTATION');
    w.place(asm, w.product('two', [cube(w, 10).solid, cube(w, 5).solid], mm), w.ax2([0, 0, 0]), 't');
    w.place(asm, w.product('one', [cube(w, 10).solid], mm), w.ax2([40, 0, 0]), 'o');
    expect(await app.openFile(fileOf('two.stp', w.bytes()), false)).toBe(true);
    await settle();
    const d = app.doc!;
    const two = d.products[0]!.children[0]!.meshIds;
    expect(two).toHaveLength(2);
    const hit = { kind: 'mesh', id: two[0]!, index: 0, point: [0, 0, 0] } as unknown as Pick3d;
    const face = (): void => {
      app.toggleFaceMode(true);
      app.onPick(hit);
      expect([!!d.face, !!inner().hi.face], '면을 고름').toEqual([true, true]);
    };
    const ways: [string, () => void][] = [
      ['3D 부품 고르기', () => app.onPick(hit)],
      ['모델 트리', () => app.selectKey('0/0')],
      ['면 고르기를 끔', () => (face(), app.toggleFaceMode(false))],
      ['고르기 메뉴 「부품」', () => (face(), app.setPickUnit('part'))],
      ['여러 개 고르기를 켬', () => (face(), app.toggleMultiPick(true), app.toggleMultiPick(false))],
    ];
    const got = ways.map(([name, run]) => {
      app.selectKey(null);
      run();
      return [name, d.selKey, selectionItemIds(d), [...(inner().hi.ids ?? [])]];
    });
    expect(got).toEqual(ways.map(([name]) => [name, '0/0', two, two]));
  }, 30_000);

  it('② 표현 PMI를 「숨기기」(H)로 숨겨도 PMI 탭 상자가 따르고, 상자 · 「표현 PMI 보이기」 · 저장된 보기 · 「모두 보이기」로 되돌아온다', async () => {
    expect(await app.openSample()).toBe(true);
    await settle();
    const d = app.doc!;
    const v = app.viewer!;
    const ids = d.pmi.presentations.map((p) => p.id);
    expect(ids.length).toBeGreaterThan(1);
    inner().panel.setTab('pmi');
    await settle();
    const all = (): HTMLInputElement => root.querySelector<HTMLInputElement>('.all-check input')!;
    const boxes = (): HTMLInputElement[] => [...root.querySelectorAll<HTMLInputElement>('.pmi-grid .vgrid-row input[type=checkbox]')];
    /** [3D에 보임, 상자, 「표현 PMI 보이기」(켜짐·섞임)] */
    const state = (): unknown[] => [ids.map((id) => v.isVisible(id)), boxes().map((b) => b.checked), [all().checked, all().indeterminate]];
    const on = [ids.map(() => true), ids.map(() => true), [true, false]];
    const off = [ids.map((_, i) => i > 0), ids.map((_, i) => i > 0), [false, true]];
    const byH = (): void => {
      app.selectItems([ids[0]!], 'PMI');
      expect(app.hideSelection()).toBe(true);
    };
    expect(state()).toEqual(on);
    const backs: [string, () => void][] = [
      ['상자', () => boxes()[0]!.click()],
      ['표현 PMI 보이기', () => all().click()],
      ['저장된 보기', () => app.applySavedView(d.pmi.views[0]!)],
      ['모두 보이기', () => app.showAll()],
    ];
    const got: unknown[] = [];
    for (const [name, back] of backs) {
      byH();
      await settle();
      const hidden = state();
      back();
      await settle();
      got.push([name, hidden, state()]);
      app.showAll();
      await settle();
    }
    expect(got).toEqual(backs.map(([name]) => [name, off, on]));
    // 대조: 상자로 숨긴 것도 같은 상태
    boxes()[0]!.click();
    await settle();
    expect(state()).toEqual(off);
    boxes()[0]!.click();
    await settle();
    expect(state()).toEqual(on);
  }, 60_000);
});
