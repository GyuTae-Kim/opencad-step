/**
 * 618차: 볼트의 종류 줄이기(src/app/boltlen.ts · boltlenask.ts · wrench.ts roomsOf). 볼트마다 되는 길이의 범위는 판의 두께와 구멍의 깊이를 손으로 더한 것과, 가장 적은 종류는 살 수 있는 길이의 모든 묶음을 대어 본 것과 견준다
 */
import { describe, expect, it } from 'vitest';
import { partAsk } from '../src/app/bom';
import { alike, type Bolt, boltsOf, deeperOf, gradeOf, type Group, groupsOf, type Limits, markOf, missing, type Plan, planAll, reachOf, stab, unsure } from '../src/app/boltlen';
import { findFasteners } from '../src/app/fasten';
import { fastenAsk, fastened } from '../src/app/fasttable';
import { lenTable, readLengths } from '../src/app/boltlenask';
import { pickTools } from '../src/app/boltswap';
import { findWrench, roomsOf } from '../src/app/wrench';
import { aroundAsk, startTools, wrenchAsk } from '../src/app/wrenchask';
import { acorn, cap, nut, screw, stem, sunk } from './fastcheck';
import { Kit, plate, through, tube } from './fitcheck';
import { pts } from './solids';

const SAID: Limits = { held: 1.5, clear: 1, least: 1, most: 6 };
function read(k: Kit): { bolts: Bolt[]; groups: Group[]; name: (b: Bolt) => string; tools: (l: Limits, buy: number[]) => Promise<{ says: string[]; runs: number }>; plan: (l: Limits, buy: (g: Group) => number[], keep?: string) => Plan[] } {
  const d = k.load();
  const { ask, ids } = fastenAsk(d, () => true);
  const at = d.scene.meshes.map((m) => m.id);
  const mm = d.scene.units === 'inch' ? 25.4 : 1;
  const t = { ...fastened(findFasteners(ask.shapes, ask.seats), ids, partAsk(d as never, () => true), (id) => d.scene.meshes.find((m) => m.id === id)!.name ?? '', mm), ids };
  const { bolts } = boltsOf(t.joints, mm);
  const { shapes, seats, ids: all } = aroundAsk(d as never, t as never, at);
  const some = bolts.filter((b) => !b.skip);
  roomsOf({ shapes, seats, mm, reaches: some.map((b) => reachOf(b, t.joints[b.joint]!, mm)) }).forEach((room, i) => {
    some[i]!.room = room;
    some[i]!.skip = unsure(some[i]!, t);
  });
  const part = (seat: number): string => k.names[at.indexOf(all[seat]!)]!;
  const name = (b: Bolt): string => part(t.joints[b.joint]!.bolt.seat);
  const groups = groupsOf(bolts, t.joints, (seat) => markOf(part(seat), ''));
  const tools = async (l: Limits, buy: number[]) => { const q = { ...t, bolts: t.joints.map((j) => ({ list: [j] })) } as never; const base = { bolts, groups, headless: 0, tags: bolts.map(name), ids: all, mm }; const table = () => lenTable(q, base, l, groups.map(() => buy), new Set()); let runs = 0; const { x } = await pickTools(table(), q, table, (to) => { runs++; const { ask: w } = wrenchAsk(d as never, q, at, mm, startTools(), to); return Promise.resolve({ then: findWrench(structuredClone(w)), ask: w }); }); return { says: x.plans.flatMap((p) => p.says).map((s) => `${name(s.bolt)} ${s.bolt.now}→${s.to}${s.range?.high === 'tool' ? ` ${s.bolt.tool!.why({ len: (v: number) => v.toFixed(1) } as never).join(' ')}` : ''}`), runs }; };
  return { bolts, groups, name, tools, plan: (l, buy, keep = '') => planAll(groups, t.joints, mm, l, groups.map(buy), (b) => name(b) === keep).plans };
}
const hexB = (l: number, more = {}) => screw({ stem: stem(6, l, { tip: 0.5, ...more }), hex: { s: 10, k: 4 } });
const M6 = nut(10, 4.917, 5.2);
const clear = (t: number) => plate([40, 40, t], [0, 0, through(3.3, t)]);
/** 두께 30인 통에 뚫은 것: 나사 벽 deep, 입구 모따기 c, 그 밑의 더 가는 구멍 */
const tapped = (deep: number, c = 0, pilot = 0) => plate([40, 40, 30], [0, 0, pts(...(c ? ([[2.4585 + c, 30], [2.4585, 30 - c]] as [number, number][]) : ([[2.4585, 30]] as [number, number][])), [2.4585, 30 - deep], ...(pilot ? ([[1.5, 30 - deep], [1.5, 30 - deep - pilot], [0, 30 - deep - pilot]] as [number, number][]) : ([[0, 30 - deep - 1.4]] as [number, number][])))]);

describe('618차 볼트마다 되는 길이', () => {
  it('판 · 와셔 · 너트의 두께와 구멍의 깊이를 더한 것과 같고, 셈할 수 없는 것은 까닭을 말한다', () => {
    /** 볼트의 자리는 머리 밑이 z = top. 답은 「처음 ~ 끝 아래의 까닭/위의 까닭」 */
    const one = (top: number, l: number, build: (k: Kit) => void, bolt = hexB(l), name = '볼트'): string => {
      const k = new Kit();
      build(k);
      const r = read(k.add(name, bolt, [0, 0, top - l]));
      const s = r.plan(SAID, (g) => g.lengths)[0]!.says[0]!;
      const n = (v: number): string => String(Number(v.toFixed(2)));
      return s.range ? `${n(s.range.lo)} ~ ${n(s.range.hi)} ${s.range.short ? `얕음 ${n(s.range.short)}` : s.range.low}/${s.range.high ?? '-'}` : s.bolt.skip!;
    };
    expect({
      '와셔 셋과 너트': one(13.2, 25, (k) => k.add('판', clear(10)).add('와셔', tube(3.2, 6, 1.6), [0, 0, 10]).add('와셔', tube(3.2, 6, 1.6), [0, 0, 11.6]).add('와셔', tube(3.2, 6, 1.6), [0, 0, -1.6]).add('너트', M6, [0, 0, -6.8])),
      겹너트: one(10, 25, (k) => k.add('판', clear(10)).add('너트', M6, [0, 0, -5.2]).add('너트', M6, [0, 0, -10.4])),
      '바깥 너트에 닿지 않음': one(10, 14, (k) => k.add('판', clear(10)).add('너트', M6, [0, 0, -5.2]).add('너트', M6, [0, 0, -10.4])),
      '모따기한 막힌 구멍': one(10, 22, (k) => k.add('판', clear(10)).add('통', tapped(15, 0.8), [0, 0, -30])),
      '더 가는 밑구멍': one(10, 20, (k) => k.add('판', clear(10)).add('통', tapped(12, 0, 6), [0, 0, -30])),
      '얕은 구멍': one(10, 16, (k) => k.add('판', clear(10)).add('통', tapped(8), [0, 0, -30])),
      '뚫린 구멍 뒤의 부품': one(10, 22, (k) => k.add('판', clear(10)).add('통', plate([40, 40, 14], [0, 0, through(2.4585, 14)]), [0, 0, -14]).add('뒤', clear(4), [0, 0, -40]).add('막음', plate([40, 40, 4]), [0, 0, -22])),
      '접시머리': one(10, 20, (k) => k.add('판', plate([40, 40, 10], [0, 0, pts([6, 10], [3.3, 7.3], [3.3, 0])])).add('너트', M6, [0, 0, -5.2]), screw({ stem: stem(6, 17, { tip: 0.5 }), head: sunk(17, 6, 6), drive: { s: 3.6, deep: 1.5 } })),
      '묻힌 머리': one(4, 20, (k) => k.add('판', plate([40, 40, 10], [0, 0, pts([5.5, 10], [5.5, 4], [3.3, 4], [3.3, 0])])).add('통', tapped(16), [0, 0, -30]), screw({ stem: stem(6, 20, { tip: 0.5 }), head: cap(20, 4.5, 6), drive: { s: 5, deep: 3 } })),
      '덜 낸 나사산': one(10, 20, (k) => k.add('판', clear(10)).add('너트', M6, [0, 0, -5.2]), hexB(20, { thread: 11, minor: 4.917 })),
      '판 사이의 틈': one(12, 20, (k) => k.add('판', clear(4)).add('판', clear(6), [0, 0, 6]).add('통', tapped(12), [0, 0, -30])),
      '머리 쪽의 천장': one(10, 18, (k) => k.add('판', clear(10)).add('너트', M6, [0, 0, -5.2]).add('천장', plate([40, 40, 4]), [0, 0, 10 + 4 + 19])),
      '모자 너트': one(10, 16, (k) => k.add('판', clear(10)).add('모자', acorn(10, 4.917, 6, 8), [0, 0, 0], [0, 0, -1])),
      '너트와 나사 구멍': one(10, 30, (k) => k.add('판', clear(10)).add('통', plate([40, 40, 8], [0, 0, through(2.4585, 8)]), [0, 0, -8]).add('너트', M6, [0, 0, -13.2])),
      '빈 구멍': one(10, 20, (k) => k.add('판', clear(10))),
      '이름의 길이가 다름': one(10, 20, (k) => k.add('판', clear(10)).add('너트', M6, [0, 0, -5.2]), hexB(20), 'M6x25'),
    }).toEqual({
      '와셔 셋과 너트': '21 ~ 26 least/most', 겹너트: '21.4 ~ 26.4 least/most', '바깥 너트에 닿지 않음': 'away', '모따기한 막힌 구멍': '20.3 ~ 24 held/floor', '더 가는 밑구멍': '19.5 ~ 21 held/floor', '얕은 구멍': 'Infinity ~ 17 얕음 1/floor',
      '뚫린 구멍 뒤의 부품': '19.5 ~ 27 held/ahead', 접시머리: '16.2 ~ 21.2 least/most', '묻힌 머리': '13.5 ~ 19 held/floor', '덜 낸 나사산': '16.2 ~ 21 least/shank', '판 사이의 틈': '21.5 ~ 21 held/floor', '머리 쪽의 천장': '16.2 ~ 19 least/behind', '모자 너트': 'Infinity ~ 17 얕음 1/floor',
      '너트와 나사 구멍': 'mixed', '빈 구멍': 'loose', '이름의 길이가 다름': 'clash',
    });
  });

  it('가장 적은 종류로 모으고, 쓰는 값이 비었으면 셈하지 않는다. 막힌 구멍을 얼마나 깊게 하면 한 종류가 더 주는지와, 바꾸지 않을 볼트 · 피치와 등급이 다른 것을 가린다', () => {
    const k = new Kit();
    const at = (x: number, z: number): [number, number, number] => [x, 0, z];
    // 너트 21.2 + 1 ~ 21.2 + 6, 막힌 12에 19.5 ~ 21, 뚫린 20에 15.5 ~
    k.add('판', clear(16)).add('너트', M6, at(0, -5.2)).add('M6x25', hexB(25), at(0, 16 - 25));
    k.add('통', tapped(12), at(60, -30)).add('뚜껑', clear(10), at(60, 0)).add('M6x20', hexB(20), at(60, 10 - 20));
    k.add('받침', plate([40, 40, 20], [0, 0, through(2.4585, 20)]), at(120, -20)).add('덮개', clear(6), at(120, 0)).add('M6x22', hexB(22), at(120, 6 - 22));
    k.add('받침', plate([40, 40, 20], [0, 0, through(2.4585, 20)]), at(180, -20)).add('덮개', clear(6), at(180, 0)).add('M6x0.75x18 12.9', hexB(18), at(180, 6 - 18));
    const r = read(k);
    const say = (p: Plan): string => `${p.after.join('+')} ${p.says.map((s) => `${r.name(s.bolt)}→${s.to}`).join(' ')} 바꿈 ${p.changed} 막음 ${p.apart.map((i) => r.name(p.says[i]!.bolt)).join('/')}`;
    const plans = r.plan(SAID, (g) => g.lengths);
    const deep = deeperOf(r.groups[0]!, plans[0]!, SAID, r.groups[0]!.lengths, () => false, r.name)[0]!;
    expect([
      r.groups.map((g) => [g.mark.pitch, g.mark.grade, g.lengths]), missing(r.bolts, { held: null, clear: null, least: 1, most: null }), plans.map(say),
      [deep.bolts.map(r.name), Number(deep.by.toFixed(3)), deep.after], say(r.plan(SAID, () => [20, 21, 22, 25], 'M6x22')[0]!), say(r.plan(SAID, () => [18, 30])[0]!),
    ]).toEqual([
      [['', '', [20, 22, 25]], ['0.75', '12.9', [18]]], ['held', 'clear', 'most'],
      ['20+25 M6x25→25 M6x20→20 M6x22→20 바꿈 1 막음 M6x20/M6x25', '18 M6x0.75x18 12.9→18 바꿈 0 막음 M6x0.75x18 12.9'],
      // 22까지 들려면 바닥이 23이어야 한다: 22 − 21 = 1은 25(너트)와 만나지 않고, 25 − 21 = 4면 한 종류
      [['M6x20'], 4, 1], '20+22+25 M6x25→25 M6x20→20 M6x22→22 바꿈 0 막음 M6x20/M6x22/M6x25', '18+20+25 M6x25→25 M6x20→20 M6x22→18 바꿈 1 막음 M6x22',
    ]);
  });

  it('마주 보는 두 볼트를 함께 늘리면 부딪히는 길이는 고르지 않는다', () => {
    // 두 판이 50 떨어져 마주 보고, 저마다 뚫린 나사 구멍 10에 볼트 20. 끝 사이는 10이라 하나만 늘리면 9까지, 둘이면 더해서 9까지
    const k = new Kit();
    const wall = plate([40, 40, 10], [0, 0, through(2.4585, 10)]);
    k.add('왼쪽', wall, [0, 0, 0]).add('오른쪽', wall, [0, 0, -40]).add('M6x20', hexB(20), [0, 0, 10 - 20]).add('M6x20', hexB(20), [0, 0, -40 + 20], [0, 0, -1]);
    const r = read(k);
    const sum = (buy: number[]): number[] => r.plan({ ...SAID, held: 0.5 }, () => buy)[0]!.says.map((s) => s.to);
    expect([r.bolts.map((b) => Number(b.room!.ahead!.z.toFixed(3))), sum([24]), sum([25, 28]).every((v) => v === 25), sum([24, 28])]).toEqual([[30, 30], [24, 24], false, [24, 24]]);
  });
});

it('618차: 줄 위의 구간을 가장 적은 점으로 찌르고, 그 가운데 그대로 두는 볼트가 가장 많은 것을 고른다(모든 묶음과 견줌)', () => {
  let seed = 618;
  const R = (n: number): number => (seed = (seed * 48271) % 2147483647) % n;
  const bad: string[] = [];
  for (let t = 0; t < 150; t++) {
    const n = 2 + R(6);
    const spans = Array.from({ length: 1 + R(7) }, (): [number, number] => { const a = R(n); return [a, Math.min(n - 1, a + R(4))]; });
    const worth = Array.from({ length: n }, () => R(3));
    let best = [99, 0];
    for (let m = 1; m < 1 << n; m++) {
      const on = worth.flatMap((_, i) => (m & (1 << i) ? [i] : []));
      if (!spans.every(([a, b]) => on.some((i) => i >= a && i <= b))) continue;
      const sum = on.reduce((q, i) => q + worth[i]!, 0);
      if (on.length < best[0]! || (on.length === best[0] && sum > best[1]!)) best = [on.length, sum];
    }
    const got = stab(n, spans, worth);
    const sum = got.reduce((q, i) => q + worth[i]!, 0);
    if (got.length !== best[0] || sum !== best[1] || !spans.every(([a, b]) => got.some((i) => i >= a && i <= b))) bad.push(JSON.stringify([n, spans, worth, got, best]));
  }
  expect(bad).toEqual([]);
});

it('618차: 살 수 있는 길이의 글 · 이름의 강도 등급과 피치를 읽고, 두 가지로 읽히는 것은 읽지 않는다', () => {
  const say = (s: string): string => { const { list, bad } = readLengths(s, 1); return `${list.join(' ')}${bad.length ? ` ✗${bad.join(' ')}` : ''}`; };
  expect(['16, 20, 25', '25 16;20', '16,20,25', '12,5', '12.5,', '3/4 1-1/4', '15/16', '0 -5 a', ''].map(say)).toEqual(['16 20 25', '16 20 25', '16 20 25', ' ✗12,5', '12.5', '0.75 1.25', '0.9375', ' ✗0 -5 a', '']);
  expect(['M8x25 8.8', 'M8-10.9', 'ISO 4017 - M8 x 12.9', 'M8 x 25 A2-70', 'Hex bolt 1/4-20 x 1 Grade 5', 'M8x1x25', 'M8x1.25x25'].map((s) => [gradeOf(s), markOf(s, '').pitch].join('|'))).toEqual(['8.8|', '10.9|', '|', 'A2-70|', 'Grade 5|20 TPI', '|1', '|']);
  expect([alike(20, 20.01), alike(20, 20.1), alike(300, 300.05)]).toEqual([true, false, true]);
});

it('620차: 공구를 함께 보면, 늘렸을 때 소켓에 들지 않는 볼트는 그 길이를 빼고 고르고 까닭을 말한다', async () => {
  // 너트가 폭 24의 깊은 주머니에 있어 스패너는 들지 않고 소켓만 든다. 소켓 속 깊이 22: 너트 밑면에서 끝까지 22를 넘으면 안 된다
  const deep = plate([40, 40, 40], [0, 0, pts([3.3, 40], [3.3, 30], [10, 30], [10, 0])]);
  const k = new Kit().add('주머니', deep, [0, 0, -30]).add('너트', M6, [0, 0, -5.2]).add('가', hexB(20), [0, 0, 10 - 20]);
  k.add('판', clear(24), [80, 0, 0]).add('너트', M6, [80, 0, -5.2]).add('나', hexB(35), [80, 0, 24 - 35]);
  const r = read(k);
  const limits = { held: 1, clear: 1, least: 1, most: 40 };
  expect([r.plan(limits, () => [20, 35])[0]!.after, await r.tools(limits, [20, 35])]).toEqual([[35], { says: ['가 20→20 길이 35.0에서 공구가 나빠짐: 너트 쪽: 소켓 볼트 끝이 길어 소켓 속에 들지 않음: 3.0 모자람', '나 35→35'], runs: 3 }]);
});
