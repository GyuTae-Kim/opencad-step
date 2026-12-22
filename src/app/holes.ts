/**
 * 구멍 찾기(557차 — 순수, DOM 없음. 검사 워커 check.worker.ts가 화면 밖에서 돌린다). 닫힌 입체 하나의 면 표 · 모서리 표 · 그물에서 원기둥 벽이 있는 구멍을 가린다.
 *
 * - 벽: 법선이 축을 보는 원기둥 면(바깥 원기둥 · 보스는 반대)을 같은 축 · 반지름끼리 이은 것. 벽 테두리 고리 가운데 축을 한 바퀴 도는 것이 둘이면 구멍 벽이다 —
 *   필렛 · 반원 홈 · 장원 끝은 한 바퀴가 아니라 구멍이 아니고, 반 바퀴를 넘게 감싼 벽은 세지 않은 자리(side)로 알린다.
 *   559차: 돌린 직선 · 민 원 · 유리 B-스플라인으로 적힌 원기둥도 벽이고(면 표 like 칸), 벽 끝에서 끝까지 키 홈이 난 구멍은 홈을 사이에 둔 호들을 한 고리로 쳐서 센다
 * - 끝: 벽 끝 고리에서 같은 축 면(계단 평면 · 원뿔 · 둥근 바닥)을 따라 걸어 단과 바닥을 읽는다. 이웃이 축 쪽으로 닫히면 바닥, 바깥으로 벌어지면 열린 끝
 * - 하나로 세기: 단이 여럿이어도 이어진 것은 한 구멍이고, 다른 구멍이 가로질러 끊은 같은 축 · 같은 지름 벽은 잇는다(빈 곳 · 홈을 사이에 둔 두 벽은 따로)
 * - 깊이: 여는 면에서 지름이 온전한 벽 끝까지(바닥 원뿔은 뺀다). 모서리를 둥글린 평평한 바닥이면 바닥까지(559차). 면이 기울었으면 가장 긴 쪽. 원 · 기운 평면의 타원은 식으로, 그 밖의 테두리는 화면 꺾은선으로(approx)
 * 좌표는 그물 좌표(장면 단위, 자리 변환 앞)라 거울 자리도 같은 답이다
 */

import { shapeKind } from '../facekind';
import { Points } from './points';

export interface HoleShape {
  positions: Float32Array;
  indices?: Uint32Array;
  /** 면 표(brep.ts FaceTableData) */
  triStart: Uint32Array;
  kinds: Uint8Array;
  /** 다른 꼴로 적힌 평면 · 원기둥 · 원뿔 · 구 · 원환의 종류(quadric.ts) */
  like?: Uint8Array;
  params: Float64Array;
  faceNames: readonly string[];
  /** 모서리 선분(그물 edges)과 모서리 표(EdgeTableData) */
  edges: Float32Array;
  segStart: Uint32Array;
  edgeKinds: Uint8Array;
  edgeParams: Float64Array;
  edgeNames: readonly string[];
}

/** 구멍의 단: bore 더 넓은 원기둥(깊이는 여는 면에서 단까지), sink 여는 쪽으로 벌어진 원뿔(접시 자리 · 모따기 — 꼴로는 가를 수 없다), groove 안쪽 홈(depth는 너비), key 벽 끝에서 끝까지 난 키 홈(d는 폭, n은 수) */
export interface HoleStep {
  kind: 'bore' | 'sink' | 'groove' | 'key';
  d: number;
  n?: number;
  depth?: number;
  /** 원뿔 전체 각(도) — bore에 있으면 단이 원뿔 */
  angle?: number;
}

export interface Hole {
  /** 가장 가는 원기둥의 지름 */
  d: number;
  through: boolean;
  /** 열린 끝이 다른 구멍의 벽에 닿는다 */
  meets: boolean;
  /** 여는 면에서 지름이 온전한 벽 끝까지. 관통이면 두 여는 면 사이 */
  depth: number;
  /** 깊이나 단 치수를 화면 꺾은선에서 읽었다 */
  approx: boolean;
  steps: HoleStep[];
  /** 막힌 바닥 */
  bottom?: 'flat' | 'cone' | 'ball' | 'other';
  /** 바닥 원뿔 전체 각(도) */
  angle?: number;
  /** 면 표의 면 번호 */
  faces: number[];
}

/**
 * 세지 않은 까닭: side 옆이 열린 벽, end 끝이 열렸는지 막혔는지 가리지 못함, void 두 끝이 막힌 안쪽 빈 곳, ring 가운데가 남은 고리 홈,
 * cone 원기둥 없이 원뿔뿐, free 식을 모르는 곡면 벽
 */
export type HoleSkip = 'side' | 'end' | 'void' | 'ring' | 'cone' | 'free';

export interface HoleResult {
  holes: Hole[];
  skips: { why: HoleSkip; faces: number[] }[];
  /** 삼각형 · 다각형 면뿐이라 원기둥을 읽을 수 없는 형상 */
  unread?: true;
}

/** 검사 워커(check.worker.ts) 메시지: 서로 다른 형상들을 보내면 progress(형상 수) → holes(보낸 차례대로). 오류는 간섭 검사와 같은 꼴 */
export type HoleRequest = { id: number; type: 'holes'; shapes: HoleShape[] };
export type HoleResponse =
  | { id: number; type: 'progress'; done: number; total: number }
  | { id: number; type: 'holes'; holes: HoleResult[] }
  | { id: number; type: 'error'; message: string };

type V3 = [number, number, number];
/** 벽 테두리 고리 하나가 축 위에서 차지한 자리 */
interface Ring {
  lo: number;
  hi: number;
  r: number;
  exact: boolean;
}
interface Part {
  g: number;
  kind: 'cylinder' | 'cone' | 'other';
  /** 걸어온 쪽 · 나아가는 쪽 고리 */
  from: Ring;
  to: Ring;
}
interface End {
  type: 'open' | 'flat' | 'cone' | 'ball' | 'other' | 'unsure' | 'ring';
  parts: Part[];
  /** 끝에서 만난 다른 축 원기둥 벽 */
  meets: number[];
  /** 바닥 면 묶음 */
  cap: number;
}
interface Chain {
  /** 축 위 점과 방향 */
  o: V3;
  a: V3;
  /** 축을 따라 차례로(from이 낮은 쪽) */
  parts: Part[];
  lo: End;
  hi: End;
}

const PARALLEL = 1e-4;
const TURN = 2 * Math.PI;
const FREE = new Set(['revolution', 'extrusion', 'bspline', 'offset']);
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
const parallel = (a: V3, b: V3): boolean => len(cross(a, b)) < PARALLEL;
/** 축에서 밀려난 성분 */
const radial = (p: V3, o: V3, a: V3): V3 => {
  const d = sub(p, o);
  const z = dot(d, a);
  return [d[0] - a[0] * z, d[1] - a[1] * z, d[2] - a[2] * z];
};
const offAxis = (p: V3, o: V3, a: V3): number => len(radial(p, o, a));

/** 뿌리 찾기(길 줄이기) */
function rootOf(up: Int32Array, i: number): number {
  while (up[i] !== i) i = up[i] = up[up[i]!]!;
  return i;
}

export function findHoles(s: HoleShape): HoleResult {
  const { positions: P, indices: I, triStart, params: fp, edges: E, segStart, edgeParams: ep } = s;
  const nf = s.kinds.length;
  const ne = s.edgeKinds.length;
  const kind = (f: number): string => shapeKind(s, f, s.faceNames);
  const out: HoleResult = { holes: [], skips: [] };
  const some = (k: (name: string) => boolean): boolean => s.kinds.some((_, f) => k(kind(f)));
  if (!ne || !some((k) => k === 'cylinder' || k === 'cone' || FREE.has(k))) {
    if (some((k) => k === 'polygon' || k === 'triangulated' || k === 'unknown')) out.unread = true;
    return out;
  }
  const v3 = (a: ArrayLike<number>, i: number): V3 => [a[i]!, a[i + 1]!, a[i + 2]!];
  const vert = (t: number): number => (I ? I[t]! : t);
  const lo: V3 = [Infinity, Infinity, Infinity];
  const hi: V3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < E.length; i++) {
    const v = E[i]!;
    const k = i % 3;
    if (v < lo[k]!) lo[k] = v;
    if (v > hi[k]!) hi[k] = v;
  }
  /** 같은 자리로 볼 거리: 파일 반올림과 float32 끝자리보다 넉넉히, 지름 차이보다는 훨씬 작게 */
  const size = Math.max(len(sub(hi, lo)), 0) || 1;
  const near = (r: number): number => Math.min(size * 1e-5, r * 1e-3);

  // ── 모서리마다 양쪽 면: 꺾은선 가운데 선분 하나를 두 면의 삼각형 변과 맞춘다 ──
  const pts = new Points(ne * 4 + 1);
  const ends = new Int32Array(ne * 2);
  const mid = new Int32Array(ne).fill(-1);
  const bySeg = new Map<number, number>();
  const wide = ne * 4 + 1;
  const pair = (a: number, b: number): number => (a < b ? a * wide + b : b * wide + a);
  /** 모서리의 두 쪽(e*2 + 0·1): 면, 삼각형 변이 꺾은선 차례와 같은 쪽인지(±1), 변 맞은편 꼭짓점. uses는 쓴 면 수 */
  const sideFace = new Int32Array(ne * 2).fill(-1);
  const sideDir = new Int8Array(ne * 2);
  const sideApex = new Int32Array(ne * 2);
  const uses = new Uint8Array(ne);
  for (let e = 0; e < ne; e++) {
    const s0 = segStart[e]!;
    const s1 = segStart[e + 1]!;
    if (s1 <= s0) continue;
    ends[e * 2] = pts.id(E, s0 * 6, true);
    ends[e * 2 + 1] = pts.id(E, (s1 - 1) * 6 + 3, true);
    const m0 = (s0 + s1 - 1) >> 1;
    for (let j = 0; j < s1 - s0; j++) {
      const g = s0 + ((m0 - s0 + j) % (s1 - s0));
      // 점 표는 모서리마다 넷까지 쥔다(두 끝 + 선분 하나) — 길이 0인 선분은 넣지 않고 넘어간다
      if (E[g * 6] === E[g * 6 + 3] && E[g * 6 + 1] === E[g * 6 + 4] && E[g * 6 + 2] === E[g * 6 + 5]) continue;
      const a = pts.id(E, g * 6, true);
      const b = pts.id(E, g * 6 + 3, true);
      const k = pair(a, b);
      // 두 모서리가 같은 선분을 쓰면 어느 것의 면인지 모른다
      if (bySeg.has(k)) uses[bySeg.get(k)!] = 9;
      else bySeg.set(k, e);
      mid[e] = g;
      break;
    }
  }
  const nv = P.length / 3;
  const pid = new Int32Array(nv);
  for (let v = 0; v < nv; v++) pid[v] = pts.id(P, v * 3);
  for (let f = 0; f < nf; f++) {
    for (let t = triStart[f]! * 3; t < triStart[f + 1]! * 3; t += 3) {
      for (let k = 0; k < 3; k++) {
        const a = pid[vert(t + k)]!;
        const b = pid[vert(t + ((k + 1) % 3))]!;
        if (a < 0 || b < 0 || a === b) continue;
        const e = bySeg.get(pair(a, b));
        if (e === undefined) continue;
        const u = uses[e]!;
        if (u < 9) uses[e] = u + 1;
        if (u > 1) continue;
        const i = e * 2 + u;
        sideFace[i] = f;
        sideDir[i] = pts.id(E, mid[e]! * 6) === a ? 1 : -1;
        sideApex[i] = vert(t + ((k + 2) % 3));
      }
    }
  }

  // ── 같은 곡면을 나눠 가진 이웃 면을 한 묶음으로 ──
  const p1 = (f: number): number => fp[f * 8]!;
  const p2 = (f: number): number => fp[f * 8 + 1]!;
  const axis = (f: number): V3 => v3(fp, f * 8 + 2);
  const base = (f: number): V3 => v3(fp, f * 8 + 5);
  const same = (f: number, g: number): boolean => {
    const k = kind(f);
    if (k !== kind(g)) return false;
    if (k === 'plane') return parallel(axis(f), axis(g)) && Math.abs(dot(sub(base(g), base(f)), axis(f))) <= size * 1e-5;
    if (!['cylinder', 'cone', 'sphere', 'torus'].includes(k)) return false;
    const e = near(p1(f) || size);
    if (k === 'sphere') return Math.abs(p1(f) - p1(g)) <= e && len(sub(base(f), base(g))) <= e;
    if (!parallel(axis(f), axis(g)) || offAxis(base(g), base(f), axis(f)) > e) return false;
    const z = dot(sub(base(g), base(f)), axis(f));
    if (k === 'cylinder') return Math.abs(p1(f) - p1(g)) <= e;
    if (k === 'torus') return Math.abs(z) <= e && Math.abs(p1(f) - p1(g)) <= e && Math.abs(p2(f) - p2(g)) <= e;
    const turn = Math.sign(dot(axis(f), axis(g)));
    return Math.abs(p2(f) - turn * p2(g)) < PARALLEL && Math.abs(p1(f) + z * Math.tan(p2(f)) - p1(g)) <= size * 1e-5;
  };
  const up = Int32Array.from({ length: nf }, (_, i) => i);
  for (let e = 0; e < ne; e++) {
    const f = sideFace[e * 2]!;
    const g = sideFace[e * 2 + 1]!;
    if (uses[e] === 2 && f !== g && same(f, g)) up[rootOf(up, f)] = rootOf(up, g);
  }
  const group = (f: number): number => (f < 0 ? -1 : rootOf(up, f));
  const members = new Map<number, number[]>();
  for (let f = 0; f < nf; f++) {
    const g = group(f);
    const m = members.get(g);
    if (m) m.push(f);
    else members.set(g, [f]);
  }
  /** 묶음의 테두리 모서리 쪽들 */
  const rim = new Map<number, number[]>();
  const across = (i: number): number => (uses[i >> 1] === 2 ? group(sideFace[i ^ 1]!) : -1);
  for (let i = 0; i < ne * 2; i++) {
    const g = group(sideFace[i]!);
    if (g < 0 || across(i) === g) continue;
    const m = rim.get(g);
    if (m) m.push(i);
    else rim.set(g, [i]);
  }
  /** 모서리 쪽 → 그 묶음 안 고리 번호 */
  const loopAt = new Int32Array(ne * 2);
  const loopsMade = new Map<number, number[][]>();
  /** 묶음의 테두리를 이어진 고리로(모서리 끝점끼리 잇는다) */
  const loops = (g: number): number[][] => {
    let made = loopsMade.get(g);
    if (made) return made;
    const list = rim.get(g) ?? [];
    const joint = Int32Array.from({ length: list.length }, (_, i) => i);
    const first = new Map<number, number>();
    list.forEach((i, n) => {
      for (const p of [ends[(i >> 1) * 2]!, ends[(i >> 1) * 2 + 1]!]) {
        const was = first.get(p);
        if (was === undefined) first.set(p, n);
        else joint[rootOf(joint, n)] = rootOf(joint, was);
      }
    });
    made = [];
    const no = new Map<number, number>();
    for (let n = 0; n < list.length; n++) {
      const r = rootOf(joint, n);
      let k = no.get(r);
      if (k === undefined) no.set(r, (k = made.push([]) - 1));
      made[k]!.push(list[n]!);
      loopAt[list[n]!] = k;
    }
    loopsMade.set(g, made);
    return made;
  };
  /** 고리가 축을 몇 바퀴 도는지(부호는 묶음 면의 방향) */
  const winding = (loop: readonly number[], o: V3, a: V3): number => {
    const x = Math.abs(a[0]) < 0.6 ? cross(a, [1, 0, 0]) : cross(a, [0, 1, 0]);
    const l = len(x);
    const u: V3 = [x[0] / l, x[1] / l, x[2] / l];
    const v = cross(a, u);
    const angle = (i: number): number => {
      const d = sub(v3(E, i), o);
      return Math.atan2(dot(d, v), dot(d, u));
    };
    let sum = 0;
    for (const i of loop) {
      for (let g = segStart[i >> 1]!; g < segStart[(i >> 1) + 1]!; g++) {
        const w = angle(g * 6 + 3) - angle(g * 6);
        sum += (w - TURN * Math.round(w / TURN)) * sideDir[i]!;
      }
    }
    return sum / TURN;
  };
  const once = (loop: readonly number[], o: V3, a: V3): boolean => Math.abs(Math.abs(winding(loop, o, a)) - 1) < 0.01;
  /** 묶음 제 축을 한 바퀴 도는 고리 번호 */
  const turnsMade = new Map<number, number[]>();
  const turns = (g: number, o: V3, a: V3): number[] => {
    // 구는 제 축이 없다(어느 구멍 축이냐에 따라 다르다)
    const own = kind(g) !== 'sphere';
    let t = own ? turnsMade.get(g) : undefined;
    if (!t) {
      t = loops(g).flatMap((l, k) => (once(l, o, a) ? [k] : []));
      if (own) turnsMade.set(g, t);
    }
    return t;
  };
  /** 면이 축(구는 중심)을 보는 묶음인지 — 삼각형 법선의 합 */
  const facesIn = new Map<number, boolean>();
  const inward = (g: number, a: V3 = axis(g), o: V3 = base(g), list = members.get(g)!): boolean => {
    let x = facesIn.get(g);
    if (x !== undefined) return x;
    let sum = 0;
    for (const f of list) {
      for (let t = triStart[f]! * 3; t < triStart[f + 1]! * 3; t += 3) {
        const [p, q, r] = [0, 1, 2].map((k) => v3(P, vert(t + k) * 3)) as [V3, V3, V3];
        const c: V3 = [(p[0] + q[0] + r[0]) / 3, (p[1] + q[1] + r[1]) / 3, (p[2] + q[2] + r[2]) / 3];
        const d = kind(f) === 'sphere' ? sub(c, o) : radial(c, o, a);
        sum += dot(cross(sub(q, p), sub(r, p)), d) / (len(d) || 1);
      }
    }
    facesIn.set(g, (x = sum < 0));
    return x;
  };
  const coaxial = (g: number, o: V3, a: V3, r: number): boolean => {
    const k = kind(g);
    if (k === 'sphere') return offAxis(base(g), o, a) <= near(r);
    if (!parallel(axis(g), a)) return false;
    return k === 'plane' || ((k === 'cylinder' || k === 'cone' || k === 'torus') && offAxis(base(g), o, a) <= near(r));
  };
  /** 벽 끝에서 끝까지 홈이 난 묶음(구멍 벽 · 어귀) — 아래에서 찾는다 */
  const keyed = new Set<number>();
  /** 고리에서 홈 테두리를 뺀 호들: 홈이 난 묶음에 닿은 모서리. 그런 것이 없으면 고리 그대로 */
  const core = (loop: readonly number[]): readonly number[] => {
    const on = keyed.size ? loop.filter((i) => keyed.has(group(sideFace[i]!)) || keyed.has(across(i))) : [];
    return on.length ? on : loop;
  };
  /** 고리의 축 위 자리와 반지름. 축에 수직인 원과 축 위 가운데를 둔 타원(기운 평면)은 식으로 */
  const ring = (whole: readonly number[], o: V3, a: V3, r: number): Ring => {
    const loop = core(whole);
    const q: Ring = { lo: Infinity, hi: -Infinity, r: 0, exact: true };
    const put = (z: number, rad: number): void => {
      q.lo = Math.min(q.lo, z);
      q.hi = Math.max(q.hi, z);
      q.r = Math.max(q.r, rad);
    };
    const at = (i: number): string => s.edgeNames[s.edgeKinds[i >> 1]!] ?? 'other';
    const centre = (i: number): V3 => v3(ep, (i >> 1) * 8 + 5);
    const normal = (i: number): V3 => v3(ep, (i >> 1) * 8 + 2);
    const c0 = centre(loop[0]!);
    const n0 = normal(loop[0]!);
    if (at(loop[0]!) === 'ellipse' && offAxis(c0, o, a) <= near(r) && loop.every((i) => at(i) === 'ellipse' && parallel(normal(i), n0) && len(sub(centre(i), c0)) <= near(r))) {
      const c = Math.abs(dot(n0, a));
      const tilt = (r * Math.sqrt(Math.max(0, 1 - c * c))) / c;
      const z = dot(sub(c0, o), a);
      return { lo: z - tilt, hi: z + tilt, r, exact: true };
    }
    for (const i of loop) {
      if (at(i) === 'circle' && parallel(normal(i), a) && offAxis(centre(i), o, a) <= near(r)) {
        put(dot(sub(centre(i), o), a), ep[(i >> 1) * 8]!);
        continue;
      }
      // 원을 B-스플라인으로 적은 테두리(559차)의 높이는 양쪽 면의 식으로: 축에 수직인 평면, 그 반지름에서 만나는 같은 축 원뿔
      let z = NaN;
      if (at(i) !== 'line' && Math.abs(offAxis(v3(E, segStart[i >> 1]! * 6), o, a) - r) <= near(r)) {
        for (const g of [group(sideFace[i]!), across(i)]) {
          if (g < 0 || !['plane', 'cone'].includes(kind(g)) || !coaxial(g, o, a, r)) continue;
          z = dot(sub(base(g), o), a) + (kind(g) === 'plane' ? 0 : ((r - p1(g)) / Math.tan(p2(g))) * Math.sign(dot(axis(g), a)));
        }
      }
      if (z === z) {
        put(z, r);
        continue;
      }
      if (at(i) !== 'line') q.exact = false;
      for (let g = segStart[i >> 1]!; g < segStart[(i >> 1) + 1]!; g++) {
        for (const j of [g * 6, g * 6 + 3]) put(dot(sub(v3(E, j), o), a), offAxis(v3(E, j), o, a));
      }
    }
    return q;
  };
  /** 고리 건너편이 묶음 하나이고 그 묶음의 고리 하나와 꼭 같으면 그 묶음과 고리 */
  const beyond = (whole: readonly number[]): { g: number; k: number } | null => {
    const loop = core(whole);
    const g = across(loop[0]!);
    if (g < 0) return null;
    const L = loops(g);
    const k = loopAt[loop[0]! ^ 1]!;
    if (core(L[k]!).length !== loop.length) return null;
    return loop.every((i) => across(i) === g && loopAt[i ^ 1] === k) ? { g, k } : null;
  };
  /** 평면 묶음의 바깥 고리 번호(법선 쪽에서 볼 때 반시계로 도는 넓이가 양수인 것) */
  const outerMade = new Map<number, number>();
  const outer = (g: number): number => {
    let k = outerMade.get(g);
    if (k !== undefined) return k;
    const n = axis(g);
    const o = base(g);
    k = -1;
    let best = 0;
    loops(g).forEach((loop, j) => {
      let area = 0;
      for (const i of loop) for (let q = segStart[i >> 1]!; q < segStart[(i >> 1) + 1]!; q++) area += dot(cross(sub(v3(E, q * 6), o), sub(v3(E, q * 6 + 3), o)), n) * sideDir[i]!;
      if (area > best) {
        best = area;
        k = j;
      }
    });
    outerMade.set(g, k);
    return k;
  };

  // ── 벽 끝에서 같은 축 면을 따라 걷기 ──
  const walk = (wall: number, start: number, o: V3, a: V3, dir: 1 | -1): End => {
    const parts: Part[] = [];
    const seen = new Set([wall]);
    let g = wall;
    let k = start;
    let r = p1(wall);
    /** 마지막으로 지난 원뿔 · 둥근 면이 나아가며 벌어졌는지 */
    let grew = false;
    const end = (type: End['type'], cap = -1, meets: number[] = []): End => ({ type, parts, meets, cap });
    for (;;) {
      const loop = loops(g)[k]!;
      const nb = beyond(loop);
      if (nb && !seen.has(nb.g) && coaxial(nb.g, o, a, r)) {
        seen.add(nb.g);
        const L = loops(nb.g);
        if (kind(nb.g) === 'plane') {
          const wider = dot(axis(nb.g), a) * dir > 0;
          /** 평면의 다른 고리 가운데 같은 축 회전면으로 이어지는 것 */
          const on = (j: number): { g: number; k: number } | null => {
            if (j < 0 || j === nb.k) return null;
            const x = beyond(L[j]!);
            return x && kind(x.g) !== 'plane' && coaxial(x.g, o, a, r) && once(L[j]!, o, a) ? x : null;
          };
          let next = -1;
          if (wider) {
            const j = outer(nb.g);
            const x = on(j);
            // 바깥 테두리가 축을 보는 면으로 이어지지 않으면 이 평면이 여는 면이다
            if (!x || !inward(x.g)) return end('open');
            next = j;
          } else {
            next = L.findIndex((_, j) => on(j));
            if (next < 0) return end('flat', nb.g);
            if (!inward(on(next)!.g)) return end('ring', nb.g);
          }
          parts.push({ g: nb.g, kind: 'other', from: ring(loop, o, a, r), to: ring(L[next]!, o, a, r) });
          g = nb.g;
          k = next;
          grew = wider;
          continue;
        }
        if (inward(nb.g)) {
          const t = turns(nb.g, o, a);
          if (!t.includes(nb.k) || t.length > 2) return end('unsure');
          if (t.length === 1) return end(kind(nb.g) === 'cone' ? 'cone' : kind(nb.g) === 'sphere' ? 'ball' : 'other', nb.g);
          const next = t[0] === nb.k ? t[1]! : t[0]!;
          const from = ring(loop, o, a, r);
          const to = ring(L[next]!, o, a, kind(nb.g) === 'cylinder' ? p1(nb.g) : r);
          const round = kind(nb.g);
          parts.push({ g: nb.g, kind: round === 'cylinder' || round === 'cone' ? round : 'other', from, to });
          g = nb.g;
          k = next;
          grew = round !== 'cylinder' && to.r > from.r;
          r = to.r;
          continue;
        }
      }
      // 같은 축 면으로 이어지지 않는 끝: 이웃 면이 축에서 벌어지면 열린 끝, 축 쪽으로 닫히면 바닥
      const meets = [...new Set(loop.map(across))].filter((x) => x >= 0 && kind(x) === 'cylinder' && inward(x));
      let open = 0;
      let shut = 0;
      for (const i of loop) {
        const q = sideFace[i ^ 1]!;
        if (uses[i >> 1] !== 2 || q < 0) return end('unsure');
        const m0 = v3(E, mid[i >> 1]! * 6);
        const m1 = v3(E, mid[i >> 1]! * 6 + 3);
        const m: V3 = [(m0[0] + m1[0]) / 2, (m0[1] + m1[1]) / 2, (m0[2] + m1[2]) / 2];
        const d = sub(v3(P, sideApex[i ^ 1]! * 3), m);
        const x = radial(m, o, a);
        const away = dot(d, x) / ((len(d) || 1) * (len(x) || 1));
        if (away > 1e-3) open++;
        else if (away < -1e-3) shut++;
      }
      if (grew || (open && !shut)) return end('open', -1, meets);
      return end(shut && !open ? 'other' : 'unsure');
    }
  };

  // ── 벽마다 한 줄로 걷기 ──
  const skip = (why: HoleSkip, groups: readonly number[]): void => {
    out.skips.push({ why, faces: groups.flatMap((g) => members.get(g)!) });
  };
  const taken = new Set<number>();
  /** 한 바퀴 도는 벽 */
  const walls = new Set<number>();
  const chains: Chain[] = [];
  const sides: number[] = [];
  for (const g of members.keys()) {
    if (kind(g) !== 'cylinder' || !inward(g)) continue;
    if (turns(g, base(g), axis(g)).length === 2) walls.add(g);
    else sides.push(g);
  }

  // ── 벽 끝에서 끝까지 홈(키 홈)이 난 구멍(559차): 홈을 사이에 둔 호들을 한 고리로 친다 ──
  /** 축에 수직인 두 높이의 호들(모서리 쪽)과 그 자리 */
  type Band = { z: number; at: number[] };
  /** 묶음들의 가장 긴 고리에서 호들을 높이로 가른다. 높이가 둘이 아니면 null */
  const bands = (list: readonly number[], o: V3, a: V3, e: number): [Band, Band] | null => {
    const out: Band[] = [];
    for (const g of list) {
      let best: Band[] = [];
      let long = -1;
      for (const loop of loops(g)) {
        const here: Band[] = [];
        let [z0, z1] = [Infinity, -Infinity];
        for (const i of loop) {
          let [p, q] = [Infinity, -Infinity];
          for (let n = segStart[i >> 1]!; n < segStart[(i >> 1) + 1]!; n++) {
            for (const j of [n * 6, n * 6 + 3]) {
              const z = dot(sub(v3(E, j), o), a);
              p = Math.min(p, z);
              q = Math.max(q, z);
            }
          }
          [z0, z1] = [Math.min(z0, p), Math.max(z1, q)];
          // 회전면 위에서 높이가 같은 모서리는 제 축 둘레의 호다
          if (q - p <= e) here.push({ z: (p + q) / 2, at: [i] });
        }
        if (z1 - z0 > long) [best, long] = [here, z1 - z0];
      }
      for (const b of best) {
        const had = out.find((x) => Math.abs(x.z - b.z) <= e);
        if (had) had.at.push(...b.at);
        else if (out.push(b) > 2) return null;
      }
    }
    return out.length === 2 ? (out as [Band, Band]) : null;
  };
  /** 호들 사이 빈 각들(라디안, 한 바퀴가 되도록) */
  const gaps = (list: readonly number[], o: V3, a: V3): number[] => {
    const x = Math.abs(a[0]) < 0.6 ? cross(a, [1, 0, 0]) : cross(a, [0, 1, 0]);
    const y = cross(a, x);
    const arcs = list
      .map((i) => {
        const [s0, s1] = [segStart[i >> 1]! * 6, segStart[(i >> 1) + 1]! * 6 - 3];
        const turn = winding([i], o, a) * TURN * sideDir[i]!;
        const d = sub(v3(E, turn < 0 ? s1 : s0), o);
        return { from: Math.atan2(dot(d, y), dot(d, x)), turn: Math.abs(turn) };
      })
      .sort((p, q) => p.from - q.from);
    return arcs.map((p, k) => (arcs[(k + 1) % arcs.length]!.from + (k + 1 === arcs.length ? TURN : 0)) - p.from - p.turn).filter((v) => v > 1e-3);
  };
  const half = (list: readonly number[], o: V3, a: V3): boolean => gaps(list, o, a).reduce((v, x) => v + x, 0) < Math.PI * 0.999;
  /** 홈이 난 벽 → 홈 폭들 */
  const slots = new Map<number, number[]>();
  /** 같은 원기둥을 나눠 가진 벽 묶음들이 홈만 뺀 구멍이면 하나로 묶고 true */
  const keyhole = (list: readonly number[]): boolean => {
    const g0 = list[0]!;
    const [o, a, r] = [base(g0), axis(g0), p1(g0)];
    const e = near(r);
    const wall = bands(list, o, a, e);
    if (!wall || !half(wall[0].at, o, a)) return false;
    const made = [{ list, wall }];
    for (const end of wall) {
      let at = end.at;
      let z = end.z;
      for (;;) {
        const next = [...new Set(at.map(across))];
        const n0 = next[0]!;
        if (next.some((x) => x < 0)) return false;
        const loop = loops(n0)[loopAt[at[0]! ^ 1]!]!;
        if (next.length === 1 && at.every((i) => loop.includes(i ^ 1)) && once(loop, o, a)) {
          // 홈은 벽보다 바깥에 있고(평평하게 깎은 D자 구멍이 아니고), 겹쳐 뚫은 다른 구멍이 아니다
          const rim0 = offAxis(v3(E, segStart[at[0]! >> 1]! * 6), o, a);
          for (const i of loop) {
            if (at.includes(i ^ 1)) continue;
            for (let n = segStart[i >> 1]!; n < segStart[(i >> 1) + 1]!; n++) {
              const [p, q] = [v3(E, n * 6), v3(E, n * 6 + 3)];
              if ([p, q, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2] as V3].some((v) => offAxis(v, o, a) < rim0 - e)) return false;
            }
            const x = across(i);
            if (x >= 0 && kind(x) === 'cylinder' && parallel(axis(x), a) && inward(x)) {
              const b = bands([x], base(x), axis(x), near(p1(x)));
              if (!b || half(b[0].at, base(x), axis(x))) return false;
            }
          }
          break;
        }
        // 홈이 어귀(모따기 · 둥글림)까지 지났으면 그 건너편 호들로
        if (!next.every((x) => (kind(x) === 'cone' || kind(x) === 'torus') && same(x, n0) && coaxial(x, o, a, r) && inward(x))) return false;
        const b = bands(next, o, a, e);
        const far = b?.find((x) => Math.abs(x.z - z) > e);
        if (!b || !far || !b.some((x) => Math.abs(x.z - z) <= e) || made.some((m) => m.list.includes(n0)) || !half(far.at, o, a)) return false;
        made.push({ list: next, wall: b });
        [at, z] = [far.at, far.z];
      }
    }
    for (const m of made) {
      const [g, ...rest] = m.list as [number, ...number[]];
      for (const x of rest) {
        up[x] = g;
        for (const map of [members, rim]) {
          map.get(g)!.push(...map.get(x)!);
          map.delete(x);
        }
      }
      const [p, q] = m.wall.map((x) => x.at) as [number[], number[]];
      const L = [p, q, rim.get(g)!.filter((i) => !p.includes(i) && !q.includes(i))];
      L.forEach((l, k) => l.forEach((i) => (loopAt[i] = k)));
      loopsMade.set(g, L);
      turnsMade.set(g, [0, 1]);
      keyed.add(g);
    }
    slots.set(g0, gaps(wall[0].at, o, a).map((v) => 2 * r * Math.sin(v / 2)));
    walls.add(g0);
    return true;
  };
  // 홈이 둘이면 벽도 둘로 나뉜다 — 같은 축 · 반지름 · 높이끼리 모은다
  const partial = sides
    .flatMap((g) => {
      const f = radial(lo, base(g), axis(g));
      return bands([g], base(g), axis(g), near(p1(g))) ? [{ g, key: f[0] * 0.618034 + f[1] * 0.754878 + f[2] * 0.56984 }] : [];
    })
    .sort((x, y) => x.key - y.key);
  const used0 = new Set<number>();
  partial.forEach(({ g, key }, i) => {
    if (used0.has(g)) return;
    const list = [g];
    for (let j = i + 1; j < partial.length && partial[j]!.key - key <= size * 4e-5; j++) {
      const x = partial[j]!.g;
      if (!used0.has(x) && same(g, x) && bands([g, x], base(g), axis(g), near(p1(g)))) list.push(x);
    }
    if (keyhole(list)) for (const x of list) used0.add(x);
  });
  for (const w of walls) {
    if (taken.has(w)) continue;
    const o = base(w);
    const a = axis(w);
    const r = p1(w);
    const [p, q] = turns(w, o, a).map((k) => ({ k, at: ring(loops(w)[k]!, o, a, r) })) as [{ k: number; at: Ring }, { k: number; at: Ring }];
    const [low, high] = p.at.lo + p.at.hi <= q.at.lo + q.at.hi ? [p, q] : [q, p];
    const L = walk(w, low.k, o, a, -1);
    const H = walk(w, high.k, o, a, 1);
    const parts = [...L.parts.map((x): Part => ({ ...x, from: x.to, to: x.from })).reverse(), { g: w, kind: 'cylinder' as const, from: low.at, to: high.at }, ...H.parts];
    for (const x of parts) taken.add(x.g);
    for (const x of [L, H]) if (x.cap >= 0) taken.add(x.cap);
    chains.push({ o, a, parts, lo: L, hi: H });
  }

  // ── 다른 구멍이 가로질러 끊은 벽 잇기: 같은 축 · 반지름의 마주 보는 두 끝이 같은 벽에 닿는다 ──
  interface Tip {
    c: number;
    hi: boolean;
    r: number;
    key: number;
  }
  const joined = Int32Array.from({ length: chains.length }, (_, i) => i);
  const tips: Tip[] = [];
  chains.forEach((c, i) => {
    for (const hi of [false, true]) {
      const end = hi ? c.hi : c.lo;
      const last = hi ? c.parts[c.parts.length - 1]! : c.parts[0]!;
      if (end.type !== 'open' || last.kind !== 'cylinder' || !end.meets.some((m) => walls.has(m))) continue;
      // 상자 모서리에서 축까지의 벡터 — 같은 축이면 같은 값이라 이것으로 늘어놓고 곁만 견준다
      const f = radial(lo, c.o, c.a);
      tips.push({ c: i, hi, r: p1(last.g), key: f[0] * 0.618034 + f[1] * 0.754878 + f[2] * 0.56984 });
    }
  });
  tips.sort((x, y) => x.key - y.key);
  /** 이은 끝(가운데 토막의 것) */
  const inner = new Set<End>();
  const endOf = (t: Tip): End => (t.hi ? chains[t.c]!.hi : chains[t.c]!.lo);
  const tipZ = (t: Tip, o: V3, a: V3): number => {
    const c = chains[t.c]!;
    const x = t.hi ? c.parts[c.parts.length - 1]!.to : c.parts[0]!.from;
    const z = (x.lo + x.hi) / 2;
    return dot(sub([c.o[0] + c.a[0] * z, c.o[1] + c.a[1] * z, c.o[2] + c.a[2] * z], o), a);
  };
  tips.forEach((t, i) => {
    const { o, a } = chains[t.c]!;
    const e = near(t.r);
    let best: Tip | null = null;
    let gap = Infinity;
    if (inner.has(endOf(t))) return;
    for (let j = i + 1; j < tips.length && tips[j]!.key - t.key <= size * 4e-5; j++) {
      const u = tips[j]!;
      if (u.c === t.c || inner.has(endOf(u)) || Math.abs(u.r - t.r) > e) continue;
      const q = chains[u.c]!;
      if (!parallel(q.a, a) || offAxis(q.o, o, a) > e || !endOf(u).meets.some((m) => walls.has(m) && endOf(t).meets.includes(m))) continue;
      // 마주 봐야 한다: t의 바깥 쪽에 u가 있고, u는 t를 향해 열렸다
      const z = (tipZ(u, o, a) - tipZ(t, o, a)) * (t.hi ? 1 : -1);
      if (z <= 0 || u.hi === (dot(q.a, a) > 0 ? t.hi : !t.hi) || z >= gap) continue;
      gap = z;
      best = u;
    }
    if (!best) return;
    inner.add(endOf(t)).add(endOf(best));
    joined[rootOf(joined, best.c)] = rootOf(joined, t.c);
  });

  // ── 한 구멍의 치수 ──
  const whole = new Map<number, number[]>();
  chains.forEach((_, i) => {
    const r = rootOf(joined, i);
    const m = whole.get(r);
    if (m) m.push(i);
    else whole.set(r, [i]);
  });
  for (const list of whole.values()) {
    const { o, a } = chains[list[0]!]!;
    // 토막들을 첫 토막의 축에 맞춰 차례로
    const runs = list
      .map((i) => {
        const c = chains[i]!;
        const flip = dot(c.a, a) < 0;
        const z = dot(sub(c.o, o), a);
        const move = (q: Ring): Ring => (flip ? { ...q, lo: z - q.hi, hi: z - q.lo } : { ...q, lo: z + q.lo, hi: z + q.hi });
        const parts = c.parts.map((x): Part => (flip ? { ...x, from: move(x.to), to: move(x.from) } : { ...x, from: move(x.from), to: move(x.to) }));
        if (flip) parts.reverse();
        return { parts, lo: flip ? c.hi : c.lo, hi: flip ? c.lo : c.hi };
      })
      .sort((x, y) => x.parts[0]!.from.lo - y.parts[0]!.from.lo);
    const parts = runs.flatMap((x) => x.parts);
    const [L, H] = [runs[0]!.lo, runs[runs.length - 1]!.hi];
    const groups = [...new Set([...parts.map((x) => x.g), ...[L, H].flatMap((x) => (x.cap >= 0 && x.type !== 'ring' ? [x.cap] : []))])];
    const bad: HoleSkip | null = [L, H].some((x) => x.type === 'unsure') ? 'end' : [L, H].some((x) => x.type === 'ring') ? 'ring' : L.type !== 'open' && H.type !== 'open' ? 'void' : null;
    if (bad) {
      skip(bad, groups);
      continue;
    }
    const through = L.type === 'open' && H.type === 'open';
    const cyl = parts.flatMap((x, i) => (x.kind === 'cylinder' ? [i] : []));
    const rad = (i: number): number => p1(parts[i]!.g);
    const r = Math.min(...cyl.map(rad));
    const tight = cyl.filter((i) => rad(i) - r <= near(r));
    const [m0, m1] = [tight[0]!, tight[tight.length - 1]!];
    const top = parts[parts.length - 1]!.to;
    const foot = parts[0]!.from;
    /** 치수를 읽은 고리들 */
    const used: Ring[] = [];
    const span = (hiRing: Ring, loRing: Ring): number => {
      used.push(hiRing, loRing);
      return hiRing.hi - loRing.lo;
    };
    const steps: HoleStep[] = [];
    const width = (x: Part): number => (x.to.lo + x.to.hi - x.from.lo - x.from.hi) / 2;
    const groove = (i: number): void => {
      steps.push({ kind: 'groove', d: 2 * rad(i), depth: width(parts[i]!) });
    };
    /** 가운데 벽에서 이 끝까지 단을 읽는다(바깥 것이 앞) */
    const read = (from: number, step: 1 | -1, open: boolean): void => {
      const here: HoleStep[] = [];
      for (let i = from + step; i >= 0 && i < parts.length; i += step) {
        const x = parts[i]!;
        const far = step > 0 ? x.to : x.from;
        const near0 = step > 0 ? x.from : x.to;
        /** 바깥쪽에 더 좁은 벽이 있으면 안쪽 홈 */
        const later = (q: number): boolean => cyl.some((j) => (j - i) * step > 0 && rad(j) < q - near(q));
        if (x.kind === 'cylinder') {
          if (!open || later(rad(i))) groove(i);
          else {
            const y = parts[i - step]!;
            const seat = y.kind === 'cone' ? { angle: (Math.abs(p2(y.g)) * 360) / Math.PI } : {};
            here.push({ kind: 'bore', d: 2 * rad(i), depth: step > 0 ? span(top, near0) : span(near0, foot), ...seat });
          }
        } else if (x.kind === 'cone' && open && far.r > near0.r && !later(far.r)) {
          const y = parts[i + step];
          // 다음 원기둥으로 곧장 이어지는 원뿔은 그 단의 바닥이다
          if (y?.kind === 'cylinder') continue;
          used.push(far);
          here.push({ kind: 'sink', d: 2 * far.r, angle: (Math.abs(p2(x.g)) * 360) / Math.PI });
        }
      }
      steps.push(...here.reverse());
    };
    read(m1, 1, H.type === 'open');
    for (const i of cyl) if (i > m0 && i < m1 && !tight.includes(i)) groove(i);
    read(m0, -1, L.type === 'open');
    const cap = through ? null : L.type === 'open' ? H : L;
    // 모서리를 둥글린 평평한 바닥: 둥글림을 넘어 바닥까지
    const tail = cap?.type !== 'flat' ? [] : cap === H ? parts.slice(m1 + 1) : parts.slice(0, m0);
    const round = tail.length > 0 && tail.every((x) => kind(x.g) === 'torus');
    const depth = through ? span(top, foot) : L.type === 'open' ? span((round ? parts[parts.length - 1]! : parts[m1]!).to, foot) : span(top, (round ? parts[0]! : parts[m0]!).from);
    for (const d of [...new Set(cyl.map((i) => parts[i]!.g))].flatMap((g) => slots.get(g) ?? [])) {
      const had = steps.find((x) => x.kind === 'key' && Math.abs(x.d - d) <= near(d));
      if (had) had.n!++;
      else steps.push({ kind: 'key', d, n: 1 });
    }
    const hole: Hole = {
      d: 2 * r,
      through,
      meets: [L, H].some((x) => x.meets.some((m) => walls.has(m))),
      depth,
      approx: used.some((x) => !x.exact),
      steps,
      faces: groups.flatMap((g) => members.get(g)!),
    };
    if (cap) {
      hole.bottom = cap.type as Hole['bottom'] & string;
      if (cap.type === 'cone') hole.angle = (Math.abs(p2(cap.cap)) * 360) / Math.PI;
    }
    out.holes.push(hole);
  }

  // ── 세지 않은 자리 ──
  for (const g of sides) {
    if (used0.has(g)) continue;
    // 벽이 감싼 각: 삼각형마다 각 범위를 모아 합친다
    const o = base(g);
    const a = axis(g);
    const x = Math.abs(a[0]) < 0.6 ? cross(a, [1, 0, 0]) : cross(a, [0, 1, 0]);
    const y = cross(a, x);
    const arcs: [number, number][] = [];
    for (const f of members.get(g)!) {
      for (let t = triStart[f]! * 3; t < triStart[f + 1]! * 3; t += 3) {
        const [p, q, r] = [0, 1, 2].map((k) => {
          const d = sub(v3(P, vert(t + k) * 3), o);
          return Math.atan2(dot(d, y), dot(d, x));
        }) as [number, number, number];
        const [u, v] = [q - p, r - p].map((w) => w - TURN * Math.round(w / TURN)) as [number, number];
        const from = p + Math.min(0, u, v);
        const to = p + Math.max(0, u, v);
        arcs.push([from, to]);
        if (from < -Math.PI) arcs.push([from + TURN, to + TURN]);
        if (to > Math.PI) arcs.push([from - TURN, to - TURN]);
      }
    }
    arcs.sort((p, q) => p[0] - q[0]);
    let covered = 0;
    let at = -Math.PI;
    for (const [from, to] of arcs) {
      const q = Math.min(to, Math.PI);
      if (q > at) covered += q - Math.max(from, at);
      at = Math.max(at, q);
    }
    if (covered > Math.PI * 1.001) skip('side', [g]);
  }
  for (const g of members.keys()) if (kind(g) === 'cone' && !taken.has(g) && inward(g) && turns(g, base(g), axis(g)).length) skip('cone', [g]);
  // 식을 모르는 곡면이 원 모서리를 한 바퀴 두르고 축을 보면 구멍 벽일 수 있다(센 벽에 붙은 둥근 바닥 · 어귀는 뺀다)
  const rings = new Map<string, { turn: number; faces: Set<number> }>();
  for (let i = 0; i < ne * 2; i++) {
    const f = sideFace[i]!;
    const e = i >> 1;
    if (f < 0 || !FREE.has(kind(f)) || s.edgeNames[s.edgeKinds[e]!] !== 'circle') continue;
    const n = v3(ep, e * 8 + 2);
    const c = v3(ep, e * 8 + 5);
    if (taken.has(across(i)) || !inward(f, n, c, [f])) continue;
    const key = [ep[e * 8]!, ...c].map((v) => Math.round(v / (size * 1e-4))).join();
    const x = rings.get(key) ?? { turn: 0, faces: new Set<number>() };
    rings.set(key, x);
    x.turn += Math.abs(winding([i], c, n));
    x.faces.add(f);
  }
  const loose = [...rings.values()].filter((x) => x.turn > 0.99);
  while (loose.length) {
    const all = loose.pop()!.faces;
    for (let k = 0; k < loose.length; k++) {
      if (![...loose[k]!.faces].some((f) => all.has(f))) continue;
      for (const f of loose.splice(k, 1)[0]!.faces) all.add(f);
      k = -1;
    }
    out.skips.push({ why: 'free', faces: [...all] });
  }
  return out;
}
