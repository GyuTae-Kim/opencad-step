/**
 * 564차: 투영도의 구멍 표와 꼬리표를 무작위 구멍 판으로 앱과 다른 셈(holecheck.ts — 판의 식에 시선을 쏜다)과 견준다: 표에 있어야 할 구멍 · 없어야 할 구멍, 자리 · 지름 · 깊이의 글, 속성 탭 · 3D 번호와
 * 같은 꼬리표, 글끼리 · 선과의 겹침, 제 구멍을 가리키는지. 씨앗은 형상 · 자리 · 단위의 짝이 고루 나오는 것으로 골랐다(더 많은 씨앗은 고칠 때 따로 돌렸다 — README 564차)
 */
import { expect, it } from 'vitest';
import { compareHoles, type Tally } from '../holecheck';

const SEEDS = [1, 4, 7, 14, 36, 42, 49, 50, 51, 65, 75, 80, 81, 90, 99, 108, 109, 114, 115];

it('무작위 구멍 판: 표 · 꼬리표가 판의 식에서 낸 답과 같고 아무것도 겹치지 않는다', () => {
  const sum: Tally = { models: 0, shown: 0, hidden: 0, unsure: 0, met: 0, near: 0, led: 0, empty: 0 };
  const seen = new Set<string>();
  const bad = SEEDS.flatMap((s) => compareHoles(s, (['third', 'view', 'section', 'first'] as const)[s % 4]!, sum, seen, s % 5 > 0));
  expect(bad).toEqual([]);
  // 견준 수: 정면으로 보여 표에 있는 것 · 없는 것, 뺀 수: 여는 자리 둘레가 4분의 1쯤 보여 문턱에 걸린 것
  expect(sum).toEqual({ models: 19, shown: 116, hidden: 353, unsure: 2, met: 16, near: 88, led: 29, empty: 2 });
  expect([...seen].sort()).toEqual([
    'first', 'inch', 'mm', 'section', 'third', 'view', '같은 형상 여러 번', '거울상', '관통', '기운 자세', '다른 꼴의 원기둥', '막힘', '맞닿은 두 장', '먼 자리', '부품 좌표가 먼 것', '접시 자리', '카운터보어',
  ]);
});
