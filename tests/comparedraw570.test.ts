/** 570차: 견준 결과의 종이에 넣는 그림의 셈(src/app/comparedraw.ts · comparejob.ts rowPicture) — 답을 아는 조립에서 달라진 면의 번호 · 자리 · 보이는 곳, 앞 판을 겹쳐 놓은 자리, 단위가 다른 파일 */
import { beforeAll, describe, expect, it } from 'vitest';
import type { DrawnMark, DrawnSide, RowPicture } from '../src/app/comparedraw';
import { compareFiles, type CompareDone } from '../src/app/comparejob';
import { figure } from '../src/app/comparepdf';
import { extremes, type P2 } from '../src/app/outline';
import { plate, shift, write } from './comparecheck';
import { panel } from './facecheck';
import { bothParts } from './papercheck';
import { mulMM, rot } from './sameForms';
import { board, inked, soupOf } from './skincheck';
import { part } from './speccheck';
import { type P3, sphere } from './stepText';

type Drawn = { done: CompareDone; of: (name: string) => RowPicture | null };
const draw = async (a: string, b: string): Promise<Drawn> => {
  let picture: (k: number) => RowPicture | null = () => null;
  const file = (name: string, text: string) => ({ name, data: { arrayBuffer: async () => new TextEncoder().encode(text).buffer } as unknown as Blob });
  const done = await compareFiles({ old: file('a.stp', a), now: file('b.stp', b), hidden: false }, () => {}, (_, p) => (picture = p));
  return { done, of: (name) => picture(done.rows.findIndex((x) => x.name === name)) };
};
/** 세계의 점 → 그림 */
const flat = ({ axes }: RowPicture, p: P3): P2 => [0, 1].map((k) => p.reduce((n, v, i) => n + v * axes[i]![k]!, 0)) as P2;
/** 그림의 점이 높이 z의 평면에 있다면 그 세계의 X · Y */
const lift = (pic: RowPicture, [x, y]: P2, z: number): P2 => {
  const [a, b, c] = pic.axes;
  const [p, q] = [x - z * c[0], y - z * c[1]];
  const d = a[0] * b[1] - a[1] * b[0];
  return [(p * b[1] - q * b[0]) / d, (a[0] * q - a[1] * p) / d];
};
/** 테두리의 점이 모두 높이 zs 가운데 하나에서 (x, y)를 지나는 반지름 r의 원 위에 있는지: 가장 크게 어긋난 거리 */
const off = (pic: RowPicture, lines: readonly P2[][], [x, y]: P2, zs: readonly number[], rs: readonly number[]): number =>
  lines.flat().reduce((worst, q) => Math.max(worst, Math.min(...zs.flatMap((z) => { const [u, v] = lift(pic, q, z); return rs.map((r) => Math.abs(Math.hypot(u - x, v - y) - r)); }))), 0);
const mark = (s: DrawnSide | undefined, no: number): DrawnMark => s!.marks.find((m) => m.no === no)!;
const numbers = (s: DrawnSide | undefined): number[] | undefined => s?.marks.map((m) => m.no);
/** 선들의 끝과 극점 */
const ends = (s: DrawnSide): P2[] => s.lines.flatMap(extremes);
/** a의 점마다 b에서 가장 가까운 점까지의 거리 가운데 k번째로 큰 것 */
const apart = (a: readonly P2[], b: readonly P2[]): number => Math.max(...a.map((p) => Math.min(...b.map((q) => Math.hypot(p[0] - q[0], p[1] - q[1])))));

describe('갈래가 모두 든 조립', () => {
  let kit: Drawn;
  beforeAll(async () => {
    const [a, b] = bothParts().map((kids) => write({ name: '조립', kids })) as [string, string];
    kit = await draw(a, b);
  });

  it('갈래마다 그릴 쪽: 더해진 것은 지금만, 빠진 것은 앞 판만, 모양과 자리가 같은 것은 지금만', () => {
    const sides = kit.done.rows.map((x) => {
      const p = kit.of(x.name)!;
      return [x.kind, x.name, !!p.old, !!p.now, numbers(p.old) ?? [], numbers(p.now) ?? []];
    });
    expect(sides).toEqual([
      ['changed', '브래킷 (앞)', true, true, [2, 3], [1, 2, 3]],
      ['changed', 'Side plate', true, true, [1, 2], [1, 2]],
      ['changed', 'Welded sheet', true, true, [1], [1]],
      ['spec', '덮개', false, true, [], []],
      ['moved', '축', true, true, [], []],
      ['moved', '핀 M6', true, true, [], []],
      ['added', '새 손잡이', false, true, [], []],
      ['removed', '손잡이', true, false, [], []],
      ['renamed', '새 이름', false, true, [], []],
      ['unknown', '얇은 판', true, true, [], []],
    ]);
  });

  it('번호는 목록의 차례이고, 테두리는 그 구멍의 원이다. 위의 원은 보이고 바닥의 원은 거의 가려진다', () => {
    const p = kit.of('브래킷 (앞)')!;
    // 셋이 y로 100씩 떨어져 있고 그 가운데 하나를 그린다: 두 그림은 같은 것이다
    const y = [0, 100, 200].find((v) => off(p, mark(p.now, 1).on, [15, 12 + v], [0, 10], [4]) < 1e-3)!;
    // 치수가 붙은 구멍 A(1), 지름이 바뀐 C(2), 옮긴 카운터보어 B(3). 판은 두께 10이다
    const seats: [DrawnSide | undefined, number, P2, number[], number[]][] = [
      [p.now, 1, [15, y + 12], [0, 10], [4]],
      [p.old, 2, [65, y + 12], [0, 10], [3]],
      [p.now, 2, [65, y + 12], [0, 10], [4]],
      [p.old, 3, [40, y + 30], [0, 6, 10], [5, 8]],
      [p.now, 3, [46, y + 30], [0, 6, 10], [5, 8]],
    ];
    const far = seats.map(([s, no, c, zs, rs]) => off(p, [...mark(s, no).on, ...mark(s, no).off], c, zs, rs));
    expect(Math.max(...far)).toBeLessThan(1e-3);
    const long = (l: readonly P2[][]): number => l.reduce((n, x) => n + x.slice(1).reduce((m, q, i) => m + Math.hypot(q[0] - x[i]![0], q[1] - x[i]![1]), 0), 0);
    const top = (s: DrawnSide | undefined, no: number, c: P2, r: number): [number, number] => {
      const m = mark(s, no);
      const at = (l: P2[]): boolean => off(p, [l], c, [10], [r]) < 1e-3;
      return [long(m.on.filter(at)), long(m.off.filter(at))];
    };
    // 윗면의 원은 온통 보인다
    for (const [s, no, c, r] of [[p.now, 1, [15, y + 12], 4], [p.old, 2, [65, y + 12], 3], [p.now, 3, [46, y + 30], 8]] as const) {
      const [on, hid] = top(s, no, [...c], r);
      expect([on > 4.5 * r, hid]).toEqual([true, 0]);
    }
    expect(long(mark(p.now, 1).off)).toBeGreaterThan(long(mark(p.now, 1).on) * 0.5);
  });

  it('옮긴 부품의 두 그림은 옮긴 만큼 떨어져 있고, 돌린 것은 돌린 자리에 있다', () => {
    const axis = kit.of('축')!;
    const by = flat(axis, [0, 12, 5]);
    const shifted = ends(axis.old!).map(([x, y]): P2 => [x + by[0], y + by[1]]);
    expect([apart(shifted, ends(axis.now!)), apart(ends(axis.now!), shifted)].every((v) => v < 1e-6)).toBe(true);
    // 화살표의 두 끝(부품의 가운데)도
    expect(axis.now!.mid.map((v, k) => v - axis.old!.mid[k]!)).toEqual([expect.closeTo(by[0], 6), expect.closeTo(by[1], 6)]);
    const pin = kit.of('핀 M6')!;
    // 머리 밑면의 가운데(제자리)와 끝면의 가운데: 끝면의 테두리가 돌린 자리에 놓인다
    const end = (R: (p: P3) => P3, s: DrawnSide): number => {
      const c = flat(pin, R([0, 0, 24]));
      const u = [R([3, 0, 0]), R([0, 3, 0])].map((v) => flat(pin, v.map((x, k) => x - R([0, 0, 0])[k]!) as P3));
      const rim = Array.from({ length: 24 }, (_, i): P2 => [0, 1].map((k) => c[k]! + Math.cos((i * Math.PI) / 12) * u[0]![k]! + Math.sin((i * Math.PI) / 12) * u[1]![k]!) as P2);
      return Math.max(...[0, 1].map((k) => Math.max(...rim.map((q) => q[k]!)) - s.box[k + 2]!));
    };
    const M = rot(1, 30);
    const turned = (p: P3): P3 => [0, 1, 2].map((i) => M.R[i]!.reduce((n, v, k) => n + v * p[k]!, [550, 0, 0][i]!)) as P3;
    expect(end(turned, pin.now!)).toBeLessThan(1e-6);
    expect(end((p) => [p[0] + 550, p[1], p[2]], pin.old!)).toBeLessThan(1e-6);
  });
});

it('모양이 바뀌고 자리도 옮긴 부품: 앞 판을 지금 자리로 옮겨 그려, 그대로인 테두리가 겹친다. 삼각형으로 적은 것과 inch 파일도', async () => {
  const make = (x: number) => panel({ size: [60, 40, 10], corner: [5, 0, 0, 0], bores: [{ id: 'A', at: [15, 12], r: 4 }, { id: 'B', at: [x, 30], r: 3 }] });
  const mesh = (x: number) => inked(soupOf(board({ size: [60, 40, 10], holes: [[15, 12, 4], [x, 30, 3]] })));
  const seat = mulMM({ ...rot(2, 90), t: [30, 40, 50] }, rot(0, 25));
  const still = [0, 1, 2].map((i) => ({ name: `받침 ${i}`, solid: plate(i), at: shift(200 * i, 500, 0) }));
  const [a, b] = [write({ name: '조립', kids: [part('판', make(40)), { name: '그물 판', solid: mesh(40), at: shift(300, 0, 0) }, ...still] }, { unit: 'inch' }), write({ name: '조립', kids: [part('판', make(48), {}, seat), { name: '그물 판', solid: mesh(48), at: mulMM(shift(300, 0, 0), seat) }, ...still] })];
  const { done, of } = await draw(a, b);
  expect(done.rows.map((x) => [x.kind, x.name])).toEqual([['changed', '판'], ['changed', '그물 판']]);
  for (const name of ['판', '그물 판']) {
    const p = of(name)!;
    // 판의 여덟 귀(둥글린 하나는 빼고) 가운데 그림의 가장 바깥에 놓이는 네 변이 같다
    expect(p.old!.box.map((v, k) => Math.abs(v - p.now!.box[k]!) < 2e-3), name).toEqual([true, true, true, true]);
    const size = Math.hypot(p.now!.box[2] - p.now!.box[0], p.now!.box[3] - p.now!.box[1]);
    expect([size > 40, size < 90]).toEqual([true, true]);
    // 삼각형으로 적은 것은 구멍이 있던 자리와 새 자리가 따로 달라진 곳이다
    const n = name === '판' ? [1] : [1, 2];
    expect([numbers(p.old), numbers(p.now)]).toEqual([n, n]);
  }
});

it('온 공의 면에는 테두리가 없다: 지름 치수가 바뀐 줄의 번호를 그림에 적지 못했다고 알린다', async () => {
  const ball = (value: number): string => write({ name: '조립', kids: [part('공', { solid: (w) => sphere(w, 5), tags: ['겉'] }, { marks: [{ type: 'DIMENSIONAL_SIZE', name: 'diameter', at: ['겉'], value }] })] });
  const { done, of } = await draw(ball(10), ball(10.1));
  expect(done.rows.map((x) => [x.kind, x.spec?.map((l) => l.what)])).toEqual([['spec', ['dimension']]]);
  const p = of('공')!;
  expect(p.now!.marks).toEqual([{ no: 1, on: [], off: [] }]);
  expect(figure(p, 'spec', () => ({ tint: 0, dash: false })).missed).toEqual([1]);
});

it('안쪽에서만 바뀐 면은 그 면이 보이는 쪽에서 본다', async () => {
  const at = shift(0, 0, 0);
  const make = (deep: number) => panel({ size: [60, 40, 30], corner: [0, 0, 0, 0], bores: [{ id: 'A', at: [30, 20], r: 12, deep }] });
  const up = part('윗구멍', make(8), {}, at);
  const flip = (deep: number, dy: number) => part('아랫구멍', make(deep), {}, { ...rot(0, 180), t: [0, dy, 30] });
  const still = [0, 1, 2].map((i) => ({ name: `받침 ${i}`, solid: plate(i), at: shift(200 * i, 500, 0) }));
  const { of } = await draw(write({ name: '조립', kids: [up, flip(6, 300), ...still] }), write({ name: '조립', kids: [part('윗구멍', make(12), {}, at), flip(10, 300), ...still] }));
  const tall = (name: string): number => of(name)!.axes[2]![1]!;
  // 위에서 볼 때는 +Z가 위로, 아래에서 볼 때도 위로 — 보는 쪽은 바닥 원이 보이는지로 안다
  const seen = (name: string): boolean => of(name)!.now!.marks.every((m) => m.on.length > 0);
  expect([seen('윗구멍'), seen('아랫구멍'), tall('윗구멍') > 0, tall('아랫구멍') > 0]).toEqual([true, true, true, true]);
});
