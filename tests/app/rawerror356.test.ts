// @vitest-environment jsdom
/**
 * 356차(오류 글의 날 원문 감사 — NC 345차와 같은 주제, 공통 기준 topic-nc345 — 재발 막기): 사용자에게 보이는 오류 글(오류 알림·시작 화면 오류 칸·간섭 줄·알림 칸)에
 * ② 내부 꼴(「[object Object]」·「undefined」·「null」·이름만 남은 「TypeError」·워커 사건 글 「Uncaught …」)이 새지 않고, ③ 알려진 까닭(끊긴 망 — 「Failed to fetch」·
 * Chrome 몸 끊김 「network error」)은 있는 글로, ④ 다른 화면 언어에서 틀이 깨지지 않으며(한국어 남음 0), ⑤ 알림 칸(role alert·status·aria-live)에도 내부 꼴 0.
 * 앞 차수 판단(336차 — plain336): 모르는 날 문장(브라우저·엔진 영어 예외 문구)은 진단에 쓰여 지우지 않고 lang="en" 마디 — 그대로(아래 「둠」 꼴이 지킨다).
 * 고침(protocol.ts 한 곳): errorText가 내부 꼴이면 빈 글(값은 console.warn에만) → 열기 글은 friendlyError의 있는 글 「알 수 없는 오류로 파일을 열지 못했습니다.」,
 * 단계를 가리지 않는 글(failReason — 그림 저장·내보내기·간섭)은 있는 낱말 「모름」. 새 원문 0·새 듣개 0.
 * - 1부 순수 함수: 내부 꼴 12가지 → 빈 글·있는 글·콘솔에 값, 모르는 날 문장·한국어 글은 그대로, 쓰는 글이 사전 넷에 모두 있다.
 * - 2부 실제 앱(StepApp — jsdom, 실제 코어·가짜 WebGL2, 해석·검사는 가짜 Worker, 번역층은 main.ts 차례): 한국어·영어 화면에서 열기(앞부분·몸 읽기·해석 응답·워커 사건)·
 *   간섭(워커 만들기·응답·사건)·그림 저장·내보내기에 내부 꼴을 던지고 끊긴 망 둘을 흉내 — 화면 글·알림 칸(어긴 것 목록 전체를 메시지로). 파일 픽스처 0.
 * ci-guard 5번: 앱이 기다리지 않고 받는 조각·사전은 beforeAll에서 먼저. 13번: 기다림은 마감 안 조건·DOM 조용함. 18·19번: 파일 끝에 전역·가짜를 되돌리고
 * 앱 시계는 setupFiles(tests/file-end-timers.ts)가 비운다. 15번: 방향 가둠 글자는 String.fromCharCode로.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { catalogs } from '../../site/i18n.mjs';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { errorText, failReason, friendlyError, type ParseOptions } from '../../src/app/protocol';
import { sampleStepText } from '../../src/app/sample';
import { fake2d, fakeGL } from './fakeview';

const CAT = catalogs as unknown as Record<string, Record<string, string>>;
const LANGS = ['en', 'ja', 'zh-CN', 'de'] as const;
/** 쓰는 있는 글(사전 넷에 모두 있어야 — 새 원문 0) */
const OPEN_UNKNOWN = '알 수 없는 오류로 파일을 열지 못했습니다.';
const UNKNOWN = '모름';
const IMAGE_FAIL = '그림을 저장하지 못했습니다: {0}';
const EXPORT_FAIL = '파일로 내보내지 못했습니다: {0}';
const CHECK_FAIL = '검사하지 못했습니다:';
const NET = '주소에서 파일을 받지 못했습니다 — 인터넷 연결을 확인하십시오.';
/** 방향 가둠 글자(FSI·PDI 등 U+2066~2069)를 뺀다 */
const ISO = new RegExp(`[${String.fromCharCode(0x2066)}-${String.fromCharCode(0x2069)}]`, 'g');
const tidy = (s: string | null | undefined): string => (s ?? '').replace(ISO, '').replace(/\s+/g, ' ').trim();
/** 보이는 글에 새면 안 되는 내부 꼴 */
const LEAK = /\[object \w*\]|\bundefined\b|\bnull\b|[Uu]ncaught|\b(?:[A-Z][A-Za-z]*)?(?:Error|Exception)\b/;
/** 어긴 것 목록을 한 번에(비어야 통과) */
const none = (bad: string[]): void => expect(bad, `어긴 것 ${bad.length}:\n${bad.join('\n')}`).toEqual([]);

// ───────────────────────── 1부 순수 함수 ─────────────────────────

/** 내부 꼴(값을 알 수 없는 오류 값·글) */
const INTERNAL: [id: string, value: unknown][] = [
  ['빈 객체', {}],
  ['undefined', undefined],
  ['null', null],
  ['빈 글', ''],
  ['이름만 Error', new Error('')],
  ['이름만 TypeError', new TypeError('')],
  ['이름만 DOMException', new DOMException('', 'NotFoundError')],
  ['사건 객체', new Event('error')],
  ['워커 사건 글(Chrome)', 'Uncaught [object Object]'],
  ['워커 사건 글 undefined', 'Uncaught undefined'],
  ['워커 사건 글(Firefox)', 'uncaught exception: [object Object]'],
  ['워커 사건 글 이름만', 'Uncaught Error'],
];
const NOT_FOUND = 'A requested file or directory could not be found at the time an operation was processed.';
/** 내부 꼴이 아닌 것(모르는 날 문장 — 336차 lang="en"로 둠, 알려진 까닭 원문, 한국어 글) */
const KEPT: unknown[] = [
  new TypeError('Failed to fetch'),
  "Cannot read properties of undefined (reading 'faces')",
  new DOMException(NOT_FOUND, 'NotFoundError'),
  'network error',
  'undefined is not a function',
  '그림을 만들지 못했습니다(3200×2400)',
];
/** 356차 전 errorText 꼴(내부 꼴이 아니면 그대로여야) */
const before = (e: unknown): string => (e instanceof Error ? e.message || e.name : String(e));

describe('356차 1부 순수 함수: 내부 꼴은 빈 글 + 있는 글, 값은 콘솔에만', () => {
  it('errorText: 내부 꼴 12가지는 빈 글(값은 console.warn 그대로), 열기 글은 「알 수 없는 오류로…」, failReason은 「모름」 — 그 밖은 그대로·콘솔 0', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const bad: string[] = [];
      INTERNAL.forEach(([id, v]) => {
        const n = warn.mock.calls.length;
        const t = errorText(v);
        if (t !== '') bad.push(`${id}: errorText ${JSON.stringify(t)}(빈 글이어야)`);
        if (warn.mock.calls.length !== n + 1 || warn.mock.calls[n]?.[0] !== v) bad.push(`${id}: 값이 console.warn에 그대로 남지 않음`);
        if (failReason(v) !== UNKNOWN) bad.push(`${id}: failReason ${JSON.stringify(failReason(v))}`);
        if (friendlyError(errorText(v)) !== OPEN_UNKNOWN) bad.push(`${id}: friendlyError ${JSON.stringify(friendlyError(errorText(v)))}`);
      });
      const n = warn.mock.calls.length;
      KEPT.forEach((v) => {
        if (errorText(v) !== before(v)) bad.push(`그대로여야: ${JSON.stringify(before(v))} → ${JSON.stringify(errorText(v))}`);
        if (failReason(v) !== errorText(v)) bad.push(`failReason도 그대로여야: ${JSON.stringify(before(v))}`);
      });
      if (warn.mock.calls.length !== n) bad.push(`내부 꼴이 아닌 것에 콘솔 ${warn.mock.calls.length - n}번`);
      none(bad);
    } finally {
      warn.mockRestore();
    }
  });

  it('쓰는 글(열기 모름·모름·틀 셋·끊긴 망)은 사전 넷에 모두 있다 — 새 원문 0', () => {
    const bad: string[] = [];
    for (const lang of LANGS) for (const k of [OPEN_UNKNOWN, UNKNOWN, IMAGE_FAIL, EXPORT_FAIL, CHECK_FAIL, NET]) if (!CAT[lang]?.[k]) bad.push(`${lang}: 「${k}」 없음`);
    none(bad);
  });
});

// ───────────────────────── 2부 실제 앱 ─────────────────────────

const SAMPLE = new TextEncoder().encode(sampleStepText());
/** 가짜 워커가 할 일(있는 열쇠만 — 값이 undefined인 것도 던진다) */
const plan: { parse?: unknown; parseEvent?: string; check?: unknown; checkEvent?: string; checkMake?: unknown } = {};
const clearPlan = (): void => {
  for (const k of Object.keys(plan)) Reflect.deleteProperty(plan, k);
};

/** 해석·검사 워커 대신: 계획이 있으면 그 꼴로 실패(워커 본문과 같은 글 만들기), 없으면 같은 해석 함수(plain336 꼴) */
class FakeWorker {
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  terminated = false;
  readonly check: boolean;
  constructor(_url: unknown, opts?: { name?: string }) {
    this.check = !!opts?.name?.includes('check');
    // 간섭 검사 워커를 만들지 못함(app.ts runInterference의 new Worker)
    if (this.check && 'checkMake' in plan) throw plan.checkMake;
  }
  postMessage(m: { id: number; type: string; name?: string; bytes?: ArrayBuffer; options?: ParseOptions }): void {
    const say = (data: unknown): void => void (!this.terminated && this.onmessage?.({ data }));
    const later = (f: () => void): void => void setTimeout(f, 0);
    const crash = (message: string): void => later(() => void (!this.terminated && this.onerror?.({ message, preventDefault() {} })));
    if (this.check) {
      if ('checkEvent' in plan) return crash(plan.checkEvent!);
      // check.worker.ts 꼴: 던진 값 → e.message 또는 String(e)
      const e = plan.check;
      return later(() => say({ id: m.id, type: 'error', message: e instanceof Error ? e.message : String(e) }));
    }
    if (m.type === 'parse') {
      if ('parseEvent' in plan) return crash(plan.parseEvent!);
      // parse.worker.ts 꼴: 던진 값 → errorText
      if ('parse' in plan) {
        const e = plan.parse;
        return later(() => say({ id: m.id, type: 'error', message: errorText(e) }));
      }
      return later(
        () =>
          void parseStepFile(m.name!, m.bytes!, () => {}, m.options).then(
            (result) => {
              packSceneNormals(result.scene);
              say({ id: m.id, type: 'done', result });
            },
            (e: unknown) => say({ id: m.id, type: 'error', message: errorText(e) }),
          ),
      );
    }
    if (m.type === 'surfaces') return later(() => say({ id: m.id, type: 'surfaces', data: null }));
    if (m.type === 'props') later(() => say({ id: m.id, type: 'props', results: [], done: 0, total: 0, finished: true, timedOut: 0, ms: 0 }));
  }
  terminate(): void {
    this.terminated = true;
  }
}

/** 앱이 쓰는 꼴만 가진 로컬 파일(lowmem267 꼴). head·body가 있으면 앞부분·몸 읽기가 그 값을 던진다 */
function fileOf(name: string, fail: { head?: unknown; body?: unknown } = {}): File {
  return {
    name,
    size: SAMPLE.length,
    type: '',
    lastModified: 0,
    arrayBuffer: async () => {
      if ('body' in fail) throw fail.body;
      return SAMPLE.slice().buffer;
    },
    slice: (s?: number, e?: number) => ({
      arrayBuffer: async () => {
        if ('head' in fail) throw fail.head;
        return SAMPLE.slice(s, e).buffer;
      },
    }),
  } as unknown as File;
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
/** 그림 두 번 뒤 DOM이 30 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번) */
async function settle(): Promise<void> {
  await frame();
  await frame();
  let last = Date.now();
  const end = last + 15_000;
  const mo = new MutationObserver(() => (last = Date.now()));
  mo.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  try {
    while (Date.now() - last < 30 && Date.now() < end) await sleep(5);
  } finally {
    mo.disconnect();
  }
  if (Date.now() - last < 30) throw new Error('기다림 끝: DOM이 조용해지지 않음');
}

describe('356차 2부 실제 앱: 오류 알림·시작 화면 칸·간섭 줄·알림 칸에 내부 꼴 0, 끊긴 망은 있는 글(한국어·영어 화면)', () => {
  let root: HTMLElement;
  let app: StepApp;
  let unlocalize: (() => void) | null = null;
  let warn: ReturnType<typeof vi.spyOn> | null = null;
  const saved = {
    worker: g.Worker,
    fetch: g.fetch,
    getContext: HTMLCanvasElement.prototype.getContext,
    rect: Element.prototype.getBoundingClientRect,
    ro: g.ResizeObserver,
    mm: g.matchMedia,
    create: Object.getOwnPropertyDescriptor(URL, 'createObjectURL'),
    revoke: Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL'),
  };
  /** 임시 주소: on이면 value를 던진다 */
  const urls = { on: false, value: undefined as unknown };
  const uncaught: string[] = [];
  const onRejection = (r: unknown): void => void uncaught.push(`unhandledRejection: ${String(r)}`);
  const onException = (e: unknown): void => void uncaught.push(`uncaughtException: ${String(e)}`);

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각·언어 메뉴가 받는 사전을 먼저(plain336과 같은 목록)
    await import('opencad-viewer3d/mergegl');
    await import('opencad-viewer3d/pickpreview');
    await import('../../src/app/viewerkit');
    await import('../../src/app/tangent');
    await import('../../src/app/export');
    await import('../../src/app/selink');
    await import('../../src/app/explodebar');
    await import('../../src/facesurf');
    await Promise.all([import('../../site/locales/en.json'), import('../../site/locales/ja.json'), import('../../site/locales/zh-CN.json'), import('../../site/locales/de.json')]);
    warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    process.on('unhandledRejection', onRejection);
    process.on('uncaughtException', onException);
    g.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
    g.matchMedia = (media: string) => ({ media, matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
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
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      writable: true,
      value(): string {
        if (urls.on) throw urls.value;
        return 'blob:fake';
      },
    });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, writable: true, value: () => undefined });
    history.replaceState(null, '', '/');
    // main.ts와 같은 차례: 앱 → 번역층 → start
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    unlocalize = await installLocalization(root);
    await app.start();
    await settle();
  }, 20_000);

  afterAll(() => {
    clearPlan();
    closeMenu();
    closeDialog();
    unlocalize?.();
    root?.remove();
    document.body.replaceChildren();
    history.replaceState(null, '', '/');
    document.documentElement.lang = 'ko';
    process.off('unhandledRejection', onRejection);
    process.off('uncaughtException', onException);
    warn?.mockRestore();
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
    g.fetch = saved.fetch;
    const put = (o: object, k: string, d: PropertyDescriptor | undefined): void => void (d ? Object.defineProperty(o, k, d) : Reflect.deleteProperty(o, k));
    put(URL, 'createObjectURL', saved.create);
    put(URL, 'revokeObjectURL', saved.revoke);
  });

  /** 그 화면 언어의 글(한국어는 원문) */
  const T = (lang: string, ko: string): string => (lang === 'ko' ? ko : CAT[lang]![ko]!);
  const fill = (lang: string, key: string, v: string): string => T(lang, key).replace('{0}', v);
  /** 이미 본 오류 알림(새 알림만 고른다 — 알림 칸은 셋까지 남는다) */
  const seen = new Set<Element>();
  function freshToast(): Element | undefined {
    const all = [...root.querySelectorAll('.toasts .toast.error')];
    const fresh = all.filter((t) => !seen.has(t));
    for (const t of all) seen.add(t);
    return fresh.at(-1);
  }
  /** 간섭 줄(제품 탭) */
  const checkLine = (lang: string): Element | undefined => [...root.querySelectorAll('.hint')].find((p) => tidy(p.textContent).startsWith(T(lang, CHECK_FAIL)));
  /** 알림 칸(role alert·status·aria-live) 글 모두 */
  const liveText = (): string => tidy([...document.querySelectorAll('[role=alert], [role=status], [aria-live]')].map((x) => x.textContent).join(' '));

  /** 한 칸 감사: 칸이 있고, 내부 꼴 0, 있는 글 want, 한국어 아닌 화면에 한국어 0 */
  function audit(where: string, lang: string, el: Element | null | undefined, want: string): string[] {
    const text = el ? tidy(el.matches('.toast') ? el.querySelector(':scope > span')?.textContent : el.textContent) : '';
    if (!el || !text) return [`${where}: 칸이 없음(알림·줄 없이 조용히 끝남)`];
    const bad: string[] = [];
    if (LEAK.test(text)) bad.push(`${where}: 내부 꼴이 보임(②) — ${JSON.stringify(text)}`);
    if (!text.includes(want)) bad.push(`${where}: 있는 글 ${JSON.stringify(want)}이 없음 — ${JSON.stringify(text)}`);
    if (lang !== 'ko' && /[가-힣]/.test(text)) bad.push(`${where}: ${lang} 화면에 한국어가 남음(④) — ${JSON.stringify(text)}`);
    return bad;
  }

  type Case = { id: string; known?: boolean; doc: boolean; check?: boolean; want: (lang: string) => string; run: () => Promise<unknown> };
  const open = (f: File): Promise<boolean> => app.openFile(f);
  const interference = async (): Promise<void> => {
    app.runInterference();
    await vi.waitFor(
      () => {
        if (app.doc?.interference?.running !== false) throw new Error('검사 중에 남음');
      },
      { timeout: 5_000, interval: 10 },
    );
  };
  const viewerThrows = async (v: unknown, f: () => Promise<void>): Promise<void> => {
    const viewer = (app as unknown as { viewer: object }).viewer;
    Object.defineProperty(viewer, 'toBlob', {
      configurable: true,
      writable: true,
      value: (): never => {
        throw v;
      },
    });
    try {
      await f();
    } finally {
      Reflect.deleteProperty(viewer, 'toBlob');
    }
  };
  const unknownOpen = (lang: string): string => T(lang, OPEN_UNKNOWN);
  const unknownCheck = (lang: string): string => `${T(lang, CHECK_FAIL)} ${T(lang, UNKNOWN)}`;
  const CASES: Case[] = [
    { id: '앞부분 읽기 — 빈 객체', doc: false, want: unknownOpen, run: () => open(fileOf('part.bin', { head: {} })) },
    { id: '몸 읽기 — undefined', doc: false, want: unknownOpen, run: () => open(fileOf('part.stp', { body: undefined })) },
    { id: '몸 읽기 — 이름만 DOMException', doc: false, want: unknownOpen, run: () => open(fileOf('part.stp', { body: new DOMException('', 'NotFoundError') })) },
    { id: '해석 응답 — null', doc: false, want: unknownOpen, run: () => ((plan.parse = null), open(fileOf('part.stp'))) },
    { id: '해석 응답 — 이름만 Error', doc: false, want: unknownOpen, run: () => ((plan.parse = new Error('')), open(fileOf('part.stp'))) },
    { id: '해석 워커 사건 — Uncaught [object Object]', doc: false, want: unknownOpen, run: () => ((plan.parseEvent = 'Uncaught [object Object]'), open(fileOf('part.stp'))) },
    {
      id: '주소 열기 — Failed to fetch',
      known: true,
      doc: false,
      want: (l) => T(l, NET),
      run: () => {
        g.fetch = async (): Promise<never> => {
          throw new TypeError('Failed to fetch');
        };
        return app.openUrl('files/part.stp');
      },
    },
    {
      id: '주소 몸 끊김 — network error',
      known: true,
      doc: false,
      want: (l) => T(l, NET),
      run: () => {
        const read = async (): Promise<never> => {
          throw new TypeError('network error');
        };
        g.fetch = async () => ({ ok: true, status: 200, url: '', headers: { get: () => null }, body: { getReader: () => ({ read }) } });
        return app.openUrl('files/part.stp');
      },
    },
    { id: '간섭 워커 만들기 — 빈 객체', doc: true, check: true, want: unknownCheck, run: () => ((plan.checkMake = {}), interference()) },
    { id: '간섭 응답 — undefined', doc: true, check: true, want: unknownCheck, run: () => ((plan.check = undefined), interference()) },
    { id: '간섭 응답 — 빈 메시지 Error', doc: true, check: true, want: unknownCheck, run: () => ((plan.check = new Error('')), interference()) },
    { id: '간섭 워커 사건 — Uncaught undefined', doc: true, check: true, want: unknownCheck, run: () => ((plan.checkEvent = 'Uncaught undefined'), interference()) },
    { id: '그림 저장 — 빈 객체', doc: true, want: (l) => fill(l, IMAGE_FAIL, T(l, UNKNOWN)), run: () => viewerThrows({}, () => app.savePng()) },
    {
      id: '내보내기 — null',
      doc: true,
      want: (l) => fill(l, EXPORT_FAIL, T(l, UNKNOWN)),
      run: async () => {
        urls.on = true;
        urls.value = null;
        try {
          await app.exportMesh('stl', 'visible');
        } finally {
          urls.on = false;
        }
      },
    },
  ];

  /** 한 길: 실패시키고 칸마다 감사(시작 화면 칸은 문서 전에만 보인다) */
  async function runCase(c: Case, lang: string): Promise<string[]> {
    clearPlan();
    const n = warn!.mock.calls.length;
    const ret = await c.run();
    await settle();
    clearPlan();
    const where = `${lang} ${c.id}`;
    const bad: string[] = [];
    if (ret === true) bad.push(`${where}: 열림(실패해야)`);
    if (c.check) bad.push(...audit(`${where} 간섭 줄`, lang, checkLine(lang), c.want(lang)));
    else bad.push(...audit(`${where} 오류 알림`, lang, freshToast(), c.want(lang)));
    if (!c.doc && !app.doc) bad.push(...audit(`${where} 시작 화면 오류 칸`, lang, root.querySelector('.start-error'), c.want(lang)));
    const live = liveText();
    if (LEAK.test(live)) bad.push(`${where}: 알림 칸에 내부 꼴(⑤) — ${JSON.stringify(live.match(LEAK)?.[0])} · ${JSON.stringify(live.slice(0, 200))}`);
    if (!c.known && warn!.mock.calls.length === n) bad.push(`${where}: 값이 콘솔(console.warn)에 남지 않음`);
    return bad;
  }

  /** 336차 판단 꼴(둠): 모르는 날 문장은 lang="en" 마디 하나에 그대로 — 감사 뒤 그 알림은 닫는다(알림 칸 감사가 날 문장을 내부 꼴로 잘못 잡지 않게) */
  async function keptCase(lang: string): Promise<string[]> {
    const gone = new DOMException(NOT_FOUND, 'NotFoundError');
    const ok = await open(fileOf('kept.bin', { head: gone }));
    await settle();
    const t = freshToast();
    const raw = friendlyError(errorText(gone));
    const marks = t ? [...t.querySelectorAll('[lang="en"]')].filter((x) => x.textContent === raw) : [];
    t?.querySelector<HTMLButtonElement>('button.icon-btn')?.click();
    await settle();
    return [...(ok ? [`${lang} 둠: 열림(실패해야)`] : []), ...(marks.length === 1 ? [] : [`${lang} 둠: 모르는 날 문장을 품은 lang="en" 마디 ${marks.length}개(1이어야 — 336차 판단)`])];
  }

  /** 언어 메뉴로 바꾸고 화면 언어·번역층이 가라앉을 때까지(마감 5초 — plain336 switchTo 꼴) */
  async function switchTo(code: string): Promise<void> {
    document.querySelector<HTMLButtonElement>(`.language-list [data-language="${code}"]`)!.click();
    const end = Date.now() + 5_000;
    while (document.documentElement.lang !== code && Date.now() < end) await settle();
    await settle();
    expect(document.documentElement.lang).toBe(code);
  }

  /** 영어 화면은 보이는 자리·길마다 하나(앞부분 읽기·워커 사건·몸 끊김·간섭 셋·그림 저장·내보내기 — 시험 시간을 3초 안으로) */
  const EN = new Set(['앞부분 읽기 — 빈 객체', '해석 워커 사건 — Uncaught [object Object]', '주소 몸 끊김 — network error', '간섭 워커 만들기 — 빈 객체', '간섭 응답 — 빈 메시지 Error', '간섭 워커 사건 — Uncaught undefined', '그림 저장 — 빈 객체', '내보내기 — null']);

  it('한국어 화면(문서 전 열기 여섯·끊긴 망 둘 — 시작 화면 칸 포함, 예제를 연 뒤 간섭 넷·그림 저장·내보내기), 영어 화면(자리마다 하나 — 여덟) — 내부 꼴 0·있는 글·알림 칸 0·콘솔에 값', async () => {
    const bad: string[] = [];
    for (const c of CASES.filter((x) => !x.doc)) bad.push(...(await runCase(c, 'ko')));
    bad.push(...(await keptCase('ko')));
    if (!(await app.openSample())) throw new Error('예제가 열리지 않음');
    await settle();
    for (const c of CASES.filter((x) => x.doc)) bad.push(...(await runCase(c, 'ko')));
    await switchTo('en');
    const en = CASES.filter((x) => EN.has(x.id));
    if (en.length !== EN.size) bad.push(`영어 화면 길 ${en.length}개(${EN.size}이어야 — 이름이 바뀜)`);
    for (const c of en) bad.push(...(await runCase(c, 'en')));
    bad.push(...(await keptCase('en')));
    none(bad);
    expect(uncaught).toEqual([]);
  }, 30_000);
});
