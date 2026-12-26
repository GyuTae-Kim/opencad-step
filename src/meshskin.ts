/**
 * 삼각형으로 적은 겉 둘이 같은지 가린다(569차 — 두 파일 견주기, 순수 · DOM 없음).
 *
 * 같은 겉도 파일마다 삼각형의 차례 · 꼭짓점을 함께 적었는지 · 평평한 면을 나눈 꼴이 다르다. 그래서 삼각형끼리 짝짓지 않고, 삼각형마다 상대의 겉이 허용 거리 안에서
 * 덮는 자리를 지워 남는 조각이 있는지 두 방향으로 본다(남은 조각이 곧 달라진 자리다). 같은 쪽을 보는 삼각형으로만 덮는다.
 *
 * 둥근 면을 다르게 나눈 두 겉은 정말 벌어져 있어, 그 벌어짐이 나눈 탓인지 따로 본다: 삼각형마다 이웃과 꺾인 만큼에서 그 자리의 곡면이 얼마나 부풀었을지 셈하고(rise),
 * 한쪽 꼭짓점(곡면 위의 점)이 상대 겉에서 떨어진 거리가 그 부푼 만큼이면 나눈 탓일 수 있다 — 같은지 다른지 삼각형만으로는 모른다(UNSURE).
 *
 * 길이는 모두 mm, 좌표는 모양 좌표.
 */
import { type Bvh, buildBvh } from 'opencad-viewer3d/bvh';
import { closestPtTri } from 'opencad-viewer3d/closest';
import { weldExact } from './analysis';
import { symEigen3 } from './app/physics';
import { add, addScaled, cross, dist, dot, hypot2, hypot3, identity, invert, len, type M4, mul, normalize, scale, sub, transformDir, transformPoint, type V3 } from './math';
import type { ItemPropsJob } from './propsjob';

/** 겉 하나. 좌표는 o에서 잰 값이다(먼 자리에 적은 부품도 자릿수를 잃지 않게) */
export interface Skin {
  o: V3;
  X: Float64Array;
  I: Uint32Array;
  /** 삼각형이 든 [바디, 면] */
  body: Uint32Array;
  face: Uint32Array;
  /** 삼각형의 바깥 단위 법선 · 넓이 · 가장 짧은 높이 */
  N: Float64Array;
  A: Float64Array;
  H: Float64Array;
  /** 꼭짓점 → 같은 자리의 점 번호, 그 점을 쓰는 삼각형들([at[v], at[v + 1])) */
  weld: Int32Array;
  at: Uint32Array;
  tris: Uint32Array;
  tree: Bvh;
  tol: number;
  /** 정확한 면을 이 앱이 나눈 삼각형이 들었다 */
  mine: boolean;
  bend?: Bend;
  /** 서로 다른 점들(좌표 번호) */
  points?: number[];
}
/**
 * 삼각형마다 변 셋(01 · 12 · 20)을 따라 겉이 휜 정도(TURNS마다 셋): 그쪽 곡률 × 변의 제곱(바깥으로 부풀면 양수). most는 곡면이 삼각형에서 가장 부푼 거리, slack은 나눈 탓에 달라질 수 있는 넓이
 */
interface Bend {
  k: Float32Array;
  /** 점마다 곡면이 그 점에서 떠 있는 거리의 어림: 둥근 면을 나눈 평평한 조각 가운데 더한 점은 곡면 위의 점이 아니다 */
  rise: Float32Array;
  most: number;
  slack: number;
  /** 휜 삼각형의 수 */
  count: number;
  /** 휜 삼각형인지 */
  bent: Uint8Array;
  /** 점마다 매끈한 면이 꺾이는지(1 꺾임 · 2 아님 · 0 아직 보지 않음) */
  ridge: Uint8Array;
}

const vert = (s: Skin, v: number): V3 => [s.X[v * 3]!, s.X[v * 3 + 1]!, s.X[v * 3 + 2]!];
const corner = (s: Skin, t: number, i: number): V3 => vert(s, s.I[t * 3 + i]!);
const triOf = (s: Skin, t: number): [V3, V3, V3] => [corner(s, t, 0), corner(s, t, 1), corner(s, t, 2)];
const normalOf = (s: Skin, t: number): V3 => [s.N[t * 3]!, s.N[t * 3 + 1]!, s.N[t * 3 + 2]!];
const det = (M: M4): number => dot(cross([M[0]!, M[1]!, M[2]!], [M[4]!, M[5]!, M[6]!]), [M[8]!, M[9]!, M[10]!]);

/** 바디들의 삼각형을 한 겉으로. 넓이가 없는 삼각형은 버린다 */
export function makeSkin(bodies: readonly { job: ItemPropsJob; xf: M4 }[], tol: number): Skin | null {
  let [nv, nt] = [0, 0];
  for (const { job } of bodies) [nv, nt] = [nv + job.P.length / 3, nt + job.I.length / 3];
  const [X, I, body, face] = [new Float64Array(nv * 3), new Uint32Array(nt * 3), new Uint32Array(nt), new Uint32Array(nt)];
  const [N, A, H] = [new Float64Array(nt * 3), new Float64Array(nt), new Float64Array(nt)];
  const [lo, hi]: V3[] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  let [v0, t0] = [0, 0];
  bodies.forEach(({ job, xf }, b) => {
    const n = job.P.length / 3;
    for (let i = 0; i < n; i++) {
      const p = transformPoint(xf, [job.P[i * 3]!, job.P[i * 3 + 1]!, job.P[i * 3 + 2]!]);
      for (let c = 0; c < 3; c++) {
        X[(v0 + i) * 3 + c] = p[c]!;
        [lo![c], hi![c]] = [Math.min(lo![c]!, p[c]!), Math.max(hi![c]!, p[c]!)];
      }
    }
    const back = det(xf) < 0;
    for (let f = 0; f + 1 < job.faceTri.length; f++) {
      const flip = back !== !!job.flips?.[f];
      for (let t = job.faceTri[f]!; t < job.faceTri[f + 1]!; t++) {
        for (let c = 0; c < 3; c++) I[t0 * 3 + c] = v0 + job.I[t * 3 + (flip && c ? 3 - c : c)]!;
        [body[t0], face[t0]] = [b, f];
        t0++;
      }
    }
    v0 += n;
  });
  const o: V3 = [0, 1, 2].map((c) => (lo![c]! + hi![c]!) / 2) as V3;
  if (!o.every(Number.isFinite)) return null;
  for (let i = 0; i < X.length; i++) X[i] = X[i]! - o[i % 3]!;
  const s = { o, X, I, body, face, N, A, H, tol, mine: bodies.some(({ job }) => job.chord > 0) } as Skin;
  nt = 0;
  for (let t = 0; t < t0; t++) {
    const [p, q, r] = triOf(s, t);
    const n = cross(sub(q, p), sub(r, p));
    const l = len(n);
    if (!(l > 0)) continue;
    for (let c = 0; c < 3; c++) [I[nt * 3 + c], N[nt * 3 + c]] = [I[t * 3 + c]!, n[c]! / l];
    [body[nt], face[nt], A[nt], H[nt]] = [body[t]!, face[t]!, l / 2, l / Math.max(dist(p, q), dist(q, r), dist(r, p))];
    nt++;
  }
  if (!nt) return null;
  Object.assign(s, { I: I.slice(0, nt * 3), body: body.slice(0, nt), face: face.slice(0, nt), N: N.slice(0, nt * 3), A: A.slice(0, nt), H: H.slice(0, nt) });
  const F = Float32Array.from(X);
  s.weld = weldExact(F);
  s.at = new Uint32Array(nv + 1);
  for (const v of s.I) s.at[s.weld[v]! + 1]!++;
  for (let i = 0; i < nv; i++) s.at[i + 1]! += s.at[i]!;
  const next = s.at.slice();
  s.tris = new Uint32Array(nt * 3);
  for (let i = 0; i < nt * 3; i++) s.tris[next[s.weld[s.I[i]!]!]++] = Math.floor(i / 3);
  s.tree = buildBvh('triangle', F, s.I);
  return s;
}

/** 겉의 넓이 · 무게중심 · C 기준 2차 모멘트 · C에서 가장 먼 거리 · 삼각형 둘레의 절반 합 · 부피(닫히지 않았으면 뜻이 없다)와 그 중심 */
export function weigh(s: Skin): { A: number; C: V3; S: [number, number, number, number, number, number]; R: number; rim: number; V: number; mid: V3 } {
  let [A, rim, V] = [0, 0, 0];
  let [M, W]: V3[] = [[0, 0, 0], [0, 0, 0]];
  const S = [0, 0, 0, 0, 0, 0];
  const nt = s.A.length;
  for (let t = 0; t < nt; t++) {
    const [p, q, r] = triOf(s, t);
    const [a, m] = [s.A[t]!, add(add(p, q), r)];
    A += a;
    M = addScaled(M!, m, a / 3);
    rim += (dist(p, q) + dist(q, r) + dist(r, p)) / 2;
    for (const [i, j, k] of [[0, 0, 0], [1, 1, 1], [2, 2, 2], [3, 0, 1], [4, 1, 2], [5, 2, 0]] as const) S[i]! += (a / 12) * (p[j]! * p[k]! + q[j]! * q[k]! + r[j]! * r[k]! + m[j]! * m[k]!);
    const v = dot(p, cross(q, r)) / 6;
    V += v;
    W = addScaled(W!, m, v / 4);
  }
  const c = scale(M!, 1 / A);
  let R = 0;
  for (const v of s.I) R = Math.max(R, dist(vert(s, v), c));
  return {
    A, C: add(c, s.o), R, rim, V: Math.abs(V), mid: V ? addScaled(s.o, W!, 1 / V) : add(c, s.o),
    S: [S[0]! - A * c[0] ** 2, S[1]! - A * c[1] ** 2, S[2]! - A * c[2] ** 2, S[3]! - A * c[0] * c[1], S[4]! - A * c[1] * c[2], S[5]! - A * c[2] * c[0]],
  };
}

// ───────────────────────── 둥근 면을 나눈 몫 ─────────────────────────

/** 이만큼까지 꺾인 이웃은 한 둥근 면을 나눈 것일 수 있다(여덟 조각으로 나눈 원의 45°까지) */
const SMOOTH = Math.cos((46 * Math.PI) / 180);
/** 평평한 면에서 둥근 면이 시작하는 자리의 꺾임(90° 필렛을 둘로 나눈 22.5°까지 — 45° 모따기는 둥근 면이 아니다) */
const START = Math.cos((24 * Math.PI) / 180);
/** 덜 꺾인 이웃(20° · 10°까지)만으로도 따로 어림한다: 꺾인 모서리(46°까지) 건너의 이웃이 섞였을 수 있다. 값은 꺾인 각의 사인 */
const TURNS = [1, 0.35, 0.18];
/** 그 어림 셋과, 이웃마다 꺾인 쪽으로 휜 정도의 가장 큰 것 하나 */
const WAYS = TURNS.length + 1;
const EACH = WAYS * 3;
/** 한 점의 둘레에서 살피는 삼각형 수 */
const FAN = 256;

/**
 * 삼각형마다 겉이 얼마나 휘었는지. 꼭짓점은 모두 곡면 위의 점이므로, 매끈하게 이어진 이웃들의 꼭짓점을 지나는 이차 곡면(이 삼각형의 세 꼭짓점에서 높이 0)을 가장 가깝게 맞춘다.
 * 높이는 ½Σλiλj·kij(λ는 무게중심 좌표)라 모르는 값이 변마다 하나씩 셋이다.
 * 이웃의 너비가 세 배 넘게 다르면 평평한 면과 필렛이 만나는 자리일 수 있다: 넓은 이웃은 경계의 기울기만 쓰고, 좁은 이웃은 그 이웃이 휜 대로 이 삼각형도 휘었을 때만 쓴다
 */
export function bendOf(s: Skin): Bend {
  if (s.bend) return s.bend;
  const nt = s.A.length;
  const { I, N, A, H, weld, at, tris, tol } = s;
  const first = new Float32Array(nt * EACH);
  let k = first;
  let [most, slack, count] = [0, 0, 0];
  // 이웃과 가장 꺾인 만큼과, 좁은 이웃이 있는지: 둘째 바퀴는 좁은 이웃이 있는 삼각형만 다시 본다(나머지는 이웃도 답도 첫 바퀴와 같다)
  const turned = new Float64Array(nt);
  const thin = new Uint8Array(nt);
  const seen = new Uint32Array(nt);
  const P = new Float64Array(9);
  const Q = new Float64Array(9);
  const side = new Float64Array(9);
  const fits = new Fit(s, P, side);
  /** 삼각형 t의 이웃들을 보아 휜 정도를 out에 적는다. 다시 적지 않았으면 false */
  const look = (t: number, again: boolean, out: Float32Array): boolean => {
    const mark = (again ? nt : 0) + t + 1;
    const n0 = N[t * 3]!;
    const n1 = N[t * 3 + 1]!;
    const n2 = N[t * 3 + 2]!;
    corners(s, t, P);
    const o0 = weld[I[t * 3]!]!;
    const o1 = weld[I[t * 3 + 1]!]!;
    const o2 = weld[I[t * 3 + 2]!]!;
    seen[t] = mark;
    for (let i = 0; i < 3; i++) for (let c = 0; c < 3; c++) side[i * 3 + c] = P[((i + 1) % 3) * 3 + c]! - P[i * 3 + c]!;
    fits.start(t);
    let bent = 0;
    let late = false;
    let c0 = 0;
    let c1 = 0;
    let c2 = 0;
    for (let w = 0; w < 3; w++) {
      const v = w === 0 ? o0 : w === 1 ? o1 : o2;
      const from = at[v]!;
      const to = at[v + 1]!;
      for (let j = from, step = Math.ceil((to - from) / FAN); j < to; j += step) {
        const g = tris[j]!;
        if (seen[g] === mark) continue;
        seen[g] = mark;
        const m0 = N[g * 3]!;
        const m1 = N[g * 3 + 1]!;
        const m2 = N[g * 3 + 2]!;
        const turn = n0 * m0 + n1 * m1 + n2 * m2;
        // 실오라기 같은 삼각형은 법선이 반올림에 흔들린다 — 꼭짓점만 쓴다
        const firm = Math.min(H[t]!, H[g]!) > 3 * tol;
        if (turn < SMOOTH && firm) continue;
        corners(s, g, Q);
        let e0 = m0 + n0 * -turn;
        let e1 = m1 + n1 * -turn;
        let e2 = m2 + n2 * -turn;
        // 꼭짓점이 허용 거리만큼 흔들려 생길 수 있는 꺾임은 꺾이지 않은 것이다
        let l = hypot3(e0, e1, e2);
        if (!(l > tol * (1 / H[t]! + 1 / H[g]!))) l = 0;
        const un = l ? 1 / l : 0;
        e0 *= un;
        e1 *= un;
        e2 *= un;
        const x = l ? width(P, e0, e1, e2) : 1;
        const y = l ? width(Q, e0, e1, e2) : 1;
        // 그쪽 곡률: 꺾인 각을 두 조각의 가운데 사이 거리로 나눈 것(넓은 이웃은 평평한 면이라 경계까지)
        const c = !l || !firm ? 0 : Math.asin(Math.min(1, l)) / Math.max(y > 3 * x ? x / 2 : (x + y) / 2, tol);
        if (x > 3 * y) {
          // 좁은 이웃: 평평한 면이면 그 이웃이 휜 것보다 훨씬 덜 떨어져 있다
          if (!again) {
            thin[t] = 1;
            continue;
          }
          const q = triOf(s, g);
          const m: V3 = [m0, m1, m2];
          const far = triOf(s, t).reduce((a, b) => (Math.abs(dot(sub(b, q[0]), m)) > Math.abs(dot(sub(a, q[0]), m)) ? b : a));
          const on = lambda(s, g, q, m, far);
          const want = TURNS.map((_, i) => height(first, g * EACH + i * 3, on)).reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a));
          if (!(Math.abs(want) > tol) || dot(sub(far, q[0]), m) / want < 0.5) continue;
          late = true;
        }
        const wide = y > 3 * x;
        if (wide && turn < START) continue;
        bent = Math.max(bent, l);
        // 이 삼각형의 꼭짓점이 아닌 점들. 넓은 이웃은 함께 쓰는 점(own)에서 경계의 기울기만큼만
        const mine = (i: number): boolean => {
          const u = weld[I[g * 3 + i]!]!;
          return u === o0 || u === o1 || u === o2;
        };
        const own = mine(0) ? 0 : mine(1) ? 3 : 6;
        for (let i = 0; i < 3; i++) {
          if (mine(i)) continue;
          let q0 = Q[i * 3]!;
          let q1 = Q[i * 3 + 1]!;
          let q2 = Q[i * 3 + 2]!;
          if (wide) {
            const a0 = Q[own]!;
            const a1 = Q[own + 1]!;
            const a2 = Q[own + 2]!;
            const p = q0 * e0 + q1 * e1 + q2 * e2;
            const q = a0 * e0 + a1 * e1 + a2 * e2;
            const f = Math.min(1, x / 4 / Math.max(1e-12, Math.max(p, q) - Math.min(p, q)));
            q0 = a0 + (q0 - a0) * f;
            q1 = a1 + (q1 - a1) * f;
            q2 = a2 + (q2 - a2) * f;
          }
          fits.add(l, q0, q1, q2);
        }
        if (!c) continue;
        const d0 = side[0]! * e0 + side[1]! * e1 + side[2]! * e2;
        const d1 = side[3]! * e0 + side[4]! * e1 + side[5]! * e2;
        const d2 = side[6]! * e0 + side[7]! * e1 + side[8]! * e2;
        c0 = Math.max(c0, c * (d0 * d0));
        c1 = Math.max(c1, c * (d1 * d1));
        c2 = Math.max(c2, c * (d2 * d2));
      }
    }
    if (again && !late) return false;
    turned[t] = bent;
    const o = t * EACH;
    fits.put(bent, out, o);
    out[o + TURNS.length * 3] = c0;
    out[o + TURNS.length * 3 + 1] = c1;
    out[o + TURNS.length * 3 + 2] = c2;
    // 부푼 거리가 허용 거리도 안 되면 평평한 면이다
    let flat = true;
    for (let i = o; flat && i < o + EACH; i++) flat = Math.abs(out[i]!) <= 8 * tol;
    if (flat) out.fill(0, o, o + EACH);
    return true;
  };
  for (let t = 0; t < nt; t++) look(t, false, first);
  if (thin.includes(1)) {
    k = first.slice();
    for (let t = 0; t < nt; t++) if (thin[t]) look(t, true, k);
  }
  const flags = new Uint8Array(nt);
  for (let t = 0; t < nt; t++) {
    for (let i = t * EACH; !flags[t] && i < (t + 1) * EACH; i++) if (k[i]) flags[t] = 1;
    count += flags[t]!;
    const bent = turned[t]!;
    if (!bent) continue;
    slack += (A[t]! * bent * bent) / 12;
    for (let i = 0; i < 3; i++) {
      const c = k[t * EACH + TURNS.length * 3 + i]!;
      most = Math.max(most, c / 6);
      // 곡면이 끝나는 변에 붙은 평평한 면은 현과 곡선 사이만큼 넓이가 다르다
      if (c > tol && across(s, t, i) < 0) slack += (c / 12) * dist(corner(s, t, i), corner(s, t, (i + 1) % 3));
    }
  }
  const rise = new Float32Array(weld.length);
  s.bend = { k, rise, most, slack, count, bent: flags, ridge: new Uint8Array(weld.length) };
  for (let t = 0; t < nt; t++)
    if (flags[t])
      for (let i = 0; i < 3; i++) {
        const [w, o] = [weld[I[t * 3 + i]!]!, t * EACH + TURNS.length * 3];
        // 조각 가운데 놓인 점이면 부푼 거리는 (꺾인 각 × 조각 너비) / 8, 이웃과 맞댄 반쪽에서 잰 휨의 1/4이다
        const c = Math.max(k[o + i]!, k[o + ((i + 2) % 3)]!) / 4;
        if (c > rise[w]! && !ridge(s, w)) rise[w] = c;
      }
  for (const v of rise) s.bend.most = Math.max(s.bend.most, v);
  return s.bend;
}
/** 삼각형 t의 점 셋을 잇달아 p에 적는다 */
function corners({ X, I }: Skin, t: number, p: Float64Array): void {
  for (let i = 0; i < 3; i++) {
    const v = I[t * 3 + i]! * 3;
    p[i * 3] = X[v]!;
    p[i * 3 + 1] = X[v + 1]!;
    p[i * 3 + 2] = X[v + 2]!;
  }
}
/** 삼각형(점 셋을 잇달아 적은 것)이 단위 방향으로 뻗은 폭 */
function width(p: Float64Array, x: number, y: number, z: number): number {
  const a = p[0]! * x + p[1]! * y + p[2]! * z;
  const b = p[3]! * x + p[4]! * y + p[5]! * z;
  const c = p[6]! * x + p[7]! * y + p[8]! * z;
  return Math.max(a, b, c) - Math.min(a, b, c);
}
/** 삼각형 t의 세 꼭짓점과 점들을 지나는 이차 곡면의 휨 셋을, 이웃이 꺾인 만큼(TURNS)마다 하나씩 함께 맞춘다 */
class Fit {
  /** TURNS마다 정규 방정식의 3×3 행렬과 오른쪽 셋 */
  private S = new Float64Array(TURNS.length * 12);
  /** 변마다 [가² · √2·가·나 · 나²]: 곡률 텐서(대칭, 셋)와 곱하면 그 변의 휨이다 */
  private E = new Float64Array(9);
  private t = 0;
  /** p는 삼각형의 점 셋, side는 변 셋(01 · 12 · 20)을 잇달아 적은 것(삼각형마다 다시 채워 쓴다) */
  constructor(private s: Skin, private p: Float64Array, private side: Float64Array) {}
  /** 삼각형 t를 맞추기 시작한다 */
  start(t: number): void {
    const { s, side, E } = this;
    this.t = t;
    this.S.fill(0);
    const l = hypot3(side[0]!, side[1]!, side[2]!);
    const x0 = l > 0 ? side[0]! / l : 0;
    const x1 = l > 0 ? side[1]! / l : 0;
    const x2 = l > 0 ? side[2]! / l : 0;
    const n0 = s.N[t * 3]!;
    const n1 = s.N[t * 3 + 1]!;
    const n2 = s.N[t * 3 + 2]!;
    const y0 = n1 * x2 - n2 * x1;
    const y1 = n2 * x0 - n0 * x2;
    const y2 = n0 * x1 - n1 * x0;
    const size = 1 / Math.max(l, hypot3(side[3]!, side[4]!, side[5]!), hypot3(side[6]!, side[7]!, side[8]!));
    for (let i = 0; i < 9; i += 3) {
      const a = (side[i]! * x0 + side[i + 1]! * x1 + side[i + 2]! * x2) * size;
      const b = (side[i]! * y0 + side[i + 1]! * y1 + side[i + 2]! * y2) * size;
      E[i] = a * a;
      E[i + 1] = Math.SQRT2 * a * b;
      E[i + 2] = b * b;
    }
  }
  /** l만큼 꺾인 이웃의 점 하나 */
  add(l: number, q0: number, q1: number, q2: number): void {
    const { s, t, p, side, E, S } = this;
    const n0 = s.N[t * 3]!;
    const n1 = s.N[t * 3 + 1]!;
    const n2 = s.N[t * 3 + 2]!;
    const f = 1 / (2 * s.A[t]!);
    // 무게중심 좌표(lambda와 같은 셈)
    const b0 = q0 - p[3]!;
    const b1 = q1 - p[4]!;
    const b2 = q2 - p[5]!;
    const x = ((side[4]! * b2 - side[5]! * b1) * n0 + (side[5]! * b0 - side[3]! * b2) * n1 + (side[3]! * b1 - side[4]! * b0) * n2) * f;
    const c0 = q0 - p[6]!;
    const c1 = q1 - p[7]!;
    const c2 = q2 - p[8]!;
    const y = ((side[7]! * c2 - side[8]! * c1) * n0 + (side[8]! * c0 - side[6]! * c2) * n1 + (side[6]! * c1 - side[7]! * c0) * n2) * f;
    const z = 1 - x - y;
    const xy = x * y;
    const yz = y * z;
    const zx = z * x;
    const u = E[0]! * xy + E[3]! * yz + E[6]! * zx;
    const v = E[1]! * xy + E[4]! * yz + E[7]! * zx;
    const w = E[2]! * xy + E[5]! * yz + E[8]! * zx;
    // 삼각형에 바짝 붙은 점은 반올림에 흔들린다
    const sum = Math.abs(xy) + Math.abs(yz) + Math.abs(zx) + 0.1;
    const g = 1 / (sum * sum);
    // 세 꼭짓점이 허용 거리만큼 흔들리면 먼 점의 높이는 그만큼 곱으로 흔들린다
    const up = (q0 - p[0]!) * n0 + (q1 - p[1]!) * n1 + (q2 - p[2]!) * n2;
    const h = Math.abs(up) > s.tol * (1 + Math.abs(x) + Math.abs(y) + Math.abs(z)) ? 2 * up : 0;
    const gu = g * u;
    const gv = g * v;
    const gw = g * w;
    for (let k = 0; k < TURNS.length && l <= TURNS[k]!; k++) {
      const o = k * 12;
      S[o] = S[o]! + gu * u;
      S[o + 1] = S[o + 1]! + gu * v;
      S[o + 2] = S[o + 2]! + gu * w;
      S[o + 3] = S[o + 3]! + gv * u;
      S[o + 4] = S[o + 4]! + gv * v;
      S[o + 5] = S[o + 5]! + gv * w;
      S[o + 6] = S[o + 6]! + gw * u;
      S[o + 7] = S[o + 7]! + gw * v;
      S[o + 8] = S[o + 8]! + gw * w;
      S[o + 9] = S[o + 9]! + gu * h;
      S[o + 10] = S[o + 10]! + gv * h;
      S[o + 11] = S[o + 11]! + gw * h;
    }
  }
  /** out의 at부터 TURNS마다 셋씩 적는다. 점들이 정하지 못하는 쪽은 휘지 않은 것으로 본다(원기둥의 축 방향). bent는 가장 꺾인 이웃 */
  put(bent: number, out: Float32Array, at: number): void {
    const { S, E } = this;
    for (let k = 0; k < TURNS.length; k++) {
      // 이웃이 모두 덜 꺾였으면 앞의 것과 같은 점들이다
      if (k && bent <= TURNS[k]!) {
        for (let i = 0; i < 3; i++) out[at + k * 3 + i] = out[at + k * 3 - 3 + i]!;
        continue;
      }
      const o = k * 12;
      const e = 1e-5 * (S[o]! + S[o + 4]! + S[o + 8]!);
      if (!(e > 0)) continue;
      const a: V3 = [S[o]! + e, S[o + 1]!, S[o + 2]!];
      const b: V3 = [S[o + 3]!, S[o + 4]! + e, S[o + 5]!];
      const c: V3 = [S[o + 6]!, S[o + 7]!, S[o + 8]! + e];
      const r: V3 = [S[o + 9]!, S[o + 10]!, S[o + 11]!];
      const ab = cross(a, b);
      const d = dot(ab, c);
      const [u, v, w] = [dot(cross(b, c), r) / d, dot(cross(c, a), r) / d, dot(ab, r) / d];
      for (let i = 0; i < 3; i++) {
        const x = E[i * 3]! * u + E[i * 3 + 1]! * v + E[i * 3 + 2]! * w;
        out[at + k * 3 + i] = Math.abs(x) > 1e-9 ? x : 0;
      }
    }
  }
}
/** 삼각형 t의 평면에 내린 점 q의 무게중심 좌표(밖이면 음수도 된다) */
const lambda = (s: Skin, t: number, p: readonly [V3, V3, V3], n: V3, q: V3): V3 => {
  const c = 1 / (2 * s.A[t]!);
  const [x, y] = [dot(cross(sub(p[2], p[1]), sub(q, p[1])), n) * c, dot(cross(sub(p[0], p[2]), sub(q, p[2])), n) * c];
  return [x, y, 1 - x - y];
};
const height = (k: Float32Array, at: number, [x, y, z]: V3): number => (x * y * k[at]! + y * z * k[at + 1]! + z * x * k[at + 2]!) / 2;
/** 삼각형 t의 변 i 건너에 매끈하게 이어진 이웃(없으면 −1) */
function across(s: Skin, t: number, i: number): number {
  const [a, b] = [s.weld[s.I[t * 3 + i]!]!, s.weld[s.I[t * 3 + ((i + 1) % 3)]!]!];
  const [v, w] = s.at[a + 1]! - s.at[a]! <= s.at[b + 1]! - s.at[b]! ? [a, b] : [b, a];
  const n = normalOf(s, t);
  for (let j = s.at[v]!; j < s.at[v + 1]!; j++) {
    const g = s.tris[j]!;
    if (g !== t && [0, 1, 2].some((c) => s.weld[s.I[g * 3 + c]!] === w) && dot(n, normalOf(s, g)) >= SMOOTH) return g;
  }
  return -1;
}
/** 삼각형 t 위의 점 q에서 곡면이 부푼 거리의 어림 가운데 가장 큰 것. 곡면 위의 꼭짓점에서는 0이다 */
function swell(s: Skin, t: number, q: V3): number {
  const l = lambda(s, t, triOf(s, t), normalOf(s, t), q).map((v) => Math.min(1, Math.max(0, v))) as V3;
  const { k, rise } = bendOf(s);
  let most = l.reduce((m, v, i) => m + v * rise[s.weld[s.I[t * 3 + i]!]!]!, 0);
  for (let i = 0; i < WAYS; i++) most = Math.max(most, Math.abs(height(k, t * EACH + i * 3, l)));
  return most;
}

/** p가 삼각형 t의 곡면이 부푼 쪽의 반대에 있는지. 매끈하게 이어진 이웃들이 한쪽으로만 꺾였을 때만 안다 */
function sunk(s: Skin, { t, d, q }: Hit, p: V3): boolean {
  const n = normalOf(s, t);
  const up = dot(sub(p, q), n);
  if (Math.abs(up) < 0.9 * d) return false;
  let [lo, hi] = [0, 0];
  for (let i = 0; i < 3; i++) {
    const g = across(s, t, i);
    if (g < 0) continue;
    for (const v of triOf(s, g)) {
      const h = dot(sub(v, corner(s, t, 0)), n);
      [lo, hi] = [Math.min(lo, h), Math.max(hi, h)];
    }
  }
  // 이웃이 아래로 꺾였으면 바깥으로 부푼 면이다
  const e = 2 * s.tol;
  return up > 0 ? hi > e && lo > -e : lo < -e && hi < e;
}
/** 점 w에서 매끈한 면이 꺾이는지(평평한 조각 위에 더한 점은 곡면 위의 점이 아닐 수 있다) */
function ridge(s: Skin, w: number): boolean {
  const memo = bendOf(s).ridge;
  if (memo[w]) return memo[w] === 1;
  let first = -1;
  const end = Math.min(s.at[w + 1]!, s.at[w]! + FAN);
  for (let j = s.at[w]!; first < 0 && j < end; j++) if (s.H[s.tris[j]!]! > 3 * s.tol && bent(s, s.tris[j]!)) first = s.tris[j]!;
  let is = false;
  for (let j = s.at[w]!; first >= 0 && !is && j < end; j++) {
    const [t, N] = [s.tris[j]!, s.N];
    if (!(s.H[t]! > 3 * s.tol)) continue;
    const c = N[first * 3]! * N[t * 3]! + N[first * 3 + 1]! * N[t * 3 + 1]! + N[first * 3 + 2]! * N[t * 3 + 2]!;
    is = c > SMOOTH && c < 1 - 1e-5;
  }
  memo[w] = is ? 1 : 2;
  return is;
}

// ───────────────────────── 가까운 삼각형 ─────────────────────────

/** 상자가 겹치는 삼각형마다(상자는 이 겉의 좌표). side를 주면 그 평면의 여유 밖인 것은 건너뛴다. each가 참이면 멈춘다 */
function within(s: Skin, lo: V3, hi: V3, side: { n: V3; d: number; e: number } | null, each: (t: number) => boolean): boolean {
  const { box, node, order } = s.tree;
  const stack = [0];
  while (stack.length) {
    const i = stack.pop()!;
    const b = i * 6;
    const x0 = box[b]!;
    const y0 = box[b + 1]!;
    const z0 = box[b + 2]!;
    const x1 = box[b + 3]!;
    const y1 = box[b + 4]!;
    const z1 = box[b + 5]!;
    if (x0 > hi[0] || y0 > hi[1] || z0 > hi[2] || x1 < lo[0] || y1 < lo[1] || z1 < lo[2]) continue;
    if (side) {
      const { n, d, e } = side;
      const c = -d + (n[0] * (x0 + x1)) / 2 + (n[1] * (y0 + y1)) / 2 + (n[2] * (z0 + z1)) / 2;
      if (Math.abs(c) > e + (Math.abs(n[0]) * (x1 - x0)) / 2 + (Math.abs(n[1]) * (y1 - y0)) / 2 + (Math.abs(n[2]) * (z1 - z0)) / 2) continue;
    }
    const a = node[i * 2]!;
    const count = node[i * 2 + 1]!;
    if (count) {
      for (let j = a; j < a + count; j++) if (each(order[j]!)) return true;
    } else if (a !== 0xffffffff) stack.push(a, a + 1);
  }
  return false;
}
/** p에서 r 안에 겉이 있는지 */
const reaches = (s: Skin, p: V3, r: number): boolean => nearest(s, p, r, 0, null, true).hits.length > 0;
/** 가까운 삼각형을 찾은 횟수 */
let work = 0;
interface Hit {
  t: number;
  d: number;
  q: V3;
}
/** p에서 r 안의 가장 가까운 거리(없으면 Infinity)와, 그보다 more까지 먼 것. any면 r 안의 것을 하나 찾는 대로 끝낸다 */
function nearest(s: Skin, p: V3, r: number, more: number, only?: ((t: number) => boolean) | null, any = false): { d: number; hits: Hit[] } {
  work++;
  const { box, node, order } = s.tree;
  const { X, I, N } = s;
  const [p0, p1, p2] = p;
  let best = r;
  const hits: Hit[] = [];
  // 나무의 상자는 float32로 반올림한 것이다
  const e = s.tol * 0.1;
  const far = (i: number): number => {
    const b = i * 6;
    const x = Math.max(box[b]! - p0, p0 - box[b + 3]!);
    const y = Math.max(box[b + 1]! - p1, p1 - box[b + 4]!);
    const z = Math.max(box[b + 2]! - p2, p2 - box[b + 5]!);
    const d = (x > 0 ? x * x : 0) + (y > 0 ? y * y : 0) + (z > 0 ? z * z : 0);
    return d ? Math.sqrt(d) * (1 - 1e-6) - e : 0;
  };
  // [상자, 거리]를 번갈아
  const stack = [0, far(0)];
  while (stack.length) {
    const d0 = stack.pop()!;
    const i = stack.pop()!;
    if (d0 > best + more) continue;
    const a = node[i * 2]!;
    const count = node[i * 2 + 1]!;
    if (count) {
      for (let j = a; j < a + count; j++) {
        const t = order[j]!;
        if (only && !only(t)) continue;
        // 삼각형의 평면이 이미 멀면 볼 것 없다
        const n = t * 3;
        const c = I[n]! * 3;
        if (Math.abs((p0 - X[c]!) * N[n]! + (p1 - X[c + 1]!) * N[n + 1]! + (p2 - X[c + 2]!) * N[n + 2]!) > best + more + e) continue;
        const q = closestPtTri(p, corner(s, t, 0), corner(s, t, 1), corner(s, t, 2));
        const d = dist(p, q);
        if (d > best + more) continue;
        hits.push({ t, d, q });
        if (any) return { d, hits };
        best = Math.min(best, d);
      }
    } else if (a !== 0xffffffff) {
      const x = far(a);
      const y = far(a + 1);
      // 이미 먼 상자는 쌓지 않는다
      const m = best + more;
      if (x < y) {
        if (y <= m) stack.push(a + 1, y);
        if (x <= m) stack.push(a, x);
      } else {
        if (x <= m) stack.push(a, x);
        if (y <= m) stack.push(a + 1, y);
      }
    }
  }
  return { d: hits.length ? best : Infinity, hits: hits.filter((h) => h.d <= best + more) };
}

// ───────────────────────── 덮이지 않은 조각 ─────────────────────────

/** 평면 위의 볼록 다각형 x, y, x, y … */
type Poly = number[];
const areaOf = (p: Poly): number => {
  let s = 0;
  for (let i = 2; i + 3 < p.length; i += 2) s += (p[i]! - p[0]!) * (p[i + 3]! - p[1]!) - (p[i + 1]! - p[1]!) * (p[i + 2]! - p[0]!);
  return s / 2;
};
/** a·x + b·y + c ≥ 0인 쪽. rest를 주면 반대쪽을 거기 담는다. 모두 그쪽이면 p 그대로(반대쪽은 비어 있다) */
function clip(p: Poly, a: number, b: number, c: number, rest?: Poly): Poly {
  const n = p.length;
  let [some, all] = [false, true];
  for (let i = 0; i < n; i += 2) {
    const d = a * p[i]! + b * p[i + 1]! + c;
    if (d >= 0) some = true;
    else all = false;
  }
  if (all) return p;
  const out: Poly = [];
  if (!some && !rest) return out;
  let x = p[n - 2]!;
  let y = p[n - 1]!;
  let d = a * x + b * y + c;
  // 앞 점과 다음 점 사이에서 자르므로, 마지막 변의 자른 점은 끝에 둔다
  const last: Poly = [];
  for (let i = 0; i < n; i += 2) {
    const u = p[i]!;
    const v = p[i + 1]!;
    const e = a * u + b * v + c;
    if (d * e < 0) {
      const s = x + ((u - x) * d) / (d - e);
      const t = y + ((v - y) * d) / (d - e);
      if (!i) last.push(s, t);
      else {
        out.push(s, t);
        rest?.push(s, t);
      }
    }
    if (e >= 0) out.push(u, v);
    if (e <= 0) rest?.push(u, v);
    x = u;
    y = v;
    d = e;
  }
  if (last.length) {
    out.push(last[0]!, last[1]!);
    rest?.push(last[0]!, last[1]!);
  }
  return out;
}
/** 볼 만한 조각인지: 평균 너비가 허용 거리의 1/5보다 넓다 */
const real = (p: Poly, eps: number): boolean => {
  if (p.length < 6) return false;
  const l = boxOf(p);
  return areaOf(p) > 0.2 * eps * Math.hypot(l[2] - l[0], l[3] - l[1]);
};
const boxOf = (p: Poly): [number, number, number, number] => {
  const l: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i += 2) {
    l[0] = Math.min(l[0], p[i]!);
    l[1] = Math.min(l[1], p[i + 1]!);
    l[2] = Math.max(l[2], p[i]!);
    l[3] = Math.max(l[3], p[i + 1]!);
  }
  return l;
};
/** 덮개 하나: 반평면들(그 안이 덮인 자리, a · b · c를 잇달아)과 둘러싼 상자 */
interface Lid {
  h: number[];
  box: [number, number, number, number];
}
const apart = (a: Lid['box'], b: Lid['box']): boolean => a[0] > b[2] || b[0] > a[2] || a[1] > b[3] || b[1] > a[3];
/** 조각들에서 덮개들을 지우고 남은 것 */
function strip(start: Poly[], lids: readonly Lid[], eps: number, depth = 0): Poly[] {
  // 덮개가 많으면 조각을 반으로 나눠 저마다 닿는 것만(한 점에 모인 덮개는 나눠도 줄지 않는다)
  if (lids.length > 48 && depth < 24)
    return start.flatMap((p) => {
      const l = boxOf(p);
      const on = lids.filter((x) => !apart(x.box, l));
      if (on.length <= 48 || (depth && on.length > 0.8 * lids.length)) return strip([p], on, eps, 24);
      const wide = l[2] - l[0] > l[3] - l[1];
      const m = wide ? (l[0] + l[2]) / 2 : (l[1] + l[3]) / 2;
      return ([1, -1] as const).flatMap((s) => {
        const q = clip(p, wide ? s : 0, wide ? 0 : s, -s * m);
        return q.length < 6 ? [] : strip([q], on, eps, depth + 1);
      });
    });
  let left = start.map((p) => ({ p, box: boxOf(p) }));
  const cut: Poly[] = [];
  for (const { h, box } of lids) {
    if (!left.length) break;
    // 덮개가 조각에 닿지 않으면 배열을 새로 만들지 않는다
    let next: typeof left | null = null;
    for (let i = 0; i < left.length; i++) {
      const x = left[i]!;
      cut.length = 0;
      let q = x.p;
      if (!apart(x.box, box))
        for (let j = 0; j < h.length && q.length >= 6; j += 3) {
          const rest: Poly = [];
          q = clip(q, h[j]!, h[j + 1]!, h[j + 2]!, rest);
          cut.push(rest);
        }
      // 덮개가 덮은 데가 없으면 조각은 그대로다
      if (!cut.length || q.length < 6 || !(areaOf(q) > 0)) {
        next?.push(x);
        continue;
      }
      next ??= left.slice(0, i);
      for (const p of cut) if (real(p, eps)) next.push({ p, box: boxOf(p) });
    }
    if (next) left = next;
  }
  return left.map((x) => x.p);
}

/** 상대에게 덮이지 않은 삼각형 하나: 남은 조각들(상대 좌표)과, 조각이 없이 반대쪽을 보는 삼각형으로만 덮였는지 */
interface Bare {
  t: number;
  parts: V3[][];
  /** 뒤집혀 덮인 넓이 */
  back: number;
}
/** 삼각형을 가장 긴 변을 따라 열여섯 토막으로 */
function chop(p: readonly [V3, V3, V3]): V3[][] {
  const i = [0, 1, 2].reduce((m, j) => (dist(p[j]!, p[(j + 1) % 3]!) > dist(p[m]!, p[(m + 1) % 3]!) ? j : m), 0);
  const [a, b, c] = [p[i]!, p[(i + 1) % 3]!, p[(i + 2) % 3]!];
  const e = sub(b, a);
  // 긴 변에 내린 꼭대기의 자리에서 폭이 가장 넓다
  const top = Math.min(1, Math.max(0, dot(sub(c, a), e) / dot(e, e)));
  const cut = (f: number): [V3, V3] => [addScaled(a, e, f), f < top ? addScaled(a, sub(c, a), f / top) : addScaled(b, sub(c, b), top < 1 ? (1 - f) / (1 - top) : 0)];
  const at = [...Array.from({ length: 17 }, (_, k) => k / 16).filter((f) => Math.abs(f - top) > 1e-6), top].sort((x, y) => x - y);
  return at.slice(1).map((f, k) => {
    const [[q, r], [s, t]] = [cut(at[k]!), cut(f)];
    return [q, s, t, r];
  });
}
/** 삼각형 t의 i째 꼭짓점과 p의 거리 */
const gap = (s: Skin, t: number, i: number, p: V3): number => {
  const v = s.I[t * 3 + i]! * 3;
  return hypot3(p[0] - s.X[v]!, p[1] - s.X[v + 1]!, p[2] - s.X[v + 2]!);
};
/** a의 삼각형마다 b의 겉이 eps 안에서 덮는지. M은 a의 좌표 → b의 좌표(둘 다 o에서 잰 것). each가 참이면 멈춘다 */
function uncovered(a: Skin, b: Skin, M: M4, eps: number, each: (x: Bare) => boolean): boolean {
  const nt = a.A.length;
  for (let t = 0; t < nt; t++) {
    const p = triOf(a, t).map((x) => transformPoint(M, x)) as [V3, V3, V3];
    // 허용 거리만큼 좁은 삼각형은 법선이 반올림에 흔들린다 — 자리만 본다
    if (a.H[t]! < 3 * eps) {
      const off = (q: readonly V3[]): boolean => [...q, scale(q.reduce(add), 1 / q.length)].some((x) => !reaches(b, x, eps));
      // 길게 뻗은 것은 토막을 내 덮이지 않은 데만
      if (!off(p)) continue;
      const parts = chop(p).filter(off);
      if (each({ t, parts: parts.length ? parts : [p], back: 0 })) return true;
      continue;
    }
    const n = transformDir(M, normalOf(a, t));
    const pad = eps * 1.01;
    const lo = [0, 1, 2].map((c) => Math.min(p[0][c]!, p[1][c]!, p[2][c]!) - pad) as V3;
    const hi = [0, 1, 2].map((c) => Math.max(p[0][c]!, p[1][c]!, p[2][c]!) + pad) as V3;
    const near: number[] = [];
    const twin = (u: number): boolean => {
      for (let k = 0; k < 3; k++) {
        let i = 0;
        while (i < 3 && gap(b, u, (i + k) % 3, p[i]!) <= eps) i++;
        if (i === 3) return true;
      }
      return false;
    };
    if (within(b, lo, hi, { n, d: dot(n, p[0]), e: pad }, (u) => twin(u) || (near.push(u), false))) continue;
    const x = normalize(sub(p[1], p[0]));
    const y = cross(n, x);
    const o = p[0];
    const flat = (q: V3): V3 => {
      const a = q[0] - o[0];
      const b = q[1] - o[1];
      const c = q[2] - o[2];
      return [a * x[0] + b * x[1] + c * x[2], a * y[0] + b * y[1] + c * y[2], a * n[0] + b * n[1] + c * n[2]];
    };
    const span = boxOf(p.flatMap((q) => flat(q).slice(0, 2)));
    const lidsOf = (side: 1 | -1): Lid[] => {
      const out: Lid[] = [];
      for (const u of near) {
        if ((n[0] * b.N[u * 3]! + n[1] * b.N[u * 3 + 1]! + n[2] * b.N[u * 3 + 2]!) * side < 0.5) continue;
        const q0 = flat(corner(b, u, side < 0 ? 2 : 0));
        const q1 = flat(corner(b, u, 1));
        const q2 = flat(corner(b, u, side < 0 ? 0 : 2));
        const low = Math.min(q0[2], q1[2], q2[2]);
        const top = Math.max(q0[2], q1[2], q2[2]);
        if (low > eps || top < -eps) continue;
        // 뾰족한 모서리는 여유만큼 넓힌 변이 더 멀리 만난다 — 그 몫은 폭이 여유의 두 배 안이다
        const box: Lid['box'] = [Math.min(q0[0], q1[0], q2[0]) - eps, Math.min(q0[1], q1[1], q2[1]) - eps, Math.max(q0[0], q1[0], q2[0]) + eps, Math.max(q0[1], q1[1], q2[1]) + eps];
        if (apart(box, span)) continue;
        const h: number[] = [];
        const wall = (e: V3, f: V3): void => {
          const l = hypot2(f[0] - e[0], f[1] - e[1]);
          const c = -(f[1] - e[1]) / l;
          const d = (f[0] - e[0]) / l;
          h.push(c, d, eps - c * e[0] - d * e[1]);
        };
        wall(q0, q1);
        wall(q1, q2);
        wall(q2, q0);
        // 실오라기 같은 삼각형을 옆에서 본 것
        if (!Number.isFinite(h[2]! + h[5]! + h[8]!)) continue;
        // 기운 삼각형은 평면에서 eps 안인 자리만 덮는다
        if (low < -eps || top > eps) {
          const m = cross(sub(q1, q0), sub(q2, q0));
          const c = -m[0] / m[2];
          const d = -m[1] / m[2];
          const e = q0[2] - c * q0[0] - d * q0[1];
          h.push(-c, -d, eps - e, c, d, eps + e);
        }
        out.push({ h, box });
      }
      return out;
    };
    const whole = p.flatMap((q) => flat(q).slice(0, 2));
    let left = strip([whole], lidsOf(1), eps);
    if (!left.length) continue;
    let back = 0;
    const turned = lidsOf(-1);
    if (turned.length) {
      const rest = strip(left, turned, eps);
      back = left.reduce((s, q) => s + areaOf(q), 0) - rest.reduce((s, q) => s + areaOf(q), 0);
      left = rest;
    }
    const parts = left.map((q) => Array.from({ length: q.length / 2 }, (_, i) => addScaled(addScaled(p[0], x, q[i * 2]!), y, q[i * 2 + 1]!)));
    if ((parts.length || back > 0.2 * eps * a.H[t]!) && each({ t, parts, back })) return true;
  }
  return false;
}

// ───────────────────────── 겹쳐 놓은 두 겉 ─────────────────────────

/** o에서 잰 좌표끼리의 옮김 */
const local = (a: Skin, b: Skin, T: M4 | null): M4 => {
  const M = T ? T.slice() : identity();
  const t = sub(transformPoint(M, a.o), b.o);
  [M[12], M[13], M[14]] = t;
  return M;
};
/** 삼각형과 꼭짓점을 같은 차례로 적었고 자리도 같다 */
function alike(a: Skin, b: Skin, M: M4, eps: number): boolean {
  if (a.I.length !== b.I.length) return false;
  for (let i = 0; i < a.I.length; i++) if (!(dist(transformPoint(M, vert(a, a.I[i]!)), vert(b, b.I[i]!)) <= eps)) return false;
  return true;
}
/** 나눈 탓에 벌어질 수 있는 거리의 여유: 그 자리 곡면이 부푼 거리의 몇 배까지 */
const LOOSE = 3;
/** 한쪽이 정확한 면일 때 더 주는 몫(그 삼각형이 가장 부푼 거리에 대한): 이 앱은 자유 곡면의 테두리 바로 안쪽에 점을 한 줄 더 두어, 테두리의 현까지 가파른 실오라기 삼각형이 생긴다 */
const INSET = 0.1;
/**
 * 둥근 면을 다르게 나눈 두 겉은 어디서든 허용 거리의 이만큼까지 벌어질 수 있다고 본다: 부푼 거리가 허용 거리만 한 작은 필렛은 휜 정도를 어림할 수 없고(평평한 것으로 본다),
 * 두 겉의 몫을 더하면 허용 거리를 넘는다
 */
const FAINT = 3;
/** 점 w에 닿은 매끈한 이웃끼리 꺾여 있는지(좌표의 반올림이 만든 꺾임은 빼고) */
function wavy(s: Skin, w: number): boolean {
  const fan = [...s.tris.subarray(s.at[w]!, s.at[w + 1]!)].slice(0, FAN).filter((t) => s.H[t]! > s.tol);
  return fan.some((t, i) => fan.some((g, j) => {
    const c = j > i ? dot(normalOf(s, t), normalOf(s, g)) : 1;
    return c > SMOOTH && Math.sqrt(Math.max(0, 1 - c * c)) > 0.02 + 0.2 * s.tol * (1 / s.H[t]! + 1 / s.H[g]!);
  }));
}
/** 어디서든 벌어질 수 있는 거리: 꺾인 자리의 점 열에 하나 넘게가 상대의 점이 아니면 둥근 면을 다르게 나눈 것이다 */
function leastOf(a: Skin, b: Skin, M: M4, back: M4, eps: number): number {
  const wide = FAINT * eps;
  let [n, lost] = [0, 0];
  for (const [x, y, P] of [[a, b, M], [b, a, back]] as const)
    for (const v of points(x)) {
      if (!wavy(x, x.weld[v]!)) continue;
      n++;
      const p = transformPoint(P, vert(x, v));
      if (!nearest(y, p, wide, eps).hits.some((h) => triOf(y, h.t).some((q) => dist(p, q) <= wide))) lost++;
    }
  return lost > 0.1 * n ? wide : eps;
}
/** 삼각형 t에서 곡면이 가장 부푼 거리의 어림(변의 가운데) */
function peak(s: Skin, t: number): number {
  let m = 0;
  for (let i = t * EACH; i < (t + 1) * EACH; i++) m = Math.max(m, Math.abs(bendOf(s).k[i]!) / 8);
  return m;
}
/** 점 p가 b의 겉에서 떨어진 거리. 그 자리에서 두 곡면이 부푼 만큼(own은 p가 놓인 겉의 몫, inset은 삼각형마다 더 주는 몫)을 넘으면 −1. least까지는 늘 된다(leastOf) */
function offCurve(b: Skin, p: V3, own: number, eps: number, inset: number, least: number): number {
  const r = Math.max(least, eps + LOOSE * (own + bendOf(b).most));
  const { d, hits } = nearest(b, p, r, eps);
  const ok = (t: number, d: number, q: V3): boolean => d <= eps + LOOSE * (own + swell(b, t, q) + (inset && inset * peak(b, t)));
  if (d <= least) return d;
  if (hits.some((h) => ok(h.t, h.d, h.q))) return d;
  if (!hits.length || hits.some((h) => bent(b, h.t) && Math.abs(dot(sub(p, h.q), normalOf(b, h.t))) > d / 2)) return -1;
  // 곁의 평평한 면이 더 가까우면 그 너머의 둥근 면까지
  const at = (t: number): boolean => {
    const q = closestPtTri(p, ...triOf(b, t));
    return ok(t, dist(p, q), q);
  };
  return within(b, [p[0] - r, p[1] - r, p[2] - r], [p[0] + r, p[1] + r, p[2] + r], null, at) ? d : -1;
}
/** a의 덮이지 않은 삼각형이 둥근 면을 다르게 나눈 탓일 수 있으면 두 겉이 벌어진 거리, 아니면 −1. M은 a → b, back은 b → a, seen은 이미 본 a의 꼭짓점 */
function byFacets(a: Skin, b: Skin, M: M4, back: M4, { t, parts }: Bare, eps: number, seen: Map<number, number>, least = eps): number {
  if (least <= eps && !bendOf(a).most && !bendOf(b).most) return -1;
  let gap = 0;
  const inset = a.mine !== b.mine ? INSET : 0;
  for (let i = 0; i < 3; i++) {
    const v = a.weld[a.I[t * 3 + i]!]!;
    const p = transformPoint(M, corner(a, t, i));
    // 넓은 평면 조각은 조각에 닿는 꼭짓점만(먼 꼭짓점은 다른 구멍의 것이다)
    if (!bent(a, t) && !parts.some((q) => q.some((x) => dist(x, p) <= 2 * eps))) continue;
    const r = seen.get(v) ?? offCurve(b, p, bendOf(a).rise[v]!, eps, inset, least);
    seen.set(v, r);
    if (r < 0) return -1;
    gap = Math.max(gap, r);
  }
  for (const q of parts)
    for (const p of [...q, scale(q.reduce(add), 1 / q.length)]) {
      const x = transformPoint(back, p);
      let own = bent(a, t) ? swell(a, t, x) : 0;
      let d = own ? offCurve(b, p, own, eps, inset, least) : -1;
      if (d < 0) {
        // 평평한 면의 조각과 더 휜 면 곁의 조각은 곁의 둥근 면을 나눈 몫만큼
        own = nearest(a, x, 2 * bendOf(a).most, eps, (u) => bent(a, u) && u !== t).hits.reduce((m, h) => Math.max(m, swell(a, h.t, h.q)), own);
        d = offCurve(b, p, own, eps, inset, least);
      }
      if (d < 0) return -1;
      gap = Math.max(gap, d);
    }
  return gap;
}
/** 휜 삼각형인지 */
const bent = (s: Skin, t: number): boolean => bendOf(s).bent[t] === 1;
/** 둥근 면을 나눈 수가 뚜렷이 다른지 */
export function recut(a: Skin, b: Skin): boolean {
  const [x, y] = [bendOf(a).count, bendOf(b).count];
  return Math.abs(x - y) > 0.1 * Math.max(x, y);
}

/** 매끈하게 이어진 휜 삼각형끼리의 묶음 번호(평평한 삼각형은 −1) */
function roundOf(s: Skin): Int32Array {
  const id = new Int32Array(s.A.length).fill(-1);
  for (let from = 0; from < id.length; from++) {
    if (id[from]! >= 0 || !bent(s, from)) continue;
    const stack = [from];
    id[from] = from;
    while (stack.length) {
      const t = stack.pop()!;
      for (let i = 0; i < 3; i++) {
        const g = across(s, t, i);
        if (g < 0 || id[g]! >= 0 || !bent(s, g)) continue;
        id[g] = from;
        stack.push(g);
      }
    }
  }
  return id;
}

/**
 * 꼭짓점 몇 개만 옮긴 둥근 면들(두 겉의 묶음 번호). 둥근 면을 다르게 나누면 많이 나눈 쪽 꼭짓점의 절반쯤은 상대에게 없다(대각선만 바꾸면 모두 있다).
 * 상대의 겉에 없는 꼭짓점이 두 쪽에 같은 수이고 하나거나 열에 하나가 안 되면 그 꼭짓점을 옮긴 것이다(잘게 나눠 허용 거리를 겨우 넘은 것이 아니라 뚜렷이 멀고, 꺾인 자리의 나머지는 거의 모두 상대의 꼭짓점이기도 할 때만).
 * 꼭짓점은 곡면 위의 점이라 상대가 부푼 쪽에 있어야 한다: 모두 움푹한 쪽이면 지름이 달라진 것이다(조각 가운데 더한 점은 움푹한 쪽일 수 있다)
 */
function nudged(a: Skin, b: Skin, M: M4, back: M4, eps: number, least: number): [Set<number>, Set<number>] {
  const sides = ([[a, b, M], [b, a, back]] as const).map(([x, y, P]) => {
    const round = roundOf(x);
    /** 둥근 면마다 꼭짓점 수 · 상대에게 없는 수와 그 가장 먼 거리 · 있는 것의 가장 먼 거리 · 꺾인 자리의 수 · 그 가운데 움푹한 쪽인 수 · 겉에는 있지만 상대의 꼭짓점이 아닌 수 · 짝이 된 상대의 꼭짓점들 */
    const each = new Map<number, { n: number; lost: number; far: number; near: number; bends: number; sunk: number; alone: number; twins: number[] }>();
    const reach = eps + LOOSE * (bendOf(x).most + bendOf(y).most);
    for (const v of points(x)) {
      const w = x.weld[v]!;
      const ids = new Set<number>();
      for (let j = x.at[w]!; j < x.at[w + 1]!; j++) if (round[x.tris[j]!]! >= 0) ids.add(round[x.tris[j]!]!);
      if (!ids.size) continue;
      const p = transformPoint(P, vert(x, v));
      let twin = -1;
      const { d, hits } = nearest(y, p, reach, eps);
      const lost = !(d <= eps);
      if (!lost) for (const h of hits) for (let i = 0; i < 3; i++) if (dist(p, corner(y, h.t, i)) <= eps) twin = y.weld[y.I[h.t * 3 + i]!]!;
      const bends = ridge(x, w);
      const low = bends && lost && hits.some((h) => sunk(y, h, p));
      for (const id of ids) {
        const e = each.get(id) ?? { n: 0, lost: 0, far: 0, near: 0, bends: 0, sunk: 0, alone: 0, twins: [] };
        each.set(id, e);
        e.n++;
        if (lost) [e.lost, e.far] = [e.lost + 1, Math.max(e.far, d)];
        else e.near = Math.max(e.near, d);
        if (bends) e.bends++;
        if (low) e.sunk++;
        if (twin >= 0) e.twins.push(twin);
        else if (bends && !lost) e.alone++;
      }
    }
    return { y, round, each };
  });
  return sides.map(({ y, each }, k) => {
    const out = new Set<number>();
    const other = sides[1 - k]!;
    for (const [id, e] of each) {
      if (e.far <= least) continue;
      // 마주 보는 상대의 둥근 면: 짝이 된 꼭짓점이 가장 많은 것
      const votes = new Map<number, number>();
      for (const w of e.twins) for (const g of new Set([...y.tris.subarray(y.at[w]!, y.at[w + 1]!)].map((t) => other.round[t]!))) if (g >= 0) votes.set(g, (votes.get(g) ?? 0) + 1);
      const face = other.each.get([...votes].reduce((m, x) => (x[1] > m[1] ? x : m), [-1, 0])[0]);
      const kept = [e, ...(face ? [face] : [])].every((x) => x.alone <= 0.2 * x.n);
      if (e.lost && kept && e.lost === face?.lost && e.lost <= Math.max(1, 0.1 * Math.min(e.n, face.n)) && e.lost < 0.3 * Math.min(e.n, face.n) && e.far > 5 * Math.max(e.near, face.near)) out.add(id);
      if (e.sunk > 1 && e.sunk > 0.9 * e.bends) out.add(id);
    }
    return out;
  }) as [Set<number>, Set<number>];
}

/** 겹쳐 놓은 두 겉: 같다 · 둥근 면을 다르게 나눠 모른다(벌어진 거리 gap) · 다르다 */
export type SkinFit = { fit: 'same' } | { fit: 'facets'; gap: number } | { fit: 'other' };
const OTHER: SkinFit = { fit: 'other' };

/** a를 T로 옮기면 b와 겹치는지. strict면 둥근 면을 다르게 나눈 것도 다르다고 하고 바로 끝낸다 */
export function fitSkins(a: Skin, b: Skin, T: M4 | null, slack = 1, strict = false): SkinFit {
  const eps = Math.max(a.tol, b.tol) * slack;
  const M = local(a, b, T);
  if (alike(a, b, M, eps)) return { fit: 'same' };
  const back = invert(M)!;
  const near = eps + (strict ? 0 : LOOSE * (bendOf(a).most + bendOf(b).most));
  // 틀린 자리는 꼭짓점 몇 개로 버린다
  for (let i = 0, n = a.I.length, step = Math.max(1, Math.floor(n / 24)); i < n; i += step) if (!reaches(b, transformPoint(M, vert(a, a.I[i]!)), near)) return OTHER;
  let gap = 0;
  let turned = 0;
  let least = 0;
  const bare = [0, 0];
  for (const [x, y, P, Q] of [[a, b, M, back], [b, a, back, M]] as const) {
    let seen = new Map<number, number>();
    if (
      uncovered(x, y, P, eps, (u) => {
        if (x === a) turned += u.back;
        if (!u.parts.length) return false;
        if (strict) return true;
        bare[x === a ? 0 : 1]!++;
        let d = byFacets(x, y, P, Q, u, eps, seen, least || eps);
        if (d < 0 && !least && (least = leastOf(a, b, M, back, eps)) > eps) d = byFacets(x, y, P, Q, u, eps, (seen = new Map()), least);
        gap = Math.max(gap, d);
        return d < 0;
      })
    )
      return OTHER;
  }
  // 통째로 뒤집어 적은 겉은 같은 겉이다. 일부만 뒤집혔으면 속과 바깥이 다르다
  const area = a.A.reduce((s, v) => s + v, 0);
  if (turned > 0 && turned < 0.999 * area) return OTHER;
  if (!(gap > eps)) return { fit: 'same' };
  // 다르게 나눈 겉은 서로 덮지 못한다. 한쪽이 다 덮이면 조각이 빠진 것이다(허용 거리를 겨우 넘은 것은 한쪽만 그럴 수 있다)
  const why = (): boolean => (bare[0]! > 0 && bare[1]! > 0) || gap <= least;
  const bad = (): boolean => nudged(a, b, M, back, eps, least || eps).some((l) => l.size);
  if (why() && !bad()) return { fit: 'facets', gap };
  if (least) return OTHER;
  least = leastOf(a, b, M, back, eps);
  return least > eps && why() && !bad() ? { fit: 'facets', gap } : OTHER;
}

// ───────────────────────── 자리 찾기 ─────────────────────────

/** 돌림을 찾으며 가까운 삼각형을 찾는 횟수. 넘으면 모른다고 한다 */
const MAX_WORK = 200_000;

/** 겉의 서로 다른 점들(좌표 번호) */
function points(s: Skin): number[] {
  if (s.points) return s.points;
  const seen = new Uint8Array(s.weld.length);
  const out: number[] = [];
  for (const v of s.I) {
    const w = s.weld[v]!;
    if (!seen[w]) out.push(v);
    seen[w] = 1;
  }
  return (s.points = out);
}
/**
 * a를 b에 겹칠 수 있는 강체 옮김들(거울은 쓰지 않는다). 무게중심에서 가장 먼 점과 그 축에서 가장 먼 점은 나눈 꼴과 상관없이 겉의 모서리 점이라, 그 둘의 짝으로 돌림을 정한다.
 * off는 무게중심이 어긋났을 수 있는 거리. 후보가 너무 많으면 false
 */
export function spinSkins(a: Skin, b: Skin, ca: V3, cb: V3, off: number, each: (T: M4) => boolean): boolean {
  const [ga, gb] = [sub(ca, a.o), sub(cb, b.o)];
  const eps = 6 * Math.max(a.tol, b.tol) + off;
  const pa = points(a).map((v) => sub(vert(a, v), ga));
  const most = (f: (p: V3) => number): V3 => pa.reduce((m, p) => (f(p) > f(m) ? p : m), pa[0]!);
  const p1 = most(len);
  const u = normalize(p1);
  const p2 = most((p) => len(cross(p, u)));
  if (!(len(cross(p2, u)) > 4 * eps)) return true;
  const pb = points(b).map((v) => sub(vert(b, v), gb));
  const [l1, l2, l12] = [len(p1), len(p2), dist(p1, p2)];
  const [q1, q2] = [l1, l2].map((l) => pb.filter((p) => Math.abs(len(p) - l) <= eps)) as [V3[], V3[]];
  const frame = (x: V3, y: V3): [V3, V3, V3] => {
    const z = normalize(cross(x, y));
    return [normalize(x), cross(z, normalize(x)), z];
  };
  const A = frame(p1, p2);
  const end = work + MAX_WORK;
  for (const x of q1)
    for (const y of q2) {
      if (Math.abs(dist(x, y) - l12) > eps || !(len(cross(x, y)) > 0)) continue;
      if (work++ > end) return false;
      const B = frame(x, y);
      const T = identity();
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) T[j * 4 + i] = B[0][i]! * A[0][j]! + B[1][i]! * A[1][j]! + B[2][i]! * A[2][j]!;
      [T[12], T[13], T[14]] = sub(cb, transformDir(T, ca));
      if (each(T)) return true;
    }
  return true;
}
/** 삼각형 수와 점 수가 꼭 같은지(같은 프로그램이 같은 값으로 나눈 파일) */
export const twins = (a: Skin, b: Skin): boolean => a.A.length === b.A.length && points(a).length === points(b).length;
/** a를 T로 옮기면 꼭짓점이 거의 모두(열에 아홉) 서로의 겉에 놓이는지 */
export function mostly(a: Skin, b: Skin, T: M4): boolean {
  const M = local(a, b, T);
  const eps = Math.max(a.tol, b.tol);
  return ([[a, b, M], [b, a, invert(M)!]] as const).every(([x, y, P]) => {
    const v = points(x);
    let left = v.length / 10;
    return v.every((i) => reaches(y, transformPoint(P, vert(x, i)), eps) || left-- > 0);
  });
}
/** 짐작한 옮김을 맞닿은 꼭짓점들로 고친다(점 둘로 정한 돌림은 그 점의 반올림만큼 기울어 있다). 가까이 맞닿지 않으면 null(edited면 먼 점은 손질한 자리로 보고 뺀다) */
export function settle(a: Skin, b: Skin, T: M4, strict = false, edited = false): M4 | null {
  const M = local(a, b, T);
  const eps = 6 * Math.max(a.tol, b.tol);
  const near = eps + (strict ? 0 : LOOSE * (bendOf(a).most + bendOf(b).most));
  const v = points(a);
  let pairs: [V3, V3][] = [];
  const step = Math.max(1, Math.floor(v.length / 200));
  // 먼저 몇 개로 버린다
  for (const n of [Math.max(step, Math.floor(v.length / 12)), step]) {
    pairs = [];
    for (let i = 0; i < v.length; i += n) {
      const p = transformPoint(M, vert(a, v[i]!));
      const { d, hits } = nearest(b, p, near, eps);
      if (d > near) {
        if (edited) continue;
        return null;
      }
      let best: V3 | null = null;
      for (const h of hits) for (const q of triOf(b, h.t)) if (dist(p, q) <= eps && (!best || dist(p, q) < dist(p, best))) best = q;
      if (best) pairs.push([p, best]);
    }
  }
  if (edited) {
    // 손질한 자리의 짝은 나머지보다 멀다
    const far = Float64Array.from(pairs, ([p, q]) => dist(p, q)).sort((x, y) => x - y)[pairs.length >> 1]! * 1.5 + a.tol / 100;
    pairs = pairs.filter(([p, q]) => dist(p, q) <= far);
  }
  if (pairs.length < 3) return T;
  // 작은 돌림 w와 옮김: Σ|p + w × (p − c) + t − q|²가 가장 작게
  const c = scale(pairs.reduce((s, [p]) => add(s, p), [0, 0, 0] as V3), 1 / pairs.length);
  const t = scale(pairs.reduce((s, [p, q]) => add(s, sub(q, p)), [0, 0, 0] as V3), 1 / pairs.length);
  const S = new Float64Array(9);
  let g: V3 = [0, 0, 0];
  for (const [p, q] of pairs) {
    const r = sub(p, c);
    g = add(g, cross(r, sub(sub(q, p), t)));
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) S[i * 3 + j]! += (i === j ? dot(r, r) : 0) - r[i]! * r[j]!;
  }
  const { values, vectors } = symEigen3([...S]);
  const w = vectors.reduce((s, e, i) => (values[i]! > 1e-6 * values[2]! ? addScaled(s, e, dot(g, e) / values[i]!) : s), [0, 0, 0] as V3);
  const D = identity();
  const l = len(w);
  if (l > 0) {
    const e = scale(w, 1 / l);
    const [si, co] = [Math.sin(l), Math.cos(l)];
    const K = [[0, -e[2], e[1]], [e[2], 0, -e[0]], [-e[1], e[0], 0]];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) D[j * 4 + i] = (i === j ? co : 0) + si * K[i]![j]! + (1 - co) * e[i]! * e[j]!;
  }
  const o = add(c, b.o);
  [D[12], D[13], D[14]] = add(sub(o, transformDir(D, o)), t);
  return mul(D, T);
}

// ───────────────────────── 달라진 자리 ─────────────────────────

/** 달라진 자리 하나: 앞 판의 겉에만 있는 조각(old)과 지금의 겉에만 있는 조각(now). 좌표는 지금 모양의 것 */
export interface Spot {
  old: V3[][];
  now: V3[][];
  /** old를 합친 것의 바깥 테두리(닫힌 줄들) */
  rim: V3[][];
  /** 두 겉이 가장 멀리 벌어진 거리 */
  gap: number;
  /** 자리는 같고 삼각형이 뒤집힌 곳 */
  back?: true;
}
export interface SkinDiff {
  /** 앞 모양 → 지금 모양 */
  T: M4;
  spots: Spot[];
  /** 둥근 면을 다르게 나눈 탓으로 보여 적지 않은 삼각형이 있다 */
  facets?: true;
  /** 겹치는 겉이 모자라 두 판을 겹쳐 놓을 수 없다 */
  why?: 'pose';
}

/**
 * 둥근 면을 다르게 나눈 탓으로 보이는 조각들. 한 둥근 면(과 그 곁의 평평한 조각)에서 하나라도 그렇게 볼 수 없거나,
 * 마주 보는 상대의 삼각형이 달라진 것이면 그 조각도 달라진 것이다
 */
function spare(a: Skin, b: Skin, M: M4, back: M4, bare: readonly [Bare[], Bare[]], eps: number): Set<Bare>[] {
  // off는 달라진 삼각형, bad는 달라진 둥근 면
  const least = leastOf(a, b, M, back, eps);
  const bad = nudged(a, b, M, back, eps, least);
  const sides = ([[a, b, M, back], [b, a, back, M]] as const).map(([x, y, P, Q], k) => {
    const [ok, off, seen] = [new Set<Bare>(), new Set<number>(), new Map<number, number>()];
    for (const u of bare[k]!)
      if (u.parts.length) {
        if (byFacets(x, y, P, Q, u, eps, seen, least) >= 0) ok.add(u);
        else off.add(u.t);
      }
    return { x, y, Q, ok, off, bad: bad[k]!, round: null as Int32Array | null };
  });
  if (bare.some((l) => !l.length)) return sides.map(() => new Set());
  if (sides.every((s) => !s.off.size && !s.bad.size) || sides.every((s) => !s.ok.size)) return sides.map((s) => s.ok);
  const beside = sides.map((s) => {
    const { x, y, Q } = s;
    const round = (s.round = roundOf(x));
    for (const t of s.off) if (round[t]! >= 0) s.bad.add(round[t]!);
    const reach = eps + LOOSE * (bendOf(x).most + bendOf(y).most);
    return new Map([...s.ok].map((u) => {
      const p = scale(u.parts[0]!.reduce(add), 1 / u.parts[0]!.length);
      const own = round[u.t]! >= 0 ? [] : nearest(x, transformPoint(Q, p), reach, 0, (t) => round[t]! >= 0).hits;
      return [u, { round: own.length ? round[own[own.length - 1]!.t]! : round[u.t]!, facing: nearest(y, p, reach, eps, (t) => bent(y, t)).hits.map((h) => h.t) }] as const;
    }));
  });
  for (let again = true; again; ) {
    again = false;
    sides.forEach((s, k) => {
      const other = sides[1 - k]!;
      for (const u of s.ok) {
        const n = beside[k]!.get(u)!;
        if (!s.bad.has(n.round) && !n.facing.some((t) => other.off.has(t))) continue;
        s.ok.delete(u);
        s.off.add(u.t);
        if (s.round![u.t]! >= 0) s.bad.add(s.round![u.t]!);
        again = true;
      }
    });
  }
  return sides.map((s) => s.ok);
}

/** 두 겉의 달라진 자리. moves는 앞 모양이 거쳤을 옮김들 — 가장 많이 겹치는 것으로 본다 */
export function diffSkins(a: Skin, b: Skin, moves: readonly M4[]): SkinDiff {
  const eps = Math.max(a.tol, b.tol);
  const total = [a, b].reduce((s, x) => s + x.A.reduce((q, v) => q + v, 0), 0);
  let best: { T: M4; M: M4; bare: [Bare[], Bare[]]; off: number } | null = null;
  const seen: M4[] = [];
  for (const T of moves) {
    if (seen.some((x) => x.every((v, i) => Math.abs(v - T[i]!) <= (i > 11 ? eps / 8 : 1e-9)))) continue;
    seen.push(T);
    const M = local(a, b, T);
    const bare: [Bare[], Bare[]] = [[], []];
    let off = 0;
    for (const [i, x, y, P] of [[0, a, b, M], [1, b, a, invert(M)!]] as const)
      uncovered(x, y, P, eps, (u) => {
        // 넓은 평면 삼각형 하나가 달라진 구멍과 그대로인 구멍에 함께 닿는다 — 조각마다 따로 가린다
        if (u.parts.length > 1 && !bent(x, u.t)) for (const p of u.parts) bare[i].push({ t: u.t, parts: [p], back: 0 });
        else bare[i].push(u);
        off += u.parts.length ? Math.min(x.A[u.t]!, u.parts.reduce((s, p) => s + p.reduce((q, v, j) => (j > 1 ? q + len(cross(sub(p[j - 1]!, p[0]!), sub(v, p[0]!))) / 2 : q), 0), 0)) : 0;
        return false;
      });
    if (!best || off < best.off - 1e-9 * total) best = { T, M, bare, off };
  }
  const { T, M, bare } = best!;
  const back = invert(M)!;
  const out: SkinDiff = { T, spots: [] };
  const world = (p: V3, k: 0 | 1): V3 => add(k ? transformPoint(M, p) : p, b.o);
  const all: { poly: V3[]; k: 0 | 1; gap: number; back?: true }[] = [];
  let off = 0;
  const spared = spare(a, b, M, back, bare, eps);
  // 앞 겉의 조각은 이미 지금 좌표에 있고, 지금 겉의 조각은 앞 좌표에 있다
  for (const [k, y] of [[0, b], [1, a]] as const)
    for (const u of bare[k]) {
      if (!u.parts.length) {
        // 뒤집힌 삼각형은 지금 것으로 한 번만 말한다
        if (k) all.push({ poly: triOf(b, u.t).map((p) => add(p, b.o)), k, gap: 0, back: true });
        continue;
      }
      if (spared[k]!.has(u)) {
        out.facets = true;
        continue;
      }
      for (const p of u.parts) {
        const mid = scale(p.reduce(add), 1 / p.length);
        const gap = [...p, mid].reduce((m, q) => Math.max(m, nearest(y, q, Infinity, 0).d), 0);
        off += p.reduce((q, v, j) => (j > 1 ? q + len(cross(sub(p[j - 1]!, p[0]!), sub(v, p[0]!))) / 2 : q), 0);
        all.push({ poly: p.map((q) => world(q, k)), k, gap });
      }
    }
  // 모두 뒤집힌 것은 적은 차례가 다를 뿐이다
  const flips = all.filter((x) => x.back).length;
  if (off > 0.7 * total) return { ...out, why: 'pose' };
  const list = flips === b.A.length ? all.filter((x) => !x.back) : all;
  for (const l of clusters(list.map((x) => x.poly), Math.max(10 * eps, b.A.length ? size(b) / 100 : 0))) {
    const parts = l.map((i) => list[i]!);
    const spot: Spot = { old: [], now: [], rim: [], gap: 0 };
    for (const x of parts) {
      (x.k ? spot.now : spot.old).push(x.poly);
      spot.gap = Math.max(spot.gap, x.gap);
    }
    if (parts.every((x) => x.back)) spot.back = true;
    spot.rim = spotRim(spot.old, eps);
    out.spots.push(spot);
  }
  out.spots.sort((x, y) => y.gap - x.gap);
  return out;
}
const size = (s: Skin): number => {
  const b = s.tree.box;
  return Math.hypot(b[3]! - b[0]!, b[4]! - b[1]!, b[5]! - b[2]!);
};
/** 달라진 자리를 이루는 조각들의 바깥 테두리. eps는 견준 허용 거리(두 겉의 tol 가운데 큰 것) */
export function spotRim(polys: readonly V3[][], eps: number): V3[][] {
  if (!polys.length) return [];
  // 두 겉이 엇갈리는 선 곁은 가는 띠로 덮여 있어(폭이 허용 거리 ÷ 만나는 각의 사인) 그만큼은 이어 준다. 그림일 뿐이라 자리 크기의 1%까지
  const box = [0, 1, 2].map((k) => polys.reduce((m, q) => q.reduce(([a, b], v) => [Math.min(a!, v[k]!), Math.max(b!, v[k]!)], m), [Infinity, -Infinity]));
  const rim = rimOf(polys, Math.min(30 * eps, Math.max(2 * eps, Math.hypot(...box.map(([a, b]) => b! - a!)) / 100)));
  return rim.length ? rim : rimOf(polys, eps);
}
/**
 * 조각들을 합친 것의 바깥 테두리. 이웃한 조각도 저마다 다르게 잘려 한쪽 변의 가운데에 다른 쪽의 꼭짓점이 온다 —
 * 변을 그 위에(h 안에) 놓인 점마다 나눈 뒤, 거꾸로 지나는 짝이 없는 토막만 이어 낸다
 */
function rimOf(polys: readonly V3[][], h: number): V3[][] {
  const at: V3[] = [];
  const cells = new Map<string, number[]>();
  const idOf = (p: V3): number => {
    const [lo, hi] = [-h, h].map((e) => p.map((v) => Math.floor((v + e) / (4 * h)))) as [V3, V3];
    for (let x = lo[0]; x <= hi[0]; x++)
      for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) for (const i of cells.get(`${x},${y},${z}`) ?? []) if (dist(at[i]!, p) <= h) return i;
    const key = p.map((v) => Math.floor(v / (4 * h))).join();
    (cells.get(key) ?? cells.set(key, []).get(key)!).push(at.length);
    return at.push(p) - 1;
  };
  const loops = polys.map((p) => p.map(idOf));
  // 가장 긴 축으로 줄 세워, 변마다 그 폭 안의 점만 본다
  const span = [0, 1, 2].map((k) => at.reduce(([a, b], p) => [Math.min(a!, p[k]!), Math.max(b!, p[k]!)], [Infinity, -Infinity])).map(([a, b]) => b! - a!);
  const w = span.indexOf(Math.max(...span)) as 0 | 1 | 2;
  const order = at.map((_, i) => i).sort((i, j) => at[i]![w] - at[j]![w]);
  const from = (v: number): number => {
    let [lo, hi] = [0, order.length];
    for (let m = hi >> 1; lo < hi; m = (lo + hi) >> 1) if (at[order[m]!]![w] < v) lo = m + 1;
      else hi = m;
    return lo;
  };
  const net = new Map<number, number>();
  for (const l of loops)
    l.forEach((i, n) => {
      const j = l[(n + 1) % l.length]!;
      if (i === j) return;
      const [a, d] = [at[i]!, sub(at[j]!, at[i]!)];
      const L = len(d);
      const top = Math.max(a[w], at[j]![w]) + h;
      const on: [number, number][] = [];
      for (let k = from(Math.min(a[w], at[j]![w]) - h); k < order.length && at[order[k]!]![w] <= top; k++) {
        const q = sub(at[order[k]!]!, a);
        const t = dot(q, d) / L;
        if (t > 0 && t < L && order[k] !== i && order[k] !== j && len(addScaled(q, d, -t / L)) <= h) on.push([t, order[k]!]);
      }
      const chain = [i, ...on.sort((x, y) => x[0] - y[0]).map((x) => x[1]), j];
      for (let k = 1; k < chain.length; k++) {
        const [p, q] = [chain[k - 1]!, chain[k]!];
        const key = Math.min(p, q) * at.length + Math.max(p, q);
        net.set(key, (net.get(key) ?? 0) + (p < q ? 1 : -1));
      }
    });
  const next = new Map<number, number[]>();
  for (const [key, n] of net) {
    const ends = [Math.floor(key / at.length), key % at.length];
    const [p, q] = (n > 0 ? ends : ends.reverse()) as [number, number];
    for (let k = Math.abs(n); k > 0; k--) (next.get(p) ?? next.set(p, []).get(p)!).push(q);
  }
  const out: V3[][] = [];
  for (const [p, l] of next)
    for (; l.length; ) {
      const line = [at[p]!];
      for (let q = l.pop(); q !== undefined; q = next.get(q)?.pop()) line.push(at[q]!);
      out.push(line);
    }
  return out;
}
/** 서로 h쯤 안에 있는 조각끼리 묶는다: 테두리를 h마다 짚은 점을 칸에 담아 같거나 이웃한 칸의 것끼리 */
export function clusters(polys: readonly V3[][], h: number): number[][] {
  const up = polys.map((_, i) => i);
  const root = (i: number): number => {
    while (up[i] !== i) i = up[i] = up[up[i]!]!;
    return i;
  };
  const cells = new Map<string, number>();
  const spots: [number, number, number, number][] = [];
  polys.forEach((p, i) =>
    p.forEach((q, j) => {
      const r = p[(j + 1) % p.length]!;
      const n = Math.max(1, Math.ceil(dist(q, r) / h));
      for (let k = 0; k < n; k++) {
        const c = [0, 1, 2].map((m) => Math.floor((q[m]! + ((r[m]! - q[m]!) * k) / n) / h)) as V3;
        const key = c.join();
        const was = cells.get(key);
        if (was === undefined) {
          cells.set(key, i);
          spots.push([...c, i]);
        } else up[root(i)] = root(was);
      }
    }),
  );
  for (const [x, y, z, i] of spots)
    for (let k = 14; k < 27; k++) {
      const j = cells.get(`${x + (k % 3) - 1},${y + (Math.floor(k / 3) % 3) - 1},${z + Math.floor(k / 9) - 1}`);
      if (j !== undefined) up[root(i)] = root(j);
    }
  const out = new Map<number, number[]>();
  polys.forEach((_, i) => (out.get(root(i)) ?? out.set(root(i), []).get(root(i))!).push(i));
  return [...out.values()];
}

// ───────────────────────── 윤곽선 ─────────────────────────

/** 윤곽으로 그릴 만큼 꺾인 각의 코사인 */
const CREASE = Math.cos((30 * Math.PI) / 180);
/**
 * 윤곽선이 없는 그물의 꺾인 모서리와 열린 경계(xyz,xyz, 그물 좌표). 끝이 이어진 것은 잇달아 둔다(점선 무늬가 이어지게).
 * 꺾인 데가 없는 겉(구)은 평평하지 않은 변을 모두 낸다
 */
export function creaseLines(positions: Float32Array, indices: ArrayLike<number>): Float32Array {
  const weld = weldExact(positions);
  const at = (v: number): V3 => [positions[v * 3]!, positions[v * 3 + 1]!, positions[v * 3 + 2]!];
  const n = Math.floor(indices.length / 3);
  const N = new Float64Array(n * 3);
  const edges = new Map<number, { a: number; b: number; t: number; c: number }>();
  const nv = positions.length / 3;
  for (let t = 0; t < n; t++) {
    const p = [0, 1, 2].map((i) => indices[t * 3 + i]!) as V3;
    const m = normalize(cross(sub(at(p[1]), at(p[0])), sub(at(p[2]), at(p[0]))));
    N.set(m, t * 3);
    for (let i = 0; i < 3; i++) {
      const [a, b] = [p[i]!, p[(i + 1) % 3]!];
      const [x, y] = [Math.min(weld[a]!, weld[b]!), Math.max(weld[a]!, weld[b]!)];
      if (x === y) continue;
      const e = edges.get(x * nv + y);
      // 한 번만 쓰인 변은 경계(c = −2), 셋이 쓴 변은 가장 꺾인 것
      if (!e) edges.set(x * nv + y, { a, b, t, c: -2 });
      else e.c = Math.min(e.c === -2 ? 1 : e.c, dot(m, [N[e.t * 3]!, N[e.t * 3 + 1]!, N[e.t * 3 + 2]!]));
    }
  }
  let list = [...edges.values()].filter((e) => e.c < CREASE);
  if (!list.length) list = [...edges.values()].filter((e) => e.c < 1 - 1e-6);
  const ends = new Map<number, number[]>();
  list.forEach((e, i) => [e.a, e.b].forEach((v) => (ends.get(weld[v]!) ?? ends.set(weld[v]!, []).get(weld[v]!)!).push(i)));
  const used = new Uint8Array(list.length);
  const out: number[] = [];
  list.forEach((e0, i0) => {
    if (used[i0]) return;
    let [i, a, b]: [number, number, number] = [i0, e0.a, e0.b];
    for (;;) {
      used[i] = 1;
      out.push(...at(a), ...at(b));
      const d = normalize(sub(at(b), at(a)));
      // 가장 곧게 이어지는 것으로
      let next: [number, number, number, number] | null = null;
      for (const j of ends.get(weld[b]!)!) {
        if (used[j]) continue;
        const e = list[j]!;
        const to = weld[e.a] === weld[b] ? e.b : e.a;
        const c = dot(d, normalize(sub(at(to), at(b))));
        if (!next || c > next[3]) next = [j, b, to, c];
      }
      if (!next) break;
      [i, a, b] = next;
    }
  });
  return Float32Array.from(out);
}
