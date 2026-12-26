/**
 * 603차: 용접할 수 있는 이음 찾기(src/app/weld.ts)와 표의 셈(src/app/weldtable.ts)을 답을 손으로 셈한 이음들로 견준다(실제 CAD 파일 아님). 잘못 세기 쉬운 것들이다:
 * 안쪽 둘레와 두 끝을 빼는지, 둥글린 모와 벌어진 데, 비스듬히 자른 귀, 단이 진 맞대기와 V 홈, 새들의 곡선, 모서리로만 닿은 것, 볼트와 끼움, 틈, 면을 나눈 금, 서로 파고든 짝
 */
import { describe, expect, it } from 'vitest';
import type { FitSide } from '../src/app/fittable';
import { beads, carryWelds, keptWeld, weldCost, weldOf, type WeldPick, weldRows, weldSums, wheres } from '../src/app/weldtable';
import { nut, screw, stem } from './fastcheck';
import { Kit, plate, rod, tube } from './fitcheck';
import { cutOff } from './quotecheck';
import { extrude, pts, type Seg } from './solids';
import { coped, hollow, weldsOf } from './weldcheck';

const DEG = Math.PI / 180;
const r2 = (v: number): string => String(Number(v.toFixed(2)));
const ex = (loops: Seg[][], h: number) => (w: Parameters<ReturnType<typeof rod>>[0]): number => extrude(w, loops, 0, h);
const cut = (loops: Seg[][], h: number, lo?: [number, number], hi?: [number, number]) => (w: Parameters<ReturnType<typeof rod>>[0]): number => cutOff(loops, h, lo, hi)(w)[0]!;
const P = (x: number, y: number, z: number) => plate([x, y, z]);
const { PI } = Math;

describe('603차 용접할 수 있는 이음', () => {
  it('이음의 꼴과 쪽마다의 길이가 손셈과 같다', () => {
    const round = 160 - 48 + 12 * PI;
    const slope = 80 + 80 * Math.SQRT2;
    const cases: [string, Kit, string[]][] = [
      ['판을 세움(두 끝은 빼고)', new Kit().add('리브', P(100, 6, 50), [0, 0, 10]).add('판', P(300, 200, 10)), ['리브→판 모서리 90° 100/100 바퀴 212 두께 6/10']],
      ['끝에 걸친 리브', new Kit().add('리브', P(100, 6, 50), [100, 0, 10]).add('판', P(200, 100, 10)), ['리브→판 모서리 90° 50/50 바퀴 112 두께 6/10']],
      ['면을 나눈 금', new Kit().add('리브', ex([pts([-3, 0], [1, 0], [3, 0], [3, 50], [-3, 50])], 100), [0, 50, 10], [0, -1, 0]).add('판', P(300, 200, 10)), ['리브→판 모서리 90° 100/100 바퀴 212 두께 6/10']],
      ['각관(안쪽은 빼고)', new Kit().add('관', ex(hollow(40, 60, 3, 6), 500), [0, 0, 10]).add('판', P(300, 200, 10)), [`관→판 모서리 90° ${r2(200 - 48 + 12 * PI)} 바퀴 ${r2(200 - 48 + 12 * PI)} 안쪽 ${r2(176 - 24 + 6 * PI)} 두께 3/10`]],
      ['넓은 고리(안쪽도 닿음)', new Kit().add('고리', tube(50, 80, 12), [0, 0, 10]).add('판', P(300, 300, 10)), [`고리→판 겹치기 ${r2(160 * PI)}/${r2(100 * PI)} 바퀴 ${r2(260 * PI)} 두께 12/10`]],
      ['폭이 같은 관의 T(벌어진 데)', new Kit().add('세로', ex(hollow(40, 40, 3, 6), 300), [0, 0, 20]).add('가로', ex(hollow(40, 40, 3, 6), 400), [-200, 0, 0], [1, 0, 0], [0, 1, 0]), [`세로→가로 모서리 90° ${r2(round)} 바퀴 ${r2(round)} 벌어짐 ${r2(round - 56)} 안쪽 ${r2(136 - 24 + 6 * PI)} 두께 3/3`]],
      ['45° 귀', new Kit().add('가로', cut(hollow(40, 40, 3), 300, undefined, [1, 0]), [0, 0, 0], [1, 0, 0], [0, 0, 1]).add('세로', cut(hollow(40, 40, 3), 300, [1, 0], undefined), [300, 0, 0], [0, 0, -1], [-1, 0, 0]), [`가로→세로 귀 90° ${r2(slope)} 바퀴 ${r2(slope)} 안쪽 ${r2(68 + 68 * Math.SQRT2)} 두께 3/3`]],
      ['단이 진 맞대기', new Kit().add('얇은판', P(200, 100, 6), [-100, 0, 2]).add('두꺼운판', P(200, 100, 10), [100, 0, 0]), ['얇은판→두꺼운판 맞대기 100/100 바퀴 212 두께 6/10']],
      ['V 홈', new Kit().add('왼판', ex([pts([-200, 0], [0, 0], [0, 2], [-8 * Math.tan(30 * DEG), 10], [-200, 10])], 100)).add('오른판', ex([pts([0, 0], [200, 0], [200, 10], [8 * Math.tan(30 * DEG), 10], [0, 2])], 100)), ['왼판→오른판 맞대기 100/100 바퀴 204 두께 10/10']],
      ['ㄱ자 귀', new Kit().add('선판', P(200, 6, 80), [0, 0, 8]).add('눕힌판', P(200, 100, 8), [0, 47, 0]), ['선판→눕힌판 귀 90° 200/200 바퀴 412 두께 6/8']],
      ['겹치기(앞과 뒤)', new Kit().add('위', P(100, 60, 5), [0, 0, 8]).add('아래', P(100, 200, 8), [30, 0, 0]), ['위→아래 겹치기 200/60 바퀴 260 두께 5/8']],
      ['기울인 판', new Kit().add('가새', P(80, 6, 120), [0, 0, 10 + 3 * Math.sin(30 * DEG)], [0, Math.sin(30 * DEG), Math.cos(30 * DEG)], [1, 0, 0]).add('판', P(300, 200, 10)), ['가새→판 모서리(선) 60~120° 80/80 바퀴 160 두께 6/10']],
      ['둥글린 끝', new Kit().add('리브', ex([[{ p: [-2, 0] }, { p: [2, 0], arc: [2, 1, true] }, { p: [3, 1] }, { p: [3, 50] }, { p: [-3, 50] }, { p: [-3, 1], arc: [-2, 1, true] }]], 100), [0, 50, 10], [0, -1, 0]).add('판', P(300, 200, 10)), ['리브→판 모서리 90° 100/100 바퀴 208 두께 6/10']],
      ['핀', new Kit().add('핀', rod(10, 60), [0, 0, -20]).add('판', plate([100, 80, 12], [0, 0, pts([10, 12], [10, 0])])), [`판→핀 모서리 90° ${r2(20 * PI)}/${r2(20 * PI)} 바퀴 ${r2(40 * PI)} 두께 12/20 끼움`]],
      ['볼트로 죈 판', new Kit().add('위', plate([80, 60, 8], [0, 0, pts([4.5, 8], [4.5, 0])]), [0, 0, 10]).add('아래', plate([80, 60, 10], [0, 0, pts([4.5, 10], [4.5, 0])])).add('볼트', screw({ stem: stem(8, 30), hex: { s: 13, k: 5 } }), [0, 0, -12]).add('너트', nut(13, 6.8, 6.5), [0, 0, -6.5]), [`위→아래 겹치기 280/${r2(9 * PI)} 바퀴 ${r2(280 + 9 * PI)} 두께 8/10 볼트`]],
      ['떨어진 틈', new Kit().add('리브', P(100, 6, 50), [0, 0, 10.3]).add('판', P(300, 200, 10)), []],
      ['파고든 관', new Kit().add('관', tube(12, 15, 200), [0, 0, 28]).add('몸통', tube(27, 30, 400), [-200, 0, 0], [1, 0, 0]), ['관·몸통 가장자리 없음']],
    ];
    const got = cases.map(([name, k]) => [name, weldsOf(k).said]);
    expect(got).toEqual(cases.map(([name, , want]) => [name, want]));
  });

  it('새들의 길이는 두 관이 만나는 곡선의 길이이고, 넓힌 틈은 놓친 이음을 찾는다', () => {
    const k = new Kit();
    let long = 0;
    const a = 60 * DEG;
    k.put(k.part('가지', (w) => {
      const c = coped(w, { r: 15, s: 12, R: 30, a, h: 200 });
      long = c.long;
      return c.solid;
    })).add('몸통', tube(27, 30, 400), [-200 * Math.sin(a), 0, -200 * Math.cos(a)], [Math.sin(a), 0, Math.cos(a)]);
    const [x, ...rest] = weldsOf(k).joints;
    expect([rest.length, x!.kind, x!.sides.length, x!.sides[0]!.long.toFixed(2), x!.angle.map((v) => Math.round(v / DEG))]).toEqual([0, 'saddle', 1, long.toFixed(2), [60, 127]]);
    // 0.012 in = 0.3 mm 뜬 리브
    const near = (): Kit => new Kit('inch').add('리브', P(4, 0.25, 2), [0, 0, 0.512]).add('판', P(12, 8, 0.5));
    expect([0.1, 0.5].map((gap) => weldsOf(near(), gap)).map((r) => r.joints.map((q) => q.sides.map((s) => s.long.toFixed(4))))).toEqual([[], [['4.0000', '4.0000']]]);
  });

  it('쪽 · 다리 길이 · 끊은 토막으로 용접 길이와 부피를 셈하고, 고친 판의 이음에 이어진다', () => {
    const make = (l: number): Kit => new Kit().add('리브', P(l, 6, 50), [0, 0, 10]).add('관', ex(hollow(40, 40, 3), 200), [120, 60, 10]).add('판', P(400, 300, 10));
    const first: Omit<WeldPick, 'on'> = { where: 'one', leg: null, bead: null, pitch: null };
    const table = (k: Kit) => {
      const r = weldsOf(k);
      const side = new Map(k.names.map((name, i): [string, FitSide] => [String(i), { no: i + 1, name, body: 0 }]));
      return weldRows(r, ['0', '1', '2'], side, String, 1, first);
    };
    const rows = table(make(210));
    expect(rows.map((x) => [x.no, x.a.name, x.b.name, x.pick.on, wheres(x)])).toEqual([[1, '리브', '판', true, ['one', 'all', 'round']], [2, '관', '판', true, ['one']]]);
    const [rib, post] = rows as [(typeof rows)[number], (typeof rows)[number]];
    // 210에서 50짜리 토막을 100마다: 0 · 100에서 시작한 둘. 160까지면 셋째는 250이 있어야 든다
    Object.assign(rib.pick, { where: 'all', leg: 6, bead: 50, pitch: 100 });
    expect([beads(210, rib.pick), beads(250, rib.pick), beads(50, rib.pick), beads(210, { bead: 50, pitch: 50 })]).toEqual([2, 3, 0, 0]);
    expect(weldOf(rib)).toEqual({ seam: 420, weld: 200, beads: 4, volume: 3600 });
    // 고른 쪽이 없는 이음은 있는 데까지
    Object.assign(post.pick, { where: 'all', leg: 3 });
    expect(weldOf(post)).toEqual({ seam: 160, weld: 160, beads: 0, volume: 720 });
    const s = weldSums(rows);
    expect(s).toEqual({ places: 2, seam: 580, weld: 360, volume: 4320, butt: 0, noLeg: 0, twice: 0 });
    expect(weldCost(s, { metre: 2.5, speed: 300 }, 1)).toEqual({ minutes: 1.2, money: 0.9 });
    // 리브가 길어지고 관을 끈 판: 정한 것은 그대로 이어지고, 없어진 이음은 센다
    post.pick.on = false;
    const kept = rows.map((x) => keptWeld(x, 1));
    const next = table(make(180));
    expect(carryWelds(next, [...kept, { ...kept[0]!, a: '없는 것/0' }], 1)).toEqual({ joined: 2, lost: 1 });
    expect(next.map((x) => [x.pick.on, x.pick.where, x.pick.leg, x.pick.bead])).toEqual([[true, 'all', 6, 50], [false, 'all', 3, null]]);
  });
});
