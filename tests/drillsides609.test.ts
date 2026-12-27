/**
 * 609차: 구멍이 여러 쪽에 있는 부품의 드릴 프로그램을 쪽마다 하나씩(src/app/drillsides.ts). 답은 지은 치수의 손셈이다. 무작위 견줌(부품 400개)은 저장소에 넣지 않고 따로 돌렸다
 */
import { describe, expect, it } from 'vitest';
import type { HoleUse } from '../src/app/drill';
import { finishDrill, makeDrill, threadsFor } from '../src/app/drillask';
import { readDrill } from '../src/app/drillread';
import { easyTurn, planSides, turnFrom, useIn } from '../src/app/drillsides';
import { cross, type Frame } from '../src/app/drillbody';
import { bored, type Bored, drillOf, plainHole, toolBox, useWith } from './drillcheck';
import { pts } from './solids';

describe('609차 모든 쪽의 드릴 프로그램', () => {
  // 오른쪽 위를 45°로 깎은 덩어리. 위: 관통 Ø6 · 두 쪽에 넓은 자리(Ø16 × 6, Ø14 × 6)가 있는 관통 Ø8, 밑: 막힌 Ø5, 오른쪽: 막힌 Ø8, 비탈: 막힌 Ø6, 앞뒤: 관통 Ø6.8
  const line: [number, number][] = [[0, 0], [100, 0], [100, 40], [80, 60], [0, 60]];
  const holes: Bored[] = [
    { face: 3, at: [20, 15], prof: pts([3, 0], [3, -60]), to: 0 }, { face: 3, at: [60, 15], prof: pts([8, 0], [8, -6], [4, -6], [4, -54], [7, -54], [7, -60]), to: 0 }, { face: 0, at: [50, 45], prof: pts([2.5, 0], [2.5, -8], [0, -8]) },
    { face: 1, at: [10, 30], prof: pts([4, 0], [4, -9], [0, -9]) }, { face: 2, at: [14, 30], prof: pts([3, 0], [3, -12], [0, -12]) }, { face: 'front', at: [30, 30], prof: pts([3.4, 0], [3.4, -60]), to: 'back' },
  ];
  const { part } = drillOf((w) => bored(w, line, 60, holes));
  const base = useWith([0, 0, 1], [1, 0, 0], { centre: false });

  it('관통 구멍은 한 번만 뚫고, 두 쪽의 넓은 자리는 저마다의 쪽에서, 기운 구멍은 각과 함께 남긴다', () => {
    const tool = toolBox();
    const p = planSides(part, base, () => plainHole, tool);
    let was: Frame | null = null;
    const got = p.setups.map((s, n) => {
      const x = easyTurn(part.rim, s.up, was);
      const m = makeDrill(part, { ...base, up: s.up, x }, useIn(s, () => plainHole), tool, { part: 'A', from: '', x: '', origin: '', setup: `SETUP ${n + 1} OF 4` }, () => true);
      const turn = was && turnFrom(was, m.plan.frame);
      was = m.plan.frame;
      const kind = new Map(m.plan.tools.map((t) => [tool(t).no, t.key]));
      return [`${s.up} ${s.rest}`, turn && `${turn.axis}${Math.round(turn.deg)}`, readDrill(m.text!).strokes.map((q) => kind.get(q.tool)).join(), m.check!.faults.length, m.text!.includes(`(SETUP ${n + 1} OF 4)`)];
    });
    expect(got).toEqual([
      ['0,0,-1 flat', null, 'drill 5,drill 6,drill 8,bore 14', 0, true], ['1,0,0 flat', 'Y-90', 'drill 8', 0, true], ['0,-1,0 flat', 'X90', 'drill 6.8', 0, true], ['0,0,1 flat', 'Y-90', 'bore 16', 0, true],
    ]);
    expect([p.left.map((l) => [part.holes[l.hole]!.d.toFixed(1), l.lean!.toFixed(3), l.sides.length]), p.grooved.size]).toEqual([[['6.0', '45.000', 0]], 0]);
  });

  it('나사는 드릴이 지나간 쪽에서 한 번만 내고, 뚫을 수 없는 구멍은 쪽마다의 까닭을 말한다', () => {
    const wide = part.holes.findIndex((h) => h.steps.some((s) => s.kind === 'bore'));
    const M10 = threadsFor(8.5, false)[0]!.t;
    const M8 = threadsFor(8, false).find((x) => x.t.label === 'M8×1.25')!.t;
    const use = (tap: typeof M8) => (i: number): HoleUse => (i === wide ? { on: true, tap, deep: null } : { on: false, tap: null, deep: null });
    const tool = toolBox();
    // 바깥지름으로 그린 M8: 저쪽에서 Ø8로 다시 뚫으면 나사가 없어진다
    const p = planSides(part, base, use(M8), tool);
    const tools = p.setups.map((s) => {
      const u = { ...base, up: s.up, x: easyTurn(part.rim, s.up, null) };
      const m = makeDrill(part, u, useIn(s, use(M8)), tool, { part: 'A', from: '', x: '', origin: '' }, () => true);
      // 넓은 자리만 파는 프로그램에 드릴이 끼면 걸린다
      const more = finishDrill(part, u, useIn(s, use(M8)), tool, { part: 'A', from: '', x: '', origin: '' }, makeDrill(part, u, () => plainHole, tool, { part: 'A', from: '', x: '', origin: '' }, () => false).plan);
      return [m.plan.tools.map((t) => t.key).join(), m.check!.faults.length, more.check!.faults.length > 0];
    });
    expect(tools).toEqual([['drill 6.75,bore 16,tap M8×1.25', 0, true], ['bore 14', 0, true]]);
    const none = planSides(part, base, use(M10), tool);
    expect([none.setups.length, none.left.map((l) => l.sides.map((s) => `${s.up} ${s.skip.why}`))]).toEqual([0, [['0,0,1 small', '0,0,-1 small']]]);
  });

  it('앞 놓기에서 한 축으로만 돌리면 되는 X축을 고른다', () => {
    const a: Frame = { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], up: [0, 0, 1] };
    const at = (up: [number, number, number]): string => {
      const x = easyTurn(part.rim, up, a);
      const t = turnFrom(a, { x, y: cross(up, x), up })!;
      return `${x} ${t.axis}${Math.round(t.deg)}`;
    };
    expect([at([0, 0, -1]), at([0, -1, 0]), at([1, 0, 0]), at([0, 0, 1]), turnFrom(a, { x: [0, 1, 0], y: [0, 0, 1], up: [1, 0, 0] })]).toEqual(['1,0,0 X180', '1,0,0 X-90', '0,0,-1 Y-90', '1,0,0 X0', null]);
  });
});

it('609차: 반올림의 경계에 걸린 인치 치수(3/16″ = 4.7625)의 구멍들이 끝자리 때문에 두 드릴로 갈리지 않는다', () => {
  const { part } = drillOf((w) => bored(w, [[0, 0], [100, 0], [100, 20], [0, 20]], 60, [4.7624996, 4.7625004].map((d, i): Bored => ({ face: 2, at: [30 + 40 * i, 30], prof: pts([d / 2, 0], [d / 2, -8], [0, -8]) }))));
  const m = makeDrill(part, useWith([0, 0, 1], [1, 0, 0], { centre: false }), () => plainHole, toolBox(), { part: 'A', from: '', x: '', origin: '' }, () => true);
  expect([m.plan.tools.map((t) => t.key), m.check!.faults]).toEqual([['drill 4.763'], []]);
});
