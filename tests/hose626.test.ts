/**
 * 626차: 호스와 케이블의 가운데 줄(hose.ts) · 부품까지의 틈(hosenear.ts) · 답(hoseask.ts). 식으로 답을 아는 줄과 부품으로만 본다.
 * 무작위 길과 상자 · 원기둥 · 구멍 난 판 · 원환의 견줌은 저장소 밖의 자(r626/hoserand)가 한다
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_DISPLAY, Fmt } from '../src/app/display';
import { type Cubic, longOf, pointAt, routeOf, type Stop, tightest } from '../src/app/hose';
import { type End, headText, judge, lineOf, newRun, type Run, sameSpot, talkOf, totals } from '../src/app/hoseask';
import { type HoseBody, HoseNear } from '../src/app/hosenear';
import { FACE_KINDS } from '../src/brep';
import type { V3 } from '../src/math';

const near = (a: number, b: number, by: number): boolean => Math.abs(a - b) <= by;
const run = (...l: [V3, V3?][]): Cubic[] => routeOf(l.map(([p, dir]): Stop => ({ p, ...(dir ? { dir } : {}) })))!;

describe('626차 가운데 줄', () => {
  it('곧은 줄의 길이는 두 점의 거리이고, 직각으로 도는 줄은 4분의 1 원에 가깝다. 두 점 사이에서만 급한 데를 놓치지 않는다', () => {
    const line = run([[0, 0, 0], [1, 0, 0]], [[250, 0, 0], [1, 0, 0]]);
    const turn = run([[0, 0, 0], [1, 0, 0]], [[100, 100, 0], [0, 1, 0]]);
    const back = run([[0, 0, 0], [1, 0, 0]], [[0, 100, 0], [-1, 0, 0]]);
    expect([near(longOf(line[0]!), 250, 1e-7), tightest(line[0]!).r, near(longOf(turn[0]!), 50 * Math.PI, 0.5), tightest(turn[0]!).r > 98 && tightest(turn[0]!).r < 101, tightest(back[0]!).r > 44]).toEqual([true, Infinity, true, true, true]);
    // 두 끝에서는 거의 곧고 가운데에서만 꺾이는 곡선: 포물선 꼴의 꼭대기 (t = ½)
    const sharp: Cubic = [[-100, 100, 0], [0, -32, 0], [0, -32, 0], [100, 100, 0]];
    const mid = pointAt(sharp, 0.5);
    const got = tightest(sharp);
    // 가운데의 기울기는 (150, 0), 둘째 미분은 (0, 792): 반지름 = 150² ÷ 792
    expect([mid, near(got.r, 22500 / 792, 0.04), got.r <= (22500 / 792) * (1 + 1e-9), near(got.t, 0.5, 1e-3)]).toEqual([[0, 1, 0], true, true, true]);
  });

  it('넣은 점을 모두 지나고 끝과 클램프의 쪽을 지키며, 점에서 꺾이지 않는다. 겹친 점은 짓지 않는다', () => {
    const at: [V3, V3?][] = [[[0, 0, 0], [0, 0, 1]], [[40, 10, 80]], [[90, 0, 60], [0.6, 0, -0.8]], [[160, 30, 0], [0, 0, -1]]];
    const r = run(...at);
    const way = (a: V3, b: V3): V3 => { const w = b.map((v, k) => v - a[k]!) as V3; const l = Math.hypot(...w); return w.map((v) => Number((v / l).toFixed(6)) + 0) as V3; };
    expect([r.length, r.every((q, i) => q[0].every((v, k) => near(v, at[i]![0][k]!, 1e-9)) && q[3].every((v, k) => near(v, at[i + 1]![0][k]!, 1e-9))), way(r[0]![0], r[0]![1]), way(r[2]![0], r[2]![1]), way(r[2]![2], r[2]![3]), way(r[0]![2], r[0]![3]).join() === way(r[1]![0], r[1]![1]).join()]).toEqual([3, true, [0, 0, 1], [0.6, 0, -0.8], [0, 0, -1], true]);
    expect(routeOf([{ p: [0, 0, 0], dir: [1, 0, 0] }, { p: [0, 0, 0] }, { p: [9, 0, 0], dir: [1, 0, 0] }])).toBeNull();
  });
});

/** z축 원기둥(바닥 0) — m각으로 나눈 그물과 면 표 */
function drum(r: number, h: number, m: number, part: string, move: V3): HoseBody {
  const [P, S, K, X]: [number[], number[], number[], number[]] = [[], [0], [], []];
  const at = (i: number, z: number): V3 => [r * Math.cos((i * 2 * Math.PI) / m), r * Math.sin((i * 2 * Math.PI) / m), z];
  const face = (kind: string, x: number[]): void => { S.push(P.length / 9); K.push((FACE_KINDS as readonly string[]).indexOf(kind)); X.push(...x); };
  for (let i = 0; i < m; i++) P.push(...at(i, 0), ...at(i + 1, 0), ...at(i + 1, h), ...at(i, 0), ...at(i + 1, h), ...at(i, h));
  face('cylinder', [r, 0, 0, 0, 1, 0, 0, 0]);
  for (const z of [0, h]) {
    for (let i = 0; i < m; i++) P.push(0, 0, z, ...at(i, z), ...at(i + 1, z));
    face('plane', [0, 0, 0, 0, z ? 1 : -1, 0, 0, z]);
  }
  return { part, positions: Float32Array.from(P), closed: true, matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, ...move, 1], table: { triStart: S, kinds: K, params: X } };
}
const ask = (bodies: HoseBody[], lines: Parameters<HoseNear['answer']>[0], on = bodies.map((_, i) => i)): ReturnType<HoseNear['answer']> => new HoseNear({ bodies, names: FACE_KINDS, mm: 1 }).answer(lines, on);
const straight = (x: number, od: number | null, room: number | null, part?: string): Parameters<HoseNear['answer']>[0][number] => ({ stops: [{ p: [x, 0, -50], dir: [0, 0, 1], ...(part ? { part } : {}) }, { p: [x, 0, 150], dir: [0, 0, 1] }], od, room });

describe('626차 부품까지의 틈', () => {
  it('성기게 나눈 원기둥의 배를 스치는 줄도 식의 반지름으로 재고, 지름의 반을 뺀다', () => {
    // 여덟 모로 나눈 반지름 20: 귀와 귀 사이(22.5°)에서는 그물이 1.5 mm나 안으로 들어가 있다
    const a = Math.PI / 8;
    const body = drum(20, 100, 8, 'A', [0, 0, 0]);
    const gap = (d: number, od: number): number => ask([body], [{ stops: [{ p: [d * Math.cos(a), d * Math.sin(a), -50], dir: [0, 0, 1] }, { p: [d * Math.cos(a), d * Math.sin(a), 150], dir: [0, 0, 1] }], od, room: 0 }])[0]!.near![0]!.gap;
    const got = [gap(25.5, 10), gap(25, 10), gap(24.5, 10)];
    expect([near(got[0]!, 0.5, 5e-3) && got[0]! <= 0.5, got[1]! <= 0 && got[1]! > -5e-3, near(got[2]!, -0.5, 5e-3)]).toEqual([true, true, true]);
  });

  it('둘 틈보다 가까운 것은 모두, 아니면 가장 가까운 것 하나를 적는다. 끝이 붙은 부품은 닿은 데를 빼고 재고, 속으로 들어가면 닿은 것이다', () => {
    const bodies = [drum(20, 100, 24, 'A', [0, 0, 0]), drum(5, 100, 24, 'B', [60, 0, 0]), drum(5, 300, 24, 'C', [90, 0, -100])];
    const list = (x: ReturnType<typeof ask>): [number, number][] => x[0]!.near!.map((n) => [n.body, Math.round(n.gap * 10) / 10]);
    const held = [{ ...straight(0, 6, 1, 'A'), stops: [{ p: [0, 0, 100] as V3, dir: [0, 0, 1] as V3, part: 'A' }, { p: [0, 0, 220] as V3, dir: [0, 0, 1] as V3 }] }];
    const into = [{ ...held[0]!, stops: [{ p: [0, 0, 100] as V3, dir: [0, 0, -1] as V3, part: 'A' }, { p: [0, 0, 20] as V3, dir: [0, 0, -1] as V3 }] }];
    expect([list(ask(bodies, [straight(40, 10, 11)])), list(ask(bodies, [straight(40, 10, 2)])), ask(bodies, [straight(40, null, 2)])[0]!.near, list(ask(bodies, held))[0]![1] > 0, ask(bodies, into)[0]!.near![0]!.within, list(ask(bodies, [straight(40, 10, 11)], [2]))])
      .toEqual([[[1, 10]], [[1, 10]], null, true, true, [[2, 40]]]);
  });

  it('다른 줄과 제 몸에 닿는 것을 말하고, 곧은 줄은 제 몸에 가깝다고 하지 않는다', () => {
    const [a, b] = ask([], [straight(0, 10, 0), straight(12, 10, 0)]);
    // 지름 10인 줄이 폭 9로 되돌아온다
    const loop = ask([], [{ stops: [{ p: [0, 0, 0], dir: [1, 0, 0] }, { p: [200, 4.5, 0], dir: [0, 1, 0] }, { p: [0, 9, 0], dir: [-1, 0, 0] }], od: 10, room: 0 }])[0]!;
    expect([near(a!.others[0]!.gap, 2, 2e-3), b!.others[0]!.line, a!.self, loop.self!.gap < 0]).toEqual([true, 0, null, true]);
  });
});

describe('626차 답과 자를 길이', () => {
  const end = (p: V3, dir: V3, name = 'A'): End => ({ face: { mesh: name, step: 1, name, kind: 'plane', at: p, dir }, part: name, name, p, dir, kind: 'flat' });
  const d = { scene: { units: 'mm' } } as Parameters<typeof talkOf>[0];
  const t = talkOf(d, new Fmt('mm', { ...DEFAULT_DISPLAY, decimals: 1 }, 'ko-KR'));
  const answer = (r: Run, bodies: HoseBody[] = []): ReturnType<typeof judge> => judge(r, ask(bodies, [lineOf(r)!])[0]!, t, (i) => bodies[i]!.part, ['줄 1']);
  const made = (more: Partial<Run>): Run => ({ ...newRun(), from: end([0, 0, 0], [1, 0, 0]), to: end([100, 100, 0], [0, -1, 0], 'B'), ...more });

  it('비운 값이 드는 답은 내지 않고 무엇이 비었는지 말한다. 모두 넣어야 걸리는 데가 없다고 한다', () => {
    const none = answer(made({}));
    const some = answer(made({ od: 10, grips: [20, 15], spare: 3 }));
    const all = answer(made({ od: 10, grips: [20, 15], spare: 3, bend: 60, room: 2 }));
    expect([none.cut, none.near, none.blank.length, headText(none), some.blank.length, headText(some), headText(all), all.bad]).toEqual([null, null, 3, '본 것에서는 걸리는 데가 없지만, 답하지 못한 것이 있습니다', 2, '본 것에서는 걸리는 데가 없지만, 답하지 못한 것이 있습니다', '넣은 값으로 본 것에서는 걸리는 데가 없습니다', []]);
    // (4분의 1 원 + 20 + 15) × 1.03, 올림
    const want = (longOf(routeOf([{ p: [0, 0, 0], dir: [1, 0, 0] }, { p: [100, 100, 0], dir: [0, 1, 0] }])![0]!) + 35) * 1.03;
    expect([near(all.cut!, want, 1e-9), t.upNum(all.cut!) >= want, t.upNum(all.cut!) - want < 0.1, t.up(10), t.up(10.01), t.down(9.99)]).toEqual([true, true, true, '10 mm', '10.1 mm', '9.9 mm']);
  });

  it('굽힘 반지름은 재는 데에 맞춰 견주고, 지름마다 적힌 길이를 더한다', () => {
    const r = { od: 30, grips: [0, 0], spare: 0, bend: 90, room: 0 } as const;
    const [inner, mid] = [answer(made({ ...r, grips: [0, 0], by: 'in' })), answer(made({ ...r, grips: [0, 0], by: 'mid' }))];
    expect([inner.bad.length, inner.bad[0]!.text.startsWith('구간 1에서 굽힘 반지름이 '), near(inner.tight.r, mid.tight.r - 15, 1e-9), mid.bad.length]).toEqual([1, true, true, 0]);
    const runs = [10, 12, 10 * (1 + 1e-9), 10].map((od, i) => made({ od, many: i + 1 }));
    const cuts = [100.01, 50, 20.04, null].map((cut) => ({ ...mid, cut }));
    expect(totals(runs, cuts, t)).toEqual({ list: [{ od: 10, cut: 100.1 + 3 * 20.1, many: 4 }, { od: 12, cut: 100, many: 2 }], left: 1 });
    expect(sameSpot(lineOf(made({ via: [{ p: [0, 0, 0], dir: null, part: '', name: '' }] }))!)).toBe(1);
  });
});
