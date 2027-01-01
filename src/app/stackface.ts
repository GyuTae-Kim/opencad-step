/**
 * 공차 쌓기가 읽는 면(599차 — 순수, DOM 없음. 공차 쌓기 조각): 그물의 면 하나를 사슬이 쓰는 꼴(평면 · 둥근 면)로 읽고, 사슬의 끝에서 맞닿은 면을 따라 갈 수 있는 다음 면을 찾는다.
 *
 * - 맞닿은 두 면은 두 부품 사이에 숨어 3D에서 누르기 어렵다. 그래서 이어질 수 있는 면을 보이기만 하고, 어느 것을 지날지는 사람이 고른다
 * - 다른 꼴로 적힌 평면과 원기둥(면 표의 like)도 그 모양으로 읽는다. 값은 면의 식에서, 범위와 안팎은 삼각형에서
 *
 * 일의 양: 보이는 바디의 꼭짓점 한 번, 끝 부품과 상자가 닿는 바디의 삼각형 한 번, 그 부품의 면 × 닿는 바디의 면
 */
import type { Mesh3d } from 'opencad-viewer3d/types';
import { shapeKind } from '../facekind';
import type { V3 } from '../math';
import type { StepFaceTable } from '../scene';
import type { Face } from './stack';

/** 바디 하나와 그 부품 */
export interface Body1 {
  mesh: Mesh3d;
  table: StepFaceTable;
  part: string;
}
export interface Seen {
  use: Face;
  mesh: string;
  face: number;
  stepId: number;
  file?: string;
  round: 'cylinder' | 'sphere' | null;
}
/** 틀(방향 셋)에서의 범위까지 */
export interface Spread extends Seen {
  lo: V3;
  hi: V3;
}
/** 이어질 수 있는 면들: 지금 부품에서 나가는 면과 다음 부품의 닿는 면, 또는 틈의 건너편 */
export interface Next {
  faces: Seen[];
  end: boolean;
}
const NP = 8;
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const unit = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const WORLD: readonly [V3, V3, V3] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];

/** 면 f의 삼각형들의 꼭짓점(파일의 자리에서, 셋씩) */
export function corners({ mesh: { positions: P, indices: I, origin: o = [0, 0, 0], matrix: M }, table: t }: Body1, f: number): V3[] {
  const out: V3[] = [];
  for (let q = 3 * (t.triStart[f] ?? 0); q < 3 * (t.triStart[f + 1] ?? 0); q++) {
    const i = 3 * (I ? I[q]! : q);
    const [x, y, z] = [P[i]! + o[0]!, P[i + 1]! + o[1]!, P[i + 2]! + o[2]!];
    out.push(M ? [M[0]! * x + M[4]! * y + M[8]! * z + M[12]!, M[1]! * x + M[5]! * y + M[9]! * z + M[13]!, M[2]! * x + M[6]! * y + M[10]! * z + M[14]!] : [x, y, z]);
  }
  return out;
}
/** 면 f를 읽는다. 평평하지도 둥글지도 않으면 null. E는 범위를 잴 틀 */
export function readFace({ mesh, table: t, part }: Body1, f: number, names: readonly string[], E: readonly [V3, V3, V3] = WORLD): Spread | null {
  const { origin: o, matrix: M } = mesh;
  const turn = (x: number, y: number, z: number, w: number): V3 => (M ? [M[0]! * x + M[4]! * y + M[8]! * z + M[12]! * w, M[1]! * x + M[5]! * y + M[9]! * z + M[13]! * w, M[2]! * x + M[6]! * y + M[10]! * z + M[14]! * w] : [x, y, z]);
  const put = (x: number, y: number, z: number): V3 => (o ? turn(x + o[0]!, y + o[1]!, z + o[2]!, 1) : turn(x, y, z, 1));
  const kind = shapeKind(t, f, names);
  const p = t.params.subarray(f * NP, f * NP + NP);
  const axis = unit(turn(p[2]!, p[3]!, p[4]!, 0));
  const at = put(p[5]!, p[6]!, p[7]!);
  const round: Seen['round'] = kind === 'cylinder' || kind === 'sphere' ? kind : null;
  if (!round && !['plane', 'polygon', 'triangulated'].includes(kind)) return null;
  const P = corners({ mesh, table: t, part }, f);
  if (!P.length) return null;
  const [lo, hi]: [V3, V3] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  let [n, out, area]: [V3, number, number] = [[0, 0, 0], 0, 0];
  for (let q = 0; q < P.length; q += 3) {
    const [a, b, c] = [P[q]!, P[q + 1]!, P[q + 2]!];
    const m = cross(sub(b, a), sub(c, a));
    area += Math.hypot(...m);
    n = [n[0] + m[0], n[1] + m[1], n[2] + m[2]];
    if (round) {
      const w = sub([(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3], at);
      const z = round === 'cylinder' ? dot(w, axis) : 0;
      out += dot(m, [w[0] - axis[0] * z, w[1] - axis[1] * z, w[2] - axis[2] * z]);
    }
    for (const v of [a, b, c]) for (const k of [0, 1, 2] as const) {
      const x = dot(v, E[k]);
      lo[k] = Math.min(lo[k], x);
      hi[k] = Math.max(hi[k], x);
    }
  }
  // 거울 자리에서는 삼각형이 도는 쪽이 뒤집힌다
  const mirror = M && dot([M[0]!, M[1]!, M[2]!], cross([M[4]!, M[5]!, M[6]!], [M[8]!, M[9]!, M[10]!])) < 0 ? -1 : 1;
  const base = { part, id: `${mesh.id} ${f}` };
  const seen = { mesh: mesh.id, face: f, stepId: t.stepIds[f] ?? 0, round, lo, hi };
  if (round) {
    const grow = M ? Math.hypot(M[0]!, M[1]!, M[2]!) : 1;
    return { ...seen, use: { ...base, kind: 'round', at, r: Math.abs(p[0]!) * grow, inner: out * mirror < 0, ...(round === 'cylinder' ? { dir: axis } : {}) } };
  }
  // 굽은 삼각형 면은 넓이를 더한 것보다 법선이 짧다
  if (!(area > 0) || Math.hypot(...n) < area * (1 - 1e-6)) return null;
  const own = unit([n[0] * mirror, n[1] * mirror, n[2] * mirror]);
  // 적힌 법선이 있으면 그 배정밀도의 값을, 바깥쪽은 삼각형에서
  const told = kind === 'plane' && Math.abs(dot(axis, own)) > 0.999;
  return { ...seen, use: { ...base, kind: 'plane', at: told ? at : P[0]!, dir: told ? (dot(axis, own) < 0 ? [-axis[0], -axis[1], -axis[2]] : axis) : own } };
}

/** 틈의 방향 w에 맞는 면인지 */
const fits = ({ use: f }: Seen, w: V3): boolean => !f.dir || (f.kind === 'plane' ? Math.abs(dot(f.dir, w)) > 1 - 1e-9 : Math.abs(dot(f.dir, w)) < 1e-5);
/** 두 부품의 두 면이 맞닿았는지: 마주 보고 겹친 평면, 구멍에 끼운 축, 평면에 얹힌 축 */
export function touch(a: Spread, b: Spread, w: V3, tol: number): boolean {
  const [p, q] = [a.use, b.use];
  // 둥근 면의 범위는 삼각형의 것이라 식의 원보다 안으로 처진다(20°로 나눈 호면 반지름의 1.5%): 얹힌 데는 아래에서 식으로 본다
  const sag = 0.02 * Math.max(p.r ?? 0, q.r ?? 0);
  for (const k of [0, 1, 2] as const) if (Math.min(a.hi[k], b.hi[k]) - Math.max(a.lo[k], b.lo[k]) < (k ? tol : -tol - sag)) return false;
  const off = dot(sub(q.at, p.at), w);
  if (p.kind === 'plane' && q.kind === 'plane') return dot(p.dir!, q.dir!) < 0 && Math.abs(off) <= tol;
  if (p.kind === 'round' && q.kind === 'round') {
    if (!p.inner === !q.inner || (p.dir && q.dir && Math.hypot(...cross(p.dir, q.dir)) > 1e-4)) return false;
    const [hole, pin] = p.inner ? [p, q] : [q, p];
    const gap = sub(pin.at, hole.at);
    const s = hole.dir ? dot(gap, hole.dir) : 0;
    const apart = hole.dir ? Math.hypot(...sub(gap, [hole.dir[0] * s, hole.dir[1] * s, hole.dir[2] * s])) : Math.hypot(...gap);
    return pin.r! > 0.5 * hole.r! && apart <= Math.abs(hole.r! - pin.r!) + tol;
  }
  const [flat, ball, way] = p.kind === 'plane' ? [p, q, off] : [q, p, -off];
  return !ball.inner && Math.abs(way - Math.sign(dot(flat.dir!, w)) * ball.r!) <= tol;
}

/** 삼각형에서 얻은 두 상자가 얹힌 둥근 면에서 모자랄 수 있는 만큼(반지름은 상자의 반을 넘지 않는다) */
export const sagOf = (...l: readonly [V3, V3][]): number => 0.01 * l.reduce((m, [p, q]) => Math.max(m, q[0] - p[0], q[1] - p[1], q[2] - p[2]), 0);
/** 틈의 방향을 첫 축으로 하는 틀 */
export function frameOf(w: V3): readonly [V3, V3, V3] {
  const u = unit(cross(Math.abs(w[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0], w));
  return [w, u, cross(w, u)];
}
/** 바디들의 면 가운데 틈의 방향에 맞는 것 */
export const facing = (l: readonly Body1[], w: V3, names: readonly string[], E: readonly [V3, V3, V3]): Spread[] => l.flatMap((b) => Array.from({ length: b.table.triStart.length - 1 }, (_, f) => readFace(b, f, names, E)).filter((x): x is Spread => !!x && fits(x, w)));
/** 사슬의 끝에서 이어질 수 있는 면들. chain은 지금까지의 면, tol은 맞닿은 것으로 볼 거리(장면 단위). outer면 바깥 길이라 끝 면도 바깥을 본다 */
export function nextFaces(bodies: readonly Body1[], chain: readonly Seen[], w: V3, names: readonly string[], tol: number, outer = false): Next[] {
  const last = chain[chain.length - 1];
  if (!last) return [];
  const E = frameOf(w);
  const boxOf = ({ mesh: { positions: P, origin: o = [0, 0, 0], matrix: M } }: Body1): [V3, V3] => {
    const [lo, hi]: [V3, V3] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
    for (let i = 0; i < P.length; i += 3) {
      const [x, y, z] = [P[i]! + o[0]!, P[i + 1]! + o[1]!, P[i + 2]! + o[2]!];
      const v: V3 = M ? [M[0]! * x + M[4]! * y + M[8]! * z + M[12]!, M[1]! * x + M[5]! * y + M[9]! * z + M[13]!, M[2]! * x + M[6]! * y + M[10]! * z + M[14]!] : [x, y, z];
      for (const k of [0, 1, 2] as const) {
        const c = dot(v, E[k]);
        lo[k] = Math.min(lo[k], c);
        hi[k] = Math.max(hi[k], c);
      }
    }
    return [lo, hi];
  };
  const read = (l: readonly Body1[]): Spread[] => facing(l, w, names, E);
  const mine = bodies.filter((b) => b.part === last.use.part);
  const near = mine.map(boxOf);
  const others = bodies.filter((b) => {
    if (b.part === last.use.part) return false;
    const [lo, hi] = boxOf(b);
    return near.some(([p, q]) => { const slack = tol + sagOf([lo, hi], [p, q]); return [0, 1, 2].every((k) => lo[k]! <= q[k]! + slack && hi[k]! >= p[k]! - slack); });
  });
  const own = read(mine);
  const theirs = read(others);
  const used = new Set(chain.map((x) => x.use.id));
  // 이 부품에 든 뒤 아직 나갈 면을 고르지 않았는지
  const fresh = chain[chain.length - 2]?.use.part !== last.use.part;
  const out: Next[] = [];
  const outs = own.filter((x) => (fresh ? !used.has(x.use.id) || (x.use.id === last.use.id && x.use.kind === 'round') : x.use.id === last.use.id));
  for (const x of outs) for (const y of theirs) if (!used.has(y.use.id) && touch(x, y, w, tol)) out.push({ faces: x.use.id === last.use.id ? [y] : [x, y], end: false });
  // 틈의 건너편: 첫 면과 마주 보고, 틈의 방향에서 보아 겹치는 면(바깥 길이의 두 끝은 겹치지 않아도 된다)
  const start = chain[0]!;
  const from = start.use.part === last.use.part ? own.find((x) => x.use.id === start.use.id) : bodies.filter((b) => b.part === start.use.part).map((b) => (b.mesh.id === start.mesh ? readFace(b, start.face, names, E) : null)).find((x) => x);
  if (fresh && chain.length > 1 && from) for (const x of own) if (x.use.kind === 'plane' && !used.has(x.use.id) && dot(x.use.dir!, w) < 0 !== outer && x.lo[0] >= from.lo[0] - tol && (outer || ([1, 2] as const).every((k) => Math.min(x.hi[k], from.hi[k]) - Math.max(x.lo[k], from.lo[k]) > tol))) out.push({ faces: [x], end: true });
  return out;
}
