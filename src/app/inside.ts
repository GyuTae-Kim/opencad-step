/**
 * 부품 도면의 단면 자리(594차 — 순수, DOM 없음. 투영도 워커 조각): 바깥에서 깊이가 보이지 않는 것을 찾아, 그것들의 축을 지나는 평면을 고른다. 하나도 없으면 단면을 넣지 않는다.
 *
 * - 찾는 것: 막힌 구멍 · 단이 진 구멍 · 안쪽 홈 · 다른 구멍에서 끝나는 구멍 · 넓은 접시 자리 · 관(둘레의 살이 고르고 지름의 반보다 긴 보어 — 부싱 · 허브 · 단이 진 몸) · 사방이 막힌 주머니 · 막힌 빈 속.
 *   곧은 관통 구멍 · 모따기 · 와셔 같은 얇은 고리 · 옆이 트인 홈 · 관통 창은 세 그림에서 다 읽히므로 찾지 않는다. 각관도 끝에서 본 그림에 벽이 다 보인다
 * - 주머니: 바닥인 평면의 여러 점에서 바닥을 따라(도면의 가로세로와 바닥의 변을 따라) 쏜 광선이 모두 제 몸에 막히면 옆에서 보이지 않는 것이다. 깊이는 그 광선이 처음 트이는 높이까지다
 * - 자르는 평면: 같은 규격은 하나만 보이면 되므로 규격의 수로 센다. 앞 · 오른쪽 · 위에서 보는 평면 가운데 새 규격을 가장 많이 지나는 것을 고르고, 나란한 다른 줄에 있는 것은 직각으로 꺾어(cutbend.ts) 하나에 담는다.
 *   그래도 남으면 단면을 하나 더, 모두 셋까지. 넘는 규격은 수를 돌려준다(깊이는 구멍 표에 있다). 어느 그림의 축과도 나란하지 않은 구멍은 그 축을 지나는 세운 평면
 * - 길이로 자르지 않는 것: 속이 찬 축은 단면이 없고, 축에 판 키 자리는 축에 직각으로 자른다. 볼트처럼 제 축 위에 육각 · 별 모양의 홈뿐인 것도 단면이 없다. 축의 끝에 막힌 구멍이 있으면 그것을 보이려고 길이로 자른다.
 *   리브는 형상에서 가려내지 않으므로 지나면 다른 데와 같이 빗금을 긋는다(모두 스스로 정한 것)
 *
 * 일의 양: 평면마다 광선 많아야 마흔여덟 개(대부분 첫 광선에서 그친다) × log 삼각형, 구멍은 수에 비례. 꺾기는 규격의 수 × 그 규격의 구멍 수
 */
import { type Bvh, buildBvh, raycastTriangles } from 'opencad-viewer3d/bvh';
import { shapeKind } from '../facekind';
import type { Axle } from './centers';
import { type Bend, reachAlong } from './cutbend';
import type { Hole } from './holes';
import type { HoleNode, HoleTable } from './holetable';
import { cutName } from './cutsheet';
import { type CutNames, type CutPart, sectionFrame } from './sectioncut';

type V3 = [number, number, number];
/** 바깥에서 깊이가 보이지 않는 것 하나(도면 좌표) */
export interface Inner {
  /** 같은 값이면 같은 규격 */
  kind: number;
  /** 몇째 몸체 */
  part: number;
  /** 축 위의 두 점(여는 쪽이 앞 — 빈 속이면 두 끝)과 축에서 가장 먼 벽까지 */
  a: V3;
  b: V3;
  r: number;
  hole?: { hole: Hole; tag: string };
  /** 주머니나 빈 속: 바닥이 차지한 상자의 반 크기 */
  half?: V3;
  shut?: true;
  /** 둘레의 살이 고른 구멍(벽 두께를 잰다) */
  tube?: true;
}
/** 고른 단면 하나와 거기서 보이는 것들(규격마다 하나) */
export interface AutoCut {
  name: string;
  normal: V3;
  offset: number;
  bend?: Bend;
  shows: Inner[];
}

const dot = (a: readonly number[], b: readonly number[]): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const cross = (a: readonly number[], b: readonly number[]): V3 => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
const along = (a: readonly number[], d: readonly number[], t: number): V3 => [a[0]! + d[0]! * t, a[1]! + d[1]! * t, a[2]! + d[2]! * t];
const len = (a: readonly number[]): number => Math.hypot(a[0]!, a[1]!, a[2]!);
const unit = (a: readonly number[]): V3 => {
  const l = len(a) || 1;
  return [a[0]! / l, a[1]! / l, a[2]! / l];
};
/** 나란하거나 직각인 것으로 볼 각 */
const PARALLEL = 1e-4;
/** 모따기가 아니라 접시 자리로 볼 지름의 비, 관으로 볼 길이(보어 지름의 배수) */
const SINK = 1.5;
const TUBE = 0.5;
/** 관인지 볼 때 축을 따라 볼 자리와 자리마다의 광선, 그 가운데 어긋나도 되는 수(바깥의 키 홈 · 납작하게 깎은 데) */
const LEVELS = 9;
const SPOKES = 12;
const SPARE = 3;
/** 길이로 자르지 않을 축: 지름의 이만큼보다 길다 */
const SHAFT = 2;
/** 단면의 수와 단면 하나를 꺾는 수 */
const MOST = 3;
const TURNS = 4;
/** 꺾는 자리 둘레에 있어야 할 틈(그쪽 크기의 몫) */
const ROOM = 0.004;

/** 몸체 하나: 그물 좌표와 도면 좌표를 오가는 것 */
interface Body {
  part: number;
  mesh: CutPart['mesh'];
  /** 도면의 방향 → 그물의 방향, 그물의 점 · 방향 → 도면의 것, 그 배율 */
  back: (d: readonly number[]) => V3;
  go: (p: readonly number[]) => V3;
  turn: (d: readonly number[]) => V3;
  scale: number;
  tree: () => Bvh;
  /** 도면의 점에서 도면의 방향으로 쏜 광선이 제 몸에 처음 닿는 거리 */
  cast: (o: readonly number[], d: readonly number[]) => number;
}
function bodyOf(part: CutPart, i: number): Body {
  const { mesh } = part;
  const M = mesh.matrix ?? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const o = mesh.origin ?? [0, 0, 0];
  const turn = (d: readonly number[]): V3 => [0, 1, 2].map((k) => M[k]! * d[0]! + M[k + 4]! * d[1]! + M[k + 8]! * d[2]!) as V3;
  const scale = len(turn([1, 0, 0])) || 1;
  let bvh: Bvh | null = null;
  const tree = (): Bvh => (bvh ??= buildBvh('triangle', mesh.positions, mesh.indices));
  const back = (d: readonly number[]): V3 => [0, 1, 2].map((k) => (M[k * 4]! * d[0]! + M[k * 4 + 1]! * d[1]! + M[k * 4 + 2]! * d[2]!) / scale) as V3;
  return {
    part: i,
    mesh,
    turn,
    back,
    go: (p) => turn([p[0]! + o[0]!, p[1]! + o[1]!, p[2]! + o[2]!]).map((v, k) => v + M[12 + k]!) as V3,
    scale,
    tree,
    cast: (p, d) => {
      const from = back([p[0]! - M[12]!, p[1]! - M[13]!, p[2]! - M[14]!]).map((v, k) => v / scale - o[k]!);
      return (raycastTriangles(tree(), mesh.positions, mesh.indices, from, unit(back(d)))?.t ?? Infinity) * scale;
    },
  };
}

/** 구멍 하나가 세 그림에서 읽히지 않는지. 관은 부르는 쪽이 따로 본다 */
export const buried = (h: Hole): boolean => !h.through || h.meets || h.steps.some((s) => s.kind === 'bore' || s.kind === 'groove' || (s.kind === 'sink' && s.d >= SINK * h.d));

/** 바깥에서 깊이가 보이지 않는 것들(list)과, 그 밖의 구멍들(rest — 꺾는 벽이 지나지 않게 할 때만 본다) */
export function findInner(parts: readonly CutPart[], table: Pick<HoleTable<HoleNode>, 'parts' | 'skips'>, axlesOf: (part: CutPart) => readonly Axle[], names: CutNames): { list: Inner[]; rest: Inner[] } {
  const out: Inner[] = [];
  const rest: Inner[] = [];
  let kinds = 0;
  const nth = new Map(parts.map((p, i) => [p.mesh.id, i]));
  const bodies = parts.map(bodyOf);
  /** 그물마다 구멍의 면들 */
  const taken = new Map<string, Set<number>>();
  // ── 구멍 ──
  for (const { rows } of table.parts)
    for (const row of rows) {
      const { hole } = row;
      const kind = kinds++;
      for (const [id, faces] of row.faces) {
        const had = taken.get(id);
        if (had) for (const f of faces) had.add(f);
        else taken.set(id, new Set(faces));
      }
      const deep = buried(hole);
      row.seats.forEach((s, i) => {
        const part = nth.get(s.id)!;
        const a = s.at[0]!;
        const b = s.at[1] ?? along(a, s.out, -hole.depth);
        const r = Math.max(hole.d / 2, ...s.r, ...hole.steps.flatMap((x) => (x.kind === 'key' ? [] : [x.d / 2])));
        const long = len(b.map((v, k) => v - a[k]!)) >= TUBE * hole.d;
        const tube = hole.through && (deep || long) && tubular(bodies[part]!, a, b, hole.d / 2);
        (deep || tube ? out : rest).push({ kind, part, a: [...a], b: [...b], r, hole: { hole, tag: `${row.tag}${i + 1}` }, ...(tube ? { tube } : {}) });
      });
    }
  // ── 원기둥 벽이 없는 것과 두 끝이 막힌 것: 그 축을 따라 ──
  for (const { why, faces } of table.skips) {
    if (why !== 'void' && why !== 'cone') continue;
    for (const [id, list] of faces) {
      const part = nth.get(id)!;
      const { go, turn, scale } = bodies[part]!;
      const had = taken.get(id) ?? taken.set(id, new Set()).get(id)!;
      for (const x of axlesOf(parts[part]!)) {
        if (!x.a || !x.whole || !x.faces.some((f) => list.includes(f))) continue;
        for (const f of x.faces) had.add(f);
        const u = unit(turn(x.a));
        const o = go(x.o);
        out.push({ kind: kinds++, part, a: along(o, u, x.hi * scale), b: along(o, u, x.lo * scale), r: x.r * scale, shut: true });
      }
    }
  }
  // ── 주머니 ──
  bodies.forEach((body, i) => {
    const pockets = pocketsOf(body, parts[i]!, names, taken.get(body.mesh.id) ?? new Set());
    if (pockets.length === 1 && !out.some((x) => x.part === i) && screw(body, axlesOf(parts[i]!), pockets[0]!)) return;
    /** 깊이와 크기가 같은 것끼리 한 규격 */
    const same: { kind: number; key: number[] }[] = [];
    for (const { area, ...p } of pockets) {
      const key = [len(p.b.map((v, k) => v - p.a[k]!)), Math.sqrt(area), ...unit(p.b.map((v, k) => v - p.a[k]!)).map((v) => v * p.r)];
      let had = same.find((s) => s.key.every((v, k) => Math.abs(v - key[k]!) <= 1e-3 * p.r));
      if (!had) same.push((had = { kind: kinds++, key }));
      out.push({ ...p, kind: had.kind, part: i });
    }
  });
  return { list: out, rest };
}

/** 구멍의 벽을 두른 살이 둘레로 고른지(관 · 부싱 · 허브): 축을 따라 고른 자리마다 벽에서 바깥으로 쏜 광선의 거리가 거의 모두 같은 데가 그렇지 않은 데보다 많으면. 바깥이 단이 지거나 원뿔이거나 돌린 곡면이어도 된다. 너트와 판에 난 구멍은 고르지 않다 */
function tubular({ cast }: Body, a: V3, b: V3, r: number): boolean {
  const d = b.map((v, k) => v - a[k]!) as V3;
  const u = unit(d);
  const x = unit(cross(u, Math.abs(u[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0]));
  const y = cross(u, x);
  let [on, off] = [0, 0];
  for (let i = 0; i < LEVELS && off < LEVELS / 2; i++) {
    const o = along(a, d, (i + 0.5) / LEVELS);
    // 카운터보어나 접시 자리의 높이면 그 벽이 둘레로 고르다: 가장 가는 벽이 있는 데만 본다
    if (Math.abs(cast(o, x) - r) > 0.03 * r) continue;
    const far: number[] = [];
    // 앞의 넷이 이미 제각각이면 나머지는 쏘지 않는다
    for (let k = 0; k < SPOKES && (k < 4 || even(far) >= k - SPARE); k++) {
      const t = (((k * 5) % SPOKES) * 2 * Math.PI) / SPOKES + 0.1;
      const w = along(x.map((v) => v * Math.cos(t)), y, Math.sin(t));
      // 벽의 깎인 면은 식의 원보다 안쪽이라, 조금만 나가도 살 안이다. 축에서 잰 거리로 견준다
      far.push(r + cast(along(o, w, r * 1.0005), w));
    }
    if (far.length === SPOKES && even(far) >= SPOKES - SPARE) on++;
    else off++;
  }
  return on > off;
}
/** 거의 같은 거리가 가장 많은 것의 수(2% 안 — 화면 삼각형의 깎인 면만큼) */
const even = (far: readonly number[]): number => far.reduce((m, v) => Math.max(m, v < Infinity ? far.filter((w) => Math.abs(w - v) <= 0.02 * v + 1e-9).length : 0), 0);

/** 주머니를 찾을 때의 바닥 하나 */
type Floor = Omit<Inner, 'kind' | 'part'> & { area: number };
/** 바닥에서 이만큼(몸 크기의 몫) 띄워 광선을 쏜다. 이보다 얕은 것은 주머니가 아니다 */
const LIFT = 1e-3;
/** 바닥 하나에서 광선을 쏠 점의 수, 높이를 반씩 좁히는 횟수 */
const SPOTS = 3;
const HALVES = 24;
/** 옆에서 보이지 않는 바닥들. 막힌 빈 속은 마주 보는 면들 가운데 하나만 */
function pocketsOf({ mesh, back, go, turn, scale, tree }: Body, { faces: T }: CutPart, names: CutNames, holes: ReadonlySet<number>): Floor[] {
  const { positions: P, indices: I } = mesh;
  if (!T || !mesh.closed) return [];
  const [lo, hi]: [V3, V3] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  for (let i = 0; i < P.length; i++) {
    lo[i % 3] = Math.min(lo[i % 3]!, P[i]!);
    hi[i % 3] = Math.max(hi[i % 3]!, P[i]!);
  }
  const size = len(hi.map((v, k) => v - lo[k]!));
  if (!(size > 0)) return [];
  const lift = size * LIFT;
  const at = (t: number): V3 => {
    const i = (I ? I[t]! : t) * 3;
    return [P[i]!, P[i + 1]!, P[i + 2]!];
  };
  // 삼각형이 안쪽을 보게 적힌 몸이면 법선을 뒤집는다
  let volume = 0;
  for (let t = 0; t < (I ? I.length : P.length / 3); t += 3) volume += dot(at(t), cross(at(t + 1), at(t + 2)));
  const side = volume < 0 ? -1 : 1;
  const hit = (o: V3, d: V3): number => raycastTriangles(tree(), P, I, o, d, Infinity, 0)?.t ?? Infinity;
  const out: Floor[] = [];
  /** 같은 평면에 이어 놓인 면들(가운데 구멍이나 보스로 나뉜 바닥)은 하나로 본다: 상자가 겹치면 */
  type Spot = { c: V3; w: number; ways: V3[] };
  /** lo · hi는 도면의 자리에서 */
  const flats: { n: V3; d: number; lo: V3; hi: V3; area: number; big: Spot[] }[] = [];
  /** 바닥을 따라 볼 방향들: 도면의 가로세로와, 삼각형의 변 · 그 직각(비스듬히 난 홈은 그 길이 쪽으로 트여 있다) */
  const beside = (n: V3, sides: readonly V3[]): V3[] => {
    const N = unit(turn(n));
    const own = AXES.filter((e) => Math.abs(dot(e, N)) < PARALLEL).map((e) => unit(back(e)));
    return [...own, ...sides, ...sides.map((e) => cross(n, e))].flatMap((d) => [d, d.map((x) => 0 - x) as V3]);
  };
  for (let f = 0; f < T.kinds.length; f++) {
    if (holes.has(f) || shapeKind(T, f, names.faces) !== 'plane') continue;
    let [n, area]: [V3, number] = [[0, 0, 0], 0];
    const [l, h]: [V3, V3] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
    let big: Omit<Spot, 'ways'>[] = [];
    let sides: V3[] = [];
    for (let t = T.triStart[f]! * 3; t < T.triStart[f + 1]! * 3; t += 3) {
      const [a, b, c] = [at(t), at(t + 1), at(t + 2)];
      const x = cross(b.map((v, k) => v - a[k]!), c.map((v, k) => v - a[k]!));
      const w = len(x) / 2;
      n = along(n, x, 0.5);
      area += w;
      for (const p of [a, b, c].map(go)) for (const k of [0, 1, 2]) [l[k], h[k]] = [Math.min(l[k]!, p[k]!), Math.max(h[k]!, p[k]!)];
      if (!(w <= (big[0]?.w ?? 0))) sides = [[a, b], [b, c], [c, a]].map(([p, q]) => unit(q!.map((v, k) => v - p![k]!)));
      if (big.length < SPOTS || w > big[big.length - 1]!.w) big = [...big, { c: [0, 1, 2].map((k) => (a[k]! + b[k]! + c[k]!) / 3) as V3, w }].sort((p, q) => q.w - p.w).slice(0, SPOTS);
    }
    if (!(area > 0)) continue;
    n = unit(n).map((v) => v * side) as V3;
    // 몸을 두르는 상자의 끝에 놓인 면은 바깥이다
    const flat = [0, 1, 2].find((k) => Math.abs(n[k]!) > 1 - PARALLEL * PARALLEL);
    if (flat !== undefined && Math.abs((n[flat]! > 0 ? hi : lo)[flat]! - big[0]!.c[flat]!) < lift) continue;
    const ways = beside(n, sides);
    if (!big.every(({ c }) => ways.every((w) => hit(along(c, n, lift), w) < Infinity))) continue;
    const d = dot(n, big[0]!.c);
    const had = flats.find((x) => dot(x.n, n) > 1 - PARALLEL && Math.abs(x.d - d) < lift / 10 && [0, 1, 2].every((k) => x.lo[k]! <= h[k]! + lift * scale && x.hi[k]! >= l[k]! - lift * scale));
    if (had) {
      for (const k of [0, 1, 2]) [had.lo[k], had.hi[k]] = [Math.min(had.lo[k]!, l[k]!), Math.max(had.hi[k]!, h[k]!)];
      had.area += area;
      had.big.push(...big.map((x) => ({ ...x, ways })));
    } else flats.push({ n, d, lo: l, hi: h, area, big: big.map((x) => ({ ...x, ways })) });
  }
  for (const { n, lo: l, hi: h, area, big } of flats) {
    // 바닥의 상자는 도면의 자리에서 잰다: 그물에서 비스듬한 부품도 실제 크기로
    const half = [0, 1, 2].map((k) => (h[k]! - l[k]!) / 2) as V3;
    const { c: from, ways } = big.reduce((m, x) => (x.w > m.w ? x : m));
    const roof = hit(along(from, n, lift), n) + lift;
    const open = (up: number): boolean => ways.some((w) => hit(along(from, n, up), w) === Infinity);
    // 뚜껑에 막혔으면 거기까지, 아니면 옆이 트이는 높이까지
    let [low, top] = [lift, Math.min(roof, size * 2)];
    const shut = roof < Infinity;
    if (!shut) for (let k = 0; k < HALVES; k++) {
      const m = (low + top) / 2;
      if (open(m)) top = m;
      else low = m;
    }
    const N = unit(turn(n));
    const b = [0, 1, 2].map((k) => (l[k]! + h[k]!) / 2) as V3;
    const deep = top * scale;
    const a = along(b, N, deep);
    const mid = along(b, N, deep / 2);
    if (shut && out.some((x) => x.shut && len(mid.map((x2, k) => x2 - (x.a[k]! + x.b[k]!) / 2)) < size * scale * 1e-2)) continue;
    out.push({ a, b, r: len(half), half, area: area * scale * scale, ...(shut ? { shut: true as const } : {}) });
  }
  return out;
}
const AXES: readonly V3[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];

/** 볼트처럼 제 축 위에 넷이나 여섯으로 고르게 나뉜 홈뿐인 몸인지(육각 · 별 · 네모 · 십자). 길이로 자르지 않는다 */
function screw({ go, turn, scale, cast }: Body, list: readonly Axle[], p: Floor): boolean {
  const u = unit(p.b.map((v, k) => v - p.a[k]!));
  const deep = len(p.b.map((v, k) => v - p.a[k]!));
  const on = list.some((x) => {
    if (!x.a || !x.whole || Math.abs(dot(unit(turn(x.a)), u)) < 1 - PARALLEL * PARALLEL) return false;
    const d = go(x.o).map((v, k) => v - p.a[k]!) as V3;
    return len(along(d, u, -dot(d, u))) < x.r * scale * 1e-2 && (x.hi - x.lo) * scale > deep && (x.hi - x.lo) >= x.r;
  });
  if (!on) return false;
  // 바닥과 여는 자리 사이의 가운데에서 열두 쪽으로 벽까지의 거리
  const x = unit(cross(u, Math.abs(u[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0]));
  const y = cross(u, x);
  const o = along(p.a, u, deep / 2);
  const far = Array.from({ length: 72 }, (_, i) => cast(o, along(x.map((v) => v * Math.cos((i * Math.PI) / 36)), y, Math.sin((i * Math.PI) / 36))));
  return [6, 4].some((n) => far.every((v, i) => Math.abs(v - far[(i + 72 / n) % 72]!) < 0.02 * v)) && Math.max(...far) > 1.05 * Math.min(...far);
}

/** 모형에서 꼭 같은 자리로 볼 차이(둘러싼 상자의 대각선의 몫) */
const nearOf = (parts: readonly CutPart[]): number => 1e-6 * (Math.hypot(...AXES.map((w) => reachAlong(parts, w)).map(([p, q]) => q - p)) || 1);
/** 축이 평면에 놓였다고 볼 차이(nearOf의 배). 평면을 고를 때와 그 평면에 보이는 것을 고를 때가 같아야 한다: 좁게 보면 한 평면에 묶어 둔 것이 그림에서 말없이 빠진다(626차) */
const ON = 4;
/** 자를 수 있는 평면 하나와, 거기 놓인 것들 */
interface Plane {
  n: V3;
  offset: number;
  on: Inner[];
}
const sizeAlong = (x: Inner, w: readonly number[]): number => {
  const d = x.b.map((v, k) => v - x.a[k]!) as V3;
  const u = dot(unit(d), w);
  const flat = x.half ? Math.abs(w[0]!) * x.half[0] + Math.abs(w[1]!) * x.half[1] + Math.abs(w[2]!) * x.half[2] : x.r * Math.sqrt(Math.max(0, 1 - u * u));
  return Math.abs(dot(d, w)) / 2 + flat;
};
/** 방향 w에서 차지한 구간 */
const spanOf = (x: Inner, w: readonly number[]): [number, number] => {
  const c = (dot(x.a, w) + dot(x.b, w)) / 2;
  const h = sizeAlong(x, w);
  return [c - h, c + h];
};
/** 앞 · 오른쪽 · 위에서 보는 방향(차례가 같은 값일 때의 앞선 것) */
const LOOKS: readonly V3[] = [[0, -1, 0], [1, 0, 0], [0, 0, 1]];

/** 단면을 고른다. 단면은 앞 · 오른쪽 · 위에서 본다 */
export function chooseCuts({ list, rest }: ReturnType<typeof findInner>, parts: readonly CutPart[], shafts: readonly { u: V3; part: number }[]): AutoCut[] {
  const looks = LOOKS;
  const all = [...list, ...rest];
  const sizes = AXES.map((w) => reachAlong(parts, w));
  const size = Math.hypot(...sizes.map(([p, q]) => q - p)) || 1;
  const near = nearOf(parts);
  /** 그것의 축을 품는 평면의 방향들. 어느 그림의 방향과도 맞지 않으면 축을 품고 위에서 선으로 보이는 평면 */
  const ways = (x: Inner): V3[] => {
    const u = unit(x.b.map((v, k) => v - x.a[k]!));
    const own = looks.filter((n) => Math.abs(dot(n, u)) < PARALLEL);
    if (own.length) {
      // 속이 찬 축에 판 것은 축에 직각으로
      const shaft = x.half && !x.shut ? shafts.find((s) => s.part === x.part) : undefined;
      const across = shaft ? own.filter((n) => Math.abs(dot(n, shaft.u)) > PARALLEL) : [];
      return (across.length ? across : own) as V3[];
    }
    const n = unit(cross(u, [0, 0, 1]));
    return [n[1] > 1e-9 || (Math.abs(n[1]) <= 1e-9 && n[0] < 0) ? (n.map((v) => 0 - v) as V3) : n];
  };
  // ── 평면마다 모은다: 구멍은 축이 꼭 놓인 평면, 주머니는 바닥을 지나는 평면이면 된다 ──
  const planes: Plane[] = [];
  const table = new Map<string, Plane[]>();
  const loose: { x: Inner; n: V3 }[] = [];
  for (const x of list)
    for (const n of ways(x)) {
      if (x.half) loose.push({ x, n });
      const offset = (dot(x.a, n) + dot(x.b, n)) / 2;
      const key = (k: number): string => `${n.map((v) => Math.round(v * 1e5)).join()} ${Math.floor(offset / (near * 8)) + k}`;
      let had = [0, -1, 1].flatMap((k) => table.get(key(k)) ?? []).find((p) => Math.abs(p.offset - offset) <= near * ON);
      if (!had) {
        planes.push((had = { n, offset, on: [] }));
        table.set(key(0), [...(table.get(key(0)) ?? []), had]);
      }
      had.on.push(x);
    }
  for (const { x, n } of loose) {
    const h = 0.8 * Math.max(0, sizeAlong(x, n));
    const c = (dot(x.a, n) + dot(x.b, n)) / 2;
    for (const p of planes) if (dot(p.n, n) > 1 - 1e-9 && Math.abs(p.offset - c) < h && !p.on.includes(x)) p.on.push(x);
  }
  const left = new Set(list.map((x) => x.kind));
  const cuts: AutoCut[] = [];
  while (left.size && cuts.length < MOST) {
    let best: { cut: Omit<AutoCut, 'name'>; score: number[] } | null = null;
    // 방향마다 새 규격이 가장 많은 평면에서 시작해 꺾어 본다
    const byWay = new Map<string, { p: Plane; fresh: number }[]>();
    for (const p of planes) {
      const fresh = new Set(p.on.filter((x) => left.has(x.kind)).map((x) => x.kind)).size;
      if (!fresh) continue;
      const key = p.n.map((v) => Math.round(v * 1e5)).join();
      byWay.set(key, [...(byWay.get(key) ?? []), { p, fresh }]);
    }
    for (const group of byWay.values()) {
      const [{ p }] = group.sort((a, b) => b.fresh - a.fresh || Math.abs(a.p.offset - middle(sizes, a.p.n)) - Math.abs(b.p.offset - middle(sizes, b.p.n))) as [{ p: Plane; fresh: number }];
      const others = group.slice(1).flatMap((g) => g.p.on.filter((x) => left.has(x.kind)));
      const frame = sectionFrame(p.n);
      for (const k of [0, 1] as const) {
        const got = bendAlong(p, others, left, k, k ? frame.Y : frame.X, parts, all, near);
        const wide = reachAlong(parts, frame.X);
        const look = looks.findIndex((n) => dot(n, p.n) > 1 - 1e-9);
        // 새 규격이 많은 것, 덜 꺾은 것, 넓은 것, 앞의 방향
        const score = [got.shows.length, -(got.bend?.turns.length ?? 0), look < 0 ? -1 : 0, wide[1] - wide[0], -look];
        // 너비가 거의 같으면(둥근 몸의 깎인 면) 앞의 방향
        if (!best || score.reduce((r, v, i) => r || (Math.abs(v - best!.score[i]!) > (i === 3 ? size * 0.02 : 0) ? v - best!.score[i]! : 0), 0) > 0) best = { cut: got, score };
      }
    }
    if (!best) break;
    for (const x of best.cut.shows) left.delete(x.kind);
    cuts.push({ name: cutName(cuts.length), ...best.cut });
  }
  return cuts;
}
const middle = (sizes: readonly (readonly [number, number])[], n: readonly number[]): number => sizes.reduce((m, [p, q], k) => m + ((p + q) / 2) * n[k]!, 0);

/** 평면 p에서 시작해, 나란한 다른 줄에 있는 새 규격을 way 쪽으로 꺾어 담는다. 구간이 겹치지 않는 것만, 규격마다 하나씩 */
function bendAlong(p: Plane, others: readonly Inner[], left: ReadonlySet<number>, k: 0 | 1, way: V3, parts: readonly CutPart[], all: readonly Inner[], near: number): Omit<AutoCut, 'name'> {
  const [lo, hi] = reachAlong(parts, way);
  const room = Math.max((hi - lo) * ROOM, near);
  type Seat = { x: Inner; from: number; to: number; offset: number };
  const seatOf = (x: Inner, own: boolean): Seat => {
    const [from, to] = spanOf(x, way);
    return { x, from, to, offset: own ? p.offset : (dot(x.a, p.n) + dot(x.b, p.n)) / 2 };
  };
  const groups = (list: readonly Inner[], own: boolean): Map<number, Seat[]> => list.reduce((m, x) => (left.has(x.kind) ? m.set(x.kind, [...(m.get(x.kind) ?? []), seatOf(x, own)]) : m), new Map<number, Seat[]>());
  const mine = groups(p.on, true);
  const more = groups(others.filter((x) => !mine.has(x.kind)), false);
  const clear = (a: Seat, b: Seat): boolean => Math.abs(a.offset - b.offset) <= near || a.from - b.to > 2 * room || b.from - a.to > 2 * room;
  let chosen = [...mine.values()].map((l) => l[0]!);
  const turnsIn = (l: readonly Seat[]): number => [...l].sort((a, b) => a.from + a.to - b.from - b.to).reduce((n, s, i, m) => n + Number(i > 0 && Math.abs(s.offset - m[i - 1]!.offset) > near), 0);
  for (const seats of [...more.values()].sort((a, b) => Math.min(...a.map((s) => Math.abs(s.offset - p.offset))) - Math.min(...b.map((s) => Math.abs(s.offset - p.offset))))) {
    for (const s of seats) {
      // 부딪히는 규격은 같은 규격의 다른 것으로 바꿔 본다
      const next: Seat[] = [];
      const ok = chosen.every((c) => {
        const swap = [c, ...(mine.get(c.x.kind) ?? []), ...(more.get(c.x.kind) ?? [])].find((d) => clear(d, s) && chosen.every((o) => o === c || clear(d, o)));
        if (swap) next.push(swap);
        return !!swap;
      });
      if (!ok || turnsIn([...next, s]) > TURNS) continue;
      chosen = [...next, s];
      break;
    }
  }
  chosen.sort((a, b) => a.from + a.to - b.from - b.to);
  const turns: { at: number; offset: number }[] = [];
  let end = -Infinity;
  chosen.forEach((s, i) => {
    const was = chosen[i - 1];
    if (was && Math.abs(was.offset - s.offset) > near) turns.push({ at: turnAt(end, s.from, was.offset, s.offset, p.n, way, all), offset: s.offset });
    end = Math.max(end, s.to);
  });
  return { normal: p.n, offset: chosen[0]?.offset ?? p.offset, ...(turns.length ? { bend: { k, turns } } : {}), shows: chosen.map((s) => s.x) };
}
/** 구간 [lo, hi]에서 꺾을 자리: 꺾는 벽이 다른 것을 덜 지나는 데, 같으면 가운데 */
function turnAt(lo: number, hi: number, from: number, to: number, n: V3, way: V3, all: readonly Inner[]): number {
  const [p, q] = [Math.min(from, to), Math.max(from, to)];
  const spans = all.map((x) => [spanOf(x, way), spanOf(x, n)] as const).filter(([a, b]) => a[1] > lo && a[0] < hi && b[1] > p && b[0] < q);
  const cost = (v: number): number => spans.filter(([a]) => a[0] < v && a[1] > v).length;
  return [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8, 0.1, 0.9].map((t) => lo + (hi - lo) * t).reduce((m, v) => (cost(v) < cost(m) ? v : m));
}
/** 속이 찬 긴 축들(몸체마다 많아야 하나): 바깥 원기둥이 지름의 두 배보다 긴 것 */
export function shaftsOf(parts: readonly CutPart[], axlesOf: (part: CutPart) => readonly Axle[]): { u: V3; part: number }[] {
  return parts.flatMap((part, i) => {
    const { turn } = bodyOf(part, i);
    const long = axlesOf(part).filter((x) => x.a && x.whole && x.hi - x.lo > SHAFT * 2 * x.r).sort((a, b) => b.r - a.r)[0];
    return long ? [{ u: unit(turn(long.a!)), part: i }] : [];
  });
}
/** 정해진 단면에서 보이는 것들(규격마다 하나): 축이 그 평면에 놓이고, 꺾었으면 그 평면이 맡은 구간 안에 온전히 드는 것 */
export function showsOn(list: readonly Inner[], { normal, offset, bend }: Pick<AutoCut, 'normal' | 'offset' | 'bend'>, parts: readonly CutPart[]): Inner[] {
  const near = nearOf(parts);
  const l = len(normal);
  const n = normal.map((v) => v / l);
  const frame = sectionFrame(normal);
  const way = bend?.k ? frame.Y : frame.X;
  const told = new Set<number>();
  return list.filter((x) => {
    if (told.has(x.kind) || Math.abs(dot(unit(x.b.map((v, k) => v - x.a[k]!)), n)) > PARALLEL) return false;
    const [from, to] = spanOf(x, way);
    let [at, end] = [offset, Infinity];
    for (const t of bend?.turns ?? []) {
      if (t.at <= from + near) at = t.offset;
      else {
        end = t.at;
        break;
      }
    }
    const c = (dot(x.a, n) + dot(x.b, n)) / 2;
    if (to > end + near || Math.abs(at / l - c) > (x.half ? 0.8 * sizeAlong(x, n) : near * ON)) return false;
    told.add(x.kind);
    return true;
  });
}
