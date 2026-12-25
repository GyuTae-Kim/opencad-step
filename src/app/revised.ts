/**
 * 앞 판과 달라진 부품의 도면에서 그림마다의 셈(595차 — 순수, 투영도 워커 조각): projectdxf.ts가 고른 그림들과 같은 틀로 앞 판을 그려 changes.ts에 견주게 하고, 치수마다의 앞 값과 구멍 표에서 빠진 구멍을 찾는다.
 * 종이의 크기와 상관없는 셈이라 한 번만 한다(gather). 구름과 번호를 놓는 일은 arrange가 축척마다 다시 한다
 */
import { reviveFaceSurfaces } from '../facesurf';
import { axles } from './centers';
import { type Bored, type Box4, findMarks, hull, type Lines, netOf, pairHoles, pick, type Seen, type WasAsk } from './changes';
import { bandsOf, type Bend, joinBodies, nearOf, reachAlong } from './cutbend';
import { measureInner, type Want } from './cutdims';
import { findSights, type Found } from './holesheet';
import { shapeOf, type V3 } from './holetable';
import { findInner, type Inner } from './inside';
import { extremes, type P2, type Seg } from './outline';
import { readHoles } from './pitch';
import { type Drawn, HIDDEN, projector, type Shapes, type ViewFrame } from './project';
import type { ChangeLine } from './revisejob';
import { type CutBody, cutBodies, type CutNames, type CutPart, sectionFrame } from './sectioncut';

/** 그림 하나: 틀과, 단면이면 자르는 평면(half면 견주지 않는다) */
export interface Eyed {
  frame: ViewFrame;
  /** 지금 판의 선(이 그림에 그려지는 것)과 단면의 자른 윤곽 */
  list: readonly Drawn[];
  edges: readonly Seg[];
  box: readonly number[];
  cut?: { offset: number; bend?: Bend; half?: boolean };
}
export interface Revised extends Seen {
  lines: readonly ChangeLine[];
  /** 그림마다 앞 판의 [가로, 세로] 크기. 견줄 수 없으면 null */
  spans: (P2 | null)[];
  /** 그림마다 앞 판에만 있는 선을 두른 상자 */
  reach: (Box4 | null)[];
  /** 지금 구멍의 꼬리표 → 앞 판의 짝(없으면 null — 더해진 구멍)과, 그림마다 앞 판의 왼쪽 아래 */
  of: ReadonlyMap<string, Bored | null>;
  origin: (P2 | null)[];
  /** 앞 판에 있다가 빠진 구멍: 처음 보이던 그림과 거기서의 자리(그림의 좌표) */
  gone: { view: number; at: P2; hole: Bored }[];
  /** 단면에서 재는 것 하나를 앞 판에서 잰 것(cutdims.ts Want의 key마다. 같은 방향의 단면이라 그림의 좌표도 같다) */
  values: (x: Inner, normal: readonly number[]) => Map<string, Want>;
}
const dot = (a: readonly number[], b: readonly number[]): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const at3 = ({ X, Y, n }: ViewFrame, p: P2, depth: number): V3 => [0, 1, 2].map((k) => p[0] * X[k]! + p[1] * Y[k]! + depth * n[k]!) as V3;
const far = (a: readonly number[], b: readonly number[]): number => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
/** 여는 자리 둘레가 이만큼은 보여야 그 그림의 구멍이다(projectdxf.ts와 같다) */
const SEEN = 0.25;
/** 견주기가 같다고 볼 길이(mm — shapesame.ts의 두 배) */
const GRAIN = 0.006;

export const partsOf = (r: Pick<WasAsk, 'parts' | 'faces' | 'edges'>, surf: ReturnType<typeof reviveFaceSurfaces>): CutPart[] =>
  r.parts.map(({ mesh, face, edge }): CutPart => ({ mesh, faces: r.faces[face] ?? null, edges: r.edges[edge] ?? null, ...(surf && face >= 0 ? { surf: (f: number) => surf(face, f) } : {}) }));

const bored = ({ table }: Pick<Found, 'table'>): Bored[] => table.parts.flatMap((p) => p.rows.flatMap((row) => row.seats.map((seat, i): Bored => ({ tag: `${row.tag}${i + 1}`, row, seat }))));

export function revise(was: WasAsk, surf: ReturnType<typeof reviveFaceSurfaces>, parts: readonly CutPart[], eyes: readonly Eyed[], base: number, found: Found | null, mm: number): Revised {
  const old = partsOf(was, surf);
  const depths = eyes.map((e) => e.cut?.offset ?? Infinity);
  const shapes: Shapes = new Map();
  const holes = new Map<unknown, ReturnType<typeof readHoles> | null>();
  const read = (p: CutPart): ReturnType<typeof readHoles> | null => {
    const key = p.mesh.positions;
    if (!holes.has(key)) {
      const s = shapeOf(p.mesh, p.faces, p.edges, was.names.faces, was.names.edges);
      holes.set(key, s && readHoles(s));
    }
    return holes.get(key)!;
  };
  const sights = was.holes ? findSights(old, was.holes, read, eyes.map((e) => e.frame), depths) : null;
  /** 그림마다 앞 판에서 정면으로 보이던 구멍의 꼬리표와 자리 */
  const seenOld: Map<string, P2>[] = eyes.map(() => new Map());
  const segs = (bodies: readonly CutBody[]): Seg[] => bodies.flatMap((b) => b.loops.flatMap((l) => l.segs));
  const boxes: (Box4 | null)[] = [];
  const lines = eyes.map(({ frame, list, edges, cut }, i): { now: Lines; old: Lines } => {
    boxes.push(null);
    const none: Lines = { shown: [], hidden: [] };
    if (cut?.half) return { now: none, old: none };
    if (cut?.bend?.turns.length) {
      // 꺾은 단면은 자른 윤곽만 견준다
      const { k, turns } = cut.bend;
      const reach = reachAlong(old, k ? frame.Y : frame.X);
      const planes = [cut.offset, ...turns.map((t) => t.offset)].map((offset) => cutBodies(old, { normal: frame.n, offset }, was.names, mm).bodies);
      const solid = (p: P2): V3 => { const t = p[k]; const depth = turns.reduce((n, q) => (t >= q.at ? q.offset : n), cut.offset); return at3(frame, p, depth); };
      return { now: { shown: [...edges], hidden: [], solid }, old: { shown: segs(joinBodies(planes, bandsOf(cut.bend), nearOf(reach[1] - reach[0], mm), mm).bodies), hidden: [] } };
    }
    const bodies = cut ? cutBodies(old, { normal: frame.n, offset: cut.offset }, was.names, mm).bodies : null;
    const looks = sights?.sights[i] ?? [];
    const v = projector(frame, was.names, mm, shapes, false)(old, undefined, bodies ? { depth: cut!.offset, bodies } : undefined, looks.map((s) => s.ring));
    looks.forEach((s, k) => {
      if (s.met || (v?.bare?.[k] ?? 0) >= SEEN) seenOld[i]!.set(s.tag, [dot(s.at, frame.X), dot(s.at, frame.Y)]);
    });
    const split = (l: readonly Drawn[], more: readonly Seg[]): Lines => ({ shown: [...l.filter((x) => x.kind !== HIDDEN).map((x) => x.seg), ...more], hidden: l.filter((x) => x.kind === HIDDEN).map((x) => x.seg) });
    const own = split(v?.list ?? [], bodies ? segs(bodies) : []);
    if (own.shown.length) boxes[i] = hull(own.shown.flatMap(extremes));
    return { now: { ...split(list, edges), ...(cut ? { solid: (p: P2): V3 => at3(frame, p, cut.offset) } : {}) }, old: own };
  });
  const got = findMarks(was.lines, eyes.map((e) => e.frame), lines.map((l) => l.now), lines.map((l) => l.old), parts, old, GRAIN * mm);
  // 꺾은 단면의 크기는 같은 방향을 재는 다른 그림에서
  const spanOf = (i: number, k: 0 | 1): number | null => {
    const own = boxes[i];
    if (own) return own[k + 2]! - own[k]!;
    const way = k ? eyes[i]!.frame.Y : eyes[i]!.frame.X;
    for (let j = 0; j < base; j++) for (const q of [0, 1] as const) {
      const b = boxes[j];
      const same = Math.abs(dot(way, q ? eyes[j]!.frame.Y : eyes[j]!.frame.X)) > 1 - 1e-12;
      const now = eyes[j]!.box;
      // 지금 판에서 두 그림의 크기가 같을 때만
      if (b && same && Math.abs(now[q + 2]! - now[q]! - (eyes[i]!.box[k + 2]! - eyes[i]!.box[k]!)) < GRAIN * mm) return b[q + 2]! - b[q]!;
    }
    return null;
  };
  const spans = eyes.map((_, i): P2 | null => {
    const [w, h] = [spanOf(i, 0), spanOf(i, 1)];
    return w === null || h === null ? null : [w, h];
  });
  const [now, before] = [found ? bored(found) : [], sights ? bored(sights) : []];
  const pairs = found && sights ? pairHoles(now, before, was.lines, parts, old, GRAIN * mm) : { of: new Map<string, Bored | null>(), gone: [] };
  const gone = pairs.gone.flatMap((hole) => {
    const view = seenOld.findIndex((m, i) => i < base && m.has(hole.tag));
    return view < 0 ? [] : [{ view, at: seenOld[view]!.get(hole.tag)!, hole }];
  });
  let inner: Inner[] | null = null;
  const values: Revised['values'] = (x, normal) => {
    let own: Inner | null = null;
    if (x.hole) {
      const pair = pairs.of.get(x.hole.tag);
      if (pair) {
        const { seat, row } = pair;
        const [a, b] = [seat.at[0]!, seat.at[1] ?? (seat.at[0]!.map((v, k) => v - seat.out[k]! * row.hole.depth) as V3)];
        const flip = seat.at.length > 1 && far(b, x.a) < far(a, x.a);
        own = { ...x, part: old.findIndex((p) => p.mesh.id === seat.id), a: [...(flip ? b : a)] as V3, b: [...(flip ? a : b)] as V3, r: Math.max(row.hole.d / 2, ...seat.r, ...row.hole.steps.flatMap((s) => (s.kind === 'key' ? [] : [s.d / 2]))), hole: { hole: row.hole, tag: pair.tag } };
      }
    } else if (sights) {
      inner ??= findInner(old, sights.table, (p) => axles(p, was.names), was.names).list;
      const mid = (y: Inner): V3 => y.a.map((v, k) => (v + y.b[k]!) / 2) as V3;
      const near = inner.filter((y) => !y.hole && !y.half === !x.half && !y.shut === !x.shut && far(mid(y), mid(x)) < x.r / 2).sort((p, q) => far(mid(p), mid(x)) - far(mid(q), mid(x)))[0];
      if (near) own = near;
    }
    if (!own || own.part < 0) return new Map();
    const l = Math.hypot(normal[0]!, normal[1]!, normal[2]!);
    const n = normal.map((v) => v / l);
    const { bodies } = cutBodies(old, { normal: n, offset: (dot(n, own.a) + dot(n, own.b)) / 2 }, was.names, mm);
    const loops = bodies.filter((b) => b.part === own!.part).flatMap((b) => b.loops.map((q) => q.segs));
    if (!loops.length) return new Map();
    const box = hull(loops.flat().flatMap(extremes));
    return new Map(measureInner(own, sectionFrame(n), loops, Math.max(box[2] - box[0], box[3] - box[1])).wants.map((w) => [w.key, w]));
  };
  return { ...got, lines: was.lines, spans, reach: got.ghosts.map((g) => (g.length ? hull(g.flatMap(extremes)) : null)), of: pairs.of, origin: eyes.map((_, i) => (boxes[i] ? [boxes[i]![0], boxes[i]![1]] : null)), gone, values };
}

/** 앞 · 오른쪽 · 위에서 보는 방향과, 더할 단면의 수 */
const LOOKS: readonly V3[] = [[0, -1, 0], [1, 0, 0], [0, 0, 1]];
const MORE = 2;
/** 어느 그림에도 보이는 선으로 드러나지 않는 것(뒤쪽 · 안쪽)을 지나는 단면들. 그 평면의 자른 윤곽이 그 면에서 달라질 때만 */
export function cutsFor({ seen, rims, lines }: Revised, was: WasAsk, surf: ReturnType<typeof reviveFaceSurfaces>, parts: readonly CutPart[], names: CutNames, mm: number): { normal: V3; offset: number }[] {
  const old = partsOf(was, surf);
  const left = new Set(seen.flatMap((s, k) => (s === 'show' || lines[k]!.what === 'shape' || !rims[k]!.length ? [] : [k])));
  const out: { normal: V3; offset: number }[] = [];
  /** 그 평면에서 달라진 윤곽의 길이(그 면들의 둘레에서) */
  const shows = (normal: V3, offset: number): ((k: number) => number) => {
    const frame = sectionFrame(normal);
    const [a, b] = [cutBodies(old, { normal, offset }, was.names, mm), cutBodies(parts, { normal, offset }, names, mm)].map((x) => x.bodies.flatMap((q) => q.loops.flatMap((l) => l.segs))) as [Seg[], Seg[]];
    if (!a.length && !b.length) return () => 0;
    const all = hull([...a, ...b].flatMap(extremes));
    const wide = Math.hypot(all[2] - all[0], all[3] - all[1]) || 1;
    const tol = Math.max(GRAIN * mm, wide * 1e-5);
    const [na, nb] = [netOf(a, tol, wide), netOf(b, tol, wide)];
    const diff = [...a.flatMap((s) => pick(s, nb, tol, false)), ...b.flatMap((s) => pick(s, na, tol, false))].map((s) => hull(extremes(s)));
    return (k) => {
      const w = hull(rims[k]!.flat().map((p): P2 => [dot(p, frame.X), dot(p, frame.Y)]));
      const pad = wide * 1e-3;
      return diff.reduce((n, d) => (d[0] < w[2] + pad && d[2] > w[0] - pad && d[1] < w[3] + pad && d[3] > w[1] - pad ? n + Math.hypot(d[2] - d[0], d[3] - d[1]) : n), 0);
    };
  };
  for (const k of [...left]) {
    if (!left.has(k) || out.length === MORE) continue;
    const pts = rims[k]!.flat();
    const [lo, hi] = [0, 1].map((e) => [0, 1, 2].map((c) => pts.reduce((m, p) => (e ? Math.max(m, p[c]!) : Math.min(m, p[c]!)), e ? -Infinity : Infinity))) as [V3, V3];
    const mid = lo.map((v, c) => (v + hi[c]!) / 2) as V3;
    let best: { normal: V3; offset: number; score: number; of: (k: number) => number } | null = null;
    for (const normal of LOOKS) {
      const of = shows(normal, dot(normal, mid));
      const score = of(k);
      if (score > (best?.score ?? 0) * 1.01) best = { normal, offset: dot(normal, mid), score, of };
    }
    if (!best) continue;
    out.push({ normal: best.normal, offset: best.offset });
    for (const j of [...left]) if (best.of(j) > 0) left.delete(j);
  }
  return out;
}
