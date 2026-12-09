// @vitest-environment jsdom
/**
 * 파일 주소로 열기(OpenCAD 유입 ④-1 — 공용 규칙 opencad-site-kit/open-url): 포럼·메신저에 붙인 「이 파일 보기」 링크(앱 주소 + `?open=<공개 파일 주소>`)를 앱이 바로 연다.
 * - 1부 사전: 새 원문(받지 않는 까닭 다섯·확인 창·받기 실패·주소로 열기·파일 링크 복사·파일 처리 안내)이 사전 넷에 한글 없이 있고, 사이트 이름 틀({0})이 그대로 끼워진다.
 * - 2부 실제 앱(StepApp — jsdom, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로 — openlink302 꼴): 가짜 fetch가 받은 주소·받기 설정을 적어 두고
 *   (가) 다른 사이트 ?open=은 받기 전에 확인 창(제목·사이트 이름·주소 전체) — 「취소」·Esc(dialog cancel 사건 — 브라우저가 모달 상자에 Esc로 보내는 것)면 받기 0·시작 화면·주소의 ?open 지움,
 *   「열기」면 쿠키·보낸 쪽 주소 없이(openUrlInit) 받아 연다, (나) 다른 사이트에서 받지 못하면(TypeError) 사이트 이름 글과 「원래 주소 열기」(받은 링크의 주소 — GitHub 파일 쪽이면 그 쪽),
 *   (다) 같은 사이트 ?open=은 확인 창 없이, (라) 시작 화면 「주소로 열기」는 까닭 글을 상자 안에 보이고 넣은 주소는 확인 창 없이 연다,
 *   (마) 주소로 연 파일만 내보내기 메뉴에 「파일 링크 복사」 — 지금 앱 주소 + ?open=<받은 주소>(다른 인자·해시 뺌), 클립보드를 못 쓰면 주소 막대에.
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 마감 안 DOM 조용함·vi.waitFor뿐. 18번: 가짜·주소는 파일 끝에 되돌림.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { catalogs, translate } from '../../site/i18n.mjs';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { OPEN_REFUSED } from '../../src/app/files';
import { isolateText } from '../../src/app/ftext';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { errorText, type ParseOptions } from '../../src/app/protocol';
import { sampleStepText } from '../../src/app/sample';
import { fake2d, fakeGL } from './fakeview';

const LANGS = ['en', 'ja', 'zh-CN', 'de'] as const;
const TITLE = '다른 사이트의 파일 열기';
const ASK = '{0}에서 파일을 받아 이 브라우저에서 엽니다. 파일은 OpenCAD 서버를 거치지 않지만, 그 사이트에는 이 기기의 인터넷 주소(IP)가 전해집니다.';
const FAILED = '{0}에서 파일을 받지 못했습니다. 그 사이트가 다른 사이트의 파일 읽기를 막았거나 인터넷 연결이 끊겼습니다. 파일을 내려받아 직접 여십시오.';
const COPIED = '파일 링크를 복사했습니다(받는 사람이 누르면 이 앱에서 같은 파일을 엽니다).';
const NEW_KEYS = [
  ...Object.values(OPEN_REFUSED),
  TITLE,
  ASK,
  FAILED,
  '원래 주소 열기',
  '주소로 열기',
  '파일 주소',
  'GitHub 파일 주소도 됩니다.',
  '파일 링크 복사',
  COPIED,
  '클립보드를 쓸 수 없어 파일 링크를 복사하지 못했습니다.',
  '클립보드를 쓸 수 없어 주소 막대에 파일 링크를 넣었습니다.',
  '파일은 이 브라우저 밖으로 나가지 않습니다. 읽기와 그리기를 모두 이 컴퓨터에서 하고, 주소로 여는 파일도 OpenCAD 서버를 거치지 않고 그 사이트에서 바로 받습니다.',
];
const fill = (t: string, host: string): string => t.replace('{0}', isolateText(host));

// ───────────────────────── 1부 사전 ─────────────────────────

describe('파일 주소로 열기 1부: 사전', () => {
  it('새 원문은 사전 넷에 한글 없이 있고, 확인 창·받기 실패 글은 사이트 이름을 그대로 끼운다', () => {
    const miss: string[] = [];
    for (const lang of LANGS) {
      const dict = catalogs[lang]!;
      for (const k of NEW_KEYS) if (typeof dict[k] !== 'string' || !dict[k]!.trim() || /[가-힣]/.test(dict[k]!)) miss.push(`${lang}: ${k}`);
      for (const t of [ASK, FAILED]) {
        const out = translate(fill(t, 'files.example'), lang);
        if (/[가-힣]/.test(out) || !out.includes(isolateText('files.example'))) miss.push(`${lang} 틀: ${out}`);
      }
    }
    expect(miss).toEqual([]);
  });
});

// ───────────────────────── 2부 실제 앱 ─────────────────────────

const SAMPLE = new TextEncoder().encode(sampleStepText());
type Signal = AbortSignal | undefined;
/** 가짜 fetch가 받은 [주소, 받기 설정(신호 뺌)] */
const fetched: [string, Record<string, unknown>][] = [];
/** 응답 꼴(브라우저 Response의 쓰는 칸만) */
function res(bytes: Uint8Array): unknown {
  return {
    ok: true,
    status: 200,
    url: '',
    headers: { get: (k: string) => (k === 'content-length' ? String(bytes.length) : null) },
    body: new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(bytes);
        c.close();
      },
    }),
  };
}
/** 가짜 fetch — 주소 끝 이름이 blocked.stp면 CORS 막힘 꼴(TypeError), 그 밖에는 예제 바이트 */
function fakeFetch(input: unknown, init?: { signal?: Signal } & Record<string, unknown>): Promise<unknown> {
  const url = String(input);
  const { signal: _signal, ...rest } = init ?? {};
  fetched.push([url, rest]);
  if (new URL(url).pathname.endsWith('/blocked.stp')) return Promise.reject(new TypeError('Failed to fetch'));
  return Promise.resolve(res(SAMPLE.slice()));
}

/** 해석 워커 대신(화면 쪽 — openlink302 꼴: 같은 해석 함수) */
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
          (e: unknown) => this.onmessage?.({ data: { id: m.id, type: 'error', message: errorText(e) } }),
        );
      else if (m.type === 'surfaces') this.onmessage?.({ data: { id: m.id, type: 'surfaces', data: null } });
    }, 0);
  }
  terminate(): void {}
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;
/** 다른 사이트 받기 설정(opencad-site-kit/open-url openUrlInit) */
const CROSS = { mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer' };

describe('파일 주소로 열기 2부 실제 앱: 확인 창·받기 실패·주소로 열기·파일 링크 복사', () => {
  const saved = {
    href: location.href,
    worker: g.Worker,
    fetch: g.fetch,
    open: g.open,
    clipboard: Object.getOwnPropertyDescriptor(navigator, 'clipboard'),
    getContext: HTMLCanvasElement.prototype.getContext,
    rect: Element.prototype.getBoundingClientRect,
    ro: g.ResizeObserver,
    mm: g.matchMedia,
  };
  const uncaught: string[] = [];
  const onRejection = (r: unknown): void => void uncaught.push(`unhandledRejection: ${errorText(r)}`);
  const onException = (e: unknown): void => void uncaught.push(`uncaughtException: ${errorText(e)}`);
  const onWindowError = (ev: ErrorEvent): void => void uncaught.push(`window error: ${ev.message}`);
  const roots: HTMLElement[] = [];
  /** window.open 부름 */
  const opened: unknown[][] = [];
  /** 클립보드에 쓴 글(deny면 거절 — NotAllowedError) */
  const clip = { text: [] as string[], deny: false };

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(openlink302와 같은 목록)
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
    g.fetch = fakeFetch;
    g.open = (...a: unknown[]) => void opened.push(a);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: (t: string): Promise<void> => (clip.deny ? Promise.reject(new DOMException('denied', 'NotAllowedError')) : (clip.text.push(t), Promise.resolve())),
      },
    });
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
    for (const r of roots) r.remove();
    process.off('unhandledRejection', onRejection);
    process.off('uncaughtException', onException);
    window.removeEventListener('error', onWindowError);
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
    g.fetch = saved.fetch;
    g.open = saved.open;
    if (saved.clipboard) Object.defineProperty(navigator, 'clipboard', saved.clipboard);
    else delete (navigator as unknown as { clipboard?: unknown }).clipboard;
    history.replaceState(null, '', saved.href);
  });

  const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  /** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, openlink302와 같음) */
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
  /** [갈래, 글] — 그 앱 뿌리의 알림 */
  const toastList = (r: HTMLElement): [string, string][] =>
    [...r.querySelectorAll<HTMLElement>('.toasts > .toast')].map((t) => [
      t.classList.contains('error') ? 'error' : t.classList.contains('warn') ? 'warn' : 'info',
      t.querySelector(':scope > span')?.textContent ?? '',
    ]);
  const dialog = (): HTMLDialogElement | null => document.querySelector<HTMLDialogElement>('dialog.dlg');
  /** 주소를 그 꼴로 두고 새 앱을 세워 시작 — 시작은 기다리지 않고 돌려준다(확인 창이 답을 기다린다) */
  function launch(url: string): { a: StepApp; r: HTMLElement; started: Promise<void> } {
    history.replaceState(null, '', url);
    const r = document.createElement('div');
    document.body.append(r);
    roots.push(r);
    const a = new StepApp(r);
    return { a, r, started: a.start() };
  }
  /** 확인 창이 뜰 때까지 */
  async function asked(): Promise<HTMLDialogElement> {
    await vi.waitFor(() => expect(dialog()?.getAttribute('aria-label')).toBe(TITLE), { timeout: 5_000, interval: 10 });
    return dialog()!;
  }
  /** 문서 없이 끝난 시작 화면인지 */
  const startScreen = (a: StepApp, r: HTMLElement): unknown[] => [a.doc, a.loading, r.querySelector<HTMLElement>('.start')?.hidden ?? null];
  const button = (root: ParentNode, text: string): HTMLButtonElement => [...root.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === text)!;

  it('(가) 다른 사이트 ?open=: 받기 전에 확인 창(제목·사이트 이름 글·주소 전체 고정폭) — 「취소」면 받기 0·시작 화면 그대로·주소의 ?open만 지움', async () => {
    const file = 'https://files.example/models/a%20b.stp?raw=1';
    const before = fetched.length;
    const { a, r, started } = launch(`/en/?open=${encodeURIComponent(file)}&sample#keep`);
    const d = await asked();
    expect([
      d.querySelector('.dlg-text')?.textContent,
      d.querySelector('code.dlg-url')?.textContent,
      d.querySelector('code.dlg-url')?.getAttribute('translate'),
      [...d.querySelectorAll('.dlg-actions button')].map((b) => b.textContent),
      fetched.length - before,
    ]).toEqual([fill(ASK, 'files.example'), file, 'no', ['취소', '열기'], 0]);
    button(d, '취소').click();
    await started;
    await settle();
    expect([dialog(), fetched.length - before, ...startScreen(a, r), location.pathname + location.search + location.hash, toastList(r), uncaught]).toEqual([
      null,
      0,
      null,
      null,
      false,
      '/en/?sample=#keep',
      [],
      [],
    ]);
    r.remove();
  });

  it('(가) Esc(모달 상자 cancel 사건)·닫기(✕)도 취소와 같다 — 받기 0, ?open 지움', async () => {
    for (const how of ['esc', 'close'] as const) {
      const before = fetched.length;
      const { a, r, started } = launch(`/?open=${encodeURIComponent('https://files.example/m/x.stp')}`);
      const d = await asked();
      if (how === 'esc') d.dispatchEvent(new Event('cancel'));
      else d.querySelector<HTMLButtonElement>('.dlg-close')!.click();
      await started;
      await settle();
      expect([how, dialog(), fetched.length - before, ...startScreen(a, r), location.search]).toEqual([how, null, 0, null, null, false, '']);
      r.remove();
    }
  });

  it('(가)(마) 「열기」면 쿠키·보낸 쪽 주소 없이 받아 열고 ?open은 남긴다 — 내보내기 메뉴의 「파일 링크 복사」는 지금 앱 주소 + ?open=<받은 주소>(다른 인자·해시 뺌)', async () => {
    const file = 'https://files.example/m/part.stp';
    const before = fetched.length;
    const { a, r, started } = launch(`/?open=${encodeURIComponent(file)}#keep`);
    button(await asked(), '열기').click();
    await started;
    await settle();
    expect([fetched.slice(before), a.doc?.name, a.doc?.link, location.search, dialog()]).toEqual([[[file, CROSS]], 'part.stp', file, `?open=${encodeURIComponent(file)}`, null]);
    const item = a.exportItems().find((i) => i.label === '파일 링크 복사');
    expect(item).toBeTruthy();
    item!.run();
    await settle();
    expect([clip.text.at(-1), toastList(r).at(-1)]).toEqual([`${location.origin}/?open=${encodeURIComponent(file)}`, ['info', COPIED]]);
    // 클립보드를 못 쓰면 주소 막대에(보기 링크와 같은 길)
    clip.deny = true;
    history.replaceState(null, '', '/?sample#keep');
    item!.run();
    await settle();
    clip.deny = false;
    expect([location.search, location.hash, toastList(r).at(-1)]).toEqual([`?open=${encodeURIComponent(file)}`, '', ['warn', '클립보드를 쓸 수 없어 주소 막대에 파일 링크를 넣었습니다.']]);
    expect(uncaught).toEqual([]);
    r.remove();
  });

  it('(나) 다른 사이트에서 받지 못하면(CORS 막힘·끊김 — TypeError) 사이트 이름 글 오류 알림과 「원래 주소 열기」(GitHub 파일 쪽이면 그 쪽을 새 창으로), 문서 없음', async () => {
    const page = 'https://github.com/owner/repo/blob/main/m/blocked.stp';
    const before = fetched.length;
    const { a, r, started } = launch(`/?open=${encodeURIComponent(page)}`);
    const d = await asked();
    // 확인 창은 실제로 받을 곳(원본 파일 주소)을 보인다
    const shown = d.querySelector('code.dlg-url')?.textContent ?? '';
    button(d, '열기').click();
    await started;
    await settle();
    const got = fetched.slice(before);
    expect([got.length, got[0]?.[0] === shown, new URL(shown).pathname, new URL(shown).hostname === 'github.com', got[0]?.[1]]).toEqual([1, true, '/owner/repo/main/m/blocked.stp', false, CROSS]);
    const host = new URL(shown).host;
    expect([a.doc, a.loading, toastList(r)]).toEqual([null, null, [['error', `${isolateText('blocked.stp')}: 파일을 열지 못했습니다. ${fill(FAILED, host)}`]]]);
    const act = r.querySelector<HTMLButtonElement>('.toast.error .toast-act');
    expect(act?.textContent).toBe('원래 주소 열기');
    act!.click();
    expect(opened).toEqual([[page, '_blank', 'noopener']]);
    expect(uncaught).toEqual([]);
    r.remove();
  });

  it('(다) 같은 사이트 ?open=은 확인 창 없이 연다 — 받기 설정은 지금 그대로(빈 설정), 파일 링크는 절대 주소(언어 쪽 주소 그대로)', async () => {
    const before = fetched.length;
    const { a, r, started } = launch(`/ja/?open=${encodeURIComponent('m/same.stp')}`);
    await started;
    await settle();
    // 상대 주소는 문서 기준 주소로 푼다(jsdom은 <base>가 없어 쪽 주소)
    const file = new URL('m/same.stp', location.href).href;
    expect([fetched.slice(before), a.doc?.name, a.doc?.link, dialog()]).toEqual([[[file, {}]], 'same.stp', file, null]);
    a.exportItems()
      .find((i) => i.label === '파일 링크 복사')!
      .run();
    await settle();
    expect(clip.text.at(-1)).toBe(`${location.origin}/ja/?open=${encodeURIComponent(file)}`);
    r.remove();
  });

  it('(라) 시작 화면 「주소로 열기」: 빈 값·받지 않는 주소는 상자 안 까닭 글(상자 그대로), 넣은 다른 사이트 주소는 확인 창 없이 연다 — 끌어 놓기·고르기로 연 파일에는 파일 링크 복사 없음', async () => {
    const { a, r, started } = launch('/');
    await started;
    await settle();
    expect(a.exportItems().some((i) => i.label === '파일 링크 복사')).toBe(false);
    const by = r.querySelector<HTMLButtonElement>('.start .start-url button');
    expect(by?.textContent).toBe('주소로 열기');
    by!.click();
    const d = dialog()!;
    const input = d.querySelector<HTMLInputElement>('input[type=url]')!;
    const say = d.querySelector<HTMLElement>('.dlg-error')!;
    expect([d.getAttribute('aria-label'), document.activeElement === input, d.querySelector('.dlg-hint')?.textContent, say.hidden]).toEqual(['주소로 열기', true, 'GitHub 파일 주소도 됩니다.', true]);
    const submit = (v: string): void => {
      input.value = v;
      d.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    };
    const before = fetched.length;
    const why: unknown[] = [];
    for (const v of ['  ', 'http://files.example/a.stp', 'javascript:alert(1)', 'https://user:pw@files.example/a.stp']) {
      submit(v);
      why.push([v, say.hidden, say.textContent, input.getAttribute('aria-invalid'), dialog() === d]);
    }
    expect(why).toEqual([
      ['  ', false, OPEN_REFUSED.empty, 'true', true],
      ['http://files.example/a.stp', false, OPEN_REFUSED.insecure, 'true', true],
      ['javascript:alert(1)', false, OPEN_REFUSED.scheme, 'true', true],
      ['https://user:pw@files.example/a.stp', false, OPEN_REFUSED.credentials, 'true', true],
    ]);
    expect(fetched.length - before).toBe(0);
    submit('https://files.example/m/typed.stp');
    // 넣은 주소는 묻지 않는다 — 상자를 닫고 곧 받는다
    expect(dialog()).toBeNull();
    await vi.waitFor(() => expect(a.doc?.name).toBe('typed.stp'), { timeout: 10_000, interval: 20 });
    await settle();
    expect([fetched.slice(before), dialog(), a.doc?.link, toastList(r).filter(([k]) => k === 'error'), uncaught]).toEqual([[['https://files.example/m/typed.stp', CROSS]], null, 'https://files.example/m/typed.stp', [], []]);
    r.remove();
  });
});
