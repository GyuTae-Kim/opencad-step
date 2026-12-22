// @vitest-environment jsdom
/**
 * 303차(재발 막기): 다른 웹페이지 안(iframe)에 넣었을 때 견딤 — 넣는 쪽(남의 사이트)은 iframe에 sandbox="allow-scripts"(출처 없음: 저장소·IndexedDB가 던지고,
 * Chrome은 navigator.serviceWorker를 읽기만 해도·new Worker·경로를 바꾸는 history.replaceState가 SecurityError), allow 속성 없음(clipboard-write 막힘)을 두고,
 * 부모 페이지가 공용 도구(opencad-site-kit/embed/app) 약속으로 파일·글을 넘긴다. 리드가 적어 둔 기준:
 * (가) 막힌 기능이 많은 틀에서 잡히지 않은 오류 없이 열리고(시작 함수가 중간에 던져 부모 파일 받기가 빠지지 않음) 막힌 기능은 알아듣는 글로(영어 원문·사실과 다른 알림 0),
 * (나) 부모가 넘긴 파일이 0바이트·아주 큼·여럿·같은 파일 거듭이면 독립 앱의 파일 열기와 같은 글·같은 차례(크기로 거절하지 않음 — 2026-11-02). STEP이 아닌 파일(확장자)은
 *   넣는 쪽 페이지와의 약속(공용 도구 accept — 준비 글 accept·부모에게 unsupported, NC·SKP·DWG와 같음)대로 부모에게만 오류이고 틀 화면은 조용하다(리드 결정 — 바꿀지는 사용자 결정 거리),
 * (다) 이상한 글은 무시하거나 알아듣는 글(잡히지 않은 오류 0 — 거르기는 site-kit 몫), (라) 크기 0 틀에서 열고 나중에 커져도 NaN 카메라·오류 0,
 * (마) 부모 페이지에 초점이 있는 동안 부모가 넘긴 파일을 열어도 틀이 초점을 가져가지 않음(틀에 초점이 있으면 그대로 — 53차).
 * - 실제 앱(StepApp — jsdom, main.ts 차례: 앱 → 번역층 → start, 실제 코어·가짜 WebGL2 — storagefail289·swupdate301 꼴). 틀 흉내: window.top을 다른 값으로,
 *   window.parent를 가짜 부모(받은 글을 모음)로. 막힌 기능 전역 가짜: localStorage·sessionStorage 읽기·indexedDB.open이 SecurityError, Worker는 처음에 SecurityError
 *   (그 뒤 같은 해석 함수로 푸는 가짜), 클립보드 writeText 거절, window.open 셈, 창 크기 0 → 200×150(가짜 ResizeObserver가 부른다).
 *   부모 글은 MessageEvent(source = 가짜 부모 — 바른 꼴·이상한 꼴)를 창에 보낸다. 서비스 워커 읽기 막힘(배포 빌드 길 — vi.stubEnv DEV false)은 끝에 따로 세운 앱 하나로.
 * - 화면 글(알림)·부모가 받은 글·초점(focusin)·카메라 값 유한·unhandledrejection·error 0을 단언 — 시험은 어긴 것 목록 전체를 메시지로 낸다.
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 마감 안 DOM 조용함·vi.waitFor뿐. 18·19번: 파일 끝에 가짜·환경 값을 모두 되돌린다.
 * src를 소스 글로 읽지 않는다(동작으로만). 사전(site/locales)만 글로 읽어 새 원문 둘의 값을 본다.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { DEFAULT_DISPLAY } from '../../src/app/display';
import { EMBED_ACCEPT } from '../../src/app/files';
import { isolateText } from '../../src/app/ftext';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { errorText, type ParseOptions } from '../../src/app/protocol';
import { sampleStepText } from '../../src/app/sample';
import { fake2d, fakeGL } from './fakeview';

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** 잡히지 않은 약속 거부·예외(process·창 — 파일 전체) */
const uncaught: string[] = [];
const onRejection = (r: unknown): void => void uncaught.push(`unhandledRejection: ${errorText(r)}`);
const onException = (e: unknown): void => void uncaught.push(`uncaughtException: ${errorText(e)}`);
const onWindowError = (ev: ErrorEvent): void => void uncaught.push(`window error: ${ev.message}`);
beforeAll(() => {
  process.on('unhandledRejection', onRejection);
  process.on('uncaughtException', onException);
  window.addEventListener('error', onWindowError);
});
afterAll(() => {
  process.off('unhandledRejection', onRejection);
  process.off('uncaughtException', onException);
  window.removeEventListener('error', onWindowError);
});

const SAMPLE = new TextEncoder().encode(sampleStepText());
/** 끝나야 하는 상한(ms) */
const LIMIT_MS = 5_000;
const WORKER_BLOCKED = '이 페이지에서는 파일 해석 기능을 시작하지 못했습니다(넣은 페이지가 막았을 수 있습니다).';
const LINK_BLOCKED = '클립보드를 쓸 수 없어 보기 링크를 복사하지 못했습니다.';
const LINK_BAR = '클립보드를 쓸 수 없어 주소 막대에 보기 링크를 넣었습니다.';
const oneOnly = (name: string): string => `한 번에 파일 하나만 엽니다 — ${isolateText(name)}을(를) 엽니다.`;
/** 출처 없는 틀(sandbox — allow-same-origin 없음)에서 브라우저가 던지는 꼴 */
const sandboxed = (what: string): DOMException => new DOMException(`${what}: The document is sandboxed and lacks the 'allow-same-origin' flag.`, 'SecurityError');

/** 해석 워커 대신: blocked인 동안은 만들기가 SecurityError(출처 null — Chrome 글), 그 뒤는 같은 해석 함수로(swupdate301 꼴) */
let blocked = true;
class FakeWorker {
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  constructor(_url: unknown, _opts?: unknown) {
    if (blocked) throw new DOMException("Failed to construct 'Worker': Script at 'https://gyutae-kim.github.io/opencad-step/assets/parse.worker-x.js' cannot be accessed from origin 'null'.", 'SecurityError');
  }
  postMessage(m: { id: number; type: string; name?: string; bytes?: ArrayBuffer; options?: ParseOptions }): void {
    setTimeout(() => {
      if (m.type === 'parse')
        void parseStepFile(m.name!, m.bytes!, () => {}, m.options).then(
          (result) => {
            packSceneNormals(result.scene);
            this.onmessage?.({ data: { id: m.id, type: 'done', result } });
          },
          (e: unknown) => this.onmessage?.({ data: { id: m.id, type: 'error', message: errorText(e) } }),
        );
      else if (m.type === 'surfaces') this.onmessage?.({ data: { id: m.id, type: 'surfaces', data: null } });
      // 555차: 여럿이면 조립과 부품 파일인지 먼저 묻는다 — 여기 파일들은 조립이 아니다
      else if (m.type === 'bundle') this.onmessage?.({ data: { id: m.id, type: 'bundle', result: null } });
    }, 0);
  }
  terminate(): void {}
}

/** 크기를 부르는 가짜 ResizeObserver(grow가 지켜보는 칸마다 새 크기를 넘긴다) */
const observers: FakeRO[] = [];
class FakeRO {
  readonly targets: Element[] = [];
  constructor(readonly cb: (entries: unknown[], o: unknown) => void) {
    observers.push(this);
  }
  observe(t: Element): void {
    this.targets.push(t);
  }
  unobserve(): void {}
  disconnect(): void {
    this.targets.length = 0;
  }
}
/** 지금 칸 크기(숨긴 틀 0×0 → 200×150) */
const size = { w: 0, h: 0 };

/** 가짜 부모(window.parent): 앱이 보낸 글을 모은다 */
const posted: { message: Record<string, unknown>; origin: string }[] = [];
const parent = { postMessage: (message: unknown, origin: string): void => void posted.push({ message: message as Record<string, unknown>, origin }) };
const HOST = 'https://host.example';
/** 부모(또는 다른 창)가 보낸 글 */
function send(data: unknown, source: unknown = parent): void {
  const ev = new MessageEvent('message', { data, origin: HOST });
  Object.defineProperty(ev, 'source', { value: source });
  window.dispatchEvent(ev);
}
let seq = 0;
type Incoming = { name: string; data: unknown };
const openMsg = (files: Incoming[]): { type: string; protocol: number; id: string; files: Incoming[] } => ({ type: 'opencad:open', protocol: 1, id: `m${++seq}`, files });
const readies = (): number => posted.filter((p) => p.message.type === 'opencad:ready').length;
/** 부모가 받은 그 id의 답(done·error) */
const answerOf = (id: string): Record<string, unknown> | undefined => posted.find((p) => p.message.id === id && (p.message.type === 'opencad:done' || p.message.type === 'opencad:error'))?.message;
const bytes = (s: string): ArrayBuffer => new TextEncoder().encode(s).buffer as ArrayBuffer;
const step = (): ArrayBuffer => SAMPLE.slice().buffer as ArrayBuffer;

/** 앱 안쪽(시험에서만 읽는다) */
interface Inner {
  doc: { name: string } | null;
  startOpen: HTMLElement | null;
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;
const own = (o: object, k: string): PropertyDescriptor | undefined => Object.getOwnPropertyDescriptor(o, k);
/** 숫자 값이 모두 유한한지(카메라·앱 상태) */
const finite = (v: unknown): boolean => (typeof v === 'number' ? Number.isFinite(v) : v && typeof v === 'object' ? Object.values(v).every(finite) : true);

describe('303차 실제 앱: 다른 웹페이지 안(iframe — 막힌 기능이 많은 틀)', () => {
  let root: HTMLElement;
  let app: StepApp;
  let inner: Inner;
  let unlocalize: (() => void) | null = null;
  const opens = vi.fn((): null => null);
  const saved = {
    worker: g.Worker,
    getContext: HTMLCanvasElement.prototype.getContext,
    rect: Element.prototype.getBoundingClientRect,
    ro: g.ResizeObserver,
    mm: g.matchMedia,
    open: g.open,
    top: g.top,
    parent: g.parent,
    innerWidth: g.innerWidth,
    innerHeight: g.innerHeight,
    arrayBuffer: own(Blob.prototype, 'arrayBuffer'),
    local: own(globalThis, 'localStorage'),
    session: own(globalThis, 'sessionStorage'),
    idb: own(globalThis, 'indexedDB'),
    sw: own(navigator, 'serviceWorker'),
    clip: own(navigator, 'clipboard'),
  };

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(storagefail289·swupdate301과 같은 목록)
    await import('opencad-viewer3d/mergegl');
    await import('opencad-viewer3d/pickpreview');
    await import('../../src/app/viewerkit');
    await import('../../src/app/tangent');
    await import('../../src/app/export');
    await import('../../src/app/selink');
    await import('../../src/app/explodebar');
    await import('../../src/app/sample');
    await import('../../src/facesurf');
    g.ResizeObserver = FakeRO;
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
    // 숨긴 틀(0×0) — (라)에서 200×150으로 키운다
    Element.prototype.getBoundingClientRect = function (): DOMRect {
      return { left: 0, top: 0, right: size.w, bottom: size.h, width: size.w, height: size.h, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
    };
    g.innerWidth = 0;
    g.innerHeight = 0;
    if (!saved.arrayBuffer)
      Object.defineProperty(Blob.prototype, 'arrayBuffer', {
        configurable: true,
        writable: true,
        value(this: Blob): Promise<ArrayBuffer> {
          return new Promise((resolve, reject) => {
            const fr = new FileReader();
            fr.onload = () => resolve(fr.result as ArrayBuffer);
            fr.onerror = () => reject(fr.error);
            fr.readAsArrayBuffer(this);
          });
        },
      });
    // 출처 없는 틀: 저장소는 읽기만 해도, IndexedDB는 열 때 SecurityError
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, get: () => { throw sandboxed("Failed to read the 'localStorage' property from 'Window'"); } });
    Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, get: () => { throw sandboxed("Failed to read the 'sessionStorage' property from 'Window'"); } });
    Object.defineProperty(globalThis, 'indexedDB', { configurable: true, writable: true, value: { open: () => { throw sandboxed("Failed to execute 'open' on 'IDBFactory'"); } } });
    // allow 속성 없음: 클립보드 쓰기 거절. allow-popups 없음: 새 창 null(앱이 부르는지 센다)
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new DOMException('Write permission denied.', 'NotAllowedError')) } });
    g.open = opens;
    // 틀 안: 맨 위 창이 이 창이 아니고, 바로 위 부모는 가짜
    g.top = {};
    g.parent = parent;
    // main.ts와 같은 차례: 앱 → 번역층 → start
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    inner = app as unknown as Inner;
    unlocalize = await installLocalization(root);
    await app.start();
    await settle();
  });

  afterAll(() => {
    closeMenu();
    closeDialog();
    unlocalize?.();
    root?.remove();
    // 18·19번: 바꾼 가짜·환경 값을 모두 되돌린다(같은 조각의 다른 파일에 새지 않게)
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    g.top = saved.top;
    g.parent = saved.parent;
    g.open = saved.open;
    g.innerWidth = saved.innerWidth;
    g.innerHeight = saved.innerHeight;
    document.documentElement.removeAttribute('data-embedded');
    for (const [o, k, d] of [
      [globalThis, 'localStorage', saved.local],
      [globalThis, 'sessionStorage', saved.session],
      [globalThis, 'indexedDB', saved.idb],
      [navigator, 'serviceWorker', saved.sw],
      [navigator, 'clipboard', saved.clip],
    ] as [object, string, PropertyDescriptor | undefined][])
      if (d) Object.defineProperty(o, k, d);
      else Reflect.deleteProperty(o, k);
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
    if (!saved.arrayBuffer) Reflect.deleteProperty(Blob.prototype, 'arrayBuffer');
    observers.length = 0;
  });

  const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  /** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, storagefail289와 같음) */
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
  /** 다 끝날 때까지(열기 덮개 닫힘) */
  const idle = async (): Promise<void> => {
    await vi.waitFor(() => expect(app.loading).toBe(null), { timeout: LIMIT_MS, interval: 10 });
    await settle();
  };
  const toastEls = (): Element[] => [...root.querySelectorAll('.toasts > .toast')];
  const textOf = (t: Element): string => t.querySelector(':scope > span')?.textContent ?? '';
  /** 떠 있는 알림을 모두 ✕로 닫는다(다음 셈이 알림 칸 한도 셋에 밀리지 않게) */
  const clearToasts = (): void => {
    for (const b of root.querySelectorAll<HTMLButtonElement>('.toasts > .toast > button.icon-btn')) b.click();
  };
  /** run이 새로 띄운 알림 글(떠 있는 것) */
  async function shown(run: () => Promise<unknown>): Promise<string[]> {
    clearToasts();
    const before = new Set(toastEls());
    await run();
    return toastEls()
      .filter((t) => !before.has(t))
      .map(textOf);
  }
  /** 부모가 files를 넘기고 앱의 답(done·error)을 기다린다 — 받기가 없으면(ready 없음) 곧 null */
  async function pass(files: Incoming[]): Promise<Record<string, unknown> | null> {
    if (!readies()) return null;
    const m = openMsg(files);
    send(m);
    try {
      await vi.waitFor(() => expect(answerOf(m.id)).toBeTruthy(), { timeout: LIMIT_MS, interval: 10 });
    } catch {
      return null;
    }
    await idle();
    return answerOf(m.id) ?? null;
  }
  /** 독립 앱의 파일 열기(고르기 — 같은 파일)로 띄운 알림과 연 문서 이름 */
  async function alone(file: File): Promise<[string[], string | null]> {
    const t = await shown(async () => {
      await app.openFile(file);
      await idle();
    });
    return [t, inner.doc?.name ?? null];
  }
  /** 부모가 넘긴 파일로 띄운 알림·연 문서 이름·답 */
  async function embedded(files: Incoming[]): Promise<[string[], string | null, Record<string, unknown> | null]> {
    let a: Record<string, unknown> | null = null;
    const t = await shown(async () => void (a = await pass(files)));
    return [t, inner.doc?.name ?? null, a];
  }

  it('(가) 저장소·IndexedDB·클립보드·새 창이 막힌 틀에서 시작을 마치고 부모에게 준비 글 하나, 넣은 화면 표시 — 최근 문서 카드 숨김·기본 표시 설정·알림 0', () => {
    const bad: string[] = [];
    if (readies() !== 1) bad.push(`준비 글(opencad:ready) ${readies()}개 — 부모 파일 받기가 서지 않음`);
    const ready = posted.find((p) => p.message.type === 'opencad:ready');
    if (ready && (ready.origin !== '*' || ready.message.protocol !== 1)) bad.push(`준비 글 꼴: ${JSON.stringify(ready)}`);
    // 넣는 쪽과의 약속: 준비 글에 받는 확장자(<opencad-viewer>가 opencad-ready { accept }로 페이지에 내준다)
    if (ready && !same(ready.message.accept, EMBED_ACCEPT)) bad.push(`준비 글 accept: ${JSON.stringify(ready.message.accept)} — 바람 ${JSON.stringify(EMBED_ACCEPT)}`);
    if (!document.documentElement.hasAttribute('data-embedded')) bad.push('넣은 화면 표시(data-embedded) 없음');
    if (!root.querySelector<HTMLElement>('section.recent')?.hidden) bad.push('막힌 IndexedDB에서 최근 문서 카드가 보임');
    if (!same(app.displaySettings, DEFAULT_DISPLAY)) bad.push(`막힌 저장소에서 표시 설정이 기본값이 아님: ${JSON.stringify(app.displaySettings)}`);
    if (toastEls().length) bad.push(`시작 알림: ${toastEls().map(textOf).join(' / ')}`);
    expect([bad, uncaught], bad.join('\n')).toEqual([[], []]);
  });

  it('(가) 해석 워커를 만들 수 없는 틀(출처 없음 — new Worker SecurityError): 열기 오류 알림이 알아듣는 글(브라우저 영어 원문 없이) — 고르기·부모가 넘긴 파일 모두, 부모에게 done·덮개 거둠', async () => {
    const bad: string[] = [];
    const [own1] = await alone(new File([SAMPLE], 'part.stp'));
    const [emb, , a] = await embedded([{ name: 'part.stp', data: step() }]);
    for (const [where, t] of [['고르기', own1], ['부모가 넘김', emb]] as [string, string[]][]) {
      if (!t.some((s) => s.includes(WORKER_BLOCKED))) bad.push(`${where}: 알아듣는 글이 없음 — ${t.join(' / ') || '(알림 없음)'}`);
      if (t.some((s) => /Failed to construct|origin 'null'|Worker/.test(s))) bad.push(`${where}: 브라우저 영어 원문 — ${t.join(' / ')}`);
    }
    if (a?.type !== 'opencad:done') bad.push(`부모가 받은 답: ${JSON.stringify(a)}`);
    if (app.loading !== null || inner.doc) bad.push(`덮개·문서: ${JSON.stringify([app.loading, inner.doc?.name])}`);
    blocked = false;
    expect([bad, uncaught], bad.join('\n')).toEqual([[], []]);
  });

  it('(마) 부모 페이지에 초점이 있는 동안(이 틀 hasFocus false) 부모가 넘긴 파일을 열면 틀 안 지난 초점(시작 화면 「파일 열기」·나무 거르기 칸)으로 초점을 가져가지 않는다 — 틀에 초점이 있으면 그대로(53차)', async () => {
    const bad: string[] = [];
    const moved: string[] = [];
    const onIn = (e: FocusEvent): void => {
      const t = e.target as Element | null;
      if (t && t !== document.body && t instanceof Element) moved.push(`${t.tagName.toLowerCase()}.${[...t.classList].join('.')}`);
    };
    const hasFocus = vi.spyOn(document, 'hasFocus');
    try {
      // 시작 화면 「파일 열기」에 초점을 둔 채 부모 페이지로 나감 → 부모가 파일을 넘김(53차: 시작 화면에서 연 문서는 3D 보기로 초점)
      inner.startOpen?.focus();
      if (document.activeElement !== inner.startOpen) bad.push('(시험 차림) 시작 화면 「파일 열기」에 초점을 두지 못함');
      hasFocus.mockReturnValue(false);
      document.addEventListener('focusin', onIn, true);
      const a1 = await pass([{ name: 'a.stp', data: step() }]);
      document.removeEventListener('focusin', onIn, true);
      if (a1?.type !== 'opencad:done' || inner.doc?.name !== 'a.stp') bad.push(`시작 화면에서 넘긴 파일을 열지 못함: ${JSON.stringify([a1, inner.doc?.name])}`);
      if (moved.length) bad.push(`부모에 초점이 있는데 시작 화면에서 연 문서가 초점을 가져감: ${moved.join(', ')}`);
      // 문서를 연 채 나무 거르기 칸에 초점 → 부모로 나감 → 새 파일(패널이 다시 그리며 같은 칸으로 초점을 돌려줌)
      moved.length = 0;
      hasFocus.mockReturnValue(true);
      const filter = root.querySelector<HTMLInputElement>('.tree-filter');
      filter?.focus();
      if (!filter || document.activeElement !== filter) bad.push('(시험 차림) 나무 거르기 칸에 초점을 두지 못함');
      hasFocus.mockReturnValue(false);
      document.addEventListener('focusin', onIn, true);
      const a2 = await pass([{ name: 'b.stp', data: step() }]);
      document.removeEventListener('focusin', onIn, true);
      if (a2?.type !== 'opencad:done' || inner.doc?.name !== 'b.stp') bad.push(`문서를 연 채 넘긴 파일을 열지 못함: ${JSON.stringify([a2, inner.doc?.name])}`);
      if (moved.length) bad.push(`부모에 초점이 있는데 다시 그린 패널이 초점을 가져감: ${moved.join(', ')}`);
      // 대조: 틀에 초점이 있으면(사용자가 틀 안에서 작업 중) 다시 그린 뒤에도 거르기 칸 그대로
      hasFocus.mockReturnValue(true);
      root.querySelector<HTMLInputElement>('.tree-filter')?.focus();
      const a3 = await pass([{ name: 'c.stp', data: step() }]);
      if (a3?.type !== 'opencad:done' || !(document.activeElement as Element | null)?.classList.contains('tree-filter')) bad.push(`틀에 초점이 있을 때 거르기 칸 초점이 남지 않음: ${(document.activeElement as Element | null)?.className}`);
    } finally {
      document.removeEventListener('focusin', onIn, true);
      hasFocus.mockRestore();
    }
    expect([bad, uncaught], bad.join('\n')).toEqual([[], []]);
  });

  it('(나) 부모가 넘긴 0바이트·아주 큰 파일(크기 2 GiB라 적힌 Blob 꼴)이 독립 앱의 파일 열기와 같은 알림·같은 문서, 여럿이면 이름으로 열 만한 첫 파일과 「한 번에 파일 하나만」, 같은 파일 거듭은 둘 다 done — STEP이 아닌 확장자(STEP 아님·STEP-XML·확장자 다른 STEP 글)는 약속 유지: 부모에 unsupported, 틀 화면 글 없음', async () => {
    const bad: string[] = [];
    // 약속 유지(공용 도구 accept — NC·SKP·DWG와 같음): 확장자가 받는 목록 밖이면 앱에 오지 않고 부모에게 unsupported, 틀 화면·문서·덮개 그대로(리드 결정 — 바꿀지는 사용자 결정 거리)
    for (const [what, inc] of [
      ['STEP 아님', { name: 'notes.pdf', data: bytes('%PDF-1.4\n1 0 obj\n') }],
      ['STEP-XML', { name: 'part.stpx', data: bytes('<?xml version="1.0"?><iso_10303_28/>') }],
      ['확장자 다른 STEP 글', { name: 'model.txt', data: step() }],
    ] as [string, Incoming][]) {
      const doc = inner.doc?.name ?? null;
      const [t, d, a] = await embedded([inc]);
      if (a?.type !== 'opencad:error' || a.code !== 'unsupported') bad.push(`${what}: 부모가 받은 답 ${JSON.stringify(a)} — 바람 unsupported(약속 유지)`);
      if (t.length || d !== doc || app.loading !== null) bad.push(`${what}: 틀 화면이 바뀜(약속 유지면 조용) — 알림 ${JSON.stringify(t)}, 문서 ${d}`);
    }
    // 큰 파일: 바이트를 실제로 잡지 않고 크기만 2 GiB라 적힌 Blob 꼴(사이트 키트는 꼬리표·size로 본다 — 앱에 오면 File 바이트는 그 글)
    const big = { size: 2 ** 31, type: '', [Symbol.toStringTag]: 'Blob' };
    const cases: [string, Incoming, File][] = [
      ['0바이트', { name: 'empty.stp', data: new ArrayBuffer(0) }, new File([], 'empty.stp')],
      ['아주 큼', { name: 'big.stp', data: big }, new File([String(big)], 'big.stp')],
    ];
    for (const [what, inc, file] of cases) {
      const [ownT, ownDoc] = await alone(file);
      const [embT, embDoc, a] = await embedded([inc]);
      if (!same([embT, embDoc], [ownT, ownDoc])) bad.push(`${what}: 넘긴 파일 ${JSON.stringify([embT, embDoc])} — 독립 앱 ${JSON.stringify([ownT, ownDoc])}`);
      if (a?.type !== 'opencad:done') bad.push(`${what}: 부모가 받은 답 ${JSON.stringify(a)}`);
    }
    // 여럿: STEP 아닌 것이 앞에 있어도(공용 도구가 빼고 넘김) 이름으로 열 만한 첫 파일(끌어 놓기 268차와 같은 길·같은 글)
    const [multiT, multiDoc, ma] = await embedded([
      { name: 'notes.pdf', data: bytes('%PDF-1.4') },
      { name: 'first.stp', data: step() },
      { name: 'second.stp', data: step() },
    ]);
    if (multiDoc !== 'first.stp' || !multiT.includes(oneOnly('first.stp')) || ma?.type !== 'opencad:done') bad.push(`여럿: ${JSON.stringify([multiT, multiDoc, ma])}`);
    // 같은 파일 거듭(기다리지 않고 둘): 앞 열기를 끊고 새로 — 둘 다 done, 오류 알림 0
    clearToasts();
    const before = new Set(toastEls());
    const m1 = openMsg([{ name: 'twice.stp', data: step() }]);
    const m2 = openMsg([{ name: 'twice.stp', data: step() }]);
    if (readies()) {
      send(m1);
      send(m2);
      try {
        await vi.waitFor(() => expect([answerOf(m1.id)?.type, answerOf(m2.id)?.type]).toEqual(['opencad:done', 'opencad:done']), { timeout: LIMIT_MS, interval: 10 });
      } catch {
        bad.push(`같은 파일 거듭: 답 ${JSON.stringify([answerOf(m1.id), answerOf(m2.id)])}`);
      }
      await idle();
    }
    const errs = toastEls().filter((t) => !before.has(t) && t.classList.contains('error'));
    if (inner.doc?.name !== 'twice.stp' || errs.length) bad.push(`같은 파일 거듭: 문서 ${inner.doc?.name}, 오류 알림 ${errs.map(textOf).join(' / ')}`);
    const tooLarge = posted.filter((p) => p.message.code === 'too-large');
    if (tooLarge.length) bad.push(`크기로 부모에게만 돌려보낸 답(앱 화면은 아무 글 없음 — 크기로 거절하지 않음): ${JSON.stringify(tooLarge.map((p) => p.message))}`);
    expect([bad, uncaught], bad.join('\n')).toEqual([[], []]);
  });

  it('(다) 이상한 글(다른 창·모양 다른 값·약속 판 다름·id 없음·파일 아님·아주 많은 파일·나쁜 이름)은 앱이 무시하고(알림·문서·덮개 그대로) 부모에게는 bad-request(site-kit 몫), ping에는 준비 글을 다시', async () => {
    const bad: string[] = [];
    clearToasts();
    const doc = inner.doc?.name;
    const ab = (): ArrayBuffer => step();
    const from = posted.length;
    const r0 = readies();
    send(openMsg([{ name: 'other.stp', data: ab() }]), {});
    for (const v of [null, 'opencad:open', 42, {}, { type: 5 }, { type: 'other' }, { type: 'opencad:unknown', protocol: 1 }]) send(v);
    const bads = [
      { type: 'opencad:open', protocol: 2, id: 'p', files: [{ name: 'a.stp', data: ab() }] },
      { type: 'opencad:open', protocol: 1, files: [{ name: 'a.stp', data: ab() }] },
      { type: 'opencad:open', protocol: 1, id: 'f1', files: 'a.stp' },
      { type: 'opencad:open', protocol: 1, id: 'f2', files: [] },
      { type: 'opencad:open', protocol: 1, id: 'f3', files: Array.from({ length: 40 }, (_, i) => ({ name: `p${i}.stp`, data: new ArrayBuffer(1) })) },
      { type: 'opencad:open', protocol: 1, id: 'f4', files: [{ name: 'a.stp', data: 'not bytes' }] },
      { type: 'opencad:open', protocol: 1, id: 'f5', files: [{ name: 'dir/a.stp', data: ab() }] },
      { type: 'opencad:open', protocol: 1, id: 'f6', files: [{ name: '  ', data: ab() }] },
      { type: 'opencad:open', protocol: 1, id: 'f7', files: [{ name: `${'x'.repeat(256)}.stp`, data: ab() }] },
    ];
    for (const m of bads) send(m);
    send({ type: 'opencad:ping', protocol: 1 });
    await settle();
    const got = posted.slice(from).map((p) => [p.message.type, p.message.code ?? null]);
    const want = [...bads.map(() => ['opencad:error', 'bad-request']), ['opencad:ready', null]];
    if (readies() && !same(got, want)) bad.push(`부모가 받은 답: ${JSON.stringify(got)}`);
    if (readies() && readies() !== r0 + 1) bad.push(`ping 뒤 준비 글 ${readies() - r0}개`);
    if (toastEls().length) bad.push(`이상한 글에 앱 알림: ${toastEls().map(textOf).join(' / ')}`);
    if (inner.doc?.name !== doc || app.loading !== null) bad.push(`이상한 글에 문서·덮개가 바뀜: ${JSON.stringify([inner.doc?.name, app.loading])}`);
    expect([bad, uncaught], bad.join('\n')).toEqual([[], []]);
  });

  it('(라) 크기 0 틀(숨긴 틀)에서 연 문서의 카메라·앱 상태 값이 유한하고, 틀이 200×150으로 커지면 그 크기로 다시 그리며 카메라 값도 유한', async () => {
    const bad: string[] = [];
    const v = app.viewerRef;
    if (!v || !inner.doc) bad.push('(시험 차림) 연 문서·뷰어 없음');
    if (v && !finite(v.getCamera())) bad.push(`크기 0에서 카메라: ${JSON.stringify(v.getCamera())}`);
    if (!finite(app.snapshot())) bad.push('크기 0에서 앱 상태에 유한하지 않은 값');
    size.w = 200;
    size.h = 150;
    g.innerWidth = 200;
    g.innerHeight = 150;
    for (const o of observers) if (o.targets.length) o.cb(o.targets.map((target) => ({ target, contentRect: { x: 0, y: 0, top: 0, left: 0, width: 200, height: 150, right: 200, bottom: 150 } })), o);
    if (v)
      try {
        await vi.waitFor(() => expect([v.canvas.width, v.canvas.height]).toEqual([200, 150]), { timeout: LIMIT_MS, interval: 10 });
      } catch {
        bad.push(`커진 뒤 다시 그리지 않음 — 캔버스 ${v.canvas.width}×${v.canvas.height}`);
      }
    await settle();
    if (v && !finite(v.getCamera())) bad.push(`커진 뒤 카메라: ${JSON.stringify(v.getCamera())}`);
    if (!finite(app.snapshot())) bad.push('커진 뒤 앱 상태에 유한하지 않은 값');
    expect([bad, uncaught], bad.join('\n')).toEqual([[], []]);
  });

  it('(가) 클립보드가 막힌 틀에서 보기 링크 복사 — 틀에는 주소 막대가 없으니 「주소 막대에 넣었습니다」 대신 복사하지 못했다고 알리고 틀 주소는 그대로, 새 창 열기 부름 0', async () => {
    const bad: string[] = [];
    const href = location.href;
    const t = await shown(async () => {
      await app.copyViewLink();
      await settle();
    });
    if (!same(t, [LINK_BLOCKED])) bad.push(`알림: ${JSON.stringify(t)}${t.includes(LINK_BAR) ? ' — 보이지 않는 주소 막대에 넣었다고 알림' : ''}`);
    if (location.href !== href) {
      bad.push(`틀 주소가 바뀜: ${location.href}`);
      history.replaceState(history.state, '', href);
    }
    if (opens.mock.calls.length) bad.push(`window.open ${opens.mock.calls.length}번`);
    expect([bad, uncaught], bad.join('\n')).toEqual([[], []]);
  });

  it('(가) 출처 없는 틀에서 언어 바꿈 — 경로를 바꾸는 replaceState가 SecurityError여도 화면은 고른 언어(주소는 그대로), 잡히지 않은 거부 0 — 한국어로 되돌림', async () => {
    const bad: string[] = [];
    const real = History.prototype.replaceState;
    const rs = vi.spyOn(history, 'replaceState').mockImplementation(function (this: History, state: unknown, unused: string, url?: string | URL | null): void {
      const to = new URL(String(url ?? location.href), location.href);
      // Chromium History::CanChangeToUrl — 출처 없는 문서는 쿼리·해시만 바꿀 수 있다
      if (to.pathname !== location.pathname) throw new DOMException(`Failed to execute 'replaceState' on 'History': A history state object with URL '${to.href}' cannot be created in a document with origin 'null'.`, 'SecurityError');
      real.call(history, state, unused, url);
    });
    const path = location.pathname;
    const switchTo = async (code: string): Promise<boolean> => {
      document.querySelector<HTMLButtonElement>(`.language-list [data-language="${code}"]`)?.click();
      try {
        await vi.waitFor(() => expect(document.documentElement.lang).toBe(code), { timeout: LIMIT_MS, interval: 10 });
        await settle();
        return true;
      } catch {
        return false;
      }
    };
    try {
      if (!(await switchTo('en'))) bad.push(`영어로 바꾸지 못함(화면 lang ${document.documentElement.lang})`);
      if (location.pathname !== path) bad.push(`주소 경로가 바뀜: ${location.pathname}`);
      if (!(await switchTo('ko'))) bad.push(`한국어로 되돌리지 못함(화면 lang ${document.documentElement.lang})`);
    } finally {
      rs.mockRestore();
    }
    expect([bad, uncaught], bad.join('\n')).toEqual([[], []]);
  });

  it('(가) 배포 빌드 길(DEV false)에서 서비스 워커를 읽기만 해도 SecurityError인 틀: start가 끝까지 돌아 부모 파일 받기(준비 글)가 선다(따로 세운 앱)', async () => {
    const bad: string[] = [];
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, get: () => { throw sandboxed("Failed to read the 'serviceWorker' property from 'Navigator': Service worker is disabled because the context is sandboxed and"); } });
    vi.stubEnv('DEV', false);
    const el = document.createElement('div');
    document.body.append(el);
    const r0 = readies();
    let failed: string | null = null;
    try {
      const other = new StepApp(el);
      failed = await other.start().then(
        () => null,
        (e: unknown) => errorText(e),
      );
    } finally {
      vi.unstubAllEnvs();
      if (saved.sw) Object.defineProperty(navigator, 'serviceWorker', saved.sw);
      else Reflect.deleteProperty(navigator, 'serviceWorker');
    }
    await settle();
    if (failed) bad.push(`start가 던짐(그 뒤 부모 파일 받기·주소 인자·보기 링크가 빠짐): ${failed}`);
    if (readies() !== r0 + 1) bad.push(`새 앱의 준비 글 ${readies() - r0}개`);
    el.remove();
    expect([bad, uncaught], bad.join('\n')).toEqual([[], []]);
  });

  it('새 원문 둘이 네 사전에 있다(한글 없는 값)', () => {
    const bad: string[] = [];
    for (const code of ['en', 'ja', 'zh-CN', 'de']) {
      const cat = JSON.parse(readFileSync(join(__dirname, `../../site/locales/${code}.json`), 'utf8')) as Record<string, string>;
      for (const k of [WORKER_BLOCKED, LINK_BLOCKED]) if (!cat[k] || /[가-힣]/.test(cat[k]!)) bad.push(`${code}: ${k} → ${cat[k]}`);
    }
    expect(bad, bad.join('\n')).toEqual([]);
  });
});
