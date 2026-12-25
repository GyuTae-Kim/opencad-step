/**
 * B-rep 질량 속성(순수 계산, DOM 없음): 닫힌 입체의 부피·1차·2차 모멘트를 화면용 삼각형이 아니라 곡면과 모서리 곡선에서 구한다.
 *
 * 발산 정리로 입체 적분을 겉면 적분으로 바꾼다. q = x − c(c는 항목 상자 가운데 — 큰 좌표에서 자릿수를 잃지 않게), n은 바깥 법선:
 *   3V = ∮ q·n dA,  4∫q_i dV = ∮ q_i (q·n) dA,  5∫q_i q_j dV = ∮ q_i q_j (q·n) dA,  그리고 닫힘 확인 ∮ n dA(닫힌 겉면이면 0).
 * 이 13개 값을 "흐름 값(flux)"이라 부른다(FLUX개, 차례는 addFlux).
 *
 * 면마다 곡면 매개변수 (u,v)의 영역 D에서 ∬_D F du dv(F = f(q)·(q·N), N = S_u×S_v)를 구한다. 그린 정리로 경계 적분
 * ∮_∂D G dv(G(u,v) = ∫_{u_ref}^{u} F(s,v) ds)로 바꾼다(Sommariva–Vianello 2009의 매개변수 공간 가우스–그린 적분과 같은 생각).
 * - 안쪽 적분 G: 평면은 F가 u의 3차 다항식이라 3점 가우스로 정확하다. 원기둥·원뿔·구·원환은 S가 (cos u, sin u)의 일차식이고
 *   N도 일차식이라 F가 u의 4차 이하 삼각 다항식이다 — 등간격 9점 값으로 푸리에 계수를 구해 닫힌 식으로 적분한다(정확).
 *   회전 곡면(직선·원·타원·B-스플라인 윤곽)도 S − c와 N이 (cos u, sin u)의 일차식이라 같은 식으로 정확하다(revInner).
 *   원·타원을 민 곡면도 같다(extrInner).
 * - 바깥 적분: 경계 토막이 모서리 곡선이면 곡선 매개변수 t의 8점 가우스로(곡선 위 점을 곡면에 되짚어 (u,v)·dv/dt),
 *   이음선·극선·정의역 끝처럼 매개변수 공간에서 곧은 토막은 (u,v) 직선 위 가우스로. 둘 다 각 π/8 넘는 토막은 나눈다.
 * 경계가 직선·원·타원이고 곡면 위에 있으면 반올림 오차 수준(1e-12 안팎)으로 맞는다. 곡선이 곡면에서 떨어져 있으면(B-스플라인 교선,
 * 꼭짓점이 곡선에서 먼 모서리의 꺾인 선) 떨어진 거리로 부피 어림 오차(bound)를 더한다.
 *
 * B-스플라인 곡면과 B-스플라인 곡선을 민 곡면(SplineFlux)은 매듭 구간마다 (u,v)의 다항식이다(비유리).
 * - 안쪽 적분 G: u 매듭에서 나눈 가우스(F가 u의 5p−1차 → ⌈5p/2⌉점, 정확). u 구간이 많으면 다 덮는 구간 적분의 누적 합을
 *   v 매듭 구간마다 v의 다항식(5q−1차)으로 체비쇼프 마디에 미리 구해 두고 무게중심 보간으로 쓴다(반올림 빼고 정확)
 * - 매개변수 공간 직선 토막: u·v 매듭을 지나는 곳에서 나눈 ⌈(5p+5q)/2⌉점 가우스(정확)
 * - 모서리 곡선 토막: 곡선 매듭(과 곡면 매듭을 둘까지 지나면 그 자리 — 할선법)에서 나눠 7–15점 가우스–크론로드, 둘이 어긋나면 반으로
 *   (곡선 t와 곡면 (u,v)의 대응이 거의 특이해도 맞게). 남은 차이와 곡선이 곡면에서 떨어진 거리를 어림 오차에 더한다.
 *   곡선 위 점은 토막 끝 (u,v) 사이 짐작에서 가우스–뉴턴으로 곧장 되짚는다(nearUV — 곡면에서 projTol보다 멀 때만 곡면의 되짚기·격자 짐작도)
 * - 유리(가중치) 곡면은 F가 유리 함수라 점을 더 쓰고, 점이 적은 규칙과의 차이를 어림 오차에 더한다
 */
import { BSplineCurve, CircleCurve, CompositeCurve, EllipseCurve, LineCurve, SurfaceMappedCurve, TrimmedCurve } from './curves';
import { hypot3, type V3 } from './math';
import { Basis } from './nurbs';
import { BSplineSurface, ConeSurface, CylinderSurface, ExtrusionSurface, PlaneSurface, RevolutionSurface, SphereSurface, type Surface, TorusSurface } from './surfaces';
import type { Polygon, UV } from './tessellate';

/** 흐름 값 개수: [3V, 4Mx, 4My, 4Mz, 5Sxx, 5Syy, 5Szz, 5Sxy, 5Syz, 5Szx, ∮Nx, ∮Ny, ∮Nz] */
export const FLUX = 13;

/**
 * 항목(입체) 질량 속성 칸 개수(면 표 props): [V, Mx, My, Mz, Sxx, Syy, Szz, Sxy, Syz, Szx, cx, cy, cz, bound, how]
 * — 모멘트는 기준점 c(항목 좌표) 기준, bound는 부피 어림 오차(같은 단위³, 0이면 반올림 수준), how는 PROPS_* 값
 */
export const PROPS_LEN = 15;
/** props[14]: 화면용 삼각형으로 구했다(B-rep 적분을 못 했거나 삼각형과 크게 어긋나 버렸다) */
export const PROPS_TRIANGLES = 0;
/** props[14]: B-rep 곡면·모서리 곡선 적분 */
export const PROPS_BREP = 1;
/** props[14]: 시간 한도를 넘어 삼각형으로 구했다 */
export const PROPS_TIMEOUT = 2;

const G3: readonly (readonly [number, number])[] = [
  [-0.7745966692414834, 0.5555555555555556],
  [0, 0.8888888888888888],
  [0.7745966692414834, 0.5555555555555556],
];
const G8: readonly (readonly [number, number])[] = [
  [-0.9602898564975363, 0.1012285362903763],
  [-0.7966664774136267, 0.2223810344533745],
  [-0.525532409916329, 0.3137066458778873],
  [-0.1834346424956498, 0.362683783378362],
  [0.1834346424956498, 0.362683783378362],
  [0.525532409916329, 0.3137066458778873],
  [0.7966664774136267, 0.2223810344533745],
  [0.9602898564975363, 0.1012285362903763],
];
/** 토막을 나누는 각(라디안) */
const STEP_ANGLE = Math.PI / 8;
/**
 * 주기 곡면·곡선의 매듭을 주기만큼 옮겨 찾을 때 옮김 수 상한(복합 곡선은 토막 수 × 이것). 실제 경계는 한두 주기 안이다.
 * 깨진 파일의 터무니없는 매개변수에서 옮김 고리가 끝나지 않아(2^53을 넘으면 1 더하기도 그대로) 적분 워커가 멈추지 않게 한다
 */
const MAX_SHIFTS = 1024;
/** 삼각 다항식 안쪽 적분 표본 수(4차까지 정확) */
const NF = 9;
const SJ = Array.from({ length: NF }, (_, j) => (2 * Math.PI * j) / NF);
const CJ = SJ.map(Math.cos);
const SNJ = SJ.map(Math.sin);

/** out[0..12] += w · 피적분 값(q, N) */
export function addFlux(out: Float64Array, w: number, qx: number, qy: number, qz: number, nx: number, ny: number, nz: number): void {
  const qn = (qx * nx + qy * ny + qz * nz) * w;
  out[0]! += qn;
  out[1]! += qx * qn;
  out[2]! += qy * qn;
  out[3]! += qz * qn;
  out[4]! += qx * qx * qn;
  out[5]! += qy * qy * qn;
  out[6]! += qz * qz * qn;
  out[7]! += qx * qy * qn;
  out[8]! += qy * qz * qn;
  out[9]! += qz * qx * qn;
  out[10]! += nx * w;
  out[11]! += ny * w;
  out[12]! += nz * w;
}

/**
 * 삼각형 하나의 흐름 값(평평한 삼각형 — 정확): c를 꼭짓점으로 한 사면체로 3V·4M·5S를 더한다(N은 넓이 벡터).
 * 점은 c를 뺀 값
 */
export function addTriangleFlux(out: Float64Array, ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number, sign = 1): void {
  const v6 = (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) * sign;
  const sx = ax + bx + cx;
  const sy = ay + by + cy;
  const sz = az + bz + cz;
  // 3V = 3·v6/6, 4∫q = 4·(v6/6)·s/4, 5∫q qᵀ = 5·(v6/6)/20·(Σ p pᵀ + s sᵀ)
  out[0]! += v6 / 2;
  out[1]! += (v6 / 6) * sx;
  out[2]! += (v6 / 6) * sy;
  out[3]! += (v6 / 6) * sz;
  const k = v6 / 24;
  out[4]! += k * (ax * ax + bx * bx + cx * cx + sx * sx);
  out[5]! += k * (ay * ay + by * by + cy * cy + sy * sy);
  out[6]! += k * (az * az + bz * bz + cz * cz + sz * sz);
  out[7]! += k * (ax * ay + bx * by + cx * cy + sx * sy);
  out[8]! += k * (ay * az + by * bz + cy * cz + sy * sz);
  out[9]! += k * (az * ax + bz * bx + cz * cx + sz * sx);
  const ux = bx - ax, uy = by - ay, uz = bz - az;
  const wx = cx - ax, wy = cy - ay, wz = cz - az;
  out[10]! += ((uy * wz - uz * wy) / 2) * sign;
  out[11]! += ((uz * wx - ux * wz) / 2) * sign;
  out[12]! += ((ux * wy - uy * wx) / 2) * sign;
}

/** 삼각형 묶음(xyz 배열·번호)의 흐름 값을 out에 더한다(점에서 c를 빼고) */
export function trianglesFlux(out: Float64Array, P: ArrayLike<number>, I: ArrayLike<number>, t0: number, t1: number, c: V3, sign = 1): void {
  for (let t = t0; t < t1; t++) {
    const a = I[t * 3]! * 3;
    const b = I[t * 3 + 1]! * 3;
    const d = I[t * 3 + 2]! * 3;
    addTriangleFlux(out, P[a]! - c[0], P[a + 1]! - c[1], P[a + 2]! - c[2], P[b]! - c[0], P[b + 1]! - c[1], P[b + 2]! - c[2], P[d]! - c[0], P[d + 1]! - c[1], P[d + 2]! - c[2], sign);
  }
}

/** 경계 곡선(모서리 곡선 또는 두 점 사이 직선) */
export interface BoundaryCurve {
  point(t: number): V3;
  d1(t: number): V3;
  /** 점과 1차 도함수를 함께(curves.ts Curve — 따로 구한 값과 같다) */
  pointD1?(t: number): [V3, V3];
  /** 그 둘을 out[0…5]에 */
  into?(t: number, out: Float64Array): void;
}

/** 경계 곡선의 점과 1차 도함수(곡선이 한 번에 구하면 그것으로) */
function pointD1(c: BoundaryCurve, t: number): [V3, V3] {
  return c.pointD1 ? c.pointD1(t) : [c.point(t), c.d1(t)];
}
/** 위의 점과 1차 도함수를 out[0…5]에 */
function curveInto(c: BoundaryCurve, t: number, out: Float64Array): void {
  if (c.into) return c.into(t, out);
  const [p, d] = pointD1(c, t);
  for (let k = 0; k < 3; k++) {
    out[k] = p[k]!;
    out[k + 3] = d[k]!;
  }
}

/** 경계 토막: 곡선 구간 t0 → t1(링을 도는 방향). linear면 3D 직선 */
export interface Seg {
  c: BoundaryCurve;
  t0: number;
  t1: number;
  linear: boolean;
  /** 토막의 시작·끝 다각형 점이 모서리 끝(꼭짓점)이다 — 곡선이 꼭짓점을 비껴 지나면 그 사이를 메운다(addCorner) */
  v0?: boolean;
  v1?: boolean;
}

/** 두 점 사이 직선(t 0 → 1) */
export function lineCurve(a: V3, b: V3): BoundaryCurve {
  const d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  return { point: (t) => [a[0] + d[0] * t, a[1] + d[1] * t, a[2] + d[2] * t], d1: () => d };
}

/**
 * 곡면 적분하는 곡면: 평면·원기둥·원뿔·구·원환, 직선·원·타원·B-스플라인 윤곽의 회전 곡면, B-스플라인 곡면,
 * 원·타원·B-스플라인 곡선을 민 곡면(곧은 선을 민 평면은 삼각형 그대로가 정확해 뺀다)
 */
export function integrableSurface(s: Surface): boolean {
  if (s instanceof RevolutionSurface) {
    const c = s.c;
    return c instanceof LineCurve || c instanceof CircleCurve || c instanceof EllipseCurve || c instanceof BSplineCurve;
  }
  if (s instanceof BSplineSurface) return s.ns.nu > s.ns.bu.p && s.ns.nv > s.ns.bv.p;
  if (s instanceof ExtrusionSurface) return !s.planar && (s.c instanceof CircleCurve || s.c instanceof EllipseCurve || (s.c instanceof BSplineCurve && s.c.nc.basis.n >= s.c.nc.basis.p));
  return s instanceof PlaneSurface || s instanceof CylinderSurface || s instanceof ConeSurface || s instanceof SphereSurface || s instanceof TorusSurface;
}

/** 매듭으로 나눈 조각 다항식 곡면(B-스플라인 곡면, B-스플라인 곡선을 민 곡면) — 경계 토막을 매듭에서 나눠 적분한다 */
export function splineSurface(s: Surface): boolean {
  return s instanceof BSplineSurface || (s instanceof ExtrusionSurface && s.c instanceof BSplineCurve);
}

/** 곡면 계산기: 안쪽 적분 G(u,v)를 out에 w배로 더한다 */
interface Inner {
  readonly plane: boolean;
  /** v가 각(구·원환, 원·타원 윤곽의 회전 곡면)인지 */
  readonly angularV: boolean;
  /** 매개변수 공간 직선 토막을 나눌 v 값(회전 곡면 B-스플라인 윤곽의 매듭 — 구간마다 다항식이라 가우스가 정확), 없으면 빈 배열 */
  readonly vBreaks: readonly number[];
  add(out: Float64Array, w: number, u: number, v: number): void;
}

/** 평면 S = o + uX + vY: F는 u의 3차 다항식 → 3점 가우스 */
function planeInner(s: PlaneSurface, c: V3, uref: number): Inner {
  const { o, x: X, y: Y } = s.f;
  const nx = X[1] * Y[2] - X[2] * Y[1];
  const ny = X[2] * Y[0] - X[0] * Y[2];
  const nz = X[0] * Y[1] - X[1] * Y[0];
  const ox = o[0] - c[0], oy = o[1] - c[1], oz = o[2] - c[2];
  return {
    plane: true,
    angularV: false,
    vBreaks: [],
    add(out, w, u, v) {
      const h = (u - uref) / 2;
      if (h === 0) return;
      const m = (u + uref) / 2;
      for (const [x, gw] of G3) {
        const s0 = m + h * x;
        addFlux(out, w * gw * h, ox + X[0] * s0 + Y[0] * v, oy + X[1] * s0 + Y[1] * v, oz + X[2] * s0 + Y[2] * v, nx, ny, nz);
      }
    },
  };
}

/**
 * 회전 곡면 S = o + ρ(v)(cos u X + sin u Y) + ζ(v) Z: F는 u의 4차 이하 삼각 다항식 →
 * G(u,v) = Σ_j W_j(u)·F(s_j, v), W_j(u) = (u − u_ref)/9 + (2/9) Σ_{m=1..4} [sin m(u − s_j) − sin m(u_ref − s_j)]/m (s_j = 2πj/9 — 정확)
 */
function rotInner(s: CylinderSurface | ConeSurface | SphereSurface | TorusSurface, c: V3, uref: number): Inner {
  const { o, x: X, y: Y, z: Z } = s.f;
  const ox = o[0] - c[0], oy = o[1] - c[1], oz = o[2] - c[2];
  // ρ, ρ', ζ, ζ'
  let profile: (v: number) => [number, number, number, number];
  if (s instanceof CylinderSurface) profile = (v) => [s.r, 0, v, 1];
  else if (s instanceof ConeSurface) profile = (v) => [s.r + v * s.t, s.t, v, 1];
  else if (s instanceof SphereSurface) profile = (v) => [s.r * Math.cos(v), -s.r * Math.sin(v), s.r * Math.sin(v), s.r * Math.cos(v)];
  // 원환: 레몬 쪽(361차)은 v를 거꾸로 센 매개화라 높이가 −r·sin v(TorusSurface.zs)
  else profile = (v) => [s.R + s.r * Math.cos(v), -s.r * Math.sin(v), s.zs * s.r * Math.sin(v), s.zs * s.r * Math.cos(v)];
  const angularV = s instanceof SphereSurface || s instanceof TorusSurface;
  const W = new Float64Array(NF);
  // 표본 방향(반지름 r_j·접선 t_j)과 u_ref 쪽 몫은 면마다 한 번
  const R = new Float64Array(NF * 3);
  const T = new Float64Array(NF * 3);
  for (let j = 0; j < NF; j++) {
    const cj = CJ[j]!;
    const sj = SNJ[j]!;
    for (let k = 0; k < 3; k++) {
      R[j * 3 + k] = X[k]! * cj + Y[k]! * sj;
      T[j * 3 + k] = Y[k]! * cj - X[k]! * sj;
    }
  }
  const REF = fourierRef(uref);
  return {
    plane: false,
    angularV,
    vBreaks: [],
    add(out, w, u, v) {
      fourierWeights(W, u, uref, REF);
      const [rho, drho, zeta, dzeta] = profile(v);
      for (let j = 0; j < NF; j++) {
        const rx = R[j * 3]!, ry = R[j * 3 + 1]!, rz = R[j * 3 + 2]!;
        const tx = T[j * 3]!, ty = T[j * 3 + 1]!, tz = T[j * 3 + 2]!;
        // S_u = ρ·t, S_v = ρ'·r + ζ'·Z
        const ux = rho * tx, uy = rho * ty, uz = rho * tz;
        const vx = drho * rx + dzeta * Z[0], vy = drho * ry + dzeta * Z[1], vz = drho * rz + dzeta * Z[2];
        addFlux(out, w * W[j]!, ox + rho * rx + zeta * Z[0], oy + rho * ry + zeta * Z[1], oz + rho * rz + zeta * Z[2], uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
      }
    },
  };
}

/**
 * 곡선을 축 둘레로 돌린 곡면 S = a0 + R_u q(v)(q = c(v) − a0, R_u는 축 ax 둘레 u 회전): S_u = R_u(ax × q), S_v = R_u q'이라
 * N = R_u((ax × q) × q')와 S − c는 (cos u, sin u)의 일차식이고 F는 u의 3차 이하 삼각 다항식이다 — rotInner와 같은 9점 몫으로 정확
 * (윤곽 곡선이 축과 한 평면에 있지 않아도 된다). v 쪽: 원·타원 윤곽은 각(π/8 토막), B-스플라인 윤곽은 매듭 구간마다 다항식이라
 * 매개변수 공간 직선 토막을 매듭에서 나눈다(3차 윤곽이면 F가 v의 14차 이하 — 8점 가우스로 정확)
 */
function revInner(s: RevolutionSurface, c: V3, uref: number): Inner {
  const { a0, ax } = s;
  const prof = s.c;
  const dx = a0[0] - c[0], dy = a0[1] - c[1], dz = a0[2] - c[2];
  const ax0 = ax[0], ax1 = ax[1], ax2 = ax[2];
  const W = new Float64Array(NF);
  const REF = fourierRef(uref);
  return {
    plane: false,
    angularV: prof instanceof CircleCurve || prof instanceof EllipseCurve,
    vBreaks: prof instanceof BSplineCurve ? prof.bp : [],
    add(out, w, u, v) {
      fourierWeights(W, u, uref, REF);
      // q = h·ax + e(축에 수직), f = ax × e: R_s q = h·ax + cos s·e + sin s·f, R_s(ax × q) = cos s·f − sin s·e
      const P = prof.point(v);
      const D = prof.d1(v);
      const qx = P[0] - a0[0], qy = P[1] - a0[1], qz = P[2] - a0[2];
      const h = qx * ax0 + qy * ax1 + qz * ax2;
      const ex = qx - h * ax0, ey = qy - h * ax1, ez = qz - h * ax2;
      const fx = ax1 * ez - ax2 * ey, fy = ax2 * ex - ax0 * ez, fz = ax0 * ey - ax1 * ex;
      const hd = D[0] * ax0 + D[1] * ax1 + D[2] * ax2;
      const edx = D[0] - hd * ax0, edy = D[1] - hd * ax1, edz = D[2] - hd * ax2;
      const fdx = ax1 * edz - ax2 * edy, fdy = ax2 * edx - ax0 * edz, fdz = ax0 * edy - ax1 * edx;
      for (let j = 0; j < NF; j++) {
        const cs = CJ[j]!;
        const sn = SNJ[j]!;
        const ux = cs * fx - sn * ex, uy = cs * fy - sn * ey, uz = cs * fz - sn * ez;
        const vx = hd * ax0 + cs * edx + sn * fdx, vy = hd * ax1 + cs * edy + sn * fdy, vz = hd * ax2 + cs * edz + sn * fdz;
        addFlux(
          out,
          w * W[j]!,
          dx + h * ax0 + cs * ex + sn * fx,
          dy + h * ax1 + cs * ey + sn * fy,
          dz + h * ax2 + cs * ez + sn * fz,
          uy * vz - uz * vy,
          uz * vx - ux * vz,
          ux * vy - uy * vx,
        );
      }
    },
  };
}

/**
 * 원·타원을 민 곡면 S = o + a cos u X + b sin u Y + v d: S − c와 N = S_u × d가 (cos u, sin u)의 일차식이라
 * F는 u의 4차 이하 삼각 다항식 — rotInner와 같은 9점 몫으로 정확(민 방향이 곡선 평면에 비스듬해도 된다)
 */
function extrInner(s: ExtrusionSurface, c: V3, uref: number): Inner {
  const cv = s.c as CircleCurve | EllipseCurve;
  const { o, x: X, y: Y } = cv.f;
  const a = cv instanceof CircleCurve ? cv.r : cv.a;
  const b = cv instanceof CircleCurve ? cv.r : cv.b;
  const d = s.d;
  const ox = o[0] - c[0], oy = o[1] - c[1], oz = o[2] - c[2];
  const W = new Float64Array(NF);
  const REF = fourierRef(uref);
  return {
    plane: false,
    angularV: false,
    vBreaks: [],
    add(out, w, u, v) {
      fourierWeights(W, u, uref, REF);
      const px = ox + v * d[0], py = oy + v * d[1], pz = oz + v * d[2];
      for (let j = 0; j < NF; j++) {
        const cs = CJ[j]!;
        const sn = SNJ[j]!;
        const ux = b * cs * Y[0] - a * sn * X[0], uy = b * cs * Y[1] - a * sn * X[1], uz = b * cs * Y[2] - a * sn * X[2];
        addFlux(out, w * W[j]!, px + a * cs * X[0] + b * sn * Y[0], py + a * cs * X[1] + b * sn * Y[1], pz + a * cs * X[2] + b * sn * Y[2], uy * d[2] - uz * d[1], uz * d[0] - ux * d[2], ux * d[1] - uy * d[0]);
      }
    },
  };
}

/** u_ref 쪽 몫 Σ_m sin m(u_ref − s_j)/m(면마다 한 번) */
function fourierRef(uref: number): Float64Array {
  const REF = new Float64Array(NF);
  for (let j = 0; j < NF; j++) REF[j] = sinSeries(Math.sin(uref - SJ[j]!), Math.cos(uref - SJ[j]!));
  return REF;
}

/** W_j(u) = (u − u_ref)/9 + (2/9) Σ_{m=1..4} [sin m(u − s_j) − sin m(u_ref − s_j)]/m → W */
function fourierWeights(W: Float64Array, u: number, uref: number, REF: Float64Array): void {
  const du = u - uref;
  const su = Math.sin(u);
  const cu = Math.cos(u);
  for (let j = 0; j < NF; j++) {
    // x = u − s_j: sin x·cos x를 덧셈 정리로(삼각 함수 호출을 줄인다)
    const sx = su * CJ[j]! - cu * SNJ[j]!;
    const cx = cu * CJ[j]! + su * SNJ[j]!;
    W[j] = du / NF + (2 / NF) * (sinSeries(sx, cx) - REF[j]!);
  }
}

/** Σ_{m=1..4} sin(m x)/m (sin x·cos x에서 배각 공식으로) */
function sinSeries(s1: number, c1: number): number {
  const s2 = 2 * s1 * c1;
  const c2 = c1 * c1 - s1 * s1;
  const s3 = s2 * c1 + c2 * s1;
  const s4 = 2 * s2 * c2;
  return s1 + s2 / 2 + s3 / 3 + s4 / 4;
}

function wrapNear(x: number, ref: number, P: number): number {
  return P > 0 ? x + Math.round((ref - x) / P) * P : x;
}

/**
 * 모서리 곡선이 곡면에서 떨어진 곳의 부피 어림 오차(곡선 길이당, 떨어진 거리 d에 곱할 몫 π·d²): 두 이웃 면은 각자 곡선을 곡면에 되짚은
 * 자리에서 띠로 곡선까지 이어 겉면을 닫는다. 곡선과 두 곡면 사이 거리를 반지름으로 한 관(허용 오차 관) 안에서는 경계가 어디로 지나도
 * 같은 모형이라, 그 관의 단면 넓이 π·d²(면마다 제 거리로 — 둘을 더하면 큰 쪽 관보다 크다)를 곡선 길이로 적분해 어림 오차로 한다
 */
const TUBE = Math.PI;

/**
 * 곡선 위 점 t를 곡면에 되짚은 값. 586차: 점마다 새로 만들지 않고 하나(FOOT)를 고쳐 쓴다 — 곡선 토막 하나에서 수십 번 되짚어 그때마다
 * 만들던 작은 배열이 적분 시간의 큰 몫이었다. 다음 되짚기 전에 다 쓴다(두 값을 함께 드는 자리는 없다)
 */
interface Foot {
  /** 곡선 점[0…2]과 도함수[3…5] */
  X: Float64Array;
  u: number;
  v: number;
  /** 곡면 점[0…2]과 편도함수 ∂u[3…5] · ∂v[6…8] */
  S: Float64Array;
  dudt: number;
  dvdt: number;
  /** 곡선 점과 곡면 점 사이 거리 */
  dev: number;
  /** 곡선이 곡면에서 떨어진 점이고 되짚기 사상의 정확한 도함수를 구했다 — 띠(addStrip)로 겉면을 닫는다 */
  off: boolean;
}

/** 되짚기의 셈 칸: 곡면의 값 둘(번갈아 씀), 2차 편도함수까지의 값 */
let NOW = new Float64Array(9);
let NEXT = new Float64Array(9);
const DEEP = new Float64Array(18);
const FOOT: Foot = { X: new Float64Array(6), u: 0, v: 0, S: NOW, dudt: 0, dvdt: 0, dev: 0, off: false };

/** footOf 할 일: 되짚은 그대로(RAW), 곡선이 곡면에서 떨어졌으면 가장 가까운 점으로 다듬은 (u,v)까지(POS), 그 점에서 되짚기 사상의 도함수까지(EXACT) */
const RAW = 0;
const POS = 1;
const EXACT = 2;

/**
 * 곡선 점 X(도함수 D — 둘 다 FOOT.X)를 되짚은 (u,v)에서 곡면 점·dv/dt. D9는 그 자리의 [S, S_u, S_v].
 * 곡선이 곡면 위면 최소 제곱 [S_u S_v](u′, v′) ≈ D가 곧 도함수다.
 * 곡선이 곡면에서 tinyDev보다 떨어져 있으면(mode ≥ POS) 되짚은 점을 뉴턴법(2차 편도함수)으로 가장 가까운 점까지 다듬고 — 가우스–뉴턴
 * 되짚기는 정의역 끝에 걸리면 덜 맞아 t를 따라 들쭉날쭉하다 — (mode = EXACT) 가장 가까운 점 조건 r·S_u = r·S_v = 0(r = X − S)을
 * t로 미분한 [S_u·S_u − r·S_uu, S_u·S_v − r·S_uv; S_u·S_v − r·S_uv, S_v·S_v − r·S_vv](u′, v′) = (D·S_u, D·S_v)를 푼다(off) —
 * 최소 제곱 값은 이 사상의 도함수가 아니라서, 그래야 ∮G dv가 되짚은 곡선(면 조각의 실제 경계) 위 선적분이 된다.
 * 정의역 끝에 걸린 매개변수는 고정이다(그 방향 도함수 0). 다듬기가 안 되거나 야코비안이 특이하면 off = false(되짚은 그대로와 최소 제곱 값 —
 * 부르는 쪽이 떨어진 거리로 1차 어림 오차를 더한다)
 */
function footOf(s: Surface, u: number, v: number, tinyDev: number, mode: number, D9: Float64Array): Foot {
  const f = FOOT;
  const X = f.X;
  const x = X[0]!, y = X[1]!, z = X[2]!, dx = X[3]!, dy = X[4]!, dz = X[5]!;
  const ux = D9[3]!, uy = D9[4]!, uz = D9[5]!, vx = D9[6]!, vy = D9[7]!, vz = D9[8]!;
  const A = ux * ux + uy * uy + uz * uz;
  const B = ux * vx + uy * vy + uz * vz;
  const C = vx * vx + vy * vy + vz * vz;
  const ru = ux * dx + uy * dy + uz * dz;
  const rv = vx * dx + vy * dy + vz * dz;
  const det = A * C - B * B;
  const dev = hypot3(x - D9[0]!, y - D9[1]!, z - D9[2]!);
  f.u = u;
  f.v = v;
  f.S = D9;
  f.dudt = 0;
  f.dvdt = det > 1e-12 * A * C && det > 0 ? (A * rv - B * ru) / det : C > 0 ? rv / C : 0;
  f.dev = dev;
  f.off = false;
  if (mode === RAW || !(dev > tinyDev) || !polishFoot(s, u, v, dev, tinyDev)) return f;
  const d = DEEP;
  const rx = x - d[0]!, ry = y - d[1]!, rz = z - d[2]!;
  const sux = d[3]!, suy = d[4]!, suz = d[5]!, svx = d[6]!, svy = d[7]!, svz = d[8]!;
  let dudt = 0;
  let dvdt = 0;
  if (mode === EXACT) {
    const A2 = sux * sux + suy * suy + suz * suz;
    const C2 = svx * svx + svy * svy + svz * svz;
    const a = A2 - (rx * d[9]! + ry * d[10]! + rz * d[11]!);
    const b = sux * svx + suy * svy + suz * svz - (rx * d[12]! + ry * d[13]! + rz * d[14]!);
    const cc = C2 - (rx * d[15]! + ry * d[16]! + rz * d[17]!);
    const pu = sux * dx + suy * dy + suz * dz;
    const pv = svx * dx + svy * dy + svz * dz;
    const { cu, cv } = POLISHED;
    if (cu && cv) f.off = true;
    else if (cu || cv) {
      const k = cu ? cc : a;
      if (k > 1e-12 * (cu ? C2 : A2) && Number.isFinite(k)) {
        dudt = cu ? 0 : pu / k;
        dvdt = cu ? pv / k : 0;
        f.off = true;
      }
    } else {
      const dj = a * cc - b * b;
      if (dj > 1e-12 * Math.abs(a * cc) && dj > 0 && Number.isFinite(dj)) {
        dudt = (cc * pu - b * pv) / dj;
        dvdt = (a * pv - b * pu) / dj;
        f.off = true;
      }
    }
    if (!f.off) return f;
  }
  f.u = POLISHED.u;
  f.v = POLISHED.v;
  f.S = d;
  f.dudt = dudt;
  f.dvdt = dvdt;
  f.dev = hypot3(rx, ry, rz);
  return f;
}

/** polishFoot의 답: 다듬은 (u,v)와 정의역 끝에 고정한 방향. 그 점의 2차 편도함수까지는 DEEP에 */
const POLISHED = { u: 0, v: 0, cu: false, cv: false };

/**
 * 점 X(FOOT.X)에 가장 가까운 곡면 점을 (u,v)에서 뉴턴법으로 다듬는다(거리 제곱의 기울기 −(r·S_u, r·S_v), 헤세 행렬 [S_u·S_u − r·S_uu, …]).
 * 주기가 아닌 매개변수가 정의역 끝이면 고정하고 다른 쪽만. 거리 dev의 1e-10까지(반올림 여유) 맞으면 그 점을 POLISHED에, [S, S_u, S_v, S_uu, S_uv, S_vv]를
 * DEEP에 두고 true, 여섯 번 안에 안 되면 false
 */
function polishFoot(s: Surface, u: number, v: number, dev: number, tinyDev: number): boolean {
  const fixU = !(s.periodU > 0);
  const fixV = !(s.periodV > 0);
  let cu = fixU && (u <= s.u0 || u >= s.u1);
  let cv = fixV && (v <= s.v0 || v >= s.v1);
  const tol = 1e-10 * dev + 1e-3 * tinyDev;
  const X = FOOT.X;
  const x = X[0]!, y = X[1]!, z = X[2]!;
  const d = DEEP;
  for (let it = 0; it < 6; it++) {
    s.into2(u, v, d);
    const rx = x - d[0]!, ry = y - d[1]!, rz = z - d[2]!;
    const ux = d[3]!, uy = d[4]!, uz = d[5]!, vx = d[6]!, vy = d[7]!, vz = d[8]!;
    const gu = rx * ux + ry * uy + rz * uz;
    const gv = rx * vx + ry * vy + rz * vz;
    const A = ux * ux + uy * uy + uz * uz;
    const C = vx * vx + vy * vy + vz * vz;
    if ((cu || Math.abs(gu) <= tol * Math.sqrt(A)) && (cv || Math.abs(gv) <= tol * Math.sqrt(C))) {
      POLISHED.u = u;
      POLISHED.v = v;
      POLISHED.cu = cu;
      POLISHED.cv = cv;
      return true;
    }
    const a = A - (rx * d[9]! + ry * d[10]! + rz * d[11]!);
    const b = ux * vx + uy * vy + uz * vz - (rx * d[12]! + ry * d[13]! + rz * d[14]!);
    const cc = C - (rx * d[15]! + ry * d[16]! + rz * d[17]!);
    let du = 0;
    let dv = 0;
    if (cu) dv = gv / cc;
    else if (cv) du = gu / a;
    else {
      const dj = a * cc - b * b;
      if (!(dj > 0)) return false;
      du = (cc * gu - b * gv) / dj;
      dv = (a * gv - b * gu) / dj;
    }
    if (!Number.isFinite(du) || !Number.isFinite(dv)) return false;
    // 극점 곁에서는 헤세 행렬이 거의 0이라 한 걸음에 수십만 바퀴를 건너뛰었다 — 그 u까지의 안쪽 적분이 바퀴 수만큼 돌아 끝나지 않는다(586차)
    if ((!fixU && Math.abs(du) > s.periodU / 2) || (!fixV && Math.abs(dv) > s.periodV / 2)) return false;
    u += du;
    v += dv;
    if (fixU && (u <= s.u0 || u >= s.u1)) {
      u = Math.min(Math.max(u, s.u0), s.u1);
      cu = true;
    }
    if (fixV && (v <= s.v0 || v >= s.v1)) {
      v = Math.min(Math.max(v, s.v0), s.v1);
      cv = true;
    }
  }
  return false;
}

/** nearUV의 답: 되짚은 (u,v). 그 점의 [S, S_u, S_v]는 NOW에 */
const NEAR = { u: 0, v: 0 };

/**
 * 곡선 위 점 X(FOOT.X)를 짐작 (u, v)에서 곡면에 되짚고 거리를 돌려준다(조각 다항식 곡면 적분 — 곡선을 따라 촘촘히 되짚어 짐작이 가깝다).
 * Surface.refineUV와 같은 가우스–뉴턴 걸음(정의역 절반 한도, 주기가 아닌 매개변수는 정의역 안으로, 거리가 줄지 않으면 반씩 여덟 번까지)과
 * 같은 멈춤(걸음이 매개변수 크기의 1e-15배 아래)이지만, 걸음 크기를 새 점을 구하기 전에 보고, 곡면 위 걸음이 tinyDev보다 짧은데 거리가
 * 줄지 않으면(반올림 수준 — 그 자리가 이미 가장 가까운 점) 반씩 줄여 다시 구하지 않고 멈춘다. 마지막 점의 [S, S_u, S_v]를 NOW에 남긴다
 * (footOf가 같은 점을 다시 구하지 않게)
 */
function nearUV(s: Surface, u: number, v: number, tinyDev: number): number {
  const X = FOOT.X;
  const x = X[0]!, y = X[1]!, z = X[2]!;
  const { u0, u1, v0, v1 } = s;
  const pu = s.periodU > 0;
  const pv = s.periodV > 0;
  const lu = Number.isFinite(u1 - u0) ? (u1 - u0) / 2 : Infinity;
  const lv = Number.isFinite(v1 - v0) ? (v1 - v0) / 2 : Infinity;
  if (!pu) u = Math.min(Math.max(u, u0), u1);
  if (!pv) v = Math.min(Math.max(v, v0), v1);
  let d = NOW;
  let e = NEXT;
  s.into(u, v, d);
  let d2 = away2(d, x, y, z);
  for (let it = 0; it < 40; it++) {
    const rx = x - d[0]!, ry = y - d[1]!, rz = z - d[2]!;
    const ux = d[3]!, uy = d[4]!, uz = d[5]!, vx = d[6]!, vy = d[7]!, vz = d[8]!;
    const a = ux * ux + uy * uy + uz * uz;
    const b = ux * vx + uy * vy + uz * vz;
    const c = vx * vx + vy * vy + vz * vz;
    const ru = ux * rx + uy * ry + uz * rz;
    const rv = vx * rx + vy * ry + vz * rz;
    const det = a * c - b * b;
    let du: number;
    let dv: number;
    if (det > 1e-14 * a * c && det > 1e-300) {
      du = (c * ru - b * rv) / det;
      dv = (a * rv - b * ru) / det;
    } else {
      du = a > 1e-300 ? ru / a : 0;
      dv = c > 1e-300 ? rv / c : 0;
    }
    if (Math.abs(du) > lu) du = Math.sign(du) * lu;
    if (Math.abs(dv) > lv) dv = Math.sign(dv) * lv;
    let nu = pu ? u + du : Math.min(Math.max(u + du, u0), u1);
    let nv = pv ? v + dv : Math.min(Math.max(v + dv, v0), v1);
    if (Math.abs(nu - u) + Math.abs(nv - v) < 1e-15 * (1 + Math.abs(u) + Math.abs(v))) break;
    const mu = nu - u, mv = nv - v;
    const tiny = within(ux * mu + vx * mv, uy * mu + vy * mv, uz * mu + vz * mv, tinyDev);
    let closer = false;
    for (let k = 0; k < 8; k++) {
      if (k) {
        du *= 0.5;
        dv *= 0.5;
        nu = pu ? u + du : Math.min(Math.max(u + du, u0), u1);
        nv = pv ? v + dv : Math.min(Math.max(v + dv, v0), v1);
      }
      s.into(nu, nv, e);
      const e2 = away2(e, x, y, z);
      if (e2 <= d2) {
        closer = true;
        d2 = e2;
        break;
      }
      if (tiny) break;
    }
    if (!closer) break;
    u = nu;
    v = nv;
    const was = d;
    d = e;
    e = was;
  }
  NOW = d;
  NEXT = e;
  NEAR.u = u;
  NEAR.v = v;
  return Math.sqrt(d2);
}

/** hypot3(x, y, z) ≤ r: 제곱으로 갈리면 그것으로(반올림만큼 가까운 것만 길이를 구한다) */
function within(x: number, y: number, z: number, r: number): boolean {
  const s = x * x + y * y + z * z;
  const q = r * r;
  if (q > 1e-280) {
    if (s > q * 1.000001) return false;
    if (s < q * 0.999999) return true;
  }
  return hypot3(x, y, z) <= r;
}

/** 곡면 점 d[0…2]와 (x, y, z) 사이 거리의 제곱 */
function away2(d: Float64Array, px: number, py: number, pz: number): number {
  const x = d[0]! - px, y = d[1]! - py, z = d[2]! - pz;
  return x * x + y * y + z * z;
}

/**
 * 띠의 흐름 값 w·∫₀¹ F·(Y_τ × Y_t) dτ를 out에: 곡면 위 경계점 S(t)에서 곡선 점 X(t)까지 곧은 선분 Y(t,τ) = S + τ(X − S)
 * (Y_t = (1 − τ)(S_u u′ + S_v v′) + τ·D). 면 조각의 경계(되짚은 곡선)에서 모서리 곡선까지 이어, 이웃 면도 같은 곡선까지
 * 이으면 겉면이 닫힌다(면 경계 방향으로 도는 t에서 법선 Y_τ × Y_t가 면 법선 쪽 — addSliverFlux와 같은 방향).
 * F는 τ의 4차 이하라 3점 가우스로 정확
 */
function addStrip(out: Float64Array, w: number, f: Foot, c: V3): void {
  const { S, X } = f;
  const sx = S[0]!, sy = S[1]!, sz = S[2]!;
  const dx = X[3]!, dy = X[4]!, dz = X[5]!;
  const rx = X[0]! - sx, ry = X[1]! - sy, rz = X[2]! - sz;
  const px = S[3]! * f.dudt + S[6]! * f.dvdt;
  const py = S[4]! * f.dudt + S[7]! * f.dvdt;
  const pz = S[5]! * f.dudt + S[8]! * f.dvdt;
  for (let g = 0; g < 3; g++) {
    const [y, gt] = G3[g]!;
    const tau = (1 + y) / 2;
    const tx = (1 - tau) * px + tau * dx;
    const ty = (1 - tau) * py + tau * dy;
    const tz = (1 - tau) * pz + tau * dz;
    addFlux(out, (w * gt) / 2, sx - c[0] + tau * rx, sy - c[1] + tau * ry, sz - c[2] + tau * rz, ry * tz - rz * ty, rz * tx - rx * tz, rx * ty - ry * tx);
  }
}

/** 띠로 닫은 점의 부피 어림 오차(가중치 |w| 곱하기 전): 관 단면 π·d² × |D| */
function tubeBound(f: Foot): number {
  return TUBE * f.dev * f.dev * hypot3(f.X[3]!, f.X[4]!, f.X[5]!);
}

/**
 * 꼭짓점 둘레 메우기(곡선 토막의 시작 start 또는 끝): 다각형 점 pt(꼭짓점 p, 그 (u,v)의 곡면 점 S_V)와 그 끝의 곡선 점 X·되짚은 곡면 점 F가
 * 다르면(모서리 곡선이 꼭짓점을 조금 비껴 지나거나 곡선이 곡면에서 떨어졌다) 곡면 위 S_V ↔ F는 매개변수 공간 직선(line — ∮G dv)으로 잇고,
 * 네 점 조각(시작 S_V → p → X → F, 끝 X → p → S_V → F — 면 경계 방향)을 평평한 삼각형 둘로 더한다. 이웃 면(삼각형으로 구하는 면의 띠도)은
 * 같은 곡선 끝 X와 p 사이를 거꾸로 지나므로 그 토막이 지워져 겉면이 닫힌다. 돌려주는 값은 부피 어림 오차(조각 넓이 × 틈 —
 * 꼭짓점 둘레 허용 오차 안의 모양은 모른다), 메울 것이 없으면 −1
 */
function addCorner(out: Float64Array, s: Surface, pt: UV, f: Foot, start: boolean, sign: number, c: V3, tinyDev: number, line: (u0: number, v0: number, u1: number, v1: number) => void): number {
  const P = pt.p;
  // 아래 line이 되짚지 않지만, 고쳐 쓰는 값이라 옮겨 둔다
  const X: V3 = [f.X[0]!, f.X[1]!, f.X[2]!];
  const F: V3 = [f.S[0]!, f.S[1]!, f.S[2]!];
  const gap = Math.hypot(X[0] - P[0], X[1] - P[1], X[2] - P[2]);
  const SV = s.point(pt.u, pt.v);
  const fs = Math.hypot(F[0] - SV[0], F[1] - SV[1], F[2] - SV[2]);
  if (!(gap > tinyDev) && !(fs > tinyDev)) return -1;
  if (start) line(pt.u, pt.v, f.u, f.v);
  else line(f.u, f.v, pt.u, pt.v);
  const tri = (a: V3, b: V3, d: V3): number => {
    addTriangleFlux(out, a[0] - c[0], a[1] - c[1], a[2] - c[2], b[0] - c[0], b[1] - c[1], b[2] - c[2], d[0] - c[0], d[1] - c[1], d[2] - c[2], sign);
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const wx = d[0] - a[0], wy = d[1] - a[1], wz = d[2] - a[2];
    return Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx) / 2;
  };
  const A = start ? tri(SV, P, X) + tri(SV, X, F) : tri(X, P, SV) + tri(X, SV, F);
  return A * Math.max(gap, fs);
}

/**
 * 면 하나의 ∬_D F du dv(S_u×S_v 방향, 흐름 값 FLUX개)를 out에 더한다. polys는 tessellate.ts faceDomain의 다각형
 * (바깥 + 구멍, 점의 p는 경계 3D 점), seg(a, b)는 고리 토막 a → b의 경계 곡선(없으면 매개변수 공간 직선 — 이음선·극선·정의역 끝).
 * 고리 방향은 넓이 부호로 맞춘다(바깥 반시계, 구멍 시계). 돌려주는 값은 부피 어림 오차(곡선이 곡면에서 떨어진 만큼), 못 하면 NaN
 */
export function faceFlux(s: Surface, polys: readonly Polygon[], c: V3, seg: (a: UV, b: UV) => Seg | null, out: Float64Array, size = 1, slack = 0): number {
  if (!integrableSurface(s)) return NaN;
  let uref = 0;
  let n = 0;
  for (const pg of polys)
    for (const q of pg.outer) {
      uref += q.u;
      n++;
    }
  if (!n) return NaN;
  uref /= n;
  if (splineSurface(s)) {
    const inner = s instanceof BSplineSurface ? new NetInner(s, c, uref) : new SweptInner(s as ExtrusionSurface, c, uref, size);
    if (!inner.ok) return NaN;
    const f = new SplineFlux(s, inner, c, seg, out, size, slack);
    for (const pg of polys) {
      f.ring(pg.outer, signedArea(pg.outer) >= 0 ? 1 : -1);
      for (const hole of pg.holes) f.ring(hole, signedArea(hole) <= 0 ? 1 : -1);
    }
    return f.bound;
  }
  const inner =
    s instanceof PlaneSurface ? planeInner(s, c, uref) : s instanceof RevolutionSurface ? revInner(s, c, uref) : s instanceof ExtrusionSurface ? extrInner(s, c, uref) : rotInner(s as CylinderSurface, c, uref);
  const Pu = s.periodU;
  const Pv = s.periodV;
  /** 이보다 작은 v 변화는 0으로 본다(v가 일정한 곡선 — 원기둥 둘레 원 등 — 의 반올림 값) */
  const tinyV = 1e-13 * (inner.angularV ? 1 : size);
  /** 원기둥·원뿔: v 방향이 다항식이라 모선(u 일정한 직선)은 3점 가우스로 정확 */
  const polyV = s instanceof CylinderSurface || s instanceof ConeSurface;
  const tinyDev = 1e-12 * size;
  let bound = 0;
  /** 곡선 위 점 t의 (u,v)·dv/dt·곡면 점(u, v를 가까운 주기로) */
  const at = (sg: Seg, t: number, uNear: number, vNear: number, mode = EXACT): Foot => {
    const X = FOOT.X;
    curveInto(sg.c, t, X);
    let [u, v] = s.project([X[0]!, X[1]!, X[2]!]);
    u = wrapNear(u, uNear, Pu);
    v = wrapNear(v, vNear, Pv);
    s.into(u, v, NOW);
    return footOf(s, u, v, tinyDev, mode, NOW);
  };
  /** 평면에서 떨어진 거리 */
  const planeDev = (X: V3): number => {
    const [u, v] = s.project(X);
    const S = s.point(u, v);
    return Math.hypot(X[0] - S[0], X[1] - S[1], X[2] - S[2]);
  };
  /** 매개변수 공간 직선 (au, av) → (bu, bv)의 ∮G dv: 토막 안의 v 매듭(주기면 주기만큼 옮긴 것도)에서 나눠 rule 가우스로 nsub 토막씩 */
  const paramLine = (au: number, av: number, bu: number, bv: number, sign: number, rule: readonly (readonly [number, number])[], nsub: number): void => {
    const du = bu - au;
    const dv = bv - av;
    if (dv === 0) return;
    // 비율 0 < f < 1
    const cuts = [0];
    if (inner.vBreaks.length) {
      const lo = Math.min(av, bv);
      const hi = Math.max(av, bv);
      for (const x0 of inner.vBreaks) {
        const n0 = Pv > 0 ? Math.ceil((lo - x0) / Pv) : 0;
        const n1 = Pv > 0 ? Math.floor((hi - x0) / Pv) : 0;
        if (!(n1 - n0 <= MAX_SHIFTS)) continue;
        for (let n = n0; n <= n1; n++) {
          const x = x0 + n * Pv;
          if (x > lo && x < hi) cuts.push((x - av) / dv);
        }
      }
      cuts.sort((x, y) => x - y);
    }
    cuts.push(1);
    for (let p = 0; p + 1 < cuts.length; p++) {
      const fa = cuts[p]!;
      const span = cuts[p + 1]! - fa;
      for (let k = 0; k < nsub; k++) {
        const f0 = fa + (span * k) / nsub;
        const h = span / nsub / 2;
        for (const [x, gw] of rule) {
          const f = f0 + h * (1 + x);
          inner.add(out, sign * gw * h * dv, au + du * f, av + dv * f);
        }
      }
    }
  };
  const ring = (pts: readonly UV[], sign: number) => {
    const m = pts.length;
    for (let i = 0; i < m; i++) {
      const a = pts[i]!;
      const b = pts[(i + 1) % m]!;
      const sg = a.p === b.p ? null : seg(a, b);
      const du = b.u - a.u;
      const dv = b.v - a.v;
      let nsub = inner.plane ? 1 : Math.max(1, Math.ceil(Math.abs(du) / STEP_ANGLE), inner.angularV ? Math.ceil(Math.abs(dv) / STEP_ANGLE) : 1);
      // 원기둥·원뿔 위 직선 모서리가 모선(u 일정)이고 곡면 위에 있으면 매개변수 공간 직선과 같다
      let ruling = false;
      if (sg && sg.linear && polyV && Math.abs(du) <= 1e-13) {
        const m = sg.c.point((sg.t0 + sg.t1) / 2);
        const S = s.point(a.u, (a.v + b.v) / 2);
        ruling = Math.hypot(m[0] - S[0], m[1] - S[1], m[2] - S[2]) <= tinyDev;
      }
      // 평면 위 직선 모서리: 두 끝이 평면 위면 매개변수 공간 직선과 같다(떨어져 있으면 곡선처럼 되짚고 띠로 닫는다)
      const flatLine = !!sg && sg.linear && inner.plane && planeDev(sg.c.point(sg.t0)) <= tinyDev && planeDev(sg.c.point(sg.t1)) <= tinyDev;
      if (!sg || flatLine || ruling) {
        // 매개변수 공간 직선(평면 위 직선 모서리·원기둥과 원뿔의 모선 포함)
        if (dv === 0) continue;
        if (ruling) nsub = 1;
        paramLine(a.u, a.v, b.u, b.v, sign, inner.plane || ruling ? G3 : G8, nsub);
        continue;
      }
      // 곡선: t의 가우스, 점을 곡면에 되짚어 (u,v)와 dv/dt
      const T = sg.t1 - sg.t0;
      // 모서리 끝(꼭짓점)을 곡선이 비껴 지나면 그 사이를 메운다(꼭짓점 둘레 조각은 짧아 3점 가우스로 넉넉하다)
      const corner = (u0: number, v0: number, u1: number, v1: number) => paramLine(u0, v0, u1, v1, sign, G3, 1);
      if (sg.v0) bound += Math.max(0, addCorner(out, s, a, at(sg, sg.t0, a.u, a.v, POS), true, sign, c, tinyDev, corner));
      if (sg.v1) bound += Math.max(0, addCorner(out, s, b, at(sg, sg.t1, b.u, b.v, POS), false, sign, c, tinyDev, corner));
      if (Math.abs(dv) <= tinyV) {
        // v가 일정한 곡선(원기둥·원뿔 둘레 원, 구·원환의 위도 원)은 ∮G dv 몫이 없다 — 가운데 점에서 v·dv/dt·곡면과의 거리를 보고 건너뛴다
        const mid = at(sg, sg.t0 + T / 2, a.u + du / 2, a.v, RAW);
        if (Math.abs(mid.v - a.v) <= tinyV && Math.abs(mid.dvdt * T) <= tinyV && mid.dev <= tinyDev) continue;
      }
      for (let k = 0; k < nsub; k++) {
        const h = T / nsub / 2;
        const tm = sg.t0 + T * (k / nsub) + h;
        for (const [x, gw] of G8) {
          const t = tm + h * x;
          const frac = (t - sg.t0) / (T || 1);
          const q = at(sg, t, a.u + du * frac, a.v + dv * frac);
          const w = sign * gw * h;
          if (Math.abs(q.dvdt * T) > tinyV) inner.add(out, w * q.dvdt, q.u, q.v);
          if (q.off) {
            // 곡면 위 경계에서 곡선까지 띠로 닫고, 허용 오차 관의 부피를 어림 오차로
            addStrip(out, w, q, c);
            bound += Math.abs(gw * h) * tubeBound(q);
          }
          // 닫지 못한 틈: 곡선이 곡면에서 떨어진 거리 × |q| × 길이 / 3 — 부피 어림 오차
          else if (q.dev > 0) bound += (Math.abs(gw * h) * q.dev * hypot3(q.X[0]! - c[0], q.X[1]! - c[1], q.X[2]! - c[2]) * hypot3(q.X[3]!, q.X[4]!, q.X[5]!)) / 3;
        }
      }
    }
  };
  for (const pg of polys) {
    ring(pg.outer, signedArea(pg.outer) >= 0 ? 1 : -1);
    for (const hole of pg.holes) ring(hole, signedArea(hole) <= 0 ? 1 : -1);
  }
  return bound;
}

function signedArea(pts: readonly UV[]): number {
  let a = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += (pts[j]!.u - pts[i]!.u) * (pts[j]!.v + pts[i]!.v);
  return a / 2;
}

const RULES = new Map<number, Float64Array>();

/** n점 가우스–르장드르 [마디, 무게, …](구간 −1..1 — 르장드르 다항식 근을 뉴턴법으로, 2n−1차 다항식까지 정확) */
export function gaussRule(n: number): Float64Array {
  let r = RULES.get(n);
  if (r) return r;
  r = new Float64Array(2 * n);
  for (let i = 0; i < n; i++) {
    let x = Math.cos((Math.PI * (i + 0.75)) / (n + 0.5));
    let dp = 1;
    for (let it = 0; it < 100; it++) {
      let p0 = 1;
      let p1 = x;
      for (let k = 2; k <= n; k++) {
        const p2 = ((2 * k - 1) * x * p1 - (k - 1) * p0) / k;
        p0 = p1;
        p1 = p2;
      }
      dp = n === 1 ? 1 : (n * (x * p1 - p0)) / (x * x - 1);
      const dx = p1 / dp;
      x -= dx;
      if (Math.abs(dx) <= 1e-16) break;
    }
    r[2 * i] = x;
    r[2 * i + 1] = 2 / ((1 - x * x) * dp * dp);
  }
  RULES.set(n, r);
  return r;
}

/** 유리(가중치) 곡면의 안쪽 적분: 다항식이면 정확할 점 수보다 이만큼 더(값), 덜(어림 오차 비교) */
const RATIONAL_MORE = 8;
const RATIONAL_LESS = 4;

/**
 * u 방향 조각 다항식 곡면 계산기: S(u,v)를 u 기저 N_i(u)와 v마다 정해지는 동차 조절점 줄 Q_i(v)(와 ∂/∂v인 R_i(v))로 쓴다 —
 * B-스플라인 곡면은 Q_i = Σ_j N_j(v) P_ij, B-스플라인 곡선 C를 d로 민 곡면은 Q_i = C_i + v·d.
 * 비유리면 매듭 구간 안에서 F가 u의 다항식이라 안쪽 적분 G를 u 매듭에서 나눈 가우스로 정확히 구한다(u_ref도 매듭 — 다 덮는 구간은
 * 마디의 기저 값을 미리 구해 둔다). 유리면 F가 유리 함수라 점을 더 쓰고, 점이 적은 규칙과의 차이를 3V 성분 어림 오차로 돌려준다.
 * 586차: 면마다 새 함수를 만들던 것을 클래스로 — 엔진이 앞 면에 맞춰 다듬은 코드를 면이 바뀔 때마다 버렸다
 */
abstract class SplineInner {
  /** 직선 토막을 나눌 u·v 값(매듭)과 주기 */
  readonly uBreaks: Float64Array;
  readonly periodU: number;
  abstract readonly vBreaks: Float64Array;
  abstract readonly periodV: number;
  /** 매개변수 공간 직선 토막 가우스 점 수(비유리면 G가 그 위에서 이 점 수로 정확한 차수) */
  abstract readonly nLine: number;
  /** v 크기(v가 일정한 곡선을 알아볼 기준) */
  abstract readonly vScale: number;
  /** u 구간 수와 구간마다의 매듭 번호, u 기저(곡면 계산 — 되짚기 — 과 버퍼를 나누지 않게 따로) */
  private readonly K: number;
  private readonly spanOf: Int32Array;
  private readonly bu: Basis;
  /** 곡면을 적분할 수 있다(매듭이 한 구간 이상이고 유한) */
  readonly ok: boolean;
  /** u_ref: 면 u 평균에 가장 가까운 매듭(늘인 번호)과 그 값 */
  private jref = 0;
  private uref = 0;
  private readonly ruleA: Float64Array;
  private readonly ruleB: Float64Array | null;
  /** 다 덮는 구간 k의 마디마다 [N_0..N_p, N'_0..N'_p] */
  private readonly preA: Float64Array;
  private readonly preB: Float64Array | null;
  /** 지금 v의 조절점 줄 */
  protected readonly Q: Float64Array;
  protected readonly R: Float64Array;
  private readonly cx: number;
  private readonly cy: number;
  private readonly cz: number;
  /**
   * 누적 합 표(비유리이고 u 구간이 CACHE_SPANS 이상): v 매듭 구간 l마다 체비쇼프 마디 s(deg+1개)에서 C_j(v_s) = Σ_{k<j} ∫_{구간 k} F(·, v_s) du
   * (13성분, j = 0..K) — C_j는 그 v 구간에서 deg차 이하 다항식이라 무게중심 보간이 (반올림 빼고) 정확하다. nodes = 0이면 쓰지 않는다
   */
  private readonly nodes: number;
  private readonly XS: Float64Array;
  private readonly WS: Float64Array;
  private readonly coef: Float64Array;
  private readonly tables = new Map<number, Float64Array>();

  constructor(
    basis: Basis,
    private readonly nu: number,
    readonly rational: boolean,
    periodU: number,
    c: V3,
    uHint: number,
    nIn: number,
    /** F의 v 차수(누적 합 표를 쓸 수 있을 때 — 표는 v 매듭 구간마다 이 차수 이하의 다항식), 아니면 −1 */
    deg: number,
  ) {
    const bu = (this.bu = new Basis(basis.p, basis.U));
    const bp = (this.uBreaks = knotValues(bu));
    const K = (this.K = bp.length - 1);
    this.ok = K >= 1 && bp.every(Number.isFinite);
    this.periodU = periodU > 0 ? periodU : 0;
    [this.cx, this.cy, this.cz] = c;
    this.Q = new Float64Array(nu * 4);
    this.R = new Float64Array(nu * 4);
    this.spanOf = new Int32Array(Math.max(K, 0));
    this.ruleA = gaussRule(rational ? nIn + RATIONAL_MORE : nIn);
    this.ruleB = rational ? gaussRule(nIn + RATIONAL_LESS) : null;
    const cached = this.ok && !rational && K >= CACHE_SPANS && deg >= 0;
    const ns = (this.nodes = cached ? deg + 1 : 0);
    this.XS = Float64Array.from({ length: ns }, (_, s) => Math.cos(((2 * s + 1) * Math.PI) / (2 * ns)));
    this.WS = Float64Array.from({ length: ns }, (_, s) => (s % 2 ? -1 : 1) * Math.sin(((2 * s + 1) * Math.PI) / (2 * ns)));
    this.coef = new Float64Array(ns);
    if (this.ok) {
      for (let k = 0; k < K; k++) this.spanOf[k] = bu.span((bp[k]! + bp[k + 1]!) / 2);
      this.refer(uHint);
    }
    this.preA = this.table(this.ruleA);
    this.preB = this.ruleB ? this.table(this.ruleB) : null;
  }

  /** v의 조절점 줄 Q_i·R_i(i0..i1만)를 채운다 */
  protected abstract rows(v: number, i0: number, i1: number): void;
  /** 누적 합 표의 v를 정의역 안으로(주기면 감고 아니면 자른다) */
  protected abstract norm(v: number): number;

  /** 늘인 매듭 j(주기면 주기만큼 옮긴 것, 아니면 0..K) */
  private brk(j: number): number {
    const K = this.K;
    return this.periodU > 0 ? this.uBreaks[((j % K) + K) % K]! + Math.floor(j / K) * this.periodU : this.uBreaks[j]!;
  }

  private has(j: number): boolean {
    return this.periodU > 0 || (j >= 0 && j <= this.K);
  }

  private refer(uHint: number): void {
    const { K, periodU: P, uBreaks: bp } = this;
    let base = 0;
    let h = uHint;
    if (P > 0) {
      const m = Math.floor((uHint - bp[0]!) / P);
      base = m * K;
      h = uHint - m * P;
    }
    let best = Infinity;
    for (let k = 0; k <= K; k++) {
      const dd = Math.abs(bp[k]! - h);
      if (dd < best) {
        best = dd;
        this.jref = base + k;
      }
    }
    this.uref = this.brk(this.jref);
  }

  private table(rule: Float64Array): Float64Array {
    const { bu, uBreaks: bp } = this;
    const K = this.ok ? this.K : 0;
    const ng = rule.length / 2;
    const w = 2 * (bu.p + 1);
    const arr = new Float64Array(K * ng * w);
    for (let k = 0; k < K; k++) {
      const m = (bp[k]! + bp[k + 1]!) / 2;
      const h = (bp[k + 1]! - bp[k]!) / 2;
      for (let g = 0; g < ng; g++) {
        bu.eval(this.spanOf[k]!, m + h * rule[2 * g]!, 1);
        for (let j = 0, at = (k * ng + g) * w; j < w; j++) arr[at + j] = bu.ders[j]!;
      }
    }
    return arr;
  }

  /** 마디 하나: out에 wt·F를 더한다(B[off..]는 기저 값과 도함수). 비유리면 가중치의 합을 쓰지 않는다 */
  private node(out: Float64Array, wt: number, su: number, B: Float64Array, off: number): void {
    const { Q, R } = this;
    const p = this.bu.p;
    let ax = 0, ay = 0, az = 0, bx = 0, by = 0, bz = 0, ex = 0, ey = 0, ez = 0;
    let i = (su - p) * 4;
    for (let k = off; k <= off + p; k++, i += 4) {
      const n0 = B[k]!;
      const n1 = B[p + 1 + k]!;
      const qx = Q[i]!, qy = Q[i + 1]!, qz = Q[i + 2]!;
      ax += n0 * qx;
      ay += n0 * qy;
      az += n0 * qz;
      bx += n1 * qx;
      by += n1 * qy;
      bz += n1 * qz;
      ex += n0 * R[i]!;
      ey += n0 * R[i + 1]!;
      ez += n0 * R[i + 2]!;
    }
    addFlux(out, wt, ax - this.cx, ay - this.cy, az - this.cz, by * ez - bz * ey, bz * ex - bx * ez, bx * ey - by * ex);
  }

  /** 유리면의 마디 하나: out이 있으면 wt·F를 더하고 q·N을 돌려준다 */
  private nodeW(out: Float64Array | null, wt: number, su: number, B: Float64Array, off: number): number {
    const { Q, R } = this;
    const p = this.bu.p;
    let ax = 0, ay = 0, az = 0, aw = 0, bx = 0, by = 0, bz = 0, bw = 0, ex = 0, ey = 0, ez = 0, ew = 0;
    let i = (su - p) * 4;
    for (let k = off; k <= off + p; k++, i += 4) {
      const n0 = B[k]!;
      const n1 = B[p + 1 + k]!;
      const qx = Q[i]!, qy = Q[i + 1]!, qz = Q[i + 2]!, qw = Q[i + 3]!;
      ax += n0 * qx;
      ay += n0 * qy;
      az += n0 * qz;
      aw += n0 * qw;
      bx += n1 * qx;
      by += n1 * qy;
      bz += n1 * qz;
      bw += n1 * qw;
      ex += n0 * R[i]!;
      ey += n0 * R[i + 1]!;
      ez += n0 * R[i + 2]!;
      ew += n0 * R[i + 3]!;
    }
    // S = A/w, S_u = (A_u − w_u S)/w, S_v = (A_v − w_v S)/w
    const iw = 1 / aw;
    ax *= iw;
    ay *= iw;
    az *= iw;
    bx = (bx - bw * ax) * iw;
    by = (by - bw * ay) * iw;
    bz = (bz - bw * az) * iw;
    ex = (ex - ew * ax) * iw;
    ey = (ey - ew * ay) * iw;
    ez = (ez - ew * az) * iw;
    const qx = ax - this.cx, qy = ay - this.cy, qz = az - this.cz;
    const nx = by * ez - bz * ey, ny = bz * ex - bx * ez, nz = bx * ey - by * ex;
    if (out) addFlux(out, wt, qx, qy, qz, nx, ny, nz);
    return qx * nx + qy * ny + qz * nz;
  }

  /** 유리면의 구간 하나를 rule로: out이 있으면 더하고 3V 성분을 돌려준다. table은 다 덮는 구간의 기저 값(없으면 구한다) */
  private ratio(rule: Float64Array, table: Float64Array | null, out: Float64Array | null, w: number, kk: number, m: number, h: number): number {
    const bu = this.bu;
    const su = this.spanOf[kk]!;
    const ng = rule.length / 2;
    let s = 0;
    for (let g = 0; g < ng; g++) {
      const gw = rule[2 * g + 1]!;
      let B = bu.ders;
      let off = 0;
      if (table) {
        B = table;
        off = (kk * ng + g) * 2 * (bu.p + 1);
      } else bu.eval(su, m + h * rule[2 * g]!, 1);
      s += gw * this.nodeW(out, w * gw * h, su, B, off);
    }
    return s * h;
  }

  /** 늘인 구간 번호 → 구간 */
  private fold(k: number): number {
    const K = this.K;
    return this.periodU > 0 ? ((k % K) + K) % K : Math.min(K - 1, Math.max(0, k));
  }

  /** 구간 k(늘인 번호)의 다항식으로 [a, b]를 w배 적분해 out에, 어림 오차(3V 성분)를 돌려준다. full은 구간 전체(미리 구한 기저 값을 쓴다) */
  private piece(out: Float64Array, w: number, k: number, a: number, b: number, full: boolean): number {
    const { bu, ruleA, ruleB, preA, periodU: P } = this;
    const kk = this.fold(k);
    const shift = P > 0 ? Math.floor(k / this.K) * P : 0;
    const h = (b - a) / 2;
    const m = (a + b) / 2 - shift;
    if (ruleB) return Math.abs(this.ratio(ruleA, full ? preA : null, out, w, kk, m, h) - this.ratio(ruleB, full ? this.preB : null, null, w, kk, m, h));
    const su = this.spanOf[kk]!;
    const ng = ruleA.length / 2;
    const step = 2 * (bu.p + 1);
    for (let g = 0; g < ng; g++) {
      const wt = w * ruleA[2 * g + 1]! * h;
      if (full) this.node(out, wt, su, preA, (kk * ng + g) * step);
      else {
        bu.eval(su, m + h * ruleA[2 * g]!, 1);
        this.node(out, wt, su, bu.ders, 0);
      }
    }
    return 0;
  }

  /** u 이하인 가장 큰 늘인 매듭 번호(주기가 아니고 정의역 앞이면 −1) */
  private locate(u: number): number {
    const { K, periodU: P, uBreaks: bp } = this;
    let m = 0;
    let r = u;
    if (P > 0) {
      m = Math.floor((u - bp[0]!) / P);
      r = u - m * P;
    } else if (u < bp[0]!) return -1;
    let lo = 0;
    let hi = P > 0 ? K - 1 : K;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (bp[mid]! <= r) lo = mid;
      else hi = mid - 1;
    }
    return m * K + lo;
  }

  private cumOf(l: number): Float64Array {
    const known = this.tables.get(l);
    if (known) return known;
    const { K, nodes: ns, uBreaks: bp, vBreaks: vb } = this;
    const arr = new Float64Array(ns * (K + 1) * FLUX);
    const acc = new Float64Array(FLUX);
    const va = vb[l]!;
    const vz = vb[l + 1]!;
    for (let s = 0; s < ns; s++) {
      this.rows((va + vz) / 2 + ((vz - va) / 2) * this.XS[s]!, 0, this.nu - 1);
      acc.fill(0);
      for (let k = 0; k < K; k++) {
        this.piece(acc, 1, k, bp[k]!, bp[k + 1]!, true);
        arr.set(acc, (s * (K + 1) + k + 1) * FLUX);
      }
    }
    this.tables.set(l, arr);
    return arr;
  }

  /** out += w·(C_ja(v) − C_jb(v)) — 늘인 번호(주기면 C_{j+mK} = C_j + m·C_K) */
  private cumDiff(out: Float64Array, w: number, v: number, ja: number, jb: number): void {
    const { K, nodes: ns, periodU: P, vBreaks: vb, XS, WS, coef } = this;
    const vv = this.norm(v);
    let l = 0;
    let hi = vb.length - 2;
    while (l < hi) {
      const mid = (l + hi + 1) >> 1;
      if (vb[mid]! <= vv) l = mid;
      else hi = mid - 1;
    }
    const arr = this.cumOf(l);
    const x = (2 * vv - vb[l]! - vb[l + 1]!) / (vb[l + 1]! - vb[l]!);
    let sum = 0;
    let exact = -1;
    for (let s = 0; s < ns; s++) {
      const d = x - XS[s]!;
      if (d === 0) {
        exact = s;
        break;
      }
      coef[s] = WS[s]! / d;
      sum += coef[s]!;
    }
    if (exact >= 0) {
      coef.fill(0);
      coef[exact] = 1;
      sum = 1;
    }
    // 늘인 번호 → 표의 줄과 주기 수
    const ia = P > 0 ? ((ja % K) + K) % K : Math.min(K, Math.max(0, ja));
    const ib = P > 0 ? ((jb % K) + K) % K : Math.min(K, Math.max(0, jb));
    const turns = P > 0 ? Math.floor(ja / K) - Math.floor(jb / K) : 0;
    for (let s = 0; s < ns; s++) {
      const cs = (w * coef[s]!) / sum;
      if (!cs) continue;
      const oa = (s * (K + 1) + ia) * FLUX;
      const ob = (s * (K + 1) + ib) * FLUX;
      const oK = (s * (K + 1) + K) * FLUX;
      for (let k = 0; k < FLUX; k++) out[k]! += cs * (arr[oa + k]! - arr[ob + k]! + turns * arr[oK + k]!);
    }
  }

  /** out += w·G(u,v). 돌려주는 값은 G 3V 성분의 어림 오차(w를 곱하기 전, 비유리면 0) */
  add(out: Float64Array, w: number, u: number, v: number): number {
    const { periodU: P, jref, uref } = this;
    if (this.nodes) {
      // 다 덮는 구간은 누적 합 표에서, 마지막 조각만 그 구간 조절점 줄로 바로
      const lo = this.locate(u);
      if (u === uref) return 0;
      const jEnd = u > uref ? lo : P <= 0 && lo < 0 ? 0 : this.brk(lo) === u ? lo : lo + 1;
      if (jEnd !== jref) this.cumDiff(out, w, v, jEnd, jref);
      const su = this.spanOf[this.fold(u > uref ? jEnd : jEnd - 1)]!;
      this.rows(v, su - this.bu.p, su);
      const end = this.brk(jEnd);
      if (u > uref) {
        if (u > end) this.piece(out, w, jEnd, end, u, false);
      } else if (u < end) this.piece(out, -w, jEnd - 1, u, end, false);
      return 0;
    }
    this.rows(v, 0, this.nu - 1);
    let err = 0;
    let j = jref;
    if (u > uref) {
      while (this.has(j + 1) && this.brk(j + 1) <= u) {
        err += this.piece(out, w, j, this.brk(j), this.brk(j + 1), true);
        j++;
      }
      if (u > this.brk(j)) err += this.piece(out, w, j, this.brk(j), u, false);
    } else if (u < uref) {
      while (this.has(j - 1) && this.brk(j - 1) >= u) {
        err += this.piece(out, -w, j - 1, this.brk(j - 1), this.brk(j), true);
        j--;
      }
      if (u < this.brk(j)) err += this.piece(out, -w, j - 1, u, this.brk(j), false);
    }
    return err;
  }
}

/** u 구간이 이보다 많으면(비유리) 다 덮는 구간 적분의 누적 합을 v의 다항식으로 미리 구한다 */
const CACHE_SPANS = 3;

/** 기저의 서로 다른 매듭 값(정의역 안) */
function knotValues(b: Basis): Float64Array {
  const out: number[] = [];
  for (let i = b.p; i <= b.n + 1; i++) {
    const x = b.U[i]!;
    if (!out.length || x > out[out.length - 1]!) out.push(x);
  }
  return Float64Array.from(out);
}

/** B-스플라인 곡면: Q_i(v) = Σ_j N_j(v) P_ij(동차), R_i = Σ_j N_j′(v) P_ij */
class NetInner extends SplineInner {
  readonly vBreaks: Float64Array;
  readonly periodV: number;
  readonly nLine: number;
  readonly vScale: number;
  private readonly ns: BSplineSurface['ns'];

  constructor(s: BSplineSurface, c: V3, uHint: number) {
    const ns = s.ns;
    const vb = knotValues(ns.bv);
    const p = ns.bu.p;
    const q = ns.bv.p;
    // F는 u의 5p−1차·v의 5q−1차 → 안쪽 ⌈5p/2⌉점, 직선 위 G는 5p+5q−1차 이하 → ⌈(5p+5q)/2⌉점
    super(ns.bu, ns.nu, ns.rational, s.periodU, c, uHint, Math.ceil((5 * p) / 2), vb.length > 1 ? 5 * q - 1 : -1);
    this.ns = ns;
    this.vBreaks = vb;
    this.periodV = s.periodV;
    this.nLine = Math.ceil((5 * p + 5 * q) / 2);
    this.vScale = Math.max(Math.abs(ns.v1 - ns.v0), 1e-300);
  }

  protected norm(v: number): number {
    const { v0, v1 } = this.ns;
    const Pv = this.periodV;
    if (Pv > 0 && (v < v0 || v > v1)) {
      const r = (v - v0) % Pv;
      v = v0 + (r < 0 ? r + Pv : r);
    }
    return Math.min(Math.max(v, v0), v1);
  }

  protected rows(v: number, i0: number, i1: number): void {
    const { Q, R } = this;
    // 곡면의 v 기저를 그대로 쓴다: 방금 되짚은 자리라 대개 이미 채워져 있다
    const { bv, cw, nv } = this.ns;
    const q = bv.p;
    v = this.norm(v);
    const sv = bv.span(v);
    bv.eval(sv, v, 1);
    const D = bv.ders;
    for (let i = i0; i <= i1; i++) {
      const o = i * 4;
      let idx = (i * nv + sv - q) * 4;
      let qx = 0, qy = 0, qz = 0, qw = 0, rx = 0, ry = 0, rz = 0, rw = 0;
      for (let b = 0; b <= q; b++, idx += 4) {
        const n0 = D[b]!;
        const n1 = D[q + 1 + b]!;
        const x = cw[idx]!, y = cw[idx + 1]!, z = cw[idx + 2]!, w = cw[idx + 3]!;
        qx += n0 * x;
        qy += n0 * y;
        qz += n0 * z;
        qw += n0 * w;
        rx += n1 * x;
        ry += n1 * y;
        rz += n1 * z;
        rw += n1 * w;
      }
      Q[o] = qx;
      Q[o + 1] = qy;
      Q[o + 2] = qz;
      Q[o + 3] = qw;
      R[o] = rx;
      R[o + 1] = ry;
      R[o + 2] = rz;
      R[o + 3] = rw;
    }
  }
}

/** B-스플라인 곡선을 민 곡면: Q_i(v) = C_i + v·d(동차 w_i(P_i + v d), w_i), R_i = (w_i d, 0) */
class SweptInner extends SplineInner {
  readonly vBreaks = new Float64Array(0);
  readonly periodV = 0;
  readonly nLine: number;
  readonly vScale: number;
  private readonly cw: Float64Array;

  constructor(s: ExtrusionSurface, c: V3, uHint: number, size: number) {
    const nc = (s.c as BSplineCurve).nc;
    const nu = nc.cw.length / 4;
    const p = nc.basis.p;
    // F는 u의 4p−1차·v의 3차 → 안쪽 2p점, 직선 위 G는 4p+3차 이하 → 2p+2점
    super(nc.basis, nu, nc.rational, s.c.period, c, uHint, 2 * p, -1);
    const d = s.d;
    this.cw = nc.cw;
    this.nLine = 2 * p + 2;
    this.vScale = Math.max(size / Math.max(Math.hypot(d[0], d[1], d[2]), 1e-300), 1e-300);
    for (let i = 0; i < nu; i++) for (let k = 0; k < 3; k++) this.R[i * 4 + k] = nc.cw[i * 4 + 3]! * d[k]!;
  }

  protected norm(v: number): number {
    return v;
  }

  protected rows(v: number, i0: number, i1: number): void {
    const { cw, Q, R } = this;
    for (let i = i0 * 4; i < (i1 + 1) * 4; i++) Q[i] = cw[i]! + v * R[i]!;
  }
}

/** 곡선 c의 t0와 t1 사이(끝 빼고)의 매듭 — 그 사이에서는 곡선이 매끄럽다(B-스플라인, 잘린·복합·곡면 위 곡선의 바탕) */
function curveKnots(c: BoundaryCurve, t0: number, t1: number, out: number[]): void {
  const lo = Math.min(t0, t1);
  const hi = Math.max(t0, t1);
  const margin = 1e-12 * (hi - lo);
  if (!(hi - lo > 0)) return;
  if (c instanceof TrimmedCurve) {
    const k = c.tb - c.ta;
    if (!k) return;
    const tmp: number[] = [];
    curveKnots(c.basis, c.ta + k * lo, c.ta + k * hi, tmp);
    for (const x of tmp) out.push((x - c.ta) / k);
  } else if (c instanceof SurfaceMappedCurve) curveKnots(c.c2, lo, hi, out);
  else if (c instanceof CompositeCurve) {
    const n = c.segs.length;
    if (!(Math.ceil(hi) - Math.floor(lo) <= MAX_SHIFTS * Math.max(1, n))) return;
    for (let k = Math.floor(lo); k <= Math.ceil(hi); k++) {
      if (k > lo + margin && k < hi - margin) out.push(k);
      const sg = c.segs[((k % n) + n) % n];
      if (!sg) continue;
      const tmp: number[] = [];
      curveKnots(sg, Math.max(lo, k) - k, Math.min(hi, k + 1) - k, tmp);
      for (const x of tmp) out.push(k + x);
    }
  } else if (c instanceof BSplineCurve) {
    const P = c.period;
    for (const x0 of c.bp) {
      const n0 = P > 0 ? Math.ceil((lo - x0) / P) : 0;
      const n1 = P > 0 ? Math.floor((hi - x0) / P) : 0;
      if (!(n1 - n0 <= MAX_SHIFTS)) continue;
      for (let m = n0; m <= n1; m++) {
        const x = x0 + m * P;
        if (x > lo + margin && x < hi - margin) out.push(x);
      }
    }
  }
}

/** lo < x < hi인 매듭 x(주기면 주기만큼 옮긴 것도) */
function crossings(a: number, b: number, breaks: Float64Array, P: number, out: number[]): void {
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  if (!(P > 0)) {
    // 매듭은 커지는 차례라 lo를 넘는 첫 자리부터만 본다(매듭이 수백 개인 곡면에서 현마다 다 훑었다)
    let i = 0;
    let end = breaks.length;
    while (i < end) {
      const mid = (i + end) >> 1;
      if (breaks[mid]! > lo) end = mid;
      else i = mid + 1;
    }
    for (; i < breaks.length && breaks[i]! < hi; i++) out.push(breaks[i]!);
    return;
  }
  for (const x0 of breaks) {
    const n0 = Math.ceil((lo - x0) / P);
    const n1 = Math.floor((hi - x0) / P);
    if (!(n1 - n0 <= MAX_SHIFTS)) continue;
    for (let m = n0; m <= n1; m++) {
      const x = x0 + m * P;
      if (x > lo && x < hi) out.push(x);
    }
  }
}

/**
 * 7점 가우스–15점 크론로드 마디(0과 양수 쪽, 큰 것부터)·무게(QUADPACK qk15): 15점은 22차, 그 가운데 홀수 번째 7점은 13차 다항식까지 정확.
 * 둘의 차이로 토막의 적분 오차를 어림한다
 */
export const KRONROD15: readonly (readonly [number, number, number])[] = [
  // [마디, 크론로드 무게, 가우스 무게(가우스 마디가 아니면 0)]
  [0.991455371120812639206854697526329, 0.02293532201052922496373200805897, 0],
  [0.949107912342758524526189684047851, 0.063092092629978553290700663189204, 0.129484966168869693270611432679082],
  [0.864864423359769072789712788640926, 0.104790010322250183839876322541518, 0],
  [0.741531185599394439863864773280788, 0.140653259715525918745189590510238, 0.27970539148927666790146777142378],
  [0.586087235467691130294144845693013, 0.16900472663926790282658342659855, 0],
  [0.405845151377397166906606412076961, 0.190350578064785409913256402421014, 0.381830050505118944950369775488975],
  [0.207784955007898467600689403773245, 0.204432940075298892414161999234649, 0],
  [0, 0.209482141084727828012999174891714, 0.417959183673469387755102040816327],
];
/** 위의 마디를 재는 차례대로(큰 마디부터 앞쪽 · 뒤쪽, 가운데가 마지막) 셋씩: 마디 · 두 무게 */
const NODES15 = Float64Array.from(KRONROD15.flatMap(([x, wk, wg]) => (x ? [-x, wk, wg, x, wk, wg] : [0, wk, wg])));
/** 곡선 토막을 반으로 나누는 깊이 한도 */
const KRONROD_DEPTH = 8;

/** 곡선 위 점 t와 그 (u,v) */
interface CurvePt {
  t: number;
  u: number;
  v: number;
}

/** 곡선 토막을 반씩 나누는 깊이마다의 합 */
const DEPTHS = Array.from({ length: KRONROD_DEPTH + 1 }, () => new Float64Array(FLUX));
/** 안쪽 적분 한 번의 값과 띠 하나의 값 */
const ONE = new Float64Array(FLUX);
const STRIP = new Float64Array(FLUX);

/**
 * 조각 다항식 곡면(B-스플라인 곡면, B-스플라인 곡선을 민 곡면)의 faceFlux. 매개변수 공간 직선 토막은 u·v 매듭을 지나는 곳에서 나눠
 * nLine점 가우스(비유리면 정확), 모서리 곡선 토막은 곡선 매듭과 (u,v)가 곡면 매듭을 지나는 곳(곡선 위 되짚은 좌표가 매듭 값이 되는 t —
 * 할선법)에서 나눠 가우스로 적분한다. 나눈 토막 안에서는 피적분 함수가 매끄럽다. 유리 곡면은 안쪽 적분·직선 토막의 어림 오차를 더한다
 */
class SplineFlux {
  bound = 0;
  private readonly tinyV: number;
  private readonly tinyDev: number;
  private readonly ruleL: Float64Array;
  private readonly ruleE: Float64Array | null;
  /** 곡선 토막 7–15점 차이의 받아들일 한도(3V 몫): 토막 값의 1e-12, 아주 작은 토막은 항목 크기³의 1e-15, 부른 쪽이 준 값(slack) */
  private readonly tolAbs: number;
  private readonly uSpan: number;
  /** 지금 고리의 방향 */
  private sign = 1;

  constructor(
    private readonly s: Surface,
    private readonly inner: SplineInner,
    private readonly c: V3,
    private readonly seg: (a: UV, b: UV) => Seg | null,
    private readonly out: Float64Array,
    size: number,
    slack: number,
  ) {
    this.tinyV = 1e-13 * inner.vScale;
    this.tinyDev = 1e-12 * size;
    this.ruleL = gaussRule(inner.rational ? inner.nLine + RATIONAL_MORE : inner.nLine);
    this.ruleE = inner.rational ? gaussRule(inner.nLine + RATIONAL_LESS) : null;
    this.tolAbs = Math.max(1e-15 * size * size * size, slack);
    this.uSpan = inner.uBreaks[inner.uBreaks.length - 1]! - inner.uBreaks[0]!;
  }

  /**
   * 곡선 위 점 t를 되짚은 값(exact: 곡선이 곡면에서 떨어졌으면 되짚기 사상의 정확한 도함수까지 — 매듭 찾기에는 (u,v)만).
   * 짐작 (uNear, vNear)에서 nearUV로 되짚고, 곡면에서 projTol보다 멀면 곡면의 되짚기(격자 짐작 등)도 해 가까운 쪽 — s.project(X, 짐작)과 같은 판단
   */
  private at(sg: Seg, t: number, uNear: number, vNear: number, mode: number): Foot {
    const s = this.s;
    const X = FOOT.X;
    curveInto(sg.c, t, X);
    const far = nearUV(s, uNear, vNear, this.tinyDev);
    let u = NEAR.u;
    let v = NEAR.v;
    if (!(far <= s.projTol)) {
      const [gu, gv] = s.project([X[0]!, X[1]!, X[2]!]);
      s.into(gu, gv, NEXT);
      if (away2(NEXT, X[0]!, X[1]!, X[2]!) < far * far) {
        u = gu;
        v = gv;
        const was = NOW;
        NOW = NEXT;
        NEXT = was;
      }
    }
    u = wrapNear(u, uNear, this.inner.periodU);
    v = wrapNear(v, vNear, this.inner.periodV);
    return footOf(s, u, v, this.tinyDev, mode, NOW);
  }

  /** G 3V 성분만 따로 구할 때(유리 곡면 직선 토막의 어림 오차) */
  private g0(u: number, v: number): number {
    ONE.fill(0);
    this.inner.add(ONE, 1, u, v);
    return ONE[0]!;
  }

  /** 곡선 토막 A→B 안에서 되짚은 좌표(k: 0 u, 1 v)가 x인 점(일리노이 할선법) */
  private solve(sg: Seg, A: CurvePt, B: CurvePt, x: number, k: number): CurvePt | null {
    let ta = A.t;
    let tb = B.t;
    let fa = (k ? A.v : A.u) - x;
    let fb = (k ? B.v : B.u) - x;
    if (!(fa * fb < 0)) return null;
    const tol = 1e-13 * (k ? this.inner.vScale : this.uSpan || 1);
    let best: CurvePt | null = null;
    let side = 0;
    for (let it = 0; it < 30; it++) {
      const t = (ta * fb - tb * fa) / (fb - fa);
      const frac = (t - A.t) / (B.t - A.t);
      const q = this.at(sg, t, A.u + (B.u - A.u) * frac, A.v + (B.v - A.v) * frac, POS);
      const f = (k ? q.v : q.u) - x;
      best = { t, u: q.u, v: q.v };
      if (Math.abs(f) <= tol || Math.abs(tb - ta) <= 1e-15 * Math.abs(B.t - A.t)) break;
      if (f < 0 === fa < 0) {
        ta = t;
        fa = f;
        if (side === -1) fb /= 2;
        side = -1;
      } else {
        tb = t;
        fb = f;
        if (side === 1) fa /= 2;
        side = 1;
      }
    }
    return best;
  }

  /** 매개변수 공간 직선 (au, av) → (bu, bv)의 ∮G dv: u·v 매듭에서 나눠 nLine점 가우스(유리면은 점을 더 쓰고 적은 규칙과의 차이를 어림 오차에) */
  private paramLine(au: number, av: number, bu: number, bv: number): void {
    const { inner, out, sign, ruleL, ruleE } = this;
    const du = bu - au;
    const dv = bv - av;
    if (dv === 0) return;
    const xs: number[] = [];
    const cuts = [0, 1];
    crossings(au, bu, inner.uBreaks, inner.periodU, xs);
    for (const x of xs) cuts.push((x - au) / du);
    xs.length = 0;
    crossings(av, bv, inner.vBreaks, inner.periodV, xs);
    for (const x of xs) cuts.push((x - av) / dv);
    cuts.sort((x, y) => x - y);
    for (let p = 0; p + 1 < cuts.length; p++) {
      const f0 = cuts[p]!;
      const h = (cuts[p + 1]! - f0) / 2;
      if (!(h > 0)) continue;
      let sa = 0;
      for (let g = 0; g < ruleL.length; g += 2) {
        const f = f0 + h * (1 + ruleL[g]!);
        const wt = sign * ruleL[g + 1]! * h * dv;
        if (ruleE) {
          // 유리: G를 한 번 구해 out에 옮기고 3V 성분을 모은다
          ONE.fill(0);
          const e = inner.add(ONE, 1, au + du * f, av + dv * f);
          for (let k = 0; k < FLUX; k++) out[k]! += wt * ONE[k]!;
          sa += ruleL[g + 1]! * ONE[0]!;
          this.bound += (Math.abs(wt) * e) / 3;
        } else inner.add(out, wt, au + du * f, av + dv * f);
      }
      if (ruleE) {
        let sb = 0;
        for (let g = 0; g < ruleE.length; g += 2) sb += ruleE[g + 1]! * this.g0(au + du * (f0 + h * (1 + ruleE[g]!)), av + dv * (f0 + h * (1 + ruleE[g]!)));
        this.bound += (Math.abs(h * dv) * Math.abs(sa - sb)) / 3;
      }
    }
  }

  /** 모서리 끝(꼭짓점)을 곡선이 비껴 지나면 그 사이를 메우고, 곡선 토막은 되짚은 끝점부터 잰다(매듭 찾기) */
  private corner(sg: Seg, pt: UV, start: boolean): CurvePt {
    const t = start ? sg.t0 : sg.t1;
    if (start ? sg.v0 : sg.v1) {
      const f = this.at(sg, t, pt.u, pt.v, POS);
      const e = addCorner(this.out, this.s, pt, f, start, this.sign, this.c, this.tinyDev, (u0, v0, u1, v1) => this.paramLine(u0, v0, u1, v1));
      if (e >= 0) {
        this.bound += e;
        return { t, u: f.u, v: f.v };
      }
    }
    return { t, u: pt.u, v: pt.v };
  }

  ring(pts: readonly UV[], sign: number): void {
    const { inner, tinyV } = this;
    this.sign = sign;
    const m = pts.length;
    for (let i = 0; i < m; i++) {
      const a = pts[i]!;
      const b = pts[(i + 1) % m]!;
      const sg = a.p === b.p ? null : this.seg(a, b);
      const du = b.u - a.u;
      const dv = b.v - a.v;
      if (!sg) {
        // 매개변수 공간 직선(이음선·극선·정의역 끝): u·v 매듭에서 나눈다
        this.paramLine(a.u, a.v, b.u, b.v);
        continue;
      }
      // 모서리 곡선: 곡선 매듭과 곡면 매듭을 지나는 곳에서 나눠 t의 가우스(곡선 위 점을 곡면에 되짚어 (u,v)·dv/dt)
      const T = sg.t1 - sg.t0;
      if (!(Math.abs(T) > 0)) continue;
      const A0 = this.corner(sg, a, true);
      const B0 = this.corner(sg, b, false);
      if (Math.abs(dv) <= tinyV) {
        const mid = this.at(sg, sg.t0 + T / 2, a.u + du / 2, a.v, RAW);
        if (Math.abs(mid.v - a.v) <= tinyV && Math.abs(mid.dvdt * T) <= tinyV && mid.dev <= this.tinyDev) continue;
      }
      const knots: number[] = [];
      curveKnots(sg.c, sg.t0, sg.t1, knots);
      knots.sort((x, y) => (T > 0 ? x - y : y - x));
      const cps: CurvePt[] = [A0];
      for (const t of knots) {
        const frac = (t - sg.t0) / T;
        const q = this.at(sg, t, a.u + du * frac, a.v + dv * frac, POS);
        cps.push({ t, u: q.u, v: q.v });
      }
      cps.push(B0);
      const all: CurvePt[] = [cps[0]!];
      for (let k = 0; k + 1 < cps.length; k++) {
        const A = cps[k]!;
        const B = cps[k + 1]!;
        const found: CurvePt[] = [];
        const us: number[] = [];
        const vs: number[] = [];
        crossings(A.u, B.u, inner.uBreaks, inner.periodU, us);
        crossings(A.v, B.v, inner.vBreaks, inner.periodV, vs);
        // 곡면 매듭을 지나는 곳이 둘까지면 할선법으로 찾아 나눈다(많으면 매듭이 토막보다 촘촘하다 — 크론로드 어림이 꺾임을 잡아 나눈다)
        if (us.length + vs.length <= 2)
          for (let dim = 0; dim < 2; dim++)
            for (const x of dim ? vs : us) {
              const q = this.solve(sg, A, B, x, dim);
              if (q && (q.t - A.t) * (B.t - q.t) > 0) found.push(q);
            }
        found.sort((x, y) => (T > 0 ? x.t - y.t : y.t - x.t));
        all.push(...found, B);
      }
      for (let k = 0; k + 1 < all.length; k++) this.curvePiece(sg, T, all[k]!, all[k + 1]!, 0);
    }
  }

  /**
   * 곡선 토막 A→B(곡면 매듭·곡선 매듭 사이라 피적분 함수가 매끄럽다)를 7–15점 가우스–크론로드로. 곡선 t와 곡면 (u,v) 사이 대응이 거의
   * 특이하면(곡면 매개변수가 한쪽으로 몰림) 고정 점 수로는 덜 맞으므로, 둘이 어긋나면 반으로 나눠 다시 하고 깊이 한도에서는 차이를 어림 오차에 더한다
   */
  private curvePiece(sg: Seg, T: number, A: CurvePt, B: CurvePt, depth: number): void {
    const { inner, c, sign, tinyV, out } = this;
    const h = (B.t - A.t) / 2;
    if (h === 0) return;
    const kb = DEPTHS[depth]!.fill(0);
    const tmp = ONE;
    let g7 = 0;
    let extra = 0;
    let mid: CurvePt = { t: A.t + h, u: (A.u + B.u) / 2, v: (A.v + B.v) / 2 };
    for (let n = 0; n < NODES15.length; n += 3) {
      const x = NODES15[n]!;
      const wk = NODES15[n + 1]!;
      const wg = NODES15[n + 2]!;
      const t = A.t + h * (1 + x);
      const frac = (1 + x) / 2;
      const q = this.at(sg, t, A.u + (B.u - A.u) * frac, A.v + (B.v - A.v) * frac, EXACT);
      if (!x) mid = { t, u: q.u, v: q.v };
      if (Math.abs(q.dvdt * T) > tinyV) {
        tmp.fill(0);
        const e = inner.add(tmp, 1, q.u, q.v);
        const wt = sign * h * q.dvdt;
        for (let k = 0; k < FLUX; k++) kb[k]! += wk * wt * tmp[k]!;
        g7 += wg * wt * tmp[0]!;
        if (e) extra += Math.abs(wk * wt) * e;
      }
      if (q.off) {
        // 곡면 위 경계에서 곡선까지 띠로 닫는다(크론로드 어림에도 넣는다), 허용 오차 관의 부피를 어림 오차로(3배)
        STRIP.fill(0);
        addStrip(STRIP, sign * h, q, c);
        for (let k = 0; k < FLUX; k++) kb[k]! += wk * STRIP[k]!;
        g7 += wg * STRIP[0]!;
        extra += 3 * Math.abs(wk * h) * tubeBound(q);
      }
      // 닫지 못한 틈: 곡선이 곡면에서 떨어진 거리 × |q| × 길이 — 부피 어림 오차(3배)
      else if (q.dev > 0) extra += Math.abs(wk * h) * q.dev * hypot3(q.X[0]! - c[0], q.X[1]! - c[1], q.X[2]! - c[2]) * hypot3(q.X[3]!, q.X[4]!, q.X[5]!);
    }
    const err = Math.abs(kb[0]! - g7);
    if (err > Math.max(1e-12 * Math.abs(kb[0]!), this.tolAbs) && depth < KRONROD_DEPTH) {
      this.curvePiece(sg, T, A, mid, depth + 1);
      this.curvePiece(sg, T, mid, B, depth + 1);
      return;
    }
    for (let k = 0; k < FLUX; k++) out[k]! += kb[k]!;
    this.bound += (err + extra) / 3;
  }
}

/**
 * 삼각형으로 구한 면이 모서리 곡선과 만나는 틈 메우기: 경계 꺾인 선 토막(a → b, 면 경계 방향)과 곡선 구간 사이의 좁은 띠
 * X(σ,τ) = (1−τ)·(a + σ(b − a)) + τ·C(t(σ))의 흐름 값을 더한다(법선 X_τ × X_σ — 띠의 경계가 곡선 a→b, 꺾인 선 b→a가 되게).
 * 이웃 면이 곡선으로 적분되면 이 띠가 없을 때 겉면이 닫히지 않는다
 */
export function addSliverFlux(out: Float64Array, a: V3, b: V3, cv: BoundaryCurve, ta: number, tb: number, c: V3, sign = 1): void {
  const ex = b[0] - a[0], ey = b[1] - a[1], ez = b[2] - a[2];
  const T = tb - ta;
  for (const [x, gs] of G8) {
    const sg = (1 + x) / 2;
    const t = ta + T * sg;
    const [C, D] = pointD1(cv, t);
    const px = a[0] + ex * sg, py = a[1] + ey * sg, pz = a[2] + ez * sg;
    // X_τ = C − P(σ)
    const tx = C[0] - px, ty = C[1] - py, tz = C[2] - pz;
    for (const [y, gt] of G3) {
      const tau = (1 + y) / 2;
      // X_σ = (1−τ)(b − a) + τ·C'(t)·T
      const sx = (1 - tau) * ex + tau * D[0] * T;
      const sy = (1 - tau) * ey + tau * D[1] * T;
      const sz = (1 - tau) * ez + tau * D[2] * T;
      const nx = ty * sz - tz * sy;
      const ny = tz * sx - tx * sz;
      const nz = tx * sy - ty * sx;
      addFlux(out, (sign * gs * gt) / 4, px + tau * tx - c[0], py + tau * ty - c[1], pz + tau * tz - c[2], nx, ny, nz);
    }
  }
}

/** 흐름 값(기준점 c) → props 칸 [V, M(3), S(6), c(3), bound, how] */
export function fluxToProps(f: ArrayLike<number>, c: V3, bound: number, how: number): Float64Array {
  const p = new Float64Array(PROPS_LEN);
  p[0] = f[0]! / 3;
  for (let k = 1; k <= 3; k++) p[k] = f[k]! / 4;
  for (let k = 4; k <= 9; k++) p[k] = f[k]! / 5;
  p[10] = c[0];
  p[11] = c[1];
  p[12] = c[2];
  p[13] = bound;
  p[14] = how;
  return p;
}

/** 질량 속성(brep.ts FaceTableData.props) 단위 바꾸기: 부피·어림 오차 k³, 1차 모멘트 k⁴, 2차 모멘트 k⁵, 기준점 k */
export function scaleProps(p: Float64Array, k: number): Float64Array {
  const out = new Float64Array(p);
  out[0] = p[0]! * k ** 3;
  for (let i = 1; i <= 3; i++) out[i] = p[i]! * k ** 4;
  for (let i = 4; i <= 9; i++) out[i] = p[i]! * k ** 5;
  for (let i = 10; i <= 12; i++) out[i] = p[i]! * k;
  out[13] = p[13]! * k ** 3;
  return out;
}
