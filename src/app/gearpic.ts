/**
 * 기어의 그림(630차 — 순수, DOM 없음): 이 셋과 기초원 · 피치원, 그리고 두 기어가 물리는 데와 두 옆면이 닿는 선(물림선). 실제 비율이고, 화면(gearpane.ts)과 종이(gearpaper.ts)가 함께 쓴다.
 * 이의 둘레는 셈에 쓴 것(gearmesh.ts sideOf)이다
 */
import type { Pic } from './foldpic';
import { type Gear, type Mesh, sideOf } from './gearmesh';
import type { P2 } from './outline';

const at = (r: number, w: number): P2 => [r * Math.cos(w), r * Math.sin(w)];
/** 네모 안의 것만: 네모의 변마다 잘라 낸다 */
function clip(pts: readonly P2[], box: Pic['box'], shut: boolean): P2[][] {
  let out: P2[][] = [[...pts]];
  for (const [k, s, c] of [[0, 1, box[0]], [1, 1, box[1]], [0, -1, box[2]], [1, -1, box[3]]] as const) out = out.flatMap((l) => {
    const next: P2[][] = [[]];
    const put = (p: P2): void => void next[next.length - 1]!.push(p);
    for (let i = 0; i < l.length; i++) {
      const p = l[i]!;
      const q = l[(i + 1) % l.length]!;
      const [a, b] = [(p[k] - c) * s, (q[k] - c) * s];
      if (a >= 0) put(p);
      if (!shut && i === l.length - 1) break;
      if (a < 0 === b < 0) continue;
      put([p[0] + ((q[0] - p[0]) * a) / (a - b), p[1] + ((q[1] - p[1]) * a) / (a - b)]);
      // 선은 나갔다 들어오면 다른 선이다
      if (!shut && a >= 0) next.push([]);
    }
    return next.filter((x) => x.length > 1);
  });
  return out;
}
/** 가운데 o, 0번 이의 가운데 각 w인 기어의 둘레를 각 from ~ to에서, 안쪽은 반지름 deep까지 */
function body(g: Gear, o: P2, w: number, from: number, to: number, deep: number): P2[] {
  const s = sideOf(g);
  const t = (2 * Math.PI) / g.n;
  const out: P2[] = [];
  for (let k = Math.ceil((from - w) / t); k <= Math.floor((to - w) / t); k++) {
    const c = w + k * t;
    for (let i = 0; i < s.r.length; i++) out.push(at(s.r[i]!, c - s.h[i]!));
    for (let i = s.r.length - 1; i >= 0; i--) out.push(at(s.r[i]!, c + s.h[i]!));
  }
  if (!out.length) return [];
  const end = (p: P2): number => Math.atan2(p[1], p[0]);
  const [a, b] = [end(out[0]!), end(out[out.length - 1]!)];
  const wide = ((b - a) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) || 2 * Math.PI;
  for (let i = 0; i <= 24; i++) out.push(at(deep, a + wide - (wide * i) / 24));
  return out.map(([x, y]): P2 => [x + o[0], y + o[1]]);
}
/** 원호의 점들. 토막의 길이를 점선의 두 마디(그림의 마흔째 몫)로: 더 잘면 점선이 이어져 보인다 */
const circle = (o: P2, r: number, from: number, to: number, wide: number): P2[] => { const n = Math.min(2000, Math.max(12, Math.ceil((40 * r * (to - from)) / wide))); return Array.from({ length: n + 1 }, (_, i): P2 => { const [x, y] = at(r, from + ((to - from) * i) / n); return [x + o[0], y + o[1]]; }); };

/** 이 셋. d는 고른 모듈의 피치원의 지름 */
export function gearPic(g: Gear, d: number | null): Pic {
  const up = Math.PI / 2;
  const t = (2 * Math.PI) / g.n;
  const high = g.ra - g.rf;
  const half = Math.min(1.5 * t, 1.2);
  const side = Math.max(1.35 * high, Math.sin(Math.min(half, Math.PI / 2)) * g.ra);
  const box: Pic['box'] = [-side, Math.min(g.rf * Math.cos(Math.min(half, 1)), g.rb) - 0.5 * high, side, g.ra + 0.25 * high];
  const items: Pic['items'] = [];
  const put = (pts: P2[], tone: Pic['items'][number]['tone'], shut = false): void => { for (const l of clip(pts, box, shut)) items.push({ pts: l, tone }); };
  // 이 하나가 위를 본다. 빠진 이까지 그리지 않는다: 이의 모양만 보이는 그림이다
  put(body(g, [0, 0], up, up - half - 2 * t, up + half + 2 * t, Math.max(0, Math.min(g.rf - 2 * high, box[1] - high))), 'face', true);
  const line = (r: number, tone: 'was' | 'stop'): void => { const l = clip(circle([0, 0], r, 0, Math.PI, 2 * side), box, false); for (const pts of l) for (let i = 1; i < pts.length; i++) items.push({ pts: [pts[i - 1]!, pts[i]!], tone }); };
  line(g.rb, 'was');
  if (d !== null) line(d / 2, 'stop');
  return { items, box };
}
/** 물리는 데: 첫 기어가 왼쪽. 두 기어는 돌려 본 틈의 가운데에 놓는다 */
export function meshPic(p: Gear, q: Gear, m: Mesh): Pic {
  const { a } = m;
  const rw = m.no ? p.ra - (p.ra + q.ra - a) / 2 : p.rb / Math.cos(m.alpha);
  const high = Math.max(p.ra - p.rf, q.ra - q.rf);
  const box: Pic['box'] = [rw - 1.9 * high, -2.1 * high, rw + 1.9 * high, 2.1 * high];
  const items: Pic['items'] = [];
  const put = (pts: P2[], tone: Pic['items'][number]['tone'], shut = false): void => { for (const l of clip(pts, box, shut)) items.push({ pts: l, tone }); };
  const wideOf = (g: Gear): number => Math.min(3, Math.asin(Math.min(1, (3 * high) / g.ra)) + (4 * Math.PI) / g.n);
  const t2 = (2 * Math.PI) / q.n;
  put(body(p, [0, 0], 0, -wideOf(p), wideOf(p), Math.max(0, p.rf - 4 * high)), 'face', true);
  put(body(q, [a, 0], Math.PI + t2 / 2, Math.PI - wideOf(q), Math.PI + wideOf(q), Math.max(0, q.rf - 4 * high)), 'punch', true);
  const arcs = (pts: P2[], tone: 'was' | 'stop'): void => { for (const l of clip(pts, box, false)) for (let i = 1; i < l.length; i++) items.push({ pts: [l[i - 1]!, l[i]!], tone }); };
  arcs(circle([0, 0], p.rb, -1.5, 1.5, 4.2 * high), 'was');
  arcs(circle([a, 0], q.rb, Math.PI - 1.5, Math.PI + 1.5, 4.2 * high), 'was');
  if (!m.no) {
    // 두 기초원에 함께 닿는 선: 첫 기어에서 닿는 점에서 둘째 기어에서 닿는 점까지
    const [s, c] = [Math.sin(m.alpha), Math.cos(m.alpha)];
    arcs([[p.rb * c, p.rb * s], [a - q.rb * c, -q.rb * s]], 'stop');
    arcs(circle([0, 0], rw, -1.5, 1.5, 4.2 * high), 'stop');
    arcs(circle([a, 0], a - rw, Math.PI - 1.5, Math.PI + 1.5, 4.2 * high), 'stop');
  }
  return { items, box };
}
