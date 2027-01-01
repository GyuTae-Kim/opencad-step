/**
 * 616차: 고른 부품을 빼는 차례(pullout.ts · pullplan.ts · pullask.ts) — 답을 손으로 아는 합성 조립에서 먼저 풀 볼트와 먼저 뺄 것, 방향과 거리, 떨어질 것, 공구. 무작위 견줌은 .runtime/r616/pullrand.ts
 */
import { describe, expect, it } from 'vitest';
import { around } from '../src/app/pullout';
import { bolt, Kit, plate, rod, round, through, tube } from './fitcheck';
import { hexBolt, hexNut, pull, setScrew, steps } from './pullcheck';

const FOUR = [[-40, -20], [40, -20], [40, 20], [-40, 20]] as const;
const holes = (r: number, h: number): never[] => FOUR.map(([x, y]) => [x, y, through(r, h)] as never);
/** 가운데에 막힌 구멍(반지름 12, 바닥 z = 10)이 난 밑판 */
const base = (): Kit => new Kit().add('밑판', plate([120, 80, 30], ...holes(3, 30), [0, 0, [{ p: [12, 30] }, { p: [12, 10] }, { p: [0, 10] }]]));
/** 볼트 넷으로 죈 덮개 */
const cover = (k: Kit, more: never[] = []): Kit => {
  k.add('덮개', plate([110, 70, 8], ...holes(3.3, 8), ...more), [0, 0, 30]);
  const b = k.part('볼트', hexBolt(3, 24, 10, 4));
  for (const [x, y] of FOUR) k.put(b, [x, y, 14]);
  return k;
};
const got = (k: Kit, q: Parameters<typeof pull>[1]): string[] => steps(pull(k, q));

describe('616차 이 부품을 빼려면', () => {
  it('볼트를 다 풀고 덮개를 들어낸 뒤 빠진다. 덮개에만 달린 손잡이는 풀지 않고, 고른 것이 볼트면 그것만 푼다', () => {
    const whole = (): Kit => {
      const k = cover(base(), [[-20, 0, through(2, 8)], [20, 0, through(2, 8)]] as never).add('블록', rod(11.9, 20), [0, 0, 10]).add('손잡이', plate([60, 12, 10], [-20, 0, through(2.2, 10)], [20, 0, through(2.2, 10)]), [0, 0, 38]);
      const small = k.part('작은볼트', hexBolt(2, 16, 7, 3));
      for (const x of [-20, 20]) k.put(small, [x, 0, 32]);
      return k;
    };
    expect(got(whole(), { target: ['블록'] })).toEqual(['풀기 볼트×4 +Z 24', '빼기 덮개+작은볼트×2+손잡이 +Z 0', '빼기 블록 +Z 20']);
    expect(got(whole(), { target: ['볼트@1'], tools: true })).toEqual(['풀기 볼트 +Z 24 공구2']);
    // 덮개가 처음부터 없으면 그 볼트도 묶는 것이 없다
    expect(got(whole(), { target: ['블록'], gone: ['덮개', '손잡이', '작은볼트', '볼트'] })).toEqual(['빼기 블록 +Z 20']);
    // 떼지 않는 것으로 묶으면 나올 데가 없다
    expect(got(whole(), { target: ['덮개'], fixed: ['밑판'], ties: [['밑판', '덮개']] })).toEqual(['안 됨 밑판 볼트0']);
  });

  it('암나사를 밋밋하게 그려도 볼트를 남긴 채로 빼라고 하지 않는다. 매단 것은 볼트를 다 풀면 떨어진다고 하고, 멈춤 나사 · 너트도 먼저 푼다', () => {
    const hung = new Kit().add('밑판', plate([120, 80, 10], ...holes(3.3, 10)), [0, 0, 100]).add('매단것', plate([110, 70, 20], ...holes(3, 20)), [0, 0, 80]);
    const b = hung.part('볼트', hexBolt(3, 25, 10, 4));
    for (const [x, y] of FOUR) hung.put(b, [x, y, 85]);
    expect(got(hung, { target: ['매단것'], fixed: ['밑판'] })).toEqual(['풀기 볼트×4 +Z 25 ▼drop:매단것', '빼기 매단것 −Z 0']);
    const side = new Kit().add('바닥', plate([80, 60, 10])).add('기둥', plate([10, 24, 40]), [0, 0, 10]).add('토막', plate([24, 12, 10], [0, 0, through(2, 10)]), [5, 0, 26], [1, 0, 0], [0, 1, 0]).add('멈춤 나사', setScrew(2, 10, 2), [5, 0, 26], [1, 0, 0], [0, 1, 0]);
    expect(got(side, { target: ['토막'], fixed: ['바닥', '기둥'] })[0]).toBe('풀기 멈춤 나사 +X 10 ▼drop:토막');
    const nuts = new Kit().add('밑판', plate([120, 80, 10], ...holes(3.3, 10))).add('덮개', plate([110, 70, 8], ...holes(3.3, 8)), [0, 0, 10]);
    const [c, n] = [nuts.part('볼트', hexBolt(3, 25, 10, 4)), nuts.part('너트', hexNut(3, 10, 5))];
    for (const [x, y] of FOUR) nuts.put(c, [x, y, -7]).put(n, [x, y, -5]);
    const r = pull(nuts, { target: ['덮개'], tools: true });
    expect([steps(r), r.t.rows[0]!.ends.map((e) => [e.name, e.size])]).toEqual([['풀기 볼트×4 +Z 25 공구2', '빼기 덮개 +Z 0'], [['볼트 머리 쪽', 10], ['너트 쪽', 10]]]);
  });

  it('한쪽만 받치게 된 판은 기운다고 하고, 옆으로 남길 틈이 모자라면 좁은 뚜껑도 먼저 치운다. 처음부터 가까운 끼움은 틈이 없어도 나온다', () => {
    const table = new Kit().add('바닥', plate([300, 100, 10])).add('기둥', plate([20, 20, 50]), [-100, 0, 10]).add('기둥', plate([20, 20, 50]), [100, 0, 10]).add('위판', plate([260, 60, 10]), [0, 0, 60]);
    expect(got(table, { target: ['기둥@0'], fixed: ['바닥'] })).toEqual(['빼기 기둥 +Y 40 ▼tip:위판']);
    const neck = (): Kit => new Kit().add('통', plate([100, 100, 60], [0, 0, [{ p: [40, 60] }, { p: [40, 10] }, { p: [0, 10] }]])).add('안', rod(20, 20), [0, 0, 10]).add('좁은 뚜껑', plate([100, 100, 5], [0, 0, through(20.3, 5)]), [0, 0, 60]);
    expect([0.5, 0.2].map((room) => got(neck(), { target: ['안'], fixed: ['통'], room }))).toEqual([['빼기 좁은 뚜껑 +Z 0', '빼기 안 +Z 50.5'], ['빼기 안 +Z 55.2']]);
    expect(got(new Kit().add('통', plate([100, 100, 60], [0, 0, [{ p: [20.05, 60] }, { p: [20.05, 10] }, { p: [0, 10] }]])).add('안', rod(20, 20), [0, 0, 10]), { target: ['안'], fixed: ['통'], room: 0.5 })).toEqual(['빼기 안 +Z 50.5']);
    // 무게중심이 얹힌 자리의 밖이거나 바로 가장자리면 두르지 못한다
    expect([[[0, 0], [2, 0], [1, 2]], [[0, 0], [2, 0], [1, -2]], [[0, 1], [2, 1]]].map((l) => around(l as [number, number][], [1, 0.5]))).toEqual([true, false, false]);
  });

  it('617차: 그린 대로는 처음부터 서지 못하는 부품을 까닭과 함께 말하고, 거기 얹힌 것은 딸린 것으로 묶는다', () => {
    // 기둥 하나에 치우쳐 얹힌 받침과 그 위의 둘, 아무것도 받치지 않는 토막. 똑바로 선 판은 말하지 않는다
    const k = new Kit().add('바닥', plate([300, 100, 10])).add('기둥', plate([20, 20, 40]), [0, 0, 10]).add('받침', plate([100, 40, 10]), [40, 0, 50]).add('모터', plate([30, 30, 30]), [70, 0, 60]).add('덮개', plate([32, 32, 5]), [70, 0, 90]).add('뜬 토막', plate([10, 10, 10]), [-100, 0, 60]).add('판', plate([20, 20, 5]), [100, 30, 10]);
    const r = pull(k, { target: ['판'], fixed: ['바닥'] });
    const say = (atoms: readonly number[]): string => r.say(atoms.flatMap((a) => r.base.meshes[a]!));
    expect(r.t.answer.loose.map((x) => [say(x.atoms), x.how, say(x.riders)])).toEqual([['받침', 'tip', '모터+덮개'], ['뜬 토막', 'drop', '']]);
  });

  it('서로 문 축 · 베어링 · 고리는 함께 꺼낸 뒤 그것끼리 풀고, 볼트가 물러날 데가 없으면 무엇이 막는지 말한다', () => {
    const shaft = round([0, 0], [10, 0], [10, 25], [9, 25], [9, 26.2], [10, 26.2], [10, 40], [13, 40], [13, 90], [0, 90]);
    const k = new Kit().add('집', plate([80, 80, 60], [0, 0, [{ p: [20, 60] }, { p: [20, 20] }, { p: [11, 20] }, { p: [11, 0] }]])).add('축', shaft).add('베어링', tube(10, 20, 12), [0, 0, 28]).add('고리', tube(9, 12, 1.2), [0, 0, 25]);
    expect(got(k, { target: ['베어링'], fixed: ['집'] })).toEqual(['함께 베어링+축+고리 +Z 60 꼭맞음', '빼기 밖 고리 −Z 26.2 꼭맞음 고리', '빼기 밖 베어링 −Z 40 꼭맞음']);
    const low = (): Kit => cover(new Kit().add('밑판', plate([120, 80, 30], ...holes(3, 30)))).add('천장', plate([140, 100, 10]), [0, 0, 50]);
    expect([got(low(), { target: ['덮개'], fixed: ['밑판', '천장'] }), got(low(), { target: ['덮개'], fixed: ['밑판'] })]).toEqual([['안 됨 천장 볼트4'], ['빼기 천장 +Z 0', '풀기 볼트×4 +Z 24', '빼기 덮개 +Z 0']]);
  });

  it('공구를 막는 것은 먼저 빼고, 그리지 않은 볼트의 구멍은 있을 수 있다고, 공구 홈이 없는 둥근 머리는 풀 것으로 본다', () => {
    const near = cover(new Kit().add('밑판', plate([120, 80, 30], ...holes(3, 30)))).add('토막', plate([20, 20, 60]), [-40, 0, 38]);
    expect(got(near, { target: ['덮개'], fixed: ['밑판'], tools: true })).toEqual(['빼기 토막 +Z 4', '풀기 볼트 +Z 24 공구2 먼저:토막', '풀기 볼트×2 +Z 24 공구2', '풀기 볼트 +Z 24 공구2 먼저:토막', '빼기 덮개 +Z 0']);
    const bare = new Kit().add('밑판', plate([120, 80, 30], ...holes(3, 30))).add('덮개', plate([110, 70, 8], ...holes(3.3, 8)), [0, 0, 30]);
    expect(got(bare, { target: ['덮개'] })).toEqual(['빼기 덮개 +Z 0 구멍4']);
    const heads = new Kit().add('밑판', plate([120, 80, 30], ...holes(3, 30))).add('덮개', plate([110, 70, 8], ...holes(3, 8)), [0, 0, 30]);
    const h = heads.part('머리', bolt(3, 24, 5, 3));
    for (const [x, y] of FOUR) heads.put(h, [x, y, 14]);
    const r = pull(heads, { target: ['덮개'], tools: true });
    expect([steps(r), r.t.rows[0]!.maybe]).toEqual([['풀기 머리×4 +Z 24', '빼기 덮개 +Z 0'], true]);
  });
});
