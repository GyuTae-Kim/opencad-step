/**
 * 559차: 켜 둔 단면이 자른 자리의 윤곽 DXF(src/app/sectioncut.ts · sectiondxf.ts · dxf.ts)를 답을 손으로 아는 합성 STEP으로 견준다(실제 CAD 파일 아님).
 * 저장한 글은 앱의 쓰기 코드를 쓰지 않는 읽개(tests/dxfread.ts)로 다시 읽고, 넓이는 화면 삼각형을 자른 넓이(이 파일의 fill)와도 견준다
 */
import type { Mesh3d } from 'opencad-viewer3d/types';
import { describe, expect, it } from 'vitest';
import { sectionDxf } from '../../src/app/sectiondxf';
import { stepEdgeIndex, stepFaceIndex } from '../../src/app/docmake';
import { stepToSceneDeferred } from '../../src/scene';
import { asm, type V3 } from '../asmText';
import { loopsOf, readDxf, type Dxf } from '../dxfread';
import { Rounded } from '../faceText';
import { drilled } from '../holeText';
import { arched, extrude, FreeText, pts, rect, rev, revolve, slot, type Seg } from '../solids';
import { sphere, StepText, torus, type P3 } from '../stepText';

const open = (w: StepText, touch: (m: Mesh3d) => Mesh3d = (m) => m) => {
  const { scene: s, surfaces } = stepToSceneDeferred(w.bytes(), { name: 'a.stp' });
  const scene = { ...s, meshes: s.meshes.map(touch) };
  const surf = (t: number, f: number) => {
    const q = surfaces?.tables[t];
    const at = q?.surfs[f];
    return q && at ? { surf: at, k: q.k, origin: q.origin as [number, number, number] } : null;
  };
  return { scene, faces: stepFaceIndex(scene), edges: stepEdgeIndex(scene), surf };
};
const one = (make: (w: StepText) => number, w = new StepText(), unit: 'mm' | 'inch' = 'mm') => {
  const c = w.context(unit);
  w.product('part', [make(w)], c);
  return open(w);
};
type Doc = ReturnType<typeof open>;
const unit = (v: readonly number[]): V3 => v.map((x) => x / Math.hypot(...v)) as V3;

/** 화면 삼각형을 자른 넓이: 삼각형마다 자른 선분을 재료가 왼쪽에 오게 돌려 ½∮ */
const fill = (d: Doc, n: V3, off: number): number => {
  const X = unit(Math.abs(n[2]) > 0.9 ? [n[2], 0, -n[0]] : [-n[1], n[0], 0]);
  const Y: V3 = [n[1] * X[2] - n[2] * X[1], n[2] * X[0] - n[0] * X[2], n[0] * X[1] - n[1] * X[0]];
  let sum = 0;
  for (const m of d.scene.meshes) {
    const M = m.matrix ?? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    const o = m.origin ?? [0, 0, 0];
    const hand = M[0]! * (M[5]! * M[10]! - M[9]! * M[6]!) - M[4]! * (M[1]! * M[10]! - M[9]! * M[2]!) + M[8]! * (M[1]! * M[6]! - M[5]! * M[2]!) < 0 ? -1 : 1;
    const at = (i: number): V3 => {
      const v = [0, 1, 2].map((k) => m.positions[i * 3 + k]! + o[k]!);
      return [0, 1, 2].map((k) => M[k]! * v[0]! + M[k + 4]! * v[1]! + M[k + 8]! * v[2]! + M[k + 12]!) as V3;
    };
    const I = m.indices!;
    for (let t = 0; t < I.length; t += 3) {
      const p = [at(I[t]!), at(I[t + 1]!), at(I[t + 2]!)];
      const s = p.map((q) => q[0]! * n[0] + q[1]! * n[1] + q[2]! * n[2] - off);
      let [from, to] = [null, null] as [number[] | null, number[] | null];
      for (let k = 0; k < 3; k++) {
        const j = (k + 1) % 3;
        if (s[k]! > 0 === s[j]! > 0) continue;
        const w = s[k]! / (s[k]! - s[j]!);
        const q = [0, 1, 2].map((c) => p[k]![c]! + (p[j]![c]! - p[k]![c]!) * w);
        const r = [q[0]! * X[0] + q[1]! * X[1] + q[2]! * X[2], q[0]! * Y[0] + q[1]! * Y[1] + q[2]! * Y[2]];
        if (s[k]! > 0) from = r;
        else to = r;
      }
      if (from && to) sum += (hand * (from[0]! * to[1]! - from[1]! * to[0]!)) / 2;
    }
  }
  return sum;
};
interface Saved {
  dxf: Dxf;
  loops: ReturnType<typeof loopsOf>;
  kinds: string[];
  net: number;
  size: [number, number];
  notes: string[];
  text: string;
  screen: number;
}
const save = (d: Doc, normal: readonly number[], offset: number, shown: (id: string) => boolean = () => true): Saved => {
  const n = unit(normal);
  const r = sectionDxf(d, { normal: n, offset }, shown, d.surf);
  if (!r.text) throw new Error(r.notes[0]);
  const dxf = readDxf(r.text.replace(/^999\r\n.*\r\n/, ''));
  const loops = loopsOf(dxf.entities, 1e-6);
  const p = dxf.entities.flatMap((e) => e.at);
  const lo = [0, 1].map((k) => Math.min(...p.map((q) => q[k]!)));
  const hi = [0, 1].map((k) => Math.max(...p.map((q) => q[k]!)));
  // 왼쪽 아래가 원점
  expect(lo).toEqual([expect.closeTo(0, 2), expect.closeTo(0, 2)]);
  return {
    dxf,
    loops,
    kinds: loops.map((l) => `${l.layer} ${l.types.split('+').sort().join('+')}`),
    net: loops.reduce((v, l) => v + (l.layer === 'HOLES' ? -l.area : l.area), 0),
    size: [hi[0]!, hi[1]!],
    notes: r.notes,
    text: r.text,
    screen: fill(d, n, offset),
  };
};
/** 넓이가 손셈과 같고(소수 dec자리), 화면 채움과도 화면 삼각형의 처짐 안에서 같다 */
const same = (r: Saved, want: number, dec = 5, off = 0.02): void => {
  expect(r.net).toBeCloseTo(want, dec);
  expect(Math.abs(r.screen - want)).toBeLessThan(want * off);
  expect(Math.max(...r.loops.map((l) => l.gap))).toBeLessThan(1e-7);
};
/** 면에 꼭 놓인 평면은 화면 삼각형으로는 어느 쪽인지 갈리지 않아 손셈으로만 */
const flush = (r: Saved, want: number, dec = 5): void => same({ ...r, screen: want }, want, dec);

describe('559차 단면 윤곽 DXF: 손으로 아는 답', () => {
  const tube = (): Doc => one((w) => extrude(w, [rect(0, 0, 80, 40), rev(rect(3, 3, 77, 37))], 0, 100));

  it('네모관: 수직이면 닫힌 LWPOLYLINE 둘, 비스듬하면 1/cos만큼 긴 네모, 길이 방향이면 벽 둘', () => {
    const d = tube();
    const r = save(d, [0, 0, 1], 50);
    expect(r.kinds).toEqual(['OUTLINE LWPOLYLINE', 'HOLES LWPOLYLINE']);
    same(r, 80 * 40 - 74 * 34);
    expect(r.size).toEqual([80, 40].map((v) => expect.closeTo(v, 9)));
    expect(r.notes).toEqual(['단면 윤곽을 DXF로 저장했습니다: 부품 1개 · 바깥 윤곽 1개 · 구멍 1개 · 크기 80 × 40 mm.']);
    const a = 0.5;
    const q = save(d, [0, Math.sin(a), Math.cos(a)], 50);
    same(q, (80 * 40 - 74 * 34) / Math.cos(a));
    expect(q.size).toEqual([80, 40 / Math.cos(a)].map((v) => expect.closeTo(v, 6)));
    const long = save(d, [0, 1, 0], 20);
    expect(long.kinds).toEqual(['OUTLINE LWPOLYLINE', 'OUTLINE LWPOLYLINE']);
    same(long, 2 * 3 * 100);
  });

  it('둥근 관: 수직이면 CIRCLE 둘, 비스듬하면 ELLIPSE 둘, 축을 담으면 네모 둘, 벽만 지나면 네모 하나', () => {
    const d = one((w) => revolve(w, pts([15, 0], [20, 0], [20, 100], [15, 100])));
    const r = save(d, [0, 0, 1], 33);
    expect(r.dxf.entities.map((e) => [e.layer, e.type, e.c.get(40)![0]])).toEqual([['OUTLINE', 'CIRCLE', 20], ['HOLES', 'CIRCLE', 15]]);
    same(r, Math.PI * (400 - 225), 9);
    const a = Math.PI / 6;
    const q = save(d, [Math.sin(a), 0, Math.cos(a)], 45);
    expect(q.kinds).toEqual(['OUTLINE ELLIPSE', 'HOLES ELLIPSE']);
    same(q, (Math.PI * (400 - 225)) / Math.cos(a), 6);
    // 긴 반지름 R / cos, 비 cos
    expect(q.dxf.entities.map((e) => [Math.hypot(e.c.get(11)![0]!, e.c.get(21)![0]!), e.c.get(40)![0]])).toEqual([20, 15].map((v) => [expect.closeTo(v / Math.cos(a), 6), expect.closeTo(Math.cos(a), 9)]));
    const axis = save(d, [0.6, 0.8, 0], 0);
    expect(axis.kinds).toEqual(['OUTLINE LWPOLYLINE', 'OUTLINE LWPOLYLINE']);
    same(axis, 2 * 5 * 100);
    const wall = save(d, [0, 1, 0], 17.5);
    expect(wall.kinds).toEqual(['OUTLINE LWPOLYLINE']);
    same(wall, 2 * Math.sqrt(400 - 17.5 ** 2) * 100, 5, 0.03);
    // 끝면까지 걸친 비스듬한 단면: 타원 호와 직선
    const end = save(d, [Math.sin(1.2), 0, Math.cos(1.2)], 8);
    expect(end.kinds.join()).toContain('ELLIPSE');
    expect(Math.abs(end.net - end.screen)).toBeLessThan(end.net * 0.02);
  });

  it('ㄱ형강과 둥근 모서리 판 · 긴 구멍 · 반원 둘로 적은 구멍: 바깥에서 본 모양 그대로이고 호는 ARC, 반원 둘은 CIRCLE 하나', () => {
    const L = pts([0, 0], [50, 0], [50, 5], [5, 5], [5, 30], [0, 30]);
    const r = save(one((w) => extrude(w, [L], 0, 200)), [0, 0, 1], 120);
    same(r, 50 * 5 + 5 * 25);
    const corner = (x: Saved, at: [number, number]): boolean => x.dxf.entities[0]!.at.some((p) => Math.hypot(p[0] - at[0], p[1] - at[1]) < 1e-6);
    // 위에서 보면 안쪽 모서리가 (5, 5), 뒤집으면(아래에서 올려다봄) 위아래가 바뀐다
    expect(corner(r, [5, 5])).toBe(true);
    const under = save(one((w) => extrude(w, [L], 0, 200)), [0, 0, -1], -120);
    expect([corner(under, [5, 25]), corner(under, [45, 25])]).toEqual([true, false]);
    const [W, H, R] = [80, 50, 6];
    const plate: Seg[] = [
      { p: [R, 0] }, { p: [W - R, 0], arc: [W - R, R, true] }, { p: [W, R] }, { p: [W, H - R], arc: [W - R, H - R, true] },
      { p: [W - R, H] }, { p: [R, H], arc: [R, H - R, true] }, { p: [0, H - R] }, { p: [0, R], arc: [R, R, true] },
    ];
    const move = (s: Seg[], x: number, y: number): Seg[] => s.map(({ p, arc }) => ({ p: [p[0] + x, p[1] + y], ...(arc ? { arc: [arc[0] + x, arc[1] + y, arc[2]] as [number, number, boolean] } : {}) }));
    const halves = rev([{ p: [3, 0], arc: [0, 0, true] }, { p: [-3, 0], arc: [0, 0, true] }]);
    const d = one((w) => extrude(w, [plate, move(rev(slot(12, 4)), 25, 20), move(halves, 60, 20)], 0, 5));
    const q = save(d, [0, 0, 1], 2.5);
    expect(q.kinds.sort()).toEqual(['HOLES ARC+ARC+LINE+LINE', 'HOLES CIRCLE', 'OUTLINE ARC+ARC+ARC+ARC+LINE+LINE+LINE+LINE']);
    same(q, W * H - (4 - Math.PI) * 36 - (12 * 8 + Math.PI * 16) - Math.PI * 9, 6);
  });

  it('구멍 난 판을 구멍 가운데로 자르면 네모 둘, 단붙이 축을 축으로 자르면 한 윤곽', () => {
    const plate = one((w) => drilled(w, [60, 40, 8], [[20, 20, pts([5, 8], [5, 0])]]));
    const r = save(plate, [0, 1, 0], 20);
    expect(r.kinds).toEqual(['OUTLINE LWPOLYLINE', 'OUTLINE LWPOLYLINE']);
    expect(r.loops.map((l) => l.area).sort((a, b) => a - b)).toEqual([15 * 8, 35 * 8].map((v) => expect.closeTo(v, 6)));
    same(r, 50 * 8);
    const shaft = one((w) => revolve(w, pts([0, 0], [10, 0], [10, 30], [16, 30], [16, 45], [8, 45], [8, 70], [0, 70])));
    for (const n of [[1, 0, 0], [0, 1, 0], [0.8, -0.6, 0]] as P3[]) {
      const s = save(shaft, n, 0);
      expect(s.kinds).toEqual(['OUTLINE LWPOLYLINE']);
      same(s, 2 * (10 * 30 + 16 * 15 + 8 * 25));
      expect(s.size).toEqual([32, 70].map((v) => expect.closeTo(v, 6)));
    }
  });

  it('원뿔대: 수직 CIRCLE, 축을 담으면 사다리꼴, 비스듬하면 타원, 옆으로 비켜 자르면 쌍곡선(SPLINE)이 원뿔 위에 놓인다', () => {
    const [r0, r1, h] = [30, 12, 36];
    const k = (r1 - r0) / h;
    const d = one((w) => revolve(w, pts([0, 0], [r0, 0], [r1, h], [0, h])));
    const r = save(d, [0, 0, 1], 10);
    expect(r.dxf.entities.map((e) => [e.type, e.c.get(40)![0]])).toEqual([['CIRCLE', expect.closeTo(r0 + k * 10, 9)]]);
    same(r, Math.PI * (r0 + k * 10) ** 2, 6);
    same(save(d, [0, 1, 0], 0), (r0 + r1) * h, 6);
    // 기울기 0.2로 z = 18을 지나는 평면: 원뿔과 만나는 타원
    const t = 0.2;
    const q = save(d, [-t, 0, 1], 18 / Math.hypot(1, t));
    expect(q.kinds).toEqual(['OUTLINE ELLIPSE']);
    // z = 18 + t x 위에서 x² + y² = (r0 + k z)²: 바닥에 비친 타원의 넓이를 1/cos배
    const [m, e] = [r0 + k * 18, k * t];
    same(q, ((Math.PI * m * m) / (1 - e * e) ** 1.5) * Math.hypot(1, t), 5);
    const y = 7;
    const s = save(d, [0, 1, 0], y);
    expect(s.kinds).toEqual(['OUTLINE LINE+LINE+SPLINE+SPLINE']);
    let want = 0;
    const N = 20000;
    for (let i = 0; i < N; i++) want += (2 * Math.sqrt((r0 + (k * h * (i + 0.5)) / N) ** 2 - y * y) * h) / N;
    same(s, want, 3);
    // 저장한 곡선 위 점이 모두 원뿔 위(가운데 x가 원점에서 옮겨졌다)
    const half = Math.sqrt(r0 * r0 - y * y);
    for (const c of s.dxf.entities.filter((x) => x.type === 'SPLINE')) for (const [x, z] of c.at) expect(Math.hypot(x - half, y)).toBeCloseTo(r0 + k * z, 6);
    expect(s.notes).toHaveLength(1);
    // 꼭짓점이 있는 원뿔을 축으로 자르면 세모
    const tip = one((w) => revolve(w, pts([0, 0], [20, 0], [0, 50])));
    same(save(tip, [0.6, 0.8, 0], 0), 20 * 50, 6);
  });

  it('구: 어느 쪽으로 잘라도 CIRCLE, 화면 삼각형보다 얕은 꼭대기도', () => {
    const d = one((w) => sphere(w, 25));
    for (const [n, off] of [[[0, 0, 1], 7], [[1, 2, 2], 20], [[1, 0, 0], 0], [[0, 0, 1], 24.99], [[0.3, 0.1, 1], 24.98]] as [P3, number][]) {
      const r = save(d, n, off);
      expect(r.kinds).toEqual(['OUTLINE CIRCLE']);
      expect(r.dxf.entities[0]!.c.get(40)![0]).toBeCloseTo(Math.sqrt(625 - off * off), 6);
    }
  });

  it('원환: 수직이면 동심원 둘, 축을 담으면 관의 원 둘, 그 밖은 0.01 mm 안의 3차 스플라인으로 적고 그 수와 오차를 알림과 파일에 적는다', () => {
    const [R, r] = [30, 8];
    const d = one((w) => torus(w, R, r));
    const top = save(d, [0, 0, 1], 3);
    const w = Math.sqrt(r * r - 9);
    expect(top.dxf.entities.map((e) => [e.layer, e.type, e.c.get(40)![0]])).toEqual([['OUTLINE', 'CIRCLE', expect.closeTo(R + w, 6)], ['HOLES', 'CIRCLE', expect.closeTo(R - w, 6)]]);
    const axis = save(d, [1, 1, 0], 0);
    expect(axis.kinds).toEqual(['OUTLINE CIRCLE', 'OUTLINE CIRCLE']);
    same(axis, 2 * Math.PI * r * r, 6);
    const off = 12;
    const s = save(d, [0, 1, 0], off);
    expect(s.kinds).toEqual(['OUTLINE SPLINE', 'OUTLINE SPLINE']);
    let want = 0;
    const N = 20000;
    for (let i = 0; i < N; i++) {
      const z = -r + (2 * r * (i + 0.5)) / N;
      const q = Math.sqrt(r * r - z * z);
      want += (2 * (Math.sqrt((R + q) ** 2 - off * off) - Math.sqrt((R - q) ** 2 - off * off)) * 2 * r) / N;
    }
    expect(Math.abs(s.net - want)).toBeLessThan(0.01 * 2 * 2 * Math.PI * 9);
    expect(s.notes[1]).toMatch(/^곡선 2개는 원이나 타원이 아니어서 3차 스플라인으로 적었습니다\(곡선과의 차이 0\.00\d+ mm 이하\)\.$/);
    expect(s.text.split('\r\n').slice(0, 2)).toEqual(['999', expect.stringMatching(/^OpenCAD STEP section: 2 curve\(s\) written as cubic splines, max deviation 0\.0\d+ mm$/)]);
    // 스플라인 위 점은 모두 원환에서 0.01 mm 안
    const mid = s.size[0] / 2;
    for (const e of s.dxf.entities) for (const [x, z] of e.at) expect(Math.abs(Math.hypot(Math.hypot(x - mid, off) - R, z - r) - r)).toBeLessThan(2e-3);
  });

  it('원환 꼭대기: 화면 삼각형을 자른 길이 여러 섬으로 끊기는 자리도 동심원 둘이고, 어느 쪽에서 봐도 같다', () => {
    const d = one((w) => torus(w, 20, 7));
    for (const off of [6.94, 6.9454, 6.99]) {
      const w = Math.sqrt(49 - off * off);
      for (const way of [1, -1]) {
        const r = save(d, [0, 0, way], off);
        expect(r.dxf.entities.map((e) => [e.layer, e.type, e.c.get(40)![0]]), String(off)).toEqual([['OUTLINE', 'CIRCLE', expect.closeTo(20 + w, 6)], ['HOLES', 'CIRCLE', expect.closeTo(20 - w, 6)]]);
      }
    }
  });

  it('원뿔 꼭짓점 곁을 자른 거의 꺾인 쌍곡선도 구멍이고, 저장한 두 곡선은 식의 구멍 넓이와 같다', () => {
    // 60 × 40 × 12 판에 Ø12 구멍(z 5까지)과 (0, 2)로 닫히는 원뿔 바닥
    const d = one((w) => drilled(w, [60, 40, 12], [[48, 27, pts([6, 12], [6, 5], [0, 2])]]));
    for (const off of [35.3, 35.36, 35.3668, 35.4]) {
      const r = save(d, [1, 0, 1], off);
      expect(r.kinds, String(off)).toEqual(['OUTLINE LWPOLYLINE', 'HOLES ELLIPSE+SPLINE']);
      same(r, r.net, 5, 0.01);
      expect(r.loops[1]!.area).toBeLessThan(60);
    }
  });

  it('자유 곡면 벽(민 포물선): 식 위에서 0.01 mm 안의 3차 스플라인, 곧은 벽은 직선 그대로', () => {
    const d = one((w) => arched(w, 30));
    const r = save(d, [0, 0, 1], 12);
    expect(r.loops).toHaveLength(1);
    expect(Math.abs(r.net - (200 + 400 / 3))).toBeLessThan(0.01 * 30);
    expect(r.size).toEqual([20, 20].map((v) => expect.closeTo(v, 2)));
    expect(r.notes[1]).toMatch(/^곡선 1개는 원이나 타원이 아니어서 3차 스플라인으로 적었습니다\(곡선과의 차이 0\.0\d+ mm 이하\)\.$/);
    const long = save(d, [1, 0, 0], 5);
    // x = 5: 지붕 높이 10 + 4 · 10 · (5/20)(15/20) = 17.5
    expect(long.kinds).toEqual(['OUTLINE LWPOLYLINE']);
    expect(long.net).toBeCloseTo(17.5 * 30, 3);
    // 곡면 정의를 받지 못했으면 화면 삼각형 위의 꺾은선이고 그 차이를 그대로 말한다
    const bare = save({ ...d, surf: () => null }, [0, 0, 1], 12);
    expect(bare.notes[1]).toContain('곡선 1개는 원이나 타원이 아니어서 꺾은선으로 적었습니다');
    expect(Math.abs(bare.net - (200 + 400 / 3))).toBeLessThan(2);
  });
});

describe('559차 단면 윤곽 DXF: 평면이 면 · 모서리 · 꼭짓점을 꼭 지날 때와 스칠 때', () => {
  it('끝면 · 단 높이에 놓인 평면은 남는 쪽의 윤곽을, 마주 보는 모서리를 지나면 대각 단면을 낸다', () => {
    const d = one((w) => extrude(w, [rect(0, 0, 30, 20)], 0, 10));
    flush(save(d, [0, 0, 1], 10), 600);
    // 아래쪽 끝면에서 위를 남기면 그 면, 아무것도 남지 않으면 까닭
    flush(save(d, [0, 0, -1], 0), 600);
    expect(sectionDxf(d, { normal: [0, 0, 1], offset: 0 }, () => true, null).notes).toEqual(['단면이 지나는 부품이 없어 저장하지 않았습니다. 단면 위치를 부품 안으로 옮기십시오.']);
    const diag = save(d, [20, -30, 0], 0);
    expect(diag.kinds).toEqual(['OUTLINE LWPOLYLINE']);
    same(diag, Math.hypot(30, 20) * 10);
    // 꼭짓점 셋을 지나는 평면: 정육면체의 정삼각형
    const cube = one((w) => extrude(w, [rect(0, 0, 10, 10)], 0, 10));
    same(save(cube, [1, 1, 1], 10 / Math.sqrt(3)), (Math.sqrt(3) / 4) * 200);
    // 단 높이(낮은 턱의 윗면 z = 4)에서: 남는 쪽은 온 바닥, 뒤집으면 솟은 쪽만
    const step = one((w) => extrude(w, [pts([0, 0], [30, 0], [30, 4], [12, 4], [12, 15], [0, 15])], 0, 20));
    flush(save(step, [0, 1, 0], 4), 30 * 20);
    flush(save(step, [0, -1, 0], -4), 12 * 20);
    flush(save(step, [1, 0, 0], 12), 15 * 20);
    flush(save(step, [-1, 0, 0], -12), 4 * 20);
  });

  it('구멍 · 축에 스치는 평면은 자르지 않은 것이고, 화면 삼각형이 놓친 얕은 구멍도 식으로 찾는다', () => {
    const plate = (r: number): Doc => one((w) => drilled(w, [60, 40, 8], [[30, 20, pts([r, 8], [r, 0])]]));
    for (const y of [25, 15]) {
      const r = save(plate(5), [0, 1, 0], y);
      expect(r.kinds).toEqual(['OUTLINE LWPOLYLINE']);
      same(r, 60 * 8);
      same(save(plate(5), [0, -1, 0], -y), 60 * 8);
    }
    // 구멍 꼭대기 바로 안쪽(0.02 mm): 화면 삼각형은 스치지만 구멍은 2√(2·5·0.02)만큼 끊는다
    for (const [y, r] of [[24.98, 5], [15.02, 5], [25.4, 5.41]] as const) {
      const w = 2 * Math.sqrt(r * r - (y - 20) ** 2);
      const q = save(plate(r), [0, 1, 0], y);
      expect(q.kinds).toEqual(['OUTLINE LWPOLYLINE', 'OUTLINE LWPOLYLINE']);
      expect(q.net).toBeCloseTo((60 - w) * 8, 5);
    }
    const shaft = one((w) => revolve(w, pts([0, 0], [10, 0], [10, 50], [0, 50])));
    expect(sectionDxf(shaft, { normal: [1, 0, 0], offset: 10 }, () => true, null).text).toBeUndefined();
    const thin = save(shaft, [1, 0, 0], 9.99);
    expect(thin.kinds).toEqual(['OUTLINE LWPOLYLINE']);
    expect(thin.net).toBeCloseTo(2 * Math.sqrt(100 - 9.99 ** 2) * 50, 5);
    // 비스듬한 단면이 끝면 가장자리만 얇게 베는 자리
    const chip = save(shaft, [1, 0, 1], (50 + 9.98) / Math.SQRT2);
    expect(chip.kinds).toEqual(['OUTLINE ELLIPSE+LINE']);
    expect(chip.net).toBeGreaterThan(0);
  });
});

describe('559차 단면 윤곽 DXF: 놓인 자리 · 단위 · 반올림 · 다른 꼴의 곡면', () => {
  const post = (w: StepText): number => extrude(w, [rect(0, 0, 40, 30), rev([{ p: [16, 9], arc: [10, 9, true] }, { p: [4, 9], arc: [10, 9, true] }])], 0, 50);
  const area = 40 * 30 - 36 * Math.PI;

  it('기울어 놓인 조립 부품과 거울 자리: 놓인 자리에서 자르고, 부품마다 따로 닫힌 고리, 숨긴 부품은 뺀다', () => {
    const a = 0.4;
    const d = open(asm('조립', (w, c) => {
      const p = w.product('기둥', [post(w)], c);
      return [[p, [500, 300, 20], [Math.cos(a), Math.sin(a), 0]], [p, [600, 300, 20]]];
    }));
    const both = save(d, [0, 0, 1], 45);
    expect(both.kinds.filter((k) => k.startsWith('OUTLINE'))).toHaveLength(2);
    same(both, 2 * area, 4);
    expect(both.notes[0]).toContain('부품 2개 · 바깥 윤곽 2개 · 구멍 2개');
    const [first] = d.scene.meshes;
    const single = save(d, [0, 0, 1], 45, (id) => id === first!.id);
    expect(single.net).toBeCloseTo(area, 4);
    expect(sectionDxf(d, { normal: [0, 0, 1], offset: 45 }, () => false, null)).toEqual({ notes: ['단면이 지나는 부품이 모두 숨겨져 있어 저장하지 않았습니다. 부품을 보이게 하고 다시 저장하십시오.'] });
    // 거울 자리와 두 배로 키운 자리
    const w = new StepText();
    w.product('기둥', [post(w)], w.context());
    const mirror = save(open(w, (m) => ({ ...m, matrix: Float64Array.of(-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 70, 0, 0, 1) })), [0, 0, 1], 25);
    same(mirror, area, 5);
    // 구멍은 x 10에 있었으니 거울에서는 오른쪽 끝에서 10
    expect(mirror.dxf.entities.find((e) => e.type === 'CIRCLE')!.c.get(10)![0]).toBeCloseTo(30, 6);
    const twice = save(open(w, (m) => ({ ...m, matrix: Float64Array.of(2, 0, 0, 0, 0, 2, 0, 0, 0, 0, 2, 0, 0, 0, 0, 1) })), [0, 0, 1], 50);
    same(twice, area * 4, 4);
  });

  it('소수 셋째 자리로 반올림한 파일(돌려 놓은 좌표): 같은 도형, 넓이는 반올림만큼, 끝점은 여전히 같은 점', () => {
    const a = 0.7123;
    const turn = ([x, y]: [number, number]): [number, number] => [11.1111 + x * Math.cos(a) - y * Math.sin(a), 22.2222 + x * Math.sin(a) + y * Math.cos(a)];
    const spin = (s: Seg[]): Seg[] => s.map(({ p, arc }) => ({ p: turn(p), ...(arc ? { arc: [...turn([arc[0], arc[1]]), arc[2]] as [number, number, boolean] } : {}) }));
    const R = 6;
    const round: Seg[] = [{ p: [R, 0] }, { p: [80 - R, 0], arc: [80 - R, R, true] }, { p: [80, R] }, { p: [80, 50 - R], arc: [80 - R, 50 - R, true] }, { p: [80 - R, 50] }, { p: [R, 50], arc: [R, 50 - R, true] }, { p: [0, 50 - R] }, { p: [0, R], arc: [R, R, true] }];
    const pill = rev(slot(20, 25)).map(({ p, arc }): Seg => ({ p: [p[0] / 5 + 40, p[1] / 5 + 25], ...(arc ? { arc: [arc[0] / 5 + 40, arc[1] / 5 + 25, arc[2]] as [number, number, boolean] } : {}) }));
    const want = 80 * 50 - (4 - Math.PI) * 36 - (4 * 10 + Math.PI * 25);
    for (const w of [new Rounded(3, 6), new Rounded(3, 3)]) {
      const d = one((t) => extrude(t, [spin(round), spin(pill)], 0, 30), w);
      for (const [n, z] of [[[0, 0, 1], 12], [[0, 0, 1], 30], [[0, 0, -1], 0]] as [P3, number][]) {
        const r = save(d, n, z);
        expect(r.kinds.sort()).toEqual(['HOLES ARC+ARC+LINE+LINE', 'OUTLINE ARC+ARC+ARC+ARC+LINE+LINE+LINE+LINE']);
        flush(r, want, 0);
        expect(r.notes).toHaveLength(1);
      }
    }
  });

  it('인치 파일은 $INSUNITS 1', () => {
    const d = one((w) => drilled(w, [4, 2, 0.5], [[1, 1, pts([0.25, 0.5], [0.25, 0])]]), new StepText(), 'inch');
    const r = save(d, [0, 0, 1], 0.2);
    expect(r.kinds).toEqual(['OUTLINE LWPOLYLINE', 'HOLES CIRCLE']);
    same(r, 8 - Math.PI / 16, 6);
    expect(r.dxf.header.get('$INSUNITS')).toBe('1');
    expect(r.notes[0]).toContain('크기 4 × 2 in.');
  });

  it('돌린 직선 · 민 원 · 유리 B-스플라인으로 적은 원기둥도 CIRCLE · ELLIPSE · 직선', () => {
    for (const form of ['돌출', '회전', 'B-스플라인'] as const) {
      const w = new FreeText();
      const c = w.context();
      w.form = form;
      w.product('p', [drilled(w, [60, 40, 8], [[20, 20, pts([5, 8], [5, 0])]])], c);
      const d = open(w);
      const r = save(d, [0, 0, 1], 3);
      expect([form, r.kinds]).toEqual([form, ['OUTLINE LWPOLYLINE', 'HOLES CIRCLE']]);
      expect(r.dxf.entities[1]!.c.get(40)![0]).toBeCloseTo(5, 6);
      same(r, 60 * 40 - 25 * Math.PI, 5);
      const q = save(d, [0, 1, 0], 22);
      expect(q.kinds).toEqual(['OUTLINE LWPOLYLINE', 'OUTLINE LWPOLYLINE']);
      same(q, (60 - 2 * Math.sqrt(21)) * 8, 5);
      expect(save(d, [0.3, 0, 1], 9).kinds).toEqual(['OUTLINE LWPOLYLINE', 'HOLES ELLIPSE']);
    }
  });

  it('닫히지 않은 껍질은 열린 윤곽으로 저장하고 그 수를 말한다', () => {
    const w = new StepText();
    const c = w.context();
    // 옆면 셋만 있는 ㄷ자 껍질
    const P: P3[] = [[0, 0, 0], [30, 0, 0], [30, 20, 0], [0, 20, 0], [0, 0, 10], [30, 0, 10], [30, 20, 10], [0, 20, 10]];
    const V = P.map((p) => w.vertex(p));
    const made = new Map<string, number>();
    const quad = (z: P3, ...q: number[]): number =>
      w.face([w.bound(w.loop(q.map((i, k) => {
        const j = q[(k + 1) % 4]!;
        const key = `${Math.min(i, j)}-${Math.max(i, j)}`;
        if (!made.has(key)) made.set(key, w.edge(V[Math.min(i, j)]!, V[Math.max(i, j)]!, w.line(P[Math.min(i, j)]!, P[Math.max(i, j)]!)));
        return w.oe(made.get(key)!, i < j);
      })))], w.plane(P[q[0]!]!, z, [0, 0, 1]));
    const shell = w.add('OPEN_SHELL', `'',(${[quad([0, -1, 0], 0, 1, 5, 4), quad([1, 0, 0], 1, 2, 6, 5), quad([0, 1, 0], 2, 3, 7, 6)].map((x) => `#${x}`).join(',')})`);
    w.product('껍질', [w.add('SHELL_BASED_SURFACE_MODEL', `'',(#${shell})`)], c, 'MANIFOLD_SURFACE_SHAPE_REPRESENTATION');
    const r = sectionDxf(open(w), { normal: [0, 0, 1], offset: 4 }, () => true, null);
    expect(r.notes[1]).toBe('윤곽 1개는 닫히지 않습니다. 파일의 면이 그 자리에서 이어져 있지 않습니다.');
    const e = readDxf(r.text!).entities;
    expect(e.map((x) => [x.type, x.c.get(70), x.at.length])).toEqual([['LWPOLYLINE', [0], 4]]);
  });
});

/** 아무 자세로 돌려 놓고 소수 셋째 자리로 반올림해 적은 파일 — 끝점이 곡면에서 0.001 mm까지 벗어난다 */
describe('559차 단면 윤곽 DXF: 돌려 놓고 반올림한 부품', () => {
  const turn = (a: number, b: number): ((p: readonly number[]) => V3) => {
    const [ca, sa, cb, sb] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)];
    return ([x, y, z]) => [ca * (cb * x! + sb * z!) - sa * y!, sa * (cb * x! + sb * z!) + ca * y!, cb * z! - sb * x!];
  };
  class Posed extends Rounded {
    constructor(
      private to: (p: readonly number[]) => V3,
      at = 3,
      way = 6,
      private move: V3 = [0, 0, 0],
    ) {
      super(at, way);
    }
    override pt(p: P3): number {
      return super.pt(this.to(p).map((v, i) => v + this.move[i]!) as V3);
    }
    override dir(p: P3): number {
      return super.dir(this.to(p));
    }
  }
  const poses = [[0.3, 0.7], [1.1, 0.4], [2.3, 1.2], [4, 0.9], [5.2, 0.2]] as const;

  it('축을 거의 담은 평면으로 자른 원뿔은 곧은 변으로 — 두 접선이 나란해도 엉뚱한 쪽으로 뻗지 않는다', () => {
    // 거의 곧은 원뿔(0.01 mm 벌어짐)과 5° 원뿔
    const prof = pts([0, 0], [11.181, 0], [11.181, 54.351], [13.121, 54.351], [13.131, 64.056], [18, 64.056], [16.273, 82.774], [0, 82.774]);
    const flat = 2 * (11.181 * 54.351 + ((13.121 + 13.131) / 2) * 9.705 + ((18 + 16.273) / 2) * 18.718);
    for (const [a, b] of poses) {
      const to = turn(a, b);
      const d = one((w) => revolve(w, prof), new Posed(to));
      for (const tilt of [0, 1e-6, 1e-5, 1e-4, 1e-3])
        for (const c of [0.4, 2, 3.9]) {
          const n = to(unit([Math.cos(c), Math.sin(c), tilt]));
          const r = save(d, n, 0.05);
          expect([a, tilt, c, r.kinds, r.notes.length]).toEqual([a, tilt, c, ['OUTLINE LWPOLYLINE'], 1]);
          expect(Math.abs(r.net / flat - 1)).toBeLessThan(1e-3);
          expect(Math.hypot(...r.size)).toBeLessThan(Math.hypot(82.774, 36) * 1.42);
        }
    }
  });

  it('둥글림이 끝나는 면에 꼭 놓인 평면은 CIRCLE', () => {
    const prof: Seg[] = [{ p: [0, 0] }, { p: [18.727, 0] }, { p: [18.727, 31.698], arc: [17.333, 31.698, true] }, { p: [17.333, 33.092] }, { p: [12, 33.092] }, { p: [12, 45.722] }, { p: [0, 45.722] }];
    for (const [a, b] of poses) {
      const to = turn(a, b);
      const d = one((w) => revolve(w, prof), new Posed(to, 12, 14));
      for (const k of [1, -1]) {
        const r = save(d, to([0, 0, k]), 33.092 * k);
        expect([a, k, r.kinds]).toEqual([a, k, ['OUTLINE CIRCLE']]);
        // 남는 쪽의 테두리: 위를 잘라 내면 둥글림 끝, 아래를 잘라 내면 그 위의 축
        expect(r.dxf.entities[0]!.c.get(40)![0]).toBeCloseTo(k > 0 ? 17.333 : 12, 3);
      }
    }
  });

  it('극 가까이를 지나 자른 구는 온전한 CIRCLE 하나 — 화면 삼각형이 극에서 어긋나도 끊기지 않는다', () => {
    // 반올림한 이음선의 끝과 극이 갈라져 극 둘레의 화면 삼각형이 어긋나는 자세
    const [r0, to, move] = [8.4755417, turn(6.08, 2.1), [61.137, -48.52, 105.9] as V3];
    const d = one((w) => sphere(w, r0), new Posed(to, 3, 6, move));
    for (const off of [0, 0.004, 0.03, 0.13, 0.3])
      for (let c = 0; c < 6.28; c += 0.2) {
        const n = to([Math.cos(c), Math.sin(c), 0]);
        const r = save(d, n, off + n[0] * move[0] + n[1] * move[1] + n[2] * move[2]);
        expect([off, c, r.kinds, r.notes.length]).toEqual([off, c, ['OUTLINE CIRCLE'], 1]);
        expect(r.dxf.entities[0]!.c.get(40)![0]).toBeCloseTo(Math.sqrt(r0 * r0 - off * off), 3);
      }
  });
});
