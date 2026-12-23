/**
 * 561차: 구멍 표의 벽에 난 틈을 하나씩 가려 읽는다 — 저마다 다르게 멈춘 키 홈 · 겹친 구멍과 키 홈이 한 벽에 · 끝끼리 맞물린 구멍 · 단을 함께 지나는 키 홈 · 기울거나 둥근 여는 면.
 * 답을 손으로 아는 합성 STEP이다(실제 CAD 파일 아님). 겉모습이 비슷하지만 달리 세야 하는 것도 함께
 */
import { describe, expect, it } from 'vitest';
import { stepEdgeIndex, stepFaceIndex } from '../../src/app/docmake';
import { findHoles, type Hole } from '../../src/app/holes';
import { holeShape } from '../../src/app/holesview';
import { stepToScene } from '../../src/scene';
import { bar, barrel, carved, disc, slope, type Cap, type Cut } from '../cellText';
import { Rounded } from '../faceText';
import { StepText, type P3 } from '../stepText';

const n = (v: number, digits: number): string => String(Number(v.toPrecision(digits)));
const line = (x: Hole, digits: number): string =>
  [
    `Ø${n(x.d, digits)} ${x.meets ? '만남' : x.through ? '관통' : '막힘'}${x.overlaps ? ' 겹침' : ''} ${x.approx ? '≈' : ''}${n(x.depth, digits)}`,
    ...x.steps.map((s) => `${s.kind} ${n(s.d, digits)}${s.n! > 1 ? ` ×${s.n}` : ''}${s.depth === undefined ? '' : ` ${n(s.depth, digits)}`}`),
    ...(x.bottom ? [x.bottom] : []),
  ].join(' | ');
/** 60 × 34 × 10 덩어리에서 깎아 낸 자리들의 구멍 줄 */
const find = (cuts: readonly Cut[], { caps = [], w = new StepText(), digits = 6 }: { caps?: readonly [Cap?, Cap?]; w?: StepText; digits?: number } = {}): string[] => {
  w.product('part', [carved(w, [-30, -17, 30, 17], cuts, caps)], w.context());
  const s = stepToScene(w.bytes(), { name: 'a.stp' });
  expect(s.meshes.map((m) => m.closed)).toEqual([true]);
  const r = findHoles(holeShape(s.meshes[0]!, stepFaceIndex(s)!, stepEdgeIndex(s))!);
  return [...r.holes.map((x) => line(x, digits)).sort(), ...r.skips.map((x) => `세지 않음 ${x.why}`)];
};
const ALL = [0, 10] as const;
/** 원점 구멍(반지름 r)에서 각 turn 쪽으로 축에서 deep까지 판 폭 w의 홈 */
const slot = (turn: number, z: Cut['z'], { w = 2, deep = 6.5, x = 0, round }: { w?: number; deep?: number; x?: number; round?: 'end' } = {}): Cut => bar(x, 0, turn, 2, deep, w, z, round);
const hole = (z: Cut['z'] = ALL, x = 0, r = 5): Cut => disc(x, 0, r, z);
/** 기울여 멀리 놓는 글쓴이 */
class Far extends StepText {
  private turn([x, y, z]: P3): P3 {
    const [c, s] = [Math.cos(0.4), Math.sin(0.4)];
    return [x, c * y - s * z, s * y + c * z];
  }
  override pt(p: P3): number {
    const [x, y, z] = this.turn(p);
    return super.pt([x + 50_000, y - 20_000, z + 30_000]);
  }
  override dir(d: P3): number {
    return super.dir(this.turn(d));
  }
}

describe('키 홈 여럿(561차)', () => {
  it('길이가 저마다 다른 홈 둘 · 셋을 따로 적고, 끝에서 끝까지 난 것 → 긴 것 → 넓은 것 차례다', () => {
    expect(find([hole(), slot(0.4, [4, 10]), slot(2.5, [7, 10])])).toEqual(['Ø10 관통 10 | key 2 6 | key 2 3']);
    // 찾은 차례와 상관없다
    expect(find([hole(), slot(2.5, [7, 10]), slot(0.4, [4, 10])])).toEqual(['Ø10 관통 10 | key 2 6 | key 2 3']);
    expect(find([hole(), slot(4, [0, 3], { w: 1.5 }), slot(0.4, [2, 7]), slot(2.2, ALL)])).toEqual(['Ø10 관통 10 | key 2 | key 2 5 | key 1.5 3']);
  });

  it('같은 자리 양 끝에서 저마다 멈춘 홈은 둘이다', () => {
    const both = (a: number, b: number): Cut => ({ ...slot(1, ALL), spans: [[0, a], [b, 10]] });
    expect(find([hole(), both(3, 6)])).toEqual(['Ø10 관통 10 | key 2 4 | key 2 3']);
    expect(find([hole(), both(3, 7)])).toEqual(['Ø10 관통 10 | key 2 ×2 3']);
  });

  it('기울여 멀리 놓은 부품에서도 멈춘 홈의 길이는 식에서 읽는다', () => {
    expect(find([hole(), slot(0.4, [2, 10]), slot(2.5, [5, 10], { round: 'end' })], { w: new Far(), digits: 8 })).toEqual(['Ø10 관통 10 | key 2 8 | key 2 5']);
  });

  it('카운터보어의 두 벽을 함께 지나는 홈은 하나고, 멈춘 길이는 단을 넘어 잰다', () => {
    const cb = [hole([0, 4], 0, 4), hole([4, 10], 0, 6)];
    expect(find([...cb, slot(0.3, ALL, { deep: 8 })])).toEqual(['Ø8 관통 10 | bore 12 6 | key 2']);
    expect(find([...cb, slot(0.3, [2, 10], { deep: 8 })])).toEqual(['Ø8 관통 10 | bore 12 6 | key 2 8']);
    expect(find([...cb, slot(0.3, ALL, { deep: 8 }), slot(3, ALL, { deep: 8 })])).toEqual(['Ø8 관통 10 | bore 12 6 | key 2 ×2']);
    // 홈 바닥이 가는 쪽 지름보다 멀어도 넓은 쪽 지름 안이면 홈이다
    expect(find([hole([0, 4], 0, 2.5), hole([4, 10], 0, 6), slot(0.3, [2, 10], { deep: 7.5 })])).toEqual(['Ø5 관통 10 | bore 12 6 | key 2 8']);
  });

  it('안쪽 넓은 방을 사이에 둔 한 줄의 홈도 하나고, 방으로 이어지지 않으면 둘이다', () => {
    const room = [{ ...hole(ALL, 0, 4), spans: [[0, 3], [7, 10]] as [number, number][] }, hole([3, 7], 0, 7)];
    expect(find([...room, slot(0.3, ALL, { deep: 5.5 })])).toEqual(['Ø8 관통 10 | groove 14 4 | key 2']);
    expect(find([...room, { ...slot(0.3, ALL, { deep: 5.5 }), spans: [[0, 2], [8, 10]] }])).toEqual(['Ø8 관통 10 | groove 14 4 | key 2 ×2 2']);
  });
});

describe('겹친 구멍(561차)', () => {
  it('겹친 구멍과 키 홈이 한 벽에 있어도 저마다 읽는다', () => {
    expect(find([hole(ALL, -3), hole(ALL, 3), slot(1.6, [6, 10], { x: 3 })])).toEqual(['Ø10 관통 겹침 10', 'Ø10 관통 겹침 10 | key 2 4']);
    expect(find([hole([2, 10], -3), hole([5, 10], 3), slot(3, [2, 10], { x: -3 }), slot(0, [7, 10], { x: 3 })])).toEqual(['Ø10 막힘 겹침 5 | key 2 3 | flat', 'Ø10 막힘 겹침 8 | key 2 | flat']);
  });

  it('셋이 서로 겹쳐 저마다 다른 깊이로 멈추면 한 줄이 두 이웃에 걸친다', () => {
    const three = (a: number, b: number, c: number): Cut[] => [disc(-3, 0, 5, [a, 10]), disc(3, 0, 5, [b, 10]), disc(0, 6, 5, [c, 10])];
    for (const [a, b, c] of [[7, 4, 1], [1, 4, 7], [4, 1, 7], [1, 7, 4]] as const) expect(find(three(a, b, c))).toEqual(['Ø10 막힘 겹침 3 | flat', 'Ø10 막힘 겹침 6 | flat', 'Ø10 막힘 겹침 9 | flat']);
  });

  it('양쪽에서 뚫어 같은 높이에서 끝끼리 맞물린 구멍은 저마다 막힌 구멍이다', () => {
    expect(find([hole([0, 5], -3), hole([5, 10], 3)])).toEqual(['Ø10 막힘 겹침 5 | flat', 'Ø10 막힘 겹침 5 | flat']);
    expect(find([hole([0, 6], -4), hole([6, 10], 0), hole([0, 6], 7)])).toEqual(['Ø10 막힘 겹침 4 | flat', 'Ø10 막힘 겹침 6 | flat', 'Ø10 막힘 겹침 6 | flat']);
  });

  it('이웃이 카운터보어의 단까지 잘라 먹어도 단과 속 구멍을 한 구멍으로 읽는다', () => {
    expect(find([hole([6, 10], -4), hole([0, 6], -4, 3), hole(ALL, 4)])).toEqual(['Ø10 관통 겹침 10', 'Ø6 관통 겹침 10 | bore 10 4']);
    expect(find([hole([6, 10], -4), hole([0, 6], -4, 3), hole([3, 10], 4)])).toEqual(['Ø10 막힘 겹침 7 | flat', 'Ø6 관통 겹침 10 | bore 10 4']);
  });

  it('소수 셋째 자리로 적은 파일에서도 같은 답', () => {
    expect(find([hole([2, 10], -3.1237), hole([5, 10], 3.0871), slot(2.9, [4, 10], { x: -3.1237, w: 0.8, round: 'end' })], { w: new Rounded(3), digits: 3 })).toEqual(['Ø10 막힘 겹침 5 | flat', 'Ø10 막힘 겹침 8 | key 0.8 6 | flat']);
  });
});

describe('기울거나 둥근 여는 면(561차)', () => {
  it('기운 윗면에서 겹친 구멍의 깊이는 저마다 가장 긴 쪽이다', () => {
    // 윗면 z = 10 + 0.2x + 0.1y: 중심 x의 구멍은 10 + 0.2x + 5√0.05
    const top = (x: number): string => n(10 + 0.2 * x + 5 * Math.hypot(0.2, 0.1), 6);
    const caps = [, slope(10, 0.2, 0.1)] as const;
    expect(find([hole(ALL, -7), hole(), hole(ALL, 7)], { caps })).toEqual([0, 7, -7].map((x) => `Ø10 관통 겹침 ${top(x)}`));
    // 단을 함께 지나 z = 2에서 멈춘 홈: 바깥 귀퉁이 (8, 1)의 윗면까지
    expect(find([hole([0, 4], 0, 4), hole([4, 10], 0, 6), slot(0, [2, 10], { deep: 8 })], { caps: [, slope(16, 0.2, 0.1)] })).toEqual([`Ø8 관통 ${n(16 + 6 * Math.hypot(0.2, 0.1), 6)} | bore 12 ${n(12 + 6 * Math.hypot(0.2, 0.1), 6)} | key 2 15.7`]);
  });

  it('관의 옆면에 줄줄이 겹쳐 뚫으면 가장 긴 쪽이 이웃에 먹힌 가운데 구멍도 양옆과 같은 깊이다', () => {
    // 바깥 반지름 25 · 안 18, 축은 z = -15. 구멍은 관 축에서 5까지 벌어지므로 10 - (√(18² - 5²) - 15)
    const want = 25 - Math.sqrt(18 ** 2 - 25);
    const got = find([hole(ALL, -7), hole(), hole(ALL, 7)], { caps: [barrel(-15, 18), barrel(-15, 25)] });
    expect(got.map((x) => x.replace(/[\d.]+$/, ''))).toEqual(Array(3).fill('Ø10 관통 겹침 ≈'));
    for (const x of got) expect(Math.abs(Number(/[\d.]+$/.exec(x)![0]) - want)).toBeLessThan(1e-3);
  });
});

describe('구멍 · 키 홈이 아닌 것(561차)', () => {
  it('겹친 장원 · 옆으로 열린 자리 · 긴 홈으로 이어진 두 구멍은 구멍 줄에 섞지 않는다', () => {
    const oval = (z: Cut['z']): Cut => bar(3, 0, 0, 0, 20, 6, z, 'both');
    // 막힌 장원 주머니에 물린 구멍은 온전한 벽이 남아 구멍이고, 장원은 키 홈이 아니다
    expect(find([hole(), oval([5, 10])])).toEqual(['Ø10 관통 10']);
    expect(find([hole(), oval(ALL)])).toEqual(['세지 않음 side']);
    expect(find([hole(), bar(0, 0, 0, 0, 40, 4, ALL)])).toEqual(['세지 않음 side']);
    // 위에서만 이은 두 구멍: 저마다 온전하고 이은 홈은 키 홈이 아니다
    expect(find([hole(ALL, -9), hole(ALL, 9), bar(-9, 0, 0, 0, 18, 4, [6, 10])])).toEqual(['Ø10 관통 10', 'Ø10 관통 10']);
  });
});
