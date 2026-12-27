/**
 * 판금 알아보기(588차 — 순수, DOM 없음. 검사 워커 check.worker.ts가 화면 밖에서 돌린다): 닫힌 입체 하나의 면 표 · 모서리 표 · 그물에서, 두께가 한결같은 판을 원기둥 굽힘으로 이은 부품이면
 * 펼칠 조각들과 그 이음을 돌려준다. 놓는 셈(K를 곱하는 일)은 sheetflat.ts.
 *
 * - 살갗: 가장 넓은 면에서 시작해, 같은 평면 · 같은 원기둥과 접하며 이어진 평면 · 원기둥으로 번진다. 가장 넓은 면에서 재료 쪽으로 곧장 들어가 처음 나오는 면까지가 두께이고, 그 면에서 뒤쪽 살갗을
 *   따로 번진다. 원기둥은 같은 축에 반지름이 꼭 두께만큼 다른 짝이 있어야 굽힘이다
 * - 두 살갗을 견준다: 굽힘의 수와 각, 고리의 수, 평평한 조각마다 테두리의 넓이와 상자가 같아야 한다. 다르면 판금이라 하지 않고 까닭을 말한다. 구멍만은 같은 가운데의 두 원이면
 *   (접시 자리 · 카운터보어) 작은 쪽으로 받는다. 굽힘을 지나는 구멍은 안과 밖의 모양이 다를 수 있어, 보이는 면의 것을 쓰고 그 수를 센다
 * - 보이는 면은 굽힘이 올라오는 쪽(굽힘의 안쪽 면이 더 많은 쪽)이다
 * - 토막: 평평한 조각의 모서리는 파일의 식 그대로(outline.ts edgeSegs), 굽힘 띠의 모서리는 (각, 축 방향)으로 옮긴 곡선을 3차 스플라인으로 맞춘다(띠의 반지름에서 잰 어긋남 1e-4 mm 안)
 * 좌표는 그물 좌표(장면 단위, 자리 변환 앞)라 거울 자리도 부품의 제 모양이다
 */
import { bsplineEval, type CurveEval, edgeCurve, ellipseEval } from '../edgecurve';
import { shapeKind } from '../facekind';
import type { StepEdgeTable } from '../scene';
import type { HoleShape } from './holes';
import { chain, edgeSegs, extremes, type Flat, flip, green, type P2, type Piece, type Seg, segEnd, segStart } from './outline';
import { Points } from './points';
import { allowance, along, mapSeg, seatAt, seatsOf, type SheetBend, type SheetJoin, type SheetPlan, type SheetSeg, joined, splineAt } from './sheetflat';

export type SheetShape = HoleShape & Pick<StepEdgeTable, 'curveStart' | 'curves'> & {
  /** 1 mm가 장면 단위로 얼마인지 */
  mm: number;
};
/**
 * 펼치지 않은 까닭: mesh 닫힌 입체의 면과 모서리를 읽을 수 없음, flat 굽힌 곳이 없음, thick 두께가 고르지 않음, bend 안과 밖이 같은 축에 두께만큼 다른 원기둥이 아닌 굽힘,
 * sharp 둥글지 않게 꺾이거나 맞붙은 판, formed 원기둥이 아닌 굽은 면(늘여 눌러 낸 모양 · 원뿔), edge 가장자리가 판에 수직이 아님, closed 닫힌 고리. 펼치면 겹치는지는 K를 아는 쪽(sheetflat.ts flatten)이 본다
 */
export type SheetFail = 'mesh' | 'flat' | 'thick' | 'bend' | 'sharp' | 'formed' | 'edge' | 'closed';
export type SheetResult = SheetPlan | { why: SheetFail };

/** 검사 워커 메시지: 서로 다른 형상들 → 보낸 차례대로의 답 */
export type SheetRequest = { id: number; type: 'sheets'; shapes: SheetShape[]; level?: true };
export type SheetResponse =
  | { id: number; type: 'progress'; done: number; total: number }
  | { id: number; type: 'sheets'; sheets: SheetResult[] }
  | { id: number; type: 'error'; message: string };

type V3 = [number, number, number];
const TURN = 2 * Math.PI;
const dot = (a: ArrayLike<number>, b: ArrayLike<number>): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const sub = (a: ArrayLike<number>, b: ArrayLike<number>): V3 => [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!];
const plus = (a: V3, b: V3, k: number): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const len = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
const unit = (a: V3): V3 => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const square = (a: V3): [V3, V3] => {
  const u = unit(Math.abs(a[0]) < 0.6 ? cross(a, [1, 0, 0]) : cross(a, [0, 1, 0]));
  return [u, cross(a, u)];
};
const wrap = (v: number): number => v - TURN * Math.round(v / TURN);

/** 두 면의 방향이 이어진다고 볼 각(라디안) — 방향을 소수 셋째 자리로 적은 파일까지. 1° 꺾인 것은 각진 것이다 */
const SMOOTH = 4e-3;
/** 파일 좌표의 반올림(mm) */
const ROUNDING = 2e-3;
/** 띠의 곡선을 맞출 어긋남(mm) */
const FIT = 1e-4;

/** 살갗의 조각: 평면 하나나 원기둥 하나 위에 이어진 면들 */
interface Region {
  bend: boolean;
  faces: number[];
  /** 평면이면 바깥 법선, 원기둥이면 축 */
  a: V3;
  o: V3;
  X: V3;
  Y: V3;
  /** 원기둥의 반지름과, 바깥이 축에서 먼 쪽인지(1 볼록 · −1 오목) */
  r: number;
  sign: number;
  /** 꼭짓점(Points 번호) → 풀어 편 각 */
  turn: Map<number, number>;
  loops: Bit[][];
  /** 띠의 가로 범위(부호를 붙인 각) */
  span: P2;
}
/** 고리의 토막: 모서리 쪽 side(모서리 × 2 + 0 · 1)의 것 */
interface Bit extends Piece {
  side: number;
  on: number;
  /** 다른 조각과 접하며 이어지는 선이면 그 조각, 아니면 −1 */
  over: number;
  next?: Bit;
}
interface Skin {
  regions: Region[];
  of: Int32Array;
  joins: SheetJoin[];
  loops: Bit[][];
  /** 펼친 자리에서 잰 고리의 넓이(바깥이 양수) */
  areas: number[];
}

/** 모서리마다 양쪽 면(holes.ts와 같은 길): 꺾은선 가운데 선분 하나를 두 면의 삼각형 변과 맞춘다 */
function sidesOf({ positions: P, indices: I, triStart, kinds, edges: E, segStart: S, edgeKinds }: HoleShape): { pts: Points; face: Int32Array; dir: Int8Array; tri: Int32Array; ends: Int32Array; uses: Uint8Array; pid: Int32Array } {
  const ne = edgeKinds.length;
  const pts = new Points(ne * 4 + 1);
  const ends = new Int32Array(ne * 2).fill(-1);
  const wide = ne * 4 + 1;
  const pair = (a: number, b: number): number => (a < b ? a * wide + b : b * wide + a);
  const by = new Map<number, number>();
  const mid = new Int32Array(ne);
  const uses = new Uint8Array(ne);
  for (let e = 0; e < ne; e++) {
    const [s0, s1] = [S[e]!, S[e + 1]!];
    if (s1 <= s0) continue;
    ends[e * 2] = pts.id(E, s0 * 6, true);
    ends[e * 2 + 1] = pts.id(E, (s1 - 1) * 6 + 3, true);
    for (let j = 0; j < s1 - s0; j++) {
      const g = s0 + ((((s1 - s0 - 1) >> 1) + j) % (s1 - s0));
      const [a, b] = [pts.id(E, g * 6, true), pts.id(E, g * 6 + 3, true)];
      if (a === b) continue;
      const k = pair(a, b);
      // 두 모서리가 같은 선분을 쓰면 어느 것의 면인지 모른다
      if (by.has(k)) uses[by.get(k)!] = uses[e] = 9;
      else by.set(k, e);
      mid[e] = a;
      break;
    }
  }
  const pid = new Int32Array(P.length / 3);
  for (let v = 0; v < pid.length; v++) pid[v] = pts.id(P, v * 3);
  const face = new Int32Array(ne * 2).fill(-1);
  const dir = new Int8Array(ne * 2);
  const tri = new Int32Array(ne * 2);
  for (let f = 0; f < kinds.length; f++)
    for (let t = triStart[f]! * 3; t < triStart[f + 1]! * 3; t += 3)
      for (let k = 0; k < 3; k++) {
        const [i, j] = [t + k, t + ((k + 1) % 3)].map((x) => (I ? I[x]! : x)) as [number, number];
        const [a, b] = [pid[i]!, pid[j]!];
        const e = a < 0 || b < 0 || a === b ? undefined : by.get(pair(a, b));
        if (e === undefined) continue;
        const u = uses[e]!;
        if (u < 9) uses[e] = u + 1;
        if (u > 1) continue;
        face[e * 2 + u] = f;
        dir[e * 2 + u] = mid[e] === a ? 1 : -1;
        tri[e * 2 + u] = t;
      }
  return { pts, face, dir, tri, ends, uses, pid };
}

/** 592차: level이면 굽힌 곳이 없는 판도 윤곽까지 읽는다(가공 견적의 자르는 길이). 아니면 까닭 flat에서 그친다 */
export function readSheet(s: SheetShape, level = false): SheetResult {
  const { positions: P, indices: I, triStart, params: fp, edges: E, segStart: S, mm } = s;
  const nf = s.kinds.length;
  const ne = s.edgeKinds.length;
  const kind = (f: number): string => shapeKind(s, f, s.faceNames);
  const v3 = (a: ArrayLike<number>, i: number): V3 => [a[i]!, a[i + 1]!, a[i + 2]!];
  const at = (t: number): number => (I ? I[t]! : t) * 3;
  const corner = (t: number): V3 => v3(P, at(t));
  const size = (() => {
    const lo: V3 = [Infinity, Infinity, Infinity];
    const hi: V3 = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < E.length; i++) {
      lo[i % 3] = Math.min(lo[i % 3]!, E[i]!);
      hi[i % 3] = Math.max(hi[i % 3]!, E[i]!);
    }
    return len(sub(hi, lo));
  })();
  if (!ne || !(size > 0 && size < Infinity)) return { why: 'mesh' };
  let near = Math.max(ROUNDING * mm, size * 1e-6);
  const table = { segStart: S, kinds: s.edgeKinds, params: s.edgeParams, curveStart: s.curveStart, curves: s.curves } as unknown as StepEdgeTable;

  // ── 면 ──
  const axis = (f: number): V3 => unit(v3(fp, f * 8 + 2));
  const base = (f: number): V3 => v3(fp, f * 8 + 5);
  const area2 = new Float64Array(nf);
  /** 면의 가장 넓은 삼각형 */
  const widest = new Int32Array(nf).fill(-1);
  for (let f = 0; f < nf; f++) {
    let most = 0;
    for (let t = triStart[f]! * 3; t < triStart[f + 1]! * 3; t += 3) {
      const l = len(cross(sub(corner(t + 1), corner(t)), sub(corner(t + 2), corner(t))));
      area2[f]! += l;
      if (l > most) [most, widest[f]] = [l, t];
    }
  }
  const normalOf = (t: number): V3 => unit(cross(sub(corner(t + 1), corner(t)), sub(corner(t + 2), corner(t))));
  const middle = (t: number): V3 => [0, 1, 2].map((k) => (P[at(t) + k]! + P[at(t + 1) + k]! + P[at(t + 2) + k]!) / 3) as V3;
  /** 축에서 점으로 가는 방향 */
  const outward = (p: V3, f: number): V3 => {
    const a = axis(f);
    const d = sub(p, base(f));
    return unit(plus(d, a, -dot(d, a)));
  };
  const signs = new Int8Array(nf);
  const signOf = (f: number): number => (signs[f] ||= dot(normalOf(widest[f]!), outward(middle(widest[f]!), f)) < 0 ? -1 : 1);
  const usable = (f: number): boolean => widest[f]! >= 0 && (kind(f) === 'plane' || kind(f) === 'cylinder');
  const apart = (p: V3, a: V3): number => len(cross(p, a));
  const coaxial = (f: number, g: number): boolean => apart(axis(f), axis(g)) < SMOOTH && apart(sub(base(g), base(f)), axis(f)) <= near * 2 + Math.abs(dot(sub(base(g), base(f)), axis(f))) * 1e-6;

  // ── 두께: 가장 넓은 면에서 재료 쪽으로 ──
  let first = -1;
  for (let f = 0; f < nf; f++) if (usable(f) && (first < 0 || area2[f]! > area2[first]!)) first = f;
  if (first < 0) return { why: 'mesh' };
  const flat = kind(first) === 'plane';
  /** 면 first의 삼각형 k의 가운데에서 재료 쪽으로 들어가 처음 나오는 면과 거리 */
  const through = (k: number): [face: number, far: number] => {
    const from = middle(k);
    const down = flat ? (axis(first).map((v) => -v) as V3) : (outward(from, first).map((v) => -v * signOf(first)) as V3);
    let [hit, far] = [-1, Infinity];
    for (let f = 0; f < nf; f++) {
      if (f === first) continue;
      for (let t = triStart[f]! * 3; t < triStart[f + 1]! * 3; t += 3) {
        const a = corner(t);
        const [e1, e2, q] = [sub(corner(t + 1), a), sub(corner(t + 2), a), sub(from, a)];
        const h = cross(down, e2);
        const det = dot(e1, h);
        if (det === 0) continue;
        const u = dot(q, h) / det;
        const x = cross(q, e1);
        const w = dot(down, x) / det;
        const d = dot(e2, x) / det;
        if (u >= 0 && w >= 0 && u + w <= 1 && d > near && d < far) [hit, far] = [f, d];
      }
    }
    return [hit, far];
  };
  // 가운데가 기운 구멍 벽 위에 놓일 수도 있으니 넓은 삼각형 다섯에서
  const from = Array.from({ length: triStart[first + 1]! - triStart[first]! }, (_, k) => (triStart[first]! + k) * 3)
    .map((k) => ({ k, l: len(cross(sub(corner(k + 1), corner(k)), sub(corner(k + 2), corner(k)))) }))
    .sort((p, q) => q.l - p.l)
    .slice(0, 5);
  let behind = -1;
  let t = 0;
  for (const { k } of from) {
    const [f, far] = through(k);
    if (f < 0 || !usable(f) || kind(f) !== kind(first)) continue;
    if (flat ? dot(axis(first), axis(f)) > SMOOTH ** 2 - 1 : !coaxial(first, f) || signOf(first) === signOf(f)) continue;
    const thick = flat ? Math.abs(dot(sub(base(f), base(first)), axis(first))) : Math.abs(fp[f * 8]! - fp[first * 8]!);
    if (Math.abs(thick - far) > 3 * near + far * 0.02) continue;
    [behind, t] = [f, thick];
    break;
  }
  if (behind < 0) return { why: 'thick' };
  // 인치를 소수 셋째 자리로 적은 파일도 있다: 두께의 500분의 1까지는 같은 자리다
  near = Math.max(near, t / 500);
  const slack = 2.5 * near;

  // ── 살갗을 번진다 ──
  const { face, dir, tri, ends, uses, pid } = sidesOf(s);
  const own = new Map<number, number[]>();
  for (let i = 0; i < ne * 2; i++) {
    const had = own.get(face[i]!);
    if (had) had.push(i);
    else own.set(face[i]!, [i]);
  }
  const cylinders = Array.from({ length: nf }, (_, f) => f).filter((f) => usable(f) && kind(f) === 'cylinder');
  const mates = new Map<number, boolean>();
  /** 같은 축에 반지름이 재료 쪽으로 꼭 두께만큼 다른 원기둥이 있는지 */
  const mated = (f: number): boolean => {
    let ok = mates.get(f);
    if (ok === undefined) {
      const r = fp[f * 8]! - signOf(f) * t;
      mates.set(f, (ok = r > 0 && cylinders.some((g) => Math.abs(fp[g * 8]! - r) <= slack && signOf(g) !== signOf(f) && coaxial(f, g))));
    }
    return ok;
  };
  /** 짝이 없는 굽은 면이 접해 있었는지: 둥글린 가장자리(두께보다 작은 반지름)와 그 밖 */
  const odd = { bend: false, round: false };
  const same = (f: number, g: number): boolean => {
    if (!usable(g) || kind(f) !== kind(g)) return false;
    if (kind(f) === 'plane') return dot(axis(f), axis(g)) > 0.5 && apart(axis(f), axis(g)) < SMOOTH && Math.abs(dot(sub(base(g), base(f)), axis(f))) <= near;
    return coaxial(f, g) && Math.abs(fp[f * 8]! - fp[g * 8]!) <= near && signOf(f) === signOf(g);
  };
  /** 모서리 e에서 만난 두 면이 접하며 이어지는지 */
  const link = (f: number, g: number, i: number): 'hinge' | 'wall' | 'sharp' | 'formed' => {
    const e = i >> 1;
    if (!usable(g)) {
      if (widest[g]! < 0 || Math.acos(Math.min(1, dot(normalOf(tri[i]!), normalOf(tri[i ^ 1]!)))) > 0.35) return 'wall';
      // 가장자리와 귀를 둥글린 원환 · 구는 굽힘이 아니다
      const [k, r1, r2] = [kind(g), Math.abs(fp[g * 8]!), fp[g * 8 + 1]!];
      if (k === 'torus' ? r2 <= t + slack : k === 'sphere' && r1 <= t + slack) {
        odd.round = true;
        return 'wall';
      }
      return 'formed';
    }
    const round = kind(g) === 'cylinder' ? g : kind(f) === 'cylinder' ? f : -1;
    if (round < 0) return 'wall';
    const [p, q] = [v3(E, S[e]! * 6), v3(E, (S[e + 1]! - 1) * 6 + 3)];
    const a = axis(round);
    // 원기둥의 축과 나란한 선인지: 양 끝과 가운데가 같은 줄에
    const m = v3(E, ((S[e]! + S[e + 1]!) >> 1) * 6);
    if (len(sub(q, p)) <= near || [q, m].some((x) => apart(sub(x, p), a) > near * 2)) return 'wall';
    const normal = (h: number): V3 => (kind(h) === 'plane' ? axis(h) : (outward(p, h).map((v) => v * signOf(h)) as V3));
    const bent = apart(normal(f), normal(g));
    const curved = kind(g) === 'cylinder' ? g : -1;
    if (dot(normal(f), normal(g)) < 0 || bent > SMOOTH + (4 * near) / fp[round * 8]!) return curved >= 0 && bent < 0.35 && dot(normal(f), normal(g)) > 0 && mated(curved) ? 'sharp' : 'wall';
    if (curved < 0 || mated(curved)) return 'hinge';
    if (signOf(curved) > 0 && fp[curved * 8]! < t - slack) odd.round = true;
    else odd.bend = true;
    return 'wall';
  };

  const grow = (seed: number): Skin | SheetFail => {
    const of = new Int32Array(nf).fill(-1);
    const regions: Region[] = [];
    const spread = (f0: number): number => {
      const n = regions.length;
      const faces = [f0];
      of[f0] = n;
      for (const f of faces)
        for (const i of own.get(f) ?? []) {
          const g = face[i ^ 1]!;
          if (g < 0 || of[g]! >= 0 || uses[i >> 1] !== 2 || !same(f, g)) continue;
          of[g] = n;
          faces.push(g);
        }
      const a = axis(f0);
      const [X, Y] = square(a);
      const bend = kind(f0) === 'cylinder';
      regions.push({ bend, faces, a, o: base(f0), X, Y, r: bend ? fp[f0 * 8]! : 0, sign: bend ? signOf(f0) : 1, turn: new Map(), loops: [], span: [0, 0] });
      return n;
    };
    spread(seed);
    const links = new Map<number, number>();
    for (let n = 0; n < regions.length; n++)
      for (const f of regions[n]!.faces)
        for (const i of own.get(f) ?? []) {
          if (uses[i >> 1] !== 2) return 'mesh';
          const g = face[i ^ 1]!;
          if (of[g] === n) continue;
          const how = link(f, g, i);
          if (how === 'formed' || how === 'sharp') return how;
          if (how === 'hinge') links.set(i, of[g]! >= 0 ? of[g]! : spread(g));
        }
    for (const [i, n] of links) links.set(i, of[face[i ^ 1]!] ?? n);
    // 접하지 않고 만난 두 조각: 맞붙거나 각지게 꺾인 판
    for (const [n, g] of regions.entries()) for (const f of g.faces) for (const i of own.get(f) ?? []) if (of[face[i ^ 1]!]! >= 0 && of[face[i ^ 1]!] !== n && !links.has(i)) return 'sharp';
    // 굽힘이 없으면 윤곽까지 이을 것도 없다(구멍이 만 개인 판)
    if (!level && !regions.some((g) => g.bend)) return { regions, of, joins: [], loops: [], areas: [] };
    for (const [n, g] of regions.entries()) {
      if (g.bend && !unroll(g)) return 'closed';
      const bits = g.faces.flatMap((f) => (own.get(f) ?? []).flatMap((i) => (of[face[i ^ 1]!] === n ? [] : bitsOf(g, n, i, links.get(i) ?? -1))));
      const loops = chain(bits) as Bit[][] | null;
      if (!loops?.length) return 'mesh';
      g.loops = loops;
      for (const l of loops) l.forEach((b, k) => (b.next = l[(k + 1) % l.length]!));
      if (g.bend) {
        const xs = bits.flatMap((b) => along(b.seg).map((p) => p[0]));
        g.span = [xs.reduce((m, x) => Math.min(m, x), Infinity), xs.reduce((m, x) => Math.max(m, x), -Infinity)];
        if (g.span[1] - g.span[0] > TURN - 1e-3) return 'closed';
      }
    }
    // 온 윤곽: 이어지는 선을 만나면 건너편 조각의 그 다음 토막으로
    const twin = new Map<number, Bit>();
    for (const g of regions) for (const l of g.loops) for (const b of l) if (b.over >= 0) twin.set(b.side, b);
    const loops: Bit[][] = [];
    const left = new Set(regions.flatMap((g) => g.loops.flat().filter((b) => b.over < 0)));
    for (const b0 of left) {
      const loop: Bit[] = [];
      let b = b0;
      do {
        left.delete(b);
        loop.push(b);
        b = b.next!;
        for (let k = 0; b.over >= 0; k++) {
          const other = twin.get(b.side ^ 1);
          if (!other || k > ne * 2) return 'mesh';
          b = other.next!;
        }
        if (loop.length > ne * 4) return 'mesh';
      } while (b !== b0);
      loops.push(loop);
    }
    // 놓는 차례. 돌아서 만나는 이음은 어느 K에서도 같은 자리여야 한다
    const joinAt = (b: Bit): SheetJoin | null => {
      const c = twin.get(b.side ^ 1);
      if (!c) return null;
      const [p, q] = [regions[b.on]!, regions[b.over]!];
      const d = p.bend ? p.a : q.a;
      const way = (g: Region): P2 => {
        const v: P2 = g.bend ? [0, Math.sign(dot(g.a, d))] : [dot(g.X, d), dot(g.Y, d)];
        const l = Math.hypot(...v);
        return [v[0] / l, v[1] / l];
      };
      const half = (x: Seg): P2 => {
        const [m, n] = [segStart(x), segEnd(x)];
        return [(m[0] + n[0]) / 2, (m[1] + n[1]) / 2];
      };
      return { from: b.on, to: b.over, a: half(b.seg), u: way(p), b: half(c.seg), v: way(q) };
    };
    const joins: SheetJoin[] = [];
    const extra: SheetJoin[] = [];
    const put = new Set([0]);
    for (const n of put)
      for (const b of regions[n]!.loops.flat()) {
        if (b.over < 0) continue;
        const j = joinAt(b);
        if (!j) return 'mesh';
        if (put.has(b.over)) extra.push(j);
        else {
          put.add(b.over);
          joins.push(j);
        }
      }
    const plan = planOf(regions, joins);
    for (const k of [0.3, 0.5]) {
      const seats = seatsOf(plan, (b) => allowance(plan.bends[b]!, t, k));
      for (const j of extra) {
        const [is, want] = [seats[j.to]!, joined(seats[j.from]!, seats[j.to]!.w, j)];
        if (Math.abs(is.c - want.c) + Math.abs(is.s - want.s) > 2 * SMOOTH || Math.hypot(...sub([...seatAt(is, j.b), 0], [...seatAt(want, j.b), 0])) > slack + size * 1e-5) return 'closed';
      }
    }
    const seats = seatsOf(plan, (b) => allowance(plan.bends[b]!, t, 0.4));
    return { regions, of, joins, loops, areas: loops.map((l) => l.reduce((n, b) => n + green(mapSeg(b.seg, (p) => seatAt(seats[b.on]!, p))), 0)) };
  };
  const planOf = (regions: readonly Region[], joins: SheetJoin[]): Pick<SheetPlan, 'parts' | 'joins' | 'bends'> => {
    const bends: SheetBend[] = [];
    const parts = regions.map((g) => (g.bend ? bends.push({ r: g.r - (g.sign > 0 ? t : 0), angle: g.span[1] - g.span[0], up: g.sign < 0, mid: (g.span[0] + g.span[1]) / 2, runs: [] }) - 1 : -1));
    return { parts, joins, bends };
  };

  /** 원기둥 조각의 꼭짓점마다 풀어 편 각. 한 바퀴 돌아 제자리로 오면 거짓 */
  function unroll(g: Region): boolean {
    const raw = (i: number): number => {
      const d = sub(v3(P, i * 3), g.o);
      return Math.atan2(dot(d, g.Y), dot(d, g.X));
    };
    // 모서리에 없는 꼭짓점(번호 −1)은 자리로 구분한다
    const key = (i: number): number => (pid[i]! >= 0 ? pid[i]! : -2 - i);
    const tris = g.faces.flatMap((f) => Array.from({ length: triStart[f + 1]! - triStart[f]! }, (_, k) => [0, 1, 2].map((c) => at((triStart[f]! + k) * 3 + c) / 3)));
    const by = new Map<number, number[]>();
    tris.forEach((l, n) => {
      for (const i of l) {
        const had = by.get(key(i));
        if (had) had.push(n);
        else by.set(key(i), [n]);
      }
    });
    const seen = new Set<number>();
    for (let n0 = 0; n0 < tris.length; n0++) {
      if (seen.has(n0)) continue;
      // 이어지지 않은 조각은 없다(모서리로 이어 모았다). 삼각형이 점으로만 닿은 데서 다시 시작해도 각은 같은 바퀴에서 잰다
      const queue = [n0];
      seen.add(n0);
      for (const n of queue) {
        const l = tris[n]!;
        const known = l.find((i) => g.turn.has(key(i)));
        const [r0, a0] = known === undefined ? [raw(l[0]!), raw(l[0]!)] : [raw(known), g.turn.get(key(known))!];
        for (const i of l) {
          const a = a0 + wrap(raw(i) - r0);
          const had = g.turn.get(key(i));
          if (had !== undefined && Math.abs(had - a) > 1) return false;
          if (had === undefined) g.turn.set(key(i), a);
          for (const m of by.get(key(i))!)
            if (!seen.has(m)) {
              seen.add(m);
              queue.push(m);
            }
        }
      }
    }
    return true;
  }

  /** 모서리 쪽 i의 토막들(조각의 좌표, 재료가 왼쪽) */
  function bitsOf(g: Region, on: number, i: number, over: number): Bit[] {
    const e = i >> 1;
    const lines: V3[] = [];
    for (let k = S[e]!; k <= S[e + 1]!; k++) {
      const p = v3(E, k < S[e + 1]! ? k * 6 : (k - 1) * 6 + 3);
      if (!lines.length || len(sub(p, lines[lines.length - 1]!)) > 0) lines.push(p);
    }
    const closed = ends[e * 2] === ends[e * 2 + 1];
    const made = g.bend ? onBend(g, e, lines) : onPlane(g, e, lines, closed);
    const fwd = dir[i]! > 0;
    const segs = fwd ? made.segs : made.segs.map(flip).reverse();
    const ids = [ends[e * 2]!, ends[e * 2 + 1]!];
    if (!fwd) ids.reverse();
    // 여러 토막이면 사이 자리는 이 모서리 쪽만 아는 번호로
    return segs.map((seg, k): Bit => {
      const pts = along(seg);
      const wide = g.bend ? g.r : 1;
      const step = (p: P2, q: P2): P2 => [(q[0] - p[0]) * wide, q[1] - p[1]];
      return {
        seg,
        from: k ? -1 - (i * 4 + k) : ids[0]!,
        to: k + 1 < segs.length ? -1 - (i * 4 + k + 1) : ids[1]!,
        out: step(pts[0]!, pts[1]!),
        into: step(pts[pts.length - 2]!, pts[pts.length - 1]!),
        soft: made.soft,
        side: i,
        on,
        over,
      };
    });
  }
  function onPlane(g: Region, e: number, lines: readonly V3[], closed: boolean): { segs: Seg[]; soft: boolean } {
    const view: Flat = { n: g.a, turn: (v) => v3(v, 0), point: (p, i = 0) => planar(g, v3(p, i)), dir: (v) => [dot(v, g.X), dot(v, g.Y)] };
    const pts = lines.map((p) => planar(g, p));
    const segs = edgeSegs(table, e, s.edgeNames, pts, closed, view);
    return segs ? { segs, soft: false } : { segs: [{ kind: 'poly', pts }], soft: true };
  }
  function planar(g: Region, p: V3): P2 {
    const d = sub(p, g.o);
    return [dot(d, g.X), dot(d, g.Y)];
  }
  /** 굽힘 띠의 좌표(부호를 붙인 각, 축 방향)로. near는 어느 바퀴인지 */
  function rolled(g: Region, p: V3, close: number): P2 {
    const d = sub(p, g.o);
    const a = Math.atan2(dot(d, g.Y), dot(d, g.X));
    return [g.sign * (close + wrap(a - close)), dot(d, g.a)];
  }
  function onBend(g: Region, e: number, lines: readonly V3[]): { segs: Seg[]; soft: boolean } {
    // 꺾은선의 각을 처음 점의 바퀴부터 이어 간다
    const start = g.turn.get(ends[e * 2]!) ?? 0;
    const pts: P2[] = [];
    let last = start;
    for (const p of lines) {
      const q = rolled(g, p, last);
      last = q[0] * g.sign;
      pts.push(q);
    }
    const [a, b] = [pts[0]!, pts[pts.length - 1]!];
    const name = s.edgeNames[s.edgeKinds[e]!];
    const line = (p: P2, q: P2): { segs: Seg[]; soft: boolean } => ({ segs: [{ kind: 'line', a: p, b: q }], soft: false });
    const ep = s.edgeParams;
    if (name === 'line') {
      const [p, q] = [rolled(g, v3(ep, e * 8), start), rolled(g, v3(ep, e * 8 + 5), last)];
      const mid = (p[0] + q[0]) / 2;
      return line([mid, p[1]], [mid, q[1]]);
    }
    const c = edgeCurve(table, e, s.edgeNames);
    let ev: CurveEval | null = null;
    let [ta, tb] = [NaN, NaN];
    if (c?.kind === 'bspline') [ev, ta, tb] = [bsplineEval(c), c.ta, c.tb];
    else if (c) {
      const x = c.x ?? cross(c.normal, Math.abs(unit(c.normal)[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0]);
      const E0 = ellipseEval({ center: c.center, normal: c.normal, x, a: c.kind === 'circle' ? c.r : c.a, b: c.kind === 'circle' ? c.r : c.b });
      if (E0 && c.ta !== undefined && c.tb !== undefined) [ev, ta, tb] = [E0.ev, c.ta, c.tb];
      // 축을 감는 원호는 곧은 선이다
      if (ev && c.kind === 'circle' && apart(unit(c.normal), g.a) < SMOOTH) {
        const [p, q] = [ev(ta)[0], ev(tb)[0]].map((v, k) => rolled(g, v, k ? last : start)) as [P2, P2];
        const z = (p[1] + q[1]) / 2;
        return line([p[0], z], [q[0], z]);
      }
    }
    if (!ev) {
      // 축 방향으로 곧거나 축을 감는 선이면 꺾은선이어도 곧은 선이다
      const off = pts.reduce((m, p) => Math.max(m, Math.abs((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / (Math.hypot(b[0] - a[0], (b[1] - a[1]) / g.r) || 1)), 0);
      return off <= FIT * mm ? line(a, b) : { segs: [{ kind: 'poly', pts }], soft: true };
    }
    // 점과 도함수 → 띠의 좌표. 어긋남이 작아질 때까지 나눈다
    const spot = (u: number, close: number): { p: P2; d: P2 } => {
      const [q, v] = ev(u);
      const w = sub(q, g.o);
      const [x, y, dx, dy] = [dot(w, g.X), dot(w, g.Y), dot(v, g.X), dot(v, g.Y)];
      return { p: rolled(g, q, close), d: [(g.sign * (x * dy - y * dx)) / (x * x + y * y), dot(v, g.a)] };
    };
    const off = (p: P2, q: P2): number => Math.hypot((p[0] - q[0]) * g.r, p[1] - q[1]);
    const ends2 = [spot(ta, start), spot(tb, last)] as const;
    const straight = [0.13, 0.31, 0.5, 0.72, 0.9].every((f) => {
      const { p } = spot(ta + (tb - ta) * f, (ends2[0].p[0] + (ends2[1].p[0] - ends2[0].p[0]) * f) * g.sign);
      const [u, v] = [ends2[0].p, ends2[1].p];
      const l = off(u, v) || 1;
      return Math.abs((v[0] - u[0]) * g.r * (p[1] - u[1]) - (v[1] - u[1]) * (p[0] - u[0]) * g.r) / l <= FIT * mm * 0.1;
    });
    if (straight) return line(ends2[0].p, ends2[1].p);
    for (let n = 2; n <= 1024; n *= 2) {
      let close = start;
      const knots = Array.from({ length: n + 1 }, (_, k) => {
        const x = spot(ta + ((tb - ta) * k) / n, close);
        close = x.p[0] * g.sign;
        return x;
      });
      const h = (tb - ta) / n;
      const ctrl: [number, number, number][] = [[...knots[0]!.p, 1]];
      const U = [0, 0, 0, 0];
      for (let k = 0; k < n; k++) {
        const [x, y] = [knots[k]!, knots[k + 1]!];
        ctrl.push([x.p[0] + (x.d[0] * h) / 3, x.p[1] + (x.d[1] * h) / 3, 1], [y.p[0] - (y.d[0] * h) / 3, y.p[1] - (y.d[1] * h) / 3, 1]);
        if (k) U.push(k, k);
      }
      ctrl.push([...knots[n]!.p, 1]);
      U.push(n, n, n, n);
      const worst = Array.from({ length: n * 2 }, (_, k) => {
        const f = (k >> 1) + (k & 1 ? 0.7 : 0.3);
        const span = 3 + 2 * (k >> 1);
        return off(splineAt(3, U, ctrl, span, f), spot(ta + (tb - ta) * (f / n), knots[k >> 1]!.p[0] * g.sign).p);
      }).reduce((m, v) => Math.max(m, v), 0);
      if (worst <= FIT * mm || n === 1024) return { segs: [{ kind: 'spline', degree: 3, knots: U, ctrl }], soft: worst > FIT * mm * 10 };
    }
    return { segs: [{ kind: 'poly', pts }], soft: true };
  }

  const skins = [first, behind].map(grow);
  for (const k of skins) if (typeof k === 'string') return { why: k };
  const [front, back] = skins as [Skin, Skin];
  // 보이는 쪽: 굽힘이 올라오는 쪽(오목한 띠가 더 많은 쪽). 같으면 가장 넓은 면
  const rising = (k: Skin): number => k.regions.reduce((n, g) => n + (g.bend && g.sign < 0 ? 1 : 0), 0);
  const [A, B] = rising(back) > rising(front) ? [back, front] : [front, back];

  // ── 두 살갗을 견준다 ──
  /** 살갗에 들지 않은 면 가운데 다른 판의 겉면이 있는지: 재료 쪽으로 두께만큼 들어가 나란한 면이 있는 넓은 평면(가장 넓은 200개에서) */
  const another = (): boolean => {
    const rest = Array.from({ length: nf }, (_, f) => f)
      .filter((f) => A.of[f]! < 0 && B.of[f]! < 0 && widest[f]! >= 0 && kind(f) === 'plane' && area2[f]! > 8 * t * t)
      .sort((f, g) => area2[g]! - area2[f]!)
      .slice(0, 200);
    return rest.some((f) => rest.some((g) => dot(axis(f), axis(g)) < 0 && apart(axis(f), axis(g)) < SMOOTH && Math.abs(dot(sub(base(f), base(g)), axis(f)) - t) <= slack));
  };
  const no = (why: SheetFail): { why: SheetFail } => ({ why: another() ? 'sharp' : odd.bend ? 'bend' : odd.round ? 'edge' : why });
  if (!A.loops.length && !B.loops.length) return no('flat');
  if (!A.loops.length || !B.loops.length) return no('bend');
  const outers = [A, B].map((k) => k.areas.flatMap((v, i) => (v > 0 ? [i] : [])));
  if (outers.some((l) => l.length !== 1)) return no('thick');
  const [outA, outB] = outers.map((l) => l[0]!) as [number, number];
  const slim = 2 * slack;
  const boxOf = (segs: readonly Seg[]): number[] => segs.flatMap(extremes).reduce<number[]>((b, [x, y]) => [Math.min(b[0]!, x), Math.min(b[1]!, y), Math.max(b[2]!, x), Math.max(b[3]!, y)], [Infinity, Infinity, -Infinity, -Infinity]);
  const around = (b: readonly number[]): number => 2 * (b[2]! - b[0]! + b[3]! - b[1]!);
  const gapOf = (a: readonly number[], b: readonly number[]): number => a.reduce((m, v, i) => Math.max(m, Math.abs(v - b[i]!)), 0);
  const sum = (segs: readonly Seg[]): number => segs.reduce((n, x) => n + green(x), 0);
  /** 뒤쪽 조각 h의 토막을 앞쪽 조각 g의 좌표로(도는 쪽은 뒤집힌다) */
  const across = (g: Region, h: Region, l: readonly Bit[]): Seg[] => l.map((b) => mapSeg(b.seg, (p) => planar(g, plus(plus(h.o, h.X, p[0]!), h.Y, p[1]!))));

  const bendsA = A.regions.filter((g) => g.bend);
  const pairs: [Region, Region][] = [];
  /** 두 살갗의 같은 자리가 벌어진 만큼(파일 좌표의 반올림) */
  let loose = 0;
  const bendsB = new Set(B.regions.filter((g) => g.bend));
  if (bendsA.length !== bendsB.size) return no('bend');
  for (const g of bendsA) {
    const high = (h: Region): number => {
      const b = boxOf(h.loops.flat().map((x) => x.seg));
      return dot(plus(h.o, h.a, (b[1]! + b[3]!) / 2), g.a);
    };
    const want = high(g);
    const wide = g.span[1] - g.span[0];
    const mate = [...bendsB].filter((h) => coaxial(g.faces[0]!, h.faces[0]!) && Math.abs(h.r - (g.r - g.sign * t)) <= slack && h.sign !== g.sign && Math.abs(h.span[1] - h.span[0] - wide) <= 2 * SMOOTH + slim / Math.min(g.r, h.r)).sort((x, y) => Math.abs(high(x) - want) - Math.abs(high(y) - want))[0];
    if (!mate) return no('bend');
    bendsB.delete(mate);
    pairs.push([g, mate]);
  }
  if (A.loops.length !== B.loops.length) return no('thick');
  /** 평평한 조각 하나에만 든 구멍(조각 → 고리들) */
  const inside = (k: Skin, out: number): Map<number, Bit[][]> => {
    const by = new Map<number, Bit[][]>();
    k.loops.forEach((l, i) => {
      const { on } = l[0]!;
      if (i === out || k.regions[on]!.bend || l.some((b) => b.on !== on)) return;
      const had = by.get(on);
      if (had) had.push(l);
      else by.set(on, [l]);
    });
    return by;
  };
  const [inA, inB] = [inside(A, outA), inside(B, outB)];
  const swap = new Map<Bit[], Seg[]>();
  /** 살갗의 모서리에서 내려가는 벽이 판에 수직인지(3°까지). 식을 모르는 곡면은 판에 비춘 넓이가 없는지로 */
  const steep = (g: Region, side: number): boolean => {
    const f = face[side ^ 1]!;
    const k = kind(f);
    if (k === 'plane') return Math.abs(dot(axis(f), g.a)) < 0.05;
    if (k === 'cylinder' || k === 'cone') return apart(axis(f), g.a) < 0.05 && (k === 'cylinder' || Math.abs(Math.tan(fp[f * 8 + 1]!)) < 0.05);
    if (k === 'torus' || k === 'sphere') return false;
    let flat2 = 0;
    for (let q = triStart[f]! * 3; q < triStart[f + 1]! * 3; q += 3) flat2 += dot(cross(sub(corner(q + 1), corner(q)), sub(corner(q + 2), corner(q))), g.a);
    return Math.abs(flat2) < 0.05 * area2[f]!;
  };
  /** 조각마다, 판에 수직인 오목한 원기둥들의 자리와 반지름(가로 자리의 차례) */
  const bores = new Map<Region, { c: P2; r: number }[]>();
  /** 조각 g의 점 c를 지나는 가장 가는 구멍 벽의 반지름 */
  const narrowest = (g: Region, c: P2): number => {
    let list = bores.get(g);
    if (!list) bores.set(g, (list = cylinders.filter((f) => signOf(f) < 0 && apart(axis(f), g.a) < SMOOTH).map((f) => ({ c: planar(g, base(f)), r: fp[f * 8]! })).sort((p, q) => p.c[0] - q.c[0])));
    let [lo, hi] = [0, list.length];
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (list[m]!.c[0] < c[0] - slack) lo = m + 1;
      else hi = m;
    }
    let least = Infinity;
    for (; lo < list.length && list[lo]!.c[0] <= c[0] + slack; lo++) if (Math.abs(list[lo]!.c[1] - c[1]) <= slack) least = Math.min(least, list[lo]!.r);
    return least;
  };
  const taken = new Set<number>();
  for (const [i, g] of A.regions.entries()) {
    if (g.bend) continue;
    const box = boxOf(g.loops.flat().map((b) => b.seg));
    let j = -1;
    let best = Infinity;
    for (const [n, h] of B.regions.entries()) {
      if (h.bend || taken.has(n) || dot(g.a, h.a) > 0 || apart(g.a, h.a) > SMOOTH || Math.abs(dot(sub(g.o, h.o), g.a) - t) > slack) continue;
      const v = gapOf(box, boxOf(across(g, h, h.loops.flat())));
      if (v < best) [best, j] = [v, n];
    }
    if (j < 0) return no('thick');
    taken.add(j);
    const h = B.regions[j]!;
    const [p, q] = [A.loops[outA]!.filter((b) => b.on === i).map((b) => b.seg), across(g, h, B.loops[outB]!.filter((b) => b.on === j))];
    if (!p.length !== !q.length) return no('thick');
    if (p.length) {
      const [bp, bq] = [boxOf(p), boxOf(q)];
      const wide = gapOf(bp, bq);
      loose = Math.max(loose, wide);
      if (wide > slim || Math.abs(sum(p) + sum(q)) > slim * around(bp)) return no(wide > 1.5 * t ? 'thick' : 'edge');
      // 양쪽을 똑같이 모따기하거나 둥글린 가장자리: 두 겉면의 윤곽은 같지만 판은 그보다 크다
      if (A.loops[outA]!.some((b) => b.on === i && !steep(g, b.side))) return no('edge');
    }
    const theirs = (inB.get(j) ?? []).map((l) => ({ l, segs: across(g, h, l), box: [] as number[], used: false }));
    for (const x of theirs) x.box = boxOf(x.segs);
    theirs.sort((x, y) => x.box[0]! + x.box[2]! - y.box[0]! - y.box[2]!);
    const mine = inA.get(i) ?? [];
    if (mine.length !== theirs.length) return no('thick');
    for (const l of mine) {
      const segs = l.map((b) => b.seg);
      const b = boxOf(segs);
      const mid = [b[0]! + b[2]!, b[1]! + b[3]!];
      let [lo, hi] = [0, theirs.length];
      while (lo < hi) {
        const m = (lo + hi) >> 1;
        if (theirs[m]!.box[0]! + theirs[m]!.box[2]! < mid[0]! - 2 * slim) lo = m + 1;
        else hi = m;
      }
      let found = false;
      for (let k = lo; !found && k < theirs.length && theirs[k]!.box[0]! + theirs[k]!.box[2]! <= mid[0]! + 2 * slim; k++) {
        const x = theirs[k]!;
        if (x.used || Math.abs(x.box[1]! + x.box[3]! - mid[1]!) > 2 * slim) continue;
        const equal = gapOf(b, x.box) <= slim && Math.abs(sum(segs) + sum(x.segs)) <= slim * around(b);
        if (!equal && !(whole(segs) && whole(x.segs))) continue;
        x.used = found = true;
        // 접시 자리 · 카운터보어: 뚫는 것은 작은 쪽이다. 양쪽에 접시 자리가 있으면 그 안의 원기둥 벽이 더 작다
        const least = equal || around(x.box) >= around(b) ? segs : x.segs.map(flip).reverse();
        const [c] = segs;
        const r = c?.kind === 'conic' && whole(segs) ? Math.min(around(b), around(x.box)) / 8 : 0;
        const bore = r && c?.kind === 'conic' ? narrowest(g, c.c) : Infinity;
        if (bore < r - slack) swap.set(l, least.map((s): Seg => (s.kind === 'conic' ? { ...s, u: [(s.u[0] * bore) / r, (s.u[1] * bore) / r], v: [(s.v[0] * bore) / r, (s.v[1] * bore) / r] } : s)));
        else if (!equal) swap.set(l, least);
        else if (l.some((q) => !steep(g, q.side))) return no('edge');
      }
      if (!found) return no('thick');
    }
  }
  // 벽: 살갗의 테두리에 없는 꼭짓점은 두 면 사이에 있어야 한다(판의 가장자리에 붙은 두꺼운 덩이)
  const rim = new Points(P.length / 3);
  for (let f = 0; f < nf; f++) if (A.of[f]! >= 0 || B.of[f]! >= 0) for (let k = triStart[f]! * 3; k < triStart[f + 1]! * 3; k++) rim.id(P, at(k), true);
  for (const g of A.regions)
    for (const i of g.faces.flatMap((f) => own.get(f) ?? [])) {
      const f = face[i ^ 1]!;
      if (A.of[f]! >= 0) continue;
      for (let k = triStart[f]! * 3; k < triStart[f + 1]! * 3; k++) {
        if (rim.id(P, at(k)) >= 0) continue;
        const d = sub(corner(k), g.o);
        const deep = g.bend ? g.sign * (len(plus(d, g.a, -dot(d, g.a))) - g.r) : dot(d, g.a);
        if (deep > slim || deep < -t - slim) return no('thick');
      }
    }

  // 굽힘 띠의 넓이(각 × 축 방향)는 판에 수직으로 잘렸으면 안과 밖이 같다. 다르면 접은 채 뚫은 구멍이나 따낸 곳이 지나는 것이다. 파일 좌표의 반올림은 이 파일에서 본 만큼만 봐준다: 두 겉면이 벌어진 것과, 굽힘의 꼭짓점이 제 원기둥에서 벗어난 것
  for (const g of pairs.flat())
    for (const l of g.loops)
      for (const { side } of l) {
        const d = sub(v3(E, S[side >> 1]! * 6), g.o);
        loose = Math.max(loose, Math.abs(len(plus(d, g.a, -dot(d, g.a))) - g.r));
      }
  const crossed = pairs.reduce((n, [g, h]) => {
    const [p, q] = [g, h].map((x) => x.loops.flat().map((b) => b.seg)) as [Seg[], Seg[]];
    const least = Math.min(g.r, h.r);
    const rim = p.reduce((m, x) => m + along(x).reduce((l, c, i, all) => (i ? l + Math.hypot((c[0] - all[i - 1]![0]) * least, c[1] - all[i - 1]![1]) : 0), 0), 0);
    return n + (Math.abs(sum(p) - sum(q)) > ((3 * loose + 2 * FIT * mm) * rim) / least ? 1 : 0);
  }, 0);

  const plan = planOf(A.regions, A.joins);
  A.regions.forEach((g, i) => {
    if (g.bend) plan.bends[plan.parts[i]!]!.runs = runsOf(g.loops.flat().map((b) => b.seg), (g.span[0] + g.span[1]) / 2);
  });
  const order = [outA, ...A.loops.keys()].filter((v, i) => !i || v !== outA);
  return {
    t,
    near,
    ...plan,
    loops: order.map((n) => {
      const l = A.loops[n]!;
      const other = swap.get(l);
      return other ? other.map((seg): SheetSeg => ({ on: l[0]!.on, seg, soft: false })) : l.map(({ on, seg, soft }): SheetSeg => ({ on, seg, soft }));
    }),
    skins: A.regions.map((g) => g.loops.map((l) => l.map((b) => ({ seg: b.seg, seam: b.over >= 0 })))),
    sunk: swap.size,
    crossed,
  };
}

/** 토막들이 온 원 하나인지 */
function whole(segs: readonly Seg[]): boolean {
  const [a] = segs;
  if (a?.kind !== 'conic') return false;
  const r = Math.hypot(...a.u);
  const near = (x: number, y: number): boolean => Math.abs(x - y) <= r * 1e-3;
  return segs.every((s) => s.kind === 'conic' && near(Math.hypot(...s.u), r) && near(Math.hypot(...s.v), r) && near(s.c[0], a.c[0]) && near(s.c[1], a.c[1])) && Math.abs(segs.reduce((n, s) => n + (s.kind === 'conic' ? Math.abs(s.t1 - s.t0) : 0), 0) - TURN) < 1e-2;
}

/** 세로선 x가 재료 위를 지나는 구간들 */
function runsOf(segs: readonly Seg[], x: number): P2[] {
  const ys: number[] = [];
  const meet = (a: P2, b: P2, f: (u: number) => P2): void => {
    if (a[0] < x === b[0] < x) return;
    let [lo, hi] = [0, 1];
    for (let i = 0; i < 50; i++) {
      const m = (lo + hi) / 2;
      if (f(m)[0] < x === a[0] < x) lo = m;
      else hi = m;
    }
    ys.push(f((lo + hi) / 2)[1]);
  };
  const chord = (a: P2, b: P2) => (u: number): P2 => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
  for (const s of segs) {
    if (s.kind === 'spline') {
      const { degree: p, knots: U, ctrl } = s;
      for (let k = p; k < ctrl.length; k++) {
        const w = (U[k + 1]! - U[k]!) / 8;
        if (!(w > 0)) continue;
        for (let i = 0; i < 8; i++) {
          const f = (u: number): P2 => splineAt(p, U, ctrl, k, U[k]! + (i + u) * w);
          meet(f(0), f(1), f);
        }
      }
      continue;
    }
    const pts = along(s);
    pts.forEach((b, i) => i && meet(pts[i - 1]!, b, chord(pts[i - 1]!, b)));
  }
  ys.sort((a, b) => a - b);
  return Array.from({ length: ys.length >> 1 }, (_, i): P2 => [ys[i * 2]!, ys[i * 2 + 1]!]);
}
