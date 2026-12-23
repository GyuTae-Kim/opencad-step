/**
 * 558차: 고른 평평한 면의 윤곽 DXF(src/app/outline.ts · dxf.ts · facedxf.ts)를 답을 손으로 아는 합성 STEP으로 견준다(실제 CAD 파일 아님).
 * 저장한 글은 앱의 쓰기 코드를 쓰지 않는 읽개(tests/dxfread.ts)로 다시 읽는다
 */
import { describe, expect, it } from 'vitest';
import { faceDxf } from '../../src/app/facedxf';
import type { FacePick } from '../../src/app/faces';
import { findHoles } from '../../src/app/holes';
import { holeShape } from '../../src/app/holesview';
import { clipSpline, segEnd, segStart } from '../../src/app/outline';
import { asm } from '../asmText';
import { loopsOf, readDxf, spline, type Dxf } from '../dxfread';
import { bspline, facing, lines, one, open, Rounded, sheet, surface, type Curve } from '../faceText';
import { drilled } from '../holeText';
import { extrude, pts, rev, slot, type Seg } from '../solids';
import { StepText, type P3 } from '../stepText';

const TAU = 2 * Math.PI;
const save = (d: ReturnType<typeof open>, ...faces: FacePick[]): { dxf: Dxf; loops: ReturnType<typeof loopsOf>; net: number; notes: string[]; text: string } => {
  const r = faceDxf(d, faces);
  if (!r.text) throw new Error(r.notes[0]);
  const dxf = readDxf(r.text);
  const loops = loopsOf(dxf.entities);
  return { dxf, loops, net: loops.reduce((n, l) => n + (l.layer === 'HOLES' ? -l.area : l.area), 0), notes: r.notes, text: r.text };
};
const box = (dxf: Dxf): number[] => {
  const p = dxf.entities.flatMap((e) => e.at);
  return [0, 1].flatMap((k) => [Math.min(...p.map((q) => q[k]!)), Math.max(...p.map((q) => q[k]!))]);
};
describe('558차 윤곽 DXF: 손으로 아는 답', () => {
  it('구멍 넷 난 네모 판: 닫힌 LWPOLYLINE 하나와 CIRCLE 넷, 원의 수 · 지름은 구멍 표와 같고 치수에 float32 끝자리가 없다', () => {
    const at = [[10.1, 10.2], [89.9, 10.2], [89.9, 49.8], [10.1, 49.8]] as const;
    const d = one((w) => drilled(w, [100.1, 60.3, 5], at.map(([x, y]) => [x, y, pts([3.3, 5], [3.3, 0])])));
    const top = facing(d.all, [0, 0, 1]);
    const r = save(d, top);
    expect(r.dxf.entities.map((e) => `${e.layer} ${e.type}`)).toEqual(['OUTLINE LWPOLYLINE', ...Array<string>(4).fill('HOLES CIRCLE')]);
    // 좌표 글이 꼭 그 수다(그물 꼭짓점은 float32라 100.0999985)
    expect(r.dxf.entities[0]!.c.get(10)!.slice().sort((a, b) => a - b)).toEqual([0, 0, 100.1, 100.1]);
    expect(r.dxf.entities[0]!.c.get(20)!.slice().sort((a, b) => a - b)).toEqual([0, 0, 60.3, 60.3]);
    expect(r.dxf.entities.slice(1).map((e) => [e.c.get(10)![0], e.c.get(20)![0]]).sort((a, b) => a[0]! - b[0]! || a[1]! - b[1]!)).toEqual([[10.1, 10.2], [10.1, 49.8], [89.9, 10.2], [89.9, 49.8]]);
    const holes = findHoles(holeShape(d.scene.meshes[0]!, d.faces, d.edges)!).holes;
    expect(r.dxf.entities.slice(1).map((e) => e.c.get(40)![0]! * 2)).toEqual(holes.map((h) => h.d));
    expect(r.net).toBeCloseTo(100.1 * 60.3 - 4 * Math.PI * 3.3 ** 2, 6);
    expect(r.net).toBeCloseTo(top.area, 6);
    expect(r.notes).toEqual(['윤곽을 DXF로 저장했습니다: 바깥 윤곽 1개 · 구멍 4개 · 크기 100.1 × 60.3 mm.']);
    expect(r.dxf.header.get('$INSUNITS')).toBe('4');
    expect(r.dxf.header.get('$ACADVER')).toBe('AC1015');
    expect(r.dxf.layers).toEqual(['0', 'HOLES', 'OUTLINE']);
    // 핸들은 겹치지 않고, 가리키는 핸들은 모두 있다
    expect(new Set(r.dxf.handles).size).toBe(r.dxf.handles.length);
    expect(r.dxf.owners.filter((h) => h !== '0' && !r.dxf.handles.includes(h))).toEqual([]);
    expect(parseInt(r.dxf.header.get('$HANDSEED')!, 16)).toBeGreaterThan(Math.max(...r.dxf.handles.map((h) => parseInt(h, 16))));
  });

  it('둥근 모서리 판 · 긴 구멍 · 반원 둘로 적은 구멍 · 열린 홈: 직선은 LINE, 호는 ARC, 반원 둘은 CIRCLE 하나, 틈 0', () => {
    const [W, H, R] = [80, 50, 6];
    const round: Seg[] = [
      { p: [R, 0] }, { p: [W - R, 0], arc: [W - R, R, true] }, { p: [W, R] }, { p: [W, H - R], arc: [W - R, H - R, true] },
      { p: [W - R, H] }, { p: [44, H] }, { p: [44, 34], arc: [40, 34, false] }, { p: [36, 34] }, { p: [36, H] }, { p: [R, H], arc: [R, H - R, true] }, { p: [0, H - R] }, { p: [0, R], arc: [R, R, true] },
    ];
    const move = (s: Seg[], x: number, y: number): Seg[] => s.map(({ p, arc }) => ({ p: [p[0] + x, p[1] + y], ...(arc ? { arc: [arc[0] + x, arc[1] + y, arc[2]] as [number, number, boolean] } : {}) }));
    const halves = rev([{ p: [3, 0], arc: [0, 0, true] }, { p: [-3, 0], arc: [0, 0, true] }]);
    const d = one((w) => extrude(w, [round, move(rev(slot(12, 4)), 25, 20), move(halves, 60, 20)], 0, 5));
    const area = W * H - (4 - Math.PI) * R * R - (8 * 16 + (Math.PI * 16) / 2) - (12 * 8 + Math.PI * 16) - Math.PI * 9;
    for (const n of [[0, 0, 1], [0, 0, -1]] as P3[]) {
      const r = save(d, facing(d.all, n));
      expect(r.loops.map((l) => [l.layer, l.types.split('+').sort().join('+')])).toEqual([
        ['OUTLINE', 'ARC+ARC+ARC+ARC+ARC+LINE+LINE+LINE+LINE+LINE+LINE+LINE'],
        ['HOLES', 'ARC+ARC+LINE+LINE'],
        ['HOLES', 'CIRCLE'],
      ]);
      expect(r.net).toBeCloseTo(area, 6);
      expect(Math.max(...r.loops.map((l) => l.gap))).toBeLessThan(1e-8);
      expect(r.dxf.entities.filter((e) => e.type === 'ARC').map((e) => e.c.get(40)![0]!).sort((a, b) => a - b)).toEqual([4, 4, 4, 6, 6, 6, 6]);
      // 홈은 위쪽 가장자리에: 윗면은 y 34에서 50, 밑면은 아래에서 올려다본 모양이라 위아래가 뒤집힌다
      const slotEnd = r.dxf.entities.find((e) => e.type === 'ARC' && Math.abs(e.c.get(10)![0]! - 40) < 1e-6)!;
      expect(slotEnd.c.get(20)![0]).toBeCloseTo(n[2] > 0 ? 34 : 16, 9);
    }
  });

  it('타원 구멍(한 바퀴 · 두 토막 · 짧은 반지름이 먼저): ELLIPSE로, 외곽 크기는 기운 타원의 극점까지', () => {
    const ellipse = (c: [number, number], a: number, b: number, turn: number): Curve['make'] => (w, _at, ax) => w.add('ELLIPSE', `'',#${ax(c, turn)},${a.toFixed(3)},${b.toFixed(3)}`);
    const turn = 0.5;
    const tip = (c: [number, number], a: number): [number, number] => [c[0] + a * Math.cos(turn), c[1] + a * Math.sin(turn)];
    const back = (c: [number, number], a: number): [number, number] => [c[0] - a * Math.cos(turn), c[1] - a * Math.sin(turn)];
    const d = surface((w) =>
      sheet(w, [
        { from: tip([0, 0], 40), curves: [{ to: tip([0, 0], 40), make: ellipse([0, 0], 40, 25, turn) }] },
        { from: tip([-10, 0], 8), curves: [{ to: back([-10, 0], 8), make: ellipse([-10, 0], 8, 3, turn) }, { to: tip([-10, 0], 8), make: ellipse([-10, 0], 8, 3, turn) }] },
        { from: tip([15, 0], 3), curves: [{ to: tip([15, 0], 3), make: ellipse([15, 0], 3, 7, turn) }] },
      ]),
    );
    const r = save(d, d.all[0]!);
    expect(r.dxf.entities.map((e) => `${e.layer} ${e.type}`)).toEqual(['OUTLINE ELLIPSE', 'HOLES ELLIPSE', 'HOLES ELLIPSE']);
    expect(r.net).toBeCloseTo(Math.PI * (40 * 25 - 8 * 3 - 3 * 7), 6);
    expect(r.dxf.entities.map((e) => [Math.hypot(e.c.get(11)![0]!, e.c.get(21)![0]!), e.c.get(40)![0]!])).toEqual([[40, 25 / 40], [8, 3 / 8], [7, 3 / 7]].map((p) => p.map((v) => expect.closeTo(v, 9))));
    const [w, h] = [Math.hypot(40 * Math.cos(turn), 25 * Math.sin(turn)), Math.hypot(40 * Math.sin(turn), 25 * Math.cos(turn))];
    expect(box(r.dxf)).toEqual([0, 2 * w, 0, 2 * h].map((v) => expect.closeTo(v, 3)));
    expect(r.notes[0]).toContain(`크기 ${Number((2 * w).toPrecision(7))} × ${Number((2 * h).toPrecision(7))} mm`);
  });

  it('B-스플라인 윤곽: SPLINE으로(모서리가 쓰는 구간만 잘라), 1차는 꺾은선 · 곧은 것은 직선, 방향이 거꾸로여도 닫힌다', () => {
    // 3차, 매듭 0 0 0 0 1 2 3 3 3 3 — 위쪽 변의 가운데 토막(0.5…2.5)만 쓴다
    const poles: [number, number][] = [[-20, 30], [-10, 45], [20, 50], [60, 20], [90, 45], [110, 25]];
    const U = [0, 0, 0, 0, 1, 2, 3, 3, 3, 3];
    const at = (t: number): [number, number] => spline(3, U, poles.map((p) => [...p, 1]), t);
    const [p, q] = [at(0.5), at(2.5)];
    const curve = bspline(3, poles, [[0, 4], [1, 1], [2, 1], [3, 4]]);
    const straight = bspline(2, [[q[0], 0], [q[0], 5], [q[0], q[1]]], [[0, 3], [1, 3]]);
    const zig = bspline(1, [[p[0], p[1]], [p[0] - 5, 15], [p[0], 0]], [[0, 2], [1, 1], [2, 2]]);
    const d = surface((w) => sheet(w, [{ from: [p[0], 0], curves: [{ to: [q[0], 0] }, { to: q, make: straight }, { to: p, make: curve, same: false }, { to: [p[0], 0], make: zig }] }]));
    const r = save(d, d.all[0]!);
    expect(r.loops).toHaveLength(1);
    expect(r.loops[0]!.types.split('+').sort()).toEqual(['LINE', 'LINE', 'LWPOLYLINE', 'SPLINE']);
    expect(r.loops[0]!.gap).toBeLessThan(1e-8);
    const s = r.dxf.entities.find((e) => e.type === 'SPLINE')!;
    expect([s.c.get(71), s.c.get(70), s.c.get(74)]).toEqual([[3], [8], [0]]);
    // 저장한 곡선 위 점이 원래 곡선 위에 있다: 원점이 왼쪽 아래로 옮겨졌으니 첫 점으로 맞춘다
    const N = s.at.length - 1;
    const flip = Math.hypot(s.at[0]![0] - s.at[N]![0]) > 0 && s.at[0]![0] > s.at[N]![0];
    for (const i of [0, 100, 360, 555, N]) {
      const g = at(flip ? 2.5 - (2 * i) / N : 0.5 + (2 * i) / N);
      expect(s.at[i]![0] - s.at[flip ? N : 0]![0]).toBeCloseTo(g[0] - p[0], 6);
      expect(s.at[i]![1] - s.at[flip ? N : 0]![1]).toBeCloseTo(g[1] - p[1], 6);
    }
    let want = 0;
    for (let i = 0; i < 20000; i++) {
      const [a, b] = [at(0.5 + i / 10000), at(0.5 + (i + 1) / 10000)];
      want += ((b[0] - a[0]) * (a[1] + b[1])) / 2;
    }
    want += (5 * p[1]) / 2;
    expect(r.net).toBeCloseTo(want, 3);
    expect(r.notes).toHaveLength(1);
  });

  it('닫힌 B-스플라인의 이음매를 넘는 모서리는 두 토막으로, 원을 적은 유리 곡선은 원 위에', () => {
    const S = Math.SQRT1_2;
    const ring: [number, number, number][] = [[1, 0, 1], [1, 1, S], [0, 1, 1], [-1, 1, S], [-1, 0, 1], [-1, -1, S], [0, -1, 1], [1, -1, S], [1, 0, 1]];
    const nurbs: Curve['make'] = (w, at) =>
      w.raw(`(BOUNDED_CURVE() B_SPLINE_CURVE(2,(${ring.map(([x, y]) => `#${w.pt(at([x * 10, y * 10]))}`).join(',')}),.UNSPECIFIED.,.T.,.F.) B_SPLINE_CURVE_WITH_KNOTS((3,2,2,2,3),(0.,0.25,0.5,0.75,1.),.UNSPECIFIED.) CURVE() GEOMETRIC_REPRESENTATION_ITEM() RATIONAL_B_SPLINE_CURVE((${ring.map((q) => q[2].toFixed(15)).join(',')})) REPRESENTATION_ITEM(''))`);
    // (0, -10)에서 이음매 (10, 0)을 지나 (0, 10)까지, 그리고 직선으로 돌아온다
    const d = surface((w) => sheet(w, [{ from: [0, -10], curves: [{ to: [0, 10], make: nurbs }, { to: [0, -10] }] }]));
    const r = save(d, d.all[0]!);
    expect(r.loops.map((l) => l.types.split('+').sort().join('+'))).toEqual(['LINE+SPLINE+SPLINE']);
    // 읽개는 SPLINE의 넓이를 현 720개로 잰다
    expect(r.net).toBeCloseTo(50 * Math.PI, 3);
    for (const e of r.dxf.entities.filter((x) => x.type === 'SPLINE')) {
      expect(e.c.get(70)).toEqual([12]);
      for (const [x, y] of e.at) expect(Math.hypot(x, y - 10)).toBeCloseTo(10, 6);
    }
  });

  it('매듭 끼우기: 주기 꼴(끝에 매듭이 모이지 않은) 곡선도 잘라 낸 곡선이 같은 점을 지난다', () => {
    const U = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
    const H = [[0, 0], [4, 9], [9, 2], [13, 7], [20, 1], [25, 8]].map(([x, y], i): [number, number, number] => [x! * (1 + i / 9), y! * (1 + i / 9), 1 + i / 9]);
    for (const [a, b] of [[3, 6], [3.2, 3.7], [4, 5.5]] as const) {
      const s = clipSpline(3, U, H, a, b);
      if (s.kind !== 'spline') throw new Error('spline');
      expect(s.knots.length).toBe(s.ctrl.length + 4);
      const Q = s.ctrl.map(([x, y, w]) => [x * w, y * w, w]);
      for (const t of [a, a + (b - a) / 3, (a + b) / 2, b - 1e-9]) spline(3, s.knots, Q, t).forEach((v, k) => expect(v).toBeCloseTo(spline(3, U, H, t)[k]!, 9));
      expect(segStart(s)).toEqual(spline(3, U, H, a).map((v) => expect.closeTo(v, 9)));
      expect(segEnd(s)).toEqual(spline(3, U, H, b).map((v) => expect.closeTo(v, 9)));
    }
  });

  /** 어느 쪽에서 봐도 다른 L자 판(가로 40 · 세로 30, 오른쪽 위가 빈다)과 왼쪽 아래 구멍 */
  const L: [number, number][] = [[0, 0], [40, 0], [40, 10], [15, 10], [15, 30], [0, 30]];
  const hole = (x: number, y: number, r: number): { from: [number, number]; curves: Curve[] } => ({ from: [x + r, y], curves: [{ to: [x + r, y], make: (w, _at, ax) => w.add('CIRCLE', `'',#${ax([x, y])},${r.toFixed(3)}`) }] });
  const area = 40 * 10 + 15 * 20 - Math.PI * 9;
  const chiral = (dxf: Dxf): 'as is' | 'mirrored' | 'turned' => {
    const c = dxf.entities.find((e) => e.type === 'CIRCLE')!;
    const p = dxf.entities.find((e) => e.type === 'LWPOLYLINE')!;
    const [x, y] = [c.c.get(10)![0]!, c.c.get(20)![0]!];
    const inner = p.at.find((q) => Math.min(Math.abs(q[0]), Math.abs(q[0] - box(dxf)[1]!)) > 1 && Math.min(Math.abs(q[1]), Math.abs(q[1] - box(dxf)[3]!)) > 1)!;
    const turn = Math.sign((40 - 15) * (inner[1] - y) * (inner[0] - x));
    if (Math.abs(x - 7) < 1e-3 && Math.abs(y - 5) < 1e-3) return 'as is';
    return turn < 0 ? 'mirrored' : 'turned';
  };

  it('기울어 놓인 판: 눕혀서 실제 크기, 좌표가 소수 셋째 자리로 반올림돼도 같은 답', () => {
    const z: P3 = [2 / 7, 3 / 7, 6 / 7];
    const l = Math.hypot(z[1], z[0]);
    // 화면에서와 같은 틀: X = Z × n, Y = n × X
    const x: P3 = [-z[1] / l, z[0] / l, 0];
    for (const w of [new StepText(), new Rounded(), new Rounded(3, 3)]) {
      const d = surface((t) => sheet(t, [lines(...L), hole(7, 5, 3)], [1234.567, -890.123, 456.789], z, x), w);
      const r = save(d, d.all[0]!);
      const fuzzy = w instanceof Rounded;
      expect(r.dxf.entities.map((e) => e.type)).toEqual(['LWPOLYLINE', 'CIRCLE']);
      expect(r.net).toBeCloseTo(area, fuzzy ? 0 : 6);
      expect(box(r.dxf)).toEqual([0, 40, 0, 30].map((v) => expect.closeTo(v, fuzzy ? 2 : 6)));
      expect(chiral(r.dxf)).toBe('as is');
      expect(r.dxf.entities[1]!.c.get(40)).toEqual([3]);
      expect(r.notes).toHaveLength(1);
    }
  });

  it('반올림된 곡선 모서리: 둥근 모서리 판을 돌려 소수 셋째 자리로 적어도 직선이 호 끝에 붙고, 남는 틈은 반올림만큼', () => {
    const R = 6;
    const arc = (c: [number, number]): Curve['make'] => (w, _at, ax) => w.add('CIRCLE', `'',#${ax(c)},${R}.`);
    const plate = {
      from: [R, 0] as [number, number],
      curves: [{ to: [80 - R, 0] }, { to: [80, R], make: arc([80 - R, R]) }, { to: [80, 50 - R] }, { to: [80 - R, 50], make: arc([80 - R, 50 - R]) }, { to: [R, 50] }, { to: [0, 50 - R], make: arc([R, 50 - R]) }, { to: [0, R] }, { to: [R, 0], make: arc([R, R]) }] as Curve[],
    };
    const a = 0.7123;
    const d = surface((w) => sheet(w, [plate, hole(20, 20, 4)], [11.1111, 22.2222, 0], [0, 0, 1], [Math.cos(a), Math.sin(a), 0]), new Rounded(3, 6));
    const r = save(d, d.all[0]!);
    expect(r.loops.map((l) => [l.layer, l.types.split('+').sort().join('+')])).toEqual([['OUTLINE', 'ARC+ARC+ARC+ARC+LINE+LINE+LINE+LINE'], ['HOLES', 'CIRCLE']]);
    expect(Math.max(...r.loops.map((l) => l.gap))).toBeLessThan(1e-8);
    expect(r.net).toBeCloseTo(80 * 50 - (4 - Math.PI) * 36 - 16 * Math.PI, 0);
    expect(r.notes).toHaveLength(1);
  });

  it('뒤집혀 놓인 판은 아래에서 올려다본 모양, 거울 자리는 거울에 비친 모양, 돌려 놓은 부품은 부품 도면과 같은 방향', () => {
    const plate = (w: StepText): number => extrude(w, [pts(...L), rev([{ p: [10, 5], arc: [7, 5, true] }, { p: [4, 5], arc: [7, 5, true] }])], 0, 5);
    const flat = one(plate);
    const top = save(flat, facing(flat.all, [0, 0, 1]));
    expect([chiral(top.dxf), top.net]).toEqual(['as is', expect.closeTo(area, 6)]);
    const under = save(flat, facing(flat.all, [0, 0, -1]));
    expect(chiral(under.dxf)).toBe('mirrored');
    expect(under.dxf.entities.find((e) => e.type === 'CIRCLE')!.c.get(20)![0]).toBeCloseTo(25, 6);
    // 조립에서 옮기고 돌린 자리(90° 아닌 각)
    const a = 0.4;
    const turned = open(asm('조립', (w, c) => [[w.product('판', [plate(w)], c), [500, 300, 20], [Math.cos(a), Math.sin(a), 0]]]));
    const t = save(turned, facing(turned.all, [0, 0, 1]));
    expect([chiral(t.dxf), t.net]).toEqual(['as is', expect.closeTo(area, 5)]);
    expect(box(t.dxf)).toEqual([0, 40, 0, 30].map((v) => expect.closeTo(v, 5)));
    // 거울 자리(x를 뒤집은 행렬)와 두 배로 키운 자리
    const c = new StepText();
    c.product('판', [plate(c)], c.context());
    const mirror = open(c, (m) => ({ ...m, matrix: Float64Array.of(-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 70, 0, 0, 1) }));
    const g = save(mirror, facing(mirror.all, [0, 0, 1]));
    expect([chiral(g.dxf), g.net]).toEqual(['mirrored', expect.closeTo(area, 5)]);
    const twice = open(c, (m) => ({ ...m, matrix: Float64Array.of(2, 0, 0, 0, 0, 2, 0, 0, 0, 0, 2, 0, 0, 0, 0, 1) }));
    const b = save(twice, facing(twice.all, [0, 0, 1]));
    expect([b.net, b.dxf.entities.find((e) => e.type === 'CIRCLE')!.c.get(40)![0]]).toEqual([expect.closeTo(area * 4, 4), 6]);
  });

  it('옆면은 부품의 위쪽이 위로, 인치 파일은 $INSUNITS 1', () => {
    const d = one((w) => drilled(w, [4, 2, 0.5], [[1, 1, pts([0.25, 0.5], [0.25, 0])]]), new StepText(), 'inch');
    const r = save(d, facing(d.all, [0, 0, 1]));
    expect([r.dxf.header.get('$INSUNITS'), r.dxf.header.get('$MEASUREMENT')]).toEqual(['1', '0']);
    expect(box(r.dxf)).toEqual([0, 4, 0, 2].map((v) => expect.closeTo(v, 6)));
    expect(r.notes[0]).toBe('윤곽을 DXF로 저장했습니다: 바깥 윤곽 1개 · 구멍 1개 · 크기 4 × 2 in.');
    expect(box(save(d, facing(d.all, [1, 0, 0])).dxf)).toEqual([0, 2, 0, 0.5].map((v) => expect.closeTo(v, 6)));
  });

  it('여러 면: 한 평면의 이웃한 면은 나눈 선 없이 한 윤곽으로, 떨어진 면은 따로, 높이가 다르거나 휜 면이 섞이면 만들지 않고 까닭을 말한다', () => {
    // 가운데에서 나뉜 두 네모(모서리 하나를 함께 쓴다)와 떨어진 셋째
    const w = new StepText();
    const c = w.context();
    const at: P3[] = [[0, 0, 0], [30, 0, 0], [50, 0, 0], [0, 20, 0], [30, 20, 0], [50, 20, 0], [70, 0, 0], [90, 0, 0], [90, 20, 0], [70, 20, 0], [0, 40, 3], [20, 40, 3], [20, 60, 3], [0, 60, 3]];
    const V = at.map((p) => w.vertex(p));
    const made = new Map<string, number>();
    const quad = (...q: number[]): number => {
      const oes = q.map((i, k) => {
        const j = q[(k + 1) % q.length]!;
        const key = `${Math.min(i, j)}-${Math.max(i, j)}`;
        if (!made.has(key)) made.set(key, w.edge(V[Math.min(i, j)]!, V[Math.max(i, j)]!, w.line(at[Math.min(i, j)]!, at[Math.max(i, j)]!)));
        return w.oe(made.get(key)!, i < j);
      });
      return w.face([w.bound(w.loop(oes))], w.plane(at[q[0]!]!));
    };
    const shell = w.add('OPEN_SHELL', `'',(${[quad(0, 1, 4, 3), quad(1, 2, 5, 4), quad(6, 7, 8, 9), quad(10, 11, 12, 13)].map((x) => `#${x}`).join(',')})`);
    w.product('면들', [w.add('SHELL_BASED_SURFACE_MODEL', `'',(#${shell})`)], c, 'MANIFOLD_SURFACE_SHAPE_REPRESENTATION');
    const d = open(w);
    const [A, B, C, up] = d.all as [FacePick, FacePick, FacePick, FacePick];
    const two = save(d, A, B);
    expect(two.loops.map((l) => [l.layer, l.types, l.area])).toEqual([['OUTLINE', 'LWPOLYLINE', expect.closeTo(1000, 9)]]);
    const three = save(d, A, B, C);
    expect(three.loops.map((l) => l.area)).toEqual([1000, 400].map((v) => expect.closeTo(v, 9)));
    expect(three.notes[0]).toContain('바깥 윤곽 2개 · 구멍 0개 · 크기 90 × 20 mm.');
    expect(faceDxf(d, [A, up])).toEqual({ notes: ['고른 면들이 한 평면에 있지 않아 저장하지 않았습니다. 같은 평면의 면만 고르십시오.'] });
    const plate = one((t) => drilled(t, [40, 30, 5], [[20, 15, pts([4, 5], [4, 0])]]));
    const wall = plate.all.find((f) => f.kind === 'cylinder')!;
    const curved = { notes: ['윤곽은 평평한 면만 저장할 수 있습니다. 휜 면을 빼고 다시 고르십시오.'] };
    expect(faceDxf(plate, [wall])).toEqual(curved);
    expect(faceDxf(plate, [facing(plate.all, [0, 0, 1]), wall])).toEqual(curved);
    expect(faceDxf(plate, [facing(plate.all, [0, 0, 1]), facing(plate.all, [0, 0, -1])]).text).toBeUndefined();
  });

  it('식이 실리지 않은 곡선만 꺾은선이고 그 차이를 말한다. 경계가 이어지지 않으면 만들지 않는다', () => {
    // 조절점이 많아(200개) 기록 한도를 넘는 3차 곡선 — 반지름 30인 원 둘레를 물결치는 닫힌 윤곽
    const n = 200;
    const poles = Array.from({ length: n }, (_, i): [number, number] => {
      const a = (TAU * i) / (n - 1);
      return [(30 + Math.sin(8 * a)) * Math.cos(a), (30 + Math.sin(8 * a)) * Math.sin(a)];
    });
    const knots = Array.from({ length: n - 2 }, (_, i): [number, number] => [i, i === 0 || i === n - 3 ? 4 : 1]);
    const d = surface((w) => sheet(w, [{ from: poles[0]!, curves: [{ to: poles[0]!, make: bspline(3, poles, knots) }] }, hole(0, 0, 5)]));
    const r = save(d, d.all[0]!);
    expect(r.dxf.entities.map((e) => `${e.layer} ${e.type}`)).toEqual(['OUTLINE LWPOLYLINE', 'HOLES CIRCLE']);
    expect(r.notes[1]).toMatch(/^곡선 1개는 파일의 식을 읽지 못해 꺾은선으로 적었습니다\(곡선과의 차이 약 0\.\d+ mm\)\.$/);
    // 구멍 고리가 바깥 고리와 같은 쪽으로 도는(규격에 어긋난) 파일: 그물은 구멍을 메우지만 면 넓이는 뚫린 값이라 어느 쪽인지 알 수 없다
    const bad = surface((w) => sheet(w, [lines([0, 0], [40, 0], [40, 30], [0, 30]), { ...hole(20, 15, 5), wrong: true }]));
    expect(faceDxf(bad, [bad.all[0]!])).toEqual({ notes: ['이 면의 경계를 닫힌 윤곽으로 잇지 못해 저장하지 않았습니다.'] });
  });
});
