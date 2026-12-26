/**
 * 공차 쌓기의 그림을 어디서 자를지와 화살표의 자리(600차 — 순수, DOM 없음. 공차 쌓기 조각): 사슬의 면들을 가장 많이 지나는 평면을 고르고, 면마다 번호를 붙일 자리를 찾는다. 그리는 것은 stackpaper.ts다.
 *
 * - 평면은 틈의 방향을 담는다: 화살표가 종이에 실제 길이로 눕는다. 둥근 면은 축을 지나게 자른다(축에서 벗어나 자르면 구멍이 좁아 보인다)
 * - 한 평면으로 모두 지날 수 없으면 지나지 않은 면을 돌려준다. 화살표의 자리는 그래도 맞다: 틈의 방향으로 잰 자리만 쓴다
 *
 * 일의 양: 방향의 수(열둘까지) × 사슬의 면의 삼각형, 방향마다 면의 수의 제곱
 */
import type { V3 } from '../math';
import { type Body1, corners, readFace, type Seen } from './stackface';

const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const EVEN = 1e-5;
/** 견줄 방향의 수 */
const MOST = 12;

export interface CutAt {
  normal: V3;
  offset: number;
  /** 면마다 이 평면이 지나는 토막들(두 점씩). 지나지 않으면 빈 것 */
  cuts: [V3, V3][][];
}
/** 삼각형들이 평면을 지나는 토막 */
export function crossings(tris: readonly V3[], normal: V3, offset: number): [V3, V3][] {
  const out: [V3, V3][] = [];
  for (let i = 0; i < tris.length; i += 3) {
    const pts: V3[] = [];
    for (let k = 0; k < 3; k++) {
      const [a, b] = [tris[i + k]!, tris[i + ((k + 1) % 3)]!];
      const [p, q] = [dot(a, normal) - offset, dot(b, normal) - offset];
      if (p < 0 === q < 0) continue;
      const t = p / (p - q);
      pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
    }
    if (pts.length === 2) out.push([pts[0]!, pts[1]!]);
  }
  return out;
}

/** 사슬의 면들을 가장 많이 지나는 평면들(방향마다 하나, 지나는 수가 같은 것끼리). w는 틈의 방향(단위) */
export function pickPlanes(bodies: readonly Body1[], picks: readonly Seen[], w: V3, names: readonly string[]): CutAt[] {
  const by = new Map(bodies.map((b) => [b.mesh.id, b]));
  const tris = picks.map((p) => corners(by.get(p.mesh)!, p.face));
  const dirs: V3[] = [];
  const add = (v: V3): void => {
    const d = dot(v, w);
    const p: V3 = [v[0] - w[0] * d, v[1] - w[1] * d, v[2] - w[2] * d];
    const l = Math.hypot(...p);
    if (!(l > 0.05) || dirs.length >= MOST) return;
    const u: V3 = [p[0] / l, p[1] / l, p[2] / l];
    if (!dirs.some((x) => Math.abs(dot(x, u)) > 1 - 1e-9)) dirs.push(u);
  };
  const axes = picks.flatMap((p) => (p.use.kind === 'round' && p.use.dir ? [p.use.dir] : []));
  for (const a of axes) add(cross(a, w));
  // 비스듬히 놓은 조립은 그 부품의 벽을 따라
  const parts = new Set(picks.map((p) => p.use.part));
  for (const b of bodies) {
    if (!parts.has(b.part) || dirs.length >= MOST) continue;
    for (let f = 0; f + 1 < b.table.triStart.length && dirs.length < MOST; f++) {
      const x = readFace(b, f, names);
      if (x?.use.kind === 'plane' && Math.abs(dot(x.use.dir!, w)) < EVEN) add(x.use.dir!);
    }
  }
  for (const v of [[1, 0, 0], [0, 1, 0], [0, 0, 1]] as V3[]) add(v);
  for (const a of axes) add(a);

  const found = dirs.map((v) => {
    const range = picks.map((p, i): [number, number, boolean] => {
      // 축을 담는 평면은 축을 지나야 한다
      if (p.use.kind === 'round' && (!p.use.dir || Math.abs(dot(p.use.dir, v)) < EVEN)) return [dot(p.use.at, v), dot(p.use.at, v), true];
      let [lo, hi] = [Infinity, -Infinity];
      for (const q of tris[i]!) [lo, hi] = [Math.min(lo, dot(q, v)), Math.max(hi, dot(q, v))];
      return [lo + 1e-3 * (hi - lo), hi - 1e-3 * (hi - lo), false];
    });
    const size = range.reduce((m, [lo, hi]) => Math.max(m, Math.abs(lo), Math.abs(hi)), 1e-9);
    const ends = [...new Set(range.flatMap(([lo, hi]) => [lo, hi]))].sort((a, b) => a - b);
    const tries = [...range.filter((r) => r[2]).map((r) => [r[0], 0] as const), ...ends.slice(1).map((e, i) => [(e + ends[i]!) / 2, e - ends[i]!] as const)];
    let best = { n: -1, wide: 0, normal: v, offset: ends[0]! };
    for (const [offset, wide] of tries) {
      const n = range.filter(([lo, hi, point]) => (point ? Math.abs(offset - lo) <= 1e-7 * size : offset > lo && offset < hi)).length;
      if (n > best.n || (n === best.n && wide > best.wide)) best = { n, wide, normal: v, offset };
    }
    return best;
  });
  const most = found.reduce((m, x) => Math.max(m, x.n), -1);
  return found.filter((x) => x.n === most).map(({ normal, offset }) => ({ normal, offset, cuts: picks.map((p, i) => cutOf(p, tris[i]!, normal, offset)) }));
}
/** 면 하나가 평면에 잘린 토막들. 축을 지나게 자른 둥근 면은 그 양쪽 벽(반으로 나눈 원기둥의 이음선이 평면에 놓이면 삼각형으로는 스치기만 한다) */
function cutOf(p: Seen, tris: readonly V3[], normal: V3, offset: number): [V3, V3][] {
  const { kind, at, dir, r = 0 } = p.use;
  if (kind === 'plane' || (dir && Math.abs(dot(dir, normal)) >= EVEN)) return crossings(tris, normal, offset);
  if (Math.abs(dot(at, normal) - offset) > 1e-6 * Math.max(1e-9, r)) return [];
  if (!dir) {
    const got = crossings(tris, normal, offset);
    if (got.length) return got;
    const u = cross(normal, Math.abs(normal[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0]);
    const l = Math.hypot(...u);
    const v = cross(normal, u);
    const on = (k: number): V3 => { const [c, s] = [(r / l) * Math.cos((k * Math.PI) / 24), (r / l) * Math.sin((k * Math.PI) / 24)]; return [at[0] + u[0] * c + v[0] * s, at[1] + u[1] * c + v[1] * s, at[2] + u[2] * c + v[2] * s]; };
    return Array.from({ length: 48 }, (_, k) => [on(k), on(k + 1)]);
  }
  const e = cross(dir, normal);
  let [lo, hi] = [Infinity, -Infinity];
  for (const q of tris) { const t = dot(q, dir) - dot(at, dir); [lo, hi] = [Math.min(lo, t), Math.max(hi, t)]; }
  return [r, -r].map((k): [V3, V3] => { const w = (t: number): V3 => [at[0] + dir[0] * t + e[0] * k, at[1] + dir[1] * t + e[1] * k, at[2] + dir[2] * t + e[2] * k]; return [w(lo), w(hi)]; });
}

/** 면 위의 점: 가장 넓은 삼각형의 가운데(3D 화살표가 서는 데) */
export function middle(tris: readonly V3[]): V3 {
  let [best, at] = [-1, tris[0]!];
  for (let i = 0; i < tris.length; i += 3) {
    const [a, b, c] = [tris[i]!, tris[i + 1]!, tris[i + 2]!];
    const area = Math.hypot(...cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]));
    if (area > best) [best, at] = [area, [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3]];
  }
  return at;
}

// ───────────────────────── 종이에 놓기 ─────────────────────────

/** 한 줄에 놓은 이름표들을 겹치지 않게 벌린다: 차례를 지키며 저마다 제자리에서 가장 적게 옮긴다. at은 오름차순 */
export function spreadOut(at: readonly number[], room: number, lo: number, hi: number): number[] {
  // 이웃끼리 닿으면 한 덩이로 묶어 그 평균에 둔다
  const lump: { sum: number; n: number }[] = [];
  at.forEach((v, i) => {
    lump.push({ sum: v - i * room, n: 1 });
    while (lump.length > 1) {
      const [a, b] = [lump[lump.length - 2]!, lump[lump.length - 1]!];
      if (a.sum / a.n <= b.sum / b.n) break;
      lump.splice(-2, 2, { sum: a.sum + b.sum, n: a.n + b.n });
    }
  });
  const top = hi - (at.length - 1) * room;
  let i = 0;
  return lump.flatMap(({ sum, n }) => Array.from({ length: n }, () => Math.min(Math.max(sum / n, lo), Math.max(lo, top)) + i++ * room));
}
/** 구간들(차례대로)을 겹치지 않는 줄에: 앞의 것부터 처음 드는 줄로 */
export function rowsFor(spans: readonly (readonly [number, number])[], air: number): number[] {
  const rows: (readonly [number, number])[][] = [];
  return spans.map((s) => {
    const free = rows.findIndex((r) => r.every((o) => s[0] >= o[1] + air || s[1] <= o[0] - air));
    if (free >= 0) {
      rows[free]!.push(s);
      return free;
    }
    return rows.push([s]) - 1;
  });
}
