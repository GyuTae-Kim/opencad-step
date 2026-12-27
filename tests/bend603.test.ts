/** 603차: 굽힌 관을 앞 판과 견주기(src/app/bendtable.ts bendTurns)와 가공 견적의 소재(src/app/tubes.ts bentStock). 답은 관을 지은 표의 곧은 길이와 굽힘에서 바로 셈한다 */
import { describe, expect, it } from 'vitest';
import { bendTurns, type Tube } from '../src/app/bendtable';
import { quoteRows } from '../src/app/quote';
import { readTube } from '../src/app/tubes';
import { answersOf, opened } from './quotecheck';
import { StepText } from './stepText';
import { tube, type TubeSpec } from './tubetext';
import { sheetShape } from '../src/app/flatpaper';

const { PI } = Math;
const docOf = (t: TubeSpec): ReturnType<typeof opened> => {
  const w = new StepText();
  w.product('p', [tube(w, t)], w.context('mm'));
  return opened(w.bytes());
};
const bend = (angle: number, r: number, roll = 0): TubeSpec['bends'][number] => ({ angle, r, roll });

describe('603차 굽힌 관', () => {
  it('앞 판에서 달라진 굽힘만 말하고, 읽기 시작하는 끝이 바뀌어도 같은 관은 같다', () => {
    const read = (t: TubeSpec): Tube => {
      const d = docOf(t);
      const got = readTube(sheetShape(d as never, d.scene.meshes[0]!)!);
      if ('why' in got) throw new Error(got.why);
      return got;
    };
    const was: TubeSpec = { d: 20, wall: 2, straights: [80, 50, 120], bends: [bend(90, 40), bend(60, 40, 90)] };
    const turns = (now: TubeSpec, old = was) => bendTurns(read(now), read(old), 0.01, { stretch: null }).map((t) => `${t.what}${t.at ?? ''} ${t.was?.toFixed(3)} → ${t.now?.toFixed(3)}`);
    expect(turns(was)).toEqual([]);
    // 뒤집어 놓은 같은 관: 곧은 길이가 거꾸로 온다
    expect(turns({ ...was, straights: [120, 50, 80], bends: [bend(60, 40), bend(90, 40, 90)] })).toEqual([]);
    expect(turns({ ...was, straights: [80, 65, 120], bends: [bend(90, 40), bend(45, 40, 90)] })).toEqual(['feed1 50.000 → 65.000', `angle1 ${(PI / 3).toFixed(3)} → ${(PI / 4).toFixed(3)}`, `cut ${(250 + 100 * PI / 3).toFixed(3)} → ${(265 + 30 * PI).toFixed(3)}`]);
    expect(turns({ ...was, d: 25, straights: [80, 170], bends: [bend(90, 40)] })).toEqual(['d 20.000 → 25.000', 'bends 2.000 → 1.000', `cut ${(250 + 100 * PI / 3).toFixed(3)} → ${(250 + 20 * PI).toFixed(3)}`]);
  });

  it('가공 견적은 굽힌 관을 네모 덩어리가 아니라 펴서 자를 길이의 소재로 셈한다', () => {
    const long = 250 + 60 * PI;
    const cases: [TubeSpec, unknown[]][] = [
      [{ d: 25, wall: 2, straights: [80, 50, 120], bends: [bend(90, 60), bend(90, 60, 90)] }, ['tube', 2, [25, 21, long], undefined]],
      [{ d: 12, straights: [80, 50, 120], bends: [bend(90, 60), bend(90, 60, 180)], tilt: [0, 45] }, ['round', 2, [12, long + 6], undefined]],
      [{ w: 40, h: 20, corner: 4, wall: 2, straights: [80, 50, 120], bends: [bend(90, 60), bend(90, 60)] }, ['shape', 2, [20, 40, long], 40 * 20 - (4 - PI) * 16 - (36 * 16 - (4 - PI) * 4)]],
      // 609차: 두 쪽으로 굽힌 각봉은 판금으로도 읽히지만 펴면 겹친다. 그때 658 × 797 × 1045 덩어리로 적었다
      [{ w: 44, h: 13, straights: [500, 485, 55, 304, 211, 148, 402], bends: [bend(145, 136), bend(106, 127, 270), bend(76, 136, 270), bend(141, 120), bend(102, 155, 90), bend(128, 181, 180)] }, ['bar', 6, [13, 44, 2105 + ((145 * 136 + 106 * 127 + 76 * 136 + 141 * 120 + 102 * 155 + 128 * 181) * PI) / 180], undefined]],
    ];
    for (const [spec, want] of cases) {
      const d = docOf(spec);
      const [row] = quoteRows(d, answersOf(d));
      const x = row!.bodies[0]!;
      const round = (v: number): number => Number(v.toFixed(2));
      expect([x.form, x.bent, x.size.map(round), x.section === undefined ? undefined : round(x.section)]).toEqual([want[0], want[1], (want[2] as number[]).map(round), want[3] === undefined ? undefined : round(want[3] as number)]);
      // 관의 안쪽은 곧은 데마다 막힌 구멍으로 보이지만 뚫은 것이 아니다
      expect([row!.drilled, row!.bends]).toEqual([0, want[1]]);
    }
  });
});
