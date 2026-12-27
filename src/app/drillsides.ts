/**
 * 여러 쪽에 구멍이 있는 부품을 쪽마다 하나의 드릴 프로그램으로(609차 — 순수, DOM 없음): 어느 쪽을 위로 놓을지와 그 차례, 구멍마다 어느 프로그램이 뚫는지를 정한다. 프로그램을 짓고 도로 읽는 것은 drill.ts · drillread.ts 그대로다.
 *
 * - 관통 구멍은 한 번만 뚫는다. 두 끝에 넓은 자리나 접시 자리가 있으면 저쪽에서는 그 자리만 판다(wide)
 * - 놓는 횟수가 가장 적게: 꼭 있어야 하는 쪽(막힌 구멍 · 넓은 자리)에 관통 구멍을 붙이고, 남은 것만 쪽을 더한다. 더할 쪽이 열둘을 넘으면 많이 덮는 것부터 고른다
 * - 위로 놓을 수 있는 쪽은 그 반대쪽에 앉을 평평한 면이 있거나(같은 쪽을 보는 면의 넓이가 두른 네모의 20%, 또는 가장 낮은 면이 두 방향으로 절반 넘게 걸침), 둥근 부품을 V 블록에 눕힌 쪽이다.
 *   그 밖의 구멍은 어느 면으로 놓아도 곧게 내려가지 못하는 기운 구멍이라, 놓이는 면에서 기운 각과 함께 남긴다. 20%와 절반은 앱이 정한 값이다(모따기 하나로 서는 쪽을 놓이는 쪽으로 치지 않으려고)
 * - 일의 양: 쪽의 수 × 프로그램 하나의 일(planDrill) 두세 번
 */
import { cross, dot, type Frame, toFrame, type V3 } from './drillbody';
import { type Care, type DrillPart, type DrillPlan, type DrillUse, type HoleUse, type Origin, planDrill, sideOf, type Skip, type Tool, type ToolUse, turnsOf, waysOf, workOf } from './drill';

export type Rest = 'flat' | 'round';
/** 한 번 놓고 뚫는 것 */
export interface Setup {
  up: V3;
  /** 놓이는 바닥: 평평한 면인지 둥근 면인지 */
  rest: Rest;
  /** 구멍 번호 → 이쪽에서 하는 일: 다 하거나 넓은 자리만 */
  holes: Map<number, 'all' | 'wide'>;
}
/** 어느 프로그램에도 넣지 못한 구멍과 까닭: 기울었으면 놓이는 면에서 기운 각(도), 아니면 쪽마다의 까닭 */
export interface Left {
  hole: number;
  lean?: number;
  sides: { up: V3; skip: Skip }[];
}
export interface SidePlan {
  setups: Setup[];
  left: Left[];
  /** 어느 쪽에서도 팔 수 없는 안쪽 홈이 남는 구멍 */
  grooved: Set<number>;
  /** 함께 쓰는 접시 자리 공구의 반지름(각마다) */
  sinks: Map<number, number>;
}

const FACE = 1 - 1e-6;
/** 삼각형마다의 법선(넓이의 두 배 길이) */
function normalsOf(tri: Float64Array): Float64Array {
  const out = new Float64Array(tri.length / 3);
  for (let i = 0; i < tri.length; i += 9) {
    const [ax, ay, az] = [tri[i + 3]! - tri[i]!, tri[i + 4]! - tri[i + 1]!, tri[i + 5]! - tri[i + 2]!];
    const [bx, by, bz] = [tri[i + 6]! - tri[i]!, tri[i + 7]! - tri[i + 1]!, tri[i + 8]! - tri[i + 2]!];
    out[i / 3] = ay * bz - az * by;
    out[i / 3 + 1] = az * bx - ax * bz;
    out[i / 3 + 2] = ax * by - ay * bx;
  }
  return out;
}
/** up을 위로 놓으면 바닥이 어떻게 놓이는지. 놓이지 않으면 null */
export function restOf(part: DrillPart, up: V3, normals = normalsOf(part.tri)): Rest | null {
  const { tri, face, wall } = part;
  const x = turnsOf(part.rim, up)[0]!;
  const f: Frame = { o: [0, 0, 0], x, y: cross(up, x), up };
  const box = (): { lo: V3; hi: V3; add: (p: readonly number[]) => void } => {
    const b = { lo: [Infinity, Infinity, Infinity] as V3, hi: [-Infinity, -Infinity, -Infinity] as V3 };
    return { ...b, add: (p) => p.forEach((v, k) => void ((b.lo[k] = Math.min(b.lo[k]!, v)), (b.hi[k] = Math.max(b.hi[k]!, v)))) };
  };
  const all = box();
  let low = 0;
  for (let i = 0; i < tri.length; i += 3) {
    const p = toFrame(f, [tri[i]!, tri[i + 1]!, tri[i + 2]!]);
    if (p[2] < all.lo[2]) low = i;
    all.add(p);
  }
  const [w, h] = [all.hi[0] - all.lo[0], all.hi[1] - all.lo[1]];
  const near = 1e-4 * Math.max(w, h, all.hi[2] - all.lo[2]) + 1e-3;
  const foot = box();
  let area = 0;
  for (let t = 0; t < face.length; t++) {
    const n = [normals[t * 3]!, normals[t * 3 + 1]!, normals[t * 3 + 2]!];
    const l = Math.hypot(n[0]!, n[1]!, n[2]!);
    if (!(l > 0) || dot(n, up) > -FACE * l) continue;
    area += l / 2;
    const p = [0, 3, 6].map((k) => toFrame(f, [tri[t * 9 + k]!, tri[t * 9 + k + 1]!, tri[t * 9 + k + 2]!]));
    if (p.every((q) => q[2] < all.lo[2] + near)) p.forEach(foot.add);
  }
  if (area >= 0.2 * w * h || (foot.hi[0] - foot.lo[0] >= 0.5 * w && foot.hi[1] - foot.lo[1] >= 0.5 * h)) return 'flat';
  // 가장 낮은 점이 든 바깥 원기둥: 축이 눕고, 굵기가 옆으로 본 너비의 절반을 넘으면 V 블록에 앉는다
  const own = face[Math.floor(low / 9)]!;
  if (!(wall[own]! > 0)) return null;
  let [axis, best]: [V3 | null, number] = [null, 0];
  let first: V3 | null = null;
  for (let t = 0; t < face.length; t++) {
    if (face[t] !== own) continue;
    const n: V3 = [normals[t * 3]!, normals[t * 3 + 1]!, normals[t * 3 + 2]!];
    const l = Math.hypot(...n);
    if (!(l > 0)) continue;
    const u = n.map((v) => v / l) as V3;
    first ??= u;
    const c = cross(first, u);
    if (Math.hypot(...c) > best) [axis, best] = [c, Math.hypot(...c)];
  }
  if (!axis || best < 1e-3) return null;
  const a = axis.map((v) => v / best) as V3;
  if (Math.abs(dot(a, up)) > 1e-3) return null;
  const side = cross(a, up);
  let [p, q] = [Infinity, -Infinity];
  for (let i = 0; i < tri.length; i += 3) {
    const v = dot(side, [tri[i]!, tri[i + 1]!, tri[i + 2]!]);
    if (v < p) p = v;
    if (v > q) q = v;
  }
  return 2 * wall[own]! >= 0.5 * (q - p) ? 'round' : null;
}
/** 기운 구멍의 축이 놓을 수 있는 가장 가까운 쪽에서 얼마나 기울었는지(도). 놓을 수 있는 쪽이 없으면 undefined */
function leanOf(part: DrillPart, out: readonly V3[], normals: Float64Array): number | undefined {
  const { wall, face } = part;
  // 평평한 면들의 방향
  const seen: V3[] = [];
  let last = -1;
  for (let t = 0; t < face.length; t++) {
    if (face[t] === last || wall[face[t]!]) continue;
    const n: V3 = [normals[t * 3]!, normals[t * 3 + 1]!, normals[t * 3 + 2]!];
    const l = Math.hypot(...n);
    if (!(l > 0)) continue;
    last = face[t]!;
    const u = n.map((v) => 0 - v / l) as V3;
    if (!seen.some((v) => dot(v, u) > FACE)) seen.push(u);
  }
  const by = seen.map((v) => ({ v, off: Math.min(...out.map((o) => Math.acos(Math.min(1, Math.max(-1, dot(o, v))))) ) })).sort((p, q) => p.off - q.off);
  const got = by.find((q) => restOf(part, q.v, normals));
  return got && (got.off * 180) / Math.PI;
}

type Base = Omit<DrillUse, 'up' | 'x' | 'origin'>;
type Of = (t: Tool) => Pick<ToolUse, 'tip' | 'lead'>;
const OFF: HoleUse = { on: false, tap: null, deep: null };
/** 이 놓기에서 구멍마다 고른 것 */
export const useIn = (s: Setup, pick: (hole: number) => HoleUse) => (i: number): HoleUse => {
  const how = s.holes.get(i);
  return !how ? OFF : how === 'wide' ? { on: true, tap: null, deep: null, wide: true } : pick(i);
};

/** 어느 쪽을 위로 놓고 어느 구멍을 뚫을지 */
export function planSides(part: DrillPart, base: Base, pick: (hole: number) => HoleUse, tool: Of): SidePlan {
  const { holes } = part;
  const on = holes.flatMap((_, i) => (pick(i).on ? [i] : []));
  const normals = normalsOf(part.tri);
  const ways = waysOf(on.map((i) => holes[i]!)).map(({ up }) => ({ up, rest: restOf(part, up, normals), x: turnsOf(part.rim, up)[0]! }));
  const run = (up: V3, x: V3, of: (i: number) => HoleUse): DrillPlan => planDrill(part, { ...base, up, x, origin: 'file' as Origin }, of, tool);
  /** 쪽마다: 다 할 수 있는 구멍과 살필 것의 무게, 뺀 까닭, 넓은 자리가 있는 구멍과 그것만 팔 수 있는지 */
  const seen = ways.map((w) => {
    const can = new Map<number, number>();
    const no = new Map<number, Skip>();
    const brim = new Set<number>();
    if (!w.rest) return { can, no, brim };
    const mine = on.filter((i) => sideOf(holes[i]!, w.up));
    const p = run(w.up, w.x, (i) => pick(i));
    const wide = mine.filter((i) => {
      const k = workOf(holes[i]!, sideOf(holes[i]!, w.up) as 1 | -1);
      return holes[i]!.through && k.bores.length + k.sinks.length > 0;
    });
    const again = wide.filter((i) => p.skips.has(i));
    const q = again.length ? run(w.up, w.x, (i) => (again.includes(i) ? { on: true, tap: null, deep: null, wide: true } : OFF)) : null;
    for (const i of wide) if (!p.skips.has(i) || !q!.skips.has(i)) brim.add(i);
    const heavy: Partial<Record<Care['why'], number>> = { tilt: 4, overlap: 2, raised: 1, above: 1 };
    for (const i of mine) {
      const s = p.skips.get(i);
      if (s) no.set(i, s);
      else can.set(i, (p.cares.get(i) ?? []).reduce((m, c) => m + (heavy[c.why] ?? 0), 0));
    }
    return { can, no, brim };
  });
  const left: Left[] = [];
  const todo = on.filter((i) => {
    if (seen.some((s) => s.can.has(i))) return true;
    const mine = ways.flatMap((w, k) => (sideOf(holes[i]!, w.up) ? [k] : []));
    const flat = mine.filter((k) => ways[k]!.rest);
    left.push(flat.length ? { hole: i, sides: flat.map((k) => ({ up: ways[k]!.up, skip: seen[k]!.no.get(i)! })) } : { hole: i, sides: [], lean: leanOf(part, mine.map((k) => ways[k]!.up), normals) });
    return false;
  });
  // ── 꼭 있어야 하는 쪽: 한 쪽에서만 되는 구멍과 넓은 자리 ──
  const need = new Set<number>();
  for (const i of todo) {
    const can = seen.flatMap((s, k) => (s.can.has(i) ? [k] : []));
    if (can.length === 1) need.add(can[0]!);
    seen.forEach((s, k) => s.brim.has(i) && need.add(k));
  }
  const covered = (set: ReadonlySet<number>, i: number): boolean => seen.some((s, k) => set.has(k) && s.can.has(i));
  let rest = todo.filter((i) => !covered(need, i));
  const free = ways.flatMap((_, k) => (!need.has(k) && rest.some((i) => seen[k]!.can.has(i)) ? [k] : []));
  if (rest.length && free.length <= 12) {
    // 적은 수부터 모두 대어 본다: 많아야 2^12
    const masks = rest.map((i) => free.reduce((m, k, b) => (seen[k]!.can.has(i) ? m | (1 << b) : m), 0));
    const bits = (m: number): number => free.reduce((n, _, b) => n + ((m >> b) & 1), 0);
    let best = (1 << free.length) - 1;
    for (let m = 1; m < 1 << free.length; m++) if (bits(m) < bits(best) && masks.every((v) => v & m)) best = m;
    free.forEach((k, b) => (best >> b) & 1 && need.add(k));
  } else
    while (rest.length) {
      const gain = (k: number): number => rest.filter((i) => seen[k]!.can.has(i)).length;
      need.add(free.reduce((m, k) => (gain(k) > gain(m) ? k : m)));
      rest = rest.filter((i) => !covered(need, i));
    }
  // ── 차례: 이 쪽에서만 되는 구멍이 많은 쪽부터(waysOf의 차례로 가른다). 관통 구멍은 앞선 쪽에서 뚫는다 ──
  let order = [...need].sort((a, b) => a - b);
  const only = (k: number): number => todo.filter((i) => seen[k]!.can.has(i) && order.every((q) => q === k || !seen[q]!.can.has(i))).length;
  const much = new Map(order.map((k) => [k, only(k)]));
  order.sort((a, b) => much.get(b)! - much.get(a)! || a - b);
  const home = new Map<number, number>();
  const settle = (): void => {
    for (const i of todo) {
      const can = order.filter((k) => seen[k]!.can.has(i));
      const own = can.filter((k) => seen[k]!.brim.has(i));
      home.set(i, (own.length ? own : can).reduce((m, k) => (seen[k]!.can.get(i)! < seen[m]!.can.get(i)! ? k : m)));
    }
  };
  settle();
  const make = (): Setup[] =>
    order.map((k) => {
      const list = new Map<number, 'all' | 'wide'>();
      for (const i of todo) if (home.get(i) === k) list.set(i, 'all');
        else if (seen[k]!.brim.has(i)) list.set(i, 'wide');
      return { up: ways[k]!.up, rest: ways[k]!.rest!, holes: list };
    });
  const plans = (l: readonly Setup[]): DrillPlan[] => l.map((s, n) => run(s.up, ways[order[n]!]!.x, useIn(s, pick)));
  // ── 다른 구멍의 밑에 있는 구멍: 위의 구멍을 같은 프로그램에서 먼저 뚫거나, 그것을 뚫는 쪽을 먼저 놓는다 ──
  let setups = make();
  const before = new Set<string>();
  plans(setups).forEach((p, n) => {
    const k = order[n]!;
    for (const list of p.cares.values())
      for (const c of list) {
        if (c.why !== 'above') continue;
        for (const tag of c.tags!) {
          const i = holes.findIndex((h) => h.tag === tag);
          if (!home.has(i)) continue;
          if (seen[k]!.can.has(i) && !seen[home.get(i)!]!.brim.has(i)) home.set(i, k);
          else before.add(`${home.get(i)} ${k}`);
        }
      }
  });
  // 넓은 자리만 파는 쪽은 드릴이 지나간 뒤에
  for (const i of todo) seen.forEach((s, k) => need.has(k) && k !== home.get(i) && s.brim.has(i) && before.add(`${home.get(i)} ${k}`));
  const next: number[] = [];
  while (next.length < order.length) {
    const open = order.filter((k) => !next.includes(k));
    // 서로 먼저여야 하면 있던 차례로
    next.push(open.find((k) => open.every((q) => q === k || !before.has(`${q} ${k}`))) ?? open[0]!);
  }
  order = next;
  setups = make().filter((s) => s.holes.size);
  // ── 어느 쪽에서도 팔 수 없는 안쪽 홈 ──
  const grooved = new Set(todo.filter((i) => {
    const mine = setups.filter((s) => s.holes.has(i)).map((s) => new Set(workOf(holes[i]!, sideOf(holes[i]!, s.up) as 1 | -1).rest));
    return [...mine[0]!].some((c) => mine.every((s) => s.has(c)));
  }));
  // ── 같은 각의 접시 자리는 한 공구로: 모든 쪽에서 가장 넓은 것 ──
  const sinks = new Map<number, number>();
  for (const s of setups) for (const i of s.holes.keys()) for (const c of workOf(holes[i]!, sideOf(holes[i]!, s.up) as 1 | -1).sinks) sinks.set(c.angle, Math.max(sinks.get(c.angle) ?? 0, c.r));
  return { setups, left, grooved, sinks };
}

/** 앞 놓기에서 이 놓기로 어떻게 돌리는지: 기계의 X · Y · Z축 가운데 하나의 둘레로 도는 각(오른손, −180 초과 180 이하). 한 축으로 되지 않으면 null */
export function turnFrom(a: Pick<Frame, 'x' | 'y' | 'up'>, b: Pick<Frame, 'x' | 'y' | 'up'>): { axis: 'X' | 'Y' | 'Z'; deg: number } | null {
  // 부품이 도는 것: 앞의 기계 좌표 → 지금의 기계 좌표
  const R = [b.x, b.y, b.up].map((r) => [a.x, a.y, a.up].map((c) => dot(r, c)));
  for (const [k, axis] of ['X', 'Y', 'Z'].entries()) {
    if (R[k]![k]! < FACE) continue;
    const [p, q] = [(k + 1) % 3, (k + 2) % 3];
    const deg = (Math.atan2(R[q]![p]!, R[p]![p]!) * 180) / Math.PI;
    return { axis: axis as 'X' | 'Y' | 'Z', deg: deg <= -180 + 1e-6 ? 180 : deg };
  }
  return null;
}
/** 이 놓기의 X축 넷 가운데 앞 놓기에서 X축이나 Y축 하나로만 돌리면 되는 것(X축 먼저). 없으면 첫째 */
export function easyTurn(rim: Float64Array, up: V3, was: Pick<Frame, 'x' | 'y' | 'up'> | null): V3 {
  const all = turnsOf(rim, up);
  if (!was) return all[0]!;
  const by = (axis: string): V3 | undefined => all.find((x) => turnFrom(was, { x, y: cross(up, x), up })?.axis === axis);
  return by('X') ?? by('Y') ?? all[0]!;
}
