/**
 * 562차: 투영도의 보임 · 숨음을 앱과 다른 셈으로 견주는 도우미. 상자 · 구멍 상자 · 원뿔대 · 구를 저마다의 식(시선이 안을 지나는 토막)으로만 다루고
 * 면 표 · 모서리 표 · 화면 삼각형과 앱의 투영 코드를 쓰지 않는다
 */
import type { DxfEntity } from './dxfread';
import { extrude, pts, rect, rev, revolve, type Seg } from './solids';
import { sphere, StepText, type P3 } from './stepText';

export type V = [number, number, number];
type Span = [number, number];
export const dot = (a: readonly number[], b: readonly number[]): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
export const cross = (a: readonly number[], b: readonly number[]): V => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
export const unit = (a: readonly number[]): V => a.map((v) => v / Math.hypot(...a)) as V;
const add = (a: readonly number[], b: readonly number[], t = 1): V => [a[0]! + b[0]! * t, a[1]! + b[1]! * t, a[2]! + b[2]! * t];

/** 자리를 바꿔 가며 쓰는 글쓴이(m의 세 줄이 x · y · z) */
export class Placed extends StepText {
  m: P3[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  o: P3 = [0, 0, 0];
  private t(p: P3): P3 {
    return this.m.map((r) => dot(r, p)) as P3;
  }
  override pt(p: P3): number {
    return super.pt(this.t(p).map((v, k) => Number((v + this.o[k]!).toFixed(12))) as P3);
  }
  override dir(d: P3): number {
    return super.dir(this.t(d).map((v) => Number(v.toFixed(12))) as P3);
  }
}
/** 정해진 차례의 난수(mulberry32) */
export const rng = (seed: number) => (): number => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const spin = (a: number, b: number, c: number): V[] => {
  const mul = (p: V[], q: V[]): V[] => p.map((r) => [0, 1, 2].map((j) => dot(r, [q[0]![j]!, q[1]![j]!, q[2]![j]!])) as V);
  const [ca, sa, cb, sb, cc, sc] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b), Math.cos(c), Math.sin(c)];
  return mul(mul([[ca, -sa, 0], [sa, ca, 0], [0, 0, 1]], [[1, 0, 0], [0, cb, -sb], [0, sb, cb]]), [[cc, -sc, 0], [sc, cc, 0], [0, 0, 1]]);
};

interface Line {
  at: (t: number) => V;
  round: boolean;
}
export interface Body {
  /** p에서 n 쪽으로 간 직선이 안을 지나는 토막들 */
  spans: (p: V, n: V) => Span[];
  /** 모서리와, n에서 본 윤곽선 */
  lines: (n: V) => Line[];
}
/** 면을 조금 안으로(스치는 것을 안으로 세지 않게) */
const E = 1e-6;
const slab = (d: number, v: number, lo: number, hi: number): Span => {
  if (Math.abs(v) < 1e-12) return d > lo && d < hi ? [-Infinity, Infinity] : [1, 0];
  const [a, b] = [(lo - d) / v, (hi - d) / v];
  return a < b ? [a, b] : [b, a];
};
const both = (...s: Span[]): Span => [Math.max(...s.map((x) => x[0])), Math.min(...s.map((x) => x[1]))];
/** A t² + 2B t + C < 0 */
const quad = (A: number, B: number, C: number): Span[] => {
  if (Math.abs(A) < 1e-14) return Math.abs(B) < 1e-14 ? (C < 0 ? [[-Infinity, Infinity]] : []) : [B > 0 ? [-Infinity, -C / 2 / B] : [-C / 2 / B, Infinity]];
  const q = B * B - A * C;
  if (q <= 0) return A > 0 ? [] : [[-Infinity, Infinity]];
  const [a, b] = [(-B - Math.sqrt(q)) / Math.abs(A), (-B + Math.sqrt(q)) / Math.abs(A)];
  return A > 0 ? [[a, b]] : [[-Infinity, -b], [-a, Infinity]];
};
const line = (a: V, b: V): Line => ({ at: (t) => add(a, add(b, a, -1), t), round: false });
const ring = (r: number, z: number, x = 0, y = 0): Line => ({ at: (t) => [x + r * Math.cos(2 * Math.PI * t), y + r * Math.sin(2 * Math.PI * t), z], round: true });
const disc = (x: number, y: number, r: number): Seg[] => [{ p: [x + r, y], arc: [x, y, true] }, { p: [x - r, y], arc: [x, y, true] }];

function make(kind: string, w: Placed, R: () => number, grid: boolean): { solid: number; body: Body } {
  const [m, o] = [w.m, w.o];
  const inside = (p: V): V => {
    const v = add(p, o, -1);
    return [0, 1, 2].map((k) => m[0]![k]! * v[0] + m[1]![k]! * v[1] + m[2]![k]! * v[2]) as V;
  };
  const turn = (n: V): V => inside(add(n, o));
  const placed = (spans: Body['spans'], lines: Body['lines']): Body => ({
    spans: (p, n) => spans(inside(p), turn(n)).filter((s) => s[1] > s[0]),
    lines: (n) => lines(turn(n)).map((l) => ({ ...l, at: (t) => add(m.map((r) => dot(r, l.at(t))), o) })),
  });
  const num = (a: number, b: number): number => (grid ? Math.round(a + (b - a) * R()) : Number((a + (b - a) * R()).toFixed(3)));
  if (kind.includes('상자')) {
    const h: V = [num(8, 26), num(8, 26), num(4, 20)];
    const at = Array.from({ length: 8 }, (_, i): V => [i & 1 ? h[0] : 0, i & 2 ? h[1] : 0, i & 4 ? h[2] : 0]);
    const sides = at.flatMap((p, i) => [1, 2, 4].filter((k) => !(i & k)).map((k) => line(p, at[i | k]!)));
    const box = (p: V, n: V): Span => both(...[0, 1, 2].map((k) => slab(p[k]!, n[k]!, E, h[k]! - E)));
    if (kind === '상자') return { solid: extrude(w, [rect(0, 0, h[0], h[1])], 0, h[2]), body: placed((p, n) => [box(p, n)], () => sides) };
    const [x, y] = [h[0] / 2, h[1] / 2];
    const r = Number((Math.min(h[0], h[1]) * (0.15 + 0.25 * R())).toFixed(3));
    const bore = (p: V, n: V): Span[] => quad(n[0] ** 2 + n[1] ** 2, (p[0] - x) * n[0] + (p[1] - y) * n[1], (p[0] - x) ** 2 + (p[1] - y) ** 2 - (r + E) ** 2);
    return {
      solid: extrude(w, [rect(0, 0, h[0], h[1]), rev(disc(x, y, r))], 0, h[2]),
      body: placed(
        (p, n) => bore(p, n).reduce<Span[]>((s, [a, b]) => s.flatMap(([c, d]): Span[] => [[c, Math.min(d, a)], [Math.max(c, b), d]]), [box(p, n)]),
        (n) => {
          const l = Math.hypot(n[0], n[1]);
          return [...sides, ring(r, 0, x, y), ring(r, h[2], x, y), ...(l > 1e-9 ? [1, -1].map((s) => line([x - (s * r * n[1]) / l, y + (s * r * n[0]) / l, 0], [x - (s * r * n[1]) / l, y + (s * r * n[0]) / l, h[2]])) : [])];
        },
      ),
    };
  }
  if (kind === '구') {
    const r = num(4, 13);
    const great = (n: V): Line => {
      const e = unit(cross(n, Math.abs(n[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0]));
      const g = cross(n, e);
      return { round: true, at: (t) => add([0, 0, 0].map((_, k) => e[k]! * r * Math.cos(2 * Math.PI * t)), g, r * Math.sin(2 * Math.PI * t)) };
    };
    return { solid: sphere(w, r), body: placed((p, n) => quad(1, dot(p, n), dot(p, p) - (r - E) ** 2), (n) => [great(n)]) };
  }
  const h = num(6, 30);
  const r0 = num(3, 12);
  const r1 = kind === '원기둥' ? r0 : kind === '원뿔' ? 0 : r0 * 0.5;
  const k = (r1 - r0) / h;
  return {
    solid: revolve(w, r1 ? pts([0, 0], [r0, 0], [r1, h], [0, h]) : pts([0, 0], [r0, 0], [0, h])),
    body: placed(
      (p, n) => {
        const r = r0 + k * p[2] - E;
        return quad(n[0] ** 2 + n[1] ** 2 - k * k * n[2] ** 2, p[0] * n[0] + p[1] * n[1] - k * n[2] * r, p[0] ** 2 + p[1] ** 2 - r * r).map((s) => both(s, slab(p[2], n[2], E, h - E)));
      },
      (n) => {
        const c = (k * n[2]) / Math.hypot(n[0], n[1]);
        const b = Math.atan2(n[1], n[0]);
        const walls = Math.abs(c) < 1 ? [1, -1].map((s) => b + s * Math.acos(c)) : [];
        return [ring(r0, 0), ...(r1 ? [ring(r1, h)] : []), ...walls.map((a) => line([r0 * Math.cos(a), r0 * Math.sin(a), 0], [r1 * Math.cos(a), r1 * Math.sin(a), h]))];
      },
    ),
  };
}

/** 옆면이 2차 B-스플라인 모선을 돌린 자유 곡면인 병: 반지름이 높이 t(0 ~ 1)에서 (1−t)²·a + 2t(1−t)·b + t²·c */
export function urn(w: StepText, [a, b, c]: V, h: number): number {
  const side = (): number => w.add('B_SPLINE_CURVE_WITH_KNOTS', `'',2,(${[[a, 0], [b, h / 2], [c, h]].map(([x, z]) => `#${w.pt([x!, 0, z!])}`).join(',')}),.UNSPECIFIED.,.F.,.F.,(3,3),(0.,1.),.UNSPECIFIED.`);
  const ends = [w.vertex([a, 0, 0]), w.vertex([c, 0, h])];
  const rings = [w.edge(ends[0]!, ends[0]!, w.circle([0, 0, 0], a)), w.edge(ends[1]!, ends[1]!, w.circle([0, 0, h], c))];
  const seam = w.edge(ends[0]!, ends[1]!, side());
  const wall = w.add('SURFACE_OF_REVOLUTION', `'',#${side()},#${w.add('AXIS1_PLACEMENT', `'',#${w.pt([0, 0, 0])},#${w.dir([0, 0, 1])}`)}`);
  return w.solid(
    [
      w.face([w.bound(w.loop([w.oe(rings[0]!, true), w.oe(seam, true), w.oe(rings[1]!, false), w.oe(seam, false)]))], wall),
      w.face([w.bound(w.loop([w.oe(rings[0]!, false)]))], w.plane([0, 0, 0], [0, 0, -1])),
      w.face([w.bound(w.loop([w.oe(rings[1]!, true)]))], w.plane([0, 0, h])),
    ],
    '',
  );
}

/** [a, b]를 잘게 나눠 f의 부호가 바뀌는 자리 */
const zeros = (f: (t: number) => number, a: number, b: number): number[] => {
  const out: number[] = [];
  for (let i = 0; i < 500; i++) {
    let [l, h] = [a + ((b - a) * i) / 500, a + ((b - a) * (i + 1)) / 500];
    const up = f(h) > 0;
    if (f(l) > 0 === up) continue;
    for (let k = 0; k < 50; k++) {
      const m = (l + h) / 2;
      if (f(m) > 0 === up) h = m;
      else l = m;
    }
    out.push((l + h) / 2);
  }
  return out;
};
/** p에서 n 쪽으로 [a, b]를 가며 out < 0인 토막들 */
const march = (out: (t: number) => number, [a, b]: Span): Span[] => {
  if (!(b > a)) return [];
  const cuts = [a, ...zeros(out, a, b), b];
  return cuts.slice(1).flatMap((t, i): Span[] => (out((t + cuts[i]!) / 2) < 0 ? [[cuts[i]!, t]] : []));
};
/**
 * 안에서 꺾인 지붕(tests/solids.ts의 arched — 밑변 20)의 식. poles는 지붕 곡선의 조절점(x가 토막마다 고르게 줄어야 한다), ridges는 뾰족한 조절점의 번호
 */
export function roofBody(degree: number, poles: readonly (readonly [x: number, y: number])[], h: number, ridges: readonly number[]): Body {
  const B = (c: readonly number[], t: number): number => (c.length === 1 ? c[0]! : B(c.slice(1).map((v, i) => c[i]! * (1 - t) + v * t), t));
  const pieces = Array.from({ length: (poles.length - 1) / degree }, (_, j) => poles.slice(j * degree, (j + 1) * degree + 1));
  const at = (q: (typeof pieces)[number], x: number): number => (x - q[0]![0]) / (q[degree]![0] - q[0]![0]);
  const y = (x: number, q = pieces.find((v) => x >= v[degree]![0]) ?? pieces[pieces.length - 1]!): number => B(q.map((v) => v[1]), at(q, x));
  const slope = (x: number, q: (typeof pieces)[number]): number => (degree * B(q.slice(1).map((v, i) => v[1] - q[i]![1]), at(q, x))) / (q[degree]![0] - q[0]![0]);
  const base: [number, number][] = [[0, 0], [20, 0], [20, 10], [0, 10]];
  const sides = [...base.map((p) => line([...p, 0], [...p, h])), ...ridges.map((i) => line([...poles[i]!, 0], [...poles[i]!, h]))];
  for (const z of [0, h]) {
    sides.push(line([0, 0, z], [20, 0, z]), line([20, 0, z], [20, 10, z]), line([0, 10, z], [0, 0, z]));
    for (const q of pieces) sides.push({ round: true, at: (t) => [q[0]![0] + (q[degree]![0] - q[0]![0]) * t, B(q.map((v) => v[1]), t), z] });
  }
  return {
    spans: (p, n) => march((t) => p[1] + n[1] * t - y(p[0] + n[0] * t) + E, both(slab(p[0], n[0], E, 20 - E), slab(p[1], n[1], E, 99), slab(p[2], n[2], E, h - E), [-99, 99])),
    lines: (n) => [...sides, ...pieces.flatMap((q) => zeros((x) => n[1] - n[0] * slope(x, q), q[degree]![0], q[0]![0]).map((x) => line([x, y(x, q), 0], [x, y(x, q), h])))],
  };
}
/** 꺾인 모선 (r, z)을 z축 둘레로 돌린 병(tests/solids.ts의 bottle)의 식. 토막마다 가운데 조절점의 높이가 두 끝의 가운데여야 한다. rings는 뾰족한 고리의 조절점 */
export function bottleBody(side: readonly (readonly [r: number, z: number])[], rings: readonly number[]): Body {
  const pieces = side.slice(2).flatMap((c, i) => (i % 2 ? [] : [[side[i]!, side[i + 1]!, c] as const]));
  const top = side[side.length - 1]![1];
  const r = (z: number, [a, b, c]: (typeof pieces)[number]): number => {
    const t = (z - a[1]) / (c[1] - a[1]);
    return a[0] * (1 - t) ** 2 + 2 * b[0] * t * (1 - t) + c[0] * t * t;
  };
  const slope = (z: number, [a, b, c]: (typeof pieces)[number]): number => {
    const t = (z - a[1]) / (c[1] - a[1]);
    return (2 * ((b[0] - a[0]) * (1 - t) + (c[0] - b[0]) * t)) / (c[1] - a[1]);
  };
  return {
    spans: (p, n) => {
      const out = (t: number): number => {
        const z = p[2] + n[2] * t;
        return Math.hypot(p[0] + n[0] * t, p[1] + n[1] * t) - r(z, pieces.find((q) => z <= q[2][1]) ?? pieces[pieces.length - 1]!) + E;
      };
      return march(out, both(slab(p[2], n[2], E, top - E), [-99, 99]));
    },
    lines: (n) => {
      const m = Math.hypot(n[0], n[1]);
      const b = Math.atan2(n[1], n[0]);
      const walls = pieces.flatMap((q) => {
        const k = (z: number): number => (slope(z, q) * n[2]) / m;
        const cuts = [q[0][1], ...zeros((z) => Math.abs(k(z)) - 1, q[0][1], q[2][1]), q[2][1]];
        return cuts.slice(1).flatMap((z1, i) => {
          const z0 = cuts[i]!;
          if (Math.abs(k((z0 + z1) / 2)) >= 1) return [];
          // 두 쪽이 만나는 끝은 가로가 제곱근으로 줄어 끝으로 갈수록 촘촘하게
          return [1, -1].map((s): Line => ({ round: true, at: (t) => {
            const z = z0 + (z1 - z0) * (0.5 - 0.5 * Math.cos(Math.PI * t));
            const w = b + s * Math.acos(Math.max(-1, Math.min(1, k(z))));
            return [r(z, q) * Math.cos(w), r(z, q) * Math.sin(w), z];
          } }));
        });
      });
      return [...rings.map((i) => ring(side[i]![0], side[i]![1])), ...walls];
    },
  };
}

/** seed의 무작위 모형 하나: 입체를 한 부품에 놓고, 보는 방향도 함께 정한다 */
export function randomBodies(seed: number, kinds: readonly string[], most: number, grid: boolean): { w: StepText; bodies: Body[]; n: V } {
  const R = rng(seed);
  const w = new Placed();
  const made = Array.from({ length: 1 + Math.floor(R() * most) }, () => {
    const kind = kinds[Math.floor(R() * kinds.length)]!;
    w.m = grid ? [[1, 0, 0], [0, 1, 0], [0, 0, 1]] : spin(R() * 7, R() * 7, R() * 7);
    w.o = [0, 1, 2].map(() => (grid ? Math.round(R() * 30) : Number((R() * 30).toFixed(3)))) as V;
    return make(kind, w, R, grid);
  });
  w.m = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  w.o = [0, 0, 0];
  w.product('part', made.map((x) => x.solid), w.context());
  const n = grid && R() < 0.6 ? ([[0, -1, 0], [0, 0, 1], [1, 0, 0], [0, 1, 0]][Math.floor(R() * 4)] as V) : unit([R() - 0.5, R() - 0.5, R() - 0.5]);
  return { w, bodies: made.map((x) => x.body), n };
}

/** q에서 near 안으로 지나는 자리들: [거리, 꺾은선의 자리] */
function passes(pts: readonly [number, number][], q: readonly [number, number], near: number): Span[] {
  const out: Span[] = [];
  let [was, down] = [Infinity, true];
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1]!, pts[i]!];
    const [ux, uy] = [b[0] - a[0], b[1] - a[1]];
    const t = Math.min(1, Math.max(0, ((q[0] - a[0]) * ux + (q[1] - a[1]) * uy) / (ux * ux + uy * uy || 1)));
    const d = Math.hypot(q[0] - a[0] - ux * t, q[1] - a[1] - uy * t);
    if (d < was) {
      if (down && out.length && was < Infinity) out.pop();
      out.push([d, i - 1 + t]);
      down = true;
    } else down = false;
    was = d;
  }
  return out.filter((x) => x[0] <= near);
}

export interface Score {
  /** 보여야 할 자리 · 숨어야 할 자리 · 그린 선의 자리를 견준 수와, 틀린 자리 */
  shown: number;
  gone: number;
  back: number;
  bad: string[];
}
/** 다시 읽은 도형들(at: 도형 좌표에서 보기 좌표로 갈 때 더할 값)을 입체의 식과 견준다. 두 선이 겹치거나 스치는 자리는 가르지 못해 뺀다.
 *  top을 주면 그 깊이(점·n)보다 앞을 잘라 낸 단면도다(563차): 숨은 선은 없어야 하고, 자른 윤곽(SECTION)은 가리는 선으로만 센다 */
export function compare(bodies: readonly Body[], list: readonly DxfEntity[], at: readonly [number, number], X: V, Y: V, n: V, near = 6e-3, top = Infinity): Score {
  const flat = (p: V): [number, number] => [dot(p, X), dot(p, Y)];
  const cover = (p: V, i: number): number => {
    const far = top - dot(p, n);
    const c = bodies[i]!.spans(p, n).reduce((v, [a, b]) => v + Math.max(0, Math.min(b, far) - Math.max(a, 1e-4)), 0);
    return c > 0.03 ? 2 : c < 2e-4 ? 1 : 0;
  };
  /** 1 보임 · 2 숨음 · 0 가르지 못함 */
  const seen = (p: V, own: number): number => {
    if (dot(p, n) > top - 0.05) return 0;
    let r = 1;
    for (let i = 0; i < bodies.length; i++) {
      const c = cover(p, i);
      if (!c || (i !== own && ([[X, 0.02], [X, -0.02], [Y, 0.02], [Y, -0.02]] as const).some(([d, s]) => cover(add(p, d, s), i) !== c))) return 0;
      r = Math.max(r, c);
    }
    return r;
  };
  const truth = bodies.flatMap((b, own) => b.lines(n).map((l) => ({ own, at: l.at, N: l.round ? 720 : 1, pts: Array.from({ length: l.round ? 721 : 2 }, (_, i) => flat(l.at(i / (l.round ? 720 : 1)))) })));
  const drawn = list.map((e) => ({ hid: e.layer === 'HIDDEN', pts: e.at.map(([x, y]): [number, number] => [x + at[0], y + at[1]]) }));
  const s: Score = { shown: 0, gone: 0, back: 0, bad: [] };
  const say = (q: readonly number[]): string => q.map((v) => v.toFixed(3)).join();
  for (const l of truth) {
    const m = l.N > 1 ? 23 : 5;
    for (let k = 0; k < m; k++) {
      const p = l.at((k + 0.41) / m);
      const c = seen(p, l.own);
      if (!c) continue;
      const on = drawn.filter((x) => passes(x.pts, flat(p), near).length);
      if (c === 2 && top < Infinity) continue;
      if (c === 1) s.shown++;
      else s.gone++;
      if (c === 1 ? !on.some((x) => !x.hid) : !on.length) s.bad.push(`${c === 1 ? '보여야' : '숨어 있어야'} 하는데 ${on.length ? '숨음' : '없음'} ${say(flat(p))}`);
    }
  }
  for (const [i, x] of drawn.entries()) {
    if (list[i]!.layer === 'SECTION') continue;
    if (x.pts.reduce((v, p, i) => (i ? v + Math.hypot(p[0] - x.pts[i - 1]![0], p[1] - x.pts[i - 1]![1]) : 0), 0) < 0.1) continue;
    for (let k = 0; k < 5; k++) {
      const w = ((k + 0.5) / 5) * (x.pts.length - 1);
      const j = Math.min(x.pts.length - 2, Math.floor(w));
      const go = add([...x.pts[j + 1]!, 0], [...x.pts[j]!, 0], -1);
      const q = add([...x.pts[j]!, 0], go, w - j).slice(0, 2) as [number, number];
      const every = truth.flatMap((l) => passes(l.pts, q, near).map((g) => ({ l, g }))).filter(({ l, g }) => dot(l.at(g[1] / l.N), n) <= top + near);
      const least = Math.min(...every.map((v) => v.g[0]));
      const on = every.filter((v) => v.g[0] <= least + 1.5e-4);
      if (!on.length) {
        s.bad.push(`없는 선 ${say(q)}`);
        continue;
      }
      // 엇갈려 지나는 다른 선은 빼고 나란한 것만
      const along = on.filter(({ l, g }) => {
        const c = Math.min(l.pts.length - 2, Math.floor(g[1]));
        const h = [l.pts[c + 1]![0] - l.pts[c]![0], l.pts[c + 1]![1] - l.pts[c]![1]];
        return Math.abs(h[0]! * go[1] - h[1]! * go[0]) <= 0.06 * Math.hypot(...h) * Math.hypot(...go);
      });
      const cs = along.map(({ l, g }) => seen(l.at(g[1] / l.N), l.own));
      if (!cs.length || cs.includes(0)) continue;
      s.back++;
      if (x.hid === cs.includes(1)) s.bad.push(`${x.hid ? '숨음' : '보임'}으로 그림 ${say(q)}`);
    }
  }
  return s;
}

/** 모형의 왼쪽 아래 멀리 놓는 2 × 2 × 2 상자(축에 나란): 단면도는 자른 자리에서 크기가 정해지기도 해, 원점을 이 상자의 귀에서 안다. at은 도형 좌표에서 보기 좌표로 갈 때 더할 값 */
export function marker(w: Placed, X: V, Y: V, n: V, top: number): { body: Body; at: [number, number] } {
  w.o = add(add(X.map((v) => v * -130), Y, -130), n, top - 40).map((v) => Number(v.toFixed(3))) as V;
  const o = w.o;
  w.product('mark', [extrude(w, [rect(0, 0, 2, 2)], 0, 2)], w.context());
  w.o = [0, 0, 0];
  const at = Array.from({ length: 8 }, (_, i): V => add(o, [i & 1 ? 2 : 0, i & 2 ? 2 : 0, i & 4 ? 2 : 0]));
  return {
    body: { spans: (p, d) => [both(...[0, 1, 2].map((k) => slab(p[k]! - o[k]!, d[k]!, E, 2 - E)))].filter((s) => s[1] > s[0]), lines: () => at.flatMap((p, i) => [1, 2, 4].filter((k) => !(i & k)).map((k) => line(p, at[i | k]!))) },
    at: [X, Y].map((d) => Math.min(...at.map((p) => dot(p, d)))) as [number, number],
  };
}
/** 자른 윤곽(SECTION)을 입체의 식과 견준다: 평면 위 격자 점에서 오른쪽으로 쏜 반직선이 윤곽을 지난 횟수와, 그 점을 품은 입체 수의 짝홀이 같아야 한다 */
export function compareEdge(bodies: readonly Body[], list: readonly DxfEntity[], at: readonly [number, number], X: V, Y: V, n: V, top: number): { spots: number; inside: number; bad: string[] } {
  const lines = list.filter((e) => e.layer === 'SECTION').map((e) => e.at.map(([x, y]): [number, number] => [x + at[0], y + at[1]]));
  const all = lines.flat();
  const [x0, x1, y0, y1] = [Math.min(...all.map((p) => p[0])) - 1, Math.max(...all.map((p) => p[0])) + 1, Math.min(...all.map((p) => p[1])) - 1, Math.max(...all.map((p) => p[1])) + 1];
  // 평면에 꼭 놓인 면은 남은 쪽(아래)에 재료가 있을 때만 잘린 자리다: 조금 아래에서 본다
  top -= 1e-3;
  const s = { spots: 0, inside: 0, bad: [] as string[] };
  for (let i = 0; i < 196; i++) {
    const [x, y] = [x0 + ((x1 - x0) * ((i % 14) + 0.47)) / 14, y0 + ((y1 - y0) * (Math.floor(i / 14) + 0.53)) / 14];
    if (lines.some((l) => passes(l, [x, y], 0.05).length)) continue;
    const p = add(add(X.map((v) => v * x), Y, y), n, top);
    const held = bodies.filter((b) => b.spans(p, n).some(([a, c]) => a < 0 && c > 0)).length;
    const hits = lines.reduce((v, l) => v + l.slice(1).filter((b, k) => l[k]![1] <= y !== b[1] <= y && l[k]![0] + ((b[0] - l[k]![0]) * (y - l[k]![1])) / (b[1] - l[k]![1]) > x).length, 0);
    s.spots++;
    if (held) s.inside++;
    if (hits % 2 !== held % 2) s.bad.push(`${held ? '안' : '밖'}인데 윤곽을 ${hits}번 지남 ${x.toFixed(3)},${y.toFixed(3)}`);
  }
  return s;
}
