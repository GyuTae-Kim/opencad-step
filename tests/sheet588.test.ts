/**
 * 588차: 판금 전개도 — 표에서 지은 판금 STEP(sheetText.ts)을 알아보고 펼쳐 저장한 DXF를 되읽어, 같은 표를 평면에서 이어 붙인 답과 견준다(sheetcheck.ts). 판금이 아닌 것은 까닭까지
 */
import { describe, expect, it } from 'vitest';
import { bendDims, type Digits } from '../src/app/flatdims';
import { flatDxf, type FlatPage, flatPdf, layFlat, sheetShape } from '../src/app/flatpaper';
import { Type } from '../src/app/pdftext';
import { allowance, setback, type SheetPlan } from '../src/app/sheetflat';
import { readSheet, type SheetResult } from '../src/app/sheetmetal';
import { ENGLISH } from '../src/app/stepwords';
import { load } from './centercheck';
import { readDxf } from './dxfread';
import { isText, readPdf } from './pdfread';
import { compareFlat, drawnOf } from './sheetcheck';
import { type Bend, drilledBend, flatAnswer, foldSheet, line, type Panel, rectangle, slottedBend } from './sheetText';
import { extrude, pts, rect, revolve, rev, type Seg } from './solids';
import { type P3, StepText } from './stepText';

const Q = Math.PI / 2;
const K = 0.4;
/** 소수 셋째 자리까지 */
const DIGITS: Digits = { whole: (v) => Math.round(v * 1000), text: (n) => String(n / 1000) };
const read = (make: (w: StepText) => number, unit: 'mm' | 'inch' = 'mm'): SheetResult => {
  const w = new StepText();
  const mm = w.context(unit);
  w.product('sheet', [make(w)], mm);
  const d = load(w);
  return readSheet(structuredClone(sheetShape(d as never, d.scene.meshes[0]!)!));
};
const planOf = (r: SheetResult): SheetPlan => {
  if ('why' in r) throw new Error(`펼치지 않음: ${r.why}`);
  return r;
};
const bend = (edge: number, at: number, wide: number, high: number, more: Partial<Bend> = {}): Bend => ({ edge, at, wide, r: 2, angle: Q, up: true, panel: { ring: rectangle(wide, high) }, ...more });

/** 한 부품에 모은 꼴들: 변 전체 · 일부 · 한 변에 둘 · 비스듬한 변의 굽힘, 이어 굽힘(지그재그), 사다리꼴 날개, 180° 접은 변, 굽힘에 걸친 창, 귀 자름 · 둥글림 · 따낸 변, 구멍(이음선 하나 · 반원 둘) · 장원 · 접시 자리 */
const MANY: Panel = {
  ring: [{ p: [0, 0] }, { p: [160, 0] }, { p: [150, 90] }, { p: [100, 90] }, { p: [100, 80] }, { p: [80, 80] }, { p: [80, 90] }, { p: [10, 90], arc: [10, 80, true] }, { p: [0, 80] }],
  holes: [{ c: [40, 40], r: 6, seam: true }, { c: [70, 30], r: 4 }, { c: [110, 40], r: 3, sink: 4.5 }],
  slots: [[{ p: [20, 60], arc: [20, 63, false] }, { p: [20, 66] }, { p: [40, 66], arc: [40, 63, false] }, { p: [40, 60] }]],
  bends: [
    bend(0, 5, 60, 30, { panel: { ring: rectangle(60, 30), holes: [{ c: [30, 15], r: 5 }], bends: [bend(2, 0, 60, 12, { up: false, r: 1 })] } }),
    bend(0, 90, 50, 25, { panel: { ring: line([0, 0], [50, 0], [40, 25], [10, 25]) }, windows: [[10, 20, 0.3, 1.2]] }),
    bend(1, 10, 60, 20, { angle: 1.1, r: 5 }),
    bend(8, 0, 80, 9, { angle: Math.PI, r: 0.3 }),
  ],
};
const TURNED = { o: [120, -340, 55] as P3, x: [0.36, 0.48, -0.8] as P3, y: [-0.8, 0.6, 0] as P3, n: [0.48, 0.64, 0.6] as P3 };

describe('588차 판금 전개도', () => {
  it('저장한 DXF의 바깥 윤곽 · 구멍 · 굽힘선이 표를 평면에서 이어 붙인 답과 0.001 mm 안에서 같다(눕힌 부품 · 뒤집힌 부품 · 좌표를 소수 셋째 자리로 적은 파일)', () => {
    const got = ([[MANY, 2, TURNED], [MANY, 2, undefined, 3], [{ ...MANY, bends: MANY.bends!.map((b) => ({ ...b, up: !b.up })) }, 2, TURNED]] as const).map(([panel, t, frame, digits]) => {
      const plan = planOf(read((w) => foldSheet(w, panel, t, frame, digits)));
      const flat = layFlat(plan, (i) => allowance(plan.bends[i]!, plan.t, K))!;
      const dxf = readDxf(flatDxf(flat, plan, 'mm', 'K=0.4').replace(/^999\r\n.*\r\n/, ''));
      const c = compareFlat(drawnOf(dxf.entities), flatAnswer(panel, (b) => b.angle * (b.r + K * t)), digits ? 0.02 : 0.001);
      return [c.bad, c.mirror, plan.sunk, plan.crossed, plan.bends.filter((b) => b.up).length, dxf.layers.slice(1).join()];
    });
    const layers = 'OUTLINE,HOLES,BEND_UP,BEND_DOWN';
    // 접힘이 올라오는 쪽을 보이므로, 아래로 굽힌 것은 뒤집어 그린다
    expect(got).toEqual([[[], false, 1, 0, 4, layers], [[], false, 1, 0, 4, layers], [[], true, 1, 0, 5, layers]]);
  });

  it('접은 채 뚫어 굽힘을 지나는 구멍은 보이는(안쪽) 면의 모양이고, 안팎이 다르다고 센다', () => {
    const plan = planOf(read((w) => drilledBend(w, { t: 2, r: 6, bore: 4, h: 25 })));
    const flat = layFlat(plan, (i) => allowance(plan.bends[i]!, plan.t, K))!;
    const list = readDxf(flatDxf(flat, plan, 'mm', 'K').replace(/^999\r\n.*\r\n/, '')).entities.filter((e) => e.layer === 'HOLES');
    const c = list.find((e) => e.type === 'ARC')!.c;
    const [cx, cy, rho] = [c.get(10)![0]!, c.get(20)![0]!, 6 + K * 2];
    // 손셈: 드릴 각 φ의 점은 굽힘선을 따라 4 cos φ, 펼친 쪽으로 ρ·asin(4 sin φ ÷ 6)
    const off = list.find((e) => e.type === 'SPLINE')!.at.reduce((m, [x, y]) => Math.max(m, Math.abs(((y - cy) / 4) ** 2 + ((6 * Math.sin((x - cx) / rho)) / 4) ** 2 - 1)), 0);
    expect([list.map((e) => e.type).sort(), plan.crossed, off < 5e-4, flat.size.map((v) => v.toFixed(4))]).toEqual([['ARC', 'SPLINE'], 1, true, [(65 + rho * Q).toFixed(4), '60.0000']]);
  });

  it('굽힘을 가로지른 네모 구멍은 한 고리로 이어지고, 두 길로 이어진 바닥과 날개가 한 자리에 놓인다', () => {
    const plan = planOf(read((w) => slottedBend(w, 2, 3)));
    const flat = layFlat(plan, (i) => allowance(plan.bends[i]!, plan.t, K))!;
    const wide = Q * (3 + K * 2);
    const hole = flat.loops[1]!.segs.flatMap((s) => (s.kind === 'line' ? [Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]).toFixed(6)] : [s.kind]));
    expect([flat.size.map((v) => v.toFixed(6)), flat.loops.map((l) => l.segs.length), hole.sort(), plan.crossed, flat.bends.map((b) => Math.hypot(b.b[0] - b.a[0], b.b[1] - b.a[1]).toFixed(6))]).toEqual([[(65 + wide).toFixed(6), '60.000000'], [4, 4], [(18 + wide).toFixed(6), (18 + wide).toFixed(6), '20.000000', '20.000000'].sort(), 0, ['20.000000', '20.000000']]);
  });

  it('판금이 아니면 까닭을 말한다: 깎은 덩이 · 각진 판 · 두께가 다른 굽힘 · 네모관 · 원환 · 막힌 홈이 있는 판, 펼치면 겹치는 것은 자리를 주지 않는다', () => {
    const tube = (a: number, r: number): Seg[] => [{ p: [r - a, -a] }, { p: [a - r, -a], arc: [a - r, r - a, true] }, { p: [a, r - a] }, { p: [a, a - r], arc: [a - r, a - r, true] }, { p: [a - r, a] }, { p: [r - a, a], arc: [r - a, a - r, true] }, { p: [-a, a - r] }, { p: [-a, r - a], arc: [r - a, r - a, true] }];
    const angle = (inner: number, leg: number): Seg[] => [{ p: [5, 0] }, ...pts([60, 0], [60, 3]), { p: [leg + inner, 3], arc: [leg + inner, 3 + inner, false] }, ...pts([leg, 3 + inner], [leg, 40], [0, 40]), { p: [0, 5], arc: [5, 5, true] }];
    const made: Record<string, (w: StepText) => number> = {
      덩이: (w) => extrude(w, [rect(0, 0, 60, 40)], 0, 30),
      각진것: (w) => extrude(w, [pts([0, 0], [60, 0], [60, 3], [3, 3], [3, 40], [0, 40])], 0, 50),
      맞는것: (w) => extrude(w, [angle(2, 3)], 0, 50),
      안쪽이다른것: (w) => extrude(w, [angle(2.1, 2.9)], 0, 50),
      네모관: (w) => extrude(w, [tube(20, 5), rev(tube(18, 3))], 0, 100),
      접시: (w) => revolve(w, [{ p: [0, 0] }, { p: [20, 0], arc: [20, 5, true] }, { p: [25, 5] }, { p: [25, 15] }, { p: [23, 15] }, { p: [23, 5], arc: [20, 5, false] }, { p: [20, 2] }, { p: [0, 2] }]),
    };
    const lap = planOf(read((w) => foldSheet(w, { ring: line([0, 0], [60, 0], [60, 40], [45, 40], [45, 10], [15, 10], [15, 40], [0, 40]), bends: [bend(3, 5, 20, 20), bend(5, 5, 20, 20)] }, 1)));
    expect([Object.entries(made).map(([k, f]) => [k, (read(f) as { why?: string }).why ?? '판금']), layFlat(lap, (i) => allowance(lap.bends[i]!, lap.t, K))]).toEqual([
      [['덩이', 'flat'], ['각진것', 'sharp'], ['맞는것', '판금'], ['안쪽이다른것', 'bend'], ['네모관', 'closed'], ['접시', 'formed']],
      null,
    ]);
  });

  it('PDF는 축척대로 그린 윤곽과 표를 싣고, 공제값은 두 바깥 치수의 합에서 펼친 전체 길이를 뺀 것이다', () => {
    const plan = planOf(read((w) => foldSheet(w, { ring: rectangle(300, 50), bends: [bend(1, 0, 50, 30)] }, 2)));
    const wide = allowance(plan.bends[0]!, plan.t, K);
    const flat = layFlat(plan, () => wide)!;
    // 바깥 치수: 바닥 300 + 안쪽 반지름 2 + 두께 2, 날개 30 + 2 + 2
    expect(setback(plan.bends[0]!, 2)! - wide).toBeCloseTo(304 + 34 - flat.size[0], 9);
    const page: FlatPage = { flat, plan, rowOf: [0], title: 'Flat: A', facts: 'T 2 mm', size: ['334 mm', '50 mm'], dims: bendDims(flat, plan.near, DIGITS), lost: () => '', head: ['No.', 'Qty', 'Bend', 'R', 'BA', 'BD'], rows: [['1', '1', 'Up 90', '2', '4.398', '3.602']], notes: ['Note'] };
    const { text, pages, scales } = flatPdf([page, { ...page, rows: Array.from({ length: 40 }, () => page.rows[0]!) }], { paper: 'A4', scale: 0, name: 'a.step', date: '2026-12-25' }, 'mm', new Type(null), ENGLISH);
    const pdf = readPdf(text).pages;
    const outline = pdf[0]!.marks.filter((m) => !isText(m) && !m.fill && Math.abs(m.width - 0.5) < 1e-6).pop() as { at: [number, number][][] };
    const xs = outline.at.flat().map((p) => p[0]);
    const said = pdf[0]!.marks.filter(isText).map((m) => m.text);
    expect([pages, pdf.length, scales[0]!.scale, (Math.max(...xs) - Math.min(...xs)).toFixed(3), ['Flat: A', 'BD', '3.602', '334 mm', 'Note', '1:2', '1/4'].filter((s) => !said.includes(s))]).toEqual([4, 4, 0.5, (flat.size[0] / 2).toFixed(3), []]);
  });

  it('589차: 종이의 이어진 치수는 합이 전체와 같고 눈금이 굽힘선에 놓이며, 비스듬한 굽힘선은 나란한 변까지 적고, 적지 못한 것은 센다', () => {
    // 아래 변에 높이가 다른 날개 둘, 오른쪽에 두 번 굽힌 날개, 왼쪽 비스듬한 변에 나란한 끝이 있는 날개와 뾰족한 날개
    const root: Panel = { ring: line([0, 0], [150, 0], [150, 90], [36, 90], [0, 42]), bends: [bend(0, 10, 50, 30), bend(0, 90, 40, 12), bend(1, 0, 90, 20, { panel: { ring: rectangle(90, 20), bends: [bend(2, 0, 90, 4, { r: 1 })] } }), bend(3, 2, 25, 18), bend(3, 32, 26, 0, { panel: { ring: line([0, 0], [26, 0], [13, 15]) } })] };
    const plan = planOf(read((w) => foldSheet(w, root, 2)));
    const flat = layFlat(plan, (i) => allowance(plan.bends[i]!, plan.t, K))!;
    const page: FlatPage = { flat, plan, rowOf: plan.bends.map(() => 0), title: 'T', facts: 'F', size: [`${flat.size[0].toFixed(3)} mm`, `${flat.size[1].toFixed(3)} mm`], dims: bendDims(flat, plan.near, DIGITS), lost: (n) => `Lost ${n}`, head: [], rows: [], notes: [] };
    const { text, scales, lost } = flatPdf([page], { paper: 'A3', scale: 0, name: 'a', date: '2026-12-25' }, 'mm', new Type(null), ENGLISH);
    const marks = readPdf(text).pages[0]!.marks;
    const own = marks.filter(isText).filter((m) => /^[\d.]{2,}$/.test(m.text));
    // 펼친 날개 = 평평한 길이 + 굽힘의 반
    const [half, less] = [(Q * (2 + K * 2)) / 2, (Q * (1 + K * 2)) / 2];
    const at = (up: boolean): string[] => own.filter((m) => m.up === up && m.turn === undefined).map((m) => m.text).sort((a, b) => Number(a) - Number(b));
    const want = (...l: number[]): string[] => l.map((v) => String(Math.round(v * 1000) / 1000));
    // 가운데 칸은 반올림한 전체에서 양쪽을 뺀 것
    const rest = (k: 0 | 1, ...l: number[]): string[] => want(...l, want(...l).reduce((n, v) => n - Number(v), Number(flat.size[k].toFixed(3))));
    const sum = (l: string[]): string => l.reduce((n, v) => n + Number(v), 0).toFixed(3);
    // 눈금(화살촉의 끝과 점의 가운데)이 굽힘선의 자리인지: 종이에서 재어 축척으로 나눈다
    const ring = marks.filter((m) => !isText(m) && !m.fill && Math.abs(m.width - 0.5) < 1e-6).pop() as { at: [number, number][][] };
    const left = Math.min(...ring.at.flat().map((p) => p[0]));
    const low = Math.min(...ring.at.flat().map((p) => p[1]));
    const ticks = marks.flatMap((m) => (!isText(m) && m.fill ? m.at.map((r) => (r.length > 6 ? [(r[0]![0] + r[6]![0]) / 2, (r[0]![1] + r[6]![1]) / 2] : r[0]!)) : []));
    const off = flat.bends.filter((b) => Math.abs(b.a[0] - b.b[0]) < 1e-6).map((b) => Math.min(...ticks.filter((t) => Math.abs(t[1]! - low + 7) < 1e-3).map((t) => Math.abs((t[0]! - left) / scales[0]!.scale - b.a[0]))));
    const [across, high] = [at(false), at(true)];
    expect([across, sum(across), high, sum(high), off.map((v) => v < 1e-3), own.filter((m) => m.turn !== undefined).map((m) => m.text), lost, marks.some((m) => isText(m) && m.text === 'Lost 1')]).toEqual([
      rest(0, 4 + less, 20 + half + less), flat.size[0].toFixed(3), rest(1, 12 + half, 18), flat.size[1].toFixed(3), [true, true], want(18 + half), 1, true,
    ]);
  });

  it('589차: 반올림하고 남은 것은 가운데를 지나는 칸에 두고, 칸보다 넓은 글은 겹치지 않게 내린다', () => {
    const strip = (n: number): FlatPage['flat'] => ({ loops: [{ segs: rectangle(10.4 * n, 40).map(({ p }, i, l) => ({ kind: 'line' as const, a: p, b: l[(i + 1) % 4]!.p })), hole: false }], bends: Array.from({ length: n - 1 }, (_, i) => ({ no: 0, a: [10.4 * (i + 1), 0] as [number, number], b: [10.4 * (i + 1), 40] as [number, number] })), size: [10.4 * n, 40], area: 1, rough: 0 });
    const whole: Digits = { whole: Math.round, text: String };
    const [even, many] = [bendDims(strip(4), 1e-4, whole).chains[0]!.text, strip(12)];
    // 41.6 → 42: 양쪽 두 자리는 가까운 끝에서 10 · 21
    expect(even).toEqual(['10', '11', '11', '10']);
    const plan = { bends: [{ up: true }] } as SheetPlan;
    const { text } = flatPdf([{ flat: many, plan, rowOf: [0], title: 'T', facts: 'F', size: ['124.8 mm', '40 mm'], dims: bendDims(many, 1e-4, DIGITS), lost: String, head: [], rows: [], notes: [] }], { paper: 'A4', scale: 0.2, name: 'a', date: '2026-12-25' }, 'mm', new Type(null), ENGLISH);
    const row = readPdf(text).pages[0]!.marks.filter(isText).filter((m) => m.text === '10.4').sort((a, b) => a.at[0] - b.at[0]);
    // 칸이 2.08 mm라 세워서 늘어놓는다: 이웃 글과 글자 높이보다 멀다
    expect([row.length, row.every((m) => m.up), row.slice(1).every((m, i) => m.at[0] - row[i]!.at[0] >= 2.5)]).toEqual([12, true, true]);
  });

  it('590차: 굽힘 번호는 창 · 구멍 · 이웃한 굽힘선을 비켜 선 위나 바로 옆에, 자리가 없으면 지시선 끝에 놓인다', () => {
    const ring = (l: [number, number][]): FlatPage['flat']['loops'][number]['segs'] => l.map((a, i) => ({ kind: 'line' as const, a, b: l[(i + 1) % l.length]! }));
    const box = (x0: number, y0: number, x1: number, y1: number): FlatPage['flat']['loops'][number]['segs'] => ring([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
    const up = (no: number, x: number, y0: number, y1: number): FlatPage['flat']['bends'][number] => ({ no, a: [x, y0], b: [x, y1] });
    // 가운데를 스치는 구멍, 가운데가 막힌 두 토막, 1.5 mm 간격의 굽힘 셋, 구멍이 잇달아 난 짧은 토막들
    const flat: FlatPage['flat'] = {
      loops: [box(0, 0, 160, 60), box(21, 27, 26, 33), box(45, 8, 55, 52), ...Array.from({ length: 10 }, (_, i) => box(117, 1 + 6 * i, 123, 5 + 6 * i))].map((segs, i) => ({ segs, hole: i > 0 })),
      bends: [up(0, 20, 0, 60), up(1, 50, 0, 8), up(1, 50, 52, 60), up(2, 90, 0, 60), up(3, 91.5, 0, 60), up(4, 93, 0, 60), ...Array.from({ length: 9 }, (_, i) => up(5, 120, 5 + 6 * i, 7 + 6 * i))],
      size: [160, 60],
      area: 1,
      rough: 0,
    };
    const plan = { bends: Array.from({ length: 6 }, () => ({ up: true })) } as SheetPlan;
    const { text } = flatPdf([{ flat, plan, rowOf: [0, 1, 2, 3, 4, 5], title: 'T', facts: 'F', size: ['160 mm', '60 mm'], dims: bendDims(flat, 1e-4, DIGITS), lost: String, head: [], rows: [], notes: [] }], { paper: 'A4', scale: 1, name: 'a', date: '2026-12-25' }, 'mm', new Type(null), ENGLISH);
    const marks = readPdf(text).pages[0]!.marks;
    const drawn = marks.filter((m) => !isText(m) && !m.fill) as { at: [number, number][][]; width: number; dash: number[] }[];
    const lines = drawn.filter((m) => m.dash.length || Math.abs(m.width - 0.5) < 1e-6).flatMap((m) => m.at);
    const outline = drawn.find((m) => Math.abs(m.width - 0.5) < 1e-6 && Math.abs(Math.max(...m.at[0]!.map((p) => p[0])) - Math.min(...m.at[0]!.map((p) => p[0])) - 160) < 1e-3)!;
    const [x0, y0] = [0, 1].map((k) => outline.at[0]!.reduce((n, p) => Math.min(n, p[k]!), Infinity)) as [number, number];
    const numbers = marks.filter(isText).filter((m) => Math.abs(m.h - 2.8) < 1e-3).map((m) => ({ no: m.text, x: m.at[0] - x0, y: m.at[1] - y0 }));
    // 글자(높이 2.8, 너비 2.2 안)의 네모를 지나는 윤곽이나 굽힘선
    const hit = (n: { x: number; y: number }): boolean => lines.some((l) => l.slice(1).some((q, i) => Math.max(l[i]![0], q[0]) - x0 > n.x + 0.05 && Math.min(l[i]![0], q[0]) - x0 < n.x + 2.1 && Math.max(l[i]![1], q[1]) - y0 > n.y + 0.05 && Math.min(l[i]![1], q[1]) - y0 < n.y + 2.75));
    const of = (no: string): typeof numbers => numbers.filter((n) => n.no === no);
    // 첫 굽힘은 제 선 위(글자의 가운데가 20), 둘째는 두 토막에 하나씩, 여섯째는 짧은 토막 아홉에 40 mm마다
    expect([numbers.filter(hit), Math.abs(of('1')[0]!.x + 1.1 - 20) < 0.2, of('1')[0]!.y + 1.4 < 27 || of('1')[0]!.y + 1.4 > 33, of('2').length, ['3', '4', '5'].map((n) => of(n).length), of('6').length]).toEqual([[], true, true, 2, [1, 1, 1], 2]);
  });
});
