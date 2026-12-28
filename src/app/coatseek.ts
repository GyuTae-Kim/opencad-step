/**
 * 칠할 넓이 워커가 함께 찾는 것(615차 — 순수, DOM 없음): 형상마다의 구멍과 거기 꽂을 마개, 끼움, 체결 부품. 구멍 표 · 끼움 표 · 체결 부품 표와 같은 셈을 부른다
 */
import { shapeKind } from '../facekind';
import type { CoatAsk, CoatResult, CoatShape } from './coat';
import { type FastenResult, findFasteners } from './fasten';
import { across, cross, dot, findFits, type FitResult, sub, unit, type V3 } from './fits';
import { findHoles, type Hole } from './holes';

/** 구멍 하나의 마개가 막는 면들과 깊이(형상의 단위) */
export interface Plug {
  faces: number[];
  deep: number;
}
/** 핀이 끼워진 장공의 벽(616차): 두 반원 벽과 그 사이의 평평한 벽(형상의 면 번호)과 폭 · 온 길이 · 깊이(형상의 단위) */
export interface SlotWall {
  faces: number[];
  wide: number;
  long: number;
  deep: number;
}
export interface CoatFound {
  coat: CoatResult;
  /** fits.list의 차례대로. 장공에 끼운 것이 아니거나 평평한 벽을 찾지 못하면 null */
  slots: (SlotWall | null)[];
  holes: { list: Hole[]; plugs: (Plug | null)[] }[];
  fits: FitResult;
  bolts: FastenResult;
}
export function seekCoat(ask: CoatAsk, coat: CoatResult): CoatFound {
  const holes = ask.shapes.map((s) => {
    const { holes: list } = findHoles(s);
    return { list, plugs: list.map((x) => plugOf(s, x)) };
  });
  const fits = findFits(ask.shapes, ask.seats);
  const known = new Map<string, SlotWall | null>();
  const slots = fits.list.map((x): SlotWall | null => {
    if (x.kind !== 'pin' || !(x.slot & 2)) return null;
    const { shape } = ask.seats[x.b]!;
    const key = `${shape} ${x.fb.join()}`;
    let had = known.get(key);
    if (had === undefined) known.set(key, (had = slotWall(ask.shapes[shape]!, x.fb)));
    return had;
  });
  return { coat, holes, fits, slots, bolts: findFasteners(ask.shapes, ask.seats) };
}

/** 두 반원 벽 사이의 평평한 벽: 두 축을 잇는 선에서 옆으로 반지름만큼 떨어져 그 선과 나란하고, 두 축 사이 · 벽의 높이 안에 든 평면. 양쪽에 다 있어야 장공으로 읽는다 */
export function slotWall(s: CoatShape, ends: readonly number[]): SlotWall | null {
  const { positions: P, indices: I, triStart, params } = s;
  const v3 = (f: number, k: number): V3 => [params[f * 8 + k]!, params[f * 8 + k + 1]!, params[f * 8 + k + 2]!];
  const first = ends[0]!;
  const [r, a, o] = [params[first * 8]!, unit(v3(first, 2)), v3(first, 5)];
  const off = ends.map((f) => across(sub(v3(f, 5), o), a)).reduce((m, v) => (dot(v, v) > dot(m, m) ? v : m), [0, 0, 0] as V3);
  const [dist, u] = [Math.sqrt(dot(off, off)), unit(off)];
  if (!(dist > 0)) return null;
  const side = cross(a, u);
  /** 면이 두 축을 잇는 쪽 · 옆 · 축에서 차지하는 처음과 끝 */
  const span = (f: number): [number, number][] => {
    const out: [number, number][] = [u, side, a].map(() => [Infinity, -Infinity]);
    for (let t = triStart[f]! * 3; t < triStart[f + 1]! * 3; t++) {
      const v = (I ? I[t]! : t) * 3;
      const q: V3 = [P[v]! - o[0], P[v + 1]! - o[1], P[v + 2]! - o[2]];
      [u, side, a].forEach((d, k) => (out[k] = [Math.min(out[k]![0], dot(q, d)), Math.max(out[k]![1], dot(q, d))]));
    }
    return out;
  };
  const tol = 1e-3 * r;
  const high = ends.map((f) => span(f)[2]!).reduce((m, v) => [Math.min(m[0], v[0]), Math.max(m[1], v[1])] as [number, number]);
  const flat: [number[], number[]] = [[], []];
  for (let f = 0; f < s.kinds.length; f++) {
    if (triStart[f + 1]! <= triStart[f]! || shapeKind(s, f, s.faceNames) !== 'plane') continue;
    const [l, w, h] = span(f) as [[number, number], [number, number], [number, number]];
    if (w[1] - w[0] > tol || Math.abs(Math.abs(w[0]) - r) > tol || l[0] < -tol || l[1] > dist + tol || h[0] < high[0] - tol || h[1] > high[1] + tol) continue;
    flat[w[0] < 0 ? 0 : 1].push(f);
  }
  return flat[0].length && flat[1].length ? { faces: [...ends, ...flat[0], ...flat[1]], wide: 2 * r, long: dist + 2 * r, deep: high[1] - high[0] } : null;
}

/** 구멍 하나에 마개를 꽂으면 막히는 면들: 가장 가는 벽과, 막힌 구멍이면 그 뒤의 바닥까지. 여는 쪽의 모따기와 넓은 자리는 넣지 않는다 */
export function plugOf(s: CoatShape, x: Hole): Plug | null {
  const { positions: P, indices: I, triStart, params } = s;
  const from = x.mouths[0]?.at;
  if (!from) return null;
  const spans = x.faces.map((f) => {
    let [near, far] = [Infinity, -Infinity];
    for (let t = triStart[f]! * 3; t < triStart[f + 1]! * 3; t++) {
      const v = (I ? I[t]! : t) * 3;
      const h = -((P[v]! - from[0]) * x.out[0] + (P[v + 1]! - from[1]) * x.out[1] + (P[v + 2]! - from[2]) * x.out[2]);
      [near, far] = [Math.min(near, h), Math.max(far, h)];
    }
    return { f, near, far };
  });
  const tol = 1e-4 * x.d;
  const main = spans.filter(({ f }) => shapeKind(s, f, s.faceNames) === 'cylinder' && Math.abs(params[f * 8]! - x.d / 2) < tol);
  if (!main.length) return null;
  const [top, end] = [main.reduce((n, v) => Math.min(n, v.near), Infinity), main.reduce((n, v) => Math.max(n, v.far), -Infinity)];
  if (x.through && sleeve(s, x, end - top)) return null;
  return { faces: spans.filter((v) => v.near > top - tol && (!x.through || v.far < end + tol)).map((v) => v.f), deep: end - top };
}
/** 관의 안쪽인지: 한 축에 볼록한 원기둥이 있고 그 길이가 구멍의 반을 넘으며 두께가 바깥 반지름의 반보다 얇다. 소재에 있던 것이라 나사인지 묻지 않는다 */
function sleeve(s: CoatShape, x: Hole, long: number): boolean {
  const { positions: P, indices: I, triStart, params } = s;
  const o = x.mouths[0]!.at;
  for (let f = 0; f < s.kinds.length; f++) {
    const r = params[f * 8]!;
    if (triStart[f + 1]! <= triStart[f]! || shapeKind(s, f, s.faceNames) !== 'cylinder' || r <= 0.505 * x.d || x.d < r) continue;
    const a = [2, 3, 4].map((k) => params[f * 8 + k]!);
    const w = [5, 6, 7].map((k, i) => params[f * 8 + k]! - o[i]!);
    const h = w.reduce((n, v, k) => n + v * a[k]!, 0);
    if (Math.abs(a.reduce((n, v, k) => n + v * x.out[k]!, 0)) < 1 - 1e-6 || Math.hypot(...w.map((v, k) => v - h * a[k]!)) > 1e-3 * r) continue;
    let [lo, hi] = [Infinity, -Infinity];
    for (let t = triStart[f]! * 3; t < triStart[f + 1]! * 3; t++) {
      const v = (I ? I[t]! : t) * 3;
      const z = P[v]! * a[0]! + P[v + 1]! * a[1]! + P[v + 2]! * a[2]!;
      [lo, hi] = [Math.min(lo, z), Math.max(hi, z)];
    }
    // 볼록한 것만: 넓은 자리(카운터보어)의 벽은 축을 본다
    const [p, q, k] = [0, 1, 2].map((c) => { const v = (I ? I[triStart[f]! * 3 + c]! : triStart[f]! * 3 + c) * 3; return [P[v]! - params[f * 8 + 5]!, P[v + 1]! - params[f * 8 + 6]!, P[v + 2]! - params[f * 8 + 7]!] as V3; }) as [V3, V3, V3];
    if (hi - lo > long / 2 && dot(cross(sub(q, p), sub(k, p)), across(p, unit(a as V3))) > 0) return true;
  }
  return false;
}
