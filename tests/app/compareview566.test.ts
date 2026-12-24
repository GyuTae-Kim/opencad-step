// @vitest-environment jsdom
/**
 * 566차: 실제 앱(jsdom)에서 — 앞 판과 견주기의 화면(src/app/compareview.ts). 셈은 tests/compare566.test.ts.
 * 567차: 모양이 바뀐 줄을 누르면 그 아래에 달라진 면을 적고 그 면만 강조한다(셈은 tests/facediff567.test.ts).
 * 568차: 치수 · 공차 · 색 · 재질 · 속성이 달라진 것(셈은 tests/attrdiff568.test.ts).
 * 569차: 삼각형으로만 적은 부품(셈은 tests/meshskin569.test.ts).
 * 정보 탭에서 파일을 골라 켜고, 줄 · 이전/다음 · 3D로 오가고, 갈래를 끄고, CSV로 저장한다. 끄거나 다른 파일을 열면 켜기 전과 같다. 멈추기와 오류.
 * ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 마감 안 DOM 조용함뿐. 18번: 파일 끝에 전역 · 가짜를 되돌린다.
 */
import type { Pick3d } from 'opencad-viewer3d';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { compareFiles, type CompareRequest, ReadFailed, type RowDetail } from '../../src/app/comparejob';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { packSceneNormals } from '../../src/app/normals';
import type { LookInput } from '../../src/app/looks';
import type { Panel } from '../../src/app/panel';
import { translate } from '../../site/i18n.mjs';
import { blind, bolt, plate, ring4, shift, through, write, type Node } from '../comparecheck';
import { panel as panelOf, shaft } from '../facecheck';
import { drilled } from '../holeText';
import { inked, soupOf } from '../skincheck';
import { dress, type Mark, part } from '../speccheck';
import { cube } from '../stepText';
import { fake2d, fakeGL } from './fakeview';
import { fastApp } from './idle';

/** 견주기 워커가 할 일: 답하기 · 붙잡기 · 메모리 모자람 · 워커 파일을 받지 못함 */
let how: 'answer' | 'hold' | 'memory' | 'gone' | 'later' = 'answer';
const made: FakeWorker[] = [];
/** 해석 · 견주기 워커 대신(같은 함수 — 구조 복제로 건넨다) */
class FakeWorker {
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  terminated = false;
  detail: ((row: number) => RowDetail) | null = null;
  constructor(_: unknown, readonly opts?: { name?: string }) {
    made.push(this);
  }
  postMessage(m: { id: number; type?: string; name?: string; bytes?: ArrayBuffer; options?: object }): void {
    const say = (data: unknown): void => void (!this.terminated && this.onmessage?.({ data }));
    if (this.opts?.name === 'opencad-step-compare') {
      const req = m as unknown as CompareRequest;
      const { row } = m as { row?: number };
      if (row !== undefined) return void (how !== 'later' && setTimeout(() => say({ id: m.id, type: 'detail', row, detail: this.detail!(row) }), 0));
      setTimeout(() => {
        say({ id: m.id, type: 'progress', fraction: 0.25, stage: '앞 판을 읽는 중' });
        if (how === 'answer' || how === 'later')
          void compareFiles(req, () => {}, (fn) => (this.detail = fn)).then(
            (result) => say({ id: m.id, type: 'done', result }),
            (e: unknown) => say({ id: m.id, type: 'error', message: (e as Error).message, ...(e instanceof ReadFailed ? { side: e.side } : {}) }),
          );
        else if (how === 'memory') say({ id: m.id, type: 'error', message: 'Array buffer allocation failed' });
        else if (how === 'gone') this.onerror?.(new Event('error', { cancelable: true }));
      }, 0);
    } else if (m.type === 'parse')
      setTimeout(
        () =>
          void parseStepFile(m.name!, m.bytes!, () => {}, m.options).then((result) => {
            packSceneNormals(result.scene);
            say({ id: m.id, type: 'done', result });
          }),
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
let fast: ReturnType<typeof fastApp>;
/** 앱이 할 일이 없을 때까지(idle.ts) */
const settle = (): Promise<void> => fast.settle();
const saves: string[] = [];
const blobs: Blob[] = [];
const plain = (s: string | null | undefined): string => (s ?? '').replace(/[\u2066-\u2069]/g, '').trim();

// 판의 구멍을 옮기고, 볼트를 25 mm 올리고, 볼트 하나를 빼고, 상자를 더하고, 고리의 이름을 바꿨다. 덮개는 그대로다
const [stock, ring] = [bolt(), ring4(0)];
const box: Node['solid'] = (w) => cube(w, 12).solid;
const kit = (...kids: Node[]): Node => ({ name: '조립', kids });
const cap: Node = { name: '덮개', solid: ring4(30), at: shift(0, 500, 0) };
const WAS = write(kit({ name: '판', solid: plate() }, { name: '볼트', solid: stock, at: shift(200, 0, 0) }, { name: '볼트', solid: stock, at: shift(230, 0, 0) }, { name: '고리', solid: ring, at: shift(0, 300, 0) }, cap));
const parts = (name: string): Node[] => [{ name: '판', solid: plate(4) }, { name: '볼트', solid: stock, at: shift(200, 0, 25) }, { name, solid: ring, at: shift(0, 300, 0) }, { name: '상자', solid: box, at: shift(-90, 0, 0) }, cap];
const NOW = write(kit(...parts('새 고리')));

const NAMED = write(kit(...parts('링')));
// 판만 다른 앞 판: 5 mm 짧고, 막힌 구멍이 지름 7이고, 구멍이 하나 더 있다
const TWO_WAS = write(kit({ name: '판', solid: (w) => drilled(w, [75, 50, 8], [[10, 10, through(3, 8)], [34, 25, blind(3.5, 8, 5)], [70, 40, through(3, 8)], [50, 10, through(2.5, 8)]]) }, ...parts('새 고리').slice(1)));

// 568차: 모양이 같은 판(지름 공차 · 윗면의 평면도와 색)과 축(재질 · 밀도 · 속성), 구멍을 옮긴 판(공차도), 조립에 붙은 치수. 덮개는 그대로다
const [flatPlate, holed, holedNow] = [45, 45, 48].map((x, i) => panelOf({ size: [60, 40 + 5 * Math.min(i, 1), 10], corner: [0, 0, 0, 0], bores: [{ id: 'a', at: [15, 20], r: 3 }, { id: 'b', at: [x, 25], r: 4 }] })) as [ReturnType<typeof panelOf>, ReturnType<typeof panelOf>, ReturnType<typeof panelOf>];
const WALL = flatPlate.tags.indexOf('구멍 a');
const TOP = flatPlate.tags.indexOf('위');
const spec = (now: boolean): string => {
  const bore = (tol: [number, number]): Mark => ({ type: 'DIMENSIONAL_SIZE', name: 'diameter', at: ['구멍 a'], value: 6, tol });
  const flat = (value: number): Mark => ({ type: 'FLATNESS_TOLERANCE', at: ['위'], value });
  const gap: Mark = { type: 'DIMENSIONAL_LOCATION', name: 'linear distance', at: [`판/${TOP}`, '축/0'], value: now ? 151 : 150 };
  return write({
    ...kit(
      part('판', flatPlate, { marks: [bore(now ? [-0.05, 0.2] : [-0.05, 0.1]), flat(now ? 0.02 : 0.05)], colors: { '': [0.5, 0.5, 0.5], 위: now ? [0, 0, 1] : [1, 0, 0] } }),
      part('축', shaft({ steps: [[5, 10], [8, 30]] }), { material: now ? 'SUS304' : 'S45C', rho: now ? 7930 : 7850, ...(now ? { items: [['Finish', 'Paint']] } : {}) }, shift(200, 0, 0)),
      part('구멍판', now ? holedNow : holed, { marks: [flat(now ? 0.02 : 0.05)] }, shift(0, 100, 0)),
      cap,
    ),
    dress: dress({ marks: [gap] }, []),
  });
};
// 569차: 삼각형으로만 적은 판(구멍을 4 mm 옮김) · 볼트(둥근 면을 다르게 나눔) · 고리(앞 판은 정확한 면). 덮개는 그대로다
const skins = (now: boolean): string =>
  write(kit({ name: '판', solid: inked(soupOf(plate(now ? 4 : 0))) }, { name: '볼트', solid: inked(soupOf(stock, now ? 9 : 15)), at: shift(200, 0, 0) }, { name: '고리', solid: now ? inked(soupOf(ring)) : ring, at: shift(0, 300, 0) }, { ...cap, solid: inked(soupOf(cap.solid!)) }));

describe('566차 실제 앱: 앞 판과 견주기', () => {
  let root: HTMLElement;
  let app: StepApp;
  let unlocalize: (() => void) | null = null;
  const saved = { worker: g.Worker, getContext: HTMLCanvasElement.prototype.getContext, rect: Element.prototype.getBoundingClientRect, ro: g.ResizeObserver, mm: g.matchMedia, buf: Blob.prototype.arrayBuffer, stream: Blob.prototype.stream, click: HTMLAnchorElement.prototype.click, url: URL.createObjectURL, revoke: URL.revokeObjectURL };

  beforeAll(async () => {
    fast = fastApp();
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저
    await import('opencad-viewer3d/mergegl');
    await import('opencad-viewer3d/pickpreview');
    await import('../../src/app/viewerkit');
    await import('../../src/app/tangent');
    await import('../../src/app/export');
    await import('../../src/app/compareview');
    g.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
    // 움직임을 줄인 설정: 카메라가 곧바로 간다
    g.matchMedia = (q: string) => ({ media: q, matches: q.includes('reduced-motion'), addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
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

  const panel = (): Panel => (app as unknown as { panel: Panel }).panel;
  const open = async (): Promise<void> => {
    expect(await app.openFile(new File([NOW], 'v2.stp'))).toBe(true);
    app.togglePanel(true);
    await settle();
  };
  const button = (text: string): HTMLButtonElement => [...document.querySelectorAll<HTMLButtonElement>('.panel-body button')].find((b) => b.textContent === text)!;
  const tabs = (): string[] => [...document.querySelectorAll('.panel [role=tab]')].map((x) => plain(x.textContent));
  const list = (): string[] => [...document.querySelectorAll('.cmp-row')].map((b) => [...b.children].slice(1).map((c) => plain(c.textContent)).join(' / '));
  const status = (): string => plain(document.querySelector('.cmp-status')?.textContent);
  const at = (): string => `${plain(document.querySelector('.cmp-at')?.textContent)} ${[...document.querySelectorAll('.cmp-row[aria-current]')].map((x) => plain(x.querySelector('.cmp-name')!.textContent)).join()}`;
  const idsOf = (name: string): string[] => app.doc!.scene.meshes.filter((m) => m.name?.startsWith(name)).map((m) => m.id);
  /** 정보 탭의 단추로 앞 판을 고른다 */
  const choose = async (text: string, name = 'v1.stp', from = '앞 판과 견주기…'): Promise<void> => {
    if (from === '앞 판과 견주기…') panel().setTab('info');
    button(from).click();
    const input = document.querySelector<HTMLInputElement>('.panel-body input[type=file]')!;
    Object.defineProperty(input, 'files', { value: [new File([text], name)] });
    input.dispatchEvent(new Event('change'));
    await settle();
  };
  /** 견주기 탭의 앱 글(least개보다 많다) 가운데 한국어가 남는 것(파일 글은 빼고) */
  const untold = (least: number): string[] => {
    const texts = [...document.querySelectorAll('.panel-body')].flatMap((b) => {
      const w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
      const out: string[] = [];
      for (let n = w.nextNode(); n; n = w.nextNode()) if (!n.parentElement!.closest('[translate=no]') && /[가-힣]/.test(n.textContent!) && !/[\u2066-\u2069]/.test(n.textContent!)) out.push(n.textContent!);
      return out;
    });
    expect(texts.length).toBeGreaterThan(least);
    return ['en', 'ja', 'zh-CN', 'de'].flatMap((l) => texts.filter((t) => /[가-힣]/.test(translate(t, l) as string)).map((t) => `${l}: ${t}`));
  };
  /** 켜기 전과 견줄 화면 상태 */
  const state = (): unknown => {
    const d = app.doc!;
    return structuredClone({
      hidden: [...d.vis.userHidden], iso: d.vis.isolated && [...d.vis.isolated], dim: d.dim && [...d.dim], opacity: [...d.opacity], explode: d.explode,
      sel: d.selKey, body: d.body, items: d.items, hi: { ...app.hi, ids: [...(app.hi.ids ?? [])] }, mode: app.renderMode, cam: app.viewer!.getCamera(), tab: d.panelTab, tabs: tabs(),
      shown: d.scene.meshes.map((m) => app.isVisible(m.id)),
    });
  };
  it('고른 앞 판과 견주어 달라진 부품을 줄로 보이고, 끄면 켜기 전과 같다', async () => {
    const d = app.doc!;
    // 켜기 전: 상자를 숨기고, 판을 고르고, 덮개를 옅게, 분해해 둔다
    d.vis.userHidden.add(idsOf('상자')[0]!);
    app.applyVisibility();
    app.selectItems(idsOf('판'), '판', false);
    d.opacity.set(idsOf('덮개')[0]!, 0.4);
    app.setExplode(0.5);
    app.setRenderMode('shaded');
    panel().setTab('info');
    await settle();
    const before = state();
    const looks = vi.spyOn(app.viewer!, 'setItemLooks');
    const [set, drop] = [vi.spyOn(app.viewer!, 'setMesh'), vi.spyOn(app.viewer!, 'removeMesh')];
    await choose(WAS);
    expect(tabs().at(-1)).toBe('견주기');
    // 모양이 바뀐 줄이 있으면 달라진 면을 물으려고 워커를 남긴다
    expect(made.at(-1)).toMatchObject({ opts: { name: 'opencad-step-compare' }, terminated: false });
    expect(status()).toBe('차이 5건을 찾았습니다. 그대로인 부품은 1개입니다.');
    expect(list()).toEqual([
      '모양 바뀜 / 판 / 부피는 같고 면의 모양이나 자리가 다릅니다.',
      '옮김 / 볼트 / 25 mm 옮겨졌습니다.',
      '더해짐 / 상자 / ',
      '빠짐 / 볼트 / ',
      '이름 바뀜 / 새 고리 / 이름 고리 → 새 고리',
    ]);
    // 숨긴 상자도 켜고, 색 · 겹친 형상을 넣는다
    expect(d.scene.meshes.every((m) => app.isVisible(m.id))).toBe(true);
    expect([app.renderMode, d.explode, d.selKey, d.items]).toEqual(['shadedEdges', 0, null, null]);
    expect(set.mock.calls.map(([m]) => m.id).filter((id) => id.startsWith('cmp-')).sort()).toEqual(['cmp-changed', 'cmp-moved', 'cmp-removed']);
    const last = new Map<string, { color?: unknown; opacity?: number | null }>();
    for (const [l] of looks.mock.calls) for (const [id, x] of l) last.set(id, { ...last.get(id), ...x });
    const look = (name: string): unknown => [last.get(idsOf(name)[0]!)?.opacity, (last.get(idsOf(name)[0]!)?.color as number[] | null | undefined)?.slice(0, 3)];
    expect({ 판: look('판'), 볼트: look('볼트'), 상자: look('상자'), 덮개: look('덮개') }).toEqual({ 판: [0.6, [0.56, 0.22, 0.82]], 볼트: [0.75, [0.02, 0.52, 0.44]], 상자: [0.75, [0.08, 0.45, 0.95]], 덮개: [0.12, undefined] });
    button('견주기 끄기').click();
    await settle();
    expect(made.at(-1)!.terminated).toBe(true);
    expect(drop.mock.calls.map(([id]) => id).filter((id) => id.startsWith('cmp-')).sort()).toEqual(['cmp-changed', 'cmp-moved', 'cmp-removed']);
    expect(!d.compare).toBe(true);
    expect(state()).toEqual(before);
    [looks, set, drop].forEach((s) => s.mockRestore());
    // 되돌림
    d.vis.userHidden.clear();
    app.applyVisibility();
    d.opacity.clear();
    app.setExplode(0);
    app.setRenderMode('shadedEdges');
    app.selectItems(null, '');
  });

  it('줄 · 이전/다음 · 3D로 오가고, 갈래를 끄면 그 줄이 빠진다', async () => {
    const start = app.viewer!.getCamera();
    await choose(WAS);
    const d = app.doc!;
    const rows = (): HTMLButtonElement[] => [...document.querySelectorAll<HTMLButtonElement>('.cmp-row')];
    expect(at()).toBe('– / 5 ');
    rows()[1]!.click();
    await settle();
    expect(at()).toBe('2 / 5 볼트');
    expect(d.selKey).not.toBeNull();
    expect(app.hi.ids).toEqual(idsOf('볼트'));
    // 앞 자리의 모서리(볼트가 25 mm 아래에 있던 자리)
    const z = [...app.hi.old!.segs].filter((_, i) => i % 3 === 2).map((v) => v + app.hi.old!.origin[2]);
    expect([Math.min(...z), Math.max(...z)].map((v) => Math.round(v * 1000) / 1000)).toEqual([0, 25]);
    expect(app.viewer!.getCamera().target).not.toEqual(start.target);
    document.querySelector<HTMLButtonElement>('.cmp-next')!.click();
    expect(at()).toBe('3 / 5 상자');
    document.querySelector<HTMLButtonElement>('.cmp-prev')!.click();
    document.querySelector<HTMLButtonElement>('.cmp-prev')!.click();
    document.querySelector<HTMLButtonElement>('.cmp-prev')!.click();
    expect(at()).toBe('5 / 5 새 고리');
    // 3D: 색이 든 판, 겹쳐 그린 빠진 볼트. 그대로인 덮개는 앱의 고르기로
    const press = (id: string, index = 0): void => (app as unknown as { pickCb(p: Pick3d | null, e: object): void }).pickCb({ kind: 'mesh', id, index, point: [0, 0, 0] } as Pick3d, { clicks: 1, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false });
    panel().setTab('tree');
    press(idsOf('판')[0]!);
    expect([d.panelTab, at()]).toEqual(['cmp', '1 / 5 판']);
    press('cmp-removed');
    expect([at(), d.selKey, app.hi.ids]).toEqual(['4 / 5 볼트', null, []]);
    // 다른 것을 고르면 지금 차이의 표시가 사라진다
    app.selectItems(idsOf('덮개'), '덮개', false);
    await settle();
    expect(at()).toBe('– / 5 ');
    // 빠짐을 끈다
    const opt = [...document.querySelectorAll<HTMLLabelElement>('.cmp-opt')].find((l) => l.textContent!.startsWith('빠짐'))!;
    const vis = vi.spyOn(app.viewer!, 'setItemVisible');
    opt.querySelector('input')!.click();
    expect(vis.mock.calls).toEqual([['cmp-removed', false]]);
    vis.mockRestore();
    expect(list().map((x) => x.split(' / ')[0])).toEqual(['모양 바뀜', '옮김', '더해짐', '이름 바뀜']);
    button('견주기 끄기').click();
    await settle();
    // 견주기가 옮긴 카메라는 켜기 전 자리로
    const now = app.viewer!.getCamera();
    expect(now.target.map((v, i) => Math.abs(v - start.target[i]!) < 1e-6)).toEqual([true, true, true]);
    app.selectItems(null, '');
  });

  it('모양이 바뀐 줄을 누르면 달라진 면을 적고 그 면만 강조한다', async () => {
    const faces = (): string[] => [...document.querySelectorAll('.cmp-row[aria-current] + .cmp-faces .cmp-face')].map((b) => [...b.children].map((c) => plain(c.textContent)).join(' / '));
    const lit = (): unknown => [...(app.hi.ranges as ReadonlyMap<string, { start: number; count: number }[]>)].map(([id, l]) => {
      // 강조한 삼각형이 든 면(면 표의 차례)
      const t = app.doc!.faces!.tables[app.doc!.faces!.tableOf.get(id)!]!.triStart;
      return [id, l.map((r) => [...t].findIndex((v, i) => v === r.start && t[i + 1] === r.start + r.count))];
    });
    const looks = vi.spyOn(app.viewer!, 'setItemLooks');
    const seen = (): unknown[] => {
      const look = looks.mock.calls.flatMap(([l]) => [...l]).filter(([id]) => id === plate1).at(-1)?.[1];
      return [look?.opacity, look?.color ? '색' : '색 없음'];
    };
    const shows = vi.spyOn(app.viewer!, 'setItemVisible');
    const shown = (): unknown => shows.mock.calls.filter(([id]) => id === 'cmp-now').at(-1)?.[1];
    // 짙게 덧그린 그물: 삼각형 수와 지금 문서 좌표의 상자
    const over = (): unknown => {
      const m = app.viewer!.scene!.meshes.find((x) => x.id === 'cmp-now');
      return m && [m.indices!.length / 3, [0, 1, 2].flatMap((k) => [Math.min, Math.max].map((f) => Math.round(f(...[...m.positions].filter((_, i) => i % 3 === k)) + m.origin![k]!)))];
    };
    const count = (...f: number[]): number => f.reduce((n, x) => n + start[x + 1]! - start[x]!, 0);
    how = 'later';
    await choose(TWO_WAS);
    expect(status()).toBe('차이 1건을 찾았습니다. 그대로인 부품은 4개입니다.');
    const plate1 = idsOf('판')[0]!;
    document.querySelector<HTMLButtonElement>('.cmp-row')!.click();
    await settle();
    // 답이 오기 전: 부품을 강조하고 찾는 중이라고 한다
    expect([app.hi.ids, plain(document.querySelector('.cmp-faces')!.textContent)]).toEqual([[plate1], '달라진 면을 찾는 중']);
    const start = app.doc!.faces!.tables[app.doc!.faces!.tableOf.get(plate1)!]!.triStart;
    const w = made.at(-1)!;
    w.onmessage!({ data: { id: 0, type: 'detail', row: 0, detail: w.detail!(0) } });
    // 종이에 넣을 그림을 물을 수 있게 끌 때까지 남긴다(570차)
    expect(w.terminated).toBe(false);
    expect(faces()).toEqual(['구멍 / 지름 7 → 8 mm', '구멍 Ø5 mm / 빠짐', '평면 / 마주 보는 면까지 75 → 80 mm / 5 mm 옮겨졌습니다.']);
    // 막힌 구멍의 벽과 바닥(7 · 8), 옆면(5). 앞 판의 면은 빠진 구멍까지 테두리 선으로
    expect(lit()).toEqual([[plate1, [7, 8, 5]]]);
    // 부품은 색 없이 옅게, 그 면만 갈래 색으로 덧그린다
    expect([app.hi.ids, seen(), over()]).toEqual([undefined, [0.25, '색 없음'], [count(7, 8, 5), [30, 80, 0, 50, 0, 8]]]);
    // 분해하면 제자리에 남을 덧그림을 거두고 부품에 색을 준다
    app.setExplode(0.5);
    expect([shown(), seen()]).toEqual([false, [0.6, '색']]);
    app.setExplode(0);
    expect([shown(), seen()]).toEqual([true, [0.25, '색 없음']]);
    // 부품을 숨기면 덧그린 면도
    app.setItemsVisible([plate1], false);
    expect(shown()).toBe(false);
    app.setItemsVisible([plate1], true);
    expect(shown()).toBe(true);
    const span = (): number[] => {
      const { segs, origin } = app.hi.old!;
      return [0, 1, 2].flatMap((k) => {
        const v = [...segs].filter((_, i) => i % 3 === k).map((x) => x + origin[k]!);
        return [Math.min(...v), Math.max(...v)].map((x) => Math.round(x * 10) / 10);
      });
    };
    expect(span()).toEqual([30.5, 75, 0, 50, 0, 8]);
    const cam = app.viewer!.getCamera();
    // 빠진 구멍: 지금 문서에는 칠할 면이 없고 앞 판의 테두리만
    document.querySelectorAll<HTMLButtonElement>('.cmp-face')[1]!.click();
    await settle();
    expect([lit(), over(), span()]).toEqual([[], undefined, [47.5, 52.5, 7.5, 12.5, 0, 8]]);
    expect(document.querySelector('.cmp-face[aria-current]')!.textContent).toContain('빠짐');
    expect(app.viewer!.getCamera().target).not.toEqual(cam.target);
    // 3D에서 달라진 면을 누르면 그 줄로, 같은 부품의 다른 면이면 다시 모두
    const press = (face: number): void => (app as unknown as { pickCb(p: Pick3d | null, e: object): void }).pickCb({ kind: 'mesh', id: plate1, index: start[face]!, point: [0, 0, 0] } as Pick3d, { clicks: 1, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false });
    press(5);
    expect([lit(), document.querySelector('.cmp-face[aria-current]')!.textContent]).toEqual([[[plate1, [5]]], expect.stringContaining('평면')]);
    press(0);
    expect([lit(), document.querySelector('.cmp-face[aria-current]')]).toEqual([[[plate1, [7, 8, 5]]], null]);
    // 다른 것을 고르면 목록을 거두고 갈래의 색으로
    app.selectItems(null, '');
    await settle();
    expect([document.querySelector('.cmp-faces'), over(), seen()]).toEqual([null, undefined, [0.6, '색']]);
    how = 'answer';
    // 워커가 멈췄으면 그렇게 말하고, 줄은 부품을 강조한 채 둔다
    await choose(TWO_WAS, 'v1.stp', '다른 파일 고르기…');
    made.at(-1)!.onerror!(new ErrorEvent('error', { message: '', cancelable: true }));
    document.querySelector<HTMLButtonElement>('.cmp-row')!.click();
    await settle();
    expect(plain(document.querySelector('.cmp-faces')!.textContent)).toContain('견주기 워커가 멈췄습니다');
    expect(app.hi.ids).toEqual([plate1]);
    looks.mockRestore();
    shows.mockRestore();
    button('견주기 끄기').click();
    await settle();
    app.selectItems(null, '');
  });

  it('차이 목록을 CSV로 저장하고, 네 언어에서 한국어가 남지 않는다', async () => {
    await choose(WAS);
    button('차이 목록 CSV로 저장').click();
    await settle();
    expect(saves.at(-1)).toBe('v2-compare.csv');
    const csv = new TextDecoder().decode(await blobs.at(-1)!.arrayBuffer()).trimEnd().split('\r\n');
    expect(csv[0]).toBe('달라진 것,이름 (지금),이름 (앞 판),개수,옮긴 거리 (mm),돌린 각 (°),부피 (앞 판) (mm³),부피 (지금) (mm³),값 (앞 판),값 (지금),비고');
    expect(csv.slice(1).map((l) => l.replace(/(\d+\.\d)\d+/g, '$1'))).toEqual([
      expect.stringMatching(/^모양 바뀜,판,판,1,,,(\d+\.\d),\1,,,$/),
      '달라진 면,판,판,1,4,,,,,,구멍 Ø8 mm',
      '옮김,볼트,볼트,1,25,0,,,,,',
      '더해짐,상자,,1,,,,,,,',
      '빠짐,,볼트,1,,,,,,,',
      '이름 바뀜,새 고리,고리,1,,,,,,,',
    ]);
    // 달라진 면의 목록까지 펴고, 견주기 탭의 앱 글을 모두 옮긴다(파일 글은 빼고)
    document.querySelector<HTMLButtonElement>('.cmp-row')!.click();
    expect(document.querySelectorAll('.cmp-face')).toHaveLength(1);
    expect(untold(28)).toEqual([]);
    button('견주기 끄기').click();
    await settle();
  });

  it('569차: 삼각형으로만 적은 부품도 바뀐 자리를 짚어 칠하고, 가릴 수 없는 부품은 까닭과 벌어진 거리를 말한다', async () => {
    expect(await app.openFile(new File([skins(true)], 'skin2.stp'))).toBe(true);
    app.togglePanel(true);
    await settle();
    await choose(skins(false), 'skin1.stp');
    expect(status()).toBe('차이 1건을 찾았습니다. 그대로인 부품은 1개입니다. 견주지 못한 것이 2건 있습니다.');
    expect(list()).toEqual([
      '모양 바뀜 / 판 / 부피는 같고 면의 모양이나 자리가 다릅니다.',
      expect.stringMatching(/^견주지 못함 \/ 볼트 \/ 둥근 면을 서로 다르게 나눈 삼각형이라 같은 모양인지 가릴 수 없습니다\. · 두 겉이 가장 멀리 벌어진 곳은 0\.\d+ mm입니다\.$/),
      expect.stringMatching(/^견주지 못함 \/ 고리 \/ 한쪽 파일은 정확한 면으로, 다른 쪽은 삼각형으로 적어 둥근 면이 같은지 가릴 수 없습니다\. · 두 겉이 가장 멀리 벌어진 곳은 0\.\d+ mm입니다\.$/),
    ]);
    document.querySelector<HTMLButtonElement>('.cmp-row')!.click();
    await settle();
    const over = (): unknown => {
      const m = app.viewer!.scene!.meshes.find((x) => x.id === 'cmp-now');
      return m && [0, 1, 2].flatMap((k) => [Math.min, Math.max].map((f) => 5 * Math.round((f(...[...m.positions].filter((_, i) => i % 3 === k)) + m.origin![k]!) / 5)));
    };
    const old = (): number[] => [0, 1, 2].flatMap((k) => [Math.min, Math.max].map((f) => 5 * Math.round((f(...[...app.hi.old!.segs].filter((_, i) => i % 3 === k)) + app.hi.old!.origin[k]!) / 5)));
    // 막힌 구멍(반지름 4, 깊이 5)만(5 mm 눈금으로): 지금 자리는 칠하고 앞 자리는 선으로
    expect([plain(document.querySelector('.cmp-faces')!.textContent), over(), old(), app.hi.ids]).toEqual([
      expect.stringMatching(/^달라진 자리 가장 크게 어긋난 곳 [\d.]+ mm 강조한 곳이 .*삼각형으로 적은 형상이라 구멍 지름 같은 치수는 적지 않습니다\.$/),
      [25, 40, 20, 30, 5, 10],
      [25, 40, 20, 30, 5, 10],
      undefined,
    ]);
    document.querySelector<HTMLButtonElement>('.cmp-face')!.click();
    expect(over()).toEqual([25, 40, 20, 30, 5, 10]);
    // 3D에서 그 부품을 누르면 다시 모두
    (app as unknown as { pickCb(p: Pick3d | null, e: object): void }).pickCb({ kind: 'mesh', id: idsOf('판')[0]!, index: 0, point: [0, 0, 0] } as Pick3d, { clicks: 1, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false });
    expect([over(), document.querySelector('.cmp-face[aria-current]')]).toEqual([[25, 40, 20, 30, 5, 10], null]);
    expect(untold(20)).toEqual([]);
    button('차이 목록 CSV로 저장').click();
    await settle();
    const csv = new TextDecoder().decode(await blobs.at(-1)!.arrayBuffer()).trimEnd().split('\r\n');
    expect(csv.slice(1).map((l) => l.replace(/(\d+\.\d)\d+/g, '$1').replace(/0\.\d/g, '0.#'))).toEqual([
      expect.stringMatching(/^모양 바뀜,판,판,1,,,(\d+\.\d),\1,,,$/),
      '달라진 면,판,판,1,,,,,,,달라진 자리 · 가장 크게 어긋난 곳 3.9 mm',
      '견주지 못함,볼트,볼트,1,,,,,,,둥근 면을 서로 다르게 나눈 삼각형이라 같은 모양인지 가릴 수 없습니다. 두 겉이 가장 멀리 벌어진 곳은 0.# mm입니다.',
      '견주지 못함,고리,고리,1,,,,,,,"한쪽 파일은 정확한 면으로, 다른 쪽은 삼각형으로 적어 둥근 면이 같은지 가릴 수 없습니다. 두 겉이 가장 멀리 벌어진 곳은 0.# mm입니다."',
    ]);
    button('견주기 끄기').click();
    await settle();
  });

  it('568차: 치수 · 공차 · 색 · 재질 · 속성이 달라진 부품을 줄로 적고, 누르면 무엇이 어떻게 바뀌었는지와 붙은 면을 보인다', async () => {
    expect(await app.openFile(new File([spec(true)], 'spec2.stp'))).toBe(true);
    app.togglePanel(true);
    await settle();
    const looks = vi.spyOn(app.viewer!, 'setItemLooks');
    await choose(spec(false), 'spec1.stp');
    expect(status()).toBe('차이 4건을 찾았습니다. 그대로인 부품은 1개입니다.');
    expect(list()).toEqual([
      '모양 바뀜 · 치수·공차 바뀜 / 구멍판 / 부피는 같고 면의 모양이나 자리가 다릅니다. · 달라진 치수·색·속성 1건',
      '치수·공차 바뀜 / 조립 / 위치 치수 linear distance 150 mm → 151 mm',
      '치수·공차 바뀜 · 색 바뀜 / 판 / 크기 치수 diameter 공차 +0.1/-0.05 mm → +0.2/-0.05 mm · 외 2개',
      '재질 바뀜 · 속성 바뀜 / 축 / 재질 S45C → SUS304 · 외 2개',
    ]);
    const legend = [...document.querySelectorAll<HTMLLabelElement>('.cmp-opt')].map((x) => plain(x.textContent));
    expect(legend).toEqual(['모양 바뀜1', '치수·색·속성 바뀜3']);
    const rows = (): HTMLButtonElement[] => [...document.querySelectorAll<HTMLButtonElement>('.cmp-row')];
    /** 고른 줄 아래의 목록들 */
    const lists = (): string[][] => [...document.querySelectorAll('.cmp-faces')].map((b) => [...b.querySelectorAll('.cmp-face')].map((x) => plain(x.textContent).replace(/\s+/g, ' ')));
    const picked = (): string => plain(document.querySelector('.cmp-face[aria-current]')?.textContent).split(' ').slice(0, 2).join(' ');
    const lit = (): unknown => [...((app.hi.ranges ?? []) as ReadonlyMap<string, { start: number; count: number }[]>)].map(([id, l]) => {
      const t = app.doc!.faces!.tables[app.doc!.faces!.tableOf.get(id)!]!.triStart;
      return [app.doc!.scene.meshes.find((m) => m.id === id)!.name, l.map((r) => [...t].findIndex((v, i) => v === r.start && t[i + 1] === r.start + r.count))];
    });
    const over = (): unknown => looks.mock.calls.flatMap(([l]) => [...l]).filter(([id]) => id === 'cmp-now').at(-1)?.[1]?.edgeColor;
    const press = (name: string, face: number, clicks = 1): void => {
      const id = idsOf(name)[0]!;
      const t = app.doc!.faces!.tables[app.doc!.faces!.tableOf.get(id)!]!.triStart;
      (app as unknown as { pickCb(p: Pick3d | null, e: object): void }).pickCb({ kind: 'mesh', id, index: t[face]!, point: [0, 0, 0] } as Pick3d, { clicks, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false });
    };
    // 판: 붙은 면들을 그 갈래의 색으로
    rows()[2]!.click();
    await settle();
    expect(lists()).toEqual([['크기 치수 diameter 공차 +0.1/-0.05 mm → +0.2/-0.05 mm', '평면도 ⏥ 0.05 mm → 0.02 mm', '색 면 1개 #FF0000 → #0000FF']]);
    expect([at(), lit(), over()]).toEqual(['3 / 4 판', [['판', [WALL, TOP]]], [0.86, 0.12, 0.42, 1]]);
    expect([...document.querySelectorAll<HTMLElement>('.cmp-swatch')].map((x) => x.style.borderColor)).toEqual(['#ff0000', '#0000ff']);
    document.querySelectorAll<HTMLButtonElement>('.cmp-face')[0]!.click();
    expect([picked(), lit()]).toEqual(['크기 치수', [['판', [WALL]]]]);
    // 3D에서 윗면을 누를 때마다 그 면에 붙은 다음 것으로. 두 번 누르기의 둘째 누름은 넘기지 않는다
    press('판', TOP);
    const seen = [picked()];
    press('판', TOP);
    seen.push(picked());
    press('판', TOP, 2);
    seen.push(picked());
    press('판', TOP);
    seen.push(picked());
    expect(seen).toEqual(['평면도 ⏥', '색 면', '색 면', '평면도 ⏥']);
    // 아무것도 붙지 않은 면이면 다시 모두
    press('판', 0);
    expect([picked(), lit()]).toEqual(['', [['판', [WALL, TOP]]]]);
    // 재질처럼 부품의 것이면 부품을 강조한다
    rows()[3]!.click();
    await settle();
    expect(lists()).toEqual([['재질 S45C → SUS304', '밀도 7.85 g/cm³ → 7.93 g/cm³', '사용자 속성 Finish 더해짐 Paint']]);
    document.querySelectorAll<HTMLButtonElement>('.cmp-face')[1]!.click();
    expect([app.hi.ids, picked()]).toEqual([idsOf('축'), '밀도 7.85']);
    // 조립에 붙은 것: 고른 부품은 없고 걸친 두 부품의 면만
    rows()[1]!.click();
    await settle();
    expect([at(), lit(), app.doc!.selKey]).toEqual(['2 / 4 조립', [['판', [TOP]], ['축', [0]]], null]);
    // 모양도 바뀐 것: 바뀐 치수와 달라진 면을 두 목록으로. 처음에는 달라진 면을 강조한다
    rows()[0]!.click();
    await settle();
    expect(lists()).toEqual([['평면도 ⏥ 0.05 mm → 0.02 mm'], ['구멍 Ø8 mm 3 mm 옮겨졌습니다.']]);
    // 상태 칸에는 둘을 더한 수로
    expect([...document.querySelectorAll('.sr-only[role=status]')].map((x) => plain(x.textContent))).toContain('차이 2건을 찾았습니다.');
    const hole = holedNow.tags.indexOf('구멍 b');
    expect([lit(), over()]).toEqual([[['구멍판', [hole]]], [0.56, 0.22, 0.82, 1]]);
    press('구멍판', TOP);
    expect([picked(), lit(), over()]).toEqual(['평면도 ⏥', [['구멍판', [TOP]]], [0.86, 0.12, 0.42, 1]]);
    press('구멍판', hole);
    expect([picked(), lit(), over()]).toEqual(['구멍 Ø8', [['구멍판', [hole]]], [0.56, 0.22, 0.82, 1]]);
    expect(untold(28)).toEqual([]);
    button('차이 목록 CSV로 저장').click();
    await settle();
    const csv = new TextDecoder().decode(await blobs.at(-1)!.arrayBuffer()).trimEnd().split('\r\n');
    expect(csv.slice(1).map((l) => l.replace(/(\d+\.\d)\d{3,}/g, '$1'))).toEqual([
      expect.stringMatching(/^모양 바뀜 · 치수·공차 바뀜,구멍판,구멍판,1,/),
      '치수·공차 바뀜,구멍판,구멍판,1,,,,,0.05 mm,0.02 mm,평면도 ⏥',
      '달라진 면,구멍판,구멍판,1,3,,,,,,구멍 Ø8 mm',
      '치수·공차 바뀜,조립,조립,1,,,,,,,조립에 붙은 것입니다.',
      '치수·공차 바뀜,조립,조립,1,,,,,150 mm,151 mm,위치 치수 linear distance',
      '치수·공차 바뀜 · 색 바뀜,판,판,1,,,,,,,',
      // +로 시작하는 글은 표 프로그램이 식으로 읽지 않게 앞에 '를 둔다(CSV 공통)
      "치수·공차 바뀜,판,판,1,,,,,'+0.1/-0.05 mm,'+0.2/-0.05 mm,크기 치수 diameter · 공차",
      '치수·공차 바뀜,판,판,1,,,,,0.05 mm,0.02 mm,평면도 ⏥',
      '색 바뀜,판,판,1,,,,,#FF0000,#0000FF,색 · 면 1개',
      '재질 바뀜 · 속성 바뀜,축,축,1,,,,,,,',
      '재질 바뀜,축,축,1,,,,,S45C,SUS304,재질',
      '재질 바뀜,축,축,1,,,,,7.85 g/cm³,7.93 g/cm³,밀도',
      '속성 바뀜,축,축,1,,,,,,Paint,사용자 속성 Finish · 더해짐',
    ]);
    // 갈래를 끄면 그 줄들이 빠지고 3D의 색도 거둔다
    app.selectItems(null, '');
    await settle();
    expect(app.doc!.compare!.looks({ dim: null } as LookInput).colors?.size).toBe(3);
    [...document.querySelectorAll<HTMLLabelElement>('.cmp-opt')][1]!.querySelector('input')!.click();
    expect([list().length, app.doc!.compare!.looks({ dim: null } as LookInput).colors?.size]).toEqual([1, 1]);
    looks.mockRestore();
    button('견주기 끄기').click();
    await settle();
    await open();
  });

  it('같은 파일이면 달라진 것이 없다고 하고 보기를 그대로 둔다. 다른 파일을 이어서 고를 수 있다', async () => {
    const before = [app.renderMode, app.viewer!.getCamera()];
    await choose(NOW, 'same.stp');
    expect(status()).toBe('달라진 것이 없습니다. 그대로인 부품은 5개입니다.');
    expect(made.at(-1)!.terminated).toBe(true);
    expect(list()).toEqual([]);
    expect([app.renderMode, app.viewer!.getCamera()]).toEqual(before);
    // 이름만 바뀐 파일: 칠할 것이 없으니 나머지를 흐리게 하지 않는다
    await choose(NAMED, 'named.stp', '다른 파일 고르기…');
    expect(list()).toEqual(['이름 바뀜 / 새 고리 / 이름 링 → 새 고리']);
    document.querySelector<HTMLButtonElement>('.cmp-row')!.click();
    expect([at(), app.hi.ids]).toEqual(['1 / 1 새 고리', idsOf('새 고리')]);
    const seen = app.doc!.compare!.looks({ dim: null } as LookInput);
    expect(seen.dim).toBeNull();
    button('견주기 끄기').click();
    await settle();
    expect([app.renderMode, app.viewer!.getCamera(), app.doc!.selKey]).toEqual([...before, null]);
    await choose(WAS);
    expect(list()).toHaveLength(5);
    expect(tabs().filter((t) => t === '견주기')).toHaveLength(1);
    // 다른 파일을 열면 견주기도 끝난다
    const drop = vi.spyOn(app.viewer!, 'removeMesh');
    await open();
    expect([!app.doc!.compare, tabs().includes('견주기'), drop.mock.calls.filter(([id]) => id.startsWith('cmp-')).length]).toEqual([true, false, 3]);
    drop.mockRestore();
  });

  it('읽는 중에 취소하면 워커를 멈추고 정보 탭으로 돌아간다. 문서를 바꿔도 멈춘다', async () => {
    how = 'hold';
    await choose(WAS);
    expect(status()).toBe('앞 판을 읽는 중');
    expect(document.querySelector<HTMLProgressElement>('.cmp-bar')!.value).toBe(0.25);
    const w = made.at(-1)!;
    button('취소').click();
    await settle();
    expect([w.terminated, !app.doc!.compare, app.doc!.panelTab, tabs().includes('견주기'), !!button('앞 판과 견주기…')]).toEqual([true, true, 'info', false, true]);
    await choose(WAS);
    const second = made.at(-1)!;
    expect([second === w, second.terminated]).toEqual([false, false]);
    await open();
    expect(second.terminated).toBe(true);
    how = 'answer';
  });

  it('앞 판을 읽지 못하면 어느 파일이 왜인지, 메모리가 모자라면 그렇게 말한다', async () => {
    await choose('이것은 STEP이 아니다', '메모.stp');
    expect(status()).toBe('메모.stp: 파일을 열지 못했습니다. STEP 파일이 아닙니다(ISO-10303-21 머리가 없습니다).');
    expect(document.querySelector('.cmp-status')!.getAttribute('role')).toBe('alert');
    how = 'memory';
    await choose(WAS, 'v1.stp', '다른 파일 고르기…');
    expect(status()).toContain('메모리가 모자');
    // 워커 파일을 받지 못했으면 견주기를 닫고 다시 시도할 수 있게 알린다
    how = 'gone';
    await choose(WAS, 'v1.stp', '다른 파일 고르기…');
    expect(!app.doc!.compare).toBe(true);
    const toast = [...document.querySelectorAll('.toast')].map((x) => plain(x.textContent)).join(' | ');
    expect(toast).toContain('견주기 기능을 받지 못했습니다.');
    how = 'answer';
    [...document.querySelectorAll<HTMLButtonElement>('.toast button')].find((b) => b.textContent === '다시 시도')!.click();
    await settle();
    expect(list()).toHaveLength(5);
    button('견주기 끄기').click();
    await settle();
  });
});
