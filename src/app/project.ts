/**
 * 투영도(562차 — 순수, DOM 없음. 투영도 워커 조각): 부품들을 한 방향에서 평행하게 본 선을 실제 크기의 2D 토막으로 만든다(DXF로 쓰는 것은 projectdxf.ts · dxf.ts).
 *
 * - 선: B-rep 모서리를 식 그대로 투영한다(직선 → 직선, 원 · 타원 → 원 · 타원 · 직선, B-스플라인 → 조절점을 투영한 B-스플라인 — 평행 투영이라 정확하다). 여기에 둥근 면의 윤곽선(면의 법선이
 *   보는 방향에 직각인 자리)을 더한다: 원기둥 · 원뿔은 직선, 구는 원, 원환과 자유 곡면은 접선까지 맞춘 3차 스플라인이고 곡선에서 잰 차이를 돌려준다. 윤곽선이 어디서 시작해 어디서 끝나는지는
 *   그물에서, 끝점은 모서리 곡선 위에서 법선이 직각이 되는 자리에서 읽는다
 * - 보임 · 숨음: 투영한 선끼리 만나는 자리, 다른 선 위에 놓인 끝점, 다른 부품의 면을 뚫는 자리에서 나누고, 토막 안의 점에서 보는 사람 쪽으로 쏜 직선이 면과 만나는지로 정한다. 만나는 점은
 *   화면 삼각형이 아니라 면의 식에서 구하고 삼각형은 후보를 찾고 그 점이 면의 경계 안인지 볼 때만 쓴다(경계의 원호 곁은 모서리 식으로 다시 본다) — 처짐만큼의 여유를 둘 필요가 없어 둥근 면이 제 모서리를
 *   가리거나 얇게 숨은 선이 드러나지 않는다. 여유는 파일 좌표의 반올림(tol)뿐이다
 * - 겹쳐 놓이는 선은 하나만: 보이는 선 · 보이는 접선 모서리 · 숨은 선 차례
 * - 접선 모서리(양쪽 면이 매끈하게 이어지는 모서리)는 보이는 것만 따로 가르고, 한 원기둥을 나눠 적은 이음선처럼 양쪽이 같은 곡면이면 뺀다. 윤곽선과 겹치면 보통 선이다
 * - 후보는 2D 상자 나무로 거른다(점 하나에 상자 몇 개만 본다)
 * - 단면도(563차): 단면 평면을 정면으로 보고 그 앞을 잘라 낸다. 선은 평면에서 끊고, 평면보다 앞에 있는 면은 가리지 않으며, 평면 뒤의 점은 잘린 자리(sectioncut.ts의 윤곽 안)도 가린다.
 *   자른 윤곽은 모든 선보다 앞이라 겹친 선을 지운다
 * - 585차: 한 방향의 그림을 잇달아 셈할 수 있다(projector — 조립 차례의 쪽들). 자리가 그대로인 부품의 선 · 만나는 자리 · 보임과 숨음은 앞 그림의 것을 쓰고, 새로 놓이거나 옮긴 부품의 몫만 셈한다
 */
import { bsplineBreaks, bsplineEval, edgeCurve, ellipseEval, nearestOnBspline } from '../edgecurve';
import { shapeKind } from '../facekind';
import { hypot2, hypot3 } from '../math';
import type { FaceSurface } from './facesnap';
import { clipSpline, type Conic, extremes, flip, joinConics, type P2, sagitta, type Seg, segEnd, segStart } from './outline';
import { Points } from './points';
import type { CutBody, CutNames, CutPart } from './sectioncut';

type V3 = [number, number, number];
/** 도면층 차례: 보이는 선 · 보이는 접선 모서리 · 숨은 선(겹치면 앞의 것이 남는다) */
export const VISIBLE = 0;
export const TANGENT = 1;
export const HIDDEN = 2;
export type LineKind = typeof VISIBLE | typeof TANGENT | typeof HIDDEN;

/** 보는 틀(서로 직각인 단위 벡터): 오른쪽 X, 위 Y, 보는 사람 쪽 n */
export interface ViewFrame {
  X: V3;
  Y: V3;
  n: V3;
}
export interface Drawn {
  kind: LineKind;
  seg: Seg;
  /** 앞 단계까지 놓은 부품의 선(584차 — 조립 차례의 쪽. projectView의 still) */
  still?: true;
}
/** 맞춰 적은 곡선의 수와 가장 큰 차이 */
export interface Fits {
  n: number;
  sag: number;
}
export interface Projection {
  list: Drawn[];
  box: [number, number, number, number];
  /** 3차 스플라인으로 맞춘 윤곽선과 꺾은선으로 적은 곡선 */
  fair: Fits;
  bent: Fits;
  /** 단면도: 부품의 면 f에 그려진 선이 있는지(중심선 centers.ts가 잘리지도 보이지도 않는 구멍을 가른다) */
  seen?: (part: CutPart, f: number) => boolean;
  /** 물어본 점 묶음(looks)마다 가려지지 않은 점의 몫(564차: 투영도의 구멍 표가 보이는 구멍을 가른다) */
  bare?: number[];
}
/** 579차: 그림의 자리마다 맨 앞에 보이는 부품. 부품은 준 부품들 가운데 몇 번째인지로 적는다 */
export interface Front {
  /** 상자를 nx × ny 칸으로 나눠, 칸 가운데마다 맨 앞의 부품(없으면 -1)과 그 깊이. 화면 삼각형으로 어림한 것이라 쓸 자리는 sure로 다시 본다. 일의 양은 상자에 닿는 삼각형마다 지나는 칸. part를 주면 그 칸들(i0 · j0부터 i1 · j1 앞까지)만 — 답은 온 그림에서 떼어 낸 것과 같다(585차) */
  scan(box: readonly number[], nx: number, ny: number, part?: readonly number[]): { own: Int32Array; z: Float64Array };
  /** 그 자리에서 맨 앞에 보이는 것이 틀림없이 이 부품인지: 선의 보임 · 숨음과 같은 셈(면의 식)이다. 다른 부품이 바로 뒤에 붙어 가릴 수 없으면 거짓 */
  sure(x: number, y: number, part: number, z: number): boolean;
  /** 단면도: 부품이 잘린 자리의 가운데 점들과 거기서 윤곽까지의 거리(높이를 고르게 나눈 가로줄마다). 칸 사이로 빠지는 얇은 것을 찾는 길이다 */
  slice(part: number): { p: P2; clear: number }[];
  /** 부품이 차지하는 상자(단면도는 잘려 나간 것까지) */
  reach(part: number): [number, number, number, number] | null;
  /** 세계의 두 점을 잇는 곧은 선에서 부품에 가리지 않은 토막들(580차 — 분해도의 따라간 선). 그려진 보이는 선 위에 놓인 데도 뺀다 */
  open(from: readonly number[], to: readonly number[]): [P2, P2][];
}

const TURN = 2 * Math.PI;
const STEP = Math.PI / 12;
/** 파일 좌표의 반올림으로 볼 거리(mm) */
const ROUNDING = 2e-3;
/** 맞춘 윤곽선의 허용 차이(mm) */
const FIT = 1e-3;
/** 매끈하게 이어진 것으로 볼 두 면의 각(라디안) */
const SMOOTH = 0.01;
/** 잘린 자리를 훑는 가로줄의 수(Front.slice) */
const ROWS = 24;
/** 휜 토막의 처짐은 현의 이만큼보다 작다(20°로 나눈 원호는 0.044, 60°까지) */
const BOW = 0.15;
/** 식의 법선이 늘 바깥인 둥근 면 */
const ROUND = new Set(['cylinder', 'cone', 'sphere', 'torus']);

const dot = (a: readonly number[], b: readonly number[]): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const cross = (a: readonly number[], b: readonly number[]): V3 => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
const sub = (a: readonly number[], b: readonly number[]): V3 => [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!];
const along = (a: readonly number[], d: readonly number[], t: number): V3 => [a[0]! + d[0]! * t, a[1]! + d[1]! * t, a[2]! + d[2]! * t];
const len = (a: readonly number[]): number => hypot3(a[0]!, a[1]!, a[2]!);
const unit = (a: readonly number[]): V3 => {
  const l = len(a) || 1;
  return [a[0]! / l, a[1]! / l, a[2]! / l];
};
const lerp = (a: readonly number[], b: readonly number[], t: number): V3 => [a[0]! + (b[0]! - a[0]!) * t, a[1]! + (b[1]! - a[1]!) * t, a[2]! + (b[2]! - a[2]!) * t];
const near0 = (t: number): number => t - TURN * Math.round(t / TURN);
const d2 = (a: readonly number[], b: readonly number[]): number => hypot2(a[0]! - b[0]!, a[1]! - b[1]!);
/** ts 차례로 볼 때 f의 부호가 바뀌는 자리들(0인 표본은 건너뛴다 — 대칭인 곡선은 되돌아가는 자리가 표본에 꼭 놓인다) */
function turns(f: (t: number) => number, ts: readonly number[], rounds = 52): number[] {
  const out: number[] = [];
  let [was, at] = [0, 0];
  for (const t of ts) {
    const v = f(t);
    if (v === 0) continue;
    if (was * v < 0) out.push(root(f, at, t, rounds));
    [was, at] = [v, t];
  }
  return out;
}
/** 곡면의 점 · ∂u · ∂v를 out[0…8]에 */
type Into = (u: number, v: number, out: Float64Array) => void;
/** within의 답: 매개변수와, 그 자리에서 잰 곡면(LAST[0] · LAST[1]에서 쟀다) */
const FOOT = new Float64Array(2);
const LAST = new Float64Array(2);
const NET = new Float64Array(9);
/**
 * 토막 안에서 점 p에 가장 가까운 곡면의 매개변수를 FOOT에(가우스 · 뉴턴법, u · v에서 시작). 멎었고 시작한 자리보다 멀지 않으면 참.
 * 581차: 굽은 면이 많은 그림에서 셈의 절반이 여기라 배열을 만들지 않는다
 */
function within(into: Into, p: V3, u0: number, v0: number, cell: Cell, rounds: number): boolean {
  const [a0, a1] = cell[0];
  const [b0, b1] = cell[1];
  let u = Math.min(a1, Math.max(a0, u0));
  let v = Math.min(b1, Math.max(b0, v0));
  const near = 1e-12 * (1 + len(p));
  let from = Infinity;
  let done = false;
  for (let i = 0; i < rounds; i++) {
    into(u, v, NET);
    LAST[0] = u;
    LAST[1] = v;
    const rx = p[0] - NET[0]!;
    const ry = p[1] - NET[1]!;
    const rz = p[2] - NET[2]!;
    if (!i) from = hypot3(rx, ry, rz);
    const ux = NET[3]!;
    const uy = NET[4]!;
    const uz = NET[5]!;
    const vx = NET[6]!;
    const vy = NET[7]!;
    const vz = NET[8]!;
    const a = ux * ux + uy * uy + uz * uz;
    const b = ux * vx + uy * vy + uz * vz;
    const c = vx * vx + vy * vy + vz * vz;
    const f = ux * rx + uy * ry + uz * rz;
    const g = vx * rx + vy * ry + vz * rz;
    const det = a * c - b * b;
    if (!(det > 1e-14 * a * c)) break;
    let nu = Math.min(a1, Math.max(a0, u + (f * c - g * b) / det));
    let nv = Math.min(b1, Math.max(b0, v + (g * a - f * b) / det));
    // 한쪽이 끝에 걸리면 그 끝을 따라 다른 쪽만 푼다
    if (nu === a0 || nu === a1) nv = Math.min(b1, Math.max(b0, v + (g - b * (nu - u)) / c));
    else if (nv === b0 || nv === b1) nu = Math.min(a1, Math.max(a0, u + (f - b * (nv - v)) / a));
    const go = Math.abs(nu - u) * Math.sqrt(a) + Math.abs(nv - v) * Math.sqrt(c);
    u = nu;
    v = nv;
    if (go <= near) {
      done = hypot3(rx, ry, rz) <= from;
      break;
    }
  }
  FOOT[0] = u;
  FOOT[1] = v;
  return done;
}
/** 한 번 셈한 것을 적어 두는 f(맞춘 곡선은 나눈 토막의 끝을 양쪽에서 거듭 묻는다 — 581차) */
function once<T>(f: (u: number) => T): (u: number) => T {
  const known = new Map<number, T>();
  return (u) => {
    let v = known.get(u);
    if (v === undefined) known.set(u, (v = f(u)));
    return v;
  };
}
/** [lo, hi]에서 f의 부호가 바뀌는 자리 */
function root(f: (t: number) => number, lo: number, hi: number, rounds = 52): number {
  const up = f(hi) > 0;
  for (let i = 0; i < rounds; i++) {
    const m = (lo + hi) / 2;
    if (f(m) > 0 === up) hi = m;
    else lo = m;
  }
  return (lo + hi) / 2;
}

/** 상자가 이보다 많으면 크기대로 나무를 가른다. 가르는 크기의 갈래 수(네 배씩) */
const MANY = 1024;
const SIZES = 12;
/**
 * 2D 상자 나무(가운데 값에서 두 갈래로): 상자마다 x0 · y0 · x1 · y1과 보는 사람에 가장 가까운 깊이.
 * 578차: 많으면 크기가 비슷한 것끼리 나무를 따로 둔다. 구멍이 많은 면에는 판을 가로지르는 긴 삼각형이 수백 개 있는데, 잔 것과 한 나무에 섞이면 가지마다 넓어져 점 하나가 보는 가지가 구멍 수의 제곱근으로 는다
 * (구멍 625개에서 1,005, 6,400개에서 3,142 — 가르면 둘 다 220 안쪽)
 */
export class Boxes {
  /** 나무마다의 뿌리(0번부터) */
  private readonly roots: number;
  private readonly order: Uint32Array;
  private readonly at: Float32Array;
  private readonly kid: Int32Array;
  private readonly stack = new Int32Array(160);
  constructor(private readonly box: Float32Array) {
    const n = box.length / 5;
    const order = (this.order = new Uint32Array(n));
    this.at = new Float32Array(Math.max(1, n) * 5);
    this.kid = new Int32Array(Math.max(1, n) * 2);
    const todo: [node: number, lo: number, hi: number][] = [];
    if (n > MANY) {
      const span = (i: number): number => Math.max(box[i * 5 + 2]! - box[i * 5]!, box[i * 5 + 3]! - box[i * 5 + 1]!);
      let most = 0;
      for (let i = 0; i < n; i++) most = Math.max(most, span(i));
      const size = Uint8Array.from({ length: n }, (_, i) => Math.min(SIZES - 1, Math.floor(Math.log2(most / span(i)) / 2) || 0));
      const from = new Uint32Array(SIZES + 1);
      for (const k of size) from[k + 1]!++;
      for (let k = 0; k < SIZES; k++) {
        from[k + 1]! += from[k]!;
        if (from[k + 1]! > from[k]!) todo.push([todo.length, from[k]!, from[k + 1]!]);
      }
      for (let i = 0; i < n; i++) order[from[size[i]!]!++] = i;
    } else {
      for (let i = 0; i < n; i++) order[i] = i;
      todo.push([0, 0, n]);
    }
    let used = (this.roots = todo.length);
    for (let q = todo.pop(); q; q = todo.pop()) {
      const [node, lo, hi] = q;
      const b = [Infinity, Infinity, -Infinity, -Infinity, -Infinity];
      for (let i = lo; i < hi; i++) {
        const o = order[i]! * 5;
        for (let k = 0; k < 2; k++) b[k] = Math.min(b[k]!, box[o + k]!);
        for (let k = 2; k < 5; k++) b[k] = Math.max(b[k]!, box[o + k]!);
      }
      this.at.set(b, node * 5);
      if (hi - lo <= 4) {
        // 잎: [처음, ~끝]
        this.kid[node * 2] = lo;
        this.kid[node * 2 + 1] = ~hi;
        continue;
      }
      const axis = b[2]! - b[0]! >= b[3]! - b[1]! ? 0 : 1;
      const mid = (lo + hi) >> 1;
      this.select(lo, hi - 1, mid, axis);
      const kid = used;
      used += 2;
      this.kid[node * 2] = kid;
      this.kid[node * 2 + 1] = kid + 1;
      todo.push([kid, lo, mid], [kid + 1, mid, hi]);
    }
  }
  /** order[mid]의 앞은 모두 작거나 같고 뒤는 모두 크거나 같게 */
  private select(lo: number, hi: number, mid: number, axis: number): void {
    const { order, box } = this;
    const key = (i: number): number => box[order[i]! * 5 + axis]! + box[order[i]! * 5 + 2 + axis]!;
    while (hi > lo) {
      const pivot = key((lo + hi) >> 1);
      let i = lo;
      let j = hi;
      while (i <= j) {
        while (key(i) < pivot) i++;
        while (key(j) > pivot) j--;
        if (i <= j) {
          const t = order[i]!;
          order[i++] = order[j]!;
          order[j--] = t;
        }
      }
      if (mid <= j) hi = j;
      else if (mid >= i) lo = i;
      else return;
    }
  }
  /** 상자와 닿고 깊이가 z 이상인 것마다 visit. visit이 true면 그만두고 true */
  query(x0: number, y0: number, x1: number, y1: number, z: number, visit: (i: number) => boolean | void): boolean {
    const { at, kid, order, box, stack } = this;
    let top = this.roots;
    for (let k = 0; k < top; k++) stack[k] = k;
    while (top) {
      const o = stack[--top]!;
      if (at[o * 5]! > x1 || at[o * 5 + 2]! < x0 || at[o * 5 + 1]! > y1 || at[o * 5 + 3]! < y0 || at[o * 5 + 4]! < z) continue;
      const [a, b] = [kid[o * 2]!, kid[o * 2 + 1]!];
      if (b >= 0) {
        stack[top++] = a;
        stack[top++] = b;
        continue;
      }
      for (let k = a; k < ~b; k++) {
        const i = order[k]!;
        const q = i * 5;
        if (box[q]! > x1 || box[q + 2]! < x0 || box[q + 1]! > y1 || box[q + 3]! < y0 || box[q + 4]! < z) continue;
        if (visit(i)) return true;
      }
    }
    return false;
  }
}

/** 부품마다의 나무를 묶은 것(585차): 부품이 늘어도 있던 나무는 그대로 쓴다. 온 그림의 삼각형 번호로 건넨다 */
class Nets {
  private readonly top: Boxes;
  /** 모두를 두르는 상자 */
  readonly box = [Infinity, Infinity, -Infinity, -Infinity];
  constructor(private readonly bodies: readonly Body[]) {
    const all = new Float32Array(bodies.length * 5);
    bodies.forEach(({ net }, i) => {
      const { boxes } = net!;
      const b = [Infinity, Infinity, -Infinity, -Infinity, -Infinity];
      for (let o = 0; o < boxes.length; o += 5) for (let k = 0; k < 5; k++) b[k] = k < 2 ? Math.min(b[k]!, boxes[o + k]!) : Math.max(b[k]!, boxes[o + k]!);
      all.set(b, i * 5);
      this.box.forEach((v, k) => (this.box[k] = k < 2 ? Math.min(v, b[k]!) : Math.max(v, b[k]!)));
    });
    this.top = new Boxes(all);
  }
  /** 그 상자에 닿는 부품이 있는지(부품의 상자로) */
  near(x0: number, y0: number, x1: number, y1: number): boolean {
    const { box } = this;
    return !(box[0]! > x1 || box[2]! < x0 || box[1]! > y1 || box[3]! < y0) && this.top.query(x0, y0, x1, y1, -Infinity, () => true);
  }
  query(x0: number, y0: number, x1: number, y1: number, z: number, visit: (i: number) => boolean | void): boolean {
    return this.top.query(x0, y0, x1, y1, z, (b) => {
      const { net, from } = this.bodies[b]!;
      return net!.tree.query(x0, y0, x1, y1, z, (t) => visit(from + t));
    });
  }
}

/** 그물 하나의 이음(같은 그물을 여러 자리에 놓았으면 한 번만): 삼각형 변이 어느 모서리 선분인지와 모서리마다 양쪽 면 */
interface Shape {
  spot: Int32Array;
  spots: number;
  /** 삼각형 변(3칸씩): -1 면 안, -2 모서리 표에 없는 테두리, 그 밖은 선분 번호 × 2 + 거꾸로면 1 */
  side: Int32Array;
  faceOf: Uint32Array;
  edgeOf: Uint32Array;
  /** 모서리마다 양쪽 면과 그 삼각형(-1 없음). many는 셋 넘게 만나는 모서리, twin은 앞의 모서리와 같은 자리에 다시 적힌 것 */
  faces: Int32Array;
  tris: Int32Array;
  many: Uint8Array;
  twin: Uint8Array;
  /** B-스플라인 모서리의 꺾은선 점마다 매개변수(셈한 것만) */
  params: Map<number, Float64Array>;
}
/** 형상(그물의 positions)마다의 이음 */
export type Shapes = Map<unknown, Shape>;
function shapeOf({ mesh, faces, edges }: CutPart): Shape {
  const { positions: P, indices: I, edges: E } = mesh;
  const nt = (I ? I.length : P.length / 3) / 3;
  const nv = P.length / 3;
  const pts = new Points(nv + 1);
  const spot = new Int32Array(nv);
  for (let v = 0; v < nv; v++) spot[v] = pts.id(P, v * 3, true);
  const N = pts.n;
  const ne = edges ? edges.kinds.length : 0;
  const segs = edges && E ? E.length / 6 : 0;
  const edgeOf = new Uint32Array(segs);
  const twin = new Uint8Array(ne).fill(1);
  const same = new Map<number, number>();
  const at = new Map<number, number>();
  for (let e = 0; e < ne; e++)
    for (let g = edges!.segStart[e]!; g < edges!.segStart[e + 1]!; g++) {
      edgeOf[g] = e;
      const [a, b] = [pts.id(E!, g * 6), pts.id(E!, g * 6 + 3)];
      const k = a < b ? a * N + b : b * N + a;
      if (a < 0 || b < 0) twin[e] = 0;
      else if (a !== b && !at.has(k)) {
        at.set(k, a < b ? g * 2 : g * 2 + 1);
        twin[e] = 0;
      } else if (a !== b) same.set(k, g);
    }
  const side = new Int32Array(nt * 3).fill(-1);
  const faceOf = new Uint32Array(nt);
  const [both, tris, many] = [new Int32Array(ne * 2).fill(-1), new Int32Array(ne * 2).fill(-1), new Uint8Array(ne)];
  const nf = faces ? faces.kinds.length : 1;
  for (let f = 0; f < nf; f++) {
    const [t0, t1] = faces ? [faces.triStart[f]!, faces.triStart[f + 1]!] : [0, nt];
    const mine = new Map<number, number>();
    for (let t = t0; t < t1; t++) {
      faceOf[t] = f;
      for (let k = 0; k < 3; k++) {
        const [i, j] = [t * 3 + k, t * 3 + ((k + 1) % 3)];
        const [a, b] = [spot[I ? I[i]! : i]!, spot[I ? I[j]! : j]!];
        if (a === b) continue;
        if (!mine.delete(b * N + a)) mine.set(a * N + b, i);
      }
    }
    for (const [k, i] of mine) {
      const [a, b] = [Math.floor(k / N), k % N];
      const s = at.get(a < b ? k : b * N + a);
      side[i] = s === undefined ? -2 : a < b ? s : s ^ 1;
      if (s === undefined) continue;
      const e = edgeOf[s >> 1]!;
      const t = Math.floor(i / 3);
      if (both[e * 2] === f || both[e * 2 + 1] === f) continue;
      const free = both[e * 2]! < 0 ? 0 : both[e * 2 + 1]! < 0 ? 1 : -1;
      if (free < 0) many[e] = 1;
      else {
        both[e * 2 + free] = f;
        tris[e * 2 + free] = t;
      }
    }
  }
  return { spot, spots: N, side, faceOf, edgeOf, faces: both, tris, many, twin, params: new Map() };
}

/** 보는 틀로 옮긴 모서리 곡선(매개변수는 모서리 방향으로 t0 → t1) */
interface Curve {
  kind: 'line' | 'conic' | 'spline' | 'poly';
  t0: number;
  t1: number;
  at: (t: number) => V3;
  d: (t: number) => V3;
  /** 꺾은선 j번째 점의 매개변수 */
  of: (j: number) => number;
  c?: V3;
  u?: V3;
  v?: V3;
  spline?: { degree: number; knots: Float64Array; ctrl: [number, number, number][]; period: number; marks: number[] };
  pts?: V3[];
}
interface Near {
  uv: [number, number] | null;
  /** 묶어 둔 토막(Surf.held)의 끝에 걸렸다 */
  edge?: boolean;
}
/** 곡면이 꺾이지 않는 매개변수 토막: u · v의 [부터, 까지] */
type Cell = readonly [readonly [number, number], readonly [number, number]];
/** 곡면이 안에서 꺾인 선: 매개변수 선(w ↦ 점)과 그 위의 점마다의 w */
interface FoldLine {
  at: (w: number) => V3;
  ws: number[];
}
/** 꺾임 선 위의 그물 변 하나: 번호가 작은 꼭짓점의 w(a)와 큰 꼭짓점의 w(b) */
interface FoldEdge {
  at: (w: number) => V3;
  d: (w: number) => V3;
  a: number;
  b: number;
}
/** 보는 틀로 옮긴 곡면: at은 곡면까지의 거리와 그 방향(바깥이 어느 쪽인지는 상관없다) */
interface Surf {
  kind: string;
  r1: number;
  r2: number;
  a: V3;
  o: V3;
  free: boolean;
  at: (p: V3, hint?: Near) => { d: number; g: V3 };
  /** 원기둥 · 원뿔 · 구 · 원환: 삼각형이 도는 쪽이 식의 법선과 같은 쪽이면 1, 반대면 −1(처음 물을 때 셈한다 — turnOf) */
  turned?: number;
  /** 자유 곡면이 안에서 꺾인 선: 그 위의 점들 pts를 지나는 매개변수 선(w ↦ 점)과 점마다의 w. 찾지 못하면 null */
  fold?: (pts: readonly V3[]) => FoldLine | null;
  /** 안에서 꺾인 자유 곡면을 이 길이 지나는 토막에 묶은 것: 꺾임 선 곁에서도 건너편 토막을 읽지 않고, 토막 밖은 그 끝의 접평면이다 */
  held?: ((pts: readonly V3[]) => Surf) | undefined;
  /** 곡률이 끊기는 선에서 나눈 윤곽선 길. 나눌 데가 없거나 끝을 찾지 못하면 null */
  split?: ((pts: readonly V3[], closed: boolean) => Pieces | null) | undefined;
}
/** 토막마다의 길(토막에 묶은 곡면과 함께)과, 두 토막의 끝이 벌어진 데를 잇는 매개변수 선 */
interface Pieces {
  runs: { s: Surf; pts: V3[] }[];
  joins: { pts: V3[]; line: FoldLine }[];
}
interface Body {
  part: CutPart;
  sh: Shape;
  /** 그물 좌표 → 보는 틀 */
  M: number[];
  b: V3;
  k: number;
  V: Float64Array;
  /** 모든 부품의 면을 이어 센 번호의 처음 */
  base: number;
  curves: Map<number, Curve | null>;
  /** 안에서 꺾인 면의 삼각형 → 그쪽 토막에 묶은 곡면 */
  locks: Map<number, Surf>;
  /** 삼각형 가운데의 매개변수와, 안에서 꺾인 곡면이면 삼각형이 도는 쪽과 법선이 같은 쪽인지(1 · 반대면 -1 · 눌린 삼각형이라 모르거나 꺾이지 않았으면 0) */
  ways: Map<number, { turned: number; uv: [number, number] | null }>;
  /** 안에서 꺾인 선에 놓인 삼각형 변 → 그 선(a가 변의 첫 끝) */
  folds: Map<number, FoldEdge>;
  /** 이 방향에서 처음 셈할 때 받은 번호(1부터)와 그것이 몇째 그림인지 */
  id: number;
  born: number;
  /** 차지하는 상자와, 원점에서 가장 먼 거리 */
  lo: V3;
  hi: V3;
  far: number;
  /** 삼각형마다의 상자와 가장 먼 깊이, 그 나무. from은 온 그림의 삼각형 번호로 몇 번째부터인지 */
  net: { boxes: Float32Array; low: Float32Array; tree: Boxes } | null;
  from: number;
  /** 이 부품의 선들 */
  tracks: Track[] | null;
}

/** 투영한 선 하나 */
interface Track {
  flat: boolean;
  lo: number;
  hi: number;
  at: (t: number) => V3;
  d: (t: number) => P2;
  cut: (a: number, b: number) => Seg;
  /** 현으로 나누는 자리(두 끝 사이) */
  marks: number[];
  own: readonly number[];
  body: number;
  soft: boolean;
  /** 곡면 · 곡선에서 벗어난 만큼 */
  off: number;
  fit?: 'fair' | 'bent';
  /** off가 잰 값이다(아니면 꺾은선은 꺾인 각에서 어림한다) */
  told?: boolean;
  /** 맞춘 윤곽선 하나를 여러 토막으로 나눈 것끼리 같은 번호 */
  one: number;
  /** 자른 윤곽(그리지 않고 겹친 선을 지우기만 한다) */
  edge?: true;
  /** 옆에서 보아 직선이 된 굽은 모서리: 상자 옆면의 테두리에 겹쳐 놓이면 어느 쪽이 그려질지 모르므로, 그 면이 보인다는 근거로 삼지 않는다 */
  rim?: true;
  /** 이 방향에서 받은 번호(1부터)와, 다음 그림이 이어 쓰는 것(585차) */
  id: number;
  past?: Past;
  /** 겹친 선을 찾는 열쇠와 거기 쓰는 점들 */
  print?: { key: string; pts: V3[] };
  /** 현으로 나눈 점들과 선이 든 상자. n은 곧은 선을 나눈 수(굽은 선은 0) */
  chain?: { n: number; at: number[]; pts: number[]; box: [number, number, number, number] };
}
/**
 * 선 하나가 앞 그림에서 얻은 답(585차). 부품은 늘기만 하므로 앞 그림에서 가려진 점은 가린 부품이 그 자리에 있는 한 가려져 있고, 보인 점은 새로 놓인 부품에만 견주면 된다
 */
interface Past {
  /** 몇째 그림의 것인지와, 그 그림에서 몇째 선이었는지 */
  page: number;
  nth: number;
  /** 곧은 선을 나눈 현의 수. 그림의 크기에 달려 있고, 다르면 만나는 자리의 끝자리가 달라 다시 셈한다 */
  n: number;
  /** 나누는 자리와, 그것이 어느 선(번호)이나 부품(−번호) 때문인지 */
  at: number[];
  who: number[];
  /** 토막의 끝들과, 토막마다 본 세 자리를 가린 부품(가리지 않았으면 0) */
  cuts: number[];
  by: number[];
  /** 토막마다의 가름과, 세 자리의 답이 갈려 좁힌 토막이 있는지 */
  out: { to: number; kind: number }[];
  mixed: boolean;
  /** 그린 토막들. off는 곡선에서 벗어난 만큼 */
  ink?: { kind: LineKind; seg: Seg; off: number }[];
}
/** 단면도: 자르는 깊이(세계의 점·n)보다 앞을 잘라 냈다. bodies는 frame에서 본 부품마다의 자른 윤곽(cutBodies) */
export interface Sliced {
  depth: number;
  bodies: readonly Pick<CutBody, 'loops' | 'part'>[];
  /** 꺾인 단면(575차 — cutbend.ts): 이 평면이 맡은 구간의 것만 남긴다. dx · dy는 토막의 좌표에 더할 원점 */
  keep?: (seg: Seg, kind: LineKind, dx: number, dy: number) => Seg[];
}
type Shaped = Pick<Track, 'flat' | 'lo' | 'hi' | 'at' | 'd' | 'cut' | 'marks'> & Partial<Pick<Track, 'off' | 'fit' | 'told' | 'rim'>>;

/** 부품들을 frame에서 본 선들. mm은 1 mm가 장면 단위로 얼마인지. cut을 주면 그 깊이에서 자른 것(자른 윤곽은 list에 없다). 볼 것이 없으면 null.
 * shapes를 주면 형상마다의 이음(shapeOf — 보는 방향과 상관없는 것)을 거기 두고 다음 그림에서 다시 쓴다(574차). whose를 주면 자리마다 보이는 부품을 묻는 길을 건넨다(그릴 선이 없어도 — 579차).
 * still을 주면 그 부품들의 선에 표시를 붙인다(584차) */
export const projectView = (parts: readonly CutPart[], frame: ViewFrame, names: CutNames, mm = 1, progress?: Progress, cut?: Sliced, looks?: Looks, shapes: Shapes = new Map(), whose?: (front: Front) => void, still?: (part: number) => boolean): Projection | null =>
  projector(frame, names, mm, shapes, false)(parts, progress, cut, looks, whose, still);
type Progress = (done: number, total: number) => void;
type Looks = readonly (readonly (readonly number[])[])[];
/** 한 방향의 그림을 셈하는 것(projectView의 나머지 인자를 받는다) */
export type Project = (parts: readonly CutPart[], progress?: Progress, cut?: Sliced, looks?: Looks, whose?: (front: Front) => void, still?: (part: number) => boolean) => Projection | null;

/**
 * 한 방향의 그림을 잇달아 셈하는 것을 만든다(585차). long이면 앞 그림과 견주어, 같은 그물(mesh가 같은 것 — 옮겨 놓으면 새 것이다)의 답을 이어 쓴다. 답은 처음부터 셈한 것과 같다:
 * - 선과 곡면의 식은 좌표의 여유(tol)가 앞과 같을 때만 그대로 쓰고, 다르면 다시 만들어 꼭 같은 것만 앞의 답을 물려받는다
 * - 두 선이 만나는 자리는 둘 다 그대로이고 현의 수도 같을 때만 물려받는다. 세 자리의 답이 갈려 좁혀야 하는 토막은 늘 처음부터 센다
 * - 앞 그림의 것 하나만 들고 있다. front를 받은 쪽은 다음 그림을 셈하기 전에 다 물어야 한다
 */
export function projector(frame: ViewFrame, names: CutNames, mm: number, shapes: Shapes, long: boolean): Project {
  const { X, Y, n } = frame;
  const eye = (v: readonly number[]): V3 => [dot(v, X), dot(v, Y), dot(v, n)];
  // ── 지금 그림의 것 ──
  let bodies: Body[] = [];
  const surfs: (Surf | null | undefined)[] = [];
  let ref: V3 | null = null;
  let lo: V3 = [0, 0, 0];
  let hi: V3 = [0, 0, 0];
  let [page, ids] = [0, 0];
  let size = 0;
  /** 그물 좌표(float32)의 반올림까지 넉넉하게 */
  let tol = 0;
  /** 직선으로 볼 만큼 납작한 곡선 */
  let thin = 0;
  /** 자르는 깊이(보는 틀). 자르지 않으면 끝없이 멀다. 평면에 놓인 면과 선은 세지 않는다: 남은 쪽에 재료가 있으면 자른 윤곽이 대신하고, 없으면 잘려 나간 것의 밑이다 */
  let top = Infinity;
  /** 긴 직선을 나눠 상자를 작게 */
  let step = 0;
  let slack = 0;
  const lin = ({ M }: Body, v: ArrayLike<number>, i = 0): V3 => {
    const a = v[i]!;
    const b = v[i + 1]!;
    const c = v[i + 2]!;
    return [M[0]! * a + M[1]! * b + M[2]! * c, M[3]! * a + M[4]! * b + M[5]! * c, M[6]! * a + M[7]! * b + M[8]! * c];
  };
  const move = (x: Body, v: ArrayLike<number>, i = 0): V3 => {
    const q = lin(x, v, i);
    return [q[0] + x.b[0], q[1] + x.b[1], q[2] + x.b[2]];
  };
  const corner = (x: Body, i: number): V3 => {
    const v = (x.part.mesh.indices ? x.part.mesh.indices[i]! : i) * 3;
    return [x.V[v]!, x.V[v + 1]!, x.V[v + 2]!];
  };
  const kindOf = (x: Body, f: number): string => (x.part.faces ? shapeKind(x.part.faces, f, names.faces) : 'triangulated');

  // ── 면의 식(보는 틀) ──
  const surfOf = (x: Body, f: number): Surf | null => {
    const known = surfs[x.base + f];
    if (known !== undefined) return known;
    const s = makeSurf(x, f);
    surfs[x.base + f] = s;
    return s;
  };
  function makeSurf(x: Body, f: number): Surf | null {
    const kind = kindOf(x, f);
    const T = x.part.faces;
    if (!T) return null;
    const [r1, r2] = [T.params[f * 8]! * x.k, kind === 'cone' ? T.params[f * 8 + 1]! : T.params[f * 8 + 1]! * x.k];
    const a = unit(lin(x, T.params, f * 8 + 2));
    const o = move(x, T.params, f * 8 + 5);
    const split = (p: V3): { z: number; rho: number; e: V3 } => {
      const x = p[0] - o[0];
      const y = p[1] - o[1];
      const w = p[2] - o[2];
      const z = x * a[0] + y * a[1] + w * a[2];
      const e: V3 = [x + a[0] * -z, y + a[1] * -z, w + a[2] * -z];
      const rho = hypot3(e[0], e[1], e[2]);
      const l = rho || 1;
      e[0] /= l;
      e[1] /= l;
      e[2] /= l;
      return { z, rho, e };
    };
    const made = (at: Surf['at'], free = false): Surf => ({ kind, r1, r2, a, o, free, at });
    if (kind === 'plane') return made((p) => ({ d: (p[0] - o[0]) * a[0] + (p[1] - o[1]) * a[1] + (p[2] - o[2]) * a[2], g: a }));
    if (kind === 'cylinder')
      return made((p) => {
        const { rho, e } = split(p);
        return { d: rho - r1, g: e };
      });
    if (kind === 'cone') {
      const [c, s] = [Math.cos(r2), Math.sin(r2)];
      return made((p) => {
        const { z, rho, e } = split(p);
        return { d: (rho - r1) * c - z * s, g: along([e[0] * c, e[1] * c, e[2] * c], a, -s) };
      });
    }
    if (kind === 'sphere') return made((p) => ({ d: len(sub(p, o)) - r1, g: unit(sub(p, o)) }));
    if (kind === 'torus')
      return made((p) => {
        const { z, rho, e } = split(p);
        const t = Math.hypot(rho - r1, z) || 1;
        return { d: t - r2, g: along([(e[0] * (rho - r1)) / t, (e[1] * (rho - r1)) / t, (e[2] * (rho - r1)) / t], a, z / t) };
      });
    const q: FaceSurface | null | undefined = x.part.surf?.(f);
    if (!q) return null;
    const { M, b, k } = x;
    const shrink = k * k * q.k;
    const file = (p: V3): V3 => {
      const x = p[0] - b[0];
      const y = p[1] - b[1];
      const z = p[2] - b[2];
      return [(M[0]! * x + M[3]! * y + M[6]! * z) / shrink + q.origin[0], (M[1]! * x + M[4]! * y + M[7]! * z) / shrink + q.origin[1], (M[2]! * x + M[5]! * y + M[8]! * z) / shrink + q.origin[2]];
    };
    const fold = (pts: readonly V3[]): FoldLine | null => {
      const uv = pts.map((p) => q.surf.project(file(p)));
      let best: FoldLine | null = null;
      let miss = thin;
      for (const d of [0, 1] as const)
        for (const c of (d ? q.surf.foldsV : q.surf.foldsU) ?? []) {
          const at = (w: number): V3 => move(x, q.surf.derivs(d ? w : c, d ? c : w)[0].map((v, i) => (v - q.origin[i]!) * q.k));
          const P = (d ? q.surf.periodU : q.surf.periodV) ?? 0;
          const ws = uv.map((v) => v[1 - d]!);
          for (let i = 1; P > 0 && i < ws.length; i++) ws[i]! += P * Math.round((ws[i - 1]! - ws[i]!) / P);
          const off = pts.reduce((m, p, i) => Math.max(m, len(sub(at(ws[i]!), p))), 0);
          if (off <= miss) [best, miss] = [{ at, ws }, off];
        }
      return best;
    };
    const [P, base] = [[q.surf.periodU ?? 0, q.surf.periodV ?? 0], [q.surf.u0 ?? 0, q.surf.v0 ?? 0]] as const;
    const wrap = (v: number, d: 0 | 1): number => (P[d]! > 0 ? v - P[d]! * Math.floor((v - base[d]!) / P[d]!) : v);
    const derivs = (u: number, v: number): [V3, V3, V3] => q.surf.derivs(wrap(u, 0), wrap(v, 1));
    const into: Into = (u, v, out) => {
      if (q.surf.into) q.surf.into(wrap(u, 0), wrap(v, 1), out);
      else derivs(u, v).forEach((w, i) => out.set(w, i * 3));
    };
    const whole: Cell = [P[0] > 0 ? [-Infinity, Infinity] : [q.surf.u0 ?? -Infinity, q.surf.u1 ?? Infinity], P[1] > 0 ? [-Infinity, Infinity] : [q.surf.v0 ?? -Infinity, q.surf.v1 ?? Infinity]];
    const on = (cell: Cell | null): Surf =>
      made((p, hint) => {
        const w = file(p);
        // 앞에서 센 자리가 있으면 거기서 이어 간다: 처음부터 찾는 것(project)은 곡면에서 뜬 점마다 곡면을 훑어 수십 배 비싸다
        const done = hint?.uv ? within(into, w, hint.uv[0], hint.uv[1], cell ?? whole, 12) : false;
        let uv: [number, number] = done ? [FOOT[0]!, FOOT[1]!] : q.surf.project(w, hint?.uv);
        let known = done;
        if (cell && !done) {
          const near = ([0, 1] as const).map((d) => {
            const mid = (cell[d][0] + cell[d][1]) / 2;
            return P[d]! > 0 && Number.isFinite(mid) ? uv[d]! + P[d]! * Math.round((mid - uv[d]!) / P[d]!) : uv[d]!;
          }) as [number, number];
          if (([0, 1] as const).every((d) => near[d] >= cell[d][0] && near[d] <= cell[d][1])) uv = near;
          else {
            within(into, w, near[0], near[1], cell, 24);
            uv = [FOOT[0]!, FOOT[1]!];
            known = true;
          }
        }
        if (cell && hint) hint.edge = uv[0] === cell[0][0] || uv[0] === cell[0][1] || uv[1] === cell[1][0] || uv[1] === cell[1][1];
        if (hint) hint.uv = uv;
        // 멎은 자리가 마지막으로 잰 자리면 다시 재지 않는다
        if (!known || LAST[0] !== uv[0] || LAST[1] !== uv[1]) into(uv[0], uv[1], NET);
        const gx = NET[4]! * NET[8]! - NET[5]! * NET[7]!;
        const gy = NET[5]! * NET[6]! - NET[3]! * NET[8]!;
        const gz = NET[3]! * NET[7]! - NET[4]! * NET[6]!;
        const l = hypot3(gx, gy, gz) || 1;
        const g: V3 = [gx / l, gy / l, gz / l];
        return { d: ((w[0] - NET[0]!) * g[0] + (w[1] - NET[1]!) * g[1] + (w[2] - NET[2]!) * g[2]) * q.k * k, g: unit(lin(x, g)) };
      }, true);
    const s = on(null);
    /** uv가 든 토막 */
    const cellOf = (cuts: readonly (readonly number[])[], uv: readonly number[]): Cell => {
      const span = (d: 0 | 1): [number, number] => {
        let [lo, hi] = [-Infinity, Infinity];
        for (const c of cuts[d]!) {
          const c0 = P[d]! > 0 ? c + P[d]! * Math.floor((uv[d]! - c) / P[d]!) : c;
          for (const v of P[d]! > 0 ? [c0, c0 + P[d]!] : [c0]) {
            if (v <= uv[d]!) lo = Math.max(lo, v);
            else hi = Math.min(hi, v);
          }
        }
        // 매듭 위의 값은 어느 토막의 것인지 정해지지 않으니 조금 안으로
        const e = hi - lo < Infinity ? (hi - lo) * 1e-9 : 1e-9;
        return [lo + e, hi - e];
      };
      return [span(0), span(1)];
    };
    const folds = [q.surf.foldsU ?? [], q.surf.foldsV ?? []] as const;
    const breaks = q.surf.breaks?.() ?? folds;
    const held = folds.some((c) => c.length)
      ? (pts: readonly V3[]): Surf => {
          let [mid, long] = [pts[0]!, 0];
          for (let i = 1; i < pts.length; i++) {
            const l = len(sub(pts[i]!, pts[i - 1]!));
            if (l > long) [mid, long] = [lerp(pts[i]!, pts[i - 1]!, 0.5), l];
          }
          return on(cellOf(folds, q.surf.project(file(mid))));
        }
      : undefined;
    const parted = (pts: readonly V3[], closed: boolean): Pieces | null => {
      const m = pts.length - 1;
      const uv = pts.map((p) => q.surf.project(file(p)));
      const cuts: { at: number; d: 0 | 1; c: number; way: number; w: number; gap: number; far: number }[] = [];
      for (const d of [0, 1] as const) {
        for (let i = 1; P[d]! > 0 && i <= m; i++) uv[i]![d] += P[d]! * Math.round((uv[i - 1]![d]! - uv[i]![d]!) / P[d]!);
        const [lo, hi] = uv.reduce((r, v) => [Math.min(r[0]!, v[d]!), Math.max(r[1]!, v[d]!)], [Infinity, -Infinity]) as [number, number];
        const eps = (hi - lo) * 1e-6;
        const seen: number[] = [];
        for (const v of breaks[d]!)
          for (let c = P[d]! > 0 ? v + P[d]! * Math.ceil((lo - v) / P[d]!) : v; c < hi - eps; c += P[d]! || Infinity) {
            if (c <= lo + eps || seen.some((w) => Math.abs(w - c) <= eps)) continue;
            seen.push(c);
            for (let i = 0, last = -1; i <= m; i++) {
              const [now, was] = [uv[i]![d]! - c, last < 0 ? 0 : uv[last]![d]! - c];
              if (Math.abs(now) <= eps) continue;
              if (now * was < 0) {
                const t = was / (was - now);
                cuts.push({ at: last + (i - last) * t, d, c, way: Math.sign(was), w: uv[last]![1 - d]! + (uv[i]![1 - d]! - uv[last]![1 - d]!) * t, gap: Math.abs(now - was), far: len(sub(pts[i]!, pts[last]!)) });
              }
              last = i;
            }
          }
      }
      if (!cuts.length) return null;
      cuts.sort((a, b) => a.at - b.at);
      const out: Pieces = { runs: [], joins: [] };
      const ends: { a: V3; b: V3; at: number }[] = [];
      for (const { at, d, c, way, w, gap, far } of cuts) {
        const on = (v: number, side: number): [V3, V3, V3] => (d ? derivs(v, c + side * gap * 1e-7) : derivs(c + side * gap * 1e-7, v));
        const reach = far / (len(on(w, way)[2 - d]!) * q.k * k || 1);
        /** 매듭의 한쪽에서 법선이 보는 방향에 직각인 자리 */
        const meet = (side: number): number | null => {
          const deep = (v: number): number => {
            const [, su, sv] = on(v, side);
            return unit(lin(x, cross(su, sv)))[2];
          };
          for (const h of [0.05, 0.25, 1, 3]) if (deep(w - reach * h) * deep(w + reach * h) <= 0) return root(deep, w - reach * h, w + reach * h, 60);
          return null;
        };
        const [wa, wb] = [meet(way), meet(-way)];
        if (wa === null || wb === null) return null;
        const iso = (v: number): V3 => move(x, on(v, 0)[0].map((p, i) => (p - q.origin[i]!) * q.k));
        const [a, b] = [iso(wa), iso(wb)];
        if (len(sub(a, b)) > far * 4) return null;
        if (len(sub(a, b)) > thin) {
          const ws = Array.from({ length: 9 }, (_, i) => wa + ((wb - wa) * i) / 8);
          out.joins.push({ pts: ws.map(iso), line: { at: iso, ws } });
        }
        ends.push({ a, b, at });
      }
      const n = ends.length;
      for (let i = closed ? 1 : 0; i <= n; i++) {
        // i번째 자리 앞의 길(닫힌 길의 마지막은 첫 자리로 돌아온다)
        const [from, to] = [ends[i - 1], i < n ? ends[i] : closed ? { ...ends[0]!, at: ends[0]!.at + m } : undefined];
        const [t0, t1] = [from?.at ?? 0, to?.at ?? m];
        const path = [from?.b ?? pts[0]!];
        for (let j = Math.ceil(t0 + 0.25); j <= t1 - 0.25; j++) if (j > 0 && (closed || j < m)) path.push(pts[j % m]!);
        path.push(to?.a ?? pts[m]!);
        if (path.length === 2 && len(sub(path[0]!, path[1]!)) <= thin) continue;
        const mid = (t0 + t1) / 2;
        const j = Math.min(Math.floor(mid % m), m - 1);
        out.runs.push({ s: on(cellOf(breaks, [0, 1].map((d) => uv[j]![d]! + (uv[j + 1]![d]! - uv[j]![d]!) * ((mid % m) - j)))), pts: path });
      }
      return out;
    };
    return { ...s, fold, held, split: breaks.some((c) => c.length) ? parted : undefined };
  }

  // ── 모서리의 식(보는 틀) ──
  const curveOf = (x: Body, e: number): Curve | null => {
    let c = x.curves.get(e);
    if (c === undefined) x.curves.set(e, (c = makeCurve(x, e)));
    return c;
  };
  function makeCurve(x: Body, e: number): Curve | null {
    const T = x.part.edges!;
    const E = x.part.mesh.edges!;
    const [g0, g1] = [T.segStart[e]!, T.segStart[e + 1]!];
    const m = g1 - g0;
    if (m < 1) return null;
    const at = (j: number): number => (j < m ? (g0 + j) * 6 : (g1 - 1) * 6 + 3);
    const point = (j: number): V3 => move(x, E, at(j));
    const kind = names.edges[T.kinds[e]!];
    const [a, b] = [point(0), point(m)];
    const straight = (p: V3, q: V3): Curve => {
      const d = sub(q, p);
      const l2 = dot(d, d) || 1;
      return { kind: 'line', t0: 0, t1: 1, at: (t) => along(p, d, t), d: () => d, of: (j) => dot(sub(point(j), p), d) / l2 };
    };
    if (kind === 'line') {
      const [p, q] = [move(x, T.params, e * 8), move(x, T.params, e * 8 + 5)];
      const l = len(sub(b, a)) * 1e-3;
      return len(sub(p, a)) <= l && len(sub(q, b)) <= l ? straight(p, q) : straight(a, b);
    }
    const c = edgeCurve(T, e, names.edges);
    const guess = (j: number, c0: { t0: number; t1: number }): number => c0.t0 + ((c0.t1 - c0.t0) * j) / m;
    if (c && c.kind !== 'bspline') {
      const local = (j: number): V3 => [E[at(j)]!, E[at(j) + 1]!, E[at(j) + 2]!];
      const X0 = c.x ?? sub(local(0), c.center);
      const [ra, rb] = c.kind === 'circle' ? [c.r, c.r] : [c.a, c.b];
      const el = ellipseEval({ center: c.center, normal: c.normal, x: X0, a: ra, b: rb });
      const closed = len(sub(a, b)) <= tol;
      if (el && ((c.ta !== undefined && c.tb !== undefined) || closed)) {
        const angle = (j: number): number => {
          const w = sub(local(j), c.center);
          return Math.atan2(dot(w, el.Y) / rb, dot(w, el.X) / ra);
        };
        let [t0, t1] = [c.ta ?? NaN, c.tb ?? NaN];
        if (Number.isNaN(t0) || Number.isNaN(t1)) {
          t0 = angle(0);
          t1 = t0 + TURN * (near0(angle(1) - t0) < 0 ? -1 : 1);
        }
        const [o, u, v] = [move(x, c.center), lin(x, el.X).map((q) => q * ra) as V3, lin(x, el.Y).map((q) => q * rb) as V3];
        return {
          kind: 'conic',
          t0,
          t1,
          c: o,
          u,
          v,
          at: (t) => along(along(o, u, Math.cos(t)), v, Math.sin(t)),
          d: (t) => along([-u[0] * Math.sin(t), -u[1] * Math.sin(t), -u[2] * Math.sin(t)], v, Math.cos(t)),
          of: (j) => {
            const w = guess(j, { t0, t1 });
            return j === 0 ? t0 : j === m ? t1 : w + near0(angle(j) - w);
          },
        };
      }
    }
    if (c?.kind === 'bspline' && c.degree <= 11) {
      const ev = bsplineEval(c);
      const stride = c.rational ? 4 : 3;
      const count = c.knots.length - c.degree - 1;
      const ctrl = Array.from({ length: count }, (_, i): [number, number, number] => {
        const w = c.rational ? c.ctrl[i * stride + 3]! : 1;
        const q = move(x, c.ctrl, i * stride);
        return [q[0] * w, q[1] * w, w];
      });
      const [t0, t1] = [c.ta, c.tb];
      return {
        kind: 'spline',
        t0,
        t1,
        at: (t) => move(x, ev(t)[0]),
        d: (t) => lin(x, ev(t)[1]),
        of: (j) => {
          if (j === 0 || j === m) return j ? t1 : t0;
          let known = x.sh.params.get(e);
          if (!known) x.sh.params.set(e, (known = new Float64Array(m + 1).fill(NaN)));
          if (Number.isNaN(known[j]!)) {
            const w = guess(j, { t0, t1 });
            const t = nearestOnBspline(c, [E[at(j)]!, E[at(j) + 1]!, E[at(j) + 2]!])?.t ?? w;
            known[j] = c.period > 0 ? t + c.period * Math.round((w - t) / c.period) : t;
          }
          return known[j]!;
        },
        spline: { degree: c.degree, knots: c.knots, ctrl, period: c.period, marks: bsplineBreaks(c) ?? [] },
      };
    }
    if (m === 1) return straight(a, b);
    const pts = Array.from({ length: m + 1 }, (_, j) => point(j));
    return { kind: 'poly', t0: 0, t1: m, at: (t) => polyAt(pts, t), d: (t) => polySlope(pts, t), of: (j) => j, pts };
  }

  // ── 삼각형 나무 ──
  let triBody = new Uint32Array(0);
  let triAt = new Uint32Array(0);
  let boxes = new Float32Array(0);
  let low = new Float32Array(0);
  let tris: Pick<Boxes, 'query'> = new Boxes(boxes);
  /** 부품 하나의 삼각형마다의 상자와 가장 먼 깊이 */
  function boxesOf(x: Body): { boxes: Float32Array; low: Float32Array } {
    const boxes = new Float32Array(x.sh.faceOf.length * 5);
    const low = new Float32Array(x.sh.faceOf.length);
    for (let t = 0; t < x.sh.faceOf.length; t++) {
      const [a, b, c] = [corner(x, t * 3), corner(x, t * 3 + 1), corner(x, t * 3 + 2)];
      const kind = kindOf(x, x.sh.faceOf[t]!);
      // 휜 면이나 휜 경계는 삼각형보다 조금 더 나간다
      const curved = !['plane', 'polygon', 'triangulated', 'unknown'].includes(kind) || [0, 1, 2].some((k) => x.sh.side[t * 3 + k]! >= 0 && names.edges[x.part.edges!.kinds[x.sh.edgeOf[x.sh.side[t * 3 + k]! >> 1]!]!] !== 'line');
      // 휜 변이 짧아도 가장 긴 변의 몫만큼 넓힌다. 좁히면 가리는 답은 같아도, 다른 부품의 면(을 늘인 평면)을 뚫는 자리로 선을 나누는 데가 달라져 그린 선까지 달라진다(578차 검토)
      const more = slack + tol + (curved ? BOW * Math.max(len(sub(a, b)), len(sub(b, c)), len(sub(c, a))) : 0);
      const o = t * 5;
      boxes[o] = Math.min(a[0], b[0], c[0]) - more;
      boxes[o + 1] = Math.min(a[1], b[1], c[1]) - more;
      boxes[o + 2] = Math.max(a[0], b[0], c[0]) + more;
      boxes[o + 3] = Math.max(a[1], b[1], c[1]) + more;
      boxes[o + 4] = Math.max(a[2], b[2], c[2]) + more;
      low[t] = Math.min(a[2], b[2], c[2]) - more;
    }
    return { boxes, low };
  }

  // ── 점이 면의 경계 안인지 ──
  /** 삼각형 변 하나가 놓인 휜 모서리의 어느 쪽인지(면 쪽이 양수). 곧은 모서리면 NaN. up은 삼각형이 도는 쪽의 법선 */
  const sideOf = (x: Body, code: number, h: V3, up: V3, a: V3, b: V3): number => {
    const e = x.sh.edgeOf[code >> 1]!;
    const c = curveOf(x, e);
    if (!c || c.kind === 'line' || c.kind === 'poly') return NaN;
    const j = (code >> 1) - x.part.edges!.segStart[e]!;
    const back = code & 1;
    const [ta, tb] = back ? [c.of(j + 1), c.of(j)] : [c.of(j), c.of(j + 1)];
    return ta === tb ? NaN : leftOf(c, ta, tb, h, up, a, b);
  };
  /** 변 a → b가 놓인 곡선(ta → tb)의 왼쪽이면 양수 */
  const leftOf = (c: Pick<Curve, 'at' | 'd'>, ta: number, tb: number, h: V3, up: V3, a: V3, b: V3): number => {
    const ab = sub(b, a);
    const l2 = dot(ab, ab);
    let t = ta + (tb - ta) * (dot(sub(h, a), ab) / l2);
    let d = c.d(t);
    let r = sub(h, c.at(t));
    for (let i = 0; i < 4; i++) {
      const q = dot(d, d);
      if (!(q > 0)) return NaN;
      const s = dot(r, d) / q;
      t += s;
      d = c.d(t);
      r = sub(h, c.at(t));
      if (Math.abs(s) <= Math.abs(tb - ta) * 1e-9) break;
    }
    if (Math.abs(t - (ta + tb) / 2) > Math.abs(tb - ta) * 0.75) return NaN;
    return dot(cross(up, d), r) * Math.sign(tb - ta);
  };
  /** 면 f의 삼각형이 도는 쪽(Surf.turned): 면에서 가장 넓은 삼각형으로 본다 */
  const turnOf = (x: Body, f: number, s: Surf): number => {
    if (s.turned) return s.turned;
    const { triStart } = x.part.faces!;
    let [most, m, p]: [number, V3, V3] = [0, [0, 0, 0], s.o];
    for (let t = triStart[f]!; t < triStart[f + 1]!; t++) {
      const [a, b, c] = [corner(x, t * 3), corner(x, t * 3 + 1), corner(x, t * 3 + 2)];
      const n = cross(sub(b, a), sub(c, a));
      const wide = dot(n, n);
      if (wide > most) [most, m, p] = [wide, n, lerp(lerp(a, b, 0.5), c, 1 / 3)];
    }
    return (s.turned = dot(m, s.at(p).g) < 0 ? -1 : 1);
  };
  /** 곡면 위의 점 (hx, hy, hz)(법선 g)가 삼각형 t가 맡은 자리인지. s는 평면이 아니면 그 식 */
  const inside = (x: Body, t: number, hx: number, hy: number, hz: number, g: V3, s: Surf | null): boolean => {
    const curved = !!s;
    const { V } = x;
    const I = x.part.mesh.indices;
    const i = t * 3;
    const a = (I ? I[i]! : i) * 3;
    const b = (I ? I[i + 1]! : i + 1) * 3;
    const c = (I ? I[i + 2]! : i + 2) * 3;
    const ax = V[a]!;
    const ay = V[a + 1]!;
    const az = V[a + 2]!;
    const e1x = V[b]! - ax;
    const e1y = V[b + 1]! - ay;
    const e1z = V[b + 2]! - az;
    const e2x = V[c]! - ax;
    const e2y = V[c + 1]! - ay;
    const e2z = V[c + 2]! - az;
    const mx = e1y * e2z - e1z * e2y;
    const my = e1z * e2x - e1x * e2z;
    const mz = e1x * e2y - e1y * e2x;
    const gx = g[0];
    const gy = g[1];
    const gz = g[2];
    const dm = mx * gx + my * gy + mz * gz;
    const steep = Math.abs(dm);
    if (!(steep > (curved ? 0.3 : 1e-3) * hypot3(mx, my, mz))) return false;
    // 601차: 지름보다 긴 삼각형은 맞은편 벽의 점까지 제 자리로 읽었다. 원뿔은 법선이 축 쪽으로 기울어, 끝을 넘은 자리(면이 없는 데)의 점도 맞은편에서 면 안으로 비쳤다
    if (s && ROUND.has(s.kind) && dm * turnOf(x, x.sh.faceOf[t]!, s) < 0) return false;
    const wx = hx - ax;
    const wy = hy - ay;
    const wz = hz - az;
    const be = ((wy * e2z - wz * e2y) * gx + (wz * e2x - wx * e2z) * gy + (wx * e2y - wy * e2x) * gz) / dm;
    const ga = ((e1y * wz - e1z * wy) * gx + (e1z * wx - e1x * wz) * gy + (e1x * wy - e1y * wx) * gz) / dm;
    let long = 0;
    for (let k = 0; k < 3; k++) {
      const share = k === 0 ? ga : k === 1 ? 1 - be - ga : be;
      const p = k === 0 ? a : k === 1 ? b : c;
      const q = k === 0 ? b : k === 1 ? c : a;
      const side = hypot3(V[q]! - V[p]!, V[q + 1]! - V[p + 1]!, V[q + 2]! - V[p + 2]!);
      long = Math.max(long, side);
      const off = (share * steep) / side;
      if (off < -BOW * side) return false;
      const code = x.sh.side[i + k]!;
      const fold = x.folds.size ? x.folds.get(i + k) : undefined;
      if ((code >= 0 || fold) && off < BOW * side) {
        const up: V3 = dm > 0 ? g : [-gx, -gy, -gz];
        const h: V3 = [hx, hy, hz];
        const from: V3 = [V[p]!, V[p + 1]!, V[p + 2]!];
        const to: V3 = [V[q]!, V[q + 1]!, V[q + 2]!];
        const left = fold ? leftOf(fold, fold.a, fold.b, h, up, from, to) : sideOf(x, code, h, up, from, to);
        if (left <= 0) return false;
        if (left > 0) continue;
      }
      if (share < -1e-9) return false;
    }
    return !curved || Math.abs((wx + e1x * -be + e2x * -ga) * gx + (wy + e1y * -be + e2y * -ga) * gy + (wz + e1z * -be + e2z * -ga) * gz) <= 0.35 * long + tol;
  };

  // ── 보는 사람 쪽으로 쏜 직선 ──
  /** p를 지나는 직선이 곡면과 만나는 깊이(p에서 잰 것). 풀 수 없는 곡면이면 null */
  const cast = ({ kind, r1, r2, a, o }: Surf, p: V3): number[] | null => {
    const x = p[0] - o[0];
    const y = p[1] - o[1];
    const w = p[2] - o[2];
    if (kind === 'sphere') return quadratic(1, w, x * x + y * y + w * w - r1 * r1);
    if (kind !== 'cylinder' && kind !== 'cone') return null;
    const h = x * a[0] + y * a[1] + w * a[2];
    const az = a[2];
    const q0 = x + a[0] * -h;
    const q1 = y + a[1] * -h;
    const q2 = w + a[2] * -h;
    const z0 = a[0] * -az;
    const z1 = a[1] * -az;
    const z2 = 1 + a[2] * -az;
    const zz = z0 * z0 + z1 * z1 + z2 * z2;
    const qz = q0 * z0 + q1 * z1 + q2 * z2;
    const qq = q0 * q0 + q1 * q1 + q2 * q2;
    if (kind === 'cylinder') return quadratic(zz, qz, qq - r1 * r1);
    const k = Math.tan(r2);
    const r = r1 + k * h;
    return quadratic(zz - k * k * az * az, qz - k * az * r, qq - r * r).filter((v) => r + k * az * v >= 0);
  };
  /** 안에서 꺾인 곡면을 삼각형 t 쪽 토막에 묶은 것 */
  const lockOf = (x: Body, t: number, s: Surf): Surf => {
    let one = x.locks.get(t);
    if (!one) x.locks.set(t, (one = s.held!([lerp(lerp(corner(x, t * 3), corner(x, t * 3 + 1), 0.5), corner(x, t * 3 + 2), 1 / 3)])));
    return one;
  };
  /** 물음 하나(점 p와 own · off)의 번호와, 면마다 그 물음에서 시선이 만나는 깊이와 법선: 둥근 면 하나를 나눈 삼각형 수십 개가 같은 이차식을 다시 풀지 않는다(581차) */
  let ask = 0;
  let asked = new Int32Array(0);
  let met: { z: number; g: V3 }[][] = [];
  const NONE: { z: number; g: V3 }[] = [];
  const meets = (s: Surf, p: V3): { z: number; g: V3 }[] | null => {
    let out = NONE;
    const list = cast(s, p);
    if (!list) return null;
    for (const z of list) {
      if (!(z > tol * 0.999 && p[2] + z < top - tol)) continue;
      const { g } = s.at([p[0], p[1], p[2] + z]);
      if (z * Math.abs(g[2]) > tol) (out = out === NONE ? [] : out).push({ z, g });
    }
    return out;
  };
  /** 삼각형 i가 맡은 면이 점 p를 가리는지. own은 p가 놓인 면들. p나 own이 바뀌면 부르기 전에 ask를 늘린다 */
  const blocks = (i: number, p: V3, own: readonly number[], off: number): boolean => {
    const x = bodies[triBody[i]!]!;
    const t = triAt[i]!;
    const f = x.sh.faceOf[t]!;
    const s = surfOf(x, f);
    if (!s || s.kind === 'plane') {
      const a = s ? s.o : corner(x, t * 3);
      const g = s ? s.a : unit(cross(sub(corner(x, t * 3 + 1), a), sub(corner(x, t * 3 + 2), a)));
      const steep = Math.abs(g[2]);
      if (steep < 1e-9) return false;
      const z = -((p[0] - a[0]) * g[0] + (p[1] - a[1]) * g[1] + (p[2] - a[2]) * g[2]) / g[2];
      if (!(p[2] + z < top - tol && z * steep > tol)) return false;
      // 제 면의 점은 모서리가 면에서 벗어난 만큼 봐준다. 그물로만 적힌 면은 점이 삼각형 위에 꼭 놓이고, 한 면이 얇은 판의 앞뒤를 다 맡기도 해 봐주지 않는다
      const lax = own.includes(x.base + f) && kindOf(x, f) !== 'triangulated' && Math.abs(z * g[2]) < size * 1e-2;
      return !lax && inside(x, t, p[0], p[1], p[2] + z, g, null);
    }
    // 제 면 위의 점: 파일의 모서리가 곡면에서 벗어난 만큼은 봐준다
    // (재는 데 처음부터 되짚으니 다른 것이 모두 맞은 뒤에만 — 581차)
    let eps = own.includes(x.base + f) ? NaN : tol;
    const beyond = (v: number): boolean => {
      if (!(v > tol)) return false;
      if (Number.isNaN(eps)) eps = tol + (2 * Math.abs(s.at(p).d) + 4 * off);
      return v > eps;
    };
    if (s.kind === 'cylinder' || s.kind === 'cone' || s.kind === 'sphere') {
      const face = x.base + f;
      if (asked[face] !== ask) {
        asked[face] = ask;
        met[face] = meets(s, p) ?? NONE;
      }
      for (const { z, g } of met[face]!) if (inside(x, t, p[0], p[1], p[2] + z, g, s) && beyond(z * Math.abs(g[2]))) return true;
      return false;
    }
    const hit = (z: number, g: V3): boolean => z * Math.abs(g[2]) > tol && p[2] + z < top - tol && inside(x, t, p[0], p[1], p[2] + z, g, s) && beyond(z * Math.abs(g[2]));
    // 원환 · 자유 곡면: 삼각형에서 시작해 직선을 따라 뉴턴법(안에서 꺾인 곡면은 이 삼각형 쪽 토막만)
    const one = s.held ? lockOf(x, t, s) : s;
    const [a, b, c] = [corner(x, t * 3), corner(x, t * 3 + 1), corner(x, t * 3 + 2)];
    const m = cross(sub(b, a), sub(c, a));
    const long = Math.max(len(sub(a, b)), len(sub(b, c)), len(sub(c, a)));
    const mid = (a[2] + b[2] + c[2]) / 3 - p[2];
    const flat = Math.abs(m[2]) > 0.05 * len(m) ? dot(sub(a, p), m) / m[2] : mid;
    if (flat < -2 * long) return false;
    // 시선마다 삼각형 가운데의 매개변수에서 찾기 시작한다
    let way = x.ways.get(t);
    if (!way) {
      const hint: Near = { uv: null };
      const w = dot(one.at(lerp(lerp(a, b, 0.5), c, 1 / 3), hint).g, m) / (len(m) || 1);
      x.ways.set(t, (way = { turned: s.held && Math.abs(w) > 0.3 ? Math.sign(w) : 0, uv: hint.uv }));
    }
    const hint: Near = { uv: way.uv };
    for (const start of Math.abs(flat - mid) <= 2 * long ? [flat, mid + 0.6 * long, mid - 0.6 * long] : [mid, mid + 0.6 * long, mid - 0.6 * long]) {
      let z = start;
      let [side, run] = [0, 0];
      let shy = false;
      for (let r = 0; r < 24; r++) {
        const { d, g } = one.at([p[0], p[1], p[2] + z], hint);
        if (Math.abs(d) <= size * 1e-9 + tol * 1e-3 * Math.abs(g[2])) {
          // 꺾임 선에 붙은 가는 삼각형에서는 멀리 뒤집힌 자리까지 가기도 한다
          if (Math.abs(z - mid) <= 2 * long && dot(m, g) * way.turned >= 0 && hit(z, g)) return true;
          // 거의 옆에서 본 삼각형은 시선이 두 번 지난다: 하나가 점 자신이면 나머지 하나를 마저 찾는다
          shy = Math.abs(g[2]) < 0.35 && !beyond(z * Math.abs(g[2]));
          break;
        }
        if (Math.abs(g[2]) < 1e-4) break;
        // 곡면의 같은 쪽에 머문 채 되돌아섰으면 그 사이가 가장 가까웠던 자리다: 스쳐 지나갈 뿐 만나지 않는다
        const [now, go] = [Math.sign(d), Math.sign(d / g[2])];
        if (now === side && go === -run) return false;
        [side, run] = [now, go];
        z -= Math.max(-long, Math.min(long, d / g[2]));
        if (Math.abs(z - mid) > 3 * long) break;
      }
      // 이 삼각형의 것이 아닌 만남(스치는 데서는 p 자신)으로 갔으면 다른 시작점도 본다
      if (!s.free || shy || Math.abs(z - flat) > 0.3 * long) continue;
      // 자유 곡면은 되짚기가 비싸다: 삼각형 안쪽이면 첫 시작점으로 넉넉하다
      const w = sub([p[0], p[1], p[2] + flat], a);
      const l = dot(m, m);
      const [be, ga] = [dot(cross(w, sub(c, a)), m) / l, dot(cross(sub(b, a), w), m) / l];
      if (Math.min(be, ga, 1 - be - ga) > 0.05) break;
    }
    return false;
  };
  let cut: Sliced | undefined;
  let turned: ReturnType<typeof cutTurns> | undefined;
  const face = (p: V3): boolean => {
    for (const v of turned!.at(p).values()) if (v) return true;
    return false;
  };
  /** 앞의 물음을 가린 삼각형 */
  let last = -1;
  /** among을 주면 그 부품들만 본다. 가렸으면 last가 가린 삼각형이다(잘린 자리가 가린 것은 빼고) */
  const hidden = (p: V3, own: readonly number[], off: number, among = tris): boolean => {
    if (turned !== undefined && p[2] < top - tol && face(p)) return true;
    ask++;
    const [px, py] = p;
    const z = p[2] + tol;
    // 581차: 하나라도 가리면 가린 것이라 보는 차례는 답과 상관없다. 이웃한 점은 대개 같은 삼각형이 가리니 그것부터(나무가 건네줄 때와 같은 조건으로) 본다
    const o = last * 5;
    if (last >= 0 && among === tris && !(boxes[o]! > px || boxes[o + 2]! < px || boxes[o + 1]! > py || boxes[o + 3]! < py || boxes[o + 4]! < z) && blocks(last, p, own, off)) return true;
    // 자유 곡면은 수백 배 비싸다: 다른 면이 모두 가리지 않을 때만 본다
    const late: number[] = [];
    const now = (i: number): boolean => {
      if (low[i]! > top) return false;
      const x = bodies[triBody[i]!]!;
      if (surfOf(x, x.sh.faceOf[triAt[i]!]!)?.free) late.push(i);
      else if (blocks(i, p, own, off)) {
        last = i;
        return true;
      }
      return false;
    };
    if (among.query(px, py, px, py, z, now)) return true;
    const by = late.find((i) => blocks(i, p, own, off));
    if (by !== undefined) last = by;
    return by !== undefined;
  };

  // ── 선 모으기 ──
  let tracks: Track[] = [];
  let ones = 0;
  const put = (list: readonly Shaped[], own: readonly number[], body: number, soft: boolean): void => {
    const one = ones++;
    for (const s of cut ? list.flatMap((x) => below(x, top, tol)) : list) tracks.push({ off: 0, ...s, own, body, soft, one, id: ++ids });
  };
  const flatten = (c: Curve): Shaped[] => {
    if (c.kind === 'line') {
      const [p, q] = [c.at(0), c.at(1)];
      return lineTrack(p, q, (s) => p[2] + (q[2] - p[2]) * s, tol);
    }
    if (c.kind === 'conic') return conicTracks(c.c!, c.u!, c.v!, Math.min(c.t0, c.t1), Math.max(c.t0, c.t1), thin, tol);
    if (c.kind === 'poly') return polyTrack(c.pts!, tol);
    return splineTracks(c, thin, tol);
  };
  /** 삼각형이 도는 쪽을 바깥으로 본 면의 법선 */
  const outward = (x: Body, f: number, t: number, p: V3): V3 => {
    const a = corner(x, t * 3);
    const m = unit(cross(sub(corner(x, t * 3 + 1), a), sub(corner(x, t * 3 + 2), a)));
    const s = surfOf(x, f);
    if (!s) return m;
    const g = s.at(p).g;
    // 580차: 어느 쪽이 바깥인지는 삼각형이 있는 자리에서 본다. 둥근 모서리에서는 p가 그 삼각형에서 72° 떨어져 있어, 관이 굵어 삼각형이 옆으로 기운 원환에서는 두 면의 답이 갈려 매끈한 이음선이 뾰족한 모서리가 됐다
    const o = s.free ? g : s.at(lerp(lerp(a, corner(x, t * 3 + 1), 0.5), corner(x, t * 3 + 2), 1 / 3)).g;
    return dot(o, m) < 0 ? [-g[0], -g[1], -g[2]] : g;
  };
  /** 양쪽 면이 같은 곡면을 나눠 적은 것인지(평면은 빼고) */
  const oneSurface = (p: Surf | null, q: Surf | null): boolean => {
    if (!p || !q || p.kind !== q.kind || p.free || p.kind === 'plane') return false;
    if (Math.abs(p.r1 - q.r1) > tol && p.kind !== 'cone') return false;
    if (p.kind === 'sphere') return len(sub(p.o, q.o)) <= tol;
    if (len(cross(p.a, q.a)) > 1e-4) return false;
    const w = sub(q.o, p.o);
    const h = dot(w, p.a);
    if (len(along(w, p.a, -h)) > tol) return false;
    if (p.kind === 'cone') return Math.abs(p.r2 - q.r2 * Math.sign(dot(p.a, q.a))) < 1e-4 && Math.abs(p.r1 + Math.tan(p.r2) * h - q.r1) <= tol;
    return p.kind !== 'torus' || (Math.abs(h) <= tol && Math.abs(p.r2 - q.r2) <= tol);
  };
  /** 부품 하나의 선들 */
  function tracksOf(x: Body, bi: number): Track[] {
    tracks = [];
    const T = x.part.edges;
    const { sh } = x;
    if (T && x.part.mesh.edges)
      for (let e = 0; e < T.kinds.length; e++) {
        if (sh.twin[e]) continue;
        const c = curveOf(x, e);
        if (!c) continue;
        const [f, g] = [sh.faces[e * 2]!, sh.faces[e * 2 + 1]!];
        const own = [f, g].filter((v) => v >= 0).map((v) => x.base + v);
        let soft = false;
        if (f >= 0 && g >= 0 && !sh.many[e]) {
          const spots = [0.2, 0.5, 0.8].map((s) => c.at(c.t0 + (c.t1 - c.t0) * s));
          const pairs = spots.map((p) => [outward(x, f, sh.tris[e * 2]!, p), outward(x, g, sh.tris[e * 2 + 1]!, p)] as const);
          soft = pairs.every(([p, q]) => dot(p, q) > 0 && len(cross(p, q)) <= SMOOTH) && !pairs.every(([p]) => Math.abs(p[2]) <= 1e-3);
          if (soft && oneSurface(surfOf(x, f), surfOf(x, g))) continue;
        }
        put(c.kind === 'line' ? flatten(c) : flatten(c).map((s) => (s.flat ? { ...s, rim: true } : s)), own, bi, soft);
      }
    // 모서리 표에 없는 테두리는 화면 변 그대로
    for (let i = 0; i < sh.side.length; i++) {
      if (sh.side[i] !== -2) continue;
      const [p, q] = [corner(x, i), corner(x, i - (i % 3) + ((i + 1) % 3))];
      put(flatten({ kind: 'line', t0: 0, t1: 1, at: (t) => lerp(p, q, t), d: () => sub(q, p), of: (j) => j }), [x.base + sh.faceOf[Math.floor(i / 3)]!], bi, false);
    }
    contours(x, bi);
    return tracks;
  }

  // ── 둥근 면의 윤곽선 ──
  function contours(x: Body, bi: number): void {
    const { sh } = x;
    const I = x.part.mesh.indices;
    const N = sh.spots;
    const gz = new Float64Array(N);
    const seen = new Int32Array(N).fill(-1);
    const spotAt = (i: number): number => sh.spot[I ? I[i]! : i]!;
    const nf = x.part.faces ? x.part.faces.kinds.length : 1;
    for (let t0 = 0, f = 0; f < nf; f++) {
      const from = t0;
      while (t0 < sh.faceOf.length && sh.faceOf[t0] === f) t0++;
      if (t0 === from) continue;
      const s = surfOf(x, f);
      if (!s) {
        creases(x, bi, f, from, t0);
        continue;
      }
      if (s.kind === 'plane' || (s.kind === 'cylinder' && Math.hypot(s.a[0], s.a[1]) * s.r1 < thin)) continue;
      const long = Math.max(...[0, 1, 2].map((k) => len(sub(corner(x, from * 3 + k), corner(x, from * 3 + ((k + 1) % 3))))));
      const bend = s.kind === 'torus' ? s.r2 : s.kind === 'cone' ? Math.max(tol, long) : s.free ? long * 3 : s.r1;
      /** 이보다 작으면 보는 방향에 직각인 것으로(곡면을 따라 tol만큼 옮긴 몫) */
      const band = Math.min(0.01, Math.max(tol / bend, 1e-9));
      const crease = s.held && I ? foldLines(x, bi, f, s, from, t0) : null;
      /** 꺾임 선 위의 꼭짓점은 쪽마다 다르다: 그물 꼭짓점 번호 → 그쪽 법선의 깊이 몫 */
      const sided = new Map<number, number>();
      if (crease?.keys.size)
        for (let i = from * 3; i < t0 * 3; i++) {
          const v = I ? I[i]! : i;
          if (!crease.spots.has(spotAt(i)) || sided.has(v)) continue;
          const p = corner(x, i);
          sided.set(v, lockOf(x, Math.floor(i / 3), s).at(p).g[2]);
        }
      const deep = (i: number): number => sided.get(I ? I[i]! : i) ?? gz[spotAt(i)]!;
      const creased = (key: number): boolean => crease !== null && crease.keys.has(key);
      for (let i = from * 3; i < t0 * 3; i++) {
        const v = spotAt(i);
        if (seen[v] === f || crease?.spots.has(v)) continue;
        seen[v] = f;
        gz[v] = s.at(corner(x, i)).g[2];
      }
      /** 변 위에서 법선이 보는 방향에 직각인 점. at은 그 꼭짓점(꼭짓점에 꼭 놓였을 때) */
      type Stop = { p: V3; at: number };
      const stops = new Map<number, Stop>();
      const stopOf = (i: number, j: number, code: number): Stop => {
        const key = wayOf(i, j);
        let q = stops.get(key);
        if (q) return q;
        const [ih, il] = deep(i) > band ? [i, j] : [j, i];
        const [hi, lo] = [deep(ih), deep(il)];
        if (Math.abs(lo) <= band) q = { p: corner(x, il), at: spotAt(il) };
        else {
          q = { p: lerp(corner(x, ih), corner(x, il), hi / (hi - lo)), at: -1 };
          // 꺾임 선에 닿는 끝은 이 삼각형 쪽 법선으로
          const own = crease?.keys.size ? lockOf(x, Math.floor(i / 3), s) : s;
          if (key >= N * N) {
            const [p, r] = [corner(x, ih), corner(x, il)];
            const line = crease!.keys.get(key % (N * N));
            const [w0, w1] = line ? (spotAt(ih) < spotAt(il) ? [line.a, line.b] : [line.b, line.a]) : [0, 1];
            const at = line?.at ?? ((v: number) => lerp(p, r, v));
            const hint: Near = { uv: null };
            q.p = at(root((v) => own.at(at(v), hint).g[2], w0, w1));
          }
          const c = code >= 0 ? curveOf(x, sh.edgeOf[code >> 1]!) : null;
          if (c) {
            const k = (code >> 1) - x.part.edges!.segStart[sh.edgeOf[code >> 1]!]!;
            const hint: Near = { uv: null };
            const look = (w: number): number => own.at(c.at(w), hint).g[2];
            const [ta, tb] = [c.of(k), c.of(k + 1)];
            if (look(ta) * look(tb) < 0) q.p = c.at(root(look, ta, tb, s.free ? 40 : 52));
          }
        }
        stops.set(key, q);
        return q;
      };
      /** 변의 열쇠. 꺾임 선은 두 쪽의 윤곽선이 이어지지 않으니 쪽마다 다르다 */
      const wayOf = (i: number, j: number): number => {
        const [u, v] = [spotAt(i), spotAt(j)];
        const key = u < v ? u * N + v : v * N + u;
        return creased(key) ? key + N * N * (u < v ? 1 : 2) : key;
      };
      // 앞을 보는 쪽(up)에서 나가 들어오는 차례로 삼각형을 잇는다
      const next = new Map<number, { a: Stop; b: Stop; to: number; rim: boolean }>();
      const ends = new Set<number>();
      for (let t = from; t < t0; t++) {
        const v = [0, 1, 2].map((k) => spotAt(t * 3 + k)) as V3;
        if (v[0] === v[1] || v[1] === v[2] || v[2] === v[0]) continue;
        let [a, b, ka, kb]: [Stop | null, Stop | null, number, number] = [null, null, 0, 0];
        for (let k = 0; k < 3; k++) {
          const [i, j] = [t * 3 + k, t * 3 + ((k + 1) % 3)];
          const up = deep(i) > band;
          if (up === deep(j) > band) continue;
          const stop = stopOf(i, j, sh.side[i]!);
          const key = wayOf(i, j);
          if (up) [a, ka] = [stop, key];
          else [b, kb] = [stop, key];
        }
        if (!a || !b) continue;
        // 윤곽선이 면의 테두리를 따라가면 그 모서리가 이미 선이다
        const rim = a.at >= 0 && b.at >= 0 && a.at !== b.at && [0, 1, 2].some((k) => (sh.side[t * 3 + k] !== -1 || wayOf(t * 3 + k, t * 3 + ((k + 1) % 3)) >= N * N) && [v[k], v[(k + 1) % 3]].includes(a!.at) && [v[k], v[(k + 1) % 3]].includes(b!.at));
        next.set(ka, { a, b, to: kb, rim });
        ends.add(kb);
      }
      const runs: { pts: V3[]; closed: boolean }[] = [];
      const walk = (start: number, closed: boolean): void => {
        let pts: V3[] = [];
        const first = runs.length;
        let whole = closed;
        const flush = (): void => {
          if (pts.length > 1) runs.push({ pts, closed: false });
          pts = [];
        };
        for (let k = start, q = next.get(k); q; q = next.get(k)) {
          next.delete(k);
          k = q.to;
          if (q.rim) {
            flush();
            whole = false;
            continue;
          }
          if (!pts.length) pts.push(q.a.p);
          if (len(sub(q.b.p, pts[pts.length - 1]!)) > tol * 1e-2) pts.push(q.b.p);
        }
        flush();
        if (whole && runs.length === first + 1) runs[first]!.closed = true;
        // 닫힌 길이 중간에서 끊겼으면 처음과 끝을 잇는다
        else if (closed && runs.length > first + 1 && len(sub(runs[runs.length - 1]!.pts.slice(-1)[0]!, runs[first]!.pts[0]!)) <= tol * 1e-2) {
          const last = runs.pop()!;
          runs[first]!.pts = [...last.pts, ...runs[first]!.pts.slice(1)];
        }
      };
      for (const k of [...next.keys()]) if (next.has(k) && !ends.has(k)) walk(k, false);
      for (const k of [...next.keys()]) if (next.has(k)) walk(k, true);
      for (const r of runs) put(contour(s, r.pts, r.closed), [x.base + f], bi, false);
    }
  }
  /**
   * 자유 곡면이 안에서 꺾인 선(파일의 모서리는 아니지만 뾰족하다): 그물이 두 쪽 꼭짓점을 따로 낸 안쪽 변을 이어 곡면의 매개변수 선으로 그린다.
   * 그 변의 열쇠와 꼭짓점들을 돌려준다
   */
  function foldLines(x: Body, bi: number, f: number, s: Surf, from: number, to: number): { keys: Map<number, FoldEdge | null>; spots: Set<number> } {
    const { spot, spots: N, side } = x.sh;
    const I = x.part.mesh.indices!;
    const half = new Map<number, [a: number, b: number, t: number]>();
    /** 그물 꼭짓점 번호 → 그쪽 토막의 법선 */
    const facing = new Map<number, V3>();
    const normal = (v: number, t: number): V3 => {
      let g = facing.get(v);
      if (!g) facing.set(v, (g = lockOf(x, t, s).at([x.V[v * 3]!, x.V[v * 3 + 1]!, x.V[v * 3 + 2]!]).g));
      return g;
    };
    const keys = new Map<number, FoldEdge | null>();
    const spots = new Set<number>();
    const next = new Map<number, number[]>();
    const place = new Map<number, V3>();
    for (let i = from * 3; i < to * 3; i++) {
      if (side[i] !== -1) continue;
      const j = i - (i % 3) + ((i + 1) % 3);
      const [a, b] = [I[i]!, I[j]!];
      const [u, v] = [spot[a]!, spot[b]!];
      if (u === v) continue;
      const key = u < v ? u * N + v : v * N + u;
      const was = half.get(key);
      const now: [number, number, number] = [...(u < v ? ([a, b] as const) : ([b, a] as const)), Math.floor(i / 3)];
      half.set(key, now);
      if (!was || was[0] === now[0] || was[1] === now[1]) continue;
      // 두 끝 가운데 하나라도 2° 넘게 꺾였을 때
      if (![0, 1].some((k) => dot(normal(was[k]!, was[2]), normal(now[k]!, now[2])) < 0.9994)) continue;
      keys.set(key, null);
      for (const [p, q, c] of [[u, v, i], [v, u, j]] as const) {
        spots.add(p);
        place.set(p, corner(x, c));
        const list = next.get(p);
        if (list) list.push(q);
        else next.set(p, [q]);
      }
    }
    const left = new Set(keys.keys());
    // 그물이 꺾임 선을 살짝 비껴 지나 끊긴 자리: 면 안에서 끊긴 두 끝이 그 사이의 꼭짓점 하나를 함께 이웃하면 잇는다.
    // 그 꼭짓점은 두 끝 사이 길이의 0.3 안에 있어야 한다(지름이 그 길이인 구멍의 둘레는 0.35보다 멀다)
    const tips = new Set<number>();
    for (const [p, list] of next) if (list.length === 1) tips.add(p);
    for (let i = from * 3; tips.size > 1 && i < to * 3; i++) if (side[i] !== -1) for (const c of [i, i - (i % 3) + ((i + 1) % 3)]) tips.delete(spot[I[c]!]!);
    const beside = new Map<number, { at: number; tips: Set<number> }>();
    for (let i = from * 3; tips.size > 1 && i < to * 3; i++) {
      const j = i - (i % 3) + ((i + 1) % 3);
      for (const [a, b] of [[i, j], [j, i]] as const) {
        const [u, v] = [spot[I[a]!]!, spot[I[b]!]!];
        if (u === v || !tips.has(u)) continue;
        const near = beside.get(v);
        if (near) near.tips.add(u);
        else beside.set(v, { at: b, tips: new Set([u]) });
      }
    }
    for (const { at, tips: ends } of beside.values())
      for (const p of ends)
        for (const q of ends) {
          if (p >= q || !tips.has(p) || !tips.has(q)) continue;
          const [a, c] = [place.get(p)!, sub(place.get(q)!, place.get(p)!)];
          const w = sub(corner(x, at), a);
          const l2 = dot(c, c);
          if (len(cross(w, c)) > 0.3 * l2 || Math.abs(dot(w, c) - l2 / 2) > 0.35 * l2 || next.get(p)!.includes(q)) continue;
          next.get(p)!.push(q);
          next.get(q)!.push(p);
          left.add(p * N + q);
          tips.delete(p);
          tips.delete(q);
        }
    const walk = (a: number, b: number): void => {
      const pts = [place.get(a)!];
      const path = [a];
      for (let p = a, q = b; ; ) {
        left.delete(p < q ? p * N + q : q * N + p);
        pts.push(place.get(q)!);
        path.push(q);
        const on = next.get(q)!;
        const r = on.length === 2 ? (on[0] === p ? on[1]! : on[0]!) : -1;
        if (r < 0 || !left.has(q < r ? q * N + r : r * N + q)) break;
        [p, q] = [q, r];
      }
      const line = s.fold?.(pts) ?? null;
      const step = line ? Math.abs(line.ws[line.ws.length - 1]! - line.ws[0]!) * 1e-6 : 0;
      const d = (w: number): V3 => sub(line!.at(w + step), line!.at(w - step)).map((v) => v / (2 * step)) as V3;
      for (let i = 1; line && i < path.length; i++) {
        const [p, q, v, w] = [path[i - 1]!, path[i]!, line.ws[i - 1]!, line.ws[i]!];
        const key = p < q ? p * N + q : q * N + p;
        if (keys.has(key)) keys.set(key, p < q ? { at: line.at, d, a: v, b: w } : { at: line.at, d, a: w, b: v });
      }
      put(line ? foldTrack(pts, line) : polyTrack(pts, tol, 'bent'), [x.base + f], bi, false);
    };
    for (const [p, list] of next) if (list.length !== 2) for (const q of list) if (left.has(p < q ? p * N + q : q * N + p)) walk(p, q);
    for (const key of keys.keys()) if (left.has(key)) walk(Math.floor(key / N), key % N);
    for (let i = from * 3; i < to * 3; i++) {
      const [u, v] = [spot[I[i]!]!, spot[I[i - (i % 3) + ((i + 1) % 3)]!]!];
      const e = keys.get(u < v ? u * N + v : v * N + u);
      if (e) x.folds.set(i, u < v ? e : { ...e, a: e.b, b: e.a });
    }
    return { keys, spots };
  }
  /** 꺾임 선: 곧은 선 · 원호는 그 꼴로, 그 밖은 매개변수 선을 스플라인으로 맞춘다 */
  function foldTrack(pts: V3[], { at, ws }: FoldLine): Shaped[] {
    const [a, b] = [pts[0]!, pts[pts.length - 1]!];
    const m = ws.length - 1;
    const closed = m > 1 && a === b;
    // 그물의 점 사이도 본다
    const all = ws.flatMap((w, i) => (i ? [at((w + ws[i - 1]!) / 2), at(w)] : [at(w)]));
    const dir = unit(sub(b, a));
    if (!closed && all.every((p) => len(cross(sub(p, a), dir)) <= thin)) return lineTrack(a, b, (w) => a[2] + (b[2] - a[2]) * w, tol);
    const [p, q, r] = [0, 1, 2].map((k) => all[Math.floor((k * (all.length - 1)) / 3)]!) as [V3, V3, V3];
    const [e, g] = [sub(q, p), sub(r, p)];
    const n = cross(e, g);
    const nn = dot(n, n);
    if (nn > 0) {
      const [ee, gg] = [dot(e, e), dot(g, g)];
      const c = along(p, cross(along(g.map((v) => v * ee) as V3, e, -gg), n), 1 / (2 * nn));
      const R = len(sub(p, c));
      const [e1, e2] = [unit(sub(p, c)), cross(unit(n), unit(sub(p, c)))];
      if (all.every((v) => Math.abs(len(sub(v, c)) - R) <= thin && Math.abs(dot(sub(v, c), n)) <= thin * Math.sqrt(nn))) {
        const angle = (v: V3): number => Math.atan2(dot(sub(v, c), e2), dot(sub(v, c), e1));
        const turn = all.slice(1).reduce((v, w, i) => v + near0(angle(w) - angle(all[i]!)), 0);
        const t1 = closed ? TURN : turn;
        return conicTracks(c, e1.map((v) => v * R) as V3, e2.map((v) => v * R) as V3, Math.min(0, t1), Math.max(0, t1), thin, tol);
      }
    }
    const h = (Math.abs(ws[m]! - ws[0]!) / m) * 1e-4;
    const clamp = (w: number): number => Math.min(Math.max(ws[0]!, ws[m]!), Math.max(Math.min(ws[0]!, ws[m]!), w));
    const tangent = (w: number): P2 => {
      const [v, u] = [at(clamp(w + h)), at(clamp(w - h))];
      const l = d2(u, v) || 1;
      return [(v[0] - u[0]) / l, (v[1] - u[1]) / l];
    };
    const far = Math.abs(ws[m]! - ws[0]!) / 4;
    return fitted(at, tangent, ws, (v, w) => foot(at, tangent, v, w, h, far), closed) ?? polyTrack(all, tol, 'bent');
  }
  /** 삼각형 · 다각형 면: 앞뒤가 바뀌는 변과 30° 넘게 꺾인 변(파일에 모서리가 없다) */
  function creases(x: Body, bi: number, f: number, from: number, to: number): void {
    const { spot } = x.sh;
    const { indices: I } = x.part.mesh;
    const half = new Map<number, V3>();
    const N = x.sh.spots;
    for (let t = from; t < to; t++) {
      const c = [corner(x, t * 3), corner(x, t * 3 + 1), corner(x, t * 3 + 2)] as const;
      const g = unit(cross(sub(c[1], c[0]), sub(c[2], c[0])));
      for (let k = 0; k < 3; k++) {
        if (x.sh.side[t * 3 + k] !== -1) continue;
        const [i, j] = [t * 3 + k, t * 3 + ((k + 1) % 3)];
        const [u, v] = [spot[I ? I[i]! : i]!, spot[I ? I[j]! : j]!];
        if (u === v) continue;
        const key = u < v ? u * N + v : v * N + u;
        const h = half.get(key);
        half.set(key, g);
        if (!h || (h[2] * g[2] > 0 && dot(h, g) > 0.866) || len(cross(h, g)) < 1e-3) continue;
        const [p, q] = [c[k]!, c[(k + 1) % 3]!];
        put(lineTrack(p, q, (s) => p[2] + (q[2] - p[2]) * s, tol), [x.base + f], bi, false);
      }
    }
  }
  /** 면 하나의 윤곽선 길(그물에서 이은 점들 — 두 끝은 정확하다) → 선 */
  function contour(s: Surf, pts: V3[], closed: boolean): Shaped[] {
    const [a, b] = [pts[0]!, pts[pts.length - 1]!];
    const line = (p: V3, q: V3): Shaped[] => lineTrack(p, q, (w) => p[2] + (q[2] - p[2]) * w, tol);
    const z: V3 = [0, 0, 1];
    /** 평면(중심 c, 축 e1 · e2, 반지름 r) 위의 원호: 길이 돈 만큼 */
    const arc = (c: V3, e1: V3, e2: V3, r: number, path: readonly V3[], round: boolean): Shaped[] => {
      const angle = (p: V3): number => Math.atan2(dot(sub(p, c), e2), dot(sub(p, c), e1));
      const t0 = angle(path[0]!);
      const all = path.slice(1).reduce((v, p, i) => v + near0(angle(p) - angle(path[i]!)), 0);
      const t1 = round ? t0 + TURN : t0 + all;
      return conicTracks(c, e1.map((v) => v * r) as V3, e2.map((v) => v * r) as V3, Math.min(t0, t1), Math.max(t0, t1), thin, tol);
    };
    if (s.kind === 'cylinder') {
      const e = unit(cross(s.a, z));
      const on = along(s.o, e, s.r1 * Math.sign(dot(sub(a, s.o), e)));
      const at = (p: V3): V3 => along(on, s.a, dot(sub(p, on), s.a));
      return line(at(a), at(b));
    }
    if (s.kind === 'sphere') return arc(s.o, [1, 0, 0], [0, 1, 0], s.r1, pts, closed);
    if (s.kind === 'cone') {
      const k = Math.tan(s.r2);
      const apex = along(s.o, s.a, -s.r1 / k);
      const m = Math.hypot(s.a[0], s.a[1]);
      const e1 = unit(along(z, s.a, -s.a[2]));
      const e2 = cross(s.a, e1);
      const c = (k * s.a[2]) / m;
      if (!(Math.abs(c) < 1)) return [];
      const ray = (w: number): V3 => along(s.a, along(e1.map((v) => v * c) as V3, e2, w * Math.sqrt(1 - c * c)), k);
      const wayOf = (p: V3): number => Math.sign(dot(sub(p, s.o), e2));
      const at = (p: V3, w: number): V3 => along(apex, ray(w), dot(sub(p, apex), s.a));
      const tip = (p: V3): boolean => len(sub(p, apex)) <= tol;
      const [wa, wb] = [tip(a) ? 0 : wayOf(a), tip(b) ? 0 : wayOf(b)];
      if (!wa && !wb) return [];
      if (wa && wb && wa !== wb) return [...line(at(a, wa), apex), ...line(apex, at(b, wb))];
      return line(wa ? at(a, wa) : apex, wb ? at(b, wb) : apex);
    }
    if (s.kind === 'torus') {
      const flat = Math.hypot(s.a[0], s.a[1]);
      if (flat * (Math.abs(s.r1) + s.r2) < thin) {
        const r = Math.hypot(a[0] - s.o[0], a[1] - s.o[1]);
        const e1 = unit(cross(s.a, [1, 0, 0]));
        const big = Math.abs(r - (s.r1 + s.r2)) < Math.abs(r - Math.abs(s.r1 - s.r2)) ? s.r1 + s.r2 : Math.abs(s.r1 - s.r2);
        return arc(s.o, e1, cross(s.a, e1), big, pts, closed);
      }
      if (Math.abs(s.a[2]) * (Math.abs(s.r1) + s.r2) < thin) return sideTorus(s, pts, closed, arc);
      const made = torusTracks(s, pts, closed);
      if (made) return made;
    }
    const whole = freeTracks(s.held?.(pts) ?? s, pts, closed);
    if (whole) return whole;
    const parts = s.split?.(pts, closed);
    if (!parts) return freeTracks(s.held?.(pts) ?? s, pts, closed, true)!;
    return [...parts.runs.flatMap((r) => freeTracks(r.s, r.pts, false, true)!), ...parts.joins.flatMap((j) => foldTrack(j.pts, j.line))];
  }
  /** 축에 직각인 쪽에서 본 원환: 양 옆의 관 단면 원과 위아래 끝의 원(옆에서 보아 곧은 선). 둘이 만나는 데서 가른다 */
  function sideTorus(s: Surf, pts: V3[], closed: boolean, arc: (c: V3, e1: V3, e2: V3, r: number, path: readonly V3[], round: boolean) => Shaped[]): Shaped[] {
    const e = unit(cross(s.a, [0, 0, 1]));
    /** 옆 원(부호 있는 1)인지, 끝 원(2)인지와 그 점 */
    const on = (p: V3): number => {
      const w = sub(p, s.o);
      const h = dot(w, s.a);
      const x = dot(w, e);
      const rho = Math.hypot(x, w[2]);
      // 끝 원 위에서는 |h| = r2, 옆 원 위에서는 z = 0
      return Math.abs(w[2]) / (rho || 1) < (s.r2 - Math.abs(h)) / s.r2 + 1e-7 ? 1 : 2;
    };
    const kinds = (list: readonly V3[]): number[] => list.slice(1).map((p, i) => on(lerp(list[i]!, p, 0.5)));
    let path = pts;
    let mids = kinds(path);
    // 닫힌 길은 두 원이 만나는 데서 시작한다
    const from = closed ? mids.findIndex((k, i) => i > 0 && k !== mids[i - 1]) : -1;
    if (from > 0) {
      path = [...pts.slice(from, -1), ...pts.slice(0, from + 1)];
      mids = kinds(path);
    }
    const meets = (p: V3): V3 => {
      const w = sub(p, s.o);
      return along(along(s.o, e, Math.sign(dot(w, e)) * s.r1), s.a, Math.sign(dot(w, s.a)) * s.r2);
    };
    const out: Shaped[] = [];
    for (let i = 0; i < mids.length; ) {
      let j = i;
      while (j < mids.length && mids[j] === mids[i]) j++;
      const run = path.slice(i, j + 1);
      if (i || from > 0) run[0] = meets(run[0]!);
      if (j < mids.length || from > 0) run[run.length - 1] = meets(run[run.length - 1]!);
      const way = (d: V3): number => Math.sign(run.reduce((v, p) => v + dot(sub(p, s.o), d), 0));
      const round = closed && from <= 0;
      if (mids[i] === 1) out.push(...arc(along(s.o, e, way(e) * s.r1), e, s.a, s.r2, run, round));
      else out.push(...arc(along(s.o, s.a, way(s.a) * s.r2), e, [0, 0, 1], Math.abs(s.r1), run, round));
      i = j;
    }
    return out;
  }
  /** 비스듬히 본 원환의 윤곽선: 축 둘레 각 u마다 관 위의 자리가 닫힌 식으로 정해진다 */
  function torusTracks(s: Surf, pts: V3[], closed: boolean): Shaped[] | null {
    const az = s.a[2];
    const e1 = unit(cross(s.a, [0, 0, 1]));
    const e2 = cross(s.a, e1);
    const e = (u: number): V3 => along(e1.map((v) => v * Math.cos(u)) as V3, e2, Math.sin(u));
    // 길이 관의 바깥쪽인지 안쪽인지
    let side = 0;
    for (const p of pts) {
      const w = sub(p, s.o);
      side += (len(along(w, s.a, -dot(w, s.a))) - s.r1) * Math.sign(az);
    }
    const way = side < 0 ? -1 : 1;
    const at = (u: number): V3 => {
      const q = e(u);
      const l = Math.hypot(az, q[2]) * way;
      return along(along(s.o, q, s.r1 + (s.r2 * az) / l), s.a, (-s.r2 * q[2]) / l);
    };
    const angle = (p: V3): number => {
      const w = sub(p, s.o);
      return Math.atan2(dot(w, e2), dot(w, e1));
    };
    const us = [angle(pts[0]!)];
    for (let i = 1; i < pts.length; i++) us.push(us[i - 1]! + near0(angle(pts[i]!) - us[i - 1]!));
    if (closed) us[us.length - 1] = us[0]! + TURN * (Math.sign(us[us.length - 1]! - us[0]!) || 1);
    const [u0, u1] = [us[0]!, us[us.length - 1]!];
    const steps = Math.max(2, Math.ceil(Math.abs(u1 - u0) / (Math.PI / 24)));
    const marks = Array.from({ length: steps + 1 }, (_, i) => u0 + ((u1 - u0) * i) / steps);
    const tangent = (u: number): P2 => heading(s.at(at(u)).g);
    return fitted(at, tangent, marks, (p, u) => foot(at, tangent, p, u, 1e-5, 1), closed);
  }
  /** 매개변수 곡선에서 2D 점 p에 가까운 점: 접선 쪽 어긋남이 0인 자리(뉴턴법). 다 좁히지 못해도 곡선 위의 점이라 거리는 넉넉한 쪽이다 */
  function foot(at: (u: number) => V3 | null, tangent: (u: number) => P2, p: V3, u: number, h: number, far: number): V3 | null {
    let best = at(u);
    for (let i = 0, w = u; i < 12 && best; i++) {
      const [q, r, l] = [at(w), at(w + h), at(w - h)];
      if (!q || !r || !l) break;
      if (d2(q, p) < d2(best, p)) best = q;
      const t = tangent(w);
      const slope = ((r[0] - l[0]) * t[0] + (r[1] - l[1]) * t[1]) / (2 * h);
      if (!(Math.abs(slope) > 1e-9 * size)) break;
      const go = ((q[0] - p[0]) * t[0] + (q[1] - p[1]) * t[1]) / slope;
      if (Math.abs(go) > far || Math.abs(go) < h * 1e-6) break;
      w -= go;
    }
    return best;
  }
  /** 자유 곡면의 윤곽선(rough면 맞추지 못할 때 null 대신 꺾은선): 이웃한 두 점 사이의 자리에서 곡면 위 · 법선이 직각인 점을 뉴턴법으로 */
  function freeTracks(s: Surf, raw: V3[], closed: boolean, rough = false): Shaped[] | null {
    const long = raw.slice(1).reduce((v, p, i) => Math.max(v, len(sub(p, raw[i]!))), 0);
    const settle = (p: V3, c: V3): V3 | null => {
      const hint: Near = { uv: null };
      let q = p;
      for (let i = 0; i < 24; i++) {
        const { d, g } = s.at(q, hint);
        q = along(q, g, -d);
        const e2 = [g[1], -g[0], 0] as V3;
        const l = Math.hypot(e2[0], e2[1]);
        if (l < 1e-3) return null;
        const e = unit(e2);
        const deep = cross(e, g);
        const h = long * 1e-4;
        // 토막 끝 밖에서는 법선이 바뀌지 않으니 안쪽으로 잰다
        const rate = (v: V3): number => {
          const out = s.at(along(q, v, h), hint).g[2];
          if (!hint.edge) return (out - g[2]) / h;
          const back = s.at(along(q, v, -h), hint).g[2];
          return Math.abs(g[2] - back) > Math.abs(out - g[2]) ? (g[2] - back) / h : (out - g[2]) / h;
        };
        const [j11, j12, j21, j22] = [rate(deep), rate(e), dot(deep, c), dot(e, c)];
        const [r1, r2] = [-g[2], dot(sub(p, q), c)];
        const det = j11 * j22 - j12 * j21;
        if (!(Math.abs(det) > 1e-9 / size)) return null;
        const [al, be] = [(r1 * j22 - r2 * j12) / det, (j11 * r2 - j21 * r1) / det];
        const go = Math.hypot(al, be);
        const k = Math.min(1, long / (go || 1));
        q = along(along(q, deep, al * k), e, be * k);
        if (!(len(sub(q, p)) <= long * 2)) return null;
        if (go <= size * 1e-9) {
          const end = s.at(q, hint);
          return along(q, end.g, -end.d);
        }
      }
      return null;
    };
    const m = raw.length - 1;
    const lost = new Set<number>();
    const pts = raw.map((p, i) => {
      if (!closed && (i === 0 || i === m)) return p;
      const [l, r] = [raw[i ? i - 1 : m - 1]!, raw[i === m ? 1 : i + 1]!];
      return settle(p, unit(sub(r, l))) ?? (lost.add(i), p);
    });
    if (closed) pts[m] = pts[0]!;
    // 곧은 윤곽(밀기 곡면의 모선)과 원(회전 곡면)은 그 꼴로
    const [a, b] = [pts[0]!, pts[m]!];
    const dir = unit(sub(b, a));
    if (!closed && pts.every((p) => len(cross(sub(p, a), dir)) <= thin)) return lineTrack(a, b, (w) => a[2] + (b[2] - a[2]) * w, tol);
    const round = circleOf(pts, closed);
    if (round) return round;
    const at = (w: number): V3 | null => {
      const u = closed && w > m ? w - m : w;
      const i = Math.min(m - 1, Math.max(0, Math.floor(u)));
      const [p, q] = [pts[i]!, pts[i + 1]!];
      if (u === i) return p;
      if (u === i + 1) return q;
      return settle(lerp(p, q, u - i), unit(sub(q, p)));
    };
    let bad = false;
    const sure = once((u): V3 => at(u) ?? ((bad = true), pts[Math.floor(u) % m]!));
    const tangent = once((u): P2 => heading(s.at(sure(u)).g));
    const made = fitted(sure, tangent, Array.from({ length: m + 1 }, (_, i) => i), (p, u, t) => settle(p, [t[0], t[1], 0]) ?? foot(at, tangent, p, u, 1e-4, 1), closed);
    if (!bad && made) return made;
    // 내려 앉힐 데가 없는 점(그물이 테두리 곁에서 튄 것)과 제자리로 돌아온 점은 빼고 한 번 더
    const kept = pts.filter((p, i) => i === 0 || i === m || (!lost.has(i) && len(sub(p, pts[i - 1]!)) > long * 1e-2 && len(sub(p, a)) > long * 1e-2 && len(sub(p, b)) > long * 1e-2));
    if (lost.size && kept.length < pts.length) {
      const again = freeTracks(s, kept, closed);
      if (again) return again;
    }
    if (!rough) return null;
    // 꺾은선: 곡면에 내린 점을 잇고, 점 사이 세 자리에서 잰 어긋남을 적는다(내리지 못한 자리는 그 토막 길이의 반)
    let off = 0;
    for (let i = 0; i < m; i++) {
      const [p, q] = [pts[i]!, pts[i + 1]!];
      const l = d2(p, q);
      const t: P2 = [(q[0] - p[0]) / (l || 1), (q[1] - p[1]) / (l || 1)];
      for (const w of [0.25, 0.5, 0.75]) {
        const c = lost.has(i) || lost.has(i + 1) ? null : at(i + w);
        off = Math.max(off, Math.min(l / 2, c ? Math.abs((c[1] - p[1]) * t[0] - (c[0] - p[0]) * t[1]) * 1.1 : Infinity));
      }
    }
    return polyTrack(pts, tol, 'bent', off);
  }
  /** 점들이 화면에 나란한 한 원 위에 있으면 그 원호 */
  function circleOf(pts: readonly V3[], closed: boolean): Shaped[] | null {
    if (pts.length < 4 || pts.some((p) => Math.abs(p[2] - pts[0]![2]) > thin)) return null;
    const [a, b, c] = [pts[0]!, pts[Math.floor(pts.length / 3)]!, pts[Math.floor((pts.length * 2) / 3)]!];
    const [bx, by, cx, cy] = [b[0] - a[0], b[1] - a[1], c[0] - a[0], c[1] - a[1]];
    const den = 2 * (bx * cy - by * cx);
    if (!(Math.abs(den) > 1e-9 * size * size)) return null;
    const [bb, cc] = [bx * bx + by * by, cx * cx + cy * cy];
    const o: V3 = [a[0] + (cy * bb - by * cc) / den, a[1] + (bx * cc - cx * bb) / den, a[2]];
    const r = d2(a, o);
    if (pts.some((p) => Math.abs(d2(p, o) - r) > thin)) return null;
    const angle = (p: V3): number => Math.atan2(p[1] - o[1], p[0] - o[0]);
    const t0 = angle(a);
    const all = pts.slice(1).reduce((v, p, i) => v + near0(angle(p) - angle(pts[i]!)), 0);
    const t1 = closed ? t0 + TURN : t0 + all;
    return conicTracks(o, [r, 0, 0], [0, r, 0], Math.min(t0, t1), Math.max(t0, t1), thin, tol);
  }
  /**
   * 매개변수 곡선 at(윤곽선 — tangent는 2D 접선 방향, 부호는 상관없다)을 marks의 두 끝 사이에서 3차 스플라인으로. onto는 2D 점에서 곡선까지 내린 발.
   * 뾰족점(접선 방향이 되돌아가는 자리 — 원환을 얕게 볼 때)에서는 스플라인을 나눈다. 끝내 맞지 않으면 null
   */
  function fitted(at: (u: number) => V3, tangent: (u: number) => P2, marks: readonly number[], onto: (p: V3, u: number, t: P2) => V3 | null, closed = false): Shaped[] | null {
    const m = marks.length - 1;
    const span = marks[m]! - marks[0]!;
    const h = (span / m) * 1e-3;
    const clampU = (u: number): number => (span > 0 ? Math.min(marks[m]!, Math.max(marks[0]!, u)) : Math.max(marks[m]!, Math.min(marks[0]!, u)));
    const pace = (u: number): number => {
      const [p, q, t] = [at(clampU(u + h)), at(clampU(u - h)), tangent(u)];
      return (p[0] - q[0]) * t[0] + (p[1] - q[1]) * t[1];
    };
    const mid = marks.slice(1).map((u, i) => (u + marks[i]!) / 2);
    const cuts = [marks[0]!, ...turns(pace, mid, 40)];
    if (closed && cuts.length > 1) {
      // 닫힌 길은 뾰족점에서 시작한다(매개변수는 한 바퀴를 되풀이한다)
      const u = cuts[1]!;
      const after = (w: number): boolean => (w - u) * span > 0;
      return fitted(at, tangent, [u, ...marks.filter(after), ...marks.slice(1).map((w) => w + span).filter((w) => !after(w - span)), u + span], onto);
    }
    cuts.push(marks[m]!);
    const out: Shaped[] = [];
    for (let i = 1; i < cuts.length; i++) {
      const [ua, ub] = [cuts[i - 1]!, cuts[i]!];
      const inner = marks.filter((u) => (u - ua) * (ub - u) > 0);
      const probe = inner[inner.length >> 1] ?? (ua + ub) / 2;
      const way = Math.sign(pace(probe)) || 1;
      const pieces: Bezier[] = [];
      let worst = 0;
      const fit = (u: number, v: number, deep: number): boolean => {
        const [p, q] = [at(u), at(v)];
        const [s, t] = [tangent(u).map((w) => w * way), tangent(v).map((w) => -w * way)] as [P2, P2];
        const c = d2(p, q);
        const turn = Math.PI - Math.abs(Math.atan2(s[0] * t[1] - s[1] * t[0], s[0] * t[0] + s[1] * t[1]));
        const seen = pieces.length;
        const was = worst;
        if (c <= thin) {
          // 점이나 다름없는 토막(뾰족점에 바싹 붙어 시작한 길)
          if (c > size * 1e-12) pieces.push({ ctrl: [[p[0], p[1]], lerp(p, q, 1 / 3).slice(0, 2) as P2, lerp(p, q, 2 / 3).slice(0, 2) as P2, [q[0], q[1]]], arms: [c / 3, c / 3], z: Array.from({ length: 17 }, (_, i) => p[2] + ((q[2] - p[2]) * i) / 16) });
          return true;
        }
        if (turn < 1.6) {
          const k = c / (3 * Math.cos(turn / 4) ** 2);
          let arms: P2 = [k, k];
          for (let r = 0; r < 5; r++) {
            const ctrl: [P2, P2, P2, P2] = [[p[0], p[1]], [p[0] + s[0] * arms[0], p[1] + s[1] * arms[0]], [q[0] + t[0] * arms[1], q[1] + t[1] * arms[1]], [q[0], q[1]]];
            let off = 0;
            const z = [p[2]];
            let [aa, ab, bb, ar, br] = [0, 0, 0, 0, 0];
            for (let i = 1; i < 16 && off < Infinity; i++) {
              const w = i / 16;
              const x = bezierAt(ctrl, w);
              const d = bezierSlope(ctrl, w);
              const l = Math.hypot(d[0], d[1]) || 1;
              const e: P2 = [d[0] / l, d[1] / l];
              const foot = onto([x[0], x[1], z[i - 1]!], u + (v - u) * w, e);
              if (!foot || d2(foot, x) > c) {
                off = Infinity;
                break;
              }
              z.push(foot[2]);
              const miss = (x[0] - foot[0]) * -e[1] + (x[1] - foot[1]) * e[0];
              off = Math.max(off, d2(foot, x));
              const [da, db] = [3 * w * (1 - w) ** 2 * (-e[1] * s[0] + e[0] * s[1]), 3 * w * w * (1 - w) * (-e[1] * t[0] + e[0] * t[1])];
              [aa, ab, bb, ar, br] = [aa + da * da, ab + da * db, bb + db * db, ar + da * miss, br + db * miss];
            }
            if (off <= FIT * mm) {
              worst = Math.max(worst, off);
              pieces.push({ ctrl, arms, z: [...z, q[2]] });
              return true;
            }
            const det = aa * bb - ab * ab;
            if (off > FIT * mm * 300 || !(det > 1e-9 * aa * bb)) break;
            arms = [arms[0] - (bb * ar - ab * br) / det, arms[1] - (aa * br - ab * ar) / det];
            if (!arms.every((w) => w > k * 0.3 && w < k * 3)) break;
          }
        }
        pieces.length = seen;
        worst = was;
        if (deep > 22) return false;
        const half = (u + v) / 2;
        return fit(u, half, deep + 1) && fit(half, v, deep + 1);
      };
      const n0 = marks.filter((u) => (u - ua) * (ub - u) > 0).length;
      // 한 번에 크게 돌지 않게 표본 여섯마다 시작한다
      const parts = Math.max(1, Math.ceil((n0 + 1) / 6));
      for (let k = 0; k < parts; k++) if (!fit(ua + ((ub - ua) * k) / parts, ua + ((ub - ua) * (k + 1)) / parts, 0)) return null;
      // 재어 본 열다섯 자리 사이에서 조금 더 벌어질 수 있는 몫까지(561차 단면과 같은 여유)
      if (pieces.length) out.push(bezierTrack(pieces, worst * 1.1));
    }
    return out;
  }

  /** 선 t에서 2D 점 p에 가장 가까운 매개변수(tol 안이 아니면 null). from은 시작할 자리(NaN이면 표본에서) */
  function nearest(t: Track, p: readonly number[], from: number): number | null {
    let w = from;
    if (Number.isNaN(w)) {
      let best = Infinity;
      for (const s of [t.lo, ...t.marks, t.hi]) {
        const d = d2(t.at(s), p);
        if (d < best) [best, w] = [d, s];
      }
    }
    for (let i = 0; i < 24; i++) {
      const [q, d] = [t.at(w), t.d(w)];
      const go = ((p[0]! - q[0]) * d[0] + (p[1]! - q[1]) * d[1]) / (d[0] * d[0] + d[1] * d[1] || 1);
      const was = w;
      w = Math.min(t.hi, Math.max(t.lo, w + go));
      if (Math.abs(w - was) <= (t.hi - t.lo) * 1e-12) break;
    }
    return d2(t.at(w), p) <= tol ? w : null;
  }

  // ── 현과 그 나무 ──
  let kept: Track[] = [];
  let cTrack = new Int32Array(0);
  let cFrom = new Float64Array(0);
  let cTo = new Float64Array(0);
  let cPts = new Float64Array(0);
  let cBox = new Float32Array(0);
  let lines = new Boxes(cBox);
  /** 선을 현으로 나눈 점들 */
  function chainOf(t: Track): NonNullable<Track['chain']> {
    const n = t.flat ? Math.min(200, Math.ceil(d2(t.at(t.lo), t.at(t.hi)) / step)) : 0;
    if (t.chain?.n === n) return t.chain;
    const at = [t.lo, ...(t.flat ? Array.from({ length: n }, (_, k) => t.lo + ((t.hi - t.lo) * k) / n).slice(1) : t.marks), t.hi];
    const pts = at.flatMap((w) => t.at(w));
    t.chain = { n, at, pts, box: [Infinity, Infinity, -Infinity, -Infinity] };
    const { box } = t.chain;
    const all: number[] = [];
    chordBoxes(t, all);
    all.forEach((v, i) => {
      const k = i % 5;
      if (k < 4) box[k] = k < 2 ? Math.min(box[k]!, v) : Math.max(box[k]!, v);
    });
    return t.chain;
  }
  /** 현마다의 상자(휜 만큼 넓힌 것)를 다섯 칸씩 out의 o번째 칸부터 */
  function chordBoxes({ flat, chain }: Pick<Track, 'flat' | 'chain'>, out: Float32Array | number[], o = 0): void {
    const { pts } = chain!;
    for (let i = 3; i < pts.length; i += 3, o += 5) {
      const [ax, ay, bx, by] = [pts[i - 3]!, pts[i - 2]!, pts[i]!, pts[i + 1]!];
      const more = tol + slack + (flat ? 0 : BOW * Math.hypot(bx - ax, by - ay));
      out[o] = Math.min(ax, bx) - more;
      out[o + 1] = Math.min(ay, by) - more;
      out[o + 2] = Math.max(ax, bx) + more;
      out[o + 3] = Math.max(ay, by) + more;
      out[o + 4] = 0;
    }
  }
  let splits: number[][] = [];
  /** 이어 쓸 때: 나누는 자리마다 어느 선이나 부품 때문인지 */
  let causes: number[][] = [];
  /** 앞 그림과 나누는 자리가 달라진 선 */
  let changed = new Uint8Array(0);
  const mark = (i: number, t: number, who: number): void => {
    if (!(t > kept[i]!.lo && t < kept[i]!.hi)) return;
    changed[i] = 1;
    splits[i]!.push(t);
    if (long) causes[i]!.push(who);
  };
  /** 두 현이 놓인 곡선이 만나는 자리 */
  const meet = (c: number, k: number): void => {
    const [i, j] = [cTrack[c]!, cTrack[k]!];
    const [p, q] = [kept[i]!, kept[j]!];
    const [a0, a1, b0, b1] = [cFrom[c]!, cTo[c]!, cFrom[k]!, cTo[k]!];
    const [ax, ay, bx, by] = [cPts[c * 6]!, cPts[c * 6 + 1]!, cPts[k * 6]!, cPts[k * 6 + 1]!];
    const [ux, uy, vx, vy] = [cPts[c * 6 + 3]! - ax, cPts[c * 6 + 4]! - ay, cPts[k * 6 + 3]! - bx, cPts[k * 6 + 4]! - by];
    const det = ux * vy - uy * vx;
    const scale = Math.hypot(ux, uy) * Math.hypot(vx, vy);
    const cut = Math.abs(det) > 1e-9 * scale ? [((bx - ax) * vy - (by - ay) * vx) / det, ((bx - ax) * uy - (by - ay) * ux) / det] : null;
    if (p.flat && q.flat) {
      if (cut && cut.every((w) => w >= -1e-9 && w <= 1 + 1e-9)) {
        mark(i, a0 + (a1 - a0) * cut[0]!, q.id);
        mark(j, b0 + (b1 - b0) * cut[1]!, p.id);
      }
      return;
    }
    const clamp = (w: number): number => Math.min(1, Math.max(0, w));
    const starts: P2[] = cut && cut.every((w) => w > -0.5 && w < 1.5) ? [[clamp(cut[0]!), clamp(cut[1]!)]] : [];
    // 거의 스치며 두 번 만나는 곡선: 두 현의 양 끝에서도 시작한다
    if (!cut || Math.abs(det) < 0.35 * scale)
      for (const w of [0, 1]) {
        const g = clamp(((ax + ux * w - bx) * vx + (ay + uy * w - by) * vy) / (vx * vx + vy * vy || 1));
        starts.push([w, g]);
      }
    for (const [sa, sb] of starts) {
      let [s, t] = [a0 + (a1 - a0) * sa, b0 + (b1 - b0) * sb];
      const [ws, wt] = [a1 - a0, b1 - b0];
      let ok = false;
      for (let r = 0; r < 24; r++) {
        const [P, Q, D, F] = [p.at(s), q.at(t), p.d(s), q.d(t)];
        const [ex, ey] = [Q[0] - P[0], Q[1] - P[1]];
        const dd = D[1] * F[0] - D[0] * F[1];
        if (!(Math.abs(dd) > 1e-7 * Math.hypot(D[0], D[1]) * Math.hypot(F[0], F[1]))) break;
        const ds = (F[0] * ey - F[1] * ex) / dd;
        const dt = (D[0] * ey - D[1] * ex) / dd;
        const k1 = Math.min(1, Math.abs((0.6 * ws) / (ds || 1e-300)), Math.abs((0.6 * wt) / (dt || 1e-300)));
        s += ds * k1;
        t += dt * k1;
        if (Math.abs(s - (a0 + a1) / 2) > ws * 1.2 || Math.abs(t - (b0 + b1) / 2) > wt * 1.2) break;
        if (Math.abs(ds) <= ws * 1e-10 && Math.abs(dt) <= wt * 1e-10) {
          ok = true;
          break;
        }
      }
      if (!ok || s < p.lo || s > p.hi || t < q.lo || t > q.hi || d2(p.at(s), q.at(t)) > tol) continue;
      mark(i, s, q.id);
      mark(j, t, p.id);
    }
  };
  /** 면마다 마지막으로 견준 현(면의 식은 삼각형과 상관없으니, 삼각형 수십 개로 나뉜 구멍도 현마다 한 번이면 된다 — 581차) */
  let probed = new Int32Array(0);
  function pierce(c: number, among: Pick<Boxes, 'query'>): void {
    const o = c * 5;
    const i = cTrack[c]!;
    const t = kept[i]!;
    const [a, b] = [[cPts[c * 6]!, cPts[c * 6 + 1]!, cPts[c * 6 + 2]!] as V3, [cPts[c * 6 + 3]!, cPts[c * 6 + 4]!, cPts[c * 6 + 5]!] as V3];
    const more = tol + (t.flat ? 0 : BOW * len(sub(a, b)));
    const [zl, zh] = [Math.min(a[2], b[2]) - more, Math.max(a[2], b[2]) + more];
    among.query(cBox[o]!, cBox[o + 1]!, cBox[o + 2]!, cBox[o + 3]!, zl, (k) => {
      if (triBody[k] === t.body || low[k]! > zh) return;
      const x = bodies[triBody[k]!]!;
      const face = x.sh.faceOf[triAt[k]!]!;
      const s = surfOf(x, face);
      const [w0, w1] = [cFrom[c]!, cTo[c]!];
      if (s && !s.free) {
        if (probed[x.base + face] === c) return;
        probed[x.base + face] = c;
      }
      let f = (w: number): number => s!.at(t.at(w)).d;
      if (!s || s.free) {
        const p = corner(x, triAt[k]! * 3);
        const m = cross(sub(corner(x, triAt[k]! * 3 + 1), p), sub(corner(x, triAt[k]! * 3 + 2), p));
        const l = len(m) || 1;
        f = (w) => dot(sub(t.at(w), p), m) / l;
      }
      if (s?.free) {
        // 자유 곡면은 삼각형 평면과 만나는 자리로 넉넉하다(보임 · 숨음은 토막 안에서 다시 잰다)
        if (f(w0) * f(w1) < 0) mark(i, root(f, w0, w1, 40), -x.id);
        return;
      }
      // 현 안에서 들어갔다 나오는 것까지: 넷으로 나눠 부호를 본다
      let from = w0;
      let was = f(from);
      for (let q = 1; q <= 4; q++) {
        const to = w0 + ((w1 - w0) * q) / 4;
        const now = f(to);
        if (was * now < 0) mark(i, root(f, from, to, 48), -x.id);
        [from, was] = [to, now];
      }
    });
  }
  /** 고른 선들의 현만 담은 나무 */
  function chordsOf(on: Uint8Array): { tree: Boxes; at: number[] } {
    const at: number[] = [];
    cTrack.forEach((i, c) => on[i] && at.push(c));
    const box = new Float32Array(at.length * 5);
    at.forEach((c, k) => box.set(cBox.subarray(c * 5, c * 5 + 5), k * 5));
    return { tree: new Boxes(box), at };
  }
  /** 2D 점 p를 지나는 다른 선(i는 빼고)과 그 자리. some을 주면 그 현들만 본다 */
  function onto(p: V3, i: number, visit: (j: number, w: number) => void, some?: { tree: Boxes; at: readonly number[] }): void {
    (some?.tree ?? lines).query(p[0], p[1], p[0], p[1], -1, (m) => {
      const k = some ? some.at[m]! : m;
      const j = cTrack[k]!;
      if (j === i) return;
      const [ax, ay, bx, by] = [cPts[k * 6]!, cPts[k * 6 + 1]!, cPts[k * 6 + 3]!, cPts[k * 6 + 4]!];
      const g = Math.min(1, Math.max(0, ((p[0] - ax) * (bx - ax) + (p[1] - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2 || 1)));
      const w = nearest(kept[j]!, p, cFrom[k]! + (cTo[k]! - cFrom[k]!) * g);
      if (w !== null) visit(j, w);
    });
  }
  // ── 겹쳐 놓이는 토막은 하나만 ──
  /** 선마다 [끝 매개변수, 가름]의 차례 */
  let states: { to: number; kind: number }[][] = [];
  const stateAt = (j: number, w: number): number => {
    const s = states[j]!;
    let [l, r] = [0, s.length - 1];
    while (l < r) {
      const m = (l + r) >> 1;
      if (s[m]!.to < w) l = m + 1;
      else r = m;
    }
    return s[l]!.kind;
  };
  function covered(i: number, a: number, b: number, kind: number): boolean {
    const t = kept[i]!;
    const p = t.at((a + b) / 2);
    const rest = [0.1, 0.9].map((w) => t.at(a + (b - a) * w));
    return lines.query(p[0], p[1], p[0], p[1], -1, (k) => {
      const j = cTrack[k]!;
      if (j === i) return;
      const o = kept[j]!;
      const w = nearest(o, p, (cFrom[k]! + cTo[k]!) / 2);
      if (w === null || w < cFrom[k]! - (cTo[k]! - cFrom[k]!) * 0.01 || w > cTo[k]! + (cTo[k]! - cFrom[k]!) * 0.01) return;
      const mine = stateAt(j, w);
      if (mine > kind || (mine === kind && j > i) || (o.soft && mine === HIDDEN)) return;
      const [d, e] = [t.d((a + b) / 2), o.d(w)];
      if (Math.abs(d[0] * e[1] - d[1] * e[0]) > 0.02 * Math.hypot(d[0], d[1]) * Math.hypot(e[0], e[1])) return;
      return rest.every((q) => nearest(o, q, w) !== null || nearest(o, q, NaN) !== null);
    });
  }
  /** 자리마다 보이는 부품을 묻는 길 */
  function frontOf(parts: readonly CutPart[]): Front {
    const [ox, oy] = [ref![0], ref![1]];
    /** 온 그림의 삼각형을 한 나무에 담은 것(처음부터 셈할 때의 나무) */
    let plain: Boxes | undefined;
    /** 부품이 몇 번째인지 → bodies의 차례 */
    const nth = new Map(parts.map((x, i) => [x, i]));
    const which = bodies.map((x) => nth.get(x.part)!);
    const seat = new Map(which.map((k, i) => [k, i]));
    /** 평면마다 테두리의 곡선을 잘게 나눈 토막들(보는 틀의 x0 · y0 · x1 · y1) */
    const rims = new Map<number, number[]>();
    /**
     * 삼각형 t가 놓인 평면이 정말 그 점까지 가는지. 가림 셈(inside)은 휜 테두리에 닿은 삼각형만 식으로 보아, 테두리의 꼭짓점에만 닿은 삼각형은 현과 호 사이의 실금(지름 7의 구멍에서 0.01 mm)까지 면으로 친다.
     * 여기서는 테두리 전체를 가로질러 센다. 왼쪽으로 센 것과 오른쪽으로 센 것이 다르면 테두리가 닫히지 않은 것이라 묻지 않는다
     */
    const holds = (body: number, t: number, px: number, py: number): boolean => {
      const x = bodies[body]!;
      const f = x.sh.faceOf[t]!;
      const E = x.part.edges;
      if (!E || kindOf(x, f) !== 'plane') return true;
      let rim = rims.get(x.base + f);
      if (!rim) {
        rims.set(x.base + f, (rim = []));
        for (let e = 0; e < E.kinds.length; e++) {
          const sides = [x.sh.faces[e * 2]!, x.sh.faces[e * 2 + 1]!];
          const c = !x.sh.twin[e] && sides.includes(f) && sides[0] !== sides[1] ? curveOf(x, e) : null;
          if (!c) continue;
          const fine = c.kind === 'line' ? 1 : 16;
          for (let j = 0; j < E.segStart[e + 1]! - E.segStart[e]!; j++) {
            const [a, b] = [c.of(j), c.of(j + 1)];
            for (let q = 0; q < fine; q++) for (const u of [q, q + 1]) rim.push(...c.at(a + ((b - a) * u) / fine).slice(0, 2));
          }
        }
      }
      let [left, right] = [0, 0];
      for (let i = 0; i < rim.length; i += 4) {
        const ay = rim[i + 1]!;
        const by = rim[i + 3]!;
        if (ay <= py === by <= py) continue;
        if (rim[i]! + ((rim[i + 2]! - rim[i]!) * (py - ay)) / (by - ay) > px) right ^= 1;
        else left ^= 1;
      }
      return left !== right || left === 1;
    };
    /** 점(원점을 옮긴 좌표)에서 맨 앞의 것이 부품 mine 하나인지. z는 어림한 깊이 */
    const alone = (px: number, py: number, mine: number, z: number): boolean => {
      // 잘린 자리면 그 윤곽의 부품이다
      const on = [...(turned?.at([px, py, 0]) ?? [])].flatMap(([k, v]) => (v ? [cut!.bodies[k]!.part] : []));
      if (on.length) return on.length === 1 && on[0] === which[mine];
      /** 깊이 h보다 앞에 그런 부품의 면이 있는지 */
      const over = (h: number, is: (body: number) => boolean, real?: (i: number) => boolean): boolean => {
        const p: V3 = [px, py, h];
        ask++;
        return tris.query(px, py, px, py, h + tol, (i) => low[i]! <= top && is(triBody[i]!) && blocks(i, p, [], 0) && (!real || real(i)));
      };
      const only = (h: number, gap: number): boolean => over(h - gap, (b) => b === mine, (i) => holds(mine, triAt[i]!, px, py)) && !over(h - gap, (b) => b !== mine);
      const every = (): boolean => true;
      if (!over(z + 4 * tol, every) && only(z, 4 * tol)) return true;
      // 화면 삼각형이 곡면에서 벗어난 데: 맨 앞의 깊이를 반씩 좁혀 찾는다
      let [a, b] = [lo[2] - size * 1e-3 - 9 * tol, Math.min(hi[2], top) + size * 1e-3 + 9 * tol];
      if (!over(a, every)) return false;
      for (let i = 0; i < 60 && b - a > tol / 4; i++) {
        const m = (a + b) / 2;
        if (over(m, every)) a = m;
        else b = m;
      }
      return only(a, 4 * tol) || only(a, 40 * tol);
    };
    return {
      scan([x0, y0, x1, y1], nx, ny, [i0, j0, i1, j1] = [0, 0, nx, ny]) {
        const w = i1! - i0!;
        const own = new Int32Array(w * (j1! - j0!)).fill(-1);
        const z = new Float64Array(own.length).fill(-Infinity);
        const [dx, dy] = [(x1! - x0!) / nx, (y1! - y0!) / ny];
        /** 두 부품이 꼭 같은 깊이에서 겹친 칸과 그 깊이: 나무가 먼저 건넨 것이 이기므로, 그런 것이 맨 앞이면 처음부터 셈할 때의 나무로 다시 본다 */
        const ties: number[] = [];
        const draw = (tree: Pick<Boxes, 'query'>): boolean =>
          tree.query(x0! + i0! * dx - ox, y0! + j0! * dy - oy, x0! + i1! * dx - ox, y0! + j1! * dy - oy, -Infinity, (i) => {
            if (low[i]! > top) return;
            const { V, part } = bodies[triBody[i]!]!;
            const I = part.mesh.indices;
            const t = triAt[i]! * 3;
            const a = (I ? I[t]! : t) * 3;
            const b = (I ? I[t + 1]! : t + 1) * 3;
            const c = (I ? I[t + 2]! : t + 2) * 3;
            // 칸의 가운데가 정수인 좌표로
            const ax = (V[a]! + ox - x0!) / dx - 0.5;
            const ay = (V[a + 1]! + oy - y0!) / dy - 0.5;
            const az = V[a + 2]!;
            const bx = (V[b]! + ox - x0!) / dx - 0.5;
            const by = (V[b + 1]! + oy - y0!) / dy - 0.5;
            const bz = V[b + 2]!;
            const cx = (V[c]! + ox - x0!) / dx - 0.5;
            const cy = (V[c + 1]! + oy - y0!) / dy - 0.5;
            const cz = V[c + 2]!;
            const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
            if (Math.abs(area) < 1e-9) return;
            const zu = ((bz - az) * (cy - ay) - (cz - az) * (by - ay)) / area;
            const zv = ((cz - az) * (bx - ax) - (bz - az) * (cx - ax)) / area;
            const who = which[triBody[i]!]!;
            const last = Math.min(j1! - 1, Math.floor(Math.max(ay, by, cy)));
            for (let j = Math.max(j0!, Math.ceil(Math.min(ay, by, cy))); j <= last; j++) {
              let from = Infinity;
              let to = -Infinity;
              for (let k = 0; k < 3; k++) {
                const px = k === 0 ? ax : k === 1 ? bx : cx;
                const py = k === 0 ? ay : k === 1 ? by : cy;
                const qx = k === 0 ? bx : k === 1 ? cx : ax;
                const qy = k === 0 ? by : k === 1 ? cy : ay;
                if (py > j === qy > j && py !== j && qy !== j) continue;
                const u = py === qy ? px : px + ((qx - px) * (j - py)) / (qy - py);
                const v = py === qy ? qx : u;
                from = Math.min(from, u, v);
                to = Math.max(to, u, v);
              }
              const end = Math.min(i1! - 1, Math.floor(to));
              for (let k = Math.max(i0!, Math.ceil(from)); k <= end; k++) {
                const h = az + zu * (k - ax) + zv * (j - ay);
                const c = (j - j0!) * w + k - i0!;
                if (!(h < top - tol && h >= z[c]!)) continue;
                if (h > z[c]!) {
                  z[c] = h;
                  own[c] = who;
                } else if (long && own[c] !== who) ties.push(c, h);
              }
            }
          });
        if (dx > 0 && dy > 0) draw(tris);
        if (ties.some((h, k) => k % 2 && z[ties[k - 1]!] === h)) {
          own.fill(-1);
          z.fill(-Infinity);
          draw((plain ??= new Boxes(Float32Array.from(bodies.flatMap((x) => Array.from(boxesOf(x).boxes))))));
        }
        // 자른 자리는 자른 부품의 것이다(바로 뒤에 붙은 부품의 면과 깊이가 같다). 둘이 겹쳐 잘린 데는 어느 것도 아니다
        for (let j = j0!; turned && j < j1!; j++) {
          const by = new Int32Array(nx).fill(-1);
          turned.row(y0! - oy + (j + 0.5) * dy, (body, from, to) => {
            const { part } = cut!.bodies[body]!;
            for (let k = Math.max(0, Math.ceil((from + ox - x0!) / dx - 0.5)); k <= Math.min(nx - 1, Math.floor((to + ox - x0!) / dx - 0.5)); k++) by[k] = by[k] === -1 || by[k] === part ? part : -2;
          });
          by.forEach((part, k) => {
            const c = (j - j0!) * w + k - i0!;
            if (part !== -1 && k >= i0! && k < i1!) [own[c], z[c]] = [Math.max(-1, part), top];
          });
        }
        return { own, z };
      },
      sure(x, y, part, z) {
        const mine = seat.get(part);
        if (mine === undefined) return false;
        // 파일의 반올림만큼 옆도 그 부품이어야 한다: 반지름이 같은 구멍들의 테두리에서는 아래 판이 실금처럼 비친다
        return [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].every(([u, v]) => alone(x - ox + 2 * tol * u!, y - oy + 2 * tol * v!, mine, z));
      },
      slice(part) {
        const out: { p: P2; clear: number }[] = [];
        const own = cut?.bodies.findIndex((b) => b.part === part) ?? -1;
        if (own < 0) return out;
        const ys = cut!.bodies[own]!.loops.flatMap((l) => l.segs.flatMap((s) => extremes(s).map((q) => q[1])));
        const [y0, y1] = [ys.reduce((m, v) => Math.min(m, v), Infinity), ys.reduce((m, v) => Math.max(m, v), -Infinity)];
        for (let j = 0; j < ROWS; j++) {
          const y = y0 + ((y1 - y0) * (j + 0.5)) / ROWS;
          turned!.row(y - oy, (body, from, to) => {
            if (body === own) out.push({ p: [(from + to) / 2 + ox, y], clear: Math.min(to - from, (y1 - y0) / ROWS) / 2 });
          });
        }
        return out;
      },
      reach(part) {
        const x = bodies[seat.get(part) ?? -1];
        return x ? [x.lo[0] + ox, x.lo[1] + oy, x.hi[0] + ox, x.hi[1] + oy] : null;
      },
      open(from, to) {
        const [p, q] = [from, to].map((v) => sub(eye(v), ref!)) as [V3, V3];
        const l = d2(p, q);
        if (l <= 4 * tol) return [];
        const at = (t: number): V3 => lerp(p, q, t);
        const way: P2 = [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
        /** 직선에서 벗어난 거리와, 직선 위의 자리(0 ~ 1) */
        const off = (r: readonly number[]): number => (r[0]! - p[0]) * way[1] - (r[1]! - p[1]) * way[0];
        const spot = (r: readonly number[]): number => ((r[0]! - p[0]) * way[0] + (r[1]! - p[1]) * way[1]) / l;
        const cuts = [0, 1];
        const add = (t: number): void => {
          if (t > 0 && t < 1) cuts.push(t);
        };
        const n = Math.min(200, Math.ceil(l / step));
        for (let i = 0; i < n; i++) {
          const [u, v] = [i / n, (i + 1) / n];
          const [a, b] = [at(u), at(v)];
          const box = [Math.min(a[0], b[0]) - tol, Math.min(a[1], b[1]) - tol, Math.max(a[0], b[0]) + tol, Math.max(a[1], b[1]) + tol] as const;
          // 그려진 선을 건너는 데와, 그 위에서 끝나는 선
          lines.query(...box, -1, (k) => {
            const o = kept[cTrack[k]!]!;
            const f = (w: number): number => off(o.at(w));
            const ws = [0, 1, 2, 3, 4].map((j) => cFrom[k]! + ((cTo[k]! - cFrom[k]!) * j) / 4);
            for (let j = 1; j < 5; j++) if (f(ws[j - 1]!) * f(ws[j]!) < 0) add(spot(o.at(root(f, ws[j - 1]!, ws[j]!, 40))));
            for (const w of [ws[0]!, ws[4]!]) if (Math.abs(f(w)) <= tol) add(spot(o.at(w)));
          });
          // 면을 뚫는 데
          const [zl, zh] = [Math.min(a[2], b[2]) - tol, Math.max(a[2], b[2]) + tol];
          tris.query(...box, zl, (k) => {
            if (low[k]! > zh) return;
            const x = bodies[triBody[k]!]!;
            const c = corner(x, triAt[k]! * 3);
            const m = unit(cross(sub(corner(x, triAt[k]! * 3 + 1), c), sub(corner(x, triAt[k]! * 3 + 2), c)));
            const s = surfOf(x, x.sh.faceOf[triAt[k]!]!);
            const f = (t: number): number => (s && !s.free ? s.at(at(t)).d : dot(sub(at(t), c), m));
            for (let j = 0; j < 4; j++) {
              const [s0, s1] = [u + ((v - u) * j) / 4, u + ((v - u) * (j + 1)) / 4];
              if (f(s0) * f(s1) < 0) add(root(f, s0, s1, 48));
            }
          });
        }
        const list = Float64Array.from(cuts).sort((a, b) => a - b);
        const see = (t: number): boolean => {
          const r = at(t);
          if (hidden(r, [], 0)) return false;
          return !lines.query(r[0], r[1], r[0], r[1], -1, (k) => {
            const j = cTrack[k]!;
            const w = nearest(kept[j]!, r, (cFrom[k]! + cTo[k]!) / 2);
            if (w === null || stateAt(j, w) !== VISIBLE) return false;
            const d = kept[j]!.d(w);
            return Math.abs(d[0] * way[1] - d[1] * way[0]) <= 0.02 * Math.hypot(d[0], d[1]);
          });
        };
        const out: [number, number][] = [];
        const put = (s: number, t: number): void => {
          const last = out[out.length - 1];
          if (last && (s - last[1]) * l <= 2 * tol) last[1] = t;
          else out.push([s, t]);
        };
        for (let i = 1; i < list.length; i++) {
          const [a, b] = [list[i - 1]!, list[i]!];
          if ((b - a) * l <= tol) continue;
          const spots = [0.13, 0.5, 0.87].map((w) => a + (b - a) * w);
          const got = spots.map(see);
          let from = a;
          // 셋이 다르면 놓친 만남이 있는 것이다
          for (let k = 1; k < 3; k++) {
            if (got[k] === got[k - 1]) continue;
            let [s, t] = [spots[k - 1]!, spots[k]!];
            while ((t - s) * l > tol) {
              const m = (s + t) / 2;
              if (see(m) === got[k - 1]) s = m;
              else t = m;
            }
            if (got[k - 1]) put(from, (s + t) / 2);
            from = (s + t) / 2;
          }
          if (got[2]) put(from, b);
        }
        return out.filter(([s, t]) => (t - s) * l > 4 * tol).map(([s, t]) => [s, t].map((w): P2 => [at(w)[0] + ox, at(w)[1] + oy]) as [P2, P2]);
      },
    };
  }

  /** 다시 만든 선이 앞 그림의 것과 꼭 같은지 */
  const twin = (t: Track, o: Track): boolean =>
    t.flat === o.flat && t.lo === o.lo && t.hi === o.hi && t.soft === o.soft && t.off === o.off && t.marks.length === o.marks.length && t.own.join() === o.own.join() && [0, 0.37, 1].every((w) => [t.at, o.at].map((at) => at(t.lo + (t.hi - t.lo) * w)).every((p, _, [q]) => p.every((v, k) => v === q![k])));

  return (parts, progress = () => undefined, sliced, looks, whose, still) => {
    if (!parts.length) return null;
    page++;
    // ── 부품을 보는 틀로 ──
    const [was, had] = [{ ref, tol }, new Map(bodies.map((x) => [x.part.mesh, x]))];
    const seats: { part: CutPart; M: number[]; cols: V3[]; from: V3 }[] = [];
    for (const part of parts) {
      const { mesh } = part;
      if (!mesh.positions.length) continue;
      const m = mesh.matrix ?? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
      const cols = [0, 4, 8].map((k) => eye([m[k]!, m[k + 1]!, m[k + 2]!]));
      const M = [0, 1, 2].flatMap((r) => cols.map((c) => c[r]!));
      const o = mesh.origin ?? [0, 0, 0];
      seats.push({ part, M, cols, from: eye([m[12]!, m[13]!, m[14]!]).map((v, r) => v + M[r * 3]! * o[0]! + M[r * 3 + 1]! * o[1]! + M[r * 3 + 2]! * o[2]!) as V3 });
    }
    ref = seats[0]?.from ?? null;
    if (!long || !was.ref || !ref || ref.some((v, r) => v !== was.ref![r])) had.clear();
    /** 자리가 그대로인 부품의 번호. 나머지의 곡면은 놓아준다 */
    const stays = new Set(seats.flatMap(({ part }) => had.get(part.mesh)?.id ?? []));
    const many = (x: Body): number => (x.part.faces ? x.part.faces.kinds.length : 1);
    for (const x of bodies) if (!stays.has(x.id)) surfs.fill(undefined, x.base, x.base + many(x));
    surfs.length = bodies.reduce((m, x) => (stays.has(x.id) ? Math.max(m, x.base + many(x)) : m), 0);
    bodies = [];
    lo = [Infinity, Infinity, Infinity];
    hi = [-Infinity, -Infinity, -Infinity];
    let total = 0;
    let reach = 0;
    for (const { part, M, cols, from } of seats) {
      const { positions: P } = part.mesh;
      let x = had.get(part.mesh);
      if (x) {
        // 한 그림에 같은 그물이 두 번 들면 뒤의 것은 새로
        had.delete(part.mesh);
        x.part = part;
      } else {
        let sh = shapes.get(P);
        if (!sh) shapes.set(P, (sh = shapeOf(part)));
        const b = sub(from, ref!);
        const V = new Float64Array(P.length);
        const [low, high]: [V3, V3] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
        for (let i = 0; i < P.length; i += 3)
          for (let r = 0; r < 3; r++) {
            const v = M[r * 3]! * P[i]! + M[r * 3 + 1]! * P[i + 1]! + M[r * 3 + 2]! * P[i + 2]! + b[r]!;
            V[i + r] = v;
            if (v < low[r]!) low[r] = v;
            if (v > high[r]!) high[r] = v;
          }
        const k = Math.cbrt(Math.abs(dot(cross(cols[0]!, cols[1]!), cols[2]!)));
        let far = 0;
        for (let i = 0; i < P.length; i++) far = Math.max(far, Math.abs(P[i]!) * k);
        x = { part, sh, M, b, k, V, base: surfs.length, curves: new Map(), locks: new Map(), ways: new Map(), folds: new Map(), id: ++ids, born: page, lo: low, hi: high, far, net: null, from: 0, tracks: null };
      }
      for (const r of [0, 1, 2]) [lo[r], hi[r]] = [Math.min(lo[r]!, x.lo[r]!), Math.max(hi[r]!, x.hi[r]!)];
      if (!(x.k > 0)) continue;
      reach = Math.max(reach, x.far);
      bodies.push(x);
      surfs.length = Math.max(surfs.length, x.base + many(x));
      total += x.sh.faceOf.length;
    }
    if (!bodies.length) return null;
    size = len(sub(hi, lo));
    tol = Math.max(Math.min(ROUNDING * mm, size * 2e-5), Math.max(reach, size) * 3e-7);
    thin = tol * 5e-3;
    cut = sliced;
    top = cut ? cut.depth - ref![2] : Infinity;
    step = size / 100;
    slack = size * 3e-7;
    /** 여유가 달라졌으면 그것으로 만든 것을 모두 다시 만든다 */
    const old = new Map<Body, Track[]>();
    if (tol !== was.tol)
      for (const x of bodies) {
        if (x.tracks) old.set(x, x.tracks);
        for (const m of [x.curves, x.locks, x.ways, x.folds]) m.clear();
        x.net = x.tracks = null;
        surfs.fill(undefined, x.base, x.base + many(x));
      }
    // ── 삼각형 나무 ──
    [triBody, triAt] = [new Uint32Array(total), new Uint32Array(total)];
    [boxes, low] = [new Float32Array(total * 5), new Float32Array(total)];
    let nt = 0;
    bodies.forEach((x, bi) => {
      const own = x.net ?? boxesOf(x);
      if (long) x.net ??= { ...own, tree: new Boxes(own.boxes) };
      boxes.set(own.boxes, nt * 5);
      low.set(own.low, nt);
      x.from = nt;
      for (let t = 0; t < own.low.length; t++, nt++) [triBody[nt], triAt[nt]] = [bi, t];
    });
    tris = long ? new Nets(bodies) : new Boxes(boxes);
    /** 새로 놓이거나 옮긴 부품들 */
    const fresh = new Nets(long && stays.size ? bodies.filter((x) => x.born === page) : []);
    [asked, met, last] = [new Int32Array(surfs.length), [], -1];
    turned = cut && cutTurns(cut.bodies, ref!, tol);

    // ── 선 모으기 ──
    const all: Track[] = [];
    // 자른 윤곽을 맨 먼저: 앞뒤로 꼭 겹치는 선은 앞의 것만 남는다
    for (const { loops } of cut?.bodies ?? [])
      for (const { segs } of loops) for (const s of segs) for (const x of edgeTrack(slide(s, -ref![0], -ref![1]), top, thin, tol)) all.push({ off: 0, ...x, own: [], body: -1, soft: false, one: ones++, edge: true, id: ++ids });
    bodies.forEach((x, bi) => {
      const list = (x.tracks ??= tracksOf(x, bi));
      old.get(x)?.forEach((o, i) => {
        const t = list[i];
        if (t && twin(t, o)) [t.id, t.past] = [o.id, o.past];
      });
      for (const t of list) {
        t.body = bi;
        all.push(t);
      }
    });
    progress(2, 10);

    // ── 앞뒤로 꼭 겹치는 선은 앞의 것만 ──
    const before = kept;
    kept = [];
    {
      const cell = tol * 8;
      /** 양 끝과 가운데가 같은 선들의 kept 번호 */
      const by = new Map<string, number[]>();
      for (const t of all) {
        let print = t.print;
        if (!print) {
          const pts = [0, 0.5, 1, 0.13, 0.35, 0.65, 0.87].map((w) => t.at(w === 0.5 ? (t.lo + t.hi) / 2 : w === 1 ? t.hi : t.lo + (t.hi - t.lo) * w));
          const q = (p: V3): string => `${Math.round(p[0] / cell)},${Math.round(p[1] / cell)}`;
          const ends = [q(pts[0]!), q(pts[2]!)];
          print = { key: `${ends[0]! < ends[1]! ? ends.join(':') : ends.reverse().join(':')}:${q(pts[1]!)}`, pts };
          if (long) t.print = print;
        }
        const { key, pts } = print;
        const [, m] = pts as [V3, V3];
        const list = by.get(key);
        const twin = list?.find((i) => {
          const o = kept[i]!;
          const same = pts.map((p) => {
            const w = nearest(o, p, p[0] === m[0] && p[1] === m[1] ? (o.lo + o.hi) / 2 : NaN);
            return w === null ? NaN : o.at(w)[2] - p[2];
          });
          // 한쪽이 끝까지 앞에 있을 때만
          return same.every((z) => z >= -tol) || same.every((z) => z <= tol);
        });
        if (twin !== undefined) {
          const o = kept[twin]!;
          const ahead = o.at((o.lo + o.hi) / 2)[2] - m[2];
          // 같은 깊이면 보통 선이 접선 모서리를 이긴다
          if (ahead < -tol || (ahead <= tol && o.soft && !t.soft)) kept[twin] = t;
          continue;
        }
        if (list) list.push(kept.length);
        else by.set(key, [kept.length]);
        kept.push(t);
      }
    }

    // ── 현으로 나눠 나무에 ──
    const count = kept.reduce((m, t) => m + chainOf(t).at.length - 1, 0);
    [cTrack, cFrom, cTo, cPts, cBox] = [new Int32Array(count), new Float64Array(count), new Float64Array(count), new Float64Array(count * 6), new Float32Array(count * 5)];
    let c0 = 0;
    kept.forEach((t, i) => {
      const { at, pts } = t.chain!;
      for (let k = 1; k < at.length; k++, c0++) {
        cTrack[c0] = i;
        cFrom[c0] = at[k - 1]!;
        cTo[c0] = at[k]!;
        for (let r = 0; r < 6; r++) cPts[c0 * 6 + r] = pts[(k - 1) * 3 + r]!;
      }
      chordBoxes(t, cBox, (c0 - at.length + 1) * 5);
      if (!long) delete t.chain;
    });
    lines = new Boxes(cBox);

    // ── 앞 그림과 같은 선은 만나는 자리를 물려받는다 ──
    splits = kept.map(() => []);
    changed = new Uint8Array(kept.length);
    if (long) causes = kept.map(() => []);
    /** 다시 셈할 선 */
    const anew = new Uint8Array(kept.length).fill(1);
    const calmed = new Set<number>();
    if (stays.size) {
      let nth = -1;
      kept.forEach((t, i) => {
        const p = t.past;
        // 두 선의 차례가 앞 그림과 같아야 셈도 같다
        if (p?.page !== page - 1 || p.n !== t.chain!.n || p.nth <= nth) return;
        nth = p.nth;
        anew[i] = 0;
        calmed.add(t.id);
      });
      for (const id of stays) calmed.add(-id);
      kept.forEach((t, i) => {
        if (anew[i]) return;
        const { at, who } = t.past!;
        const gone = who.some((v) => !calmed.has(v));
        splits[i] = gone ? at.filter((_, k) => calmed.has(who[k]!)) : at.slice();
        causes[i] = gone ? who.filter((v) => calmed.has(v)) : who.slice();
        if (gone) changed[i] = 1;
      });
    }
    /** 다시 셈할 선이거나, 새로 놓인 부품의 상자에 닿는 선 */
    const beside = Uint8Array.from(kept, (t, i) => (anew[i] || fresh.near(...t.chain!.box) ? 1 : 0));
    probed = new Int32Array(surfs.length).fill(-1);
    const every = Math.max(1, Math.ceil(count / 100));
    for (let c = 0; c < count; c++) {
      if (c % every === 0) progress(2 + (2 * c) / count, 10);
      const o = c * 5;
      const i = cTrack[c]!;
      if (!beside[i]) continue;
      const t = kept[i]!;
      if (anew[i]) {
        lines.query(cBox[o]!, cBox[o + 1]!, cBox[o + 2]!, cBox[o + 3]!, -1, (k) => {
          // 둘 다 다시 셈할 것이면 앞의 현에서 한 번만
          if (k <= c && anew[cTrack[k]!]) return;
          // 한 곡선 안에서는 이웃하지 않은 현끼리만(제 몸과 만나는 스플라인)
          if (cTrack[k] === i && (t.flat || k - c < 3 || (cFrom[c] === t.lo && cTo[k] === t.hi))) return;
          if (c < k) meet(c, k);
          else meet(k, c);
        });
      }
      // 다른 부품의 면을 뚫는 자리
      if (bodies.length > 1 && !t.edge && (anew[i] || fresh.near(cBox[o]!, cBox[o + 1]!, cBox[o + 2]!, cBox[o + 3]!))) pierce(c, anew[i] ? tris : fresh);
    }
    // 다른 선 위에 놓인 끝점(겹쳐 놓인 선이 거기서 끝난다)
    const few = stays.size ? chordsOf(anew) : undefined;
    kept.forEach((t, i) => {
      for (const w of [t.lo, t.hi]) onto(t.at(w), i, (j, v) => mark(j, v, t.id), anew[i] ? undefined : few);
    });
    progress(4, 10);

    // ── 토막마다 보임 · 숨음 ──
    /** 가름까지 앞 그림과 같은 선 */
    const still0 = new Uint8Array(kept.length);
    states = kept.map((t, i): { to: number; kind: number }[] => {
      if (i % 64 === 0) progress(4 + (5 * i) / kept.length, 10);
      if (t.edge) return [{ to: t.hi, kind: -1 }];
      const past = t.past?.page === page - 1 ? t.past : undefined;
      /** 나누는 자리가 앞 그림과 같다 */
      const calm = past && !anew[i] && !changed[i] && tol === was.tol ? past : undefined;
      if (calm && !calm.mixed && !beside[i] && calm.by.every((v) => !v || stays.has(v))) {
        t.past = { ...calm, page, nth: i };
        still0[i] = 1;
        return calm.out;
      }
      const speed = (w: number): number => Math.hypot(...t.d(w)) || 1;
      const cuts = calm?.cuts ?? [t.lo];
      if (!calm) {
        const list = Float64Array.from(splits[i]!).sort((p, q) => p - q);
        for (const w of list) if ((w - cuts[cuts.length - 1]!) * speed(w) > 2 * tol) cuts.push(w);
        if (cuts.length > 1 && (t.hi - cuts[cuts.length - 1]!) * speed(t.hi) <= 2 * tol) cuts.pop();
        cuts.push(t.hi);
      }
      const shown = t.soft ? TANGENT : VISIBLE;
      const see = (w: number): number => (hidden(t.at(w), t.own, t.off) ? HIDDEN : shown);
      const same = (t.hi - t.lo) * 1e-9;
      const by: number[] = [];
      let q0 = 0;
      /** 앞 그림에서 before가 가렸던(0이면 보였던) 자리를 다시 본다 */
      const again = (w: number, before: number | undefined): number => {
        let hid = before && stays.has(before) ? before : 0;
        if (!hid) {
          const p = t.at(w);
          if ((before !== 0 || fresh.near(p[0], p[1], p[0], p[1])) && hidden(p, t.own, t.off, before === 0 ? fresh : tris)) hid = bodies[triBody[last]!]!.id;
        }
        by.push(hid);
        return hid ? HIDDEN : shown;
      };
      const out: { to: number; kind: number }[] = [];
      let mixed = false;
      const add = (to: number, kind: number): void => {
        out.push({ to, kind });
      };
      for (let k = 1; k < cuts.length; k++) {
        const [a, b] = [cuts[k - 1]!, cuts[k]!];
        const at = [0.13, 0.5, 0.87].map((w) => a + (b - a) * w);
        let seat = -1;
        if (past) {
          while (q0 < past.cuts.length - 2 && past.cuts[q0 + 1]! <= a + same) q0++;
          if (Math.abs(past.cuts[q0]! - a) <= same && Math.abs(past.cuts[q0 + 1]! - b) <= same) seat = q0 * 3;
        }
        const got = long ? at.map((w, k) => again(w, seat < 0 ? undefined : past!.by[seat + k])) : at.map(see);
        // 셋이 다르면 놓친 만남이 있는 것이다: 바뀌는 자리를 반씩 좁힌다
        for (let q = 1; q < 3; q++) {
          if (got[q] === got[q - 1]) continue;
          mixed = true;
          let [l, r] = [at[q - 1]!, at[q]!];
          while ((r - l) * speed(l) > tol && r - l > (t.hi - t.lo) * 1e-9) {
            const m = (l + r) / 2;
            if (see(m) === got[q - 1]) l = m;
            else r = m;
          }
          add((l + r) / 2, got[q - 1]!);
        }
        add(b, got[2]!);
      }
      if (long) t.past = { page, nth: i, n: t.chain!.n, at: splits[i]!, who: causes[i]!, cuts, by, out, mixed };
      return out;
    });

    // 한 선의 가름이 바뀌는 자리는 거기 겹쳐 놓인 다른 선도 나눈다(그래야 토막마다 겹침을 한 번만 보면 된다)
    const extra: number[][] = kept.map(() => []);
    // 가름이 달라졌거나 새로 온 선, 앞 그림에 있다가 없어진 선의 어느 것에도 닿지 않는 선은 그린 토막도 앞 그림과 같다
    const redo = Uint8Array.from(kept, (t, i) => (still0[i] && t.past!.ink ? 0 : 1));
    if (long && stays.size) {
      const near: number[] = [];
      kept.forEach((t, i) => redo[i] && chordBoxes(t, near, near.length));
      for (const t of before) if (t.past?.page !== page) chordBoxes(t, near, near.length);
      const other = new Boxes(Float32Array.from(near));
      const hits = (x0: number, y0: number, x1: number, y1: number): boolean => other.query(x0, y0, x1, y1, -1, () => true);
      const close = Uint8Array.from(kept, (t, i) => (!redo[i] && hits(...t.chain!.box) ? 1 : 0));
      cTrack.forEach((i, c) => {
        if (close[i] && !redo[i] && hits(cBox[c * 5]!, cBox[c * 5 + 1]!, cBox[c * 5 + 2]!, cBox[c * 5 + 3]!)) redo[i] = 1;
      });
    }
    const part = stays.size ? chordsOf(redo) : undefined;
    states.forEach((list, i) => {
      for (let k = 1; k < list.length; k++) {
        if (list[k]!.kind === list[k - 1]!.kind) continue;
        const p = kept[i]!.at(list[k - 1]!.to);
        onto(p, i, (j, w) => {
          extra[j]!.push(w);
        }, part);
      }
    });
    const drawn: Drawn[] = [];
    const used = new Map<number, { fit: 'fair' | 'bent'; off: number }>();
    /** 단면도: 그려진 선이 놓인 면들 */
    const seen = new Set<number>();
    const order = still && new Map(parts.map((x, i) => [x, i]));
    const calm = order && bodies.map((x) => still(order.get(x.part)!));
    const put = (t: Track, { kind, seg, off }: NonNullable<Past['ink']>[number]): void => {
      if (t.fit) used.set(t.one, { fit: t.fit, off: Math.max(used.get(t.one)?.off ?? 0, off) });
      drawn.push({ kind, seg, ...(calm?.[t.body] ? { still: true as const } : {}) });
    };
    kept.forEach((t, i) => {
      if (t.edge) return;
      if (!redo[i]) {
        for (const x of t.past!.ink!) put(t, x);
        return;
      }
      const ink: Past['ink'] = [];
      let from = t.lo;
      let open: { a: number; b: number; kind: number } | null = null;
      const flush = (): void => {
        if (open && (open.b - open.a) * (Math.hypot(...t.d((open.a + open.b) / 2)) || 1) > 2 * tol) {
          const whole = t.cut(open.a, open.b);
          const kind = open.kind as LineKind;
          for (const seg of cut?.keep ? cut.keep(whole, kind, ref![0], ref![1]) : [whole]) {
            ink.push({ kind, seg, off: t.fit && seg.kind === 'poly' && !t.told ? sagitta(seg.pts).max : t.off });
            put(t, ink[ink.length - 1]!);
            if (cut && !t.rim) for (const f of t.own) seen.add(f);
          }
        }
        open = null;
      };
      const more = Float64Array.from(extra[i]!).sort((p, q) => p - q);
      let next = 0;
      for (const { to: end, kind } of states[i]!)
        while (from < end) {
          const a = from;
          while (next < more.length && more[next]! <= a) next++;
          const to = (from = next < more.length && more[next]! < end ? more[next]! : end);
          // 숨은 접선 모서리와 단면도의 숨은 선은 그리지 않는다
          if (((t.soft || cut) && kind === HIDDEN) || covered(i, a, to, kind)) flush();
          else if (open && open.kind === kind) open.b = to;
          else {
            flush();
            open = { a, b: to, kind };
          }
        }
      flush();
      if (long) t.past!.ink = ink;
    });
    progress(9, 10);
    const [ox, oy] = [ref![0], ref![1]];
    whose?.(frontOf(parts));
    if (!drawn.length) return null;
    const bare = looks?.map(
      (list) =>
        list.filter((q) => {
          const p = sub(eye(q), ref!);
          return p[2] < top + tol && !hidden(p, [], 0);
        }).length / list.length,
    );
    const list = joined(drawn, tol);
    const box: Projection['box'] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const { seg } of list)
      for (const [px, py] of extremes(seg)) {
        box[0] = Math.min(box[0], px);
        box[1] = Math.min(box[1], py);
        box[2] = Math.max(box[2], px);
        box[3] = Math.max(box[3], py);
      }
    const fits = (k: 'fair' | 'bent'): Fits => [...used.values()].reduce((v, x) => (x.fit === k ? { n: v.n + 1, sag: Math.max(v.sag, x.off) } : v), { n: 0, sag: 0 });
    // 옮긴 원점을 세계의 것으로 되돌린다(세 방향을 한 장에 놓을 때 자리를 맞춘다)
    const base = new Map(cut ? bodies.map((x) => [x.part, x.base]) : []);
    return { list: list.map((x) => ({ ...x, seg: slide(x.seg, ox, oy) })), box: [box[0] + ox, box[1] + oy, box[2] + ox, box[3] + oy], fair: fits('fair'), bent: fits('bent'), ...(cut ? { seen: (part, f) => seen.has(base.get(part)! + f) } : {}), ...(bare ? { bare } : {}) };
  }
}

/** 자른 윤곽 한 토막을 자르는 깊이 z에 놓은 선(그리지 않으니 cut은 쓰지 않는다) */
function edgeTrack(s: Seg, z: number, thin: number, tol: number): Shaped[] {
  if (s.kind === 'line') return lineTrack(s.a, s.b, () => z, tol);
  if (s.kind === 'poly') return polyTrack(s.pts.map((p): V3 => [...p, z]), tol);
  if (s.kind === 'conic') return conicTracks([...s.c, z], [...s.u, 0], [...s.v, 0], Math.min(s.t0, s.t1), Math.max(s.t0, s.t1), thin, tol);
  const ev = splineAt(s);
  const [lo, hi] = [s.knots[s.degree]!, s.knots[s.ctrl.length]!];
  const marks = s.knots.slice(s.degree, s.ctrl.length).flatMap((a, i) => {
    const w = (s.knots[s.degree + i + 1]! - a) / 8;
    return w > 0 ? [0, 1, 2, 3, 4, 5, 6, 7].map((k) => a + k * w) : [];
  });
  return [{ flat: false, lo, hi, at: (t) => [...ev(t)[0], z], d: (t) => ev(t)[1], cut: () => s, marks: marks.filter((m) => m > lo) }];
}
/** 2D 스플라인 위의 점과 기울기 */
function splineAt(s: Extract<Seg, { kind: 'spline' }>): (t: number) => [P2, P2] {
  const [ta, tb] = [s.knots[s.degree]!, s.knots[s.ctrl.length]!];
  const ev = bsplineEval({ kind: 'bspline', degree: s.degree, knots: Float64Array.from(s.knots), ctrl: Float64Array.from(s.ctrl.flatMap(([x, y, w]) => [x, y, 0, w])), rational: true, ta, tb, period: 0 });
  return (t) => ev(t).map((v) => [v[0], v[1]]) as [P2, P2];
}
/** 선에서 깊이 top 아래의 토막들. 평면에 놓인(tol 안) 선은 없다 */
function below(s: Shaped, top: number, tol: number): Shaped[] {
  const over = (t: number): number => s.at(t)[2] - top;
  const above = (t: number): boolean => over(t) > -tol;
  const all = [s.lo, ...s.marks, s.hi];
  // 옆에서 보아 납작한 원호는 표시 하나 없이도 평면을 두 번 지난다
  const fine = all.flatMap((b, i) => (i ? [0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1].map((w) => all[i - 1]! + (b - all[i - 1]!) * w) : [b]));
  const out: Shaped[] = [];
  let from: number | null = above(s.lo) ? null : s.lo;
  const add = (lo: number, hi: number): void => {
    if (hi > lo) out.push({ ...s, lo, hi, marks: s.marks.filter((m) => m > lo && m < hi) });
  };
  for (let i = 1; i < fine.length; i++) {
    const [p, q] = [fine[i - 1]!, fine[i]!];
    if (above(p) === above(q)) continue;
    // 평면을 지나는 자리에서 끊는다. 평면에 놓였다가(tol 안) 내려가는 선은 내려가기 바로 앞 표본에서
    const hi = above(p) ? p : q;
    const t = over(hi) > 0 ? root(over, p, q) : hi;
    if (from === null) from = t;
    else {
      add(from, t);
      from = null;
    }
  }
  if (from === s.lo) return [s];
  if (from !== null) add(from, s.hi);
  return out;
}
/** 자른 자리. at은 2D 점을 부품(bodies의 차례)마다의 윤곽이 몇 번 두르는지 — 0이 아니면 그 안이다. row는 높이 y의 가로줄에서 부품마다 그 안인 구간들. 닫히지 않은 윤곽은 안이 없다 */
function cutTurns(bodies: Sliced['bodies'], ref: V3, tol: number): { at: (p: V3) => Map<number, number>; row: (y: number, visit: (body: number, from: number, to: number) => void) => void } {
  const at: number[] = [];
  const own: number[] = [];
  bodies.forEach(({ loops }, b) => {
    for (const { segs, open } of loops) {
      if (open) continue;
      for (const raw of segs) {
        const s = slide(raw, -ref[0], -ref[1]);
        const pts = s.kind === 'line' ? [s.a, s.b] : s.kind === 'poly' ? s.pts : chords(s, tol / 10);
        for (let i = 1; i < pts.length; i++) {
          at.push(...pts[i - 1]!, ...pts[i]!);
          own.push(b);
        }
      }
    }
  });
  const box = new Float32Array(own.length * 5);
  for (let i = 0; i < own.length; i++) {
    const [ax, ay, bx, by] = [at[i * 4]!, at[i * 4 + 1]!, at[i * 4 + 2]!, at[i * 4 + 3]!];
    box.set([Math.min(ax, bx) - tol, Math.min(ay, by) - tol, Math.max(ax, bx) + tol, Math.max(ay, by) + tol, 0], i * 5);
  }
  const tree = new Boxes(box);
  /** 윤곽 i가 높이 y를 지나는 자리(지나지 않으면 null) */
  const over = (i: number, y: number): number | null => {
    const [ax, ay, bx, by] = [at[i * 4]!, at[i * 4 + 1]!, at[i * 4 + 2]!, at[i * 4 + 3]!];
    return ay <= y === by <= y ? null : ax + ((bx - ax) * (y - ay)) / (by - ay);
  };
  const rise = (i: number): number => (at[i * 4 + 3]! > at[i * 4 + 1]! ? 1 : -1);
  const around = ([x, y]: V3): Map<number, number> => {
    /** 부품마다 오른쪽으로 쏜 반직선을 위로 · 아래로 지난 윤곽의 차이 */
    const turns = new Map<number, number>();
    if (own.length)
      tree.query(x, y, Infinity, y, -1, (i) => {
        const u = over(i, y);
        if (u !== null && u > x) turns.set(own[i]!, (turns.get(own[i]!) ?? 0) + rise(i));
      });
    return turns;
  };
  const row = (y: number, visit: (body: number, from: number, to: number) => void): void => {
    const cuts = new Map<number, [x: number, turn: number][]>();
    if (own.length)
      tree.query(-Infinity, y, Infinity, y, -1, (i) => {
        const u = over(i, y);
        if (u === null) return;
        const had = cuts.get(own[i]!);
        if (had) had.push([u, rise(i)]);
        else cuts.set(own[i]!, [[u, rise(i)]]);
      });
    for (const [body, list] of cuts) {
      list.sort((p, q) => p[0] - q[0]);
      let turns = 0;
      list.forEach(([x, turn], i) => {
        turns += turn;
        if (turns && i + 1 < list.length) visit(body, x, list[i + 1]![0]);
      });
    }
  };
  return { at: around, row };
}
/** 곡선 토막을 처짐이 tol보다 작은 현으로(자른 윤곽 곁을 나란히 가는 선의 안팎이 갈리게 잘게 준다) */
export function chords(s: Extract<Seg, { kind: 'conic' | 'spline' }>, tol: number): P2[] {
  if (s.kind === 'conic') {
    const n = Math.max(4, Math.ceil(Math.abs(s.t1 - s.t0) / Math.sqrt((8 * tol) / Math.max(Math.hypot(...s.u), Math.hypot(...s.v), 8 * tol))));
    return Array.from({ length: n + 1 }, (_, i): P2 => {
      const t = s.t0 + ((s.t1 - s.t0) * i) / n;
      return [s.c[0] + s.u[0] * Math.cos(t) + s.v[0] * Math.sin(t), s.c[1] + s.u[1] * Math.cos(t) + s.v[1] * Math.sin(t)];
    });
  }
  const ev = splineAt(s);
  const out: P2[] = [];
  const add = (a: number, b: number, p: P2, q: P2, deep: number): void => {
    const m = (a + b) / 2;
    const r = ev(m)[0];
    if (deep < 3 || (deep < 14 && Math.hypot(r[0] - (p[0] + q[0]) / 2, r[1] - (p[1] + q[1]) / 2) > tol)) {
      add(a, m, p, r, deep + 1);
      add(m, b, r, q, deep + 1);
    } else out.push(q);
  };
  for (let i = s.degree; i < s.ctrl.length; i++) {
    const [a, b] = [s.knots[i]!, s.knots[i + 1]!];
    if (!(b > a)) continue;
    const [p, q] = [ev(a)[0], ev(b)[0]];
    if (!out.length) out.push(p);
    add(a, b, p, q, 0);
  }
  return out;
}

/** 토막 옮기기(outline.ts shift의 반대 방향) */
export function slide(s: Seg, dx: number, dy: number): Seg {
  const m = (p: P2): P2 => [p[0] + dx, p[1] + dy];
  if (s.kind === 'line') return { kind: 'line', a: m(s.a), b: m(s.b) };
  if (s.kind === 'poly') return { ...s, pts: s.pts.map(m) };
  if (s.kind === 'conic') return { ...s, c: m(s.c) };
  return { ...s, ctrl: s.ctrl.map(([x, y, w]) => [x + dx, y + dy, w]) };
}

/** A·s² + 2B·s + C = 0의 근 */
function quadratic(A: number, B: number, C: number): number[] {
  if (Math.abs(A) < 1e-14) return Math.abs(B) > 1e-14 ? [-C / (2 * B)] : [];
  const q = B * B - A * C;
  if (q < 0) return [];
  const r = Math.sqrt(q);
  return [(-B - r) / A, (-B + r) / A];
}
/** 법선 g인 곡면이 화면에서 놓인 방향(윤곽선의 접선) */
const heading = (g: V3): P2 => {
  const l = Math.hypot(g[0], g[1]) || 1;
  return [g[1] / l, -g[0] / l];
};
const polyAt = (pts: readonly V3[], t: number): V3 => {
  const i = Math.min(pts.length - 2, Math.max(0, Math.floor(t)));
  return lerp(pts[i]!, pts[i + 1]!, t - i);
};
const polySlope = (pts: readonly V3[], t: number): V3 => {
  const i = Math.min(pts.length - 2, Math.max(0, Math.floor(t)));
  return sub(pts[i + 1]!, pts[i]!);
};

/** 2D로 곧은 선(p → q, 깊이는 zOf). 보는 방향으로 선 것은 점이라 없다 */
function lineTrack(p: readonly number[], q: readonly number[], zOf: (s: number) => number, tol: number): Shaped[] {
  const [a, d]: [P2, P2] = [[p[0]!, p[1]!], [q[0]! - p[0]!, q[1]! - p[1]!]];
  if (Math.hypot(d[0], d[1]) <= tol) return [];
  const at = (s: number): P2 => (s === 1 ? [q[0]!, q[1]!] : [a[0] + d[0] * s, a[1] + d[1] * s]);
  return [{ flat: true, lo: 0, hi: 1, at: (s) => [...at(s), zOf(s)], d: () => d, cut: (s, t) => ({ kind: 'line', a: at(s), b: at(t) }), marks: [] }];
}

/** 원 · 타원 c + cos t·u + sin t·v(lo → hi)를 투영한 것. 옆에서 보아 납작하면 되돌아가는 자리에서 나눈 직선들 */
function conicTracks(c: V3, u: V3, v: V3, lo: number, hi: number, thin: number, tol: number): Shaped[] {
  const [uu, vv, uv] = [u[0] ** 2 + u[1] ** 2, v[0] ** 2 + v[1] ** 2, u[0] * v[0] + u[1] * v[1]];
  // 켤레 지름을 두 축으로(매개변수는 turn만큼 밀린다)
  const turn = Math.abs(uv) <= 1e-12 * (uu + vv) && uu >= vv * (1 - 1e-12) ? 0 : Math.atan2(2 * uv, uu - vv) / 2;
  const [cs, sn] = [Math.cos(turn), Math.sin(turn)];
  const U = along(u.map((x) => x * cs), v, sn);
  let W = along(v.map((x) => x * cs), u, -sn);
  const [ra, rb] = [Math.hypot(U[0], U[1]), Math.hypot(W[0], W[1])];
  const [t0, t1] = [lo - turn, hi - turn];
  if (rb <= Math.max(thin, ra * 1e-6)) {
    const out: Shaped[] = [];
    for (let k = Math.floor(t0 / Math.PI + 1e-9); k * Math.PI < t1 - 1e-9; k++) {
      const [a, b] = [Math.max(t0, k * Math.PI), Math.min(t1, (k + 1) * Math.PI)];
      if (b - a < 1e-9) continue;
      const [ca, cb] = [Math.cos(a), Math.cos(b)];
      const side = k % 2 ? -1 : 1;
      const at = (x: number): P2 => [c[0] + U[0] * x, c[1] + U[1] * x];
      out.push(...lineTrack(at(ca), at(cb), (s) => {
        const x = ca + (cb - ca) * s;
        return c[2] + x * U[2] + side * Math.sqrt(Math.max(0, 1 - x * x)) * W[2];
      }, tol));
    }
    return out;
  }
  // 방향이 반올림되어 조금 기운 원은 원으로
  if (ra - rb <= Math.min(thin, ra * 2e-6)) W = [(W[0] * ra) / rb, (W[1] * ra) / rb, W[2]];
  // 현으로 나누는 자리: 매개변수로도 화면의 접선 방향으로도 15°씩(납작한 타원은 양 끝에서 급히 돈다 — 현의 상자가 곡선을 놓치지 않게)
  const marks: number[] = [];
  for (let k = Math.floor(t0 / STEP) * STEP; k < t1; k += STEP) {
    const turned = k + near0(Math.atan2(rb * Math.sin(k), ra * Math.cos(k)) - k);
    for (const w of [k, turned]) if (w > t0 + 1e-9 && w < t1 - 1e-9) marks.push(w);
  }
  marks.sort((p, q) => p - q);
  return [
    {
      flat: false,
      lo: t0,
      hi: t1,
      at: (t) => along(along(c, U, Math.cos(t)), W, Math.sin(t)),
      d: (t) => [W[0] * Math.cos(t) - U[0] * Math.sin(t), W[1] * Math.cos(t) - U[1] * Math.sin(t)],
      cut: (a, b) => ({ kind: 'conic', c: [c[0], c[1]], u: [U[0], U[1]], v: [W[0], W[1]], t0: a, t1: b }),
      marks,
    },
  ];
}

/** 꺾은선. off는 잰 어긋남(없으면 꺾인 각에서 어림한다) */
function polyTrack(pts: readonly V3[], tol: number, fit: 'fair' | 'bent' = 'bent', off?: number): Shaped[] {
  // 보는 방향으로 선 토막은 점이라 뺀다
  const keep = pts.filter((p, i) => !i || d2(p, pts[i - 1]!) > tol * 1e-3);
  if (keep.length < 2) return [];
  const flat = keep.map((p): P2 => [p[0], p[1]]);
  if (keep.length === 2) return lineTrack(keep[0]!, keep[1]!, (s) => keep[0]![2] + (keep[1]![2] - keep[0]![2]) * s, tol);
  return [
    {
      flat: false,
      lo: 0,
      hi: keep.length - 1,
      at: (t) => polyAt(keep, t),
      d: (t) => polySlope(keep, t).slice(0, 2) as P2,
      cut: (a, b) => ({ kind: 'poly', pts: [polyAt(keep, a), ...flat.slice(Math.floor(a) + 1, Math.ceil(b)), polyAt(keep, b)].map((p): P2 => [p[0]!, p[1]!]) }),
      marks: Array.from({ length: keep.length - 2 }, (_, i) => i + 1),
      off: off ?? sagitta(flat).max,
      fit,
      told: off !== undefined,
    },
  ];
}

/** 투영한 B-스플라인 모서리: 닫힌 곡선의 이음매를 넘으면 둘로, 옆에서 보아 납작하면 직선들로 */
function splineTracks(c: Curve, thin: number, tol: number): Shaped[] {
  const { degree, knots, ctrl, period, marks } = c.spline!;
  const count = ctrl.length;
  const [u0, u1] = [knots[degree]!, knots[count]!];
  let [lo, hi] = [Math.min(c.t0, c.t1), Math.max(c.t0, c.t1)];
  const eps = (u1 - u0) * 1e-10;
  let back = 0;
  if (period > 0) {
    back = Math.floor((lo - u0 + eps) / period) * period;
    lo -= back;
    hi -= back;
  }
  const inner = marks.map((m) => m - back);
  const whole = ctrl.map(([x, y, w]): P2 => [x / w, y / w]);
  const far = whole.reduce((m, p) => (d2(p, whole[0]!) > d2(m, whole[0]!) ? p : m), whole[0]!);
  const l = d2(far, whole[0]!);
  if (l <= tol) return [];
  const dir: P2 = [(far[0] - whole[0]![0]) / l, (far[1] - whole[0]![1]) / l];
  const flat = whole.every((p) => Math.abs((p[0] - whole[0]![0]) * dir[1] - (p[1] - whole[0]![1]) * dir[0]) <= thin);
  const piece = (a: number, b: number): Shaped[] => {
    if (!(b - a > eps)) return [];
    const cuts = [a, ...inner.flatMap((m) => [m, m - period]).filter((m, i, all) => m > a + eps && m < b - eps && all.indexOf(m) === i), b];
    cuts.sort((p, q) => p - q);
    const fine: number[] = [];
    const per = degree === 1 ? 1 : Math.max(degree * 2, Math.ceil(8 / (cuts.length - 1)));
    for (let i = 1; i < cuts.length; i++) for (let k = 0; k < per; k++) fine.push(cuts[i - 1]! + ((cuts[i]! - cuts[i - 1]!) * k) / per);
    fine.push(b);
    // 급히 도는 데는 더 잘게(현의 상자가 곡선을 놓치지 않게)
    for (let i = 1, left = 2000; i < fine.length; ) {
      const [p, q] = [fine[i - 1]!, fine[i]!];
      const m = (p + q) / 2;
      const [P, Q, R] = [c.at(p), c.at(q), c.at(m)];
      const bow = (k: number): boolean => {
        const [v, w] = [sub(Q, P), sub(R, lerp(P, Q, 0.5))];
        if (k === 2) v[2] = w[2] = 0;
        return len(w) > BOW * 0.5 * len(v) && len(w) > tol;
      };
      if (left > 0 && (bow(2) || bow(3))) {
        fine.splice(i, 0, m);
        left--;
      } else i++;
    }
    if (flat) {
      // 되돌아가는 자리에서 나눈다
      const go = (t: number): number => {
        const d = c.d(t);
        return d[0] * dir[0] + d[1] * dir[1];
      };
      const stops = [a, ...turns(go, fine), b];
      return stops.slice(1).flatMap((t1, i) => {
        const t0 = stops[i]!;
        const [p, q] = [c.at(t0), c.at(t1)];
        const pos = (t: number): number => {
          const w = c.at(t);
          return (w[0] - p[0]) * dir[0] + (w[1] - p[1]) * dir[1];
        };
        const all = pos(t1);
        return lineTrack(p, q, (s) => c.at(s <= 0 ? t0 : s >= 1 ? t1 : root((t) => pos(t) - all * s, t0, t1, 40))[2], tol);
      });
    }
    return [
      {
        flat: false,
        lo: a,
        hi: b,
        at: c.at,
        d: (t) => c.d(t).slice(0, 2) as P2,
        cut: (p, q) => {
          const s = clipSpline(degree, knots, ctrl, Math.max(p, u0), Math.min(q, u1));
          return degree === 1 ? { kind: 'poly', pts: s.ctrl.map(([x, y]): P2 => [x, y]), exact: true } : s;
        },
        marks: fine.slice(1, -1),
      },
    ];
  };
  return period > 0 && hi > u1 + eps ? [...piece(lo, u1), ...piece(u0, hi - period)] : piece(lo, hi);
}

/** 맞춘 윤곽선 한 토막: 조절점 넷, 두 손잡이 길이, 고른 열일곱 자리의 깊이 */
interface Bezier {
  ctrl: [P2, P2, P2, P2];
  arms: P2;
  z: number[];
}
function bezierAt([p, q, r, s]: Bezier['ctrl'], t: number): P2 {
  const w = [(1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3] as const;
  return [w[0] * p[0] + w[1] * q[0] + w[2] * r[0] + w[3] * s[0], w[0] * p[1] + w[1] * q[1] + w[2] * r[1] + w[3] * s[1]];
}
function bezierSlope([p, q, r, s]: Bezier['ctrl'], t: number): P2 {
  const w = [3 * (1 - t) ** 2, 6 * t * (1 - t), 3 * t * t] as const;
  return [0, 1].map((k) => w[0] * (q[k]! - p[k]!) + w[1] * (r[k]! - q[k]!) + w[2] * (s[k]! - r[k]!)) as P2;
}
/** 이어진 토막들 → 겹매듭 하나씩인 3차 스플라인(매듭 간격을 손잡이 길이에 맞추면 이음에서 속도가 같다) */
function bezierTrack(list: readonly Bezier[], off: number): Shaped {
  const at = [0];
  let go = 3 * list[0]!.arms[0];
  list.forEach((b, i) => {
    if (i) go *= b.arms[0] / list[i - 1]!.arms[1];
    at.push(at[i]! + go);
  });
  const end = at[at.length - 1]!;
  const find = (t: number): [Bezier, number, number] => {
    let i = 0;
    while (i < list.length - 1 && at[i + 1]! <= t) i++;
    const w = at[i + 1]! - at[i]!;
    return [list[i]!, Math.min(1, Math.max(0, (t - at[i]!) / w)), w];
  };
  const knots = [0, 0, 0, 0, ...at.slice(1, -1).flatMap((k) => [k, k]), end, end, end, end];
  const H = [[...list[0]!.ctrl[0], 1], ...list.flatMap((b) => [[...b.ctrl[1], 1], [...b.ctrl[2], 1]]), [...list[list.length - 1]!.ctrl[3], 1]] as [number, number, number][];
  return {
    flat: false,
    lo: 0,
    hi: end,
    at: (t) => {
      const [b, s] = find(t);
      const k = Math.min(15, Math.floor(s * 16));
      return [...bezierAt(b.ctrl, s), b.z[k]! + (b.z[k + 1]! - b.z[k]!) * (s * 16 - k)];
    },
    d: (t) => {
      const [b, s, w] = find(t);
      return bezierSlope(b.ctrl, s).map((v) => v / w) as P2;
    },
    cut: (a, b) => clipSpline(3, knots, H, a, b),
    marks: at.slice(1).flatMap((k, i) => [0.25, 0.5, 0.75, ...(i < list.length - 1 ? [1] : [])].map((w) => at[i]! + (k - at[i]!) * w)),
    off,
    fit: 'fair',
  };
}

/** 같은 도면층에서 끝이 맞닿은 한 직선 · 한 원(타원)의 토막들을 하나로(반원 둘로 적은 구멍은 원 하나) */
export function joined(list: readonly Drawn[], tol: number): Drawn[] {
  const cell = tol * 4;
  const out: (Drawn | null)[] = list.map((x) => ({ ...x }));
  // 열쇠는 칸의 두 번호를 이은 수. 아주 먼 자리에서는 다른 칸과 겹칠 수 있지만, 끝이 맞닿았는지는 거리로 본다
  const by = new Map<number, number[]>();
  const keyOf = (p: P2, dx = 0, dy = 0): number => (Math.floor(p[0] / cell) + dx) * 2 ** 26 + Math.floor(p[1] / cell) + dy;
  const file = (i: number): void => {
    for (const p of [segStart(out[i]!.seg), segEnd(out[i]!.seg)]) {
      const k = keyOf(p);
      const l = by.get(k);
      if (l) l.push(i);
      else by.set(k, [i]);
    }
  };
  const one = (a: Seg, b: Seg): Seg | null => {
    if (a.kind === 'conic' && b.kind === 'conic') return joinConics(a, b, (r) => Math.min(tol, r * 1e-3));
    if (a.kind !== 'line' || b.kind !== 'line') return null;
    const [x, y]: [P2, P2] = [[a.b[0] - a.a[0], a.b[1] - a.a[1]], [b.b[0] - a.a[0], b.b[1] - a.a[1]]];
    const l = Math.hypot(y[0], y[1]);
    const ahead = x[0] * (b.b[0] - b.a[0]) + x[1] * (b.b[1] - b.a[1]) > 0;
    return ahead && Math.abs(x[0] * y[1] - x[1] * y[0]) <= l * tol * 0.1 ? { kind: 'line', a: a.a, b: b.b } : null;
  };
  const whole = (s: Seg): boolean => s.kind === 'conic' && Math.abs(s.t1 - s.t0) > TURN - 1e-6;
  out.forEach((x, i) => (x!.seg.kind === 'line' || x!.seg.kind === 'conic') && !whole(x!.seg) && file(i));
  for (let i = 0; i < out.length; i++) {
    const x = out[i];
    if (!x || (x.seg.kind !== 'line' && x.seg.kind !== 'conic')) continue;
    for (let again = true; again && !whole(x.seg); ) {
      again = false;
      for (const way of [false, true]) {
        const a: Seg = way ? flip(x.seg) : x.seg;
        const p = segEnd(a);
        const near: number[] = [];
        for (let k = 0; k < 9; k++) for (const j of by.get(keyOf(p, Math.floor(k / 3) - 1, (k % 3) - 1)) ?? []) near.push(j);
        for (const j of near) {
          const y = out[j];
          if (j === i || !y || y.kind !== x.kind || y.still !== x.still || y.seg.kind !== x.seg.kind) continue;
          const b: Seg | null = d2(segStart(y.seg), p) <= tol ? y.seg : d2(segEnd(y.seg), p) <= tol ? flip(y.seg) : null;
          const got: Seg | null = b && one(a, b);
          if (!got) continue;
          x.seg = got;
          out[j] = null;
          file(i);
          again = true;
          break;
        }
        if (again) break;
      }
    }
    const s = x.seg;
    if (s.kind === 'conic' && Math.abs(Math.abs(s.t1 - s.t0) - TURN) < 1e-6) x.seg = { ...s, t1: s.t0 + TURN * Math.sign(s.t1 - s.t0) } satisfies Conic;
  }
  return out.filter((x): x is Drawn => !!x);
}
