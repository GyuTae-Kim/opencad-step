/** 599차: 움직여 보기가 원뿔의 끝과 넓은 면의 가장자리에 늦게 닿는다고 말하거나 셈을 끝내지 못하던 것(src/app/movesweep.ts)과, 인치 파일의 가는 핀의 옆면이 빠지던 것(src/geometry.ts). 답은 손셈이다 */
import { expect, it } from 'vitest';
import { sweep } from '../src/app/movesweep';
import { type Form, NONE, shift, write } from './comparecheck';
import { box, hexa } from './holeText';
import { type M, mulMM, rot } from './sameForms';
import { extrude, pts, revolve } from './solids';
import { readText, shapeOf, type Solid } from './wallcheck';

const block = (h: number): Solid => (w) => w.solid(hexa(w, box(-h, -h, -h, h, h, h)));
const cone = (r: number, h: number): Solid => (w) => revolve(w, pts([0, 0], [r, 0], [0, h]));
const RAD = Math.PI / 180;
const read = (list: readonly { solid: Solid; at?: M }[], form: Form = {}) => readText(write({ name: '조립', kids: list.map((p, i) => ({ name: `부품${i}`, solid: p.solid, at: p.at ?? NONE })) }, form));
/** 앞의 것을 x 쪽으로 to까지 민다: 처음 걸리는 거리 */
function push(list: readonly { solid: Solid; at?: M }[], to: number): number | null {
  const d = read(list);
  const r = sweep({ shapes: d.scene.meshes.map((m, k) => ({ ...shapeOf(d, k), closed: !!m.closed })), moving: 1, mm: 1, motion: { kind: 'slide', o: [0, 0, 0], a: [1, 0, 0] }, from: 0, to });
  return r.up!.hits[0] ? Number(r.up!.hits[0].s.toFixed(3)) : null;
}

it('599차: 원뿔의 뾰족한 끝 · 테두리와 원환에 닿는 거리가 손셈과 같고, 셈이 끝난다', () => {
  // 45°로 기운 면이 (20, 0, 10)을 지난다: 끝이 (0, 0, 10)인 원뿔은 꼭 20을 가서 끝으로 닿는다
  const tilted = mulMM(shift(20 + 20 * Math.SQRT1_2, 0, 10 + 20 * Math.SQRT1_2), rot(1, 45));
  // 비스듬히 선 상자의 면에서 테두리까지: 15° 돌린 면이 반지름 8인 원에 닿는다
  const rim = 30 - (18 + 2 * Math.sin(15 * RAD)) / Math.cos(15 * RAD);
  const ring: Solid = (w) => revolve(w, [{ p: [6, 0], arc: [5, 0, true] }, { p: [4, 0], arc: [5, 0, true] }]);
  expect({
    '원뿔의 끝이 기운 면에': push([{ solid: cone(5, 10) }, { solid: block(20), at: tilted }], 40),
    '상자의 면이 원뿔의 테두리에': push([{ solid: block(10), at: mulMM(shift(-30, 2, 1), rot(2, 15)) }, { solid: cone(8, 4) }], 40),
    '고리가 벽에': push([{ solid: ring, at: rot(0, 30) }, { solid: block(10), at: shift(40, 0, 0) }], 40),
  }).toEqual({ '원뿔의 끝이 기운 면에': 20, '상자의 면이 원뿔의 테두리에': Number(rim.toFixed(3)), '고리가 벽에': 24 });
});

it('599차: 크기를 크게 적은 선(VECTOR 198)을 돌린 지름 0.02 mm 핀도 옆면을 그린다', () => {
  const d = read([{ solid: (w) => extrude(w, [[{ p: [7.01, 3], arc: [7, 3, true] }, { p: [6.99, 3], arc: [7, 3, true] }]], -5, 11) }], { form: '회전', unit: 'inch' });
  const t = d.faces!.tables[0]!.triStart;
  expect([d.scene.warnings ?? [], Array.from({ length: t.length - 1 }, (_, f) => t[f + 1]! > t[f]!)]).toEqual([[], [true, true, true, true]]);
});
