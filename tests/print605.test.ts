/**
 * 605차: 3D 프린트 표의 셈(src/app/print.ts · printtable.ts)을 답을 손으로 적은 부품으로 견준다(실제 CAD 파일 아님). 잘못 말하기 쉬운 것들이다: 바닥에 닿은 면까지 받침으로 세기, 두 벽에 걸린 다리와 한쪽만 걸린 턱,
 * 부품 위에 서는 받침, 넣은 각과 꼭 같은 면, 누운 구멍의 위쪽만, 무게중심이 밖인 팔, 막힌 빈 속, 비스듬히 놓으면 드는 판
 */
import { describe, expect, it } from 'vitest';
import type { Mesh3d } from 'opencad-viewer3d/types';
import { draftOf } from '../src/app/draft';
import { meshesToStl } from '../src/app/export';
import { shapeOfMesh } from '../src/app/millask';
import { type Pose, type PrintAsk, type PrintResult, readPrint } from '../src/app/print';
import { anglesIn, layers, onPlate, poseMatrix, ranked } from '../src/app/printtable';
import { bodyOf } from '../src/app/wallbody';
import { type Loaded, load, Moved } from './centercheck';
import { n4 } from './fitcheck';
import { box, hexa } from './holeText';
import { boxed, milled, round, wayText } from './millcheck';
import { extrude, pts, rev, revolve } from './solids';

type V3 = [number, number, number];
const ASK: PrintAsk = { angle: 45, span: null, thin: null, gap: null, hole: null };
const read = (make: (w: Moved) => number, ask: Partial<PrintAsk> = {}, down: V3 = [0, -1, 0]): { r: PrintResult; d: Loaded } => {
  const w = new Moved();
  w.product('부품', [make(w)], w.context('mm'));
  const d = load(w);
  return { r: readPrint(shapeOfMesh(d.scene.meshes[0]!, d.faces, d.edges)!, 1, { ...ASK, ...ask }, down)!, d };
};
const n2 = (v: number): string => n4(Number(v.toFixed(2)));
/** 「−Y 닿음 100 높이 30 받침 900/18000 다리 0/0 무게중심 −32.5」 */
const say = (p: Pose | undefined): string => (p ? `${wayText(p.d)}${p.now ? '*' : ''} 닿음 ${n2(p.touch)} 높이 ${n2(p.high)} 받침 ${n2(p.over)}/${p.hold.toFixed(0)} 다리 ${n2(p.bridge)}/${p.under.toFixed(0)}${p.span ? ` ${n2(p.span)}` : ''} 무게중심 ${n2(p.stand)}` : '없음');
const bar = (loops: Parameters<typeof extrude>[1], long: number) => (w: Moved): number => extrude(w, loops, 0, long);

describe('605차 3D 프린트 표의 셈', () => {
  it('놓는 쪽마다의 닿는 넓이 · 받침 · 다리 · 무게중심이 손셈과 같다', () => {
    const tee = pts([-10, 0], [10, 0], [10, 30], [30, 30], [30, 40], [-30, 40], [-30, 30], [-10, 30]);
    const slope = (a: number) => pts([0, 0], [30, 0], [30 + 20 / Math.tan((a * Math.PI) / 180), 20], [30 + 20 / Math.tan((a * Math.PI) / 180), 30], [0, 30]);
    const pocket = (w: Moved): number => milled(w, boxed(0, 0, 100, 60), 20, [{ loop: boxed(0, 0, 60, 30), deep: 10 }]);
    const cases: [string, (w: Moved) => number, string, string, Partial<PrintAsk>?][] = [
      ['두 팔이 한쪽만 걸린 T', bar([tee], 50), '-Y', '-Y* 닿음 1000 높이 40 받침 2000/60000 다리 0/0 무게중심 10'],
      ['뒤집은 T', bar([tee], 50), '+Y', '+Y 닿음 3000 높이 40 받침 0/0 다리 0/0 무게중심 25'],
      ['두 다리 사이의 천장', bar([pts([-30, 0], [-20, 0], [-20, 30], [20, 30], [20, 0], [30, 0], [30, 40], [-30, 40])], 20), '-Y', '-Y* 닿음 400 높이 40 받침 0/0 다리 800/24000 40 무게중심 10'],
      ['받침이 부품 위에 서는 ㄷ자', bar([pts([0, 0], [60, 0], [60, 10], [10, 10], [10, 30], [60, 30], [60, 40], [0, 40])], 30), '-Y', '-Y* 닿음 1800 높이 40 받침 1500/30000 다리 0/0 무게중심 15'],
      ['무게중심이 밖인 팔', bar([pts([0, 0], [10, 0], [10, 20], [100, 20], [100, 30], [0, 30])], 10), '-Y', '-Y* 닿음 100 높이 30 받침 900/18000 다리 0/0 무게중심 -32.5'],
      ['넣은 각과 꼭 같은 면', bar([slope(45)], 40), '-Y', '-Y* 닿음 1200 높이 30 받침 0/0 다리 0/0 무게중심 7.82'],
      ['누운 구멍의 위쪽만', bar([boxed(0, 20, 60, 40), rev(round(0, 20, 10))], 30), '-Y', `-Y* 닿음 1800 높이 40 받침 ${n2(150 * Math.PI)}/7712 다리 0/0 무게중심 15`],
      ['엎은 포켓', pocket, '+Z', '+Z 닿음 4200 높이 20 받침 0/0 다리 1800/18000 30 무게중심 30'],
      ['건널 수 있는 길이보다 긴 다리', pocket, '+Z', '+Z 닿음 4200 높이 20 받침 1800/18000 다리 0/0 무게중심 30', { span: 20 }],
      ['기운 면에 놓은 세모', bar([pts([0, 0], [30, 0], [0, 40])], 20), '(0.8,0.6,0)', '(0.8,0.6,0) 닿음 1000 높이 24 받침 0/0 다리 0/0 무게중심 10'],
      ['기둥 위의 원판을 엎음', (w) => revolve(w, pts([0, 0], [10, 0], [10, 30], [25, 30], [25, 36], [0, 36])), '+Z', '+Z 닿음 1958 높이 36 받침 0/0 다리 0/0 무게중심 24.95'],
    ];
    const off = cases.flatMap(([name, make, way, want, ask]) => {
      const got = say(read(make, ask).r.poses.find((p) => wayText(p.d) === way));
      // 굽은 면과 격자의 몫은 0.3% 안에서
      const [p, q] = [got, want].map((s) => s.split(/(-?\d+(?:\.\d+)?)/)) as [string[], string[]];
      return p.length === q.length && p.every((v, i) => v === q[i] || Math.abs(Number(v) - Number(q[i])) <= 0.01 + 3e-3 * Math.abs(Number(q[i]))) ? [] : [[name, got, want]];
    });
    expect(off).toEqual([]);
  });

  it('얇은 벽 · 좁은 틈 · 작은 구멍 · 막힌 빈 속을 찾고, 밖으로 트인 빈 속은 막혔다고 하지 않는다', () => {
    const { r } = read((w) => milled(w, boxed(0, 0, 100, 60), 20, [{ loop: boxed(0, 0, 60, 1.2), deep: 15 }, { loop: round(-40, 0, 1), deep: 8 }, { loop: boxed(44, 0, 10, 30), deep: 12 }]), { thin: 1.5, gap: 1.5, hole: 2.5 });
    expect([r.thin, r.gap].map((l) => l.map((s) => Number(s.d.toFixed(3))))).toEqual([[1], [1.2]]);
    expect([r.holes.map((h) => [Number(h.d.toFixed(3)), Number(h.deep.toFixed(3))]), r.voids, r.lumps]).toEqual([[[2, 8]], [], 1]);
    const hollow = read((w) => {
      const [out, inn] = [hexa(w, box(0, 0, 0, 60, 40, 30)), hexa(w, box(5, 5, 5, 55, 35, 25))].map((l) => w.add('CLOSED_SHELL', `'',(${l.map((f) => `#${f}`).join()})`)) as [number, number];
      return w.add('BREP_WITH_VOIDS', `'',#${out},(#${w.add('ORIENTED_CLOSED_SHELL', `'',*,#${inn},.F.`)})`);
    }).r;
    expect(hollow.voids.map((v) => [Math.round(v.volume), v.at.map((c) => Number(c.toFixed(3))), v.faces.length])).toEqual([[50 * 30 * 20, [30, 20, 15], 6]]);
    // 속의 바닥은 바깥에서 놓을 수 있는 면이 아니다
    expect([hollow.poses.length, Math.round(hollow.volume)]).toEqual([6, 72000 - 30000]);
  });

  it('앞세운 것의 차례, 층의 수, 판에 드는지와 몇 개인지, 고른 자세의 STL', () => {
    const { r, d } = read(bar([pts([0, 0], [10, 0], [10, 20], [100, 20], [100, 30], [0, 30])], 10));
    const ways = (aim: Parameters<typeof ranked>[1]): string => ranked(r.poses, aim).slice(0, 3).map((p) => wayText(p.d)).join(' ');
    // 무게중심이 밖인 −Y는 끝에 놓인다. ∓Z는 높이 10에 받침이 없다
    expect([ways('hold'), ways('low'), wayText(ranked(r.poses, 'hold').at(-1)!.d)]).toEqual(['-Z +Z +Y', '-Z +Z +Y', '-Y']);
    expect([layers(10, 0.2), layers(10.01, 0.2), layers(0.05, 0.2)]).toEqual([50, 51, 1]);
    const flat = (w: number, h: number): Pose => ({ high: 5, foot: [0, 0, w, 0, w, h, 0, h] }) as Pose;
    const plate = (w: number, l: number, gap = 0, h: number | null = null) => ({ w, d: l, h, gap });
    // 가로 110 × 10은 100 × 100의 대각선에는 든다. 48 × 23은 돌려 넣을 때 더 많이 든다
    expect([onPlate(flat(110, 10), plate(100, 100))!.fits, onPlate(flat(135, 10), plate(100, 100))!.fits, onPlate(flat(48, 23), plate(100, 100))!.many, onPlate(flat(48, 23), plate(100, 100, 5))!.many, onPlate(flat(48, 23), plate(100, 100, 0, 4))]).toEqual([true, false, 8, 3, { fits: false, tall: true, many: 0, turn: 0 }]);
    expect(anglesIn([0, 0, 110, 0, 110, 10, 0, 10], 100, 100).every((t) => Math.abs(110 * Math.cos(t)) + 10 * Math.sin(t) <= 100.001)).toBe(true);
    // 거울에 비친 자리에서도 바닥이 z = 0이고, 겉이 밖을 본다(부피가 +)
    const m: Mesh3d = { ...d.scene.meshes[0]!, matrix: Float64Array.from([-1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 7, 8, 9, 1]) };
    const pose = r.poses.find((p) => wayText(p.d) === '+Y')!;
    const dv = new DataView(meshesToStl([{ ...m, matrix: Float64Array.from(poseMatrix(m, pose)) }]));
    let [volume, low, high] = [0, Infinity, -Infinity];
    for (let t = 0; t < dv.getUint32(80, true); t++) {
      const [a, b, c] = [0, 1, 2].map((i) => [0, 1, 2].map((k) => dv.getFloat32(84 + t * 50 + 12 + i * 12 + k * 4, true))) as [V3, V3, V3];
      volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
      for (const p of [a, b, c]) [low, high] = [Math.min(low, p[2]), Math.max(high, p[2])];
    }
    expect([volume, low, high].map((v) => Math.round(v * 1000) / 1000 + 0)).toEqual([12000, 0, 30]);
  });
});

it('605차: 구멍을 옆으로 빼 볼 때 온 벽이 걸리면 두 테두리를 따라 잘게 나누지 않는다(일의 양을 칸의 수로)', () => {
  const w = new Moved();
  w.product('판', [milled(w, boxed(0, 0, 80, 80), 10, [-20, 20].flatMap((x) => [-20, 20].map((y) => ({ loop: round(x, y, 4) }))))], w.context('mm'));
  const d = load(w);
  const r = draftOf(bodyOf(shapeOfMesh(d.scene.meshes[0]!, d.faces, d.edges)!, 1)!, [1, 0, 0], null);
  // 고치기 전에는 칸이 17,920개였고, 테두리 곁의 띠를 걸리지 않은 것으로 봐 넓이가 4% 넘게 모자랐다
  expect(r.paint.tri.length).toBeLessThan(400);
  expect(r.faces.reduce((n, f) => n + f.hook, 0) / (4 * 2 * Math.PI * 4 * 10)).toBeCloseTo(1, 1.9);
});
