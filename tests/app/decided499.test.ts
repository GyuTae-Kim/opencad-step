/**
 * 499차(README 남은 일 497차 「남음」에서 셋 — 근거로 풂, 가드):
 * ① 296차 「숫자 칸 폭(분해 거리 76 · 단면 위치 60px — 546차 휴대폰 가로 88px, 760px 미만은 60px에서 줄의 남은 폭만큼)이 큰 글에서 값 일부만 보임」 — 풀림, 어김 아님. 근거 WCAG 2.1 Understanding 1.4.4:
 *   「Content satisfies the success criterion if it can be scaled up to 200% using at least one text scaling mechanism」(브라우저 확대 — G142, 491차와 같음),
 *   「truncation is acceptable if the component's full content is available on focus or after user activation」, 실패 F80 「text-based form controls do not resize」.
 *   확대에서는 칸 폭과 글 크기가 같은 px라 함께 커지고(F80 아님), 최소 글꼴 크기 설정의 잘림도 입력 칸이라 초점을 두면 값 전체를 커서로 훑는다.
 *   지키는 것: 두 칸의 폭 · 글 크기가 px(같은 단위 — 한쪽만 상대 단위로 바꾸면 확대 아닌 길에서 둘이 어긋남) · 칸이 <input>(값 전체가 초점에서 닿음).
 * ② 301차 새 판 알림 — 결정(12-11): 새로 고침은 사용자가 고른다(Workbox 「Handling service worker updates」 — 「prompts them to reload」·
 *   「There are no hard and fast rules for whether you should show a reload prompt」) — 알림 단추만 다시 읽고 저절로 다시 읽지 않는다.
 * styles.css · src/app/sectionbar.ts · src/app/explodebar.ts · src/app/app.ts를 소스 글로 읽는다(ci-guard 12번 — 그 줄을 바꾸면 이 시험도).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
const CSS = read('src/app/styles.css');

/** 선택자 하나만 쓴 규칙(미디어 덩이 안 포함)의 선언 값 — 이름마다 차례대로 */
function decls(selector: string, prop: string): string[] {
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const out: string[] = [];
  for (const m of CSS.matchAll(new RegExp(`(?:^|[\\s}])${esc}\\s*\\{([^}]*)\\}`, 'g'))) {
    for (const d of m[1]!.split(';')) {
      const i = d.indexOf(':');
      if (i > 0 && d.slice(0, i).trim() === prop) out.push(d.slice(i + 1).trim());
    }
  }
  return out;
}

// [선택자, 폭(차례대로 — 기본 · 휴대폰), 글 크기, font 줄임, 칸을 만드는 src · 꼴]
const FIELDS: [string, string[], string[], string[], string, RegExp][] = [
  ['.explode-num', ['76px'], ['13px', '16px'], ['inherit'], 'src/app/explodebar.ts', /h\('input', \{\s*type: 'text',\s*class: 'explode-num'/],
  ['.section-num', ['76px', '88px', '60px'], ['16px'], ['inherit'], 'src/app/sectionbar.ts', /h\('input', \{ type: 'number', class: 'section-num'/],
];

describe('499차 ①: 숫자 칸 폭 — 확대(G142)에서 칸과 글이 함께 커짐(어김 아님)', () => {
  it.each(FIELDS)('%s — 폭 %j · 글 크기 %j가 px, 칸은 <input>', (sel, widths, sizes, fonts, file, made) => {
    expect(decls(sel, 'width')).toEqual(widths);
    expect(decls(sel, 'font-size')).toEqual(sizes);
    expect(decls(sel, 'font')).toEqual(fonts);
    for (const v of [...decls(sel, 'width'), ...decls(sel, 'font-size')]) expect(v).toMatch(/^\d+px$/);
    expect(read(file)).toMatch(made);
  });

  it('셈이 헛돌지 않는다 — 없는 선택자 · 없는 속성은 빈 목록', () => {
    expect(decls('.no-such-field', 'width')).toEqual([]);
    expect(decls('.section-num', 'no-such-prop')).toEqual([]);
    expect(decls('.section-num', 'height')).toEqual(['44px']);
  });
});

describe('499차 ②: 새 판 알림 — 새로 고침은 사용자가 고름(결정 12-11)', () => {
  const app = read('src/app/app.ts');
  const start = app.indexOf('void registerServiceWorker(');
  const end = app.indexOf('onVisible: whenVisible', start);
  const call = app.slice(start, end);
  const RUN = "run: () => (sw.controller === was ? apply() : page.reload())";

  it('알림 하나 · 「새로 고침」 단추가 다시 읽기를 쥠', () => {
    expect(start).toBeGreaterThan(0);
    expect(end).toBeGreaterThan(start);
    expect(call).toContain("this.toast('새 버전이 있습니다.', 'info', 60_000, { label: '새로 고침', ");
    expect(call.split(RUN)).toHaveLength(2);
  });

  it('단추 밖에서는 다시 읽지 않음(apply · reload 0)', () => {
    const rest = call.replace(RUN, '');
    expect(rest).not.toMatch(/apply\(\)|reload\(/);
  });
});
