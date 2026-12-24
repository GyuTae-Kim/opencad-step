/**
 * 571차 피치원 무작위 견줌: 만든 쪽의 표(중심 · 지름 · 수 · 시작 각 · 구멍 꼴)에서 원과 짧은 중심선을 따로 셈해, 저장한 DXF · PDF를 앱 코드가 아닌 읽개로 되읽은 선과 견준다(tests/pitchcheck.ts).
 * 도면의 표와 두 CSV도 같은 답과 견준다. 무늬 스물둘(피치원인 것 열 · 아닌 것 열둘)과 비스듬한 부품 · 거울 짝 · 먼 자리 · 인치 · 옆면 · 핀과 보스 · 카운터보어 · 나사 · 반만 남은 단면이 섞인다.
 * 여기서는 적은 수만 돌고, 큰 견줌은 차수에서 한 번 따로 돌렸다(README)
 */
import { describe, expect, it } from 'vitest';
import { comparePitch, NO, type PitchHow, randomPitch, tallyPitch, YES } from '../pitchcheck';

/** 저절로 정한 씨앗(9 + 차례)이 맞지 않거나 무거운 무늬: 원판은 테두리가 근거라 근거 없는 무늬를 놓을 수 없다 */
const SEEDS: Record<string, number> = { '둘 겹': 47, '빈 자리 근거 없음': 31, '둘 벗어남': 42, '격자 근거': 34, 벌집: 33, 격자: 35 };

describe('571차 피치원 무작위', () => {
  it('무늬마다 하나씩: 그은 것 · 적은 것이 만든 쪽의 답과 같고, 아닌 무늬에는 긋지 않는다', () => {
    const sum = tallyPitch();
    const bad: string[] = [];
    const seen = new Set<string>();
    const hows = new Set<PitchHow>();
    [...YES, ...NO].forEach((kind, i) => {
      const seed = SEEDS[kind] ?? 9 + i;
      const m = randomPitch(seed, kind);
      for (const x of m.what) seen.add(x);
      const how: PitchHow = m.cover ? 'section' : (['view', 'third', 'first'] as const)[i % 3]!;
      hows.add(how);
      bad.push(...comparePitch(m, how, sum, `${kind} ${seed}`, i % 2 === 0));
    });
    expect(bad).toEqual([]);
    expect(sum).toMatchObject({ models: 22, rounds: 18, none: 14, wrong: 0, pdf: 11, beats: 36, aslant: 40, unlisted: 153 });
    expect(['inch', '네모판', '옆면', '원판', '기운 자세', '거울상', '먼 자리', '부품 좌표가 먼 것', '같은 형상 둘', '다른 꼴의 원기둥', '덮개', '보스', '핀', '카운터보어', '나사', '접시 자리'].filter((x) => !seen.has(x))).toEqual([]);
    expect([...hows].sort()).toEqual(['first', 'section', 'third', 'view']);
  });
});
