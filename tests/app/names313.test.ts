// @vitest-environment jsdom
/**
 * 313차(WCAG 2.4.6 제목과 이름표·4.1.2 이름·역할·1.3.1 제목·영역 구조 — 재발 막기): 화면 낭독기·음성 제어 사용자는 단추·링크를 이름으로 찾고(로터 목록·「○○ 누르기」)
 * 제목·영역으로 건너뛴다. 실제 앱(StepApp — jsdom, main.ts 차례: 앱 → 번역층 → start, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로 — shortcuts308 꼴)을
 * 상태마다(시작 화면·모델 열림·패널 탭마다·모델 트리 펼침·작업 메뉴·앱 설정 메뉴·대화 상자 둘·분해 켬·단면 켬·알림 둘) 만들어, 보이는(hidden·inert·aria-hidden 밖)
 * 단추·링크·칸·탭·메뉴 항목·나무 줄의 접근 이름(aria-labelledby → aria-label → 이름표·내용·title — accname 2B·2C: 내용 안 단추의 aria-label도 든다)과
 * 설명(aria-describedby → title)을 셈해 어긴 것 목록 전체를 메시지로 낸다(모달 대화 상자가 열리면 그 안만 — 나머지는 inert).
 * (가) 같은 이름의 칸이 여럿이면 설명으로라도 갈려야 한다(같은 명령 두 길은 설명이 달라 셈 밖 — 「예제 열기」·「고른 부품 보기」)
 * (나) 이름 없음·기호만(「—」·「✕」)·클래스·파일 이름 조각만이면 어김, 나무 줄 이름 = 그 줄 이름 칸 글(눈 단추 이름이 섞이지 않음)·차례(aria-level·posinset·setsize)·펼침
 * (다) 제목 차례가 뛰면 어김 — 패널 묶음 제목 h1 → h3(시작 화면 h2가 숨은 동안)은 사용자 결정 거리(h3에 aria-level 불가 — ARIA in HTML, 태그를 바꾸면 CSS·시험)라 그 하나만 둔다.
 *     같은 수준 같은 글 제목·같은 역할 영역의 이름 없음·겹침도 어김. 문서의 id는 겹치지 않는다(줄마다·알림마다 셈)
 * (라) 영어 화면에서 이름·aria-describedby 설명에 한국어가 남지 않는다(파일 글 — translate="no"·방향 가둠 — 은 뺌)
 * (마) 상태가 바뀌면 이름이 따라간다 — 토글(눈·격자·패널)은 이름 그대로·눌림만 바뀌고(APG), 단면·분해·격리 띠는 켜고 끔을 따른다
 * 313차에 고친 것: 알림 ✕·동작 단추(같은 이름 — 설명 = 그 알림 글), 최근 문서 ✕(같은 파일 이름 둘 — 설명 = 크기·때), 모델 트리 눈(이름 늘 「… 숨기기」 + 눌림, 설명 = 줄 이름 칸),
 * 나무 줄 이름(aria-labelledby → 줄 이름 칸·×n 칩 — 전에는 눈 단추 이름 「… 숨기기」가 줄 이름 앞에 섞였다), 이름 없는 의미 PMI 이름 단추(「—」 → 종류·값 칸).
 * 셈 밖: 코어(.viewer-host — 캔버스·뷰 큐브), site-kit(.language-control — 언어 메뉴).
 * ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 vi.waitFor(조건·상한)·마감 안 DOM 조용함뿐. 18·19번: 파일 끝에 전역·가짜를 되돌리고 앱 시계는 setupFiles가 비운다
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import { Fmt } from '../../src/app/display';
import { createDoc, type PanelTab, type StepDoc } from '../../src/app/doc';
import { installLocalization } from '../../src/app/i18n';
import { infoView } from '../../src/app/infoview';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import { Panel, type PanelHost } from '../../src/app/panel';
import * as PV from '../../src/app/panelview';
import { pmiView } from '../../src/app/pmiview';
import * as PHYS from '../../src/app/propsview';
import type { ParseOptions, ParseResult } from '../../src/app/protocol';
import type { RecentEntry } from '../../src/app/recent';
import * as TV from '../../src/app/treeview';
import { fake2d, fakeGL } from './fakeview';

// ───────────────────────── 이름·설명 셈 ─────────────────────────

/** 견줄 글: 방향 가둠(FSI…PDI)을 빼고 빈칸을 하나로 */
const tidy = (s: string): string => s.replace(/[\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim();
/** 빈칸까지 뺀 글(나무 줄 이름 = 줄 글 견줌 — 칩 「×2」 앞 빈칸은 셈 밖) */
const squash = (s: string): string => s.replace(/[\s\u2066-\u2069]/g, '');
/** 방향 가둔 파일 글 조각을 뺀다((라) — 파일 이름은 옮기지 않는 글) */
const fileOut = (s: string): string => s.replace(/\u2068[^\u2069]*\u2069/g, '');

/** 이름을 셀 칸(누를 칸·입력 칸·나무 줄·창 가르개) */
const CONTROL =
  'button, a[href], input, select, textarea, [role=button], [role=link], [role=tab], [role=menuitem], [role=menuitemradio], [role=menuitemcheckbox], [role=treeitem], [role=radio], [role=checkbox], [role=switch], [role=slider], [role=separator][tabindex]';
/** 이름이 내용에서 오는 역할 */
const FROM_CONTENT = 'button, a, [role=button], [role=link], [role=tab], [role=menuitem], [role=menuitemradio], [role=menuitemcheckbox], [role=treeitem], [role=radio], [role=checkbox], [role=switch], h1, h2, h3, h4, h5, h6';
/** 셈 밖: 코어 몫(캔버스·뷰 큐브)·site-kit 몫(언어 메뉴) */
const OUT = '.viewer-host, .language-control';

interface Opt {
  /** false면 파일 글(translate="no" 칸·방향 가둔 조각)을 뺀다 — (라) */
  file: boolean;
}
const ALL: Opt = { file: true };

/** 보이는가(hidden·inert·aria-hidden·닫힌 dialog·숨은 칸 밖) */
function shown(el: Element): boolean {
  for (let e: Element | null = el; e; e = e.parentElement) {
    const x = e as HTMLElement;
    if (x.hidden || e.hasAttribute('inert') || e.getAttribute('aria-hidden') === 'true' || x.style?.display === 'none') return false;
    if (e.localName === 'dialog' && !e.hasAttribute('open')) return false;
  }
  return el.isConnected;
}
/** 모달 대화 상자가 열려 있으면 그 안만(나머지는 inert — showModal) */
const scope = (): Element => document.querySelector('dialog[open]') ?? document.body;

/** 내용 글(accname 2F): 숨긴·aria-hidden·SVG는 빼고, 안에 든 단추의 aria-labelledby·aria-label은 그 이름(2B·2C), 입력 칸 값은 빼고 */
function textIn(el: Element, o: Opt): string {
  let s = '';
  for (const c of el.childNodes) {
    if (c.nodeType === Node.TEXT_NODE) {
      s += c.nodeValue ?? '';
      continue;
    }
    if (!(c instanceof Element)) continue;
    if (c.getAttribute('aria-hidden') === 'true' || (c as HTMLElement).hidden || c.localName === 'svg' || c.matches('input, select, textarea')) continue;
    if (!o.file && c.getAttribute('translate') === 'no') continue;
    if (c.hasAttribute('aria-labelledby') || c.getAttribute('aria-label')?.trim()) s += ` ${nameOf(c, o)} `;
    else s += textIn(c, o);
  }
  return s;
}
/** 접근 이름(aria-labelledby → aria-label → 이름표·자리 글 → 내용 → title) */
function nameOf(el: Element, o: Opt = ALL): string {
  const fix = (s: string): string => (o.file ? s : fileOut(s));
  const ids = el.getAttribute('aria-labelledby')?.trim();
  if (ids)
    return tidy(
      ids
        .split(/\s+/)
        .map((id) => {
          const r = document.getElementById(id);
          return !r ? '' : r === el ? fix(el.getAttribute('aria-label') ?? '') : textIn(r, o);
        })
        .join(' '),
    );
  const al = el.getAttribute('aria-label')?.trim();
  if (al) return tidy(fix(al));
  if (el.matches('input, select, textarea')) {
    const lab = el.closest('label') ?? (el.id ? document.querySelector(`label[for="${el.id}"]`) : null);
    const t = lab ? tidy(textIn(lab, o)) : '';
    return t || tidy(fix(el.getAttribute('placeholder') || el.getAttribute('title') || ''));
  }
  if (el.matches(FROM_CONTENT)) {
    const t = tidy(textIn(el, o));
    if (t) return t;
  }
  return tidy(fix(el.getAttribute('title') ?? ''));
}
/** 설명(aria-describedby → 이름과 다른 title) */
function descOf(el: Element, o: Opt = ALL): string {
  const ids = el.getAttribute('aria-describedby')?.trim();
  if (ids)
    return tidy(
      ids
        .split(/\s+/)
        .map((id) => {
          const r = document.getElementById(id);
          return r ? textIn(r, o) : '';
        })
        .join(' '),
    );
  const t = tidy(el.getAttribute('title') ?? '');
  return t === nameOf(el, o) ? '' : t;
}
const tagOf = (el: Element): string => `${el.localName}${[...el.classList].slice(0, 2).map((c) => `.${c}`).join('')}${el.getAttribute('role') ? `[${el.getAttribute('role')}]` : ''}`;

interface Ctl {
  el: Element;
  name: string;
  desc: string;
  tag: string;
}
function controls(o: Opt = ALL): Ctl[] {
  return [...scope().querySelectorAll(CONTROL)].filter((el) => shown(el) && !el.closest(OUT)).map((el) => ({ el, name: nameOf(el, o), desc: descOf(el, o), tag: tagOf(el) }));
}

/**
 * 같은 명령 두 길(같은 이름·같은 일 — 지시문 「하는 일이 같은 것은 지킴」): 이름 → 근거. 설명이 달라 셈 밖인 두 길(「예제 열기」·「고른 부품 보기」)은 표에 넣지 않는다
 */
const SAME: Record<string, string> = {
  속성: '패널 탭 「속성」과 작업 메뉴 「속성」(app.ts showProps — 패널을 열고 속성 탭)·고른 부품 카드 「속성」 — 모두 고른 것의 속성 탭',
};
/** (가) 같은 이름 칸 묶음 가운데 설명으로도 갈리지 않는 것(같은 명령 두 길 SAME 빼고) */
function sameNames(state: string, cs: Ctl[]): string[] {
  const by = new Map<string, Ctl[]>();
  for (const c of cs) if (c.name) by.set(c.name.toLowerCase(), [...(by.get(c.name.toLowerCase()) ?? []), c]);
  const out: string[] = [];
  for (const g of by.values()) {
    if (g.length < 2 || Object.hasOwn(SAME, g[0]!.name)) continue;
    const ds = new Set(g.map((c) => c.desc.toLowerCase()));
    if (ds.size < g.length) out.push(`${state} (가): 「${g[0]!.name}」 ×${g.length} — 설명 ${[...ds].map((d) => `「${d}」`).join('·')} (${[...new Set(g.map((c) => c.tag))].join('·')})`);
  }
  return out;
}
/** (나) 이름 없음·기호만·클래스·파일 이름 조각만 */
function badNames(state: string, cs: Ctl[]): string[] {
  const out: string[] = [];
  for (const c of cs) {
    if (!c.name) out.push(`${state} (나): 이름 없음 ${c.tag}`);
    else if (!/[\p{L}\p{N}]/u.test(c.name)) out.push(`${state} (나): 기호만 「${c.name}」 ${c.tag}`);
    else if (/^[a-z]+(?:[-_][a-z0-9]+)+$/.test(c.name) || /\.(?:svg|png|js|css)$/i.test(c.name)) out.push(`${state} (나): 클래스·파일 이름 조각 「${c.name}」 ${c.tag}`);
  }
  return out;
}
/** (나) 나무 줄: 이름 = 줄 글(눈 단추 이름이 섞이지 않음), 차례·펼침, 나무 이름 */
function treeRows(state: string): { bad: string[]; n: number } {
  const bad: string[] = [];
  const rows = [...scope().querySelectorAll('[role=treeitem]')].filter(shown);
  for (const it of rows) {
    const text = tidy(it.textContent ?? '');
    if (squash(nameOf(it)) !== squash(text)) bad.push(`${state} (나): 나무 줄 「${text}」의 이름 「${nameOf(it)}」`);
    const [lv, pos, size] = ['aria-level', 'aria-posinset', 'aria-setsize'].map((a) => Number(it.getAttribute(a)));
    if (!(lv! >= 1 && pos! >= 1 && pos! <= size!)) bad.push(`${state} (나): 나무 줄 「${text}」 차례 ${lv}·${pos}/${size}`);
    if (!it.querySelector('.twisty')?.hasAttribute('disabled') !== it.hasAttribute('aria-expanded')) bad.push(`${state} (나): 나무 줄 「${text}」 펼침 표시`);
    if (!it.closest('[role=tree]')?.getAttribute('aria-label')) bad.push(`${state} (나): 나무 이름 없음`);
  }
  return { bad, n: rows.length };
}
/** (다) 제목 차례·같은 제목, 같은 역할 영역 이름, 문서 id 겹침 */
function structure(state: string): { bad: string[]; jumps: string[]; heads: number; marks: number } {
  const root = scope();
  const bad: string[] = [];
  const jumps: string[] = [];
  const hs = [...root.querySelectorAll('h1, h2, h3, h4, h5, h6, [role=heading]')].filter((e) => shown(e) && !e.closest(OUT));
  const level = (e: Element): number => Number(e.getAttribute('aria-level') ?? e.localName.slice(1));
  let prev = root.localName === 'dialog' ? 1 : 0;
  for (const e of hs) {
    const l = level(e);
    if (l > prev + 1) (prev === 1 && l === 3 && e.closest('.panel') ? jumps : bad).push(`${state} (다): h${prev} → h${l} 「${nameOf(e)}」`);
    prev = l;
  }
  const seen = new Map<string, number>();
  for (const e of hs) seen.set(`h${level(e)} 「${nameOf(e)}」`, (seen.get(`h${level(e)} 「${nameOf(e)}」`) ?? 0) + 1);
  for (const [k, n] of seen) if (n > 1) bad.push(`${state} (다): 같은 제목 ${k} ×${n}`);
  const marks: [string, string][] = [];
  if (root.localName !== 'dialog') {
    const IMPLICIT: Record<string, string> = { header: 'banner', main: 'main', footer: 'contentinfo', aside: 'complementary', nav: 'navigation' };
    for (const e of root.querySelectorAll('header, main, footer, aside, nav, section, [role]')) {
      if (!shown(e) || e.closest(OUT)) continue;
      const r = e.getAttribute('role');
      const role = r
        ? /^(?:banner|main|contentinfo|complementary|navigation|region|search|form)$/.test(r)
          ? r
          : null
        : e.localName === 'section'
          ? e.hasAttribute('aria-label') || e.hasAttribute('aria-labelledby')
            ? 'region'
            : null
          : (IMPLICIT[e.localName] ?? null);
      if (role) marks.push([role, nameOf(e)]);
    }
    for (const role of new Set(marks.map(([r]) => r))) {
      const names = marks.filter(([r]) => r === role).map(([, n]) => n);
      if (names.length > 1 && (names.some((n) => !n) || new Set(names).size < names.length)) bad.push(`${state} (다): 영역 ${role} ×${names.length} 이름 ${names.map((n) => `「${n}」`).join('·')}`);
    }
  }
  const ids = [...document.querySelectorAll('[id]')].map((e) => e.id).filter(Boolean);
  for (const id of new Set(ids.filter((x, i) => ids.indexOf(x) !== i))) bad.push(`${state} (다): id 「${id}」 겹침`);
  return { bad, jumps, heads: hs.length, marks: marks.length };
}

/** 상태 하나를 모두 셈 — 어긴 것을 bad에 더하고 제목 뜀(사용자 결정 거리)은 jumps에 */
interface Tally {
  states: string[];
  controls: number;
  heads: number;
  marks: number;
  rows: number;
}
function audit(state: string, bad: string[], jumps: string[], t: Tally): void {
  const cs = controls();
  const tr = treeRows(state);
  const st = structure(state);
  bad.push(...sameNames(state, cs), ...badNames(state, cs), ...tr.bad, ...st.bad);
  jumps.push(...st.jumps);
  t.states.push(state);
  t.controls += cs.length;
  t.heads += st.heads;
  t.marks += st.marks;
  t.rows += tr.n;
}

// ───────────────────────── 실제 앱 ─────────────────────────

const LIMIT_MS = 5_000;
const noop = (): void => {};

/** 해석·검사 워커 대신(화면 쪽): 해석은 같은 해석 함수로, 검사는 받기만(shortcuts308 꼴) */
class FakeWorker {
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  terminated = false;
  readonly kind: 'parse' | 'check';
  constructor(_url: unknown, opts?: { name?: string }) {
    this.kind = opts?.name?.includes('check') ? 'check' : 'parse';
  }
  postMessage(m: { id: number; type: string; name?: string; bytes?: ArrayBuffer; options?: ParseOptions }): void {
    if (this.kind === 'check') return;
    setTimeout(() => {
      if (this.terminated) return;
      if (m.type === 'parse')
        void parseStepFile(m.name!, m.bytes!, () => {}, m.options).then(
          (result) => {
            packSceneNormals(result.scene);
            if (!this.terminated) this.onmessage?.({ data: { id: m.id, type: 'done', result } });
          },
          (e: unknown) => this.onmessage?.({ data: { id: m.id, type: 'error', message: String(e) } }),
        );
      else if (m.type === 'surfaces') this.onmessage?.({ data: { id: m.id, type: 'surfaces', data: null } });
    }, 0);
  }
  terminate(): void {
    this.terminated = true;
  }
}

type G = Record<string, unknown>;
const g = globalThis as unknown as G;

/** 앱 안쪽(시험에서만 읽는다) */
interface Inner {
  panel: { setTab(t: PanelTab): void };
  themeBtn: HTMLButtonElement;
  recentList: HTMLElement;
  recentCard: HTMLElement;
  recentRow(r: RecentEntry, now: number, locale: string): HTMLElement;
}

const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
/** 그림 두 번 뒤 DOM이 40 ms 잇달아 조용할 때까지(마감 15 s — ci-guard 13번, shortcuts308과 같음) */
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
    { timeout: LIMIT_MS, interval: 10 },
  );

describe('313차 실제 앱: 이름이 하는 일을 알려 주는지(상태마다 — 시작 화면·모델·패널 탭·나무 펼침·메뉴·대화 상자·분해·단면·알림 둘)', () => {
  let root: HTMLElement;
  let app: StepApp;
  let inner: Inner;
  let unlocalize: (() => void) | null = null;
  const saved = { worker: g.Worker, getContext: HTMLCanvasElement.prototype.getContext, rect: Element.prototype.getBoundingClientRect, ro: g.ResizeObserver, mm: g.matchMedia };

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(shortcuts308과 같은 목록 + 영어 사전)
    await import('opencad-viewer3d/mergegl');
    await import('opencad-viewer3d/pickpreview');
    await import('../../src/app/viewerkit');
    await import('../../src/app/tangent');
    await import('../../src/app/export');
    await import('../../src/app/selink');
    await import('../../src/app/explodebar');
    await import('../../src/app/sample');
    await import('../../src/facesurf');
    await import('../../site/locales/en.json');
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
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    inner = app as unknown as Inner;
    unlocalize = await installLocalization(root);
    await app.start();
    await settle();
  });

  afterAll(() => {
    closeMenu();
    closeDialog();
    unlocalize?.();
    root.remove();
    document.body.replaceChildren();
    history.replaceState(null, '', '/');
    (HTMLCanvasElement.prototype as unknown as { getContext: unknown }).getContext = saved.getContext;
    Element.prototype.getBoundingClientRect = saved.rect;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    g.Worker = saved.worker;
  });

  /** 떠 있는 알림을 모두 닫는다(한국어 이름 — 언어를 바꾸기 전에만) */
  const closeToasts = (): void => {
    for (const b of root.querySelectorAll<HTMLButtonElement>('.toasts [aria-label="알림 닫기"]')) b.click();
  };
  const twoToasts = (): void => {
    // 시험이 만드는 알림 글은 사전 안 원문(사전 밖 글이면 다른 언어 셈에서 한국어로 남는다 — NC 302차)
    app.toast(['간섭 검사 기능을 받지 못했습니다.'], 'warn', 600_000, { label: '다시 시도', run: noop });
    app.toast(['고른 언어를 받지 못했습니다.'], 'warn', 600_000, { label: '다시 시도', run: noop });
  };
  const rowOf = (text: string): HTMLElement => [...root.querySelectorAll<HTMLElement>('.tree-row')].find((r) => tidy(r.textContent ?? '').includes(text))!;
  const tool = (name: string): HTMLButtonElement => root.querySelector<HTMLButtonElement>(`[data-tool="${name}"]`)!;
  const pressedName = (b: Element): string => `${nameOf(b)}·${b.getAttribute('aria-pressed')}`;

  it('(가)(나)(다) 상태 열넷: 같은 이름은 설명으로 갈리고, 이름 없음·기호만 0, 나무 줄 이름 = 줄 글, 제목 차례(패널 h1 → h3 하나만 — 사용자 결정 거리)·영역 이름·id 겹침 0', async () => {
    const bad: string[] = [];
    const jumps: string[] = [];
    const t: Tally = { states: [], controls: 0, heads: 0, marks: 0, rows: 0 };
    // 시작 화면 + 최근 문서에 이름이 같은 두 파일(크기가 달라 다른 줄 — recentId = 이름:크기)
    const now = Date.now();
    inner.recentList.replaceChildren(
      inner.recentRow({ id: '부품.stp:2048', name: '부품.stp', size: 2048, time: now - 60_000 }, now, 'ko'),
      inner.recentRow({ id: '부품.stp:5120', name: '부품.stp', size: 5120, time: now - 26 * 3_600_000 }, now, 'ko'),
    );
    inner.recentCard.hidden = false;
    audit('시작 화면', bad, jumps, t);
    // 모델 열림(예제 — 블록 · 블록-1·블록-2 같은 부품 두 자리)
    expect(await app.openSample()).toBe(true);
    await settle();
    closeToasts();
    await settle();
    audit('모델 열림(제품 탭)', bad, jumps, t);
    for (const tab of ['props', 'layers', 'pmi', 'info'] as PanelTab[]) {
      inner.panel.setTab(tab);
      await settle();
      audit(`패널 ${tab} 탭`, bad, jumps, t);
    }
    inner.panel.setTab('tree');
    await settle();
    [...root.querySelectorAll<HTMLButtonElement>('.tree-tools button')].find((b) => b.textContent === '모두 펼치기')!.click();
    await settle();
    audit('모델 트리 모두 펼침', bad, jumps, t);
    // 작업 메뉴(나무 줄 오른쪽 누르기 — 고르고 메뉴), 앱 설정 메뉴
    rowOf('받침판').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 20, clientY: 20 }));
    await settle();
    expect(document.querySelector('.menu[role=menu]')).not.toBeNull();
    audit('작업 메뉴', bad, jumps, t);
    closeMenu();
    inner.themeBtn.click();
    await settle();
    audit('앱 설정 메뉴', bad, jumps, t);
    closeMenu();
    // 대화 상자(모달 — 그 안만): 표시 설정·키보드 도움말(단축키 창)
    app.showDisplaySettings();
    await settle();
    expect(scope().localName).toBe('dialog');
    audit('표시 설정 대화 상자', bad, jumps, t);
    closeDialog();
    app.showKeyHelp();
    await settle();
    expect(scope().localName).toBe('dialog');
    audit('키보드 도움말 대화 상자', bad, jumps, t);
    closeDialog();
    await settle();
    // 분해 켬 → 단면 켬(두 막대가 함께 — 축 단추 X·Y·Z가 둘씩)
    app.toggleExplode(true);
    await until('분해 막대', () => !root.querySelector<HTMLElement>('.explode-bar')!.hidden && !!root.querySelector('.explode-modes'));
    await settle();
    audit('분해 켬', bad, jumps, t);
    app.setSectionAxis('x');
    await until('단면 막대', () => !!root.querySelector<HTMLElement>('.section-bar') && !root.querySelector<HTMLElement>('.section-bar')!.hidden);
    await settle();
    audit('분해·단면 켬', bad, jumps, t);
    // 알림 둘(다시 시도 동작 — 같은 이름 단추 둘씩)
    closeToasts();
    twoToasts();
    await settle();
    expect(root.querySelectorAll('.toasts > .toast')).toHaveLength(2);
    audit('알림 둘', bad, jumps, t);
    const sum = `상태 ${t.states.length} · 칸 ${t.controls} · 제목 ${t.heads} · 영역 ${t.marks} · 나무 줄 ${t.rows}`;
    expect(bad, `${sum}\n${bad.join('\n')}`).toEqual([]);
    // (다) 사용자 결정 거리: 문서를 연 상태(대화 상자 밖)마다 패널 첫 묶음 제목 h1 → h3 하나씩(시작 화면·대화 상자는 0)
    const docStates = t.states.filter((s) => s !== '시작 화면' && !s.includes('대화 상자'));
    expect(
      jumps.map((j) => j.replace(/ 「[^」]*」$/, '')),
      jumps.join('\n'),
    ).toEqual(docStates.map((s) => `${s} (다): h1 → h3`));
    expect([t.states.length, t.controls > 300, t.rows > 20]).toEqual([14, true, true]);
  });

  it('(마) 상태가 바뀌면 이름이 따라간다 — 토글(나무 눈·격자·패널)은 이름 그대로·눌림만, 단면·분해·격리 띠는 켜고 끔을 따른다', async () => {
    const bad: string[] = [];
    const want = (id: string, got: unknown, exp: unknown): void => {
      if (JSON.stringify(got) !== JSON.stringify(exp)) bad.push(`${id}: ${JSON.stringify(got)} ≠ ${JSON.stringify(exp)}`);
    };
    // 나무 눈: 숨겨도 이름 그대로(「… 숨기기」), 눌림만 true — 전에는 「… 보이기, 눌림」
    const key = rowOf('블록-1').dataset.key!;
    const eye = (): HTMLElement => root.querySelector<HTMLElement>(`.tree-row[data-key="${key}"] .eye`)!;
    const before = nameOf(eye());
    want('눈 처음', pressedName(eye()), `${before}·false`);
    eye().click();
    await settle();
    want('눈 숨김', pressedName(eye()), `${before}·true`);
    eye().click();
    await settle();
    want('눈 다시 보임', pressedName(eye()), `${before}·false`);
    // 격자·패널 토글
    for (const name of ['grid', 'panel']) {
      const b0 = pressedName(tool(name));
      tool(name).click();
      await settle();
      const flip = b0.replace(/·(true|false)$/, (_m, v: string) => `·${v === 'true' ? 'false' : 'true'}`);
      want(`도구 ${name} 누름`, pressedName(tool(name)), flip);
      tool(name).click();
      await settle();
      want(`도구 ${name} 되돌림`, pressedName(tool(name)), b0);
    }
    want('패널 열림', root.querySelector<HTMLElement>('.panel')!.hidden, false);
    // 단면(켜 둔 X축) → 끔: 도구 막대 「단면 X」 눌림 → 「단면」 안 눌림, 막대 숨김
    want('단면 켬', pressedName(tool('section')), '단면 X·true');
    app.setSectionAxis(null);
    await settle();
    want('단면 끔', [pressedName(tool('section')), root.querySelector<HTMLElement>('.section-bar')!.hidden], ['단면·false', true]);
    // 분해 끔: 막대 숨김
    app.toggleExplode(false);
    await settle();
    want('분해 끔', root.querySelector<HTMLElement>('.explode-bar')!.hidden, true);
    // 격리(작업 메뉴 「이것만 보기」) → 격리 띠 「격리 풀기」 → 풀면 띠 숨김
    rowOf('받침판').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 20, clientY: 20 }));
    await settle();
    [...document.querySelectorAll<HTMLButtonElement>('.menu [role^=menuitem]')].find((b) => b.querySelector('.menu-label')?.textContent === '이것만 보기')!.click();
    await settle();
    const iso = root.querySelector<HTMLElement>('.iso-bar')!;
    want('격리 켬', [iso.hidden, nameOf(iso.querySelector('button')!)], [false, '격리 풀기']);
    iso.querySelector('button')!.click();
    await settle();
    want('격리 풂', iso.hidden, true);
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('(라) 영어 화면: 이름·aria-describedby 설명에 한국어가 남지 않고(파일 글 빼고), 같은 이름은 설명으로 갈리며, 나무 줄 이름 = 줄 글', async () => {
    closeToasts();
    twoToasts();
    await settle();
    // 언어 목록은 site-kit이 문서에 붙인다(labelname241 꼴)
    document.querySelector<HTMLButtonElement>('.language-list [data-language="en"]')!.click();
    await until('영어', () => document.documentElement.lang === 'en');
    await settle();
    const bad: string[] = [];
    const cs = controls();
    const bare = controls({ file: false });
    for (const c of bare) {
      if (/[가-힣]/.test(c.name)) bad.push(`(라) 이름 「${c.name}」 ${c.tag}`);
      if (c.el.hasAttribute('aria-describedby') && /[가-힣]/.test(c.desc)) bad.push(`(라) 설명 「${c.desc}」 ${c.tag}`);
    }
    bad.push(...sameNames('영어', cs), ...badNames('영어', cs), ...treeRows('영어').bad, ...structure('영어').bad);
    // 알림 단추 넷(✕·다시 시도 × 2)의 설명은 그 알림의 옮긴 글
    const acts = [...root.querySelectorAll('.toasts > .toast')].flatMap((t) => [...t.querySelectorAll('button')].map((b) => [nameOf(b), descOf(b) === tidy(t.children[1]?.textContent ?? '') && descOf(b) !== '']));
    expect(acts).toEqual([
      ['Try again', true],
      ['Close notification', true],
      ['Try again', true],
      ['Close notification', true],
    ]);
    expect(bad, bad.join('\n')).toEqual([]);
  });
});

// ───────────────────────── 이름 없는 의미 PMI(패널 PMI 탭) ─────────────────────────

/** 의미 PMI: 이름 없는 셋(면에 이어짐 — 이름 단추) + 이름 있는 하나 */
const SEM_META = {
  products: [],
  pmi: {
    presentations: [],
    semantic: [
      { kind: 'dimension', type: 'DIMENSIONAL_SIZE', name: '', value: '10 ±0.1', stepId: 22, faces: [7] },
      { kind: 'tolerance', type: 'FLATNESS_TOLERANCE', name: '', value: '0.02', stepId: 23, faces: [8] },
      { kind: 'dimension', type: 'DIMENSIONAL_SIZE', name: '', value: '4', stepId: 24, faces: [9] },
      { kind: 'dimension', type: 'DIMENSIONAL_SIZE', name: 'D1', value: '20', stepId: 25, faces: [10] },
    ],
    views: [],
  },
};
function pmiPanel(): HTMLElement {
  const d: StepDoc = createDoc('p.stp', 1, { scene: { meshes: [], lines: [], meta: SEM_META }, ms: 1 } as unknown as ParseResult);
  const t: Record<string, unknown> = { measuring: false, measureKind: 'points', touch: false, multiPick: false, fmt: new Fmt('mm'), isVisible: () => true, groups: () => [] };
  const host = new Proxy(t, { get: (o, k) => (k in o ? o[k as string] : () => {}) }) as unknown as PanelHost;
  const p = Object.assign(new Panel(host), { phys: PHYS, kit: { ...TV, ...PV, infoView, pmiView } });
  p.show(d);
  p.setTab('pmi');
  p.setOpen(true);
  return p.el;
}

describe('313차: 이름 없는 의미 PMI 이름 단추(「—」)는 같은 줄 종류·값 칸이 이름', () => {
  it('기호만 이름 0·같은 이름 0 — 한국어와 영어(종류 칸은 번역층이 옮기고 값은 파일 글)', async () => {
    const box = document.createElement('div');
    box.id = 'app';
    document.body.append(box);
    box.append(pmiPanel());
    const btns = (o: Opt = ALL): Ctl[] => controls(o).filter((c) => c.el.closest('.pmi-view') && c.el.matches('.link-btn'));
    const bad = [...badNames('의미 PMI', btns()), ...sameNames('의미 PMI', btns())];
    expect(bad, bad.join('\n')).toEqual([]);
    expect(btns().map((c) => c.name)).toEqual(['크기 치수 10 ±0.1', '평면도 ⏥ 0.02', '크기 치수 4', 'D1']);
    history.replaceState(null, '', '/?lang=en');
    const dispose = await installLocalization(box);
    try {
      await until('영어', () => document.documentElement.lang === 'en');
      await settle();
      const en = btns({ file: false }).map((c) => c.name);
      expect(en.filter((n) => /[가-힣]/.test(n)), en.join(' | ')).toEqual([]);
      expect(sameNames('의미 PMI 영어', btns())).toEqual([]);
    } finally {
      dispose();
      box.remove();
      history.replaceState(null, '', '/');
    }
  });
});

// ───────────────────────── 셈이 헛돌지 않는다 ─────────────────────────

describe('313차: 셈이 헛돌지 않는다', () => {
  it('같은 이름·같은 설명은 잡고 설명이 다르면 둔다, 기호만·이름 없음, 나무 줄 안 단추 이름이 섞이면 잡는다, 제목 뜀·영역 이름 겹침·id 겹침', () => {
    document.body.innerHTML = [
      '<main>',
      '<button aria-label="알림 닫기"><svg></svg></button><button aria-label="알림 닫기"><svg></svg></button>',
      '<button aria-label="다시 시도" aria-describedby="m1">다시 시도</button><button aria-describedby="m2">다시 시도</button><span id="m1">가</span><span id="m2">나</span>',
      '<button>—</button><button><svg></svg></button><button title="예제 조립 모형 열기">예제 열기</button><button>예제 열기</button>',
      '<div role="tree" aria-label="모델 트리"><div role="treeitem" aria-level="1" aria-posinset="1" aria-setsize="1"><button class="twisty" disabled aria-hidden="true"></button><button aria-label="블록 숨기기"></button><span>블록</span></div></div>',
      '<h1>앱</h1><h3>묶음</h3><section aria-label="보기"></section><section aria-label="보기"></section><i id="x"></i><b id="x"></b>',
      '</main>',
    ].join('');
    const cs = controls();
    expect(sameNames('S', cs)).toEqual(['S (가): 「알림 닫기」 ×2 — 설명 「」 (button)']);
    expect(badNames('S', cs)).toEqual(['S (나): 기호만 「—」 button', 'S (나): 이름 없음 button']);
    expect(treeRows('S').bad).toEqual(['S (나): 나무 줄 「블록」의 이름 「블록 숨기기 블록」']);
    expect(structure('S').bad).toEqual(['S (다): h1 → h3 「묶음」', 'S (다): 영역 region ×2 이름 「보기」·「보기」', 'S (다): id 「x」 겹침']);
    // 고친 꼴: 줄 이름 = 이름 칸 + 칩, 눈 설명 = 이름 칸. (라) 셈은 파일 글(translate="no"·방향 가둠)을 뺀다
    document.body.innerHTML =
      '<div role="treeitem" aria-level="1" aria-posinset="1" aria-setsize="1" aria-labelledby="l1 l1-n"><button aria-label="\u2068블록\u2069 숨기기" aria-describedby="l1"></button><span id="l1"><span translate="no">블록</span> · <span translate="no">블록-1</span></span><span id="l1-n">×2</span></div>';
    const row = document.querySelector('[role=treeitem]')!;
    const eye = document.querySelector('button')!;
    expect([nameOf(row), descOf(eye), nameOf(eye)]).toEqual(['블록 · 블록-1 ×2', '블록 · 블록-1', '블록 숨기기']);
    expect([nameOf(row, { file: false }), descOf(eye, { file: false }), nameOf(eye, { file: false })]).toEqual(['· ×2', '·', '숨기기']);
    document.body.innerHTML = '';
  });
});
