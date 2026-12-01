// @vitest-environment jsdom
/**
 * 277차(재발 막기): WCAG 2.2 새 기준 셋.
 * - 3.3.7 중복 입력(A): 한 과정 안에서 앞서 고른 값을 다시 넣게 하지 않는다 — 그림 저장 상자를 저장하지 않고 닫았다(닫기 단추·Esc·바깥 누르기) 다시 열어도
 *   앞 선택(크기·바탕·덧그림), 단면이 켜진 동안 다른 축을 보고 돌아오면 그 축의 앞 위치·뒤집기(끄면 처음 — 265차 (4)의 「X 가운데」와 같은 뜻),
 *   표시 설정은 고르면 바로 적용이라 다시 열면 지금 값.
 * - 3.2.6 일관된 도움말(A): 도움 길(제목 막대 「OpenCAD 도구」·「GitHub」 링크, 표준 뷰 메뉴 끝 「키보드로 3D 보기 다루기」)이 시작 화면·문서 화면·대화 상자·
 *   휴대폰(손가락·좁은 화면 — 시트)에서 같은 차례이고 숨지 않는다.
 * - 1.3.4 화면 방향(AA): 매니페스트 orientation·@media (orientation)·screen.orientation이 없고, 휴대폰 가로(손가락·낮은 높이)에서만 숨기는 규칙이 없다.
 * - 1부 정적 글(매니페스트·CSS·src), 2부 실제 앱(StepApp — jsdom, main.ts 차례: 앱 → 번역층 → start, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가
 *   같은 해석 함수로 — 276차 꼴). 시험은 어긴 것 목록 전체를 메시지로 낸다.
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저(276차와 같은 목록). 13번: 기다림은 마감 안 DOM 조용함뿐.
 *   18번: 이 파일이 건 시계(앱·코어의 setTimeout·setInterval·requestAnimationFrame)는 파일 끝에 모두 비운다.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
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

// ───────────────────────── 1부: 1.3.4 화면 방향(정적 글) ─────────────────────────

/** @media 덩이마다 [조건, 몸](주석을 뺀 글에서 중괄호 짝으로) */
function mediaBlocks(css: string): [string, string][] {
  const out: [string, string][] = [];
  for (const m of css.matchAll(/@media([^{]*)\{/g)) {
    const start = m.index! + m[0].length;
    let depth = 1;
    let i = start;
    for (; i < css.length && depth; i++) {
      if (css[i] === '{') depth++;
      else if (css[i] === '}') depth--;
    }
    out.push([m[1]!.trim(), css.slice(start, i - 1)]);
  }
  return out;
}

describe('277차 1.3.4 화면 방향(정적 글): 내용을 한 방향으로 묶지 않는다', () => {
  it('매니페스트·index.html·styles.css·src에 방향 묶기·방향 읽기가 없고, 휴대폰 가로(낮은 높이)에서만 숨기는 규칙이 없다 — 어긴 것 0', () => {
    const bad: string[] = [];
    const man = JSON.parse(read('public/manifest.webmanifest')) as Record<string, unknown>;
    if (man.orientation !== undefined && man.orientation !== 'any' && man.orientation !== 'natural') bad.push(`public/manifest.webmanifest orientation: ${String(man.orientation)}`);
    // 다섯 언어 홈 화면 매니페스트는 site-kit이 원본 필드로 만든다(site-kit 몫 — 방향을 더하지 않는지)
    if (/orientation/.test(read('node_modules/opencad-site-kit/pwa/manifest.mjs'))) bad.push('opencad-site-kit pwa/manifest.mjs가 orientation을 쓴다(site-kit 몫)');
    if (/orientation/i.test(read('index.html'))) bad.push('index.html에 orientation');
    const blocks = mediaBlocks(read('src/app/styles.css').replace(/\/\*[\s\S]*?\*\//g, ''));
    for (const [q] of blocks) if (/orientation/.test(q)) bad.push(`styles.css @media ${q} — 화면 방향으로 가름`);
    // 휴대폰 가로(손가락 기기·높이 500 밑)에 드는 덩이에서 숨기는 것은 휴대폰 세로(폭 760 밑)에도 같은 덩이에서 숨긴다 — 가로에서만 숨기는 것 0
    for (const [q, body] of blocks) if (/max-height/.test(q) && /display:\s*none/.test(body) && !/max-width:\s*759\.98px/.test(q)) bad.push(`styles.css @media ${q} — 낮은 높이(가로)에서만 숨김`);
    for (const f of tsFiles('src')) if (/screen\.orientation|\(orientation:|lockOrientation|orientationchange/.test(read(f))) bad.push(`${f} — 화면 방향을 읽거나 잠금`);
    expect([bad, blocks.length >= 30]).toEqual([[], true]);
  });
});

// ───────────────────────── 2부: 실제 앱 ─────────────────────────

/** 해석 워커 대신(화면 쪽 — 276차 꼴: 같은 해석 함수) */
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

/** matchMedia 흉내: all이면 모든 조건이 맞음(휴대폰 — 손가락·좁은 화면·시트), 아니면 아무것도 맞지 않음(넓은 마우스 화면) */
const media =
  (all: boolean) =>
  (q: string): unknown => ({ matches: all, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });

const TOOLS_URL = 'https://gyutae-kim.github.io/opencad';
const REPO_URL = 'https://github.com/GyuTae-Kim/opencad-step';
/** 도움 길(링크 둘)과 둘레 칸의 DOM 차례 — 시작 화면·문서 화면·대화 상자·휴대폰에서 같아야 한다 */
const ORDER = ['앱 이름', '앱 설정(테마)', '도움: OpenCAD 도구', '도움: GitHub', '언어 메뉴', '도구 막대', '3D 보기', '패널', '상태 막대'];
const KEY_HELP = '키보드로 3D 보기 다루기';

describe('277차 실제 앱: 3.3.7 앞 선택 다시 채우기·3.2.6 도움 길 차례', () => {
  let root: HTMLElement;
  let app: StepApp;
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
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(276차와 같은 목록 — 맨 위 곁효과는 뷰어 조각의 warmMerging 하나)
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
    // jsdom에 없는 ResizeObserver는 하는 일 없는 꼴로, matchMedia는 넓은 마우스 화면(휴대폰 시험만 모두 맞음으로)
    g.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
    g.matchMedia = media(false);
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
  /** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, 276차 꼴) */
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
  /** 앱 → 번역층 → start(main.ts 차례) — 시작 화면에서 멈춘다 */
  async function boot(url: string): Promise<void> {
    unlocalize?.();
    root?.remove();
    history.replaceState(null, '', url);
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    unlocalize = await installLocalization(root);
    await app.start();
    await settle();
  }
  async function openSample(): Promise<void> {
    expect(await app.openSample()).toBe(true);
    await settle();
  }

  /** 도움 길·둘레 칸의 DOM 차례(없는 칸은 뺌). 도움 링크가 숨은 칸 안이면 「(숨김)」을 붙인다 */
  function order(): string[] {
    const marks: [string, Element | null][] = [
      ['앱 이름', root.querySelector('.titlebar .brand')],
      ['앱 설정(테마)', root.querySelector('.titlebar .title-actions [aria-haspopup="menu"]')],
      ['도움: OpenCAD 도구', root.querySelector(`a[href="${TOOLS_URL}"]`)],
      ['도움: GitHub', root.querySelector(`a[href="${REPO_URL}"]`)],
      ['언어 메뉴', root.querySelector('.titlebar .language-control')],
      ['도구 막대', root.querySelector('.toolbar')],
      ['3D 보기', root.querySelector('.view')],
      ['패널', root.querySelector('.panel')],
      ['상태 막대', root.querySelector('.statusbar')],
    ];
    return marks
      .filter((m): m is [string, Element] => !!m[1])
      .sort((a, b) => (a[1].compareDocumentPosition(b[1]) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))
      .map(([n, e]) => (n.startsWith('도움') && e.closest('[hidden]') ? `${n}(숨김)` : n));
  }
  /** 표준 뷰 메뉴 안 키 도움말 자리(「끝」 = 마지막 항목) */
  function keyHelp(): string {
    root.querySelector<HTMLButtonElement>('.toolbar [data-tool="views"]')!.click();
    const labels = [...document.querySelectorAll('.menu[role="menu"] .menu-label')].map((e) => e.textContent ?? '');
    closeMenu();
    const i = labels.indexOf(KEY_HELP);
    return i < 0 ? `없음(항목 ${labels.length})` : i === labels.length - 1 ? '끝' : `${i + 1}/${labels.length}`;
  }
  const dlgSelect = (label: string): HTMLSelectElement | null => document.querySelector<HTMLSelectElement>(`dialog .dlg-select[aria-label="${label}"]`);
  const pick = (label: string, v: string): void => {
    const s = dlgSelect(label)!;
    s.value = v;
    s.dispatchEvent(new Event('change'));
  };

  it('3.2.6 넓은 화면: 시작 화면·문서 화면·대화 상자에서 도움 링크 둘이 제목 막대의 같은 차례, 키 도움말은 표준 뷰 메뉴 끝', async () => {
    await boot('/');
    const start = order();
    const links = [root.querySelector(`a[href="${TOOLS_URL}"]`), root.querySelector(`a[href="${REPO_URL}"]`)];
    await openSample();
    const doc = order();
    // 대화 상자가 열린 동안(모달 — 뒤 칸은 그대로)
    app.showDisplaySettings();
    const dialog = order();
    closeDialog();
    const kh = keyHelp();
    const bad: string[] = [];
    for (const [state, o] of [
      ['문서 화면', doc],
      ['대화 상자', dialog],
    ] as const)
      if (o.join() !== start.join()) bad.push(`${state}: ${o.join(' → ')} (시작 화면 ${start.join(' → ')})`);
    // 화면이 바뀌어도 같은 링크(다시 만들거나 옮기지 않음)
    if (root.querySelector(`a[href="${TOOLS_URL}"]`) !== links[0] || root.querySelector(`a[href="${REPO_URL}"]`) !== links[1]) bad.push('문서를 열자 도움 링크를 다시 만들었다');
    expect([start, kh, bad, uncaught]).toEqual([ORDER, '끝', [], []]);
  }, 30_000);

  it('3.3.7 그림 저장 상자: 저장하지 않고 닫기 단추·Esc·바깥 누르기로 닫았다 다시 열어도 앞 선택(크기·바탕·덧그림) — 표시 설정은 지금 값', async () => {
    if (!app?.doc) {
      await boot('/');
      await openSample();
    }
    const bad: string[] = [];
    const LABELS = ['크기', '바탕', '덧그림'];
    const shown = (): string[] => LABELS.map((l) => dlgSelect(l)?.value ?? '없음');
    app.showImageDialog();
    const first = shown();
    const want: Record<string, string> = Object.fromEntries(LABELS.map((l, i) => [l, first[i]!]));
    const closers: [how: string, label: string, value: string, close: () => void][] = [
      ['닫기 단추', '크기', '4', () => document.querySelector<HTMLButtonElement>('dialog .dlg-close')!.click()],
      ['Esc', '바탕', 'transparent', () => void document.querySelector('dialog')!.dispatchEvent(new Event('cancel'))],
      ['바깥 누르기', '덧그림', 'off', () => void document.querySelector('dialog')!.dispatchEvent(new MouseEvent('click', { bubbles: true }))],
    ];
    for (const [how, label, value, close] of closers) {
      pick(label, value);
      want[label] = value;
      close();
      if (document.querySelector('dialog')) bad.push(`그림 저장: ${how}로 닫히지 않음`);
      app.showImageDialog();
      const again = shown();
      const exp = LABELS.map((l) => want[l]!);
      if (again.join() !== exp.join()) bad.push(`그림 저장: ${how}로 닫았다 다시 열면 ${again.join('·')} (앞 선택 ${exp.join('·')})`);
    }
    closeDialog();
    // 표시 설정(고르면 바로 적용): 닫았다 다시 열면 지금 값 — 끝에 원래 값으로
    app.showDisplaySettings();
    const was = dlgSelect('소수 자리')!.value;
    const to = was === '3' ? '4' : '3';
    pick('소수 자리', to);
    document.querySelector<HTMLButtonElement>('dialog .dlg-close')!.click();
    app.showDisplaySettings();
    const now = dlgSelect('소수 자리')!.value;
    pick('소수 자리', was);
    closeDialog();
    if (now !== to) bad.push(`표시 설정: 소수 자리 ${to}을 고르고 닫았다 다시 열면 ${now}`);
    await settle();
    expect([first, bad, uncaught]).toEqual([['2', 'theme', 'on'], [], []]);
  }, 30_000);

  it('3.3.7 단면: 켜진 동안 다른 축(막대의 축 버튼)을 보고 돌아오면 그 축의 앞 위치·뒤집기, 끄고 다시 켜면 처음(가운데·+쪽)', async () => {
    if (!app?.doc) {
      await boot('/');
      await openSample();
    }
    const v = app.viewer!;
    const st = (): string => {
      const s = v.section;
      return s ? `${s.axis ?? '면'} ${s.t.toFixed(3)} ${s.flip ? '뒤집음' : '+쪽'}` : '꺼짐';
    };
    const axisBtn = (a: string): HTMLButtonElement => [...root.querySelectorAll<HTMLButtonElement>('.section-bar .seg-btn')].find((b) => b.textContent === a)!;
    app.setSectionAxis('x');
    app.setSectionPosition(0.2);
    v.flipSection(true);
    axisBtn('Y').click();
    app.setSectionPosition(0.7);
    axisBtn('X').click();
    const x = st();
    axisBtn('Y').click();
    const y = st();
    root.querySelector<HTMLButtonElement>('.section-bar [aria-label="단면 끄기"]')!.click();
    const off = st();
    app.setSectionAxis('x');
    const fresh = st();
    app.setSectionAxis(null);
    await settle();
    const bad: string[] = [];
    if (x !== 'x 0.200 뒤집음') bad.push(`단면: X(0.2·뒤집음)에서 Y를 보고 X로 돌아오면 ${x}`);
    if (y !== 'y 0.700 +쪽') bad.push(`단면: Y(0.7)에서 X를 보고 Y로 돌아오면 ${y}`);
    expect([bad, off, fresh, uncaught]).toEqual([[], '꺼짐', 'x 0.500 +쪽', []]);
  }, 30_000);

  it('3.2.6 휴대폰(손가락·좁은 화면 — 시트): 시작 화면·문서 화면·시트를 연 화면에서 넓은 화면과 같은 차례, 도움 링크가 숨지 않고 키 도움말은 표준 뷰 메뉴 끝', async () => {
    g.matchMedia = media(true);
    try {
      await boot('/');
      const phone = !!(app as unknown as { phone: MediaQueryList | null }).phone?.matches;
      const start = order();
      await openSample();
      const doc = order();
      app.togglePanel(true);
      await settle();
      const sheet = order();
      const kh = keyHelp();
      expect([phone, start, doc, sheet, kh, uncaught]).toEqual([true, ORDER, ORDER, ORDER, '끝', []]);
    } finally {
      g.matchMedia = media(false);
    }
  }, 30_000);
});
