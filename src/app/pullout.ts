/**
 * 이 부품을 빼려면(616차 — 순수, DOM 없음. 워커 pull.worker.ts가 화면 밖에서 돌린다): 고른 부품 하나를 곧은 길로 꺼낼 수 있을 때까지 먼저 풀 볼트와 먼저 뺄 부품의 가장 적은 묶음과 그 차례.
 * 온 조립을 떼는 차례(unmake.ts)와 같은 눈(unmakesee.ts)으로 걸리는지를 보고, 고른 부품에서 거꾸로 필요한 것만 찾는다.
 *
 * - 조이지 않은 볼트가 하나라도 남으면 그것이 묶은 부품들은 한 덩이다. 암나사를 밋밋하게 그려 곧게 빠질 것처럼 보여도 따로 옮기지 않는다. 용접과 리벳, 사람이 떼지 않는다고 한 것은 처음부터 한 덩이다
 * - 부품을 뺄 때 그 부품에만 달린 것(덮개의 손잡이와 그 나사)은 함께 나온다. 고른 부품은 끝에 혼자 남아야 한다
 * - 세는 것은 푸는 볼트(너트 · 와셔와 함께 하나)와 한 번에 들어내는 것이다. 같으면 짧게 나오는 쪽
 * - 하나씩은 나오지 못하고 서로 문 것(축 · 베어링 · 멈춤 고리)은 함께 꺼낸 뒤 그것끼리 다시 푼다
 * - 받치던 것이 빠질 때마다 남은 것이 볼트 · 끼움 · 얹힌 자리로 잡혀 있는지 본다. 얹힌 자리가 무게중심을 두르지 못하면 기울어 떨어진다
 *
 * 일의 양: 필요한 부품마다 (살피는 방향 × 그쪽에서 겹쳐 보이는 부품)만큼 걸리는지 보고, 묶음을 고르는 셈은 LOOKS번에서 그친다(그치면 sure가 거짓). 받침은 겹쳐 보이는 짝마다 한 번
 */
import { dot, type Piece, Seen, type V3 } from './unmakesee';

/** 볼트 하나와 그것이 묶는 것. 번호는 부품(atoms의 차례) */
export interface PullJoint {
  /** way 쪽으로 나오는 것(볼트), 반대로 나오는 것(너트), 함께 없어지는 것(와셔) */
  out: number[];
  off: number[];
  loose: number[];
  held: number[];
  way: V3;
  /** 반대쪽으로도 나온다(양쪽에 너트를 낀 스터드): 그때 나오는 것과 남겨 푸는 것 */
  both?: { out: number[]; off: number[] };
  /** 끝이 닿은 것도 묶는다(멈춤 나사) */
  tip?: true;
}
/** 끼움 하나: 축 a와 구멍 b, 축의 방향, 지름의 틈 */
export interface PullFit {
  a: number;
  b: number;
  dir: V3;
  free: number;
}
export interface PullAsk {
  joints: PullJoint[];
  /** 서로 떼지 못하는 짝(용접 · 리벳 · 사람이 정한 것) */
  ties: readonly (readonly [number, number])[];
  target: number[];
  /** 움직이지 않을 것. 비었으면 가장 무거운 것 */
  fixed: number[];
  gone: number[];
  /** 옆으로 남길 틈과, 닿은 것으로 볼 틈 · 떨어진다고 볼 거리(장면 단위) */
  room: number;
  near: number;
  fall: number;
  up: V3;
  /** 부품마다의 무게(모르면 null) */
  kg: (number | null)[];
  fits: PullFit[];
  /** 공구가 들어가게 이 볼트를 풀기 앞에 빼 둘 것 */
  before?: readonly { joint: number; atoms: number[] }[];
}
/** 남은 것이 잡혀 있지 않게 된 까닭: drop 받치는 것이 없음, tip 얹힌 자리가 무게중심을 두르지 못함, slip 곧게 선 끼움뿐 */
export type FallHow = 'slip' | 'tip' | 'drop';
/** 처음부터 잡혀 있지 않은 것 하나: 뿌리가 되는 부품들과 까닭, 그것이 잡히면 함께 잡히는(거기 얹히거나 끼워진) 것들 */
export interface Loose {
  atoms: number[];
  how: FallHow;
  riders: number[];
}
export interface PullStep {
  kind: 'bolt' | 'part' | 'lump';
  /** 옮기는 것 모두. 볼트면 way로 나오는 것 */
  atoms: number[];
  /** 그 가운데 뺄 것에 달려 함께 나오는 것 */
  ride: number[];
  joint?: number;
  way: V3;
  /** 남은 것을 다 벗어나는 거리(장면 단위) */
  go: number;
  /** 벌리거나 오므려야 빠지는 고리 */
  spring: number[];
  /** 이 걸음 뒤에 떨어질 것들 */
  falls: { atoms: number[]; how: FallHow }[];
  /** 앞에 이미 나간 것 */
  gone: number[];
  /** 밖으로 함께 꺼낸 뒤 그것끼리 푸는 걸음 */
  bench?: true;
}
export interface PullAnswer {
  ok: boolean;
  steps: PullStep[];
  /** 살핀 방향 안에서 이보다 적은 묶음이 없는지 */
  sure: boolean;
  fixed: number[];
  /** 그린 대로는 처음부터 잡혀 있지 않은 것들 */
  loose: Loose[];
  /** 떼지 않는 것으로 묶여 고른 부품과 함께 나오는 것들 */
  bound: number[];
  /** 곧게 나오지 못할 때: 마지막까지 막는 것과 그 방향. 볼트를 물릴 데가 없는 것은 joints */
  stuck?: { atoms: number[]; way: V3; joints: number[] };
}
/** 묶음을 고르며 들여다볼 갈래의 수 */
const LOOKS = 20_000;
/** 서로 문 것들을 하나로 보고 다시 찾는 번수 */
const KNOTS = 4;
/** 부품 하나에서 살피는 방향의 수 */
const MANY = 8;
/** 한 부품에 달린 갈래를 하나씩 켜고 꺼 볼 수 */
const TWIGS = 4;

/** 한 걸음의 후보 */
interface Move {
  items: number[];
  /** 앞서 없어져야 하는 것과, 그 가운데 풀려야 하는 볼트 */
  need: number[];
  cut: number[];
  k: number;
  cost: number;
  joint?: number;
  own: number;
  lump?: true;
}

export class Bench {
  readonly see: Seen;
  private readonly hit = new Map<string, boolean>();
  private readonly tight = new Map<string, boolean>();
  private room = NaN;
  private readonly mids = new Map<number, ReturnType<Seen['middle']>>();
  constructor(readonly pieces: readonly Piece[], readonly atoms: readonly (readonly number[])[]) {
    this.see = new Seen(pieces, atoms);
  }
  /** 방향의 번호 × 2, −쪽이면 + 1 */
  code(v: V3): number {
    const w = this.see.way(v);
    return 2 * w + Number(dot(this.see.frames[w]![2], v) < 0);
  }
  way(k: number): V3 {
    return this.see.frames[k >> 1]![2].map((v) => (k & 1 ? 0 - v : v)) as V3;
  }
  middle(a: number): ReturnType<Seen['middle']> {
    let m = this.mids.get(a);
    if (!m) this.mids.set(a, (m = this.see.middle(a)));
    return m;
  }
  /** 얇고 둥근 고리인지(멈춤 고리 · O링): 그 방향의 두께가 폭의 1/5이 못 된다 */
  ring(a: number, w: number): boolean {
    const { lo, hi } = this.see.box(a, w);
    const [x, y, z] = [0, 1, 2].map((c) => hi[c]! - lo[c]!) as V3;
    return z < 0.2 * Math.min(x, y) && Math.abs(x - y) < 0.15 * Math.max(x, y);
  }
  /** u를 k로 곧게 빼면 v에 걸리는지. screw면 그린 나사산은 지나간다 */
  bars(u: number, v: number, k: number, screw: boolean): boolean {
    const key = `${u},${v},${k},${Number(screw)}`;
    let x = this.hit.get(key);
    if (x === undefined) this.hit.set(key, (x = this.see.blocks(u, v, k >> 1, !!(k & 1)) && !(screw && this.see.screwed(u, v, k >> 1, !!(k & 1)))));
    return x;
  }
  /** 걸리지는 않아도 옆으로 남길 틈이 모자라는지. 처음부터 그보다 가까운 짝은 닿지만 않으면 된다 */
  crowded(u: number, v: number, k: number, room: number): boolean {
    if (!(room > 0)) return false;
    if (room !== this.room) {
      this.room = room;
      this.tight.clear();
    }
    const key = `${u},${v},${k}`;
    let x = this.tight.get(key);
    if (x !== undefined) return x;
    const [p, q] = [this.see.box(u, k >> 1), this.see.box(v, k >> 1)];
    const apart = [0, 1].some((c) => p.lo[c]! - room >= q.hi[c]! || q.lo[c]! - room >= p.hi[c]!) || (k & 1 ? q.lo[2] >= p.hi[2] : q.hi[2] <= p.lo[2]);
    x = !apart && ASIDE.some(([a, b]) => this.see.crowds(u, v, k >> 1, !!(k & 1), [a * room, b * room])) && !this.see.close(u, v, room);
    this.tight.set(key, x);
    return x;
  }
  solve(ask: PullAsk, onProgress: (done: number, total: number) => void = () => {}): PullAnswer {
    return new Job(this, ask, onProgress).run();
  }
}
/** 옆으로 비켜 볼 자리: 넣은 틈의 원 위 열여섯과 그 반의 여덟 */
const ASIDE: readonly (readonly [number, number])[] = [...Array.from({ length: 16 }, (_, i) => [Math.cos((i * Math.PI) / 8), Math.sin((i * Math.PI) / 8)] as const), ...Array.from({ length: 8 }, (_, i) => [Math.cos((i * Math.PI) / 4) / 2, Math.sin((i * Math.PI) / 4) / 2] as const)];

class Job {
  /** 덩이마다의 부품들. 번호 뒤로는 볼트(덩이의 수 + 볼트의 번호) */
  private readonly clusters: number[][] = [];
  private readonly itemOf: Int32Array;
  private readonly joints: PullJoint[];
  /** 볼트마다 묶은 덩이들 */
  private readonly held: number[][];
  private readonly live: boolean[];
  private readonly jointsAt: number[][] = [];
  private readonly solid = new Set<number>();
  private readonly fixed: number[];
  /** 고른 것: 덩이 하나와(있으면) 볼트들 */
  private readonly goal: number;
  private readonly goals: number[];
  private readonly spring = new Set<string>();
  /** 45° 사이의 방향도 볼지 */
  private wide = false;
  private guess = false;
  private known = new Map<number, Move[]>();
  private turns = new Map<number, number[]>();
  private readonly usual: number[];
  private looked = 0;

  constructor(private readonly b: Bench, private readonly ask: PullAsk, private readonly onProgress: (done: number, total: number) => void) {
    const { see } = b;
    const n = b.atoms.length;
    const gone = new Set(ask.gone);
    this.live = b.atoms.map((_, a) => !gone.has(a));
    const at = (l: readonly number[]): number[] => [...new Set(l)].filter((a) => this.live[a]);
    this.joints = ask.joints.map((j) => ({ ...j, out: at(j.out), off: at(j.off), loose: at(j.loose), held: at(j.held), ...(j.both ? { both: { out: at(j.both.out), off: at(j.both.off) } } : {}) }));
    const up = Array.from({ length: n }, (_, i) => i);
    const find = (i: number): number => {
      while (up[i] !== i) i = up[i] = up[up[i]!]!;
      return i;
    };
    const tie = (a: number, c: number): void => void (up[find(a)] = find(c));
    const own = new Set(this.joints.flatMap((j) => [...j.out, ...j.off, ...j.loose]));
    for (const j of this.joints) {
      j.held = j.held.filter((a) => !j.out.includes(a) && !j.off.includes(a) && !j.loose.includes(a));
      const k = b.code(j.way);
      // 너트가 묶은 부품의 주머니에 갇혀 있으면 볼트만 나온다
      j.off = j.off.filter((a) => {
        const jail = j.held.find((c) => b.bars(a, c, k ^ 1, true));
        if (jail === undefined || !j.out.length) return true;
        own.delete(a);
        tie(a, jail);
        return false;
      });
      if (j.tip && j.out[0] !== undefined) for (let a = 0; a < n; a++) if (this.live[a] && !own.has(a) && !j.held.includes(a) && see.close(j.out[0], a, ask.near)) j.held.push(a);
    }
    for (const [a, c] of ask.ties) if (this.live[a] && this.live[c]) {
      own.delete(a);
      own.delete(c);
      tie(a, c);
    }
    // 떼지 못하는 것이 된 체결 부품은 더는 볼트의 것이 아니다
    for (const j of this.joints) [j.out, j.off, j.loose] = [j.out, j.off, j.loose].map((l) => l.filter((a) => own.has(a))) as [number[], number[], number[]];
    const parts = ask.target.filter((a) => this.live[a] && !own.has(a));
    for (const a of parts) tie(a, parts[0]!);
    const no = new Map<number, number>();
    this.itemOf = new Int32Array(n).fill(-1);
    for (let a = 0; a < n; a++) {
      if (!this.live[a] || own.has(a)) continue;
      const r = find(a);
      let c = no.get(r);
      if (c === undefined) no.set(r, (c = this.clusters.push([]) - 1));
      this.clusters[c]!.push(a);
      this.itemOf[a] = c;
    }
    const C = this.clusters.length;
    this.joints.forEach((j, i) => [...j.loose, ...j.off, ...j.out].forEach((a) => (this.itemOf[a] = C + i)));
    this.held = this.joints.map((j) => (j.out.length + j.off.length ? [...new Set(j.held.map((a) => this.itemOf[a]!))].filter((c) => c >= 0 && c < C) : []));
    this.jointsAt = this.clusters.map(() => []);
    this.held.forEach((l, j) => l.forEach((c) => this.jointsAt[c]!.push(j)));
    this.goal = parts.length ? this.itemOf[parts[0]!]! : -1;
    this.goals = [...new Set([...ask.target.filter((a) => own.has(a)).map((a) => this.itemOf[a]!), ...(this.goal >= 0 ? [this.goal] : [])])];
    let fixed = ask.fixed.filter((a) => this.live[a] && this.itemOf[a]! !== this.goal && !own.has(a));
    if (!fixed.length) {
      const known = this.clusters.every((l) => l.every((a) => ask.kg[a] !== null));
      const heavy = this.clusters.map((l) => l.reduce((s, a) => s + (known ? ask.kg[a]! : b.middle(a).size), 0));
      const best = heavy.reduce((m, v, c) => (c !== this.goal && (m < 0 || v > heavy[m]!) ? c : m), -1);
      fixed = best < 0 ? [] : [...this.clusters[best]!];
    }
    this.fixed = fixed;
    for (const a of fixed) this.solid.add(this.itemOf[a]!);
    const all = new Map<number, number>();
    for (const x of see.atoms) for (const [w, area] of x.ways) all.set(w, (all.get(w) ?? 0) + area);
    this.usual = [...all].sort((x, y) => y[1] - x[1] || x[0] - y[0]).slice(0, 3).map(([w]) => w);
  }
  private isJoint(x: number): boolean {
    return x >= this.clusters.length;
  }
  private atomsOf(x: number): number[] {
    if (!this.isJoint(x)) return this.clusters[x]!;
    const j = this.joints[x - this.clusters.length]!;
    return [...j.out, ...j.off, ...j.loose];
  }

  // ───────────────────────── 걸리는 것 ─────────────────────────

  private clash(u: number, v: number, k: number): boolean {
    const { b } = this;
    const [x, y] = [this.itemOf[u]!, this.itemOf[v]!];
    const mate = (p: number, a: number): boolean => this.isJoint(p) && (this.itemOf[a] === p || this.joints[p - this.clusters.length]!.held.includes(a));
    if (b.bars(u, v, k, mate(x, v) || mate(y, u))) {
      // 홈에 든(앞뒤로 다 걸리는) 얇은 고리는 벌리거나 오므려 뺀다
      if (!b.ring(u, k >> 1) || !b.bars(u, v, k ^ 1, false) || b.bars(u, v, k, true)) return true;
      this.spring.add(`${u},${k}`);
      return false;
    }
    return b.crowded(u, v, k, this.ask.room);
  }
  /** 옮기는 것들을 막는 것들(cut은 어차피 먼저 풀 볼트라 보지 않는다). 움직이지 않는 것이나 고른 것에 걸리면 null */
  private stops(atoms: readonly number[], k: number, free = -1, cut: readonly number[] = []): number[] | null {
    const mine = new Set(atoms);
    const out = new Set<number>();
    const skip = new Set(cut);
    const hard = (v: number): boolean => this.solid.has(this.itemOf[v]!) || (this.itemOf[v] === this.goal && free !== this.goal);
    const all = [...this.itemOf.keys()].filter((v) => this.live[v] && !mine.has(v) && !skip.has(this.itemOf[v]!));
    // 움직이지 않는 것부터: 거기 걸리는 쪽은 더 볼 것이 없다
    const order = [...all.filter(hard), ...all.filter((v) => !hard(v))];
    const { room } = this.ask;
    for (const v of order) {
      for (const u of atoms) {
        const p = this.b.see.box(u, k >> 1);
        const y = this.itemOf[v]!;
        if (out.has(y)) break;
        const q = this.b.see.box(v, k >> 1);
        if ([0, 1].some((c) => p.lo[c]! - room >= q.hi[c]! || q.lo[c]! - room >= p.hi[c]!) || (k & 1 ? q.lo[2] >= p.hi[2] : q.hi[2] <= p.lo[2])) continue;
        if (!this.clash(u, v, k)) continue;
        if (this.solid.has(y) || (y === this.goal && y !== free)) return null;
        out.add(y);
      }
    }
    return [...out];
  }
  /** 덩이가 살피는 방향들: 제 면과 축, 이웃의 것, 온 조립에서 넓은 것. wide면 그 사이 45°도 */
  private ways(c: number): number[] {
    let l = this.turns.get(c);
    if (l) return l;
    const { see } = this.b;
    const own = new Map<number, number>();
    for (const a of this.clusters[c]!) for (const [w, area] of see.atoms[a]!.ways) own.set(w, (own.get(w) ?? 0) + area);
    const top = (m: Map<number, number>, most: number): number[] => [...m].sort((x, y) => y[1] - x[1] || x[0] - y[0]).slice(0, most).map(([w]) => w);
    const near = new Map<number, number>();
    const pad = 2 * this.ask.near;
    for (const a of this.clusters[c]!) {
      const p = see.box(a, 0);
      for (let v = 0; v < see.atoms.length; v++) {
        if (!this.live[v] || this.itemOf[v] === c) continue;
        const q = see.box(v, 0);
        if ([0, 1, 2].some((i) => p.lo[i]! - pad > q.hi[i]! || q.lo[i]! - pad > p.hi[i]!)) continue;
        for (const [w, area] of see.atoms[v]!.ways.slice(0, 3)) near.set(w, (near.get(w) ?? 0) + area / see.atoms[v]!.area);
      }
    }
    const set = new Set([...top(own, MANY), ...top(near, 4), ...this.usual]);
    if (this.wide) {
      const [x, y, z] = see.frames[[...set][0]!]!;
      for (const [p, q, r] of [[1, 1, 0], [1, -1, 0], [1, 0, 1], [1, 0, -1], [0, 1, 1], [0, 1, -1], [1, 1, 1], [1, 1, -1], [1, -1, 1], [1, -1, -1]]) {
        const v = x.map((_, i) => p! * x[i]! + q! * y[i]! + r! * z[i]!) as V3;
        const d = Math.hypot(...v);
        set.add(see.way(v.map((t) => t / d) as V3));
      }
    }
    this.turns.set(c, (l = [...set].flatMap((w) => [2 * w, 2 * w + 1])));
    return l;
  }
  /** 짧게 나오는 쪽을 고르려는 어림(0 ~ 1): 상자로 잰 거리 ÷ 온 조립의 크기 */
  private far(atoms: readonly number[], k: number): number {
    const { see } = this.b;
    let [go, lo, hi] = [0, Infinity, -Infinity];
    const mine = new Set(atoms);
    for (let v = 0; v < this.itemOf.length; v++) {
      if (!this.live[v]) continue;
      const q = see.box(v, k >> 1);
      [lo, hi] = [Math.min(lo, q.lo[2]), Math.max(hi, q.hi[2])];
      if (mine.has(v)) continue;
      for (const u of atoms) {
        const p = see.box(u, k >> 1);
        if ([0, 1].some((c) => p.lo[c]! >= q.hi[c]! || q.lo[c]! >= p.hi[c]!)) continue;
        go = Math.max(go, k & 1 ? p.hi[2] - q.lo[2] : q.hi[2] - p.lo[2]);
      }
    }
    return go / (hi - lo + go || 1);
  }

  // ───────────────────────── 걸음의 후보 ─────────────────────────

  /** 볼트 하나를 푸는 걸음 */
  private release(x: number): Move[] {
    const no = x - this.clusters.length;
    const j = this.joints[no]!;
    const k0 = this.b.code(j.way);
    const mine = this.atomsOf(x);
    const extra = (this.ask.before ?? []).flatMap((q) => (q.joint === no ? q.atoms.flatMap((a) => (this.live[a] ? [this.itemOf[a]!] : [])) : [])).filter((y) => y !== x && y !== this.goal && !this.solid.has(y));
    return [{ k: k0, out: j.out, off: j.off }, ...(j.both ? [{ k: k0 ^ 1, ...j.both }] : [])].flatMap(({ k, out, off }): Move[] => {
      const need = new Set<number>(extra);
      for (const [list, way] of [[out, k], [off, k ^ 1]] as const) for (const a of list) {
        const l = this.stops([a], way, this.goal);
        if (!l) return [];
        // 제 너트와 와셔는 길을 막지 않는다
        for (const y of l) if (y !== x) need.add(y);
      }
      // 고른 부품이 길을 막으면 그 부품은 끝내 풀리지 않는다
      if (need.has(this.goal)) return [];
      return [{ items: [x], need: [...need], cut: [], k, cost: 1 + 1e-4 * this.far(mine, k), joint: no, own: x }];
    });
  }
  /** 덩이 c에서 뻗은 갈래들: c를 빼고 볼트로 이어진 것들과, c에 잇는 볼트. bound면 움직이지 않는 것이나 고른 것에 이어진다 */
  private readonly branches = new Map<number, { joints: number[]; all: Set<number>; bound: boolean }[]>();
  private twigs(c: number): { joints: number[]; all: Set<number>; bound: boolean }[] {
    const had = this.branches.get(c);
    if (had) return had;
    const out: { joints: number[]; all: Set<number>; bound: boolean }[] = [];
    this.branches.set(c, out);
    const C = this.clusters.length;
    for (const j of this.jointsAt[c]!) {
      if (!this.atomsOf(C + j).length) continue;
      const had = out.find((t) => this.held[j]!.some((y) => y !== c && t.all.has(y)));
      if (had) {
        had.joints.push(j);
        had.all.add(C + j);
        continue;
      }
      const all = new Set([C + j]);
      const todo = this.held[j]!.filter((y) => y !== c);
      todo.forEach((y) => all.add(y));
      for (let y = todo.pop(); y !== undefined; y = todo.pop())
        for (const q of this.jointsAt[y]!) {
          if (this.held[q]!.includes(c) || all.has(C + q)) continue;
          all.add(C + q);
          for (const z of this.held[q]!) if (!all.has(z)) all.add(z), todo.push(z);
        }
      out.push({ joints: [j], all, bound: [...all].some((y) => this.solid.has(y) || y === this.goal) });
    }
    return out;
  }
  /** 덩이 c를 들어내는 걸음들. 달린 갈래를 함께 들거나, 이은 볼트를 풀고 두고 간다 */
  private lifts(c: number): Move[] {
    if (this.solid.has(c)) return [];
    const list = this.twigs(c);
    const C = this.clusters.length;
    // 고른 것은 혼자 남아야 한다: 거기에만 박힌 나사만 달고 나온다
    const free = list.filter((t) => !t.bound && (c !== this.goal || [...t.all].every((y) => y >= C)));
    const kept = free.length > TWIGS ? [[], free, ...free.map((t) => free.filter((q) => q !== t))] : Array.from({ length: 1 << free.length }, (_, m) => free.filter((_, i) => (m >> i) & 1));
    if (free.length > TWIGS) this.guess = true;
    return kept.flatMap((ride) => {
      const items = [c, ...ride.flatMap((t) => [...t.all])];
      const atoms = items.flatMap((x) => this.atomsOf(x));
      const cut = list.flatMap((t) => (ride.includes(t) ? [] : t.joints.map((j) => C + j)));
      const out: Move[] = [];
      // 짧게 나오는 쪽부터 본다. 이은 볼트만 풀면 나오는 쪽을 찾으면 그보다 나은 쪽은 없다
      for (const { k, far } of this.ways(c).map((k) => ({ k, far: this.far(atoms, k) })).sort((a, b) => a.far - b.far || a.k - b.k)) {
        const stop = this.stops(atoms, k, c, cut);
        if (!stop) continue;
        out.push({ items, need: [...new Set([...stop, ...cut])], cut, k, cost: 1 + 1e-3 * far, own: c });
        if (!stop.length) break;
      }
      return out;
    });
  }
  /** 볼트로 이어진 덩이들 */
  private kin(c: number): number[] {
    const seen = new Set([c]);
    for (const y of seen) for (const j of this.jointsAt[y]!) for (const z of this.held[j]!) seen.add(z);
    return [...seen];
  }
  /** x가 없어지게 하는 걸음들: 더 많이 요구하면서 더 많이 치우지도 않는 것은 뺀다 */
  private options(x: number): Move[] {
    let l = this.known.get(x);
    if (l) return l;
    const near = this.isJoint(x) ? this.held[x - this.clusters.length]!.flatMap((c) => this.kin(c)) : this.kin(x);
    const all = [...this.knotted.filter((m) => m.items.includes(x)), ...(this.isJoint(x) ? this.release(x) : []), ...(x === this.goal ? this.lifts(x) : [...new Set(near)].flatMap((c) => (c === this.goal || !(c === x || this.twigs(c).some((t) => !t.bound && t.all.has(x))) ? [] : this.lifted(c).filter((m) => m.items.includes(x)))))];
    l = best(all);
    this.known.set(x, l);
    this.onProgress(this.known.size, this.known.size + 4);
    return l;
  }
  /** 서로 물려 함께 들어야 하는 것들의 걸음(하나씩으로는 길이 없을 때만 찾는다) */
  private knotted: Move[] = [];
  private readonly lifting = new Map<string, Move[]>();
  private lifted(c: number): Move[] {
    const key = `${c} ${this.wide}`;
    let l = this.lifting.get(key);
    if (!l) this.lifting.set(key, (l = best(this.lifts(c))));
    return l;
  }

  // ───────────────────────── 가장 적은 묶음 ─────────────────────────

  /** 처음 고를 것들(first가 있으면 고른 덩이는 이 가운데 하나로)에서 거꾸로 찾는다 */
  private fewest(first?: Move[], cap = Infinity): Move[] | null {
    let top: { cost: number; order: Move[] } | null = null;
    let looks = 0;
    const seek = (todo: readonly number[], got: ReadonlyMap<number, Move>, cuts: ReadonlySet<number>, cost: number): void => {
      if (++looks > LOOKS) return void (this.guess = true);
      const left = [...new Set(todo)].filter((x) => !got.has(x));
      const most = Math.min(top?.cost ?? Infinity, cap);
      const least = left.reduce((n, x) => n + Number(cuts.has(x)), 0);
      if (cost + least + Number(left.length > least) >= most - 1e-9) return;
      if (!left.length) {
        const order = this.play(new Set(got.values()));
        if (order) top = { cost, order };
        return;
      }
      let pick: { x: number; list: Move[] } | null = null;
      for (const x of left) {
        const list = first && x === this.goal ? first : this.options(x);
        if (!list.length) return;
        if (!pick || list.length < pick.list.length) pick = { x, list };
        if (list.length === 1) break;
      }
      for (const m of [...pick!.list].sort((a, b) => a.cost + fresh(a) - b.cost - fresh(b))) {
        const now = new Map(got);
        for (const y of m.items) if (!now.has(y)) now.set(y, m);
        if (circles(m, now)) continue;
        seek([...left, ...m.need], now, new Set([...cuts, ...m.cut]), cost + m.cost);
      }
      function fresh(m: Move): number {
        return m.need.reduce((n, y) => n + Number(!got.has(y)), 0);
      }
    };
    seek(this.goals, new Map(), new Set(this.goals.filter((x) => this.isJoint(x))), 0);
    this.looked = looks;
    return (top as { order: Move[] } | null)?.order ?? null;
  }
  /** 고른 걸음들을 앞뒤로 세우고 처음부터 그대로 해 본다. 안 되면 null */
  private play(picks: ReadonlySet<Move>): Move[] | null {
    const by = new Map<number, Move>();
    for (const m of picks) for (const x of m.items) if (!by.has(x) || m.own === x) by.set(x, m);
    const order: Move[] = [];
    const state = new Map<Move, 1 | 2>();
    const visit = (m: Move): boolean => {
      const s = state.get(m);
      if (s) return s === 2;
      state.set(m, 1);
      // 막는 부품을 먼저 치우고, 그 부품의 볼트는 그 바로 앞에 푼다
      const list = [...m.need].sort((a, b) => Number(this.isJoint(a)) - Number(this.isJoint(b)) || a - b);
      if (!list.every((x) => visit(by.get(x)!))) return false;
      state.set(m, 2);
      order.push(m);
      return true;
    };
    if (![...this.goals].sort((a, b) => Number(this.isJoint(b)) - Number(this.isJoint(a))).every((x) => visit(by.get(x)!))) return null;
    if (order.length !== picks.size) return null;
    // ── 처음부터 해 본다 ──
    const gone = new Set<number>();
    const loose = new Set<number>();
    for (const m of order) {
      if (!m.need.every((x) => gone.has(x)) || !m.cut.every((x) => loose.has(x))) return null;
      if (m.joint !== undefined) loose.add(m.own);
      else if (!m.lump) {
        const now = new Set([m.own]);
        const C = this.clusters.length;
        for (const y of now) if (y < C) for (const j of this.jointsAt[y]!) if (!gone.has(C + j)) {
          now.add(C + j);
          for (const z of this.held[j]!) if (!gone.has(z)) now.add(z);
        }
        if (now.size !== m.items.filter((x) => !gone.has(x)).length || ![...now].every((x) => m.items.includes(x))) return null;
      }
      for (const x of m.items) gone.add(x);
    }
    return order;
  }
  /** 고른 것이 그대로 있는 채로 치울 수 있는 것 모두 */
  private clearable(): Set<number> {
    const gone = new Set<number>();
    for (let more = true; more; ) {
      more = false;
      for (let x = 0; x < this.clusters.length + this.joints.length; x++) {
        if (gone.has(x) || x === this.goal || this.solid.has(x) || !this.atomsOf(x).length) continue;
        const m = this.options(x).find((q) => q.need.every((y) => gone.has(y)));
        if (!m) continue;
        for (const y of m.items) gone.add(y);
        more = true;
      }
    }
    return gone;
  }
  /** 하나씩은 나오지 못할 때: 덩이 g와 서로 문 것들을 함께 드는 걸음들. free는 g가 있는 채로 치울 수 있는 것 */
  private lumps(g: number, free: ReadonlySet<number>): Move[] {
    const C = this.clusters.length;
    const out: Move[] = [];
    for (const k of this.ways(g)) {
      const all = new Set([g]);
      let need: number[] = [];
      let cut: number[] = [];
      let fail = false;
      for (let more = true; more && !fail; ) {
        more = false;
        const joints = [...this.joints.keys()].filter((j) => this.atomsOf(C + j).length && this.held[j]!.some((c) => all.has(c)));
        cut = joints.filter((j) => !all.has(C + j)).map((j) => C + j);
        const stop = this.stops([...all].flatMap((x) => this.atomsOf(x)), k, g);
        if (!stop) {
          fail = true;
          break;
        }
        need = [...new Set([...stop, ...cut])];
        for (const x of need) {
          if (free.has(x)) continue;
          for (const y of this.isJoint(x) ? [x, ...this.held[x - C]!] : [x]) {
            if (this.solid.has(y)) fail = true;
            if (!all.has(y)) all.add(y), (more = true);
          }
        }
      }
      const clusters = [...all].filter((x) => x < C).length;
      if (!fail && clusters > 1 && (g === this.goal || !all.has(this.goal))) out.push({ items: [...all], need: need.filter((x) => !all.has(x)), cut: cut.filter((x) => !all.has(x)), k, cost: 1 + 0.01 * clusters + 1e-3 * this.far([...all].flatMap((x) => this.atomsOf(x)), k), own: g, lump: true });
    }
    return best(out);
  }

  // ───────────────────────── 답 ─────────────────────────

  run(): PullAnswer {
    const picked = new Set(this.ask.target);
    const bound = this.goal < 0 ? [] : this.clusters[this.goal]!.filter((a) => !picked.has(a));
    const blank = (): Omit<PullAnswer, 'ok'> => ({ steps: [], sure: true, fixed: this.fixed, loose: this.props().roots(this.props().look(new Set())), bound });
    if (!this.goals.length) return { ...blank(), ok: false };
    // 움직이지 않는 것에 묶였거나, 남는 것이 없다
    const nailed = bound.filter((a) => this.ask.fixed.includes(a));
    if (nailed.length || (bound.length && !this.fixed.length)) return { ...blank(), ok: false, stuck: { atoms: nailed.length ? nailed : bound, way: this.ask.up, joints: [] } };
    let order = this.fewest();
    let sure = !this.guess;
    const cost = (l: readonly Move[]): number => l.reduce((n, m) => n + m.cost, 0);
    if (this.goal >= 0 && (!order || order.length > this.goals.length)) {
      // 그 사이 45°로도 본다
      this.wide = true;
      this.guess = false;
      this.known = new Map();
      this.turns = new Map();
      const more = this.fewest(undefined, order ? cost(order) : Infinity);
      if (more) order = more;
      sure &&= !this.guess;
    }
    if (order) return this.tell(order, sure);
    if (this.goal < 0) {
      const x = this.goals[0]!;
      const l = this.stops(this.joints[x - this.clusters.length]!.out, this.b.code(this.joints[x - this.clusters.length]!.way), this.goal) ?? [...this.solid];
      return { ...blank(), ok: false, stuck: { atoms: l.filter((y) => y !== x).flatMap((y) => this.atomsOf(y)), way: this.joints[x - this.clusters.length]!.way, joints: [x - this.clusters.length] } };
    }
    // 하나씩으로는 길이 없다: 서로 물려 함께만 나오는 것들을 하나로 보고 다시
    let free = this.clearable();
    for (let n = 0; n < KNOTS; n++) {
      const had = new Set(this.knotted.flatMap((m) => m.items));
      const more = [...this.clusters.keys()].filter((c) => !free.has(c) && !had.has(c) && c !== this.goal && !this.solid.has(c)).flatMap((c) => this.lumps(c, free));
      if (!more.length) break;
      this.knotted.push(...best(more));
      this.known = new Map();
      this.guess = false;
      const some = this.fewest();
      if (some) return this.tell(some, !this.guess);
      free = this.clearable();
    }
    const lumps = this.lumps(this.goal, free);
    if (lumps.length) {
      this.guess = false;
      const first = this.fewest(lumps);
      if (first) {
        const got = this.tell(first, false);
        const own = new Set(first[first.length - 1]!.items.flatMap((x) => this.atomsOf(x)));
        const inner = this.b.solve({ ...this.ask, fixed: [], gone: [...this.itemOf.keys()].filter((a) => !own.has(a)) });
        const before = [...this.itemOf.keys()].filter((a) => !own.has(a));
        return { ...got, ok: inner.ok, steps: [...got.steps, ...inner.steps.map((s) => ({ ...s, falls: [], bench: true as const, gone: [...new Set([...before, ...s.gone])] }))], ...(inner.stuck ? { stuck: inner.stuck } : {}) };
      }
    }
    // 치울 수 있는 것을 다 치우고도 막는 것이 가장 적은 쪽
    const left = this.ways(this.goal).map((k) => {
      const by = new Set<number>();
      for (const u of this.clusters[this.goal]!) for (let v = 0; v < this.itemOf.length; v++) {
        const y = this.itemOf[v]!;
        if (this.live[v] && y !== this.goal && !free.has(y) && !by.has(v) && this.clash(u, v, k)) by.add(v);
      }
      return { k, by: [...by] };
    });
    const C = this.clusters.length;
    const bolts = this.jointsAt[this.goal]!.filter((j) => !free.has(C + j) && this.atomsOf(C + j).length);
    // 볼트가 물러날 데가 없으면 그 앞을 막는 것이 까닭이다
    if (bolts.length) {
      const by = new Set<number>();
      for (const j of bolts) for (const u of this.joints[j]!.out) for (let v = 0; v < this.itemOf.length; v++) {
        const y = this.itemOf[v]!;
        if (this.live[v] && y !== C + j && !free.has(y) && this.clash(u, v, this.b.code(this.joints[j]!.way))) by.add(v);
      }
      return { ...blank(), ok: false, sure: false, stuck: { atoms: [...by], way: this.joints[bolts[0]!]!.way, joints: bolts } };
    }
    const top = left.reduce((m, x) => (x.by.length < m.by.length ? x : m));
    return { ...blank(), ok: false, sure: false, stuck: { atoms: top.by, way: this.b.way(top.k), joints: [] } };
  }
  private prop: Props | null = null;
  private props(): Props {
    return (this.prop ??= new Props(this.b, this.ask, this.clusters, this.held, this.joints, this.solid, this.live));
  }
  private tell(order: readonly Move[], sure: boolean): PullAnswer {
    const { b } = this;
    const steps: PullStep[] = [];
    const gone = new Set<number>();
    const prop = this.props();
    const start = prop.look(gone);
    const worst = new Map(start);
    for (const m of order) {
      const j = m.joint === undefined ? undefined : this.joints[m.joint]!;
      const items = m.items.filter((x) => !gone.has(x));
      const all = items.flatMap((x) => this.atomsOf(x));
      const atoms = j ? (j.out.length ? j.out : j.off) : all;
      const k = j && !j.out.length ? m.k ^ 1 : m.k;
      const before = [...gone].flatMap((x) => this.atomsOf(x));
      const away = new Set([...before, ...all]);
      const go = b.see.clears(atoms, [...this.itemOf.keys()].filter((v) => this.live[v] && !away.has(v)), k >> 1, !!(k & 1));
      for (const x of items) gone.add(x);
      const now = prop.look(gone);
      const falls: PullStep['falls'] = [];
      for (const [c, how] of now) {
        const had = worst.get(c);
        if (gone.has(c) || (had && RANK[had] >= RANK[how])) continue;
        worst.set(c, how);
        falls.push({ atoms: this.clusters[c]!, how });
      }
      const own = new Set(this.isJoint(m.own) ? [] : this.clusters[m.own]!);
      steps.push({ kind: j ? 'bolt' : m.lump ? 'lump' : 'part', atoms, ride: j ? [] : all.filter((a) => !own.has(a)), ...(m.joint === undefined ? {} : { joint: m.joint }), way: b.way(k), go: go > 0 ? go + this.ask.room : 0, spring: atoms.filter((a) => this.spring.has(`${a},${k}`)), falls, gone: before });
    }
    const picked = new Set(this.ask.target);
    return { ok: true, steps, sure, fixed: this.fixed, bound: this.goal < 0 ? [] : this.clusters[this.goal]!.filter((a) => !picked.has(a)), loose: prop.roots(start) };
  }
  /** 들여다본 갈래의 수(시험이 센다) */
  get looks(): number {
    return this.looked;
  }
}
const RANK: Record<FallHow, number> = { slip: 1, tip: 2, drop: 3 };
/** 치우는 것이 적지 않으면서 요구가 많지 않은 것이 있으면 뺀다 */
function best(list: Move[]): Move[] {
  const out: Move[] = [];
  const sets = new Map(list.map((m) => [m, { need: new Set(m.need), items: new Set(m.items) }]));
  const beats = (a: Move, b: Move): boolean => a.cost <= b.cost + 0.5 && a.need.length <= b.need.length && b.items.every((x) => sets.get(a)!.items.has(x)) && a.need.every((x) => sets.get(b)!.need.has(x));
  for (const m of [...list].sort((a, b) => a.cost - b.cost || a.k - b.k)) if (!out.some((q) => beats(q, m))) out.push(m);
  return out;
}
/** 새로 고른 걸음이 제 앞에 저를 요구하는지 */
function circles(m: Move, got: ReadonlyMap<number, Move>): boolean {
  const seen = new Set<Move>();
  const todo = [...m.need];
  for (let x = todo.pop(); x !== undefined; x = todo.pop()) {
    const q = got.get(x);
    if (q === m) return true;
    if (!q || seen.has(q)) continue;
    seen.add(q);
    todo.push(...q.need);
  }
  return false;
}

// ───────────────────────── 받침 ─────────────────────────

/** 남은 것들이 잡혀 있는지: 움직이지 않는 것에서 볼트 · 끼움 · 얹힌 자리를 따라 간다 */
class Props {
  /** 부품마다 놓으면 곧 닿는 것들과 그 자리 */
  private readonly rest: { v: number; at: [number, number][] }[][];
  private readonly spot: Float64Array;
  private readonly weigh: number[];
  private readonly fits: { a: number; b: number; stand: boolean }[];
  constructor(b: Bench, ask: PullAsk, private readonly clusters: readonly number[][], private readonly held: readonly number[][], private readonly joints: readonly PullJoint[], private readonly solid: ReadonlySet<number>, live: readonly boolean[]) {
    const n = live.length;
    const down = b.code(ask.up.map((v) => 0 - v) as V3);
    const [w, back] = [down >> 1, !!(down & 1)];
    const [X, Y] = b.see.frames[w]!;
    this.rest = Array.from({ length: n }, (_, u) => (live[u] ? Array.from({ length: n }, (_, v) => v).flatMap((v) => {
      if (v === u || !live[v]) return [];
      const r = b.see.rests(u, v, w, back, ask.near);
      return r && r.gap <= ask.fall ? [{ v, at: r.at }] : [];
    }) : []));
    this.spot = new Float64Array(2 * n);
    const known = ask.kg.every((v, a) => v !== null || !live[a]);
    this.weigh = Array.from({ length: n }, (_, a) => {
      if (!live[a]) return 0;
      const m = b.middle(a);
      [this.spot[2 * a], this.spot[2 * a + 1]] = [dot(m.at, X), dot(m.at, Y)];
      return known ? ask.kg[a]! : m.size;
    });
    this.fits = ask.fits.flatMap((f) => (live[f.a] && live[f.b] ? [{ a: f.a, b: f.b, stand: Math.abs(dot(f.dir, ask.up)) > 0.9 }] : []));
  }
  /**
   * 처음부터 잡혀 있지 않은 것들을 뿌리마다 모은다(617차): 나머지가 모두 잡혀 있다고 쳐도 서지 못하는 것이 뿌리이고, 그 뿌리를 잡으면 서는 것이 딸린 것이다. 서로 기대어 뿌리가 없으면 무거운 것부터.
   * 끼움뿐이라 미끄러질 수 있는 것(slip)은 처음부터 그렇게 끼워 둔 것이라 말하지 않는다. 일의 양: 잡히지 않은 덩이마다 받침 보기 한 번
   */
  roots(start: ReadonlyMap<number, FallHow>): Loose[] {
    // 움직이지 않는 것이 없으면(모두 한 덩이로 묶임) 잡혀 있는지도 말할 수 없다
    if (!this.solid.size) return [];
    const bad = new Set([...start].flatMap(([c, how]) => (how === 'slip' ? [] : [c])));
    const none = new Set<number>();
    const kg = (c: number): number => this.clusters[c]!.reduce((n, a) => n + this.weigh[a]!, 0);
    const known = new Set<number>();
    const out: Loose[] = [];
    const put = (c: number, how: FallHow): void => {
      const was = this.look(none, known);
      const own = this.mates(c).filter((x) => bad.has(x));
      own.forEach((x) => known.add(x));
      const now = this.look(none, known);
      const riders = [...bad].filter((x) => !known.has(x) && was.has(x) && !now.has(x));
      riders.forEach((x) => known.add(x));
      out.push({ atoms: own.flatMap((x) => this.clusters[x]!), how, riders: riders.flatMap((x) => this.clusters[x]!) });
    };
    const order = [...bad].sort((p, q) => kg(q) - kg(p));
    const alone = order.flatMap((c) => { const mine = new Set(this.mates(c)); const how = this.look(none, new Set(order.filter((x) => !mine.has(x)))).get(c); return how ? [{ c, how }] : []; });
    for (const { c, how } of alone) if (!known.has(c)) put(c, how);
    for (const c of order) if (!known.has(c)) put(c, start.get(c)!);
    return out;
  }
  /** 볼트로 한데 묶인 덩이들 */
  private mates(c: number): number[] {
    const seen = new Set([c]);
    for (const x of seen) for (const l of this.held) if (l.includes(x)) for (const y of l) seen.add(y);
    return [...seen];
  }
  /** 잡혀 있지 않은 덩이 → 까닭. sure는 잡혀 있다고 칠 덩이들 */
  look(gone: ReadonlySet<number>, sure?: ReadonlySet<number>): Map<number, FallHow> {
    const C = this.clusters.length;
    const up = this.clusters.map((_, c) => c);
    const find = (i: number): number => {
      while (up[i] !== i) i = up[i] = up[up[i]!]!;
      return i;
    };
    const own = (j: number): number[] => { const x = this.joints[j]!; return [...x.out, ...x.off, ...x.loose]; };
    this.held.forEach((l, j) => !gone.has(C + j) && l.forEach((c) => !gone.has(c) && !gone.has(l[0]!) && (up[find(c)] = find(l[0]!))));
    /** 덩이들을 볼트로 이은 무리와 거기 든 부품들 */
    const groups = new Map<number, { list: number[]; atoms: number[] }>();
    this.clusters.forEach((l, c) => {
      if (gone.has(c)) return;
      const g = groups.get(find(c)) ?? groups.set(find(c), { list: [], atoms: [] }).get(find(c))!;
      g.list.push(c);
      g.atoms.push(...l);
    });
    this.held.forEach((l, j) => { const c = l.find((y) => !gone.has(y)); if (!gone.has(C + j) && c !== undefined) groups.get(find(c))!.atoms.push(...own(j)); });
    const of = new Map<number, number>();
    groups.forEach((g, r) => g.atoms.forEach((a) => of.set(a, r)));
    const ok = new Map<number, FallHow | 'ok'>();
    groups.forEach((g, r) => g.list.some((c) => this.solid.has(c) || sure?.has(c)) && ok.set(r, 'ok'));
    for (let more = true; more; ) {
      more = false;
      groups.forEach((g, r) => {
        if (ok.has(r)) return;
        const mates = this.fits.filter((f) => (of.get(f.a) === r) !== (of.get(f.b) === r) && ok.has(of.get(of.get(f.a) === r ? f.b : f.a) ?? -1));
        const points = g.atoms.flatMap((a) => this.rest[a]!.flatMap(({ v, at }) => (of.get(v) !== r && ok.has(of.get(v) ?? -1) ? at : [])));
        const all = g.atoms.reduce((n, a) => n + this.weigh[a]!, 0) || 1;
        const heart = [0, 1].map((k) => g.atoms.reduce((n, a) => n + this.weigh[a]! * this.spot[2 * a + k]!, 0) / all) as [number, number];
        const state = mates.some((f) => !f.stand) || (points.length && around(points, heart)) ? 'ok' : mates.length ? 'slip' : null;
        if (!state) return;
        ok.set(r, state);
        more = true;
      });
    }
    const out = new Map<number, FallHow>();
    groups.forEach((g, r) => {
      const s = ok.get(r);
      if (s === 'ok') return;
      const how: FallHow = s ?? (g.atoms.some((a) => this.rest[a]!.some(({ v }) => ok.has(of.get(v) ?? -1))) ? 'tip' : 'drop');
      for (const c of g.list) out.set(c, how);
    });
    return out;
  }
}
/** 점들을 두른 볼록한 데에 p가 드는지(가장자리는 든 것이 아니다) */
export function around(list: readonly (readonly [number, number])[], p: readonly [number, number]): boolean {
  // 점들이 p를 둘러싸면 p에서 본 방향들 사이의 가장 넓은 빈 각이 반 바퀴보다 좁다
  const size = list.reduce((m, q) => Math.max(m, Math.hypot(q[0] - p[0], q[1] - p[1])), 0);
  const turns = Float64Array.from(list.flatMap((q) => { const d = [q[0] - p[0], q[1] - p[1]] as const; return Math.hypot(...d) > 1e-6 * size ? [Math.atan2(d[1], d[0])] : []; })).sort((a, b) => a - b);
  if (turns.length < 3) return false;
  let gap = turns[0]! + 2 * Math.PI - turns[turns.length - 1]!;
  for (let i = 1; i < turns.length; i++) gap = Math.max(gap, turns[i]! - turns[i - 1]!);
  return gap < Math.PI - 1e-4;
}
