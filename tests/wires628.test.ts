/**
 * 628차: 되돌아가는 구간의 길(hoseroute.ts) · 끝에서 곧게 나갈 길이와 꼬이는 각(hosemove.ts · hosetwist.ts) · 여러 가닥의 배선(wires.ts · wirepack.ts · wiresask.ts). 표에서 답을 아는 것으로만 본다.
 * 무작위의 견줌은 저장소 밖의 자(r628/wirerand · leadrand, r626/hoserand)가 한다
 */
import { describe, expect, it } from 'vitest';
import { longOf, type Stop, tightest } from '../src/app/hose';
import { type End, judge, lineOf, newRun, type Run, type Talk } from '../src/app/hoseask';
import { type Carrier, judgeRide, ridingOf, twistText } from '../src/app/hosemoveask';
import { type OneMove, ride } from '../src/app/hosemove';
import { HoseNear } from '../src/app/hosenear';
import { spansOf } from '../src/app/hoseroute';
import { leastRound, packRound } from '../src/app/wirepack';
import { bundleOf, type Harness, judgeNet, kinkSaid, netAsk, netHead, readWires, type Wire, wiresText } from '../src/app/wiresask';
import type { V3 } from '../src/math';

const near = (a: number, b: number, by: number): boolean => Math.abs(a - b) <= by;
const end = (p: V3, dir: V3, tag = '', part = tag || 'A'): End => ({ face: { mesh: part, step: 1, name: part, kind: 'plane', at: p, dir }, part, name: part, p, dir, kind: 'flat', tag });
const plain: Talk = { up: String, down: String, near: String, n: (v) => v, nearNum: (v) => v, upNum: (v) => v, downNum: (v) => v, unit: '' };

describe('628차 되돌아가는 구간', () => {
  const back: Stop[] = [{ p: [0, 0, 0], dir: [-1, 0, 0] }, { p: [100, 0, 0], dir: [-1, 0, 0] }];
  const long = (R: number | null): { mm: number; r: number; many: number } => { const l = spansOf(back, R)![0]!; return { mm: l.reduce((n, q) => n + longOf(q), 0), r: Math.min(...l.map((q) => tightest(q).r)), many: l.length }; };

  it('상대의 반대편으로 나가 반대편에서 들어오는 두 자리를 곧은 거리 100으로 재지 않는다: 반지름 20이면 한 바퀴를 더 돈다', () => {
    const [own, free] = [long(20), long(null)];
    // 반 바퀴 둘(2π·20)과 두 자리의 거리: 평면의 가장 짧은 길은 225.7. 반지름을 모르면 접지 않고 완만한 것을 고른다
    expect([near(own.mm, 100 + 40 * Math.PI, 1), own.r >= 20, own.many > 4, free.r > 30, free.mm > own.mm]).toEqual([true, true, true, true, true]);
  });

  it('클램프 둘이 너무 가까우면 몇 바퀴를 돌리지 않고 모자란 반지름을 말한다. 그 길이로는 끊지 말라고 한다', () => {
    const r: Run = { ...newRun(), from: end([0, 0, 0], [1, 0, 0]), to: end([20, 10, 0], [-1, 0, 0]), od: 4, bend: 50, room: 0, grips: [0, 0], spare: 0 };
    const x = new HoseNear({ bodies: [], names: [], mm: 1 }).answer([lineOf(r)!], [])[0]!;
    const v = judge(r, x, plain, () => '', []);
    const turned: Run = { ...r, to: end([100, 0, 0], [1, 0, 0]), from: end([0, 0, 0], [-1, 0, 0]), bend: null };
    const w = judge(turned, new HoseNear({ bodies: [], names: [], mm: 1 }).answer([lineOf(turned)!], [])[0]!, plain, () => '', []);
    expect([x.route.length, v.bad.length, v.bent, v.long < 30, w.blank.some((s) => s.includes('되돌아가는 구간 1의 길이는'))]).toEqual([1, 1, true, true, true]);
  });
});

describe('628차 끝에서 곧게 나갈 길이와 꼬이는 각', () => {
  const carrier: Pick<Carrier, 'linkOf'> = { linkOf: (id) => (id === 'B' ? 1 : 0) };
  const turn: OneMove = { kind: 'turn', o: [0, 0, 0], a: [0, 0, 1] };
  const go = (r: Run, move: OneMove, from: number, to: number): ReturnType<typeof judgeRide> & { lead: number } => {
    const done = new HoseNear({ bodies: [], names: [], mm: 1 }).answer([lineOf(r)!], [])[0]!;
    const x = ridingOf(r, { cut: null }, done, carrier, (p) => p);
    return { ...judgeRide(r, x, ride({ mm: 1, move, from, to, spans: x.spans.map((q) => q.ask) }), plain, String), lead: x.spans[0]!.lead };
  };

  it('놓인 줄은 그만큼 곧게 나간 뒤부터 굽고, 움직일 때 드는 길이에 그만큼이 든다', () => {
    const r: Run = { ...newRun(), from: end([0, 0, 0], [1, 0, 0]), to: end([0, 100, 0], [1, 0, 0], '', 'B'), od: 10, bend: 20, by: 'mid', grips: [10, 10], spare: 0, leads: [60, 30], cutNow: 420 };
    const x = new HoseNear({ bodies: [], names: [], mm: 1 }).answer([lineOf(r)!], [])[0]!;
    const [first, last] = [x.route[0]!, x.route[x.route.length - 1]!];
    // 처음 자리에서: 곧게 60과 30, 그 사이는 (60, 0)에서 (30, 100)으로 되돌아 반 바퀴(20π)와 두 원의 가운데 (60, 20) · (30, 80)의 거리
    const at = go(r, turn, -1e-6, 1e-6);
    const arc = 20 * Math.PI + Math.hypot(30, 60);
    expect([first[3], last[0].map((v) => Number(v.toFixed(6))), tightest(first).r, at.lead, near(at.spans[0]!.got.need.v, 90 + arc, 1e-3), at.spans[0]!.long]).toEqual([[60, 0, 0], [30, 100, 0], Infinity, 90, true, 400]);
    expect(ridingOf({ ...r, cutNow: 105 }, { cut: null }, x, carrier, (p) => p).why).toBe('구간 1에 둔 길이가 끝에서 곧게 나갈 길이보다 길지 않습니다.');
  });

  it('도는 축을 따라가는 줄은 돈 만큼 꼬이고(한 바퀴를 넘어도), 축에 수직인 평면에서 굽는 줄은 꼬이지 않는다', () => {
    const own = { od: 10, bend: 20, by: 'mid', grips: [0, 0], spare: 0, cutNow: 500 } as const;
    const along: Run = { ...newRun(), ...own, grips: [0, 0], from: end([0, 0, 0], [0, 0, 1]), to: end([0, 0, 400], [0, 0, -1], '', 'B') };
    const flat: Run = { ...newRun(), ...own, grips: [0, 0], from: end([0, 50, 0], [1, 0, 0]), to: end([200, 0, 0], [-1, 0, 0], '', 'B') };
    const [a, b] = [go(along, turn, -1, 8), go(flat, turn, -1, 1)];
    const t = a.spans[0]!.got.twist!;
    expect([near(t.v, 8, 1e-9), t.s, twistText(a.spans[0]!, { num: (v) => String(v) }), b.spans[0]!.got.twist!.v < 1e-9]).toEqual([true, 8, { most: '458.4°', perM: '916.8°' }, true]);
  });
});

describe('628차 묶음의 지름', () => {
  it('가닥을 겹치지 않게 놓은 원과 그보다 작을 수 없는 원을 낸다. 넓이만 더한 값보다 굵다', () => {
    const list = [[2, 2, 2, 2, 2, 2, 2], [10, 10, 1], [5, 3, 3, 2, 1, 1, 0.5, 0.5, 4], [20, 1, 1, 1]];
    const seen = list.map((ds) => {
      const p = packRound(ds);
      const apart = ds.every((d, i) => Math.hypot(...p.at[i]!) + d / 2 <= p.hi / 2 + 1e-9 && ds.every((e, j) => j <= i || Math.hypot(p.at[i]![0] - p.at[j]![0], p.at[i]![1] - p.at[j]![1]) >= (d + e) / 2 - 1e-9));
      return [apart, p.hi >= p.lo, p.lo > Math.sqrt(ds.reduce((n, d) => n + d * d, 0)) * (1 - 1e-12), p.hi < 1.08 * p.lo];
    });
    // 같은 굵기 일곱은 꼭 세 배, 굵은 둘 곁의 가는 하나는 둘의 합
    expect([seen.flat().every((v) => v), near(packRound(list[0]!).hi, 6, 1e-3), near(leastRound(list[1]!), 20, 1e-9), leastRound([3])]).toEqual([true, true, true, 3]);
  });
});

describe('628차 가닥의 길과 길이', () => {
  /** 줄기 A(0) → B(300), 가지는 줄기의 120에서 위로 80, 그 가지의 50에서 옆으로 40 */
  const run = (id: string, more: Partial<Run>): Run => ({ ...newRun(), id, room: 0, grips: [10, 5], ...more });
  const trunk = run('1', { from: end([0, 0, 0], [1, 0, 0], 'A'), to: end([300, 0, 0], [-1, 0, 0], 'B') });
  const limb = run('2', { ties: [{ run: '1', at: 120 }, null], to: end([120, 80, 0], [0, -1, 0], 'C') });
  const twig = run('3', { ties: [{ run: '2', at: 50 }, null], to: end([120, 50, 40], [0, 0, -1], 'D') });
  const wire = (from: string, to: string, od: number | null = 2): Wire => ({ name: `${from}${to}`, from, to, od, bend: null });
  const answer = (runs: Run[], wires: Wire[], spare: number | null = 10): ReturnType<typeof judgeNet> & { stuck: unknown[] } => {
    const h: Harness = { wires, spare };
    const got = new HoseNear({ bodies: [], names: [], mm: 1 }).whole(runs.map((r) => lineOf(r, runs)), [], netAsk(runs, h));
    return { ...judgeNet(runs, h, got.net!), stuck: got.stuck };
  };

  it('가지의 가지까지, 거꾸로 지나는 것도 붙은 데까지만 더하고 나가는 끝의 물리는 길이와 여유를 더한다', () => {
    // 줄을 거꾸로 넣어도 같다: 가지가 줄기보다 먼저 놓이지 않는다
    const got = answer([twig, limb, trunk], [wire('A', 'B'), wire('B', 'D'), wire('D', 'C', 1), wire('A', 'D', 4)]);
    const want = [300, 180 + 50 + 40, 40 + 30, 120 + 50 + 40];
    const grip = [15, 10, 10, 15];
    expect([got.wires.map((w, i) => near(w.long!, want[i]!, 1e-6) && near(w.cut!, (want[i]! + grip[i]!) * 1.1, 1e-6)), got.parts.map((p) => `${Math.round(p.part.b - p.part.a)}:${p.part.wires.length}:${p.part.hi!.toFixed(3)}`).sort(), got.lost]).toEqual([[true, true, true, true], ['120:2:6.000', '180:2:4.000', '30:1:1.000', '40:3:6.000', '50:2:6.000'], 0]);
  });

  it('고리 · 이름이 둘인 끝 · 없는 끝 · 이어지지 않은 끝은 고르지 않고, 지날 수도 있는 토막의 지름도 말하지 않는다', () => {
    const ring = run('4', { ties: [{ run: '1', at: 30 }, { run: '1', at: 200 }], via: [{ p: [100, -60, 0], dir: null, part: '', name: '' }] });
    const lone = run('5', { from: end([0, 500, 0], [1, 0, 0], 'E'), to: end([90, 500, 0], [-1, 0, 0], 'F') });
    const same = run('6', { from: end([0, 900, 0], [1, 0, 0], 'F'), to: end([50, 900, 0], [-1, 0, 0], 'G') });
    const loop = answer([trunk, limb, ring], [wire('A', 'B'), wire('A', 'C')]);
    const odd = answer([trunk, limb, lone], [wire('A', 'B', 3), wire('A', 'E'), wire('A', 'Z'), wire('B', 'C', null)]);
    const twin = answer([trunk, lone, same], [wire('E', 'F'), wire('A', 'B')]);
    expect([loop.wires.map((w) => w.why!.startsWith('갈 수 있는 길이 둘 이상')), loop.parts.every((p) => p.part.hi === null), odd.wires.map((w) => [w.long === null, w.tag]), odd.parts.map((p) => [p.part.hi, p.part.lo]), twin.wires.map((w) => w.why?.slice(0, 10) ?? null), twin.parts.filter((p) => p.part.hi !== null).length]).toEqual([
      [true, true], true, [[false, null], [true, null], [true, 'Z'], [false, null]], [[null, 3], [null, 3], [null, 0], [null, 0]], ['이 이름의 끝이 둘', null], 1,
    ]);
    expect(bundleOf({ knots: [], wires: [], parts: odd.parts.map((p) => p.part) }, 0)).toEqual({ od: null });
  });

  it('갈라지는 데에서 되돌아 꺾이면 반지름을 지키며 도는 만큼 더하고, 반지름을 모르면 자를 길이를 내지 않는다. 두 끝이 같은 가닥끼리 답을 섞지 않는다', () => {
    // 가지가 줄기의 120에서 온 쪽으로 되돌아 (20, 30)으로: 163.3° 꺾임. 다리 120과 104.4는 반지름 10에는 넉넉하고(10·tan 81.65° = 68), 60에는 모자란다
    const back = run('2', { ties: [{ run: '1', at: 120 }, null], to: end([20, 30, 0], [Math.cos(Math.atan2(-30, 100)), Math.sin(Math.atan2(-30, 100)), 0], 'C') });
    const bent = (bend: number | null): Wire => ({ ...wire('A', 'C'), bend });
    const got = answer([trunk, back], [bent(9), bent(59), bent(null), { ...wire('B', 'C'), bend: 59 }]);
    const long = 120 + Math.hypot(100, 30);
    const more = got.wires[1]!.kinks[0]!.more!;
    // 온 길을 거의 되돌아가는 데에서 반 바퀴를 넘게 돈다: 적어도 반 바퀴(60π)에서 두 다리를 뺀 것보다 길고, 두 바퀴보다 짧다
    expect([got.wires.map((w) => w.kinks.map((k) => [k.deg, k.more === null])), near(got.wires[0]!.cut!, (long + 15) * 1.1, 1e-6), more > 0 && more < 240 * Math.PI, near(got.wires[1]!.cut!, (long + more + 15) * 1.1, 1e-6), got.wires[2]!.cut, near(got.wires[3]!.cut!, (180 + Math.hypot(100, 30) + 10) * 1.1, 1e-6)]).toEqual([[[], [[163, false]], [[163, true]], []], true, true, true, null, true]);
  });

  it('629차: 90도까지 꺾여도 줄을 따라 돌 자리가 굽힘 반지름에 모자라면 얼마나 모자란지 말한다. 물러나는 것은 클램프 · 곧게 나갈 길이 · 옆의 꺾임까지다', () => {
    const bent = (from: string, to: string, bend: number | null, od: number | null = 2): Wire => ({ ...wire(from, to, od), bend });
    const room = (x: ReturnType<typeof answer>): (number | null)[] => x.wires.map((w) => { const k = w.kinks.find((q) => q.room); return k ? Number(k.room!.most.toFixed(6)) : null; });
    // A → C는 120과 80 사이의 90도: 가운데 반지름 80까지. 굽은 안쪽에서는 1만큼 작다
    const plainFork = answer([trunk, limb], [bent('A', 'C', 78), bent('A', 'C', 99), bent('A', 'C', null), bent('A', 'C', 99, null)]);
    const held = answer([{ ...trunk, via: [{ p: [90, 0, 0], dir: [1, 0, 0], part: '', name: '' }] }, limb], [bent('A', 'C', 40), bent('B', 'C', 40)]);
    const lead = answer([{ ...trunk, leads: [100, 0] }, limb], [bent('A', 'C', 40)]);
    // 줄기의 120과 180에서 저마다 위로 갈라진 두 가지를 잇는 가닥: 90도 둘이 사이의 60을 나눠 쓴다(30씩)
    const other = run('3', { ties: [{ run: '1', at: 180 }, null], to: end([180, 80, 0], [0, -1, 0], 'D') });
    const two = answer([trunk, limb, other], [bent('C', 'D', 25), bent('C', 'D', 29.5)]);
    // 지나온 갈림의 뒤에 있는 끝의 곧은 몫은 이 가닥을 붙잡지 않는다
    const behind = answer([{ ...trunk, leads: [150, 0] }, limb, other], [bent('C', 'D', 25), bent('C', 'D', 29.5)]);
    const said = kinkSaid(plainFork.wires[1]!.kinks[0]!, { ...plain, up: (v) => v.toFixed(3), down: (v) => v.toFixed(3) });
    expect([room(plainFork), plainFork.wires[1]!.cut !== null, said.map((x) => [x.bad, x.text.includes('돌 수 있는 반지름 79.000'), x.text.includes('모자람 20.000')]), plainFork.cramped, netHead(plainFork), plainFork.blank.filter((x) => x.includes('돌 자리')).length, room(held), room(lead), room(two), room(behind)]).toEqual([[null, 79, null, null], true, [[false, false, false], [true, true, true]], 1, '갈라지는 데에서 돌 자리가 모자란 가닥 1개', 2, [29, null], [19], [null, 29], [null, 29]]);
  });

  it('서로에게 붙은 줄과 줄의 길이를 넘는 자리는 놓지 않고, 끝점에 붙인 가지는 줄기를 모두 지난다', () => {
    const a = run('1', { ties: [{ run: '2', at: 10 }, null], to: end([300, 0, 0], [-1, 0, 0], 'B') });
    const tip = run('2', { ties: [{ run: '1', at: 'to' }, null], to: end([300, 70, 0], [0, -1, 0], 'C') });
    const ends = answer([trunk, tip], [wire('A', 'C')]);
    expect([answer([a, limb], []).stuck, answer([trunk, { ...limb, ties: [{ run: '1', at: 300.5 }, null] }, twig], []).stuck, near(ends.wires[0]!.long!, 370, 1e-6)]).toEqual([['loop', 'loop'], [null, 'past', 'line'], true]);
  });
});

describe('628차 가닥의 표', () => {
  it('머리글과 단위를 읽고, 소수의 쉼표와 칸의 쉼표를 가릴 수 없거나 수가 아니면 그 줄을 말한다', () => {
    const rows = (s: string, sep = ';'): string[][] => s.split('\n').map((l) => l.split(sep));
    const head = readWires(rows('No.;To;Name;From;OD (in);Bend radius (mm)\n1;J2;W1;J1;0.1;25'), 1, false);
    const free = readWires(rows('W1; J1; J2; 1,5 mm\n; J1; J3; –; 12'), 25.4, false);
    const bad = readWires(rows('W1,J1,J2,1,5\nW2,J1\nW3,J1,J2,0\nW4,J1,J2,x\nW5,J1,J2,1.5,9,7\nW6,J1,J2,1.5,9', ','), 1, true);
    expect([head, free.wires, bad.bad.map((b) => `${b.row} ${b.why}`), bad.wires.length]).toEqual([
      { wires: [{ name: 'W1', from: 'J1', to: 'J2', od: 2.54, bend: 25 }], bad: [] },
      [{ name: 'W1', from: 'J1', to: 'J2', od: 1.5, bend: null }, { name: '', from: 'J1', to: 'J3', od: null, bend: 12 * 25.4 }],
      ['1 comma', '2 few', '3 zero', '4 number', '5 many'], 1,
    ]);
    expect(wiresText(free.wires, 1 / 25.4)).toBe('W1; J1; J2; 0.05905511811\n; J1; J3; ; 12');
  });
});
