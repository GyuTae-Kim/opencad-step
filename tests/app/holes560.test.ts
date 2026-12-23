/**
 * 560차: 구멍 표가 세지 못하던 구멍 — 겹쳐 뚫은 구멍 · 중간에서 멈춘 키 홈이 난 구멍을 답을 손으로 아는 합성 STEP으로 견준다(실제 CAD 파일 아님).
 * 겉모습이 비슷하지만 세면 안 되는 것(옆으로 열린 것 · 타원꼴 주머니 · 렌즈 꼴)도 함께
 */
import { describe, expect, it } from 'vitest';
import { stepEdgeIndex, stepFaceIndex } from '../../src/app/docmake';
import { findHoles, type Hole } from '../../src/app/holes';
import { holeShape } from '../../src/app/holesview';
import { stepToScene } from '../../src/scene';
import { chain, framed, keyway, stacked, twin, type Plan } from '../cellText';
import { Rounded } from '../faceText';
import { BOTTOM, box, hexa, TOP } from '../holeText';
import { extrude, rect, rev, type Seg } from '../solids';
import { StepText, type P3 } from '../stepText';

const n = (v: number, digits = 7): string => String(Number(v.toPrecision(digits)));
const line = (x: Hole, digits = 7): string =>
  [
    `Ø${n(x.d, digits)} ${x.meets ? '만남' : x.through ? '관통' : '막힘'}${x.overlaps ? ' 겹침' : ''} ${x.approx ? '≈' : ''}${n(x.depth, digits)}`,
    ...x.steps.map((s) => `${s.kind} ${n(s.d, digits)}${s.n! > 1 ? ` ×${s.n}` : ''}${s.depth === undefined ? '' : ` ${n(s.depth, digits)}`}${s.angle === undefined ? '' : ` ${n(s.angle, 6)}°`}`),
    ...(x.bottom ? [x.bottom] : []),
  ].join(' | ');
const find = (make: (w: StepText) => number, w = new StepText(), digits = 7): [string[], string[]] => {
  w.product('part', [make(w)], w.context());
  const s = stepToScene(w.bytes(), { name: 'a.stp' });
  expect(s.meshes.map((m) => m.closed)).toEqual([true]);
  const r = findHoles(holeShape(s.meshes[0]!, stepFaceIndex(s)!, stepEdgeIndex(s))!);
  return [r.holes.map((x) => line(x, digits)).sort(), r.skips.map((x) => x.why)];
};
/** 60 × 40 판에 원들을 줄줄이. 칸 번호: 1 ~ 원마다 혼자 덮은 자리, 이어서 이웃 짝의 겹친 자리, 끝에 pilot */
const row = (...circles: { x: number; r: number; pilot?: number }[]): Plan => {
  const { plan, rim } = chain(circles);
  return framed([-30, -20, 30, 20], plan, [rim]);
};
const key = (deep = 6.5, round = false): Plan => {
  const { plan, rim } = keyway(5, deep, round);
  return framed([-30, -20, 30, 20], plan, [rim]);
};
const all = (c: number): boolean => c > 0;
/** 두 구멍이 x = ±3에서 겹친 덩어리(twin) */
const pair = (at: [number, number][], tip?: number) => (w: StepText): number => {
  const t = twin(w, 3, at, tip);
  const through = at[0]![0] === 0;
  return w.solid([...hexa(w, box(-30, -20, 0, 30, 20, at.at(-1)![0]), { [TOP]: [t.mouth], ...(through ? { [BOTTOM]: [t.foot] } : {}) }), ...t.faces, ...(through || tip !== undefined ? [] : [w.face([w.bound(w.loop(t.foot))], w.plane([0, 0, at[0]![0]]))])], '');
};
/** 원점 (0, 0)과 x축을 기울여 멀리 놓는 글쓴이 */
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

describe('560차 구멍 찾기: 겹쳐 뚫은 구멍', () => {
  const two = row({ x: -3, r: 5 }, { x: 3, r: 5 });

  it('관통 둘 · 같은 깊이로 막힌 둘 · 지름이 다른 둘 · 줄줄이 셋을 저마다 센다', () => {
    expect(find((w) => stacked(w, two, [0, 10], all))).toEqual([Array(2).fill('Ø10 관통 겹침 10'), []]);
    expect(find((w) => stacked(w, two, [0, 4, 10], (c, l) => c > 0 && l > 0))).toEqual([Array(2).fill('Ø10 막힘 겹침 6 | flat'), []]);
    expect(find((w) => stacked(w, row({ x: -3, r: 6 }, { x: 5, r: 4 }), [0, 10], all))).toEqual([['Ø12 관통 겹침 10', 'Ø8 관통 겹침 10'], []]);
    // 가운데 구멍의 벽은 위아래 두 조각이고 합쳐도 반 바퀴가 안 된다
    expect(find((w) => stacked(w, row({ x: -7, r: 5 }, { x: 0, r: 5 }, { x: 7, r: 5 }), [0, 10], all))).toEqual([Array(3).fill('Ø10 관통 겹침 10'), []]);
  });

  it('깊이가 다르거나 서로 다른 쪽에서 뚫어 겹쳐도 저마다의 깊이', () => {
    expect(find((w) => stacked(w, two, [0, 2, 6, 10], (c, l) => (c === 1 ? l === 2 : c > 1 && l > 0)))).toEqual([['Ø10 막힘 겹침 4 | flat', 'Ø10 막힘 겹침 8 | flat'], []]);
    expect(find((w) => stacked(w, two, [0, 6, 10], (c, l) => (c === 1 ? l === 1 : c > 1)))).toEqual([['Ø10 관통 겹침 10', 'Ø10 막힘 겹침 4 | flat'], []]);
    expect(find((w) => stacked(w, two, [0, 3, 7, 10], (c, l) => (c === 1 ? l > 0 : c === 2 ? l < 2 : c === 3)))).toEqual([Array(2).fill('Ø10 막힘 겹침 7 | flat'), []]);
    // 깊은 쪽이 얕은 쪽의 축까지 덮으면 얕은 바닥은 초승달 꼴이다
    expect(find((w) => stacked(w, row({ x: -2, r: 5 }, { x: 2, r: 5 }), [0, 2, 6, 10], (c, l) => (c === 1 ? l === 2 : c > 1 && l > 0)))).toEqual([['Ø10 막힘 겹침 4 | flat', 'Ø10 막힘 겹침 8 | flat'], []]);
  });

  it('가운데 구멍의 양옆 구멍이 서로 다른 깊이로 멈춰도 셋을 저마다 센다', () => {
    // 가운데 벽은 이웃이 멈춘 높이에서도 끊겨 높이가 셋 · 넷이다. 전에는 셋 다 빠지거나 이웃 구멍을 「키 홈」으로 적었다
    const three = row({ x: -7, r: 5 }, { x: 0, r: 5 }, { x: 7, r: 5 });
    const upper = (...from: number[]) => (c: number, l: number, z: readonly number[]): boolean => (c === 0 ? false : c <= 3 ? z[l]! >= from[c - 1]! : z[l]! >= from[c - 4]! || z[l]! >= from[c - 3]!);
    const at = (z: readonly number[], ...from: number[]) => find((w) => stacked(w, plan, z, (c, l) => upper(...from)(c, l, z)));
    let plan = three;
    expect(at([0, 4, 10], 4, 0, 0)).toEqual([['Ø10 관통 겹침 10', 'Ø10 관통 겹침 10', 'Ø10 막힘 겹침 6 | flat'], []]);
    expect(at([0, 2, 6, 10], 2, 0, 6)).toEqual([['Ø10 관통 겹침 10', 'Ø10 막힘 겹침 4 | flat', 'Ø10 막힘 겹침 8 | flat'], []]);
    expect(at([0, 2, 6, 10], 0, 2, 6)).toEqual([['Ø10 관통 겹침 10', 'Ø10 막힘 겹침 4 | flat', 'Ø10 막힘 겹침 8 | flat'], []]);
    // 가운데 벽이 짧은 두 조각이면 조각마다 반원보다 얕아, 끝 구멍이 그것을 둥근 키 홈으로 볼 수 있다
    plan = row({ x: -6, r: 3.5 }, { x: 3, r: 6 }, { x: 6, r: 5.5 });
    expect(at([0, 4, 10], 4, 4, 0)).toEqual([['Ø11 관통 겹침 10', 'Ø12 막힘 겹침 6 | flat', 'Ø7 막힘 겹침 6 | flat'], []]);
  });

  it('겹친 카운터보어는 저마다의 구멍 줄에 든다', () => {
    const plan = row({ x: -6, r: 8, pilot: 3 }, { x: 6, r: 8, pilot: 3 });
    // 전에는 「Ø6 관통 6」 둘만 세고 카운터보어와 그 깊이를 빠뜨렸다
    expect(find((w) => stacked(w, plan, [0, 6, 10], (c, l) => c >= 4 || (c > 0 && l === 1)))).toEqual([Array(2).fill('Ø6 관통 겹침 10 | bore 16 4'), []]);
  });

  it('모따기한 어귀 · 평평한 바닥 · 드릴 끝도 읽는다', () => {
    expect(find(pair([[0, 5], [9, 5], [10, 6]]))).toEqual([Array(2).fill('Ø10 관통 겹침 10 | sink 12 90°'), []]);
    expect(find(pair([[4, 5], [10, 5]]))).toEqual([Array(2).fill('Ø10 막힘 겹침 6 | flat'), []]);
    expect(find(pair([[4, 5], [10, 5]], 1))).toEqual([Array(2).fill('Ø10 막힘 겹침 6 | cone'), []]);
  });

  it('기울어 먼 자리에 놓이거나 좌표를 소수 셋째 자리로 적은 파일에서도 같은 답', () => {
    const deep = (w: StepText): number => stacked(w, two, [0, 2, 6, 10], (c, l) => (c === 1 ? l === 2 : c > 1 && l > 0));
    for (const [make, want] of [[deep, ['Ø10 막힘 겹침 4 | flat', 'Ø10 막힘 겹침 8 | flat']], [pair([[0, 5], [9, 5], [10, 6]]), Array(2).fill('Ø10 관통 겹침 10 | sink 12 90°')]] as const)
      for (const w of [new Far(), new Rounded()]) expect(find(make, w, 4), w.constructor.name).toEqual([want, []]);
  });

  it('옆으로 열린 것과 물린 구멍 · 타원꼴 주머니 · 렌즈 꼴은 구멍으로 세지 않는다', () => {
    const plate = rect(-30, -20, 30, 20);
    const h = Math.sqrt(16);
    // 오른쪽 원이 판의 옆면(x = 6)으로 열렸다: 왼쪽 벽은 온전한 짝이 없다
    const y = Math.sqrt(25 - 9);
    const cut: Seg[] = [{ p: [-30, -20] }, { p: [6, -20] }, { p: [6, -y], arc: [3, 0, false] }, { p: [0, -h], arc: [-3, 0, false] }, { p: [0, h], arc: [3, 0, false] }, { p: [6, y] }, { p: [6, 20] }, { p: [-30, 20] }];
    expect(find((w) => extrude(w, [cut], 0, 8))).toEqual([[], ['side']]);
    // 두 끝 반지름 4 · 긴 변 반지름 20이 매끈하게 이어진 타원꼴: 이웃이 모두 안을 보는 원기둥이다
    const [c, R, q] = [8, 20, 4];
    const d = Math.sqrt((R - q) ** 2 - c * c);
    const t: [number, number] = [c + (q * c) / (R - q), (q * d) / (R - q)];
    const oval: Seg[] = [{ p: [t[0], -t[1]], arc: [c, 0, true] }, { p: t, arc: [0, -d, true] }, { p: [-t[0], t[1]], arc: [-c, 0, true] }, { p: [-t[0], -t[1]], arc: [0, d, true] }];
    expect(find((w) => extrude(w, [plate, rev(oval)], 0, 8))).toEqual([[], []]);
    // 두 원이 함께 덮은 자리만 비운 렌즈 꼴
    const lens: Seg[] = [{ p: [0, -h], arc: [-3, 0, true] }, { p: [0, h], arc: [3, 0, true] }];
    expect(find((w) => extrude(w, [plate, rev(lens)], 0, 8))).toEqual([[], []]);
  });
});

describe('560차 구멍 찾기: 중간에서 멈춘 키 홈', () => {
  it('홈의 폭과 길이를 적는다: 위에서 멈춘 것 · 벽 가운데 · 막힌 구멍의 바닥 쪽 · 끝이 둥근 것', () => {
    // 전에는 구멍만 세고 홈을 말하지 않았다
    expect(find((w) => stacked(w, key(), [0, 4, 10], (c, l) => c === 1 || (c === 2 && l === 1)))).toEqual([['Ø10 관통 10 | key 2 6'], []]);
    expect(find((w) => stacked(w, key(), [0, 3, 7, 10], (c, l) => c === 1 || (c === 2 && l === 1)))).toEqual([['Ø10 관통 10 | key 2 4'], []]);
    expect(find((w) => stacked(w, key(6.5, true), [0, 4, 10], (c, l) => c === 1 || (c === 2 && l === 1)))).toEqual([['Ø10 관통 10 | key 2 6'], []]);
    // 전에는 「열렸는지 막혔는지 가리지 못한 원기둥 벽」이었다
    expect(find((w) => stacked(w, key(), [0, 2, 5, 10], (c, l) => (c === 1 ? l > 0 : c === 2 && l === 1)))).toEqual([['Ø10 막힘 8 | key 2 3 | flat'], []]);
    expect(find((w) => stacked(w, key(), [0, 10], all))).toEqual([['Ø10 관통 10 | key 2'], []]);
  });

  it('반원보다 얕은 둥근 홈도 홈이고, 반원을 넘으면 겹친 구멍이다', () => {
    const upper = (c: number, l: number): boolean => (c === 2 ? l === 1 : c > 0);
    const [x, r] = [5.5, 2];
    const t = (x * x + 36 - r * r) / (2 * x);
    expect(find((w) => stacked(w, row({ x: 0, r: 6 }, { x, r }), [0, 4, 10], upper))).toEqual([[`Ø12 관통 10 | key ${n(2 * Math.sqrt(36 - t * t))} 6`], []]);
    expect(find((w) => stacked(w, row({ x: 0, r: 6 }, { x: 6, r }), [0, 4, 10], upper))).toEqual([['Ø12 관통 겹침 10', 'Ø4 막힘 겹침 6 | flat'], []]);
  });

  it('구멍이 긴 홈 · 단을 지나는 것은 키 홈이 아니다', () => {
    // 바닥 z = 6까지 판 40 × 4 홈을 Ø10 구멍이 지난다: 네 옆 모서리의 두 옆면은 마주 보지만 홈 끝이 멀다
    const y = Math.sqrt(21);
    const plan: Plan = {
      at: [[y, -2], [y, 2], [-y, 2], [-y, -2], [20, -2], [20, 2], [-20, 2], [-20, -2]],
      edges: [[0, 1, [0, 0]], [1, 2, [0, 0]], [2, 3, [0, 0]], [3, 0, [0, 0]], [0, 4], [4, 5], [5, 1], [2, 6], [6, 7], [7, 3]],
      cells: [[[1, 2, 3, 4]], [[5, 6, 7, -1]], [[8, 9, 10, -3]]],
    };
    const slotted = framed([-30, -20, 30, 20], plan, [[4, 5, 6, 7, 2, 8, 9, 10]]);
    expect(find((w) => stacked(w, slotted, [0, 6, 10], (c, l) => c === 1 || (c > 1 && l === 1)))).toEqual([['Ø10 관통 10'], []]);
    // 옆이 낮은 단에 걸친 구멍
    const step: Plan = { at: [[0, -20], [0, 20], [0, -5], [0, 5]], edges: [[2, 3, [0, 0]], [3, 2, [0, 0]], [0, 2], [3, 1]], cells: [[[1, 2]]] };
    const stair: Plan = {
      at: [[-30, -20], [30, -20], [30, 20], [-30, 20], ...step.at],
      edges: [[0, 4], [4, 1], [1, 2], [2, 5], [5, 3], [3, 0], [6, 7, [0, 0]], [7, 6, [0, 0]], [4, 6], [7, 5]],
      cells: [[[1, 9, -8, 10, 5, 6]], [[2, 3, 4, -10, -7, -9]], [[7, 8]]],
    };
    expect(find((w) => stacked(w, stair, [0, 6, 10], (c, l) => c === 2 || (c === 1 && l === 1)))).toEqual([['Ø10 관통 10'], []]);
  });
});
