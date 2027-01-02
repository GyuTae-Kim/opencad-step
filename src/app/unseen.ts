/**
 * 밖에서 보이지 않는 부품(626차 — 순수, DOM 없음. 견주기 워커): 정보를 지운 STEP에서 뺄 부품을 사람이 고르게, 담을 부품마다 밖의 어느 쪽에서든 보이는 데가 있는지 찾는다.
 *
 * 틀려도 되는 쪽은 하나다: 가려진 것을 보인다고 할 수는 있어도, 보이는 것을 가려졌다고 하지 않게 여러 길로 찾고 하나라도 보이면 보이는 것이다.
 * - 부품의 겉에 점을 뿌려(넓이대로 256개, 면마다 몇 개씩) 정한 방향 206쪽으로 광선을 쏜다. 아무것에도 걸리지 않고 나가면 그쪽에서 그 점이 보인다
 * - 그래도 보이지 않으면 담을 부품들의 면마다 그 곁의 빈 데(구멍의 속 · 벽 사이의 틈)에 점을 놓고, 한쪽이 밖으로 나가는 줄을 찾아 조금씩 흔들며 반대쪽이 무엇에 닿는지 본다. 그 틈으로 보일 만한 쪽에 놓인 부품은 그 점들을 겨눠 본다: 좁은 구멍으로만 보이는 것은 정한 방향에서는 놓친다
 * - 비쳐 보이는 부품은 아무것도 가리지 않는 것으로 친다
 * - 그래도 보이지 않으면, 찾은 틈으로 온 겉에서 수천 개를 더 쏘고, 틈을 가장 깊이 지난 줄들을 조금씩 흔들어 나가 본다(627차): 겉의 아주 적은 데만 보이는 것도 「거의 보이지 않음」으로 가른다
 * 보이지 않는 것은 다시, 벽에서 튀기며 밖이나 밖으로 난 틈에 닿는 길이 있는지(none — 틈으로 이어져 있다) 없는지(shut)로 가른다.
 * 일의 양: 보이는 부품은 점 32개의 광선, 거의 보이지 않는 부품은 5만 개 남짓, 보이지 않는 부품은 5만 개까지. 틈은 면마다 광선 수백 개와, 그 틈의 쪽에 놓인 보이지 않는 부품마다 200개까지(점을 고르는 일은 면의 수 × 보이지 않는 부품의 점의 수)
 */
import { type Bvh, buildBvh, raycastTriangles } from 'opencad-viewer3d/bvh';

export interface UnseenMesh {
  positions: Float32Array;
  indices?: Uint32Array;
  matrix?: readonly number[];
  origin?: readonly number[];
  /** 면마다의 첫 삼각형(면 표). 없으면 삼각형 둘씩을 한 면으로 본다 */
  triStart?: ArrayLike<number>;
  /** 비쳐 보이는 것 */
  clear?: true;
}
export interface UnseenAsk {
  id: number;
  type: 'unseen';
  meshes: UnseenMesh[];
  /** 놓인 자리마다의 그물들(meshes의 번호) */
  seats: number[][];
}
/** open 보인다, some 보이는 넓이가 LITTLE보다 작다, none 보이지 않지만 틈으로 밖과 이어져 있다, shut 밖으로 난 틈도 찾지 못했다 */
export interface Sight {
  kind: 'open' | 'some' | 'none' | 'shut';
  /** 보이는 넓이의 몫(0이면 POINTS개의 점에서는 보이지 않고 좁은 틈으로만 보인다) */
  share: number;
  /** 정한 방향 가운데 보이는 것의 수 */
  ways: number;
}
export type UnseenAnswer = { id: number; type: 'progress'; fraction: number } | { id: number; type: 'unseen'; sights: Sight[] } | { id: number; type: 'error'; message: string };

type V3 = [number, number, number];
/** 거의 보이지 않는다고 적을 몫 */
export const LITTLE = 0.05;
/** 부품마다 넓이대로 뿌릴 점 */
export const POINTS = 256;
/** 남겨 둘 틈의 자리 */
const DOORS = 400;
/** 면마다 더 뿌릴 점 */
const MORE = 800;
/** 먼저 볼 점과, 그 가운데 이만큼 보이면 더 보지 않는 수 */
const [FIRST, ENOUGH] = [32, 6];
/** 틈을 찾을 자리(면마다), 찾은 틈에서 줄을 흔들어 볼 수, 가까운 점마다 겨눌 수, 한 번씩 겨눌 아무 점 */
const [SPOTS, SHAKES, AIMS, ANY] = [12, 60, 8, 64];
/** 마지막에 더 쏠 줄(627차): 부품마다 온 겉에서, 그 가운데 틈을 가장 깊이 지난 줄의 수와 그 줄마다 더듬을 수. 모두 LAST개쯤까지로 줄인다 */
const [DIVES, CLIMBS, STEPS, LAST] = [6000, 24, 250, 600_000];
/** 정한 방향: 여섯 축과, 고르게 흩은 것 */
export const WAYS: readonly V3[] = [
  ...([[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as V3[]),
  ...Array.from({ length: 200 }, (_, i): V3 => {
    const z = 1 - (2 * i + 1) / 200;
    const r = Math.sqrt(1 - z * z);
    return [r * Math.cos(i * 2.399963229728653), r * Math.sin(i * 2.399963229728653), z];
  }),
];
export const WAY_COUNT = WAYS.length;

/** 씨가 정해진 무작위: 같은 물음에는 같은 답 */
function dice(s: number): () => number {
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 그물 하나의 꼴(놓인 자리들이 함께 쓴다) */
interface Form {
  P: Float32Array;
  I: Uint32Array | undefined;
  tree: Bvh;
  /** 삼각형까지의 넓이의 합(제 좌표) */
  sum: Float64Array;
  start: ArrayLike<number>;
}
/** 놓인 그물 하나 */
interface Spot {
  form: Form;
  seat: number;
  clear: boolean;
  /** 제 좌표 → 장면: 세 기둥과 옮김. back은 그 역 */
  m: Float64Array;
  back: Float64Array;
}
const at = (m: Float64Array, x: number, y: number, z: number, w: number): V3 => [m[0]! * x + m[3]! * y + m[6]! * z + m[9]! * w, m[1]! * x + m[4]! * y + m[7]! * z + m[10]! * w, m[2]! * x + m[5]! * y + m[8]! * z + m[11]! * w];
const unit = (v: V3): V3 => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const go = (p: V3, d: V3, t: number): V3 => [p[0] + d[0] * t, p[1] + d[1] * t, p[2] + d[2] * t];
const turned = (d: V3): V3 => [-d[0], -d[1], -d[2]];

function formOf({ positions: P, indices: I, triStart }: UnseenMesh): Form {
  const n = (I ? I.length : P.length / 3) / 3;
  const sum = new Float64Array(n);
  let all = 0;
  for (let t = 0; t < n; t++) {
    const [a, b, c] = corners(P, I, t);
    const k = cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]);
    all += Math.hypot(k[0], k[1], k[2]) / 2 || 0;
    sum[t] = all;
  }
  return { P, I, tree: buildBvh('triangle', P, I), sum, start: triStart && triStart.length > 1 ? triStart : Array.from({ length: Math.ceil(n / 2) + 1 }, (_, i) => Math.min(n, 2 * i)) };
}
function corners(P: Float32Array, I: Uint32Array | undefined, t: number): [V3, V3, V3] {
  return [0, 1, 2].map((k): V3 => {
    const i = (I ? I[t * 3 + k]! : t * 3 + k) * 3;
    return [P[i]!, P[i + 1]!, P[i + 2]!];
  }) as [V3, V3, V3];
}
/** 세 기둥과 옮김의 역. 납작하게 눌린 자리면 null */
function inverse(m: Float64Array): Float64Array | null {
  const [a, b, c, d, e, f, g, h, i, x, y, z] = m as unknown as number[] as [number, number, number, number, number, number, number, number, number, number, number, number];
  const [A, B, C] = [e * i - f * h, f * g - d * i, d * h - e * g];
  const det = a * A + b * B + c * C;
  if (!(Math.abs(det) > 0)) return null;
  const r = [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map((v) => v / det) as number[];
  return Float64Array.from([...r, -(r[0]! * x + r[3]! * y + r[6]! * z), -(r[1]! * x + r[4]! * y + r[7]! * z), -(r[2]! * x + r[5]! * y + r[8]! * z)]);
}

/** 장면 하나: 어느 자리에서 어느 쪽으로 쏜 광선이 처음 만나는 것 */
class Stage {
  readonly spots: Spot[] = [];
  /** 장면의 크기 */
  readonly size: number;
  private readonly walls: Spot[];
  private readonly top: Bvh | null;
  private readonly mid: V3;
  constructor({ meshes, seats }: Pick<UnseenAsk, 'meshes' | 'seats'>) {
    const forms = new Map<Float32Array, Form>();
    seats.forEach((list, seat) => {
      for (const i of list) {
        const x = meshes[i]!;
        if (!x.positions.length) continue;
        let form = forms.get(x.positions);
        if (!form) forms.set(x.positions, (form = formOf(x)));
        const M = x.matrix;
        const o = x.origin ?? [0, 0, 0];
        const m = Float64Array.from(M ? [M[0]!, M[1]!, M[2]!, M[4]!, M[5]!, M[6]!, M[8]!, M[9]!, M[10]!, M[12]!, M[13]!, M[14]!] : [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]);
        // 그물이 제 원점에서 떨어져 적혔으면 그만큼을 옮김에 더한다
        m.set(at(m, o[0]!, o[1]!, o[2]!, 1), 9);
        const back = inverse(m);
        if (back) this.spots.push({ form, seat, clear: !!x.clear, m, back });
      }
    });
    const boxes = this.spots.map(({ form: { tree }, m }) => {
      const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
      if (tree.count) for (let k = 0; k < 8; k++) at(m, tree.box[k & 1 ? 3 : 0]!, tree.box[k & 2 ? 4 : 1]!, tree.box[k & 4 ? 5 : 2]!, 1).forEach((v, i) => void ((b[i] = Math.min(b[i]!, v)), (b[i + 3] = Math.max(b[i + 3]!, v))));
      return b;
    });
    const all = boxes.reduce((m, b) => m.map((v, i) => (i < 3 ? Math.min(v, b[i]!) : Math.max(v, b[i]!))), [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]);
    this.size = Math.hypot(all[3]! - all[0]!, all[4]! - all[1]!, all[5]! - all[2]!) || 1;
    this.mid = [0, 1, 2].map((k) => (all[k]! + all[k + 3]!) / 2 || 0) as V3;
    this.walls = this.spots.filter((s, i) => !s.clear && boxes[i]![0]! < Infinity);
    // 놓인 그물들의 상자를, 그 대각선을 토막으로 삼아 나무에 담는다. 32비트로 줄며 깎이는 만큼 넉넉히
    const pad = 2e-6 * this.size;
    const own = boxes.filter((b, i) => !this.spots[i]!.clear && b[0]! < Infinity);
    this.top = own.length ? buildBvh('segment', Float32Array.from(own.flatMap((b) => b.map((v, i) => v - this.mid[i % 3]! + (i < 3 ? -pad : pad)))), undefined, 2) : null;
  }
  /** 처음 만나는 그물과 거기까지. 나가면 null */
  first(p: V3, d: V3): { t: number; spot: Spot; tri: number } | null {
    const { top, walls } = this;
    if (!top) return null;
    const [ox, oy, oz] = [p[0] - this.mid[0], p[1] - this.mid[1], p[2] - this.mid[2]];
    const [ix, iy, iz] = [1 / (d[0] || 1e-300), 1 / (d[1] || 1e-300), 1 / (d[2] || 1e-300)];
    const { box, node, order } = top;
    let best: { t: number; spot: Spot; tri: number } | null = null;
    let far = Infinity;
    const enter = (n: number): number => {
      const i = n * 6;
      const [ax, bx, ay, by, az, bz] = [(box[i]! - ox) * ix, (box[i + 3]! - ox) * ix, (box[i + 1]! - oy) * iy, (box[i + 4]! - oy) * iy, (box[i + 2]! - oz) * iz, (box[i + 5]! - oz) * iz];
      const lo = Math.max(0, Math.min(ax, bx), Math.min(ay, by), Math.min(az, bz));
      return lo <= Math.min(far, Math.max(ax, bx), Math.max(ay, by), Math.max(az, bz)) ? lo : Infinity;
    };
    const todo = [0];
    for (let n = todo.pop(); n !== undefined; n = todo.pop()) {
      if (enter(n) === Infinity) continue;
      const [a, many] = [node[n * 2]!, node[n * 2 + 1]!];
      if (!many) {
        if (enter(a) < enter(a + 1)) todo.push(a + 1, a);
        else todo.push(a, a + 1);
        continue;
      }
      for (let j = a; j < a + many; j++) {
        const spot = walls[order[j]!]!;
        const { form, back } = spot;
        const h = raycastTriangles(form.tree, form.P, form.I, at(back, p[0], p[1], p[2], 1), at(back, d[0], d[1], d[2], 0), far);
        if (h) [far, best] = [h.t, { t: h.t, spot, tri: h.tri }];
      }
    }
    return best;
  }
  /** 지난번에 막은 것: 곁의 광선도 대개 같은 것에 막힌다 */
  private was: Spot | null = null;
  private readonly stack = new Uint32Array(256);
  /** 무엇에든 막히는지만(처음 만나는 것을 찾지 않아 몇 배 빠르다 — 보이는지는 이것으로 본다) */
  blocked(p: V3, d: V3): boolean {
    const { top, walls, stack } = this;
    if (!top) return false;
    if (this.was && struck(this.was, p, d)) return true;
    const [ox, oy, oz] = [p[0] - this.mid[0], p[1] - this.mid[1], p[2] - this.mid[2]];
    const [ix, iy, iz] = [1 / (d[0] || 1e-300), 1 / (d[1] || 1e-300), 1 / (d[2] || 1e-300)];
    const { box, node, order } = top;
    let sp = 0;
    stack[sp++] = 0;
    while (sp) {
      const n = stack[--sp]!;
      if (!slab(box, n * 6, ox, oy, oz, ix, iy, iz)) continue;
      const a = node[n * 2]!;
      const many = node[n * 2 + 1]!;
      if (!many) {
        stack[sp++] = a;
        stack[sp++] = a + 1;
        continue;
      }
      for (let j = a; j < a + many; j++) {
        const spot = walls[order[j]!]!;
        if (spot !== this.was && struck(spot, p, d)) {
          this.was = spot;
          return true;
        }
      }
    }
    return false;
  }
  /** 그물의 삼각형 t 위의 점(u, v는 0 ~ 1)과 그 면의 쪽 */
  point({ form: { P, I }, m }: Spot, t: number, u: number, v: number): { p: V3; n: V3 } {
    const [a, b, c] = corners(P, I, t).map((q) => at(m, q[0], q[1], q[2], 1)) as [V3, V3, V3];
    const r = Math.sqrt(u);
    const [x, y, z] = [1 - r, r * (1 - v), r * v];
    return { p: [a[0] * x + b[0] * y + c[0] * z, a[1] * x + b[1] * y + c[1] * z, a[2] * x + b[2] * y + c[2] * z], n: unit(cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]])) };
  }
}
/** 광선이 상자를 지나는지 */
function slab(box: Float32Array, i: number, ox: number, oy: number, oz: number, ix: number, iy: number, iz: number): boolean {
  let lo = (box[i]! - ox) * ix;
  let hi = (box[i + 3]! - ox) * ix;
  if (lo > hi) [lo, hi] = [hi, lo];
  let a = (box[i + 1]! - oy) * iy;
  let b = (box[i + 4]! - oy) * iy;
  if (a > b) [a, b] = [b, a];
  if (a > lo) lo = a;
  if (b < hi) hi = b;
  a = (box[i + 2]! - oz) * iz;
  b = (box[i + 5]! - oz) * iz;
  if (a > b) [a, b] = [b, a];
  if (a > lo) lo = a;
  if (b < hi) hi = b;
  return hi >= 0 && lo <= hi;
}
const DEEP = new Uint32Array(256);
/** 놓인 그물 하나의 어느 삼각형이든 광선이 만나는지 */
function struck({ form: { tree, P, I }, back: m }: Spot, p: V3, d: V3): boolean {
  if (!tree.count) return false;
  const ox = m[0]! * p[0] + m[3]! * p[1] + m[6]! * p[2] + m[9]!;
  const oy = m[1]! * p[0] + m[4]! * p[1] + m[7]! * p[2] + m[10]!;
  const oz = m[2]! * p[0] + m[5]! * p[1] + m[8]! * p[2] + m[11]!;
  const dx = m[0]! * d[0] + m[3]! * d[1] + m[6]! * d[2];
  const dy = m[1]! * d[0] + m[4]! * d[1] + m[7]! * d[2];
  const dz = m[2]! * d[0] + m[5]! * d[1] + m[8]! * d[2];
  const [ix, iy, iz] = [1 / (dx || 1e-300), 1 / (dy || 1e-300), 1 / (dz || 1e-300)];
  const { box, node, order } = tree;
  let sp = 0;
  DEEP[sp++] = 0;
  while (sp) {
    const n = DEEP[--sp]!;
    if (!slab(box, n * 6, ox, oy, oz, ix, iy, iz)) continue;
    const a = node[n * 2]!;
    const many = node[n * 2 + 1]!;
    if (!many) {
      DEEP[sp++] = a;
      DEEP[sp++] = a + 1;
      continue;
    }
    for (let j = a; j < a + many; j++) {
      const t = order[j]! * 3;
      const [u, v, w] = I ? [I[t]! * 3, I[t + 1]! * 3, I[t + 2]! * 3] : [t * 3, t * 3 + 3, t * 3 + 6];
      const [ax, ay, az] = [P[u]!, P[u + 1]!, P[u + 2]!];
      const [ex, ey, ez] = [P[v]! - ax, P[v + 1]! - ay, P[v + 2]! - az];
      const [fx, fy, fz] = [P[w]! - ax, P[w + 1]! - ay, P[w + 2]! - az];
      const [hx, hy, hz] = [dy * fz - dz * fy, dz * fx - dx * fz, dx * fy - dy * fx];
      const det = ex * hx + ey * hy + ez * hz;
      if (!det) continue;
      const [sx, sy, sz] = [ox - ax, oy - ay, oz - az];
      const x = (sx * hx + sy * hy + sz * hz) / det;
      if (!(x >= -EDGE && x <= 1 + EDGE)) continue;
      const [qx, qy, qz] = [sy * ez - sz * ey, sz * ex - sx * ez, sx * ey - sy * ex];
      const y = (dx * qx + dy * qy + dz * qz) / det;
      if (y >= -EDGE && x + y <= 1 + EDGE && (fx * qx + fy * qy + fz * qz) / det >= 0) return true;
    }
  }
  return false;
}
/** 두 삼각형이 함께 쓰는 변으로 새지 않게 넓혀 보는 만큼(삼각형의 변의 몫) */
const EDGE = 1e-7;
/** sum에서 v가 드는 자리 */
function indexOf(sum: Float64Array, v: number): number {
  let [lo, hi] = [0, sum.length - 1];
  while (lo < hi) {
    const k = (lo + hi) >> 1;
    if (sum[k]! > v) hi = k;
    else lo = k + 1;
  }
  return lo;
}

/** 담을 자리마다 밖에서 보이는지 */
export function findUnseen(ask: Pick<UnseenAsk, 'meshes' | 'seats'>, progress: (fraction: number) => void = () => {}): Sight[] {
  const stage = new Stage(ask);
  const rand = dice(626);
  const own = ask.seats.map((): Spot[] => []);
  for (const s of stage.spots) own[s.seat]!.push(s);
  /** 면에서 떨어져 쏘기 시작할 만큼: 맞닿은 면의 셈이 어긋나는 만큼보다 조금 크게 */
  const lift = 1e-6 * stage.size;
  const free = (p: V3, d: V3): boolean => !stage.blocked(go(p, d, lift), d);

  /** 그 자리의 겉에 뿌린 점들: 넓이대로 POINTS개, 그 뒤에 면마다 몇 개씩(모두 MORE개쯤까지) */
  const areas = (spots: readonly Spot[]): { scale: number[]; total: number } => {
    const scale = spots.map(({ m, form }) => {
      const k = Math.cbrt(Math.abs(m[0]! * (m[4]! * m[8]! - m[5]! * m[7]!) - m[1]! * (m[3]! * m[8]! - m[5]! * m[6]!) + m[2]! * (m[3]! * m[7]! - m[4]! * m[6]!)));
      return form.sum.length ? form.sum[form.sum.length - 1]! * k * k : 0;
    });
    return { scale, total: scale.reduce((n, v) => n + v, 0) };
  };
  /** 온 겉에서 part(0 ~ 1)만큼 간 삼각형 */
  const triAt = (spots: readonly Spot[], { scale, total }: ReturnType<typeof areas>, part: number): { spot: Spot; tri: number } => {
    let v = part * total;
    let k = 0;
    while (k < spots.length - 1 && v >= scale[k]!) v -= scale[k++]!;
    const { sum } = spots[k]!.form;
    return { spot: spots[k]!, tri: indexOf(sum, (v / (scale[k]! || 1)) * (sum[sum.length - 1] ?? 0)) };
  };
  const spread = (spots: readonly Spot[]): V3[] => {
    const area = areas(spots);
    const { total } = area;
    const out: V3[] = [];
    if (!(total > 0)) return out;
    // 앞의 32개도 온 겉에 고르게: 황금비로 건너뛰며 고른다
    for (let i = 0; i < POINTS; i++) {
      const { spot, tri } = triAt(spots, area, (i * 0.6180339887498949 + 0.31) % 1);
      out.push(stage.point(spot, tri, rand(), rand()).p);
    }
    const faces = spots.reduce((n, s) => n + s.form.start.length - 1, 0);
    const each = Math.min(6, MORE / faces);
    for (const s of spots) {
      const { start } = s.form;
      for (let f = 0; f + 1 < start.length; f++) {
        const many = start[f + 1]! - start[f]!;
        for (let i = rand(); many > 0 && i < each; i++) out.push(stage.point(s, start[f]! + Math.floor(rand() * many), rand(), rand()).p);
      }
    }
    return out;
  };

  const points: V3[][] = [];
  const sights = ask.seats.map((_, i): Sight => {
    progress((0.6 * i) / ask.seats.length);
    const list = spread(own[i]!);
    points.push(list);
    // 넓이가 없는 것은 보인다고 해 둔다
    if (!list.length) return { kind: 'open', share: 1, ways: 0 };
    const from = Math.floor(rand() * WAY_COUNT);
    const some = (p: V3): boolean => WAYS.some((_d, k) => free(p, WAYS[(k * 61 + from) % WAY_COUNT]!));
    let seen = 0;
    for (let k = 0; k < FIRST; k++) if (some(list[k]!) && ++seen >= ENOUGH) return { kind: 'open', share: 1, ways: 0 };
    // 점마다 방향의 4분의 1씩 돌아가며 본다. 하나도 나가지 않으면 보이지 않는 것으로 두고 틈을 겨눈다
    if (!seen && !list.some((p, k) => WAYS.some((d, j) => j % 4 === k % 4 && free(p, d)))) return { kind: 'none', share: 0, ways: 0 };
    const ways = new Uint8Array(WAY_COUNT);
    let share = 0;
    for (let k = 0; k < list.length; k++) {
      if (k === POINTS && share >= LITTLE) break;
      let hit = false;
      WAYS.forEach((d, j) => {
        if (k >= POINTS && ways[j]) return;
        if (free(list[k]!, d)) ways[j] = 1, (hit = true);
      });
      if (hit && k < POINTS) share += 1 / POINTS;
    }
    const many = ways.reduce((n, v) => n + v, 0);
    return { kind: share >= LITTLE ? 'open' : 'some', share, ways: many };
  });

  // ── 좁은 틈을 겨눈다 ──
  const left = new Set(sights.flatMap((s, i) => (s.kind === 'none' ? [i] : [])));
  // 조금만 보이는 것은 대개 귀가 보인다: 삼각형의 귀를 살짝 안으로 들인 점들도 겨눈다
  for (const i of left)
    for (const s of own[i]!) {
      const n = s.form.sum.length;
      for (let t = 0; t < n; t += Math.max(1, Math.floor(n / 150))) {
        const q = corners(s.form.P, s.form.I, t).map((v) => at(s.m, v[0], v[1], v[2], 1)) as [V3, V3, V3];
        for (const k of [0, 1, 2] as const) points[i]!.push([0, 1, 2].map((c) => q[k]![c]! * 0.98 + (q[(k + 1) % 3]![c]! + q[(k + 2) % 3]![c]!) * 0.01) as V3);
      }
    }
  const walls = stage.spots.filter((s) => !left.has(s.seat));
  /** 밖으로 난 줄이 그 부품에 처음 닿으면 보이는 것이다 */
  const found = (i: number): void => {
    left.delete(i);
    sights[i] = { kind: 'some', share: 0, ways: 0 };
  };
  /** 밖으로 난 틈의 속에 있는 점들(DOORS개까지 고르게 남긴다) */
  const doors: V3[] = [];
  let met = 0;
  const jog = (v: V3, by: number): V3 => [v[0] + by * (2 * rand() - 1), v[1] + by * (2 * rand() - 1), v[2] + by * (2 * rand() - 1)];
  walls.forEach((s, w) => {
    progress(0.6 + (0.35 * w) / walls.length);
    const { start, P, I } = s.form;
    for (let f = 0; f + 1 < start.length; f++) {
      const many = start[f + 1]! - start[f]!;
      for (let k = 0; many > 0 && left.size && k < SPOTS; k++) {
        const t = start[f]! + Math.floor(rand() * many);
        const { p, n } = stage.point(s, t, rand(), rand());
        // 면의 쪽은 믿지 않는다: 두 쪽에서 모두
        for (const side of [n, turned(n)]) {
          const wall = stage.first(go(p, side, lift), side);
          // 맞은편 벽이 없는 데는 정한 방향에서 이미 보았다
          if (!wall) continue;
          const wide = wall.t;
          const q = go(p, side, lift + wide * (0.02 + 0.96 * rand()));
          // 벽을 따라가는 줄 가운데 한쪽만 밖으로 나가는 것: 삼각형의 변들(구멍의 축과 나란하다)과, 벽에 누운 여러 쪽
          const [a, b, c] = corners(P, I, t).map((v) => at(s.m, v[0], v[1], v[2], 1)) as [V3, V3, V3];
          const e = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
          const g = cross(n, e);
          const tries = [e, unit([c[0] - b[0], c[1] - b[1], c[2] - b[2]]), unit([a[0] - c[0], a[1] - c[1], a[2] - c[2]])].flatMap((d) => [d, turned(d)]);
          const turn = rand();
          for (let j = 0; j < 12; j++) {
            const v = ((j + turn) * Math.PI) / 6;
            tries.push([0, 1, 2].map((x) => e[x]! * Math.cos(v) + g[x]! * Math.sin(v)) as V3);
          }
          // 나가는 쪽을 모두 쓴다: 좁고 긴 틈은 길이 쪽으로 비스듬히도 보이는데, 하나에서 흔들어서는 거기까지 가지 못한다
          const outs = tries.filter((d) => !stage.blocked(q, d) && stage.blocked(q, turned(d)));
          if (!outs.length) continue;
          const slot = met++ < DOORS ? doors.length : Math.floor(rand() * met);
          if (slot < DOORS) doors[slot] = q;
          // 그 줄을 조금씩 흔들며 그 틈을 지나는 줄들을 더듬는다
          const lines = outs.map((d): { q: V3; d: V3 } => ({ q, d }));
          for (const d of outs) {
            const h = stage.first(q, turned(d));
            if (h && left.has(h.spot.seat)) found(h.spot.seat);
          }
          for (let j = 0; j < SHAKES; j++) {
            const was = lines[Math.floor(rand() * lines.length)]!;
            const by = 10 ** (-3 * rand());
            // 얇은 판의 구멍은 아주 비스듬히도 보인다: 여섯에 하나는 아무 쪽으로나
            const now = { q: jog(was.q, wide * by), d: unit(jog(j % 6 ? was.d : [0, 0, 0], j % 6 ? 0.5 * by : 1)) };
            if (stage.blocked(now.q, now.d)) continue;
            lines.push(now);
            const h = stage.first(now.q, turned(now.d));
            if (h && left.has(h.spot.seat)) found(h.spot.seat);
          }
          // 그 틈으로 보일 만한 쪽에 놓인 부품의 점들을 겨눈다
          const mid = unit(lines.reduce<V3>((m, x) => [m[0] + x.d[0], m[1] + x.d[1], m[2] + x.d[2]], [0, 0, 0]));
          const cone = lines.reduce((m, x) => Math.min(m, x.d[0] * mid[0] + x.d[1] * mid[1] + x.d[2] * mid[2]), 1);
          const slack = Math.cos(Math.min(Math.PI, 1.7 * Math.acos(Math.max(-1, Math.min(1, cone))) + 0.05));
          for (const i of left) {
            // 그 틈의 가운데 쪽에 가까운 점 넷은 여러 번, 아무 점 ANY개는 한 번씩(가까운 귀는 다른 부품에 가렸을 수 있다. 보이는 데가 겉의 몇 %뿐이면 적은 점을 여러 번 겨누는 것으로는 놓친다)
            const near: { c: number; p: V3 }[] = [];
            const any: { p: V3 }[] = [];
            let many = 0;
            for (const to of points[i]!) {
              const d = unit([q[0] - to[0], q[1] - to[1], q[2] - to[2]]);
              const c = d[0] * mid[0] + d[1] * mid[1] + d[2] * mid[2];
              if (c <= slack) continue;
              const k = many++ < ANY ? many - 1 : Math.floor(rand() * many);
              if (k < ANY) any[k] = { p: to };
              if (near.length < 4 || c > near[3]!.c) {
                near.push({ c, p: to });
                near.sort((x, y) => y.c - x.c);
                near.length = Math.min(near.length, 4);
              }
            }
            if ([...near.flatMap((x) => Array.from({ length: AIMS }, () => x)), ...any].some(({ p: to }) => {
              const from = lines[Math.floor(rand() * lines.length)]!.q;
              const d = unit([to[0] - from[0], to[1] - from[1], to[2] - from[2]]);
              if (stage.blocked(from, turned(d))) return false;
              const h = stage.first(from, d);
              // 비쳐 보이는 것은 광선이 지나치므로 거리로
              return !h || h.spot.seat === i || h.t >= Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]) - 2 * lift;
            })) found(i);
          }
        }
      }
    }
  });

  // ── 찾은 틈마다 온 겉에서 더 쏘고, 틈을 가장 깊이 지난 줄을 더듬는다(627차) ──
  // 앞에서는 틈마다 점 몇을 겨눴다. 겉의 아주 적은 데가 아주 좁은 쪽으로만 보이는 것은 그것으로 놓친다
  const open = doors.filter((q) => q);
  if (open.length)
    for (const i of [...left]) {
      const area = areas(own[i]!);
      const share = Math.min(1, LAST / (DIVES * left.size));
      /** 그 점에서 틈의 점 q로 쏜 줄이 q를 얼마나 지나 막히는지(나가면 Infinity). q에 닿기 전에 막히면 음수 */
      const past = (p: V3, q: V3): number => {
        const d = unit([q[0] - p[0], q[1] - p[1], q[2] - p[2]]);
        const h = stage.first(go(p, d, lift), d);
        return h ? h.t - Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) : Infinity;
      };
      type Line = { on: { spot: Spot; tri: number }; u: number; v: number; q: V3; far: number };
      let best: Line[] = [];
      for (let k = 0; k < DIVES * share; k++) {
        const on = triAt(own[i]!, area, rand());
        // 모서리에서만 보이는 것이 많다: 셋에 하나는 삼각형의 변 위
        const x = { on, u: k % 3 ? rand() : 1, v: rand(), q: open[Math.floor(rand() * open.length)]! };
        const far = past(stage.point(on.spot, on.tri, x.u, x.v).p, x.q);
        if (best.length < CLIMBS || far > best[CLIMBS - 1]!.far) best = [...best, { ...x, far }].sort((a, b) => b.far - a.far).slice(0, CLIMBS);
        if (far === Infinity) break;
      }
      for (const x of best) {
        const wide = Math.max(x.far, 1e-3 * stage.size);
        for (let k = 0; k < STEPS * share && x.far < Infinity; k++) {
          const by = 10 ** (-3 * rand());
          const near = (v: number): number => Math.min(1, Math.max(0, v + by * (2 * rand() - 1)));
          const [u, v, q] = [near(x.u), near(x.v), k % 2 ? jog(x.q, wide * by) : x.q];
          const far = past(stage.point(x.on.spot, x.on.tri, u, v).p, q);
          if (far > x.far) Object.assign(x, { u, v, q, far });
        }
        if (x.far < Infinity) continue;
        found(i);
        break;
      }
    }

  // ── 벽에서 튀기며 밖으로 나가 본다 ──
  let done = 0;
  for (const i of left) {
    progress(0.95 + (0.05 * done++) / left.size);
    const list = points[i]!;
    let out = false;
    for (let k = 0; k < 40 && !out; k++) {
      let p = list[Math.floor(rand() * list.length)]!;
      /** 온 쪽: 벽을 지나 맞은편으로 나가지 않게 */
      let side: V3 | null = null;
      for (let b = 0; b < 60; b++) {
        const z = 2 * rand() - 1;
        const a = 2 * Math.PI * rand();
        const r = Math.sqrt(1 - z * z);
        let d: V3 = [r * Math.cos(a), r * Math.sin(a), z];
        if (side && d[0] * side[0] + d[1] * side[1] + d[2] * side[2] < 0) d = turned(d);
        const h = stage.first(go(p, side ?? d, lift), d);
        if (!h) {
          out = true;
          break;
        }
        p = go(p, d, h.t);
        const { n } = stage.point(h.spot, h.tri, 0.5, 0.5);
        side = n[0] * d[0] + n[1] * d[1] + n[2] * d[2] < 0 ? n : turned(n);
        // 여기서 틈 하나가 바로 보이는지: 작은 구멍으로 튀어 나가기를 기다리면 좀처럼 나가지 않는다
        const door = doors[Math.floor(rand() * doors.length)];
        if (!door) continue;
        const from = go(p, side, lift);
        const w: V3 = [door[0] - from[0], door[1] - from[1], door[2] - from[2]];
        const far = Math.hypot(w[0], w[1], w[2]);
        const wall = far > lift && stage.first(from, [w[0] / far, w[1] / far, w[2] / far]);
        if (!wall || wall.t > far - lift) {
          out = true;
          break;
        }
      }
    }
    if (!out) sights[i] = { kind: 'shut', share: 0, ways: 0 };
  }
  progress(1);
  return sights;
}
