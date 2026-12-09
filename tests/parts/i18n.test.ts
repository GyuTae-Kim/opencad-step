/**
 * 규격 부품 CAD 생성기 쪽의 번역(STEP STL 변환 쪽 tests/convert/i18n.test.ts 꼴): 쪽 HTML(standard-parts/index.html + 빌드가 채우는 치수 표)의 정적 글과
 * 도구 쪽 사이트 정보(site/pages/standard-parts.json), 화면 코드(src/parts)의 글이 네 사전에서 한국어 없이 옮겨진다.
 * - 정적 글은 공용 번역기(localizeHtml — 빌드가 dist/standard-parts/<언어>/index.html을 만드는 것)가 글 마디·속성마다 빈칸을 모은 글을 열쇠로 옮긴다.
 *   치수 칸(수·호칭)은 그대로, 쪽 안 링크(./#id)는 그 쪽 언어 주소 + #id, 앱 뿌리 링크(../)는 앱의 그 언어 주소로 간다.
 * - 앱 뿌리 첫 화면(index.html)의 「도구:」 줄의 「규격 부품 CAD」는 언어 쪽마다 그 언어 도구 주소로 간다.
 * - 휴대폰 폭: 표 칸은 줄바꿈을 막지 않고(nowrap 없음) 넓은 표는 감싼 상자가 가로로 민다.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { localizeHtml } from 'opencad-site-kit/i18n/localization-plugin';
import { OPENCAD_ANALYTICS } from 'opencad-site-kit/presets/opencad';
import { translate } from '../../site/i18n.mjs';
import { partsData } from '../../site/parts.mjs';
import { site } from '../../tools/site.mjs';
import { renderPartsPage } from '../../tools/parts-page.mjs';
import { MADE, NOT_STORED, OPENING } from '../../src/parts/page';

const { JSDOM } = createRequire(import.meta.url)('jsdom');
const LANGS = ['en', 'ja', 'zh-CN', 'de'] as const;
const HANGUL = /[가-힣]/;
const APP = 'https://gyutae-kim.github.io/opencad-step/';
const PATH = 'standard-parts/';
const normalize = (s: string) => s.replace(/\s+/g, ' ').trim();
const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const load = (lang: string): Record<string, string> => JSON.parse(read(`site/locales/${lang}.json`));
const TEMPLATE = read(`${PATH}index.html`);
const HTML = renderPartsPage(TEMPLATE, partsData);
const PAGE = site.pages.find((p) => p.path === PATH)!;

/** body의 한글 글 마디와 번역기가 옮기는 속성 값(script 밖) */
function koreanMessages(html: string): string[] {
  const body = new JSDOM(html).window.document.body;
  body.querySelectorAll('script, [data-static-languages]').forEach((el: Element) => el.remove());
  const out = new Set<string>();
  const walk = body.ownerDocument.createTreeWalker(body, 4 /* SHOW_TEXT */);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const t = normalize(n.nodeValue ?? '');
    if (HANGUL.test(t)) out.add(t);
  }
  body.querySelectorAll('*').forEach((el: Element) => {
    for (const a of ['alt', 'title', 'aria-label', 'placeholder']) {
      const v = el.getAttribute(a);
      if (v && HANGUL.test(v)) out.add(normalize(v));
    }
  });
  return [...out];
}

describe('규격 부품 CAD 쪽 번역', () => {
  const messages = koreanMessages(HTML);
  const own = JSON.parse(read(`site/pages/${PATH.replace('/', '')}.json`));
  const metaTexts = [PAGE.metadata.title, PAGE.metadata.description, PAGE.name, ...JSON.stringify(PAGE.metadata).match(/"(?:[^"\\]|\\.)*"/g)!.map((q) => JSON.parse(q) as string)].filter((t) => HANGUL.test(t));

  it('정적 글 마디·속성(치수 표 머리·출처 포함)과 도구 쪽 사이트 정보는 네 사전의 열쇠다(크기 수를 끼운 소개는 틀 열쇠 {0})', () => {
    expect(messages.length).toBeGreaterThan(80);
    for (const m of ['규격 부품 CAD 생성기', '부품과 크기 고르기', '호칭', '머리 지름 dk', '육각 구멍 맞변 s', '호칭 번호', '축 키 홈 깊이 t1', '표준 길이 l(mm):', '자주 묻는 질문', 'STEP 뷰어 열기'])
      expect(messages).toContain(m);
    const intro = normalize(TEMPLATE.match(/<p class="sp-intro">([\s\S]*?)<\/p>/)![1]!.replace('<!-- standard-parts:count -->', '{0}'));
    const keyOf = (m: string) => (m.includes('크기 94가지') ? intro : m);
    const missing = LANGS.flatMap((l) => [...new Set([...messages, ...metaTexts].map(keyOf))].filter((m) => !load(l)[normalize(m)]).map((m) => `${l}: ${m}`));
    expect(missing).toEqual([]);
    expect(Object.keys(own).sort()).toEqual(['application', 'description', 'title']);
    expect(PAGE.metadata.title).toMatch(/규격 부품 CAD 생성기.*STEP·DXF 무료 다운로드/);
    expect(PAGE.url).toBe(`${APP}${PATH}`);
    // 업계 용어
    expect([translate('육각 구멍붙이 볼트 ISO 4762', 'ja'), translate('육각 구멍붙이 볼트 ISO 4762', 'zh-CN'), translate('육각 구멍붙이 볼트 ISO 4762', 'de')]).toEqual([
      '六角穴付きボルト ISO 4762',
      '内六角圆柱头螺钉 ISO 4762',
      'Zylinderschraube mit Innensechskant ISO 4762',
    ]);
  });

  it('공용 번역기로 옮긴 다른 언어 쪽: 한국어가 남지 않고 치수 칸·줄 id는 그대로, 쪽 안 링크는 그 쪽 언어 주소 + #id, 앱 뿌리 링크는 앱의 그 언어 주소', () => {
    const built = HTML.replace('<!-- site-metadata -->', `<!-- localized-metadata:start -->${site.renderMetadata('ko', PAGE)}<!-- localized-metadata:end -->`);
    const cells = (d: Document) => [...d.querySelectorAll('.sp-table tbody tr')].map((tr) => `${tr.id}:${tr.textContent}`);
    const ko = cells(new JSDOM(built).window.document);
    expect(ko.length).toBe(94);
    for (const l of LANGS) {
      const doc = new JSDOM(localizeHtml(built, l, site, PAGE)).window.document as Document;
      expect(cells(doc), l).toEqual(ko);
      expect([...doc.querySelectorAll('.sp-nav a')].map((a) => a.getAttribute('href')), l).toEqual(['iso4762', 'iso4017', 'iso4032', 'iso7089', 'bearing', 'key'].map((id) => `${PAGE.url}${l}/#${id}`));
      expect([...doc.querySelectorAll('.cv-brand, .sp-viewer-link, footer nav a:first-child')].map((a) => a.getAttribute('href')), l).toEqual([`${APP}${l}/`, `${APP}${l}/`, `${APP}${l}/`]);
      const body = doc.body;
      body.querySelectorAll('script, [data-static-languages]').forEach((el: Element) => el.remove());
      const attrs = [...body.querySelectorAll('[aria-label]')].map((el: Element) => el.getAttribute('aria-label') ?? '');
      const left = [body.textContent ?? '', ...attrs].join('\n').split('\n').filter((line) => HANGUL.test(line));
      expect(left, l).toEqual([]);
      expect(doc.title, l).not.toMatch(HANGUL);
      expect(doc.querySelector('meta[name="description"]')!.getAttribute('content'), l).not.toMatch(HANGUL);
      expect(doc.querySelector('link[rel="canonical"]')!.getAttribute('href'), l).toBe(`${PAGE.url}${l}/`);
      expect(doc.querySelector('script[type="application/ld+json"]')!.textContent, l).not.toMatch(HANGUL);
    }
  });

  it('화면 코드의 상태 글(값을 끼운 것)과 입구의 언어 받기 실패 글은 네 언어로 옮겨져 한국어가 남지 않는다', () => {
    const texts = [MADE('iso4762-m10x30.step'), OPENING('ISO 4762 M10×30'), NOT_STORED, '고른 언어를 받지 못했습니다.'];
    expect(read('src/parts/main.ts')).toContain("'고른 언어를 받지 못했습니다.'");
    const left = LANGS.flatMap((l) => texts.filter((s) => HANGUL.test(translate(s, l))).map((s) => `${l}: ${s}`));
    expect(left).toEqual([]);
    expect(translate(MADE('key-a-8x7x40.dxf'), 'en')).toBe('Created key-a-8x7x40.dxf.');
    // 화면 코드의 한국어 글은 위 넷뿐(STEP 파일 설명 step.ts는 파일 글 — 번역하지 않는다)
    const literals = ['page.ts', 'main.ts', 'svg.ts', 'drawing.ts', 'dxf.ts', 'catalog.ts'].flatMap((f) =>
      read(`src/parts/${f}`)
        .split('\n')
        .filter((line) => !/^\s*(?:\/\/|\*|\/\*)/.test(line))
        .flatMap((line) => [...line.matchAll(/(['`])((?:(?!\1).)*[가-힣](?:(?!\1).)*)\1/g)].map((m) => m[2]!)),
    );
    expect(literals.sort()).toEqual(['${file} 파일을 만들었습니다.', '${name}을(를) STEP 뷰어에서 엽니다.', '고른 언어를 받지 못했습니다.', NOT_STORED].sort());
  });

  it('공용 설정: 쪽 주소가 번역기 주소 규칙과 방문 통계 쪽(「OpenCAD | 규격 부품 CAD」 — 앱 step으로 센다)에 있다', () => {
    expect(OPENCAD_ANALYTICS.apps.step!.pages).toContainEqual({ path: '/opencad-step/standard-parts/', title: `OpenCAD | ${PAGE.name}` });
  });

  it('앱 뿌리 첫 화면의 「도구:」 줄에 「규격 부품 CAD」 — 언어 쪽마다 그 언어 도구 주소로, 글은 네 언어로', () => {
    const html = read('index.html');
    expect(html).toContain('<p>도구: <a href="step-stl-converter/">STEP STL 변환</a> · <a href="standard-parts/">규격 부품 CAD</a></p>');
    const built = html.replace('<!-- site-metadata -->', `<!-- localized-metadata:start -->${site.renderMetadata('ko')}<!-- localized-metadata:end -->`);
    for (const l of ['ko', ...LANGS]) {
      const doc = new JSDOM(localizeHtml(built, l, site)).window.document;
      const link = doc.querySelector(`main a[href*="/${PATH}"]`)!;
      expect(link.getAttribute('href'), l).toBe(`${APP}${PATH}${l === 'ko' ? '' : `${l}/`}`);
      if (l !== 'ko') expect(link.textContent, l).toBe(translate('규격 부품 CAD', l));
    }
  });
});

describe('휴대폰 폭에서 표가 넘치지 않는 CSS', () => {
  const css = read('src/parts/parts.css').replace(/\/\*[\s\S]*?\*\//g, '');
  it('줄바꿈을 막는 nowrap이 없고, 넓은 표는 감싼 상자가 가로로 민다 — 표 칸은 낱말 사이에서만, 글은 끊을 자리 없어도 줄을 바꾼다', () => {
    expect(css).not.toMatch(/white-space:\s*nowrap/);
    expect(css).toMatch(/\.sp-scroll\s*\{[^}]*overflow-x:\s*auto/);
    expect(css).toMatch(/\.sp-main\s*\{[^}]*overflow-wrap:\s*anywhere/);
    expect(css).toMatch(/\.sp-table\s*\{[^}]*overflow-wrap:\s*normal;\s*word-break:\s*keep-all/);
    expect(css).toMatch(/@media \(max-width: 720px\)\s*\{\s*\.sp-tool\s*\{\s*grid-template-columns:\s*minmax\(0, 1fr\)/);
  });
});
