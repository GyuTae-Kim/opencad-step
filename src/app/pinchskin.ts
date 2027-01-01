/**
 * 손이 끼일 데의 겉(619차 — 순수, DOM 없음. 워커 pinch.worker.ts): 부품들의 삼각형을 나무 하나에 모아, 한 점에서 가장 가까운 겉까지의 거리와 그 자리, 그 점이 살 속인지를 답한다.
 *
 * - 둥근 면(원기둥 · 원뿔 · 구 · 원환)은 삼각형으로 찾고 식의 면까지 잰다. 식이 없는 굽은 면과 그물뿐인 부품은 삼각형까지 재고, 벌어졌을 수 있는 만큼(vague)을 함께 돌려준다
 * - 길이는 mm, 좌표는 받은 점 o에서 잰다
 *
 * 일의 양: 나무를 한 번 만들고(삼각형 수 × 로그), 물을 때마다 마디 수십 개
 */
import { buildBvh } from 'opencad-viewer3d/bvh';
import { offQuadric, type Quadric } from '../quadric';
import { cross, dot, normalize, sub, type V3 } from '../math';
import { type Body, bodyOf, type WallShape } from './wallbody';

/** 바디 하나의 겉. open이면 닫히지 않아 안팎이 없다 */
export interface SkinShape extends WallShape {
  open?: true;
}
/** 가장 가까운 겉: 거리 · 자리 · 바디와 면 · 모르는 만큼 */
export interface Near {
  d: number;
  x: number;
  y: number;
  z: number;
  t: number;
  vague: number;
}
const STACK = new Int32Array(512);
const FAR = new Float64Array(512);
/** 빛을 쏘아 안팎을 볼 때의 방향: 좌표축 · 모서리와 나란하지 않은 둘 */
const WAYS: readonly V3[] = [[0.5470312, 0.3120945, 0.7767421], [-0.6417253, 0.7210834, 0.2612359], [0.1843217, -0.8531207, 0.4880613]];

export class Skin {
  /** 삼각형마다 아홉 수 */
  private readonly P: Float64Array;
  readonly body: Int32Array;
  readonly face: Int32Array;
  private readonly box: Float32Array;
  private readonly node: Uint32Array;
  private readonly order: Uint32Array;
  /** 면마다의 식(굽은 것만)과 벌어진 거리 */
  private readonly forms: { q: Quadric | null; sag: number; loose: boolean }[] = [];
  private readonly form: Int32Array;
  /** 둥근 면의 삼각형이 벌어진 가장 먼 거리와 나무의 상자가 무딘 만큼 */
  private readonly slack: number;
  readonly n: number;
  /** 겉이 있는 바디의 수 */
  readonly many: number;
  /** 두른 상자 */
  readonly lo: V3 = [Infinity, Infinity, Infinity];
  readonly hi: V3 = [-Infinity, -Infinity, -Infinity];
  /** 찾은 수(시험이 센다) */
  looks = 0;
  private last = -1;

  /** 겉이 있는 바디들 */
  readonly ids: readonly number[];

  constructor(private readonly shapes: readonly (SkinShape | null)[], ids: readonly number[], mm: number, o: V3) {
    const bodies = ids.flatMap((i): [number, Body][] => {
      const b = shapes[i] && bodyOf(shapes[i]!, mm, false);
      return b ? [[i, b]] : [];
    });
    this.many = bodies.length;
    this.ids = bodies.map(([i]) => i);
    this.n = bodies.reduce((n, [, b]) => n + b.F.length, 0);
    this.P = new Float64Array(this.n * 9);
    this.body = new Int32Array(this.n);
    this.face = new Int32Array(this.n);
    this.form = new Int32Array(this.n);
    let t = 0;
    for (const [i, b] of bodies) {
      const by = sub(b.o, o);
      const from = this.forms.length;
      b.q.forEach((q, f) => this.forms.push({ q: b.bent[f] && q ? { ...q, o: [q.o[0] + by[0], q.o[1] + by[1], q.o[2] + by[2]] } : null, sag: b.sag[f]!, loose: !!b.bent[f] && !q }));
      for (let k = 0; k < b.F.length; k++, t++) {
        for (let c = 0; c < 9; c++) {
          const v = b.X[b.I[k * 3 + Math.floor(c / 3)]! * 3 + (c % 3)]! + by[c % 3]!;
          this.P[t * 9 + c] = v;
          if (v < this.lo[c % 3]!) this.lo[c % 3] = v;
          if (v > this.hi[c % 3]!) this.hi[c % 3] = v;
        }
        this.body[t] = i;
        this.face[t] = b.F[k]!;
        this.form[t] = from + b.F[k]!;
      }
    }
    const tree = buildBvh('triangle', Float32Array.from(this.P));
    [this.box, this.node, this.order] = [tree.box, tree.node, tree.order];
    const size = Math.hypot(this.hi[0] - this.lo[0], this.hi[1] - this.lo[1], this.hi[2] - this.lo[2]) || 1;
    // 나무의 상자는 짧은 수라 그만큼 넉넉히
    this.slack = this.forms.reduce((m, f) => Math.max(m, f.q ? f.sag : 0), 0) + 1e-6 * (size + Math.hypot(...this.lo.map((v) => (Number.isFinite(v) ? v : 0))));
  }

  has(body: number): boolean {
    return this.ids.includes(body);
  }
  /** 상자까지의 거리의 제곱 */
  private off(i: number, x: number, y: number, z: number): number {
    const { box } = this;
    const k = i * 6;
    const a = x < box[k]! ? box[k]! - x : x > box[k + 3]! ? x - box[k + 3]! : 0;
    const b = y < box[k + 1]! ? box[k + 1]! - y : y > box[k + 4]! ? y - box[k + 4]! : 0;
    const c = z < box[k + 2]! ? box[k + 2]! - z : z > box[k + 5]! ? z - box[k + 5]! : 0;
    return a * a + b * b + c * c;
  }
  /** (x, y, z)에서 가장 가까운 겉을 out에. most보다 멀면 거리만 most로 두고 t는 −1. who는 볼 바디: 0 모두, k + 1 바디 k만, −(k + 1) 바디 k 말고 모두 */
  near(x: number, y: number, z: number, out: Near, most = Infinity, who = 0): Near {
    this.looks++;
    out.d = most;
    out.t = -1;
    out.vague = 0;
    if (!this.n) return out;
    const { node, order, slack, body } = this;
    const ok = (t: number): boolean => !who || (who > 0 ? body[t] === who - 1 : body[t] !== -who - 1);
    // 앞에 물은 점의 것부터: 대개 그 둘레다
    if (this.last >= 0 && ok(this.last)) this.touch(this.last, x, y, z, out);
    let top = 0;
    STACK[0] = 0;
    FAR[0] = 0;
    while (top >= 0) {
      const i = STACK[top]!;
      const far = FAR[top--]!;
      if (far > (out.d + slack) ** 2) continue;
      const a = node[i * 2]!;
      const n = node[i * 2 + 1]!;
      if (n) {
        for (let j = a; j < a + n; j++) if (ok(order[j]!)) this.touch(order[j]!, x, y, z, out);
      } else if (a !== 0xffffffff) {
        const [p, q] = [this.off(a, x, y, z), this.off(a + 1, x, y, z)];
        const first = p <= q ? 0 : 1;
        const lim = (out.d + slack) ** 2;
        const [big, small] = first ? [p, q] : [q, p];
        if (big <= lim) {
          STACK[++top] = a + 1 - first;
          FAR[top] = big;
        }
        if (small <= lim) {
          STACK[++top] = a + first;
          FAR[top] = small;
        }
      }
    }
    if (out.t >= 0) this.last = out.t;
    return out;
  }
  /** (x, y, z)에서 reach 안에 있는 면마다 가장 가까운 자리. 두 면이 나눠 가진 모서리의 같은 점은 한 번만 */
  about(x: number, y: number, z: number, reach: number): Near[] {
    this.looks++;
    const { node, order, slack } = this;
    const by = new Map<number, Near>();
    let top = this.n ? 0 : -1;
    STACK[0] = 0;
    while (top >= 0) {
      const i = STACK[top--]!;
      if (this.off(i, x, y, z) > (reach + slack) ** 2) continue;
      const a = node[i * 2]!;
      const n = node[i * 2 + 1]!;
      if (n)
        for (let j = a; j < a + n; j++) {
          const t = order[j]!;
          const own = by.get(this.form[t]!) ?? { d: reach, x: 0, y: 0, z: 0, t: -1, vague: 0 };
          this.touch(t, x, y, z, own);
          if (own.t >= 0) by.set(this.form[t]!, own);
        }
      else if (a !== 0xffffffff) {
        STACK[++top] = a;
        STACK[++top] = a + 1;
      }
    }
    const out = [...by.values()].sort((p, q) => p.d - q.d);
    // 둥근 테두리에서는 평평한 면의 변(현)이 둥근 면의 것보다 벌어진 만큼 안쪽에 있다
    const same = (3 * slack + 1e-5) ** 2;
    return out.filter((p, i) => !out.slice(0, i).some((q) => (q.x - p.x) ** 2 + (q.y - p.y) ** 2 + (q.z - p.z) ** 2 < same));
  }
  /** 면의 번호(바디마다 다르다) */
  formOf(t: number): number {
    return this.form[t]!;
  }
  /** 삼각형 하나까지: 가까우면 out을 고친다 */
  private touch(t: number, x: number, y: number, z: number, out: Near): void {
    const { P } = this;
    const k = t * 9;
    const [ax, ay, az] = [P[k]!, P[k + 1]!, P[k + 2]!];
    const [bx, by, bz] = [P[k + 3]! - ax, P[k + 4]! - ay, P[k + 5]! - az];
    const [cx, cy, cz] = [P[k + 6]! - ax, P[k + 7]! - ay, P[k + 8]! - az];
    const [px, py, pz] = [x - ax, y - ay, z - az];
    // 삼각형 위의 가장 가까운 점 a + u·b + v·c
    const d1 = bx * px + by * py + bz * pz;
    const d2 = cx * px + cy * py + cz * pz;
    const bb = bx * bx + by * by + bz * bz;
    const bc = bx * cx + by * cy + bz * cz;
    const cc = cx * cx + cy * cy + cz * cz;
    let u = 0;
    let v = 0;
    if (d1 > 0 || d2 > 0) {
      const d3 = d1 - bb;
      const d4 = d2 - bc;
      const d5 = d1 - bc;
      const d6 = d2 - cc;
      const vc = d1 * d4 - d3 * d2;
      const vb = d5 * d2 - d1 * d6;
      const va = d3 * d6 - d5 * d4;
      if (d3 >= 0 && d4 <= d3) u = 1;
      else if (d6 >= 0 && d5 <= d6) v = 1;
      else if (vc <= 0 && d1 >= 0 && d3 <= 0) u = d1 / (d1 - d3 || 1);
      else if (vb <= 0 && d2 >= 0 && d6 <= 0) v = d2 / (d2 - d6 || 1);
      else if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
        v = (d4 - d3) / (d4 - d3 + (d5 - d6) || 1);
        u = 1 - v;
      } else {
        const s = va + vb + vc || 1;
        u = vb / s;
        v = vc / s;
      }
    }
    let [qx, qy, qz] = [ax + u * bx + v * cx, ay + u * by + v * cy, az + u * bz + v * cz];
    let d = Math.sqrt((x - qx) ** 2 + (y - qy) ** 2 + (z - qz) ** 2);
    const f = this.forms[this.form[t]!]!;
    if (d - f.sag >= out.d) return;
    if (f.q) {
      const { d: h, n } = offQuadric(f.q, [x, y, z]);
      const [fx, fy, fz] = [x - h * n[0], y - h * n[1], z - h * n[2]];
      // 식의 면에 내린 발이 이 조각 위이면 그 거리다. 아니면 조각의 점을 식의 면으로 옮겨서(테두리)
      if (this.over(t, fx, fy, fz, 2 * f.sag + 1e-6)) {
        d = Math.abs(h);
        [qx, qy, qz] = [fx, fy, fz];
      } else {
        let w = offQuadric(f.q, [qx, qy, qz]);
        if (f.q.kind === 'cylinder') {
          // 둥근 테두리에서는 물은 점이 보는 쪽의 점이 가장 가깝다(현 위의 점을 밀어 낸 것과 조각의 반만큼 비켜 있다)
          const { a } = f.q;
          const up = (qx - x) * a[0] + (qy - y) * a[1] + (qz - z) * a[2];
          const rim: V3 = [x + a[0] * up, y + a[1] * up, z + a[2] * up];
          const v = offQuadric(f.q, rim);
          if (this.over(t, rim[0] - v.d * v.n[0], rim[1] - v.d * v.n[1], rim[2] - v.d * v.n[2], 2 * f.sag + 1e-6)) [[qx, qy, qz], w] = [rim, v];
        }
        [qx, qy, qz] = [qx - w.d * w.n[0], qy - w.d * w.n[1], qz - w.d * w.n[2]];
        d = Math.sqrt((x - qx) ** 2 + (y - qy) ** 2 + (z - qz) ** 2);
      }
    }
    if (d >= out.d) return;
    out.d = d;
    out.x = qx;
    out.y = qy;
    out.z = qz;
    out.t = t;
    out.vague = f.q ? 0 : f.sag;
  }
  /** 점이 그 삼각형의 바로 위나 아래인지(평면에서 high까지). 테두리 밖으로는 조금도 봐주지 않는다: 둥근 면의 이웃한 두 조각은 접힌 금에서 빈틈없이 갈린다 */
  private over(t: number, x: number, y: number, z: number, high: number): boolean {
    const { P } = this;
    const k = t * 9;
    const b: V3 = [P[k + 3]! - P[k]!, P[k + 4]! - P[k + 1]!, P[k + 5]! - P[k + 2]!];
    const c: V3 = [P[k + 6]! - P[k]!, P[k + 7]! - P[k + 1]!, P[k + 8]! - P[k + 2]!];
    const p: V3 = [x - P[k]!, y - P[k + 1]!, z - P[k + 2]!];
    const n = cross(b, c);
    const l = Math.sqrt(dot(n, n));
    if (!(l > 0) || Math.abs(dot(p, n)) > high * l) return false;
    const e = -1e-6 * l;
    return dot(cross(b, p), n) >= e * Math.sqrt(dot(b, b)) && dot(cross(sub(c, b), sub(p, b)), n) >= e * Math.sqrt(dot(sub(c, b), sub(c, b))) && dot(cross(p, c), n) >= e * Math.sqrt(dot(c, c));
  }
  /** 어느 바디(own을 주면 그 바디)의 살 속인지: 빛 하나가 바디마다 드나든 수의 합. 두 방향이 다르면 셋째로 */
  inside(x: number, y: number, z: number, own: number | null = null): boolean {
    const a = this.wound(x, y, z, WAYS[0]!, own);
    return a === this.wound(x, y, z, WAYS[1]!, own) ? a : this.wound(x, y, z, WAYS[2]!, own);
  }
  private wound(x: number, y: number, z: number, d: V3, own: number | null): boolean {
    if (!this.n || [x, y, z].some((v, k) => v < this.lo[k]! || v > this.hi[k]!)) return false;
    const { box, node, order, P } = this;
    const sum = new Map<number, number>();
    const inv = d.map((v) => 1 / v);
    const p = [x, y, z];
    let top = 0;
    STACK[0] = 0;
    while (top >= 0) {
      const i = STACK[top--]!;
      let [near, far] = [0, Infinity];
      for (let c = 0; c < 3; c++) {
        const a = (box[i * 6 + c]! - 1e-3 - p[c]!) * inv[c]!;
        const b = (box[i * 6 + 3 + c]! + 1e-3 - p[c]!) * inv[c]!;
        near = Math.max(near, Math.min(a, b));
        far = Math.min(far, Math.max(a, b));
      }
      if (near > far) continue;
      const a = node[i * 2]!;
      const n = node[i * 2 + 1]!;
      if (!n) {
        if (a !== 0xffffffff) {
          STACK[++top] = a;
          STACK[++top] = a + 1;
        }
        continue;
      }
      for (let j = a; j < a + n; j++) {
        const t = order[j]!;
        const k = t * 9;
        const [ux, uy, uz] = [P[k + 3]! - P[k]!, P[k + 4]! - P[k + 1]!, P[k + 5]! - P[k + 2]!];
        const [vx, vy, vz] = [P[k + 6]! - P[k]!, P[k + 7]! - P[k + 1]!, P[k + 8]! - P[k + 2]!];
        const [hx, hy, hz] = [d[1] * vz - d[2] * vy, d[2] * vx - d[0] * vz, d[0] * vy - d[1] * vx];
        const det = ux * hx + uy * hy + uz * hz;
        if (det === 0 || this.shapes[this.body[t]!]!.open) continue;
        const [sx, sy, sz] = [x - P[k]!, y - P[k + 1]!, z - P[k + 2]!];
        const u = (sx * hx + sy * hy + sz * hz) / det;
        if (u < 0 || u > 1) continue;
        const [qx, qy, qz] = [sy * uz - sz * uy, sz * ux - sx * uz, sx * uy - sy * ux];
        const v = (d[0] * qx + d[1] * qy + d[2] * qz) / det;
        if (v < 0 || u + v > 1 || (vx * qx + vy * qy + vz * qz) / det <= 0) continue;
        sum.set(this.body[t]!, (sum.get(this.body[t]!) ?? 0) + (det > 0 ? 1 : -1));
      }
    }
    return own === null ? [...sum.values()].some((v) => v !== 0) : !!sum.get(own);
  }
  /** q에서 n 쪽으로 댄 것이 그 면에 곧게 댄 것인지(모서리를 두른 것이 아니라) */
  flush(t: number, q: V3, n: V3): boolean {
    const f = this.forms[this.form[t]!]!;
    const { P } = this;
    const k = t * 9;
    const b: V3 = [P[k + 3]! - P[k]!, P[k + 4]! - P[k + 1]!, P[k + 5]! - P[k + 2]!];
    const c: V3 = [P[k + 6]! - P[k]!, P[k + 7]! - P[k + 1]!, P[k + 8]! - P[k + 2]!];
    const w = f.q ? offQuadric(f.q, q).n : normalize(cross(b, c));
    return Math.abs(dot(w, n)) > (f.loose ? 0.98 : 0.9998);
  }
  /** 그 삼각형까지 잰 거리가 어긋날 수 있는 만큼: 식이 있는 면이면 0 */
  sagOf(t: number): number {
    const f = this.forms[this.form[t] ?? -1];
    return f?.loose ? f.sag : 0;
  }
  /** 그 삼각형이 식이 없는 굽은 면이나 그물의 것인지 */
  loose(t: number): boolean {
    return this.forms[this.form[t]!]!.loose;
  }
  /** 꼭짓점마다 */
  each(visit: (x: number, y: number, z: number) => void): void {
    for (let i = 0; i < this.P.length; i += 3) visit(this.P[i]!, this.P[i + 1]!, this.P[i + 2]!);
  }
}
