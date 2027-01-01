/**
 * 615차: 칠할 넓이와 가릴 데의 셈(carve.ts · coat.ts · coatseek.ts · coatask.ts) — 답을 손으로 아는 합성 조립에서 닿은 넓이 · 막힌 넓이 · 마개와 테이프 · 칠한 뒤의 틈. 무작위 견줌은 .runtime/r615/coatrand.ts
 */
import { describe, expect, it } from 'vitest';
import { FLAT, carve, type Hem } from '../src/app/carve';
import { type CoatAsk, type CoatResult, type CoatShape, findCoat } from '../src/app/coat';
import { after, coatAsk, coatRows, coatTable, type CoatUse, maskRows, noEdits, paintNeed, plainRows, plugRows, sideOf, START, total } from '../src/app/coatask';
import { seekCoat } from '../src/app/coatseek';
import type { load } from './centercheck';
import { bolt, Kit, plate, rod, round, through, tube } from './fitcheck';
import { extrude, pts, rect, rev, slot } from './solids';

const { PI } = Math;
type D = ReturnType<typeof load>;
const ask = (d: D, gap = 0.05): CoatAsk => coatAsk(d, () => true, gap).ask;
/** 바디마다 [닿은 넓이, 막힌 넓이] */
const sums = (r: CoatResult): [number, number][] => r.bodies.map((b) => [b.faces.reduce((n, f) => n + f.covers.reduce((m, c) => m + c.area, 0), 0), b.faces.reduce((n, f) => n + f.shut, 0)]);
const near = (got: readonly (readonly number[])[], want: readonly (readonly number[])[]): string[] => want.flatMap((w, i) => w.flatMap((v, k) => (Math.abs(got[i]![k]! - v) <= 0.02 + 1e-3 * v ? [] : [`${i}/${k}: ${got[i]![k]} ≠ ${v}`])));
const kindsOf = (names: readonly string[], ids: readonly string[]): Parameters<typeof coatTable>[3] => {
  const out = new Map<string, string[]>();
  names.forEach((n, i) => out.set(n, [...(out.get(n) ?? []), ids[i]!]));
  return [...out].map(([name, l], i) => ({ no: i + 1, name, id: '', places: l.map((id) => ({ ids: [id] })) })) as never;
};

describe('615차 칠할 넓이와 가릴 데의 셈', () => {
  it('면 나누기: 한 변을 나눠 가진 둘과 겹친 둘의 넓이 · 둘레 · 남은 조각', () => {
    const box = (x0: number, y0: number, x1: number, y1: number, layer: number): Hem[] => ([[x0, y0], [x1, y0], [x1, y1], [x0, y1]] as [number, number][]).map((a, i, l) => ({ a, b: l[(i + 1) % 4]!, layer }));
    const c = carve([...box(0, 0, 10, 10, 0), ...box(2, 0, 4, 10, 1), ...box(4, 3, 7, 6, 2), ...box(6, 5, 20, 20, 2)], 2, FLAT, 1e-6);
    // 2의 두 네모가 겹친 1 × 1은 홀짝이라 빠진다: 앱은 한 부품의 테두리만 한 번호로 묶어 이런 겹침이 없다
    expect([c.area.map((v) => Number(v.toFixed(6))), c.pieces.find((p) => p.state === 1)!.edge.toFixed(4)]).toEqual([[100 - 20 - 27, 20, 9 + 20 - 2], '24.0000']);
    expect(c.pieces.filter((p) => !p.state && p.area > 1e-6).map((p) => Number(p.area.toFixed(6))).sort((a, b) => a - b)).toEqual([1, 8, 20, 24]);
    // 물결로 만나는 두 변: 줄 안에서 엇갈리는 자리에서 한 번 더 자른다
    const x = carve([...box(0, 0, 4, 4, 0), { a: [0, 0], b: [4, 4], layer: 1 }, { a: [0, 4], b: [4, 0], layer: 1 }], 1, FLAT, 1e-6);
    expect(x.area.map((v) => Number(v.toFixed(6)))).toEqual([8, 8]);
  });

  it('616차: 구멍이 많은 면은 가로띠로 나눠, 구멍이 네 배면 사다리꼴도 네 배쯤이다. 넓이 · 둘레 · 이어진 조각은 표와 같다', () => {
    /** 간격 10의 격자마다 네모 구멍(반 폭 2)과 그것을 두른 덮개(반 폭 3) */
    const grid = (n: number): { cells: number; rows: number; area: number[]; free: number; edge: number } => {
      const box = (x: number, y: number, r: number, layer: number): Hem[] => ([[x - r, y - r], [x + r, y - r], [x + r, y + r], [x - r, y + r]] as [number, number][]).map((a, i, l) => ({ a, b: l[(i + 1) % 4]!, layer }));
      const at = Array.from({ length: n * n }, (_, i): [number, number] => [(i % n) * 10 + 5 + (i / n) * 0.1, Math.floor(i / n) * 10 + 5]);
      const size = 10 * n + 10;
      const c = carve([...box(size / 2, size / 2, size / 2, 0), ...at.flatMap(([x, y], i) => [...box(x, y, 2, 0), ...box(x, y, 3, i + 1)])], n * n, FLAT, 1e-6);
      const free = c.pieces.filter((p) => !p.state);
      return { cells: c.cells.length, rows: c.rows.length, area: [...new Set(c.area.slice(1).map((v) => Number(v.toFixed(6))))], free: free.length, edge: Number(free[0]!.edge.toFixed(4)) };
    };
    const [few, many] = [grid(6), grid(12)];
    expect([few.area, few.free, few.edge, many.area, many.free, many.edge]).toEqual([[20], 1, 4 * 70 + 36 * 24, [20], 1, 4 * 130 + 144 * 24]);
    expect([many.rows > few.rows, many.cells / few.cells < 5]).toEqual([true, true]);
  });

  it('닿은 만큼만: 걸친 블록, 구멍 위, 끼운 핀, 골지름으로 그린 나사 구멍의 볼트, 접시머리, 파고든 블록, 뜬 것', () => {
    const top = (at: [number, number, number], size: [number, number, number] = [30, 30, 10]): Kit => new Kit().add('판', plate([100, 60, 20], [10, 5, through(4, 20)])).add('블록', plate(size), at);
    expect(near(sums(findCoat(ask(top([50, 0, 20]).load()))), [[450, 0], [450, 0]])).toEqual([]);
    expect(near(sums(findCoat(ask(top([10, 5, 20]).load()))), [[900 - 16 * PI, 0], [900 - 16 * PI, 0]])).toEqual([]);
    expect(near(sums(findCoat(ask(top([-20, 0, 20.5]).load()))), [[0, 0], [0, 0]])).toEqual([]);
    expect(near(sums(findCoat(ask(top([-20, 0, 20.03]).load()))), [[900, 0], [900, 0]])).toEqual([]);
    expect(near(sums(findCoat(ask(top([-20, 0, 18]).load()))), [[900, 0], [900 + 240, 0]])).toEqual([]);
    expect(near(sums(findCoat(ask(new Kit().add('판', plate([100, 60, 20], [0, 0, through(8, 20)])).add('핀', rod(8, 40), [0, 0, -5]).load()))), [[320 * PI, 0], [320 * PI, 0]])).toEqual([]);
    const sink = [8 * PI * 16 + PI * 12 * 4 * Math.SQRT2, 0];
    expect(near(sums(findCoat(ask(new Kit().add('판', plate([100, 60, 20], [0, 0, [{ p: [8, 20] }, { p: [4, 16] }, { p: [4, 0] }]])).add('나사', round([0, 0], [4, 0], [4, 16], [8, 20], [0, 20])).load()))), [sink, sink])).toEqual([]);
  });

  it('624차: 모서리가 원기둥에 살짝 파고든 블록 — 벽의 닿은 넓이는 그 호의 길이 × 높이다(칸의 가운데만 보아 절반쯤 크게 나오던 것)', () => {
    const want = (r: number, a: number, b: number, h: number): number => (Math.acos(a / (r + 0.05)) - Math.asin(b / (r + 0.05))) * r * h;
    const off = ([[20, 18, 6, 7], [20, 14, 2, 17], [6, 5.1, 1.5, 7]] as const).map(([r, a, b, h]) => {
      const got = sums(findCoat(ask(new Kit().add('봉', rod(r, 20)).add('블록', plate([3 * r, 3 * r, h]), [a + 1.5 * r, b + 1.5 * r, 1.3]).load())))[0]![0];
      return Math.abs(got / want(r, a, b, h) - 1);
    });
    expect(off.map((v) => v < 0.02)).toEqual([true, true, true]);
  });

  it('두 발로 선 받침은 닿는 데가 둘이고, 장공에 끼운 핀은 함께 지나는 길이만 감싸고 장공의 벽은 평평한 데까지 가린다(616차). 같은 부품의 나사 구멍은 볼트가 없는 것도 나사다', () => {
    const table = (k: Kit, how: CoatUse['how'] = 'each'): ReturnType<typeof coatTable> => {
      const { ask: q, ids } = coatAsk(k.load(), () => true, 0.05);
      return coatTable(seekCoat(q, findCoat(q)), q, ids, kindsOf(k.names, ids), (id) => id, { ...START, how }, noEdits());
    };
    const feet = table(new Kit().add('판', plate([100, 60, 20])).add('받침', (w) => extrude(w, [pts([-30, 0], [-15, 0], [-15, 10], [15, 10], [15, 0], [30, 0], [30, 25], [-30, 25])], 0, 40), [0, 20, 20], [0, -1, 0], [1, 0, 0]));
    expect(feet.masks.map((m) => [m.why, m.seat, Math.round(m.area * 100) / 100, Math.round(m.edge! * 100) / 100]).sort()).toEqual([['touch', 0, 600, 110], ['touch', 0, 600, 110], ['touch', 1, 600, 110], ['touch', 1, 600, 110]]);
    const slotted = table(new Kit().add('판', (w) => extrude(w, [rect(-40, -30, 40, 30), rev(slot(20, 6))], 0, 15)).add('핀', rod(5.95, 30), [4, 0, 0]));
    // 같은 토막 셋 가운데 하나에만 볼트가 물렸어도 셋의 구멍이 모두 나사다. 조립한 뒤에는 빈 둘만 마개로 막는다
    const three = (): Kit => {
      const k = new Kit();
      const block = k.part('토막', plate([40, 40, 20], [0, 0, through(4.25, 20)]));
      for (const x of [0, 100, 200]) k.put(block, [x, 0, 0]);
      return k.add('볼트', bolt(5, 20, 8, 6));
    };
    expect([table(three()), table(three(), 'built')].map((t) => [t.plain.length, t.masks.filter((m) => m.why === 'thread').length])).toEqual([[0, 3], [0, 2]]);
    // 벽 = 깊이 15 × (곧은 데 20 둘 + Ø12의 둘레), 둘레 = 위아래 테두리. 핀이 둘이어도 장공은 하나다
    const wall = 40 + 12 * PI;
    expect([slotted.slots, slotted.masks.map((m) => [m.why, Math.round(m.area), Math.round(m.edge!), m.long ?? null])]).toEqual([0, [['slot', Math.round(15 * wall), Math.round(2 * wall), 32], ['shaft', Math.round(PI * 11.9 * 15), Math.round(2 * PI * 11.9), null]]]);
    const two = table(new Kit().add('판', (w) => extrude(w, [rect(-40, -30, 40, 30), rev(slot(20, 6))], 0, 15)).add('핀', rod(5.95, 30), [-8, 0, 0]).add('핀', rod(5.95, 30), [8, 0, 0]));
    expect([two.masks.filter((m) => m.why === 'slot').length, two.masks.filter((m) => m.why === 'shaft').length, two.gaps.map((g) => g.sides)]).toEqual([1, 2, [0, 0]]);
  });

  it('막힌 데: 덮은 관의 속과 핀 아래는 바깥과 이어지지 않고, 작은 구멍이 하나 나면 이어진다', () => {
    const pipe = (hole: boolean): Kit => new Kit().add('관', tube(18, 20, 50)).add('아래', plate([60, 60, 5], ...(hole ? [[5, 0, through(1.5, 5)] as never] : [])), [0, 0, -5]).add('위', plate([60, 60, 5]), [0, 0, 50]);
    const [shut, open] = [findCoat(ask(pipe(false).load())), findCoat(ask(pipe(true).load()))];
    expect([near(sums(shut), [[152 * PI, 1800 * PI], [76 * PI, 324 * PI], [76 * PI, 324 * PI]]), shut.rooms]).toEqual([[], 1]);
    expect([near(sums(open), [[152 * PI, 0], [76 * PI, 0], [76 * PI, 0]]), open.rooms]).toEqual([[], 0]);
    const pin = findCoat(ask(new Kit().add('판', plate([100, 60, 20], [0, 0, [{ p: [8, 20] }, { p: [8, 5] }, { p: [0, 5] }]])).add('핀', rod(8, 40), [0, 0, 8]).load()));
    expect(near(sums(pin), [[192 * PI, 112 * PI], [192 * PI, 64 * PI]])).toEqual([]);
  });

  describe('가릴 데의 목록', () => {
    // 판 하나(모따기 없는 나사 구멍 둘, 핀 구멍 둘, 막힌 밋밋한 구멍 하나)에 덮개를 볼트로 달고 핀 둘을 꽂은 것. 덮개의 구멍은 지나는 구멍
    const k = new Kit().add('판', plate([120, 60, 20], [-40, 0, through(4.25, 20)], [-15, 0, through(4.25, 20)], [15, 0, through(5, 20)], [45, 0, through(5, 20)], [30, 20, [{ p: [3.4, 20] }, { p: [3.4, 5] }, { p: [0, 5] }]]));
    k.add('덮개', plate([50, 40, 6], [-12.5, 0, through(5.5, 6)], [12.5, 0, through(5.5, 6)]), [-27.5, 0, 20]);
    for (const x of [-40, -15]) k.add('볼트', bolt(5, 24, 8, 6), [x, 0, 2]);
    for (const x of [15, 45]) k.add('핀', rod(4.99, 30), [x, 0, 0]);
    const d = k.load();
    const { ask: q, ids } = coatAsk(d, () => true, 0.05);
    const found = seekCoat(q, findCoat(q));
    const rows = kindsOf(k.names, ids);
    const make = (u: Partial<CoatUse> = {}, edits = noEdits()): ReturnType<typeof coatTable> => coatTable(found, q, ids, rows, (id) => id, { ...START, ...u }, edits);
    const list = (t: ReturnType<typeof coatTable>): string[] => maskRows(t, sideOf(t, rows, (id) => id)).map((x) => `${x.no} ${x.why} ${x.name} ${x.d === null ? '' : `Ø${Number(x.d.toFixed(3))}×${Number(x.deep!.toFixed(3))}${x.through ? ' 관통' : ''}`} ${x.area.toFixed(0)} ×${x.list.length}`.replace(/ +/g, ' '));

    it('조립하기 앞: 나사 구멍과 핀 구멍은 마개로, 핀은 끼운 길이만, 닿는 면은 두 부품에서 저마다. 볼트는 칠하지 않는 것으로 둔다', () => {
      const t = make();
      const touch = 2000 - 2 * PI * 5.5 ** 2;
      expect(list(t)).toEqual([
        `1 thread 판 Ø8.5×20 관통 ${(170 * PI).toFixed(0)} ×2`, `2 fit 판 Ø10×20 관통 ${(200 * PI).toFixed(0)} ×2`, `3 shaft 핀 Ø9.98×20 ${(9.98 * PI * 20).toFixed(0)} ×2`,
        `4 touch 판 ${touch.toFixed(0)} ×1`, `5 touch 덮개 ${touch.toFixed(0)} ×1`, `6 touch 덮개 ${(PI * (64 - 30.25)).toFixed(0)} ×2`,
      ]);
      expect(plugRows(maskRows(t, sideOf(t, rows, (id) => id))).map((p) => [p.d, p.count])).toEqual([[8.5, 2], [10, 2]]);
      const s = total(t);
      // 볼트를 뺀 겉넓이와 같다
      const own = q.seats.reduce((n, x, i) => n + (k.names[i] === '볼트' ? 0 : [...q.shapes[x.shape]!.areas as Float64Array].reduce((a, v) => a + v, 0)), 0);
      expect([Math.abs(s.area - own) < 1e-6 * own, s.block]).toEqual([true, 0]);
      expect(coatRows(t, rows, (id) => id).map((r) => [r.name, r.count, r.none])).toEqual([['판', 1, false], ['덮개', 1, false], ['볼트', 2, true], ['핀', 2, false]]);
      // 막힌 밋밋한 구멍은 M8의 밑구멍 지름이다: 나사라 하지 않고 묻는다. 볼트가 지나는 덮개의 구멍은 묻지 않는다
      const plain = plainRows(t, sideOf(t, rows, (id) => id), false);
      expect(plain.map((x) => [x.name, x.d, x.deep, x.through, x.tap])).toEqual([['판', 6.8, 15, false, 'M8×1.25']]);
      expect([t.deep.n, Math.round(t.deep.area)]).toEqual([1, Math.round(6.8 * PI * 15 + 3.4 ** 2 * PI)]);
    });

    it('나사로 정한 구멍과 끈 자리, 고른 면, 칠한 뒤의 틈이 그대로 셈에 든다', () => {
      const edits = noEdits();
      const before = make();
      edits.tapped.add(before.plain[0]!.key);
      edits.off.add(before.masks.find((m) => m.why === 'shaft')!.key);
      const top = found.coat.bodies[1]!.faces.findIndex((x) => x.area > 1700 && !x.covers.some((c) => c.other === 0));
      edits.faces.set(`s${q.seats[1]!.shape}/${found.coat.bodies[1]!.faces[top]!.fs[0]}`, 'mask');
      const t = make({ thick: 60, loss: 20, solid: 50 }, edits);
      expect([t.plain.length, t.masks.find((m) => m.told && m.why === 'thread')!.d, t.masks.filter((m) => m.why === 'pick').map((m) => Math.round(m.area))]).toEqual([0, 6.8, [Math.round(2000 - 2 * PI * 5.5 ** 2)]]);
      // 핀 하나는 칠하고 구멍은 가렸다: 0.02 − 2 × 0.06. 둘 다 칠하면 0.02 − 4 × 0.06
      expect(t.gaps.map((g) => [g.sides, Number(after(g, 60).toFixed(3)), Number(after(g, 60, 2).toFixed(3))]).sort()).toEqual([[0, 0.02, -0.22], [1, -0.1, -0.22]]);
      const need = paintNeed(1e6, t.use)!;
      expect([need.dry, need.wet]).toEqual([75000, 150000]);
      expect(paintNeed(1e6, START)).toBeNull();
    });

    it('조립한 뒤: 닿은 데와 볼트로 막힌 틈은 칠이 들어가지 않는 넓이이고, 끼운 구멍에는 마개를 적지 않는다', () => {
      const t = make({ how: 'built' });
      const s = total(t);
      const shut = found.coat.bodies.reduce((n, b) => n + b.faces.reduce((m, f) => m + f.shut + f.covers.reduce((a, c) => a + c.area, 0), 0), 0);
      expect([list(t), Math.abs(s.block - shut) < 1e-6, s.mask, coatRows(t, rows, (id) => id).some((r) => r.none), t.gaps]).toEqual([[], true, 0, false, []]);
      const edits = noEdits();
      for (const [i, id] of ids.entries()) if (k.names[i] === '핀') edits.parts.set(id, false);
      const off = make({ how: 'built' }, edits);
      // 칠하지 않을 부품은 밖으로 나온 만큼을 모두 덮는다: 윗면과 아랫면, 구멍 밖의 옆
      const out = 2 * PI * 4.99 ** 2 + 9.98 * PI * 10;
      expect(list(off)).toEqual([`1 part 핀 ${out.toFixed(0)} ×2`]);
    });
  });

  it('둘로 나눠 적은 윗면도 하나의 닿는 면이고, 거울로 놓아도 같다', () => {
    const q = ask(new Kit().add('판', plate([100, 60, 20])).add('블록', plate([30, 30, 10]), [10, 5, 20]).load());
    const s = q.shapes[0] as { -readonly [K in keyof CoatShape]: CoatShape[K] };
    const f = [...s.kinds].findIndex((_, i) => s.areas![i] === 6000 && s.params[i * 8 + 4]! * s.params[i * 8 + 7]! !== 0);
    const twice = (l: ArrayLike<number>, by = 1): number[] => [...Array.from(l).slice(0, (f + 1) * by), ...Array.from(l).slice(f * by)];
    const mid = Math.floor((s.triStart[f]! + s.triStart[f + 1]!) / 2);
    s.triStart = Uint32Array.from([...s.triStart.slice(0, f + 1), mid, ...s.triStart.slice(f + 1)]);
    s.kinds = Uint8Array.from(twice(s.kinds));
    if (s.like) s.like = Uint8Array.from(twice(s.like));
    s.params = Float64Array.from(twice(s.params, 8));
    s.areas = Float64Array.from(twice(s.areas!), (v, i) => (i === f || i === f + 1 ? NaN : v));
    for (const seat of q.seats) seat.matrix = (seat.matrix ?? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]).map((v, i) => (i % 4 ? v : 0 - v));
    const r = findCoat(q);
    const covers = r.bodies.map((b) => b.faces.flatMap((x) => x.covers.map((c) => [Math.round(c.area * 1e3) / 1e3, Math.round(c.edge * 1e3) / 1e3])));
    expect([covers, r.bodies[0]!.faces.length]).toEqual([[[[900, 120]], [[900, 120]]], 6]);
  });
});
