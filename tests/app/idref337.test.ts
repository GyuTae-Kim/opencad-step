// @vitest-environment jsdom
/**
 * 337차(WCAG 4.1.2 이름·역할·값·1.3.1 정보와 관계 — A, NC 326차와 같은 주제 — 재발 막기): id를 가리키는 속성(aria-labelledby·describedby·controls·owns·
 * activedescendant·errormessage·details·label[for]·list·headers·form·popovertarget·쪽 안 href="#…")이 앱의 모든 상태에서 꼭 하나뿐인 있는 요소를 가리키는지,
 * 문서 안에 같은 id가 둘 이상 생기지 않는지 — 가리키는 id가 없으면 접근 이름·설명이 말없이 비고, id가 겹치면 화면 낭독기가 엉뚱한 요소를 읽는다.
 * - (가) id 참조 표(정적 — src/app, 주석 줄 뺌): 속성을 두는 자리(h() 열쇠·setAttribute — removeAttribute·getAttribute는 셈 밖)와 DOM id를 만드는 자리(h() 줄의 id 열쇠·`.id =`)를
 *   파일마다 세어 고정한다(README 개발 337차 표). site-kit id 셋(언어 목록·방문 통계 상자·통계 script)은 앱 소스에 없다.
 * - (나) 실제 앱(StepApp — jsdom, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로 — landmarks335 꼴, 간섭 검사는 같은 검사 함수를 붙잡았다 풂):
 *   시작 화면·최근 문서·언어 목록·예제 연 뒤·나무 거르기·패널 탭·간섭 검사 중·결과·단면(바꿈·끄고 다시)·분해·메뉴 둘·대화 상자(연 채 또 엶·닫고 다시 엶)·알림 넷·패널 닫힘·
 *   예제 다시 엶마다 ① 같은 id 0, ② 가리키는 id마다 요소 하나, ③ activedescendant는 그 위젯(또는 그것이 controls·owns로 가리키는 것) 안·aria-owns는 고리 없이 주인 하나,
 *   ④ label[for]는 레이블 받을 수 있는 요소, ⑤ 다시 열기·두 번 열기 뒤에도 ①②, ⑥ 숨은 대상은 어김이 아니라 꼴만 표로(HIDDEN), (다) 앱 id가 site-kit 앞 조각과 겹치지 않음.
 *   상태마다 가리키는 꼴(숫자 → N, 알림 글 칸은 시간에 따라 사라져 뺌)을 표(PER)와 견주어 그 상태에 닿았는지도 본다.
 * - 스스로 확인: 작은 문서(겹친 id·없는 id·빈 값·위젯 밖 activedescendant·div를 가리키는 label·owns 고리·주인 둘·없는 쪽 안 링크·site-kit 앞 조각)로 검사기가 어김을 잡는지.
 * 셈 밖: 코어 안(.viewer-host), site-kit 안(같은 id 겹침은 ①이 함께 봄), 분해 거리 칸 오류(끄는 동안만 — 같은 생성자가 만든 칸 id라 정적 표로).
 * 337차 결과: 상태 25에서 어긴 것 0(같은 id·없는 id·위젯 밖·for 대상 틀림·되만들기 겹침·site-kit 겹침 모두 0) — 고친 것 0(시험만). 로컬 약 4.6초라 무게표에 × 2.5.
 * ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 마감 안 DOM 조용함·조건뿐. 18·19번: 파일 끝에 전역·가짜를 되돌리고
 * 앱 시계는 setupFiles(tests/file-end-timers.ts)가 비운다. 12·17번: src/app 모든 .ts와 site-kit 두 파일을 소스 글로 읽는다.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import type { PanelTab } from '../../src/app/doc';
import { installLocalization } from '../../src/app/i18n';
import { findInterference, type InterferenceMesh } from '../../src/app/interference';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import type { ParseOptions } from '../../src/app/protocol';
import type { RecentEntry } from '../../src/app/recent';
import { fake2d, fakeGL } from './fakeview';

const ROOT = join(__dirname, '../..');
const read = (f: string): string => readFileSync(join(ROOT, f), 'utf8');
const APP = 'src/app';
const APP_FILES = readdirSync(join(ROOT, APP))
  .filter((f) => f.endsWith('.ts'))
  .sort();
const comment = (l: string): boolean => /^\s*(?:\/\/|\/?\*)/.test(l);

// ───────────────────────── (가) id 참조 표(정적) ─────────────────────────

const REF_RE = /'(aria-(?:labelledby|describedby|controls|owns|activedescendant|errormessage|details))'\s*:|setAttribute\('(aria-(?:labelledby|describedby|controls|owns|activedescendant|errormessage|details))'/g;

/** 파일마다 속성을 두는 자리 수(「파일 속성 수」)와 DOM id를 만드는 자리 수(「파일 수」) */
function staticTable(): { refs: string[]; makes: string[] } {
  const refs = new Map<string, number>();
  const makes = new Map<string, number>();
  const add = (m: Map<string, number>, k: string, n = 1): void => void (n && m.set(k, (m.get(k) ?? 0) + n));
  for (const f of APP_FILES)
    for (const ln of read(`${APP}/${f}`).split('\n')) {
      if (comment(ln)) continue;
      for (const m of ln.matchAll(REF_RE)) add(refs, `${f} ${m[1] ?? m[2]}`);
      add(makes, f, ln.match(/\.id = /g)?.length ?? 0);
      if (!ln.includes("h('")) continue;
      // h() 줄의 id 열쇠(자료 객체의 id 필드는 h() 줄에 없다 — 셈 밖)와 그 밖 id 참조 열쇠
      add(makes, f, ln.match(/[{,]\s*id\s*(?::|(?=[,}]))/g)?.length ?? 0);
      for (const m of ln.matchAll(/[{,]\s*'?(for|htmlFor|list|headers|form|popovertarget)'?\s*:/g)) add(refs, `${f} ${m[1]}`);
    }
  return { refs: [...refs].map(([k, n]) => `${k} ${n}`).sort(), makes: [...makes].map(([k, n]) => `${k} ${n}`).sort() };
}

/**
 * 337차 표: 가리키는 자리 18(aria-labelledby 8·aria-describedby 6·aria-controls 3·aria-owns 1).
 * 372차: 19(app.ts aria-describedby 2 → 3 — 연결이 돌아오면 끊긴 때 단추 없이 뜬 알림에 다는 「새로 고침」이 toast() 단추처럼 그 알림 글 칸 toast-msg-N을 가리킴, onlinereload372)
 * 파일 주소로 열기(openurl): 21(app.ts aria-describedby 3 → 5 — 「주소로 열기」 주소 칸이 안내 글을, 받지 않는 주소를 내면 안내·까닭 글 둘을 가리킴 — 같은 상자 안 칸)
 * 478차: 22(explodebar.ts aria-labelledby 0 → 1 — 분해 거리 칸 이름이 제 aria-label과 칸 뒤 단위 글 explode-unit-N을 가리킴, unitname478)
 */
const REFS = [
  'app.ts aria-describedby 5',
  'app.ts aria-labelledby 1',
  'app.ts aria-owns 1',
  'dialog.ts aria-describedby 1',
  'explodebar.ts aria-describedby 1',
  'explodebar.ts aria-labelledby 1',
  'keysnap.ts aria-labelledby 1',
  'panel.ts aria-controls 1',
  'panel.ts aria-labelledby 1',
  'panelview.ts aria-labelledby 1',
  'pmiview.ts aria-labelledby 2',
  'resize.ts aria-controls 1',
  'sectionbar.ts aria-describedby 1',
  'sectionbar.ts aria-labelledby 1',
  'toolbar.ts aria-controls 1',
  'treeview.ts aria-describedby 1',
  'treeview.ts aria-labelledby 1',
];
/**
 * 만드는 자리 22(번호 꼴: app descIds·dialog hints·explodebar distErrors, 차례 꼴: tree-label·pmi-sem) — 파일 주소로 열기: 주소 칸 안내·까닭 글(app descIds 꼴) 둘 더.
 * 478차: 23(explodebar.ts 1 → 2 — 단위 글 explode-unit-N h() 줄; 거리 칸 id explode-num-N은 여러 줄 h() 자료라 셈 밖, 같은 distErrors 번호)
 */
const MAKES = ['app.ts 5', 'dialog.ts 2', 'explodebar.ts 2', 'panel.ts 3', 'pmiview.ts 3', 'sectionbar.ts 3', 'toolbar.ts 1', 'treeview.ts 6'];

describe('337차 (가) id 참조 표(정적 — src/app, 주석 줄 뺌)', () => {
  it('가리키는 자리 22(478차 — 전 21, 분해 거리 칸 이름 +1)·만드는 자리 25(478차 +1, 550차 파일이 숨긴 줄의 「숨김」 칩 +1, 554차 「다른 파일」 칩 +1 — 그 밖 for·list·headers·form·popovertarget 0), site-kit id 셋은 앱 소스에 없음', () => {
    const s = staticTable();
    expect.soft(s.refs, JSON.stringify(s.refs)).toEqual(REFS);
    expect.soft(s.makes, JSON.stringify(s.makes)).toEqual(MAKES);
    const kit = ['i18n/language-menu.ts', 'analytics/analytics.ts'].flatMap((f) => [...read(`node_modules/opencad-site-kit/${f}`).matchAll(/\.id = '([^']+)'/g)].map((m) => m[1]!)).sort();
    expect.soft(kit).toEqual(['language-menu', 'opencad-analytics-choice', 'opencad-ga4']);
    // id 글자로(따옴표로 감싼 통째·# 고르개) — 가져오기 길 'opencad-site-kit/i18n/language-menu'(i18n.ts)는 id가 아니다
    const inApp = kit.filter((k) => APP_FILES.some((f) => read(`${APP}/${f}`).split('\n').some((l) => !comment(l) && (l.includes(`'${k}'`) || l.includes(`#${k}`)))));
    expect(inApp).toEqual([]);
  });
});

// ───────────────────────── (나) 검사기 ─────────────────────────

const REF_ATTRS = ['aria-labelledby', 'aria-describedby', 'aria-controls', 'aria-owns', 'aria-activedescendant', 'aria-errormessage', 'aria-details', 'for', 'list', 'headers', 'form', 'popovertarget'] as const;
const LABELABLE = 'input:not([type=hidden]), select, textarea, button, meter, output, progress';
/** 셈 밖: 코어 안 */
const CORE = '.viewer-host';
/** site-kit 요소(그 안 id는 site-kit 몫) */
const KIT_EL = '.language-control, #language-menu, #opencad-analytics-choice';
const tagOf = (el: Element): string => {
  const cls = (el.getAttribute('class') ?? '').split(/\s+/)[0];
  return `${el.localName}${cls ? `.${cls}` : ''}`;
};
/** id 꼴(숫자 → N) */
const shape = (id: string): string => id.replace(/\d+/g, 'N');
/** 숨은 대상(⑥ — 어김 아님): hidden·display:none 안 */
const hid = (el: Element): boolean => !!el.closest('[hidden], [style*="display: none"]');

interface Look {
  bad: string[];
  ids: number;
  refs: number;
  /** 숨은 대상 꼴 「속성 → id 꼴」 */
  hidden: string[];
  /** 가리키는 꼴 「속성 → id 꼴」 */
  shapes: string[];
  /** site-kit 요소의 id 수 */
  kit: number;
}

/** 한 화면의 id 무결성(①~④·(다)) */
function look(doc: Document, state: string): Look {
  const ids = new Map<string, Element[]>();
  for (const el of doc.querySelectorAll('[id]')) if (!el.closest(CORE)) ids.set(el.id, [...(ids.get(el.id) ?? []), el]);
  const bad: string[] = [];
  let kit = 0;
  for (const [id, els] of ids) {
    if (els.length > 1) bad.push(`${state}: ① id 「${id}」이 ${els.length}개(${els.map(tagOf).join('·')})`);
    if (els.some((e) => e.closest(KIT_EL))) kit++;
    else if (/^(?:language-|opencad-)/.test(id)) bad.push(`${state}: (다) 앱 id 「${id}」이 site-kit 앞 조각과 겹침`);
  }
  const owners = new Map<Element, Element[]>();
  const hidden = new Set<string>();
  const shapes = new Set<string>();
  let refs = 0;
  for (const attr of REF_ATTRS)
    for (const el of doc.querySelectorAll(`[${attr}]`)) {
      if (el.closest(CORE)) continue;
      if (attr === 'for' && el.localName !== 'label' && el.localName !== 'output') continue;
      const toks = (el.getAttribute(attr) ?? '').trim().split(/\s+/).filter(Boolean);
      if (!toks.length) bad.push(`${state}: ② ${tagOf(el)} ${attr}=""(빈 값)`);
      for (const t of toks) {
        refs++;
        const k = `${attr} → ${shape(t)}`;
        shapes.add(k);
        const hit = ids.get(t) ?? [];
        if (hit.length !== 1) {
          bad.push(`${state}: ② ${tagOf(el)} ${attr}="${t}" — 가리키는 요소 ${hit.length}개`);
          continue;
        }
        const to = hit[0]!;
        if (hid(to)) hidden.add(k);
        if (attr === 'aria-activedescendant') {
          const scope = [el, ...['aria-controls', 'aria-owns'].flatMap((a) => (el.getAttribute(a) ?? '').split(/\s+/).map((x) => (x ? doc.getElementById(x) : null)))].filter((x): x is Element => !!x);
          if (to === el || !scope.some((s) => s.contains(to))) bad.push(`${state}: ③ ${tagOf(el)} aria-activedescendant="${t}"가 그 위젯 밖`);
        }
        if (attr === 'aria-owns') {
          if (to.contains(el)) bad.push(`${state}: ③ ${tagOf(el)} aria-owns="${t}"가 자기 조상(고리)`);
          owners.set(to, [...(owners.get(to) ?? []), el]);
        }
        if (attr === 'for' && el.localName === 'label' && !to.matches(LABELABLE)) bad.push(`${state}: ④ label for="${t}"가 레이블 받을 수 없는 ${tagOf(to)}`);
        if (attr === 'form' && to.localName !== 'form') bad.push(`${state}: ② ${tagOf(el)} form="${t}"가 form이 아닌 ${tagOf(to)}`);
      }
    }
  for (const [to, os] of owners) if (os.length > 1) bad.push(`${state}: ③ ${tagOf(to)}#${to.id}를 aria-owns 둘 이상이 품음(${os.map(tagOf).join('·')})`);
  for (const a of doc.querySelectorAll('a[href^="#"]')) {
    const t = a.getAttribute('href')!.slice(1);
    const n = ids.get(t)?.length ?? 0;
    if (t && n !== 1) bad.push(`${state}: ② a href="#${t}" — 가리키는 요소 ${n}개`);
  }
  return { bad, ids: ids.size, refs, hidden: [...hidden].sort(), shapes: [...shapes].sort(), kit };
}

describe('337차 검사기 스스로 확인(작은 문서)', () => {
  const docOf = (html: string): Document => {
    const d = document.implementation.createHTMLDocument('');
    d.body.innerHTML = html;
    return d;
  };
  it('겹친 id·없는 id·빈 값·위젯 밖 activedescendant·div를 가리키는 label·owns 고리·주인 둘·없는 쪽 안 링크·site-kit 앞 조각을 잡고, 지키는 문서는 통과(숨은 대상은 꼴만)', () => {
    const wrong = look(
      docOf(
        [
          '<div id="a"></div><div id="a"></div>',
          '<div aria-labelledby=" "></div>',
          '<button aria-describedby="nope a2"></button><span id="a2"></span>',
          '<div id="owner" aria-owns="tb"><div id="tb" aria-owns="owner"></div></div>',
          '<div aria-owns="x1"></div><div aria-owns="x1"></div><div id="x1"></div>',
          '<div role="listbox" id="lb" aria-activedescendant="o9"><div role="option" id="o1"></div></div><div id="o9"></div>',
          '<label for="d1">x</label><div id="d1"></div>',
          '<a href="#gone">g</a><div id="language-x"></div>',
          '<span hidden><b id="h1"></b></span><i aria-labelledby="h1"></i>',
        ].join(''),
      ),
      'S',
    );
    expect.soft(wrong.bad).toEqual([
      'S: ① id 「a」이 2개(div·div)',
      'S: (다) 앱 id 「language-x」이 site-kit 앞 조각과 겹침',
      'S: ② div aria-labelledby=""(빈 값)',
      'S: ② button aria-describedby="nope" — 가리키는 요소 0개',
      'S: ③ div aria-owns="owner"가 자기 조상(고리)',
      'S: ③ div aria-activedescendant="o9"가 그 위젯 밖',
      'S: ④ label for="d1"가 레이블 받을 수 없는 div',
      'S: ③ div#x1를 aria-owns 둘 이상이 품음(div·div)',
      'S: ② a href="#gone" — 가리키는 요소 0개',
    ]);
    expect.soft(wrong.hidden).toEqual(['aria-labelledby → hN']);
    const ok = look(docOf('<header aria-owns="t"></header><div id="t"></div><div role="listbox" aria-activedescendant="o1"><div id="o1"></div></div><label for="i1">x</label><input id="i1"><a href="#t">t</a>'), 'S');
    // 가리킴 셋(owns·activedescendant·for — 쪽 안 링크는 따로 봄)
    expect([ok.bad, ok.refs]).toEqual([[], 3]);
  });
});

// ───────────────────────── (나) 실제 앱 ─────────────────────────

/** 해석 워커 대신(같은 해석 함수 — landmarks335 꼴). 검사 워커는 진행 하나를 알리고 붙잡았다가 release로 같은 검사 함수의 쌍·끝을 보낸다 */
class FakeWorker {
  static held: (() => void)[] = [];
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessageerror: ((ev: unknown) => void) | null = null;
  terminated = false;
  readonly check: boolean;
  constructor(_url: unknown, opts?: { name?: string }) {
    this.check = !!opts?.name?.includes('check');
  }
  postMessage(m: { id: number; type: string; name?: string; bytes?: ArrayBuffer; options?: ParseOptions; meshes?: InterferenceMesh[] }): void {
    const say = (data: unknown): void => void (!this.terminated && this.onmessage?.({ data }));
    const later = (f: () => void): void => void setTimeout(f, 0);
    if (this.check) {
      later(() => say({ id: m.id, type: 'progress', done: 1, total: 3 }));
      FakeWorker.held.push(() => {
        const result = findInterference(m.meshes ?? []);
        say({ id: m.id, type: 'pairs', result });
        say({ id: m.id, type: 'done', result });
      });
      return;
    }
    if (m.type === 'parse')
      later(
        () =>
          void parseStepFile(m.name!, m.bytes!, () => {}, m.options).then(
            (result) => {
              packSceneNormals(result.scene);
              say({ id: m.id, type: 'done', result });
            },
            (e: unknown) => say({ id: m.id, type: 'error', message: String(e) }),
          ),
      );
    else if (m.type === 'surfaces') later(() => say({ id: m.id, type: 'surfaces', data: null }));
    else if (m.type === 'props') later(() => say({ id: m.id, type: 'props', results: [], done: 0, total: 0, finished: true, timedOut: 0, ms: 0 }));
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

// ───────────────────────── 돈 상태 표(README 개발 337차) ─────────────────────────

const S = (...x: string[]): string[] => x.sort();
const [KIT, PANEL, BODY, OWNS] = ['aria-controls → language-menu', 'aria-controls → panel', 'aria-controls → panel-body', 'aria-owns → view-tools'] as const;
const [META, UNIT, EYE] = ['aria-describedby → recent-meta-N', 'aria-describedby → section-unit', 'aria-describedby → tree-label-N'] as const;
const [RECENT, ROW, CHIP, SEC] = ['aria-labelledby → recent-title', 'aria-labelledby → tree-label-N', 'aria-labelledby → tree-label-N-n', ['aria-labelledby → section-lbl', 'aria-labelledby → section-pos']] as const;
const HINT = 'aria-describedby → dlg-hint-N';
const tab = (k: string): string => `aria-labelledby → tab-${k}`;
/** 478차: 분해 거리 칸 이름(칸 자신 · 단위 글) — 분해 막대는 문서와 함께 생기고 거리 칸은 끄는 동안만 보여 대상은 숨은 대상 */
const EXP = ['aria-labelledby → explode-num-N', 'aria-labelledby → explode-unit-N'] as const;
/** 문서를 연 뒤(제품 탭 — 나무 줄 이름·눈 설명·×n 칩, 단면 막대의 단위 설명은 뷰어와 함께 생김) */
const TREE = S(KIT, PANEL, BODY, META, UNIT, EYE, RECENT, tab('tree'), ROW, CHIP, OWNS, ...EXP);
/** 단면을 한 번 켠 뒤(끈 뒤에도 숨은 막대의 숫자 칸 이름이 남음 — 대상도 그 막대 안이라 숨은 대상) */
const CUT = S(...TREE, ...SEC);
const other = (k: string, ...more: string[]): string[] => S(KIT, PANEL, BODY, META, UNIT, RECENT, tab(k), OWNS, ...EXP, ...more);

/**
 * 상태 → 가리키는 꼴(알림 글 칸 toast-msg-N은 시간에 따라 사라져 뺌 — 알림 상태는 SHAPES로). 최근 문서 줄(recent-meta)은 숨은 시작 화면 카드에 남는다.
 * 예제 모형에서 닿지 않는 꼴: 의미 PMI 이름 없는 줄 단추(pmi-sem-N — 예제 의미 PMI는 이름이 있거나 면이 없음), 분해 거리 칸 오류(explode-error-N — 끄는 동안만)
 */
const PER: Record<string, string[]> = {
  '시작 화면': S(KIT, PANEL, RECENT, OWNS),
  '시작 화면(최근 문서 둘 — 두 번 그림)': S(KIT, PANEL, META, RECENT, OWNS),
  '언어 목록 열림(site-kit)': S(KIT, PANEL, META, RECENT, OWNS),
  '예제 연 뒤(모형 나무)': TREE,
  '모형 나무 거르기(맞은 줄)': S(...TREE, 'aria-labelledby → tree-label-N-m'),
  '패널 속성': other('props'),
  '패널 PMI': other('pmi', 'aria-labelledby → pmi-pres-title', 'aria-labelledby → pmi-sem-title'),
  '패널 레이어': other('layers'),
  '패널 정보': other('info'),
  '간섭 판(검사 중)': TREE,
  '간섭 판(결과)': TREE,
  '단면(Z)': CUT,
  '단면(X로 바꿈)': CUT,
  '단면(끄고 다시 Y)': CUT,
  '분해': CUT,
  '메뉴(앱 설정)': CUT,
  '메뉴(내보내기)': CUT,
  '대화 상자 표시 설정': S(...CUT, HINT),
  '대화 상자 표시 설정(연 채 또 엶)': S(...CUT, HINT),
  '대화 상자 키 도움말': S(...CUT, 'aria-labelledby → dlg-title'),
  '대화 상자 그림 저장': S(...CUT, HINT),
  '대화 상자 표시 설정(닫고 다시 엶)': S(...CUT, HINT),
  '알림 넷(셋 남음)': CUT,
  '패널 닫힘': CUT,
  '예제 다시 엶(나무·패널 되만들기)': CUT,
};
/** 모든 상태에서 본 가리키는 꼴 23(정적 표의 자리 18 가운데 16자리 — pmiview 206·explodebar 324는 예제에서 닿지 않음). 478차: 25(분해 거리 칸 이름 EXP 둘) */
const SHAPES = S(
  ...CUT,
  ...['props', 'pmi', 'layers', 'info'].map(tab),
  HINT,
  'aria-describedby → toast-msg-N',
  'aria-labelledby → dlg-title',
  'aria-labelledby → pmi-pres-title',
  'aria-labelledby → pmi-sem-title',
  'aria-labelledby → tree-label-N-m',
);
/** 숨은 대상 꼴 13(⑥ — 어김 아님: 닫힌 언어 목록·닫힌 패널·숨은 최근 문서 카드·끈 단면 막대·거르기에 맞음 칸). 478차: 15(숨은 분해 거리 칸 EXP 둘) */
const HIDDEN = S(KIT, PANEL, BODY, META, UNIT, EYE, RECENT, ...SEC, tab('tree'), ROW, 'aria-labelledby → tree-label-N-m', CHIP, ...EXP);

describe('337차 (나) 실제 앱: 상태마다 같은 id 0·가리키는 id마다 요소 하나·activedescendant·owns·label·되만들기·site-kit 겹침', () => {
  let root: HTMLElement;
  let app: StepApp;
  let unlocalize: (() => void) | null = null;
  const saved = { worker: g.Worker, getContext: HTMLCanvasElement.prototype.getContext, rect: Element.prototype.getBoundingClientRect, ro: g.ResizeObserver, mm: g.matchMedia };
  type Inner = {
    panel: { setTab(t: PanelTab): void };
    recentCard: HTMLElement;
    recentList: HTMLElement;
    themeBtn: HTMLButtonElement;
    recentRow(r: RecentEntry, now: number, locale: string): HTMLElement;
  };
  const inner = (): Inner => app as unknown as Inner;

  beforeAll(async () => {
    // ci-guard 5번: 앱이 기다리지 않고 받는 조각을 먼저(landmarks335와 같은 목록)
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
    history.replaceState(null, '', '/');
    root = document.createElement('div');
    root.id = 'app';
    document.body.append(root);
    app = new StepApp(root);
    unlocalize = await installLocalization(root);
    await app.start();
    await settle();
  }, 20_000);

  afterAll(() => {
    FakeWorker.held.splice(0);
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

  it('시작 화면부터 예제 다시 엶까지 상태 스물다섯: 어긴 것 0, 상태마다 닿음, 가리키는 꼴·숨은 대상 꼴 표대로', async () => {
    const bad: string[] = [];
    const reach: string[] = [];
    const per: Record<string, string[]> = {};
    const shapes = new Set<string>();
    const hidden = new Set<string>();
    const table: string[] = [];
    const see = (state: string): void => {
      const s = look(document, state);
      bad.push(...s.bad);
      for (const x of s.shapes) shapes.add(x);
      for (const x of s.hidden) hidden.add(x);
      per[state] = s.shapes.filter((x) => !x.endsWith('toast-msg-N'));
      table.push(`${state}: id ${s.ids}·가리킴 ${s.refs}·숨은 대상 꼴 ${s.hidden.length}·site-kit id ${s.kit}`);
    };
    const step = async (state: string, act: () => unknown, want?: () => string | false | null | undefined): Promise<void> => {
      try {
        await act();
        await settle();
        const miss = want?.();
        if (miss) reach.push(`${state}: ${miss}`);
      } catch (e) {
        reach.push(`${state}: 닿지 못함 — ${String(e)}`);
      }
      see(state);
    };
    const q = (sel: string): HTMLElement | null => document.querySelector<HTMLElement>(sel);
    const shown = (sel: string): string | null => {
      const el = q(sel);
      return !el || el.closest('[hidden]') ? `${sel}가 보이지 않음` : null;
    };
    const one = (): string | null => {
      const n = document.querySelectorAll('dialog').length;
      return n !== 1 ? `대화 상자 ${n}개(하나여야)` : null;
    };

    see('시작 화면');
    // 최근 문서 둘(이름이 같고 크기가 다름 — names313 꼴), 같은 목록을 두 번 그림(⑤ 되만들기 — 줄마다 새 id)
    const now = Date.now();
    const rows = (): void =>
      inner().recentList.replaceChildren(
        inner().recentRow({ id: 'a.stp:2048', name: 'a.stp', size: 2048, time: now - 60_000 }, now, 'ko'),
        inner().recentRow({ id: 'a.stp:5120', name: 'a.stp', size: 5120, time: now - 26 * 3_600_000 }, now, 'ko'),
      );
    await step(
      '시작 화면(최근 문서 둘 — 두 번 그림)',
      () => {
        rows();
        rows();
        inner().recentCard.hidden = false;
      },
      () => document.querySelectorAll('.recent-del[aria-describedby]').length !== 2 && '최근 문서 ✕ 둘이 아님',
    );
    inner().recentCard.hidden = true;
    // site-kit 언어 목록(단추 aria-controls)
    const trigger = q('.language-trigger');
    await step('언어 목록 열림(site-kit)', () => trigger?.click(), () => shown('#language-menu'));
    trigger?.click();
    await settle();

    await step(
      '예제 연 뒤(모형 나무)',
      async () => {
        if (!(await app.openSample())) throw new Error('예제가 열리지 않음');
      },
      () => !q('[role=treeitem]') && '나무 줄 없음',
    );
    // 나무 거르기 — 맞은 줄의 숨은 「거르기에 맞음」 칸(-m)을 줄 이름이 가리킨다
    const filter = (text: string): void => {
      const input = q('.tree-filter') as HTMLInputElement | null;
      if (!input) throw new Error('거르기 칸 없음');
      input.value = text;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    };
    await step('모형 나무 거르기(맞은 줄)', async () => {
      const word = q('[role=treeitem] [id^="tree-label-"]')?.textContent?.match(/[\p{L}\p{N}]+/u)?.[0];
      if (!word) throw new Error('줄 이름 없음');
      filter(word);
      await vi.waitFor(
        () => {
          if (!q('[role=treeitem] [id$="-m"]')) throw new Error('맞은 줄 없음');
        },
        { timeout: 5_000, interval: 20 },
      );
    });
    try {
      filter('');
      await vi.waitFor(
        () => {
          if (q('[role=treeitem] [id$="-m"]')) throw new Error('거르기가 남음');
        },
        { timeout: 5_000, interval: 20 },
      );
    } catch (e) {
      reach.push(`거르기 풀기: ${String(e)}`);
    }
    await settle();

    for (const [tab, name] of [
      ['props', '속성'],
      ['pmi', 'PMI'],
      ['layers', '레이어'],
      ['info', '정보'],
    ] as [PanelTab, string][])
      await step(`패널 ${name}`, () => inner().panel.setTab(tab), () => q(`#tab-${tab}`)?.getAttribute('aria-selected') !== 'true' && `${name} 탭이 고른 탭이 아님`);
    inner().panel.setTab('tree');
    await settle();

    await step('간섭 판(검사 중)', () => app.runInterference(), () => app.doc?.interference?.running !== true && '검사 중이 아님');
    await step(
      '간섭 판(결과)',
      async () => {
        for (const go of FakeWorker.held.splice(0)) go();
        await vi.waitFor(
          () => {
            if (app.doc?.interference?.running !== false) throw new Error('검사 중에 남음');
          },
          { timeout: 5_000, interval: 10 },
        );
      },
      () => !app.doc?.interference?.result && '결과 없음',
    );

    await step('단면(Z)', () => app.setSectionAxis('z'), () => shown('.section-bar'));
    await step('단면(X로 바꿈)', () => app.setSectionAxis('x'), () => shown('.section-bar'));
    await step(
      '단면(끄고 다시 Y)',
      async () => {
        app.setSectionAxis(null);
        await settle();
        app.setSectionAxis('y');
      },
      () => shown('.section-bar'),
    );
    app.setSectionAxis(null);
    await settle();

    await step('분해', () => app.toggleExplode(true), () => shown('.explode-bar'));
    app.toggleExplode(false);
    await settle();

    await step('메뉴(앱 설정)', () => inner().themeBtn.click(), () => !q('.menu[role=menu]') && '메뉴가 열리지 않음');
    closeMenu();
    await settle();
    const exp = [...document.querySelectorAll<HTMLButtonElement>('.toolbar button')].find((b) => b.title.startsWith('내보내기'));
    await step('메뉴(내보내기)', () => exp?.click(), () => !q('.menu[role=menu]') && '내보내기 메뉴가 열리지 않음');
    closeMenu();
    await settle();

    await step('대화 상자 표시 설정', () => app.showDisplaySettings(), one);
    await step('대화 상자 표시 설정(연 채 또 엶)', () => app.showDisplaySettings(), one);
    await step('대화 상자 키 도움말', () => app.showKeyHelp(), () => one() ?? (!q('dialog .key-help') && '키 도움말 표 없음'));
    await step('대화 상자 그림 저장', () => app.showImageDialog(), one);
    await step(
      '대화 상자 표시 설정(닫고 다시 엶)',
      async () => {
        closeDialog();
        await settle();
        app.showDisplaySettings();
      },
      one,
    );
    closeDialog();
    await settle();

    // 알림 넷(한도 셋 — 가장 오래된 것이 밀림): 동작 단추·✕가 저마다 그 알림 글 칸을 설명으로
    await step(
      '알림 넷(셋 남음)',
      () => {
        app.toast('알림 하나', 'info', 60_000);
        app.toast('알림 둘', 'warn', 60_000, { label: '다시 시도', run: () => {} });
        app.toast(['알림', '셋'], 'error', 60_000, { label: '새로 고침', run: () => {} });
        app.toast('알림 넷', 'info', 60_000);
      },
      () => {
        const n = document.querySelectorAll('.toasts .toast').length;
        return n < 2 ? `알림 ${n}개(둘 이상이어야)` : null;
      },
    );
    for (const b of [...document.querySelectorAll<HTMLButtonElement>('.toasts .toast button[aria-label="알림 닫기"]')]) b.click();
    await settle();

    await step('패널 닫힘', () => app.togglePanel(false, false), () => !q('#panel')?.hidden && '패널이 닫히지 않음');
    app.togglePanel(true, false);
    await settle();
    await step(
      '예제 다시 엶(나무·패널 되만들기)',
      async () => {
        if (!(await app.openSample())) throw new Error('예제가 다시 열리지 않음');
      },
      () => !q('[role=treeitem]') && '나무 줄 없음',
    );

    const all = [...shapes].sort();
    const hide = [...hidden].sort();
    expect.soft(reach, reach.join('\n')).toEqual([]);
    expect.soft(per, `${table.join('\n')}\n${JSON.stringify(per)}`).toEqual(PER);
    expect.soft(all, JSON.stringify(all)).toEqual(SHAPES);
    expect.soft(hide, JSON.stringify(hide)).toEqual(HIDDEN);
    expect(bad, `어긴 것 ${bad.length}:\n${bad.join('\n')}\n— 표 —\n${table.join('\n')}`).toEqual([]);
  }, 30_000);
});
