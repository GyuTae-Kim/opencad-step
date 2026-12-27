/**
 * 면 삼각화.
 *
 * 1. 면 경계 고리(모서리 다각선을 이은 3D 점, 면끼리 같은 점을 쓴다)를 곡면의 매개변수 공간 (u,v)로 되짚는다.
 * 2. 주기 매개변수는 이어지게 펴고(unwrap), 극점(구·원뿔 꼭짓점 등)은 극선 위 여러 점으로 펼친다.
 *    한 바퀴 도는 고리 둘은 이음선(cut)으로 이어 띠 다각형 하나로, 한 바퀴 도는 고리 하나는 정의역 끝(극선)까지 닫는다.
 * 3. earcut으로 (구멍 포함) 다각형을 삼각화하고, 곡면에서 벗어나는(현 높이·법선 각·매개변수 간격) 안쪽 모서리를
 *    반으로 나누기를 되풀이하며 Lawson 뒤집기로 모양을 다듬는다. 한 번에 넣는 점은 서로 떼어 놓는다(spaced). 경계 모서리는 나누지 않으므로 이웃 면과 틈이 없다.
 * 4. 정점은 곡면 위 점(경계는 원래 3D 점), 법선은 곡면에서 구하고 면 방향(same_sense)에 맞춰 감는다.
 * 5. 극점이 있는 다각형에서 극점 밖 정점이 3D로 거의 겹치면(극점 가까이 폭이 0으로 모이는 곡면 — 바늘 삼각형) 극점 둘레(캡)를
 *    빛살·깊이 줄로 따로 나누고 나머지를 다시 한다(poleCaps·buildCap·capTriangles). 경계 다각선은 그대로라 이웃 면과 틈이 없다.
 *    극점에 닿은 삼각형이 곡면에 서거나 한 직선이면(poleFins) 같은 캡을 해 보고, 캡을 만들 수 없으면 그 삼각형의 가장 긴 모서리를
 *    이웃과 뒤집는다(flipPoleFins).
 */
import { deviation, refine as lawson } from 'earcut';
import type { Tol } from './curves';
import { cutEars } from './manyholes';
import { cross, dist, dot, hypot3, len, normalize, scale, sub, type V3 } from './math';
import { ConeSurface, CylinderSurface, SphereSurface, type Surface, TorusSurface } from './surfaces';

/** 면 하나의 삼각형 그물(정점은 면마다 따로) */
export interface MeshOut {
  positions: number[];
  normals: number[];
  indices: number[];
}

export interface FaceResult {
  triangles: number;
  /** 실패 이유(성공이면 없음) */
  error?: string;
  /** 경계 고리가 면 법선과 거꾸로 돌았다(가장 큰 고리를 바깥으로 뒤집음) — 닫힌 껍질이면 이웃 면과 방향을 맞춰 본다 */
  reversed?: boolean;
}

export interface UV {
  u: number;
  v: number;
  /** 3D 위치(경계 점은 원래 모서리 점) */
  p: V3;
  /** 극점이면 극 번호 */
  pole: number;
}

const coord = (q: UV, d: number) => (d === 0 ? q.u : q.v);
const withCoord = (q: UV, d: number, val: number): UV => (d === 0 ? { ...q, u: val } : { ...q, v: val });
/**
 * 522차: 극선 · 정의역 끝 줄을 걸음 각(tol.angle)으로 나눌 수 — 걸음 각과 같은 걸음은 한도 안이다(1 + 1e-9, 521차 refineMesh 걸음 한도와 같은 여유).
 * 반 둘레(π)는 기본 20°로 딱 9걸음인데, 줄 끝 u는 경계 점을 곡면에 투영한 값이라 1e-16쯤 흔들려 어느 면은 10걸음이 되었다 —
 * 한 파일의 같은 반쪽 구 면 둘(B-스플라인 곡선을 돌린 곡면)의 극선 점이 10 · 11개로 갈려 삼각형이 654 · 702개, 단위마다도 달랐다
 */
const angleSteps = (span: number, angle: number): number => Math.ceil(Math.abs(span) / Math.max(angle, 1e-3) / (1 + 1e-9));

function wrapHalf(x: number, P: number): number {
  return x - Math.round(x / P) * P;
}

function signedArea(pts: UV[]): number {
  let a = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += (pts[j]!.u - pts[i]!.u) * (pts[j]!.v + pts[i]!.v);
  return a / 2;
}

function isSlit(pts: UV[], area: number): boolean {
  let umin = Infinity;
  let umax = -Infinity;
  let vmin = Infinity;
  let vmax = -Infinity;
  for (const q of pts) {
    umin = Math.min(umin, q.u);
    umax = Math.max(umax, q.u);
    vmin = Math.min(vmin, q.v);
    vmax = Math.max(vmax, q.v);
  }
  const d2 = (umax - umin) ** 2 + (vmax - vmin) ** 2;
  return Math.abs(area) <= 1e-9 * d2;
}

/** 두 선분이 끝점이 아닌 곳에서 엇갈리는지 */
function segmentsCross(p: { u: number; v: number }, q: { u: number; v: number }, a: { u: number; v: number }, b: { u: number; v: number }): boolean {
  const o = (x: { u: number; v: number }, y: { u: number; v: number }, z: { u: number; v: number }) => (y.u - x.u) * (z.v - x.v) - (y.v - x.v) * (z.u - x.u);
  const d1 = o(p, q, a);
  const d2 = o(p, q, b);
  const d3 = o(a, b, p);
  const d4 = o(a, b, q);
  const scale = Math.max(Math.abs(q.u - p.u) + Math.abs(q.v - p.v), Math.abs(b.u - a.u) + Math.abs(b.v - a.v)) ** 2 * 1e-12;
  return ((d1 > scale && d2 < -scale) || (d1 < -scale && d2 > scale)) && ((d3 > scale && d4 < -scale) || (d3 < -scale && d4 > scale));
}

function pointInPoly(u: number, v: number, poly: UV[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!;
    const b = poly[j]!;
    if (a.v > v !== b.v > v && u < ((b.u - a.u) * (v - a.v)) / (b.v - a.v) + a.u) inside = !inside;
  }
  return inside;
}

export interface Polygon {
  outer: UV[];
  holes: UV[][];
}

interface LoopInfo {
  pts: UV[];
  /** 한 바퀴 도는 차원(-1이면 닫힌 고리)과 방향 */
  wrapDim: number;
  wrapSign: number;
  area: number;
}

/** 면 삼각화 맥락 */
class FaceDomain {
  readonly P: [number, number];
  readonly notes: string[] = [];
  /** 고리가 모두 거꾸로 돌아(열린 곡면에 구멍만) 가장 큰 것을 바깥으로 뒤집었는지 — 면 법선이 고리와 어긋난다 */
  reversed = false;
  constructor(
    readonly s: Surface,
    readonly tol: Tol,
    readonly eps: number,
  ) {
    this.P = [s.periodU, s.periodV];
  }

  private bound(d: number, hi: boolean): number {
    if (d === 0) return hi ? this.s.u1 : this.s.u0;
    return hi ? this.s.v1 : this.s.v0;
  }

  private poleOnLine(d: number, value: number): number {
    // 차원 d가 value로 고정된 극선이 있으면 번호
    for (let k = 0; k < this.s.poles.length; k++) {
      const pl = this.s.poles[k]!;
      if (pl.fixed === d && Math.abs(pl.value - value) < 1e-12 * (1 + Math.abs(value))) return k;
    }
    return -1;
  }

  /** 고리 3D 점 → (u,v), 주기 펴기·극점 펼치기까지 */
  mapLoop(pts3: V3[]): UV[] | null {
    const s = this.s;
    const raw: UV[] = [];
    let hint: [number, number] | null = null;
    for (const p of pts3) {
      const k = s.poleAt(p, this.eps);
      if (k >= 0) {
        const pl = s.poles[k]!;
        raw.push({ u: pl.fixed === 0 ? pl.value : NaN, v: pl.fixed === 1 ? pl.value : NaN, p, pole: k });
        continue;
      }
      const [u, v] = s.project(p, hint);
      hint = [u, v];
      raw.push({ u, v, p, pole: -1 });
    }
    // 424차: 경계 현이 곡면의 꺾임 선(Surface.foldsU — 꺾은선을 민 돌출 곡면의 꼭짓점 선)을 가로지르면 매개변수 공간에서 꺾인 선이라, 두 끝점만
    // 두면 다듬기가 그 현 위에 넣은 점이 면 밖에 놓였다(넓이 6 → 7.599) — 가로지르는 점을 넣는다(3D 현 위 점이라 이웃 면과 틈이 생기지 않는다)
    if (s.foldsU.length && raw.length > 1) {
      const lim = Math.max(this.eps, this.tol.chord);
      for (let i = raw.length - 1; i >= 0; i--) {
        const a = raw[i]!;
        const b = raw[(i + 1) % raw.length]!;
        if (a.pole >= 0 || b.pole >= 0) continue;
        const add: { t: number; q: UV }[] = [];
        for (const uk of s.foldsU) {
          if (!(uk > Math.min(a.u, b.u) && uk < Math.max(a.u, b.u))) continue;
          const x = s.foldCross(uk, a.p, b.p, lim);
          if (x) add.push({ t: x.t, q: { u: uk, v: x.v, p: x.p, pole: -1 } });
        }
        if (add.length) raw.splice(i + 1, 0, ...add.sort((m, n) => m.t - n.t).map((x) => x.q));
      }
    }
    // 극점을 스쳐 지나는 경계 토막(표본이 극점에 떨어지지 않은 경우): 가장 가까운 점에 가상 극점을 넣는다
    if (s.poles.length) {
      const poleP = s.poles.map((_, k) => s.polePoint(k));
      // 526차: 극점이 현에서 떨어질 수 있는 거리는 현 높이와 함께 현 길이의 절반도 넘지 않는다 — 두 표본 사이 곡선은 최대 각(90° 아래)만큼만 꺾이므로
      // 현에서 벗어난 높이가 (현 길이 / 2)·tan(각 / 2) 아래다(curves.ts arcSegments · adaptive — adaptive는 현 높이의 5%보다 긴 토막). 현 높이는 항목 크기로 정해 큰 부품의 작은 구 면(반지름 1 · 현 높이 1.7)에서는
      // 곡면보다 커, 적도 현마다 반대쪽 극점을 넣어 팔분면이 구 전체를 덮는 접힌 삼각형이 되고(넓이 1.57 → 23 · 접힘 63%) 다시 나누느라 파일 하나에 10초 걸렸다
      const limOf = (l2: number): number => Math.max(this.eps, Math.min(this.tol.chord, Math.sqrt(l2) / 2));
      // 68차: 방추형 원환의 꼭짓점은 u(축 둘레 각)가 반 바퀴 넘게 뒤집히는 토막만 지난다 — 꼭짓점 둘레를 도는 경계(꼭짓점 위 오목한 데의 둘레 원 등 —
      // 장반지름이 현 높이보다 작으면 꼭짓점이 그 현에서 현 높이 안이다)를 꼭짓점을 지나는 것으로 읽지 않게. 구·원뿔·B-스플라인은 예전대로
      const spindle = s instanceof TorusSurface;
      for (let i = raw.length - 1; i >= 0; i--) {
        const a = raw[i]!;
        const b = raw[(i + 1) % raw.length]!;
        if (a.pole >= 0 || b.pole >= 0 || raw.length < 2) continue;
        if (spindle && Math.abs(wrapHalf(a.u - b.u, 2 * Math.PI)) < Math.PI / 2) continue;
        const d = sub(b.p, a.p);
        const l2 = dot(d, d);
        if (!(l2 > 0)) continue;
        for (let k = 0; k < poleP.length; k++) {
          const t = dot(sub(poleP[k]!, a.p), d) / l2;
          if (t <= 0 || t >= 1) continue;
          const m: V3 = [a.p[0] + d[0] * t, a.p[1] + d[1] * t, a.p[2] + d[2] * t];
          if (dist(m, poleP[k]!) > limOf(l2)) continue;
          const pl = s.poles[k]!;
          raw.splice(i + 1, 0, { u: pl.fixed === 0 ? pl.value : NaN, v: pl.fixed === 1 ? pl.value : NaN, p: m, pole: k });
          break;
        }
      }
    }
    // 극점끼리 이어진 것 합치기, 같은 점이 이어진 것 지우기
    const pts: UV[] = [];
    for (const q of raw) {
      const last = pts[pts.length - 1];
      if (last && dist(last.p, q.p) <= this.eps * 1e-3) {
        if (q.pole >= 0 && last.pole < 0) pts[pts.length - 1] = q;
        continue;
      }
      pts.push(q);
    }
    while (pts.length > 1 && dist(pts[0]!.p, pts[pts.length - 1]!.p) <= this.eps * 1e-3) {
      const last = pts.pop()!;
      if (last.pole >= 0 && pts[0]!.pole < 0) pts[0] = last;
    }
    const regular = pts.filter((q) => q.pole < 0);
    if (regular.length < 2) return null;
    const n = pts.length;
    const free = (q: UV) => (q.pole >= 0 ? 1 - s.poles[q.pole]!.fixed : -1);

    // 주기 차원 펴기: 자유 차원이 그 차원인 극점 뒤에서 새 '토막'이 시작된다
    const runsByDim: number[][][] = [[], []];
    for (const d of [0, 1]) {
      const P = this.P[d]!;
      if (!(P > 0)) continue;
      let start = 0;
      const breaks: number[] = [];
      for (let i = 0; i < n; i++) if (free(pts[i]!) === d) breaks.push(i);
      if (breaks.length) start = (breaks[0]! + 1) % n;
      let ref = NaN;
      let run: number[] = [];
      const runs: number[][] = [];
      for (let k = 0; k < n; k++) {
        const i = (start + k) % n;
        const q = pts[i]!;
        if (free(q) === d) {
          if (run.length) runs.push(run);
          run = [];
          continue;
        }
        if (q.pole >= 0) continue; // 다른 차원이 자유인 극점(이 차원은 고정)
        let val = coord(q, d);
        if (!Number.isNaN(ref)) val += Math.round((ref - val) / P) * P;
        pts[i] = withCoord(q, d, val);
        ref = val;
        run.push(i);
      }
      if (run.length) runs.push(run);
      runsByDim[d] = runs;
    }
    // 여러 토막: 토막마다 주기 배수를 골라 넓이가 양수이면서 정의역을 넘지 않게
    for (const d of [0, 1]) {
      const runs = runsByDim[d]!;
      const P = this.P[d]!;
      if (runs.length < 2 || runs.length > 6) continue;
      const base = runs.map((r) => r.map((i) => coord(pts[i]!, d)));
      const full = this.fullArea();
      let bestK: number[] | null = null;
      let bestA = -Infinity;
      const ks = new Array<number>(runs.length).fill(0);
      const total = 3 ** (runs.length - 1);
      for (let c = 0; c < total; c++) {
        let x = c;
        for (let r = 1; r < runs.length; r++) {
          ks[r] = (x % 3) - 1;
          x = Math.floor(x / 3);
        }
        for (let r = 0; r < runs.length; r++)
          runs[r]!.forEach((i, j) => {
            pts[i] = withCoord(pts[i]!, d, base[r]![j]! + ks[r]! * P);
          });
        const a = signedArea(this.expandPoles(pts));
        if (a <= full * (1 + 1e-6) + 1e-12 && a > bestA) {
          bestA = a;
          bestK = ks.slice();
        }
      }
      const kk = bestK ?? ks.fill(0);
      for (let r = 0; r < runs.length; r++)
        runs[r]!.forEach((i, j) => {
          pts[i] = withCoord(pts[i]!, d, base[r]![j]! + kk[r]! * P);
        });
    }
    return this.expandPoles(pts);
  }

  private fullArea(): number {
    const s = this.s;
    const a = (s.u1 - s.u0) * (s.v1 - s.v0);
    return Number.isFinite(a) ? Math.abs(a) : Infinity;
  }

  /** 극점 하나를 앞뒤 점의 자유 좌표 사이 극선 위 점들로 펼친다 */
  private expandPoles(pts: UV[]): UV[] {
    const n = pts.length;
    if (!pts.some((q) => q.pole >= 0)) return pts;
    const out: UV[] = [];
    for (let i = 0; i < n; i++) {
      const q = pts[i]!;
      if (q.pole < 0) {
        out.push(q);
        continue;
      }
      const fixed = this.s.poles[q.pole]!.fixed;
      const fd = 1 - fixed;
      let prev: UV | null = null;
      let next: UV | null = null;
      for (let k = 1; k < n && !prev; k++) {
        const c = pts[(i - k + n) % n]!;
        if (c.pole < 0) prev = c;
      }
      for (let k = 1; k < n && !next; k++) {
        const c = pts[(i + k) % n]!;
        if (c.pole < 0) next = c;
      }
      if (!prev || !next) continue;
      const a = coord(prev, fd);
      const b = coord(next, fd);
      const steps = Math.max(1, Math.min(64, angleSteps(b - a, this.tol.angle)));
      for (let k = 0; k <= steps; k++) {
        const t = a + ((b - a) * k) / steps;
        out.push(fd === 0 ? { u: t, v: q.v, p: q.p, pole: q.pole } : { u: q.u, v: t, p: q.p, pole: q.pole });
        if (a === b) break;
      }
    }
    return out;
  }

  classify(pts: UV[]): LoopInfo {
    for (const d of [0, 1]) {
      const P = this.P[d]!;
      if (!(P > 0)) continue;
      const first = coord(pts[0]!, d);
      const last = coord(pts[pts.length - 1]!, d);
      const travel = last - first + wrapHalf(first - last, P);
      const k = Math.round(travel / P);
      if (k !== 0) return { pts, wrapDim: d, wrapSign: Math.sign(k), area: 0 };
    }
    return { pts, wrapDim: -1, wrapSign: 0, area: signedArea(pts) };
  }

  /** uv 선분 a→b 사이 안쪽 점(곡면 위)을 허용 오차에 맞춰 */
  private cutSamples(a: UV, b: UV): UV[] {
    const out: UV[] = [];
    const s = this.s;
    const cosLim = Math.cos(this.tol.angle);
    const rec = (ua: number, va: number, pa: V3, na: V3, ub: number, vb: number, pb: V3, nb: V3, depth: number) => {
      const um = (ua + ub) / 2;
      const vm = (va + vb) / 2;
      const pm = s.point(um, vm);
      const mid: V3 = [(pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2, (pa[2] + pb[2]) / 2];
      const err = dist(pm, mid);
      const bend = dot(na, nb) < cosLim && dist(pa, pb) > this.tol.chord;
      if (depth < 12 && (err > this.tol.chord || bend)) {
        const nm = s.normal(um, vm);
        rec(ua, va, pa, na, um, vm, pm, nm, depth + 1);
        out.push({ u: um, v: vm, p: pm, pole: -1 });
        rec(um, vm, pm, nm, ub, vb, pb, nb, depth + 1);
      }
    };
    const pa = this.surfPoint(a);
    const pb = this.surfPoint(b);
    rec(a.u, a.v, pa, s.normal(a.u, a.v), b.u, b.v, pb, s.normal(b.u, b.v), 0);
    // 극선 위 점은 극점 하나로
    for (const q of out) {
      const k = this.s.poleAt(q.p, this.eps);
      if (k >= 0) {
        q.p = this.s.polePoint(k);
        q.pole = k;
      }
    }
    return out;
  }

  private surfPoint(q: UV): V3 {
    return q.p;
  }

  /** 고리 a를 i에서 돌려 세우고 한 주기 옮긴 첫 점을 끝에 붙인다 */
  private rotateWrap(L: LoopInfo, i: number): UV[] {
    const d = L.wrapDim;
    const P = this.P[d]! * L.wrapSign;
    const n = L.pts.length;
    const out: UV[] = [];
    for (let k = 0; k < n; k++) {
      const j = (i + k) % n;
      const q = L.pts[j]!;
      out.push(j < i ? withCoord(q, d, coord(q, d) + P) : q);
    }
    out.push(withCoord(out[0]!, d, coord(out[0]!, d) + P));
    return out;
  }

  /** uv 선분 p→q가 고리들(주기만큼 옮긴 것 포함)의 변과 엇갈리는지 */
  private cutCrosses(p: UV, q: UV, loops: UV[][], d: number): boolean {
    const P = this.P[d]!;
    const shifts = P > 0 ? [-P, 0, P] : [0];
    for (const l of loops)
      for (const sh of shifts)
        for (let i = 0; i < l.length; i++) {
          const a = l[i]!;
          const b = l[(i + 1) % l.length]!;
          const ax = coord(a, d) + sh;
          const bx = coord(b, d) + sh;
          const A = d === 0 ? { u: ax, v: a.v } : { u: a.u, v: ax };
          const B = d === 0 ? { u: bx, v: b.v } : { u: b.u, v: bx };
          if (segmentsCross(p, q, A, B)) return true;
        }
    return false;
  }

  /** 띠 이음선: 아래 고리의 꼭대기 쪽 점에서 위 고리의 가까운 점으로, 고리·구멍과 엇갈리지 않는 것 */
  private pickBandCut(A: LoopInfo, B: LoopInfo, d: number, o: number, holes: LoopInfo[], c: number): [number, number] {
    const P = this.P[d]!;
    const order = A.pts.map((_, i) => i).filter((i) => A.pts[i]!.pole < 0);
    // 구멍을 피한 위치에 가까운 것 먼저, 그다음 높은 것
    order.sort((x, y) => {
      const dx = Math.abs(wrapHalf(coord(A.pts[x]!, d) - c, P));
      const dy = Math.abs(wrapHalf(coord(A.pts[y]!, d) - c, P));
      return dx - dy || coord(A.pts[y]!, o) - coord(A.pts[x]!, o);
    });
    const loops = [A.pts, B.pts, ...holes.map((h) => h.pts)];
    for (const ia of order.slice(0, 96)) {
      const a = A.pts[ia]!;
      const ib = this.nearestIndex(B.pts, d, coord(a, d));
      let bq = B.pts[ib]!;
      bq = withCoord(bq, d, coord(bq, d) + Math.round((coord(a, d) - coord(bq, d)) / P) * P);
      if (!this.cutCrosses(a, bq, loops, d)) return [ia, ib];
    }
    return [this.nearestIndex(A.pts, d, c), this.nearestIndex(B.pts, d, coord(A.pts[this.nearestIndex(A.pts, d, c)]!, d))];
  }

  /** 극선(정의역 끝)까지 닫는 이음선: 고리·구멍과 엇갈리지 않는 점(끝 쪽으로 가장 나온 점 우선) */
  private pickCapCut(A: LoopInfo, d: number, o: number, bound: number, holes: LoopInfo[], c: number): number {
    const P = this.P[d]!;
    const order = A.pts.map((_, i) => i).filter((i) => A.pts[i]!.pole < 0);
    order.sort((x, y) => {
      const ox = Math.abs(coord(A.pts[x]!, o) - bound);
      const oy = Math.abs(coord(A.pts[y]!, o) - bound);
      return ox - oy || Math.abs(wrapHalf(coord(A.pts[x]!, d) - c, P)) - Math.abs(wrapHalf(coord(A.pts[y]!, d) - c, P));
    });
    const loops = [A.pts, ...holes.map((h) => h.pts)];
    for (const ia of order.slice(0, 96)) {
      const a = A.pts[ia]!;
      if (!this.cutCrosses(a, withCoord(a, o, bound), loops, d)) return ia;
    }
    return this.nearestIndex(A.pts, d, c);
  }

  private nearestIndex(pts: UV[], d: number, c: number): number {
    const P = this.P[d]!;
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < pts.length; i++) {
      if (pts[i]!.pole >= 0) continue;
      const dd = Math.abs(wrapHalf(coord(pts[i]!, d) - c, P));
      if (dd < bestD) {
        bestD = dd;
        best = i;
      }
    }
    return best;
  }

  /** 구멍들이 차지하지 않는 이음선 위치(주기 차원 d) */
  private cutValue(d: number, holes: LoopInfo[], dflt: number): number {
    const P = this.P[d]!;
    const iv: [number, number][] = [];
    for (const h of holes) {
      let lo = Infinity;
      let hi = -Infinity;
      for (const q of h.pts) {
        lo = Math.min(lo, coord(q, d));
        hi = Math.max(hi, coord(q, d));
      }
      if (hi - lo >= P) return dflt;
      const a = ((lo % P) + P) % P;
      iv.push([a, a + (hi - lo)]);
    }
    if (!iv.length) return dflt;
    // 겹친 구간 합치고 가장 넓은 틈 가운데
    iv.sort((x, y) => x[0] - y[0]);
    const merged: [number, number][] = [];
    for (const [a, b] of iv) {
      const m = merged[merged.length - 1];
      if (m && a <= m[1]) m[1] = Math.max(m[1], b);
      else merged.push([a, b]);
    }
    let bestGap = -1;
    let best = dflt;
    for (let i = 0; i < merged.length; i++) {
      const end = merged[i]![1];
      const nextStart = i + 1 < merged.length ? merged[i + 1]![0] : merged[0]![0] + P;
      const gap = nextStart - end;
      if (gap > bestGap) {
        bestGap = gap;
        best = end + gap / 2;
      }
    }
    return best;
  }

  /** 고리들 → 다각형(바깥 + 구멍) 목록 */
  build(loops: LoopInfo[]): Polygon[] | string {
    // 넓이 없는 '틈' 고리(같은 모서리를 갔다 오는 고리)는 영역을 정하지 않는다
    loops = loops.filter((l) => l.wrapDim >= 0 || !isSlit(l.pts, l.area));
    if (!loops.length) return this.fullDomain();
    // 주기 차원을 한 바퀴 다 덮는 닫힌 고리(이음선을 갔다 오는 띠 — 원환 필렛 고리 등)는 구멍일 수 없다: 이음선 양쪽이 모두 면이어야
    // 하므로 띠 자신이 면이다. 거꾸로 돌면(FACE_BOUND 방향이 어긋난 파일) 뒤집어 바깥 고리로 쓴다 — 구멍으로 두면 정의역 전체에서
    // 정의역 끝과 겹친 구멍을 빼려다 곡면 전체를 덮거나 뒤엉킨 삼각형이 된다
    loops = loops.map((l) => (l.wrapDim < 0 && l.area < 0 && this.spansPeriod(l.pts) ? this.reverseInfo(l) : l));
    const closed = loops.filter((l) => l.wrapDim < 0);
    const wrapping = loops.filter((l) => l.wrapDim >= 0);
    let outers = closed.filter((l) => l.area > 0);
    let holes = closed.filter((l) => l.area <= 0);
    const polys: Polygon[] = [];

    if (wrapping.length) {
      const d = wrapping[0]!.wrapDim;
      const o = 1 - d;
      const P = this.P[d]!;
      const ws = wrapping.filter((l) => l.wrapDim === d);
      // 다른 차원 평균으로 정렬
      const avg = (l: LoopInfo) => l.pts.reduce((s, q) => s + coord(q, o), 0) / l.pts.length;
      ws.sort((a, b) => avg(a) - avg(b));
      // d=0(u로 돈다): +방향 고리는 위(v 큰 쪽)가 면, d=1: +방향 고리는 u 작은 쪽이 면
      const lowSign = d === 0 ? 1 : -1;
      if (ws.length > 2) this.notes.push('한 면에 한 바퀴 도는 고리가 셋 이상(앞의 둘만 씀)');
      let main: UV[];
      if (ws.length >= 2) {
        // 방향이 맞는 짝(아래 고리는 lowSign, 위 고리는 반대)이면 방향을 믿고, 다른 차원이 주기면 위 고리를 아래 고리 위로 옮긴다
        const Po = this.P[o]!;
        const lows = ws.filter((l) => l.wrapSign === lowSign);
        const highs = ws.filter((l) => l.wrapSign === -lowSign);
        let A: LoopInfo;
        let B: LoopInfo;
        if (lows.length && highs.length && (Po > 0 || avg(highs[0]!) > avg(lows[0]!))) {
          A = lows[0]!;
          B = highs[0]!;
          if (Po > 0) {
            const k = Math.floor((avg(B) - avg(A)) / Po);
            if (k) B = { ...B, pts: B.pts.map((q) => withCoord(q, o, coord(q, o) - k * Po)) };
          }
        } else {
          A = ws[0]!;
          B = ws[1]!;
          if (A.wrapSign !== lowSign) A = this.reverseInfo(A);
          if (B.wrapSign !== -lowSign) B = this.reverseInfo(B);
        }
        const c = this.cutValue(d, holes, coord(A.pts[0]!, d));
        const [ia, ib] = this.pickBandCut(A, B, d, o, holes, c);
        const Ar = this.rotateWrap(A, ia);
        let Br = this.rotateWrap(B, ib);
        // B 첫 점이 A 끝 점(한 주기 옮긴 첫 점) 근처에 오게
        const shift = Math.round((coord(Ar[Ar.length - 1]!, d) - coord(Br[0]!, d)) / P) * P;
        if (shift) Br = Br.map((q) => withCoord(q, d, coord(q, d) + shift));
        // 이음선: A 첫 점 → B 끝 점(같은 3D 곡선을 한 주기 옮겨 반대쪽에도 쓴다)
        const cut = this.cutSamples(Ar[0]!, Br[Br.length - 1]!);
        const sh = coord(Ar[Ar.length - 1]!, d) - coord(Ar[0]!, d);
        main = [...Ar, ...cut.map((q) => withCoord(q, d, coord(q, d) + sh)), ...Br, ...cut.slice().reverse()];
      } else {
        const A = ws[0]!;
        const hiSide = (d === 0) === A.wrapSign > 0;
        const b = this.bound(o, hiSide);
        if (!Number.isFinite(b)) return '한 바퀴 도는 경계 하나로는 닫을 수 없는 면';
        const c = this.cutValue(d, holes, coord(A.pts[0]!, d));
        const Ar = this.rotateWrap(A, this.pickCapCut(A, d, o, b, holes, c));
        const first = Ar[0]!;
        const lastQ = Ar[Ar.length - 1]!;
        const sh = coord(lastQ, d) - coord(first, d);
        const poleK = this.poleOnLine(o, b);
        const corner = (q: UV): UV => {
          const r = withCoord(q, o, b);
          const p = poleK >= 0 ? this.s.polePoint(poleK) : this.s.point(r.u, r.v);
          return { ...r, p, pole: poleK };
        };
        const c0 = corner(first);
        const c1 = { ...withCoord(c0, d, coord(c0, d) + sh), p: c0.p };
        const cut = this.cutSamples(first, c0);
        // 극선(또는 정의역 끝) 위: lastQ 쪽에서 first 쪽으로
        const line: UV[] = [];
        const steps = Math.max(1, Math.min(256, angleSteps(sh, this.tol.angle)));
        for (let k = 1; k < steps; k++) {
          const r = withCoord(c1, d, coord(c1, d) - (sh * k) / steps);
          line.push(poleK >= 0 ? { ...r, p: c1.p } : { ...r, p: this.s.point(r.u, r.v) });
        }
        const lineFine = poleK >= 0 ? line : this.refineLine(c1, line, c0);
        main = [...Ar, ...cut.map((q) => withCoord(q, d, coord(q, d) + sh)), c1, ...lineFine, c0, ...cut.slice().reverse()];
      }
      polys.push({ outer: main, holes: [] });
      // 구멍을 주 다각형 범위로 옮긴다(닫힌 바깥 고리가 따로 있으면 별도 다각형)
      for (const h of holes) polys[0]!.holes.push(this.shiftInto(h.pts, main));
      for (const l of outers) polys.push({ outer: this.shiftInto(l.pts, main), holes: [] });
      return polys;
    }

    if (!outers.length && holes.length) {
      // 닫힌 곡면(구·원환 등)에 구멍만 있으면 정의역 전체가 바깥
      const s = this.s;
      if ((s.periodU > 0 || s.periodV > 0) && [s.u0, s.u1, s.v0, s.v1].every(Number.isFinite)) return this.fullDomain(holes);
      // 아니면 방향이 뒤집힌 파일: 가장 큰 것을 바깥으로
      holes.sort((a, b) => a.area - b.area);
      this.reversed = true;
      const big = this.reverseInfo(holes[0]!);
      outers = [big];
      holes = holes.slice(1);
    }
    if (!outers.length) return '경계 고리 없음';
    outers.sort((a, b) => b.area - a.area);
    for (const o of outers) polys.push({ outer: o.pts, holes: [] });
    for (const h of holes) {
      let target = polys[0]!;
      let pts = this.shiftInto(h.pts, target.outer);
      if (polys.length > 1) {
        for (const pg of polys) {
          const cand = this.shiftInto(h.pts, pg.outer);
          const q = cand[0]!;
          if (pointInPoly(q.u, q.v, pg.outer)) {
            target = pg;
            pts = cand;
            break;
          }
        }
      }
      target.holes.push(pts);
    }
    return polys;
  }

  private refineLine(a: UV, line: UV[], b: UV): UV[] {
    // 정의역 끝(극이 아닌) 선: 곡면 위 점 그대로 쓰되 충분히 촘촘하게
    const all = [a, ...line, b];
    const out: UV[] = [];
    for (let i = 0; i + 1 < all.length; i++) {
      if (i > 0) out.push(all[i]!);
      for (const q of this.cutSamples(all[i]!, all[i + 1]!)) out.push(q);
    }
    return out;
  }

  /** 고리가 어느 주기 차원에서 한 주기를 다 덮는지(펴 놓은 좌표의 폭 ≥ 주기) */
  private spansPeriod(pts: UV[]): boolean {
    for (const d of [0, 1]) {
      const P = this.P[d]!;
      if (!(P > 0)) continue;
      let lo = Infinity;
      let hi = -Infinity;
      for (const q of pts) {
        if (q.pole >= 0) continue;
        const x = coord(q, d);
        if (x < lo) lo = x;
        if (x > hi) hi = x;
      }
      if (hi - lo >= P * (1 - 1e-6)) return true;
    }
    return false;
  }

  reverseInfo(l: LoopInfo): LoopInfo {
    const pts = l.pts.slice().reverse();
    return { pts, wrapDim: l.wrapDim, wrapSign: -l.wrapSign, area: -l.area };
  }

  /** 고리를 주기만큼 옮겨 기준 다각형의 범위 안으로 */
  private shiftInto(pts: UV[], ref: UV[]): UV[] {
    let out = pts;
    for (const d of [0, 1]) {
      const P = this.P[d]!;
      if (!(P > 0)) continue;
      let lo = Infinity;
      let hi = -Infinity;
      for (const q of ref) {
        lo = Math.min(lo, coord(q, d));
        hi = Math.max(hi, coord(q, d));
      }
      const c = out.reduce((s, q) => s + coord(q, d), 0) / out.length;
      let k = 0;
      if (c < lo || c > hi) k = Math.round(((lo + hi) / 2 - c) / P);
      if (k) out = out.map((q) => withCoord(q, d, coord(q, d) + k * P));
    }
    return out;
  }

  /** 정의역 전체(경계 없는 닫힌 곡면: 구 전체, 원환 전체) */
  fullDomain(holes: LoopInfo[] = []): Polygon[] | string {
    const s = this.s;
    if (![s.u0, s.u1, s.v0, s.v1].every(Number.isFinite)) return '경계 없는 면(정의역이 무한)';
    // 주기 차원은 구멍을 피해 이음선 위치를 고른다
    const U0 = s.periodU > 0 ? this.cutValue(0, holes, s.u0) : s.u0;
    const V0 = s.periodV > 0 ? this.cutValue(1, holes, s.v0) : s.v0;
    const U1 = U0 + (s.u1 - s.u0);
    const V1 = V0 + (s.v1 - s.v0);
    const mk = (u: number, v: number): UV => {
      let pole = -1;
      for (let k = 0; k < s.poles.length; k++) {
        const pl = s.poles[k]!;
        if ((pl.fixed === 0 ? u : v) === pl.value) pole = k;
      }
      return { u, v, p: pole >= 0 ? s.polePoint(pole) : s.point(u, v), pole };
    };
    const c00 = mk(U0, V0);
    const c10 = { ...mk(U1, V0), p: s.periodU > 0 ? c00.p : s.point(U1, V0) };
    const c01 = { ...mk(U0, V1), p: s.periodV > 0 ? c00.p : s.point(U0, V1) };
    const c11 = { ...mk(U1, V1), p: s.periodU > 0 ? c01.p : s.periodV > 0 ? c10.p : s.point(U1, V1) };
    if (c00.pole >= 0) c10.p = c00.p;
    if (c01.pole >= 0) c11.p = c01.p;
    // 이음선(주기 차원의 양 끝) 점은 같은 3D를 쓰게 한 번만 구한다
    const right = this.edgeSamples(c10, c11);
    const bottom = this.edgeSamples(c00, c10);
    const top = s.periodV > 0 ? bottom.map((q) => ({ ...q, v: V1 })).reverse() : this.edgeSamples(c11, c01);
    const left = s.periodU > 0 ? right.map((q) => ({ ...q, u: U0 })).reverse() : this.edgeSamples(c01, c00);
    const outer: UV[] = [c00, ...bottom, c10, ...right, c11, ...top, c01, ...left];
    return [{ outer, holes: holes.map((h) => this.shiftInto(h.pts, outer)) }];
  }

  private edgeSamples(a: UV, b: UV): UV[] {
    if (a.pole >= 0 && a.pole === b.pole) {
      const out: UV[] = [];
      const steps = Math.max(1, angleSteps(Math.max(Math.abs(b.u - a.u), Math.abs(b.v - a.v)), this.tol.angle));
      for (let k = 1; k < steps; k++) out.push({ u: a.u + ((b.u - a.u) * k) / steps, v: a.v + ((b.v - a.v) * k) / steps, p: a.p, pole: a.pole });
      return out;
    }
    return this.cutSamples(a, b);
  }
}

const onFolds = (x: number, folds: readonly number[]): boolean => folds.some((k) => Math.abs(x - k) <= 1e-9 * (1 + Math.abs(k)));

/** 삼각화 결과를 다듬는 데 쓰는 정점 저장소. 583차: 자라는 형식 배열이고(앞의 n개만 뜻이 있다) 면마다 다시 쓴다(takeVerts) */
class Verts {
  n = 0;
  u = new Float64Array(64);
  v = new Float64Array(64);
  xy = new Float64Array(128);
  p = new Float64Array(192);
  nrm = new Float64Array(192);
  /** 꺾임 선 위 정점(1) — 곡면에 꺾임 선이 있을 때만 적는다 */
  private fold = new Uint8Array(64);
  /** 곡면에 꺾임 선(foldsU · foldsV)이 있다 */
  folded = false;
  constructor(
    public s: Surface,
    public su: number,
    public sv: number,
  ) {
    this.start(s, su, sv);
  }
  /** 비우고 새 다각형을 시작한다 */
  start(s: Surface, su: number, sv: number): void {
    this.n = 0;
    this.s = s;
    this.su = su;
    this.sv = sv;
    this.folded = s.foldsU.length > 0 || s.foldsV.length > 0;
  }
  onFold(i: number): boolean {
    return this.folded && this.fold[i] === 1;
  }
  /** 정점 i의 법선 — 꺾임 선 위 정점은 두 쪽 법선이 다르니 매개변수 (u, v) 쪽 것 */
  toward(i: number, u: number, v: number): V3 {
    if (!this.onFold(i)) return this.N(i);
    return this.s.normal(this.u[i]! + (u - this.u[i]!) * 1e-6, this.v[i]! + (v - this.v[i]!) * 1e-6);
  }
  /** 정점을 넣는다: 3D 점은 부르는 쪽이 p의 그 자리에 적는다 */
  private push(u: number, v: number): number {
    const i = this.n++;
    if (i === this.u.length) this.grow();
    this.u[i] = u;
    this.v[i] = v;
    this.xy[i * 2] = u * this.su;
    this.xy[i * 2 + 1] = v * this.sv;
    if (this.folded) this.fold[i] = onFolds(u, this.s.foldsU) || onFolds(v, this.s.foldsV) ? 1 : 0;
    this.s.normalAt(u, v, this.nrm, i * 3);
    return i;
  }
  private grow(): void {
    const wide = (a: Float64Array) => {
      const b = new Float64Array(a.length * 2);
      b.set(a);
      return b;
    };
    this.v = wide(this.v);
    this.xy = wide(this.xy);
    this.p = wide(this.p);
    this.nrm = wide(this.nrm);
    const f = new Uint8Array(this.fold.length * 2);
    f.set(this.fold);
    this.fold = f;
    // 크기를 재는 배열은 맨 나중에(Halves.size와 같은 까닭)
    this.u = wide(this.u);
  }
  add(u: number, v: number, p: V3): number {
    const i = this.push(u, v);
    this.p[i * 3] = p[0];
    this.p[i * 3 + 1] = p[1];
    this.p[i * 3 + 2] = p[2];
    return i;
  }
  /** 3D 점이 from[k…k+2]인 정점을 넣는다 */
  addAt(u: number, v: number, from: Float64Array, k: number): number {
    const i = this.push(u, v);
    this.p[i * 3] = from[k]!;
    this.p[i * 3 + 1] = from[k + 1]!;
    this.p[i * 3 + 2] = from[k + 2]!;
    return i;
  }
  /** 곡면 위 점(u, v)을 넣는다 */
  addOn(u: number, v: number): number {
    const i = this.push(u, v);
    this.s.pointAt(u, v, this.p, i * 3);
    return i;
  }
  P(i: number): V3 {
    return [this.p[i * 3]!, this.p[i * 3 + 1]!, this.p[i * 3 + 2]!];
  }
  N(i: number): V3 {
    return [this.nrm[i * 3]!, this.nrm[i * 3 + 1]!, this.nrm[i * 3 + 2]!];
  }
}

/** 다시 쓰는 정점 저장소와 지금 다각형이 가져간 수(극점 둘레를 따로 나누는 면은 둘을 함께 쓴다) */
let VERTS: Verts[] = [];
let vertsTaken = 0;
/** 이보다 큰 저장소(정점 수)는 면을 마치면 버린다 */
const VERTS_KEEP = 1 << 16;
function takeVerts(s: Surface, su: number, sv: number): Verts {
  const vs = VERTS[vertsTaken];
  if (vs) vs.start(s, su, sv);
  return (VERTS[vertsTaken++] = vs ?? new Verts(s, su, sv));
}

const KEY = 67108864; // 2^26

/**
 * 삼각형 a·b·c(감긴 차례)의 법선과 세 정점 법선 합의 내적(음수면 접힘 — 곡면 법선 약속이 감기와 같을 때). 562차: 꺾임 선 위 정점은 삼각형 쪽 법선으로 —
 * 120°보다 크게 꺾인 선에 변을 댄 삼각형이 반대쪽 법선 둘에 눌려 접힌 것으로 읽혀, 꺾임 선을 따라 끝없이 나뉘었다
 */
function foldDot(vs: Verts, a: number, b: number, c: number): number {
  const { p, nrm } = vs;
  const px = p[a * 3]!;
  const py = p[a * 3 + 1]!;
  const pz = p[a * 3 + 2]!;
  const ax = p[b * 3]! - px;
  const ay = p[b * 3 + 1]! - py;
  const az = p[b * 3 + 2]! - pz;
  const bx = p[c * 3]! - px;
  const by = p[c * 3 + 1]! - py;
  const bz = p[c * 3 + 2]! - pz;
  const x = ay * bz - az * by;
  const y = az * bx - ax * bz;
  const z = ax * by - ay * bx;
  if (vs.onFold(a) || vs.onFold(b) || vs.onFold(c)) {
    const u = (vs.u[a]! + vs.u[b]! + vs.u[c]!) / 3;
    const v = (vs.v[a]! + vs.v[b]! + vs.v[c]!) / 3;
    const [na, nb, nc] = [vs.toward(a, u, v), vs.toward(b, u, v), vs.toward(c, u, v)];
    return x * (na[0] + nb[0] + nc[0]) + y * (na[1] + nb[1] + nc[1]) + z * (na[2] + nb[2] + nc[2]);
  }
  return x * (nrm[a * 3]! + nrm[b * 3]! + nrm[c * 3]!) + y * (nrm[a * 3 + 1]! + nrm[b * 3 + 1]! + nrm[c * 3 + 1]!) + z * (nrm[a * 3 + 2]! + nrm[b * 3 + 2]! + nrm[c * 3 + 2]!);
}

/**
 * 무향 모서리(정점 번호 둘) → 차례 번호 해시(열린 주소, 형식 배열). 처음 넣은 차례대로 번호를 매긴다 —
 * Map에 큰 수 열쇠(a·2^26 + b)를 넣던 것보다 빠르고, 차례가 같아 결과도 같다
 */
export class EdgeHash {
  size = 0;
  lo: Int32Array;
  hi: Int32Array;
  private table: Int32Array;
  private mask: number;
  /** @param expect 넣을 모서리 수 어림(미리 자리를 잡아 늘리기를 줄인다) */
  constructor(expect = 32) {
    const n = Math.max(32, expect);
    let cap = 64;
    while (cap < n * 2) cap *= 2;
    this.lo = new Int32Array(n);
    this.hi = new Int32Array(n);
    this.table = new Int32Array(cap).fill(-1);
    this.mask = cap - 1;
  }
  private slot(a: number, b: number): number {
    let h = (Math.imul(a, 0x9e3779b1) ^ Math.imul(b, 0x85ebca6b)) & this.mask;
    for (;;) {
      const i = this.table[h]!;
      if (i < 0 || (this.lo[i] === a && this.hi[i] === b)) return h;
      h = (h + 1) & this.mask;
    }
  }
  /** 모서리 번호(없으면 -1) */
  find(x: number, y: number): number {
    return this.table[this.slot(x < y ? x : y, x < y ? y : x)]!;
  }
  /** 모서리 번호(없으면 새로 넣는다) */
  add(x: number, y: number): number {
    const a = x < y ? x : y;
    const b = x < y ? y : x;
    let h = this.slot(a, b);
    const hit = this.table[h]!;
    if (hit >= 0) return hit;
    if ((this.size + 1) * 2 > this.mask) {
      this.grow();
      h = this.slot(a, b);
    }
    if (this.size === this.lo.length) {
      const lo = new Int32Array(this.size * 2);
      const hi = new Int32Array(this.size * 2);
      lo.set(this.lo);
      hi.set(this.hi);
      this.lo = lo;
      this.hi = hi;
    }
    const i = this.size++;
    this.lo[i] = a;
    this.hi[i] = b;
    this.table[h] = i;
    return i;
  }
  private grow(): void {
    this.table = new Int32Array(this.table.length * 2).fill(-1);
    this.mask = this.table.length - 1;
    for (let i = 0; i < this.size; i++) this.table[this.slot(this.lo[i]!, this.hi[i]!)] = i;
  }
}

/** Halves.seen의 표시 */
export const CALM = 1;
const LEGAL = 2;
const MADE = 4;
/** 나눠야 하지만 이번에는 미룬 모서리(601차). CALM처럼 두 끝만으로 정해진 답이다 */
const FAR = 8;
const KEPT = CALM | FAR;

/** 같은 삼각형의 다음 · 앞 반모서리 */
const after = (e: number): number => (e % 3 === 2 ? e - 2 : e + 1);
const before = (e: number): number => (e % 3 === 0 ? e + 2 : e - 1);

/**
 * 583차: 다듬는 동안의 그물. 반모서리 e = 3t + k는 삼각형 t의 k번째 정점에서 다음 정점으로 가는 변이다. 앞 번의 짝과 판정을 이어 쓰므로 되풀이마다 모서리 표를
 * 처음부터 만들지 않는다. 면마다 새로 만들지 않고 다시 쓴다(앞의 n개만 뜻이 있다)
 */
export class Halves {
  /** 반모서리 수(삼각형 × 3) */
  n = 0;
  /** 반모서리마다 시작 정점 */
  tri = new Int32Array(0);
  /** 맞은편 반모서리. 삼각형 둘이 쓰는 모서리만, 아니면 −1 */
  twin = new Int32Array(0);
  /**
   * 앞서 본 답을 잇는 표시: CALM = 나누지 않아도 되는 모서리(두 반모서리에 함께), FAR = 나눠야 하는데 미룬 모서리, LEGAL = 이 반모서리에서 보아 뒤집지 않아도 되는 모서리.
   * 정점은 한번 넣으면 바뀌지 않으므로 앞의 둘은 두 끝 정점이, 뒤는 두 쪽 삼각형이 그대로면 답도 같다. MADE는 legalize가 도는 동안 뒤집어 만든 모서리
   */
  seen = new Uint8Array(0);
  /** 그대로 두어도 되는 삼각형으로 본 것(1) — 세 정점이 그대로일 때만 이어 쓴다 */
  fine = new Uint8Array(0);
  /** 나누는 모서리의 가운데 정점(없으면 −1)과, 나눈 뒤 앞쪽 · 뒤쪽 토막이 간 반모서리 */
  mid = new Int32Array(0);
  head = new Int32Array(0);
  tail = new Int32Array(0);

  size(n: number): void {
    this.n = n;
    if (n <= this.tri.length) return;
    const m = Math.max(384, Math.ceil((n * 1.5) / 3) * 3);
    this.twin = new Int32Array(m);
    this.seen = new Uint8Array(m);
    this.fine = new Uint8Array(m / 3);
    this.mid = new Int32Array(m);
    this.head = new Int32Array(m);
    this.tail = new Int32Array(m);
    // 크기를 재는 배열은 맨 나중에: 메모리를 잡지 못해 멈춘 뒤 다시 쓰여도 길이가 어긋나지 않는다
    this.tri = new Int32Array(m);
  }
  load(tris: readonly number[]): void {
    this.size(tris.length);
    for (let e = 0; e < tris.length; e++) this.tri[e] = tris[e]!;
    this.seen.fill(0, 0, this.n);
    this.fine.fill(0, 0, this.n / 3);
  }
  take(): number[] {
    const { n, tri } = this;
    const out = new Array<number>(n);
    for (let e = 0; e < n; e++) out[e] = tri[e]!;
    return out;
  }

  /**
   * 정점 번호로 짝을 잇는다. 고른 그물이면 참: 모서리마다 삼각형이 많아야 둘이고, 둘은 서로 반대로 돌고, 정점마다 삼각형이 한 부채로 이어진다.
   * 고른 그물은 나누고 뒤집어도 고르게 남아(legalize가 이미 있는 모서리를 또 만들지 않는 한) 짝을 다시 잇지 않아도 된다. 깨진 경계의 겹친 삼각형은 아니다
   */
  link(nv: number): boolean {
    const { n, tri, twin } = this;
    const edges = new EdgeHash(Math.ceil(n * 0.6));
    const first = new Int32Array(n);
    const count = new Uint8Array(n);
    let even = true;
    for (let e = 0; e < n; e++) {
      const a = tri[e]!;
      const b = tri[after(e)]!;
      const i = edges.add(a, b);
      twin[e] = -1;
      if (!count[i]) {
        first[i] = e;
        count[i] = 1;
        if (a === b) even = false;
        continue;
      }
      const f = first[i]!;
      if (count[i] === 1) {
        twin[e] = f;
        twin[f] = e;
        count[i] = 2;
        if (tri[f] !== b) even = false;
      } else {
        if (count[i] === 2) {
          twin[twin[f]!] = -1;
          twin[f] = -1;
          count[i] = 3;
        }
        even = false;
      }
    }
    if (!even) return false;
    // 정점의 부채: 나가는 반모서리 하나에서 두 쪽으로 돌아 모두 만나는지
    const from = new Int32Array(nv).fill(-1);
    const deg = new Int32Array(nv);
    for (let e = 0; e < n; e++) {
      from[tri[e]!] = e;
      deg[tri[e]!]!++;
    }
    for (let v = 0; v < nv; v++) {
      const e0 = from[v]!;
      if (e0 < 0) continue;
      let met = 1;
      let e = twin[before(e0)]!;
      for (; e >= 0 && e !== e0; e = twin[before(e)]!) met++;
      if (e < 0) for (let t = twin[e0]!; t >= 0; t = twin[after(t)]!) met++;
      if (met !== deg[v]) return false;
    }
    return true;
  }
}

/** 번갈아 쓰는 그물 둘과 뒤집기의 셈 칸 */
let HALVES: [Halves, Halves] = [new Halves(), new Halves()];
let STACK = new Int32Array(0);
/** 쌓아 둔 반모서리(1). 뒤집기가 끝나면 모두 0이다 */
let QUEUED = new Uint8Array(0);
/** 이보다 큰 그물(반모서리 수)의 셈 칸은 면을 마치면 버린다 */
const HALVES_KEEP = 1 << 18;

/**
 * 모서리 e의 두 끝을 잇는 모서리가 또 있는지. 두 정점의 부채를 번갈아 돌아 작은 쪽이 끝나면 그친다: 한 정점에 삼각형이 아주 많아도
 * (한 점에서 뻗은 부채 꼴) 맞은편 정점의 부채만큼만 본다
 */
function twice(tri: Int32Array, twin: Int32Array, e: number): boolean {
  const f = twin[e]!;
  const p = tri[e]!;
  const q = tri[f]!;
  let a = e;
  let b = f;
  // 부채를 한쪽으로 돌다 경계에 닿으면 처음 자리에서 반대쪽으로
  let backA = false;
  let backB = false;
  for (;;) {
    const x = before(a);
    const y = before(b);
    if ((tri[x] === q && x !== f) || (tri[y] === p && y !== e)) return true;
    a = twin[backA ? after(a) : x]!;
    if (a < 0 && !backA) {
      backA = true;
      a = f;
    }
    b = twin[backB ? after(b) : y]!;
    if (b < 0 && !backB) {
      backB = true;
      b = e;
    }
    if (a < 0 || a === e || b < 0 || b === f) return false;
  }
}

/**
 * 고른 그물의 Lawson 뒤집기. earcut의 refine과 같은 차례 · 같은 셈이라 답이 같고, 짝을 모서리 표로 찾는 대신 이어 온 것을 쓴다(되풀이마다 모든 변을 표에 넣고 찾던 몫을 던다).
 * 이미 있는 모서리를 또 만들었으면(겹친 삼각형 — 깨진 경계) 거짓: 그 뒤로는 짝을 정점 번호로 다시 이어야 한다
 */
export function legalize(g: Halves, xy: Float64Array): boolean {
  const { n, tri: t, twin, seen, fine } = g;
  if (STACK.length < n) {
    QUEUED = new Uint8Array(g.tri.length);
    STACK = new Int32Array(g.tri.length);
  }
  const stack = STACK;
  const queued = QUEUED;
  let flipped = false;
  let i = 0;
  for (let e = 0; e < n; e++) {
    const s = twin[e]!;
    if (s < 0 || s > e) continue;
    queued[s] = 1;
    stack[i++] = s;
  }
  while (i > 0) {
    const a = stack[--i]!;
    queued[a] = 0;
    const b = twin[a]!;
    // 앞 번에 이 반모서리에서 본 네 점이 그대로면 답도 그대로다
    if (b < 0 || seen[a]! & LEGAL) continue;
    const ka = a % 3;
    const kb = b % 3;
    const al = ka === 2 ? a - 2 : a + 1;
    const ar = ka ? a - 1 : a + 2;
    const br = kb === 2 ? b - 2 : b + 1;
    const bl = kb ? b - 1 : b + 2;
    const p0 = t[ar]!;
    const pr = t[a]!;
    const pl = t[al]!;
    const p1 = t[bl]!;
    const x0 = xy[p0 * 2]!;
    const y0 = xy[p0 * 2 + 1]!;
    const xr = xy[pr * 2]!;
    const yr = xy[pr * 2 + 1]!;
    const xl = xy[pl * 2]!;
    const yl = xy[pl * 2 + 1]!;
    const x1 = xy[p1 * 2]!;
    const y1 = xy[p1 * 2 + 1]!;
    // 외접원 안인지 먼저 — 거의 모든 모서리가 여기서 끝난다
    const dx = x0 - x1;
    const dy = y0 - y1;
    const ex = xr - x1;
    const ey = yr - y1;
    const fx = xl - x1;
    const fy = yl - y1;
    const ap = dx * dx + dy * dy;
    const bp = ex * ex + ey * ey;
    const cp = fx * fx + fy * fy;
    const s = ap + bp + cp;
    if (dx * (ey * cp - bp * fy) - dy * (ex * cp - bp * fx) + ap * (ex * fy - ey * fx) <= 1e-13 * s * s) {
      seen[a] = seen[a]! | LEGAL;
      continue;
    }
    // 네 점이 볼록해야 뒤집는다
    if (!((xr - x0) * (y1 - y0) - (yr - y0) * (x1 - x0) > 0 && (x1 - x0) * (yl - y0) - (y1 - y0) * (xl - x0) > 0)) continue;
    flipped = true;
    t[a] = p1;
    t[b] = p0;
    const hbl = twin[bl]!;
    const har = twin[ar]!;
    twin[a] = hbl;
    if (hbl >= 0) twin[hbl] = a;
    twin[b] = har;
    if (har >= 0) twin[har] = b;
    twin[ar] = bl;
    twin[bl] = ar;
    seen[a] = seen[bl]! & ~LEGAL;
    seen[b] = seen[ar]! & ~LEGAL;
    seen[ar] = seen[bl] = MADE;
    seen[al] = seen[al]! & ~LEGAL;
    seen[br] = seen[br]! & ~LEGAL;
    fine[(a / 3) | 0] = 0;
    fine[(b / 3) | 0] = 0;
    // 둘레 네 모서리는 한쪽 삼각형이 바뀌었으니 다시 본다
    for (let k = 0; k < 4; k++) {
      const e = k === 0 ? a : k === 1 ? b : k === 2 ? al : br;
      const f = twin[e]!;
      if (f < 0) continue;
      seen[f] = seen[f]! & ~LEGAL;
      if (queued[e]) continue;
      queued[e] = 1;
      stack[i++] = e;
    }
  }
  let even = true;
  if (flipped)
    for (let e = 0; e < n; e++) {
      if (!(seen[e]! & MADE)) continue;
      seen[e] = seen[e]! & ~MADE;
      if (even && twin[e]! > e && twice(t, twin, e)) even = false;
    }
  return even;
}

/** 뒤집기를 하고 짝을 맞춰 둔다. 고른 그물로 남으면 참 */
function settle(g: Halves, vs: Verts, even: boolean): boolean {
  if (even) {
    if (legalize(g, vs.xy)) return true;
  } else {
    // 겹친 삼각형이 있는 그물은 정점 번호로 짝을 찾는 원래 셈으로. 정점이 바뀐 자리는 판정을 지운다
    const { n, seen, fine } = g;
    const tri = g.tri.subarray(0, n);
    const was = tri.slice();
    lawson(tri as unknown as number[], vs.xy, 2);
    for (let e = 0; e < n; e += 3) if (tri[e] !== was[e] || tri[e + 1] !== was[e + 1] || tri[e + 2] !== was[e + 2]) seen[e] = seen[e + 1] = seen[e + 2] = fine[e / 3] = 0;
  }
  g.link(vs.n);
  return false;
}

/**
 * 삼각형 a·b·c를 나누는 모양. 색인은 나누는 변의 표(ab 1 · bc 2 · ca 4의 합)이고, 저마다 [새 삼각형의 정점(0 ~ 2 = a · b · c, 3 ~ 5 = ab · bc · ca의 가운데),
 * 변마다 앞쪽 · 뒤쪽 토막이 간 자리 여섯(나누지 않은 변은 둘이 같다), 안에 생긴 변의 두 자리씩]
 */
const SPLITS: readonly (readonly [readonly number[], readonly number[], readonly number[]])[] = [
  [[0, 1, 2], [0, 0, 1, 1, 2, 2], []],
  [[0, 3, 2, 3, 1, 2], [0, 3, 4, 4, 2, 2], [1, 5]],
  [[0, 1, 4, 0, 4, 2], [0, 0, 1, 4, 5, 5], [2, 3]],
  [[3, 1, 4, 0, 3, 4, 0, 4, 2], [3, 0, 1, 7, 8, 8], [2, 4, 5, 6]],
  [[0, 1, 5, 5, 1, 2], [0, 0, 4, 4, 5, 2], [1, 3]],
  [[0, 3, 5, 3, 1, 2, 3, 2, 5], [0, 3, 4, 4, 7, 2], [1, 8, 5, 6]],
  [[5, 4, 2, 0, 1, 4, 0, 4, 5], [3, 3, 4, 1, 2, 8], [0, 7, 5, 6]],
  [[0, 3, 5, 3, 1, 4, 5, 4, 2, 3, 4, 5], [0, 3, 4, 7, 8, 2], [1, 11, 5, 9, 6, 10]],
];

/** 나눈 그물을 to에 적는다. 나누지 않은 변과 삼각형의 판정은 그대로 이어 쓴다 */
export function splitInto(g: Halves, to: Halves, splits: number): void {
  const { n, tri, twin, seen, fine, mid, head, tail } = g;
  // 삼각형 수는 (삼각형마다 나누는 변의 수)만큼 는다: 나누는 모서리는 모두 삼각형 둘이 쓴다
  to.size(n + splits * 6);
  const { tri: T, twin: W, seen: C, fine: F } = to;
  C.fill(0, 0, to.n);
  let q = 0;
  for (let e = 0; e < n; e += 3) {
    const m0 = mid[e]!;
    const m1 = mid[e + 1]!;
    const m2 = mid[e + 2]!;
    if (m0 < 0 && m1 < 0 && m2 < 0) {
      F[q / 3] = fine[e / 3]!;
      for (let k = 0; k < 3; k++) {
        T[q + k] = tri[e + k]!;
        C[q + k] = seen[e + k]!;
        head[e + k] = tail[e + k] = q + k;
      }
      q += 3;
      continue;
    }
    const [v, out, inner] = SPLITS[(m0 >= 0 ? 1 : 0) | (m1 >= 0 ? 2 : 0) | (m2 >= 0 ? 4 : 0)]!;
    for (let k = 0; k < v.length; k++) {
      const x = v[k]!;
      T[q + k] = x < 3 ? tri[e + x]! : mid[e + x - 3]!;
    }
    for (let k = 0; k < 3; k++) {
      head[e + k] = q + out[k * 2]!;
      tail[e + k] = q + out[k * 2 + 1]!;
      if (mid[e + k]! >= 0) continue;
      C[q + out[k * 2]!] = seen[e + k]! & KEPT;
      // 맞은편 삼각형이 그대로 옮겨도 이쪽이 바뀌었다
      const f = twin[e + k]!;
      if (f < 0) continue;
      seen[f] = seen[f]! & KEPT;
      if (f < e) C[head[f]!] = C[head[f]!]! & KEPT;
    }
    for (let k = 0; k < inner.length; k += 2) {
      W[q + inner[k]!] = q + inner[k + 1]!;
      W[q + inner[k + 1]!] = q + inner[k]!;
    }
    for (let k = 0; k < v.length; k += 3) F[(q + k) / 3] = 0;
    q += v.length;
  }
  // 맞은편은 거꾸로 가므로 앞쪽 토막이 뒤쪽 토막과 짝이다
  for (let e = 0; e < n; e++) {
    const f = twin[e]!;
    const h = head[e]!;
    if (f < 0) W[h] = -1;
    else {
      W[h] = tail[f]!;
      W[tail[e]!] = head[f]!;
    }
  }
}

/** want의 셈 칸(모서리 가운데의 곡면 점)과, 나누기로 한 모서리마다 적어 둔 그 점(셋씩) */
const MID = new Float64Array(3);
/** 그물 위의 점에서 가장 가까운 곡면 점을 찾는 셈 칸(점 · ∂u · ∂v) */
const FOOT = new Float64Array(9);
/** 곡면을 따라 밀린 것을 봐줄 만큼(가장 긴 변의 몫) */
const DRIFT = 0.05;
let SPOTS = new Float64Array(384);

/** 한 번에 넣는 가운데 점 사이에 둘 거리. 뒤집기와 같은 자(xy)로 재고, 거기서는 허용 걸음이 1이다 */
const APART = 0.6;
/** 짧은 모서리는 제 길이의 이만큼(곡면의 가장 굽은 데는 허용 걸음의 어림보다 잘게 나눠야 한다. 거기서 APART로 재면 둘레의 모서리가 번마다 하나씩만 나뉘어 끝나지 않는다) */
const SHARE = 0.45;
/** 이 번부터는 짧은 모서리를 SHARE로 잰다(그 앞에서는 허용 걸음보다 짧은 모서리도 APART로: 점이 한 줄에 몰리는 것은 처음 몇 번에 생긴다) */
const LATE = 12;
/**
 * 다듬기를 되풀이하는 수의 한도. 거의 모든 면은 열 번 안팎에서 끝난다. 길쭉한 띠에서는 새 점 하나가 옆 칸의 모서리를 다시 걸리게 해 한 번에 한 칸씩 나아가므로 ROUNDS번까지 두되,
 * MANY번 뒤에는 삼각형이 그때의 GROWN배가 될 때까지만: 경계가 성긴 면은 고리 점 둘레를 끝없이 나눈다. 겹친 삼각형이 있는 그물(even이 거짓)은 MANY번까지: 번마다 짝을 처음부터 찾는다.
 * 40번이던 때에는 칸이 수백인 민 곡면의 띠 스물에 하나가 끝나기 전에 멈춰 허용 거리의 여덟 배까지 남았고(602차), 돌린 곡면도 백오십에 하나가 그랬다(606차). 자유 곡면은 더 가면 삼각형이 세 배로
 * 늘거나 겹쳐 40번에 두었는데, 고리의 변이 성길 때의 일이었다. 고리가 허용 거리 안인데 거꾸로 선 삼각형이 남았으면 자유 곡면도 더 간다(607차: 용수철 면 백에 하나가 그랬다. 무작위 면
 * 227장에서 삼각형은 0.1% 늘고 시간은 같다)
 */
const ROUNDS = 400;
/** 이만큼 돈 뒤에는 한 번 넣은 자리에 다시 넣지 않고, 자유 곡면은 거꾸로 선 삼각형이 없거나 고리가 성기면 여기서 그친다 */
const AGAIN = 40;
/** 그 뒤로 자유 곡면의 삼각형은 이 배까지만 는다: 고리의 변에서 법선이 허용 각보다 도는 가는 둥글기는 풀리지 않는 데를 되풀이해 나눈다 */
const SOME = 1.2;
const MANY = 14;
const GROWN = 3;
/** 삼각형이 접히거나 멀어서 나누는 변이 이만큼 잇달아 늘면 풀리지 않는 것이라 그만둔다: 파일의 반올림으로 극점이 이음선의 끝과 갈라진 구는 그 둘레의 접힌 삼각형이 번마다 두 배로 늘어 35만 개까지 갔다 */
const STUCK = 3;
/** 이번 번에 미룬 모서리(Halves.mid의 −1은 나누지 않는 모서리) */
const LATER = -2;
/** 고리의 변에 이보다(현 높이의 몫) 가까이, 그리고 그 변의 길이의 SLIM보다 가까이 붙은 점으로 가는 변은 나누지 않는다. 앞의 것은 이보다 짧은 변을 나누지 않는 것(want)과 같은 몫이다. 허용 거리보다 가는 둥글기는 온 면이 그 안이라 뒤의 것도 본다 */
const HUG = 0.25;
const SLIM = 0.05;
/**
 * 601차: 나눌 모서리 list(반모서리) 가운데 이번에 나눌 것의 자리들을 out에 담고, 나머지는 LATER로 적어 다음 번에 다시 본다.
 * 떨어진 두 줄 사이의 모서리들은 가운데 점이 모두 그 사이의 한 줄에 놓인다. 한꺼번에 나누면 그 줄의 점이 번마다 두 배로 촘촘해져, 가는 고리 하나가 허용 거리에 드는 나눔의 네 배가 넘는
 * 삼각형 20만 개가 되고, 큰 면은 삼각형 한도에 먼저 닿아 거친 데가 남았다. 앞에서 고른 점과 APART보다 가까운 것을 미루면 뒤집기가 새 점에 맞춰 이은 뒤 정말 남은 것만 나눈다.
 * 일의 양: 모서리마다 둘레의 칸 아홉(칸 하나에 많아야 몇 점)
 */
function spaced(g: Halves, xy: Float64Array, list: readonly number[], out: number[], share: number): void {
  const { tri, twin, mid, seen } = g;
  const n = list.length;
  let cap = 64;
  while (cap < n * 2) cap *= 2;
  /** 칸 → 그 칸에 마지막에 넣은 점, 점 → 같은 칸에 앞서 넣은 점 */
  const head = new Int32Array(cap).fill(-1);
  const prev = new Int32Array(n);
  const at = new Float64Array(n * 2);
  const slot = (i: number, j: number): number => (Math.imul(i, 0x9e3779b1) ^ Math.imul(j, 0x85ebca6b)) & (cap - 1);
  out.length = 0;
  for (let k = 0; k < n; k++) {
    const e = list[k]!;
    const a = tri[e]! * 2;
    const b = tri[after(e)]! * 2;
    const x = (at[k * 2] = (xy[a]! + xy[b]!) / 2);
    const y = (at[k * 2 + 1] = (xy[a + 1]! + xy[b + 1]!) / 2);
    // 첫 고리 점에서 재고 어중간한 값만큼 비켜, 대칭인 면의 점이 칸의 금에 놓이지 않게 한다(1e-16의 흔들림으로 답이 갈리지 않게)
    const i = Math.floor((x - xy[0]!) / APART + 0.31831);
    const j = Math.floor((y - xy[1]!) / APART + 0.31831);
    const d2 = Math.min(APART * APART, share * share * ((xy[a]! - xy[b]!) ** 2 + (xy[a + 1]! - xy[b + 1]!) ** 2));
    let near = false;
    for (let c = 0; c < 9 && !near; c++) for (let q = head[slot(i - 1 + (c % 3), j - 1 + ((c / 3) | 0))]!; q >= 0 && !near; q = prev[q]!) near = (at[q * 2]! - x) ** 2 + (at[q * 2 + 1]! - y) ** 2 < d2;
    if (near) {
      const f = twin[e]!;
      mid[e] = mid[f] = LATER;
      seen[e] = seen[e]! | FAR;
      seen[f] = seen[f]! | FAR;
      continue;
    }
    const h = slot(i, j);
    prev[k] = head[h]!;
    head[h] = k;
    out.push(k);
  }
}

/**
 * 뒤집기(Lawson)로 모양을 다듬고, 곡면 오차·법선 각·매개변수 간격으로 안쪽 모서리를 나누기를 되풀이한다.
 * minSplit > 0이면 삼각형 단위 나누기(곡면에서 먼 삼각형·접힌 삼각형의 가장 긴 안쪽 모서리)는 그 모서리가 이보다 길 때만 한다
 * (극점 둘레를 따로 나눈 면 — 폭이 0으로 모이는 곳에서 짧은 모서리를 거듭 나눠 점이 겹치지 않게).
 * crowd가 참이면 가까운 점을 미루지 않는다(spaced를 거치지 않는 601차 앞의 셈).
 * 일의 양: 되풀이마다 삼각형 수에 비례한다(곡면 점은 새 모서리와 새 삼각형에서만 구한다)
 */
function refineMesh(vs: Verts, tris: number[], tol: Tol, maxTris: number, minSplit = 0, crowd = false): number[] {
  const { s, folded } = vs;
  const { chord } = tol;
  const cosLim = Math.cos(tol.angle);
  const tanLim = Math.tan(tol.angle);
  /** 경계(고리) 정점 수 — 처음 정점은 모두 고리 점이다 */
  const nRing = vs.n;
  /**
   * 곡면에서 현 높이보다 먼 고리 점(1): 곡선을 읽지 못해 현으로 대신한 모서리, 곡면 밖 꼭짓점(깨진·끊긴 파일).
   * 그런 점에 닿은 모서리·삼각형은 가운데가 곡면에서 먼 것을 나눠도 풀리지 않아(경계가 곡면 밖이다) 나누기를 현 높이의 ¼까지
   * 되풀이했다 — 면 하나에 삼각형 수십만 개, 끊긴 파일에서 수십 초(57차 퍼징). 그런 곳은 곡면 오차로는 나누지 않는다
   * (실제 파일의 고리 점은 곡면에 투영한 점이라 이 표시가 없다 — 결과가 같다)
   */
  const ringOff = new Uint8Array(nRing);
  let far = false;
  for (let i = 0; i < nRing; i++) {
    s.pointAt(vs.u[i]!, vs.v[i]!, MID, 0);
    const d = hypot3(MID[0]! - vs.p[i * 3]!, MID[1]! - vs.p[i * 3 + 1]!, MID[2]! - vs.p[i * 3 + 2]!);
    if (d > chord) ringOff[i] = 1;
    if (d > 10 * chord) far = true;
  }
  // 고리 점이 곡면에서 현 높이의 열 배 넘게 먼 면(곡면 자리·축이 깨진 파일 — 경계와 곡면이 서로 다른 곳에 있다)은 무엇을 그려도 맞지 않는다.
  // 다듬기를 고리 점 수에 맞춘 상한까지만 한다(57차 퍼징: 그런 면 하나가 삼각형 20만 개·수 초). 실제 파일의 고리 점은 곡면 위에 있다
  // (투영한 점 — 표본 하나에서 현 높이의 0.0033배 안쪽, 훑기 1,765쌍에서 결과가 바뀐 파일 없음)
  if (far) maxTris = Math.min(maxTris, Math.max(2048, 8 * nRing));
  const offRing = (a: number): boolean => a < nRing && ringOff[a] === 1;
  // 길이가 현 높이보다 긴지는 거의 언제나 제곱으로 갈린다. 반올림이 닿을 만큼 가까우면(또는 제곱이 넘치거나 사라지면) 길이로 본다
  const c2 = chord * chord;
  const plain = c2 > 1e-200 && c2 < 1e200;
  const sure = plain ? c2 * (1 + 1e-9) : Infinity;
  const never = plain ? c2 * (1 - 1e-9) : -1;
  const longer = (x: number, y: number, z: number): boolean => {
    const d = x * x + y * y + z * z;
    return d > sure || (!(d < never) && hypot3(x, y, z) > chord);
  };
  const gap = (a: number, b: number): number => {
    const { p } = vs;
    return hypot3(p[a * 3]! - p[b * 3]!, p[a * 3 + 1]! - p[b * 3 + 1]!, p[a * 3 + 2]! - p[b * 3 + 2]!);
  };
  // 428차: 곡면의 꺾임 선(foldsU·foldsV — 꺾은선을 민·돌린 곡면) 둘레. 꺾임 위 정점의 법선(곡선 미분이 한쪽 토막 것)은 맞은편 토막으로 가는
  // 모서리의 끝 법선과 늘 꺾인 각만큼 달라 그 모서리를 현 높이까지 거듭 나눴고, 꺾임을 걸친 모서리는 가운데에서 나눠 꺾임 선을 쫓았다(꺾은선을
  // 돌린 4분의 1 면 삼각형 4만 5천~5만 5천·곡면에서 30° 넘게 기운 삼각형 7천~9천). 꺾임 위 정점은 모서리 맞은편 쪽으로 조금 옮긴 곳의 법선으로
  // 견주고, 걸친 모서리는 꺾임 선 위에서 나눈다(splitUV — 꺾임이 그물의 선이 된다)
  /** 모서리 두 끝 법선의 내적 */
  const turn = (a: number, b: number): number => {
    if (vs.onFold(a) || vs.onFold(b)) return dot(vs.toward(a, vs.u[b]!, vs.v[b]!), vs.toward(b, vs.u[a]!, vs.v[a]!));
    const { nrm } = vs;
    return nrm[a * 3]! * nrm[b * 3]! + nrm[a * 3 + 1]! * nrm[b * 3 + 1]! + nrm[a * 3 + 2]! * nrm[b * 3 + 2]!;
  };
  /** 꺾임 선을 걸친 모서리를 나눌 매개변수 점 — 그 선 위(걸친 자리가 끝에서 10% 안이면 가운데 — 나눈 뒤 걸친 모서리에서 가운데 쪽으로 온다) */
  const splitUV = (a: number, b: number): [number, number] => {
    const ua = vs.u[a]!;
    const ub = vs.u[b]!;
    const va = vs.v[a]!;
    const vb = vs.v[b]!;
    for (const k of s.foldsV) {
      const t = (k - va) / (vb - va);
      if (t >= 0.1 && t <= 0.9) return [ua + (ub - ua) * t, k];
    }
    for (const k of s.foldsU) {
      const t = (k - ua) / (ub - ua);
      if (t >= 0.1 && t <= 0.9) return [k, va + (vb - va) * t];
    }
    return [(ua + ub) / 2, (va + vb) / 2];
  };
  /**
   * 그물 위의 점 (x, y, z)가 곡면에서 현 높이보다 먼지. (u, v)는 그 점의 매개변수이고 곡면 점은 MID에 남는다.
   * 601차: 곡면을 따라 밀린 것은 떨어진 것이 아니다. 매개변수의 빠르기가 고르지 않은 자유 곡면은 곧은 데서도 가운데 점이 밀려, 곡면 위에 놓인 모서리를 거듭 나눴다.
   * 밀린 만큼 (u, v)를 옮긴 곡면 점에서 다시 잰다. 가장 긴 변의 DRIFT배보다 밀리면 그대로 먼 것으로 본다: 매개변수에서 나란한 삼각형이 3D에서 겹칠 수 있다
   */
  const misses = (u: number, v: number, x: number, y: number, z: number, a: number, b: number, c: number): boolean => {
    s.pointAt(u, v, MID, 0);
    const dx = MID[0]! - x;
    const dy = MID[1]! - y;
    const dz = MID[2]! - z;
    if (!longer(dx, dy, dz)) return false;
    // 정점들의 법선 쪽으로 이미 멀면 밀린 것이 아니다(원기둥 · 원환의 모서리는 늘 여기서 끝난다)
    const { nrm } = vs;
    const mx = nrm[a * 3]! + nrm[b * 3]! + nrm[c * 3]!;
    const my = nrm[a * 3 + 1]! + nrm[b * 3 + 1]! + nrm[c * 3 + 1]!;
    const mz = nrm[a * 3 + 2]! + nrm[b * 3 + 2]! + nrm[c * 3 + 2]!;
    if (Math.abs(dx * mx + dy * my + dz * mz) > chord * hypot3(mx, my, mz)) return true;
    s.into(u, v, FOOT);
    const ux = FOOT[3]!;
    const uy = FOOT[4]!;
    const uz = FOOT[5]!;
    const vx = FOOT[6]!;
    const vy = FOOT[7]!;
    const vz = FOOT[8]!;
    const A = ux * ux + uy * uy + uz * uz;
    const B = ux * vx + uy * vy + uz * vz;
    const C = vx * vx + vy * vy + vz * vz;
    const det = A * C - B * B;
    if (!(det > 1e-12 * A * C)) return true;
    const D = dx * ux + dy * uy + dz * uz;
    const E = dx * vx + dy * vy + dz * vz;
    const du = (B * E - C * D) / det;
    const dv = (B * D - A * E) / det;
    const slip = hypot3(du * ux + dv * vx, du * uy + dv * vy, du * uz + dv * vz);
    if (!(slip <= DRIFT * Math.max(gap(a, b), gap(b, c), gap(c, a)))) return true;
    s.pointAt(u + du, v + dv, FOOT, 0);
    return longer(FOOT[0]! - x, FOOT[1]! - y, FOOT[2]! - z);
  };
  const stepU = s.maxStepU * (1 + 1e-9);
  const stepV = s.maxStepV * (1 + 1e-9);
  /** 원기둥 · 원뿔 · 구 · 원환 말고는 모서리 위에서 굽는 쪽이 바뀌기도 한다. 가운데에서 곡면을 지나는 S자 모서리는 두 끝의 법선도 나란해 맞는 것으로 보였다(601차) */
  const waves = !QUADRATURE_KINDS.has(s.kind);
  /** 모서리의 t 자리가 곡면에서 현 높이보다 먼지 */
  const bows = (a: number, b: number, t: number): boolean => {
    const { u, v, p } = vs;
    return misses(u[a]! + (u[b]! - u[a]!) * t, v[a]! + (v[b]! - v[a]!) * t, p[a * 3]! + (p[b * 3]! - p[a * 3]!) * t, p[a * 3 + 1]! + (p[b * 3 + 1]! - p[a * 3 + 1]!) * t, p[a * 3 + 2]! + (p[b * 3 + 2]! - p[a * 3 + 2]!) * t, a, b, b);
  };
  /** 모서리를 나눌지: 0 아니오, 1 예, 2 예(가운데의 곡면 점이 MID에 있다) */
  const want = (a: number, b: number): 0 | 1 | 2 => {
    const { u, v, p } = vs;
    const x = p[a * 3]! - p[b * 3]!;
    const y = p[a * 3 + 1]! - p[b * 3 + 1]!;
    const z = p[a * 3 + 2]! - p[b * 3 + 2]!;
    /** 길이(현 높이보다 길면 얼마인지는 묻지 않는다) */
    const l = longer(x, y, z) ? Infinity : hypot3(x, y, z);
    // 521차: 걸음 한도와 같은 간격은 한도 안이다(1 + 1e-9). 정의역 끝(0 · 1)을 반으로 나눈 모서리가 한도 0.5와 딱 같은데, 경계 점의 u · v는 곡면 투영이라
    // 1e-16만큼 흔들려 어느 모서리는 한도를 넘은 것(현 높이의 반보다 길면 나눔)으로 갔다 — 크기만 다른 같은 B-스플라인 모형의 삼각형이 3.6%까지,
    // 한 파일의 같은 원기둥 두 반쪽도 146 · 162개로 달랐다
    if (Math.abs(u[a]! - u[b]!) > stepU || Math.abs(v[a]! - v[b]!) > stepV) return l > chord * 0.5 ? 1 : 0;
    if (l <= chord * 0.25) return 0;
    const err = misses((u[a]! + u[b]!) / 2, (v[a]! + v[b]!) / 2, (p[a * 3]! + p[b * 3]!) / 2, (p[a * 3 + 1]! + p[b * 3 + 1]!) / 2, (p[a * 3 + 2]! + p[b * 3 + 2]!) / 2, a, b, b);
    const on = !offRing(a) && !offRing(b);
    if (err && on) return 2;
    if (turn(a, b) < cosLim && l > chord) return 2;
    return waves && on && l > chord && (bows(a, b, 0.25) || bows(a, b, 0.75)) ? 1 : 0;
  };
  /**
   * 삼각형이 가장 긴 변의 처짐 때문에 세 정점의 법선에서 허용 각보다 기울었는지(601차). 모서리의 두 끝만 견주면, 반지름이 허용 거리의 몇 배뿐인 가는 관에서 길이 방향으로 처진 만큼이
   * 관의 폭에 견줘 커 삼각형이 곡면에서 60°까지 서도 지나간다. 변 하나라도 현 높이보다 짧거나 긴 변이 처지지 않았으면 나눠도 풀리지 않아 그대로 둔다.
   * 한 점으로 모이는 곡면에서는 보지 않는다: 폭이 0이 되는 데까지 따라가며 끝없이 나뉜다
   */
  const leans = (a: number, b: number, c: number): boolean => {
    if (folded || s.poles.length) return false;
    const { u, v, p, nrm } = vs;
    const ax = p[b * 3]! - p[a * 3]!;
    const ay = p[b * 3 + 1]! - p[a * 3 + 1]!;
    const az = p[b * 3 + 2]! - p[a * 3 + 2]!;
    const bx = p[c * 3]! - p[a * 3]!;
    const by = p[c * 3 + 1]! - p[a * 3 + 1]!;
    const bz = p[c * 3 + 2]! - p[a * 3 + 2]!;
    const x = ay * bz - az * by;
    const y = az * bx - ax * bz;
    const z = ax * by - ay * bx;
    const mx = nrm[a * 3]! + nrm[b * 3]! + nrm[c * 3]!;
    const my = nrm[a * 3 + 1]! + nrm[b * 3 + 1]! + nrm[c * 3 + 1]!;
    const mz = nrm[a * 3 + 2]! + nrm[b * 3 + 2]! + nrm[c * 3 + 2]!;
    const wide = hypot3(x, y, z);
    const m = hypot3(mx, my, mz);
    if (!(x * mx + y * my + z * mz < cosLim * wide * m)) return false;
    const [ab, bc, ca] = [gap(a, b), gap(b, c), gap(c, a)];
    if (!(Math.min(ab, bc, ca) > chord)) return false;
    const most = Math.max(ab, bc, ca);
    const [i, j] = most === ab ? [a, b] : most === bc ? [b, c] : [c, a];
    s.pointAt((u[i]! + u[j]!) / 2, (v[i]! + v[j]!) / 2, MID, 0);
    const sag = (MID[0]! - (p[i * 3]! + p[j * 3]!) / 2) * mx + (MID[1]! - (p[i * 3 + 1]! + p[j * 3 + 1]!) / 2) * my + (MID[2]! - (p[i * 3 + 2]! + p[j * 3 + 2]!) / 2) * mz;
    // 폭(가장 긴 변에서 맞은편 꼭짓점까지)은 넓이의 두 배 ÷ 가장 긴 변
    return Math.abs(sag) * most > 0.5 * tanLim * wide * m;
  };
  /**
   * 반모서리 e에서 시작하는 삼각형의 가장 긴 안쪽 모서리. 세 길이 가운데 어느 둘이 비슷하거나(1e-8 안 — 아래에서 1e-9 안을 같은 길이로 본다) 견줄 수 없는
   * 크기면, 또 안쪽 모서리가 없으면 −1
   */
  const longest = (e: number): number => {
    const { tri, twin } = cur;
    const { p } = vs;
    const a = tri[e]! * 3;
    const b = tri[e + 1]! * 3;
    const c = tri[e + 2]! * 3;
    const l0 = (p[a]! - p[b]!) ** 2 + (p[a + 1]! - p[b + 1]!) ** 2 + (p[a + 2]! - p[b + 2]!) ** 2;
    const l1 = (p[b]! - p[c]!) ** 2 + (p[b + 1]! - p[c + 1]!) ** 2 + (p[b + 2]! - p[c + 2]!) ** 2;
    const l2 = (p[c]! - p[a]!) ** 2 + (p[c + 1]! - p[a + 1]!) ** 2 + (p[c + 2]! - p[a + 2]!) ** 2;
    const near = Math.max(l0, l1, l2) * 2e-8;
    if (!(near > 1e-200 && near < 1e200 && Math.abs(l0 - l1) > near && Math.abs(l1 - l2) > near && Math.abs(l2 - l0) > near)) return -1;
    let best = -1;
    let most = -1;
    if (twin[e]! >= 0) [best, most] = [e, l0];
    if (twin[e + 1]! >= 0 && l1 > most) [best, most] = [e + 1, l1];
    if (twin[e + 2]! >= 0 && l2 > most) best = e + 2;
    return best;
  };
  /** hugs의 지난 답: 고리의 변(첫 점)마다 맞은편 점의 번호 × 2 + 답 */
  const met = new Int32Array(nRing).fill(-1);
  /**
   * 반모서리 e의 삼각형이 고리의 변 하나에 납작하게 붙었는지(606차): 맞은편 안쪽 점이, 매개변수에서 곧게 이은 그 변 위의 곡면 점에서 현 높이의 ¼과 변 길이의 1/20 안이다. 고리의 변은 나누지 못하므로 그 변을 따라
   * 법선이 허용 각보다 도는 데서는 두 끝과 안쪽 점을 잇는 변을 나눌 때마다 새 점이 반만큼 더 다가가, 40번을 다 돌 때까지 변 위에 점이 쌓이고 현과 호 사이에 선 실낱 같은 삼각형이 거꾸로 섰다
   */
  const hugs = (e: number): boolean => {
    const { tri, twin } = cur;
    const { xy, u, v, p } = vs;
    const o = e - (e % 3);
    for (let k = o; k < o + 3; k++) {
      const w = tri[before(k)]!;
      if (twin[k]! >= 0 || w < nRing) continue;
      const a = tri[k]!;
      // 고리의 변은 첫 점마다 하나다. 맞은편 점이 그대로면 지난 답을 쓴다
      if (met[a]! >> 1 === w) {
        if (met[a]! & 1) return true;
        continue;
      }
      const b = tri[after(k)]!;
      const x = xy[b * 2]! - xy[a * 2]!;
      const y = xy[b * 2 + 1]! - xy[a * 2 + 1]!;
      const t = Math.min(1, Math.max(0, ((xy[w * 2]! - xy[a * 2]!) * x + (xy[w * 2 + 1]! - xy[a * 2 + 1]!) * y) / (x * x + y * y)));
      s.pointAt(u[a]! + (u[b]! - u[a]!) * t, v[a]! + (v[b]! - v[a]!) * t, FOOT, 0);
      const side = hypot3(p[b * 3]! - p[a * 3]!, p[b * 3 + 1]! - p[a * 3 + 1]!, p[b * 3 + 2]! - p[a * 3 + 2]!);
      const flat = hypot3(FOOT[0]! - p[w * 3]!, FOOT[1]! - p[w * 3 + 1]!, FOOT[2]! - p[w * 3 + 2]!) <= Math.min(chord * HUG, side * SLIM);
      met[a] = w * 2 + (flat ? 1 : 0);
      if (flat) return true;
    }
    return false;
  };
  let [cur, next] = HALVES;
  // 처음 한 번은 짝이 아직 없어 라이브러리가 표로 찾는다
  lawson(tris, vs.xy, 2);
  cur.load(tris);
  let even = cur.link(vs.n);
  /** 곡면이나 각에서 벗어난 모서리(처음 나온 반모서리)와 그 가운데 점을 SPOTS에 적어 두었는지, 그 가운데 이번에 나눌 것의 자리, 나눌 모서리를 나눌 차례대로 */
  const off: number[] = [];
  const known: boolean[] = [];
  const now: number[] = [];
  const splits: number[] = [];
  let most = Infinity;
  /** 삼각형 때문에 나눈 변의 수와, 그것이 벗어난 변보다 많으면서 잇달아 는 번의 수 */
  let [extra, rising] = [0, 0];
  /** AGAIN번을 넘어 넣은 점의 자리(뒤집기와 같은 자로 두 끝의 합). 매개변수에서 곧은 경계의 줄 위에 넣은 점은 그 줄의 긴 변을 풀지 못해 번마다 같은 변을 나눈다. 끝자리는 흔들리니 반올림해 견준다 */
  const put = new Set<string>();
  /** 고리의 변 가운데 제 가운데의 곡면 점에서 허용 거리보다 벌어진 것이 있는지(고리는 나누지 못한다) */
  const loose = (): boolean => {
    const { tri, twin, n } = cur;
    const { u, v, p } = vs;
    for (let e = 0; e < n; e++) {
      if (twin[e]! >= 0) continue;
      const [a, b] = [tri[e]!, tri[after(e)]!];
      s.pointAt((u[a]! + u[b]!) / 2, (v[a]! + v[b]!) / 2, FOOT, 0);
      const d = [0, 1, 2].map((k) => p[b * 3 + k]! - p[a * 3 + k]!) as V3;
      const w = [0, 1, 2].map((k) => FOOT[k]! - p[a * 3 + k]!) as V3;
      if (len(cross(d, w)) > chord * len(d)) return true;
    }
    return false;
  };
  /** 고리에 닿지 않고 거꾸로 선 삼각형이 있는지 */
  const turned = (): boolean => {
    const { tri, n } = cur;
    for (let e = 0; e < n; e += 3) if (tri[e]! >= nRing && tri[e + 1]! >= nRing && tri[e + 2]! >= nRing && foldDot(vs, tri[e]!, tri[e + 1]!, tri[e + 2]!) < 0) return true;
    return false;
  };
  const straight = s.kind === 'extrusion' || s.kind === 'cylinder' || s.kind === 'revolution';
  for (let round = 0; round < (even ? ROUNDS : MANY) && cur.n <= most; round++) {
    if (round === AGAIN && !straight) {
      if (!turned() || loose()) break;
      most = Math.min(most, cur.n * SOME);
    }
    const { n, tri, twin, seen, fine, mid } = cur;
    if (round === MANY) most = n * GROWN;
    splits.length = off.length = known.length = 0;
    mid.fill(-1, 0, n);
    /** 이 변의 가운데에 아직 점을 넣지 않았는지 */
    const fresh = (e: number): boolean => {
      if (round < AGAIN) return true;
      const [x, y] = [tri[e]!, tri[after(e)]!];
      const spot = `${Math.round((vs.xy[x * 2]! + vs.xy[y * 2]!) * 1e7)},${Math.round((vs.xy[x * 2 + 1]! + vs.xy[y * 2 + 1]!) * 1e7)}`;
      return !put.has(spot) && !!put.add(spot);
    };
    // 가운데 정점의 번호는 나눌 차례대로다
    const mark = (e: number): void => {
      mid[e] = mid[twin[e]!] = vs.n + splits.length;
      splits.push(e);
    };
    for (let e = 0; e < n; e++) {
      const f = twin[e]!;
      if (f < e || seen[e]! & CALM || hugs(e) || hugs(f)) continue;
      const a = tri[e]!;
      const b = tri[after(e)]!;
      const w = seen[e]! & FAR ? 1 : a < b ? want(a, b) : want(b, a);
      if (!w) {
        seen[e] = seen[e]! | CALM;
        seen[f] = seen[f]! | CALM;
        continue;
      }
      const k = off.length;
      if (k * 3 === SPOTS.length) {
        const wide = new Float64Array(SPOTS.length * 2);
        wide.set(SPOTS);
        SPOTS = wide;
      }
      SPOTS[k * 3] = MID[0]!;
      SPOTS[k * 3 + 1] = MID[1]!;
      SPOTS[k * 3 + 2] = MID[2]!;
      known.push(w === 2 && !folded);
      off.push(e);
    }
    if (crowd) {
      now.length = 0;
      for (let k = 0; k < off.length; k++) now.push(k);
    } else spaced(cur, vs.xy, off, now, round < LATE ? Infinity : SHARE);
    if (round >= AGAIN) {
      let n1 = 0;
      for (const k of now) if (fresh(off[k]!)) now[n1++] = k;
      now.length = n1;
    }
    for (const k of now) mark(off[k]!);
    // 삼각형 가운데가 곡면에서 멀면 가장 긴 안쪽 모서리를 나눈다
    const { u, v, p } = vs;
    for (let t = 0; t * 3 < n && rising < STUCK; t++) {
      if (fine[t]) continue;
      const a = tri[t * 3]!;
      const b = tri[t * 3 + 1]!;
      const c = tri[t * 3 + 2]!;
      // 가장 긴 안쪽 모서리를 이미 나누거나 미루기로 했으면 삼각형이 맞든 아니든 더 나눌 것이 없다(다음 번에 새로 본다)
      const top = mid[t * 3] !== -1 || mid[t * 3 + 1] !== -1 || mid[t * 3 + 2] !== -1 ? longest(t * 3) : -1;
      if (top >= 0 && mid[top] !== -1) continue;
      // 접힌 삼각형(3D 법선이 곡면 법선과 반대 — 굽은 띠에서 현 높이 안의 긴 안쪽 모서리가 맞은편 줄을 넘어간 것)도 나눈다.
      // 고리 점이 둘 이상인 것은 접혀도 그대로 둔다: 경계 현 때문이라 안쪽을 나눠도 풀리지 않고 경계 가까이 점만 늘린다
      // (그런 면은 BrepMesher가 경계 모서리를 더 잘게 나눠 다시 삼각화한다).
      // 고리 점 하나에 닿은 것은 안쪽 모서리를 나누면 풀린다: 관 반지름이 현 높이보다 가는 원환 필렛(큰 반지름 2.6 · 관 0.1 mm, 부품 대각선 1.7 m)에서 고리 점 하나와 u로 30° 떨어진
      // 안쪽 점 둘의 삼각형이 u 방향 처짐(0.09 mm)이 v 쪽 높이 차보다 커 뒤집혔다. 528차에는 경계를 더 나눠도 접힘이 남은 면만 다시 그렇게 했고, 601차부터는 처음부터 본다
      let wide = false;
      if (!offRing(a) && !offRing(b) && !offRing(c)) {
        wide = misses(
          (u[a]! + u[b]! + u[c]!) / 3,
          (v[a]! + v[b]! + v[c]!) / 3,
          (p[a * 3]! + p[b * 3]! + p[c * 3]!) / 3,
          (p[a * 3 + 1]! + p[b * 3 + 1]! + p[c * 3 + 1]!) / 3,
          (p[a * 3 + 2]! + p[b * 3 + 2]! + p[c * 3 + 2]!) / 3,
          a,
          b,
          c,
        );
      }
      const ringIn = (a < nRing ? 1 : 0) + (b < nRing ? 1 : 0) + (c < nRing ? 1 : 0);
      // 곡면 법선은 ∂u×∂v 쪽(Surface.normal 약속)이라 반시계(uv) 삼각형의 3D 법선은 정점 법선과 같은 쪽이어야 한다
      if ((!wide || (ringIn === 2 && hugs(t * 3))) && (ringIn >= 2 || foldDot(vs, a, b, c) >= 0) && (ringIn > 0 || !leans(a, b, c))) {
        fine[t] = 1;
        continue;
      }
      const e = longest(t * 3);
      if (e >= 0) {
        if (mid[e] === -1 && !(minSplit > 0 && gap(tri[e]!, tri[after(e)]!) <= minSplit) && fresh(e)) mark(e);
        continue;
      }
      const es: [number, number][] = [
        [t * 3, gap(a, b)],
        [t * 3 + 1, gap(b, c)],
        [t * 3 + 2, gap(c, a)],
      ];
      // 522차: 길이가 같은(1e-9 안) 모서리는 적힌 차례(ab · bc · ca)대로 — 이등변 삼각형의 같은 두 변은 3D 점의 1e-16 흔들림(곡면 점 · 수 크기)으로 갈려,
      // 한 파일의 같은 반쪽 구 면 둘이 615 · 613개, 크기만 다른 같은 모형의 극점에 닿는 구 면이 단위마다 달랐다(earcut · 뒤집기 결과는 같고 여기서만 갈림)
      es.sort((x, y) => (Math.abs(y[1] - x[1]) <= 1e-9 * Math.max(x[1], y[1]) ? 0 : y[1] - x[1]));
      for (const [e, l] of es) {
        if (twin[e]! < 0) continue;
        if (mid[e] === -1 && !(minSplit > 0 && l <= minSplit) && fresh(e)) mark(e);
        break;
      }
    }
    const count = splits.length;
    if (rising < STUCK) rising = count - now.length > Math.max(extra, off.length) ? rising + 1 : 0;
    extra = count - now.length;
    if (!count) break;
    if (n / 3 + count * 2 > maxTris) break;
    for (let k = 0; k < count; k++) {
      const e = splits[k]!;
      const x = tri[e]!;
      const y = tri[after(e)]!;
      if (folded) {
        const [um, vm] = splitUV(Math.min(x, y), Math.max(x, y));
        vs.addOn(um, vm);
      } else if (k < now.length && known[now[k]!]) vs.addAt((vs.u[x]! + vs.u[y]!) / 2, (vs.v[x]! + vs.v[y]!) / 2, SPOTS, now[k]! * 3);
      else vs.addOn((vs.u[x]! + vs.u[y]!) / 2, (vs.v[x]! + vs.v[y]!) / 2);
    }
    splitInto(cur, next, count);
    [cur, next] = [next, cur];
    even = settle(cur, vs, even);
  }
  const out = cur.take();
  if (cur.tri.length > HALVES_KEEP || next.tri.length > HALVES_KEEP) {
    HALVES = [new Halves(), new Halves()];
    STACK = new Int32Array(0);
    QUEUED = new Uint8Array(0);
    SPOTS = new Float64Array(384);
  }
  return out;
}

/** 면 하나에서 경계 현 쪽으로 접을 수 있는 안쪽 점 수의 상한(현마다 열 남짓 — 깨진 면에서 끝없이 돌지 않게) */
const CHORD_UNFOLD_MAX = 256;

/** 점 p에서 선분 a–b까지 거리 */
export function distToSegment(p: V3, a: V3, b: V3): number {
  const ab = sub(b, a);
  const l2 = dot(ab, ab);
  const t = l2 > 0 ? Math.min(1, Math.max(0, dot(sub(p, a), ab) / l2)) : 0;
  return dist(p, [a[0] + ab[0] * t, a[1] + ab[1] * t, a[2] + ab[2] * t]);
}

/**
 * 69차: 경계 현에 붙은 접힌 삼각형 풀기. 경계는 이웃 면과 함께 쓰는 다각선이라 나누지 못해, 곡면에서 먼 삼각형을 나누다 보면(refineMesh) 경계 현의 매개변수 직선 거의 위에
 * 안쪽 점이 놓인다. 곡면 위의 그 점은 3D 현 바깥쪽(곡선이 불룩한 쪽)이라 (현의 두 끝, 안쪽 점) 삼각형이 폭 0에 가깝게 뒤집힌다(표본 아주 세밀 품질 — 넓이는 면의 0.02% 남짓).
 * 두 정점이 경계 점이라 안쪽 나누기로는 풀리지 않는다. 그런 안쪽 점과 현을 따라 이어진 안쪽 점들을 빼고 그 자리를 다시 삼각화한다(현에서 현 높이 안의 점만 — 가까운 것부터 넓혀 간다).
 * 경계 점은 그대로라 이웃 면과 틈이 없고, 접힌 경계 삼각형이 없는 면은 결과가 같다
 */
function unfoldBoundaryChords(vs: Verts, tris: number[], nRing: number, tol: Tol): number[] {
  const isFold = (a: number, b: number, c: number): boolean => foldDot(vs, a, b, c) < 0;
  const ringN = (a: number, b: number, c: number): number => (a < nRing ? 1 : 0) + (b < nRing ? 1 : 0) + (c < nRing ? 1 : 0);
  const nt = tris.length / 3;
  let any = false;
  for (let t = 0; t < nt && !any; t++) any = ringN(tris[t * 3]!, tris[t * 3 + 1]!, tris[t * 3 + 2]!) === 2 && isFold(tris[t * 3]!, tris[t * 3 + 1]!, tris[t * 3 + 2]!);
  if (!any) return tris;
  /** 정점 → 그 정점을 쓰는 삼각형 자리 */
  const star = new Map<number, number[]>();
  const addStar = (v: number, t: number): void => {
    const l = star.get(v);
    if (l) l.push(t);
    else star.set(v, [t]);
  };
  for (let t = 0; t < nt; t++) for (let e = 0; e < 3; e++) addStar(tris[t * 3 + e]!, t);
  const tri = (t: number): [number, number, number] => [tris[t * 3]!, tris[t * 3 + 1]!, tris[t * 3 + 2]!];
  const has = (t: number, v: number): boolean => tris[t * 3] === v || tris[t * 3 + 1] === v || tris[t * 3 + 2] === v;
  const orient = (a: number, b: number, c: number): number => {
    const xy = vs.xy;
    return (xy[b * 2]! - xy[a * 2]!) * (xy[c * 2 + 1]! - xy[a * 2 + 1]!) - (xy[b * 2 + 1]! - xy[a * 2 + 1]!) * (xy[c * 2]! - xy[a * 2]!);
  };
  /** 삼각형 무게중심이 곡면에서 떨어진 거리 */
  const off = (a: number, b: number, c: number): number => {
    const Pa = vs.P(a);
    const Pb = vs.P(b);
    const Pc = vs.P(c);
    return dist(vs.s.point((vs.u[a]! + vs.u[b]! + vs.u[c]!) / 3, (vs.v[a]! + vs.v[b]! + vs.v[c]!) / 3), [(Pa[0] + Pb[0] + Pc[0]) / 3, (Pa[1] + Pb[1] + Pc[1]) / 3, (Pa[2] + Pb[2] + Pc[2]) / 3]);
  };
  /**
   * 경계 현 r0–r1에서 반지름 안의 안쪽 점(seed에서 이어진 것)을 빼고 그 자리를 다시 삼각화한다. 새 삼각형이 모두 곧고(매개변수 뒤집힘·접힘 없음) 곡면 오차가
   * 앞보다(또는 현 높이보다, slack이 있으면 그것보다) 크지 않을 때만 고친다(되면 참)
   */
  const clear = (seed: number, r0: number, r1: number, radius: number, slack = 0): boolean => {
    const P0 = vs.P(r0);
    const P1 = vs.P(r1);
    if (distToSegment(vs.P(seed), P0, P1) > radius) return false;
    const gone = new Set<number>([seed]);
    const stack = [seed];
    while (stack.length) {
      for (const t of star.get(stack.pop()!)!)
        for (const x of tri(t))
          if (x >= nRing && !gone.has(x) && distToSegment(vs.P(x), P0, P1) <= radius) {
            gone.add(x);
            stack.push(x);
          }
    }
    const dead = new Set<number>();
    for (const v of gone) for (const t of star.get(v)!) dead.add(t);
    // 지운 자리의 둘레(반대 방향 짝이 없는 변): 한 고리여야 한다
    const out = new Map<number, number>();
    const seen = new Set<number>();
    for (const t of dead) {
      const T = tri(t);
      for (let e = 0; e < 3; e++) seen.add(T[e]! * KEY + T[(e + 1) % 3]!);
    }
    let edges = 0;
    for (const k of seen) {
      const a = Math.floor(k / KEY);
      const b = k - a * KEY;
      if (seen.has(b * KEY + a)) continue;
      if (out.has(a)) return false;
      out.set(a, b);
      edges++;
    }
    const loop: number[] = [];
    const first = out.keys().next().value!;
    for (let v = first; loop.length <= edges; ) {
      loop.push(v);
      v = out.get(v)!;
      if (v === first) break;
      if (v === undefined) return false;
    }
    if (loop.length !== edges) return false;
    let worst = Math.max(tol.chord, slack);
    for (const t of dead) worst = Math.max(worst, off(...tri(t)));
    // 다시 삼각화: 둘레 점 하나에서 뻗은 부채꼴(모든 삼각형이 매개변수에서 곧으면 둘레가 그 점에서 보이는 별 모양이라 빈틈·겹침이 없다 — 지운 자리는 작아 부채꼴이면 된다).
    // 현에서 먼 점부터 해 본다(폭 있는 삼각형)
    const apexes = loop.map((_, k) => k).sort((p, q) => distToSegment(vs.P(loop[q]!), P0, P1) - distToSegment(vs.P(loop[p]!), P0, P1));
    let made: number[] | null = null;
    for (const k of apexes) {
      const fan: number[] = [];
      for (let e = 1; e + 1 < edges; e++) {
        const [a, b, c] = [loop[k]!, loop[(k + e) % edges]!, loop[(k + e + 1) % edges]!];
        if (!(orient(a, b, c) > 0) || isFold(a, b, c) || off(a, b, c) > worst) {
          fan.length = 0;
          break;
        }
        fan.push(a, b, c);
      }
      if (fan.length) {
        made = fan;
        break;
      }
    }
    if (!made) return false;
    for (const t of dead) {
      for (const x of tri(t)) star.set(x, star.get(x)!.filter((q) => q !== t));
      tris[t * 3] = -1;
    }
    for (let q = 0; q < made.length; q += 3) {
      const t = tris.length / 3;
      tris.push(made[q]!, made[q + 1]!, made[q + 2]!);
      for (let e = 0; e < 3; e++) addStar(made[q + e]!, t);
    }
    return true;
  };
  let left = CHORD_UNFOLD_MAX;
  for (let changed = true; changed && left > 0; ) {
    changed = false;
    for (let t = 0; t < tris.length / 3 && left > 0; t++) {
      if (tris[t * 3]! < 0) continue;
      const [a, b, c] = tri(t);
      if (ringN(a, b, c) !== 2 || !isFold(a, b, c)) continue;
      const [i, r0, r1] = a >= nRing ? [a, b, c] : b >= nRing ? [b, c, a] : [c, a, b];
      // 경계 모서리(삼각형 하나만 쓰는 고리 점 둘)에 붙은 것만 — 현에서 가까운 안쪽 점부터(반지름을 넓혀 가며, 현 높이까지)
      if (star.get(r0)!.filter((q) => has(q, r1)).length !== 1) continue;
      // 72차: 현의 매개변수 직선을 따라 곡면이 3D 현에서 현 높이보다 멀리 휘면(모서리 곡선은 3D 현 가까이인데 그 매개변수 길은 곧지 않다 — 표본 아주 세밀 원환 면)
      // 그 직선 위·가까이의 안쪽 점은 3D 현에서 현 높이보다 멀어도 접힌다 — 그 휨(현 가운데)까지 넓혀 보고, 새 삼각형의 곡면 오차도 그 휨까지 받는다(현이 이미 그만큼 떨어져 있다)
      const P0 = vs.P(r0);
      const P1 = vs.P(r1);
      const bend = dist(vs.s.point((vs.u[r0]! + vs.u[r1]!) / 2, (vs.v[r0]! + vs.v[r1]!) / 2), [(P0[0] + P1[0]) / 2, (P0[1] + P1[1]) / 2, (P0[2] + P1[2]) / 2]);
      const radii = [tol.chord / 16, tol.chord / 4, tol.chord];
      if (bend > tol.chord) radii.push(bend);
      for (const radius of radii)
        if (clear(i, r0, r1, radius, radius > tol.chord ? bend : 0)) {
          left--;
          changed = true;
          break;
        }
    }
  }
  const out: number[] = [];
  for (let t = 0; t < tris.length / 3; t++) if (tris[t * 3]! >= 0) out.push(tris[t * 3]!, tris[t * 3 + 1]!, tris[t * 3 + 2]!);
  return out;
}

/** 매개변수 공간 다각형(바깥 + 구멍) — 고리 3D 점과 그 (u,v), 극점 번호 */
export type FacePolygon = Polygon;

/**
 * 면 경계 고리 → 곡면 매개변수 공간 다각형들(실패하면 이유 문자열).
 * 고리는 면 경계 방향(면 법선 쪽에서 볼 때 면이 왼쪽)이 반영된 3D 점이다.
 */
export function faceDomain(s: Surface, loops: V3[][], sameSense: boolean, tol: Tol, eps: number, flags?: { reversed: boolean }, unoriented = false): FacePolygon[] | string {
  const dom = new FaceDomain(s, tol, eps);
  s.projTol = Math.max(eps, tol.chord * 0.05);
  let infos: LoopInfo[] = [];
  for (const l of loops) {
    if (l.length < 2) continue;
    const pts3 = sameSense ? l : l.slice().reverse();
    const uv = dom.mapLoop(pts3);
    if (!uv || uv.length < 3) continue;
    infos.push(dom.classify(uv));
  }
  // 527차: 방향을 믿을 수 없는 경계(곡선 경계 곡면 — 실제 파일의 바깥 경계가 매개변수 공간에서 반시계 · 시계 반반)는 닫힌 고리만이면 가장 넓은 고리를
  // 바깥(반시계), 나머지를 구멍(시계)으로 — 곡면 위 영역을 경계가 둘러싼 쪽으로. 전에는 시계로 돈 바깥 경계가 닫힌 곡면(구 · 원환)에서
  // 「구멍만 있는 면」이 되어 곡면 전체에서 그 영역을 뺀 나머지로 그려졌다. 한 바퀴 도는 고리가 있으면(극을 두른 구 모자 등) 파일 방향 그대로
  if (unoriented && infos.length && infos.every((l) => l.wrapDim < 0)) {
    const big = infos.reduce((m, l) => (Math.abs(l.area) > Math.abs(m.area) ? l : m), infos[0]!);
    infos = infos.map((l) => ((l === big ? l.area < 0 : l.area > 0) ? dom.reverseInfo(l) : l));
  }
  const out = infos.length ? dom.build(infos) : dom.fullDomain();
  if (flags) flags.reversed = dom.reversed;
  return out;
}

/**
 * 면 하나를 삼각화해 out에 붙인다.
 * @param loops 면 경계 고리(3D, 면 경계 방향 반영, 처음 점 반복 없음)
 * @param sameSense 면 법선이 곡면 법선과 같은 방향인지
 * @param eps 같은 점으로 볼 거리
 */
/** 해석적 곡면(넓이를 매개변수 영역 적분으로 구할 곡면) */
const QUADRATURE_KINDS = new Set(['cylinder', 'cone', 'sphere', 'torus']);

/**
 * 매개변수 삼각형들의 곡면 넓이 ∬|Su×Sv| du dv. 매개변수 영역의 경계가 등매개선(원·모선)이면 영역도 정확하다.
 * 네 해석적 곡면은 틀이 직교라 넓이 요소가 v만의 함수다(곡면 미분을 부르지 않고 바로 센다 — 면 표를 켜 둔 해석이 느려지지 않게):
 * - 원기둥 |r| — 넓이 = |r| × 매개변수 다각형 넓이(정확)
 * - 원뿔 |r + v·tanα|·√(1 + tan²α) — v에 일차라 삼각형 무게중심 한 점으로 정확
 * - 구 r²·|cos v|, 원환 |r|·|R + r·cos v| — 삼각형마다 3점 공식(2차 정확, 화면용 삼각형보다 훨씬 작은 오차)
 * 그 밖의 곡면은 미분으로 같은 3점 공식을 쓴다.
 */
export function uvArea(s: Surface, u: ArrayLike<number>, v: ArrayLike<number>, tris: readonly number[]): number {
  const A = 2 / 3;
  const B = 1 / 6;
  let total = 0;
  if (s instanceof CylinderSurface || s instanceof ConeSurface || s instanceof SphereSurface || s instanceof TorusSurface) {
    // 원기둥은 매개변수 넓이 합, 원뿔은 무게중심 v의 반지름으로 무게를 준 합
    if (s instanceof CylinderSurface || s instanceof ConeSurface) {
      const t = s instanceof ConeSurface ? s.t : 0;
      for (let i = 0; i + 2 < tris.length; i += 3) {
        const a = tris[i]!;
        const b = tris[i + 1]!;
        const c = tris[i + 2]!;
        const jac = Math.abs((u[b]! - u[a]!) * (v[c]! - v[a]!) - (u[c]! - u[a]!) * (v[b]! - v[a]!)) / 2;
        if (!(jac > 0)) continue;
        total += t === 0 ? jac : jac * Math.abs(s.r + (t * (v[a]! + v[b]! + v[c]!)) / 3);
      }
      return t === 0 ? total * Math.abs(s.r) : total * Math.sqrt(1 + t * t);
    }
    // 구: g(v) = r²|cos v|, 원환: g(v) = |r|·|R + r cos v|
    const sph = s instanceof SphereSurface;
    const k0 = sph ? 0 : s.R;
    const k1 = s.r;
    for (let i = 0; i + 2 < tris.length; i += 3) {
      const a = tris[i]!;
      const b = tris[i + 1]!;
      const c = tris[i + 2]!;
      const va = v[a]!;
      const vb = v[b]!;
      const vc = v[c]!;
      const jac = Math.abs((u[b]! - u[a]!) * (vc - va) - (u[c]! - u[a]!) * (vb - va)) / 2;
      if (!(jac > 0)) continue;
      const g = Math.abs(k0 + k1 * Math.cos(A * va + B * vb + B * vc)) + Math.abs(k0 + k1 * Math.cos(B * va + A * vb + B * vc)) + Math.abs(k0 + k1 * Math.cos(B * va + B * vb + A * vc));
      total += (jac * g) / 3;
    }
    return total * Math.abs(s.r);
  }
  for (let t = 0; t + 2 < tris.length; t += 3) {
    const a = tris[t]!;
    const b = tris[t + 1]!;
    const c = tris[t + 2]!;
    const du1 = u[b]! - u[a]!;
    const dv1 = v[b]! - v[a]!;
    const du2 = u[c]! - u[a]!;
    const dv2 = v[c]! - v[a]!;
    const jac = Math.abs(du1 * dv2 - du2 * dv1) / 2;
    if (!(jac > 0)) continue;
    let g = 0;
    for (const [wa, wb, wc] of [
      [A, B, B],
      [B, A, B],
      [B, B, A],
    ] as const) {
      const [, su, sv] = s.derivs(wa * u[a]! + wb * u[b]! + wc * u[c]!, wa * v[a]! + wb * v[b]! + wc * v[c]!);
      g += len(cross(su, sv));
    }
    total += (jac * g) / 3;
  }
  return total;
}

export function tessellateFace(
  s: Surface,
  loops: V3[][],
  sameSense: boolean,
  tol: Tol,
  eps: number,
  out: MeshOut,
  maxTris = 400_000,
  /**
   * 넓이 누적(해석적 곡면만 — 매개변수 영역 적분). polys에는 삼각화한 매개변수 공간 다각형을, uv가 있으면 내보낸 정점의 (u,v)를
   * 차례대로 남긴다(질량 속성 적분 — massprops.ts, 삼각형으로 구하는 면의 어림 오차)
   */
  acc?: { area: number; polys?: FacePolygon[]; uv?: number[] },
  /** 69차: 경계 현에 붙은 접힌 삼각형도 푼다(unfoldBoundaryChords — BrepMesher가 경계를 더 나눠도 접힘이 남은 면을 다시 삼각화할 때만) */
  chords = false,
  /** 527차: 경계 방향을 믿지 않는다(곡선 경계 곡면 — faceDomain unoriented) */
  unoriented = false,
): FaceResult {
  const flags = { reversed: false };
  const polys = faceDomain(s, loops, sameSense, tol, eps, flags, unoriented);
  if (typeof polys === 'string') return { triangles: 0, error: polys };
  if (acc) acc.polys = polys;

  // 매개변수 배율: 곡률에 맞춘 비등방 거리(굽은 방향은 허용 걸음 1, 곧은 방향은 면 크기 1)
  const [su, sv] = faceMetric(s, polys, tol);

  let total = 0;
  for (const pg of polys) {
    vertsTaken = 0;
    let m = meshPolygon(s, pg, tol, su, sv, maxTris, undefined, chords);
    if (!m) continue;
    // 601차: 경계 현의 접힘까지 풀어도 남은 면은 점을 떼어 놓지 않고 나눠 본다(점이 놓이는 자리가 달라져 풀리기도 한다)
    const left = chords ? foldsIn(m.vs, m.tris) : 0;
    if (left) {
      const alt = meshPolygon(s, pg, tol, su, sv, maxTris, undefined, true, true);
      if (alt && foldsIn(alt.vs, alt.tris) < left) m = alt;
    }
    // 극점 둘레 바늘 삼각형: 극점에서 나간 모서리를 거듭 나눈 점들이 3D로 거의 겹치면(극점 가까이 폭이 0으로 모이는 곡면)
    // 극점 둘레를 따로 빛살·고리로 나눠 다시 한다(그렇지 않은 면은 예전과 같다)
    if (!s.planar && m.pole.some((x) => x === 1)) {
      const sep = poleSeparation(m.vs, m.tris, m.pole);
      // 극점에 닿은 선 삼각형(지느러미)도 같은 길로: 다듬기가 극점으로 가는 등매개선 모서리를 거듭 반으로 나누면 맞은편 삼각형의
      // 셋째 정점이 다른 극선 점이라 (점, 가운데 점, 극점)이 같은 등매개선 위 세 점이 된다 — 3D로 거의 한 직선이거나 등매개선의
      // 활꼴만 한 폭으로 곡면에 서서 법선이 곡면과 거의 수직이다(67차 표본 B-스플라인 14면·원뿔 꼭짓점 2면). 극점 둘레를 따로 나눠
      // 선 삼각형이 줄고 바늘 점이 생기지 않을 때만 쓴다(바늘 점 때문에 나누는 위 경우는 예전 그대로)
      let fins = sep < POLE_NEEDLE * eps ? 0 : poleFins(s, m.vs, m.tris, m.pole);
      if (sep < POLE_NEEDLE * eps || fins > 0) {
        const capped = poleCaps(s, pg, tol, eps);
        // 513차: 캡이 면을 다 덮으면(밑 원 하나로 닫힌 원뿔 옆면 — 경계 빛살 끝 A·B가 밑 원 위라 Γ가 그 원과 겹친다) 남은 고리가 넓이 없는 띠다. 그 띠를
        // 다듬느라 삼각형 30만 개까지 나눴다가 버렸다(원뿔 면 하나에 0.5~1.9초 — 180꼴 가운데 41) — 캡을 만들 수 없는 것과 같게 본다
        const alt = capped && (pg.holes.length || !isSlit(capped.outer, signedArea(capped.outer))) ? meshPolygon(s, { outer: capped.outer, holes: pg.holes }, tol, su, sv, maxTris, capped.caps) : null;
        if (alt) {
          const altSep = poleSeparation(alt.vs, alt.tris, alt.pole);
          const altFins = fins ? poleFins(s, alt.vs, alt.tris, alt.pole) : 0;
          if (fins ? altSep >= POLE_NEEDLE * eps && altFins < fins : altSep > sep) {
            m = alt;
            fins = altFins;
          }
        }
        // 캡을 만들 수 없으면(경계 빛살이 면 전체를 덮는 원뿔 옆면 등) 선 삼각형의 가장 긴 모서리를 이웃과 뒤집는다
        if (fins) flipPoleFins(s, m.vs, m.tris, m.pole);
      }
    }
    const { vs, tris } = m;
    if (acc && QUADRATURE_KINDS.has(s.kind)) acc.area += uvArea(s, vs.u, vs.v, tris);
    total += emit(vs, tris, sameSense, out, acc?.uv);
  }
  if (VERTS.some((x) => x.u.length > VERTS_KEEP)) VERTS = [];
  return flags.reversed ? { triangles: total, reversed: true } : { triangles: total };
}

/** 접힌 삼각형의 수 */
function foldsIn(vs: Verts, tris: readonly number[]): number {
  let n = 0;
  for (let t = 0; t < tris.length; t += 3) if (foldDot(vs, tris[t]!, tris[t + 1]!, tris[t + 2]!) < 0) n++;
  return n;
}

/** 극점이 아닌 두 정점이 이보다(eps 배) 가까운 삼각형 모서리가 있으면 극점 둘레를 따로 나눈다 */
const POLE_NEEDLE = 10;

/**
 * 매개변수 다각형 하나 → 정점·삼각형(반시계, 곡면이면 다듬기까지). caps가 있으면 다듬은 뒤 극점 둘레 빛살 삼각형을 붙인다
 * (빛살 끝 점은 다각형 고리 점이라 다듬기가 나누지 않는다). pole: 정점마다 극점(3D가 극점)인지
 */
function meshPolygon(s: Surface, pg: Polygon, tol: Tol, su: number, sv: number, maxTris: number, caps?: PoleCap[], chords = false, crowd = false): { vs: Verts; tris: number[]; pole: Uint8Array } | null {
  const vs = takeVerts(s, su, sv);
  const xy: number[] = [];
  const holeIdx: number[] = [];
  const index = caps ? new Map<UV, number>() : null;
  const poleIdx: number[] = [];
  const ring = (r: UV[]) => {
    for (const q of r) {
      const i = vs.add(q.u, q.v, q.p);
      index?.set(q, i);
      if (q.pole >= 0) poleIdx.push(i);
      xy.push(vs.xy[i * 2]!, vs.xy[i * 2 + 1]!);
    }
  };
  ring(pg.outer);
  for (const h of pg.holes) {
    holeIdx.push(vs.n);
    ring(h);
  }
  let tris = triangulateRobust(xy, holeIdx, vs.n);
  if (!tris.length) return null;
  // 반시계(uv)로 맞추기: earcut 결과는 한 방향으로 감기므로 넓이 합의 부호로 한꺼번에(거의 평평한 삼각형의 반올림 부호에 휘둘리지 않게)
  let signed = 0;
  for (let t = 0; t < tris.length; t += 3) {
    const a = tris[t]!;
    const b = tris[t + 1]!;
    const c = tris[t + 2]!;
    signed += (xy[b * 2]! - xy[a * 2]!) * (xy[c * 2 + 1]! - xy[a * 2 + 1]!) - (xy[c * 2]! - xy[a * 2]!) * (xy[b * 2 + 1]! - xy[a * 2 + 1]!);
  }
  if (signed < 0)
    for (let t = 0; t < tris.length; t += 3) {
      const b = tris[t + 1]!;
      tris[t + 1] = tris[t + 2]!;
      tris[t + 2] = b;
    }
  if (!s.planar) {
    const nRing = vs.n;
    const unfold = chords && !caps && !poleIdx.length;
    tris = refineMesh(vs, tris, tol, maxTris, caps ? tol.chord * 0.25 : 0, crowd);
    if (unfold) tris = unfoldBoundaryChords(vs, tris, nRing, tol);
  }
  if (caps && index) for (const cap of caps) capTriangles(vs, cap, index, tris, poleIdx);
  const pole = new Uint8Array(vs.n);
  for (const i of poleIdx) pole[i] = 1;
  return { vs, tris, pole };
}

/** 삼각형 모서리 가운데 두 끝이 모두 극점은 아닌 것의 가장 짧은 3D 길이 */
function poleSeparation(vs: Verts, tris: number[], pole: Uint8Array): number {
  let min = Infinity;
  const P = vs.p;
  for (let t = 0; t < tris.length; t += 3)
    for (let e = 0; e < 3; e++) {
      const a = tris[t + e]!;
      const b = tris[t + ((e + 1) % 3)]!;
      if (pole[a] && pole[b]) continue;
      const d = hypot3(P[a * 3]! - P[b * 3]!, P[a * 3 + 1]! - P[b * 3 + 1]!, P[a * 3 + 2]! - P[b * 3 + 2]!);
      if (d < min) min = d;
    }
  return min;
}

/** 극점 선 삼각형으로 보는 기울기: 삼각형 법선과 무게중심의 곡면 법선 사이 각의 cos가 이보다 작다(60° 넘게 섬) */
const POLE_FIN_COS = 0.5;

/**
 * 극점 정점 하나에 닿은 삼각형 가운데 곡면에 선 것(지느러미)의 수: 3D 넓이가 가장 긴 모서리 제곱의 1e-9배 아래(한 직선)이거나,
 * 삼각형 법선이 매개변수 무게중심의 곡면 법선과 POLE_FIN_COS보다 어긋난 것. 두 정점이 같은 3D 점인 삼각형(극선 위 — 내보낼 때
 * 빠진다)은 세지 않는다. 극점 정점의 법선은 매개변수가 겹친 자리라 믿을 수 없어 무게중심(극선 밖)의 곡면 법선과 견준다
 */
function poleFins(s: Surface, vs: Verts, tris: number[], pole: Uint8Array): number {
  let n = 0;
  for (let t = 0; t < tris.length; t += 3) if (isPoleFin(s, vs, tris[t]!, tris[t + 1]!, tris[t + 2]!, pole)) n++;
  return n;
}

function isPoleFin(s: Surface, vs: Verts, a: number, b: number, c: number, pole: Uint8Array): boolean {
  if (!pole[a] && !pole[b] && !pole[c]) return false;
  const Pa = vs.P(a);
  const Pb = vs.P(b);
  const Pc = vs.P(c);
  if (samePt(Pa, Pb) || samePt(Pb, Pc) || samePt(Pc, Pa)) return false;
  return standing(s, vs, a, b, c);
}

/** 삼각형(반시계 uv)이 3D로 한 직선(넓이가 가장 긴 모서리 제곱의 1e-9배 아래)이거나 무게중심의 곡면 법선과 POLE_FIN_COS보다 어긋나는지 */
function standing(s: Surface, vs: Verts, a: number, b: number, c: number): boolean {
  const Pa = vs.P(a);
  const Pb = vs.P(b);
  const Pc = vs.P(c);
  const nrm = cross(sub(Pb, Pa), sub(Pc, Pa));
  const l = len(nrm);
  const longest = Math.max(dist(Pa, Pb), dist(Pb, Pc), dist(Pc, Pa));
  if (!(l > 1e-9 * longest * longest)) return true;
  const ns = s.normal((vs.u[a]! + vs.u[b]! + vs.u[c]!) / 3, (vs.v[a]! + vs.v[b]! + vs.v[c]!) / 3);
  return dot(nrm, ns) < POLE_FIN_COS * l * len(ns);
}

/**
 * 극점 선 삼각형마다 3D로 가장 긴 모서리(먼 점에서 극점으로 — 가운데 점이 그 위에 놓인다)를 건너편 삼각형과 뒤집는다: 네 점이 매개변수
 * 공간에서 볼록하고 새 두 삼각형이 모두 서지 않을 때만(경계 모서리는 건너편이 없어 그대로). tris를 고친다
 */
function flipPoleFins(s: Surface, vs: Verts, tris: number[], pole: Uint8Array): void {
  const nt = tris.length / 3;
  const edges = new EdgeHash(Math.ceil(nt * 1.6));
  /** 모서리 → 그 모서리를 쓰는 삼각형 둘(없으면 -1) */
  let owner = new Int32Array(Math.max(64, nt * 4)).fill(-1);
  for (let t = 0; t < nt; t++)
    for (let e = 0; e < 3; e++) {
      const i = edges.add(tris[t * 3 + e]!, tris[t * 3 + ((e + 1) % 3)]!);
      if (i * 2 + 1 >= owner.length) {
        const o = new Int32Array(owner.length * 2).fill(-1);
        o.set(owner);
        owner = o;
      }
      owner[i * 2 + (owner[i * 2]! < 0 ? 0 : 1)] = t;
    }
  const xy = vs.xy;
  const orient = (p: number, q: number, r: number) => (xy[q * 2]! - xy[p * 2]!) * (xy[r * 2 + 1]! - xy[p * 2 + 1]!) - (xy[q * 2 + 1]! - xy[p * 2 + 1]!) * (xy[r * 2]! - xy[p * 2]!);
  // 뒤집기 하나가 옆 선 삼각형의 네 점을 볼록하게 만들 수 있어 더 뒤집을 것이 없을 때까지 몇 번 훑는다
  /** 모서리 p–q를 쓰는 삼각형 from을 to로 */
  const swap = (p: number, q: number, from: number, to: number) => {
    const i = edges.find(p, q);
    if (i < 0) return;
    if (owner[i * 2] === from) owner[i * 2] = to;
    else if (owner[i * 2 + 1] === from) owner[i * 2 + 1] = to;
  };
  for (let pass = 0, flipped = 1; pass < FIN_PASSES && flipped; pass++) {
    flipped = 0;
    for (let t = 0; t < nt; t++) {
      const T = [tris[t * 3]!, tris[t * 3 + 1]!, tris[t * 3 + 2]!];
      if (!isPoleFin(s, vs, T[0]!, T[1]!, T[2]!, pole)) continue;
      // 가장 긴 모서리 x→y(맞은편 z)
      let k = 0;
      let best = -1;
      for (let e = 0; e < 3; e++) {
        const d = dist(vs.P(T[e]!), vs.P(T[(e + 1) % 3]!));
        if (d > best) {
          best = d;
          k = e;
        }
      }
      const x = T[k]!;
      const y = T[(k + 1) % 3]!;
      const z = T[(k + 2) % 3]!;
      const ei = edges.find(x, y);
      const t2 = owner[ei * 2] === t ? owner[ei * 2 + 1]! : owner[ei * 2]!;
      if (t2 < 0) continue;
      let w = -1;
      for (let e = 0; e < 3; e++) {
        const q = tris[t2 * 3 + e]!;
        if (q !== x && q !== y) w = q;
      }
      // 새 두 삼각형 (y, z, w)·(z, x, w) — 매개변수 공간에서 반시계(볼록한 네 점)이고 서지 않아야, z–w가 이미 다른 모서리면 안 된다
      if (w < 0 || !(orient(y, z, w) > 0) || !(orient(z, x, w) > 0)) continue;
      if (standing(s, vs, y, z, w) || standing(s, vs, z, x, w)) continue;
      const old = edges.find(z, w);
      if (old >= 0 && (owner[old * 2]! >= 0 || owner[old * 2 + 1]! >= 0)) continue;
      flipped++;
      tris[t * 3] = y;
      tris[t * 3 + 1] = z;
      tris[t * 3 + 2] = w;
      tris[t2 * 3] = z;
      tris[t2 * 3 + 1] = x;
      tris[t2 * 3 + 2] = w;
      // 모서리 표 고치기: x–y는 없어지고 z–w가 생긴다, y–w는 t2 → t, z–x는 t → t2
      swap(y, w, t2, t);
      swap(z, x, t, t2);
      owner[ei * 2] = -1;
      owner[ei * 2 + 1] = -1;
      const zi = edges.add(z, w);
      if (zi * 2 + 1 >= owner.length) {
        const o = new Int32Array(owner.length * 2).fill(-1);
        o.set(owner);
        owner = o;
      }
      owner[zi * 2] = t;
      owner[zi * 2 + 1] = t2;
    }
  }
}

/** flipPoleFins가 선 삼각형을 훑는 최대 횟수 */
const FIN_PASSES = 4;

/**
 * 극점 둘레(캡) 하나. 다각형 바깥 고리에서 극점 줄(극선 위에 펼친 점들)의 앞·뒤로 극점에서 나가는 두 경계 모서리는 매개변수 공간에서
 * 자유 좌표가 일정한 선(t0·t1)을 따라간다. 캡은 그 두 경계 위 고리 점 A·B(극점 줄 바로 앞·뒤 점에서 시작해, 극점 가까이 폭이 0으로
 * 모이는 곡면이면 A–B 3D 거리가 현 높이의 CAP_WIDTH배가 될 때까지 경계를 따라 더 들어간 점)와 극점 사이 영역이다. 극점에서 자유 좌표
 * t마다 곧게(자유 좌표 일정) 나가는 빛살이 A–B 직선(Γ, 매개변수 공간) 위 점 Q에서 끝난다. 빛살은 현 높이·법선 각으로 나누되 가장 얕은
 * 줄에서 이웃 빛살이 3D로 너무 가까워지면 더 나누지 않는다. 빛살 안쪽 점은 모든 빛살이 함께 쓰는 깊이 줄(극선에서 잰 고정 좌표 거리)에
 * 둔다. 경계 빛살(A·B 쪽)에는 원래 고리 점만 쓴다(이웃 면과 같은 경계 다각선이어야 틈이 없다)
 */
interface PoleCap {
  /** 극점 3D(고리의 극점 점 그대로 — 이웃 면과 같은 점) */
  p: V3;
  /** 극선: fixed 차원이 c */
  fx: 0 | 1;
  c: number;
  /** 빛살 자유 좌표 t[0..m](t[0]은 A, t[m]은 B 쪽) */
  t: number[];
  /** 빛살 끝 점(Γ) Q[0..m] — Q[0] = A, Q[m] = B, 사이는 바깥 고리에 넣은 점(같은 객체) */
  Q: UV[];
  /** 경계 빛살의 고리 점(극점 가까운 것부터, 끝이 A·B) */
  left: UV[];
  right: UV[];
  /** 안쪽 빛살마다 안쪽 점의 깊이(극선에서 잰 고정 좌표 거리, 오름차순 — 빛살끼리 같은 깊이 줄을 써서 이은 삼각형이 접히지 않게) */
  rows: number[][];
}

/** 캡 빛살 나누기 되풀이 수(빛살 2⁸개까지)·깊이 줄 나누기 되풀이 수·줄을 정할 때 보는 빛살 수 */
const CAP_RAY_DEPTH = 8;
const CAP_LEVEL_DEPTH = 10;
const CAP_TEST_RAYS = 16;
/** 캡 끝 A–B의 3D 거리가 현 높이의 이 배수가 될 때까지 경계를 따라 들어간다 */
const CAP_WIDTH = 2;
/** 경계를 따라 들어가는 고리 점 수 한도(한쪽) */
const CAP_CHAIN = 64;
/** 캡 깊이 줄 수 한도(빛살 2⁸개와 곱해 캡 정점 수를 묶는다) */
const CAP_MAX_ROWS = 512;

/**
 * 다각형 바깥 고리의 극점 줄마다 캡을 만들고, 고리에서 캡이 차지한 점(극점 줄과 경계 빛살의 안쪽 점)을 Γ 점들로 바꾼다.
 * 만들 수 있는 캡이 없으면 null. 극점 줄 앞·뒤 점이 극점 줄과 같은 자유 좌표가 아니거나, 캡이 다른 고리 점을 품거나 Γ가 다른 고리 변과
 * 엇갈리면 그 극점 줄은 그대로 둔다(덜 들어간 캡부터 다시 본다)
 */
function poleCaps(s: Surface, pg: Polygon, tol: Tol, eps: number): { outer: UV[]; caps: PoleCap[] } | null {
  const outer = pg.outer;
  const n = outer.length;
  const r0 = outer.findIndex((q) => q.pole < 0);
  if (r0 < 0 || n < 4) return null;
  const ring = [...outer.slice(r0), ...outer.slice(0, r0)];
  const at = (k: number) => ring[((k % n) + n) % n]!;
  // 극점 줄 찾기(ring[0]은 극점이 아니다)
  const runs: { i: number; j: number }[] = [];
  for (let i = 1; i < n; ) {
    if (ring[i]!.pole < 0) {
      i++;
      continue;
    }
    let j = i;
    while (j + 1 < n && ring[j + 1]!.pole === ring[i]!.pole) j++;
    runs.push({ i, j });
    i = j + 1;
  }
  const segs: [UV, UV][] = [];
  for (const l of [ring, ...pg.holes]) for (let i = 0; i < l.length; i++) segs.push([l[i]!, l[(i + 1) % l.length]!]);
  const caps: PoleCap[] = [];
  /** 캡이 가져간 고리 번호(바깥 고리에서 뺀다)와 Γ 점을 넣을 자리(A 다음) */
  const removed = new Set<number>();
  const insertAfter = new Map<number, UV[]>();
  const gammas: [UV, UV][] = [];
  for (const { i, j } of runs) {
    const first = ring[i]!;
    const last = ring[j]!;
    if (at(i - 1).pole >= 0 || at(j + 1).pole >= 0) continue;
    const pl = s.poles[first.pole]!;
    const fx = pl.fixed;
    const fd = 1 - fx;
    const c = pl.value;
    // 경계 빛살: 같은 자유 좌표를 따라 극점에서 멀어지는 고리 점들(다른 캡이 쓴 점 앞에서 멈춘다)
    const chain = (start: number, dir: number, t: number): number[] => {
      const out: number[] = [];
      const sc = 1 + Math.abs(t);
      let prev = 0;
      for (let k = 0; k < CAP_CHAIN && out.length + (j - i + 1) < n - 2; k++) {
        const idx = start + dir * k;
        const q = at(idx);
        const norm = ((idx % n) + n) % n;
        if (q.pole >= 0 || removed.has(norm) || (norm >= i && norm <= j)) break;
        if (Math.abs(coord(q, fd) - t) > 1e-9 * sc) break;
        const d = Math.abs(coord(q, fx) - c);
        if (!(d > prev)) break;
        prev = d;
        out.push(norm);
      }
      return out;
    };
    const ca = chain(i - 1, -1, coord(first, fd));
    const cb = chain(j + 1, 1, coord(last, fd));
    if (!ca.length || !cb.length) continue;
    // 깊이: A–B가 현 높이의 CAP_WIDTH배가 될 때까지 다음 점이 극점에 더 가까운 쪽부터 한 점씩 들어가고,
    // 얕은 쪽은 깊은 쪽 깊이까지 따라 들어간다(Γ가 극선과 나란하게 — 같은 깊이 줄끼리 잇는다)
    let ia = 1;
    let ib = 1;
    const depth = (k: number) => Math.abs(coord(ring[k]!, fx) - c);
    for (;;) {
      const da = depth(ca[ia - 1]!);
      const db = depth(cb[ib - 1]!);
      const na = ia < ca.length ? depth(ca[ia]!) : Infinity;
      const nb = ib < cb.length ? depth(cb[ib]!) : Infinity;
      if (da < db && na <= db * (1 + 1e-9)) ia++;
      else if (db < da && nb <= da * (1 + 1e-9)) ib++;
      else if (dist(ring[ca[ia - 1]!]!.p, ring[cb[ib - 1]!]!.p) >= CAP_WIDTH * tol.chord || (na === Infinity && nb === Infinity)) break;
      else if (na <= nb) ia++;
      else ib++;
    }
    for (;;) {
      const left = ca.slice(0, ia).map((k) => ring[k]!);
      const right = cb.slice(0, ib).map((k) => ring[k]!);
      const A = left[left.length - 1]!;
      const B = right[right.length - 1]!;
      const capPoly = [...left.slice().reverse(), ...ring.slice(i, j + 1), ...right];
      const inCap = new Set(capPoly);
      // 바깥 고리에는 A·B 말고도 원래 점이 하나 이상 남아야 한다
      let ok = n - (j - i + 1) - (ia - 1) - (ib - 1) >= 3;
      for (const l of [ring, ...pg.holes]) {
        for (const q of l) {
          if (!ok) break;
          if (inCap.has(q)) continue;
          if (pointInPoly(q.u, q.v, capPoly)) ok = false;
        }
      }
      for (const [a, b] of [...segs, ...gammas]) {
        if (!ok) break;
        if (a === A || a === B || b === A || b === B) continue;
        if (segmentsCross(A, B, a, b)) ok = false;
      }
      const cap = ok ? buildCap(s, tol, eps, left, right, first) : null;
      if (cap) {
        gammas.push([A, B]);
        caps.push(cap);
        for (let k = i; k <= j; k++) removed.add(k);
        for (const k of ca.slice(0, ia - 1)) removed.add(k);
        for (const k of cb.slice(0, ib - 1)) removed.add(k);
        insertAfter.set(ca[ia - 1]!, cap.Q.slice(1, -1));
        break;
      }
      if (ia === 1 && ib === 1) break;
      if (ia > 1 && (ib === 1 || depth(ca[ia - 1]!) >= depth(cb[ib - 1]!))) ia--;
      else ib--;
    }
  }
  if (!caps.length) return null;
  const out: UV[] = [];
  for (let k = 0; k < n; k++) {
    if (removed.has(k)) continue;
    out.push(ring[k]!);
    const g = insertAfter.get(k);
    if (g) out.push(...g);
  }
  return { outer: out, caps };
}

/**
 * 극점 줄 첫 점 first와 두 경계 빛살의 고리 점(극점 가까운 것부터, 끝이 A·B)으로 캡의 빛살과 깊이 줄을 정한다.
 * 깊이는 극선에서 잰 고정 좌표 거리다. 줄은 두 경계 빛살 고리 점의 깊이를 모두 쓰고, 그 사이를 현 높이·법선 각으로 더 나눈다
 * (가장 얕은 경계 점보다 극점 쪽에는 줄을 두지 않는다 — 그 안은 극점 부채꼴). 빛살은 이웃 빛살 사이 곡면이 현 높이보다 멀거나
 * 넓은데 법선 각이 크면 나누되, 가장 얕은 줄에서 이웃 빛살 간격이 eps의 POLE_NEEDLE배보다 좁아지면 더 나누지 않는다
 */
function buildCap(s: Surface, tol: Tol, eps: number, left: UV[], right: UV[], first: UV): PoleCap | null {
  const A = left[left.length - 1]!;
  const B = right[right.length - 1]!;
  const pl = s.poles[first.pole]!;
  const fx = pl.fixed;
  const fd = 1 - fx;
  const c = pl.value;
  const t0 = coord(A, fd);
  const t1 = coord(B, fd);
  const scaleT = 1 + Math.abs(t0) + Math.abs(t1);
  if (!(Math.abs(t1 - t0) > 1e-9 * scaleT)) return null;
  const cA = coord(A, fx);
  const cB = coord(B, fx);
  if (!((cA - c) * (cB - c) > 0)) return null;
  const sg = Math.sign(cA - c);
  const P = first.p;
  const cosLim = Math.cos(tol.angle);
  const maxFd = fd === 0 ? s.maxStepU : s.maxStepV;
  const maxFx = fx === 0 ? s.maxStepU : s.maxStepV;
  /** 빛살 t의 Γ 쪽 끝 깊이 */
  const D = (t: number) => Math.abs(cA + ((cB - cA) * (t - t0)) / (t1 - t0) - c);
  const uvAt = (d: number, t: number): [number, number] => {
    const x = c + sg * d;
    return fx === 0 ? [x, t] : [t, x];
  };
  const pt = (d: number, t: number): V3 => {
    if (d === 0) return P;
    const [u, v] = uvAt(d, t);
    return s.point(u, v);
  };
  /** 빛살 끝(Γ) 점 */
  const end = (t: number): V3 => (t === t0 ? A.p : t === t1 ? B.p : pt(D(t), t));
  const nrm = (d: number, t: number): V3 => {
    const [u, v] = uvAt(d, t);
    return s.normal(u, v);
  };
  const mid3 = (a: V3, b: V3): V3 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  // 깊이 줄: 경계 고리 점의 깊이(같은 깊이는 하나로)
  const base = [...left, ...right].map((q) => Math.abs(coord(q, fx) - c)).sort((a, b) => a - b);
  const dMax = Math.max(D(t0), D(t1));
  const rows0: number[] = [];
  for (const d of base) if (!rows0.length || d - rows0[rows0.length - 1]! > 1e-9 * dMax) rows0.push(d);
  // 빛살: 이웃 빛살 사이(같은 깊이 두 점의 현)가 곡면에서 현 높이보다 멀거나, 넓은데 법선 각이 크면 나눈다
  const dMin = rows0[0]!;
  const sepMin = POLE_NEEDLE * eps;
  const needRay = (ta: number, tb: number): boolean => {
    const qa = end(ta);
    const qb = end(tb);
    if (dist(qa, qb) <= tol.chord * 0.25) return false;
    if (dist(pt(dMin, ta), pt(dMin, tb)) < 2 * sepMin) return false;
    if (Math.abs(tb - ta) > maxFd) return true;
    const tm = (ta + tb) / 2;
    const dm = Math.min(D(ta), D(tb));
    for (const [a, b, d] of [
      [qa, qb, -1],
      [pt(dm / 2, ta), pt(dm / 2, tb), dm / 2],
    ] as const) {
      const m = d < 0 ? end(tm) : pt(d, tm);
      if (dist(m, mid3(a, b)) > tol.chord) return true;
      if (dist(a, b) > tol.chord && dot(d < 0 ? nrm(D(ta), ta) : nrm(d, ta), d < 0 ? nrm(D(tb), tb) : nrm(d, tb)) < cosLim) return true;
    }
    return false;
  };
  const t: number[] = [t0];
  const splitRay = (ta: number, tb: number, depth: number) => {
    if (depth < CAP_RAY_DEPTH && needRay(ta, tb)) {
      const tm = (ta + tb) / 2;
      splitRay(ta, tm, depth + 1);
      splitRay(tm, tb, depth + 1);
    } else t.push(tb);
  };
  splitRay(t0, t1, 0);
  t[t.length - 1] = t1;
  const m = t.length - 1;
  const Q: UV[] = t.map((tr, r) => {
    if (r === 0) return A;
    if (r === m) return B;
    const [u, v] = uvAt(D(tr), tr);
    return { u, v, p: s.point(u, v), pole: -1 };
  });
  // 줄 사이를 빛살을 따라 현 높이·법선 각·매개변수 간격으로 더 나눈다(그 깊이까지 닿는 안쪽 빛살 몇 개를 보고)
  const rowsAll: number[] = [];
  if (m > 1) {
    const test: number[] = [];
    const step = Math.max(1, Math.floor((m - 1) / CAP_TEST_RAYS));
    for (let r = 1; r < m; r += step) test.push(t[r]!);
    const needLevel = (da: number, db: number): boolean => {
      for (const tr of test) {
        if (db > D(tr)) continue;
        const a = pt(da, tr);
        const b = pt(db, tr);
        const l = dist(a, b);
        if (l <= tol.chord * 0.25) continue;
        if (db - da > maxFx) return true;
        if (dist(pt((da + db) / 2, tr), mid3(a, b)) > tol.chord) return true;
        if (l > tol.chord && dot(nrm(da, tr), nrm(db, tr)) < cosLim) return true;
      }
      return false;
    };
    const splitLevel = (da: number, db: number, depth: number) => {
      if (depth >= CAP_LEVEL_DEPTH || rowsAll.length >= CAP_MAX_ROWS || !needLevel(da, db)) return;
      const dm = (da + db) / 2;
      splitLevel(da, dm, depth + 1);
      rowsAll.push(dm);
      splitLevel(dm, db, depth + 1);
    };
    for (let k = 0; k < rows0.length; k++) {
      if (k) splitLevel(rows0[k - 1]!, rows0[k]!, 0);
      rowsAll.push(rows0[k]!);
    }
    // 줄이 너무 많으면(곡면이 극점 둘레에서 심하게 굽음) 캡을 만들지 않는다 — 예전 삼각화로
    if (rowsAll.length >= CAP_MAX_ROWS) return null;
  }
  // 안쪽 빛살마다: 그 빛살 끝보다 얕고 끝 점과 현 높이의 ¼ 넘게 떨어진 줄
  const rows = t.map((tr, r) => {
    if (r === 0 || r === m) return [];
    const q = Q[r]!.p;
    return rowsAll.filter((d) => d < D(tr) && dist(pt(d, tr), q) > tol.chord * 0.25);
  });
  return { p: P, fx, c, t, Q, left, right, rows };
}

/**
 * 캡 삼각형을 붙인다: 빛살마다 [극점(극선 위 그 빛살 자리), 안쪽 점…, Q] 줄을 만들고(경계 빛살은 원래 고리 점), 이웃 두 줄 사이를
 * 깊이 차례로 지퍼처럼 잇는다. 첫 두 삼각형은 (극점, 극점, 오른쪽 첫 점) — 3D 넓이 0이라 내보낼 때 빠진다 — 과
 * (극점, 오른쪽 첫 점, 왼쪽 첫 점)(극점 부채꼴). 감기는 매개변수 넓이 부호로 반시계에 맞춘다
 */
function capTriangles(vs: Verts, cap: PoleCap, index: Map<UV, number>, tris: number[], poleIdx: number[]): void {
  const fd = 1 - cap.fx;
  const m = cap.t.length - 1;
  const depth = (q: UV) => Math.abs(coord(q, cap.fx) - cap.c);
  /** 고리 점의 정점(바깥 고리에 없는 경계 빛살 점은 새로 넣는다) */
  const vertex = (q: UV): number => {
    let i = index.get(q);
    if (i === undefined) {
      i = vs.add(q.u, q.v, q.p);
      index.set(q, i);
    }
    return i;
  };
  const cols: { d: number; i: number }[][] = cap.t.map((tr, r) => {
    const pu = cap.fx === 0 ? cap.c : tr;
    const pv = cap.fx === 0 ? tr : cap.c;
    const pi = vs.add(pu, pv, cap.p);
    poleIdx.push(pi);
    const col = [{ d: 0, i: pi }];
    if (r === 0 || r === m) return [...col, ...(r === 0 ? cap.left : cap.right).map((q) => ({ d: depth(q), i: vertex(q) }))];
    const q = cap.Q[r]!;
    const sg = Math.sign(coord(q, cap.fx) - cap.c);
    for (const d of cap.rows[r]!) {
      const x = cap.c + sg * d;
      const u = cap.fx === 0 ? x : coord(q, fd);
      const v = cap.fx === 0 ? coord(q, fd) : x;
      col.push({ d, i: vs.addOn(u, v) });
    }
    col.push({ d: depth(q), i: vertex(q) });
    return col;
  });
  const put = (a: number, b: number, c: number) => {
    const ar = (vs.u[b]! - vs.u[a]!) * (vs.v[c]! - vs.v[a]!) - (vs.u[c]! - vs.u[a]!) * (vs.v[b]! - vs.v[a]!);
    if (ar < 0) tris.push(a, c, b);
    else tris.push(a, b, c);
  };
  for (let r = 0; r < m; r++) {
    const L = cols[r]!;
    const R = cols[r + 1]!;
    put(L[0]!.i, R[0]!.i, R[1]!.i);
    put(L[0]!.i, R[1]!.i, L[1]!.i);
    let i = 1;
    let j = 1;
    while (i + 1 < L.length || j + 1 < R.length) {
      const advL = j + 1 >= R.length || (i + 1 < L.length && L[i + 1]!.d <= R[j + 1]!.d);
      if (advL) {
        put(L[i]!.i, R[j]!.i, L[i + 1]!.i);
        i++;
      } else {
        put(L[i]!.i, R[j]!.i, R[j + 1]!.i);
        j++;
      }
    }
  }
}

/**
 * 넓이 0 삼각형(세 점이 일직선, earcut이 드물게 만든다)을 없앤다: 가운데 점으로 긴 모서리 건너편 삼각형을 둘로 나눈다.
 * (곡면 위에서는 일직선 매개변수가 3D 지느러미가 되므로)
 */
function fixFlatTriangles(tris: number[], xy: number[]): number[] {
  const area2 = (a: number, b: number, c: number) =>
    (xy[b * 2]! - xy[a * 2]!) * (xy[c * 2 + 1]! - xy[a * 2 + 1]!) - (xy[c * 2]! - xy[a * 2]!) * (xy[b * 2 + 1]! - xy[a * 2 + 1]!);
  const d2 = (a: number, b: number) => (xy[b * 2]! - xy[a * 2]!) ** 2 + (xy[b * 2 + 1]! - xy[a * 2 + 1]!) ** 2;
  const flat = (t: number) => {
    const a = tris[t]!;
    const b = tris[t + 1]!;
    const c = tris[t + 2]!;
    if (a < 0) return false;
    const m = Math.max(d2(a, b), d2(b, c), d2(c, a));
    return Math.abs(area2(a, b, c)) <= 1e-12 * m;
  };
  let any = false;
  for (let t = 0; t < tris.length; t += 3) if (flat(t)) any = true;
  if (!any) return tris;
  tris = tris.slice();
  const dir = new Map<number, number>();
  const reg = (t: number) => {
    for (let e = 0; e < 3; e++) dir.set(tris[t + e]! * KEY + tris[t + ((e + 1) % 3)]!, t);
  };
  for (let t = 0; t < tris.length; t += 3) reg(t);
  // 나눌 때마다 삼각형이 하나 는다. 좌표가 터무니없으면(1E308 등 — 넓이·길이가 무한) 나눈 것이 다시 넓이 0으로 보여 끝없이 늘었다(57차 퍼징).
  // 넓이 0 삼각형은 드물어 실제 파일은 몇 개만 는다 — 처음의 두 배를 넘으면 그만둔다
  const limit = tris.length * 2 + 300;
  for (let pass = 0; pass < 3; pass++) {
    let changed = false;
    for (let t = 0; t < tris.length && tris.length < limit; t += 3) {
      if (!flat(t)) continue;
      // 가장 긴 모서리 a→b와 가운데 점 c
      let best = 0;
      let bl = -1;
      for (let e = 0; e < 3; e++) {
        const l = d2(tris[t + e]!, tris[t + ((e + 1) % 3)]!);
        if (l > bl) {
          bl = l;
          best = e;
        }
      }
      const a = tris[t + best]!;
      const b = tris[t + ((best + 1) % 3)]!;
      const c = tris[t + ((best + 2) % 3)]!;
      const n = dir.get(b * KEY + a);
      tris[t] = tris[t + 1] = tris[t + 2] = -1;
      changed = true;
      if (n === undefined || tris[n]! < 0) continue;
      const tri = [tris[n]!, tris[n + 1]!, tris[n + 2]!];
      const r = tri.indexOf(b);
      if (r < 0 || tri[(r + 1) % 3] !== a) continue;
      const d = tri[(r + 2) % 3]!;
      tris[n] = b;
      tris[n + 1] = c;
      tris[n + 2] = d;
      reg(n);
      tris.push(c, a, d);
      reg(tris.length - 3);
    }
    if (!changed) break;
  }
  return tris.filter((_, i) => tris[i - (i % 3)]! >= 0);
}

/**
 * earcut을 좌표를 돌려 가며 몇 번 시도해, 넓이 0 삼각형이 없고 넓이 합이 다각형 넓이와 맞는 결과를 고른다.
 * (축에 나란한 일직선 경계가 earcut의 수평 다리 광선과 겹치거나, 돌린 좌표의 반올림으로 일직선 점이 볼록 귀로 보이는 경우를 피한다)
 */
export function triangulateRobust(xy: number[], holeIdx: number[], nv: number, bridges = true): number[] {
  const rings: [number, number][] = [];
  const starts = [0, ...holeIdx, nv];
  for (let i = 0; i + 1 < starts.length; i++) rings.push([starts[i]!, starts[i + 1]!]);
  let best: number[] = [];
  let bestScore = Infinity;
  for (const [ang, simplify] of [
    [0, true],
    [0.3719, true],
    [1.1173, true],
    [2.0021, true],
    [0, false],
    [0.3719, false],
  ] as const) {
    let data = xy;
    if (ang) {
      const c = Math.cos(ang);
      const s = Math.sin(ang);
      data = new Array<number>(xy.length);
      for (let i = 0; i < xy.length; i += 2) {
        data[i] = xy[i]! * c - xy[i + 1]! * s;
        data[i + 1] = xy[i]! * s + xy[i + 1]! * c;
      }
    }
    let t = simplify ? earcutSimplified(data, holeIdx, nv) : cutEars(data, holeIdx);
    if (!t.length) continue;
    t = restoreRingVertices(t, rings, nv);
    t = fixFlatTriangles(t, xy);
    const dev = deviation(xy, holeIdx.length ? holeIdx : null, 2, t);
    const flats = countFlat(t, xy);
    const stray = strayBoundaryEdges(t, rings);
    const score = (flats + stray) * 1e3 + (Number.isFinite(dev) ? dev : 1e6);
    if (score < bestScore) {
      bestScore = score;
      best = t;
    }
    if (!flats && !stray && dev < 1e-9) break;
  }
  // 폭 0 다리(같은 두 점을 반대로 지나는 고리 변 짝)가 있는 고리는 earcut이 겹친 삼각형을 낸다 — 두 영역을 한 변으로 갔다 오며 이은 면,
  // 구멍이 바깥 고리에 변으로 닿은 면(이웃 모서리 끝점을 T자 메우기로 넣은 뒤에 생긴다 — 60차 표본 평면 면 47개).
  // 가장 나은 결과도 넓이가 맞지 않을 때만 다리를 떼어 낸 고리들로 따로 삼각화해 본다(맞던 면은 그대로)
  if (bridges && best.length && bestScore > 1e-9) {
    const alt = triangulateBridged(xy, rings);
    if (alt) return alt;
  }
  // 경계 선분을 다 쓰지 못했으면(경계가 스스로 엇갈려 earcut이 엇갈린 자리의 고리 점을 뺐다 — 곡선 모서리 둘이 현 높이 안에서
  // 나란히 가는 가는 띠 평면 등) 고리 점을 하나도 빼지 않는 귀 자르기로 다시 해 본다. 이웃 면은 그 점들을 쓰므로 빼면 틈이 된다
  if (best.length && strayBoundaryEdges(best, rings)) {
    const all = clipAll(xy, holeIdx, nv);
    if (all.length && strayBoundaryEdges(all, rings) === 0) return all;
  }
  return best;
}

/**
 * 폭 0 다리를 떼어 낸 고리들(점 번호 목록). 다리는 같은 두 점(좌표가 똑같은 것)을 반대 방향으로 지나는 고리 변 짝이다.
 * 한 고리 안의 다리는 고리를 둘로 나누고(나란히 붙은 두 변 — 갔다 바로 돌아오는 가시 — 이면 가시만 빠진다), 서로 다른 고리 사이의
 * 다리(구멍이 바깥 고리에 변으로 닿음)는 두 고리를 하나로 잇는다. 같은 자리의 두 점 가운데 하나만 남긴다. 다리 변이 없어도 한 고리가 같은 점을
 * 두 번 지나면(꼭짓점 하나로 맞닿은 두 영역) 그 점에서 둘로 나눈다. 다리도 맞닿음도 없으면 null
 */
export function splitBridges(xy: number[], rings: readonly (readonly [number, number])[]): number[][] | null {
  let rs: number[][] = rings.map(([a, b]) => {
    const r: number[] = [];
    for (let i = a; i < b; i++) r.push(i);
    return r;
  });
  const key = (i: number) => `${xy[i * 2]},${xy[i * 2 + 1]}`;
  let found = false;
  const limit = rs.reduce((s, r) => s + r.length, 0);
  for (let guard = 0; guard < limit; guard++) {
    const seen = new Map<string, [number, number]>();
    let hit: [number, number, number, number] | null = null;
    for (let r = 0; r < rs.length && !hit; r++) {
      const ring = rs[r]!;
      for (let k = 0; k < ring.length; k++) {
        const a = key(ring[k]!);
        const b = key(ring[(k + 1) % ring.length]!);
        if (a === b) continue;
        const back = seen.get(`${b}|${a}`);
        if (back) {
          hit = [back[0], back[1], r, k];
          break;
        }
        seen.set(`${a}|${b}`, [r, k]);
      }
    }
    if (!hit) {
      // 다리 변은 없는데 한 고리가 같은 점을 두 번 지나면(꼭짓점 하나로 맞닿은 두 영역 — 이웃 모서리 끝점을 T자 메우기로 넣으면
      // 거의 겹친 두 선이 그 점에서 만난다, 67차 표본 원기둥 면) 그 점에서 고리를 둘로 나눈다
      let pinch: [number, number, number] | null = null;
      for (let r = 0; r < rs.length && !pinch; r++) {
        const ring = rs[r]!;
        const first = new Map<string, number>();
        for (let k = 0; k < ring.length; k++) {
          const a = key(ring[k]!);
          const j = first.get(a);
          if (j === undefined) first.set(a, k);
          else if (k - j >= 3 && j + ring.length - k >= 3) {
            pinch = [r, j, k];
            break;
          }
        }
      }
      if (!pinch) break;
      found = true;
      const [r, j, k] = pinch;
      const R = rs[r]!;
      rs.splice(r, 1, R.slice(j, k), [...R.slice(k), ...R.slice(0, j)]);
      continue;
    }
    found = true;
    const [r1, k1, r2, k2] = hit;
    if (r1 === r2) {
      // 변 k1(R[k1]→R[k1+1])과 변 k2(R[k2]→R[k2+1]), k1 < k2: R[k2] ≅ R[k1+1], R[k2+1] ≅ R[k1]
      const R = rs[r1]!;
      const n = R.length;
      const A: number[] = [];
      for (let k = k1 + 1; k < k2; k++) A.push(R[k]!);
      const B: number[] = [];
      for (let k = k2 + 1; k < k1 + n; k++) B.push(R[k % n]!);
      rs.splice(r1, 1, ...[A, B].filter((x) => x.length >= 3));
    } else {
      // 고리 r1의 변 k1과 고리 r2의 변 k2: R1[k1] ≅ R2[k2+1], R1[k1+1] ≅ R2[k2] — R1[k1] 뒤에 R2를 R2[k2+2]부터 R2[k2−1]까지 끼운다
      const R1 = rs[r1]!;
      const R2 = rs[r2]!;
      const n2 = R2.length;
      const mid: number[] = [];
      for (let k = k2 + 2; k < k2 + n2; k++) mid.push(R2[k % n2]!);
      const merged = [...R1.slice(0, k1 + 1), ...mid, ...R1.slice(k1 + 1)];
      rs = rs.filter((_, i) => i !== r2);
      rs[rs.indexOf(R1)] = merged;
    }
  }
  return found ? rs : null;
}

/**
 * 다리를 떼어 낸 고리들로 삼각화: 바깥 고리(첫 고리)와 같은 쪽으로 도는 고리는 바깥, 반대로 도는 고리는 그것을 품은 가장 작은 바깥의 구멍으로
 * 묶어 따로 triangulateRobust(다리 없이)를 부른다. 묶음마다 넓이가 맞고 넓이 0 삼각형·남는 경계 선분이 없으며, 모두 합친 넓이가
 * 처음 다각형 넓이와 맞을 때만 돌려준다(아니면 null — 처음 결과를 쓴다). 시험이 함수 단위로 부른다(396차 — 큰 구멍 고리)
 */
export function triangulateBridged(xy: number[], rings: readonly (readonly [number, number])[]): number[] | null {
  const rs = splitBridges(xy, rings);
  if (!rs) return null;
  const areaOf = (r: readonly number[]) => {
    let a = 0;
    for (let k = 0, j = r.length - 1; k < r.length; j = k++) a += xy[r[j]! * 2]! * xy[r[k]! * 2 + 1]! - xy[r[k]! * 2]! * xy[r[j]! * 2 + 1]!;
    return a / 2;
  };
  const [s0, s1] = rings[0]!;
  const first: number[] = [];
  for (let i = s0; i < s1; i++) first.push(i);
  const sign = Math.sign(areaOf(first));
  if (!sign) return null;
  let span = 0;
  for (const r of rs) for (const i of r) span = Math.max(span, Math.abs(xy[i * 2]!), Math.abs(xy[i * 2 + 1]!));
  const tiny = 1e-12 * span * span;
  const outers: { ring: number[]; area: number; holes: number[][] }[] = [];
  const holes: number[][] = [];
  for (const r of rs) {
    const a = areaOf(r) * sign;
    if (a > tiny) outers.push({ ring: r, area: a, holes: [] });
    else if (a < -tiny) holes.push(r);
  }
  if (!outers.length) return null;
  outers.sort((p, q) => p.area - q.area);
  const inside = (u: number, v: number, r: readonly number[]) => {
    let c = false;
    for (let k = 0, j = r.length - 1; k < r.length; j = k++) {
      const au = xy[r[k]! * 2]!, av = xy[r[k]! * 2 + 1]!, bu = xy[r[j]! * 2]!, bv = xy[r[j]! * 2 + 1]!;
      if (av > v !== bv > v && u < ((bu - au) * (v - av)) / (bv - av) + au) c = !c;
    }
    return c;
  };
  for (const h of holes) {
    // 구멍 점을 가장 많이 품은 바깥(같으면 작은 것)
    let target = outers[outers.length - 1]!;
    let most = -1;
    for (const o of outers) {
      let n = 0;
      for (const i of h) if (inside(xy[i * 2]!, xy[i * 2 + 1]!, o.ring)) n++;
      if (n > most) {
        most = n;
        target = o;
      }
    }
    target.holes.push(h);
  }
  const out: number[] = [];
  for (const o of outers) {
    const ids = [...o.ring];
    const hIdx: number[] = [];
    for (const h of o.holes) {
      hIdx.push(ids.length);
      // 하나씩(396차) — 펼침 인자(push(...h))는 구멍 고리 점이 Safari 65,536 · V8 십만 남짓을 넘으면 호출 쌓기를 넘친다
      for (const i of h) ids.push(i);
    }
    const sub: number[] = [];
    for (const i of ids) sub.push(xy[i * 2]!, xy[i * 2 + 1]!);
    const t = triangulateRobust(sub, hIdx, ids.length, false);
    if (!t.length) return null;
    const subRings: [number, number][] = [];
    const st = [0, ...hIdx, ids.length];
    for (let k = 0; k + 1 < st.length; k++) subRings.push([st[k]!, st[k + 1]!]);
    if (countFlat(t, sub) || strayBoundaryEdges(t, subRings) || !(deviation(sub, hIdx.length ? hIdx : null, 2, t) < 1e-9)) return null;
    for (const i of t) out.push(ids[i]!);
  }
  const hi = rings.slice(1).map(([a]) => a);
  return deviation(xy, hi.length ? hi : null, 2, out) < 1e-9 ? out : null;
}

/**
 * 마지막 수단 삼각화: 고리 점을 하나도 빼지 않고 귀를 잘라 나간다(구멍은 가장 가까운 바깥 점과 다리로 잇는다).
 * 경계가 스스로 엇갈리는 다각형에서도 모든 경계 선분을 꼭 한 번씩 쓰는 삼각형 n − 2개를 낸다 — 엇갈린 자리의 삼각형은
 * 뒤집히거나 겹치지만(가는 띠라 넓이는 아주 작다) 이웃 면과 틈이 없다. 점이 많으면(4,000개 넘음) 빈 배열
 */
export function clipAll(xy: number[], holeIdx: number[], nv: number): number[] {
  if (nv < 3 || nv > 4000) return [];
  const starts = [0, ...holeIdx, nv];
  const rings: number[][] = [];
  for (let r = 0; r + 1 < starts.length; r++) {
    const ring: number[] = [];
    for (let i = starts[r]!; i < starts[r + 1]!; i++) ring.push(i);
    if (ring.length >= (r === 0 ? 3 : 1)) rings.push(ring);
    else if (r === 0) return [];
  }
  const X = (i: number) => xy[i * 2]!;
  const Y = (i: number) => xy[i * 2 + 1]!;
  const ringArea = (ring: number[]) => {
    let a = 0;
    for (let k = 0, j = ring.length - 1; k < ring.length; j = k++) a += X(ring[j]!) * Y(ring[k]!) - X(ring[k]!) * Y(ring[j]!);
    return a / 2;
  };
  let poly = rings[0]!;
  const sgn = ringArea(poly) >= 0 ? 1 : -1;
  // 구멍: 바깥과 반대로 돌게 하고, 바깥(과 이미 이은 구멍) 점 가운데 가장 가까운 점과 다리로 잇는다
  for (const hole of rings.slice(1)) {
    const h = ringArea(hole) * sgn > 0 ? hole.slice().reverse() : hole;
    let bi = 0;
    let bj = 0;
    let bd = Infinity;
    for (let i = 0; i < poly.length; i++)
      for (let j = 0; j < h.length; j++) {
        const d = (X(poly[i]!) - X(h[j]!)) ** 2 + (Y(poly[i]!) - Y(h[j]!)) ** 2;
        if (d < bd) {
          bd = d;
          bi = i;
          bj = j;
        }
      }
    const loop = [...h.slice(bj), ...h.slice(0, bj), h[bj]!];
    poly = [...poly.slice(0, bi + 1), ...loop, ...poly.slice(bi)];
  }
  const m = poly.length;
  const next = new Int32Array(m);
  const prev = new Int32Array(m);
  for (let k = 0; k < m; k++) {
    next[k] = (k + 1) % m;
    prev[k] = (k - 1 + m) % m;
  }
  const cross = (a: number, b: number, c: number) => (X(b) - X(a)) * (Y(c) - Y(a)) - (Y(b) - Y(a)) * (X(c) - X(a));
  const isEar = (k: number, left: number): boolean => {
    const a = poly[prev[k]!]!;
    const b = poly[k]!;
    const c = poly[next[k]!]!;
    if (cross(a, b, c) * sgn <= 0) return false;
    // 남은 다른 점이 삼각형 안(경계 포함)에 있으면 귀가 아니다(같은 점 — 다리 양 끝 — 은 빼고)
    for (let q = next[next[k]!]!, n = 0; n < left - 3; q = next[q]!, n++) {
      const p = poly[q]!;
      if (p === a || p === b || p === c) continue;
      if (cross(a, b, p) * sgn >= 0 && cross(b, c, p) * sgn >= 0 && cross(c, a, p) * sgn >= 0) return false;
    }
    return true;
  };
  const out: number[] = [];
  let left = m;
  let cur = 0;
  while (left > 3) {
    let ear = -1;
    for (let k = cur, n = 0; n < left; k = next[k]!, n++)
      if (isEar(k, left)) {
        ear = k;
        break;
      }
    if (ear < 0) {
      // 참 귀가 없다(엇갈린 경계): 볼록한 자리 가운데 넓이가 가장 작은 것, 그것도 없으면 넓이가 가장 작은 자리를 자른다
      let convex = Infinity;
      let any = Infinity;
      let anyEar = cur;
      for (let k = cur, n = 0; n < left; k = next[k]!, n++) {
        const c = cross(poly[prev[k]!]!, poly[k]!, poly[next[k]!]!) * sgn;
        if (c > 0 && c < convex) {
          convex = c;
          ear = k;
        }
        if (Math.abs(c) < any) {
          any = Math.abs(c);
          anyEar = k;
        }
      }
      if (ear < 0) ear = anyEar;
    }
    out.push(poly[prev[ear]!]!, poly[ear]!, poly[next[ear]!]!);
    next[prev[ear]!] = next[ear]!;
    prev[next[ear]!] = prev[ear]!;
    cur = prev[ear]!;
    left--;
  }
  out.push(poly[prev[cur]!]!, poly[cur]!, poly[next[cur]!]!);
  return out;
}

/** 삼각형 하나만 쓰는 모서리 가운데 고리의 이웃 점 쌍이 아닌 것(T자 이음·겹침) */
function strayBoundaryEdges(tris: number[], rings: [number, number][]): number {
  const edges = new EdgeHash(Math.ceil(tris.length / 2) + 1);
  // 모서리마다 쓴 삼각형의 수. 모서리는 많아야 삼각형 수의 세 배다
  const cnt = new Uint32Array(tris.length);
  for (let t = 0; t < tris.length; t += 3) for (let e = 0; e < 3; e++) cnt[edges.add(tris[t + e]!, tris[t + ((e + 1) % 3)]!)]!++;
  let n = 0;
  for (let i = 0; i < edges.size; i++) if (cnt[i] === 1 || cnt[i]! > 2) n++;
  // 하나만 쓰는 모서리 가운데 고리의 변은 경계다
  for (const [s0, s1] of rings)
    for (let i = s0; i < s1; i++) {
      const k = edges.find(i, i + 1 < s1 ? i + 1 : s0);
      if (k >= 0 && cnt[k] === 1) {
        cnt[k] = 2;
        n--;
      }
    }
  return n;
}

function countFlat(tris: number[], xy: number[]): number {
  let n = 0;
  for (let t = 0; t < tris.length; t += 3) {
    const a = tris[t]!;
    const b = tris[t + 1]!;
    const c = tris[t + 2]!;
    const ux = xy[b * 2]! - xy[a * 2]!;
    const uy = xy[b * 2 + 1]! - xy[a * 2 + 1]!;
    const vx = xy[c * 2]! - xy[a * 2]!;
    const vy = xy[c * 2 + 1]! - xy[a * 2 + 1]!;
    const m = Math.max(ux * ux + uy * uy, vx * vx + vy * vy, (vx - ux) ** 2 + (vy - uy) ** 2);
    if (Math.abs(ux * vy - uy * vx) <= 1e-12 * m) n++;
  }
  return n;
}

/**
 * 고리마다 일직선 위 점(앞뒤와 같은 방향으로 이어지는 점)을 빼고 earcut에 넘긴다.
 * earcut은 일직선 점이 많으면 넓이 0 삼각형이나 겹친 다리를 만들 수 있어서, 뺀 점은 뒤에 restoreRingVertices가 부채꼴로 되살린다.
 */
export function earcutSimplified(xy: number[], holeIdx: number[], nv: number): number[] {
  const starts = [0, ...holeIdx, nv];
  const keep: number[] = [];
  const holes: number[] = [];
  for (let r = 0; r + 1 < starts.length; r++) {
    const s0 = starts[r]!;
    const s1 = starts[r + 1]!;
    const n = s1 - s0;
    const ring: number[] = [];
    // 일직선 판정 거리: 고리 크기의 1e-8(매개변수 되짚기 반올림 흔들림은 넘는다)
    let xmin = Infinity;
    let xmax = -Infinity;
    let ymin = Infinity;
    let ymax = -Infinity;
    for (let k = s0; k < s1; k++) {
      xmin = Math.min(xmin, xy[k * 2]!);
      xmax = Math.max(xmax, xy[k * 2]!);
      ymin = Math.min(ymin, xy[k * 2 + 1]!);
      ymax = Math.max(ymax, xy[k * 2 + 1]!);
    }
    const lineTol = 1e-8 * Math.hypot(xmax - xmin, ymax - ymin);
    for (let k = 0; k < n; k++) {
      const i = s0 + k;
      const prev = ring.length ? ring[ring.length - 1]! : s0 + ((k - 1 + n) % n);
      const next = s0 + ((k + 1) % n);
      const ax = xy[i * 2]! - xy[prev * 2]!;
      const ay = xy[i * 2 + 1]! - xy[prev * 2 + 1]!;
      const bx = xy[next * 2]! - xy[i * 2]!;
      const by = xy[next * 2 + 1]! - xy[i * 2 + 1]!;
      const cr = ax * by - ay * bx;
      const la = Math.hypot(ax, ay);
      const lb = Math.hypot(bx, by);
      // 앞 점→다음 점 직선에서 이 점까지 거리
      const cx = ax + bx;
      const cy = ay + by;
      const lc = Math.hypot(cx, cy);
      const off = lc > 0 ? Math.abs(ax * cy - ay * cx) / lc : la;
      if (la > 0 && lb > 0 && (off <= lineTol || Math.abs(cr) <= 1e-10 * la * lb) && ax * bx + ay * by > 0) continue;
      ring.push(i);
    }
    if (ring.length < 3) {
      if (r === 0) return [];
      continue;
    }
    if (r > 0) holes.push(keep.length);
    // 펼침 인자(push(...ring))는 고리 점이 십만 개쯤을 넘으면 호출 스택을 넘친다(57차 퍼징 — 아주 긴 경계)
    for (const i of ring) keep.push(i);
  }
  const data: number[] = [];
  for (const i of keep) data.push(xy[i * 2]!, xy[i * 2 + 1]!);
  const t = cutEars(data, holes);
  return t.map((k) => keep[k]!);
}

/**
 * 삼각형에 쓰이지 않은 고리 점(earcut이 일직선이라 걸러 낸 점)을 그 점을 지나는 경계 모서리의 삼각형을 쪼개 다시 넣는다.
 */
function restoreRingVertices(tris: number[], rings: [number, number][], nv: number): number[] {
  const used = new Uint8Array(nv);
  for (const i of tris) used[i] = 1;
  let missing = false;
  for (const [a, b] of rings) for (let i = a; i < b; i++) if (!used[i]) missing = true;
  if (!missing) return tris;
  const dir = new Map<number, number>();
  for (let t = 0; t < tris.length; t += 3)
    for (let e = 0; e < 3; e++) dir.set(tris[t + e]! * KEY + tris[t + ((e + 1) % 3)]!, t);
  const out = tris.slice();
  // 쪼갠 삼각형의 모서리를 다시 적어 둔다(한 삼각형에 빠진 점 무리가 둘 이상일 때)
  const reg = (t: number) => {
    for (let e = 0; e < 3; e++) dir.set(out[t + e]! * KEY + out[t + ((e + 1) % 3)]!, t);
  };
  for (const [s0, s1] of rings) {
    const n = s1 - s0;
    let first = -1;
    for (let i = 0; i < n; i++) if (used[s0 + i]) {
      first = i;
      break;
    }
    if (first < 0) continue;
    for (let k = 0; k < n; ) {
      const ia = s0 + ((first + k) % n);
      let j = 1;
      const run: number[] = [];
      while (j < n && !used[s0 + ((first + k + j) % n)]) {
        run.push(s0 + ((first + k + j) % n));
        j++;
      }
      const ib = s0 + ((first + k + j) % n);
      k += j;
      if (!run.length) continue;
      let t = dir.get(ia * KEY + ib);
      let fwd = true;
      if (t === undefined) {
        t = dir.get(ib * KEY + ia);
        fwd = false;
      }
      if (t === undefined) continue;
      // 삼각형을 (x, y, c) — x→y가 그 모서리 — 로 돌려 세운다
      const tri = [out[t]!, out[t + 1]!, out[t + 2]!];
      const x = fwd ? ia : ib;
      const r = tri.indexOf(x);
      const c = tri[(r + 2) % 3]!;
      const chain = fwd ? [ia, ...run, ib] : [ib, ...run.slice().reverse(), ia];
      out[t] = chain[0]!;
      out[t + 1] = chain[1]!;
      out[t + 2] = c;
      reg(t);
      for (let q = 1; q + 1 < chain.length; q++) {
        out.push(chain[q]!, chain[q + 1]!, c);
        reg(out.length - 3);
      }
      for (const v of run) used[v] = 1;
    }
  }
  return out;
}

/**
 * 면의 비등방 배율 [u배율, v배율]: 매개변수 1 걸음이 허용 오차(현 높이·각) 안에서 갈 수 있는 거리의 몇 배인지.
 * 법선이 도는 빠르기(유한 차분)로 방향별 곡률을 재고, 곧은 방향은 면의 3D 크기로 나눈다.
 * 이 공간에서 Delaunay 다듬기를 하면 원기둥은 길쭉한 삼각형, 구는 고른 삼각형이 된다.
 */
export function faceMetric(s: Surface, polys: Polygon[], tol: Tol): [number, number] {
  let umin = Infinity;
  let umax = -Infinity;
  let vmin = Infinity;
  let vmax = -Infinity;
  const lo: V3 = [Infinity, Infinity, Infinity];
  const hi: V3 = [-Infinity, -Infinity, -Infinity];
  for (const pg of polys)
    for (const q of pg.outer) {
      umin = Math.min(umin, q.u);
      umax = Math.max(umax, q.u);
      vmin = Math.min(vmin, q.v);
      vmax = Math.max(vmax, q.v);
      for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k]!, q.p[k]!);
        hi[k] = Math.max(hi[k]!, q.p[k]!);
      }
    }
  const diag = Math.max(dist(lo, hi), tol.chord);
  const hu = Math.max((umax - umin) * 1e-4, 1e-9);
  const hv = Math.max((vmax - vmin) * 1e-4, 1e-9);
  // 428차: 표본의 법선 차분(±h)이 곡면의 꺾임 선(foldsU·foldsV)을 걸치면 꺾임의 법선 뜀을 곡률로 읽어 그 방향 배율이 터졌다 — 꺾은선을 돌린
  // 곡면(v 0~2, 꺾임 1)은 가운데 표본이 꺾임 위라 길쭉함 상한 1:50의 가는 가로 삼각형(Schwarz 등롱 꼴)으로 넓이 +5.2%. 걸치는 표본은 꺾임에서 2h 비켜 잰다
  const offFold = (t: number, folds: readonly number[], h: number): number => {
    for (const k of folds) if (Math.abs(t - k) <= h) return t < k ? k - 2 * h : k + 2 * h;
    return t;
  };
  let rateU = 0; // 매개변수당 법선 회전(라디안)
  let rateV = 0;
  let lenU = 0; // 매개변수당 3D 길이
  let lenV = 0;
  let cnt = 0;
  const N = 5;
  for (let i = 0; i < N; i++)
    for (let j = 0; j < N; j++) {
      const u = offFold(umin + ((umax - umin) * (i + 0.5)) / N, s.foldsU, hu);
      const v = offFold(vmin + ((vmax - vmin) * (j + 0.5)) / N, s.foldsV, hv);
      const [, du, dv] = s.derivs(u, v);
      const a = len(du);
      const b = len(dv);
      if (!(a > 1e-12 * diag) || !(b > 1e-12 * diag)) continue;
      const ru = angleBetween(s.normal(u - hu, v), s.normal(u + hu, v)) / (2 * hu);
      const rv = angleBetween(s.normal(u, v - hv), s.normal(u, v + hv)) / (2 * hv);
      rateU = Math.max(rateU, ru);
      rateV = Math.max(rateV, rv);
      lenU += a;
      lenV += b;
      cnt++;
    }
  if (!cnt) return [1, 1];
  lenU /= cnt;
  lenV /= cnt;
  // 방향별 허용 걸음(매개변수)
  const stepOf = (rate: number, l: number): number => {
    if (!(rate > 1e-9 * (l / diag))) return Infinity;
    const rho = l / rate; // 곡률 반지름
    let ang = tol.angle;
    if (rho > tol.chord) ang = Math.min(ang, 2 * Math.acos(1 - tol.chord / rho));
    return ang / rate;
  };
  const stU = stepOf(rateU, lenU);
  const stV = stepOf(rateV, lenV);
  const ku = Number.isFinite(stU) ? 1 / stU : lenU / diag;
  const kv = Number.isFinite(stV) ? 1 / stV : lenV / diag;
  // 한쪽만 굽었으면 곧은 쪽도 너무 작아지지 않게(길쭉함 제한 1:50). 519차: 3D 걸음 길이로 견준다(배율 ÷ 매개변수당 3D 길이) — 전에는 배율을 그대로 견줘
  // u가 라디안 · v가 길이인 곡면(원뿔 · 원기둥 · 돌출)은 수가 큰 파일(마이크로미터 · 1,000배 큰 mm)에서 3D로 길쭉해져 잘게 나뉘고 접혔다(원뿔 면 671 → 17,735)
  const mx = Math.max(ku / lenU, kv / lenV);
  return [Math.max(ku, (mx / 50) * lenU), Math.max(kv, (mx / 50) * lenV)];
}

function angleBetween(a: V3, b: V3): number {
  const c = dot(a, b);
  const x = len(cross(a, b));
  return Math.atan2(x, c);
}

function emit(vs: Verts, tris: number[], sameSense: boolean, out: MeshOut, uvOut?: number[]): number {
  const { positions, normals, indices } = out;
  const { p, nrm } = vs;
  const sign = sameSense ? 1 : -1;
  const used = new Int32Array(vs.n).fill(-1);
  let count = 0;
  let next = positions.length / 3;
  const push = (i: number, x: number, y: number, z: number): number => {
    positions.push(p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!);
    normals.push(x * sign, y * sign, z * sign);
    uvOut?.push(vs.u[i]!, vs.v[i]!);
    return next++;
  };
  const same = (a: number, b: number): boolean => p[a * 3] === p[b * 3] && p[a * 3 + 1] === p[b * 3 + 1] && p[a * 3 + 2] === p[b * 3 + 2];
  /** 꺾임 선 위 정점은 쪽마다 따로 낸다(법선이 다르다 — 하나로 내면 꺾인 모서리 한쪽이 번진 듯 칠해진다): 정점 → [법선, 번호] */
  const sides = new Map<number, [V3, number][]>();
  const side = (i: number, a: number, b: number, c: number): number => {
    const m = vs.toward(i, (vs.u[a]! + vs.u[b]! + vs.u[c]!) / 3, (vs.v[a]! + vs.v[b]! + vs.v[c]!) / 3);
    const list = sides.get(i) ?? [];
    if (!list.length) sides.set(i, list);
    let hit = list.find(([n]) => dot(n, m) > 0.9999);
    if (!hit) {
      const n = dot(vs.N(i), m) > 0.9999 ? vs.N(i) : m;
      list.push((hit = [n, push(i, n[0], n[1], n[2])]));
    }
    return hit[1];
  };
  const put = (i: number, a: number, b: number, c: number): void => {
    if (vs.onFold(i)) {
      indices.push(side(i, a, b, c));
      return;
    }
    if (used[i]! < 0) used[i] = push(i, nrm[i * 3]!, nrm[i * 3 + 1]!, nrm[i * 3 + 2]!);
    indices.push(used[i]!);
  };
  for (let t = 0; t < tris.length; t += 3) {
    const a = tris[t]!;
    const b = tris[t + 1]!;
    const c = tris[t + 2]!;
    // 3D에서 넓이 없는 삼각형(극선 위)은 버린다
    if (same(a, b) || same(b, c) || same(c, a)) continue;
    put(a, a, b, c);
    put(sameSense ? b : c, a, b, c);
    put(sameSense ? c : b, a, b, c);
    count++;
  }
  return count;
}

function samePt(a: V3, b: V3): boolean {
  return a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
}

/** 평면 다각형(구멍 포함)을 뉴얼 법선 평면에 투영해 삼각화(FACE·POLY_LOOP, 곡면을 모를 때) */
export function tessellatePlanarLoops(loops: V3[][], normalHint: V3 | null, out: MeshOut): number {
  const rings = loops.filter((l) => l.length >= 3);
  if (!rings.length) return 0;
  // 뉴얼 법선(가장 큰 고리)
  let n: V3 = [0, 0, 0];
  let best = -1;
  for (const r of rings) {
    const m = newell(r);
    const l = len(m);
    if (l > best) {
      best = l;
      n = m;
    }
  }
  if (normalHint && len(normalHint) > 0) {
    if (best <= 0) n = normalHint;
    else if (dot(n, normalHint) < 0) n = scale(n, -1);
  }
  if (len(n) === 0) return 0;
  n = normalize(n);
  const ax: V3 = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  const x = normalize(sub(ax, scale(n, dot(ax, n))));
  const y = cross(n, x);
  // 가장 큰 고리를 바깥으로
  const areas = rings.map((r) => {
    const m = newell(r);
    return dot(m, n) / 2;
  });
  let oi = 0;
  for (let i = 1; i < rings.length; i++) if (Math.abs(areas[i]!) > Math.abs(areas[oi]!)) oi = i;
  const order = [oi, ...rings.map((_, i) => i).filter((i) => i !== oi)];
  const xy: number[] = [];
  const pts: V3[] = [];
  const holes: number[] = [];
  for (const i of order) {
    if (i !== oi) holes.push(pts.length);
    for (const p of rings[i]!) {
      xy.push(dot(p, x), dot(p, y));
      pts.push(p);
    }
  }
  const tris = cutEars(xy, holes);
  const base = out.positions.length / 3;
  for (const p of pts) {
    out.positions.push(p[0], p[1], p[2]);
    out.normals.push(n[0], n[1], n[2]);
  }
  let c = 0;
  for (let t = 0; t < tris.length; t += 3) {
    const a = tris[t]!;
    let b = tris[t + 1]!;
    let cc = tris[t + 2]!;
    const ar = (xy[b * 2]! - xy[a * 2]!) * (xy[cc * 2 + 1]! - xy[a * 2 + 1]!) - (xy[cc * 2]! - xy[a * 2]!) * (xy[b * 2 + 1]! - xy[a * 2 + 1]!);
    if (ar < 0) [b, cc] = [cc, b];
    out.indices.push(base + a, base + b, base + cc);
    c++;
  }
  return c;
}

export function newell(r: V3[]): V3 {
  const n: V3 = [0, 0, 0];
  for (let i = 0; i < r.length; i++) {
    const a = r[i]!;
    const b = r[(i + 1) % r.length]!;
    n[0] += (a[1] - b[1]) * (a[2] + b[2]);
    n[1] += (a[2] - b[2]) * (a[0] + b[0]);
    n[2] += (a[0] - b[0]) * (a[1] + b[1]);
  }
  return n;
}
