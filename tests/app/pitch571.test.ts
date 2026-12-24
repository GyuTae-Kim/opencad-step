/**
 * 571차: 볼트 구멍 원(피치원). README에 정해 적은 규칙(몇 개부터 · 네모로 놓인 넷 · 빠지거나 벗어난 자리 · 피치원 둘 이상 · 허용 값 · 격자)을 하나씩,
 * 답을 손으로 아는 판에서 본다. 투영도의 원과 짧은 중심선 · 표 · 알림도 손셈의 자리와 견준다. 무작위 견줌은 pitchrandom571이 한다
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_DISPLAY } from '../../src/app/display';
import { holeShape } from '../../src/app/holetable';
import { readHoles } from '../../src/app/pitch';
import { projectNote } from '../../src/app/projectrun';
import { load, save } from '../centercheck';
import { readTable } from '../holecheck';
import { type Bore, drilled } from '../holeText';
import { pts, type Seg, turned } from '../solids';
import { StepText } from '../stepText';

type P2 = [number, number];
const T = 10;
const thru = (r: number): Seg[] => pts([r, T], [r, 0]);
const blind = (r: number, deep: number): Seg[] => pts([r, T], [r, T - deep], [0, T - deep]);
/** 중심 c, 반지름 r에서 turns(도)에 놓인 구멍들 */
const at = ([x, y]: P2, r: number, turns: readonly number[], prof: Seg[] = thru(3)): Bore[] => turns.map((t) => [x + r * Math.cos((t * Math.PI) / 180), y + r * Math.sin((t * Math.PI) / 180), prof]);
const even = (m: number, from = 0): number[] => Array.from({ length: m }, (_, i) => from + (360 * i) / m);
const hub = ([x, y]: P2, r = 8): Bore => [x, y, thru(r)];
const C: P2 = [60, 60];
const plate = (bores: Bore[], size: P2 = [120, 120]): ReturnType<typeof load> => {
  const w = new StepText();
  w.product('판', [drilled(w, [...size, T], bores)], w.context());
  return load(w);
};
/** 가운데가 C인 둥근 판(바깥 테두리가 원의 근거다) */
const disc = (bores: Bore[], rim = 58): ReturnType<typeof load> => {
  const w = new StepText();
  const cut = bores.map(([x, y, prof]) => turned(w, prof, [x, y], true));
  const edge = turned(w, pts([rim, 0], [rim, T]), C, true);
  const flat = (z: number, up: boolean): number => w.face([w.bound(w.loop([w.oe(edge.ring[up ? 1 : 0]!, up)])), ...cut.map((g) => w.bound(w.loop([w.oe(g.ring[up ? 0 : 1]!, !up)]), false))], w.plane([0, 0, z], [0, 0, up ? 1 : -1]));
  w.product('판', [w.solid([flat(0, false), flat(T, true), ...edge.faces, ...cut.flatMap((g) => g.faces)], '')], w.context());
  return load(w);
};
/** 찾은 피치원: 「지름 수/자리 (빈 자리) (다른 구멍이 놓인 자리) (벗어남)」 */
const rounds = (bores: Bore[], size?: P2 | 'disc'): string[] => {
  const d = size === 'disc' ? disc(bores) : plate(bores, size);
  const r = readHoles(holeShape(d.scene.meshes[0]!, d.faces, d.edges)!);
  expect(r.holes).toHaveLength(bores.length);
  return (r.rounds ?? []).map((q) => `${Number((2 * q.r).toFixed(3))} ${q.on.length}/${q.slots}${q.gaps ? ` 빈 ${q.gaps}` : ''}${q.other ? ` 다른 ${q.other}` : ''}${q.off >= 0 ? ' 벗어남' : ''}`).sort();
};

describe('571차 피치원 찾기', () => {
  it('몇 개부터: 중심에 다른 둥근 면이 있으면 셋부터, 없으면 다섯부터(여섯이 같은 구멍을 두른 것은 뺀다)', () => {
    expect([2, 3, 4, 5].map((m) => rounds([...at(C, 40, even(m)), hub(C)]))).toEqual([[], ['80 3/3'], ['80 4/4'], ['80 5/5']]);
    expect([3, 4, 5, 6].map((m) => rounds(at(C, 40, even(m, 10))))).toEqual([[], [], ['80 5/5'], ['80 6/6']]);
    expect([5, 6].map((m) => rounds([...at(C, 40, even(m)), [...C, thru(3)]]))).toEqual([['80 5/5'], []]);
  });

  it('둥근 플랜지의 가운데 구멍이 볼트 구멍과 같아도 바깥 테두리가 근거다. 네모판이면 근거가 없다', () => {
    const same = (m: number): Bore[] => [...at(C, 40, even(m)), [...C, thru(3)]];
    expect([3, 4, 6].map((m) => rounds(same(m), 'disc'))).toEqual([['80 3/3'], ['80 4/4'], ['80 6/6']]);
    expect([3, 4, 6].map((m) => rounds(same(m)))).toEqual([[], [], []]);
  });

  it('네모로 놓인 넷은 가운데에 구멍이나 보스가 있을 때만, 직사각형의 네 구석은 가운데가 있어도 아니다', () => {
    const square = at(C, 40, even(4, 45));
    expect([rounds(square), rounds([...square, hub(C)])]).toEqual([[], ['80 4/4']]);
    const corners = [[20, 35], [100, 35], [100, 85], [20, 85]].map(([x, y]): Bore => [x!, y!, thru(3)]);
    expect(rounds([...corners, hub(C)])).toEqual([]);
  });

  it('빠지거나 벗어난 자리: 가운데 근거가 있고 맞는 것이 다섯 이상 · 자리의 2/3 이상이면', () => {
    const seven = at(C, 40, even(8).slice(1));
    expect([rounds([...seven, hub(C)]), rounds(seven)]).toEqual([['80 7/8 빈 1'], []]);
    // 열둘에서 90도마다 하나씩 빠지면 여덟이 남는다
    expect(rounds([...at(C, 40, even(12).filter((t) => t % 90)), hub(C)])).toEqual(['80 8/12 빈 4']);
    // 여덟에서 90도마다 하나씩 빠지면 남은 넷이 고르다
    expect(rounds([...at(C, 40, even(8).filter((t) => t % 90)), hub(C)])).toEqual(['80 4/4']);
    // 여섯 자리 가운데 넷 · 넷 자리 가운데 셋은 아니다
    expect([rounds([...at(C, 40, even(6).slice(2)), hub(C)]), rounds([...at(C, 40, even(4).slice(1)), hub(C)])]).toEqual([[], []]);
    // 위치를 정하는 구멍 하나가 벗어난 것, 둘이 벗어난 것, 모두 맞고 하나가 더 있는 것
    expect(rounds([...at(C, 40, [0, 60, 127, 180, 240, 300]), hub(C)])).toEqual(['80 6/6 벗어남']);
    expect(rounds([...at(C, 40, [0, 67, 127, 180, 240, 300]), hub(C)])).toEqual([]);
    expect(rounds([...at(C, 40, [...even(6), 25]), hub(C)])).toEqual(['80 7/6 벗어남']);
  });

  it('규격이 다른 구멍이 놓인 자리는 빈 자리가 아니다(위치 핀 구멍). 반대쪽에서만 판 구멍은 치지 않는다', () => {
    const pin = (prof: Seg[]): Bore[] => [...at(C, 40, even(6).slice(1)), ...at(C, 40, [0], prof), hub(C)];
    expect(rounds(pin(thru(4)))).toEqual(['80 5/6 다른 1']);
    expect(rounds([...at(C, 40, even(8).filter((t) => t % 180)), ...at(C, 40, [0], blind(2, 6)), hub(C)])).toEqual(['80 6/8 빈 1 다른 1']);
    // 볼트 구멍이 위에서만 판 것이면, 아래에서 판 구멍은 그 자리를 채우지 않는다
    const low = pts([0, 4], [4, 4], [4, 0]);
    expect(rounds([...at(C, 40, even(6).slice(1), blind(3, 5)), ...at(C, 40, [0], low), hub(C)])).toEqual(['80 5/6 빈 1']);
    const what = { how: 'view', notes: true, holes: DEFAULT_DISPLAY } as const;
    expect(readTable(save(plate(pin(thru(4))), what, [0, 0, 1]).dxf)[0]!.size).toEqual(['%%c6 Through 10', 'Pitch circle %%c80', '5 x 60%%d', 'Positions with other holes 1']);
  });

  it('한 부품에 둘 이상: 같은 중심의 두 원, 나란한 모터 자리, 규격 · 깊이가 다르면 따로', () => {
    expect(rounds([...at(C, 25, even(4)), ...at(C, 45, even(8)), hub(C)])).toEqual(['50 4/4', '90 8/8']);
    // 50 mm 네모로 놓인 네 구멍 두 벌을 100 mm 띄우면 구멍만으로는 50 mm 격자와 같다: 가운데 구멍이 가른다
    const motor = (c: P2, center: boolean): Bore[] => [...at(c, Math.hypot(25, 25), even(4, 45)), ...(center ? [hub(c, 11)] : [])];
    expect(rounds([...motor([50, 50], true), ...motor([150, 50], true)], [200, 100])).toEqual(['70.711 4/4', '70.711 4/4']);
    expect(rounds([...motor([50, 50], false), ...motor([150, 50], false)], [200, 100])).toEqual([]);
    // 번갈아 놓인 두 규격은 저마다 넷, 같은 지름이라도 깊이가 다르면 한 원이 아니다
    expect(rounds([...at(C, 40, even(4)), ...at(C, 40, even(4, 45), thru(2)), hub(C)])).toEqual(['80 4/4', '80 4/4']);
    expect(rounds([...at(C, 40, [0, 120, 240]), ...at(C, 40, [60, 180, 300], blind(3, 5)), hub(C)])).toEqual(['80 3/3', '80 3/3']);
  });

  it('허용 값: 중심까지의 거리가 구멍 지름의 100분의 1 안에서 같다(Ø6이면 0.06 mm)', () => {
    const push = (m: number, by: number): string[] => rounds([...at(C, 40, even(m).slice(1)), ...at(C, 40 + by, [0]), hub(C)]);
    expect([push(6, 0.05), push(8, 0.05)]).toEqual([['80.017 6/6'], ['80.013 8/8']]);
    // 더 벗어난 구멍이 놓인 데를 빈 자리라 하지 않는다. 구멍 지름보다 멀면 그 자리는 비었다
    expect([push(6, 0.07), push(8, 0.07), push(8, 5), push(8, 7)]).toEqual([[], [], [], ['80 7/8 빈 1']]);
    // 원을 따라서는 0.06 mm = 0.086도
    const twist = (by: number): string[] => rounds([...at(C, 40, [0, 72, 144, 216, 288 + by]), hub(C)]);
    expect([twist(0.08), twist(0.2)]).toEqual([['80 5/5'], []]);
    // 소수 둘째 자리로 적은 Ø3 구멍의 좌표
    const two = at(C, 33.3, even(7, 11), thru(1.5)).map(([x, y, p]): Bore => [Number(x.toFixed(2)), Number(y.toFixed(2)), p]);
    expect(rounds(two)).toHaveLength(1);
  });

  it('격자와 벌집은 가운데가 있어도 피치원이 아니다', () => {
    const grid = (n: number, step: number, skip = false): Bore[] => Array.from({ length: n * n }, (_, i): Bore => [C[0] + ((i % n) - (n - 1) / 2) * step, C[1] + (Math.floor(i / n) - (n - 1) / 2) * step, thru(3)]).filter(([x, y]) => !skip || Math.hypot(x - C[0], y - C[1]) > 1);
    expect([rounds(grid(3, 30)), rounds(grid(4, 25)), rounds([...grid(3, 30, true), hub(C)]), rounds([...grid(4, 25), hub(C)])]).toEqual([[], [], [], []]);
    // 엇갈린 격자: 구멍마다 여섯이 두른다
    const hex: Bore[] = [];
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) if (Math.abs(i + j) < 3) hex.push([C[0] + (i + j / 2) * 20, C[1] + j * 10 * Math.sqrt(3), thru(3)]);
    expect(rounds(hex)).toEqual([]);
    // 열아홉에서 가운데만 다른 구멍: 둘째 고리(여섯)도 격자의 것이다
    expect(rounds([...hex.filter(([x, y]) => Math.hypot(x - C[0], y - C[1]) > 1), hub(C, 5)])).toEqual([]);
  });

  it('577차: 규격 둘이 번갈아 놓인 격자에서 이웃한 넷은 피치원이 아니다. 나란히 놓인 모터 자리는 그대로 피치원이다', () => {
    const cells = (n: number, m: number, f: (i: number, j: number) => number, step = 8): Bore[] => Array.from({ length: n * m }, (_, k): Bore => [10 + step * (k % n), 10 + step * Math.floor(k / n), thru(f(k % n, Math.floor(k / n)))]);
    const turn = (i: number, j: number): number => ((i + j) % 2 ? 1.5 : 2);
    const between = (n: number): Bore[] => [...cells(n, n, () => 2, 14), ...cells(n - 1, n - 1, () => 1.5, 14).map(([x, y, p]): Bore => [x + 7, y + 7, p])];
    const lattices: Record<string, Bore[]> = {
      '번갈아 3 × 3': cells(3, 3, turn),
      '번갈아 6 × 5': cells(6, 5, turn),
      '줄마다 5 × 4': cells(5, 4, (_i, j) => (j % 2 ? 1.5 : 2)),
      '넷 가운데 하나 4 × 4': cells(4, 4, (i, j) => (i % 2 && j % 2 ? 1.5 : 2)),
      '칸 가운데 3 × 3': between(3),
      '칸 가운데 4 × 4': between(4),
    };
    expect(Object.entries(lattices).flatMap(([name, l]) => rounds(l).map((r) => `${name}: ${r}`))).toEqual([]);
    // 볼트 간격 31인 모터 자리: 몸통이 겨우 비켜 가는 42.3 간격, 볼트가 끝없이 이어져 보이는 62 간격, 옆에 번갈아 놓인 격자가 있을 때
    const motor = (x: number, y: number): Bore[] => [...at([x, y], 31 * Math.SQRT1_2, even(4, 45), thru(1.5)), hub([x, y], 11)];
    const four = '43.841 4/4';
    expect([
      rounds([...motor(30, 30), ...motor(72.3, 30)]),
      rounds([0, 1, 2, 3, 4, 5].flatMap((k) => motor(30 + 62 * (k % 3), 30 + 62 * Math.floor(k / 3))), [220, 130]),
      rounds([...motor(80, 60), ...cells(5, 5, turn)]),
    ]).toEqual([[four, four], Array(6).fill(four), [four]]);
  });
});

describe('571차 투영도의 피치원', () => {
  const flange = (): ReturnType<typeof load> => plate([...at(C, 40, even(6)), hub(C)]);
  const what = { how: 'view', notes: true } as const;
  const UP = [0, 0, 1];

  it('원 하나와 중심을 보는 짧은 선: 자리마다 십자가 없고, 표를 켜면 피치원의 줄을 더 적는다', () => {
    const r = save(flange(), what, UP);
    const center = r.dxf.entities.filter((e) => e.layer === 'CENTER');
    const round = center.filter((e) => e.type !== 'LINE');
    expect([r.circles, round.map((e) => [e.type, Number(e.c.get(40)![0])])]).toEqual([1, [['CIRCLE', 40]]]);
    // 가운데 구멍의 십자 둘과 구멍 여섯의 짧은 선. 짧은 선은 모두 원의 중심을 지나는 직선 위에 있고, 중심까지 닿지 않는다
    const [cx, cy] = [10, 20].map((code) => Number(round[0]!.c.get(code)![0])) as P2;
    const lines = center.filter((e) => e.type === 'LINE').map((e) => e.at.map(([x, y]): P2 => [x - cx, y - cy]) as [P2, P2]);
    const near = (l: [P2, P2]): number => Math.min(...l.map((p) => Math.hypot(...p)));
    const [short, cross] = [lines.filter((l) => near(l) > 20), lines.filter((l) => near(l) <= 20)];
    expect([short.length, cross.length, short.filter(([p, q]) => Math.abs(p[0] * q[1] - p[1] * q[0]) > 1e-3).length]).toEqual([6, 2, 0]);
    expect(short.map(([p, q]) => ((Math.round((Math.atan2(p[1] + q[1], p[0] + q[0]) * 180) / Math.PI) + 360) % 360)).sort((a, b) => a - b)).toEqual([0, 60, 120, 180, 240, 300]);
    const rows = readTable(save(flange(), { ...what, holes: DEFAULT_DISPLAY }, UP).dxf);
    expect(rows.map((l) => `${l.tag}: ${l.size.join(' / ')}`)).toEqual([...even(6).map((_, i) => `A${i + 1}: %%c6 Through 10 / Pitch circle %%c80 / 6 x 60%%d`), 'B1: %%c16 Through 10']);
  });

  it('비스듬히 보면 긋지 않고, 옆에서 보면 여섯 구멍의 중심선은 그대로다', () => {
    const [tilted, side] = [[0.2, 0.3, 0.93], [0, -1, 0]].map((n) => save(flange(), what, n));
    expect([tilted!.circles, side!.circles, tilted!.dxf.entities.filter((e) => e.layer === 'CENTER').length]).toEqual([undefined, undefined, 0]);
    // 여섯 구멍은 옆에서 네 자리에 보이고 가운데 구멍이 하나를 더한다
    expect(side!.dxf.entities.filter((e) => e.layer === 'CENTER')).toHaveLength(5);
  });

  it('알림은 그은 피치원의 수를 말하고, 없으면 말하지 않는다', () => {
    const base = { text: 'x', size: [1, 1] as P2, lines: [1, 0, 0] as [number, number, number], fair: { n: 0, sag: 0 }, bent: { n: 0, sag: 0 }, notes: [5, 2] };
    const said = (circles: number): string[] => projectNote({ ...base, circles } as never, 'view', 1, 'mm').notes;
    expect(said(2)).toContain('피치원 2개를 긋고, 거기 놓인 구멍·핀의 중심선은 원의 중심을 향하게 했습니다.');
    expect(said(0).some((s) => s.includes('피치원'))).toBe(false);
  });
});
