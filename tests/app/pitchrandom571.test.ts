/**
 * 571차 피치원 · 572차 줄과 격자 무작위 견줌: 만든 쪽의 표(중심 · 지름 · 시작 자리 · 방향 · 수 · 간격 · 구멍 꼴)에서 원과 중심선과 표의 글을 따로 셈해, 저장한 DXF · PDF를 앱 코드가 아닌 읽개로 되읽은 것과 견준다
 * (tests/pitchcheck.ts · latticecheck.ts). 도면의 표와 두 CSV, 제품 탭의 글도 같은 답과 견준다. 무늬마다 하나씩이고, 비스듬한 부품 · 거울 짝 · 먼 자리 · 인치 · 옆면 · 핀과 보스 · 카운터보어 · 나사 · 단면이 섞인다.
 * 여기서는 적은 수만 돌고, 큰 견줌은 차수에서 한 번 따로 돌렸다(README)
 *
 * 591차: 씨앗마다 지나는 코드의 갈래(V8이 세는 토막)를 세어, 앞의 씨앗들이 지나던 갈래를 모두 지나면서 가장 가벼운 것으로 다시 골랐고, 준비(데우기)를 나눠 쓰게 두 파일을 하나로 합쳤다
 */
import { describe, expect, it } from 'vitest';
import { ROWS_NO, ROWS_YES } from '../latticecheck';
import { comparePitch, NO, type PitchHow, type PitchTally, randomPitch, tallyPitch, YES } from '../pitchcheck';

/** 저절로 정한 씨앗(9 + 차례)이 맞지 않거나 무거운 무늬: 피치원 · 줄과 격자 */
const ROUND: Record<string, number> = { '하나 벗어남': 84, 덤: 84, 핀: 95, '보스 구멍': 74, '둘 겹': 59, 반만: 59, '둘 벗어남': 42, '빈 자리 근거 없음': 31, 네모: 74, 셋: 83, '직사각형 근거': 65, 격자: 35, '격자 근거': 85, 벌집: 33, 흔들림: 143 };
const ROWS: Record<string, number> = { 셋뿐: 62, '줄 덤': 65, '줄 다른 규격': 83, '격자 줄': 57, '격자 하나 빠짐': 113, '격자 다른 규격': 73, '격자 벗어남': 84, '격자 덤': 62, '나란한 줄': 65, '엇갈린 줄': 97, '엇갈린 빈 자리': 73, 테두리: 65, ㄱ자: 62, '두 간격': 65, '밀린 두 줄': 65, '핀 줄': 65, '줄과 피치원': 65, '피치원을 지나는 줄': 65, '셋과 딴 하나': 109, '고르지 않은 줄': 83, '흔들린 줄': 83, 마름모: 74, '네 귀와 하나': 83 };

/** 무늬마다 하나씩 만들어 견준다: 어긋난 것, 센 것, 나온 꼴과 그림 */
function run(kinds: readonly string[], seeds: Record<string, number>, rows: boolean): { bad: string[]; sum: PitchTally; seen: Set<string>; hows: PitchHow[] } {
  const sum = tallyPitch();
  const bad: string[] = [];
  const seen = new Set<string>();
  const hows = new Set<PitchHow>();
  kinds.forEach((kind, i) => {
    const seed = seeds[kind] ?? 9 + i;
    const m = randomPitch(seed, kind, rows);
    for (const x of m.what) seen.add(x);
    const how: PitchHow = m.cover ? 'section' : (['view', 'third', 'first'] as const)[i % 3]!;
    hows.add(how);
    bad.push(...comparePitch(m, how, sum, `${kind} ${seed}`, i % 2 === 0));
  });
  return { bad, sum, seen, hows: [...hows].sort() };
}
const FORMS = ['inch', '네모판', '옆면', '원판', '기운 자세', '거울상', '먼 자리', '부품 좌표가 먼 것', '같은 형상 둘', '다른 꼴의 원기둥', '덮개', '핀', '카운터보어', '나사', '접시 자리'];

describe('571 · 572차 피치원과 줄 · 격자 무작위', () => {
  it('피치원: 그은 것 · 적은 것이 만든 쪽의 답과 같고, 아닌 무늬에는 긋지 않는다', () => {
    const { bad, sum, seen, hows } = run([...YES, ...NO], ROUND, false);
    expect(bad).toEqual([]);
    expect(sum).toMatchObject({ models: 22, rounds: 15, none: 14, wrong: 0, pdf: 10, beats: 27, aslant: 18, unlisted: 120 });
    expect([...FORMS, '보스'].filter((x) => !seen.has(x))).toEqual([]);
    expect(hows).toEqual(['first', 'section', 'third', 'view']);
  });

  it('줄 · 격자: 이은 것 · 적은 것이 만든 쪽의 답과 같고, 아닌 무늬는 줄이라 하지 않는다', () => {
    const { bad, sum, seen, hows } = run([...ROWS_YES, ...ROWS_NO], ROWS, true);
    expect(bad).toEqual([]);
    // 줄 · 격자 서른아홉의 이은 토막 240곳과 PDF의 긴 선 24줄. 비스듬히 보여 긋지 않는 줄 117번은 긋지 않았는지만 본다
    expect(sum).toMatchObject({ models: 32, arrays: 39, gaps: 240, plain: 7, wrong: 0, wrongRows: 0, numbered: 257, lineBeats: 24, aslantRows: 117, unlisted: 64 });
    expect([...FORMS, '옆면의 줄'].filter((x) => !seen.has(x))).toEqual([]);
    expect(hows).toEqual(['first', 'section', 'third', 'view']);
  });
});
