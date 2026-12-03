// @vitest-environment jsdom
/**
 * 304차(재발 막기): 브라우저 기능이 없을 때 견딤 — 앱이 쓰는 웹 API가 사용자 대상 브라우저(iOS Safari 15.4~17·Safari 16·Firefox ESR 115·Android Chrome·
 * 삼성 인터넷 — 2026-10-20 휴대폰 보기·측정) 가운데 어디엔가 없을 때. 리드가 적어 둔 기준: (가) 없는 브라우저에서 잡히지 않은 오류·흰 화면·조용히 아무 일도 안 함
 * 없이 대체 길·알아듣는 한 줄 글로 넘어가고, (나) 첫 화면(시작 화면·파일 열기·예제 열기·측정·모델 트리)이 막히지 않으며, (다) 해석 워커 안에서 쓰는 API가 없으면
 * 알아듣는 글, (마) 있는 브라우저의 동작은 지금 꼴 그대로.
 * - 실제 앱(StepApp — jsdom, main.ts 차례: 앱 → 번역층 → start, 실제 코어·가짜 WebGL2 — embed303·export257 꼴). 지운 전역(파일 끝에 모두 되돌림 — ci-guard 18·19번):
 *   requestIdleCallback(Safari)·ResizeObserver(첫 화면을 세우는 동안만 — 코어 뷰어는 봄 없이 쓰고 목표 브라우저에 모두 있다)·CloseWatcher(Safari·Firefox)·
 *   launchQueue·navigator.serviceWorker(배포 빌드 길 — DEV false)·share·canShare·clipboard·vibrate·Element.checkVisibility(Safari 17.4 전·Firefox ESR 115)·
 *   HTMLDialogElement.showModal·Intl.Segmenter(Firefox ESR 115)·DecompressionStream·OffscreenCanvas(Safari 16.4 전 — 해석 워커).
 * - 대체 길이 돌았는지는 일의 수로: 해석 워커 미리 띄우기(setTimeout 길) 1번, open 속성 대화 상자 1개, 내려받기 수·이름, 주소 막대 보기 링크, 코드 포인트로 자른 파일 이름.
 * - 문법(빌드 대상 ES2022 — 낮추지 않음): src 전체(워커 진입점 둘 포함)·site/i18n-core.mjs·tools/sw-source.mjs에 정규식 뒤돌아보기·클래스 정적 블록 0을 소스 글로
 *   고정한다(같은 주제 NC 292차 꼴 — iOS Safari 15.4~16.3·Safari 16.0~16.3이 그런 꼴이 든 워커를 통째로 SyntaxError로 읽지 못해 어떤 파일도 열리지 않음).
 * - 시험은 어긴 것 목록 전체를 메시지로 낸다. ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 마감 안 DOM 조용함·vi.waitFor뿐.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { gzipSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog, dialogOpen } from '../../src/app/dialog';
import { SAMPLE_NAME, stemName } from '../../src/app/files';
import { browserGlyphs } from '../../src/app/glyphs';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { errorText, type ParseOptions } from '../../src/app/protocol';
import { sampleStepText } from '../../src/app/sample';
import { fake2d, fakeGL } from './fakeview';

const ROOT = join(__dirname, '../..');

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
const STEM = stemName(SAMPLE_NAME);
/** 해석 워커(archive.ts inflate)가 DecompressionStream 없을 때 내는 글 — 네 언어 사전에 있다 */
const INFLATE_MISSING = '이 브라우저는 압축 풀기(DecompressionStream)를 지원하지 않습니다. 압축을 푼 .stp 파일을 여십시오.';
/** 코어(뷰어 만들기)가 WebGL2 없을 때 내는 글 — 앱이 그대로 보인다(protocol.ts friendlyError), 네 언어 사전에 있다 */
const WEBGL2_MISSING = '이 브라우저는 WebGL2를 지원하지 않아 3D 보기를 열 수 없습니다';
const LINK_BAR = '클립보드를 쓸 수 없어 주소 막대에 보기 링크를 넣었습니다.';
const CSV_FILE = '클립보드를 쓸 수 없어 측정 기록 CSV을(를) 파일로 저장했습니다.';
const PNG_SAVED = '지금 화면을 PNG로 저장했습니다.';
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
/** 글자 묶음 하나(가족 — 사람 셋을 ZWJ로 이음, 18바이트)를 255바이트 경계에 걸친 문서 이름 줄기: 앞 247바이트 + 묶음 */
const FAMILY = String.fromCodePoint(0x1f468, 0x200d, 0x1f469, 0x200d, 0x1f467);
const LONG_STEM = 'a'.repeat(247) + FAMILY;

/** 해석 워커 대신(같은 해석 함수 — swupdate301·embed303 꼴). 만든 수를 센다(미리 띄우기 setTimeout 길) */
let made = 0;
class FakeWorker {
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  constructor(_url: unknown, _opts?: unknown) {
    made++;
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
    }, 0);
  }
  terminate(): void {}
}

/** 하는 일 없는 ResizeObserver(목표 브라우저 모두 있음 — 첫 화면을 세운 뒤 코어 뷰어가 쓴다) */
class NoopRO {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;
const own = (o: object, k: string): PropertyDescriptor | undefined => Object.getOwnPropertyDescriptor(o, k);
/** 지운 전역 [자리, 이름, 원래 서술자] — 파일 끝에 거꾸로 되돌린다 */
const removed: [object, string, PropertyDescriptor | undefined][] = [];
/** 그 이름을 없는 꼴로: 자기 속성은 지우고, 원형에서 물려받아 남으면 undefined로 가린다(앱은 typeof·?.()로 본다 — in으로 보는 Intl.Segmenter는 자기 속성이라 지워진다) */
function remove(o: object, k: string): void {
  removed.push([o, k, own(o, k)]);
  Reflect.deleteProperty(o, k);
  if (k in o) Object.defineProperty(o, k, { configurable: true, writable: true, value: undefined });
}
/** 있는 브라우저(마): 지운 것을 잠깐 되돌려 run — 끝나면 다시 없는 꼴. 원래 없던 환경이면 null */
async function withBack<T>(o: object, k: string, run: () => Promise<T>): Promise<T | null> {
  const d = removed.find(([x, y]) => x === o && y === k)?.[2];
  if (!d) return null;
  Object.defineProperty(o, k, d);
  try {
    return await run();
  } finally {
    Reflect.deleteProperty(o, k);
  }
}

/** 소스 글을 훑을 파일: src 전체(워커 진입점 src/worker 둘 포함) + 첫 화면 번역층 사전 설정 + 서비스 워커 본문 */
function sourceFiles(): string[] {
  const out: string[] = [];
  const walk = (dir: string): void => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(ts|mts|mjs|js)$/.test(e.name)) out.push(p);
    }
  };
  walk(join(ROOT, 'src'));
  out.push(join(ROOT, 'site/i18n-core.mjs'), join(ROOT, 'tools/sw-source.mjs'));
  return out;
}

describe('304차 실제 앱: 브라우저 기능이 없을 때(전역을 지운 jsdom)', () => {
  let root: HTMLElement;
  let app: StepApp;
  let unlocalize: (() => void) | null = null;
  /** 시험 차림에서 지우지 못한 것(있으면 첫 시험이 알린다) */
  const setup: string[] = [];
  const downloads: string[] = [];
  const fileClicks: number[] = [];
  const saved = {
    worker: g.Worker,
    getContext: HTMLCanvasElement.prototype.getContext,
    rect: Element.prototype.getBoundingClientRect,
    mm: g.matchMedia,
    toBlob: own(HTMLCanvasElement.prototype, 'toBlob'),
    click: own(HTMLAnchorElement.prototype, 'click'),
    inputClick: own(HTMLInputElement.prototype, 'click'),
    create: own(URL, 'createObjectURL'),
    revoke: own(URL, 'revokeObjectURL'),
    arrayBuffer: own(Blob.prototype, 'arrayBuffer'),
    href: location.href,
  };
  /** 앱 안쪽(시험에서만 읽는다) */
  const inner = (): { coarse: { matches: boolean } | null } => app as unknown as { coarse: { matches: boolean } | null };

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(embed303·export257과 같은 목록)
    await import('opencad-viewer3d/mergegl');
    await import('opencad-viewer3d/pickpreview');
    await import('../../src/app/viewerkit');
    await import('../../src/app/tangent');
    await import('../../src/app/export');
    await import('../../src/app/selink');
    await import('../../src/app/explodebar');
    await import('../../src/app/sample');
    await import('../../src/facesurf');
    g.Worker = FakeWorker;
    // matchMedia는 목표 브라우저 모두 있다(코어 화소 비율 감시가 봄 없이 쓴다) — 하는 일 없는 꼴(넓은 화면·마우스 기기)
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
    // 그림 저장(실제 코어 화면 그림 → 캔버스 toBlob)·내려받기(a.click — jsdom 이동 대신 이름만)·임시 주소(jsdom에 없다) — export257 꼴
    Object.defineProperty(HTMLCanvasElement.prototype, 'toBlob', {
      configurable: true,
      writable: true,
      value(cb: (b: Blob | null) => void, type?: string): void {
        queueMicrotask(() => cb(new Blob([PNG], { type: type ?? 'image/png' })));
      },
    });
    Object.defineProperty(HTMLAnchorElement.prototype, 'click', {
      configurable: true,
      writable: true,
      value(this: HTMLAnchorElement): void {
        if (this.download) downloads.push(this.download);
        else HTMLElement.prototype.click.call(this);
      },
    });
    Object.defineProperty(HTMLInputElement.prototype, 'click', {
      configurable: true,
      writable: true,
      value(this: HTMLInputElement): void {
        if (this.type === 'file') fileClicks.push(1);
        else HTMLElement.prototype.click.call(this);
      },
    });
    // jsdom Blob에는 arrayBuffer가 없다(목표 브라우저 모두 있음 — 파일 열기가 쓴다) — FileReader로(embed303 꼴)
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
    let n = 0;
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, writable: true, value: (): string => `blob:fake-${++n}` });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, writable: true, value: (): void => {} });
    // 없는 브라우저 꼴: 지운다(파일 끝에 되돌림)
    for (const k of ['requestIdleCallback', 'ResizeObserver', 'CloseWatcher', 'launchQueue', 'DecompressionStream', 'OffscreenCanvas']) remove(globalThis, k);
    for (const k of ['serviceWorker', 'share', 'canShare', 'clipboard', 'vibrate']) remove(navigator, k);
    remove(Element.prototype, 'checkVisibility');
    if (typeof HTMLDialogElement === 'function') remove(HTMLDialogElement.prototype, 'showModal');
    remove(Intl, 'Segmenter');
    for (const [o, k] of removed) if ((o as Record<string, unknown>)[k] !== undefined) setup.push(`(시험 차림) ${k}를 지우지 못함`);
    if ('Segmenter' in Intl) setup.push('(시험 차림) Intl.Segmenter가 in으로 남음');
    if (!removed.find(([o, k]) => o === globalThis && k === 'DecompressionStream')?.[2]) setup.push('(시험 차림) 이 환경에 DecompressionStream이 없어 있는 쪽(마)을 견줄 수 없음');
    // main.ts와 같은 차례: 앱 → 번역층 → start(배포 빌드 길 — DEV false: 서비스 워커 등록 판정을 지난다)
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    unlocalize = await installLocalization(root);
    vi.stubEnv('DEV', false);
    try {
      await app.start();
    } finally {
      vi.unstubAllEnvs();
    }
    await settle();
  });

  afterAll(() => {
    closeMenu();
    closeDialog();
    unlocalize?.();
    root?.remove();
    // 18·19번: 지운 전역과 바꾼 가짜를 모두 되돌린다(같은 조각의 다른 파일에 새지 않게)
    for (const [o, k, d] of removed.splice(0).reverse()) {
      Reflect.deleteProperty(o, k);
      if (d) Object.defineProperty(o, k, d);
    }
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    const put = (o: object, k: string, d: PropertyDescriptor | undefined): void => void (d ? Object.defineProperty(o, k, d) : Reflect.deleteProperty(o, k));
    put(HTMLCanvasElement.prototype, 'toBlob', saved.toBlob);
    put(HTMLAnchorElement.prototype, 'click', saved.click);
    put(HTMLInputElement.prototype, 'click', saved.inputClick);
    put(URL, 'createObjectURL', saved.create);
    put(URL, 'revokeObjectURL', saved.revoke);
    put(Blob.prototype, 'arrayBuffer', saved.arrayBuffer);
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
    history.replaceState(history.state, '', saved.href);
  });

  const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  /** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, embed303과 같음) */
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
  /** 첫 화면을 세운 뒤부터는 코어 뷰어가 쓰는 ResizeObserver를 둔다(목표 브라우저 모두 있음 — 지운 것은 파일 끝에 원래대로) */
  const ensureRO = (): void => void (g.ResizeObserver ??= NoopRO);
  const toastEls = (): Element[] => [...root.querySelectorAll('.toasts > .toast')];
  const textOf = (t: Element): string => t.querySelector(':scope > span')?.textContent ?? '';
  /** 떠 있는 알림을 모두 ✕로 닫는다(다음 셈이 알림 칸 한도 셋에 밀리지 않게) */
  const clearToasts = (): void => {
    for (const b of root.querySelectorAll<HTMLButtonElement>('.toasts > .toast > button.icon-btn')) b.click();
  };
  /** run이 새로 띄운 알림 [글](떠 있는 것)과 오류 알림 수 */
  async function shown(run: () => Promise<unknown>): Promise<[string[], number]> {
    clearToasts();
    const before = new Set(toastEls());
    await run();
    const fresh = toastEls().filter((t) => !before.has(t));
    return [fresh.map(textOf), fresh.filter((t) => t.classList.contains('error')).length];
  }
  /** 파일을 열고 끝까지 */
  const open = async (f: File): Promise<void> => {
    await app.openFile(f);
    await idle();
  };
  /** 지금 문서의 PNG 저장 → [알림 글, 내려받은 이름] */
  async function savePng(): Promise<[string[], string[]]> {
    downloads.length = 0;
    const [t] = await shown(() => app.savePng());
    return [t, [...downloads]];
  }

  it('(나) 첫 화면 — requestIdleCallback·서비스 워커·launchQueue·ResizeObserver·CloseWatcher·checkVisibility·showModal이 없는 배포 빌드 길에서 시작을 마치고, 해석 워커를 setTimeout 길로 한 번 미리 띄우며, 앱 설정 메뉴(Esc로 닫고 연 단추로 초점)·표시 설정 상자(open 속성)가 열리고 닫히고, 「파일 열기」가 고르기 창을 부른다', async () => {
    const bad: string[] = [...setup];
    try {
      const start = root.querySelector<HTMLElement>('.start');
      if (!start || start.hidden) bad.push('시작 화면이 보이지 않음');
      if (toastEls().length) bad.push(`시작 알림: ${toastEls().map(textOf).join(' / ')}`);
      // 대체 길: requestIdleCallback 대신 setTimeout(500 ms)로 한 번
      try {
        await vi.waitFor(() => expect(made).toBe(1), { timeout: 3_000, interval: 20 });
      } catch {
        bad.push(`해석 워커 미리 띄우기 ${made}번 — 바람 1번(setTimeout 길)`);
      }
      // 앱 설정 메뉴: ResizeObserver·CloseWatcher·checkVisibility 없이 열고, Esc로 닫으면 연 단추로 초점
      const theme = root.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"][aria-label="앱 설정"]');
      if (!theme) bad.push('(시험 차림) 앱 설정 단추 없음');
      theme?.focus();
      theme?.click();
      const menu = document.querySelector<HTMLElement>('.menu');
      if (!menu) bad.push('앱 설정 메뉴가 열리지 않음');
      else {
        const at = document.activeElement && menu.contains(document.activeElement) ? document.activeElement : menu;
        at.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        if (document.querySelector('.menu')) bad.push('Esc로 메뉴가 닫히지 않음');
        if (document.activeElement !== theme) bad.push(`메뉴를 닫은 뒤 초점: ${(document.activeElement as Element | null)?.outerHTML.slice(0, 80)}`);
      }
      // 표시 설정 상자: showModal 없이 open 속성으로 — 닫기 단추로 닫힘
      theme?.click();
      const item = [...document.querySelectorAll<HTMLButtonElement>('.menu .menu-item')].find((b) => b.querySelector('.menu-label')?.textContent === '표시 설정…');
      if (!item) bad.push('(시험 차림) 「표시 설정…」 항목 없음');
      item?.click();
      const dlg = document.querySelector<HTMLDialogElement>('dialog.dlg');
      const shownDlg = [!!dlg, !!dlg?.hasAttribute('open'), dialogOpen(), document.querySelectorAll('dialog[open]').length];
      if (JSON.stringify(shownDlg) !== JSON.stringify([true, true, true, 1])) bad.push(`표시 설정 상자 [있음, open 속성, 열림, 열린 상자 수]: ${JSON.stringify(shownDlg)}`);
      dlg?.querySelector<HTMLButtonElement>('.dlg-close')?.click();
      if (document.querySelector('dialog.dlg') || dialogOpen()) bad.push('닫기 단추로 표시 설정 상자가 닫히지 않음');
      closeMenu();
      ensureRO();
      // 시작 화면 「파일 열기」: 고르기 창(input type=file click) 한 번
      root.querySelector<HTMLButtonElement>('.start .start-actions .btn.primary')?.click();
      await settle();
      if (fileClicks.length !== 1) bad.push(`「파일 열기」가 고르기 창을 부른 수 ${fileClicks.length} — 바람 1`);
    } finally {
      ensureRO();
    }
    expect([bad, uncaught], bad.join('\n')).toEqual([[], []]);
  });

  it('(나) 예제 열기·모델 트리·측정(첫 화면 길)이 지운 전역 그대로 열리고 오류 알림 0', async () => {
    ensureRO();
    const bad: string[] = [];
    const [t, errs] = await shown(async () => {
      if (!(await app.openSample())) bad.push('예제를 열지 못함');
      await settle();
    });
    if (app.doc?.name !== SAMPLE_NAME) bad.push(`연 문서: ${app.doc?.name}`);
    if (errs) bad.push(`오류 알림: ${t.join(' / ')}`);
    if (!root.querySelectorAll('.tree-row').length) bad.push('모델 트리 줄 0');
    app.toggleMeasure(true);
    if (!app.measuring) bad.push('측정이 켜지지 않음');
    app.toggleMeasure(false);
    if (app.measuring) bad.push('측정이 꺼지지 않음');
    expect([bad, uncaught], bad.join('\n')).toEqual([[], []]);
  });

  it('(가) 공유 시트 없음(navigator.share·canShare — Firefox ESR 115 등): 손가락 기기·마우스 기기 모두 PNG 저장이 내려받기 하나와 「저장했습니다」', async () => {
    ensureRO();
    const bad: string[] = [];
    const was = inner().coarse;
    try {
      for (const coarse of [true, false]) {
        inner().coarse = { matches: coarse };
        const got = await savePng();
        if (JSON.stringify(got) !== JSON.stringify([[PNG_SAVED], [`${STEM}.png`]])) bad.push(`${coarse ? '손가락' : '마우스'} 기기: ${JSON.stringify(got)}`);
      }
    } finally {
      inner().coarse = was;
    }
    expect([bad, uncaught], bad.join('\n')).toEqual([[], []]);
  });

  it('(가) 클립보드 없음(http·틀 — navigator.clipboard 없음): 보기 링크는 주소 막대에 넣고 그 알림, 측정 기록 CSV는 파일 하나로 건네고 그 알림', async () => {
    ensureRO();
    const bad: string[] = [];
    const href = location.href;
    const [link] = await shown(() => app.copyViewLink());
    if (JSON.stringify(link) !== JSON.stringify([LINK_BAR])) bad.push(`보기 링크 알림: ${JSON.stringify(link)}`);
    if (!/(?:^#|&)view=/.test(location.hash)) bad.push(`주소 막대에 보기 링크가 없음: ${location.hash}`);
    history.replaceState(history.state, '', href);
    const d = app.doc!;
    if (!d.measureLog.length) d.measureLog.push({ type: 'distance', a: [0, 0, 0], b: [10, 0, 0], distance: 10, dx: 10, dy: 0, dz: 0 });
    downloads.length = 0;
    const [csv] = await shown(() => app.copyMeasureCsv());
    if (JSON.stringify([csv, downloads]) !== JSON.stringify([[CSV_FILE], [`${STEM}-measure.csv`]])) bad.push(`측정 기록 CSV: ${JSON.stringify([csv, downloads])}`);
    expect([bad, uncaught], bad.join('\n')).toEqual([[], []]);
  });

  it('(가)·(마) Intl.Segmenter 없음(Firefox ESR 115): 내려받기 이름을 코드 포인트 경계로 255바이트 안에 자르고(대체 길), 있으면 지금 꼴 그대로 글자 묶음 경계', async () => {
    ensureRO();
    const bad: string[] = [];
    await open(new File([SAMPLE], `${LONG_STEM}.stp`));
    if (app.doc?.name !== `${LONG_STEM}.stp`) bad.push(`(시험 차림) 연 문서 이름 길이 ${app.doc?.name.length}`);
    const [t1, n1] = await savePng();
    const back = await withBack(Intl, 'Segmenter', savePng);
    const want = [
      [[PNG_SAVED], [`${'a'.repeat(247)}${String.fromCodePoint(0x1f468)}.png`]],
      [[PNG_SAVED], [`${'a'.repeat(247)}.png`]],
    ];
    if (JSON.stringify([[t1, n1], back]) !== JSON.stringify(want)) bad.push(`[없음, 있음]: ${JSON.stringify([[t1, n1], back]).slice(0, 400)}`);
    for (const name of [...n1, ...(back?.[1] ?? [])]) if (new TextEncoder().encode(name).length > 255) bad.push(`255바이트 넘는 이름: ${name.length}자`);
    if ('Segmenter' in Intl) bad.push('(시험 차림) 되돌린 뒤 Intl.Segmenter가 다시 지워지지 않음');
    expect([bad, uncaught], bad.join('\n')).toEqual([[], []]);
  });

  it('(다)·(마) DecompressionStream 없음(iOS 15.4~16.3·Safari 16.0~16.3 — 해석 워커): 압축 STEP(.stp.gz)을 열면 알아듣는 한 줄 글(영어 원문 없이)·덮개 거둠, 있으면 그대로 열린다', async () => {
    ensureRO();
    const bad: string[] = [];
    const gz = gzipSync(SAMPLE);
    const [t] = await shown(() => open(new File([gz], 'part.stp.gz')));
    if (!t.some((s) => s.includes(INFLATE_MISSING))) bad.push(`알아듣는 글이 없음: ${t.join(' / ') || '(알림 없음)'}`);
    if (t.some((s) => /is not defined|is not a constructor|TypeError|ReferenceError/.test(s))) bad.push(`브라우저 영어 원문: ${t.join(' / ')}`);
    if (app.loading !== null) bad.push('여는 중 덮개가 남음');
    const back = await withBack(globalThis, 'DecompressionStream', () => shown(() => open(new File([gz], 'part.stp.gz'))));
    if (back && (back[1] || !app.doc || !/part/.test(app.doc.name))) bad.push(`있을 때 열지 못함: ${JSON.stringify([back, app.doc?.name])}`);
    expect([bad, uncaught], bad.join('\n')).toEqual([[], []]);
  });

  it('(다) OffscreenCanvas 없음(Safari 16.4 전 — 해석 워커): 브라우저 글꼴 글자 모양은 null(내장 획 글꼴 밖 글자는 빈 상자 — 예전 꼴)이고 해석은 그대로', async () => {
    const bad: string[] = [];
    if (browserGlyphs() !== null) bad.push('OffscreenCanvas 없이 글자 모양이 null이 아님');
    const r = await parseStepFile('glyphs.stp', SAMPLE.slice());
    if (!r.scene.meshes.length) bad.push('해석 결과에 그물 0');
    expect([bad, uncaught], bad.join('\n')).toEqual([[], []]);
  });

  it('문법(빌드 대상 ES2022 — 낮추지 않음): src 전체(워커 진입점 둘 포함)·site/i18n-core.mjs·tools/sw-source.mjs에 정규식 뒤돌아보기·클래스 정적 블록 0(iOS Safari 15.4~16.3·Safari 16.0~16.3 SyntaxError)', () => {
    const files = sourceFiles();
    const bad: string[] = [];
    for (const entry of ['src/worker/parse.worker.ts', 'src/worker/check.worker.ts', 'src/app/main.ts']) if (!files.includes(join(ROOT, entry))) bad.push(`(시험 차림) 훑을 목록에 ${entry} 없음`);
    const LOOKBEHIND = ['(?<!', '(?<='];
    const STATIC_BLOCK = /(^|[^\w$.])static\s*\{/;
    for (const f of files) {
      const lines = readFileSync(f, 'utf8').split('\n');
      lines.forEach((line, i) => {
        const at = `${relative(ROOT, f)}:${i + 1}`;
        if (LOOKBEHIND.some((x) => line.includes(x))) bad.push(`${at} 정규식 뒤돌아보기: ${line.trim().slice(0, 120)}`);
        if (STATIC_BLOCK.test(line)) bad.push(`${at} 클래스 정적 블록: ${line.trim().slice(0, 120)}`);
      });
    }
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('없는 기능 글 둘(해석 워커 압축 풀기·코어 WebGL2)이 네 사전에 있다(한글 없는 값)', () => {
    const bad: string[] = [];
    for (const code of ['en', 'ja', 'zh-CN', 'de']) {
      const cat = JSON.parse(readFileSync(join(ROOT, `site/locales/${code}.json`), 'utf8')) as Record<string, string>;
      for (const k of [INFLATE_MISSING, WEBGL2_MISSING]) if (!cat[k] || /[가-힣]/.test(cat[k]!)) bad.push(`${code}: ${k} → ${cat[k]}`);
    }
    expect(bad, bad.join('\n')).toEqual([]);
  });
});
