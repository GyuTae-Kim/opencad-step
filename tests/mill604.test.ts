/**
 * 604차: 깎기 표의 셈(src/app/mill.ts)을 답을 손으로 적은 부품으로 견준다(실제 CAD 파일 아님). 잘못 말하기 쉬운 것들이다: 옆면마다 방향이 하나씩 드는 것으로 세기, 옆에서 물리면 되는 날카로운 모서리,
 * 끝이 열린 T 홈의 깊이, 섬과 벽 사이가 가장 좁은 포켓, 통째로 벽인 판, 돌려 깎는 축, 기운 면에 판 포켓, 두 포켓 사이의 얇은 벽
 */
import { describe, expect, it } from 'vitest';
import { fewest } from '../src/app/mill';
import { faultsOf, groupsOf, sumUp, wayAt, wayText } from '../src/app/milltable';
import { Moved } from './centercheck';
import { boxed, bowl, type Cut, milled, millOne, millText, round } from './millcheck';
import { DEFAULT_DISPLAY, Fmt } from '../src/app/display';
import { groupBits, groupWas, rowWas } from '../src/app/millview';
import { rowTurn } from '../src/app/millwas';
import { extrude, pts, revolve } from './solids';

const block = (...cuts: Cut[]) => (w: Moved): number => milled(w, boxed(0, 0, 100, 60), 20, cuts);
const sorted = (s: string): string[] => s.split(' | ').sort();
const TEE = pts([-40, 0], [40, 0], [40, 40], [6, 40], [6, 28], [14, 28], [14, 18], [-14, 18], [-14, 28], [-6, 28], [-6, 40], [-40, 40]);

describe('604차 깎기 표의 셈', () => {
  it('방향의 수 · 안쪽 모서리 · 홈 · 벽 · 구멍이 손셈과 같다', () => {
    const cases: [string, (w: Moved) => number, string, number?][] = [
      ['바닥을 둥글린 포켓', block(bowl(0, 0, 60, 30, 5, 2, 10)), '방향 +Z -Z | 바닥R2 깊이10 +Z ×8 | 모서리R5 깊이10 +Z ×4 | 홈30 깊이10 +Z 살10'],
      ['각진 포켓에 선 섬', block({ loop: boxed(0, 0, 60, 40), deep: 10, islands: [boxed(5, 3, 20, 20)] }), '방향 +Z -Z | 날카로움 깊이10 +Z ×4 | 벽10 깊이10 +Z ×2 | 홈7 깊이10 +Z 살10'],
      ['두 포켓 사이의 벽', block({ loop: boxed(-20, 0, 38, 30, 5), deep: 12 }, { loop: boxed(20, 0, 38, 30, 5), deep: 8 }), '방향 +Z -Z | 모서리R5 깊이12 +Z ×4 | 모서리R5 깊이8 +Z ×4 | 벽2 깊이8 +Z | 벽11 깊이12 +Z | 홈30 깊이12 +Z 살8 | 홈30 깊이8 +Z 살12'],
      ['옆 포켓과 옆으로 뚫은 창', block({ loop: boxed(50, 10, 40, 10, 2), deep: 15, side: 0 }, { loop: boxed(30, 10, 20, 8, 3), side: 1, thru: { side: 3, far: 100 } }), '방향 +X -Y | 모서리R2 깊이15 -Y ×4 | 모서리R3 깊이100 +X ×4 | 벽20 깊이100 +X ×2 | 벽5 깊이15 -Y ×2 | 벽6 깊이100 +X ×2 | 홈10 깊이15 -Y 살5 | 홈8 깊이100 +X'],
      ['엇갈려 지나는 두 구멍', block({ loop: round(20, 0, 4), deep: 14 }, { loop: round(42, 6, 3), side: 1, thru: { side: 3, far: 100 } }), '구멍6 깊이100 +X 관통 살3 | 구멍8 깊이14 +Z 평평 살5 | 방향 +X +Z'],
      ['귀퉁이 홈의 날카로운 모서리', (w) => milled(w, pts([-50, -30], [50, -30], [50, 10], [20, 10], [20, 30], [-50, 30]), 20), '방향 +Y +Z'],
      ['얇은 세모 포켓과 턱', (w) => milled(w, boxed(0, 0, 100, 60), 20, [{ loop: pts([-40, -20], [0, -20], [-40, 20]), deep: 18 }, { loop: boxed(25, 0, 30, 30, 4), deep: 5 }, { loop: boxed(25, 0, 20, 20, 3), deep: 14, under: true }]), '얇은 바닥2 깊이18 +Z | 방향 +Z -Z | 날카로움 깊이18 +Z ×3 | 모서리R3 깊이14 -Z ×4 | 모서리R4 깊이5 +Z ×4 | 벽10 깊이18 +Z ×2 | 홈20 깊이14 -Z 살1 | 홈30 깊이5 +Z 살1'],
      ['끝이 열린 T 홈', (w) => extrude(w, [TEE], 0, 200), '방향 +Y +Z | 날카로움 깊이200 +Z ×4 | 벽12 깊이200 +Z ×2 | 벽18 깊이200 +Z | 벽26 깊이200 +Z ×2 | 벽34 깊이200 +Z ×2 | 홈10 깊이200 +Z | 홈12 깊이200 +Z'],
      ['V 홈', (w) => extrude(w, [pts([-40, 0], [40, 0], [40, 40], [15, 40], [0, 25], [-15, 40], [-40, 40])], 0, 200), '방향 +Y -Y | 기울임 1'],
      // 바닥에서 곧장 47.12, 귀 (26.61, 10.8)에서 y = −30인 면까지 비스듬히 40.8(606차)
      ['기운 면에 판 포켓', (w) => milled(w, pts([-40, -30], [40, -30], [40, 10], [40 - 20 * Math.sqrt(3), 30], [-40, 30]), 40, [{ loop: boxed(20, 20, 16, 12, 2), deep: 6, side: 2 }]), '방향 (0.5,0.866,0) +Z | 모서리R2 깊이6 (0.5,0.866,0) ×4 | 홈12 깊이6 (0.5,0.866,0) 살40.8'],
      ['단이 진 축', (w) => revolve(w, pts([0, 0], [10, 0], [10, 30], [15, 30], [15, 60], [8, 60], [8, 90], [0, 90])), '축 30×90 | 방향 없음'],
      ['포켓이 난 원판', (w) => milled(w, round(0, 0, 50), 12, [{ loop: boxed(15, 0, 40, 20, 4), deep: 6 }]), '축 100×12 | 방향 +Z | 모서리R4 깊이6 +Z ×4 | 홈20 깊이6 +Z 살6'],
    ];
    const got = cases.map(([name, make, , reach = null]) => [name, sorted(millText(millOne(make, new Moved(), 1, { reach })))]);
    expect(got).toEqual(cases.map(([name, , want]) => [name, sorted(want)]));
  });

  it('606차: 바닥의 귀에서 비스듬히 더 얇은 데가 있으면 그것을 적고, 얇은 옆벽이나 살짝 기운 밑면은 곧장 잰 것을 적는다', () => {
    const floor = (make: (w: Moved) => number): string => {
      const r = millOne(make, new Moved());
      return r.items.flatMap((i) => (i.near !== undefined && (i.what === 'hole' ? i.flat : i.size > 25) ? [`${i.what} ${Number(i.near.toFixed(3))}${i.skew ? ' 비스듬히' : ''}`] : [])).join();
    };
    // 60 × 40 깊이 20인 포켓(바닥 10, 옆벽 20): 귀는 (y −20, z 10)
    const pocket = (h: number, W: number, ...more: Cut[]) => (w: Moved): number => milled(w, boxed(0, 0, W, 80), h, [{ loop: boxed(0, 0, 60, 40), deep: 20 }, ...more]);
    const bore = (y: number, z: number, r: number): Cut => ({ loop: round(y + 40, z, r), side: 1, thru: { side: 3, far: 100 } });
    expect([
      floor(pocket(30, 100)), floor(pocket(30, 66)),
      // 앞에서 깊이 15로 판 홈의 귀 (−25, 6)까지, 옆을 지나는 Ø6 구멍 (−26, 5)까지
      floor(pocket(30, 100, { loop: boxed(50, 4, 80, 4), side: 0, deep: 15 })), floor(pocket(30, 100, bore(-26, 5, 3))),
      // 막힌 Ø10 구멍의 바닥 귀 (−5, 10)에서 Ø4 구멍 (−10, 6)까지
      floor((w) => milled(w, boxed(0, 0, 100, 80), 30, [{ loop: round(0, 0, 5), deep: 20 }, bore(-10, 6, 2)])),
      // 모를 28로 딴 덩어리: 귀 (70, 20)에서 x + y = 102까지
      floor((w) => milled(w, pts([0, 0], [100, 0], [100, 2], [72, 30], [0, 30]), 60, [{ loop: boxed(50, 30, 40, 30), side: 0, deep: 20 }])),
    ]).toEqual(['slot 10', 'slot 10', `slot ${Number(Math.hypot(5, 4).toFixed(3))} 비스듬히`, `slot ${Number((Math.hypot(6, 5) - 3).toFixed(3))} 비스듬히`, `hole ${Number((Math.hypot(5, 4) - 2).toFixed(3))}`, `slot ${Number((12 / Math.SQRT2).toFixed(3))} 비스듬히`]);
    const f = new Fmt('mm', DEFAULT_DISPLAY, 'ko-KR');
    const g = groupsOf(millOne(pocket(30, 100, bore(-26, 5, 3)), new Moved()).items, 1e-3).find((x) => x.what === 'slot')!;
    expect(groupBits(g, f).slice(-2)).toEqual(['바닥에 남은 살 4.81 mm', '바닥의 귀에서 비스듬히']);
  });

  it('607차: 멀리 떨어진 포켓의 둥글린 모가 옆으로 뚫은 창과 한 줄에 놓여도, 창 때문에 방향이 하나 더 들지 않는다', () => {
    const r = millOne((w) => milled(w, boxed(0, 0, 186.5, 109.6), 55.5, [bowl(-46.625, 0, 82.6, 62.7, 14.8, 4.5, 11.6), { side: 1, thru: { side: 3, far: 186.5 }, loop: boxed(54.8, 24.75, 32.4, 20, 3) }]), new Moved());
    // 앞 판은 창의 모를 한 귀퉁이씩 +X와 −X에서만 닿는다고 해 셋이라 했다
    expect([millText(r).split(' | ')[0], r.least]).toEqual(['방향 +X +Z', true]);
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
    expect(sumUp({ r, groups })).toEqual({ ratio: 3, round: 5, wall: 15, base: 5, hidden: 0 });
    const num = (v: number, p: number): string => v.toFixed(p);
    const turned = { matrix: [0, 2, 0, 0, 0, 0, 2, 0, 2, 0, 0, 0, 5, 6, 7, 1] };
    expect([wayText(wayAt(turned, [0, 0, -1]), num), wayText([0.6, 0, 0.8], num)]).toEqual(['−X', '(0.600, 0.000, 0.800)']);
  });

  it('앞 판과 견줘 달라진 방향과 치수만 말하고, 축과 원점을 다시 잡은 앞 판도 맞춘다(605차)', () => {
    const f = new Fmt('mm', DEFAULT_DISPLAY, 'ko-KR');
    const seen = (turned: boolean, ...cuts: Cut[]) => {
      const w = new Moved();
      if (turned) [w.m, w.o] = [[[0, 0, 1], [1, 0, 0], [0, 1, 0]], [70, -30, 11]];
      const r = millOne(block(...cuts), w);
      return { no: 1, sides: [], ids: [], r, groups: groupsOf(r.items, 2e-3) };
    };
    const hole = (x: number, y: number, d: number, deep?: number): Cut => ({ loop: round(x, y, d / 2), ...(deep ? { deep } : {}) });
    const pocket = (r: number): Cut => ({ loop: boxed(-10, 0, 40, 30, r), deep: 8 });
    const now = seen(false, pocket(3), hole(30, 15, 8), hole(30, -15, 8), hole(42, 0, 5, 9), { loop: round(20, 10, 2), side: 0, deep: 6 });
    const text = (turned: boolean): string[] => {
      const old = seen(turned, pocket(5), hole(30, 15, 8), hole(30, -15, 6.6), hole(-42, 0, 4, 9));
      const was = { name: '', k: 1, of: new Map([[now, rowTurn(now, old, { k: 1, near: 5e-3, far: 118 / 4, mids: [[0, 0, 10], turned ? [80, -30, 11] : [0, 0, 10]] })]]), gone: [] };
      const say = (l: ReturnType<typeof rowWas>): string => l!.map((bit) => bit.map((q) => (typeof q === 'string' ? q : q.ko)).join('')).join(' · ');
      const way = (v: readonly number[]): string => wayText([...v] as [number, number, number], (n, p) => n.toFixed(p));
      return [say(rowWas(now, { was }, f, way)), ...now.groups.filter((g) => g.what !== 'wall').map((g) => `${g.what} ${n2(g.size)}: ${say(groupWas(now, g, { was }, f, way))}`)];
    };
    const n2 = (v: number): string => String(Number(v.toFixed(2)));
    const want = ['늘어난 방향 −Y · 없어진 방향 −Z · 달라졌거나 새로 생긴 치수 7곳 · 없어진 치수 1곳', 'corner 3: 반지름 5 → 3', 'slot 30: ', 'hole 8: 그대로 ×1 · 지름 6.6 → 8 ×1', 'hole 5: 새 치수', 'hole 4: 새 치수'];
    expect(text(false).map((x) => x.replace(/ · 남는 살 [\d.]+ → [\d.]+/g, ''))).toEqual(want);
    expect(text(true)).toEqual(text(false));
  });

  it('관통 구멍은 어느 쪽에서 뚫어도 같아, 뒤집어 다시 그린 앞 판에서도 지름이 달라진 구멍으로 잇는다(608차)', () => {
    const f = new Fmt('mm', DEFAULT_DISPLAY, 'ko-KR');
    const hole = (x: number, y: number, d: number, deep?: number): Cut => ({ loop: round(x, y, d / 2), ...(deep ? { deep } : {}) });
    const seen = (turned: boolean, ...cuts: Cut[]) => {
      const w = new Moved();
      if (turned) [w.m, w.o] = [[[0, 0, -1], [0, 1, 0], [1, 0, 0]], [-147, 50, 170]];
      const r = millOne((v) => milled(v, boxed(0, 0, 240, 160), 30, cuts), w);
      return { no: 1, sides: [], ids: [], r, groups: groupsOf(r.items, 2e-3) };
    };
    const mids: [[number, number, number], [number, number, number]] = [[0, 0, 15], [-162, 50, 170]];
    const say = (now: ReturnType<typeof seen>, old: ReturnType<typeof seen>): string[] => {
      const got = rowTurn(now, old, { k: 1, near: 5e-3, far: 72, mids });
      const st = { was: { name: '', k: 1, of: new Map([[now, got]]), gone: [] } };
      const bits = (l: ReturnType<typeof groupWas>): string => l!.map((bit) => bit.map((q) => (typeof q === 'string' ? q : q.ko)).join('')).join(' · ').replace(/ · 남는 살 [\d.]+ → [\d.]+/g, '');
      return [...now.groups.filter((g) => g.what === 'hole').map((g) => `${g.size.toFixed(1)}: ${bits(groupWas(now, g, st, f, String))}`).sort(), `없어진 것 ${got.gone.length}`];
    };
    const old = seen(true, hole(0, -40, 6.6), hole(0, 40, 6.6), hole(80, -40, 19.9), hole(80, 40, 14.8));
    // 앞에서는 19.9를 16.5와, 14.8을 21.6과 이었다
    expect(say(seen(false, hole(0, -40, 6.6), hole(0, 40, 6.6), hole(80, -40, 21.6), hole(80, 40, 16.5), hole(-80, 40, 4.2), hole(-80, -40, 8, 12)), old)).toEqual([
      '16.5: 지름 14.8 → 16.5', '21.6: 지름 19.9 → 21.6', '4.2: 새 치수', '6.6: ', '8.0: 새 치수', '없어진 것 0',
    ]);
    // 615차: 관통 구멍 셋이 뒤집은 자세에서도 꼭 겹치지만, 깊어진 막힌 구멍 하나를 없어짐과 새로 생김으로 적지 않는다(지은 자세가 덜 달라졌다)
    const was = seen(true, hole(-80, -40, 6.6), hole(-80, 40, 6.6), hole(0, 40, 6.6), hole(80, 40, 13, 6.6));
    expect(say(seen(false, hole(-80, -40, 6.6), hole(0, -40, 6.6), hole(-80, 40, 6.6), hole(80, 40, 13, 8.1)), was)).toEqual(['13.0: 깊이 6.6 → 8.1', '6.6: ', '없어진 것 0']);
    // 626차: 포켓이 깊어지고 전과 꼭 같은 포켓이 다른 데 새로 생겼다. 모든 것을 옮겨 간 것으로 잇는 뒤집은 자세가 아니라, 구멍들이 제자리인 자세로 잇는다
    const pocket = (x: number, y: number, deep: number): Cut => ({ loop: boxed(x, y, 40, 30, 5), deep });
    const holes = [hole(0, -40, 12.4), hole(80, -40, 8, 12), hole(80, 40, 7.7, 22.2)];
    const [now, past] = [seen(false, pocket(-80, -40, 10.5), ...holes, pocket(0, 40, 9)), seen(true, pocket(-80, -40, 9), ...holes)];
    const pairs = [...rowTurn(now, past, { k: 1, near: 5e-3, far: 72, mids }).of].flatMap(([g, l]) => (g.what === 'slot' ? l.map((x) => `${g.deep.toFixed(1)} ← ${x.old ? x.old.deep.toFixed(1) : '새'}`) : []));
    expect(pairs.sort()).toEqual(['10.5 ← 9.0', '9.0 ← 새']);
  });
});
