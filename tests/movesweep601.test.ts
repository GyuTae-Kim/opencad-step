/** 움직여 보기(src/app/movesweep.ts)의 닿는 때. 601차: 움직여 보기가 매끈한 자리에서 줄일 방향을 반올림에 묻힌 셈으로 구해, 닿는 때를 0.01 mm 가까이 틀리게 말하던 것(src/app/movesweep.ts LIFT) */
import { expect, it } from 'vitest';
import { sweep } from '../src/app/movesweep';
import { NONE, shift, write } from './comparecheck';
import type { M } from './sameForms';
import { extrude, revolve } from './solids';
import { readText, shapeOf, type Solid } from './wallcheck';

const ball = (r: number): Solid => (w) => revolve(w, [{ p: [0, -r], arc: [0, 0, true] }, { p: [r, 0], arc: [0, 0, true] }, { p: [0, r] }]);
const ring = (R: number, r: number): Solid => (w) => revolve(w, [{ p: [R + r, 0], arc: [R, 0, true] }, { p: [R - r, 0], arc: [R, 0, true] }]);

it('601차: 공이 고리에 비스듬히 닿는 거리가 손셈(중심에서 관의 가운데 원까지 = 두 반지름의 합)과 같다', () => {
  // [관의 가운데 원, 관, 공, 공의 y, z]: 공은 x 쪽으로 온다
  const got = ([[10, 2, 1, 11, 1.5], [6, 0.8, 0.5, 5, 1]] as const).map(([R, r, b, y, z]) => {
    const from = -(R + r + b + 5);
    const kids: { solid: Solid; at: M }[] = [{ solid: ball(b), at: shift(from, y, z) }, { solid: ring(R, r), at: NONE }];
    const d = readText(write({ name: '조립', kids: kids.map((p, i) => ({ name: `부품${i}`, ...p })) }));
    const hit = sweep({ shapes: d.scene.meshes.map((m, k) => ({ ...shapeOf(d, k), closed: !!m.closed })), moving: 1, mm: 1, motion: { kind: 'slide', o: [0, 0, 0], a: [1, 0, 0] }, from: 0, to: -from }).up!.hits[0]!.s;
    // √(x² + y²) = R + √((r + b)² − z²)인 x
    const want = -from - Math.sqrt((R + Math.sqrt((r + b) ** 2 - z * z)) ** 2 - y * y);
    return Math.abs(hit - want) < 2e-4 ? 0 : hit - want;
  });
  expect(got).toEqual([0, 0]);
});

it('621차: 벽에 꼭 맞닿은 롤러를 벽 쪽으로 밀면 0에서 걸리고 반대쪽은 걸리지 않는다. 좌표의 끝자리만으로 겹쳤다고 나와, 처음부터 겹쳐 있던 짝으로 치고 두 쪽 모두 걸리지 않는다고 했다', () => {
  const [r, x, y] = [5.71, 74.92, -4.83];
  // 비스듬한 벽(가운데에서 꼭 r)이 롤러의 위쪽 0.7만큼과 높이를 나눠 가진다
  const wall: Solid = (w) => extrude(w, [([[68.86631828926986, -2.9920957407452384], [64.7522881384613, -3.6154970151564108], [65.9543638527197, -11.548390217347766], [70.06839400352825, -10.924988942936594]] as [number, number][]).map((p) => ({ p }))], 8.28, 12.98);
  const roller: Solid = (w) => extrude(w, [[{ p: [x + r, y], arc: [x, y, true] }, { p: [x - r, y], arc: [x, y, true] }]], 5.98, 8.98);
  const d = readText(write({ name: '조립', kids: [roller, wall].map((solid, i) => ({ name: `부품${i}`, at: NONE, solid })) }));
  const g = sweep({ shapes: d.scene.meshes.map((m, k) => ({ ...shapeOf(d, k), closed: !!m.closed })), moving: 1, mm: 1, motion: { kind: 'slide', o: [0, 0, 0], a: [-1, 0, 0] }, from: -3, to: 3 });
  expect([g.held.length, g.up!.hits.map((h) => h.s < 1e-4), g.down!.hits.length]).toEqual([0, [true], 0]);
});
