/**
 * 접는 차례의 볼록한 그림들(607차 foldorder.ts에서 610차에 떼어 냄 — 순수): 판의 조각을 옆에서 본 그림과 볼록한 둘의 사이. 접는 동안(foldorder.ts)과 넣고 빼는 길(foldexit.ts)이 함께 쓴다
 */
import type { P2 } from './outline';

export type V3 = [number, number, number];
export const least = (l: readonly number[]): number => l.reduce((m, v) => Math.min(m, v), Infinity);
export const most = (l: readonly number[]): number => l.reduce((m, v) => Math.max(m, v), -Infinity);

/** 접기 전의 판을 굽힘선에 맞춰 본 것: 꼭짓점마다 [X, 굽힘선에서 제 쪽으로 s, 판의 바깥 면에서 높이]를 두 면에 */
export interface Body {
  part: number;
  side: 1 | -1;
  a: V3[];
  b: V3[];
  x: P2;
  /** 판과 나란하다(아직 평평한 데) */
  level: boolean;
  /** 법선의 X 쪽 */
  nx: number;
}
/** 옆에서 본 볼록한 그림(s, 높이)의 꼭짓점들 */
export type Hull = Float64Array;

export const hullOf = (l: readonly P2[]): Hull => {
  const p = [...l].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list: readonly P2[]): P2[] => {
    const h: P2[] = [];
    for (const q of list) {
      for (; h.length > 1; h.pop()) {
        const [a, b] = [h[h.length - 2]!, h[h.length - 1]!];
        if ((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]) > 1e-12) break;
      }
      h.push(q);
    }
    return h.slice(0, -1);
  };
  return Float64Array.from([...half(p), ...half(p.reverse())].flat());
};

/** 볼록한 둘의 사이(겹치면 음수 — 가장 얕은 쪽) */
export function gapOf(p: Hull, q: Hull): number {
  let best = -Infinity;
  for (const [a, b] of [[p, q], [q, p]] as const) {
    const n = a.length;
    // 도는 쪽을 모르니(거울에 비친 쪽이 있다) 넓이의 부호로 바깥을 정한다. 이웃한 한 점으로 정하면 반올림으로 겹친 귀에서 안과 밖이 뒤바뀐다(618차 — 8 mm 떨어진 램에 닿는다고 했다)
    let area = 0;
    for (let i = 0, j = n - 2; i < n; j = i, i += 2) area += (a[j]! - a[0]!) * (a[i + 1]! - a[1]!) - (a[j + 1]! - a[1]!) * (a[i]! - a[0]!);
    for (let i = 0; i < n; i += 2) {
      const j = i + 2 === n ? 0 : i + 2;
      let [x, y] = [a[j + 1]! - a[i + 1]!, a[i]! - a[j]!];
      const l = Math.sqrt(x * x + y * y);
      if (!(l > 1e-9)) continue;
      if (area < 0) [x, y] = [-x, -y];
      let m = Infinity;
      for (let u = 0; u < b.length; u += 2) m = Math.min(m, (b[u]! - a[i]!) * x + (b[u + 1]! - a[i + 1]!) * y);
      if (m / l > best) best = m / l;
    }
  }
  return best;
}

export const POINT: Hull = Float64Array.of(0, 0);

/** X가 lo ~ hi인 데를 옆에서 본 그림 */
export function shade(q: Body, lo: number, hi: number, t: number): Hull | null {
  // 기운 판은 두께가 X로도 뻗는다
  const pad = t * Math.abs(q.nx);
  const [from, to] = [lo - pad, hi + pad];
  if (q.x[0] >= hi - 0.02 || q.x[1] <= lo + 0.02) return null;
  if (q.a.every((p) => p[0] >= from && p[0] <= to)) return hullOf([...q.a, ...q.b].map((p): P2 => [p[1], p[2]]));
  const out: P2[] = [];
  const n = q.a.length;
  const part = (x: number, y: number): void => {
    // 변 i의 lo ~ hi인 토막의 두 끝
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const [p, r] = [q.a[i]![0], q.a[j]![0]];
      let [u, v] = [0, 1];
      if (p === r) {
        if (p < x || p > y) continue;
      } else {
        const [m, w] = [(x - p) / (r - p), (y - p) / (r - p)];
        [u, v] = [Math.max(0, Math.min(m, w)), Math.min(1, Math.max(m, w))];
        if (u > v) continue;
      }
      for (const k of [u, v]) for (const l of [q.a, q.b]) out.push([l[i]![1] + (l[j]![1] - l[i]![1]) * k, l[i]![2] + (l[j]![2] - l[i]![2]) * k]);
    }
  };
  part(from, to);
  return out.length > 2 ? hullOf(out) : null;
}
