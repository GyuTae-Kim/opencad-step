// @vitest-environment jsdom
/**
 * 558차: 실제 앱(jsdom)에서 — 여러 면 고르기(Ctrl · ⌘ · Shift + 누르기, 띠의 「여러 개」), 띠 · 상태 막대 · 패널 글, 윤곽 DXF 저장과 저장하지 않는 까닭, 작업 메뉴 · 내보내기 메뉴.
 * ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 마감 안 DOM 조용함뿐. 18번: 파일 끝에 전역 · 가짜를 되돌린다.
 */
import type { Pick3d } from 'opencad-viewer3d';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { translate } from '../../site/i18n.mjs';
import { StepApp } from '../../src/app/app';
import { contextItems } from '../../src/app/ctxmenu';
import { faceDetails, type FacePick } from '../../src/app/faces';
import { installLocalization } from '../../src/app/i18n';
import { closeMenu } from '../../src/app/menu';
import { parseStepFile } from '../../src/app/job';
import { packSceneNormals } from '../../src/app/normals';
import { loopsOf, readDxf } from '../dxfread';
import { drilled } from '../holeText';
import { pts, revolve } from '../solids';
import { StepText } from '../stepText';
import { fake2d, fakeGL } from './fakeview';

/** 해석 워커 대신(같은 함수) */
class FakeWorker {
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror = null;
  onmessageerror = null;
  private gone = false;
  postMessage(m: { id: number; type: string; name?: string; bytes?: ArrayBuffer; options?: object }): void {
    const say = (data: unknown): void => void (!this.gone && this.onmessage?.({ data }));
    if (m.type === 'parse')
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

/** 판(40 × 30 × 5, Ø8 관통 구멍)과 관(Ø20 · 안 Ø14) */
function doc(): Uint8Array {
  const w = new StepText();
  const c = w.context();
  const at = [0, 80].map((x) => w.ax2([x, 0, 0]));
  const root = w.product('조립', at, c, 'SHAPE_REPRESENTATION');
  const plate = w.product('판', [drilled(w, [40, 30, 5], [[20, 15, pts([4, 5], [4, 0])]])], c);
  const tube = w.product('관', [revolve(w, pts([7, 0], [10, 0], [10, 30], [7, 30]))], c);
  [plate, tube].forEach((p, i) => w.place(root, p, at[i]!, `자리-${i + 1}`));
  return w.bytes();
}

describe('558차 실제 앱: 여러 면 고르기와 윤곽 DXF', () => {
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
  const bar = (): string => plain(document.querySelector('.mb-text')!.textContent);
  const btn = (label: string): HTMLButtonElement => [...document.querySelectorAll<HTMLButtonElement>('.measure-bar .mb-btn')].find((b) => b.getAttribute('aria-label') === label)!;
  const toasts = (): string[] => [...document.querySelectorAll('.toast')].map((x) => plain(x.textContent));
  const mesh = (i: number) => app.doc!.scene.meshes[i]!;
  /** 그물 i의 면들 가운데 want에 맞는 첫 면 */
  const face = (i: number, want: (f: FacePick) => boolean): FacePick => {
    const d = app.doc!;
    const t = d.faces!.tables[d.faces!.tableOf.get(mesh(i).id)!]!;
    return Array.from({ length: t.kinds.length }, (_, f) => faceDetails(mesh(i), t, f, d.faces!.kinds)!).find(want)!;
  };
  const up = (i: number): FacePick => face(i, (f) => (f.normal?.[2] ?? 0) > 0.9);
  const down = (i: number): FacePick => face(i, (f) => (f.normal?.[2] ?? 0) < -0.9);
  /** 그 면의 첫 삼각형을 누른다 */
  const press = async (f: FacePick | null, how: { ctrlKey?: boolean; metaKey?: boolean; shiftKey?: boolean; clicks?: number; kind?: 'edge' } = {}): Promise<void> => {
    const { kind = 'mesh', ...e } = how;
    const p = f && ({ kind, id: f.meshId, index: kind === 'edge' ? 0 : f.triStart, point: [...f.center], distance: 1, ...(f.normal ? { normal: [...f.normal] } : {}) } as unknown as Pick3d);
    app.pickCb!(p, { clicks: 1, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, pointerType: 'mouse', ...e } as never);
    await settle();
  };
  const chosen = (): string[] => app.doc!.faceSel.map((x) => `${x.face.meshId}:${x.face.face}`);
  const id = (f: FacePick): string => `${f.meshId}:${f.face}`;
  const painted = (): number => (app as unknown as { hi: { faces?: unknown[]; face?: unknown } }).hi.faces?.length ?? 0;

  it('Ctrl · ⌘ · Shift + 누르면 면을 더하고 다시 누르면 뺀다. 두 면이면 두께, 넓이 합 — 띠 · 상태 막대 · 패널이 같은 값', async () => {
    app.toggleFaceMode(true);
    await settle();
    expect(bar()).toBe('면 고르기: 면이나 모서리를 누르십시오');
    expect(['정면', '자르기', 'DXF', '여러 개'].map((l) => btn(l).hidden)).toEqual([true, true, true, false]);
    await press(up(0));
    const area = 40 * 30 - 16 * Math.PI;
    expect(bar()).toMatch(/^평면넓이 1,?149\.7\d* mm² · 둘레 /);
    expect(['정면', '자르기', 'DXF', '여러 개'].map((l) => btn(l).hidden)).toEqual([false, false, false, false]);
    await press(down(0), { ctrlKey: true });
    expect(chosen()).toEqual([id(up(0)), id(down(0))]);
    expect(app.doc!.face!.face).toBe(down(0).face);
    expect(bar()).toBe(`면 2개 · 두께 5 mm평면 2 · 넓이 합 ${app.fmt.area(2 * area)}`);
    expect(plain(document.querySelector('.st-sel, .status-sel, [class*=status]')!.textContent)).toContain('면 2개 · 두께 · 5 mm');
    const foot = plain(document.querySelector('.foot-face')!.parentElement!.textContent);
    expect(foot).toContain(`면 2개두께 5 mm평면 2 · 넓이 합 ${app.fmt.area(2 * area)}`);
    expect(painted()).toBe(2);
    // 559차: 면 줄 둘 뒤에 그 사이 값 한 줄
    const pair = { type: 'pair', label: '두께', value: 5, faces: [{ kind: 'plane', stepId: up(0).stepId }, { kind: 'plane', stepId: down(0).stepId }] };
    expect(app.doc!.measureLog.map((r) => r.type)).toEqual(['face', 'face', 'pair']);
    expect(app.doc!.measureLog[2]).toEqual(pair);
    // 셋째부터는 넓이 합과 종류별 수만, 다른 부품의 면도
    await press(face(1, (f) => f.radius === 10), { shiftKey: true });
    expect(bar()).toBe(`면 3개평면 2 · 원기둥 면 1 · 넓이 합 ${app.fmt.area(2 * area + 600 * Math.PI)}`);
    // 하나씩 뺀다: 기록은 더 쌓이지 않고, 하나 남으면 전과 같은 띠
    await press(down(0), { metaKey: true });
    await press(face(1, (f) => f.radius === 10), { ctrlKey: true });
    expect(chosen()).toEqual([id(up(0))]);
    expect(bar()).toMatch(/^평면넓이 /);
    expect(app.doc!.measureLog).toHaveLength(4);
    // 같은 두 면으로 돌아오면(셋째를 뺀 때) 그 사이 값을 또 적지 않는다
    await press(down(0), { ctrlKey: true });
    expect(chosen()).toEqual([id(up(0)), id(down(0))]);
    expect(app.doc!.measureLog.map((r) => r.type)).toEqual(['face', 'face', 'pair', 'face', 'face']);
    // 그냥 누르면 그 면 하나로 바뀐다
    await press(face(1, (f) => f.radius === 7));
    expect(chosen()).toEqual([id(face(1, (f) => f.radius === 7))]);
  });

  it('맥 Ctrl+누르기로 작업 메뉴를 연 누름은 고른 면을 다시 빼지 않는다', async () => {
    await press(up(0));
    const host = document.querySelector('.viewer-host') ?? (app as unknown as { hostEl: HTMLElement }).hostEl;
    host.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, ctrlKey: true }));
    host.dispatchEvent(Object.assign(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, ctrlKey: true, clientX: 1, clientY: 1 }), { pointerType: 'mouse' }));
    await press(up(0));
    const before = chosen();
    await press(up(0), { ctrlKey: true });
    expect(chosen()).toEqual(before);
    // 다음 누름부터는 더하고 뺀다
    host.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, ctrlKey: true }));
    await press(up(0), { ctrlKey: true });
    expect(chosen()).toEqual([]);
    closeMenu();
    await press(face(1, (f) => f.radius === 7));
  });

  it('띠의 「여러 개」: 그냥 눌러도 더한다. 모서리 · 빈 곳 · 두 번 누름의 둘째는 그대로 두고, 관은 벽 두께', async () => {
    btn('여러 개').click();
    await settle();
    expect(btn('여러 개').getAttribute('aria-pressed')).toBe('true');
    // 넓은 화면에서도 띠가 보인다(styles.css .measure-bar.multi)
    expect(document.querySelector('.measure-bar')!.classList.contains('multi')).toBe(true);
    const wall = face(1, (f) => f.radius === 10);
    await press(wall);
    await press(wall, { clicks: 2 });
    await press(null);
    await press(wall, { kind: 'edge' });
    expect(chosen()).toHaveLength(2);
    expect(bar()).toBe(`면 2개 · 벽 두께 3 mm원기둥 면 2 · 넓이 합 ${app.fmt.area(2 * Math.PI * 17 * 30)}`);
    // 휜 면만이면 DXF 단추가 없다
    expect(btn('DXF').hidden).toBe(true);
    app.clearSelection();
    await settle();
    expect(bar()).toBe('여러 면 고르기: 면을 누르면 더하고, 다시 누르면 뺍니다');
    btn('여러 개').click();
    await settle();
    expect(bar()).toBe('면 고르기: 면이나 모서리를 누르십시오');
    expect(document.querySelector('.measure-bar')!.classList.contains('multi')).toBe(false);
  });

  it('윤곽 DXF: 단추로 저장하고 파일 이름 · 알림 · 내용이 맞다. 휜 면이 섞이거나 한 평면이 아니면 파일 없이 까닭', async () => {
    await press(up(0));
    btn('DXF').click();
    await settle();
    expect(saves).toEqual([`a-face${up(0).stepId}.dxf`]);
    const dxf = readDxf(new TextDecoder().decode(await blobs[0]!.arrayBuffer()));
    expect(dxf.entities.map((e) => `${e.layer} ${e.type}`)).toEqual(['OUTLINE LWPOLYLINE', 'HOLES CIRCLE']);
    expect(loopsOf(dxf.entities).map((l) => l.area)).toEqual([1200, 16 * Math.PI].map((v) => expect.closeTo(v, 6)));
    expect(toasts().at(-1)).toContain('윤곽을 DXF로 저장했습니다: 바깥 윤곽 1개 · 구멍 1개 · 크기 40 × 30 mm.');
    await press(down(0), { ctrlKey: true });
    btn('DXF').click();
    await settle();
    expect(toasts().at(-1)).toContain('고른 면들이 한 평면에 있지 않아 저장하지 않았습니다.');
    await press(face(1, (f) => f.radius === 10), { ctrlKey: true });
    btn('DXF').click();
    await settle();
    expect(toasts().at(-1)).toContain('윤곽은 평평한 면만 저장할 수 있습니다.');
    expect(saves).toHaveLength(1);
    // 다른 부품이라도 한 평면(z = 0)이면 한 파일로
    await press(down(0));
    await press(down(1), { ctrlKey: true });
    btn('DXF').click();
    await settle();
    expect(saves[1]).toBe('a-faces.dxf');
    expect(toasts().at(-1)).toContain('바깥 윤곽 2개 · 구멍 2개');
  });

  it('작업 메뉴와 내보내기 메뉴에도 있고, 고른 면 가운데 하나에서 열면 고른 면 모두에 대해', async () => {
    const at = { x: 0, y: 0 };
    const items = (f: FacePick | null) => contextItems(app as never, f, at);
    const save = (f: FacePick | null) => items(f).find((x) => x.label === '면 윤곽 DXF로 저장');
    const n = saves.length;
    save(down(1))!.run!();
    await settle();
    save(up(1))!.run!();
    await settle();
    expect(saves.slice(n)).toEqual(['a-faces.dxf', `a-face${up(1).stepId}.dxf`]);
    expect(save(face(1, (f) => f.radius === 10))).toBeUndefined();
    const menu = () => app.exportItems().find((x) => x.label === '면 윤곽 DXF로 저장')!;
    expect(menu().disabled).toBe(false);
    app.clearSelection();
    await settle();
    expect(menu().disabled).toBe(true);
    // 「고르기」 메뉴의 여러 개 고르기는 면 고르기 안에서 여러 면 고르기
    app.toggleMultiPick();
    expect([app.faceAdding, app.multiPick]).toEqual([true, false]);
    await press(up(0));
    await press(down(0));
    expect(chosen()).toHaveLength(2);
    app.toggleFaceMode(false);
    await settle();
    expect([app.faceAdding, chosen(), app.doc!.face]).toEqual([false, [], null]);
    // 끈 뒤 면 고르기를 다시 켜면 하나씩
    app.toggleFaceMode(true);
    await press(up(0));
    await press(down(0));
    expect(chosen()).toEqual([id(down(0))]);
    app.toggleFaceMode(false);
  });

  it('새 화면 글은 네 언어로 모두 옮겨진다', () => {
    const texts = [
      '윤곽을 DXF로 저장했습니다: 바깥 윤곽 1개 · 구멍 4개 · 크기 100 × 60 mm.',
      '곡선 2개는 파일의 식을 읽지 못해 꺾은선으로 적었습니다(곡선과의 차이 약 0.01 mm).',
      '이어지는 곡선의 끝이 파일 좌표의 반올림만큼(최대 0.0012 mm) 벌어져 있습니다.',
      '단위를 모르는 파일이라 DXF에도 단위가 없습니다.',
      '윤곽은 평평한 면만 저장할 수 있습니다. 휜 면을 빼고 다시 고르십시오.',
      '고른 면들이 한 평면에 있지 않아 저장하지 않았습니다. 같은 평면의 면만 고르십시오.',
      '이 면의 경계를 닫힌 윤곽으로 잇지 못해 저장하지 않았습니다.',
      '면 윤곽 DXF로 저장', '면 고르기로 고른 평평한 면의 바깥 윤곽과 구멍을 실제 크기 2D 도면으로 저장합니다.', '고른 면의 윤곽을 실제 크기 DXF로 저장',
      '여러 면 고르기: 누르면 더하고, 다시 누르면 뺍니다', '여러 면 고르기: 면을 누르면 더하고, 다시 누르면 뺍니다', '면 3개', '넓이 합', '두께', '벽 두께', '반지름 차이', '평행 면 거리', '전체 각', '양 끝 지름',
    ];
    for (const lang of ['en', 'de', 'ja', 'zh-CN']) for (const t of texts) expect.soft(translate(t, lang), `${lang}: ${t}`).not.toMatch(/[가-힣]/);
  });
});
