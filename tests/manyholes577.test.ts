/**
 * 577차: 구멍이 많은 면(다공판 · 체)의 삼각형 나누기. earcut은 구멍 수의 제곱으로 느려져(4,900개 33초) 256개부터는 스스로 갈라서 자른다(src/manyholes.ts).
 * 시간이 아니라 earcut을 부른 횟수로 지키고, 넓이는 지은 다각형의 넓이(판 − 구멍)에서, 이음은 고리의 변이 꼭 한 번 · 안쪽 변이 꼭 두 번 쓰이는지로 본다.
 * 무작위 견줌 320장과 만 개의 시간은 차수에서 한 번 따로 돌렸다(README)
 */
import earcut from 'earcut';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cutEars, cutPieces, MANY_HOLES } from '../src/manyholes';
import { triangulateRobust } from '../src/tessellate';
import { load } from './centercheck';
import { extrude, rect, rev } from './solids';
import { StepText } from './stepText';

vi.mock('earcut', async (real) => {
  const m = await real<typeof import('earcut')>();
  return { ...m, default: vi.fn(m.default) };
});
beforeEach(() => void vi.mocked(earcut).mockClear());

type P = [number, number];
const N = 16;
const W = 10 * N + 10;
const PLATE: P[] = [[0, 0], [W, 0], [W, W], [0, W]];
const box = (x: number, y: number, a: number, b = a): P[] => [[x - a, y - b], [x + a, y - b], [x + a, y + b], [x - a, y + b]];
const ngon = (x: number, y: number, r: number, k: number, from = 0): P[] => Array.from({ length: k }, (_, i) => [x + r * Math.cos(from + (2 * Math.PI * i) / k), y + r * Math.sin(from + (2 * Math.PI * i) / k)]);
/** 간격 10인 격자(칸마다 i · j) */
const grid = (f: (x: number, y: number, i: number, j: number) => P[], n = N * N): P[][] => Array.from({ length: n }, (_, k) => f(10 + 10 * (k % N), 10 + 10 * Math.floor(k / N), k % N, Math.floor(k / N)));
const spin = (r: P[], a: number, [ox, oy]: P = [0, 0]): P[] => r.map(([x, y]) => [ox + x * Math.cos(a) - y * Math.sin(a), oy + x * Math.sin(a) + y * Math.cos(a)]);
const area = (r: readonly P[]): number => {
  const [x, y] = r[0]!;
  return Math.abs(r.reduce((s, p, i) => s + (r.at(i - 1)![0] - x) * (p[1] - y) - (p[0] - x) * (r.at(i - 1)![1] - y), 0)) / 2;
};
const flat = (rings: readonly P[][]): { xy: number[]; holes: number[]; nv: number } => {
  const xy: number[] = [];
  const holes: number[] = [];
  for (const [i, r] of rings.entries()) {
    if (i) holes.push(xy.length / 2);
    for (const p of r) xy.push(p[0], p[1]);
  }
  return { xy, holes, nv: xy.length / 2 };
};
/** 넓이가 손셈과 같은지, 뒤집힌 삼각형 · 한 번이 아닌 고리의 변 · 두 번이 아닌 안쪽 변의 수 */
const look = (rings: readonly P[][]): { area: boolean; back: number; ring: number; inner: number; earcut: number } => {
  const { xy, holes, nv } = flat(rings);
  const t = triangulateRobust(xy, holes, nv);
  const used = new Map<number, number>();
  const key = (a: number, b: number): number => Math.min(a, b) * nv + Math.max(a, b);
  const signs: number[] = [];
  for (let i = 0; i < t.length; i += 3) {
    const [a, b, c] = [t[i]!, t[i + 1]!, t[i + 2]!];
    signs.push(((xy[b * 2]! - xy[a * 2]!) * (xy[c * 2 + 1]! - xy[a * 2 + 1]!) - (xy[c * 2]! - xy[a * 2]!) * (xy[b * 2 + 1]! - xy[a * 2 + 1]!)) / 2);
    for (const k of [key(a, b), key(b, c), key(c, a)]) used.set(k, (used.get(k) ?? 0) + 1);
  }
  let ring = 0;
  for (const [i, from] of [0, ...holes].entries()) {
    const n = rings[i]!.length;
    for (let k = 0; k < n; k++) {
      const e = key(from + k, from + ((k + 1) % n));
      if (used.get(e) !== 1) ring++;
      used.delete(e);
    }
  }
  const got = signs.reduce((s, v) => s + v, 0);
  const want = area(rings[0]!) - rings.slice(1).reduce((s, r) => s + area(r), 0);
  return { area: Math.abs(Math.abs(got) - want) < 1e-9 * want, back: signs.filter((v) => v * got <= 0).length, ring, inner: [...used.values()].filter((v) => v !== 2).length, earcut: vi.mocked(earcut).mock.calls.length };
};

describe('577차 구멍이 많은 면', () => {
  it('구멍 256개: 넓이가 판 − 구멍이고 고리의 변마다 삼각형이 하나, 안쪽 변마다 둘이며, 구멍 수의 제곱인 길을 부르지 않는다', () => {
    const comb: P[] = [[-5, -9], ...Array.from({ length: N }, (_, i): P[] => [[10 * i + 4.4, -9], [10 * i + 5, 160], [10 * i + 5.6, -9]]).flat(), [W, -9], [W, W], [-5, W]];
    const shapes: Record<string, P[][]> = {
      '고른 격자(첫 점이 모두 한 줄)': [PLATE, ...grid((x, y) => ngon(x, y, 2.5, 8))],
      '엇갈린 격자': [PLATE, ...grid((x, y, i) => ngon(x, y + (i % 2 ? 4 : -1), 2.5, 8))],
      '크기 섞임': [PLATE, ...grid((x, y, i, j) => ngon(x, y, 0.3 + ((i * 7 + j * 5) % 12) * 0.38, 3 + ((i + j) % 5), i))],
      '틈 0.00001': [PLATE, ...grid((x, y) => box(x, y, 4.999995))],
      '긴 구멍': [PLATE, ...grid((x, y, i) => (i % 2 ? box(x, y, 0.4, 4.9) : box(x, y, 4.5, 0.3)))],
      '오목한 구멍': [PLATE, ...grid((x, y) => [[x - 4, y - 4], [x + 4, y - 4], [x + 4, y - 3], [x - 3, y - 3], [x - 3, y + 3], [x + 4, y + 3], [x + 4, y + 4], [x - 4, y + 4]])],
      '오목한 둘레': [comb, ...grid((x, y) => box(x, y, 2))],
      '기울고 먼 면': [PLATE, ...grid((x, y) => box(x, y, 3))].map((r) => spin(r, 0.7, [4e5, -9e5])),
      '훑는 방향과 나란함': [PLATE, ...grid((x, y) => box(x, y, 3))].map((r) => spin(r, -Math.atan((Math.sqrt(5) - 1) / 2))),
      '도는 쪽이 섞임': [[...PLATE].reverse(), ...grid((x, y, i, j) => ((i + j) % 2 ? box(x, y, 3) : box(x, y, 3).reverse()))],
      '한 줄': [[[0, 0], [2600, 0], [2600, 20], [0, 20]], ...grid((_x, _y, i, j) => box(10 + 10 * (i + N * j), 10, 3))],
    };
    const right = { area: true, back: 0, ring: 0, inner: 0, earcut: 0 };
    expect(Object.entries(shapes).flatMap(([name, rings]) => (JSON.stringify(look(rings)) === JSON.stringify(right) ? [] : [name]))).toEqual([]);
  });

  it('구멍 255개까지는 삼각형까지 earcut 그대로다', () => {
    const { xy, holes } = flat([PLATE, ...grid((x, y) => ngon(x, y, 2.5, 6), MANY_HOLES - 1)]);
    const t = cutEars(xy, holes);
    expect(vi.mocked(earcut)).toHaveBeenCalledTimes(1);
    expect(t).toEqual(earcut(xy, holes, 2));
  });

  it('구멍끼리 엇갈려 갈라 자를 수 없으면 earcut에 그대로 맡기고, 잇달아 겹친 점은 하나로 본다', () => {
    const holes = grid((x, y) => box(x, y, 3));
    const crossed = flat([PLATE, ...holes.with(40, box(94, 30, 3))]);
    expect(cutPieces(crossed.xy, crossed.holes)).toBeNull();
    expect(cutEars(crossed.xy, crossed.holes)).toEqual(earcut(crossed.xy, crossed.holes, 2));
    const twice = flat([PLATE, ...holes.with(7, [[77, 7], [77, 7], [83, 7], [83, 13], [77, 13], [77, 7]])]);
    const t = cutPieces(twice.xy, twice.holes)!;
    const sum = t.reduce((s, _, i) => (i % 3 ? s : s + area([0, 1, 2].map((e): P => [twice.xy[t[i + e]! * 2]!, twice.xy[t[i + e]! * 2 + 1]!]))), 0);
    expect(sum).toBeCloseTo(W * W - 256 * 36, 6);
  });

  it('파일로 읽은 다공판: 이웃한 면과 틈이 없고 부피가 손셈과 같다', () => {
    const w = new StepText();
    w.product('체', [extrude(w, [rect(0, 0, W, W), ...grid((x, y) => [[x, y]]).flat().map(([x, y]) => rev(rect(x - 3, y - 3, x + 3, y + 3)))], 0, 5)], w.context());
    const [m] = load(w).scene.meshes;
    const ids = m!.indices!;
    const at = (i: number): number[] => [...m!.positions.slice(i * 3, i * 3 + 3)];
    const half = new Map<string, number>();
    let volume = 0;
    for (let t = 0; t < ids.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map((e) => at(ids[t + e]!)) as [number[], number[], number[]];
      volume += (a[0]! * (b[1]! * c[2]! - b[2]! * c[1]!) + a[1]! * (b[2]! * c[0]! - b[0]! * c[2]!) + a[2]! * (b[0]! * c[1]! - b[1]! * c[0]!)) / 6;
      // 가는 쪽 +1, 오는 쪽 −1: 닫힌 껍질이면 모두 0이 된다
      for (const [p, q] of [[a, b], [b, c], [c, a]] as const) {
        const ahead = p.join() < q.join();
        const edge = (ahead ? [p, q] : [q, p]).join('|');
        half.set(edge, (half.get(edge) ?? 0) + (ahead ? 1 : -1));
      }
    }
    expect([...half.values()].filter((v) => v !== 0)).toEqual([]);
    expect(volume).toBeCloseTo(5 * (W * W - 256 * 36), 3);
  });
});
