/**
 * 575차: 꺾인 단면 — 나란한 평면을 직각으로 이은 단면도 하나. 평면마다 손셈한 넓이 · 윤곽을 꺾는 자리로 나눈 것과, 앱 코드를 쓰지 않는 읽개로 되읽은 DXF · PDF를 견준다(tests/cutcheck.ts)
 */
import { describe, expect, it } from 'vitest';
import { bandsOf, joinBodies, trimmed } from '../src/app/cutbend';
import { pickTurns } from '../src/app/cutturn';
import { DEFAULT_DISPLAY } from '../src/app/display';
import type { Seg } from '../src/app/outline';
import type { CutAsk } from '../src/app/projectdxf';
import { projectRequest } from '../src/app/projectrun';
import type { CutBody } from '../src/app/sectioncut';
import { type Loaded, load, save } from './centercheck';
import { compareCuts, cutOf, fromDxf, fromPdf, randomBend, randomPlane, randomScene, sceneOf, type Solid, tallyCuts } from './cutcheck';
import type { Dxf } from './dxfread';
import { savePdf, UNIT_MM } from './pdfcheck';
import { rng, type V } from './projectcheck';

const bare = ({ name, normal, offset, bend }: CutAsk): CutAsk => ({ name, normal, offset, ...(bend ? { bend } : {}) });
const F: V = [0, -1, 0];
const B: V = [0, 1, 0];
const plate = (a: number, b: number, h: number, ...holes: [x: number, y: number, r: number][]): Solid => ({ name: '판', lo: [0, 0, 0], hi: [a, b, h], bores: holes.map(([x, y, r]) => ({ x, y, steps: [[0, h, r]] })) });
const box = (name: string, lo: V, hi: V): Solid => ({ name, lo, hi, bores: [] });
/** 구멍 셋이 한 줄에 놓이지 않은 판: 곧은 단면 하나로는 둘까지만 자를 수 있다 */
const THREE = plate(100, 80, 10, [20, 20, 5], [50, 60, 8], [80, 20, 5]);
const bend = (normal: V, offset: number, k: 0 | 1, ...turns: [at: number, offset: number][]): CutAsk => ({ name: 'A', normal, offset, bend: { k, turns: turns.map(([at, o]) => ({ at, offset: o })) } });

describe('꺾인 단면: 무작위 조립', () => {
  it('구간마다의 넓이 · 윤곽 · 꺾은 자리 · 자르는 선의 귀가 손셈과 같다', () => {
    const [dxf, pdf] = [tallyCuts(), tallyCuts()];
    const bad: string[] = [];
    const seen = new Set<string>();
    // 갈래가 고루 들게 고른 씨: 11은 구멍이 꺾는 자리에 꼭 닿는 것, 14는 부품 밖에서 꺾는 것, 105는 부품의 끝면에서 꺾는 것, 109는 같은 자리를 서로 반대쪽에서 보는 짝
    // 7020은 비스듬히 꺾인 선이 그림 밖으로 나가 다른 단면의 이름 위를 지나던 것(리드 검토)
    for (const s of [0, 9, 11, 14, 105, 109, 7020]) {
      const R = rng(s * 57 + 13);
      const unit = s % 5 === 4 ? 'inch' : 'mm';
      const sc = randomScene(s, s % 4 === 3, unit);
      const d = load(sc.w);
      const how = (['third', 'first', 'third', 'view'] as const)[s % 4 === 3 && s % 8 === 7 ? 3 : Math.floor(R() * 4)]!;
      const cuts = Array.from({ length: 1 + Math.floor(R() * 3) }, (_, i) => {
        if (!i || R() >= 0.4) return randomBend(R, sc, 'ABC'[i]!);
        const plane = randomPlane(R, sc);
        return { ...cutOf(sc, 'ABC'[i]!, plane), plane, kind: plane.kind };
      });
      const [notes, holes] = [R() < 0.7, R() < 0.5 ? DEFAULT_DISPLAY : undefined];
      const view = ([[0, -1, 0], [1, 0, 0], [0.6, -0.8, 0], [0.48, -0.6, 0.64]] as V[])[Math.floor(R() * 4)]!;
      const shown = sc.solids.map((_, i) => i).filter((i) => !(sc.solids.length > 2 && i === 1 && R() < 0.4));
      const meshes = d.scene.meshes.filter((_, i) => shown.includes(i));
      const what = { how, notes, holes, cuts: cuts.map(bare) };
      const a = save(d, what, view, meshes);
      const b = savePdf(d, what, {}, view, meshes);
      bad.push(...[...compareCuts(sc, cuts, how, view, fromDxf(a.dxf), a.cuts!, dxf, shown), ...compareCuts(sc, cuts, how, view, fromPdf(b.pdf, b.sheet!.scale * UNIT_MM[unit]), b.cuts!, pdf, shown).map((x) => `PDF ${x}`)].map((x) => `${s}: ${x}`));
      for (const x of [how, unit, ...(shown.length < sc.solids.length ? ['숨김'] : []), ...(a.cuts!.loose.length ? ['놓을 그림 없음'] : []), ...(['bent', 'shut', 'past'] as const).filter((k) => a.cuts![k])]) seen.add(x);
    }
    expect(bad).toEqual([]);
    expect([...seen].sort()).toEqual(['first', 'inch', 'mm', 'third', 'view', 'bent', 'shut', 'past', '놓을 그림 없음', '숨김'].sort());
    expect([dxf.bent > 8, dxf.bent === pdf.bent, dxf.parts > 20, dxf.spots > 6000, dxf.smooth > 300, dxf.shut > 100, dxf.marks > 8, dxf.skipped < dxf.spots / 50]).toEqual([true, true, true, true, true, true, true, true]);
  });
});

describe('꺾인 단면: 하나만 다른 것', () => {
  const scenes = new Map<string, Loaded>();
  const open = (solids: Solid[]): Loaded => {
    const key = JSON.stringify(solids);
    if (!scenes.has(key)) scenes.set(key, load(sceneOf(solids).w));
    return scenes.get(key)!;
  };
  const third = (solids: Solid[], ...cuts: CutAsk[]): ReturnType<typeof save> => save(open(solids), { how: 'third', cuts });
  const areas = (x: Dxf): number[] => x.hatches.map((h) => Math.round(h.area * 1e3) / 1e3);
  /** 꺾은 자리 x에 세운 윤곽(단면도에서 — 왼쪽 끝에서 잰 자리)의 길이 */
  const upright = (x: Dxf, at: number): number => {
    const own = x.entities.filter((e) => e.layer === 'SECTION').map((e) => e.at);
    const from = Math.min(...own.flat().map((p) => p[0]));
    return own.reduce((n, l) => n + l.reduce((m, p, i) => (i && Math.abs(p[0] - from - at) < 1e-6 && Math.abs(l[i - 1]![0] - from - at) < 1e-6 ? m + Math.abs(p[1] - l[i - 1]![1]) : m), 0), 0);
  };

  it('구멍 셋을 차례로 지나는 단면도 하나: 꺾은 자리에 선이 없고 빗금이 하나로 이어진다. 뒤에서 보아도 같다', () => {
    const front = third([THREE], bend(F, -20, 0, [35, -60], [65, -20]));
    // 길이 100에서 구멍의 지름 셋(10 · 16 · 10)을 뺀 것 × 두께 10
    expect([areas(front.dxf), upright(front.dxf, 35), upright(front.dxf, 65), upright(front.dxf, 15)]).toEqual([[640], 0, 0, 10]);
    expect(front.cuts).toEqual({ on: ['A'], off: [], loose: [], plain: 0, open: 0, gap: 0, bent: ['A'] });
    const back = third([THREE], bend(B, 20, 0, [-65, 60], [-35, 20]));
    expect([areas(back.dxf), back.dxf.entities.filter((e) => e.layer === 'SECTION').length]).toEqual([[640], 4]);
    // 자르는 선: 두 끝의 굵은 선 넷, 귀 넷마다 굵은 선 둘
    expect(front.dxf.entities.filter((e) => e.layer === 'CUTTING_PLANE' && e.own?.weight === 70)).toHaveLength(12);
  });

  it('꺾는 자리가 구멍의 벽 · 구멍 안 · 두 부품의 경계 · 빈 데 · 부품 밖에 놓인 것', () => {
    const pair = [box('왼', [0, 0, 0], [50, 40, 10]), box('오른', [50, 0, 0], [100, 40, 10])];
    const apart = [box('왼', [0, 0, 0], [40, 40, 10]), box('오른', [60, 0, 0], [100, 40, 20])];
    const rear = [box('뒤', [0, 20, 0], [100, 40, 10])];
    const rows: [what: string, solids: Solid[], from: number, at: number, to: number, areas: number[], wall: number, shut: boolean, past: boolean][] = [
      // 왼쪽 구멍(15 ~ 25)과 가운데 구멍(42 ~ 58)
      ['벽', [THREE], -20, 25, -60, [740], 10, false, false],
      ['벽 곁', [THREE], -20, 25.01, -60, [740], 0, false, false],
      ['다음 구멍의 벽', [THREE], -20, 42, -60, [740], 10, false, false],
      ['구멍 가운데', [THREE], -20, 20, -60, [790], 10, true, false],
      ['두 부품의 경계', pair, -10, 50, -30, [500, 500], 20, false, false],
      ['경계 곁', pair, -10, 60, -30, [500, 500], 0, false, false],
      ['두 부품 사이의 빈 데', apart, -10, 50, -30, [400, 800], 0, false, false],
      ['한쪽만 부품', rear, -10, 60, -30, [400], 10, true, false],
      ['부품 밖(오른쪽)', [THREE], -20, 120, -60, [800], 0, false, true],
      ['부품 밖(왼쪽)', [THREE], -20, -3, -60, [840], 0, false, true],
    ];
    const got = rows.map(([what, solids, from, at, to]) => {
      const r = third(solids, bend(F, from, 0, [at, to]));
      const left = Math.min(...solids.map((s) => s.lo[0]));
      return [what, areas(r.dxf), what === '한쪽만 부품' ? 10 : Number(upright(r.dxf, at - left).toFixed(6)), !!r.cuts!.shut, !!r.cuts!.past];
    });
    expect(got).toEqual(rows.map(([what, , , , , a, wall, shut, past]) => [what, a, wall, shut, past]));
  });

  it('부품 밖에서만 꺾는 것은 그 구간의 곧은 단면과, 꺾는 자리가 없는 것은 전의 단면과 바이트까지 같다', () => {
    const plain = (offset: number): CutAsk => ({ name: 'A', normal: F, offset });
    expect(third([THREE], bend(F, -20, 0, [120, -60])).raw).toBe(third([THREE], plain(-20)).raw);
    expect(third([THREE], bend(F, -20, 0, [-3, -60])).raw).toBe(third([THREE], plain(-60)).raw);
    expect(third([THREE], bend(F, -20, 0)).raw).toBe(third([THREE], plain(-20)).raw);
    expect(trimmed(1, [{ at: 5, offset: 2 }, { at: 8, offset: 2 }, { at: 9, offset: 3 }, { at: 30, offset: 4 }], [0, 20], 1e-6)).toEqual({ offset: 1, turns: [{ at: 5, offset: 2 }, { at: 9, offset: 3 }] });
  });

  it('중심선 · 꼬리표는 구멍마다 제 구간의 평면에서 하나씩 나온다', () => {
    const r = save(open([THREE]), { how: 'view', notes: true, holes: DEFAULT_DISPLAY, cuts: [bend(F, -20, 0, [35, -60], [65, -20])] });
    const own = r.dxf.entities.filter((e) => e.layer === 'SECTION').flatMap((e) => e.at);
    const [x, y] = [0, 1].map((k) => Math.min(...own.map((p) => p[k]!))) as [number, number];
    // 단면도 안의 세로 중심선이 놓인 자리
    const lines = r.dxf.entities.filter((e) => e.layer === 'CENTER' && Math.abs(e.ends![0][0] - e.ends![1][0]) < 1e-6 && Math.abs(Math.min(e.ends![0][1], e.ends![1][1]) - y) < 5).map((e) => Math.round((e.ends![0][0] - x) * 100) / 100);
    expect(lines.sort((a, b) => a - b)).toEqual([20, 50, 80]);
    const flat = save(open([THREE]), { how: 'view', holes: DEFAULT_DISPLAY, cuts: [bend([0, 0, 1], 5, 0, [50.5, 2])] });
    expect(flat.holes![0]).toBe(3);
  });
});

describe('꺾인 단면: 고리 잇기', () => {
  const near = 1e-4;
  const body = (...loops: { segs: Seg[]; hole?: boolean; open?: true }[]): CutBody[] => [{ part: 0, loops: loops.map(({ segs, hole = false, open }) => ({ segs, area: 0, hole, ...(open ? { open } : {}) })), fair: { n: 0, sag: 0 }, bent: { n: 0, sag: 0 }, gap: 0 }];
  const ring = (...p: [number, number][]): Seg[] => p.map((a, i) => ({ kind: 'line', a, b: p[(i + 1) % p.length]! }));
  const square = ring([0, 0], [10, 0], [10, 10], [0, 10]);
  const at = (x: number) => bandsOf({ k: 0, turns: [{ at: x, offset: 1 }] });
  const size = (b: CutBody[]): number => b.reduce((n, x) => n + x.loops.reduce((m, l) => m + (l.hole ? -l.area : l.area), 0), 0);

  it('무게가 큰 유리 2차 곡선을 어깨 너머에서 잘라도 고리가 닫힌다', () => {
    // 뾰족한 산: (10, 0)에서 (0, 0)으로, 가운데 조절점 (5, 20)의 무게 6 — 어깨는 (5, 20 × 6 ÷ 7)
    const peak: Seg = { kind: 'spline', degree: 2, knots: [0, 0, 0, 1, 1, 1], ctrl: [[10, 0, 1], [5, 20, 6], [0, 0, 1]] };
    const hill = body({ segs: [{ kind: 'line', a: [0, 0], b: [10, 0] }, peak] });
    /** 가운데에서 잰 x까지의 넓이: 매개변수를 잘게 나눠 */
    const under = (x0: number, x1: number): number => {
      let sum = 0;
      let [px, py] = [10, 0];
      for (let i = 1; i <= 200_000; i++) {
        const t = i / 200_000;
        const w = (1 - t) ** 2 + 12 * t * (1 - t) + t * t;
        const [x, y] = [((1 - t) ** 2 * 10 + 60 * t * (1 - t)) / w, (240 * t * (1 - t)) / w];
        if (px <= x1 && x >= x0) sum += ((px - x) * (y + py)) / 2;
        [px, py] = [x, y];
      }
      return sum;
    };
    const got = [3, 5, 6.5].map((x) => joinBodies([hill, body({ segs: square })], at(x), near, 1));
    expect(got.map((g) => g.bodies[0]!.loops.map((l) => !!l.open))).toEqual([[false], [false], [false]]);
    [3, 5, 6.5].forEach((x, i) => expect(size(got[i]!.bodies)).toBeCloseTo(under(0, x) + (10 - x) * 10, 2));
  });

  it('꺾는 자리에 닿기만 한 원은 갈리지 않고, 닫히지 않은 윤곽은 닫지 않은 채 알린다', () => {
    const disc = (x: number, r: number): Seg[] => [{ kind: 'conic', c: [x, 5], u: [r, 0], v: [0, r], t0: 2 * Math.PI, t1: 0 }];
    const kiss = joinBodies([body({ segs: square }, { segs: disc(3, 2), hole: true }), body({ segs: square })], at(5), near, 1);
    expect([kiss.bodies[0]!.loops.length, kiss.shut]).toEqual([2, false]);
    // 반올림만큼(1e-5) 넘은 것도 같다
    const over = joinBodies([body({ segs: square }, { segs: disc(3.00001, 2), hole: true }), body({ segs: square })], at(5), near, 1);
    expect([over.bodies[0]!.loops.length, over.shut]).toEqual([2, false]);
    const torn = joinBodies([body({ segs: square.slice(0, 3), open: true }), body({ segs: square })], at(5), near, 1);
    expect([torn.bodies[0]!.loops.every((l) => l.open), torn.seams]).toEqual([true, [[]]]);
  });
});

describe('꺾는 자리 고르기', () => {
  const pick = (solids: Solid[], normal: V, offsets: number[], factor = 1, only?: 0 | 1): unknown[] => {
    const d = load(sceneOf(solids).w);
    const r = projectRequest(d, d.scene.meshes, { yaw: 0, pitch: 0, roll: 0 } as never, 'third');
    const parts = r.parts.map(({ mesh, face, edge }) => ({ mesh, faces: r.faces[face] ?? null, edges: r.edges[edge] ?? null }));
    const { offsets: o, k, at } = pickTurns(parts, r.names, r.mm, normal, offsets, factor, only);
    return [o, k, at.map((v) => Number(v.toFixed(6)))];
  };
  it('평면마다 제 구멍이 온전히 남는 한가운데를 고르고, 거꾸로 받은 차례는 바로잡는다', () => {
    const four = plate(100, 80, 10, [15, 20, 4], [35, 60, 4], [60, 30, 4], [85, 70, 4]);
    expect([
      pick([THREE], F, [-20, -60, -20]),
      pick([THREE], B, [20, 60]),
      pick([plate(100, 80, 10, [20, 20, 5], [70, 60, 8])], F, [-60, -20]),
      pick([four], F, [-20, -60, -30, -70]),
      // 5 mm 사이(35 ~ 40)에서는 그 안의 가장 짧은 수
      pick([plate(100, 80, 10, [30, 20, 5], [45.3, 60, 5])], F, [-20, -60]),
      // 인치로 보면 인치로 짧은 수(1.7 in)
      pick([plate(100, 80, 10, [20, 20, 5], [70, 60, 8])], F, [-20, -60], 1 / 25.4),
      // 구멍이 없으면 넓은 사이의 한가운데, 축을 주면 그 축으로
      pick([box('민판', [0, 0, 0], [60, 40, 10])], F, [-10, -30]),
      pick([THREE], F, [-20, -60], 1, 1),
      // 위에 얹은 덮개가 한 평면에만 잘려도 판이 긴 쪽으로 꺾는다. 가로로는 가를 것이 없고 세로로만 다르면 세로로
      pick([plate(120, 80, 14, [22, 20, 6], [98, 20, 6]), box('덮개', [40, 40, 14], [80, 76, 20])], F, [-20, -58]),
      pick([box('아래', [0, 0, 0], [60, 40, 10]), box('선반', [0, 0, 20], [60, 15, 30]), box('덮개', [0, 25, 40], [60, 40, 50])], F, [-10, -30]),
    ]).toEqual([
      [[-20, -60, -20], 0, [35, 65]],
      // 뒤에서 보면 오른쪽 왼쪽이 바뀐다(가로 자리는 −X)
      [[20, 60], 0, [-65]],
      [[-20, -60], 0, [40]],
      [[-20, -60, -30, -70], 0, [25, 48, 73]],
      [[-20, -60], 0, [38]],
      [[-20, -60], 0, [43.18]],
      [[-10, -30], 0, [30]],
      [[-20, -60], 1, [5]],
      [[-20, -58], 0, [35]],
      [[-10, -30], 1, [35]],
    ]);
  });
});
