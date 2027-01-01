/**
 * 틈의 두 면 사이를 잇는 길 찾기(624차 — 순수, DOM 없음. 공차 쌓기 조각): 맞닿은 면을 따라 첫 면의 부품에서 끝 면의 부품까지 부품을 가장 적게 지나는 길들을 보인다.
 *
 * - 어느 길이 맞는지는 정하지 않는다. 볼트를 지나는 길과 간격고리를 지나는 길은 둘 다 맞닿아 있다: 부품의 수가 같은 길을 모두 보이고 사람이 고른다
 * - 같은 높이의 면을 지나는 길은 한 길이다: 면을 여럿으로 나눠 적은 것이나, 같은 어깨에 닿은 두 고리의 면
 * - 평면끼리는 실제로 겹친 넓이를 본다: 축의 어깨와 그보다 구멍이 큰 고리는 같은 높이에 있어도 닿지 않는다. 형상에서 떨어져 놓인 두 부품도 잇지 않는다
 *
 * 일의 양: 지나는 부품마다 그 부품의 면 × 상자가 닿는 부품의 면. 바디의 꼭짓점은 한 번만 읽는다. 사이사이 쉬어 화면을 멈추지 않는다
 */
import type { V3 } from '../math';
import { type Body1, corners, facing, frameOf, sagOf, type Seen, type Spread, touch } from './stackface';

/** 길 하나: 첫 면부터 끝 면까지 */
export interface Way1 {
  faces: Seen[];
  /** 지나는 부품들(차례대로) */
  parts: string[];
}
/** 겹친 넓이가 작은 쪽의 이만큼을 넘어야 닿은 것이다: 같은 원을 달리 나눈 두 테두리 사이의 실오라기는 1%까지 나온다 */
const REAL = 0.02;
/** 마주 닿은 두 평면이 실제로 겹치는지. 일의 양: 두 면의 삼각형 수의 곱(상자가 만나는 것만 자른다) */
export function laps(a: readonly V3[], b: readonly V3[], [, u, v]: readonly [V3, V3, V3]): boolean {
  const flat = (l: readonly V3[]): Float64Array => Float64Array.from(l.flatMap((p) => [p[0] * u[0] + p[1] * u[1] + p[2] * u[2], p[0] * v[0] + p[1] * v[1] + p[2] * v[2]]));
  const [P, Q] = [flat(a), flat(b)];
  const turn = (T: Float64Array, i: number): number => (T[i + 2]! - T[i]!) * (T[i + 5]! - T[i + 1]!) - (T[i + 4]! - T[i]!) * (T[i + 3]! - T[i + 1]!);
  const size = (T: Float64Array): number => { let n = 0; for (let i = 0; i < T.length; i += 6) n += Math.abs(turn(T, i)); return n; };
  const enough = REAL * Math.min(size(P), size(Q));
  let got = 0;
  for (let i = 0; i < P.length; i += 6) {
    const [x0, x1] = [Math.min(P[i]!, P[i + 2]!, P[i + 4]!), Math.max(P[i]!, P[i + 2]!, P[i + 4]!)];
    const [y0, y1] = [Math.min(P[i + 1]!, P[i + 3]!, P[i + 5]!), Math.max(P[i + 1]!, P[i + 3]!, P[i + 5]!)];
    for (let j = 0; j < Q.length; j += 6) {
      if (Math.min(Q[j]!, Q[j + 2]!, Q[j + 4]!) >= x1 || Math.max(Q[j]!, Q[j + 2]!, Q[j + 4]!) <= x0 || Math.min(Q[j + 1]!, Q[j + 3]!, Q[j + 5]!) >= y1 || Math.max(Q[j + 1]!, Q[j + 3]!, Q[j + 5]!) <= y0) continue;
      // 한 삼각형을 다른 것의 세 변으로 자른다
      let l = [P[i]!, P[i + 1]!, P[i + 2]!, P[i + 3]!, P[i + 4]!, P[i + 5]!];
      const s = turn(Q, j) < 0 ? -1 : 1;
      for (let e = 0; e < 3 && l.length; e++) {
        const [ax, ay] = [Q[j + 2 * e]!, Q[j + 2 * e + 1]!];
        const [dx, dy] = [Q[j + ((2 * e + 2) % 6)]! - ax, Q[j + ((2 * e + 3) % 6)]! - ay];
        const in1 = (k: number): number => s * (dx * (l[k + 1]! - ay) - dy * (l[k]! - ax));
        const next: number[] = [];
        for (let k = 0; k < l.length; k += 2) {
          const m = (k + 2) % l.length;
          const [p, q] = [in1(k), in1(m)];
          if (p >= 0) next.push(l[k]!, l[k + 1]!);
          if (p >= 0 !== q >= 0) { const t = p / (p - q); next.push(l[k]! + (l[m]! - l[k]!) * t, l[k + 1]! + (l[m + 1]! - l[k + 1]!) * t); }
        }
        l = next;
      }
      let area = 0;
      for (let k = 2; k + 3 < l.length; k += 2) area += (l[k]! - l[0]!) * (l[k + 3]! - l[1]!) - (l[k + 2]! - l[0]!) * (l[k + 1]! - l[1]!);
      got += Math.abs(area);
      if (got > enough) return true;
    }
  }
  return false;
}
interface Step {
  from: string;
  /** 앞 부품에서 나가는 면과 이 부품에 드는 면 */
  out: Spread;
  into: Spread;
}
const at = ({ use }: Seen, w: V3): number => use.at[0] * w[0] + use.at[1] * w[1] + use.at[2] * w[2];

/** 보일 길의 수와, 한 짝에서 볼 닿은 자리의 수 */
const [MOST, EACH] = [8, 6];
export async function findWays(bodies: readonly Body1[], first: Seen, last: Seen, w: V3, names: readonly string[], tol: number, rest: () => Promise<boolean>): Promise<Way1[] | null> {
  const E = frameOf(w);
  const parts = new Map<string, Body1[]>();
  for (const b of bodies) parts.set(b.part, [...(parts.get(b.part) ?? []), b]);
  const boxes = new Map<string, [V3, V3]>();
  let left = 0;
  for (const [part, l] of parts) {
    const [lo, hi]: [V3, V3] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
    for (const { mesh: { positions: P, origin: o = [0, 0, 0], matrix: M } } of l) {
      for (let i = 0; i < P.length; i += 3) {
        const [x, y, z] = [P[i]! + o[0]!, P[i + 1]! + o[1]!, P[i + 2]! + o[2]!];
        const [p, q, r] = M ? [M[0]! * x + M[4]! * y + M[8]! * z + M[12]!, M[1]! * x + M[5]! * y + M[9]! * z + M[13]!, M[2]! * x + M[6]! * y + M[10]! * z + M[14]!] : [x, y, z];
        for (let k = 0; k < 3; k++) {
          const e = E[k as 0 | 1 | 2];
          const c = p * e[0] + q * e[1] + r * e[2];
          if (c < lo[k]!) lo[k] = c;
          if (c > hi[k]!) hi[k] = c;
        }
      }
      left += P.length;
      if (left > 300_000) {
        left = 0;
        if (!(await rest())) return null;
      }
    }
    boxes.set(part, [lo, hi]);
  }
  const read = new Map<string, Spread[]>();
  const facesOf = (part: string): Spread[] => {
    const had = read.get(part);
    if (had) return had;
    const l = facing(parts.get(part)!, w, names, E);
    read.set(part, l);
    return l;
  };
  const byMesh = new Map(bodies.map((b) => [b.mesh.id, b]));
  const meet = (x: Spread, y: Spread): boolean => touch(x, y, w, tol) && (x.use.kind !== 'plane' || y.use.kind !== 'plane' || laps(corners(byMesh.get(x.mesh)!, x.face), corners(byMesh.get(y.mesh)!, y.face), E));
  const goal = last.use.part;
  /** 부품마다 몇째에 닿았는지와, 거기에 드는 걸음들 */
  const level = new Map<string, number>([[first.use.part, 0]]);
  const into = new Map<string, Step[]>();
  let now = [first.use.part];
  for (let n = 1; now.length && !level.has(goal); n++) {
    const next: string[] = [];
    for (const part of now) {
      const [lo, hi] = boxes.get(part)!;
      const mine = facesOf(part);
      for (const [other, [p, q]] of boxes) {
        const slack = tol + sagOf([lo, hi], [p, q]);
        if (other === part || (level.get(other) ?? n) < n || [0, 1, 2].some((k) => lo[k]! > q[k]! + slack || hi[k]! < p[k]! - slack)) continue;
        const theirs = facesOf(other);
        const got: Step[] = [];
        for (const x of mine) for (const y of theirs) if (got.length < EACH && !got.some((g) => level1(g.out, x, w, tol) && level1(g.into, y, w, tol)) && meet(x, y)) got.push({ from: part, out: x, into: y });
        if (!got.length) continue;
        if (!level.has(other)) {
          level.set(other, n);
          next.push(other);
        }
        into.set(other, [...(into.get(other) ?? []), ...got]);
      }
      if (!(await rest())) return null;
    }
    now = next;
  }
  if (!level.has(goal)) return [];
  // 끝에서 거꾸로 모두 모은다
  const out: Way1[] = [];
  const walk = (part: string, tail: Seen[], names1: string[], ahead: Seen): void => {
    if (out.length >= MOST) return;
    if (part === first.use.part) {
      const exit = tail[0]!;
      const faces = exit.use.id === first.use.id ? tail : [first, ...tail];
      if (!out.some((x) => x.parts.join() === [part, ...names1].join() && x.faces.length === faces.length && x.faces.every((f, i) => level1(f, faces[i]!, w, tol)))) out.push({ faces, parts: [part, ...names1] });
      return;
    }
    for (const s of into.get(part) ?? []) {
      // 부품에 든 면으로 그대로 나갈 수 있는 것은 구멍을 꿰뚫은 핀뿐이다
      if (s.into.use.id === ahead.use.id && s.into.use.kind === 'plane') continue;
      walk(s.from, [s.out, ...(s.into.use.id === ahead.use.id ? [] : [s.into]), ...tail], [part, ...names1], s.out);
    }
  };
  walk(goal, [last], [], last);
  // 첫 부품에서 나가는 면이 첫 면 그대로인 평면은 틈의 면이 아니라 닿은 면이다
  return out.filter((x) => x.faces[0]!.use.part !== x.faces[1]!.use.part ? x.faces[0]!.use.kind === 'round' : true);
}
/** 같은 높이의 같은 꼴인지 */
function level1(a: Seen, b: Seen, w: V3, tol: number): boolean {
  return a.use.part === b.use.part && a.use.kind === b.use.kind && Math.abs(at(a, w) - at(b, w)) <= tol && (a.use.kind === 'plane' ? a.use.dir![0] * b.use.dir![0] + a.use.dir![1] * b.use.dir![1] + a.use.dir![2] * b.use.dir![2] > 0 : Math.abs(a.use.r! - b.use.r!) <= tol && !a.use.inner === !b.use.inner);
}
