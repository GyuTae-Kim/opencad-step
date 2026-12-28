/**
 * 614차: 상자와 팔레트에 담는 셈(src/app/pack.ts)과 부품을 두른 네모(src/app/hug.ts). 답은 손셈이고, 무작위로 지은 조립 300개를 꼭짓점까지 옮겨 되짚은 것과 모든 자리를 대어 본 것은 저장소 밖에서 했다
 */
import { describe, expect, it } from 'vitest';
import { hug, inHug } from '../src/app/hug';
import { crates, type Goods, pack, panelsOf, put, solve, TURNS, turned, type V3 } from '../src/app/pack';

const goods = (size: V3, count: number, more: Partial<Goods> = {}): Goods => ({ size, count, kg: 1, lie: true, bear: true, ...more });
const tight = { between: 0, wall: 0, hold: 0.7 };
const cube = (s: readonly number[]): number => s[0]! * s[1]! * s[2]!;

describe('614차 담기', () => {
  it('딱 맞는 여덟은 한 상자에 다 들고, 완충을 주면 벽 쪽 둘과 사이 하나만큼 더 커야 한다', () => {
    const box = (s: V3) => [{ size: s, load: null }];
    const eight = [goods([50, 40, 30], 8)];
    expect(pack(eight, box([100, 80, 60]), tight).bins.map((b) => b.spots.length)).toEqual([8]);
    const care = { between: 5, wall: 10, hold: 0.7 };
    // 2 × 50 + 5 + 2 × 10 = 125, 2 × 40 + 25 = 105, 2 × 30 + 25 = 85
    expect(pack(eight, box([125, 105, 85]), care).bins.length).toBe(1);
    expect(pack(eight, box([125, 105, 84.9]), care).bins.length).toBe(2);
    // 안쪽 귀에서 벽의 완충만큼 떨어져 시작한다
    expect(pack(eight, box([125, 105, 85]), care).bins[0]!.spots[0]!.at).toEqual([10, 10, 10]);
  });

  it('무게의 한도로 나누고, 부피와 무게에서 가장 적은 수를 따로 낸다', () => {
    const r = pack([goods([10, 10, 10], 10, { kg: 3 })], [{ size: [100, 100, 100], load: 10 }], tight);
    expect([r.bins.map((b) => b.spots.length), r.least]).toEqual([[3, 3, 3, 1], { volume: 1, weight: 3 }]);
  });

  it('들지 않는 것은 가장 가까운 상자와 어느 변이 얼마나 모자란지 말한다. 눕히지 않을 것은 높이로 견준다', () => {
    const spaces = [{ size: [100, 80, 60] as V3, load: null }, { size: [300, 40, 40] as V3, load: 5 }];
    const long = pack([goods([20, 20, 310], 1)], spaces, tight);
    expect(long.misfits).toEqual([{ goods: 0, space: 1, over: [10, 0, 0], kg: 0 }]);
    const tall = pack([goods([20, 20, 70], 1, { lie: false })], spaces.slice(0, 1), tight);
    expect([tall.bins, tall.misfits[0]!.over]).toEqual([[], [0, 0, 10]]);
    expect(pack([goods([20, 20, 70], 1)], spaces.slice(0, 1), tight).bins.length).toBe(1);
    expect(pack([goods([200, 20, 20], 1, { kg: 7 })], spaces, tight).misfits).toEqual([{ goods: 0, space: 1, over: [0, 0, 0], kg: expect.closeTo(2, 6) }]);
  });

  it('위에 얹지 않을 것 위는 비우고, 넣는 차례는 아래 것부터이며, 밑이 받쳐진다', () => {
    const list = [goods([50, 50, 20], 1, { bear: false }), goods([50, 50, 20], 3)];
    const [a, b] = [pack(list, [{ size: [50, 50, 80], load: null }], tight), pack(list.map((g) => ({ ...g, bear: false })), [{ size: [50, 50, 80], load: null }], tight)];
    // 모두 얹지 못하면 20 × 50으로 세워 둘씩: 두 상자
    expect([a.bins.map((x) => x.spots.map((s) => [s.goods, s.at[2]])), b.bins.length]).toEqual([[[[1, 0], [1, 20], [1, 40], [0, 60]]], 2]);
    // 가는 기둥 위에 넓은 판은 놓이지 않는다: 밑의 1/25만 받쳐진다
    const slim = pack([goods([10, 10, 50], 1, { lie: false }), goods([50, 50, 10], 1, { lie: false })], [{ size: [50, 50, 60], load: null }], tight);
    expect(slim.bins.length === 1 && slim.bins[0]!.spots.map((s) => s.goods)).toEqual([1, 0]);
  });

  it('다 담은 뒤 덜 찬 상자는 더 작은 상자로 바꾼다', () => {
    const r = pack([goods([50, 50, 50], 9)], [{ size: [50, 50, 50], load: null }, { size: [100, 100, 100], load: null }], tight);
    expect(r.bins.map((b) => [b.space, b.spots.length])).toEqual([[1, 8], [0, 1]]);
  });

  it('맞춘 상자는 넷을 나란히 쌓은 가장 작은 것이고, 판 여섯 장의 부피는 바깥에서 안을 뺀 것과 같다', () => {
    const r = crates([goods([100, 50, 20], 4)], { size: [null, null, null], load: null }, { between: 10, wall: 20, hold: 0.7 });
    // 완충을 더한 110 × 60 × 30 넷을 140 × 150 × 90(안)에. 부피가 같은 것 가운데 낮은 것
    expect([r.bins.length, r.spaces[0]!.size]).toEqual([1, [150, 140, 90]]);
    // 자의 눈금까지 올리되 한도는 넘지 않는다
    const cut = (v: number, round: number, top: number | null = null) => crates([goods([v, 50, 20], 1)], { size: [top, null, null], load: null, round }, tight).spaces[0]!.size;
    expect([cut(100.2, 1), cut(100, 1), cut(100.2, 1, 100.4), cut(100.2, 0)]).toEqual([[101, 50, 20], [100, 50, 20], [100.4, 50, 20], [100.2, 50, 20]]);
    for (const corner of ['long', 'short'] as const)
      for (const ends of ['over', 'inside'] as const) {
        const [size, t]: [V3, number] = [[150, 140, 90], 12];
        const p = panelsOf(size, { thick: t, corner, ends });
        expect(2 * t * (p.floor[0] * p.floor[1] + p.long[0] * p.long[1] + p.short[0] * p.short[1])).toBeCloseTo(cube(p.outer) - cube(size), 6);
      }
    expect(panelsOf([150, 140, 90], { thick: 12, corner: 'long', ends: 'over' })).toEqual({ outer: [174, 164, 114], floor: [174, 164], long: [174, 90], short: [140, 90] });
    // 바깥 치수의 한도는 판의 두께를 뺀 안에서 지킨다: 넷이 두 상자로 나뉜다
    const job = { goods: [goods([100, 50, 20], 4)], care: tight, own: null, made: { max: [124, 74, 64] as [number, number, number], load: null, joinery: { thick: 12, corner: 'long', ends: 'over' } as const, rho: 600, round: 0 }, deck: null };
    const two = solve(job);
    expect([two.bins.map((b) => b.spots.length), two.cases[0]!.outer, two.cases[0]!.tare]).toEqual([[2, 2], [124, 74, 64], expect.closeTo((124 * 74 * 64 - 100 * 50 * 40) * 600e-9, 9)]);
  });

  it('팔레트에는 바깥 치수로 놓고, 무게에는 상자의 무게도 넣는다', () => {
    const own = [{ size: [380, 380, 180] as V3, load: null, thick: 10, tare: 4 }];
    const made = { max: [null, null, null] as [null, null, null], load: null, joinery: { thick: 0, corner: 'long', ends: 'over' } as const, rho: null, round: 0 };
    const job = (load: number | null, wide = 800) => solve({ goods: [goods([380, 380, 180], 10, { kg: 6 })], care: tight, own, made, deck: { size: [1200, wide, 400], load } }).pallets!.bins.map((b) => b.spots.length);
    // 400 × 400 × 200은 1200 × 800에 여섯, 두 단이면 열둘. 하나가 10 kg이라 45 kg이면 넷씩
    expect([job(null), job(45), job(null, 799)]).toEqual([[10], [4, 4, 2], [6, 4]]);
  });

  it('여섯 방향 모두 거울상이 되지 않게 옮긴다', () => {
    const size: V3 = [3, 5, 7];
    for (let turn = 0; turn < TURNS.length; turn++) {
      const [o, x, y, z] = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]].map((q) => put(q, size, turn, [10, 20, 30])) as [V3, V3, V3, V3];
      const [a, b, c] = [x, y, z].map((p) => p.map((v, k) => v - o[k]!)) as [V3, V3, V3];
      expect(a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])).toBe(1);
      const [p, q, s] = [put([0, 0, 0], size, turn, [0, 0, 0]), put(size, size, turn, [0, 0, 0]), turned(size, turn)];
      expect(p.map((v, k) => [Math.min(v, q[k]!), Math.max(v, q[k]!)])).toEqual(s.map((v) => [0, v]));
    }
  });
});

describe('614차 부품을 두른 네모', () => {
  /** z축의 원기둥(12면)을 축 w로 돌려 놓은 것. 법선은 참 원의 것 */
  const drum = (r: number, h: number, m: number[]) => {
    const [P, N]: [number[], number[]] = [[], []];
    const n = 12;
    const at = (k: number): [number, number] => [Math.cos((k * 2 * Math.PI) / n + 0.2), Math.sin((k * 2 * Math.PI) / n + 0.2)];
    for (let k = 0; k < n; k++) {
      const [a, b] = [at(k), at(k + 1)];
      for (const [q, z] of [[a, 0], [b, 0], [b, h], [a, 0], [b, h], [a, h]] as const) {
        P.push(r * q[0], r * q[1], z);
        N.push(q[0], q[1], 0);
      }
      for (const [q, z, s] of [[[0, 0], 0, -1], [b, 0, -1], [a, 0, -1], [[0, 0], h, 1], [a, h, 1], [b, h, 1]] as const) {
        P.push(r * q[0], r * q[1], z);
        N.push(0, 0, s);
      }
    }
    return { shape: { positions: Float32Array.from(P), normals: Float32Array.from(N) }, seat: { shape: 0, matrix: m } };
  };
  it('비스듬히 놓인 것도 제 면에 맞춰 두르고, 둥근 벽은 삼각형이 아니라 참 지름으로 잰다', () => {
    const [c, s] = [Math.cos(0.6), Math.sin(0.6)];
    const { shape, seat } = drum(20, 90, [c, s, 0, 0, 0, 0, 1, 0, s, 0 - c, 0, 0, 5, 6, 7, 1]);
    const h = hug([shape], [seat], 1, null)!;
    // 열두 면의 꼭짓점만 재면 지름이 38.64 ~ 40이다
    expect(h.size.slice().sort((a, b) => a - b).map((v) => Number(v.toFixed(2)))).toEqual([40, 40, 90]);
    const mm = hug([shape], [seat], 25.4, null)!;
    expect(cube(mm.size) / cube(h.size)).toBeCloseTo(25.4 ** 3, 0);
    // 세워 둘 것은 정한 쪽을 그대로 위에
    const up = hug([shape], [seat], 1, [0, 0, 1])!;
    expect([up.axes[2], up.size[2]! > 40.1 || Math.abs(up.size[2]! - 40) < 0.01]).toEqual([[0, 0, 1], true]);
    const q = inHug(h, [5, 6, 7]);
    expect(q.every((v, k) => v > -1e-3 && v < h.size[k]! + 1e-3)).toBe(true);
  });
});
