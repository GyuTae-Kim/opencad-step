// @vitest-environment jsdom
/**
 * 343차(WCAG 1.3.1 정보와 관계 — 보이는 머리글, 2.4.6 머리글·이름(AA)·2.4.10 마디 머리(AAA — 판단 거리)와 맞물림; NC 332차와 같은 주제 — 재발 막기):
 * 눈에 머리글로 보이는 글(판 머리·묶음 이름·대화 상자 제목)이 화면 낭독기의 머리글 이동(VoiceOver 로터·NVDA H 키)에도 머리글로 드러나는지,
 * 머리글이 아닌 글(단추 글·값 글)이 머리글로 매겨지지 않았는지.
 * - (가) 소스 글: src/app의 머리글 요소 자리(파일마다 — h1 1·h2 7·h3 1 — 491차 패널 묶음 제목 h3 다섯 → h2), `role: 'heading'` 0, `'aria-level'`은 나무 줄(treeview.ts)에만, index.html은 앱 준비 전 안내 h1 하나.
 *   새 머리글 자리를 더하면 이 표와 README 개발 343차 표를 함께 고친다.
 * - (나) 실제 앱(StepApp — jsdom, 실제 코어·가짜 WebGL2, 해석은 가짜 Worker가 같은 해석 함수로 — landmarks335 꼴): 시작 화면·최근 문서 있음·예제 연 뒤·패널 탭 다섯·
 *   패널 닫힘(고른 부품 카드)·단면·분해·격리 띠·측정 띠·펼친 메뉴·대화 상자 셋마다 ① 닿는 머리글 목록(hidden·aria-hidden·inert·닫힌 상자 밖 — 모달이 열렸으면 상자 안만;
 *   요소·역할 모두, 단계·글)을 표(STATES)와 견주고, ② 머리 꼴 칸(class 이름에 head·title·caption·legend·label·brand가 든 칸, b·strong·caption·legend) 가운데 머리글도
 *   아니고 머리글을 품지도 않고 머리글 안도 누르는 칸 안도 줄 안 b도 아니며 KEEP 표에도 없는 것, ③ 누르는 칸 안 머리글·글자 없는 머리글(값 글), ④ 빈 머리글·같은 단계
 *   잇단 같은 글을 센다(어긴 것 목록 전체를 메시지로 — 상태·글·마크업). ⑤ 대화 상자 이름이 머리글을 가리키는지·머리글 글과 같은지는 표(MODALS)에만.
 *   머리 꼴 칸 판정은 표(KINDS)로 고정하고, KEEP 표의 칸이 모두 어느 상태에서 보이는지도 본다(낡은 KEEP 줄이 남지 않게).
 * - 스스로 확인: 작은 문서(굵은 묶음 이름 div·b만 든 묶음 이름·단추 안 머리글·수만 든 머리글·빈 머리글·잇단 같은 머리글·숨은 칸·역할 머리글)로 검사기가 어김을 잡는지.
 * 셈 밖: 코어 안(.viewer-host), site-kit 안(언어 단추·목록·방문 통계 상자). 343차 고친 것 0(시험만). 머리글 단계 뜀(h1 → h3 — 패널 묶음)은
 * 491차에 풀림 — W3C WAI 자습서 Headings(「Skipping heading ranks can be confusing and should be avoided where possible」)대로 패널 묶음 제목을 h2로(꼴은 CSS가 지킴).
 * ci-guard 5번: 앱이 기다리지 않고 받는 조각은 beforeAll에서 먼저. 13번: 기다림은 마감 안 DOM 조용함·조건뿐. 18·19번: 파일 끝에 전역·가짜를 되돌리고
 * 앱 시계는 setupFiles(tests/file-end-timers.ts)가 비운다.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { StepApp } from '../../src/app/app';
import { closeDialog } from '../../src/app/dialog';
import type { PanelTab } from '../../src/app/doc';
import { installLocalization } from '../../src/app/i18n';
import { parseStepFile } from '../../src/app/job';
import { closeMenu } from '../../src/app/menu';
import { packSceneNormals } from '../../src/app/normals';
import type { ParseOptions } from '../../src/app/protocol';
import { fake2d, fakeGL } from './fakeview';
import { fastApp } from './idle';

const ROOT = join(__dirname, '../..');
const read = (f: string): string => readFileSync(join(ROOT, f), 'utf8');

// ───────────────────────── 머리글 검사기 ─────────────────────────

const HEADING = 'h1, h2, h3, h4, h5, h6, [role=heading]';
/** 머리 꼴 class 낱말(이름 안 어디든 — titlebar·dlg-title·vgrid-head·btn-label…) */
const LOOKS = /head|title|caption|legend|label|brand/;
/** 누르는 칸(안의 글은 그 칸의 이름 — 머리글을 두면 이름 속 머리글) */
const CLICK =
  'button, a[href], label, summary, select, [role=button], [role=link], [role=tab], [role=menuitem], [role=menuitemcheckbox], [role=menuitemradio], [role=option], [role=switch], [role=checkbox], [role=radio], [role=treeitem]';
/** 셈 밖: site-kit(언어 단추·언어 목록·방문 통계 상자), 코어 안 */
const OUT_OF_COUNT = '.language-control, #language-menu, #opencad-analytics-choice, .viewer-host';
/** 머리 꼴이어도 머리글이 아닌 것이 맞는 칸(class → 까닭 — README 개발 343차 KEEP 표) */
const KEEP: Record<string, string> = {
  'title-actions': '제목 막대 단추 묶음',
  'drop-title': '끌어 놓기 칸의 할 일 안내 문장(묶음 이름이 아님 — 카드 머리는 바로 위 h2, 판단 거리)',
  'panel-head': '패널 머리 줄 = 탭 줄·닫기 단추(탭 이름이 묶음 이름)',
  'vgrid-head': '가상 표 머리 줄(칸은 role=columnheader)',
  'explode-label': '분해 띠 이름표(띠 묶음 이름은 aria-label)',
  'iso-label': '격리 띠 알림 글(role=status)',
  'mb-value': '측정 띠 값 글(잰 값·고른 부품 이름 — 알림 칸 안)',
};

const tidy = (s: string | null | undefined): string => (s ?? '').replace(/\s+/g, ' ').trim();
/** 이름을 주는 속성만(aria-labelledby → 가리킨 칸 글, 없으면 aria-label) */
function labelOf(el: Element): string {
  const by = el.getAttribute('aria-labelledby');
  if (by) return tidy(by.split(/\s+/).map((id) => el.ownerDocument.getElementById(id)?.textContent ?? '').join(' '));
  return tidy(el.getAttribute('aria-label'));
}
/** 머리글 이름(속성이 없으면 내용) */
const headName = (el: Element): string => labelOf(el) || tidy(el.textContent);
const levelOf = (el: Element): number => (/^h[1-6]$/.test(el.localName) ? Number(el.localName.slice(1)) : Number(el.getAttribute('aria-level')) || 2);
const hiddenEl = (el: Element): boolean => !!el.closest('[hidden], [aria-hidden="true"], [inert], template, script, style, noscript, dialog:not([open])');
const tagOf = (el: Element): string => {
  const cls = [...el.classList].find((c) => LOOKS.test(c)) ?? el.classList.item(0);
  return `${el.localName}${cls ? `.${cls}` : ''}`;
};
/** 머리 꼴 칸 열쇠(class 없는 b·strong은 부모 꼴로) */
const keyOf = (el: Element): string => (/^(b|strong)$/.test(el.localName) && !el.classList.length && el.parentElement ? `${el.localName} ⊂ ${tagOf(el.parentElement)}` : tagOf(el));
const looksLike = (el: Element): boolean => [...el.classList].some((c) => LOOKS.test(c)) || /^(b|strong|caption|legend)$/.test(el.localName);

/** 머리 꼴 칸 판정(차례대로 처음 맞는 것) */
function kindOf(el: Element): string {
  if (el.matches(HEADING)) return '머리글';
  if (el.parentElement?.closest(HEADING)) return '머리글 안';
  if (el.querySelector(HEADING)) return '머리글을 품음';
  if ([...el.classList].some((c) => KEEP[c])) return 'KEEP';
  if (el.closest(CLICK)) return '누르는 칸 안';
  if (/^(b|strong)$/.test(el.localName) && tidy(el.parentElement?.textContent).length > tidy(el.textContent).length) return '줄 안 b';
  return '어김';
}

interface Survey {
  /** ① 닿는 머리글(DOM 차례 — 「hN 「글」」, 역할 머리글은 뒤에 (role)) */
  heads: string[];
  /** 머리 꼴 칸 [열쇠, 판정] */
  kinds: [string, string][];
  /** ⑤ 모달 대화 상자(이름 — 이름 주는 길 · 첫 머리글 글과 같은지), 없으면 null */
  modal: string | null;
  /** ②~④ 어김 */
  bad: string[];
}

/** 한 화면의 머리글과 머리 꼴 칸(모달이 열렸으면 나머지는 inert — 대화 상자 안만) */
function survey(doc: Document): Survey {
  const dlg = [...doc.querySelectorAll('dialog[open]')].filter((d) => !hiddenEl(d.parentElement ?? d)).at(-1) ?? null;
  const scope: Element = dlg ?? doc.body;
  const els = [...scope.querySelectorAll('*')].filter((el) => !hiddenEl(el) && !el.closest(OUT_OF_COUNT));
  const bad: string[] = [];
  const kinds: [string, string][] = [];
  for (const el of els) {
    if (!looksLike(el)) continue;
    const k = kindOf(el);
    kinds.push([keyOf(el), k]);
    if (k === '어김') bad.push(`② 머리 꼴 칸이 머리글 아님: ${keyOf(el)} 「${tidy(el.textContent).slice(0, 40)}」`);
  }
  const hs = els.filter((el) => el.matches(HEADING));
  const heads: string[] = [];
  let prev = '';
  for (const el of hs) {
    const t = headName(el);
    const label = `h${levelOf(el)} 「${t}」`;
    heads.push(`${label}${/^h[1-6]$/.test(el.localName) ? '' : '(role)'}`);
    if (el.closest(CLICK)) bad.push(`③ 누르는 칸 안 머리글: ${label}`);
    if (t && !/\p{L}/u.test(t)) bad.push(`③ 글자 없는 머리글(값 글): ${label}`);
    if (!t) bad.push(`④ 빈 머리글: h${levelOf(el)}`);
    else if (label === prev) bad.push(`④ 잇단 같은 머리글: ${label}`);
    prev = label;
  }
  let modal: string | null = null;
  if (dlg) {
    const by = dlg.getAttribute('aria-labelledby');
    const target = by ? doc.getElementById(by.split(/\s+/)[0] ?? '') : null;
    const name = labelOf(dlg);
    const way = by ? (target?.matches(HEADING) ? 'aria-labelledby → 머리글' : 'aria-labelledby → 머리글 아님') : dlg.hasAttribute('aria-label') ? 'aria-label' : '이름 없음';
    modal = `${name} — ${way}${hs[0] && headName(hs[0]) === name ? ' = 첫 머리글 글' : ' ≠ 첫 머리글 글'}`;
  }
  return { heads, kinds, modal, bad };
}

/** 어긴 것 목록을 한 번에(비어야 통과) */
const none = (bad: string[], table: string): void => expect(bad, `어긴 것 ${bad.length}:\n${bad.join('\n')}\n— 표 —\n${table}`).toEqual([]);

describe('343차 (가) 소스 글: 머리글 요소 자리', () => {
  /** 파일 → 머리글 요소 수(README 개발 343차 표 — h1 1·h2 2·h3 6; 491차 패널 묶음 제목 다섯 h3 → h2라 h1 1·h2 7·h3 1) */
  const SRC: Record<string, string> = {
    'app.ts': 'h1 1 · h2 1 · h3 1',
    'compareview.ts': 'h2 1',
    'dialog.ts': 'h2 1',
    // 557차: 구멍 표 묶음 제목
    'holesview.ts': 'h2 1',
    // 591차: 끼움 표 묶음과 그 안의 갈래(축과 구멍 · 맞댄 구멍) 제목
    // 593차: 두 표의 제목은 나눠 쓰는 틀(findgroup.ts)이, 그 안의 갈래 제목은 저마다
    'fastview.ts': 'h3 1',
    'wrenchview.ts': 'h3 1',
    // 618차: 볼트 종류 줄이기(체결 부품 표 안의 h3)
    'boltlenview.ts': 'h3 1',
    // 619차: 손이 끼일 데(움직여 보기 안의 h3)
    'pinchview.ts': 'h3 1',
    // 620차: 이어 움직이기(움직여 보기 안의 h3)와 그 안의 이음 후보 · 부품마다 가는 만큼 · 점이 그리는 길(h4), 622차: 가까워지는 부품(h4)
    'linkview.ts': 'h3 1 · h4 6',
    'torchview.ts': 'h3 1',
    // 610차: 들어 올릴 때(부피를 기다리는 동안과 다 그린 뒤의 h2는 한 번에 하나)
    // 626차: 호스와 케이블 — 묶음의 이름과 두 끝 · 지나갈 데 · 줄의 값 · 이 줄의 답 · 지름마다의 합
    'gearpane.ts': 'h3 2',
    'oringpane.ts': 'h3 1 · h4 2',
    'hoseview.ts': 'h2 1 · h3 5',
    // 627차: 호스와 케이블의 「움직일 때」
    'hosemoveview.ts': 'h3 1',
    // 628차: 「여러 가닥의 배선」과 그 밑의 여섯(끝의 이름 · 가닥의 표 · 한 가닥 더하기 · 가닥마다 · 토막마다 · 끝마다)
    'wiresview.ts': 'h3 1 · h4 6',
    'liftview.ts': 'h2 2 · h3 4',
    // 614차: 상자에 담기(상자 · 놓는 법 · 팔레트 · 팔레트에 놓기의 h3, 부피를 기다리는 동안의 h2)
    'packview.ts': 'h2 2 · h3 4',
    // 615차: 칠할 넓이(묶음의 h2 — 부피를 기다리는 동안의 것까지, 가릴 데의 h3)
    'coatview.ts': 'h2 2 · h3 1',
    // 616차: 이 부품을 빼려면(묶음의 h2)
    'pullview.ts': 'h2 1',
    // 617차: 전에 만든 부품 찾기(묶음의 h2)
    'madeview.ts': 'h2 1',
    // 612차: 액이 고이는 데(고인 것과 본 자세의 h3)
    'drainview.ts': 'h2 1 · h3 2',
    'findgroup.ts': 'h2 1',
    // 602차: 「굽힌 것」 · 「곧은 관」
    'bendview.ts': 'h3 1',
    // 603차: 「용접일 수 있는 이음」 · 「볼트나 끼움으로 보이는 짝」(한 자리에서 만든다)과 「켠 이음 모두에」
    'weldview.ts': 'h3 2',
    // 604차: 편 부품의 치수 갈래(안쪽 세로 모서리 · 홈 · 얇은 벽 …) — 제품 탭의 h3 아래
    'millview.ts': 'h4 1',
    // 606차: 원판에 앉히기의 묶음(두께 · 재질) — 대화 상자의 h2 아래
    'nestview.ts': 'h3 1',
    // 605차: 편 부품에서 찾은 것의 갈래(얇은 벽 · 좁은 틈, 작은 구멍, 막힌 빈 속) — 제품 탭의 h3 아래
    'printview.ts': 'h4 3',
    'fitsview.ts': 'h3 1',
    'infoview.ts': 'h2 1',
    // 596차: 두께와 구배 묶음과 그 안의 두 목록(얇은 자리 · 두꺼운 자리 / 걸린 면 · 모자란 면) 제목
    'moldview.ts': 'h2 1 · h3 2',
    // 597차: 움직여 보기 묶음과 걸리는 부품의 목록 제목
    'moveview.ts': 'h2 1 · h3 1',
    // 598차: 검사표 묶음(여는 중 · 연 뒤 두 자리)과 후보의 제목
    'inspectview.ts': 'h2 2 · h3 1',
    // 599차: 공차 쌓기 묶음과 그 안의 이어지는 면 · 치수 · 틈 · 몫
    'stackview.ts': 'h2 1 · h3 7',
    'panel.ts': 'h2 1',
    'panelview.ts': 'h2 1',
    'pmiview.ts': 'h2 1',
    'propsview.ts': 'h2 1',
    // 587차: 조립 차례의 목록 제목
    'stepview.ts': 'h2 1',
    // 560차: 단면 성질 묶음 제목
    'sectionview.ts': 'h2 1',
  };
  it('src/app 머리글 요소는 파일마다 표대로, role heading 0, aria-level은 나무 줄에만, index.html은 앱 준비 전 안내 h1 하나', () => {
    const got: Record<string, string> = {};
    const roles: string[] = [];
    const levels: string[] = [];
    for (const f of readdirSync(join(ROOT, 'src/app'))
      .filter((n) => n.endsWith('.ts'))
      .sort()) {
      const src = read(`src/app/${f}`);
      const hs = [...src.matchAll(/h\('(h[1-6])'/g)].map((m) => m[1] ?? '');
      if (hs.length)
        got[f] = [...new Set(hs)]
          .sort()
          .map((t) => `${t} ${hs.filter((x) => x === t).length}`)
          .join(' · ');
      if (/role: 'heading'|'role', 'heading'/.test(src)) roles.push(f);
      if (/'aria-level':/.test(src)) levels.push(f);
    }
    expect({ got, roles, levels }).toEqual({ got: SRC, roles: [], levels: ['treeview.ts'] });
    expect(read('index.html').match(/<h[1-6][\s>]/g)).toEqual(['<h1>']);
  });
});

describe('343차 검사기 스스로 확인(작은 문서)', () => {
  const docOf = (html: string): Document => {
    const d = document.implementation.createHTMLDocument('');
    d.body.innerHTML = html;
    return d;
  };
  it('굵은 묶음 이름 div·b만 든 묶음 이름·단추 안 머리글·수만 든 머리글·빈 머리글·잇단 같은 머리글을 잡고, 숨은 칸은 세지 않으며 지키는 문서는 통과', () => {
    const wrong = survey(
      docOf(
        '<h1>앱</h1><div class="group-title">굵은 묶음</div><div><b>b만 든 묶음</b></div><button type="button"><h3>단추 안 머리글</h3></button><h3>12.5 %</h3><h4></h4>' +
          '<h3>같음</h3><h3>같음</h3><div role="heading" aria-level="3">역할 머리</div><div hidden><div class="x-title">숨음</div><h2>숨은 머리</h2></div><p>줄 <b>안</b> 글</p>' +
          '<section><div class="sec-head"><h2>품음</h2></div></section>',
      ),
    );
    expect([wrong.bad, wrong.heads, wrong.kinds]).toEqual([
      [
        '② 머리 꼴 칸이 머리글 아님: div.group-title 「굵은 묶음」',
        '② 머리 꼴 칸이 머리글 아님: b ⊂ div 「b만 든 묶음」',
        '③ 누르는 칸 안 머리글: h3 「단추 안 머리글」',
        '③ 글자 없는 머리글(값 글): h3 「12.5 %」',
        '④ 빈 머리글: h4',
        '④ 잇단 같은 머리글: h3 「같음」',
      ],
      ['h1 「앱」', 'h3 「단추 안 머리글」', 'h3 「12.5 %」', 'h4 「」', 'h3 「같음」', 'h3 「같음」', 'h3 「역할 머리」(role)', 'h2 「품음」'],
      [
        ['div.group-title', '어김'],
        ['b ⊂ div', '어김'],
        ['b ⊂ p', '줄 안 b'],
        ['div.sec-head', '머리글을 품음'],
      ],
    ]);
    const ok = survey(
      docOf(
        '<header class="titlebar"><h1 class="brand"><b>Open</b> 앱</h1><div class="title-actions"><button type="button"><span class="btn-label">열기</span></button></div></header>' +
          '<main><div class="vgrid-head" role="row"><span role="columnheader">이름</span></div><label><span class="dlg-label">단위</span><select></select></label></main>' +
          '<dialog open aria-label="상자 밖"></dialog>',
      ),
    );
    expect([ok.bad, ok.heads, ok.kinds, ok.modal]).toEqual([[], [], [], '상자 밖 — aria-label ≠ 첫 머리글 글']);
    const page = survey(docOf('<header class="titlebar"><h1 class="brand"><b>Open</b> 앱</h1><div class="title-actions"><button type="button"><span class="btn-label">열기</span></button></div></header><main><div class="vgrid-head" role="row"><span role="columnheader">이름</span></div><label><span class="dlg-label">단위</span><select></select></label></main>'));
    expect([page.bad, page.heads, page.kinds]).toEqual([
      [],
      ['h1 「Open 앱」'],
      [
        ['header.titlebar', '머리글을 품음'],
        ['h1.brand', '머리글'],
        ['b ⊂ h1.brand', '머리글 안'],
        ['div.title-actions', 'KEEP'],
        ['span.btn-label', '누르는 칸 안'],
        ['div.vgrid-head', 'KEEP'],
        ['span.dlg-label', '누르는 칸 안'],
      ],
    ]);
    // 모달: 상자 안만 — aria-labelledby가 머리글을 가리키고 글이 같음
    expect(survey(docOf('<h1>밖</h1><dialog open aria-labelledby="t"><div class="dlg-head"><h2 id="t">상자</h2></div></dialog>')).modal).toBe('상자 — aria-labelledby → 머리글 = 첫 머리글 글');
  });
});

// ───────────────────────── 실제 앱 ─────────────────────────

/** 해석 워커 대신(같은 해석 함수 — landmarks335 꼴) */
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
let fast: ReturnType<typeof fastApp>;
/** 앱이 할 일이 없을 때까지(idle.ts) */
const settle = (): Promise<void> => fast.settle();

// ───────────────────────── 머리글 표(README 개발 343차 — 실제 앱에서 한 번 뽑은 목록) ─────────────────────────

const H1 = 'h1 「OpenCAD STEP 뷰어」';
const TREE = [H1, 'h2 「모델 트리」', 'h2 「부품별 보이기」'];
/** 상태 → 닿는 머리글(패널 묶음 제목은 491차부터 h2 — 단계 뜀 0; 시작 화면 「최근 문서」 h3은 시작 카드 h2 밑; 모달은 상자 안만) */
const STATES: Record<string, string[]> = {
  '시작 화면': [H1, 'h2 「STEP 3D 모델 보기」'],
  '시작 화면(최근 문서 있음)': [H1, 'h2 「STEP 3D 모델 보기」', 'h3 「최근 문서」'],
  '모형 연 화면': TREE,
  '패널 트리': TREE,
  '패널 속성': [H1, 'h2 「속성」', 'h2 「모형 전체 물리 속성」'],
  '패널 PMI': [H1, 'h2 「표현 PMI 3개」', 'h2 「의미 PMI 4개」', 'h2 「저장된 보기 1개」'],
  '패널 레이어': [H1, 'h2 「레이어 3개」'],
  '패널 정보': [H1, 'h2 「문서」', 'h2 「파일 머리」', 'h2 「단위」', 'h2 「통계」', 'h2 「경고」'],
  '패널 닫힘(고른 부품 카드)': [H1],
  '단면': TREE,
  '분해': TREE,
  '격리 띠': TREE,
  '측정 띠': TREE,
  '펼친 메뉴(앱 설정)': TREE,
  '대화 상자 표시 설정': ['h2 「표시 설정」'],
  '대화 상자 키 도움말': ['h2 「키보드로 3D 보기 다루기」'],
  '대화 상자 그림 저장': ['h2 「그림 저장」'],
};
/** 머리 꼴 칸 → 판정(모든 상태 — 머리글을 품음 셋·KEEP 일곱·누르는 칸 안 셋·줄 안 b) */
const KINDS: Record<string, string> = {
  'header.titlebar': '머리글을 품음',
  'h1.brand': '머리글',
  'img.brand-icon': '머리글 안',
  'b ⊂ h1.brand': '머리글 안',
  'div.title-actions': 'KEEP',
  'span.btn-label': '누르는 칸 안',
  'p.drop-title': 'KEEP',
  'div.recent-head': '머리글을 품음',
  'div.panel-head': 'KEEP',
  'div.vgrid-head': 'KEEP',
  'span.dlg-label': '누르는 칸 안',
  'b.mb-value': 'KEEP',
  'b ⊂ span': '줄 안 b',
  'span.explode-label': 'KEEP',
  'span.iso-label': 'KEEP',
  'span.menu-label': '누르는 칸 안',
  'div.dlg-head': '머리글을 품음',
  'h2.dlg-title': '머리글',
};
/** ⑤ 대화 상자 이름(aria-label — 제목 h2와 같은 글; 표 이름은 키 도움말 표가 aria-labelledby로 제목을 가리킴) */
const MODALS = ['표시 설정 — aria-label = 첫 머리글 글', '키보드로 3D 보기 다루기 — aria-label = 첫 머리글 글', '그림 저장 — aria-label = 첫 머리글 글'];

describe('343차 실제 앱: 상태마다 머리글 목록·머리 꼴 칸 판정·②~④ 어김 0·대화 상자 이름', () => {
  let root: HTMLElement;
  let app: StepApp;
  let unlocalize: (() => void) | null = null;
  const saved = { worker: g.Worker, getContext: HTMLCanvasElement.prototype.getContext, rect: Element.prototype.getBoundingClientRect, ro: g.ResizeObserver, mm: g.matchMedia };
  type Inner = { panel: { setTab(t: PanelTab): void }; recentCard: HTMLElement; themeBtn: HTMLButtonElement };
  const inner = (): Inner => app as unknown as Inner;

  beforeAll(async () => {
    fast = fastApp();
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
    fast.restore();
  });

  it('시작 화면·최근 문서·예제·패널 탭 다섯·패널 닫힘·단면·분해·격리·측정·메뉴·대화 상자 셋: 머리글 표대로, 머리 꼴 칸 표대로, ②~④ 어김 0, KEEP 칸 모두 보임', async () => {
    const bad: string[] = [];
    const table: Record<string, string[]> = {};
    const kinds = new Map<string, Set<string>>();
    const modals: string[] = [];
    const look = (state: string): void => {
      const s = survey(document);
      table[state] = s.heads;
      for (const [k, v] of s.kinds) kinds.set(k, (kinds.get(k) ?? new Set<string>()).add(v));
      if (s.modal !== null) modals.push(s.modal);
      bad.push(...s.bad.map((b) => `${state}: ${b}`));
    };
    const shown = (sel: string, state: string): void => {
      const el = root.querySelector<HTMLElement>(sel);
      if (!el || el.closest('[hidden]')) bad.push(`${state}: ${sel}가 보이지 않음 — 그 상태에 닿지 못함`);
    };

    // 시작 화면(문서 없음 — 최근 문서 목록은 jsdom에 저장소가 없어 비어 숨음), 최근 문서가 있으면 보이는 카드
    look('시작 화면');
    inner().recentCard.hidden = false;
    look('시작 화면(최근 문서 있음)');
    inner().recentCard.hidden = true;

    if (!(await app.openSample())) throw new Error('예제가 열리지 않음');
    await settle();
    look('모형 연 화면');

    for (const [tab, name] of [
      ['tree', '트리'],
      ['props', '속성'],
      ['pmi', 'PMI'],
      ['layers', '레이어'],
      ['info', '정보'],
    ] as [PanelTab, string][]) {
      inner().panel.setTab(tab);
      await settle();
      look(`패널 ${name}`);
    }
    inner().panel.setTab('tree');
    await settle();

    // 고른 부품 카드(패널을 닫고 고른 채) — 트리 마지막 줄
    const key = [...root.querySelectorAll<HTMLElement>('[role=treeitem][data-key]')].at(-1)?.dataset.key;
    if (!key) throw new Error('모델 트리 줄 없음');
    app.selectKey(key);
    app.togglePanel(false, false);
    await settle();
    shown('.measure-bar', '패널 닫힘');
    look('패널 닫힘(고른 부품 카드)');
    app.togglePanel(true, false);
    await settle();

    app.setSectionAxis('z');
    await settle();
    shown('.section-bar', '단면');
    look('단면');
    app.setSectionAxis(null);
    await settle();

    app.toggleExplode(true);
    await settle();
    shown('.explode-bar', '분해');
    look('분해');
    app.toggleExplode(false);
    await settle();

    app.selectKey(key);
    app.isolateSelection('hide');
    await settle();
    shown('.iso-bar', '격리 띠');
    look('격리 띠');
    app.unisolate();
    await settle();

    app.toggleMeasure(true);
    await settle();
    shown('.measure-bar', '측정 띠');
    look('측정 띠');
    app.toggleMeasure(false);
    await settle();

    // 펼친 메뉴(앱 설정 — body 바로 밑 떠 있는 목록, 열린 동안만)
    inner().themeBtn.click();
    await settle();
    look('펼친 메뉴(앱 설정)');
    closeMenu();
    await settle();

    // 대화 상자(모달 — 나머지는 inert라 상자 안 머리글만)
    for (const [state, open] of [
      ['대화 상자 표시 설정', () => app.showDisplaySettings()],
      ['대화 상자 키 도움말', () => app.showKeyHelp()],
      ['대화 상자 그림 저장', () => app.showImageDialog()],
    ] as [string, () => void][]) {
      open();
      await settle();
      if (!document.querySelector('dialog[open]')) bad.push(`${state}: 대화 상자가 열리지 않음`);
      look(state);
      closeDialog();
      await settle();
    }

    const kindTable = Object.fromEntries([...kinds].map(([k, v]) => [k, [...v].sort().join(' / ')]));
    // KEEP 표의 칸이 모두 어느 상태에서 보였는지(낡은 KEEP 줄이 남지 않게)
    for (const c of Object.keys(KEEP)) if (!Object.keys(kindTable).some((k) => k.endsWith(`.${c}`) && kindTable[k] === 'KEEP')) bad.push(`KEEP 칸 .${c}가 어느 상태에서도 보이지 않음`);
    none(bad, Object.entries(table).map(([k, v]) => `${k}: ${v.join(' · ')}`).join('\n'));
    expect({ table, kinds: kindTable, modals }).toEqual({ table: STATES, kinds: KINDS, modals: MODALS });
  }, 30_000);
});
