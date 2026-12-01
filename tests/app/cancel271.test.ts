// @vitest-environment jsdom
/**
 * 271차(재발 막기): 오래 걸리는 일 그만두기(취소) 견딤 — 큰 STEP·IGES·압축 파일이나 느린 기기에서 몇 초~몇십 초 걸리는 일(파일 읽기·주소 받기 → 압축 풀기·해석 워커 →
 * 화면에 올리기, 다시 삼각화, 질량 속성 적분, 간섭 검사)을 사용자가 그만둘 때(리드가 적어 둔 기준):
 * (가) 그만둘 길이 보이고 닿는다(덮개 「취소」·Esc, 간섭 검사 「멈추기」 — 연타·Esc 누르고 있음에도 한 번만, 「열기를 취소했습니다.」 알림 하나),
 * (나) 그만두면 일이 실제로 멈추고(워커 terminate·AbortSignal·차례) 그만둔 일의 늦은 결과가 화면·워커에 남지 않는다,
 * (다) 그만둔 뒤 앞 상태가 그대로다(앞 문서·분해·단면·패널 탭·질량 속성 적분·곡면 품질 설정, 덮개가 닫히고 초점이 돌아옴),
 * (라) 그만둔 바로 뒤 다시 하기가 된다(같은 파일·다른 파일·다시 삼각화·검사 — 죽은 워커를 다시 쓰지 않음, 다른 열기가 대신해도 한쪽만).
 * - 271차 고침 둘(.runtime 표 C6·C7): A 해석을 마치고 화면에 올리는 중에 그만두거나 다른 열기가 대신하면 그 해석이 워커에 남긴 적분 거리·곡면 정의를 워커째 버린다
 *   (267차 실패 길과 같게 — 전에는 워커가 쥔 채 남아 앞 문서가 그만둔 파일의 것을 받을 수 있었다), B 다시 삼각화를 그만두면 곡면 품질 설정이 연 문서의 값으로 돌아간다
 *   (전에는 새 값으로 남아 같은 값을 다시 골라도 다시 삼각화하지 않았다).
 * - 실제 앱(StepApp — jsdom, main.ts 차례: 앱 → 번역층 → start, 실제 코어·가짜 WebGL2, 해석·검사는 가짜 Worker가 실제 워커 본문으로 — lowmem267 꼴).
 *   「오래 걸림」은 쥔 약속으로 흉내 낸다: 워커 본문에 건네기(해석·검사 요청)·화면에 건네기(해석 끝)·파일 읽기·주소 받기 조각을 붙잡아 두고 그사이 그만두기·다른 열기를 보낸다
 *   (진짜 시계로 기다리지 않는다). 해석 끝 뒤 화면에 올리는 단계는 마이크로태스크만 비워 맞춘다(ci-guard 13번 예외 — 이벤트 고리를 넘기지 않음).
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저(267·270차와 같은 목록). 13번: 끝남은 vi.waitFor 상한, 다시 그리기는 마감 안에서 DOM이 조용할 때까지.
 *   가짜(Worker·fetch)는 끝나면 원래대로 돌린다.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { readDisplaySettings } from '../../src/app/display';
import type { StepDoc } from '../../src/app/doc';
import { installLocalization } from '../../src/app/i18n';
import { closeMenu } from '../../src/app/menu';
import { errorText } from '../../src/app/protocol';
import { sampleStepText } from '../../src/app/sample';
import { fake2d, fakeGL } from './fakeview';

/** 끝나야 하는 상한(ms) */
const LIMIT_MS = 5_000;
const CANCELLED = '열기를 취소했습니다.';
/** 다른 파일을 열어 적분을 멈춘 안내(propsview.ts — 해석 단계에서 그만둔 뒤 지금 꼴) */
const OTHER_FILE = '다른 파일을 여느라 곡면 적분을 멈췄습니다';
const SAMPLE = new TextEncoder().encode(sampleStepText());

// ───────────────────────── 가짜 Worker(쥔 약속) ─────────────────────────

type Msg = { id: number; type: string } & Record<string, unknown>;
/** 워커 본문이 쓰는 self(가짜 — 받기·보내기) */
interface Ctx {
  onmessage: ((ev: { data: unknown }) => unknown) | null;
  onmessageerror: ((ev: { data: unknown }) => unknown) | null;
  postMessage: (m: unknown, transfer?: unknown[]) => void;
}
const parseCtx: Ctx = { onmessage: null, onmessageerror: null, postMessage: (m) => out(m as Msg, parseCtx) };
const checkCtx: Ctx = { onmessage: null, onmessageerror: null, postMessage: (m) => out(m as Msg, checkCtx) };
/** 본문이 보낸 것을 받을 가짜 Worker(마지막으로 본문에 건넨 것) */
const live: { parse: FakeWorker | null; check: FakeWorker | null } = { parse: null, check: null };

function out(m: Msg, from: Ctx): void {
  const w = from === parseCtx ? live.parse : live.check;
  setTimeout(() => w?.reply(m), 0);
}

/**
 * 붙잡기: parse — 해석 요청을 본문에 건네지 않고 쥔다(해석·압축 풀기 중), done — 본문이 보낸 해석 끝을 화면에 건네지 않고 쥔다, check — 검사 요청을 쥔다,
 * props — 질량 속성 적분 요청을 쥔다(「계산 중」인 채로)
 */
const gate = { parse: false, done: false, check: false, props: false };
/** 쥔 건네기(놓으면 그때 건넨다 — 끝낸 워커면 건네지 않는다) */
const heldIn: (() => void)[] = [];
const heldOut: (() => void)[] = [];

/** 가짜 Worker(화면 쪽) — 이름(opencad-step-parse·opencad-step-check)으로 갈래를 가른다 */
class FakeWorker {
  static made: FakeWorker[] = [];
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  terminated = false;
  readonly kind: 'parse' | 'check';
  readonly got: Msg[] = [];
  constructor(_url: unknown, opts?: { name?: string }) {
    this.kind = opts?.name?.includes('check') ? 'check' : 'parse';
    FakeWorker.made.push(this);
  }
  postMessage(m: Msg): void {
    this.got.push(m);
    if (this.kind === 'parse' && m.type === 'props' && gate.props) return;
    const ctx = this.kind === 'parse' ? parseCtx : checkCtx;
    const go = (): void => {
      if (this.terminated) return;
      live[this.kind] = this;
      void ctx.onmessage?.({ data: m });
    };
    if ((this.kind === 'parse' && m.type === 'parse' && gate.parse) || (this.kind === 'check' && gate.check)) heldIn.push(go);
    else setTimeout(go, 0);
  }
  /** 워커가 보낸 것을 화면에 건넨다(끝낸 워커는 건네지 않는다 — 브라우저 꼴: terminate가 바깥 포트의 받은 메시지 줄을 비운다) */
  reply(data: Msg): void {
    if (this.terminated) return;
    if (this.kind === 'parse' && data.type === 'done' && gate.done) return void heldOut.push(() => this.reply(data));
    this.onmessage?.({ data });
  }
  terminate(): void {
    this.terminated = true;
  }
}

/** 쥔 건네기를 모두 놓는다(끝낸 워커 것은 아무것도 하지 않는다) */
function release(list: (() => void)[]): void {
  for (const f of list.splice(0)) f();
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;
const saved = { worker: g.Worker };

beforeAll(async () => {
  // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(267·270차와 같은 목록)
  await import('opencad-viewer3d/mergegl');
  await import('opencad-viewer3d/pickpreview');
  await import('../../src/app/viewerkit');
  await import('../../src/app/tangent');
  await import('../../src/app/export');
  await import('../../src/app/selink');
  await import('../../src/app/explodebar');
  await import('../../src/app/sample');
  await import('../../src/facesurf');
  // 워커 본문은 들여올 때 self를 잡는다(254·267차 꼴) — 둘을 각자의 가짜 self로
  vi.stubGlobal('self', parseCtx);
  await import('../../src/worker/parse.worker');
  vi.stubGlobal('self', checkCtx);
  await import('../../src/worker/check.worker');
  vi.unstubAllGlobals();
  g.Worker = FakeWorker;
});

afterAll(() => {
  g.Worker = saved.worker;
});

// ───────────────────────── 실제 앱 ─────────────────────────

/** 앱이 쓰는 꼴만 가진 파일(jsdom File에는 arrayBuffer가 없다 — 253차와 같음). wait: 읽기를 쥔 약속(놓을 때까지 끝나지 않음 — 브라우저 파일 읽기는 신호를 받지 않는다) */
function fileOf(name: string, wait?: Promise<void>): File {
  return {
    name,
    size: SAMPLE.length,
    type: '',
    lastModified: 0,
    arrayBuffer: async () => {
      await wait;
      return SAMPLE.slice().buffer;
    },
    slice: (s?: number, e?: number) => ({ arrayBuffer: async () => SAMPLE.slice(s, e).buffer }),
  } as unknown as File;
}
/** 쥔 약속과 놓는 함수 */
function held(): { p: Promise<void>; give: () => void } {
  let give!: () => void;
  const p = new Promise<void>((r) => (give = r));
  return { p, give };
}

/** 앱 안쪽(시험에서만 읽는다) */
interface Inner {
  client: { busy: boolean; lastDone: number; lastSurf: number; faceSurfaces(): Promise<unknown> };
  source: { quality: string } | null;
  checkWorker: unknown;
  busyEl: HTMLElement;
  panel: { el: HTMLElement; setTab(t: 'tree' | 'props'): void };
}

describe('271차 실제 앱: 오래 걸리는 일을 그만두면 일이 멈추고 앞 상태 그대로, 바로 다시 할 수 있다', () => {
  let root: HTMLElement;
  let app: StepApp;
  let inner: Inner;
  let unlocalize: (() => void) | null = null;
  const view = {
    getContext: HTMLCanvasElement.prototype.getContext,
    rect: Element.prototype.getBoundingClientRect,
    ro: g.ResizeObserver,
    mm: g.matchMedia,
    fetch: g.fetch,
  };
  /** 잡히지 않은 약속 거부·예외(process·창) */
  const uncaught: string[] = [];
  const onRejection = (r: unknown): void => void uncaught.push(`unhandledRejection: ${errorText(r)}`);
  const onException = (e: unknown): void => void uncaught.push(`uncaughtException: ${errorText(e)}`);
  const onWindowError = (ev: ErrorEvent): void => void uncaught.push(`window error: ${ev.message}`);

  beforeAll(async () => {
    process.on('unhandledRejection', onRejection);
    process.on('uncaughtException', onException);
    window.addEventListener('error', onWindowError);
    // jsdom에 없는 ResizeObserver·matchMedia는 하는 일 없는 꼴로(253~270차와 같음 — 넓은 화면: 패널이 열린다)
    g.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
    g.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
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
    // main.ts와 같은 차례: 앱 → 번역층 → start
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    inner = app as unknown as Inner;
    unlocalize = await installLocalization(root);
    await app.start();
    // 앞 문서 A(예제와 같은 바이트) — 질량 속성 적분까지 끝낸다
    expect(await app.openFile(fileOf('a.stp'))).toBe(true);
    await until('A 적분 중', () => app.doc?.props.state === 'done');
    await settle();
  }, 20_000);

  afterAll(() => {
    closeMenu();
    closeDialog();
    unlocalize?.();
    root.remove();
    process.off('unhandledRejection', onRejection);
    process.off('uncaughtException', onException);
    window.removeEventListener('error', onWindowError);
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = view.getContext;
    Element.prototype.getBoundingClientRect = view.rect;
    g.ResizeObserver = view.ro;
    g.matchMedia = view.mm;
    g.fetch = view.fetch;
  });

  const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  /** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, 266~270차 꼴: 조용함은 처음부터 재고 남은 만큼만 잔다) */
  async function settle(): Promise<void> {
    let last = Date.now();
    const end = last + 15_000;
    const mo = new MutationObserver(() => (last = Date.now()));
    mo.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
    try {
      await frame();
      await frame();
      while (Date.now() - last < 40 && Date.now() < end) await new Promise((r) => setTimeout(r, Math.max(1, 40 - (Date.now() - last))));
    } finally {
      mo.disconnect();
    }
    if (Date.now() - last < 40) throw new Error('기다림 끝: DOM이 조용해지지 않음');
  }
  /** 조건이 설 때까지(상한) */
  function until(what: string, ok: () => boolean): Promise<void> {
    return vi.waitFor(
      () => {
        if (!ok()) throw new Error(what);
      },
      { timeout: LIMIT_MS, interval: 10 },
    );
  }
  /** 마이크로태스크만 비운다(이벤트 고리를 넘기지 않음 — ci-guard 13번 예외): 해석 끝을 받은 load가 「화면에 올리는 중」의 그림 틈(nextPaint)까지 간다 */
  async function microtasks(): Promise<void> {
    for (let i = 0; i < 20; i++) await Promise.resolve();
  }
  const toasts = (): HTMLElement => root.querySelector<HTMLElement>('.toasts')!;
  /** 알림 [종류, 글](차례 그대로) */
  const shown = (): [string, string][] =>
    [...toasts().children].map((t) => [['info', 'warn', 'error'].find((k) => t.classList.contains(k)) ?? '?', t.querySelector(':scope > span')?.textContent ?? '']);
  /** 그 이름을 해석하라고 받은 가짜 워커 */
  const parsedBy = (name: string): FakeWorker | undefined => FakeWorker.made.find((w) => w.got.some((m) => m.type === 'parse' && m.name === name));
  const parseOf = (name: string): Msg | undefined => parsedBy(name)?.got.find((m) => m.type === 'parse' && m.name === name);
  const lastCheck = (): FakeWorker => FakeWorker.made.filter((w) => w.kind === 'check').at(-1)!;
  const cancelBtn = (): HTMLButtonElement => inner.busyEl.querySelector<HTMLButtonElement>('button')!;
  /** 다 열었음: 문서 있음·덮개 닫힘·해석 빔 */
  const idle = (): boolean => !!app.doc && !app.loading && inner.busyEl.hidden && !inner.client.busy;
  /** 해석 요청을 쥔 채 그 파일을 열기 시작한다(해석 단계에서 멈춤). 열기 약속은 칸에 담아 돌려준다(async 함수가 약속을 돌려주면 그 끝까지 기다리게 되므로) */
  async function openHeld(name: string): Promise<{ p: Promise<boolean> }> {
    gate.parse = true;
    const p = app.openFile(fileOf(name));
    await until(`${name}: 해석 요청이 아직 없음`, () => heldIn.length === 1);
    return { p };
  }
  /** 해석을 끝까지 시키고 그 끝을 화면에 건넨 뒤 load가 「화면에 올리는 중」 그림 틈에서 기다리게 한다(열기 약속은 칸에 담아) */
  async function openToUpload(name: string): Promise<{ p: Promise<boolean> }> {
    gate.done = true;
    const p = app.openFile(fileOf(name));
    try {
      await until(`${name}: 해석 끝이 아직 없음`, () => heldOut.length === 1);
    } finally {
      gate.done = false;
    }
    release(heldOut);
    await microtasks();
    expect([name, app.loading?.stage]).toEqual([name, '화면에 올리는 중']);
    return { p };
  }

  it('보통 열기(그만두지 않음)는 그대로: 문서가 열리고 덮개 닫힘·적분 끝·워커는 살아 있고 취소 알림이 없다', async () => {
    toasts().replaceChildren();
    expect(await app.openFile(fileOf('n.stp'))).toBe(true);
    await until('n 적분 중', () => app.doc?.props.state === 'done');
    await settle();
    expect([app.doc?.name, idle(), parsedBy('n.stp')!.terminated, inner.client.lastDone > 0, shown().filter(([, t]) => t === CANCELLED)]).toEqual(['n.stp', true, false, true, []]);
  }, 20_000);

  it('(가) 여는 중 덮개의 「취소」 단추가 보이고 닿으며 Esc로도 그만둔다 — 단추 두 번·Esc 누르고 있음(되풀이)을 더해도 알림 하나', async () => {
    const prev = app.doc!;
    toasts().replaceChildren();
    const { p } = await openHeld('k.stp');
    const btn = cancelBtn();
    expect([inner.busyEl.hidden, btn.textContent, btn.disabled, btn.tabIndex, !!app.loading]).toEqual([false, '취소', false, 0, true]);
    document.body.focus();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    for (let i = 0; i < 3; i++) window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', repeat: true, bubbles: true, cancelable: true }));
    btn.click();
    btn.click();
    expect(await p).toBe(false);
    // 알림은 3.5초 뒤 닫히니(진짜 시계) 그만둔 바로 뒤에 센다
    const said = shown();
    gate.parse = false;
    release(heldIn);
    await settle();
    expect([app.doc === prev, app.loading, inner.busyEl.hidden, parsedBy('k.stp')!.terminated, said]).toEqual([true, null, true, true, [['info', CANCELLED]]]);
  }, 20_000);

  it('(나)(다)(라) 해석 중 그만두면 그 워커를 끝내고 앞 문서·분해·단면·패널 탭이 그대로, 초점은 3D 보기 — 늦게 온 해석 끝은 버리고 같은 파일을 바로 다시 열면 새 워커로 열린다', async () => {
    const prev = app.doc!;
    app.toggleExplode(true);
    app.setSectionAxis('x');
    inner.panel.setTab('props');
    await settle();
    const before = [app.explodeOpen, prev.explode, app.sectionAxis, prev.panelTab];
    expect(before).toEqual([true, 0.5, 'x', 'props']);
    toasts().replaceChildren();
    const { p } = await openHeld('c5.stp');
    const btn = cancelBtn();
    btn.focus();
    btn.click();
    expect(await p).toBe(false);
    const said = shown();
    gate.parse = false;
    release(heldIn);
    const w = parsedBy('c5.stp')!;
    // 늦게 온 해석 끝(브라우저가 끝낸 워커의 소식을 건넸다고 쳐도) — 기다리는 요청이 없어 버린다
    w.onmessage?.({ data: { id: parseOf('c5.stp')!.id, type: 'done', result: {} } });
    await settle();
    expect([w.terminated, app.doc === prev, app.loading, inner.busyEl.hidden, document.activeElement === app.viewerRef?.canvas, app.explodeOpen, prev.explode, app.sectionAxis, prev.panelTab, said]).toEqual([
      true,
      true,
      null,
      true,
      true,
      ...before,
      [['info', CANCELLED]],
    ]);
    // 바로 다시 열기: 새 워커로 끝까지(끝낸 워커를 다시 쓰지 않는다)
    expect(await app.openFile(fileOf('c5b.stp'))).toBe(true);
    await settle();
    const w2 = parsedBy('c5b.stp')!;
    expect([app.doc?.name, w2 !== w, w2.terminated, idle()]).toEqual(['c5b.stp', true, false, true]);
  }, 20_000);

  it('(나)(다)(라) 파일 읽기·주소 받기 중 그만두면 받기를 끊고(신호) 늦게 끝난 읽기는 해석에 닿지 않으며 앞 문서 그대로 — 다시 받으면 열린다', async () => {
    const prev = app.doc!;
    // 파일 읽기(브라우저 읽기는 신호를 받지 않는다 — 끝까지 읽은 바이트를 차례로 버린다)
    toasts().replaceChildren();
    const r = held();
    const pf = app.openFile(fileOf('r.stp', r.p));
    expect(app.loading?.name).toBe('r.stp');
    app.cancel();
    const said = shown();
    r.give();
    expect(await pf).toBe(false);
    // 주소 받기: 조각을 쥔 받기 — 그만두면 신호가 끊겨 기다리던 읽기가 AbortError로 끝난다
    const net = { aborted: false, waiting: 0, full: false };
    g.fetch = async (_url: string, init?: { signal?: AbortSignal }) => {
      const signal = init?.signal;
      let sent = false;
      return {
        ok: true,
        status: 200,
        headers: { get: (k: string): string | null => (k.toLowerCase() === 'content-length' ? String(SAMPLE.length) : null) },
        body: {
          getReader: () => ({
            read: (): Promise<{ done: boolean; value?: Uint8Array }> => {
              if (sent) return Promise.resolve({ done: true });
              if (net.full) {
                sent = true;
                return Promise.resolve({ done: false, value: SAMPLE.slice() });
              }
              net.waiting++;
              return new Promise((_, reject) =>
                signal?.addEventListener('abort', () => {
                  net.aborted = true;
                  reject(new DOMException('The operation was aborted.', 'AbortError'));
                }),
              );
            },
          }),
        },
      };
    };
    const pu = app.openUrl('files/u.stp');
    await until('받기가 아직 조각을 기다리지 않음', () => net.waiting === 1);
    toasts().replaceChildren();
    app.cancel();
    said.push(...shown());
    expect(await pu).toBe(false);
    await settle();
    expect([net.aborted, app.doc === prev, app.loading, inner.busyEl.hidden, parsedBy('r.stp'), parsedBy('u.stp'), said]).toEqual([
      true,
      true,
      null,
      true,
      undefined,
      undefined,
      [
        ['info', CANCELLED],
        ['info', CANCELLED],
      ],
    ]);
    // 다시 받기: 열린다
    net.full = true;
    expect(await app.openUrl('files/u.stp')).toBe(true);
    await settle();
    expect([app.doc?.name, idle()]).toEqual(['u.stp', true]);
  }, 20_000);

  it('고침 A (나)(다) 해석을 마치고 화면에 올리는 중에 그만두면 그 해석이 워커에 남긴 적분 거리·곡면 정의를 워커째 버린다 — 앞 문서 그대로, 다시 열기는 새 워커', async () => {
    const prev = app.doc!;
    toasts().replaceChildren();
    const { p } = await openToUpload('c6.stp');
    const w = parsedBy('c6.stp')!;
    app.cancel();
    const said = shown();
    expect(await p).toBe(false);
    await settle();
    // 전에는 기다리는 해석이 없어 client.cancel이 돌아가 워커가 그만둔 파일의 적분 거리(lastDone)를 쥔 채 남았다 — 앞 문서가 그 곡면 정의·적분을 받을 수 있었다
    expect([w.terminated, inner.client.lastDone, inner.client.lastSurf, await inner.client.faceSurfaces(), app.doc === prev, app.loading, inner.busyEl.hidden, said]).toEqual([
      true,
      0,
      0,
      null,
      true,
      null,
      true,
      [['info', CANCELLED]],
    ]);
    // 다시 열기: 새 워커
    expect(await app.openFile(fileOf('c6b.stp'))).toBe(true);
    await settle();
    expect([app.doc?.name, parsedBy('c6b.stp') !== w, idle()]).toEqual(['c6b.stp', true, true]);
  }, 20_000);

  it('고침 A (나)(라) 화면에 올리는 중인 열기를 다른 열기가 대신하면(새 파일을 읽는 동안) 앞 해석이 남긴 것을 워커째 버리고, 새 파일은 새 워커로 열린다(한쪽만)', async () => {
    const { p } = await openToUpload('d6.stp');
    const w = parsedBy('d6.stp')!;
    const e = held();
    const pe = app.openFile(fileOf('e6.stp', e.p));
    expect(await p).toBe(false);
    // 새 파일을 읽는 동안: 앞 해석의 찌꺼기가 없다(전에는 새 해석을 보낼 때까지, 새 열기가 읽기에서 실패하면 그 뒤로도 남았다)
    const during = [w.terminated, inner.client.lastDone, app.loading?.name];
    e.give();
    expect(await pe).toBe(true);
    await settle();
    expect([...during, app.doc?.name, parsedBy('e6.stp') !== w, idle()]).toEqual([true, 0, 'e6.stp', 'e6.stp', true, true]);
  }, 20_000);

  it('(다) 다른 열기를 읽는 동안 그만두면 앞 문서의 질량 속성 적분은 그대로 이어지고(고침 A가 건드리지 않음), 해석 중에 그만두면 지금 꼴대로 멈춤 안내', async () => {
    gate.props = true;
    let P: StepDoc;
    try {
      expect(await app.openFile(fileOf('p7.stp'))).toBe(true);
      await until('적분 요청이 아직 없음', () => parsedBy('p7.stp')!.got.some((m) => m.type === 'props'));
      P = app.doc!;
      const pw = parsedBy('p7.stp')!;
      // 읽기 단계에서 그만둠: 해석 워커에 닿지 않아 적분 거리·받는 곳이 그대로
      const q = held();
      const pq = app.openFile(fileOf('q7.stp', q.p));
      app.cancel();
      q.give();
      expect(await pq).toBe(false);
      await settle();
      expect([P.props.state, pw.terminated, inner.client.lastDone === parseOf('p7.stp')!.id, parsedBy('q7.stp')]).toEqual(['running', false, true, undefined]);
      // 해석 단계에서 그만둠: 새 해석 시작이 앞 적분을 멈췄다(워커 하나 — 설계, 안내 「다른 파일을 여느라 … 다시 열면 다시 구합니다」)
      const { p: pr } = await openHeld('r7.stp');
      app.cancel();
      expect(await pr).toBe(false);
      gate.parse = false;
      release(heldIn);
      inner.panel.setTab('props');
      await settle();
      expect([app.doc === P, P.props.state, inner.panel.el.textContent!.includes(OTHER_FILE)]).toEqual([true, 'stopped', true]);
      inner.panel.setTab('tree');
    } finally {
      gate.props = false;
    }
  }, 20_000);

  it('고침 B (다)(라) 다시 삼각화(곡면 품질 바꿈)를 그만두면 곡면 품질 설정이 연 문서의 값으로 돌아가고(설정 상자·저장소), 같은 값을 다시 고르면 다시 삼각화한다', async () => {
    const d = app.doc!;
    expect([inner.source?.quality, app.displaySettings.quality]).toEqual(['normal', 'normal']);
    toasts().replaceChildren();
    gate.parse = true;
    let again = false;
    let said: [string, string][] = [];
    try {
      app.setDisplay({ quality: 'fine' });
      expect(!!app.loading).toBe(true);
      await until('다시 삼각화 해석 요청이 아직 없음', () => heldIn.length === 1);
      app.cancel();
      said = shown();
    } finally {
      gate.parse = false;
      release(heldIn);
    }
    await settle();
    app.showDisplaySettings();
    const picked = document.querySelector<HTMLSelectElement>('dialog select[aria-label="곡면 품질"]')?.value;
    closeDialog();
    const after = [app.doc === d, inner.source?.quality, app.displaySettings.quality, readDisplaySettings(localStorage).quality, picked, said];
    // 다시 하기: 같은 값을 다시 고르면 다시 삼각화(전에는 설정이 이미 그 값이라 바뀜이 없었다)
    try {
      app.setDisplay({ quality: 'fine' });
      again = !!app.loading;
      if (again) await until('다시 삼각화가 아직 끝나지 않음', () => idle() && inner.source?.quality === 'fine');
    } finally {
      app.setDisplay({ quality: 'normal' });
      await until('보통 품질로 아직 돌아오지 않음', () => idle() && inner.source?.quality === 'normal');
      await settle();
    }
    expect([...after, again]).toEqual([true, 'normal', 'normal', 'normal', 'normal', [['info', CANCELLED]], true]);
  }, 30_000);

  it('(가)(나)(라) 간섭 검사: 나무 탭 「멈추기」가 닿고 누르면 검사 워커를 끝내며 「검사 중」이 남지 않는다 — 다시 누르면 새 워커로 끝까지', async () => {
    const d = app.doc!;
    inner.panel.setTab('tree');
    await settle();
    gate.check = true;
    try {
      app.runInterference();
      await settle();
      const stop = [...inner.panel.el.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === '멈추기');
      const w = lastCheck();
      expect([d.interference?.running, !!stop, inner.panel.el.textContent!.includes('검사 중')]).toEqual([true, true, true]);
      stop!.click();
      gate.check = false;
      release(heldIn);
      await settle();
      expect([w.terminated, d.interference, inner.checkWorker, inner.panel.el.textContent!.includes('검사 중')]).toEqual([true, undefined, null, false]);
    } finally {
      gate.check = false;
    }
    const made = FakeWorker.made.length;
    app.runInterference();
    await until('검사 중에 남음', () => d.interference?.running === false);
    await settle();
    expect([FakeWorker.made.length - made, !!d.interference?.result, d.interference?.error ?? null, lastCheck().terminated]).toEqual([1, true, null, true]);
    app.clearInterference();
  }, 20_000);

  it('처음부터 잡히지 않은 약속 거부·예외가 없다', () => {
    expect(uncaught).toEqual([]);
  });
});
