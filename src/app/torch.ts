/**
 * 용접 토치가 들어가는지(611차 — 순수, DOM 없음. 워커 torch.worker.ts가 화면 밖에서 돌린다): 용접 표의 이음(weld.ts)을 따라가며, 자리마다 넣은 폭 안에 토치를 댈 수 있는 각이 있는지 다른 부품과 용접할 두 부품의 삼각형에서 본다.
 *
 * - 토치는 원기둥 넷이다: 노즐 끝에서 이음까지의 가는 줄(와이어), 노즐, 노즐의 뒤에서 굽은 각만큼 꺾인 목과 손잡이. 여유는 노즐 · 목 · 손잡이의 반지름에 더한다. 손잡이는 노즐의 축 둘레로 어느 쪽으로든 돌려 쥔다
 * - 각은 두 면 사이를 반으로 가르는 쪽에서 옆으로(w)와, 이음을 따라 앞뒤로(v) 넣은 폭까지다
 * - 된다고 하는 쪽을 엄하게 본다: 잡은 자세마다 삼각형과 바로 견주고, 이웃한 두 자세 사이는 원기둥을 그 사이에 움직이는 만큼 부풀려 비었는지 본다. 부풀려서 닿으면 가운데를 다시 본다
 * - 안 된다고 하는 것은 찾아서 없는 것이다: 넣은 폭을 고른 눈금으로 나눈 각과 손잡이의 쪽에서 덜 닿는 것 열여섯을 골라, 여유가 커지는 쪽으로 다듬는다. 좁은 틈의 자세를 놓치면 되는 데를 안 된다고 하는 쪽으로 틀린다
 * - 넣는 길: 이어서 갈 수 있는 구간마다 한 자세에서라도 토치를 곧게 밖으로 뺄 수 있어야 「댈 수 있음」이다. 못 찾으면 「넣는 길 모름」이다. 굽은 길로 넣는 것은 말하지 않는다
 * - 막는 부품: 그 부품들이 없으면 되는 가장 적은 것을 하나씩 되돌려 찾는다. 용접할 두 부품만 있어도 안 되면 두 부품의 모양이 막는 것이다
 * - 볼록한 곡면은 삼각형의 현만큼 부풀려 본다(wrench.ts readForm). 오목한 데는 현이 안쪽이라 모자라게 말하는 쪽이다
 *
 * 일의 양: 이음 5 mm마다 자세 하나와 그 사이 하나 × 토치에 상자가 닿는 부품의 나무. 막힌 데는 1.5 mm마다(많이 모자라면 그만큼 건너) 각의 눈금 수십 × 손잡이의 쪽 서른둘과 다듬기 열여섯 번
 */
import { type Bvh, buildBvh } from 'opencad-viewer3d/bvh';
import { along, cross, dot, len, placing, sub, unit, type V3, type FitSeat } from './fits';
import type { WeldPath } from './weld';
import { type Read, readForm, type WrenchShape } from './wrench';

/** 넣는 값(mm · 도) */
export interface Torch {
  /** 노즐의 바깥지름 · 길이, 노즐 끝에서 이음까지 */
  wide: number;
  long: number;
  reach: number;
  /** 노즐의 축에서 손잡이가 꺾인 각 */
  bend: number;
  /** 목과 손잡이의 굵기와 길이 */
  neck: number;
  neckLong: number;
  grip: number;
  gripLong: number;
  /** 두 면 사이에서 옆으로, 나아가는 쪽으로 앞뒤로 */
  side: number;
  run: number;
  /** 부품과의 여유 */
  gap: number;
}
export interface TorchSeam {
  /** 두 부품의 자리 */
  a: number;
  b: number;
  at: V3;
  /** 쪽마다의 줄들. 마지막은 두 끝일 수 있다(ends) */
  sides: WeldPath[][];
}
export interface TorchAsk {
  shapes: WrenchShape[];
  seats: FitSeat[];
  /** 장면 단위 하나가 몇 mm인지 */
  mm: number;
  seams: TorchSeam[];
  torch: Torch;
}
/** 토치의 자세: 옆으로 w, 앞뒤로 v, 손잡이가 놓인 쪽 f(라디안) */
export type Hold = [w: number, v: number, f: number];
/** ok 댈 수 있음, way 자리에는 들어가지만 밖에서 넣는 곧은 길을 찾지 못함, no 넣은 폭 안에서 댈 수 없음 */
export type TorchState = 'ok' | 'way' | 'no';
export interface TorchRun {
  state: TorchState;
  /** 줄의 번호와, 그 줄을 따라 잰 구간(mm) */
  line: number;
  from: number;
  to: number;
  /** 가장 많이 비킨 각(라디안 — 두 면 사이의 가운데에서) */
  lean: number;
  /** 토치를 고쳐 잡아야 이어 갈 수 있는 데의 수 */
  turns: number;
  /** 가운데의 자세와 그 자리(안 되는 데는 비키지 않은 자세) */
  at: number;
  hold: Hold;
  /** 막는 부품들. 용접할 두 부품의 모양이 막으면 그것 */
  hits: number[];
  /** 이 부품들을 놓기 전이면 된다 */
  before: boolean;
}
export interface TorchSide {
  long: number;
  runs: TorchRun[];
}
export interface TorchResult {
  seams: { sides: TorchSide[] }[];
}

const DEG = Math.PI / 180;
const TURN = 2 * Math.PI;
/** 와이어의 줄: 굵기의 반과, 이음에서 떨어진 시작(좌표의 반올림과 맞닿은 면을 피한다) */
const WIRE = 0.25;
const ROOT = 0.5;
/** 이음을 따라가는 걸음(mm)과, 굽은 이음에서 한 걸음에 도는 각 */
const PACE = 3.9;
const CURVE = 5 * DEG;
/** 막힌 데를 넘어가는 가장 큰 걸음 */
const LEAP = 12;
/** 구간의 끝을 좁히는 데까지(mm) */
const FINE = 0.02;
const SLIVER = 0.2;
/** 구간의 끝에서 이만큼 더 간 데를 한 번 더 본다 */
const BEYOND = 0.25;
/** 이보다 짧게 남은 못 대는 틈은 촘촘히 한 번 더 본다 */
const SHORT = 3;

// ───────────────────────── 막는 것 ─────────────────────────

interface Body {
  f: Read;
  bvh: Bvh;
  /** 형상의 길이 하나가 몇 mm인지 */
  k: number;
  /** 세계(mm) → 형상의 좌표: 줄마다 네 수 */
  m: Float64Array;
  mid: V3;
  r: number;
  /** 가장 큰 부풀림(형상의 길이) */
  pad: number;
  /** 원기둥의 갈래마다 마지막에 막은 삼각형 */
  hot: number[];
}
/** 원기둥 하나: 축 위의 두 자리와 반지름. s는 축을 따라 o에서 잰다 */
interface Rod {
  o: V3;
  d: V3;
  s0: number;
  s1: number;
  r: number;
}
const T9 = new Float64Array(9);
/** 원기둥의 좌표: 원점 · 축에 수직인 두 쪽 · 축(형상의 좌표에서) */
const LAY = new Float64Array(12);
/** 삼각형 t의 꼭짓점을 원기둥의 좌표로 옮겨 T9에 */
function lay(P: ArrayLike<number>, I: ArrayLike<number> | null | undefined, t: number): void {
  for (let g = 0; g < 3; g++) {
    const w = (I ? I[t * 3 + g]! : t * 3 + g) * 3;
    const x = P[w]! - LAY[0]!, y = P[w + 1]! - LAY[1]!, z = P[w + 2]! - LAY[2]!;
    T9[g * 3] = x * LAY[3]! + y * LAY[4]! + z * LAY[5]!;
    T9[g * 3 + 1] = x * LAY[6]! + y * LAY[7]! + z * LAY[8]!;
    T9[g * 3 + 2] = x * LAY[9]! + y * LAY[10]! + z * LAY[11]!;
  }
}
const [PX, PY, PZ, QX, QY, QZ] = [new Float64Array(8), new Float64Array(8), new Float64Array(8), new Float64Array(8), new Float64Array(8), new Float64Array(8)];
/** 축이 z이고 원점에서 시작하는 원기둥(반지름 r, z0 ~ z1)이 T9의 삼각형에 닿는지 */
function pierced(r: number, z0: number, z1: number): boolean {
  const ax = T9[0]!, ay = T9[1]!, az = T9[2]!, bx = T9[3]!, by = T9[4]!, bz = T9[5]!, cx = T9[6]!, cy = T9[7]!, cz = T9[8]!;
  // 한쪽으로 통째로 비켜난 것부터
  if ((az < z0 && bz < z0 && cz < z0) || (az > z1 && bz > z1 && cz > z1) || (ax > r && bx > r && cx > r) || (ax < -r && bx < -r && cx < -r) || (ay > r && by > r && cy > r) || (ay < -r && by < -r && cy < -r)) return false;
  let n = 3;
  PX[0] = ax;
  PX[1] = bx;
  PX[2] = cx;
  PY[0] = ay;
  PY[1] = by;
  PY[2] = cy;
  PZ[0] = az;
  PZ[1] = bz;
  PZ[2] = cz;
  for (let w = 0; w < 2; w++) {
    const at = w ? z1 : z0;
    if (w ? az <= at && bz <= at && cz <= at : az >= at && bz >= at && cz >= at) continue;
    const sign = w ? -1 : 1;
    let m = 0;
    for (let i = 0; i < n; i++) {
      const j = i + 1 < n ? i + 1 : 0;
      const u = (PZ[i]! - at) * sign, v = (PZ[j]! - at) * sign;
      if (u >= 0) {
        QX[m] = PX[i]!;
        QY[m] = PY[i]!;
        QZ[m++] = PZ[i]!;
      }
      if (u >= 0 !== v >= 0) {
        const t = u / (u - v);
        QX[m] = PX[i]! + (PX[j]! - PX[i]!) * t;
        QY[m] = PY[i]! + (PY[j]! - PY[i]!) * t;
        QZ[m++] = at;
      }
    }
    if (!m) return false;
    n = m;
    for (let i = 0; i < n; i++) {
      PX[i] = QX[i]!;
      PY[i] = QY[i]!;
      PZ[i] = QZ[i]!;
    }
  }
  let plus = false, minus = false;
  const r2 = r * r;
  for (let i = 0; i < n; i++) {
    const j = i + 1 < n ? i + 1 : 0;
    const px = PX[i]!, py = PY[i]!, dx = PX[j]! - px, dy = PY[j]! - py;
    const l = dx * dx + dy * dy;
    const g = -(px * dx + py * dy);
    const t = g <= 0 ? 0 : g >= l ? 1 : g / l;
    const x = px + dx * t, y = py + dy * t;
    if (x * x + y * y < r2) return true;
    const side = px * dy - py * dx;
    if (side > 0) plus = true;
    else if (side < 0) minus = true;
  }
  return n > 2 && plus !== minus;
}
type Has = (seat: number) => boolean;
const ALL: Has = () => true;

class World {
  readonly bodies: Body[];
  readonly lo: V3 = [Infinity, Infinity, Infinity];
  readonly hi: V3 = [-Infinity, -Infinity, -Infinity];
  /** 대어 본 원기둥의 수(시험이 센다) */
  tried = 0;
  constructor(ask: Pick<TorchAsk, 'shapes' | 'seats' | 'mm'>) {
    const { mm } = ask;
    const forms = ask.shapes.map((s) => ({ f: readForm(s), bvh: buildBvh('triangle', s.positions as Float32Array, s.indices as Uint32Array | undefined) }));
    this.bodies = ask.seats.map((q) => {
      let { f, bvh } = forms[q.shape]!;
      let { point, back, s: scale } = placing(q);
      if (!scale) {
        // 비틀거나 한쪽으로 늘여 놓은 자리: 놓인 좌표로 새로 읽는다
        const { positions: P, indices } = ask.shapes[q.shape]!;
        const at = new Float32Array(P.length);
        for (let i = 0; i < P.length; i += 3) at.set(point([P[i]!, P[i + 1]!, P[i + 2]!]), i);
        [f, bvh] = [readForm({ positions: at, indices }), buildBvh('triangle', at, indices as Uint32Array | undefined)];
        ({ point, back, s: scale } = placing({ shape: q.shape }));
      }
      const mid = point(f.mid).map((v) => v * mm) as V3;
      const r = f.r * scale * mm;
      for (let k = 0; k < 3; k++) [this.lo[k], this.hi[k]] = [Math.min(this.lo[k]!, mid[k]! - r), Math.max(this.hi[k]!, mid[k]! + r)];
      const o = back([0, 0, 0]);
      const axes = ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as V3[]).map((v) => back([v[0] / mm, v[1] / mm, v[2] / mm]));
      return { f, bvh, k: scale * mm, m: Float64Array.from([0, 1, 2].flatMap((i) => [...axes.map((v) => v[i]! - o[i]!), o[i]!])), mid, r, pad: f.pad.reduce((m, v) => Math.max(m, v), 0), hot: [-1, -1, -1, -1] };
    });
  }
  /** 지금 보는 둘레(공)와 거기 걸친 부품들: 부품이 수천 개여도 원기둥마다 모두 보지 않게 */
  private mid: V3 = [0, 0, 0];
  private wide = -1;
  private close: number[] = [];
  private around(c: Rod): readonly number[] {
    const m = along(c.o, c.d, (c.s0 + c.s1) / 2);
    const r = (c.s1 - c.s0) / 2 + 1.5 * c.r;
    if (len(sub(m, this.mid)) + r > this.wide) {
      this.mid = m;
      this.wide = 2 * r + 400;
      this.close = this.bodies.flatMap((b, i) => (len(sub(b.mid, m)) < b.r + b.pad * b.k + this.wide ? [i] : []));
    }
    return this.close;
  }
  /** 부품을 두른 공과 원기둥 사이에 적어도 이만큼은 비었다(음수면 겹칠 수 있다) */
  private apart(b: Body, { o, d, s0, s1, r }: Rod): number {
    const wx = b.mid[0] - o[0], wy = b.mid[1] - o[1], wz = b.mid[2] - o[2];
    const s = Math.min(s1, Math.max(s0, wx * d[0] + wy * d[1] + wz * d[2]));
    const x = wx - d[0] * s, y = wy - d[1] * s, z = wz - d[2] * s;
    return Math.sqrt(x * x + y * y + z * z) - b.r - 1.5 * r - b.pad * b.k;
  }
  /** 이 갈래의 원기둥을 마지막에 막은 삼각형이 lo만큼 부풀린 c도 막는지: 막으면 볼 것 없다(아니라고 비었다는 말은 아니다) */
  stuck(c: Rod, has: Has, lo: number, kind: number): boolean {
    const hot = this.hot[kind]!;
    return hot >= 0 && has(hot) && this.touches(this.bodies[hot]!, c, lo, lo, kind, true) === -Infinity;
  }
  /** 원기둥을 이만큼 부풀려도(음수면 줄여야) 비는 가장 큰 값: lo ~ hi. lo에서도 닿으면 −Infinity */
  room(c: Rod, has: Has, lo: number, hi: number, kind = 0): number {
    let m = hi;
    for (const i of this.around({ ...c, r: c.r + Math.max(0, hi), s0: c.s0 - hi, s1: c.s1 + hi })) {
      const b = this.bodies[i]!;
      if (!has(i) || this.apart(b, c) > 1.5 * Math.max(0, m)) continue;
      const was = m;
      m = this.touches(b, c, m, lo, kind);
      if (m < was) this.hot[kind] = i;
      if (m <= lo) return -Infinity;
    }
    return m;
  }
  /** 원기둥에 닿는 부품 하나(없으면 −1). all을 주면 닿는 것을 모두 모은다 */
  hit(c: Rod, has: Has, all?: Set<number>, kind = 0): number {
    this.tried++;
    if (c.r <= 0 || c.s1 <= c.s0) return -1;
    let first = -1;
    for (const i of this.around(c)) {
      const b = this.bodies[i]!;
      if (this.apart(b, c) > 0 || !has(i) || all?.has(i) || this.touches(b, c, 0, -Infinity, kind) === 0) continue;
      if (!all) return i;
      all.add(i);
      first = i;
    }
    return first;
  }
  /** 원기둥의 갈래(와이어 · 노즐 · 목 · 손잡이)마다 마지막에 막은 부품(612차): 이웃한 자세는 대개 같은 삼각형에 걸리니 그것부터 본다. 답은 바뀌지 않는다 */
  private readonly hot = [-1, -1, -1, -1];
  /** hi만큼 부풀린 원기둥에 b가 닿지 않으면 hi. 닿으면 lo까지 줄여 가며 비는 값(lo가 −Infinity면 처음 닿은 데서 그친다) */
  private touches(b: Body, c: Rod, hi: number, lo: number, kind: number, only = false): number {
    const { k, bvh, f } = b;
    let m = hi / k;
    const M = b.m, o = c.o, d = c.d;
    const q0 = M[0]! * o[0] + M[1]! * o[1] + M[2]! * o[2] + M[3]!, q1 = M[4]! * o[0] + M[5]! * o[1] + M[6]! * o[2] + M[7]!, q2 = M[8]! * o[0] + M[9]! * o[1] + M[10]! * o[2] + M[11]!;
    const v0 = (M[0]! * d[0] + M[1]! * d[1] + M[2]! * d[2]) * k, v1 = (M[4]! * d[0] + M[5]! * d[1] + M[6]! * d[2]) * k, v2 = (M[8]! * d[0] + M[9]! * d[1] + M[10]! * d[2]) * k;
    const s0 = c.s0 / k, s1 = c.s1 / k, r = c.r / k;
    // 축에 수직인 두 쪽: 축과 가장 어긋난 좌표축에서
    let x0: number, x1: number, x2: number;
    if (Math.abs(v0) < 0.6) {
      const l = Math.hypot(v2, v1);
      [x0, x1, x2] = [0, v2 / l, (0 - v1) / l];
    } else {
      const l = Math.hypot(v2, v0);
      [x0, x1, x2] = [(0 - v2) / l, 0, v0 / l];
    }
    const y0 = v1 * x2 - v2 * x1, y1 = v2 * x0 - v0 * x2, y2 = v0 * x1 - v1 * x0;
    const { box, node, order } = bvh;
    if (!bvh.count) return hi;
    const { P, I, pad } = f;
    LAY[0] = q0; LAY[1] = q1; LAY[2] = q2;
    LAY[3] = x0; LAY[4] = x1; LAY[5] = x2;
    LAY[6] = y0; LAY[7] = y1; LAY[8] = y2;
    LAY[9] = v0; LAY[10] = v1; LAY[11] = v2;
    const hot = b.hot[kind]!;
    if (hot >= 0) {
      const grow = pad[hot]! + (lo === -Infinity ? m : lo / k);
      lay(P, I, hot);
      if (pierced(r + grow, s0 - grow, s1 + grow)) return -Infinity;
    }
    if (only) return hi;
    const by = r + b.pad + Math.max(0, m);
    const [z0, z1] = [s0 - b.pad - Math.max(0, m), s1 + b.pad + Math.max(0, m)];
    STACK[0] = 0;
    let top = 1;
    while (top) {
      const i = STACK[--top]!;
      const at = i * 6;
      // 축의 토막이 반지름만큼 넓힌 상자를 지나는지
      let [p0, p1] = [z0, z1];
      for (let a = 0; a < 3 && p0 <= p1; a++) {
        const w = a ? (a === 1 ? v1 : v2) : v0, g = a ? (a === 1 ? q1 : q2) : q0;
        const l = box[at + a]! - by - g, h = box[at + 3 + a]! + by - g;
        if (Math.abs(w) < 1e-12) {
          if (l > 0 || h < 0) p0 = Infinity;
        } else {
          const t = l / w, u = h / w;
          p0 = Math.max(p0, Math.min(t, u));
          p1 = Math.min(p1, Math.max(t, u));
        }
      }
      if (p0 > p1) continue;
      const [a, n] = [node[i * 2]!, node[i * 2 + 1]!];
      if (!n) {
        if (a !== 0xffffffff) {
          STACK[top++] = a;
          STACK[top++] = a + 1;
        }
        continue;
      }
      for (let j = a; j < a + n; j++) {
        const t = order[j]!;
        lay(P, I, t);
        const grow = pad[t]! + m;
        if (!pierced(r + grow, s0 - grow, s1 + grow)) continue;
        b.hot[kind] = t;
        if (lo === -Infinity) return -Infinity;
        // 이 삼각형이 비는 데까지 줄인다
        let [bad, good] = [m, lo / k];
        if (pierced(r + pad[t]! + good, s0 - pad[t]! - good, s1 + pad[t]! + good)) return -Infinity;
        while ((bad - good) * k > 2e-3) pierced(r + pad[t]! + (bad + good) / 2, s0 - pad[t]! - (bad + good) / 2, s1 + pad[t]! + (bad + good) / 2) ? (bad = (bad + good) / 2) : (good = (bad + good) / 2);
        m = good;
      }
    }
    return m * k;
  }
}
const STACK = new Int32Array(256);

// ───────────────────────── 토치 ─────────────────────────

/** 이음 위의 한 자리: 점, 나아가는 쪽, 두 면 사이의 쪽 */
export interface Spot {
  p: V3;
  t: V3;
  n: V3;
}
interface Frame {
  /** 노즐의 축(이음에서 밖으로)과, 손잡이가 도는 둘레의 두 축 */
  a: V3;
  x: V3;
  y: V3;
}
export function frameOf(s: Spot, [w, v]: Hold): Frame {
  // 자세 하나를 볼 때마다 부른다: 배열을 거치지 않고 적는다(612차)
  const { t, n } = s;
  const b = cross(t, n);
  const cw = Math.cos(w), sw = Math.sin(w), cv = Math.cos(v), sv = Math.sin(v);
  const m0 = n[0] * cw + b[0] * sw, m1 = n[1] * cw + b[1] * sw, m2 = n[2] * cw + b[2] * sw;
  const a: V3 = [m0 * cv + t[0] * sv, m1 * cv + t[1] * sv, m2 * cv + t[2] * sv];
  const x: V3 = [t[0] * cv - m0 * sv, t[1] * cv - m1 * sv, t[2] * cv - m2 * sv];
  return { a, x, y: cross(a, x) };
}
/** 비키지 않은 쪽에서 벗어난 각 */
export const leanOf = ([w, v]: Hold): number => Math.acos(Math.min(1, Math.cos(w) * Math.cos(v)));
/** 토치의 원기둥들. 앞의 둘(와이어와 노즐)은 손잡이가 놓인 쪽과 상관없다 */
export function rodsOf(s: Spot, h: Hold, t: Torch): Rod[] {
  const f = frameOf(s, h);
  const top = t.reach + t.long;
  const cb = Math.cos(t.bend * DEG), sb = Math.sin(t.bend * DEG);
  const cf = Math.cos(h[2]) * sb, sf = Math.sin(h[2]) * sb;
  const { a, x, y } = f;
  const d: V3 = [a[0] * cb + x[0] * cf + y[0] * sf, a[1] * cb + x[1] * cf + y[1] * sf, a[2] * cb + x[2] * cf + y[2] * sf];
  const o = along(s.p, f.a, top);
  return [
    { o: s.p, d: f.a, s0: ROOT, s1: t.reach, r: WIRE },
    { o: s.p, d: f.a, s0: t.reach, s1: top, r: t.wide / 2 + t.gap },
    { o, d, s0: 0, s1: t.neckLong, r: t.neck / 2 + t.gap },
    { o, d, s0: t.neckLong, s1: t.neckLong + t.gripLong, r: t.grip / 2 + t.gap },
  ];
}
/** 손잡이가 놓인 쪽을 처음에 나누는 수 */
const RING = 32;
const ROUND: readonly number[] = Array.from({ length: RING }, (_, i) => (i * TURN) / RING);

class Hand {
  /** 조각마다 이음의 점에서 가장 먼 데까지와, 노즐의 축에서 가장 먼 데까지 */
  readonly far: number[];
  readonly off: number[];
  /** 다듬을 때 걸음마다 흩어 볼 쪽의 수: 구간의 끝을 좁힐 때는 더 본다 */
  tries = 16;
  /** 대어 볼 두 각의 눈금: 8°와 12°마다, 비킨 각이 작은 것부터 */
  private readonly nodes: readonly (readonly [number, number])[];
  private readonly step: readonly [number, number];
  constructor(readonly w: World, readonly t: Torch) {
    const top = t.reach + t.long;
    const grid = (most: number, by: number): number[] => {
      const n = Math.ceil(most / by - 1e-9);
      return Array.from({ length: 2 * n + 1 }, (_, i) => (n ? (most * DEG * (i - n)) / n : 0));
    };
    this.step = [t.side, t.run].map((v, i) => (v * DEG) / Math.max(1, Math.ceil(v / [9, 12][i]! - 1e-9))) as [number, number];
    this.nodes = grid(t.side, 9).flatMap((w) => grid(t.run, 12).map((v) => [w, v] as const)).sort((p, q) => leanOf([...p, 0]) - leanOf([...q, 0]));
    const [cb, sb] = [Math.cos(t.bend * DEG), Math.sin(t.bend * DEG)];
    const end = (l: number): number => Math.hypot(top + l * cb, l * sb);
    this.far = [t.reach, Math.hypot(top, t.wide / 2 + t.gap), Math.max(top, end(t.neckLong)) + t.neck / 2 + t.gap, Math.max(end(t.neckLong), end(t.neckLong + t.gripLong)) + t.grip / 2 + t.gap];
    this.off = [0, 0, t.neckLong * sb + t.neck / 2 + t.gap, (t.neckLong + t.gripLong) * sb + t.grip / 2 + t.gap];
  }
  /** 조각 i를 by만큼 부풀려(음수면 줄여) 닿는 부품. 와이어는 부풀리지 않는다 */
  part(c: Rod, i: number, by: number, has: Has, all?: Set<number>): number {
    return this.w.hit(i ? { ...c, r: c.r + by, s0: c.s0 - by, s1: c.s1 + by } : c, has, all, i);
  }
  /** 자세 하나가 비었는지: by만큼 부풀려서 */
  free(s: Spot, h: Hold, has: Has, by = 0, all?: Set<number>): boolean {
    const rods = rodsOf(s, h, this.t);
    let ok = true;
    for (let i = 0; i < 4; i++)
      if (this.part(rods[i]!, i, by, has, all) >= 0) {
        if (!all) return false;
        ok = false;
      }
    return ok;
  }
  /** 자세의 둘레: 점이 move만큼 옮기고 토치가 turn만큼 돌고 손잡이가 spin만큼 도는 동안 닿을 것이 없는지. 와이어는 부풀리면 용접할 벽에 닿으니 1 mm마다 대어 본다 */
  sweeps(s: Spot, h: Hold, move: number, turn: number, spin: number, has: Has): boolean {
    const n = Math.ceil(move);
    for (let i = -n; i <= n; i++) if (this.part(rodsOf({ ...s, p: along(s.p, s.t, (move * i) / (n || 1)) }, h, this.t)[0]!, 0, 0, has) >= 0) return false;
    return rodsOf(s, h, this.t).every((c, i) => !i || this.part(c, i, move + turn * this.far[i]! + spin * this.off[i]!, has) < 0);
  }
  /** 자세의 여유: 이만큼 부풀려도 빈 가장 큰 것(good까지). 닿으면 음수이고, 어느 조각이 제 굵기의 0.9배 넘게 파고들었거나 least에 못 미치면 −Infinity */
  room(s: Spot, h: Hold, has: Has, good: number, least = -Infinity): number {
    const rods = rodsOf(s, h, this.t);
    // 다듬는 걸음은 대개 앞의 것보다 못하다: 마지막에 막은 삼각형으로 먼저 거른다(612차)
    for (let i = 1; i < 4; i++) if (this.w.stuck(rods[i]!, has, Math.max(least, -0.9 * rods[i]!.r), i)) return -Infinity;
    if (this.part(rods[0]!, 0, 0, has) >= 0) return -Infinity;
    let m = good;
    for (let i = 1; i < 4; i++) {
      m = this.w.room(rods[i]!, has, Math.max(least, -0.9 * rods[i]!.r), m, i);
      if (m <= least) return -Infinity;
    }
    return m;
  }
  /** 여유가 커지는 쪽으로 다듬는다. good만큼 되면 그친다 */
  polish(s: Spot, h: Hold, has: Has, good: number): { h: Hold; room: number } {
    const [W, V] = [this.t.side * DEG, this.t.run * DEG];
    let best = { h, room: this.room(s, h, has, good) };
    let by = 6 * DEG;
    // 능선(두 벽에 함께 닿는 자세)에서는 축을 따라 가면 어디로도 늘지 않는다: 걸음마다 다른 쪽들을 흩어 본다. 씨는 늘 같다
    let g = 1;
    const roll = (): number => ((g = (g * 48271) % 2147483647) / 1073741823.5 - 1) * by;
    // 이 걸음으로 얻을 수 있는 만큼을 다 더해도 비지 않으면 그친다
    while (by > 0.02 * DEG && best.room < good && best.room + 6 * by * this.far[3]! > 0) {
      let next = best;
      for (let i = 0; i < this.tries && next.room < good; i++) {
        const x: Hold = [Math.min(W, Math.max(-W, best.h[0] + roll())), Math.min(V, Math.max(-V, best.h[1] + roll())), best.h[2] + 2.5 * roll()];
        const room = this.room(s, x, has, good, next.room);
        if (room > next.room + 1e-3) next = { h: x, room };
      }
      if (next === best) by /= 2;
      else best = next;
    }
    return best;
  }
  /** 덜 비켜도 되면 덜 비킨다 */
  ease(s: Spot, h: Hold, has: Has, by: number): Hold {
    let [bad, good] = [0, 1];
    const at = (k: number): Hold => [h[0] * k, h[1] * k, h[2]];
    if (this.free(s, at(0), has, by)) return at(0);
    for (let i = 0; i < 5; i++) this.free(s, at((bad + good) / 2), has, by) ? (good = (bad + good) / 2) : (bad = (bad + good) / 2);
    return at(good);
  }
  /** 빈 자세와, 찾은 가장 넉넉한 여유(음수면 그만큼 모자람). 비스듬히 대는 각은 고른 눈금에서, 비킨 각이 작은 것부터 본다. hits에는 막은 부품들 */
  search(s: Spot, has: Has, hits?: Set<number>): { h: Hold | null; room: number } {
    const { t } = this;
    const best: { h: Hold; room: number }[] = [];
    const put = (h: Hold, room: number): void => {
      const like = best.findIndex((q) => Math.abs(q.h[0] - h[0]) + Math.abs(q.h[1] - h[1]) < 16 * DEG && Math.abs(near(q.h[2], h[2])) < 30 * DEG);
      if (like >= 0 && best[like]!.room >= room) return;
      if (like >= 0) best.splice(like, 1);
      best.push({ h, room });
      best.sort((p, q) => q.room - p.room);
      if (best.length > SEEDS) best.pop();
    };
    for (const [w0, v0] of this.nodes) {
      let [w, v] = [w0, v0];
      let [wire, nozzle] = rodsOf(s, [w, v, 0], t) as [Rod, Rod];
      const by = this.part(wire, 0, 0, has);
      let free = by < 0;
      // 와이어는 가늘어 얼마나 모자란지로 다듬을 수 없다: 얇은 턱에 걸리면 이 눈금 둘레에서 비켜 가는 쪽을 찾는다
      for (let i = 0; i < 24 && !free; i++) {
        const [p, q] = AROUND[i]!;
        [w, v] = [w0 + (p * this.step[0]) / 5, v0 + (q * this.step[1]) / 5];
        if (Math.abs(w) > t.side * DEG + 1e-9 || Math.abs(v) > t.run * DEG + 1e-9) continue;
        [wire, nozzle] = rodsOf(s, [w, v, 0], t) as [Rod, Rod];
        free = this.part(wire, 0, 0, has) < 0;
      }
      const at = this.part(nozzle, 1, 0, has);
      if (by >= 0) hits?.add(by);
      if (at >= 0) hits?.add(at);
      // 이미 찾은 씨들보다 못하면 볼 것 없다
      const least = best.length < SEEDS ? -Infinity : best[best.length - 1]!.room;
      const top = !free ? -Infinity : at < 0 ? this.w.room(nozzle, has, 0, 1, 1) : this.w.room(nozzle, has, Math.max(least, -0.9 * nozzle.r), 0, 1);
      if (top === -Infinity) continue;
      for (const f of ROUND) {
        const h: Hold = [w, v, f];
        const rods = rodsOf(s, h, t);
        let m = top;
        for (const i of [2, 3]) {
          if (hits) {
            const q = this.part(rods[i]!, i, 0, has);
            if (q >= 0) hits.add(q);
          }
          if (m > least) m = this.w.room(rods[i]!, has, Math.max(least, -0.9 * rods[i]!.r), m, i);
        }
        if (m >= 1) return { h, room: m };
        if (m > least) put(h, m);
      }
    }
    let got: { h: Hold; room: number } | null = null;
    for (const x of best) {
      const q = this.polish(s, x.h, has, 1);
      if (!got || q.room > got.room) got = q;
      if (got.room >= 1) break;
    }
    if (!got || got.room < 0) {
      if (hits && got) this.free(s, got.h, has, 0, hits);
      return { h: null, room: got?.room ?? -Infinity };
    }
    return { h: this.ease(s, got.h, has, Math.min(0.5, got.room * 0.6)), room: got.room };
  }
  /** 손잡이의 쪽 30°마다 가장 넉넉한 빈 자세 하나씩(612차): 넣는 길은 이음을 따라갈 때의 자세가 아니라 손잡이가 열린 데를 보는 자세에 있다. 넉넉한 것부터 */
  around(s: Spot, has: Has): Hold[] {
    const best: ({ h: Hold; room: number } | undefined)[] = [];
    for (const [w, v] of this.nodes) {
      const [wire, nozzle] = rodsOf(s, [w, v, 0], this.t) as [Rod, Rod];
      if (this.part(wire, 0, 0, has) >= 0) continue;
      const top = this.w.room(nozzle, has, -0.9 * nozzle.r, 2, 1);
      if (top === -Infinity) continue;
      ROUND.forEach((f, i) => {
        const k = Math.floor((i * 12) / RING);
        const least = best[k]?.room ?? -Infinity;
        const rods = rodsOf(s, [w, v, f], this.t);
        let m = top;
        for (const j of [2, 3]) if (m > least) m = this.w.room(rods[j]!, has, Math.max(least, -0.9 * rods[j]!.r), m, j);
        if (m > least) best[k] = { h: [w, v, f], room: m };
      });
    }
    return best.flatMap((x) => (x ? [this.polish(s, x.h, has, 2)] : [])).filter((x) => x.room > 0.05).sort((p, q) => q.room - p.room).map((x) => x.h);
  }
}
/** 눈금 하나의 둘레 스물넷: 가까운 것부터 */
const AROUND: readonly (readonly [number, number])[] = Array.from({ length: 25 }, (_, i) => [(i % 5) - 2, Math.floor(i / 5) - 2] as const).filter(([p, q]) => p || q).sort((p, q) => Math.hypot(...p) - Math.hypot(...q));
/** 다듬어 볼 자세의 수 */
const SEEDS = 16;

// ───────────────────────── 이음을 따라가기 ─────────────────────────

/** 줄 하나(mm): 길이와, 길이로 찾는 자리 */
export interface Line {
  long: number;
  at(u: number): Spot;
  /** u에서 한 걸음의 가장 큰 길이 */
  pace(u: number): number;
}
export function lineOf(path: WeldPath, at: V3, mm: number): Line {
  const n = path.length / 6;
  const pts = Array.from({ length: n }, (_, i) => [0, 1, 2].map((k) => (at[k]! + path[i * 6 + k]!) * mm) as V3);
  const rays = Array.from({ length: n }, (_, i) => [0, 1, 2].map((k) => path[i * 6 + 3 + k]!) as V3);
  const upto = [0];
  for (let i = 1; i < n; i++) upto.push(upto[i - 1]! + len(sub(pts[i]!, pts[i - 1]!)));
  const long = upto[n - 1]!;
  /** 점마다의 접선: 앞뒤 토막의 가운데. 끝에서는 바로 곁의 꺾임을 이어 간다 */
  const chord = Array.from({ length: n - 1 }, (_, i) => unit(sub(pts[i + 1]!, pts[i]!)));
  const tans = pts.map((_, i): V3 => (n === 2 ? chord[0]! : i === 0 ? unit(along(along([0, 0, 0], chord[0]!, 1.5), chord[1]!, -0.5)) : i === n - 1 ? unit(along(along([0, 0, 0], chord[n - 2]!, 1.5), chord[n - 3]!, -0.5)) : unit(along(chord[i - 1]!, chord[i]!, 1))));
  const seg = (u: number): number => {
    let [a, b] = [0, n - 2];
    while (a < b) {
      const m = (a + b + 1) >> 1;
      if (upto[m]! <= u) a = m;
      else b = m - 1;
    }
    return a;
  };
  return {
    long,
    at: (u) => {
      const i = seg(u);
      const l = upto[i + 1]! - upto[i]!;
      const x = l > 0 ? Math.min(1, Math.max(0, (u - upto[i]!) / l)) : 0;
      const mix = (p: V3, q: V3): V3 => [0, 1, 2].map((k) => p[k]! + (q[k]! - p[k]!) * x) as V3;
      const t = unit(mix(tans[i]!, tans[i + 1]!));
      const n0 = mix(rays[i]!, rays[i + 1]!);
      // 활꼴만큼 현의 밖으로: 두 접선에 맞춘 3차식
      const [h1, h2] = [x * (1 - x) * (1 - x) * l, -x * x * (1 - x) * l];
      const base = mix(pts[i]!, pts[i + 1]!);
      const c = chord[i]!;
      const p = n === 2 ? base : ([0, 1, 2].map((k) => base[k]! + h1 * (tans[i]![k]! - c[k]! * dot(tans[i]!, c)) + h2 * (tans[i + 1]![k]! - c[k]! * dot(tans[i + 1]!, c))) as V3);
      return { p, t, n: unit(along(n0, t, -dot(n0, t))) };
    },
    pace: (u) => {
      if (n === 2) return PACE;
      const i = seg(u);
      const l = upto[i + 1]! - upto[i]!;
      const turn = Math.acos(Math.min(1, dot(tans[i]!, tans[i + 1]!))) + Math.acos(Math.min(1, dot(rays[i]!, rays[i + 1]!)));
      return Math.max(0.05, Math.min(PACE, turn > 0 ? (l * CURVE) / turn : PACE));
    },
  };
}
interface Seat {
  u: number;
  h: Hold;
}
/** 이어진 구간: 자세들과, 고쳐 잡은 자리들 */
interface Reach {
  from: number;
  to: number;
  seats: Seat[];
  /** 이 번호의 자세부터는 앞에서 이어 갈 수 없다 */
  cuts: number[];
}
const near = (a: number, b: number): number => {
  const d = b - a;
  return d - TURN * Math.round(d / TURN);
};
class Walk {
  /** join이 멈춘 자리 */
  private bad = 0;
  /** 마지막에 못 찾은 자리에서 모자란 만큼 */
  private short = 0;
  constructor(readonly hand: Hand, readonly line: Line, readonly has: Has) {}
  take(u: number, was: Hold | null): Hold | null {
    const { hand, has } = this;
    const s = this.line.at(u);
    if (was) {
      const plain: Hold = [0, 0, was[2]];
      if (hand.free(s, plain, has, 0.5)) return plain;
      if (hand.free(s, was, has, 0.5)) return hand.ease(s, was, has, 0.5);
      // 앞의 자세에서 이어 갈 수 있으면 그쪽을 먼저: 멀리 있는 다른 자세로 건너뛰면 고쳐 잡아야 한다
      const x = hand.polish(s, was, has, 1);
      if (x.room >= 0) return hand.ease(s, x.h, has, Math.min(0.5, 0.6 * x.room));
    }
    const { h, room } = hand.search(s, has);
    this.short = Math.max(0, 0 - room);
    return h;
  }
  /** 두 자세 사이를 이어 갈 수 있는지. 사이에 막힌 데가 있으면 그 자리 */
  private join(p: Seat, q: Seat, out: Seat[], cuts: number[]): boolean {
    const { hand, line, has } = this;
    const [s0, s1] = [line.at(p.u), line.at(q.u)];
    const u = (p.u + q.u) / 2;
    const s = line.at(u);
    const spin = near(p.h[2], q.h[2]);
    const h: Hold = [(p.h[0] + q.h[0]) / 2, (p.h[1] + q.h[1]) / 2, p.h[2] + spin / 2];
    const bend = Math.acos(Math.min(1, dot(s0.t, s1.t))) + Math.acos(Math.min(1, dot(s0.n, s1.n)));
    const turn = Math.abs(p.h[0] - q.h[0]) + Math.abs(p.h[1] - q.h[1]) + bend;
    const move = Math.abs(q.u - p.u);
    if (hand.sweeps(s, h, move / 2, turn / 2, Math.abs(spin) / 2, has)) {
      out.push(q);
      return true;
    }
    const small = move < FINE && turn + Math.abs(spin) < 0.05 * DEG;
    if (hand.free(s, h, has)) {
      if (small) {
        out.push(q);
        return true;
      }
      return this.join(p, { u, h }, out, cuts) && this.join({ u, h }, q, out, cuts);
    }
    if (move < FINE) {
      // 같은 자리에서 자세를 바꿔야 한다
      cuts.push(out.length);
      out.push(q);
      return true;
    }
    const other = this.take(u, p.h) ?? this.take(u, q.h);
    if (!other) {
      this.bad = u;
      return false;
    }
    const m = { u, h: other };
    return this.join(p, m, out, cuts) && this.join(m, q, out, cuts);
  }
  /** 비었던 good과 막힌 bad 사이의 끝 */
  private edge(good: Seat, bad: number): Seat {
    let [a, b] = [good, bad];
    const { tries } = this.hand;
    this.hand.tries = Math.max(32, tries);
    for (let more = 0; more < 6; more++) {
      let c = b;
      while (Math.abs(c - a.u) > FINE) {
        const u = (a.u + c) / 2;
        const h = this.take(u, a.h);
        if (h) a = { u, h };
        else c = u;
      }
      // 반으로 좁히다 한 번 놓치면 거기서 그친다: 조금 더 간 데를 더 촘촘히 보고, 되면 거기서부터 다시 좁힌다
      const u = a.u + Math.sign(b - a.u) * BEYOND;
      if (Math.abs(b - a.u) <= BEYOND) break;
      this.hand.tries = Math.max(64, tries);
      const h = this.take(u, a.h);
      this.hand.tries = Math.max(32, tries);
      if (!h) break;
      a = { u, h };
    }
    this.hand.tries = tries;
    return a;
  }
  /** u에서 자세 h로 넣은 토치를 떼지 않고 앞뒤로 어디까지 갈 수 있는지(612차): 그 자세들, 차례대로 */
  grow(u: number, h: Hold, from: number, to: number): Seat[] {
    const one = (end: number): Seat[] => {
      const got: Seat[] = [];
      let last: Seat = { u, h };
      while (Math.abs(end - last.u) > 1e-9) {
        const by = Math.min(this.line.pace(last.u), Math.abs(end - last.u));
        const next = last.u + Math.sign(end - last.u) * by;
        const x = this.take(next, last.h);
        const seat: Seat = x ? { u: next, h: x } : this.edge(last, next);
        const [more, cuts]: [Seat[], number[]] = [[], []];
        const ok = Math.abs(seat.u - last.u) > 1e-9 && this.join(last, seat, more, cuts);
        got.push(...(cuts.length ? more.slice(0, cuts[0]) : more));
        if (!x || !ok || cuts.length) break;
        last = seat;
      }
      return got;
    };
    return [...one(from).reverse(), { u, h }, ...one(to)];
  }
  /** from에서 to까지 되는 구간들 */
  run(from: number, to: number, onStep: (u: number) => void = () => {}): Reach[] {
    const { line } = this;
    const out: Reach[] = [];
    let now: Reach | null = null;
    let last: Seat | null = null;
    /** 막힌 것을 본 마지막 자리 */
    let shut = from;
    const open = (s: Seat): void => {
      const first = s.u - shut > FINE ? this.edge(s, shut) : s;
      now = { from: first.u, to: s.u, seats: [first], cuts: [] };
      out.push(now);
      last = first;
      if (first !== s) extend(s);
    };
    const close = (bad: number): void => {
      const end = this.edge(last!, bad);
      if (end.u > last!.u + 1e-9) {
        const more: Seat[] = [];
        const cuts: number[] = [];
        if (this.join(last!, end, more, cuts)) {
          now!.cuts.push(...cuts.map((c) => c + now!.seats.length));
          now!.seats.push(...more);
        }
      }
      now!.to = now!.seats[now!.seats.length - 1]!.u;
      now = null;
      last = null;
      shut = bad;
    };
    const extend = (s: Seat): void => {
      const more: Seat[] = [];
      const cuts: number[] = [];
      const ok = this.join(last!, s, more, cuts);
      now!.cuts.push(...cuts.map((c) => c + now!.seats.length));
      now!.seats.push(...more);
      last = now!.seats[now!.seats.length - 1]!;
      now!.to = last.u;
      if (ok) return;
      const { bad } = this;
      close(bad);
      open(s);
    };
    let u = from;
    for (;;) {
      onStep(u);
      const h: Hold | null = this.take(u, last ? (last as Seat).h : null);
      if (h) {
        if (now) extend({ u, h });
        else open({ u, h });
        if (u >= to) break;
        u = Math.min(to, u + line.pace(u));
      } else {
        if (now) close(u);
        shut = u;
        if (u >= to) break;
        // 토치를 u만큼 옮기면 여유는 많아야 u만큼 는다: 모자란 만큼은 건너뛴다(굽은 줄은 도는 만큼 짧게)
        const leap = Math.min(LEAP, Math.max(1.5, this.short));
        u = Math.min(to, u + (line.pace(u) >= PACE ? leap : 1.5));
      }
    }
    return out;
  }
}

// ───────────────────────── 넣는 길 ─────────────────────────

/** 자세에서 토치를 곧게 d로 빼며 닿는 것이 없으면 Infinity, 닿으면 거기까지의 거리(토치의 점이 가는 길에 살이 있으면 0): 빈 만큼씩 나아간다 */
function leaves(hand: Hand, s: Spot, h: Hold, d: V3, has: Has, hits?: Set<number>): number {
  const { lo, hi } = hand.w;
  const size = hand.far[3]!;
  // 토치가 부품들의 상자 밖으로 나가는 데까지
  let far = Infinity;
  for (let k = 0; k < 3; k++) if (Math.abs(d[k]!) > 1e-9) far = Math.min(far, ((d[k]! > 0 ? hi[k]! : lo[k]!) - s.p[k]!) / d[k]! + size / Math.abs(d[k]!));
  const rods = rodsOf(s, h, hand.t);
  for (const [c, l] of [[rods[1]!, rods[1]!.s0 + 0.3], [rods[1]!, rods[1]!.s1 - 0.3], [rods[3]!, rods[3]!.s0 + 0.3], [rods[3]!, rods[3]!.s1 - 0.3]] as const) if (hand.w.hit({ o: along(c.o, c.d, l), d, s0: 0, s1: far, r: WIRE }, has, hits) >= 0) return 0;
  let t = 0;
  while (t < far) {
    const at = { ...s, p: along(s.p, d, t) };
    // 처음에는 와이어가 이음에 닿아 있다: 와이어는 부풀리지 않는다
    const by = hand.room(at, h, has, 64, -0.01);
    if (by < 0) {
      if (hits) hand.free(at, h, has, 0, hits);
      return t;
    }
    // 벽을 따라 미끄러지면 빈 만큼이 늘 작다: 1 mm는 간다(그 사이에 드나들 수 있는 것은 0.02 mm쯤이다). 가는 와이어만 그 사이를 1 mm마다 본다
    // 두 벽에 겨우 든 자세는 처음에 조금씩 뺀다
    const step = Math.max(t < 2 ? 0.1 : 1, by);
    for (let q = 1; q < step; q++) if (hand.part({ ...rods[0]!, o: along(s.p, d, t + q) }, 0, 0, has) >= 0) return t;
    t += step;
  }
  return Infinity;
}
const CUBE: readonly V3[] = Array.from({ length: 27 }, (_, i): V3 => [(i % 3) - 1, (Math.floor(i / 3) % 3) - 1, Math.floor(i / 9) - 1]).filter((v) => v.some(Boolean)).map(unit);
/** 공 위에 고르게 흩은 쪽들: 좁게 열린 데로 나가는 길 */
const FINER: readonly V3[] = Array.from({ length: 200 }, (_, i): V3 => {
  const z = 1 - (2 * i + 1) / 200;
  const g = i * Math.PI * (3 - Math.sqrt(5));
  return [Math.sqrt(1 - z * z) * Math.cos(g), Math.sqrt(1 - z * z) * Math.sin(g), z];
});
/** 자세 하나에서 밖으로 나가는 곧은 길. first는 앞에서 된 쪽. 고른 쪽들이 모두 막히면 가장 멀리 간 넷의 둘레를 좁혀 가며 본다 */
function exit(hand: Hand, s: Spot, h: Hold, has: Has, first: V3 | null, hits?: Set<number>): V3 | null {
  const f = frameOf(s, h);
  const grip = rodsOf(s, h, hand.t)[3]!.d;
  // 이음의 틀에서: 나아가는 쪽과, 두 면이 직각이면 두 면에 나란한 쪽
  const b = cross(s.t, s.n);
  const [p0, q0] = [unit(along(s.n, b, 1)), unit(along(s.n, b, -1))];
  const turned = (v: V3): V3 => along(along(along([0, 0, 0], s.t, v[0]), p0, v[1]), q0, v[2]);
  const list: V3[] = [...(first ? [first] : []), grip, f.a, s.n, ...CUBE.map(turned).sort((p, q) => dot(q, grip) + dot(q, f.a) - dot(p, grip) - dot(p, f.a)), ...FINER.map(turned)];
  const got: { d: V3; far: number }[] = [];
  for (const [i, d] of list.entries()) {
    const far = leaves(hand, s, h, d, has, i < 32 ? hits : undefined);
    if (far === Infinity) return d;
    if (far > 0) got.push({ d, far });
  }
  got.sort((p, q) => q.far - p.far);
  for (const seed of got.slice(0, 4)) {
    let best = seed;
    for (let by = 0.35; by > 0.04; ) {
      const [x, y] = [unit(cross(best.d, Math.abs(best.d[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0])), [0, 0, 0] as V3];
      const z = cross(best.d, x);
      let next = best;
      for (let i = 0; i < 6; i++) {
        const g = (i * TURN) / 6 + by;
        const d = unit(along(along(along(y, best.d, 1), x, by * Math.cos(g)), z, by * Math.sin(g)));
        const far = leaves(hand, s, h, d, has);
        if (far === Infinity) return d;
        if (far > next.far + 1) next = { d, far };
      }
      if (next === best) by /= 2;
      else best = next;
    }
  }
  return null;
}
/** 그 자리에서 손잡이의 쪽과 기울기를 바꿔 가며: 나갈 수 있는 자세와 그 쪽 */
function exitAt(hand: Hand, s: Spot, h: Hold, has: Has, hits?: Set<number>): { h: Hold; d: V3 } | null {
  const own = exit(hand, s, h, has, null, hits);
  if (own) return { h, d: own };
  const v0 = 0.7 * hand.t.run * DEG;
  for (const [w, v] of [...(leanOf(h) > 1e-6 ? [[h[0], h[1]]] : []), [0, 0], [0, v0], [0, 0 - v0]])
    for (let i = 0; i < 8; i++) {
      const x: Hold = [w!, v!, h[2] + ((i + 0.5) * TURN) / 8];
      const d = hand.free(s, x, has, 0.1) ? exit(hand, s, x, has, null, hits) : null;
      if (d) return { h: x, d };
    }
  for (const x of hand.around(s, has)) {
    const d = exit(hand, s, x, has, null, hits);
    if (d) return { h: x, d };
  }
  return null;
}

// ───────────────────────── 이음마다 ─────────────────────────

/** 넣는 길이 있거나(ok) 없는 토막. out은 나가는 자리와 자세와 쪽 */
interface Part {
  from: number;
  to: number;
  seats: Seat[];
  turns: number;
  ok: boolean;
  out?: { u: number; h: Hold; d: V3 };
}
/** 이어진 구간을 넣는 길이 있는 것과 없는 것으로: 이어 갈 수 있는 토막마다 하나만 있으면 된다 */
function routed(hand: Hand, line: Line, has: Has, r: Reach): Part[] {
  const ends = [0, ...r.cuts, r.seats.length];
  const parts: Part[] = [];
  let way: V3 | null = null;
  const add = (seats: Seat[], ok: boolean, out?: Part['out']): void => {
    const last = parts[parts.length - 1];
    const [from, to] = [seats[0]!.u, seats[seats.length - 1]!.u];
    // 고쳐 잡는 데 곁의 짧은 토막은 그 자세들로만 보면 나갈 길이 없기도 하다: 다른 자세를 새로 찾아 본다
    if (!ok && to - from < 2)
      ok = [from, (from + to) / 2, to].every((u) => {
        const s = line.at(u);
        const { h } = hand.search(s, has);
        return !!h && !!exitAt(hand, s, h, has);
      });
    if (last && last.ok === ok) Object.assign(last, { to, seats: [...last.seats, ...seats], turns: last.turns + 1 });
    else parts.push({ from: last ? last.to : from, to, seats, turns: 0, ok, ...(out ? { out } : {}) });
  };
  for (let i = 1; i < ends.length; i++) {
    const seats = r.seats.slice(ends[i - 1]!, ends[i]!);
    if (!seats.length) continue;
    let ok = false;
    let out: Part['out'];
    for (const k of [...new Set([seats.length >> 1, 0, seats.length - 1])]) {
      const s = line.at(seats[k]!.u);
      way = exit(hand, s, seats[k]!.h, has, way);
      if (way) {
        ok = true;
        out = { u: seats[k]!.u, h: seats[k]!.h, d: way };
        break;
      }
    }
    // 손잡이를 다른 쪽으로 쥐면 나갈 수 있는 자리가 있으면: 그 자리에서 돌려 쥘 수 있거나, 그 자세로 이 토막을 다 갈 수 있으면 된다
    let first: Part['out'];
    for (const m of ok ? [] : spread(seats)) {
      const s = line.at(m.u);
      const got = exitAt(hand, s, m.h, has);
      if (!got) continue;
      const { h, d } = got;
      const swung = [0, TURN, -TURN].some((g) => swings(hand, s, m.h, [h[0], h[1], m.h[2] + near(m.h[2], h[2]) + g], has));
      first ??= { u: m.u, h, d };
      if (!swung && !spans(hand, line, has, seats, h)) continue;
      if (!swung) seats.forEach((x) => (x.h = h));
      out = { u: m.u, h, d };
      ok = true;
      break;
    }
    if (ok || !first) add(seats, ok, out);
    else for (const p of pieces(hand, line, has, seats, first)) add(p.seats, p.ok, p.out);
  }
  return parts;
}
/** 토막에서 나갈 길을 찾아볼 자리 다섯 */
const spread = (seats: readonly Seat[]): Seat[] => [...new Set([0.5, 0, 1, 0.25, 0.75].map((v) => Math.round(v * (seats.length - 1))))].map((k) => seats[k]!);
/**
 * 걸어온 자세로는 나갈 수 없지만 다른 자세로 나갈 수 있는 자리가 있는 토막을, 그 자세로 넣어 이어 갈 수 있는 데까지씩 나눈다(612차 — 전에는 토막 하나를 한 자세로 다 갈 수 없으면 모른다고 했다).
 * 남은 데에서 다시 찾는다. 나누는 것은 열두 번까지
 */
function pieces(hand: Hand, line: Line, has: Has, seats: readonly Seat[], first: NonNullable<Part['out']>): Pick<Part, 'seats' | 'ok' | 'out'>[] {
  const walk = new Walk(hand, line, has);
  let left = 12;
  const cut = (l: Seat[], known?: NonNullable<Part['out']>): Pick<Part, 'seats' | 'ok' | 'out'>[] => {
    let out = known;
    if (!out && left > 0)
      for (const m of spread(l)) {
        const got = exitAt(hand, line.at(m.u), m.h, has);
        if (got) {
          out = { u: m.u, ...got };
          break;
        }
      }
    if (!out) return [{ seats: l, ok: false }];
    left--;
    const [from, to] = [l[0]!.u, l[l.length - 1]!.u];
    const own = walk.grow(out.u, out.h, from, to);
    const [a, b] = [own[0]!.u, own[own.length - 1]!.u];
    /** 남은 데: 끝을 이어 온 자리에 맞춘다(사이의 몇 mm를 본 것으로 치지 않게) */
    const rest = (p: number, q: number): Seat[] => {
      const at = (u: number): Seat => {
        const by = l.reduce((m, x) => (Math.abs(x.u - u) < Math.abs(m.u - u) ? x : m));
        return { u, h: walk.take(u, by.h) ?? by.h };
      };
      return [at(p), ...l.filter((x) => x.u > p + FINE && x.u < q - FINE), at(q)];
    };
    return [...(a > from + FINE ? cut(rest(from, a)) : []), { seats: own, ok: true, out }, ...(b < to - FINE ? cut(rest(b, to)) : [])];
  };
  return cut([...seats], first);
}
/** 한 자리에서 자세 p를 q로 돌려 쥐는 동안 닿는 것이 없는지 */
function swings(hand: Hand, s: Spot, p: Hold, q: Hold, has: Has, deep = 0): boolean {
  const m: Hold = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2];
  if (hand.sweeps(s, m, 0, (Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1])) / 2, Math.abs(p[2] - q[2]) / 2, has)) return true;
  return deep < 9 && hand.free(s, m, has) && swings(hand, s, p, m, has, deep + 1) && swings(hand, s, m, q, has, deep + 1);
}
/** 자세 h 하나로 토막 전체를 갈 수 있는지 */
function spans(hand: Hand, line: Line, has: Has, seats: readonly Seat[], h: Hold): boolean {
  const walk = (a: number, b: number): boolean => {
    const s = line.at((a + b) / 2);
    const [p, q] = [line.at(a), line.at(b)];
    const turn = Math.acos(Math.min(1, dot(p.t, q.t))) + Math.acos(Math.min(1, dot(p.n, q.n)));
    if (hand.sweeps(s, h, (b - a) / 2, turn / 2, 0, has)) return true;
    return b - a > FINE && hand.free(s, h, has) && walk(a, (a + b) / 2) && walk((a + b) / 2, b);
  };
  return seats.every((x, i) => hand.free(line.at(x.u), h, has) && (!i || walk(seats[i - 1]!.u, x.u)));
}

/** 시험과 자가 본다: 대어 본 원기둥의 수와, 이음 · 쪽 · 줄마다 걸은 자세들 */
export interface TorchDebug {
  tried: number;
  walks: { seam: number; line: number; side: number; parts: { from: number; to: number; ok: boolean; seats: { u: number; h: Hold }[]; out?: { u: number; h: Hold; d: V3 } }[] }[];
}
export function findTorch(ask: TorchAsk, onProgress: (done: number, total: number) => void = () => {}, debug?: TorchDebug): TorchResult {
  const { mm, torch } = ask;
  const world = new World(ask);
  const hand = new Hand(world, torch);
  const lines = ask.seams.map((j) => j.sides.map((l) => l.map((p) => lineOf(p, j.at, mm))));
  const whole = lines.flat(2).reduce((n, l) => n + l.long, 0);
  /** 진행: 이음을 따라가는 것 뒤에, 막힌 데마다 무엇을 뒤로 미룰지 보는 몫을 셋에 하나쯤 남긴다 */
  const total = Math.max(1, Math.ceil(1.4 * whole));
  let before = 0;
  /** 안 되는 구간들: 다 본 뒤에 무엇을 뒤로 미룰지 함께 고른다. alone은 하나만 없어도 가운데가 되는 부품들 */
  interface Lost {
    run: TorchRun;
    line: Line;
    pair: Has;
    alone: number[];
    names: number[];
  }
  const lost: Lost[] = [];
  /** 한 자리에서 되는지: 자세가 있고 밖으로 나갈 수 있다. names에는 막은 것 */
  const can = (s: Spot, has: Has, names?: Set<number>): boolean => {
    const { h } = hand.search(s, has, names);
    return !!h && !!exitAt(hand, s, h, has, names);
  };
  const seams = ask.seams.map((j, no): TorchResult['seams'][number] => {
    const pair: Has = (i) => i === j.a || i === j.b;
    return {
      sides: lines[no]!.map((side, sideNo): TorchSide => ({
        long: side.reduce((n, l) => n + l.long, 0),
        runs: side.flatMap((line, k): TorchRun[] => {
          if (!(line.long > 2 * FINE)) return [];
          const got = new Walk(hand, line, ALL).run(0, line.long, (u) => onProgress(Math.floor(before + u), total)).flatMap((r) => routed(hand, line, ALL, r));
          before += line.long;
          debug?.walks.push({ seam: no, side: sideNo, line: k, parts: got });
          const out: TorchRun[] = [];
          const miss = (from: number, to: number, state: 'no' | 'way', hold: Hold): void => {
            const at = (from + to) / 2;
            if (state === 'no' && to - from < SHORT && from > 0 && to < line.long) {
              // 되는 구간 사이의 짧은 틈은 좁은 자세를 놓친 것일 수 있다: 훨씬 촘촘히 한 번 더 걸어 본다(줄의 끝에 남은 것은 대개 구석이고, 끝을 좁힐 때 이미 더 봤다)
              const { tries } = hand;
              hand.tries = 64;
              const more = new Walk(hand, line, ALL).run(from, to).flatMap((r) => routed(hand, line, ALL, r));
              hand.tries = tries;
              if (more.length === 1 && more[0]!.ok && more[0]!.from <= from + FINE && more[0]!.to >= to - FINE) {
                out.push(okRun({ ...more[0]!, from, to }));
                return;
              }
            }
            const run: TorchRun = { state, line: k, from, to, lean: 0, turns: 0, at, hold, hits: [], before: false };
            out.push(run);
            const s = line.at(at);
            if (!can(s, pair)) {
              // 두 부품 가운데 하나만 있으면 되는지로, 어느 쪽의 모양인지
              const own = [j.a, j.b].filter((x) => !can(s, (i) => i === x));
              run.hits = own.length ? own : [j.a, j.b];
              return;
            }
            const seen = new Set<number>();
            can(s, ALL, seen);
            const names = [...seen].filter((x) => !pair(x));
            lost.push({ run, line, pair, names, alone: names.slice(0, 24).filter((x) => can(s, (i) => i !== x)) });
          };
          const middle = (r: { from: number; to: number; seats: Seat[] }): Seat => r.seats.reduce((x, q) => (Math.abs(q.u - (r.from + r.to) / 2) < Math.abs(x.u - (r.from + r.to) / 2) ? q : x));
          const okRun = (r: { from: number; to: number; seats: Seat[]; turns: number }): TorchRun => {
            const m = middle(r);
            return { state: 'ok', line: k, from: r.from, to: r.to, lean: r.seats.reduce((x, q) => Math.max(x, leanOf(q.h)), 0), turns: r.turns, at: m.u, hold: m.h, hits: [], before: false };
          };
          let at = 0;
          // 0.2 mm가 안 되는 토막은 셈의 끝자리다: 앞뒤의 막힌 데에 넣는다
          for (let i = got.length - 1; i >= 0; i--) if (got[i]!.to - got[i]!.from < SLIVER && line.long > 2 * SLIVER) got.splice(i, 1);
          const plain = (u: number): Hold => {
            const by = got.flatMap((r) => r.seats).reduce<Seat | null>((m, q) => (!m || Math.abs(q.u - u) < Math.abs(m.u - u) ? q : m), null);
            return [0, 0, by?.h[2] ?? 0];
          };
          for (const r of got) {
            if (r.from > at + 2 * FINE) miss(at, r.from, 'no', plain((at + r.from) / 2));
            if (r.ok) out.push(okRun(r));
            else miss(r.from, r.to, 'way', middle(r).h);
            at = r.to;
          }
          if (line.long > at + 2 * FINE) miss(at, line.long, 'no', plain((at + line.long) / 2));
          // 맞닿은 되는 구간들은 고쳐 잡는 데가 하나 더 있는 한 구간이다
          return out.reduce<TorchRun[]>((l, x) => {
            const last = l[l.length - 1];
            if (last?.state !== 'ok' || x.state !== 'ok' || x.from > last.to + 2 * FINE) return [...l, x];
            const more = x.to - x.from > last.to - last.from ? x : last;
            return [...l.slice(0, -1), { ...last, to: x.to, lean: Math.max(last.lean, x.lean), turns: last.turns + x.turns + 1, at: more.at, hold: more.hold }];
          }, []);
        }),
      })),
    };
  });
  // ── 무엇을 뒤로 미룰지: 하나로 되는 구간은 가장 많은 구간을 함께 푸는 부품으로. 이음마다 다른 부품을 말하면 서로 먼저여야 한다고 하게 된다 ──
  const left = new Set(lost.filter((x) => x.alone.length));
  while (left.size) {
    const sums = new Map<number, number>();
    for (const x of left) for (const q of x.alone) sums.set(q, (sums.get(q) ?? 0) + x.run.to - x.run.from);
    const [best] = [...sums].reduce((m, q) => (q[1] > m[1] + 1e-6 || (q[1] > m[1] - 1e-6 && q[0] > m[0]) ? q : m));
    for (const x of left)
      if (x.alone.includes(best)) {
        x.run.hits = [best];
        left.delete(x);
      }
  }
  for (const [no, { run, line, pair, names }] of lost.entries()) {
    onProgress(Math.floor(whole * (1 + (0.4 * no) / lost.length)), total);
    const without = (list: ReadonlySet<number>): Has => (i) => !list.has(i);
    const gone = new Set(run.hits);
    let s = line.at(run.at);
    let done = false;
    for (let round = 0; round < 6 && !done; round++) {
      if (round || !gone.size) {
        if (!can(s, pair)) break;
        const more = fewest(s, gone, pair);
        if (!more.length) break;
        more.forEach((x) => gone.add(x));
      }
      const parts = new Walk(hand, line, without(gone)).run(run.from, run.to).flatMap((r) => routed(hand, line, without(gone), r));
      let at = run.from;
      const slack = Math.min(SLIVER, (run.to - run.from) / 8);
      for (const p of parts) if (p.ok && p.from <= at + slack) at = Math.max(at, p.to);
      done = at >= run.to - slack;
      s = line.at((at + (parts.find((p) => p.ok && p.from > at)?.from ?? run.to)) / 2);
    }
    [run.hits, run.before] = done ? [[...gone].sort((p, q) => p - q), true] : [names, false];
  }
  /** gone에 더해 이 자리가 되게 하는 가장 적은 부품들 */
  function fewest(s: Spot, gone: ReadonlySet<number>, pair: Has): number[] {
    const has = (more: Iterable<number>): Has => {
      const all = new Set([...gone, ...more]);
      return (i) => !all.has(i);
    };
    let more: number[] = [];
    for (let i = 0; i < 40; i++) {
      const seen = new Set<number>();
      if (can(s, has(more), seen)) break;
      const fresh = [...seen].filter((x) => !pair(x) && !gone.has(x) && !more.includes(x));
      // 막은 것의 이름을 더 모르면 모두 뺀 데서 시작한다
      more = [...more, ...(fresh.length ? fresh : world.bodies.flatMap((_, x) => (pair(x) || gone.has(x) || more.includes(x) ? [] : [x])))];
    }
    // 없어도 되는 것을 되돌린다: 반씩, 그다음 하나씩
    for (let size = Math.ceil(more.length / 2); size >= 1; size = size > 1 ? Math.ceil(size / 2) : 0)
      for (let i = 0; i < more.length; ) {
        const less = [...more.slice(0, i), ...more.slice(i + size)];
        if (can(s, has(less))) more = less;
        else i += size;
      }
    return more;
  }
  onProgress(total, total);
  if (debug) debug.tried = world.tried;
  return { seams };
}
