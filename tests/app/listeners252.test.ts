// @vitest-environment jsdom
/**
 * 252차(재발 막기): 앱이 사는 동안 한 번만 다는 듣기·관찰자는 괜찮지만, 문서를 열 때마다·패널을 다시 그릴 때마다·메뉴·대화 상자를 열 때마다·끌 때마다
 * window·document·오래 사는 칸(앱 뿌리·3D 보기 칸·캔버스·캔버스 부모·패널 본문)에 다는 듣기(addEventListener)와 관찰자(MutationObserver·ResizeObserver·matchMedia 듣기)는
 * 그것이 사라질 때 떼야 한다 — 떼지 않으면 열 때마다 하나씩 쌓여 옛 문서를 붙잡고 한 사건에 옛 처리기가 거듭 돈다(리드가 적어 둔 기준).
 * - 감사 표(ROWS — README 개발 절 252차 문단·.runtime 표와 같은 id): src 전체 .ts에서 window·document·앞 없는 창 듣기, matchMedia 목록 듣기, 오래 사는 칸 듣기(WATCH 이름),
 *   관찰자 만들기를 파일·대상마다 세어 표의 자리 수와 같다(새 자리가 생기면 표에 다는 때·떼는 자리를 적어야 통과). 다는 때의 근거(부르는 곳 한 곳·??=·모듈 깃발)와
 *   떼는 짝(문서마다·다시 그릴 때마다·메뉴·끌기 갈래)을 원문으로 본다. 252차 감사에서 쌓이는 것은 0이었다(고침 없음).
 * - 실제 앱(StepApp — jsdom, main.ts와 같은 길: 생성 → 번역층 → start, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수 parseStepFile로): 예제 문서를 다섯 번 열고
 *   둘째 뒤와 다섯째 뒤에 살아 있는 듣기 수(window·document·문서에 붙은 칸 — EventTarget·창의 addEventListener·removeEventListener를 감싸 셈)·matchMedia 목록 듣기·
 *   관찰자(observe한 뒤 disconnect하지 않은 것) 수가 같다. 패널 탭 다시 그리기·수 꼴 바꿈·작업 메뉴·대화 상자 둘을 다섯 판 열고 닫아도 둘째 판 뒤와 다섯째 판 뒤가 같다.
 *   셈이 비지 않는지: 패널이 앞 가상 목록을 놓지 않게 하면(dropLists를 비움) 다시 그릴 때마다 패널 본문 듣기·관찰자가 늘어남을 잡는다.
 * - ci-guard 5번: 앱이 기다리지 않고 받는 조각(뷰어 조각·접선·내보내기·보기 링크·분해·예제·곡면, 코어의 묶어 그리기·면 미리 보기)은 beforeAll에서 먼저 받는다(맨 위 곁효과는
 *   뷰어 조각의 warmMerging 하나 — 앱이 받을 때와 같다). 13번: 기다림은 마감 시간 안에서 DOM이 조용할 때까지.
 * src를 소스 글로 읽는다(ci-guard 12번 — 아래 파일의 듣기·관찰자 줄을 바꾸면 이 시험도).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog, dialogOpen } from '../../src/app/dialog';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu, menuOpen } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { Panel } from '../../src/app/panel';
import type { ParseOptions } from '../../src/app/protocol';
import { fake2d, fakeGL } from './fakeview';

const ROOT = join(__dirname, '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
/** src 아래 .ts 전부(저장소 기준 경로, 이름 차례) */
function tsFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir))
    .sort()
    .flatMap((f) => (statSync(join(ROOT, dir, f)).isDirectory() ? tsFiles(`${dir}/${f}`) : f.endsWith('.ts') ? [`${dir}/${f}`] : []));
}
/** 줄머리 주석(/** … *\/·//)을 뺀 코드(244차 status244·246차 keytrap246과 같은 꼴) */
const codeOf = (t: string): string => t.replace(/^\s*\/\*[\s\S]*?\*\//gm, '').replace(/^\s*\/\/.*$/gm, '');
const SRC: [file: string, code: string][] = tsFiles('src').map((f) => [f, codeOf(read(f))]);
const codeAt = (file: string): string => SRC.find(([f]) => f === file)?.[1] ?? '';

const AIM = 'src/app/aim.ts';
const APP = 'src/app/app.ts';
const DOM = 'src/app/dom.ts';
const EDRAG = 'src/app/explodedrag.ts';
const ETOOL = 'src/app/explodetool.ts';
const I18N = 'src/app/i18n.ts';
const KEYNAV = 'src/app/keynav.ts';
const KSNAP = 'src/app/keysnap.ts';
const LAVOID = 'src/app/labelavoid.ts';
const MAIN = 'src/app/main.ts';
const MENU = 'src/app/menu.ts';
const PANEL = 'src/app/panel.ts';
const RESIZE = 'src/app/resize.ts';
const TAN = 'src/app/tangent.ts';
const TREE = 'src/app/treeview.ts';

// ───────────────────────── 감사 표 ─────────────────────────

/** 다는 때: app 앱이 사는 동안 한 번 · redraw 패널 본문을 다시 그릴 때마다 · menu 메뉴를 열 때마다 · drag 끌기(누름)마다 · toast 시간으로 닫는 알림마다(283차 — 빠질 때 뗌) */
type When = 'app' | 'redraw' | 'menu' | 'drag' | 'toast';
interface Row {
  id: string;
  file: string;
  /** 대상(코드의 받는 쪽 — 앞 없는 창 듣기는 window, 관찰자는 그 이름) */
  recv: string;
  /** 자리 수 */
  n: number;
  events: string;
  when: When;
  /** 다는 자리 원문 */
  at: string | RegExp;
  /** 떼는 짝 원문(앱 한 번이면 없어도 됨) */
  off?: string | RegExp;
}

const ROWS: Row[] = [
  { id: 'W1~8', file: APP, recv: 'window', n: 8, events: 'keydown·keydown(캡처)·keyup·blur·dragenter·dragover·dragleave·drop', when: 'app', at: /private bindWindow\(\): void \{\s*window\.addEventListener\('keydown', \(ev\) => this\.onKey\(ev\)\);/ },
  { id: 'W15', file: APP, recv: 'window', n: 1, events: 'pointermove(268차 — 끌기 뒤 첫 움직임에 남은 끌어 놓기 덮개를 걷는다)', when: 'app', at: "window.addEventListener('pointermove', () => {\n      if (!depth) return;" },
  // 302차: 시작과 해시 바꿈이 같은 hashView(읽을 칸이 없는 보기 링크면 한 줄 경고 — openlink302)를 부른다(듣개는 그대로 하나)
  { id: 'W9', file: APP, recv: 'window', n: 1, events: 'hashchange', when: 'app', at: "this.pendingView = hashView();\n    window.addEventListener('hashchange', () => {" },
  { id: 'W16', file: APP, recv: 'window', n: 1, events: 'pageshow(274차 — 뒤로·앞으로 가기로 되살린 쪽은 최근 문서를 다시 읽는다)', when: 'app', at: "window.addEventListener('pageshow', (e) => {\n      if (e.persisted) void this.refreshRecent();" },
  { id: 'W17·W18', file: APP, recv: 'window', n: 2, events: 'beforeprint·afterprint(275차 — 인쇄 동안 3D 보기를 지금 화면 그림으로 바꿔 두고 걷는다)', when: 'app', at: "window.addEventListener('beforeprint', () => {\n      unprint();" },
  { id: 'W19', file: APP, recv: 'window', n: 1, events: 'storage(285차 — 같은 앱을 연 다른 탭이 고른 테마를 따라간다, 쓰지 않음; 295차 — 저장소 비우기(key null)도)', when: 'app', at: "window.addEventListener('storage', (e) => {\n      if (e.key === THEME_KEY || e.key === null) this.setTheme(readStoredTheme(safeLocalStorage()), false);" },
  { id: 'W20', file: APP, recv: 'window', n: 1, events: 'online(371차 — 연결이 돌아오면 받기 실패 글에 단 끊김 덧붙임을 뗀다)', when: 'app', at: "window.addEventListener('online', () => {\n      for (const t of offlineNoted()) {" },
  { id: 'D10', file: APP, recv: 'document', n: 1, events: 'visibilitychange(283차 — 숨었던 탭이 보이면 최근 문서를 다시 읽는다)', when: 'app', at: "document.addEventListener('visibilitychange', () => {\n      const a = document.activeElement as HTMLElement;" },
  { id: 'D9', file: DOM, recv: 'document', n: 1, events: 'visibilitychange(283차 — 시간으로 닫는 알림마다: 탭이 숨은 동안 알림 시계를 멈추고 보이면 처음 시간)', when: 'toast', at: "document.addEventListener('visibilitychange', arm);", off: "offVisible.set(t, () => (clearTimeout(timer), document.removeEventListener('visibilitychange', arm)));" },
  { id: 'M1', file: APP, recv: 'this.systemDark', n: 1, events: 'change', when: 'app', at: "this.systemDark?.addEventListener('change', () => {" },
  { id: 'M2', file: APP, recv: 'this.phone', n: 1, events: 'change', when: 'app', at: "this.phone?.addEventListener('change', () => {" },
  { id: 'M4', file: APP, recv: 'this.coarse', n: 1, events: 'change(278차 — 손가락 ↔ 마우스: 파일 고르기 거르개·측정 안내를 지금 입력 방식으로)', when: 'app', at: "this.coarse?.addEventListener('change', () => {" },
  { id: 'C1', file: APP, recv: 'root', n: 1, events: 'languagechange', when: 'app', at: "constructor(root: HTMLElement) {\n    root.addEventListener('languagechange', () => {" },
  { id: 'C2~6', file: APP, recv: 'this.hostEl', n: 5, events: 'pointerdown·contextmenu·pointerup·pointermove·pointerleave', when: 'app', at: "this.hostEl.addEventListener('pointerleave', () => {" },
  { id: 'C7', file: APP, recv: 'v.canvas', n: 1, events: 'focus·blur', when: 'app', at: "for (const t of ['focus', 'blur']) v.canvas.addEventListener(t, () => this.refreshLock());\n    this.viewer = v;" },
  { id: 'W10~12', file: ETOOL, recv: 'window', n: 3, events: 'keydown·keyup(캡처)·blur', when: 'drag', at: "private listenAlt(): void {\n    this.unkeys?.();", off: "this.unkeys = () => {\n      window.removeEventListener('keydown', key, true);\n      window.removeEventListener('keyup', key, true);\n      window.removeEventListener('blur', blur);\n    };" },
  { id: 'W13', file: MENU, recv: 'window', n: 1, events: 'resize', when: 'menu', at: "window.addEventListener('resize', onResize);\n  current = { el, anchor, close };", off: "window.removeEventListener('resize', onResize);" },
  { id: 'D1~3', file: MENU, recv: 'document', n: 3, events: 'pointerdown·focusin·keydown(캡처)', when: 'menu', at: "document.addEventListener('pointerdown', onDown, true);\n  document.addEventListener('focusin', onDown, true);\n  document.addEventListener('keydown', onKey, true);", off: "document.removeEventListener('pointerdown', onDown, true);\n    document.removeEventListener('focusin', onDown, true);\n    document.removeEventListener('keydown', onKey, true);" },
  { id: 'R2', file: MENU, recv: 'ResizeObserver', n: 1, events: '메뉴 크기', when: 'menu', at: 'const sized = typeof ResizeObserver', off: 'const close = () => {\n    sized?.disconnect();' },
  { id: 'W14', file: TREE, recv: 'window', n: 1, events: 'keydown(Ctrl·⌘+F)', when: 'app', at: "if (!findBound) {\n    findBound = true;\n    window.addEventListener('keydown', (ev) => void findToFilter(ev));" },
  { id: 'D4~8', file: TREE, recv: 'document', n: 5, events: 'pointerdown·pointermove·pointerup·pointercancel·click(캡처)', when: 'app', at: 'if (!holdBound) {\n    holdBound = true;' },
  { id: 'C13', file: TREE, recv: 'scroller', n: 1, events: 'scroll', when: 'redraw', at: "scroller.addEventListener('scroll', this.onScroll, { passive: true });", off: "this.scroller.removeEventListener('scroll', this.onScroll);" },
  { id: 'R4', file: TREE, recv: 'ResizeObserver', n: 1, events: '패널 본문·잰 줄 크기', when: 'redraw', at: '(this.ro = new ResizeObserver(this.onResize)).observe(scroller);', off: 'this.ro?.disconnect();' },
  { id: 'G1', file: KEYNAV, recv: 'window', n: 1, events: 'resize(앞 없음)', when: 'app', at: "  addEventListener('resize', onResize);", off: "  removeEventListener('resize', onResize);" },
  { id: 'C12', file: KEYNAV, recv: 'root', n: 4, events: 'keydown·focusin·click(캡처)·keydown(캡처)', when: 'app', at: "root.addEventListener('keydown', rescue, true);", off: "root.removeEventListener('keydown', rescue, true);" },
  { id: 'O3', file: KEYNAV, recv: 'MutationObserver', n: 1, events: '앱 뿌리 aria-checked·disabled', when: 'app', at: 'const mo = new MutationObserver(', off: 'mo.disconnect();' },
  { id: 'C8', file: KSNAP, recv: 'v.canvas', n: 1, events: 'keydown', when: 'app', at: "v.canvas.addEventListener('keydown', (e) => {" },
  { id: 'C9', file: TAN, recv: 'canvas', n: 4, events: 'pointermove·pointerdown·wheel·pointerleave', when: 'app', at: "canvas.addEventListener('wheel', drop, { passive: true });" },
  { id: 'C10', file: AIM, recv: 'this.trap', n: 1, events: 'pointerdown·pointermove·pointerup·pointercancel(listen 넷)', when: 'app', at: 'this.trap.addEventListener(type, h, true);', off: 'this.off.push(() => this.trap.removeEventListener(type, h, true));' },
  { id: 'C11', file: EDRAG, recv: 't', n: 3, events: 'pointermove·pointerup·pointercancel(캡처)', when: 'drag', at: 'private listen(): void {\n    const t = this.trap;', off: "this.unlisten = () => {\n      t.removeEventListener('pointermove', move, true);\n      t.removeEventListener('pointerup', up, true);\n      t.removeEventListener('pointercancel', cancel, true);\n    };" },
  { id: 'M3', file: RESIZE, recv: 'this.narrow', n: 1, events: 'change', when: 'app', at: "this.narrow?.addEventListener('change', () => this.sync());" },
  { id: 'R3', file: RESIZE, recv: 'ResizeObserver', n: 1, events: '패널·작업 칸 크기', when: 'app', at: 'const ro = new ResizeObserver(() => this.value());' },
  { id: 'R1', file: LAVOID, recv: 'ResizeObserver', n: 1, events: '캔버스·띠 크기', when: 'app', at: 'const ro = new ResizeObserver(() => this.update());' },
  { id: 'O1·O2', file: I18N, recv: 'MutationObserver', n: 2, events: '문서 글·제목', when: 'app', at: 'const titleObserver = new MutationObserver(() => {', off: 'observer.disconnect(); titleObserver.disconnect();' },
];

/** 받는 쪽이 창·문서인가(앞 없는 addEventListener는 창) */
const GLOBAL = /^(?:window|document|globalThis|self|top|parent|visualViewport)(?:\.|$)/;
/** 오래 사는 칸·matchMedia 목록의 이름(앱 뿌리·3D 보기 칸·캔버스·캔버스 부모·패널 본문·보기 칸·알림 칸 — 어느 파일이든 이 이름에 달면 표에) */
const WATCH = new Set(['root', 'this.root', 'hostEl', 'this.hostEl', 'canvas', 'v.canvas', 'this.canvas', 'viewer.canvas', 'this.viewer.canvas', 'trap', 'this.trap', 'scroller', 'this.scroller', 'this.body', 'viewEl', 'this.viewEl', 'this.toasts', 'this.systemDark', 'this.phone', 'this.narrow', 'this.coarse', 'narrow', 'phone', 'mql']);
/** 파일마다 오래 사는 칸을 가리키는 짧은 이름(분해 끌기의 t = 캔버스 부모) */
const EXTRA: Record<string, string[]> = { [EDRAG]: ['t'] };

/** 파일 코드의 셈: 대상마다 듣는 자리 수(창·문서·WATCH·EXTRA만, 괄호 식 받는 쪽은 '(식)'), 관찰자 만들기 수 */
function census(file: string, code: string): Record<string, number> {
  const out: Record<string, number> = {};
  const add = (k: string): void => void (out[k] = (out[k] ?? 0) + 1);
  for (const m of code.matchAll(/(^|[^\w$.)\]])((?:[A-Za-z_$][\w$]*\??\.)*)addEventListener\(/gm)) {
    const recv = m[2]!.replace(/\?/g, '').replace(/\.$/, '') || 'window';
    if (GLOBAL.test(recv) || WATCH.has(recv) || (EXTRA[file] ?? []).includes(recv)) add(recv);
  }
  for (let i = code.match(/[)\]]\??\.addEventListener\(/g)?.length ?? 0; i > 0; i--) add('(식)');
  for (const m of code.matchAll(/new (MutationObserver|ResizeObserver|IntersectionObserver|PerformanceObserver)\(/g)) add(m[1]!);
  return out;
}

const has = (file: string, p: string | RegExp): boolean => (typeof p === 'string' ? codeAt(file).includes(p) : p.test(codeAt(file)));
const count = (file: string, p: string | RegExp): number =>
  typeof p === 'string' ? codeAt(file).split(p).length - 1 : [...codeAt(file).matchAll(new RegExp(p.source, p.flags.includes('g') ? p.flags : `${p.flags}g`))].length;

/** 다는 때 근거: [파일, 원문, 그 수] — 앱 한 번(부르는 곳 하나·??=·한 번만 만든다)과 다시 그릴 때·메뉴·끌기 갈래의 「달기 전에 앞 것을 뗀다」 */
const WHEN: [file: string, proof: string | RegExp, n: number, why: string][] = [
  [APP, 'this.bindWindow();', 1, 'W1~8·W15·W17·W18·W19·W20·M1·M2·M4 — 생성자에서만'],
  [MAIN, 'void app.start();', 1, 'W9·W16·D10 — main.ts에서만'],
  [DOM, 'offVisible.get(x)?.();', 1, 'D9 — 알림이 빠지는 길(닫기·동작 단추·한도로 빼기·시간·앱이 부르는 닫기)은 모두 drop에서 뗀다'],
  [MAIN, 'void installLocalization(root,', 1, 'O1·O2 — main.ts에서만'],
  [APP, /this\.viewer = /, 1, 'C2~10·C12·G1·O3 — 뷰어는 ensureViewer 한 곳에서 한 번 만든다'],
  [APP, /this\.viewer\??\.dispose\(/, 0, '뷰어를 버리고 다시 만드는 곳 없음'],
  [APP, 'private async ensureViewer(): Promise<void> {\n    if (this.viewer) return;', 1, '있으면 그대로'],
  [APP, 'core.installKeyNav(this.root);', 1, 'G1·C12·O3'],
  [APP, 'this.keySnap = core.installKeySnap(v, {', 1, 'C8'],
  [APP, 'this.aim = new core.TouchAim(v.canvas, {', 1, 'C10'],
  [APP, 'this.tangents ??= new m.TangentLock(', 1, 'C9'],
  [APP, 'this.labelAvoid ??= new m.LabelAvoid(v, this.viewEl);', 1, 'R1'],
  [APP, 'this.resizer = new PanelResizer(root,', 1, 'M3·R3 — 생성자'],
  // 320차: 건너뛰기 단추 click — 생성자에서 한 번 만든 칸 하나에 한 번(앱 사는 동안 — 위 셈 대상(창·문서·오래 사는 칸) 밖, 다른 단추 click과 같은 꼴, bypass320)
  [APP, "skip.addEventListener('click', () => (this.loading ? cancel : this.doc ? this.viewer?.canvas : this.startOpen)?.focus());", 1, '320차 건너뛰기 — 생성자에서 한 번'],
  [APP, "return (this.explodeLoad ??= import('./explodebar').then(", 1, '분해 조각 한 번'],
  [ETOOL, 'this.drag ??= new ExplodeDrag(viewer, {', 1, 'C11의 끌기 손짓 한 번'],
  [EDRAG, 'grab(x: number, y: number, pointerId: number): boolean {\n    if (this.active) return false;', 1, 'C11 — 잡은 것이 있으면 다시 달지 않음'],
  [EDRAG, 'private drop(): void {\n    this.unlisten?.();', 1, 'C11 떼기'],
  [ETOOL, /this\.unkeys\?\.\(\);\n\s*this\.unkeys = null;/, 1, 'W10~12 — 끌기 끝(end)에서 뗌'],
  // 293차: back이 숨은 연 단추 대신 도구 막대 Tab 멈춤으로 가는 줄(resize293) — 새 메뉴 전에 앞 메뉴를 닫는 차례는 그대로
  // 544차: 메뉴 칸에 tabindex(꺼진 항목을 눌러도 초점이 남게)와 그 까닭 주석 한 줄
  [MENU, /\?\.focus\(\{ preventScroll: true \}\);\n  closeMenu\(\);\n  \/\/ [^\n]*\n  const el = h\('div', \{ class: 'menu', role: 'menu', 'aria-label': label, tabindex: '-1' \}\);/, 1, 'W13·D1~3·R2 — 새 메뉴 전에 앞 메뉴를 닫음'],
  [MENU, 'export function closeMenu(): boolean {\n  if (!current) return false;\n  current.close();', 1, '닫는 길은 모두 close'],
  [PANEL, /this\.dropLists\(\);\n\s*this\.body\.innerHTML = '';/, 2, 'C13·R4 — 본문을 비우기 전에 늘 앞 가상 목록을 놓음(render·renderBody)'],
  [PANEL, 'this.tree?.list.dispose();\n    this.groupList?.dispose();\n    this.pmi?.lists.forEach((l) => l.dispose());', 1, '나무·부품별 보이기·PMI 표'],
  [PANEL, /this\.renderTree\(d\)/, 1, '나무는 renderBody에서만 그린다'],
];

describe('듣기·관찰자 감사 표(소스 글)', () => {
  it('창·문서·오래 사는 칸 듣기와 관찰자 만들기가 파일·대상마다 표의 자리 수와 같다(새 자리는 표에 다는 때·떼는 자리를 적어야 통과)', () => {
    const want: Record<string, Record<string, number>> = {};
    for (const r of ROWS) (want[r.file] ??= {})[r.recv] = (want[r.file]![r.recv] ?? 0) + r.n;
    const got: Record<string, Record<string, number>> = {};
    for (const [f, c] of SRC) {
      const n = census(f, c);
      if (Object.keys(n).length) got[f] = n;
    }
    expect(got).toEqual(want);
    // 리드 셈(252차 지시문)과 같다: window. 14 + 앞 없음 1, document. 8, MutationObserver 3, ResizeObserver 4 — 268차: 창 pointermove 하나(W15)를 더해 window. 15,
    // 274차: 창 pageshow 하나(W16)를 더해 window. 16, 275차: 창 beforeprint·afterprint 둘(W17·W18)을 더해 window. 18,
    // 283차: 문서 visibilitychange 둘(D9 알림마다·D10 앱 한 번)을 더해 document. 10, 285차: 창 storage 하나(W19 — 다른 탭 테마)를 더해 window. 19,
    // 371차: 창 online 하나(W20 — 연결이 돌아오면 끊김 덧붙임을 뗀다)를 더해 window. 20
    const sum = (k: string) => Object.values(got).reduce((a, m) => a + (m[k] ?? 0), 0);
    expect([sum('window'), sum('document'), sum('MutationObserver'), sum('ResizeObserver'), sum('(식)')]).toEqual([21, 10, 3, 4, 0]);
    expect(SRC.reduce((a, [, c]) => a + (c.match(/window\.addEventListener\(/g)?.length ?? 0), 0)).toBe(20);
    // 떼는 자리 18(283차 D9 떼기 +1)·setInterval 0·matchMedia( 4(앱 생성자 — 목록은 한 번 만든다)
    // 309차: + 독립 창 판정 하나(app.ts standaloneWindow — 부를 때마다 지금 값, 목록·듣기 아님 — standalone309) → 파일 5, 생성자 4 그대로
    expect(SRC.reduce((a, [, c]) => a + (c.match(/removeEventListener\(/g)?.length ?? 0), 0)).toBe(18);
    expect(SRC.filter(([, c]) => /\bsetInterval\(/.test(c)).map(([f]) => f)).toEqual([]);
    expect(SRC.filter(([, c]) => /\bmatchMedia\(/.test(c)).map(([f, c]) => [f, c.match(/\bmatchMedia\(/g)!.length])).toEqual([[APP, 5]]);
    const ctor = codeAt(APP).slice(codeAt(APP).indexOf('constructor(root: HTMLElement) {'), codeAt(APP).indexOf('private buildStart(): HTMLElement {'));
    expect(ctor.match(/\bmatchMedia\(/g)).toHaveLength(4);
    // 셈이 비지 않는지: 표 밖 자리(창·오래 사는 칸·관찰자·괄호 식)를 잡고, 그때 만든 칸 자기 듣기는 셈 밖
    expect(census(APP, "window.addEventListener('resize', f);\nthis.hostEl.addEventListener('wheel', g);\naddEventListener('focus', h);\nnew ResizeObserver(k).observe(x);\n(el as X).addEventListener('x', f);\nb.addEventListener('click', f);")).toEqual({ window: 2, 'this.hostEl': 1, ResizeObserver: 1, '(식)': 1 });
    expect(census(MENU, codeOf("el.removeEventListener('click', f);\nthis.btn.addEventListener('click', f);\n// window.addEventListener('x', f)"))).toEqual({});
  });

  it('줄마다 다는 자리 원문이 있고, 앱 한 번이 아닌 줄은 떼는 짝이 있다 — 다는 때 근거(부르는 곳 하나·??=·달기 전에 앞 것을 뗌)도 원문 그대로', () => {
    for (const r of ROWS) {
      expect([r.id, has(r.file, r.at)]).toEqual([r.id, true]);
      if (r.off !== undefined) expect([r.id, 'off', has(r.file, r.off)]).toEqual([r.id, 'off', true]);
      else expect([r.id, r.when]).toEqual([r.id, 'app']);
    }
    for (const [f, p, n, why] of WHEN) expect([why, count(f, p)]).toEqual([why, n]);
    expect(new Set(ROWS.map((r) => r.id)).size).toBe(ROWS.length);
    // 갈래 수: 앱 한 번 26줄(자리 49 — 268차 W15·274차 W16·275차 W17·W18·278차 M4·283차 D10·285차 W19·371차 W20)·다시 그릴 때 2줄(2)·메뉴 3줄(5)·끌기 2줄(6)·알림마다 1줄(1 — 283차 D9) — 모두 34줄·자리 63
    const by = (w: When) => ROWS.filter((r) => r.when === w);
    const sites = (rs: Row[]) => rs.reduce((a, r) => a + r.n, 0);
    expect((['app', 'redraw', 'menu', 'drag', 'toast'] as When[]).map((w) => [by(w).length, sites(by(w))])).toEqual([[26, 49], [2, 2], [3, 5], [2, 6], [1, 1]]);
    expect([ROWS.length, sites(ROWS)]).toEqual([34, 63]);
  });
});

// ───────────────────────── 실제 앱 ─────────────────────────

/** 살아 있는 듣기: 대상 → (사건|캡처|처리기 번호) */
const live = new Map<object, Set<string>>();
const fnIds = new WeakMap<object, number>();
let nextFn = 1;
function keyOf(type: string, fn: unknown, opts: unknown): string | null {
  if (!fn || (typeof fn !== 'function' && typeof fn !== 'object')) return null;
  let id = fnIds.get(fn as object);
  if (!id) fnIds.set(fn as object, (id = nextFn++));
  const capture = typeof opts === 'boolean' ? opts : !!(opts as { capture?: boolean } | null | undefined)?.capture;
  return `${type}|${capture ? 1 : 0}|${id}`;
}
function track(target: object, type: string, fn: unknown, opts: unknown, on: boolean): void {
  const k = keyOf(type, fn, opts);
  if (!k) return;
  let s = live.get(target);
  if (!on) return void s?.delete(k);
  if (!s) live.set(target, (s = new Set()));
  s.add(k);
  const signal = (opts as { signal?: AbortSignal } | null | undefined)?.signal;
  signal?.addEventListener('abort', () => s!.delete(k));
}

/** matchMedia 목록마다 살아 있는 듣기 */
const media: Set<string>[] = [];
/** observe한 뒤 disconnect하지 않은 관찰자 */
const moLive = new Set<object>();
const roLive = new Set<object>();

type G = Record<string, unknown>;
const g = globalThis as unknown as G;
const NativeMO = MutationObserver;
const saved = {
  add: EventTarget.prototype.addEventListener,
  remove: EventTarget.prototype.removeEventListener,
  winAdd: window.addEventListener,
  winRemove: window.removeEventListener,
  getContext: HTMLCanvasElement.prototype.getContext,
  rect: Element.prototype.getBoundingClientRect,
  mo: g.MutationObserver,
  ro: g.ResizeObserver,
  mm: g.matchMedia,
  worker: g.Worker,
};

/** 가짜 해석 워커: 해석 요청은 같은 해석 함수(src/app/job.ts — 워커 본문과 같은 일)로, 질량 속성 적분 요청은 받기만, 곡면 요청은 없음으로 */
class FakeWorker {
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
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

let root: HTMLElement;
let app: StepApp;
let unlocalize: (() => void) | null = null;

beforeAll(async () => {
  // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(코어 조각 둘 → 뷰어 조각 — 뷰어 조각 맨 위 warmMerging이 코어 묶어 그리기 조각을 받는다)
  await import('opencad-viewer3d/mergegl');
  await import('opencad-viewer3d/pickpreview');
  await import('../../src/app/viewerkit');
  await import('../../src/app/tangent');
  await import('../../src/app/export');
  await import('../../src/app/selink');
  await import('../../src/app/explodebar');
  await import('../../src/app/sample');
  await import('../../src/facesurf');
  const proto = EventTarget.prototype;
  proto.addEventListener = function (this: EventTarget, type: string, fn: EventListenerOrEventListenerObject | null, opts?: boolean | AddEventListenerOptions) {
    track(this, type, fn, opts, true);
    return saved.add.call(this, type, fn, opts);
  };
  proto.removeEventListener = function (this: EventTarget, type: string, fn: EventListenerOrEventListenerObject | null, opts?: boolean | EventListenerOptions) {
    track(this, type, fn, opts, false);
    return saved.remove.call(this, type, fn, opts);
  };
  // jsdom 환경의 창 함수는 미리 묶여 있어(vitest populateGlobal) 원형을 감싸도 닿지 않는다 — 창 것은 따로 감싼다(앞 없는 addEventListener도 이 길)
  if (saved.winAdd !== saved.add) {
    g.addEventListener = (type: string, fn: EventListenerOrEventListenerObject | null, opts?: boolean | AddEventListenerOptions) => {
      track(window, type, fn, opts, true);
      return saved.winAdd(type, fn as EventListenerOrEventListenerObject, opts);
    };
    g.removeEventListener = (type: string, fn: EventListenerOrEventListenerObject | null, opts?: boolean | EventListenerOptions) => {
      track(window, type, fn, opts, false);
      return saved.winRemove(type, fn as EventListenerOrEventListenerObject, opts);
    };
  }
  // 관찰자는 실제 것을 만들고 observe·disconnect만 감싼다(jsdom 겉 클래스를 상속하지 않는다)
  g.MutationObserver = function (cb: MutationCallback): MutationObserver {
    const mo = new NativeMO(cb);
    const observe = mo.observe.bind(mo);
    const disconnect = mo.disconnect.bind(mo);
    mo.observe = (t: Node, o?: MutationObserverInit) => {
      moLive.add(mo);
      observe(t, o);
    };
    mo.disconnect = () => {
      moLive.delete(mo);
      disconnect();
    };
    return mo;
  };
  g.ResizeObserver = class {
    observe(): void {
      roLive.add(this);
    }
    unobserve(): void {}
    disconnect(): void {
      roLive.delete(this);
    }
  };
  g.matchMedia = (q: string) => {
    const l = new Set<string>();
    media.push(l);
    const on = (type: string, fn: unknown, o?: unknown, yes = true) => {
      const k = keyOf(type, fn, o);
      if (k) void (yes ? l.add(k) : l.delete(k));
    };
    return {
      matches: false,
      media: q,
      onchange: null,
      addEventListener: (type: string, fn: unknown, o?: unknown) => on(type, fn, o),
      removeEventListener: (type: string, fn: unknown, o?: unknown) => on(type, fn, o, false),
      addListener: (fn: unknown) => on('change', fn),
      removeListener: (fn: unknown) => on('change', fn, undefined, false),
      dispatchEvent: () => true,
    };
  };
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
});

afterAll(() => {
  closeMenu();
  closeDialog();
  unlocalize?.();
  root.remove();
  EventTarget.prototype.addEventListener = saved.add;
  EventTarget.prototype.removeEventListener = saved.remove;
  g.addEventListener = saved.winAdd;
  g.removeEventListener = saved.winRemove;
  (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
  Element.prototype.getBoundingClientRect = saved.rect;
  g.MutationObserver = saved.mo;
  g.ResizeObserver = saved.ro;
  g.matchMedia = saved.mm;
  g.Worker = saved.worker;
});

/** 살아 있는 듣기·관찰자 수: 창·문서·문서에 붙은 칸(듣기 합), matchMedia 목록 듣기 합, 관찰자 */
function snap(): { window: number; document: number; cells: number; media: number; mo: number; ro: number } {
  let win = 0;
  let doc = 0;
  let cells = 0;
  for (const [t, s] of live) {
    if (t === window) win += s.size;
    else if (t === document) doc += s.size;
    else if (t instanceof Node && t.isConnected) cells += s.size;
  }
  return { window: win, document: doc, cells, media: media.reduce((a, l) => a + l.size, 0), mo: moLive.size, ro: roLive.size };
}

const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
/** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번) */
async function settle(): Promise<void> {
  await frame();
  await frame();
  let last = Date.now();
  const end = last + 15_000;
  const mo = new NativeMO(() => (last = Date.now()));
  mo.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  try {
    while (Date.now() - last < 40 && Date.now() < end) await new Promise((r) => setTimeout(r, 10));
  } finally {
    mo.disconnect();
  }
  if (Date.now() - last < 40) throw new Error('기다림 끝: DOM이 조용해지지 않음');
}

describe('실제 앱: 예제 문서를 다시 열고 패널·메뉴·대화 상자를 다시 열어도 듣기·관찰자가 쌓이지 않는다', () => {
  it('예제를 다섯 번 열면 둘째 뒤와 다섯째 뒤의 살아 있는 듣기·관찰자 수가 같다', async () => {
    const after: ReturnType<typeof snap>[] = [];
    for (let i = 1; i <= 5; i++) {
      expect(await app.openSample()).toBe(true);
      await settle();
      after.push(snap());
    }
    expect(root.querySelector('.panel #tab-tree')).not.toBeNull();
    console.info(`252차 열기 1~5 뒤: ${JSON.stringify(after)}`);
    expect(after[4]).toEqual(after[1]);
    // 셈이 비지 않는지: 앱이 한 번 다는 창 듣기(bindWindow 8·hashchange·keynav resize·나무 Ctrl+F)와 관찰자(번역층 둘·keynav)·matchMedia 듣기(셋 이상)가 잡힌다
    expect(after[4]!.window).toBeGreaterThanOrEqual(11);
    expect(after[4]!.mo).toBeGreaterThanOrEqual(3);
    expect(after[4]!.media).toBeGreaterThanOrEqual(3);
    expect(after[4]!.cells).toBeGreaterThan(0);
  });

  it('패널 탭 다시 그리기·수 꼴 바꿈·작업 메뉴·대화 상자 둘을 다섯 판 열고 닫으면 둘째 판 뒤와 다섯째 판 뒤가 같다', async () => {
    const tab = (k: string) => root.querySelector<HTMLButtonElement>(`.panel #tab-${k}`)!.click();
    const after: ReturnType<typeof snap>[] = [];
    for (let i = 1; i <= 5; i++) {
      for (const k of ['props', 'info', 'tree']) tab(k);
      app.setDisplay({ decimals: i % 2 ? 3 : 2 });
      app.openContextMenu(400, 300);
      expect(menuOpen()).toBe(true);
      closeMenu();
      app.showDisplaySettings();
      expect(dialogOpen()).toBe(true);
      closeDialog();
      app.showKeyHelp();
      expect(dialogOpen()).toBe(true);
      closeDialog();
      await settle();
      after.push(snap());
    }
    console.info(`252차 다시 그리기·메뉴·대화 상자 1~5 판 뒤: ${JSON.stringify(after)}`);
    expect(after[4]).toEqual(after[1]);
  });

  it('셈이 비지 않는지: 패널이 앞 가상 목록을 놓지 않으면(dropLists를 비움) 다시 그릴 때마다 패널 본문 듣기·관찰자가 늘어난다', async () => {
    const tab = (k: string) => root.querySelector<HTMLButtonElement>(`.panel #tab-${k}`)!.click();
    const P = Panel.prototype as unknown as { dropLists: () => void };
    const drop = P.dropLists;
    tab('tree');
    await settle();
    const before = snap();
    P.dropLists = () => {};
    try {
      for (const k of ['props', 'tree', 'props', 'tree']) tab(k);
      await settle();
    } finally {
      P.dropLists = drop;
    }
    const leaked = snap();
    expect(leaked.cells - before.cells).toBeGreaterThanOrEqual(2);
    expect(leaked.ro - before.ro).toBeGreaterThanOrEqual(2);
  });
});
