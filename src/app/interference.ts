/**
 * 간섭 검사(순수, DOM 없음 — 워커에서 돈다): 서로 다른 그물(부품 자리) 사이에서 삼각형이 서로 뚫고 지나가는 곳을 찾는다.
 *
 * 1. 그물마다 세계 좌표(matrix·origin)로 바꾸고 범위 상자를 구한다.
 * 2. 범위 상자가 겹치는 쌍만(x축으로 정렬해 쓸어 나간다), 겹친 상자 안 삼각형만 격자 칸에 나눠 담는다.
 * 3. 같은 칸의 삼각형 쌍을 Möller 방식으로 시험한다. 서로의 평면 양쪽으로 eps보다 깊이 걸쳐야 교차로 친다 —
 *    맞닿은 면(같은 평면에 놓임)·모서리 접촉은 간섭이 아니다(조립에서 흔하다).
 * 4. 겉면이 서로 뚫지 않은 쌍 가운데 한쪽 범위 상자가 다른 쪽 상자 안에 들면(둘 다 닫힌 입체일 때만), 안쪽 입체 속의 점 몇 개가
 *    바깥 입체 안인지 +x 광선이 지나는 삼각형 수의 홀짝으로 보고 과반이면 "안에 듦"(inside)으로 알린다 — 통째로 들어간 부품,
 *    같은 자리에 겹쳐 놓인 부품. 빈 곳(BREP_WITH_VOIDS) 안에 든 부품은 홀짝이 짝수라 안에 들지 않은 것으로 친다.
 *    점은 안쪽 입체의 넓은 삼각형 가운데에서 바깥 법선 반대로 조금 들인 자리라 맞닿은 면 위에 놓이지 않는다. 열린 면 모형은 건너뛴다.
 * 5. 546차: 안에 들지도 않은 닫힌 쌍이면 같은 평면에 놓이고 바깥쪽이 같은 두 삼각형이 넓이를 가지고 겹치는지 본다(coplanarOverlap) —
 *    폭이 같은 막대 둘이 길이로 겹친 것처럼 옆면이 모두 같은 평면이면 서로 뚫는 삼각형이 없지만, 그 자리에서 두 입체는 같은 쪽에 있어 겹쳤다
 *    (바깥쪽이 반대면 맞닿음). 강조 삼각형은 그 겹친 면이다.
 * 6. 546차: 면 표가 있으면(faces) 곡면을 삼각형으로 나눈 현 때문에 생긴 교차만 있는 닫힌 쌍은 간섭으로 치지 않는다(onlyFacets) — 지름이 같거나
 *    조금 가는 축과 구멍은 실제로는 맞닿거나 떨어져 있지만, 각진 구멍이 원보다 안쪽으로 나와 축의 꼭짓점과 엇갈린다.
 *    547차: 만난 삼각형을 그 면이 있는 자리로 잘라 실제 곡면끼리 견주고(장원 키·필렛·카운터싱크·고리 홈), 4의 점도 그 얇은 자리에 놓이면 안으로 세지 않는다.
 * 7. 548차: 위에서 간섭이 나오지 않은 닫힌 쌍도 맞닿은 면이나 현 때문에 생긴 교차가 있으면, 한쪽 꼭짓점이 상대 살 속에 들었는지 본다(buried) —
 *    모난 홈에 든 토막이나 나눈 자리가 같은 축·구멍은 옆면끼리 꼭 겹쳐, 홈 바닥·턱을 파고들어도 뚫는 삼각형이 없다. 맞닿지도 엇갈리지도 않은 쌍에서는 셈하지 않는다.
 *
 * 그물 하나가 여러 쌍에 들므로 삼각형마다의 범위 상자와 평면(법선·길이·원점 거리)은 그물마다 처음 쓸 때 한 번 구해 쌍 사이에 다시 쓰고,
 * 삼각형 쌍 시험은 새 배열을 만들지 않는다. 시험하는 삼각형 쌍과 그 차례·셈은 쌍마다 꼭짓점을 다시 읽어 고르던 때와 같아
 * 결과(쌍·교차 수·강조 삼각형)가 같다.
 */

type V3 = [number, number, number];

export interface InterferenceMesh {
  id: string;
  positions: Float32Array;
  indices?: Uint32Array;
  matrix?: ArrayLike<number>;
  origin?: readonly number[];
  /** 닫힌 입체(안에 듦·같은 평면 겹침·곡면 현 거르기에 쓴다 — 열린 면은 안팎이 없다) */
  closed?: boolean;
  /** 546차: 면 표(형상 항목 좌표 — 원기둥·원뿔·구·원환의 식으로 현 때문에 생긴 교차를 가른다). 없으면 거르지 않는다 */
  faces?: FitFaces;
}

/** 면 표에서 읽는 것(brep.ts FaceTableData·장면 meta.faceKinds) */
export interface FitFaces {
  triStart: Uint32Array;
  kinds: Uint8Array;
  params: Float64Array;
  /** 종류 번호 → 이름 */
  names: readonly string[];
}

export interface InterferencePair {
  a: string;
  b: string;
  /** 교차하는 삼각형 쌍 수(546차: 뚫은 곳 없이 같은 평면에서 겹친 쌍이면 그 겹친 삼각형 쌍 수. 548차: 살 속에 든 꼭짓점으로 찾은 쌍에 교차가 없으면 그 꼭짓점이 달린 삼각형 수) */
  count: number;
  /** 강조할 삼각형 번호(그물마다, 많으면 앞의 limit개) */
  trisA: number[];
  trisB: number[];
  /** 겉면은 만나지 않고 a가 b 안에 통째로 들었다(count 0, 삼각형 없음) */
  inside?: true;
  /** 548차: 곡면을 나눈 현 때문에 생긴 교차가 섞였다 — 겹친 부피가 현의 몫에 묻혔을 수 있다(overlap.ts overlapVolumes) */
  faceted?: true;
  /** 549차: 식을 모르는 면(회전 · 돌출 · B-스플라인)을 나눈 현 안에서만 엇갈렸다 — 꼭 맞은 끼움인지 얕은 간섭인지 가르지 못한다(snug) */
  snug?: true;
  /** 겹친 부피(세계 단위³, 두 그물이 모두 닫힌 입체일 때 — 검사 워커가 overlap.ts로 어림한다. 시간 한도로 못 구했으면 없다) */
  volume?: number;
  /** 겹친 부피의 어림 오차(세계 단위³) */
  volumeErr?: number;
}

/**
 * 검사 워커(src/worker/check.worker.ts) 메시지: progress(간섭 쌍 찾는 중) → pairs(찾은 쌍 — 겹친 부피 없이 먼저 보인다) →
 * progress phase 'volume'(겹친 부피를 구하는 중, done·total은 쌍 수) → done(겹친 부피를 실은 결과 — 351차: 강조 삼각형 번호는 싣지 않는다, volumePair·withTris)
 */
export type CheckRequest = { id: number; type: 'interference'; meshes: InterferenceMesh[] };
export type CheckResponse =
  | { id: number; type: 'progress'; done: number; total: number; phase?: 'volume' }
  | { id: number; type: 'pairs'; result: InterferenceResult }
  | { id: number; type: 'done'; result: Omit<InterferenceResult, 'pairs'> & { pairs: VolumePair[] } }
  | { id: number; type: 'error'; message: string };

/** 겹친 부피 결과(done)의 쌍: 강조 삼각형 번호(trisA·trisB)가 없어도 된다(351차 — 먼저 보낸 쌍 목록에 있다) */
export type VolumePair = Omit<InterferencePair, 'trisA' | 'trisB'> & Partial<Pick<InterferencePair, 'trisA' | 'trisB'>>;

/**
 * 351차(창↔워커 옮김 감사 ③): 검사 워커가 겹친 부피 결과(done)로 보낼 쌍 — 강조 삼각형 번호(쌍마다 많으면 2×limit개 수 배열)는 먼저 보낸 쌍 목록(pairs)에
 * 이미 있어 다시 싣지 않는다(같은 목록을 두 번 복제해 화면에 두 벌이 생겼다). 화면은 withTris로 잇는다
 */
export function volumePair(p: InterferencePair): VolumePair {
  const q: VolumePair = { ...p };
  delete q.trisA;
  delete q.trisB;
  return q;
}

/** 351차: 겹친 부피 결과의 쌍에 먼저 받은 쌍 목록(was — 같은 두 그물일 때)의 강조 삼각형을 잇는다. 결과에 들었으면 그것 그대로 */
export function withTris(p: VolumePair, was?: InterferencePair): InterferencePair {
  const w = was && was.a === p.a && was.b === p.b ? was : null;
  return { trisA: w ? w.trisA : [], trisB: w ? w.trisB : [], ...p };
}

export interface InterferenceResult {
  pairs: InterferencePair[];
  /** 범위 상자가 겹친 쌍 수(시험한 쌍) */
  tested: number;
  ms: number;
  /** 겹친 부피: 구한 닫힌 쌍 수, 시간 한도로 못 구한 닫힌 쌍 수, 걸린 시간(ms) — 검사 워커가 싣는다 */
  volumes?: { done: number; left: number; ms: number; thin?: number };
}

interface World {
  id: string;
  p: Float64Array;
  idx: ArrayLike<number> | null;
  tris: number;
  lo: V3;
  hi: V3;
  closed: boolean;
  /** 삼각형마다 범위 상자(최소 x·y·z, 최대 x·y·z — 처음 쓸 때 구한다) */
  box?: Float64Array;
  /** 삼각형마다 평면: 법선(두 변의 외적) x·y·z, 그 길이, 법선 · 첫 꼭짓점(처음 쓸 때 구한다) */
  plane?: Float64Array;
  /** 같은 삼각형을 한 번만 시험하는 표(시험 차례 번호) */
  mark?: Uint32Array;
  /** 부피 부호(1이면 삼각형 법선이 바깥쪽 — 거울 자리 변환이면 −1. 처음 쓸 때 구한다) */
  sign?: 1 | -1;
  mesh: InterferenceMesh | null;
  /** 오목한 해석 곡면들(처음 쓸 때 구한다 — hollows) */
  hollow?: Hollow[];
  /** 면 번호 → 그 면의 해석 곡면(처음 쓸 때 구한다 — fitOf) */
  fits?: Map<number, Fit | null>;
  /** 면의 식을 모르는 면들(처음 쓸 때 구한다 — freeForm) */
  free?: Map<number, FreeFace>;
  /** 그 면들의 가장 깊은 현(처음 쓸 때 구한다 — reachOf) */
  reach?: number;
}

function toWorld(m: InterferenceMesh): World {
  const P = m.positions;
  const n = P.length / 3;
  const o = m.origin ?? [0, 0, 0];
  const M = m.matrix;
  const p = new Float64Array(n * 3);
  const lo: V3 = [Infinity, Infinity, Infinity];
  const hi: V3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < n; i++) {
    const x = P[i * 3]! + o[0]!;
    const y = P[i * 3 + 1]! + o[1]!;
    const z = P[i * 3 + 2]! + o[2]!;
    p[i * 3] = M ? M[0]! * x + M[4]! * y + M[8]! * z + M[12]! : x;
    p[i * 3 + 1] = M ? M[1]! * x + M[5]! * y + M[9]! * z + M[13]! : y;
    p[i * 3 + 2] = M ? M[2]! * x + M[6]! * y + M[10]! * z + M[14]! : z;
    for (let k = 0; k < 3; k++) {
      const v = p[i * 3 + k]!;
      if (v < lo[k]!) lo[k] = v;
      if (v > hi[k]!) hi[k] = v;
    }
  }
  const idx = m.indices ?? null;
  return { id: m.id, p, idx, tris: Math.floor((idx ? idx.length : n) / 3), lo, hi, closed: !!m.closed, mesh: m };
}

/** 삼각형 t의 c번째 꼭짓점이 w.p에서 시작하는 자리 */
const vat = (w: World, t: number, c: number): number => (w.idx ? w.idx[t * 3 + c]! : t * 3 + c) * 3;

function vtx(w: World, t: number, c: number): V3 {
  const i = vat(w, t, c);
  return [w.p[i]!, w.p[i + 1]!, w.p[i + 2]!];
}

/** 삼각형마다 범위 상자(그물마다 한 번) */
function triBoxes(w: World): Float64Array {
  if (w.box) return w.box;
  const P = w.p;
  const box = new Float64Array(w.tris * 6);
  for (let t = 0; t < w.tris; t++) {
    const i0 = vat(w, t, 0);
    const i1 = vat(w, t, 1);
    const i2 = vat(w, t, 2);
    for (let k = 0; k < 3; k++) {
      const a = P[i0 + k]!;
      const b = P[i1 + k]!;
      const c = P[i2 + k]!;
      box[t * 6 + k] = Math.min(a, b, c);
      box[t * 6 + 3 + k] = Math.max(a, b, c);
    }
  }
  return (w.box = box);
}

/** 삼각형마다 평면(그물마다 한 번): trianglesCross가 쓰는 것과 같은 식·차례로 구한 법선·길이·원점 거리 */
function triPlanes(w: World): Float64Array {
  if (w.plane) return w.plane;
  const P = w.p;
  const pl = new Float64Array(w.tris * 5);
  for (let t = 0; t < w.tris; t++) {
    const i0 = vat(w, t, 0);
    const i1 = vat(w, t, 1);
    const i2 = vat(w, t, 2);
    const x0 = P[i0]!, y0 = P[i0 + 1]!, z0 = P[i0 + 2]!;
    const u0 = P[i1]! - x0, u1 = P[i1 + 1]! - y0, u2 = P[i1 + 2]! - z0;
    const v0 = P[i2]! - x0, v1 = P[i2 + 1]! - y0, v2 = P[i2 + 2]! - z0;
    const nx = u1 * v2 - u2 * v1;
    const ny = u2 * v0 - u0 * v2;
    const nz = u0 * v1 - u1 * v0;
    pl[t * 5] = nx;
    pl[t * 5 + 1] = ny;
    pl[t * 5 + 2] = nz;
    pl[t * 5 + 3] = Math.hypot(nx, ny, nz);
    pl[t * 5 + 4] = nx * x0 + ny * y0 + nz * z0;
  }
  return (w.plane = pl);
}

/** 범위 상자가 상자 [lo, hi]와 겹치는 삼각형 번호(작은 차례 — 그물마다 한 번 구한 삼각형 상자로 거른다) */
function trisInBox(w: World, lo: V3, hi: V3): number[] {
  const box = triBoxes(w);
  const out: number[] = [];
  const [x0, y0, z0] = lo;
  const [x1, y1, z1] = hi;
  for (let t = 0, o = 0; t < w.tris; t++, o += 6)
    if (!(box[o + 3]! < x0 || box[o]! > x1 || box[o + 4]! < y0 || box[o + 1]! > y1 || box[o + 5]! < z0 || box[o + 2]! > z1)) out.push(t);
  return out;
}

/** 같은 삼각형을 한 번만 보는 표의 차례 번호(그물마다 mark 표에 쓴다) */
let markStamp = 0;

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const along = (a: V3, d: V3, s: number): V3 => [a[0] + d[0] * s, a[1] + d[1] * s, a[2] + d[2] * s];
const unit = (a: V3): V3 => along([0, 0, 0], a, 1 / (Math.hypot(...a) || 1));

/** 두 삼각형이 서로의 평면을 eps보다 깊이 지나며 교차하는지(맞닿음·같은 평면은 아님) */
export function trianglesCross(a: [V3, V3, V3], b: [V3, V3, V3], eps: number): boolean {
  const one = (t: [V3, V3, V3]): World => ({ id: '', p: new Float64Array(t.flat()), idx: null, tris: 1, lo: [0, 0, 0], hi: [0, 0, 0], closed: false, mesh: null });
  return crossAt(one(a), 0, one(b), 0, eps);
}

/** span이 구한 구간(교선 위 좌표의 최소·최대) */
let spanLo = 0;
let spanHi = 0;

/**
 * 삼각형(꼭짓점 자리 i0·i1·i2)이 두 평면의 교선 위에서 차지하는 구간(ax 좌표): 평면까지 부호 거리 d0·d1·d2가 바뀌는 변의 자리와
 * 평면 위 꼭짓점. 둘 이상이면 spanLo·spanHi에 두고 참
 */
function span(P: Float64Array, i0: number, i1: number, i2: number, ax: number, d0: number, d1: number, d2: number): boolean {
  let n = 0;
  let q0 = 0;
  let q1 = 0;
  let q2 = 0;
  const put = (v: number): void => {
    if (n === 0) q0 = v;
    else if (n === 1) q1 = v;
    else q2 = v;
    n++;
  };
  const edge = (ii: number, ij: number, di: number, dj: number): void => {
    if ((di < 0 && dj > 0) || (di > 0 && dj < 0)) {
      const s = di / (di - dj);
      put(P[ii + ax]! + (P[ij + ax]! - P[ii + ax]!) * s);
    } else if (di === 0) put(P[ii + ax]!);
  };
  edge(i0, i1, d0, d1);
  edge(i1, i2, d1, d2);
  edge(i2, i0, d2, d0);
  if (n < 2) return false;
  spanLo = n === 2 ? Math.min(q0, q1) : Math.min(q0, q1, q2);
  spanHi = n === 2 ? Math.max(q0, q1) : Math.max(q0, q1, q2);
  return true;
}

/**
 * A의 삼각형 s와 B의 삼각형 t가 서로의 평면을 eps보다 깊이 지나며 교차하는지(trianglesCross — 그물마다 한 번 구한 평면으로, 새 배열 없이).
 * 식과 셈 차례는 꼭짓점 배열로 셈하던 것과 같아 판정이 같다
 */
function crossAt(A: World, s: number, B: World, t: number, eps: number): boolean {
  const PA = triPlanes(A);
  const PB = triPlanes(B);
  const l1 = PA[s * 5 + 3]!;
  const l2 = PB[t * 5 + 3]!;
  if (!(l1 > 0) || !(l2 > 0)) return false;
  const P = A.p;
  const Q = B.p;
  const a0 = vat(A, s, 0), a1 = vat(A, s, 1), a2 = vat(A, s, 2);
  const b0 = vat(B, t, 0), b1 = vat(B, t, 1), b2 = vat(B, t, 2);
  const n1x = PA[s * 5]!, n1y = PA[s * 5 + 1]!, n1z = PA[s * 5 + 2]!, d1 = PA[s * 5 + 4]!;
  const db0 = (n1x * Q[b0]! + n1y * Q[b0 + 1]! + n1z * Q[b0 + 2]! - d1) / l1;
  const db1 = (n1x * Q[b1]! + n1y * Q[b1 + 1]! + n1z * Q[b1 + 2]! - d1) / l1;
  const db2 = (n1x * Q[b2]! + n1y * Q[b2 + 1]! + n1z * Q[b2 + 2]! - d1) / l1;
  // b가 a 평면 한쪽에만(또는 닿기만) 있으면 교차 아님
  if (!(Math.min(db0, db1, db2) < -eps && Math.max(db0, db1, db2) > eps)) return false;
  const n2x = PB[t * 5]!, n2y = PB[t * 5 + 1]!, n2z = PB[t * 5 + 2]!, d2 = PB[t * 5 + 4]!;
  const da0 = (n2x * P[a0]! + n2y * P[a0 + 1]! + n2z * P[a0 + 2]! - d2) / l2;
  const da1 = (n2x * P[a1]! + n2y * P[a1 + 1]! + n2z * P[a1 + 2]! - d2) / l2;
  const da2 = (n2x * P[a2]! + n2y * P[a2 + 1]! + n2z * P[a2 + 2]! - d2) / l2;
  if (!(Math.min(da0, da1, da2) < -eps && Math.max(da0, da1, da2) > eps)) return false;
  // 두 평면의 교선 위에서 각 삼각형이 차지하는 구간이 겹치는지
  const k0 = Math.abs(n1y * n2z - n1z * n2y);
  const k1 = Math.abs(n1z * n2x - n1x * n2z);
  const k2 = Math.abs(n1x * n2y - n1y * n2x);
  const ax = k0 >= k1 && k0 >= k2 ? 0 : k1 >= k2 ? 1 : 2;
  if (!span(P, a0, a1, a2, ax, da0, da1, da2)) return false;
  const lo = spanLo;
  const hi = spanHi;
  if (!span(Q, b0, b1, b2, ax, db0, db1, db2)) return false;
  // 구간이 eps보다 깊이 겹쳐야
  return Math.min(hi, spanHi) - Math.max(lo, spanLo) > eps;
}

/** 닫힌 그물의 부피 부호: 삼각형 법선이 바깥쪽이면 1, 안쪽이면(거울 자리 변환·뒤집힌 감기) −1 */
function outward(w: World): 1 | -1 {
  if (w.sign) return w.sign;
  const pl = triPlanes(w);
  // 그물 상자 구석 기준 사면체 부피 합의 부호(큰 좌표에서 자릿수를 잃지 않게)
  let v = 0;
  for (let t = 0; t < w.tris; t++) v += pl[t * 5 + 4]! - pl[t * 5]! * w.lo[0] - pl[t * 5 + 1]! * w.lo[1] - pl[t * 5 + 2]! * w.lo[2];
  return (w.sign = v < 0 ? -1 : 1);
}

/** 볼록 다각형에서 side가 0 이상인 쪽만 남긴다(side는 평면까지 부호 거리 꼴) */
function cut(poly: readonly V3[], side: (p: V3) => number): V3[] {
  const d = poly.map(side);
  const next: V3[] = [];
  poly.forEach((p, k) => {
    const j = (k + 1) % poly.length;
    if (d[k]! >= 0) next.push(p);
    if ((d[k]! > 0 && d[j]! < 0) || (d[k]! < 0 && d[j]! > 0)) {
      const s = d[k]! / (d[k]! - d[j]!);
      next.push([0, 1, 2].map((q) => p[q]! + (poly[j]![q]! - p[q]!) * s) as V3);
    }
  });
  return next;
}

/** 볼록 다각형(poly)을 삼각형 tri의 변(법선 n 기준 안쪽)으로 차례로 자른다 — 같은 평면에 놓인 두 삼각형의 겹친 자리 */
function clip(poly: V3[], tri: readonly V3[], n: V3): V3[] {
  let out = poly;
  for (let i = 0; i < 3 && out.length; i++) {
    const m = cross(n, sub(tri[(i + 1) % 3]!, tri[i]!));
    out = cut(out, (p) => dot(m, sub(p, tri[i]!)));
  }
  return out;
}

/** 닫힌 A·B의 삼각형 s·t가 같은 평면(eps 안)에 놓였으면 바깥쪽이 같을 때 1, 반대(맞닿음)면 −1, 아니면 0 */
function coplanar(A: World, s: number, B: World, t: number, eps: number): 1 | -1 | 0 {
  const PA = triPlanes(A);
  const PB = triPlanes(B);
  const l1 = PA[s * 5 + 3]!;
  const l2 = PB[t * 5 + 3]!;
  if (!(l1 > 0) || !(l2 > 0)) return 0;
  const nx = PA[s * 5]!;
  const ny = PA[s * 5 + 1]!;
  const nz = PA[s * 5 + 2]!;
  const c = (nx * PB[t * 5]! + ny * PB[t * 5 + 1]! + nz * PB[t * 5 + 2]!) / (l1 * l2);
  if (!(Math.abs(c) > 0.99)) return 0;
  for (let k = 0; k < 3; k++) {
    const i = vat(B, t, k);
    if (Math.abs(nx * B.p[i]! + ny * B.p[i + 1]! + nz * B.p[i + 2]! - PA[s * 5 + 4]!) > eps * l1) return 0;
  }
  return c * outward(A) * outward(B) > 0 ? 1 : -1;
}

/**
 * 546차: 같은 평면에 놓이고 바깥쪽이 같은(coplanar 1) A·B의 삼각형 s·t가 eps보다 넓게 겹치면 그 겹친 다각형, 아니면 null.
 * 바깥쪽이 같으면 그 자리에서 두 입체가 같은 쪽에 있으므로 겹쳤고, 반대면 맞닿은 면이다
 */
function coplanarOverlap(A: World, s: number, B: World, t: number, eps: number): V3[] | null {
  const PA = triPlanes(A);
  const poly = clip([vtx(B, t, 0), vtx(B, t, 1), vtx(B, t, 2)], [vtx(A, s, 0), vtx(A, s, 1), vtx(A, s, 2)], [PA[s * 5]!, PA[s * 5 + 1]!, PA[s * 5 + 2]!]);
  // 넓이 ÷ 둘레의 반 = 폭쯤: 변만 닿았거나 반올림만큼 겹친 것은 뺀다
  let area: V3 = [0, 0, 0];
  let edge = 0;
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length]!;
    const k = cross(sub(p, poly[0]!), sub(q, poly[0]!));
    area = [area[0] + k[0], area[1] + k[1], area[2] + k[2]];
    edge += Math.hypot(...sub(q, p));
  });
  return Math.hypot(...area) > eps * edge ? poly : null;
}

/** 교차하는(crossAt) 두 삼각형이 만난 선분의 두 끝 */
function crossPoints(A: World, s: number, B: World, t: number): V3[] {
  const ends = (P: World, p: number, Q: World, q: number): V3[] => {
    const pl = triPlanes(Q);
    const n: V3 = [pl[q * 5]!, pl[q * 5 + 1]!, pl[q * 5 + 2]!];
    const v = [vtx(P, p, 0), vtx(P, p, 1), vtx(P, p, 2)];
    const d = v.map((x) => dot(n, x) - pl[q * 5 + 4]!);
    const out: V3[] = [];
    for (let i = 0; i < 3; i++) {
      const j = (i + 1) % 3;
      if (d[i] === 0) out.push(v[i]!);
      else if (d[i]! * d[j]! < 0) out.push([0, 1, 2].map((k) => v[i]![k]! + ((v[j]![k]! - v[i]![k]!) * d[i]!) / (d[i]! - d[j]!)) as V3);
    }
    return out;
  };
  // 네 점은 한 직선 위에 있다: 가장 길게 벌어진 축으로 늘어놓은 가운데 둘이 겹친 구간의 끝
  const all = [...ends(A, s, B, t), ...ends(B, t, A, s)];
  const wide = [0, 1, 2].map((k) => Math.max(...all.map((p) => p[k]!)) - Math.min(...all.map((p) => p[k]!)));
  const ax = wide.indexOf(Math.max(...wide));
  all.sort((p, q) => p[ax]! - q[ax]!);
  const m = all.length >> 1;
  return all.slice(m - 1, m + 1);
}

/** 면 표의 해석 곡면 하나 — 원기둥·원뿔·구·원환(세계 좌표) */
interface Fit {
  torus: boolean;
  /** 곡면에서 축·중심·관 중심 쪽으로 떨어진 거리(바깥이면 음수) */
  gap: (p: V3) => number;
  /** 점 p와 같은 높이의 축 위 점(원기둥·원뿔)·중심(구)·같은 자오면의 관 중심(원환) */
  hub: (p: V3) => V3;
  /** hub에서 점 p 쪽으로 곡면 위에 놓은 자리(삼각형 안쪽 점 → 나누기 전 실제 곡면) */
  snap: (p: V3) => V3;
  /** 기준 반지름 */
  r: number;
  /** 관 반지름(원환) */
  tube: number;
  /** 축 방향(단위 길이, 구는 0) */
  d: V3;
  c: V3;
}

/** 나눈 삼각형이 빈 쪽으로 나올 수 있는 해석 곡면 하나 — 오목한 면(구멍·둥근 홈·소켓·원환 홈 벽)과 원환(고리·둥글린 구멍 입구의 안쪽) — 세계 좌표 */
interface Hollow {
  fit: Fit;
  /** 빈 쪽으로 벽에서 떨어진 거리(재료 쪽이면 음수) */
  gap: (p: V3) => number;
  /** 볼록한 원환(빈 쪽이 볼록하지 않다) */
  convex?: true;
  /** 이 면의 삼각형 번호 범위 */
  from: number;
  to: number;
  /** 벽을 나눈 삼각형이 빈 쪽으로 나온 가장 큰 깊이(현) */
  sag: number;
  /** 547차: 이 면이 실제로 있는 자리 — 면 방향에 맞춘 상자의 축 셋마다 [방향, 최소, 최대] */
  span: [V3, number, number][];
}

/** 삼각형 v에서 점 p에 가장 가까운 점 */
function nearest(v: readonly V3[], p: V3): V3 {
  const n = cross(sub(v[1]!, v[0]!), sub(v[2]!, v[0]!));
  const foot = along(p, n, -dot(n, sub(p, v[0]!)) / (dot(n, n) || 1));
  let best: V3 | null = null;
  let near = Infinity;
  for (let i = 0; i < 3; i++) {
    const a = v[i]!;
    const e = sub(v[(i + 1) % 3]!, a);
    if (dot(cross(n, e), sub(foot, a)) >= 0) continue;
    const q = along(a, e, Math.max(0, Math.min(1, dot(e, sub(p, a)) / (dot(e, e) || 1))));
    const d = Math.hypot(...sub(q, p));
    if (d < near) [best, near] = [q, d];
  }
  return best ?? foot;
}

/** 면 f의 해석 곡면(세계 좌표 — 평면·자유 곡면이거나 면 표가 없으면 null) */
function fitOf(w: World, f: number): Fit | null {
  const fits = (w.fits ??= new Map<number, Fit | null>());
  const was = fits.get(f);
  if (was !== undefined) return was;
  const F = w.mesh!.faces!;
  const kind = F.names[F.kinds[f]!];
  if (kind !== 'cylinder' && kind !== 'cone' && kind !== 'sphere' && kind !== 'torus') {
    fits.set(f, null);
    return null;
  }
  const M = w.mesh!.matrix ?? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const o = w.mesh!.origin ?? [0, 0, 0];
  const dir = (x: number, y: number, z: number): V3 => [0, 1, 2].map((k) => M[k]! * x + M[4 + k]! * y + M[8 + k]! * z) as V3;
  const sc = Math.cbrt(Math.abs(dot(dir(1, 0, 0), cross(dir(0, 1, 0), dir(0, 0, 1)))));
  const q = F.params.subarray(f * 8, f * 8 + 8);
  const c = dir(q[5]! + o[0]!, q[6]! + o[1]!, q[7]! + o[2]!).map((v, k) => v + M[12 + k]!) as V3;
  const ax = kind === 'sphere' ? ([0, 0, 0] as V3) : dir(q[2]!, q[3]!, q[4]!);
  const l = Math.hypot(...ax) || 1;
  const d = ax.map((x) => x / l) as V3;
  const r1 = q[0]! * sc;
  const r2 = q[1]! * sc;
  const tan = Math.tan(q[1]!);
  const cos = Math.cos(q[1]!);
  const hub = (p: V3): V3 => {
    if (kind === 'sphere') return c;
    const v = sub(p, c);
    const h = dot(v, d);
    if (kind !== 'torus') return along(c, d, h);
    const u = along(v, d, -h);
    return along(c, u, r1 / (Math.hypot(...u) || 1));
  };
  /** hub에서 잰 곡면의 반지름(원뿔은 점 높이의 것) */
  const rad = (p: V3): number => (kind === 'cone' ? r1 + dot(sub(p, c), d) * tan : kind === 'torus' ? r2 : r1);
  const fit: Fit = {
    torus: kind === 'torus',
    gap: (p) => (rad(p) - Math.hypot(...sub(p, hub(p)))) * (kind === 'cone' ? cos : 1),
    hub,
    snap: (p) => {
      const h = hub(p);
      const v = sub(p, h);
      const n = Math.hypot(...v);
      return n > 0 ? along(h, v, rad(p) / n) : p;
    },
    r: r1,
    tube: r2,
    d,
    c,
  };
  fits.set(f, fit);
  return fit;
}

/** 삼각형 t가 든 면 번호(면 표가 없거나 열린 그물이면 −1) */
function faceAt(w: World, t: number): number {
  const F = w.closed ? w.mesh?.faces : undefined;
  if (!F) return -1;
  let lo = 0;
  let hi = F.kinds.length;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (F.triStart[m]! <= t) lo = m;
    else hi = m;
  }
  return lo < F.kinds.length ? lo : -1;
}

/** 삼각형 t가 든 면의 해석 곡면(없으면 null) */
function fitAt(w: World, t: number): Fit | null {
  const f = faceAt(w, t);
  return f < 0 ? null : fitOf(w, f);
}

/** 그물에서 나눈 삼각형이 빈 쪽으로 나올 수 있는 해석 곡면들(면 표가 있는 닫힌 그물마다 한 번 — 오목한 원기둥·원뿔·구, 원환) */
function hollows(w: World): Hollow[] {
  if (w.hollow) return w.hollow;
  const out: Hollow[] = (w.hollow = []);
  const F = w.closed ? w.mesh?.faces : undefined;
  if (!F) return out;
  const pl = triPlanes(w);
  const sg = outward(w);
  for (let f = 0; f < F.kinds.length; f++) {
    const fit = fitOf(w, f);
    if (!fit) continue;
    const gap = fit.gap;
    const from = F.triStart[f]!;
    const to = Math.min(F.triStart[f + 1]!, w.tris);
    let side = 0;
    let sag = 0;
    let low = 0;
    /** 축에서 가장 먼 꼭짓점 거리(구는 중심에서) */
    let far = 0;
    /** 벽이 놓인 쪽(넓이로 고른 평균)과 그 무게의 합 */
    let way: V3 = [0, 0, 0];
    let heft = 0;
    /** 축에서 점 p까지(구는 중심에서) */
    const rim = (p: V3): V3 => {
      const m = sub(p, fit.c);
      return along(m, fit.d, -dot(m, fit.d));
    };
    for (let t = from; t < to; t++) {
      const v = [vtx(w, t, 0), vtx(w, t, 1), vtx(w, t, 2)];
      for (const p of v) far = Math.max(far, Math.hypot(...rim(p)));
      const mid = (i: number, j: number): V3 => [0, 1, 2].map((k) => (v[i]![k]! + v[j]![k]!) / 2) as V3;
      const g: V3 = [0, 1, 2].map((k) => (v[0]![k]! + v[1]![k]! + v[2]![k]!) / 3) as V3;
      const g0 = gap(g);
      const at = [g0, gap(mid(0, 1)), gap(mid(1, 2)), gap(mid(2, 0))];
      // 547차: 축·중심에 가장 가까운 점도(가운데 점들만 보면 구의 현이 조금 얕게 나온다)
      sag = Math.max(sag, gap(nearest(v, fit.hub(g))), ...at);
      low = Math.min(low, ...at);
      const l = pl[t * 5 + 3]!;
      const m = rim(g);
      way = along(way, m, l);
      heft += Math.hypot(...m) * l;
      // 바깥 법선으로 조금 나가면 빈 쪽 거리가 느는지(오목) 주는지(볼록)
      const n = (sg * Math.abs(fit.r) * 1e-3) / (l || 1);
      side += (gap([g[0] + pl[t * 5]! * n, g[1] + pl[t * 5 + 1]! * n, g[2] + pl[t * 5 + 2]! * n]) - g0) * l;
    }
    const convex = !(side > 0);
    if (convex && !fit.torus) continue;
    // 면 방향에 맞춘 상자: 벽 쪽 평균 방향 · 축(구는 그에 수직인 아무 방향) · 나머지 하나. 한 바퀴 면은 평균이 0이라 축에 수직인 아무 방향으로 —
    // 548차: 전에는 반올림 찌꺼기(1e-13쯤)를 방향으로 삼아, 기울여 놓은 자리에서는 축과 비스듬한 상자가 되어 꼭 맞은 구멍과 핀을 간섭이라 했다
    const e: V3 = Math.hypot(...way) > 1e-6 * heft ? way : fit.d.some((x) => x) ? cross(fit.d, Math.abs(fit.d[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]) : [1, 0, 0];
    const u = unit(e);
    const z = fit.d.some((x) => x) ? fit.d : unit(cross(u, Math.abs(u[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]));
    const span = [z, u, cross(z, u)].map((n): [V3, number, number] => [n, Infinity, -Infinity]);
    for (let t = from; t < to; t++)
      for (let c = 0; c < 3; c++)
        for (const x of span) {
          const v = dot(x[0], vtx(w, t, c));
          x[1] = Math.min(x[1], v);
          x[2] = Math.max(x[2], v);
        }
    // 벽이 상자 끝에 닿는 쪽(나눈 꼭짓점이 현 깊이쯤 안 — 원뿔은 반지름 방향으로 더 깊다)은 끝을 두지 않는다: 벽 너머까지 이어지는 삼각형은 벽을 뚫은 것이라 거기서 자르면 놓친다.
    // 끝을 두는 것은 면이 끊긴 쪽(원기둥·원뿔의 축 방향 끝, 한 바퀴가 아닌 벽의 트인 쪽)뿐이다
    const deep = convex ? Math.max(0, -low) : sag;
    span.forEach((x, k) => {
      const round = k || !fit.d.some((y) => y) ? far : fit.torus ? fit.tube : 0;
      const c = dot(x[0], fit.c);
      if (!round) return;
      if (x[1] - 3 * deep <= c - round) x[1] = -Infinity;
      if (x[2] + 3 * deep >= c + round) x[2] = Infinity;
    });
    out.push({ fit, gap: convex ? (p) => -gap(p) : gap, ...(convex ? { convex } : {}), sag: deep, from, to, span });
  }
  return out;
}

/** 점 p가 h의 면이 실제로 있는 자리(여유 m) 안인지 */
const inSpan = (h: Hollow, p: V3, m: number): boolean => h.span.every(([n, a, b]) => dot(n, p) >= a - m && dot(n, p) <= b + m);

/** 점 p가 h의 벽을 나눈 삼각형이 빈 쪽으로 나올 수 있는 얇은 자리(벽에서 현 깊이 안)에 있거나 재료 쪽인지 */
const nearWall = (h: Hollow, p: V3, eps: number): boolean => inSpan(h, p, h.sag + eps) && h.gap(p) <= h.sag + eps;

/**
 * 546차: o의 삼각형 t와 w의 삼각형 own이 만난 자리 at이 곡면을 나눈 현 때문에 생긴 것인지 — at이 모두 w의 오목한 해석 곡면을 나눈 삼각형이
 * 빈 쪽으로 나온 얇은 자리 안이고, t가 그 면이 있는 자리에서 모두 곡면의 빈 쪽에 있으면(실제 벽에는 닿기만 하거나 떨어졌으면) 참.
 * own은 그 곡면의 삼각형이거나, 구멍 입구 면처럼 곡면 바깥쪽에 붙어 현만큼만 빈 쪽으로 나온 것이어야 한다 — 막힌 구멍의 바닥·단은 빈 쪽을 가로막는
 * 실제 면이라, 지름이 같은 핀이 뚫으면 만난 자리가 모두 벽 바로 옆이어도 간섭이다.
 * 547차: t는 그 면이 있는 자리(span)로 잘라 본다 — 전에는 통째로 보아, 장원 홈에 든 키의 윗면(다른 쪽 끝이 이쪽 끝 원기둥 밖)·필렛에 맞춘 블록의 옆면·
 * 카운터싱크에 든 나사 머리(몸 구멍의 원기둥 밖)가 꼭 맞아도 간섭이라 했다. t도 곡면을 나눈 것이면 잘린 점을 그 곡면 위로 옮겨(snap) 실제 곡면끼리 본다
 * (고리의 안쪽처럼 말안장 꼴인 면은 나눈 삼각형이 제 곡면 바깥으로도 나온다).
 * 원기둥·원뿔·구의 빈 쪽은 볼록해 잘린 꼭짓점(원환 홈이면 변 가운데도)으로 충분하고, 볼록한 원환은 만난 자리의 관 중심에 가장 가까운 t의 점으로 본다
 */
function inFacetGap(w: World, own: number, o: World, t: number, at: readonly V3[], eps: number): boolean {
  const tri = [vtx(o, t, 0), vtx(o, t, 1), vtx(o, t, 2)];
  const mine = [vtx(w, own, 0), vtx(w, own, 1), vtx(w, own, 2)];
  const fit = fitAt(o, t);
  // 자른 자리·옮긴 자리의 반올림 몫
  const tol = 3 * eps;
  return hollows(w).some((h) => {
    if (!(own >= h.from && own < h.to) && (h.convex || !at.every((p) => nearWall(h, p, eps) && h.gap(nearest(mine, h.fit.hub(p))) <= h.sag + eps))) return false;
    if (h.convex) return at.every((p) => h.gap(nearest(tri, h.fit.hub(p))) >= -eps);
    let part: V3[] = tri;
    for (const [n, a, b] of h.span) {
      // 끝에 닿기만 한 몫은 뺀다(끝 밖에서 벽보다 넓어지는 모양이 꼭 맞을 수 있다). 끝 면에 놓인 삼각형(면 높이가 같은 핀)은 닿은 채로
      const to = (m: number): V3[] => cut(cut(part, (p) => dot(n, p) - a - m), (p) => b - m - dot(n, p));
      const inner = to(eps);
      part = inner.length ? inner : to(-eps);
    }
    if (h.fit.torus) part = part.flatMap((p, i) => [p, along(p, sub(part[(i + 1) % part.length]!, p), 0.5)]);
    return (
      part.length > 0 &&
      part.every((p) => {
        const q = fit ? fit.snap(p) : p;
        return h.gap(inSpan(h, q, tol) ? q : p) >= -tol;
      })
    );
  });
}

/** 두 삼각형이 만난 자리가 어느 쪽이든 곡면을 나눈 현 때문에 생긴 것인지(inFacetGap) */
function onlyFacets(A: World, s: number, B: World, t: number, at: readonly V3[], eps: number): boolean {
  return inFacetGap(B, t, A, s, at, eps) || inFacetGap(A, s, B, t, at, eps);
}

/** 면의 식을 모르는(평면도 해석 곡면도 아닌 — 회전 · 돌출 · B-스플라인 · 띄운 곡면) 면 하나 */
interface FreeFace {
  /** 삼각형 번호 범위 */
  from: number;
  to: number;
  /** 나눈 삼각형이 곡면에서 떨어진 깊이(현)의 어림 — 넉넉한 쪽 */
  sag: number;
}

/**
 * 면의 식을 모르는 면들(면 번호 → 삼각형 범위와 현 깊이). 549차: 현 깊이를 이웃한 두 삼각형이 꺾인 각에서 어림한다 — 폭 h인 띠가 각 θ씩 꺾이면 현은 hθ/8이고,
 * 폭이 고르지 않거나(많아야 hθ/4) 두 쪽으로 휜 면까지 넉넉하게 hθ/2로 잡는다. 45°보다 크게 꺾인 변은 나눈 것이 아니라 모서리(한 면으로 적은 삼각형 상자)라 뺀다.
 * 전에는 삼각형 가장 긴 변의 1/10이라 깊은 구멍(길이 90)의 바닥을 6 mm 뚫어도 벽 옆이라며 세지 않았다
 */
function freeForm(w: World): Map<number, FreeFace> {
  if (w.free) return w.free;
  const out = (w.free = new Map<number, FreeFace>());
  const F = w.mesh!.faces!;
  const pl = triPlanes(w);
  for (let f = 0; f < F.kinds.length; f++) {
    if (F.names[F.kinds[f]!] === 'plane' || fitOf(w, f)) continue;
    const from = F.triStart[f]!;
    const to = Math.min(F.triStart[f + 1]!, w.tris);
    let sag = 0;
    /** 변(꼭짓점 자리 짝) → 그 변을 먼저 쓴 삼각형 */
    const at = new Map<number, number>();
    for (let t = from; t < to; t++)
      for (let c = 0; c < 3; c++) {
        const i = vat(w, t, c);
        const j = vat(w, t, (c + 1) % 3);
        const k = Math.min(i, j) * w.p.length + Math.max(i, j);
        const u = at.get(k);
        if (u === undefined) {
          at.set(k, t);
          continue;
        }
        const n = [t, u].map((x): V3 => [pl[x * 5]!, pl[x * 5 + 1]!, pl[x * 5 + 2]!]) as [V3, V3];
        const l = Math.hypot(...sub(vtx(w, t, c), vtx(w, t, (c + 1) % 3)));
        const bend = Math.atan2(Math.hypot(...cross(n[0], n[1])), dot(n[0], n[1]));
        if (l > 0 && bend <= Math.PI / 4) sag = Math.max(sag, (bend * Math.max(pl[t * 5 + 3]!, pl[u * 5 + 3]!)) / (2 * l));
      }
    out.set(f, { from, to, sag });
  }
  return out;
}

/** 식을 모르는 면들의 가장 깊은 현(없으면 0) */
const reachOf = (w: World): number => {
  if (w.reach !== undefined) return w.reach;
  let m = 0;
  for (const f of freeForm(w).values()) m = Math.max(m, f.sag);
  return (w.reach = m);
};

/**
 * 549차: 엇갈린(onlyFacets가 아닌) 두 삼각형이 식을 모르는 면을 나눈 현 안에서만 엇갈렸는지 — 만난 자리 at마다 곁(현 깊이 안)에 그런 면의 삼각형이 있고,
 * 상대 삼각형이 그 평면 너머(재료 쪽)로 현 깊이보다 깊이 들지 않았으면 참. own은 그 면의 것이거나 구멍 입구 면처럼 벽의 재료 쪽에 붙은 것이어야 한다(막힌 구멍의 바닥은 빈 쪽에
 * 있다). 꼭 맞은 끼움이 이 꼴이지만 그만큼 얕은 진짜 간섭도 같은 꼴이라, 쌍을 거르지 않고 알리기만 한다
 */
function inChord(A: World, s: number, B: World, t: number, at: readonly V3[], eps: number, grids: Map<World, RayGrid>): boolean {
  const over = (w: World, own: number, o: World, x: number): boolean => {
    const free = w.mesh?.faces ? freeForm(w) : null;
    if (!free?.size) return false;
    const pl = triPlanes(w);
    const mine = [0, 1, 2].map((c) => vtx(w, own, c));
    const g = [0, 1, 2].map((k) => (mine[0]![k]! + mine[1]![k]! + mine[2]![k]!) / 3) as V3;
    const tol = 3 * eps;
    const reach = reachOf(w) + tol;
    return at.every((p) =>
      gridTris(w, gridOf(w, grids), p, reach).some((q) => {
        const m = free.get(faceAt(w, q))?.sag;
        if (m === undefined || !triNear(w, q, p, m + tol)) return false;
        /** q의 평면에서 재료 쪽으로 든 깊이 */
        const depth = (v: V3): number => (outward(w) * (pl[q * 5 + 4]! - pl[q * 5]! * v[0] - pl[q * 5 + 1]! * v[1] - pl[q * 5 + 2]! * v[2])) / (pl[q * 5 + 3]! || 1);
        return (faceAt(w, own) === faceAt(w, q) || depth(g) >= -m) && [0, 1, 2].every((c) => depth(vtx(o, x, c)) <= m + tol);
      }),
    );
  };
  return over(A, s, B, t) || over(B, t, A, s);
}

/** w의 삼각형 t가 점 p에서 d 안인지(범위 상자로 먼저 거른다) */
function triNear(w: World, t: number, p: V3, d: number): boolean {
  const box = triBoxes(w);
  return p.every((x, k) => x > box[t * 6 + k]! - d && x < box[t * 6 + 3 + k]! + d) && Math.hypot(...sub(nearest([vtx(w, t, 0), vtx(w, t, 1), vtx(w, t, 2)], p), p)) < d;
}

/** 칸 열쇠(32비트 정수 — 쌍마다 칸 격자를 Map에 담던 때의 열쇠) */
const cellKey = (x: number, y: number, z: number): number => (x * 73856093) ^ (y * 19349663) ^ (z * 83492791);

/** 64³ 칸 안에서 열쇠가 앞 칸과 같은 칸들: [앞 칸 x, y, z, 뒤 칸 x, y, z](처음 쓸 때 구한다 — 16쌍, 가장 작은 것도 57칸부터) */
let keyTwins: number[][] | null = null;

/**
 * 한 변 cells칸 격자에서 칸 번호 → 목록 번호. 쌍마다 칸 격자를 열쇠(cellKey)로 Map에 담던 때 열쇠가 같은 두 칸은 한 목록을 함께 써서
 * 시험 차례(강조 삼각형 한도에서 남는 삼각형)가 그 목록을 따랐다 — 그 차례를 지키려고 뒤 칸을 앞 칸 목록으로 보낸다. 그런 칸이 없으면 null
 */
function cellAlias(cells: number): Int32Array | null {
  if (!keyTwins) {
    keyTwins = [];
    const first = new Map<number, number>();
    for (let x = 0; x < 64; x++)
      for (let y = 0; y < 64; y++)
        for (let z = 0; z < 64; z++) {
          const k = cellKey(x, y, z);
          const f = first.get(k);
          if (f === undefined) first.set(k, (x * 64 + y) * 64 + z);
          else keyTwins.push([Math.floor(f / 4096), Math.floor(f / 64) % 64, f % 64, x, y, z]);
        }
  }
  const twins = keyTwins.filter((t) => Math.max(...t) < cells);
  if (!twins.length) return null;
  const alias = new Int32Array(cells * cells * cells);
  for (let c = 0; c < alias.length; c++) alias[c] = c;
  for (const [x0, y0, z0, x1, y1, z1] of twins) alias[(x1! * cells + y1!) * cells + z1!] = alias[(x0! * cells + y0!) * cells + z0!]!;
  return alias;
}

/** 548차: 진짜 교차를 찾은 쌍에서 현 때문에 생긴 교차도 섞였는지 더 보는 교차 수(쌍마다 — 교차가 많은 쌍이 느려지지 않게) */
const CHORD_TRIES = 64;

/** 간섭 검사. eps는 길이 허용 오차(기본: 장면 크기 × 1e-6), limit는 쌍마다 강조할 삼각형 수 한도 */
export function findInterference(
  meshes: readonly InterferenceMesh[],
  opts: { eps?: number; limit?: number; maxPairs?: number; onProgress?: (done: number, total: number) => void } = {},
): InterferenceResult {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const W = meshes.map(toWorld).filter((w) => w.tris > 0);
  let glo: V3 = [Infinity, Infinity, Infinity];
  let ghi: V3 = [-Infinity, -Infinity, -Infinity];
  for (const w of W)
    for (let k = 0; k < 3; k++) {
      glo[k] = Math.min(glo[k]!, w.lo[k]!);
      ghi[k] = Math.max(ghi[k]!, w.hi[k]!);
    }
  const size = Number.isFinite(glo[0]) ? Math.hypot(ghi[0] - glo[0], ghi[1] - glo[1], ghi[2] - glo[2]) : 1;
  const eps = opts.eps ?? Math.max(size * 1e-6, 1e-12);
  const limit = opts.limit ?? 2000;
  // 상자 겹침 쌍(x로 쓸기)
  const order = W.map((_, i) => i).sort((i, j) => W[i]!.lo[0] - W[j]!.lo[0]);
  const cand: [number, number][] = [];
  for (let s = 0; s < order.length; s++) {
    const A = W[order[s]!]!;
    for (let t = s + 1; t < order.length; t++) {
      const B = W[order[t]!]!;
      if (B.lo[0] > A.hi[0] - eps) break;
      if (B.lo[1] > A.hi[1] - eps || B.hi[1] < A.lo[1] + eps || B.lo[2] > A.hi[2] - eps || B.hi[2] < A.lo[2] + eps) continue;
      cand.push([order[s]!, order[t]!]);
      if (opts.maxPairs && cand.length >= opts.maxPairs) break;
    }
  }
  const pairs: InterferencePair[] = [];
  // 바깥 입체마다 한 번 만드는 광선 격자(안에 듦 판정)
  const grids = new Map<World, RayGrid>();
  cand.forEach(([ia, ib], ci) => {
    opts.onProgress?.(ci, cand.length);
    const A = W[ia]!;
    const B = W[ib]!;
    // 겉면이 만나지 않았을 때: 한쪽이 다른 쪽 안에 통째로 들었는지(상자가 든 쪽만, 둘 다 닫힌 입체)
    const contained = (): boolean => {
      const inBoxOf = (P: World, Q: World) => [0, 1, 2].every((k) => P.lo[k]! >= Q.lo[k]! - eps && P.hi[k]! <= Q.hi[k]! + eps);
      const [inner, outer] = inBoxOf(A, B) ? [A, B] : inBoxOf(B, A) ? [B, A] : [null, null];
      const is = !!inner && !!outer && inner.closed && outer.closed && solidInside(inner, outer, size, grids);
      if (is) pairs.push({ a: inner!.id, b: outer!.id, count: 0, trisA: [], trisB: [], inside: true });
      return is;
    };
    // 겹친 상자
    const lo: V3 = [Math.max(A.lo[0], B.lo[0]) - eps, Math.max(A.lo[1], B.lo[1]) - eps, Math.max(A.lo[2], B.lo[2]) - eps];
    const hi: V3 = [Math.min(A.hi[0], B.hi[0]) + eps, Math.min(A.hi[1], B.hi[1]) + eps, Math.min(A.hi[2], B.hi[2]) + eps];
    const ta = trisInBox(A, lo, hi);
    const tb = trisInBox(B, lo, hi);
    // 겹친 상자에 한쪽 삼각형이 없으면(깊이 든 작은 부품 둘레에 바깥 벽이 없음) 교차는 없다
    if (!ta.length || !tb.length) {
      contained();
      return;
    }
    // 격자: 겹친 상자를 칸 수 ≈ 삼각형 수로 나눈다
    const ext = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]];
    const cells = Math.max(1, Math.min(64, Math.round(Math.cbrt(ta.length + tb.length))));
    const cs = ext.map((e) => Math.max(e / cells, 1e-12));
    // 칸마다 A 삼각형 목록(CSR — start[칸]부터 start[칸 + 1] 앞까지, 넣은 차례). 열쇠가 같은 칸 짝은 한 목록(cellAlias)
    const N = cells * cells * cells;
    const alias = cellAlias(cells);
    const at = (x: number, y: number, z: number): number => {
      const c = (x * cells + y) * cells + z;
      return alias ? alias[c]! : c;
    };
    const start = new Uint32Array(N + 1);
    const boxA = triBoxes(A);
    const boxB = triBoxes(B);
    // 삼각형 t(범위 상자 bx)가 걸친 칸 범위
    const r = [0, 0, 0, 0, 0, 0];
    const bounds = (bx: Float64Array, t: number) => {
      for (let k = 0; k < 3; k++) {
        r[k * 2] = Math.max(0, Math.floor((bx[t * 6 + k]! - lo[k]!) / cs[k]!));
        r[k * 2 + 1] = Math.min(cells - 1, Math.floor((bx[t * 6 + 3 + k]! - lo[k]!) / cs[k]!));
      }
    };
    for (const t of ta) {
      bounds(boxA, t);
      for (let x = r[0]!; x <= r[1]!; x++) for (let y = r[2]!; y <= r[3]!; y++) for (let z = r[4]!; z <= r[5]!; z++) start[at(x, y, z) + 1]!++;
    }
    for (let c = 0; c < N; c++) start[c + 1]! += start[c]!;
    const fill = start.slice(0, N);
    const list = new Uint32Array(start[N]!);
    for (const t of ta) {
      bounds(boxA, t);
      for (let x = r[0]!; x <= r[1]!; x++) for (let y = r[2]!; y <= r[3]!; y++) for (let z = r[4]!; z <= r[5]!; z++) list[fill[at(x, y, z)]!++] = t;
    }
    const hitA = new Set<number>();
    const hitB = new Set<number>();
    let count = 0;
    // 546차: 둘 다 닫힌 입체일 때 — real은 현 때문이 아닌 교차를 만났는지(만나면 더 가르지 않는다), flat은 같은 평면에서 같은 쪽으로 겹친 삼각형 쌍
    const solid = A.closed && B.closed;
    // 549차: deep은 그 가운데 식을 모르는 면의 현보다 깊이 엇갈린 것을 만났는지(inChord)
    let real = !solid;
    let deep = real;
    let flat = 0;
    // 548차: 면끼리 맞닿은 자리가 있는지, 현 때문에 생긴 교차가 섞였는지(진짜를 찾은 뒤에는 CHORD_TRIES번까지만 더 본다)
    let touch = false;
    let chord = false;
    let tries = solid ? CHORD_TRIES : 0;
    const flatA = new Set<number>();
    const flatB = new Set<number>();
    const seen = (A.mark ??= new Uint32Array(A.tris));
    for (const t of tb) {
      bounds(boxB, t);
      const stamp = ++markStamp;
      for (let x = r[0]!; x <= r[1]!; x++)
        for (let y = r[2]!; y <= r[3]!; y++)
          for (let z = r[4]!; z <= r[5]!; z++) {
            const c = at(x, y, z);
            for (let k = start[c]!; k < start[c + 1]!; k++) {
              const s = list[k]!;
              if (seen[s] === stamp) continue;
              seen[s] = stamp;
              if (crossAt(A, s, B, t, eps)) {
                count++;
                if (hitA.size < limit) hitA.add(s);
                if (hitB.size < limit) hitB.add(t);
                if (!deep || (!chord && tries-- > 0)) {
                  const p = crossPoints(A, s, B, t);
                  if (onlyFacets(A, s, B, t, p, eps)) chord = true;
                  else {
                    real = true;
                    if (inChord(A, s, B, t, p, eps, grids)) chord = true;
                    else deep = true;
                  }
                }
              } else if (!real) {
                const side = coplanar(A, s, B, t, eps);
                touch ||= side < 0;
                const p = side > 0 ? coplanarOverlap(A, s, B, t, eps) : null;
                if (!p || onlyFacets(A, s, B, t, p, eps)) continue;
                flat++;
                if (flatA.size < limit) flatA.add(s);
                if (flatB.size < limit) flatB.add(t);
              }
            }
          }
    }
    // 549차: 엇갈린 곳이 모두 식을 모르는 면의 현 안이고, 살 속에 든 꼭짓점도 없는 쌍(벽 옆이 꼭 겹친 채 바닥을 뚫은 토막은 벽에서만 엇갈린다)
    const snug = real && !deep && !buried(A, ta, B, eps, grids).length && !buried(B, tb, A, eps, grids).length;
    const put = (n: number, a: Set<number>, b: Set<number>) => pairs.push({ a: A.id, b: B.id, count: n, trisA: [...a].sort((x, y) => x - y), trisB: [...b].sort((x, y) => x - y), ...(chord ? { faceted: true } : {}), ...(snug ? { snug: true } : {}) });
    if (count && real) put(count, hitA, hitB);
    else if (contained()) return;
    else if (flat) put(flat, flatA, flatB);
    else if (count || touch) {
      // 548차: 뚫은 자리가 없거나 모두 현 때문이지만 한쪽 꼭짓점이 상대 살 속에 든 쌍 — 그 꼭짓점이 달린 삼각형을 강조한다(상대 쪽에 없으면 그쪽은 만난 삼각형)
      const [inB, inA] = [buried(A, ta, B, eps, grids), buried(B, tb, A, eps, grids)];
      if (inB.length || inA.length) put(count || inB.length + inA.length, inB.length ? new Set(inB.slice(0, limit)) : hitA, inA.length ? new Set(inA.slice(0, limit)) : hitB);
    }
  });
  opts.onProgress?.(cand.length, cand.length);
  // 안에 든 쌍(3D에서 가려 보이지 않는다) 먼저, 그다음 교차 삼각형이 많은 차례
  pairs.sort((x, y) => Number(!!y.inside) - Number(!!x.inside) || y.count - x.count);
  return { pairs, tested: cand.length, ms: Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0) };
}

/** 닫힌 입체 하나의 +x 광선 판정 격자: (y, z) 칸마다 그 칸에 걸친 삼각형 번호(CSR — start[칸]부터 start[칸 + 1] 앞까지) */
interface RayGrid {
  n: number;
  c1: number;
  c2: number;
  start: Uint32Array;
  tris: Uint32Array;
}

function rayGrid(w: World): RayGrid {
  const n = Math.max(1, Math.min(256, Math.round(Math.sqrt(w.tris / 4))));
  const c1 = Math.max((w.hi[1] - w.lo[1]) / n, 1e-12);
  const c2 = Math.max((w.hi[2] - w.lo[2]) / n, 1e-12);
  const cell = (v: number, lo: number, c: number) => Math.max(0, Math.min(n - 1, Math.floor((v - lo) / c)));
  const range = (t: number): [number, number, number, number] => {
    const a = vtx(w, t, 0);
    const b = vtx(w, t, 1);
    const c = vtx(w, t, 2);
    return [cell(Math.min(a[1], b[1], c[1]), w.lo[1], c1), cell(Math.max(a[1], b[1], c[1]), w.lo[1], c1), cell(Math.min(a[2], b[2], c[2]), w.lo[2], c2), cell(Math.max(a[2], b[2], c[2]), w.lo[2], c2)];
  };
  const start = new Uint32Array(n * n + 1);
  for (let t = 0; t < w.tris; t++) {
    const [i0, i1, j0, j1] = range(t);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) start[i * n + j + 1]!++;
  }
  for (let k = 0; k < n * n; k++) start[k + 1]! += start[k]!;
  const fill = start.slice(0, n * n);
  const tris = new Uint32Array(start[n * n]!);
  for (let t = 0; t < w.tris; t++) {
    const [i0, i1, j0, j1] = range(t);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) tris[fill[i * n + j]!++] = t;
  }
  return { n, c1, c2, start, tris };
}

/** w의 광선 격자(바깥 입체마다 한 번 만든다) */
function gridOf(w: World, grids: Map<World, RayGrid>): RayGrid {
  let g = grids.get(w);
  if (!g) grids.set(w, (g = rayGrid(w)));
  return g;
}

/** 점 p에서 d 안에 있을 수 있는 삼각형 번호(p의 (y, z) 칸과 그 둘레 — 두 번 나올 수 있다) */
function gridTris(w: World, g: RayGrid, p: V3, d: number): number[] {
  const cell = (k: 1 | 2, v: number): number => Math.max(0, Math.min(g.n - 1, Math.floor((v - w.lo[k]) / (k === 1 ? g.c1 : g.c2))));
  const out: number[] = [];
  for (let i = cell(1, p[1] - d); i <= cell(1, p[1] + d); i++)
    for (let j = cell(2, p[2] - d); j <= cell(2, p[2] + d); j++) for (let k = g.start[i * g.n + j]!; k < g.start[i * g.n + j + 1]!; k++) out.push(g.tris[k]!);
  return out;
}

/** 점이 닫힌 그물 w 안인지: +x 쪽으로 쏜 광선이 지나는 삼각형 수가 홀수면 안 */
function pointInside(w: World, g: RayGrid, p: V3): boolean {
  if (p[0] > w.hi[0] || [1, 2].some((k) => p[k]! < w.lo[k]! || p[k]! > w.hi[k]!)) return false;
  const i = Math.max(0, Math.min(g.n - 1, Math.floor((p[1] - w.lo[1]) / g.c1)));
  const j = Math.max(0, Math.min(g.n - 1, Math.floor((p[2] - w.lo[2]) / g.c2)));
  let hits = 0;
  for (let k = g.start[i * g.n + j]!; k < g.start[i * g.n + j + 1]!; k++) {
    const t = g.tris[k]!;
    const a = vtx(w, t, 0);
    const b = vtx(w, t, 1);
    const c = vtx(w, t, 2);
    // (y, z) 평면에서 점이 삼각형 안인지(변 함수 부호가 모두 같음)와 그 자리의 x
    const e = (u: V3, v: V3) => (v[1] - u[1]) * (p[2] - u[2]) - (v[2] - u[2]) * (p[1] - u[1]);
    const d0 = e(b, c);
    const d1 = e(c, a);
    const d2 = e(a, b);
    const sum = d0 + d1 + d2;
    if (sum === 0 || !((d0 >= 0 && d1 >= 0 && d2 >= 0) || (d0 <= 0 && d1 <= 0 && d2 <= 0))) continue;
    if ((d0 * a[0] + d1 * b[0] + d2 * c[0]) / sum > p[0]) hits++;
  }
  return hits % 2 === 1;
}

/**
 * 닫힌 입체 inner가 닫힌 입체 outer 안에 통째로 들었는지(겉면이 서로 뚫지 않은 쌍에만 쓴다): inner의 넓은 삼각형 7개의 가운데를
 * 안쪽(바깥 법선 반대 — 부피 부호로 감기 방향을 본다)으로 조금 들인 점과 광선 홀짝, 과반이 안이면 참.
 * 점은 (y, z)로 아주 조금 비켜 놓아 광선이 outer의 모서리·꼭짓점을 바로 지나지 않게 한다
 */
function solidInside(inner: World, outer: World, sceneSize: number, grids: Map<World, RayGrid>): boolean {
  const g = gridOf(outer, grids);
  const K = 7;
  const best: { area: number; t: number }[] = [];
  let vol = 0;
  for (let t = 0; t < inner.tris; t++) {
    const a = vtx(inner, t, 0);
    const n = cross(sub(vtx(inner, t, 1), a), sub(vtx(inner, t, 2), a));
    vol += dot(a, n);
    const area = Math.hypot(...n);
    if (best.length < K || area > best[best.length - 1]!.area) {
      best.push({ area, t });
      best.sort((x, y) => y.area - x.area);
      if (best.length > K) best.pop();
    }
  }
  const diag = Math.hypot(inner.hi[0] - inner.lo[0], inner.hi[1] - inner.lo[1], inner.hi[2] - inner.lo[2]);
  const d = Math.min(1e-5 * sceneSize, 1e-3 * diag) * (vol < 0 ? -1 : 1);
  let inside = 0;
  for (const { area, t } of best) {
    if (!(area > 0)) continue;
    const a = vtx(inner, t, 0);
    const b = vtx(inner, t, 1);
    const c = vtx(inner, t, 2);
    const n = cross(sub(b, a), sub(c, a));
    const p: V3 = [0, 1, 2].map((k) => (a[k]! + b[k]! + c[k]!) / 3 - (n[k]! / area) * d) as V3;
    p[1] += Math.abs(d) * 0.3183;
    p[2] += Math.abs(d) * 0.2718;
    // 547차: 구멍에 꼭 맞게 든 핀은 점이 구멍 벽을 나눈 삼각형이 빈 쪽으로 나온 얇은 자리에 놓인다 — 실제로는 구멍 속이라 안에 든 것이 아니다
    if (pointInside(outer, g, p) && !hollows(outer).some((h) => h.gap(p) > 0 && h.gap(p) <= h.sag && inSpan(h, p, 0))) inside++;
  }
  return inside * 2 > Math.min(K, best.length);
}

/**
 * 548차: Q의 살 속에 허용 오차보다 깊이 든 꼭짓점이 달린 P의 삼각형들(tp 가운데). 겉면이 서로 뚫지 않거나 뚫은 자리가 모두 현 때문인(onlyFacets)
 * 맞닿은 쌍에만 쓴다 — 나눈 자리가 같은 축과 구멍(같은 방향으로 놓은 나사와 카운터보어 · 스냅링 턱)이나 모난 홈에 든 토막은 옆면끼리 꼭 겹쳐,
 * 더 들어간 턱 · 바닥이 상대 살 속에 통째로 들고 아무 면도 뚫지 않는다. 꼭짓점은 나누기 전 곡면 위의 점이라 현만큼 어긋나지 않는다:
 * 그 점이 Q 그물 안이고 Q의 겉면에서 떨어졌고, 구멍 벽 위도 벽과 현 사이의 틈도 아니면 실제로 살 속이다(식을 모르는 면은 어림한 현 깊이보다 가까우면 세지 않는다 — freeForm)
 */
function buried(P: World, tp: readonly number[], Q: World, eps: number, grids: Map<World, RayGrid>): number[] {
  if (!P.mesh?.faces || !Q.mesh?.faces) return [];
  const tol = 3 * eps;
  const reach = reachOf(Q) + tol;
  const deep = (p: V3): boolean => {
    if (!p.every((x, k) => x > Q.lo[k]! + tol && x < Q.hi[k]! - tol)) return false;
    const g = gridOf(Q, grids);
    // 겉면에서 tol 넘게 떨어진 점만 세므로, 광선이 모서리 · 꼭짓점을 바로 지나지 않게 그보다 훨씬 조금 비켜 쏘아도 답이 같다
    return (
      pointInside(Q, g, [p[0], p[1] + 0.03183 * tol, p[2] + 0.02718 * tol]) &&
      !gridTris(Q, g, p, tol).some((t) => triNear(Q, t, p, tol)) &&
      !hollows(Q).some((h) => h.gap(p) >= -tol && nearWall(h, p, tol)) &&
      !gridTris(Q, g, p, reach).some((t) => {
        const f = freeForm(Q).get(faceAt(Q, t));
        return !!f && triNear(Q, t, p, Math.min(f.sag, 0.1 * Math.max(...[0, 1, 2].map((k) => Math.hypot(...sub(vtx(Q, t, k), vtx(Q, t, (k + 1) % 3)))))) + tol);
      })
    );
  };
  const known = new Map<number, boolean>();
  return tp.filter((t) =>
    [0, 1, 2].some((c) => {
      const i = vat(P, t, c);
      let v = known.get(i);
      if (v === undefined) known.set(i, (v = deep(vtx(P, t, c))));
      return v;
    }),
  );
}

/** 삼각형 번호들 → 이어진 구간들(Viewer3d.highlightRanges) */
export function triRanges(tris: readonly number[]): { start: number; count: number }[] {
  const out: { start: number; count: number }[] = [];
  for (const t of tris) {
    const last = out[out.length - 1];
    if (last && last.start + last.count === t) last.count++;
    else out.push({ start: t, count: 1 });
  }
  return out;
}
