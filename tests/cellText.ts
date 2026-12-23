/**
 * 560차: 밑그림의 칸들을 높이 층마다 비우고 채워 만든 닫힌 입체 STEP — 겹쳐 뚫은 구멍 · 중간에서 멈춘 키 홈처럼 층마다 빈 자리가 다른 모양의 답을 손으로 안다.
 * 면은 층 · 칸마다 따로 적는다(찾기는 같은 곡면을 나눠 가진 이웃 면을 한 묶음으로 본다)
 */
import type { P3, StepText } from './stepText';
import { polyline } from './holeText';

type P2 = readonly [number, number];
/** 모서리: 두 점 번호와, 원호면 중심(반시계로 간다) */
export type Side = readonly [from: number, to: number, centre?: P2];
export interface Plan {
  at: readonly P2[];
  edges: readonly Side[];
  /** 칸마다 고리들(바깥은 반시계, 안은 시계). 모서리 번호 + 1, 거꾸로 가면 음수 */
  cells: readonly (readonly (readonly number[])[])[];
}

/** 평평하지 않은 밑면 · 윗면(561차): 높이, 곡면(재료가 아래면 up), 두 점을 잇는 그 곡면 위의 모서리 */
export interface Cap {
  z: (x: number, y: number) => number;
  face: (w: StepText, up: boolean) => [surface: number, same: boolean];
  curve: (w: StepText, a: P2, b: P2, centre?: P2) => number;
}
/** 기운 평면 z = h + kx·x + ky·y */
export const slope = (h: number, kx: number, ky: number): Cap => {
  const z = (x: number, y: number): number => h + kx * x + ky * y;
  const k = Math.hypot(kx, ky);
  const l = Math.hypot(k, 1);
  const n: P3 = [-kx / l, -ky / l, 1 / l];
  const major: P3 = [kx / k / l, ky / k / l, k / l];
  return {
    z,
    face: (w, up) => [w.plane([0, 0, h], up ? n : [-n[0], -n[1], -n[2]], major), true],
    curve: (w, a, b, o) => (o ? w.add('ELLIPSE', `'',#${w.ax2([...o, z(...o)], n, major)},${Math.hypot(a[0] - o[0], a[1] - o[1]) * l},${Math.hypot(a[0] - o[0], a[1] - o[1])}`) : w.line([...a, z(...a)], [...b, z(...b)])),
  };
};
/** x축과 나란한 원통 z = h + √(R² − y²)의 위쪽 */
export const barrel = (h: number, R: number): Cap => {
  const z = (_: number, y: number): number => h + Math.sqrt(R * R - y * y);
  return {
    z,
    face: (w, up) => [w.add('CYLINDRICAL_SURFACE', `'',#${w.ax2([0, 0, h], [1, 0, 0], [0, 0, 1])},${R}`), up],
    curve: (w, a, b, o) => {
      if (!o && a[1] === b[1]) return w.line([...a, z(...a)], [...b, z(...b)]);
      const t0 = o ? Math.atan2(a[1] - o[1], a[0] - o[0]) : 0;
      const turn = o ? (a[0] === b[0] && a[1] === b[1] ? 2 * Math.PI : (Math.atan2(b[1] - o[1], b[0] - o[0]) - t0 + 4 * Math.PI) % (2 * Math.PI)) : 0;
      const n = o ? Math.max(8, Math.ceil(turn * 24)) : 16;
      const path = Array.from({ length: n + 1 }, (_, i): P3 => {
        const q: P2 = i === n ? b : i === 0 ? a : o ? [o[0] + Math.hypot(a[0] - o[0], a[1] - o[1]) * Math.cos(t0 + (turn * i) / n), o[1] + Math.hypot(a[0] - o[0], a[1] - o[1]) * Math.sin(t0 + (turn * i) / n)] : [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n];
        return [...q, z(...q)];
      });
      return polyline(w, path);
    },
  };
};

/** 층 k(z[k] ~ z[k + 1])에서 빈 칸이 아니면 채운 입체. caps는 맨 아래 · 맨 위 높이를 평평하지 않은 면으로 바꾼다 */
export function stacked(w: StepText, { at, edges, cells }: Plan, z: readonly number[], empty: (cell: number, layer: number) => boolean, caps: readonly [Cap?, Cap?] = []): number {
  const layers = z.length - 1;
  const cap = (l: number): Cap | undefined => (l === 0 ? caps[0] : l === layers ? caps[1] : undefined);
  const full = (c: number, k: number): boolean => c >= 0 && k >= 0 && k < layers && !empty(c, k);
  /** 모서리의 왼쪽 · 오른쪽 칸 */
  const beside = edges.map((): [number, number] => [-1, -1]);
  cells.forEach((loops, c) => loops.forEach((l) => l.forEach((e) => (beside[Math.abs(e) - 1]![e > 0 ? 0 : 1] = c))));
  const p3 = (v: number, l: number): P3 => [...at[v]!, cap(l)?.z(...at[v]!) ?? z[l]!];
  const made = new Map<string, number>();
  const once = (key: string, make: () => number): number => {
    if (!made.has(key)) made.set(key, make());
    return made.get(key)!;
  };
  const V = (v: number, l: number): number => once(`v${v} ${l}`, () => w.vertex(p3(v, l)));
  const flat = (e: number, l: number): number =>
    once(`e${e} ${l}`, () => {
      const [a, b, o] = edges[e]!;
      return w.edge(V(a, l), V(b, l), cap(l)?.curve(w, at[a]!, at[b]!, o) ?? (o ? w.circle([...o, z[l]!], Math.hypot(at[a]![0] - o[0], at[a]![1] - o[1])) : w.line(p3(a, l), p3(b, l))));
    });
  const up = (v: number, l: number): number => once(`u${v} ${l}`, () => w.edge(V(v, l), V(v, l + 1), w.line(p3(v, l), p3(v, l + 1))));
  const faces: number[] = [];
  edges.forEach(([a, b, o], e) => {
    for (let k = 0; k < layers; k++) {
      const [left, right] = beside[e]!.map((c) => full(c, k));
      if (left === right) continue;
      // 왼쪽이 찬 벽은 밖(오른쪽)을 본다 — 원호는 중심이 왼쪽이라 바깥 법선이 그대로다
      const loop = [w.oe(flat(e, k), true), w.oe(up(b, k), true), w.oe(flat(e, k + 1), false), w.oe(up(a, k), false)];
      const back = [w.oe(up(a, k), true), w.oe(flat(e, k + 1), true), w.oe(up(b, k), false), w.oe(flat(e, k), false)];
      const [p, q] = [at[a]!, at[b]!];
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      const surf = o ? w.add('CYLINDRICAL_SURFACE', `'',#${w.ax2([...o, 0])},${Math.hypot(p[0] - o[0], p[1] - o[1])}`) : w.plane(p3(a, k), [(q[1] - p[1]) / l, -(q[0] - p[0]) / l, 0], [0, 0, 1]);
      faces.push(w.face([w.bound(w.loop(left ? loop : back))], surf, left));
    }
  });
  cells.forEach((loops, c) => {
    for (let l = 0; l <= layers; l++) {
      const [below, above] = [full(c, l - 1), full(c, l)];
      if (below === above) continue;
      const bounds = loops.map((L, i) => w.bound(w.loop((below ? L : [...L].reverse()).map((e) => w.oe(flat(Math.abs(e) - 1, l), below === e > 0))), !i));
      faces.push(w.face(bounds, ...(cap(l)?.face(w, below) ?? ([w.plane([0, 0, z[l]!], [0, 0, below ? 1 : -1]), true] as const))));
    }
  });
  return w.solid(faces, '');
}

/** 네모 (x0, y0) ~ (x1, y1)의 네 모서리를 앞에 둔 밑그림을 잇는다. 뒤 칸들의 바깥 테두리(반시계)를 네모 칸에서 뺀다 */
export function framed([x0, y0, x1, y1]: readonly [number, number, number, number], { at, edges, cells }: Plan, rims: readonly (readonly number[])[]): Plan {
  const shift = (e: number): number => e + 4 * Math.sign(e);
  return {
    at: [[x0, y0], [x1, y0], [x1, y1], [x0, y1], ...at],
    edges: [[0, 1], [1, 2], [2, 3], [3, 0], ...edges.map(([a, b, o]): Side => (o ? [a + 4, b + 4, o] : [a + 4, b + 4]))],
    cells: [[[1, 2, 3, 4], ...rims.map((r) => [...r].reverse().map((e) => -shift(e)))], ...cells.map((c) => c.map((l) => l.map(shift)))],
  };
}

/** 원에서 turn 쪽(라디안)으로 난 폭 w · 바닥이 중심에서 deep인 키 홈. round면 끝이 반원 */
export interface Slot {
  turn: number;
  w: number;
  deep: number;
  round?: boolean;
}
/**
 * x축 위에 늘어선 겹친 원들의 밑그림(이웃끼리만 겹친다). 칸 차례: 원마다 혼자 덮은 자리, 이어서 이웃 짝의 겹친 자리. pilot은 원마다 가운데에 더 가는 원(칸은 그 뒤),
 * slots는 원마다 바깥 호에 난 키 홈들(561차 — 칸은 맨 뒤, 원 차례 · 적은 차례)
 */
export function chain(circles: readonly { x: number; r: number; pilot?: number; slots?: readonly Slot[] }[]): { plan: Plan; rim: number[] } {
  const at: P2[] = [];
  const edges: Side[] = [];
  /** 이웃 짝마다 [아래 점, 위 점] */
  const cross = circles.slice(1).map((b, i) => {
    const a = circles[i]!;
    const d = b.x - a.x;
    const t = (d * d + a.r * a.r - b.r * b.r) / (2 * d);
    const h = Math.sqrt(a.r * a.r - t * t);
    return [at.push([a.x + t, -h]) - 1, at.push([a.x + t, h]) - 1] as const;
  });
  const arc = (a: number, b: number, x: number): number => edges.push([a, b, [x, 0]]);
  const TURN = 2 * Math.PI;
  const past = (v: number): number => ((v % TURN) + TURN) % TURN;
  const holes = circles.map(() => new Map<number, number[]>());
  /** 원 i의 바깥 호(점 a → b, 없으면 한 바퀴)를 홈 자리에서 끊는다: own은 원을 따라, rim은 홈 바깥으로 돌아서 */
  const outer = (i: number, a?: number, b?: number): { own: number[]; rim: number[] } => {
    const { x, r, slots = [] } = circles[i]!;
    const turn = (v: number): number => Math.atan2(at[v]![1], at[v]![0] - x);
    const here = slots.map((s, k) => ({ s, k })).filter(({ s }) => a === undefined || past(s.turn - turn(a)) < past(turn(b!) - turn(a)));
    const from = a === undefined ? (here[0]?.s.turn ?? 0) : turn(a);
    here.sort((p, q) => past(p.s.turn - from) - past(q.s.turn - from));
    const [own, rim]: [number[], number[]] = [[], []];
    if (a === undefined && !here.length) {
      const v = at.push([x + r, 0]) - 1;
      own.push(arc(v, v, x));
      return { own, rim: own };
    }
    const cuts = here.map(({ s, k }) => {
      const [c, q] = [Math.cos(s.turn), Math.sin(s.turn)];
      const p = (u: number, v: number): number => at.push([x + c * u - q * v, q * u + c * v]) - 1;
      const top = s.round ? s.deep - s.w / 2 : s.deep;
      const h = Math.sqrt(r * r - (s.w * s.w) / 4);
      const [v0, v1, v2, v3] = [p(h, -s.w / 2), p(top, -s.w / 2), p(top, s.w / 2), p(h, s.w / 2)];
      return { k, v0, v3, inside: arc(v0, v3, x), way: [edges.push([v0, v1]), s.round ? edges.push([v1, v2, [x + c * top, q * top]]) : edges.push([v1, v2]), edges.push([v2, v3])] };
    });
    let v = a ?? cuts[cuts.length - 1]!.v3;
    for (const c of cuts) {
      const e = arc(v, c.v0, x);
      own.push(e, c.inside);
      rim.push(e, ...c.way);
      holes[i]!.set(c.k, [...c.way, -c.inside]);
      v = c.v3;
    }
    if (a !== undefined) {
      const e = arc(v, b!, x);
      own.push(e);
      rim.push(e);
    }
    return { own, rim };
  };
  /** 원마다: 아래 · 위 바깥 호와 왼쪽 · 오른쪽 이웃 안에 든 호 */
  const none = { own: [] as number[], rim: [] as number[] };
  const parts = circles.map(({ x }, i) => {
    const [l, rr] = [cross[i - 1], cross[i]];
    if (!l && !rr) return { low: outer(i), high: none, left: 0, right: 0 };
    if (!l) return { low: outer(i, rr![1], rr![0]), high: none, left: 0, right: arc(rr![0], rr![1], x) };
    if (!rr) return { low: outer(i, l[0], l[1]), high: none, left: arc(l[1], l[0], x), right: 0 };
    return { low: outer(i, l[0], rr[0]), high: outer(i, rr[1], l[1]), left: arc(l[1], l[0], x), right: arc(rr[0], rr[1], x) };
  });
  const pilots = circles.map(({ x, pilot }) => (pilot ? arc(at.push([x + pilot, 0]) - 1, at.length - 1, x) : 0));
  const n = circles.length;
  const alone = parts.map((p, i) => {
    // 이웃 원의 안쪽 호를 거꾸로 따라간다
    const loop = [...p.low.own, ...(i + 1 < n ? [-parts[i + 1]!.left] : []), ...p.high.own, ...(i ? [-parts[i - 1]!.right] : [])];
    return [loop, ...(pilots[i] ? [[-pilots[i]!]] : [])];
  });
  const shared = cross.map((_, i) => [[parts[i]!.right, parts[i + 1]!.left]]);
  const cut = circles.flatMap(({ slots = [] }, i) => slots.map((_, k) => [holes[i]!.get(k)!]));
  return { plan: { at, edges, cells: [...alone, ...shared, ...pilots.flatMap((e) => (e ? [[[e]]] : [])), ...cut] }, rim: [...parts.flatMap((p) => p.low.rim), ...[...parts].reverse().flatMap((p) => p.high.rim)] };
}

/** 반지름 r 구멍과 위쪽으로 난 폭 2 · 바닥 y = deep인 키 홈의 밑그림. 칸 차례: 구멍, 홈. round면 홈 끝이 반원 */
export function keyway(r: number, deep: number, round = false): { plan: Plan; rim: number[] } {
  const y = Math.sqrt(r * r - 1);
  const top = round ? deep - 1 : deep;
  return {
    plan: {
      at: [[1, y], [-1, y], [1, top], [-1, top]],
      edges: [[1, 0, [0, 0]], [0, 1, [0, 0]], [0, 2], round ? [2, 3, [0, top]] : [2, 3], [3, 1]],
      cells: [[[1, 2]], [[-2, 3, 4, 5]]],
    },
    rim: [1, 3, 4, 5],
  };
}

/** 40 × 40 덩어리에서 z축과 나란하고 x = ±c인 같은 구멍 둘이 겹친 것. at은 아래에서 위로 [z, 반지름](첫 높이가 0보다 크면 막힌 바닥 — tip이면 그 높이에서 뾰족해지는 원뿔) */
export function twin(w: StepText, c: number, at: readonly (readonly [number, number])[], tip?: number): { faces: number[]; mouth: number[]; foot: number[] } {
  const y = (r: number): number => Math.sqrt(r * r - c * c);
  const spot = (s: 1 | -1, r: number, h: number): P3 => [0, s * y(r), h];
  const V = ([1, -1] as const).map((s) => at.map(([h, r]) => w.vertex(spot(s, r, h)))) as [number[], number[]];
  /** 두 구멍이 만나는 옆 모서리(원뿔끼리는 쌍곡선) */
  const ups = ([1, -1] as const).map((s, k) =>
    at.slice(1).map(([h1, r1], l) => {
      const [h0, r0] = at[l]!;
      const path = Array.from({ length: 17 }, (_, i): P3 => spot(s, r0 + ((r1 - r0) * i) / 16, h0 + ((h1 - h0) * i) / 16));
      return w.edge(V[k]![l]!, V[k]![l + 1]!, r0 === r1 ? w.line(path[0]!, path[16]!) : polyline(w, path));
    }),
  );
  const faces: number[] = [];
  // x = +c 구멍의 호는 아래 점에서 위 점으로(반시계), x = -c는 위에서 아래로
  const arcs = ([1, -1] as const).map((s) => at.map(([h, r], l) => (s > 0 ? w.edge(V[1]![l]!, V[0]![l]!, w.circle([c, 0, h], r)) : w.edge(V[0]![l]!, V[1]![l]!, w.circle([-c, 0, h], r)))));
  ([1, -1] as const).forEach((s, k) => {
    const [a, b] = s > 0 ? [ups[1]!, ups[0]!] : [ups[0]!, ups[1]!];
    at.slice(1).forEach(([h1, r1], l) => {
      const [h0, r0] = at[l]!;
      const surf = r0 === r1 ? w.add('CYLINDRICAL_SURFACE', `'',#${w.ax2([s * c, 0, 0])},${r0}`) : w.add('CONICAL_SURFACE', `'',#${w.ax2([s * c, 0, h0])},${r0},${Math.atan((r1 - r0) / (h1 - h0))}`);
      faces.push(w.face([w.bound(w.loop([w.oe(a[l]!, true), w.oe(arcs[k]![l + 1]!, true), w.oe(b[l]!, false), w.oe(arcs[k]![l]!, false)]))], surf, false));
    });
  });
  const [h0, r0] = at[0]!;
  if (tip !== undefined) {
    // 두 원뿔 바닥의 사이 모서리: x = 0에서 반지름이 r0 → c → r0
    const slope = (h0 - tip) / r0;
    const path = Array.from({ length: 33 }, (_, i): P3 => {
      const q = y(r0) * (1 - i / 16);
      return [0, q, tip + slope * Math.hypot(c, q)];
    });
    const ridge = w.edge(V[0]![0]!, V[1]![0]!, polyline(w, path));
    ([1, -1] as const).forEach((s, k) => {
      const surf = w.add('CONICAL_SURFACE', `'',#${w.ax2([s * c, 0, h0])},${r0},${Math.atan(1 / slope)}`);
      faces.push(w.face([w.bound(w.loop([w.oe(arcs[k]![0]!, true), w.oe(ridge, s > 0)]))], surf, false));
    });
  }
  const top = at.length - 1;
  return { faces, mouth: [w.oe(arcs[0]![top]!, false), w.oe(arcs[1]![top]!, false)], foot: [w.oe(arcs[1]![0]!, true), w.oe(arcs[0]![0]!, true)] };
}

/** 층 [z0, z1]을 비우는 밑그림 꼴(561차): 닫힌 테두리(반시계)와 안쪽인지 */
export interface Cut {
  z: readonly [number, number];
  /** z 안에서 비우는 층이 여럿이면 그것들 */
  spans?: readonly (readonly [number, number])[];
  loop: readonly { p: P2; centre?: P2 }[];
  has: (x: number, y: number) => boolean;
}
export const disc = (x: number, y: number, r: number, z: Cut['z']): Cut => ({ z, loop: [{ p: [x + r, y], centre: [x, y] }], has: (u, v) => Math.hypot(u - x, v - y) < r });
/** (x, y)에서 turn 쪽으로 from ~ to 사이의 폭 w 막대. round면 to 끝이 반원, both면 두 끝 다 */
export const bar = (x: number, y: number, turn: number, from: number, to: number, w: number, z: Cut['z'], round?: 'end' | 'both'): Cut => {
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  const at = (u: number, v: number): P2 => [x + c * u - s * v, y + s * u + c * v];
  const h = w / 2;
  const [a, b] = [round === 'both' ? from + h : from, round ? to - h : to];
  return {
    z,
    loop: [{ p: at(a, -h) }, { p: at(b, -h), ...(round ? { centre: at(b, 0) } : {}) }, { p: at(b, h) }, { p: at(a, h), ...(round === 'both' ? { centre: at(a, 0) } : {}) }],
    has: (px, py) => {
      const [u, v] = [c * (px - x) + s * (py - y), c * (py - y) - s * (px - x)];
      return (u > a && u < b && Math.abs(v) < h) || (!!round && Math.hypot(u - b, v) < h) || (round === 'both' && Math.hypot(u - a, v) < h);
    },
  };
};
/** 네모 판(z = 0 ~ 10)에서 꼴들을 저마다의 층만큼 비운 입체. 꼴끼리 어떻게 겹쳐도 되고 판 밖으로 나가도 되지만, 테두리가 겹쳐 붙거나 스치기만 하면 안 된다 */
export function carved(w: StepText, [x0, y0, x1, y1]: readonly [number, number, number, number], cuts: readonly Cut[], caps: readonly [Cap?, Cap?] = [], height = 10): number {
  const TURN = 2 * Math.PI;
  const past = (v: number): number => ((v % TURN) + TURN) % TURN;
  const at: P2[] = [];
  const spot = (p: P2): number => {
    const had = at.findIndex((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 1e-7);
    return had < 0 ? at.push(p) - 1 : had;
  };
  /** 토막: 직선이나 반시계 원호(t0에서 sweep만큼) */
  type Bit = { a: P2; b: P2; o?: P2; r: number; t0: number; sweep: number; on: number[] };
  const bits: Bit[] = [{ loop: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map((p) => ({ p: p as unknown as P2 })) } as Pick<Cut, 'loop'>, ...cuts].flatMap(({ loop }) =>
    loop.map(({ p, centre: o }, i): Bit => {
      const b = loop[(i + 1) % loop.length]!.p;
      if (!o) return { a: p, b, r: 0, t0: 0, sweep: 0, on: [0, 1] };
      const t0 = Math.atan2(p[1] - o[1], p[0] - o[0]);
      return { a: p, b, o, r: Math.hypot(p[0] - o[0], p[1] - o[1]), t0, sweep: loop.length === 1 ? TURN : past(Math.atan2(b[1] - o[1], b[0] - o[0]) - t0), on: loop.length === 1 ? [] : [0, 1] };
    }),
  );
  /** 토막 위의 자리(0 ~ 1) — 벗어나면 -1 */
  const where = (s: Bit, [x, y]: P2): number => {
    if (s.o) {
      const t = past(Math.atan2(y - s.o[1], x - s.o[0]) - s.t0) / s.sweep;
      return t <= 1 ? t : -1;
    }
    const [dx, dy] = [s.b[0] - s.a[0], s.b[1] - s.a[1]];
    const t = ((x - s.a[0]) * dx + (y - s.a[1]) * dy) / (dx * dx + dy * dy);
    return t >= 0 && t <= 1 ? t : -1;
  };
  const meet = (p: Bit, q: Bit): P2[] => {
    if (!p.o && !q.o) {
      const [ax, ay, bx, by] = [p.b[0] - p.a[0], p.b[1] - p.a[1], q.b[0] - q.a[0], q.b[1] - q.a[1]];
      const k = ax * by - ay * bx;
      if (Math.abs(k) < 1e-12) return [];
      const t = ((q.a[0] - p.a[0]) * by - (q.a[1] - p.a[1]) * bx) / k;
      return [[p.a[0] + ax * t, p.a[1] + ay * t]];
    }
    if (!p.o) return meet(q, p);
    const o = p.o;
    // 원과 (직선이거나 두 원의 공통현)
    let [bx, by, ux, uy] = [0, 0, 0, 0];
    if (q.o) {
      const [dx, dy] = [q.o[0] - o[0], q.o[1] - o[1]];
      const d = Math.hypot(dx, dy);
      if (d < 1e-12) return [];
      const t = (d * d + p.r * p.r - q.r * q.r) / (2 * d);
      [bx, by, ux, uy] = [(dx / d) * t, (dy / d) * t, -dy / d, dx / d];
    } else {
      const l = Math.hypot(q.b[0] - q.a[0], q.b[1] - q.a[1]);
      [ux, uy] = [(q.b[0] - q.a[0]) / l, (q.b[1] - q.a[1]) / l];
      const t = (o[0] - q.a[0]) * ux + (o[1] - q.a[1]) * uy;
      [bx, by] = [q.a[0] + ux * t - o[0], q.a[1] + uy * t - o[1]];
    }
    const h = p.r * p.r - bx * bx - by * by;
    if (h <= 0) return [];
    return [Math.sqrt(h), -Math.sqrt(h)].map((k): P2 => [o[0] + bx + ux * k, o[1] + by + uy * k]);
  };
  bits.forEach((p, i) => {
    for (const q of bits.slice(i + 1)) {
      for (const x of meet(p, q)) {
        const [s, t] = [where(p, x), where(q, x)];
        if (s < 0 || t < 0) continue;
        p.on.push(s);
        q.on.push(t);
      }
    }
  });
  const edges: Side[] = [];
  /** 반쪽 모서리마다 [떠나는 점, 닿는 점, 떠나는 각, 휨] */
  const half: [number, number, number, number][] = [];
  for (const s of bits) {
    const point = (t: number): P2 => (s.o ? [s.o[0] + s.r * Math.cos(s.t0 + s.sweep * t), s.o[1] + s.r * Math.sin(s.t0 + s.sweep * t)] : [s.a[0] + (s.b[0] - s.a[0]) * t, s.a[1] + (s.b[1] - s.a[1]) * t]);
    const on = [...s.on].sort((x, y) => x - y);
    if (s.o && s.sweep === TURN) on.push(on.length ? on[0]! + 1 : 1, ...(on.length ? [] : [0]));
    on.sort((x, y) => x - y);
    on.slice(1).forEach((t1, k) => {
      const t0 = on[k]!;
      const [a, b] = [spot(point(t0)), spot(point(t1))];
      if (a === b && t1 - t0 < 0.5) return;
      edges.push(s.o ? [a, b, s.o] : [a, b]);
      const way = (t: number): number => (s.o ? s.t0 + s.sweep * t + Math.PI / 2 : Math.atan2(s.b[1] - s.a[1], s.b[0] - s.a[0]));
      half.push([a, b, way(t0), s.o ? 1 / s.r : 0], [b, a, way(t1) + Math.PI, s.o ? -1 / s.r : 0]);
    });
  }
  // 칸: 닿은 점에서 온 쪽의 바로 오른쪽 모서리로 돈다
  const from = at.map((_, v) => half.flatMap((x, i) => (x[0] === v ? [i] : [])).sort((i, j) => (Math.abs(past(half[i]![2] - half[j]![2] + 1) - 1) < 1e-6 ? half[i]![3] - half[j]![3] : past(half[i]![2]) - past(half[j]![2]))));
  const next = (h: number): number => {
    const all = from[half[h]![1]]!;
    return all[(all.indexOf(h ^ 1) + all.length - 1) % all.length]!;
  };
  const mids = (h: number): P2[] => {
    const [a, b, o] = edges[h >> 1]!;
    if (!o) return [at[a]!];
    const t0 = Math.atan2(at[a]![1] - o[1], at[a]![0] - o[0]);
    const turn = a === b ? TURN : past(Math.atan2(at[b]![1] - o[1], at[b]![0] - o[0]) - t0);
    const r = Math.hypot(at[a]![0] - o[0], at[a]![1] - o[1]);
    return Array.from({ length: 32 }, (_, k): P2 => [o[0] + r * Math.cos(t0 + (turn * (k + 0.5)) / 32), o[1] + r * Math.sin(t0 + (turn * (k + 0.5)) / 32)]);
  };
  const seen = new Set<number>();
  const outer: { loop: number[]; area: number; poly: P2[] }[] = [];
  const inner: { loop: number[]; poly: P2[] }[] = [];
  half.forEach((_, h0) => {
    if (seen.has(h0)) return;
    const loop: number[] = [];
    const poly: P2[] = [];
    for (let h = h0; !seen.has(h); h = next(h)) {
      seen.add(h);
      loop.push(h % 2 ? -(h >> 1) - 1 : (h >> 1) + 1);
      const m = mids(h);
      poly.push(...(edges[h >> 1]![2] ? (h % 2 ? m.reverse() : m) : [at[half[h]![0]]!]));
    }
    const area = poly.reduce((v, p, i) => v + p[0] * poly[(i + 1) % poly.length]![1] - p[1] * poly[(i + 1) % poly.length]![0], 0) / 2;
    if (area > 0) outer.push({ loop, area, poly });
    else inner.push({ loop, poly });
  });
  const around = (poly: P2[], [x, y]: P2): boolean => poly.reduce((v, p, i) => { const q = poly[(i + 1) % poly.length]!; return p[1] > y !== q[1] > y && x < p[0] + ((q[0] - p[0]) * (y - p[1])) / (q[1] - p[1]) ? !v : v; }, false);
  const cells = outer.map(({ loop }) => [loop]);
  for (const x of inner) {
    const own = new Set(x.loop.map(Math.abs));
    let best = -1;
    outer.forEach((o, i) => {
      if (!o.loop.some((e) => own.has(Math.abs(e))) && around(o.poly, x.poly[0]!) && (best < 0 || o.area < outer[best]!.area)) best = i;
    });
    if (best >= 0) cells[best]!.push(x.loop);
  }
  /** 칸 안의 한 점: 첫 모서리 가운데에서 왼쪽으로 조금 */
  const seat = outer.map(({ loop }): P2 => {
    const h = (Math.abs(loop[0]!) - 1) * 2 + (loop[0]! < 0 ? 1 : 0);
    const [a, b, o] = edges[h >> 1]!;
    const m: P2 = o ? mids(h)[16]! : [(at[a]![0] + at[b]![0]) / 2, (at[a]![1] + at[b]![1]) / 2];
    const l = o ? 1 : Math.hypot(at[b]![0] - at[a]![0], at[b]![1] - at[a]![1]);
    // 원호의 왼쪽은 중심 쪽
    const left: P2 = o ? [(o[0] - m[0]) / Math.hypot(o[0] - m[0], o[1] - m[1]), (o[1] - m[1]) / Math.hypot(o[0] - m[0], o[1] - m[1])] : [-(at[b]![1] - at[a]![1]) / l, (at[b]![0] - at[a]![0]) / l];
    const k = h % 2 ? -1e-5 : 1e-5;
    return [m[0] + left[0] * k, m[1] + left[1] * k];
  });
  const z = [...new Set([0, height, ...cuts.flatMap((c) => (c.spans ?? [c.z]).flat())])].sort((a, b) => a - b);
  const inside = seat.map(([x, y]) => x > x0 && x < x1 && y > y0 && y < y1);
  return stacked(w, { at, edges, cells }, z, (c, l) => !inside[c] || cuts.some((k) => (k.spans ?? [k.z]).some(([p, q]) => p <= z[l]! && q >= z[l + 1]!) && k.has(...seat[c]!)), caps);
}
