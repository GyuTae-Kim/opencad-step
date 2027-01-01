/**
 * 602차: 굽힌 관 · 봉 · 각관 알아보기(src/app/tubes.ts)와 벤딩 표의 셈(src/app/bendtable.ts). 답을 아는 관(tests/tubetext.ts)을 STEP으로 적어 읽고, 지은 보냄 · 돌림 · 굽힘 · 반지름 · 꺾인 점과 견준다(실제 CAD 파일 아님)
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { alike, beyond, cutLength, level, planOf, reversed, seated, shorts, type Tube } from '../src/app/bendtable';
import { fitAsk } from '../src/app/fittable';
import { sheetShape } from '../src/app/flatpaper';
import { bentTube, readTube, type TubeResult } from '../src/app/tubes';
import { NONE, write } from './comparecheck';
import { Kit, plate, rod, round } from './fitcheck';
import type { P3 } from './stepText';
import { centerline, tube, type TubeSpec } from './tubetext';
import { readText } from './wallcheck';

const DEG = 180 / Math.PI;
const b = (angle: number, r: number, roll = 0): TubeSpec['bends'][number] => ({ angle, r, roll });
const TUBES: Record<string, TubeSpec> = {
  '비틀린 관': { d: 20, wall: 2, straights: [50, 30, 50, 40], bends: [b(40, 40), b(70, 40, 35), b(90, 40, -120)] },
  '거울상': { d: 20, wall: 2, straights: [50, 30, 50, 40], bends: [b(40, 40), b(70, 40, -35), b(90, 40, 120)] },
  'U자와 잇달은 굽힘, 반쪽 둘로 적은 벽': { d: 12, straights: [120, 0, 15, 60], bends: [b(180, 30), b(45, 24, 90), b(100, 24, 180)], split: true },
  '끝이 굽은 데, 회전면': { d: 16, wall: 1, straights: [0, 40, 0], bends: [b(90, 30), b(30, 30, 180)], form: '회전' },
  'B-스플라인으로 적은 굽힘, 벽의 구멍': { d: 20, wall: 2, straights: [100, 80], bends: [b(110, 45)], form: 'B-스플라인', hole: { at: 0, d: 8 } },
  '한 직선에 놓인 두 다리': { d: 10, wall: 1, straights: [40, 5, 30, 5, 40], bends: [b(90, 15), b(90, 15, 180), b(90, 15), b(90, 15, 180)] },
  '비스듬히 자른 각관': { w: 40, h: 20, corner: 3, wall: 2, straights: [100, 80, 60], bends: [b(90, 60), b(45, 60, 90)], tilt: [45, 0] },
  // 두 굽힘이 한 축에 나란히 놓인다
  // 608차: 끝면의 변(60)이 첫 곧은 데(59.8)와 같은 방향이고 더 길다. 그 변에서 먼저 잘라 본 단면이 관이 아니라고 그 방향을 버렸다
  '굽은 데서 끝나는 짧은 각봉': { w: 60, h: 80, straights: [59.8, 0], bends: [b(90, 105, 180)] },
  // 610차: 굽은 데서 시작해 잇달아 굽히면, 끝면과 이음의 단면을 셋까지 따라가 보고 그 방향을 버렸다
  '곧은 데가 끝에만 있는 짧은 각봉': { w: 113.36, h: 119.65, straights: [0, 0, 47.29], bends: [b(180, 101.24), b(90, 101.24, 180)] },
  // 610차: 원점에서 먼 부품(FAR)에서 곧은 데 없이 잇달아 굽힌 두 데의 경계. float32 꼭짓점에서 재어 44.99° · 30.01°라고 했다
  '먼 자리에서 잇달아 굽힌 관': { d: 3.54, wall: 1.22, straights: [4.67, 10.07, 0, 21.29], bends: [b(90, 7.54), b(45, 5.85), b(30, 2.31)] },
  // 끝이 굽은 데에서 바로 잘리면 자른 평면에서
  '먼 자리에서 굽힘만 있는 관': { d: 3, wall: 0.6, straights: [0, 0], bends: [b(41.4, 2.4)] },
  // 611차: 곧은 데가 단면보다 짧거나 아예 없으면 긴 모서리는 모두 단면의 변이라 관이 아니라고 했다. 모를 둥글린 것은 굽은 데의 원환에서 모의 반지름을 읽는다
  '곧은 데가 아예 없는 각관': { w: 40.9, h: 24.7, wall: 0.9, straights: [0, 0, 0], bends: [b(90, 50), b(60, 50, 90)] },
  // 615차: 곧은 데가 하나도 없이 굽은 데만 있는 네모난 것(자른 끝에서 바로 굽는다)
  '굽은 데뿐인 각관': { w: 20, h: 14, wall: 2, straights: [0, 0], bends: [b(135, 40, 90)] },
  '굽은 데만 잇달은 모 둥근 각관': { w: 14, h: 20, corner: 3, wall: 2, straights: [0, 0, 0], bends: [b(60, 45), b(90, 60, 90)] },
  '굽은 데뿐인 각봉': { w: 20, h: 14, straights: [0, 0], bends: [b(180, 40, 90)] },
  '짧은 곧은 데 하나뿐인 모 둥근 각관': { w: 8.5, h: 7.1, corner: 2.1, wall: 0.4, straights: [0, 0, 4.56, 0], bends: [b(30, 21), b(90, 21, 180), b(23.4, 21, 90)] },
  // 611차: 잇달은 두 굽힘의 축이 3° 어긋난 것. 축끼리의 셈도 나란한 때의 셈도 쓰지 않고 꼭짓점에서 재어 90.02° · 73.68°라고 했다
  '먼 자리에서 축이 조금 어긋난 잇달은 굽힘': { d: 3.83, wall: 0.27, straights: [16.77, 0, 20], bends: [b(90, 11.25), b(73.66, 3.57, -176.72)] },
  // 614차: 두 끝이 2 mm를 두고 마주 보는 틀. 저쪽 끝까지 한 벽으로 보아 두 끝이 그 틈만큼 길다고 하고 한 평면으로 자르지 않은 끝이라 했다. 나란히 비스듬히 자른 것은 끝이 없는 고리라 했다
  '두 끝이 마주 보는 틀': { d: 20, wall: 2, straights: [40, 60, 72, 60, 30], bends: [b(90, 30), b(90, 30), b(90, 30), b(90, 30)] },
  '비스듬히 잘려 마주 보는 각관 틀': { w: 20, h: 12, wall: 1.5, straights: [60, 50, 112, 50, 50], bends: [b(90, 30, 90), b(90, 30), b(90, 30), b(90, 30)], tilt: [45, 45] },
  // 614차: 다른 다리를 자른 면이 이 끝의 앞에 단면만 하게 놓였다
  '저쪽 끝이 앞을 가로지르는 각관': { w: 12.33, h: 7.62, wall: 1.45, straights: [47.68, 0, 50.31, 76.69], bends: [b(30, 34.44, 270), b(180, 34.44, 180), b(90, 34.44)], tilt: [0, -45] },
  // 620차: 큰 고리의 두 끝이 0.5 mm까지 다가온 것. 끝 너머로 두는 여유(크기의 0.15%)가 저쪽 끝을 덮어 안벽이 고르지 않다며 관이 아니라 했다
  '두 끝이 거의 닿은 큰 각관 고리': { w: 41.97, h: 28.05, corner: 6.49, wall: 1.68, straights: [8.21, 23.98], bends: [b(351.53, 243.33)] },
  '되돌아온 각봉': { w: 10, h: 10, straights: [30, 40, 40, 20], bends: [b(90, 20), b(180, 20, -90), b(30, 20, -90)] },
};
/** 파일의 좌표가 원점에서 먼 것: 그 자리와 자세 */
const FAR: Record<string, P3> = { '먼 자리에서 잇달아 굽힌 관': [0.066, -3.447, 4849.55], '먼 자리에서 굽힘만 있는 관': [-5100.3, 6200.7, 7900.1], '먼 자리에서 축이 조금 어긋난 잇달은 굽힘': [12050.931, 8232.113, 16009.232] };
const TURNED: P3[] = [[-0.6, 0, -0.8], [0.64, 0.6, -0.48], [0.48, -0.8, -0.36]];
/** 읽은 표를 지은 값의 꼴로: 보냄/돌림/굽힘@반지름 … 끝 */
const text = (t: Tube): string => {
  const p = planOf(t);
  const n = (v: number): string => String(Number(v.toFixed(2)) + 0);
  return `${p.rows.map((r) => `${n(r.feed)}/${r.roll === null ? '-' : n(r.roll * DEG)}/${n(r.angle * DEG)}@${n(r.r)}`).join(' ')} ${n(p.tail)}`;
};
const wanted = (t: TubeSpec): string => `${t.bends.map((q, i) => `${t.straights[i]}/${i ? q.roll : '-'}/${q.angle}@${q.r}`).join(' ')} ${t.straights[t.bends.length]}`;

describe('602차 굽힌 관', () => {
  const got = new Map<string, TubeResult>();
  /** 깎기 표가 깎는 부품이 아니라며 거르는 것 */
  const bent: string[] = [];
  beforeAll(() => {
    const k = new Kit();
    for (const [name, spec] of Object.entries(TUBES)) k.add(name, (w) => {
      const [m, o] = [w.m, w.o];
      if (FAR[name]) [w.m, w.o] = [TURNED, FAR[name]!];
      const made = tube(w, spec);
      [w.m, w.o] = [m, o];
      return made;
    });
    // 관도 봉도 아닌 것
    k.add('핀', rod(3, 30)).add('단이 진 축', round([0, 0], [10, 0], [10, 40], [7, 40], [7, 90], [0, 90])).add('플랜지', round([8, 0], [40, 0], [40, 8], [15, 8], [15, 60], [8, 60])).add('부시', round([9, 0], [12, 0], [12, 15], [9, 15]));
    k.add('굽힌 띠', (w) => tube(w, { w: 3, h: 40, straights: [50, 50], bends: [b(90, 6)] })).add('판', plate([100, 80, 3]));
    // 606차: 한 바디로 붙은 플랜지와 너트. 곧은 관에 붙은 것과, 굵기의 네 배보다 긴 것은 관으로 보지 않는다
    k.add('플랜지와 너트', (w) => tube(w, { d: 20, wall: 2, straights: [60, 80], bends: [b(90, 40)], fit: [{ d: 60, t: 8 }, { hex: 30, t: 14 }] }));
    // 142.8° 굽어 플랜지의 귀가 저쪽 끝의 턱에 더 가까운 관과, 두 끝이 한 판에 붙은 U자 관(606차 검토)
    k.add('마주 보는 두 끝', (w) => tube(w, { d: 59.7, wall: 4.8, straights: [280, 139.9, 247.2], bends: [b(142.8, 161.5, 90), b(90, 235.2)], fit: [{ d: 63.28, t: 6.2 }, { d: 277.6, t: 80.1 }] }));
    k.add('한 판에 붙은 U자', (w) => tube(w, { d: 20, wall: 2, straights: [80, 80], bends: [b(180, 60)], plate: 8 }));
    // 619차: 넓고 두꺼운 플랜지 둘 때문에 관의 벽이 온 겉의 12%가 안 되는 것(관이 아니라 하던 것)
    k.add('넓은 플랜지 둘', (w) => tube(w, { d: 34.2, wall: 3.4, straights: [81.6, 100.4], bends: [b(129.6, 60.5)], fit: [{ d: 182.7, t: 89.1 }, { d: 229.4, t: 55.4 }] }));
    k.add('봉의 머리', (w) => tube(w, { d: 10, straights: [40, 30], bends: [b(45, 25)], fit: [null, { d: 22, t: 6 }] }));
    k.add('곧은 관의 플랜지', (w) => tube(w, { d: 20, wall: 2, straights: [100], bends: [], fit: [{ d: 50, t: 8 }, null] })).add('긴 덩이', (w) => tube(w, { d: 10, wall: 1, straights: [40, 40], bends: [b(90, 20)], fit: [{ d: 16, t: 45 }, null] }));
    const d = k.load();
    const { ask } = fitAsk(d as never, () => true);
    ask.shapes.forEach((s, i) => {
      got.set(k.names[i]!, readTube({ ...s, mm: 1 }));
      if (bentTube({ ...s, mm: 1 })) bent.push(k.names[i]!);
    });
  });

  it('인치의 소수 다섯째 자리 B-스플라인으로 적은 4.89° 굽힘도 한 평면이다: 앞뒤 곧은 벽의 방향으로 돌림을 잰다(621차)', () => {
    // 작은 굽힘은 활꼴이 얕아 그 면만 보면 좌표의 반올림이 도는 축을 0.08° 기울인다
    const spec: TubeSpec = { d: 6.42, straights: [35.37, 13.06, 18.34, 20], bends: [b(45, 13.79, 304.32), b(4.89, 13.79), b(60, 13.79)], form: 'B-스플라인' };
    const d = readText(write({ name: '조립', kids: [{ name: '봉', solid: (w) => tube(w, spec), at: NONE }] }, { unit: 'inch', digits: [5, 6] }));
    const t = readTube(sheetShape(d, d.scene.meshes[0]!)!) as Tube;
    expect(planOf(t).rows.slice(1).map((r) => Math.abs(r.roll! * DEG) < 2e-3)).toEqual([true, true]);
  });

  it('보냄 · 돌림 · 굽힘 · 반지름이 지은 값과 같고, 돌림의 부호로 거울상을 가른다', () => {
    const bad = Object.entries(TUBES).flatMap(([name, spec]) => {
      const t = got.get(name)!;
      if ('why' in t) return [`${name}: ${t.why}`];
      const [a, z] = [text(t), text(reversed(t))];
      return a === wanted(spec) || z === wanted(spec) ? [] : [`${name}: ${a} ≠ ${wanted(spec)}`];
    });
    expect(bad).toEqual([]);
    const [p, q] = [got.get('비틀린 관') as Tube, got.get('거울상') as Tube];
    expect([alike(p, p, 0.01), alike(p, reversed(p), 0.01), alike(p, q, 0.01), (got.get('B-스플라인으로 적은 굽힘, 벽의 구멍') as Tube).cut, p.cut]).toEqual(['same', 'back', null, true, false]);
  });

  it('614차: 다른 다리의 끝이 바로 앞에 놓여도 이 끝은 제 벽을 자른 면에서 끝난다', () => {
    const ends = (name: string): unknown => (got.get(name) as Tube).ends.map((e) => (e.shaped ? '평면이 아님' : Number((e.tilt * DEG).toFixed(2)))).sort();
    expect(['두 끝이 마주 보는 틀', '비스듬히 잘려 마주 보는 각관 틀', '저쪽 끝이 앞을 가로지르는 각관'].map(ends)).toEqual([[0, 0], [45, 45], [0, 45]]);
  });

  it('꺾인 점은 따로 셈한 가운데 선의 것과 같고, 150°가 넘는 굽힘은 둘로 나눈다', () => {
    const bad = Object.entries(TUBES).filter(([name]) => !FAR[name]).flatMap(([name, spec]) => {
      const c = centerline(spec);
      const own = got.get(name) as Tube;
      const t = Math.hypot(...own.p.map((v, i) => v - c.points[0]![i]!)) < 0.1 ? own : reversed(own);
      const { points, long } = planOf(t);
      // 나누지 않은 점만: 180° 굽힘의 꺾인 점은 없다
      const far = c.points.filter((p) => p).map((p) => Math.min(...points.map((q) => Math.hypot(...q.at.map((v, i) => v - p![i]!)))));
      return far.some((v) => v > 0.005) || Math.abs(long - c.long) > 0.005 ? [`${name}: ${far.map((v) => v.toFixed(3)).join()} ${long} ${c.long}`] : [];
    });
    expect(bad).toEqual([]);
    const u = planOf(got.get('U자와 잇달은 굽힘, 반쪽 둘로 적은 벽') as Tube).points;
    expect(u.map((p) => `${p.bend}:${p.part}`).sort().filter((s) => !s.endsWith(':0'))).toEqual([expect.stringMatching(/:1$/), expect.stringMatching(/:2$/)]);
  });

  it('비스듬한 끝은 더 나온 만큼 길게 자르고, 늘어남은 넣은 때만 뺀다. 짧은 곧은 데와 첫 끝에서 잰 좌표', () => {
    const t = got.get('비스듬히 자른 각관') as Tube;
    const p = planOf(t);
    expect(t.section).toEqual({ kind: 'box', w: expect.closeTo(40, 3), h: expect.closeTo(20, 3), corner: expect.closeTo(3, 6), wall: expect.closeTo(2, 3) });
    // 45°로 자른 높이 20의 반
    expect([beyond(t), cutLength(t, p, { stretch: null }) - p.long, p.long - cutLength({ ...t, ends: [t.ends[1], t.ends[1]] }, p, { stretch: 0.1 })].map((v) => Number(v.toFixed(3)))).toEqual([10, 10, Number((60 * (135 / DEG) * 0.1).toFixed(3))]);
    expect([shorts(t, 70).length, shorts(t, 60).length, shorts(t, null).length]).toEqual([1, 0, 0]);
    const own = planOf(level(t));
    expect(own.points.slice(0, 2).map((q) => q.at.map((v) => Number(v.toFixed(2)) + 0))).toEqual([[0, 0, 0], [expect.any(Number), 0, 0]]);
    expect([own.points[2]!.at[1] > 1, Math.abs(own.points[2]!.at[2]) < 1e-6, text(level(t)) === text(t)]).toEqual([true, true, true]);
    // 어느 쪽으로 읽었든 X가 작은 끝에서 시작한다
    expect(seated(reversed(t), 0.01).p.map((v) => Number(v.toFixed(3)))).toEqual(seated(t, 0.01).p.map((v) => Number(v.toFixed(3))));
  });

  it('핀 · 축 · 플랜지 · 부시 · 굽힌 판은 관이나 봉이 아니라 하고 까닭을 말한다', () => {
    expect(['핀', '단이 진 축', '플랜지', '부시', '굽힌 띠', '판'].map((n) => `${n} ${(got.get(n) as { why?: string }).why}`)).toEqual(['핀 bar', '단이 진 축 thick', '플랜지 thick', '부시 short', '굽힌 띠 plate', '판 plate']);
  });

  it('606차: 굽힌 관에 한 바디로 붙은 플랜지와 너트는 떼어 놓고 그 앞까지를 관으로 본다', () => {
    const at = (name: string): unknown => {
      const t = got.get(name)!;
      if ('why' in t) return t.why;
      const { section: s, ends } = t;
      return [text(t), s.kind === 'round' && [n2(s.d), s.wall === null ? null : n2(s.wall)], ends.map((e) => (e.fit ? `Ø${n2(e.fit.wide)} × ${n2(e.fit.long)}` : null)), t.cut];
    };
    const n2 = (v: number): number => Number(v.toFixed(2));
    const both = at('플랜지와 너트') as [string, unknown, unknown[], boolean];
    // 읽기 시작하는 끝은 어느 쪽이어도 된다
    const [line, fits] = both[0].startsWith('60/') ? [both[0], both[2]] : [text(reversed(got.get('플랜지와 너트') as Tube)), [...both[2]].reverse()];
    expect([line, both[1], fits, both[3]]).toEqual(['60/-/90@40 80', [20, 2], ['Ø60 × 8', 'Ø34.64 × 14'], false]);
    expect([(at('봉의 머리') as unknown[])[1], ((at('봉의 머리') as unknown[])[2] as unknown[]).filter(Boolean), at('곧은 관의 플랜지'), at('긴 덩이')]).toEqual([[10, null], ['Ø22 × 6'], 'thick', 'thick']);
    expect([([...((at('마주 보는 두 끝') as unknown[])[2] as string[])]).sort(), at('한 판에 붙은 U자')]).toEqual([['Ø277.6 × 80.1', 'Ø63.28 × 6.2'], 'joined']);
    expect([(at('넓은 플랜지 둘') as unknown[])[1], [...((at('넓은 플랜지 둘') as unknown[])[2] as string[])].sort()]).toEqual([[34.2, 3.4], ['Ø182.7 × 89.1', 'Ø229.4 × 55.4']]);
    expect(['플랜지와 너트', '봉의 머리', '비틀린 관', '곧은 관의 플랜지', '긴 덩이'].filter((name) => bent.includes(name))).toEqual(['플랜지와 너트', '봉의 머리', '비틀린 관']);
  });
});
