/**
 * 앞 판과 달라진 부품의 도면(595차 — 순수, DOM 없음. 투영도 워커 조각): 같은 방향 · 같은 자리에서 본 앞 판의 그림을 함께 셈해, 앞 판에만 있는 선과 달라진 데, 치수와 구멍 표의 앞 값을 찾는다.
 *
 * - 무엇이 바뀌었는지는 견주기(facediff.ts)가 정한 줄이다. 여기서는 그 줄의 면이 어느 그림의 어디에 보이는지만 찾는다: 두 그림의 선을 서로 빼고(cover), 남은 선 가운데 그 면의 테두리에 놓인 것
 * - 보이는 선이 달라진 그림에 구름을 두른다. 숨은 선만 달라졌으면 그것을 지나는 단면을 더해 보고(부탁했을 때), 안 되면 숨은 선에, 그래도 없으면 그 면이 가장 넓게 보이는 그림에. 모두 안 되면 표에 보이지 않는다고 적는다
 * - 치수의 앞 값은 앞 판의 그림을 같은 셈으로 잰 것이다. 구멍은 같은 축에 있거나 견주기가 옮겨졌다고 한 것끼리 짝이고, 표에는 적힌 글이 달라진 것만 앞 값을 적는다
 *
 * 일의 양: 그림마다 앞 판의 투영 한 번과, 두 판의 선 토막 수에 비례하는 뺄셈. 달라진 부품에서만 셈한다
 */
import type { FaceSurfacePayload } from '../facesurf';
import { faceLoops, reachOf } from './comparedraw';

import type { HoleRow, HoleSeat, V3 } from './holetable';
import { type Ground, groundOf } from './cutdims';
import { type HoleAsk, LEADER, type Sheet, WRITING } from './holesheet';
import { extremes, type P2, type Seg } from './outline';
import { chords, type ViewFrame } from './project';
import type { ProjectRequest } from './projectdxf';
import type { ChangeLine } from './revisejob';
import type { CutPart } from './sectioncut';
import { hullOf } from './stock';

/** 앞 판의 부품(지금 부품과 같은 좌표로 옮긴 것)과 달라진 것들 */
export interface WasAsk extends Pick<ProjectRequest, 'parts' | 'faces' | 'edges' | 'names'> {
  holes?: HoleAsk;
  surfaces: FaceSurfacePayload | null;
  lines: ChangeLine[];
}
export type Box4 = [number, number, number, number];
const NONE: Box4 = [Infinity, Infinity, -Infinity, -Infinity];
export const hull = (pts: readonly P2[]): Box4 => pts.reduce<Box4>((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [...NONE]);
/** 닫은 둘레 */
const wrap = (l: readonly P2[]): P2[] => [...l, ...l.slice(0, 1)];
const both = (a: readonly number[], b: readonly number[]): Box4 => [Math.min(a[0]!, b[0]!), Math.min(a[1]!, b[1]!), Math.max(a[2]!, b[2]!), Math.max(a[3]!, b[3]!)];
const dot = (a: readonly number[], b: readonly number[]): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;

// ───────────────────────── 선끼리 빼기 ─────────────────────────

/** 선 토막들을 칸에 담아 둔 것 */
class Net {
  private readonly cells = new Map<string, [P2, P2][]>();
  constructor(private readonly cell: number) {}
  private walk(a: P2, b: P2, visit: (key: string) => void): void {
    const n = Math.max(1, Math.ceil((Math.hypot(b[0] - a[0], b[1] - a[1]) / this.cell) * 2));
    let last = '';
    for (let k = 0; k <= n; k++) {
      const key = `${Math.floor((a[0] + ((b[0] - a[0]) * k) / n) / this.cell)} ${Math.floor((a[1] + ((b[1] - a[1]) * k) / n) / this.cell)}`;
      if (key !== last) visit((last = key));
    }
  }
  add(a: P2, b: P2): void {
    const x: [P2, P2] = [a, b];
    this.walk(a, b, (key) => {
      const had = this.cells.get(key);
      if (had) had.push(x);
      else this.cells.set(key, [x]);
    });
  }
  /** a에서 b까지 지나는 칸과 그 이웃의 토막들 */
  near(a: P2, b: P2): Set<[P2, P2]> {
    const out = new Set<[P2, P2]>();
    const seen = new Set<string>();
    this.walk(a, b, (key) => {
      const [i, j] = key.split(' ').map(Number) as P2;
      for (const di of [-1, 0, 1])
        for (const dj of [-1, 0, 1]) {
          const k = `${i + di} ${j + dj}`;
          if (seen.has(k)) continue;
          seen.add(k);
          for (const x of this.cells.get(k) ?? []) out.add(x);
        }
    });
    return out;
  }
}
/** 토막을 처짐이 tol보다 작은 점들로 */
const pointsOf = (s: Seg, tol: number): P2[] => (s.kind === 'line' ? [s.a, s.b] : s.kind === 'poly' ? s.pts : chords(s, tol));
export function netOf(list: readonly Seg[], tol: number, size: number): Net {
  const net = new Net(Math.max(size / 100, tol * 4));
  for (const s of list) {
    const pts = pointsOf(s, tol / 4);
    for (let i = 1; i < pts.length; i++) net.add(pts[i - 1]!, pts[i]!);
  }
  return net;
}
/** 점 p가 토막 q에서 tol 안이고 방향 d와 나란한지(slant는 각의 사인) */
const on = (p: P2, d: P2, [a, b]: readonly [P2, P2], tol: number, slant: number): boolean => {
  const [x, y] = [b[0] - a[0], b[1] - a[1]];
  const l = Math.hypot(x, y);
  if (!(l > 0) || Math.abs(d[0] * y - d[1] * x) > slant * l) return false;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / (l * l)));
  return Math.hypot(p[0] - a[0] - x * t, p[1] - a[1] - y * t) <= tol;
};
/** s에서 net에 놓인(within) 데나 놓이지 않은 데만. 3·tol보다 짧은 조각은 버린다 */
export function pick(s: Seg, net: Net, tol: number, within: boolean, slant = 0.1): Seg[] {
  const pts = pointsOf(s, tol / 4);
  const n = pts.length - 1;
  /** 남는 구간들(0 ~ n) */
  const keep: P2[] = [];
  let whole = 0;
  for (let i = 0; i < n; i++) {
    const [p, q] = [pts[i]!, pts[i + 1]!];
    const [dx, dy] = [q[0] - p[0], q[1] - p[1]];
    const l = Math.hypot(dx, dy);
    if (!(l > 0)) continue;
    whole += l;
    const d: P2 = [dx / l, dy / l];
    const near = [...net.near(p, q)];
    const cuts = new Set([0, 1]);
    for (const e of near)
      for (const v of e) {
        const t = ((v[0] - p[0]) * d[0] + (v[1] - p[1]) * d[1]) / l;
        if (t > 0 && t < 1 && Math.abs((v[0] - p[0]) * d[1] - (v[1] - p[1]) * d[0]) <= tol) cuts.add(t);
      }
    const ts = [...cuts].sort((a, b) => a - b);
    for (let k = 1; k < ts.length; k++) {
      const m = (ts[k - 1]! + ts[k]!) / 2;
      const mid: P2 = [p[0] + dx * m, p[1] + dy * m];
      if (near.some((e) => on(mid, d, e, tol, slant)) !== within) continue;
      const last = keep[keep.length - 1];
      if (last && last[1] >= i + ts[k - 1]! - 1e-9) last[1] = i + ts[k]!;
      else keep.push([i + ts[k - 1]!, i + ts[k]!]);
    }
  }
  if (!(whole > 0)) return [];
  const at = (t: number): P2 => {
    const i = Math.min(n - 1, Math.floor(t));
    const [p, q] = [pts[i]!, pts[i + 1]!];
    return [p[0] + (q[0] - p[0]) * (t - i), p[1] + (q[1] - p[1]) * (t - i)];
  };
  return keep.flatMap(([a, b]): Seg[] => {
    if (a <= 1e-9 && b >= n - 1e-9) return [s];
    const cut = [at(a), ...pts.slice(Math.floor(a) + 1, Math.ceil(b)), at(b)];
    if (cut.reduce((m, p, i) => (i ? m + Math.hypot(p[0] - cut[i - 1]![0], p[1] - cut[i - 1]![1]) : 0), 0) < 3 * tol) return [];
    if (s.kind === 'line') return [{ kind: 'line', a: cut[0]!, b: cut[cut.length - 1]! }];
    if (s.kind === 'conic') return [{ ...s, t0: s.t0 + ((s.t1 - s.t0) * a) / n, t1: s.t0 + ((s.t1 - s.t0) * b) / n }];
    return [{ kind: 'poly', pts: cut }];
  });
}

// ───────────────────────── 달라진 면이 보이는 데 ─────────────────────────

/** 그림 하나의 선들(그림의 좌표): 보이는 것과 숨은 것. solid는 단면이면 그림의 점 → 자른 평면의 점(세계) */
export interface Lines {
  shown: Seg[];
  hidden: Seg[];
  solid?: (p: P2) => V3;
}
export interface Mark {
  /** 몇째 그림에 */
  view: number;
  no: number;
  /** 거기서 달라진 토막마다의 상자(앞 판의 것과 지금 것) */
  boxes: Box4[];
}
/** 달라진 면 하나: 테두리(세계)와 삼각형들 */
interface Face {
  rims: V3[][];
  tris: () => [V3, V3, V3][];
}
/** 면들(세계). 번호가 -1이면 그 그물의 모든 면 */
function facesOf(parts: readonly CutPart[], refs: readonly (readonly [string, number])[]): Face[] {
  return parts.flatMap(({ mesh, faces }) => {
    if (!faces) return [];
    const own = refs.flatMap(([id, f]) => (id !== mesh.id ? [] : f >= 0 ? [f] : Array.from({ length: faces.kinds.length }, (_, i) => i)));
    const { positions: P, indices: I, matrix: M = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], origin: o = [0, 0, 0] } = mesh;
    const at = (t: number): V3 => {
      const i = 3 * (I ? I[t]! : t);
      const p = [P[i]! + o[0], P[i + 1]! + o[1], P[i + 2]! + o[2]];
      return [0, 1, 2].map((k) => M[k]! * p[0]! + M[k + 4]! * p[1]! + M[k + 8]! * p[2]! + M[k + 12]!) as V3;
    };
    if (!own.length) return [];
    const reach = reachOf(mesh);
    return [...new Set(own)].map((f): Face => ({ rims: faceLoops(mesh as never, faces.triStart, [f], reach), tris: () => Array.from({ length: faces.triStart[f + 1]! - faces.triStart[f]! }, (_, k) => [0, 1, 2].map((c) => at(3 * (faces.triStart[f]! + k) + c)) as [V3, V3, V3]) }));
  });
}
const rimsOf = (parts: readonly CutPart[], refs: readonly (readonly [string, number])[]): V3[][] => facesOf(parts, refs).flatMap((f) => f.rims);
/** 점에서 삼각형들까지의 거리가 tol 안인지 */
function touches(p: V3, tris: readonly (readonly [V3, V3, V3])[], tol: number): boolean {
  return tris.some(([a, b, c]) => {
    const [u, v, w] = [b, c, p].map((q) => [q[0] - a[0], q[1] - a[1], q[2] - a[2]] as V3) as [V3, V3, V3];
    const n: V3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(...n);
    if (!(l > 0) || Math.abs(dot(w, n)) > tol * l) return false;
    const [uu, uv, vv, wu, wv] = [dot(u, u), dot(u, v), dot(v, v), dot(w, u), dot(w, v)];
    const d = uv * uv - uu * vv;
    const [s, t] = [(uv * wv - vv * wu) / d, (uv * wu - uu * wv) / d];
    const pad = tol / Math.sqrt(Math.min(uu, vv));
    return s > -pad && t > -pad && s + t < 1 + pad;
  });
}
/** 꺾은선으로 적은 테두리가 진짜 곡선에서 벗어날 수 있는 만큼: 변마다 길이 × 꺾인 각 ÷ 8 */
function sagOf(loop: readonly V3[]): number {
  let most = 0;
  for (let i = 1; i + 1 < loop.length; i++) {
    const [p, q, r] = [loop[i - 1]!, loop[i]!, loop[i + 1]!];
    const [u, v] = [q.map((x, k) => x - p[k]!), r.map((x, k) => x - q[k]!)];
    const [a, b] = [Math.hypot(...u), Math.hypot(...v)];
    const turn = Math.acos(Math.max(-1, Math.min(1, dot(u, v) / (a * b || 1))));
    if (turn < 0.8) most = Math.max(most, (Math.max(a, b) * turn) / 8);
  }
  return most;
}
const flat = ({ X, Y }: Pick<ViewFrame, 'X' | 'Y'>, l: readonly V3[]): P2[] => l.map((p) => [dot(p, X), dot(p, Y)]);

/** 테두리에서 그 그림에 선 하나로 눌려 보이는 굽은 데(옆에서 본 구멍의 여는 자리). 본디 곧은 옆선은 넣지 않는다 */
function pressed(loop: readonly V3[], frame: Pick<ViewFrame, 'X' | 'Y'>, tol: number): P2[][] {
  const pts = flat(frame, loop);
  const out: P2[][] = [];
  let from = 0;
  let bent = false;
  const end = (to: number): void => {
    if (bent) out.push(pts.slice(from, to + 1));
    [from, bent] = [to, false];
  };
  for (let i = 1; i + 1 < pts.length; i++) {
    const [p, q, r] = [loop[i - 1]!, loop[i]!, loop[i + 1]!];
    const [u, v] = [q.map((x, k) => x - p[k]!), r.map((x, k) => x - q[k]!)] as [V3, V3];
    const [a, b] = [Math.hypot(...u), Math.hypot(...v)];
    const [[ux, uy], [vx, vy]] = [[pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]], [pts[i + 1]![0] - pts[i]![0], pts[i + 1]![1] - pts[i]![1]]] as [P2, P2];
    if (Math.abs(ux * vy - uy * vx) > tol * Math.max(Math.hypot(ux, uy), Math.hypot(vx, vy))) end(i);
    else if (dot(u, v) < a * b * (1 - 1e-9)) bent = true;
  }
  end(pts.length - 1);
  return out;
}

/** 두 판의 그림에서: 앞 판에만 있는 선(ghosts)과, 달라진 것마다 어느 그림에 구름을 두를지. seen은 번호마다 보이는 선에서 찾은 것(show) · 숨은 선에서(faint) · 찾지 못함(null) */
export interface Seen {
  ghosts: Seg[][];
  marks: Mark[];
  seen: ('show' | 'faint' | null)[];
  /** 번호마다 테두리(세계 — 앞 판의 것과 지금 것) */
  rims: V3[][][];
}
export function findMarks(lines: readonly ChangeLine[], frames: readonly Pick<ViewFrame, 'X' | 'Y'>[], now: readonly Lines[], old: readonly Lines[], parts: readonly CutPart[], oldParts: readonly CutPart[], grain: number): Seen {
  const sizes = now.map((v, i) => { const b = hull([...v.shown, ...old[i]!.shown].flatMap(extremes)); return Math.hypot(b[2] - b[0], b[3] - b[1]) || 1; });
  const tols = sizes.map((s) => Math.max(grain, s * 1e-5));
  const diffs = now.map((v, i) => {
    const o = old[i]!;
    const [tol, size] = [tols[i]!, sizes[i]!];
    const [all, was] = [netOf([...v.shown, ...v.hidden], tol, size), netOf([...o.shown, ...o.hidden], tol, size)];
    const less = (l: readonly Seg[], net: Net): Seg[] => l.flatMap((s) => pick(s, net, tol, false));
    return { gone: less(o.shown, all), fresh: less(v.shown, was), dimGone: less(o.hidden, all), dimFresh: less(v.hidden, was), v };
  });
  /** 줄마다의 면들(어느 면인지 모르는 것은 비운다) */
  const plain = (x: V3[]): Face => ({ rims: [x], tris: () => [] });
  const owns = lines.map((l) => (l.what === 'shape' ? [] : l.loops ? [...l.loops.old, ...l.loops.now].map(plain) : [...facesOf(oldParts, l.old), ...facesOf(parts, l.now)]));
  /** 그림마다, 옆에서 보아 선 하나로 보이는 바뀐 평면들: 거기 놓인 달라진 선은 그 평면의 것이고, 그 평면에 난 구멍의 여는 자리가 아니다 */
  const edges = now.map((_, i) => {
    const { X, Y } = frames[i]!;
    const flats = lines.flatMap((l, k) => (l.what === 'plane' ? owns[k]!.filter((f) => f.rims.length > 0).filter((f) => { const b = hull(f.rims.flatMap((x) => flat(frames[i]!, x))); const far = Math.hypot(b[2] - b[0], b[3] - b[1]); return thinness(f.rims.flat(), X, Y) < 1e-4 * far; }) : []));
    return flats.length ? netOf(flats.flatMap((f) => f.rims.map((x): Seg => ({ kind: 'poly', pts: flat(frames[i]!, x) }))), tols[i]!, sizes[i]!) : null;
  });
  const marks: Mark[] = [];
  const rims: Seen['rims'] = [];
  const seen = lines.map((l, k): Seen['seen'][number] => {
    const own = owns[k]!;
    const loops = own.flatMap((f) => f.rims);
    rims.push(loops);
    /** 면째 바뀐 것(더해짐 · 빠짐 · 치수나 자리)은 토막이 아니라 그 면을 다 두른다 */
    const whole = !['rim', 'odd', 'back'].includes(l.op ?? '') && l.what !== 'faces' && l.what !== 'shape';
    const sag = loops.reduce((m, x) => Math.max(m, sagOf(x)), 0) * 1.5;
    const frontal = (f: Face, i: number): boolean => {
      const { X, Y } = frames[i]!;
      const n = [X[1] * Y[2] - X[2] * Y[1], X[2] * Y[0] - X[0] * Y[2], X[0] * Y[1] - X[1] * Y[0]];
      const deep = f.rims.flat().map((p) => dot(p, n));
      return deep.reduce((m, v) => Math.max(m, v), -Infinity) - deep.reduce((m, v) => Math.min(m, v), Infinity) < 1e-4 * sizes[i]!;
    };
    /** 그림 i에서 그 테두리에 놓인 토막들의 상자 */
    const hits = (i: number, all: readonly Seg[]): Box4[] => {
      const side = l.what === 'plane' ? null : edges[i]!;
      const list = side ? all.flatMap((s) => pick(s, side, tols[i]!, false)) : all;
      if (!list.length) return [];
      const tol = tols[i]! + sag;
      const { solid } = now[i]!;
      const boxes = list.map((s) => hull(extremes(s)));
      return own.flatMap((f) => {
        // 옮겨진 평면은 정면에서는 그대로 보인다: 거기 놓인 달라진 선은 다른 것이 바꾼 것이다
        if (l.what === 'plane' && !l.op && frontal(f, i)) return [];
        if (!f.rims.length) {
          // 온 공이나 고리(O링)는 테두리가 없다: 그 면이 차지한 상자 안의 달라진 선
          const all = hull(f.tris().flatMap((t) => flat(frames[i]!, t)));
          const pad = 0.02 * Math.hypot(all[2] - all[0], all[3] - all[1]) + tol;
          return boxes.some((b) => b[0] >= all[0] - pad && b[1] >= all[1] - pad && b[2] <= all[2] + pad && b[3] <= all[3] + pad) ? [all] : [];
        }
        const rim = f.rims.map((x) => flat(frames[i]!, x));
        const all4 = hull(rim.flat());
        // 구멍이 많은 판에서도 면마다 그 둘레의 선만 본다
        const near = list.filter((_, k) => { const b = boxes[k]!; return b[0] <= all4[2] + tol && b[2] >= all4[0] - tol && b[1] <= all4[3] + tol && b[3] >= all4[1] - tol; });
        if (!near.length) return [];
        // 둥근 벽은 옆에서 보면 테두리에 없는 두 옆선으로 보인다: 두 테두리를 두르는 볼록한 둘레의 변
        const net = netOf([...rim, ...(l.what === 'plane' ? [] : [wrap(hullOf(rim.flat()))])].map((pts): Seg => ({ kind: 'poly', pts })), tol, sizes[i]!);
        const got = near.flatMap((s) => pick(s, net, tol, true, 0.4));
        // 단면에서는 자른 윤곽이 면의 가운데를 지난다: 토막의 가운데가 그 면 위인지
        if (solid) {
          const tris = f.tris();
          for (const s of near) {
            const pts = pointsOf(s, tol);
            const k = (pts.length - 1) >> 1;
            const [p, q] = [pts[k]!, pts[k + 1]!];
            if (touches(solid([p[0] * 0.55 + q[0] * 0.45, p[1] * 0.55 + q[1] * 0.45]), tris, tol)) got.push(s);
          }
        }
        if (!got.length) return [];
        return [whole ? all4 : hull(got.flatMap((s) => pointsOf(s, tol)))];
      });
    };
    /** 옆에서 본 구멍의 여는 자리는 그 면의 변에 묻힌다: 거기 놓인 보이는 선이 달라진 것은 구멍이 아니라 그 면이 길어지거나 짧아진 것이다(615차). 단면에서는 여는 자리가 변을 끊으니 그대로 본다 */
    const bare = (i: number, all: readonly Seg[]): readonly Seg[] => {
      if (l.what !== 'hole' || now[i]!.solid || !all.length) return all;
      const lids = loops.flatMap((x) => pressed(x, frames[i]!, tols[i]!)).map((pts): Seg => ({ kind: 'poly', pts }));
      if (!lids.length) return all;
      const net = netOf(lids, tols[i]!, sizes[i]!);
      return all.flatMap((s) => pick(s, net, tols[i]!, false));
    };
    const put = (get: (d: (typeof diffs)[number], i: number) => readonly Seg[]): boolean => {
      const got = diffs.map((d, i): Mark => ({ view: i, no: k + 1, boxes: hits(i, get(d, i)) })).filter((m) => m.boxes.length);
      marks.push(...got);
      return got.length > 0;
    };
    // 어느 면인지 모르는 것은 달라진 선 모두
    if (l.what === 'shape') {
      const got = diffs.map((d, i): Mark => ({ view: i, no: k + 1, boxes: [...d.gone, ...d.fresh].map((s) => hull(pointsOf(s, tols[i]!))) })).filter((m) => m.boxes.length);
      marks.push(...got);
      return got.length ? 'show' : null;
    }
    if (put((d, i) => bare(i, [...d.gone, ...d.fresh]))) return 'show';
    if (put((d) => [...d.dimGone, ...d.dimFresh])) return 'faint';
    // 선이 달라질 만큼 바뀌지 않았으면(치수가 아주 조금) 그 면이 가장 넓게 보이는 그림에. 테두리가 모두 선으로만 보이는 그림(판을 옆에서 보면 구멍의 여는 자리가 판의 변에 묻힌다)은 뒤로
    const edgeOn = (i: number): boolean => loops.every((x) => { const b = hull(flat(frames[i]!, x)); return thinness(x, frames[i]!.X, frames[i]!.Y) < 1e-3 * Math.hypot(b[2] - b[0], b[3] - b[1]); });
    for (const key of ['shown', 'hidden'] as const) {
      const best = diffs.map((d, i): Mark => ({ view: i, no: k + 1, boxes: hits(i, d.v[key]) })).filter((m) => m.boxes.length).map((m) => ({ m, thin: !now[m.view]!.solid && edgeOn(m.view), b: m.boxes.reduce(both, NONE) })).sort((p, q) => Number(p.thin) - Number(q.thin) || size(q.b) - size(p.b))[0];
      if (!best) continue;
      marks.push(best.m);
      return key === 'shown' ? 'show' : 'faint';
    }
    return null;
  });
  return { ghosts: diffs.map((d) => d.gone), marks, seen, rims };
}
/** 점들이 한 직선에서 벗어난 만큼(그림에서): 가장 먼 두 점을 잇는 직선까지의 거리 */
function thinness(pts: readonly V3[], X: readonly number[], Y: readonly number[]): number {
  const l = pts.map((p): P2 => [dot(p, X), dot(p, Y)]);
  if (!l.length) return Infinity;
  const far = (o: P2): P2 => l.reduce((m, p) => (Math.hypot(p[0] - o[0], p[1] - o[1]) > Math.hypot(m[0] - o[0], m[1] - o[1]) ? p : m), l[0]!);
  const a = far(l[0]!);
  const b = far(a);
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return l.reduce((m, p) => Math.max(m, Math.abs((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) / d), 0);
}
const size = (b: readonly number[]): number => Math.hypot(b[2]! - b[0]!, b[3]! - b[1]!);

// ───────────────────────── 구멍 짝짓기 ─────────────────────────

export interface Bored {
  tag: string;
  row: HoleRow;
  seat: HoleSeat;
}
/** 구멍 자리의 축에서 점까지의 거리가 그 구멍의 벽이나 단과 같은 점이 있는지 */
function holds({ row, seat }: Bored, pts: readonly V3[]): boolean {
  const { at: [a], out, r } = seat as { at: V3[]; out: V3; r: number[] };
  const { hole } = row;
  const sizes = [hole.d / 2, ...r, ...hole.steps.map((s) => s.d / 2)];
  const long = hole.depth + hole.d;
  return pts.filter((p) => {
    const w = p.map((v, k) => v - a![k]!) as V3;
    const t = dot(w, out);
    const far = Math.hypot(...w.map((v, k) => v - out[k]! * t));
    return t < hole.d && t > -long && sizes.some((s) => Math.abs(far - s) < 0.02 * s);
  }).length > 2;
}
/** 지금 구멍마다 앞 판의 짝(없으면 null)과, 짝이 없는 앞 판의 구멍들 */
export function pairHoles(now: readonly Bored[], old: readonly Bored[], lines: readonly ChangeLine[], parts: readonly CutPart[], oldParts: readonly CutPart[], grain: number): { of: Map<string, Bored | null>; gone: Bored[] } {
  const of = new Map<string, Bored | null>();
  const left = new Set(old);
  const couple = (b: Bored, a: Bored): void => {
    of.set(b.tag, a);
    left.delete(a);
  };
  const mid = ({ seat, row }: Bored): V3 => { const q = seat.at[1] ?? seat.at[0]!.map((v, k) => v - seat.out[k]! * row.hole.depth); return seat.at[0]!.map((v, k) => (v + q[k]!) / 2) as V3; };
  const apart = (a: V3, b: V3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  // 1. 같은 축에 있는 것: 가장 가까운 것부터
  const lined = now.flatMap((b) =>
    old.flatMap((a) => {
      if (Math.abs(dot(a.seat.out, b.seat.out)) < 1 - 1e-8) return [];
      const w = b.seat.at[0]!.map((v, k) => v - a.seat.at[0]![k]!) as V3;
      const t = dot(w, a.seat.out);
      return Math.hypot(...w.map((v, k) => v - a.seat.out[k]! * t)) <= Math.max(grain * 4, 1e-4 * b.row.hole.d) ? [{ a, b, far: apart(mid(a), mid(b)) }] : [];
    }),
  );
  for (const { a, b, far } of lined.sort((p, q) => p.far - q.far)) if (left.has(a) && !of.has(b.tag) && far < a.row.hole.depth + b.row.hole.depth) couple(b, a);
  // 2. 견주기가 한 줄로 말한 것끼리(옮겨진 구멍)
  for (const l of lines) {
    if (l.what !== 'hole' || l.op) continue;
    const [p, q] = [rimsOf(oldParts, l.old).flat(), rimsOf(parts, l.now).flat()];
    const [A, B] = [[...left].filter((x) => holds(x, p)), now.filter((x) => !of.has(x.tag) && holds(x, q))];
    const list = B.flatMap((b) => A.map((a) => ({ a, b, far: apart(mid(a), mid(b)) }))).sort((x, y) => x.far - y.far);
    for (const { a, b } of list) if (left.has(a) && !of.has(b.tag)) couple(b, a);
  }
  for (const b of now) if (!of.has(b.tag)) of.set(b.tag, null);
  return { of, gone: [...left] };
}


// ───────────────────────── 구름 ─────────────────────────

/** 종이 mm: 달라진 것에서 구름까지(앞의 것부터 — 글에 걸리지 않는 첫 것), 물결 하나의 폭과 부푼 높이, 이보다 가까운 것은 한 구름에, 번호의 세모 높이와 글자 */
const PADS = [2.2, 3.2, 4.4, 1.4, 6];
const [WAVE, BULGE, JOIN, DELTA, DIGIT] = [4.5, 1, 12, 4.6, 2.2];
/** 숫자 하나의 너비(글자 높이의 배수) */
const GLYPH = 0.62;
/** 한 그림에서 한 번호의 구름이 이보다 많으면 하나로 두른다 */
const MANY = 6;
export interface Cloud {
  view: number;
  nos: number[];
  /** 달라진 것을 두른 상자(도면 좌표) */
  box: Box4;
}
/** 그림마다 구름들: 가까운 것끼리 모으고, 거의 같은 데를 두르는 것은 번호를 함께 적는다. go는 그림의 좌표 → 도면 */
export function cloudsOf(marks: readonly Mark[], go: (view: number, b: Box4) => Box4, paper: number): Cloud[] {
  const out: Cloud[] = [];
  for (const { view, no, boxes } of marks) {
    let list = boxes.map((b) => go(view, b));
    for (let grew = true; grew; ) {
      grew = false;
      const next: Box4[] = [];
      for (const b of list) {
        const i = next.findIndex((c) => b[0] - c[2] < JOIN * paper && c[0] - b[2] < JOIN * paper && b[1] - c[3] < JOIN * paper && c[1] - b[3] < JOIN * paper);
        if (i < 0) next.push(b);
        else [next[i], grew] = [both(next[i]!, b), true];
      }
      list = next;
    }
    if (list.length > MANY) list = [list.reduce(both)];
    for (const box of list) {
      const area = (b: readonly number[]): number => (b[2]! - b[0]! + 4 * paper) * (b[3]! - b[1]! + 4 * paper);
      const had = out.find((c) => c.view === view && (() => { const w: Box4 = [Math.max(c.box[0], box[0]), Math.max(c.box[1], box[1]), Math.min(c.box[2], box[2]), Math.min(c.box[3], box[3])]; return w[2] > w[0] - paper && w[3] > w[1] - paper && area([w[0], w[1], Math.max(w[0], w[2]), Math.max(w[1], w[3])]) > 0.7 * Math.max(area(c.box), area(box)); })());
      if (had) [had.box, had.nos] = [both(had.box, box), [...new Set([...had.nos, no])]];
      else out.push({ view, nos: [no], box });
    }
  }
  return out;
}
/** 상자를 두르는 물결(바깥으로 부푼 원호들) */
function waves([x0, y0, x1, y1]: Box4, paper: number): Seg[] {
  const out: Seg[] = [];
  const corners: P2[] = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  corners.forEach((p, i) => {
    const q = corners[(i + 1) % 4]!;
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const n = Math.max(1, Math.round(l / (WAVE * paper)));
    const c = l / n;
    const h = Math.min(BULGE * paper, c * 0.3);
    const r = (c * c) / (8 * h) + h / 2;
    const half = Math.asin(Math.min(1, c / (2 * r)));
    const d: P2 = [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
    // 왼쪽으로 도는 차례라 바깥은 오른쪽이다
    const out2: P2 = [d[1], -d[0]];
    for (let k = 0; k < n; k++) {
      const m: P2 = [p[0] + d[0] * c * (k + 0.5) + out2[0] * (h - r), p[1] + d[1] * c * (k + 0.5) + out2[1] * (h - r)];
      out.push({ kind: 'conic', c: m, u: [out2[0] * r, out2[1] * r], v: [d[0] * r, d[1] * r], t0: -half, t1: half });
    }
  });
  return out;
}
/** 구름과 번호를 놓는다. 이미 놓은 글에 걸리지 않게 폭을 고르고, 그래도 걸리는 물결은 뺀다. 번호의 세모는 구름의 바깥 빈 데에. boxes는 그림들의 상자(다른 그림 위에는 번호를 놓지 않는다) */
export function drawClouds(clouds: readonly Cloud[], art: readonly Seg[], bars: readonly (readonly [P2, P2])[], words: readonly (readonly number[])[], boxes: readonly (readonly number[])[], paper: number): { arcs: Seg[]; sheet: Sheet } {
  const g: Ground = groundOf(art, bars, words, { room: [-Infinity, -Infinity, Infinity, Infinity], shun: [], paper, dec: 0 });
  const { field } = g;
  const arcs: Seg[] = [];
  const sheet: Sheet = { words: [], lines: [], dots: [] };
  const small = (p: P2): P2 => [p[0] / paper, p[1] / paper];
  const meets = (s: Seg): boolean => { const pts = chords(s as never, 0.05 * paper).map(small); return pts.some((p, i) => i > 0 && field.hits(pts[i - 1]!, p, WRITING)); };
  const drawn = clouds.map(({ box }) => {
    let best: { rim: Box4; list: Seg[]; bad: number } | null = null;
    for (const pad of PADS) {
      const rim: Box4 = [box[0] - pad * paper, box[1] - pad * paper, box[2] + pad * paper, box[3] + pad * paper];
      const list = waves(rim, paper);
      const bad = list.filter(meets).length;
      if (!best || bad < best.bad) best = { rim, list, bad };
      if (!bad) break;
    }
    return best!;
  });
  for (const { list } of drawn)
    for (const s of list) {
      if (meets(s)) continue;
      arcs.push(s);
      const pts = chords(s as never, 0.05 * paper).map(small);
      for (let i = 1; i < pts.length; i++) field.line(pts[i - 1]!, pts[i]!, LEADER);
    }
  clouds.forEach(({ nos, view }, i) => {
    const { rim } = drawn[i]!;
    const [x0, y0, x1, y1] = rim.map((v) => v / paper) as Box4;
    // 번호마다 세모 하나. 글자의 위 귀가 빗변에 닿지 않는 너비로
    const wide = nos.map((n) => Math.max(DELTA * 1.155, (String(n).length * DIGIT * GLYPH) / 0.42 + 0.6));
    const [hw, hh] = [wide.reduce((n, v) => n + v, 0) / 2, DELTA / 2];
    const gap = BULGE + 0.5;
    const spots: P2[] = [];
    for (const more of [0, 2.5, 5.5, 9, 13, 18]) {
      const [l, r, b, t] = [x0 - gap - more - hw, x1 + gap + more + hw, y0 - gap - more - hh, y1 + gap + more + hh];
      for (const f of [1, 0, 0.5, 0.75, 0.25]) spots.push([x0 + (x1 - x0) * f, t], [r, y0 + (y1 - y0) * f], [l, y0 + (y1 - y0) * f], [x0 + (x1 - x0) * f, b]);
      spots.push([r, t], [l, t], [r, b], [l, b]);
    }
    const boxAt = ([x, y]: P2): Box4 => [x - hw - 0.3, y - hh - 0.3, x + hw + 0.3, y + hh + 0.3];
    const outside = (b: Box4): boolean => !boxes.some((o, k) => k !== view && b[0] * paper < o[2]! && b[2] * paper > o[0]! && b[1] * paper < o[3]! && b[3] * paper > o[1]!);
    const quiet = (b: Box4): boolean => { for (let y = b[1]; ; y = Math.min(b[3], y + 0.4)) { if (field.hits([b[0], y], [b[2], y], WRITING)) return false; if (y >= b[3]) return true; } };
    const at = spots.find((p) => outside(boxAt(p)) && field.free(boxAt(p))) ?? spots.find((p) => field.free(boxAt(p))) ?? spots.find((p) => outside(boxAt(p)) && quiet(boxAt(p))) ?? spots[0]!;
    const go = (x: number, y: number): P2 => [(at[0] + x) * paper, (at[1] + y) * paper];
    // 구름에서 떨어진 번호는 가는 선으로 잇는다
    const to: P2 = [Math.min(x1, Math.max(x0, at[0])), Math.min(y1, Math.max(y0, at[1]))];
    const edge: P2 = [Math.min(at[0] + hw, Math.max(at[0] - hw, to[0])), to[1] > at[1] ? at[1] + hh : to[1] < at[1] - hh ? at[1] - hh : at[1]];
    if (Math.hypot(to[0] - edge[0], to[1] - edge[1]) > gap + 2 && !field.hits(to, [edge[0] * 0.98 + to[0] * 0.02, edge[1] * 0.98 + to[1] * 0.02], WRITING)) sheet.lines.push([[to[0] * paper, to[1] * paper], [edge[0] * paper, edge[1] * paper]]);
    field.fill(boxAt(at), WRITING);
    let from = -hw;
    nos.forEach((n, k) => {
      const [a, b] = [from + 0.2, (from += wide[k]!) - 0.2];
      const tri: [P2, P2, P2] = [go(a, -hh), go(b, -hh), go((a + b) / 2, hh)];
      sheet.lines.push([tri[0], tri[1]], [tri[1], tri[2]], [tri[2], tri[0]]);
      sheet.words.push({ at: go((a + b) / 2, -hh + DIGIT / 2 + 0.45), h: DIGIT * paper, text: String(n), mid: true, wide: String(n).length * GLYPH });
    });
  });
  return { arcs, sheet };
}
