/**
 * 구멍 찾기(557차 — 순수, DOM 없음. 검사 워커 check.worker.ts가 화면 밖에서 돌린다). 닫힌 입체 하나의 면 표 · 모서리 표 · 그물에서 원기둥 벽이 있는 구멍을 가린다.
 *
 * - 벽: 법선이 축을 보는 원기둥 면(바깥 원기둥 · 보스는 반대)을 같은 축 · 반지름끼리 이은 것. 벽 테두리 고리 가운데 축을 한 바퀴 도는 것이 둘이면 구멍 벽이다 —
 *   필렛 · 반원 홈 · 장원 끝은 한 바퀴가 아니라 구멍이 아니고, 반 바퀴를 넘게 감싼 벽은 세지 않은 자리(side)로 알린다.
 *   559차: 돌린 직선 · 민 원 · 유리 B-스플라인으로 적힌 원기둥도 벽이고(면 표 like 칸), 벽 끝에서 끝까지 키 홈이 난 구멍은 홈을 사이에 둔 호들을 한 고리로 쳐서 센다
 *   561차: 벽 테두리를 축과 나란한 줄과 그 사이의 호로 갈라, 이웃한 두 줄 사이의 틈을 하나씩 가린다. 옆면을 따라 걸어 건너편 줄에 닿고 모두 벽 바깥이면 키 홈,
 *   나란한 다른 구멍의 벽이 막고 있으면 겹친 구멍(빈 틈이 반 바퀴보다 좁을 때만 — 장원 · 타원꼴 주머니의 둥근 끝이 아니다)이고, 끝에서 끝까지 난 틈이 둘 다 아니면 세지 않는다.
 *   두 끝마다 호와 열린 틈의 각을 더해 한 바퀴가 되는지 검산하고, 안 되면(한 줄이 저마다 다른 깊이로 멈춘 두 이웃에 걸쳤다) 높이마다 잘라 다시 짝짓는다.
 *   같은 각 · 같은 폭으로 단을 넘거나 가로지른 구멍을 건너 이어지는 키 홈은 하나로 센다
 * - 끝: 벽 끝 고리에서 같은 축 면(계단 평면 · 원뿔 · 둥근 바닥)을 따라 걸어 단과 바닥을 읽는다. 이웃이 축 쪽으로 닫히면 바닥, 바깥으로 벌어지면 열린 끝.
 *   561차: 이웃 구멍이 단의 고리를 끊어도 같은 축 벽이면 이어 걷고, 반대쪽 구멍과 끝끼리 맞물려 바닥 한쪽이 트였으면 남은 바닥을 끝으로 본다
 * - 하나로 세기: 단이 여럿이어도 이어진 것은 한 구멍이고, 다른 구멍이 가로질러 끊은 같은 축 · 같은 지름 벽은 잇는다(빈 곳 · 홈을 사이에 둔 두 벽은 따로)
 * - 깊이: 여는 면에서 지름이 온전한 벽 끝까지(바닥 원뿔은 뺀다). 모서리를 둥글린 평평한 바닥이면 바닥까지(559차). 면이 기울거나 둥글면 가장 긴 쪽(그 자리가 이웃에 먹혔으면 여는 면의 식으로 메운다 — 561차). 원 · 기운 평면의 타원은 식으로, 그 밖의 테두리는 화면 꺾은선으로(approx)
 * 좌표는 그물 좌표(장면 단위, 자리 변환 앞)라 거울 자리도 같은 답이다
 */

import { shapeKind } from '../facekind';
import type { Array3, Round } from './pitch';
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
  /** 608차: 구멍마다 벽의 토막(Hole.cuts)도 */
  cuts?: true;
}

/** 구멍의 단: bore 더 넓은 원기둥(깊이는 여는 면에서 단까지), sink 여는 쪽으로 벌어진 원뿔(접시 자리 · 모따기 — 꼴로는 가를 수 없다), groove 안쪽 홈(depth는 너비), key 키 홈(d는 폭, n은 수. depth는 중간에서 멈춘 홈의 길이, 끝에서 끝까지면 없다) */
export interface HoleStep {
  kind: 'bore' | 'sink' | 'groove' | 'key';
  d: number;
  n?: number;
  depth?: number;
  /** 원뿔 전체 각(도) — bore에 있으면 단이 원뿔 */
  angle?: number;
}

/** 608차: 벽의 토막 하나(여는 쪽에서 안으로 차례대로). near · far는 앞 여는 쪽의 가운데에서 잰 깊이의 범위(기운 테두리면 둘이 다르다), r은 두 끝의 반지름 */
export interface HoleCut {
  kind: 'cylinder' | 'cone' | 'other';
  near: [number, number];
  far: [number, number];
  r: [number, number];
}
export interface Hole {
  /** 가장 가는 원기둥의 지름 */
  d: number;
  through: boolean;
  /** 열린 끝이 다른 구멍의 벽에 닿는다 */
  meets: boolean;
  /** 나란한 다른 구멍과 겹쳐 벽(또는 카운터보어 벽) 한쪽이 트였다 */
  overlaps?: true;
  /** 여는 면에서 지름이 온전한 벽 끝까지. 관통이면 두 여는 면 사이 */
  depth: number;
  /** 깊이나 단 치수를 화면 꺾은선에서 읽었다 */
  approx: boolean;
  steps: HoleStep[];
  /** 막힌 바닥 */
  bottom?: 'flat' | 'cone' | 'ball' | 'other';
  /** 바닥 원뿔 전체 각(도) */
  angle?: number;
  /** 여는 쪽의 축 위 점과 지름(그물 좌표) — 관통이면 둘, 넓은 쪽이 앞(560차: 자리 번호 · 자리 CSV) */
  mouths: { at: [number, number, number]; d: number }[];
  /** 앞 여는 쪽에서 밖으로 나가는 축 방향 */
  out: [number, number, number];
  /** 면 표의 면 번호 */
  faces: number[];
  /** 608차: 벽의 토막들(드릴 프로그램이 달라고 할 때만) */
  cuts?: HoleCut[];
}

/**
 * 세지 않은 까닭: side 옆이 열린 벽, end 끝이 열렸는지 막혔는지 가리지 못함, void 두 끝이 막힌 안쪽 빈 곳, ring 가운데가 남은 고리 홈,
 * cone 원기둥 없이 원뿔뿐, free 식을 모르는 곡면 벽, bend 같은 굵기로 굽어 이어지는 통로(604차 — 굽힌 관의 안쪽)
 */
export type HoleSkip = 'side' | 'end' | 'void' | 'ring' | 'cone' | 'free' | 'bend';

export interface HoleResult {
  holes: Hole[];
  skips: { why: HoleSkip; faces: number[] }[];
  /** 604차: 굽은 통로의 두 끝에 있는 곧은 데(바닥이 막힌 것이 아니라 구멍으로 세지 않지만, 마개나 이음관을 끼우는 자리다 — fits.ts) */
  bent?: Hole[];
  /** 삼각형 · 다각형 면뿐이라 원기둥을 읽을 수 없는 형상 */
  unread?: true;
  /** 571차: 같은 구멍이 고르게 놓인 원들(pitch.ts readHoles가 더한다. 없으면 없음) */
  rounds?: Round[];
  /** 572차: 피치원에 들지 않은 같은 구멍이 고른 간격으로 늘어선 줄 · 격자들(없으면 없음) */
  arrays?: Array3[];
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
  type: 'open' | 'flat' | 'cone' | 'ball' | 'other' | 'unsure' | 'ring' | 'bend';
  parts: Part[];
  /** 끝에서 만난 다른 축 원기둥 벽 */
  meets: number[];
  /** 바닥 면 묶음들(다른 구멍이 바닥을 여러 조각으로 갈랐을 수 있다) */
  cap: number[];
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

/** 축에 수직인 두 방향(a와 오른손) */
const square = (a: V3): [V3, V3] => {
  const x = Math.abs(a[0]) < 0.6 ? cross(a, [1, 0, 0]) : cross(a, [0, 1, 0]);
  const l = len(x);
  const u: V3 = [x[0] / l, x[1] / l, x[2] / l];
  return [u, cross(a, u)];
};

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
  /** 그물에서 읽은 점의 높이 · 반지름을 견줄 때(560차): 원점에서 먼 좌표는 float32 눈금(50 m면 0.004 mm)만큼 흔들린다 */
  const grain = [...lo, ...hi].reduce((m, v) => Math.max(m, Math.abs(v)), 0) * 2 ** -22;
  const blur = (r: number): number => near(r) + (Number.isFinite(grain) ? grain : 0);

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
    const [u, v] = square(a);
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
  /** 홈이 났거나 다른 구멍과 겹쳐 끝 고리가 한 원이 아닌 묶음(구멍 벽 · 어귀) — 아래에서 찾는다. 고리는 0 · 1번이 두 끝의 호들이다 */
  const keyed = new Set<number>();
  /** 같은 축이면 같은 값: 상자 모서리에서 축까지의 벡터를 수 하나로 — 이것으로 늘어놓고 곁만 견준다 */
  const place = (o: V3, a: V3): number => {
    const f = radial(lo, o, a);
    return f[0] * 0.618034 + f[1] * 0.754878 + f[2] * 0.56984;
  };
  const beside = size * 4e-5;
  /** key 차례로 늘어놓은 것에서 at 곁의 것들 */
  const around = <T extends { key: number }>(list: readonly T[], at: number): T[] => {
    let [p, q] = [0, list.length];
    while (p < q) {
      const m = (p + q) >> 1;
      if (list[m]!.key < at - beside) p = m + 1;
      else q = m;
    }
    const out: T[] = [];
    while (p < list.length && list[p]!.key <= at + beside) out.push(list[p++]!);
    return out;
  };
  const sharedMade = new Map<readonly number[], { key: number; g: number; at: number[] }[]>();
  /** 고리에 닿은, 끝이 한 원이 아닌 묶음 가운데 이 축의 것들과 그 호들 */
  const shared = (loop: readonly number[], o: V3, a: V3, r: number): { g: number; at: readonly number[] }[] => {
    let made = sharedMade.get(loop);
    if (!made) {
      const by = new Map<number, number[]>();
      for (const i of loop) {
        const x = across(i);
        if (!keyed.has(x)) continue;
        const had = by.get(x);
        if (had) had.push(i);
        else by.set(x, [i]);
      }
      made = [...by].map(([g, at]) => ({ key: place(base(g), axis(g)), g, at })).sort((x, y) => x.key - y.key);
      sharedMade.set(loop, made);
    }
    return made.length ? around(made, place(o, a)).filter((x) => coaxial(x.g, o, a, r)) : [];
  };
  /** 고리에서 이 축의 구멍에 닿은 호들만: 끝이 한 원이 아닌 묶음에 닿은 모서리. 그런 것이 없으면 고리 그대로 */
  const core = (loop: readonly number[], o: V3, a: V3, r: number): readonly number[] => (!keyed.size || keyed.has(group(sideFace[loop[0]!]!)) ? loop : (shared(loop, o, a, r)[0]?.at ?? loop));
  /** 끊긴 고리의 빈 각에서 여는 면이 있을 높이들(양옆 호가 같은 원기둥 · 구 · 평면에 닿았을 때만). mid에 가까운 쪽 */
  const missing = (loop: readonly number[], o: V3, a: V3, r: number, mid0: number): number[] => {
    const N = 256;
    const [u, v] = square(a);
    /** 각 칸마다 그 호 건너편 묶음 */
    const own = new Int32Array(N).fill(-1);
    for (const i of loop) {
      for (let g = segStart[i >> 1]!; g < segStart[(i >> 1) + 1]!; g++) {
        const [p, q] = [g * 6, g * 6 + 3].map((j) => Math.atan2(dot(sub(v3(E, j), o), v), dot(sub(v3(E, j), o), u)) / TURN) as [number, number];
        const w = q - p - Math.round(q - p);
        for (let k = Math.ceil((p + Math.min(0, w)) * N); k <= (p + Math.max(0, w)) * N; k++) own[((k % N) + N) % N] = across(i);
      }
    }
    const out: number[] = [];
    for (let k = 0; k < N; k++) {
      if (own[k]! >= 0 || own[(k + N - 1) % N]! < 0) continue;
      let n = 1;
      while (n < N && own[(k + n) % N]! < 0) n++;
      const g = own[(k + n) % N]!;
      if (n === N || g !== own[(k + N - 1) % N]) continue;
      const [c, x] = [base(g), axis(g)];
      for (let j = 0; j < n; j++) {
        const t = ((k + j) / N) * TURN;
        const p = [0, 1, 2].map((m) => o[m]! + a[m]! * mid0 + r * (u[m]! * Math.cos(t) + v[m]! * Math.sin(t))) as V3;
        // p + s·a가 면에 닿는 s
        if (kind(g) === 'plane') out.push(mid0 + dot(sub(c, p), x) / dot(a, x));
        else if (kind(g) === 'cylinder' || kind(g) === 'sphere') {
          const flat = (d: V3): V3 => (kind(g) === 'sphere' ? d : radial(d, [0, 0, 0], x));
          const [d, e] = [flat(sub(p, c)), flat(a)];
          const [A, B] = [dot(e, e), dot(d, e)];
          const root = Math.sqrt(B * B - A * (dot(d, d) - p1(g) ** 2));
          const s = [(-B + root) / A, (-B - root) / A];
          out.push(mid0 + (Math.abs(s[0]!) < Math.abs(s[1]!) ? s[0]! : s[1]!));
        }
      }
    }
    return out.filter(Number.isFinite);
  };
  /** 고리의 축 위 자리와 반지름. 축에 수직인 원과 축 위 가운데를 둔 타원(기운 평면)은 식으로 */
  const ring = (whole: readonly number[], o: V3, a: V3, r: number): Ring => {
    const loop = core(whole, o, a, r);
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
      if (at(i) !== 'line' && Math.abs(offAxis(v3(E, segStart[i >> 1]! * 6), o, a) - r) <= blur(r)) {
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
    // 여는 면이 둥글면 가장 긴 쪽이 겹친 구멍 · 홈에 먹혔을 수 있다(561차): 빈 각은 양옆 호가 닿은 그 면의 식으로 메운다
    if (!q.exact && keyed.has(group(sideFace[loop[0]!]!))) for (const z of missing(loop, o, a, r, (q.lo + q.hi) / 2)) put(z, r);
    return q;
  };
  /** 고리 건너편이 묶음 하나이고 그 묶음의 고리 하나와 꼭 같으면 그 묶음과 고리 */
  const beyond = (whole: readonly number[], o: V3, a: V3, r: number): { g: number; k: number } | null => {
    const loop = core(whole, o, a, r);
    const g = across(loop[0]!);
    if (g < 0) return null;
    const L = loops(g);
    const k = loopAt[loop[0]! ^ 1]!;
    const from = group(sideFace[loop[0]!]!);
    if ((keyed.has(from) ? shared(L[k]!, o, a, r).find((x) => x.g === from)?.at : L[k]!)?.length !== loop.length) return null;
    return loop.every((i) => across(i) === g && loopAt[i ^ 1] === k) ? { g, k } : null;
  };
  /**
   * 이웃 구멍이 단까지 잘라 먹어 단의 고리가 끊긴 카운터보어(561차): 벽 g의 끝 호들이 닿은 평면 조각들의 같은 고리에, 축이 같은 다른 벽의 한쪽 끝이 통째로 들어 있으면 그 벽과 끝 번호
   */
  const seat = (loop: readonly number[], g: number, o: V3, a: V3, r: number): { g: number; k: number; planes: number[] } | null => {
    if (!keyed.has(g) || !loop.every((i) => level(across(i), a))) return null;
    const planes = [...new Set(loop.map(across))];
    const found = new Set<number>();
    const arcs = new Set<number>();
    for (const x of new Set(loop.map((i) => loops(across(i))[loopAt[i ^ 1]!]!))) {
      const by = shared(x, o, a, r).filter((y) => y.g !== g);
      if (by.length !== 1) return null;
      found.add(by[0]!.g);
      for (const i of by[0]!.at) arcs.add(i ^ 1);
    }
    if (found.size !== 1) return null;
    const next = [...found][0]!;
    const k = loops(next).findIndex((l, n) => n < 2 && l.length === arcs.size && l.every((i) => arcs.has(i)));
    return k < 0 ? null : { g: next, k, planes };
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

  /** 평면 묶음의 고리 가운데 이 축의 회전면에 닿은 것들 */
  const doorsMade = new Map<number, { key: number; j: number }[]>();
  const doors = (g: number, o: V3, a: V3): number[] => {
    let made = doorsMade.get(g);
    if (!made) {
      made = loops(g)
        .flatMap((l, j) => [...new Set(l.map(across))].flatMap((x) => (x >= 0 && ['cylinder', 'cone', 'torus', 'sphere'].includes(kind(x)) ? [{ key: place(base(x), kind(x) === 'sphere' ? axis(g) : axis(x)), j }] : [])))
        .sort((x, y) => x.key - y.key);
      doorsMade.set(g, made);
    }
    return [...new Set(around(made, place(o, a)).map((x) => x.j))];
  };
  /** 나란한 다른 구멍과 겹친 벽 */
  const overlapped = new Set<number>();
  /** 한 바퀴 도는 벽 */
  const walls = new Set<number>();
  /** a와 나란한 축을 보는 원기둥 */
  const side = (g: number, a: V3): boolean => g >= 0 && kind(g) === 'cylinder' && parallel(axis(g), a) && inward(g);
  /** a에 수직인 평면 */
  const level = (g: number, a: V3): boolean => g >= 0 && kind(g) === 'plane' && parallel(axis(g), a);

  /** 끝 고리의 호들 바깥으로 이어진 평면 x가, 그 호가 끝나는 자리에서 나란한 다른 구멍의 벽에 막힌다 — 그 구멍의 바닥이다 */
  const into = (x: number, loop: readonly number[], a: V3): boolean => {
    const own = new Set(loop.flatMap((i) => (across(i) === x ? [i ^ 1] : [])));
    const tips = new Set<number>();
    for (const i of own) for (const p of [ends[(i >> 1) * 2]!, ends[(i >> 1) * 2 + 1]!]) if (!tips.delete(p)) tips.add(p);
    const next = rim.get(x)!.filter((i) => !own.has(i) && (tips.has(ends[(i >> 1) * 2]!) || tips.has(ends[(i >> 1) * 2 + 1]!)));
    return next.length > 0 && next.every((i) => walls.has(across(i)) && side(across(i), a));
  };

  /** 관 반지름이 r인 원환 */
  const elbow = (g: number, r: number): boolean => kind(g) === 'torus' && Math.abs(p2(g) - r) <= near(r) && p1(g) > near(r);

  // ── 벽 끝에서 같은 축 면을 따라 걷기 ──
  const walk = (wall: number, start: number, o: V3, a: V3, dir: 1 | -1): End => {
    const parts: Part[] = [];
    const seen = new Set([wall]);
    let g = wall;
    let k = start;
    let r = p1(wall);
    /** 마지막으로 지난 원뿔 · 둥근 면이 나아가며 벌어졌는지 */
    let grew = false;
    const end = (type: End['type'], cap: number[] = [], meets: number[] = []): End => ({ type, parts, meets, cap });
    for (;;) {
      const loop = loops(g)[k]!;
      const cut = seat(loop, g, o, a, r);
      if (cut && !seen.has(cut.g)) {
        const [from, to] = [ring(loop, o, a, r), ring(loops(cut.g)[cut.k]!, o, a, p1(cut.g))];
        for (const x of cut.planes) parts.push({ g: x, kind: 'other', from, to });
        parts.push({ g: cut.g, kind: kind(cut.g) as 'cylinder' | 'cone', from: to, to: ring(loops(cut.g)[1 - cut.k]!, o, a, p1(cut.g)) });
        for (const x of [...cut.planes, cut.g]) seen.add(x);
        [g, k, r, grew] = [cut.g, 1 - cut.k, p1(cut.g), false];
        continue;
      }
      const nb = beyond(loop, o, a, r);
      if (nb && !seen.has(nb.g) && coaxial(nb.g, o, a, r)) {
        seen.add(nb.g);
        const L = loops(nb.g);
        if (kind(nb.g) === 'plane') {
          const wider = dot(axis(nb.g), a) * dir > 0;
          /** 평면의 다른 고리 가운데 같은 축 회전면으로 이어지는 것 */
          const on = (j: number): { g: number; k: number } | null => {
            if (j < 0 || j === nb.k) return null;
            const x = beyond(L[j]!, o, a, r);
            return x && kind(x.g) !== 'plane' && coaxial(x.g, o, a, r) && (keyed.has(x.g) || once(L[j]!, o, a)) ? x : null;
          };
          let next = -1;
          if (wider) {
            const j = outer(nb.g);
            const x = on(j);
            // 바깥 테두리가 축을 보는 면으로 이어지지 않으면 이 평면이 여는 면이다
            if (!x || !inward(x.g)) return end('open');
            next = j;
          } else {
            next = doors(nb.g, o, a).find((j) => on(j)) ?? -1;
            if (next < 0) return end('flat', [nb.g]);
            if (!inward(on(next)!.g)) return end('ring', [nb.g]);
          }
          parts.push({ g: nb.g, kind: 'other', from: ring(loop, o, a, r), to: ring(L[next]!, o, a, r) });
          g = nb.g;
          k = next;
          grew = wider;
          continue;
        }
        if (inward(nb.g)) {
          const t = turns(nb.g, o, a);
          // 겹친 구멍이 드릴 끝의 뾰족한 데를 깎아 먹은 원뿔 바닥은 축을 돌지 않는다
          if (!t.length && kind(nb.g) === 'cone' && overlapped.has(g)) return end('cone', [nb.g]);
          if (!t.includes(nb.k) || t.length > 2) return end('unsure');
          if (t.length === 1) return end(kind(nb.g) === 'cone' ? 'cone' : kind(nb.g) === 'sphere' ? 'ball' : 'other', [nb.g]);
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
      // 604차: 벽과 굵기가 같은 원환이 옆으로 굽어 나가면 바닥이 아니라 통로가 이어진다(바닥의 둥글림은 축이 이 벽과 나란하다)
      const on = [...new Set(loop.map(across))];
      if (on.every((x) => x >= 0 && elbow(x, r) && Math.abs(dot(axis(x), a)) < 1e-3)) return end('bend', on);
      // 같은 축 면으로 이어지지 않는 끝: 이웃 면이 축에서 벌어지면 열린 끝, 축 쪽으로 닫히면 바닥
      const meets = [...new Set(loop.map(across))].filter((x) => x >= 0 && kind(x) === 'cylinder' && inward(x));
      const [open, shut] = [new Set<number>(), new Set<number>()];
      for (const i of loop) {
        const q = sideFace[i ^ 1]!;
        if (uses[i >> 1] !== 2 || q < 0) return end('unsure');
        const m0 = v3(E, mid[i >> 1]! * 6);
        const m1 = v3(E, mid[i >> 1]! * 6 + 3);
        const m: V3 = [(m0[0] + m1[0]) / 2, (m0[1] + m1[1]) / 2, (m0[2] + m1[2]) / 2];
        // 삼각형이 길쭉하면 꼭짓점이 모서리 방향으로 멀어 축 쪽 몫이 묻힌다: 모서리에 수직인 몫만 본다
        const e = sub(m1, m0);
        const l = len(e) || 1;
        const d = radial(v3(P, sideApex[i ^ 1]! * 3), m, [e[0] / l, e[1] / l, e[2] / l]);
        const x = radial(m, o, a);
        const away = dot(d, x) / ((len(d) || 1) * (len(x) || 1));
        if (away > 1e-3) open.add(across(i));
        else if (away < -1e-3) shut.add(across(i));
      }
      if (grew || (open.size && !shut.size)) return end('open', [], meets);
      // 이웃 구멍들이 바닥을 여러 조각으로 갈랐다(561차)
      if (shut.size && !open.size && [...shut].every((x) => level(x, a))) return end('flat', [...shut]);
      return end(shut.size && !open.size ? 'other' : 'unsure');
    }
  };

  // ── 벽마다 한 줄로 걷기 ──
  const skip = (why: HoleSkip, groups: readonly number[]): void => {
    out.skips.push({ why, faces: groups.flatMap((g) => members.get(g)!) });
  };
  const taken = new Set<number>();
  const chains: Chain[] = [];
  const sides: number[] = [];
  for (const g of members.keys()) {
    if (kind(g) !== 'cylinder' || !inward(g)) continue;
    // 테두리가 모서리와 하나도 맞지 않는 벽(면이 바탕 곡면의 폭을 벗어난 파일)은 따라갈 것이 없다: 전에는 여기서 셈 전체가 멈췄다(612차)
    if (!rim.has(g)) skip('end', [g]);
    else if (turns(g, base(g), axis(g)).length === 2) walls.add(g);
    else sides.push(g);
  }

  // ── 벽에 난 틈(561차): 벽의 테두리를 축과 나란한 줄과 그 사이의 호로 갈라, 이웃한 두 줄 사이를 틈 하나로 보고 저마다 키 홈인지 겹친 구멍인지 가린다 ──
  /** 축과 나란한 테두리 줄. side는 벽이 각이 느는 쪽(1)인지 주는 쪽(-1)인지, z · p는 아래 · 위 끝의 높이와 점 번호 */
  interface Run {
    t: number;
    side: number;
    z: [number, number];
    p: [number, number];
    at: number[];
    piece: number;
  }
  /** 줄 사이의 테두리: turn은 축을 돈 각(양수면 벽이 아래에 있다), t는 그 안의 한 각 */
  interface Arc {
    at: number[];
    turn: number;
    t: number;
    z: number;
    p: number[];
    piece: number;
  }
  /** 키 홈: 폭, 축에서 홈 쪽 방향, 벽에 난 자리의 가운데(축 위), 아래 · 위 끝(축 위)과 그쪽이 열렸는지 */
  interface Key {
    d: number;
    m: V3;
    c: V3;
    z: [V3, V3];
    open: [boolean, boolean];
  }
  /** 줄 a에서 b까지(각이 느는 쪽) 벽이 없는 자리. shut은 아래 · 위에서 막힌 각, tied면 다른 틈과 위아래로 이어졌다 */
  interface Notch {
    a: Run;
    b: Run;
    turn: number;
    /** 아래 · 위 높이와 그 귀퉁이 점들 */
    z: [number, number];
    p: [number[], number[]];
    shut: [number, number];
    tied: boolean;
    key?: Key | null;
    mates: Wall[] | null;
  }
  /** 같은 원기둥 벽 하나. whole이면 위아래로 온전한 고리가 있고, ends는 아래 · 위 끝의 호들(틈의 셈이 맞지 않으면 null) */
  interface Wall {
    list: number[];
    o: V3;
    a: V3;
    r: number;
    whole: boolean;
    notches: Notch[];
    ends: [Arc[], Arc[]] | null;
    ok: boolean;
  }
  const past = (v: number): number => ((v % TURN) + TURN) % TURN;
  /** 모서리 꺾은선의 점마다 */
  const along = (i: number, see: (p: V3) => void): void => {
    for (let n = segStart[i >> 1]! * 6; n < segStart[(i >> 1) + 1]! * 6; n += 3) see(v3(E, n));
  };
  /** 세로 줄과 틈의 귀퉁이를 견줄 때: 소수 셋째 자리로 반올림한 파일의 두 점이 엇갈리는 만큼은 봐준다(가는 홈의 둥근 바닥도) */
  const slack = (r: number): number => Math.min(size * 3e-5, r * 5e-3) + (blur(r) - near(r)) * 2;
  /** 반 바퀴(각의 흔들림만큼 뺀 것 — 가는 홈의 반원 바닥은 좌표 반올림이 각으로 크다) */
  const half = (r: number): number => Math.PI - Math.max(3e-3, (4 * slack(r)) / r);
  /** 축과 나란한 곧은 모서리 */
  const upright = (i: number, a: V3, r: number): boolean => {
    const p = v3(E, segStart[i >> 1]! * 6);
    let [far, off] = [0, 0];
    along(i, (q) => {
      far = Math.max(far, Math.abs(dot(sub(q, p), a)));
      off = Math.max(off, len(radial(q, p, a)));
    });
    return off <= slack(r) && far > 2 * slack(r);
  };
  const wallOf = new Map<number, Wall>();
  /** 같은 원기둥을 나눠 가진 조각들의 벽들(높이가 떨어진 것은 따로) */
  const study = (pieces: readonly number[], whole: boolean): void => {
    const [o, a, r] = [base(pieces[0]!), axis(pieces[0]!), p1(pieces[0]!)];
    const e = slack(r);
    const [u, v] = square(a);
    const turnOf = (p: V3): number => Math.atan2(dot(sub(p, o), v), dot(sub(p, o), u));
    const high = (p: V3): number => dot(sub(p, o), a);
    const tip = (i: number, end: 0 | 1): number => ends[(i >> 1) * 2 + end]!;
    const spot = (i: number, end: 0 | 1): V3 => v3(E, end ? segStart[(i >> 1) + 1]! * 6 - 3 : segStart[i >> 1]! * 6);
    /** 모서리들을 key가 같은 끝점끼리 이어 모은다 */
    const link = (list: readonly number[], key: (i: number, p: number) => number): number[][] => {
      const joint = Int32Array.from({ length: list.length }, (_, k) => k);
      const first = new Map<number, number>();
      list.forEach((i, k) => {
        for (const p of [tip(i, 0), tip(i, 1)]) {
          const q = key(i, p);
          if (q < 0) continue;
          const was = first.get(q);
          if (was === undefined) first.set(q, k);
          else joint[rootOf(joint, k)] = rootOf(joint, was);
        }
      });
      const sets = new Map<number, number[]>();
      list.forEach((i, k) => {
        const root = rootOf(joint, k);
        const had = sets.get(root);
        if (had) had.push(i);
        else sets.set(root, [i]);
      });
      return [...sets.values()];
    };
    let runs: Run[] = [];
    const arcs: Arc[] = [];
    pieces.forEach((g, piece) => {
      const [stand, rest]: [number[], number[]] = [[], []];
      for (const i of rim.get(g)!) (upright(i, a, r) ? stand : rest).push(i);
      // 축을 보는 벽은 테두리를 따라 왼쪽에 있다 — 위로 가는 줄이면 각이 느는 쪽
      const way = (i: number): number => Math.sign((high(spot(i, 1)) - high(spot(i, 0))) * sideDir[i]!);
      const pins = new Set(stand.flatMap((i) => [tip(i, 0), tip(i, 1)]));
      for (const at of link(stand, (i, p) => p * 2 + (way(i) > 0 ? 1 : 0))) {
        const q: Run = { t: turnOf(spot(at[0]!, 0)), side: way(at[0]!), z: [Infinity, -Infinity], p: [-1, -1], at, piece };
        for (const i of at)
          for (const end of [0, 1] as const) {
            const z = high(spot(i, end));
            if (z < q.z[0]) [q.z[0], q.p[0]] = [z, tip(i, end)];
            if (z > q.z[1]) [q.z[1], q.p[1]] = [z, tip(i, end)];
          }
        runs.push(q);
      }
      for (const at of link(rest, (_, p) => (pins.has(p) ? -1 : p))) {
        const m = v3(E, mid[at[0]! >> 1]! * 6);
        const w = v3(E, mid[at[0]! >> 1]! * 6 + 3);
        const c: V3 = [(m[0] + w[0]) / 2, (m[1] + w[1]) / 2, (m[2] + w[2]) / 2];
        arcs.push({ at, turn: winding(at, o, a) * TURN, t: turnOf(c), z: high(c), p: at.flatMap((i) => [tip(i, 0), tip(i, 1)].filter((p) => pins.has(p))), piece });
      }
    });
    // 가로지른 구멍이 한 줄을 위아래로 끊었으면 잇는다
    const top = new Map(runs.map((q) => [q.p[1], q]));
    const low = new Map(runs.map((q) => [q.p[0], q]));
    const gone = new Set<Run>();
    for (const c of arcs) {
      if (c.p.length !== 2) continue;
      for (const [p, q] of [c.p, [c.p[1]!, c.p[0]!]] as [number, number][]) {
        const [x, y] = [top.get(p), low.get(q)];
        if (!x || !y || x === y || x.side !== y.side || Math.abs(past(x.t - y.t + Math.PI) - Math.PI) * r > 4 * e) continue;
        for (const i of y.at) x.at.push(i);
        [x.z[1], x.p[1]] = [y.z[1], y.p[1]];
        top.set(x.p[1], x);
        gone.add(y);
        [c.turn, c.p] = [0, []];
        break;
      }
    }
    runs = runs.filter((q) => !gone.has(q)).sort((x, y) => x.t - y.t);
    const notch = (q: Run, x: Run, z: [number, number], p: [number[], number[]]): Notch => ({ a: q, b: x, turn: past(x.t - q.t), z, p, shut: [0, 0], tied: false, mates: null });
    /** 틈: 벽이 끝나는 줄에서 각이 느는 쪽으로 높이가 겹치는 첫 줄까지 */
    const straight = (): Notch[] | null => {
      const used = new Set<Run>();
      const got = runs.flatMap((q, i) => {
        if (q.side > 0) return [];
        for (let k = 1; k < runs.length; k++) {
          const x = runs[(i + k) % runs.length]!;
          if (Math.min(q.z[1], x.z[1]) - Math.max(q.z[0], x.z[0]) <= e) continue;
          if (x.side < 0 || used.has(x)) break;
          used.add(x);
          return [notch(q, x, q.z, [[q.p[0], x.p[0]], [q.p[1], x.p[1]]])];
        }
        return [];
      });
      return got.length * 2 === runs.length ? got : null;
    };
    /** 한 줄이 여러 틈에 걸쳤으면(서로 겹친 이웃들이 저마다 다른 깊이로 멈췄다) 끝이 있는 높이마다 잘라 층마다 짝지은 뒤, 같은 짝끼리 다시 잇는다 */
    const sliced = (span: (q: Run) => [number, number]): Notch[] | null => {
      const got: Notch[] = [];
      const levels: number[] = [];
      for (const z of runs.flatMap(span).sort((x, y) => x - y)) if (!levels.length || z - levels[levels.length - 1]! > 2 * e) levels.push(z);
      let was: Notch[] = [];
      for (let k = 1; k < levels.length; k++) {
        const [z0, z1] = [levels[k - 1]!, levels[k]!];
        const here = runs.filter((q) => span(q)[0] < (z0 + z1) / 2 && span(q)[1] > (z0 + z1) / 2);
        if (here.length % 2 || here.some((q, i) => q.side === here[(i + 1) % here.length]!.side)) return null;
        was = here.flatMap((q, i) => {
          if (q.side > 0) return [];
          const x = here[(i + 1) % here.length]!;
          let n = was.find((y) => y.a === q && y.b === x);
          if (!n) got.push((n = notch(q, x, [z0, z1], [[], []])));
          n.z[1] = z1;
          return [n];
        });
      }
      for (const n of got) for (const q of [n.a, n.b]) for (const s of [0, 1] as const) if (Math.abs(span(q)[s] - n.z[s]) <= 2 * e) n.p[s].push(q.p[s]);
      return got;
    };
    /** 여는 면이 기울거나 둥글면 벽 끝의 줄들이 저마다 다른 높이에서 끝난다: 두 끝이 모두 줄 끝인 호에 닿은 줄은 벽 끝까지 간 것으로 본다(축에 수직인 평면에 닿은 호는 다른 틈의 바닥일 수 있다) */
    const free = (): ((q: Run) => [number, number]) => {
      const to = new Map(runs.map((q) => [q, [...q.z] as [number, number]]));
      for (const s of [0, 1] as const) {
        const far = runs.reduce((m, q) => (s ? Math.max(m, q.z[1]) : Math.min(m, q.z[0])), s ? -Infinity : Infinity);
        const tips = new Map(runs.map((q) => [q.p[s], q]));
        for (const c of arcs) if (c.turn * (s ? 1 : -1) > 1e-4 && c.p.length === 2 && c.p.every((p) => tips.has(p)) && !c.at.every((i) => level(across(i), a))) for (const p of c.p) to.get(tips.get(p)!)![s] = far;
      }
      return (q) => to.get(q)!;
    };
    /** 틈들로 벽을 세우고, 두 끝마다 호와 열린 틈의 각이 한 바퀴를 채우는지 본다 */
    const build = (notches: readonly Notch[] | null): Wall[] => {
      // 틈이 잇는 조각들이 한 벽이다
      const joint = Int32Array.from(pieces, (_, k) => k);
      for (const n of notches ?? []) joint[rootOf(joint, n.a.piece)] = rootOf(joint, n.b.piece);
      const made = new Map<number, Wall>();
      pieces.forEach((g, k) => {
        const root = rootOf(joint, k);
        let w = made.get(root);
        if (!w) made.set(root, (w = { list: [], o, a, r, whole, notches: [], ends: notches && [[], []], ok: whole }));
        w.list.push(g);
      });
      if (!notches) return [...made.values()];
      const within = (n: Notch, t: number): boolean => past(t - n.a.t) < n.turn;
      const corner = new Map<number, Notch[]>();
      for (const n of notches) {
        made.get(rootOf(joint, n.a.piece))!.notches.push(n);
        for (const p of new Set(n.p.flat())) {
          const had = corner.get(p);
          if (had) had.push(n);
          else corner.set(p, [n]);
        }
      }
      // 두 틈이 위아래로 맞닿을 수 있는 높이인지
      const layered = notches.reduce((m, n) => Math.min(m, n.z[1]), Infinity) < notches.reduce((m, n) => Math.max(m, n.z[0]), -Infinity) + 2 * e;
      for (const c of arcs) {
        if (Math.abs(c.turn) < 1e-4) continue;
        // 벽이 아래에 있는 호는 벽의 위 끝이거나 틈의 바닥, 벽이 위에 있는 호는 아래 끝이거나 틈의 천장
        const s = c.turn > 0 ? 0 : 1;
        const holds = (n: Notch): boolean => within(n, c.t) && (c.p.some((p) => n.p[s]!.includes(p)) || Math.abs(n.z[s]! - c.z) <= 2 * e);
        const n = c.p.flatMap((p) => corner.get(p) ?? []).find(holds) ?? (layered ? notches.find(holds) : undefined);
        if (n) n.shut[s] += Math.abs(c.turn);
        else made.get(rootOf(joint, c.piece))!.ends![1 - s]!.push(c);
      }
      if (layered)
        for (const n of notches)
          for (const x of notches) {
            if (x === n || Math.abs(n.z[0] - x.z[1]) > 2 * e) continue;
            // 위 틈 n과 아래 틈 x가 함께 덮은 각
            const [p, q] = [past(x.a.t - n.a.t), past(n.a.t - x.a.t)];
            const both = p < n.turn ? Math.min(x.turn, n.turn - p) : q < x.turn ? Math.min(n.turn, x.turn - q) : 0;
            if (both < 1e-3) continue;
            n.shut[0] += both;
            x.shut[1] += both;
            n.tied = x.tied = true;
          }
      for (const w of made.values()) {
        const sums = [0, 1].map((s) => w.ends![s]!.reduce((m, c) => m + Math.abs(c.turn), 0));
        for (const n of w.notches)
          for (const s of [0, 1] as const) {
            if (n.shut[s] < 0.01) sums[s]! += n.turn;
            else if (Math.abs(n.shut[s] - n.turn) > 0.01) sums[s] = NaN;
          }
        if (!sums.every((v) => Math.abs(v - TURN) < 0.01)) w.ends = null;
      }
      return [...made.values()];
    };
    let made = build(straight());
    for (const span of [() => (q: Run) => q.z, free]) if (made.some((w) => !w.ends)) {
      const next = build(sliced(span()));
      if (next.filter((w) => !w.ends).length < made.filter((w) => !w.ends).length) made = next;
    }
    for (const w of made) for (const g of w.list) wallOf.set(g, w);
  };
  const open = (n: Notch, s: 0 | 1): boolean => n.shut[s] < 0.01;
  /** 벽이 반 바퀴를 넘게 감쌌는지(모르면 그렇다고 본다) — 넘으면 홈의 둥근 바닥이 아니라 다른 구멍이다 */
  const broad = (g: number): boolean => {
    const w = wallOf.get(g);
    return !w?.ends || w.notches.every((n) => n.turn < half(w.r));
  };
  /**
   * 틈이 키 홈이면 폭과 길이: 틈의 한쪽 줄에서 옆면을 따라 걸어 다른 쪽 줄에 닿고, 그 옆면들이 모두 벽보다 바깥 · 틈이 난 쪽에 있다(평평하게 깎은 D자 · 옆으로 열린 틈이 아니다).
   * 중간에서 멈춘 홈은 바닥이 (단이 났으면 넓은 쪽) 구멍 지름보다 가까워야 한다 — 구멍을 지나는 긴 홈이 아니다.
   * 옆면이 축이 같은 다른 벽에도 닿으면 단이 난 구멍을 함께 지나는 홈이다: 그 벽이 있는 높이에서는 이 벽보다 안쪽일 수 있다
   */
  const groove = (w: Wall, n: Notch): Notch['key'] => {
    const { o, a, r } = w;
    const e = blur(r);
    const [u, v] = square(a);
    const t = n.a.t + n.turn / 2;
    const m: V3 = [0, 1, 2].map((k) => u[k]! * Math.cos(t) + v[k]! * Math.sin(t)) as V3;
    const full = open(n, 0) && open(n, 1);
    const mine = new Set([...n.a.at, ...n.b.at]);
    const sides = new Set(n.a.at.map(across));
    const [low, high] = [Math.min(n.a.z[0], n.b.z[0]) + e, Math.max(n.a.z[1], n.b.z[1]) - e];
    let [inner, tiers] = [false, false];
    /** 옆면이 닿은 같은 축 벽들 가운데 가장 넓은 반지름, 옆면이 축에서 홈 쪽으로 간 가장 먼 거리 */
    let [wide, deep] = [r, 0];
    /** 옆면들의 높이: 축에 수직인 면 · 원은 식으로, 그 밖은 꺾은선으로 */
    const z = [Infinity, -Infinity, Infinity, -Infinity] as [number, number, number, number];
    for (const x of sides) {
      if (x < 0) return null;
      const k = kind(x);
      if (k === 'plane' ? Math.abs(dot(axis(x), a)) > PARALLEL : k === 'cylinder' ? !parallel(axis(x), a) || (inward(x) && broad(x)) : !FREE.has(k)) return null;
      for (const i of rim.get(x)!) {
        const y = across(i);
        let fine = true;
        let [p, q] = [Infinity, -Infinity];
        const see = (at: V3): void => {
          const d = radial(at, o, a);
          const far = dot(d, m);
          const h = dot(sub(at, o), a);
          if (len(d) < r - 2 * slack(r)) {
            if (h < low || h > high) inner = true;
            else fine = false;
          }
          if (far <= 0) fine = false;
          deep = Math.max(deep, far);
          [p, q] = [Math.min(p, h), Math.max(q, h)];
        };
        for (let n = segStart[i >> 1]! * 6; n < segStart[(i >> 1) + 1]! * 6; n += 6) {
          const [x0, x1] = [v3(E, n), v3(E, n + 3)];
          see(x0);
          see(x1);
          // 벽의 두 자리를 곧게 이은 면(D자)은 가운데가 벽 안쪽이다
          see([(x0[0] + x1[0]) / 2, (x0[1] + x1[1]) / 2, (x0[2] + x1[2]) / 2]);
        }
        if (!fine) return null;
        if (!upright(i, a, r)) {
          const c = s.edgeNames[s.edgeKinds[i >> 1]!] === 'circle' && parallel(v3(ep, (i >> 1) * 8 + 2), a) ? v3(ep, (i >> 1) * 8 + 5) : level(y, a) ? base(y) : null;
          const h = c ? dot(sub(c, o), a) : 0;
          if (c) [z[0], z[1]] = [Math.min(z[0], h), Math.max(z[1], h)];
          else [z[2], z[3]] = [Math.min(z[2], p), Math.max(z[3], q)];
        } else if (w.list.includes(y)) {
          if (!mine.has(i ^ 1)) return null;
        } else if (side(y, a) && coaxial(y, o, a, r)) [tiers, wide] = [true, Math.max(wide, p1(y))];
        else sides.add(y);
      }
    }
    if ((inner && !tiers) || (!full && deep > 2 * wide + e)) return null;
    if (!n.b.at.every((i) => sides.has(across(i)))) return null;
    // 벽에 닿은 옆면이 축을 보는 원기둥이면 그 면 하나가 둥근 홈이다 — 다른 면으로 이어지면 겹친 장원 · 주머니의 끝이다
    if (sides.size > 1 && [...n.a.at, ...n.b.at].some((i) => side(across(i), a))) return null;
    const [p, q] = [new Set(n.a.at.map(across)), new Set(n.b.at.map(across))].map((x) => (x.size === 1 ? [...x][0]! : -1)) as [number, number];
    // 두 옆면이 마주 보는 평면이면 그 사이, 아니면 벽에 난 틈의 폭
    const flat = p >= 0 && q >= 0 && p !== q && kind(p) === 'plane' && kind(q) === 'plane' && dot(axis(p), axis(q)) < -1 + PARALLEL;
    const far = p >= 0 && p === q && kind(p) === 'cylinder' ? offAxis(base(p), o, a) : 0;
    const c = far ? (far * far + r * r - p1(p) ** 2) / (2 * far) : 0;
    const d = flat ? Math.abs(dot(axis(p), sub(base(q), base(p)))) : far ? 2 * Math.sqrt(Math.max(0, r * r - c * c)) : 2 * r * Math.sin(n.turn / 2);
    const reach = [z[2] < z[0] - e ? z[2] : z[0], z[3] > z[1] + e ? z[3] : z[1]];
    const on = (h: number): V3 => [o[0] + a[0] * h, o[1] + a[1] * h, o[2] + a[2] * h];
    return { d, m, c: on((low + high) / 2), z: [on(reach[0]!), on(reach[1]!)], open: [open(n, 0), open(n, 1)] };
  };
  /**
   * 한 구멍의 키 홈들: 폭과, 중간에서 멈췄으면 길이. 단을 넘거나 가로지른 구멍을 건너 이어지는 홈은 벽마다 하나씩 보이므로,
   * 같은 각 · 같은 폭으로 마주 보는 두 끝이 모두 열려 있으면 하나로 잇는다
   */
  const keyways = (list: readonly Key[], o: V3, a: V3): { d: number; depth?: number }[] => {
    const at = (p: V3): number => dot(sub(p, o), a);
    const all = list
      .map(({ d, m, c, z: [p, q], open }) => (at(p) <= at(q) ? { d, m, c: at(c), z: [at(p), at(q)], open: [...open] } : { d, m, c: at(c), z: [at(q), at(p)], open: [open[1], open[0]] }) as { d: number; m: V3; c: number; z: [number, number]; open: [boolean, boolean] })
      .sort((x, y) => x.c - y.c);
    const got: typeof all = [];
    for (const x of all) {
      const had = got.find((y) => y.open[1] && x.open[0] && Math.abs(y.d - x.d) <= near(x.d) && len(sub(y.m, x.m)) < 1e-2);
      if (!had) got.push(x);
      else [had.z, had.open] = [[Math.min(had.z[0], x.z[0]), Math.max(had.z[1], x.z[1])], [had.open[0], x.open[1]]];
    }
    return got.map((x) => (x.open[0] && x.open[1] ? { d: x.d } : { d: x.d, depth: x.z[1] - x.z[0] }));
  };
  /** 호들을 높이로 가른다: [아래, 위] — 축에 수직인 두 높이가 아니면 null */
  const bands = (list: readonly number[], o: V3, a: V3, e: number): [number[], number[]] | null => {
    const found: { z: number; at: number[] }[] = [];
    for (const g of list) {
      for (const i of rim.get(g)!) {
        let [p, q] = [Infinity, -Infinity];
        along(i, (x) => {
          const z = dot(sub(x, o), a);
          [p, q] = [Math.min(p, z), Math.max(q, z)];
        });
        // 회전면 위에서 높이가 같은 모서리는 제 축 둘레의 호다
        if (q - p > e) continue;
        const had = found.find((x) => Math.abs(x.z - p) <= e);
        if (had) had.at.push(i);
        else if (found.push({ z: p, at: [i] }) > 2) return null;
      }
    }
    if (found.length < 2) return null;
    const [x, y] = found as [{ z: number; at: number[] }, { z: number; at: number[] }];
    return x.z < y.z ? [x.at, y.at] : [y.at, x.at];
  };
  /** 한 원이 아닌 벽(또는 어귀)과 그 두 끝의 호들 */
  type Made = { list: readonly number[]; ends: readonly [readonly number[], readonly number[]] };
  /** 틈이 어귀(모따기 · 접시 자리)까지 지났으면 그 원뿔들도 made에 넣는다 */
  const reach = (from: readonly number[], end: 0 | 1, w: Wall, made: Made[]): void => {
    let at = from;
    const seen = new Set<number>();
    for (;;) {
      const next = [...new Set(at.map(across))];
      if (!next.every((x) => x >= 0 && !seen.has(x) && (kind(x) === 'cone' || kind(x) === 'torus') && same(x, next[0]!) && coaxial(x, w.o, w.a, w.r) && inward(x))) return;
      const b = bands(next, w.o, w.a, blur(w.r));
      const own = new Set(at.map((i) => i ^ 1));
      if (!b || !b[1 - end]!.every((i) => own.has(i))) return;
      made.push({ list: next, ends: b });
      for (const x of next) seen.add(x);
      at = b[end]!;
    }
  };
  /** 묶음들을 하나로 묶고 두 끝의 호들을 고리로 삼는다 */
  const settle = ({ list, ends: [p, q] }: Made): void => {
    const [g, ...rest] = list as [number, ...number[]];
    for (const x of rest) {
      up[x] = g;
      for (const map of [members, rim]) {
        const to = map.get(g)!;
        for (const i of map.get(x)!) to.push(i);
        map.delete(x);
      }
    }
    const own = new Set([...p, ...q]);
    const L = [[...p], [...q], rim.get(g)!.filter((i) => !own.has(i))];
    L.forEach((l, k) => l.forEach((i) => (loopAt[i] = k)));
    loopsMade.set(g, L);
    turnsMade.set(g, [0, 1]);
    keyed.add(g);
  };
  /** 벽 → 키 홈들 */
  const slots = new Map<number, Key[]>();
  for (const g of walls) if (loops(g).length !== 2 || loops(g).some((l) => l.some((i) => s.edgeNames[s.edgeKinds[i >> 1]!] !== 'circle'))) study([g], true);
  // 끝에서 끝까지 난 틈이 둘이면 벽도 둘로 나뉜다 — 같은 원기둥끼리 모은다
  const torn = sides.map((g) => ({ g, key: place(base(g), axis(g)) })).sort((x, y) => x.key - y.key);
  for (const { g, key } of torn) if (!wallOf.has(g)) study(around(torn, key).flatMap((x) => (!wallOf.has(x.g) && same(g, x.g) ? [x.g] : [])), false);
  const studied = [...new Set(wallOf.values())];
  for (const w of studied) {
    if (!w.ends) continue;
    for (const n of w.notches) {
      n.key = groove(w, n);
      const by = n.key ? [] : [...new Set([...n.a.at, ...n.b.at].map(across))];
      if (by.length && n.turn < half(w.r) && by.every((x) => side(x, w.a) && wallOf.has(x) && !w.list.includes(x))) n.mates = [...new Set(by.map((x) => wallOf.get(x)!))];
    }
    // 알 수 없는 틈은 한쪽 끝까지만 났을 때 그 끝의 일부로 본다. 홈들이 벽의 반을 넘게 깎았으면 구멍이 아니다
    if (!w.whole) w.ok = w.notches.every((n) => n.key || n.mates || (!n.tied && !(open(n, 0) && open(n, 1)))) && w.notches.reduce((v, n) => v + (n.key ? n.turn : 0), 0) < half(w.r);
  }
  // 짝이 구멍이 아니면(옆으로 열렸거나 장원 끝이면) 겹친 구멍이 아니다 — 물려 있는 데까지 거둔다
  const leans = new Map<Wall, [Wall, Notch][]>();
  for (const w of studied)
    for (const n of w.notches)
      for (const m of n.mates ?? []) {
        const had = leans.get(m);
        if (had) had.push([w, n]);
        else leans.set(m, [[w, n]]);
      }
  const fallen = studied.filter((w) => !w.ok);
  while (fallen.length) {
    for (const [w, n] of leans.get(fallen.pop()!) ?? []) {
      if (!n.mates) continue;
      n.mates = null;
      if (w.whole || !w.ok || (!n.tied && !(open(n, 0) && open(n, 1)))) continue;
      w.ok = false;
      fallen.push(w);
    }
  }
  const todo: Made[] = [];
  for (const w of studied) {
    if (!w.ok || !w.ends) continue;
    const g = w.list[0]!;
    walls.add(g);
    const keys = w.notches.flatMap((n) => (n.key ? [n.key] : []));
    if (keys.length) slots.set(g, keys);
    const lapped = w.notches.some((n) => n.mates);
    if (lapped) overlapped.add(g);
    const cut = [0, 1].map((k) => w.notches.some((n) => (n.key || n.mates) && open(n, k as 0 | 1)));
    if (w.whole && !cut.some(Boolean)) continue;
    // 알 수 없는 틈의 테두리는 그 끝에 남긴다
    const known = new Set(w.notches.flatMap((n) => (n.key || n.mates ? [...n.a.at, ...n.b.at] : [])));
    const at = [0, 1].map((k) => {
      const arcs = w.ends![k]!.flatMap((c) => c.at);
      const odd = w.notches.filter((n) => !n.key && !n.mates && open(n, k as 0 | 1));
      if (!odd.length) return arcs;
      const mine = new Set(arcs.flatMap((i) => [ends[(i >> 1) * 2]!, ends[(i >> 1) * 2 + 1]!]));
      const rest = w.list.flatMap((x) => rim.get(x)!.filter((i) => !known.has(i)));
      const got = new Set(arcs);
      for (let more = true; more; ) {
        more = false;
        for (const i of rest) {
          const tips = [ends[(i >> 1) * 2]!, ends[(i >> 1) * 2 + 1]!];
          if (got.has(i) || !tips.some((p) => mine.has(p))) continue;
          got.add(i);
          for (const p of tips) mine.add(p);
          more = true;
        }
      }
      return [...got];
    }) as [number[], number[]];
    const made: Made[] = [];
    for (const k of [0, 1] as const) if (cut[k]) reach(at[k], k, w, made);
    if (lapped) for (const m of made) overlapped.add(m.list[0]!);
    todo.push({ list: w.list, ends: at }, ...made);
  }
  for (const m of todo) settle(m);
  // 반대쪽에서 뚫은 구멍과 끝끼리 딱 맞물리면 바닥 한쪽이 그 구멍으로 트인다: 트인 호를 빼고 남은 바닥을 끝으로 본다
  const pinched: Made[] = [];
  for (const g of walls) {
    const [o, a] = [base(g), axis(g)];
    const both = turns(g, o, a).map((k) => loops(g)[k]!);
    const mean = both.map((l) => dot(sub(v3(E, segStart[l[0]! >> 1]! * 6), o), a));
    const left = both.map((l, n): readonly number[] => {
      if (!l.every((i) => level(across(i), a))) return l;
      const dir = mean[n]! > mean[1 - n]! ? 1 : -1;
      const open = new Set(l.map(across).filter((x) => dot(axis(x), a) * dir > 0));
      const shut = l.filter((i) => !open.has(across(i)));
      return open.size && shut.length && [...open].every((x) => into(x, l, a)) ? shut : l;
    });
    if (left.some((l, n) => l !== both[n])) pinched.push({ list: [g], ends: left as [readonly number[], readonly number[]] });
  }
  for (const m of pinched) {
    settle(m);
    overlapped.add(m.list[0]!);
  }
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
    for (const x of [L, H]) for (const g of x.cap) taken.add(g);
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
      tips.push({ c: i, hi, r: p1(last.g), key: place(c.o, c.a) });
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
    for (let j = i + 1; j < tips.length && tips[j]!.key - t.key <= beside; j++) {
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
  /** 굽은 통로의 토막들: 벽 묶음과, 거기서 이어지는 원환 묶음 */
  const passes: { walls: number[]; elbows: number[] }[] = [];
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
    const groups = [...new Set([...parts.map((x) => x.g), ...[L, H].flatMap((x) => (x.type !== 'ring' ? x.cap : []))])];
    const bent = [L, H].some((x) => x.type === 'bend');
    if (bent) passes.push({ walls: parts.map((x) => x.g), elbows: [L, H].flatMap((x) => (x.type === 'bend' ? x.cap : [])) });
    if (bent && L.type !== 'open' && H.type !== 'open') continue;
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
    for (const x of keyways([...new Set(cyl.map((i) => parts[i]!.g))].flatMap((g) => slots.get(g) ?? []), o, a)) {
      const had = steps.find((y) => y.kind === 'key' && Math.abs(y.d - x.d) <= near(x.d) && (y.depth === undefined) === (x.depth === undefined) && Math.abs((y.depth ?? 0) - (x.depth ?? 0)) <= size * 2e-5);
      if (had) had.n!++;
      else {
        // 어느 홈부터 찾았는지와 상관없이: 끝에서 끝까지 난 것 → 긴 것 → 넓은 것
        let k = steps.length;
        const later = (y: HoleStep): boolean => y.kind === 'key' && ((y.depth ?? Infinity) - (x.depth ?? Infinity) || y.d - x.d) < 0;
        while (k && later(steps[k - 1]!)) k--;
        steps.splice(k, 0, { kind: 'key', ...x, n: 1 });
      }
    }
    const mouth = (q: Ring): Hole['mouths'][number] => {
      const z = (q.lo + q.hi) / 2;
      return { at: [o[0] + a[0] * z, o[1] + a[1] * z, o[2] + a[2] * z], d: 2 * q.r };
    };
    const back = H.type !== 'open' || (through && foot.r > top.r + near(r));
    const mouths = through ? [mouth(back ? foot : top), mouth(back ? top : foot)] : [mouth(back ? foot : top)];
    const mixed = parts.some((x) => overlapped.has(x.g));
    const hole: Hole = {
      d: 2 * r,
      through,
      meets: [L, H].some((x) => x.meets.some((m) => walls.has(m) && !(mixed && parallel(axis(m), a)))),
      ...(mixed ? { overlaps: true } : {}),
      depth,
      approx: used.some((x) => !x.exact),
      steps,
      mouths,
      out: back ? [-a[0], -a[1], -a[2]] : a,
      faces: groups.flatMap((g) => members.get(g)!),
    };
    if (s.cuts) {
      const zm = back ? (foot.lo + foot.hi) / 2 : (top.lo + top.hi) / 2;
      const deep = (q: Ring): [number, number] => (back ? [q.lo - zm, q.hi - zm] : [zm - q.hi, zm - q.lo]);
      hole.cuts = (back ? parts : [...parts].reverse()).map((x): HoleCut => {
        const [near0, far] = back ? [x.from, x.to] : [x.to, x.from];
        return { kind: x.kind, near: deep(near0), far: deep(far), r: x.kind === 'cylinder' ? [p1(x.g), p1(x.g)] : [near0.r, far.r] };
      });
    }
    if (cap) {
      hole.bottom = bent ? 'other' : (cap.type as Hole['bottom'] & string);
      if (cap.type === 'cone') hole.angle = (Math.abs(p2(cap.cap[0]!)) * 360) / Math.PI;
    }
    if (bent) (out.bent ??= []).push(hole);
    else out.holes.push(hole);
  }
  // 통로마다 하나로: 곧은 데 없이 이어진 원환들을 지나 같은 원환에 닿는 토막들
  for (; passes.length; ) {
    const all = passes.pop()!;
    const [g0, seen] = [all.elbows[0]!, new Set(all.elbows)];
    for (const g of seen) {
      for (const i of rim.get(g) ?? []) if (across(i) >= 0 && elbow(across(i), p2(g0))) seen.add(across(i));
      for (let k = passes.length - 1; k >= 0; k--) {
        if (!passes[k]!.elbows.includes(g)) continue;
        const [x] = passes.splice(k, 1);
        all.walls.push(...x!.walls);
        for (const e of x!.elbows) seen.add(e);
      }
    }
    skip('bend', [...new Set([...all.walls, ...seen])]);
  }

  // ── 세지 않은 자리 ──
  for (const list of torn.flatMap(({ g }) => (wallOf.get(g)!.ok || wallOf.get(g)!.list[0] !== g ? [] : [wallOf.get(g)!.list]))) {
    // 벽이 감싼 각: 삼각형마다 각 범위를 모아 합친다
    const o = base(list[0]!);
    const [x, y] = square(axis(list[0]!));
    const arcs: [number, number][] = [];
    for (const f of list.flatMap((g) => members.get(g)!)) {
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
    if (covered > TURN - half(p1(list[0]!))) skip('side', list);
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
