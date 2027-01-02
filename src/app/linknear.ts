/**
 * 이어 움직이는 동안 가장 가까워지는 틈(622차 — 순수, DOM 없음. 워커 move.worker.ts): 걸리지 않는 두 바디가 끄는 동안 얼마까지 다가오는지와 그 자세 · 두 자리, 넣은 틈보다 좁아지는 끄는 값의 범위를 찾는다.
 *
 * - 걸음을 나눠 보지 않는다. 지금까지 찾은 틈보다 CUT만큼 가까워지는 데가 있는지를 걸리는 데(linkway.ts)와 같은 건너뛰기로 묻고, 있으면 그 둘레에서 가장 가까운 자세로 내려간 뒤 다시 묻는다. 없다고 나올 때의 답이 가장 가까운 틈이다
 * - 처음 자리보다 다가오는 것만 답이다. 이음을 나눠 가진 짝에서는 그 판정을 짝마다가 아니라 면마다 한다: 두 링크는 핀 둘레에서 늘 가까이 있어, 짝으로만 보면 어깨가 다가오는 것을 놓친다.
 *   그래도 처음부터 그만큼 떨어져 나란히 가는 짝에서 다른 면이 그 틈으로 새로 들어오는 것은 다가온 것이 아니다
 * - 움직이는 평면에 수직인 높이는 바뀌지 않는다. 높이가 겹치지 않는 면끼리(위아래의 틈)는 다가와도 그 높이의 차보다 가까워지지 않으므로 짝마다 하나로 본다: 늘 포개져 있는 두 판 위로 다른 면이 새로 지나가는 것은 새로 좁아진 것이 아니다
 * - 나눠 가진 축 둘레로 둥근 면과 홈에 나란한 면끼리는 움직여도 틈이 그대로라 뺀다
 * - 둥근 면은 FINE까지 나눠 재고 벌어진 만큼을 뺀다: 틈을 실제보다 넓게 말하지 않는다. 답의 두 자리는 가장 가까운 조각을 따라 내려가며(sharp) 곡면 위에서 다시 잰다
 *
 * 하는 일의 양: 답보다 CUT 안으로 다가올 수 있는 마디의 짝 × (움직인 길 ÷ 그때 남은 거리). 길이는 mm, 각은 라디안
 */
import type { V3 } from '../math';
import { comes, G, lay, put, ring, type Way } from './linkway';
import { between, beyond, type Flat, spot, wideOf } from './movenear';
import { BULGE, type Part, type Piece, thinOf, type Tree } from './movesweep';

/** 둥근 면을 이만큼까지 나눠 본다. 어림(ROUGH)은 찾을 둘레를 먼저 좁힐 때만, MILD는 처음 자리의 틈과 범위의 끝에 */
const FINE = 1e-4;
const MILD = 4e-4;
const ROUGH = 1e-2;
const SHARP = 1e-7;
/** 이만큼(또는 답의 SHARE)보다 더 가까운 데가 없을 때까지 찾는다 */
const CUT = 5e-4;
const SHARE = 2e-4;
/** 처음 자리보다 이만큼은 다가와야 다가온 것이다 */
export const LESS = 5e-3;
/** 닿은 것으로 볼 거리의 여유 */
const EPS = 1e-5;
/** 평평한 윗면과 밑면이 차지하는 것으로 볼 두께: 판의 윗면은 그 판과 같은 높이에 있는 것이다 */
const SKIN = 0.05;
/** 높이가 겹치는 면의 짝 모두 */
const SIDE = -3;
/** 틈이 다시 넓어지는 데를 찾는 걸음의 가장 짧은 길 */
const HOP = 0.05;
/** 이만큼은 더 벌어져야 다시 넓어진 것이다: 꼭 그 틈으로 나란히 가는 동안 좁아졌다 넓어졌다 하지 않게 */
const WIDER = 6e-4;

/** 가장 가까운 두 자리. x는 움직이는 쪽, y는 상대(둘 다 상대의 좌표) */
export interface Near {
  d: number;
  s: number;
  x: V3;
  y: V3;
  a: Piece;
  b: Piece;
  /** 높이가 겹치지 않는 면끼리 */
  over: boolean;
}
/** 나무의 마디마다 위에서 본 원과 높이 */
interface Discs {
  x: Float64Array;
  y: Float64Array;
  r: Float64Array;
  lo: Float64Array;
  hi: Float64Array;
}
const discs = new WeakMap<Tree, Discs>();
function discsOf(t: Tree): Discs {
  let had = discs.get(t);
  if (had) return had;
  const n = t.kid.length / 2;
  had = { x: new Float64Array(n), y: new Float64Array(n), r: new Float64Array(n), lo: new Float64Array(n), hi: new Float64Array(n) };
  for (let i = 0; i < n; i++) {
    [had.x[i], had.y[i], had.r[i]] = ring(t, i);
    [had.lo[i], had.hi[i]] = [t.box[i * 6 + 4]!, t.box[i * 6 + 5]!];
  }
  discs.set(t, had);
  return had;
}
/** 나눠 가진 이음에 대해 움직여도 제자리인 면들과, 그 축 둘레로 온통 둥근 면들 */
export interface Still {
  still: Uint8Array;
  round: Uint8Array;
}
/** 높이가 꼭짓점으로 꼭 정해지는 면(평면과, 움직이는 평면에 곧은 원기둥) */
const uprights = new WeakMap<Part, Uint8Array>();
function uprightOf(P: Part): Uint8Array {
  let had = uprights.get(P);
  if (!had) uprights.set(P, (had = Uint8Array.from(P.q, (q) => (q?.kind === 'plane' || (q?.kind === 'cylinder' && Math.hypot(q.a[0], q.a[1]) < 1e-9) ? 1 : 0))));
  return had;
}
/** 면마다의 높이(평평한 윗면과 밑면은 살 쪽으로 SKIN만큼) */
const slabs = new WeakMap<Part, Float64Array>();
function slabsOf(P: Part): Float64Array {
  let had = slabs.get(P);
  if (had) return had;
  const { b } = P;
  const n = b.q.length;
  had = new Float64Array(n * 2);
  for (let f = 0; f < n; f++) [had[f * 2], had[f * 2 + 1]] = [Infinity, -Infinity];
  for (let t = 0; t < P.nt; t++) {
    if (!(b.A[t]! > 0)) continue;
    const f = b.F[t]!;
    for (let i = 0; i < 3; i++) {
      const z = P.P[b.I[t * 3 + i]! * 3 + 2]!;
      had[f * 2] = Math.min(had[f * 2]!, z);
      had[f * 2 + 1] = Math.max(had[f * 2 + 1]!, z);
    }
    if (P.still[f]) {
      const z = P.P[b.I[t * 3]! * 3 + 2]!;
      [had[f * 2], had[f * 2 + 1]] = P.N[t * 3 + 2]! > 0 ? [z - SKIN, z] : [z, z + SKIN];
    }
  }
  slabs.set(P, had);
  return had;
}

/** 위에서 본 두 원이 처음 room 안으로 들어올 수 있는 때(없으면 Infinity). h는 높이의 차 */
export function within(w: Way, [ax, ay, ar]: readonly [number, number, number], [bx, by, br]: readonly [number, number, number], h: number, from: number, hi: number, room: number): number {
  if (!(Math.max(0, h) < room)) return Infinity;
  if (room === Infinity) return from;
  const [p, q] = [ax - w.c[0], ay - w.c[1]];
  const rho = Math.hypot(p, q);
  const both = ar + br + Math.sqrt(room * room - Math.max(0, h) ** 2);
  for (let s = from; ; ) {
    w.look(s);
    const d = Math.hypot(w.x + w.cos * p - w.sin * q - bx, w.y + w.sin * p + w.cos * q - by) - both;
    if (!(d > 0.02 * both + 1e-9)) return s;
    s = w.reach(s, d, rho);
    if (!(s < hi)) return Infinity;
  }
}
/** 두 바디와 그 사이의 길 하나(끄는 값의 크기 lo ~ hi에서만 본다) */
export class Gap {
  private readonly ta: Tree;
  private readonly tb: Tree;
  private readonly da: Discs;
  private readonly db: Discs;
  private readonly za: Float64Array;
  private readonly zb: Float64Array;
  private readonly ua: Uint8Array;
  private readonly ub: Uint8Array;
  /** 몇 자세에서의 cos · sin · x · y: 먼저 볼 짝을 고를 때만 */
  private readonly some: number[][];
  /** 면의 짝마다 처음 자리의 틈: seen까지 보아 없으면 Infinity */
  private readonly first = new Map<number, { g: number; seen: number }>();
  /** 면의 짝마다 처음 자리보다 다가오는지 */
  private readonly nearer = new Map<number, boolean>();
  /** 거리를 잰 횟수(시험이 센다)와, 이만큼 재면 그친다 */
  looks = 0;
  private quota = Infinity;
  /** 그쳐서 끝까지 보지 못했다: 그때까지 찾은 것만 답이다 */
  tired = false;
  /** 본 자세의 수 */
  private poses = 0;

  /** still: 나눠 가진 축이나 홈에 대해 움직여도 제자리인 면들. reach: 기준점에서 움직이는 바디의 가장 먼 데까지. teeth: 맞물린 이의 둘레인 면들(그것끼리는 보지 않는다 — 623차) */
  constructor(private readonly A: Part, private readonly B: Part, readonly w: Way, private readonly tol: number, private readonly reach: number, private readonly lo: number, private readonly hi: number, readonly still: readonly [Still, Still] | null, private readonly teeth: readonly [Uint8Array, Uint8Array] | null = null) {
    [this.ta, this.tb] = [A.whole(), B.whole()];
    [this.da, this.db] = [discsOf(this.ta), discsOf(this.tb)];
    [this.za, this.zb] = [slabsOf(A), slabsOf(B)];
    [this.ua, this.ub] = [uprightOf(A), uprightOf(B)];
    const many = (this.za.length / 2) * (this.zb.length / 2);
    this.table = many <= 20000 ? new Int32Array(many).fill(-9) : null;
    this.some = [0.02, 0.2, 0.4, 0.6, 0.8, 0.98].map((k) => {
      w.look(lo + k * (hi - lo));
      return [w.cos, w.sin, w.x, w.y];
    });
  }
  /** 이제부터 looks번까지만 잰다 */
  rest(looks: number): this {
    this.quota = this.looks + looks;
    return this;
  }
  private done(): boolean {
    if (this.looks <= this.quota) return false;
    return (this.tired = true);
  }
  /** 면의 짝의 이름. 위아래로 떨어진 것은 모두 −1, 보지 않을 짝은 −2 */
  private keyOf(f: number, g: number): number {
    if (this.teeth?.[0][f] && this.teeth[1][g]) return -2;
    if (this.still) {
      const [m, n] = this.still;
      if ((m.still[f] && n.still[g]) || m.round[f] || n.round[g]) return -2;
    }
    const p = f * 2, q = g * 2;
    if (Math.min(this.za[p + 1]!, this.zb[q + 1]!) - Math.max(this.za[p]!, this.zb[q]!) <= this.tol) return -1;
    return this.A.b.same[f]! * this.B.b.q.length + this.B.b.same[g]!;
  }
  /** 이름의 표(면이 너무 많으면 두지 않는다)와 나무의 차례대로의 조각들: 짝마다 묻는 것이라 바로 집는다 */
  private readonly table: Int32Array | null;
  private readonly pa: Piece[] = [];
  private readonly pb: Piece[] = [];
  private key(a: Piece, b: Piece): number {
    if (a.gone || b.gone) return -2;
    const { table } = this;
    if (!table) return this.keyOf(a.f, b.f);
    const i = a.f * (this.zb.length / 2) + b.f;
    return table[i] === -9 ? (table[i] = this.keyOf(a.f, b.f)) : table[i]!;
  }
  private a(i: number): Piece {
    return (this.pa[i] ??= this.ta.at(i));
  }
  private b(i: number): Piece {
    return (this.pb[i] ??= this.tb.at(i));
  }
  /** 있는 면의 짝들. 너무 많으면 세지 않는다(null) */
  private names: number[] | null | undefined;
  /** 어느 면의 짝도 이보다 가까워지지 않으면 답이 없다. 처음 자리의 틈을 모르는 짝이 있으면 Infinity */
  private bound = Infinity;
  private most(): number {
    if (this.names === undefined) {
      const [m, n] = [this.za.length / 2, this.zb.length / 2];
      const all = new Set<number>();
      if (m * n <= 20000) for (let f = 0; f < m; f++) for (let g = 0; g < n; g++) if (this.za[f * 2]! < Infinity && this.zb[g * 2]! < Infinity) all.add(this.keyOf(f, g));
      all.delete(-2);
      this.names = m * n <= 20000 ? [...all] : null;
    }
    if (this.names && this.caps.size >= this.names.length) this.bound = this.names.reduce((b, k) => Math.max(b, this.cap(k)), 0);
    return this.bound;
  }
  /** 두 조각의 높이의 차: 움직여도 그대로라 이보다 가까워질 수 없다(높이가 꼭 정해지지 않는 면이면 0) */
  private rise(a: Piece, b: Piece, f: Flat, g: Flat): number {
    return this.ua[a.f] && this.ub[b.f] ? Math.max(0, Math.min(f[2]!, f[5]!, f[8]!) - Math.max(g[2]!, g[5]!, g[8]!), Math.min(g[2]!, g[5]!, g[8]!) - Math.max(f[2]!, f[5]!, f[8]!)) : 0;
  }
  /** 삼각형으로 잰 것보다 더 가까울 수 있는 만큼 */
  private off(a: Piece, b: Piece): number {
    const one = (P: Part, x: Piece): number => BULGE * x.dev + (P.free[x.f] ? 2 * P.b.sag[x.f]! : 0);
    return one(this.A, a) + one(this.B, b);
  }
  /** s의 자세에서 top보다 가까운 것 가운데 가장 가까운 것. fits가 거짓인 면의 짝은 재지 않고, ok가 있으면 처음 자리보다 다가온 것만 ok에게 묻는다 */
  private pose(s: number, top: number, fine: number, fits: (key: number) => boolean, ok?: (key: number, d: number) => boolean): Near | null {
    const { w, ta, tb, da, db } = this;
    w.look(s);
    const [c, k, x0, y0, cx, cy] = [w.cos, w.sin, w.x, w.y, w.c[0], w.c[1]];
    let best = top;
    let out: Near | null = null;
    /** 마디를 더 볼지: 다가온 것만 찾을 때는 처음 자리의 틈도 한도다 */
    const room = (): number => (ok ? Math.min(best, this.bound) : best);
    /** fits와 ok가 그 사이에 다른 자세를 보고 왔으면 이 자세로 되돌린다 */
    let mine = ++this.poses;
    const again = (): void => {
      if (this.poses === mine) return;
      mine = this.poses;
      w.look(s);
    };
    // 마디마다 부르므로 배열을 새로 만들지 않는다
    const floor = (i: number, j: number): number => {
      const p = da.x[i]! - cx, q = da.y[i]! - cy;
      const x = x0 + c * p - k * q - db.x[j]!, y = y0 + k * p + c * q - db.y[j]!;
      const d = Math.sqrt(x * x + y * y) - da.r[i]! - db.r[j]!;
      const h = Math.max(0, da.lo[i]! - db.hi[j]!, db.lo[j]! - da.hi[i]!);
      return d > 0 ? Math.sqrt(d * d + h * h) : h;
    };
    const pair = (a: Piece, b: Piece, key: number): void => {
      if (a.gone || b.gone) return;
      const off = this.off(a, b);
      const [f, g] = [thinOf(a, 0), thinOf(b, 0)];
      // 저마다 상대를 두른 공까지로 멀면 재지 않는다. 구멍 난 판의 조각은 길고 가늘어 공끼리로는 거의 버리지 못한다
      const far = (ok ? Math.min(best, this.cap(key)) : best) + off;
      const p = f[9]! - cx, q = f[10]! - cy, u = g[9]! - x0, v = g[10]! - y0;
      if (beyond(g, x0 + c * p - k * q, y0 + k * p + c * q, f[11]!) - wideOf(f) >= far || beyond(f, cx + c * u + k * v, cy - k * u + c * v, g[11]!) - wideOf(g) >= far) return;
      const rise = this.rise(a, b, f, g);
      if (rise >= best || (ok && rise >= this.cap(key))) return;
      again();
      lay(w, f);
      this.looks++;
      const d = Math.max(rise, between(false, G, g, 0) - off);
      if (!(d < best) || (ok && d >= this.cap(key))) return;
      if (a.dev > fine || b.dev > fine) {
        if (a.dev >= b.dev) for (const h of this.A.halves(a)) pair(h, b, key);
        else for (const h of this.B.halves(b)) pair(a, h, key);
        return;
      }
      const at: [V3, V3] = [[spot[0]!, spot[1]!, spot[2]!], [spot[3]!, spot[4]!, spot[5]!]];
      if (ok && !ok(key, d)) return;
      [best, out] = [d, { d, s, x: at[0], y: at[1], a, b, over: key === -1 }];
    };
    const visit = (i: number, j: number): void => {
      if (this.done()) return;
      const ka = ta.kid[i * 2]!, kb = tb.kid[j * 2]!;
      if (ka < 0 && kb < 0) {
        for (let m = ~ka; m < ta.kid[i * 2 + 1]!; m++) for (let n = ~kb; n < tb.kid[j * 2 + 1]!; n++) {
          const key = this.key(this.a(m), this.b(n));
          if (key !== -2 && fits(key)) pair(this.a(m), this.b(n), key);
        }
        return;
      }
      const left = kb < 0 || (ka >= 0 && da.r[i]! >= db.r[j]!);
      const i1 = left ? ka : i, j1 = left ? j : kb;
      const i2 = left ? ka + 1 : i, j2 = left ? j : kb + 1;
      const g = floor(i1, j1), h = floor(i2, j2);
      if (g <= h) {
        if (g < room()) visit(i1, j1);
        if (h < room()) visit(i2, j2);
      } else {
        if (h < room()) visit(i2, j2);
        if (g < room()) visit(i1, j1);
      }
    };
    if (ta.count && tb.count && floor(0, 0) < room()) visit(0, 0);
    return out;
  }
  /** 찾은 두 조각을 가까운 쪽만 따라 끝까지 나눠, 곡면 위의 두 자리 사이를 잰다 */
  private sharp(x: Near): Near {
    let { a, b } = x;
    const { w, A, B } = this;
    const at = (p: Piece, q: Piece): number => {
      put(w, thinOf(p, 0), x.s);
      this.looks++;
      return between(false, G, thinOf(q, 0), 0);
    };
    for (let i = 0; i < 60 && (a.dev > SHARP || b.dev > SHARP); i++) {
      const kids = (a.dev >= b.dev ? A.halves(a).map((h) => [h, b] as const) : B.halves(b).map((h) => [a, h] as const)).filter(([p, q]) => !p.gone && !q.gone);
      if (!kids.length) break;
      [a, b] = kids.length < 2 || at(...kids[0]!) <= at(...kids[1]!) ? kids[0]! : kids[1]!;
    }
    const d = at(a, b) - (A.free[a.f] ? 2 * A.b.sag[a.f]! : 0) - (B.free[b.f] ? 2 * B.b.sag[b.f]! : 0);
    return { ...x, d: Math.max(0, d), x: [spot[0]!, spot[1]!, spot[2]!], y: [spot[3]!, spot[4]!, spot[5]!], a, b };
  }
  /** 처음 자리에서 그 면의 짝의 틈. need보다 가깝지 않으면 need 이상의 아무 수다 */
  private begun(key: number, need: number): number {
    const had = this.first.get(key);
    if (had && (had.g < Infinity || had.seen >= need)) return had.g;
    const g = this.pose(0, need, MILD, (k) => (key === SIDE ? k >= 0 : k === key))?.d ?? Infinity;
    this.first.set(key, { g, seen: need });
    return g;
  }
  /** 이음을 나눠 가지지 않은 짝에서 함께 볼 것: 높이가 겹치는 면들은 하나로 */
  private whole(key: number): number {
    return key >= 0 ? SIDE : key;
  }
  /** 그 면의 짝이 이보다 가까워져야 답이 된다 */
  private readonly caps = new Map<number, number>();
  private cap(key: number): number {
    return this.caps.get(key) ?? Infinity;
  }
  /** 처음 자리보다 다가온 것인지. 아니면 얼마보다 가까워져야 하는지를 적어 둔다 */
  private readonly came = (key: number, d: number): boolean => {
    const own = this.begun(this.still ? key : this.whole(key), d + LESS);
    // 높이가 겹치는 면들 모두에서 처음부터 그만큼 가까웠는지
    const all = key === -1 || !this.still ? Infinity : this.begun(SIDE, d + LESS);
    const level = all < d + LESS && all > d - LESS;
    if (own >= d + LESS && !level) return true;
    this.caps.set(key, Math.min(this.cap(key), own < d + LESS ? own - LESS : all - 2 * LESS));
    this.most();
    return false;
  };
  /** 마디 둘이 처음 room 안으로 들어올 수 있는 때(없으면 Infinity) */
  private meet(i: number, j: number, from: number, hi: number, room: number): number {
    const { da, db } = this;
    return within(this.w, [da.x[i]!, da.y[i]!, da.r[i]!], [db.x[j]!, db.y[j]!, db.r[j]!], Math.max(da.lo[i]! - db.hi[j]!, db.lo[j]! - da.hi[i]!), from, hi, room);
  }
  /** 몇 자세에서 본 두 마디의 가장 짧은 거리 */
  private guess(i: number, j: number): number {
    const { da, db, w, some } = this;
    const [p, q] = [da.x[i]! - w.c[0], da.y[i]! - w.c[1]];
    let m = Infinity;
    for (const [c, k, x, y] of some as [number, number, number, number][]) m = Math.min(m, Math.hypot(x + c * p - k * q - db.x[j]!, y + k * p + c * q - db.y[j]!));
    return m - da.r[i]! - db.r[j]!;
  }
  /** top보다 가까워지는 것 가운데 가장 가까워지는 틈(없으면 null. 2 · CUT까지 맞는다). only가 있으면 그 면의 짝만, side면 위아래로 떨어진 것을 빼고. near를 주면 찾지 않고 그 둘레에서 끝까지 다듬는다 */
  least(top = Infinity, { only, side = false, near = null }: { only?: number; side?: boolean; near?: Near | null } = {}): Near | null {
    const { A, B, w, ta, tb, lo, hi } = this;
    if (!ta.count || !tb.count) return null;
    let best = top;
    let out: Near | null = null;
    const fits = (key: number): boolean => (only === undefined || key === only || (only === SIDE && key >= 0)) && !(side && key === -1);
    const ok = (key: number, d: number): boolean => key !== -2 && fits(key) && this.came(key, d);
    const aim = (): number => Math.min(out ? best - Math.max(CUT, SHARE * best) : best, this.bound);
    const take = (x: Near | null): void => {
      if (x && x.d < best) [best, out] = [x.d, x];
    };
    /** 어림으로 찾은 것을 곡면 위에서 다시 잰 것 */
    const glance = (s: number, most: number): Near | null => {
      const got = this.pose(s, most, ROUGH, fits, ok);
      const real = got && this.sharp(got);
      return real && ok(this.key(real.a, real.b), real.d) ? real : null;
    };
    if (near) return this.polish(near, glance, (s, most) => this.pose(s, most, FINE, fits, ok));
    for (let i = 0; i <= 4; i++) take(glance(lo + (i * (hi - lo)) / 4, best));
    const flat = (a: Piece, b: Piece, key: number, off: number, from: number): void => {
      const [p, q] = [thinOf(a, 0), thinOf(b, 0)];
      const rho = farOf(p, w);
      const rise = this.rise(a, b, p, q);
      /** 한도에 꼭 걸친 것(넣은 틈과 꼭 같은 틈)은 닿았다고 나와도 더 가까운 것이 아니다: 그다음부터는 그 여유만큼 더 가까운 것만 묻는다. 그대로 두면 같은 자세를 끝없이 다시 본다(625차) */
      let shy = 0;
      for (let s = from; ; ) {
        const room = Math.min(aim(), this.cap(key)) - shy;
        if (!(room > rise)) return;
        const t = comes(w, p, q, s, hi, room + off, EPS);
        if (!(t < Infinity)) return;
        put(w, p, t);
        const d = between(false, G, q, 0) - off;
        if (!ok(key, Math.max(0, d))) {
          // 처음 자리의 틈이 이만하다: 그보다 다가오는 데만 이어서 본다
          s = this.cap(key) > d - 2 * EPS ? w.near(t, 1e-3, rho, 1) : t;
          if (!(s < hi)) return;
          continue;
        }
        const was = best;
        take(this.dive(a, b, key, off, t, rho));
        if (!(best < was)) shy = 2 * EPS;
        s = t;
      }
    };
    const pair = (a: Piece, b: Piece, key: number, from: number): void => {
      if (a.gone || b.gone) return;
      if (this.done()) return;
      const off = this.off(a, b);
      if (a.dev <= FINE && b.dev <= FINE) return flat(a, b, key, off, from);
      const room = Math.min(aim(), this.cap(key));
      if (!(room > this.rise(a, b, thinOf(a, 0), thinOf(b, 0)))) return;
      this.looks++;
      const t = room === Infinity ? from : comes(w, thinOf(a, 0), thinOf(b, 0), from, hi, room + off, EPS);
      if (!(t < Infinity)) return;
      const kids = a.dev >= b.dev ? A.halves(a).map((h) => [h, b] as const) : B.halves(b).map((h) => [a, h] as const);
      const gone = kids.map(([g, h]) => {
        put(w, thinOf(g, 0), t);
        return between(false, G, thinOf(h, 0), 0);
      });
      for (const i of gone[0]! <= gone[1]! ? [0, 1] : [1, 0]) pair(kids[i]![0], kids[i]![1], key, t);
    };
    const visit = (i: number, j: number, from: number): void => {
      const [ka, kb] = [ta.kid[i * 2]!, tb.kid[j * 2]!];
      if (ka < 0 && kb < 0) {
        for (let m = ~ka; m < ta.kid[i * 2 + 1]!; m++) for (let n = ~kb; n < tb.kid[j * 2 + 1]!; n++) {
          const key = this.key(this.a(m), this.b(n));
          if (key !== -2 && fits(key)) pair(this.a(m), this.b(n), key, from);
        }
        return;
      }
      const left = kb < 0 || (ka >= 0 && this.da.r[i]! >= this.db.r[j]!);
      const two: readonly (readonly [number, number])[] = left ? [[ka, j], [ka + 1, j]] : [[i, kb], [i, kb + 1]];
      for (const [p, q] of this.guess(...two[0]!) <= this.guess(...two[1]!) ? two : [two[1]!, two[0]!]) {
        const t = this.meet(p, q, from, hi, aim());
        if (t < Infinity) visit(p, q, t);
      }
    };
    const t = this.meet(0, 0, lo, hi, aim());
    if (t < Infinity) visit(0, 0, t);
    return out;
  }
  /** 두 조각이 t 뒤에서 가장 가까워지는 데로 내려간다 */
  private dive(a: Piece, b: Piece, key: number, off: number, t: number, rho: number): Near {
    const { w, hi } = this;
    const [p, q] = [thinOf(a, 0), thinOf(b, 0)];
    const at = (s: number): number => {
      put(w, p, s);
      this.looks++;
      return between(false, G, q, 0);
    };
    let [from, s, d] = [t, t, at(t)];
    let to = t;
    for (let by = 0.02; s < hi; by *= 2) {
      to = Math.min(hi, w.near(s, by, rho, 1));
      const e = at(to);
      if (!(e < d)) break;
      [from, s, d] = [s, to, e];
    }
    const got = golden(at, from, to, s, d, 24);
    at(got.s);
    return { d: Math.max(0, got.d - off), s: got.s, x: [spot[0]!, spot[1]!, spot[2]!], y: [spot[3]!, spot[4]!, spot[5]!], a, b, over: key === -1 };
  }
  /** 찾은 자세의 둘레에서 온 바디로 다시 잰다: 곁의 조각으로 넘어간 것과 둥근 면의 벌어짐까지 */
  private polish(x: Near, glance: (s: number, most: number) => Near | null, fully: (s: number, most: number) => Near | null): Near {
    const { w, lo, hi } = this;
    const most = x.d + 0.05 + 0.01 * x.d;
    let best: Near | null = null;
    const keep = (got: Near | null): number => {
      if (got && (!best || got.d < best.d)) best = got;
      return got ? got.d : Infinity;
    };
    // 어림으로는 곁의 조각을 집기도 한다: 찾은 자세와 좁힌 자세 둘 다 잘게 본다
    const sure = (s: number): number => {
      const got = fully(s, most);
      return keep(got && this.sharp(got));
    };
    const near = sure(x.s);
    const span = Math.sqrt(8 * (CUT + SHARE * x.d) * (x.d + 5));
    const [p, q] = [Math.max(lo, w.near(x.s, span, this.reach, -1)), Math.min(hi, w.near(x.s, span, this.reach, 1))];
    const { s } = golden((t) => keep(glance(t, most)), p, q, x.s, near, 12);
    sure(s);
    return best ?? this.sharp(x);
  }
  /** 그 면의 짝이 처음 자리보다 다가오는지: 처음부터 want보다 넓던 것은 좁아졌다는 것만으로 그렇다 */
  private falls(name: number, want: number): boolean {
    const key = this.still ? name : this.whole(name);
    let had = this.nearer.get(key);
    if (had === undefined) {
      const g = this.begun(key, want);
      this.nearer.set(key, (had = g >= want || (g > LESS && !!this.least(g - LESS, { only: key }))));
    }
    return had;
  }
  /** from 뒤에서 want보다 처음 좁아지는 때 */
  private enter(from: number, want: number): number {
    const { A, B, w, ta, tb, hi } = this;
    let best = Infinity;
    const end = (): number => Math.min(hi, best);
    const pair = (a: Piece, b: Piece, key: number, since: number): void => {
      if (a.gone || b.gone || !(since < best) || this.done() || this.nearer.get(this.still ? key : this.whole(key)) === false || this.rise(a, b, thinOf(a, 0), thinOf(b, 0)) >= want) return;
      this.looks++;
      const t = comes(w, thinOf(a, 0), thinOf(b, 0), since, end(), want - 2 * EPS + this.off(a, b), EPS);
      if (!(t < best)) return;
      if (a.dev <= FINE && b.dev <= FINE) {
        if (this.falls(key, want)) best = Math.min(best, t);
        return;
      }
      const kids = a.dev >= b.dev ? A.halves(a).map((h) => [h, b] as const) : B.halves(b).map((h) => [a, h] as const);
      for (const [g, h] of kids) pair(g, h, key, t);
    };
    const visit = (i: number, j: number, since: number): void => {
      if (!(since < best)) return;
      const [ka, kb] = [ta.kid[i * 2]!, tb.kid[j * 2]!];
      if (ka < 0 && kb < 0) {
        for (let m = ~ka; m < ta.kid[i * 2 + 1]!; m++) for (let n = ~kb; n < tb.kid[j * 2 + 1]!; n++) {
          const key = this.key(this.a(m), this.b(n));
          if (key !== -2) pair(this.a(m), this.b(n), key, since);
        }
        return;
      }
      const left = kb < 0 || (ka >= 0 && this.da.r[i]! >= this.db.r[j]!);
      const two: readonly (readonly [number, number])[] = left ? [[ka, j], [ka + 1, j]] : [[i, kb], [i, kb + 1]];
      const next = two.map(([p, q]) => ({ p, q, t: this.meet(p, q, since, end(), want) })).sort((x, y) => x.t - y.t);
      for (const { p, q, t } of next) if (t < best) visit(p, q, t);
    };
    const t = this.meet(0, 0, from, hi, want);
    if (t < Infinity) visit(0, 0, t);
    return best;
  }
  /** from에서 좁은 것이 다시 want보다 넓어지는 때와, 이어서 찾을 데(끝까지 좁으면 둘 다 hi). inside는 그 자세에서 겹쳐 있는지(걸린 짝에서만): 속에 깊이 든 것은 겉끼리는 멀다 */
  private leave(from: number, least: number, inside: ((s: number) => boolean) | null): [end: number, next: number] {
    const { w, hi } = this;
    /** want까지 남은 것(좁지 않으면 null) */
    const tight = (s: number, want = least + WIDER): number | null => {
      const fits = (key: number): boolean => this.falls(key, least);
      // 어림으로도 좁지 않으면 좁지 않고, 곡면 위의 두 자리가 가까우면 좁다. 그 사이만 잘게 본다
      const hint = this.pose(s, want, ROUGH, fits);
      const real = hint && this.sharp(hint);
      const got = real && real.d < want ? real : hint && this.pose(s, want, MILD, fits);
      return got ? want - got.d : inside?.(s) ? want : null;
    };
    let was = from;
    for (let s = from; ; ) {
      const free = tight(s);
      // 다 재지 못했으면 좁지 않다고 하지 않는다
      if (this.tired) return [hi, hi];
      // 처음 좁아진 때에는 꼭 want만큼이라 아직 넓다고 나오기도 한다
      if (free === null && s > from) {
        const edge = (most?: number): number => {
          let [a, b] = [was, s];
          for (let i = 0; i < 40 && b - a > 1e-12 * (1 + b); i++) {
            const m = (a + b) / 2;
            if (tight(m, most) === null) b = m;
            else a = m;
          }
          return b;
        };
        const next = edge();
        return [tight(was, least) === null ? next : edge(least), next];
      }
      if (s >= hi) return [hi, hi];
      was = s;
      w.look(s);
      s = Math.min(hi, w.reach(s, Math.max(free ?? 0, least / 20, HOP), this.reach));
      if (s <= was) s = Math.min(hi, was + 1e-12 * (1 + was));
    }
  }
  /** want보다 좁은 동안들(끄는 값의 크기). 처음 자리보다 다가오지 않는 데는 들지 않는다 */
  narrow(want: number, inside: ((s: number) => boolean) | null = null): [number, number][] {
    const out: [number, number][] = [];
    for (let s = this.lo; s <= this.hi; ) {
      const from = this.enter(s, want);
      if (!(from < Infinity)) break;
      const [to, next] = this.leave(from, want, inside);
      const last = out[out.length - 1];
      if (last && from - last[1] < 1e-9 * (1 + from)) last[1] = to;
      else out.push([from, to]);
      if (!(next < this.hi)) break;
      s = next > s ? next : s + 1e-12 * (1 + s);
    }
    return out;
  }
  /** 처음 자리의 틈(want보다 가깝지 않으면 null). side면 높이가 겹치는 면끼리만 */
  begin(want: number, side = false): number | null {
    return this.pose(0, want, MILD, (key) => !side || key >= 0)?.d ?? null;
  }
}
/** 조각에서 기준점까지 가장 먼 거리 */
const farOf = (p: Flat, { c }: Way): number => Math.max(Math.hypot(p[0]! - c[0], p[1]! - c[1]), Math.hypot(p[3]! - c[0], p[4]! - c[1]), Math.hypot(p[6]! - c[0], p[7]! - c[1]));
/** 황금비로 a ~ b에서 가장 작은 값을 좁힌다. s와 d는 이미 아는 것 */
function golden(at: (s: number) => number, a: number, b: number, s: number, d: number, times: number): { s: number; d: number } {
  let best = { s, d };
  const see = (t: number): number => {
    const v = at(t);
    if (v < best.d) best = { s: t, d: v };
    return v;
  };
  const K = 0.6180339887498949;
  let [p, q] = [b - K * (b - a), a + K * (b - a)];
  let [x, y] = [see(p), see(q)];
  for (let i = 0; i < times && b > a; i++) {
    if (x < y || (x === y && best.s <= p)) {
      [b, q, y] = [q, p, x];
      p = b - K * (b - a);
      x = see(p);
    } else {
      [a, p, x] = [p, q, y];
      q = a + K * (b - a);
      y = see(q);
    }
  }
  return best;
}
