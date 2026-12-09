// @vitest-environment jsdom
/**
 * 위챗 안에서 열기(OpenCAD 유입 ⑤ — 공용 모듈 opencad-site-kit/wechat): 위챗 안 브라우저(MicroMessenger)는 보기는 되지만 저장·내보내기를 막으므로
 * 시작 화면 맨 위에 「··· → 브라우저에서 열기」 띠를 보인다.
 * - 1부 소스 글: 그 모듈을 부르는 자리는 app.ts showWeChat 하나(나눠 받기 — 정적 가져오기는 형뿐)이고, 그 앞에서 위챗 UA·넣은 화면(isFramed)을 걸러 위챗 밖에서는 받지 않는다.
 * - 2부 실제 앱(StepApp — jsdom, 문서는 열지 않음): 위챗 밖이면 띠가 없고 모듈도 받지 않는다(vi.mock 공장이 불린 수), 위챗 UA면 시작 카드 맨 위에 띠(앱 번역층 건너뜀·지금 화면 언어 글·
 *   그 언어 안내 쪽 링크), 화면 언어를 바꾸면 그 언어 띠로 갈아 끼우고, 닫으면 지우고 그 탭에서는 새 앱도 다시 띄우지 않는다.
 * 사용자 에이전트는 이 파일 동안만 navigator.userAgent 게터로 바꾸고 파일 끝에 되돌린다(18번).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { StepApp } from '../../src/app/app';
import { setScreenLanguage } from '../../src/app/display';

/** 공용 모듈을 받은 수(모의 공장이 불린 수 — 이 파일은 위챗 밖 시험 뒤에야 그 모듈을 가져온다) */
const loaded = vi.hoisted(() => ({ n: 0 }));
/** 닫음을 적는 열쇠(site-kit WECHAT_NOTICE_KEY와 같은 글 — 모듈을 먼저 받지 않으려고 글로 둔다, 아래 시험이 견준다) */
const KEY = 'opencad.wechat-notice.closed';
type Kit = typeof import('opencad-site-kit/wechat');
vi.mock('opencad-site-kit/wechat', async (original) => {
  loaded.n++;
  return await original<typeof import('opencad-site-kit/wechat')>();
});

const ROOT = join(__dirname, '../..');
const read = (f: string): string => readFileSync(join(ROOT, f), 'utf8');

// ───────────────────────── 1부 소스 글 ─────────────────────────

describe('위챗 1부 소스 글: 나눠 받는 자리 하나·위챗 밖에서는 받지 않음', () => {
  it('opencad-site-kit/wechat를 부르는 자리는 app.ts showWeChat의 import() 하나(정적 가져오기는 형뿐)이고, 그 앞 줄이 넣은 화면·위챗 밖이면 돌아간다', () => {
    const files = ['src/app/app.ts', 'src/app/main.ts', 'src/convert/main.ts', 'src/parts/main.ts'];
    // 주석 줄은 뺀다
    const uses = files.flatMap((f) => [...read(f).matchAll(/^.*opencad-site-kit\/wechat.*$/gm)].map((m) => m[0].trim()).filter((l) => !/^(?:\*|\/\/|\/\*)/.test(l)).map((l) => `${f}: ${l}`));
    expect(uses).toEqual([
      "src/app/app.ts: import type { WeChatLanguage } from 'opencad-site-kit/wechat';",
      "src/app/app.ts: const m = await import('opencad-site-kit/wechat').catch(() => null);",
    ]);
    expect(read('src/app/app.ts')).toMatch(
      /private async showWeChat\(\): Promise<void> \{\n\s+if \(isFramed\(\) \|\| !\/MicroMessenger\/i\.test\(navigator\.userAgent\)\) return;\n\s+const turn = \+\+this\.wechatSeq;\n\s+const m = await import\('opencad-site-kit\/wechat'\)\.catch\(\(\) => null\);/,
    );
  });
});

// ───────────────────────── 2부 실제 앱 ─────────────────────────

type G = Record<string, unknown>;
const g = globalThis as unknown as G;
const WECHAT_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.50(0x1800322f) NetType/WIFI Language/zh_CN';

describe('위챗 2부 실제 앱: 시작 화면 띠', () => {
  const saved = { ua: Object.getOwnPropertyDescriptor(Navigator.prototype, 'userAgent'), worker: g.Worker, ro: g.ResizeObserver, mm: g.matchMedia };
  let ua = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36';
  const roots: HTMLElement[] = [];

  beforeAll(() => {
    Object.defineProperty(Navigator.prototype, 'userAgent', { configurable: true, get: () => ua });
    g.ResizeObserver = class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    };
    g.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
    // 해석 워커 미리 띄우기(문서를 열지 않으므로 아무것도 하지 않는 워커)
    g.Worker = class {
      onmessage = null;
      onerror = null;
      postMessage(): void {}
      terminate(): void {}
    };
    sessionStorage.removeItem(KEY);
  });

  afterAll(() => {
    for (const r of roots) r.remove();
    if (saved.ua) Object.defineProperty(Navigator.prototype, 'userAgent', saved.ua);
    g.Worker = saved.worker;
    g.ResizeObserver = saved.ro;
    g.matchMedia = saved.mm;
    sessionStorage.removeItem(KEY);
    setScreenLanguage('');
  });

  /** 새 앱을 세워 시작(시작 화면) */
  async function launch(): Promise<{ a: StepApp; r: HTMLElement }> {
    const r = document.createElement('div');
    document.body.append(r);
    roots.push(r);
    const a = new StepApp(r);
    await a.start();
    return { a, r };
  }
  const barOf = (r: HTMLElement): HTMLElement | null => r.querySelector<HTMLElement>('.start-card > .opencad-wechat-notice');
  /** 띠 넣기가 끝나기를(고정 대기 대신 — 앱 안 함수를 한 번 더 불러 끝까지 기다림: 같은 일을 다시 하므로 결과는 같다) */
  const settled = (a: StepApp): Promise<void> => (a as unknown as { showWeChat(): Promise<void> }).showWeChat();

  it('위챗 밖이면 띠가 없고 모듈도 받지 않는다', async () => {
    const { a, r } = await launch();
    await settled(a);
    expect([barOf(r), loaded.n]).toEqual([null, 0]);
    r.remove();
  });

  it('위챗 UA면 시작 카드 맨 위에 띠(앱 번역층 건너뜀·화면 언어 글·그 언어 안내 쪽 링크) — 언어를 바꾸면 그 언어 띠로 갈아 끼운다', async () => {
    ua = WECHAT_UA;
    const { r } = await launch();
    await vi.waitFor(() => expect(barOf(r)).not.toBeNull(), { timeout: 5_000, interval: 10 });
    const { WECHAT_NOTICE_KEY, WECHAT_TEXT, weChatGuideUrl }: Kit = await import('opencad-site-kit/wechat');
    expect(WECHAT_NOTICE_KEY).toBe(KEY);
    const bar = barOf(r)!;
    expect([
      loaded.n,
      r.querySelector('.start-card')!.firstElementChild === bar,
      bar.getAttribute('role'),
      bar.hasAttribute('data-i18n-skip'),
      bar.lang,
      bar.querySelector('p')!.firstChild!.textContent,
      bar.querySelector('a')!.getAttribute('href'),
      r.querySelectorAll('.opencad-wechat-notice').length,
    ]).toEqual([1, true, 'note', true, 'ko', WECHAT_TEXT.ko.message, weChatGuideUrl('ko'), 1]);
    // 화면 언어를 바꾸면(번역층이 languagechange를 알림) 그 언어 띠 하나로
    setScreenLanguage('zh-CN');
    r.dispatchEvent(new CustomEvent('languagechange', { detail: 'zh-CN' }));
    await vi.waitFor(() => expect(barOf(r)?.lang).toBe('zh-CN'), { timeout: 5_000, interval: 10 });
    expect([r.querySelectorAll('.opencad-wechat-notice').length, barOf(r)!.querySelector('p')!.firstChild!.textContent, barOf(r)!.querySelector('a')!.getAttribute('href')]).toEqual([
      1,
      WECHAT_TEXT['zh-CN'].message,
      weChatGuideUrl('zh-CN'),
    ]);
    setScreenLanguage('');
    r.remove();
  });

  it('닫으면 띠를 지우고, 그 탭에서는 새 앱도 다시 띄우지 않는다', async () => {
    ua = WECHAT_UA;
    const { a, r } = await launch();
    await vi.waitFor(() => expect(barOf(r)).not.toBeNull(), { timeout: 5_000, interval: 10 });
    barOf(r)!.querySelector('button')!.click();
    expect([barOf(r), sessionStorage.getItem(KEY)]).toEqual([null, '1']);
    // 닫은 뒤 언어를 바꿔도 다시 생기지 않는다
    r.dispatchEvent(new CustomEvent('languagechange', { detail: 'ko' }));
    const again = await launch();
    await settled(again.a);
    await settled(a);
    expect([barOf(r), barOf(again.r), a.doc]).toEqual([null, null, null]);
  });
});
