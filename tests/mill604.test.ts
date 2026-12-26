/**
 * 604차: 깎기 표의 셈(src/app/mill.ts)을 답을 손으로 적은 부품으로 견준다(실제 CAD 파일 아님). 잘못 말하기 쉬운 것들이다: 옆면마다 방향이 하나씩 드는 것으로 세기, 옆에서 물리면 되는 날카로운 모서리,
 * 끝이 열린 T 홈의 깊이, 섬과 벽 사이가 가장 좁은 포켓, 통째로 벽인 판, 돌려 깎는 축, 기운 면에 판 포켓, 두 포켓 사이의 얇은 벽
 */
import { describe, expect, it } from 'vitest';
import { fewest } from '../src/app/mill';
import { faultsOf, groupsOf, sumUp, wayAt, wayText } from '../src/app/milltable';
import { Moved } from './centercheck';
import { boxed, bowl, type Cut, milled, millOne, millText, round } from './millcheck';
import { extrude, pts, revolve } from './solids';

const block = (...cuts: Cut[]) => (w: Moved): number => milled(w, boxed(0, 0, 100, 60), 20, cuts);
const sorted = (s: string): string[] => s.split(' | ').sort();
const TEE = pts([-40, 0], [40, 0], [40, 40], [6, 40], [6, 28], [14, 28], [14, 18], [-14, 18], [-14, 28], [-6, 28], [-6, 40], [-40, 40]);

describe('604차 깎기 표의 셈', () => {
  it('방향의 수 · 안쪽 모서리 · 홈 · 벽 · 구멍이 손셈과 같다', () => {
    const cases: [string, (w: Moved) => number, string, number?][] = [
      ['바닥을 둥글린 포켓', block(bowl(0, 0, 60, 30, 5, 2, 10)), '방향 +Z -Z | 바닥R2 깊이10 +Z ×8 | 모서리R5 깊이10 +Z ×4 | 홈30 깊이10 +Z'],
      ['각진 포켓에 선 섬', block({ loop: boxed(0, 0, 60, 40), deep: 10, islands: [boxed(5, 3, 20, 20)] }), '방향 +Z -Z | 날카로움 깊이10 +Z ×4 | 벽10 깊이10 +Z ×2 | 홈7 깊이10 +Z'],
      ['두 포켓 사이의 벽', block({ loop: boxed(-20, 0, 38, 30, 5), deep: 12 }, { loop: boxed(20, 0, 38, 30, 5), deep: 8 }), '방향 +Z -Z | 모서리R5 깊이12 +Z ×4 | 모서리R5 깊이8 +Z ×4 | 벽2 깊이8 +Z | 벽11 깊이12 +Z | 홈30 깊이12 +Z | 홈30 깊이8 +Z'],
      ['옆 포켓과 옆으로 뚫은 창', block({ loop: boxed(50, 10, 40, 10, 2), deep: 15, side: 0 }, { loop: boxed(30, 10, 20, 8, 3), side: 1, thru: { side: 3, far: 100 } }), '방향 +X -Y | 모서리R2 깊이15 -Y ×4 | 모서리R3 깊이100 +X ×4 | 벽20 깊이100 +X ×2 | 벽5 깊이15 -Y ×2 | 벽6 깊이100 +X ×2 | 홈10 깊이15 -Y | 홈8 깊이100 +X'],
      ['엇갈려 지나는 두 구멍', block({ loop: round(20, 0, 4), deep: 14 }, { loop: round(42, 6, 3), side: 1, thru: { side: 3, far: 100 } }), '구멍6 깊이100 +X 관통 살3 | 구멍8 깊이14 +Z 평평 살5 | 방향 +X +Z'],
      ['귀퉁이 홈의 날카로운 모서리', (w) => milled(w, pts([-50, -30], [50, -30], [50, 10], [20, 10], [20, 30], [-50, 30]), 20), '방향 +Y +Z'],
      ['끝이 열린 T 홈', (w) => extrude(w, [TEE], 0, 200), '방향 +Y +Z | 날카로움 깊이200 +Z ×4 | 벽12 깊이200 +Z ×2 | 벽18 깊이200 +Z | 벽26 깊이200 +Z ×2 | 벽34 깊이200 +Z ×2 | 홈10 깊이200 +Z | 홈12 깊이200 +Z'],
      ['V 홈', (w) => extrude(w, [pts([-40, 0], [40, 0], [40, 40], [15, 40], [0, 25], [-15, 40], [-40, 40])], 0, 200), '방향 +Y -Y | 기울임 1'],
      ['기운 면에 판 포켓', (w) => milled(w, pts([-40, -30], [40, -30], [40, 10], [40 - 20 * Math.sqrt(3), 30], [-40, 30]), 40, [{ loop: boxed(20, 20, 16, 12, 2), deep: 6, side: 2 }]), '방향 (0.5,0.866,0) +Z | 모서리R2 깊이6 (0.5,0.866,0) ×4 | 홈12 깊이6 (0.5,0.866,0)'],
      ['단이 진 축', (w) => revolve(w, pts([0, 0], [10, 0], [10, 30], [15, 30], [15, 60], [8, 60], [8, 90], [0, 90])), '축 30×90 | 방향 없음'],
      ['포켓이 난 원판', (w) => milled(w, round(0, 0, 50), 12, [{ loop: boxed(15, 0, 40, 20, 4), deep: 6 }]), '축 100×12 | 방향 +Z | 모서리R4 깊이6 +Z ×4 | 홈20 깊이6 +Z'],
    ];
    const got = cases.map(([name, make, , reach = null]) => [name, sorted(millText(millOne(make, new Moved(), 1, { reach })))]);
    expect(got).toEqual(cases.map(([name, , want]) => [name, sorted(want)]));
  });

  it('날이 들어가는 깊이를 넣으면 그보다 깊은 데는 닿지 않는 것으로 친다', () => {
    const r = millOne((w) => extrude(w, [TEE], 0, 200), new Moved(), 1, { reach: 60 });
    // 두 끝에서 60씩 들어가고 남은 80: T의 밑면 둘(8)과 옆면 둘(10), 위의 턱에 가린 바닥(8 + 8)
    expect([r.dirs.length, r.hidden.length]).toEqual([4, 5]);
    expect(r.hidden.reduce((n, h) => n + h.area, 0) / (80 * (16 + 20 + 16))).toBeCloseTo(1, 2);
    expect(Math.max(...r.items.map((i) => i.deep))).toBe(60);
  });

  it('가장 적은 모임, 같은 치수 묶기, 넣은 한계와 견주기', () => {
    const set = (...k: number[]): bigint => k.reduce((n, i) => n | (1n << BigInt(i)), 0n);
    // 하나씩 많이 덮는 것부터 고르면 셋이 되는 꼴
    expect(fewest([set(0, 1), set(0, 1, 5), set(0, 2), set(1, 3), set(2, 4)], [1, 1, 1, 1, 1, 1]).pick.sort()).toEqual([1, 2]);
    expect(fewest([set(0, 1), set(2, 3)], [5, 1, 1, 5]).pick.sort()).toEqual([1, 2]);
    const r = millOne(block({ loop: boxed(0, 0, 60, 30, 5), deep: 15 }, { loop: round(42, 0, 3), deep: 18 }), new Moved());
    const groups = groupsOf(r.items, 1e-3);
    expect(groups.map((g) => `${g.what} ${g.places.length}`)).toEqual(['corner 4', 'slot 1', 'wall 2', 'hole 1']);
    const by = (l: Partial<Parameters<typeof faultsOf>[1]>): string[] => groups.map((g) => faultsOf(g, { ratio: null, tool: null, wall: null, ...l }).join());
    // 비: 모서리 15 ÷ 10, 구멍 18 ÷ 6. 구멍 밑의 살은 2
    expect([by({}), by({ ratio: 1.5 }), by({ ratio: 1.4 }), by({ tool: 12 }), by({ wall: 3 })]).toEqual([['', '', '', ''], ['', '', '', 'deep'], ['deep', '', '', 'deep'], ['fine', '', '', ''], ['', '', '', 'thin']]);
    expect(sumUp({ r, groups })).toEqual({ ratio: 3, round: 5, wall: 15, hidden: 0 });
    const num = (v: number, p: number): string => v.toFixed(p);
    const turned = { matrix: [0, 2, 0, 0, 0, 0, 2, 0, 2, 0, 0, 0, 5, 6, 7, 1] };
    expect([wayText(wayAt(turned, [0, 0, -1]), num), wayText([0.6, 0, 0.8], num)]).toEqual(['−X', '(0.600, 0.000, 0.800)']);
  });
});
