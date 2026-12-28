/**
 * 612차: 걸어 놓으면 액이 고이는 데(src/app/drain.ts). 답은 지은 치수의 손셈이다(실제 CAD 파일 아님). 칸에 물을 부어 견준 무작위 조립 수백 개는 저장소 밖에서 했다
 */
import { describe, expect, it } from 'vitest';
import { axesOf, bestPose, blockOf, type DrainAsk, findPools, type Pool } from '../src/app/drain';
import { flood, swell } from '../src/app/drainflood';
import type { V3 } from '../src/app/fits';
import { weldAsk } from '../src/app/weldtable';
import type { Moved } from './centercheck';
import { Kit, plate, tube } from './fitcheck';
import { boxed, type Cut, milled } from './millcheck';
import { extrude, rev } from './solids';
import { round } from './millcheck';

const DEG = Math.PI / 180;
const Z: V3 = [0, 0, 1];
const lean = (a: number): V3 => [Math.sin(a * DEG), 0, Math.cos(a * DEG)];
const P = (x: number, y: number, z: number) => plate([x, y, z]);
const block = (...cuts: Cut[]) => (w: Moved): number => milled(w, boxed(0, 0, 100, 60), 20, cuts);
const pocket = (): Kit => new Kit().add('판', block({ loop: boxed(0, 0, 60, 30), deep: 10 }));
const ask = (k: Kit, up: V3, pass = 1): DrainAsk => {
  const { ask: q } = weldAsk(k.load() as never, () => true, 0.1);
  return { shapes: q.shapes, seats: q.seats, mm: 1 / q.mm, up, pass, least: 1 };
};
/** 바닥 100 × 80에 두께 5인 벽 넷(안은 90 × 70, 높이 50). lift만큼 바닥에서 띄운다. hole은 바닥에 뚫은 구멍의 반지름 */
const bin = (lift = 0, hole = 0, lid = false): Kit => {
  const k = new Kit().add('바닥', hole ? (w) => milled(w, boxed(0, 0, 100, 80), 5, [{ loop: round(10, 5, hole) }]) : P(100, 80, 5));
  for (const s of [1, -1]) k.add(`긴벽${s}`, P(100, 5, 50), [0, 37.5 * s, 5 + lift]).add(`짧은벽${s}`, P(5, 70, 50), [47.5 * s, 0, 5 + lift]);
  return lid ? k.add('뚜껑', P(100, 80, 5), [0, 0, 55]) : k;
};
const brief = (l: readonly Pool[]): (number | string)[][] => l.map((p) => [Number(p.volume.toFixed(0)), Number(p.deep.toFixed(2)), p.lip ? '넘침' : '막힘']);

describe('612차 액이 고이는 데', () => {
  it('부피와 깊이가 손셈과 같다: 포켓 · 기울인 것 · 판으로 짠 상자 · 관', () => {
    const cases: [string, DrainAsk, (number | string)[][]][] = [
      ['포켓', ask(pocket(), Z), [[18000, 10, '넘침']]],
      ['뒤집음', ask(pocket(), [0, 0, -1]), []],
      // 30°: 긴 쪽으로 기울이면 세모 기둥(밑변 10/tan30°, 높이 10, 폭 30)이 남는다
      ['30°', ask(pocket(), lean(30)), [[(30 * 100) / Math.tan(30 * DEG) / 2, 10 * Math.cos(30 * DEG), '넘침']].map(([v, h, s]) => [Math.round(v as number), Number((h as number).toFixed(2)), s!])],
      ['상자', ask(bin(), Z), [[315000, 50, '넘침']]],
      ['상자 10°', ask(bin(), lean(10)), [[Math.round(70 * (4500 - (8100 * Math.tan(10 * DEG)) / 2)), Number((50 * Math.cos(10 * DEG)).toFixed(2)), '넘침']]],
      ['뚜껑을 덮음', ask(bin(0, 0, true), Z), [[315000, 50, '막힘']]],
      ['인치', ask(new Kit('inch').add('판', (w) => milled(w, boxed(0, 0, 4, 3), 1, [{ loop: boxed(0, 0, 2, 1), deep: 0.5 }])), Z), [[Math.round(25.4 ** 3), 12.7, '넘침']]],
    ];
    expect(cases.map(([name, q]) => [name, ...brief(findPools(q).pools)])).toEqual(cases.map(([name, , want]) => [name, ...want]));
  });

  it('넣은 값보다 좁은 틈과 구멍으로는 새지 않고, 넓으면 샌다', () => {
    const n = (k: Kit, pass: number): number => findPools(ask(k, Z, pass)).pools.length;
    // 벽을 0.6 띄운 상자, 반지름 0.4와 3의 구멍
    expect([n(bin(0.6), 1), n(bin(0.6), 0.3), n(bin(0, 0.4), 1), n(bin(0, 0.4), 0.3), n(bin(0, 3), 1)]).toEqual([1, 0, 1, 0, 0]);
  });
  it('막히고 새는 것이 갈리기 직전의 틈에서도 양을 적게 말하지 않고, 틈이 막아 줘서 남는다고 말한다', () => {
    // 벽을 띄운 틈이 넣은 값의 85 ~ 99%: 조금만 덜 부풀려도 새어, 부풀린 채의 양(안쪽이 그만큼 좁다)을 그대로 말했다. 612차에는 97%에서 고이지 않는다고도 했다
    const got = [[0.85, 1], [0.93, 1], [2.6, 3], [0.97, 1], [11.5, 12]].map(([lift, pass]) => {
      const [p, ...more] = findPools(ask(bin(lift!), Z, pass!)).pools;
      const want = 90 * 70 * (50 + lift!);
      return [lift, more.length, Math.abs((p?.volume ?? 0) / want - 1) < 5e-4, Math.abs((p?.deep ?? 0) - 50 - lift!) < 0.02, p?.near, p?.rough];
    });
    expect(got).toEqual([0.85, 0.93, 2.6, 0.97, 11.5].map((v) => [v, 0, true, true, true, false]));
    expect(findPools(ask(bin(), Z)).pools.map((p) => [p.near, p.rough])).toEqual([[false, false]]);
  });

  it('빼는 구멍을 뚫을 부품과 넘치는 자리를 말하고, 관 속이면 관이 둘러싼 것이다', () => {
    const cup = (hole: boolean): Kit => new Kit().add('판', hole ? (w) => extrude(w, [boxed(0, 0, 120, 120), rev(round(0, 0, 5))], 0, 6) : P(120, 120, 6)).add('관', tube(20, 24, 80), [0, 0, 6]);
    const [p] = findPools(ask(cup(false), Z)).pools;
    expect([p!.floor, p!.round, p!.parts, Number(p!.low[2]!.toFixed(3)), Number(p!.lip![2]!.toFixed(3))]).toEqual([0, 1, [0, 1], 6, 86]);
    // 그린 겉은 고인 데의 상자 안이다(부풀린 반만큼 안쪽)
    const far = p!.skin.reduce((m, v, i) => (i % 3 === 2 ? m : Math.max(m, Math.abs(v + p!.at[i % 3]!))), 0);
    expect(p!.skin.length > 0 && far <= 20 && far > 19).toBe(true);
    expect(findPools(ask(cup(true), Z)).pools).toEqual([]);
  });

  it('겹친 부품은 합친 모양으로 보고 알리며, 닫히지 않은 부품이 있으면 셈하지 않는다', () => {
    // 바닥의 구멍(반지름 3)을 막은 굵은 볼트(반지름 3.6)
    const plugged = findPools(ask(bin(0, 3).add('볼트', tube(0, 3.6, 12), [10, 5, -3]), Z));
    expect([plugged.pools.length, plugged.over]).toEqual([1, [[0, 5]]]);
    const q = ask(bin(), Z);
    const [first] = q.shapes;
    q.shapes[0] = { positions: first!.positions, indices: Array.from(first!.indices!).slice(3) };
    expect(findPools(q)).toEqual({ open: [0], pools: [], small: { n: 0, volume: 0 }, over: [], step: 0 });
  });

  it('귀만 고쳐 가는 셈은 높이마다 다시 자르는 셈과 같고, 다시 자르는 선의 수는 부품 수에 비례한다', () => {
    const row = (n: number): DrainAsk => {
      const k = new Kit().add('판', P(40 * n, 50, 6));
      const t = k.part('관', tube(12, 15, 30));
      for (let i = 0; i < n; i++) k.put(t, [(i - (n - 1) / 2) * 40, 0, 6]);
      return ask(k, [0.1, 0.2, 0.97]);
    };
    const run = (q: DrainAsk, how?: 'plain') => flood(swell(blockOf(q), 0.5), axesOf(q.up), 1e-5, how);
    const [two, plain, four] = [run(row(2)), run(row(2), 'plain'), run(row(4))];
    const say = (r: typeof two): string[][] => r.pools.map((p) => [p.volume.toFixed(4), p.level.toFixed(6), p.deep.toFixed(6), p.parts.join()]);
    expect(say(two)).toEqual(say(plain));
    expect([two.pools.length, four.pools.length, plain.work > 5 * two.work, four.work < 2.6 * two.work]).toEqual([2, 4, true, true]);
  });

  it('614차: 그리는 물의 옆면은 벽에서 틈의 반만큼 고르게 떨어진다', () => {
    // 옆에 세운 관의 귀들이 높이를 여러 층으로 나눈다. 층마다 귀의 높이를 가운데로 어림해 띠가 1°쯤 기울고 벽을 드나들었다
    const [r] = findPools(ask(pocket().add('관', tube(20, 24, 40), [90, 0, -10]), [-0.361, -0.346, 0.866])).pools;
    const out: number[] = [];
    let sides = 0;
    for (let t = 0; t < r!.skin.length; t += 9) {
      const q = [0, 3, 6].map((o) => [0, 1, 2].map((c) => r!.skin[t + o + c]! + r!.at[c]!) as V3);
      const [u, v] = [q[1]!.map((c, k) => c - q[0]![k]!), q[2]!.map((c, k) => c - q[0]![k]!)] as [V3, V3];
      const n: V3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const l = Math.hypot(...n);
      // 물의 겉(위쪽을 봄)과 넓이가 없는 것은 뺀다. 포켓은 x ±30, y ±15, 바닥 10
      if (l < 1e-6 || n[0] * -0.361 + n[1] * -0.346 + n[2] * 0.866 > 0.99 * l) continue;
      sides++;
      for (const p of q) out.push(Math.min(30 - Math.abs(p[0]), 15 - Math.abs(p[1]), p[2] - 10));
    }
    expect([sides > 4, out.filter((v) => Math.abs(v - 0.5) > 0.02)]).toEqual([true, []]);
  });

  it('넣은 각 안에서 덜 고이는 자세를 찾는다', () => {
    const { now, best } = bestPose(ask(pocket(), Z), 30 * DEG);
    // 귀 쪽으로 30° 기울이면 세모뿔만 남는다: 긴 쪽으로만 기울인 2,598보다 적다
    expect([now.volume > 17000, best.volume < 1100, Math.acos(best.up[2]!) <= 30 * DEG + 1e-9]).toEqual([true, true, true]);
  });
});
