/**
 * 모양이 바뀐 부품 하나에서 어느 면이 어떻게 달라졌는지(567차 — 순수, 견주기 워커에서 돈다).
 *
 * 한 줄로 세는 것과 말하는 것:
 *   구멍(구멍 표와 같은 찾기 · 같은 말)  지름 · 깊이 · 막힘과 관통 · 단이 바뀜, 옮겨짐, 더해짐, 빠짐
 *   필렛(두 면을 매끈하게 잇는, 반 바퀴보다 좁은 원기둥 · 원환 · 구)  반지름이 바뀜, 더해짐, 빠짐
 *   평면  옮겨진 거리(와 마주 보는 면까지의 두께), 기울기 · 그 밖의 식이 있는 곡면  반지름 · 각 · 옮겨진 거리
 *   자유 곡면  가장 크게 어긋난 곳과 그 거리(곡면 조각마다 둔 점에서 잰 값)
 *   함께 옮겨진 면들  면 수와 거리 · 짝을 알 수 없는 면들  「면 n개 더해짐 · 빠짐 · 다름」
 * 바탕 곡면은 그대로이고 테두리만 달라진 면은, 달라진 면과 닿아 있으면 그 탓이라 줄로 세지 않고 그런 면이 있다고만 알린다(허용 거리만큼 흐려 수는 정확하지 않다). 닿은 데가 없으면 그 면이 달라진 것이다.
 *
 * 두 판은 지금 놓인 자리에서 겹친다. 거기서 겹치는 곡면이 자리를 하나로 묶지 못하면(옮겨지거나 돌아간 부품) 가장 많이 겹치는 자리를 찾고(facepose.ts), 그래도 모자라면 말하지 않는다
 */
import type { Mesh3d } from 'opencad-viewer3d/types';
import { findHoles, type Hole, type HoleStep } from './app/holes';
import { shapeOf } from './app/holetable';
import { EDGE_KINDS, type EdgeTableData, FACE_KINDS, type FaceTableData } from './brep';
import { bestPoses, carriers, type Drift, free6, keeps, pins } from './facepose';
import { add, addScaled, cross, dist, dot, identity, invert, len, type M4, mul, normalize, scale, sub, transformDir, transformPoint, type V3 } from './math';
import { areaFit, cellPoints, DIFFERENT, faceGroup, type Group, Groups, movedGroup, nearFree, onSame, pointsOn, type Shape, thin, turnGroup, twin } from './shapesame';
import { ExtrusionSurface, RevolutionSurface } from './surfaces';

/** 모양(shape)의 바디마다 그 그물과 표. k는 항목 단위 1이 장면 단위로 얼마인지, mm는 장면 단위 1이 몇 mm인지 */
export interface Solid {
  mesh: Mesh3d;
  faces: FaceTableData;
  edges?: EdgeTableData;
  k: number;
}
export interface DiffSide {
  shape: Shape;
  solids: Solid[];
  mm: number;
}
/** [바디, 면] */
export type FaceRef = [number, number];

export type FaceWhat = 'hole' | 'fillet' | 'plane' | 'cylinder' | 'cone' | 'sphere' | 'torus' | 'free' | 'faces';
/** 바뀐 치수: 구멍 · 필렛 · 곡면의 이름과 앞뒤 값(mm, angle은 도) */
export type SizeName = 'd' | 'r' | 'depth' | 'thick' | 'boreD' | 'boreDepth' | 'sinkD' | 'sinkAngle' | 'tip' | 'angle';
export type Note = 'opened' | 'closed' | 'bottom' | 'groove' | 'bore+' | 'bore-' | 'sink+' | 'sink-';
export interface FaceLine {
  what: FaceWhat;
  /** new 더해짐 · gone 빠짐 · rim 테두리만 다름 · odd 짝을 알 수 없이 다름 · seats 같은 것이 여럿 옮겨져 짝을 정할 수 없음. 없으면 아래 값들이 바뀐 것 */
  op?: 'new' | 'gone' | 'rim' | 'odd' | 'seats';
  /** 이 줄이 말하는 것의 수(faces면 1) */
  n: number;
  /** 이름에 붙일 치수(지금 값, 빠진 것은 앞 값) */
  size?: ['d' | 'r', number];
  was: { name: SizeName; a: number; b: number }[];
  notes: Note[];
  /** 옮겨진 거리(mm) · 기운 각(도) */
  move?: number;
  turn?: number;
  /** 자유 곡면: 가장 크게 어긋난 거리(mm)와 그 자리(지금 모양 좌표) */
  gap?: { d: number; at: V3 };
  now: FaceRef[];
  old: FaceRef[];
}
export interface FaceDiff {
  lines: FaceLine[];
  /** 이웃이 달라져 테두리만 바뀐 지금 면의 수(허용 거리로 가려 모자랄 수 있다) */
  trims: number;
  /** 앞 모양 → 지금 모양(겹친 자리) */
  T: M4;
  /** 568차: 짝지은 면들(앞 판, 지금) — 제자리에서 그대로인 면은 넣지 않는다 */
  links?: [FaceRef[], FaceRef[]][];
  /** 지금 놓인 자리가 아니라 찾은 자리에서 겹쳤다. many면 똑같이 많이 겹치는 자리가 여럿이다 */
  found?: true;
  many?: true;
  /** 면마다 말하지 못한 까닭: pose 겹치는 면이 모자람 · none 달라진 면을 가리지 못함 */
  why?: 'pose' | 'none';
}

// ───────────────────────── 한쪽의 면들 ─────────────────────────

/** 면 하나. g는 (앞 판이면 지금 자리로 돌려 놓은) 바탕 곡면의 묶음, 자유 곡면이면 null */
interface Piece {
  at: FaceRef;
  g0: Group | null;
  g: Group | null;
  area: number;
  nb: Set<Piece>;
  soft: Set<Piece>;
  /** 두 쪽이 함께 쓰는 곡면 번호. 짝을 모르는 달라진 곡면이면 −1 */
  tag: number;
  /** 0 그대로 · 1 테두리만 · 2 달라짐 */
  state: 0 | 1 | 2;
  /** 이미 어느 줄에 든 면 */
  told: boolean;
}
interface HoleAt {
  h: Hole;
  /** 단위가 mm이고 지금 자리로 돌린 값 */
  d: number;
  depth: number;
  steps: HoleStep[];
  mouth: V3;
  out: V3;
  faces: Piece[];
}
interface Part {
  side: DiffSide;
  pieces: Piece[];
  of: Map<string, Piece>;
  holes: { h: Hole; H: M4; s: number; body: number }[];
  /** 모양 좌표의 세모꼴(바디마다) */
  tris: Map<Piece, V3[]>;
  boxes: Map<Piece, [V3, V3]>;
  /** 이 모양 → 지금 모양 */
  T: M4;
}
const key = ([b, f]: readonly [number, number]): string => `${b}/${f}`;

/** 면의 바깥 법선(점 p에서) */
function outward(g: Group, p: V3): V3 {
  if (g.k === 0) return g.a;
  const w = sub(p, g.q);
  if (g.k === 3) return scale(normalize(w), g.sg);
  const out = normalize(addScaled(w, g.a, -dot(w, g.a)));
  if (g.k === 4) return scale(normalize(sub(w, scale(out, g.r))), g.sg);
  return scale(normalize(addScaled(out, g.a, -g.ta)), g.sg);
}

/** 바디 i의 모서리 표 좌표(장면 단위) → 모양 좌표(mm) */
function placeOf(side: DiffSide, i: number): { H: M4; s: number; M: M4 } {
  const { xf, s } = side.shape.bodies[i]!;
  const mm = side.solids[i]!.k * side.mm;
  const M = xf.map((v, j) => (j % 4 < 3 && j < 12 ? v / mm : v));
  const o = side.solids[i]!.mesh.origin ?? [0, 0, 0];
  const H = M.map((v, j) => (j % 4 < 3 && j < 12 ? v * side.mm : v));
  const at = transformPoint(H, [o[0]!, o[1]!, o[2]!]);
  [H[12], H[13], H[14]] = at;
  return { H, s: s / mm, M };
}

function partOf(side: DiffSide): Part {
  const pieces: Piece[] = [];
  const of = new Map<string, Piece>();
  const holes: Part['holes'] = [];
  side.solids.forEach((x, b) => {
    const { job, xf } = side.shape.bodies[b]!;
    const { H, s, M } = placeOf(side, b);
    const users = new Map<number, Piece[]>();
    for (let f = 0; f < job.faces.length; f++) {
      if (job.faceTri[f + 1]! <= job.faceTri[f]!) continue;
      const g = faceGroup(job, x.faces, f, x.mesh.origin ?? [0, 0, 0], x.k * side.mm, side.mm);
      const g0 = g && typeof g !== 'number' ? movedGroup({ ...g, at: [[b, f]] }, M, s) : null;
      const p: Piece = { at: [b, f], g0, g: g0, area: typeof g === 'number' ? g * s * s : Math.abs(g0?.A ?? 0), nb: new Set(), soft: new Set(), tag: -1, state: 0, told: false };
      pieces.push(p);
      of.set(key(p.at), p);
      for (const l of job.faces[f]!.loopEdges)
        for (const e of l) {
          const had = users.get(e.eid);
          for (const q of had ?? []) {
            if (q === p) continue;
            p.nb.add(q);
            q.nb.add(p);
            // 꺾은선의 꼭짓점은 곡선 위의 점이다(현의 가운데는 아니다)
            const mid = transformPoint(xf, e.poly[e.poly.length >> 1]!);
            if (p.g0 && q.g0 && dot(outward(p.g0, mid), outward(q.g0, mid)) > 0.9998) {
              p.soft.add(q);
              q.soft.add(p);
            }
          }
          if (had) had.push(p);
          else users.set(e.eid, [p]);
        }
    }
    const shape = shapeOf(x.mesh, x.faces, x.edges, FACE_KINDS, EDGE_KINDS);
    if (shape) for (const h of findHoles(shape).holes) holes.push({ h, H, s: s * side.mm, body: b });
  });
  return { side, pieces, of, holes, tris: new Map(), boxes: new Map(), T: identity() };
}

/** 면의 세모꼴(지금 모양 좌표) */
function trisOf(p: Part, x: Piece): V3[] {
  let t = p.tris.get(x);
  if (!t) {
    const { job, xf } = p.side.shape.bodies[x.at[0]]!;
    const M = mul(p.T, xf);
    t = [];
    for (let i = job.faceTri[x.at[1]]! * 3; i < job.faceTri[x.at[1] + 1]! * 3; i++) {
      const k = job.I[i]! * 3;
      t.push(transformPoint(M, [job.P[k]!, job.P[k + 1]!, job.P[k + 2]!]));
    }
    p.tris.set(x, t);
  }
  return t;
}
/** 면을 둘러싼 상자(지금 모양 좌표) */
function boxOf(p: Part, x: Piece): [V3, V3] {
  let b = p.boxes.get(x);
  if (!b) {
    p.boxes.set(x, (b = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]]));
    const { job, xf } = p.side.shape.bodies[x.at[0]]!;
    const M = mul(p.T, xf);
    for (let i = job.faceTri[x.at[1]]! * 3; i < job.faceTri[x.at[1] + 1]! * 3; i++) {
      const k = job.I[i]! * 3;
      const v = transformPoint(M, [job.P[k]!, job.P[k + 1]!, job.P[k + 2]!]);
      for (let c = 0; c < 3; c++) [b[0][c], b[1][c]] = [Math.min(b[0][c]!, v[c]!), Math.max(b[1][c]!, v[c]!)];
    }
  }
  return b;
}
/** 빛 o + t·d(0 ≤ t ≤ far)가 상자에 닿는지 */
function meets([lo, hi]: [V3, V3], o: V3, d: V3, far: number): boolean {
  const pad = 1e-6 * (1 + dist(lo, hi));
  let [t0, t1] = [-pad, far];
  for (let c = 0; c < 3; c++) {
    if (Math.abs(d[c]!) < 1e-12) {
      if (o[c]! < lo[c]! - pad || o[c]! > hi[c]! + pad) return false;
      continue;
    }
    const [p, q] = [(lo[c]! - pad - o[c]!) / d[c]!, (hi[c]! + pad - o[c]!) / d[c]!];
    [t0, t1] = [Math.max(t0, Math.min(p, q)), Math.min(t1, Math.max(p, q))];
  }
  return t0 <= t1;
}
/** 빛 o + t·d가 세모꼴 (a, b, c)를 지나는 t(없으면 NaN) */
function crossAt(o: V3, d: V3, a: V3, b: V3, c: V3): number {
  const [e1, e2, s] = [sub(b, a), sub(c, a), sub(o, a)];
  const h = cross(d, e2);
  const det = dot(e1, h);
  if (det === 0) return NaN;
  const [u, q] = [dot(s, h) / det, cross(s, e1)];
  const w = dot(d, q) / det;
  return u < -1e-9 || w < -1e-9 || u + w > 1 + 1e-9 ? NaN : dot(e2, q) / det;
}
/** 같은 곡면에 놓인 두 면이 겹치는 데가 있는지: 한쪽 면 안의 점이 다른 쪽 세모꼴에 든다 */
function overlaps(pa: Part, a: Piece, pb: Part, b: Piece): boolean {
  const inside = (from: V3[], g: Group, to: V3[]): boolean => {
    const step = 3 * Math.max(1, Math.ceil(from.length / 96));
    for (let i = 0; i + 2 < from.length; i += step)
      for (const [u, v, w] of [[1 / 3, 1 / 3, 1 / 3], [0.9, 0.05, 0.05], [0.05, 0.9, 0.05], [0.05, 0.05, 0.9]] as const) {
        const x = add(add(scale(from[i]!, u), scale(from[i + 1]!, v)), scale(from[i + 2]!, w));
        const n = outward(g, x);
        for (let j = 0; j + 2 < to.length; j += 3) {
          const t = crossAt(x, n, to[j]!, to[j + 1]!, to[j + 2]!);
          if (Math.abs(t) <= (g.k === 0 ? 1e-3 * g.R + 1e-3 : 0.5 * Math.abs(g.k === 4 ? g.r2 : g.r || g.R))) return true;
        }
      }
    return false;
  };
  const [ta, tb] = [trisOf(pa, a), trisOf(pb, b)];
  return inside(ta, a.g!, tb) || inside(tb, b.g!, ta);
}

/** 한 구멍의 면들을 같은 곡면끼리 묶어 반지름 차례로 */
function rings(l: readonly Piece[], tol: number): Piece[][] {
  const out: Piece[][] = [];
  for (const p of l) {
    const had = out.find((x) => onSame(x[0]!.g!, p.g!, tol, 2));
    if (had) had.push(p);
    else out.push([p]);
  }
  return out.sort((x, y) => x[0]!.g!.r - y[0]!.g!.r || x[0]!.g!.A - y[0]!.g!.A);
}

/** 이어진 것끼리 묶기 */
function clusters<T>(list: readonly T[], near: (x: T) => Iterable<T>): T[][] {
  const left = new Set(list);
  const out: T[][] = [];
  for (const x of list) {
    if (!left.delete(x)) continue;
    const one = [x];
    for (let i = 0; i < one.length; i++) for (const y of near(one[i]!)) if (left.delete(y)) one.push(y);
    out.push(one);
  }
  return out;
}

/** 옮겨진 것의 짝: 모두가 한 거리로 함께 옮겨졌거나, 서로 가장 가깝고 다음으로 가까운 것보다 뚜렷이 가까운 것만. 수가 다르면 곁(reach)에 있는 것만 */
function pairUp<T>(A: readonly T[], B: readonly T[], at: (x: T) => V3, reach: number, eps: number): [T, T][] {
  if (!A.length || !B.length) return [];
  const mean = (l: readonly T[]): V3 => scale(l.reduce((s, x) => add(s, at(x)), [0, 0, 0] as V3), 1 / l.length);
  if (A.length === B.length) {
    const t = sub(mean(B), mean(A));
    const left = new Set(B);
    const all = A.flatMap((a): [T, T][] => {
      const to = add(at(a), t);
      for (const b of left)
        if (dist(at(b), to) <= eps) {
          left.delete(b);
          return [[a, b]];
        }
      return [];
    });
    if (all.length === A.length) return all;
  }
  const near = (x: T, l: readonly T[]): { x: T | null; d: number; next: number } => {
    let [hit, d, next]: [T | null, number, number] = [null, Infinity, Infinity];
    for (const y of l) {
      const e = dist(at(x), at(y));
      if (e < d) [hit, d, next] = [y, e, d];
      else if (e < next) next = e;
    }
    return { x: hit, d, next };
  };
  return A.flatMap((a): [T, T][] => {
    const p = near(a, B);
    if (!p.x || (A.length !== B.length && p.d > reach)) return [];
    const q = near(p.x, A);
    return q.x === a && p.d * 2 <= Math.min(p.next, q.next) ? [[a, p.x]] : [];
  });
}

/** 축이 있는 곡면이 축을 (거의) 한 바퀴 도는지 */
function round(tris: V3[], g: Group): boolean {
  const u = normalize(cross(g.a, Math.abs(g.a[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0]));
  const v = cross(g.a, u);
  const at = tris.map((p) => Math.atan2(dot(sub(p, g.q), v), dot(sub(p, g.q), u))).sort((x, y) => x - y);
  return at.every((x, i) => (i + 1 < at.length ? at[i + 1]! : at[0]! + 2 * Math.PI) - x < Math.PI / 2);
}

/** 이어진 달라진 면들 가운데 한 곡면에 놓인 것 하나 */
interface Item {
  part: Part;
  faces: Piece[];
  /** 자유 곡면이면 null */
  g: Group | null;
  K: V3;
  area: number;
  fillet: boolean;
}

export function diffFaces(sa: DiffSide, sb: DiffSide, seats: readonly M4[]): FaceDiff {
  const [a, b] = [partOf(sa), partOf(sb)];
  const tol = Math.max(sa.shape.tol, sb.shape.tol);
  const world = seats[0] ?? identity();
  const nowAt = carriers(sb.shape, tol);
  const none = (T: M4, why: 'pose' | 'none'): FaceDiff => ({ lines: [], trims: 0, T, why });

  // 지금 놓인 자리들: 겹치는 곡면이 가장 많은 것. 자리를 다 묶지 못해도(양 끝이 함께 늘어난 장원) 겹친 것이 넉넉하면 거기서 말할 수 있다
  let best: Result | null = null;
  const tried: M4[] = [];
  for (const T of seats) {
    if (tried.some((t) => t.every((v, i) => Math.abs(v - T[i]!) <= (i > 11 ? tol / 8 : 1e-9)))) continue;
    tried.push(T);
    const r = classify(a, b, T, tol, 1, nowAt);
    if (r.enough && (!best || +r.holds > +best.holds || (r.holds === best.holds && r.hits > best.hits))) best = r;
    if (best?.holds && best.cost <= 2) break;
  }
  let found = false;
  let many = false;
  if (!best || best.cost > (best.holds ? 3 : 1)) {
    // 다른 자리는 훨씬 적은 말로 될 때만(돌려 놓은 정사각 판)
    const most = best ? best.cost / (best.holds ? 3 : 1.5) : Infinity;
    // 반올림해 적은 파일은 찾은 자리에도 그만큼의 어긋남이 든다: 먼저 빠듯하게, 못 찾으면 느슨하게
    for (const slack of [1, 2]) {
      const poses = bestPoses(sa.shape, sb.shape, tol, world, slack);
      for (const T of poses.slice(0, 8)) {
        const r = classify(a, b, T, tol, slack, nowAt);
        if (!r.enough || !r.holds || !r.cost || r.cost >= (found ? best!.cost : most)) continue;
        [best, found, many] = [r, true, poses.length > 1];
        if (r.cost <= 1) break;
      }
      if (best) break;
    }
  }
  if (!best) return none(world, 'pose');
  if (!best.lines.length) return none(best.T, 'none');
  const { lines, trims, T, links } = best;
  return { lines, trims, T, links, ...(found ? { found } : {}), ...(many && found ? { many } : {}) };
}

interface Result {
  T: M4;
  lines: FaceLine[];
  links: [FaceRef[], FaceRef[]][];
  trims: number;
  /** 말의 수: 짝을 정하지 못한 것은 저마다 하나 */
  cost: number;
  /** 겹친 묶음 수 · 그것이 셋에 하나를 넘는지 · 자리를 하나로 묶는지 */
  hits: number;
  enough: boolean;
  holds: boolean;
}

/** T로 겹쳐 놓고 면마다 가린다 */
function classify(a: Part, b: Part, T: M4, tol: number, slack: number, nowAt: Groups): Result {
  const [A, B] = [a.side.shape, b.side.shape];
  const eps = tol * (slack + 0.5);
  /** 구멍의 자리(그물은 float32다) · 길이가 같다고 볼 차 */
  const near = 2 * tol + 2e-7 * (A.R + B.R + Math.max(...[A.C, B.C].flat().map(Math.abs)));
  a.T = T;
  a.tris.clear();
  a.boxes.clear();
  const back = invert(T)!;
  for (const p of a.pieces) p.g = p.g0 && turnGroup(p.g0, T);
  for (const p of [...a.pieces, ...b.pieces]) Object.assign(p, { tag: -1, state: 2, told: false });

  // ── 1. 같은 바탕 곡면에 놓인 묶음들에 번호를 준다
  const ga = A.groups.map((g) => turnGroup(g, T));
  const oldAt = carriers({ ...A, groups: ga, C: transformPoint(T, A.C) }, tol);
  const owner = new Map<Group, number>();
  const sets: { a: Group[]; b: Group[] }[] = [];
  const join = (g: Group, h: Group): void => {
    const [i, j] = [owner.get(g), owner.get(h)];
    const to = i ?? j ?? sets.push({ a: [], b: [] }) - 1;
    if (i !== undefined && j !== undefined && i !== j) {
      for (const x of sets[j]!.a) (owner.set(x, i), sets[i]!.a.push(x));
      for (const x of sets[j]!.b) (owner.set(x, i), sets[i]!.b.push(x));
      sets[j] = { a: [], b: [] };
      return;
    }
    if (i === undefined) (owner.set(g, to), sets[to]!.a.push(g));
    if (j === undefined) (owner.set(h, to), sets[to]!.b.push(h));
  };
  for (const g of ga) for (const h of nowAt.on(g, slack)) join(g, h);
  for (const h of B.groups) if (!owner.has(h)) for (const g of oldAt.on(h, slack)) join(g, h);
  const pieces = (p: Part, l: readonly Group[]): Piece[] => l.flatMap((g) => g.at.flatMap((f) => p.of.get(key(f)) ?? []));
  const setState = (l: readonly Piece[], state: Piece['state'], tag?: number): void => {
    for (const p of l) {
      p.state = state;
      if (tag !== undefined) p.tag = tag;
    }
  };

  // ── 2. 자유 곡면: 한쪽 면 위의 점이 모두 다른 쪽 곡면 위에 있으면 같은 곡면이다. 식이 있는 면이 짝을 못 찾았으면 다른 쪽이 자유 곡면으로 적었는지도 본다
  const lone = (l: readonly Group[]): Group[] => l.filter((g) => !owner.has(g) && !thin(g, tol));
  const [restA, restB] = [lone(ga), lone(B.groups)];
  const backA = restA.map((g) => A.groups[ga.indexOf(g)]!);
  const on = (from: Shape, f: FaceRef, M: M4, to: Shape, quad: readonly Group[]): boolean => {
    const last = {};
    return twin(from, f, M, to, eps) || pointsOn(from, f).every((p) => nearFree(to, transformPoint(M, p), eps, quad, last));
  };
  // 한쪽에서만 같아 보일 수 있다: 평평한 면은 점을 몇 개만 두므로, 부풀린 자리가 그 사이에 든다. 점이 놓인 상대 면이 다르면 이 면도 다르다
  const lies: [Piece, Part, Set<string>][] = [];
  const settle = (from: Part, p: Piece, M: M4, to: Part, quad: readonly Group[]): void => {
    const last: { at?: readonly [number, number, number, number] } = {};
    const hit = new Set<string>();
    const [x, y] = [from.side.shape, to.side.shape];
    if (!twin(x, p.at, M, y, eps))
      for (const q of pointsOn(x, p.at)) {
        if (!nearFree(y, transformPoint(M, q), eps, quad, last)) return;
        if (last.at) hit.add(key([last.at[0], last.at[1]]));
      }
    setState([p], 0, -2);
    lies.push([p, to, hit]);
  };
  for (const f of A.free) settle(a, a.of.get(key(f))!, T, b, restB);
  for (const f of B.free) settle(b, b.of.get(key(f))!, back, a, backA);
  if (B.free.length) for (const p of pieces(a, restA)) settle(a, p, T, b, []);
  if (A.free.length) for (const p of pieces(b, restB)) settle(b, p, back, a, []);
  for (const p of lies.filter(([, to, hit]) => [...hit].some((f) => to.of.get(f)?.state === 2)).map((l) => l[0])) setState([p], 2, -1);
  for (const [p, l] of [[a, ga], [b, B.groups]] as const) setState(pieces(p, l.filter((g) => !owner.has(g) && thin(g, tol))), 0);

  // ── 3. 겹친 곡면들이 자리를 하나로 묶는지. 남는 움직임이 있어도 달라진 곡면까지 모두 제자리면(축만 있는 부품) 정해진 것이다
  const C = B.C;
  const size = Math.max(B.R, tol);
  const shared = sets.flatMap((s) => (s.a.length && s.b.length ? s.b.slice(0, 1) : []));
  const swept = (p: Piece, side: Part): Drift[] => {
    const { job, xf } = side.side.shape.bodies[p.at[0]]!;
    const s = job.faces[p.at[1]]!.surf;
    const M = mul(side.T, xf);
    const R = side.side.shape.R;
    if (s instanceof RevolutionSurface) return pins({ k: 'turned', a: normalize(transformDir(M, s.ax)), q: transformPoint(M, s.a0), R }, C, size);
    if (s instanceof ExtrusionSurface) return pins({ k: 'swept', a: normalize(transformDir(M, s.d)), q: C, R }, C, size);
    return pins({ k: 'any', a: [0, 0, 1], q: C, R }, C, size);
  };
  const freeOf = (p: Part, state: number): Piece[] => p.pieces.filter((x) => !x.g && x.state === state);
  const rows = [...shared.flatMap((g) => pins(g, C, size)), ...freeOf(b, 0).flatMap((p) => swept(p, b))];
  // 면 하나라도 테두리까지 꼭 같으면 그 넓이 중심도 제자리다
  for (const s of sets) if (s.a.length === 1 && s.b.length === 1 && areaFit(s.a[0]!, s.b[0]!, tol) !== DIFFERENT) rows.push(...pins({ k: 3, a: [0, 0, 1], q: s.b[0]!.K, R: 1 }, C, size));
  const loose = free6(rows);
  const rest = loose.length ? [...[...restA, ...restB].flatMap((g) => pins(g, C, size)), ...[a, b].flatMap((p) => freeOf(p, 2).flatMap((x) => swept(x, p)))] : [];
  const hits = shared.length + freeOf(b, 0).length;
  const few = Math.min(A.groups.length + A.free.length, B.groups.length + B.free.length);
  const enough = hits > 0 && hits * 3 >= few;
  const holds = loose.every((m) => keeps(m, rest));

  // ── 4. 같은 곡면 위에서 테두리가 달라진 면, 사라지거나 생긴 면
  let trims: { a: Piece[]; b: Piece[] }[] = [];
  const sum = (l: readonly Piece[]): Group | null => {
    const s = new Groups(C, tol);
    for (const p of l) s.add({ ...p.g!, at: [...p.g!.at] });
    return s.list.length === 1 ? s.list[0]! : null;
  };
  sets.forEach((s, tag) => {
    if (!s.a.length || !s.b.length) return;
    const [pa, pb] = [pieces(a, s.a), pieces(b, s.b)];
    setState([...pa, ...pb], 0, tag);
    if (s.a.length === 1 && s.b.length === 1 && areaFit(s.a[0]!, s.b[0]!, tol) !== DIFFERENT) return;
    const left = new Set(pb);
    const offA = pa.filter((p) => {
      const q = [...left].find((x) => dist(x.g!.K, p.g!.K) <= tol * 4 + 0.02 * p.g!.R && areaFit(p.g!, x.g!, tol) !== DIFFERENT);
      return !q || !left.delete(q);
    });
    const touch = new Map<Piece, Piece[]>([...offA, ...left].map((p) => [p, []]));
    for (const p of offA)
      for (const q of left)
        if (dist(p.g!.K, q.g!.K) <= p.g!.R + q.g!.R + tol && overlaps(a, p, b, q)) {
          touch.get(p)!.push(q);
          touch.get(q)!.push(p);
        }
    const old = new Set(offA);
    for (const c of clusters([...offA, ...left], (p) => touch.get(p)!)) {
      const [x, y] = [c.filter((p) => old.has(p)), c.filter((p) => !old.has(p))];
      if (!x.length || !y.length) {
        setState(c, 2);
        continue;
      }
      const [g, h] = [sum(x), sum(y)];
      if (g && h && areaFit(g, h, tol) !== DIFFERENT) continue;
      setState(c, 1);
      trims.push({ a: x, b: y });
    }
  });
  let tags = sets.length;

  const lines: FaceLine[] = [];
  const links: Result['links'] = [];
  const link = (old: readonly Piece[], now: readonly Piece[]): void => {
    links.push([old.map((p) => p.at), now.map((p) => p.at)]);
  };
  const say = (line: Omit<Partial<FaceLine>, 'now' | 'old'> & { what: FaceWhat }, old: readonly Piece[], now: readonly Piece[]): void => {
    for (const p of [...old, ...now]) p.told = true;
    lines.push({ n: 1, was: [], notes: [], ...line, old: old.map((p) => p.at), now: now.map((p) => p.at) });
  };

  // ── 5. 구멍
  const holesOf = (p: Part): HoleAt[] =>
    p.holes.map(({ h, H, s, body }) => {
      const M = mul(p.T, H);
      return {
        h, d: h.d * s, depth: h.depth * s, steps: h.steps.map((x) => ({ ...x, d: x.d * s, ...(x.depth === undefined ? {} : { depth: x.depth * s }) })),
        mouth: transformPoint(M, h.mouths[0]!.at), out: normalize(transformDir(M, h.out)), faces: h.faces.flatMap((f) => p.of.get(key([body, f])) ?? []),
      };
    });
  holeLines(holesOf(a), holesOf(b), near, (line, old, now) => {
    // 같은 구멍의 벽 · 단 · 바닥끼리: 종류가 같고 반지름이 같은 면, 그다음은 좁은 것부터(벽이 아니면 남은 수가 같을 때만)
    if (!line.op)
      for (const k of [0, 1, 2, 3, 4]) {
        let [x, y] = [old, now].map((l) => rings(l.filter((p) => p.g?.k === k), tol)) as [Piece[][], Piece[][]];
        for (const l of k === 1 ? [...x] : []) {
          const m = y.find((z) => Math.abs(z[0]!.g!.r - l[0]!.g!.r) <= near);
          if (!m) continue;
          link(l, m);
          [x, y] = [x.filter((z) => z !== l), y.filter((z) => z !== m)];
        }
        if (k === 1 || x.length === y.length) for (let i = 0; i < Math.min(x.length, y.length); i++) link(x[i]!, y[i]!);
      }
    say(line, old, now);
  });
  // 구멍의 단 바닥이 앞 판의 윗면 높이에 온 것은 그 면이 남은 것이 아니다(두께 8 → 10, 깊이 2인 단)
  trims = trims.filter(({ a: x, b: y }) => {
    const [p, q] = [x.every((f) => f.told), y.every((f) => f.told)];
    if (p === q) return true;
    setState(p ? y : x, 2, -1);
    return false;
  });

  // ── 6. 남은 달라진 면: 한 곡면에 이어진 것끼리
  const items = (p: Part): Item[] => {
    const left = p.pieces.filter((x) => x.state === 2 && !x.told);
    const inLeft = new Set(left);
    const same = (x: Piece, y: Piece): boolean => !!x.g && !!y.g && x.g.k === y.g.k && !!sum([x, y]);
    return clusters(left, (x) => [...x.nb].filter((y) => inLeft.has(y) && same(x, y))).map((faces): Item => {
      const g = faces[0]!.g ? sum(faces) : null;
      const area = faces.reduce((s, x) => s + x.area, 0);
      const mid = (x: Piece): V3 => x.g?.K ?? scale(trisOf(p, x).reduce((s, v) => add(s, v), [0, 0, 0] as V3), 1 / trisOf(p, x).length);
      return { part: p, faces, g, K: g?.K ?? scale(faces.reduce((s, x) => addScaled(s, mid(x), 1), [0, 0, 0] as V3), 1 / faces.length), area, fillet: !!g && isFillet(faces, g, tol) };
    });
  };
  let [ia, ib] = [items(a), items(b)];
  const drop = (l: Item[], gone: ReadonlySet<Item>): Item[] => l.filter((x) => !gone.has(x));
  const pairTag = (x: Item, y: Item): void => {
    link(x.faces, y.faces);
    for (const p of [...x.faces, ...y.faces]) p.tag = tags;
    tags++;
  };
  const flat = (l: readonly Item[]): Piece[] => l.flatMap((x) => x.faces);
  const thickOf = (x: Item, y: Item): FaceLine['was'] => {
    if (x.g?.k !== 0 || y.g?.k !== 0) return [];
    const [p, q] = [thickness(a, x, near), thickness(b, y, near)];
    return p && q && p.tag === q.tag && p.tag >= 0 && Math.abs(p.d - q.d) > near ? [{ name: 'thick', a: p.d, b: q.d }] : [];
  };
  const thick: [FaceLine, Item, Item][] = [];
  /** 비스듬히 함께 옮겨진 평면들(굽힌 판의 안쪽 면들) */
  const lean: [FaceLine, (readonly [Item, Item])[]][] = [];

  // 6.1 통째로 옮겨진 무리(보스 · 주머니 · 필렛을 두른 윗면): 어느 면이나 같은 거리로, 테두리까지 그대로
  const groupsOf = (l: readonly Item[]): Item[][] => {
    const of = new Map(l.flatMap((x) => x.faces.map((p) => [p, x] as const)));
    return clusters(l, (x) => x.faces.flatMap((p) => [...p.nb].flatMap((q) => of.get(q) ?? [])));
  };
  const heart = (c: readonly Item[]): V3 => {
    const w = c.reduce((s, x) => s + x.area, 0) || 1;
    return scale(c.reduce((s, x) => addScaled(s, x.K, x.area), [0, 0, 0] as V3), 1 / w);
  };
  /** p를 그대로 옮기면 q가 되는지: 옮긴 거리와 면마다의 짝. same이면 둘 다 앞 판의 것 */
  const slid = (p: readonly Item[], q: readonly Item[], same = false): { t: V3; to: Map<Item, Item> } | null => {
    let t = sub(heart(q), heart(p));
    for (const wide of [3, 1.5]) {
      const M = identity();
      [M[12], M[13], M[14]] = t;
      const left = new Set(q);
      const to = new Map<Item, Item>();
      for (const x of p) {
        const g = x.g && turnGroup(x.g, M);
        const y = [...left].find((z) => (g && z.g ? nowSame(g, z.g, tol, wide) : !g && !z.g && Math.abs(x.area - z.area) <= 1e-3 * z.area && x.faces.every((f) => (same ? on(A, f.at, mul(mul(back, M), T), A, []) : on(A, f.at, mul(M, T), B, [])))));
        if (!y) return null;
        left.delete(y);
        to.set(x, y);
      }
      if (wide < 3) return { t, to };
      // 가운데의 차는 테두리(그 면의 다른 구멍)에도 끌린다: 곡면이 옮겨진 거리로. 따로 옮긴 면들이 우연히 한 거리로 말해지는 것은 무리가 아니다
      const go = together([...to], tol);
      if (go.all.length < to.size) return null;
      t = go.t;
    }
    return null;
  };
  /** 함께 옮겨진 짝들을 한 줄로 */
  const slide = (l: readonly (readonly [Item, Item])[], t: V3): void => {
    const only = l.length === 1 ? l[0]![1] : null;
    say({ ...(only ? named(b, only) : { what: 'faces' as const }), move: len(t) }, flat(l.map((p) => p[0])), flat(l.map((p) => p[1])));
    // 옮겨진 쪽을 보는 평면이 하나면 그 두께
    const facing = l.filter(([x]) => x.g?.k === 0 && Math.abs(dot(x.g.a, normalize(t))) > 0.9999);
    if (facing.length === 1) thick.push([lines[lines.length - 1]!, ...facing[0]!]);
    else if (!facing.length) {
      const flats = l.filter(([x]) => x.g?.k === 0 && Math.abs(dot(x.g.a, normalize(t))) > 0.05);
      if (flats.length > 1) lean.push([lines[lines.length - 1]!, flats]);
    }
  };
  const moved = new Set<Item>();
  // 테두리까지 같은 것끼리만 짝이 된다: 면 수 · 종류가 같은 무리를 앞 판의 본 하나와 견주어 나눈다
  const kinds = new Map<string, { a: Item[][]; b: Item[][] }[]>();
  const sign = (c: readonly Item[]): string => [0, 1, 2, 3, 4, null].map((k) => c.filter((x) => (x.g?.k ?? null) === k).length).join();
  for (const c of groupsOf(ia)) {
    const l = kinds.get(sign(c)) ?? kinds.set(sign(c), []).get(sign(c))!;
    const one = l.find((x) => slid(x.a[0]!, c, true));
    if (one) one.a.push(c);
    else l.push({ a: [c], b: [] });
  }
  for (const c of groupsOf(ib)) kinds.get(sign(c))?.find((x) => slid(x.a[0]!, c))?.b.push(c);
  for (const l of kinds.values()) {
    for (const { a: x, b: y } of l) {
      for (const [c, d] of pairUp(x, y, heart, 2 * Math.max(0, ...x.map((c) => Math.sqrt(c.reduce((s, i) => s + i.area, 0)))), 4 * tol)) {
        const go = slid(c, d);
        if (!go) continue;
        const M = go.t;
        for (const [i, j] of go.to) pairTag(i, j);
        for (const i of [...c, ...d]) moved.add(i);
        slide([...go.to], M);
      }
    }
  }
  [ia, ib] = [drop(ia, moved), drop(ib, moved)];

  // 6.2 하나씩: 같은 곡면들에 둘러싸인 것끼리
  const around = (x: Item): Set<number> => new Set(x.faces.flatMap((p) => [...p.nb].flatMap((q) => (q.tag >= 0 && !x.faces.includes(q) ? [q.tag] : []))));
  const spread = (x: Item): number => {
    const l = x.faces.map((f) => boxOf(x.part, f));
    return len([0, 1, 2].map((k) => l.reduce((m, q) => Math.max(m, q[1][k]!), -Infinity) - l.reduce((m, q) => Math.min(m, q[0][k]!), Infinity)) as V3) / 2;
  };
  /** 둘레에 짝을 모르는 면이 있는지 */
  const unsure = (x: Item): boolean => x.faces.some((p) => [...p.nb].some((q) => q.tag < 0 && !x.faces.includes(q)));
  /** 필렛이 잇는 두 면이 같은지: 아직 짝을 모르는 면은 late일 때만 넘어간다 */
  const blends = (x: Item, y: Item, late: boolean): boolean => {
    const [p, q] = [x, y].map((z) => [...new Set(z.faces.flatMap((f) => [...f.soft].flatMap((g) => (z.faces.includes(g) ? [] : [g.tag]))))]) as [number[], number[]];
    const [up, uq] = [p.includes(-1), q.includes(-1)];
    return (late || (!up && !uq)) && p.every((t) => t < 0 || uq || q.includes(t)) && q.every((t) => t < 0 || up || p.includes(t));
  };
  const slides: [Item, Item][] = [];
  for (let [go, late] = [true, false]; go || !late; ) {
    late = !go;
    go = false;
    const [na, nb] = [new Map(ia.map((x) => [x, around(x)])), new Map(ib.map((x) => [x, around(x)]))];
    const by = new Map<number, Item[]>();
    for (const [y, l] of nb) for (const t of l) (by.get(t) ?? by.set(t, []).get(t)!).push(y);
    const list: { x: Item; y: Item; s: number; d: number }[] = [];
    // 기운 것(모따기와 그 곁의 옆면)보다 나란한 것이 먼저다
    const order = (p: (typeof list)[number], q: (typeof list)[number]): number => q.s - p.s || p.d - q.d;
    for (const x of ia) {
      const p = na.get(x)!;
      const mine: typeof list = [];
      for (const y of new Set([...p].flatMap((t) => by.get(t) ?? []))) {
        if (!alike(x, y) || (x.fillet && !blends(x, y, late))) continue;
        const q = nb.get(y)!;
        const both = [...p].filter((t) => q.has(t)).length;
        const s = both / Math.max(p.size, q.size);
        // 한 면에 붙어 있다는 것만으로는 같은 보스 · 주머니인지 모른다(하나를 빼고 다른 자리에 다른 것을 더함): 가운데가 서로의 크기 안에 있을 때만
        if (both < 2 && (unsure(x) || unsure(y)) && dist(x.K, y.K) > Math.max(spread(x), spread(y))) continue;
        const even = !x.g || !y.g || x.g.k === 3 || len(cross(x.g.a, y.g.a)) < 2e-3;
        if (s >= 0.5) mine.push({ x, y, s: s + +even, d: apart(x, y) });
      }
      // 되풀이된 것이 많으면 다음 것보다 가까운지만 알면 된다
      mine.sort(order);
      for (const m of mine.slice(0, 8)) list.push(m);
    }
    list.sort(order);
    const done = new Set<Item>();
    const rivals = new Map<Item, typeof list>();
    for (const e of list) for (const z of [e.x, e.y]) (rivals.get(z) ?? rivals.set(z, []).get(z)!).push(e);
    for (const { x, y, s, d } of list) {
      if (done.has(x) || done.has(y)) continue;
      // 똑같이 둘러싸인 것이 둘이면 뚜렷이 가까운 쪽만
      const free = (e: (typeof list)[number]): boolean => (e.x !== x || e.y !== y) && !done.has(e.x) && !done.has(e.y) && e.s === s && e.d < 2 * d;
      if ([x, y].some((z) => rivals.get(z)!.some(free))) continue;
      done.add(x);
      done.add(y);
      pairTag(x, y);
      go = true;
      const l = change(a, b, x, y, near);
      if (l.move && !l.was?.length && !l.turn) {
        slides.push([x, y]);
        continue;
      }
      say({ ...named(b, y, x), ...l }, x.faces, y.faces);
      thick.push([lines[lines.length - 1]!, x, y]);
    }
    [ia, ib] = [drop(ia, done), drop(ib, done)];
  }
  // 하나씩 짝지은 것 가운데 이어진 면들이 한 거리로 옮겨졌으면(폭을 늘린 판의 옆면과 그 필렛) 한 줄로
  const at = new Map(slides.flatMap((p) => [...p[0].faces, ...p[1].faces].map((f) => [f, p] as const)));
  for (const c of clusters(slides, (p) => [...p[0].faces, ...p[1].faces].flatMap((f) => [...f.nb].flatMap((q) => (at.has(q) ? [at.get(q)!] : [])))))
    for (let rest = c; rest.length; ) {
      const g = together(rest, tol);
      slide(g.all, g.t);
      const used = new Set(g.all);
      rest = rest.filter((p) => !used.has(p));
    }
  for (const [line, x, y] of thick) line.was.unshift(...thickOf(x, y));
  // 모두 같은 두께에서 같은 두께로 바뀌었을 때만(617차 — 굽힌 판의 두께를 옮긴 거리로만 적었다)
  for (const [line, l] of lean) {
    const all = l.map(([x, y]) => thickOf(x, y)[0]);
    const [one] = all;
    if (one && all.every((w) => w && Math.abs(w.a - one.a) <= near && Math.abs(w.b - one.b) <= near)) line.was.unshift(one);
  }

  // 6.3 짝이 없는 것: 필렛은 필렛으로, 나머지는 이어진 무리마다
  for (const [l, op, p] of [[ia, 'gone', a], [ib, 'new', b]] as const) for (const x of l) if (x.fillet) say({ ...named(p, x), op }, op === 'gone' ? x.faces : [], op === 'gone' ? [] : x.faces);
  [ia, ib] = [ia.filter((x) => !x.fillet), ib.filter((x) => !x.fillet)];
  const [la, lb] = [groupsOf(ia), groupsOf(ib)];
  const boxes = new Map(
    [...la, ...lb].map((c) => {
      const l = c.flatMap((x) => x.faces.map((p) => boxOf(x.part, p)));
      return [c, [0, 1].map((i) => [0, 1, 2].map((k) => l.reduce((m, q) => (i ? Math.max(m, q[1][k]!) : Math.min(m, q[0][k]!)), i ? -Infinity : Infinity))) as [V3, V3]];
    }),
  );
  const meet = (x: Item[], y: Item[]): boolean => {
    const [p, q] = [boxes.get(x)!, boxes.get(y)!];
    return [0, 1, 2].every((k) => p[0][k]! <= q[1][k]! + near && q[0][k]! <= p[1][k]! + near);
  };
  const olds = new Set(la);
  for (const c of clusters([...la, ...lb], (x) => (olds.has(x) ? lb : la).filter((y) => meet(x, y)))) {
    const [x, y] = [c.filter((z) => olds.has(z)).flat(), c.filter((z) => !olds.has(z)).flat()];
    const only = x.length + y.length === 1 ? [...x, ...y][0]! : null;
    say({ ...(only ? named(only.part, only) : { what: 'faces' as const }), op: x.length && y.length ? 'odd' : x.length ? 'gone' : 'new' }, flat(x), flat(y));
  }

  // ── 7. 테두리만 달라진 면: 달라진 면(줄에 든 면)과 닿아 있으면 그 탓이다
  const blamed = (l: readonly Piece[]): boolean => l.some((p) => p.told || [...p.nb].some((q) => q.told));
  const odd = trims.filter((t) => !blamed([...t.a, ...t.b]));
  trims = trims.filter((t) => !odd.includes(t));
  if (odd.length) say({ what: 'faces', op: 'rim' }, odd.flatMap((t) => t.a), odd.flatMap((t) => t.b));

  const out = merged(lines);
  return { T, lines: out, links, trims: trims.reduce((s, t) => s + t.b.filter((p) => !p.told).length, 0), cost: out.reduce((s, l) => s + (l.op === 'seats' ? l.n : 1), 0), hits, enough, holds };
}

const nowSame = (g: Group, h: Group, tol: number, slack: number): boolean => g.k === h.k && onSame(g, h, tol, slack) && areaFit(g, h, 2 * tol) !== DIFFERENT;
const apex = (g: Group): V3 => (g.k === 2 ? addScaled(g.q, g.a, -g.r / g.ta) : g.q);
/** 짝지은 두 면이 옮겨진 만큼: 방향마다의 거리. 곡면이 정하지 못하는 쪽(평면을 따라 · 축을 따라)은 없다 */
function shifts([x, y]: readonly [Item, Item]): [n: V3, d: number][] {
  const [g, h] = [x.g, y.g];
  const d = g && h ? sub(apex(h), apex(g)) : sub(y.K, x.K);
  const u = g ? normalize(cross(g.a, Math.abs(g.a[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0])) : null;
  return (g?.k === 0 ? [g.a] : g?.k === 1 ? [u!, cross(g.a, u!)] : ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as V3[])).map((n) => [n, dot(d, n)]);
}
/**
 * 짝지은 면들 가운데 한 거리로 함께 옮겨진 가장 큰 무리(적어도 하나). 거리는 면 하나나 둘에서 얻고, 그것을 정하고도 남는 면이 받쳐야 무리다 —
 * 방향이 다른 평면 둘은 저마다 옮겨도 늘 한 거리로 말할 수 있다(폭과 두께를 함께 늘린 판)
 */
function together(l: readonly (readonly [Item, Item])[], tol: number): { t: V3; all: (readonly [Item, Item])[] } {
  const list = l.map((p) => ({ p, by: shifts(p) }));
  const solve = (by: readonly (readonly [V3, number])[]): V3 => {
    let t: V3 = [0, 0, 0];
    const span: V3[] = [];
    for (const [n, d] of by) {
      const u = span.reduce((s, e) => addScaled(s, e, -dot(s, e)), n);
      const w = len(u);
      if (w < 0.05) continue;
      t = addScaled(t, u, (d - dot(n, t)) / (w * w));
      span.push(scale(u, 1 / w));
    }
    return t;
  };
  const ones: { t: V3; by: [V3, number][] }[] = [];
  for (const { by } of list) {
    const t = solve(by);
    if (ones.length < 24 && !ones.some((o) => dist(o.t, t) <= tol)) ones.push({ t, by });
  }
  let best = { t: ones[0]!.t, all: [list[0]!.p] as (readonly [Item, Item])[], more: 0, off: 0 };
  const test = (t: V3, used: number): void => {
    let off = 0;
    const all = list.flatMap(({ p, by }) => {
      const e = by.reduce((m, [n, d]) => Math.max(m, Math.abs(dot(n, t) - d)), 0);
      if (e > 2 * tol) return [];
      off = Math.max(off, e);
      return [p];
    });
    const more = all.length - used;
    if (more > best.more || (more && more === best.more && off < best.off)) best = { t, all, more, off };
  };
  for (const { t } of ones) test(t, 1);
  ones.forEach((x, i) => {
    for (const y of ones.slice(i + 1)) test(solve([...x.by, ...y.by]), 2);
  });
  return best;
}

/** 매끈하게 이은 두 면 사이의 반 바퀴보다 좁은 원기둥 · 원환, 필렛 셋이 만나는 모서리의 구 */
function isFillet(faces: readonly Piece[], g: Group, tol: number): boolean {
  const own = new Set(faces);
  const soft = [...new Set(faces.flatMap((p) => [...p.soft]))].filter((q) => !own.has(q) && q.g);
  if (g.k === 3) return soft.length >= 3;
  if (g.k !== 1 && g.k !== 4) return false;
  const flat = soft.filter((q) => q.g!.k === 0);
  const turn = (p: Piece, q: Piece): boolean => len(cross(p.g!.a, q.g!.a)) > 0.05;
  if (g.k === 1) return flat.some((p) => flat.some((q) => turn(p, q)));
  // 관(굽힌 파이프)의 원환은 곧은 관 — 같은 반지름의 원기둥 — 과 이어진다
  if (soft.some((q) => q.g!.k === 1 && Math.abs(q.g!.r - g.r2) <= tol && Math.abs(dot(q.g!.a, g.a)) < 0.9)) return false;
  return soft.length >= 2 && !(soft.length === 2 && flat.length === 2 && !turn(flat[0]!, flat[1]!));
}

const NAMES: readonly FaceWhat[] = ['plane', 'cylinder', 'cone', 'sphere', 'torus'];
/** 이름과 치수 */
function named(p: Part, x: Item, was?: Item): { what: FaceWhat; size?: ['d' | 'r', number] } {
  const g = x.g;
  if (!g || (was && !was.g)) return { what: 'free' };
  if (x.fillet) return { what: 'fillet', size: ['r', g.k === 4 ? g.r2 : g.r] };
  if (g.k === 1) return { what: 'cylinder', size: round(x.faces.flatMap((f) => trisOf(p, f)), g) ? ['d', 2 * g.r] : ['r', g.r] };
  if (g.k === 3) return { what: 'sphere', size: ['r', g.r] };
  return { what: NAMES[g.k]! };
}

/** 짝이 될 수 있는 두 면: 종류와 안팎이 같고, 평평한 면 · 축은 많이 기울지 않은 것 */
function alike(x: Item, y: Item): boolean {
  // 자유 곡면은 어느 면이든 될 수 있다(평평하던 면의 한 곳을 부풀림)
  if (!x.g || !y.g) return true;
  if (x.g.k !== y.g.k || x.g.sg !== y.g.sg || x.fillet !== y.fillet) return false;
  const c = dot(x.g.a, y.g.a);
  return x.g.k === 3 || (x.g.k === 0 || x.g.k === 2 ? c : Math.abs(c)) > 0.8;
}
/** 두 면이 떨어진 정도: 평면은 법선 쪽, 원기둥은 축 사이, 나머지는 가운데 사이 */
function apart(x: Item, y: Item): number {
  const [g, h] = [x.g, y.g];
  if (!g || !h || (g.k !== 0 && g.k !== 1)) return dist(x.K, y.K);
  const d = sub(h.q, g.q);
  return g.k === 0 ? Math.abs(dot(sub(h.K, g.K), h.a)) + 1e-3 * dist(x.K, y.K) : len(addScaled(d, h.a, -dot(d, h.a)));
}

const DEG = 180 / Math.PI;
/** 짝이 된 두 면이 어떻게 다른지. 값이 다르다고 볼 문턱(near)을 넘은 것이 없으면(파일이 반올림한 만큼) 더 낮추어 보고, 그래도 없으면 다르다고만 */
function change(a: Part, b: Part, x: Item, y: Item, near: number): Partial<FaceLine> {
  for (const eps of [near, near / 4]) {
    const l = changeAt(a, b, x, y, eps);
    if (l.was?.length || l.move || l.turn || l.gap) return l;
  }
  return { op: 'odd' };
}
function changeAt(a: Part, b: Part, x: Item, y: Item, near: number): Partial<FaceLine> {
  const [g, h] = [x.g, y.g];
  if (!g || !h) {
    const gap = farthest(a, b, x.faces, y.faces);
    return gap && gap.d > 0 ? { gap } : {};
  }
  const out: Partial<FaceLine> & { was: FaceLine['was'] } = { was: [] };
  const lean = g.k === 3 ? 0 : Math.atan2(len(cross(g.a, h.a)), Math.abs(dot(g.a, h.a)));
  const tilted = lean * Math.max(g.R, h.R) > near;
  if (tilted) out.turn = lean * DEG;
  if (g.k === 0) {
    // 기울었으면 옮긴 거리는 자리마다 다르다
    if (!tilted) out.move = Math.abs(dot(sub(h.q, g.q), h.a));
    return out;
  }
  const small = g.k === 4 && x.fillet;
  const [r0, r1] = g.k === 4 ? [g.r2, h.r2] : [g.r, h.r];
  const full = g.k === 1 && !x.fillet && [[a, x], [b, y]].every(([p, z]) => round((z as Item).faces.flatMap((f) => trisOf(p as Part, f)), (z as Item).g!));
  if (g.k !== 2 && Math.abs(r0 - r1) > near / 2) out.was.push(full ? { name: 'd', a: 2 * r0, b: 2 * r1 } : { name: 'r', a: r0, b: r1 });
  if (g.k === 2 && Math.abs(Math.atan(g.ta) - Math.atan(h.ta)) * Math.max(g.R, h.R) > near) out.was.push({ name: 'angle', a: 2 * Math.atan(g.ta) * DEG, b: 2 * Math.atan(h.ta) * DEG });
  // 필렛은 두 면을 따라 자리가 정해진다: 반지름이 바뀌면 축도 옮겨지므로 반지름만 말한다
  if (x.fillet && out.was.length) return out;
  if (small && Math.abs(g.r - h.r) > near / 2) return out;
  const d = sub(h.q, g.q);
  const off = g.k === 2 ? sub(apex(h), apex(g)) : g.k === 1 ? addScaled(d, h.a, -dot(d, h.a)) : d;
  // 각이 바뀐 원뿔은 꼭짓점이 어디로 갔는지가 옮긴 거리가 아니다
  if (!tilted && !(g.k === 2 && out.was.length) && len(off) > near) out.move = len(off);
  return out;
}

/** 지금 자유 곡면 위에서 앞 곡면과 가장 멀리 떨어진 곳: 곡면 조각마다 둔 점에서 재고 가장 먼 점 둘레를 더 좁혀 본다 */
function farthest(a: Part, b: Part, xs: readonly Piece[], ys: readonly Piece[]): { d: number; at: V3 } | null {
  const back = invert(a.T)!;
  const olds = xs.map((p) => {
    const body = a.side.shape.bodies[p.at[0]]!;
    return { surf: body.job.faces[p.at[1]]!.surf!, inv: mul(body.inv, back), s: body.s, hint: null as [number, number] | null };
  });
  const gap = (p: V3): number =>
    olds.reduce((m, o) => {
      const q = transformPoint(o.inv, p);
      let d = Infinity;
      for (const hint of o.hint ? [o.hint, null] : [null]) {
        const [u, v] = o.surf.project(q, hint);
        const e = dist(o.surf.point(u, v), q) * o.s;
        if (e < d) [d, o.hint] = [e, [u, v]];
      }
      return Math.min(m, d);
    }, Infinity);
  let best: { d: number; at: V3 } | null = null;
  for (const y of ys) {
    const { job, xf } = b.side.shape.bodies[y.at[0]]!;
    const { surf, uv } = job.faces[y.at[1]]!;
    if (!surf || !uv) return null;
    const v0 = job.vStart[y.at[1]]!;
    const tri: [number, number][][] = [];
    for (let t = job.faceTri[y.at[1]]!; t < job.faceTri[y.at[1] + 1]!; t++) tri.push([0, 1, 2].map((k) => [uv[(job.I[t * 3 + k]! - v0) * 2]!, uv[(job.I[t * 3 + k]! - v0) * 2 + 1]!]));
    const inside = (u: number, v: number): boolean =>
      tri.some(([p, q, r]) => {
        const s = [[p!, q!], [q!, r!], [r!, p!]].map(([m, n]) => (n![0] - m![0]) * (v - m![1]) - (n![1] - m![1]) * (u - m![0]));
        return s.every((x) => x >= 0) || s.every((x) => x <= 0);
      });
    const few = tri.filter((_, i) => i % Math.max(1, Math.ceil(tri.length / 200)) === 0).map((t): [number, number] => [(t[0]![0] + t[1]![0] + t[2]![0]) / 3, (t[0]![1] + t[1]![1] + t[2]![1]) / 3]);
    let top: { d: number; u: number; v: number } | null = null;
    const look = (u: number, v: number): boolean => {
      const d = gap(transformPoint(xf, surf.point(u, v)));
      if (!Number.isFinite(d) || d <= (top?.d ?? 0)) return false;
      top = { d, u, v };
      return true;
    };
    for (const [u, v] of [...cellPoints(job, y.at[1]), ...few]) if (Number.isFinite(u + v)) look(u, v);
    if (!top) continue;
    let [lu, hu, lv, hv] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const t of tri) for (const [u, v] of t) [lu, hu, lv, hv] = [Math.min(lu, u), Math.max(hu, u), Math.min(lv, v), Math.max(hv, v)];
    let [su, sv] = [(hu - lu) / 32, (hv - lv) / 32];
    for (let i = 0; i < 40 && su > 1e-5 * (hu - lu); i++) {
      const at: { u: number; v: number } = top;
      const ups = [[su, 0], [-su, 0], [0, sv], [0, -sv], [su, sv], [-su, -sv], [su, -sv], [-su, sv]].filter(([p, q]) => inside(at.u + p!, at.v + q!) && look(at.u + p!, at.v + q!));
      if (!ups.length) [su, sv] = [su / 2, sv / 2];
    }
    const { d, u, v } = top as { d: number; u: number; v: number };
    if (d > (best?.d ?? 0)) best = { d, at: transformPoint(xf, surf.point(u, v)) };
  }
  return best;
}

/** 평면에서 재료 쪽으로 곧장 들어가 처음 만나는 것이 나란한 평면 하나면 그 거리와 그 곡면(면 정보의 「두께」와 같은 뜻) */
function thickness(p: Part, x: Item, near: number): { d: number; tag: number } | null {
  const g = x.g!;
  const n = scale(g.a, -1);
  const own: { at: V3; w: number }[] = [];
  for (const f of x.faces) {
    const t = trisOf(p, f);
    for (let i = 0; i + 2 < t.length; i += 3) own.push({ at: scale(add(add(t[i]!, t[i + 1]!), t[i + 2]!), 1 / 3), w: len(cross(sub(t[i + 1]!, t[i]!), sub(t[i + 2]!, t[i]!))) });
  }
  const rays = own.sort((q, r) => r.w - q.w).slice(0, 6).map(({ at }) => ({ at, t: Infinity, hit: null as Piece | null }));
  const mine = new Set(x.faces);
  for (const q of p.pieces) {
    if (q.at[0] !== x.faces[0]!.at[0] || mine.has(q) || !rays.some((r) => meets(boxOf(p, q), r.at, n, r.t))) continue;
    const t = trisOf(p, q);
    for (let i = 0; i + 2 < t.length; i += 3)
      for (const r of rays) {
        const d = crossAt(r.at, n, t[i]!, t[i + 1]!, t[i + 2]!);
        if (d > near && d < r.t) Object.assign(r, { t: d, hit: q });
      }
  }
  const [one] = rays;
  if (!one?.hit?.g || one.hit.g.k !== 0) return null;
  const d = dot(sub(one.hit.g.q, g.q), n);
  return rays.every((r) => r.hit?.g?.k === 0 && r.hit.tag === one.hit!.tag && len(cross(r.hit.g.a, g.a)) < 1e-3 && dot(r.hit.g.a, g.a) < 0 && Math.abs(r.t - d) <= near + 1e-3 * d) ? { d, tag: one.hit.tag } : null;
}

// ───────────────────────── 구멍 ─────────────────────────

const parallel = (x: HoleAt, y: HoleAt): boolean => len(cross(x.out, y.out)) < 1e-3;
/** 구멍의 다른 점. 관통 구멍의 깊이는 판의 두께라 말하지 않는다 */
function holeChange(x: HoleAt, y: HoleAt, near: number): Pick<FaceLine, 'was' | 'notes'> {
  const was: FaceLine['was'] = [];
  const notes: Note[] = [];
  const size = (name: SizeName, a = 0, b = 0, eps = near): void => {
    if (Math.abs(a - b) > eps) was.push({ name, a, b });
  };
  const fuzzy = (v: number): number => (x.h.approx || y.h.approx ? 1e-2 * v : 0) + near;
  size('d', x.d, y.d);
  if (x.h.through !== y.h.through) notes.push(y.h.through ? 'opened' : 'closed');
  else if (!x.h.through && !x.h.meets && !y.h.meets) size('depth', x.depth, y.depth, fuzzy(y.depth));
  if (!x.h.through && !y.h.through) {
    if (x.h.bottom !== y.h.bottom) notes.push('bottom');
    else size('tip', x.h.angle, y.h.angle, 0.05);
  }
  const kindsOf = (h: HoleAt, k: HoleStep['kind']): HoleStep[] => h.steps.filter((s) => s.kind === k).sort((p, q) => p.d - q.d);
  for (const k of ['bore', 'sink', 'groove', 'key'] as const) {
    const [p, q] = [kindsOf(x, k), kindsOf(y, k)];
    const other = (s: HoleStep, i: number): boolean => Math.abs(s.d - q[i]!.d) > near || Math.abs((s.depth ?? 0) - (q[i]!.depth ?? 0)) > fuzzy(s.depth ?? 0) || s.n !== q[i]!.n || Math.abs((s.angle ?? 0) - (q[i]!.angle ?? 0)) > 0.05;
    if (k === 'groove' || k === 'key') {
      if (p.length !== q.length || p.some(other)) notes.push('groove');
    } else if (p.length !== q.length) notes.push(`${k}${q.length > p.length ? '+' : '-'}`);
    else
      p.forEach((s, i) => {
        size(k === 'bore' ? 'boreD' : 'sinkD', s.d, q[i]!.d);
        if (k === 'bore') size('boreDepth', s.depth, q[i]!.depth, fuzzy(s.depth ?? 0));
        else size('sinkAngle', s.angle, q[i]!.angle, 0.05);
      });
  }
  return { was, notes: [...new Set(notes)] };
}

function holeLines(A: readonly HoleAt[], B: readonly HoleAt[], near: number, say: (line: Partial<FaceLine> & { what: FaceWhat }, old: readonly Piece[], now: readonly Piece[]) => void): void {
  const [oa, ob] = [new Set(A), new Set(B)];
  const off = (x: HoleAt, y: HoleAt): V3 => {
    const d = sub(y.mouth, x.mouth);
    // 관통 구멍은 축을 따라 옮길 수 없다. 단이 있으면 단의 자리가 여는 쪽을 따른다
    return x.h.through && y.h.through && !x.steps.length ? addScaled(d, y.out, -dot(d, y.out)) : d;
  };
  const aside = (x: HoleAt, y: HoleAt): number => {
    const d = sub(y.mouth, x.mouth);
    return len(addScaled(d, y.out, -dot(d, y.out)));
  };
  /** 단이 없는 관통 구멍은 여는 쪽이 따로 없다: 밑에서 판 막힌 구멍을 뚫은 것도 같은 구멍이다(617차 — 없어짐과 새로 생김으로 적던 것) */
  const either = (x: HoleAt): boolean => x.h.through && !x.steps.length;
  const facing = (x: HoleAt, y: HoleAt): boolean => parallel(x, y) && (dot(x.out, y.out) > 0 || (x.h.through && y.h.through) || (x.h.through !== y.h.through && (either(x) || either(y))));
  const tell = (x: HoleAt, y: HoleAt): void => {
    oa.delete(x);
    ob.delete(y);
    const d = off(x, y);
    // 축을 따라서는: 지름 · 깊이가 그대로인데 바닥이나 단의 자리가 달라졌을 때만 옮겨진 것이다
    const stirred = [...x.faces, ...y.faces].some((p) => p.state === 2);
    for (const eps of stirred ? [near, near / 4] : [near]) {
      const { was, notes } = holeChange(x, y, eps);
      const same = !was.length && !notes.length;
      const move = aside(x, y) > eps ? (same ? len(d) : aside(x, y)) : same && stirred && dot(x.out, y.out) > 0 && len(d) > eps ? len(d) : 0;
      if (!same || move) return say({ what: 'hole', size: ['d', y.d], was, notes, ...(move ? { move } : {}) }, x.faces, y.faces);
    }
  };
  const line = new Map<string, HoleAt[]>();
  // 1. 축이 같은 구멍끼리: 여는 자리가 가까운 것부터
  const coax: { x: HoleAt; y: HoleAt; d: number }[] = [];
  const cell = Math.max(1, near * 50);
  const spot = (p: V3): string[] => [0, 1].flatMap((i) => [0, 1].flatMap((j) => [0, 1].map((k) => [i, j, k].map((o, c) => Math.floor(p[c]! / cell + o / 2)).join())));
  const foot = (h: HoleAt): V3 => addScaled(h.mouth, h.out, -dot(h.mouth, h.out));
  for (const y of B) for (const k of spot(foot(y))) (line.get(k) ?? line.set(k, []).get(k)!).push(y);
  for (const x of A) for (const y of new Set(spot(foot(x)).flatMap((k) => line.get(k) ?? []))) if (facing(x, y) && aside(x, y) <= near) coax.push({ x, y, d: Math.abs(x.d - y.d) + dist(x.mouth, y.mouth) });
  coax.sort((p, q) => p.d - q.d);
  // 같은 축에 있어도 서로 닿지 않는 두 구멍(두 벽의 구멍)은 따로다
  const reach = (h: HoleAt): number => (h.depth || h.d) + near;
  for (const { x, y } of coax) if (oa.has(x) && ob.has(y) && dist(x.mouth, y.mouth) <= Math.max(reach(x), reach(y)) + Math.max(x.d, y.d)) tell(x, y);
  // 2. 규격이 같은 것끼리 옮겨진 것
  const plain = (x: HoleAt, y: HoleAt): boolean => {
    const c = holeChange(x, y, near);
    return !c.was.length && !c.notes.length;
  };
  const specs: { a: HoleAt[]; b: HoleAt[] }[] = [];
  const like = (x: HoleAt, y: HoleAt): boolean => facing(x, y) && plain(x, y);
  for (const x of oa) {
    const s = specs.find((l) => like(l.a[0]!, x));
    if (s) s.a.push(x);
    else specs.push({ a: [x], b: [] });
  }
  for (const y of ob) specs.find((l) => like(l.a[0]!, y))?.b.push(y);
  for (const { a: p, b: q } of specs) {
    for (const [s, t] of pairUp(p, q, (h) => (h.h.through ? foot(h) : h.mouth), 1.5 * p[0]!.d, near)) tell(s, t);
    // 수가 같은데 짝을 정할 수 없으면(볼트 구멍 넷을 돌려 뚫음) 자리가 다르다고만 한다
    const [r, s] = [p.filter((h) => oa.has(h)), q.filter((h) => ob.has(h))];
    if (r.length && r.length === s.length) {
      say({ what: 'hole', op: 'seats', n: r.length, size: ['d', r[0]!.d] }, r.flatMap((h) => h.faces), s.flatMap((h) => h.faces));
      for (const h of r) oa.delete(h);
      for (const h of s) ob.delete(h);
    }
  }
  // 3. 크기까지 바뀐 채 옮겨진 것은 두 원이 겹칠 때만 같은 구멍으로
  const lap = [...oa].flatMap((x) => [...ob].flatMap((y) => (facing(x, y) && aside(x, y) < Math.max(x.d, y.d) / 2 && Math.abs(dot(sub(y.mouth, x.mouth), y.out)) <= Math.max(reach(x), reach(y)) ? [{ x, y, d: aside(x, y) }] : []))).sort((p, q) => p.d - q.d);
  for (const { x, y } of lap) if (oa.has(x) && ob.has(y)) tell(x, y);
  // 4. 나머지는 빠지고 더해진 것
  for (const x of oa) if (x.faces.some((p) => p.state === 2)) say({ what: 'hole', op: 'gone', size: ['d', x.d] }, x.faces, []);
  for (const y of ob) if (y.faces.some((p) => p.state === 2)) say({ what: 'hole', op: 'new', size: ['d', y.d] }, [], y.faces);
}

/** 똑같은 말은 한 줄로 */
function merged(lines: readonly FaceLine[]): FaceLine[] {
  const out = new Map<string, FaceLine>();
  const n = (v: number | undefined): string => (v === undefined ? '' : v.toFixed(3));
  lines.forEach((l, i) => {
    const same = l.what === 'faces' || l.gap ? `${i}` : [l.what, l.op, l.size?.[0], n(l.size?.[1]), n(l.move), n(l.turn), ...l.was.map((w) => `${w.name}${n(w.a)}>${n(w.b)}`), ...l.notes].join('|');
    const had = out.get(same);
    if (!had) out.set(same, { ...l });
    else {
      had.n += l.n;
      for (const f of l.now) had.now.push(f);
      for (const f of l.old) had.old.push(f);
    }
  });
  const order: FaceWhat[] = ['hole', 'fillet', 'plane', 'cylinder', 'cone', 'sphere', 'torus', 'free', 'faces'];
  return [...out.values()].sort((p, q) => order.indexOf(p.what) - order.indexOf(q.what));
}

/** b와 c가 면의 차례까지 같은 형상인지(T는 b → c). 자리를 좌표에 바로 적은 파일은 같은 부품을 저마다 적으므로, 같으면 b에서 찾은 면 번호를 그대로 쓴다 */
export function sameFaces(b: Shape, c: Shape, T: M4): boolean {
  const tol = 2 * Math.max(b.tol, c.tol);
  const flat = (l: readonly (readonly [number, number])[]): string => l.map((x) => key(x)).join();
  return b.groups.length === c.groups.length && flat(b.free) === flat(c.free) && b.groups.every((g, i) => flat(g.at) === flat(c.groups[i]!.at) && onSame(turnGroup(g, T), c.groups[i]!, tol, 1) && dist(transformPoint(T, g.K), c.groups[i]!.K) <= 4 * tol);
}
