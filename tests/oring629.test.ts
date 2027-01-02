/**
 * 629차: O링 자리의 찾기(src/app/gland.ts) · 셈(oring.ts) · 말(oringask.ts)을 손으로 답을 아는 것으로만 본다(실제 CAD 파일 아님). 무작위의 견줌은 저장소 밖의 자(r629/oringrand)가 한다
 */
import { describe, expect, it } from 'vitest';
import { findGlands, type Gland } from '../src/app/gland';
import type { Talk } from '../src/app/hoseask';
import { nominalOf, type Seat, thinned, worstOf } from '../src/app/oring';
import { freshGood, freshSet, glandAsk, glandRows, judge, type OGood, type ORow, type OSet, saidText, seatOf } from '../src/app/oringask';
import { Kit, round } from './fitcheck';
import { pts, revolve, type Seg } from './solids';

const near = (a: number, b: number, by: number): boolean => Math.abs(a - b) <= by;
const plain: Talk = { up: (v) => v.toFixed(3), down: (v) => v.toFixed(3), near: (v) => v.toFixed(3), n: (v) => v, nearNum: (v) => v, upNum: (v) => v, downNum: (v) => v, unit: 'mm' };
/** 안지름 id · 굵기 cs인 O링 */
const ring = (id: number, cs: number): Seg[] => [{ p: [id / 2 + cs, 0], arc: [(id + cs) / 2, 0, true] }, { p: [id / 2, 0], arc: [(id + cs) / 2, 0, true] }];
const seat = (more: Partial<Seat> = {}): Seat => ({ kind: 'shaft', floor: 25, mate: 30, land: 29.9, width: 4, draft: 0, cut: 0, id: 25, cs: 3.1, backs: { wide: 0, volume: 0 }, off: 0, ...more });

describe('629차 O링의 눌린 몫', () => {
  it('홈의 깊이는 지름의 차의 반이다: 25와 30 사이는 2.5이고 굵기 3.1은 0.6만큼 눌린다. 채운 몫은 고리와 홈의 부피로', () => {
    const x = nominalOf(seat());
    const area = Math.PI * 1.55 ** 2 * Math.PI * 28.1;
    expect([x.mid.deep, near(x.mid.squeeze, 0.6 / 3.1, 1e-12), x.stretch, near(x.fill, area / (Math.PI * (15 ** 2 - 12.5 ** 2) * 4), 1e-12), near(x.gapSide, 0.1, 1e-12)]).toEqual([2.5, true, 0, true, true]);
  });

  it('늘어난 O링은 부피가 그대로라 가늘어진다: 굵기 2.55는 깊이 2.5보다 굵지만 안지름 22를 25에 끼우면 2.413이 되어 눌리지 않는다', () => {
    const thin = thinned(22, 2.55, 25);
    const x = nominalOf(seat({ id: 22, cs: 2.55 }));
    expect([near(thin * thin * (25 + thin), 2.55 ** 2 * 24.55, 1e-9), near(thin, 2.4132, 1e-4), x.mid.squeeze < 0, thinned(26, 2.55, 25)]).toEqual([true, true, true, 2.55]);
  });

  it('구멍에 판 홈에서 늘어난 몫은 바닥이 아니라 축에서 재고, 한쪽으로 쏠리면 반대쪽의 홈은 옆의 틈만큼 깊어진다', () => {
    const x = nominalOf(seat({ kind: 'bore', floor: 30, mate: 25, land: 25.4, id: 24, cs: 2.6 }));
    const thin = thinned(24, 2.6, 25);
    expect([near(x.stretch, 1 / 24, 1e-12), near(x.mid.squeeze, 1 - 2.5 / thin, 1e-12), near(x.slip.loose.squeeze, 1 - 2.7 / thin, 1e-12), x.slip.loose.squeeze < 0, near(x.slip.tight.squeeze, 1 - 2.3 / thin, 1e-12)]).toEqual([true, true, true, true, true]);
  });

  it('가장 나쁜 때는 여섯 한계가 모두 있을 때만 내고, 가장 덜 눌리는 때는 얕은 쪽이 아니라 깊은 홈 · 가는 고리다', () => {
    const limits = { floor: [24.95, 25], mate: [30, 30.05], land: [29.86, 29.9], width: [4, 4.2], id: [24.8, 25.2], cs: [3.02, 3.18] } as const;
    const x = worstOf(seat(), limits)!;
    const { land: _, ...lack } = limits;
    expect([near(x.least.mid.squeeze, 1 - 2.55 / thinned(24.8, 3.02, 24.95), 1e-12), near(x.least.slip.squeeze, 1 - (2.55 + 0.095) / thinned(24.8, 3.02, 24.95), 1e-12), near(x.most.mid.squeeze, 1 - 2.5 / 3.18, 1e-12), near(x.gapSide, 0.19, 1e-12), worstOf(seat(), lack)]).toEqual([true, true, true, true, null]);
  });
});

describe('629차 O링 자리 찾기와 판정', () => {
  /** 축 하나에 O링 자리 · O링이 없는 홈 · 모서리가 둥근 홈, 통에 구멍 쪽 홈, 통 밖의 멈춤 링 홈, 뚜껑의 평면에 판 고리 홈 */
  const kit = new Kit();
  const e = 0.4;
  kit.add('Shaft', (w) => revolve(w, [...pts([0, 0], [14.95, 0], [14.95, 10], [12.5, 10], [12.5, 14], [14.95, 14], [14.95, 20], [13, 20], [13, 23], [14.95, 23], [14.95, 30]), { p: [12.5 + e, 30], arc: [12.5 + e, 30 + e, false] }, { p: [12.5, 30 + e] }, { p: [12.5, 34 - e], arc: [12.5 + e, 34 - e, false] }, ...pts([12.5 + e, 34], [14.95, 34], [14.95, 70], [14, 70], [14, 71.5], [14.95, 71.5], [14.95, 80], [0, 80])]));
  kit.add('Housing', round([15, 0], [25, 0], [25, 60], [15, 60], [15, 44], [17.5, 44], [17.5, 40], [15, 40]));
  for (const [name, z, id] of [['Ring A', 12, 24], ['Ring B', 32, 25], ['Ring C', 42, 29]] as const) kit.add(name, (w) => revolve(w, ring(id, 3)), [0, 0, z]);
  kit.add('Lid', round([0, 0], [60, 0], [60, 9], [54, 9], [54, 7], [50, 7], [50, 9], [0, 9]), [0, 0, 100]).add('Face ring', (w) => revolve(w, ring(101, 2.6)), [0, 0, 108.3]);
  const d = kit.load();
  const { ask, ids } = glandAsk(d, () => true, 1);
  const got = findGlands(ask.shapes, ask.seats, ask.mm);
  const rows = glandRows(got, ids, { list: [] }, (id) => d.scene.meshes.find((m) => m.id === id)!.name ?? id);
  const at = (z: number): ORow => rows.find((x) => near(x.g.at[2], z, 1e-3))!;
  const ask1 = (x: ORow, set: OSet = freshSet(), good: OGood = freshGood()): ReturnType<typeof judge> => judge(x, set, good, plain, String, 1);

  it('네모난 홈과 맞은편의 지름 · 너비 · 둥글린 모서리를 면의 식에서 읽고, O링이 없는 홈은 O링 자리라고 하지 않는다', () => {
    const say = (g: Gland): string => [g.kind, g.floor, g.mate, ...g.lands, g.width, g.round.toFixed(2), g.ring ? `${g.ring.id.toFixed(3)}×${g.ring.cs.toFixed(3)}` : '없음'].join(' ');
    const list = [...got.list].sort((p, q) => p.at[2] - q.at[2]);
    expect(list.map(say)).toEqual(['shaft 25 30 29.9 29.9 4 0.00 24.000×3.000', 'shaft 26 30 29.9 29.9 3 0.00 없음', 'shaft 25 30 29.9 29.9 4 0.40 25.000×3.000', 'bore 35 29.9 30 30 4 0.00 29.000×3.000'].map((s) => expect.stringContaining(s)));
    // 둥글린 모서리 하나가 차지한 부피: 2π(r·ρ²(1 − π/4) + ρ³(5/6 − π/4))
    const cut = 2 * 2 * Math.PI * (12.5 * e * e * (1 - Math.PI / 4) + e ** 3 * (5 / 6 - Math.PI / 4));
    expect([near(list[2]!.cut, cut, 1e-3 * cut), got.skips, got.lost.map((x) => [ids.indexOf(ids[x.seat]!), x.why])]).toEqual([true, { bare: 1 }, [[6, 'groove']]]);
  });

  it('비운 것이 있으면 괜찮다고 하지 않는다: 공차 · 범위 · O링의 크기 · 홈을 베껴 그린 안지름', () => {
    const [a, b, bare] = [at(12), at(32), at(21.5)];
    const whole: OSet = { ...freshSet(), tol: Object.fromEntries(['floor', 'mate', 'land', 'width', 'id', 'cs'].map((q) => [q, { low: '-0.01', high: '0.01' }])) };
    const good: OGood = { squeeze: [0.05, 0.3], stretch: [null, 0.06], fill: 0.95, gap: null, slip: true };
    const on: OSet = { ...freshSet(), on: true };
    expect([ask1(a)!.state, ask1(a, whole)!.state, ask1(a, freshSet(), good)!.state, ask1(a, whole, good)!.state, ask1(b, whole, good)!.state, ask1(b, { ...whole, id: 24.5 }, good)!.state, ask1(bare), ask1(bare, on), ask1(bare, { ...on, id: 25, cs: 2.4 })!.state]).toEqual(['plain', 'plain', 'plain', 'ok', 'plain', 'ok', null, null, 'plain']);
    expect(ask1(b, whole, good)!.open.map((q) => saidText(q))).toEqual([expect.stringMatching(/^그린 O링의 안지름이 홈의 바닥과 같습니다/)]);
  });

  it('셈만으로 틀림없는 것은 범위가 없어도 말하고, 넣은 범위는 가장 나쁜 때로 견준다', () => {
    const a = at(12);
    const said = (set: Partial<OSet>, good: Partial<OGood> = {}): string[] => ask1(a, { ...freshSet(), ...set }, { ...freshGood(), ...good })!.bad.map((q) => saidText(q));
    const tol = Object.fromEntries(['floor', 'mate', 'land', 'width', 'id', 'cs'].map((q) => [q, { low: '-0.1', high: '0.1' }]));
    // 2.456²·(25 + 2.456) = 2.5²·(24 + 2.5), 4.132²·(25 + 4.132) = 4.2²·(24 + 4.2)
    expect([said({ cs: 2.5, id: 24 }), said({ id: 25, cs: 2.52 }), said({ id: 25, cs: 2.52 }, { slip: false }), said({ tol, id: 25, cs: 2.62 }, { slip: false }), said({ cs: 4.2 }), said({ id: 29.9 })].map((l) => l.map((s) => s.slice(0, 16)))).toEqual([
      ['눌리지 않습니다. 굵기 2.456'], ['한쪽으로 쏠릴 때: 눌리지 않습니다'], [], ['공차로 가장 나쁜 때: 눌리지 않습'], ['O링의 부피가 홈보다 큽니다. 채운', 'O링이 홈의 너비보다 굵습니다. 굵기 4.132'], ['O링의 안지름이 홈 밖 축의 지름'],
    ].map((l) => l.map((s) => s.slice(0, 16))));
    const low = ask1(a, freshSet(), { ...freshGood(), squeeze: [0.145, 0.5], slip: false })!;
    const same = ask1(a, freshSet(), { ...freshGood(), squeeze: [low.seen.mid.squeeze, 0.5], slip: false })!;
    expect([low.seen.mid.squeeze < 0.155, same.bad, ask1(a, freshSet(), { ...freshGood(), squeeze: [0.16, 0.5], slip: false })!.bad.length]).toEqual([true, [], 1]);
  });

  it('기울여 그린 축은 그렇다고 적고, O링이 둘 든 홈은 셈하지 않는다', () => {
    const t = 0.005;
    const z = [Math.sin(t), 0, Math.cos(t)] as [number, number, number];
    const along = (h: number): [number, number, number] => [z[0] * h, 0, z[2] * h];
    const shaft = round([0, 0], [14, 0], [14, 10], [12, 10], [12, 16], [14, 16], [14, 30], [0, 30]);
    const look = (k: Kit): { said: string[]; list: Gland[]; lost: number } => {
      const doc = k.load();
      const q = glandAsk(doc, () => true, 1);
      const r = findGlands(q.ask.shapes, q.ask.seats, 1);
      const x = glandRows(r, q.ids, { list: [] }, (id) => id)[0];
      return { said: (x && ask1(x)?.notes.map((n) => saidText(n))) ?? [], list: r.list, lost: r.lost.length };
    };
    const housing = round([14.3, -5], [20, -5], [20, 40], [14.3, 40]);
    const lean = look(new Kit().add('Shaft', shaft, [0, 0, 0], z, [Math.cos(t), 0, -Math.sin(t)]).add('Housing', housing).add('Ring', (w) => revolve(w, ring(23.5, 2.9)), along(13), z, [Math.cos(t), 0, -Math.sin(t)]));
    const twin = look(new Kit().add('Shaft', shaft).add('Housing', housing).add('Ring', (w) => revolve(w, ring(23.5, 2.6)), [0, 0, 11.5]).add('Ring 2', (w) => revolve(w, ring(23.5, 2.6)), [0, 0, 14.5]));
    expect([lean.said.some((n) => n.startsWith('축과 구멍이 0.286')), near(lean.list[0]!.off, 13 * Math.tan(t), 1e-3), twin.list.map((g) => g.odd), twin.lost]).toEqual([true, true, ['twin'], 0]);
  });

  it('넣은 범위를 지키는 바닥의 지름을 내고, 그 두 끝에서 눌린 몫이 꼭 그 범위의 끝이다', () => {
    const a = at(12);
    const good: OGood = { squeeze: [0.15, 0.25], stretch: [null, null], fill: 0.8, gap: null, slip: false };
    const { floor, width } = ask1(a, freshSet(), good)!.free;
    const { lo, hi } = floor as { lo: number; hi: number };
    const again = (floorD: number): number => nominalOf({ ...seatOf(a, freshSet())!, floor: floorD }).mid.squeeze;
    const fill = nominalOf({ ...seatOf(a, freshSet())!, width: width! }).fill;
    expect([near(again(lo), 0.15, 1e-9), near(again(hi), 0.25, 1e-9), near(fill, 0.8, 1e-9), ask1(a, freshSet(), { ...good, squeeze: [0.15, 0.1501], slip: true })!.free.floor]).toEqual([true, true, true, 'none']);
  });
});
