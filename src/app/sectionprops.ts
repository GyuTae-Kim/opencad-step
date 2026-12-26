/**
 * 켜 둔 단면의 성질(560차 — 순수, 내보내기 조각): 넓이 · 둘레 · 도심 · 단면 2차 모멘트 · 주축 · 회전 반지름 · 단면 계수 · 소성 단면 계수 · 비틀림 상수(561차).
 *
 * - 화면 삼각형을 자른 넓이가 아니라 자른 자리의 고리(sectioncut.ts — 직선 · 원 · 타원 · B-스플라인)를 따라 적분한다. 그린 정리로 넓이 적분은 모두 경계의 한 가지 꼴
 *   ω = x dy − y dx로 바뀐다: A = ½∮ω · ∫x = ⅓∮xω · ∫x² = ¼∮x²ω · ∫xy = ¼∮xyω. 고리는 재료를 왼쪽에 두고 돌아 구멍은 저절로 빠진다.
 *   3차 스플라인이나 꺾은선으로 맞춘 곡선(sectioncut.ts)이 있으면 그 부품은 어림이고 곡선 수와 차이를 함께 돌려준다
 * - 원점에서 먼 부품도 자릿수를 잃지 않게 고리마다가 아니라 부품마다 외곽 상자 가운데로 옮겨 적분하고, 도심으로 · 합계의 도심으로는 평행축 정리로 옮긴다
 * - 축: x는 단면에서 오른쪽, y는 위쪽(단면 윤곽 DXF와 같은 방향 — sectioncut.ts). Ix = ∫y² dA, Iy = ∫x² dA, Ixy = ∫xy dA(도심 기준)
 * - 소성 단면 계수 Z = ∬|y − p| dA. p는 넓이를 반으로 나누는 높이고 Z는 거기서 가장 작아 p의 끝자리가 흔들려도 값은 그대로다. 높이 p를 y의 원점으로 잡으면 자른 줄 위의 ω가 0이라
 *   고리의 p 위쪽 토막만 적분하면 위쪽 넓이와 1차 모멘트가 나온다. 합계는 부품들이 함께 휘는 것으로 본다(합친 단면의 p)
 * - 비틀림 상수는 식이 분명한 단면(원 · 동심 고리 · 타원 · 닮은 타원 고리 · 네모 · 정삼각형)만. 그 밖(네모관 · 형강)은 두께가 얇다는 어림이나 수치 풀이가 있어야 해서 적지 않는다
 * - 닫히지 않은 고리가 있는 부품은 안쪽이 어디인지 정해지지 않아 셈하지 않는다
 */
import { sceneNow, type StepDoc } from './doc';
import { MM } from './facedxf';
import type { FaceSurfaceLookup } from './facesnap';
import { curveOf, extremes, GW, GX, halves, onConic, type P2, type Seg, segEnd, segStart, shift } from './outline';
import { boxOf, cutBodies, type CutFrame, type CutLoop } from './sectioncut';
import { cutPart } from './sectiondxf';

type V3 = [number, number, number];

/** 한 단면(또는 합계)의 값 — 장면 단위. 모멘트는 모두 도심을 지나는 축 */
export interface SectionShape {
  area: number;
  /** 바깥 · 구멍 고리의 둘레 */
  outer: number;
  inner: number;
  /** 도심: 단면 좌표(원점은 DXF와 같은 자른 자리 모두의 왼쪽 아래)와 모형 좌표 */
  at: P2;
  point: V3;
  ix: number;
  iy: number;
  ixy: number;
  /** 주 모멘트(큰 것 · 작은 것)와 큰 쪽 축의 각(x축에서 반시계, 도, −90 < θ ≤ 90 — 어느 방향이나 같으면 null) */
  i1: number;
  i2: number;
  angle: number | null;
  /** 도심에서 왼쪽 · 아래 · 오른쪽 · 위 끝까지 */
  reach: [number, number, number, number];
  /** 소성 단면 계수(x축 · y축과 나란한, 넓이를 반으로 나누는 축) */
  zx: number;
  zy: number;
  /** 비틀림 상수(식이 분명한 단면만) */
  j: number | null;
}
export interface SectionBody {
  /** 그물 */
  id: string;
  /** 닫히지 않은 윤곽이 있으면 null */
  shape: SectionShape | null;
  /** 식 그대로가 아니라 맞춰 딴 곡선 수와 그 차이 */
  rough: number;
  sag: number;
  /** 닫힌 입체가 아닌데 윤곽은 닫힌 것(윤곽 안을 채운 것으로 셈했다) */
  loose: boolean;
}
export interface SectionSheet {
  frame: CutFrame;
  bodies: SectionBody[];
  /** 셈한 부품이 둘 이상이면 합친 값 */
  sum: SectionShape | null;
}

/** 경계 적분 합: [A, ∫x, ∫y, ∫x², ∫y², ∫xy, 길이, ∮r² ds] */
type Sum = [number, number, number, number, number, number, number, number];
const zero = (): Sum => [0, 0, 0, 0, 0, 0, 0, 0];

/** 곡선(점과 도함수)을 [a, b]에서 적분해 더한다 — 반으로 나눈 것과 같아질 때까지 나눈다. size는 좌표의 크기(허용 차이의 자) */
function gauss(at: (t: number) => readonly [readonly number[], readonly number[]], a: number, b: number, size: number, out: Sum): void {
  const once = (lo: number, hi: number): Sum => {
    const s = zero();
    const [m, h] = [(lo + hi) / 2, (hi - lo) / 2];
    for (let g = 0; g < 4; g++)
      for (const side of [-1, 1]) {
        const [p, d] = at(m + side * GX[g]! * h);
        const [x, y] = [p[0]!, p[1]!];
        const w = (GW[g]! * h) as number;
        const v = w * (x * d[1]! - y * d[0]!);
        const l = Math.abs(w) * Math.hypot(d[0]!, d[1]!);
        s[0] += v / 2;
        s[1] += (v * x) / 3;
        s[2] += (v * y) / 3;
        s[3] += (v * x * x) / 4;
        s[4] += (v * y * y) / 4;
        s[5] += (v * x * y) / 4;
        s[6] += l;
        s[7] += l * (x * x + y * y);
      }
    return s;
  };
  const eps = [2, 3, 3, 4, 4, 4, 1, 3].map((p) => 1e-13 * size ** p);
  const step = (lo: number, hi: number, whole: Sum, deep: number): void => {
    const m = (lo + hi) / 2;
    const [l, r] = [once(lo, m), once(m, hi)];
    if (deep > 40 || whole.every((v, k) => Math.abs(v - l[k]! - r[k]!) <= eps[k]!)) {
      for (let k = 0; k < 8; k++) out[k]! += l[k]! + r[k]!;
      return;
    }
    step(lo, m, l, deep + 1);
    step(m, hi, r, deep + 1);
  };
  step(a, b, once(a, b), 0);
}

function straight(a: P2, b: P2, out: Sum): void {
  const c = a[0] * b[1] - b[0] * a[1];
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  out[0] += c / 2;
  out[1] += (c * (a[0] + b[0])) / 6;
  out[2] += (c * (a[1] + b[1])) / 6;
  out[3] += (c * (a[0] * a[0] + a[0] * b[0] + b[0] * b[0])) / 12;
  out[4] += (c * (a[1] * a[1] + a[1] * b[1] + b[1] * b[1])) / 12;
  out[5] += (c * (a[0] * b[1] + 2 * a[0] * a[1] + 2 * b[0] * b[1] + b[0] * a[1])) / 24;
  out[6] += l;
  out[7] += (l * (a[0] * a[0] + a[0] * b[0] + b[0] * b[0] + a[1] * a[1] + a[1] * b[1] + b[1] * b[1])) / 3;
}

function along(s: Seg, size: number, out: Sum): void {
  if (s.kind === 'line') straight(s.a, s.b, out);
  else if (s.kind === 'poly') for (let i = 1; i < s.pts.length; i++) straight(s.pts[i - 1]!, s.pts[i]!, out);
  else if (s.kind === 'conic') {
    const { u, v } = s;
    const n = Math.max(1, Math.ceil(Math.abs(s.t1 - s.t0) / (Math.PI / 2)));
    const w = (s.t1 - s.t0) / n;
    const at = (t: number) => [onConic(s, t), [Math.cos(t) * v[0] - Math.sin(t) * u[0], Math.cos(t) * v[1] - Math.sin(t) * u[1]]] as const;
    for (let i = 0; i < n; i++) gauss(at, s.t0 + i * w, s.t0 + (i + 1) * w, size, out);
  } else {
    const two = halves(s);
    if (two) return two.forEach((x) => along(x, size, out));
    const c = curveOf(s);
    const at = (t: number) => c.evalDerivs(t, 1) as [V3, V3];
    for (let i = 1; i < s.knots.length; i++) if (s.knots[i]! > s.knots[i - 1]!) gauss(at, s.knots[i - 1]!, s.knots[i]!, size, out);
  }
}

/** 단면 좌표의 고리들(원점 o에서 본 자리로 옮겨 셈한다) → 도심 · 모멘트. o는 외곽 상자 가운데 */
interface Raw {
  area: number;
  outer: number;
  inner: number;
  /** 도심(단면 좌표) */
  c: P2;
  /** 도심 기준 ∫y² · ∫x² · ∫xy */
  i: [number, number, number];
  box: [number, number, number, number];
  /** 외곽 상자 가운데에서 본 ∮r² ds — 파일 좌표의 반올림이 모멘트를 흔드는 크기의 자 */
  edge: number;
}

function measure(loops: readonly CutLoop[]): Raw {
  const box = boxOf(loops.flatMap((x) => x.segs));
  const o: P2 = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
  const size = Math.hypot(box[2] - box[0], box[3] - box[1]) / 2;
  const all = zero();
  const len = [0, 0];
  for (const l of loops) {
    const one = zero();
    const segs = l.segs.map((s) => shift(s, o[0], o[1]));
    segs.forEach((s, i) => {
      along(s, size, one);
      // 이어지는 두 끝이 파일 반올림만큼 벌어졌으면 그 사이를 곧게 이어 적분이 자리에 따라 달라지지 않게
      const [p, q] = [segEnd(s), segStart(segs[(i + 1) % segs.length]!)];
      if (p[0] !== q[0] || p[1] !== q[1]) straight(p, q, one);
    });
    len[l.hole ? 1 : 0]! += one[6];
    for (let k = 0; k < 8; k++) all[k]! += one[k]!;
  }
  const [area, sx, sy, xx, yy, xy] = all;
  const [cx, cy] = [sx / area, sy / area];
  return { area, outer: len[0]!, inner: len[1]!, c: [o[0] + cx, o[1] + cy], i: [yy - area * cy * cy, xx - area * cx * cx, xy - area * cx * cy], box, edge: all[7] };
}

/** 합치기: 합친 도심으로 평행축 정리 */
function join(list: readonly Raw[]): Raw {
  const sum = (f: (r: Raw) => number): number => list.reduce((n, r) => n + f(r), 0);
  const area = sum((r) => r.area);
  // 먼 좌표에서도 자릿수를 지키게 첫 도심에서 본 자리로
  const o = list[0]!.c;
  const c: P2 = [o[0] + sum((r) => r.area * (r.c[0] - o[0])) / area, o[1] + sum((r) => r.area * (r.c[1] - o[1])) / area];
  const [dx, dy] = [(r: Raw) => r.c[0] - c[0], (r: Raw) => r.c[1] - c[1]];
  return {
    area,
    outer: sum((r) => r.outer),
    inner: sum((r) => r.inner),
    c,
    i: [sum((r) => r.i[0] + r.area * dy(r) ** 2), sum((r) => r.i[1] + r.area * dx(r) ** 2), sum((r) => r.i[2] + r.area * dx(r) * dy(r))],
    box: list.reduce<Raw['box']>((b, { box: q }) => [Math.min(b[0], q[0]), Math.min(b[1], q[1]), Math.max(b[2], q[2]), Math.max(b[3], q[3])], [Infinity, Infinity, -Infinity, -Infinity]),
    edge: sum((r) => r.edge + (r.outer + r.inner) * (dx(r) ** 2 + dy(r) ** 2)),
  };
}

/** 파일 좌표의 반올림(소수 셋째 자리의 반 눈금, mm) */
const HALF_STEP = 5e-4;

/** y의 원점을 p에 두고 본 토막에서 y > 0인 몫의 [∫ω, ∫yω] */
function above(s: Seg, p: number, size: number): [number, number] {
  const out = zero();
  const line = (a: P2, b: P2): void => {
    const [u, v] = [a[1] - p, b[1] - p];
    if (u <= 0 && v <= 0) return;
    const at: P2 = [a[0] + ((b[0] - a[0]) * u) / (u - v), 0];
    straight(u < 0 ? at : [a[0], u], v < 0 ? at : [b[0], v], out);
  };
  const curve = (at: (t: number) => readonly [readonly number[], readonly number[]], ts: readonly number[]): void => {
    const y = (t: number): number => at(t)[0][1]!;
    for (let i = 1; i < ts.length; i++) {
      let [lo, hi] = [ts[i - 1]!, ts[i]!];
      const [u, v] = [y(lo) > 0, y(hi) > 0];
      if (!u && !v) continue;
      const [a, b] = [lo, hi];
      if (u !== v)
        for (let k = 0; k < 60; k++) {
          const m = (lo + hi) / 2;
          if (y(m) > 0 === u) lo = m;
          else hi = m;
        }
      gauss(at, u ? a : lo, v ? b : lo, size, out);
    }
  };
  if (s.kind === 'line') line(s.a, s.b);
  else if (s.kind === 'poly') for (let i = 1; i < s.pts.length; i++) line(s.pts[i - 1]!, s.pts[i]!);
  else if (s.kind === 'conic') {
    const { u, v } = s;
    const n = Math.max(1, Math.ceil(Math.abs(s.t1 - s.t0) / (Math.PI / 8)));
    // 꼭대기 · 바닥에서도 나눠 한 칸에 두 번 건너는 일이 없게
    const top = Math.atan2(v[1], u[1]);
    const [lo, hi] = [Math.min(s.t0, s.t1), Math.max(s.t0, s.t1)];
    const ts = Array.from({ length: n + 1 }, (_, i) => s.t0 + ((s.t1 - s.t0) * i) / n);
    for (let t = top + Math.PI * Math.ceil((lo - top) / Math.PI); t < hi; t += Math.PI) ts.splice(ts.findIndex((x) => (s.t1 > s.t0 ? x >= t : x <= t)), 0, t);
    curve((t) => [[onConic(s, t)[0], onConic(s, t)[1] - p], [Math.cos(t) * v[0] - Math.sin(t) * u[0], Math.cos(t) * v[1] - Math.sin(t) * u[1]]], ts);
  } else {
    const two = halves(s);
    if (two) {
      const [a, b] = [above(two[0], p, size), above(two[1], p, size)];
      return [a[0] + b[0], a[1] + b[1]];
    }
    const c = curveOf(s);
    const N = 8 * s.degree;
    const ts: number[] = [s.knots[0]!];
    for (let i = 1; i < s.knots.length; i++) for (let k = 1; k <= N && s.knots[i]! > s.knots[i - 1]!; k++) ts.push(s.knots[i - 1]! + ((s.knots[i]! - s.knots[i - 1]!) * k) / N);
    curve((t) => {
      const [q, d] = c.evalDerivs(t, 1) as [V3, V3];
      return [[q[0], q[1] - p], d];
    }, ts);
  }
  return [out[0] * 2, out[2] * 3];
}

/** x축과 나란한 축의 소성 단면 계수: 고리들을 두 넓이로 반씩 나누는 높이에서 잰 1차 모멘트의 합 */
function plastic(loops: readonly (readonly Seg[])[], area: number): number {
  const box = boxOf(loops.flat());
  const size = Math.hypot(box[2] - box[0], box[3] - box[1]);
  // 토막마다 온전한 몫: ∫ω · ∫yω · Δx · Δ(xy). 자르는 높이에 걸치지 않은 토막은 다시 적분하지 않는다
  const parts = loops.flatMap((segs) =>
    segs.flatMap((s, i) => {
      const [p, q] = [segEnd(s), segStart(segs[(i + 1) % segs.length]!)];
      return p[0] !== q[0] || p[1] !== q[1] ? [s, { kind: 'line', a: p, b: q } satisfies Seg] : [s];
    }),
  ).map((s) => {
    const ys = extremes(s).map((v) => v[1]);
    const [a, b] = [segStart(s), segEnd(s)];
    const sum = zero();
    along(s, size, sum);
    return { s, lo: ys.reduce((m, v) => Math.min(m, v), Infinity), hi: ys.reduce((m, v) => Math.max(m, v), -Infinity), w: sum[0] * 2, yw: sum[2] * 3, dx: b[0] - a[0], dxy: b[0] * b[1] - a[0] * a[1] };
  });
  /** 높이 p 위쪽의 넓이와 p에서 잰 1차 모멘트 */
  const over = (p: number): [number, number] => {
    let [a, m] = [0, 0];
    for (const { s, lo, hi, w, yw, dx, dxy } of parts) {
      if (hi <= p) continue;
      const [u, v] = lo >= p ? [w + p * dx, yw + (p * (dxy - w)) / 2 - p * w - p * p * dx] : above(s, p, size);
      a += u / 2;
      m += v / 3;
    }
    return [a, m];
  };
  let [lo, hi] = [box[1], box[3]];
  for (let k = 0; k < 44; k++) {
    const p = (lo + hi) / 2;
    if (over(p)[0] > area / 2) lo = p;
    else hi = p;
  }
  const p = (lo + hi) / 2;
  // ∫|y − p| = 위쪽 1차 모멘트의 두 배 − 온 단면의 ∫(y − p)
  const whole = parts.reduce((v, x) => v + (x.yw + (p * (x.dxy - x.w)) / 2 - p * x.w - p * p * x.dx) / 3, 0);
  return 2 * over(p)[1] - whole;
}
/** 반의 반 바퀴 돌린 토막: 앞의 x가 y가 된다 */
function quarter(s: Seg): Seg {
  const m = ([x, y]: readonly number[]): P2 => [-y!, x!];
  if (s.kind === 'line') return { kind: 'line', a: m(s.a), b: m(s.b) };
  if (s.kind === 'poly') return { ...s, pts: s.pts.map(m) };
  if (s.kind === 'conic') return { ...s, c: m(s.c), u: m(s.u), v: m(s.v) };
  return { ...s, ctrl: s.ctrl.map((q) => [...m(q), q[2]]) };
}
/** 소성 단면 계수 [Zx, Zy]. 도심에서 본 자리로 옮겨 먼 좌표에서도 자릿수를 지킨다 */
const bending = (loops: readonly CutLoop[], r: Raw): [number, number] => {
  const near = loops.map((l) => l.segs.map((s) => shift(s, r.c[0], r.c[1])));
  return [plastic(near, r.area), plastic(near.map((l) => l.map(quarter)), r.area)];
};

/** 식이 분명한 단면의 비틀림 상수. e는 같은 자리 · 같은 길이로 볼 차이 */
function torsion(loops: readonly CutLoop[], e: number): number | null {
  const outer = loops.filter((l) => !l.hole);
  const holes = loops.filter((l) => l.hole);
  if (outer.length !== 1 || holes.length > 1) return null;
  const { segs } = outer[0]!;
  const oval = (list: readonly Seg[]): Extract<Seg, { kind: 'conic' }> | null => (list.length === 1 && list[0]!.kind === 'conic' && Math.abs(Math.abs(list[0]!.t1 - list[0]!.t0) - 2 * Math.PI) < 1e-9 ? list[0]! : null);
  const c = oval(segs);
  if (c) {
    const [a, b] = [Math.hypot(...c.u), Math.hypot(...c.v)];
    const whole = (Math.PI * a ** 3 * b ** 3) / (a * a + b * b);
    if (!holes.length) return whole;
    // 가운데와 축이 같고 닮은 구멍만(겉의 응력 함수가 구멍 테두리에서 한 값이라 그만큼 빼면 된다)
    const h = oval(holes[0]!.segs);
    if (!h || Math.hypot(h.c[0] - c.c[0], h.c[1] - c.c[1]) > e) return null;
    const cross = Math.abs(c.u[0] * h.u[1] - c.u[1] * h.u[0]) / a;
    const [p, q] = cross <= Math.abs(c.u[0] * h.u[0] + c.u[1] * h.u[1]) / a ? [Math.hypot(...h.u), Math.hypot(...h.v)] : [Math.hypot(...h.v), Math.hypot(...h.u)];
    const k = Math.sqrt((p * q) / (a * b));
    const skew = Math.abs(a - b) > e ? Math.min(cross, Math.hypot(...h.u) - cross) : 0;
    return Math.abs(p - k * a) <= e && Math.abs(q - k * b) <= e && skew <= e ? whole * (1 - k ** 4) : null;
  }
  // 곧은 변만의 고리: 네모와 정삼각형
  const pts = segs.flatMap((s) => (s.kind === 'line' ? [s.a] : s.kind === 'poly' && s.exact ? s.pts.slice(0, -1) : [null]));
  if (holes.length || pts.includes(null)) return null;
  // 한 변이 여러 조각이어도(나뉜 옆면) 네모는 네모다: 이웃과 한 직선인 점을 빼고, 뺀 점이 모두 남은 변 위에 있는지 본다(잘게 나뉜 굽은 변은 아니다)
  const all = pts as P2[];
  const off = (a: P2, b: P2, q: P2): number => Math.abs((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0])) / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1);
  const p = all.filter((q, i) => {
    const [a, b] = [all[(i + all.length - 1) % all.length]!, all[(i + 1) % all.length]!];
    return off(a, b, q) > e || (q[0] - a[0]) * (b[0] - q[0]) + (q[1] - a[1]) * (b[1] - q[1]) <= 0;
  });
  if (p.length < 3 || p.length > 4 || all.some((q) => p.every((a, i) => off(a, p[(i + 1) % p.length]!, q) > e))) return null;
  const sides = p.map((q, i): P2 => [p[(i + 1) % p.length]![0] - q[0], p[(i + 1) % p.length]![1] - q[1]]);
  const l = sides.map((v) => Math.hypot(...v));
  if (p.length === 3) return Math.abs(l[0]! - l[1]!) <= e && Math.abs(l[1]! - l[2]!) <= e ? (Math.sqrt(3) / 80) * ((l[0]! + l[1]! + l[2]!) / 3) ** 4 : null;
  if (Math.abs(l[0]! - l[2]!) > e || Math.abs(l[1]! - l[3]!) > e || Math.abs(sides[0]![0] * sides[1]![0] + sides[0]![1] * sides[1]![1]) > e * Math.max(l[0]!, l[1]!)) return null;
  const [a, b] = [Math.max(l[0]!, l[1]!), Math.min(l[0]!, l[1]!)];
  let sum = 0;
  for (let n = 1; n < 200; n += 2) sum += Math.tanh((n * Math.PI * a) / (2 * b)) / n ** 5;
  return a * b ** 3 * (1 / 3 - ((64 * b) / (Math.PI ** 5 * a)) * sum);
}

function finish(r: Raw, f: CutFrame, corner: P2, mm: number, loops: readonly CutLoop[], lone: boolean): SectionShape {
  const { area, c, box } = r;
  const [zx, zy] = bending(loops, r);
  const [ix, iy] = r.i;
  const mid = (ix + iy) / 2;
  // 셈의 끝자리만 남은 것은 0
  const ixy = Math.abs(r.i[2]) <= 1e-10 * mid ? 0 : r.i[2];
  const half = Math.hypot((ix - iy) / 2, ixy);
  let angle: number | null = null;
  // 두 주 모멘트의 차가 좌표의 반올림만으로 생길 수 있는 크기면(둥글거나 정사각형) 어느 방향이나 주축이다
  if (half * 2 > HALF_STEP * mm * r.edge) {
    angle = (Math.atan2(-2 * ixy, ix - iy) * 90) / Math.PI;
    if (angle <= -90 + 1e-9) angle += 180;
    if (Math.abs(angle) < 1e-9) angle = 0;
  }
  return {
    area,
    outer: r.outer,
    inner: r.inner,
    at: [c[0] - corner[0], c[1] - corner[1]],
    point: [0, 1, 2].map((k) => f.X[k]! * c[0] + f.Y[k]! * c[1] + f.n[k]! * f.offset) as V3,
    ix,
    iy,
    ixy,
    i1: mid + half,
    i2: mid - half,
    angle,
    reach: [c[0] - box[0], c[1] - box[1], box[2] - c[0], box[3] - c[1]],
    zx,
    zy,
    j: lone ? torsion(loops, Math.min(4 * HALF_STEP * mm, Math.hypot(box[2] - box[0], box[3] - box[1]) * 1e-3)) : null,
  };
}

/** 켜 둔 단면이 자른 보이는 부품들의 성질. 자른 것이 없으면 null */
export function sectionProps(
  d: Pick<StepDoc, 'scene' | 'edges' | 'faces' | 'move'>,
  plane: { normal: readonly number[]; offset: number },
  shown: (id: string) => boolean,
  surf: FaceSurfaceLookup | null,
): SectionSheet | null {
  const mm = MM[d.scene.units];
  const parts = sceneNow(d).meshes.filter((m) => shown(m.id)).map((m) => cutPart(d, m, surf));
  const { bodies, ...frame } = cutBodies(parts, plane, { faces: d.faces?.kinds ?? [], edges: d.edges?.kinds ?? [] }, mm);
  if (!bodies.length) return null;
  const box = boxOf(bodies.flatMap((b) => b.loops.flatMap((l) => l.segs)));
  const corner: P2 = [box[0], box[1]];
  const raw = bodies.map((b) => (b.loops.some((l) => l.open) ? null : measure(b.loops)));
  const good = raw.filter((r): r is Raw => !!r);
  return {
    frame,
    bodies: bodies.map((b, i) => {
      const { mesh } = parts[b.part]!;
      return { id: mesh.id, shape: raw[i] ? finish(raw[i]!, frame, corner, mm, b.loops, true) : null, rough: b.fair.n + b.bent.n, sag: Math.max(b.fair.sag, b.bent.sag), loose: !mesh.closed };
    }),
    sum: good.length > 1 ? finish(join(good), frame, corner, mm, bodies.flatMap((b, i) => (raw[i] ? b.loops : [])), false) : null,
  };
}
