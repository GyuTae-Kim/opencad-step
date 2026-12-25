/**
 * 견준 결과의 종이에 넣는 그림(570차 — 순수, 견주기 워커에서 돈다): 달라진 부품 하나를 앞 판과 지금으로 나눠, 비스듬히 본 한 방향의 보이는 선으로. 선은 투영도와 같은 셈(project.ts)이라 식 그대로다.
 *
 * - 방향은 앞 · 오른쪽 · 위에서. 꼭 등각이면 상자의 앞 귀와 뒤 귀가 한 점에 겹치므로 세 축을 저마다 다르게 눕힌다. 달라진 면이 다른 귀에서 뚜렷이 더 보일 때만 그쪽에서 본다(여덟 귀, 삼각형으로 어림)
 * - 달라진 면의 테두리는 그 면의 삼각형에서 딴다. 보이는 토막(on)과 가려진 토막(off)은 투영도의 셈으로 가른다
 * - 두 그림은 같은 방향 · 같은 좌표(지금 문서의 mm)다. 모양이 바뀐 부품의 앞 판은 견주며 겹쳐 놓은 자리로 옮긴다
 */
import type { Mesh3d } from 'opencad-viewer3d/types';
import { cross, dot, type M4, mul, scale, transformPoint, type V3 } from '../math';
import { extremes, type P2, type Seg } from './outline';
import { projectView, VISIBLE, type ViewFrame } from './project';
import type { CutNames, CutPart } from './sectioncut';

/** 한쪽의 부품: 그물(행렬은 세계의 mm로)과 면이 없는 선 */
export interface Held {
  parts: CutPart[];
  names: CutNames;
  /** 선분 xyz,xyz(세계의 mm) */
  wires: Float64Array[];
}
/** 달라진 면의 테두리(온 공이나 고리의 면이면 없다). no는 그 부품의 목록에서의 번호(1부터) */
export interface Rim {
  no: number;
  loops: V3[][];
}
/** on은 보이는, off는 가려진 토막들 */
export interface DrawnMark {
  no: number;
  on: P2[][];
  off: P2[][];
}
export interface DrawnSide {
  lines: Seg[];
  /** 매끈하게 이어진 모서리 */
  soft: Seg[];
  marks: DrawnMark[];
  box: [number, number, number, number];
  /** 부품 가운데 */
  mid: P2;
}
export interface RowPicture {
  old?: DrawnSide;
  now?: DrawnSide;
  /** 세계의 X · Y · Z가 그림에서 향하는 쪽(길이 1을 투영한 것) */
  axes: [P2, P2, P2];
}

/** 앞 · 오른쪽 · 위에서 본 방향(보는 사람 쪽) */
const EYE: V3 = [1, -1.5, 1.15];
/** 다른 귀에서 달라진 면의 테두리가 이만큼 더 보여야 그쪽으로 */
const BETTER = 0.2;
/** 곧은 토막을 나누는 수와, 휜 선의 이웃한 토막이 꺾이는 가장 큰 각 */
const PIECES = 60;
const BEND = (40 * Math.PI) / 180;
/** 방향을 고를 때 보는 점의 수 */
const PROBES = 48;

const frameOf = (v: V3): ViewFrame => {
  const n = scale(v, 1 / Math.hypot(...v));
  const X = scale([-n[1], n[0], 0], 1 / Math.hypot(n[0], n[1]));
  return { X, Y: cross(n, X), n };
};
const FRAMES: readonly ViewFrame[] = [1, -1].flatMap((z) => [1, -1].flatMap((y) => [1, -1].map((x) => frameOf([x * EYE[0], y * EYE[1], z * EYE[2]]))));
const flat = (f: ViewFrame, p: V3): P2 => [dot(p, f.X), dot(p, f.Y)];

/** 부품 하나를 그린다. 그릴 선이 없으면 null */
export function drawRow(sides: { old?: Held | null; now?: Held | null }, rims: { old: readonly Rim[]; now: readonly Rim[] }): RowPicture | null {
  const list = (['old', 'now'] as const).flatMap((key) => (sides[key] ? [{ key, held: sides[key], rims: rims[key] }] : []));
  const frame = FRAMES[pick(list)]!;
  const out: RowPicture = { axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((e) => flat(frame, e as V3)) as RowPicture['axes'] };
  for (const { key, held, rims: r } of list) {
    const side = draw(held, r, frame);
    if (side) out[key] = side;
  }
  return out.old || out.now ? out : null;
}

function draw({ parts, names, wires }: Held, rims: readonly Rim[], frame: ViewFrame): DrawnSide | null {
  const cut = rims.map((r) => ({ no: r.no, loops: r.loops.map((l) => pieces(l)) }));
  const looks = cut.flatMap((r) => r.loops.flatMap((l) => l.looks));
  const p = projectView(parts, frame, names, 1, undefined, undefined, looks);
  const [lines, soft]: Seg[][] = [[], []];
  for (const { kind, seg } of p?.list ?? []) if (kind <= 1) (kind === VISIBLE ? lines : soft)!.push(seg);
  for (const w of wires)
    for (let i = 0; i + 5 < w.length; i += 6) {
      const [a, b] = [flat(frame, [w[i]!, w[i + 1]!, w[i + 2]!]), flat(frame, [w[i + 3]!, w[i + 4]!, w[i + 5]!])];
      const last = lines![lines!.length - 1];
      if (last?.kind === 'poly' && Math.hypot(last.pts[last.pts.length - 1]![0] - a[0], last.pts[last.pts.length - 1]![1] - a[1]) < 1e-9) last.pts.push(b);
      else lines!.push({ kind: 'poly', pts: [a, b] });
    }
  let at = 0;
  const marks = cut.map(({ no, loops }): DrawnMark => {
    const m: DrawnMark = { no, on: [], off: [] };
    for (const { pts, looks: l } of loops) {
      const flats = pts.map((q) => flat(frame, q));
      let was: P2[][] | null = null;
      for (let i = 0; i < l.length; i++) {
        const to = !p?.bare || p.bare[at + i]! > 0 ? m.on : m.off;
        if (to === was) to[to.length - 1]!.push(flats[i + 1]!);
        else (was = to).push([flats[i]!, flats[i + 1]!]);
      }
      at += l.length;
    }
    return m;
  });
  const box: DrawnSide['box'] = [Infinity, Infinity, -Infinity, -Infinity];
  const grow = ([x, y]: P2): void => {
    [box[0], box[1], box[2], box[3]] = [Math.min(box[0], x), Math.min(box[1], y), Math.max(box[2], x), Math.max(box[3], y)];
  };
  for (const s of [...lines!, ...soft!]) for (const q of extremes(s)) grow(q);
  for (const { on, off } of marks) for (const l of [...on, ...off]) l.forEach(grow);
  if (!(box[2] >= box[0])) return null;
  return { lines: lines!, soft: soft!, marks, box, mid: flat(frame, middle(parts, wires)) };
}

/** 세계 상자의 가운데 */
function middle(parts: readonly CutPart[], wires: readonly Float64Array[]): V3 {
  const [lo, hi]: V3[] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  const grow = (p: V3): void => {
    for (let k = 0; k < 3; k++) [lo![k], hi![k]] = [Math.min(lo![k]!, p[k]!), Math.max(hi![k]!, p[k]!)];
  };
  for (const { mesh } of parts) each(mesh, grow);
  for (const w of wires) for (let i = 0; i + 2 < w.length; i += 3) grow([w[i]!, w[i + 1]!, w[i + 2]!]);
  return [0, 1, 2].map((k) => (lo![k]! + hi![k]!) / 2) as V3;
}
/** 그물의 꼭짓점들(세계) */
function each({ positions: P, matrix, origin: o = [0, 0, 0] }: Mesh3d, run: (p: V3, i: number) => void): void {
  for (let i = 0; i + 2 < P.length; i += 3) {
    const p: V3 = [P[i]! + o[0], P[i + 1]! + o[1], P[i + 2]! + o[2]];
    run(matrix ? transformPoint(matrix as M4, p) : p, i / 3);
  }
}

/** 테두리 하나를 토막으로. 곧은 변은 나눠 토막의 가운데에서, 휜 선의 짧은 토막은 곡면 위에 놓인 두 끝에서 보이는지 본다 */
function pieces(loop: readonly V3[]): { pts: V3[]; looks: V3[][] } {
  const size = Math.hypot(...[0, 1, 2].map((k) => loop.reduce((n, p) => Math.max(n, p[k]!), -Infinity) - loop.reduce((n, p) => Math.min(n, p[k]!), Infinity)));
  const step = size / PIECES;
  const dir = (i: number): V3 | null => {
    const [a, b] = [loop[i], loop[i + 1]];
    if (!a || !b) return null;
    const d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const l = Math.hypot(...d);
    return l > 0 ? scale(d, 1 / l) : null;
  };
  const closed = loop.length > 3 && loop[0]!.every((v, k) => v === loop[loop.length - 1]![k]);
  const n = loop.length - 1;
  const bent = (i: number, d: V3): boolean =>
    [i - 1, i + 1].some((j) => {
      const e = dir(closed ? (j + n) % n : j);
      const c = e ? dot(d, e) : 1;
      return c < 1 - 1e-9 && c > Math.cos(BEND);
    });
  const pts: V3[] = [loop[0]!];
  const looks: V3[][] = [];
  for (let i = 0; i < n; i++) {
    const [a, b, d] = [loop[i]!, loop[i + 1]!, dir(i)];
    if (!d) continue;
    const long = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    if (bent(i, d)) {
      looks.push([a, b]);
      pts.push(b);
      continue;
    }
    const m = Math.max(1, Math.ceil(long / step));
    const on = (t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    for (let k = 0; k < m; k++) {
      looks.push([on((k + 0.5) / m)]);
      pts.push(k + 1 < m ? on((k + 1) / m) : b);
    }
  }
  return { pts, looks };
}

/** 어느 귀에서 볼지: 테두리의 점들 가운데 삼각형에 가리지 않는 몫이 가장 큰 쪽. 처음 것과 비슷하면 처음 것 */
function pick(list: readonly { held: Held; rims: readonly Rim[] }[]): number {
  const sum = FRAMES.map(() => 0);
  for (const { held, rims } of list) {
    const all = rims.flatMap((r) => r.loops.flatMap((l) => l.slice(1)));
    if (!all.length) continue;
    const probes = Array.from({ length: Math.min(PROBES, all.length) }, (_, i) => all[Math.floor((i * all.length) / Math.min(PROBES, all.length))]!);
    FRAMES.forEach((f, i) => (sum[i]! += share(held.parts, probes, f)));
  }
  let best = 0;
  for (let i = 1; i < sum.length; i++) if (sum[i]! > sum[best]! + (best ? 1e-9 : BETTER)) best = i;
  return best;
}
function share(parts: readonly CutPart[], probes: readonly V3[], { X, Y, n }: ViewFrame): number {
  const at = probes.map((p) => [dot(p, X), dot(p, Y), dot(p, n)] as V3);
  const seen = at.map(() => true);
  for (const { mesh } of parts) {
    const V = new Float64Array(mesh.positions.length);
    const [lo, hi] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
    each(mesh, (p, i) => {
      V[3 * i] = dot(p, X);
      V[3 * i + 1] = dot(p, Y);
      V[3 * i + 2] = dot(p, n);
      for (let k = 0; k < 3; k++) [lo[k], hi[k]] = [Math.min(lo[k]!, V[3 * i + k]!), Math.max(hi[k]!, V[3 * i + k]!)];
    });
    // 휜 테두리의 점은 이웃 삼각형보다 조금 안쪽일 수 있다
    const eps = Math.hypot(...lo.map((v, k) => hi[k]! - v)) * 2e-3;
    const I = mesh.indices;
    for (let t = 0, m = (I ? I.length : V.length / 3) - 2; t < m; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => 3 * (I ? I[t + k]! : t + k)) as [number, number, number];
      const [ax, ay, bx, by, cx, cy] = [V[a]!, V[a + 1]!, V[b]!, V[b + 1]!, V[c]!, V[c + 1]!];
      const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      if (!area) continue;
      for (let i = 0; i < at.length; i++) {
        const [x, y, z] = at[i]!;
        if (!seen[i] || (x < ax && x < bx && x < cx) || (x > ax && x > bx && x > cx) || (y < ay && y < by && y < cy) || (y > ay && y > by && y > cy)) continue;
        const u = ((x - ax) * (cy - ay) - (y - ay) * (cx - ax)) / area;
        const v = ((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / area;
        if (u > 1e-6 && v > 1e-6 && u + v < 1 - 1e-6 && V[a + 2]! + u * (V[b + 2]! - V[a + 2]!) + v * (V[c + 2]! - V[a + 2]!) > z + eps) seen[i] = false;
      }
    }
  }
  return seen.filter(Boolean).length / Math.max(1, seen.length);
}

/** 그물의 좌표에서 가장 큰 값(faceLoops의 눈금) */
export const reachOf = ({ positions: P }: Pick<Mesh3d, 'positions'>): number => {
  let reach = 0;
  for (let i = 0; i < P.length; i++) reach = Math.max(reach, Math.abs(P[i]!));
  return reach;
};
/** 그물에서 면들의 테두리(세계). 면마다 삼각형 하나만 닿는 변을 이어 낸다. 한 면이 제 자신과 맞닿은 이음선은 나오지 않는다. 면마다 따로 부르면 reach를 한 번만 셈해 준다 */
export function faceLoops(mesh: Mesh3d, triStart: ArrayLike<number>, faces: readonly number[], reach = reachOf(mesh)): V3[][] {
  const { positions: P, indices: I, matrix, origin: o = [0, 0, 0] } = mesh;
  /** 같은 자리를 두 꼭짓점으로 적은 것을 하나로 볼 눈금(float32의 반올림) */
  const q = reach * 2e-6 || 1;
  const out: V3[][] = [];
  for (const f of new Set(faces)) {
    const at = new Map<string, number>();
    const where: V3[] = [];
    const id = (t: number): number => {
      const i = 3 * (I ? I[t]! : t);
      const key = `${Math.round(P[i]! / q)},${Math.round(P[i + 1]! / q)},${Math.round(P[i + 2]! / q)}`;
      let n = at.get(key);
      if (n === undefined) {
        const p: V3 = [P[i]! + o[0], P[i + 1]! + o[1], P[i + 2]! + o[2]];
        at.set(key, (n = where.push(matrix ? transformPoint(matrix as M4, p) : p) - 1));
      }
      return n;
    };
    const net = new Map<string, [number, number, number]>();
    for (let t = 3 * triStart[f]!; t < 3 * triStart[f + 1]!; t += 3) {
      const c = [id(t), id(t + 1), id(t + 2)];
      for (let k = 0; k < 3; k++) {
        const [a, b] = [c[k]!, c[(k + 1) % 3]!];
        if (a === b) continue;
        const key = a < b ? `${a},${b}` : `${b},${a}`;
        const e = net.get(key);
        if (e) e[2]++;
        else net.set(key, [a, b, 1]);
      }
    }
    const next = new Map<number, number[]>();
    for (const [a, b, n] of net.values()) if (n === 1) (next.get(a) ?? next.set(a, []).get(a)!).push(b);
    for (const [a, l] of next)
      for (; l.length; ) {
        const loop = [where[a]!];
        for (let b = l.pop(); b !== undefined; b = next.get(b)?.pop()) loop.push(where[b]!);
        out.push(loop);
      }
  }
  return out;
}

/** 부품을 옮긴다(형상은 함께 쓴다) */
export const moveHeld = (h: Held, M: M4): Held => ({
  names: h.names,
  parts: h.parts.map((p) => ({ ...p, mesh: { ...p.mesh, matrix: mul(M, p.mesh.matrix as M4) } })),
  wires: h.wires.map((w) => {
    const out = new Float64Array(w.length);
    for (let i = 0; i + 2 < w.length; i += 3) out.set(transformPoint(M, [w[i]!, w[i + 1]!, w[i + 2]!]), i);
    return out;
  }),
});
