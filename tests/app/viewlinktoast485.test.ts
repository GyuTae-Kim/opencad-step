// @vitest-environment jsdom
/**
 * 485차: 「보기 링크 복사」 알림은 링크가 지금 문서의 문서 인자(?open=·?sample — 484차 viewBase가 담음)를 담을 때 「파일은 담지 않으니」라 하지 않는다.
 * 전에는 주소로 열었거나(?open=) 예제(?sample)인 문서에서도 「…파일은 담지 않으니 받는 사람도 같은 파일을 여십시오」 — 링크가 그 파일을 담아 받는 사람의 앱이
 * 같은 파일을 받는데 글이 틀렸다(484차 다음 후보 ②). 이제 그때는 「…받는 사람이 누르면 이 앱에서 같은 파일을 열고 이 보기로 맞춥니다」.
 * - 진짜 앱(StepApp — jsdom, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로 — startparam484 틀): 가짜 fetch·클립보드.
 * - 대조(그대로): 로컬 파일로 연 문서·?open=으로 시작한 뒤 고르기로 연 다른 파일(링크에서 ?open을 뺌)은 옛 글, 클립보드 거절은 「주소 막대에 넣었습니다」.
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
function fakeFetch(_input: unknown, _init?: { signal?: Signal } & Record<string, unknown>): Promise<unknown> {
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
/** 옛 글(파일을 담지 않는 링크 — 맞음) */
const NO_FILE = '보기 링크를 복사했습니다(카메라·단면·고른 것·분해 — 파일은 담지 않으니 받는 사람도 같은 파일을 여십시오).';
/** 새 글(링크가 지금 문서의 ?open=·?sample을 담음) */
const WITH_FILE = '보기 링크를 복사했습니다(카메라·단면·고른 것·분해 — 받는 사람이 누르면 이 앱에서 같은 파일을 열고 이 보기로 맞춥니다).';
const TO_BAR = '클립보드를 쓸 수 없어 주소 막대에 보기 링크를 넣었습니다.';

/** [꼴, 시작 주소, 고르기로 b.stp를 연 뒤 복사하는지, 복사 때 문서, 복사한 링크의 검색 인자, 보기 링크 알림 글] */
const CASES: [label: string, start: string, pick: boolean, name: string, search: string, text: string][] = [
  ['로컬 파일(고르기)로 연 문서 — 링크가 파일을 담지 않음(대조, 그대로)', '/', true, 'b.stp', '', NO_FILE],
  ['같은 사이트 ?open=으로 연 문서 — 링크가 ?open을 담음', `/?open=${encodeURIComponent(A_SAME)}`, false, 'a.stp', `?open=${encodeURIComponent(A_SAME)}`, WITH_FILE],
  ['?sample로 연 예제 — 링크가 ?sample을 담음', '/?sample', false, SAMPLE_NAME, '?sample', WITH_FILE],
  ['?open=으로 시작한 뒤 고르기로 연 다른 파일 — 링크에서 ?open을 뺌(대조, 그대로)', `/?open=${encodeURIComponent(A_SAME)}`, true, 'b.stp', '', NO_FILE],
];

describe('485차 실제 앱: 보기 링크 알림은 링크가 지금 문서(?open·?sample)를 담으면 「파일은 담지 않으니」라 하지 않는다', () => {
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
  /** 참이면 클립보드 쓰기를 거절 */
  let refuse = false;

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
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: (t: string): Promise<void> => (refuse ? Promise.reject(new Error('NotAllowedError')) : (clip.push(t), Promise.resolve())) },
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
  /** 이 앱 알림 가운데 보기 링크 알림 글(알림 글 칸의 첫 조각) */
  const linkToasts = (r: HTMLElement): string[] =>
    [...r.querySelectorAll<HTMLElement>('.toasts > .toast > span')].map((s) => (s.firstElementChild ?? s).textContent ?? '').filter((t) => t.includes('보기 링크'));
  /** 보기 링크 복사 → [복사한 주소의 검색 인자, 보기 링크 알림 글] */
  async function copy(a: StepApp, r: HTMLElement): Promise<[string, string[]]> {
    const before = clip.length;
    await a.copyViewLink();
    return [clip.length > before ? new URL(clip.at(-1)!).search : '(복사 안 함)', linkToasts(r)];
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

  it.each(CASES)('%s', async (_label, start, pick, name, search, text) => {
    const { a, r, started } = launch(start);
    await started;
    await settle();
    if (pick) {
      expect(await pickB(a)).toBe(true);
      await settle();
    }
    expect([a.doc?.name, await copy(a, r), uncaught]).toEqual([name, [search, [text]], []]);
    r.remove();
  });

  it('다른 사이트 ?open=을 확인하고 연 문서 — 링크가 ?open을 담으니 새 글', async () => {
    const { a, r, started } = launch(`/?open=${encodeURIComponent(A_CROSS)}`);
    await vi.waitFor(() => expect(dialog()).not.toBeNull(), { timeout: 5_000, interval: 10 });
    [...dialog()!.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === '열기')!.click();
    await started;
    await settle();
    expect([a.doc?.name, await copy(a, r), uncaught]).toEqual(['a.stp', [`?open=${encodeURIComponent(A_CROSS)}`, [WITH_FILE]], []]);
    r.remove();
  });

  it('대조(그대로): ?open=으로 연 문서에서 클립보드가 거절하면 「주소 막대에 보기 링크를 넣었습니다」 — 주소 줄은 ?open을 담은 보기 링크', async () => {
    const { a, r, started } = launch(`/?open=${encodeURIComponent(A_SAME)}`);
    await started;
    await settle();
    refuse = true;
    try {
      expect([await copy(a, r), location.search, /(?:^#|&)view=/.test(location.hash), uncaught]).toEqual([
        ['(복사 안 함)', [TO_BAR]],
        `?open=${encodeURIComponent(A_SAME)}`,
        true,
        [],
      ]);
    } finally {
      refuse = false;
    }
    r.remove();
  });
});
