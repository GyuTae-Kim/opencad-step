// 452차: 소개 글(index.html 정적 소개·사이트 설명 — 사전의 긴 소개 원문 열쇠)의 네 언어 값이
// 같은 글이 부르는 앱 기능 이름을 그 언어 이름표 값 그대로 품는지 셈. 211차가 일본어 이름표
// 「PMI 주석」을 PMI注釈로 맞추고 소개 글의 PMIアノテーション은 남은 일로 넘겼고(README 남은 일 211차 줄),
// 같은 일본어 소개 글의 ワイヤフレーム도 이름표 ワイヤーフレーム와 표기가 달랐다.
// 빈칸은 빼고(중국어 소개 글은 라틴·한자 사이를 늘 띄움) 대소문자는 무시한다(영어 소개 글은 문장 속 소문자·복수).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

type Dict = Record<string, string>;

const INTRO_START = 'STEP(ISO 10303-21, AP203·AP214·AP242) 3D CAD 파일';
const LANGS = ['en', 'ja', 'zh-CN', 'de'] as const;
// 소개 글 한국어 원문이 부르는 앱 이름표 원문(사전 열쇠).
const TERMS = ['모델 트리', '단위', '레이어', '와이어프레임', 'PMI 주석'] as const;
// 독일어 「와이어프레임」 Drahtgittermodell·Drahtgitter는 README 「동의어 — 둠」(같은 말)이라 셈에서 뺀다.
const SKIP = new Set(['de 와이어프레임']);

const DICTS: Record<string, Dict> = Object.fromEntries(
  LANGS.map((c) => [c, JSON.parse(readFileSync(join(__dirname, `../../site/locales/${c}.json`), 'utf8')) as Dict]),
);
const flat = (s: string): string => s.replace(/\s+/g, '').toLowerCase();
const introKey = (d: Dict): string | undefined => Object.keys(d).find((k) => k.startsWith(INTRO_START));

const ROWS: Array<readonly [string, string]> = LANGS.flatMap((c) =>
  TERMS.filter((t) => !SKIP.has(`${c} ${t}`)).map((t) => [c, t] as const),
);

describe('소개 글 낱말 = 앱 이름표 낱말(452차)', () => {
  it('소개 글 원문 열쇠가 네 사전에 하나씩 있고 이름표 원문 다섯을 모두 부른다', () => {
    for (const c of LANGS) {
      const key = introKey(DICTS[c]);
      expect(key, c).toBeDefined();
      for (const t of TERMS) expect(key, `${c} ${t}`).toContain(t);
    }
  });

  it.each(ROWS)('%s 소개 글이 「%s」 이름표 값을 품는다', (c, t) => {
    const d = DICTS[c];
    const label = d[t];
    expect(label, `${c} 이름표 ${t}`).toBeTruthy();
    const intro = d[introKey(d) ?? ''] ?? '';
    expect(flat(intro), `${c} 소개 글 ↔ 이름표 「${label}」`).toContain(flat(label));
  });
});
