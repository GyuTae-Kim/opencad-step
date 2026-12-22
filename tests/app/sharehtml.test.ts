// @vitest-environment jsdom
/**
 * 공유용 HTML로 저장(OpenCAD 유입 ④-2 — 공용 모듈 opencad-site-kit/share-html)과 규격 부품 CAD 쪽 STEP 받기 통계.
 * - 1부 소스·사전: 앱의 한도(SHARE_LIMIT)가 공용 모듈 한도(SHARE_HTML_MAX_BYTES)와 같고, 새 원문(메뉴 이름·말풍선 안내·저장 알림·까닭 글 둘·조각 받기 실패)이 사전 넷에 한글 없이 있다.
 * - 2부 실제 앱(StepApp — jsdom, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로 — openurl 꼴): 연 문서가 없으면 내보내기 메뉴에 「공유용 HTML로 저장」이 없고,
 *   예제·고른 파일·주소로 연 파일 모두 그 원본 바이트를 그대로 품은 `<원본 이름>.html`(text/html)을 건네며 방문 통계 내보내기 html을 한 번 센다.
 *   빈 파일·200 MB 넘는 파일은 그 까닭 글(오류 알림), 그때는 건네지도 세지도 않는다.
 * - 3부 규격 부품 CAD 쪽: 「STEP 받기」는 step, 「DXF 받기」는 dxf로 세고, 「3D 뷰어에서 보기」는 세지 않는다.
 * 방문 통계(trackExport)는 공용 모듈을 이 파일에서만 대역으로 바꿔 부름을 센다(vi.mock — 다른 내보내기는 원래 것).
 * jsdom 둘레: Blob.arrayBuffer가 없어 이 파일 동안만 FileReader로 채우고(bfcache274 꼴), jsdom Blob에는 stream이 없어 압축(CompressionStream)을 끈다 —
 * 공용 모듈이 압축 없이(identity) 품으므로 base64를 풀면 원본 바이트. ci-guard 5·13·18번은 openurl과 같다.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { catalogs } from '../../site/i18n.mjs';
import { renderPartsPage } from '../../tools/parts-page.mjs';
import { partsData } from '../../site/parts.mjs';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { SAMPLE_NAME } from '../../src/app/files';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { errorText, type ParseOptions } from '../../src/app/protocol';
import { sampleStepBytes, sampleStepText } from '../../src/app/sample';
import { mountStandardParts } from '../../src/parts/page';
import { SHARE_HTML_MAX_BYTES } from 'opencad-site-kit/share-html';
import { cube, StepText } from '../stepText';
import { fake2d, fakeGL } from './fakeview';

const counted = vi.hoisted(() => [] as string[]);
vi.mock('opencad-site-kit/analytics', async (original) => ({
  ...(await original<typeof import('opencad-site-kit/analytics')>()),
  trackExport: (format: string) => void counted.push(format),
}));

const ROOT = join(__dirname, '../..');
const LANGS = ['en', 'ja', 'zh-CN', 'de'] as const;
const LABEL = '공유용 HTML로 저장';
const HINT = '받는 사람이 설치 없이 브라우저에서 바로 보는 HTML 파일 하나로 저장합니다. 보기 화면은 인터넷에서 OpenCAD 앱을 불러옵니다. 파일이 그대로 들어가므로 받는 사람이 원본 파일도 꺼낼 수 있습니다.';
const SAVED = '공유용 HTML로 저장했습니다. 받는 사람이 원본 파일도 꺼낼 수 있습니다.';
const EMPTY = '빈 파일은 공유용 HTML로 만들 수 없습니다.';
const TOO_LARGE = '200 MB보다 큰 파일은 공유용 HTML로 만들 수 없습니다.';

// ───────────────────────── 1부 소스·사전 ─────────────────────────

describe('공유용 HTML 1부: 한도·사전', () => {
  it('앱 한도(SHARE_LIMIT)는 공용 모듈 한도와 같고, 새 원문 여섯은 사전 넷에 한글 없이 있다', () => {
    const app = readFileSync(join(ROOT, 'src/app/app.ts'), 'utf8');
    const m = /\nconst SHARE_LIMIT = (\d+) \* (\d+) \* (\d+);/.exec(app);
    expect(m && Number(m[1]) * Number(m[2]) * Number(m[3])).toBe(SHARE_HTML_MAX_BYTES);
    expect(app).toContain(`const SHARE_HINT = '${HINT}';`);
    const miss: string[] = [];
    for (const lang of LANGS)
      for (const k of [LABEL, HINT, SAVED, EMPTY, TOO_LARGE, '공유용 HTML 기능을 받지 못했습니다.']) {
        const v = catalogs[lang]![k];
        if (typeof v !== 'string' || !v.trim() || /[가-힣]/.test(v)) miss.push(`${lang}: ${k}`);
      }
    expect(miss).toEqual([]);
  });
});

// ───────────────────────── 2부 실제 앱 ─────────────────────────

const SAMPLE = new TextEncoder().encode(sampleStepText());
type Signal = AbortSignal | undefined;
/** 가짜 fetch(주소로 열기) — 예제 바이트 */
function fakeFetch(input: unknown, init?: { signal?: Signal }): Promise<unknown> {
  void input;
  void init;
  return Promise.resolve({
    ok: true,
    status: 200,
    url: '',
    headers: { get: (k: string) => (k === 'content-length' ? String(SAMPLE.length) : null) },
    body: new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(SAMPLE.slice());
        c.close();
      },
    }),
  });
}

/** 해석 워커 대신(화면 쪽 — openurl 꼴: 같은 해석 함수) */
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

/** 글로 읽기(jsdom Blob에는 text가 없다) */
const textOf = (b: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(fr.result as string);
    fr.onerror = () => reject(fr.error);
    fr.readAsText(b);
  });
/** 공유용 HTML이 품은 파일(이름·인코딩·바이트) */
async function packed(b: Blob): Promise<{ name: string | undefined; encoding: string | undefined; size: string | undefined; bytes: Uint8Array }> {
  const doc = new DOMParser().parseFromString(await textOf(b), 'text/html');
  const box = doc.getElementById('opencad-file')!;
  return { name: box.dataset.name, encoding: box.dataset.encoding, size: box.dataset.size, bytes: new Uint8Array(Buffer.from(box.textContent!.trim(), 'base64')) };
}

describe('공유용 HTML 2부 실제 앱: 메뉴 자리·이름·원본 바이트·까닭 글·통계', () => {
  const saved = {
    href: location.href,
    worker: g.Worker,
    fetch: g.fetch,
    cs: g.CompressionStream,
    getContext: HTMLCanvasElement.prototype.getContext,
    rect: Element.prototype.getBoundingClientRect,
    ro: g.ResizeObserver,
    mm: g.matchMedia,
    arrayBuffer: Object.getOwnPropertyDescriptor(Blob.prototype, 'arrayBuffer'),
    create: URL.createObjectURL,
    revoke: URL.revokeObjectURL,
    click: HTMLAnchorElement.prototype.click,
  };
  const uncaught: string[] = [];
  const onRejection = (r: unknown): void => void uncaught.push(`unhandledRejection: ${errorText(r)}`);
  /** 건넨 파일 [이름, Blob] */
  const delivered: [string, Blob][] = [];
  const urls = new Map<string, Blob>();
  let root: HTMLElement;
  let app: StepApp;

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(openurl과 같은 목록 + 공유 모듈)
    await import('opencad-viewer3d/mergegl');
    await import('opencad-viewer3d/pickpreview');
    await import('../../src/app/viewerkit');
    await import('../../src/app/tangent');
    await import('../../src/app/export');
    await import('../../src/app/selink');
    await import('../../src/app/explodebar');
    await import('../../src/app/sample');
    await import('../../src/facesurf');
    await import('opencad-site-kit/share-html');
    process.on('unhandledRejection', onRejection);
    g.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
    g.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
    g.Worker = FakeWorker;
    g.fetch = fakeFetch;
    // jsdom Blob에는 stream이 없다 — 공용 모듈이 압축하지 않게(identity)
    g.CompressionStream = undefined;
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
    // 앱 deliver의 내려받기(숨은 링크 + 임시 주소)를 가로챈다
    let n = 0;
    URL.createObjectURL = (b: Blob): string => {
      const u = `blob:share-${++n}`;
      urls.set(u, b);
      return u;
    };
    URL.revokeObjectURL = (u: string): void => void urls.delete(u);
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement): void {
      const b = urls.get(this.getAttribute('href') ?? '');
      if (b && this.hasAttribute('download')) delivered.push([this.getAttribute('download')!, b]);
    };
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
    history.replaceState(null, '', '/');
    root = document.createElement('div');
    document.body.append(root);
    app = new StepApp(root);
    await app.start();
  });

  afterAll(() => {
    closeMenu();
    closeDialog();
    root.remove();
    process.off('unhandledRejection', onRejection);
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
    g.fetch = saved.fetch;
    g.CompressionStream = saved.cs;
    if (!saved.arrayBuffer) Reflect.deleteProperty(Blob.prototype, 'arrayBuffer');
    URL.createObjectURL = saved.create;
    URL.revokeObjectURL = saved.revoke;
    HTMLAnchorElement.prototype.click = saved.click;
    history.replaceState(null, '', saved.href);
  });

  beforeEach(() => {
    delivered.length = 0;
    counted.length = 0;
    // 앞 시험의 알림을 걷는다(같은 글 알림이 남아 있으면 기다림이 먼저 풀린다)
    for (const x of [...root.querySelectorAll<HTMLButtonElement>('.toasts button.icon-btn[aria-label="알림 닫기"]')]) x.click();
  });

  const item = () => app.exportItems().find((i) => i.label === LABEL);
  /** 알림 [갈래, 글] 가운데 마지막 */
  const lastToast = (): [string, string] | undefined =>
    [...root.querySelectorAll<HTMLElement>('.toasts > .toast')]
      .map((t): [string, string] => [t.classList.contains('error') ? 'error' : t.classList.contains('warn') ? 'warn' : 'info', t.querySelector(':scope > span')?.textContent ?? ''])
      .at(-1);
  /** 메뉴 항목을 누르고 새 알림이 뜰 때까지(그 글) */
  async function save(want: string): Promise<void> {
    const before = root.querySelectorAll('.toasts > .toast').length;
    item()!.run();
    await vi.waitFor(() => expect(root.querySelectorAll('.toasts > .toast').length).toBeGreaterThan(before), { timeout: 5_000, interval: 10 });
    expect(lastToast()?.[1]).toBe(want);
  }

  it('연 문서가 없으면 내보내기 메뉴에 「공유용 HTML로 저장」이 없다', () => {
    expect([app.doc, item()]).toEqual([null, undefined]);
  });

  it('예제: 메뉴 끝 무리(구분선)에 말풍선 안내와 함께 — 예제 원본 바이트 그대로를 품은 opencad-sample.stp.html(text/html), 통계 html 한 번', async () => {
    await app.openSample();
    expect(app.doc?.name).toBe(SAMPLE_NAME);
    const it0 = item()!;
    expect([it0.title, it0.sep, app.exportItems().at(-1)?.label]).toEqual([HINT, true, LABEL]);
    await save(SAVED);
    expect(delivered.map(([n, b]) => [n, b.type])).toEqual([['opencad-sample.stp.html', 'text/html;charset=utf-8']]);
    const p = await packed(delivered[0]![1]);
    const want = sampleStepBytes();
    expect([p.name, p.encoding, p.size, p.bytes.length, Buffer.from(p.bytes).equals(Buffer.from(want))]).toEqual([SAMPLE_NAME, 'identity', String(want.length), want.length, true]);
    expect(counted).toEqual(['html']);
  });

  it('고른 파일: 그 File 바이트 그대로·이름 그대로(part.step.html)', async () => {
    const bytes = SAMPLE.slice();
    expect(await app.openFile(new File([bytes], 'part.step'))).toBe(true);
    await save(SAVED);
    const p = await packed(delivered[0]![1]);
    expect([delivered[0]![0], p.name, Buffer.from(p.bytes).equals(Buffer.from(bytes))]).toEqual(['part.step.html', 'part.step', true]);
    expect(counted).toEqual(['html']);
  });

  it('주소로 연 파일: 열 때 받은 바이트 그대로(받은 이름 그대로)', async () => {
    expect(await app.openUrl('/m/shared.stp')).toBe(true);
    await save(SAVED);
    const p = await packed(delivered[0]![1]);
    expect([delivered[0]![0], Buffer.from(p.bytes).equals(Buffer.from(SAMPLE))]).toEqual(['shared.stp.html', true]);
    expect(counted).toEqual(['html']);
  });

  it('553차 파일이 숨긴 형상(INVISIBILITY)이 있으면 그것도 원본에 들어 있다고 알린다 — 숨긴 것이 없는 파일(위 시험들)에는 말하지 않는다', async () => {
    const w = new StepText();
    const ctx = w.context();
    const c = [cube(w, 5), cube(w, 5, [20, 0, 0])];
    w.product('판', c.map((x) => x.solid), ctx);
    w.add('INVISIBILITY', `(#${w.color(c[1]!.solid, [1, 0, 0])})`);
    expect(await app.openFile(new File([w.bytes() as BlobPart], 'h.stp'))).toBe(true);
    await save(`${SAVED} 파일이 숨긴 형상(INVISIBILITY)도 들어 있어 받는 사람이 켜 볼 수 있습니다.`);
    expect(counted).toEqual(['html']);
  });

  it('빈 파일·200 MB 넘는 파일은 그 까닭 글(오류 알림) — 건네지도 세지도 않는다', async () => {
    const d = app.doc!;
    const keep = d.original;
    d.original = new Blob([]);
    await save(EMPTY);
    expect(lastToast()?.[0]).toBe('error');
    const big = new Blob(['x']);
    Object.defineProperty(big, 'size', { value: SHARE_HTML_MAX_BYTES + 1 });
    d.original = big;
    await save(TOO_LARGE);
    // 원본을 두지 않은 문서(200 MB 넘는 주소 파일 — load가 붙잡지 않음)도 같은 글
    d.original = undefined;
    await save(TOO_LARGE);
    expect(lastToast()?.[0]).toBe('error');
    d.original = keep;
    expect([delivered, counted, uncaught]).toEqual([[], [], []]);
  });
});

// ───────────────────────── 3부 규격 부품 CAD 쪽 ─────────────────────────

describe('공유용 HTML 3부 규격 부품 CAD 쪽: STEP 받기 통계', () => {
  it('「STEP 받기」는 step, 「DXF 받기」는 dxf로 세고, 「3D 뷰어에서 보기」는 세지 않는다', async () => {
    counted.length = 0;
    const html = renderPartsPage(readFileSync(join(ROOT, 'standard-parts/index.html'), 'utf8'), partsData);
    history.replaceState(null, '', '/opencad-step/standard-parts/');
    document.body.innerHTML = /<body>([\s\S]*)<\/body>/.exec(html)![1]!.replace(/<script\b[\s\S]*?<\/script>/g, '');
    const went: string[] = [];
    mountStandardParts(document.getElementById('app')!, { save: () => {}, remember: async () => 'id', go: (u) => void went.push(u) });
    (document.getElementById('sp-step') as HTMLButtonElement).click();
    (document.getElementById('sp-dxf') as HTMLButtonElement).click();
    (document.getElementById('sp-view') as HTMLButtonElement).click();
    await vi.waitFor(() => expect(went).toHaveLength(1), { timeout: 5_000, interval: 10 });
    expect(counted).toEqual(['step', 'dxf']);
    document.body.innerHTML = '';
  });
});
