// @vitest-environment jsdom
/**
 * 557차: 실제 앱(jsdom)에서 — 연 조립에 부품 파일을 더해도 이어지는 상태. 구멍 표: 단추로 찾고, 줄을 눌러 면을 고르고, 숨기면 다시 세고, CSV로 저장하고, 멈추고, 워커가 멈추면 까닭을 말한다. 네 언어 사전.
 * ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 마감 안 DOM 조용함뿐. 18번: 파일 끝에 전역 · 가짜를 되돌린다.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { addedTo } from '../../src/app/addedto';
import { StepApp } from '../../src/app/app';
import { bundleStep } from '../../src/app/bundle';
import { findFits, type FitRequest } from '../../src/app/fits';
import type { HoleRequest } from '../../src/app/holes';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { packSceneNormals } from '../../src/app/normals';
import { readHoles } from '../../src/app/pitch';
import { translate } from '../../site/i18n.mjs';
import { asm, away, part } from '../asmText';
import { bolt, Kit, plate, through } from '../fitcheck';
import { drilled } from '../holeText';
import { pts, revolve } from '../solids';
import { cube, StepText } from '../stepText';
import { fake2d, fakeGL } from './fakeview';
import { fastApp } from './idle';

/** 구멍 워커가 할 일: 답하기 · 붙잡기 · 오류 */
let how: 'answer' | 'hold' | 'error' | 'gone' = 'answer';
const made: FakeWorker[] = [];
/** 해석 · 검사 워커 대신(같은 함수 — 구조 복제로 건넨다) */
class FakeWorker {
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  terminated = false;
  shapes = 0;
  /** 붙잡아 둔 구멍 일에 답한다 */
  answer: () => void = () => {};
  constructor(_: unknown, readonly opts?: { name?: string }) {
    made.push(this);
  }
  postMessage(m: { id: number; type: string; name?: string; bytes?: ArrayBuffer; options?: object; files?: File[]; add?: boolean }): void {
    const say = (data: unknown): void => void (!this.terminated && this.onmessage?.({ data }));
    if (m.type === 'parse')
      setTimeout(
        () =>
          void parseStepFile(m.name!, m.bytes!, () => {}, m.options).then((result) => {
            packSceneNormals(result.scene);
            say({ id: m.id, type: 'done', result });
          }),
        0,
      );
    else if (m.type === 'bundle') setTimeout(() => void bundleStep(m.files!, undefined, m.add).then((result) => say({ id: m.id, type: 'bundle', result })), 0);
    else if (m.type === 'surfaces') setTimeout(() => say({ id: m.id, type: 'surfaces', data: null }), 0);
    else if (m.type === 'props') setTimeout(() => say({ id: m.id, type: 'props', results: [], done: 0, total: 0, finished: true, timedOut: 0, ms: 0 }), 0);
    else if (m.type === 'fits') {
      const { shapes, seats } = structuredClone(m) as unknown as FitRequest;
      setTimeout(() => say({ id: m.id, type: 'fits', result: findFits(shapes, seats) }), 0);
    } else if (m.type === 'holes') {
      const { shapes } = structuredClone(m) as unknown as HoleRequest;
      this.shapes = shapes.length;
      this.answer = () => say({ id: m.id, type: 'holes', holes: shapes.map(readHoles) });
      setTimeout(() => {
        say({ id: m.id, type: 'progress', done: 0, total: shapes.length });
        if (how === 'answer') this.answer();
        else if (how === 'error') say({ id: m.id, type: 'error', message: 'Array buffer allocation failed' });
        else if (how === 'gone') this.onerror?.(new Event('error', { cancelable: true }));
      }, 0);
    }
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
const plain = (s: string | null | undefined): string => (s ?? '').replace(/[\u2068\u2069]/g, '');

/** 판 둘(Ø6.6 관통 + 카운터보어 Ø11×6 둘, Ø5 막힘 하나, 원뿔 자국 하나) · 덮개(Ø6.6 관통 하나) · 축 */
function assembly(): Uint8Array {
  const w = new StepText();
  const c = w.context();
  const at = [0, 60, 120, 180].map((x) => w.ax2([x, 0, 0]));
  const root = w.product('조립', at, c, 'SHAPE_REPRESENTATION');
  const bolt = pts([5.5, 10], [5.5, 4], [3.3, 4], [3.3, 0]);
  const plate = w.product('판', [drilled(w, [50, 30, 10], [[10, 15, bolt], [40, 15, bolt], [25, 8, pts([2.5, 10], [2.5, 2], [0, 0.5])], [25, 22, pts([2, 10], [0, 8])]])], c);
  const cover = w.product('덮개', [drilled(w, [50, 30, 5], [[10, 15, pts([3.3, 5], [3.3, 0])]])], c);
  const shaft = w.product('축', [revolve(w, pts([0, 0], [10, 0], [10, 20], [0, 20]))], c);
  [plate, plate, cover, shaft].forEach((p, i) => w.place(root, p, at[i]!, `자리-${i + 1}`));
  return w.bytes();
}

describe('557차 실제 앱: 구멍 표', () => {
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
    await open(assembly());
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
  const section = (): HTMLElement | undefined => [...document.querySelectorAll<HTMLElement>('.prop-group')].find((s) => s.querySelector('h2')?.textContent === '구멍 표');
  const button = (text: string, at: ParentNode = document): HTMLButtonElement => [...at.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === text)!;
  const hints = (): string[] => [...section()!.querySelectorAll('.hint')].map((x) => plain(x.textContent));
  const items = (): string[] => [...section()!.querySelectorAll('[role=listitem]')].map((x) => plain([...x.children].map((c) => [...c.childNodes].map((k) => k.textContent).join(c.classList.contains('prop-row') ? ' ' : '')).join(' / ')));
  const find = async (): Promise<void> => {
    button('구멍 표').click();
    await settle();
  };

  it('찾기: 형상마다 한 번만 보내고, 부품별로 같은 규격을 한 줄로 — 부품당 · 전체 개수와 세지 않은 자리', async () => {
    expect(section()).toBeUndefined();
    await find();
    // 판은 두 자리지만 형상은 하나: 판 · 덮개 · 축
    expect(made.at(-1)).toMatchObject({ shapes: 3, terminated: true });
    expect(hints()[0]).toBe('구멍 7개 · 규격 3종');
    expect(hints()[1]).toBe('보이는 바디 4개에서 셌습니다.');
    expect(items()).toEqual([
      '판 / A. Ø5 막힘 8 mm ×2 / 원뿔 바닥 118.072° · 부품당 1개 · 부품 2개',
      'B. Ø6.6 관통 10 mm ×4 / 카운터보어 Ø11 깊이 6 · 부품당 2개 · 부품 2개',
      '덮개 / C. Ø6.6 관통 5 mm ×1 / 부품당 1개',
      '원기둥 없이 원뿔뿐인 자리 ×2',
    ]);
  });

  it('줄을 누르면 모든 자리의 그 면들을 고르고 그 줄만 강조한다. ↑↓는 초점만', async () => {
    const rows = [...section()!.querySelectorAll<HTMLElement>('[data-pair]')];
    rows[1]!.click();
    await settle();
    const d = app.doc!;
    expect(d.items).toMatchObject({ label: '구멍 B · Ø6.6 ×4', ids: d.scene.meshes.slice(0, 2).map((m) => m.id), ranges: true });
    expect([...section()!.querySelectorAll('.sel')].map((x) => x.textContent)).toEqual([rows[1]!.textContent]);
    // 강조한 삼각형: 구멍 둘의 두 원기둥 벽과 단 평면(면 여섯)
    const painted = (app as unknown as { hi: { ranges: Map<string, { start: number; count: number }[]> } }).hi.ranges;
    expect([...painted.values()].map((r) => r.length)).toEqual([6, 6]);
    rows[1]!.focus();
    rows[1]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(rows[2]);
    rows[2]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(rows[0]);
  });

  it('숨기면 보이는 것만 다시 세고 숨긴 수를 말한다', async () => {
    const [plate, , cover] = app.doc!.scene.meshes;
    app.setItemsVisible([plate!.id, cover!.id], false);
    await settle();
    expect(hints().slice(0, 2)).toEqual(['구멍 3개 · 규격 2종', '보이는 바디 2개에서 셌습니다. 숨긴 바디 2개는 세지 않았습니다.']);
    expect(items()).toHaveLength(3);
    app.showAll();
    await settle();
    expect(hints()[0]).toBe('구멍 7개 · 규격 3종');
  });

  it('CSV: 화면과 같은 줄, 파일 이름은 「이름-holes.csv」', async () => {
    button('구멍 표 CSV로 저장').click();
    await settle();
    expect(saves).toEqual(['a-holes.csv']);
    const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(await blobs[0]!.arrayBuffer()).split('\r\n');
    expect(text[0]).toBe('\ufeff구멍 기호,이름,제품 번호,종류,지름 (mm),깊이 (mm),카운터보어 지름 (mm),카운터보어 깊이 (mm),접시 자리 지름 (mm),접시 자리 각 (°),안쪽 홈 지름 (mm),안쪽 홈 너비 (mm),키 홈 폭 (mm),키 홈 길이 (mm),바닥 모양,바닥 각 (°),피치원 지름 (mm),피치원 구멍 수,피치원 간격 (°),피치원 빈 자리,줄·격자 종류,줄 수,한 줄의 자리 수,줄·격자 구멍 수,줄·격자 간격 (mm),줄 사이 간격 (mm),줄·격자 빈 자리,부품당 개수,부품 수,전체 개수,비고');
    expect(text.slice(1)).toEqual(['A,판,판,막힘,5,8,,,,,,,,,원뿔 바닥,118.07249,,,,,,,,,,,,1,2,2,', 'B,판,판,관통,6.6,10,11,6,,,,,,,,,,,,,,,,,,,,2,2,4,', 'C,덮개,덮개,관통,6.6,5,,,,,,,,,,,,,,,,,,,,,,1,1,1,', '']);
    expect([...document.querySelectorAll('.toast')].map((x) => x.textContent).join()).toContain('구멍 표를 CSV로 저장했습니다.');
  });

  it('560차 구멍 번호: 켜면 3D의 여는 자리에 줄 글자 + 차례가 붙고, 숨기면 빠지고, 자리 CSV에 같은 번호로 적힌다', async () => {
    const v = app.viewerRef!;
    const tags = (): string[] => v.annotations.map((x) => String(x.label)).sort();
    const box = (): HTMLInputElement => section()!.querySelector<HTMLInputElement>('input[type=checkbox]')!;
    expect([box().checked, box().parentElement!.textContent, tags()]).toEqual([false, '3D에 구멍 번호 표시', []]);
    app.setView('top');
    await settle();
    box().click();
    // 카메라가 도는 동안은 고른 번호가 따라가고, 멈추면 다시 고른다
    await vi.waitFor(() => expect(tags()).toEqual(['A1', 'A2', 'B1', 'B2', 'B3', 'B4', 'C1']), { timeout: 10_000 });
    const at = (text: string): number[] => v.annotations.find((x) => x.label === text)!.a.map((x) => Math.round(x * 1e6) / 1e6 + 0);
    // 판의 넓은 쪽(카운터보어) 가운데가 여는 자리다
    expect([at('A1'), at('B1'), at('B2'), at('B3'), at('C1')]).toEqual([[25, 8, 10], [10, 15, 10], [40, 15, 10], [70, 15, 10], [130, 15, 5]]);
    button('구멍 자리 CSV로 저장', section()).click();
    await settle();
    expect(saves.at(-1)).toBe('a-hole-positions.csv');
    const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(await blobs.at(-1)!.arrayBuffer()).split('\r\n');
    expect(text[0]).toBe('\ufeff구멍 번호,이름,제품 번호,부품 순번,종류,지름 (mm),깊이 (mm),X (mm),Y (mm),Z (mm),구멍 축 방향,피치원 지름 (mm),피치원 중심 X (mm),피치원 중심 Y (mm),피치원 중심 Z (mm),줄·격자 번호,비고');
    expect(text.slice(1)).toEqual(['A1,판,판,1,막힘,5,8,25,8,10,0 0 1,,,,,,', 'A2,판,판,2,막힘,5,8,85,8,10,0 0 1,,,,,,', 'B1,판,판,1,관통,6.6,10,10,15,10,0 0 1,,,,,,', 'B2,판,판,1,관통,6.6,10,40,15,10,0 0 1,,,,,,', 'B3,판,판,2,관통,6.6,10,70,15,10,0 0 1,,,,,,', 'B4,판,판,2,관통,6.6,10,100,15,10,0 0 1,,,,,,', 'C1,덮개,덮개,1,관통,6.6,5,130,15,5,0 0 1,,,,,,', '']);
    // 아래에서 보면 막힌 구멍의 번호는 가려지고 관통 구멍은 아래쪽 여는 자리로 옮긴다
    app.setView('bottom');
    await vi.waitFor(() => expect(tags()).toEqual(['B1', 'B2', 'B3', 'B4', 'C1']), { timeout: 10_000 });
    expect(at('B1')).toEqual([10, 15, 0]);
    app.setView('top');
    await vi.waitFor(() => expect(tags()).toHaveLength(7), { timeout: 10_000 });
    const [plate] = app.doc!.scene.meshes;
    app.setItemsVisible([plate!.id], false);
    await settle();
    // 표의 번호도 보이는 것만 다시 센다
    expect(tags()).toEqual(['A1', 'B1', 'B2', 'C1']);
    expect(at('A1')).toEqual([85, 8, 10]);
    app.showAll();
    await settle();
    box().click();
    await settle();
    expect(tags()).toEqual([]);
    box().click();
    await settle();
    expect(tags()).toHaveLength(7);
  });

  it('560차 구멍 번호: 안내는 켰을 때만, 분해하면 옮긴 부품을 따라가고, 고른 줄의 번호를 먼저 그린다', async () => {
    const v = app.viewerRef!;
    const box = (): HTMLInputElement => section()!.querySelector<HTMLInputElement>('input[type=checkbox]')!;
    const note = (): HTMLElement => box().parentElement!.nextElementSibling as HTMLElement;
    const at = (text: string): number[] => v.annotations.find((x) => x.label === text)!.a.map((x) => Math.round(x * 1e6) / 1e6 + 0);
    expect([box().checked, note().hidden]).toEqual([true, false]);
    app.setExplode(1);
    await vi.waitFor(() => expect(at('C1')).not.toEqual([130, 15, 5]), { timeout: 10_000 });
    await settle();
    const cover = app.doc!.scene.meshes[2]!.id;
    const m = v.itemLook(cover)!.matrix!;
    expect(at('C1')).toEqual([130 + m[12]!, 15 + m[13]!, 5 + m[14]!].map((x) => Math.round(x * 1e6) / 1e6 + 0));
    app.setExplode(0);
    await vi.waitFor(() => expect(at('C1')).toEqual([130, 15, 5]), { timeout: 10_000 });
    [...section()!.querySelectorAll<HTMLElement>('[data-pair]')][1]!.click();
    // 번호는 카메라가 멈춘 뒤 다시 고른다(561차: 바쁜 기계에서 고르기 전에 읽어 실패)
    await vi.waitFor(() => expect(v.annotations[0]?.label).toBe('B1'), { timeout: 10_000 });
    app.clearSelection();
    await settle();
    // 단위를 바꾼 뒤 고른 줄도(줄 이름이 단위를 따른다)
    app.setDisplay({ unit: 'in' });
    await settle();
    [...section()!.querySelectorAll<HTMLElement>('[data-pair]')][1]!.click();
    await vi.waitFor(() => expect(v.annotations[0]?.label).toBe('B1'), { timeout: 10_000 });
    app.clearSelection();
    app.setDisplay({ unit: 'file' });
    await settle();
    box().click();
    expect(note().hidden).toBe(true);
    box().click();
    await settle();
  });

  it('결과 지우기: 묶음 · 강조가 빠지고 초점은 도구 단추로. 멈추기: 워커를 끄고 늦은 답을 버린다', async () => {
    button('결과 지우기', section()).focus();
    button('결과 지우기', section()).click();
    await settle();
    expect([section(), app.doc!.items]).toEqual([undefined, null]);
    expect(app.viewerRef!.annotations).toEqual([]);
    expect(document.activeElement).toBe(button('구멍 표'));
    how = 'hold';
    await find();
    expect(hints()).toEqual(['구멍을 찾는 중… 0 / 3']);
    const w = made.at(-1)!;
    button('멈추기', section()).click();
    await settle();
    expect([section(), w.terminated]).toEqual([undefined, true]);
    // 찾는 중에 다른 파일을 열면 멈춘다
    await find();
    const late = made.at(-1)!;
    const w2 = new StepText();
    w2.product('상자', [cube(w2, 10).solid], w2.context());
    await open(w2.bytes());
    expect([late.terminated, section()]).toEqual([true, undefined]);
    how = 'answer';
    await find();
    expect(hints().slice(0, 2)).toEqual(['보이는 바디에서 구멍을 찾지 못했습니다.', '보이는 바디 1개에서 셌습니다.']);
    expect(button('구멍 표 CSV로 저장', section())).toBeUndefined();
  });

  it('591차 끼움 표: 줄을 누르면 실제 앱에서 두 부품만 남고 줄과 초점이 그대로이며, 다시 누르면 다음 볼트로, 격리를 풀어도 표는 남는다', async () => {
    const k = new Kit();
    const b = k.part('볼트', bolt(4, 25, 6.5, 5));
    k.add('판', plate([80, 40, 10], [-20, 0, through(4.5, 10)], [20, 0, through(4.5, 10)])).put(b, [-20, 0, -15]).put(b, [20, 0, -15]);
    k.load();
    await open(k.w.bytes());
    button('끼움 표').click();
    await settle();
    const row = (): HTMLButtonElement => document.querySelector<HTMLButtonElement>('[data-pair^="끼움"]')!;
    const ids = app.doc!.scene.meshes.map((m) => m.id);
    const now = (): unknown[] => [[...(app.doc!.vis.isolated ?? [])], plain(row().closest('[role=listitem]')!.querySelector('.chip')!.textContent), row().classList.contains('sel'), document.activeElement === row()];
    expect(now()).toEqual([[], '×2', false, false]);
    row().focus();
    row().click();
    await settle();
    expect(now()).toEqual([[ids[1], ids[0]], '1 / 2', true, true]);
    row().click();
    await settle();
    expect([now(), plain(document.querySelector('.iso-bar')?.textContent)]).toEqual([[[ids[2], ids[0]], '2 / 2', true, true], expect.stringContaining('끼움 2 ↔ 1 · Ø8 / Ø9 · 어긋남 0')]);
    app.unisolate();
    app.clearSelection();
    await settle();
    expect(now()).toEqual([[], '2 / 2', false, true]);
  });

  it('워커가 멈추면 까닭을 말하고(메모리 · 받지 못한 조각), 다시 누르면 처음부터', async () => {
    how = 'error';
    await find();
    expect(section()!.querySelector('[role=alert]')!.textContent).toBe('구멍을 찾지 못했습니다: 메모리가 모자랍니다. 다른 탭을 닫고 다시 해 보십시오.');
    how = 'gone';
    await find();
    expect(section()!.querySelector('[role=alert]')!.textContent).toBe('구멍을 찾지 못했습니다: 구멍 표 기능을 받지 못했습니다. 새로 고친 뒤 다시 누르십시오.');
    how = 'answer';
    await find();
    expect(section()!.querySelector('[role=alert]')).toBeNull();
  });

  it('571차 피치원: 그 규격의 줄과 두 CSV에 지름 · 수 · 간격 · 중심을 적고, 단위와 언어를 따른다', async () => {
    const w = new StepText();
    const ring = (x: number, r: number, turns: number[], prof: ReturnType<typeof pts>): [number, number, typeof prof][] => turns.map((t) => [x + r * Math.cos((t * Math.PI) / 180), 60 + r * Math.sin((t * Math.PI) / 180), prof]);
    const six = [0, 60, 120, 180, 240, 300];
    const [small, large] = [pts([3, 10], [3, 0]), pts([8, 10], [8, 0])];
    // Ø6: 같은 원 둘(지름 80). Ø16: 가운데 둘. Ø4: 지름 50에 여덟 자리 가운데 일곱
    const flange = w.product('플랜지', [drilled(w, [240, 120, 10], [...ring(60, 40, six, small), ...ring(180, 40, six, small), [60, 60, large], [180, 60, large], ...ring(60, 25, [45, 90, 135, 180, 225, 270, 315], pts([2, 10], [2, 0]))])], w.context());
    expect(flange).toBeTruthy();
    await open(w.bytes());
    await find();
    expect(items()).toEqual([
      '플랜지 / A. Ø4 관통 10 mm ×7 / 피치원 지름 50 mm · 7개 · 45° 간격 · 빈 자리 1 · 부품당 7개',
      'B. Ø6 관통 10 mm ×12 / 피치원 2곳 · 지름 80 mm · 6개씩 · 60° 간격 · 부품당 12개',
      'C. Ø16 관통 10 mm ×2 / 부품당 2개',
    ]);
    const spans = [...section()!.querySelectorAll('[role=listitem] span')].map((x) => plain(x.textContent)).filter((x) => /피치원|빈 자리/.test(x));
    expect(spans).toHaveLength(3);
    for (const lang of ['en', 'de', 'ja', 'zh-CN']) for (const x of spans) expect.soft(translate(x, lang), `${lang} ${x}`).not.toMatch(/[가-힣]/);
    const csv = async (name: string): Promise<string[][]> => {
      button(name, section()).click();
      await settle();
      return new TextDecoder().decode(await blobs.at(-1)!.arrayBuffer()).trim().split('\r\n').map((l) => l.split(','));
    };
    expect((await csv('구멍 표 CSV로 저장')).slice(1).map((r) => r.slice(16, 20))).toEqual([['50', '7', '45', '1'], ['80; 80', '6; 6', '60; 60', '0; 0'], ['', '', '', '']]);
    const seats = (await csv('구멍 자리 CSV로 저장')).slice(1);
    expect([...new Set(seats.map((r) => `${r[0]!.replace(/\d+$/, '')} ${r.slice(11).join()}`))]).toEqual(['A 50,60,60,10,,', 'B 80,60,60,10,,', 'B 80,180,60,10,,', 'C ,,,,,']);
    app.setDisplay({ unit: 'in' });
    await settle();
    expect(items()[1]).toBe('B. Ø0.236 관통 0.394 in ×12 / 피치원 2곳 · 지름 3.15 in · 6개씩 · 60° 간격 · 부품당 12개');
    expect((await csv('구멍 자리 CSV로 저장')).at(-3)!.slice(11, 14)).toEqual(['3.1496063', '7.086614', '2.362205']);
    app.setDisplay({ unit: 'file' });
    await settle();
  });

  /** 판 하나에 규격 다섯: Ø4 격자 3 × 4와 자리 하나가 빈 줄 · Ø5 엇갈린 세 줄 · Ø6 같은 간격의 줄 둘(넷 · 다섯) · Ø7 다른 구멍(Ø10)이 가운데 놓인 줄 */
  const spaced = (): Uint8Array => {
    const w = new StepText();
    const line = (r: number, n: number, x: number, y: number, a: number, skip = -1): Parameters<typeof drilled>[2] =>
      Array.from({ length: n }, (_, i) => [x + i * a, y, pts([r, 10], [r, 0])] as Parameters<typeof drilled>[2][number]).filter((_, i) => i !== skip);
    const bores = [
      ...[0, 1, 2].flatMap((k) => line(2, 4, 20, 20 + 30 * k, 25)), ...line(2, 6, 20, 180, 12, 3),
      ...line(2.5, 3, 150, 20, 20), ...line(2.5, 2, 160, 32, 20), ...line(2.5, 3, 150, 44, 20),
      ...line(3, 5, 150, 80, 15), ...line(3, 4, 156, 117, 15),
      ...line(3.5, 5, 150, 160, 16, 2), [182, 160, pts([5, 10], [5, 0])] as Parameters<typeof drilled>[2][number],
    ];
    w.product('줄판', [drilled(w, [240, 200, 10], bores)], w.context());
    return w.bytes();
  };
  const SPACED = [
    '줄판 / A. Ø4 관통 10 mm ×17 / 격자 3 × 4 · 30 × 25 mm 간격 · 한 줄 · 5개 · 12 mm 간격 · 빈 자리 1 · 부품당 17개',
    'B. Ø5 관통 10 mm ×8 / 엇갈린 3줄 · 모두 8개 · 20 mm 간격 · 줄 사이 12 mm · 부품당 8개',
    'C. Ø6 관통 10 mm ×9 / 2줄 · 4~5개씩 · 15 mm 간격 · 부품당 9개',
    'D. Ø7 관통 10 mm ×4 / 한 줄 · 4개 · 16 mm 간격 · 다른 구멍이 놓인 자리 1 · 부품당 4개',
    'E. Ø10 관통 10 mm ×1 / 부품당 1개',
  ];

  it('572차 줄과 격자: 그 규격의 줄과 두 CSV에 모양 · 수 · 간격을 적고, 단위와 언어를 따른다', async () => {
    how = 'answer';
    await open(spaced());
    await find();
    expect(items()).toEqual(SPACED);
    const spans = [...section()!.querySelectorAll('[role=listitem] span')].map((x) => plain(x.textContent)).filter((x) => /간격|자리/.test(x));
    expect(spans).toEqual(['격자 3 × 4 · 30 × 25 mm 간격', '한 줄 · 5개 · 12 mm 간격', '빈 자리', '엇갈린 3줄 · 모두 8개 · 20 mm 간격 · 줄 사이 12 mm', '2줄 · 4~5개씩 · 15 mm 간격', '한 줄 · 4개 · 16 mm 간격', '다른 구멍이 놓인 자리']);
    expect(['en', 'de', 'ja', 'zh-CN'].flatMap((lang) => spans.map((x) => translate(x, lang))).filter((x) => /[가-힣]/.test(x))).toEqual([]);
    expect(translate(spans[0]!, 'en')).toBe('Hole grid 3 × 4 · spacing 30 × 25 mm');
    const csv = async (name: string): Promise<string[][]> => {
      button(name, section()).click();
      await settle();
      return new TextDecoder().decode(await blobs.at(-1)!.arrayBuffer()).trim().split('\r\n').map((l) => l.split(','));
    };
    expect((await csv('구멍 표 CSV로 저장')).slice(1).map((r) => [r[0], ...r.slice(20, 27), r.at(-1)])).toEqual([
      ['A', '구멍 격자; 한 줄', '3; 1', '4; 6', '12; 5', '25; 12', '30; ', '0; 1', ''],
      ['B', '엇갈린 줄', '3', '', '8', '20', '12', '0', ''],
      ['C', '한 줄; 한 줄', '1; 1', '5; 4', '5; 4', '15; 15', '', '0; 0', ''],
      ['D', '한 줄', '1', '5', '4', '16', '', '0', '다른 구멍이 놓인 자리'],
      ['E', '', '', '', '', '', '', '', ''],
    ]);
    // 자리마다 어느 줄 · 격자의 것인지: 규격마다 1부터
    const seats = (await csv('구멍 자리 CSV로 저장')).slice(1).map((r) => `${r[0]!.replace(/\d+$/, '')} ${r[15]}`);
    const count = new Map<string, number>();
    for (const x of seats) count.set(x, (count.get(x) ?? 0) + 1);
    expect(Object.fromEntries(count)).toEqual({ 'A 1': 12, 'A 2': 5, 'B 1': 8, 'C 1': 5, 'C 2': 4, 'D 1': 4, 'E ': 1 });
    app.setDisplay({ unit: 'in' });
    await settle();
    expect(items()[0]).toBe('줄판 / A. Ø0.157 관통 0.394 in ×17 / 격자 3 × 4 · 1.181 × 0.984 in 간격 · 한 줄 · 5개 · 0.472 in 간격 · 빈 자리 1 · 부품당 17개');
    expect((await csv('구멍 표 CSV로 저장'))[1]!.slice(24, 26)).toEqual(['0.984251968504; 0.472440944882', '1.18110236220; '].map((x) => x.replace('1.18110236220;', '1.1811023622;')));
    app.setDisplay({ unit: 'file' });
    await settle();
  });

  /** 구멍을 찾는 동안 바뀔 수 있는 것마다: 바꾸는 일 · 되돌리는 일 · 답이 온 뒤의 표. 다른 파일을 여는 것은 위의 「멈추기」 시험이 본다 */
  const MEANWHILE: [string, () => void, () => void, readonly string[]][] = [
    ['길이 단위', () => app.setDisplay({ unit: 'in' }), () => app.setDisplay({ unit: 'file' }), [SPACED[1]!.replace('Ø5', 'Ø0.197').replace('10 mm', '0.394 in').replace('20 mm', '0.787 in').replace('12 mm', '0.472 in')]],
    ['보이는 부품', () => app.setItemsVisible([app.doc!.scene.meshes[0]!.id], false), () => app.setItemsVisible([app.doc!.scene.meshes[0]!.id], true), []],
    ['보는 방향', () => app.viewerRef!.setCamera({ ...app.viewerRef!.getCamera(), yaw: 1.2, pitch: 0.3 }), () => {}, [SPACED[1]!]],
    ['단면', () => app.setSectionAxis('x'), () => app.setSectionAxis(null), [SPACED[1]!]],
  ];
  it('572차: 찾는 동안 단위 · 보이는 부품 · 보는 방향 · 단면이 바뀌면, 답이 온 뒤의 표는 바뀐 것을 따른다', async () => {
    const got: [string, string[]][] = [];
    for (const [name, change, back] of MEANWHILE) {
      button('결과 지우기', section()).click();
      await settle();
      how = 'hold';
      await find();
      change();
      await settle();
      made.at(-1)!.answer();
      await settle();
      got.push([name, items().slice(1, 2)]);
      back();
      await settle();
    }
    how = 'answer';
    expect(got).toEqual(MEANWHILE.map(([name, , , want]) => [name, [...want]]));
    expect(items()).toEqual(SPACED);
  });

  it('연 조립에 부품 파일을 더하면 카메라 · 숨김 · 고른 것 · 겉모습 · 측정 기록이 이어진다(번호가 밀린 그물도)', async () => {
    const machine = asm('기계', (w, c) => [
      [w.product('판', [cube(w, 10).solid], c), [0, 0, 0]],
      [away(w, c, '볼트', 'bolt.stp'), [20, 0, 0]],
      [w.product('축', [cube(w, 4).solid], c), [40, 0, 0]],
      [w.product('덮개', [cube(w, 5).solid], c), [60, 0, 0]],
    ]);
    await open(machine.bytes());
    const from = app.doc!;
    const named = (d: typeof from, ids: Iterable<string>): string[] => [...ids].map((id) => d.products[0]!.children.find((n) => n.meshIds.includes(id))!.name);
    const id = (name: string): string => from.products[0]!.children.find((n) => n.name === name)!.meshIds[0]!;
    app.setItemsVisible([id('축')], false);
    from.selKey = '0/3';
    from.opacity.set(id('덮개'), 0.5);
    from.density = 7850;
    const log = from.measureLog;
    const v = (app as unknown as { viewer: { getCamera(): object; setCamera(c: object): void } }).viewer;
    v.setCamera({ ...v.getCamera(), yaw: 1.25, pitch: 0.4 });
    const cam = v.getCamera();
    const source = (app as unknown as { source: { name: string; read: never } }).source;
    expect(await app.openFiles([new File([part('볼트', 3).bytes() as BlobPart], 'bolt.stp')], true, source)).toBe(true);
    await settle();
    const d = app.doc!;
    expect([d === from, d.name, d.scene.meshes.length, d.products[0]!.children[1]!.files]).toEqual([false, 'a.zip', 4, undefined]);
    expect([named(d, d.vis.userHidden), d.selKey, named(d, d.opacity.keys()), d.density]).toEqual([['축'], '0/3', ['덮개'], 7850]);
    expect(d.measureLog).toBe(log);
    expect(v.getCamera()).toEqual(cam);
    // 격리 · 흐리게 · 고른 묶음도 같은 부품으로(칠한 삼각형 범위는 잇지 않는다 — carryDocState)
    from.vis.isolated = new Set([id('덮개')]);
    from.dim = new Set([id('축')]);
    from.selKey = null;
    from.items = { label: '둘', ids: [id('판'), id('축')] };
    const x = addedTo(from, d);
    expect([named(d, x.vis.isolated!), named(d, x.dim!), named(d, x.items!.ids)]).toEqual([['덮개'], ['축'], ['판', '축']]);
    // 더하기 전 파일의 것은 잇지 않는다(공유용 HTML이 품을 원본은 이은 묶음)
    expect([(d.original as File).name, d.link]).toEqual(['a.zip', undefined]);
    // 새로 여는 파일은 처음 상태로
    await open(machine.bytes());
    expect([app.doc!.vis.userHidden.size, app.doc!.selKey]).toEqual([0, null]);
  });

  it('559차 부품 파일을 더하면 앞서 뜬 「…그리지 못했습니다」 알림이 닫히고, 처음 맞춘 홈 뷰가 더한 부품까지 담는다(정해 둔 홈은 그대로)', async () => {
    // 부품 셋이 다른 파일에: 하나씩 더한다
    const machine = asm('기계', (w, c) => [
      [w.product('판', [cube(w, 10).solid], c), [0, 0, 0]],
      [away(w, c, '볼트', 'bolt.stp'), [500, 0, 0]],
      [away(w, c, '너트', 'nut.stp'), [-900, 0, 0]],
    ]);
    const toasts = (): string[] => [...document.querySelectorAll('.toast')].map((t) => plain(t.textContent));
    const missing = (): string[] => toasts().flatMap((t) => /부품 (\d+)종은 그리지 못했습니다/.exec(t)?.[1] ?? []);
    type View = { target: number[]; yaw: number; pitch: number; distance: number };
    const v = (app as unknown as { viewer: { getCamera(): View; setCamera(c: View): void; project(p: number[]): { onScreen: boolean } | null } }).viewer;
    const add = async (name: string, file: string): Promise<void> => {
      const source = (app as unknown as { source: { name: string; read: never } }).source;
      expect(await app.openFiles([new File([part(name, 3).bytes() as BlobPart], file)], true, source)).toBe(true);
      await settle();
    };
    /** 홈 뷰에서 그 점들이 화면 안인지 */
    const atHome = (...x: number[]): boolean[] => {
      v.setCamera(app.doc!.home as unknown as View);
      return x.map((q) => !!v.project([q, 0, 0])?.onScreen);
    };
    await open(machine.bytes());
    expect(missing()).toEqual(['2']);
    const first = app.doc!.home as unknown as View;
    expect(atHome(0, 500)).toEqual([true, false]);
    // 숨긴 부품과 격리는 홈의 범위를 줄이지 않는다
    app.setItemsVisible([app.doc!.products[0]!.children[0]!.meshIds[0]!], false);
    const cam = { ...v.getCamera(), yaw: 1.25, pitch: 0.4 };
    v.setCamera(cam);
    await add('볼트', 'bolt.stp');
    expect(missing()).toEqual(['1']);
    const second = app.doc!.home as unknown as View;
    expect([second.yaw, second.pitch]).toEqual([first.yaw, first.pitch]);
    expect(v.getCamera()).toEqual(cam);
    expect(app.doc!.vis.userHidden.size).toBe(1);
    const viewer = v as unknown as { isVisible(id: string): boolean };
    expect(app.doc!.scene.meshes.map((m) => viewer.isVisible(m.id))).toEqual([false, true]);
    expect(atHome(0, 500)).toEqual([true, true]);
    // 사용자가 정한 홈은 더해도 그대로
    v.setCamera(cam);
    app.setHome();
    await add('너트', 'nut.stp');
    expect(missing()).toEqual([]);
    expect(app.doc!.home).toEqual(cam);
    // 더한 홈은 두 파일을 처음부터 함께 연 홈과 같다
    expect(await app.openFiles([new File([machine.bytes() as BlobPart], 'a.stp'), new File([part('볼트', 3).bytes() as BlobPart], 'bolt.stp')])).toBe(true);
    await settle();
    const whole = app.doc!.home as unknown as View;
    expect(app.doc!.scene.meshes).toHaveLength(2);
    [...whole.target, whole.distance, whole.yaw, whole.pitch].forEach((x, i) => expect(x).toBeCloseTo([...second.target, second.distance, second.yaw, second.pitch][i]!, 6));
  });

  it('560차 구멍 번호가 많으면 60개까지만, 글상자가 겹치지 않게 판 전체에 고르게', async () => {
    const w = new StepText();
    const at: Parameters<typeof drilled>[2] = [];
    for (let i = 0; i < 18; i++) for (let j = 0; j < 13; j++) at.push([10 + i * 10, 10 + j * 10, pts([1, 4], [1, 0])]);
    w.product('타공판', [drilled(w, [190, 140, 4], at)], w.context());
    await open(w.bytes());
    app.setView('top');
    await find();
    section()!.querySelector<HTMLInputElement>('input[type=checkbox]')!.click();
    const v = app.viewerRef!;
    await vi.waitFor(() => expect(v.annotations).toHaveLength(60), { timeout: 10_000 });
    const spot = v.annotations.map((x) => ({ n: Number(String(x.label).slice(1)), ...v.project(x.a)! }));
    // 번호는 뒤에서 앞, 왼쪽에서 오른쪽
    for (const x of v.annotations) expect(Number(String(x.label).slice(1))).toBe((130 - x.a[1]!) * 1.8 + x.a[0]! / 10);
    // 앞줄부터 채우고 끊기지 않는다: 첫 줄과 끝에서 셋째 줄 안까지
    expect([Math.max(...v.annotations.map((x) => x.a[1]!)), Math.min(...v.annotations.map((x) => x.a[1]!)) <= 30]).toEqual([130, true]);
    const wide = (x: { n: number }): number => 14 + `A${x.n}`.length * 8;
    for (const a of spot) for (const b of spot) if (a !== b) expect(Math.abs(a.y - b.y) >= 26 || a.x + wide(a) <= b.x || b.x + wide(b) <= a.x, `${a.n} ${b.n}`).toBe(true);
  }, 30_000);

  it('화면 글은 네 언어 사전에 모두 있다', async () => {
    await open(assembly());
    await find();
    const walk = document.createTreeWalker(section()!, NodeFilter.SHOW_TEXT);
    const texts: string[] = [...section()!.querySelectorAll('[title]')].map((x) => x.getAttribute('title')!);
    while (walk.nextNode()) if (/[가-힣]/.test(walk.currentNode.textContent!) && !walk.currentNode.parentElement!.closest('[translate=no]')) texts.push(walk.currentNode.textContent!);
    expect(texts.length).toBeGreaterThan(12);
    for (const lang of ['en', 'de', 'ja', 'zh-CN'] as const) for (const t of [...texts, '구멍 B · Ø6.6 ×4', '구멍 자리를 CSV로 저장했습니다.', '다른 구멍과 겹침', '키 홈 폭', '키 홈 길이', '구멍 표']) expect(translate(t, lang), `${lang}: ${t}`).not.toMatch(/[가-힣]/);
  });
});
