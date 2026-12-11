// @vitest-environment jsdom
/**
 * 493차(리드 결정 12-11 — 12-10 결정 고침, SKP 483과 같은 꼴): 다른 파일을 연 뒤 주소 줄에 남은 앞 문서 인자(?open=·?sample)를 뺀다.
 * 근거 MDN History replaceState(지금 기록 항목을 고침 — 주소는 지금 보이는 상태를 나타냄). 전에는 ?open=A(·?sample)로 연 뒤 고르기·「주소로 열기」로 B를 열어도
 * 주소가 A(예제)를 가리켜 새로 고침·북마크가 B가 아닌 A를 다시 열었다(302차 사용자 결정 거리 — 12-10 「그대로(링크가 북마크)」였다가 12-11 고침).
 * - 판정은 484차 보기 링크 바탕(viewBase) 한 곳: 새 문서가 주소의 링크 파일(받은 주소 doc.link)·예제가 아니면 그 인자만 뺀다(다른 인자·보기 아닌 해시 그대로).
 * - 보기 해시(#view=): 앞 문서(링크 문서)에 이미 건 보기면 함께 뺀다(남기면 새로 고친 뒤 다음에 여는 문서에 앞 문서의 카메라·고른 것을 얹음).
 *   이 새 문서에 걸릴 보기(받지 못한 ?open 뒤 연 파일 — 「다음에 여는 문서에 적용」)는 그대로.
 * - 대조(그대로): 링크 문서를 보는 동안·같은 주소를 다시 열 때·다른 파일 열기가 실패해 A가 남을 때·예제를 다시 열 때.
 * - 진짜 앱(StepApp — jsdom, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로 — startparam484 틀): 가짜 fetch.
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 마감 안 DOM 조용함·vi.waitFor뿐. 18번: 가짜·주소는 파일 끝에 되돌림.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { SAMPLE_NAME } from '../../src/app/files';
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

/** 해석 워커 대신(화면 쪽 — startparam484와 같은 해석 함수) */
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
/** 읽히는 보기 링크 해시 몸(카메라만 — viewlink.ts 꼴) */
const VIEW = 'view=cam:0,0,0,100,30,20,p';

/** [시작 꼴, 시작 주소, 처음 문서(없으면 null), 고르기로 b.stp를 연 뒤 주소 줄 [검색 인자, 해시]] */
const AFTER_PICK: [label: string, start: string, first: string | null, after: [search: string, hash: string]][] = [
  ['같은 사이트 ?open=(다른 인자·보기 아닌 해시는 남김)', `/?ref=forum&open=${encodeURIComponent(A_SAME)}#keep`, 'a.stp', ['?ref=forum', '#keep']],
  ['?sample', '/?ref=forum&sample', SAMPLE_NAME, ['?ref=forum', '']],
  ['받지 않는 ?open=(다른 사이트 http)', `/?open=${encodeURIComponent(REFUSED)}#keep`, null, ['', '#keep']],
  ['같은 사이트 ?open=에 A에 건 보기 해시(#view= — 함께 뺌, 다른 해시 인자는 남김)', `/?open=${encodeURIComponent(A_SAME)}#keep&${VIEW}`, 'a.stp', ['', '#keep']],
  ['받지 않는 ?open=에 아직 걸지 않은 보기 해시(b.stp에 걸림 — 해시 그대로)', `/?open=${encodeURIComponent(REFUSED)}#${VIEW}`, null, ['', `#${VIEW}`]],
];

describe('493차 실제 앱: 다른 파일을 연 뒤 주소 줄의 앞 문서 인자(?open·?sample)와 그 문서에 건 보기 해시를 뺀다', () => {
  const saved = {
    href: location.href,
    worker: g.Worker,
    fetch: g.fetch,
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

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(startparam484와 같은 목록)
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
    history.replaceState(null, '', saved.href);
  });

  const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  /** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, startparam484와 같음) */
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
  /** 고르기로 연 파일(최근 문서에 남기지 않음 — jsdom File에는 arrayBuffer가 없어 progress350 fileOf 꼴) */
  const pick = (a: StepApp, name: string, bytes: Uint8Array): Promise<boolean> =>
    a.openFile(
      {
        name,
        size: bytes.length,
        type: '',
        lastModified: 0,
        arrayBuffer: async () => bytes.slice().buffer,
        slice: (s?: number, e?: number) => ({ arrayBuffer: async () => bytes.slice(s, e).buffer }),
      } as unknown as File,
      false,
    );
  /** 주소 줄 [검색 인자, 해시] */
  const bar = (): [string, string] => [location.search, location.hash];

  it.each(AFTER_PICK)('%s로 시작한 뒤 고르기로 다른 파일(b.stp)을 열면 주소 줄에서 앞 문서 인자를 뺀다', async (_label, start, first, after) => {
    const { a, r, started } = launch(start);
    await started;
    await settle();
    const s = new URL(start, location.href);
    expect([a.doc?.name ?? null, bar()]).toEqual([first, [s.search, s.hash]]);
    expect(await pick(a, 'b.stp', SAMPLE)).toBe(true);
    await settle();
    expect([a.doc?.name, bar(), uncaught]).toEqual(['b.stp', after, []]);
    r.remove();
  });

  it('다른 사이트 ?open=을 확인하고 연 뒤 「주소로 열기」로 다른 주소(c.stp)를 열면 주소 줄에서 ?open=A를 뺀다(넣은 주소를 담지는 않음)', async () => {
    const { a, r, started } = launch(`/?open=${encodeURIComponent(A_CROSS)}#keep`);
    await vi.waitFor(() => expect(dialog()).not.toBeNull(), { timeout: 5_000, interval: 10 });
    [...dialog()!.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === '열기')!.click();
    await started;
    await settle();
    expect([a.doc?.name, a.doc?.link, bar()]).toEqual(['a.stp', A_CROSS, [`?open=${encodeURIComponent(A_CROSS)}`, '#keep']]);
    expect(await a.openUrl(C_CROSS)).toBe(true);
    await settle();
    expect([a.doc?.name, a.doc?.link, bar(), fetched.at(-1), uncaught]).toEqual(['c.stp', C_CROSS, ['', '#keep'], C_CROSS, []]);
    r.remove();
  });

  it('대조(그대로): ?open=A#view=로 연 A가 보이는 동안과 같은 주소를 다시 열 때 주소 줄 그대로(검색 인자·보기 해시)', async () => {
    const { a, r, started } = launch(`/?open=${encodeURIComponent(A_SAME)}#${VIEW}`);
    await started;
    await settle();
    const kept: [string, string] = [`?open=${encodeURIComponent(A_SAME)}`, `#${VIEW}`];
    expect([a.doc?.name, bar()]).toEqual(['a.stp', kept]);
    expect(await a.openUrl(A_SAME)).toBe(true);
    await settle();
    expect([a.doc?.name, bar(), uncaught]).toEqual(['a.stp', kept, []]);
    r.remove();
  });

  it('대조(그대로): ?open=A로 A를 연 뒤 다른 파일 열기가 실패하면(STEP 아닌 글) A가 남고 주소 줄 ?open=A 그대로', async () => {
    const { a, r, started } = launch(`/?open=${encodeURIComponent(A_SAME)}`);
    await started;
    await settle();
    expect(await pick(a, 'bad.stp', new TextEncoder().encode('이것은 STEP 파일이 아닙니다'))).toBe(false);
    await settle();
    expect([a.doc?.name, bar(), uncaught]).toEqual(['a.stp', [`?open=${encodeURIComponent(A_SAME)}`, ''], []]);
    r.remove();
  });

  it('대조(그대로): ?sample로 연 예제에서 예제를 다시 열면 ?sample 그대로', async () => {
    const { a, r, started } = launch('/?sample');
    await started;
    await settle();
    await a.openSample();
    await settle();
    expect([a.doc?.name, bar(), uncaught]).toEqual([SAMPLE_NAME, ['?sample', ''], []]);
    r.remove();
  });
});
