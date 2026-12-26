/**
 * 벤딩 표의 셈과 굽힌 관의 꼴(602차 — 순수, DOM 없음): 알아본 관(tubes.ts)을 벤딩기가 쓰는 두 표로 적는다. 제품 탭의 표(bendview.ts)와 저장하는 파일(bendpaper.ts)이 함께 쓴다.
 *
 * - XYZ: 첫 끝, 굽힘마다 앞뒤 곧은 데를 늘인 두 선이 만나는 점, 뒤 끝. 반 바퀴에 가까운 굽힘은 두 선이 아주 멀리서 만나거나 만나지 않는다: 150°가 넘으면 고른 각 여럿으로 나눠 점을 하나씩 적는다(그 사이의 곧은 길이는 0)
 * - 보냄 · 돌림 · 굽힘: 굽힘 앞의 곧은 길이, 앞의 굽힘과 이루는 평면의 각, 굽힘 각. 돌림은 보내는 쪽으로 보아 시계 방향(오른나사)이 +다. 뒤집어 읽어도 부호는 그대로이고 차례만 뒤집힌다
 * - 온 길이는 가운데 선의 길이다. 자를 길이는 여기에 비스듬히 자른 끝에서 더 나온 만큼을 더하고, 사용자가 넣은 늘어남만큼 굽은 데에서 뺀다. 넣지 않으면 빼지 않는다: 늘어남과 스프링백은 재료와 기계마다 다르다
 * - 처음에는 X(같으면 Y, Z)가 작은 끝에서 시작한다
 */
export type V3 = [number, number, number];
export interface TubeBend {
  /** 라디안 */
  angle: number;
  /** 가운데 선의 반지름 */
  r: number;
  /** 도는 축(오른나사로 angle만큼 돌면 앞의 방향이 뒤의 방향이 된다) */
  axis: V3;
}
export interface TubeEnd {
  /** 직각으로 자른 것이 0인 각(라디안) */
  tilt: number;
  /** 비스듬해서 가운데 선보다 더 나온 길이 */
  more: number;
  /** 한 평면으로 자른 것이 아니다: 길이는 가장 먼 데까지 */
  shaped: boolean;
  /** 한 바디로 붙은 플랜지나 너트(606차): 관의 축을 따라 잰 길이와 축에서 가장 먼 데의 두 배. 관의 길이는 벽이 여기에 들어가는 데까지다 */
  fit?: { long: number; wide: number };
}
export type TubeSection = { kind: 'round'; d: number; wall: number | null } | { kind: 'box'; w: number; h: number; corner: number; wall: number | null };
export interface Tube {
  section: TubeSection;
  /** 가운데 선의 첫 점과 첫 방향(그물 좌표) */
  p: V3;
  d: V3;
  /** 굽힘 앞뒤의 곧은 길이(굽힘보다 하나 많다) */
  straights: number[];
  bends: TubeBend[];
  ends: [TubeEnd, TubeEnd];
  /** 두 끝 말고 벽에 뚫거나 따낸 데가 있다 */
  cut: boolean;
}
export const dot = (a: ArrayLike<number>, b: ArrayLike<number>): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** a + b·k */
export const go = (a: V3, b: V3, k: number): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const unit = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
/** 축 a 둘레로 t만큼(오른나사) */
export function turn(p: V3, a: V3, t: number): V3 {
  const [c, s] = [Math.cos(t), Math.sin(t)];
  const q = cross(a, p);
  const k = dot(a, p) * (1 - c);
  return [p[0] * c + q[0] * s + a[0] * k, p[1] * c + q[1] * s + a[1] * k, p[2] * c + q[2] * s + a[2] * k];
}

const neg = (a: V3): V3 => [0 - a[0], 0 - a[1], 0 - a[2]];
export interface BendRow {
  /** 굽힘 앞의 곧은 길이 */
  feed: number;
  /** 앞의 굽힘에서 돌린 각(라디안, −π 초과 π 이하). 첫 굽힘은 없다 */
  roll: number | null;
  angle: number;
  r: number;
}
export interface BendPoint {
  at: V3;
  /** 몇째 굽힘인지(0부터). 두 끝은 null */
  bend: number | null;
  /** 굽힘 하나를 여럿으로 나눈 것이면 그 몇째인지(1부터) */
  part: number;
}
export interface BendPlan {
  rows: BendRow[];
  /** 마지막 곧은 길이 */
  tail: number;
  points: BendPoint[];
  /** 가운데 선의 길이와, 그 가운데 굽은 데 */
  long: number;
  arcs: number;
}
/** 사용자가 넣은 것(몫이지 백분율이 아니다). 비우면 null */
export interface BendUse {
  /** 굽은 데가 늘어나는 몫 */
  stretch: number | null;
  /** 스프링백: 굽힘 각에 더 줄 몫 */
  spring: number | null;
  /** 척이 무는 길이(장면 단위) */
  grip: number | null;
}
/** 이보다 큰 굽힘은 점 여럿으로 */
const SPLIT = (150 * Math.PI) / 180;
const TINY = 1e-6;

/** 뒤 끝에서 읽은 관 */
export function reversed(t: Tube): Tube {
  const { starts, end, dir } = walk(t);
  return { ...t, p: end, d: neg(dir), straights: [...t.straights].reverse(), bends: t.bends.map((b, i) => ({ ...b, axis: neg(starts[i]!.axis) })).reverse(), ends: [t.ends[1], t.ends[0]] };
}
/** 가운데 선을 따라간다: 굽힘마다 시작하는 점과 방향, 도는 중심과 축(진행 방향에 꼭 수직이게) */
export function walk(t: Pick<Tube, 'p' | 'd' | 'straights' | 'bends'>): { starts: { at: V3; dir: V3; o: V3; axis: V3 }[]; end: V3; dir: V3 } {
  let [p, d] = [t.p, t.d];
  const starts = t.bends.map((b, i) => {
    p = go(p, d, t.straights[i]!);
    const axis = unit(go(b.axis, d, -dot(b.axis, d)));
    const o = go(p, cross(axis, d), b.r);
    const was = { at: p, dir: d, o, axis };
    p = go(o, turn(go(p, o, -1), axis, b.angle), 1);
    d = unit(turn(d, axis, b.angle));
    return was;
  });
  return { starts, end: go(p, d, t.straights[t.bends.length]!), dir: d };
}
/** X(같으면 Y, Z)가 작은 끝에서 시작하게. near보다 가까우면 같은 것 */
export function seated(t: Tube, near: number): Tube {
  const { end } = walk(t);
  const k = [0, 1, 2].find((i) => Math.abs(end[i]! - t.p[i]!) > near) ?? 0;
  return end[k]! < t.p[k]! - near ? reversed(t) : t;
}
/** 첫 끝을 원점에, 첫 방향을 +X에, 첫 굽힘을 XY 평면의 +Y 쪽에 */
export function level(t: Tube): Tube {
  const x = t.d;
  const b = t.bends[0];
  const z = b ? unit(go(b.axis, x, -dot(b.axis, x))) : unit(cross(x, Math.abs(x[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0]));
  const y = cross(z, x);
  const to = (v: V3): V3 => [dot(v, x), dot(v, y), dot(v, z)];
  return { ...t, p: [0, 0, 0], d: [1, 0, 0], bends: t.bends.map((q): TubeBend => ({ ...q, axis: to(q.axis) })) };
}

export function planOf(t: Tube): BendPlan {
  const { starts, end } = walk(t);
  const points: BendPoint[] = [{ at: t.p, bend: null, part: 0 }];
  const rows = t.bends.map((b, i): BendRow => {
    const { at, dir, o, axis } = starts[i]!;
    const n = Math.max(1, Math.ceil(b.angle / SPLIT - TINY));
    const step = b.angle / n;
    for (let k = 0; k < n; k++) points.push({ at: go(go(o, turn(go(at, o, -1), axis, k * step), 1), turn(dir, axis, k * step), b.r * Math.tan(step / 2)), bend: i, part: n > 1 ? k + 1 : 0 });
    let roll: number | null = null;
    if (i) {
      const a = starts[i - 1]!.axis;
      roll = Math.atan2(dot(cross(a, axis), dir), dot(a, axis));
      if (Math.abs(roll) < TINY) roll = 0;
      if (roll < TINY - Math.PI) roll = Math.PI;
    }
    return { feed: t.straights[i]!, roll, angle: b.angle, r: b.r };
  });
  points.push({ at: end, bend: null, part: 0 });
  const arcs = t.bends.reduce((n, b) => n + b.angle * b.r, 0);
  return { rows, tail: t.straights[t.bends.length]!, points, long: t.straights.reduce((n, v) => n + v, 0) + arcs, arcs };
}

/** 두 끝에서 가운데 선보다 더 나온 길이 */
export const beyond = (t: Tube): number => t.ends[0].more + t.ends[1].more;
/** 자를 길이 */
export const cutLength = (t: Tube, p: BendPlan, use: Pick<BendUse, 'stretch'>): number => p.long + beyond(t) - p.arcs * (use.stretch ?? 0);
/** 척이 무는 길이보다 짧은 곧은 데(0부터. 마지막은 굽힘의 수). 굽힘이 없으면 없다 */
export const shorts = (t: Tube, grip: number | null): number[] => (grip === null || !t.bends.length ? [] : t.straights.flatMap((v, i) => (v < grip * (1 - TINY) ? [i] : [])));
/** 서로 다른 굽힘 반지름(작은 것부터) */
export function radii(t: Tube, near: number): number[] {
  const out: number[] = [];
  for (const { r } of [...t.bends].sort((a, b) => a.r - b.r)) if (!out.length || r - out[out.length - 1]! > near) out.push(r);
  return out;
}

/** 같은 벤딩인지: 단면 · 길이 · 각 · 끝이 앞에서부터든 뒤에서부터든 같다. near는 길이의 차(장면 단위), 각은 0.01° */
export function alike(a: Tube, b: Tube, near: number): 'same' | 'back' | null {
  const close = (x: number | null, y: number | null): boolean => (x === null || y === null ? x === y : Math.abs(x - y) <= near);
  const fine = (x: number, y: number): boolean => Math.abs(x - y) <= 1.75e-4;
  const [p, q] = [a.section, b.section];
  if (a.bends.length !== b.bends.length || !close(p.wall, q.wall) || a.cut !== b.cut) return null;
  if (p.kind === 'round' ? q.kind !== 'round' || !close(p.d, q.d) : q.kind !== 'box' || !close(p.corner, q.corner) || !((close(p.w, q.w) && close(p.h, q.h)) || (close(p.w, q.h) && close(p.h, q.w)))) return null;
  const same = (x: Tube, y: Tube): boolean => {
    if (!x.straights.every((v, i) => close(v, y.straights[i]!)) || !x.ends.every((e, i) => e.shaped === y.ends[i]!.shaped && fine(e.tilt, y.ends[i]!.tilt) && close(e.fit?.long ?? null, y.ends[i]!.fit?.long ?? null) && close(e.fit?.wide ?? null, y.ends[i]!.fit?.wide ?? null))) return false;
    const [m, n] = [planOf(x).rows, planOf(y).rows];
    // −180°와 180°는 같은 자리
    return m.every((r, i) => fine(r.angle, n[i]!.angle) && close(r.r, n[i]!.r) && (r.roll === null || fine(Math.abs(Math.sin((r.roll - n[i]!.roll!) / 2)) * 2, 0)));
  };
  return same(a, b) ? 'same' : same(a, reversed(b)) ? 'back' : null;
}

/** 앞 판과 견줘 달라진 것 하나(603차). 길이는 장면 단위, 각은 라디안. at은 몇째 굽힘인지(0부터 — 없으면 관 전체의 것), tail은 마지막 곧은 길이 */
export interface BendTurn {
  what: 'bends' | 'feed' | 'roll' | 'angle' | 'r' | 'tail' | 'd' | 'w' | 'h' | 'wall' | 'tilt' | 'fitwide' | 'fitlong' | 'cut';
  at?: number;
  was: number | null;
  now: number | null;
}
/**
 * 앞 판의 관(was)에서 달라진 굽힘들. 앞에서 읽은 것과 뒤에서 읽은 것 가운데 달라진 것이 적은 쪽으로 견준다: 한쪽 끝이 바뀌면 읽기 시작하는 끝도 바뀐다.
 * 굽힘의 수가 다르면 앞에서부터 같은 데까지만 짝을 짓고(뒤에서부터 같은 것이 더 많으면 뒤에서), 나머지는 몇 곳이 되었는지만 말한다. cut은 자를 길이(넣은 늘어남을 두 판에 똑같이)
 */
export function bendTurns(now: Tube, was: Tube, near: number, use: Pick<BendUse, 'stretch'>): BendTurn[] {
  const tries = [was, reversed(was)].map((t) => turnsOf(now, t, near, use));
  return tries[1]!.length < tries[0]!.length ? tries[1]! : tries[0]!;
}
function turnsOf(now: Tube, was: Tube, near: number, use: Pick<BendUse, 'stretch'>): BendTurn[] {
  const FINE = 1.75e-4;
  const out: BendTurn[] = [];
  const put = (what: BendTurn['what'], a: number | null, b: number | null, by: number, at?: number): void => {
    if (a === b || (a !== null && b !== null && Math.abs(a - b) <= by)) return;
    out.push({ what, ...(at === undefined ? {} : { at }), was: a, now: b });
  };
  const [p, q] = [was.section, now.section];
  // 둥근 것이 네모난 것이 되었으면 앞 판의 크기는 없는 것으로
  if (q.kind === 'round') put('d', p.kind === 'round' ? p.d : null, q.d, near);
  else {
    const old = p.kind === 'box' ? [Math.max(p.w, p.h), Math.min(p.w, p.h)] : [null, null];
    put('w', old[0]!, Math.max(q.w, q.h), near);
    put('h', old[1]!, Math.min(q.w, q.h), near);
  }
  put('wall', p.wall, q.wall, near);
  const [a, b] = [planOf(was), planOf(now)];
  if (a.rows.length === b.rows.length) {
    b.rows.forEach((r, i) => {
      const o = a.rows[i]!;
      put('feed', o.feed, r.feed, near, i);
      // −180°와 180°는 같은 돌림이다
      if (o.roll !== null && r.roll !== null && 2 * Math.abs(Math.sin((o.roll - r.roll) / 2)) > FINE) out.push({ what: 'roll', at: i, was: o.roll, now: r.roll });
      put('angle', o.angle, r.angle, FINE, i);
      put('r', o.r, r.r, near, i);
    });
    put('tail', a.tail, b.tail, near);
  } else out.push({ what: 'bends', was: a.rows.length, now: b.rows.length });
  const tilt = (t: Tube, i: 0 | 1): number => t.ends[i].tilt;
  if (Math.abs(tilt(was, 0) - tilt(now, 0)) > FINE) out.push({ what: 'tilt', at: 0, was: tilt(was, 0), now: tilt(now, 0) });
  if (Math.abs(tilt(was, 1) - tilt(now, 1)) > FINE) out.push({ what: 'tilt', at: 1, was: tilt(was, 1), now: tilt(now, 1) });
  for (const i of [0, 1] as const) for (const [what, k] of [['fitwide', 'wide'], ['fitlong', 'long']] as const) put(what, was.ends[i].fit?.[k] ?? null, now.ends[i].fit?.[k] ?? null, near, i);
  put('cut', cutLength(was, a, use), cutLength(now, b, use), near);
  return out;
}
