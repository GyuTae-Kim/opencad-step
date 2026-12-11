// @vitest-environment jsdom
/**
 * 302차(재발 막기): 링크로 여는 길 견딤 — 남이 보낸 `?open=<주소>`·보기 링크(`#view=…`)·공유 받기가 만든 `?recent=`·`?share-error=`·`?sample`·언어 쪽 주소를
 * 손으로 고치거나(빈 값·잘림·깨진 퍼센트·숫자 칸에 NaN·Infinity·1e308), 받기가 끊기거나 넘겨지거나(redirect) 엉뚱한 것(HTML·0바이트)이 와도 (가) 앱이 알아듣는 한 줄
 * (사전 글 — 영어 원문 아님) 또는 그 칸만 버리고 나머지를 살린다(조용히 아무 일도 안 함·잡히지 않은 오류·NaN 카메라 0), (나) 받기 진행·「취소」·까닭 글, 다른 사이트로
 * 넘겨진 응답은 열지 않음, (다) 없는 `?recent=`는 알림과 시작 화면, (라) 한 번 쓰는 인자는 읽은 뒤 주소에서 지운다(리드가 적어 둔 기준 — README 개발 절 302차 문단).
 * 258차(address258)가 같은 자리를 감사해 「깨진 보기 링크·빈 ?open=은 조용히」로 정한 것을 302차 기준(조용히 아무 일도 안 함 = 어김)으로 바꾼다.
 * - 1부 순수 함수: parseStartQuery·withoutOnceParams·decodeViewLink를 표 하나로(경우마다 기대 값 — 어긴 것 목록 전체를 메시지로).
 * - 2부 실제 앱(StepApp — jsdom, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로 — address258 꼴): 주소를 그 꼴로 두고 앱을 세워(start가 주소를 읽는다)
 *   가짜 fetch(상태·넘겨짐 res.url·느린·끊기는 몸통 — ReadableStream)로 화면 알림(갈래·글·수)·받은 주소·주소 막대(replaceState 뒤 location)·카메라 값 유한·
 *   잡히지 않은 거부·예외 0을 단언한다. 끝나면 가짜·주소를 모두 되돌린다(18번 — 시계는 공용 file-end-timers).
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 마감 안 DOM 조용함·vi.waitFor뿐.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { OPEN_REFUSED, parseStartQuery, withoutOnceParams } from '../../src/app/files';
import { isolateText } from '../../src/app/ftext';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { errorText, type ParseOptions } from '../../src/app/protocol';
import { sampleStepText } from '../../src/app/sample';
import { decodeViewLink } from '../../src/app/viewlink';
import { fake2d, fakeGL } from './fakeview';

const ROOT = join(__dirname, '../..');

/** 새 원문(302차 — 사전 넷에 있어야 한다) */
const OPEN_EMPTY = '?open 주소가 비어 있습니다.';
const NET = '주소에서 파일을 받지 못했습니다 — 인터넷 연결을 확인하십시오.';
const VIEW_BAD = '주소의 보기 링크를 읽지 못했습니다(잘렸거나 바뀐 링크).';
/** 이미 있는 원문 */
const OPEN_ERR = '?open 주소는 이 페이지와 같은 사이트의 파일만 열 수 있습니다.';
const SHARE_FAIL = '공유한 파일을 받지 못했습니다 — 파일 열기로 여십시오.';
const RECENT_GONE = '공유한 파일을 찾지 못했습니다.';
const APPLIED = '주소의 보기(카메라·단면·고른 것·분해)를 적용했습니다.';
const CANCELLED = '열기를 취소했습니다.';

// ───────────────────────── 1부 순수 함수 ─────────────────────────

describe('302차 1부 순수: 시작 물음·한 번 쓰는 인자 지우기·보기 링크(표 하나)', () => {
  it('parseStartQuery — 알아본 이름의 빈 값은 「없음」이 아니라 알림 거리(?open 빈 값은 까닭 글, 빈 ?recent=·?share-error=는 빈 글), 모르는 이름(대소문자 다름)은 건너뜀', () => {
    const page = 'https://example.test/app/';
    type Q = ReturnType<typeof parseStartQuery>;
    const q = (o: Partial<Q>): Q => ({ open: null, openSite: null, openPage: null, openError: null, sample: false, recent: null, shareError: null, ...o });
    const table: [search: string, want: Q][] = [
      ['', q({})],
      ['?open=', q({ openError: OPEN_EMPTY })],
      ['?open=%20%20', q({ openError: OPEN_EMPTY })],
      ['?open', q({ openError: OPEN_EMPTY })],
      ['?open=&sample', q({ openError: OPEN_EMPTY, sample: true })],
      ['?open=models/a.stp&open=b.stp', q({ open: 'https://example.test/app/models/a.stp' })],
      // 파일 주소로 열기(opencad-site-kit/open-url): http·https 밖은 그 까닭 글, 다른 사이트 https(// 꼴은 이 쪽 https)는 받아들이되 사이트 이름(받기 전 확인 창)
      ['?open=javascript:alert(1)', q({ openError: OPEN_REFUSED.scheme })],
      ['?open=%2F%2Fother.test%2Fa.stp', q({ open: 'https://other.test/a.stp', openSite: 'other.test', openPage: 'https://other.test/a.stp' })],
      ['?open=a%20b.stp', q({ open: 'https://example.test/app/a%20b.stp' })],
      ['?recent=', q({ recent: '' })],
      ['?recent', q({ recent: '' })],
      ['?share-error=', q({ shareError: '' })],
      ['?recent=a.stp%3A12&open=x.stp', q({ recent: 'a.stp:12', open: 'https://example.test/app/x.stp' })],
      ['?share-error=too-big', q({ shareError: 'too-big' })],
      ['?OPEN=a.stp&Sample&RECENT=x&Share-Error=store', q({})],
    ];
    const bad = table.map(([s, want]) => [s, parseStartQuery(s, page), want] as const).filter(([, got, want]) => JSON.stringify(got) !== JSON.stringify(want));
    expect(bad.map(([s, got, want]) => `${s} → ${JSON.stringify(got)} (기대 ${JSON.stringify(want)})`)).toEqual([]);
  });

  it('withoutOnceParams — 빈 값·두 번 나온 recent·share-error도 지우고 open·sample·해시는 남긴다', () => {
    const table: [href: string, want: string][] = [
      ['https://x.test/app/?recent=&share-error=', '/app/'],
      ['https://x.test/app/?recent=a&recent=b&open=m.stp#view=sel:0', '/app/?open=m.stp#view=sel:0'],
      ['https://x.test/app/?share-error=store&sample', '/app/?sample='],
      ['https://x.test/app/en/?recent=%E0%A4', '/app/en/'],
    ];
    const bad = table.map(([h, want]) => [h, withoutOnceParams(h), want]).filter(([, got, want]) => got !== want);
    expect(bad.map(([h, got, want]) => `${h} → ${got} (기대 ${want})`)).toEqual([]);
  });

  it('decodeViewLink — 칸 하나가 이상하면 그 칸만 버리고(나머지 그대로), 읽을 칸이 없으면 null(앱이 한 줄 알림 — 2부)', () => {
    const table: [hash: string, want: unknown][] = [
      ['#view=cam:1,2,3', null],
      ['#view=', null],
      ['#view=%E0%A4%A', null],
      ['#view=cam:NaN,0,0,100,0,0,p', null],
      ['#view=cam:0,0,0,-5,0,0,p', null],
      ['#view=cam:0,0,0,1e308,0,0,p', null],
      ['#view=cam:NaN,0,0,100,0,0,p;sec:0,0,1,5', { sec: { normal: [0, 0, 1], offset: 5 } }],
      ['#view=cam:1,2,3,50,0.5,-0.25;sel:x;exp:NaN;iso:1', { cam: { target: [1, 2, 3], distance: 50, yaw: 0.5, pitch: -0.25, projection: 'perspective' } }],
      ['#view=sel:0/1,0/;exp:1e308', { exp: { t: 1, mode: 'step' } }],
      ['#nothing', null],
    ];
    const bad = table.map(([h, want]) => [h, decodeViewLink(h), want] as const).filter(([, got, want]) => JSON.stringify(got) !== JSON.stringify(want));
    expect(bad.map(([h, got, want]) => `${h} → ${JSON.stringify(got)} (기대 ${JSON.stringify(want)})`)).toEqual([]);
  });

  it('새 원문 셋이 사전 넷(en·de·ja·zh-CN)에 있고 값은 한글이 없는 빈 글이 아닌 것(7·8번)', () => {
    const miss: string[] = [];
    for (const lang of ['en', 'de', 'ja', 'zh-CN']) {
      const dict = JSON.parse(readFileSync(join(ROOT, `site/locales/${lang}.json`), 'utf8')) as Record<string, string>;
      for (const k of [OPEN_EMPTY, NET, VIEW_BAD]) if (typeof dict[k] !== 'string' || !dict[k]!.trim() || /[가-힣]/.test(dict[k]!)) miss.push(`${lang}: ${k}`);
    }
    expect(miss).toEqual([]);
  });
});

// ───────────────────────── 2부 실제 앱 ─────────────────────────

const SAMPLE = new TextEncoder().encode(sampleStepText());
const LIMIT_MS = 5_000;
type Signal = AbortSignal | undefined;
/** 가짜 fetch가 받은 주소 */
const fetched: string[] = [];
/** 느린 몸통이 멈춰 기다리기 시작한 수(첫 조각을 넘긴 뒤) */
let holding = 0;
/** 몸통(조각을 차례로 — error면 그 자리에서 끊김, hold면 신호가 끊길 때까지 기다림 — 브라우저처럼 이미 끊긴 신호면 곧바로) */
function body(chunks: (Uint8Array | 'error' | 'hold')[], signal: Signal): ReadableStream<Uint8Array> {
  let i = 0;
  return new ReadableStream<Uint8Array>({
    pull(c) {
      const next = chunks[i++];
      const abort = (): void => c.error(new DOMException('The operation was aborted.', 'AbortError'));
      if (next === undefined) c.close();
      else if (next === 'error') c.error(new TypeError('network error'));
      else if (next === 'hold') {
        holding++;
        if (signal?.aborted) abort();
        else return new Promise<void>(() => signal?.addEventListener('abort', abort));
      } else c.enqueue(next);
      return undefined;
    },
  });
}
/** 응답 꼴(브라우저 Response의 쓰는 칸만) */
function res(status: number, chunks: (Uint8Array | 'error' | 'hold')[], signal: Signal, url?: string): unknown {
  const n = chunks.reduce((s, c) => s + (typeof c === 'string' ? 0 : c.length), 0);
  return { ok: status >= 200 && status < 300, status, url, redirected: !!url, headers: { get: (k: string) => (k === 'content-length' ? String(n) : null) }, body: body(chunks, signal) };
}
/**
 * 가짜 fetch — 주소 끝 이름으로: net 오프라인(TypeError), cut 도중 끊김, away 다른 출처로 넘겨짐(그쪽이 CORS를 엶), moved 같은 출처로 넘겨짐, page HTML 200,
 * empty 0바이트, missing 404, broken 500, slow 한 조각 뒤 멈춤(신호가 끊기면 AbortError), 그 밖에는 예제 바이트
 */
function fakeFetch(input: unknown, init?: { signal?: Signal }): Promise<unknown> {
  const url = String(input);
  fetched.push(url);
  const s = init?.signal;
  const name = new URL(url).pathname.split('/').pop();
  if (name === 'net.stp') return Promise.reject(new TypeError('Failed to fetch'));
  if (name === 'cut.stp') return Promise.resolve(res(200, [SAMPLE.slice(0, 200), 'error'], s));
  if (name === 'away.stp') return Promise.resolve(res(200, [SAMPLE.slice()], s, 'https://other.example/m/away.stp'));
  if (name === 'moved.stp') return Promise.resolve(res(200, [SAMPLE.slice()], s, `${location.origin}/m/real.stp`));
  if (name === 'page.stp') return Promise.resolve(res(200, [new TextEncoder().encode('<!doctype html><html><body>404</body></html>')], s));
  if (name === 'empty.stp') return Promise.resolve(res(200, [], s));
  if (name === 'missing.stp' || name === 'a.stp') return Promise.resolve(res(404, [], s));
  if (name === 'broken.stp') return Promise.resolve(res(500, [], s));
  if (name === 'slow.stp') return Promise.resolve(res(200, [SAMPLE.slice(0, 100), 'hold'], s));
  return Promise.resolve(res(200, [SAMPLE.slice()], s));
}

/** 해석 워커 대신(화면 쪽 — address258 꼴: 같은 해석 함수) */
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
          // 워커와 같은 글(parse.worker.ts errorText — 「Error: 」 머리 없음)
          (e: unknown) => this.onmessage?.({ data: { id: m.id, type: 'error', message: errorText(e) } }),
        );
      else if (m.type === 'surfaces') this.onmessage?.({ data: { id: m.id, type: 'surfaces', data: null } });
    }, 0);
  }
  terminate(): void {}
}

/** 앱 안쪽(시험에서만 읽는다) */
interface Inner {
  client: { busy: boolean };
  busyEl: HTMLElement;
  startError: HTMLElement;
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;

describe('302차 2부 실제 앱: 링크로 열기 — 알아듣는 한 줄·그 칸만 버림·받기 실패 까닭·한 번 쓰는 인자 지움', () => {
  const saved = {
    href: location.href,
    worker: g.Worker,
    fetch: g.fetch,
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
  /** 시험 끝에 떼는 앱 뿌리·<base> */
  const roots: HTMLElement[] = [];
  let base: HTMLBaseElement | null = null;

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(address258과 같은 목록)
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
    base?.remove();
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
    // 주소를 원래대로(같은 조각의 다른 파일에 새지 않게)
    history.replaceState(null, '', saved.href);
  });

  const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  /** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, address258과 같음) */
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
  /** 지금 떠 있는 알림 마디(뒤에 새로 뜬 것만 가를 때 — 알림 칸은 셋까지라 넘치면 오래된 것이 빠져 수로는 못 센다) */
  const shownOf = (r: HTMLElement): Set<Element> => new Set(r.querySelectorAll('.toasts > .toast'));
  /** [갈래, 글] — 그 앱 뿌리의 알림(skip에 든 것 빼고) */
  const toastList = (r: HTMLElement, skip?: Set<Element>): [string, string][] =>
    [...r.querySelectorAll<HTMLElement>('.toasts > .toast')].filter((t) => !skip?.has(t)).map((t) => [
      t.classList.contains('error') ? 'error' : t.classList.contains('warn') ? 'warn' : 'info',
      t.querySelector(':scope > span')?.textContent ?? '',
    ]);
  /** [loading, 덮개 숨음, 해석 기다림] — 다 끝난 앱 */
  const IDLE = [null, true, false];
  const idleOf = (a: StepApp): unknown[] => {
    const i = a as unknown as Inner;
    return [a.loading, i.busyEl.hidden, i.client.busy];
  };
  /** 열기 오류 알림 글(파일 이름은 방향 가둠 — 15번: 날 글자 대신 isolateText) */
  const openErr = (name: string, why: string): [string, string] => ['error', `${isolateText(name)}: 파일을 열지 못했습니다. ${why}`];
  /** 주소를 그 꼴로 두고 새 앱을 세워 시작(start가 주소를 읽는다) */
  async function startAt(url: string, beforeStart?: () => void): Promise<{ a: StepApp; r: HTMLElement }> {
    history.replaceState(null, '', url);
    beforeStart?.();
    const r = document.createElement('div');
    document.body.append(r);
    roots.push(r);
    const a = new StepApp(r);
    await a.start();
    await settle();
    return { a, r };
  }
  /** 해시만 바꾸고 hashchange(브라우저가 주소 막대·링크로 해시를 바꾼 꼴) */
  function go(hash: string): void {
    history.replaceState(history.state, '', hash);
    window.dispatchEvent(new Event('hashchange'));
  }

  it('(가)(라) 빈 ?open=은 「비어 있습니다」 오류 하나(받기 0), 빈 ?recent=·?share-error=는 이미 있는 알림 둘·주소에서 지움, ?recent=만 빈 값이면 ?sample은 남긴다', async () => {
    const wrong: string[] = [];
    const calls = fetched.length;
    const one = await startAt('/?open=');
    const i1 = one.a as unknown as Inner;
    const got1 = [toastList(one.r), fetched.length - calls, one.a.doc, idleOf(one.a), i1.startError.hidden, location.search];
    const want1 = [[['error', OPEN_EMPTY]], 0, null, IDLE, false, '?open='];
    if (JSON.stringify(got1) !== JSON.stringify(want1)) wrong.push(`?open= → ${JSON.stringify(got1)} (기대 ${JSON.stringify(want1)})`);
    one.r.remove();
    const two = await startAt('/?recent=&share-error=');
    const got2 = [toastList(two.r), two.a.doc, idleOf(two.a), location.search];
    const want2 = [[['warn', SHARE_FAIL], ['warn', RECENT_GONE]], null, IDLE, ''];
    if (JSON.stringify(got2) !== JSON.stringify(want2)) wrong.push(`?recent=&share-error= → ${JSON.stringify(got2)} (기대 ${JSON.stringify(want2)})`);
    two.r.remove();
    const three = await startAt('/?recent&sample');
    const got3 = [toastList(three.r).filter(([, t]) => t === RECENT_GONE).length, location.search];
    if (JSON.stringify(got3) !== JSON.stringify([1, '?sample='])) wrong.push(`?recent&sample → ${JSON.stringify(got3)} (기대 [1,"?sample="])`);
    three.r.remove();
    expect(wrong).toEqual([]);
    expect(uncaught).toEqual([]);
  });

  // 500차(NN/g 오류 메시지 「Concisely and precisely describe the issue」 — README 남은 일 302차 줄 「칸 일부만 버린 보기 링크에도 「적용했습니다」」):
  // 칸 하나라도 읽히는 링크도 버린 칸이 있으면 같은 자리에서 「일부를 읽지 못했습니다 … 읽은 칸만 적용합니다」 한 줄(전에는 경고 없음 — tests/app/remain500.test.ts)
  it('(가) 읽을 칸이 없는 보기 링크(잘림·깨진 퍼센트·빈 view=)는 시작·해시 바꿈마다 한 줄 경고, view가 없는 해시는 경고 없음, 칸 일부만 읽히는 링크는 일부 경고(500차)', async () => {
    const { r } = await startAt('/#view=cam:1,2,3');
    const seen: [string, string[]][] = [['시작 #view=cam:1,2,3', toastList(r).map(([k, t]) => `${k} ${t}`)]];
    for (const h of ['#view=%E0%A4%A', '#view=', '#nothing', '#view=cam:NaN,0,0,1,0,0,p;sec:0,0,1,5', '#view=cam:0,0,0,-1e308,0,0,p']) {
      const before = shownOf(r);
      go(h);
      await settle();
      seen.push([h, toastList(r, before).map(([k, t]) => `${k} ${t}`)]);
    }
    const w = `warn ${VIEW_BAD}`;
    expect(seen).toEqual([
      ['시작 #view=cam:1,2,3', [w]],
      ['#view=%E0%A4%A', [w]],
      ['#view=', [w]],
      ['#nothing', []],
      ['#view=cam:NaN,0,0,1,0,0,p;sec:0,0,1,5', ['warn 주소의 보기 링크 일부를 읽지 못했습니다(잘렸거나 바뀐 링크) — 읽은 칸만 적용합니다.']],
      ['#view=cam:0,0,0,-1e308,0,0,p', [w]],
    ]);
    r.remove();
    expect(uncaught).toEqual([]);
  });

  it('(가)(나) 받기 실패(오프라인 TypeError·도중 끊김)는 영어 원문 없이 「인터넷 연결」 글, 404·500·HTML·0바이트는 이미 있는 까닭 글 — 알림 하나씩·덮개 거둠·문서 없음', async () => {
    const wrong: string[] = [];
    const cases: [file: string, why: string][] = [
      ['net.stp', NET],
      ['cut.stp', NET],
      ['missing.stp', '주소에서 파일을 받지 못했습니다(HTTP 404).'],
      ['broken.stp', '주소에서 파일을 받지 못했습니다(HTTP 500).'],
      ['page.stp', 'STEP 파일이 아닙니다(ISO-10303-21 머리가 없습니다).'],
      ['empty.stp', '빈 파일입니다.'],
    ];
    for (const [file, why] of cases) {
      const calls = fetched.length;
      const { a, r } = await startAt(`/?open=${encodeURIComponent(`/m/${file}`)}`);
      const got = [toastList(r), fetched.slice(calls), a.doc, idleOf(a), /Failed to fetch|network error|TypeError/.test(r.textContent ?? '')];
      const want = [[openErr(file, why)], [`${location.origin}/m/${file}`], null, IDLE, false];
      if (JSON.stringify(got) !== JSON.stringify(want)) wrong.push(`${file} → ${JSON.stringify(got)} (기대 ${JSON.stringify(want)})`);
      r.remove();
    }
    expect(wrong).toEqual([]);
    expect(uncaught).toEqual([]);
  });

  it('(나) 다른 출처로 넘겨진(redirect) 응답은 열지 않고 「같은 사이트의 파일만」 오류 하나, 같은 출처로 넘겨진 것은 연다', async () => {
    const away = await startAt(`/?open=${encodeURIComponent('/m/away.stp')}`);
    const gotAway = [toastList(away.r), away.a.doc?.name ?? null, idleOf(away.a)];
    away.r.remove();
    const moved = await startAt(`/?open=${encodeURIComponent('/m/moved.stp')}`);
    const gotMoved = [toastList(moved.r).filter(([k]) => k === 'error'), moved.a.doc?.name ?? null, idleOf(moved.a)];
    moved.r.remove();
    // 352차(주소 열기 ①): 같은 출처로 넘겨진 문서 이름은 넘겨진 끝 주소의 이름(브라우저 내려받기 이름 꼴 — 전에는 준 주소 끝 moved.stp, response352)
    expect({ away: gotAway, moved: gotMoved }).toEqual({ away: [[openErr('away.stp', OPEN_ERR)], null, IDLE], moved: [[], 'real.stp', IDLE] });
    expect(uncaught).toEqual([]);
  });

  it('(나) 언어 쪽 주소(/en/ — <base href="../">)의 상대 ?open=은 앱 뿌리 기준으로 받는다(언어 폴더 기준이면 /en/models/a.stp)', async () => {
    const calls = fetched.length;
    const { r } = await startAt(`/en/?open=${encodeURIComponent('models/a.stp')}`, () => {
      base = document.createElement('base');
      base.href = '../';
      document.head.prepend(base);
    });
    base?.remove();
    base = null;
    expect([fetched.slice(calls), toastList(r)]).toEqual([[`${location.origin}/models/a.stp`], [openErr('a.stp', '주소에서 파일을 받지 못했습니다(HTTP 404).')]]);
    r.remove();
    expect(uncaught).toEqual([]);
  });

  it('(나) 느린 받기는 받은 양과 함께 덮개가 떠 있고 「취소」로 끊으면 받기를 그만두고(AbortError — 오류 알림 0) 취소 안내 하나', async () => {
    history.replaceState(null, '', '/');
    const r = document.createElement('div');
    document.body.append(r);
    roots.push(r);
    const a = new StepApp(r);
    const i = a as unknown as Inner;
    const held = holding;
    const p = a.openUrl(`${location.origin}/m/slow.stp`);
    // 첫 조각을 받고 몸통이 멈출 때까지(받은 양이 덮개에 — 248차 amount)
    await vi.waitFor(() => expect([holding > held, a.loading?.name, typeof a.loading?.amount, i.busyEl.hidden]).toEqual([true, 'slow.stp', 'string', false]), { timeout: LIMIT_MS, interval: 10 });
    a.cancel();
    expect(await p).toBe(false);
    await settle();
    expect([toastList(r), a.doc, idleOf(a)]).toEqual([[['info', CANCELLED]], null, IDLE]);
    r.remove();
    expect(uncaught).toEqual([]);
  });

  it('(가) 예제를 여는 링크의 보기 링크: 이상한 카메라 칸만 버리고 단면은 걸며, 열린 뒤 읽을 칸이 없는 링크는 경고만 — 카메라 값은 늘 유한·홈 보기 그대로', async () => {
    const { a, r } = await startAt('/?sample#view=cam:NaN,0,0,100,0,0,p;sec:0,0,1,5');
    await vi.waitFor(() => expect(toastList(r).some(([, t]) => t === APPLIED)).toBe(true), { timeout: LIMIT_MS, interval: 10 });
    const v = a.viewer!;
    const home = a.doc!.home!;
    const finite = (c: ReturnType<typeof v.getCamera>): boolean => [...c.target, c.distance, c.yaw, c.pitch].every(Number.isFinite);
    const seen: unknown[] = [['시작', v.getCamera(), !!v.section, finite(v.getCamera())]];
    for (const h of ['#view=cam:Infinity,1,2,3,4,5,o', '#view=cam:0,0,0,1e308,0,0,p', '#view=cam:1e308,0,0,100,0,0,o;sec:0,0,0,1']) {
      const before = shownOf(r);
      go(h);
      await settle();
      seen.push([h, v.getCamera(), toastList(r, before), finite(v.getCamera())]);
    }
    expect(seen).toEqual([
      ['시작', home, true, true],
      ['#view=cam:Infinity,1,2,3,4,5,o', home, [['warn', VIEW_BAD]], true],
      ['#view=cam:0,0,0,1e308,0,0,p', home, [['warn', VIEW_BAD]], true],
      ['#view=cam:1e308,0,0,100,0,0,o;sec:0,0,0,1', home, [['warn', VIEW_BAD]], true],
    ]);
    r.remove();
    expect(uncaught).toEqual([]);
  });
});
