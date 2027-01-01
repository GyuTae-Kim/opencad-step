/**
 * 607차: 판금을 절곡기에서 접는 차례(src/app/foldorder.ts)와 그 그림(foldpic.ts). 답을 손으로 아는 꼴에서 되는 차례 · 까닭 · 백게이지의 거리를 견준다. 표의 모양을 앱과 따로 접어 견준 것(무작위)은 README의 607차 문단에 있다
 */
import { describe, expect, it } from 'vitest';
import { type Brake, followOrder, sideView, sizeAfter } from '../src/app/foldorder';
import { gaugeText } from '../src/app/foldask';
import { gapOf } from '../src/app/foldhull';
import { paintOrder, solidPic } from '../src/app/foldpic';
import { benchOf, flange, K, solve, stepOf, whyOf } from './foldcheck';
import { line, type Panel, rectangle } from './sheetText';

const box = (w: number, d: number, ...bends: NonNullable<Panel['bends']>): Panel => ({ ring: rectangle(w, d), bends });
/** 두께 1.5 · 안쪽 반지름 2인 90°의 펼친 길이의 반 */
const HALF = (Math.PI / 4) * (2 + K * 1.5);
/** 굽힘선에서 거기까지 평평한 v. 이미 접은 날개에 대면 반지름과 두께만큼 더 */
const flat = (v: number): string => (v + HALF).toFixed(1).replace(/\.0$/, '');
const over = (v: number): string => flat(v + 3.5);
const lip = (h: number, up = true): Parameters<typeof flange>[3] => ({ bends: [flange(2, 200, h, { up })] });
const four = (h: number): Panel => box(200, 150, ...[0, 1, 2, 3].map((e) => flange(e, e % 2 ? 150 : 200, h)));

describe('607차 접는 차례', () => {
  it('손으로 아는 꼴: 되는 차례와 백게이지, 안 되는 까닭', () => {
    const cases: [name: string, root: Panel, m: Partial<Brake>, want: string[]][] = [
      ['ㄱ', box(100, 60, flange(2, 100, 30)), {}, [`위 ${flat(30)}`]],
      // 둘째는 이미 접은 날개의 바깥 면에 댄다
      ['ㄷ', box(200, 100, flange(0, 200, 30), flange(2, 200, 30)), {}, [`위 ${flat(30)}`, `위 ${over(100)}`]],
      ['좁고 깊은 ㄷ', box(200, 60, flange(0, 200, 60), flange(2, 200, 60)), {}, [`위 ${flat(60)}`, '남음 punch 도중']],
      // 이미 접은 날개를 앞(물러난 쪽)에 두고, 뒤에는 접을 날개의 끝을 댄다
      ['좁고 깊은 ㄷ을 거위목으로', box(200, 60, flange(0, 200, 60), flange(2, 200, 60)), { punch: 'goose' }, [`위 ${flat(120 + 2 * HALF)}`, `위 ${flat(60)}`]],
      ['단차', box(200, 60, flange(0, 200, 30), flange(2, 200, 30, { up: false })), {}, [`아래 ${flat(30)}`, `위 뒤집기 ${flat(30)}`]],
      // 뒤집으면 먼저 접은 날개가 다이 위(18 < 20)에 온다
      ['좁은 단차', box(200, 18, flange(0, 200, 30), flange(2, 200, 30, { up: false })), {}, [`위 ${flat(30)}`, '남음 die 처음부터']],
      // 립을 날개보다 먼저 접는다
      ['립이 있는 ㄷ', box(200, 100, flange(0, 200, 40, lip(12)), flange(2, 200, 40, lip(12))), {}, [`위 ${flat(12)}`, `위 ${over(40)}`, `위 ${over(140 + 2 * HALF)}`, `위 ${over(100)}`]],
      // 뒤집은 뒤에는 아래로 접힌 챙의 바깥 면에 손가락을 낮춰 댄다
      ['모자', box(200, 60, flange(0, 200, 30, lip(20, false)), flange(2, 200, 30, lip(20, false))), {}, [`아래 ${flat(20)}`, `아래 ${over(120 + 4 * HALF)}`, `위 뒤집기 ${over(30)}(낮춤)`, `위 ${over(60)}`]],
      // 마주 보는 둘을 이어 접고 한 번만 돌린다
      ['상자', four(40), {}, [`위 ${flat(40)}`, `위 ${over(150)}`, `위 90° ${flat(40)}`, `위 ${over(200)}`]],
      // 둘째는 접은 날개(150)보다 길게 남은 양옆 날개의 끝(100씩)에 댄다. 끝의 날개는 45°로 서면 펀치 위의 램에 닿는다
      ['깊은 상자', four(100), {}, [`위 ${flat(100)}`, `위 ${flat(200)}`, '남음 ram 도중', '남음 ram 도중']],
      // 90°에서 어깨가 닿는 자리: V 12의 반에서 바깥 반지름 3.5 ÷ √2를 뺀 것의 √2배
      ['짧은 날개', box(200, 100, flange(2, 200, 4)), {}, [`남음 어느 때도 short ${flat(4)} < ${flat(6 * Math.SQRT2 - 3.5)}`]],
      ['뾰족한 굽힘', box(200, 100, flange(2, 200, 40, { angle: 2.2 })), {}, ['남음 어느 때도 tip 53.9 < 88']],
      ['긴 굽힘', box(200, 100, flange(2, 200, 40)), { long: 150 }, ['남음 어느 때도 long 200 < 150']],
      ['큰 반지름', box(200, 100, flange(2, 200, 40, { r: 10 })), {}, ['남음 어느 때도 round 10 < 12']],
      ['한 줄에 놓인 두 날개는 한 번에', box(200, 100, flange(2, 70, 30), flange(2, 70, 30, { at: 130 })), {}, [`위 ${flat(30)}`]],
    ];
    const got = cases.map(([name, root, m]) => {
      const a = solve(benchOf(root, 1.5, m));
      return [name, [...a.steps.map(stepOf), ...a.left.map((x) => `남음 ${x.never ? '어느 때도 ' : ''}${whyOf(x.stuck!)}`)]];
    });
    expect(got).toEqual(cases.map(([name, , , want]) => [name, want]));
  });

  it('판끼리 만나는 것, V 홈 안의 구멍, 어깨가 받치지 않는 몫', () => {
    // 맞은편의 립(높이 60)이 이쪽까지 덮는데, 이쪽 날개의 두 팔은 그보다 높다. 펀치가 지날 데는 따냈다
    const arms = line([0, 0], [40, 0], [40, 12], [100, 12], [100, 80], [-60, 80], [-60, 12], [0, 12]);
    const roof = line([0, 0], [200, 0], [200, 135], [140, 135], [140, 30], [60, 30], [60, 135], [0, 135]);
    const b = benchOf(box(200, 120, flange(0, 40, 80, { at: 80, panel: { ring: arms } }), flange(2, 200, 60, { bends: [flange(2, 200, 135, { panel: { ring: roof } })] })), 1, { high: 250 });
    const at = (up: number): number => b.sheet.groups.findIndex((g) => Math.abs(g.parts.length && b.sheet.bends[g.bends[0]!]!.runs[0]![1] - b.sheet.bends[g.bends[0]!]!.runs[0]![0] - up) < 0.1);
    const arm = at(40);
    const rest = b.sheet.groups.map((_, i) => i).filter((i) => i !== arm);
    const roofed = rest.reduce((n, i) => n | (1n << BigInt(i)), 0n);
    expect([b.try(0n, arm, 1).stuck, whyOf(b.try(roofed, arm, 1).stuck!)]).toEqual([null, 'sheet 도중']);

    const holes = solve(benchOf({ ring: rectangle(200, 100), holes: [{ c: [50, 95], r: 3 }, { c: [120, 80], r: 3 }], bends: [flange(2, 200, 30)] }, 1.5)).steps[0]!;
    expect([holes.holes, holes.hole]).toEqual([1, expect.closeTo(2 + HALF, 1)]);
    // 끝이 40 mm 비스듬히 깎인 날개: 어깨가 닿는 줄(5 mm 남짓)까지 깎인 만큼
    const cut = solve(benchOf(box(200, 100, flange(2, 200, 30, { panel: { ring: line([0, 0], [200, 0], [160, 30], [0, 30]) } })), 1.5)).steps[0]!;
    expect([cut.stuck, cut.bare, cut.gauge]).toEqual([null, expect.closeTo((40 / 30) * (6 * Math.SQRT2 - 3.5), 1), expect.closeTo(30 + HALF, 1)]);
  });

  it('618차: 옆에서 본 볼록한 그림의 귀가 반올림으로 겹쳐도, 거울에 비쳐도 사이를 같게 잰다', () => {
    // 네모의 밑변에서 2 떨어진 마름모. 둘째 귀가 1e-13만큼 밖으로 겹쳤다
    const box2 = [0, 0, 10, 0, 10, -1e-13, 10, 5, 0, 5];
    const kite = Float64Array.of(5, -2, 2, -5, 5, -8, 8, -5);
    const flip = (l: readonly number[]): Float64Array => Float64Array.from(l, (v, i) => (i % 2 ? v : -v));
    expect([gapOf(Float64Array.from(box2), kite), gapOf(kite, Float64Array.from(box2)), gapOf(flip(box2), flip([...kite]))].map((v) => Number(v.toFixed(9)))).toEqual([2, 2, 2]);
    // 8 mm 떨어진 램에 닿는다고 하던 판(무작위의 씨 700003): 높이 42.4인 날개는 90°에서도 램 밑면까지 8.8 mm가 남는다
    const b = benchOf(box(205.4, 42.8, flange(0, 205.4, 42.4, { r: 4 }), flange(1, 42.8, 57.5, { r: 4, bends: [flange(2, 42.8, 12.7, { r: 4 })] }), flange(2, 205.4, 49.3, { r: 4, angle: Math.PI / 6, bends: [flange(2, 205.4, 20.2, { r: 4, up: false })] }), flange(3, 42.8, 12.8, { r: 4 })), 2, { punch: 'goose', tip: 60, high: 112.5, body: 12.9, back: 9.1, dieWide: 29.5, dieHigh: 97.9, beam: 79.7 });
    expect(b.try(0b00101n, 4, 1).stuck).toBe(null);
  });

  it('618차: 기운 날개에 백게이지를 대면 그 끝까지의 거리이고, 손가락이 닿아야 하는 높이를 함께 말한다. 손가락보다 높은 날개에는 대지 않는다', () => {
    /** 안쪽 각 120°(60°만 접은) 날개 h가 선 판에서 맞은편을 접을 때: 댄 거리 · 높이 · 말 */
    const lean = (h: number, up: boolean): unknown => {
      const b = benchOf(box(200, 100, flange(0, 200, h, { angle: Math.PI / 3, up }), flange(2, 200, 30)), 1.5);
      const [a, g] = [0, 1].map((k) => b.sheet.groups.findIndex((q) => Math.abs(q.angle - (k ? Math.PI / 2 : Math.PI / 3)) < 1e-6)) as [number, number];
      const x = b.try(1n << BigInt(a), g, 1).gauge.find((q) => q && q.s > 60);
      if (!x) return null;
      const said = gaugeText({ ...x, gauge: x.s } as never, { len: (v: number) => `${Number(v.toFixed(2))}` } as never);
      return [Number(x.s.toFixed(2)), x.low, Number(x.high.toFixed(2)), said.length, said[said.length - 1]!.includes('닿아야 맞는 값')];
    };
    // 바깥 반지름 3.5: 밖으로 3.5·sin 60° + 15·cos 60°, 위로 3.5·(1 − cos 60°) + 15·sin 60°
    const far = Number((HALF + 100 + 3.5 * Math.sin(Math.PI / 3) + 7.5).toFixed(2));
    const rise = 1.75 + 15 * Math.sin(Math.PI / 3);
    expect([lean(15, true), lean(15, false), lean(30, true)]).toEqual([[far, false, Number(rise.toFixed(2)), 2, true], [far, true, Number((rise - 1.5).toFixed(2)), 3, true], null]);
  });

  it('610차: 거위목 펀치를 감싸는 판을 빼는 길 — 옆으로만 빠지면 미는 거리와 쪽, 양옆이 막히면 접지 못함', () => {
    // 앞 날개의 립이 펀치의 물러난 데로 들고(갈고리), 뒤 날개가 펀치의 등에 걸려 앞으로도 나오지 못한다. 끝의 날개는 그 끝에서 옆으로 미는 길을 막는다
    const goose: Partial<Brake> = { punch: 'goose', back: 25, body: 15, high: 200 };
    const hook = (lipLong: number, ...ends: number[]): string[] => {
      const b = benchOf(box(200, 100, flange(0, 200, 45, lip(lipLong)), flange(2, 200, 40), ...ends.map((e) => flange(e, 100, 30))), 1.5, goose);
      // 앞 날개를 맨 끝에: 립이 붙은 묶음
      const last = b.sheet.groups.findIndex((g, i) => b.sheet.links[g.parts[0]!]!.from === b.sheet.root && b.sheet.groups.some((q, k) => k !== i && g.past[q.parts[0]!]));
      const order = [...b.sheet.groups.keys()].filter((i) => i !== last);
      // 거위목의 앞을 립 쪽으로 둔 것
      const front = 1;
      const t = b.try(order.reduce((n, i) => n | (1n << BigInt(i)), 0n), last, front);
      return [t.stuck?.why ?? t.off.way, ...(t.off.way === 'side' ? [`${Math.round(t.off.slide)}`] : [])];
    };
    expect({ 짧은립: hook(12), 갈고리: hook(45), 오른끝: hook(45, 1), 두끝: hook(45, 1, 3) }).toEqual({ 짧은립: ['up'], 갈고리: ['side', '200'], 오른끝: ['side', '200'], 두끝: ['trap'] });
    // 사람이 보는 쪽: 앞 날개를 앞에 두고 도면의 앞(−Y)에 서면 +X가 오른쪽이다. 1번 변(+X)의 날개는 오른쪽으로, 3번 변의 것은 왼쪽으로 나가야 펀치에 걸리지 않는다
    const side = (end: number): unknown[] => {
      const b = benchOf(box(200, 100, flange(0, 200, 45, lip(45)), flange(2, 200, 40), flange(end, 100, 30)), 1.5, goose);
      const at = (g: number): boolean => b.sheet.links[b.sheet.groups[g]!.parts[0]!]!.from === b.sheet.root && b.sheet.groups.some((q, k) => k !== g && !!b.sheet.groups[g]!.past[q.parts[0]!]);
      const x = followOrder(b, [...b.sheet.groups.keys()].sort((p, q) => +at(p) - +at(q))).steps[3]!;
      return [x.stuck, x.front, x.off.way, x.off.right];
    };
    expect([side(1), side(3)]).toEqual([[null, 1, 'side', true], [null, 1, 'side', false]]);
  });

  it('손으로 바꾼 차례는 닿는 걸음도 이어서 보고, 다 접은 크기는 모형의 것이다', () => {
    const b = benchOf(box(200, 100, flange(0, 200, 40, lip(12)), flange(2, 200, 40, lip(12))), 1.5);
    const lips = b.sheet.groups.flatMap((g, i) => (b.sheet.links[g.parts[0]!]!.from === b.sheet.root ? [] : [i]));
    const wings = b.sheet.groups.map((_, i) => i).filter((i) => !lips.includes(i));
    const a = followOrder(b, [...wings, ...lips]);
    // 날개를 먼저 세우면 립을 접을 때 바닥이 다이와 받침에 걸리거나 맞은편 날개가 공구에 닿는다
    expect([a.done, a.steps.map((s) => !!s.stuck), solve(b).done]).toEqual([false, [false, false, true, true], true]);
    // 바닥 200 × (100 + 두 날개의 3.5) × 높이 40 + 두 굽힘
    expect(sizeAfter(b.sheet, a.steps, 3).map((v) => Number(v.toFixed(3)))).toEqual([200, 107, 47]);
    // 옆모습: 다 접은 판의 끝이 45°로 선다
    const { sheet } = sideView(b, a.steps, 0, 1);
    expect(sheet.length).toBeGreaterThan(4);
    const tops = sheet.flatMap((q) => q.pts).sort((p, q) => q[1] - p[1])[0]!;
    expect(Math.abs(tops[0]) / tops[1]).toBeGreaterThan(0.8);
  });

  it('입체는 먼 데부터 칠한다: 어느 두 조각도 가까운 것이 먼 것 앞에 놓인다', () => {
    const b = benchOf(four(40), 1.5);
    const a = solve(b);
    const eye: [number, number, number] = [0.36, 0.48, 0.8];
    const quad = (z: number, x: number): [number, number, number][] => [[x, 0, z], [x + 10, 0, z], [x + 10, 10, z], [x, 10, z]];
    const rim = [true, true, true, true];
    // 서로 꿰뚫는 셋: 세운 판이 누운 두 판을 가른다
    const crossed = paintOrder([{ pts: quad(0, 0), rim, now: false }, { pts: quad(5, 0), rim, now: false }, { pts: [[5, 0, -5], [5, 10, -5], [5, 10, 10], [5, 0, 10]], rim, now: true }], eye).flat();
    const mid = (p: readonly (readonly number[])[]): number => p.reduce((n, v) => n + v[0]! * eye[0] + v[1]! * eye[1] + v[2]! * eye[2], 0) / p.length;
    const flats = crossed.filter((f) => !f.now).map((f) => mid(f.pts));
    expect([crossed.length, flats.length, flats.indexOf(Math.max(...flats)) > flats.indexOf(Math.min(...flats))]).toEqual([expect.any(Number), 4, true]);
    const pic = solidPic(b, a.steps, 3, false);
    const mirrored = solidPic(b, a.steps, 3, true);
    expect([pic.items.some((q) => q.tone === 'now'), pic.items.some((q) => q.tone === 'edge'), mirrored.items.length > 0]).toEqual([true, true, true]);
  });
});
