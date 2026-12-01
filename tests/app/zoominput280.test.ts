// @vitest-environment jsdom
/**
 * 280차(재발 막기): 확대 입력 견딤 — 사용자는 글자·화면을 키우려고 브라우저 확대(Ctrl/⌘ + 휠, Ctrl/⌘ + `+`·`=`·`-`·`0`,
 * 트랙패드 두 손가락 벌리기 = ctrlKey가 붙은 wheel, 휴대폰 두 손가락 벌리기)를 쓴다. 앱이 막으면 WCAG 1.4.4(글자 200%)·1.4.10(리플로)을 어긴다.
 * 휠 사건은 브라우저·기기마다 다르다(Firefox 마우스 휠 deltaMode 1 줄 단위, 쪽 단위 deltaMode 2, Shift+휠 가로, 트랙패드 관성 작은 delta 수십 번,
 * 고해상도 휠 아주 큰 delta). 리드가 적어 둔 기준: (가) 앱이 브라우저 확대를 막으면 어김(3D 캔버스 위 Ctrl+휠 = 3D 확대만이면 둠),
 * (나) 줄·쪽 단위 휠에서 앱 동작이 거의 안 움직이거나 너무 많이 움직이면 어김(앱이 deltaY를 화소로 보는 자리), (다) Shift·가로·아주 큰 delta·관성 수십 번에서
 * 앱 상태가 깨지면 어김(NaN·무한대), (라) 휴대폰 두 손가락 벌리기로 패널·시트·처음 화면이 확대되지 않으면 어김(touch-action: none이 넓게).
 * 280차 감사에서 어긴 자리는 없었다 — 이 파일은 지금 꼴을 고정한다(휠·3D 확대·캔버스 touch-action은 코어 몫이라 앱 쪽만).
 * - 1부 정적 글: 앱의 wheel 듣개는 tangent.ts 하나(passive — 막을 수 없음), delta를 읽는 자리·터치·제스처 듣개·touchAction 0, viewport는 확대를 막지 않고,
 *   CSS touch-action: none은 패널 크기 손잡이·단면 손잡이 둘뿐(패널·시트·처음 화면은 auto).
 * - 2부 실제 앱(StepApp — jsdom, main.ts 차례, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker — 278차 꼴): 처음 화면·문서 화면의 칸마다 확대 키·Ctrl+휠을
 *   보내 막히지 않는지(캔버스의 Ctrl+휠만 코어가 3D 확대로 막음), 3D 보기에 휠을 몰아친 뒤 카메라·단면 손잡이·화면 글에 NaN·무한대가 없는지.
 *   시험은 어긴 것 목록 전체를 메시지로 낸다.
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저(278차와 같은 목록). 13번: 기다림은 마감 안 DOM 조용함뿐.
 *   18번: 이 파일이 건 시계(앱·코어의 setTimeout·setInterval·requestAnimationFrame)는 파일 끝에 모두 비운다.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu, menuOpen } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { errorText, type ParseOptions } from '../../src/app/protocol';
import { fake2d, fakeGL } from './fakeview';

const ROOT = join(__dirname, '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
/** dir 아래 .ts 전부(저장소 기준 경로, 이름 차례) */
function tsFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir))
    .sort()
    .flatMap((f) => (statSync(join(ROOT, dir, f)).isDirectory() ? tsFiles(`${dir}/${f}`) : f.endsWith('.ts') ? [`${dir}/${f}`] : []));
}

// ───────────────────────── 18번: 이 파일이 건 시계 ─────────────────────────

type Timer = ReturnType<typeof setTimeout>;
const real = {
  setTimeout: globalThis.setTimeout,
  clearTimeout: globalThis.clearTimeout,
  setInterval: globalThis.setInterval,
  clearInterval: globalThis.clearInterval,
  raf: globalThis.requestAnimationFrame,
  caf: globalThis.cancelAnimationFrame,
};
const clocks = { timeouts: new Set<Timer>(), intervals: new Set<Timer>(), frames: new Set<number>() };
type G = Record<string, unknown>;
const g = globalThis as unknown as G;

beforeAll(() => {
  g.setTimeout = (fn: unknown, ms?: number, ...args: unknown[]): Timer => {
    const id: Timer = real.setTimeout(() => {
      clocks.timeouts.delete(id);
      if (typeof fn === 'function') (fn as (...a: unknown[]) => void)(...args);
    }, ms);
    clocks.timeouts.add(id);
    return id;
  };
  g.clearTimeout = (id: Timer | undefined): void => {
    if (id !== undefined) clocks.timeouts.delete(id);
    real.clearTimeout(id);
  };
  g.setInterval = (fn: unknown, ms?: number, ...args: unknown[]): Timer => {
    const id: Timer = real.setInterval(() => {
      if (typeof fn === 'function') (fn as (...a: unknown[]) => void)(...args);
    }, ms);
    clocks.intervals.add(id);
    return id;
  };
  g.clearInterval = (id: Timer | undefined): void => {
    if (id !== undefined) clocks.intervals.delete(id);
    real.clearInterval(id);
  };
  if (typeof real.raf === 'function') {
    g.requestAnimationFrame = (fn: FrameRequestCallback): number => {
      const id = real.raf.call(globalThis, (t: number) => {
        clocks.frames.delete(id);
        fn(t);
      });
      clocks.frames.add(id);
      return id;
    };
    g.cancelAnimationFrame = (id: number): void => {
      clocks.frames.delete(id);
      real.caf.call(globalThis, id);
    };
  }
});

afterAll(() => {
  for (const id of clocks.timeouts) real.clearTimeout(id);
  for (const id of clocks.intervals) real.clearInterval(id);
  if (typeof real.caf === 'function') for (const id of clocks.frames) real.caf.call(globalThis, id);
  clocks.timeouts.clear();
  clocks.intervals.clear();
  clocks.frames.clear();
  Object.assign(g, { setTimeout: real.setTimeout, clearTimeout: real.clearTimeout, setInterval: real.setInterval, clearInterval: real.clearInterval });
  if (typeof real.raf === 'function') Object.assign(g, { requestAnimationFrame: real.raf, cancelAnimationFrame: real.caf });
});

// ───────────────────────── 1부: 정적 글 ─────────────────────────

describe('280차 확대 입력(정적 글)', () => {
  it('(가)~(라) wheel 듣개는 tangent.ts 하나(passive)·delta 읽기·터치 듣개·touchAction 0, viewport는 확대를 막지 않고, touch-action: none은 손잡이 둘뿐 — 어긴 것 0', () => {
    const bad: string[] = [];
    const wheel: string[] = [];
    for (const f of tsFiles('src')) {
      read(f)
        .split('\n')
        .forEach((l, i) => {
          const at = `${f}:${i + 1}`;
          if (/addEventListener\(\s*'(wheel|mousewheel|DOMMouseScroll)'|onwheel/.test(l)) wheel.push(/passive: true/.test(l) ? `${f} passive` : `${at} 막을 수 있는 wheel 듣개`);
          // (나): 앱이 휠 양을 읽어 스스로 굴리거나 옮기면 deltaMode(줄·쪽 단위)를 화소로 볼 수 있다 — 지금은 브라우저·코어 몫
          if (/\.(deltaX|deltaY|deltaZ|deltaMode|wheelDelta)/.test(l)) bad.push(`${at}: 휠 양을 읽음 — deltaMode 1·2를 화소로 보지 않는지 280차 표를 다시`);
          // (가)(라): 두 손가락 벌리기를 막을 수 있는 듣개·꼴
          if (/addEventListener\(\s*'(touchstart|touchmove|touchend|touchcancel|gesturestart|gesturechange|gestureend)'/.test(l)) bad.push(`${at}: 터치·제스처 듣개`);
          if (/touchAction|touch-action/.test(l)) bad.push(`${at}: 스크립트가 touch-action을 씀`);
          if (/user-scalable|maximum-scale|minimum-scale|name=["']viewport|['"]viewport['"]/.test(l)) bad.push(`${at}: viewport를 만지는 자리`);
        });
    }
    // viewport: 처음 크기만, 확대 한도·막기 없음
    const metas = [...read('index.html').matchAll(/<meta\s+name="viewport"\s+content="([^"]*)"/g)].map((m) => m[1]!);
    if (metas.length !== 1 || !/width=device-width/.test(metas[0]!) || /user-scalable|maximum-scale|minimum-scale/.test(metas[0]!)) bad.push(`index.html viewport ${JSON.stringify(metas)}`);
    // CSS: touch-action이 걸린 규칙(주석을 뺀 글 — 덩이 안 규칙도 중괄호 없는 몸으로 잡힌다)
    const css = read('src/app/styles.css').replace(/\/\*[\s\S]*?\*\//g, '');
    const touch: string[] = [];
    const adjust = new Set<string>();
    for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const t = /touch-action:\s*([^;]+);/.exec(m[2]!);
      if (t) touch.push(`${m[1]!.trim()} ${t[1]!.trim()}`);
      for (const a of m[2]!.matchAll(/-webkit-text-size-adjust:\s*([^;]+);/g)) adjust.add(a[1]!.trim());
      if (/(^|[;\s])zoom:/.test(m[2]!)) bad.push(`styles.css ${m[1]!.trim()}: zoom 속성`);
    }
    expect([wheel, touch, [...adjust], bad]).toEqual([['src/app/tangent.ts passive'], ['.panel-resizer none', '.section-handle none'], ['100%'], []]);
  });
});

// ───────────────────────── 2부: 실제 앱 ─────────────────────────

/** 해석 워커 대신(화면 쪽 — 278차 꼴: 같은 해석 함수) */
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

/** matchMedia 흉내: 넓은 화면·마우스(모든 질의 아님 — 바뀌지 않음) */
function fakeMatchMedia(q: string): unknown {
  return { matches: false, media: q, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => true };
}

/** 브라우저 확대 키(Windows·Linux Ctrl, macOS ⌘ — 미국 자판 `+`는 Shift+Equal, 숫자판, 누르고 있기) */
const ZOOM_KEYS: [string, KeyboardEventInit][] = [
  ['Ctrl++', { key: '+', code: 'Equal', ctrlKey: true, shiftKey: true }],
  ['Ctrl+=', { key: '=', code: 'Equal', ctrlKey: true }],
  ['Ctrl+-', { key: '-', code: 'Minus', ctrlKey: true }],
  ['Ctrl+0', { key: '0', code: 'Digit0', ctrlKey: true }],
  ['Ctrl+숫자판+', { key: '+', code: 'NumpadAdd', ctrlKey: true }],
  ['Ctrl+숫자판-', { key: '-', code: 'NumpadSubtract', ctrlKey: true }],
  ['⌘+=', { key: '=', code: 'Equal', metaKey: true }],
  ['⌘+-', { key: '-', code: 'Minus', metaKey: true }],
  ['⌘+0', { key: '0', code: 'Digit0', metaKey: true }],
  ['Ctrl+= 되풀이', { key: '=', code: 'Equal', ctrlKey: true, repeat: true }],
];
/** 브라우저 확대 휠(Ctrl+마우스 휠 — 화소·줄 단위, 트랙패드 벌리기·오므리기는 ctrlKey가 붙은 작은 delta) */
const ZOOM_WHEELS: [string, WheelEventInit][] = [
  ['Ctrl+휠', { deltaY: -100, ctrlKey: true }],
  ['Ctrl+휠(줄 단위)', { deltaY: 3, deltaMode: 1, ctrlKey: true }],
  ['트랙패드 벌리기', { deltaY: -2.5, ctrlKey: true }],
];

/** 시험이 들여다보는 앱 안(비공개 칸) */
interface Inner {
  panel: { setTab(t: string): void };
}

describe('280차 실제 앱: 브라우저 확대·휠', () => {
  let root: HTMLElement;
  let app: StepApp;
  let inner: Inner;
  let unlocalize: (() => void) | null = null;
  const saved = {
    href: location.href,
    lang: document.documentElement.lang,
    worker: g.Worker,
    getContext: HTMLCanvasElement.prototype.getContext,
    rect: Element.prototype.getBoundingClientRect,
    ro: g.ResizeObserver,
    mm: g.matchMedia,
  };
  /** 잡히지 않은 약속 거부·예외(process·창) */
  const uncaught: string[] = [];
  const onRejection = (r: unknown): void => void uncaught.push(`unhandledRejection: ${errorText(r)}`);
  const onException = (e: unknown): void => void uncaught.push(`uncaughtException: ${errorText(e)}`);
  const onWindowError = (ev: ErrorEvent): void => void uncaught.push(`window error: ${ev.message}`);

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(278차와 같은 목록)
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
    g.matchMedia = fakeMatchMedia;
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
  });

  afterAll(() => {
    closeMenu();
    closeDialog();
    unlocalize?.();
    root?.remove();
    process.off('unhandledRejection', onRejection);
    process.off('uncaughtException', onException);
    window.removeEventListener('error', onWindowError);
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
    history.replaceState(null, '', saved.href);
    document.documentElement.lang = saved.lang;
  });

  const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  /** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, 277차 꼴) */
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
  /** 앱 → 번역층 → start(main.ts 차례), 처음 화면에서 probe를 부른 뒤 예제 */
  async function ready(onStart?: () => void): Promise<void> {
    if (app?.doc) return;
    history.replaceState(null, '', '/');
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    inner = app as unknown as Inner;
    unlocalize = await installLocalization(root);
    await app.start();
    await settle();
    onStart?.();
    expect(await app.openSample()).toBe(true);
    await settle();
  }
  const key = (t: EventTarget, init: KeyboardEventInit): boolean => {
    const down = !t.dispatchEvent(new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true }));
    t.dispatchEvent(new KeyboardEvent('keyup', { ...init, repeat: false, bubbles: true, cancelable: true }));
    return down;
  };
  const wheel = (t: EventTarget, init: WheelEventInit): boolean => !t.dispatchEvent(new WheelEvent('wheel', { clientX: 400, clientY: 300, ...init, bubbles: true, cancelable: true }));
  /** 칸 하나에 확대 키·Ctrl+휠을 보내 막힌 것(이름) — 없으면 '칸 없음' */
  function blocked(name: string, el: Element | null, wheels = true): string[] {
    if (!el) return [`${name}: 칸 없음`];
    const out: string[] = [];
    for (const [k, init] of ZOOM_KEYS) if (key(el, init)) out.push(`${name}: ${k} 막힘`);
    if (wheels) for (const [w, init] of ZOOM_WHEELS) if (wheel(el, init)) out.push(`${name}: ${w} 막힘`);
    return out;
  }

  it('(가) 처음 화면·도구 막대·패널 탭·나무 줄·패널 본문·상태 막대·열린 메뉴·대화 상자·3D 보기 초점에서 Ctrl/⌘ + + = - 0·Ctrl+휠·트랙패드 벌리기를 막지 않는다 — 3D 캔버스 위 Ctrl+휠(3D 확대)만 코어가 막는다', async () => {
    const bad: string[] = [];
    await ready(() => {
      bad.push(...blocked('처음 화면 body', document.body));
      bad.push(...blocked('처음 화면', root.querySelector('.start')));
      bad.push(...blocked('처음 화면 파일 열기 단추', root.querySelector('.start .btn.primary')));
    });
    const v = app.viewer!;
    bad.push(...blocked('문서 화면 body', document.body));
    bad.push(...blocked('도구 막대 단추', root.querySelector('.toolbar button')));
    bad.push(...blocked('패널 탭', root.querySelector('.panel [role=tab]')));
    bad.push(...blocked('상태 막대', root.querySelector('.statusbar')));
    inner.panel.setTab('tree');
    await settle();
    bad.push(...blocked('나무 줄', root.querySelector('.tree-row[data-key]')));
    bad.push(...blocked('패널 본문(나무 굴림 칸)', root.querySelector('.panel-body')));
    // 3D 보기에 키 초점: 확대 키는 막지 않는다(앱 routeKey·코어 키 모두 수식 글쇠는 넘김). Ctrl+휠은 3D 확대(코어 — 캔버스만이라 둠)
    bad.push(...blocked('3D 보기 초점', v.canvas, false));
    const canvasWheels = ZOOM_WHEELS.map(([w, init]) => [w, wheel(v.canvas, init)] as const);
    root.querySelector<HTMLElement>('.toolbar [data-tool=sliders]')?.click();
    await settle();
    const opened = menuOpen();
    bad.push(...blocked('열린 메뉴 항목', document.querySelector('.menu [role=menuitem], .menu button')));
    closeMenu();
    app.showDisplaySettings();
    await settle();
    bad.push(...blocked('대화 상자 칸', document.querySelector('dialog.dlg select')));
    closeDialog();
    await settle();
    expect([opened, canvasWheels, bad, uncaught]).toEqual([true, ZOOM_WHEELS.map(([w]) => [w, true]), [], []]);
  }, 30_000);

  it('(나)(다) 3D 보기 휠 몰아치기(관성 40·트랙패드 벌리기 20·줄·쪽 단위·Shift·가로·아주 큰 delta): 카메라·단면 손잡이·화면 글에 NaN·무한대 없음, 패널의 줄·쪽 단위·Shift 휠은 막지 않는다', async () => {
    await ready();
    const v = app.viewer!;
    app.setSectionAxis('z');
    await settle();
    Object.defineProperty(v.canvas, 'clientWidth', { value: 800, configurable: true });
    Object.defineProperty(v.canvas, 'clientHeight', { value: 600, configurable: true });
    const before = v.getCamera().distance;
    const storm: WheelEventInit[] = [
      ...Array.from({ length: 40 }, (_, i) => ({ deltaY: 40 - i })),
      ...Array.from({ length: 20 }, (_, i) => ({ deltaY: i % 2 ? 2.5 : -4, ctrlKey: true })),
      ...Array.from({ length: 6 }, (_, i) => ({ deltaY: i < 3 ? 3 : -3, deltaMode: 1 })),
      ...Array.from({ length: 4 }, (_, i) => ({ deltaY: i < 2 ? 1 : -1, deltaMode: 2 })),
      { deltaX: 120, shiftKey: true },
      { deltaY: 120, shiftKey: true },
      { deltaX: 1e9 },
      { deltaY: 1e9 },
      { deltaY: -1e9 },
      { deltaY: Number.MAX_VALUE },
      { deltaY: -Number.MAX_VALUE, deltaMode: 2 },
      { deltaY: 1e308, deltaMode: 1, ctrlKey: true },
    ];
    for (const init of storm) wheel(v.canvas, init);
    await settle();
    const bad: string[] = [];
    const cam = v.getCamera();
    const walk = (x: unknown, at: string): void => {
      if (typeof x === 'number' && !Number.isFinite(x)) bad.push(`카메라 ${at} = ${x}`);
      else if (x && typeof x === 'object') for (const [k, y] of Object.entries(x)) walk(y, `${at}.${k}`);
    };
    walk(cam, 'cam');
    if (cam.distance === before) bad.push('휠이 3D 보기에 닿지 않음(카메라 거리 그대로)');
    const handle = root.querySelector<HTMLElement>('.section-handle');
    if (!handle) bad.push('단면 손잡이 없음');
    else if (/NaN|Infinity/.test(handle.style.transform)) bad.push(`단면 손잡이 ${handle.style.transform}`);
    for (const m of (root.textContent ?? '').matchAll(/.{0,20}(NaN|Infinity).{0,20}/g)) bad.push(`화면 글 「${m[0]}」`);
    // 단면 숫자 칸·패널 본문·나무 줄: 확대 키·Ctrl+휠, 줄·쪽 단위·Shift 휠 모두 막지 않는다(앱 손 굴림 없음 — 브라우저가 굴린다)
    bad.push(...blocked('단면 숫자 칸', root.querySelector('.section-num')));
    inner.panel.setTab('tree');
    await settle();
    for (const [name, el] of [
      ['패널 본문', root.querySelector('.panel-body')],
      ['나무 줄', root.querySelector('.tree-row[data-key]')],
    ] as const)
      for (const init of [{ deltaY: 3, deltaMode: 1 }, { deltaY: 1, deltaMode: 2 }, { deltaY: 120, shiftKey: true }, { deltaX: 1e9 }] as WheelEventInit[])
        if (!el) bad.push(`${name}: 칸 없음`);
        else if (wheel(el, init)) bad.push(`${name}: 휠 ${JSON.stringify(init)} 막힘`);
    app.setSectionAxis(null);
    await settle();
    expect([bad, uncaught]).toEqual([[], []]);
  }, 30_000);
});
