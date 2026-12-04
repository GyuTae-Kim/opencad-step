// @vitest-environment jsdom
/**
 * 299차(재발 막기): 저장된 값 읽기 견딤 — 사용자의 브라우저 저장소에는 앱이 지금 판에서 쓰지 않은 값이 들어 있을 수 있다(옛 판 앱이 쓴 꼴, 저장이 끊겨 잘린 JSON,
 * 다른 판 탭이 쓴 값, 개발자 도구로 고친 값 — 숫자 자리에 글·null·true·배열, 아주 큰 수, 수 MB 글·깊은 중첩). 기준(리드가 적어 둔 것): (가) 이상한 값을 읽으면
 * 오류 없이 그 칸만 기본값으로(나머지 칸은 살림) 열리면 통과 — 잡히지 않은 오류·NaN이 화면(패널 폭·시트 높이·소수 자리·단위·곡면 품질)에 나오거나 이상한 값이
 * 계산(수 꼴 자리 수)에 들어가면 어김, (나) 읽은 값을 그대로 다시 쓰지 않고, 사용자 값을 말없이 지우지 않는다(읽기만으로는 쓰지도 지우지도 않음 — 사용자가 그 설정을
 * 바꿀 때 고친 값으로 씀), (다) 옛 판 꼴 — 열쇠·칸 이름이 바뀐 적이 없다(git log — 진행 기록), (라) 다른 탭이 이상한 값을 쓴 storage 사건도 (가)와 같음,
 * (마) 수 MB 글·깊은 중첩도 읽기 한 번이 첫 화면을 멈추지 않음.
 * - 1부 소스 글: 299차 고침 줄 둘(D1 표시 설정 소수 자리는 수만 — Number() 바꿈 없음, R1 시트 높이 되살리기 아래 끝 120px)과 지우는 길 셈(removeItem — 사용자가
 *   고른 「기본으로」·「시스템 테마」 둘뿐, clear 0).
 * - 2부 읽는 함수(readDisplaySettings·readStoredTheme·readLetterKeys): 칸마다 이상한 값 꼴 표 — 그 칸만 기본값, 나머지 칸 그대로. 큰 값·깊은 중첩 읽기 시간.
 * - 3부 실제 앱(StepApp — jsdom, main.ts 차례: 앱 → 번역층 → start, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker — twotabs285 꼴): 시작 전에 jsdom localStorage에
 *   이상한 값을 넣고 앱을 세워 예제를 연 뒤 화면 글·수 꼴·대화 상자 값·저장소에 다시 쓴 값·지운 열쇠·잡히지 않은 오류를 보고, storage 사건(다른 탭)으로도.
 *   시험마다 어긴 것 목록 전체를 메시지로 낸다.
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 vi.waitFor(조건·상한)·DOM 조용함(마감). 18·19번: localStorage(처음 값)·Storage
 *   엿보기·matchMedia 등 바꾼 것은 파일 끝에서 되돌린다. 12번: src를 소스 글로 읽는다(display.ts·resize.ts·src/app의 removeItem 줄을 바꾸면 이 시험도).
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { DEFAULT_DISPLAY, DISPLAY_KEY, readDisplaySettings, type DisplaySettings } from '../../src/app/display';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { readLetterKeys } from '../../src/app/keys';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { errorText, type ParseOptions } from '../../src/app/protocol';
import { readStoredTheme, THEME_KEY } from '../../src/app/theme';
import { fake2d, fakeGL } from './fakeview';

const ROOT = join(__dirname, '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
const DISPLAY = 'src/app/display.ts';
const RESIZE = 'src/app/resize.ts';
const THEME = 'src/app/theme.ts';
/** src/app 아래 .ts(저장소 기준 경로, 이름 차례) */
const APP_SRC: [file: string, text: string][] = readdirSync(join(ROOT, 'src/app'))
  .filter((f) => f.endsWith('.ts'))
  .sort()
  .map((f) => [`src/app/${f}`, read(`src/app/${f}`)]);

const LETTERS = 'opencad-step-letter-keys';
const PANEL_W = 'opencad-step.panelWidth';
const SHEET_H = 'opencad-step.sheetHeight';
/** 앱이 쓰는 localStorage 열쇠 다섯(사이트 키트의 언어·통계 열쇠는 셈 밖) */
const APP_KEYS = [THEME_KEY, DISPLAY_KEY, LETTERS, PANEL_W, SHEET_H];

// ───────────────────────── 1부: 소스 글 ─────────────────────────

/** 299차 고침 줄 */
const FIXES: [id: string, file: string, line: string][] = [
  ['D1 표시 설정 소수 자리 — 수만(Number()로 null·빈 글·true·[4]·"4"를 수로 바꾸지 않음)', DISPLAY, 'const d = o.decimals ?? NaN;'],
  ['R1 시트 높이 되살리기 — 아래 끝 120px(SHEET_MIN — 끌기·키·저장과 같은 한도)', RESIZE, "if (h > 0 && h < Infinity) this.root.style.setProperty('--sheet-h', `min(${Math.max(SHEET_MIN, h)}px, 100% - 120px)`);"],
];

describe('299차 소스 글: 고침 줄과 지우는 길', () => {
  it('고침 줄 둘(D1·R1)이 있고 옛 꼴(Number(o.decimals))이 없으며, 저장소 열쇠를 지우는 줄은 사용자가 고른 두 자리(패널 「기본으로」·「시스템 테마」)뿐, clear 0', () => {
    const bad: string[] = [];
    const textOf = (f: string): string => APP_SRC.find(([x]) => x === f)![1];
    for (const [id, file, line] of FIXES) if (!textOf(file).includes(line)) bad.push(`${id}: ${file}에 「${line}」 없음`);
    if (textOf(DISPLAY).includes('Number(o.decimals)')) bad.push(`${DISPLAY}: 옛 줄 Number(o.decimals)가 남음`);
    const removes = Object.fromEntries(APP_SRC.map(([f, t]): [string, number] => [f, (t.match(/\.removeItem\(/g) ?? []).length]).filter(([, n]) => n > 0));
    if (JSON.stringify(removes) !== JSON.stringify({ [RESIZE]: 1, [THEME]: 1 })) bad.push(`removeItem 줄: ${JSON.stringify(removes)} — 표 {resize 1, theme 1}`);
    const clears = APP_SRC.filter(([, t]) => /(?:localStorage|store|storage|Storage)\??\.clear\(/.test(t)).map(([f]) => f);
    if (clears.length) bad.push(`저장소 clear 줄: ${clears.join(', ')}`);
    expect(bad).toEqual([]);
  });
});

// ───────────────────────── 2부: 읽는 함수 ─────────────────────────

/** 한 열쇠만 돌려주는 저장소 */
const one = (raw: string | null): Pick<Storage, 'getItem' | 'setItem'> => ({ getItem: () => raw, setItem: () => {} });
/** 바른 값(기본과 모두 다름) — 이상한 칸 하나를 넣어도 나머지 두 칸은 이 값이어야 */
const VALID: DisplaySettings = { unit: 'in', decimals: 5, quality: 'fine' };

describe('299차 읽는 함수: 칸마다 이상한 값은 그 칸만 기본값', () => {
  it('표시 설정(readDisplaySettings) — 칸 하나가 엉뚱한 형·모르는 낱말이면 그 칸만 기본, 범위 밖 수는 범위 안으로, 통째로 깨진 글(잘린 JSON·JSON 아닌 것·객체 아닌 것)은 모두 기본', () => {
    const bad: string[] = [];
    const want = (what: string, raw: string, w: DisplaySettings): void => {
      const got = readDisplaySettings(one(raw));
      if (JSON.stringify(got) !== JSON.stringify(w)) bad.push(`${what}: ${JSON.stringify(got)} — 바람 ${JSON.stringify(w)}`);
    };
    const field: [what: string, key: keyof DisplaySettings, v: unknown][] = [
      ['단위 대문자', 'unit', 'MM'],
      ['단위 inch(장면 단위 낱말)', 'unit', 'inch'],
      ['단위 수', 'unit', 5],
      ['단위 null', 'unit', null],
      ['단위 배열', 'unit', ['mm']],
      ['단위 객체', 'unit', {}],
      ['소수 자리 null(NaN을 JSON으로 쓴 꼴)', 'decimals', null],
      ['소수 자리 빈 글', 'decimals', ''],
      ['소수 자리 글 "4"', 'decimals', '4'],
      ['소수 자리 글 " 4 "', 'decimals', ' 4 '],
      ['소수 자리 true', 'decimals', true],
      ['소수 자리 false', 'decimals', false],
      ['소수 자리 배열 [4]', 'decimals', [4]],
      ['소수 자리 객체', 'decimals', {}],
      ['소수 자리 글 Infinity', 'decimals', 'Infinity'],
      ['소수 자리 2.5', 'decimals', 2.5],
      ['곡면 품질 모르는 낱말', 'quality', 'ultra'],
      ['곡면 품질 null', 'quality', null],
      ['곡면 품질 수', 'quality', 1],
      ['곡면 품질 배열', 'quality', ['fine']],
    ];
    for (const [what, key, v] of field) want(what, JSON.stringify({ ...VALID, [key]: v }), { ...VALID, [key]: DEFAULT_DISPLAY[key] });
    // 범위 밖 수는 쓸 수 있는 범위 안으로(256차 결정 — 0~6)
    for (const [v, w] of [[-1, 0], [99, 6], [1e308, 6], [-0, 0]] as const) want(`소수 자리 ${v}`, JSON.stringify({ ...VALID, decimals: v }), { ...VALID, decimals: w });
    // 모르는 칸(다른 판 탭이 더한 칸)은 읽을 때 보지 않는다
    want('모르는 칸 더함', JSON.stringify({ ...VALID, angle: 'rad', v: 9 }), VALID);
    for (const raw of ['{"unit":"in","decimals":5,"qual', '{not json', '', 'null', '[]', '[1,2,3]', '"in"', '5', 'true', 'undefined', 'NaN', '{"unit":"in"}{'])
      want(`통째로 깨짐 ${JSON.stringify(raw.slice(0, 24))}`, raw, DEFAULT_DISPLAY);
    expect(bad).toEqual([]);
  });

  it('테마·한 글자 키 — 이상한 값은 기본(시스템 테마·한 글자 키 켬)', () => {
    const theme = ['Dark', ' dark', '"dark"', 'null', '1', '{"theme":"dark"}', 'x'.repeat(100_000)].map((v) => [v.slice(0, 16), readStoredTheme(one(v))]).filter(([, t]) => t !== null);
    const letters = ['View', 'view ', 'off', '', '0', 'false'].map((v) => [v, readLetterKeys(one(v))]).filter(([, on]) => on !== true);
    expect([theme, letters]).toEqual([[], []]);
  });

  it('(마) 수 MB 글·깊은 중첩·잘린 큰 글도 읽기 한 번이 1초 안에 끝나고 값은 위와 같다', () => {
    const bad: string[] = [];
    const cases: [what: string, raw: string, w: DisplaySettings][] = [
      ['2 MB 덧붙은 칸', JSON.stringify({ ...VALID, pad: 'x'.repeat(2_000_000) }), VALID],
      ['배열 10만 겹', `${'['.repeat(100_000)}${']'.repeat(100_000)}`, DEFAULT_DISPLAY],
      ['객체 10만 겹', `${'{"a":'.repeat(100_000)}1${'}'.repeat(100_000)}`, DEFAULT_DISPLAY],
      ['잘린 2 MB', `{"unit":"in","pad":"${'x'.repeat(2_000_000)}`, DEFAULT_DISPLAY],
    ];
    for (const [what, raw, w] of cases) {
      const t = performance.now();
      const got = readDisplaySettings(one(raw));
      const ms = performance.now() - t;
      if (JSON.stringify(got) !== JSON.stringify(w) || !(ms < 1000)) bad.push(`${what}: ${JSON.stringify(got)} ${ms.toFixed(0)} ms — 바람 ${JSON.stringify(w)} 1초 안`);
    }
    expect(bad).toEqual([]);
  });
});

// ───────────────────────── 3부: 실제 앱 ─────────────────────────

const LIMIT_MS = 5_000;

/** 해석 워커 대신(화면 쪽 — twotabs285 꼴: 같은 해석 함수) */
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

/** 시작 전에 넣는 이상한 값(열쇠 다섯 — 손으로 고친 값·다른 판 탭) */
const ODD: Record<string, string> = {
  [THEME_KEY]: 'blue',
  [DISPLAY_KEY]: '{"unit":"mm","decimals":null,"quality":"ultra"}',
  [LETTERS]: 'yes',
  [PANEL_W]: 'NaN',
  [SHEET_H]: '5',
};
/** 저장소의 앱 열쇠 다섯(없으면 null) */
const stored = (): Record<string, string | null> => Object.fromEntries(APP_KEYS.map((k) => [k, localStorage.getItem(k)]));

describe('299차 실제 앱: 이상한 저장 값으로 세워도 그 칸만 기본값으로 열리고, 읽은 값을 다시 쓰거나 지우지 않는다', () => {
  let root: HTMLElement;
  let app: StepApp;
  let unlocalize: (() => void) | null = null;
  /** 이 파일 앞의 localStorage(파일 끝에 그대로 되돌린다 — 18번) */
  const before = new Map<string, string>();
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
  /** 앱 열쇠에 쓴·지운 것(엿보기 — 열쇠와 값) */
  const writes: string[] = [];
  let spies: { mockRestore(): void }[] = [];

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(twotabs285와 같은 목록)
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
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)!;
      before.set(k, localStorage.getItem(k)!);
    }
    localStorage.clear();
    for (const [k, v] of Object.entries(ODD)) localStorage.setItem(k, v);
    // 앱 열쇠에 쓰고 지우는 것을 센다(사이트 키트 열쇠는 셈 밖)
    const set = Storage.prototype.setItem;
    const rm = Storage.prototype.removeItem;
    const clr = Storage.prototype.clear;
    spies = [
      vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, k: string, v: string) {
        if (APP_KEYS.includes(k)) writes.push(`set ${k}=${String(v).slice(0, 60)}`);
        return set.call(this, k, v);
      }),
      vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(function (this: Storage, k: string) {
        if (APP_KEYS.includes(k)) writes.push(`remove ${k}`);
        return rm.call(this, k);
      }),
      vi.spyOn(Storage.prototype, 'clear').mockImplementation(function (this: Storage) {
        writes.push('clear');
        return clr.call(this);
      }),
    ];
    g.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
    // 시스템 테마는 밝음·넓은 화면(앱이 고른 값이 없으면 밝은 테마)
    g.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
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
    for (const b of root.querySelectorAll<HTMLButtonElement>('.toasts [aria-label="알림 닫기"]')) b.click();
    unlocalize?.();
    root.remove();
    process.off('unhandledRejection', onRejection);
    process.off('uncaughtException', onException);
    window.removeEventListener('error', onWindowError);
    for (const s of spies) s.mockRestore();
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
    localStorage.clear();
    for (const [k, v] of before) localStorage.setItem(k, v);
  });

  // 351차(시험 격리): 시험마다 저장소를 처음 넣은 이상한 값 다섯으로 되돌린다 — 앞 시험(표시 설정 바꿈·다른 탭 사건·세우기만 한 앱)이 남긴 값에
  // 뒤 시험이 기대지 않게(차례를 섞으면(seed 351) (가)(나)·(나)가 앞 시험이 쓴 값을 읽어 실패했다). 차례대로면 (가)(나)·(나)는 처음 값 그대로에서 시작하고,
  // (라)·(가)(마)는 표시 설정 열쇠 글만 달라진다(둘 다 그 글에 기대지 않음 — (라)는 사건의 옛 값으로만 읽고, (가)(마)는 스스로 비우고 넣는다)
  beforeEach(() => {
    localStorage.clear();
    for (const [k, v] of Object.entries(ODD)) localStorage.setItem(k, v);
    writes.length = 0;
  });

  const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
  /** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, storage256과 같음) */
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
  /** 지금 이 창의 설정 상태: [테마, 표시 설정, 수 꼴 소수 자리, 한 글자 키, 패널 폭, 시트 높이] */
  const state = (a: StepApp, el: HTMLElement): unknown[] => [
    document.documentElement.dataset.theme,
    a.displaySettings,
    a.fmt.decimals,
    a.lettersOutside,
    el.style.getPropertyValue('--panel-w'),
    el.style.getPropertyValue('--sheet-h'),
  ];
  /** 화면 글에 나오면 안 되는 것 */
  const junk = (el: HTMLElement): string[] => (el.textContent ?? '').match(/NaN|Infinity|undefined/g) ?? [];
  /** 시작하지 않고 세우기만 한 앱(생성자가 설정 넷을 읽는다) — 그 순간의 상태를 돌려주고 치운다 */
  function bare(values: Record<string, string>): unknown[] {
    localStorage.clear();
    for (const [k, v] of Object.entries(values)) localStorage.setItem(k, v);
    writes.length = 0;
    const el = document.createElement('div');
    document.body.append(el);
    try {
      const other = new StepApp(el);
      return state(other, el);
    } finally {
      el.remove();
    }
  }

  it('(가)(나) 이상한 값 다섯으로 세우고 예제를 열면 그 칸만 기본값(테마 시스템·소수 자리 3·곡면 보통·한 글자 키 켬·패널 폭 기본·시트 높이 120px 이상), 단위 mm는 살림, 화면 글·수 꼴·대화 상자에 NaN 없음, 저장소는 넣은 그대로(다시 쓰기·지우기 0)', async () => {
    const bad: string[] = [];
    const want = (what: string, got: unknown, w: unknown): void => {
      if (JSON.stringify(got) !== JSON.stringify(w)) bad.push(`${what}: ${JSON.stringify(got)} — 바람 ${JSON.stringify(w)}`);
    };
    const SET: unknown[] = ['light', { unit: 'mm', decimals: 3, quality: 'normal' }, 3, true, '', 'min(120px, 100% - 120px)'];
    want('세운 뒤', state(app, root), SET);
    expect(await app.openSample()).toBe(true);
    await vi.waitFor(
      () => {
        if (!app.doc || app.loading) throw new Error('예제가 아직 열리지 않음');
      },
      { timeout: LIMIT_MS, interval: 10 },
    );
    await settle();
    want('예제 연 뒤', state(app, root), SET);
    want('수 꼴(길이 1.23456 mm)', app.fmt.len(1.23456), '1.235 mm');
    want('화면 글의 NaN·Infinity·undefined', junk(root), []);
    app.showDisplaySettings();
    const sel = [...document.querySelectorAll<HTMLSelectElement>('select.dlg-select')].map((s) => s.value);
    closeDialog();
    want('표시 설정 대화 상자(단위·소수 자리·곡면 품질)', sel, ['mm', '3', 'normal']);
    want('저장소(넣은 그대로)', stored(), ODD);
    want('앱 열쇠 쓰기·지우기', writes, []);
    want('잡히지 않은 오류', uncaught, []);
    expect(bad).toEqual([]);
  });

  it('(나) 사용자가 표시 설정 한 칸을 바꾸면 그 묶음을 고친 값으로 쓴다(이상한 칸은 기본값으로 바뀜 — 열쇠는 지우지 않음), 다른 열쇠 넷은 넣은 그대로', () => {
    writes.length = 0;
    app.setDisplay({ unit: 'in' });
    const got = [JSON.parse(localStorage.getItem(DISPLAY_KEY) ?? 'null'), stored()[THEME_KEY], stored()[LETTERS], stored()[PANEL_W], stored()[SHEET_H], writes.filter((w) => !w.startsWith(`set ${DISPLAY_KEY}=`))];
    app.setDisplay({ unit: 'mm' });
    expect(got).toEqual([{ unit: 'in', decimals: 3, quality: 'normal' }, 'blue', 'yes', 'NaN', '5', []]);
  });

  it('(라) 다른 탭이 테마에 이상한 값을 쓰면(storage 사건) 시스템 테마로, 바른 값 뒤 이상한 값이어도 — 표시 설정 깨진 글 사건은 이 탭 그대로(285차 — 따라가지 않음), 쓰기 0·오류 0', () => {
    const bad: string[] = [];
    const tab = (key: string | null, value: string | null): void => {
      const oldValue = key === null ? null : localStorage.getItem(key);
      if (key !== null && value !== null) localStorage.setItem(key, value);
      writes.length = 0;
      window.dispatchEvent(new StorageEvent('storage', { key, oldValue, newValue: value, storageArea: localStorage, url: location.href }));
      const got = [document.documentElement.dataset.theme, app.displaySettings, writes];
      const w = ['light', { unit: 'mm', decimals: 3, quality: 'normal' }, []];
      if (key === THEME_KEY && value === 'dark') w[0] = 'dark';
      if (JSON.stringify(got) !== JSON.stringify(w)) bad.push(`${key} ${JSON.stringify((value ?? 'null').slice(0, 20))}: ${JSON.stringify(got)} — 바람 ${JSON.stringify(w)}`);
    };
    for (const v of ['purple', '', '{"theme":"dark"}', 'DARK', 'dark', 'x'.repeat(100_000), 'dark', '"dark"']) tab(THEME_KEY, v);
    tab(null, null);
    tab(DISPLAY_KEY, '{"unit":"in","decimals":tr');
    tab(DISPLAY_KEY, JSON.stringify({ unit: 'in', decimals: [4], quality: 7 }));
    if (uncaught.length) bad.push(...uncaught);
    expect(bad).toEqual([]);
  });

  it('(가)(마) 다른 이상한 값 꼴로 세우기만 해도(생성자가 읽음) 그 칸만 기본값 — 잘린 JSON·엉뚱한 형·소수 자리 true·작은·큰 크기·수 MB 글·깊은 중첩, 세우는 데 2초 안·오류 0·쓰기 0', () => {
    const bad: string[] = [];
    const L = 'light';
    const cases: [what: string, values: Record<string, string>, want: unknown[]][] = [
      ['잘린 JSON', { [DISPLAY_KEY]: '{"unit":"in","decimals":5,"qual', [SHEET_H]: '0.5' }, [L, DEFAULT_DISPLAY, 3, true, '', 'min(120px, 100% - 120px)']],
      ['엉뚱한 형', { [DISPLAY_KEY]: '{"unit":["mm"],"decimals":"4","quality":true}', [PANEL_W]: '[400]', [SHEET_H]: 'null' }, [L, DEFAULT_DISPLAY, 3, true, '', '']],
      ['소수 자리 true(나머지 살림)', { [DISPLAY_KEY]: '{"unit":"in","decimals":true,"quality":"finest"}', [PANEL_W]: '1e-9' }, [L, { unit: 'in', decimals: 3, quality: 'finest' }, 3, true, '240px', '']],
      ['소수 자리 빈 글·작은 높이', { [DISPLAY_KEY]: '{"unit":"mm","decimals":"","quality":"fine"}', [SHEET_H]: '1e-300' }, [L, { unit: 'mm', decimals: 3, quality: 'fine' }, 3, true, '', 'min(120px, 100% - 120px)']],
      ['큰 크기', { [PANEL_W]: 'Infinity', [SHEET_H]: '1e21' }, [L, DEFAULT_DISPLAY, 3, true, '716px', 'min(1e+21px, 100% - 120px)']],
      ['수 MB 글', { [DISPLAY_KEY]: JSON.stringify({ unit: 'in', decimals: 2, quality: 'fine', pad: 'x'.repeat(2_000_000) }), [THEME_KEY]: `dark${'x'.repeat(500_000)}` }, [L, { unit: 'in', decimals: 2, quality: 'fine' }, 2, true, '', '']],
      ['깊은 중첩', { [DISPLAY_KEY]: `${'['.repeat(100_000)}${']'.repeat(100_000)}` }, [L, DEFAULT_DISPLAY, 3, true, '', '']],
    ];
    for (const [what, values, w] of cases) {
      const t = performance.now();
      const got = bare(values);
      const ms = performance.now() - t;
      if (JSON.stringify(got) !== JSON.stringify(w)) bad.push(`${what}: ${JSON.stringify(got)} — 바람 ${JSON.stringify(w)}`);
      if (!(ms < 2000)) bad.push(`${what}: 세우기 ${ms.toFixed(0)} ms(2초 넘음)`);
      if (writes.length) bad.push(`${what}: 앱 열쇠 쓰기·지우기 ${JSON.stringify(writes)}`);
      const left = Object.fromEntries(Object.keys(values).map((k) => [k, localStorage.getItem(k) === values[k]]));
      if (Object.values(left).some((x) => !x)) bad.push(`${what}: 넣은 값이 바뀜 ${JSON.stringify(left)}`);
    }
    if (uncaught.length) bad.push(...uncaught);
    expect(bad).toEqual([]);
  });
});
