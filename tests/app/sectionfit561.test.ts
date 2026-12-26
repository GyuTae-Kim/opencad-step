/**
 * 561차: 단면이 비스듬히 자른 원환과 자유 곡면의 윤곽을 꺾은선이 아니라 3차 스플라인으로 맞춘 것(src/app/sectioncut.ts smooth)을 답을 손으로 아는 합성 STEP으로 견준다(실제 CAD 파일 아님).
 * 저장한 글은 앱의 쓰기 코드를 쓰지 않는 읽개(tests/dxfread.ts)로 다시 읽어, 스플라인 위 점과 식의 거리 · 넓이 · 이어지는 끝을 본다
 */
import { describe, expect, it } from 'vitest';
import { stepEdgeIndex, stepFaceIndex } from '../../src/app/docmake';
import { curveOf } from '../../src/app/outline';
import { cutBodies } from '../../src/app/sectioncut';
import { cutPart, sectionDxf } from '../../src/app/sectiondxf';
import { stepToSceneDeferred } from '../../src/scene';
import { loopsOf, readDxf } from '../dxfread';
import { arched } from '../solids';
import { StepText, torus } from '../stepText';

const open = (make: (w: StepText) => number) => {
  const w = new StepText();
  w.product('part', [make(w)], w.context());
  const { scene, surfaces } = stepToSceneDeferred(w.bytes(), { name: 'a.stp' });
  const surf = (t: number, f: number) => {
    const q = surfaces?.tables[t];
    const at = q?.surfs[f];
    return q && at ? { surf: at, k: q.k, origin: q.origin as [number, number, number] } : null;
  };
  return { scene, faces: stepFaceIndex(scene), edges: stepEdgeIndex(scene), surf };
};
const save = (d: ReturnType<typeof open>, normal: readonly number[], offset: number) => {
  const l = Math.hypot(...normal);
  const r = sectionDxf(d, { normal: normal.map((v) => v / l), offset }, () => true, d.surf);
  if (!r.text) throw new Error(r.notes[0]);
  const { entities } = readDxf(r.text.replace(/^999\r\n.*\r\n/, ''));
  const loops = loopsOf(entities, 1e-6);
  return { entities, loops, net: loops.reduce((v, x) => v + (x.layer === 'HOLES' ? -x.area : x.area), 0), notes: r.notes, remark: /^999\r\n(.*)\r\n/.exec(r.text)?.[1] };
};
/** 옮기지 않은 자리의 스플라인들을 촘촘히 읽은 세계의 점들과 앱이 말한 차이 */
const raw = (d: ReturnType<typeof open>, normal: readonly number[], offset: number) => {
  const l = Math.hypot(...normal);
  const f = cutBodies(d.scene.meshes.map((m) => cutPart(d, m, d.surf)), { normal: normal.map((v) => v / l), offset }, { faces: d.faces?.kinds ?? [], edges: d.edges?.kinds ?? [] });
  const [b] = f.bodies;
  const at = b!.loops.flatMap((x) =>
    x.segs.flatMap((s) => {
      if (s.kind !== 'spline') return [];
      const c = curveOf(s);
      const [a, z] = [s.knots[0]!, s.knots.at(-1)!];
      return Array.from({ length: 1501 }, (_, i) => c.evalDerivs(a + ((z - a) * i) / 1500, 0)[0]!).map((p) => [0, 1, 2].map((k) => f.X[k]! * p[0]! + f.Y[k]! * p[1]! + f.n[k]! * f.offset) as [number, number, number]);
    }),
  );
  return { at, n: f.n, sag: b!.fair.sag, bent: b!.bent.n };
};
const splines = (r: ReturnType<typeof save>) => r.entities.filter((e) => e.type === 'SPLINE');
const poles = (r: ReturnType<typeof save>): number[] => splines(r).map((e) => e.c.get(10)!.length);

describe('비스듬히 자른 원환(561차)', () => {
  const [R, r] = [30, 8];

  it('두 고리를 스플라인 하나씩으로 적고, 넓이가 식과 0.03 mm² 안이다', () => {
    const d = open((w) => torus(w, R, r));
    const off = 12;
    const s = save(d, [0, 1, 0], off);
    expect(s.entities.map((e) => `${e.layer} ${e.type}`)).toEqual(['OUTLINE SPLINE', 'OUTLINE SPLINE']);
    // 0.01 mm 꺾은선으로는 점이 130개 남짓이던 고리
    for (const n of poles(s)) expect(n).toBeLessThan(30);
    let want = 0;
    const N = 20000;
    for (let i = 0; i < N; i++) {
      const z = -r + (2 * r * (i + 0.5)) / N;
      const q = Math.sqrt(r * r - z * z);
      want += (2 * (Math.sqrt((R + q) ** 2 - off * off) - Math.sqrt((R - q) ** 2 - off * off)) * 2 * r) / N;
    }
    // 둘레 105 mm 남짓에 0.0011 mm — 꺾은선일 때의 어긋남은 0.19였다
    expect(Math.abs(s.net - want)).toBeLessThan(0.03);
    for (const x of s.loops) expect(x.gap).toBeLessThan(1e-9);
    expect(s.notes[1]).toMatch(/^곡선 2개는 원이나 타원이 아니어서 3차 스플라인으로 적었습니다\(곡선과의 차이 0\.00[01]\d* mm 이하\)\.$/);
    expect(s.notes).toHaveLength(2);
    // 크기는 그 차이보다 잔 자리를 보이지 않는다: 2√(38² − 12²) = 72.111 × 16
    expect(s.notes[0]).toMatch(/크기 72\.11\d? × 16 mm\.$/);
    expect(s.remark).toMatch(/^OpenCAD STEP section: 2 curve\(s\) written as cubic splines, max deviation 0\.00[01]\d* mm$/);
  });

  it('스플라인 위 어디를 재어도 원환의 단면에서 말한 차이 안이다', () => {
    for (const [R1, r1, th, off] of [[30, 8, 90, 12], [22.17, 3.94, 98.2, -1.32], [29.12, 3.25, 161.8, -5.23], [44.31, 5.9, 87.9, 9.92], [24.33, 7.29, 139.1, -17.36], [30, 8, 26, 3]] as const) {
      const a = (th * Math.PI) / 180;
      const s = raw(open((w) => torus(w, R1, r1)), [Math.sin(a), 0, Math.cos(a)], off);
      expect(s.sag).toBeLessThan(1.3e-3);
      expect(s.bent).toBe(0);
      expect(s.at.length).toBeGreaterThan(1500);
      let far = 0;
      for (const [x, y, z] of s.at) {
        const h = Math.hypot(x, y);
        const t = Math.hypot(h - R1, z);
        // 평면 안에서 잰 거리: 원환까지의 거리를 두 면이 이루는 각으로 나눈다
        const c = ((h - R1) / t) * (x / h) * s.n[0]! + (z / t) * s.n[2]!;
        far = Math.max(far, Math.abs(t - r1) / Math.sqrt(1 - c * c));
      }
      expect(far, `R${R1} r${r1} ${th}° ${off}`).toBeLessThanOrEqual(s.sag);
    }
  });

  it('어느 쪽에서 봐도, 기울여 잘라도 넓이가 같고 구멍은 구멍이다', () => {
    const d = open((w) => torus(w, R, r));
    for (const [n, off] of [[[1, 0, 2], 3], [[1, 2, 6], -2], [[0, 1, 0], 22.5]] as const) {
      const [a, b] = [save(d, n, off), save(d, n.map((v) => -v), -off)];
      expect(splines(a).length).toBe(a.entities.length);
      expect(b.net).toBeCloseTo(a.net, 1);
      expect(b.loops.map((l) => l.layer)).toEqual(a.loops.map((l) => l.layer));
    }
  });

  it('두 가닥이 한 점에서 만나 접선이 없는 자리(안쪽에 접하는 평면)는 전처럼 0.01 mm 안의 꺾은선으로 적고 그렇게 말한다', () => {
    const s = save(open((w) => torus(w, R, r)), [0, 1, 0], R - r);
    expect(s.entities.every((e) => e.type === 'LWPOLYLINE')).toBe(true);
    // 두 가닥이 만나는 자리에서 하나로 이어지거나(601차까지) 맞닿은 고리 둘로 나뉜다. 어느 쪽이든 넓이는 식(680.346)에서 꺾은선의 몫(둘레 240 mm × 0.01) 안이다
    expect(s.notes[1]).toMatch(/^곡선 [12]개는 원이나 타원이 아니어서 꺾은선으로 적었습니다\(곡선과의 차이 0\.00\d+ mm 이하\)\.$/);
    expect(s.remark).toMatch(/[12] curve\(s\) written as polylines, max deviation 0\.00\d+ mm$/);
    expect(Math.abs(s.net - 680.346)).toBeLessThan(0.5);
  });
});

describe('자유 곡면(561차)', () => {
  it('포물선 지붕: 스플라인 하나와 곧은 변 셋이 같은 끝점으로 이어지고, 넓이는 식과 0.01 mm² 안', () => {
    const d = open((w) => arched(w, 30));
    // 602차: 넓이의 차이는 맞춘 점이 놓인 자리에 따라 높이마다 0.0035 ~ 0.0083이다(601차에도). 한 높이가 아니라 여럿에서 본다
    for (const off of [2, 4, 8, 14, 19]) expect(Math.abs(save(d, [0, 0, 1], off).net - (200 + 400 / 3)), `${off}`).toBeLessThan(0.01);
    const s = save(d, [0, 0, 1], 12);
    expect(s.entities.map((e) => e.type).sort()).toEqual(['LINE', 'LINE', 'LINE', 'SPLINE']);
    expect(poles(s)[0]).toBeLessThan(16);
    expect(s.loops).toHaveLength(1);
    expect(s.loops[0]!.gap).toBeLessThan(1e-9);
    expect(Math.abs(s.net - (200 + 400 / 3))).toBeLessThan(0.01);
    // 스플라인 위 점은 포물선 y = 10 + x(20 − x)/10 위
    for (const [x, y] of splines(s)[0]!.at) expect(Math.abs(y! - 10 - (x! * (20 - x!)) / 10) / Math.hypot(1, 2 - x! / 5)).toBeLessThan(1.2e-3);
  });

  it('곡면 하나가 가운데서 꺾였으면 그 자리에서 스플라인을 나눠 모서리가 둥글어지지 않는다', () => {
    const roof = { degree: 3, poles: [[20, 10], [18, 18], [15, 17], [12, 19], [7, 16], [2, 18], [0, 10]], knots: [[0, 4], [1, 3], [2, 4]] } as const;
    const s = save(open((w) => arched(w, 30, roof)), [0, 0, 1], 14);
    expect(s.entities.map((e) => e.type).sort()).toEqual(['LINE', 'LINE', 'LINE', 'SPLINE', 'SPLINE']);
    expect(poles(s)).toEqual([4, 4]);
    // 두 베지에(20, 10) → (12, 19) → (0, 10) 아래 넓이
    const under = (p: readonly (readonly [number, number])[]): number => {
      let [v, x, y] = [0, p[0]![0], p[0]![1]];
      for (let i = 1; i <= 4000; i++) {
        const t = i / 4000;
        const w = [(1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3];
        const [a, b] = [0, 1].map((k) => p.reduce((q, c, j) => q + w[j]! * c[k as 0 | 1], 0)) as [number, number];
        v += ((b + y) / 2) * (x - a);
        [x, y] = [a, b];
      }
      return v;
    };
    expect(Math.abs(s.net - under(roof.poles.slice(0, 4)) - under(roof.poles.slice(3)))).toBeLessThan(0.01);
    // 꺾인 점은 두 스플라인의 끝이고 식의 자리다(근처의 표본 점이 아니다)
    for (const e of splines(s)) expect(Math.min(...[e.at[0]!, e.at.at(-1)!].map(([x, y]) => Math.hypot(x! - 12, y! - 19)))).toBeLessThan(1e-5);
  });
});
