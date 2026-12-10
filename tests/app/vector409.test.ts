/**
 * 409차: VECTOR 크기를 읽지 못하면(`$`·`*`·글자) 1로, 음수면 그대로 써서(ISO 10303-42 vector — magnitude ≥ 0) 매개변수로 자른 선
 * (TRIMMED_CURVE(LINE)의 PARAMETER_VALUE 끝 — 와이어·주석·합성 곡선 토막·PCURVE 2D 선)을 틀린 길이·건너편 자리에 말없이 그리지 않는다
 * (408차 남은 일).
 * 쓰임 갈래: 선의 점 = 시작점 + t·크기·방향이라 크기가 그림을 바꾸는 것은 파일 매개변수 t를 그대로 쓰는 자리뿐이다. 모서리 선(꼭짓점 투영)·
 * 점으로 자른 선(투영)·돌출 곡면의 3D 경계 면(경계 점 투영)은 크기·부호가 상쇄되어 옛 동작이 맞다(대조).
 * 전: 크기 `$`면 길이 10짜리 선을 1/2 길이로, −2면 시작점 건너편(−x)에 경고 없이 그렸고, 0이면 경고 없이 뺐다.
 * 후: 그 선은 읽지 못한 곡선 — 그리지 않고 「읽지 못해 뺀 부분」으로 센다. 이웃 곡선은 그대로.
 * 재발 막기: geometry.ts에서 수 칸을 기본값으로 읽는 `num(…, 수)` 줄은 VECTOR 크기 하나뿐(허용 목록 — 까닭은 위 갈래).
 * 함수 단위·작은 합성 입력(와이어 선 둘·반원기둥) — 로컬 2초 안.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Scene3d } from 'opencad-viewer3d/types';
import { describe, expect, it } from 'vitest';
import { type StepMeta, stepToScene } from '../../src/scene';
import { StepText } from '../stepText';

type P = [number, number, number];
const meta = (s: Scene3d): StepMeta => s.meta as unknown as StepMeta;
const open = (b: Uint8Array): Scene3d => stepToScene(b);
const failedFaces = (s: Scene3d): number => meta(s).stats.failedFaces;

/** 그린 점(면 삼각형·모서리 선·와이어 선)의 k축 가장 작은 값과 가장 큰 값 */
function span(s: Scene3d, k: number, wireOnly = false): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  const take = (p: ArrayLike<number> | undefined, o?: readonly number[]) => {
    if (!p) return;
    for (let i = k; i < p.length; i += 3) {
      const v = p[i]! + (o?.[k] ?? 0);
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
  };
  if (!wireOnly)
    for (const m of s.meshes) {
      take(m.positions, m.origin);
      take(m.edges, m.origin);
    }
  for (const l of s.lines) take(l.positions, l.origin);
  return [lo, hi];
}

/** 시작점 o, 방향 d(단위), 크기 칸 mag인 LINE */
function lineMag(w: StepText, o: P, d: P, mag: string): number {
  const v = w.add('VECTOR', `'',#${w.dir(d)},${mag}`);
  return w.add('LINE', `'',#${w.pt(o)},#${v}`);
}

/**
 * 와이어 둘: (가) 원점에서 +x로 크기 칸 mag인 선을 trims(끝 둘 — 기본 매개변수 0~10)로 자른 것(크기 2면 x 0~20),
 * (나) y = 1에서 크기 1인 선을 매개변수 0~10으로 자른 이웃(늘 x 0~10)
 */
function wires(mag: string, trims?: (w: StepText) => string, pref = 'PARAMETER'): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const a = w.add('TRIMMED_CURVE', `'',#${lineMag(w, [0, 0, 0], [1, 0, 0], mag)},${trims ? trims(w) : '(PARAMETER_VALUE(0.)),(PARAMETER_VALUE(10.))'},.T.,.${pref}.`);
  const b = w.add('TRIMMED_CURVE', `'',#${lineMag(w, [0, 1, 0], [1, 0, 0], '1.')},(PARAMETER_VALUE(0.)),(PARAMETER_VALUE(10.)),.T.,.PARAMETER.`);
  const set = w.add('GEOMETRIC_CURVE_SET', `'',(#${a},#${b})`);
  w.product('wire', [set], ctx, 'GEOMETRICALLY_BOUNDED_WIREFRAME_SHAPE_REPRESENTATION');
  return w.bytes();
}

/**
 * 반지름 5·높이 2 반원기둥(y ≥ 0 쪽). edgeMag면 곧은 모서리 넷의 VECTOR 크기 칸, extrMag면 옆면을 원(z = 0)을 +z로 미는
 * SURFACE_OF_LINEAR_EXTRUSION(VECTOR 크기 칸 extrMag)으로 — 없으면 원기둥 곡면
 */
function halfCylinder(edgeMag?: string, extrMag?: string): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const ln = (a: P, b: P): number => {
    if (edgeMag === undefined) return w.line(a, b);
    const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    return lineMag(w, a, [(b[0] - a[0]) / l, (b[1] - a[1]) / l, (b[2] - a[2]) / l], edgeMag);
  };
  const A = w.vertex([5, 0, 0]);
  const B = w.vertex([-5, 0, 0]);
  const At = w.vertex([5, 0, 2]);
  const Bt = w.vertex([-5, 0, 2]);
  const a0 = w.edge(A, B, w.circle([0, 0, 0], 5));
  const a1 = w.edge(At, Bt, w.circle([0, 0, 2], 5));
  const d0 = w.edge(B, A, ln([-5, 0, 0], [5, 0, 0]));
  const d1 = w.edge(Bt, At, ln([-5, 0, 2], [5, 0, 2]));
  const vA = w.edge(A, At, ln([5, 0, 0], [5, 0, 2]));
  const vB = w.edge(B, Bt, ln([-5, 0, 0], [-5, 0, 2]));
  const side =
    extrMag === undefined
      ? w.add('CYLINDRICAL_SURFACE', `'',#${w.ax2([0, 0, 0])},5.`)
      : w.add('SURFACE_OF_LINEAR_EXTRUSION', `'',#${w.circle([0, 0, 0], 5)},#${w.add('VECTOR', `'',#${w.dir([0, 0, 1])},${extrMag}`)}`);
  const faces = [
    w.face([w.bound(w.loop([w.oe(d0, false), w.oe(a0, false)]))], w.plane([0, 0, 0]), false),
    w.face([w.bound(w.loop([w.oe(a1, true), w.oe(d1, true)]))], w.plane([0, 0, 2])),
    w.face([w.bound(w.loop([w.oe(vA, true), w.oe(d1, false), w.oe(vB, false), w.oe(d0, true)]))], w.plane([0, 0, 0], [0, -1, 0])),
    w.face([w.bound(w.loop([w.oe(a0, true), w.oe(vB, true), w.oe(a1, false), w.oe(vA, false)]))], side),
  ];
  w.product('half', [w.solid(faces, 'half')], ctx);
  return w.bytes();
}

/** 점으로 자른 끝 둘(시작점·x = 20 점) — 점만 */
const byPoints = (w: StepText): string => `(#${w.pt([0, 0, 0])}),(#${w.pt([20, 0, 0])})`;
/** 점과 매개변수(0~10)를 함께 */
const byBoth = (w: StepText): string => `(#${w.pt([0, 0, 0])},PARAMETER_VALUE(0.)),(#${w.pt([20, 0, 0])},PARAMETER_VALUE(10.))`;

describe('크기가 그림을 바꾸지 않는 갈래는 옛 동작 그대로(대조, 409차)', () => {
  it('매개변수로 자른 선 크기 2: x 0~20에 그림, 경고 0', () => {
    const s = open(wires('2.'));
    expect(span(s, 0, true)).toEqual([0, 20]);
    expect(span(s, 1, true)).toEqual([0, 1]);
    expect(s.warnings ?? []).toEqual([]);
  });

  it.each([
    { what: '점으로만 자름', trims: byPoints, pref: 'CARTESIAN' },
    { what: '점·매개변수 함께, 점 우선', trims: byBoth, pref: 'CARTESIAN' },
  ])('$what 선 크기 `$`: 점 투영이라 x 0~20에 그림, 경고 0', ({ trims, pref }) => {
    const s = open(wires('$', trims, pref));
    const [lo, hi] = span(s, 0, true);
    expect(lo).toBeCloseTo(0, 6);
    expect(hi).toBeCloseTo(20, 6);
    expect(s.warnings ?? []).toEqual([]);
  });

  it.each(['$', '-2.', '2.'])('반원기둥 곧은 모서리 선 크기 %s: 꼭짓점 투영이라 빠진 면 0·경고 0, x −5~5·y 0~5', (mag) => {
    const s = open(halfCylinder(mag));
    expect(failedFaces(s)).toBe(0);
    expect(s.warnings ?? []).toEqual([]);
    const [xl, xh] = span(s, 0);
    expect(xl).toBeCloseTo(-5, 6);
    expect(xh).toBeCloseTo(5, 6);
    const [yl, yh] = span(s, 1);
    expect(yl).toBeGreaterThan(-1e-6);
    expect(yh).toBeLessThan(5 + 1e-6);
  });

  it.each(['$', '2.'])('반원기둥 옆면 돌출 곡면 VECTOR 크기 %s: 경계 점 투영이라 빠진 면 0·경고 0, y 0~5', (mag) => {
    const s = open(halfCylinder(undefined, mag));
    expect(failedFaces(s)).toBe(0);
    expect(s.warnings ?? []).toEqual([]);
    const [yl, yh] = span(s, 1);
    expect(yl).toBeGreaterThan(-1e-6);
    expect(yh).toBeGreaterThan(4.9);
    expect(yh).toBeLessThan(5 + 1e-6);
  });

  // 489차: 돌출 곡면 VECTOR 크기 음수(vector WR1 밖)는 크기 0과 같이 읽지 못한 곡면 — 전에는 방향 × 음수 크기로 법선이 뒤집힌 면을
  // 말없이 그렸다(경계 자리는 투영이라 같았음; tests/app/wrbound489.test.ts)
  it('반원기둥 옆면 돌출 곡면 VECTOR 크기 -2.(489차): 그 면만 빼고 「곡면 SURFACE_OF_LINEAR_EXTRUSION을(를) 읽지 못함」', () => {
    const s = open(halfCylinder(undefined, '-2.'));
    expect(failedFaces(s)).toBe(1);
    expect((s.warnings ?? []).join('\n')).toContain('곡면 SURFACE_OF_LINEAR_EXTRUSION을(를) 읽지 못함');
  });
});

describe('매개변수로 자른 선의 크기를 읽지 못하거나 음수·0이면 그리지 않고 셈(409차)', () => {
  it.each(['$', '*', `'2'`, '-2.', '0.'])('크기 %s: 그 선만 빼고(y = 0 점 0) 이웃 선은 그림, 「읽지 못해 뺀 부분 1곳」', (mag) => {
    const s = open(wires(mag));
    expect(span(s, 1, true)).toEqual([1, 1]);
    expect(span(s, 0, true)).toEqual([0, 10]);
    expect((s.warnings ?? []).join('\n')).toContain('읽지 못해 뺀 부분 1곳');
  });

  it('점·매개변수 함께, 매개변수 우선 — 크기 `$`: 같은 셈', () => {
    const s = open(wires('$', byBoth, 'PARAMETER'));
    expect(span(s, 1, true)).toEqual([1, 1]);
    expect((s.warnings ?? []).join('\n')).toContain('읽지 못해 뺀 부분 1곳');
  });
});

describe('수 칸을 기본값으로 읽는 줄은 VECTOR 크기 하나뿐(409차 재발 막기)', () => {
  it('geometry.ts의 `num(…, 수)` 줄 = 허용 목록', () => {
    const src = readFileSync(join(__dirname, '../../src/geometry.ts'), 'utf8');
    const got = src
      .split('\n')
      .filter((l) => /\bnum\([^()]*,\s*-?[\d.]+\)/.test(l))
      .map((l) => l.trim());
    // VECTOR 크기: 모서리·점 자름·돌출 곡면은 크기가 상쇄되고, 매개변수로 자른 선은 TRIMMED_CURVE가 크기를 다시 본다(409차)
    expect(got).toEqual(['const m = num(e.args[2], 1);']);
  });
});
