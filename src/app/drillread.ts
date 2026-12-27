/**
 * 지은 드릴 프로그램을 도로 읽어 모형과 견주기(608차 — 순수, DOM 없음). 짓는 쪽(drill.ts)의 표를 보지 않는다: 글의 낱말만으로 공구 · 자리 · 깊이 · 급속을 알아내고, 구멍의 벽은 바디의 삼각형에서 바로 읽는다.
 *
 * - 읽기: 이 앱이 쓰는 낱말만 안다. 모르는 낱말, 소수점이 없는 좌표, 공구 길이 보정이 없는 움직임, 켜지 않은 주축은 모두 틀린 것이다. 고정 사이클은 G80까지 이어지고, 자리가 적힌 줄마다 한 번 뚫는다(G98)
 * - 견주기: 읽은 자리를 좌표틀로 부품의 자리에 되돌려, 구멍의 벽을 이루는 꼭짓점들이 그 축에서 드릴의 반지름만큼 떨어져 있는지 · 가장 깊은 꼭짓점이 드릴의 온지름이 닿는 데인지 본다. 넓은 자리와 접시 자리,
 *   탭의 이송 · 차례 · 깊이도 같은 길로 본다. 급속은 공구의 굵기로 살에 닿는지, 이송은 드릴 끝 밑에 살이 남는지 본다
 * - 고정구와 공구의 길이 · 홀더는 모른다
 */
import { cross, dot, type Frame, solidIn, type V3 } from './drillbody';
import type { DrillPart, DrillUse, HoleUse, Tool, ToolUse } from './drill';

/** 한 번 뚫는 일 */
export interface Stroke {
  /** 글의 몇째 줄 */
  line: number;
  tool: number;
  cycle: 81 | 82 | 83 | 84;
  /** 자리와 높이(mm) */
  x: number;
  y: number;
  r: number;
  z: number;
  /** 사이클을 부를 때의 높이: 구멍 사이를 이 높이로 다닌다 */
  from: number;
  q: number;
  p: number;
  f: number;
  s: number;
  rigid: boolean;
}
export interface Program {
  inch: boolean;
  offset: string;
  strokes: Stroke[];
  /** 높이가 정해진 급속: 옆으로 가는 것(z가 그 높이) */
  moves: { line: number; tool: number; z: number }[];
  wrong: { line: number; why: ReadWrong }[];
}
export type ReadWrong = 'word' | 'point' | 'length' | 'spindle' | 'unit' | 'state' | 'end';

/** 글을 읽는다 */
export function readDrill(text: string): Program {
  const out: Program = { inch: false, offset: '', strokes: [], moves: [], wrong: [] };
  let unit = 0;
  let [abs, plane, perMin, comp, ended, started] = [false, false, false, false, false, false];
  /** 기계 원점은 ∞로 본다 */
  let [x, y, z]: [number, number, number] = [NaN, NaN, Infinity];
  let [tool, next, spin, speed, rigid] = [0, 0, false, 0, false];
  let cycle: { k: 81 | 82 | 83 | 84; z: number; r: number; q: number; p: number; f: number; from: number } | null = null;
  const lines = text.split('\n').map((l) => l.replace(/\r$/, ''));
  const bad = (line: number, why: ReadWrong): void => {
    out.wrong.push({ line: line + 1, why });
  };
  lines.forEach((raw, i) => {
    let s = raw;
    // 괄호 속은 주석이다. 겹치거나 닫지 않은 괄호는 틀린 것
    s = s.replace(/\([^()]*\)/g, '');
    if (/[()]/.test(s)) return bad(i, 'word');
    s = s.trim();
    if (!s) return;
    if (s === '%') {
      if (started && !ended) bad(i, 'end');
      started = true;
      return;
    }
    if (ended) return bad(i, 'word');
    const words = [...s.matchAll(/([A-Z])([-+]?(?:\d+\.?\d*|\.\d+))/g)];
    if (words.map((w) => w[0]).join('') !== s.replace(/ /g, '')) return bad(i, 'word');
    /** 준비 기능과 보조 기능의 수들 */
    const codes: { G: number[]; M: number[] } = { G: [], M: [] };
    const { G, M } = codes;
    const v = new Map<string, number>();
    for (const [, k, t] of words as unknown as [string, string, string][]) {
      if (k in codes) codes[k as keyof typeof codes].push(Number(t));
      else {
        if (v.has(k) || !'OTSHPXYZRQF'.includes(k)) return bad(i, 'word');
        if ('XYZRQF'.includes(k) !== t.includes('.')) return bad(i, 'point');
        v.set(k, Number(t));
      }
    }
    const mm = (k: string): number => v.get(k)! * unit;
    let [home, rapid] = [false, false];
    let begin = 0 as 0 | 81 | 82 | 83 | 84;
    for (const g of G) {
      if (g === 20 || g === 21) {
        if (unit) bad(i, 'unit');
        unit = g === 20 ? 25.4 : 1;
        out.inch = g === 20;
      } else if (g === 17) plane = true;
      else if (g === 94) perMin = true;
      else if (g === 90 || g === 91) abs = g === 90;
      else if (g === 28) home = true;
      else if (g === 0) rapid = true;
      else if (g === 43) comp = true;
      else if (g === 49) comp = false;
      else if (g === 80) cycle = null;
      else if (g >= 81 && g <= 84) begin = g as 81 | 82 | 83 | 84;
      else if (g >= 54 && g <= 59 && Number.isInteger(g)) {
        if (out.offset && out.offset !== `G${g}`) bad(i, 'state');
        out.offset = `G${g}`;
      } else if (g !== 40 && g !== 98) return bad(i, 'word');
    }
    if (v.has('S')) speed = v.get('S')!;
    if (v.has('T')) next = v.get('T')!;
    if (M.includes(6)) {
      if (z !== Infinity || cycle || spin) bad(i, 'state');
      [tool, comp, rigid, speed] = [next, false, false, 0];
    }
    if (M.includes(3)) spin = true;
    if (M.includes(29)) rigid = true;
    if (M.some((m) => ![3, 5, 6, 8, 9, 29, 30].includes(m))) return bad(i, 'word');
    if (home) {
      // G91 G28 Z0.: 제자리에서 바로 위로
      if (abs || cycle || v.get('Z') !== 0 || v.has('X') || v.has('Y')) bad(i, 'state');
      z = Infinity;
      if (M.includes(5)) spin = false;
      return;
    }
    if (M.includes(5)) spin = false;
    if (M.includes(30)) {
      if (z !== Infinity || cycle || spin) bad(i, 'state');
      ended = true;
      return;
    }
    if (!['X', 'Y', 'Z', 'R', 'Q', 'P', 'F'].some((k) => v.has(k))) return;
    if (!unit || !abs || !plane || !perMin || !out.offset) return bad(i, 'state');
    if (begin) {
      if (!['X', 'Y', 'Z', 'R', 'F'].every((k) => v.has(k)) || !G.includes(98) || z === Infinity) return bad(i, 'state');
      if ((begin === 83) !== v.has('Q') || (begin === 82) !== v.has('P')) return bad(i, 'state');
      cycle = { k: begin, z: mm('Z'), r: mm('R'), q: v.has('Q') ? mm('Q') : 0, p: v.get('P') ?? 0, f: mm('F'), from: z };
    } else if (cycle) {
      if (rapid || v.has('F') || v.has('Q') || v.has('P')) return bad(i, 'state');
      if (v.has('Z')) cycle.z = mm('Z');
      if (v.has('R')) cycle.r = mm('R');
    }
    if (cycle) {
      if (!v.has('X') || !v.has('Y')) return bad(i, 'state');
      if (!comp) bad(i, 'length');
      if (!spin || !(speed > 0) || !(cycle.f > 0)) bad(i, 'spindle');
      if (Math.hypot(mm('X') - x, mm('Y') - y) > 1e-9) out.moves.push({ line: i + 1, tool, z: cycle.from });
      [x, y] = [mm('X'), mm('Y')];
      if (!(cycle.from >= cycle.r && cycle.r > cycle.z)) bad(i, 'state');
      out.strokes.push({ line: i + 1, tool, cycle: cycle.k, x, y, r: cycle.r, z: cycle.z, from: cycle.from, q: cycle.q, p: cycle.p, f: cycle.f, s: speed, rigid });
      return;
    }
    if (v.has('Z')) {
      // 길이 보정과 함께 안전 높이로: 자리를 잡은 뒤여야 한다
      if (!G.includes(43) || v.get('H') !== tool || v.has('X') || v.has('Y') || Number.isNaN(x)) bad(i, 'length');
      z = mm('Z');
      return;
    }
    if (!rapid || !v.has('X') || !v.has('Y')) return bad(i, 'state');
    if (z !== Infinity) out.moves.push({ line: i + 1, tool, z });
    [x, y] = [mm('X'), mm('Y')];
  });
  if (!ended || lines.filter((l) => l.trim() === '%').length !== 2) bad(lines.length - 1, 'end');
  return out;
}

/** 어긋난 것. hole은 구멍의 번호(tag) */
export interface DrillFault {
  why: 'read' | 'frame' | 'count' | 'order' | 'place' | 'size' | 'depth' | 'rapid' | 'gouge' | 'feed' | 'stray' | 'tool';
  hole?: string;
  line?: number;
  /** 어긋난 길이(mm) */
  by?: number;
}
export interface DrillCheck {
  holes: number;
  strokes: number;
  faults: DrillFault[];
}
/** 좌표의 반올림(인치 넷째 자리의 반은 0.0013 mm)과 삼각형의 float32 */
const NEAR = 0.004;
const cot = (angle: number): number => 1 / Math.tan((angle * Math.PI) / 360);

/**
 * 읽은 프로그램이 바디의 구멍을 뚫는지. wants는 뚫어야 하는 구멍의 번호들, tools는 공구 번호 → 그 공구. 좌표틀은 사람이 기계에 맞추는 원점과 축이다
 */
export function checkDrill(p: Program, part: DrillPart, f: Frame, wants: readonly number[], tools: ReadonlyMap<number, { t: Tool; x: ToolUse }>, use: Pick<DrillUse, 'inch' | 'flat' | 'centre'>, useOf: (hole: number) => HoleUse): DrillCheck {
  const faults: DrillFault[] = p.wrong.map((w) => ({ why: 'read', line: w.line }));
  if (p.inch !== use.inch) faults.push({ why: 'read' });
  // 오른손 좌표틀이 아니면 거울에 비친 자리를 뚫는다
  const turn = cross(f.x, f.y);
  if (Math.abs(dot(turn, f.up) - 1) > 1e-6 || Math.abs(dot(f.x, f.y)) > 1e-6 || Math.abs(dot(f.x, f.x) - 1) > 1e-6) faults.push({ why: 'frame' });
  const solid = solidIn(part.tri, part.face, f);
  const at = (s: Pick<Stroke, 'x' | 'y'>): V3 => [0, 1, 2].map((k) => f.o[k]! + f.x[k]! * s.x + f.y[k]! * s.y) as V3;
  /** 구멍마다 벽의 꼭짓점: 원기둥 면마다 반지름과 점들, 원뿔 면마다 점들 */
  const cornersOf = new Map<number, V3[]>();
  const mine = new Set(wants.flatMap((i) => part.holes[i]!.faces));
  part.face.forEach((g, t) => {
    if (!mine.has(g) || !part.wall[g]) return;
    const l = cornersOf.get(g) ?? cornersOf.set(g, []).get(g)!;
    for (let k = t * 9; k < t * 9 + 9; k += 3) l.push([part.tri[k]!, part.tri[k + 1]!, part.tri[k + 2]!]);
  });
  /** 점이 읽은 축에서 떨어진 거리와, 프로그램의 높이 */
  const seen = (o: V3, q: V3): [r: number, z: number] => {
    const d: V3 = [q[0] - o[0], q[1] - o[1], q[2] - o[2]];
    const z = dot(d, f.up);
    return [Math.hypot(d[0] - f.up[0] * z, d[1] - f.up[1] * z, d[2] - f.up[2] * z), z];
  };
  const walls = new Map(wants.map((i) => {
    const h = part.holes[i]!;
    const round = h.faces.flatMap((g) => (part.wall[g]! > 0 && cornersOf.has(g) ? [{ r: part.wall[g]!, pts: cornersOf.get(g)! }] : []));
    return [i, { r: round.reduce((m, w) => Math.min(m, w.r), Infinity), round, cones: h.faces.flatMap((g) => (part.wall[g] === -1 && cornersOf.has(g) ? [cornersOf.get(g)!] : [])) }];
  }));
  // ── 뚫은 것마다 어느 구멍인지: 가장 가는 벽의 축 위 ──
  const of = new Map<number, Stroke[]>(wants.map((i) => [i, []]));
  const spots = wants.map((i) => {
    const { round, r } = walls.get(i)!;
    const thin = round.filter((w) => w.r <= r * (1 + 1e-4)).flatMap((w) => w.pts);
    return { i, thin };
  });
  /** 같은 자리(xy)의 높이 다른 구멍을 가르려고, 구멍마다 벽의 높이 범위 */
  const range = new Map(spots.map(({ i, thin }) => {
    let [lo, hi] = [Infinity, -Infinity];
    for (const q of thin) {
      const z = seen(f.o, q)[1];
      if (z < lo) lo = z;
      if (z > hi) hi = z;
    }
    return [i, { lo, hi }];
  }));
  for (const s of p.strokes) {
    const o = at(s);
    const near = spots.filter(({ i, thin }) => [0, thin.length >> 1].every((k) => thin[k] && Math.abs(seen(o, thin[k]!)[0] - walls.get(i)!.r) <= NEAR));
    // 한 축에 여럿이면: 드릴과 탭은 온지름이 들어가서 끝까지 지나는 가장 낮은 구멍의 것, 센터와 넓은 자리는 벽의 시작이 가까운 구멍의 것. 잘못 가렸으면 밑에서 수나 깊이가 어긋난다
    const u = tools.get(s.tool);
    const deep = !!u && (u.t.kind === 'tap' || (u.t.kind === 'drill' && u.t.angle === undefined));
    const full = s.z + (u?.t.kind === 'drill' ? (u.t.d / 2) * cot(u.x.tip) : 0);
    const past = deep ? near.filter(({ i }) => range.get(i)!.hi > full && range.get(i)!.lo >= s.z - NEAR) : [];
    const far = (i: number): number => (past.length ? range.get(i)!.lo : Math.abs(s.z - range.get(i)![deep ? 'lo' : 'hi']));
    const own = (past.length ? past : near).reduce<number | null>((m, { i }) => (m === null || far(i) < far(m) ? i : m), null);
    if (own === null) faults.push({ why: 'stray', line: s.line });
    else of.get(own)!.push(s);
  }

  for (const i of wants) {
    const h = part.holes[i]!;
    const hole = h.tag;
    const { round, cones, r } = walls.get(i)!;
    const own = new Set(h.faces);
    const list = of.get(i)!;
    const bad = (x: Omit<DrillFault, 'hole'>): void => {
      faults.push({ ...x, hole });
    };
    const kinds = (k: Tool['kind'], angled = false): Stroke[] => list.filter((s) => tools.get(s.tool)?.t.kind === k && (k !== 'drill' || (tools.get(s.tool)!.t.angle !== undefined) === angled));
    if (list.some((s) => !tools.has(s.tool))) {
      bad({ why: 'tool' });
      continue;
    }
    const [spot, drills, bores, coned, sinks, taps] = [kinds('centre'), kinds('drill'), kinds('bore'), kinds('drill', true), kinds('sink'), kinds('tap')];
    const { wide: brim, ...pick } = useOf(i);
    const tap = brim ? null : pick.tap;
    // 다른 구멍의 밑에 있는 구멍에는 센터를 뚫지 않는다
    const roofed = part.holes.some((q, k) => k !== i && Math.abs(Math.abs(dot(q.out, f.up)) - 1) < 1e-6 && q.mouths.some((m) => {
      const [d, z] = seen(h.mouths[0]!.at, m.at);
      return d < m.d / 2 && z > Math.max(...h.mouths.map((v) => seen(h.mouths[0]!.at, v.at)[1])) + 1e-3;
    }));
    // 넓은 자리만 파는 쪽이면 드릴 · 센터 · 탭이 없고, 자리는 그 일들에서 본다
    if (!round.length || drills.length !== Number(!brim) || spot.length !== Number(use.centre && !roofed && !brim) || taps.length !== Number(!!tap) || !list.length) {
      bad({ why: 'count' });
      continue;
    }
    const drill = drills[0] ?? list[0]!;
    const { t, x } = tools.get(drill.tool)!;
    const o = at(drill);
    // ── 지름과 자리: 벽의 모든 꼭짓점이 축에서 그 벽의 반지름만큼 ──
    let off = 0;
    let bottom = Infinity;
    for (const w of round) for (const q of w.pts) {
      const [d, z] = seen(o, q);
      off = Math.max(off, Math.abs(d - w.r));
      if (z < bottom) bottom = z;
    }
    /** 저쪽의 접시 자리까지 넣은 구멍의 끝 */
    const exit = cones.reduce((m, c) => c.reduce((n, q) => Math.min(n, seen(o, q)[1]), m), bottom);
    if (off > NEAR) bad({ why: 'place', by: off });
    const want = tap && Math.abs(2 * r - tap.d) <= 0.02 * tap.d ? tap.d - tap.p : 2 * r;
    if (!brim && Math.abs(t.d - want) > 0.0011) bad({ why: 'size', by: t.d - want });
    // ── 깊이: 온지름이 벽의 가장 깊은 데까지 ──
    const point = (t.d / 2) * cot(x.tip);
    const full = drill.z + point;
    if (brim) {
      if (!h.through) bad({ why: 'count' });
    } else if (h.through) {
      if (full > bottom + NEAR) bad({ why: 'depth', by: full - bottom });
    } else {
      const by = use.flat === 'point' && h.bottom !== 'cone' ? drill.z - bottom : full - bottom;
      if (Math.abs(by) > NEAR) bad({ why: 'depth', by });
    }
    // ── 넓은 자리: 가장 가는 벽보다 위에 있고 위에서 닿는 벽마다 하나 ──
    const thin = round.filter((w) => w.r <= r * (1 + 1e-4));
    const roof = Math.max(...thin.flatMap((w) => w.pts.map((q) => seen(o, q)[1])));
    const steps = new Map<number, { lo: number; hi: number }>();
    for (const w of round) {
      const zs = w.pts.map((q) => seen(o, q)[1]);
      const [lo, hi] = [zs.reduce((m, v) => Math.min(m, v), Infinity), zs.reduce((m, v) => Math.max(m, v), -Infinity)];
      if (w.r <= r * (1 + 1e-4) || lo < roof - NEAR) continue;
      const key = [...steps.keys()].find((k) => Math.abs(k - w.r) <= 1e-4 * w.r) ?? w.r;
      const had = steps.get(key);
      steps.set(key, { lo: Math.min(lo, had?.lo ?? Infinity), hi: Math.max(hi, had?.hi ?? -Infinity) });
    }
    // 위의 것보다 넓은 것은 안쪽 홈이라 위에서 닿지 않는다
    const open = [...steps].sort((p, q) => q[1].hi - p[1].hi).filter(([w], k, l) => l.slice(0, k).every(([v]) => v > w));
    if (open.length !== bores.length + coned.length) bad({ why: 'count' });
    for (const s of [...bores, ...coned]) {
      const b = tools.get(s.tool)!.t;
      const hit = open.find(([w]) => Math.abs(2 * w - b.d) <= 0.0011);
      const deep = s.z + (b.angle === undefined ? 0 : (b.d / 2) * cot(b.angle));
      if (!hit) bad({ why: 'size' });
      else if (Math.abs(deep - hit[1].lo) > NEAR) bad({ why: 'depth', by: deep - hit[1].lo });
      if (Math.hypot(s.x - drill.x, s.y - drill.y) > NEAR) bad({ why: 'place' });
    }
    // ── 접시 자리: 위로 벌어진 원뿔마다 하나이고(넓은 자리의 바닥은 빼고), 날의 옆이 그 꼭짓점들을 지난다 ──
    const flares = new Map<string, [number, number][]>();
    for (const c of cones) {
      const pts = c.map((q) => seen(o, q));
      const [low, high] = [pts.reduce((m, q) => (q[1] < m[1] ? q : m)), pts.reduce((m, q) => (q[1] > m[1] ? q : m))];
      if (high[0] <= low[0] + NEAR || low[1] < roof - NEAR || open.some(([w, z]) => Math.abs(w - high[0]) <= 0.01 && Math.abs(z.lo - high[1]) <= 0.01) || open.some(([w, z]) => z.hi > high[1] + NEAR && w < high[0] - NEAR)) continue;
      const key = `${high[0].toFixed(2)} ${high[1].toFixed(2)}`;
      flares.set(key, [...(flares.get(key) ?? []), ...pts]);
    }
    if (flares.size !== sinks.length) bad({ why: 'count' });
    for (const s of sinks) {
      const { angle } = tools.get(s.tool)!.t;
      if (![...flares.values()].some((c) => c.every(([d, z]) => Math.abs(d - (z - s.z) / cot(angle!)) <= 0.02))) bad({ why: 'depth' });
      if (Math.hypot(s.x - drill.x, s.y - drill.y) > NEAR) bad({ why: 'place' });
      // 넓은 자리의 바닥에 있는 것은 그 벽보다 가는 공구로
      const rim = s.z + (tools.get(s.tool)!.t.d / 2) * cot(angle!);
      if (open.some(([w, z]) => z.lo > s.z && z.hi > Math.min(rim, z.lo + 0.01) + NEAR && w < tools.get(s.tool)!.t.d / 2 - 0.01 && z.lo < s.r)) bad({ why: 'gouge', line: s.line });
    }
    // ── 센터는 구멍보다 넓지 않게 ──
    for (const s of spot) {
      const mouth = h.mouths.map((m) => seen(o, m.at)[1]).filter((v) => v > s.z).reduce((m, v) => Math.min(m, v), Infinity);
      if (!((mouth - s.z) / cot(tools.get(s.tool)!.x.tip) <= t.d / 2 + NEAR)) bad({ why: 'size' });
    }
    // ── 탭 ──
    for (const s of taps) {
      const u = tools.get(s.tool)!;
      const { thread } = u.t;
      if (!thread || s.cycle !== 84 || Math.abs(s.f - s.s * thread.p) > 0.002 * (use.inch ? 25.4 : 1)) bad({ why: 'feed' });
      if (!tap || !thread || thread.label !== tap.label) bad({ why: 'tool' });
      if (p.strokes.indexOf(s) < p.strokes.indexOf(drill)) bad({ why: 'order' });
      if (h.through ? s.z > bottom + NEAR : s.z < full - NEAR) bad({ why: 'depth', by: s.z - (h.through ? bottom : full) });
      // 온전한 나사의 끝: 관통이면 구멍의 끝을 지나고, 막혔으면 넣은 깊이
      const end = s.z + u.x.lead * (thread?.p ?? 0);
      const mouth = h.mouths.map((m) => seen(o, m.at)[1]).reduce((m, v) => Math.max(m, v), -Infinity);
      if (h.through ? end > bottom + NEAR : Math.abs(mouth - (useOf(i).deep ?? Infinity) - end) > NEAR) bad({ why: 'depth', by: h.through ? end - bottom : end - mouth });
    }
    if (list.some((s) => s.cycle === 84) !== !!tap) bad({ why: 'feed' });
    if (spot.some((s) => p.strokes.indexOf(s) > p.strokes.indexOf(drill))) bad({ why: 'order' });

    // ── 급속은 살을 지나지 않고, 이송은 남길 살을 파지 않는다 ──
    for (const s of list) {
      const u = tools.get(s.tool)!;
      const wide = u.t.kind === 'centre' ? t.d / 2 : u.t.d / 2;
      if (solid.over(s.x, s.y, wide, s.r, own) > -Infinity) bad({ why: 'rapid', line: s.line });
      const slope = u.t.kind === 'bore' || u.t.kind === 'tap' ? 0 : cot(u.t.angle ?? u.x.tip);
      // 넓은 자리와 접시 자리의 속은 제 면이 정한다: 남의 면만 본다
      const inner = u.t.kind === 'sink' || u.t.kind === 'tap' ? Math.min(wide, r) : wide;
      if (Math.min(solid.under(s.x, s.y, inner, s.z, slope, s.r, own), u.t.kind === 'tap' && h.through ? solid.under(s.x, s.y, wide, s.z, 0, exit - 0.01, own) : Infinity) < 0.2) bad({ why: 'gouge', line: s.line });
      if (s.from < solid.hi[2] + 0.01) bad({ why: 'rapid', line: s.line });
      // 위에 있는 다른 구멍은 아직 막혀 있을 수 있다: 그 여는 쪽보다 위에서 이송으로 바꿔야 한다
      if (part.holes.some((q, k) => k !== i && Math.abs(Math.abs(dot(q.out, f.up)) - 1) < 1e-6 && q.mouths.some((m) => {
        const [d, z] = seen(at(s), m.at);
        return z > s.r + 1e-6 && d < q.d / 2 + wide - 0.01;
      }))) bad({ why: 'rapid', line: s.line });
      // 그 구멍의 벽보다 굵은 공구는 지나가며 벽을 깎는다
      if (part.holes.some((q, k) => k !== i && Math.abs(Math.abs(dot(q.out, f.up)) - 1) < 1e-6 && q.mouths.some((m) => {
        const [d, z] = seen(at(s), m.at);
        return z > Math.max(...h.mouths.map((v) => seen(o, v.at)[1])) + 0.01 && d < q.d / 2 && d + wide > q.d / 2 + 0.01;
      }))) bad({ why: 'gouge', line: s.line });
      if (s.cycle === 83 && !(s.q > 0)) bad({ why: 'feed', line: s.line });
    }
  }
  for (const m of p.moves) if (m.z < solid.hi[2] + 0.01) faults.push({ why: 'rapid', line: m.line });
  return { holes: wants.length, strokes: p.strokes.length, faults };
}
