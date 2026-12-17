/**
 * 513차: 「뜻이 같으면 결과도 같아야 한다」 시험(samemeaning513.test.ts)의 도우미 — 회전체 하나를 여러 꼴의 STEP 글로 쓰고(Writer), 읽은 장면을
 * mm로 재어(read) 기준과 다른 점을 글로 낸다(diff). 회전체라 면 종류 다섯(평면 · 원기둥 · 원뿔 · 구 · 원환)과 이음선 · 극점이 모두 들고,
 * 같은 면을 해석 곡면 · 회전 곡면 · 돌출 곡면 · 유리 B-스플라인 · 자른 곡면 · 띄운 곡면으로 쓸 수 있다.
 */
import type { Mesh3d, Scene3d } from 'opencad-viewer3d/types';
import { meshArea, meshVolume, stepToScene, type StepMeta } from '../src/index';
import { r, StepText, type P3 } from './stepText';

/** 둘레를 나누는 꼴: 이음선 하나 · 반쪽 둘 · 4분의 1 넷 */
export type Turn = 'seam' | 'halves' | 'quarters';
type Surf = 'analytic' | 'revolve' | 'nurbs' | 'extrude' | 'trimmed' | 'offset';
type Curve = 'basic' | 'nurbs' | 'trimParam' | 'trimPoint' | 'surfaceCurve' | 'composite' | 'polyline';
type Wrap = 'solid' | 'shells' | 'openShell' | 'faceSet' | 'orientedShell' | 'voidsNone';
/** 같은 형상을 적는 꼴 하나(BASE에서 바꿀 것만 준다) */
export interface Form {
  /** 518차: dm · um(접두 SI), inchM(미터로 적은 인치), footInch(인치로 적은 피트 — 환산 단위의 환산), inchComplex(환산 측정값을 복합 꼴로) */
  unit: 'mm' | 'cm' | 'm' | 'inch' | 'foot' | 'dm' | 'um' | 'inchM' | 'footInch' | 'inchComplex';
  /** 각 단위가 도 */
  deg: boolean;
  turn: Turn;
  surf: Surf;
  curve: Curve;
  /** 곡면 매개변수화를 뒤집어(법선 반대 · 축 반대) 면 same_sense를 거꾸로 */
  flipSurf: boolean;
  /** 곡선을 거꾸로 적고 EDGE_CURVE same_sense .F. */
  flipCurve: boolean;
  /** 모서리 시작 · 끝을 바꾸고 ORIENTED_EDGE 방향을 거꾸로 */
  flipEdge: boolean;
  /** 고리를 거꾸로 적고 FACE_BOUND 방향 .F. */
  flipBound: boolean;
  /** 고리를 몇째 모서리부터 적는지(0이 아니면 LINE의 시작점 · VECTOR 크기도 바꿈) */
  rotate: number;
  /** 기본값과 같은 배치 축 · 참조 방향을 `$`로 */
  omit: boolean;
  wrap: Wrap;
  faceType: 'ADVANCED_FACE' | 'FACE_SURFACE';
  /** 좌표에 바로 적은 자리 */
  bake: M | null;
  /** 이음선 자리(라디안) */
  phase: number;
  /** 구멍 경계를 바깥 경계보다 먼저 */
  swap: boolean;
}
/** 회전 행(3×3 행 우선) + 이동 */
export interface M { R: [P3, P3, P3]; t: P3 }
export const BASE: Form = { unit: 'mm', deg: false, turn: 'seam', surf: 'analytic', curve: 'basic', flipSurf: false, flipCurve: false, flipEdge: false, flipBound: false, rotate: 0, omit: false, wrap: 'solid', faceType: 'ADVANCED_FACE', bake: null, phase: 0, swap: false };
const UNIT = { mm: 1, cm: 10, m: 1000, inch: 25.4, foot: 304.8, dm: 100, um: 0.001, inchM: 25.4, footInch: 304.8, inchComplex: 25.4 };

const add = (a: P3, b: P3, k = 1): P3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const mulM = (m: M, p: P3): P3 => [0, 1, 2].map((i) => m.R[i]![0] * p[0] + m.R[i]![1] * p[1] + m.R[i]![2] * p[2]) as P3;
export const rot = (axis: 0 | 1 | 2, deg: number, t: P3 = [0, 0, 0]): M => {
  const c = Math.cos((deg * Math.PI) / 180);
  const s = Math.sin((deg * Math.PI) / 180);
  const R: [P3, P3, P3] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const [i, j] = [(axis + 1) % 3, (axis + 2) % 3];
  R[i]![i] = c; R[i]![j] = -s; R[j]![i] = s; R[j]![j] = c;
  return { R, t };
};
export const mulMM = (a: M, b: M): M => {
  const R = [0, 1, 2].map((i) => [0, 1, 2].map((j) => a.R[i]![0] * b.R[0]![j]! + a.R[i]![1] * b.R[1]![j]! + a.R[i]![2] * b.R[2]![j]!)) as [P3, P3, P3];
  return { R, t: add(mulM(a, b.t), a.t) };
};
/** 518차: 생략한 참조 방향의 규격 값(ISO 10303-42 first_proj_axis — (1,0,0), z가 (±1,0,0)이면 (0,1,0)을 z에 수직으로 투영) */
export const firstProj = (z: P3): P3 => {
  const v: P3 = Math.abs(z[0]) === 1 && !z[1] && !z[2] ? [0, 1, 0] : [1, 0, 0];
  const d = v[0] * z[0] + v[1] * z[1] + v[2] * z[2];
  const x = add(v, z, -d);
  const l = Math.hypot(...x);
  return x.map((c) => c / l) as P3;
};
/** 518차: z축 둘레로 기울인 자리 — x축이 firstProj(z)라 이 자리로 옮긴 배치의 참조 방향은 모두 생략(`$`)할 수 있다 */
export const PROJ: M = (() => {
  const z0: P3 = [0.3, -0.5, 0.81];
  const l = Math.hypot(...z0);
  const z = z0.map((c) => c / l) as P3;
  const x = firstProj(z);
  const y: P3 = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
  return { R: [[x[0], y[0], z[0]], [x[1], y[1], z[1]], [x[2], y[2], z[2]]], t: [5, -7, 3] };
})();

/** 단면(r, z): 곧은 줄 또는 원호(가운데·반지름) */
export type Seg = { a: [number, number]; b: [number, number]; c?: [number, number] };
/** 평면 · 원기둥 · 원뿔 · 볼록 · 오목 원환 · 구가 모두 든 단면(면 열 — 이음선 꼴) */
export const PROFILE: Seg[] = [
  { a: [0, 0], b: [6, 0] },
  { a: [6, 0], b: [6, 4] },
  { a: [6, 4], b: [4, 6] },
  { a: [4, 6], b: [7, 6] },
  { a: [7, 6], b: [7, 8] },
  { a: [7, 8], b: [6, 9], c: [6, 8] },
  { a: [6, 9], b: [4, 9] },
  { a: [4, 9], b: [3, 10], c: [4, 10] },
  { a: [3, 10], b: [3, 12] },
  { a: [3, 12], b: [0, 15], c: [0, 12] },
];
/** 원호가 도는 각(반지름·높이 평면 반시계 +, 180° 이하) */
const arcTurn = (s: Seg): number => {
  const [ar, az, br, bz] = [s.a[0] - s.c![0], s.a[1] - s.c![1], s.b[0] - s.c![0], s.b[1] - s.c![1]];
  const t = Math.atan2(ar * bz - az * br, ar * br + az * bz);
  return Math.abs(Math.abs(t) - Math.PI) < 1e-9 ? Math.PI : t;
};
/** PROFILE을 돌린 입체의 부피(닫힌 식 — 원판 적분) */
export const VOLUME = Math.PI * (144 + 152 / 3 + 98 + (36 + 3 * Math.PI + 2 / 3) + (16 - 2 * Math.PI + 2 / 3) + 18 + 18);

/** 꼴 하나로 회전체를 쓰는 글쓴이(좌표는 mm로 받아 단위 · 자리로 바꿔 적는다) */
export class Writer {
  readonly w = new StepText();
  readonly k: number;
  constructor(readonly f: Form) { this.k = UNIT[f.unit]; }
  P(p: P3): P3 { const q = this.f.bake ? add(mulM(this.f.bake, p), this.f.bake.t) : p; return q.map((x) => x / this.k) as P3; }
  D(d: P3): P3 { return this.f.bake ? mulM(this.f.bake, d) : d; }
  L(x: number): string { return r(x / this.k); }
  ang(x: number): string { return r(this.f.deg ? (x * 180) / Math.PI : x); }
  pt(p: P3): number { return this.w.pt(this.P(p)); }
  ax(o: P3, z: P3, x: P3): number {
    if (this.f.omit && this.f.bake) {
      // 518차: 옮긴 자리에서도 규격 기본값과 같은 축 · 참조 방향(first_proj_axis)이면 `$`
      const Z = this.D(z);
      const X = this.D(x);
      const near = (a: P3, b: P3): boolean => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 1e-12;
      const zDefault = near(Z, [0, 0, 1]);
      return this.w.add('AXIS2_PLACEMENT_3D', `'',#${this.pt(o)},${zDefault ? '$' : `#${this.w.dir(Z)}`},${near(X, firstProj(zDefault ? [0, 0, 1] : Z)) ? '$' : `#${this.w.dir(X)}`}`);
    }
    const om = this.f.omit && !this.f.bake;
    const dz = om && z[2] === 1 ? '$' : `#${this.w.dir(this.D(z))}`;
    const dx = om && x[0] === 1 ? '$' : `#${this.w.dir(this.D(x))}`;
    return this.w.add('AXIS2_PLACEMENT_3D', `'',#${this.pt(o)},${dz},${dx}`);
  }
  vertex(p: P3): number { return this.w.add('VERTEX_POINT', `'',#${this.pt(p)}`); }
  line(p: P3, q: P3): number {
    const d = add(q, p, -1);
    const l = Math.hypot(...d);
    const v = this.w.add('VECTOR', `'',#${this.w.dir(this.D(d.map((x) => x / l) as P3))},${this.f.rotate ? r(2.5) : this.L(l)}`);
    return this.w.add('LINE', `'',#${this.pt(this.f.rotate ? add(p, d, -0.3) : p)},#${v}`);
  }
  knots(deg: number, n: number): string {
    // 원호 조각(차수 2) 또는 꺾은 줄(차수 1)
    const spans = deg === 2 ? (n - 1) / 2 : n - 1;
    return `(${[deg + 1, ...Array(spans - 1).fill(deg), deg + 1].join(',')}),(${Array.from({ length: spans + 1 }, (_, i) => r(i / spans)).join(',')})`;
  }
  /** 원호 조절점 */
  arcCtrl(c: P3, x: P3, y: P3, rad: number, a0: number, a1: number): { p: P3[]; w: number[] } {
    const n = Math.max(1, Math.ceil(Math.abs(a1 - a0) / (Math.PI / 2) - 1e-9));
    const h = (a1 - a0) / n / 2;
    const p: P3[] = [];
    const w: number[] = [];
    for (let i = 0; i <= 2 * n; i++) {
      const a = a0 + i * h;
      const R = i & 1 ? rad / Math.cos(h) : rad;
      p.push(add(add(c, x, R * Math.cos(a)), y, R * Math.sin(a)));
      w.push(i & 1 ? Math.cos(h) : 1);
    }
    return { p, w };
  }
  bspline(deg: number, p: P3[], wt: number[] | null, closed = false): number {
    const refs = `(${p.map((x) => `#${this.pt(x)}`).join(',')})`;
    const cl = closed ? '.T.' : '.F.';
    if (!wt) return this.w.add('B_SPLINE_CURVE_WITH_KNOTS', `'',${deg},${refs},.UNSPECIFIED.,${cl},.F.,${this.knots(deg, p.length)},.UNSPECIFIED.`);
    return this.w.raw(`(BOUNDED_CURVE() B_SPLINE_CURVE(${deg},${refs},.UNSPECIFIED.,${cl},.F.) B_SPLINE_CURVE_WITH_KNOTS(${this.knots(deg, p.length)},.UNSPECIFIED.) CURVE() GEOMETRIC_REPRESENTATION_ITEM() RATIONAL_B_SPLINE_CURVE((${wt.map(r).join(',')})) REPRESENTATION_ITEM(''))`);
  }
  /** 원호 곡선(중심 c, 틀 x·y, a0 → a1) */
  arc(c: P3, x: P3, y: P3, rad: number, a0: number, a1: number, as: Curve = this.f.curve): number {
    const z: P3 = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
    if (as === 'nurbs') {
      const { p, w } = this.arcCtrl(c, x, y, rad, a0, a1);
      return this.bspline(2, p, w, Math.abs(a1 - a0) > 6.28);
    }
    const circ = (): number => this.w.add('CIRCLE', `'',#${this.ax(c, z, x)},${this.L(rad)}`);
    const at = (a: number): P3 => add(add(c, x, rad * Math.cos(a)), y, rad * Math.sin(a));
    const full = Math.abs(a1 - a0) > 6.28;
    const trim = (s: number, e: number, param: boolean): number =>
      this.w.add('TRIMMED_CURVE', `'',#${circ()},(${param ? '' : `#${this.pt(at(s))},`}PARAMETER_VALUE(${this.ang(s)})),(${param ? '' : `#${this.pt(at(e))},`}PARAMETER_VALUE(${this.ang(e)})),.T.,${param ? '.PARAMETER.' : '.CARTESIAN.'}`);
    if (as === 'trimParam') return trim(a0, a1, true);
    if (as === 'trimPoint' && !full) return trim(a0, a1, false);
    if (as === 'composite') {
      const m = a0 + (a1 - a0) * 0.4;
      const segs = [trim(a0, m, true), trim(m, a1, true)].map((t) => this.w.add('COMPOSITE_CURVE_SEGMENT', `.CONTINUOUS.,.T.,#${t}`));
      return this.w.add('COMPOSITE_CURVE', `'',(${segs.map((s) => `#${s}`).join(',')}),.F.`);
    }
    return circ();
  }
  straight(p: P3, q: P3, as: Curve = this.f.curve): number {
    if (as === 'nurbs') return this.bspline(1, [p, q], null);
    if (as === 'polyline') return this.w.add('POLYLINE', `'',(#${this.pt(p)},#${this.pt(add(p, add(q, p, -1), 0.3))},#${this.pt(q)})`);
    const l = this.line(p, q);
    if (as === 'trimPoint' || as === 'trimParam') return this.w.add('TRIMMED_CURVE', `'',#${l},(#${this.pt(p)}),(#${this.pt(q)}),.T.,.CARTESIAN.`);
    return l;
  }
  edge(v0: number, v1: number, curve: number, same: boolean): number {
    const c = this.f.curve === 'surfaceCurve' ? this.w.add('SURFACE_CURVE', `'',#${curve},(#${this.anyPlane()}),.CURVE_3D.`) : curve;
    return this.w.edge(v0, v1, c, same);
  }
  private pl = 0;
  /** SURFACE_CURVE의 곁 형상(3D 곡선이 있으면 쓰지 않는다) */
  anyPlane(): number { return (this.pl ||= this.w.add('PLANE', `'',#${this.ax([0, 0, 0], [0, 0, 1], [1, 0, 0])}`)); }

  /** 회전체 → 면 번호들(차례 = 단면 차례 × 조각) */
  turned(profile: readonly Seg[]): number[] {
    const { f, w } = this;
    const N = f.turn === 'seam' ? 1 : f.turn === 'halves' ? 2 : 4;
    const step = (2 * Math.PI) / N;
    const th = (j: number): number => f.phase + (j % N) * step;
    const U = (a: number): P3 => [Math.cos(a), Math.sin(a), 0];
    const T = (a: number): P3 => [-Math.sin(a), Math.cos(a), 0];
    const at = (p: [number, number], a: number): P3 => [p[0] * Math.cos(a), p[0] * Math.sin(a), p[1]];
    const pts = [profile[0]!.a, ...profile.map((s) => s.b)];
    const V = pts.map((p) => (p[0] === 0 ? [this.vertex(at(p, 0))] : Array.from({ length: N }, (_, j) => this.vertex(at(p, th(j))))));
    const vert = (i: number, j: number): number => V[i]![V[i]!.length === 1 ? 0 : j % N]!;
    /** 만든 모서리: 앞으로 쓸 때 ORIENTED_EDGE 방향 */
    const mk = (s: number, e: number, fwd: () => number, back: () => number): [number, boolean] => {
      // flipCurve: 곡선이 거꾸로(same_sense .F.), flipEdge: 모서리 시작·끝을 바꿈(곡선은 시작 → 끝이라 참)
      if (f.flipEdge) return [this.edge(e, s, f.flipCurve ? fwd() : back(), !f.flipCurve), false];
      return [this.edge(s, e, f.flipCurve ? back() : fwd(), !f.flipCurve), true];
    };
    const rings = pts.map((p, i) =>
      p[0] === 0
        ? []
        : Array.from({ length: N }, (_, j) => {
            const c: P3 = [0, 0, p[1]];
            const a = th(j);
            return mk(vert(i, j), vert(i, j + 1), () => this.arc(c, U(a), T(a), p[0], 0, step), () => this.arc(c, U(a + step), T(a + step).map((x) => -x) as P3, p[0], 0, step));
          }),
    );
    const isPlane = (s: Seg): boolean => s.a[1] === s.b[1];
    const meridian = (s: Seg, a: number, back: boolean, as: Curve = f.curve): number => {
      const [p, q] = back ? [s.b, s.a] : [s.a, s.b];
      if (!s.c) return this.straight(at(p, a), at(q, a), as);
      const c: P3 = at([s.c[0], s.c[1]], a);
      const rad = Math.hypot(p[0] - s.c[0], p[1] - s.c[1]);
      const x = add(at(p, a), c, -1).map((v) => v / rad) as P3;
      const t = arcTurn(s) * (back ? -1 : 1);
      // y = 도는 쪽으로 90°(단면 평면의 반시계는 (r, z) → (−z, r))
      const sg = Math.sign(t);
      const [xr, xz] = [(p[0] - s.c[0]) / rad, (p[1] - s.c[1]) / rad];
      const y: P3 = [-xz * sg * Math.cos(a), -xz * sg * Math.sin(a), xr * sg];
      return this.arc(c, x, y, rad, 0, Math.abs(t), as);
    };
    const sides = profile.map((s, i) => (isPlane(s) ? [] : Array.from({ length: N }, (_, j) => mk(vert(i, j), vert(i + 1, j), () => meridian(s, th(j), false), () => meridian(s, th(j), true)))));
    const use = ([e, fwd]: [number, boolean], dir: boolean): [number, boolean] => [e, fwd === dir];
    const bound = (es: [number, boolean][], outer = true): number => {
      let l = es;
      if (f.rotate) l = [...l.slice(f.rotate % l.length), ...l.slice(0, f.rotate % l.length)];
      if (f.flipBound) l = [...l].reverse().map(([e, d]) => [e, !d]);
      return w.bound(w.loop(l.map(([e, d]) => w.oe(e, d))), outer, !f.flipBound);
    };
    const face = (b: number[], surf: number, same: boolean): number => w.add(f.faceType, `'',(${b.map((x) => `#${x}`).join(',')}),#${surf},${same ? '.T.' : '.F.'}`);
    const faces: number[] = [];
    profile.forEach((s, i) => {
      if (isPlane(s)) {
        const up = s.b[0] < s.a[0];
        const ringOf = (k: number, dir: boolean): [number, boolean][] => (dir ? rings[k]!.map((e) => use(e, true)) : [...rings[k]!].reverse().map((e) => use(e, false)));
        const bs: number[] = [];
        const start = rings[i]!.length ? ringOf(i, true) : null;
        const end = rings[i + 1]!.length ? ringOf(i + 1, false) : null;
        const outerFirst = s.a[0] > s.b[0] ? [start, end] : [end, start];
        outerFirst.forEach((x, k) => x && bs.push(bound(x, k === 0)));
        if (f.swap) bs.reverse();
        const [surf, same] = this.planeSurf([0, 0, s.a[1]], up);
        faces.push(face(bs, surf, same));
        return;
      }
      for (let j = 0; j < N; j++) {
        const l: [number, boolean][] = [];
        if (s.a[0] !== 0) l.push(use(rings[i]![j]!, true));
        l.push(use(sides[i]![(j + 1) % N]!, true));
        if (s.b[0] !== 0) l.push(use(rings[i + 1]![j]!, false));
        l.push(use(sides[i]![j]!, false));
        const [surf, same] = this.turnSurf(s, th(j), step, meridian);
        faces.push(face([bound(l)], surf, same));
      }
    });
    return faces;
  }

  planeSurf(o: P3, up: boolean): [number, boolean] {
    const { f } = this;
    const n = up !== f.flipSurf;
    if (f.surf === 'nurbs') {
      // 바깥 법선: 위면 x × y, 뒤집으면 y × x
      const at = (a: number, b: number): P3 => [a, b, o[2]];
      const g = n ? [[at(-9, -9), at(-9, 9)], [at(9, -9), at(9, 9)]] : [[at(-9, -9), at(9, -9)], [at(-9, 9), at(9, 9)]];
      return [this.w.add('B_SPLINE_SURFACE_WITH_KNOTS', `'',1,1,(${g.map((row) => `(${row.map((p) => `#${this.pt(p)}`).join(',')})`).join(',')}),.UNSPECIFIED.,.F.,.F.,.F.,(2,2),(2,2),(0.,1.),(0.,1.),.UNSPECIFIED.`), !f.flipSurf];
    }
    if (f.surf === 'extrude') {
      const v = this.w.add('VECTOR', `'',#${this.w.dir(this.D(n ? [0, 1, 0] : [0, -1, 0]))},${this.L(1)}`);
      return [this.w.add('SURFACE_OF_LINEAR_EXTRUSION', `'',#${this.line(add(o, [-9, 0, 0]), add(o, [9, 0, 0]))},#${v}`), !f.flipSurf];
    }
    if (f.surf === 'revolve') {
      // 안 → 밖 선은 법선 −z
      const line = n ? this.line(add(o, [9, 0, 0]), o) : this.line(o, add(o, [9, 0, 0]));
      return [this.w.add('SURFACE_OF_REVOLUTION', `'',#${line},#${this.w.add('AXIS1_PLACEMENT', `'',#${this.pt([0, 0, 0])},#${this.w.dir(this.D([0, 0, 1]))}`)}`), !f.flipSurf];
    }
    const p = this.w.add('PLANE', `'',#${this.ax(f.surf === 'offset' ? add(o, [0, 0, n ? -1 : 1]) : o, [0, 0, n ? 1 : -1], [1, 0, 0])}`);
    if (f.surf === 'offset') return [this.w.add('OFFSET_SURFACE', `'',#${p},${this.L(1)},.F.`), !f.flipSurf];
    if (f.surf === 'trimmed') return [this.w.add('RECTANGULAR_TRIMMED_SURFACE', `'',#${p},${this.L(-20)},${this.L(20)},${this.L(-20)},${this.L(20)},.T.,.T.`), !f.flipSurf];
    return [p, !f.flipSurf];
  }

  turnSurf(s: Seg, a0: number, sweep: number, meridian: (s: Seg, a: number, back: boolean, as: Curve) => number): [number, boolean] {
    const { f, w } = this;
    const cyl = s.a[0] === s.b[0];
    if (f.surf === 'revolve') {
      const ax = w.add('AXIS1_PLACEMENT', `'',#${this.pt([0, 0, 0])},${f.omit && !f.bake ? '$' : `#${w.dir(this.D([0, 0, 1]))}`}`);
      return [w.add('SURFACE_OF_REVOLUTION', `'',#${meridian(s, a0, f.flipSurf, f.curve === 'surfaceCurve' || f.curve === 'composite' ? 'basic' : f.curve)},#${ax}`), !f.flipSurf];
    }
    if (f.surf === 'extrude' && cyl && !s.c) {
      const v = w.add('VECTOR', `'',#${w.dir(this.D([0, 0, f.flipSurf ? -1 : 1]))},${this.L(1)}`);
      return [w.add('SURFACE_OF_LINEAR_EXTRUSION', `'',#${this.arc([0, 0, s.a[1]], [1, 0, 0], [0, 1, 0], s.a[0], 0, 2 * Math.PI, 'basic')},#${v}`), !f.flipSurf];
    }
    if (f.surf === 'nurbs') {
      // u = 각(a0 → a0 + sweep), v = 단면 → 법선 바깥. 뒤집으면 u·v를 바꾼다
      let prof: { p: [number, number][]; w: number[] };
      if (s.c) {
        const rad = Math.hypot(s.a[0] - s.c[0], s.a[1] - s.c[1]);
        const cc: P3 = [s.c[0], 0, s.c[1]];
        const t = arcTurn(s);
        const [xr, xz] = [(s.a[0] - s.c[0]) / rad, (s.a[1] - s.c[1]) / rad];
        const c = this.arcCtrl(cc, [xr, 0, xz], [-xz * Math.sign(t), 0, xr * Math.sign(t)], rad, 0, Math.abs(t));
        prof = { p: c.p.map((p) => [Math.abs(p[0]) < 1e-12 ? 0 : p[0], p[2]]), w: c.w };
      } else prof = { p: [s.a, s.b], w: [1, 1] };
      const rows = prof.p.map(([rr, z]) => this.arcCtrl([0, 0, z], [Math.cos(a0), Math.sin(a0), 0], [-Math.sin(a0), Math.cos(a0), 0], rr, 0, sweep));
      const nu = rows[0]!.p.length;
      const dv = s.c ? 2 : 1;
      const full = sweep > 6.28;
      let P: P3[][] = Array.from({ length: nu }, (_, i) => rows.map((x) => x.p[i]!));
      let W: number[][] = Array.from({ length: nu }, (_, i) => rows.map((x, j) => x.w[i]! * prof.w[j]!));
      let [d0, d1, k0, k1] = [2, dv, this.knots(2, nu), this.knots(dv, prof.p.length)];
      if (f.flipSurf) {
        P = P[0]!.map((_, j) => P.map((row) => row[j]!));
        W = W[0]!.map((_, j) => W.map((row) => row[j]!));
        [d0, d1, k0, k1] = [d1, d0, k1, k0];
      }
      const split = (k: string): [string, string] => { const m = /^(\(.*?\)),(\(.*\))$/.exec(k)!; return [m[1]!, m[2]!]; };
      const [m0, v0] = split(k0);
      const [m1, v1] = split(k1);
      const g = (rowsOf: P3[][]): string => `(${rowsOf.map((row) => `(${row.map((p) => `#${this.pt(p)}`).join(',')})`).join(',')})`;
      const id = w.raw(`(BOUNDED_SURFACE() B_SPLINE_SURFACE(${d0},${d1},${g(P)},.UNSPECIFIED.,${full && !f.flipSurf ? '.T.' : '.F.'},${full && f.flipSurf ? '.T.' : '.F.'},.F.) B_SPLINE_SURFACE_WITH_KNOTS(${m0},${m1},${v0},${v1},.UNSPECIFIED.) GEOMETRIC_REPRESENTATION_ITEM() RATIONAL_B_SPLINE_SURFACE((${W.map((row) => `(${row.map(r).join(',')})`).join(',')})) REPRESENTATION_ITEM('') SURFACE())`);
      return [id, !f.flipSurf];
    }
    const down = f.flipSurf;
    const x: P3 = f.flipSurf ? [0, 1, 0] : [1, 0, 0];
    const off = f.surf === 'offset' ? 1 : 0;
    let id: number;
    let same = true;
    if (s.c && s.c[0] === 0) id = w.add('SPHERICAL_SURFACE', `'',#${this.ax([0, 0, s.c[1]], [0, 0, down ? -1 : 1], x)},${this.L(Math.hypot(s.a[0], s.a[1] - s.c[1]) - off)}`);
    else if (s.c) {
      const rad = Math.hypot(s.a[0] - s.c[0], s.a[1] - s.c[1]);
      same = s.c[0] < s.a[0]; // 볼록 필렛은 바깥, 오목 필렛은 안쪽
      id = w.add('TOROIDAL_SURFACE', `'',#${this.ax([0, 0, s.c[1]], [0, 0, down ? -1 : 1], x)},${this.L(s.c[0])},${this.L(rad - off * 0.5)}`);
      if (off) return [w.add('OFFSET_SURFACE', `'',#${id},${this.L(0.5)},.F.`), same];
    } else if (cyl) id = w.add('CYLINDRICAL_SURFACE', `'',#${this.ax([0, 0, s.a[1]], [0, 0, down ? -1 : 1], x)},${this.L(s.a[0] - off)}`);
    else {
      // 반지름이 커지는 쪽이 축 방향
      const grow = s.b[0] > s.a[0];
      const dz: P3 = [0, 0, Math.sign(s.b[1] - s.a[1]) * (grow ? 1 : -1)];
      const e = down ? s.a : s.b;
      const half = Math.atan2(Math.abs(s.b[0] - s.a[0]), Math.abs(s.b[1] - s.a[1]));
      id = w.add('CONICAL_SURFACE', `'',#${this.ax([0, 0, e[1]], dz, x)},${this.L(e[0] - off / Math.cos(half))},${this.ang(half)}`);
    }
    if (off) return [w.add('OFFSET_SURFACE', `'',#${id},${this.L(1)},.F.`), true];
    if (f.surf === 'trimmed') {
      const full = r(f.deg ? 360 : 2 * Math.PI);
      const v = s.c ? [this.ang(-Math.PI / 2), this.ang(Math.PI / 2)] : [this.L(-5), this.L(5)];
      return [w.add('RECTANGULAR_TRIMMED_SURFACE', `'',#${id},0.,${full},${v[0]},${v[1]},.T.,.T.`), same];
    }
    return [id, same];
  }

  /** 면들 → 형상 항목 */
  body(faces: number[], name = 'body'): number[] {
    const { w, f } = this;
    const list = `(${faces.map((x) => `#${x}`).join(',')})`;
    switch (f.wrap) {
      case 'shells': return [w.add('SHELL_BASED_SURFACE_MODEL', `'${name}',(#${w.add('CLOSED_SHELL', `'',${list}`)})`)];
      case 'openShell': return [w.add('SHELL_BASED_SURFACE_MODEL', `'${name}',(#${w.add('OPEN_SHELL', `'',${list}`)})`)];
      case 'faceSet': return [w.add('FACE_BASED_SURFACE_MODEL', `'${name}',(#${w.add('CONNECTED_FACE_SET', `'',${list}`)})`)];
      case 'orientedShell': return [w.add('MANIFOLD_SOLID_BREP', `'${name}',#${w.add('ORIENTED_CLOSED_SHELL', `'',*,#${w.add('CLOSED_SHELL', `'',${list}`)},.T.`)}`)];
      case 'voidsNone': return [w.add('BREP_WITH_VOIDS', `'${name}',#${w.add('CLOSED_SHELL', `'',${list}`)},()`)];
      default: return [w.solid(faces, name)];
    }
  }
  context(): number {
    const { w, f } = this;
    if (f.unit === 'mm' || f.unit === 'inch') return w.context(f.unit, f.deg ? 'deg' : 'rad');
    const si = (prefix: string): number => w.raw(`(LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(${prefix},.METRE.))`);
    /** 환산 단위(이름, 바탕 단위의 몇 배) — 측정값은 단순 꼴, complex면 복합 꼴 */
    const conv = (name: string, k: number, base: number, complex = false): number => {
      const m = complex
        ? w.raw(`(LENGTH_MEASURE_WITH_UNIT() MEASURE_WITH_UNIT(LENGTH_MEASURE(${r(k)}),#${base}))`)
        : w.add('LENGTH_MEASURE_WITH_UNIT', `LENGTH_MEASURE(${r(k)}),#${base}`);
      return w.raw(`(CONVERSION_BASED_UNIT('${name}',#${m}) LENGTH_UNIT() NAMED_UNIT(#${w.add('DIMENSIONAL_EXPONENTS', `1.,0.,0.,0.,0.,0.,0.`)}))`);
    };
    const len = {
      m: () => si('$'),
      cm: () => si('.CENTI.'),
      dm: () => si('.DECI.'),
      um: () => si('.MICRO.'),
      foot: () => conv('FOOT', 0.3048, si('$')),
      inchM: () => conv('INCH', 0.0254, si('$')),
      footInch: () => conv('FOOT', 12, conv('INCH', 25.4, si('.MILLI.'))),
      inchComplex: () => conv('INCH', 25.4, si('.MILLI.'), true),
    }[f.unit]();
    const rad = w.raw(`(NAMED_UNIT(*) PLANE_ANGLE_UNIT() SI_UNIT($,.RADIAN.))`);
    const unc = w.add('UNCERTAINTY_MEASURE_WITH_UNIT', `LENGTH_MEASURE(${r(1e-5 / this.k)}),#${len},'distance_accuracy_value',''`);
    return w.raw(`(GEOMETRIC_REPRESENTATION_CONTEXT(3) GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((#${unc})) GLOBAL_UNIT_ASSIGNED_CONTEXT((#${len},#${rad})) REPRESENTATION_CONTEXT('',''))`);
  }
}

const REP: Record<Wrap, string> = {
  solid: 'ADVANCED_BREP_SHAPE_REPRESENTATION',
  orientedShell: 'ADVANCED_BREP_SHAPE_REPRESENTATION',
  voidsNone: 'ADVANCED_BREP_SHAPE_REPRESENTATION',
  shells: 'MANIFOLD_SURFACE_SHAPE_REPRESENTATION',
  openShell: 'MANIFOLD_SURFACE_SHAPE_REPRESENTATION',
  faceSet: 'SHAPE_REPRESENTATION',
};

/** 단면을 돌린 부품 하나짜리 파일 */
export function turnedText(profile: readonly Seg[], o: Partial<Form> = {}): string {
  const W = new Writer({ ...BASE, ...o });
  const ctx = W.context();
  W.w.product('part', W.body(W.turned(profile)), ctx, REP[W.f.wrap]);
  return W.w.toString();
}

/** 읽은 장면에서 잰 값(길이는 mm) */
export interface Got {
  meshes: number;
  faces: number;
  failed: number;
  warnings: string[];
  closed: string;
  /** 삼각형 부피 · 넓이 */
  volume: number;
  area: number;
  /** B-rep 질량 속성 부피 · 면 표 넓이(없으면 NaN) */
  exact: number;
  exactArea: number;
  min: P3;
  max: P3;
  center: P3;
  /** 제품 나무(깊이만큼 들여 쓴 이름 / 자리 이름 / 그물 수) */
  tree: string[];
  /** 감긴 방향이 정점 법선과 같은 쪽인 삼각형의 넓이 비율 */
  agree: number;
  /** 색마다 넓이 */
  colors: string;
  /** 519차: 삼각형 수(diff는 보지 않는다 — 크기만 다른 같은 모형을 견줄 때) */
  triangles: number;
}

const ID = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

export function read(text: string): Got {
  const s: Scene3d = stepToScene(new TextEncoder().encode(text));
  const meta = s.meta as unknown as StepMeta;
  const k = s.units === 'inch' ? 25.4 : s.units === 'm' ? 1000 : 1;
  const g = { volume: 0, area: 0, exact: 0, exactArea: 0 };
  const lo: P3 = [Infinity, Infinity, Infinity];
  const hi: P3 = [-Infinity, -Infinity, -Infinity];
  const mo: P3 = [0, 0, 0];
  let ok = 0;
  const tint = new Map<string, number>();
  s.meshes.forEach((m: Mesh3d, mi) => {
    const A = m.matrix ?? ID;
    const O = m.origin ?? [0, 0, 0];
    const n = m.positions.length;
    const P = new Float64Array(n);
    const N = new Float64Array(n);
    for (let i = 0; i < n; i += 3)
      for (let c = 0; c < 3; c++) {
        for (let d = 0; d < 3; d++) {
          P[i + c]! += A[c + d * 4]! * (m.positions[i + d]! + O[d]!) * k;
          N[i + c]! += A[c + d * 4]! * m.normals![i + d]!;
        }
        P[i + c]! += A[12 + c]! * k;
        lo[c] = Math.min(lo[c]!, P[i + c]!);
        hi[c] = Math.max(hi[c]!, P[i + c]!);
      }
    g.volume += meshVolume(P, m.indices);
    g.area += meshArea(P, m.indices);
    const I = m.indices!;
    const v = (i: number): P3 => [P[i * 3]!, P[i * 3 + 1]!, P[i * 3 + 2]!];
    const x = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const dot = (a: P3, b: P3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    for (let t = 0; t < I.length; t += 3) {
      const [a, b, c] = [v(I[t]!), v(I[t + 1]!), v(I[t + 2]!)];
      const nn = x(add(b, a, -1), add(c, a, -1));
      const vol = dot(a, x(b, c)) / 6;
      for (let i = 0; i < 3; i++) mo[i]! += (vol * (a[i]! + b[i]! + c[i]!)) / 4;
      const l = Math.hypot(...nn) / 2;
      const sum = [0, 1, 2].map((i) => N[I[t]! * 3 + i]! + N[I[t + 1]! * 3 + i]! + N[I[t + 2]! * 3 + i]!) as P3;
      if (dot(nn, sum) > 0) ok += l;
      const col = Array.from(m.colors ? m.colors.subarray(I[t]! * 4, I[t]! * 4 + 4) : m.color!, (y) => Math.round(y * 100) / 100).join(' ');
      tint.set(col, (tint.get(col) ?? 0) + l);
    }
    const tb = meta.faceTables?.[meta.meshFaceTable![mi]!];
    const det = Math.abs(dot([A[0]!, A[1]!, A[2]!], x([A[4]!, A[5]!, A[6]!], [A[8]!, A[9]!, A[10]!])));
    g.exact += (tb?.props?.[0] ?? NaN) * k ** 3 * det;
    g.exactArea += tb?.area ? tb.area.reduce((p, q) => p + q, 0) * k * k * det ** (2 / 3) : NaN;
  });
  const tree: string[] = [];
  const walk = (n: StepMeta['products'][number], d: number): void => {
    tree.push(`${' '.repeat(d)}${n.name}/${n.instance ?? ''}/${n.meshIds.length}`);
    n.children.forEach((c) => walk(c, d + 1));
  };
  meta.products.forEach((n) => walk(n, 0));
  return {
    ...g,
    meshes: s.meshes.length,
    faces: meta.stats.faces,
    failed: meta.stats.failedFaces,
    warnings: (s.warnings ?? []).map((w) => w.replace(/#\d+/g, '#n')),
    closed: s.meshes.map((m) => (m.closed ? '닫힘' : '열림')).join(),
    min: lo,
    max: hi,
    center: mo.map((c) => c / g.volume) as P3,
    tree,
    agree: ok / g.area,
    colors: [...tint].map(([c, a]) => `${c}: ${a.toFixed(0)}`).sort().join(' | '),
    triangles: meta.stats.triangles,
  };
}

/** 기준 a와 b가 다른 점(빈 목록이면 같음). open이면 껍질 · 면 묶음이라 닫힘과 질량 속성은 보지 않는다. tree 거짓이면 이름 나무를 보지 않는다 */
export function diff(a: Got, b: Got, o: { open?: boolean; tree?: boolean; faces?: boolean } = {}): string[] {
  const out: string[] = [];
  const same = (what: string, x: unknown, y: unknown): void => void (String(x) !== String(y) && out.push(`${what} ${String(x)} → ${String(y)}`));
  const near = (what: string, x: number, y: number, rel: number): void => void (Math.abs(x - y) > rel * Math.max(1, Math.abs(x)) && out.push(`${what} ${x.toFixed(3)} → ${y.toFixed(3)}`));
  same('그물', a.meshes, b.meshes);
  if (o.faces !== false) same('면', a.faces, b.faces);
  same('못 그린 면', 0, b.failed);
  same('경고', a.warnings, b.warnings);
  near('부피', a.volume, b.volume, 0.01);
  near('넓이', a.area, b.area, 0.01);
  if (!o.open) {
    same('닫힘', a.closed, b.closed);
    if (!Number.isFinite(b.exact)) out.push('질량 속성 없음');
    near('정밀 부피', a.exact, b.exact, 1e-6);
  }
  near('면 표 넓이', a.exactArea, b.exactArea, 1e-4);
  for (let i = 0; i < 3; i++) {
    near(`최소 ${'xyz'[i]}`, a.min[i]!, b.min[i]!, 0.1 / Math.max(1, Math.abs(a.min[i]!)));
    near(`최대 ${'xyz'[i]}`, a.max[i]!, b.max[i]!, 0.1 / Math.max(1, Math.abs(a.max[i]!)));
    near(`무게중심 ${'xyz'[i]}`, a.center[i]!, b.center[i]!, 0.05 / Math.max(1, Math.abs(a.center[i]!)));
  }
  if (!(b.agree > 0.999)) out.push(`법선과 감김이 맞는 넓이 ${b.agree.toFixed(4)}`);
  if (o.tree !== false) same('나무', a.tree.join(' | '), b.tree.join(' | '));
  same('색 수', a.colors.split(' | ').map((c) => c.split(':')[0]), b.colors.split(' | ').map((c) => c.split(':')[0]));
  return out;
}

// ───────────────────────── 514차: 쓴 글을 같은 뜻의 다른 꼴로 고치기 ─────────────────────────

/** 괄호 깊이 0의 쉼표로 나눈 인자(따옴표 글 안은 그대로) */
const splitArgs = (s: string): string[] => {
  const out: string[] = [];
  let d = 0;
  let q = false;
  let st = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "'") q = !q;
    if (q) continue;
    if (c === '(') d++;
    else if (c === ')') d--;
    else if (c === ',' && d === 0) {
      out.push(s.slice(st, i));
      st = i + 1;
    }
  }
  out.push(s.slice(st));
  return out;
};
const ENT = /^#(\d+)=([A-Z_0-9]+)\((.*)\);$/;
type Ent = { i: number; id: string; type: string; a: string[] };
/** 한 줄 개체(`#n=TYPE(…);`)를 고치는 도우미 — 새 개체는 DATA 바로 뒤에 큰 번호로 */
class Rewrite {
  readonly lines: string[];
  private extra: string[] = [];
  private next = 900_000;
  constructor(t: string) { this.lines = t.split('\n'); }
  get(ref: string): Ent | null {
    const id = ref.replace(/^#/, '');
    const i = this.lines.findIndex((l) => l.startsWith(`#${id}=`));
    const m = ENT.exec(this.lines[i] ?? '');
    return m ? { i, id, type: m[2]!, a: splitArgs(m[3]!) } : null;
  }
  put(e: Ent, type = e.type): void { this.lines[e.i] = `#${e.id}=${type}(${e.a.join(',')});`; }
  add(type: string, a: string[]): string { const id = this.next++; this.extra.push(`#${id}=${type}(${a.join(',')});`); return `#${id}`; }
  all(type: string): Ent[] {
    const out: Ent[] = [];
    this.lines.forEach((l, i) => {
      const m = ENT.exec(l);
      if (m?.[2] === type) out.push({ i, id: m[1]!, type, a: splitArgs(m[3]!) });
    });
    return out;
  }
  /** 이 곡면을 쓴 면의 same_sense를 뒤집는다 */
  flipFaces(surf: string): void { for (const f of this.all('ADVANCED_FACE')) if (f.a[2] === `#${surf}`) { f.a[3] = f.a[3] === '.T.' ? '.F.' : '.T.'; this.put(f); } }
  toString(): string { const k = this.lines.indexOf('DATA;'); return [...this.lines.slice(0, k + 1), ...this.extra, ...this.lines.slice(k + 1)].join('\n'); }
}
const coords = (s: string): number[] => /\((.*)\)/.exec(s)![1]!.split(',').map(Number);

/** 원뿔 면을 d만큼 큰 원뿔을 안으로(−d) 띄운 OFFSET_SURFACE로(꼭짓점까지 가는 면이면 띄운 곡면이 바탕 반지름 d·cos α에서 축에 닿음) */
export const offsetInward = (t: string, d = 1): string => {
  const x = new Rewrite(t);
  for (const c of x.all('CONICAL_SURFACE')) {
    const b = x.add('CONICAL_SURFACE', [c.a[0]!, c.a[1]!, r(Number(c.a[2]) + d / Math.cos(Number(c.a[3]))), c.a[3]!]);
    c.a = ["''", b, r(-d), '.F.'];
    x.put(c, 'OFFSET_SURFACE');
  }
  return x.toString();
};
/** 원뿔 면을 d만큼 작은 원뿔을 밖으로(+d) 띄운 꼴로 — 그 자리의 바탕 반지름이 음수면 자리를 원뿔이 벌어지는 쪽으로 옮긴다 */
export const offsetOutward = (t: string, d = 1): string => {
  const x = new Rewrite(t);
  for (const c of x.all('CONICAL_SURFACE')) {
    const al = Number(c.a[3]);
    let R = Number(c.a[2]) - d / Math.cos(al);
    let ax = c.a[1]!;
    if (R < 0) {
      const A = x.get(ax)!;
      const o = coords(x.get(A.a[1]!)!.a[1]!);
      const z = coords(x.get(A.a[2]!)!.a[1]!);
      const s = -R / Math.tan(al) + 0.5;
      ax = x.add('AXIS2_PLACEMENT_3D', ["''", x.add('CARTESIAN_POINT', ["''", `(${o.map((v, k) => r(v + z[k]! * s)).join(',')})`]), A.a[2]!, A.a[3]!]);
      R += s * Math.tan(al);
    }
    c.a = ["''", x.add('CONICAL_SURFACE', [c.a[0]!, ax, r(R), c.a[3]!]), r(d), '.F.'];
    x.put(c, 'OFFSET_SURFACE');
  }
  return x.toString();
};
/**
 * 쓸린 곡면(type)의 쓸린 곡선을 거꾸로 자른 곡선(sense_agreement .F.)으로 — 자른 곡선은 끝을 바꾸고, 원 · 선은 온 구간을 거꾸로 자른 곡선으로 감싼다.
 * 곡선 매개변수가 거꾸로라 곡면 법선이 뒤집히므로 면 same_sense도 뒤집는다
 */
export const reverseSwept = (t: string, type: 'SURFACE_OF_REVOLUTION' | 'SURFACE_OF_LINEAR_EXTRUSION'): string => {
  const x = new Rewrite(t);
  for (const s of x.all(type)) {
    const c = x.get(s.a[1]!)!;
    if (c.type === 'TRIMMED_CURVE') {
      c.a = [c.a[0]!, c.a[1]!, c.a[3]!, c.a[2]!, c.a[4] === '.T.' ? '.F.' : '.T.', c.a[5]!];
      x.put(c);
    } else {
      // 선(LINE)은 VECTOR 크기가 단면 길이라 매개변수 0 → 1이 그 줄
      const end = c.type === 'CIRCLE' ? r(2 * Math.PI) : '1.';
      s.a[1] = x.add('TRIMMED_CURVE', ["''", s.a[1]!, `(PARAMETER_VALUE(${end}))`, '(PARAMETER_VALUE(0.))', '.F.', '.PARAMETER.']);
      x.put(s);
    }
    x.flipFaces(s.id);
  }
  return x.toString();
};
/** 자른 곡면의 u · v(또는 둘 다)를 거꾸로(끝을 바꾸고 sense .F.) — 하나만 거꾸로면 법선이 뒤집히므로 면 same_sense도 뒤집는다 */
export const reverseTrim = (t: string, which: 'u' | 'v' | 'uv'): string => {
  const x = new Rewrite(t);
  for (const s of x.all('RECTANGULAR_TRIMMED_SURFACE')) {
    const a = s.a;
    if (which !== 'v') [a[2], a[3], a[6]] = [a[3]!, a[2]!, '.F.'];
    if (which !== 'u') [a[4], a[5], a[7]] = [a[5]!, a[4]!, '.F.'];
    x.put(s);
    if (which !== 'uv') x.flipFaces(s.id);
  }
  return x.toString();
};
/** 원뿔을 자른 곡면을 OFFSET_SURFACE(+d)로 감싸고 바탕 원뿔을 d만큼 키운다 — 자른 곡면 법선이 안쪽(u만 거꾸로)이어야 같은 원뿔 */
export const offsetTrimmed = (t: string, d = 1): string => {
  const x = new Rewrite(t);
  for (const s of x.all('RECTANGULAR_TRIMMED_SURFACE')) {
    const b = x.get(s.a[1]!)!;
    if (b.type !== 'CONICAL_SURFACE') continue;
    b.a[2] = r(Number(b.a[2]) + d / Math.cos(Number(b.a[3])));
    x.put(b);
    s.a = ["''", x.add('RECTANGULAR_TRIMMED_SURFACE', s.a), r(d), '.F.'];
    x.put(s, 'OFFSET_SURFACE');
  }
  return x.toString();
};
