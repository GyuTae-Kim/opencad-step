// @vitest-environment jsdom
/**
 * 448차(README 남은 일 225차 줄 「다시 시도로 받은 뒤 다른 언어 사전을 받지 못하면 같은 글이라 처음부터 「새로 고침」」 — 445차 후보 표 둘째):
 * 받지 못한 조각 알림(dom.ts loadFailed)은 「다시 시도」를 누른 것을 문서 동안 기억해(tried) 그것이 또 받지 못하면 「새로 고침」을 준다(225차 — 브라우저가
 * 실패한 조각 받기를 기억하면 다시 시도로는 받지 못함). 언어 사전은 언어마다 다른 조각인데 알림 글이 하나(「고른 언어를 받지 못했습니다.」)이고 기억 열쇠가
 * 그 글이라, 독일어를 다시 시도로 받은 뒤 일본어를 처음 받지 못해도 「새로 고침」뿐이었다(누르면 쪽을 다시 읽어 연 문서를 잃음).
 * 이제 언어 사전의 기억 열쇠는 언어 코드까지(i18n.ts → main.ts → app.ts fail → dom.ts loadFailed): 같은 언어의 다시 시도가 또 받지 못하면 「새로 고침」(225차),
 * 다른 글(내보내기)은 전과 같다.
 * 앱 전체는 띄우지 않는다: main.ts의 번역층 잇기 화살표와 app.ts fail을 원문에서 잘라 가짜 앱으로 돌리고(loadfail224 꼴), 번역층·알림 길은 실제 i18n.ts·dom.ts.
 * 가짜 사전 받기 실패는 vi.doMock 공장이 던지게(던진 공장은 기억하지 않아 다음 받기에 다시 부른다 — loadfail224), 기억(tried)은 모듈마다라 경우마다 새 모듈.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

const ROOT = join(__dirname, '../..');
const read = (file: string): string => readFileSync(join(ROOT, file), 'utf8');
const CODES = ['de', 'ja', 'zh-CN'] as const;
const LOCALE = (code: string): string => join(ROOT, `site/locales/${code}.json`);
/** 브라우저가 조각을 받지 못할 때의 까닭 글(Chrome 꼴 — 영어, loadfail224와 같음) */
const REASON = 'Failed to fetch dynamically imported module: https://example.test/opencad-step/assets/x-0.js';
const LANG_MSG = '고른 언어를 받지 못했습니다.';
const EXPORT_MSG = '내보내기 기능을 받지 못했습니다.';
const RETRY = '다시 시도';
const RELOAD = '새로 고침';
/** 「retry」 걸음에서 마지막 알림 단추가 다시 시도가 아님(새로 고침은 누르지 않는다) */
const NONE = '(누를 다시 시도 없음)';

const cut = (file: string, re: RegExp, group = 1): string => {
  const m = re.exec(read(file))?.[group];
  if (!m) throw new Error(`${file}에서 찾지 못함: ${re}`);
  return m;
};

/**
 * [이름, 시작 주소, 걸음, 알림마다 단추(+ 누를 다시 시도가 없던 걸음)]
 * 걸음: 「de✗」 언어 메뉴로 그 언어(받지 못함) · 「export✗」 내보내기 조각 받지 못함 · 「retry✓」 마지막 알림의 다시 시도(이번엔 받음) · 「retry✗」 다시 시도(또 받지 못함)
 * 주소가 /de/이면 처음 받기부터 독일어(받지 못함 — 알림 하나로 시작)
 */
const CASES: [string, string, string[], string[]][] = [
  ['메뉴 — 독일어 받지 못함 → 다시 시도로 받음 → 일본어 처음 받지 못함', '/', ['de✗', 'retry✓', 'ja✗'], [RETRY, RETRY]],
  ['메뉴 — 위 뒤 일본어 다시 시도도 받지 못함(225차 — 같은 언어는 새로 고침)', '/', ['de✗', 'retry✓', 'ja✗', 'retry✗'], [RETRY, RETRY, RELOAD]],
  ['메뉴 — 독일어 받지 못함 → 다시 시도도 받지 못함(225차)', '/', ['de✗', 'retry✗'], [RETRY, RELOAD]],
  ['처음 받기 — 독일어 주소 받지 못함 → 다시 시도로 받음 → 메뉴 중국어 처음 받지 못함', '/de/', ['retry✓', 'zh-CN✗'], [RETRY, RETRY]],
  ['처음 받기 — 독일어 주소 받지 못함 → 다시 시도도 받지 못함(225차)', '/de/', ['retry✗'], [RETRY, RELOAD]],
  ['내보내기 글은 전과 같음 — 받지 못함 → 다시 시도도 받지 못함', '/', ['export✗', 'retry✗'], [RETRY, RELOAD]],
  ['글이 다르면 따로 — 내보내기 다시 시도가 또 받지 못한 뒤 독일어 첫 실패', '/', ['export✗', 'retry✗', 'de✗'], [RETRY, RELOAD, RETRY]],
];

afterEach(() => {
  for (const code of CODES) vi.doUnmock(LOCALE(code));
  vi.restoreAllMocks();
  document.body.replaceChildren();
  history.replaceState(null, '', '/');
  document.documentElement.lang = 'ko';
});

describe('448차: 언어 사전 다시 시도의 기억은 언어마다(i18n.ts → main.ts → app.ts fail → dom.ts loadFailed)', () => {
  it.each(CASES)('%s', async (_name, path, steps, want) => {
    vi.resetModules();
    const failing: Record<string, boolean> = {};
    for (const code of CODES) {
      vi.doMock(LOCALE(code), async () => {
        if (failing[code]) throw new TypeError(REASON);
        return vi.importActual(LOCALE(code));
      });
    }
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { loadFailed } = await import('../../src/app/dom');
    const { installLocalization } = await import('../../src/app/i18n');
    const alerts: { msg: string; label: string; run?: () => void }[] = [];
    const failBody = cut('src/app/app.ts', /\n {2}fail\(msg: string, retry: \(\) => unknown(, key\?: string)?\): \(e: unknown\) => undefined \{\n([\s\S]*?)\n {2}\}\n/, 2);
    const failFn = new Function('loadFailed', 'msg', 'retry', 'key', failBody) as (...a: unknown[]) => (e: unknown) => undefined;
    const app = {
      toast(msg: string | string[], _kind?: string, _ms?: number, action?: { label: string; run: () => void }): () => void {
        alerts.push({ msg: String(msg), label: action?.label ?? '', run: action?.run });
        return () => undefined;
      },
      fail(msg: string, retry: () => unknown, key?: string): (e: unknown) => undefined {
        return failFn.call(app, loadFailed, msg, retry, key);
      },
    };
    // main.ts의 번역층 잇기 화살표 그대로(받지 못함은 앱 알림과 「다시 시도」)
    const arrow = cut('src/app/main.ts', /void installLocalization\(root, (\([^)]*\) => app\.fail\([^\n]*?\)\(e\))\);/);
    const wire = new Function('app', `return ${arrow};`)(app) as (e: unknown, retry: () => void) => void;
    history.replaceState(null, '', path);
    const root = document.createElement('div');
    root.innerHTML = '<header class="titlebar"></header><div class="views"><span class="t">파일 열기</span></div>';
    document.body.append(root);
    let code = path.split('/')[1] || 'ko';
    if (code !== 'ko') failing[code] = true;
    const dispose = await installLocalization(root, wire);
    const got: string[] = [];
    const exportFail = (): void => void app.fail(EXPORT_MSG, exportFail)(new TypeError(REASON));
    try {
      for (const step of steps) {
        const before = alerts.length;
        if (step === 'export✗') {
          exportFail();
        } else if (step.startsWith('retry')) {
          const last = alerts.at(-1)!;
          if (last.label !== RETRY) {
            got.push(NONE);
            break;
          }
          const ok = step === 'retry✓';
          failing[code] = !ok;
          last.run!();
          if (ok && last.msg === LANG_MSG) await vi.waitFor(() => expect(document.documentElement.lang).toBe(code), { timeout: 3000 });
          else await vi.waitFor(() => expect(alerts.length).toBeGreaterThan(before), { timeout: 3000 });
        } else {
          code = step.slice(0, -1);
          failing[code] = true;
          (document.querySelector(`.language-list [data-language="${code}"]`) as HTMLButtonElement).click();
          await vi.waitFor(() => expect(alerts.length).toBeGreaterThan(before), { timeout: 3000 });
        }
      }
    } finally {
      dispose();
      root.remove();
    }
    // 알림 글은 둘 가운데 하나(언어 사전·내보내기)
    expect(alerts.filter((a) => a.msg !== LANG_MSG && a.msg !== EXPORT_MSG)).toEqual([]);
    expect([...alerts.map((a) => a.label), ...got]).toEqual(want);
  });
});
