/** 600차: 움직여 보기의 거리 셈(src/app/movenear.ts)과, 둥근 면이 든 조립에서 하는 일의 양(src/app/movesweep.ts). 답은 손셈이다. 무작위 견줌은 저장소 밖에서 한 번 */
import { expect, it } from 'vitest';
import { ballFlat, between, flatten, nearing, span, windows, work } from '../src/app/movenear';
import { type MotionGap, sweep } from '../src/app/movesweep';
import { createDoc } from '../src/app/docmake';
import type { V3 } from '../src/math';
import { stepToScene } from '../src/scene';
import { carved, disc, slope } from './cellText';
import { shift, write } from './comparecheck';
import { box, drilled, hexa } from './holeText';
import { arched, extrude, pts, revolve } from './solids';
import { readText, shapeOf, type Solid } from './wallcheck';

const flat = flatten([[0, 0, 0], [4, 0, 0], [0, 4, 0]]);
const far = (p: V3[], s = 0, turn = false): number => Number(between(turn, flatten(p), flat, s).toFixed(9));

it('600차: 두 삼각형의 거리는 면 · 변 · 귀 · 꿰뚫음에서 손셈과 같고, 한 점으로 모인 것(두른 공의 가운데)도 상대 변의 안쪽까지 잰다', () => {
  const at = (x: number, y: number, z: number): V3[] => [[x, y, z], [x + 1, y, z + 1], [x, y + 1, z + 1]];
  expect({
    '면 위': far(at(1, 1, 3)),
    '밀어서': far(at(1, 1, -9), 7),
    '반 바퀴 돌려': far(at(-1, -1, 3), Math.PI, true),
    '귀 밖': far([[-3, -4, 0], [-4, -4, 1], [-3, -5, 1]]),
    '꿰뚫음': far([[1, 1, -5], [1, 1, 5], [1.5, 1, 5]]),
    // 점에서 변 (0,0) → (4,0)까지: 두 끝이 아니라 가운데가 가깝다
    '점에서 변': Number(between(false, flat, ballFlat(2, -3, 4, 1), 0).toFixed(9)),
    '점에서 점': Number(between(true, ballFlat(3, 0, 0, 1), ballFlat(0, 3, 4, 1), Math.PI / 2).toFixed(9)),
  }).toEqual({ '면 위': 3, '밀어서': 1, '반 바퀴 돌려': 3, '귀 밖': 5, '꿰뚫음': 0, '점에서 변': 5, '점에서 점': 4 });
});

it('600차: 가까울 수 있는 때를 식으로 좁힌 구간은 그런 때를 모두 담고, 멀어지기만 하는 짝은 없다고 한다', () => {
  // 반지름 10인 자리의 작은 조각이 x축의 벽(y = 0 둘레)을 지나는 때는 90°와 270° 둘레다
  const small = flatten([[0, -10, 0], [0.1, -10, 0], [0, -10, 0.1]]);
  const wall = flatten([[5, 0, -5], [15, 0, -5], [10, 0, 5]]);
  const n = windows(true, small, wall, 0, 2 * Math.PI, 0.5);
  const one = [...span.subarray(0, 2 * n)].map((v) => (v * 180) / Math.PI);
  expect([n, one[0]! > 86 && one[0]! < 90, one[1]! > 90 && one[1]! < 94, windows(false, small, wall, 0, 30, 0.5)]).toEqual([1, true, true, 0]);
  // 두 공: 한쪽이 z로 7을 가면 옆으로 3만 남는다. 돌리기는 닿지 못한 각만큼
  expect([nearing(false, ballFlat(0, 0, 0, 1), ballFlat(3, 0, 7, 0.5), 0, 20), nearing(false, ballFlat(0, 0, 0, 1), ballFlat(3, 0, 7, 0.5), 0, 3), Number(nearing(true, ballFlat(5, 0, 0, 1), ballFlat(0, 5, 0, 1), 0, Math.PI / 6).toFixed(9))]).toEqual([1.5, 3.5, 3]);
});

it('600차: 둥글린 기둥과 고리 사이의 걸림과 틈이 손셈과 같고, 거리를 재는 횟수가 삼각형 짝의 수와 견주어 아주 적다', () => {
  const ring: Solid = (w) => revolve(w, [{ p: [6, 0], arc: [5, 0, true] }, { p: [4, 0], arc: [5, 0, true] }]);
  const soft: Solid = (w) => revolve(w, [{ p: [0, -4] }, { p: [2, -4], arc: [2, -3, true] }, { p: [3, -3] }, { p: [3, 3], arc: [2, 3, true] }, { p: [2, 4] }, { p: [0, 4] }]);
  const d = readText(write({ name: '조립', kids: [{ name: '움직임', solid: soft }, { name: '벽', solid: (w) => w.solid(hexa(w, box(20, -9, -9, 22, 9, 9))) }, { name: '고리', solid: ring, at: shift(9, 11, 0) }] }));
  const shapes = d.scene.meshes.map((m, k) => ({ ...shapeOf(d, k), closed: !!m.closed }));
  const many = shapes.map((s) => (s.indices?.length ?? s.positions.length) / 3);
  const before = work.looks;
  const r = sweep({ shapes, moving: 1, mm: 1, motion: { kind: 'slide', o: [0, 0, 0], a: [1, 0, 0] }, from: 0, to: 30 });
  // 반지름 3인 기둥은 17을 가서 벽에 닿고, 고리의 바깥(반지름 6)과는 11 − 6 − 3 = 2까지 가까워진다
  expect([r.up!.hits.map((h) => [h.b, Number(h.s.toFixed(3))]), r.up!.near!.b, Number(r.up!.near!.d.toFixed(3)), Number(r.up!.near!.s.toFixed(1))]).toEqual([[[1, 17]], 2, 2, 9]);
  const share = (work.looks - before) / (many[0]! * many[2]!);
  expect([share > 0, share < 0.02]).toEqual([true, true]);
});

it('617차: 구멍에 든 핀이 어긋난 축으로 돌 때의 가장 가까운 틈은 두 원의 식과 같고, 벽의 둘레와 길이를 모두 나눠 보지 않는다', () => {
  // 반지름 3인 핀이 반지름 3.2인 구멍에 0.06 어긋나 있고, 핀의 가운데를 두고 잎이 돈다: 반 바퀴에 0.2 − 0.06로 처음과 같다. 축을 0.05 옆으로 두면 0.2 − 0.16까지
  const leaf: Solid = (w) => drilled(w, [40, 20, 12], [[10, 10, pts([3.2, 12], [3.2, 0])]]);
  const pin: Solid = (w) => revolve(w, pts([0, -5], [3, -5], [3, 20], [0, 20]));
  const d = readText(write({ name: '조립', kids: [{ name: '잎', solid: leaf, at: shift(-10, -10, 0) }, { name: '핀', solid: pin, at: shift(0.06, 0, 0) }] }));
  const shapes = d.scene.meshes.map((m, k) => ({ ...shapeOf(d, k), closed: !!m.closed }));
  const turn = (x: number): ReturnType<typeof sweep> => sweep({ shapes, moving: 1, mm: 1, motion: { kind: 'turn', o: [x, 0, 0], a: [0, 0, 1] }, from: 0, to: 2 * Math.PI });
  const before = work.looks;
  const [same, near] = [turn(0.06).up!, turn(0.11).up!.near!];
  expect([same.hits.length, same.near, Number(near.d.toFixed(3)), Number(((near.s * 180) / Math.PI).toFixed(0)), work.looks - before < 300_000]).toEqual([0, null, 0.04, 180, true]);
});

it('617차: 터진 고리가 어긋난 축으로 돌 때도 가장 가까운 틈이 두 원의 식과 같다. 끝면의 삼각형이 덮은 구멍 속을 처음부터 가까운 데로 보지 않는다', () => {
  // 구멍 R4.652와 핀 R4.62(차 0.032). 도는 축에서 고리의 가운데까지 0.0091, 핀의 가운데까지 0.0081이라 두 쪽이 갈라설 때 0.032 − 0.0171
  const [Rh, Ro, half] = [4.652, 8.624, (92.449 / 360) * Math.PI];
  const ring = (at: number): Solid => (w) => {
    const P = (r: number, a: number): [number, number] => [r * Math.cos(a), r * Math.sin(a)];
    return extrude(w, [[{ p: P(Ro, at + half), arc: [0, 0, true] }, { p: P(Ro, at - half) }, { p: P(Rh, at - half), arc: [0, 0, false] }, { p: P(Rh, at + half) }]], 0, 6.994);
  };
  const pin: Solid = (w) => revolve(w, pts([0, -3], [4.62, -3], [4.62, 10], [0, 10]));
  // 둥근 면을 10°마다 나눈 것(정밀한 화면)에서 드러났다
  const got = [2.1318, 0.7, 5.6].map((at) => {
    const text = new TextEncoder().encode(write({ name: '조립', kids: [{ name: '고리', solid: ring(at) }, { name: '핀', solid: pin, at: shift(0.003, -0.002, 0) }] }));
    const d = createDoc('a.stp', 1, { scene: stepToScene(text, { angleTolerance: 10, chordTolerance: 0.1, props: false }), ms: 1 } as never);
    const near = sweep({ shapes: d.scene.meshes.map((m, k) => ({ ...shapeOf(d, k), closed: !!m.closed })), moving: 1, mm: 1, motion: { kind: 'turn', o: [-0.001, -0.009, 0], a: [0, 0, 1] }, from: 0, to: 2 * Math.PI }).up!.near;
    return near && Number(near.d.toFixed(4));
  });
  const want = Number((0.032 - Math.hypot(0.001, 0.009) - Math.hypot(0.004, 0.007)).toFixed(4));
  expect(got).toEqual([want, want, want]);
});

it('618차: 비스듬히 뚫은 구멍 속의 기둥이 다가갈 때도 두 원의 식과 같고, 그 밖의 곡선으로 끝나는 평면의 가장자리는 어림이라고 한다', () => {
  const at = (solid: Solid, moving: Solid, p: [number, number, number], a: [number, number, number], to: number): MotionGap | null => {
    const text = new TextEncoder().encode(write({ name: '조립', kids: [{ name: '움직임', solid: moving, at: shift(...p) }, { name: '판', solid }] }));
    const d = createDoc('a.stp', 1, { scene: stepToScene(text, { angleTolerance: 30, chordTolerance: 0.1, props: false }), ms: 1 } as never);
    return sweep({ shapes: d.scene.meshes.map((m, k) => ({ ...shapeOf(d, k), closed: !!m.closed })), moving: 1, mm: 1, motion: { kind: 'slide', o: [0, 0, 0], a }, from: 0, to }).up!.near;
  };
  /** 윗면이 기운 판의 곧은 구멍(윗면과는 타원으로 만난다)에 든 기둥: 두 반지름의 차 − 두 가운데 사이 */
  const slant = (R: number, r: number, side: number, high: number, [kx, ky]: [number, number], x: number, a: [number, number, number], to: number): number[] => {
    const near = at((w) => carved(w, [-side, -side, side, side], [disc(0, 0, R, [0, high])], [undefined, slope(high, kx, ky)], high), (w) => revolve(w, pts([0, -20], [r, -20], [r, 60], [0, 60])), [x, 0, 0], a, to)!;
    return [Number(near.d.toFixed(2)), Number((R - r - Math.hypot(x + a[0] * to, a[1] * to)).toFixed(2))];
  };
  const [got, want] = slant(2.881, 1.542, 3.218, 19.521, [-0.249, 0.197], 0.277, [0.995551, -0.094223, 0], 0.851);
  const [got2, want2] = slant(3.006, 2.59, 4.535, 22.216, [0.343, 0.219], 0.111, [0.789213, -0.614119, 0], 0.197);
  expect([got, got2]).toEqual([want, want2]);
  // 옆면이 자유 곡면(가운데가 y = 6까지 우묵함)인 판의 윗면 z = 8에 반지름 1인 공이 내려온다: 가운데에서는 그대로, 가장자리에서는 어림
  const dent: Solid = (w) => arched(w, 8, { degree: 2, poles: [[20, 10], [10, 2], [0, 10]], knots: [[0, 3], [1, 3]] });
  const ball: Solid = (w) => revolve(w, [{ p: [0, -1], arc: [0, 0, true] }, { p: [1, 0], arc: [0, 0, true] }, { p: [0, 1] }]);
  const down = (x: number, y: number): unknown[] => { const g = at(dent, ball, [x, y, 12], [0, 0, -1], 2.5)!; return [Number(g.d.toFixed(3)), g.approx]; };
  expect([down(3, 3), down(10, 5.95)]).toEqual([[0.5, undefined], [0.5, 'rim']]);
});
