// @vitest-environment jsdom
/**
 * 341차(재발 막기 — NC 330차와 같은 주제): AltGr·Option 글자 입력 견딤. 독일어(앱 다섯 언어 가운데 하나)·폴란드어·헝가리어 등 자판은 @ { } [ ] \ | € ~를
 * AltGr로 친다 — 윈도 브라우저는 AltGr를 ctrlKey + altKey로 보내고(getModifierState('AltGraph') 참), Mac은 Option(⌥ — altKey)+글자로 특수 글자(key = 그 글자)를 친다.
 * Ctrl 단축키 판정이 ctrlKey만 보면 입력 칸에서 그 글자를 칠 수 없고(WCAG 2.1.1), Ctrl+글자·한 글자 단축키(2.1.4)가 AltGr·Option 조합에서 먹을 수 있다.
 * - 키 처리기 표(README 개발 341차 문단·.runtime 표 K1~K16 — 키 듣개 17자리): 글자 단축키를 맞추는 자리 셋(keys.ts routeKey·app.ts 창 캡처·treeview.ts findToFilter)이
 *   Alt가 있는 키를 넘기는 줄만 고정한다(듣개 수·자리 셈은 고정하지 않음 — 처리기를 더해도 이 시험은 깨지지 않게; 듣개 셈은 listeners252·ime263이 본다).
 * - 순수: routeKey — AltGr·Option 글자·Ctrl+Alt+글자는 어느 자리(문서·글 칸·3D 보기 밖 한 글자 끔·메뉴·라디오·모달·문서 없음)에서도 할 일 없음, Alt(⌥)+글자 할 일 0(④).
 * - 실제 앱(StepApp — jsdom, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로 — inputs334·ime263 꼴): ① 윈도 AltGr 꼴 ② Mac Option 꼴을 글 칸 넷
 *   (모델 트리 거르기·단면 위치·분해 거리·밀도 직접 입력 — inputs334 칸 표)과 select(속성 재질·표시 설정·그림 저장 대화 상자)에서 넣어 앱 단축키를 부르지 않고
 *   defaultPrevented 거짓·초점 그대로인지, ③ 문서·3D 보기·도구 막대·나무 줄에서 AltGr 글자·Ctrl+Alt+글자(그 키에 AltGr 글자가 없는 배열)·Option 글자가 앱 단축키
 *   (열기·분해 되돌리기·다시 하기·거르기 칸·숨기기·격리·홈·격자·코어 보기 키)를 부르지 않는지(라틴 Ctrl+O·H·Ctrl+Z·F는 그대로 듣는지 함께 — 헛돌지 않게),
 *   ④ aria-keyshortcuts에 Alt+ 조합 0(생기면 Mac Option에서 key가 특수 글자라 code로 맞춰야 한다). 어긴 것 목록 전체를 메시지로(칸·글자·불린 단축키).
 * - 341차 결과: 어김 0(고치기 전부터 통과 — 고칠 것 없음). jsdom이 init의 modifierAltGraph를 getModifierState로 돌려주는지는 stderr 한 줄([r341]).
 * - 셈 밖: 코어 키(캔버스 handleKey — Ctrl·⌘·Alt가 있으면 돌아섬, 앱은 Alt 있는 키를 넘기지 않음), site-kit 언어 메뉴, 브라우저 기본 단축키.
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 마감 안 DOM 조용함·vi.waitFor뿐. 18·19번: 파일 끝에 전역·가짜를 되돌리고
 *   앱 시계는 setupFiles(tests/file-end-timers.ts)가 비운다. 26번: 자식 셸 없음.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { type PanelTab, productKeyOf } from '../../src/app/doc';
import { parseStepFile } from '../../src/app/job';
import { type KeyInput, routeKey, shortcutKey } from '../../src/app/keys';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { errorText, type ParseOptions } from '../../src/app/protocol';
import { fake2d, fakeGL } from './fakeview';

const ROOT = join(__dirname, '../..');
const read = (f: string): string => readFileSync(join(ROOT, f), 'utf8');
/** 어긴 것 목록을 한 번에(비어야 통과) */
const none = (what: string, bad: string[]): void => expect(bad, `${what} — 어긴 것 ${bad.length}:\n${bad.join('\n')}`).toEqual([]);

// ───────────────────────── 넣어 볼 키 ─────────────────────────

interface Combo {
  form: string;
  init: KeyboardEventInit;
  /** 윈도 AltGr 꼴 — getModifierState('AltGraph') 참 */
  altGraph?: boolean;
}
/** ① 윈도 AltGr(ctrlKey + altKey): 독일어 자판 @ { [ ] } \ € | ~, 폴란드어 ó·ż, 헝가리어 [(KeyF 자리 — Ctrl+F 자리) */
const ALTGR: [key: string, code: string][] = [
  ['@', 'KeyQ'],
  ['{', 'Digit7'],
  ['[', 'Digit8'],
  [']', 'Digit9'],
  ['}', 'Digit0'],
  ['\\', 'Minus'],
  ['€', 'KeyE'],
  ['|', 'IntlBackslash'],
  ['~', 'BracketRight'],
  ['ó', 'KeyO'],
  ['ż', 'KeyZ'],
  ['[', 'KeyF'],
];
/** ② Mac Option(altKey, key = 특수 글자): 독일어 Mac @(L)·€(E)·[(5)·](6)·{(8)·}(9)·|(7)·\(⇧7)·~(N), 단축키 자리 글자 ƒ(F)·ª(H)·⁄(I)·ø(O)·Ω(Z — 라틴 밖 글자라 shortcutKey가 z로)·¥(Y)·¡(1)·π(P) */
const OPTION: [key: string, code: string, shift?: boolean][] = [
  ['@', 'KeyL'],
  ['€', 'KeyE'],
  ['[', 'Digit5'],
  [']', 'Digit6'],
  ['{', 'Digit8'],
  ['}', 'Digit9'],
  ['|', 'Digit7'],
  ['\\', 'Digit7', true],
  ['~', 'KeyN'],
  ['ƒ', 'KeyF'],
  ['ª', 'KeyH'],
  ['⁄', 'KeyI'],
  ['ø', 'KeyO'],
  ['Ω', 'KeyZ'],
  ['¥', 'KeyY'],
  ['¡', 'Digit1'],
  ['π', 'KeyP'],
];
/** ③ Ctrl+Alt+라틴 글자(그 키에 AltGr 글자가 없는 배열은 key가 바탕 글자 그대로) — 앱 단축키 Ctrl+O·Z·Y·F와 한 글자 H·I·1 자리 */
const CTRL_ALT: [key: string, code: string][] = [
  ['o', 'KeyO'],
  ['z', 'KeyZ'],
  ['y', 'KeyY'],
  ['f', 'KeyF'],
  ['h', 'KeyH'],
  ['i', 'KeyI'],
  ['1', 'Digit1'],
];
const WIN: Combo[] = ALTGR.map(([key, code]) => ({ form: `AltGr+${code}(${key})`, init: { key, code, ctrlKey: true, altKey: true }, altGraph: true }));
const MAC: Combo[] = OPTION.map(([key, code, shift]) => ({ form: `⌥${shift ? '⇧' : ''}+${code}(${key})`, init: { key, code, altKey: true, shiftKey: !!shift } }));
const CA: Combo[] = CTRL_ALT.map(([key, code]) => ({ form: `Ctrl+Alt+${code}(${key})`, init: { key, code, ctrlKey: true, altKey: true } }));

/** jsdom KeyboardEvent가 init의 modifierAltGraph를 getModifierState로 돌려주는지('init') 아니면 그 사건에만 덮었는지('defineProperty') */
let altGraphWay = '';
/** 키 사건 하나(창까지 오르고 막을 수 있게). AltGr 꼴은 getModifierState('AltGraph') 참 */
function kev(c: Combo): KeyboardEvent {
  const e = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...c.init, ...(c.altGraph ? { modifierAltGraph: true } : {}) });
  if (c.altGraph) {
    if (e.getModifierState('AltGraph')) altGraphWay ||= 'init';
    else {
      Object.defineProperty(e, 'getModifierState', { value: (k: string): boolean => k === 'AltGraph' || (k === 'Control' && e.ctrlKey) || (k === 'Alt' && e.altKey) });
      altGraphWay ||= 'defineProperty';
    }
  }
  return e;
}

// ───────────────────────── 키 처리기 표(좁게) ─────────────────────────

/** 글자 단축키를 맞추는 자리 셋 — Alt가 있는 키를 넘기는 줄(README 341차 표 K1·K2·K4) */
const GUARDS: [id: string, file: string, what: string, line: RegExp][] = [
  ['K1', 'src/app/keys.ts', 'routeKey — Ctrl/⌘+O·Z·Y는 Alt가 없을 때만, 그 밖 Ctrl·⌘·Alt가 있으면 할 일 없음', /if \(mod && !k\.alt && \(k\.key === 'o'[\s\S]*?if \(mod \|\| k\.alt\) return null;/],
  ['K2', 'src/app/app.ts', '창 캡처 — Ctrl·⌘·Alt가 있으면 분해 거리 글쇠·방향 잠금 키로 보지 않음', /if \(this\.tangentShift\(ev\) \|\| ev\.ctrlKey \|\| ev\.metaKey \|\| ev\.altKey \|\| ev\.key === 'Shift'\) return;/],
  ['K4', 'src/app/treeview.ts', 'findToFilter — Alt·Shift가 있으면 거르기 칸으로 가지 않음', /ev\.defaultPrevented \|\| ev\.altKey \|\| ev\.shiftKey \|\| !\(ev\.ctrlKey \|\| ev\.metaKey\)/],
];

describe('341차 키 처리기 표·순수 판정', () => {
  it('글자 단축키를 맞추는 자리 셋이 Alt가 있는 키를 넘긴다(그 줄만 — 듣개 수는 고정하지 않음)', () => {
    none('Alt 넘김 줄', GUARDS.filter(([, file, , line]) => !line.test(read(file))).map(([id, file, what]) => `${id} ${file}: ${what}`));
  });

  it('routeKey: AltGr·Option 글자·Ctrl+Alt+글자는 어느 자리에서도 할 일 없음, Alt(⌥)+글자·숫자·이름 키 할 일 0 — 같은 자리 라틴 Ctrl+O·H·Ctrl+Z·Ctrl+Y는 그대로', () => {
    const places: [string, Partial<KeyInput>][] = [
      ['문서', {}],
      ['글 칸', { inText: true }],
      ['3D 보기 밖(한 글자 끔)', { viewOnly: true }],
      ['메뉴 항목', { control: 'menu' }],
      ['라디오', { control: 'radio' }],
      ['모달', { modal: true }],
      ['문서 없음', { hasDoc: false }],
    ];
    const bad: string[] = [];
    for (const c of [...WIN, ...MAC, ...CA])
      for (const [where, p] of places) {
        const i = c.init;
        const a = routeKey({ key: shortcutKey({ key: i.key!, code: i.code! }), ctrl: !!i.ctrlKey, meta: false, alt: !!i.altKey, shift: !!i.shiftKey, hasDoc: true, ...p });
        if (a) bad.push(`${where} ${c.form} → ${a}`);
      }
    for (const key of [...'abcdefghijklmnopqrstuvwxyz0123456789', 'F7', 'Home', 'Escape', 'ArrowLeft'])
      for (const shift of [false, true]) {
        const a = routeKey({ key, alt: true, shift, hasDoc: true });
        if (a) bad.push(`Alt${shift ? '+Shift' : ''}+${key} → ${a}`);
      }
    none('routeKey', bad);
    expect([routeKey({ key: 'o', ctrl: true, hasDoc: true }), routeKey({ key: 'h', hasDoc: true }), routeKey({ key: 'z', ctrl: true, hasDoc: true }), routeKey({ key: 'y', ctrl: true, hasDoc: true })]).toEqual(['open', 'hide', 'undo', 'redo']);
  });
});

// ───────────────────────── 실제 앱 ─────────────────────────

/** 해석 워커 대신(같은 해석 함수 — inputs334 꼴) */
class FakeWorker {
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  terminated = false;
  postMessage(m: { id: number; type: string; name?: string; bytes?: ArrayBuffer; options?: ParseOptions }): void {
    const say = (data: unknown): void => void (!this.terminated && this.onmessage?.({ data }));
    if (m.type === 'parse')
      setTimeout(
        () =>
          void parseStepFile(m.name!, m.bytes!, () => {}, m.options).then(
            (result) => {
              packSceneNormals(result.scene);
              say({ id: m.id, type: 'done', result });
            },
            (e: unknown) => say({ id: m.id, type: 'error', message: String(e) }),
          ),
        0,
      );
    else if (m.type === 'surfaces') setTimeout(() => say({ id: m.id, type: 'surfaces', data: null }), 0);
    else if (m.type === 'props') setTimeout(() => say({ id: m.id, type: 'props', results: [], done: 0, total: 0, finished: true, timedOut: 0, ms: 0 }), 0);
  }
  terminate(): void {
    this.terminated = true;
  }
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
/** 넓은 화면 마우스(앱이 듣는 질의 — 모두 아님) */
function fakeMatchMedia(media: string): unknown {
  return { media, matches: false, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {} };
}
/** 칸 이름(inputs334 칸 표 이름, select는 aria-label) */
function nameOf(el: HTMLElement): string {
  if (el.matches('input.tree-filter')) return '모델 트리 거르기';
  if (el.matches('input.section-num')) return '단면 위치(숫자)';
  if (el.matches('input.explode-num')) return '분해 거리';
  if (el.matches('input.dlg-input')) return el.getAttribute('aria-label') ?? '(이름 없는 대화 칸)';
  return `${el.tagName.toLowerCase()} ${el.getAttribute('aria-label') ?? el.className}`;
}
const FIELDS = 'input.tree-filter, input.section-num, input.explode-num, input.dlg-input, select';

describe('341차 실제 앱: AltGr·Option 글자가 글 칸에서 막히거나 앱 단축키로 먹히지 않는다', () => {
  let root: HTMLElement;
  let app: StepApp;
  const saved = { worker: g.Worker, getContext: HTMLCanvasElement.prototype.getContext, rect: Element.prototype.getBoundingClientRect, ro: g.ResizeObserver, mm: g.matchMedia };
  const panel = (): { setTab(t: PanelTab): void } => (app as unknown as { panel: { setTab(t: PanelTab): void } }).panel;
  /** 잡히지 않은 약속 거부·예외(process·창) */
  const uncaught: string[] = [];
  const onRejection = (r: unknown): void => void uncaught.push(`unhandledRejection: ${errorText(r)}`);
  const onException = (e: unknown): void => void uncaught.push(`uncaughtException: ${errorText(e)}`);
  const onWindowError = (ev: ErrorEvent): void => void uncaught.push(`window error: ${ev.message}`);

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(inputs334·ime263과 같은 목록)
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
    history.replaceState(null, '', '/');
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    await app.start();
    await settle();
    if (!(await app.openSample())) throw new Error('예제가 열리지 않음');
    await settle();
  });

  afterAll(() => {
    closeMenu();
    closeDialog();
    root?.remove();
    document.body.replaceChildren();
    history.replaceState(null, '', '/');
    process.off('unhandledRejection', onRejection);
    process.off('uncaughtException', onException);
    window.removeEventListener('error', onWindowError);
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
    process.stderr.write(`[r341] jsdom getModifierState('AltGraph'): ${altGraphWay || '안 씀'}\n`);
  });

  /** 앱이 받은 단축키 — 앱 함수(열기·격자·숨기기·격리·홈)와 분해 되돌리기·다시 하기는 기록만, 코어 키는 받았을 때(handleKey 참)만 적는다(거두는 함수를 돌려준다) */
  const did: string[] = [];
  function record(): () => void {
    const a = app as unknown as G;
    const names = ['pickFile', 'toggleGrid', 'hideSelection', 'isolateSelection', 'goHome'];
    for (const m of names) a[m] = () => (did.push(m), true);
    const v = app.viewer!;
    const own = v as unknown as G;
    const hk = v.handleKey.bind(v);
    own.handleKey = (e: KeyboardEvent): boolean => {
      const r = hk(e);
      if (r) did.push(`코어 ${e.key}`);
      return r;
    };
    const t = app.tweakTool as unknown as G | null;
    if (t) {
      t.undo = () => (did.push('undo'), true);
      t.redo = () => (did.push('redo'), true);
    }
    return () => {
      for (const m of names) Reflect.deleteProperty(a, m);
      Reflect.deleteProperty(own, 'handleKey');
      if (t) {
        Reflect.deleteProperty(t, 'undo');
        Reflect.deleteProperty(t, 'redo');
      }
    };
  }
  /** 그 자리에서 키를 누른 결과(받은 단축키·기본 동작을 막았는지·초점이 옮겨 갔는지) */
  function press(t: Element, c: Combo): { did: string[]; prevented: boolean; moved: boolean } {
    did.length = 0;
    const before = document.activeElement;
    const e = kev(c);
    t.dispatchEvent(e);
    return { did: [...did], prevented: e.defaultPrevented, moved: document.activeElement !== before };
  }
  /** 어긴 것: 앱 단축키를 불렀거나·막았거나·초점을 옮김 */
  function judge(where: string, t: Element, list: Combo[], bad: string[]): void {
    for (const c of list) {
      const r = press(t, c);
      if (r.did.length) bad.push(`${where} ${c.form}: 앱 단축키 ${r.did.join('·')}`);
      if (r.prevented) bad.push(`${where} ${c.form}: defaultPrevented(글자를 칠 수 없음)`);
      if (r.moved) bad.push(`${where} ${c.form}: 초점이 ${(document.activeElement as HTMLElement | null)?.className || document.activeElement?.tagName}(으)로 옮겨 감`);
    }
  }
  const blur = (): void => (document.activeElement as HTMLElement | null)?.blur?.();
  /** 지금 화면의 글 칸·select마다 ①②(코어 안 칸 빼고) — 만난 칸 이름을 돌려준다 */
  function fields(screen: string, bad: string[]): string[] {
    const met: string[] = [];
    const undo = record();
    try {
      for (const el of document.querySelectorAll<HTMLElement>(FIELDS)) {
        if (el.closest('.viewer-host')) continue;
        const name = nameOf(el);
        met.push(name);
        el.focus();
        judge(`${screen} ${name} ①`, el, WIN, bad);
        judge(`${screen} ${name} ②`, el, MAC, bad);
      }
    } finally {
      undo();
      blur();
    }
    return met;
  }

  it('①② 글 칸(거르기·단면 위치·밀도)과 select(속성 재질·표시 설정·그림 저장): 윈도 AltGr·Mac Option 글자가 앱 단축키를 부르지 않고 막히지 않으며 초점 그대로', async () => {
    const bad: string[] = [];
    const met: string[] = [];
    panel().setTab('tree');
    await settle();
    met.push(...fields('패널 tree', bad));
    panel().setTab('props');
    await settle();
    met.push(...fields('패널 props', bad));
    panel().setTab('tree');
    await settle();
    app.setSectionAxis('z');
    await settle();
    met.push(...fields('단면', bad));
    app.setSectionAxis(null);
    await settle();
    app.showDisplaySettings();
    await settle();
    met.push(...fields('표시 설정', bad).map((n) => `표시 설정 ${n}`));
    closeDialog();
    app.showImageDialog();
    await settle();
    met.push(...fields('그림 저장', bad).map((n) => `그림 저장 ${n}`));
    closeDialog();
    await settle();
    const want = ['모델 트리 거르기', '단면 위치(숫자)', '밀도 직접 입력(g/cm³)'];
    const missing = want.filter((n) => !met.includes(n));
    if (missing.length) bad.push(`화면에서 만나지 못한 칸: ${missing.join('·')}`);
    for (const d of ['표시 설정', '그림 저장']) if (!met.some((n) => n.startsWith(`${d} select`))) bad.push(`${d} 대화 상자에서 select를 만나지 못함`);
    if (!met.some((n) => n.startsWith('select'))) bad.push('속성 탭에서 select(재질)를 만나지 못함');
    none(`만난 칸 ${met.length}(${met.join(' / ')})`, bad);
  }, 30_000);

  it('①②③ 분해 거리 칸, 그리고 문서·3D 보기·도구 막대·나무 줄 초점: AltGr 글자·Ctrl+Alt+글자·Option 글자가 앱 단축키를 부르지 않는다 — 라틴 Ctrl+O·H·Ctrl+Z·F는 그대로', async () => {
    const bad: string[] = [];
    const d = app.doc!;
    const key = d.scene.meshes.map((m) => productKeyOf(d.products, m.id)).find((k): k is string => !!k)!;
    app.selectKey(key);
    app.toggleExplode(true);
    await vi.waitFor(
      () => {
        if (!app.tweakTool || !app.explodeOpen) throw new Error('분해 조각을 아직 받지 않음');
      },
      { timeout: 5_000, interval: 10 },
    );
    await settle();
    let latin: string[][] = [];
    try {
      const met = fields('분해', bad);
      if (!met.includes('분해 거리')) bad.push('분해 막대에서 거리 칸을 만나지 못함');
      panel().setTab('tree');
      await settle();
      const canvas = app.viewer!.canvas;
      const targets: [string, Element | null][] = [
        ['문서', document.body],
        ['3D 보기', canvas],
        ['도구 막대', root.querySelector('.toolbar [data-tool=fit]')],
        ['나무 줄', root.querySelector('.tree-row[data-key]')],
      ];
      const undo = record();
      try {
        for (const [where, t] of targets) {
          if (!t) {
            bad.push(`${where}: 자리를 찾지 못함`);
            continue;
          }
          blur();
          judge(`${where} ①`, t, WIN, bad);
          judge(`${where} ③`, t, CA, bad);
          judge(`${where} ②`, t, MAC, bad);
        }
        // 헛돌지 않음: 같은 자리 라틴 키는 받는다(열기·숨기기·분해 되돌리기·코어 전체 보기)
        const plain = (t: Element, init: KeyboardEventInit): string[] => {
          blur();
          return press(t, { form: '', init }).did;
        };
        latin = [plain(document.body, { key: 'o', code: 'KeyO', ctrlKey: true }), plain(document.body, { key: 'h', code: 'KeyH' }), plain(document.body, { key: 'z', code: 'KeyZ', ctrlKey: true }), plain(canvas, { key: 'f', code: 'KeyF' })];
      } finally {
        undo();
      }
    } finally {
      app.toggleExplode(false);
      app.selectKey(null);
      await settle();
      blur();
    }
    none('분해 거리 칸·③', bad);
    expect(latin).toEqual([['pickFile'], ['hideSelection'], ['undo'], ['코어 f']]);
  }, 30_000);

  it('④ Alt+글자 단축키 0(aria-keyshortcuts에 Alt+ 조합 없음 — 생기면 Mac Option에서 key가 특수 글자라 code로 맞춰야 한다), 처음부터 잡히지 않은 약속 거부·예외 없음', () => {
    const keys = [...document.querySelectorAll('[aria-keyshortcuts]')].flatMap((el) => (el.getAttribute('aria-keyshortcuts') ?? '').split(/\s+/).filter(Boolean));
    expect(keys.length).toBeGreaterThan(0);
    none(`aria-keyshortcuts ${keys.length}`, keys.filter((k) => /(?:^|\+)Alt\+/.test(k)));
    expect(uncaught).toEqual([]);
  });
});
