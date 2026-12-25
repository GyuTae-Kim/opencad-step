/**
 * 588차: 표에서 짓는 판금 STEP과 그 펼친 답(시험 도우미 — 앱의 셈을 쓰지 않는다). 평평한 조각마다 제 좌표의 윤곽이 있고, 굽힘은 부모의 한 변의 일부에 붙는다.
 * 접은 입체는 틀을 하나씩 돌려 짓고, 펼친 답은 같은 표를 평면에서 이어 붙인다. 굽힘 띠의 너비(펼친 길이)는 부르는 쪽이 준다
 */
import { type P3, StepText } from './stepText';

export type P2 = [number, number];
/** 윤곽의 토막: 시작점과, 다음 점까지 원호면 [중심 가로, 중심 세로, 반시계] */
export type Seg2 = { p: P2; arc?: [number, number, boolean] };
export interface Hole {
  c: P2;
  r: number;
  /** 이음선 하나로 닫은 원기둥(아니면 반원 둘) */
  seam?: boolean;
  /** 윗면의 접시 자리 반지름(원뿔은 45°) */
  sink?: number;
  /** 592차: 아랫면에도 같은 접시 자리 */
  both?: boolean;
}
export interface Bend {
  /** 부모 윤곽의 몇째 토막(곧은 것)에, 그 시작에서 얼마 떨어져 붙는지 */
  edge: number;
  at: number;
  wide: number;
  r: number;
  /** 라디안 */
  angle: number;
  up: boolean;
  /** 굽힘에 걸친 네모 창: 가로 두 자리(조각의 x)와 각 두 자리 */
  windows?: [number, number, number, number][];
  /** 없으면 붙는 조각을 부르는 쪽이 따로 짓는다(굽힘 둘이 한 조각으로 이어질 때) */
  panel?: Panel;
}
/** 붙는 조각은 x 0 ~ wide가 굽힘선이고 y가 밖으로 나가는 쪽이다. 첫 토막이 굽힘선 전체 */
export interface Panel {
  ring: Seg2[];
  holes?: Hole[];
  slots?: Seg2[][];
  bends?: Bend[];
  /** 벽을 세우지 않을 토막들(부르는 쪽이 지은 굽힘이 붙는 변) */
  seams?: number[];
}
export const line = (...a: P2[]): Seg2[] => a.map((p) => ({ p }));
export const rectangle = (w: number, h: number): Seg2[] => line([0, 0], [w, 0], [w, h], [0, h]);

const add = (a: P3, b: P3, k = 1): P3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const mix = (a: P3, i: number, b: P3, j: number): P3 => [a[0] * i + b[0] * j, a[1] * i + b[1] * j, a[2] * i + b[2] * j];
const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const minus = (a: P3): P3 => [-a[0], -a[1], -a[2]];

type Circle = { o: P3; z: P3; r: number };
/** poles: 매듭이 둘씩 겹친 3차 B-스플라인의 조절점(적은 쪽으로 한 번만) */
type Curve = Circle | { poles: P3[] } | null;
/** 방향이 있는 모서리: 곧거나, z를 오른손으로 도는 원호거나 스플라인 */
interface Edge3 {
  a: P3;
  b: P3;
  c: Curve;
}
const turnBack = (c: Curve): Curve => (c && 'z' in c ? { ...c, z: minus(c.z) } : c);
interface Frame {
  o: P3;
  x: P3;
  y: P3;
  n: P3;
}
type Skin = 'plane' | { o: P3; z: P3; r: number; out: boolean };

/** 접은 입체. place는 뿌리 조각의 틀 */
export class Folded {
  private vertices = new Map<string, number>();
  private edges = new Map<string, { id: number; a: string }>();
  readonly faces: number[] = [];
  constructor(
    readonly w: StepText,
    readonly t: number,
    readonly digits?: number,
  ) {}
  private round(p: P3): P3 {
    return this.digits === undefined ? p : (p.map((v) => Number(v.toFixed(this.digits))) as P3);
  }
  private key(p: P3): string {
    return p.map((v) => (Math.round(v * 1e5) / 1e5 + 0).toFixed(5)).join();
  }
  private vertex(p: P3): number {
    const k = this.key(p);
    let v = this.vertices.get(k);
    if (v === undefined) this.vertices.set(k, (v = this.w.vertex(this.round(p))));
    return v;
  }
  private oe({ a, b, c: curve }: Edge3): number {
    const c = curve && 'poles' in curve ? null : curve;
    const free = curve && 'poles' in curve ? curve.poles : null;
    const mid = free ? free[free.length >> 1]! : c ? this.midOf(a, b, c) : mix(a, 0.5, b, 0.5);
    const k = [...[this.key(a), this.key(b)].sort(), this.key(mid)].join(' ');
    let e = this.edges.get(k);
    if (!e) {
      const [p, q] = [this.vertex(a), this.vertex(b)];
      const id = free ? this.w.edge(this.vertex(free[0]!), this.vertex(free[free.length - 1]!), this.spline(free)) : c ? this.w.edge(p, q, this.w.circle(this.round(c.o), c.r, c.z, this.unit(add(a, c.o, -1)))) : this.w.edge(p, q, this.w.line(this.round(a), this.round(b)));
      this.edges.set(k, (e = { id, a: free ? this.key(free[0]!) : c && this.key(a) === this.key(b) ? c.z.join() : this.key(a) }));
    }
    return this.w.oe(e.id, e.a === (c && this.key(a) === this.key(b) ? c.z.join() : this.key(a)));
  }
  private spline(poles: readonly P3[]): number {
    const n = poles.length / 2 - 1;
    const mult = Array.from({ length: n + 1 }, (_, i) => (i && i < n ? 2 : 4));
    return this.w.add('B_SPLINE_CURVE_WITH_KNOTS', `'',3,(${poles.map((p) => `#${this.w.pt(p)}`).join(',')}),.UNSPECIFIED.,.F.,.F.,(${mult.join(',')}),(${mult.map((_, i) => `${i}.`).join(',')}),.UNSPECIFIED.`);
  }
  private unit(a: P3): P3 {
    const l = Math.hypot(...a);
    return [a[0] / l, a[1] / l, a[2] / l];
  }
  private midOf(a: P3, b: P3, { o, z }: Circle): P3 {
    const [u, v] = [add(a, o, -1), add(b, o, -1)];
    const w = cross(z, u);
    let turn = Math.atan2(v[0] * w[0] + v[1] * w[1] + v[2] * w[2], u[0] * v[0] + u[1] * v[1] + u[2] * v[2]);
    if (turn <= 1e-9) turn += 2 * Math.PI;
    return add(o, mix(u, Math.cos(turn / 2), w, Math.sin(turn / 2)));
  }
  /** 면 하나: 고리들은 바깥에서 보아 재료가 왼쪽 */
  face(loops: Edge3[][], skin: Skin, n: P3): void {
    const { w } = this;
    const bounds = loops.map((l, i) => w.bound(w.loop(l.map((e) => this.oe(e))), i === 0));
    if (skin === 'plane') this.faces.push(w.face(bounds, w.plane(this.round(loops[0]![0]!.a), n, this.unit(Math.abs(n[0]) < 0.6 ? cross(n, [1, 0, 0]) : cross(n, [0, 1, 0])))));
    else this.faces.push(w.face(bounds, w.add('CYLINDRICAL_SURFACE', `'',#${w.ax2(this.round(skin.o), skin.z, this.unit(Math.abs(skin.z[0]) < 0.6 ? cross(skin.z, [1, 0, 0]) : cross(skin.z, [0, 1, 0])))},${skin.r}`), skin.out));
  }
  /** 윗면의 모서리 e와 밑면의 짝 d 사이의 벽 */
  wall(e: Edge3, d: Edge3, skin: Skin, n: P3): void {
    const back = (x: Edge3): Edge3 => ({ a: x.b, b: x.a, c: turnBack(x.c) });
    this.face([[back(e), { a: e.a, b: d.a, c: null }, d, { a: d.b, b: e.b, c: null }]], skin, n);
  }
  panel({ ring, holes = [], slots = [], bends = [], seams }: Panel, f: Frame, root = true): void {
    const { t } = this;
    const put = (p: P2, deep = 0): P3 => add(add(add(f.o, f.x, p[0]), f.y, p[1]), f.n, -deep);
    const top: Edge3[][] = [];
    const bottom: Edge3[][] = [];
    const edge = (a: P2, b: P2, arc: Seg2['arc'], deep = 0): Edge3 => ({ a: put(a, deep), b: put(b, deep), c: arc ? { o: put([arc[0], arc[1]], deep), z: arc[2] ? f.n : minus(f.n), r: Math.hypot(a[0] - arc[0], a[1] - arc[1]) } : null });
    const loop = (segs: { a: P2; b: P2; arc?: Seg2['arc']; free: boolean }[]): void => {
      const e = segs.map((s) => edge(s.a, s.b, s.arc));
      const d = segs.map((s) => edge(s.a, s.b, s.arc, t));
      top.push(e);
      bottom.push(d.map((x) => ({ a: x.b, b: x.a, c: turnBack(x.c) })).reverse());
      segs.forEach((s, i) => {
        if (!s.free) return;
        const c = e[i]!.c;
        const l = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]);
        this.wall(e[i]!, d[i]!, c && 'z' in c ? { o: c.o, z: f.n, r: c.r, out: s.arc![2] } : 'plane', add(mix(f.x, (s.b[1] - s.a[1]) / l, f.y, -(s.b[0] - s.a[0]) / l), [0, 0, 0]));
      });
    };
    loop(
      ring.flatMap(({ p, arc }, i) => {
        const b = ring[(i + 1) % ring.length]!.p;
        if (seams ? seams.includes(i) : !root && i === 0) return [{ a: p, b, free: false }];
        const own = bends.filter((x) => x.edge === i).sort((x, y) => x.at - y.at);
        const l = Math.hypot(b[0] - p[0], b[1] - p[1]);
        const go = (s: number): P2 => (s === 0 ? p : s === l ? b : [p[0] + ((b[0] - p[0]) * s) / l, p[1] + ((b[1] - p[1]) * s) / l]);
        let from = 0;
        const out: { a: P2; b: P2; arc?: Seg2['arc']; free: boolean }[] = [];
        for (const x of own) {
          if (x.at > from) out.push({ a: go(from), b: go(x.at), free: true });
          from = Math.abs(x.at + x.wide - l) < 1e-9 ? l : x.at + x.wide;
          out.push({ a: go(x.at), b: go(from), free: false });
        }
        if (from < l) out.push({ a: go(from), b, arc, free: true });
        return out;
      }),
    );
    for (const s of slots) loop(s.map(({ p, arc }, i) => ({ a: p, b: s[(i + 1) % s.length]!.p, arc, free: true })));
    for (const h of holes) this.hole(h, f, top, bottom);
    this.face(top, 'plane', f.n);
    this.face(bottom, 'plane', minus(f.n));
    for (const b of bends) this.bend(b, ring, f);
  }
  private hole({ c, r, seam, sink, both }: Hole, f: Frame, top: Edge3[][], bottom: Edge3[][]): void {
    const { t, w } = this;
    const put = (p: P2, deep: number): P3 => add(add(add(f.o, f.x, p[0]), f.y, p[1]), f.n, -deep);
    const ringAt = (rad: number, deep: number, ccw: boolean): Edge3[] => {
      const [a, b] = [put([c[0] + rad, c[1]], deep), put([c[0] - rad, c[1]], deep)];
      const curve = { o: put(c, deep), z: ccw ? f.n : minus(f.n), r: rad };
      return seam ? [{ a, b: a, c: curve }] : [{ a, b, c: curve }, { a: b, b: a, c: curve }];
    };
    const deep = sink ? sink - r : 0;
    const between = (r0: number, d0: number, r1: number, d1: number, surface: number): void => {
      const [e, d] = [ringAt(r0, d0, true), ringAt(r1, d1, false)];
      const down = (x: number): Edge3 => ({ a: put([c[0] + x * r0, c[1]], d0), b: put([c[0] + x * r1, c[1]], d1), c: null });
      const rev = (x: Edge3): Edge3 => ({ a: x.b, b: x.a, c: null });
      const loops = seam ? [[e[0]!, down(1), d[0]!, rev(down(1))]] : [[e[0]!, down(-1), d[1]!, rev(down(1))], [e[1]!, down(1), d[0]!, rev(down(-1))]];
      for (const l of loops) this.faces.push(w.face([w.bound(w.loop(l.map((x) => this.oe(x))))], surface, false));
    };
    if (sink) between(sink, 0, r, deep, w.add('CONICAL_SURFACE', `'',#${w.ax2(put(c, deep), f.n, f.x)},${r},${Math.PI / 4}`));
    const low = both ? t - deep : t;
    between(r, deep, r, low, w.add('CYLINDRICAL_SURFACE', `'',#${w.ax2(put(c, 0), f.n, f.x)},${r}`));
    if (both) between(r, low, sink!, t, w.add('CONICAL_SURFACE', `'',#${w.ax2(put(c, low), minus(f.n), f.x)},${r},${Math.PI / 4}`));
    top.push(ringAt(sink ?? r, 0, false));
    bottom.push(ringAt(both ? sink! : r, t, true));
  }
  private bend({ edge, at, wide, r, angle, up, windows = [], panel }: Bend, ring: readonly Seg2[], f: Frame): void {
    const { t } = this;
    const [p, q] = [ring[edge]!.p, ring[(edge + 1) % ring.length]!.p];
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const d: P2 = [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
    const x = mix(f.x, -d[0], f.y, -d[1]);
    const y = mix(f.x, d[1], f.y, -d[0]);
    const b = add(add(f.o, f.x, p[0] + d[0] * (at + wide)), f.y, p[1] + d[1] * (at + wide));
    const c = add(b, f.n, up ? r : -(t + r));
    const s = up ? 1 : -1;
    const normal = (a: number): P3 => mix(f.n, Math.cos(a), y, -s * Math.sin(a));
    const [rt, rb] = up ? [r, r + t] : [r + t, r];
    const skin = (rad: number) => (u: number, a: number): P3 => add(add(c, normal(a), -s * rad), x, u);
    const [T, B] = [skin(rt), skin(rb)];
    // 각이 커지는 쪽으로 도는 축
    const z = mix(x, s, x, 0);
    const arc = (rad: number, on: (u: number, a: number) => P3) => (u: number, a0: number, a1: number): Edge3 => ({ a: on(u, a0), b: on(u, a1), c: { o: add(c, x, u), z: a1 > a0 ? z : minus(z), r: rad } });
    const straight = (on: (u: number, a: number) => P3) => (a: number, u0: number, u1: number): Edge3 => ({ a: on(u0, a), b: on(u1, a), c: null });
    const [at3, ab3, lt, lb] = [arc(rt, T), arc(rb, B), straight(T), straight(B)];
    const rev = (e: Edge3): Edge3 => ({ a: e.b, b: e.a, c: turnBack(e.c) });
    const top: Edge3[][] = [[lt(0, 0, wide), at3(wide, 0, angle), lt(angle, wide, 0), at3(0, angle, 0)]];
    const bottom: Edge3[][] = [[ab3(0, 0, angle), lb(angle, 0, wide), ab3(wide, angle, 0), lb(0, wide, 0)]];
    this.wall(at3(wide, 0, angle), ab3(wide, 0, angle), 'plane', x);
    this.wall(at3(0, angle, 0), ab3(0, angle, 0), 'plane', minus(x));
    for (const [u0, u1, a0, a1] of windows) {
      const e = [at3(u0, a0, a1), lt(a1, u0, u1), at3(u1, a1, a0), lt(a0, u1, u0)];
      const g = [ab3(u0, a0, a1), lb(a1, u0, u1), ab3(u1, a1, a0), lb(a0, u1, u0)];
      top.push(e);
      bottom.push(g.map(rev).reverse());
      const along = (a: number): P3 => mix(y, Math.cos(a), f.n, s * Math.sin(a));
      [x, minus(along(a1)), minus(x), along(a0)].forEach((n, i) => this.wall(e[i]!, g[i]!, 'plane', n));
    }
    this.face(top, { o: c, z: x, r: rt, out: !up }, x);
    this.face(bottom, { o: c, z: x, r: rb, out: up }, x);
    if (panel) this.panel(panel, { o: T(0, angle), x, y: mix(y, Math.cos(angle), f.n, s * Math.sin(angle)), n: normal(angle) }, false);
  }
}
export function foldSheet(w: StepText, root: Panel, t: number, frame: Frame = { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], n: [0, 0, 1] }, digits?: number): number {
  const b = new Folded(w, t, digits);
  b.panel(root, frame);
  return w.solid(b.faces);
}

/** 위로 90° 굽힌 ㄱ자(가로 60 · 바닥 40 · 날개 25)의 가운데를 굽힘을 가로질러 네모로 뚫은 것: 가로 20 ~ 40, 바닥 쪽으로 10, 날개 쪽으로 8. 굽힘이 둘로 갈려 바닥과 날개가 두 길로 이어진다 */
export function slottedBend(w: StepText, t: number, r: number): number {
  const f = new Folded(w, t);
  const bend = (edge: number): Bend => ({ edge, at: 0, wide: 20, r, angle: Math.PI / 2, up: true });
  f.panel({ ring: line([0, -40], [60, -40], [60, 0], [40, 0], [40, -10], [20, -10], [20, 0], [0, 0]), bends: [bend(2), bend(6)] }, { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], n: [0, 0, 1] });
  f.panel({ ring: line([0, 0], [20, 0], [20, 8], [40, 8], [40, 0], [60, 0], [60, 25], [0, 25]), seams: [0, 4] }, { o: [0, r, r], x: [1, 0, 0], y: [0, 0, 1], n: [0, -1, 0] });
  return w.solid(f.faces);
}

/** 위로 90° 굽힌 ㄱ자(가로 60 · 바닥 40 · 날개 h)를 접은 채 위에서 뚫은 구멍: 가운데가 굽힘이 시작하는 선 위의 가로 30 자리. 구멍 벽은 원기둥이라 안쪽 면과 바깥 면의 모양이 다르다 */
export function drilledBend(w: StepText, { t, r, bore, h }: { t: number; r: number; bore: number; h: number }): number {
  const f = new Folded(w, t);
  const half = Math.PI / 2;
  const on = (rad: number) => (x: number, a: number): P3 => [x, rad * Math.sin(a), r - rad * Math.cos(a)];
  const seg = (a: P3, b: P3): Edge3 => ({ a, b, c: null });
  const back = (e: Edge3): Edge3 => ({ a: e.b, b: e.a, c: turnBack(e.c) });
  const loop = (l: readonly Edge3[]): Edge3[] => l.map(back).reverse();
  /** 두 겉면(안쪽 반지름 r, 바깥 r + t)의 모서리들 */
  const [T, B] = [[r, 0], [r + t, -t]].map(([rad, z]) => {
    const p = on(rad!);
    const arc = (x: number): Edge3 => ({ a: p(x, 0), b: p(x, half), c: { o: [x, 0, r], z: [1, 0, 0], r: rad! } });
    // 드릴 각 φ마다 굽은 면 위의 점과 도함수 → 3차 조각들
    const n = 24;
    const knot = (i: number): { p: P3; d: P3 } => {
      const v = (Math.PI * i) / n;
      const y = bore * Math.sin(v);
      const s = Math.sqrt(rad! ** 2 - y * y);
      return { p: [30 + bore * Math.cos(v), y, r - s], d: [(-bore * Math.sin(v) * Math.PI) / n, (bore * Math.cos(v) * Math.PI) / n, (y * bore * Math.cos(v) * Math.PI) / n / s] };
    };
    const poles: P3[] = [knot(0).p];
    for (let i = 0; i < n; i++) poles.push(add(knot(i).p, knot(i).d, 1 / 3), add(knot(i + 1).p, knot(i + 1).d, -1 / 3));
    poles.push(knot(n).p);
    const [east, west]: P3[] = [[30 + bore, 0, z!], [30 - bore, 0, z!]];
    return { p, arc, z: z!, east: east!, west: west!, curve: { a: east!, b: west!, c: { poles } } as Edge3, bow: { a: east!, b: west!, c: { o: [30, 0, z!], z: [0, 0, -1], r: bore } } as Edge3 };
  }) as [Side, Side];
  type Side = { p: (x: number, a: number) => P3; arc: (x: number) => Edge3; z: number; east: P3; west: P3; curve: Edge3; bow: Edge3 };
  const floor = ({ p, z, east, west, bow }: Side): Edge3[] => [seg([0, -40, z], [60, -40, z]), seg([60, -40, z], p(60, 0)), seg(p(60, 0), east), bow, seg(west, p(0, 0)), seg(p(0, 0), [0, -40, z])];
  const curl = ({ p, arc, east, west, curve }: Side): Edge3[] => [seg(p(0, 0), west), back(curve), seg(east, p(60, 0)), arc(60), seg(p(60, half), p(0, half)), back(arc(0))];
  const wing = ({ p }: Side): Edge3[] => {
    const [a, b] = [p(0, half), p(60, half)];
    return [seg(a, b), seg(b, add(b, [0, 0, h])), seg(add(b, [0, 0, h]), add(a, [0, 0, h])), seg(add(a, [0, 0, h]), a)];
  };
  f.face([floor(T)], 'plane', [0, 0, 1]);
  f.face([loop(floor(B))], 'plane', [0, 0, -1]);
  f.face([curl(T)], { o: [0, 0, r], z: [1, 0, 0], r, out: false }, [1, 0, 0]);
  f.face([loop(curl(B))], { o: [0, 0, r], z: [1, 0, 0], r: r + t, out: true }, [1, 0, 0]);
  f.face([wing(T)], 'plane', [0, -1, 0]);
  f.face([loop(wing(B))], 'plane', [0, 1, 0]);
  // 벽: 바닥과 날개의 곧은 변, 굽힘의 두 끝, 구멍의 두 반쪽
  const [ft, fb, wt, wb] = [floor(T), floor(B), wing(T), wing(B)];
  f.wall(ft[0]!, fb[0]!, 'plane', [0, -1, 0]);
  f.wall(ft[1]!, fb[1]!, 'plane', [1, 0, 0]);
  f.wall(ft[5]!, fb[5]!, 'plane', [-1, 0, 0]);
  f.wall(wt[1]!, wb[1]!, 'plane', [1, 0, 0]);
  f.wall(wt[2]!, wb[2]!, 'plane', [0, 0, 1]);
  f.wall(wt[3]!, wb[3]!, 'plane', [-1, 0, 0]);
  f.wall(T.arc(60), B.arc(60), 'plane', [1, 0, 0]);
  f.wall(back(T.arc(0)), back(B.arc(0)), 'plane', [-1, 0, 0]);
  const drill = { o: [30, 0, 0] as P3, z: [0, 0, 1] as P3, r: bore, out: false };
  f.wall(T.bow, B.bow, drill, [0, 0, 1]);
  f.wall(back(T.curve), back(B.curve), drill, [0, 0, 1]);
  return w.solid(f.faces);
}

/** 펼친 답: 고리들(바깥이 먼저)과 굽힘선 */
export interface FlatAnswer {
  loops: Seg2[][];
  bends: { a: P2; b: P2; r: number; angle: number; up: boolean }[];
}
export function flatAnswer(root: Panel, wide: (b: Bend) => number): FlatAnswer {
  const out: FlatAnswer = { loops: [[]], bends: [] };
  const go = (n: Panel, o: P2, x: P2, first: boolean): Seg2[] => {
    const y: P2 = [-x[1], x[0]];
    const put = (p: P2): P2 => [o[0] + x[0] * p[0] + y[0] * p[1], o[1] + x[1] * p[0] + y[1] * p[1]];
    const seg = (s: Seg2): Seg2 => ({ p: put(s.p), ...(s.arc ? { arc: [...put([s.arc[0], s.arc[1]]), s.arc[2]] as [number, number, boolean] } : {}) });
    for (const h of n.holes ?? []) out.loops.push([{ p: put([h.c[0] + h.r, h.c[1]]), arc: [...put(h.c), false] as [number, number, boolean] }]);
    for (const s of n.slots ?? []) out.loops.push(s.map(seg));
    return n.ring.flatMap((s, i): Seg2[] => {
      if (!first && i === 0) return [];
      const q = n.ring[(i + 1) % n.ring.length]!.p;
      const l = Math.hypot(q[0] - s.p[0], q[1] - s.p[1]);
      const d: P2 = [(q[0] - s.p[0]) / l, (q[1] - s.p[1]) / l];
      const mine: Seg2[] = [seg(s)];
      for (const b of (n.bends ?? []).filter((k) => k.edge === i).sort((k, m) => k.at - m.at)) {
        const w = wide(b);
        const on = (u: number, v: number): P2 => put([s.p[0] + d[0] * (b.at + b.wide - u) + d[1] * v, s.p[1] + d[1] * (b.at + b.wide - u) - d[0] * v]);
        const [kx, ko] = [on(1, 0), on(0, 0)];
        out.bends.push(...spansOf(b).map(([u0, u1]) => ({ a: on(u0, w / 2), b: on(u1, w / 2), r: b.r, angle: b.angle, up: b.up })));
        for (const [u0, u1, a0, a1] of b.windows ?? []) out.loops.push(([[u0, a0], [u0, a1], [u1, a1], [u1, a0]] as const).map(([u, a]) => ({ p: on(u, (a / b.angle) * w) })));
        mine.push({ p: on(b.wide, 0) }, ...go(b.panel!, on(0, w), [kx[0] - ko[0], kx[1] - ko[1]], false), { p: on(0, w) }, { p: on(0, 0) });
      }
      return mine;
    });
  };
  out.loops[0] = go(root, [0, 0], [1, 0], true);
  return out;
}
/** 굽힘선에서 창을 뺀 구간들 */
function spansOf({ wide, angle, windows = [] }: Bend): P2[] {
  let left: P2[] = [[0, wide]];
  for (const [u0, u1, a0, a1] of windows) if (a0 < angle / 2 && a1 > angle / 2) left = left.flatMap(([a, b]): P2[] => (u0 >= b || u1 <= a ? [[a, b]] : ([[a, u0], [u1, b]] as P2[]).filter(([p, q]) => q > p + 1e-9)));
  return left;
}
