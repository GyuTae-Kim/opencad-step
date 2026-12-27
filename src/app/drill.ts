/**
 * 구멍에서 드릴 프로그램 짓기(608차 — 순수, DOM 없음): 바디 하나의 구멍들을 한쪽에서 뚫는 Fanuc 꼴의 글로. 구멍 찾기(holes.ts)가 읽은 벽의 토막에서 구멍마다 센터 → 드릴 → 넓은 자리 → 접시 자리 → 탭의 일을 내고,
 * 공구마다 모아 G81 · G83 · G82 · G84로 적는다. 다 지은 글은 drillread.ts가 도로 읽어 모형과 견준다: 다르면 저장하지 않는다.
 *
 * - 길이는 mm(글은 파일의 단위), 좌표는 부품이 장면에 놓인 자리의 것이다. 거울에 비친 자리도 그 모양 그대로다. 기계의 좌표틀은 늘 오른손이라, 뒤집어 놓고 뚫는 쪽도 거울에 비치지 않는다
 * - 회전수와 이송은 짐작하지 않는다: 비면 짓지 않고 무엇이 없는지 말한다. 탭의 이송은 회전수 × 피치다
 * - 구멍 말고 다른 데(포켓 · 면)는 이미 깎은 것으로 본다. 다른 구멍의 속을 지나 내려가야 하는 구멍은 그 구멍이 아직 막혀 있을 수 있으므로 그 위에서부터 이송으로 내려간다
 * - 뚫을 수 없는 것은 까닭과 함께 뺀다: 공구가 내려갈 데가 막힘, 드릴 끝이 맞은편 살에 닿음, 나사의 밑구멍이 맞지 않음
 */
import { cross, dot, type Frame, type Solid, solidIn, toFrame, type V3 } from './drillbody';
import type { Hole, HoleCut } from './holes';

/** 가공할 바디: 삼각형(점 셋씩, mm)과 삼각형마다의 면 번호, 구멍들. rim은 곧은 모서리의 토막들(xyzxyz) */
export interface DrillPart {
  tri: Float64Array;
  face: Uint32Array;
  /** 면 번호 → 원기둥의 반지름이나 원뿔이면 −1, 그 밖은 0 */
  wall: Float64Array;
  rim: Float64Array;
  /** 모든 모서리의 토막들(그림) */
  lines: Float64Array;
  holes: DrillHole[];
}
/** 좌표와 치수를 mm로 옮긴 구멍. tag는 제품 탭 구멍 표의 번호(A1) */
export interface DrillHole extends Hole {
  tag: string;
  cuts: HoleCut[];
}

/** 나사: 호칭 · 바깥지름 · 피치(mm) */
export interface Thread {
  label: string;
  d: number;
  p: number;
}
/** 암나사 밑구멍의 범위: 가장 작은 골지름과, 6H의 공차(IT6 골지름)를 더한 것 */
export function coreOf({ d, p }: Pick<Thread, 'd' | 'p'>): [number, number] {
  const least = d - 1.082532 * p;
  return [least, least + (p < 1 ? 433 * p - 190 * p ** 1.22 : 230 * p ** 0.7) / 1000];
}

export type Zero = 'top' | 'low' | 'file';
/** 원점의 자리: 두른 네모의 귀와 가운데, 파일의 원점, 구멍의 번호(hole:A1) */
export type Origin = 'bl' | 'br' | 'tl' | 'tr' | 'mid' | 'file' | `hole:${string}`;
/** 구멍의 규격마다 고르는 것 */
export interface HoleUse {
  on: boolean;
  tap: Thread | null;
  /** 나사가 온전한 깊이(막힌 구멍 — 관통이면 쓰지 않는다) */
  deep: number | null;
  /** 관통 구멍의 이쪽 넓은 자리와 접시 자리만(609차): 드릴과 탭은 저쪽에서 한다 */
  wide?: true;
}
export interface DrillUse {
  up: V3;
  x: V3;
  origin: Origin;
  zero: Zero;
  /** 가장 높은 데 위의 안전 높이, 구멍 위의 접근 높이, 관통한 뒤 더 나가는 길이 */
  safe: number;
  near: number;
  over: number;
  /** 바닥이 평평한 막힌 구멍: full 온지름이 깊이까지, point 드릴의 끝점이 깊이까지 */
  flat: 'full' | 'point';
  /** 센터를 뚫는지와 그 깊이 */
  centre: boolean;
  spot: number;
  offset: string;
  number: number;
  mist: boolean;
  rigid: boolean;
  /** 파일이 인치인지 */
  inch: boolean;
}
export type ToolKind = 'centre' | 'drill' | 'bore' | 'sink' | 'tap';
export interface Tool {
  /** 같은 공구인지: 종류와 치수 */
  key: string;
  kind: ToolKind;
  /** 지름(센터는 0, 접시 자리는 가장 넓은 자리의 지름) */
  d: number;
  /** 모형이 정한 끝 각(접시 자리, 바닥이 원뿔인 단) */
  angle?: number;
  thread?: Thread;
  /** 접시 자리: 이보다 굵은 공구는 위의 구멍이나 벽에 걸린다 */
  exact?: true;
}
/** 공구마다 넣는 값. 없는 것은 null */
export interface ToolUse {
  no: number | null;
  /** 회전수와 이송(파일의 단위로 분마다) */
  s: number | null;
  f: number | null;
  /** 쪼아 뚫는 깊이(mm). 없으면 한 번에 */
  peck: number | null;
  /** 바닥에서 머무는 시간(초) */
  wait: number | null;
  /** 끝 각(센터 · 드릴) */
  tip: number;
  /** 탭 끝의 온전하지 않은 산의 수 */
  lead: number;
}
/** 일 하나: 공구가 (x, y)에서 r까지 급속으로, z까지 이송으로 */
export interface Op {
  hole: number;
  tool: string;
  x: number;
  y: number;
  r: number;
  z: number;
  /** 구멍의 여는 쪽 높이 */
  mouth: number;
}
/** 구멍을 넣지 않는 까닭: 값은 has(있는 것)와 need(있어야 하는 것), mm */
export interface Skip {
  why: 'covered' | 'back' | 'far' | 'small' | 'wide' | 'deep' | 'tapless';
  has?: number;
  need?: number;
}
/** 넣기는 하지만 살필 것 */
export interface Care {
  why: 'thin' | 'tilt' | 'overlap' | 'meets' | 'rough' | 'flat' | 'tip' | 'raised' | 'nominal' | 'undercut' | 'key' | 'round' | 'above';
  v?: number;
  w?: number;
  /** 먼저 뚫어 두어야 하는 위의 구멍들 */
  tags?: string[];
}
export interface DrillPlan {
  frame: Frame;
  solid: Solid;
  tools: Tool[];
  ops: Op[];
  /** 구멍 번호 → 뺀 까닭 · 살필 것 */
  skips: Map<number, Skip>;
  cares: Map<number, Care[]>;
  /** 부품의 밑으로 가장 깊이 나가는 길이 */
  below: number;
}

const SIDE = 1e-4;
const HALF = Math.PI / 360;
const slopeOf = (angle: number): number => 1 / Math.tan(angle * HALF);
/** 지름 d인 드릴의 끝점이 온지름보다 앞선 길이 */
export const tipOf = (d: number, angle: number): number => (d / 2) * slopeOf(angle);
const unit = (v: readonly number[]): V3 => {
  const l = Math.hypot(v[0]!, v[1]!, v[2]!) || 1;
  return [v[0]! / l, v[1]! / l, v[2]! / l];
};
const same = (a: readonly number[], b: readonly number[]): boolean => dot(a, b) > 0 && Math.hypot(...cross(a, b)) < SIDE;
const back = (v: V3): V3 => [0 - v[0], 0 - v[1], 0 - v[2]];
/** 이 쪽에서 뚫을 수 있는 구멍인지: 1 앞 여는 쪽, −1 뒤 여는 쪽(관통), 0 아님 */
export const sideOf = (x: Hole, up: V3): 1 | -1 | 0 => (same(x.out, up) ? 1 : x.through && same(back(x.out), up) ? -1 : 0);

/** 뚫을 수 있는 방향들과 그 쪽에서 여는 구멍의 수: 이 쪽에서만 뚫을 수 있는 것이 많은 쪽부터 */
export function waysOf(holes: readonly Hole[]): { up: V3; n: number; only: number }[] {
  const out: { up: V3; n: number; only: number }[] = [];
  for (const x of holes)
    (x.through ? [unit(x.out), back(unit(x.out))] : [unit(x.out)]).forEach((v, k) => {
      const had = out.find((q) => same(q.up, v)) ?? (out.push({ up: v.map((c) => (Math.abs(c) < 1e-9 ? 0 : Math.abs(c) > 1 - 1e-12 ? Math.sign(c) : c)) as V3, n: 0, only: 0 }), out[out.length - 1]!);
      had.n++;
      // 단이 있는 관통 구멍은 넓은 쪽이 앞이다
      if (!x.through || (!k && x.steps.some((s) => s.kind === 'bore' || s.kind === 'sink'))) had.only++;
    });
  // 수가 같으면 위(+Z) · 앞(−Y) · 오른쪽(+X)
  const rank = (v: V3): number => v[2] * 4 - v[1] * 2 + v[0];
  return out.sort((a, b) => b.n - a.n || b.only - a.only || rank(b.up) - rank(a.up));
}
/** 그 쪽에서 볼 때 고를 X축 넷: 부품의 가장 긴 곧은 모서리를 따라(돌려 놓은 부품에서도 두른 네모가 변에 맞게), 위아래로 볼 때는 +X에, 옆에서 볼 때는 Y가 +Z에 가까운 것부터 */
export function turnsOf(rim: Float64Array, up: V3): V3[] {
  const by: { v: V3; l: number }[] = [];
  for (let i = 0; i < rim.length; i += 6) {
    const d = [rim[i + 3]! - rim[i]!, rim[i + 4]! - rim[i + 1]!, rim[i + 5]! - rim[i + 2]!];
    const l = Math.hypot(d[0]!, d[1]!, d[2]!);
    if (!(l > 0) || Math.abs(dot(d, up)) > SIDE * l) continue;
    const v = unit(d);
    const had = by.find((q) => same(q.v, v) || same(back(q.v), v) || Math.abs(dot(q.v, v)) < SIDE);
    if (had) had.l += l;
    else by.push({ v, l });
  }
  const top = by.reduce<{ v: V3; l: number } | null>((m, q) => (!m || q.l > m.l * (1 + 1e-9) ? q : m), null);
  // 곧은 모서리가 없으면(둥근 판) 장면의 축을 그 면에 내린다
  const axis: V3 = Math.abs(up[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  const flat = (v: V3): V3 => unit([0, 1, 2].map((k) => v[k]! - up[k]! * dot(v, up)));
  const x = flat(top ? top.v : axis);
  const clean = (v: V3): V3 => unit(v.map((c) => (Math.abs(c) < 1e-9 ? 0 : c)));
  const four = [x, cross(up, x), back(x), back(cross(up, x))].map(clean);
  const good = (v: V3): number => (Math.abs(up[2]) > 0.7 ? v[0] : cross(up, v)[2]);
  const first = four.reduce((m, v, i) => (good(v) > good(four[m]!) + 1e-9 ? i : m), 0);
  return [0, 1, 2, 3].map((i) => four[(first + i) % 4]!);
}

/** 원점과 축 */
export function frameOf(part: DrillPart, use: Pick<DrillUse, 'up' | 'x' | 'origin' | 'zero'>): Frame {
  const { up, x, origin, zero } = use;
  const f: Frame = { o: [0, 0, 0], x, y: cross(up, x), up };
  const [lo, hi]: [V3, V3] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  for (let i = 0; i < part.tri.length; i += 3) {
    const p = toFrame(f, [part.tri[i]!, part.tri[i + 1]!, part.tri[i + 2]!]);
    for (const k of [0, 1, 2] as const) {
      if (p[k] < lo[k]) lo[k] = p[k];
      if (p[k] > hi[k]) hi[k] = p[k];
    }
  }
  let [a, b] = [0, 0];
  if (origin === 'mid') [a, b] = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2];
  else if (origin.startsWith('hole:')) {
    const own = part.holes.find((h) => h.tag === origin.slice(5) && sideOf(h, up));
    if (own) [a, b] = toFrame(f, own.mouths[0]!.at);
  } else if (origin !== 'file') [a, b] = [origin.endsWith('l') ? lo[0] : hi[0], origin.startsWith('b') ? lo[1] : hi[1]];
  const c = zero === 'top' ? hi[2] : zero === 'low' ? lo[2] : 0;
  return { ...f, o: [0, 1, 2].map((k) => f.x[k]! * a + f.y[k]! * b + f.up[k]! * c) as V3 };
}

/** 이 쪽에서 내려가며 만나는 벽의 토막들과 여는 쪽(번호) */
function facing(h: DrillHole, side: 1 | -1): { cuts: HoleCut[]; mouth: number; long: number } {
  if (side > 0) return { cuts: h.cuts, mouth: 0, long: 0 };
  const [p, q] = [h.mouths[0]!.at, h.mouths[1]!.at];
  const long = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  const flip = ([a, b]: [number, number]): [number, number] => [long - b, long - a];
  return { cuts: [...h.cuts].reverse().map((c): HoleCut => ({ kind: c.kind, near: flip(c.far), far: flip(c.near), r: [c.r[1], c.r[0]] })), mouth: 1, long };
}
export interface Work {
  /** 가장 가는 벽의 반지름과 그것이 온전해야 하는 깊이(관통이면 뒤 여는 쪽의 가장 깊은 데) */
  r: number;
  full: number;
  /** 넓은 자리: 반지름과 깊이, 바닥이 원뿔이면 그 각 */
  bores: { r: number; deep: number; cone?: number }[];
  /** 접시 자리: 넓은 쪽의 반지름과 그 깊이, 각 */
  sinks: { r: number; at: number; angle: number }[];
  /** 이쪽에서 팔 수 없어 남는 것 */
  left: ('undercut' | 'round')[];
  /** 이쪽에서 팔 수 없는 원기둥과 원뿔(cuts의 번호 — 앞 여는 쪽부터) */
  rest: number[];
  /** 여는 쪽 테두리가 기운 만큼(가운데에서 높은 데까지) */
  tilt: number;
}
/** 구멍 하나를 이 쪽에서 볼 때의 일 */
export function workOf(h: DrillHole, side: 1 | -1): Work {
  const { cuts } = facing(h, side);
  const tol = (r: number): number => Math.max(1e-4, r * 1e-4);
  const walls = cuts.flatMap((c, i) => (c.kind === 'cylinder' ? [i] : []));
  const r = Math.min(...walls.map((i) => cuts[i]!.r[0]));
  const thin = walls.filter((i) => cuts[i]!.r[0] <= r + tol(r));
  const [first, last] = [thin[0]!, thin[thin.length - 1]!];
  const w: Work = { r, full: 0, bores: [], sinks: [], left: [], rest: [], tilt: cuts.length ? Math.max(0, -cuts[0]!.near[0]) : 0 };
  let room = Infinity;
  const miss = (i: number): void => {
    w.left.push('undercut');
    w.rest.push(side > 0 ? i : cuts.length - 1 - i);
  };
  cuts.forEach((c, i) => {
    const [a, b] = c.r;
    if (c.kind === 'cylinder') {
      if (i < first) {
        if (a > room + tol(a)) miss(i);
        else {
          const had = w.bores.find((q) => Math.abs(q.r - a) <= tol(a));
          if (had) had.deep = Math.max(had.deep, c.far[1]);
          else w.bores.push({ r: a, deep: c.far[1] });
          room = Math.min(room, a);
        }
      } else if (a > r + tol(r)) miss(i);
      return;
    }
    const high = c.far[1] - c.near[0];
    if (c.kind === 'cone' && i < first && a > b && a <= room + tol(a)) {
      const angle = Number(((2 * Math.atan((a - b) / ((c.far[0] + c.far[1] - c.near[0] - c.near[1]) / 2))) / (2 * HALF)).toFixed(2));
      const over = w.bores.find((q) => Math.abs(q.r - a) <= tol(a));
      if (over && cuts[i - 1]?.kind === 'cylinder') over.cone = angle;
      else w.sinks.push({ r: a, at: (c.near[0] + c.near[1]) / 2, angle });
    } else if (c.kind === 'cone') {
      // 여는 쪽에서 안으로 벌어지거나, 가장 가는 벽 너머의 모따기
      if (i < first || i > last) miss(i);
    } else if (high > 1e-3 && Math.abs(a - b) > 1e-4) w.left.push('round');
  });
  // 가장 가는 벽 너머가 넓어도(안쪽 홈, 저쪽의 단) 드릴은 끝까지 간다
  w.full = cuts.filter((c) => c.kind !== 'other' || h.through).reduce((m, c) => Math.max(m, c.far[1]), 0);
  w.left = [...new Set(w.left)];
  return w;
}

const CLEAR = 0.5;
/** 드릴 끝 밑에 남아야 하는 살과, 넉넉하지 않다고 말할 두께 */
const [SKIN, THIN] = [0.3, 1];
/** 셋째 자리까지. 인치의 흔한 치수(3/16″ = 4.7625)가 반올림의 경계라, 끝자리가 흔들려도 한 공구가 둘로 갈리지 않게 살짝 올려 자른다 */
const round3 = (v: number): number => Math.round(v * 1000 + 0.01) / 1000;
export const drillKey = (d: number, angle?: number): string => `drill ${round3(d)}${angle === undefined ? '' : ` ${angle}`}`;
const ORDER: readonly ToolKind[] = ['centre', 'drill', 'bore', 'sink', 'tap'];

/** 고른 구멍들에서 일과 공구를 낸다. useOf는 구멍의 번호 → 고른 것, tool은 공구의 값(각과 탭의 끝을 읽는다). sinks는 다른 쪽의 프로그램과 함께 쓰는 접시 자리 공구의 반지름(각마다) */
export function planDrill(part: DrillPart, use: DrillUse, useOf: (hole: number) => HoleUse, tool: (t: Tool) => Pick<ToolUse, 'tip' | 'lead'>, sinks?: ReadonlyMap<number, number>): DrillPlan {
  const frame = frameOf(part, use);
  const solid = solidIn(part.tri, part.face, frame);
  const plan: DrillPlan = { frame, solid, tools: [], ops: [], skips: new Map(), cares: new Map(), below: 0 };
  const seat = part.holes.map((h) => {
    const side = sideOf(h, use.up);
    if (!side) return null;
    const work = workOf(h, side);
    const at = toFrame(frame, h.mouths[side > 0 ? 0 : 1]!.at);
    return { side, work, at, high: at[2] + work.tilt, wide: Math.max(work.r, ...work.bores.map((b) => b.r), ...work.sinks.map((s) => s.r)) };
  });
  /** 구멍 번호 → 그 위에 있어 지나 내려가야 하는 구멍들 */
  const above = new Map<number, number[]>();
  /** 접시 자리의 일들: 각이 같으면 한 공구로 파므로, 가장 넓은 것을 안 뒤에 정한다. reach는 반지름이 그만한 공구의 접근 높이(내려가지 못하면 null) */
  const flares: { op: Omit<Op, 'tool' | 'r'>; r: number; angle: number; reach: (r: number) => number | null }[] = [];
  part.holes.forEach((h, i) => {
    const s = seat[i];
    const pick = useOf(i);
    if (!s || !pick.on) return;
    const { work, at, high } = s;
    const own = new Set(h.faces);
    const care: Care[] = [];
    const ops: Op[] = [];
    const tools: Tool[] = [];
    const skip = (x: Skip): void => {
      plan.skips.set(i, x);
    };
    /** 이 구멍의 위나 밑에서 같은 쪽으로 난 다른 구멍들의 벽까지: 축에서 가장 가까운 벽의 거리와 여는 쪽의 높이 */
    const rings = seat.flatMap((q, k) => {
      if (!q || k === i) return [];
      const e = Math.hypot(q.at[0] - at[0], q.at[1] - at[1]);
      return e < q.wide ? [{ k, thin: q.work.r - e, mouth: q.wide - e, high: q.at[2] + q.work.tilt }] : [];
    });
    // ── 접근 높이: 곁의 살과, 이 구멍의 위에 있는 다른 구멍의 여는 쪽보다 위 ──
    const down = (r: number): number => {
      let z = high + use.near;
      const wall = solid.over(at[0], at[1], r + CLEAR, high + 1e-3, own, true);
      if (wall > -Infinity) z = Math.max(z, wall + use.near);
      seat.forEach((q, k) => {
        if (q && k !== i && q.high > high + 1e-3 && Math.hypot(q.at[0] - at[0], q.at[1] - at[1]) < q.wide + r) z = Math.max(z, q.high + use.near);
      });
      return z;
    };
    const add = (t: Tool, z: number, r: number): void => {
      if (!tools.some((q) => q.key === t.key)) tools.push(t);
      ops.push({ hole: i, tool: t.key, x: at[0], y: at[1], r: down(r), z, mouth: at[2] });
    };

    // ── 나사 ──
    const tap = pick.wide ? null : pick.tap;
    const nominal = !!tap && Math.abs(2 * work.r - tap.d) <= 0.02 * tap.d;
    const d = round3(tap && nominal ? tap.d - tap.p : 2 * work.r);
    if (tap && !nominal) {
      const [least, most] = coreOf(tap);
      if (d < least - 0.02) return skip({ why: 'small', has: d, need: least });
      if (d > most + 0.02) return skip({ why: 'wide', has: d, need: most });
    }
    if (nominal) care.push({ why: 'nominal', v: d });
    // 위의 구멍이 공구보다 조금만 좁아도 그 벽을 깎는다
    const shut = (r: number): boolean => solid.over(at[0], at[1], r, high + 1e-3, own) > -Infinity || rings.some((q) => q.high > high + 1e-3 && q.thin < r - 0.005);
    if (shut(Math.max(d / 2, s.wide, tap ? tap.d / 2 : 0))) return skip({ why: 'covered' });

    // ── 드릴 ──
    if (!pick.wide) {
      const drill: Tool = { key: drillKey(d), kind: 'drill', d };
      const { tip } = tool(drill);
      const point = tipOf(d, tip);
      const flat = !h.through && h.bottom !== 'cone';
      const deep = h.through ? work.full + point + use.over : flat && use.flat === 'point' ? work.full : work.full + point;
      const z = at[2] - deep;
      // 밑의 구멍이 드릴보다 조금 좁으면 그 테두리까지의 거리도
      const under = rings.reduce((m, q) => (q.high < high - 1e-3 && q.mouth < d / 2 ? Math.min(m, z + slopeOf(tip) * Math.max(0, q.mouth) - q.high) : m), solid.under(at[0], at[1], d / 2, z, slopeOf(tip), high, own));
      if (under < SKIN) return skip({ why: h.through ? 'far' : 'back', has: under });
      if (under < THIN) care.push({ why: 'thin', v: under });
      // 다른 구멍의 밑에 있는 것은 위의 구멍이 드릴을 잡아 준다. 위가 아직 막혀 있으면 짧은 센터 드릴로는 뚫고 내려가지 못한다
      const over = rings.filter((q) => q.high > high + 1e-3);
      if (over.length) above.set(i, over.map((q) => q.k));
      if (use.centre && !over.length) {
        const spot: Tool = { key: 'centre', kind: 'centre', d: 0 };
        // 센터의 자리가 구멍보다 넓게 남지 않게
        add(spot, at[2] - Math.min(use.spot, 0.9 * tipOf(d, tool(spot).tip)), d / 2);
      }
      add(drill, z, d / 2);
      if (h.through) plan.below = Math.max(plan.below, solid.lo[2] - z);
      if (flat) care.push({ why: 'flat' });
      if (h.bottom === 'cone' && Math.abs(h.angle! - tip) > 2) care.push({ why: 'tip', v: h.angle!, w: tip });
    }

    // ── 넓은 자리와 접시 자리 ──
    for (const b of work.bores) {
      const t: Tool = b.cone === undefined ? { key: `bore ${round3(2 * b.r)}`, kind: 'bore', d: round3(2 * b.r) } : { key: drillKey(2 * b.r, b.cone), kind: 'drill', d: round3(2 * b.r), angle: b.cone };
      add(t, at[2] - b.deep - (b.cone === undefined ? 0 : tipOf(2 * b.r, b.cone)), b.r);
    }

    // ── 탭 ──
    if (tap) {
      const t: Tool = { key: `tap ${tap.label}`, kind: 'tap', d: tap.d, thread: tap };
      const lead = tool(t).lead * tap.p;
      if (h.through) {
        const end = at[2] - work.full - lead;
        // 구멍 속에서는 구멍의 굵기로, 나간 뒤에는 탭의 굵기로(나사는 벽보다 굵다)
        const room = Math.min(solid.under(at[0], at[1], work.r, end, 0, high, own), solid.under(at[0], at[1], tap.d / 2, end, 0, at[2] - work.full - 0.01, own));
        if (room < SKIN) return skip({ why: 'far', has: room });
        plan.below = Math.max(plan.below, solid.lo[2] - end);
        add(t, end, tap.d / 2);
      } else if (pick.deep === null) return skip({ why: 'tapless' });
      else {
        const round = h.bottom !== 'cone' && use.flat === 'point' ? work.full - tipOf(d, tool({ key: drillKey(d), kind: 'drill', d }).tip) : work.full;
        if (pick.deep + lead > round + 1e-6) return skip({ why: 'deep', has: round, need: pick.deep + lead });
        add(t, at[2] - pick.deep - lead, tap.d / 2);
      }
    }

    for (const k of work.sinks) {
      // 넓은 자리의 바닥에 있으면 그 벽보다 굵은 공구는 들어가지 못한다
      const room = work.bores.reduce((m, b) => (b.deep <= k.at + 1e-3 ? Math.min(m, b.r) : m), Infinity);
      flares.push({ op: { hole: i, x: at[0], y: at[1], z: at[2] - k.at - tipOf(2 * k.r, k.angle), mouth: at[2] }, r: k.r, angle: k.angle, reach: (r) => (r > room + 0.005 || shut(r) ? null : down(r)) });
    }

    // ── 살필 것 ──
    if (work.tilt > 1e-3) care.push({ why: 'tilt', v: work.tilt * 2 });
    if (h.overlaps) care.push({ why: 'overlap' });
    if (h.meets) care.push({ why: 'meets' });
    if (h.approx) care.push({ why: 'rough' });
    const plain = high + use.near;
    const raised = ops.reduce((m, o) => Math.max(m, o.r), plain);
    if (raised > plain + 1e-3) care.push({ why: 'raised', v: raised - plain });
    for (const why of work.left) care.push({ why });
    if (h.steps.some((q) => q.kind === 'key')) care.push({ why: 'key' });
    plan.cares.set(i, care);
    plan.ops.push(...ops);
    for (const t of tools) {
      if (!plan.tools.some((q) => q.key === t.key)) plan.tools.push(t);
    }
  });
  for (const [i, list] of above) {
    const tags = list.filter((k) => !plan.ops.some((o) => o.hole === k)).map((k) => part.holes[k]!.tag);
    if (tags.length && plan.cares.has(i)) plan.cares.get(i)!.push({ why: 'above', tags });
  }
  // 넓은 공구가 위의 구멍이나 곁의 벽에 걸리는 자리에는 제 크기의 공구를 따로 둔다
  for (const angle of new Set(flares.map((q) => q.angle))) {
    const own = flares.filter((q) => q.angle === angle);
    const most = own.reduce((m, q) => Math.max(m, q.r), sinks?.get(angle) ?? 0);
    for (const q of own) {
      const all = q.reach(most);
      const d = round3(2 * (all === null ? q.r : most));
      const key = all === null ? `sink ${angle} ${d}` : `sink ${angle}`;
      if (!plan.tools.some((t) => t.key === key)) plan.tools.push({ key, kind: 'sink', d, angle, ...(all === null ? { exact: true as const } : {}) });
      plan.ops.push({ ...q.op, tool: key, r: all ?? q.reach(q.r)! });
    }
  }
  plan.tools.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || a.d - b.d || (a.angle ?? 0) - (b.angle ?? 0) || (a.key < b.key ? -1 : 1));
  const rank = new Map(plan.tools.map((t, i) => [t.key, i]));
  // 공구마다: 원점에서 가까운 것부터 이어 간다. 한 축에 놓인 것은 위의 것부터
  const out: Op[] = [];
  for (const t of plan.tools) {
    const left = plan.ops.filter((o) => o.tool === t.key);
    let [x, y] = [0, 0];
    while (left.length) {
      let best = 0;
      left.forEach((o, i) => {
        const b = left[best]!;
        const [p, q] = [Math.hypot(o.x - x, o.y - y), Math.hypot(b.x - x, b.y - y)];
        if (p < q - 1e-6 || (p < q + 1e-6 && o.mouth > b.mouth)) best = i;
      });
      // 같은 축에서 더 높은 것이 남아 있으면 그것부터
      const o = left[best]!;
      const top = left.reduce((m, q, i) => (Math.hypot(q.x - o.x, q.y - o.y) < 1e-3 && q.mouth > left[m]!.mouth + 1e-6 ? i : m), best);
      const [got] = left.splice(top, 1);
      out.push(got!);
      [x, y] = [got!.x, got!.y];
    }
  }
  plan.ops = out.sort((a, b) => rank.get(a.tool)! - rank.get(b.tool)!);
  return plan;
}

/** 공구마다 없는 값. 비면 지을 수 있다 */
export type Lack = 'no' | 's' | 'f' | 'wait' | 'twice';
export function lacksOf(tools: readonly Tool[], of: (t: Tool) => ToolUse): { tool: Tool; lacks: Lack[] }[] {
  const nos = new Map<number, number>();
  for (const t of tools) {
    const { no } = of(t);
    if (no !== null) nos.set(no, (nos.get(no) ?? 0) + 1);
  }
  return tools.flatMap((t) => {
    const x = of(t);
    const lacks: Lack[] = [
      ...(x.no === null ? ['no' as const] : nos.get(x.no)! > 1 ? ['twice' as const] : []),
      ...(x.s === null ? ['s' as const] : []),
      ...(x.f === null && t.kind !== 'tap' ? ['f' as const] : []),
      ...(x.wait === null && (t.kind === 'bore' || t.kind === 'sink') ? ['wait' as const] : []),
    ];
    return lacks.length ? [{ tool: t, lacks }] : [];
  });
}

/** 구멍 번호의 차례: A1, A2, A10, B1 … AA1 */
export const byTag = (a: string, b: string): number => {
  const [p, q] = [a.replace(/\d/g, ''), b.replace(/\d/g, '')];
  return p.length - q.length || (p < q ? -1 : p > q ? 1 : Number(a.slice(p.length)) - Number(b.slice(q.length)));
};
/** 주석에 쓸 수 있는 글자만(Fanuc: 영문 대문자 · 숫자와 몇 가지 부호). 괄호는 주석을 끝내므로 뺀다 */
export const plain = (s: string): string => s.toUpperCase().replace(/[^A-Z0-9 .,+\-/:=]/g, ' ').replace(/ +/g, ' ').trim();
/** 공구의 영어 이름(글의 주석) */
export function toolWords(t: Tool, x: Pick<ToolUse, 'tip'>, inch: boolean): string {
  const d = numberIn(t.d, inch).replace(/\.$/, '');
  if (t.kind === 'centre') return `SPOT DRILL ${x.tip} DEG`;
  if (t.kind === 'drill') return `DRILL D${d} TIP ${t.angle ?? x.tip} DEG`;
  if (t.kind === 'bore') return `COUNTERBORE D${d}`;
  if (t.kind === 'sink') return `COUNTERSINK ${t.angle} DEG, D${d}${t.exact ? ' ONLY, LARGER HITS THE PART' : ' OR LARGER'}`;
  return `TAP ${plain(t.thread!.label.replace(/×/g, 'X').replace(/[″"]/g, ''))}`;
}
/** 좌표의 글: 늘 소수점이 있다(소수점이 없는 X10은 기계에 따라 0.01 mm다) */
export function numberIn(mm: number, inch: boolean): string {
  const s = (inch ? mm / 25.4 : mm).toFixed(inch ? 4 : 3).replace(/0+$/, '');
  return s === '-0.' ? '0.' : s;
}
const feedText = (v: number): string => v.toFixed(3).replace(/0+$/, '');

/** 글을 짓는다. lacksOf가 빈 때만 부른다 */
export function writeDrill(part: DrillPart, use: DrillUse, plan: DrillPlan, of: (t: Tool) => ToolUse, words: { part: string; from: string; x: string; origin: string; setup?: string }): string {
  const { inch } = use;
  const n = (v: number): string => numberIn(v, inch);
  const { solid, ops, tools } = plan;
  const safe = n(solid.hi[2] + use.safe);
  const [skipped, other] = [[...plan.skips.keys()], part.holes.flatMap((h, i) => (plan.skips.has(i) || ops.some((o) => o.hole === i) ? [] : [h.tag]))];
  /** 긴 목록은 한 줄 60자 안으로 나눈다 */
  const list = (head: string, tags: readonly string[]): string[] => {
    const out: string[] = [];
    let line = head;
    for (const t of [...tags].sort(byTag)) {
      if (line.length + t.length > 58) {
        out.push(`(${line})`);
        line = ' ';
      }
      line += ` ${t}`;
    }
    return tags.length ? [...out, `(${line})`] : [];
  };
  const lines: string[] = [
    '%',
    `O${String(use.number).padStart(4, '0')} (${plain(words.part) || 'PART'})`,
    '(MADE BY OPENCAD STEP FROM THE MODEL)',
    `(UNITS ${inch ? 'INCH' : 'MM'})`,
    ...(words.setup ? [`(${plain(words.setup)})`] : []),
    `(TOOL SIDE ${plain(words.from)}, X AXIS ${plain(words.x)} OF THE MODEL)`,
    `(ORIGIN ${plain(words.origin)})`,
    '(CLAMPS AND HOLDERS ARE NOT CHECKED)',
    ...tools.map((t) => `(T${of(t).no} ${toolWords(t, of(t), inch)})`),
    ...list('NOT DRILLED:', skipped.map((i) => part.holes[i]!.tag)),
    ...list('NOT IN THIS PROGRAM:', other),
    `${inch ? 'G20' : 'G21'} G17 G40 G49 G80 G90 G94`,
    'G91 G28 Z0.',
    'G90',
  ];
  for (const t of tools) {
    const x = of(t);
    const own = ops.filter((o) => o.tool === t.key);
    const first = own[0]!;
    lines.push(`(${toolWords(t, x, inch)})`, `T${x.no} M6`, `${use.offset} G90 G0 X${n(first.x)} Y${n(first.y)} S${x.s} M3`, `G43 H${x.no} Z${safe}${use.mist ? ' M8' : ''}`);
    const wait = Math.round((x.wait ?? 0) * 1000);
    const cycle = t.kind === 'tap' ? 'G84' : (t.kind === 'bore' || t.kind === 'sink') && wait > 0 ? 'G82' : t.kind === 'drill' && x.peck !== null ? 'G83' : 'G81';
    const feed = t.kind === 'tap' ? (x.s! * t.thread!.p) / (inch ? 25.4 : 1) : x.f!;
    if (t.kind === 'tap' && use.rigid) lines.push(`M29 S${x.s}`);
    let [z, r] = ['', ''];
    own.forEach((o, i) => {
      const [zz, rr] = [n(o.z), n(o.r)];
      const tail = ` (${part.holes[o.hole]!.tag})`;
      if (!i) lines.push(`G98 ${cycle} X${n(o.x)} Y${n(o.y)} Z${zz} R${rr}${cycle === 'G83' ? ` Q${n(x.peck!)}` : ''}${cycle === 'G82' ? ` P${wait}` : ''} F${feedText(feed)}${tail}`);
      else lines.push(`X${n(o.x)} Y${n(o.y)}${zz === z ? '' : ` Z${zz}`}${rr === r ? '' : ` R${rr}`}${tail}`);
      [z, r] = [zz, rr];
    });
    lines.push('G80', ...(use.mist ? ['M9'] : []), 'G91 G28 Z0. M5', 'G90');
  }
  lines.push('G49', 'M30', '%');
  return `${lines.join('\r\n')}\r\n`;
}
