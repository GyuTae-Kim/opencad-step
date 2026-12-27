/**
 * 드릴 프로그램이 보는 바디(608차 — 순수, DOM 없음): 삼각형을 기계의 좌표로 옮겨 칸에 담고, 공구가 내려가는 기둥에 살이 있는지와 드릴 끝 밑에 살이 얼마나 남는지를 잰다. 프로그램을 짓는 쪽(drill.ts)과 도로 읽어
 * 견주는 쪽(drillread.ts)이 함께 쓴다: 저쪽은 읽은 글의 수를 넣는다.
 *
 * - 길이는 mm, z는 공구 쪽이 +다. 구멍의 제 면(own)은 뺀다: 드릴이 닿아야 하는 면이고, 삼각형의 현이 구멍 속으로 조금 들어온다
 * - 남의 면도 구멍의 테두리에서는 현만큼 속으로 들어오므로(20° 나눔이면 반지름의 1.5%) 반지름을 4% 줄여 본다. 옆으로 어긋난 것은 여기가 아니라 구멍의 축과 지름을 견주는 데서 걸린다
 * - 일의 양: 물음마다 그 기둥이 걸치는 칸의 삼각형
 */
export type V3 = [number, number, number];
export const dot = (a: readonly number[], b: readonly number[]): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
export const cross = (a: readonly number[], b: readonly number[]): V3 => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];

/** 기계의 좌표틀: 원점(부품 좌표 mm)과 세 축. 늘 오른손이다 */
export interface Frame {
  o: V3;
  x: V3;
  y: V3;
  up: V3;
}
export const toFrame = (f: Frame, p: readonly number[]): V3 => {
  const d = [p[0]! - f.o[0], p[1]! - f.o[1], p[2]! - f.o[2]];
  return [dot(d, f.x), dot(d, f.y), dot(d, f.up)];
};

const shrink = (r: number): number => Math.max(0, r * 0.96 - 0.01);
/** 삼각형을 z ≤ top(또는 ≥ low)인 데로 자른다 */
function clip(p: readonly V3[], z: number, keep: 1 | -1): V3[] {
  const out: V3[] = [];
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length]!;
    const [u, v] = [(a[2] - z) * keep, (b[2] - z) * keep];
    if (u >= 0) out.push(a);
    if (u >= 0 !== v >= 0) {
      const t = u / (u - v);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, z]);
    }
  });
  return out;
}
/** 원점에서 다각형(xy)까지의 거리. 속이면 0 */
function away(p: readonly V3[]): number {
  let best = Infinity;
  let [plus, minus] = [false, false];
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length]!;
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const l = dx * dx + dy * dy;
    const t = l > 0 ? Math.min(1, Math.max(0, -(a[0] * dx + a[1] * dy) / l)) : 0;
    best = Math.min(best, Math.hypot(a[0] + dx * t, a[1] + dy * t));
    const side = a[0] * b[1] - a[1] * b[0];
    if (side > 0) plus = true;
    if (side < 0) minus = true;
  });
  return plus !== minus ? 0 : best;
}

/**
 * 삼각형 tri에서 잘라 낸 다각형 p의, 축에서 q 안인 데에서 z + slope·ρ − (면의 높이)가 가장 작은 값. 이 식은 평면 위에서 볼록하므로 꼭짓점 · 변 위의 극점 · 변이 테두리 원을 지나는 데 · 축 · 테두리 원 위의 극점만 보면 된다
 */
function least(p: readonly V3[], tri: readonly V3[], q: number, z: number, slope: number): number {
  let best = Infinity;
  const at = (px: number, py: number, h: number): void => {
    const d = Math.hypot(px, py);
    if (d <= q * (1 + 1e-9)) best = Math.min(best, z + slope * d - h);
  };
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length]!;
    at(a[0], a[1], a[2]);
    const [dx, dy, dz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const l = Math.hypot(dx, dy);
    if (!(l > 1e-12)) return;
    const go = (s: number): void => {
      if (s > 0 && s < l) at(a[0] + (dx / l) * s, a[1] + (dy / l) * s, a[2] + (dz / l) * s);
    };
    // 변을 따라 s: 축에서 가장 가까운 데 s0, 그 거리 h
    const s0 = -(a[0] * dx + a[1] * dy) / l;
    const h = Math.abs(a[0] * dy - a[1] * dx) / l;
    const m = dz / l;
    if (slope > Math.abs(m)) go(s0 + (h * m) / Math.sqrt(slope * slope - m * m));
    if (h < q) for (const e of [-1, 1]) go(s0 + e * Math.sqrt(q * q - h * h));
  });
  // 평면의 식 h = a·x + b·y + c: 축 위와, 가장 가파른 쪽의 테두리
  const [A, B, C] = tri as [V3, V3, V3];
  const n = cross([B[0] - A[0], B[1] - A[1], B[2] - A[2]], [C[0] - A[0], C[1] - A[1], C[2] - A[2]]);
  if (Math.abs(n[2]) < 1e-9 * Math.hypot(...n)) return best;
  const [gx, gy] = [-n[0] / n[2], -n[1] / n[2]];
  const g = Math.hypot(gx, gy);
  for (const [px, py] of [[0, 0], ...(g > 1e-9 ? [[(gx / g) * q, (gy / g) * q]] : [])] as [number, number][]) if (away(p.map((v): V3 => [v[0] - px, v[1] - py, v[2]])) === 0) at(px, py, A[2] + gx * (px - A[0]) + gy * (py - A[1]));
  return best;
}

export class Solid {
  readonly lo: V3 = [Infinity, Infinity, Infinity];
  readonly hi: V3 = [-Infinity, -Infinity, -Infinity];
  private readonly n: number;
  private readonly cell: number;
  private readonly cols: number;
  private readonly rows: number;
  /** 칸 → 삼각형(칸마다의 시작과 이어 적은 번호) */
  private readonly start: Uint32Array;
  private readonly list: Uint32Array;
  private readonly seen: Uint32Array;
  private turn = 0;
  /** T는 삼각형마다 아홉 수(기계 좌표), face는 삼각형마다의 면 */
  constructor(
    readonly T: Float64Array,
    readonly face: Uint32Array,
  ) {
    this.n = face.length;
    for (let i = 0; i < T.length; i++) {
      const k = i % 3;
      if (T[i]! < this.lo[k]!) this.lo[k] = T[i]!;
      if (T[i]! > this.hi[k]!) this.hi[k] = T[i]!;
    }
    const [w, h] = [this.hi[0] - this.lo[0], this.hi[1] - this.lo[1]];
    this.cell = Math.max(w, h, 1e-6) / Math.min(128, Math.max(4, Math.ceil(Math.sqrt(this.n))));
    this.cols = Math.floor(w / this.cell) + 1;
    this.rows = Math.floor(h / this.cell) + 1;
    this.start = new Uint32Array(this.cols * this.rows + 1);
    this.seen = new Uint32Array(this.n);
    for (let t = 0; t < this.n; t++) this.cells(t, (c) => void this.start[c + 1]!++);
    for (let c = 1; c < this.start.length; c++) this.start[c]! += this.start[c - 1]!;
    this.list = new Uint32Array(this.start[this.start.length - 1]!);
    const at = this.start.slice();
    for (let t = 0; t < this.n; t++) this.cells(t, (c) => void (this.list[at[c]!++] = t));
  }
  private span(x0: number, y0: number, x1: number, y1: number, on: (c: number) => void): void {
    const col = (x: number): number => Math.min(this.cols - 1, Math.max(0, Math.floor((x - this.lo[0]) / this.cell)));
    const row = (y: number): number => Math.min(this.rows - 1, Math.max(0, Math.floor((y - this.lo[1]) / this.cell)));
    for (let j = row(y0); j <= row(y1); j++) for (let i = col(x0); i <= col(x1); i++) on(j * this.cols + i);
  }
  private cells(t: number, on: (c: number) => void): void {
    const { T } = this;
    const k = t * 9;
    this.span(Math.min(T[k]!, T[k + 3]!, T[k + 6]!), Math.min(T[k + 1]!, T[k + 4]!, T[k + 7]!), Math.max(T[k]!, T[k + 3]!, T[k + 6]!), Math.max(T[k + 1]!, T[k + 4]!, T[k + 7]!), on);
  }
  /** (x, y)에서 r 안의 칸에 걸친, own이 아닌 삼각형마다. 점은 (x, y)를 원점으로 */
  private around(x: number, y: number, r: number, own: ReadonlySet<number>, on: (p: V3[]) => void): void {
    const now = ++this.turn;
    const { T } = this;
    if (x + r < this.lo[0] || x - r > this.hi[0] || y + r < this.lo[1] || y - r > this.hi[1]) return;
    this.span(x - r, y - r, x + r, y + r, (c) => {
      for (let i = this.start[c]!; i < this.start[c + 1]!; i++) {
        const t = this.list[i]!;
        if (this.seen[t] === now) continue;
        this.seen[t] = now;
        if (own.has(this.face[t]!)) continue;
        on([0, 3, 6].map((k): V3 => [T[t * 9 + k]! - x, T[t * 9 + k + 1]! - y, T[t * 9 + k + 2]!]));
      }
    });
  }
  /** (x, y)에서 r 안에 있는 살 가운데 z보다 높이 솟은 것의 꼭대기. 없으면 −∞. exact면 r을 줄이지 않는다(여유까지 넣은 반지름) */
  over(x: number, y: number, r: number, z: number, own: ReadonlySet<number>, exact = false): number {
    const q = exact ? r : shrink(r);
    let top = -Infinity;
    this.around(x, y, r, own, (p) => {
      if (Math.max(p[0]![2], p[1]![2], p[2]![2]) <= Math.max(z, top)) return;
      const part = clip(p, z, 1);
      if (part.length > 1 && away(part) < q) top = Math.max(top, -least(part, p, q, 0, 0));
    });
    return top;
  }
  /** 끝점이 z이고 축에서 ρ만큼 떨어진 데의 높이가 z + slope·ρ인 공구의 밑에서, 그 아래(또는 이미 공구 속인) 면까지의 가장 짧은 세로 거리. 속에 든 면이 있으면 음수, 없으면 ∞. from보다 높은 데는 보지 않는다 */
  under(x: number, y: number, r: number, z: number, slope: number, from: number, own: ReadonlySet<number>): number {
    const q = shrink(r);
    let best = Infinity;
    this.around(x, y, r, own, (tri) => {
      const p = clip(tri, from, -1);
      if (p.length > 1 && away(p) <= q) best = Math.min(best, least(p, tri, q, z, slope));
    });
    return best;
  }
}
/** 삼각형들을 좌표틀로 옮긴 바디 */
export function solidIn(tri: Float64Array, face: Uint32Array, f: Frame): Solid {
  const T = new Float64Array(tri.length);
  for (let i = 0; i < tri.length; i += 3) {
    const p = toFrame(f, [tri[i]!, tri[i + 1]!, tri[i + 2]!]);
    T[i] = p[0];
    T[i + 1] = p[1];
    T[i + 2] = p[2];
  }
  return new Solid(T, face);
}
