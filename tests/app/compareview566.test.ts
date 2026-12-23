// @vitest-environment jsdom
/**
 * 566차: 실제 앱(jsdom)에서 — 앞 판과 견주기의 화면(src/app/compareview.ts). 셈은 tests/compare566.test.ts.
 * 정보 탭에서 파일을 골라 켜고, 줄 · 이전/다음 · 3D로 오가고, 갈래를 끄고, CSV로 저장한다. 끄거나 다른 파일을 열면 켜기 전과 같다. 멈추기와 오류.
 * ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 마감 안 DOM 조용함뿐. 18번: 파일 끝에 전역 · 가짜를 되돌린다.
 */
import type { Pick3d } from 'opencad-viewer3d';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { compareFiles, type CompareRequest, ReadFailed } from '../../src/app/comparejob';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { packSceneNormals } from '../../src/app/normals';
import type { LookInput } from '../../src/app/looks';
import type { Panel } from '../../src/app/panel';
import { translate } from '../../site/i18n.mjs';
import { bolt, plate, ring4, shift, write, type Node } from '../comparecheck';
import { cube } from '../stepText';
import { fake2d, fakeGL } from './fakeview';

/** 견주기 워커가 할 일: 답하기 · 붙잡기 · 메모리 모자람 · 워커 파일을 받지 못함 */
let how: 'answer' | 'hold' | 'memory' | 'gone' = 'answer';
const made: FakeWorker[] = [];
/** 해석 · 견주기 워커 대신(같은 함수 — 구조 복제로 건넨다) */
class FakeWorker {
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  terminated = false;
  constructor(_: unknown, readonly opts?: { name?: string }) {
    made.push(this);
  }
  postMessage(m: { id: number; type?: string; name?: string; bytes?: ArrayBuffer; options?: object }): void {
    const say = (data: unknown): void => void (!this.terminated && this.onmessage?.({ data }));
    if (this.opts?.name === 'opencad-step-compare') {
      const req = m as unknown as CompareRequest;
      setTimeout(() => {
        say({ id: m.id, type: 'progress', fraction: 0.25, stage: '앞 판을 읽는 중' });
        if (how === 'answer')
          void compareFiles(req, () => {}).then(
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
const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
/** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, holesview557과 같음) */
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

describe('566차 실제 앱: 앞 판과 견주기', () => {
  let root: HTMLElement;
  let app: StepApp;
  let unlocalize: (() => void) | null = null;
  const saved = { worker: g.Worker, getContext: HTMLCanvasElement.prototype.getContext, rect: Element.prototype.getBoundingClientRect, ro: g.ResizeObserver, mm: g.matchMedia, buf: Blob.prototype.arrayBuffer, stream: Blob.prototype.stream, click: HTMLAnchorElement.prototype.click, url: URL.createObjectURL, revoke: URL.revokeObjectURL };

  beforeAll(async () => {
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
    expect(made.at(-1)).toMatchObject({ opts: { name: 'opencad-step-compare' }, terminated: true });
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

  it('차이 목록을 CSV로 저장하고, 네 언어에서 한국어가 남지 않는다', async () => {
    await choose(WAS);
    button('차이 목록 CSV로 저장').click();
    await settle();
    expect(saves.at(-1)).toBe('v2-compare.csv');
    const csv = new TextDecoder().decode(await blobs.at(-1)!.arrayBuffer()).trimEnd().split('\r\n');
    expect(csv[0]).toBe('달라진 것,이름 (지금),이름 (앞 판),개수,옮긴 거리 (mm),돌린 각 (°),부피 (앞 판) (mm³),부피 (지금) (mm³),비고');
    expect(csv.slice(1).map((l) => l.replace(/(\d+\.\d)\d+/g, '$1'))).toEqual([
      expect.stringMatching(/^모양 바뀜,판,판,1,,,(\d+\.\d),\1,$/),
      '옮김,볼트,볼트,1,25,0,,,',
      '더해짐,상자,,1,,,,,',
      '빠짐,,볼트,1,,,,,',
      '이름 바뀜,새 고리,고리,1,,,,,',
    ]);
    // 견주기 탭의 앱 글을 모두 옮긴다(파일 글은 빼고)
    const texts = [...document.querySelectorAll('.panel-body')].flatMap((b) => {
      const w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
      const out: string[] = [];
      for (let n = w.nextNode(); n; n = w.nextNode()) if (!n.parentElement!.closest('[translate=no]') && /[가-힣]/.test(n.textContent!) && !/[\u2066-\u2069]/.test(n.textContent!)) out.push(n.textContent!);
      return out;
    });
    expect(texts.length).toBeGreaterThan(25);
    expect(['en', 'ja', 'zh-CN', 'de'].flatMap((l) => texts.filter((t) => /[가-힣]/.test(translate(t, l) as string)).map((t) => `${l}: ${t}`))).toEqual([]);
    button('견주기 끄기').click();
    await settle();
  });

  it('같은 파일이면 달라진 것이 없다고 하고 보기를 그대로 둔다. 다른 파일을 이어서 고를 수 있다', async () => {
    const before = [app.renderMode, app.viewer!.getCamera()];
    await choose(NOW, 'same.stp');
    expect(status()).toBe('달라진 것이 없습니다. 그대로인 부품은 5개입니다.');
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
