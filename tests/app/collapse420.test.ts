/**
 * 420차: 곡면이 축 선·한 점·중심 원으로 무너진 면(ISO 10303-42 4.5.57 surface IP1 「넓이가 0이 아님」 밖 — 띄움 거리 = −반지름,
 * 돌출 쓸린 곡선이 한 점(4.5.23 curve IP2 「호 길이 > 0」 밖))과 반지름 0 곡면(positive_length_measure 밖 — 408차 가드).
 * offset_surface는 값 WHERE가 없어 거리 값(음수 포함)은 맞다 — 넓이가 남는 음수 거리는 옛 동작(대조).
 * 전(고치기 전 코드로 이 시험을 돌려 봄 — 자른 선 줄을 옛 동작 가드로 옮기기 전 18개 중 7 실패):
 * - OFFSET 원기둥 r 5 · 거리 −5(원 r 5 돌출도): 띄움을 무시한 바탕 자리(r 5)에 삼각형 48 · 경고 0.
 * - OFFSET 구 r 5 · 거리 −5: 중심 점까지 모이는 삼각형 786 · 경고 0. OFFSET 원환 관 2 · 거리 −2: 중심 원까지 모이는 삼각형 1625 · 경고 0.
 * - 돌출 쓸린 곡선이 한 점(조절점이 같은 B-스플라인·점이 같은 꺾은선): 삼각형 0인데 까닭이 「경계 없는 면(정의역이 무한)」.
 * 후: 삼각화하기 전에 넓이 없는 곡면을 알아보고 「곡면 X을(를) 읽지 못함(…값이 잘못됨)」(있는 원문 — 419차 회전 축 위와 같은 길)으로 센다.
 * 함수 단위·작은 합성 입력(열린 껍질 면 하나) — 로컬 2초 안.
 */
import type { Scene3d } from 'opencad-viewer3d/types';
import { describe, expect, it } from 'vitest';
import { stepToScene } from '../../src/scene';
import { StepText } from '../stepText';

type P = [number, number, number];
type Make = (w: StepText) => number;
type Face = 'tube' | 'sphere' | 'torus';

const unread = (type: string): string => `곡면 ${type}을(를) 읽지 못함(가리키는 개체가 없거나 값이 잘못됨)`;

function shellOf(w: StepText, ctx: number, face: number): Uint8Array {
  const shell = w.add('OPEN_SHELL', `'',(#${face})`);
  w.product('face', [w.add('SHELL_BASED_SURFACE_MODEL', `'',(#${shell})`)], ctx, 'MANIFOLD_SURFACE_SHAPE_REPRESENTATION');
  return w.bytes();
}

/** 반원기둥 면(r 5 · z 0~5): A(5,0,0)→B(-5,0,0)(반원 z = 0, +y 쪽)→C(-5,0,5)→D(5,0,5)(반원 z = 5)→A */
function halfTube(surf: Make): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const A: P = [5, 0, 0];
  const B: P = [-5, 0, 0];
  const C: P = [-5, 0, 5];
  const D: P = [5, 0, 5];
  const [va, vb, vc, vd] = [A, B, C, D].map((p) => w.vertex(p));
  const e1 = w.edge(va!, vb!, w.circle([0, 0, 0], 5));
  const e2 = w.edge(vb!, vc!, w.line(B, C));
  const e3 = w.edge(vd!, vc!, w.circle([0, 0, 5], 5));
  const e4 = w.edge(vd!, va!, w.line(D, A));
  const loop = w.loop([w.oe(e1, true), w.oe(e2, true), w.oe(e3, false), w.oe(e4, true)]);
  return shellOf(w, ctx, w.face([w.bound(loop)], surf(w)));
}

/** 1/4 구 면(r 5 · y ≥ 0 · z ≥ 0): A(5,0,0)→B(-5,0,0)(적도 반원, +y 쪽)→꼭대기(0,0,5)→A(자오선 반원, y = 0) */
function quarterSphere(surf: Make): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const va = w.vertex([5, 0, 0]);
  const vb = w.vertex([-5, 0, 0]);
  const e1 = w.edge(va, vb, w.circle([0, 0, 0], 5));
  const e2 = w.edge(vb, va, w.circle([0, 0, 0], 5, [0, 1, 0], [1, 0, 0]));
  const loop = w.loop([w.oe(e1, true), w.oe(e2, true)]);
  return shellOf(w, ctx, w.face([w.bound(loop)], surf(w)));
}

/** 원환(큰 반지름 10 · 관 반지름 2) 바깥 위 1/4 관의 +y 반쪽: A(12,0,0)→B(-12,0,0)(적도 r 12)→C(-10,0,2)(관 1/4 원)→D(10,0,2)(위 원 r 10)→A */
function torusBand(surf: Make): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const [va, vb, vc, vd] = ([[12, 0, 0], [-12, 0, 0], [-10, 0, 2], [10, 0, 2]] as P[]).map((p) => w.vertex(p));
  const e1 = w.edge(va!, vb!, w.circle([0, 0, 0], 12));
  const e2 = w.edge(vb!, vc!, w.circle([-10, 0, 0], 2, [0, 1, 0], [-1, 0, 0]));
  const e3 = w.edge(vd!, vc!, w.circle([0, 0, 2], 10));
  const e4 = w.edge(vd!, va!, w.circle([10, 0, 0], 2, [0, 1, 0], [1, 0, 0]));
  const loop = w.loop([w.oe(e1, true), w.oe(e2, true), w.oe(e3, false), w.oe(e4, true)]);
  return shellOf(w, ctx, w.face([w.bound(loop)], surf(w)));
}

const FACES: Record<Face, (surf: Make) => Uint8Array> = { tube: halfTube, sphere: quarterSphere, torus: torusBand };

const cyl = (w: StepText, r: string): number => w.add('CYLINDRICAL_SURFACE', `'',#${w.ax2([0, 0, 0])},${r}`);
const sph = (w: StepText, r: string): number => w.add('SPHERICAL_SURFACE', `'',#${w.ax2([0, 0, 0])},${r}`);
const tor = (w: StepText, R: string, r: string): number => w.add('TOROIDAL_SURFACE', `'',#${w.ax2([0, 0, 0])},${R},${r}`);
const off = (w: StepText, base: number, d: string): number => w.add('OFFSET_SURFACE', `'',#${base},${d},.F.`);
/** 곡선을 (0,0,1) 크기 1로 민 곡면 */
const extr = (w: StepText, curve: number): number =>
  w.add('SURFACE_OF_LINEAR_EXTRUSION', `'',#${curve},#${w.add('VECTOR', `'',#${w.dir([0, 0, 1])},1.`)}`);
/** 두 조절점이 같은 1차 B-스플라인(한 점) */
const dotSpline = (w: StepText, p: P): number =>
  w.add('B_SPLINE_CURVE_WITH_KNOTS', `'',1,(#${w.pt(p)},#${w.pt(p)}),.UNSPECIFIED.,.F.,.F.,(2,2),(0.,1.),.UNSPECIFIED.`);
/** 두 점이 같은 꺾은선(한 점) */
const dotPolyline = (w: StepText, p: P): number => w.add('POLYLINE', `'',(#${w.pt(p)},#${w.pt(p)})`);
/** 선을 매개변수 0~0으로 자른 곡선(한 점) */
const dotTrimmed = (w: StepText, p: P): number =>
  w.add('TRIMMED_CURVE', `'',#${w.line(p, [p[0], p[1] + 1, p[2]])},(PARAMETER_VALUE(0.)),(PARAMETER_VALUE(0.)),.T.,.PARAMETER.`);

interface Look {
  tris: number;
  /** 수가 아닌 좌표 */
  bad: number;
  /** 삼각형 넓이 합(mm², 소수 셋째 자리까지) */
  area: number;
  /** 꼭짓점이 기대 곡면에서 떨어진 가장 큰 거리 */
  off: number;
  warnings: string[];
}

function look(s: Scene3d, on: (p: P) => number = () => 0): Look {
  const o: Look = { tris: 0, bad: 0, area: 0, off: 0, warnings: s.warnings ?? [] };
  for (const m of s.meshes) {
    const p = m.positions;
    const I = m.indices;
    if (!p || !I) continue;
    const [ox, oy, oz] = [m.origin?.[0] ?? 0, m.origin?.[1] ?? 0, m.origin?.[2] ?? 0];
    o.tris += I.length / 3;
    for (let i = 0; i + 2 < p.length; i += 3) {
      const q: P = [p[i]! + ox, p[i + 1]! + oy, p[i + 2]! + oz];
      if (!q.every(Number.isFinite)) o.bad++;
      else o.off = Math.max(o.off, on(q));
    }
    for (let t = 0; t + 2 < I.length; t += 3) {
      const [a, b, c] = [I[t]! * 3, I[t + 1]! * 3, I[t + 2]! * 3];
      const u = [p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!];
      const v = [p[c]! - p[a]!, p[c + 1]! - p[a + 1]!, p[c + 2]! - p[a + 2]!];
      o.area += Math.hypot(u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!) / 2;
    }
  }
  o.area = Math.round(o.area * 1000) / 1000;
  return o;
}

const onTube = ([x, y]: P): number => Math.abs(Math.hypot(x, y) - 5);
const onSphere = ([x, y, z]: P): number => Math.abs(Math.hypot(x, y, z) - 5);
const onTorus = ([x, y, z]: P): number => Math.abs(Math.hypot(Math.hypot(x, y) - 10, z) - 2);
const ON: Record<Face, (p: P) => number> = { tube: onTube, sphere: onSphere, torus: onTorus };

/** 넓이가 없는 곡면(선·점·원으로 무너짐)과 반지름 0 곡면 — 그리지 않고 「곡면 X을(를) 읽지 못함」 한 줄 */
const COLLAPSED: { what: string; face: Face; type: string; surf: Make }[] = [
  { what: 'OFFSET 원기둥 r 5 · 거리 −5 → 축 선', face: 'tube', type: 'OFFSET_SURFACE', surf: (w) => off(w, cyl(w, '5.'), '-5.') },
  { what: 'OFFSET 원 r 5 돌출 · 거리 −5 → 축 선', face: 'tube', type: 'OFFSET_SURFACE', surf: (w) => off(w, extr(w, w.circle([0, 0, 0], 5)), '-5.') },
  { what: 'OFFSET 구 r 5 · 거리 −5 → 한 점', face: 'sphere', type: 'OFFSET_SURFACE', surf: (w) => off(w, sph(w, '5.'), '-5.') },
  { what: 'OFFSET 원환 관 r 2 · 거리 −2 → 중심 원', face: 'torus', type: 'OFFSET_SURFACE', surf: (w) => off(w, tor(w, '10.', '2.'), '-2.') },
  { what: '돌출 쓸린 곡선 — 두 조절점이 같은 B-스플라인', face: 'tube', type: 'SURFACE_OF_LINEAR_EXTRUSION', surf: (w) => extr(w, dotSpline(w, [5, 0, 0])) },
  { what: '돌출 쓸린 곡선 — 두 점이 같은 POLYLINE', face: 'tube', type: 'SURFACE_OF_LINEAR_EXTRUSION', surf: (w) => extr(w, dotPolyline(w, [5, 0, 0])) },
  { what: '돌출 쓸린 곡선 — 반지름 0 원(408차 가드)', face: 'tube', type: 'SURFACE_OF_LINEAR_EXTRUSION', surf: (w) => extr(w, w.circle([0, 0, 0], 0)) },
  { what: 'SPHERICAL_SURFACE 반지름 0(408차 가드)', face: 'sphere', type: 'SPHERICAL_SURFACE', surf: (w) => sph(w, '0.') },
  { what: 'TOROIDAL_SURFACE 관 반지름 0(408차 가드)', face: 'torus', type: 'TOROIDAL_SURFACE', surf: (w) => tor(w, '10.', '0.') },
];

/** 멀쩡한 곡면 — 경고 0 · 경계 자리에 그림(거리 음수도 넓이가 남으면 옛 동작) */
const HEALTHY: { what: string; face: Face; surf: Make }[] = [
  { what: '원기둥 r 5', face: 'tube', surf: (w) => cyl(w, '5.') },
  { what: 'OFFSET 원기둥 r 3 · 거리 +2', face: 'tube', surf: (w) => off(w, cyl(w, '3.'), '2.') },
  { what: 'OFFSET 원기둥 r 8 · 거리 −3(음수 거리)', face: 'tube', surf: (w) => off(w, cyl(w, '8.'), '-3.') },
  { what: 'OFFSET 구 r 8 · 거리 −3(음수 거리)', face: 'sphere', surf: (w) => off(w, sph(w, '8.'), '-3.') },
  { what: '원 r 5 돌출', face: 'tube', surf: (w) => extr(w, w.circle([0, 0, 0], 5)) },
  { what: 'OFFSET 원 r 3 돌출 · 거리 +2', face: 'tube', surf: (w) => off(w, extr(w, w.circle([0, 0, 0], 3)), '2.') },
  { what: '구 r 5', face: 'sphere', surf: (w) => sph(w, '5.') },
  { what: 'OFFSET 구 r 3 · 거리 +2', face: 'sphere', surf: (w) => off(w, sph(w, '3.'), '2.') },
  { what: '원환 10 · 2', face: 'torus', surf: (w) => tor(w, '10.', '2.') },
  { what: 'OFFSET 원환 관 r 1 · 거리 +1', face: 'torus', surf: (w) => off(w, tor(w, '10.', '1.'), '1.') },
];

describe('넓이가 없는 곡면 — 삼각형 0 · 경고 한 줄 「곡면 X을(를) 읽지 못함」(420차)', () => {
  it.each(COLLAPSED)('$what', ({ face, type, surf }) => {
    const { tris, area, bad, off, warnings } = look(stepToScene(FACES[face](surf)), ON[face]);
    expect({ tris, area, bad, off, warnings }).toEqual({ tris: 0, area: 0, bad: 0, off: 0, warnings: [`삼각화하지 못한 면 1개 / 1개 (${unread(type)} 1)`] });
  });
});

describe('대조 — 멀쩡한 곡면은 그대로 그림(420차)', () => {
  it.each(HEALTHY)('$what: 그림 · 경고 0', ({ face, surf }) => {
    const l = look(stepToScene(FACES[face](surf)), ON[face]);
    expect(l.tris).toBeGreaterThan(0);
    expect(l.area).toBeGreaterThan(1);
    expect(l.bad).toBe(0);
    // 꼭짓점은 기대 곡면 위(구 극점 둘레는 삼각화가 0.01 mm 언저리 안쪽으로 옮긴 점이 있음 — 고치기 전 코드로 본 값)
    expect(l.off).toBeLessThan(0.05);
    expect(l.warnings).toEqual([]);
  });
});

describe('옛 동작 — 자른 곡선을 쓸린 곡선으로 쓴 돌출은 자름을 보지 않음(420차 남은 일)', () => {
  it('0~0으로 자른 선: 곡면은 바탕 선을 민 평면이라 무너지지 않음 — 반원기둥 경계는 그 평면 위에서 틈이 되어 「경계 없는 면(정의역이 무한)」', () => {
    const { tris, bad, warnings } = look(stepToScene(halfTube((w) => extr(w, dotTrimmed(w, [5, 0, 0])))));
    expect({ tris, bad, warnings }).toEqual({ tris: 0, bad: 0, warnings: ['삼각화하지 못한 면 1개 / 1개 (경계 없는 면(정의역이 무한) 1)'] });
  });
});
