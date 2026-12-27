/**
 * 610차: 들어 올릴 때(src/app/lift.ts · liftask.ts) — 매달린 자세와 줄의 힘을 손으로 푼 값과, 무게중심 · 걸 자리 · 나사 구멍 찾기를 합성 조립의 표와 견준다. 무작위 견줌(용수철로 흘려 본 것)은 README의 610차 문단에 있다
 */
import { describe, expect, it } from 'vitest';
import { kindRows } from '../src/app/bom';
import type { StepDoc } from '../src/app/doc';
import { bestSets, G0, type Hang, hang, levelLengths, type Rig, touch, type V3 } from '../src/app/lift';
import { answerOf, candidates, careText, eyesOf, loadOf, searchSets, Solids, startUse, talkOf, tiltText } from '../src/app/liftask';
import { DEFAULT_DISPLAY, Fmt } from '../src/app/display';
import { findHoles, type HoleResult } from '../src/app/holes';
import { holeShape } from '../src/app/holetable';
import { bolt, Kit, plate, rod } from './fitcheck';
import { pts } from './solids';

const DEG = 180 / Math.PI;
const UP: V3 = [0, 0, 1];
const n = (v: number, by = 3): number => Number(v.toFixed(by)) + 0;
/** 기운 각과, 줄마다 받는 힘(kg) · 가장 큰 힘(kg) */
const say = (points: V3[], rig: Rig, g: V3, kg = 100): unknown[] => {
  const x = hang(points, rig, g, kg, UP);
  return typeof x === 'string' ? [x] : [n(x.tilt * DEG, 2), x.pulls.map((p) => (p.now === null ? null : n(p.now / G0, 2))), x.pulls.map((p) => n(p.most / G0, 2)), ...(x.loose ? ['멈출 자세 없음'] : [])];
};
const hook = (...long: number[]): Rig => ({ hang: 'hook', long });
const beam = (...long: number[]): Rig => ({ hang: 'beam', long });

describe('610차 들어 올릴 때', () => {
  it('매달린 자세와 줄의 힘: 손으로 푼 값', () => {
    const two: V3[] = [[-300, 0, 0], [300, 0, 0]];
    const four: V3[] = [[-300, -400, 0], [300, -400, 0], [300, 400, 0], [-300, 400, 0]];
    // 훅은 두 점의 위 √(1000² − 300²) = 953.94. 무게중심이 100 비키면 훅에서 (100, −1153.94)를 보는 쪽이 연직이 된다
    const high = Math.sqrt(1000 ** 2 - 300 ** 2);
    const each = 50 / (high / 1000);
    const got = {
      가운데: say(two, hook(1000, 1000), [0, 0, -200]),
      '100 비킴': (say(two, hook(1000, 1000), [100, 0, -200]) as [number])[0],
      // 두 점을 잇는 축의 앞으로 50 비키면 축 둘레로 돈다
      '앞으로 50': (say(two, hook(1000, 1000), [0, 50, -200]) as [number])[0],
      '걸 자리보다 높음': (say(two, hook(1000, 1000), [0, 1, 200]) as [number])[0],
      '선 위': say(two, hook(1000, 1000), [100, 0, 0])[3],
      // 무게중심이 두 점 밖이면 하나에만 매달린다: 점 (300, 0)에서 (700, −100)을 보는 쪽
      '밖(들보)': say(two, beam(500, 500), [1000, 0, -100]),
      '들보에 1 : 3': say(two, beam(500, 500), [150, 0, -100]),
      '짧은 줄': say(two, hook(200, 200), [0, 0, -200]),
      '하나': say([[0, 0, 0]], hook(500), [100, 0, -100]),
      '같은 자리': say([[0, 0, 0], [0, 0, 0]], hook(500, 500), [0, 0, -100]),
      // 넷이 다 팽팽하면 하나로 정해지지 않고, 마주 보는 두 줄이 다 받을 수 있다: 귀까지 500, 훅까지 √(1000² − 500²)
      넷: say(four, hook(1000, 1000, 1000, 1000), [0, 0, -300]),
    };
    expect(got).toEqual({
      가운데: [0, [n(each, 2), n(each, 2)], [n(each, 2), n(each, 2)]],
      '100 비킴': n(Math.atan(100 / (high + 200)) * DEG, 2), '앞으로 50': n(Math.atan(50 / 200) * DEG, 2), '걸 자리보다 높음': n(180 - Math.atan(1 / 200) * DEG, 2), '선 위': '멈출 자세 없음',
      '밖(들보)': [n(Math.atan(7) * DEG, 2), [0, 100], [0, 100]], '들보에 1 : 3': [0, [25, 75], [25, 75]], '짧은 줄': ['short'], 하나: [45, [100], [100]], '같은 자리': ['same'],
      넷: [0, [null, null, null, null], Array.from({ length: 4 }, () => expect.closeTo(50 / Math.sqrt(0.75), 0))],
    });
    // 줄 넷이 다 팽팽하면 셋이나 둘로 버티는 것마다 다르다. 줄 3은 길이가 (900, 900, 918, 918)이고 줄 1 · 2 · 3이 76.64 · 0.32 · 85.80을 받을 때 가장 크다(따로 푼 값)
    const crate: V3[] = [[-280, -160, 40], [280, -160, 40], [280, 160, 40], [-280, 160, 40]];
    const most = (x: unknown[]): unknown => x[2];
    expect(most(say(crate, hook(900, 900, 900, 900), [12.933, 4.455, 78.604], 152.23))).toEqual([78.66, 81.06, 85.8, 78.66].map((x) => expect.closeTo(x, 1)));
    // 들보: 무게중심이 걸 자리의 면에 있으면 가로 자리로만 나뉜다. 한가운데면 마주 보는 둘이 반씩, 비키면 가까운 둘이 반까지
    expect(most(say(four, beam(500, 500, 500, 500), [0, 0, -0.5]))).toEqual([50, 50, 50, 50].map((x) => expect.closeTo(x, 1)));
    expect(most(say(four, beam(500, 500, 500, 500), [150, 0, -0.5]))).toEqual([25, 50, 50, 25].map((x) => expect.closeTo(x, 1)));
    // 훅을 무게중심의 바로 위에 두는 길이면 기울지 않는다(걸 자리의 높이가 달라도)
    const odd: V3[] = [[-300, -400, 0], [350, -380, 60], [40, 500, -30]];
    const g: V3 = [60, -50, -200];
    expect([hang(odd, hook(...levelLengths(odd, 'hook', g, UP, 900)), g, 80, UP), hang(odd, beam(...levelLengths(odd, 'beam', g, UP, 900)), g, 80, UP)].map((x) => n((x as Hang).tilt * DEG, 4))).toEqual([0, 0]);
    // 줄이 닿는 데: 꿰뚫는 판과, 줄의 반지름 안에 드는 모서리
    const wall = [5, -10, 30, 5, 10, 30, 5, 0, 60];
    expect([touch(wall, [0, 0, 0], [10, 0, 80], 0, 0)?.at, touch(wall, [0, 0, 0], [0, 0, 80], 0, 4), touch(wall, [0, 0, 0], [0, 0, 80], 0, 6)?.tri]).toEqual([expect.closeTo(Math.hypot(5, 40), 6), null, 0]);
    // 줄의 끝이 넓은 면의 3 앞에서 멎는다: 꿰뚫지도 변에 다가가지도 않지만 반지름 4의 줄은 닿는다
    const lid = [-90, -90, 83, 90, -90, 83, 0, 90, 83];
    expect([touch(lid, [0, 0, 0], [0, 0, 80], 0, 4)?.at, touch(lid, [0, 0, 0], [0, 0, 80], 0, 2)]).toEqual([80, null]);
  });

  /** 받침(위에 M12 밑구멍 넷과 M8 둘)과 그 위에 얹은 덩이. 구멍 하나에는 볼트가 끼워져 있다 */
  const base = (unit: 'mm' | 'inch' = 'mm', filled = false): StepDoc => {
    const s = unit === 'inch' ? 1 / 25.4 : 1;
    const at = [[-180, -80, 5.1], [180, -80, 5.1], [180, 80, 5.1], [-180, 80, 5.1], [-60, -80, 3.4], [60, -80, 3.4]] as const;
    const k = new Kit(unit).add('Base', plate([400 * s, 200 * s, 40 * s], ...at.map(([x, y, r]): [number, number, ReturnType<typeof pts>] => [x * s, y * s, pts([r * s, 40 * s], [r * s, 15 * s], [0, 12 * s])])));
    k.add('Motor', rod(50 * s, 100 * s), [100 * s, 0, 40 * s]);
    if (filled) k.add('Bolt', bolt(5 * s, 20 * s, 9 * s, 8 * s), [-180 * s, -80 * s, 20 * s]);
    return { ...k.load(), density: null, explode: 0 } as unknown as StepDoc;
  };
  const found = (d: StepDoc): Map<Float32Array, HoleResult> => new Map(d.scene.meshes.map((m) => [m.positions, findHoles(holeShape(m, d.faces, d.edges)!)]));
  const all = (): boolean => true;

  it('무게를 모르는 부품이 있으면 무게중심을 내지 않고, 넣은 무게와 고른 재질을 섞어도 표의 값이다', () => {
    const d = base();
    const none = loadOf(d, kindRows(d), all, new Map());
    expect([none.kg, none.g, none.kinds.map((k) => [k.name, k.kg])]).toEqual([null, null, [['Base', null], ['Motor', null]]]);
    // 모터의 무게만 넣으면 아직 모른다
    const motor = none.kinds[1]!.no;
    expect(loadOf(d, kindRows(d), all, new Map([[motor, 30]])).kg).toBeNull();
    d.density = 7850;
    // 받침: 400 × 200 × 40에서 구멍 여섯(원기둥 25와 원뿔 3). 이 시험의 장면은 곡면을 적분하지 않은 삼각형의 부피라 구멍이 조금 작다
    const hole = (r: number): number => Math.PI * r * r * 26;
    const holes = [[-180, -80, 5.1], [180, -80, 5.1], [180, 80, 5.1], [-180, 80, 5.1], [-60, -80, 3.4], [60, -80, 3.4]] as const;
    const volume = 400 * 200 * 40 - holes.reduce((m, [, , r]) => m + hole(r), 0);
    const steel = volume * 7850e-9;
    const middle = [0, 0 - holes.reduce((m, [, y, r]) => m + y * hole(r), 0) / volume];
    const x = loadOf(d, kindRows(d), all, new Map([[motor, 30]]));
    expect([x.kg, x.g, x.kinds.map((k) => k.from)]).toEqual([expect.closeTo(steel + 30, 1), [expect.closeTo((100 * 30) / (steel + 30), 1), expect.closeTo((middle[1]! * steel) / (steel + 30), 1), expect.any(Number)], ['picked', 'typed']]);
    // 숨긴 부품은 들지 않는다. 인치 파일도 같은 kg과 mm
    const only = loadOf(d, kindRows(d), (id) => id === d.scene.meshes[0]!.id, new Map());
    const inch = base('inch');
    inch.density = 7850;
    const y = loadOf(inch, kindRows(inch), all, new Map([[motor, 30]]));
    expect([only.pieces, only.kg, y.kg, y.g]).toEqual([1, expect.closeTo(steel, 1), expect.closeTo(x.kg!, 3), x.g!.map((v) => expect.closeTo(v, 2))]);
  });

  it('위를 보는 빈 나사 구멍에서 덜 기우는 둘과 넷을 찾고, 볼트가 끼워진 구멍은 뺀다', () => {
    const d = base('mm', true);
    d.density = 7850;
    const load = loadOf(d, kindRows(d), all, new Map());
    const solids = new Solids(d, load.ids);
    const eyes = eyesOf(d, found(d), all);
    const use = { ...startUse(load.box), long: 600 };
    const { list, filled } = candidates(eyes, use.up, solids);
    expect([list.map((e) => `${e.hole!.sizes.join('/')} ${e.at.map((v) => n(v, 1)).join()} ${n(e.hole!.deep, 1)}`).sort(), filled]).toEqual([['M12 -180,80,40 25', 'M12 180,-80,40 25', 'M12 180,80,40 25', 'M8 -60,-80,40 25', 'M8 60,-80,40 25'], 1]);
    // 14 mm는 M14로도 M16의 밑구멍으로도 맞는다: 둘 다 적는다
    const both = { ...new Kit().add('Base', plate([80, 80, 40], [0, 0, pts([7, 40], [7, 10], [0, 6])])).load(), density: null, explode: 0 } as unknown as StepDoc;
    expect(eyesOf(both, found(both), all).map((e) => e.hole!.sizes)).toEqual([['M14', 'M16']]);
    const got = searchSets(eyes, load as Parameters<typeof searchSets>[1], use, solids);
    // 다섯에서 넷: 다섯 짝 모두를 앱과 따로 늘어놓은 가장 작은 기울기와 같다
    const points = got.holes.map((e) => e.at);
    const best = points.map((_, skip) => hang(points.filter((_q, i) => i !== skip), hook(600, 600, 600, 600), load.g!, load.kg!, UP)).reduce((m, x) => (typeof x === 'string' || x.pulls.some((p) => p.now === 0) ? m : Math.min(m, x.most)), Infinity);
    expect([got.sets.map((x) => x.count), got.cut, n(got.sets[1]!.list[0]!.hang.most, 6)]).toEqual([[2, 4], [], n(best, 6)]);
    expect(got.sets[0]!.list.every((x, i, l) => !i || Math.round(x.hang.most * DEG * 10) >= Math.round(l[i - 1]!.hang.most * DEG * 10))).toBe(true);
    expect(bestSets(points, 2, () => hook(100, 100), load.g!, load.kg!, UP, 5).every((x) => x.at.length === 2)).toBe(true);
  });

  it('한도를 넘은 줄, 줄이 닿는 부품, 축과 반대로 당기는 줄을 말하고, 비운 한도는 말하지 않는다', () => {
    const d = base();
    d.density = 7850;
    const load = loadOf(d, kindRows(d), all, new Map());
    const solids = new Solids(d, load.ids);
    const top = eyesOf(d, found(d), all).filter((e) => e.hole!.sizes[0] === 'M12');
    const talk = talkOf(d, new Fmt('mm', DEFAULT_DISPLAY, 'ko-KR'));
    const name = (id: string): string => ['Base', 'Motor'][d.scene.meshes.findIndex((m) => m.id === id)]!;
    const use = { ...startUse(load.box), long: 600, thick: 10 };
    const ok = answerOf(top, load, use, [], solids);
    const care = (x: typeof ok, u = use): string[] => (typeof x === 'string' ? [x] : careText(x, u, talk, name).map((l) => l.join(' ')));
    // 모터의 윗면이 걸 자리보다 높아 짧은 줄은 모터에 닿는다
    const low = answerOf(top, load, { ...use, long: 215 }, [], solids);
    const tight = { ...use, eye: 5, sling: 1000, tilt: 0.5, shake: 1.5 };
    const over = answerOf(top, load, tight, [], solids);
    expect([care(ok), care(low).filter((s) => s.startsWith('줄이 부품에 닿음: ')).length > 0 && care(low).filter((s) => s.startsWith('줄이 부품에 닿음: ')).every((s) => s.endsWith('Motor')), care(over, tight)]).toEqual([[], true, ['걸이 하나가 버티는 값보다 큼(5 kg): 1, 2, 3, 4', expect.stringMatching(/^기울기의 한도보다 큼\(0\.5°\)$/)]]);
    if (typeof ok === 'string' || typeof over === 'string') throw new Error('답 없음');
    expect(over.lines[0]!.most / ok.lines[0]!.most).toBeCloseTo(1.5, 9);
    // 축 방향과 옆 방향의 제곱의 합은 힘의 제곱, 위를 보는 구멍이라 축에서 벗어난 각은 기울지 않았을 때 90° − 수평에서의 각
    expect(ok.lines.every((l) => Math.abs(Math.hypot(l.pull!, l.side!) - l.most) < 1e-9)).toBe(true);
    // 옆구리의 구멍에 걸면 줄이 부품 속으로 간다: 축을 거꾸로 둔 것
    const back = answerOf(top.slice(0, 2).map((e) => ({ ...e, axis: [0, 0, -1] as V3 })), load, use, [], solids);
    expect(care(back).some((s) => s === '걸이의 축과 반대쪽으로 당겨 부품 속을 지나는 줄: 1, 2')).toBe(true);
    expect([answerOf([], load, use, [], null), answerOf(top, { ...load, kg: null, g: null }, use, [], null), tiltText((answerOf(top.slice(0, 1), load, use, [], null) as { hang: Hang }).hang, talk.f)]).toEqual(['few', 'weight', expect.stringMatching(/기울어 멈춤$|^넘어감/)]);
  });
});
