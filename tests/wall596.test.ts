/**
 * 596차: 두께(src/app/wall.ts)와 빼기 구배(src/app/draft.ts). 답은 만든 치수의 손셈이다. 두께를 잘못 재기 쉬운 자리(귀 · 쐐기 · 이음 · 큰 평면의 가운데 · 식의 면 · 공기 너머)를 하나씩 둔다.
 * 촘촘한 점으로 따로 재어 더 얇은 데가 없는지 보는 무작위와 큰 부품의 시간은 저장소 밖에서 한 번
 */
import { describe, expect, it } from 'vitest';
import { draftOf } from '../src/app/draft';
import { measureWall, type WallAsk } from '../src/app/wall';
import { bodyOf, type Body } from '../src/app/wallbody';
import type { V3 } from '../src/math';
import { shift } from './comparecheck';
import { box, hexa } from './holeText';
import { rng } from './projectcheck';
import { type M, mulMM, rot } from './sameForms';
import { board, inked, recut, soupOf } from './skincheck';
import { extrude, pts, revolve, type Seg } from './solids';
import { read, shapeOf, type Solid } from './wallcheck';

const circle = (r: number): Seg[] => [{ p: [r, 0], arc: [0, 0, true] }, { p: [-r, 0], arc: [0, 0, true] }];
const bodyFor = (s: Solid, at?: M, scale = 1): Body => bodyOf(shapeOf(read(s, at, { scale })), 1)!;
const tan = (d: number): number => Math.tan((d * Math.PI) / 180);

describe('596차 두께', () => {
  /** [가장 얇은 데, 가장 두꺼운 데, 한계를 벗어난 자리 수] */
  const got = (b: Body, ask: Partial<WallAsk>): (number | string)[] => {
    const r = measureWall(b, { by: 'ball', thin: null, thick: null, ...ask });
    const n = (v: number | undefined): number => Number((v ?? NaN).toFixed(3));
    return [r.thinnest?.sharp ? '날' : n(r.thinnest?.d), n(r.thickest?.d), (ask.thin ? r.thin : r.thick).length];
  };

  it('만든 치수와 같다: 귀는 얇지 않고, 큰 평면의 가운데와 식의 면 사이의 얇은 데를 놓치지 않는다', () => {
    const cube = bodyFor((w) => w.solid(hexa(w, box(0, 0, 0, 40, 30, 8))));
    expect({
      '상자(공)': got(cube, { thin: 5 }),
      // 면에 수직으로 재면 좁은 옆면에서는 판의 길이가 나온다
      '상자(수직)': got(cube, { by: 'ray', thin: 5 }),
      '30° 쐐기': got(bodyFor((w) => extrude(w, [pts([0, 0], [40, 0], [40, 40 * tan(30)])], 0, 20)), { thin: 3 }).slice(0, 1),
      // 벽 4와 리브 4가 만나는 뒤: 두 안쪽 귀에 닿는 공 (2² + 4²) ÷ 4
      'T 이음': got(bodyFor((w) => extrude(w, [pts([-30, 0], [30, 0], [30, 4], [2, 4], [2, 30], [-2, 30], [-2, 4], [-30, 4])], 0, 50)), { thick: 4.5 }),
      '막힌 구멍 바닥 0.7과 0.9': got(bodyFor(board({ size: [60, 30, 10], holes: [[14, 15, 3, 9.3], [46, 15, 3, 9.1]] })), { thin: 1 }),
      '구멍과 구멍 사이 0.6': got(bodyFor(board({ size: [40, 30, 10], holes: [[14, 15, 3], [21.6, 15, 4]] })), { thin: 1 }),
      // 1 mm 틈을 사이에 둔 두 갈래: 틈은 두께가 아니다
      '갈래 6과 틈 1': got(bodyFor((w) => extrude(w, [pts([0, 0], [13, 0], [13, 40], [7, 40], [7, 6], [6, 6], [6, 40], [0, 40])], 0, 20)), { thin: 3 }).filter((_, i) => i !== 1),
    }).toEqual({
      '상자(공)': [8, 8, 0], '상자(수직)': [8, 40, 0], '30° 쐐기': ['날'], 'T 이음': [4, 5, 1], '막힌 구멍 바닥 0.7과 0.9': [0.7, 10, 2], '구멍과 구멍 사이 0.6': [0.6, 10, 1],
      '갈래 6과 틈 1': [6, 0],
    });
  });

  it('돌리고 옮기고 줄인 것 · 거울 자리의 삼각형으로만 적은 것도 같고, 얇은 자리의 넓이는 공이 한계보다 작은 데다', () => {
    const blind = board({ size: [50, 40, 10], holes: [[21, 23, 3, 9.3]] });
    const mirror = shapeOf(read(inked(recut(soupOf(blind), 'split', rng(3)))));
    mirror.matrix = [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 300, 0, 0, 1];
    const at = (b: Body, k = 1): number[] => {
      const r = measureWall(b, { by: 'ball', thin: k, thick: null });
      const s = r.thin[0]!;
      return [r.thin.length, Number((s.d / k).toFixed(3)), Math.round((10 * s.area!) / k / k / (Math.PI * 9)) / 10];
    };
    // 구멍 바닥(반지름 3)과, 밑면에서는 구멍 바닥의 테두리에 닿는 공이 1보다 작은 데까지(0.7 + s² ÷ 0.7 < 1)
    const want = (3 ** 2 + (3 + Math.sqrt(0.21)) ** 2) / 9;
    expect([at(bodyFor(blind, mulMM(shift(1000, 20, -300), mulMM(rot(0, 33), rot(2, 20))), 0.1), 0.1), at(bodyOf(mirror, 1)!)].map((x) => [x[0], x[1], Math.abs(x[2]! - want) < 0.15])).toEqual([[1, 0.7, true], [1, 0.7, true]]);
  });
});

describe('596차 빼기 구배', () => {
  /** 면마다 [가장 작은 각, 가장 큰 각, 걸린 넓이, 모자란 데가 있는지]. 같은 것은 하나로 */
  const faces = (s: Solid, p: V3, limit: number | null): string[] =>
    [...new Set(draftOf(bodyFor(s), p, limit).faces.map((f) => [f.lo, f.hi].map((v) => Number(v.toFixed(2)) + 0).join('~') + (f.hook > 0.5 ? ` 걸림 ${Math.round(f.hook)}` : '') + (f.short ? ' 모자람' : '')))].sort();

  it('각은 식으로 재고, 다른 살이 길을 막은 데만 걸린 것이다', () => {
    const top = 20 * tan(3);
    const tapered: Solid = (w) => w.solid(hexa(w, [[0, 0, 0], [40, 0, 0], [0, 30, 0], [40, 30, 0], [top, top, 20], [40 - top, top, 20], [top, 30 - top, 20], [40 - top, 30 - top, 20]]));
    expect({
      '벽 3°, 한계 2°': faces(tapered, [0, 0, 1], 2),
      '벽 3°, 한계 4°': faces(tapered, [0, 0, 1], 4),
      // 30° 기울여 빼는 상자
      '비스듬히': faces((w) => w.solid(hexa(w, box(0, 0, 0, 40, 30, 8))), [0.5, 0, Math.sqrt(3) / 2], 1),
      // 입구 6, 안쪽 16, 깊이 30인 T 홈: 바닥은 턱에 가린 10 × 30만, 턱 밑 5 × 30씩, 안쪽 옆벽 6 × 30씩
      'T 홈': faces((w) => extrude(w, [pts([0, 0], [40, 0], [40, 20], [23, 20], [23, 14], [28, 14], [28, 8], [12, 8], [12, 14], [17, 14], [17, 20], [0, 20])], 0, 30), [0, 1, 0], null),
      // 꼭짓점 사이에서 가장 커지는 각: 누운 축의 반원기둥 둘을 비스듬히
      '누운 축': faces((w) => extrude(w, [circle(10)], 0, 9), [0.6, 0.8, 0], 1),
      '반지름이 같은 축 둘과 필렛': faces((w) => revolve(w, [{ p: [0, 0] }, { p: [10, 0] }, { p: [10, 10] }, { p: [10, 18], arc: [8, 18, true] }, { p: [8, 20] }, { p: [0, 20] }]), [0, 0, 1], 1),
    }).toEqual({
      '벽 3°, 한계 2°': ['-90~-90', '3~3', '90~90'],
      '벽 3°, 한계 4°': ['-90~-90', '3~3 모자람', '90~90'],
      '비스듬히': ['-30~-30', '-60~-60', '0~0 모자람', '30~30', '60~60'],
      'T 홈': ['-90~-90', '-90~-90 걸림 150', '0~0 걸림 180 모자람', '0~0 모자람', '90~90', '90~90 걸림 300'],
      '누운 축': ['-36.87~90 모자람', '-90~36.87 모자람', '0~0 모자람'],
      '반지름이 같은 축 둘과 필렛': ['-90~-90', '0~0 모자람', '0~90 모자람', '90~90'],
    });
  });
});
