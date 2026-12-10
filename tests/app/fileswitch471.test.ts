// @vitest-environment jsdom
/**
 * 471차: 470차가 코드 읽기로만 「다른 파일의 값이 화면에 쓰이지 않음」이라 한 앱 필드와 470차가 생략한 「보기 링크로 켠 단면 뒤 축 고르기」를
 * 실제 앱으로 센다 — 파일 A에서 그 상태를 만들고 → 파일 B를 열어 → B에서 보이는 것(stalestate470 틀).
 * - 보기 링크로 켠 단면 뒤 축(app.ts 모듈 secAxes — 470차: 단면이 꺼지면 syncSection이 비움): A에서 X를 옮기고 뒤집어 기억시킨 뒤 B를 단면 든 보기 링크와 함께
 *   열거나(여는 동안 온 링크 — pendingView), 같은 파일에서 끈 뒤 열린 문서에 온 링크(hashchange)로 켜고 X를 고르면 처음(가운데·+쪽)
 * - 방향 잠금(tangents·코어 추론 잠금 — 새 문서에서 tangents.reset, 코어는 장면을 바꾸면 푼다): A 측정 중 X축 잠금 → B 잠금 없음
 * - 터치 정밀 조준(aim — 새 문서에서 aim.cancel): A에서 길게 눌러 조준하는 중 B를 염 → B 조준 아님·십자선 숨김
 * - 개체 측정 짝(entClosest — 새 문서에서 cancel·null): A 두 개체 결과 → B 누른 개체·결과 없음
 * - 가리키기 스냅 글(hoverSnapText — 같은 글이면 다시 그리지 않는 캐시): A 상태 줄 스냅 글 → B 숨김, B에서 다시 가리키면 보임
 * - 띠 모드(barMode — 모드가 같으면 띠 단추를 다시 맞추지 않는 캐시): A 고른 부품 카드 → B 숨김, B에서 고르면 B의 카드
 * - 보기 링크 대기(pendingView — 「다음에 여는 문서에 적용」): 열린 A에 온 링크는 A에 곧 걸리고 B를 열 때 다시 걸리지 않음. 대조: B를 여는 동안 온 링크는 B에
 * - 실제 앱(StepApp — jsdom, main.ts 차례: 앱 → 번역층 → start, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로 — stalestate470 꼴).
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저(stalestate470과 같은 목록). 13번: 기다림은 마감 안 조건·DOM 조용함(settle).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { touchPointerEvent } from '../../src/app/aim';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { productKeyOf } from '../../src/app/doc';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { errorText, type ParseOptions } from '../../src/app/protocol';
import { hoverSnapLabel } from '../../src/app/snap';
import { cube, StepText } from '../../src/app/stepText';
import { fake2d, fakeGL } from './fakeview';

const B_NAME = 'b471.stp';

/** 파일 B: 예제(파일 A)와 겹치지 않는 자리의 붙은 두 상자를 비스듬히 돌려 둔 것(stalestate470과 같은 꼴) */
function fileB(): Uint8Array {
  const w = new StepText();
  const ctx = w.context('mm');
  const box = w.product('상자', [cube(w, 40, [1000, 1000, 1000], '').solid], ctx);
  const post = w.product('기둥', [cube(w, 10, [1040, 1000, 1000], '').solid], ctx);
  const pBox = w.ax2([0, 0, 0], [1, 1, 1], [1, -1, 0]);
  const pPost = w.ax2([0, 0, 0], [1, 1, 1], [1, -1, 0]);
  const root = w.product('B 조립', [pBox, pPost], ctx, 'SHAPE_REPRESENTATION');
  w.place(root, box, pBox, '상자-1');
  w.place(root, post, pPost, '기둥-1');
  return w.bytes(B_NAME);
}
const B_BYTES = fileB();

/** 해석 워커 대신(화면 쪽 — stalestate470 꼴: 같은 해석 함수) */
class FakeWorker {
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  postMessage(m: { id: number; type: string; name?: string; bytes?: ArrayBuffer; options?: ParseOptions }): void {
    setTimeout(() => {
      if (m.type === 'parse')
        void parseStepFile(m.name!, m.bytes!, () => {}, m.options).then(
          (result) => {
            packSceneNormals(result.scene);
            this.onmessage?.({ data: { id: m.id, type: 'done', result } });
          },
          (e: unknown) => this.onmessage?.({ data: { id: m.id, type: 'error', message: String(e) } }),
        );
      else if (m.type === 'surfaces') this.onmessage?.({ data: { id: m.id, type: 'surfaces', data: null } });
    }, 0);
  }
  terminate(): void {}
}

/** 앱이 쓰는 꼴만 가진 파일(jsdom File에는 arrayBuffer가 없다 — stalestate470과 같음) */
function fileOf(name: string, bytes: Uint8Array): File {
  return {
    name,
    size: bytes.length,
    type: '',
    lastModified: 0,
    arrayBuffer: async () => bytes.slice().buffer,
    slice: (s?: number, e?: number) => ({ arrayBuffer: () => Promise.resolve(bytes.slice(s, e).buffer) }),
  } as unknown as File;
}

/** 앱 안쪽(시험에서만 읽는다 — 470차 표의 필드) */
interface Inner {
  pendingView: unknown;
  tangents: { locked(v: unknown): boolean } | null;
  entClosest: unknown;
  ent: unknown;
  hoverSnapText: string | null;
  barMode: string | null;
}

type PickArgs = Parameters<NonNullable<StepApp['pickCb']>>;

/**
 * 보기 링크로 켠 단면 뒤 축 꼴: [무엇, 길]. 앞서 X를 옮기고(0.2) 뒤집은 뒤 Y로 바꿔 X를 기억시킨다. 링크는 파일 B에서 만든 Z 단면(범위 안 0.7) 든 보기 링크.
 * 'open-other': 파일 A에서 기억시킨 뒤 B를 열고 여는 동안 링크가 옴(pendingView — B를 보인 뒤 걸림) · 'same-off-link': 파일 B에서 기억시킨 뒤 끄고, 열린 문서에 링크(hashchange)
 */
const LINK_SECTION_CASES = [
  ['파일 A에서 X를 옮기고 뒤집은 뒤 파일 B를 단면 든 보기 링크와 함께 열고 X — 처음이면 가운데·+쪽(파일 A의 위치·뒤집기 아님)', 'open-other'],
  ['같은 파일에서 X를 옮기고 뒤집은 뒤 끄고, 열린 문서에 온 단면 든 보기 링크로 켠 뒤 X — 끄고 다시 켜면 처음(끄기 전 위치·뒤집기 아님)', 'same-off-link'],
] as const;

type G = Record<string, unknown>;
const g = globalThis as unknown as G;

describe('471차 실제 앱: 파일 A에서 만든 상태(470차 표의 필드·보기 링크로 켠 단면 뒤 축)가 파일 B에서 보이지 않는다', () => {
  let root: HTMLElement;
  let app: StepApp;
  let inner: Inner;
  let unlocalize: (() => void) | null = null;
  const saved = { worker: g.Worker, getContext: HTMLCanvasElement.prototype.getContext, rect: Element.prototype.getBoundingClientRect, ro: g.ResizeObserver, mm: g.matchMedia };
  /** 잡히지 않은 약속 거부·예외(process·창) */
  const uncaught: string[] = [];
  const onRejection = (r: unknown): void => void uncaught.push(`unhandledRejection: ${errorText(r)}`);
  const onException = (e: unknown): void => void uncaught.push(`uncaughtException: ${errorText(e)}`);
  const onWindowError = (ev: ErrorEvent): void => void uncaught.push(`window error: ${ev.message}`);
  const base = (): string => location.pathname + location.search;

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(stalestate470과 같은 목록)
    await import('opencad-viewer3d/mergegl');
    await import('opencad-viewer3d/pickpreview');
    await import('../../src/app/viewerkit');
    await import('../../src/app/tangent');
    await import('../../src/app/export');
    await import('../../src/app/selink');
    await import('../../src/app/explodebar');
    await import('../../src/app/sample');
    await import('../../src/facesurf');
    process.on('unhandledRejection', onRejection);
    process.on('uncaughtException', onException);
    window.addEventListener('error', onWindowError);
    g.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
    g.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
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
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    inner = app as unknown as Inner;
    unlocalize = await installLocalization(root);
    await app.start();
  });

  afterAll(() => {
    history.replaceState(null, '', base());
    closeMenu();
    closeDialog();
    unlocalize?.();
    root.remove();
    process.off('unhandledRejection', onRejection);
    process.off('uncaughtException', onException);
    window.removeEventListener('error', onWindowError);
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
  });

  const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  /** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, stalestate470과 같음) */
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
  /** 조건이 설 때까지(마감 5 s — ci-guard 13번: 횟수가 아니라 시간과 조건) */
  async function until(ok: () => boolean): Promise<void> {
    const end = Date.now() + 5_000;
    while (!ok() && Date.now() < end) await new Promise((r) => setTimeout(r, 10));
    expect(ok()).toBe(true);
  }

  async function openA(): Promise<void> {
    expect(await app.openSample()).toBe(true);
    await settle();
    expect(app.doc?.name).not.toBe(B_NAME);
  }
  async function openB(): Promise<void> {
    expect(await app.openFile(fileOf(B_NAME, B_BYTES), false)).toBe(true);
    await settle();
    expect(app.doc?.name).toBe(B_NAME);
  }
  /** 그 파일을 열어 두고(이미 열려 있으면 그대로) 단면·측정을 끈다 */
  async function fresh(start: 'A' | 'B'): Promise<void> {
    if (start === 'A' && (!app.doc || app.doc.name === B_NAME)) await openA();
    else if (start === 'B' && app.doc?.name !== B_NAME) await openB();
    app.setSectionAxis(null);
    app.setMeasureKind('points');
    app.toggleMeasure(false);
  }
  /** 주소의 해시만 바꿈(앱은 replaceState로만 바꿔 hashchange는 늘 사용자 몫 — reentry259 꼴) */
  function hashLink(hash: string): void {
    history.replaceState(null, '', base() + hash);
    window.dispatchEvent(new Event('hashchange'));
  }
  /** 3D 보기에 초점을 두고 가상 커서 키 하나(코어가 받는다) */
  function key(k: string): void {
    const c = app.viewer!.canvas;
    if (document.activeElement !== c) c.focus();
    c.dispatchEvent(new KeyboardEvent('keydown', { key: k, code: k, bubbles: true, cancelable: true }));
  }
  /** 축 단추로 X를 켜고 옮겨 뒤집은 뒤 Y로(277차 — 앱이 X의 위치·뒤집기를 기억) */
  function memorizeX(t: number): void {
    app.setSectionAxis(null);
    app.setSectionAxis('x');
    app.viewer!.setSectionAxis('x', t, { flip: true });
    app.setSectionAxis('y');
    expect(app.sectionAxis).toBe('y');
  }
  /** 지금 X 단면의 범위 안 위치(소수 셋째 자리)·뒤집기 */
  function xState(): { axis: string | null; t: number; flip: boolean } {
    const s = app.viewer!.section!;
    return { axis: s.axis, t: Math.round(s.t * 1000) / 1000, flip: s.flip };
  }

  let linkHash = '';
  /** 파일 B에서 Z 단면(범위 안 0.7)을 켠 보기 링크의 해시(한 번 만들어 둠 — 만든 뒤 단면은 끈다) */
  async function sectionLink(): Promise<string> {
    if (linkHash) return linkHash;
    await fresh('B');
    app.setSectionAxis('z');
    app.viewer!.setSectionAxis('z', 0.7);
    linkHash = new URL(app.viewLinkUrl(null).url).hash;
    app.setSectionAxis(null);
    expect({ view: linkHash.includes('view='), on: app.sectionOn }).toEqual({ view: true, on: false });
    return linkHash;
  }

  it.each(LINK_SECTION_CASES)('보기 링크로 켠 단면 뒤 축 — %s', async (_what, how) => {
    const hash = await sectionLink();
    try {
      if (how === 'open-other') {
        await fresh('A');
        memorizeX(0.2);
        // .stp 이름은 앞부분을 읽지 않고 곧 여는 중(setLoading)이 된다 — 그 사이 온 링크는 다음에 보일 문서(B) 몫
        const opening = app.openFile(fileOf(B_NAME, B_BYTES), false);
        hashLink(hash);
        expect(await opening).toBe(true);
        await settle();
        expect(app.doc?.name).toBe(B_NAME);
      } else {
        await fresh('B');
        memorizeX(0.2);
        app.setSectionAxis(null);
        hashLink(hash);
      }
      await until(() => app.sectionOn);
      app.setSectionAxis('x');
      expect(xState()).toEqual({ axis: 'x', t: 0.5, flip: false });
    } finally {
      history.replaceState(null, '', base());
      app.setSectionAxis(null);
    }
  }, 20_000);

  it('방향 잠금 — 파일 A 측정 중 건 X축 잠금은 파일 B의 측정 잠금(상태·코어·접선 기록)으로 남지 않는다', async () => {
    await fresh('A');
    app.toggleMeasure(true);
    await settle();
    const v = app.viewer!;
    expect(v.setMeasureInferenceLock('x')).toBe(true);
    await settle();
    const lockA = app.snapshot().measureLock;
    await openB();
    const s = app.snapshot();
    expect({ lockA: !!lockA, measuring: s.measuring, lock: s.measureLock, core: v.measureInferenceLock, tangent: inner.tangents?.locked(v) ?? false }).toEqual({
      lockA: true,
      measuring: true,
      lock: null,
      core: null,
      tangent: false,
    });
    app.toggleMeasure(false);
  }, 20_000);

  it('터치 정밀 조준 — 파일 A에서 길게 눌러 조준하던 십자선은 파일 B에 남지 않는다', async () => {
    await fresh('A');
    app.toggleMeasure(true);
    await settle();
    const c = app.viewer!.canvas;
    c.dispatchEvent(touchPointerEvent('pointerdown', 71, 400, 300));
    try {
      await until(() => app.snapshot().aiming);
      const shownA = !(root.querySelector<HTMLElement>('.aim-reticle')?.hidden ?? true);
      await openB();
      const r = root.querySelector<HTMLElement>('.aim-reticle');
      expect({ shownA, aiming: app.snapshot().aiming, reticleHidden: r ? r.hidden : true }).toEqual({ shownA: true, aiming: false, reticleHidden: true });
    } finally {
      c.dispatchEvent(touchPointerEvent('pointerup', 71, 400, 300));
      app.toggleMeasure(false);
    }
  }, 20_000);

  it('개체 측정 짝 — 파일 A의 두 개체 결과·최소 거리 짝은 파일 B의 개체 측정에 남지 않는다', async () => {
    await fresh('A');
    await until(() => !!inner.ent);
    app.toggleMeasure(true);
    app.setMeasureKind('entities');
    await settle();
    const A = app.doc!;
    const faced = (): typeof A.scene.meshes => A.scene.meshes.filter((m) => A.faces?.tableOf.has(m.id)).slice(0, 2);
    await until(() => faced().length === 2);
    const ev = { pointerType: 'mouse', clicks: 1, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false } as unknown as PickArgs[1];
    for (const m of faced()) app.pickCb!({ kind: 'mesh', id: m.id, point: [m.positions[0]!, m.positions[1]!, m.positions[2]!], index: 0 } as unknown as PickArgs[0], ev);
    await until(() => A.ent.picks.length === 2 && !!A.ent.result);
    const picksA = app.snapshot().entity?.picks.length ?? 0;
    await openB();
    expect({ picksA, entity: app.snapshot().entity, closest: inner.entClosest }).toEqual({ picksA: 2, entity: { picks: [], lines: [] }, closest: null });
    app.setMeasureKind('points');
    app.toggleMeasure(false);
  }, 20_000);

  it('가리키기 스냅 글 — 파일 A에서 가상 커서로 본 스냅 글은 파일 B 상태 줄에 남지 않고, B에서 다시 가리키면 다시 보인다', async () => {
    await fresh('A');
    app.toggleMeasure(true);
    await settle();
    const snap = (): { hidden: boolean; text: string } => {
      const el = root.querySelector<HTMLElement>('.status-snap')!;
      return { hidden: !!el.hidden, text: el.textContent ?? '' };
    };
    const v = app.viewer!;
    const R6 = Array<string>(6).fill('ArrowRight');
    /** 가상 커서 키를 차례로(걸음 5화소) 누른 뒤 커서·찍은 점 수 */
    const steps = async (keys: readonly string[]): Promise<{ cursor: boolean; points: number }> => {
      for (const k of keys) key(k);
      await settle();
      return { cursor: !!v.keyboardCursor, points: v.measurePointCount };
    };
    try {
      // A: 커서를 켜(가운데) 오른쪽 60화소 — 모형의 끝점 위(첫 돌림 진단: 가운데 「곡면 위 점」, 30화소 「꼭짓점」, 60화소 「끝점」)
      // 앞 시험의 정밀 조준이 코어에 보낸 마우스 꼴 움직임으로 앱이 「마우스가 3D 보기 위」(pointerIn — 화살표 = 앱 잠금)로 둔 것을 걷는다(218차: 마우스가 밖이면 화살표 = 커서)
      app.viewer!.canvas.dispatchEvent(new Event('pointerleave', { bubbles: true }));
      await steps(['ArrowUp']);
      await until(() => !!v.keyboardCursor);
      const atA = await steps([...R6, ...R6]);
      const a = snap();
      await openB();
      // B를 연 바로 뒤: 가상 커서는 켜진 채(화면 자리 — 측정 모드처럼 화면 상태) 코어가 B 장면에서 커서 아래 점을 다시 구한다 — 상태 줄 글은 그 점의 이름(snap.ts hoverSnapLabel —
      // 첫 점이 없어 끌어온 점 안내 이름 guideLabelOf는 서지 않음)이어야 하고, 캐시(hoverSnapText)는 보인 글과 같아야 한다(A 글이 남으면 다름)
      const s = snap();
      const shown = s.hidden ? null : s.text;
      const b = { own: shown === hoverSnapLabel(v.measureHoverSnap, false), cache: inner.hoverSnapText === shown, points: v.measurePointCount };
      // B에서 다시 가리킴: 30화소 왼쪽(B 모형 위) — 보인 글이 그 자리 B 코어 커서 아래 점의 이름(캐시가 막지 않음)
      const atB = await steps(Array<string>(6).fill('ArrowLeft'));
      const t = snap();
      const again = { shown: !t.hidden && t.text !== '', own: (t.hidden ? null : t.text) === hoverSnapLabel(v.measureHoverSnap, false) };
      expect({ atA, a: !a.hidden && a.text !== '', b, atB, again }).toEqual({
        atA: { cursor: true, points: 0 },
        a: true,
        b: { own: true, cache: true, points: 0 },
        atB: { cursor: true, points: 0 },
        again: { shown: true, own: true },
      });
    } finally {
      (document.activeElement as HTMLElement | null)?.blur();
      app.toggleMeasure(false);
    }
  }, 20_000);

  it('띠 모드 — 파일 A의 고른 부품 카드는 파일 B에 남지 않고, B에서 고르면 B의 카드', async () => {
    await fresh('A');
    const bar = root.querySelector<HTMLElement>('.measure-bar')!;
    const pick = (): void => {
      const d = app.doc!;
      app.selectKey(d.scene.meshes.map((m) => productKeyOf(d.products, m.id)).find((k) => !!k)!);
    };
    app.togglePanel(false);
    try {
      pick();
      await settle();
      const a = { shown: !bar.hidden, text: bar.textContent ?? '', mode: inner.barMode };
      await openB();
      const b = { hidden: bar.hidden, mode: inner.barMode };
      pick();
      await settle();
      const again = { shown: !bar.hidden, sameText: (bar.textContent ?? '') === a.text, mode: inner.barMode };
      expect({ a: { shown: a.shown, mode: a.mode }, b, again }).toEqual({
        a: { shown: true, mode: 'select' },
        b: { hidden: true, mode: null },
        again: { shown: true, sameText: false, mode: 'select' },
      });
    } finally {
      app.clearSelection();
      app.togglePanel(true);
    }
  }, 20_000);

  it('보기 링크 대기 — 열린 파일 A에 온 보기 링크는 A에 곧 걸리고 파일 B를 열 때 다시 걸리지 않는다 · 대조: B를 여는 동안 온 링크는 B에', async () => {
    await fresh('A');
    const nameA = app.doc!.name;
    const own = app as unknown as G;
    const calls: (string | null)[] = [];
    const orig = app.applyViewLink.bind(app);
    own.applyViewLink = (link: Parameters<StepApp['applyViewLink']>[0]) => (calls.push(app.doc?.name ?? null), orig(link));
    const hash = new URL(app.viewLinkUrl(null).url).hash;
    try {
      hashLink(hash);
      await settle();
      const afterA = { calls: [...calls], pending: inner.pendingView };
      await openB();
      const afterB = { calls: [...calls], pending: inner.pendingView };
      // 대조(설계 — 「다음에 여는 문서에 적용」): 여는 동안 온 링크는 그다음 보일 문서에
      const opening = app.openFile(fileOf(B_NAME, B_BYTES), false);
      hashLink(hash);
      expect(await opening).toBe(true);
      await settle();
      await until(() => calls.length === 2);
      expect({ afterA, afterB, calls, pending: inner.pendingView }).toEqual({
        afterA: { calls: [nameA], pending: null },
        afterB: { calls: [nameA], pending: null },
        calls: [nameA, B_NAME],
        pending: null,
      });
    } finally {
      Reflect.deleteProperty(own, 'applyViewLink');
      history.replaceState(null, '', base());
    }
  }, 20_000);

  it('처음부터 잡히지 않은 약속 거부·예외가 없다', () => {
    expect(uncaught).toEqual([]);
  });
});
