// @vitest-environment jsdom
/**
 * 385차: 해석기(작업자 스레드)가 지은 경고·오류 글이 영어·독일어 화면에 한글로 남는지(NC 376·377차 꼴 — 리드가 좁힘).
 * - 해석기는 작업자 스레드에서 글을 지어 화면 언어를 모르므로 uiText를 쓸 수 없다 — 그 글은 번역층이 통째 열쇠·{0} 틀로만 옮긴다
 *   (경고 줄은 src/app/warnparts.ts warningNodes가 까닭 조각마다 따로 감싸 옮긴다).
 * - 셈(README 개발 385차 문단): 378·379·383·384차 퍼즈 셈 도구의 입력 297을 지금 해석기로 열어 나온 서로 다른 한글 글 35(경고 7·앱 예제 글 28)를
 *   실제 화면 길로 네 언어에 옮기니 한글이 남는 것은 예제의 파일 글 칸 둘(레이어 이름 「본체」·부품 설명 — 214차 판단대로 번역하지 않음)뿐.
 *   작업자 쪽 src 한글 리터럴 65를 틀 자리 1·0·빈 글·ABC로 채워 훑으니 닿는 것은 하나: 압축 풀기 오류의 까닭(오류 글)이 빈 글이면
 *   `.trim()`이 「… 있습니다).」만 남겨 틀 「… {0}」이 맞지 않아 통째 한국어로 남았다.
 * - 고침: 네 사전에 통째 열쇠 하나(값 = 그 틀 값에서 끝 자리를 뺀 것). src·한국어 화면은 그대로.
 * - 아래 경고 목록은 셈이 낸 경고 모음(고정) — 목록에 없는 새 경고는 다음 차수 몫.
 */
import { describe, expect, it } from 'vitest';
import { catalogs, translate } from '../../site/i18n.mjs';
import { warningNodes } from '../../src/app/warnparts';

const HANGUL = /[가-힣]/;
const LANGS = ['en', 'de', 'ja', 'zh-CN'] as const;
const CAT = catalogs as unknown as Record<string, Record<string, string>>;
const GZ = '압축을 풀지 못했습니다(파일이 손상되었거나 잘렸을 수 있습니다).';

/** 385차 셈(입력 297)이 낸 해석기 경고 — 서로 다른 글 7 */
const WARNINGS = [
  '읽지 못해 뺀 부분 1곳(형상·선·PMI·색·레이어·속성 — 읽다가 오류가 났거나 좌표가 잘못됨)',
  '읽지 못해 뺀 부분 2곳(형상·선·PMI·색·레이어·속성 — 읽다가 오류가 났거나 좌표가 잘못됨)',
  '읽지 못해 뺀 부분 4곳(형상·선·PMI·색·레이어·속성 — 읽다가 오류가 났거나 좌표가 잘못됨)',
  'PMI 글자(ANNOTATION_TEXT 등) 1개는 그리지 못했다(글이 비었거나 배치가 없음)',
  '삼각화하지 못한 면 1개 / 3개 (곡면 CYLINDRICAL_SURFACE을(를) 읽지 못함(가리키는 개체가 없거나 값이 잘못됨) 1)',
  '삼각화하지 못한 면 1개 / 3개 (한 바퀴 도는 경계 하나로는 닫을 수 없는 면 1)',
  '삼각화하지 못한 면 1개 / 2개 (한 바퀴 도는 경계 하나로는 닫을 수 없는 면 1)',
];

/** 실제 화면 길: warningNodes가 낸 글 조각·감싼 조각을 번역층처럼 하나씩 옮긴다(lang="en" 파일 글 마디 — 날 오류 글 — 는 그대로) */
function shown(w: string, raw: boolean, lang: string): string {
  return warningNodes(w, raw)
    .map((n) => {
      if (typeof n === 'string') return HANGUL.test(n) ? translate(n, lang) : n;
      if (n.getAttribute('lang') === 'en') return n.textContent ?? '';
      return translate(n.textContent ?? '', lang);
    })
    .join('');
}

describe('해석기(작업자 스레드) 글의 번역(385차 — 셈 목록 고정, 목록에 없는 새 경고는 다음 차수 몫)', () => {
  it('셈이 낸 경고 7을 실제 화면 길(warningNodes — 까닭 조각마다)로 네 언어에 옮겨 한글 0', () => {
    const left: string[] = [];
    for (const w of WARNINGS)
      for (const l of LANGS) {
        const out = shown(w, false, l);
        if (HANGUL.test(out)) left.push(`${l} ${JSON.stringify(w)} → ${JSON.stringify(out)}`);
      }
    expect(left, `한글이 남은 글 ${left.length}\n${left.join('\n')}`).toEqual([]);
    expect(shown(WARNINGS[5]!, false, 'en')).toBe('Untriangulated faces 1 / 3 (A face that cannot be enclosed by a single boundary loop 1)');
  });

  it('압축 풀기 오류의 까닭이 빈 글이면(archive.ts `…). ${까닭}`.trim()) 통째 열쇠로 옮김 — 고치기 전 네 언어 모두 한국어', () => {
    const reason = '';
    const text = `${GZ} ${reason}`.trim();
    expect(text).toBe(GZ);
    const left = LANGS.map((l) => [l, shown(text, true, l)] as const).filter(([, out]) => HANGUL.test(out));
    expect(left).toEqual([]);
    expect(shown(text, true, 'en')).toBe('Failed to decompress (the file may be corrupted or truncated).');
    expect(shown(text, true, 'de')).toBe('Fehler beim Extrahieren (Datei möglicherweise beschädigt oder abgeschnitten).');
  });

  it('통째 열쇠의 네 사전 값 = 틀 「… {0}」 값에서 끝 자리를 뺀 것', () => {
    const left: string[] = [];
    for (const l of LANGS) {
      const full = CAT[l]![`${GZ} {0}`]!;
      expect(full.endsWith('{0}')).toBe(true);
      const want = full.slice(0, -'{0}'.length).trimEnd();
      if (CAT[l]![GZ] !== want) left.push(`${l}: ${JSON.stringify(CAT[l]![GZ])} (기대 ${JSON.stringify(want)})`);
    }
    expect(left, left.join('\n')).toEqual([]);
  });
});
