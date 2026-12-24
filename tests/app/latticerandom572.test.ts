/**
 * 572차 줄 · 격자 무작위 견줌: 만든 쪽의 표(시작 자리 · 방향 · 수 · 간격 · 구멍 꼴)에서 이은 중심선과 표의 글을 따로 셈해, 저장한 DXF · PDF를 앱 코드가 아닌 읽개로 되읽은 것과 견준다(tests/latticecheck.ts · pitchcheck.ts).
 * 두 CSV와 제품 탭의 글도 같은 답과 견준다. 무늬 서른둘(줄 · 격자인 것 스물다섯 — 저마다 하나만 다른 짝이 있다 — 와 아닌 것 일곱)에 비스듬한 부품 · 거울 짝 · 먼 자리 · 인치 · 옆면의 줄 · 핀과 보스 · 카운터보어 · 나사 · 단면이 섞인다.
 * 여기서는 적은 수만 돌고, 큰 견줌은 차수에서 한 번 따로 돌렸다(README)
 */
import { describe, expect, it } from 'vitest';
import { ROWS_NO, ROWS_YES } from '../latticecheck';
import { comparePitch, type PitchHow, randomPitch, tallyPitch } from '../pitchcheck';

/** 저절로 정한 씨앗(9 + 차례)의 부품이 커서 1초 가까이 걸리는 무늬 */
const SEEDS: Record<string, number> = { '격자 줄': 80, '격자 하나 빠짐': 113, '격자 다른 규격': 115, '격자 벗어남': 84, '격자 덤': 117, '나란한 줄': 118, 테두리: 90 };

describe('572차 줄 · 격자 무작위', () => {
  it('무늬마다 하나씩: 이은 것 · 적은 것이 만든 쪽의 답과 같고, 아닌 무늬는 줄이라 하지 않는다', () => {
    const sum = tallyPitch();
    const bad: string[] = [];
    const seen = new Set<string>();
    const hows = new Set<PitchHow>();
    [...ROWS_YES, ...ROWS_NO].forEach((kind, i) => {
      const seed = SEEDS[kind] ?? 9 + i;
      const m = randomPitch(seed, kind, true);
      for (const x of m.what) seen.add(x);
      const how: PitchHow = m.cover ? 'section' : (['view', 'third', 'first'] as const)[i % 3]!;
      hows.add(how);
      bad.push(...comparePitch(m, how, sum, `${kind} ${seed}`, i % 2 === 0));
    });
    expect(bad).toEqual([]);
    // 줄 · 격자 마흔넷의 이은 토막 231곳과 PDF의 긴 선 21줄. 비스듬히 보여 긋지 않는 줄 167번은 긋지 않았는지만 본다
    expect(sum).toMatchObject({ models: 32, arrays: 44, gaps: 231, plain: 7, wrong: 0, wrongRows: 0, numbered: 312, lineBeats: 21, aslantRows: 167, unlisted: 155 });
    expect(['inch', '네모판', '옆면', '옆면의 줄', '원판', '기운 자세', '거울상', '먼 자리', '부품 좌표가 먼 것', '같은 형상 둘', '다른 꼴의 원기둥', '덮개', '핀', '카운터보어', '나사', '접시 자리'].filter((x) => !seen.has(x))).toEqual([]);
    expect([...hows].sort()).toEqual(['first', 'section', 'third', 'view']);
  });
});
