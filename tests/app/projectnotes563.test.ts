/**
 * 563차: 투영도 DXF의 중심선(src/app/centers.ts)과 전체 치수(dims.ts · dxf.ts), 켜 둔 단면에서 본 단면도(project.ts의 자르는 깊이)를 답을 손으로 아는 합성 STEP으로 견준다(실제 CAD 파일 아님).
 * 앱이 투영도 워커에 넘기는 것과 같은 요청을 구조화 복제해 넘기고, 저장한 글은 앱의 쓰기 코드를 쓰지 않는 읽개(tests/dxfread.ts)로 다시 읽는다.
 * 무작위 모형으로 견주는 것은 projectrandom563
 */
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { projectNote } from '../../src/app/projectrun';
import type { ProjectHow } from '../../src/app/projectdxf';
import { load, Moved, save } from '../centercheck';
import type { Dxf, DxfEntity } from '../dxfread';
import { urn, type V } from '../projectcheck';
import { extrude, pts, rect, rev, revolve, slot, type Seg } from '../solids';
import { sphere, StepText, torus } from '../stepText';

const draw = (w: StepText, how: ProjectHow = 'third', n?: readonly number[]) => save(load(w), { how, notes: true }, n);
const part = (make: (w: StepText) => number[], w: StepText = new StepText(), unitOf: 'mm' | 'inch' = 'mm'): StepText => {
  const c = w.context(unitOf);
  w.product('part', make(w), c);
  return w;
};
const round = (v: number): number => Number(v.toFixed(3)) + 0;
const disc = (x: number, y: number, r: number): Seg[] => [{ p: [x + r, y], arc: [x, y, true] }, { p: [x - r, y], arc: [x, y, true] }];
const shape = (e: DxfEntity): boolean => ['VISIBLE', 'TANGENT', 'HIDDEN', 'SECTION'].includes(e.layer);
/** 앞에서 본 그림(한 방향이면 그 그림)의 왼쪽 아래를 원점으로 한 중심선들 */
const centers = ({ dxf }: { dxf: Dxf }): string[] => {
  const all = dxf.entities.filter(shape).flatMap((e) => e.at);
  const o = [0, 1].map((k) => Math.min(...all.map((p) => p[k]!)));
  return dxf.entities.filter((e) => e.layer === 'CENTER').map((e) => e.at.map((p) => p.map((v, k) => round(v - o[k]!)).join()).sort().join(' → ')).sort();
};
const upright = (x: number, y0: number, y1: number): string => [y0, y1].map((y) => `${round(x)},${round(y)}`).sort().join(' → ');
const level = (y: number, x0: number, x1: number): string => [x0, x1].map((x) => `${round(x)},${round(y)}`).sort().join(' → ');
const plus = (x: number, y: number, r: number): string[] => [level(y, x - r, x + r), upright(x, y - r, y + r)];
/** 도면층 한 줄의 [색, 선종류, 굵기] */
const layer = (raw: string, name: string): string[] => {
  const row = raw.split('AcDbLayerTableRecord').slice(1).map((x) => x.split('\r\n').map((v) => v.trim())).find((x) => x[2] === name)!;
  return ['62', '6', '370'].map((k) => row[row.findIndex((v, i) => i % 2 === 1 && v === k) + 1]!);
};
const block = (dxf: Dxf, i: number) => dxf.blocks.get(dxf.dims[i]!.block)!;

describe('563차 중심선', () => {
  it('구멍 둘과 장원이 난 판: 위에서는 십자, 앞과 오른쪽에서는 축을 따라 양쪽으로 조금 나온 선', () => {
    const w = part((q) => [extrude(q, [rect(0, 0, 80, 50), rev(disc(15, 15, 5)), rev(disc(60, 35, 8)), rev(slot(16, 4).map(({ p, arc }): Seg => ({ p: [p[0] + 50, p[1] + 12], ...(arc ? { arc: [arc[0] + 50, arc[1] + 12, arc[2]] } : {}) })))], 0, 12)]);
    const r = draw(w);
    // 세 그림 142 × 74(틈 12)는 A3에서 0.34배: 3 mm가 도면의 1.02
    const e = 1.02;
    const holes = [[15, 15, 5], [60, 35, 8], [42, 12, 4], [58, 12, 4]] as const;
    const [top, right] = [24, 92];
    expect(centers(r)).toEqual(holes.flatMap(([x, y, d]) => [upright(x, -e, 12 + e), ...plus(x, top + y, d + e), upright(right + y, -e, 12 + e)]).filter((x, i, all) => all.indexOf(x) === i).sort());
    expect(r.notes).toEqual([15, 6]);
    // 아래에 그어 보이는 선이 위에 온다. 선종류는 CAD 기본 선종류 파일의 CENTER
    expect(r.dxf.entities.slice(0, 15).every((x) => x.layer === 'CENTER')).toBe(true);
    expect(layer(r.raw, 'CENTER')).toEqual(['1', 'CENTER', '25']);
    expect(r.dxf.tables.get('LTYPE')!.get('CENTER')!.get(49)).toEqual([31.75, -6.35, 6.35, -6.35]);
  });

  it('단이 난 축과 막힌 구멍: 축 하나에 선 하나, 십자는 가장 큰 지름에. 제1각법도 같은 선이다', () => {
    const w = part((q) => [revolve(q, pts([0, 0], [10, 0], [10, 20], [16, 20], [16, 30], [8, 34], [8, 60], [3, 60], [3, 40], [0, 38]))]);
    const r = draw(w);
    // 틈 9: 73 × 101은 A3에서 0.34배
    expect(centers(r)).toEqual([upright(16, -1.02, 61.02), ...plus(16, 69 + 16, 17.02), upright(41 + 16, -1.02, 61.02)].sort());
    const first = draw(w, 'first');
    expect(first.dxf.entities.filter((x) => x.layer === 'CENTER').map((x) => round(Math.hypot(x.at[1]![0] - x.at[0]![0], x.at[1]![1] - x.at[0]![1]))).sort()).toEqual([34.04, 34.04, 62.04, 62.04]);
  });

  it('관통 · 막힌 구멍이 섞인 상자: 단이 진 구멍은 여는 면에서 반대쪽까지 하나, 막힌 구멍은 바닥까지', () => {
    const w = part((q) => [extrude(q, [rect(0, 0, 60, 40), rev(disc(15, 20, 8)), rev(disc(45, 10, 4))], 0, 30, 20, { at: [15, 20], prof: pts([3, 20], [3, 0]) })]);
    const r = save(load(w), { how: 'view', notes: true });
    const e = Math.max(60 / 420, 30 / 297) * 3;
    expect(e).toBeCloseTo(3 / 7, 9);
    // 배율은 유효 숫자 둘(0.14)
    expect(centers(r)).toEqual([upright(15, -0.42, 30.42), upright(45, 19.58, 30.42)].sort());
  });

  it('기운 구멍: 축이 놓인 면을 옆에서 본 그림에만 긋고, 비스듬히 본 그림에는 긋지 않는다', () => {
    const w = new Moved();
    const [c, s] = [Math.cos(Math.PI / 6), Math.sin(Math.PI / 6)];
    w.m = [[c, 0, s], [0, 1, 0], [-s, 0, c]];
    part((q) => [extrude(q, [rect(-20, -15, 20, 15), rev(disc(5, 0, 6))], 0, 10)], w);
    const r = draw(w);
    expect(r.notes).toEqual([1, 6]);
    const [p, q] = r.dxf.entities.find((x) => x.layer === 'CENTER')!.at as [[number, number], [number, number]];
    const long = Math.hypot(q[0]! - p[0]!, q[1]! - p[1]!);
    expect(Math.abs((q[0]! - p[0]!) / long)).toBeCloseTo(s, 7);
    const over = (long - 10) / 2;
    expect(over).toBeGreaterThan(0.3);
    expect(over).toBeLessThan(3);
    // 축에 직각인 데서 가장 가까운 축까지 그대로 기울여 보면 한 줄도 없다
    const tilt = save(load(w), { how: 'view', notes: true }, [0.5, -0.6, 0.4]);
    expect(tilt.notes).toEqual([0, 2]);
  });

  it('반 바퀴보다 짧은 호(둥근 모서리 · 필렛 · 얕은 홈)에는 긋지 않고, 반원 끝 · 한쪽을 깎은 축 · 키 홈이 난 구멍에는 긋는다', () => {
    const corner: Seg[] = [{ p: [5, 0] }, { p: [35, 0], arc: [35, 5, true] }, { p: [40, 5] }, { p: [40, 25], arc: [35, 25, true] }, { p: [35, 30] }, { p: [5, 30], arc: [5, 25, true] }, { p: [0, 25] }, { p: [0, 5], arc: [5, 5, true] }];
    const count = (...loops: Seg[][]): number => save(load(part((q) => [extrude(q, loops, 0, 8)])), { how: 'view', notes: true }, [0, 0, 1]).notes![0];
    expect(count(corner)).toBe(0);
    // 현이 중심에서 3 떨어진 반지름 5의 호: 얕은 쪽(106°)과 깊은 쪽(254°)
    expect(count([{ p: [4, 3], arc: [0, 0, true] }, { p: [-4, 3] }])).toBe(0);
    expect(count([{ p: [4, -3], arc: [0, 0, true] }, { p: [-4, -3] }])).toBe(2);
    expect(count([{ p: [0, -5] }, { p: [20, -5], arc: [20, 0, true] }, { p: [20, 5] }, { p: [0, 5] }])).toBe(2);
    const key: Seg[] = rev([{ p: [4.8, 1.4], arc: [0, 0, true] }, { p: [4.8, -1.4] }, { p: [6.5, -1.4] }, { p: [6.5, 1.4] }]);
    expect(count(rect(-12, -12, 12, 12), key)).toBe(2);
  });

  it('나란한 두 판의 구멍은 판마다, 거기 핀을 꽂으면 선 하나, 원환 · 돌린 자유 곡면은 축을, 공은 어느 쪽에서나 십자를 긋는다', () => {
    const w = new Moved();
    part((q) => [extrude(q, [rect(-10, -10, 10, 10), rev(disc(0, 0, 4))], 0, 5), extrude(q, [rect(-10, -10, 10, 10), rev(disc(0, 0, 4))], 25, 30)], w);
    const both = save(load(w), { how: 'view', notes: true });
    expect(centers(both)).toEqual([upright(10, -0.3, 5.3), upright(10, 24.7, 30.3)].sort());
    part((q) => [revolve(q, pts([0, -6], [4, -6], [4, 36], [0, 36]))], w);
    expect(centers(save(load(w), { how: 'view', notes: true }))).toEqual([upright(10, -0.42, 42.42)]);
    expect(centers(save(load(part((q) => [torus(q, 10, 3)])), { how: 'view', notes: true }))).toEqual([upright(13, -0.186, 6.186)]);
    // 옆면이 SURFACE_OF_REVOLUTION인 병: 면 표에 축이 없어 곡면 정의에서 읽는다
    expect(centers(save(load(part((q) => [urn(q, [10, 12, 6], 25)])), { how: 'view', notes: true }))).toEqual([upright(10.9, -0.252, 25.252)].map(() => expect.stringMatching(/^1\d(\.\d+)?,-0\.2\d* → 1\d(\.\d+)?,25\.2\d*$/)));
    const ball = draw(part((q) => [sphere(q, 7)]));
    expect(ball.notes).toEqual([6, 6]);
  });

  it('같은 형상을 여러 자리에(거울상 · 두 배까지) 놓아도 제자리에 긋고, 이미 그려진 직선과 겹치는 몫은 뺀다', () => {
    const d = load(part((q) => [extrude(q, [rect(0, 0, 20, 10), rev(disc(5, 4, 2))], 0, 6)]));
    const [m] = d.scene.meshes;
    // x → 60 − 2x, 나머지는 두 배: 거울상
    const twin = { ...m!, id: `${m!.id}-2`, matrix: new Float64Array([-2, 0, 0, 0, 0, 2, 0, 0, 0, 0, 2, 0, 60, 0, 0, 1]) as unknown as NonNullable<typeof m>['matrix'] };
    d.faces!.tableOf.set(twin.id, d.faces!.tableOf.get(m!.id)!);
    d.edges!.tableOf.set(twin.id, d.edges!.tableOf.get(m!.id)!);
    const r = save(d, { how: 'view', notes: true }, [0, 0, 1], [m!, twin]);
    expect(centers(r)).toEqual([...plus(5, 4, 2.42), ...plus(50, 8, 4.42)].sort());
    // 구멍 한가운데로 아래 판의 모서리(y = 0, x는 1부터)가 지난다: 그 모서리와 겹치는 몫(보이는 데도, 위 판에 가린 데도)은 긋지 않는다
    const split = save(load(part((q) => [extrude(q, [rect(1, 0, 10, 8)], 0, 5), extrude(q, [rect(-10, -10, 10, 10), rev(disc(0, 0, 3))], 5, 9)])), { how: 'view', notes: true }, [0, 0, 1]);
    expect(centers(split)).toEqual([level(10, 6.799, 11), upright(10, 6.799, 13.201)].sort());
  });
});

describe('563차 전체 치수', () => {
  it('세 그림마다 가로 · 세로: 치수 · 그림 블록 · 치수 스타일이 서로 맞물리고 값은 부품의 크기다', () => {
    const r = draw(part((q) => [extrude(q, [rect(0, 0, 80, 50.125)], 0, 12.4)]));
    const { dims, blocks, tables, owners, handles } = r.dxf;
    expect(dims.map((d) => [d.c.get(50)![0], round(d.c.get(42)![0]!)])).toEqual([[0, 80], [90, 12.4], [0, 80], [90, 50.125], [0, 50.125], [90, 12.4]]);
    expect(dims.map((d) => [d.layer, d.block, d.style, d.c.get(70)![0], d.c.get(71)![0]])).toEqual(dims.map((_, i) => ['DIMENSIONS', `*D${i + 1}`, 'OPENCAD', 32, 5]));
    // 그림의 글은 소수 둘째 자리까지, 끝 0 없이(치수 스타일의 자릿수와 같다)
    expect(dims.map((_, i) => block(r.dxf, i).filter((e) => e.type === 'MTEXT').map((e) => e.text))).toEqual([['80'], ['12.4'], ['80'], ['50.13'], ['50.13'], ['12.4']]);
    expect([...blocks.keys()]).toEqual(['*Model_Space', '*Paper_Space', '*D1', '*D2', '*D3', '*D4', '*D5', '*D6']);
    expect([...tables.get('BLOCK_RECORD')!.keys()]).toEqual([...blocks.keys()]);
    const style = tables.get('DIMSTYLE')!.get('OPENCAD')!;
    const at = (k: number): number => style.get(k)![0]!;
    expect([140, 41, 42, 44, 147, 77, 73, 74, 271, 278].map(at)).toEqual([2.5, 2.5, 0.625, 1.25, 0.625, 1, 0, 0, 2, 46]);
    // 그림의 글자 높이는 스타일의 높이 × 배율
    expect(block(r.dxf, 0).find((e) => e.type === 'MTEXT')!.c.get(40)![0]).toBeCloseTo(2.5 * at(40), 9);
    expect(new Set(handles).size).toBe(handles.length);
    expect(owners.every((o) => o === '0' || handles.includes(o))).toBe(true);
    // 보조선은 상자의 귀가 아니라 그 끝에 닿은 점에서: 네모라 그림의 귀 넷이고, 치수선은 바깥 10 mm(용지)
    const [w, v] = dims;
    const s = at(40);
    const o = [Math.min(w!.c.get(13)![0]!, w!.c.get(14)![0]!), w!.c.get(23)![0]!];
    expect(round(o[1]! - w!.c.get(20)![0]!)).toBe(round(10 * s));
    expect(round(o[0]! - v!.c.get(10)![0]!)).toBe(round(10 * s));
    expect(r.dxf.header.get('$EXTMAX')).toBeTruthy();
  });

  it('원기둥은 가장 넓은 자리의 끝점에서, 짧은 치수는 화살촉과 글자를 밖에 두고, 앞 그림이 낮으면 틈을 벌린다', () => {
    const ring = save(load(part((q) => [revolve(q, pts([0, 0], [4, 0], [4, 10], [9, 10], [9, 13], [0, 13]))])), { how: 'view', notes: true });
    const [w] = ring.dxf.dims;
    expect(round(w!.c.get(42)![0]!)).toBe(18);
    // 아래쪽 치수선에서 가장 가까운 끝점은 높이 10의 것이다(상자의 귀는 허공)
    const base = Math.min(...ring.dxf.entities.filter(shape).flatMap((e) => e.at.map((p) => p[1]!)));
    expect([23, 24].map((k) => round(w!.c.get(k)![0]! - base))).toEqual([10, 10]);
    const thin = draw(part((q) => [extrude(q, [rect(0, 0, 200, 90)], 0, 1.25)]));
    const [, high] = thin.dxf.dims;
    const text = block(thin.dxf, 1).find((e) => e.type === 'MTEXT')!;
    const top = Math.max(high!.c.get(23)![0]!, high!.c.get(24)![0]!);
    expect(text.text).toBe('1.25');
    expect(text.c.get(20)![0]!).toBeGreaterThan(top);
    // 화살촉은 보조선 밖에서 안을 가리킨다
    const tips = block(thin.dxf, 1).filter((e) => e.type === 'SOLID').map((e) => [e.c.get(22)![0]!, (e.c.get(20)![0]! + e.c.get(21)![0]!) / 2]);
    expect(tips.map(([tip, back]) => Math.sign(tip! - back!)).sort()).toEqual([-1, 1]);
    expect(Math.max(...tips.map((t) => t[1]!))).toBeGreaterThan(top);
    // 가장 큰 그림의 15%인 틈은 mm 도면(A3)에서는 모자라지 않고, 용지가 작고 글자가 긴 인치 도면에서는 모자라 벌린다
    const small = draw(part((q) => [extrude(q, [rect(0, 0, 20.123, 18)], 0, 0.125)], new StepText(), 'inch'));
    const seat = (i: number, k: number): number[] => [k + 13, k + 14].map((c) => small.dxf.dims[i]!.c.get(c)![0]!);
    const gap = Math.min(...seat(3, 10)) - Math.max(...seat(1, 10));
    const up = block(small.dxf, 1).find((e) => e.type === 'MTEXT')!;
    const h = up.c.get(40)![0]!;
    expect(gap).toBeGreaterThan(20.123 * 0.15 + 0.5);
    expect(up.c.get(20)![0]! + (up.text.length * h) / 2).toBeLessThan(Math.min(...seat(3, 10)));
  });

  it('인치 도면은 용지도 인치로(소수 셋째 자리), 축과 나란하지 않은 방향의 치수는 그림의 크기라고 말한다', () => {
    const d = load(part((q) => [extrude(q, [rect(0, 0, 4, 2), rev(disc(1, 1, 0.25))], 0, 0.5)], new StepText(), 'inch'));
    const r = save(d, { how: 'view', notes: true }, [0, 0, 1]);
    expect(r.dxf.tables.get('LTYPE')!.get('CENTER')!.get(49)).toEqual([1.25, -0.25, 0.25, -0.25]);
    const style = r.dxf.tables.get('DIMSTYLE')!.get('OPENCAD')!;
    expect([40, 140, 271].map((k) => style.get(k)![0])).toEqual([0.36, 0.1, 3]);
    expect(block(r.dxf, 0).find((e) => e.type === 'MTEXT')!.c.get(40)![0]).toBeCloseTo(0.036, 9);
    // 중심선은 용지 3 mm(0.12 in)를 나온다
    expect(centers(r)).toEqual(plus(1, 1, 0.25 + 0.12 * 0.36).sort());
    const note = (n: V, aslant: boolean): string[] => projectNote(save(d, { how: 'view', notes: true }, n), 'view', 1, d.scene.units, aslant).notes.map((x) => x.replace(/[\u2068\u2069]/g, ''));
    expect(note([0, 0, 1], false).slice(1)).toEqual(['중심선 2개와 전체 치수 2개를 넣었습니다.']);
    expect(note([1, -1, 1], true).slice(1)).toEqual(['전체 치수 2개를 넣었습니다. 이 방향에서 그을 중심선은 없습니다.', '그림의 가로·세로가 축과 나란하지 않아 전체 치수는 부품이 아니라 이 그림의 크기입니다.']);
  });

  it('고르지 않으면 562차가 만들던 글과 바이트까지 같다', () => {
    const w = part((q) => [extrude(q, [rect(0, 0, 40, 30), rev(disc(12, 10, 4))], 0, 5), extrude(q, [rect(5, 20, 25, 28)], 5, 17)]);
    const d = load(w);
    // 562차 코드(병합 커밋의 projectdxf.ts · project.ts · dxf.ts)로 만든 글의 SHA-256
    expect((['view', 'third', 'first'] as const).map((how) => createHash('sha256').update(save(d, { how }).raw).digest('hex').slice(0, 16))).toEqual(OLD);
    const off = save(d, { how: 'third' });
    expect([off.notes, off.dxf.dims.length, off.dxf.layers]).toEqual([undefined, 0, ['0', 'VISIBLE', 'TANGENT', 'HIDDEN']]);
    // 넣은 파일에서 그 두 층을 빼면 도형은 562차의 것을 옮긴 것이다
    const on = save(d, { how: 'third', notes: true });
    const shapes = (x: Dxf): string[] => {
      const list = x.entities.filter(shape);
      const o = [0, 1].map((k) => Math.min(...list.flatMap((e) => e.at.map((p) => p[k]!))));
      return list.map((e) => `${e.layer} ${e.type} ${e.at.map((p) => p.map((v, k) => (v - o[k]!).toFixed(6)).join()).join(' ')}`);
    };
    expect(shapes(on.dxf)).toEqual(shapes(off.dxf));
    expect(on.size).toEqual(off.size);
  });
});
const OLD = ['2f52e4cb17424319', 'ca0b03067256258b', '471b667b60a37877'];

describe('563차 단면도', () => {
  const cut = (w: StepText, normal: readonly number[], offset: number, notes = false) => save(load(w), { how: 'section', notes, plane: { normal, offset } });
  const say = (r: { dxf: Dxf }, layer: string): string[] => {
    const all = r.dxf.entities.filter(shape).flatMap((e) => e.at);
    const o = [0, 1].map((k) => Math.min(...all.map((p) => p[k]!)));
    return r.dxf.entities.filter((e) => e.layer === layer).map((e) => `${e.type} ${[...new Set((e.type === 'CIRCLE' ? [[e.c.get(10)![0]!, e.c.get(20)![0]!]] : e.at).map((p) => p.map((v, k) => round(v - o[k]!)).join()))].sort().join(' ')}${e.type === 'CIRCLE' ? ` ${round(e.c.get(40)![0]!)}` : ''}`).sort();
  };

  it('단이 진 구멍을 가운데서 자르면 자른 윤곽 둘과 그 뒤에 보이는 단만, 숨은 선은 없다', () => {
    const w = part((q) => [extrude(q, [rect(-20, -20, 20, 20), rev(disc(0, 0, 9))], 0, 30, 22, { at: [0, 0], prof: pts([5, 22], [5, 0]) }), extrude(q, [rect(-15, 25, 15, 30)], 0, 40)]);
    const r = cut(w, [0, -1, 0], 0, true);
    expect(say(r, 'SECTION')).toEqual(['LWPOLYLINE 0,0 0,30 11,22 11,30 15,0 15,22', 'LWPOLYLINE 25,0 25,22 29,22 29,30 40,0 40,30'].sort());
    // 뒤의 판(30 × 40)은 상자 위로 나온 데와 구멍 사이로 보이지 않는 데가 갈린다: 구멍 벽이 막아 구멍 안은 단과 테두리뿐. 단의 선에서 자른 윤곽과 겹치는 두 끝(11 ~ 15 · 25 ~ 29)은 빠진다
    expect(say(r, 'VISIBLE')).toEqual(['LINE 15,22 25,22', 'LINE 11,30 29,30', 'LINE 15,0 25,0', 'LINE 35,30 35,40', 'LINE 35,40 5,40', 'LINE 5,30 5,40'].map((x) => x.split(' ')[0] + ' ' + x.split(' ').slice(1).sort().join(' ')).sort());
    expect(r.cut).toMatchObject({ parts: 1, outer: 2, holes: 0, open: 0 });
    expect(r.lines[2]).toBe(0);
    expect(r.notes).toEqual([1, 2]);
    expect(r.dxf.layers).toEqual(['0', 'VISIBLE', 'TANGENT', 'SECTION', 'CENTER', 'DIMENSIONS']);
    expect(layer(r.raw, 'SECTION')).toEqual(['7', 'Continuous', '70']);
    // 같은 평면의 반대쪽에서 보면 뒤의 판이 앞으로 와 잘려 나간다
    expect(say(cut(w, [0, 1, 0], 0), 'VISIBLE')).toHaveLength(3);
  });

  it('잘리지도 보이지도 않는 구멍의 중심선은 긋지 않는다: 숨은 선이 없어 짝이 되는 선 없이 떠 보인다', () => {
    const w = new Moved();
    part((q) => {
      // 자른 구멍(20)과 자른 자리 뒤의 구멍(50), 뒤에 보이는 축(90)
      const list = [extrude(q, [rect(0, 0, 120, 60), rev(disc(20, 30, 5)), rev(disc(50, 45, 5))], 0, 20), extrude(q, [disc(90, 48, 6)], 20, 50)];
      // X를 따라 놓인 막대: 속의 구멍은 테두리가 막대의 옆 모서리에 겹쳐 놓이지만 보이지 않는다. 그 위의 축은 보인다
      w.m = [[0, 0, 1], [1, 0, 0], [0, 1, 0]];
      list.push(extrude(q, [rect(70, 60, 90, 80), rev(disc(80, 70, 5))], 10, 60), extrude(q, [disc(80, 100, 6)], 10, 60));
      // 보는 방향을 따라 뚫은 구멍: 뒤에서 판 막힌 것(160)은 보이지 않고, 꿰뚫은 것(220)은 보인다
      w.m = [[1, 0, 0], [0, 0, 1], [0, -1, 0]];
      list.push(extrude(q, [rect(140, -40, 180, 0), rev(disc(160, -20, 6))], 40, 70, 50), extrude(q, [rect(200, -40, 240, 0), rev(disc(220, -20, 6))], 40, 70));
      return list;
    }, w);
    const r = cut(w, [0, -1, 0], -30, true);
    expect(centers(r)).toEqual([upright(20, -1.71, 21.71), upright(90, 18.29, 51.71), level(100, 8.29, 61.71), ...plus(220, 20, 7.71)].sort());
    // 자르지 않은 그림에는 숨은 선이 있어 모두 긋는다
    expect(centers(save(load(w), { how: 'view', notes: true })).length).toBe(9);
  });

  it('평면이 단의 밑면에 꼭 놓이면 그 위는 잘려 나가고, 윗면에 꼭 놓이면 그 면이 자른 자리다', () => {
    const tee = part((q) => [revolve(q, pts([0, 0], [5, 0], [5, 20], [12, 20], [12, 26], [0, 26])), extrude(q, [rect(6, -3, 30, 3)], 0, 4)]);
    const under = cut(tee, [0, 0, 1], 20);
    expect(say(under, 'SECTION')).toEqual(['CIRCLE 5,5 5']);
    expect(say(under, 'VISIBLE')).toHaveLength(4);
    const lid = cut(tee, [0, 0, 1], 26);
    expect(say(lid, 'SECTION')).toEqual(['CIRCLE 12,12 12']);
    // 판은 갓 밖으로 나온 데만
    expect(say(lid, 'VISIBLE').filter((x) => x.startsWith('LINE'))).toHaveLength(3);
  });

  it('단면이 지나는 부품이 없으면 만들지 않고, 알림은 자른 윤곽과 뒤에 보이는 선을 센다', () => {
    const w = part((q) => [extrude(q, [rect(0, 0, 60, 40), rev(disc(15, 15, 6))], 0, 12)]);
    const none = cut(w, [0, 0, 1], 40);
    expect(none.text).toBeNull();
    expect(projectNote(none, 'section', 1, 'mm')).toEqual({ notes: ['단면이 지나는 보이는 부품이 없습니다. 단면 위치나 보이는 부품을 바꾼 뒤 다시 누르십시오.'] });
    const r = cut(w, [0, 0, 1], 6);
    expect(r.raw).toMatch(/^999\r\nOpenCAD STEP projection: section view\r\n/);
    const { notes, tail } = projectNote(r, 'section', 3, 'mm');
    expect([tail, ...notes.map((x) => x.replace(/[\u2068\u2069]/g, ''))]).toEqual(['-section-view.dxf', '단면도를 DXF로 저장했습니다: 자른 부품 1개 · 자른 윤곽 1개 · 구멍 1개 · 뒤에 보이는 선 0개 · 크기 60 × 40 mm.']);
  });
});
