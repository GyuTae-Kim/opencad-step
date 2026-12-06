/**
 * 382차(다국어 — DWG 491·492차 꼴 셈 뒤 재발 막기): 「표준 뷰」 버튼 말풍선은 toolbar.ts가 코어 이름 표(VIEW_KEYS·VIEW_LABELS — 한국어 값)로
 * 「표준 뷰 (1 앞 · 2 뒤 · … · 7 남동 등각)」를 한 번 만들어 둔 글이다. 번역층(i18n.ts)은 이 말풍선을 통째 열쇠로만 옮긴다 — 열쇠가 어긋나면
 * 틀 「표준 뷰 ({0})」로 떨어지고 그 틀은 잡은 값을 옮기지 않아(앱 글 칸 밖) 영어·독일어 화면에 일곱 뷰 이름이 모두 한국어로 남는다(아래 (다) 반례).
 * 382차 셈: 앱이 번역층보다 먼저 서서(main.ts) 말풍선은 늘 한국어 원문 이름으로 만들어지고, 지금 코어 표로 만든 글이 사전 넷의 통 열쇠와 같아 남는 한글 0
 * (메뉴 항목은 열 때 i18n.ts가 갈아 둔 이름 — 뷰 이름 열 개도 사전 넷에 열쇠). 코어를 올려 뷰 이름·키가 바뀌면 이 시험이 먼저 잡는다(사전 열쇠를 함께 고침).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { VIEW_KEYS, VIEW_LABELS } from 'opencad-viewer3d/viewkeys';
import { describe, expect, it } from 'vitest';
import { translate } from '../../site/i18n.mjs';

const ROOT = join(__dirname, '../..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');
const LANGS = ['en', 'de', 'ja', 'zh-CN'];
const HANGUL = /[가-힣]/;
/** toolbar.ts와 같은 꼴로 만든 말풍선 글(키 → 뷰 이름, 가운뎃점으로 이음) */
const viewTitle = (labels: Record<string, string>): string =>
  `표준 뷰 (${Object.entries(VIEW_KEYS)
    .map(([k, v]) => `${k} ${labels[v]}`)
    .join(' · ')})`;

describe('382차: 표준 뷰 말풍선·메뉴의 뷰 이름(코어 VIEW_LABELS)이 영어·독일어·일본어·중국어 화면에 한국어로 남지 않음', () => {
  it('(가) 앱이 번역층보다 먼저 서서 말풍선 글은 늘 한국어 원문 이름으로 만들어진다(main.ts·toolbar.ts 원문)', () => {
    const main = read('src/app/main.ts');
    const start = main.indexOf('void app.start();');
    expect([start > 0, main.indexOf('void installLocalization(') > start]).toEqual([true, true]);
    const toolbar = read('src/app/toolbar.ts');
    expect(toolbar).toContain('.map(([k, v]) => `${k} ${VIEW_LABELS[v]}`)');
    expect(toolbar).toContain(".join(' · ')");
    expect(toolbar.split('`표준 뷰 (${keyHelp})`').length - 1).toBe(2);
  });

  it('(나) 지금 코어 표로 만든 말풍선 글은 사전 넷의 통 열쇠 — 옮긴 글에 한글 0, 뷰 이름 열 개도 저마다 열쇠', () => {
    const title = viewTitle(VIEW_LABELS);
    const keyed = LANGS.filter((lang) => typeof JSON.parse(read(`site/locales/${lang}.json`))[title] === 'string');
    expect(keyed).toEqual(LANGS);
    const left = LANGS.flatMap((lang) =>
      [title, '표준 뷰', ...Object.values(VIEW_LABELS)].map((s) => `${lang} ${s} → ${translate(s, lang)}`).filter((line) => HANGUL.test(line.split(' → ')[1]!)),
    );
    expect(left).toEqual([]);
  });

  it('(다) 반례 — 뷰 이름 하나만 바뀌어도 통 열쇠가 어긋나 틀로 떨어지고 일곱 이름이 모두 한국어로 남는다(이 시험이 지키는 까닭)', () => {
    const drifted = viewTitle({ ...VIEW_LABELS, seIso: '남동 아이소' });
    for (const lang of ['en', 'de']) {
      const out = translate(drifted, lang);
      expect(out).not.toBe(drifted);
      expect(out).toContain('1 앞 · 2 뒤');
    }
  });
});
