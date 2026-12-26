/**
 * 597차: 움직여 보기의 셈(src/app/movesweep.ts). 답은 만든 치수의 손셈이다. 걸림을 잘못 보기 쉬운 자리(맞닿아 미끄러짐 · 같은 지름의 구멍 · 가는 핀 · 모서리끼리 · 어긋난 축 · 한 바퀴 뒤 · 처음부터 겹친 것 …)를 하나씩 둔다.
 * 볼록한 몸체를 무작위로 놓아 삼각형 없이 다른 셈으로 견주는 것은 저장소 밖에서 한 번
 */
import { describe, expect, it } from 'vitest';
import { type Motion, type MotionAnswer, overlapsAt, sweep } from '../src/app/movesweep';
import { type Form, NONE, shift, through, write } from './comparecheck';
import { box, drilled, hexa } from './holeText';
import { type M, mulMM, rot } from './sameForms';
import { extrude, revolve, type Seg } from './solids';
import { readText, shapeOf, type Solid } from './wallcheck';

type V = [number, number, number];
interface Put {
  solid: Solid;
  at?: M;
  move?: true;
}
const RAD = Math.PI / 180;
const block = (...c: [number, number, number, number, number, number]): Solid => (w) => w.solid(hexa(w, box(...c)));
const circle = (r: number, x = 0, y = 0): Seg[] => [{ p: [x + r, y], arc: [x, y, true] }, { p: [x - r, y], arc: [x, y, true] }];
const rod = (r: number, z0: number, z1: number, x = 0, y = 0): Solid => (w) => extrude(w, [circle(r, x, y)], z0, z1);
const ball = (r: number): Solid => (w) => revolve(w, [{ p: [0, -r], arc: [0, 0, true] }, { p: [r, 0], arc: [0, 0, true] }, { p: [0, r] }]);
const plate = (z: number, r: number): Put => ({ solid: (w) => drilled(w, [40, 40, 5], [[20, 20, through(r, 5)]]), at: shift(-20, -20, z) });
/** 도는 원의 둘레에 선 핀 */
const pin = (deg: number, r = 2): Solid => rod(r, -10, 20, 40 * Math.cos(deg * RAD), 40 * Math.sin(deg * RAD));
const lever: Put = { move: true, solid: block(0, -3, 0, 50, 3, 6) };
/** 레버의 옆면(폭의 반 3)이 그 핀에 닿는 각 */
const side = (deg: number, r = 2): number => deg - Math.asin((3 + r) / 40) / RAD;

function load(parts: readonly Put[], form: Form = {}): Pick<Parameters<typeof sweep>[0], 'shapes' | 'moving' | 'mm'> {
  const list = [...parts.filter((p) => p.move), ...parts.filter((p) => !p.move)];
  const d = readText(write({ name: '조립', kids: list.map((p, i) => ({ name: `부품${i}`, solid: p.solid, at: p.at ?? NONE })) }, form));
  return { shapes: d.scene.meshes.map((m, k) => ({ ...shapeOf(d, k), closed: !!m.closed })), moving: parts.filter((p) => p.move).length, mm: 1 };
}
/** 각은 도로 묻고 답한다 */
function run(parts: readonly Put[], m: { turn?: V; at?: V; slide?: V; from?: number; to: number }, form: Form = {}): MotionAnswer {
  const k = form.scale ?? 1;
  const motion: Motion = m.turn ? { kind: 'turn', a: m.turn, o: (m.at ?? [0, 0, 0]).map((v) => v * k) as V } : { kind: 'slide', a: m.slide!, o: [0, 0, 0] };
  const u = m.turn ? RAD : k;
  const r = sweep({ ...load(parts, form), motion, from: (m.from ?? 0) * u, to: m.to * u });
  for (const s of [r.up, r.down]) for (const x of s?.hits ?? []) x.s /= u;
  return r;
}
/** 처음부터 겹치지 않은 짝에서 처음 걸리는 데(소수 셋째 자리) */
const first = (r: MotionAnswer, way: 'up' | 'down' = 'up'): number | null => {
  const x = r[way]!.hits.find((h) => !h.held);
  return x ? Number(x.s.toFixed(3)) : null;
};
const near3 = (v: number): number => Number(v.toFixed(3));

describe('597차 움직여 보기의 셈', () => {
  it('밀기: 맞닿아 미끄러지는 것은 걸림이 아니고, 가는 것도 건너뛰지 않으며, 모서리끼리 만나는 데를 안다', () => {
    const z: V = [0, 0, 1];
    const drawer: Put[] = [{ move: true, solid: block(0, 0, 0, 20, 8, 30) }, { solid: block(-5, 0, -10, 0, 8, 200) }, { solid: block(20, 0, -10, 25.0004, 8, 200) }, { solid: block(0, -5, -10, 20, 0, 200) }];
    const press = run([{ move: true, solid: rod(5.02, 0, 20) }, plate(0, 5), { solid: block(-20, -20, 50, 20, 20, 55) }], { slide: z, to: 60 });
    expect({
      '꼭 맞은 레일과 멈춤쇠': first(run([...drawer, { solid: block(5, 0, 65, 15, 3, 70) }], { slide: z, to: 100 })),
      '레일뿐': first(run(drawer, { slide: z, to: 100 })),
      '같은 지름의 구멍을 지나 0.05 작은 구멍에': first(run([{ move: true, solid: rod(5, 0, 30) }, plate(40, 5), plate(60, 4.95)], { slide: z, to: 100 })),
      '넓은 판이 지름 0.2의 핀에': first(run([{ move: true, solid: block(-50, -50, 0, 50, 50, 5) }, { solid: rod(0.1, -20, 20), at: mulMM(shift(3.3, 7.7, 77), rot(0, 90)) }], { slide: z, to: 100 })),
      '비켜선 두 공': first(run([{ move: true, solid: ball(6) }, { solid: ball(4), at: shift(5, 0, 40) }], { slide: z, to: 60 })),
      '모서리와 모서리': first(run([{ move: true, solid: block(-5, -5, -30, 5, 5, 30), at: mulMM(rot(0, 90), rot(2, 45)) }, { solid: block(-5, -5, -30, 5, 5, 30), at: mulMM(shift(0, 0, 50), mulMM(rot(1, 90), rot(2, 45))) }], { slide: z, to: 60 })),
      '앞이 맞닿아 있음': first(run([{ move: true, solid: block(0, 0, 0, 10, 10, 10) }, { solid: block(2, 2, 10, 30, 30, 25) }], { slide: z, to: 50 })),
      '억지로 끼운 핀은 갈라 두고 덮개에': [press.held.length, first(press)],
    }).toEqual({
      '꼭 맞은 레일과 멈춤쇠': 35, '레일뿐': null, '같은 지름의 구멍을 지나 0.05 작은 구멍에': 30, '넓은 판이 지름 0.2의 핀에': 71.9, '비켜선 두 공': near3(40 - Math.sqrt(75)), '모서리와 모서리': near3(50 - 10 * Math.SQRT2),
      '앞이 맞닿아 있음': 0, '억지로 끼운 핀은 갈라 두고 덮개에': [1, 30],
    });
  });

  it('돌리기: 옆면이 핀에 닿는 각, 한 바퀴 가까이 돈 뒤, 뒤쪽, 배율과 기울인 자리도 식과 같다', () => {
    const z: V = [0, 0, 1];
    const tilt = mulMM(shift(300, -20, 45), mulMM(rot(0, 37), rot(2, 71)));
    const leaf: Put = { move: true, solid: (w) => drilled(w, [40, 12, 6], [[6, 6, through(3, 6)]]), at: shift(-6, -6, 0) };
    const loose: Put = { ...leaf, solid: (w) => drilled(w, [40, 12, 6], [[6, 6, through(3.1, 6)]]) };
    const short: Put = { move: true, solid: block(10, -3, 0, 50, 3, 6) };
    const back = run([short, { solid: pin(-60) }], { turn: z, from: -90, to: 90 });
    expect({
      '옆면이 핀에': first(run([lever, { solid: pin(50) }], { turn: z, to: 180 })),
      '한 바퀴 가까이': first(run([short, { solid: pin(-20) }], { turn: z, to: 360 })),
      '뒤쪽만': [first(back), first(back, 'down')],
      '귀가 벽에': first(run([lever, { solid: block(-60, 30, 0, 60, 35, 6) }], { turn: z, to: 180 })),
      '편심 캠이 받이에': first(run([{ move: true, solid: rod(10, 0, 8, 4, 0) }, { solid: block(-30, 12, 0, 30, 20, 8) }], { turn: z, to: 90 })),
      '꼭 맞게 끼운 잎': first(run([leaf, { solid: rod(3, -10, 20) }], { turn: z, to: 360 })),
      // 축이 0.06 어긋난 잎은 구멍의 가운데가 2 · 0.06 · sin(각 ÷ 2)만큼 벗어나고, 틈 0.1을 다 쓰면 걸린다
      '어긋난 축': Math.abs(first(run([loose, { solid: rod(3, -10, 20) }], { turn: z, at: [0.06, 0, 0], to: 360 }))! - (2 * Math.asin(0.1 / 0.12)) / RAD) < 0.06,
      '기울인 자리와 배율': first(run([{ ...lever, at: tilt }, { solid: pin(50), at: tilt }], { turn: [0, 1, 2].map((i) => tilt.R[i]![2]!) as V, at: tilt.t as V, to: 180 }, { scale: 0.2 })),
    }).toEqual({
      '옆면이 핀에': near3(side(50)), '한 바퀴 가까이': near3(side(340)), '뒤쪽만': [null, near3(side(60))], '귀가 벽에': near3((Math.asin(30 / Math.hypot(50, 3)) - Math.atan(3 / 50)) / RAD), '편심 캠이 받이에': 30, '꼭 맞게 끼운 잎': null, '어긋난 축': true,
      '기울인 자리와 배율': near3(side(50)),
    });
  });

  it('가장 가까운 틈과 그 자세를 말하고, 멈춘 자세에서 겹친 것을 가른다', () => {
    const pass = run([{ move: true, solid: rod(5, 0, 10) }, { solid: rod(5, 0, 10, 40, 10.25) }], { slide: [1, 0, 0], to: 90 }).up!.near!;
    expect([near3(pass.d), Math.abs(pass.s - 40) < 0.3, pass.p.concat(pass.q).map((v) => Math.round(v))]).toEqual([0.25, true, [40, 5, expect.any(Number), 40, 5, expect.any(Number)]]);
    const q = { ...load([lever, { solid: pin(50) }]), motion: { kind: 'turn', a: [0, 0, 1], o: [0, 0, 0] } as Motion, from: 0, to: Math.PI };
    expect([40, 45, 55, 60].map((deg) => overlapsAt(q, deg * RAD, [[0, 1]]).length)).toEqual([0, 1, 1, 0]);
  });
});
