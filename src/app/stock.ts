/**
 * 소재의 꼴과 크기(592차 — 순수, DOM 없음. 검사 워커 check.worker.ts가 화면 밖에서 돌린다): 닫힌 입체 하나를 깎거나 자를 때 들 소재가 판 · 둥근 봉 · 관 · 각재 · 형재 · 덩어리 가운데 무엇인지와
 * 그 크기를 부품의 면에 맞춰 잰다. 판금과, 두께가 한결같은 판의 윤곽은 sheetmetal.ts의 답에서 셈한다(quote.ts).
 *
 * - 크기는 놓인 자리가 아니라 부품의 면과 축에서 잰다: 네모는 넓은 평면마다 그 법선을 한 방향으로 놓고, 그 방향에서 본 볼록 껍질에 닿는 가장 작은 네모. 둥근 것은 원기둥 · 원뿔의 축에서
 *   가장 먼 자리. 끝은 화면 꺾은선이 아니라 면과 모서리의 식에서 읽는다
 * - 차례: 한 축에 둥근 면과 그에 수직인 평면이 겉넓이의 반을 넘으면 둥근 봉과 네모 가운데 부피가 작은 쪽. 둥근 것의 안지름이 바깥지름의 반 이상이면 관. 넓은 쪽이 평평하고 얇으면(두께가 너비의
 *   ¼까지) 판. 가장 긴 쪽으로 단면이 그대로 이어지면 단면이 네모일 때 각재, 아니면 형재(앵글 · 찬넬 · 각관 — 끝에서 뚫은 둥근 구멍은 메워서 본다). 어느 것도 아니면 덩어리와 그 까닭
 * - 593차: 회전면 · 스플라인처럼 식을 모르는 면도 어느 축의 둘레로 도는 것이면 그 축의 둥근 면으로 친다(면의 삼각형이 모두 그 축의 자오선 쪽을 본다). 반지름과 길이는 이음선 곡선에서 재고, 곡선보다
 *   멀리 나간 꼭짓점이 있을 때만 어림이다. 끝을 비스듬히 자른 형재와 각재는 옆면들이 나란한 방향을 따로 찾아, 한 평면으로 자른 끝을 그 방향으로 비춘 것을 단면으로 본다. 길이는 가장 긴 데다
 * - least는 더 작은 같은 꼴의 소재에 들어가지 않는 것이 확인된 것이다. 네모는 부품이 그 여덟 귀에 닿을 때, 둥근 것은 가장 굵은 온 원과 두 끝의 온 원만으로도 어느 쪽으로 기울이든
 *   (지름)² × 길이가 줄지 않을 때(upright). 그 밖은 「면에 맞춘 크기」라고 적는다
 * 일의 양: 방향의 수(32까지) × 꼭짓점의 수. 꼭짓점이 많으면 방향은 껍데기의 점들에서 고르고, 크기는 모두에서 잰다
 */
import { bsplineEval, type CurveEval, edgeCurve, ellipseEval } from '../edgecurve';
import { shapeKind } from '../facekind';
import type { StepEdgeTable } from '../scene';
import type { HoleResult } from './holes';
import type { P2 } from './outline';
import { Boxes } from './project';
import type { SheetResult, SheetShape } from './sheetmetal';

export type StockForm = 'sheet' | 'plate' | 'round' | 'tube' | 'bar' | 'shape' | 'block';
/** 덩어리로 본 까닭: full 여덟 귀까지 찬 네모, thick 두께가 한결같지만 판으로 보기에는 두꺼움(quote.ts가 가른다), free 자유 곡면이 많음(주물 · 성형품), mixed 그 밖 */
export type StockWhy = 'full' | 'thick' | 'free' | 'mixed';
export interface Stock {
  form: Exclude<StockForm, 'sheet'>;
  /** 둥근 봉 [지름, 길이] · 관 [바깥지름, 안지름, 길이] · 그 밖 [얇은 쪽, 넓은 쪽, 가장 긴 쪽] */
  size: number[];
  /** 형재의 단면 넓이 */
  section?: number;
  least: boolean;
  /** 자유 곡면이 끝에 닿아 화면 꺾은선에서 잰 크기 */
  rough: boolean;
  why?: StockWhy;
  /** 비스듬히 자른 끝이 있으면 두 끝의 각(도 — 직각으로 자른 것이 0). 한 평면으로 자른 것이 아닌 끝은 null */
  ends?: [number | null, number | null];
  /** 굽힌 관 · 봉이면 굽힘의 수(603차 — tubes.ts bentStock). 길이는 펴서 자를 길이다 */
  bent?: number;
}
export type StockShape = SheetShape & {
  /** 면마다의 넓이(면 표 — 못 구한 것은 NaN) */
  areas?: Float64Array;
};
/** 형상 하나의 답 */
export interface StockAnswer {
  sheet: SheetResult;
  stock: Stock | null;
  holes: HoleResult;
}
/** 검사 워커 메시지: 서로 다른 형상들 → 보낸 차례대로의 답 */
export type StockRequest = { id: number; type: 'stocks'; shapes: StockShape[] };
export type StockResponse = { id: number; type: 'progress'; done: number; total: number } | { id: number; type: 'stocks'; list: StockAnswer[] } | { id: number; type: 'error'; message: string };

type V3 = [number, number, number];
const dot = (a: ArrayLike<number>, b: ArrayLike<number>): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const sub = (a: ArrayLike<number>, b: ArrayLike<number>): V3 => [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!];
const len = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
const unit = (a: V3): V3 => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const flip = (a: V3): V3 => [0 - a[0], 0 - a[1], 0 - a[2]];
const square = (a: V3): [V3, V3] => {
  const u = unit(Math.abs(a[0]) < 0.6 ? cross(a, [1, 0, 0]) : cross(a, [0, 1, 0]));
  return [u, cross(a, u)];
};
const TURN = 2 * Math.PI;
const wrap = (v: number): number => v - TURN * Math.round(v / TURN);
/** 같은 방향으로 볼 각(라디안) — 방향을 소수 셋째 자리로 적은 파일까지 */
const SAME = 2e-3;
/** 네모난 단면이 길이 쪽으로 이만큼(넓은 쪽의 배수) 길면 각재다. 꼭 두 배인 것이 놓인 자리의 반올림에 따라 갈리지 않게: 곧게 자른 것은 각재로, 비스듬히 자른 것(직각이등변 거싯)은 아닌 것으로(625차) */
const LONG = [2 - 1e-6, 2 + 1e-6] as const;
/** 파일 좌표의 반올림(mm) */
const ROUNDING = 2e-3;
/** 얇은 것(판): 두께의 네 배가 너비를 넘지 않는다 */
export const thin = (t: number, wide: number): boolean => 4 * t <= wide * (1 + 1e-9);
const FREE = new Set(['revolution', 'bspline', 'offset', 'unknown']);

/** 점들의 볼록 껍질(반시계) */
export function hullOf(pts: P2[]): P2[] {
  const s = pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list: readonly P2[]): P2[] => {
    const out: P2[] = [];
    for (const p of list) {
      while (out.length > 1) {
        const [a, b] = [out[out.length - 2]!, out[out.length - 1]!];
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break;
        out.pop();
      }
      out.push(p);
    }
    out.pop();
    return out;
  };
  return [...half(s), ...half(s.slice().reverse())];
}
/** 껍질의 변마다 그 변을 가로로 눕힌 네모: [각(0 이상 π/2 미만), 넓이] */
export function turnsOf(hull: readonly P2[]): [number, number][] {
  const seen = new Set<number>();
  return hull.flatMap((a, i): [number, number][] => {
    const b = hull[(i + 1) % hull.length]!;
    const q = Math.PI / 2;
    const at = ((Math.atan2(b[1] - a[1], b[0] - a[0]) % q) + q) % q;
    const key = Math.round(at * 1e7);
    if (seen.has(key)) return [];
    seen.add(key);
    const [c, s] = [Math.cos(at), Math.sin(at)];
    let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const p of hull) {
      const [x, y] = [c * p[0] + s * p[1], c * p[1] - s * p[0]];
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    return [[at, (x1 - x0) * (y1 - y0)]];
  });
}

/**
 * 반지름 R의 온 원과, 거리 l만큼 떨어진 두 끝의 온 원(반지름의 합 ends)을 품은 것이 기울이면 더 작은 둥근 봉에 들어갈 수 없는지. 각 t로 기울이면 길이는 l cos t + ends sin t와 2R sin t,
 * 지름은 l sin t + ends cos t와 2R보다 작을 수 없다
 */
export function upright(R: number, l: number, ends: number): boolean {
  for (let k = 1; k <= 900; k++) {
    const t = (k * Math.PI) / 1800;
    if (Math.max(R, (l * Math.sin(t) + ends * Math.cos(t)) / 2) ** 2 * Math.max(l * Math.cos(t) + ends * Math.sin(t), 2 * R * Math.sin(t)) < R * R * l * (1 - 1e-9)) return false;
  }
  return true;
}

/** 구간 [a, b]에서 f가 가장 큰 자리(하나뿐인 봉우리) */
function peak(f: (t: number) => number, a: number, b: number): number {
  let [lo, hi] = [a, b];
  for (let i = 0; i < 50; i++) {
    const w = 0.382 * (hi - lo);
    if (f(lo + w) > f(hi - w)) hi -= w;
    else lo += w;
  }
  return Math.max(f((lo + hi) / 2), f(a), f(b));
}

interface Curve {
  ev: CurveEval;
  /** 나눈 자리의 매개변수와 점, 이웃한 두 점 사이의 가장 먼 거리 */
  ts: number[];
  at: V3[];
  gap: number;
  /** 원과 타원: 중심과 두 반지름 */
  round?: { o: V3; X: V3; Y: V3 };
}

/** 원의 둘레(원이 아니면 0) */
const rimOf = (c: Curve): number => (c.round ? len(c.round.X) * Math.abs(c.ts[c.ts.length - 1]! - c.ts[0]!) : 0);

export function readStock(s: StockShape): Stock | null {
  const { positions: P, indices: I, triStart, params: fp, edges: E, segStart: S } = s;
  const nf = s.kinds.length;
  const nv = P.length / 3;
  const kinds = Array.from({ length: nf }, (_, f) => shapeKind(s, f, s.faceNames));
  const v3 = (a: ArrayLike<number>, i: number): V3 => [a[i]!, a[i + 1]!, a[i + 2]!];
  const at = (t: number): number => (I ? I[t]! : t) * 3;
  const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let i = 0; i < nv * 3; i++) {
    const [v, k] = [P[i]!, i % 3];
    if (v < box[k]!) box[k] = v;
    if (v > box[k + 3]!) box[k + 3] = v;
  }
  const size = Math.hypot(box[3]! - box[0]!, box[4]! - box[1]!, box[5]! - box[2]!);
  if (!nf || !(size > 0 && size < Infinity)) return null;
  const near = Math.max(ROUNDING * s.mm, size * 1e-6);

  // ── 면: 방향 · 자리 · 넓이 ──
  const axis = (f: number): V3 => unit(v3(fp, f * 8 + 2));
  const base = (f: number): V3 => v3(fp, f * 8 + 5);
  const area = Float64Array.from({ length: nf }, (_, f) => {
    if (s.areas && s.areas[f]! > 0) return s.areas[f]!;
    let n = 0;
    for (let t = triStart[f]! * 3; t < triStart[f + 1]! * 3; t += 3) n += len(cross(sub(v3(P, at(t + 1)), v3(P, at(t))), sub(v3(P, at(t + 2)), v3(P, at(t))))) / 2;
    return n;
  });
  const total = area.reduce((n, v) => n + v, 0);
  const share = (is: (f: number) => boolean): number => area.reduce((n, v, f) => n + (is(f) ? v : 0), 0);
  const faces = Array.from({ length: nf }, (_, f) => f);
  /** 나란한 방향끼리 묶어 넓은 차례로 */
  const ways = (list: readonly number[]): V3[] => {
    const out: { a: V3; n: number }[] = [];
    for (const f of list.slice().sort((p, q) => area[q]! - area[p]!)) {
      const a = axis(f);
      const had = out.find((x) => len(cross(x.a, a)) < SAME);
      if (had) had.n += area[f]!;
      else if (out.length < 64) out.push({ a, n: area[f]! });
    }
    return out.sort((p, q) => q.n - p.n).map((x) => x.a);
  };
  const planes = faces.filter((f) => kinds[f] === 'plane' && area[f]! > 0);
  const flats = ways(planes);

  // ── 모서리의 식 ──
  const table = { segStart: S, kinds: s.edgeKinds, params: s.edgeParams, curveStart: s.curveStart, curves: s.curves } as unknown as StepEdgeTable;
  const curves: Curve[] = [];
  /** 곧은 모서리의 끝점들(파일의 값) */
  const tips: V3[] = [];
  /** 모서리 꺾은선이 참 곡선에서 벗어난 만큼 */
  let sag = 0;
  for (let e = 0; e < s.edgeKinds.length; e++) {
    if (s.edgeNames[s.edgeKinds[e]!] === 'line') tips.push(v3(s.edgeParams, e * 8), v3(s.edgeParams, e * 8 + 5));
    const c = edgeCurve(table, e, s.edgeNames);
    if (!c) continue;
    const parts = Math.max(1, S[e + 1]! - S[e]!);
    let ev: CurveEval | null = null;
    let [ta, tb] = [0, TURN];
    let n = 8;
    if (c.kind === 'bspline') {
      [ev, ta, tb] = [bsplineEval(c), c.ta, c.tb];
      n = Math.min(512, 8 * Math.max(parts, c.knots.length - 2 * c.degree));
    } else {
      const x = c.x ?? cross(c.normal, Math.abs(unit(c.normal)[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0]);
      const [a, b] = c.kind === 'circle' ? [c.r, c.r] : [c.a, c.b];
      ev = ellipseEval({ center: c.center, normal: c.normal, x, a, b })?.ev ?? null;
      // 끝을 모르는 원호는 꺾은선의 점들로 족하다
      if (c.ta !== undefined && c.tb !== undefined) [ta, tb] = [c.ta, c.tb];
      else if ([0, 1, 2].some((k) => E[S[e]! * 6 + k] !== E[(S[e + 1]! - 1) * 6 + 3 + k])) continue;
      if (c.kind === 'circle' || !ev) sag = Math.max(sag, Math.max(a, b) * (1 - Math.cos(Math.min(Math.PI / 2, Math.abs(tb - ta) / parts / 2))));
      else {
        // 타원은 굽은 데를 더 잘게 나눈다: 토막마다 가운데가 곡선에서 떨어진 만큼
        const [X, Y] = [sub(ev(0)[0], c.center), sub(ev(Math.PI / 2)[0], c.center)];
        const turn = (i: number): number => {
          const p = sub(v3(E, i), c.center);
          return Math.atan2(dot(p, Y) / dot(Y, Y), dot(p, X) / dot(X, X));
        };
        for (let k = S[e]! * 6; k < S[e + 1]! * 6; k += 6) {
          const t = turn(k);
          const [p, q, m] = [v3(E, k), v3(E, k + 3), ev(t + wrap(turn(k + 3) - t) / 2)[0]];
          sag = Math.max(sag, len(sub(m, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2])));
        }
      }
      n = Math.max(4, Math.ceil(Math.abs(tb - ta) / (Math.PI / 8)));
    }
    if (!ev) continue;
    const ts = Array.from({ length: n + 1 }, (_, k) => ta + ((tb - ta) * k) / n);
    const pts = ts.map((t) => ev(t)[0]);
    // 꺾은선 한 토막에 든 나눔 m개의 길이 × 꺾인 각 ÷ 8
    if (c.kind === 'bspline')
      for (let k = 1; k < n; k++) {
        const [p, q] = [sub(pts[k]!, pts[k - 1]!), sub(pts[k + 1]!, pts[k]!)];
        const bent = Math.asin(Math.min(1, len(cross(unit(p), unit(q)))));
        sag = Math.max(sag, (((n / parts) ** 2 * (len(p) + len(q))) / 2) * (bent / 8));
      }
    const gap = pts.reduce((m, p, k) => (k ? Math.max(m, len(sub(p, pts[k - 1]!))) : 0), 0);
    if (c.kind === 'bspline') curves.push({ ev, ts, at: pts, gap });
    else {
      const [o, X, Y] = [c.center, sub(ev(0)[0], c.center), sub(ev(Math.PI / 2)[0], c.center)];
      curves.push({ ev, ts, at: pts, gap, round: { o, X, Y } });
    }
  }
  /** 바로 앞의 most가 모서리의 식에서 나왔는지(면 안쪽의 꼭짓점이 더 멀면 아니다) */
  let sure = true;
  /**
   * 모든 점에서 f가 가장 큰 값: 꼭짓점, 모서리 곡선의 봉우리. 파일의 값에서 온 것이 있으면 그것으로(꼭짓점은 float32라 끝자리가 흔들린다).
   * f는 점이 움직인 거리보다 많이 바뀌지 않는 것(방향으로 잰 자리 · 축에서의 거리)이라, 나눈 점에서 틈의 반을 더해도 모자라는 곡선은 좁히지 않는다. 방향 n으로 잰 자리면 원과 타원은 식으로
   */
  const most = (f: (p: ArrayLike<number>) => number, n?: V3): number => {
    sure = true;
    let raw = -Infinity;
    const p: V3 = [0, 0, 0];
    for (let i = 0; i < nv * 3; i += 3) {
      [p[0], p[1], p[2]] = [P[i]!, P[i + 1]!, P[i + 2]!];
      const v = f(p);
      if (v > raw) raw = v;
    }
    let best = tips.reduce((m, q) => Math.max(m, f(q)), -Infinity);
    const values = curves.map((c) => c.at.map(f));
    for (const vs of values) for (const v of vs) if (v > best) best = v;
    for (const [i, c] of curves.entries()) {
      const vs = values[i]!;
      const top = vs.reduce((m, v) => Math.max(m, v), -Infinity);
      if (top + c.gap / 2 <= best || top - vs.reduce((m, v) => Math.min(m, v), Infinity) <= size * 1e-12) continue;
      if (n && c.round) {
        const [p, q] = [dot(n, c.round.X), dot(n, c.round.Y)];
        const [t0, t1] = [Math.min(c.ts[0]!, c.ts[c.ts.length - 1]!), Math.max(c.ts[0]!, c.ts[c.ts.length - 1]!)];
        const t = Math.atan2(q, p);
        if (t + TURN * Math.ceil((t0 - t) / TURN) <= t1) best = Math.max(best, dot(n, c.round.o) + Math.hypot(p, q));
        continue;
      }
      vs.forEach((v, k) => {
        if (v + c.gap / 2 <= best || v < (vs[k - 1] ?? -Infinity) || v < (vs[k + 1] ?? -Infinity)) return;
        const [lo, hi] = [c.ts[Math.max(0, k - 1)]!, c.ts[Math.min(vs.length - 1, k + 1)]!];
        best = Math.max(best, peak((t) => f(c.ev(t)[0]), lo, hi));
      });
    }
    sure = best >= raw - near / 4;
    return sure ? best : raw;
  };
  /** 중심 o에서 방향 u로 나간 점이 면 f(공) 위인지 */
  const onBall = (f: number, u: V3): boolean => {
    const o = base(f);
    for (let t = triStart[f]! * 3; t < triStart[f + 1]! * 3; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => sub(v3(P, at(t + k)), o)) as [V3, V3, V3];
      if (dot(a, u) + dot(b, u) + dot(c, u) <= 0) continue;
      const w = [dot(u, cross(a, b)), dot(u, cross(b, c)), dot(u, cross(c, a))];
      const tiny = 1e-6 * fp[f * 8]! ** 2;
      if (w.every((v) => v >= -tiny) || w.every((v) => v <= tiny)) return true;
    }
    return false;
  };
  /** 원환 f 위의, 축 둘레 u · 관 둘레 v(축에 수직인 바깥이 0)인 점이 면 위인지. u가 null이면 어느 둘레든 */
  const onRing = (f: number, u: V3 | null, v: number): boolean => {
    const [o, a, R] = [base(f), axis(f), fp[f * 8]!];
    const b = u && cross(a, u);
    for (let t = triStart[f]! * 3; t < triStart[f + 1]! * 3; t += 3) {
      const q = [0, 1, 2].map((k): P2 => {
        const d = sub(v3(P, at(t + k)), o);
        const z = dot(d, a);
        const side = sub(d, [a[0] * z, a[1] * z, a[2] * z]);
        return [u ? Math.atan2(dot(side, b!), dot(side, u)) : 0, wrap(Math.atan2(z, len(side) - R) - v)];
      }) as [P2, P2, P2];
      if (q.some((x) => Math.abs(x[0]) > 2 || Math.abs(x[1]) > 2)) continue;
      const turn = ([p, r]: [P2, P2]): number => p[0] * r[1] - p[1] * r[0];
      const w = u ? [turn([q[0], q[1]]), turn([q[1], q[2]]), turn([q[2], q[0]])] : [];
      if (u ? w.every((x) => x >= -1e-6) || w.every((x) => x <= 1e-6) : Math.min(...(q.map((x) => x[1]) as [number, number, number])) <= 1e-6 && Math.max(...(q.map((x) => x[1]) as [number, number, number])) >= -1e-6) return true;
    }
    return false;
  };
  /** 방향 n으로 가장 먼 자리 */
  const reach = (n: V3): number => {
    let v = most((p) => dot(p, n), n);
    for (const f of faces) {
      const r = fp[f * 8]!;
      if (kinds[f] === 'sphere') {
        const w = dot(base(f), n) + r;
        if (w > v - near / 4 && onBall(f, n)) v = w;
      } else if (kinds[f] === 'torus') {
        const a = axis(f);
        const h = dot(a, n);
        const side = sub(n, [a[0] * h, a[1] * h, a[2] * h]);
        const l = len(side);
        const w = dot(base(f), n) + r * l + fp[f * 8 + 1]!;
        if (w > v - near / 4 && onRing(f, l > 1e-6 ? unit(side) : null, Math.atan2(h, l))) v = w;
      }
    }
    // 끝이 평평한 면이면 파일의 자리로
    for (const f of planes) {
      const w = dot(base(f), n);
      if (Math.abs(w - v) <= near * 0.25 && Math.abs(dot(axis(f), n)) > 1 - 1e-12) return w;
    }
    return v;
  };
  /** 자유 곡면이 방향 n의 끝에 닿는지. known은 이음선에서 이미 잰 면들 */
  const loose = (n: V3, v: number, known?: ReadonlySet<number>): boolean =>
    faces.some((f) => {
      if (!FREE.has(kinds[f]!) || known?.has(f)) return false;
      for (let t = triStart[f]! * 3; t < triStart[f + 1]! * 3; t++) if (dot(v3(P, at(t)), n) > v - size * 2e-3) return true;
      return false;
    });

  // ── 네모 ──
  const few: number[] = [];
  if (nv <= 20000) for (let i = 0; i < nv; i++) few.push(i * 3);
  else {
    // 껍데기의 점들만: 세 방향의 칸(64 × 64)마다 두 끝
    const cell = new Map<number, number>();
    const step = [0, 1, 2].map((k) => (box[k + 3]! - box[k]!) / 64 || 1);
    for (let i = 0; i < nv * 3; i += 3)
      for (let k = 0; k < 3; k++) {
        const [a, b] = [(k + 1) % 3, (k + 2) % 3].map((q) => Math.min(63, Math.floor((P[i + q]! - box[q]!) / step[q]!))) as [number, number];
        for (const up of [0, 1]) {
          const key = ((k * 64 + a) * 64 + b) * 2 + up;
          const had = cell.get(key);
          if (had === undefined || (up ? P[i + k]! > P[had + k]! : P[i + k]! < P[had + k]!)) cell.set(key, i);
        }
      }
    for (const i of new Set(cell.values())) few.push(i);
  }
  const drums = faces.filter((f) => ['cylinder', 'cone', 'torus', 'sphere'].includes(kinds[f]!));
  const roll = ways(drums.filter((f) => kinds[f] !== 'sphere'));
  interface Frame {
    n: V3;
    u: V3;
    v: V3;
    bulk: number;
    /** 가장 긴 쪽 */
    long: number;
  }
  /** n을 한 방향으로 놓은 네모들 가운데 가장 작은 것(was보다 작지 않으면 was). 부피가 같으면 가장 긴 쪽이 짧은 것: 직각삼각형은 두 변에 맞춘 네모와 빗변에 맞춘 네모의 넓이가 늘 같아, 놓인 자리의 반올림에 따라 크기가 갈렸다(625차) */
  const around = (n: V3, was: Frame | null): Frame | null => {
    let frame = was;
    const [X, Y] = square(n);
    const pts: P2[] = [];
    let [lo, hi] = [Infinity, -Infinity];
    for (const i of few) {
      const p = v3(P, i);
      pts.push([dot(p, X), dot(p, Y)]);
      const z = dot(p, n);
      if (z < lo) lo = z;
      if (z > hi) hi = z;
    }
    for (const [turn, a] of turnsOf(hullOf(pts))) {
      const bulk = a * (hi - lo);
      if (frame && bulk > frame.bulk * (1 + 1e-6)) continue;
      const [c, s] = [Math.cos(turn), Math.sin(turn)];
      let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
      for (const [x, y] of pts) {
        const [p, q] = [c * x + s * y, c * y - s * x];
        [x0, x1, y0, y1] = [Math.min(x0, p), Math.max(x1, p), Math.min(y0, q), Math.max(y1, q)];
      }
      const long = Math.max(x1 - x0, y1 - y0, hi - lo);
      if (frame && bulk >= frame.bulk * (1 - 1e-6) && !(long < frame.long * (1 - 1e-6))) continue;
      const u = X.map((x, k) => x * Math.cos(turn) + Y[k]! * Math.sin(turn)) as V3;
      // 껍질의 변이 옆면이면 그 면의 법선으로
      const wall = flats.map((a2): V3 => (Math.abs(dot(a2, u)) > 0.7 ? a2 : unit(cross(n, a2)))).find((a2) => dot(a2, a2) > 0.5 && Math.abs(dot(a2, n)) < SAME && len(cross(a2, u)) < SAME);
      const w = unit(sub(wall ?? u, n.map((x) => x * dot(wall ?? u, n)) as V3));
      frame = { n, u: w, v: cross(n, w), bulk, long };
    }
    return frame;
  };
  const side = (a: V3): { a: V3; lo: number; hi: number; l: number; rough: boolean } => {
    const back = flip(a);
    const [hi, lo] = [reach(a), -reach(back)];
    return { a, lo, hi, l: hi - lo, rough: loose(a, hi) || loose(back, -lo) };
  };
  let frame: Frame | null = null;
  for (const n of [...flats.slice(0, 24), ...roll.slice(0, 8), ...(flats.length + roll.length ? [] : ([[0, 0, 1], [0, 1, 0], [1, 0, 0]] as V3[]))]) frame = around(n, frame);
  if (!frame) return null;
  const sides = [frame.n, frame.u, frame.v].map(side).sort((p, q) => p.l - q.l);
  const [a, b, c] = sides as [(typeof sides)[number], (typeof sides)[number], (typeof sides)[number]];
  const corners = new Set<number>();
  for (let i = 0; i < nv * 3; i += 3) {
    const p = v3(P, i);
    let key = 0;
    let on = true;
    for (const [k, q] of sides.entries()) {
      const h = dot(p, q.a);
      if (Math.abs(h - q.lo) <= near) continue;
      if (Math.abs(h - q.hi) <= near) key |= 1 << k;
      else on = false;
    }
    if (on) corners.add(key);
  }
  const boxed: Stock = { form: 'block', size: sides.map((x) => x.l), least: corners.size === 8, rough: sides.some((x) => x.rough) };
  /** 네모의 한쪽 끝에 닿은 평평한 면들과 그 넓이 */
  const caps = (q: (typeof sides)[number], up: boolean): number[] => planes.filter((f) => len(cross(axis(f), q.a)) < SAME && Math.abs(dot(base(f), q.a) - (up ? q.hi : q.lo)) <= near);
  const spread = (list: readonly number[]): number => list.reduce((n, f) => n + area[f]!, 0);

  // ── 둥근 봉 · 관 ──
  interface Core {
    o: V3;
    a: V3;
    list: number[];
  }
  const cores: Core[] = [];
  for (const f of drums.slice().sort((p, q) => area[q]! - area[p]!)) {
    const ball = kinds[f] === 'sphere';
    const o = base(f);
    const d = axis(f);
    const had = cores.find((x) => (ball || len(cross(x.a, d)) < SAME) && len(cross(sub(o, x.o), x.a)) <= near * 2);
    if (had) had.list.push(f);
    else if (cores.length < 32) cores.push({ o, a: ball ? (cores[0]?.a ?? flats[0] ?? d) : d, list: [f] });
  }
  /** 식을 모르는 면들과, 그것이 도는 축일 수 있는 것: 모서리의 원들(둘레가 긴 것부터) */
  const wild = faces.filter((f) => FREE.has(kinds[f]!) && area[f]! > 0);
  if (wild.length)
    for (const { round: q, ts } of curves.slice().sort((p, q) => rimOf(q) - rimOf(p))) {
      if (!q || cores.length >= 32) break;
      const a = unit(cross(q.X, q.Y));
      if (Math.abs(ts[ts.length - 1]! - ts[0]!) > 1 && !cores.some((x) => len(cross(x.a, a)) < SAME && len(cross(sub(q.o, x.o), x.a)) <= near * 2)) cores.push({ o: q.o, a, list: [] });
    }
  /** 식을 모르는 면 f가 이 축의 둘레로 도는 것인지: 삼각형의 법선이 그 자리의 자오면에 놓인다. 원을 나눈 삼각형은 가운데가 나눔 각의 ⅙만큼 비켜 0.06까지 벗어난다. 먼저 몇 개만 본다 */
  function spins(f: number, o: V3, d: V3): boolean {
    const [t0, t1] = [triStart[f]!, triStart[f + 1]!];
    const test = (step: number): boolean => {
      let [out, all] = [0, 0];
      for (let t = t0; t < t1; t += step) {
        const [p, q, r] = [0, 1, 2].map((k) => sub(v3(P, at(t * 3 + k)), o)) as [V3, V3, V3];
        const n = cross(sub(q, p), sub(r, p));
        const way = cross(d, [p[0] + q[0] + r[0], p[1] + q[1] + r[1], p[2] + q[2] + r[2]]);
        all += len(n);
        out += Math.abs(dot(n, unit(way)));
      }
      return out <= 0.1 * all;
    };
    return test(Math.max(1, Math.floor((t1 - t0) / 64))) && test(1);
  }
  let round: (Stock & { bulk: number }) | null = null;
  for (const { o, a: d, list } of cores.sort((p, q) => spread(q.list) - spread(p.list)).slice(0, 6)) {
    for (const f of wild) if (spins(f, o, d)) list.push(f);
    const mine = new Set(list);
    if (share((f) => mine.has(f) || (kinds[f] === 'plane' && len(cross(axis(f), d)) < SAME)) < total / 2) continue;
    const off = (p: ArrayLike<number>): number => len(cross(sub(p, o), d));
    let R = most(off);
    const seam = sure;
    for (const f of list) {
      // 같은 축의 공과 원환은 허리가 모서리 없이 가장 멀다
      const r = kinds[f] === 'cone' ? 0 : fp[f * 8]! + (kinds[f] === 'torus' ? fp[f * 8 + 1]! : 0);
      if (kinds[f] === 'cylinder' ? Math.abs(r - R) <= near : r > R - near / 4 && (kinds[f] === 'sphere' ? onBall(f, square(d)[0]) || onBall(f, square(d)[1]) : onRing(f, null, 0))) R = r;
    }
    // 축이 다른 공 · 원환이 가장 멀면 어디까지인지 모른다
    const back = flip(d);
    const hi = reach(d);
    const top0 = sure;
    const lo = -reach(back);
    const low0 = sure;
    const bulk = Math.PI * R * R * (hi - lo);
    // 네모보다 작지 않으면 볼 것도 없다
    if (bulk >= (round?.bulk ?? a.l * b.l * c.l) * (1 - 1e-6)) continue;
    /** 축 둘레를 온 바퀴 도는 원들(모서리 표의 닫힌 원이나 이어진 호): 높이와 반지름, 돈 각 */
    const hoops: { h: number; r: number; part: number }[] = [];
    for (const c of curves) {
      if (!c.round || off(c.round.o) > near || len(cross(unit(cross(c.round.X, c.round.Y)), d)) >= SAME || Math.abs(len(c.round.X) - len(c.round.Y)) > near) continue;
      const [h, r, part] = [dot(c.round.o, d), len(c.round.X), Math.abs(c.ts[c.ts.length - 1]! - c.ts[0]!) / TURN];
      const had = hoops.find((q) => Math.abs(q.h - h) <= near && Math.abs(q.r - r) <= near);
      if (had) had.part += part;
      else hoops.push({ h, r, part });
    }
    const most4 = (is: (q: { h: number; r: number }) => boolean): number => hoops.reduce((m, q) => (q.part > 0.999 && is(q) ? Math.max(m, q.r) : m), 0);
    const [top, bottom, waist] = [most4((q) => hi - q.h <= near), most4((q) => q.h - lo <= near), most4(() => true)];
    /** 관의 안지름: 축에서 가장 가까운 것이 같은 축의 원기둥 벽일 때 */
    const bore = list.filter((f) => kinds[f] === 'cylinder' && fp[f * 8]! < R * (1 - 1e-6)).reduce((m, f) => Math.min(m, fp[f * 8]!), Infinity);
    const clear = bore < Infinity && inside(o, d) >= 0.9 * bore && -most((p) => -off(p)) >= bore - near;
    const free = faces.some((f) => ((FREE.has(kinds[f]!) && !(seam && mine.has(f))) || (['sphere', 'torus'].includes(kinds[f]!) && !mine.has(f))) && Array.from({ length: (triStart[f + 1]! - triStart[f]!) * 3 }, (_, k) => off(v3(P, at(triStart[f]! * 3 + k)))).some((v) => v > R * (1 - 5e-3)));
    round = { form: clear && 2 * bore >= R ? 'tube' : 'round', size: clear && 2 * bore >= R ? [2 * R, 2 * bore, hi - lo] : [2 * R, hi - lo], least: waist >= R - near && upright(R, hi - lo, top + bottom), rough: free || loose(d, hi, top0 ? mine : undefined) || loose(back, -lo, low0 ? mine : undefined), ...ends(d), bulk };
  }
  if (round) {
    const { bulk: _, ...got } = round;
    return got;
  }

  // ── 판 ──
  if (thin(a.l, b.l) && [false, true].some((up) => spread(caps(a, up)) >= 0.5 * b.l * c.l)) return { ...boxed, form: 'plate' };

  // ── 가장 긴 쪽으로 단면이 그대로 이어지는 것 ──
  const [X, Y] = [a.a, b.a];
  for (const up of [false, true]) {
    const end = caps(c, up);
    const plugs = drills(up ? c.hi : c.lo, c.a, X, Y);
    const section = spread(end) + (end.length ? plugs.reduce((n, q) => n + Math.PI * q.r * q.r, 0) : 0);
    if (!(section > 0) || !within(end, X, Y, plugs)) continue;
    if (section >= 0.97 * a.l * b.l) {
      if (c.l >= LONG[0] * b.l) return { ...boxed, form: 'bar', ...ends(c.a) };
      break;
    }
    return { ...boxed, form: 'shape', section, least: true, rough: c.rough, ...ends(c.a) };
  }
  // ── 두 끝을 비스듬히 자른 것: 옆면들이 나란한 방향마다 ──
  // 두 끝이 모두 평면 하나로 잘린 방향이 길이다. 많이 누운 끝 면은 넓어서, 그 면과 옆면 한 쌍에 나란한 방향이 나란한 면이 더 많기도 하다: 그쪽의 한 끝은 면 여럿이다(625차)
  let half: Stock | null = null;
  for (const d of runs()) {
    const f = around(d, null)!;
    const [p, q] = [side(f.u), side(f.v)].sort((x, y) => x.l - y.l) as [typeof a, typeof a];
    const l = side(d);
    // 단면보다 짧은 쪽이면 볼 것도 없다(구멍이 많은 덩어리의 두께 쪽은 끝 면을 보는 셈이 크다)
    if (l.l < q.l) continue;
    const [low, high] = [endOf(flip(d)), endOf(d)];
    const end = high ?? low;
    if (!end || (half && !(low && high))) continue;
    const full = end.section >= 0.97 * p.l * q.l;
    if (full && l.l < LONG[1] * q.l) continue;
    const got: Stock = { form: full ? 'bar' : 'shape', size: [p.l, q.l, l.l], ...(full ? {} : { section: end.section }), least: !full, rough: l.rough || (full && (p.rough || q.rough)), ...ends(d) };
    if (low && high) return got;
    half = got;
  }
  if (half) return half;
  const walls = [a, b].flatMap((q) => [false, true].map((up) => spread(caps(q, up)) / ((q === a ? b.l : a.l) * c.l)));
  if (c.l >= LONG[0] * b.l && walls.every((v) => v >= 0.5)) return { ...boxed, form: 'bar' };
  return { ...boxed, why: boxed.least ? 'full' : share((f) => FREE.has(kinds[f]!)) > 0.3 * total ? 'free' : 'mixed' };

  /**
   * 겉넓이의 반 넘게가 나란한 방향들(길게 뻗은 것의 길이 쪽): 넓은 평면 둘의 교선과 둥근 면의 축 가운데, 나란한 면이 많은 차례.
   * 나란하지 않은 면이 평면 둘뿐이면 두 평면으로 자른 것이 틀림없으니 반이 안 되어도 넣는다: 많이 누운 끝 면은 옆면만큼 넓다(625차)
   */
  function runs(): V3[] {
    const out: V3[] = [];
    const wide = flats.slice(0, 8);
    for (const d of [...wide.flatMap((p, i) => wide.slice(i + 1).map((q) => cross(p, q)).filter((x) => len(x) > 0.02).map(unit)), ...roll.slice(0, 4)]) if (!out.some((x) => len(cross(x, d)) < SAME)) out.push(d);
    return out
      .map((d) => ({ d, n: share((f) => (kinds[f] === 'plane' ? Math.abs(dot(axis(f), d)) < SAME : kinds[f] === 'cylinder' && len(cross(axis(f), d)) < SAME)) }))
      .filter((x) => x.n >= total / 2 || sawn(x.d))
      .sort((p, q) => q.n - p.n)
      .slice(0, 4)
      .map((x) => x.d);
  }
  /** 방향 d에 나란하지 않은 면이 두 끝에 평면 하나씩뿐인지 */
  function sawn(d: V3): boolean {
    const ends: [number | null, number | null] = [null, null];
    for (const f of faces) {
      if (!(area[f]! > 0) || (kinds[f] === 'plane' ? Math.abs(dot(axis(f), d)) < SAME : kinds[f] === 'cylinder' && len(cross(axis(f), d)) < SAME)) continue;
      if (kinds[f] !== 'plane') return false;
      const k = dot(axis(f), d) > 0 ? 1 : 0;
      const had = ends[k]!;
      if (had === null) ends[k] = f;
      else if (len(cross(axis(had), axis(f))) >= SAME || Math.abs(dot(sub(base(f), base(had)), axis(had))) > near) return false;
    }
    return ends[0] !== null && ends[1] !== null;
  }
  /** 방향 d의 끝을 한 평면이 모두 덮으면(부품을 d로 비춘 것이 그 면의 그림 안에 든다) 그 평면이 직각에서 기운 각(도)과, d로 비춘 넓이. 85°보다 누운 면은 끝이 아니라 옆면으로 본다 */
  function endOf(d: V3): { tilt: number; section: number } | null {
    const [X2, Y2] = square(d);
    const cut = planes.filter((f) => dot(axis(f), d) > 0.087).sort((p, q) => area[q]! * dot(axis(q), d) - area[p]! * dot(axis(p), d));
    for (const f of cut.slice(0, 3)) {
      const same = cut.filter((q) => len(cross(axis(q), axis(f))) < SAME && Math.abs(dot(sub(base(q), base(f)), axis(f))) <= near);
      const c0 = dot(axis(f), d);
      const plugs = c0 > 1 - 1e-6 ? drills(dot(base(f), d), d, X2, Y2) : [];
      if (within(same, X2, Y2, plugs)) return { tilt: (Math.acos(Math.min(1, c0)) * 180) / Math.PI, section: spread(same) * c0 + plugs.reduce((n, q) => n + Math.PI * q.r * q.r, 0) };
    }
    return null;
  }
  /** 비스듬히 자른 끝이 있으면 두 끝의 각 */
  function ends(d: V3): Pick<Stock, 'ends'> {
    if (!planes.some((f) => Math.abs(dot(axis(f), d)) > 0.087 && len(cross(axis(f), d)) > SAME)) return {};
    const got = [flip(d), d].map((x) => endOf(x)?.tilt ?? null) as [number | null, number | null];
    return got.some((x) => x !== null && x > 0.115) ? { ends: got.map((x) => x && (x > 0.115 ? x : 0)) as typeof got } : {};
  }
  /** 축에서 가장 가까운 삼각형까지(축이 삼각형을 뚫으면 0) */
  function inside(o: V3, d: V3): number {
    const [X2, Y2] = square(d);
    let best = Infinity;
    for (let t = 0; t < triStart[nf]! * 3; t += 3) {
      const q = [0, 1, 2].map((k): P2 => {
        const w = sub(v3(P, at(t + k)), o);
        return [dot(w, X2), dot(w, Y2)];
      });
      let turn = 0;
      for (let k = 0; k < 3; k++) {
        const [p, r] = [q[k]!, q[(k + 1) % 3]!];
        const e: P2 = [r[0] - p[0], r[1] - p[1]];
        const l = e[0] ** 2 + e[1] ** 2;
        const u = l > 0 ? Math.max(0, Math.min(1, -(p[0] * e[0] + p[1] * e[1]) / l)) : 0;
        best = Math.min(best, Math.hypot(p[0] + u * e[0], p[1] + u * e[1]));
        turn += Math.sign(p[0] * r[1] - p[1] * r[0]);
      }
      if (Math.abs(turn) === 3) return 0;
    }
    return best;
  }
  /** 긴 쪽의 끝(높이 h)에서 뚫고 들어간 온 바퀴 둥근 구멍들: 소재에는 없던 것이라 단면을 셈할 때 메운다 */
  function drills(h: number, d: V3, X2: V3, Y2: V3): { o: P2; r: number; part: number }[] {
    const out: { o: P2; r: number; part: number }[] = [];
    for (const f of faces) {
      if (kinds[f] !== 'cylinder' || len(cross(axis(f), d)) >= SAME) continue;
      let [z0, z1, most3] = [Infinity, -Infinity, 0];
      let inward = false;
      for (let t = triStart[f]! * 3; t < triStart[f + 1]! * 3; t += 3) {
        const [p, q, w] = [0, 1, 2].map((k) => v3(P, at(t + k))) as [V3, V3, V3];
        for (const v of [p, q, w]) [z0, z1] = [Math.min(z0, dot(v, d)), Math.max(z1, dot(v, d))];
        const n = cross(sub(q, p), sub(w, p));
        const from = sub(p, base(f));
        const z = dot(from, axis(f));
        if (len(n) > most3) [most3, inward] = [len(n), dot(n, sub(from, axis(f).map((x) => x * z) as V3)) < 0];
      }
      if (!inward || Math.min(Math.abs(z0 - h), Math.abs(z1 - h)) > near) continue;
      const [r, o] = [fp[f * 8]!, [dot(base(f), X2), dot(base(f), Y2)] as P2];
      const part = area[f]! / (TURN * r * (z1 - z0));
      const had = out.find((x) => Math.abs(x.r - r) <= near && Math.hypot(x.o[0] - o[0], x.o[1] - o[1]) <= near);
      if (had) had.part += part;
      else out.push({ o, r, part });
    }
    return out.filter((x) => x.part > 0.99);
  }
  /** 부품 전체가 끝 면들의 단면 안에 있는지(그 단면의 긴 소재에서 나오는지) */
  function within(end: readonly number[], X2: V3, Y2: V3, plugs: readonly { o: P2; r: number }[]): boolean {
    const flat = (p: ArrayLike<number>): P2 => [dot(p, X2), dot(p, Y2)];
    const tris = end.flatMap((f) => Array.from({ length: triStart[f + 1]! - triStart[f]! }, (_, k) => [0, 1, 2].map((q) => flat(v3(P, at((triStart[f]! + k) * 3 + q)))) as [P2, P2, P2]));
    if (!tris.length) return false;
    const slack = near + 1.5 * sag;
    const holds = (p: P2, [q, r, w]: readonly [P2, P2, P2]): boolean => {
      const turn = (r[0] - q[0]) * (w[1] - q[1]) - (r[1] - q[1]) * (w[0] - q[0]);
      return ([[q, r], [r, w], [w, q]] as const).every(([m, n]) => {
        const l = Math.hypot(n[0] - m[0], n[1] - m[1]);
        return l === 0 || (Math.sign(turn) * ((n[0] - m[0]) * (p[1] - m[1]) - (n[1] - m[1]) * (p[0] - m[0]))) / l >= -slack;
      });
    };
    // 구멍이 많은 끝 면은 조각도 많다: 점이 든 상자의 것만 본다
    const wrapped = (x0: number, y0: number, x1: number, y1: number): number[] => {
      const by = slack + 1e-6 * Math.max(Math.abs(x0), Math.abs(y0), Math.abs(x1), Math.abs(y1));
      return [x0 - by, y0 - by, x1 + by, y1 + by, 1];
    };
    const tree = new Boxes(
      Float32Array.from([
        ...tris.flatMap(([q, r, w]) => wrapped(Math.min(q[0], r[0], w[0]), Math.min(q[1], r[1], w[1]), Math.max(q[0], r[0], w[0]), Math.max(q[1], r[1], w[1]))),
        ...plugs.flatMap(({ o, r }) => wrapped(o[0] - r, o[1] - r, o[0] + r, o[1] + r)),
      ]),
    );
    let last = 0;
    const test = (p: P2): boolean => {
      if (holds(p, tris[last]!)) return true;
      return tree.query(p[0], p[1], p[0], p[1], 0, (k) => {
        const plug = plugs[k - tris.length];
        if (plug) return Math.hypot(p[0] - plug.o[0], p[1] - plug.o[1]) <= plug.r + slack;
        if (!holds(p, tris[k]!)) return false;
        last = k;
        return true;
      });
    };
    for (let t = 0; t < triStart[nf]! * 3; t += 3) {
      const q = [0, 1, 2].map((k) => flat(v3(P, at(t + k)))) as [P2, P2, P2];
      const mid = (...l: P2[]): P2 => [l.reduce((n, p) => n + p[0], 0) / l.length, l.reduce((n, p) => n + p[1], 0) / l.length];
      if (![...q, mid(...q), mid(q[0], q[1]), mid(q[1], q[2]), mid(q[2], q[0])].every(test)) return false;
    }
    return true;
  }
}
