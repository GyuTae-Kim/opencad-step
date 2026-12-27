/**
 * 606차: 판과 판금을 원판에 앉히기(src/app/nest.ts · nestask.ts · nestpaper.ts). 답은 지은 치수의 손셈이고, 저장한 DXF는 시험의 읽개로 다시 읽는다. 무작위 견줌(칸으로 센 겹침 · 모든 놓기를 대어 본 장수 ·
 * 문서에서 DXF까지)은 저장소에 넣지 않고 따로 돌렸다
 */
import { beforeAll, describe, expect, it } from 'vitest';
import type { StepDoc } from '../src/app/doc';
import { sheetShape } from '../src/app/flatpaper';
import { faults, leastSheets, nest, type NestAsk, type NestPart, type NestResult, type P2, pushed, restOf, type Seat, sizeAt, squeeze } from '../src/app/nest';
import { askOf, gather, type NestTab, type NestUse, numbersText, partOf, placed, settle, sumOf } from '../src/app/nestask';
import { layoutDxf } from '../src/app/nestpaper';
import { readSheet, type SheetResult } from '../src/app/sheetmetal';
import { readDxf } from './dxfread';
import { Kit } from './fitcheck';
import { foldSheet, rectangle } from './sheetText';
import { extrude, pts, rect, rev, type Seg } from './solids';

const run = (ask: NestAsk): NestResult => {
  for (const g = nest(ask); ; ) {
    const s = g.next();
    if (s.done) return s.value;
  }
};
const part = (n: number, ...loops: P2[][]): NestPart => ({ loops, n, dev: 0, size: [Math.max(...loops[0]!.map((p) => p[0])), Math.max(...loops[0]!.map((p) => p[1]))] });
const box = (w: number, h: number): P2[] => [[0, 0], [w, 0], [w, h], [0, h]];
const ask = (parts: NestPart[], more: Partial<NestAsk> = {}): NestAsk => ({ parts, sheet: [200, 100], gap: 0, edge: 0, turns: 'quarter', flip: false, how: 'box', ...more });
const turns = (r: NestResult): number[] => [...new Set(r.sheets.flat().map((s) => s.turn))].sort((a, b) => a - b);

describe('606차 원판에 앉히는 셈', () => {
  it('꼭 맞는 크기를 다 쓰고, 결이 있으면 반 바퀴만 돌리며, 들어가지 않는 것은 뺀다', () => {
    // 200 × 100에 50 × 100 넷이 꼭 맞고, 다섯이면 두 장. 사이 1이면 넷이 들지 않는다
    expect([4, 5].map((n) => run(ask([part(n, box(50, 100))])).sheets.length)).toEqual([1, 2]);
    expect(run(ask([part(4, box(50, 100))], { gap: 1 })).sheets.length).toBe(2);
    // 긴 쪽이 결을 따라야 하면 60 × 100은 눕혀 두 장, 돌려도 되면 한 장
    const long = part(3, box(100, 60));
    expect([run(ask([long], { turns: 'grain' })).sheets.length, run(ask([long])).sheets.length]).toEqual([2, 1]);
    // 결에 직각으로 놓으라 한 것은 모두 세운다
    expect(turns(run(ask([{ ...long, across: true }], { turns: 'grain' })))).toEqual([90]);
    // 원판보다 긴 것은 까닭과 함께 빼고 나머지는 앉힌다. 돌리면 드는 것은 돌린다
    const r = run(ask([part(2, box(201, 5)), part(1, box(20, 150))]));
    expect([r.left, r.sheets.length, turns(r).map((t) => t % 180)]).toEqual([[{ part: 0, n: 2 }], 1, [90]]);
    // 놓는 차례만으로는 두 장이 되는 여섯 개도 모든 놓기를 대어 한 장에
    const six = [[4, 2], [4, 2], [2, 3], [3, 2], [1, 3], [3, 1]].map(([w, h]) => part(1, box(w! * 10, h! * 10)));
    expect([run(ask(six, { sheet: [80, 50] })).sheets.length, leastSheets(3400, { sheet: [80, 50], edge: 0 }), squeeze([{ part: 0, ways: [{ turn: 0, w: 6, h: 6 }] }, { part: 1, ways: [{ turn: 0, w: 5, h: 5 }] }], 10, 10, 1)]).toEqual([1, 1, null]);
  });

  it('윤곽 그대로 앉히면 오목한 데와 큰 구멍 안에 넣고, 사이와 가장자리는 넣은 만큼 뗀다', () => {
    // ㄱ자 둘은 맞물려야 100 × 100에 들고, 창 안에는 작은 네모가 든다
    const hook = part(2, [[0, 0], [90, 0], [90, 30], [30, 30], [30, 60], [0, 60]]);
    const frame = part(1, box(100, 100), [[10, 10], [10, 90], [90, 90], [90, 10]]);
    const small = part(2, box(30, 70));
    const a = ask([hook], { sheet: [99, 99], gap: 2, edge: 2, how: 'shape' });
    const [r, q] = [run(a), run(ask([frame, small], { sheet: [110, 110], gap: 4, edge: 5, how: 'shape' }))];
    expect([r.sheets.length, run({ ...a, how: 'box' }).sheets.length, q.sheets.length]).toEqual([1, 2, 1]);
    expect([faults(a, r.sheets), faults(ask([frame, small], { sheet: [110, 110], gap: 4, edge: 5 }), q.sheets, undefined, [1, 2])]).toEqual([[], []]);
    // 이미 놓은 것은 그대로 두고 빈 데에 더 앉힌다
    const more = run(ask([{ ...frame, n: 0 }, small], { sheet: [110, 110], gap: 4, edge: 5, how: 'shape', fixed: [[{ part: 0, x: 5, y: 5, turn: 0, flip: false }]] }));
    expect([more.sheets.length, more.sheets[0]!.length, more.sheets[0]![0]]).toEqual([1, 3, { part: 0, x: 5, y: 5, turn: 0, flip: false }]);
  });

  it('608차: 남은 토막을 작은 것부터 먼저 채우고, 새 원판은 값이나 넓이가 적은 크기로 섞는다', () => {
    const of = (parts: NestPart[], more: Partial<NestAsk>): { of: number[]; left: NestResult['left']; bad: number } => {
      const q = ask(parts, more);
      const r = run(q);
      return { of: r.of, left: r.left, bad: r.sheets.reduce((n, l, i) => n + faults({ ...q, sheet: sizeAt(q, r.of[i]!) }, [l]).length, 0) };
    };
    const five = [part(5, box(100, 100))];
    // 200 × 100에 둘씩: 세 장(넓이 6). 100 × 100도 살 수 있으면 넓이 5로
    expect([of(five, {}).of, of(five, { more: [{ size: [100, 100], n: null, price: null }] })]).toEqual([[0, 0, 0], { of: [1, 1, 1, 1, 1], left: [], bad: 0 }]);
    // 값: 큰 것 10, 작은 것 7이면 큰 것 둘과 작은 것 하나(27). 값이 하나라도 없으면 넓이로
    expect([of(five, { price: 10, more: [{ size: [100, 100], n: null, price: 7 }] }).of.sort(), of(five, { price: null, more: [{ size: [100, 100], n: null, price: 7 }] }).of.length]).toEqual([[0, 0, 1], 5]);
    // 토막 둘(하나는 너무 작다)을 먼저 쓰고 나머지 셋은 새 원판 두 장
    for (const how of ['box', 'shape'] as const) expect(of(five, { how, more: [{ size: [120, 110], n: 2, price: null }, { size: [90, 300], n: 4, price: null }] })).toEqual({ of: [1, 1, 0, 0], left: [], bad: 0 });
    // 새 원판에는 들지 않고 토막에만 드는 긴 것은 토막의 수만큼만
    expect(of([part(3, box(300, 20))], { more: [{ size: [310, 50], n: 1, price: null }] })).toEqual({ of: [1], left: [{ part: 0, n: 1 }], bad: 0 });
  });

  it('겹침 · 좁은 사이 · 모자란 여유 · 빠진 수를 다시 재어 찾고, 닿을 때까지 민 자리는 어긋나지 않는다', () => {
    const a = ask([part(3, box(50, 40)), part(1, box(90, 90), [[20, 20], [20, 70], [70, 70], [70, 20]])], { gap: 3, edge: 5 });
    const at = (p: number, x: number, y: number): Seat => ({ part: p, x, y, turn: 0, flip: false });
    const say = (l: Seat[], counts?: number[]): string[] => faults(a, [l], undefined, counts).map((x) => `${x.why} ${x.a}${x.b === undefined ? '' : `-${x.b}`} ${Number(x.d.toFixed(3))}`);
    expect([
      say([at(0, 5, 5), at(0, 58, 5), at(0, 111, 5)], [3, 0]), say([at(0, 5, 5), at(0, 57, 5)]), say([at(0, 5, 5), at(0, 30, 20)]), say([at(0, 4, 5)]), say([at(0, 5, 5)], [2, 0]),
      // 창 안에 통째로 든 것은 창 가장자리까지의 거리로, 살 위에 얹힌 것은 겹침으로
      say([at(1, 5, 5), at(0, 25, 28)]), say([at(1, 5, 5), at(0, 5, 5)]),
    ]).toEqual([[], ['near 0-1 2'], ['near 0-1 0'], ['edge 0 4'], ['count 0 1'], ['near 0-1 0'], ['near 0-1 0']]);
    // 사이가 0이면 변이 맞닿은 것은 겹침이 아니고, 십자로 가로지른 것은 겹침이다
    const zero = ask([part(2, box(60, 10)), part(1, box(10, 60))]);
    expect([faults(zero, [[at(0, 0, 0), at(0, 0, 10)]]), faults(zero, [[at(0, 0, 25), at(1, 12, 0)]]).length]).toEqual([[], 1]);
    const slid = pushed(a, [at(0, 5, 5), at(0, 120, 20)], 1, 0);
    expect([slid.x, pushed(a, [at(0, 5, 5), slid], 1, 1).y, restOf(a, [[5, 5, 50, 40]])]).toEqual([58, 5, [58, 0, 142, 100]]);
  });
});

describe('606차 문서에서 원판의 DXF까지', () => {
  let d: StepDoc;
  let known: Map<Float32Array, SheetResult>;
  const disc = (x: number, y: number, r: number): Seg[] => rev([{ p: [x + r, y], arc: [x, y, true] }, { p: [x - r, y], arc: [x, y, true] }]);
  const use: NestUse = { sheet: [400, 300], more: [], gap: 4, edge: 6, turns: 'quarter', flip: true, how: 'shape', sets: 2 };
  const tab = (g: NestTab['g'], sheets: Seat[][]): NestTab => ({ g, use, price: 10, off: new Set(), across: new Set(), sheets, of: sheets.map(() => 0), out: [], left: [], all: [], sum: sumOf(askOf(g, use, new Set(), new Set()), [], { sheet: null, metre: null, pierce: null }), faults: [], past: [] });

  beforeAll(() => {
    const k = new Kit('inch');
    // 인치 파일: 가운데에 구멍이 있는 판 둘, 그 거울 하나, 위로 굽힌 앵글 하나, 두꺼운 토막
    const i = 1 / 25.4;
    const plate = k.part('판', (w) => extrude(w, [pts([0, 0], [120 * i, 0], [120 * i, 40 * i], [60 * i, 80 * i], [0, 80 * i]), disc(60 * i, 40 * i, 10 * i)], 0, 2 * i));
    k.put(plate).put(plate, [10, 0, 0]);
    k.add('앵글', (w) => foldSheet(w, { ring: rectangle(100 * i, 50 * i), bends: [{ edge: 2, at: 0, wide: 100 * i, r: 2 * i, angle: Math.PI / 2, up: true, panel: { ring: rectangle(100 * i, 20 * i) } }] }, 2 * i), [0, 10, 0]);
    k.add('토막', (w) => extrude(w, [rect(0, 0, 1, 1)], 0, 1), [0, 20, 0]).add('두꺼운 판', (w) => extrude(w, [rect(0, 0, 2, 3)], 0, 5 * i), [0, 30, 0]);
    d = { ...k.load(), name: 'a.stp' } as unknown as StepDoc;
    known = new Map(d.scene.meshes.map((m) => [m.positions, readSheet(sheetShape(d, m)!, true)]));
  });

  it('두께마다 모아 수와 벌을 곱하고, 구멍 난 가운데가 높이의 한가운데인 판도 편다. 자르는 길이와 뚫는 수와 금액', () => {
    const { groups, rest } = gather(d, new Set(d.scene.meshes.map((m) => m.id)), known);
    expect([groups.map((g) => [Number(g.t.toFixed(3)), g.kinds.map((k) => `${k.label} ${k.name.replace(/[\u2066-\u2069]/g, '')} ×${k.ids.length} ${k.loops}`)]), rest]).toEqual([[[2, ['1 판 ×2 2', '2 앵글 ×1 1']], [5, ['4 두꺼운 판 ×1 1']]], [['block', 1]]]);
    const g = groups[0]!;
    const t = tab(g, run(askOf(g, use, new Set(), new Set())).sheets);
    settle(t, { sheet: null, metre: 100, pierce: 1 });
    // 판의 둘레 120 + 40 + √(60² + 40²) + 60 + 80 + 구멍 20π, 앵글은 2(100 + 폭)
    const flat = 50 + 20 + (Math.PI / 2) * (2 + 0.4468 * 2);
    const cut = 4 * (300 + Math.hypot(60, 40) + 20 * Math.PI) + 2 * 2 * (100 + flat);
    expect([t.faults, t.sum.sheets, t.sum.pieces, t.sum.loops, t.sum.least]).toEqual([[], 1, 6, 10, 1]);
    expect([t.sum.cut / cut, t.sum.used / ((4 * (9600 - 1200 - 100 * Math.PI) + 2 * 100 * flat) / 120000), t.sum.money]).toEqual([expect.closeTo(1, 6), expect.closeTo(1, 6), Math.round(cut * 10) / 100 + 10 + 10]);
  });

  it('DXF는 파일의 단위로 실제 크기이고, 자르는 선 · 굽힘선 · 번호 · 테두리를 도면층으로 나눈다. 뒤집은 것은 굽히는 쪽도 뒤집힌다', () => {
    const { groups } = gather(d, new Set(d.scene.meshes.map((m) => m.id)), known);
    const g = groups[0]!;
    const seat = (p: number, x: number, y: number, turn: number, flip: boolean): Seat => ({ part: p, x, y, turn, flip });
    const t = tab(g, [[seat(0, 6, 6, 0, false), seat(1, 150, 6, 90, false), seat(1, 250, 6, 0, true)]]);
    settle(t, { sheet: null, metre: null, pierce: null });
    const x = readDxf(layoutDxf(d, t, t.all[0]!).replace(/^999\r\n.*\r\n/, ''));
    const count = (layer: string): number => x.entities.filter((e) => e.layer === layer).length;
    const mm = (v: number): number => Number((v * 25.4).toFixed(3)) + 0;
    const wide = 50 + 20 + (Math.PI / 2) * (2 + 0.4468 * 2);
    const outer = x.entities.filter((e) => e.layer === 'OUTLINE').map((e) => [Math.min(...e.at.map((p) => p[0])), Math.min(...e.at.map((p) => p[1])), Math.max(...e.at.map((p) => p[0])), Math.max(...e.at.map((p) => p[1]))].map(mm));
    expect([x.header.get('$INSUNITS')?.trim(), count('BEND_UP'), count('BEND_DOWN'), count('SHEET'), x.words.map((w) => `${w.layer} ${w.text}`)]).toEqual(['1', 1, 1, 1, ['LABELS 1', 'LABELS 2', 'LABELS 2']]);
    expect(outer).toEqual([[6, 6, 126, 86], [150, 6, expect.closeTo(150 + wide, 2), 106], [250, 6, 350, expect.closeTo(6 + wide, 2)]]);
    // 구멍은 원 그대로, 원판의 테두리는 넣은 크기
    const hole = x.entities.filter((e) => e.layer === 'HOLES').flatMap((e) => e.at);
    expect([mm(Math.min(...hole.map((p) => p[0]))), mm(Math.max(...hole.map((p) => p[1]))), mm(Math.max(...x.entities.find((e) => e.layer === 'SHEET')!.at.map((p) => p[0])))]).toEqual([56, 56, 400]);
    // 뒤집은 앵글의 윤곽도 재료가 왼쪽에 남는다
    expect(partOf({ ...g.kinds[1]!.flat, loops: placed(g.kinds[1]!, seat(1, 0, 0, 0, true)).loops }, 1, 0.01).loops[0]!.reduce((n, p, i, l) => n + p[0] * l[(i + 1) % l.length]![1] - p[1] * l[(i + 1) % l.length]![0], 0)).toBeGreaterThan(0);
    expect([numbersText([0, 1, 2, 4]), numbersText([3])]).toEqual(['1–3, 5', '4']);
  });

  it('거울에 비친 자리의 부품은 번호를 나눠 따로 세고 뒤집힌 윤곽으로 앉힌다', () => {
    // 둘째 자리를 X로 뒤집은 것
    const meshes = d.scene.meshes.map((m, i) => (i === 1 ? { ...m, matrix: [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] } : m));
    const { groups } = gather({ ...d, scene: { ...d.scene, meshes } } as StepDoc, new Set(meshes.map((m) => m.id)), known);
    const [a, b] = groups[0]!.kinds;
    const far = (k: typeof a): number => Math.min(...k!.part.loops[0]!.filter((p) => p[1] > 79.99).map((p) => p[0]));
    expect([a!.label, b!.label, a!.mirror !== b!.mirror, a!.ids.length + b!.ids.length, [far(a), far(b)].map((v) => Math.round(v)).sort((p, q) => p - q), Number((a!.area - b!.area).toFixed(6))]).toEqual(['1-1', '1-2', true, 2, [0, 60], 0]);
  });
});
