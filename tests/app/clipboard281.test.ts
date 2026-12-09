// @vitest-environment jsdom
/**
 * 281차(재발 막기): 클립보드(복사·잘라내기·붙여 넣기) 견딤 — 사용자는 보기 링크·측정 기록·PMI 표를 복사해 메신저·문서에 붙이고, 패널의 값·글 칸의 글을
 * Ctrl/⌘ + C·X·V·A·Z로 다룬다. 클립보드는 브라우저·맥락마다 다르다: navigator.clipboard가 없음(http·오래된 브라우저·일부 내장 웹뷰), writeText 거절
 * (NotAllowedError — 창 초점 없음·권한 막힘·누른 뒤 긴 await로 일시 활성이 끝남: Safari·Firefox), 늦게 풀림. 리드가 적어 둔 기준:
 * (가) 복사가 되지 않았는데 「복사했습니다」가 뜨거나 아무 알림 없이 끝나면(처리하지 않은 거절 포함) 어김 — 대체 길(파일·주소 막대)로 건넸으면 그 길을 알림에,
 * (나) writeText 앞 긴 await로 Safari·Firefox에서 늘 실패하는데 대체 길도 없으면 어김(있으면 둠), (다) 글 칸·패널에서 골라 둔 글의 Ctrl/⌘ + C·X·V·A·Z를
 * 앱이 먹거나 한 글자 단축키가 함께 켜지면 어김, (라) 복사하고 싶은 값이 user-select: none 아래이고 복사 단추도 없으면 어김.
 * 281차 감사에서 어긴 자리는 없었다 — 이 파일은 지금 꼴을 고정한다(README 개발 절 281차 문단·.runtime 표와 같은 id — C1~C5·K1~K5·P1·U1~U3·T1~T2).
 * - 1부 정적 글: 클립보드 쓰기는 app.ts 두 자리뿐이고 성공 알림은 writeText를 기다린 다음 줄·catch는 대체 길 알림, 붙여 넣기·복사 사건 듣개·고름 지우기 0,
 *   routeKey는 Ctrl/⌘ + C·X·V·A를 받지 않고 글 칸의 키는 모두 넘김, user-select: none은 3D 보기 칸·패널 크기 끌기 동안·손가락 기기 나무 줄 셋뿐.
 * - 2부 실제 앱(StepApp — jsdom, main.ts 차례, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker — 280차 꼴): 「내보내기」 메뉴의 복사 셋(측정 기록 CSV·PMI 표 CSV·
 *   보기 링크 — 나무 마디 하나·여러 개)을 클립보드 꼴 여섯(됨·없음·거절·일시 활성 — 누른 처리 안에서만 됨(Safari·Firefox 가장 엄한 꼴)·늦게 풀림·늦게 거절)로
 *   눌러 알림 글·대체 길·처리하지 않은 거절을 보고, 글 칸 셋(나무 거르기·단면 숫자·분해 거리)·패널에서 골라 둔 글·3D 보기에 Ctrl/⌘ + C·X·V·A·Z 등과
 *   copy·cut·paste 사건을 보내 막히지 않고 앱 상태·골라 둔 글이 그대로인지 본다. 시험은 어긴 것 목록 전체를 메시지로 낸다.
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저(280차와 같은 목록). 13번: 기다림은 마감 안 조건·DOM 조용함뿐.
 *   18번: 이 파일이 건 시계(앱·코어의 setTimeout·setInterval·requestAnimationFrame)는 파일 끝에 모두 비운다(19번 공용 설정과 함께 — 직접도).
 *   가짜(클립보드·임시 주소·내려받기)는 파일 끝에 원래대로(navigator.clipboard 포함).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog, dialogOpen } from '../../src/app/dialog';
import type { ExplodeAxis } from '../../src/app/explode';
import { SAMPLE_NAME, stemName } from '../../src/app/files';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { routeKey } from '../../src/app/keys';
import { closeMenu, menuOpen } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { errorText, type ParseOptions } from '../../src/app/protocol';
import { fake2d, fakeGL } from './fakeview';

/** 가짜가 함께 쓰는 값(vi.mock 공장은 맨 위로 끌려 올라가므로 vi.hoisted) */
const H = vi.hoisted(() => ({ tracked: [] as string[] }));
// 분석 기록: 보낸 형식만 센다(export257 꼴)
vi.mock('opencad-site-kit/analytics', async (importOriginal) => ({
  ...(await importOriginal<typeof import('opencad-site-kit/analytics')>()),
  trackExport: (format: string) => void H.tracked.push(format),
}));

const ROOT = join(__dirname, '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
/** dir 아래 .ts 전부(저장소 기준 경로, 이름 차례) */
function tsFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir))
    .sort()
    .flatMap((f) => (statSync(join(ROOT, dir, f)).isDirectory() ? tsFiles(`${dir}/${f}`) : f.endsWith('.ts') ? [`${dir}/${f}`] : []));
}
const BOM = String.fromCharCode(0xfeff);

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

describe('281차 클립보드(정적 글)', () => {
  it('(가)(나)(다) 클립보드 쓰기는 app.ts 세 자리(성공 알림은 writeText를 기다린 다음 줄, catch는 대체 길 알림)뿐, 붙여 넣기·복사 사건 듣개·고름 지우기·다른 클립보드 API 0 — 어긴 것 0', () => {
    const bad: string[] = [];
    let writes = 0;
    for (const f of tsFiles('src')) {
      read(f)
        .split('\n')
        .forEach((l, i) => {
          const at = `${f}:${i + 1}`;
          if (/navigator\.clipboard/.test(l)) {
            writes++;
            if (f !== 'src/app/app.ts' || !/^\s*await navigator\.clipboard\.writeText\(\w+\);$/.test(l)) bad.push(`${at}: 표 밖 클립보드 줄 ${l.trim()}`);
          }
          if (/execCommand|ClipboardItem|readText|clipboard\.(write|read)\(/.test(l)) bad.push(`${at}: 다른 클립보드 API`);
          if (/addEventListener\(\s*'(copy|cut|paste|beforecopy|beforecut|beforepaste|selectstart)'|\.on(copy|cut|paste|selectstart)\s*=/.test(l)) bad.push(`${at}: 복사·붙여 넣기·고르기 사건 듣개`);
          if (/getSelection|removeAllRanges|userSelect|user-select/.test(l)) bad.push(`${at}: 스크립트가 고름·user-select를 만짐`);
        });
    }
    const app = read('src/app/app.ts');
    // 성공 알림은 writeText가 풀린 다음 줄에만(전에 뜨면 (가) 어김), 거절·없음(TypeError)은 같은 try의 catch에서 대체 길 알림
    const after = [...app.matchAll(/await navigator\.clipboard\.writeText\(\w+\);\n[^\n]*this\.toast\([^\n]*복사했습니다/g)].length;
    const fallback = [...app.matchAll(/navigator\.clipboard\.writeText\(\w+\);[\s\S]{0,400}?\} catch \{[\s\S]{0,700}?클립보드를 쓸 수 없어/g)].length;
    // 파일 주소로 열기: 「파일 링크 복사」(copyFileLink — 주소로 연 파일의 ?open= 링크)가 셋째 자리, 보기 링크 복사와 같은 꼴(성공 알림은 다음 줄·catch는 주소 막대 대체 길)
    expect([writes, after, fallback, bad]).toEqual([3, 3, 3, []]);
  });

  it('(다) routeKey: Ctrl/⌘ + C·X·V·A는 받지 않고(null), 글 칸이면 C·X·V·A·Z·Shift+Z·Y 모두 넘긴다 — 글 칸 밖 Ctrl/⌘+Z·Shift+Z·Ctrl+Y만 앱 되돌리기·다시 하기(K2 — 읽기 전용 글에는 브라우저 되돌리기가 없음)', () => {
    const bad: string[] = [];
    const mods = [{ ctrl: true }, { meta: true }, { ctrl: true, shift: true }, { meta: true, shift: true }];
    for (const key of ['c', 'C', 'x', 'X', 'v', 'V', 'a', 'A'])
      for (const m of mods)
        for (const control of [null, 'scroll', 'menu', 'range'] as const) {
          const a = routeKey({ key, ...m, hasDoc: true, control });
          if (a !== null) bad.push(`${JSON.stringify({ key, ...m, control })} → ${a}`);
        }
    for (const key of ['c', 'x', 'v', 'a', 'z', 'Z', 'y', 'o'])
      for (const m of [...mods, {}]) {
        const a = routeKey({ key, ...m, hasDoc: true, inText: true });
        if (a !== null) bad.push(`글 칸 ${JSON.stringify({ key, ...m })} → ${a}`);
      }
    const outside = [routeKey({ key: 'z', ctrl: true, hasDoc: true }), routeKey({ key: 'Z', meta: true, shift: true, hasDoc: true }), routeKey({ key: 'y', ctrl: true, hasDoc: true })];
    expect([bad, outside]).toEqual([[], ['undo', 'redo', 'redo']]);
  });

  it('(라) user-select: none은 3D 보기 칸·패널 크기 끌기 동안·손가락 기기 나무 줄 셋뿐, 측정 결과·속성 값은 user-select: text, 알림 칸은 누름·고름을 받는다', () => {
    const css = read('src/app/styles.css').replace(/\/\*[\s\S]*?\*\//g, '');
    const sel: Record<string, string[]> = {};
    const events: Record<string, string> = {};
    for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const s = m[1]!.trim();
      for (const u of m[2]!.matchAll(/(?<![-\w])user-select:\s*([^;]+);/g)) (sel[u[1]!.trim()] ??= []).push(s);
      const pe = /pointer-events:\s*([^;]+);/.exec(m[2]!);
      if (pe && (s === '.toasts' || s === '.toast')) events[s] = pe[1]!.trim();
    }
    const html = read('index.html');
    expect([sel, events, /user-select|oncopy|onpaste|oncut|onselectstart/.test(html)]).toEqual([
      { none: ['.viewer-host', 'body.resizing', '.tree-row'], text: ['.panel-foot', '.prop-row .v'] },
      { '.toasts': 'none', '.toast': 'auto' },
      false,
    ]);
  });
});

// ───────────────────────── 2부: 실제 앱 ─────────────────────────

/** 해석 워커 대신(화면 쪽 — 280차 꼴: 같은 해석 함수) */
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

/**
 * 가짜 클립보드 꼴: ok — 받은 글을 둔다, none — navigator.clipboard 없음(http·오래된 브라우저), denied — NotAllowedError(권한·초점),
 * gesture — 누른 처리(click 사건 보내기) 안에서 부를 때만 되고 그 뒤(await 다음)면 NotAllowedError(Safari·Firefox 일시 활성 — 가장 엄한 꼴),
 * late-ok·late-denied — 시험이 풀 때까지 기다림(늦게 풀림·늦게 거절)
 */
type ClipMode = 'ok' | 'none' | 'denied' | 'gesture' | 'late-ok' | 'late-denied';
const MODES: ClipMode[] = ['ok', 'none', 'denied', 'gesture', 'late-ok', 'late-denied'];
const DENIED = new DOMException('Write permission denied.', 'NotAllowedError');
const clip = { mode: 'ok' as ClipMode, text: null as string | null, gesture: false, later: [] as { resolve: () => void; reject: (e: unknown) => void; text: string }[] };
/** 임시 주소·내려받기(jsdom에 없다 — 이름만 센다) */
const urls = { n: 0, downloads: [] as string[] };

/** 시험이 들여다보는 앱 안(비공개 칸) */
interface Inner {
  panel: { setTab(t: string): void };
  loadExplode(): Promise<unknown>;
  explodeUi: { plan(d: unknown, mode: string, axis: ExplodeAxis, view: unknown): { units: Map<string, { token?: string; level?: number; ids?: string[] }> } } | null;
  tweakTool: { of(d: unknown): { replace(axis: ExplodeAxis, e: [string, number[]][]): boolean }; enterDistance(): boolean } | null;
}
/** 메뉴가 버리는 약속을 받으려고 감싸는 앱 함수(export257 꼴) */
const WRAPPED = ['copyMeasureCsv', 'copyPmiCsv', 'copyViewLink'] as const;

/** Ctrl/⌘ + C·X·V·A·Z와 다시 하기, 한글 두벌식 자판(ㅊ = C 자리, ㅋ = Z 자리) */
const CLIP_KEYS: [string, KeyboardEventInit][] = [
  ['Ctrl+C', { key: 'c', code: 'KeyC', ctrlKey: true }],
  ['Ctrl+X', { key: 'x', code: 'KeyX', ctrlKey: true }],
  ['Ctrl+V', { key: 'v', code: 'KeyV', ctrlKey: true }],
  ['Ctrl+A', { key: 'a', code: 'KeyA', ctrlKey: true }],
  ['Ctrl+Z', { key: 'z', code: 'KeyZ', ctrlKey: true }],
  ['⌘+C', { key: 'c', code: 'KeyC', metaKey: true }],
  ['⌘+X', { key: 'x', code: 'KeyX', metaKey: true }],
  ['⌘+V', { key: 'v', code: 'KeyV', metaKey: true }],
  ['⌘+A', { key: 'a', code: 'KeyA', metaKey: true }],
  ['⌘+Z', { key: 'z', code: 'KeyZ', metaKey: true }],
  ['Ctrl+Shift+Z', { key: 'Z', code: 'KeyZ', ctrlKey: true, shiftKey: true }],
  ['Ctrl+Y', { key: 'y', code: 'KeyY', ctrlKey: true }],
  ['Ctrl+ㅊ', { key: 'ㅊ', code: 'KeyC', ctrlKey: true }],
  ['Ctrl+ㅋ', { key: 'ㅋ', code: 'KeyZ', ctrlKey: true }],
  ['Ctrl+V 되풀이', { key: 'v', code: 'KeyV', ctrlKey: true, repeat: true }],
];
/** 글 칸에 치는 글자(한 글자 단축키 c·x·v·a·z가 함께 켜지지 않는지) */
const LETTERS: [string, KeyboardEventInit][] = ['c', 'x', 'v', 'a', 'z'].map((k) => [k, { key: k, code: `Key${k.toUpperCase()}` }]);

describe('281차 실제 앱: 복사 단추·글 칸·패널 글의 클립보드 키', () => {
  let root: HTMLElement;
  let app: StepApp;
  let inner: Inner;
  let unlocalize: (() => void) | null = null;
  let base = '';
  const calls: Promise<unknown>[] = [];
  const saved = {
    href: location.href,
    lang: document.documentElement.lang,
    worker: g.Worker,
    getContext: HTMLCanvasElement.prototype.getContext,
    rect: Element.prototype.getBoundingClientRect,
    ro: g.ResizeObserver,
    mm: g.matchMedia,
    click: Object.getOwnPropertyDescriptor(HTMLAnchorElement.prototype, 'click'),
    create: Object.getOwnPropertyDescriptor(URL, 'createObjectURL'),
    revoke: Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL'),
    clipboard: Object.getOwnPropertyDescriptor(navigator, 'clipboard'),
  };
  /** 잡히지 않은 약속 거부·예외(process·창) */
  const uncaught: string[] = [];
  const onRejection = (r: unknown): void => void uncaught.push(`unhandledRejection: ${errorText(r)}`);
  const onException = (e: unknown): void => void uncaught.push(`uncaughtException: ${errorText(e)}`);
  const onWindowError = (ev: ErrorEvent): void => void uncaught.push(`window error: ${ev.message}`);

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(280차와 같은 목록)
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
    Object.defineProperty(HTMLAnchorElement.prototype, 'click', {
      configurable: true,
      writable: true,
      value(this: HTMLAnchorElement): void {
        if (this.download) urls.downloads.push(this.download);
        else HTMLElement.prototype.click.call(this);
      },
    });
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, writable: true, value: (): string => `blob:fake-${++urls.n}` });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, writable: true, value: (): void => {} });
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      get: () =>
        clip.mode === 'none'
          ? undefined
          : {
              writeText: (t: string): Promise<void> => {
                if (clip.mode === 'denied' || (clip.mode === 'gesture' && !clip.gesture)) return Promise.reject(DENIED);
                if (clip.mode === 'late-ok' || clip.mode === 'late-denied')
                  return new Promise<void>((resolve, reject) => void clip.later.push({ resolve: () => ((clip.text = t), resolve()), reject, text: t }));
                clip.text = t;
                return Promise.resolve();
              },
            },
    });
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
    // 가짜를 거둬 원래대로(navigator.clipboard 포함 — 같은 조각의 다른 파일에 새지 않게)
    const put = (o: object, k: string, d: PropertyDescriptor | undefined): void => void (d ? Object.defineProperty(o, k, d) : Reflect.deleteProperty(o, k));
    put(HTMLAnchorElement.prototype, 'click', saved.click);
    put(URL, 'createObjectURL', saved.create);
    put(URL, 'revokeObjectURL', saved.revoke);
    put(navigator, 'clipboard', saved.clipboard);
    history.replaceState(null, '', saved.href);
    document.documentElement.lang = saved.lang;
  });

  const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  /** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, 280차 꼴) */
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
  /** 조건이 설 때까지(마감 5 s — ci-guard 13번: 횟수가 아니라 시간과 조건) */
  async function until(cond: () => boolean, what: string): Promise<void> {
    const end = Date.now() + 5_000;
    while (!cond()) {
      if (Date.now() > end) throw new Error(`기다림 끝: ${what}`);
      await new Promise((r) => setTimeout(r, 5));
    }
  }
  /** 앱 약속의 끝(상한 5 s — 넘으면 'timeout') */
  async function bounded(p: Promise<unknown>): Promise<string> {
    let id: Timer | undefined;
    try {
      return await Promise.race([
        p.then(
          () => 'fulfilled',
          (e: unknown) => `rejected: ${errorText(e)}`,
        ),
        new Promise<string>((r) => (id = setTimeout(() => r('timeout'), 5_000))),
      ]);
    } finally {
      clearTimeout(id);
    }
  }
  /** 앱 → 번역층 → start(main.ts 차례) → 예제, 메뉴가 버리는 복사 약속을 받게 감싼다 */
  async function ready(): Promise<void> {
    if (app?.doc) return;
    history.replaceState(null, '', '/');
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    inner = app as unknown as Inner;
    const own = app as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>;
    const proto = StepApp.prototype as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>;
    for (const k of WRAPPED)
      own[k] = (...a: unknown[]) => {
        const p = proto[k]!.apply(app, a);
        calls.push(p);
        return p;
      };
    unlocalize = await installLocalization(root);
    await app.start();
    await settle();
    expect(await app.openSample()).toBe(true);
    await settle();
    base = location.href;
  }
  const toasts = (): HTMLElement => root.querySelector<HTMLElement>('.toasts')!;
  /** 알림 [종류, 글](차례 그대로) */
  const shown = (): [string, string][] =>
    [...toasts().children].map((t) => [['info', 'warn', 'error'].find((k) => t.classList.contains(k)) ?? '?', t.querySelector(':scope > span')?.textContent ?? '']);
  /** 도구 막대 「내보내기」 → 메뉴 항목을 누른다(사용자 길 그대로 — 누른 처리 동안만 일시 활성). 앱 약속을 돌려준다 */
  function menuClick(label: string): Promise<unknown> {
    root.querySelector<HTMLButtonElement>('nav.toolbar button[data-tool="image"]')!.click();
    const b = [...document.querySelectorAll<HTMLButtonElement>('.menu .menu-item')].find((x) => x.querySelector('.menu-label')?.textContent === label);
    if (!b || b.disabled) throw new Error(`메뉴 항목이 없거나 흐림: ${label}`);
    clip.gesture = true;
    try {
      b.click();
    } finally {
      clip.gesture = false;
    }
    const list = calls.splice(0);
    if (list.length !== 1) throw new Error(`앱 약속 ${list.length}개: ${label}`);
    return list[0]!;
  }

  interface Case {
    label: string;
    /** 성공 알림 글 */
    ok: string;
    /** 대체 길 알림 글 */
    fallback: string;
    /** 대체 길: 내려받은 파일 이름(CSV) 또는 주소 막대(보기 링크) */
    file?: string;
    /** writeText 앞에 기다림이 있는가(내보내기 조각·낱말 조각 받기) */
    waits: boolean;
    /** 누르기 전 고르기 */
    pick: () => void;
    name: string;
  }

  it('(가)(나) 복사 셋 × 클립보드 꼴 여섯: 복사됐을 때만 「복사했습니다」, 안 되면 대체 길(파일·주소 막대)로 건네고 그 길을 알림에 — 늦게 풀릴 때는 풀리기 전 알림 없음, 처리하지 않은 거절 0', async () => {
    await ready();
    const d = app.doc!;
    // 측정 기록 한 줄(사용자가 잰 거리 — CSV 복사 항목을 켠다), PMI는 예제에 있다
    if (!d.measureLog.length) d.measureLog.push({ type: 'distance', a: [0, 0, 0], b: [10, 0, 0], distance: 10, dx: 10, dy: 0, dz: 0 });
    const stem = stemName(SAMPLE_NAME);
    const nodeKey = root.querySelector('.tree-row[data-key]')?.getAttribute('data-key') ?? null;
    const ids = d.scene.meshes.slice(0, 2).map((m) => m.id);
    expect([nodeKey !== null, ids.length]).toEqual([true, 2]);
    const LINK_OK = '보기 링크를 복사했습니다(카메라·단면·고른 것·분해 — 파일은 담지 않으니 받는 사람도 같은 파일을 여십시오).';
    const LINK_BAR = '클립보드를 쓸 수 없어 주소 막대에 보기 링크를 넣었습니다.';
    const csv = (label: string, what: string, file: string): Case => ({
      label,
      ok: `${what}을(를) 클립보드에 복사했습니다.`,
      fallback: `클립보드를 쓸 수 없어 ${what}을(를) 파일로 저장했습니다.`,
      file,
      waits: true,
      pick: () => app.selectKey(null),
      name: label,
    });
    const CASES: Case[] = [
      csv('측정 기록 CSV 복사', '측정 기록 CSV', `${stem}-measure.csv`),
      csv('PMI 표 CSV 복사', 'PMI 표 CSV', `${stem}-pmi.csv`),
      // C4: 나무 마디 하나는 기다리지 않고 writeText(누른 처리 안), 여러 개는 낱말 조각(linker)을 기다린 뒤
      { label: '보기 링크 복사', ok: LINK_OK, fallback: LINK_BAR, waits: false, pick: () => app.selectKey(nodeKey), name: '보기 링크 복사(나무 마디 하나)' },
      { label: '보기 링크 복사', ok: LINK_OK, fallback: LINK_BAR, waits: true, pick: () => (app.selectKey(null), app.toggleInSelection(ids)), name: '보기 링크 복사(여러 개)' },
    ];
    const bad: string[] = [];
    const table: string[] = [];
    try {
      for (const c of CASES) {
        c.pick();
        await settle();
        let link: string | null = null;
        for (const mode of MODES) {
          const at = `${c.name} · ${mode}`;
          history.replaceState(history.state, '', base);
          toasts().replaceChildren();
          H.tracked.length = 0;
          urls.downloads = [];
          clip.text = null;
          clip.later = [];
          clip.mode = mode;
          const p = menuClick(c.label);
          let early: [string, string][] = [];
          if (mode === 'late-ok' || mode === 'late-denied') {
            // 늦게 풀림: writeText를 부를 때까지(앞의 조각 받기) 기다린 뒤, 풀리기 전에는 알림이 없어야 한다(「복사했습니다」가 먼저 뜨면 (가) 어김)
            await until(() => clip.later.length > 0, `${at}: writeText 부름`);
            await settle();
            early = shown();
            const w = clip.later.shift()!;
            if (mode === 'late-ok') w.resolve();
            else w.reject(DENIED);
          }
          const end = await bounded(p);
          const got = shown();
          // 가짜가 그사이 채운 글(위 `clip.text = null`의 좁힘을 풀어 읽는다)
          const text = clip.text as string | null;
          const copied = mode === 'ok' || mode === 'late-ok' || (mode === 'gesture' && !c.waits);
          if (mode === 'ok' && c.file === undefined) link = text;
          const moved = location.href !== base;
          table.push(`${at}: ${copied ? '복사' : '대체 길'} · ${JSON.stringify(got)}`);
          if (end !== 'fulfilled') bad.push(`${at}: 앱 약속 ${end}`);
          if (early.length) bad.push(`${at}: 풀리기 전 알림 ${JSON.stringify(early)}`);
          const want: [string, string][] = [[copied ? 'info' : 'warn', copied ? c.ok : c.fallback]];
          if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(`${at}: 알림 ${JSON.stringify(got)} — 바람 ${JSON.stringify(want)}`);
          if (!copied && got.some(([, t]) => t.includes('복사했습니다'))) bad.push(`${at}: 복사가 안 됐는데 「복사했습니다」`);
          if (c.file !== undefined) {
            // CSV: 복사됐으면 클립보드에 BOM 붙은 글·내려받기 0, 아니면 그 이름의 파일 하나. 기록은 건넸을 때 csv 하나
            if (copied && !(text?.startsWith(BOM) && urls.downloads.length === 0)) bad.push(`${at}: 클립보드 글 ${JSON.stringify(text?.slice(0, 12))} · 내려받기 ${JSON.stringify(urls.downloads)}`);
            if (!copied && JSON.stringify(urls.downloads) !== JSON.stringify([c.file])) bad.push(`${at}: 대체 길 파일 ${JSON.stringify(urls.downloads)} — 바람 ${c.file}`);
            if (JSON.stringify(H.tracked) !== '["csv"]') bad.push(`${at}: 기록 ${JSON.stringify(H.tracked)}`);
          } else {
            // 보기 링크: 복사됐으면 주소 막대 그대로, 아니면 주소 막대가 그 링크(됨 꼴에서 복사된 것과 같은 주소)
            if (copied && moved) bad.push(`${at}: 복사됐는데 주소 막대가 바뀜`);
            if (!copied && (!moved || (link !== null && location.href !== link))) bad.push(`${at}: 주소 막대 ${location.href} — 바람 ${link}`);
            if (H.tracked.length) bad.push(`${at}: 기록 ${JSON.stringify(H.tracked)}`);
          }
          if (menuOpen() || dialogOpen()) bad.push(`${at}: 메뉴·대화 상자가 남음`);
        }
      }
    } finally {
      clip.mode = 'ok';
      clip.later = [];
      app.selectKey(null);
      history.replaceState(history.state, '', base);
    }
    await settle();
    expect([bad, uncaught], table.join('\n')).toEqual([[], []]);
  }, 60_000);

  /** 앱 상태(키·사건 앞뒤로 견줌 — 고르기·보기·패널·분해·숨김·메뉴·대화 상자·알림 수) */
  function state(): string {
    const d = app.doc!;
    const v = app.viewer!;
    const s = app.snapshot();
    const c = v.getCamera();
    return JSON.stringify({
      sel: [s.selKey, s.selection.length, s.body, s.multiPick, s.pickUnit, s.faceMode],
      view: [s.grid, s.measuring, s.measureKind, s.panelOpen, s.panelTab, s.section, s.renderMode, s.projection],
      cam: [c.distance, c.yaw, c.pitch, ...c.target],
      explode: [d.explode, d.tweaks?.count(app.explodeAxis) ?? 0],
      shown: d.scene.meshes.filter((m) => v.isVisible(m.id)).length,
      isolated: d.vis.isolated,
      filter: d.treeFilter,
      open: [menuOpen(), dialogOpen()],
    });
  }
  const key = (t: EventTarget, init: KeyboardEventInit): boolean => {
    const down = !t.dispatchEvent(new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true }));
    t.dispatchEvent(new KeyboardEvent('keyup', { ...init, repeat: false, bubbles: true, cancelable: true }));
    return down;
  };
  /** 칸 하나에 키(와 copy·cut·paste 사건)를 보내 어긴 것 — 막힘·앱 상태 바뀜(바로·DOM이 조용해진 뒤)·초점·골라 둔 글 바뀜 */
  async function storm(name: string, el: Element | null, keys: [string, KeyboardEventInit][], clipboardEvents: boolean): Promise<string[]> {
    if (!el) return [`${name}: 칸 없음`];
    const out: string[] = [];
    const before = state();
    const focus = document.activeElement;
    const picked = document.getSelection()?.toString() ?? '';
    // 알림은 시계로 사라지므로 수가 아니라 새로 뜬 것만 본다
    const had = new Set(toasts().children);
    for (const [k, init] of keys) if (key(el, init)) out.push(`${name}: ${k} 막힘(preventDefault)`);
    if (clipboardEvents) for (const t of ['copy', 'cut', 'paste']) if (!el.dispatchEvent(new Event(t, { bubbles: true, cancelable: true }))) out.push(`${name}: ${t} 사건 막힘`);
    const now = state();
    if (now !== before) out.push(`${name}: 앱 상태 바뀜 ${before} → ${now}`);
    await settle();
    const later = state();
    if (later !== now) out.push(`${name}: 그 뒤 앱 상태 바뀜 ${now} → ${later}`);
    const fresh = [...toasts().children].filter((t) => !had.has(t)).map((t) => t.textContent);
    if (fresh.length) out.push(`${name}: 새 알림 ${JSON.stringify(fresh)}`);
    if (document.activeElement !== focus) out.push(`${name}: 초점이 옮겨 감`);
    if ((document.getSelection()?.toString() ?? '') !== picked) out.push(`${name}: 골라 둔 글 바뀜`);
    return out;
  }

  it('(다)(라) 글 칸 셋(나무 거르기·단면 숫자·분해 거리)·패널에서 골라 둔 속성 값·3D 보기에 Ctrl/⌘ + C·X·V·A·Z·다시 하기·copy·cut·paste를 보내도 막지 않고 앱 상태·초점·골라 둔 글이 그대로 — 분해 손질이 있어도 글 칸 Ctrl+Z는 칸 몫', async () => {
    await ready();
    const v = app.viewer!;
    const bad: string[] = [];
    // (라) 알림·측정 띠·패널·상태 막대·단면 막대·처음 화면·바쁨 카드는 user-select: none인 3D 보기 칸(.viewer-host) 밖
    const host = root.querySelector('.viewer-host')!;
    for (const s of ['.toasts', '.measure-bar', '.panel', '.statusbar', '.section-bar', '.start', '.busy'])
      if (!root.querySelector(s)) bad.push(`${s}: 칸 없음`);
      else if (host.contains(root.querySelector(s))) bad.push(`${s}: 3D 보기 칸 안(user-select: none)`);
    // 3D 보기 초점(앱이 써도 둠 — 지금은 쓰지 않는다): 수식 글쇠 키 모두 넘김
    v.canvas.focus();
    bad.push(...(await storm('3D 보기 초점', v.canvas, CLIP_KEYS, false)));
    // 패널에서 골라 둔 글: 정보 탭의 값을 끌어 고른 꼴 — 초점은 탭 본문·문서
    inner.panel.setTab('info');
    await settle();
    const dd = root.querySelector('.panel-body .prop-row .v');
    if (!dd?.textContent) bad.push('정보 탭 값: 칸 없음');
    else {
      document.getSelection()!.selectAllChildren(dd);
      const body = root.querySelector<HTMLElement>('.panel-body')!;
      body.focus();
      bad.push(...(await storm('패널 골라 둔 값(탭 본문 초점)', body, CLIP_KEYS, true)));
      (document.activeElement as HTMLElement | null)?.blur();
      bad.push(...(await storm('패널 골라 둔 값(문서 초점)', document.body, CLIP_KEYS, true)));
      if (document.getSelection()!.toString() !== dd.textContent) bad.push('패널 골라 둔 값: 고름이 풀림');
      document.getSelection()!.removeAllRanges();
    }
    // 글 칸: 나무 거르기
    inner.panel.setTab('tree');
    await settle();
    const filter = root.querySelector<HTMLInputElement>('.tree-filter');
    filter?.focus();
    bad.push(...(await storm('나무 거르기 칸', filter, [...CLIP_KEYS, ...LETTERS], true)));
    // 글 칸: 단면 숫자
    app.setSectionAxis('z');
    await settle();
    const num = root.querySelector<HTMLInputElement>('.section-num');
    num?.focus();
    bad.push(...(await storm('단면 숫자 칸', num, [...CLIP_KEYS, ...LETTERS], true)));
    app.setSectionAxis(null);
    await settle();
    // 글 칸: 분해 거리 — 되돌릴 손질이 하나 있어도 칸의 Ctrl/⌘+Z는 브라우저 글 되돌리기(앱 되돌리기가 함께 켜지면 손질 수가 준다)
    await inner.loadExplode();
    app.toggleExplode(true);
    await settle();
    let outside: unknown[] = [];
    try {
      const d = app.doc!;
      const plan = inner.explodeUi!.plan(d, app.explodeMode, app.explodeAxis, app.explodeView);
      const unit = [...plan.units.values()].find((u) => u.token && u.level);
      const token = unit?.token;
      if (!token || !inner.tweakTool!.of(d).replace(app.explodeAxis, [[token, [1, 2, 3]]])) bad.push('분해 손질을 만들지 못함');
      // 거리 칸은 보일 때만 초점을 받는다(숨은 칸의 초점은 keynav가 3D 보기로 돌려준다) — 그 단위를 골라 「거리로 옮기기…」 꼴로 새 칸을 열고 들어간다
      if (unit?.ids?.length) app.toggleInSelection(unit.ids);
      await settle();
      if (!inner.tweakTool!.enterDistance()) bad.push('분해 거리 칸을 열지 못함');
      await settle();
      const dist = root.querySelector<HTMLInputElement>('.explode-num');
      if (!dist || document.activeElement !== dist || dist.closest('[hidden]')) bad.push('분해 거리 칸: 보이는 칸에 초점 없음');
      bad.push(...(await storm('분해 거리 칸(손질 1)', dist, [...CLIP_KEYS, ...LETTERS], true)));
      // 맞대 보기(K2 — 둠): 글 칸 밖(문서 초점)의 Ctrl+Z는 앱 분해 손질 되돌리기
      (document.activeElement as HTMLElement | null)?.blur();
      const before = d.tweaks?.count(app.explodeAxis) ?? 0;
      const prevented = key(document.body, { key: 'z', code: 'KeyZ', ctrlKey: true });
      outside = [before, prevented, d.tweaks?.count(app.explodeAxis) ?? 0];
    } finally {
      app.toggleExplode(false);
      await settle();
    }
    expect([bad, outside, uncaught]).toEqual([[], [1, true, 0], []]);
  }, 60_000);
});
