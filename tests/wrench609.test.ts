/**
 * 609차: 볼트를 조일 공구가 들어가고 도는지(src/app/wrench.ts · wrenchask.ts). 답은 지은 치수의 손셈이다. 무작위 견줌(조립 수백 개를 삼각형을 보지 않는 자로)은 저장소에 넣지 않고 따로 돌렸다
 */
import { describe, expect, it } from 'vitest';
import { blocked, runs, tidy, wingOf } from '../src/app/wrench';
import { keySize } from '../src/app/wrenchask';
import { cap, nut, screw, stem } from './fastcheck';
import { Kit, plate, rod, through } from './fitcheck';
import { pts } from './solids';
import { reach, words } from './wrenchcheck';

const hexB = (l: number) => screw({ stem: stem(8, l), hex: { s: 13, k: 5.3 } });
const hexIn = (l: number, k = 8) => screw({ stem: stem(8, l), head: cap(l, 6.5, k), drive: { s: 6, deep: 4 } });
const M8 = nut(13, 6.647, 6.8);
const block = (x: number, y: number, z: number) => plate([x, y, z]);
const tap = (...at: [number, number][]) => plate([90, 60, 30], ...at.map(([x, y]): [number, number, ReturnType<typeof pts>] => [x, y, pts([3.3235, 30], [3.3235, 15], [0, 13.5])]));
const lid = (...at: [number, number][]) => plate([90, 60, 10], ...at.map(([x, y]): [number, number, ReturnType<typeof through>] => [x, y, through(4.5, 10)]));
/** 두 판을 볼트와 너트로: 머리 밑이 z = 20, 너트가 0 ~ −6.8 */
const pair = (l = 30): Kit => new Kit().add('판A', plate([60, 60, 10], [0, 0, through(4.5, 10)])).add('판B', plate([60, 60, 10], [0, 0, through(4.5, 10)]), [0, 0, 10]).add('너트', M8, [0, 0, -6.8]).add('볼트', hexB(l), [0, 0, 20 - l]);
/** 탭 구멍에 박은 볼트: 머리 밑이 z = 40 */
const tapped = (...more: [number, number][]): Kit => new Kit().add('밑', tap([0, 0], ...more)).add('판', lid([0, 0], ...more), [0, 0, 30]);

describe('609차 조일 공구', () => {
  it('도는 자루가 막히는 구간은 식으로 풀고, 이음매를 넘는 구간은 하나로 센다', () => {
    const deg = (a: [number, number][]): string[] => runs(a).map((r) => `${((r.from * 180) / Math.PI).toFixed(3)}+${((r.size * 180) / Math.PI).toFixed(3)}`);
    const bar = wingOf([[0, -5], [100, -5], [100, 5], [0, 5]]);
    // x = 80의 벽: 자루의 귀 (100, ±5)가 닿는 데까지 — acos(80 / √10025) + asin(5 / √10025)
    const wall = blocked([[80, -500], [90, -500], [90, 500], [80, 500]], 80, bar);
    const half = ((Math.acos(80 / Math.sqrt(10025)) + Math.atan2(5, 100)) * 180) / Math.PI;
    expect([deg(wall), deg(blocked([[60, 0]], 60, bar)), blocked([[101, 0], [120, 0], [120, 9]], 101, bar), deg(tidy([[-0.2, 0.1], [0.05, 0.3], [6.1, 6.2]]))]).toEqual([
      [`${(360 - half).toFixed(3)}+${(2 * half).toFixed(3)}`], [`${(360 - (Math.asin(5 / 60) * 180) / Math.PI).toFixed(3)}+${((Math.asin(5 / 60) * 360) / Math.PI).toFixed(3)}`], [], ['348.541+28.648'],
    ]);
  });

  it('덮개처럼 축을 덮은 판의 삼각형 사이에 실금만 한 빈 각을 남기지 않는다', () => {
    const bar = wingOf([[0, -5.5], [47.7, -5.5], [47.7, 5.5], [0, 5.5]]);
    const left = Array.from({ length: 300 }, (_, i) => {
      // 온 자루보다 넓은 네모를 돌리고 비켜 놓아 두 삼각형으로 나눈다
      const [c, q] = [Math.cos(i * 0.37), Math.sin(i * 0.37)];
      const at = ([[-300, -200], [300, -200], [300, 200], [-300, 200]] as const).map(([x, y]): [number, number] => [x * c - y * q + 40 * Math.sin(i), x * q + y * c + 40 * Math.cos(2 * i)]);
      const near = (l: [number, number][]): number => (l.every(([x, y], k) => (l[(k + 1) % 3]![0] - x) * (0 - y) - (l[(k + 1) % 3]![1] - y) * (0 - x) > 0) ? 0 : 1e-3);
      const [a, b] = [[at[0]!, at[1]!, at[2]!], [at[0]!, at[2]!, at[3]!]];
      return tidy([...blocked(a, near(a), bar), ...blocked(b, near(b), bar)]).length;
    }).filter((n) => n !== 1);
    expect(left).toEqual([]);
  });

  it('619차: 길이를 바꿔 본 답은 그 길이로 지은 조립의 답과 같다: 소켓 속에 들지 않는 끝, 볼트를 꺼낼 자리, 옆 볼트의 공구를 막는 끝', () => {
    const [x, back]: [[number, number, number], [number, number, number]] = [[1, 0, 0], [-1, 0, 0]];
    // 머리 밑 20에서 위로 50에 덮개(머리 5.3을 빼면 44.7까지 꺼냄). 옆에서 누워 들어오는 볼트의 끝은 −80 + 길이
    const build = (long: number, side: number): Kit =>
      pair(long).add('덮개', block(300, 300, 5), [0, 0, 70]).add('벽', plate([30, 30, 10], [0, 0, through(3.3235, 10)]), [-70, 0, 40], x, [0, 0, 1]).add('옆', hexB(side), [-80 + side, 0, 40], back, [0, 0, 1]);
    const got = reach(build(30, 30), {}, { to: { 볼트: 60, 옆: 84 } });
    const want = reach(build(60, 84));
    const now = reach(build(30, 30));
    const all = (g: ReturnType<typeof reach>): string[] => ['볼트', '옆'].map((n) => words(g, n));
    expect(all(got)).toEqual(all(want));
    expect([now.of('볼트').ends[0]!.path.ok, got.of('볼트').ends[0]!.path, got.of('볼트').ends[1]!.tools[0]!.why, Number(got.of('볼트').ends[1]!.tools[0]!.by!.toFixed(3))]).toEqual([true, { ok: false, why: 'lift', hits: got.of('볼트').ends[0]!.path.hits }, 'deep', 18]);
    expect(got.of('볼트').ends[0]!.path.hits.map(got.name).sort()).toEqual(['덮개', '옆']);
  });

  it('트인 데 · 벽 · 덮개 · 우물에서 되는 공구와, 안 되면 무엇에 얼마나 막히고 무엇을 얼마로 바꾸면 되는지', () => {
    const two = 'socket 됨 360, spanner 됨 360';
    expect([
      words(reach(pair()), '볼트'),
      // 머리 위 60에 덮개: 소켓 38 + 라쳇 25 + 들어 올릴 5.3 = 68.3
      words(reach(pair().add('덮개', block(600, 600, 5), [0, 0, 80])), '볼트'),
      // 너트 밑에 바닥이 4.2: 소켓은 빼낼 데가 없고, 스패너는 옆으로 끼운다. 너트를 끼울 데가 없어 바닥은 나중이다
      words(reach(pair().add('바닥', block(600, 600, 5), [0, 0, -16])), '볼트'),
      // 우물 Ø24: 소켓 Ø21.5 + 여유 1은 들고, 스패너 머리 30.5는 3.75 겹친다
      words(reach(tapped().add('우물', plate([90, 60, 30], [0, 0, through(12, 30)]), [0, 0, 40]).add('볼트', hexB(22), [0, 0, 18])), '볼트'),
      // 끝이 40 나온 볼트: 소켓 속 22에 18 모자란다
      words(reach(pair(60)), '볼트').split(' | ')[2],
    ]).toEqual([
      `yes | ${two} | ${two}`,
      `yes | socket lift 0 −8.3(덮개) {long 29.6}, spanner 됨 360 | ${two}`,
      `before | 뒤에 놓을 것 바닥 | ${two} | 길 lift(바닥), socket lift 0 −62(바닥), spanner 됨 360 | → ${two} / ${two}`,
      'yes | socket 됨 360, spanner seat 0 −3.8(우물)',
      'socket deep 0 −18 {deep 40}, spanner 됨 360',
    ]);
  });

  it('들어 올리지 못해도 스패너는 옆으로 끼운다. 끼울 수 있는 각이 좁으면 돌 자리가 넓어도 된다고 하지 않는다', () => {
    // 덮개가 머리 밑에서 8 위: 두께 6.5인 스패너만 든다. 둘레 250은 막히고 +X 쪽에 비스듬한 자루가 겨우 지나는 틈(y −20 ~ 56), 그 옆에 자루가 −4° 밑으로 가지 못하게 하는 상자
    const room = (gap: boolean): string => {
      const k = tapped().add('볼트', hexB(22), [0, 0, 18]).add('덮개', block(900, 900, 5), [0, 0, 48]);
      for (const [i, [x, y, w, h]] of ([[-300, 0, 100, 700], [0, 300, 500, 100], [0, -300, 500, 100], [300, 221, 100, 330], [300, -185, 100, 330]] as const).entries()) k.add(`벽${i}`, block(w, h, 7.9), [x, y, 40]);
      return words(reach((gap ? k : k.add('마개', block(100, 90, 7.9), [300, 18, 40])).add('상자', block(220, 40, 7.9), [130, -40, 40])), '볼트').split(' | ').find((x) => x.includes('spanner'))!.split(', ').find((x) => x.startsWith('spanner'))!;
    };
    // 턱이 자루에서 15° 틀어져 +15°에서만 들어간다: 2° 남짓 움직일 틈뿐이라 다시 끼울 수 없다
    expect([room(true).replace(/\(.*/, ''), room(false).startsWith('spanner lift 0')]).toEqual([expect.stringMatching(/^spanner again [123](\.\d)?$/), true]);
  });

  it('이웃 볼트보다 먼저 조여야 하는 것과 서로 먼저여야 하는 것을 가린다', () => {
    // 키가 12인 육각 홈 볼트가 16 옆에: 소켓 반지름 10.75 + 0.5가 벽까지의 9.5를 1.8 넘는다. 육각 렌치는 위에서 들어가므로 나중에 조인다
    const tall = tapped([16, 0]).add('볼트', hexB(22), [0, 0, 18]).add('이웃', hexIn(22, 12), [16, 0, 18]);
    const g = reach(tall);
    // 같은 볼트 둘이 17 떨어져 있으면 뒤에 조일 것은 늘 막힌다
    const twin = (): Kit => tapped([17, 0]).add('볼트', hexB(22), [0, 0, 18]).add('이웃', hexB(22), [17, 0, 18]);
    expect([words(g, '볼트'), words(g, '이웃'), g.order.map((i) => g.name(g.t.joints[i]!.bolt.seat)), words(reach(twin()), '볼트').split(' | ').slice(0, 2), reach(twin()).order]).toEqual([
      'order | 뒤에 이웃 | socket seat 0 −1.8(이웃) {wide 17.9}, spanner seat 0 −6.3(이웃) | → socket 됨 360, spanner 됨 360', 'yes | keyShort 됨 360, keyLong 됨 360', ['볼트', '이웃'], ['no 매듭', '뒤에 이웃'], [],
    ]);
  });

  it('육각 렌치의 두 팔, 공구를 모르는 머리, 인치 · 거울에 비친 자리', () => {
    const one = (solid: Parameters<Kit['add']>[1], tools = {}): string => words(reach(tapped().add('볼트', solid, [0, 0, 18]), tools), '볼트');
    const s = 1 / 25.4;
    const inch = new Kit('inch').add('밑', plate([90 * s, 60 * s, 30 * s], [0, 0, pts([3.3235 * s, 30 * s], [3.3235 * s, 15 * s], [0, 13.5 * s])])).add('판', plate([90 * s, 60 * s, 10 * s], [0, 0, through(4.5 * s, 10 * s)]), [0, 0, 30 * s]).add('볼트', screw({ stem: stem(8 * s, 22 * s), hex: { s: 13 * s, k: 5.3 * s } }), [0, 0, 18 * s]).add('벽', block(10 * s, 200 * s, 60 * s), [25 * s, 0, 40 * s]);
    const wall = (): Kit => tapped().add('볼트', hexB(22), [0, 0, 18]).add('벽', block(10, 200, 60), [25, 0, 40]);
    expect([
      // 짧은 팔 9: 홈 4 + 굵기 6이 필요하다
      one(hexIn(22), { in: { 6: { long: 96, short: 9 } } }), one(screw({ stem: stem(8, 22), head: cap(22, 6.5, 5), drive: { s: 9, t: 2, deep: 2 } })), one(screw({ stem: stem(8, 22), head: cap(22, 6.5, 5) })),
      words(reach(inch), '볼트') === words(reach(wall(), {}, { mirror: true }), '볼트'), words(reach(wall()), '볼트'), keySize(5.5),
    ]).toEqual(['yes | keyShort short 0 −1 {short 10}, keyLong 됨 360', 'yes | driver 됨 360', 'unknown | plain', true, expect.stringMatching(/^yes \| socket 됨 1\d\d(\.\d)?, spanner 됨 1\d\d(\.\d)?$/), { long: 90.5, short: 35.5 }]);
  });

  it('610차: 육각이 아닌 홈은 곧은 드라이버로 — 날대와 손잡이가 들어가는지, 하나만 바꾸면 되는 치수', () => {
    // 홈 9 × 2, 깊이 2. 머리 위(축에서 45.0)에 놓인 것: 홈의 바닥(43)에서 날대 100 + 손잡이 105 = 248, 빼려면 2를 더
    const slot = screw({ stem: stem(8, 22), head: cap(22, 6.5, 5), drive: { s: 9, t: 2, deep: 2 } });
    const by = (kit: (k: Kit) => Kit, tools = {}): string => words(reach(kit(tapped().add('볼트', slot, [0, 0, 18])), tools), '볼트');
    const size = { blade: 6, reach: 100, grip: 32, hand: 105 };
    const got = [
      by((k) => k, { rec: { 9: size } }),
      // 홈의 바닥에서 60 높이까지 선 벽이 축에서 12: 손잡이(반지름 16)는 벽 위에 있다
      by((k) => k.add('벽', block(10, 60, 60), [17, 0, 40]), { rec: { 9: size } }),
      // 벽이 손잡이의 높이까지(200) 섰다: 반지름 16 + 0.5가 12에 걸림 → 손잡이 지름은 2 × (12 − 0.5) = 23보다 작게, 아니면 날대를 200 − 43 = 157보다 길게
      by((k) => k.add('벽', block(10, 60, 160), [17, 0, 40]), { rec: { 9: size } }),
    ];
    expect(got).toEqual(['yes | driver 됨 360', 'yes | driver 됨 360', 'before | 뒤에 놓을 것 벽 | driver seat 0 −4.5(벽) {reach 157.2, grip 22.9} | → driver 됨 360']);
  });

  it('둥근 기둥은 현만큼 부풀려 보아, 닿는 공구를 된다고 하지 않는다', () => {
    // 반지름 30 기둥의 옆이 축에서 11.2: 소켓 반지름 10.75 + 0.5 = 11.25가 걸린다. 나눈 삼각형으로만 보면 그보다 멀다
    const near = (gap: number): string => words(reach(tapped().add('볼트', hexB(22), [0, 0, 18]).add('기둥', rod(30, 60), [30 + gap, 0, 40]), { handleThick: 20 }), '볼트').split(' | ').find((x) => x.startsWith('socket'))!.slice(0, 10);
    expect([near(11.2), near(12.2)]).toEqual(['socket sea', 'socket 됨 2']);
  });
});
