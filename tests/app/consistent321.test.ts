// @vitest-environment jsdom
/**
 * 321차(WCAG 3.2.4 일관된 식별 — 재발 막기, NC 310·SKP 324·DWG 432차와 같은 주제): 인지 장애·화면 낭독기·음성 조작 사용자는 「이 일은 이 이름(이 그림)」으로 익혀 쓴다.
 * 같은 일이 자리마다 다르게 불리거나 그려지면, 같은 그림이 자리마다 다른 일을 하면 헤매고, 음성 조작(「○○ 누르기」)이 한 자리에서만 된다.
 * - (가) 같은 일 · 다른 이름·그림: 실제 앱의 같은 일 무리(GROUPS — 무리마다 같은 명령을 부르는 칸을 이름이 아닌 자리(필드·data-tool·클래스·키)로 찾음)의 이름이
 *   무리 핵심 낱말을 품고(대상만 덧붙인 것은 지킴), 그림이 있으면 무리 그림 하나인지.
 * - (나) 같은 그림 · 다른 일: 그림이 있는 모든 단추·링크·메뉴 항목을 그림(SVG 글)마다 모아, 둘 이상의 일이면 같은 갈래(FAMILY — 까닭과 함께)인지.
 * - (다) 단축키 안내 꼴: aria-keyshortcuts가 있는 칸의 보이는 키 글(말풍선 끝 괄호·메뉴 키 글)이 한 꼴(Ctrl·⌘+X·F 등)인지, 사전 원문·번역의 운영체제 키 꼴·Esc 꼴.
 * - (라) 다섯 언어: 같은 일 무리의 사전 열쇠마다 네 언어 값이 그 언어의 같은 핵심 말을 쓰는지(DICT — NC 310차 「끝내기」 갈림 꼴).
 * 321차에 고친 것: 고른 부품 카드 「맞춰 보기」의 그림이 「전체 보기」 그림(fit)이라 같은 일(고른 것 맞춰 보기)의 도구 막대·패널 아래 띠 그림(focus)과 다르고
 *   전체 보기와 같았다 → focus. 사전: 일본어 「全体表示 (F)」·시작 화면 「F 全体表示」(단추·메뉴는 「全体を表示」), 최근 문서 지우기 무리의 영어 Clear·중국어 清除·
 *   일본어 消去(줄 ✕는 Remove·移除·削除), 독일어 격자 말풍선 「Bodengitter」(단추·시작 화면은 Raster), 일본어 고르기 단위 말풍선의 「Ctrl・⌘・Shift」(같은 말풍선의
 *   Alt/⌥·다른 키 글은 「/」).
 * 사용자 결정 거리(시험이 지금 꼴로 고정 — KNOWN): 「예제 열기」 그림(sample)과 「뷰 큐브」 그림(cube)이 같은 SVG(새 그림을 고르는 것은 디자인 결정),
 *   고른 것 맞춰 보기의 두 이름 「고른 부품 보기」(도구 막대·보기 설정·패널 아래 띠)·「맞춰 보기」(고른 부품 카드·작업 메뉴 — 169차 「카드 이름 = 메뉴 이름」),
 *   원문 운영체제 키 꼴 「Ctrl·⌘」 ↔ 「Alt/⌥」(원문 셋), 패널 측정 시작 안내 「Esc = 지우기」(308차 사용자 결정 거리와 같은 줄).
 * 셈 밖: 코어(.viewer-host — 캔버스·뷰 큐브), site-kit(.language-control).
 * ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 vi.waitFor(조건·상한)·마감 안 DOM 조용함뿐. 18·19번: 파일 끝에 전역·가짜를 되돌리고
 * 앱 시계는 setupFiles(tests/file-end-timers.ts)가 비운다. 12·17번: 사전 넷을 소스 글로 읽는다.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { icon } from '../../src/app/dom';
import { installLocalization } from '../../src/app/i18n';
import { ICONS, type IconName } from '../../src/app/icons';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import type { ParseOptions } from '../../src/app/protocol';
import type { RecentEntry } from '../../src/app/recent';
import { fake2d, fakeGL } from './fakeview';

const ROOT = join(__dirname, '../..');
const LANGS = ['en', 'ja', 'zh-CN', 'de'] as const;
type Lang = (typeof LANGS)[number];
const catalogs = Object.fromEntries(LANGS.map((l) => [l, JSON.parse(readFileSync(join(ROOT, 'site/locales', `${l}.json`), 'utf8')) as Record<string, string>])) as Record<Lang, Record<string, string>>;
const KEYS = Object.keys(catalogs.en);

// ───────────────────────── (라) 사전 넷 ─────────────────────────

const START_HINT = '끌기 회전 · 오른쪽 끌기 이동 · 휠 확대 · F 전체 보기 · 1~7 표준 뷰 · F7 격자';
const FOCUS_TIP = '고른 부품으로 맞춰 보기 (모델 트리에서 마디를 두 번 눌러도 됩니다)';
const MEASURE_TIP = '두 점 거리·dx·dy·dz 재기 — 축·모서리와 나란한 방향에 붙고 Shift·화살표로 방향 잠금 (Esc = 지우기)';
const PANEL_HINT = '측정: 모형 위 두 점을 누르십시오(꼭짓점·모서리 중간점·원 중심 가까우면 붙습니다). Esc = 지우기';
const REDO_TIP = '되돌린 손질 한 단계 다시 하기 (Ctrl·⌘+Shift+Z·Ctrl+Y)';
const PICK_TIP = '고르기 단위: 부품 · 바디(한 부품 안의 입체 하나) · 면·모서리(종류·넓이·지름·길이 — Alt/⌥ + 누르기로도), 여러 개 고르기(Ctrl·⌘·Shift + 누르기로도)';

/** 같은 일 무리: 무리 안 열쇠(원문)마다 언어별 같은 핵심 말(한국어 핵심 낱말의 그 언어 말 — 대상·꼴은 달라도 된다) */
const DICT: { group: string; keys: string[]; core: Record<Lang, RegExp> }[] = [
  { group: '닫기(창·알림·패널 ✕)', keys: ['닫기', '패널 닫기', '알림 닫기'], core: { en: /\bClose\b/i, ja: /閉じる/, 'zh-CN': /关闭/, de: /schließen/i } },
  { group: '끝내기(측정·고르기 띠 ✕)', keys: ['측정 끝내기', '면 고르기 끝내기', '여러 개 고르기 끝내기'], core: { en: /\bFinish\b/, ja: /終了/, 'zh-CN': /结束/, de: /beenden/ } },
  { group: '끄기(단면·분해 띠 ✕)', keys: ['단면 끄기', '분해 끄기(제자리로)'], core: { en: /\bTurn off\b/, ja: /オフ/, 'zh-CN': /关闭/, de: /\baus/ } },
  { group: '전체 보기(F)', keys: ['전체 보기', '전체 보기 (F)', '전체 보기 · 표준 뷰', START_HINT], core: { en: /View all/, ja: /全体を表示/, 'zh-CN': /缩放到全部/, de: /Alles einpassen/ } },
  { group: '맞춰 보기(고른 것)', keys: ['맞춰 보기', '고른 것으로 맞춰 보기', FOCUS_TIP], core: { en: /Zoom to/, ja: /合わせて表示/, 'zh-CN': /缩放到/, de: /einpassen/i } },
  {
    group: '최근 문서에서 지우기(줄 ✕·모두 지우기·알림)',
    keys: ['모두 지우기', '목록에서 지우기', '최근 문서에서 지우기: {0}', '{0}을(를) 최근 문서에서 지웠습니다.', '최근 문서를 모두 지웠습니다.', '저장해 둔 파일을 찾지 못해 목록에서 지웠습니다.'],
    core: { en: /\bRemove/i, ja: /削除/, 'zh-CN': /移除/, de: /entfern/ },
  },
  {
    group: '측정 지우기(다시 재기 말풍선·Esc 안내·키 도움말)',
    keys: ['찍은 점과 결과 지우기', '측정 지우기 — 지울 것이 없으면 커서 끄기', '측정: 다시 누르면 새로 잽니다 · Esc 지우기', '개체 측정: 두 번째 면·모서리·꼭짓점을 누르십시오 · Esc 지우기', MEASURE_TIP, PANEL_HINT],
    core: { en: /\bclear/i, ja: /消去/, 'zh-CN': /清除/, de: /lösch/i },
  },
  { group: '숨기기', keys: ['숨기기', '{0} 숨기기', '(이름 없음) 숨기기', '바디 {0} 숨기기', '선 형상 {0} 숨기기', '점 형상 {0} 숨기기'], core: { en: /\bHide\b/, ja: /非表示/, 'zh-CN': /隐藏/, de: /ausblenden/i } },
  {
    group: '보이기',
    keys: ['보이기', '모두 보이기', '{0} 보이기', '{0} 레이어 보이기', '(이름 없음) 보이기', '(레이어 없음) 레이어 보이기', '바디 {0} 보이기', '선 형상 {0} 보이기', '점 형상 {0} 보이기', '뷰 큐브 보이기', '좌표축 보이기', '표현 PMI 보이기'],
    core: { en: /\bShow\b/, ja: /表示/, 'zh-CN': /显示/, de: /anzeigen/i },
  },
  { group: '격리 풀기(I)', keys: ['격리 풀기', '격리 풀기 (I)'], core: { en: /Exit isolate/, ja: /分離表示を解除/, 'zh-CN': /退出隔离/, de: /Isolierung aufheben/ } },
  { group: '열기', keys: ['열기', '파일 열기', 'STEP 파일 열기 (Ctrl·⌘+O)', '{0} 열기'], core: { en: /\bOpen\b/, ja: /開く/, 'zh-CN': /打开/, de: /öffnen/i } },
  { group: '예제 열기', keys: ['예제 열기', '예제 조립 모형 열기'], core: { en: /Open sample/, ja: /サンプル.*を開く/, 'zh-CN': /打开示例/, de: /Beispiel.*öffnen/ } },
  { group: '되돌리기(한 단계)', keys: ['되돌리기', '손질 되돌리기', '손질 한 단계 되돌리기 (Ctrl·⌘+Z)'], core: { en: /\bUndo\b/, ja: /元に戻す/, 'zh-CN': /撤销/, de: /[Rr]ückgängig/ } },
  { group: '다시 하기', keys: ['다시 하기', '손질 다시 하기', REDO_TIP], core: { en: /\bRedo\b/, ja: /やり直/, 'zh-CN': /重做/, de: /wiederholen/i } },
  { group: '내보내기', keys: ['내보내기', '내보내기…', '손질 내보내기(JSON 파일)', '파일로 내보내기'], core: { en: /\bExport/, ja: /書き出/, 'zh-CN': /导出/, de: /[Ee]xportieren/ } },
  { group: '복사', keys: ['보기 링크 복사', '측정 기록 CSV 복사', 'PMI 표 CSV 복사'], core: { en: /\bCopy\b/, ja: /コピー/, 'zh-CN': /复制/, de: /kopieren/ } },
  { group: '격자(F7)', keys: ['격자', '바닥 격자 (F7)', START_HINT], core: { en: /Grid/, ja: /グリッド/, 'zh-CN': /栅格/, de: /[Rr]aster/ } },
  { group: '속성', keys: ['속성', '고른 부품의 속성', '부품 속성'], core: { en: /Properties/i, ja: /プロパティ/, 'zh-CN': /属性/, de: /[Ee]igenschaften/ } },
  { group: '여러 개 고르기', keys: ['여러 개 고르기', '여러 개 고르기 끝내기', '여러 개 고르기: 누르면 더하고, 다시 누르면 뺍니다'], core: { en: /Multi-select/i, ja: /複数選択/, 'zh-CN': /多选/, de: /Mehrfachauswahl/ } },
];

/** 그 언어의 Ctrl·Shift 낱말(단축키 꼴 — 운영체제 두 이름은 「/」로) */
const CTRL: Record<Lang, string> = { en: 'Ctrl', ja: 'Ctrl', 'zh-CN': 'Ctrl', de: 'Strg' };
const SHIFT: Record<Lang, string> = { en: 'Shift', ja: 'Shift', 'zh-CN': 'Shift', de: 'Umschalt' };

describe('321차 사전 넷: 같은 일 무리의 번역이 한 말로(라)·단축키 꼴(다)', () => {
  it('(라) 무리 안 열쇠마다 네 언어 값이 그 언어의 같은 핵심 말을 쓴다', () => {
    const bad: string[] = [];
    for (const g of DICT)
      for (const k of g.keys)
        for (const l of LANGS) {
          const v = catalogs[l][k];
          if (v === undefined) bad.push(`${g.group} ${l}: 열쇠 없음 「${k}」`);
          else if (!g.core[l].test(v)) bad.push(`${g.group} ${l}: 「${k}」 → 「${v}」 (무리 핵심 ${g.core[l]})`);
        }
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('(다) 원문 운영체제 키 꼴은 「Ctrl·⌘」·「Alt/⌥」(사용자 결정 거리 — 지금 꼴 고정), 번역의 단축키 꼴은 언어마다 「Ctrl/⌘」 하나, Esc 안내는 정해진 꼴만', () => {
    const bad: string[] = [];
    for (const k of KEYS) {
      if (/⌘/.test(k.replace(/Ctrl·⌘/g, ''))) bad.push(`원문 ⌘ 꼴: ${k}`);
      if (/⌥/.test(k.replace(/Alt\/⌥/g, ''))) bad.push(`원문 ⌥ 꼴: ${k}`);
      // 단축키 꼴(「+」로 잇는 키 — 줄글 「Ctrl·⌘·Shift를 누른 채」는 언어마다 줄글이라 셈 밖)
      if (/Ctrl·⌘(\+|·Shift \+)/.test(k))
        for (const l of LANGS) {
          const v = catalogs[l][k] ?? '';
          const want = /Ctrl·⌘·Shift \+/.test(k) ? `${CTRL[l]}/⌘/${SHIFT[l]}` : `${CTRL[l]}/⌘+`;
          if (!v.includes(want)) bad.push(`${l}: 「${k}」 → 「${v}」 (단축키 꼴 ${want})`);
        }
      // Esc 안내: 띠 안내 「· Esc 지우기/취소」, 말풍선 「(Esc = 지우기)」, 줄글 「(Esc는 …)」, 패널 측정 시작 안내 「. Esc = 지우기」(308차 사용자 결정 거리 — 하나)
      if (/Esc/.test(k) && !/ · Esc (지우기|취소)$|\(Esc = 지우기\)$|\(Esc는 /.test(k) && k !== PANEL_HINT) bad.push(`Esc 꼴: ${k}`);
    }
    expect(catalogs.en[PICK_TIP], '고르기 단위 말풍선').toBeTruthy();
    expect(bad, bad.join('\n')).toEqual([]);
  });
});

// ───────────────────────── 실제 앱 ─────────────────────────

/** 해석 워커 대신(같은 해석 함수 — bypass320 꼴) */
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
const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
/** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, bypass320과 같음) */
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
const until = (what: string, ok: () => boolean): Promise<void> =>
  vi.waitFor(
    () => {
      if (!ok()) throw new Error(what);
    },
    { timeout: 10_000, interval: 5 },
  );

/** 방향 가둠(FSI·LRI·RLI·PDI — 파일 글)을 빼고 빈칸을 하나로 */
const ISO = new RegExp(`[${String.fromCharCode(0x2066)}-${String.fromCharCode(0x2069)}]`, 'g');
const norm = (s: string | null | undefined): string => (s ?? '').replace(ISO, '').replace(/\s+/g, ' ').trim();

/** 칸 하나: 이름(aria-labelledby → aria-label → 보이는 글 → title), 그림(SVG 글로 찾은 ICONS 이름 — 같은 그림이면 「a|b」), 키 값·보이는 키 글, 메뉴 이름 */
interface Ctl {
  el: HTMLElement;
  name: string;
  title: string;
  glyph: string | null;
  keys: string | null;
  kbd: string | null;
  menu: string | null;
}
const CTL = 'button, a[href], [role^="menuitem"]';
/** SVG 글 → ICONS 이름(같은 글이면 여럿 — sample·cube) */
let GLYPHS = new Map<string, string>();
const others = new Map<string, string>();
function glyphOf(el: Element): string | null {
  const svg = el.querySelector('svg');
  if (!svg) return null;
  return GLYPHS.get(svg.innerHTML) ?? others.get(svg.innerHTML) ?? (others.set(svg.innerHTML, `그림${others.size + 1}`), others.get(svg.innerHTML)!);
}
/** 보이는 글(그림·키 글·메뉴 표시·aria-hidden 칸 뺌) */
function textOf(el: Element): string {
  let s = '';
  for (const n of el.childNodes) {
    if (n.nodeType === 3) s += n.textContent;
    else if (n instanceof Element && !n.matches('svg, kbd, .menu-check, [aria-hidden="true"]')) s += textOf(n);
  }
  return s;
}
function ctlOf(el: HTMLElement): Ctl {
  const by = el.getAttribute('aria-labelledby');
  const label = el.querySelector('.menu-label');
  const name = by
    ? by
        .split(/\s+/)
        .map((id) => document.getElementById(id)?.textContent ?? '')
        .join(' ')
    : (el.getAttribute('aria-label') ?? (label ? label.textContent : textOf(el)) ?? '');
  return {
    el,
    name: norm(name) || norm(el.title),
    title: norm(el.getAttribute('title')),
    glyph: glyphOf(el),
    keys: el.getAttribute('aria-keyshortcuts'),
    kbd: el.querySelector('kbd')?.textContent ?? null,
    menu: el.closest('[role="menu"]')?.getAttribute('aria-label') ?? null,
  };
}
/** 칸 모으기(숨은 칸도 — 3.2.4는 화면마다 같은지라 지금 보이는지와 상관없다). 코어·site-kit·aria-hidden 칸 뺌 */
function collect(into: Map<HTMLElement, Ctl>, scope: ParentNode = document): void {
  for (const el of scope.querySelectorAll<HTMLElement>(CTL))
    if (!el.closest('.viewer-host, .language-control, [aria-hidden="true"]')) into.set(el, ctlOf(el));
}

/** aria-keyshortcuts 값 → 앱이 보이는 키 글(Control+X Meta+X → 「Ctrl·⌘+X」, 여럿은 「·」) */
function shownKeys(keys: string): string {
  const parts = keys.split(' ');
  const out: string[] = [];
  for (const k of parts) {
    if (k.startsWith('Meta+') && parts.includes(`Control+${k.slice(5)}`)) continue;
    out.push(k.startsWith('Control+') && parts.includes(`Meta+${k.slice(8)}`) ? `Ctrl·⌘+${k.slice(8)}` : k.replace(/^Control\+/, 'Ctrl+'));
  }
  return out.join('·');
}

describe('321차 실제 앱: 같은 일은 같은 이름·그림(가), 같은 그림은 같은 갈래의 일(나), 키 안내는 한 꼴(다)', () => {
  let root: HTMLElement;
  let app: StepApp;
  let unlocalize: (() => void) | null = null;
  const saved = { worker: g.Worker, getContext: HTMLCanvasElement.prototype.getContext, rect: Element.prototype.getBoundingClientRect, ro: g.ResizeObserver, mm: g.matchMedia };
  const all = new Map<HTMLElement, Ctl>();
  /** 앱 필드(고른 부품 카드·격리 띠 단추 — 이름이 아닌 자리로 찾는다) */
  const field = (k: string): HTMLElement => (app as unknown as Record<string, HTMLElement>)[k]!;

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(bypass320과 같은 목록)
    await import('opencad-viewer3d/mergegl');
    await import('opencad-viewer3d/pickpreview');
    await import('../../src/app/viewerkit');
    await import('../../src/app/tangent');
    await import('../../src/app/export');
    await import('../../src/app/selink');
    await import('../../src/app/explodebar');
    await import('../../src/app/sample');
    await import('../../src/facesurf');
    g.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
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
    history.replaceState(null, '', '/');
    // 그림 이름표: ICONS마다 앱 icon()이 만든 SVG 글 → 이름(같은 글이면 「a|b」)
    const byText = new Map<string, string[]>();
    for (const n of Object.keys(ICONS) as IconName[]) {
      const t = icon(n).innerHTML;
      byText.set(t, [...(byText.get(t) ?? []), n]);
    }
    GLYPHS = new Map([...byText].map(([t, ns]) => [t, ns.sort().join('|')]));
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    unlocalize = await installLocalization(root);
    await app.start();
    await settle();
    // 시작 화면(파일 열기·예제 열기 — 문서를 열면 숨지만 칸은 그대로)·최근 문서 줄(✕ — 이 브라우저 저장소가 없어 줄 하나를 앱이 그리는 그대로 만든다)
    collect(all);
    const now = Date.now();
    const row = (app as unknown as { recentRow(r: RecentEntry, now: number, locale: string): HTMLElement }).recentRow({ id: 'a.stp:10', name: 'a.stp', size: 10, time: now }, now, 'ko');
    collect(all, row);
    if (!(await app.openSample())) throw new Error('예제가 열리지 않음');
    await settle();
    // ① 고른 것 있음·패널 열림(패널 아래 띠 「고른 부품 보기」)
    app.selectKey('0');
    await settle();
    collect(all);
    // ② 분해 켬(손질 되돌리기·다시 하기)·격리 → 작업 메뉴(맞춰 보기·숨기기 H·격리 풀기 I·속성·여러 개 고르기·고르기 풀기·손질 항목)
    app.toggleExplode(true);
    await until('분해 막대', () => !!root.querySelector('.explode-undo'));
    app.isolateSelection('hide');
    await settle();
    app.openContextMenu(10, 10);
    collect(all);
    closeMenu();
    // ③ 고른 것 없음 → 작업 메뉴(전체 보기 F)
    app.unisolate();
    app.selectKey(null);
    await settle();
    app.openContextMenu(10, 10);
    collect(all);
    closeMenu();
    app.toggleExplode(false);
    // ④ 도구 막대 메뉴: 보기 설정(좁은 화면 — 고른 부품 보기·뷰 큐브·내보내기…)·표준 뷰(홈 뷰 Home·확대·축소·뷰 키)
    for (const t of ['sliders', 'views']) {
      root.querySelector<HTMLButtonElement>(`.toolbar [data-tool="${t}"]`)!.click();
      collect(all);
      closeMenu();
    }
    // ⑤ 패널 닫힘·고른 것 있음 → 고른 부품 카드(✕ 「고르기 풀기」)
    app.selectKey('0');
    app.togglePanel(false);
    await settle();
    collect(all);
    // ⑥ 알림(✕·다시 시도 — 사전 안 원문)·대화 상자(✕)
    app.toast('열기를 취소했습니다.', 'warn', 3500, { label: '다시 시도', run: () => {} });
    app.showKeyHelp();
    await settle();
    collect(all);
    closeDialog();
  });

  afterAll(() => {
    closeMenu();
    closeDialog();
    unlocalize?.();
    root?.remove();
    document.body.replaceChildren();
    history.replaceState(null, '', '/');
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
  });

  /** 같은 일 무리: 핵심 낱말(이름이 품을 것 — 둘이면 KNOWN 사용자 결정 거리), 그림(있으면 그것 하나), 무리 칸(이름이 아닌 자리로) */
  const GROUPS: { id: string; core: string[]; glyph: string; min?: number; member: (c: Ctl) => boolean }[] = [
    { id: 'fit-all', core: ['전체 보기'], glyph: 'fit', member: (c) => c.el.dataset.tool === 'fit' || (c.menu === '작업 메뉴' && c.keys === 'F') },
    {
      id: 'fit-selection',
      // KNOWN(사용자 결정 거리): 두 이름 — 「고른 부품 보기」(도구 막대·보기 설정·패널 아래 띠), 「맞춰 보기」(고른 부품 카드·작업 메뉴 — 169차)
      core: ['고른 부품 보기', '맞춰 보기'],
      glyph: 'focus',
      member: (c) =>
        c.el.dataset.tool === 'focus' ||
        c.el === field('selFit') ||
        c.el.classList.contains('foot-fit') ||
        (c.menu === '작업 메뉴' && c.name === '맞춰 보기') ||
        (c.menu === '보기 설정' && c.name === '고른 부품 보기'),
    },
    { id: 'open-file', core: ['열기'], glyph: 'open', member: (c) => c.keys === 'Control+O Meta+O' },
    {
      id: 'open-sample',
      core: ['예제 열기'],
      glyph: 'cube|sample',
      member: (c) => c.el === root.querySelector('.title-actions')?.children[1] || c.el === root.querySelector('.start-actions')?.children[1],
    },
    { id: 'close-window', core: ['닫기'], glyph: 'close', member: (c) => c.el.matches('.dlg-close, .toast > .icon-btn') || c.el === root.querySelector('section.panel .icon-btn[aria-label="패널 닫기"]') }, // 505차: 패널은 이름 있는 section(전에는 aside)
    { id: 'unisolate', core: ['격리 풀기'], glyph: 'eye', member: (c) => c.el === field('isoOff') || (c.menu === '작업 메뉴' && c.keys === 'I') },
    { id: 'props', core: ['속성'], glyph: 'info', member: (c) => c.el === field('selProps') || (c.menu === '작업 메뉴' && c.name === '속성') },
    { id: 'multi', core: ['여러 개 고르기'], glyph: 'multi', member: (c) => c.el === field('selMulti') || (c.menu === '작업 메뉴' && c.el.getAttribute('role') === 'menuitemcheckbox') },
    { id: 'unselect', core: ['고르기 풀기'], glyph: 'close', member: (c) => c.el === field('measureClose') || (c.menu === '작업 메뉴' && c.name === '고르기 풀기') },
    { id: 'hide', core: ['숨기기'], glyph: 'eye', member: (c) => c.el.matches('button.eye') || (c.menu === '작업 메뉴' && c.keys === 'H') },
    { id: 'view-cube', core: ['뷰 큐브'], glyph: 'cube|sample', member: (c) => c.el.dataset.tool === 'cube' || (c.menu === '보기 설정' && c.name === '뷰 큐브') },
    { id: 'export', core: ['내보내기'], glyph: 'image', member: (c) => c.el.dataset.tool === 'image' || (c.menu === '보기 설정' && c.name.startsWith('내보내기')) },
    { id: 'recent-remove', core: ['지우기'], glyph: 'close', member: (c) => c.el.matches('.recent-del, .recent-clear') },
    // 작업 메뉴의 손질 되돌리기·다시 하기는 손질이 있을 때만 — 그 이름·키 글은 사전 무리(DICT)와 explodetool 메뉴 키 글 꼴(아래 (다))로 셈, 여기는 막대 단추 하나
    { id: 'undo', core: ['되돌리기'], glyph: 'reset', min: 1, member: (c) => c.el.matches('.explode-undo') },
    { id: 'redo', core: ['다시 하기'], glyph: 'reset', min: 1, member: (c) => c.el.matches('.explode-redo') },
  ];
  /** 같은 그림 · 여러 일이 되는 갈래(그림 → 일 이름(무리 id 또는 칸 이름)이 맞아야 할 꼴, 까닭) */
  const FAMILY: Record<string, [RegExp, string]> = {
    close: [/^(close-window|unselect|recent-remove|단면 끄기|분해 끄기\(제자리로\)|(측정|면 고르기|여러 개 고르기) 끝내기)$/, '✕ = 그 칸(창·띠·알림·줄)을 없앰 — 이름은 무엇이 꺼지는지'],
    focus: [/^(fit-selection|정면)$/, '고른 것을 보기(카메라를 고른 부품·면으로)'],
    reset: [/^(undo|redo|다시 재기)$/, '되돌림·다시 — 다시 하기는 거울 그림(styles.css .explode-redo .icon)'],
    eye: [/^(hide|unisolate)$/, '보이기 갈래(눈 = 보임 상태·다시 보이기)'],
    more: [/^(작업 메뉴|나무 도구|손질 파일)$/, '… = 할 일 메뉴 열기'],
    multi: [/^(multi|여러 개)$/, '여러 개 고르기(558차 — 면 고르기 띠에서는 여러 면)'],
    section: [/^(단면( [XYZ]| 면)?|자르기)$/, '단면(도구 막대 단면 메뉴·고른 면으로 자르기)'],
    'cube|sample': [/^(open-sample|view-cube)$/, 'KNOWN 사용자 결정 거리 — 예제 열기·뷰 큐브가 같은 그림(새 그림은 디자인 결정)'],
    views: [/^표준 뷰$/, '표준 뷰(저장된 보기 단추는 예제에 없음)'],
    image: [/^(export|저장)$/, '내보내기(그림 저장)'],
  };

  it('(가) 같은 일 무리마다 이름이 핵심 낱말을 품고(대상만 덧붙임), 그림이 있으면 무리 그림 하나 — (나) 같은 그림이 여러 일이면 같은 갈래', () => {
    const bad: string[] = [];
    const table: string[] = [];
    const ctls = [...all.values()];
    const groupOf = new Map<Ctl, string>();
    for (const gr of GROUPS) {
      const members = ctls.filter(gr.member);
      if (members.length < (gr.min ?? 2)) bad.push(`${gr.id}: 무리 칸 ${members.length}(${gr.min ?? 2} 이상 — 같은 일 두 자리)`);
      for (const c of members) {
        groupOf.set(c, gr.id);
        if (!gr.core.some((w) => c.name.includes(w))) bad.push(`(가) ${gr.id}: 「${c.name}」에 핵심 낱말 ${gr.core.join('/')} 없음`);
        if (c.glyph && c.glyph !== gr.glyph) bad.push(`(가) ${gr.id}: 「${c.name}」 그림 ${c.glyph} — 무리 그림 ${gr.glyph}`);
      }
      table.push(`${gr.id}: ${members.map((c) => `「${c.name}」${c.glyph ? `[${c.glyph}]` : ''}${c.menu ? `(${c.menu})` : ''}`).join(' · ')}`);
    }
    // (나) 그림 → 일
    const byGlyph = new Map<string, Set<string>>();
    for (const c of ctls) if (c.glyph) byGlyph.set(c.glyph, (byGlyph.get(c.glyph) ?? new Set()).add(groupOf.get(c) ?? c.name));
    for (const [gl, tasks] of byGlyph) {
      if (tasks.size < 2) continue;
      const fam = FAMILY[gl];
      const off = [...tasks].filter((t) => !fam?.[0].test(t));
      if (off.length) bad.push(`(나) 그림 ${gl}: 일 ${[...tasks].join(' · ')} — 갈래 밖 ${off.join(' · ')}`);
      table.push(`그림 ${gl}: ${[...tasks].join(' · ')}${fam ? ` — ${fam[1]}` : ''}`);
    }
    // 다시 하기 그림은 되돌리기 그림의 거울(같은 SVG — 스타일시트가 뒤집는다)
    if (!/\.explode-redo \.icon \{\s*transform: scaleX\(-1\);/.test(readFileSync(join(ROOT, 'src/app/styles.css'), 'utf8'))) bad.push('(나) 다시 하기 그림 거울 규칙 없음');
    expect(bad, `${bad.join('\n')}\n— 표 —\n${table.join('\n')}`).toEqual([]);
  });

  it('(다) aria-keyshortcuts가 있는 칸의 보이는 키 글(말풍선 끝 괄호·메뉴 키 글)은 그 값의 한 꼴(「Ctrl·⌘+X」·「F」 — 여럿은 「·」)', () => {
    const bad: string[] = [];
    const seen: string[] = [];
    for (const c of all.values()) {
      if (!c.keys) continue;
      const want = shownKeys(c.keys);
      const shown = c.kbd ?? /\(([^()]*)\)$/.exec(c.title)?.[1] ?? null;
      if (shown === null) continue;
      seen.push(`「${c.name}」 ${shown}`);
      if (shown !== want) bad.push(`「${c.name}」${c.menu ? `(${c.menu})` : ''}: 보이는 키 「${shown}」 — 값 ${c.keys} → 「${want}」`);
    }
    if (seen.length < 8) bad.push(`키 글 칸 ${seen.length}(여덟 이상 — 열기·전체 보기·격자·격리 풀기·메뉴 H·I·F·Home·손질 되돌리기)`);
    expect(bad, `${bad.join('\n')}\n— 본 칸 —\n${seen.join('\n')}`).toEqual([]);
  });
});
