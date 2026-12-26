/**
 * STEP 형상 개체 → 곡선·곡면 객체(번호별 캐시).
 * 복합 인스턴스(유리 B-스플라인 등)는 부분별 인자를 모아 같은 모양으로 읽는다.
 */
import {
  CircleCurve,
  CompositeCurve,
  type Curve,
  EllipseCurve,
  HyperbolaCurve,
  LineCurve,
  ParabolaCurve,
  PolylineCurve,
  BSplineCurve,
  SurfaceMappedCurve,
  TrimmedCurve,
} from './curves';
import { cross, dot, type Frame, len, makeFrame, normalize, scale, sub, type V3 } from './math';
import { bezierKnots, expandKnots, MAX_DEGREE, NurbsCurve, NurbsSurface, quasiUniformKnots, uniformKnots } from './nurbs';
import { bool, enumOf, list, num, numList, partOf, refId, refList, StepRef, StepTyped, type StepEntity, type StepFile, type StepValue } from './part21';
import {
  BSplineSurface,
  ConeSurface,
  CylinderSurface,
  ExtrusionSurface,
  OffsetSurface,
  PlaneSurface,
  RevolutionSurface,
  SphereSurface,
  type Surface,
  TorusSurface,
} from './surfaces';

/**
 * 매개변수가 각(plane_angle 단위)인 원뿔 곡선 — ISO 10303-42 circle·ellipse는 λ(u) = C + R(cos u·x + sin u·y)이고 u는 지금 각 단위를 쓴다.
 * hyperbola(cosh u·sinh u)·parabola(u²·2u)의 u는 길이 없는 수라 각 단위를 곱하지 않는다(413차: 도 파일에서 매개변수로 자른 쌍곡선·포물선이
 * π/180배로 줄어 거의 한 점으로 그려졌다)
 */
const ANGULAR_CONICS = new Set(['CIRCLE', 'ELLIPSE']);

/** 453차: 곡면 위 곡선 꼴(3D 곡선 · 곁 형상 둘을 품음) */
const SURFACE_CURVE_TYPES = new Set(['SURFACE_CURVE', 'SEAM_CURVE', 'INTERSECTION_CURVE', 'BOUNDED_SURFACE_CURVE']);
/** 453차: 합성 곡선 꼴(와이어 쪽은 토막 개체가 없으면 곡선 전체를 읽지 못한 것 — 412차) */
const COMPOSITE_TYPES = new Set(['COMPOSITE_CURVE', 'COMPOSITE_CURVE_ON_SURFACE', 'BOUNDARY_CURVE', 'OUTER_BOUNDARY_CURVE']);
/** B-스플라인 꼴 곡선 개체(단순 꼴 · 복합 꼴 — buildCurve 끝 길이 읽음) */
const nurbsLike = (e: StepEntity | undefined): boolean =>
  !!e && (e.type.includes('B_SPLINE_CURVE') || e.type.includes('BEZIER_CURVE') || e.type.includes('UNIFORM_CURVE') || !!e.parts);
/** 454차: B-스플라인 꼴 곡면 개체(단순 꼴 · 복합 꼴 — buildSurface 끝 길이 읽음) */
const nurbsSurfaceLike = (e: StepEntity): boolean =>
  e.type.includes('B_SPLINE_SURFACE') || e.type.includes('BEZIER_SURFACE') || e.type.includes('UNIFORM_SURFACE') || !!e.parts;
/** 454차: PCURVE 꼴(곡면 위 2D 곡선 — ISO 10303-42 pcurve: basis_surface · reference_to_curve) */
const PCURVE_TYPES = new Set(['PCURVE', 'BOUNDED_PCURVE']);
/**
 * 527차: 복합 인스턴스 곡면 위 곡선 · PCURVE(`(BOUNDED_CURVE() CURVE() … SURFACE_CURVE(#3d,(#pc,#pc),.PCURVE_S1.))` — 곡선 경계 곡면의 경계 토막,
 * OCCT StepGeom_SurfaceCurveAndBoundedCurve 「bounded_curve + surface_curve needed for curve_bounded_surfaces」)를 단순 인스턴스 꼴로.
 * 복합 꼴은 부분마다 제 속성만 적으므로(이름은 REPRESENTATION_ITEM 부분) 이름 자리를 앞에 채운다. 그런 부분이 없으면 그대로
 */
const simpleCurveOf = (e: StepEntity): StepEntity => {
  const sc = partOf(e, 'SURFACE_CURVE');
  if (sc?.args.length) return { id: e.id, type: 'SURFACE_CURVE', args: ['', ...sc.args] };
  const pc = partOf(e, 'PCURVE');
  return pc?.args.length ? { id: e.id, type: 'PCURVE', args: ['', ...pc.args] } : e;
};
/** 454차: 바탕 곡면(args[1])을 그대로 읽는 곡면 — 자른 곡면 · 곡선 경계 곡면 · 띄운 곡면 */
const SURFACE_WRAPS = new Set(['RECTANGULAR_TRIMMED_SURFACE', 'CURVE_BOUNDED_SURFACE', 'OFFSET_SURFACE']);
/** 454차: 쓸린 곡선(args[1])을 모서리 쪽으로 읽는 곡면 — 돌출 · 회전 */
const SWEPT_SURFACES = new Set(['SURFACE_OF_LINEAR_EXTRUSION', 'SURFACE_OF_REVOLUTION']);

/**
 * 점 좌표 절댓값 상한(모형 단위). 화면은 좌표를 float32(최대 약 3.4e38)로 넘기고 단위 배율·상자 계산을 거치므로
 * 그보다 넉넉히 작은 1e30을 넘는 좌표는 읽지 못한 점으로 본다(실제 CAD 좌표는 1e7 mm 안쪽 — 깨진 파일의 1E300·1E999 등)
 */
export const MAX_COORD = 1e30;

/** 형상에 쓸 수 있는 실수(NaN·무한이 아니고 절댓값이 MAX_COORD 안) — 좌표·반지름·크기·잘림 매개변수 */
const real = (x: number): boolean => Math.abs(x) <= MAX_COORD;

/** 384차: 경계 원 모서리 하나(중심·축·반지름 — 곡면 축을 다시 구할 때) */
interface Circle {
  c: V3;
  n: V3;
  r: number;
}

/**
 * 좌표 목록의 앞 세 수(없으면 0, 수가 아니면 NaN — numList와 같은 값). 앞 셋만 본다: 방향은 캐시하지 않아 좌표틀마다 다시 읽는데,
 * 깨진 파일의 좌표 100만 개짜리 DIRECTION을 그때마다 통째로 옮겨 13초가 걸렸다(57차 퍼징)
 */
function xyz(v: StepValue | undefined): V3 {
  const l = list(v);
  return [l.length > 0 ? num(l[0]) : 0, l.length > 1 ? num(l[1]) : 0, l.length > 2 ? num(l[2]) : 0];
}

export class Geometry {
  /** 평면각 단위 → 라디안 배율(원뿔 반각, 원뿔 곡선 잘림 매개변수) */
  angleFactor = 1;
  /** 지원하지 않는 형상 개체 종류 → 개수 */
  readonly unsupported = new Map<string, number>();
  /**
   * 409·410차: 치수 칸을 읽지 못해(수 아님·스키마 밖 — dimsOk) 뺀 와이어 곡선 — 매개변수로 자른 선·쌍곡선·포물선(TRIMMED_CURVE id)과
   * 자르지 않은 쌍곡선·포물선(곡선 id). 장면이 「읽지 못해 뺀 부분」으로 센다. 411차: 반지름을 읽지 못한 원·타원도(408차가 null로 바꾼 것)
   */
  readonly badDims = new Set<number>();
  /**
   * 412차: 와이어 쪽(!forEdge)에서 곡선을 만들지 못했는데 어느 셈(badDims·지원하지 않는 개체)도 늘지 않은 곡선 id — 배치(틀)·점·방향·곡면·
   * 표현을 읽지 못한 것, 합성 곡선 토막 실패, 순환 참조·예외. 적기만 하고 세지는 않는다(면 모서리의 합성 곡선 토막·PCURVE 2D 곡선도 이 길이라 —
   * 모서리는 408차 선분 길 그대로). 선 형상·PMI 잎이면 wire.ts가 badDims로 센다
   */
  readonly silent = new Set<number>();
  /** 412차: miss() 부른 수(지원하지 않는 개체 셈이 늘었는지 보려고) */
  private missed = 0;
  /**
   * 454차: 모서리 쪽(forEdge) 곡선을 읽는 겹 수 — 면 모서리의 합성 곡선 토막은 forEdge 없이 읽으므로, 와이어 쪽 PCURVE 길(바탕 곡면을
   * 못 읽으면 셈 없이 null)을 그 안에서는 쓰지 않는다(면 쪽은 「지원하지 않는 개체」 그대로 — 450차 판단 거리)
   */
  private edgeDepth = 0;
  private pts = new Map<number, V3 | null>();
  private curves = new Map<number, Curve | null>();
  private edgeCurves = new Map<number, Curve | null>();
  private surfs = new Map<number, Surface | null>();

  constructor(readonly f: StepFile) {}

  /** 캐시가 커지면 비운다(큰 파일에서 입체 하나를 끝낼 때마다 부른다) */
  trim(limit = 300_000): void {
    if (this.pts.size + this.curves.size + this.edgeCurves.size + this.surfs.size > limit) {
      this.pts.clear();
      this.curves.clear();
      this.edgeCurves.clear();
      this.surfs.clear();
    }
  }

  private miss(type: string): null {
    this.unsupported.set(type, (this.unsupported.get(type) ?? 0) + 1);
    this.missed++;
    return null;
  }

  /** 점(CARTESIAN_POINT·VERTEX_POINT). 좌표가 수가 아니거나(NaN·무한) 절댓값이 MAX_COORD를 넘으면 읽지 못한 점(null) */
  point(id: number): V3 | null {
    const hit = this.pts.get(id);
    if (hit !== undefined) return hit;
    const e = this.f.get(id);
    let p: V3 | null = null;
    if (e && e.type === 'CARTESIAN_POINT') {
      p = xyz(e.args[1]);
      if (!(Math.abs(p[0]) <= MAX_COORD && Math.abs(p[1]) <= MAX_COORD && Math.abs(p[2]) <= MAX_COORD)) p = null;
    } else if (e && e.type === 'VERTEX_POINT') {
      // 자기·순환 참조(깨진 파일)는 null로 끝나게 먼저 적어 둔다
      this.pts.set(id, null);
      p = this.point(refId(e.args[1]));
    }
    this.pts.set(id, p);
    return p;
  }

  /** 방향(DIRECTION, VECTOR면 방향 × 크기). 성분이 수가 아니면 null. VECTOR 안의 VECTOR(깨진 파일의 자기 참조 포함)는 몇 겹까지만 */
  direction(id: number, depth = 0): V3 | null {
    const e = this.f.get(id);
    if (!e) return null;
    if (e.type === 'DIRECTION') {
      const d = xyz(e.args[1]);
      return real(d[0]) && real(d[1]) && real(d[2]) ? d : null;
    }
    if (e.type === 'VECTOR' && depth < 4) return this.vector(id, depth + 1);
    return null;
  }

  /** VECTOR: 방향 × 크기(크기가 수가 아니거나 MAX_COORD를 넘으면 null) */
  vector(id: number, depth = 0): V3 | null {
    const e = this.f.get(id);
    if (!e) return null;
    if (e.type === 'DIRECTION') return this.direction(id, depth);
    if (e.type !== 'VECTOR') return null;
    const d = this.direction(refId(e.args[1]), depth + 1);
    const m = num(e.args[2], 1);
    if (!d || !real(m)) return null;
    return scale(normalize(d), m);
  }

  /**
   * 409·410차: 곡선 치수 칸을 수로 읽었고 스키마 안인지 — LINE의 VECTOR 크기 > 0(ISO 10303-42 magnitude ≥ 0 — 0은 점으로 무너진 선),
   * HYPERBOLA 두 반축 > 0(positive_length_measure), PARABOLA 초점 거리 ≠ 0(WR1). 그 밖의 바탕은 참.
   * vector()는 크기를 못 읽으면 1로, 음수면 그대로 쓰고 HYPERBOLA는 둘째 반축 음수를 받는다 — 모서리(꼭짓점 투영)·점으로 자른 곡선·돌출 곡면
   * 경계(투영)는 크기·부호가 상쇄되어 맞지만, 파일 매개변수 t를 그대로 쓰는 곡선(선 점 = 시작점 + t·크기·방향, 쌍곡선 y = b·sinh t)은
   * 틀린 길이·건너편 자리가 되므로 TRIMMED_CURVE가 이것으로 다시 본다
   */
  private dimsOk(id: number): boolean {
    const e = this.f.get(id);
    if (e?.type === 'HYPERBOLA') {
      const ax = num(e.args[2]);
      const ay = num(e.args[3]);
      return real(ax) && ax > 0 && real(ay) && ay > 0;
    }
    if (e?.type === 'PARABOLA') {
      const p = num(e.args[2]);
      return real(p) && p !== 0;
    }
    // 411차: 원·타원 반지름 > 0(positive_length_measure) — 바탕을 읽지 못한 TRIMMED_CURVE 와이어도 센다
    if (e?.type === 'CIRCLE') {
      const r = num(e.args[2]);
      return real(r) && r > 0;
    }
    if (e?.type === 'ELLIPSE') {
      const r1 = num(e.args[2]);
      const r2 = num(e.args[3]);
      return real(r1) && r1 > 0 && real(r2) && r2 > 0;
    }
    const v = e?.type === 'LINE' ? this.f.get(refId(e.args[2])) : undefined;
    if (v?.type !== 'VECTOR') return true;
    const m = num(v.args[2]);
    return real(m) && m > 0;
  }

  /**
   * 457차: badDims 크기가 `from`이던 뒤로 더한 곡선 id를 거둔다 — 곁 형상 PCURVE로 그린 곡면 위 곡선이 3D 곡선 · 앞 PCURVE를 읽다 남긴 셈.
   * 거둔 id는 silent로 옮겨, 같은 곡선을 다른 와이어 잎으로 바로 쓰면(곡선 캐시가 null이라 다시 세지 않음) 그 잎은 wire.ts가 센다
   */
  private unmark(from: number): void {
    if (this.badDims.size <= from) return;
    for (const id of [...this.badDims].slice(from)) {
      this.badDims.delete(id);
      this.silent.add(id);
    }
  }

  /** AXIS2_PLACEMENT_3D/2D, AXIS1_PLACEMENT → 좌표계 */
  frame(id: number): Frame | null {
    const e = this.f.get(id);
    if (!e) return null;
    // 원점·방향을 가리키는데 그 개체를 읽지 못하면(없거나 값이 잘못됨 — 끊긴 파일 등) 틀 전체를 읽지 못한 것으로 본다.
    // 원점 (0,0,0)·기본 방향으로 채우면 곡선·곡면이 엉뚱한 자리에 생겨 면이 터무니없이 잘게 나뉘었다(57차 퍼징)
    const o = this.point(refId(e.args[1]));
    if (!o) return null;
    const dir = (v: StepValue | undefined): V3 | null | undefined => (v instanceof StepRef ? (this.direction(v.id) ?? undefined) : null);
    if (e.type === 'AXIS2_PLACEMENT_3D') {
      const z = dir(e.args[2]);
      const x = dir(e.args[3]);
      if (z === undefined || x === undefined) return null;
      return makeFrame(o, z, x);
    }
    if (e.type === 'AXIS2_PLACEMENT_2D') {
      const x = dir(e.args[2]);
      if (x === undefined) return null;
      return makeFrame(o, [0, 0, 1], x ? [x[0], x[1], 0] : null);
    }
    if (e.type === 'AXIS1_PLACEMENT') {
      const z = dir(e.args[2]);
      if (z === undefined) return null;
      return makeFrame(o, z, null);
    }
    return null;
  }

  /** 383차: AXIS2_PLACEMENT_3D의 축 방향이 주어졌는데 길이가 0인지(생략 `$`은 기본 (0,0,1)이라 아님) */
  private zeroAxis(id: number): boolean {
    const e = this.f.get(id);
    const z = e?.type === 'AXIS2_PLACEMENT_3D' && e.args[2] instanceof StepRef ? this.direction(e.args[2].id) : null;
    return !!z && len(z) === 0;
  }

  /** 384차: 원기둥·원뿔 곡면 자리의 축 방향이 주어졌는데 0 길이인지 — brep.ts가 그 면 경계 원으로 축을 다시 구할지 가른다 */
  zeroAxisSurface(id: number): boolean {
    const e = this.f.get(id);
    return (e?.type === 'CYLINDRICAL_SURFACE' || e?.type === 'CONICAL_SURFACE') && this.zeroAxis(refId(e.args[1]));
  }

  /** 384차: 모서리 곡선 개체가 원(CIRCLE — SURFACE_CURVE·SEAM_CURVE·TRIMMED_CURVE 속도)이면 중심·축·반지름. 원 자리의 축도 0 길이거나 읽지 못하면 null */
  private circleOf(id: number, depth = 0): Circle | null {
    const e = this.f.get(id);
    if (!e || depth > 4) return null;
    if (e.type === 'SURFACE_CURVE' || e.type === 'SEAM_CURVE' || e.type === 'TRIMMED_CURVE') return this.circleOf(refId(e.args[1]), depth + 1);
    if (e.type !== 'CIRCLE') return null;
    const ax = refId(e.args[1]);
    const f = this.frame(ax);
    const r = num(e.args[2]);
    return f && !this.zeroAxis(ax) && real(r) && r > 0 ? { c: f.o, n: f.z, r } : null;
  }

  /**
   * 384차: 원기둥·원뿔 자리의 축 방향이 0 길이면(ISO 10303-42 DIRECTION은 크기가 0이 아님 — 지금은 생략 `$`처럼 (0,0,1)로 채워 축이 z가 아닌 면을
   * 빼거나 경고 없이 틀린 모양으로 그렸다) 그 면 경계의 원 모서리 축으로 다시 구한 곡면(383차 평면 꼴 — 경계에서 다시 셀 수 있으면 다시 구함).
   * 원은 곡면 축에 수직인 평면 위라 원 축 = 곡면 축. 원점·반지름·반각·참조 방향은 파일 값 그대로. 받는 조건: 원이 하나 이상이고 모두 서로 평행하며
   * 중심이 모두 원점을 지나는 그 축 위, 원 반지름과 경계 점(curvePts — 고리 점·꼭짓점)이 모두 다시 구한 곡면 위(크기의 1e-6 안). 원뿔은 축 부호를
   * 둘 다 맞춰 보고 하나만 맞을 때만(반지름 R + h·tan(반각) — 꼭짓점 너머는 맞지 않음). 아니면 null — 지금 길((0,0,1) 채움) 그대로
   */
  axisFromCircles(id: number, curveIds: number[], curvePts: V3[]): Surface | null {
    const e = this.f.get(id);
    if (!e || !this.zeroAxisSurface(id)) return null;
    const ax = this.f.get(refId(e.args[1]))!;
    const o = this.point(refId(ax.args[1]));
    const R = num(e.args[2]);
    const cone = e.type === 'CONICAL_SURFACE';
    const ang = cone ? num(e.args[3]) * this.angleFactor : 0;
    if (!o || !real(R) || !real(ang)) return null;
    const circles = curveIds.map((c) => this.circleOf(c)).filter((c): c is Circle => !!c);
    if (!circles.length) return null;
    const n = normalize(circles[0]!.n);
    let size = Math.abs(R);
    for (const c of circles) size = Math.max(size, c.r + len(sub(c.c, o)));
    for (const p of curvePts) size = Math.max(size, len(sub(p, o)));
    const tol = 1e-6 * size;
    if (!(tol > 0) || !Number.isFinite(tol)) return null;
    for (const c of circles) if (len(cross(normalize(c.n), n)) > 1e-6 || len(cross(sub(c.c, o), n)) > tol) return null;
    const t = Math.tan(ang);
    /** 축 z(단위)로 둔 곡면 위에 원·경계 점이 모두 있는지 */
    const fits = (z: V3): boolean => {
      for (const c of circles) if (Math.abs(R + dot(sub(c.c, o), z) * t - c.r) > tol) return false;
      for (const p of curvePts) {
        const d = sub(p, o);
        const h = dot(d, z);
        if (Math.abs(len(sub(d, scale(z, h))) - (R + h * t)) > tol) return false;
      }
      return true;
    };
    const xd = ax.args[3] instanceof StepRef ? this.direction(ax.args[3].id) : null;
    if (!cone) return fits(n) ? new CylinderSurface(makeFrame(o, n, xd), R) : null;
    const neg: V3 = [-n[0], -n[1], -n[2]];
    const up = fits(n);
    if (up === fits(neg)) return null;
    return new ConeSurface(makeFrame(o, up ? n : neg, xd), R, ang);
  }

  /**
   * 곡선. forEdge면 TRIMMED_CURVE를 바탕 곡선으로 돌려준다(모서리는 꼭짓점이 구간을 정한다).
   */
  curve(id: number, forEdge = true): Curve | null {
    const cache = forEdge ? this.edgeCurves : this.curves;
    const hit = cache.get(id);
    if (hit !== undefined) return hit;
    cache.set(id, null); // 순환 참조 막기
    const mark = this.badDims.size + this.missed;
    let c: Curve | null = null;
    if (forEdge) this.edgeDepth++;
    try {
      c = this.buildCurve(id, forEdge);
    } catch {
      c = null;
    } finally {
      if (forEdge) this.edgeDepth--;
    }
    // 412차: 와이어 쪽에서 셈 없이 null이 되면 적어 둔다(안쪽 곡선이 이미 셌으면 — 411차 원 토막 등 — 겹셈하지 않게 빼고)
    if (!c && !forEdge && this.badDims.size + this.missed === mark) this.silent.add(id);
    cache.set(id, c);
    return c;
  }

  private buildCurve(id: number, forEdge: boolean): Curve | null {
    const e0 = this.f.get(id);
    if (!e0) return null;
    const e = e0.parts ? simpleCurveOf(e0) : e0;
    const a = e.args;
    switch (e.type) {
      case 'LINE': {
        const p = this.point(refId(a[1]));
        const d = this.vector(refId(a[2]));
        return p && d && len(d) > 0 ? new LineCurve(p, d) : null;
      }
      case 'CIRCLE': {
        // 408차: 반지름은 0보다 커야 한다(ISO 10303-42 positive_length_measure). 음수를 그대로 쓰면 호가 중심 건너편(점 대칭)에
        // 그려졌다 — 0·음수는 수가 아닌 반지름처럼 읽지 못한 곡선(모서리는 두 꼭짓점을 잇는 선분, 와이어는 뺀 곡선으로 셈)
        // 411차: 와이어 잎은 곡선이 없으면 말없이 건너뛰어(wire.ts) 원이 경고 없이 빠졌다 — 410차 쌍곡선·포물선처럼 와이어 쪽(!forEdge)은 센다
        const f = this.frame(refId(a[1]));
        const r = num(a[2]);
        const c = f && real(r) && r > 0 ? new CircleCurve(f, r) : null;
        if (!c && f && !forEdge) this.badDims.add(id);
        return c;
      }
      case 'ELLIPSE': {
        // 411차: 원과 같은 길(두 반지름 positive_length_measure)
        const f = this.frame(refId(a[1]));
        const r1 = num(a[2]);
        const r2 = num(a[3]);
        const c = f && real(r1) && r1 > 0 && real(r2) && r2 > 0 ? new EllipseCurve(f, r1, r2) : null;
        if (!c && f && !forEdge) this.badDims.add(id);
        return c;
      }
      case 'PARABOLA': {
        // 410차: 초점 거리 0(ISO 10303-42 WR1 focal_dist ≠ 0)은 모든 점이 꼭짓점 하나로 무너진다(와이어는 길이 0 선) — 수가 아닌 값처럼
        // 읽지 못한 곡선. 음수는 스키마가 허용한다(−x쪽으로 열림 — 옛 동작)
        const f = this.frame(refId(a[1]));
        const p = num(a[2]);
        const c = f && real(p) && p !== 0 ? new ParabolaCurve(f, p) : null;
        if (!c && f && !forEdge) this.badDims.add(id);
        return c;
      }
      case 'HYPERBOLA': {
        // 410차: 반축은 0보다 커야 한다(positive_length_measure). 첫 반축 0 이하는 다른 가지·y축 위 선, 둘째 반축 0은 x축 위 반직선이라
        // 읽지 못한 곡선. 둘째 반축 음수는 점 집합이 같아(매개변수만 뒤집힘) 모서리·점으로 자른 곡선은 그대로 두고, 매개변수로 자른 곡선만
        // TRIMMED_CURVE가 dimsOk로 뺀다(409차 VECTOR 크기 꼴)
        const f = this.frame(refId(a[1]));
        const ax = num(a[2]);
        const ay = num(a[3]);
        const c = f && real(ax) && ax > 0 && real(ay) && ay !== 0 ? new HyperbolaCurve(f, ax, ay) : null;
        if (!c && f && !forEdge) this.badDims.add(id);
        return c;
      }
      case 'POLYLINE': {
        const pts = refList(a[1])
          .map((r) => this.point(r))
          .filter((p): p is V3 => !!p);
        return pts.length >= 2 ? new PolylineCurve(pts) : null;
      }
      case 'SURFACE_CURVE':
      case 'SEAM_CURVE':
      case 'INTERSECTION_CURVE':
      case 'BOUNDED_SURFACE_CURVE': {
        // 457차: 와이어 쪽은 3D 곡선의 못 읽은 값(원 반지름 등 — 408~411차 셈)·앞 PCURVE의 2D 곡선 셈이 남은 채 곁 형상 PCURVE로 그려
        // 「읽지 못해 뺀 부분」이 그림과 어긋났다 — 그리면 그동안 더한 셈을 거둔다(면 모서리 안 — edgeDepth — 은 옛 길 그대로)
        const keep = forEdge || this.edgeDepth > 0 ? -1 : this.badDims.size;
        const c3 = this.curve(refId(a[1]), forEdge);
        if (c3) return c3;
        for (const g of refList(a[2])) {
          // 453차: 곁 형상은 PCURVE 또는 곡면(ISO 10303-42 pcurve_or_surface) — 와이어 쪽에서 곡면(평면 등)을 곡선으로 읽으면 3D 곡선을
          // 못 읽은 곡선이 「지원하지 않는 개체 PLANE」으로 셌다. 와이어 쪽은 PCURVE만 읽는다(면 모서리는 경고 길 판단 거리라 그대로)
          if (!forEdge && !this.f.typeOf(g).includes('PCURVE')) continue;
          const pc = this.curve(g, forEdge);
          if (pc) {
            if (keep >= 0) this.unmark(keep);
            return pc;
          }
        }
        return null;
      }
      case 'PCURVE':
      case 'BOUNDED_PCURVE': {
        // 454차: 와이어 쪽은 바탕 곡면의 값을 못 읽으면(조절점 — 모르는 종류가 아님) 셈 없이 null(curve()가 silent에 적어 「읽지 못해 뺀
        // 부분」 — 450차 곡선 꼴). 곡면 읽기(surface())는 면과 함께 쓰므로 부르지 않고 먼저 본다(곡면 캐시·셈 그대로 — 면 쪽은 「지원하지 않는 개체」)
        if (!forEdge && this.edgeDepth === 0 && this.unreadSurface(refId(a[1]))) return null;
        const s = this.surface(refId(a[1]));
        const rep = this.f.get(refId(a[2]));
        const item = rep ? refList(rep.args[1])[0] : undefined;
        const c2 = item ? this.curve(item, false) : null;
        return s && c2 ? new SurfaceMappedCurve(c2, s) : null;
      }
      case 'TRIMMED_CURVE': {
        const basisId = refId(a[1]);
        // 451차: 와이어 쪽의 B-스플라인 바탕은 와이어 쪽으로 읽는다 — 모서리 쪽으로 읽으면 조절점을 못 읽은 바탕이 450차 길을 비켜
        // 「지원하지 않는 개체」로 셌다(와이어 쪽은 셈 없이 null → silent → 「읽지 못해 뺀 부분」). 다른 바탕은 모서리 쪽 그대로
        // (원·타원 반지름은 아래 dimsOk가 이 곡선으로 셈 — 바탕도 와이어 쪽이면 겹셈)
        // 453차: 자른 곡선 안 자른 곡선은 모서리 쪽으로 읽으면 끝 바탕을 그대로 돌려주므로(매개변수도 끝 바탕 것) 사슬을 따라 끝 바탕을 보고,
        // 끝 바탕이 B-스플라인 · 합성 곡선(토막 개체 없음 — 412차) · 3D 곡선이 B-스플라인인 곡면 위 곡선이면 그 끝 바탕을 와이어 쪽으로 읽는다
        // (읽을 수 있으면 모서리 쪽과 같은 곡선 — 값을 못 읽을 때만 「지원하지 않는 개체」·현 대신 「읽지 못해 뺀 부분」)
        let readId = basisId;
        let be = forEdge ? undefined : this.f.get(basisId);
        for (let k = 0; be?.type === 'TRIMMED_CURVE' && k < 8; k++) {
          readId = refId(be.args[1]);
          be = this.f.get(readId);
        }
        // 454차: 끝 바탕이 PCURVE여도(바탕 곡면을 못 읽은 PCURVE가 모서리 쪽에서 「지원하지 않는 개체」로 셌다 — PCURVE는 양쪽이 같은 곡선)
        // 455차: 3D 곡선 개체가 없는(끊긴 참조) 곡면 위 곡선도 — 모서리 쪽으로 읽으면 곁 형상 PCURVE가 454차 앞 확인을 비켜 바탕 곡면을 못 읽은
        // 것이 「지원하지 않는 개체」로(곁 형상 평면은 「PLANE」도 — 453차 꼴) 셌다. 3D가 없으면 양쪽 모두 곁 형상 PCURVE라 읽을 수 있으면 같은 곡선
        const c3 = be && SURFACE_CURVE_TYPES.has(be.type) ? this.f.get(refId(be.args[1])) : undefined;
        const wireBasis =
          !!be &&
          (nurbsLike(be) ||
            COMPOSITE_TYPES.has(be.type) ||
            PCURVE_TYPES.has(be.type) ||
            (SURFACE_CURVE_TYPES.has(be.type) && (!c3 || nurbsLike(c3))));
        // 456차: 3D 곡선이 있지만 B-스플라인이 아닌 곡면 위 곡선도 — 3D 곡선을 못 읽으면(반지름 음수 원 · 크기 0 선 등은 모서리 쪽에서 셈 없이 null)
        // 모서리 쪽 길이 곁 형상을 모서리 쪽으로 읽어 바탕 곡면을 못 읽은 PCURVE가 「지원하지 않는 개체」로(평면은 「PLANE」도) 셌다. 3D 곡선만
        // 모서리 쪽으로 읽고(곡면 위 곡선 모서리 쪽 길의 첫 걸음 — 같은 곡선 · 같은 셈; 자른 곡선 사슬 끝이 조절점을 못 읽은 B-스플라인이면 읽지 않음),
        // 못 읽으면 곁 형상 PCURVE만 와이어 쪽으로(읽을 수 있으면 같은 곡선). 면 모서리 안(합성 곡선 토막 — edgeDepth)은 옛 길 그대로
        let basis: Curve | null;
        if (wireBasis) basis = this.curve(readId, false);
        else if (be && c3 && this.edgeDepth === 0) {
          // 457차: 앞 PCURVE의 2D 곡선 셈(반지름 음수 원 등)이 남은 채 뒤 PCURVE로 그리면 그 셈을 거둔다(곡면 위 곡선 길과 같음)
          const keep = this.badDims.size;
          basis = this.unreadChain(c3) ? null : this.curve(refId(be.args[1]), true);
          for (const g of refList(be.args[2])) {
            if (basis) break;
            if (this.f.typeOf(g).includes('PCURVE')) basis = this.curve(g, false);
          }
          if (basis) this.unmark(keep);
        } else basis = this.curve(basisId, true);
        if (!basis) {
          // 409차: 크기 0 VECTOR 선(점으로 무너져 바탕 없음)도 와이어·주석에서 말없이 빼지 않고 센다
          // 410차: 반축·초점 거리를 읽지 못한 쌍곡선·포물선도
          if (!forEdge && !this.dimsOk(basisId)) this.badDims.add(id);
          return null;
        }
        if (forEdge) return basis;
        const angular = ANGULAR_CONICS.has(this.f.typeOf(basisId));
        /** 파일 매개변수를 그대로 쓴 끝 수(점 투영이 아닌 것) */
        let byPar = 0;
        const trim = (v: StepValue | undefined): number => {
          let par = NaN;
          let pt: V3 | null = null;
          for (const x of list(v)) {
            if (x instanceof StepRef) pt = this.point(x.id);
            else if (x instanceof StepTyped) par = num(x.value) * (angular ? this.angleFactor : 1);
            else if (typeof x === 'number') par = x * (angular ? this.angleFactor : 1);
          }
          if (pt && (Number.isNaN(par) || enumOf(a[5]) !== 'PARAMETER')) return basis.project(pt);
          byPar++;
          return par;
        };
        let t1 = trim(a[2]);
        let t2 = trim(a[3]);
        // 수가 아니거나(NaN·무한) 터무니없는 매개변수(깨진 파일의 1E300 등)는 자르지 않은 바탕 곡선으로
        if (!real(t1) || !real(t2)) return basis;
        // 409차: 매개변수로 자른 선은 점 = 시작점 + t·크기·방향이라, VECTOR 크기를 못 읽어 1로 채우거나(길이가 틀림) 음수를 그대로 쓰면
        // (시작점 건너편) 틀린 자리에 말없이 그려졌다 — 읽지 못한 곡선으로 빼고 센다(점으로 자른 끝은 투영이라 크기가 상쇄 — 옛 동작).
        // 410차: 둘째 반축이 음수인 쌍곡선도 매개변수로 자르면 x축 건너편 — 같은 길
        if (byPar && !this.dimsOk(basisId)) {
          this.badDims.add(id);
          return null;
        }
        const sense = bool(a[4], true);
        if (basis.period > 0) {
          const P = basis.period;
          if (Math.abs(t1 - basis.t0) > 16 * P || Math.abs(t2 - t1) > 16 * P) {
            // 주기의 16배 넘게 먼 매개변수(깨진 파일)는 한 주기 안으로 당긴다 — 그대로 두면 정밀도를 잃고 매듭·나눔 고리가 끝나지 않는다
            const d = (t2 - t1) % P;
            t1 = basis.wrap(t1);
            t2 = t1 + d;
          }
          if (sense && t2 <= t1) t2 += Math.ceil((t1 - t2) / P + 1e-12) * P;
          if (!sense && t2 >= t1) t2 -= Math.ceil((t2 - t1) / P + 1e-12) * P;
        } else if (Number.isFinite(basis.t0) && Number.isFinite(basis.t1)) {
          // 구간이 유한한 바탕(꺾은선·합성 곡선·B-스플라인): 구간 밖으로 구간 길이보다 멀리 나간 매개변수는 거기서 멈춘다
          // (꺾은선·합성 곡선 나눔은 매개변수 정수마다 점을 넣는다 — 1E9면 점 10억 개)
          const L = basis.t1 - basis.t0;
          t1 = Math.min(Math.max(t1, basis.t0 - L), basis.t1 + L);
          t2 = Math.min(Math.max(t2, basis.t0 - L), basis.t1 + L);
        }
        return new TrimmedCurve(basis, t1, t2);
      }
      case 'COMPOSITE_CURVE':
      case 'COMPOSITE_CURVE_ON_SURFACE':
      case 'BOUNDARY_CURVE':
      case 'OUTER_BOUNDARY_CURVE': {
        const segs: Curve[] = [];
        for (const sid of refList(a[1])) {
          const s = this.f.get(sid);
          // 412차: 와이어 쪽은 토막 개체가 없으면 앞뒤 토막을 현으로 이어 틈을 가로지르는 선을 그렸다 — 합성 곡선 전체를 읽지 못한 것으로(silent로 셈).
          // 모서리 쪽은 그대로 건너뛴다(면 모서리 동작은 바꾸지 않음)
          if (!s) {
            if (forEdge) continue;
            return null;
          }
          // COMPOSITE_CURVE_SEGMENT(transition, same_sense, parent_curve)
          const pc = this.curve(refId(s.args[2]), false);
          if (!pc || !Number.isFinite(pc.t0) || !Number.isFinite(pc.t1)) return null;
          const same = bool(s.args[1], true);
          segs.push(pc instanceof TrimmedCurve && same ? pc : new TrimmedCurve(pc, same ? pc.t0 : pc.t1, same ? pc.t1 : pc.t0));
        }
        return segs.length ? new CompositeCurve(segs) : null;
      }
      default:
        break;
    }
    if (e.type.includes('B_SPLINE_CURVE') || e.type.includes('BEZIER_CURVE') || e.type.includes('UNIFORM_CURVE') || e.parts) {
      const nc = this.nurbsCurve(e);
      if (nc instanceof NurbsCurve) return new BSplineCurve(nc);
      // 450차: 조절점을 읽지 못한 곡선은 모르는 종류가 아니다 — 와이어 쪽은 셈 없이 null(curve()가 silent에 적어 wire.ts가 「읽지 못해 뺀 부분」으로 셈).
      // 면 모서리는 「지원하지 않는 개체」 그대로(빼면 408차 선분이 경고 없이 남음 — 경고 길 판단 거리, 402차 POLYLINE과 같은 꼴)
      if (nc === 'unread' && !forEdge) return null;
    }
    return this.miss(e.type);
  }

  /** 450차: 조절점을 읽지 못하면(끊긴 참조·수 아닌 좌표 — 규격 밖 값과 달리 모르는 꼴이 아님) 'unread' */
  private nurbsCurve(e: StepEntity): NurbsCurve | 'unread' | null {
    let degree: number;
    let ctrlIds: number[];
    let mults: number[] | null = null;
    let knots: number[] | null = null;
    let weights: number[] | null = null;
    let kind: 'knots' | 'bezier' | 'uniform' | 'quasi' = 'knots';
    if (e.parts) {
      const b = partOf(e, 'B_SPLINE_CURVE');
      if (!b) return null;
      degree = num(b.args[0]);
      ctrlIds = refList(b.args[1]);
      const wk = partOf(e, 'B_SPLINE_CURVE_WITH_KNOTS');
      if (wk) {
        mults = numList(wk.args[0]);
        knots = numList(wk.args[1]);
      } else if (partOf(e, 'BEZIER_CURVE')) kind = 'bezier';
      else if (partOf(e, 'UNIFORM_CURVE')) kind = 'uniform';
      else if (partOf(e, 'QUASI_UNIFORM_CURVE')) kind = 'quasi';
      else return null;
      const r = partOf(e, 'RATIONAL_B_SPLINE_CURVE');
      if (r) weights = numList(r.args[0]);
    } else {
      degree = num(e.args[1]);
      ctrlIds = refList(e.args[2]);
      if (e.type === 'B_SPLINE_CURVE_WITH_KNOTS') {
        mults = numList(e.args[6]);
        knots = numList(e.args[7]);
      } else if (e.type === 'BEZIER_CURVE') kind = 'bezier';
      else if (e.type === 'UNIFORM_CURVE') kind = 'uniform';
      else if (e.type === 'QUASI_UNIFORM_CURVE') kind = 'quasi';
      else return null;
    }
    const ctrl = ctrlIds.map((i) => this.point(i)).filter((p): p is V3 => !!p);
    // 읽지 못한 조절점이 있으면(끊긴 파일 등) 곡선 전체를 읽지 못한 것으로 본다 — 빼고 이으면 매듭·무게가 어긋난 엉뚱한 곡선이 된다
    if (ctrl.length !== ctrlIds.length) return 'unread';
    if (ctrl.length < 2 || !(degree >= 1 && degree <= MAX_DEGREE)) return null;
    const n = ctrl.length;
    // 414차: 조절점 수 ≥ 차수 + 1(ISO 10303-42 constraints_param_b_spline — up_cp ≥ degree). 모자라면 유효 매듭 구간이 없어(U[p] ≥ U[n])
    // 한 점·NaN(와이어 묶음의 이웃 선까지 사라짐)으로 그려졌다
    if (n < degree + 1) return null;
    const U =
      kind === 'knots'
        ? expandKnots(mults!, knots!, degree, n)
        : kind === 'bezier'
          ? bezierKnots(degree, n)
          : kind === 'uniform'
            ? uniformKnots(degree, n)
            : quasiUniformKnots(degree, n);
    if (U.length !== n + degree + 1) return null;
    // 무게는 양의 실수(ISO 10303-42) — 0·음수·NaN이면 동차 좌표를 나눌 때 점이 무한·NaN이 된다.
    // 414차: 무게 수 = 조절점 수(rational_b_spline_curve WR1) — 다르면 어느 조절점의 무게인지 알 수 없다(전: 모자란 무게는 1, 넘치는 무게는 버린 추측 곡선)
    if (weights && (weights.length !== n || !weights.every(goodWeight))) return null;
    return new NurbsCurve(degree, U, ctrl, weights);
  }

  /**
   * 513차: 회전 곡면의 쓸린 곡선이 자른 곡선(TRIMMED_CURVE)이면 자른 구간 가운데의 바탕 매개변수(RevolutionSurface.side가 고를 조각).
   * 521차: 주기 곡선을 온 둘레로 자르면(거꾸로 2π → 0 · .F., 바로 0 → 2π · .T.) 점 모임이 자르지 않은 곡선과 같아 가운데(π)가 고를 조각을 정하지 않는다 —
   * 자르지 않은 곡선처럼 undefined(side가 바탕 곡선 시작 바로 다음을 고름). 전에는 원 건너편 조각(법선 반대)을 골라 구 면이 틀려, 반쪽 둘레 mm 입체가
   * 부피 1,206 → 982 · 삼각형 5,674 → 8,974개, 0.001배 · 1,000배 글은 삼각형 21만 개에 넓이 3%가 거꾸로 감겼다(4분의 1 둘레 µm 60만 개)
   */
  sweptMid(surfId: number): number | undefined {
    const id = refId(this.f.get(surfId)?.args[1]);
    const c = this.f.typeOf(id) === 'TRIMMED_CURVE' ? this.curve(id, false) : null;
    if (!(c instanceof TrimmedCurve)) return undefined;
    const P = c.basis.period;
    return P > 0 && Math.abs(c.tb - c.ta) >= P * (1 - 1e-9) ? undefined : (c.ta + c.tb) / 2;
  }

  /**
   * 514차: 곡면 개체의 매개변수 방향이 surface()가 돌려준 곡면과 반대라 법선이 뒤집혔는지 — 면 same_sense는 파일이 적은 곡면의 법선에 대한 것이다.
   * 자른 곡면은 u · v 가운데 하나만 거꾸로면(usense ≠ vsense — 「the direction of the first parameter of the trimmed surface agrees with or opposes」),
   * 쓸린 곡면은 쓸린 곡선이 거꾸로 자른 곡선이면(sense_agreement .F. — 매개변수 s = t2 − t, 바탕과 반대로 감) 뒤집힌다. surface()는 바탕 곡면 · 바탕 곡선을 쓴다.
   * 띄운 곡면 · 경계로 자른 곡면은 바탕의 법선을 잇는다
   */
  reversedSurface(id: number, depth = 0): boolean {
    const e = this.f.get(id);
    if (!e || depth > 8) return false;
    switch (e.type) {
      case 'RECTANGULAR_TRIMMED_SURFACE':
        return (bool(e.args[6], true) !== bool(e.args[7], true)) !== this.reversedSurface(refId(e.args[1]), depth + 1);
      case 'CURVE_BOUNDED_SURFACE':
      case 'OFFSET_SURFACE':
        return this.reversedSurface(refId(e.args[1]), depth + 1);
      case 'SURFACE_OF_REVOLUTION':
      case 'SURFACE_OF_LINEAR_EXTRUSION': {
        // curve(…, true)처럼 자른 곡선 · 곡면 위 곡선을 따라 바탕까지 — 거꾸로 자른 곡선마다 방향이 바뀐다
        let flip = false;
        let c = this.f.get(refId(e.args[1]));
        for (let k = 0; c && (c.type === 'TRIMMED_CURVE' || SURFACE_CURVE_TYPES.has(c.type)) && k < 8; k++) {
          if (c.type === 'TRIMMED_CURVE' && !bool(c.args[4], true)) flip = !flip;
          c = this.f.get(refId(c.args[1]));
        }
        return flip;
      }
      default:
        return false;
    }
  }

  surface(id: number): Surface | null {
    const hit = this.surfs.get(id);
    if (hit !== undefined) return hit;
    this.surfs.set(id, null);
    let s: Surface | null = null;
    try {
      s = this.buildSurface(id);
    } catch {
      s = null;
    }
    this.surfs.set(id, s);
    return s;
  }

  private buildSurface(id: number): Surface | null {
    const e = this.f.get(id);
    if (!e) return null;
    const a = e.args;
    switch (e.type) {
      case 'PLANE': {
        // 383차: 축 방향이 0 길이면(ISO 10303-42 DIRECTION은 크기가 0이 아님 — 그릴 수 없는 값) 생략(`$`)처럼 (0,0,1)로 채우지 않는다 — ±x·±y
        // 평면 면이 「경계 없는 면」으로 빠지고 기운 면은 면 표 법선이 틀렸다. 틀을 못 만들면(null) brep.ts가 그 면의 경계 고리로 평면을 다시 구한다
        const f = this.frame(refId(a[1]));
        return f && !this.zeroAxis(refId(a[1])) ? new PlaneSurface(f) : null;
      }
      // 408차: 원기둥·구·원환 반지름은 0보다 커야 하고(positive_length_measure) 원뿔 밑 반지름은 0 이상이다(0은 꼭짓점 자리 — 맞는 값).
      // 음수를 그대로 쓰면 면이 축 건너편(점 대칭)에 경고 없이 그려졌다 — 읽지 못한 곡면(null)이면 면 쪽이 「곡면 X을(를) 읽지 못함」으로 센다
      case 'CYLINDRICAL_SURFACE': {
        const f = this.frame(refId(a[1]));
        const r = num(a[2]);
        return f && real(r) && r > 0 ? new CylinderSurface(f, r) : null;
      }
      case 'CONICAL_SURFACE': {
        const f = this.frame(refId(a[1]));
        const r = num(a[2]);
        const ang = num(a[3]) * this.angleFactor;
        // 490차: 반각 ≡ ±90°는 tan이 무한이라 꼴 σ = C + (R + v·tan α)(…) + v·z가 없다(평면으로 퇴화) — 곡면을 지어내지 않고 읽지 못한 곡면
        // (경계 고리가 한 평면이면 brep.ts가 그 평면 다각형으로 그림 — 전에는 극한 평면을 원뿔 꼴로 다듬느라 작은 고리 면 하나에 4~36초 · 삼각형
        // 30만). 꼴이 정해진 반각(0 · 음수 · 90° 넘음)은 그대로(413차)
        return f && real(r) && r >= 0 && real(ang) && Math.abs(Math.cos(ang)) > 1e-12 ? new ConeSurface(f, r, ang) : null;
      }
      case 'SPHERICAL_SURFACE': {
        const f = this.frame(refId(a[1]));
        const r = num(a[2]);
        return f && real(r) && r > 0 ? new SphereSurface(f, r) : null;
      }
      case 'TOROIDAL_SURFACE':
      case 'DEGENERATE_TOROIDAL_SURFACE': {
        const f = this.frame(refId(a[1]));
        // select_outer(DEGENERATE만 — 거짓이면 방추형의 안쪽 레몬 쪽, 361차; 읽지 못하면 참 — 68차 사과 쪽)
        const outer = e.type === 'TOROIDAL_SURFACE' || bool(a[4], true);
        const R = num(a[2]);
        const rr = num(a[3]);
        // 528차: 큰 반지름이 음수이고 |R| < r인 TOROIDAL_SURFACE는 방추형 원환의 안쪽 레몬 쪽이다 — 같은 식 σ에 R < 0을 넣으면 관 중심이 축 너머(−R)인
        // 자오선 원의 축 이쪽 활꼴이고(σ(u, v) = 레몬 쪽 매개화(u + π, v + π) — 점 · 법선이 같다), OCCT도 |R|로 읽는다. 실제 파일(경첩 두 파일 7면)의
        // 꼭짓점은 모두 레몬 쪽 위였다. 나머지 0 · 음수(|R| ≥ r인 음수 R, 작은 반지름)는 408차대로 읽지 못한 곡면
        const lemon = e.type === 'TOROIDAL_SURFACE' && real(R) && R < 0 && real(rr) && -R < rr;
        return f && real(R) && (R > 0 || lemon) && real(rr) && rr > 0 ? new TorusSurface(f, Math.abs(R), rr, outer && !lemon) : null;
      }
      case 'SURFACE_OF_REVOLUTION': {
        const c = this.curve(refId(a[1]), true);
        const ax = this.f.get(refId(a[2]));
        if (!c || !ax) return null;
        const o = this.point(refId(ax.args[1]));
        if (!o) return null;
        const d = ax.args[2] instanceof StepRef ? this.direction(refId(ax.args[2])) : ([0, 0, 1] as V3);
        if (!d || len(d) === 0) return null;
        // 599차: 끝없는 선의 길이는 VECTOR에 적은 크기일 뿐이라 허용오차가 되지 못한다 — 크기 198인 선을 돌린 반지름 0.00039(인치 파일의 지름 0.02 mm 핀)를 축 위의 선으로 보아 옆면이 빠졌다
        return new RevolutionSurface(c, o, normalize(d), (c instanceof LineCurve ? Math.min(curveSize(c), 2) : curveSize(c)) * 1e-6 + 1e-12);
      }
      case 'SURFACE_OF_LINEAR_EXTRUSION': {
        const c = this.curve(refId(a[1]), true);
        // 489차: VECTOR 크기 음수는 vector WR1(magnitude ≥ 0) 밖 — 크기 0과 같이 읽지 못한 곡면(전: 방향 × 음수 크기로 법선이 뒤집힌
        // 곡면을 말없이 그렸다). vector()는 그대로(409차 — 모서리 LINE은 꼭짓점 투영이라 상쇄, 자른 LINE은 dimsOk가 셈)
        const ve = this.f.get(refId(a[2]));
        if (ve?.type === 'VECTOR' && num(ve.args[2]) < 0) return null;
        const v = this.vector(refId(a[2]));
        return c && v && len(v) > 0 ? new ExtrusionSurface(c, v) : null;
      }
      case 'OFFSET_SURFACE': {
        const b = this.surface(refId(a[1]));
        // 399차: 띄움 거리를 수로 읽지 못하면(`$`·`*`·글자) 0으로 채우지 않는다 — 경계 모서리와 어긋난 바탕 곡면 자리에
        // 말없이 그려졌다. 곡면 없음이면 면 쪽이 「곡면 OFFSET_SURFACE을(를) 읽지 못함」으로 센다
        const d = num(a[2]);
        // 514차: 바탕 법선이 읽은 곡면과 반대면(reversedSurface) 띄우는 쪽도 반대
        return b && real(d) ? new OffsetSurface(b, this.reversedSurface(refId(a[1])) ? -d : d) : null;
      }
      case 'RECTANGULAR_TRIMMED_SURFACE':
      case 'CURVE_BOUNDED_SURFACE':
        return this.surface(refId(a[1]));
      default:
        break;
    }
    if (nurbsSurfaceLike(e)) {
      const ns = this.nurbsSurface(e);
      // 454차: 조절점을 읽지 못한 곡면('unread')도 여기서는 「지원하지 않는 개체」 그대로(면 쪽 — 와이어 쪽 PCURVE는 unreadSurface로 먼저 거름)
      if (ns instanceof NurbsSurface) {
        let mn = [Infinity, Infinity, Infinity];
        let mx = [-Infinity, -Infinity, -Infinity];
        for (let i = 0; i < ns.nu; i++)
          for (let j = 0; j < ns.nv; j++) {
            const p = ns.ctrl(i, j);
            mn = mn.map((m, k) => Math.min(m, p[k]!));
            mx = mx.map((m, k) => Math.max(m, p[k]!));
          }
        const diag = Math.hypot(mx[0]! - mn[0]!, mx[1]! - mn[1]!, mx[2]! - mn[2]!);
        return new BSplineSurface(ns, Math.max(1e-12, diag * 1e-6));
      }
    }
    return this.miss(e.type);
  }

  /** 454차: 조절점을 읽지 못하면(끊긴 참조·수 아닌 좌표 — 450차 nurbsCurve 꼴) 'unread' */
  private nurbsSurface(e: StepEntity): NurbsSurface | 'unread' | null {
    let du: number;
    let dv: number;
    let ctrlV: StepValue | undefined;
    let um: number[] | null = null;
    let vm: number[] | null = null;
    let uk: number[] | null = null;
    let vk: number[] | null = null;
    let w: number[][] | null = null;
    let kind: 'knots' | 'bezier' | 'uniform' | 'quasi' = 'knots';
    if (e.parts) {
      const b = partOf(e, 'B_SPLINE_SURFACE');
      if (!b) return null;
      du = num(b.args[0]);
      dv = num(b.args[1]);
      ctrlV = b.args[2];
      const wk = partOf(e, 'B_SPLINE_SURFACE_WITH_KNOTS');
      if (wk) {
        um = numList(wk.args[0]);
        vm = numList(wk.args[1]);
        uk = numList(wk.args[2]);
        vk = numList(wk.args[3]);
      } else if (partOf(e, 'BEZIER_SURFACE')) kind = 'bezier';
      else if (partOf(e, 'UNIFORM_SURFACE')) kind = 'uniform';
      else if (partOf(e, 'QUASI_UNIFORM_SURFACE')) kind = 'quasi';
      else return null;
      const r = partOf(e, 'RATIONAL_B_SPLINE_SURFACE');
      if (r) w = list(r.args[0]).map((row) => numList(row));
    } else {
      du = num(e.args[1]);
      dv = num(e.args[2]);
      ctrlV = e.args[3];
      if (e.type === 'B_SPLINE_SURFACE_WITH_KNOTS') {
        um = numList(e.args[8]);
        vm = numList(e.args[9]);
        uk = numList(e.args[10]);
        vk = numList(e.args[11]);
      } else if (e.type === 'BEZIER_SURFACE') kind = 'bezier';
      else if (e.type === 'UNIFORM_SURFACE') kind = 'uniform';
      else if (e.type === 'QUASI_UNIFORM_SURFACE') kind = 'quasi';
      else return null;
    }
    // 읽지 못한 조절점(없거나 좌표가 잘못됨 — 끊긴 파일 등)이 있으면 곡면 전체를 읽지 못한 것으로 본다(원점으로 채우면 곡면이 원점까지 늘어난다)
    let unreadable = false;
    const rows = list(ctrlV).map((row) =>
      refList(row).map((i) => {
        const p = this.point(i);
        if (!p) unreadable = true;
        return p ?? ([0, 0, 0] as V3);
      }),
    );
    if (unreadable) return 'unread';
    const nu = rows.length;
    const nv = rows[0]?.length ?? 0;
    if (nu < 2 || nv < 2 || !(du >= 1 && du <= MAX_DEGREE) || !(dv >= 1 && dv <= MAX_DEGREE) || rows.some((r) => r.length !== nv)) return null;
    // 414차: u·v 조절점 수 ≥ 차수 + 1(constraints_param_b_spline — 곡선과 같은 까닭)
    if (nu < du + 1 || nv < dv + 1) return null;
    const mk = (deg: number, n: number, m: number[] | null, k: number[] | null) =>
      kind === 'knots' ? expandKnots(m!, k!, deg, n) : kind === 'bezier' ? bezierKnots(deg, n) : kind === 'uniform' ? uniformKnots(deg, n) : quasiUniformKnots(deg, n);
    const U = mk(du, nu, um, uk);
    const V = mk(dv, nv, vm, vk);
    if (U.length !== nu + du + 1 || V.length !== nv + dv + 1) return null;
    // 414차: 무게 줄·칸 수 = 조절점 줄·칸 수(rational_b_spline_surface WR1) — 전: 모자란 무게는 1, 넘치는 무게는 버린 추측 곡면을 그렸다
    if (w && (w.length !== nu || w.some((row) => row.length !== nv) || !w.every((row) => row.every(goodWeight)))) return null;
    return new NurbsSurface(du, dv, U, V, rows, w);
  }

  /**
   * 454차: 와이어 쪽 PCURVE의 바탕 곡면이 값을 못 읽은 꼴인지 — 조절점을 읽지 못한 B-스플라인 곡면(자른·곡선 경계·띄운 곡면 안도),
   * 쓸린 곡선이 조절점을 읽지 못한 B-스플라인인 돌출·회전 곡면. 곡면 캐시·셈(miss)을 건드리지 않는다(규격 밖 값은 옛 길 그대로)
   */
  private unreadSurface(id: number, depth = 0): boolean {
    let e = this.f.get(id);
    for (let k = 0; e && SURFACE_WRAPS.has(e.type) && k < 8; k++) e = this.f.get(refId(e.args[1]));
    if (!e) return false;
    if (SWEPT_SURFACES.has(e.type)) {
      // 455차: 쓸린 곡선이 자른 곡선이면 사슬 끝 바탕을 본다(돌출·회전 곡면은 쓸린 곡선을 모서리 쪽으로 읽어 자른 곡선이 바탕을 그대로
      // 돌려준다 — 조절점을 못 읽은 B-스플라인 바탕이 「지원하지 않는 개체 B_SPLINE_CURVE_WITH_KNOTS」로 셌다)
      let c = this.f.get(refId(e.args[1]));
      for (let k = 0; c?.type === 'TRIMMED_CURVE' && k < 8; k++) c = this.f.get(refId(c.args[1]));
      if (c && SURFACE_CURVE_TYPES.has(c.type)) {
        // 456차: 쓸린 곡선이 곡면 위 곡선이면 모서리 쪽 길(3D 곡선 → 곁 형상)대로 — 곁 형상 PCURVE가 없거나(평면 등 곡면 곁 형상은 곡선이
        // 아님 — 453차) 모두 바탕 곡면을 못 읽은 꼴(겹 4까지)이고, 3D 곡선 개체가 없거나 조절점을 못 읽은 B-스플라인(자른 곡선 사슬 끝도)일 때만.
        // 읽을 수 있는 PCURVE가 있으면 곡면을 읽으므로 옛 길 그대로
        if (depth >= 4) return false;
        for (const g of refList(c.args[2])) {
          if (!this.f.typeOf(g).includes('PCURVE')) continue;
          const pc = this.f.get(g);
          if (!pc || !PCURVE_TYPES.has(pc.type) || !this.unreadSurface(refId(pc.args[1]), depth + 1)) return false;
        }
        const c3 = this.f.get(refId(c.args[1]));
        return !c3 || this.unreadChain(c3);
      }
      return this.unreadChain(c);
    }
    return nurbsSurfaceLike(e) && this.nurbsSurface(e) === 'unread';
  }

  /** 456차: 자른 곡선 사슬(모서리 쪽 길은 끝 바탕을 그대로 돌려줌) 끝이 조절점을 읽지 못한 B-스플라인인지 — 셈 · 캐시를 건드리지 않음 */
  private unreadChain(e: StepEntity | undefined): boolean {
    for (let k = 0; e?.type === 'TRIMMED_CURVE' && k < 8; k++) e = this.f.get(refId(e.args[1]));
    return !!e && nurbsLike(e) && this.nurbsCurve(e) === 'unread';
  }
}

/** 유리 B-스플라인 무게로 쓸 수 있는 값(양의 유한 실수) */
function goodWeight(x: number): boolean {
  return x > 0 && x <= MAX_COORD;
}

function curveSize(c: Curve): number {
  const a = Number.isFinite(c.t0) ? c.t0 : -1;
  const b = Number.isFinite(c.t1) ? c.t1 : 1;
  let mn = [Infinity, Infinity, Infinity];
  let mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i <= 8; i++) {
    const p = c.point(a + ((b - a) * i) / 8);
    mn = mn.map((m, k) => Math.min(m, p[k]!));
    mx = mx.map((m, k) => Math.max(m, p[k]!));
  }
  return Math.hypot(mx[0]! - mn[0]!, mx[1]! - mn[1]!, mx[2]! - mn[2]!);
}
