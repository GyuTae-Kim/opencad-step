// @vitest-environment jsdom
/**
 * 484차: 「보기 링크 복사」는 주소 줄의 문서 인자(?open=·?sample)가 지금 문서를 가리킬 때만 담는다.
 * 보기 링크(viewUrl)는 주소 줄을 그대로 쓰고 해시만 바꿔, 전에는 ?open=A(또는 ?sample)로 연 뒤 고르기·「주소로 열기」의 다른 주소로 B를 열고
 * 보기 링크를 복사하면 `?open=A#view=…` — 알림은 「파일은 담지 않으니 받는 사람도 같은 파일을 여십시오」인데 받는 사람의 앱은 A(예제)를 받아 B의 보기를 얹었다.
 * 484차는 주소 줄을 그대로 뒀다(302차 사용자 결정 거리 — 링크가 북마크). 493차(리드 결정 12-11 — 12-10 결정 고침, SKP 483 꼴 · addressfit493): 다른 파일을 열면
 * 주소 줄에서도 같은 판정(viewBase)으로 앞 문서 인자를 뺀다 — 아래 B를 연 뒤 주소 줄 기대는 보기 링크의 검색 인자와 같다(보기 아닌 해시 #keep 그대로).
 * - 진짜 앱(StepApp — jsdom, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로 — openurl.test 틀): 가짜 fetch·클립보드.
 * - 대조(그대로): ?open=으로 연 문서가 보이는 동안 보기 링크는 ?open을 담는다(받는 사람이 같은 파일을 받음), 같은 주소를 다시 열어도 그대로. 받지 않는 ?open=은 오류 알림.
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 마감 안 DOM 조용함·vi.waitFor뿐. 18번: 가짜·주소는 파일 끝에 되돌림.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { OPEN_REFUSED, SAMPLE_NAME } from '../../src/app/files';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { errorText, type ParseOptions } from '../../src/app/protocol';
import { sampleStepText } from '../../src/app/sample';
import { fake2d, fakeGL } from './fakeview';

const SAMPLE = new TextEncoder().encode(sampleStepText());
type Signal = AbortSignal | undefined;
/** 가짜 fetch가 받은 주소 */
const fetched: string[] = [];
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
/** 가짜 fetch — 어느 주소든 예제 바이트 */
function fakeFetch(input: unknown, _init?: { signal?: Signal } & Record<string, unknown>): Promise<unknown> {
  fetched.push(String(input));
  return Promise.resolve(res(SAMPLE.slice()));
}

/** 해석 워커 대신(화면 쪽 — openurl.test와 같은 해석 함수) */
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
const A_SAME = 'm/a.stp';
const A_CROSS = 'https://files.example/m/a.stp';
const C_CROSS = 'https://files.example/m/c.stp';
const REFUSED = 'http://files.example/a.stp';

/** [시작 꼴, 시작 주소, 처음 문서(없으면 null), 처음 주소 줄 검색 인자, 고르기로 b.stp를 연 뒤 보기 링크의 검색 인자(493차: 주소 줄도 같음)] */
const AFTER_PICK: [label: string, start: string, first: string | null, bar: string, link: string][] = [
  ['같은 사이트 ?open=', `/?ref=forum&open=${encodeURIComponent(A_SAME)}#keep`, 'a.stp', `?ref=forum&open=${encodeURIComponent(A_SAME)}`, '?ref=forum'],
  ['?sample', '/?sample#keep', SAMPLE_NAME, '?sample', ''],
  ['받지 않는 ?open=(다른 사이트 http)', `/?open=${encodeURIComponent(REFUSED)}#keep`, null, `?open=${encodeURIComponent(REFUSED)}`, ''],
];

describe('484차 실제 앱: 보기 링크는 지금 문서를 가리키는 문서 인자(?open·?sample)만 담는다 — 493차부터 주소 줄도 같은 판정', () => {
  const saved = {
    href: location.href,
    worker: g.Worker,
    fetch: g.fetch,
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
  /** 클립보드에 쓴 글 */
  const clip: string[] = [];

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(openurl.test와 같은 목록)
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
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: (t: string): Promise<void> => (clip.push(t), Promise.resolve()) },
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
    if (saved.clipboard) Object.defineProperty(navigator, 'clipboard', saved.clipboard);
    else delete (navigator as unknown as { clipboard?: unknown }).clipboard;
    history.replaceState(null, '', saved.href);
  });

  const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  /** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, openurl.test와 같음) */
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
  /** 보기 링크 복사 → 복사한 주소의 [검색 인자, 해시에 보기 링크가 있는지] */
  async function viewLink(a: StepApp): Promise<[string, boolean]> {
    await a.copyViewLink();
    const u = new URL(clip.at(-1)!);
    return [u.search, /(?:^#|&)view=/.test(u.hash)];
  }
  /** 고르기로 연 파일(최근 문서에 남기지 않음 — jsdom File에는 arrayBuffer가 없어 progress350 fileOf 꼴) */
  const pickB = (a: StepApp): Promise<boolean> =>
    a.openFile(
      {
        name: 'b.stp',
        size: SAMPLE.length,
        type: '',
        lastModified: 0,
        arrayBuffer: async () => SAMPLE.slice().buffer,
        slice: (s?: number, e?: number) => ({ arrayBuffer: async () => SAMPLE.slice(s, e).buffer }),
      } as unknown as File,
      false,
    );

  it.each(AFTER_PICK)('%s로 시작한 뒤 고르기로 다른 파일(b.stp)을 열면 보기 링크에서 그 문서 인자를 뺀다(다른 인자·해시 그대로) — 493차: 주소 줄도', async (_label, start, first, bar, link) => {
    const { a, r, started } = launch(start);
    await started;
    await settle();
    expect([a.doc?.name ?? null, location.search]).toEqual([first, bar]);
    expect(await pickB(a)).toBe(true);
    await settle();
    expect([a.doc?.name, location.search, location.hash, await viewLink(a), uncaught]).toEqual(['b.stp', link, '#keep', [link, true], []]);
    r.remove();
  });

  it('다른 사이트 ?open=을 확인하고 연 뒤 「주소로 열기」로 다른 주소(c.stp)를 열면 보기 링크에서 ?open=A를 뺀다(넣은 주소를 담지는 않음) — 493차: 주소 줄도', async () => {
    const { a, r, started } = launch(`/?open=${encodeURIComponent(A_CROSS)}#keep`);
    await vi.waitFor(() => expect(dialog()).not.toBeNull(), { timeout: 5_000, interval: 10 });
    [...dialog()!.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === '열기')!.click();
    await started;
    await settle();
    const bar = `?open=${encodeURIComponent(A_CROSS)}`;
    expect([a.doc?.name, a.doc?.link, location.search]).toEqual(['a.stp', A_CROSS, bar]);
    expect(await a.openUrl(C_CROSS)).toBe(true);
    await settle();
    expect([a.doc?.name, a.doc?.link, location.search, await viewLink(a), fetched.at(-1), uncaught]).toEqual(['c.stp', C_CROSS, '', ['', true], C_CROSS, []]);
    r.remove();
  });

  it('대조(그대로): ?open=으로 연 문서가 보이는 동안 보기 링크는 ?open을 담고(받는 사람이 같은 파일을 받음), 같은 주소를 다시 열어도 그대로', async () => {
    const { a, r, started } = launch(`/?open=${encodeURIComponent(A_SAME)}`);
    await started;
    await settle();
    const bar = `?open=${encodeURIComponent(A_SAME)}`;
    expect([a.doc?.name, location.search, await viewLink(a)]).toEqual(['a.stp', bar, [bar, true]]);
    expect(await a.openUrl(A_SAME)).toBe(true);
    await settle();
    expect([a.doc?.name, location.search, await viewLink(a), uncaught]).toEqual(['a.stp', bar, [bar, true], []]);
    r.remove();
  });

  it('대조(그대로): ?sample로 연 예제의 보기 링크는 ?sample을 담고, 받지 않는 ?open=은 시작 때 까닭 글 오류 알림', async () => {
    const s = launch('/?sample');
    await s.started;
    await settle();
    expect([s.a.doc?.name, await viewLink(s.a)]).toEqual([SAMPLE_NAME, ['?sample', true]]);
    s.r.remove();
    const { a, r, started } = launch(`/?open=${encodeURIComponent(REFUSED)}`);
    await started;
    await settle();
    const errs = [...r.querySelectorAll<HTMLElement>('.toasts > .toast.error > span')].map((t) => t.textContent);
    expect([a.doc, errs, location.search, uncaught]).toEqual([null, [OPEN_REFUSED.insecure], `?open=${encodeURIComponent(REFUSED)}`, []]);
    r.remove();
  });
});
