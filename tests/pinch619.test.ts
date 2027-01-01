/**
 * 619차: 손이 끼일 데의 셈(src/app/pinch.ts). 답은 지은 치수의 손셈이다. 무작위 견줌(상자와 원기둥까지의 거리를 식으로 셈해 1 mm 칸마다 공을 놓아 보는 자)은 저장소에 넣지 않고 한 번 했다
 */
import { describe, expect, it } from 'vitest';
import { findPinches } from '../src/app/pinch';
import type { SkinShape } from '../src/app/pinchskin';
import { mulMM, rot } from './sameForms';
import { askOf, block, girth, type Move, n1, pinches, type Put, rod, sheet, type V } from './pinchcheck';

const ram = (...c: Parameters<typeof block>): Put => ({ name: '밀대', move: true, solid: block(...c) });
const wall: Put = { name: '벽', solid: block(50, -20, -20, 60, 50, 50) };
const push = (to: number, more: Partial<Move> = {}): Move => ({ slide: [1, 0, 0] as V, to, ...more });
/** 안이 60 × w × h인 통과, 그 안의 밀대. 뚜껑에 창(x0, y0, x1, y1)을 낼 수 있다 */
const tub = (w: number, h: number, hole: [number, number, number, number] | null): Put[] => {
  const out: [number, number][] = [[-5, -5], [65, -5], [65, w + 5], [-5, w + 5]];
  return [
    { name: '통', solid: sheet([out, [[0, 0], [0, w], [60, w], [60, 0]]], 0, h) }, { name: '밑', solid: block(-5, -5, -5, 65, w + 5, 0) },
    { name: '뚜껑', solid: hole ? sheet([out, [[hole[0], hole[1]], [hole[0], hole[3]], [hole[2], hole[3]], [hole[2], hole[1]]]], h, h + 5) : block(-5, -5, h, 65, w + 5, h + 5) },
  ];
};

describe('619차 손이 끼일 데', () => {
  it('벽으로 가는 밀대: 틈이 굵기가 되는 자세에서 물리고, 끝의 틈과 넓이가 손셈과 같다. 처음부터 좁거나 끝까지 굵기보다 넓으면 없다', () => {
    const g = pinches([ram(0, 0, 0, 20, 30, 30), wall], push(26), [girth(12)]);
    const [x] = g.list;
    // 앞면 30 × 30과, 그 모서리를 두른 폭 6·sin 85°의 띠
    const r = 6 * Math.sin((85 * Math.PI) / 180);
    expect([g.list.length, n1(x!.first), n1(x!.gap), n1(x!.at), n1(x!.wide), x!.entry, Math.abs(x!.area / (900 + 120 * r + Math.PI * r * r) - 1) < 0.01]).toEqual([1, '18', '4', '26', '30', 'yes', true]);
    expect([pinches([ram(0, 0, 0, 20, 30, 30), wall], push(18.02), [girth(11.98), girth(12.02)]).lines, pinches([ram(25, 0, 0, 45, 30, 30), wall], push(4), [girth(12)]).lines]).toEqual([['Ø12.02 밀대 → 벽 + 18 ~ 18 틈 12 @18 yes 20'], []]);
  });

  it('경첩: 열린 데서 닫으면 안쪽부터 물리고, 열 때는 물리지 않는다. 한쪽으로만 움직이면 그쪽만', () => {
    // 잎의 아랫면과 틀의 윗면이 축에서 0.5씩 떨어져 있다: 두 면의 사이가 85°일 때부터
    const parts: Put[] = [{ name: '잎', move: true, solid: block(0, 0, 1, 40, 20, 4) }, { name: '틀', solid: block(0, 0, -3, 40, 20, 0) }];
    const m: Move = { turn: [0, -1, 0], at: [0, 0, 0.5], to: 120 };
    const g = pinches(parts, m, [girth(12)]);
    expect([g.list.map((x) => [x.way, Math.abs(x.first - 85) < 0.5, n1(x.gap), n1(x.at), x.entry]), pinches(parts, { ...m, way: 'up' }, [girth(12)]).list]).toEqual([[[-1, true, '1', '0', 'yes']], []]);
  });

  it('도중에만 좁아지는 데를 놓치지 않고, 낮게 지나가며 밀기만 하는 것은 적지 않는다', () => {
    const lever = pinches([{ name: '레버', move: true, solid: block(0, -4, 0, 40, 4, 10) }, { name: '기둥', solid: block(-15, 45, -10, 15, 55, 20) }], { turn: [0, 0, 1], to: 180, way: 'up' }, [girth(12)]);
    // 레버의 귀(반지름 √1616)가 기둥의 밑면 45 아래를 지날 때
    const floor: Put = { name: '바닥', solid: block(-30, -10, -5, 90, 50, 0) };
    const over = (z: number): number => pinches([ram(0, 0, z, 30, 30, z + 5), floor], push(40, { way: 'up' }), [girth(12)]).list.length;
    expect([lever.list[0]!.gap.toFixed(2), Math.abs(lever.list[0]!.at - 90) < 6, over(5), over(9)]).toEqual([(45 - Math.sqrt(1616)).toFixed(2), true, 0, 1]);
  });

  it('가장 좁은 틈은 그 줄의 두 부품 사이이고, 곁에서 더 좁아지는 다른 부품은 따로 말한다(621차)', () => {
    // 벽(x 50)까지 밀대는 10, 1 떨어져 나란히 가는 판은 6까지 다가간다. 밀대에 먼저 물리는 공은 판의 귀에서 √32보다 멀다. 전에는 밀대의 줄에도 판까지의 8.2를 적었다
    const g = pinches([ram(0, 0, 0, 20, 30, 30), { name: '판', move: true, solid: block(0, 31, 0, 24, 61, 30) }, { name: '벽', solid: block(50, -10, -10, 55, 70, 40) }], push(20, { way: 'up' }), [girth(12)]);
    const says = g.list.map((x) => `${g.names[x.a]} ${n1(x.gap)} ${x.beside ? `곁 ${g.names[x.beside.a]} ${n1(x.beside.gap)}` : ''}`).sort();
    expect(says).toEqual([`밀대 10 곁 판 ${n1(Math.hypot(6, Math.sqrt(32)))}`, '판 6 ']);
  });

  it('밖에서 들어올 수 있는지: 막힌 통은 없다, 굵기보다 넓은 창이 있으면 있다, 좁은 창이면 없다', () => {
    const of = (hole: [number, number, number, number] | null): string[] => pinches([ram(0, 2, 2, 20, 28, 28), ...tub(30, 30, hole)], push(36, { way: 'up' }), [girth(12)]).of('밀대', '통').map((x) => `${n1(x.first)} ${n1(x.gap)} ${x.entry}`);
    expect([of(null), of([38, 6, 56, 24]), of([42, 10, 52, 20])]).toEqual([['28 4 no'], ['28 4 yes'], ['28 4 no']]);
  });

  it('공보다 조금 넓은 통 속처럼 공이 드는 데가 아주 좁아도 놓치지 않는다', () => {
    const g = pinches([ram(0, 1, 1, 12, 24.8, 24.9), ...tub(25.8, 25.9, null)], push(40, { way: 'down' }), [girth(25)]);
    expect(g.of('밀대', '통').map((x) => `${x.way} ${n1(x.first)} ${n1(x.gap)}`)).toEqual(['-1 25 0']);
  });

  it('두 창이 어긋나며 굵은 공을 가위처럼 무는 데: 물리는 자리가 1.5 × 3 mm뿐이어도, 어느 쪽으로 돌려 놓아도 놓치지 않는다', () => {
    // 공이 들지 못하는 데와 마주 보지 않는 데 사이의 띠. 더듬어서만 찾으면 띠의 반대쪽으로 내려가, 놓인 쪽에 따라(넷째 · 다섯째) 아무 데도 없다고 한다
    const plate = (name: string, z0: number, z1: number, x0: number, x1: number, y0: number, y1: number, move = false): Put => ({ name, ...(move ? { move: true as const } : {}), solid: sheet([[[x0 - 12, -18], [x1 + 12, -18], [x1 + 12, 40], [x0 - 12, 40]], [[x0, y0], [x0, y1], [x1, y1], [x1, y0]]], z0, z1) });
    const parts = [plate('칼판', 5.67, 8.11, 0, 22, 0, 22, true), plate('창', 0, 3.75, 9.71, 42.71, 1.35, 34.35)];
    for (const k of [0, 1, 4, 5]) {
      const at = mulMM(rot(2, 31 * k), mulMM(rot(0, 17 * k), rot(1, 53 * k)));
      const g = pinches(parts.map((p) => ({ ...p, at })), { slide: at.R.map((l) => l[0]) as V, to: 31.05, way: 'down' }, [girth(25)]);
      // 620차: 위에서 칼판의 창에 꼭 앉는 공도 물린다(0.2 mm쯤의 자리 — 전에는 놓쳤다). 창의 윗모서리 (9.71, 3.75)와 칼판의 윗모서리 (22 + s, 8.11) 사이에서 두 쪽이 96.3°로 마주 본다
      expect(g.list.map((x) => `${x.way} ${x.entry}`), `놓은 쪽 ${k}`).toEqual(['-1 yes', '-1 yes']);
      // 처음 물릴 때 공은 창의 모서리 (9.71, 0)와 칼판의 모서리 (22 + s, 5.67)에 함께 닿아 있다
      const [low, high] = [...g.list].sort((p, q) => q.first - p.first).map(({ ball: b, first }) => ({ first, c: [0, 1, 2].map((i) => at.R[0]![i]! * b[0]! + at.R[1]![i]! * b[1]! + at.R[2]![i]! * b[2]!) as V }));
      const off = ({ first, c }: NonNullable<typeof low>, fixed: number, moving: number): number[] => [Math.hypot(c[0] - 9.71, c[2] - fixed), Math.hypot(22 + first - c[0], moving - c[2])];
      expect([...off(low!, 0, 5.67), ...off(high!, 3.75, 8.11), Math.hypot(high!.c[1], 8.11 - high!.c[2]), Math.hypot(22 - high!.c[1], 8.11 - high!.c[2])].map((v) => v.toFixed(1)), `놓은 쪽 ${k}`).toEqual(['12.5', '12.5', '12.5', '12.5', '12.5', '12.5']);
    }
  });

  it('620차: 한 번은 옆으로 밀리기만 하는 자리라도, 다른 때에 벽에 물리는 좁은 띠를 놓치지 않는다', () => {
    // 13 mm 창이 난 판이 벽 위 4에서 지나간다. 바닥에 놓인 Ø16 공(가운데가 −1)은 창에 1.6 × 0.34 mm의 띠에서만 들고, 되돌아올 때 창의 뒷모서리가 벽으로 민다
    const g = pinches([
      { name: '판', move: true, solid: sheet([[[-52, -12], [-4, -12], [-4, 12], [-52, 12]], [[-28, -6.5], [-28, 6.5], [-15, 6.5], [-15, -6.5]]], 4, 7) },
      { name: '벽', solid: block(-12, -12, -14, 0, 12, 0) }, { name: '바닥', solid: block(0, -12, -14, 20, 12, -9) },
    ], push(32), [girth(16)]);
    // 공의 가운데가 x = 8, 창의 뒷모서리까지 6.5에서 6.24 사이: 29.5 ~ 29.24
    const back = g.of('판', '벽').find((x) => x.way < 0);
    expect([!!back, back!.first > 29.2 && back!.first < 29.51, back!.gap < 5.01]).toEqual([true, true, true]);
  });

  it('624차: 창의 두 옆 모서리에 0.01 mm보다 얕게 눌린 채 든 공은, 든 때가 아니라 오른쪽 모서리가 정말 누르기 시작하는 때에 물린다', () => {
    // 공 Ø16이 창(11.06 × 10.536)에 겨우 든다. 되돌아올 때 공을 벽에 누르는 자세 = 반지름 + 창의 반 높이 − 창의 오른쪽 끝
    const [hx, hy, g, x0] = [5.53, 5.268, 1.35, -12];
    const low = Number((g - Math.sqrt(64 - hy * hy) - 0.6).toFixed(4));
    const plate = { name: '판', move: true as const, solid: sheet([[[x0 - 12, -8], [x0 + 8, -8], [x0 + 8, 8], [x0 - 12, 8]], [[x0 - hx, -hy], [x0 - hx, hy], [x0 + hx, hy], [x0 + hx, -hy]]], g, g + 2) };
    const got = pinches([plate, { name: '벽', solid: block(-3, -8, -14, 0, 8, 0) }, { name: '바닥', solid: block(0, -8, low - 10, 16, 8, low - 8) }], { slide: [1, 0, 0], from: 14, to: 21 }, [girth(16)]);
    const first = Math.max(...got.of('판', '벽').filter((x) => x.way < 0).map((x) => x.first));
    expect(Math.abs(first - (8 + hy - hx - x0))).toBeLessThan(0.1);
  });

  it('넣은 범위에서는 굵기만큼 벌어지지 않는 짝을 말한다. 충분히 벌리거나, 늘 맞닿거나, 틈이 바뀌지 않는 것은 말하지 않는다', () => {
    const floor: Put = { name: '바닥', solid: block(-20, -20, -5, 50, 50, 0) };
    const lid: Put[] = [{ name: '덮개', move: true, solid: block(6, 0, 2, 120, 80, 6) }, { name: '몸', solid: sheet([[[0, 0], [126, 0], [126, 80], [0, 80]], [[14, 12], [14, 68], [112, 68], [112, 12]]], -50, 0) }];
    const turn = (to: number, more: Partial<Move> = {}): Move => ({ turn: [0, -1, 0], at: [0, 0, 2], to, ...more });
    const slab: Put[] = [{ name: '판', move: true, solid: block(0, 0, 5, 60, 40, 15) }, { name: '바닥', solid: block(-50, -50, -5, 200, 90, 0) }];
    const tell = (parts: Put[], m: Move, d: number): string => {
      const g = pinches(parts, m, [girth(d)]);
      return `${g.list.length ? '물림' : '없음'} ${g.narrow.map((x) => `${g.names[x.a]}-${g.names[x.b]} ${n1(x.gap)}`).join()}`.trim();
    };
    // 벽까지 5에서 1로 · 5°만 연 덮개의 끝은 2 + 120·sin 5° = 12.46
    expect([tell([ram(25, 0, 0, 45, 30, 30), wall, floor], push(4), 12), tell(lid, turn(5), 40)]).toEqual(['없음 밀대-벽 5', '없음 덮개-몸 12.5']);
    expect([tell([ram(0, 0, 0, 20, 30, 30), wall, floor], push(26), 12), tell(lid, turn(110), 40), tell(lid, turn(110, { way: 'up' }), 40), tell(slab, push(30), 12)]).toEqual(['물림', '물림', '없음', '없음']);
  });

  it('닫히지 않은 그물뿐인 부품도 막는 것으로 보고, 어림값이라고 한다', () => {
    const { ask } = askOf([ram(0, 0, 0, 20, 30, 30), wall], push(26), [girth(12)]);
    const w = ask.shapes[1]!;
    // 벽의 삼각형 둘을 떼고 면의 표를 버린다: 안팎이 없어도 겉까지의 거리는 잰다
    const I = (w.indices ?? Uint32Array.from({ length: w.positions.length / 3 }, (_, i) => i)).filter((_, i) => i < 30);
    const open: SkinShape = { positions: w.positions, indices: I, triStart: Uint32Array.of(0, 10), kinds: Uint8Array.of(0), params: new Float64Array(8), faceNames: ['mesh'], open: true, ...(w.matrix ? { matrix: w.matrix } : {}), ...(w.origin ? { origin: w.origin } : {}) };
    const g = findPinches({ ...ask, shapes: [ask.shapes[0]!, open, null] });
    const x = g.list.find((q) => n1(q.gap) === '4');
    expect([x && n1(x.first), x?.approx, g.unread]).toEqual(['18', true, [2]]);
  });

  it('늘 벌어져 있어야 할 틈과 늘 막혀 있어야 할 틈을 넣으면 그것으로 보고, 인치 파일과 둥근 부품에서도 같다', () => {
    const parts = [ram(0, 0, 0, 20, 30, 30), wall];
    const g = pinches(parts, push(12, { way: 'up' }), [girth(12), girth(12, 25), girth(20, null, 17)]);
    expect(g.list.map((x) => `${x.girth} ${n1(x.first)} ${n1(x.gap)}`)).toEqual(['1 5 18', '2 10 18']);
    // 반지름 20인 롤러가 바닥 위 3으로 지나간다. 공은 앞쪽 √(26² − 17²) = 19.67에서부터 물리고, 롤러가 거기까지 가야 3이 된다
    const roll = pinches([{ name: '롤러', move: true, solid: rod(20, 0, 20) }, { name: '바닥', solid: block(-60, -33, -5, 60, -23, 25) }], push(10, { way: 'up' }), [girth(12)], { unit: 'inch' });
    expect([roll.list.length, roll.list[0]!.gap.toFixed(2)]).toEqual([1, (Math.hypot(Math.sqrt(26 ** 2 - 17 ** 2) - 10, 23) - 20).toFixed(2)]);
  });
});
