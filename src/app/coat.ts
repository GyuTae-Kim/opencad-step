/**
 * 칠할 넓이와 가릴 데의 셈(615차 — 순수, DOM 없음. 워커 coat.worker.ts가 화면 밖에서 돌린다): 부품의 면마다 넓이와, 다른 부품이 닿은 만큼, 조립한 뒤에 바깥과 이어지지 않는 만큼을 낸다.
 * 무엇을 가릴지는 정하지 않는다: 나사 구멍 · 끼움 · 닿는 면을 고르고 더하는 것은 coatask.ts다.
 *
 * - 닿은 데: 마주 보는 두 평면은 두 테두리를 겹쳐서, 한 축에 놓인 안팎의 두 원기둥(축과 구멍 · 관 자리)과 두 원뿔은 벽을 펴서 겹친 만큼만 센다(carve.ts — 칸으로 어림하지 않는다). 원의 변은 식의 원으로 되돌린다.
 *   파고든 데는 상대를 그 평면으로 자른 만큼이고, 다른 꼴의 면(구 · 원환 · 자유 곡면)은 자리마다 보아 어림한다
 * - 면의 넓이는 면 표의 값이고(부품의 겉넓이와 같은 값), 나눈 넓이는 그 몫이다: 칠할 넓이 · 가릴 넓이 · 들어가지 않는 넓이를 더하면 늘 겉넓이다
 * - 들어가지 않는 데: 면마다 바깥으로 넣은 틈만큼 나간 자리에서 빛을 쏘아, 바깥으로 나가거나 나갈 수 있는 자리와 이어지는지 본다. 틈보다 좁은 데로는 지나가지 못한다. 스프레이가 닿는지, 전류가 가는지는 보지 않는다
 * 일의 양: 면마다 상자가 만나는 면의 수 × 테두리 점의 수, 면마다 광선 수십 개
 */
import { type Bvh, buildBvh, raycastTriangles } from 'opencad-viewer3d/bvh';
import { shapeKind } from '../facekind';
import { type Carved, carve, type Cell, FLAT, type Hem, type Sheet } from './carve';
import { across, along, cross, dot, type FitSeat, len, placing, sub, unit, type V3 } from './fits';
import type { HoleShape } from './holes';

export interface CoatShape extends HoleShape {
  /** 면마다의 넓이(면 표 — 장면 단위²) */
  areas?: ArrayLike<number>;
}
export interface CoatAsk {
  shapes: CoatShape[];
  seats: FitSeat[];
  /** 장면 단위 하나가 몇 mm인지 */
  mm: number;
  /** 닿았다고 볼 틈(mm) */
  gap: number;
}
/** 닿은 데 하나(이어진 조각마다). flat 마주 보는 평면, round 한 축의 원기둥, cone 한 축의 원뿔, sunk 다른 부품 속으로 파고든 데, near 다른 꼴의 면이 마주 닿음(어림) */
export type CoverKind = 'flat' | 'round' | 'cone' | 'sunk' | 'near';
export interface Cover {
  other: number;
  kind: CoverKind;
  /** mm² · 둘레 mm */
  area: number;
  edge: number;
  /** 가운데쯤의 점(mm — 파일의 좌표)과 면의 바깥쪽 */
  at: V3;
  out: V3;
  rough?: true;
}
export interface CoatFace {
  /** 한 평면이나 한 벽에서 이어진 면들(하나를 여럿으로 나눠 적은 것도 한 면으로 본다) */
  fs: number[];
  area: number;
  covers: Cover[];
  /** 조립한 뒤에 바깥과 이어지지 않는 넓이(닿은 데는 빼고) */
  shut: number;
  /** 나뉜 면의 삼각형(mm — 자리마다 아홉 수)과 그 상태: 0 남은 데, 1 이어지지 않는 데, 2 + i는 covers의 i째. 통째로 하나면 없다 */
  cut?: { at: Float32Array; state: Uint16Array };
}
export interface CoatBody {
  faces: CoatFace[];
  /** 겉이 닫혀 막힌 속의 면(부품 혼자서도 칠이 닿지 않는다) */
  hollow: number[];
}
export interface CoatResult {
  bodies: CoatBody[];
  /** 바깥과 이어지지 않는 빈 데의 수(닿은 데는 빼고) */
  rooms: number;
}

const TURN = 2 * Math.PI;
/** 마주 본다고 볼 각과, 원호 한 토막을 나누는 각 */
const LEAN = 1e-3;
const FAN = (2.5 * Math.PI) / 180;
/** 삼각형으로 나눈 호 한 토막의 가장 큰 각 */
const FACET = Math.PI / 9;
/** 끼운 구멍이 축보다 가늘어도(골지름으로 그린 나사 구멍) 한 짝으로 볼 몫 */
const BITE = 0.25;

type P2 = [number, number];
interface Local {
  s: CoatShape;
  /** 자리가 같은 꼭짓점은 같은 번호 */
  id: Int32Array;
  kinds: string[];
  /** 두 꼭짓점 → 원호의 모서리 번호 */
  arcs: Map<string, number>;
  groups: number[][];
  hollow: Uint8Array;
}
/** 놓인 면 하나(mm) */
interface Face {
  seat: number;
  fs: number[];
  kind: 'plane' | 'cylinder' | 'cone' | 'other';
  area: number;
  lo: V3;
  hi: V3;
  /** 평면: 법선과 점. 원기둥 · 원뿔: 축의 점과 방향 */
  o: V3;
  a: V3;
  /** 원기둥의 반지름, 원뿔은 o에서의 반지름과 a 쪽으로 커지는 기울기 */
  r: number;
  slope: number;
  /** 바깥으로 볼록한지(축 · 머리)와 오목한지(구멍) */
  bulge: boolean;
}
/** 나눈 면: 편 좌표와 되돌리기 */
interface Opened {
  c: Carved;
  covers: Cover[];
  flat: (p: V3) => P2;
  solid: (u: number, v: number) => V3;
  out: (u: number, v: number) => V3;
  shut: Uint8Array;
  /** 덮은 데로 치지 않은 실오라기 조각들 */
  hair: ReadonlySet<number>;
}

function readLocal(s: CoatShape): Local {
  const { positions: P, indices: I, triStart, edges: E, segStart } = s;
  const nv = P.length / 3;
  const id = new Int32Array(nv);
  const seen = new Map<string, number>();
  for (let i = 0; i < nv; i++) {
    const key = `${P[i * 3]! + 0},${P[i * 3 + 1]! + 0},${P[i * 3 + 2]! + 0}`;
    const had = seen.get(key);
    if (had === undefined) seen.set(key, i);
    id[i] = had ?? i;
  }
  const arcs = new Map<string, number>();
  for (let e = 0; e + 1 < segStart.length; e++) {
    if (s.edgeNames[s.edgeKinds[e]!] !== 'circle') continue;
    for (let k = segStart[e]!; k < segStart[e + 1]!; k++) {
      const [a, b] = [0, 3].map((c) => seen.get(`${E[k * 6 + c]! + 0},${E[k * 6 + c + 1]! + 0},${E[k * 6 + c + 2]! + 0}`));
      if (a !== undefined && b !== undefined) arcs.set(a < b ? `${a} ${b}` : `${b} ${a}`, e);
    }
  }
  const nf = s.kinds.length;
  // 껍질마다의 부피: 안으로 닫힌 껍질(막힌 속)은 음수다
  const up = Int32Array.from(id);
  const find = (i: number): number => {
    while (up[i] !== i) i = up[i] = up[up[i]!]!;
    return i;
  };
  const vert = (t: number): number => id[I ? I[t]! : t]!;
  const n3 = triStart[nf]! * 3;
  for (let t = 0; t < n3; t += 3) for (const k of [1, 2]) up[find(vert(t + k))] = find(vert(t));
  const o = [P[0]!, P[1]!, P[2]!];
  const volume = new Map<number, number>();
  for (let t = 0; t < n3; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => sub([P[vert(t + k) * 3]!, P[vert(t + k) * 3 + 1]!, P[vert(t + k) * 3 + 2]!], o)) as [V3, V3, V3];
    const r = find(vert(t));
    volume.set(r, (volume.get(r) ?? 0) + dot(a, cross(b, c)));
  }
  const whole = [...volume.values()].reduce((n, v) => n + v, 0);
  const hollow = Uint8Array.from({ length: nf }, (_, f) => (triStart[f + 1]! > triStart[f]! && volume.get(find(vert(triStart[f]! * 3)))! * whole < 0 ? 1 : 0));
  const kinds = Array.from({ length: nf }, (_, f) => shapeKind(s, f, s.faceNames));
  return { s, id, kinds, arcs, groups: groupsOf(s, id, kinds), hollow };
}
/** 변을 나눠 가지며 같은 평면 · 같은 원기둥 · 같은 원뿔에 놓인 면끼리 묶는다 */
function groupsOf(s: CoatShape, id: Int32Array, kinds: readonly string[]): number[][] {
  const { positions: P, indices: I, triStart, params } = s;
  const up = kinds.map((_, f) => f);
  const find = (i: number): number => {
    while (up[i] !== i) i = up[i] = up[up[i]!]!;
    return i;
  };
  let most = 0;
  for (let i = 0; i < P.length; i++) most = Math.max(most, Math.abs(P[i]!));
  const near = 1e-6 * most + 1e-9;
  const v3 = (f: number, k: number): V3 => [params[f * 8 + k]!, params[f * 8 + k + 1]!, params[f * 8 + k + 2]!];
  const same = (f: number, g: number): boolean => {
    if (kinds[f] !== kinds[g] || !['plane', 'cylinder', 'cone'].includes(kinds[f]!)) return false;
    const [a, b] = [unit(v3(f, 2)), unit(v3(g, 2))];
    if (len(cross(a, b)) > 1e-6) return false;
    const w = sub(v3(g, 5), v3(f, 5));
    if (kinds[f] === 'plane') return Math.abs(dot(w, a)) < near;
    if (len(across(w, a)) > near) return false;
    // 원뿔은 두 식의 기준점이 다를 수 있다: 기준점까지 같은 것만
    return Math.abs(params[f * 8]! - params[g * 8]!) < near && (kinds[f] === 'cylinder' || (len(w) < near && Math.abs(params[f * 8 + 1]! - params[g * 8 + 1]!) < 1e-9 && dot(a, b) > 0));
  };
  const nv = id.length;
  const seen = new Map<number, number>();
  for (let f = 0; f < kinds.length; f++)
    for (let t = triStart[f]! * 3; t < triStart[f + 1]! * 3; t++) {
      const [a, b] = [t, t % 3 === 2 ? t - 2 : t + 1].map((i) => id[I ? I[i]! : i]!) as [number, number];
      const key = a < b ? a * nv + b : b * nv + a;
      const g = seen.get(key);
      if (g === undefined) seen.set(key, f);
      else if (g !== f && find(g) !== find(f) && same(g, f)) up[find(f)] = find(g);
    }
  const out = new Map<number, number[]>();
  kinds.forEach((_, f) => {
    if (triStart[f + 1]! > triStart[f]!) out.set(find(f), [...(out.get(find(f)) ?? []), f]);
  });
  return [...out.values()];
}
/** 묶음의 테두리: 그 삼각형들이 한 번만 쓴 변(꼭짓점의 번호 둘) */
function hemsOf(x: Local, fs: readonly number[]): [number, number][] {
  const { indices: I, triStart } = x.s;
  const seen = new Map<number, [number, number] | null>();
  const nv = x.id.length;
  for (const f of fs)
    for (let t = triStart[f]! * 3; t < triStart[f + 1]! * 3; t++) {
      const [a, b] = [t, t % 3 === 2 ? t - 2 : t + 1].map((i) => x.id[I ? I[i]! : i]!) as [number, number];
      if (a === b) continue;
      const key = a < b ? a * nv + b : b * nv + a;
      seen.set(key, seen.has(key) ? null : [a, b]);
    }
  return [...seen.values()].filter((v): v is [number, number] => !!v);
}

/** 테두리의 고리 하나와 그 상자 */
interface Loop {
  line: [V3, V3][];
  lo: V3;
  hi: V3;
}
interface Loops {
  list: Loop[];
  tree: Crates;
}
/** 테두리의 변들을 닫힌 고리로 잇는다. shut이 아니면 끝내 닫히지 않은 줄이다(찢어진 그물) */
function loopsOf(hems: readonly [number, number][]): { hems: [number, number][]; shut: boolean }[] {
  const at = new Map<number, number[]>();
  hems.forEach((h, i) => h.forEach((v) => {
    const l = at.get(v);
    if (l) l.push(i);
    else at.set(v, [i]);
  }));
  const used = new Uint8Array(hems.length);
  const out: { hems: [number, number][]; shut: boolean }[] = [];
  hems.forEach(([from, to], i) => {
    if (used[i]) return;
    used[i] = 1;
    const line: [number, number][] = [[from, to]];
    let v = to;
    while (v !== from) {
      const l = at.get(v)!;
      while (l.length && used[l[l.length - 1]!]) l.pop();
      const k = l.pop();
      if (k === undefined) break;
      used[k] = 1;
      const [a, b] = hems[k]!;
      const next = a === v ? b : a;
      line.push([v, next]);
      v = next;
    }
    out.push({ hems: line, shut: v === from });
  });
  return out;
}

/** 상자들의 나무: 상자 하나와 겹치는 것들 */
class Crates {
  private readonly order: number[];
  private readonly nodes: { lo: V3; hi: V3; from: number; to: number; kids?: [number, number] }[] = [];
  constructor(private readonly list: readonly { lo: V3; hi: V3 }[]) {
    this.order = list.map((_, i) => i);
    if (list.length) this.build(0, list.length);
  }
  private build(from: number, to: number): number {
    const lo: V3 = [Infinity, Infinity, Infinity];
    const hi: V3 = [-Infinity, -Infinity, -Infinity];
    for (let i = from; i < to; i++) {
      const b = this.list[this.order[i]!]!;
      for (let k = 0; k < 3; k++) [lo[k], hi[k]] = [Math.min(lo[k]!, b.lo[k]!), Math.max(hi[k]!, b.hi[k]!)];
    }
    const me = this.nodes.push({ lo, hi, from, to }) - 1;
    if (to - from <= 6) return me;
    const k = [0, 1, 2].reduce((m, c) => (hi[c]! - lo[c]! > hi[m]! - lo[m]! ? c : m), 0);
    const part = this.order.slice(from, to).sort((p, q) => this.list[p]!.lo[k]! + this.list[p]!.hi[k]! - this.list[q]!.lo[k]! - this.list[q]!.hi[k]!);
    part.forEach((v, i) => (this.order[from + i] = v));
    const mid = (from + to) >> 1;
    this.nodes[me]!.kids = [this.build(from, mid), this.build(mid, to)];
    return me;
  }
  near(lo: V3, hi: V3, pad: number): number[] {
    const out: number[] = [];
    const apart = (b: { lo: V3; hi: V3 }): boolean => [0, 1, 2].some((k) => b.lo[k]! > hi[k]! + pad || b.hi[k]! < lo[k]! - pad);
    const todo = this.nodes.length ? [0] : [];
    for (let n = todo.pop(); n !== undefined; n = todo.pop()) {
      const x = this.nodes[n]!;
      if (apart(x)) continue;
      if (x.kids) todo.push(...x.kids);
      else for (let i = x.from; i < x.to; i++) if (!apart(this.list[this.order[i]!]!)) out.push(this.order[i]!);
    }
    return out;
  }
}

export function findCoat(ask: CoatAsk, onProgress: (done: number, total: number) => void = () => {}): CoatResult {
  const { shapes, seats, mm, gap } = ask;
  const local = shapes.map(readLocal);
  // ── 놓기: 모두 mm, 가운데를 0으로(먼 자리에서 float32가 틈보다 거칠어지지 않게) ──
  const spots = seats.map((s) => {
    const p = placing(s);
    const [x, y, z] = [p.way([1, 0, 0]), p.way([0, 1, 0]), p.way([0, 0, 1])];
    return { ...p, flip: dot(cross(x, y), z) < 0 ? -1 : 1, by: len(x) * mm };
  });
  const [lo, hi]: [V3, V3] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  const world = seats.map((s, i) => {
    const P = shapes[s.shape]!.positions;
    const out = new Float64Array(P.length);
    for (let v = 0; v < P.length; v += 3) {
      const q = spots[i]!.point([P[v]!, P[v + 1]!, P[v + 2]!]);
      for (let k = 0; k < 3; k++) {
        out[v + k] = q[k]! * mm;
        if (out[v + k]! < lo[k]!) lo[k] = out[v + k]!;
        if (out[v + k]! > hi[k]!) hi[k] = out[v + k]!;
      }
    }
    return out;
  });
  const heart = lo.map((v, k) => (v + hi[k]!) / 2) as V3;
  for (const W of world) for (let i = 0; i < W.length; i++) W[i]! -= heart[i % 3]!;
  const vertex = (seat: number, v: number): V3 => [world[seat]![v * 3]!, world[seat]![v * 3 + 1]!, world[seat]![v * 3 + 2]!];
  const put = (seat: number, p: V3): V3 => spots[seat]!.point(p).map((v, k) => v * mm - heart[k]!) as V3;
  const way = (seat: number, v: V3): V3 => unit(spots[seat]!.way(v));

  // ── 면들 ──
  const faces: Face[] = [];
  const firstOf: number[] = [];
  seats.forEach(({ shape }, seat) => {
    firstOf.push(faces.length);
    const { s, id, kinds, groups } = local[shape]!;
    const { indices: I, triStart, params } = s;
    for (const fs of groups) {
      const f = fs[0]!;
      const name = kinds[f]!;
      const [low, high]: [V3, V3] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
      let turned: V3 = [0, 0, 0];
      let area = 0;
      let bulge = 0;
      const kind = name === 'plane' || name === 'cylinder' || name === 'cone' ? name : 'other';
      const round = kind === 'cylinder' || kind === 'cone';
      const [ax, on] = [[2, 3, 4], [5, 6, 7]].map((l) => l.map((k) => params[f * 8 + k]!)) as [V3, V3];
      const a = round ? way(seat, ax) : ([0, 0, 1] as V3);
      const o = round ? put(seat, on) : ([0, 0, 0] as V3);
      for (const g of fs) {
        let measured = 0;
        for (let t = triStart[g]! * 3; t < triStart[g + 1]! * 3; t += 3) {
          const q = [0, 1, 2].map((k) => vertex(seat, id[I ? I[t + k]! : t + k]!)) as [V3, V3, V3];
          for (const p of q) for (let k = 0; k < 3; k++) [low[k], high[k]] = [Math.min(low[k]!, p[k]!), Math.max(high[k]!, p[k]!)];
          const n = cross(sub(q[1], q[0]), sub(q[2], q[0]));
          turned = along(turned, n, 1);
          measured += len(n) / 2;
          if (round) bulge += dot(n, across(sub(q[0], o), a)) * spots[seat]!.flip;
        }
        const own = s.areas?.[g];
        area += own !== undefined && Number.isFinite(own) && own > 0 ? own * spots[seat]!.by ** 2 : measured;
      }
      const n = unit(turned.map((v) => v * spots[seat]!.flip) as V3);
      const p0 = vertex(seat, id[I ? I[triStart[f]! * 3]! : triStart[f]! * 3]!);
      const x: Face = { seat, fs, kind, area, lo: low, hi: high, o: round ? o : p0, a: round ? a : n, r: round ? params[f * 8]! * spots[seat]!.by : 0, slope: 0, bulge: bulge > 0 };
      if (kind === 'cone') Object.assign(x, coned(x, seat, id, I, triStart, vertex));
      faces.push(x);
    }
  });
  const tree = new Crates(faces);
  const size = Math.max(1, len(sub(hi, lo)));

  /** 면의 테두리(mm)를 고리마다. 평면이면 원호를 잘게 나눠 넓이가 식의 원과 같게 한다 */
  const rims = new Map<Face, Loops>();
  const rim = (x: Face): Loops => {
    const had = rims.get(x);
    if (had) return had;
    const own = local[seats[x.seat]!.shape]!;
    const { s, arcs } = own;
    const list = loopsOf(hemsOf(own, x.fs)).map(({ hems, shut }): Loop => {
      let turned = 0;
      const [lo, hi]: [V3, V3] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
      const line = hems.flatMap(([a, b]): [V3, V3][] => {
        const [p, q] = [vertex(x.seat, a), vertex(x.seat, b)];
        const e = x.kind === 'plane' ? arcs.get(a < b ? `${a} ${b}` : `${b} ${a}`) : undefined;
        if (x.kind !== 'plane') {
          const [u, w] = [across(sub(p, x.o), x.a), across(sub(q, x.o), x.a)];
          turned += Math.atan2(dot(cross(u, w), x.a), dot(u, w));
        }
        if (e === undefined) return [[p, q]];
        const c = put(x.seat, [5, 6, 7].map((k) => s.edgeParams[e * 8 + k]!) as V3);
        return fan(p, q, c, s.edgeParams[e * 8]! * spots[x.seat]!.by, x.a);
      });
      for (const [p] of line) for (let k = 0; k < 3; k++) [lo[k], hi[k]] = [Math.min(lo[k]!, p[k]!), Math.max(hi[k]!, p[k]!)];
      // 닫히지 않았거나 축을 한 바퀴 두른 고리는 멀리 있어도 안팎을 가른다
      return shut && Math.abs(turned) < Math.PI ? { line, lo, hi } : { line, lo: [-Infinity, -Infinity, -Infinity], hi: [Infinity, Infinity, Infinity] };
    });
    const out = { list, tree: new Crates(list) };
    rims.set(x, out);
    return out;
  };
  /** 면 x에 닿을 수 있는 고리들만: 떨어진 고리는 안팎을 바꾸지 않는다(구멍 수백 개의 판에 놓인 작은 블록) */
  const near = (y: Face, x: Face): [V3, V3][] => {
    const { list, tree: own } = rim(y);
    return own.near(x.lo, x.hi, gap).flatMap((i) => list[i]!.line);
  };

  // ── 닿은 데 ──
  const opened = new Map<number, Opened>();
  const pierced = buried(faces, firstOf, seats, local, vertex, gap);
  faces.forEach((x, no) => {
    if (no % 200 === 0) onProgress(no, faces.length * 2);
    if (!(x.area > 0) || x.kind === 'other') return;
    const round = x.kind !== 'plane';
    const others = tree.near(x.lo, x.hi, gap).flatMap((i): { y: Face; kind: CoverKind }[] => {
      const y = faces[i]!;
      if (y.seat === x.seat || y.kind !== x.kind) return [];
      return round ? (coaxial(x, y, gap) ? [{ y, kind: x.kind === 'cone' ? 'cone' : 'round' }] : []) : facing(x, y, gap) ? [{ y, kind: 'flat' }] : [];
    });
    const deep = round ? [] : [...(pierced.get(no) ?? [])];
    if (!others.length && !deep.length) return;
    // 편 좌표
    const own = rim(x).list.flatMap((l) => l.line);
    const long = own.reduce<[V3, V3] | null>((m, e) => (m && len(sub(m[1], m[0])) >= len(sub(e[1], e[0])) ? m : e), null);
    if (!long) return;
    const X = round ? unit(cross(x.a, Math.abs(x.a[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0])) : unit(across(sub(long[0], long[1]), x.a));
    const Y = cross(x.a, X);
    const flat = (p: V3): P2 => {
      const q = sub(p, x.o);
      return round ? [Math.atan2(dot(q, Y), dot(q, X)), dot(q, x.a)] : [dot(q, X), dot(q, Y)];
    };
    const wide = (v: number): number => (round ? Math.abs(x.r + x.slope * v) : 1);
    const tall = Math.hypot(1, x.slope);
    const sheet: Sheet = round ? { sum: (v) => tall * (x.r * v + (x.slope * v * v) / 2) * Math.sign(x.r + x.slope * flat(own[0]![0])[1] || 1), wide, tall, turn: TURN } : FLAT;
    const hems: Hem[] = [];
    const add = (list: readonly [V3, V3][], layer: number): void => {
      for (const [p, q] of list) {
        const [a, b] = [flat(p), flat(q)];
        if (!round) {
          hems.push({ a, b, layer });
          continue;
        }
        // 둘레로 한 바퀴의 끝(±π)을 넘는 변은 거기서 잘라 제자리로 돌린다
        b[0] += TURN * Math.round((a[0] - b[0]) / TURN);
        const [l, r] = a[0] <= b[0] ? [a, b] : [b, a];
        const at = (u: number): P2 => [u, l[1] + ((r[1] - l[1]) * (u - l[0])) / (r[0] - l[0])];
        const ends = [l, ...[-Math.PI, Math.PI].filter((u) => l[0] < u && r[0] > u).map(at), r];
        for (let i = 1; i < ends.length; i++) {
          const back = TURN * Math.round((ends[i - 1]![0] + ends[i]![0]) / 2 / TURN);
          hems.push({ a: [ends[i - 1]![0] - back, ends[i - 1]![1]], b: [ends[i]![0] - back, ends[i]![1]], layer });
        }
      }
    };
    add(own, 0);
    const layers: { other: number; kind: CoverKind }[] = [];
    const layerNo = new Map<string, number>();
    const layerOf = (other: number, kind: CoverKind): number => {
      const key = `${other} ${kind}`;
      let k = layerNo.get(key);
      if (!k) layerNo.set(key, (k = layers.push({ other, kind })));
      return k;
    };
    for (const { y, kind } of others) add(near(y, x), layerOf(y.seat, kind));
    // 파고든 데: 면에서 틈만큼 안과 밖이 모두 상대의 속이다. 밖만이면 닿은 것이고, 안만이면 나란히 끝난 것이다
    const cuts = deep.flatMap((seat) => {
      const [low, high] = [-1.01, 1.01].map((k) => section(seat, x, k * gap, X, Y)) as [[V3, V3][], [V3, V3][]];
      return low.length && high.length ? [{ layer: layerOf(seat, 'sunk'), low, high }] : [];
    });
    const both = new Map(cuts.map(({ layer }, i) => [layer, layers.length + 1 + i]));
    for (const { layer, low, high } of cuts) {
      add(low, layer);
      add(high, both.get(layer)!);
    }
    const c = carve(hems, layers.length, sheet, 1e-7 * size, both);
    const whole = c.area.reduce((n, v) => n + v, 0);
    // 조각마다 하나의 닿은 데다(두 발로 선 받침은 둘). 같은 원을 달리 나눈 두 변 사이의 실오라기는 남은 데로 돌린다
    const hair = new Set<number>();
    const real: number[] = [];
    c.pieces.forEach((q, i) => {
      if (!q.state) return;
      if (q.area >= 5e-3 && 2 * q.area >= (0.01 + 6e-5 * q.edge) * q.edge) real.push(i);
      else hair.add(i);
    });
    if (!(whole > 0) || !real.length) return;
    const layerAt = real.map((i) => layers[c.pieces[i]!.state - 1]!);
    const to = new Map(real.map((i, k) => [i, k + 1]));
    for (const q of c.cells) q.state = to.get(q.piece) ?? 0;
    c.pieces.forEach((q, i) => (q.state = to.get(i) ?? 0));
    const solid = (u: number, v: number): V3 => (round ? along(along(x.o, x.a, v), along([Math.cos(u) * X[0], Math.cos(u) * X[1], Math.cos(u) * X[2]], Y, Math.sin(u)), x.r + x.slope * v) : along(along(x.o, X, u), Y, v));
    const out = (u: number, v: number): V3 => {
      if (!round) return x.a;
      const e = along([Math.cos(u) * X[0], Math.cos(u) * X[1], Math.cos(u) * X[2]], Y, Math.sin(u));
      const s = Math.sign(x.r + x.slope * v) || 1;
      return unit(along(e.map((q) => q * s) as V3, x.a, -x.slope * s)).map((q) => (x.bulge ? q : 0 - q)) as V3;
    };
    const by = x.area / whole;
    /** 상태마다 가장 넓은 사다리꼴 */
    const widest: (Cell | undefined)[] = [];
    for (const q of c.cells) if (!((widest[q.state]?.area ?? -1) >= q.area)) widest[q.state] = q;
    const covers = real.map((piece, i): Cover => {
      const { other, kind } = layerAt[i]!;
      const [u, v] = middle(widest[i + 1]!);
      return { other, kind, area: c.pieces[piece]!.area * by, edge: c.pieces[piece]!.edge, at: solid(u, v), out: out(u, v) };
    });
    opened.set(no, { c, covers, flat, solid, out, shut: new Uint8Array(c.pieces.length), hair });
  });

  /** 상자가 방향 d에서 차지하는 처음과 끝 */
  function reach(b: { lo: V3; hi: V3 }, d: V3): P2 {
    let [from, to] = [0, 0];
    for (let c = 0; c < 3; c++) {
      from += (d[c]! > 0 ? b.lo[c]! : b.hi[c]!) * d[c]!;
      to += (d[c]! > 0 ? b.hi[c]! : b.lo[c]!) * d[c]!;
    }
    return [from, to];
  }
  /**
   * 자리 seat의 바디를 면 x의 평면에서 바깥으로 lift만큼 옮긴 데서 자른 테두리. 그 평면에 수직인 원기둥에서 온 토막은 원으로 되돌린다.
   * 가로(X)로 비켜 있거나 세로(Y)로 위에 있는 면은 안팎을 바꾸지 않으므로 자르지 않는다
   */
  function section(seat: number, x: Face, lift: number, X: V3, Y: V3): [V3, V3][] {
    const [across0, above] = [reach(x, X), reach(x, Y)[1]];
    const own = local[seats[seat]!.shape]!;
    const { indices: I, triStart } = own.s;
    const level = dot(x.o, x.a) + lift;
    const out: [V3, V3][] = [];
    for (let i = firstOf[seat]!; i < (firstOf[seat + 1] ?? faces.length); i++) {
      const y = faces[i]!;
      const [low, high] = reach(y, x.a);
      if (high < level || low > level) continue;
      const wide = reach(y, X);
      if (wide[1] < across0[0] - gap || wide[0] > across0[1] + gap || reach(y, Y)[0] > above + gap) continue;
      const pillar = y.kind === 'cylinder' && len(cross(y.a, x.a)) < LEAN ? along(y.o, y.a, (level - dot(y.o, x.a)) / dot(y.a, x.a)) : null;
      for (const f of y.fs) for (let t = triStart[f]! * 3; t < triStart[f + 1]! * 3; t += 3) {
        const q = [0, 1, 2].map((k) => vertex(seat, own.id[I ? I[t + k]! : t + k]!)) as [V3, V3, V3];
        const h = q.map((p) => dot(p, x.a) - level) as V3;
        const ends: V3[] = [];
        for (let k = 0; k < 3; k++) {
          const j = (k + 1) % 3;
          if (h[k]! < 0 !== h[j]! < 0) ends.push(along(q[k]!, sub(q[j]!, q[k]!), h[k]! / (h[k]! - h[j]!)));
        }
        if (ends.length !== 2) continue;
        // 삼각형의 빗변에서 자른 점은 현 위에 있다: 식의 원으로 옮긴다
        if (pillar) for (const k of [0, 1]) ends[k] = along(pillar, unit(across(sub(ends[k]!, pillar), x.a)), y.r);
        out.push(...(pillar ? fan(ends[0]!, ends[1]!, pillar, y.r, x.a) : [[ends[0]!, ends[1]!] as [V3, V3]]));
      }
    }
    return out;
  }

  // ── 바깥과 이어지는지 ──
  const starts: number[] = [];
  let tris = 0;
  let verts = 0;
  const vertsAt: number[] = [];
  seats.forEach(({ shape }) => {
    starts.push(tris);
    vertsAt.push(verts);
    tris += local[shape]!.s.triStart[local[shape]!.kinds.length]!;
    verts += local[shape]!.s.positions.length / 3;
  });
  const F = new Float32Array(verts * 3);
  const T = new Uint32Array(tris * 3);
  const faceOf = new Int32Array(tris);
  seats.forEach(({ shape }, seat) => {
    const { s, kinds } = local[shape]!;
    F.set(world[seat]!, vertsAt[seat]! * 3);
    for (let t = 0; t < s.triStart[kinds.length]! * 3; t++) T[starts[seat]! * 3 + t] = vertsAt[seat]! + (s.indices ? s.indices[t]! : t);
    local[shape]!.groups.forEach((fs, i) => {
      for (const f of fs) faceOf.fill(firstOf[seat]! + i, starts[seat]! + s.triStart[f]!, starts[seat]! + s.triStart[f + 1]!);
    });
  });
  const bvh: Bvh = buildBvh('triangle', F, T);
  const normal = (t: number): V3 => {
    const [a, b, c] = [0, 1, 2].map((k) => [F[T[t * 3 + k]! * 3]!, F[T[t * 3 + k]! * 3 + 1]!, F[T[t * 3 + k]! * 3 + 2]!]) as [V3, V3, V3];
    return cross(sub(b, a), sub(c, a)).map((v) => v * spots[faces[faceOf[t]!]!.seat]!.flip) as V3;
  };
  const cast = (p: V3, d: V3): { t: number; tri: number } | null => raycastTriangles(bvh, F, T, p, d);

  interface Node {
    face: number;
    /** 나눈 면이면 조각, 어림한 면이면 −1 */
    piece: number;
    /** 겉의 점과 바깥쪽 */
    seeds: { p: V3; n: V3 }[];
    open: boolean;
    links: number[];
    /** 통째로 다른 부품의 속에 든 것이면 그 부품 */
    deep?: number;
  }
  const nodes: Node[] = [];
  /** 면 → 마디(나눈 면은 조각마다) */
  const nodeOf: (number | Int32Array)[] = [];
  /** 다른 꼴의 면: 자리마다 덮였는지(어림) */
  const guessed = new Map<number, { covers: Map<number, { area: number; at: V3; out: V3; deep: boolean }>; at: number[]; state: number[] }>();
  faces.forEach((x, no) => {
    const o = opened.get(no);
    if (o) {
      const list = new Int32Array(o.c.pieces.length).fill(-1);
      const byPiece = new Map<number, Cell[]>();
      for (const c of o.c.cells) {
        if (c.state || o.hair.has(c.piece)) continue;
        const had = byPiece.get(c.piece);
        if (had) had.push(c);
        else byPiece.set(c.piece, [c]);
      }
      for (const [piece, cells] of byPiece) {
        const some = cells.sort((p, q) => q.area - p.area).slice(0, 4);
        list[piece] = nodes.push({ face: no, piece, seeds: some.map((c) => {
          const [u, v] = middle(c);
          const n = o.out(u, v);
          // 오목한 벽의 삼각형은 식의 원보다 이만큼 축 쪽에 있다: 그 앞에서 시작한다
          const sag = x.kind === 'plane' || x.bulge ? 0 : Math.abs(x.r + x.slope * v) * (1 - Math.cos(Math.min(FACET, c.u[1] - c.u[0]) / 2));
          return { p: along(o.solid(u, v), n, sag), n };
        }), open: false, links: [] }) - 1;
      }
      nodeOf.push(list);
      return;
    }
    const { s, id } = local[seats[x.seat]!.shape]!;
    const mine = x.fs.flatMap((f) => {
      const [from, to] = [s.triStart[f]!, s.triStart[f + 1]!];
      const step = Math.max(1, Math.floor((to - from) / 4));
      return Array.from({ length: Math.min(4, to - from) }, (_, k) => from + k * step);
    });
    const seeds: Node['seeds'] = [];
    for (const t of mine) {
      if (seeds.length >= 8) break;
      const q = [0, 1, 2].map((k) => vertex(x.seat, id[s.indices ? s.indices[t * 3 + k]! : t * 3 + k]!)) as [V3, V3, V3];
      const n = cross(sub(q[1], q[0]), sub(q[2], q[0]));
      if (len(n) > 0) seeds.push({ p: [0, 1, 2].map((k) => (q[0][k]! + q[1][k]! + q[2][k]!) / 3) as V3, n: unit(n.map((v) => v * spots[x.seat]!.flip) as V3) });
    }
    nodeOf.push(seeds.length ? nodes.push({ face: no, piece: -1, seeds, open: false, links: [] }) - 1 : -1);
    // 다른 꼴의 면과, 파고든 둥근 벽
    if (x.kind === 'other' || (x.kind !== 'plane' && pierced.has(no))) guess(no, x);
  });

  /**
   * 자리마다 바깥쪽으로 짧게 보아, 마주 닿았거나 속에 든 만큼을 어림한다. 덮인 데의 가장자리가 지나는 칸은 그 가장자리를 좁혀 찾아 나눈다(624차: 칸의 가운데만 보면 모서리가 살짝 파고든 벽의 닿은 넓이가 한두 칸씩 크게 나왔다).
   * 일의 양: 면마다 칸 200개쯤, 덮인 데가 있는 면만 칸마다 두 번쯤과 가장자리 칸마다 백 번쯤 더
   */
  function guess(no: number, x: Face): void {
    if (!tree.near(x.lo, x.hi, gap).some((i) => faces[i]!.seat !== x.seat)) return;
    const { s, id } = local[seats[x.seat]!.shape]!;
    const wall = x.kind === 'cylinder';
    /** 삼각형 하나: 모서리 셋, 바깥쪽, 넓이, 한 변을 나눈 수, 칸마다의 상태 */
    interface Tile { q: [V3, V3, V3]; u: V3; area: number; m: number; sag: number; mids: number[] }
    const deepOf = new Map<number, boolean>();
    /** 삼각형 위의 점 p를 덮은 자리(없으면 −1) */
    const judge = ({ u, sag }: Pick<Tile, 'u' | 'sag'>, p: V3): number => {
      const see = (from: number): { t: number; tri: number } | null => raycastTriangles(bvh, F, T, along(p, u, from), u, Infinity, 0, (z) => faces[faceOf[z]!]!.seat === x.seat);
      // 바깥으로 나간 자리에서 처음 만나는 것이 뒷면이면 속이고, 바로 앞에 마주 보는 면이 있으면 닿은 것이다
      // 원기둥은 식의 벽에서 꼭 틈만큼, 다른 굽은 면은 처진 만큼을 더해서
      const from = along(x.o, x.a, dot(sub(p, x.o), x.a));
      const e = wall ? unit(sub(p, from)) : u;
      let hit = wall ? raycastTriangles(bvh, F, T, along(from, e, x.r + (x.bulge ? 1.01 : -1.01) * gap), u, Infinity, 0, (z) => faces[faceOf[z]!]!.seat === x.seat) : see(sag + gap);
      const deep = !!hit && dot(normal(hit.tri), u) > 0;
      if (!deep) {
        hit = x.kind === 'other' ? see(-sag - gap) : null;
        if (hit && !(hit.t <= 2 * (sag + gap) && dot(normal(hit.tri), u) < -0.95 * len(normal(hit.tri)))) hit = null;
      }
      if (!hit) return -1;
      const got = faces[faceOf[hit.tri]!]!.seat;
      if (!deepOf.has(got)) deepOf.set(got, deep);
      return got;
    };
    const on = ({ q }: Tile, [a, b]: P2): V3 => along(along(q[0], sub(q[1], q[0]), a), sub(q[2], q[0]), b);
    const tiles: Tile[] = [];
    let sum = 0;
    for (const f of x.fs) for (let t = s.triStart[f]!; t < s.triStart[f + 1]!; t++) {
      const q = [0, 1, 2].map((k) => vertex(x.seat, id[s.indices ? s.indices[t * 3 + k]! : t * 3 + k]!)) as [V3, V3, V3];
      const n = cross(sub(q[1], q[0]), sub(q[2], q[0]));
      const l = len(n);
      if (!(l > 0)) continue;
      const m = Math.max(1, Math.min(12, Math.ceil(Math.sqrt((200 * l) / 2 / x.area))));
      // 삼각형의 가운데는 굽은 면에서 폭의 1/20쯤 안으로 처진다(20°로 나눈 호)
      const sag = (l / Math.max(len(sub(q[1], q[0])), len(sub(q[2], q[0])), len(sub(q[2], q[1])))) * 0.05;
      const tile: Tile = { q, u: n.map((v) => (v * spots[x.seat]!.flip) / l) as V3, area: l / 2, m, sag, mids: [] };
      for (const w of grid(m)) tile.mids.push(judge(tile, on(tile, mean(w))));
      sum += tile.area;
      tiles.push(tile);
    }
    if (tiles.every((t) => t.mids.every((v) => v < 0))) return;
    const covers = new Map<number, { area: number; at: V3; out: V3; deep: boolean }>();
    const at: number[] = [];
    const state: number[] = [];
    for (const tile of tiles) {
      const { m, u } = tile;
      // 면의 가장자리에서는 살짝 안쪽을 본다: 꼭 맞춘 끝의 안팎은 끝자리에서 갈린다
      const edge = 0.05 / m;
      const ask1 = ([a, b]: P2): number => {
        const [p, q, r] = [Math.max(a, edge), Math.max(b, edge), Math.max(1 - a - b, edge)];
        return judge(tile, on(tile, [p / (p + q + r), q / (p + q + r)]));
      };
      const had = new Map<number, number>();
      /** 칸의 모서리와 변의 가운데는 이웃한 칸과 나눠 쓴다 */
      const corner = (w: P2): number => {
        const key = Math.round(w[0] * 8 * m) * (8 * m + 1) + Math.round(w[1] * 8 * m);
        let v = had.get(key);
        if (v === undefined) had.set(key, (v = ask1(w)));
        return v;
      };
      const put = (w: readonly P2[], got: number): void => {
        const area = tile.area * Math.abs((w[1]![0] - w[0]![0]) * (w[2]![1] - w[0]![1]) - (w[2]![0] - w[0]![0]) * (w[1]![1] - w[0]![1]));
        const tri = w.map((v) => on(tile, v));
        at.push(...tri.flat());
        state.push(got);
        if (got < 0) return;
        const c = covers.get(got);
        if (c) c.area += area;
        else covers.set(got, { area, at: [0, 1, 2].map((k) => (tri[0]![k]! + tri[1]![k]! + tri[2]![k]!) / 3) as V3, out: u, deep: deepOf.get(got)! });
      };
      const split = (w: [P2, P2, P2], mid: number, depth: number): void => {
        const c = w.map(corner);
        const half = [0, 1, 2].map((k) => mix(w[k]!, w[(k + 1) % 3]!, 0.5)) as [P2, P2, P2];
        const h = half.map(corner);
        if (c.every((v) => v === mid) && h.every((v) => v === mid)) return put(w, mid);
        if (depth < 2) {
          split(half, mid, depth + 1);
          for (const k of [0, 1, 2]) {
            const small: [P2, P2, P2] = [w[k]!, half[k]!, half[(k + 2) % 3]!];
            split(small, ask1(mean(small)), depth + 1);
          }
          return;
        }
        // 모서리 하나만 다르면 그 모서리에서 나가는 두 변에서 바뀌는 데를 반씩 좁힌다
        const odd = [0, 1, 2].find((k) => c[(k + 1) % 3] === c[(k + 2) % 3] && c[k] !== c[(k + 1) % 3]);
        if (odd === undefined) return put(w, mid);
        const [p, q, r] = [w[odd]!, w[(odd + 1) % 3]!, w[(odd + 2) % 3]!];
        const [y, z] = [q, r].map((to): P2 => {
          let [l, g] = [0, 1];
          for (let i = 0; i < 5; i++) {
            const k = (l + g) / 2;
            if (ask1(mix(p, to, k)) === c[odd]) l = k;
            else g = k;
          }
          return mix(p, to, (l + g) / 2);
        }) as [P2, P2];
        put([p, y, z], c[odd]!);
        put([y, q, r], c[(odd + 1) % 3]!);
        put([y, r, z], c[(odd + 1) % 3]!);
      };
      grid(m).forEach((w, i) => split(w, tile.mids[i]!, 0));
    }
    if (!covers.size) return;
    for (const c of covers.values()) c.area *= x.area / sum;
    guessed.set(no, { covers, at, state });
  }

  /** 가는 광선이 아니라 넣은 틈만 한 굵기로 지나가는지 */
  const corridor = (p: V3, d: V3, t: number): boolean => {
    const e = unit(cross(d, Math.abs(d[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0]));
    const g = cross(d, e);
    return [[e, 1], [e, -1], [g, 1], [g, -1]].every(([w, s]) => {
      const h = cast(along(p, w as V3, ((s as number) * gap) / 2), d);
      return !h || h.t > t - 20 * gap;
    });
  };
  const landed = (tri: number, q: V3): number => {
    const no = faceOf[tri]!;
    const own = nodeOf[no]!;
    if (typeof own === 'number') return own;
    const o = opened.get(no)!;
    const [u, v] = o.flat(q);
    // 사다리꼴은 띠마다 u의 차례로 놓여 있다: 그 띠의 그 줄부터만 본다
    const { cells, rows } = o.c;
    const row = rows.find((r) => v <= r.top) ?? rows[rows.length - 1]!;
    let [lo0, hi0] = [row.from, row.to];
    while (lo0 < hi0) {
      const mid = (lo0 + hi0) >> 1;
      if (cells[mid]!.u[1] < u) lo0 = mid + 1;
      else hi0 = mid;
    }
    for (let i = lo0; i < row.to && cells[i]!.u[0] <= u; i++) {
      const c = cells[i]!;
      if (c.state) continue;
      const k = (u - c.u[0]) / (c.u[1] - c.u[0] || 1);
      if (v >= c.lo[0] + (c.lo[1] - c.lo[0]) * k && v <= c.hi[0] + (c.hi[1] - c.hi[0]) * k) return own[c.piece]!;
    }
    return -1;
  };
  const look = (i: number, seed: Node['seeds'][number], d: V3): void => {
    const x = nodes[i]!;
    const p = along(seed.p, seed.n, gap);
    const h = cast(p, d);
    if (!h) {
      if (corridor(p, d, Infinity)) x.open = true;
      return;
    }
    if (dot(normal(h.tri), d) >= 0) return;
    const to = landed(h.tri, along(p, d, h.t));
    if (to >= 0 && to !== i && !x.links.includes(to) && corridor(p, d, h.t)) x.links.push(to);
  };
  const ways = (n: V3, k: number, m: number, lift: number): V3 => {
    const e = unit(cross(n, Math.abs(n[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0]));
    const w = (TURN * (k + 0.37)) / m;
    return unit(along(along(n.map((v) => v * lift) as V3, e, Math.cos(w)), cross(n, e), Math.sin(w)));
  };
  nodes.forEach((x, i) => {
    if (i % 200 === 0) onProgress(nodes.length + i, nodes.length * 2);
    // 바깥으로 틈만큼 나간 자리에서 처음 만나는 것이 뒷면이면 그 부품의 속이다
    const under = x.seeds.map(({ p, n }) => {
      const d = unit(along(n, ways(n, 0, 1, 0), 0.01));
      const h = cast(along(p, n, gap), d);
      const f = h && dot(normal(h.tri), d) > 0 ? faces[faceOf[h.tri]!]!.seat : -1;
      return f === faces[x.face]!.seat ? -1 : f;
    });
    if (under.length && under.every((v) => v >= 0)) {
      x.deep = under[0]!;
      x.seeds = [];
    }
    for (const seed of x.seeds) {
      if (x.open) break;
      look(i, seed, unit(along(seed.n, ways(seed.n, 0, 1, 0), 0.01)));
      for (const [lift, m] of [[1, 6], [0.02, 8], [0.3, 6]] as const) for (let k = 0; k < m && !x.open; k++) look(i, seed, ways(seed.n, k, m, lift));
    }
  });
  /** 구멍의 벽은 축을 따라서도 본다: 가늘고 긴 구멍의 두 끝은 벽에서 쏘아서는 잘 보이지 않는다 */
  nodes.forEach((x, i) => {
    const y = faces[x.face]!;
    if ((y.kind !== 'cylinder' && y.kind !== 'cone') || y.bulge) return;
    for (const { p } of x.seeds) {
      const on = along(y.o, y.a, dot(sub(p, y.o), y.a));
      const w = sub(on, p);
      const l = len(w);
      const h = l > 2 * gap ? cast(along(p, unit(w), gap), unit(w)) : null;
      if (!(l > 2 * gap) || (h && h.t < l - 2 * gap)) continue;
      for (const s of [1, -1]) look(i, { p: on, n: [0, 0, 0] }, y.a.map((v) => v * s) as V3);
    }
  });
  const spread = (): void => {
    const back: number[][] = nodes.map(() => []);
    nodes.forEach((x, i) => x.links.forEach((k) => (back[i]!.push(k), back[k]!.push(i))));
    const todo = nodes.flatMap((x, i) => (x.open ? [i] : []));
    for (let i = todo.pop(); i !== undefined; i = todo.pop())
      for (const k of back[i]!)
        if (!nodes[k]!.open) {
          nodes[k]!.open = true;
          todo.push(k);
        }
  };
  spread();
  // 막혔다고 말하기 앞에 더 촘촘히, 저쪽에서도 본다: 좁은 구멍 하나로 이어진 큰 속은 그 구멍의 벽에서 두 쪽이 모두 보인다
  for (let turn = 0; turn < 4 && nodes.some((x) => !x.open && x.deep === undefined); turn++) {
    const [low, high]: [V3, V3] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
    for (const x of nodes) if (!x.open && x.deep === undefined) for (let k = 0; k < 3; k++) [low[k], high[k]] = [Math.min(low[k]!, faces[x.face]!.lo[k]!), Math.max(high[k]!, faces[x.face]!.hi[k]!)];
    nodes.forEach((x, i) => {
      for (const seed of x.seeds) {
        if (x.open && seed.p.some((v, k) => v < low[k]! - 1 || v > high[k]! + 1)) continue;
        for (let k = 0; k < 40; k++) look(i, seed, ways(seed.n, k + turn / 4, 40, Math.tan(((((k * 0.618034 + turn * 0.29) % 1) * 88 + 1) * Math.PI) / 180)));
      }
    });
    spread();
  }
  const rooms = (): number => {
    const seen = new Set<number>();
    let n = 0;
    const back: number[][] = nodes.map(() => []);
    nodes.forEach((x, i) => x.links.forEach((k) => (back[i]!.push(k), back[k]!.push(i))));
    nodes.forEach((x, i) => {
      if (x.open || x.deep !== undefined || seen.has(i) || !(x.piece < 0 ? faces[x.face]!.area : opened.get(x.face)!.c.pieces[x.piece]!.area > 1e-6 * size * size)) return;
      n++;
      const todo = [i];
      seen.add(i);
      for (let k = todo.pop(); k !== undefined; k = todo.pop()) for (const j of back[k]!) if (!seen.has(j)) seen.add(j), todo.push(j);
    });
    return n;
  };

  // ── 답 ──
  const bodies = seats.map(({ shape }, seat): CoatBody => {
    const own = local[shape]!;
    return {
      hollow: [...own.hollow].flatMap((v, f) => (v ? [f] : [])),
      faces: own.groups.map((fs, i0): CoatFace => {
        const no = firstOf[seat]! + i0;
        const x = faces[no]!;
        const o = opened.get(no);
        const g = guessed.get(no);
        if (o) {
          const by = x.area / o.c.area.reduce((n, v) => n + v, 0);
          const list = nodeOf[no] as Int32Array;
          const sunk = new Map<number, number>();
          o.c.pieces.forEach((p, i) => {
            const x0 = p.state || list[i]! < 0 ? null : nodes[list[i]!]!;
            if (x0?.deep === undefined) return void (o.shut[i] = x0 && !x0.open ? 1 : 0);
            // 남은 조각이 통째로 다른 부품의 속이다
            p.state = -1;
            sunk.set(i, o.covers.length + 1);
            o.covers.push({ other: x0.deep, kind: 'sunk', area: p.area * by, edge: 0, at: x.lo.map((v, k) => (v + x.hi[k]!) / 2) as V3, out: x.a });
          });
          const shut = o.c.pieces.reduce((n, p, i) => n + (o.shut[i] ? p.area * by : 0), 0);
          const { cells } = o.c;
          if (sunk.size) for (const c of cells) c.state = sunk.get(c.piece) ?? c.state;
          const at = new Float32Array(cells.length * 18);
          const state = new Uint16Array(cells.length * 2);
          cells.forEach((c, i) => {
            // 이웃한 줄의 사다리꼴은 변을 달리 나눠, 그대로 그리면 사이로 뒤가 비친다: 크기의 십만분의 셋만큼 겹친다
            const most = 3e-5 * size;
            const lap = most / (x.kind === 'plane' ? 1 : Math.max(1e-9, Math.abs(x.r)));
            // 거의 곧추선 변을 그대로 늘이면 멀리 뻗는다: 세로로도 그만큼까지만
            const wider = (v: P2): P2 => { const d = Math.max(-most, Math.min(most, ((v[1] - v[0]) * lap) / (c.u[1] - c.u[0]))); return [v[0] - d, v[1] + d]; };
            const [lo2, hi2] = [wider(c.lo), wider(c.hi)];
            // 띠의 경계에서는 위아래로도 겹친다
            if (c.rails[0] < 0) for (const k of [0, 1] as const) lo2[k] -= most;
            if (c.rails[1] < 0) for (const k of [0, 1] as const) hi2[k] += most;
            const q = [[c.u[0] - lap, lo2[0]], [c.u[1] + lap, lo2[1]], [c.u[1] + lap, hi2[1]], [c.u[0] - lap, hi2[0]]].map(([u, v]) => o.solid(u!, v!));
            const [p0, , p2] = q as [V3, V3, V3, V3];
            const mid = middle(c);
            const good = dot(cross(sub(q[1]!, p0), sub(p2, p0)), o.out(...mid)) + dot(cross(sub(p2, p0), sub(q[3]!, p0)), o.out(...mid)) >= 0;
            const order = good ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
            order.forEach((k, j) => at.set(q[k]!.map((v, b) => v + heart[b]!), i * 18 + j * 3));
            state.fill(c.state ? c.state + 1 : o.shut[c.piece]! ? 1 : 0, i * 2, i * 2 + 2);
          });
          return { fs, area: x.area, covers: o.covers.map((c) => ({ ...c, at: c.at.map((v, k) => v + heart[k]!) as V3 })), shut, cut: { at, state } };
        }
        const open = typeof nodeOf[no] !== 'number' || nodeOf[no]! < 0 || nodes[nodeOf[no] as number]!.open;
        if (g) {
          const seatsOf = [...g.covers.keys()];
          const covers = [...g.covers].map(([other, c]): Cover => ({ other, kind: c.deep ? 'sunk' : 'near', area: c.area, edge: 0, at: c.at.map((v, k) => v + heart[k]!) as V3, out: c.out, rough: true }));
          const left = Math.max(0, x.area - covers.reduce((n, c) => n + c.area, 0));
          return { fs, area: x.area, covers, shut: open ? 0 : left, cut: { at: Float32Array.from(g.at, (v, k) => v + heart[k % 3]!), state: Uint16Array.from(g.state, (v) => (v < 0 ? (open ? 0 : 1) : seatsOf.indexOf(v) + 2)) } };
        }
        const under = typeof nodeOf[no] === 'number' && nodeOf[no]! >= 0 ? nodes[nodeOf[no] as number]!.deep : undefined;
        if (under !== undefined) return { fs, area: x.area, covers: [{ other: under, kind: 'sunk', area: x.area, edge: 0, at: x.lo.map((v, k) => (v + x.hi[k]!) / 2 + heart[k]!) as V3, out: x.a }], shut: 0 };
        return { fs, area: x.area, covers: [], shut: open ? 0 : x.area };
      }),
    };
  });
  return { bodies, rooms: rooms() };
}

/** 한 변을 m으로 나눈 삼각형의 칸들(두 변을 1로 잰 자리) */
const grid = (m: number): [P2, P2, P2][] => Array.from({ length: m }, (_, i) => Array.from({ length: 2 * (m - i) - 1 }, (_, j): [P2, P2, P2] => {
  const k = j >> 1;
  return (j & 1 ? [[i + 1, k], [i + 1, k + 1], [i, k + 1]] : [[i, k], [i + 1, k], [i, k + 1]]).map(([a, b]) => [a! / m, b! / m]) as [P2, P2, P2];
})).flat();
const mean = ([a, b, c]: readonly [P2, P2, P2]): P2 => [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3];
const mix = (a: P2, b: P2, k: number): P2 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
/** 사다리꼴의 가운데 */
const middle = (c: Cell): P2 => [(c.u[0] + c.u[1]) / 2, (c.lo[0] + c.lo[1] + c.hi[0] + c.hi[1]) / 4];
/** 원 위의 두 점 사이를 잘게 나눈다. 새 점들은 넓이가 부채꼴과 같아지게 살짝 밖에 둔다 */
function fan(p: V3, q: V3, c: V3, r: number, n: V3): [V3, V3][] {
  const [u, w] = [across(sub(p, c), n), across(sub(q, c), n)];
  const angle = Math.atan2(dot(cross(u, w), n), dot(u, w));
  const m = Math.ceil(Math.abs(angle) / FAN);
  if (m < 2 || !(Math.abs(len(u) - r) < 1e-3 * r + 1e-3)) return [[p, q]];
  const step = Math.abs(angle) / m;
  // ½·sin(step)·(2·r·s + (m − 2)·s²) = ½·r²·|angle|
  const k = (r * r * Math.abs(angle)) / Math.sin(step);
  const s = m === 2 ? k / (2 * r) : (Math.sqrt(r * r + (m - 2) * k) - r) / (m - 2);
  const e = unit(u);
  const g = cross(n, e);
  const height = dot(sub(p, c), n);
  const at = (i: number): V3 => (i ? (i === m ? q : along(along(along(c, n, height), e, s * Math.cos((angle * i) / m)), g, s * Math.sin((angle * i) / m))) : p);
  return Array.from({ length: m }, (_, i) => [at(i), at(i + 1)]);
}
/** 원뿔: 축 위의 기준점에서의 반지름과 기울기를 꼭짓점에서(식의 각과 배율 · 거울에 상관없이) */
function coned(x: Face, seat: number, id: Int32Array, I: ArrayLike<number> | undefined, triStart: ArrayLike<number>, vertex: (seat: number, v: number) => V3): Pick<Face, 'r' | 'slope'> {
  let [low, high]: [P2 | null, P2 | null] = [null, null];
  for (const f of x.fs) for (let t = triStart[f]! * 3; t < triStart[f + 1]! * 3; t++) {
    const q = sub(vertex(seat, id[I ? I[t]! : t]!), x.o);
    const h = dot(q, x.a);
    const at: P2 = [h, len(across(q, x.a))];
    if (!low || h < low[0]) low = at;
    if (!high || h > high[0]) high = at;
  }
  if (!low || !high || !(high[0] > low[0])) return { r: x.r, slope: 0 };
  const slope = (high[1] - low[1]) / (high[0] - low[0]);
  return { r: low[1] - slope * low[0], slope };
}
/** 마주 보는 두 평면이 겹친 데에서 틈 안에 있는지 */
function facing(x: Face, y: Face, gap: number): boolean {
  if (dot(x.a, y.a) > -1 + (LEAN * LEAN) / 2) return false;
  // 겹친 상자의 귀에서 본 두 평면의 거리. 그 귀를 x의 평면에 내려서 잰다
  for (let k = 0; k < 8; k++) {
    const p = [0, 1, 2].map((c) => ((k >> c) & 1 ? Math.min(x.hi[c]!, y.hi[c]!) : Math.max(x.lo[c]!, y.lo[c]!))) as V3;
    const on = along(p, x.a, dot(sub(x.o, p), x.a));
    if (Math.abs(dot(sub(y.o, on), x.a)) > 1.001 * gap) return false;
  }
  return true;
}
/** 한 축에 놓인 안팎의 두 벽이 틈 안에 있거나(축이 구멍보다 굵으면 나사산만큼까지) 같은 원뿔인지 */
function coaxial(x: Face, y: Face, gap: number): boolean {
  if (x.bulge === y.bulge) return false;
  const [pin, hole] = x.bulge ? [x, y] : [y, x];
  const long = len(sub(x.hi, x.lo));
  const lean = len(cross(x.a, y.a));
  if (lean > 5e-3) return false;
  const off = len(across(sub(y.o, x.o), x.a));
  const middleAt = dot(sub(x.lo.map((v, k) => (v + x.hi[k]!) / 2) as V3, y.o), y.a);
  if (x.kind === 'cylinder') {
    const room = hole.r - pin.r;
    if (room > 1.001 * gap || room < -BITE * pin.r) return false;
    // 축이 구멍의 한쪽으로 치우친 만큼까지 더해 틈 안
    const most = off + lean * (long + Math.abs(middleAt));
    return most < 1.001 * gap + Math.max(0, -room);
  }
  if (off + lean * long > 1.001 * gap) return false;
  const s = Math.sign(dot(x.a, y.a));
  if (Math.abs(x.slope - s * y.slope) > 5e-3) return false;
  const h = dot(sub(x.o, y.o), y.a);
  return Math.abs(x.r - (y.r + y.slope * h)) / Math.hypot(1, x.slope) < 1.001 * gap + 5e-3 * long;
}
/** 다른 부품 속으로 틈보다 깊이 파고든 면들 → 파고든 부품들. 상대의 모서리가 그 면을 뚫고 지나는지로 본다 */
function buried(faces: readonly Face[], firstOf: readonly number[], seats: readonly FitSeat[], local: readonly Local[], vertex: (seat: number, v: number) => V3, gap: number): Map<number, Set<number>> {
  const out = new Map<number, Set<number>>();
  const boxes = seats.map((_, i) => {
    const [lo, hi]: [V3, V3] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
    for (let k = firstOf[i]!; k < (firstOf[i + 1] ?? faces.length); k++) for (let c = 0; c < 3; c++) [lo[c], hi[c]] = [Math.min(lo[c]!, faces[k]!.lo[c]!), Math.max(hi[c]!, faces[k]!.hi[c]!)];
    return { lo, hi };
  });
  const tree = new Crates(boxes);
  const put = (no: number, seat: number): void => {
    const had = out.get(no);
    if (had) had.add(seat);
    else out.set(no, new Set([seat]));
  };
  boxes.forEach((b, i) => {
    for (const j of tree.near(b.lo, b.hi, -2 * gap)) {
      if (i === j) continue;
      // j의 면마다: i의 삼각형이 그 면의 상자(틈만큼 안으로 민 것)를 지나면 자른다
      const { s, id } = local[seats[i]!.shape]!;
      const cut: (Face & { no: number })[] = [];
      for (let k = firstOf[j]!; k < (firstOf[j + 1] ?? faces.length); k++) {
        const y = faces[k]!;
        if (y.area > 0 && [0, 1, 2].every((c) => y.lo[c]! < b.hi[c]! - gap && y.hi[c]! > b.lo[c]! + gap)) cut.push({ ...y, no: k });
      }
      if (!cut.length) continue;
      const lids = new Crates(cut);
      for (let g = firstOf[i]!; g < (firstOf[i + 1] ?? faces.length); g++) {
        const w = faces[g]!;
        const near = lids.near(w.lo, w.hi, -0.5 * gap);
        const left = near.filter((k) => !out.get(cut[k]!.no)?.has(i));
        if (!left.length) continue;
        for (const f of w.fs) for (let t = s.triStart[f]! * 3; t < s.triStart[f + 1]! * 3 && left.length; t += 3) {
          const q = [0, 1, 2].map((k) => vertex(i, id[s.indices ? s.indices[t + k]! : t + k]!)) as [V3, V3, V3];
          for (let k = left.length - 1; k >= 0; k--) {
            const y = cut[left[k]!]!;
            if (y.kind === 'plane') {
              const h = q.map((p) => dot(sub(p, y.o), y.a));
              // 틈보다 깊은 데까지 들어왔고 반대쪽에도 있다
              if (Math.min(...(h as V3)) > -1.01 * gap || Math.max(...(h as V3)) < -1.01 * gap) continue;
            }
            if ([0, 1, 2].some((c) => Math.max(q[0][c]!, q[1][c]!, q[2][c]!) < y.lo[c]! || Math.min(q[0][c]!, q[1][c]!, q[2][c]!) > y.hi[c]!)) continue;
            put(y.no, i);
            left.splice(k, 1);
          }
        }
      }
    }
  });
  return out;
}
