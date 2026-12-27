/**
 * 접는 판을 펀치에 넣고 빼는 길(610차 — 순수, DOM 없음. foldorder.ts가 접기마다 부른다). 접기 전의 판은 펀치 밑에 들어가야 하고 접은 판은 나와야 한다. 날개가 펀치를 감싸면 옆으로 밀어야 하고, 옆도 막혔으면 만들 수 없다.
 *
 * - up: 펀치가 올라가면 그대로 떨어진다(판에서 보면 펀치가 곧게 위로). sway: 앞뒤로 움직이며 빠진다. side: 굽힘선을 따라 slide만큼 밀면 그때부터 빠진다. shut: 어느 쪽도 아님
 * - 앞뒤로 움직이는 길은 판이 놓인 자리에서 닿지 않고 갈 수 있는 데를 모두 채워 본다(원판으로 — 빈 데에서는 크게, 좁은 데에서는 STEP씩). 판을 기울이지는 않는다
 * - 옆으로는 접은 자리와, 앞뒤로 움직여 가장 넉넉한 자리에서 곧게 밀어 본다. 펀치는 놓은 길이(굽힘선)만큼이고 램은 끝없이 길다. 다이는 밑에만 있으니 들면 떨어진다
 * 일의 양: 대개 (판의 조각 × 공구 토막)이고, 감싼 것만 갇힌 넓이 ÷ STEP²를 더 본다
 */
import { type Body, gapOf, type Hull, hullOf, least, most, shade } from './foldhull';
import type { P2 } from './outline';

export interface Exit {
  way: 'up' | 'sway' | 'side' | 'shut';
  /** 옆으로 미는 거리(mm)와 쪽(굽힘선의 X가 커지는 쪽이면 1) */
  slide: number;
  to: 1 | -1;
  /** 옆으로 밀기 앞서 판을 앞뒤 · 위아래로 옮겨 둔 만큼(펀치에서 본 자리) */
  at: P2;
  /** 곧게 위로 떨어지지 못하게 막는 조각. 없으면 −1 */
  part: number;
}
interface Pair {
  h: Hull;
  tool: Hull;
  /** 이보다 가까워지면 닿는 것이다. 처음부터 더 가까운 것(맞닿은 두 다리)은 그만큼 */
  room: number;
  part: number;
}
/** 움직일 수 없는 곳: 변마다의 바깥 법선과 거리, 그리고 두른 상자 */
interface Wall {
  n: Float64Array;
  y: P2;
  z: number;
  room: number;
}
const TOUCH = 0.05;
const STEP = 0.5;
const FALL = 9000;
const RING = Array.from({ length: 16 }, (_, i): P2 => [Math.cos((i * Math.PI) / 8), Math.sin((i * Math.PI) / 8)]);

const move = (h: Hull, y: number, z: number): Hull => h.map((v, i) => v + (i % 2 ? z : y));
/** 판이 곧게 밑으로 떨어질 때 쓸고 지나는 그림이 공구와 닿지 않는지 */
function falls({ h, tool, room }: Pair): boolean {
  let [y0, y1, top, t0, t1, low] = [Infinity, -Infinity, -Infinity, Infinity, -Infinity, Infinity];
  for (let i = 0; i < h.length; i += 2) [y0, y1, top] = [Math.min(y0, h[i]!), Math.max(y1, h[i]!), Math.max(top, h[i + 1]!)];
  for (let i = 0; i < tool.length; i += 2) [t0, t1, low] = [Math.min(t0, tool[i]!), Math.max(t1, tool[i]!), Math.min(low, tool[i + 1]!)];
  if (y0 >= t1 + room || y1 <= t0 - room || top <= low - Math.max(0, room)) return true;
  const all = [...h, ...move(h, 0, -FALL)];
  return gapOf(hullOf(all.flatMap((v, i): P2[] => (i % 2 ? [] : [[v, all[i + 1]!]]))), tool) >= room - 1e-9;
}
const wallOf = ({ h, tool, room }: Pair): Wall => {
  const pts: P2[] = [];
  for (let i = 0; i < tool.length; i += 2) for (let k = 0; k < h.length; k += 2) pts.push([tool[i]! - h[k]!, tool[i + 1]! - h[k + 1]!]);
  const m = hullOf(pts);
  const n = new Float64Array((m.length / 2) * 3);
  // hullOf는 시계 반대쪽으로 돈다
  for (let i = 0; i < m.length; i += 2) {
    const j = (i + 2) % m.length;
    const [x, y] = [m[j + 1]! - m[i + 1]!, m[i]! - m[j]!];
    const l = Math.hypot(x, y) || 1;
    n.set([x / l, y / l, (m[i]! * x + m[i + 1]! * y) / l], (i / 2) * 3);
  }
  const ys = pts.map((p) => p[0]);
  return { n, y: [least(ys) - room, most(ys) + room], z: least(pts.map((p) => p[1])) - room, room };
};
/** 옮긴 만큼 (y, z)에서 남은 틈 */
function free(walls: readonly Wall[], y: number, z: number): number {
  let out = Infinity;
  for (const { n, room } of walls) {
    let d = -Infinity;
    for (let i = 0; i < n.length; i += 3) d = Math.max(d, n[i]! * y + n[i + 1]! * z - n[i + 2]!);
    if (d - room < out) out = d - room;
  }
  return out;
}
/** 갈 수 있는 데를 채워 나가 곧게 떨어지는 자리가 있는지와, 가장 넉넉한 자리 */
function sway(pairs: readonly Pair[]): { out: boolean; best: P2 } {
  const walls = pairs.map(wallOf);
  const seen = new Set<number>();
  const cell = (v: number): number => Math.round(v / STEP);
  const key = (y: number, z: number): number => cell(y) * 65536 + cell(z);
  /** 남은 틈이 큰 것부터 */
  const open: [c: number, y: number, z: number][] = [[Math.max(0, free(walls, 0, 0)), 0, 0]];
  let [wide, best]: [number, P2] = [-1, [0, 0]];
  while (open.length) {
    const [c, y, z] = open.pop()!;
    if (c > wide) [wide, best] = [c, [y, z]];
    if (walls.every((w) => y <= w.y[0] || y >= w.y[1] || z <= w.z)) return { out: true, best };
    const r = 0.6 * c;
    const n = Math.floor(r / STEP);
    for (let i = -n; i <= n; i++) for (let k = -n; k <= n; k++) if ((i * i + k * k) * STEP * STEP <= r * r) seen.add((cell(y) + i) * 65536 + cell(z) + k);
    const far = Math.max(STEP, 0.9 * c);
    for (const [a, b] of RING) {
      const [u, v] = [y + a * far, z + b * far];
      const id = key(u, v);
      if (seen.has(id)) continue;
      const g = free(walls, u, v);
      if (g < 0) continue;
      seen.add(id);
      let [lo, hi] = [0, open.length];
      while (lo < hi) {
        const m = (lo + hi) >> 1;
        if (open[m]![0] < g) lo = m + 1;
        else hi = m;
      }
      open.splice(lo, 0, [g, u, v]);
    }
  }
  return { out: false, best };
}

/** list는 굽힘에 맞춰 본 판의 조각들, put은 그것을 펀치의 끝에서 본 자리로. tool은 펀치를 놓은 두 끝(X), clear는 공구와 두어야 하는 틈 */
export function exitOf(list: readonly Body[], put: (h: Hull, side: number) => Hull, punch: readonly Hull[], ram: Hull, tool: P2, t: number, clear: number): Exit {
  const roomOf = (q: Body, gap: number): number => Math.min(q.level ? 0 : clear, gap) - TOUCH;
  /** 펀치가 판의 lo ~ hi에 놓였을 때 맞닿을 수 있는 짝들 */
  const pairs = (lo: number, hi: number): Pair[] => list.flatMap((q) => {
    const [mid, all] = [shade(q, lo, hi, t), shade(q, -Infinity, Infinity, t)];
    const on = (s: Hull | null, tools: readonly Hull[]): Pair[] => {
      if (!s) return [];
      const h = put(s, q.side);
      return tools.map((x) => ({ h, tool: x, room: roomOf(q, gapOf(h, x)), part: q.part }));
    };
    return [...on(mid, punch), ...on(all, [ram])];
  });
  const start = pairs(...tool);
  const held = start.filter((x) => !falls(x));
  if (!held.length) return { way: 'up', slide: 0, to: 1, at: [0, 0], part: -1 };
  const part = held[0]!.part;
  const loose = sway(start);
  if (loose.out) return { way: 'sway', slide: 0, to: 1, at: [0, 0], part };

  // ── 옆으로 ──
  const wraps = new Set(held.map((x) => x.part));
  let best: Exit = { way: 'shut', slide: Infinity, to: 1, at: [0, 0], part };
  // 접은 자리에서 되면 거기서. 안 될 때만 띄워서 밀어 본다
  for (const at of loose.best.some((v) => Math.abs(v) > STEP) ? [[0, 0] as P2, loose.best] : [[0, 0] as P2])
    for (const to of [1, -1] as const) {
      if (best.way === 'side' && best.at !== at) break;
      const [lo, hi] = tool;
      /** 펀치의 끝 너머에서 처음 닿는 데까지 밀 수 있는 거리 */
      const hit = (q: Body, a: number, b: number): number | null => {
        const s = shade(q, a, b, t);
        if (!s) return null;
        const [here, moved] = [put(s, q.side), move(put(s, q.side), ...at)];
        if (!punch.some((x) => gapOf(moved, x) < roomOf(q, q.x[0] < hi && q.x[1] > lo ? gapOf(here, x) : Infinity) - 1e-9)) return null;
        if (b - a <= 0.5) return to > 0 ? lo - b : a - hi;
        const m = (a + b) / 2;
        return to > 0 ? hit(q, m, b) ?? hit(q, a, m) : hit(q, a, m) ?? hit(q, m, b);
      };
      const reach = least(list.map((q) => (to > 0 ? hit(q, q.x[0], Math.min(q.x[1], lo)) : hit(q, Math.max(q.x[0], hi), q.x[1])) ?? Infinity));
      const gone = to > 0 ? hi - least(list.map((q) => q.x[0])) : most(list.map((q) => q.x[1])) - lo;
      const passes = (d: number): boolean => {
        const now = pairs(lo - to * d, hi - to * d).map((x) => ({ ...x, h: move(x.h, ...at) }));
        return now.every(falls) || sway(now).out;
      };
      const stops = [...list.flatMap((q) => (wraps.has(q.part) ? [to > 0 ? hi - q.x[0] : q.x[1] - lo] : [])), gone].filter((d) => d > 0 && d <= reach + 1e-6 && d < best.slide).sort((a, b) => a - b);
      let was = 0;
      for (const d of stops) {
        if (d - was < STEP && d !== stops[stops.length - 1]) continue;
        if (!passes(d)) {
          was = d;
          continue;
        }
        let end = d;
        for (let i = 0; i < 12 && end - was > STEP; i++) {
          const m = (was + end) / 2;
          if (passes(m)) end = m;
          else was = m;
        }
        best = { way: 'side', slide: end, to, at, part };
        break;
      }
    }
  return best;
}
