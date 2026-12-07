/**
 * 408차: 곡선·곡면 반지름이 0·음수면(스키마 규칙 위반 — ISO 10303-42 circle·ellipse·cylindrical_surface·spherical_surface·
 * toroidal_surface는 positive_length_measure, conical_surface는 radius ≥ 0) 그 값을 그대로 써서 호·곡면을 중심 건너편에 그리지 않는다
 * (407차 「다른 앱 후보」의 STEP 나머지 — 파일 값 0·음수를 말없이 쓰는 자리 가운데 반지름).
 * 전: geometry.ts가 반지름을 `real(num(…))`(수인지)로만 보아, 음수 반지름 원·타원의 호를 반대쪽 반원에, 음수 반지름 원기둥·구·원환·원뿔
 * 면을 축 건너편에 경고 없이 그렸다(점 대칭 — 반원기둥이 아래쪽으로 뒤집힘).
 * 후: 그런 반지름은 읽지 못한 곡선·곡면(null) — 모서리는 「수가 아닌 반지름」과 같은 길(두 꼭짓점을 잇는 선분), 와이어 곡선은 뺀 곡선으로 셈,
 * 면은 「곡면 X을(를) 읽지 못함」으로 셈. 원뿔 반지름 0은 맞는 값(대조 — 바꾸지 않음).
 * 재발 막기: geometry.ts에서 반지름 칸을 `new …Curve(f, num(…))`·`new …Surface(f, num(…))`로 바로 넘기는 줄이 없어야 한다.
 * 함수 단위·작은 합성 입력(반원기둥·구·원환·원뿔·와이어 호) — 로컬 2초 안.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Scene3d } from 'opencad-viewer3d/types';
import { describe, expect, it } from 'vitest';
import { type StepMeta, stepToScene } from '../../src/scene';
import { cone, sphere, StepText, torus } from '../stepText';

const meta = (s: Scene3d): StepMeta => s.meta as unknown as StepMeta;
const open = (b: Uint8Array | string): Scene3d => stepToScene(typeof b === 'string' ? new TextEncoder().encode(b) : b);

/** 그린 모든 점(면 삼각형·모서리 선·와이어 선)의 y 가운데 가장 작은 값과 가장 큰 값 */
function ySpan(s: Scene3d): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  const take = (p: ArrayLike<number> | undefined, o?: readonly number[]) => {
    if (!p) return;
    for (let i = 1; i < p.length; i += 3) {
      const y = p[i]! + (o?.[1] ?? 0);
      lo = Math.min(lo, y);
      hi = Math.max(hi, y);
    }
  };
  for (const m of s.meshes) {
    take(m.positions, m.origin);
    take(m.edges, m.origin);
  }
  for (const l of s.lines) take(l.positions, l.origin);
  return [lo, hi];
}

/** 호 곡선 개체를 만드는 함수(높이 z의 축 (0,0,1)·x축 (1,0,0) 자리) */
type Arc = (w: StepText, z: number) => number;
const circle = (cell: string): Arc => (w, z) => w.add('CIRCLE', `'',#${w.ax2([0, 0, z])},${cell}`);
const ellipse = (a: string, b: string): Arc => (w, z) => w.add('ELLIPSE', `'',#${w.ax2([0, 0, z])},${a},${b}`);

/** 반지름 5·높이 2 반원기둥(y ≥ 0 쪽 — 바닥·윗면 반원, 지름 쪽 평면, 옆 원기둥). arc는 두 호, cyl은 옆 원기둥 반지름 칸 */
function halfCylinder(arc: Arc, cyl = '5.'): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const A = w.vertex([5, 0, 0]);
  const B = w.vertex([-5, 0, 0]);
  const At = w.vertex([5, 0, 2]);
  const Bt = w.vertex([-5, 0, 2]);
  const a0 = w.edge(A, B, arc(w, 0));
  const a1 = w.edge(At, Bt, arc(w, 2));
  const d0 = w.edge(B, A, w.line([-5, 0, 0], [5, 0, 0]));
  const d1 = w.edge(Bt, At, w.line([-5, 0, 2], [5, 0, 2]));
  const vA = w.edge(A, At, w.line([5, 0, 0], [5, 0, 2]));
  const vB = w.edge(B, Bt, w.line([-5, 0, 0], [-5, 0, 2]));
  const faces = [
    w.face([w.bound(w.loop([w.oe(d0, false), w.oe(a0, false)]))], w.plane([0, 0, 0]), false),
    w.face([w.bound(w.loop([w.oe(a1, true), w.oe(d1, true)]))], w.plane([0, 0, 2])),
    w.face([w.bound(w.loop([w.oe(vA, true), w.oe(d1, false), w.oe(vB, false), w.oe(d0, true)]))], w.plane([0, 0, 0], [0, -1, 0])),
    w.face(
      [w.bound(w.loop([w.oe(a0, true), w.oe(vB, true), w.oe(a1, false), w.oe(vA, false)]))],
      w.add('CYLINDRICAL_SURFACE', `'',#${w.ax2([0, 0, 0])},${cyl}`),
    ),
  ];
  w.product('half', [w.solid(faces, 'half')], ctx);
  return w.bytes();
}

/** 원(반지름 칸 cell)을 매개변수 0~π/2로 자른 와이어 호 하나 — 반지름 5면 첫째 사분면 */
function wireArc(cell: string): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const c = circle(cell)(w, 0);
  const tc = w.add('TRIMMED_CURVE', `'',#${c},(PARAMETER_VALUE(0.)),(PARAMETER_VALUE(1.5707963267949)),.T.,.PARAMETER.`);
  const set = w.add('GEOMETRIC_CURVE_SET', `'',(#${tc})`);
  w.product('wire', [set], ctx, 'GEOMETRICALLY_BOUNDED_WIREFRAME_SHAPE_REPRESENTATION');
  return w.bytes();
}

/** 한 입체 글에서 type 곡면의 칸(자리 뒤 숫자 칸들)을 cells로 바꾼다 */
function solidText(make: (w: StepText) => number, type: string, cells?: string): string {
  const w = new StepText();
  const ctx = w.context();
  w.product('part', [make(w)], ctx);
  const t = w.toString();
  return cells === undefined ? t : t.replace(new RegExp(`(${type}\\('',#\\d+,)[^)]*\\)`), `$1${cells})`);
}

const failedFaces = (s: Scene3d): number => meta(s).stats.failedFaces;

describe('맞는 반지름은 그대로(대조, 408차)', () => {
  it.each([
    { what: '원 5', arc: circle('5.') },
    { what: '타원 5·5', arc: ellipse('5.', '5.') },
  ])('반원기둥 호 $what: 빠진 면 0, y는 0~5(위쪽 반원 — 꼭대기는 현 나눔이라 4.9 넘음)', ({ arc }) => {
    const s = open(halfCylinder(arc));
    expect(failedFaces(s)).toBe(0);
    const [lo, hi] = ySpan(s);
    expect(lo).toBeGreaterThan(-1e-6);
    expect(hi).toBeGreaterThan(4.9);
    expect(hi).toBeLessThan(5 + 1e-6);
  });

  it.each([
    { what: '구 5', text: () => solidText((w) => sphere(w, 5), 'SPHERICAL_SURFACE') },
    { what: '원환 10·2', text: () => solidText((w) => torus(w, 10, 2), 'TOROIDAL_SURFACE') },
    { what: '원뿔 5', text: () => solidText((w) => cone(w, 5, 10), 'CONICAL_SURFACE') },
  ])('$what: 빠진 면 0', ({ text }) => {
    expect(failedFaces(open(text()))).toBe(0);
  });

  it('원뿔 밑 반지름 0(꼭짓점 자리 — 스키마가 허용)은 읽지 못한 곡면으로 세지 않는다', () => {
    const s = open(solidText((w) => cone(w, 5, 10), 'CONICAL_SURFACE', `0.,${Math.atan2(5, 10)}`));
    expect((s.warnings ?? []).join('\n')).not.toContain('곡면 CONICAL_SURFACE을(를) 읽지 못함');
  });

  it('와이어 호 반지름 5: 첫째 사분면에 그림(y 0~5), 경고 0', () => {
    const s = open(wireArc('5.'));
    const [lo, hi] = ySpan(s);
    expect(lo).toBeGreaterThan(-1e-6);
    expect(hi).toBeCloseTo(5, 3);
    expect(s.warnings ?? []).toEqual([]);
  });
});

describe('0·음수 반지름을 그대로 써서 중심 건너편에 그리지 않는다(408차)', () => {
  it.each([
    { what: '원 반지름 −5', arc: circle('-5.') },
    { what: '원 반지름 0', arc: circle('0.') },
    { what: '타원 둘째 반지름 −5', arc: ellipse('5.', '-5.') },
    { what: '타원 첫째 반지름 −5', arc: ellipse('-5.', '5.') },
  ])('반원기둥 호 $what: 아래쪽(y < 0)에 그린 점 0', ({ arc }) => {
    const [lo] = ySpan(open(halfCylinder(arc)));
    expect(lo).toBeGreaterThan(-1e-6);
  });

  it.each(['-5.', '0.'])('반원기둥 옆 원기둥 반지름 %s: 그 면만 「곡면 CYLINDRICAL_SURFACE을(를) 읽지 못함」으로 빼고 아래쪽에 그린 점 0', (cell) => {
    const s = open(halfCylinder(circle('5.'), cell));
    expect(failedFaces(s)).toBe(1);
    expect((s.warnings ?? []).join('\n')).toContain('곡면 CYLINDRICAL_SURFACE을(를) 읽지 못함');
    const [lo] = ySpan(s);
    expect(lo).toBeGreaterThan(-1e-6);
  });

  it.each([
    // 구 면 하나의 경계(남극→북극 반원 이음선을 오가는 고리)는 한 평면 위라 곡면을 모르면 평면 삼각화로 가고, 넓이 0 고리라 실패로 센다
    { what: '구 반지름 −5', why: '평면 삼각화 실패', text: () => solidText((w) => sphere(w, 5), 'SPHERICAL_SURFACE', '-5.') },
    { what: '원환 큰 반지름 −10', why: '곡면 TOROIDAL_SURFACE을(를) 읽지 못함', text: () => solidText((w) => torus(w, 10, 2), 'TOROIDAL_SURFACE', '-10.,2.') },
    { what: '원환 작은 반지름 −2', why: '곡면 TOROIDAL_SURFACE을(를) 읽지 못함', text: () => solidText((w) => torus(w, 10, 2), 'TOROIDAL_SURFACE', '10.,-2.') },
    { what: '원뿔 반지름 −5', why: '곡면 CONICAL_SURFACE을(를) 읽지 못함', text: () => solidText((w) => cone(w, 5, 10), 'CONICAL_SURFACE', `-5.,${Math.atan2(5, 10)}`) },
  ])('$what: 그 면을 빼고 「삼각화하지 못한 면 1개」($why)로 셈', ({ why, text }) => {
    const s = open(text());
    expect(failedFaces(s)).toBe(1);
    const warn = (s.warnings ?? []).join('\n');
    expect(warn).toContain('삼각화하지 못한 면 1개');
    expect(warn).toContain(why);
  });

  it.each(['-5.', '0.'])('와이어 호 반지름 %s: 그리지 않고(선 0) 뺀 곡선으로 셈', (cell) => {
    const s = open(wireArc(cell));
    expect(s.lines.reduce((n, l) => n + l.positions.length, 0)).toBe(0);
    expect(s.warnings ?? []).not.toEqual([]);
  });
});

describe('반지름 칸을 검사 없이 곡선·곡면에 넘기는 줄 0(408차 재발 막기)', () => {
  it('geometry.ts에 `new …Curve(f, num(`·`new …Surface(f, num(` 꼴 줄이 없다', () => {
    const src = readFileSync(join(__dirname, '../../src/geometry.ts'), 'utf8');
    const bad = src.split('\n').filter((l) => /new (Circle|Ellipse)Curve\(f, num\(|new (Cylinder|Cone|Sphere|Torus)Surface\(f, num\(/.test(l));
    expect(bad).toEqual([]);
  });
});
