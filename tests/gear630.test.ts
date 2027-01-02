/**
 * 630차: 기어의 이 읽기(src/app/gearread.ts)와 맞물림(gearmesh.ts) · 말(gearask.ts)을 지은 표에서 손으로 낸 답과 견준다(실제 CAD 파일 아님). 무작위의 견줌은 저장소 밖의 자(r630/gearrand)가 한다
 */
import { describe, expect, it } from 'vitest';
import { fitAsk } from '../src/app/fittable';
import { duoOf, duos, gearTable as rowsOf, judgeMesh, sizesAt } from '../src/app/gearask';
import { findGears, type GearResult } from '../src/app/gearmesh';
import type { HoleShape } from '../src/app/holes';
import type { Talk } from '../src/app/hoseask';
import { saidText } from '../src/app/oringask';
import { Kit } from './fitcheck';
import { gearLoop, gearSolid, type GearSpec, gearTable, reversed, ringOf, stacked } from './gearcheck';

const near = (a: number, b: number, by: number): boolean => Math.abs(a - b) <= by;
const plain: Talk = { up: (v) => v.toFixed(3), down: (v) => v.toFixed(3), near: (v) => v.toFixed(3), n: (v) => v, nearNum: (v) => v, upNum: (v) => v, downNum: (v) => v, unit: 'mm' };
const num = (v: number, p: number): string => String(Number(v.toFixed(p)));
/** 모듈 2 · 압력각 20°. 잇수 20과 31의 표준 축 사이는 51 */
const small: GearSpec = { n: 20, m: 2, a: 20, fil: 0.3, thin: 0.1, k: 8 };
const big: GearSpec = { n: 31, m: 2, a: 20, fil: 0.3, thin: 0.1, k: 8 };
const look = (k: Kit, change?: (s: HoleShape) => void): GearResult => {
  const { ask } = fitAsk(k.load(), () => true);
  change?.(ask.shapes[0]!);
  return findGears(ask.shapes, ask.seats, 1);
};
const one = (g: GearSpec, wide = 6): GearResult => look(new Kit().add('G', gearSolid(g, wide, { turn: 0.4 }), [7, -3, 2]));
const pair = (p: GearSpec, q: GearSpec, a: number, turn = Math.PI + Math.PI / q.n): GearResult => look(new Kit().add('P', gearSolid(p, 8)).add('Q', gearSolid(q, 6), [a, 0, 1], [0, 0, 1], [Math.cos(turn), Math.sin(turn), 0]));
const said = (r: GearResult): ReturnType<typeof judgeMesh> => judgeMesh({ p: r.gears[r.pairs[0]!.p]!, q: r.gears[r.pairs[0]!.q]!, m: r.pairs[0]! }, plain, num);

describe('630차 기어의 이 읽기', () => {
  it('전위한 기어의 기초원 · 이끝 · 이뿌리 · 전위 계수를 표와 같게 읽고, 모듈은 이끝원이 아니라 기초원의 짝으로 보인다', () => {
    const g: GearSpec = { n: 17, m: 2.5, a: 20, x: 0.35, fil: 0.25, k: 10 };
    const got = one(g).gears[0]!;
    const t = gearTable(g);
    const list = duos((2 * got.rb) / got.n, 2e-5);
    const at = sizesAt(got, { angle: 20, m: 2.5 });
    expect([got.n, got.have.length, near(got.rb, t.rb, 2e-3), near(got.ra, t.ra, 1e-4), near(got.rf, t.rf, 1e-4), near(got.wide, 6, 1e-4), near(at.x, 0.35, 1e-3), near(at.add, 1.35, 1e-4), near(at.ded, 0.9, 1e-4)]).toEqual([17, 17, true, true, true, true, true, true, true]);
    // 이끝원을 (잇수 + 2)로 나누면 2.592가 나온다
    expect([list[0], near((2 * got.ra) / 19, 2.592, 1e-3), duoOf((2 * got.rb) / got.n, { by: 'module', v: 2.3 })]).toEqual([{ angle: 20, m: 2.5, even: { what: 'm', v: 2.5 } }, true, null]);
  });

  it('위와 아래를 다르게 나눈 곡면의 이도 둘레를 따라 한 줄로 이어 읽는다', () => {
    // 잇는 순서를 가까운 것부터로만 정하면 이 기어에서 둘레를 두 번 돈다
    const g: GearSpec = { n: 116, m: 1, a: 20, ded: 1.276, thin: 0.0556, k: 14 };
    const got = look(new Kit().add('G', (w) => stacked(w, [{ loop: gearLoop(g, 1.48), h: 6.63108 }, { loop: ringOf(34), h: 5 }], [ringOf(11, true)], true), [45.2, 3, 2])).gears[0];
    expect([got?.n, got && near(got.rb, gearTable(g).rb, 1e-3), got && got.off < 1e-3]).toEqual([116, true, true]);
  });

  it('이가 몇 개뿐인 부채꼴은 온 바퀴의 잇수와 있는 이를 나눠 말한다', () => {
    const got = one({ n: 60, m: 1, a: 20, fil: 0.3, k: 6, have: 7 }).gears[0]!;
    expect([got.n, got.have.length, near(got.rb, 30 * Math.cos(Math.PI / 9), 1e-3)]).toEqual([60, 7, true]);
  });

  it('스플라인 · 곧은 옆면 · 안쪽 이 · 비튼 이는 평기어로 읽지 않고 까닭을 말한다', () => {
    const ring = new Kit().add('R', (w) => stacked(w, [{ loop: ringOf(34), h: 6 }], [reversed(gearLoop({ n: 30, m: 2, a: 20, fil: 0.2, k: 6 }))]));
    const twist = (s: HoleShape): void => { const q = s.positions; const base = Math.min(...Array.from(q).filter((_, i) => i % 3 === 2)); for (let i = 0; i < q.length; i += 3) { const w = 0.02 * (q[i + 2]! - base); const [x, y] = [q[i]!, q[i + 1]!]; [q[i], q[i + 1]] = [x * Math.cos(w) - y * Math.sin(w), x * Math.sin(w) + y * Math.cos(w)]; } };
    const all = [one({ n: 24, m: 1, a: 30, add: 0.5, ded: 0.7, k: 6 }), one({ n: 90, m: 1, a: 20, side: 'line' }), look(ring), look(new Kit().add('H', gearSolid(small, 6)), twist)];
    expect(all.map((r) => [r.gears.length, r.odd.map((x) => `${x.why} ${x.n}`)])).toEqual([[0, ['low 24']], [0, ['shape 90']], [0, ['inner 30']], [0, ['helix 20']]]);
  });
});

describe('630차 두 기어의 맞물림', () => {
  it('표준 축 사이에서 얇게 한 만큼이 틈이고, 축 사이가 가까워지면 이끝의 틈이 남아 있어도 이가 낀다고 한다', () => {
    const r = pair(small, big, 51);
    const m = r.pairs[0]!;
    // 손셈: 피치원에서 0.1씩 얇게 했으니 원둘레로 0.2, 수직으로 0.2·cos 20°. 물림률 = (√(22² − 18.794²) + √(33² − 29.130²) − 51·sin 20°) ÷ 5.904
    const ratio = (Math.sqrt(22 ** 2 - (20 * Math.cos(Math.PI / 9)) ** 2) + Math.sqrt(33 ** 2 - (31 * Math.cos(Math.PI / 9)) ** 2) - 51 * Math.sin(Math.PI / 9)) / (2 * Math.PI * Math.cos(Math.PI / 9));
    expect([near(m.slack, 0.2, 2e-3), near(m.normal, 0.2 * Math.cos(Math.PI / 9), 2e-3), near(m.least!, 0.2, 3e-3), near(m.ratio, ratio, 0.01), m.tips.map((v) => v.toFixed(2)), near(m.wide, 5 + 1, 1e-3), said(r).head]).toEqual([true, true, true, true, ['0.50', '0.50'], true, '틈이 있습니다']);
    const close = pair(small, big, 50.6);
    expect([close.pairs[0]!.tips.every((v) => v > 0), close.pairs[0]!.least, said(close).state, said(close).head]).toEqual([true, null, 'bad', '이가 낍니다']);
    expect([near(m.bind!, 50.719, 5e-3), saidText(said(close).bad[0]!)]).toEqual([true, expect.stringMatching(/^이의 두께가 빈 데보다 0\.0\d+ 두껍습니다\. 축 사이가 50\.7\d+보다 멀어야 끼지 않습니다\.$/)]);
  });

  it('놓인 자세에서 이가 겹치면 몇 도 돌리면 되는지 말하고, 돌려 놓으면 양쪽의 틈을 잰다', () => {
    const off = 0.03;
    const r = pair(small, big, 51, Math.PI + Math.PI / 31 + off);
    const pose = r.pairs[0]!.pose!;
    expect([pose.both, near(Math.abs(pose.move!), off, 2e-3), said(r).notes.map((q) => saidText(q))]).toEqual([null, true, [expect.stringMatching(/^지금 놓인 자세에서는 이가 겹쳐 있습니다\. 둘째 기어를 1\.7\d*° 돌리면/)]]);
    const ok = pair(small, big, 51).pairs[0]!.pose!.both!;
    expect(ok.every((w) => near(w * 31, 0.1, 3e-3))).toBe(true);
  });

  it('기초 피치가 다른 둘 · 이끝이 이뿌리를 파는 작은 기어 · 물림률이 1보다 작은 짝을 가린다', () => {
    const cut: GearSpec = { ...small, n: 9, x: 0, k: 12 };
    const rack: GearSpec = { ...big, n: 45, k: 6 };
    const [pitch, dig, apart] = [pair(small, { ...big, m: 2.1 }, 52.5), pair(cut, rack, 54), pair({ ...small, add: 0.5 }, { ...big, add: 0.5 }, 51.3)];
    expect([pitch.pairs[0]!.no, said(pitch).head, dig.pairs[0]!.dig[1], (dig.pairs[0]!.least ?? 0) < 0.6 * dig.pairs[0]!.slack, apart.pairs[0]!.ratio < 1, said(apart).bad.length]).toEqual(['pitch', '맞물리는 짝이 아닙니다', true, true, true, 1]);
  });

  it('두 기어를 어느 차례로 적어도 줄은 부품의 차례로 놓고, 짝의 수는 그대로다', () => {
    const r = pair(small, big, 51);
    const parts = { list: [{ no: 1, name: 'Q', id: '', places: [['b']] }, { no: 2, name: 'P', id: '', places: [['a']] }] } as unknown as Parameters<typeof rowsOf>[2];
    const t = rowsOf(r, ['a', 'b'], parts, (x) => x);
    const x = t.meshes[0]!;
    expect([x.a.no, x.p.n, x.q.n, x.m.tips.map((v) => v.toFixed(2)), t.bases.length, t.rows.map((q) => q.g.n)]).toEqual([1, 31, 20, ['0.50', '0.50'], 1, [31, 20]]);
  });
});
