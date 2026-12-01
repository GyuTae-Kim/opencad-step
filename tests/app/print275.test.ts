// @vitest-environment jsdom
/**
 * 275차(재발 막기): 브라우저 인쇄(Ctrl+P·⌘P·브라우저 메뉴 인쇄) 견딤 — 사용자는 모형·속성 표를 종이·PDF로 남기려고 인쇄를 누른다(리드가 적어 둔 기준).
 * (가) 3D 보기(WebGL 캔버스 — 코어가 그린 뒤 버퍼를 비우고(preserveDrawingBuffer: false — 코어 설정) 인쇄 쪽 비율로 늘어난다)가 빈 칸·찌그러진 그림으로 찍히면 어김:
 *     인쇄 동안 지금 화면 그림(화면 밖 그리기 — 그림 저장과 같은 코어 길 renderImage, 덧그림 포함·뷰 큐브 제외)을 3D 보기 맨 위에 두고 인쇄 뒤 걷는다.
 * (나) 앱 덮개·메뉴·알림(대화 상자·메뉴·알림·끌어 놓기 덮개·여는 중 카드)이 모형·표 위에 찍히면 어김 — @media print에서 숨긴다.
 * (다) 어두운 테마의 밝은 글이 흰 종이(브라우저는 바탕색을 기본으로 찍지 않는다)에서 거의 안 보이면 어김 — 어두운 테마 색은 화면에서만(인쇄는 밝은 테마 색 — 바탕을 찍어도 읽힌다).
 * (라) 앱 골격은 쪽 높이 한 쪽(100dvh를 쪽보다 길게 셈하는 브라우저에서 아래가 잘리지 않게). 높이를 풀면 3D 보기(안이 절대 자리 하나)가 0px이라 풀지 않는다 —
 *     패널 굴림 칸(속성 표·나무 가상 목록)의 안 보이는 줄을 찍을지는 모양 결정(보고 둠).
 * (마) 인쇄 뒤 화면이 그대로 — 인쇄 동안 쪽 폭으로 다시 잰 화면 질의(휴대폰 ↔ 넓은 화면 — Chrome은 인쇄를 시작할 때 질의 change를 돌리고 인쇄 뒤 되돌린다)가
 *     패널을 여닫거나 초점을 옮기지 않고, 카메라·고른 것이 그대로.
 * - 1부 소스 글: 스타일시트 @media print 덩이(숨김 선택자·쪽 높이·인쇄 그림)·어두운 테마 덩이가 화면에서만인지·인쇄에서 쓰는 글 색이 흰 종이 위 4.5:1 넘는지, 앱 듣기 줄.
 *   어긴 칸 목록 전체를 메시지로 낸다(고치기 전 N → 고친 뒤 0).
 * - 2부 실제 앱(StepApp — jsdom, main.ts 차례: 앱 → 번역층 → start, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로 — bfcache274 꼴):
 *   jsdom은 인쇄·배치를 하지 않으니 브라우저 차례(beforeprint → 쪽 폭 질의 change → 인쇄 → afterprint → 화면 폭 질의 change)대로 사건을 보내고,
 *   인쇄 그림은 코어 renderImage가 돌려준 값(가짜 화소 — 가짜 WebGL 환경에는 ImageData가 없다)만 본다.
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저(274차와 같은 목록). 13번: 기다림은 마감 안 DOM 조용함뿐. 12번: src를 소스 글로 읽는다.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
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
const SRC: [file: string, text: string][] = tsFiles('src').map((f) => [f, read(f)]);
const CSS = read('src/app/styles.css');
const APP = read('src/app/app.ts');
const SHOT = read('src/app/imagedlg.ts');

// ───────────────────────── 1부: 소스 글 ─────────────────────────

/** at 자리 뒤 첫 「{」부터 짝이 맞는 「}」까지의 안쪽 글 */
function inner(text: string, at: number): string {
  const open = text.indexOf('{', at);
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === '{') depth++;
    else if (text[i] === '}' && --depth === 0) return text.slice(open + 1, i);
  }
  return '';
}
/** 덩이 안 규칙(선택자 목록 — 주석·빈칸을 고른 꼴, 선언 글) — 안에 덩이가 없는 덩이만 */
function rules(block: string): [string[], string][] {
  return [...block.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => [
    m[1]!
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .split(',')
      .map((s) => s.trim().replace(/\s+/g, ' ')),
    m[2]!.replace(/\s+/g, ' ').trim(),
  ]);
}
const PRINT_AT = [...CSS.matchAll(/@media print \{/g)].map((m) => m.index!);
const PRINT = PRINT_AT.length === 1 ? rules(inner(CSS, PRINT_AT[0]!)) : [];
/** 인쇄 덩이에 sel 선택자가 든 규칙이 re 선언을 가졌는가 */
const decl = (sel: string, re: RegExp): boolean => PRINT.some(([s, d]) => s.includes(sel) && re.test(d));
/** 숨길 덮개·메뉴·알림(대화 상자·메뉴·알림·끌어 놓기 덮개·여는 중 카드) */
const HIDE = ['.menu', '.dlg', '.toasts', '.drop-hint', '.busy'];
/** 어두운 테마 변수 덩이가 화면에서만(@media screen 안 — 줄 머리에 두어 contrast 시험이 같은 덩이를 읽는다) */
const DARK_SCREEN = /@media screen \{\n:root\[data-theme='dark'\] \{/;

/** 테마 덩이(:root, :root[data-theme='dark'])의 --이름: 값(contrast 시험 꼴) */
function tokens(selector: RegExp): Record<string, string> {
  const m = selector.exec(CSS);
  if (!m) throw new Error(`no block ${selector}`);
  const body = CSS.slice(m.index + m[0].length, CSS.indexOf('\n}', m.index));
  return Object.fromEntries([...body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((t) => [t[1]!, t[2]!.trim()]));
}
const hex = (s: string): number[] => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
const lum = (c: number[]): number =>
  [0.2126, 0.7152, 0.0722].reduce((a, w, i) => {
    const v = c[i]! / 255;
    return a + w * (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  }, 0);
/** 흰 종이 위 대비 */
const onPaper = (s: string): number => 1.05 / (lum(hex(s)) + 0.05);

describe('275차 감사 표(소스 글): 인쇄에 닿는 자리', () => {
  it('(가)(나)(라) 스타일시트 @media print 덩이 하나: 덮개·메뉴·알림 다섯 숨김, 앱 골격 쪽 높이, 인쇄 그림(비율 그대로 — 있으면 코어 캔버스 숨김), 화면에서는 인쇄 그림 숨김', () => {
    const need: [string, boolean][] = [
      ['@media print 덩이 하나', PRINT_AT.length === 1],
      ...HIDE.map((s): [string, boolean] => [`(나) ${s} 숨김(display: none !important)`, decl(s, /display: none !important/)]),
      ['(라) 앱 골격 쪽 높이(#app.app height: 100%)', decl('#app.app', /(?:^|; )height: 100%(?:;|$)/)],
      ['(가) 인쇄 그림 보임(.v3d > .print-shot display: block)', decl('.v3d > .print-shot', /display: block/)],
      ['(가) 인쇄 그림 비율 그대로(object-fit: contain)', decl('.v3d > .print-shot', /object-fit: contain/)],
      ['(가) 그림이 있으면 코어 캔버스 숨김', decl('.v3d:has(> .print-shot) > canvas:not(.print-shot)', /visibility: hidden/)],
      ['(가) 화면에서는 인쇄 그림 숨김(덩이 밖)', /\n\.print-shot \{\n {2}display: none;\n\}/.test(CSS)],
    ];
    expect(need.filter(([, ok]) => !ok).map(([n]) => n)).toEqual([]);
    // 높이를 풀지 않는다(html·body·앱 골격 height: auto면 3D 보기 — 안이 절대 자리 하나 — 가 0px)
    expect(PRINT.filter(([s, d]) => s.some((x) => /^(?:html|body|#app\.app)$/.test(x)) && /height: auto/.test(d)).map(([s]) => s.join(','))).toEqual([]);
  });

  it('(다) 어두운 테마 색은 화면에서만 — 인쇄에서 쓰는 글 색(글·흐린 글·옅은 글)이 흰 종이 위 4.5:1 넘는다(고치기 전 어두운 테마의 밝은 글 1.2~2.6:1)', () => {
    const screenOnly = DARK_SCREEN.test(CSS);
    const light = tokens(/^:root \{/m);
    const print = screenOnly ? light : { ...light, ...tokens(/^:root\[data-theme='dark'\] \{/m) };
    const low = ['--text', '--text-dim', '--text-faint'].map((k): [string, number] => [`${k} ${print[k]}`, onPaper(print[k]!)]).filter(([, c]) => c < 4.5);
    expect([screenOnly, low.map(([k, c]) => `${k} ${c.toFixed(2)}:1`)]).toEqual([true, []]);
    // 어두운 테마 덩이는 하나뿐(다른 자리에 어두운 색을 두지 않았다 — data-theme은 이 덩이만)
    expect(CSS.match(/data-theme='dark'/g)).toHaveLength(1);
    // 셈이 헛돌지 않는지: 어두운 테마 글은 흰 종이에서 4.5:1 밑이다
    expect(onPaper(tokens(/^:root\[data-theme='dark'\] \{/m)['--text']!)).toBeLessThan(1.5);
  });

  it('앱 듣기 줄: 인쇄 사건 듣기는 창에 하나씩(앱 bindWindow), 인쇄 그림은 동기 길(renderImage — 비동기 toBlob은 인쇄에 늦다), window.print·toDataURL 0', () => {
    const count = (re: RegExp): Record<string, number> => Object.fromEntries(SRC.map(([f, t]): [string, number] => [f, t.match(re)?.length ?? 0]).filter(([, n]) => n > 0));
    expect([count(/addEventListener\('beforeprint'/g), count(/addEventListener\('afterprint'/g), count(/window\.print\(|toDataURL\(/g)]).toEqual([{ 'src/app/app.ts': 1 }, { 'src/app/app.ts': 1 }, {}]);
    expect([
      APP.includes("window.addEventListener('beforeprint', () => {"),
      APP.includes('if (this.doc && this.viewer) unshot = this.ent?.printShot(this.viewer) ?? null;'),
      APP.includes("window.addEventListener('afterprint', unprint);"),
      // 282차: 같은 줄 끝에 화면 자판 거름(폭이 그대로이고 글 칸 초점이면 패널을 여닫지 않음 — softkeyboard282)
      APP.includes('if (printing || this.phone?.matches === was || (innerWidth === wide && isTextTarget(document.activeElement))) return;'),
      SHOT.includes('const px = v.renderImage();'),
      SHOT.includes('v.canvas.parentElement!.append(c);'),
    ]).toEqual(Array(6).fill(true));
  });
});

// ───────────────────────── 2부: 실제 앱 ─────────────────────────

const NARROW = '(max-width: 759.98px)';
const PHONE = `${NARROW}, (pointer: coarse) and (max-height: 499.98px)`;
type ChangeFn = (e: { matches: boolean; media: string }) => void;
/** 질의 글 → 목록(같은 질의는 한 목록 — 앱 생성자가 만든 것을 resize.ts도 쓴다) */
const lists = new Map<string, { matches: boolean; fns: Set<ChangeFn> }>();
function fakeMatchMedia(q: string): unknown {
  let l = lists.get(q);
  if (!l) lists.set(q, (l = { matches: false, fns: new Set() }));
  const list = l;
  return {
    get matches() {
      return list.matches;
    },
    media: q,
    onchange: null,
    addEventListener: (t: string, fn: ChangeFn) => void (t === 'change' && list.fns.add(fn)),
    removeEventListener: (t: string, fn: ChangeFn) => void (t === 'change' && list.fns.delete(fn)),
    addListener: (fn: ChangeFn) => void list.fns.add(fn),
    removeListener: (fn: ChangeFn) => void list.fns.delete(fn),
    dispatchEvent: () => true,
  };
}
/** 화면(또는 인쇄 쪽) 폭이 좁은지 — 좁음·휴대폰 질의를 바꾸고, 브라우저처럼 값이 바뀐 목록에만 change */
function setNarrow(on: boolean): void {
  for (const q of [NARROW, PHONE]) {
    const l = lists.get(q);
    if (!l || l.matches === on) continue;
    l.matches = on;
    for (const fn of [...l.fns]) fn({ matches: on, media: q });
  }
}
/** 브라우저 인쇄 차례(Chrome): beforeprint → 쪽 폭(A4 약 718 CSS px — 좁음)으로 다시 잰 질의 change → (인쇄) → afterprint → 화면 폭 질의 change. 인쇄 동안 본 것을 돌려준다 */
function print<T>(during: () => T): T {
  window.dispatchEvent(new Event('beforeprint'));
  setNarrow(true);
  const seen = during();
  window.dispatchEvent(new Event('afterprint'));
  setNarrow(false);
  return seen;
}

/** 해석 워커 대신(화면 쪽 — bfcache274 꼴: 같은 해석 함수) */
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

type G = Record<string, unknown>;
const g = globalThis as unknown as G;

describe('275차 실제 앱: 인쇄 동안 3D 보기는 지금 화면 그림으로 바뀌었다 걷히고, 인쇄 뒤 패널·초점·카메라·고른 것이 그대로', () => {
  let root: HTMLElement;
  let app: StepApp;
  let unlocalize: (() => void) | null = null;
  const saved = {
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
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(274차와 같은 목록 — 맨 위 곁효과는 뷰어 조각의 warmMerging 하나)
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
    // jsdom에 없는 ResizeObserver는 하는 일 없는 꼴로, matchMedia는 바꿀 수 있는 목록(넓은 화면에서 시작 — 패널이 열린다)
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
    // main.ts와 같은 차례: 앱 → 번역층 → start
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    unlocalize = await installLocalization(root);
    await app.start();
    await settle();
  });

  afterAll(() => {
    closeMenu();
    closeDialog();
    unlocalize?.();
    root.remove();
    process.off('unhandledRejection', onRejection);
    process.off('uncaughtException', onException);
    window.removeEventListener('error', onWindowError);
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
    lists.clear();
  });

  const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  /** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, 266차 extremes265 꼴: 조용함은 그림 두 번 전부터 잰다) */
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

  it('문서가 없을 때(시작 화면) 인쇄하면 그림을 만들지 않고 패널·문서가 그대로', () => {
    const before = app.panelOpen;
    const during = print(() => root.querySelector('.print-shot'));
    expect([during, root.querySelector('.print-shot'), app.doc, app.panelOpen]).toEqual([null, null, null, before]);
  });

  it('(가) 고침 F1 — 인쇄 동안 3D 보기 맨 위에 지금 화면 그림(renderImage — 선택 없음: 화면 크기·바탕·덧그림 담기)을 두고 인쇄 뒤 걷는다, 카메라·고른 것 그대로. 그리지 못하면(문맥 잃음) 그림 없이 인쇄 그대로', async () => {
    expect(await app.openSample()).toBe(true);
    await settle();
    app.selectKey('0');
    await settle();
    const v = app.viewer!;
    // 가짜 화소(8 × 6 — 코어가 화면 밖에서 그려 읽은 값 자리)
    const px = { width: 8, height: 6, data: new Uint8ClampedArray(8 * 6 * 4), colorSpace: 'srgb' } as unknown as ImageData;
    const spy = vi.spyOn(v, 'renderImage').mockReturnValue(px);
    const cam = JSON.stringify(v.getCamera());
    const sel = app.doc!.selKey;
    try {
      const during = print(() => {
        const s = root.querySelector<HTMLCanvasElement>('.v3d > .print-shot');
        return [!!s, s?.parentElement?.lastElementChild === s, s?.width, s?.height, s?.getAttribute('aria-hidden')];
      });
      expect([during, spy.mock.calls, root.querySelector('.print-shot'), JSON.stringify(v.getCamera()) === cam, app.doc!.selKey, sel]).toEqual([[true, true, 8, 6, 'true'], [[]], null, true, '0', '0']);
      // 두 번째 인쇄도 하나만(앞 그림이 남지 않는다)
      const again = print(() => root.querySelectorAll('.print-shot').length);
      spy.mockImplementation(() => {
        throw new Error('3D 보기 문맥이 없어 그림을 만들 수 없습니다');
      });
      const lost = print(() => root.querySelector('.print-shot'));
      expect([again, lost, spy.mock.calls.length, root.querySelector('.print-shot')]).toEqual([1, null, 3, null]);
    } finally {
      spy.mockRestore();
    }
  }, 30_000);

  it('(마) 고침 F4 — 인쇄 동안 쪽 폭으로 다시 잰 질의(좁음)와 인쇄 뒤 돌아온 질의가 닫아 둔 패널을 열지 않고, 열린 패널을 닫거나 그 안 초점을 옮기지 않는다 — 인쇄가 아닌 화면 바뀜은 그대로(261차)', () => {
    const tool = root.querySelector<HTMLElement>('.toolbar [data-tool=panel]')!;
    // 넓은 화면에서 사용자가 패널을 닫아 둠
    app.togglePanel(false, false);
    const closed = print(() => app.panelOpen);
    const afterClosed = app.panelOpen;
    // 패널을 열고 초점을 고른 패널 탭에
    app.togglePanel(true, false);
    const tab = root.querySelector<HTMLElement>('.panel .tabs .tab.active')!;
    tab.focus();
    const opened = print(() => [app.panelOpen, document.activeElement === tab]);
    const afterOpened = [app.panelOpen, document.activeElement === tab];
    // 인쇄가 아닌 화면 바뀜(휴대폰 폭으로): 패널을 닫고 초점은 도구 막대 패널 단추로, 다시 넓어지면 연다(261차 F3 그대로)
    setNarrow(true);
    const phone = [app.panelOpen, document.activeElement === tool];
    setNarrow(false);
    expect([closed, afterClosed, opened, afterOpened, phone, app.panelOpen]).toEqual([false, false, [true, true], [true, true], [false, true], true]);
  });

  it('처음부터 잡히지 않은 약속 거부·예외가 없다', () => {
    expect(uncaught).toEqual([]);
  });
});
