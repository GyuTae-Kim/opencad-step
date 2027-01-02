/**
 * 627차: 움직일 때의 호스와 케이블의 셈(hosereach.ts · hosemove.ts)과 물음 · 말(hosemoveask.ts). 식으로 답을 아는 자리와 기구로만 본다.
 * 무작위 기구와 줄의 견줌은 저장소 밖의 자(r627/riderand)가, 공간에서 비틀리며 도는 길은 따로 푼 답(scipy)이 본다
 */
import { describe, expect, it } from 'vitest';
import { type Carrier, judgeRide, rideHead, type RideVerdict, ridingOf } from '../src/app/hosemoveask';
import { leastBend, type ManyMove, type OneMove, ride, type RideDone, shownLine } from '../src/app/hosemove';
import { shortest, traceOf } from '../src/app/hosereach';
import type { End, Run, Via } from '../src/app/hoseask';
import type { V3 } from '../src/math';

const near = (a: number, b: number, by: number): boolean => Math.abs(a - b) <= by;
const O: V3 = [0, 0, 0];
const X: V3 = [1, 0, 0];

describe('627차 쪽과 반지름을 지키는 가장 짧은 길', () => {
  it('곧음 · 어긋난 나란함 · 되돌아옴 · 되돌아서 뒤로는 손으로 셈한 길이와 같다', () => {
    const long = (q: V3, v: V3, R: number, u: V3 = X): number => shortest(O, u, q, v, R)!.mm;
    // 2R보다 좁은 데로 되돌아오면 바깥으로 벌렸다가 크게 돈다: 원호 셋, R(π + 4·acos((폭 + 2R) ÷ 4R))
    const bulb = 20 * (Math.PI + 4 * Math.acos(60 / 80));
    const got = [long([100, 0, 0], X, 20), long([0, 100, 0], [-1, 0, 0], 20), long([0, 20, 0], [-1, 0, 0], 20), long([-500, 0, 0], X, 50)];
    expect(got.map((v, i) => near(v, [100, 20 * Math.PI + 60, bulb, 500 + 100 * Math.PI][i]!, 2e-3))).toEqual([true, true, true, true]);
    // 공간에서 비틀리며 도는 것: 원호 넷으로 따로 푼 답(3.7322)보다 길지 않고 두 점의 거리보다 길다
    const q: V3 = [-0.6201558262991983, 0.29259463371559896, 2.4874066238598163];
    const twist = long(q, [-0.8503515167979329, -0.08494332209326858, 0.5193139030598104], 1, [-0.4265173736597789, 0.900270062964347, -0.08715930068865418]);
    expect([twist < 3.7322, twist > Math.hypot(...q)]).toEqual([true, true]);
  });

  it('그 길의 점들은 두 끝과 두 쪽을 잇고, 어디서도 반지름보다 급하지 않으며, 길이가 낸 값과 같다', () => {
    const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const len = (a: V3): number => Math.hypot(...a);
    const bad: string[] = [];
    for (const [q, v, R] of [[[120, 40, 30], [0, 0.6, 0.8], 30], [[10, 25, 15], [-1, 0, 0], 20], [[-60, 10, 0], [0, 1, 0], 25]] as [V3, V3, number][]) {
      const w = shortest(O, X, q, v, R)!;
      const l = traceOf(O, X, q, v, R, w, 0.01);
      let [sum, least] = [0, Infinity];
      for (let i = 1; i < l.length; i++) sum += len(sub(l[i]!, l[i - 1]!));
      for (let i = 8; i + 8 < l.length; i++) {
        const [a, b, c] = [sub(l[i]!, l[i - 8]!), sub(l[i + 8]!, l[i]!), sub(l[i + 8]!, l[i - 8]!)];
        const k = len([a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]);
        if (k > 1e-9) least = Math.min(least, (len(a) * len(b) * len(c)) / (2 * k));
      }
      const end = sub(l[l.length - 1]!, l[l.length - 2]!).map((c, _, e) => c / Math.hypot(...e)) as V3;
      if (!near(sum, w.mm, 1e-4 * w.mm) || len(sub(l[l.length - 1]!, q)) > 1e-5 || len(sub(end, v)) > 0.01 || least < 0.99 * R) bad.push(`${q.join()} ${sum} ${w.mm} ${least}`);
    }
    expect(bad).toEqual([]);
  });

  it('남은 길이의 한계: 반원이면 그 반지름, 두 끝이 만나면 한 바퀴의 반지름, 꼭 맞으면 끝이 없다', () => {
    expect([near(leastBend(30 * Math.PI, 60), 30, 1e-9), near(leastBend(100, 0), 100 / (2 * Math.PI), 1e-9), leastBend(100, 100)]).toEqual([true, true, Infinity]);
  });
});

const arm: OneMove = { kind: 'turn', o: O, a: [0, 0, 1] };
const one = (move: OneMove | ManyMove, from: number, to: number, b: { p: V3; dir: V3; link: number }, a: { p: V3; dir: V3; link: number }, R: number | null, long: number | null, mm = 1): RideDone => ride({ mm, move, from, to, spans: [{ a, b, R, long }] })[0]!;

describe('627차 움직이는 범위에서', () => {
  it('가장 먼 자세가 범위의 가운데에 있으면 거기를 집고, 모자라기 시작하는 자세와 그때의 반지름을 낸다', () => {
    // 팔의 끝 (100 cos 0.3, 100 sin 0.3)은 -0.3에서 (-100, 0)의 맞은편에 온다
    const b = { p: [100 * Math.cos(0.3), 100 * Math.sin(0.3), 0] as V3, dir: X, link: 1 };
    const g = one(arm, -1, 1, b, { p: [-100, 0, 0], dir: X, link: 0 }, null, 199);
    // 거리 = 200·cos((s + 0.3) ÷ 2) = 199
    const edge = 2 * Math.acos(0.995);
    expect([near(g.need.v, 200, 1e-7), near(g.need.s, -0.3, 1e-4), g.short.length, near(g.short[0]![0], -0.3 - edge, 1e-6), near(g.short[0]![1], edge - 0.3, 1e-6), g.tight!.v]).toEqual([true, true, 1, true, true, 0]);
  });

  it('한 바퀴를 넘게 돌거나 인치로 적은 것도 같고, 길이가 남으면 가장 가까운 자세에서 접히는 반지름을 낸다', () => {
    // 나란히 위로 나가는 두 끝: 4분의 1 원 둘 + 곧은 토막. 거리는 50 ~ 250
    const up = (p: V3, dir: V3, link: number): { p: V3; dir: V3; link: number } => ({ p, dir, link });
    const [a, b] = [up([100, 0, 0], [0, 0, 1], 0), up([150, 0, 0], [0, 0, -1], 1)];
    const g = one(arm, 0, 7, b, a, 12, 400);
    const inch = one({ kind: 'slide', o: O, a: X }, 0, 4, b, a, 12, null, 25.4);
    const fold = leastBend(400, 50);
    expect([near(g.need.v, 12 * Math.PI + 226, 1e-4), near(Math.cos(g.need.s), -1, 1e-6), near(g.near.v, 50, 1e-9), near(inch.need.v, 12 * Math.PI + 26 + 4 * 25.4, 1e-6), inch.tight, g.short, near(g.loose!, fold, 1e-9), g.tight!.v <= fold, g.tight!.v > 0.8 * fold]).toEqual([true, true, true, true, null, [], true, true, true]);
  });

  it('이음으로 따라가는 부품에 물린 끝은 그 부품의 길을 간다: 크랭크와 봉의 미는 부품은 두 반지름을 더한 만큼과 뺀 만큼 사이를 오간다', () => {
    // 크랭크 30, 봉 100. 처음은 크랭크가 위(0, 30)
    const B = Math.sqrt(100 ** 2 - 30 ** 2);
    const move: ManyMove = {
      plane: { o: O, u: X, v: [0, 1, 0], n: [0, 0, 1] }, odd: new Map(),
      mech: { links: 4, drive: { kind: 'turn', at: [0, 0] }, joins: [{ kind: 'pin', a: 2, b: 1, site: 0, at: [0, 30] }, { kind: 'pin', a: 3, b: 2, site: 1, at: [B, 0] }, { kind: 'slide', a: 3, b: 0, site: 2, at: [B, 0], dir: [1, 0] }] },
    };
    const g = one(move, 0, 2 * Math.PI, { p: [B, 0, 0], dir: X, link: 3 }, { p: [-50, 0, 0], dir: X, link: 0 }, 10, 178);
    expect([near(g.need.v, 180, 1e-6), near(g.need.s, 1.5 * Math.PI, 1e-4), near(g.near.v, 120, 1e-6), g.short.length]).toEqual([true, true, true, 1]);
  });

  it('3D에 그릴 줄은 둔 길이와 같은 길이이고, 닿지 못하면 곧은 줄이다', () => {
    const [a, b] = [{ p: O, dir: [0, 0, 1] as V3 }, { p: [80, 0, 0] as V3, dir: [0, 0, -1] as V3 }];
    const long = (l: V3[]): number => l.reduce((n, p, i) => (i ? n + Math.hypot(...p.map((c, k) => c - l[i - 1]![k]!)) : 0), 0);
    expect([near(long(shownLine(a, b, 20, 160)), 160, 0.3), shownLine(a, b, 20, 70)]).toEqual([true, [O, [80, 0, 0]]]);
  });
});

describe('627차 구간에 둔 길이와 말', () => {
  const plain = { up: (v: number): string => v.toFixed(2), down: (v: number): string => v.toFixed(2), near: (v: number): string => v.toFixed(2), n: (v: number): number => v, nearNum: (v: number): number => v, upNum: (v: number): number => v, downNum: (v: number): number => v, unit: '' };
  const end = (p: V3, dir: V3, part: string): End => ({ face: {} as never, part, name: part, kind: 'flat', p, dir });
  const clamp: Via = { p: [100, 0, 0], dir: [-1, 0, 0], part: 'arm', name: 'arm' };
  const run = (more: Partial<Run>): Run => ({ name: '', from: end(O, X, 'base'), to: end([200, 0, 0], [-1, 0, 0], 'base'), via: [clamp], od: 10, bend: 20, by: 'mid', room: 0, grips: [20, 15], spare: 10, many: 1, ...more });
  const mover: OneMove = { kind: 'slide', o: O, a: [0, 1, 0] };
  const links: Pick<Carrier, 'linkOf'> = { linkOf: (id) => (id === 'arm' ? 1 : id === 'base' ? 0 : null) };
  const say = (r: Run, cut: number | null, done: number[] = [100, 100], to = 60): { x: ReturnType<typeof ridingOf>; v: RideVerdict } => {
    const x = ridingOf(r, { cut }, { long: done }, links, (p) => p);
    return { x, v: judgeRide(r, x, ride({ mm: 1, move: mover, from: 0, to, spans: x.spans.map((q) => q.ask) }), plain, (s) => `${s.toFixed(1)}mm`) };
  };
  it('온 길이는 넉넉해도 클램프까지의 구간이 당겨지면 그 구간을 말한다. 물리는 길이는 뺀다', () => {
    // 셈한 자를 길이 (200 + 35) × 1.1 = 258.5 → 마지막 구간에 258.5 − 35 − 100
    const { x, v } = say(run({}), 258.5);
    expect([x.spans.map((q) => Number(q.long!.toFixed(6))), x.spans.map((q) => q.ask.b.dir), v.bad.length, v.bad[0]!.text.startsWith('구간 1에서 줄이 닿지 못합니다'), v.bad[0]!.s.toFixed(3), rideHead(v)]).toEqual([[100, 123.5], [[1, 0, 0], [1, 0, 0]], 1, true, '60.000', '움직일 때 고칠 데 1곳']);
    // 거꾸로 낸 길이와 자리로 끊으면 모자라지 않는다
    const again = say(run({ cutNow: v.cut!.bare, via: [{ ...clamp, mark: v.cut!.marks[0]!.at }] }), 258.5);
    expect([again.v.bad, near(v.cut!.spare!, 1.1 * v.cut!.bare, 1e-9), near(v.cut!.bare, 35 + 2 * v.spans[0]!.got.need.v, 1e-3), rideHead(again.v).startsWith('본 자세에서는')]).toEqual([[], true, true, true]);
  });

  it('비운 값이 드는 답은 내지 않고, 괜찮다고도 하지 않는다. 모르는 부품과 차례를 벗어난 클램프는 셈하지 않는다', () => {
    const none = say(run({ bend: null, cutNow: 400, via: [{ ...clamp, mark: 180 }] }), null).v;
    const lost = say(run({ spare: null, via: [{ ...clamp, mark: 180 }] }), null).v;
    const grips = say(run({ grips: [null, 15], cutNow: 900, via: [{ ...clamp, mark: 180 }] }), null);
    const odd = ridingOf(run({ via: [{ ...clamp, part: 'x' }] }), { cut: 300 }, { long: [100, 100] }, links, (p) => p);
    const same = ridingOf(run({ via: [{ ...clamp, unsure: true }] }), { cut: 300 }, { long: [100, 100] }, links, (p) => p);
    const told = ridingOf(run({ via: [{ ...clamp, part: 'x', rides: ['arm', 'arm'] }] }), { cut: 300 }, { long: [100, 100] }, links, (p) => p);
    const late = ridingOf(run({ cutNow: 120 }), { cut: 300 }, { long: [100, 100] }, links, (p) => p);
    expect([
      [none, lost, grips.v].map((v) => [v.bad.length, v.blank.length, v.cut === null, rideHead(v).startsWith('움직일 때 본 것에서는')]), grips.x.spans.map((q) => q.long),
      [odd, same, told].map((x) => x.lost.length), late.why,
    ]).toEqual([[[0, 1, true, true], [0, 1, false, true], [0, 1, true, true]], [180, null], [1, 1, 0], '구간 2에 둔 길이가 남지 않습니다. 자른 길이와 클램프의 자리를 확인하십시오.']);
  });

  it('남은 길이로 접히는 것과, 지나갈 점은 움직일 때 지나지 않는 것을 말한다. 안쪽에서 잰 값은 지름의 반을 더해 본다', () => {
    // 두 끝이 20까지 다가오는데 300을 두었다: 어떻게 늘어져도 반지름 48쯤을 넘지 못한다
    const r = run({ via: [{ p: [100, 30, 0], dir: null, part: 'x', name: 'x' }], to: end([200, 0, 0], [-1, 0, 0], 'arm'), bend: 50, by: 'in', grips: [0, 0], cutNow: 300 });
    const x = ridingOf(r, { cut: null }, { long: [110, 110] }, links, (p) => p);
    const v = judgeRide(r, x, ride({ mm: 1, move: { kind: 'slide', o: O, a: [-1, 0, 0] }, from: 0, to: 180, spans: x.spans.map((q) => q.ask) }), plain, String);
    expect([x.R, x.spans.map((q) => [q.through, q.fixed, q.rest]), v.bad.length, v.bad[0]!.text.includes(`어떻게 늘어져도 ${(leastBend(300, 20) - 5).toFixed(2)}보다`), v.care.some((s) => s.startsWith('구간 1의 지나갈 점 1개는'))]).toEqual([55, [[1, false, 220]], 1, true, true]);
  });
});
