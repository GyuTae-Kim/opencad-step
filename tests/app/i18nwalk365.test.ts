// @vitest-environment jsdom
/**
 * 365차(번역층 걷기 — CI·언어 바꾸기 둘 다): 번역층(i18n.ts update)은 부분 나무를 걸을 때 요소마다 긴 SKIP 선택자(28갈래)로 matches를 불렀고,
 * MutationObserver 기록마다 closest(SKIP)·closest('[data-i18n-ui]')로 조상을 두 번 올랐다. 364차 진단: 무게표 1위 latecells229에서 matches(SKIP)
 * 187,241번 약 1.0초(파일의 약 1/4) — 그 82.6%가 갈래마다 맨 오른쪽 칸(건너뛰는 그 칸)이 꼭 가진 표지(태그 이름·[속성]·.class)가 하나도 없는 요소였다(참 0).
 * 고친 꼴: 표지를 SKIP 글에서 뽑아(두 목록이 어긋나지 않게) 표지 없는 요소는 matches(SKIP)를 부르지 않고(앞거르개), 기록마다 조상은 그 앞거르개로 한 번 오른다.
 * (가) SKIP 갈래가 앞거르개의 전제(괄호가 맞음 — 갈래 안 쉼표 0·자손 결합자(빈칸)만·맨 오른쪽 칸에 표지 하나 이상)를 지키고, 앱이 이 시험과 같은 뽑기 꼴을 쓴다
 * (나) 처음 걷기·기록 걷기(더한 마디·바뀐 글)·언어 바꾸기 걷기: 옮긴 글·말풍선·건너뛴 칸이 closest(SKIP)·matches(SKIP) 그대로의 기준과 같고, 표지 없는 요소에 matches(SKIP) 0
 * (다) 앱 글 칸(data-i18n-ui) 안에 더한 마디는 처음 걷기와 같은 꼴로 옮긴다(조상 오르기가 ui를 넘김)
 * ci-guard 5번: 번역층이 기다리지 않고 받는 사전 조각은 beforeAll에서 먼저. 13번: 기다림은 마감 안 vi.waitFor뿐. 18·19번: 파일 끝에 spy·주소·문서 언어를 되돌린다.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { translate } from '../../site/i18n-core.mjs';
import { installLocalization } from '../../src/app/i18n';

const SRC = readFileSync(join(__dirname, '../../src/app/i18n.ts'), 'utf8');
const SKIP = SRC.match(/const SKIP = '([^']*)'/)?.[1] ?? '';
/** 앱 앞거르개와 같은 뽑기 꼴 — 갈래의 맨 오른쪽 칸에서 태그 이름·[속성·.class */
const MARK = /^[a-z][\w-]*|[[.][\w-]+/g;
const MARKS = SKIP.split(',').flatMap((s) => s.trim().split(/\s+/).pop()!.match(MARK) ?? []);
const TAGS = new Set(MARKS.filter((m) => /^[a-z]/.test(m)));
const ATTRS = MARKS.filter((m) => m[0] === '[').map((m) => m.slice(1));
const CLASSES = new Set(MARKS.filter((m) => m[0] === '.').map((m) => m.slice(1)));
/** 표지가 있는 요소(이름 비교는 표준 모드 문서의 선택자 맞춤처럼 그대로 — 앱 앞거르개와 같음) */
const marked = (el: Element): boolean => TAGS.has(el.localName) || ATTRS.some((a) => el.hasAttribute(a)) || [...el.classList].some((c) => CLASSES.has(c));
const nameOf = (el: Element): string => `${el.localName}${el.classList.length ? '.' + [...el.classList].join('.') : ''}`;

const W = '모델 트리';
const cell = (tag: string, attrs = ''): string => `<${tag}${attrs} title="${W}">${W}</${tag}>`;
/** SKIP 갈래마다 그 갈래에 맞는 칸(속에 W 글·W 말풍선) */
const SKIPPED = [
  cell('div', ' data-static-languages'),
  cell('div', ' translate="no"'),
  cell('div', ' data-i18n-skip'),
  `<script type="text/plain">${W}</script>`,
  `<style>/* ${W} */</style>`,
  cell('div', ' contenteditable="true"'),
  cell('div', ' contenteditable'),
  cell('textarea'),
  `<input title="${W}" placeholder="${W}">`,
  cell('code'),
  cell('pre'),
  cell('canvas'),
  `<svg><text>${W}</text></svg>`,
  ...['anno-layer', 'pmi-layer', 'docname', 'doc-name', 'code-list', 'cmd-input', 'file-name', 'tree-name', 'def-cell', 'scene-tabs', 'scene-cap'].map((c) => cell('span', ` class="${c}"`)),
  `<div class="tree"><div>${cell('span', ' class="name"')}</div></div>`,
  `<div class="boot-recent-list"><p>${cell('button')}</p></div>`,
  `<div class="plist">${cell('span', ' class="name"')}</div>`,
  `<div class="group-item">${cell('span', ' class="name"')}</div>`,
  cell('font'),
  `<div translate="no"><input title="${W}"></div>`,
];
/** 표지는 있어도 어느 갈래에도 맞지 않는 칸(옮김) */
const KEPT = [
  `<div class="group-item opt">${cell('span', ' class="name"')}</div>`,
  cell('span', ' class="name"'),
  cell('div', ' contenteditable="false"'),
  cell('div', ' translate="yes"'),
  cell('span', ' class="tree-names"'),
  cell('span', ' class="NAME"'),
  cell('button'),
  `<div class="tree">${cell('span', ' class="label"')}</div>`,
  cell('div', ' class="docname-wrap"'),
];
const ROWS = 150;
const UI = '고른 것: 부품 2개';

type Probe = { el: Element; text?: Text; attr?: string; source: string; kept: boolean };
/** 기준(번역층 밖 — closest·matches 그대로): 글 마디는 어버이부터 SKIP이면 그대로, 말풍선·자리 글은 조상이 SKIP이거나 제가 SKIP이고 글 칸(입력·캔버스 등)이 아니면 그대로 */
function probes(scope: Element): Probe[] {
  const out: Probe[] = [];
  const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
  for (let t = walker.nextNode() as Text | null; t; t = walker.nextNode() as Text | null) {
    const up = t.parentElement!;
    if (t.nodeValue!.trim() && !up.closest('.ui-cell, .plain-cell')) out.push({ el: up, text: t, source: t.nodeValue!, kept: !!up.closest(SKIP) });
  }
  for (const el of scope.querySelectorAll('[title], [placeholder]'))
    for (const attr of ['title', 'placeholder']) {
      const source = el.getAttribute(attr);
      if (source === null) continue;
      const field = el.matches('input, textarea, canvas, [contenteditable]') && !el.closest('[translate="no"], [data-i18n-skip]');
      out.push({ el, attr, source, kept: !!el.parentElement?.closest(SKIP) || (el.matches(SKIP) && !field) });
    }
  return out;
}
const got = (p: Probe): string | null => (p.text ? p.text.nodeValue : p.el.getAttribute(p.attr!));
const differ = (ps: Probe[], lang: string): string[] =>
  ps.filter((p) => got(p) !== (p.kept ? p.source : translate(p.source, lang))).map((p) => `${lang} ${nameOf(p.el)} ${p.attr ?? '글'}: ${got(p)}`);

describe('365차: 번역층 부분 나무 걷기 — 표지 없는 요소는 matches(SKIP)를 부르지 않고 결과는 SKIP 그대로', () => {
  beforeAll(async () => {
    // 번역층이 기다리지 않고 받는 사전 조각을 미리(ci-guard 5번 — JSON이라 곁효과 없음)
    await Promise.all([import('../../site/locales/en.json'), import('../../site/locales/de.json')]);
  });
  afterAll(() => {
    history.replaceState(null, '', '/');
    document.documentElement.lang = 'ko';
  });

  it('(가) SKIP 갈래마다 괄호가 맞고 결합자는 빈칸뿐, 맨 오른쪽 칸에 표지가 하나 이상 — 앱 앞거르개는 이 시험과 같은 뽑기 꼴로 SKIP 글에서 표지를 뽑는다', () => {
    const alts = SKIP.split(',').map((s) => s.trim());
    expect(alts.length).toBe(28);
    const bad = alts.filter((a) => a.split('(').length !== a.split(')').length || /[>+~]/.test(a) || !(a.split(/\s+/).pop()!.match(MARK) ?? []).length);
    expect(bad).toEqual([]);
    expect(new Set(MARKS).size).toBe(26);
    expect(SRC).toContain(".pop()!.match(/^[a-z][\\w-]*|[[.][\\w-]+/g) ?? []");
    // 앞거르개의 이름 비교(대소문자 그대로)는 표준 모드 문서에서 선택자 맞춤과 같다 — 앱 쪽은 doctype, 이 시험 문서도 표준 모드
    expect([/^<!doctype html>/i.test(readFileSync(join(__dirname, '../../index.html'), 'utf8')), document.compatMode]).toEqual([true, 'CSS1Compat']);
  });

  it('(나)(다) 처음 걷기·기록 걷기·언어 바꾸기 걷기 = closest(SKIP) 기준, 표지 없는 요소에 matches(SKIP) 0, 앱 글 칸에 더한 마디는 처음 걷기와 같은 꼴', async () => {
    const root = document.createElement('div');
    const cases = [...SKIPPED, ...KEPT].map((h) => `<section class="case">${h}</section>`).join('');
    const rows = `<div class="row"><span class="cell" title="측정">측정</span></div>`.repeat(ROWS);
    root.innerHTML = `<header class="titlebar"></header><main>${cases}<div class="rows">${rows}</div><div class="ui-cell" data-i18n-ui><span>${UI}</span></div><div class="plain-cell"><span>${UI}</span></div></main>`;
    document.body.append(root);
    const main = root.querySelector('main')!;
    const ps = probes(main);
    // 건너뛸 칸은 갈래마다 하나 이상, 옮길 칸은 보통 줄(글·말풍선)보다 많이
    expect([ps.filter((p) => p.kept).length >= SKIPPED.length, ps.filter((p) => !p.kept).length > ROWS * 2]).toEqual([true, true]);
    const calls: Element[] = [];
    const matches = Element.prototype.matches;
    const spy = vi.spyOn(Element.prototype, 'matches').mockImplementation(function (this: Element, s: string): boolean {
      if (s === SKIP) calls.push(this);
      return matches.call(this, s);
    });
    let dispose = (): void => {};
    try {
      history.replaceState(null, '', '/?lang=en');
      dispose = await installLocalization(root);
      // 처음 걷기
      expect(differ(ps, 'en')).toEqual([]);
      const elements = root.querySelectorAll('*').length;
      expect(calls.filter((el) => !marked(el)).map(nameOf)).toEqual([]);
      expect(calls.length).toBeLessThan(elements / 3);
      // 기록 걷기: 더한 마디(보통 줄·건너뛰는 칸 안·.tree 안 .name 아닌 칸·앱 글 칸 안팎), 바뀐 글(보통 칸·건너뛰는 칸)
      const add = (sel: string, tag: string, text: string): HTMLElement => {
        const el = Object.assign(document.createElement(tag), { textContent: text });
        main.querySelector(sel)!.append(el);
        return el;
      };
      const row = add('.rows .row:last-child', 'span', '측정');
      row.title = '측정';
      const inSkip = add('.docname', 'span', '측정');
      const inTree = add('.tree', 'em', '측정');
      const inUi = add('.ui-cell', 'span', UI);
      const outUi = add('.plain-cell', 'span', UI);
      const plainText = main.querySelector('.rows .cell')!.firstChild as Text;
      plainText.nodeValue = '단면';
      const skipText = main.querySelector('.file-name')!.firstChild as Text;
      skipText.nodeValue = '단면';
      await vi.waitFor(() => expect(row.textContent).toBe(translate('측정', 'en')), { timeout: 5000, interval: 5 });
      const [uiFirst, plainFirst] = [main.querySelector('.ui-cell span')!.textContent, main.querySelector('.plain-cell span')!.textContent];
      expect([row.title, inSkip.textContent, inTree.textContent, plainText.nodeValue, skipText.nodeValue]).toEqual([
        translate('측정', 'en'),
        '측정',
        translate('측정', 'en'),
        translate('단면', 'en'),
        '단면',
      ]);
      expect([inUi.textContent, outUi.textContent, uiFirst !== plainFirst]).toEqual([uiFirst, plainFirst, true]);
      expect(calls.filter((el) => !marked(el)).map(nameOf)).toEqual([]);
      // 언어 바꾸기 걷기
      plainText.nodeValue = '측정';
      skipText.nodeValue = W;
      await vi.waitFor(() => expect(plainText.nodeValue).toBe(translate('측정', 'en')), { timeout: 5000, interval: 5 });
      calls.length = 0;
      (document.querySelector('.language-list [data-language="de"]') as HTMLButtonElement).click();
      await vi.waitFor(() => expect(document.documentElement.lang).toBe('de'), { timeout: 5000, interval: 5 });
      expect(differ(ps, 'de')).toEqual([]);
      expect([row.title, inSkip.textContent, inTree.textContent, inUi.textContent === main.querySelector('.ui-cell span')!.textContent]).toEqual([
        translate('측정', 'de'),
        '측정',
        translate('측정', 'de'),
        true,
      ]);
      expect(calls.filter((el) => !marked(el)).map(nameOf)).toEqual([]);
      expect(calls.length).toBeLessThan(elements / 3);
    } finally {
      spy.mockRestore();
      dispose();
      root.remove();
    }
  });
});
