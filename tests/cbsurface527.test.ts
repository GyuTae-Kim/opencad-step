/**
 * 527차 실제 파일 훑기에서 찾은 결함(합성 자료 — 실제 파일과 같은 꼴, 한 CAD가 내보낸 8개 파일):
 * GEOMETRICALLY_BOUNDED_SURFACE_SHAPE_REPRESENTATION의 GEOMETRIC_SET 안 CURVE_BOUNDED_SURFACE(바탕 곡면 + 경계 곡선)를 그리지 않고
 * 「선 형상 묶음 안의 곡면」으로 뺀 뒤, 경계 곡선의 PCURVE 2D 매개변수 곡선(DEFINITIONAL_REPRESENTATION — 제품에 잇지 않은 표현으로 읽힘)을
 * z = 0 평면에 모형 선으로 그리던 것. 경계 토막은 복합 인스턴스 SURFACE_CURVE라 해석기가 곡선으로 읽지 못했다.
 * 이제 경계 곡선으로 자른 바탕 곡면을 그물로 그리고(경계 방향을 믿지 않음 · 토막은 이어지는 방향으로), 매개변수 공간 곡선은 그리지 않는다
 */
import { describe, expect, it } from 'vitest';
import type { Mesh3d } from 'opencad-viewer3d/types';
import { FACE_KINDS, stepToScene, type StepFaceTable, type StepMeta } from '../src/index';
import { Geometry } from '../src/geometry';
import { StepFile } from '../src/part21';
import { r, StepText, type P3 } from './stepText';

type P2 = [number, number];

/** 경계 곡선 쓰기 도우미(실제 파일 꼴: 복합 인스턴스 SURFACE_CURVE · PCURVE · 자른 곡선 · 합성 곡선 토막) */
class Cbs {
  readonly w = new StepText();
  readonly ctx = this.w.context('mm', 'deg');
  readonly ctx2 = this.w.raw(`(GEOMETRIC_REPRESENTATION_CONTEXT(2) PARAMETRIC_REPRESENTATION_CONTEXT() REPRESENTATION_CONTEXT('2D SPACE',''))`);

  /** 2D 선(매개변수 0 → 1)의 PCURVE */
  pcurve(surf: number, a: P2, b: P2): number {
    const w = this.w;
    const d: P2 = [b[0] - a[0], b[1] - a[1]];
    const l = Math.hypot(...d);
    const dir = w.add('DIRECTION', `'',(${r(d[0] / l)},${r(d[1] / l)})`);
    const ln = w.add('LINE', `'',#${w.add('CARTESIAN_POINT', `'',(${r(a[0])},${r(a[1])})`)},#${w.add('VECTOR', `'',#${dir},${r(l)}`)}`);
    const t = w.add('TRIMMED_CURVE', `'',#${ln},(PARAMETER_VALUE(0.)),(PARAMETER_VALUE(1.)),.T.,.PARAMETER.`);
    return w.add('PCURVE', `'',#${surf},#${w.add('DEFINITIONAL_REPRESENTATION', `'',(#${t}),#${this.ctx2}`)}`);
  }
  trim(basis: number, t1: number, t2: number, sense = true): number {
    return this.w.add('TRIMMED_CURVE', `'',#${basis},(PARAMETER_VALUE(${r(t1)})),(PARAMETER_VALUE(${r(t2)})),${sense ? '.T.' : '.F.'},.PARAMETER.`);
  }
  /** 곧은 3D 토막(매개변수 0 → 1) */
  seg3(a: P3, b: P3): number {
    return this.trim(this.w.line(a, b), 0, 1);
  }
  /** 복합 인스턴스 곡면 위 곡선(실제 파일 꼴) */
  sc(c3: number, pcurves: number[] = []): number {
    return this.w.raw(
      `(BOUNDED_CURVE() CURVE() GEOMETRIC_REPRESENTATION_ITEM() REPRESENTATION_ITEM('') SURFACE_CURVE(#${c3},(${pcurves.map((x) => `#${x}`).join(',')}),.PCURVE_S1.))`,
    );
  }
  bound(segs: [number, boolean][], outer = true): number {
    const ids = segs.map(([c, same]) => this.w.add('COMPOSITE_CURVE_SEGMENT', `.CONTINUOUS.,${same ? '.T.' : '.F.'},#${c}`));
    return this.w.add(outer ? 'OUTER_BOUNDARY_CURVE' : 'BOUNDARY_CURVE', `'',(${ids.map((x) => `#${x}`).join(',')}),.F.`);
  }
  surface(basis: number, bounds: number[], implicitOuter = false): number {
    return this.w.add('CURVE_BOUNDED_SURFACE', `'',#${basis},(${bounds.map((x) => `#${x}`).join(',')}),${implicitOuter ? '.T.' : '.F.'}`);
  }
  bytes(items: number[]): Uint8Array {
    const set = this.w.add('GEOMETRIC_SET', `'',(${items.map((x) => `#${x}`).join(',')})`);
    this.w.product('part', [set], this.ctx, 'GEOMETRICALLY_BOUNDED_SURFACE_SHAPE_REPRESENTATION');
    return this.w.bytes();
  }
}

/** z = 5 평면의 10 × 10 사각형(경계 PCURVE 2D 선 넷 — 매개변수 = x · y)과 가운데 반지름 2 구멍(원을 거꾸로 써 시계 방향) */
function plateWithHole(c: Cbs): { surf: number; edge: number } {
  const w = c.w;
  const plane = w.plane([0, 0, 5]);
  const q: P3[] = [
    [0, 0, 5],
    [10, 0, 5],
    [10, 10, 5],
    [0, 10, 5],
  ];
  const sides = q.map((a, i) => {
    const b = q[(i + 1) % 4]!;
    return c.sc(c.seg3(a, b), [c.pcurve(plane, [a[0], a[1]], [b[0], b[1]])]);
  });
  const hole = c.sc(c.trim(w.circle([5, 5, 5], 2), 0, 360));
  const surf = c.surface(plane, [
    c.bound(sides.map((s) => [s, true])),
    c.bound([[hole, false]], false),
  ]);
  return { surf, edge: sides[1]! };
}

function scene(bytes: Uint8Array) {
  const sc = stepToScene(bytes);
  const meta = sc.meta as unknown as StepMeta;
  return { sc, meta };
}

/** 그물들의 삼각형 넓이 · 접힌 삼각형(정점 법선 합이 감기 법선과 반대) 수 · 정점 */
function tris(meshes: Mesh3d[]) {
  let area = 0;
  let folded = 0;
  let n = 0;
  const pts: P3[] = [];
  for (const m of meshes) {
    const P = m.positions;
    const N = m.normals!;
    const I = m.indices!;
    for (let k = 0; k < I.length; k += 3) {
      const [a, b, c] = [I[k]! * 3, I[k + 1]! * 3, I[k + 2]! * 3];
      const u = [P[b]! - P[a]!, P[b + 1]! - P[a + 1]!, P[b + 2]! - P[a + 2]!];
      const v = [P[c]! - P[a]!, P[c + 1]! - P[a + 1]!, P[c + 2]! - P[a + 2]!];
      const nn: P3 = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
      area += Math.hypot(...nn) / 2;
      if ((N[a]! + N[b]! + N[c]!) * nn[0] + (N[a + 1]! + N[b + 1]! + N[c + 1]!) * nn[1] + (N[a + 2]! + N[b + 2]! + N[c + 2]!) * nn[2] < 0) folded++;
      n++;
    }
    for (let i = 0; i < P.length; i += 3) pts.push([P[i]!, P[i + 1]!, P[i + 2]!]);
  }
  return { area, folded, n, pts };
}

const segCount = (sc: ReturnType<typeof stepToScene>) => (sc.lines ?? []).reduce((s, l) => s + l.positions.length / 6, 0);

describe('527차 복합 인스턴스 곡면 위 곡선', () => {
  it('SURFACE_CURVE 부분이 든 복합 인스턴스를 3D 곡선으로, PCURVE 부분이 든 것을 곡면 위 곡선으로 읽는다', () => {
    const c = new Cbs();
    const plane = c.w.plane([0, 0, 5]);
    const s3 = c.sc(c.seg3([1, 2, 5], [4, 6, 5]));
    const pc = c.w.raw(`(BOUNDED_CURVE() CURVE() GEOMETRIC_REPRESENTATION_ITEM() PCURVE(#${plane},#${c.w.add('DEFINITIONAL_REPRESENTATION', `'',(#${c.trim(c.w.line([1, 2, 0], [4, 6, 0]), 0, 1)}),#${c.ctx2}`)}) REPRESENTATION_ITEM(''))`);
    const f = new StepFile(c.bytes([]));
    const g = new Geometry(f);
    for (const id of [s3, pc]) {
      const cv = g.curve(id, false)!;
      expect(cv).not.toBeNull();
      const a = cv.point(cv.t0);
      const b = cv.point(cv.t1);
      expect(a[0]).toBeCloseTo(1, 9);
      expect(a[1]).toBeCloseTo(2, 9);
      expect(a[2]).toBeCloseTo(5, 9);
      expect(b[0]).toBeCloseTo(4, 9);
      expect(b[1]).toBeCloseTo(6, 9);
      expect(b[2]).toBeCloseTo(5, 9);
    }
    expect(g.unsupported.size).toBe(0);
  });
});

describe('527차 GEOMETRIC_SET 안 곡선 경계 곡면', () => {
  it('구멍 난 평면: 그물로 그리고(넓이 100 − 4π) 경계 모서리를 남기며, 매개변수 공간 2D 선을 z = 0에 그리지 않는다', () => {
    const c = new Cbs();
    const { surf } = plateWithHole(c);
    const { sc, meta } = scene(c.bytes([surf]));
    expect(sc.warnings).toEqual([]);
    expect(segCount(sc)).toBe(0);
    expect(sc.meshes.length).toBe(1);
    expect(meta.stats.failedFaces).toBe(0);
    const want = 100 - 4 * Math.PI;
    const t = meta.faceTables![0]! as StepFaceTable;
    expect(FACE_KINDS[t.kinds[0]!]).toBe('plane');
    expect(t.area![0]).toBeCloseTo(want, 6);
    const f = tris(sc.meshes);
    expect(f.area).toBeGreaterThan(want);
    expect(f.area).toBeLessThan(want * 1.01);
    for (const p of f.pts) expect(p[2]).toBeCloseTo(5, 9);
    // 경계 모서리: 사각형 변 넷 + 구멍 원 하나(면 경계 선 — 삼각형 변은 그리지 않음)
    expect(meta.edgeTables![0]!.stepIds.length).toBe(5);
    expect(sc.meshes[0]!.triangleEdges).toBe(false);
  });

  it('이웃한 두 곡면이 같은 곡면 위 곡선을 반대 방향으로 쓰면 둘 다 그리고 그 모서리는 한 번만', () => {
    const c = new Cbs();
    const { surf, edge } = plateWithHole(c);
    // x = 10 세운 평면(10 × 5): 첫 곡면의 오른쪽 변(edge)을 거꾸로 쓴다
    const wall = c.w.plane([10, 0, 5], [1, 0, 0], [0, 1, 0]);
    const q: P3[] = [
      [10, 0, 5],
      [10, 0, 10],
      [10, 10, 10],
      [10, 10, 5],
    ];
    const others = q.slice(0, 3).map((a, i) => c.sc(c.seg3(a, q[i + 1]!)));
    const s2 = c.surface(wall, [
      c.bound([
        [edge, false],
        ...others.map((s): [number, boolean] => [s, true]),
      ]),
    ]);
    const { sc, meta } = scene(c.bytes([surf, s2]));
    expect(sc.warnings).toEqual([]);
    expect(meta.stats.faces).toBe(2);
    expect(meta.stats.failedFaces).toBe(0);
    const f = tris(sc.meshes);
    expect(f.area).toBeGreaterThan(100 - 4 * Math.PI + 50);
    expect(f.area).toBeLessThan((100 - 4 * Math.PI) * 1.01 + 50);
    // 5 + 4 − 함께 쓴 1
    expect(meta.edgeTables![0]!.stepIds.length).toBe(8);
  });

  it('곡면과 곡선이 함께 든 묶음: 곡면은 그물, 곡선은 선으로 — 「그리지 않은 곡면」 경고 없음', () => {
    const c = new Cbs();
    const { surf } = plateWithHole(c);
    const extra = c.seg3([0, 0, 20], [10, 0, 20]);
    const { sc } = scene(c.bytes([surf, extra]));
    expect(sc.warnings).toEqual([]);
    expect(sc.meshes.length).toBe(1);
    expect(segCount(sc)).toBe(1);
    const l = sc.lines![0]!.positions;
    expect(l[2]).toBeCloseTo(20, 9);
    expect(l[5]).toBeCloseTo(20, 9);
  });

  it('바깥 경계가 바탕 곡면의 제 경계(implicit_outer 참)면 그리지 않고 까닭을 적으며, 2D 선도 그리지 않는다', () => {
    const c = new Cbs();
    const plane = c.w.plane([0, 0, 5]);
    const hole = c.sc(c.seg3([1, 1, 5], [2, 1, 5]), [c.pcurve(plane, [1, 1], [2, 1])]);
    const s = c.surface(plane, [c.bound([[hole, true]], false)], true);
    const { sc, meta } = scene(c.bytes([s]));
    expect(segCount(sc)).toBe(0);
    expect(meta.stats.failedFaces).toBe(1);
    expect((sc.warnings ?? []).join('\n')).toContain('지원하지 않는 면 CURVE_BOUNDED_SURFACE');
    expect((sc.warnings ?? []).join('\n')).not.toContain('선 형상 묶음 안의 곡면');
  });
});

/**
 * 반지름 7 구(중심 원점, 축 −y — 실제 파일 꼴)의 반쪽 돔 y ≥ 0 · z ≤ 0: 적도 반원(y = 0, z ≤ 0)과 극(0, 7, 0)으로 가는 자오선 둘.
 * cw면 실제 파일처럼 바깥 법선에 대해 시계 방향(ISO N × T 약속으로는 나머지 구 — 실제 파일의 B-스플라인 바깥 경계도 방향이 반반)
 */
function sphereQuarter(cw: boolean): Uint8Array {
  const c = new Cbs();
  const w = c.w;
  const sph = w.add('SPHERICAL_SURFACE', `'',#${w.ax2([0, 0, 0], [0, -1, 0], [-1, 0, 0])},${r(7)}`);
  // 자오선(z = 0 평면): (7,0,0) → 극, (−7,0,0) → 극
  const m1 = c.sc(c.trim(w.circle([0, 0, 0], 7, [0, 0, 1], [1, 0, 0]), 0, 90));
  const m2 = c.sc(c.trim(w.circle([0, 0, 0], 7, [0, 0, -1], [-1, 0, 0]), 0, 90));
  // 적도 반원(축 +y, 기준 +x — (7,0,0) → (0,0,−7) → (−7,0,0))
  const eq = c.sc(c.trim(w.circle([0, 0, 0], 7, [0, 1, 0], [1, 0, 0]), 0, 180));
  const loop: [number, boolean][] = cw
    ? [
        [m1, true],
        [m2, false],
        [eq, false],
      ]
    : [
        [eq, true],
        [m2, true],
        [m1, false],
      ];
  return c.bytes([c.surface(sph, [c.bound(loop)])]);
}

/**
 * 반지름 2 원기둥(축 z)의 4분의 1 띠(높이 3): 아래 호는 sense 참 0 → 90, 위 호는 실제 파일처럼 축을 뒤집은 원을 90 → 0 · sense 거짓으로 자르고
 * 합성 곡선 토막은 same_sense 참 — 적힌 대로 읽으면 그 토막이 거꾸로라 고리가 되돌아간다(실제 파일 둘 · 원 토막 423개)
 */
function cylinderBand(): Uint8Array {
  const c = new Cbs();
  const w = c.w;
  const cyl = w.add('CYLINDRICAL_SURFACE', `'',#${w.ax2([0, 0, 0])},${r(2)}`);
  const bottom = c.sc(c.trim(w.circle([0, 0, 0], 2), 0, 90));
  const up = c.sc(c.seg3([0, 2, 0], [0, 2, 3]));
  const top = c.sc(c.trim(w.circle([0, 0, 3], 2, [0, 0, -1], [0, 1, 0]), 90, 0, false));
  const down = c.sc(c.seg3([2, 0, 3], [2, 0, 0]));
  return c.bytes([
    c.surface(cyl, [
      c.bound([
        [bottom, true],
        [up, true],
        [top, true],
        [down, true],
      ]),
    ]),
  ]);
}

describe('527차 경계 방향', () => {
  for (const cw of [true, false]) {
    it(`구 위 반쪽 돔(경계 ${cw ? '시계 — 실제 파일 꼴' : '반시계'}): 경계가 둘러싼 쪽(π·7²)만 그리고 접힘 0`, () => {
      const { sc, meta } = scene(sphereQuarter(cw));
      expect(sc.warnings).toEqual([]);
      expect(meta.stats.failedFaces).toBe(0);
      const want = Math.PI * 49;
      const t = meta.faceTables![0]! as StepFaceTable;
      expect(FACE_KINDS[t.kinds[0]!]).toBe('sphere');
      expect(t.area![0]).toBeCloseTo(want, 3);
      const f = tris(sc.meshes);
      expect(f.folded).toBe(0);
      expect(f.area).toBeGreaterThan(want * 0.97);
      expect(f.area).toBeLessThanOrEqual(want + 1e-9);
      for (const p of f.pts) {
        expect(p[1]).toBeGreaterThanOrEqual(-1e-9);
        expect(p[2]).toBeLessThanOrEqual(1e-9);
      }
    });
  }

  it('sense 거짓으로 자른 원 토막의 방향이 고리와 어긋나도 이어지는 방향으로 — 원기둥 띠 넓이 2·(π/2)·3, 접힘 0', () => {
    const { sc, meta } = scene(cylinderBand());
    expect(sc.warnings).toEqual([]);
    expect(meta.stats.failedFaces).toBe(0);
    const want = 2 * (Math.PI / 2) * 3;
    const t = meta.faceTables![0]! as StepFaceTable;
    expect(FACE_KINDS[t.kinds[0]!]).toBe('cylinder');
    expect(t.area![0]).toBeCloseTo(want, 3);
    const f = tris(sc.meshes);
    expect(f.folded).toBe(0);
    expect(f.n).toBeLessThan(200);
    expect(f.area).toBeGreaterThan(want * 0.97);
    expect(f.area).toBeLessThanOrEqual(want + 1e-9);
    for (const p of f.pts) {
      expect(p[0]).toBeGreaterThanOrEqual(-1e-9);
      expect(p[1]).toBeGreaterThanOrEqual(-1e-9);
    }
  });
});

/**
 * 540차 실제 파일에서 찾은 결함(한 CAD가 내보낸 두 파일 — 두 색 면 1,551장): 곡선 경계 곡면마다 앞면(+) · 뒷면(−) 양식 색이 다르고
 * 바탕 곡면 법선은 안 · 밖 제각각인데, 처음 적힌 앞면 색 하나로 두 쪽을 칠해 바깥이 부품 색과 흰색으로 얼룩졌다. 이제 두 쪽을 저마다의 색으로
 */
const WHITE: P3 = [1, 1, 1];
const ORANGE: P3 = [1, 0.5, 0.25];
/** 면 양식: 쪽마다 SURFACE_STYLE_USAGE 하나(실제 파일 꼴 — .POSITIVE. 다음 .NEGATIVE.) */
function sided(c: Cbs, item: number, pos: P3 | null, neg: P3 | null): void {
  const w = c.w;
  const usage = (side: string, rgb: P3): string => {
    const fill = w.add('FILL_AREA_STYLE', `'',(#${w.add('FILL_AREA_STYLE_COLOUR', `'',#${w.add('COLOUR_RGB', `'',${rgb.map(r).join(',')}`)}`)})`);
    return `#${w.add('SURFACE_STYLE_USAGE', `.${side}.,#${w.add('SURFACE_SIDE_STYLE', `'',(#${w.add('SURFACE_STYLE_FILL_AREA', `#${fill}`)})`)}`)}`;
  };
  const us = [...(pos ? [usage('POSITIVE', pos)] : []), ...(neg ? [usage('NEGATIVE', neg)] : [])];
  w.add('STYLED_ITEM', `'',(#${w.add('PRESENTATION_STYLE_ASSIGNMENT', `(${us.join(',')})`)}),#${item}`);
}
/** 정육면체 [0, 10]³의 여섯 면을 곡선 경계 곡면으로. 바탕 곡면 법선은 out(i)면 바깥, 경계는 ccw(i)면 그 법선에 반시계, spline(i)면 평평한 1차 B-스플라인 */
function cbsBox(c: Cbs, out: (i: number) => boolean, ccw: (i: number) => boolean, spline: (i: number) => boolean): number[] {
  const w = c.w;
  return Array.from({ length: 6 }, (_, i) => {
    const k = i % 3;
    const hi = i > 2;
    // (k + 1) × (k + 2) = +k. 바탕 법선이 +k면 이 차례 그대로, 아니면 두 축을 바꾼다
    const up = out(i) === hi;
    const [ku, kv] = up ? [(k + 1) % 3, (k + 2) % 3] : [(k + 2) % 3, (k + 1) % 3];
    const at = (u: number, v: number): P3 => {
      const p: P3 = [0, 0, 0];
      p[k] = hi ? 10 : 0;
      p[ku!] = u;
      p[kv!] = v;
      return p;
    };
    const n: P3 = [0, 0, 0];
    n[k] = up ? 1 : -1;
    const x: P3 = [0, 0, 0];
    x[ku!] = 1;
    const pt = (u: number, v: number): string => `#${w.pt(at(u, v))}`;
    const basis = spline(i)
      ? w.add('B_SPLINE_SURFACE_WITH_KNOTS', `'',1,1,((${pt(0, 0)},${pt(0, 10)}),(${pt(10, 0)},${pt(10, 10)})),.UNSPECIFIED.,.F.,.F.,.F.,(2,2),(2,2),(0.,1.),(0.,1.),.UNSPECIFIED.`)
      : w.plane(at(0, 0), n, x);
    const q = [at(0, 0), at(10, 0), at(10, 10), at(0, 10)];
    if (!ccw(i)) q.reverse();
    return c.surface(basis, [c.bound(q.map((a, j): [number, boolean] => [c.sc(c.seg3(a, q[(j + 1) % 4]!)), true]))]);
  });
}
/** 상자 바깥 · 안에서 보이는 색(감기로 앞 · 뒤를 가리고, 뒷면 색이 없으면 두 쪽이 같은 색)과 정점 법선이 감기와 어긋난 삼각형 수 */
function seen(m: Mesh3d): { outside: string[]; inside: string[]; flipped: number } {
  const P = m.positions;
  const I = m.indices!;
  const N = m.normals!;
  const outside = new Set<string>();
  const inside = new Set<string>();
  let flipped = 0;
  const sum = (f: (k: number) => number) => f(0) + f(1) + f(2);
  for (let t = 0; t < I.length; t += 3) {
    const p = (j: number, k: number) => P[I[t + j]! * 3 + k]!;
    const d = (j: number, k: number) => p(j, k % 3) - p(0, k % 3);
    const n = (k: number) => d(1, k + 1) * d(2, k + 2) - d(1, k + 2) * d(2, k + 1);
    if (sum((k) => n(k) * N[I[t]! * 3 + k]!) < 0) flipped++;
    const out = sum((k) => n(k) * (p(0, k) - 5)) > 0;
    const front = Array.from(m.colors ? m.colors.slice(I[t]! * 4, I[t]! * 4 + 3) : m.color.slice(0, 3)).join('/');
    const back = m.backColor ? m.backColor.slice(0, 3).join('/') : front;
    outside.add(out ? front : back);
    inside.add(out ? back : front);
  }
  return { outside: [...outside].sort(), inside: [...inside].sort(), flipped };
}

describe('540차 앞면 · 뒷면 색이 다른 곡선 경계 곡면', () => {
  const col = (c: P3): string => c.join('/');
  type Pick = (i: number) => boolean;
  const kinds: [string, Pick, Pick, Pick][] = [
    ['평면', (i) => i % 2 === 0, () => true, () => false],
    ['경계가 거꾸로 도는 면이 섞인 평면', (i) => i % 2 === 0, (i) => i < 3, () => false],
    ['평평한 B-스플라인(경계 방향 반반)', (i) => i < 2, (i) => i % 2 === 0, () => true],
    ['법선이 모두 안', () => false, () => true, (i) => i === 4],
  ];
  for (const [name, out, ccw, spline] of kinds)
    it(`바탕 법선의 쪽과 상관없이 바깥은 흰색 · 안은 부품 색으로 한결같이: ${name}`, () => {
      const c = new Cbs();
      const faces = cbsBox(c, out, ccw, spline);
      faces.forEach((f, i) => sided(c, f, out(i) ? WHITE : ORANGE, out(i) ? ORANGE : WHITE));
      const { sc, meta } = scene(c.bytes(faces));
      expect(sc.warnings).toEqual([]);
      expect(meta.stats.failedFaces).toBe(0);
      expect(sc.meshes.length).toBe(1);
      const m = sc.meshes[0]!;
      expect(seen(m)).toEqual({ outside: [col(WHITE)], inside: [col(ORANGE)], flipped: 0 });
      // 그물 색(내보내기 등 색 하나만 쓰는 곳)은 바깥 색
      expect(m.color.slice(0, 3)).toEqual(WHITE);
      expect(m.doubleSided).toBe(true);
    });

  it('바깥 색이 면마다 달라도 안쪽 색이 하나면 두 쪽을 저마다의 색으로(두 쪽이 같은 색인 면도)', () => {
    const c = new Cbs();
    const out = (i: number) => i % 2 === 0;
    const faces = cbsBox(c, out, () => true, () => false);
    const paint: P3[] = [WHITE, [0, 0, 1], WHITE, [0, 1, 0], WHITE, ORANGE];
    faces.forEach((f, i) => sided(c, f, out(i) ? paint[i]! : ORANGE, out(i) ? ORANGE : paint[i]!));
    const s = seen(scene(c.bytes(faces)).sc.meshes[0]!);
    expect(s).toEqual({ outside: [...new Set(paint.map(col))].sort(), inside: [col(ORANGE)], flipped: 0 });
  });

  it('두 쪽 가운데 하나로 모이는 색이 없거나 한쪽만 적힌 묶음은 뒷면 색 없이 처음 적힌 색 그대로', () => {
    for (const one of [false, true]) {
      const c = new Cbs();
      const faces = cbsBox(c, () => true, () => true, () => false);
      const outer = (i: number): P3 => [0, i / 10, 1];
      faces.forEach((f, i) => (one ? sided(c, f, i % 2 ? null : outer(i), i % 2 ? outer(i) : null) : sided(c, f, outer(i), [1, i / 10, 0])));
      const m = scene(c.bytes(faces)).sc.meshes[0]!;
      expect(m.backColor).toBeUndefined();
      const got = seen(m);
      expect(got.outside.length).toBe(6);
      expect(got.outside.every((x) => x.startsWith('0/'))).toBe(true);
    }
  });
});
