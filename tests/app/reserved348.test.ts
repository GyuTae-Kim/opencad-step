// @vitest-environment jsdom
/**
 * 348차(재발 막기 — NC 337차와 같은 주제): 브라우저·OS 예약 단축키 충돌. 앱 단축키가 ① 브라우저·OS가 예약해 웹 쪽이 가로챌 수 없는 키를 쓰려 하거나 도움말에 적고,
 * ② 브라우저 기본 기능 키(찾기·저장·인쇄·열기·북마크 관리자·확대·주소 막대·새로 고침·캐럿 탐색·전체 화면·개발자 도구·홈페이지·뒤로·앞으로)를 도움말에 없는 조합으로 막고,
 * ③ 도움말의 수식 키 표시(Ctrl·⌘)가 운영 체제마다 맞지 않고, ④ 화면 낭독기 예약 조합(Insert·CapsLock·Ctrl+Option)과 겹치는지 본다.
 * - 단축키 표(README 개발 348차 문단·.runtime 표 R1~R18 — 키 듣개 18자리): 가로채는 키는 모두 도움말에 있는 앱 뜻(Ctrl·⌘+O 열기·Ctrl·⌘+F 나무 거르기 칸·F7 격자 —
 *   F7은 캐럿 탐색 켜기를 막아 결정 거리), 입력 칸 편집 키 먹힘 0, ① 0, ④ 겹침 0.
 * - 348차 고침 셋: (가) Shift+Ctrl·⌘+O도 「열기」로 받아 Chrome·Edge 북마크(즐겨찾기) 관리자·Firefox 라이브러리를 막던 것(keys.ts routeKey — NC 337차 꼴),
 *   (나) Alt+Home(Windows·Linux Chrome·Edge·Firefox 홈페이지 — 274차 Alt·⌘ + ←·→와 같은 꼴)을 나무 줄·패널 손잡이·열린 메뉴가 맨 위·기본 크기로 막던 것,
 *   (다) 나무 거르기 칸이 Shift·Alt·Ctrl·⌘ + ↓(macOS 칸 편집 — 끝까지 고르기·문단 끝·글 끝)도 「첫 줄로」 먹던 것(수식 키 없는 ↓만 첫 줄로).
 * - 셈 밖(결정 거리 — 고정하지 않음): Shift+Esc(Chrome·Edge Windows·Linux 작업 관리자)는 앱 창 Esc 차례·메뉴·글 칸·코어 캔버스가 모두 Esc로 받는다 —
 *   한 곳만 고치면 3D 보기 안팎이 갈린다. 마우스 수식 키(Alt+누르기·Ctrl+누르기 — macOS Ctrl+누르기는 보조 누르기)도 키보드 단축키 밖.
 * - jsdom은 브라우저 예약을 흉내 내지 못한다 — ①은 routeKey·도움말 글 정적 셈, ②③④는 실제 앱(StepApp — jsdom, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker —
 *   altgr341 꼴)에 keydown을 보내 앱 할 일·defaultPrevented·초점을 본다. 어긴 것 목록 전체를 메시지로.
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 마감 안 DOM 조용함·vi.waitFor뿐. 18·19번: 파일 끝에 전역·가짜를 되돌리고
 *   앱 시계는 setupFiles(tests/file-end-timers.ts)가 비운다. 26번: 자식 셸 없음.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { type PanelTab, productKeyOf } from '../../src/app/doc';
import { parseStepFile } from '../../src/app/job';
import { type KeyInput, routeKey } from '../../src/app/keys';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { errorText, type ParseOptions } from '../../src/app/protocol';
import { fake2d, fakeGL } from './fakeview';

const ROOT = join(__dirname, '../..');
const read = (f: string): string => readFileSync(join(ROOT, f), 'utf8');
/** src 아래 .ts 전부(저장소 기준 경로, 이름 차례) */
function tsFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir))
    .sort()
    .flatMap((f) => (statSync(join(ROOT, dir, f)).isDirectory() ? tsFiles(`${dir}/${f}`) : f.endsWith('.ts') ? [`${dir}/${f}`] : []));
}
/** 줄머리 주석(/** … *\/·//)을 뺀 코드(keyrepeat270·291과 같은 꼴) */
const codeOf = (t: string): string => t.replace(/^\s*\/\*[\s\S]*?\*\//gm, '').replace(/^\s*\/\/.*$/gm, '');
/** 어긴 것 목록을 한 번에(비어야 통과) */
const none = (what: string, bad: string[]): void => expect(bad, `${what} — 어긴 것 ${bad.length}:\n${bad.join('\n')}`).toEqual([]);

// ───────────────────────── 넣어 볼 키 ─────────────────────────

/** 앱 뜻(도움말에 있음): 문서·3D 보기·도구 막대에서 그 일을 하고 기본 동작을 막는다 */
type AppMeaning = 'pickFile' | 'filter' | 'toggleGrid';
interface K {
  form: string;
  init: KeyboardEventInit;
  /** 브라우저·OS 쪽 뜻(문서 근거 — 표에) */
  why: string;
  app?: AppMeaning;
}
const k = (form: string, key: string, code: string, mods: KeyboardEventInit, why: string, app?: AppMeaning): K => ({ form, init: { key, code, ...mods }, why, app });
const C = { ctrlKey: true };
const M = { metaKey: true };
const A = { altKey: true };
const CS = { ctrlKey: true, shiftKey: true };
const MS = { metaKey: true, shiftKey: true };

/** ① 확실(모든 데스크톱 브라우저·OS가 웹 쪽보다 먼저 받는다) — 앱이 받으려 하지도, 도움말에 적지도 않는다 */
const CERTAIN: K[] = [
  ...(['w', 't', 'n', 'q'] as const).flatMap((c) => [k(`Ctrl+${c.toUpperCase()}`, c, `Key${c.toUpperCase()}`, C, '탭·창 닫기·새 탭·새 창·끝내기'), k(`⌘+${c.toUpperCase()}`, c, `Key${c.toUpperCase()}`, M, '탭·창 닫기·새 탭·새 창·끝내기')]),
  k('Ctrl+Tab', 'Tab', 'Tab', C, '다음 탭'),
  k('Ctrl+Shift+Tab', 'Tab', 'Tab', CS, '앞 탭'),
  ...(['n', 't', 'w'] as const).map((c) => k(`Ctrl+Shift+${c.toUpperCase()}`, c.toUpperCase(), `Key${c.toUpperCase()}`, CS, '시크릿 창·닫은 탭 다시 열기·창 닫기')),
  k('Ctrl+PageUp', 'PageUp', 'PageUp', C, '앞 탭'),
  k('Ctrl+PageDown', 'PageDown', 'PageDown', C, '다음 탭'),
  k('Alt+F4', 'F4', 'F4', A, '창 닫기(Windows)'),
  k('⌘+H', 'h', 'KeyH', M, '앱 가리기(macOS)'),
  k('⌘+M', 'm', 'KeyM', M, '창 내리기(macOS)'),
  k('⌘+`', '`', 'Backquote', M, '같은 앱 다음 창(macOS)'),
];
/** ② 브라우저 기본 기능 키(브라우저마다 다름 — 표에 갈래). app이 있으면 도움말에 있는 앱 뜻 */
const BROWSER: K[] = [
  k('Ctrl+O', 'o', 'KeyO', C, '파일 열기', 'pickFile'),
  k('⌘+O', 'o', 'KeyO', M, '파일 열기', 'pickFile'),
  k('Ctrl+Shift+O', 'O', 'KeyO', CS, 'Chrome·Edge 북마크(즐겨찾기) 관리자·Firefox 라이브러리'),
  k('⌘+Shift+O', 'O', 'KeyO', MS, 'Firefox(macOS) 모든 북마크'),
  k('Ctrl+F', 'f', 'KeyF', C, '페이지 안 찾기', 'filter'),
  k('⌘+F', 'f', 'KeyF', M, '페이지 안 찾기', 'filter'),
  k('Ctrl+G', 'g', 'KeyG', C, '다음 찾기'),
  k('⌘+G', 'g', 'KeyG', M, '다음 찾기'),
  k('Ctrl+S', 's', 'KeyS', C, '쪽 저장'),
  k('⌘+S', 's', 'KeyS', M, '쪽 저장'),
  k('Ctrl+P', 'p', 'KeyP', C, '인쇄'),
  k('⌘+P', 'p', 'KeyP', M, '인쇄'),
  k('Ctrl+=', '=', 'Equal', C, '확대'),
  k('Ctrl++', '+', 'Equal', CS, '확대'),
  k('Ctrl+-', '-', 'Minus', C, '축소'),
  k('Ctrl+0', '0', 'Digit0', C, '배율 되돌리기'),
  k('⌘+=', '=', 'Equal', M, '확대'),
  k('⌘+-', '-', 'Minus', M, '축소'),
  k('⌘+0', '0', 'Digit0', M, '배율 되돌리기'),
  k('Ctrl+L', 'l', 'KeyL', C, '주소 막대'),
  k('⌘+L', 'l', 'KeyL', M, '주소 막대'),
  k('Alt+D', 'd', 'KeyD', A, '주소 막대(Windows·Linux)'),
  k('Ctrl+D', 'd', 'KeyD', C, '북마크'),
  k('⌘+D', 'd', 'KeyD', M, '북마크'),
  k('Ctrl+R', 'r', 'KeyR', C, '새로 고침'),
  k('⌘+R', 'r', 'KeyR', M, '새로 고침'),
  k('Ctrl+H', 'h', 'KeyH', C, '방문 기록(Windows·Linux)'),
  k('Ctrl+J', 'j', 'KeyJ', C, '내려받기(Windows·Linux)'),
  k('Ctrl+Shift+B', 'B', 'KeyB', CS, '북마크 막대'),
  k('F1', 'F1', 'F1', {}, '도움말(Chrome·Edge Windows)'),
  k('F3', 'F3', 'F3', {}, '다음 찾기(Windows·Linux)'),
  k('F5', 'F5', 'F5', {}, '새로 고침'),
  k('Shift+F5', 'F5', 'F5', { shiftKey: true }, '캐시 없이 새로 고침'),
  k('F6', 'F6', 'F6', {}, '주소 막대·창 영역 옮기기'),
  k('F7', 'F7', 'F7', {}, '캐럿 탐색 켜기(Chrome·Edge·Firefox)', 'toggleGrid'),
  k('F10', 'F10', 'F10', {}, '브라우저 메뉴(Windows·Linux)'),
  k('F11', 'F11', 'F11', {}, '전체 화면'),
  k('F12', 'F12', 'F12', {}, '개발자 도구'),
  k('Alt+F', 'f', 'KeyF', A, '브라우저 메뉴(Windows·Linux)'),
  k('Alt+Home', 'Home', 'Home', A, '홈페이지(Windows·Linux Chrome·Edge·Firefox)'),
  k('Alt+←', 'ArrowLeft', 'ArrowLeft', A, '뒤로(Windows·Linux — 274차)'),
  k('Alt+→', 'ArrowRight', 'ArrowRight', A, '앞으로(Windows·Linux — 274차)'),
  k('⌘+←', 'ArrowLeft', 'ArrowLeft', M, '뒤로(macOS — 274차)'),
  k('⌘+→', 'ArrowRight', 'ArrowRight', M, '앞으로(macOS — 274차)'),
  k('/', '/', 'Slash', {}, '빠른 찾기(Firefox)'),
];
/** 입력 칸 편집 키 — 글 칸에서는 앱이 먹지 않는다(문서에서는 Ctrl·⌘+Z·Shift+Z·Ctrl+Y가 분해 손질 되돌리기·다시 하기 — 도움말에 있음) */
const EDIT: K[] = (['c', 'v', 'x', 'a', 'z', 'y'] as const).flatMap((c) => [k(`Ctrl+${c.toUpperCase()}`, c, `Key${c.toUpperCase()}`, C, '글 칸 편집'), k(`⌘+${c.toUpperCase()}`, c, `Key${c.toUpperCase()}`, M, '글 칸 편집')]).concat([
  k('Ctrl+Shift+Z', 'Z', 'KeyZ', CS, '글 칸 다시 하기'),
  k('⌘+Shift+Z', 'Z', 'KeyZ', MS, '글 칸 다시 하기'),
  // 348차: 수식 키 + ↓는 칸 편집(macOS 끝까지 고르기·문단 끝·글 끝) — 거르기 칸의 ↓(첫 줄로)는 수식 키 없을 때만
  k('Shift+↓', 'ArrowDown', 'ArrowDown', { shiftKey: true }, '끝까지 고르기(macOS)'),
  k('Alt+↓', 'ArrowDown', 'ArrowDown', A, '문단 끝으로(macOS Option)'),
  k('⌘+↓', 'ArrowDown', 'ArrowDown', M, '글 끝으로(macOS)'),
  k('Ctrl+↓', 'ArrowDown', 'ArrowDown', C, '글 끝으로'),
]);
/** ④ 화면 낭독기 예약(NVDA·JAWS·Narrator·Orca 수식 키 Insert·CapsLock, VoiceOver VO = Ctrl+Option) */
const READER: K[] = [
  k('Insert', 'Insert', 'Insert', {}, 'NVDA·JAWS·Narrator·Orca 수식 키'),
  k('CapsLock', 'CapsLock', 'CapsLock', {}, 'NVDA·Narrator 노트북 수식 키·VoiceOver 수식 키(설정)'),
  k('Ctrl+Option+→', 'ArrowRight', 'ArrowRight', { ctrlKey: true, altKey: true }, 'VoiceOver 다음 항목'),
  k('Ctrl+Option+Space', ' ', 'Space', { ctrlKey: true, altKey: true }, 'VoiceOver 누르기'),
  k('Ctrl+Option+H', 'h', 'KeyH', { ctrlKey: true, altKey: true }, 'VoiceOver 도움말 계열'),
];

// ───────────────────────── 정적 셈 ─────────────────────────

/** 도움말 글(코드 — 주석 뺌·사전 값·쪽 글)에 확실한 예약 조합 */
const RESERVED_TEXT = /(?:Ctrl|Control|Strg|⌘|Meta|Cmd)\s*[·+/]\s*(?:(?:Shift|Umschalt)\s*\+\s*)?(?:[WTNQ]|Tab|Page ?(?:Up|Down)|Bild)\b|Alt\s*\+\s*F4\b|(?:⌘|Meta|Cmd)\s*\+\s*[HM`]/;

describe('348차 정적 셈: ① 확실한 예약 키 0 · ③ 수식 키 두 꼴', () => {
  it('① routeKey는 확실한 예약 조합을 어느 자리에서도 받지 않고, Shift+Ctrl·⌘+O(북마크 관리자)도 「열기」가 아니다 — 같은 자리 Ctrl·⌘+O는 그대로', () => {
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
    const input = (i: KeyboardEventInit): KeyInput => ({ key: i.key!, ctrl: !!i.ctrlKey, meta: !!i.metaKey, alt: !!i.altKey, shift: !!i.shiftKey, hasDoc: true });
    for (const c of [...CERTAIN, ...BROWSER.filter((b) => /Shift\+O$/.test(b.form))])
      for (const [where, p] of places) {
        const a = routeKey({ ...input(c.init), ...p });
        if (a) bad.push(`${where} ${c.form}(${c.why}) → ${a}`);
      }
    none('routeKey', bad);
    expect([routeKey({ key: 'o', ctrl: true, hasDoc: true }), routeKey({ key: 'O', meta: true, hasDoc: true }), routeKey({ key: 'O', ctrl: true, hasDoc: false })]).toEqual(['open', 'open', 'open']);
  });

  it('① 도움말 글(src 코드·사전 넷 값·쪽 글)에 확실한 예약 조합 0, ③ Ctrl 홀로 쓴 키 글은 Ctrl+Y(Windows 꼴 다시 하기 — ⌘+Y는 방문 기록)뿐이고 aria-keyshortcuts의 Control+·Meta+는 짝(Control+Y 하나 뺌)', () => {
    const code = tsFiles('src').map((f): [string, string] => [f, codeOf(read(f))]);
    const values = ['en', 'de', 'ja', 'zh-CN'].map((l): [string, string] => [`site/locales/${l}.json`, Object.values(JSON.parse(read(`site/locales/${l}.json`)) as Record<string, string>).join('\n')]);
    const texts: [string, string][] = [...code, ...values, ['index.html', read('index.html')]];
    const bad: string[] = [];
    for (const [f, t] of texts) {
      const m = t.match(new RegExp(RESERVED_TEXT.source, 'g'));
      if (m) bad.push(`${f}: 예약 조합 ${m.join(' · ')}`);
      const lone = t.match(/\b(?:Ctrl|Strg)\+(?!Y\b)[^\s'"]+/g);
      if (lone) bad.push(`${f}: Ctrl 홀로 ${lone.join(' · ')}`);
    }
    const pairs = { Control: new Set<string>(), Meta: new Set<string>() };
    for (const [, t] of code) for (const m of t.matchAll(/\b(Control|Meta)\+((?:Shift\+)?[A-Z])\b/g)) pairs[m[1] as 'Control' | 'Meta'].add(m[2]!);
    const onlyCtrl = [...pairs.Control].filter((x) => !pairs.Meta.has(x));
    const onlyMeta = [...pairs.Meta].filter((x) => !pairs.Control.has(x));
    if (pairs.Control.size < 3) bad.push(`Control+ 값이 너무 적음(${[...pairs.Control].join(' ')}) — 셈 꼴을 다시 볼 것`);
    if (JSON.stringify(onlyCtrl) !== '["Y"]') bad.push(`Control+만 있는 값 ${onlyCtrl.join(' ')}`);
    if (onlyMeta.length) bad.push(`Meta+만 있는 값 ${onlyMeta.join(' ')}`);
    none(`도움말 글 ${texts.length}`, bad);
  });
});

// ───────────────────────── 실제 앱 ─────────────────────────

/** 해석 워커 대신(같은 해석 함수 — altgr341 꼴) */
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
/** 칸·자리 이름 */
function nameOf(el: Element | null): string {
  if (!el) return '없음';
  if (el.matches('input.tree-filter')) return '모델 트리 거르기';
  if (el.matches('input.section-num')) return '단면 위치(숫자)';
  if (el.matches('input.explode-num')) return '분해 거리';
  return `${el.tagName.toLowerCase()}${el.className ? `.${String(el.className).split(' ')[0]}` : ''}`;
}

describe('348차 실제 앱: 가로채는 키는 도움말에 있는 앱 뜻뿐, 입력 칸 편집 키 먹힘 0, Alt+Home·Shift+Ctrl·⌘+O는 브라우저로', () => {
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
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(altgr341과 같은 목록)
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
  });

  /** 앱이 받은 단축키 — 앱 함수(열기·격자·숨기기·격리·홈)와 분해 되돌리기·다시 하기는 기록만, 코어 키는 받았을 때(handleKey 참)만(거두는 함수를 돌려준다) */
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
  interface Got {
    did: string[];
    prevented: boolean;
    /** 초점이 옮겨 간 곳(그대로면 null) */
    to: string | null;
  }
  /** 그 자리에서 키를 한 번 누른 결과 */
  function press(t: Element, init: KeyboardEventInit): Got {
    did.length = 0;
    const before = document.activeElement;
    const e = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
    t.dispatchEvent(e);
    const now = document.activeElement;
    return { did: [...did], prevented: e.defaultPrevented, to: now === before ? null : nameOf(now) };
  }
  const NONE: Got = { did: [], prevented: false, to: null };
  /** 문서·3D 보기·도구 막대에서 기대: 도움말에 있는 앱 뜻이면 그 일 + 막음, 아니면 아무것도 하지 않고 브라우저로 */
  const want = (c: K): Got =>
    c.app === 'pickFile' ? { did: ['pickFile'], prevented: true, to: null } : c.app === 'toggleGrid' ? { did: ['toggleGrid'], prevented: true, to: null } : c.app === 'filter' ? { did: [], prevented: true, to: '모델 트리 거르기' } : NONE;
  const blur = (): void => (document.activeElement as HTMLElement | null)?.blur?.();
  function judge(where: string, t: Element, list: K[], expectOf: (c: K) => Got, bad: string[], before?: () => void): void {
    for (const c of list) {
      blur();
      before?.();
      const got = press(t, c.init);
      const w = expectOf(c);
      if (JSON.stringify(got) !== JSON.stringify(w)) bad.push(`${where} ${c.form}(${c.why}): ${JSON.stringify(got)} ≠ ${JSON.stringify(w)}`);
    }
  }

  it('①②④ 문서·3D 보기·도구 막대: 가로채는 키는 Ctrl·⌘+O(열기)·Ctrl·⌘+F(나무 거르기 칸)·F7(격자)뿐이고 모두 도움말(aria-keyshortcuts·말풍선)에 있다 — Shift+Ctrl·⌘+O·Alt+Home·확대·찾기·저장·인쇄·화면 낭독기 조합은 브라우저로', async () => {
    panel().setTab('tree');
    await settle();
    const bad: string[] = [];
    const canvas = app.viewer!.canvas;
    const targets: [string, Element | null][] = [
      ['문서', document.body],
      ['3D 보기', canvas],
      ['도구 막대', root.querySelector('.toolbar [data-tool=fit]')],
    ];
    const undo = record();
    try {
      for (const [where, t] of targets) {
        if (!t) {
          bad.push(`${where}: 자리를 찾지 못함`);
          continue;
        }
        judge(`${where} ①`, t, CERTAIN, () => NONE, bad);
        judge(`${where} ②`, t, BROWSER, want, bad);
        judge(`${where} ④`, t, READER, () => NONE, bad);
      }
    } finally {
      undo();
      blur();
    }
    // 가로채는 키의 도움말: 단축키 값(화면 읽기 프로그램·말풍선) — 열기 단추·거르기 칸·격자 단추
    const keys = new Set([...document.querySelectorAll('[aria-keyshortcuts]')].flatMap((el) => (el.getAttribute('aria-keyshortcuts') ?? '').split(/\s+/)));
    for (const v of ['Control+O', 'Meta+O', 'Control+F', 'Meta+F', 'F7']) if (!keys.has(v)) bad.push(`도움말 값에 ${v} 없음`);
    const titles = [...document.querySelectorAll('[title]')].map((el) => el.getAttribute('title') ?? '');
    for (const v of ['(Ctrl·⌘+O)', 'Ctrl·⌘+F로', '(F7)']) if (!titles.some((s) => s.includes(v))) bad.push(`말풍선에 ${v} 없음`);
    none('문서·3D 보기·도구 막대', bad);
  }, 30_000);

  it('② 입력 칸 넷(나무 거르기·단면 위치·분해 거리)에서 편집 키(Ctrl·⌘ + C·V·X·A·Z·Y·Shift+Z, Shift·Alt·Ctrl·⌘ + ↓)·브라우저 키·화면 낭독기 조합이 앱 단축키를 부르지 않고 막히지 않으며 초점 그대로 — 분해 중 문서의 Ctrl·⌘+Z·Shift+Z·Ctrl+Y는 손질 되돌리기·다시 하기(도움말에 있음)', async () => {
    const bad: string[] = [];
    const met: string[] = [];
    const fields = (screen: string): void => {
      const undo = record();
      try {
        for (const el of document.querySelectorAll<HTMLElement>('input.tree-filter, input.section-num, input.explode-num')) {
          if (el.closest('.viewer-host') || met.includes(nameOf(el))) continue;
          met.push(nameOf(el));
          judge(`${screen} ${nameOf(el)}`, el, [...EDIT, ...BROWSER, ...READER], () => NONE, bad, () => el.focus());
        }
      } finally {
        undo();
        blur();
      }
    };
    panel().setTab('tree');
    await settle();
    app.setSectionAxis('z');
    await settle();
    fields('단면');
    app.setSectionAxis(null);
    await settle();
    const d = app.doc!;
    const key = d.scene.meshes.map((m) => productKeyOf(d.products, m.id)).find((x): x is string => !!x)!;
    app.selectKey(key);
    app.toggleExplode(true);
    await vi.waitFor(
      () => {
        if (!app.tweakTool || !app.explodeOpen) throw new Error('분해 조각을 아직 받지 않음');
      },
      { timeout: 5_000, interval: 10 },
    );
    await settle();
    let docUndo: string[][] = [];
    try {
      fields('분해');
      const undo = record();
      try {
        docUndo = [{ key: 'z', code: 'KeyZ', ctrlKey: true }, { key: 'z', code: 'KeyZ', metaKey: true }, { key: 'Z', code: 'KeyZ', ctrlKey: true, shiftKey: true }, { key: 'y', code: 'KeyY', ctrlKey: true }].map((init) => {
          blur();
          return press(document.body, init).did;
        });
      } finally {
        undo();
      }
    } finally {
      app.toggleExplode(false);
      app.selectKey(null);
      await settle();
      blur();
    }
    for (const n of ['모델 트리 거르기', '단면 위치(숫자)', '분해 거리']) if (!met.includes(n)) bad.push(`만나지 못한 칸: ${n}`);
    // 헛돌지 않음: 거르기 칸의 수식 키 없는 ↓는 첫 나무 줄로
    const filter = root.querySelector<HTMLElement>('input.tree-filter');
    filter?.focus();
    const down = filter ? press(filter, { key: 'ArrowDown', code: 'ArrowDown' }) : null;
    if (!down?.prevented || down.to !== 'div.tree-row') bad.push(`거르기 칸 ↓가 첫 줄로 가지 않음: ${JSON.stringify(down)}`);
    blur();
    none(`입력 칸 ${met.join(' · ')}`, bad);
    expect(docUndo).toEqual([['undo'], ['undo'], ['redo'], ['redo']]);
  }, 30_000);

  it('② Alt+Home(홈페이지)은 나무 줄·패널 손잡이·열린 메뉴·문서에서 막지 않고 초점 그대로 — 같은 자리 Home은 그대로(맨 위 줄·기본 크기·첫 항목·홈 뷰)', async () => {
    panel().setTab('tree');
    await settle();
    const bad: string[] = [];
    const altHome: KeyboardEventInit = { key: 'Home', code: 'Home', altKey: true };
    const home: KeyboardEventInit = { key: 'Home', code: 'Home' };
    const undo = record();
    try {
      // 나무 줄: End로 끝 줄에 간 뒤 Alt+Home → 그대로, Home → 첫 줄
      const row = root.querySelector<HTMLElement>('.tree-row[data-key]');
      if (!row) bad.push('나무 줄을 찾지 못함');
      else {
        row.focus();
        press(row, { key: 'End', code: 'End' });
        const last = document.activeElement!;
        const a = press(last, altHome);
        if (a.prevented || a.to || a.did.length) bad.push(`나무 줄 Alt+Home: ${JSON.stringify(a)}`);
        const h = press(last, home);
        // 줄이 하나뿐이면 End·Home이 그 자리 — 막기만 본다
        if (!h.prevented || (last !== row && !h.to)) bad.push(`나무 줄 Home이 첫 줄로 가지 않음: ${JSON.stringify(h)}`);
      }
      // 패널 손잡이
      const sep = root.querySelector<HTMLElement>('.panel-resizer');
      if (!sep) bad.push('패널 손잡이를 찾지 못함');
      else {
        sep.focus();
        const a = press(sep, altHome);
        if (a.prevented || a.to || a.did.length) bad.push(`패널 손잡이 Alt+Home: ${JSON.stringify(a)}`);
        if (!press(sep, home).prevented) bad.push('패널 손잡이 Home이 막히지 않음(기본 크기)');
      }
      // 열린 메뉴(표준 뷰): End로 끝 항목 → Alt+Home 그대로 → Home 첫 항목
      const views = root.querySelector<HTMLElement>('.toolbar [data-tool=views]');
      if (!views) bad.push('표준 뷰 단추를 찾지 못함');
      else {
        views.click();
        await settle();
        const item = document.activeElement;
        if (!item?.closest('.menu')) bad.push(`메뉴 항목에 초점이 없음(${nameOf(item)})`);
        else {
          press(item, { key: 'End', code: 'End' });
          const last = document.activeElement!;
          const a = press(last, altHome);
          if (a.prevented || a.to || a.did.length) bad.push(`메뉴 Alt+Home: ${JSON.stringify(a)}`);
          const h = press(last, home);
          if (!h.prevented || !h.to) bad.push(`메뉴 Home이 첫 항목으로 가지 않음: ${JSON.stringify(h)}`);
        }
        closeMenu();
        await settle();
      }
      // 문서: Alt+Home은 아무것도 하지 않고, Home은 홈 뷰
      blur();
      const a = press(document.body, altHome);
      if (a.prevented || a.did.length) bad.push(`문서 Alt+Home: ${JSON.stringify(a)}`);
      const h = press(document.body, home);
      if (!h.prevented || JSON.stringify(h.did) !== '["goHome"]') bad.push(`문서 Home이 홈 뷰가 아님: ${JSON.stringify(h)}`);
    } finally {
      undo();
      blur();
    }
    none('Alt+Home', bad);
    expect(uncaught).toEqual([]);
  }, 30_000);
});
