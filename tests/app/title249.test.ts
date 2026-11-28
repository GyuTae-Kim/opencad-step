// @vitest-environment jsdom
/**
 * 249차(WCAG 2.4.2 Page Titled·3.1.1 Language of Page·3.1.2 Language of Parts — 재발 막기):
 * 문서 제목(document.title)은 지금 화면의 목적 — 문서가 없으면 그 언어 쪽 제목(빌드가 쪽마다 넣는 사이트 제목), 문서를 열면 「⁨파일 이름⁩ - 앱 이름」 — 을 지금 화면 언어로,
 * `<html lang>`은 지금 화면 언어로, 언어 메뉴 항목(그 언어로 쓴 이름)은 lang을 단다(README 개발 절 249차 표).
 * 고친 것: 다른 언어 쪽(/en/ 등)에서 열고 앱 안에서 언어를 바꾼 뒤 문서 없이 여는 데 실패하면(showError → updateAll — app.ts `if (!d) document.title = APP_TITLE`)
 * 앱이 연 쪽 언어의 처음 제목을 다시 쓰고, 번역층 제목 감시(i18n.ts)가 원문 대신 그 글을 옮겨(한글 없는 글은 그대로) 같은 제목을 끝없이 다시 썼다(마이크로태스크가 끝나지 않아 탭 멈춤).
 * 이제 감시가 방금 잡은 원문(sourceMessage)으로 지금 언어 값을 쓴다.
 * 실제 앱(StepApp — jsdom)과 실제 번역층을 쪽마다 새로 세운다(APP_TITLE은 app.ts를 값으로 가져올 때의 제목 — 그 쪽 제목을 먼저 넣고 모듈을 새로 받음).
 * 여는 데 실패는 openUrl + 가짜 fetch(HTTP 404), 문서 열기는 app.ts 제목 줄을 잘라 돌린다(뷰어 조각 없이 — 저부하; 줄이 바뀌면 자르기가 실패).
 * 제목 쓰기는 `<title>` 바뀜 기록(쓸 때마다 넣은 글 마디 하나)으로 세고, 끝없이 돌면 그 번역층을 떼어 시험이 멈추지 않게 한다.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isolateText } from '../../src/app/ftext';

// 문서를 열기 시작하면 앱이 뷰어 조각(코어 입구)을 기다리지 않고 받기 시작한다(load — ci-guard 5번). 이 시험은 받기에서 실패해 그 조각을 쓰지 않으므로 비운다(remain248 꼴)
vi.mock('../../src/app/core', () => ({ loadViewerCore: () => new Promise(() => {}), loadCurveTangents: () => new Promise(() => {}) }));

const ROOT = join(__dirname, '../..');
const read = (file: string): string => readFileSync(join(ROOT, file), 'utf8');
const META = JSON.parse(read('site/metadata.json')) as { title: string; siteName: string };
const LANGS = ['en', 'ja', 'zh-CN', 'de'] as const;
type Code = 'ko' | (typeof LANGS)[number];
const CATALOG = Object.fromEntries(LANGS.map((l) => [l, JSON.parse(read(`site/locales/${l}.json`)) as Record<string, string>])) as Record<
  (typeof LANGS)[number],
  Record<string, string>
>;
const say = (code: Code, ko: string): string => (code === 'ko' ? ko : CATALOG[code][ko]!);
/** 그 언어 쪽 제목(문서 없음) */
const pageTitle = (code: Code): string => say(code, META.title);
/** 문서를 연 제목: ⁨파일 이름⁩ - 그 언어 앱 이름 */
const docTitle = (code: Code, name: string): string => `${isolateText(name)} - ${say(code, META.siteName)}`;
/** 언어 메뉴 항목: [언어, lang, 보이는 이름, 접근 이름] — 그 언어로 쓴 이름에 그 언어 lang(site-kit language-menu) */
const MENU = [
  ['ko', 'ko', '한국어', '한국어'],
  ['en', 'en', 'English', 'English'],
  ['ja', 'ja', '日本語', '日本語'],
  ['zh-CN', 'zh-CN', '简体中文', '简体中文'],
  ['de', 'de', 'Deutsch', 'Deutsch'],
];
const WAIT = { timeout: 5000 };
/** 앱이 문서를 열 때 쓰는 제목 줄(app.ts showDoc) */
const TITLE_LINE = /\n\s*(document\.title = `\$\{isolateText\(doc\.name\)\} - OpenCAD STEP 뷰어`;)\n/;

let teardown: (() => void) | null = null;
afterEach(() => {
  teardown?.();
  teardown = null;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.replaceChildren();
  document.head.querySelector('title')?.remove();
  history.replaceState(null, '', '/');
  document.documentElement.lang = 'ko';
});

/** 그 언어 쪽을 연 것처럼(주소·`<html lang>`·`<title>`) 실제 앱과 번역층을 새로 세운다 */
async function page(start: Code) {
  vi.resetModules();
  history.replaceState(null, '', start === 'ko' ? '/' : `/${start}/`);
  document.documentElement.lang = start;
  const title = document.createElement('title');
  title.setAttribute('translate', 'no');
  title.textContent = pageTitle(start);
  document.head.append(title);
  const { StepApp } = await import('../../src/app/app');
  const { installLocalization } = await import('../../src/app/i18n');
  const root = document.createElement('div');
  root.id = 'app';
  document.body.append(root);
  const app = new StepApp(root);
  const dispose = await installLocalization(root);
  let disposed = false;
  const stop = (): void => {
    if (disposed) return;
    disposed = true;
    dispose();
  };
  // 제목 쓰기(넣은 글 마디마다 그 글). 한 걸음에 50번을 넘으면 끝없이 도는 것으로 보고 번역층(제목 감시)을 뗀다
  const writes: string[] = [];
  let from = 0;
  let looped = false;
  const mo = new MutationObserver((rs) => {
    for (const r of rs) for (const n of r.addedNodes) writes.push(n.textContent ?? '');
    if (writes.length - from > 50 && !looped) {
      looped = true;
      stop();
    }
  });
  mo.observe(title, { childList: true, subtree: true, characterData: true });
  teardown = () => {
    mo.disconnect();
    stop();
  };
  const cut = TITLE_LINE.exec(read('src/app/app.ts'))?.[1];
  if (!cut) throw new Error('app.ts에서 문서 제목 줄을 찾지 못함');
  const showTitle = new Function('isolateText', 'doc', cut) as (iso: typeof isolateText, doc: { name: string }) => void;
  /** 한 걸음 뒤 [lang, 제목]이 기대대로이고 감시가 멈췄는지 — 그 걸음의 제목 쓰기 */
  const step = async (run: () => unknown, code: Code, want: string): Promise<string[]> => {
    from = writes.length;
    await run();
    // 관찰 마이크로태스크 비우기(끝없이 돌면 셈 한도에서 이미 끊김 — 한 번만)
    await new Promise((r) => setTimeout(r, 0));
    expect(looped, '제목 감시가 같은 제목을 끝없이 다시 씀').toBe(false);
    await vi.waitFor(() => expect([document.documentElement.lang, document.title]).toEqual([code, want]), WAIT);
    expect(looped).toBe(false);
    return writes.slice(from);
  };
  return {
    /** 언어 메뉴에서 고르기 */
    choose: (code: Code, want: string) =>
      step(() => (document.querySelector(`.language-list [data-language="${code}"]`) as HTMLButtonElement).click(), code, want),
    /** 문서 없이 주소에서 여는 데 실패(HTTP 404 — 오류 알림·시작 화면) */
    fail: (code: Code) => {
      vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 404 })));
      return step(async () => expect(await app.openUrl('files/없는.stp')).toBe(false), code, pageTitle(code));
    },
    /** 문서를 연 제목(앱 줄 그대로) */
    open: (name: string, code: Code) => step(() => showTitle(isolateText, { name }), code, docTitle(code, name)),
    menu: (): string[][] =>
      [...document.querySelectorAll<HTMLButtonElement>('.language-list [role=menuitemradio]')].map((b) => [
        b.dataset.language!,
        b.lang,
        b.textContent!,
        b.getAttribute('aria-label')!,
      ]),
    trigger: (): string | null => document.querySelector('.language-trigger')!.getAttribute('aria-label'),
  };
}

describe('249차: 문서 제목·페이지 언어·언어 메뉴 이름의 lang(실제 앱·번역층)', () => {
  it('한국어 쪽: 처음 제목·lang, 연 문서는 「⁨이름⁩ - 앱 이름」, 연 뒤 바꾼 언어마다 꼬리가 그 언어 사전 값 — 언어 메뉴 항목은 그 언어 이름에 lang', async () => {
    const p = await page('ko');
    expect([document.documentElement.lang, document.title]).toEqual(['ko', META.title]);
    expect(p.menu()).toEqual(MENU);
    expect(p.trigger()).toBe('언어 선택');
    await p.open('블록.stp', 'ko');
    await p.choose('en', docTitle('en', '블록.stp'));
    await p.choose('zh-CN', docTitle('zh-CN', '블록.stp'));
    // 항목 이름은 바꾼 뒤에도 그 언어로 쓴 이름·lang 그대로, 메뉴 단추 이름은 지금 언어
    expect(p.menu()).toEqual(MENU);
    expect(p.trigger()).toBe(say('zh-CN', '언어 선택'));
  });

  it('한국어 쪽에서 언어를 바꾼 뒤: 문서 없이 여는 데 실패해도 그 언어 쪽 제목, 그 뒤 연 문서는 그 언어 꼬리', async () => {
    const p = await page('ko');
    await p.choose('de', pageTitle('de'));
    // 앱이 처음 제목(한국어 원문)을 다시 쓰고 감시가 독일어로 옮김
    expect(await p.fail('de')).toEqual([META.title, pageTitle('de')]);
    await p.open('블록.stp', 'de');
  });

  it('다른 언어 쪽(/en/)에서 열고 바꾼 뒤: 문서 없이 여는 데 실패하면 지금 언어 제목(고치기 전 — 영어 제목을 끝없이 다시 씀), 연 문서·바꾼 언어도 그 언어', async () => {
    const p = await page('en');
    expect([document.documentElement.lang, document.title]).toEqual(['en', pageTitle('en')]);
    await p.choose('ja', pageTitle('ja'));
    // 앱이 연 쪽(영어) 제목을 다시 쓰면 감시가 그 원문으로 일본어 값을 쓰고 멈춤
    expect(await p.fail('ja')).toEqual([pageTitle('en'), pageTitle('ja')]);
    await p.choose('ko', META.title);
    expect(await p.fail('ko')).toEqual([pageTitle('en'), META.title]);
    await p.open('블록.stp', 'ko');
    await p.choose('de', docTitle('de', '블록.stp'));
    expect(p.menu()).toEqual(MENU);
  });

  it('제목·html lang을 쓰는 src 자리는 표 그대로(새 자리면 표에 적어야 통과), 문서 제목 꼬리는 감시가 찾는 사이트 이름', () => {
    const walk = (dir: string): string[] =>
      readdirSync(join(ROOT, dir)).flatMap((n) => (statSync(join(ROOT, dir, n)).isDirectory() ? walk(`${dir}/${n}`) : [`${dir}/${n}`]));
    const files = walk('src').filter((f) => f.endsWith('.ts'));
    const count = (re: RegExp): Record<string, number> =>
      Object.fromEntries(files.map((f) => [f, (read(f).match(re) ?? []).length] as const).filter(([, n]) => n > 0));
    // app.ts 문서 열기(showDoc)·문서 없을 때(updateAll), i18n.ts 언어 바꿈 둘(metadata)·제목 감시 둘
    expect(count(/document\.title\s*=(?!=)/g)).toEqual({ 'src/app/app.ts': 2, 'src/app/i18n.ts': 4 });
    // i18n.ts metadata(처음 세울 때·바꿀 때마다)
    expect(count(/documentElement\.lang\s*=(?!=)/g)).toEqual({ 'src/app/i18n.ts': 1 });
    const app = read('src/app/app.ts');
    expect(app).toMatch(TITLE_LINE);
    expect(app).toContain('const APP_TITLE = document.title;');
    expect(app).toContain('if (!d) document.title = APP_TITLE;');
    // 감시(i18n.ts)는 꼬리가 사이트 이름(metadata.siteName)으로 끝나는 제목만 꼬리째 옮긴다 — 앱 줄의 꼬리와 같아야 함
    expect(META.siteName).toBe('OpenCAD STEP 뷰어');
  });
});
