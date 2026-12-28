/**
 * 612차: 앞 차수들의 자를 새 씨로 돌려 걸린 결함 넷. 답은 지은 치수에서 바로 낸다(실제 CAD 파일 아님)
 * - 틈을 둔 굽은 테두리의 용접 길이(weld.ts touch · wallOf) · 테두리가 맞지 않는 원기둥 벽(holes.ts) · 바늘 삼각형의 금에서 잰 남은 살(millrest.ts) · 먼 자리에서 짧아지던 곧은 데(tubes.ts)
 */
import { describe, expect, it } from 'vitest';
import { planOf, type Tube } from '../src/app/bendtable';
import { readTube } from '../src/app/tubes';
import { weldAsk } from '../src/app/weldtable';
import { Moved } from './centercheck';
import { Kit, plate } from './fitcheck';
import { boxed, milled, millOne, round } from './millcheck';
import { cutOff } from './quotecheck';
import { pts, revolve } from './solids';
import { tryTorch } from './torchcheck';
import { tube } from './tubetext';
import { hollow, weldsOf } from './weldcheck';

const PI = Math.PI;
const pipe = (s: number, r: number, h: number) => (w: Moved): number => revolve(w, pts([s, 0], [r, 0], [r, h], [s, h]));
/** 45° 귀로 만난 모 둥근 각관 둘. 자른 면의 법선으로 틈만큼 뗀다 */
const miter = (ring: ReturnType<typeof hollow>, l: number, gap: number): Kit => {
  const cut = (lo?: [number, number], hi?: [number, number]) => (w: Moved): number => cutOff(ring, l, lo, hi)(w)[0]!;
  const g = gap * Math.SQRT1_2;
  return new Kit().add('가로', cut(undefined, [1, 0]), [-l - g, 0, g], [1, 0, 0], [0, 0, 1]).add('세로', cut([1, 0]), [0, 0, 0], [0, 0, -1], [-1, 0, 0]);
};

describe('612차 앞 차수의 자에서 나온 결함', () => {
  it('틈을 두고 맞댄 관과 귀의 용접 길이가 한 바퀴 다 나온다', () => {
    // 둘레의 처짐보다 큰 틈: 전에는 관 둘레의 반(42.6 mm)만 나왔다
    const butt = weldsOf(new Kit().add('위', pipe(12.23, 15.1, 80), [0, 0, 0.08]).add('밑', pipe(12.23, 15.1, 80), [0, 0, 0], [0, 0, -1])).joints;
    // 귀: 곧은 두 쪽은 √2배, 둥근 모는 짧은 반지름 r · 긴 반지름 √2r인 타원의 1/4 넷(한 바퀴 = 4√2r E(1/2), E(1/2) = 1.3506438810)
    const [w, h, r] = [70, 60, 14];
    const want = 2 * (h - 2 * r) + 2 * Math.SQRT2 * (w - 2 * r) + 4 * Math.SQRT2 * r * 1.350643881;
    const corner = weldsOf(miter(hollow(w, h, 7, r), 300, 0.45), 0.5).joints;
    // 짧고 굵은 관은 안쪽의 맞은편 벽이 가운데를 지나서야 있다
    const stub = weldsOf(miter(hollow(70, 60, 4, 8), 110, 0)).joints;
    const own = 2 * (60 - 16) + 2 * Math.SQRT2 * (70 - 16) + 4 * Math.SQRT2 * 8 * 1.350643881;
    expect([butt, corner, stub].map((l) => l.length)).toEqual([1, 1, 1]);
    expect(butt[0]!.round).toBeCloseTo(2 * PI * 15.1, 3);
    expect(corner[0]!.round).toBeCloseTo(want, 3);
    expect(stub[0]!.round).toBeCloseTo(own, 3);
  });

  it('바탕 곡면의 폭을 벗어나 테두리가 맞지 않는 원기둥 벽이 있어도 구멍과 이음을 찾는 셈이 멈추지 않는다', () => {
    // 스플라인으로 적은 원기둥은 ±99에서 끝난다(solids.ts): 폭 332의 관을 45°로 자르면 뾰족한 쪽의 네 모가 그 밖에 놓인다
    const k = new Kit();
    k.w.form = 'B-스플라인';
    k.add('관', (w) => cutOff(hollow(332, 282, 5.8, 12), 560, [1, 0])(w)[0]!).add('판', pipe(5, 20, 10), [0, 0, 900]);
    expect(weldsOf(k).joints).toEqual([]);
  });

  it('바닥에서 비스듬히 잰 살은 옆벽의 삼각형을 나눈 금에서 멈추지 않는다', () => {
    const cuts = [
      { loop: round(-26.525, -3.7, 8.6), deep: 10.5 },
      { loop: boxed(26.525, 0.2, 22, 19.6), deep: 16.3 },
      { loop: boxed(-30.125, -2.6, 30, 47.8, 4.1), deep: 9.3, under: true as const },
      { loop: round(-15.5 + 51.55, 33.1, 2.2), side: 1, thru: { side: 3, far: 106.1 } },
    ];
    const got = millOne((v) => milled(v, boxed(0, 0, 106.1, 103.1), 37.4, cuts), new Moved()).items.find((x) => x.what === 'slot' && Math.abs(x.size - 30) < 1e-3);
    // 밑에서 판 포켓의 바닥(9.3)에서 위에서 판 막힌 구멍의 바닥(26.9)까지. 전에는 바깥 옆벽까지 비스듬히 14.07이라 했다
    expect([got?.near?.toFixed(3), got?.skew ?? false]).toEqual(['17.600', false]);
  });

  it('먼 자리에 놓인 관의 곧은 데가 지은 길이 그대로다', () => {
    const spec = { d: 0.8, wall: 0.11, straights: [0.4, 2.4, 0.4, 0], bends: [{ angle: 180, r: 0.55 }, { angle: 180, r: 1.9, roll: 180 }, { angle: 30, r: 2.4 }] };
    // 조립의 자리가 아니라 좌표에 바로 적은 먼 자리(z축과 x축을 돌림)
    const [ca, sa, cb, sb] = [Math.cos(0.3), Math.sin(0.3), Math.cos(0.5), Math.sin(0.5)];
    const k = new Kit('inch').add('관', (w) => {
      w.m = [[cb * ca, -sa, sb * ca], [cb * sa, ca, sb * sa], [-sb, 0, cb]];
      w.o = [609.7965503, -545.7389418, -2.1651148];
      return tube(w, spec);
    });
    const s = weldAsk(k.load() as never, () => true, 0.1).ask.shapes[0]!;
    const p = planOf(readTube({ ...s, mm: 25.4 } as never) as Tube);
    const feeds = [...p.rows.map((x) => x.feed), p.tail];
    if (feeds[0]! < 1e-3) feeds.reverse();
    // 전에는 첫 곧은 데가 7e-5인치 짧았다: 삼각형에서 잰 각으로 돌린 자리에서 쟀다
    expect(feeds.map((v, i) => Math.abs(v - spec.straights[i]!) < 1e-9)).toEqual([true, true, true, true]);
  });

  it('이음을 따라갈 때의 자세로는 나갈 수 없어도, 손잡이를 돌려 쥐고 따로 넣으면 되는 토막은 댈 수 있는 데다', () => {
    // 뚜껑이 반쯤 덮인 상자 안의 리브. 벽을 지난 뒤의 14 mm는 손잡이가 뚜껑 밑으로 들어간 자세로 걸어 나올 길이 없지만, 뚜껑이 없는 쪽을 보고 다시 넣으면 된다
    const box = (x: number, y: number, z: number) => plate([x, y, z]);
    const k = new Kit().add('판', box(360, 300, 10)).add('리브', box(50.2, 11, 82.9), [45.1, 0, 10]).add('벽', box(9.5, 7.3, 101), [49.55, 37.05, 10.5]).add('뚜껑', box(129.1, 284.2, 6), [-83.2, 0, 236.3]);
    for (const s of [1, -1]) k.add(`옆벽${s}`, box(6, 272.2, 225.3), [144.75 * s, 0, 10.5]).add(`앞뒤벽${s}`, box(295.6, 6, 225.3), [0, 139.05 * s, 10.5]);
    const { said } = tryTorch(k, ['리브', '판'], { wide: 20.6, long: 63.5, reach: 12.1, bend: 90, neck: 15.4, neckLong: 79.1, grip: 41.2, gripLong: 92.9, side: 10, run: 45, gap: 1 }, 1, (a) => a.seams.forEach((j) => j.sides.splice(1)));
    expect(said).toEqual(['리브→판 1: ok 0~23.4 · no 23.4~35.8 먼저 벽 · ok 35.8~50.2']);
  });
});
