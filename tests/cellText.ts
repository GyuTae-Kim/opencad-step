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

/** 층 k(z[k] ~ z[k + 1])에서 빈 칸이 아니면 채운 입체 */
export function stacked(w: StepText, { at, edges, cells }: Plan, z: readonly number[], empty: (cell: number, layer: number) => boolean): number {
  const layers = z.length - 1;
  const full = (c: number, k: number): boolean => c >= 0 && k >= 0 && k < layers && !empty(c, k);
  /** 모서리의 왼쪽 · 오른쪽 칸 */
  const beside = edges.map((): [number, number] => [-1, -1]);
  cells.forEach((loops, c) => loops.forEach((l) => l.forEach((e) => (beside[Math.abs(e) - 1]![e > 0 ? 0 : 1] = c))));
  const p3 = (v: number, l: number): P3 => [...at[v]!, z[l]!];
  const made = new Map<string, number>();
  const once = (key: string, make: () => number): number => {
    if (!made.has(key)) made.set(key, make());
    return made.get(key)!;
  };
  const V = (v: number, l: number): number => once(`v${v} ${l}`, () => w.vertex(p3(v, l)));
  const flat = (e: number, l: number): number =>
    once(`e${e} ${l}`, () => {
      const [a, b, o] = edges[e]!;
      return w.edge(V(a, l), V(b, l), o ? w.circle([...o, z[l]!], Math.hypot(at[a]![0] - o[0], at[a]![1] - o[1])) : w.line(p3(a, l), p3(b, l)));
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
      faces.push(w.face(bounds, w.plane([0, 0, z[l]!], [0, 0, below ? 1 : -1])));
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

/**
 * x축 위에 늘어선 겹친 원들의 밑그림(이웃끼리만 겹친다). 칸 차례: 원마다 혼자 덮은 자리, 이어서 이웃 짝의 겹친 자리. pilot은 원마다 가운데에 더 가는 원(칸은 맨 뒤)
 */
export function chain(circles: readonly { x: number; r: number; pilot?: number }[]): { plan: Plan; rim: number[] } {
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
  /** 원마다: 아래 · 위 바깥 호와 왼쪽 · 오른쪽 이웃 안에 든 호 */
  const parts = circles.map(({ x, r }, i) => {
    const [l, rr] = [cross[i - 1], cross[i]];
    if (!l && !rr) {
      const v = at.push([x + r, 0]) - 1;
      return { low: [arc(v, v, x)], high: [], left: 0, right: 0 };
    }
    if (!l) return { low: [arc(rr![1], rr![0], x)], high: [], left: 0, right: arc(rr![0], rr![1], x) };
    if (!rr) return { low: [arc(l[0], l[1], x)], high: [], left: arc(l[1], l[0], x), right: 0 };
    return { low: [arc(l[0], rr[0], x)], high: [arc(rr[1], l[1], x)], left: arc(l[1], l[0], x), right: arc(rr[0], rr[1], x) };
  });
  const pilots = circles.map(({ x, pilot }) => (pilot ? arc(at.push([x + pilot, 0]) - 1, at.length - 1, x) : 0));
  const n = circles.length;
  const alone = parts.map((p, i) => {
    // 이웃 원의 안쪽 호를 거꾸로 따라간다
    const loop = [...p.low, ...(i + 1 < n ? [-parts[i + 1]!.left] : []), ...p.high, ...(i ? [-parts[i - 1]!.right] : [])];
    return [loop, ...(pilots[i] ? [[-pilots[i]!]] : [])];
  });
  const shared = cross.map((_, i) => [[parts[i]!.right, parts[i + 1]!.left]]);
  return { plan: { at, edges, cells: [...alone, ...shared, ...pilots.flatMap((e) => (e ? [[[e]]] : []))] }, rim: [...parts.flatMap((p) => p.low), ...[...parts].reverse().flatMap((p) => p.high)] };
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
