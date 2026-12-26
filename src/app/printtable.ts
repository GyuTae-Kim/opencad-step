/**
 * 3D 프린트 표의 줄(605차 — 순수, DOM 없음): 잰 것(print.ts)을 부품의 형상마다 한 줄로, 놓는 쪽들을 사람이 앞세운 것의 차례로. 출력판에 드는지와 한 판에 몇 개인지, 고른 자세로 부품을 돌리는 행렬도 여기서 셈한다.
 * 제품 탭의 표(printview.ts)와 저장하는 파일(printpaper.ts)이 함께 쓴다
 *
 * - 서지 못하는 자세(무게중심이 바닥 밖)와 닿는 면이 없는 자세는 무엇을 앞세우든 뒤에 놓는다
 * - 판에 드는지는 바닥에 비친 볼록 테두리를 모든 각으로 돌려 본 것이다. 한 판에 놓는 수는 그 테두리를 두른 네모를 줄지어 놓은 어림이다
 */
import type { Mesh3d } from 'opencad-viewer3d/types';
import type { FitSide } from './fittable';
import { floorAxes, type Pose, type PrintAnswer, type PrintResult } from './print';

type V3 = [number, number, number];
type P2 = [number, number];
/** 앞세울 것: 받침이 적게 · 낮게 · 겉면의 층 계단이 작게 */
export type Aim = 'hold' | 'low' | 'fine';
export interface PrintRow {
  no: number;
  sides: FitSide[];
  ids: string[];
  r: PrintResult;
}
/** 출력판(장면 단위). 넣지 않은 것은 null */
export interface Plate {
  w: number | null;
  d: number | null;
  h: number | null;
  /** 부품 사이 */
  gap: number;
}

export function printRows(result: readonly PrintAnswer[], ids: readonly string[], shapeOf: readonly number[], side: ReadonlyMap<string, FitSide>, nameOf: (id: string) => string): { rows: PrintRow[]; mesh: number } {
  const by = new Map<number, PrintRow>();
  let mesh = 0;
  ids.forEach((id, i) => {
    const r = result[shapeOf[i]!]!;
    if ('why' in r) {
      mesh++;
      return;
    }
    const own = side.get(id) ?? { no: null, name: nameOf(id), body: 0 };
    const had = by.get(shapeOf[i]!);
    if (!had) {
      by.set(shapeOf[i]!, { no: 0, sides: [own], ids: [id], r });
      return;
    }
    had.ids.push(id);
    if (!had.sides.some((s) => s.no === own.no && s.name === own.name && s.body === own.body)) had.sides.push(own);
  });
  const rank = (s: FitSide): number => (s.no ?? 1e9) + s.body / 1e4;
  const rows = [...by.values()];
  for (const x of rows) x.sides.sort((p, q) => rank(p) - rank(q));
  rows.sort((p, q) => rank(p.sides[0]!) - rank(q.sides[0]!));
  rows.forEach((x, i) => (x.no = i + 1));
  return { rows, mesh };
}

/** 닿는 면이 있고 무게중심이 그 안에 있는지 */
export const stands = (p: Pose): boolean => p.touch > 0 && p.stand > 0;
/** 놓는 쪽들을 앞세운 것의 차례로 */
export function ranked(poses: readonly Pose[], aim: Aim): Pose[] {
  const most = (k: 'hold' | 'over' | 'high' | 'stair'): number => 1e-6 * poses.reduce((m, p) => Math.max(m, p[k]), 0);
  const keys = ({ hold: ['hold', 'over', 'high'], low: ['high', 'hold', 'over'], fine: ['stair', 'over', 'hold'] } as const)[aim];
  const near = keys.map(most);
  const poor = (p: Pose): number => (p.touch > 0 ? (p.stand > 0 ? 0 : 1) : 2);
  return [...poses].sort((p, q) => {
    const d = poor(p) - poor(q);
    if (d) return d;
    // 같은 값은 좌표의 끝자리에 기대지 않게
    for (const [i, k] of keys.entries()) if (Math.abs(p[k] - q[k]) > near[i]!) return p[k] - q[k];
    return q.touch - p.touch;
  });
}
/** 층의 수: 나눠떨어지는 높이가 좌표의 끝자리 때문에 하나 늘지 않게 */
export const layers = (high: number, layer: number): number => Math.max(1, Math.ceil(high / layer - 1e-4));

const pairs = (foot: readonly number[]): P2[] => Array.from({ length: foot.length / 2 }, (_, i) => [foot[i * 2]!, foot[i * 2 + 1]!]);
/** 테두리를 t만큼 돌린 것을 두른 네모의 너비와 높이 */
function boxAt(foot: readonly P2[], t: number): P2 {
  const [c, s] = [Math.cos(t), Math.sin(t)];
  let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const [x, y] of foot) {
    const [u, v] = [x * c - y * s, x * s + y * c];
    if (u < x0) x0 = u;
    if (u > x1) x1 = u;
    if (v < y0) y0 = v;
    if (v > y1) y1 = v;
  }
  return [x1 - x0, y1 - y0];
}
/**
 * 볼록 테두리가 w × d의 네모에 드는 각들. 너비와 높이는 테두리의 변이 축과 나란해지는 각들 사이에서 저마다 한 꺾임의 사인이므로, 그 각들과 너비가 w · 높이가 d가 되는 각만 보면 된다.
 * 일의 양: 테두리 점의 수의 제곱
 */
export function anglesIn(foot: readonly number[], w: number, d: number): number[] {
  const pts = pairs(foot);
  const slack = 1e-6 * (w + d);
  const turns = [0, Math.PI / 2, Math.PI];
  pts.forEach(([x, y], i) => {
    const [u, v] = pts[(i + 1) % pts.length]!;
    const t = Math.atan2(v - y, u - x);
    for (let k = 0; k < 4; k++) turns.push((((k * Math.PI) / 2 - t) % Math.PI) + (((k * Math.PI) / 2 - t) % Math.PI < 0 ? Math.PI : 0));
  });
  const marks = [...new Set(turns.map((t) => Math.min(Math.PI, Math.max(0, t))))].sort((p, q) => p - q);
  const all = [...marks];
  for (let i = 1; i < marks.length; i++) {
    const [a, b] = [marks[i - 1]!, marks[i]!];
    if (b - a < 1e-9) continue;
    const [p, q] = [boxAt(pts, a + (b - a) * 0.25), boxAt(pts, a + (b - a) * 0.75)];
    const [ta, tb] = [a + (b - a) * 0.25, a + (b - a) * 0.75];
    for (const [k, most] of [[0, w], [1, d]] as const) {
      // v(t) = A cos t + B sin t
      const det = Math.sin(tb - ta);
      if (Math.abs(det) < 1e-12) continue;
      const [A, B] = [(p[k] * Math.sin(tb) - q[k] * Math.sin(ta)) / det, (q[k] * Math.cos(ta) - p[k] * Math.cos(tb)) / det];
      const R = Math.hypot(A, B);
      if (!(R >= most)) continue;
      const [mid, off] = [Math.atan2(B, A), Math.acos(most / R)];
      for (const t of [mid + off, mid - off]) for (const s of [t, t + Math.PI, t - Math.PI, t + 2 * Math.PI]) if (s > a && s < b) all.push(s);
    }
  }
  return all.filter((t) => {
    const [u, v] = boxAt(pts, t);
    return u <= w + slack && v <= d + slack;
  }).sort((p, q) => p - q);
}
/** 판에 드는지(높이까지)와, 네모로 줄지어 놓을 때 가장 많이 놓는 각과 그 수. 판의 가로와 세로를 넣지 않았으면 null */
export function onPlate(p: Pose, { w, d, h, gap }: Plate): { fits: boolean; tall: boolean; many: number; turn: number } | null {
  if (w === null || d === null) return null;
  const tall = h !== null && p.high > h * (1 + 1e-9);
  const pts = pairs(p.foot);
  const all = anglesIn(p.foot, w, d);
  let [many, turn] = [0, 0];
  for (const t of all) {
    const [u, v] = boxAt(pts, t);
    const n = Math.floor((w + gap) / (u + gap) + 1e-6) * Math.floor((d + gap) / (v + gap) + 1e-6);
    // 같은 수면 덜 돌리는 쪽
    if (n > many || (n === many && Math.min(t, Math.PI - t) < Math.min(turn, Math.PI - turn) - 1e-9)) [many, turn] = [n, t];
  }
  return { fits: all.length > 0 && !tall, tall, many: tall ? 0 : Math.max(many, all.length ? 1 : 0), turn };
}

/** 그물을 고른 자세로 돌리는 행렬(열 우선): 바닥이 z = 0, 가운데가 원점. 거울에 비친 자리도 그 모습 그대로다. turn은 판에 맞게 더 돌리는 각 */
export function poseMatrix(m: Mesh3d, p: Pose, turn = 0): number[] {
  const M = m.matrix ? Array.from(m.matrix) : [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const way = (v: V3): V3 => {
    const w = [0, 1, 2].map((k) => M[k]! * v[0] + M[k + 4]! * v[1] + M[k + 8]! * v[2]) as V3;
    const l = Math.hypot(...w) || 1;
    return w.map((c) => c / l) as V3;
  };
  const up = way(p.d).map((c) => 0 - c) as V3;
  const x = way(floorAxes(p.d)[0]);
  const y: V3 = [up[1] * x[2] - up[2] * x[1], up[2] * x[0] - up[0] * x[2], up[0] * x[1] - up[1] * x[0]];
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const rows = [x.map((v, k) => v * c - y[k]! * s), x.map((v, k) => v * s + y[k]! * c), up];
  const out = new Array<number>(16).fill(0);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) out[j * 4 + i] = [0, 1, 2].reduce((n, k) => n + rows[i]![k]! * M[j * 4 + k]!, 0);
  out[15] = 1;
  const [lo, hi]: [V3, V3] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  for (let i = 0; i < m.positions.length; i += 3) {
    const q = [0, 1, 2].map((c) => m.positions[i + c]! + (m.origin?.[c] ?? 0));
    for (let k = 0; k < 3; k++) {
      const v = out[k]! * q[0]! + out[4 + k]! * q[1]! + out[8 + k]! * q[2]! + out[12 + k]!;
      if (v < lo[k]!) lo[k] = v;
      if (v > hi[k]!) hi[k] = v;
    }
  }
  out[12] = out[12]! - (lo[0] + hi[0]) / 2;
  out[13] = out[13]! - (lo[1] + hi[1]) / 2;
  out[14] = out[14]! - lo[2];
  return out;
}
/** 거울에 비친 자리면 바닥의 테두리도 비친 것으로 */
export function footOf(m: Mesh3d, p: Pose): Pose {
  const M = m.matrix;
  const flip = !!M && M[0]! * (M[5]! * M[10]! - M[9]! * M[6]!) - M[4]! * (M[1]! * M[10]! - M[9]! * M[2]!) + M[8]! * (M[1]! * M[6]! - M[5]! * M[2]!) < 0;
  return flip ? { ...p, foot: p.foot.map((v, i) => (i % 2 ? 0 - v : v)) } : p;
}
