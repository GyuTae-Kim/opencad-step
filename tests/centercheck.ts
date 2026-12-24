/**
 * 563차: 투영도의 중심선과 전체 치수를 앱과 다른 셈으로 견주는 도우미. 모형을 만들 때 함께 적어 둔 축(입체의 식)과 테두리 원에서만 답을 내고, 면 표 · 화면 삼각형과 앱의 중심선 코드를 쓰지 않는다.
 * 형상의 종류(해석 곡면 · 다른 꼴로 적힌 원기둥 · 그물 · 선만 있는 것) × 두께(크기의 1% 미만까지) × 크기 × 자리(원점에서 먼 것까지) × 자세를 seed마다 고른다
 */
import type { CameraState } from 'opencad-viewer3d';
import { dirToAngles } from 'opencad-viewer3d/camera';
import { stepEdgeIndex, stepFaceIndex, stepProducts } from '../src/app/docmake';
import { projectionDxf } from '../src/app/projectdxf';
import { projectRequest, type ProjectWhat } from '../src/app/projectrun';
import { packFaceSurfaces } from '../src/facesurf';
import { stepToSceneDeferred } from '../src/scene';
import { type Dxf, type DxfEntity, readDxf } from './dxfread';
import { cross, dot, rng, unit, type V } from './projectcheck';
import { extrude, FreeText, pts, rect, rev, revolve, type Seg } from './solids';
import { r as real, type P3, type StepText } from './stepText';

type P2 = [number, number];
const add = (a: readonly number[], b: readonly number[], t = 1): V => [a[0]! + b[0]! * t, a[1]! + b[1]! * t, a[2]! + b[2]! * t];
/** 그어야 할 축 하나(세계): 축 위의 두 끝(온전한 공은 a가 null)과 가장 큰 반지름 */
export interface Axis {
  a: V | null;
  from: V;
  to: V;
  r: number;
}
/** 571차: 그어야 할 피치원 하나(세계): 중심 · 축 방향 · 반지름과, 그 위에 놓인 축들의 자리(각 차례). seen이 있으면 보이는 것만 참 */
export interface Wheel {
  c: V;
  a: V;
  r: number;
  at: V[];
  seen?: boolean[];
}
/** 572차: 이어 그을 줄 하나(세계): 축 방향과, 처음 구멍에서 끝 구멍까지의 고른 자리들 · 거기 같은 구멍이 있는지. seen이 있으면 보이는 것만 참 */
export interface Rail {
  a: V;
  slots: V[];
  on: boolean[];
  seen?: boolean[];
}
/** 테두리: 이 원(r이 0이면 점, 축이 null이면 공, half면 축 쪽 반구)들의 볼록 껍질이 곧 입체의 크기다 */
export interface Ring {
  c: V;
  a: V | null;
  r: number;
  half?: true;
}
/** 자리와 원기둥의 꼴을 바꿔 가며 쓰는 글쓴이 */
export class Moved extends FreeText {
  m: P3[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  o: P3 = [0, 0, 0];
  private t(p: readonly number[]): V {
    return this.m.map((q) => dot(q, p)) as V;
  }
  seat(p: readonly number[]): V {
    return add(this.t(p), this.o);
  }
  way(d: readonly number[]): V {
    return this.t(d);
  }
  override pt(p: P3): number {
    return super.pt(this.seat(p).map((v) => Number(v.toPrecision(15))) as P3);
  }
  override dir(d: P3): number {
    return super.dir(this.t(d).map((v) => Number(v.toFixed(12))) as P3);
  }
}
const disc = (x: number, y: number, r: number, n = 2): Seg[] => Array.from({ length: n }, (_, i): Seg => ({ p: [x + r * Math.cos((2 * Math.PI * i) / n), y + r * Math.sin((2 * Math.PI * i) / n)], arc: [x, y, true] }));
const QUARTER: V[][] = [
  [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  [[0, 0, 1], [1, 0, 0], [0, 1, 0]],
  [[1, 0, 0], [0, 0, -1], [0, 1, 0]],
];
export const KINDS = ['단축', '돔', '판', '귀', '장원', '공', '얇은판', '그물', '선'] as const;
export interface Made {
  w: Moved;
  axes: Axis[];
  rings: Ring[];
  what: string;
}
/** seed의 무작위 모형: 입체 하나 ~ 셋. scale은 크기, far는 원점에서 떨어진 거리, free는 축에 나란하지 않은 자세까지 */
export function randomAxes(seed: number, { scale = 1, far = 0, free = false, unit: u = 'mm' as 'mm' | 'inch', kinds = KINDS as readonly string[] } = {}): Made {
  const R = rng(seed);
  const w = new Moved();
  const ctx = w.context(u);
  const axes: Axis[] = [];
  const rings: Ring[] = [];
  const num = (a: number, b: number): number => Number(((a + (b - a) * R()) * scale).toPrecision(5));
  const names: string[] = [];
  const count = 1 + Math.floor(R() * 2.4);
  for (let i = 0; i < count; i++) {
    const kind = kinds[Math.floor(R() * kinds.length)]!;
    names.push(kind);
    w.m = free && R() < 0.5 ? spin(R) : (QUARTER[Math.floor(R() * 3)] as P3[]);
    w.o = [0, 1, 2].map((k) => far + num(-40, 40) * (k === 0 ? 1 : 0.6)) as P3;
    w.form = (['', '', '돌출', '회전', 'B-스플라인'] as const)[Math.floor(R() * 5)]!;
    // 다른 꼴의 원기둥은 길이가 ±99로 정해져 있다
    if (scale !== 1) w.form = '';
    const axis = (x: number, y: number, z0: number, z1: number, r: number): void => void axes.push({ a: w.way([0, 0, 1]), from: w.seat([x, y, z0]), to: w.seat([x, y, z1]), r });
    const ring = (x: number, y: number, z: number, r: number): void => void rings.push({ c: w.seat([x, y, z]), a: r ? w.way([0, 0, 1]) : null, r });
    const solids: number[] = [];
    let rep = 'ADVANCED_BREP_SHAPE_REPRESENTATION';
    if (kind === '단축' || kind === '돔') {
      // 단이 진 축(원기둥 · 원뿔대), 위에서 판 막힌 구멍, 끝의 둥근 머리
      const prof: P2[] = [[0, 0]];
      let [z, r, most] = [0, 0, 0];
      for (let k = 1 + Math.floor(R() * 3); k > 0; k--) {
        const [r0, h] = [num(4, 14), num(3, 14)];
        const r1 = R() < 0.4 ? Number((r0 * (0.5 + R())).toPrecision(5)) : r0;
        prof.push([r0, z], [r1, z + h]);
        ring(0, 0, z, r0);
        ring(0, 0, (z += h), r1);
        r = r1;
        most = Math.max(most, r0, r1);
      }
      if (kind === '돔') {
        solids.push(revolve(w, [...pts(...prof.slice(0, -1)), { p: [r, z], arc: [0, z, true] }, { p: [0, z + r] }]));
        rings.push({ c: w.seat([0, 0, z]), a: w.way([0, 0, 1]), r, half: true });
        axis(0, 0, 0, z + r, most);
      } else {
        const bore = R() < 0.5 ? r * 0.4 : 0;
        solids.push(revolve(w, pts(...prof, ...(bore ? ([[bore, z], [bore, z * 0.5], [0, z * 0.4]] as P2[]) : ([[0, z]] as P2[])))));
        axis(0, 0, 0, z, most);
      }
    } else if (kind === '판' || kind === '얇은판') {
      // 관통(반 바퀴 둘 · 세 조각) · 막힌 구멍, 네 귀의 둥근 모서리에는 긋지 않는다
      const [a, b] = [num(40, 70), num(24, 40)];
      const t = kind === '판' ? num(5, 14) : Number((a * (0.001 + 0.007 * R())).toPrecision(3));
      const c = num(1, 4);
      const holes: [number, number, number][] = [[0.25, 0.5, 0.1], [0.75, 0.3, 0.07]].slice(0, 1 + Math.floor(R() * 2)).map(([x, y, r]) => [Number((x! * a).toPrecision(5)), Number((y! * b).toPrecision(5)), Number((r! * a).toPrecision(5))]);
      const floor = R() < 0.4 ? Number((t * 0.4).toPrecision(4)) : 0;
      const three = R() < 0.5 ? 3 : 2;
      const round: Seg[] = [{ p: [c, 0] }, { p: [a - c, 0], arc: [a - c, c, true] }, { p: [a, c] }, { p: [a, b - c], arc: [a - c, b - c, true] }, { p: [a - c, b] }, { p: [c, b], arc: [c, b - c, true] }, { p: [0, b - c] }, { p: [0, c], arc: [c, c, true] }];
      const rounded = R() < 0.5;
      solids.push(extrude(w, [rounded ? round : rect(0, 0, a, b), ...holes.map(([x, y, r]) => rev(disc(x, y, r, three)))], 0, t, floor));
      for (const [x, y, r] of holes) axis(x, y, floor, t, r);
      const inset = rounded ? c : 0;
      for (const z of [0, t]) for (const [x, y] of [[inset, inset], [a - inset, inset], [a - inset, b - inset], [inset, b - inset]] as const) ring(x, y, z, inset);
    } else if (kind === '귀' || kind === '장원') {
      // 한쪽(양쪽) 끝이 반원인 판
      const [l, r, t] = [num(16, 40), num(5, 12), num(3, 9)];
      const both = kind === '장원';
      solids.push(extrude(w, [both ? [{ p: [0, -r] }, { p: [l, -r], arc: [l, 0, true] }, { p: [l, r] }, { p: [0, r], arc: [0, 0, true] }] : [{ p: [0, -r] }, { p: [l, -r], arc: [l, 0, true] }, { p: [l, r] }, { p: [0, r] }]], 0, t));
      axis(l, 0, 0, t, r);
      if (both) axis(0, 0, 0, t, r);
      for (const z of [0, t]) {
        ring(l, 0, z, r);
        if (both) ring(0, 0, z, r);
        else for (const y of [-r, r]) ring(0, y, z, 0);
      }
    } else if (kind === '공') {
      const r = num(4, 13);
      const c = w.vertex([0, 0, -r]);
      solids.push(w.solid([w.face([w.bound(w.add('VERTEX_LOOP', `'',#${c}`))], w.add('SPHERICAL_SURFACE', `'',#${w.ax2([0, 0, 0])},${real(r)}`))]));
      axes.push({ a: null, from: w.seat([0, 0, 0]), to: w.seat([0, 0, 0]), r });
      rings.push({ c: w.seat([0, 0, 0]), a: null, r });
    } else {
      // 그물 원기둥 · 선만 있는 형상: 식이 없으니 긋지 않는다
      const [r, h, N] = [num(4, 12), num(1, 20), 24];
      const at = Array.from({ length: 2 * N }, (_, k): P3 => [r * Math.cos((2 * Math.PI * (k % N)) / N), r * Math.sin((2 * Math.PI * (k % N)) / N), k < N ? 0 : h]);
      for (const p of at) ring(p[0], p[1], p[2], 0);
      if (kind === '그물') {
        const list = w.add('COORDINATES_LIST', `'',${2 * N},(${at.map((p) => `(${w.seat(p).map((v) => real(Number(v.toPrecision(12)))).join(',')})`).join(',')})`);
        const T: number[][] = [];
        for (let k = 0; k < N; k++) {
          const j = (k + 1) % N;
          T.push([k, j, N + j], [k, N + j, N + k]);
          if (k > 0 && k < N - 1) T.push([0, k + 1, k], [N, N + k, N + k + 1]);
        }
        solids.push(w.add('TESSELLATED_SOLID', `'body',(#${w.add('TRIANGULATED_FACE', `'',#${list},${2 * N},(),$,(),(${T.map((t) => `(${t.map((v) => v + 1).join(',')})`).join(',')})`)}),$`));
        rep = 'TESSELLATED_SHAPE_REPRESENTATION';
      } else {
        const poly = (l: P3[]): number => w.add('POLYLINE', `'',(${l.map((p) => `#${w.pt(p)}`).join(',')})`);
        solids.push(w.add('GEOMETRIC_CURVE_SET', `'',(#${poly([...at.slice(0, N), at[0]!])},#${poly([...at.slice(N), at[N]!])})`));
        rep = 'GEOMETRICALLY_BOUNDED_WIREFRAME_SHAPE_REPRESENTATION';
        // 선만 있는 형상은 투영도에 담지 않는다(562차)
        rings.length -= 2 * N;
      }
    }
    w.m = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    w.o = [0, 0, 0];
    w.product(`p${i}`, solids, ctx, rep);
  }
  return { w, axes, rings, what: names.join('+') };
}
function spin(R: () => number): P3[] {
  const a = unit([R() - 0.5, R() - 0.5, R() - 0.5]);
  const b = unit(cross(a, Math.abs(a[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0]));
  const c = cross(a, b);
  return [0, 1, 2].map((k) => [b[k]!, c[k]!, a[k]!]) as P3[];
}

interface Frame {
  X: V;
  Y: V;
  n: V;
}
type Box = [number, number, number, number];
/** 입체의 식에서 본 그림의 상자 */
function boxOf(rings: readonly Ring[], { X, Y }: Frame): Box {
  const box: Box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { c, a, r, half } of rings)
    [X, Y].forEach((d, k) => {
      const reach = (s: number): number => r * (a && !(half && s * dot(a, d) > 0) ? Math.sqrt(Math.max(0, 1 - dot(a, d) ** 2)) : 1);
      box[k] = Math.min(box[k]!, dot(c, d) - reach(-1));
      box[k + 2] = Math.max(box[k + 2]!, dot(c, d) + reach(1));
    });
  return box;
}
/** 용지(A3 · ANSI A)에 맞춰 뽑을 때 용지 1 mm가 도면 단위로 얼마인지 */
export const paperOf = (w: number, h: number, inch = false): number => Number(Math.max(w / (inch ? 11 : 420), h / (inch ? 8.5 : 297)).toPrecision(2)) / (inch ? 25 : 1);
/** 어긋나게 만든 축은 두 방향 다 아니고, 축에 나란하거나 직각인 것만 긋는다. 정면으로 보이는 피치원 위의 축은 십자가 아니라 원의 중심을 보는 선 하나이고, 원의 중심에는 작은 십자.
 * 572차: 늘어선 줄의 자리에 놓인 축은 그 줄을 따라 기운 십자(방향이 다른 두 줄이 만나는 데면 두 줄을 따라) */
function expected(axes: readonly Axis[], { X, Y, n }: Frame, paper: number, wheels: readonly Wheel[], rails: readonly Rail[]): [P2, P2][] {
  const flat = (p: V): P2 => [dot(p, X), dot(p, Y)];
  const plus = ([x, y]: P2, w: number): [P2, P2][] => [[[x - w, y], [x + w, y]], [[x, y - w], [x, y + w]]];
  const rounds = facing(wheels, n).map((w) => ({ c: flat(w.c), r: w.r, at: w.at.map(flat) }));
  const rows = rails.filter((q) => Math.abs(dot(q.a, n)) > 1 - 1e-12).map((q) => {
    const slots = q.slots.map(flat);
    const [p, e] = [slots[0]!, slots[slots.length - 1]!];
    const l = Math.hypot(e[0] - p[0], e[1] - p[1]);
    return { slots, l, u: [(e[0] - p[0]) / l, (e[1] - p[1]) / l] as P2 };
  });
  const shift = ([x, y]: P2, [u, v]: P2, w: number): [P2, P2] => [[x - u * w, y - v * w], [x + u * w, y + v * w]];
  return [...rounds.flatMap((w) => plus(w.c, Math.min(3 * paper, w.r / 2))), ...axes.flatMap(({ a, from, to, r }): [P2, P2][] => {
    const over = Math.min(3 * paper, r / 2);
    if (!a || Math.abs(dot(a, n)) > 1 - 1e-12) {
      const [x, y] = flat(from);
      const on = rounds.filter((w) => w.at.some((p) => Math.hypot(p[0] - x, p[1] - y) < 1e-6 * w.r));
      if (on.length)
        return on.map(({ c, r: big }): [P2, P2] => {
          const [ux, uy] = [(x - c[0]) / big, (y - c[1]) / big];
          const back = Math.min(r + over, Math.max(r, 0.9 * big));
          return [[x - ux * back, y - uy * back], [x + ux * (r + over), y + uy * (r + over)]];
        });
      const own = rows.filter((q) => q.slots.some((p) => Math.hypot(p[0] - x, p[1] - y) < 1e-6 * q.l));
      if (own.length) {
        const [{ u }] = own as [(typeof own)[number]];
        return [...own.map((q) => shift([x, y], q.u, r + over)), ...(own.every((q) => Math.abs(q.u[0] * u[1] - q.u[1] * u[0]) < 1e-6) ? [shift([x, y], [-u[1], u[0]], r + over)] : [])];
      }
      return [[[x - r - over, y], [x + r + over, y]], [[x, y - r - over], [x, y + r + over]]];
    }
    return Math.abs(dot(a, n)) < 1e-9 ? [[flat(add(from, a, -over)), flat(add(to, a, over))]] : [];
  })];
}
/** 정면으로 보이는 줄마다 그어야 할 토막: 보이는 이웃한 두 구멍 사이 */
const joined = (rails: readonly Rail[], { X, Y, n }: Frame): [P2, P2][] =>
  rails.flatMap(({ a, slots, on, seen }) => {
    if (Math.abs(dot(a, n)) < 1 - 1e-12) return [];
    const at = slots.flatMap((p, i) => (on[i] ? [{ p: [dot(p, X), dot(p, Y)] as P2, seen: !seen || seen[i]! }] : []));
    return at.slice(1).flatMap((q, i): [P2, P2][] => (q.seen && at[i]!.seen ? [[at[i]!.p, q.p]] : []));
  });
/** 정면으로 보이고 보이는 축이 하나라도 있는 피치원 */
const facing = (wheels: readonly Wheel[], n: V): Wheel[] => wheels.filter((w) => Math.abs(dot(w.a, n)) > 1 - 1e-12 && (!w.seen || w.seen.some((v) => v)));
/** 피치원에서 그어야 할 토막들(시작 각 · 펼친 각): 모두 보이면 온 바퀴, 아니면 보이는 이웃한 둘 사이 */
function arcsOf(w: Wheel, { X, Y }: Frame): P2[] {
  const flat = (p: V): P2 => [dot(p, X), dot(p, Y)];
  const c = flat(w.c);
  const t = w.at.map((p) => Math.atan2(flat(p)[1] - c[1], flat(p)[0] - c[0]));
  const back = t.length > 2 && t.reduce((s, v, i) => s + ((((t[(i + 1) % t.length]! - v) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)), 0) > 2 * Math.PI + 1e-6;
  const order = back ? [...t].reverse() : t;
  const seen = w.seen && (back ? [...w.seen].reverse() : w.seen);
  return order.flatMap((s, i): P2[] => {
    const j = (i + 1) % order.length;
    return seen && !(seen[i] && seen[j]) ? [] : [[s, turn(order[j]! - s)]];
  });
}
const turn = (t: number): number => ((t % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
/** p가 선분 l에서 near 안인지 */
const onto = (p: P2, [a, b]: readonly [P2, P2], near: number): boolean => {
  const [ux, uy] = [b[0] - a[0], b[1] - a[1]];
  const t = Math.min(1, Math.max(0, ((p[0] - a[0]) * ux + (p[1] - a[1]) * uy) / (ux * ux + uy * uy || 1)));
  return Math.hypot(p[0] - a[0] - ux * t, p[1] - a[1] - uy * t) <= near;
};
const SPOTS = [0.002, 0.11, 0.23, 0.37, 0.5, 0.63, 0.77, 0.89, 0.998];
const alongLine = ([a, b]: readonly [P2, P2]): P2[] => SPOTS.map((t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
const parallel = ([a, b]: readonly [P2, P2], [c, d]: readonly [P2, P2]): boolean => Math.abs((b[0] - a[0]) * (d[1] - c[1]) - (b[1] - a[1]) * (d[0] - c[0])) <= 1e-3 * Math.hypot(b[0] - a[0], b[1] - a[1]) * Math.hypot(d[0] - c[0], d[1] - c[1]);
export interface Count {
  /** 견준 중심선의 자리 · 치수 · 그림 수 */
  spots: number;
  dims: number;
  views: number;
  lines: number;
  /** 571차: 견준 피치원의 자리 · 그어야 할 피치원의 수 */
  arcs: number;
  rounds: number;
  /** 572차: 그어야 할 줄의 토막 수와, 그 토막을 지나는 중심선의 수 */
  gaps: number;
  joins: number;
  bad: string[];
}
/** 다시 읽은 DXF(그림 하나, 또는 제3각법 · 제1각법 셋)의 중심선과 치수를 답과 견준다 */
export function compareCenters(made: Pick<Made, 'axes' | 'rings'> & { rounds?: readonly Wheel[]; rails?: readonly Rail[] }, dxf: Dxf, frames: readonly Frame[], how: 'view' | 'third' | 'first', inch = false, near = 0): Count {
  const out: Count = { spots: 0, dims: 0, views: 0, lines: 0, arcs: 0, rounds: 0, gaps: 0, joins: 0, bad: [] };
  const segs = (e: DxfEntity): [P2, P2] => [e.at[0]! as P2, e.at[e.at.length - 1]! as P2];
  const drawn = dxf.entities.filter((e) => ['VISIBLE', 'TANGENT', 'HIDDEN'].includes(e.layer));
  const center = dxf.entities.filter((e) => e.layer === 'CENTER' && e.type === 'LINE').map(segs);
  const rounds = dxf.entities.filter((e) => e.layer === 'CENTER' && e.type !== 'LINE').map((e) => ({ c: [e.c.get(10)![0]!, e.c.get(20)![0]!] as P2, r: e.c.get(40)![0]!, at: e.at }));
  const circles = drawn.filter((e) => e.type === 'CIRCLE' || e.type === 'ARC').map((e) => ({ c: [e.c.get(10)![0]!, e.c.get(20)![0]!] as P2, r: e.c.get(40)![0]!, at: e.at }));
  let mineRounds = 0;
  const all = drawn.flatMap((e) => e.at);
  const [x0, y0, x1, y1] = all.reduce<number[]>((b, [x, y]) => [Math.min(b[0]!, x), Math.min(b[1]!, y), Math.max(b[2]!, x), Math.max(b[3]!, y)], [Infinity, Infinity, -Infinity, -Infinity]) as Box;
  const boxes = frames.map((f) => boxOf(made.rings, f));
  const [W, H] = [0, 1].map((k) => boxes.map((b) => b[k + 2]! - b[k]!)) as [number[], number[]];
  const size = Math.hypot(x1 - x0, y1 - y0);
  const eps = Math.max(near, size * 3e-5);
  // 읽은 곡선은 꺾은선 표본이라 상자가 조금 작다: 자리는 치수의 보조선 원점(정확한 끝점)에서
  const paper = paperOf(...(frames.length > 1 ? threeSize(W, H) : ([W[0]!, H[0]!] as P2)), inch);
  // 576차: 피치원의 지름 치수(70의 아래 세 비트가 3)는 acrosscheck.ts가 본다
  const flats = dxf.dims.filter((d) => (d.c.get(70)![0]! & 7) === 0);
  const dims = flats.map((d) => ({ d, up: d.c.get(50)![0] === 90, a: [d.c.get(13)![0]!, d.c.get(23)![0]!] as P2, b: [d.c.get(14)![0]!, d.c.get(24)![0]!] as P2 }));
  let next = 0;
  const lines = drawn.filter((e) => e.type === 'LINE').map(segs);
  const seats: Box[] = [];
  frames.forEach((f, i) => {
    const b = boxes[i]!;
    const [h, v] = [dims[next++], dims[next++]];
    out.views++;
    if (!h || !v || h.up || !v.up) return void out.bad.push(`치수가 없음: 그림 ${i}`);
    for (const [x, k, want] of [[h, 0, W[i]!], [v, 1, H[i]!]] as const) {
      out.dims++;
      const ends = [x.a[k], x.b[k]].sort((p, q) => p - q) as P2;
      if (Math.abs(ends[1] - ends[0] - want) > eps || Math.abs(x.d.c.get(42)![0]! - want) > eps) out.bad.push(`치수 ${want}가 ${ends[1] - ends[0]} · ${x.d.c.get(42)![0]}`);
    }
    // 세계(보는 틀) → 도면
    const go = [Math.min(h.a[0], h.b[0]) - b[0], Math.min(v.a[1], v.b[1]) - b[1]] as const;
    seats.push([b[0] + go[0], b[1] + go[1], b[2] + go[0], b[3] + go[1]]);
    const put = (l: readonly [P2, P2]): [P2, P2] => l.map((p) => [p[0] + go[0], p[1] + go[1]]) as [P2, P2];
    const rows = joined(made.rails ?? [], f).map(put);
    const want = [...expected(made.axes, f, paper, made.rounds ?? [], made.rails ?? []).map(put), ...rows];
    const reach = 3.5 * paper;
    const mine = center.filter((l) => l.every((p) => p[0] > b[0] + go[0] - reach && p[0] < b[2] + go[0] + reach && p[1] > b[1] + go[1] - reach && p[1] < b[3] + go[1] + reach));
    out.lines += mine.length;
    out.gaps += rows.length;
    // 앱이 세는 것: 줄의 어느 토막이라도 덮는 중심선
    out.joins += mine.filter((l) => rows.some((q) => parallel(q, l) && [0.01, 0.2, 0.35, 0.5, 0.65, 0.8, 0.99].some((t) => onto([q[0][0] + (q[1][0] - q[0][0]) * t, q[0][1] + (q[1][1] - q[0][1]) * t], l, Math.min(eps, size * 5e-5))))).length;
    // 그어야 할 자리에는 중심선이나 이미 그려진 직선이 있다
    for (const l of want)
      for (const p of alongLine(l)) {
        out.spots++;
        if (![...mine, ...lines].some((q) => parallel(q, l) && onto(p, q, eps))) out.bad.push(`그림 ${i}: 중심선이 없는 자리 ${p.map((q) => q.toFixed(4)).join()}`);
      }
    // 571차: 피치원 — 그어야 할 자리에는 그 원의 토막(또는 이미 그려진 같은 원)이, 그은 자리에는 답의 원이 있다
    const ring = facing(made.rounds ?? [], f.n).map((w) => ({ c: [dot(w.c, f.X) + go[0], dot(w.c, f.Y) + go[1]] as P2, r: w.r, spans: arcsOf(w, f), all: !w.seen || w.seen.every((v) => v), at: w.at.filter((_, k) => !w.seen || w.seen[k]).map((p): P2 => [dot(p, f.X) + go[0], dot(p, f.Y) + go[1]]) }));
    const same = (a: { c: P2; r: number }, b: { c: P2; r: number }): boolean => Math.hypot(a.c[0] - b.c[0], a.c[1] - b.c[1]) <= eps && Math.abs(a.r - b.r) <= eps;
    const covers = (e: { c: P2; r: number; at: P2[] }, p: P2): boolean => e.at.some((q, k) => k > 0 && onto(p, [e.at[k - 1]!, q], e.r * 0.02));
    out.rounds += ring.length;
    for (const w of ring)
      for (const p of w.spans.flatMap(([s, span]) => [0.02, 0.3, 0.5, 0.71, 0.98].map((k): P2 => [w.c[0] + w.r * Math.cos(s + span * k), w.c[1] + w.r * Math.sin(s + span * k)]))) {
        out.arcs++;
        if (![...rounds, ...circles].some((e) => same(e, w) && covers(e, p))) out.bad.push(`그림 ${i}: 피치원이 없는 자리 ${p.map((q) => q.toFixed(4)).join()}`);
      }
    const own = rounds.filter((e) => e.c[0] > b[0] + go[0] - eps && e.c[0] < b[2] + go[0] + eps && e.c[1] > b[1] + go[1] - eps && e.c[1] < b[3] + go[1] + eps);
    mineRounds += own.length;
    for (const e of own) {
      const w = ring.filter((x) => same(e, x));
      if (!w.length) out.bad.push(`그림 ${i}: 답에 없는 피치원 ${e.c.map((q) => q.toFixed(4)).join()} 반지름 ${e.r.toFixed(4)}`);
      // 토막은 보이는 두 축 사이이거나 보이는 축의 곁이다
      else if (!w.some((x) => x.all)) for (const p of e.at) if (!w.some((x) => x.spans.some(([s, span]) => turn(Math.atan2(p[1] - x.c[1], p[0] - x.c[0]) - s + 1e-6) <= span + 2e-6) || x.at.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.3 * e.r))) out.bad.push(`그림 ${i}: 가려진 데를 지나는 피치원`);
      if (circles.some((c) => same(c, e) && c.at.length > 2 && covers(c, e.at[e.at.length >> 1]!))) out.bad.push(`그림 ${i}: 그려진 원과 겹친 피치원`);
    }
    // 그은 자리는 모두 그어야 할 자리이고, 그려진 직선이나 다른 중심선과 겹치지 않는다
    mine.forEach((l, k) => {
      for (const p of alongLine(l)) {
        out.spots++;
        if (!want.some((q) => parallel(q, l) && onto(p, q, eps))) out.bad.push(`그림 ${i}: 답에 없는 중심선 ${p.map((q) => q.toFixed(4)).join()}`);
      }
      // 앱은 그림 하나의 크기의 1e-5까지 같은 직선으로 친다: 세 그림의 크기로는 그 안쪽만
      const mid = alongLine(l)[4]!;
      if ([...lines, ...mine.slice(k + 1)].some((q) => parallel(q, l) && onto(mid, q, size * 1.5e-6))) out.bad.push(`그림 ${i}: 겹친 중심선 ${mid.join()}`);
    });
  });
  if (mineRounds !== rounds.length) out.bad.push(`피치원 ${rounds.length}개 가운데 ${rounds.length - mineRounds}개가 그림 밖`);
  if (out.lines !== center.length) out.bad.push(`중심선 ${center.length}개 가운데 ${center.length - out.lines}개가 그림 밖`);
  // 자리: 위(아래)에서 본 그림은 X를, 오른쪽에서 본 그림은 Z를 맞추고, 치수 그림은 어느 그림과도, 다른 치수와도 겹치지 않는다
  if (frames.length > 1) {
    const [F, T, S] = seats as [Box, Box, Box];
    const gaps = how === 'third' ? [T[1] - F[3], S[0] - F[2]] : [F[1] - T[3], F[0] - S[2]];
    if (Math.abs(F[0] - T[0]) > eps || Math.abs(F[1] - S[1]) > eps || Math.abs(gaps[0]! - gaps[1]!) > eps || gaps[0]! < 0.15 * Math.max(...W, ...H) - eps) out.bad.push(`자리 ${gaps.join()}`);
  }
  const marks = flats.map((d) => markBox(dxf, d.block));
  marks.forEach((m, i) => {
    const [k, own] = [i >> 1, i % 2];
    seats.forEach((s, j) => {
      // 제 그림에서는 바깥에 있다(치수선 방향으로만 나란하다)
      if (over(m, s, eps)) out.bad.push(`치수 ${i}이 그림 ${j}(${k === j ? '제' : '다른'} 그림)를 덮음`);
    });
    marks.slice(i + 1).forEach((q, j) => over(m, q, eps) && !(own === 0 && j === 0) && out.bad.push(`치수 ${i}과 ${i + 1 + j}이 겹침`));
  });
  return out;
}
/** 셋을 놓은 크기: 틈은 가장 큰 그림의 15%(치수 글자가 들어야 해 더 벌어졌으면 그만큼은 용지 배율에 들지 않는다) */
function threeSize(W: readonly number[], H: readonly number[]): P2 {
  const gap = 0.15 * Math.max(...W, ...H);
  return [W[0]! + gap + W[2]!, H[0]! + gap + H[1]!];
}
const over = (a: Box, b: Box, eps: number): boolean => a[0] < b[2] - eps && b[0] < a[2] - eps && a[1] < b[3] - eps && b[1] < a[3] - eps;
/** 치수 그림 가운데 치수선 · 화살촉 · 글자의 상자(보조선은 빼고 — 제 그림의 끝에서 시작한다). 글자 폭은 높이의 배수로 어림한다 */
function markBox(dxf: Dxf, name: string): Box {
  const box: Box = [Infinity, Infinity, -Infinity, -Infinity];
  const put = (x: number, y: number): void => {
    [box[0], box[1], box[2], box[3]] = [Math.min(box[0], x), Math.min(box[1], y), Math.max(box[2], x), Math.max(box[3], y)];
  };
  dxf.blocks.get(name)!.forEach(({ type, c, text }, i) => {
    const v = (k: number): number => c.get(k)?.[0] ?? 0;
    if (type === 'LINE' && i > 1) for (const k of [10, 11]) put(v(k), v(k + 10));
    if (type === 'SOLID') for (const k of [10, 11, 12]) put(v(k), v(k + 10));
    if (type !== 'MTEXT') return;
    const [w, h] = [(text.length * v(40)) / 2, v(40) / 2];
    const up = v(21) > 0.5;
    put(v(10) - (up ? h : w), v(20) - (up ? w : h));
    put(v(10) + (up ? h : w), v(20) + (up ? w : h));
  });
  return box;
}

/** 그 방향에서 보는 카메라(투영도는 방향만 쓴다) */
export const camera = (n: readonly number[]): CameraState => ({ target: [0, 0, 0], distance: 10, ...dirToAngles(n as V, 0), projection: 'perspective', fovY: 1 });
export const load = (w: StepText) => {
  const { scene, surfaces } = stepToSceneDeferred(w.bytes(), { name: 'a.stp' });
  return { scene, surfaces, products: stepProducts(scene), faces: stepFaceIndex(scene), edges: stepEdgeIndex(scene) };
};
export type Loaded = ReturnType<typeof load>;
/** 앱이 투영도 워커에 넘기는 요청을 구조화 복제해 셈하고, 저장한 글을 다시 읽는다 */
export const save = (d: Loaded, what: ProjectWhat, n: readonly number[] = [0, -1, 0], meshes: Loaded['scene']['meshes'] = d.scene.meshes) => {
  const r = projectionDxf(structuredClone({ ...projectRequest(d, meshes, camera(n), what), surfaces: packFaceSurfaces(d.surfaces) }));
  return { ...r, raw: r.text!, dxf: r.text ? readDxf(r.text.replace(/^999\r\n.*\r\n/, '')) : null! };
};
