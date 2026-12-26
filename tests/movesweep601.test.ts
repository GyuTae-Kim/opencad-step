/** 601차: 움직여 보기가 매끈한 자리에서 줄일 방향을 반올림에 묻힌 셈으로 구해, 닿는 때를 0.01 mm 가까이 틀리게 말하던 것(src/app/movesweep.ts LIFT) */
import { expect, it } from 'vitest';
import { sweep } from '../src/app/movesweep';
import { NONE, shift, write } from './comparecheck';
import type { M } from './sameForms';
import { revolve } from './solids';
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
