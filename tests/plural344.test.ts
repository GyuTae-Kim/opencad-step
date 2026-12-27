/**
 * 344차 (A) 수에 따른 말 꼴 감사(NC 333차와 같은 주제 — 재발 막기). 사용자에게 보이는 글 가운데 수가 드는 글이 그 수에서 말이 맞는지 본다.
 * - 한국어 원문: 수 자리 바로 뒤(사이에 괄호 말 하나까지) 받침에 따라 갈리는 조사(「{0}은」 — 12면 「12은」)는 두 꼴(「은(는)」·「을(를)」·「이(가)」)로 쓴다.
 *   344차: ZIP 압축 방식 알림(src/archive.ts — 방식 번호 2·9·12·14·99 등은 받침이 없어 「는」, AES 갈래 99는 늘 「는」)을 「은(는)」으로
 *   (src 한 줄 · 네 사전 열쇠 둘을 함께 옮김 — 번역 값 그대로). 자리에 이름이 드는 조사(형식 이름 「STL로」·고정 끝 글 「X축과」)는 표에 둔다.
 * - 영어·독일어: 215·221차 i18n-plural215가 세 갈래(1 통째 열쇠·수 끝 값·까닭 목록)로 고정한다. 여기서는 셈 낱말이 붙은 수 틀마다 0·1·2를 넣어
 *   네 언어 모두 한국어가 남지 않고 수가 그대로인지, 1에서 「1 … 복수 낱말」(영어)·2와 같은 낱말(독일어)이 코드가 1을 넣지 않는 틀(NOT_ONE)·
 *   단·복수가 같은 독일어 낱말(SAME_DE)뿐인지 본다(새 수 틀이 어디에도 들지 않거나 표가 낡으면 실패).
 * - 일본어·중국어: 셈 낱말(쌍 → 組·对, 곳 → か所·处 …)이 원문과 맞는지(수에 따라 바뀌는 꼴은 없음).
 * 표는 README 개발 344차 (A). `Intl.PluralRules`로 단·복수 열쇠를 나누는 길은 사용자 결정 거리.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { catalogs, translate } from '../site/i18n.mjs';
import { unpackStep } from '../src/archive';
import { makeZip } from './zipText';

const ROOT = join(__dirname, '..');
const EN = catalogs.en!;
const LANGS = ['en', 'de', 'ja', 'zh-CN'] as const;

/** 수 자리 바로 뒤(사이에 괄호 말 하나까지) 받침에 따라 갈리는 조사 — 두 꼴(「은(는)」)은 조사 뒤에 괄호가 와서 빠진다 */
const PARTICLE = /\{\d+\}(?:\([^)]*\))?(?:은|는|이|가|을|를|와|과|으로|로)(?!\()/;
/** 자리에 이름이 드는 조사(수 자리 아님): 열쇠 → 까닭 */
const NAME_SLOTS: Record<string, string> = {
  '{0}로 내보냈습니다: 메시 {1}개 · 삼각형 {2}개 · 단위 {3}.': '형식 이름(app.ts exportMesh의 stl·obj — 에스티엘·오비제이, 「로」가 맞음)',
  '{0}로 내보냈습니다: 메시 {1}개 · 삼각형 {2}개 · 단위 모름.': '위와 같음(단위를 모를 때)',
};
/** 344차에 「은」 → 「은(는)」으로 옮긴 열쇠(네 사전 모두 — 번역 값 그대로) */
const MOVED = [
  'ZIP 압축 방식 {0}{1}은(는) 지원하지 않습니다(저장·deflate만). 압축을 푼 .stp 파일을 여십시오.',
  'ZIP 압축 방식 {0}(AES 암호)은(는) 지원하지 않습니다(저장·deflate만). 압축을 푼 .stp 파일을 여십시오.',
];

/** src 아래 .ts(저장소 기준 경로, 이름 차례) */
function tsFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir))
    .sort()
    .flatMap((f) => (statSync(join(ROOT, dir, f)).isDirectory() ? tsFiles(`${dir}/${f}`) : f.endsWith('.ts') ? [`${dir}/${f}`] : []));
}
/** 주석을 뺀 소스 글(덩이 주석·줄 주석 — 「https://」처럼 쌍점·따옴표·역빗금 뒤 빗금 둘은 둔다) */
const stripComments = (t: string): string => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');
/** 틀 자리(`${…}`) 닫는 괄호 바로 뒤(사이에 괄호 말 하나까지) 받침 조사 — 두 꼴이면 뒤에 괄호가 와서 빠진다 */
const SRC_PARTICLE = /\}(?:\([^)]*\))?(?:은|는|이|가|을|를|와|과|으로|로)(?=[\s.,·)!?:'"`]|$)/gm;
/** 자리에 이름·고정 끝 글이 드는 src 자리: 「파일 글자리」 → 까닭 */
const SRC_NAME_SLOTS: Record<string, string> = {
  'src/app/app.ts ${format.toUpperCase()}로': '형식 이름 STL·OBJ(위 NAME_SLOTS의 src)',
  'src/app/snap.ts ${a}과': 'a는 「X축」·「Y축」·「Z축」 — 끝 글 「축」(ㄱ받침)이 고정이라 「과」가 맞음',
};

/** 셈 낱말이 붙은 수 자리(215차 COUNTER와 같은 꼴) */
const COUNTER = /\{(\d+)\} ?(개|쌍|곳|줄|번|종|회|바이트)/g;
const templates = Object.keys(EN).filter((k) => /\{\d+\} ?(?:개|쌍|곳|줄|번|종|회|바이트)/.test(k));
const fill = (key: string, n: number): string => key.replace(/\{\d+\}/g, String(n));
/** 코드가 1을 넣지 않는 수 틀(코드 근거는 i18n-plural215 ONE_OK가 소스 글로 고정) — 영어·독일어 모두 */
const NOT_ONE: Record<string, string> = {
  'ZIP 안 STEP 파일 {0}개 가운데 가장 큰 {1}을(를) 열었습니다. 나머지: {2}': '후보가 둘 이상일 때만(archive.ts cands.length > 1)',
  '{0} ({1} 바이트)': '정보 탭의 연 STEP 파일 크기 — 형상 든 파일이라 늘 수백 바이트 넘음',
  '{0}줄 가운데 처음 {1}줄만 보입니다. 더 보거나, 접거나, 위 칸에서 이름으로 거르십시오.': '줄이 잘렸을 때만 — {1}은 TREE_LIMIT 50,000의 배수',
  '고른 것이 많아 형상 {0}개 가운데 {1}개만 담았습니다.': '담은 수 < 고른 수일 때만({0} ≥ 2, {1}은 SEL_MAX_CHARS 1,500자 안의 수)',
  '부품 {0}개의 합계': '자른 부품이 둘 이상일 때만(sectionprops.ts sum — 하나면 그 부품의 값)',
  '이 부품이 모형에 {0}번 놓였습니다': '두 번 이상 놓인 부품의 ×n 칩에만(treeview.ts n > 1)',
  '조립 자리가 많아 {0}개 가운데 앞의 {1}개만 놓았다(같은 하위 조립을 층마다 거듭 쓴 파일일 수 있음)': '한도에서 멈췄을 때만(놓은 수가 만 자리를 넘음)',
  '조립 자리가 많아 {0}개가 넘는 가운데 앞의 {1}개만 놓았다(같은 하위 조립을 층마다 거듭 쓴 파일일 수 있음)': '위와 같음',
  '파일 크기 {0} 바이트': '상태 막대 말풍선의 연 STEP 파일 크기(위 바이트와 같음)',
  '조립 자리 {0}개 가운데 앞의 {1}개만 놓았습니다.': '한도에서 멈췄을 때만(놓은 수가 만 자리를 넘음)',
  '조립 자리가 {0}개를 넘어 앞의 {1}개만 놓았습니다.': '위와 같음',
};
/** 독일어 단·복수가 같은 낱말(1이 들어도 맞음) */
const SAME_DE: Record<string, string> = {
  'PMI {0}개': 'PMI(약어)',
  '레이어 {0}개': 'Layer(der/die Layer)',
  '바디 {0}개': 'Körper(der/die Körper)',
  '표현 PMI {0}개': 'Darstellungs-PMI(약어)',
};
/** 영어 「1 … 복수 낱말」(앞 낱말 하나까지 — 「1 STEP files」·「1 assembly placements」; 단위 ms와 단수 낱말 analysis는 뺌) */
const EN_ONE_PLURAL = /(?:^|[^\d.,])1 (?:[A-Za-z-]+ )?(?!ms\b|analysis\b)[a-z]+s\b/;
/** 독일어: 수 n 바로 뒤 큰 글자 낱말(이름씨) */
const deNouns = (t: string, n: number): string[] => [...t.matchAll(new RegExp(`(?:^|[^\\d.,])${n} ([A-ZÄÖÜ][\\wÄÖÜäöüß-]*)`, 'g'))].map((m) => m[1]!);

/** 셈 낱말 → [일본어, 중국어] 바로 뒤 글(개는 여럿 — 중국어 수 끝 꼴 「警告 {0}」은 빈 글) */
const UNITS: Record<string, [string[], string[]]> = {
  // 562차: 투영도의 선은 일본어에서 「本」으로 센다(見える線 {1} 本)
  개: [['個', '件', '行', '本'], ['个', '条', '项', '行', '']],
  쌍: [['組'], ['对']],
  곳: [['か所'], ['处']],
  // 572차: 늘어선 구멍의 줄은 列(표의 줄은 行 그대로)
  줄: [['行', '列'], ['行']],
  번: [['回'], ['次']],
  종: [['種'], ['种']],
  회: [['回'], ['次']],
  바이트: [['バイト'], ['字节']],
};

describe('344차 (A) 수에 따른 말 꼴 — 한국어 조사·영어·독일어 단복수·일본어·중국어 셈 낱말', () => {
  it('사전: 한국어 원문 수 자리 바로 뒤 받침 조사는 두 꼴이고, 한 꼴로 남은 것은 이름 자리 표뿐이다 — 344차에 옮긴 열쇠 둘은 네 사전에 있다', () => {
    const one = Object.keys(EN).filter((k) => PARTICLE.test(k));
    expect(one, `한 꼴 조사 ${one.length}:\n${one.join('\n')}`).toEqual(Object.keys(NAME_SLOTS));
    for (const code of ['en', 'de', 'ja', 'zh-CN']) {
      const c = catalogs[code]!;
      expect(MOVED.filter((k) => !c[k]).map((k) => `${code}: ${k}`)).toEqual([]);
      expect(Object.keys(c).filter((k) => PARTICLE.test(k)), code).toEqual(Object.keys(NAME_SLOTS));
    }
    // 두 꼴(「{0}을(를)」·「{0}이(가)」·「{0}{1}은(는)」)은 그대로 둔다 — 이 앱 343차까지 9, 344차 +2, 규격 부품 CAD 쪽 상태 글 「{0}을(를) STEP 뷰어에서 엽니다.」 +1
    expect(Object.keys(EN).filter((k) => /\{\d+\}(?:\([^)]*\))?(?:은|는|이|가|을|를|와|과)\(/.test(k)).length).toBe(12);
  });

  it('src: 틀 자리 바로 뒤 한 꼴 받침 조사는 이름·고정 끝 글 자리 표뿐이다(주석 빼고)', () => {
    const files = tsFiles('src');
    expect(files.length).toBeGreaterThan(80);
    const found: string[] = [];
    for (const f of files) {
      const text = stripComments(readFileSync(join(ROOT, f), 'utf8'));
      for (const m of text.matchAll(SRC_PARTICLE)) found.push(`${f} ${text.slice(text.lastIndexOf('${', m.index), m.index + m[0].length)}`);
    }
    expect(found, `한 꼴 조사 ${found.length}:\n${found.join('\n')}`).toEqual(Object.keys(SRC_NAME_SLOTS));
  });

  it('넣어 봄(실제 길 — unpackStep): 지원하지 않는 ZIP 압축 방식 1·2·12·99의 알림이 「은(는)」이고 네 언어로 옮겨져 수·방식 이름이 그대로다', async () => {
    const enc = new TextEncoder();
    const NAMES: Record<number, string> = { 1: '', 2: '', 12: '(BZIP2)', 99: '(AES 암호)' };
    for (const [m, suffix] of Object.entries(NAMES)) {
      const err = await unpackStep(makeZip([{ name: 'a.stp', data: enc.encode('ISO-10303-21;'), method: 0, fakeMethod: Number(m) }])).then(
        () => null,
        (e: Error) => e.message,
      );
      expect(err, m).toBe(`ZIP 압축 방식 ${m}${suffix}은(는) 지원하지 않습니다(저장·deflate만). 압축을 푼 .stp 파일을 여십시오.`);
      const key = m === '99' ? MOVED[1]! : MOVED[0]!;
      for (const code of LANGS) {
        const want = catalogs[code]![key]!.replace('{0}', m).replace('{1}', m === '99' ? '' : suffix);
        expect(translate(err!, code), `${code}: ${m}`).toBe(want);
      }
    }
  });

  it('넣어 봄(사전 판정): 셈 낱말이 붙은 수 틀마다 0·1·2를 넣으면 네 언어 모두 한국어가 남지 않고 수가 그대로다', () => {
    expect(templates.length).toBeGreaterThanOrEqual(50);
    const bad: string[] = [];
    for (const key of templates)
      for (const n of [0, 1, 2])
        for (const code of LANGS) {
          const t = translate(fill(key, n), code);
          if (/[가-힣]/.test(t) || !t.includes(String(n))) bad.push(`${code} ${n}: ${key} → ${t}`);
        }
    expect(bad).toEqual([]);
  });

  it('넣어 봄(사전 판정): 1에서 영어 「1 … 복수 낱말」·독일어 2와 같은 이름씨는 코드가 1을 넣지 않는 틀·독일어 단복수 같은 낱말뿐이다(나머지는 1 통째 열쇠·수 끝 값)', () => {
    const en = templates.filter((k) => EN_ONE_PLURAL.test(translate(fill(k, 1), 'en')));
    expect(en.sort()).toEqual(Object.keys(NOT_ONE).sort());
    const de = templates.filter((k) => {
      const two = new Set(deNouns(translate(fill(k, 2), 'de'), 2));
      return deNouns(translate(fill(k, 1), 'de'), 1).some((w) => two.has(w));
    });
    expect(de.sort()).toEqual([...Object.keys(NOT_ONE), ...Object.keys(SAME_DE)].sort());
    // 손셈: 1 통째 열쇠가 1에서 단수 꼴을 고른다(여러 개 고르기 이름표 「부품 N개 · 바디 N개」·나무 줄 말풍선 — 번역층이 「 · 」 조각마다 찾음)
    expect(['부품 1개 · 바디 1개', '부품 2개 · 바디 1개', '형상 1개 · 선 형상 1개'].flatMap((ko) => ['en', 'de'].map((c) => translate(ko, c)))).toEqual([
      '1 part · 1 body',
      '1 Teil · 1 Körper',
      '2 parts · 1 body',
      '2 Teile · 1 Körper',
      'Geometry: 1 · 1 line shape',
      'Geometrien: 1 · 1 Liniengeometrie',
    ]);
  });

  it('일본어·중국어: 셈 낱말이 붙은 수 자리 뒤 글이 원문 셈 낱말과 맞는다(개 → 個·件·行·本 / 个·条·项·行·수 끝, 쌍 → 組 / 对 …)', () => {
    const bad: string[] = [];
    let slots = 0;
    for (const key of templates)
      for (const m of key.matchAll(COUNTER)) {
        slots++;
        const [ja, zh] = UNITS[m[2]!]!;
        for (const [code, allowed] of [['ja', ja], ['zh-CN', zh]] as const) {
          const v = catalogs[code]![key]!;
          const at = v.indexOf(`{${m[1]}}`);
          const after = at < 0 ? null : v.slice(at + m[1]!.length + 2).replace(/^ /, '');
          const ok = after !== null && allowed.some((u) => (u ? after.startsWith(u) : !/^[\p{L}]/u.test(after)));
          if (!ok) bad.push(`${code} ${m[2]}: ${key} → ${v}`);
        }
      }
    expect(slots).toBeGreaterThanOrEqual(65);
    expect(bad).toEqual([]);
  });
});
