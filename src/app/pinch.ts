/**
 * 손이 끼일 데의 셈(619차 — 순수, DOM 없음. 워커 pinch.worker.ts): 고른 바디들을 돌리거나 미는 동안(움직여 보기 movesweep.ts와 같은 움직임), 넣은 굵기가 들어갔다가 물리는 데를 모두 찾는다.
 *
 * - 굵기는 지름이 그만큼인 공으로 본다. 가만히 있는 부품의 겉에 공을 대어 놓은 자리(공의 가운데가 놓이는 면)마다, 그 자리가 움직이는 부품에서 얼마나 떨어져 있는지를 처음부터 끝까지 본다.
 *   어느 자세에서는 공이 들고(들어갈 수 있다), 거기서 움직이면 움직이는 부품이 공을 밀어 드는 자리가 물리는 데다. 닿는 두 쪽이 마주 보지 않으면(옆으로 미는 것 — 두 면의 사이가 85°보다 벌어짐) 물리는 것이 아니다
 * - 걸음을 나눠 보지 않는다. 한 점에서 겉까지의 거리는 그 점이 움직인 길보다 많이 바뀔 수 없으므로, 떨어진 만큼씩만 건너뛴다. 아무리 얇은 날이 지나가도 지나치지 않는다
 * - 자리도 빠뜨리지 않는다. 움직이는 부품이 지나는 상자를 여덟로 나눠 가며, 그 칸의 어느 점도 공의 자리가 아니거나 물릴 만큼 가까워지지 않을 때만 버린다. 가장 작은 칸에서도 갈리지 않으면 그 둘레에서 가장 좁은 데를 찾아간다
 * - 밖에서 들어올 수 있는지: 공이 지나갈 수 있는 것이 확실한 칸만 이어서 밖에 닿으면 「있다」, 움직이는 동안 한 번이라도 지나갈지 모르는 칸을 모두 이어도 밖에 닿지 않으면 「없다」, 그 밖은 「모른다」
 * - 힘과 빠르기, 안전 규격에 맞는지는 보지 않는다. 식이 없는 굽은 면과 그물뿐인 부품에서는 벌어졌을 수 있는 만큼 물리는 쪽으로 보고 approx를 단다
 *
 * 일의 양: 물릴 수 있는 겉의 넓이 ÷ 칸²에, 자리마다 움직인 길 ÷ 그때의 틈만큼. 길이는 mm, 각은 라디안
 */
import { addScaled, cross, dot, len, normalize, scale, sub, type V3 } from '../math';
import { type Near, Skin, type SkinShape } from './pinchskin';

/** 볼 굵기 하나(mm): d 몸의 굵기, open 늘 벌어져 있어야 할 틈(넣지 않으면 d), shut 이보다 좁으면 들어가지 못하는 틈(넣지 않으면 d) */
export interface Girth {
  d: number;
  open: number | null;
  shut: number | null;
}
export interface PinchAsk {
  /** 앞의 moving개가 움직인다. null은 겉이 없는 것 */
  shapes: readonly (SkinShape | null)[];
  moving: number;
  /** 장면 단위 → mm */
  mm: number;
  motion: { kind: 'turn' | 'slide'; o: V3; a: V3 };
  /** 처음과 끝: 라디안이나 장면 단위 */
  from: number;
  to: number;
  /** 어느 쪽으로 움직이는지: both 갔다 옴 · up 처음에서 끝으로만 · down 끝에서 처음으로만 */
  way: 'both' | 'up' | 'down';
  girths: readonly Girth[];
}
export type Entry = 'yes' | 'no' | 'maybe';
/** 물리는 데 하나. 길이 · 자리 · 자세는 물은 단위 */
export interface Pinch {
  girth: number;
  /** 움직이는 것 · 가만히 있는 것(shapes의 차례) */
  a: number;
  b: number;
  /** 앞으로(처음 → 끝) 갈 때 물리는지, 되돌아올 때인지 */
  way: 1 | -1;
  /** 그쪽으로 움직일 때 처음 물리는 자세와 마지막으로 새로 물리는 자세 */
  first: number;
  last: number;
  /** 넣은 틈보다 처음부터 끝까지 좁다(그 안에서 더 좁아지기만 한다) */
  always?: true;
  /** 두 부품 a와 b의 가장 좁아지는 틈 · 그 자세 · 두 점(가만히 있는 쪽, 움직이는 쪽). wide는 이 데의 어느 자리든 가장 벌어질 때 a까지의 거리 */
  gap: number;
  at: number;
  q: V3;
  p: V3;
  wide: number;
  /** 곁에서 더 좁아지는 다른 움직이는 부품과 그 틈 · 자세 */
  beside?: { a: number; gap: number; at: number };
  /** 공이 물리는 첫 자리의 가운데 */
  ball: V3;
  /** 공이 닿는 넓이(칸으로 어림) */
  area: number;
  entry: Entry;
  /** 밖에서 여기까지 공이 지나온 길과, 그때의 자세(entry가 yes일 때) */
  deep: number | null;
  seen: number | null;
  approx?: true;
  /** 3D에 칠할 조각마다 일곱 수: 자리 셋 · 법선 셋 · 네모의 반 폭(모서리를 두른 것은 작게) */
  spots: Float32Array;
}
export interface PinchAnswer {
  list: Pinch[];
  /** 굵기마다 칸의 크기(물은 단위) */
  cells: number[];
  /** 겉을 읽지 못한 것(shapes의 차례) */
  unread: number[];
  /** 범위 안에서 벌어졌다 좁아졌다 하지만 굵기만큼은 한 번도 벌어지지 않아 물리는 데로 적지 않은 두 부품과, 가장 벌어질 때의 틈(물은 단위) */
  narrow: { girth: number; a: number; b: number; gap: number }[];
}

/** 닿는 두 쪽이 이만큼은 마주 보아야 한다: cos 95° */
const FACING = -0.0871557;
/** 이보다 얕게 파고드는 것은 스치는 것이다(mm) */
const SKIM = 0.01;
const TURN = 2 * Math.PI;
/** 모자람의 갈래를 수 하나로: 들어 있는 동안 조금 덜 좁아짐(그대로) · 닿기는 하는데 마주 보지 않음(+ASIDE) · 한 번도 들지 못함(+NEVER) · 다른 겉이 막아 공을 댈 수 없음(+2 NEVER) */
const ASIDE = 5e5;
const NEVER = 2 * ASIDE;
/** 그 자리의 공을 얼마나 옮기면 갈릴 수 있는지 */
const lacks = (short: number): number => short % ASIDE;
const fresh = (): Near => ({ d: 0, x: 0, y: 0, z: 0, t: -1, vague: 0 });

/** 움직임: 점을 움직이는 부품의 틀로 옮긴다(부품을 s만큼 움직인 것과 점을 거꾸로 움직인 것은 같다) */
class Path {
  private readonly turn: boolean;
  private readonly a: V3;
  constructor(readonly kind: 'turn' | 'slide', private readonly o: V3, a: V3) {
    this.a = normalize(a);
    this.turn = kind === 'turn';
  }
  /** 자세 하나를 바꿀 때 점이 가장 많이 가는 길 */
  speed(p: V3): number {
    if (!this.turn) return 1;
    const w = sub(p, this.o);
    return len(addScaled(w, this.a, -dot(w, this.a)));
  }
  /** 점을 s만큼 되돌린 자리 */
  back(p: V3, s: number): V3 {
    return this.go(p, -s);
  }
  go(p: V3, s: number): V3 {
    const { a, o } = this;
    if (!this.turn) return addScaled(p, a, s);
    const [c, k] = [Math.cos(s), Math.sin(s)];
    return addScaled(o, this.way(sub(p, o), c, k), 1);
  }
  /** 방향만 */
  lean(v: V3, s: number): V3 {
    return this.turn ? this.way(v, Math.cos(s), Math.sin(s)) : v;
  }
  private way(w: V3, c: number, k: number): V3 {
    const { a } = this;
    const h = dot(w, a) * (1 - c);
    return [w[0] * c + (a[1] * w[2] - a[2] * w[1]) * k + a[0] * h, w[1] * c + (a[2] * w[0] - a[0] * w[2]) * k + a[1] * h, w[2] * c + (a[0] * w[1] - a[1] * w[0]) * k + a[2] * h];
  }
}

/** 공이 들어 있는 동안(들 수 있는 자세들)과, 그 앞뒤에서 물리는 자세 */
interface Event {
  way: 1 | -1;
  s: number;
  always: boolean;
  /** 공이 들어 있을 수 있는 자세들 */
  from: number;
  to: number;
}
/**
 * 물리지 않았지만 바로 곁에서는 물릴 수 있는 때: 그쪽으로 움직일 때 · 그 자세 · 모자란 만큼(ASIDE · NEVER를 더한 수).
 * 한 자리의 공은 어느 때에는 옆으로 밀리고 다른 때에는 물릴 뻔한다. 때마다 따로 적지 않으면 옆으로 밀리는 것 하나가 나머지를 가린다
 */
interface Miss {
  way: 1 | -1;
  s: number;
  short: number;
}
/** 겉에 공을 댄 자리 */
interface Seat {
  /** 겉의 점과 법선(공 쪽) · 공의 가운데(들어갈 때의 굵기) */
  q: V3;
  n: V3;
  c: V3;
  /** 댄 바디와 면 */
  b: number;
  f: number;
  loose: boolean;
  /** 면에 댄 것(모서리나 꼭짓점이 아니라) */
  flush: boolean;
  /** 다른 겉이 막아 공이 모자라게 드는 만큼(들면 0) */
  lack: number;
  /** 물은 점이 공의 자리에서 벗어난 만큼 */
  off: number;
}
/** 물리는 자리 하나 */
interface Spot extends Seat {
  key: string;
  a: number;
  e: Event;
  /** 이 칸이 차지하는 넓이 */
  area: number;
}
/** 물릴 뻔한 자리 하나(e의 쪽과 자세가 그때) */
type Close = Spot & { short: number };

/** 골 하나: 값과, 거의 그 값인 처음과 마지막 자세 */
interface Dip {
  v: number;
  from: number;
  to: number;
}
/**
 * 본 값들에서 most보다 작은 골들. 첫 자세와 끝 자세는 범위의 끝일 때만 골이 될 수 있다(그 밖의 끝에서는 상태가 바뀐다). 걸음이 성기니 둘레를 좁혀 가장 낮은 데를 찾는다.
 * 처음부터 끝까지 값이 그대로인 것은 골이 아니다: 제 축으로 도는 둥근 축의 곁에서는 아무것도 좁아지지 않는다
 */
function dips(l: readonly (readonly [s: number, v: number])[], first: boolean, last: boolean, most: number, at: (s: number) => number): Dip[] {
  const out: Dip[] = [];
  if (first && last && l.every((x) => Math.abs(x[1] - l[0]![1]) < SKIM / 2)) return out;
  for (let i = 0; i < l.length; ) {
    let j = i;
    while (j + 1 < l.length && Math.abs(l[j + 1]![1] - l[i]![1]) < 1e-6) j++;
    const v = l[i]![1];
    // 걸음은 떨어진 만큼이라, 골의 바닥은 본 값의 반보다 낮지 않다
    if (v < 2 * most && (i ? l[i - 1]![1] > v : first) && (j + 1 < l.length ? l[j + 1]![1] > v : last)) {
      let [a, b] = [l[Math.max(0, i - 1)]![0], l[Math.min(l.length - 1, j + 1)]![0]];
      let best: Dip = { v, from: l[i]![0], to: l[j]![0] };
      for (let k = 0; i === j && k < 18; k++) {
        const [p, q] = [b - 0.618034 * (b - a), a + 0.618034 * (b - a)];
        const [x, y] = [at(p), at(q)];
        if (x < best.v) best = { v: x, from: p, to: p };
        if (y < best.v) best = { v: y, from: q, to: q };
        if (x <= y) b = q;
        else a = p;
      }
      if (best.v < most) out.push(best);
    }
    i = j + 1;
  }
  return out;
}

interface Touch {
  a: number;
  loose: boolean;
  face: number;
}
class Search {
  private readonly N = fresh();
  private readonly K = fresh();
  readonly rIn: number;
  readonly rOut: number;
  readonly cell: number;
  constructor(readonly M: Skin, readonly F: Skin, readonly path: Path, readonly lo: number, readonly hi: number, private readonly ways: PinchAsk['way'], g: Girth, most: number) {
    this.rIn = (g.shut ?? g.d) / 2;
    this.rOut = Math.max(this.rIn, (g.open ?? g.d) / 2);
    this.cell = Math.max(this.rIn / 4, Math.min(this.rIn / 2, most));
  }
  /** s만큼 움직인 부품까지의 거리(식이 없는 면이면 벌어졌을 수 있는 만큼 N.vague). who는 볼 바디(pinchskin.ts near) */
  moved(p: V3, s: number, most = Infinity, who = 0): Near {
    const w = this.path.back(p, s);
    return this.M.near(w[0], w[1], w[2], this.N, most, who);
  }
  fixed(p: V3, most = Infinity): Near {
    return this.F.near(p[0], p[1], p[2], this.K, most);
  }
  /** 움직이는 동안 한 번이라도 점에서 r 안에 들어오는지 */
  comes(p: V3, r: number): boolean {
    const v = this.path.speed(p);
    for (let s = this.lo; ; ) {
      const { d, vague } = this.moved(p, s);
      // 거의 그만큼 떨어진 채 나란히 가는 것은 들어온 것으로 친다(잔걸음을 걷지 않게)
      if (d - vague < 1.02 * r) return true;
      if (s >= this.hi || !(v > 0)) return false;
      s = Math.min(this.hi, s + (d - vague - r) / v);
    }
  }
  /** 움직이는 동안 한 번이라도 r보다 멀어지는지 */
  leaves(p: V3, r: number): boolean {
    const v = this.path.speed(p);
    for (let s = this.lo; ; ) {
      const { d, vague } = this.moved(p, s);
      if (d + vague >= 0.98 * r) return true;
      if (s >= this.hi || !(v > 0)) return false;
      s = Math.min(this.hi, s + (r - d - vague) / v);
    }
  }
  /**
   * 겉에 대어 놓은 공이 들어 있다가 물리는 때들. fit은 한 번이라도 드는지.
   * miss는 물리지 않았지만 모자란 만큼(mm)이 most보다 작은 때들: 들어 있는 동안 좁아졌다 벌어진 것이 굵기보다 넓은 만큼, 들지 못하는 동안 벌어졌다 좁아진 것이 굵기에 모자란 만큼(+NEVER)
   */
  events(q: V3, n: V3, ways = this.ways, most = 0): { list: Event[]; fit: boolean; miss: Miss[] } {
    const { path, rIn, rOut, lo, hi } = this;
    const one = rIn === rOut;
    const [c, out] = [addScaled(q, n, rIn), addScaled(q, n, rOut)];
    const v = Math.max(path.speed(c), path.speed(out));
    const step = Math.max(0.04 * rIn, 2 * SKIM);
    let [least, when] = [Infinity, lo];
    let fit = false;
    /** 들 수 있는지 · 넣은 틈보다 좁은지, 어느 쪽이든 바뀔 때까지 갈 수 있는 길 */
    const look = (s: number): { free: boolean; tight: boolean; room: number; lack: number; over: number } => {
      const a = this.moved(c, s);
      const free = a.d + a.vague - rIn;
      const b = one ? a : this.moved(out, s);
      const tight = b.d - b.vague - rOut;
      if (free >= -SKIM && tight < least) [least, when] = [tight, s];
      fit ||= free >= -SKIM;
      return { free: free >= -SKIM, tight: tight < -SKIM, room: Math.min(Math.abs(free + SKIM), Math.abs(tight + SKIM)), lack: -free, over: tight };
    };
    /** 바뀐 자리를 좁힌다: 앞과 같은 마지막 자세와 바뀐 첫 자세 */
    const edge = (p: number, r: number, same: (x: ReturnType<typeof look>) => boolean): [number, number] => {
      for (let i = 0; i < 40 && Math.abs(r - p) * v > 1e-3; i++) {
        const m = (p + r) / 2;
        if (same(look(m))) p = m;
        else r = m;
      }
      return [p, r];
    };
    /** 같은 상태가 이어지는 토막들 */
    const runs: { from: number; to: number; free: boolean; tight: boolean; dips: Dip[] }[] = [];
    let now = look(lo);
    let from = lo;
    /** 이 토막에서 본 자세와 모자람: 들어 있으면 더 좁아질 것, 들지 못하면 더 벌어질 것 */
    let seen: [s: number, v: number][] = [[lo, now.free ? now.over : now.lack]];
    const stop = (to: number): void => {
      const { free, tight } = now;
      const l = free && tight ? [] : dips(seen, from === lo, to === hi, Math.max(most, step), (s) => (free ? look(s).over : look(s).lack));
      const same = (x: ReturnType<typeof look>): boolean => x.free === free && x.tight === tight;
      // 걸음보다 짧게 드는(또는 좁아지는) 동안은 걸음이 건너뛴다: 골의 바닥에서 상태가 다르면 그 동안을 따로 떼어 낸다(620차)
      let at = from;
      for (const d of l) {
        const x = look(d.from);
        if (same(x)) continue;
        const before = seen.findLast((q) => q[0] < d.from)?.[0] ?? from;
        const after = seen.find((q) => q[0] > d.from)?.[0] ?? to;
        const [p, r] = edge(before, d.from, same);
        const [p2, r2] = edge(after, d.from, same);
        runs.push({ from: at, to: p, free, tight, dips: [] }, { from: r, to: r2, free: x.free, tight: x.tight, dips: [] });
        at = p2;
      }
      runs.push({ from: at, to, free, tight, dips: l.filter((d) => d.v > SKIM && d.v < most) });
    };
    for (let s = lo; s < hi; ) {
      const to = v > 0 ? Math.min(hi, s + Math.max(now.room, step) / v) : hi;
      const next = look(to);
      if (next.free !== now.free || next.tight !== now.tight) {
        const was = now;
        const [p, r] = edge(s, to, (x) => x.free === was.free && x.tight === was.tight);
        stop(p);
        from = r;
        now = look(r);
        seen = [[r, now.free ? now.over : now.lack]];
        s = r;
        continue;
      }
      now = next;
      s = to;
      seen.push([s, now.free ? now.over : now.lack]);
    }
    stop(hi);
    const list: Event[] = [];
    const miss: Miss[] = [];
    const near = (l: readonly Dip[], kind: number): void => {
      for (const d of l) for (const way of [1, -1] as const) {
        // 들지 못하던 것이 들게 되면 그 자세의 앞뒤에서, 들어 있던 것이 닿게 되면 그 자세로 다가갈 때 물린다. 범위의 끝에서는 한쪽만
        const late = way > 0 === kind > 0;
        const s = late ? d.to : d.from;
        if (s === (late ? hi : lo) || ways === (way > 0 ? 'down' : 'up')) continue;
        miss.push({ way, s, short: kind + Math.max(0, d.v) });
      }
    };
    for (let i = 0; i < runs.length; i++) {
      if (!runs[i]!.free) {
        near(runs[i]!.dips.filter((d) => {
          const p = path.back(c, d.from);
          return !this.M.inside(p[0], p[1], p[2]);
        }), NEVER);
        continue;
      }
      let j = i;
      while (j + 1 < runs.length && runs[j + 1]!.free) j++;
      const win = runs.slice(i, j + 1);
      const [a, b] = [win[0]!.from, win[win.length - 1]!.to];
      // 살 속에 묻힌 점은 겉에서 멀어도 들어 있는 것이 아니다
      const mid = path.back(c, (a + b) / 2);
      if (!this.M.inside(mid[0], mid[1], mid[2])) {
        const up = win.find((x, k) => k > 0 && x.tight && !win[k - 1]!.tight);
        const down = win.findLast((x, k) => k + 1 < win.length && x.tight && !win[k + 1]!.tight);
        const put = (way: 1 | -1, s: number | null): void => {
          if (s !== null && ways !== (way > 0 ? 'down' : 'up')) list.push({ way, s, always: false, from: a, to: b });
        };
        put(1, up ? up.from : j + 1 < runs.length ? b : null);
        put(-1, down ? down.to : i > 0 ? a : null);
        // 들어 있는 동안 늘 넣은 틈보다 좁다
        if (!list.some((e) => e.from === a) && win.some((x) => x.tight)) list.push({ way: ways === 'down' ? -1 : 1, s: when, always: true, from: a, to: b });
        near(win.flatMap((x) => x.dips), 0);
      }
      i = j;
    }
    return { list, fit, miss };
  }
  /** 그 자세에서 공에 닿는 두 쪽이 마주 보는지. 보면 움직이는 쪽의 바디 */
  facing(q: V3, n: V3, s: number): { a: number; loose: boolean } | null {
    const m = this.meets(q, n, s);
    return m && m.face < FACING ? m : null;
  }
  /** 그 자세에서 공에 닿는 움직이는 쪽의 바디와, 두 쪽의 방향이 이루는 각의 cos. 넣은 틈만 한 공과 들어 있는 공이 저마다 다른 데에 닿으면 더 마주 보는 쪽 */
  private meets(q: V3, n: V3, s: number): Touch | null {
    const out = this.touched(q, n, s, this.rOut);
    if (this.rOut === this.rIn || (out && out.face < FACING)) return out;
    const own = this.touched(q, n, s, this.rIn);
    return out && own && out.face < own.face ? out : own;
  }
  private touched(q: V3, n: V3, s: number, r: number): Touch | null {
    const c = this.path.back(addScaled(q, n, r), s);
    const { x, y, z, t, d, vague } = this.M.near(c[0], c[1], c[2], this.N);
    // 넣은 틈보다 많이 좁은 자리에서는 그만한 공의 가운데가 움직이는 부품의 살 속일 수 있다: 거기서 겉으로 가는 쪽은 거꾸로다
    if (t < 0 || (d - vague < r - 4 * SKIM && this.M.inside(c[0], c[1], c[2]))) return null;
    const u = this.path.lean(d > 0 ? [(c[0] - x) / d, (c[1] - y) / d, (c[2] - z) / d] : [0, 0, 0], s);
    return { a: this.M.body[t]!, loose: this.M.loose(t), face: dot(u, n) };
  }
  /** 점 x에서 reach 안의 면마다 공을 댄 자리(구석에서는 여럿). 살 속이거나 다른 겉이 크게 막으면 뺀다 */
  seats(x: V3, reach: number): Seat[] {
    return this.F.about(x[0], x[1], x[2], reach).flatMap((k): Seat[] => {
      if (!(k.d > 1e-9)) return [];
      const q: V3 = [k.x, k.y, k.z];
      const n: V3 = [(x[0] - q[0]) / k.d, (x[1] - q[1]) / k.d, (x[2] - q[2]) / k.d];
      const c = addScaled(q, n, this.rIn);
      const w = this.fixed(c);
      const lack = this.rIn - w.d - w.vague;
      if (lack > this.rIn / 2 || this.F.inside(c[0], c[1], c[2])) return [];
      return [{ q, n, c, b: this.F.body[k.t]!, f: this.F.formOf(k.t), loose: this.F.loose(k.t), flush: this.F.flush(k.t, q, n), lack: lack > 2e-4 + 2 * (this.F.sagOf(k.t) + this.F.sagOf(w.t)) ? lack : 0, off: Math.abs(k.d - this.rIn) }];
    });
  }

  /** 공이 두 자리 사이를 곧게 오갈 수 있는지(가만히 있는 부품만 보고, 모서리를 돌 때 스치는 만큼은 봐준다) */
  between(a: V3, b: V3): boolean {
    const n = Math.max(2, Math.ceil(Math.hypot(...sub(b, a)) / (0.25 * this.rIn)));
    for (let i = 1; i < n; i++) if (this.fixed(addScaled(a, sub(b, a), i / n)).d < 0.97 * this.rIn) return false;
    return true;
  }

  /** 물리는 자리 모두 */
  spots(onStep: (part: number) => void): Spot[] {
    const { M, F, path, rIn, rOut, lo, hi, cell } = this;
    const out: Spot[] = [];
    /** 공이 든 칸(과 댄 바디) */
    const fits = new Set<string>();
    /** 갈리지 않은 칸: 물리지는 않았지만 칸 안의 다른 데서는 물릴 수 있는 것 */
    const close: Close[] = [];
    // 움직이는 부품이 지나는 데를 두른 상자
    const [min, max]: [V3, V3] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
    const put = (p: V3, by: number): void => {
      for (let k = 0; k < 3; k++) [min[k], max[k]] = [Math.min(min[k]!, p[k]! - by), Math.max(max[k]!, p[k]! + by)];
    };
    const n = path.kind === 'turn' ? Math.max(2, Math.ceil((hi - lo) / (TURN / 24))) : 1;
    for (let c = 0; c < 8; c++) {
      const p = [0, 1, 2].map((k) => (c & (1 << k) ? M.hi[k]! : M.lo[k]!)) as V3;
      // 호가 두 자세 사이에서 현의 밖으로 나가는 만큼
      const bulge = path.kind === 'turn' ? path.speed(p) * (1 - Math.cos((hi - lo) / n / 2)) : 0;
      for (let i = 0; i <= n; i++) put(path.go(p, lo + ((hi - lo) * i) / n), bulge);
    }
    const reach = 2 * rOut - rIn;
    const box0 = [0, 1, 2].map((k) => Math.max(min[k]! - reach, F.lo[k]! - rIn));
    const box1 = [0, 1, 2].map((k) => Math.min(max[k]! + reach, F.hi[k]! + rIn));
    if (box0.some((v, k) => !(v < box1[k]!))) return out;
    // 좌표축과 나란한 벽이 칸의 금에 꼭 놓이지 않게 조금 비켜 둔다
    const o = box0.map((v, k) => v - cell * (0.317 + 0.131 * k)) as V3;
    let size = cell;
    while (box1.some((v, k) => v - o[k]! > size)) size *= 2;
    const todo: { i: V3; size: number; w: number }[] = [{ i: [0, 0, 0], size, w: 1 }];
    let done = 0;
    while (todo.length) {
      const { i, size: h, w } = todo.pop()!;
      const x = [0, 1, 2].map((k) => o[k]! + (i[k]! + 0.5) * h) as V3;
      const e = (Math.sqrt(3) / 2) * h;
      const f = this.fixed(x, rIn + e + 1e-9);
      const off = f.t < 0 || f.d - f.vague > rIn + e || f.d + f.vague < rIn - e || !this.comes(x, rOut + (rOut - rIn) + e);
      if (off) {
        done += w;
        onStep(done);
        continue;
      }
      if (h > cell * 1.001) {
        for (let c = 0; c < 8; c++) todo.push({ i: [0, 1, 2].map((k) => i[k]! * 2 + ((c >> k) & 1)) as V3, size: h / 2, w: w / 8 });
        continue;
      }
      done += w;
      onStep(done);
      for (const s of this.seats(x, rIn + e)) this.judge(s, i.join(), h, e, out, close, fits);
    }
    // 갈리지 않은 덩이마다 가장 아슬아슬한 데에서 더 좁은 데로 내려가 본다. 이웃에 물리는 칸이 있으면 그 자리의 것이라 그만두되, 잠깐만 들 수 있어 칸마다 놓친 것은 그래도 본다
    const name = (k: string, x: Spot): string => `${k}|${x.f}|${x.e.way}`;
    const book = <T extends Spot>(l: readonly T[]): Map<string, T[]> => {
      const m = new Map<string, T[]>();
      for (const x of l) {
        const key = name(x.key, x);
        const had = m.get(key);
        if (had) had.push(x);
        else m.set(key, [x]);
      }
      return m;
    };
    const taken = book(out);
    const left = book(close);
    for (const x of close) {
      const near = around(x.key);
      /** 그 무렵의 것. 무는 쪽을 모르면(a < 0) 어느 것이든 */
      const soon = (y: Spot): boolean => (x.a < 0 || x.a === y.a) && this.soon(x, y.e.s);
      if (near.some((k) => taken.get(name(k, x))?.some(soon)) || (x.short >= 2 * NEVER && near.some((k) => fits.has(`${k}|${x.f}`))) || near.some((k) => left.get(name(k, x))?.some((y) => {
        const by = y.short - x.short;
        // 꼭 같으면(곧은 모서리를 따라) 하나만
        return y !== x && (by < -1e-6 || (by < 1e-6 && k < x.key)) && soon(y);
      }))) continue;
      // 내려가서 찾은 자리는 떠난 칸이 아니라 닿은 데의 칸에: 먼 씨앗 둘이 한 데로 모이면 한 자리다
      for (const y of this.descend(x)) out.push({ ...y, key: y.c.map((v, k) => Math.floor((v - o[k]!) / cell)).join() });
    }
    return out;
  }
  /** x의 그때와 같은 때인지: 그 사이에 공의 반지름만큼도 움직이지 않는다 */
  private soon(x: Spot, s: number): boolean {
    return Math.abs(s - x.e.s) * this.path.speed(x.c) <= 4 * this.cell;
  }
  /** x와 같은 두 부품에 같은 쪽으로 물리면 그 자리(넓이는 세지 않는다) */
  private alike(x: Spot, s: Seat): Spot[] {
    if (s.b !== x.b || s.lack) return [];
    return this.events(s.q, s.n).list.flatMap((e): Spot[] => {
      if (e.way !== x.e.way || e.always !== x.e.always) return [];
      const m = this.facing(s.q, s.n, e.s);
      return m && m.a === x.a ? [{ ...s, key: x.key, a: m.a, e, loose: s.loose || m.loose, area: 0 }] : [];
    });
  }
  /** 몇 칸뿐인 작은 데는 그 둘레를 칸의 1/4로 다시 훑는다: 끝이 좁은 귀라 한 점에서 더듬어서는 처음 자세와 가장 좁은 데에 닿지 못한다 */
  dense(l: readonly Spot[]): Spot[] {
    if (l.length > 8) return [...l];
    return [...l, ...l.flatMap((x) => this.comb(x, this.cell / 4))];
  }
  /** x의 둘레에서 cost가 가장 작은, 같은 두 부품에 같은 쪽으로 물리는 자리를 겉을 따라 찾아간다 */
  private around<T extends { cost: number }>(x: Spot, cost: (y: Spot, best: number) => T | null): { y: Spot; got: T } | null {
    const own = cost(x, Infinity);
    if (!own) return null;
    let best = { y: x, got: own };
    for (let step = this.cell; step > this.cell / 40; ) {
      let moved = false;
      for (const s of this.ringed(best.y, step)) for (const y of this.alike(x, s)) {
        const got = cost(y, best.got.cost);
        if (!got || got.cost >= best.got.cost - 1e-6) continue;
        best = { y, got };
        moved = true;
      }
      if (!moved) step /= 2;
    }
    return best;
  }
  /** 물리기 시작하는 자세를 틈이 꼭 그 굵기인 때로: 셈은 SKIM만큼 파고든 때를 찾는다 */
  exact({ q, n, e }: Spot): number {
    const v = Math.max(1e-9, this.path.speed(addScaled(q, n, this.rOut)));
    const off = (r: number, s: number): number => this.moved(addScaled(q, n, r), s).d - r;
    if (e.always) return e.s;
    // 두 굵기 가운데 그때 닿은 것
    const r = Math.abs(off(this.rOut, e.s)) <= Math.abs(off(this.rIn, e.s)) ? this.rOut : this.rIn;
    for (let by = SKIM / v; by < (100 * SKIM) / v; by *= 2) {
      let a = Math.min(this.hi, Math.max(this.lo, e.s - e.way * by));
      if (off(r, a) < 0) continue;
      let b = e.s;
      for (let i = 0; i < 40; i++) {
        const m = (a + b) / 2;
        if (off(r, m) >= 0) a = m;
        else b = m;
      }
      return a;
    }
    return e.s;
  }
  /** 이 자리들의 둘레에서 가장 이른(k > 0) · 늦은(k < 0) 자세에 물리는 자리 */
  sharpen(l: readonly Spot[], k: 1 | -1, small: boolean): Spot {
    let best = starts(l, (x) => x.e.s * k, 2 * this.cell).map((x) => this.around(x, (y) => ({ cost: y.e.s * k }))!.y).reduce((p, x) => ((x.e.s - p.e.s) * k < 0 ? x : p));
    // 좁은 띠에서는 가장 이른 데가 뾰족한 끝에 있고, 정한 방향으로 더듬으면 띠의 옆에 걸린다(620차). 둘레를 칸의 1/16로 훑어 더 나은 데로 옮기기를 더 나은 데가 없을 때까지
    const hair = 1e-3 / Math.max(1e-9, this.path.speed(best.c));
    for (let i = 0; small && i < 12; i++) {
      const next = this.comb(best, this.cell / 16).reduce((p, x) => ((x.e.s - p.e.s) * k < 0 ? x : p), best);
      if (Math.abs(next.e.s - best.e.s) < hair) break;
      best = next;
    }
    return best;
  }
  /** x의 둘레 열셋 × 열셋 자리 가운데, 같은 두 부품에 같은 쪽으로 물리는 것. 모서리에 댄 공은 두 면 가운데 어느 쪽의 것으로도 나오므로, 면이 아니라 자리가 이어지는지로 본다 */
  private comb(x: Spot, h: number): Spot[] {
    const u = normalize(cross(x.n, Math.abs(x.n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
    const v = cross(x.n, u);
    const out: Spot[] = [];
    for (let i = -6; i <= 6; i++) for (let j = -6; j <= 6; j++) {
      if (!i && !j) continue;
      const p = addScaled(addScaled(x.c, u, i * h), v, j * h);
      out.push(...this.seats(p, this.rIn + 2 * this.cell).filter((s) => Math.hypot(...sub(s.c, p)) < 2 * h).flatMap((s) => this.alike(x, s)));
    }
    return out;
  }
  /** 물린 뒤 그쪽으로 끝까지 가는 동안(들어 있는 동안부터) 그 자리의 가장 좁은 틈. who는 어느 움직이는 바디까지인지 */
  narrow(x: Spot, best: number, eps: number, who: number): { cost: number; d: number; s: number } | null {
    const { way, from, to } = x.e;
    const got = this.least(x.q, way > 0 ? from : this.lo, way > 0 ? this.hi : to, best, eps, who);
    return got && { ...got, cost: got.d };
  }
  /** 그 둘레에서 더 좁아지는 자리 */
  tighten(x: Spot, who: number): { x: Spot; d: number; s: number } {
    const fine = this.cell / 50;
    const { y, got } = this.around(x, (z, best) => this.narrow(z, best - fine, fine, who))!;
    const by = (2 * fine) / Math.max(1e-9, this.path.speed(y.q));
    const last = this.least(y.q, Math.max(this.lo, got.s - by), Math.min(this.hi, got.s + by), got.d, 1e-3, who) ?? got;
    return { x: y, d: last.d, s: last.s };
  }
  /** 겉을 따라 step만큼 옮긴 자리들. 물리는 데의 끝은 두 금이 만나는 좁은 귀일 때가 많아 방향을 열여섯으로 본다 */
  private ringed({ n, c, f }: Seat, step: number, many = 16): Seat[] {
    const u = normalize(cross(n, Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
    const v = cross(n, u);
    const out: Seat[] = [];
    for (let k = 0; k < many; k++) {
      const x = addScaled(addScaled(c, u, step * Math.cos((2 * k * Math.PI) / many)), v, step * Math.sin((2 * k * Math.PI) / many));
      // 같은 면의 것이 있으면 그것만: 구석에서 옆 벽으로 옮겨 가지 않게
      const all = this.seats(x, this.rIn + step);
      const own = all.filter((s) => s.f === f);
      out.push(...(own.length ? own : all.slice(0, 1)));
    }
    return out;
  }
  /** 칸 하나의 자리 하나: 물리면 out에, 물리지 않은 때마다 칸 안의 다른 데서는 물릴 수 있으면 close에 */
  private judge(s: Seat, key: string, h: number, e: number, out: Spot[], close: Close[], fits: Set<string>): void {
    const at = (way: 1 | -1, when: number): Event => ({ way, s: when, always: false, from: this.lo, to: this.hi });
    if (s.lack) {
      // 공보다 조금 넓은 통 속처럼, 공이 드는 데가 칸보다 좁으면 어느 칸에서도 들지 않는다
      if (s.lack < 2 * e) close.push({ ...s, key, a: -1, e: at(1, this.lo), area: 0, short: 2 * NEVER + s.lack });
      return;
    }
    fits.add(`${key}|${s.f}`);
    const wide = Math.abs(s.n[0]) + Math.abs(s.n[1]) + Math.abs(s.n[2]);
    const most = 2 * e * (this.rOut / this.rIn);
    const { list, fit, miss } = this.events(s.q, s.n, this.ways, most);
    for (const ev of list) {
      const m = this.meets(s.q, s.n, ev.s);
      if (m && m.face < FACING) out.push({ ...s, key, a: m.a, e: ev, loose: s.loose || m.loose, area: s.off <= (h / 2) * wide && s.flush ? (h * h) / wide : 0 });
      else if (lacks(this.aside(m)) < most) close.push({ ...s, key, a: -1, e: ev, area: 0, short: this.aside(m) });
    }
    (fit ? this.some : this.never).push(s);
    for (const m of miss) {
      // 한 번도 들지 못한 자리를 막은 쪽은 무는 쪽과 다를 수 있다(움직이는 창의 옆벽에 걸려 들지 못함)
      const a = m.short >= NEVER ? -1 : this.facing(s.q, s.n, m.s)?.a;
      if (a !== undefined) close.push({ ...s, key, a, e: at(m.way, m.s), area: 0, short: m.short });
    }
  }
  /** 공이 한 번도 들지 못한 자리와 그 밖의 자리(다른 겉이 막은 것은 뺀다) */
  private readonly never: Seat[] = [];
  private readonly some: Seat[] = [];
  /**
   * 범위 안에서 벌어졌다 좁아졌다 하지만 굵기만큼은 한 번도 벌어지지 않는 짝과, 가장 벌어질 때의 높이. 일곱 자세에서 겉의 위쪽으로 잰다.
   * 늘 맞닿은 끼움과 축, 나란히 미끄러지는 것은 높이가 바뀌지 않아 들지 않는다
   */
  narrows(): { a: number; b: number; gap: number }[] {
    const d = 2 * this.rIn;
    const out = new Map<string, { a: number; b: number; gap: number }>();
    for (const { q, n, b, flush } of this.never) {
      if (!flush) continue;
      let [least, most, a] = [Infinity, -Infinity, -1];
      for (let i = 0; i <= 6; i++) {
        const s = this.lo + ((this.hi - this.lo) * i) / 6;
        const p = this.path.back(q, s);
        const m = this.M.near(p[0], p[1], p[2], this.N);
        const h = dot(this.path.lean([m.x - p[0], m.y - p[1], m.z - p[2]], s), n);
        // 어느 자세에서 위가 비는 자리는 좁은 데가 아니다(옆으로 비켜나는 것)
        if (m.t < 0 || (m.d > SKIM && h < m.d / 2)) {
          most = Infinity;
          break;
        }
        least = Math.min(least, h);
        if (h > most) [most, a] = [h, this.M.body[m.t]!];
      }
      if (!(most < d && most - least > 0.1 * d)) continue;
      const had = out.get(`${a}|${b}`);
      if (!had || most > had.gap) out.set(`${a}|${b}`, { a, b, gap: most });
    }
    // 한쪽으로만 움직일 때, 거꾸로 가면 다른 데서 물리는 짝은 굵기보다 벌어지는 것이라 범위는 넉넉하다(경첩 바로 곁은 어느 자세에서도 좁다)
    if (this.ways !== 'both') for (const s of out.size ? this.some : []) {
      for (const e of this.events(s.q, s.n, 'both').list) out.delete(`${this.facing(s.q, s.n, e.s)?.a}|${s.b}`);
    }
    return [...out.values()];
  }
  /** 닿기는 하는데 마주 보지 않는 때의 모자람: 공이 그만큼 굴러가면 마주 본다 */
  private aside(m: Touch | null): number {
    return ASIDE + this.rIn * Math.max(0, (m?.face ?? 1) - FACING);
  }
  /** 그 자리에서 x의 때와 쪽에 물리면 그 자리, 아니면 모자람과 그 자세. 딴 때나 딴 쪽에 물리는 것은 also에 */
  private short(x: Close, s: Seat, also: Spot[]): Spot | { short: number; s: number } {
    if (s.lack) return { short: 2 * NEVER + s.lack, s: x.e.s };
    const { list, miss } = this.events(s.q, s.n, this.ways, 3 * this.cell);
    /** 쪽도 때도 모르는 것(다른 겉이 막아 셈하지 못한 자리)은 무엇이든 */
    const any = x.short >= 2 * NEVER;
    const mine = (way: number, t: number): boolean => any || (way === x.e.way && this.soon(x, t));
    let best = { short: 3 * NEVER, s: x.e.s };
    const put = (short: number, t: number): void => {
      if (short < best.short) best = { short, s: t };
    };
    for (const e of list) {
      const m = this.meets(s.q, s.n, e.s);
      if (m && m.face < FACING) {
        const y: Spot = { ...s, key: x.key, a: m.a, e, loose: s.loose || m.loose, area: 0 };
        if (mine(e.way, e.s)) return y;
        if (!also.length) also.push(y);
      } else if (mine(e.way, e.s)) put(this.aside(m), e.s);
    }
    for (const m of miss) if (mine(m.way, m.s)) put(m.short, m.s);
    return best;
  }
  /** 겉을 따라 더 좁은 데로 내려가며, 물릴 뻔한 그때에 물리는 자리를 찾는다 */
  private descend(seed: Close): Spot[] {
    const also: Spot[] = [];
    // 먼저 씨앗에서: 더듬기는 스치기만 하는 데를 더 나은 데로 쳐, 그 반대쪽에 낀 띠를 지나친다
    const got = this.squeeze(seed, also) ?? this.grope(seed, also);
    return got ? [got] : also;
  }
  /** 옮긴 자리의 것으로: 쪽은 그대로, 때는 그 자리의 것 */
  private moveTo(x: Close, s: Seat, got: { short: number; s: number }): Close {
    return { ...x, ...s, e: { ...x.e, s: got.s }, short: got.short };
  }
  private grope(seed: Close, also: Spot[]): Spot | null {
    let best = seed;
    // 다른 겉이 막은 자리는 막은 쪽에서 모자란 만큼 물러나며 공이 드는 데로: 좁은 통 속에서는 더듬어서 닿지 못한다
    for (let i = 0; i < 60 && best.lack; i++) {
      const w = this.fixed(best.c);
      if (!(w.d > 1e-9)) break;
      const c = best.c;
      const away: V3 = [(c[0] - w.x) / w.d, (c[1] - w.y) / w.d, (c[2] - w.z) / w.d];
      const next = this.seats(addScaled(c, away, 1.05 * best.lack), this.rIn + 2 * best.lack).find((s) => s.f === seed.f);
      if (!next) break;
      const got = this.short(best, next, also);
      if ('key' in got) return got;
      best = this.moveTo(best, next, got);
    }
    if (best.short > seed.short) best = seed;
    for (let step = this.cell; step > SKIM; ) {
      let next: Close | null = null;
      for (const s of this.ringed(best, step, 8)) {
        // 옆 부품의 겉으로 옮겨 가면 그 부품의 자리를 찾은 것이라, 이 부품의 것은 놓친다
        if (s.b !== seed.b) continue;
        const got = this.short(best, s, also);
        if ('key' in got) return got;
        // 걸음에 견줘 거의 나아지지 않는 것은 나아진 것으로 치지 않는다(평평한 데를 끝없이 기지 않게)
        if (got.short < (next ?? best).short - (next ? 1e-6 : 0.05 * step)) next = this.moveTo(best, s, got);
      }
      if (next) best = next;
      else if (lacks(best.short) > 8 * step) break; // 남은 걸음으로는 닿지 못한다
      else step /= 2;
    }
    return null;
  }
  /**
   * 두 조건 사이에 낀 좁은 띠로: 한쪽은 공이 들지 못하고 다른 쪽은 마주 보지 않으면, 정한 방향으로 더듬는 것은 띠의 모서리에 걸린다.
   * 못 미치는 조건의 기울기를 재어 모자란 만큼만 옮기기를 번갈아 한다(볼록한 두 데의 겹친 데로 모인다)
   */
  private squeeze(x: Close, also: Spot[]): Spot | null {
    let at = x;
    const small = this.cell / 40;
    for (let i = 0; i < 24; i++) {
      const lack = lacks(at.short);
      const kind = Math.floor(at.short / ASIDE);
      if (!(lack < 2 * this.cell) || Math.hypot(...sub(at.c, x.c)) > 3 * this.cell) return null;
      const g: V3 = [0, 0, 0];
      let wide = 0;
      for (const s of this.ringed(at, small, 8)) {
        // 모서리에 댄 공은 두 면 가운데 어느 쪽의 것으로도 나온다: 면이 아니라 자리가 이어지는지로 본다
        if (s.b !== x.b || Math.hypot(...sub(s.c, at.c)) > 3 * small) continue;
        const got = this.short(at, s, also);
        if ('key' in got) return got;
        if (Math.floor(got.short / ASIDE) !== kind) continue;
        const d = sub(s.c, at.c);
        for (let k = 0; k < 3; k++) g[k] = g[k]! + (got.short - at.short) * d[k]!;
        wide += dot(d, d) / 2;
      }
      const steep = Math.hypot(...g) / (wide || 1);
      if (!(steep > 0.02)) return null;
      const go = Math.min((1.03 * lack + 2 * SKIM) / steep, 1.5 * this.cell);
      const to = addScaled(at.c, normalize(g), -go);
      const far = (s: Seat): number => Math.hypot(...sub(s.c, to));
      const next = this.seats(to, this.rIn + go).reduce<Seat | null>((m, s) => (s.b === x.b && far(s) <= (m ? far(m) : go) ? s : m), null);
      if (!next) return null;
      const got = this.short(at, next, also);
      if ('key' in got) return got;
      at = this.moveTo(at, next, got);
    }
    return null;
  }

  /** 겉의 점 q에서 움직이는 부품까지의 가장 짧은 거리를 [a, b]에서 찾는다. best보다 eps 넘게 짧을 수 없는 데는 보지 않는다. 더 짧은 것이 없으면 null */
  least(q: V3, a: number, b: number, best: number, eps: number, who = 0): { d: number; s: number } | null {
    const v = this.path.speed(q);
    let got: { d: number; s: number } | null = null;
    const look = (s: number): number => {
      const { d, vague } = this.moved(q, s, Infinity, who);
      if (d - vague < best - 1e-9) {
        best = Math.max(0, d - vague);
        got = { d: best, s };
      }
      return d - vague;
    };
    // 끝까지 다가가기만 하는 것이 많다: 두 끝부터
    look(a);
    look(b);
    const todo: [number, number][] = [[a, b]];
    while (todo.length) {
      const [p, r] = todo.pop()!;
      const m = (p + r) / 2;
      const d = look(m);
      const half = ((r - p) / 2) * v;
      if (half < eps || d - half >= best - eps) continue;
      todo.push([m, r], [p, m]);
    }
    return got;
  }
}
/** 칸의 이웃 스물일곱(제 자신까지) */
function around(key: string): string[] {
  const [i, j, k] = key.split(',').map(Number) as V3;
  const out: string[] = [];
  for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) out.push(`${i + a},${j + b},${k + c}`);
  return out;
}

export function findPinches(ask: PinchAsk, onProgress: (done: number, total: number) => void = () => {}): PinchAnswer {
  const { shapes, moving, mm, motion, girths } = ask;
  const turn = motion.kind === 'turn';
  const unit = turn ? 1 : mm;
  const o = scale(motion.o, mm);
  const all = shapes.map((_, i) => i);
  // 좌표는 축의 점에서 잰다: 원점에서 먼 모형에서도 짧은 수의 나무가 무디지 않게
  const M = new Skin(shapes, all.slice(0, moving), mm, o);
  const F = new Skin(shapes, all.slice(moving), mm, o);
  const answer: PinchAnswer = { list: [], cells: [], unread: all.filter((i) => !shapes[i]), narrow: [] };
  if (!M.n || !F.n) return answer;
  const path = new Path(motion.kind, [0, 0, 0], motion.a);
  const [lo, hi] = [ask.from * unit, ask.to * unit];
  const world = (p: V3): V3 => [(p[0] + o[0]) / mm, (p[1] + o[1]) / mm, (p[2] + o[2]) / mm];
  const size = Math.hypot(...M.hi.map((v, k) => v - M.lo[k]!));
  girths.forEach((g, girth) => {
    // 칸은 공의 반지름의 1/4이고, 부품이 아주 크면 1/2까지만 키운다(칸에서 갈리지 않는 좁은 데는 따로 내려가 본다)
    const S = new Search(M, F, path, lo, hi, ask.way, g, size / 600);
    const tell = (part: number): void => onProgress((girth + part) / girths.length, 1);
    answer.cells.push(S.cell / mm);
    const spots = S.spots((part) => tell(0.8 * part));
    const groups = gather(S, spots);
    const doors = new Doors(S);
    groups.forEach((l, i) => {
      tell(0.8 + (0.2 * i) / groups.length);
      answer.list.push(placeOf(S, doors, l, girth, unit, mm, world));
    });
    const met = new Set(answer.list.flatMap((x) => (x.girth === girth ? [`${x.a}|${x.b}`] : [])));
    for (const x of S.narrows()) if (!met.has(`${x.a}|${x.b}`)) answer.narrow.push({ girth, a: x.a, b: x.b, gap: x.gap / mm });
  });
  const rank: Record<Entry, number> = { yes: 0, maybe: 1, no: 2 };
  answer.list.sort((p, q) => p.girth - q.girth || rank[p.entry] - rank[q.entry] || q.area - p.area);
  onProgress(1, 1);
  return answer;
}

/** cost가 가장 작은 것과, 그것들에서 apart보다 떨어진 다음 것들(most개까지) */
function starts<T extends Spot>(l: readonly T[], cost: (x: T) => number, apart: number, most = 3): T[] {
  const out: T[] = [];
  const left = [...l].sort((p, q) => cost(p) - cost(q));
  for (const x of left) {
    if (out.length === most) break;
    if (out.every((y) => Math.hypot(...sub(x.c, y.c)) > apart)) out.push(x);
  }
  return out;
}
/**
 * 같은 두 부품 사이에서 같은 쪽으로 물리는 자리들을 한 데로 묶는다. 이웃한 칸끼리 잇고, 떨어진 덩이는 공의 반지름쯤 안에 있고 공이 그 사이를 곧게 오갈 수 있을 때만 더 잇는다:
 * 가깝기만 한 것을 이으면 창이 굵기보다 좁은 뚜껑의 위와 아래가 한 자리가 되어, 들어올 수 없는 데를 들어올 수 있다고 한다
 */
function gather(S: Search, spots: readonly Spot[]): Spot[][] {
  const name = (x: Spot): string => `${x.a}|${x.b}|${x.e.way}|${x.e.always}`;
  const big = (key: string): string => key.split(',').map((v) => Math.floor(Number(v) / 4)).join();
  /** 덩이의 번호: 이으면 작은 쪽으로 */
  const root = spots.map((_, i) => i);
  const top = (i: number): number => {
    let r = i;
    while (root[r] !== r) r = root[r]!;
    for (let k = i; root[k] !== r; ) [k, root[k]] = [root[k]!, r];
    return r;
  };
  const join = (near: (key: string) => string, ok: (x: Spot, y: Spot) => boolean): void => {
    const at = new Map<string, number[]>();
    spots.forEach((x, i) => {
      const key = `${near(x.key)}|${name(x)}`;
      const l = at.get(key);
      if (l) l.push(i);
      else at.set(key, [i]);
    });
    const tried = new Map<string, number>();
    spots.forEach((x, i) => {
      for (const key of around(near(x.key))) for (const j of at.get(`${key}|${name(x)}`) ?? []) {
        const [p, q] = [top(i), top(j)];
        if (p === q) continue;
        const pair = `${Math.min(p, q)}|${Math.max(p, q)}`;
        const many = tried.get(pair) ?? 0;
        if (many > 60) continue;
        tried.set(pair, many + 1);
        if (ok(x, spots[j]!)) root[Math.max(p, q)] = Math.min(p, q);
      }
    });
  };
  join((k) => k, () => true);
  join(big, (x, y) => S.between(x.c, y.c));
  const out = new Map<number, Spot[]>();
  spots.forEach((x, i) => {
    const r = top(i);
    const l = out.get(r);
    if (l) l.push(x);
    else out.set(r, [x]);
  });
  return [...out.values()];
}

function placeOf(S: Search, doors: Doors, found: readonly Spot[], girth: number, unit: number, mm: number, world: (p: V3) => V3): Pinch {
  const l = S.dense(found);
  const { way, always } = l[0]!.e;
  const tiny = found.length <= 24;
  const [start, stop] = [S.sharpen(l, way, tiny), S.sharpen(l, way > 0 ? -1 : 1, tiny)];
  const [first, last] = [S.exact(start), S.exact(stop)];
  // 가장 좁은 틈: 몇 자리를 먼저 보고 나머지는 더 좁을 수 있는 것만. 그 둘레는 칸보다 잘게
  const step = Math.max(1, Math.floor(l.length / 7));
  const order = [start, stop, ...l.filter((_, i) => i % step === 0), ...l.filter((_, i) => i % step !== 0)];
  /** who까지의 가장 좁은 틈과 그 자리. most보다 좁은 것이 없으면 null */
  const tight = (who: number, most = Infinity): { x: Spot; d: number; s: number } | null => {
    const some: { x: Spot; d: number }[] = [];
    let top = most;
    for (const x of order) {
      // 칸 하나 안에서 더 좁아질 수 있는 것까지는 남겨 둔다
      const got = S.narrow(x, top + S.cell, S.cell / 10, who);
      if (!got) continue;
      some.push({ x, d: got.d });
      top = Math.min(top, got.d);
    }
    const best = starts(some.filter((x) => x.d <= top + S.cell).map((x) => ({ ...x.x, gap: x.d })), (x) => x.gap, S.cell, 6).map((x) => S.tighten(x, who)).reduce<{ x: Spot; d: number; s: number } | null>((p, x) => (p && p.d <= x.d ? p : x), null);
    return best && best.d < most ? best : null;
  };
  // 이 줄의 두 부품 사이의 틈이다. 곁의 다른 움직이는 부품이 더 좁아지면 따로 말한다(621차 — 레버와 판의 10 mm를 곁의 부품까지의 6 mm로 적었다)
  const mine = l[0]!.a + 1;
  const { x: spot, d: gap, s: when } = tight(mine)!;
  const w = S.path.back(spot.q, when);
  const m = S.M.near(w[0], w[1], w[2], fresh(), Infinity, mine);
  const other = S.M.many > 1 && gap > SKIM ? tight(-mine, gap - SKIM) : null;
  const by = other && ((c): number => S.M.body[S.M.near(c[0], c[1], c[2], fresh(), Infinity, -mine).t]!)(S.path.back(other.x.q, other.s));
  // 이 데의 어디든 가장 벌어질 때: 늘 막으려면 그때도 막혀 있어야 한다. 가장자리의 비스듬한 거리는 틈이 아니라, 가장 좁을 때 바로 마주 보던 자리들만(없으면 모두)
  const few = Math.max(1, Math.floor(l.length / 150));
  const all = [spot, start, stop, ...l.filter((_, i) => i % few === 0)];
  const core = all.filter((x) => {
    const c = S.path.back(x.q, when);
    const k = S.M.near(c[0], c[1], c[2], fresh(), Infinity, mine);
    return k.d < 1e-6 || Math.abs(dot(S.path.lean([k.x - c[0], k.y - c[1], k.z - c[2]], when), x.n)) > 0.995 * k.d;
  });
  let wide = 0;
  for (const x of core.length ? core : all) for (let i = 0; i <= 12; i++) wide = Math.max(wide, S.moved(x.q, S.lo + ((S.hi - S.lo) * i) / 12, Infinity, mine).d);
  const spots = new Float32Array(l.length * 7);
  l.forEach((x, i) => {
    spots.set(world(x.q), i * 7);
    spots.set(x.n, i * 7 + 3);
    spots[i * 7 + 6] = ((x.flush ? 0.48 : 0.16) * S.cell) / mm;
  });
  const { entry, deep, seen } = doors.of(l, spot);
  return {
    girth, a: l[0]!.a, b: l[0]!.b, way, first: first / unit, last: last / unit, ...(always ? { always: true as const } : {}), gap: gap / mm, at: when / unit, q: world(spot.q), p: world(S.path.go([m.x, m.y, m.z], when)), wide: wide / mm, ...(other ? { beside: { a: by!, gap: other.d / mm, at: other.s / unit } } : {}),
    ball: world(start.c), area: l.reduce((n, x) => n + x.area, 0) / mm ** 2, entry, deep: deep === null ? null : deep / mm, seen: seen === null ? null : seen / unit, ...(l.some((x) => x.loose) ? { approx: true as const } : {}), spots,
  };
}

// ───────────────────────── 밖에서 들어오는 길 ─────────────────────────

/** 볼록한 껍질을 어림할 방향 열셋 */
const SIDES: readonly V3[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 1, 0], [1, -1, 0], [1, 0, 1], [1, 0, -1], [0, 1, 1], [0, 1, -1], [1, 1, 1], [1, 1, -1], [1, -1, 1], [-1, 1, 1]].map((v) => normalize(v as V3));
/** 칸을 몇 번까지 살펴보고 모른다고 할지 */
const LOOKS = 40000;
/** 칸 하나. mark: 1 지나감 · 0 막힘 · 2 갈림(가장 작은 칸) · 3 나눔 · −1 아직 보지 않음 · 4 상자의 밖(아무것도 없다) */
interface Cell {
  x: V3;
  h: number;
  mark: -1 | 0 | 1 | 2 | 3 | 4;
  kids: Cell[] | null;
}
/** 점들에서 여기까지 온 길의 한 걸음 */
interface Step {
  d: number;
  cell: Cell;
  was: Step | null;
  root: { p: V3; trail: V3[] };
}
/** 온 부품을 두른 칸을 그때그때 나누며 공이 지나갈 수 있는 칸을 잇는다 */
class Rooms {
  private readonly top: Cell;
  looks = 0;
  constructor(o: V3, size: number, private readonly least: number, private readonly test: (x: V3, e: number) => 0 | 1 | 2) {
    this.top = { x: o.map((v) => v + size / 2) as V3, h: size, mark: -1, kids: null };
  }
  /** 점이 든, 더 나누지 않는 칸 */
  at(p: V3): Cell {
    let c = this.top;
    if (p.some((v, k) => Math.abs(v - c.x[k]!) >= c.h / 2)) return { x: [...p], h: 0, mark: 4, kids: null };
    for (;;) {
      if (c.mark < 0) {
        this.looks++;
        const got = this.test(c.x, (Math.sqrt(3) / 2) * c.h);
        c.mark = got === 2 && c.h / 2 >= this.least ? 3 : got;
      }
      if (c.mark !== 3) return c;
      const { x, h } = c;
      c.kids ??= Array.from({ length: 8 }, (_, i): Cell => ({ x: [x[0] + (i & 1 ? h : -h) / 4, x[1] + (i & 2 ? h : -h) / 4, x[2] + (i & 4 ? h : -h) / 4], h: h / 2, mark: -1, kids: null }));
      c = c.kids[(p[0] >= x[0] ? 1 : 0) + (p[1] >= x[1] ? 2 : 0) + (p[2] >= x[2] ? 4 : 0)]!;
    }
  }
  /** from의 점들에서 지나갈 수 있는 칸(loose면 갈리는 칸까지)을 이어 밖에 닿는 가장 짧은 길. 칸이 모자라 그만두었으면 undefined */
  way(from: readonly { p: V3; trail: V3[]; long: number }[], loose: boolean, out: (x: V3) => boolean): V3[] | null | undefined {
    const start = this.looks;
    const ok = (c: Cell): boolean => c.mark === 1 || c.mark === 4 || (loose && c.mark === 2);
    const heap: Step[] = [];
    const push = (v: Step): void => {
      let i = heap.push(v) - 1;
      while (i > 0 && heap[(i - 1) >> 1]!.d > v.d) {
        heap[i] = heap[(i - 1) >> 1]!;
        i = (i - 1) >> 1;
      }
      heap[i] = v;
    };
    const pop = (): Step => {
      const first = heap[0]!;
      const v = heap.pop()!;
      if (!heap.length) return first;
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= heap.length) break;
        if (c + 1 < heap.length && heap[c + 1]!.d < heap[c]!.d) c++;
        if (heap[c]!.d >= v.d) break;
        heap[i] = heap[c]!;
        i = c;
      }
      heap[i] = v;
      return first;
    };
    const done = new Set<Cell>();
    for (const root of from) {
      const cell = this.at(root.p);
      if (ok(cell)) push({ d: root.long, cell, was: null, root });
    }
    const go = (v: Step, q: Cell): void => {
      if (ok(q) && !done.has(q)) push({ d: v.d + Math.hypot(q.x[0] - v.cell.x[0], q.x[1] - v.cell.x[1], q.x[2] - v.cell.x[2]), cell: q, was: v, root: v.root });
    };
    /** 면의 그 네모 너머의 칸들: 이쪽보다 작으면 네모를 넷으로 나눠 다시 */
    const over = (v: Step, u: V3, k: number, rect: number): void => {
      const q = this.at(u);
      if (q.mark === 4 || q.h >= rect * 0.999) return go(v, q);
      const [a, b] = [(k + 1) % 3, (k + 2) % 3];
      for (const s of [-1, 1]) for (const t of [-1, 1]) {
        const w: V3 = [...u];
        w[a] = w[a]! + (s * rect) / 4;
        w[b] = w[b]! + (t * rect) / 4;
        over(v, w, k, rect / 2);
      }
    };
    while (heap.length) {
      const v = pop();
      const { cell: c } = v;
      if (done.has(c)) continue;
      done.add(c);
      if (c.mark === 4 || out(c.x)) {
        const back: V3[] = [];
        for (let w: Step | null = v; w; w = w.was) back.unshift(w.cell.x);
        return [...v.root.trail, v.root.p, ...back];
      }
      if (this.looks - start > LOOKS) return undefined;
      for (let k = 0; k < 3; k++) for (const s of [-1, 1]) {
        const u: V3 = [...c.x];
        u[k] = u[k]! + s * (c.h / 2) * (1 + 1e-9) + s * 1e-9 * this.top.h;
        over(v, u, k, c.h);
      }
    }
    return null;
  }
}

class Doors {
  private readonly memo = new Map<string, { rooms: Rooms; out: (x: V3) => boolean }>();
  private readonly o: V3;
  private readonly size: number;
  constructor(private readonly S: Search) {
    const { M, F, path, lo, hi } = S;
    const [min, max]: [V3, V3] = [[...F.lo], [...F.hi]];
    const put = (p: V3, by: number): void => {
      for (let k = 0; k < 3; k++) [min[k], max[k]] = [Math.min(min[k]!, p[k]! - by), Math.max(max[k]!, p[k]! + by)];
    };
    for (let c = 0; c < 8; c++) {
      const p = [0, 1, 2].map((k) => (c & (1 << k) ? M.hi[k]! : M.lo[k]!)) as V3;
      const bulge = path.kind === 'turn' ? path.speed(p) * (1 - Math.cos((hi - lo) / 48)) : 0;
      for (let i = 0; i <= 24; i++) put(path.go(p, lo + ((hi - lo) * i) / 24), bulge);
    }
    const air = 3 * S.rIn;
    this.size = Math.max(...max.map((v, k) => v - min[k]!)) + 2 * air;
    this.o = min.map((v, k) => (v + max[k]!) / 2 - this.size / 2 - 0.0137 * air * (k + 1)) as V3;
  }
  /** s의 자세에서 확실히 지나갈 수 있는 칸. fine은 가장 작은 칸을 몇 번 더 나눌지 */
  private pose(s: number, fine: number): { rooms: Rooms; out: (x: V3) => boolean } {
    const key = `${s}|${fine}`;
    const had = this.memo.get(key);
    if (had) return had;
    const { S } = this;
    const r = S.rIn;
    const rooms = new Rooms(this.o, this.size, S.cell / 2 ** fine, (x, e) => {
      const f = S.fixed(x);
      let d = f.d - f.vague;
      if (d < r - e - 2 * f.vague) return 0;
      const m = S.moved(x, s);
      d = Math.min(d, m.d - m.vague);
      return d >= r + e ? 1 : d < r - e ? 0 : 2;
    });
    // 이 자세의 부품들을 두른 껍질
    const top = SIDES.map(() => [Infinity, -Infinity] as [number, number]);
    const see = (p: V3): void => SIDES.forEach((u, i) => {
      const h = dot(p, u);
      const t = top[i]!;
      if (h < t[0]) t[0] = h;
      if (h > t[1]) t[1] = h;
    });
    S.F.each((x, y, z) => see([x, y, z]));
    S.M.each((x, y, z) => see(S.path.go([x, y, z], s)));
    const out = (x: V3): boolean => SIDES.some((u, i) => dot(x, u) < top[i]![0] || dot(x, u) > top[i]![1]);
    const made = { rooms, out };
    this.memo.set(key, made);
    return made;
  }
  /** 곧은 길이 모두 비어 있는지(스치는 것까지는 된다) */
  private clear(a: V3, b: V3, s: number): boolean {
    const l = Math.hypot(...sub(b, a));
    const { S } = this;
    for (let t = 0; ; ) {
      const p = l > 0 ? addScaled(a, sub(b, a), t / l) : a;
      const f = S.fixed(p);
      const d0 = f.d - f.vague;
      const m = S.moved(p, s);
      const d = Math.min(d0, m.d - m.vague) - S.rIn;
      if (d < -2 * SKIM) return false;
      if (t >= l) return true;
      t = Math.min(l, t + Math.max(d, 0.02 * S.rIn));
    }
  }
  /** 겉에 댄 공을 조금 떼어 확실히 빈 칸에 드는 데까지 */
  private leave({ rooms }: { rooms: Rooms }, x: Spot, s: number): { p: V3; trail: V3[]; long: number } | null {
    const u = normalize(cross(x.n, Math.abs(x.n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]));
    const v = cross(x.n, u);
    const r = this.S.rIn;
    for (const t of [0.1, 0.25, 0.5, 1, 2]) for (const [a, b, c] of [[1, 0, 0], [0.7, 0.7, 0], [0.7, -0.7, 0], [0.7, 0, 0.7], [0.7, 0, -0.7], [0.05, 1, 0], [0.05, -1, 0], [0.05, 0, 1], [0.05, 0, -1]] as const) {
      const p = [0, 1, 2].map((k) => x.c[k]! + t * r * (a * x.n[k]! + b * u[k]! + c * v[k]!)) as V3;
      const q = rooms.at(p);
      if ((q.mark === 1 || q.mark === 4) && this.clear(x.c, p, s)) return { p, trail: [x.c], long: t * r };
    }
    return null;
  }
  of(l: readonly Spot[], best: Spot): { entry: Entry; deep: number | null; seen: number | null } {
    const { S } = this;
    const step = Math.max(1, Math.floor(l.length / 60));
    const some = [best, ...l.filter((_, i) => i % step === 0)];
    // 공이 들어 있을 수 있는 자세 가운데 가장 벌어진 것부터
    const { from, to } = best.e;
    let [open, far] = [from, -1];
    for (let i = 0; i <= 12; i++) {
      const s = from + ((to - from) * i) / 12;
      const { d } = S.moved(best.c, s);
      if (d > far + 1e-6) [open, far] = [s, d];
    }
    const poses = [...new Set([open, (from + to) / 2, S.lo, S.hi, ...l.length > 1 ? [(l[0]!.e.from + l[0]!.e.to) / 2] : []])];
    // 굵은 칸부터: 있다는 것도 없다는 것도 어느 칸에서든 확실하면 그만이다
    for (const fine of [0, 1, 2]) {
      for (const s of poses) {
        const own = some.filter((x) => s >= x.e.from && s <= x.e.to);
        if (!own.length) continue;
        const P = this.pose(s, fine);
        if (P.rooms.looks > 4 * LOOKS) continue;
        const starts = own.flatMap((x) => this.leave(P, x, s) ?? []);
        const way = starts.length ? P.rooms.way(starts, false, P.out) : null;
        if (way) return { entry: 'yes', deep: this.long(way, s, P.out), seen: s };
      }
      if (this.sealed(some, fine - 1)) return { entry: 'no', deep: null, seen: null };
    }
    return { entry: 'maybe', deep: null, seen: null };
  }
  /** 길을 팽팽하게 당겨, 껍질 밖으로 나가는 데까지의 길이 */
  private long(way: V3[], s: number, out: (x: V3) => boolean): number {
    const end = way.findIndex((p) => out(p));
    const list = way.slice(0, end + 1);
    let [sum, i] = [0, 0];
    while (i < list.length - 1) {
      let j = list.length - 1;
      while (j > i + 1 && !this.clear(list[i]!, list[j]!, s)) j = j - i > 8 ? i + Math.floor((j - i) / 2) : j - 1;
      let [a, b] = [list[i]!, list[j]!];
      if (out(b)) {
        // 껍질을 나가는 자리
        for (let k = 0; k < 30; k++) {
          const m = [0, 1, 2].map((q) => (a[q]! + b[q]!) / 2) as V3;
          if (out(m)) b = m;
          else a = m;
        }
        return sum + Math.hypot(...sub(b, list[i]!));
      }
      sum += Math.hypot(...sub(b, a));
      i = j;
    }
    return sum;
  }
  /** 움직이는 동안 한 번이라도 지나갈지 모르는 칸을 모두 이어도 밖에 닿지 않는지 */
  private sealed(l: readonly Spot[], fine: number): boolean {
    const { S } = this;
    const r = S.rIn;
    const key = `늘${fine}`;
    let all = this.memo.get(key);
    if (!all) {
      const rooms = new Rooms(this.o, this.size, S.cell / 2 ** fine, (x, e) => {
        const f = S.fixed(x);
        const d = f.d + f.vague;
        if (d < r - e) return 0;
        if (!S.leaves(x, r - e)) return 0;
        // 넉넉히 지나가는 것과 갈리는 것은 함께 지나가는 것으로 친다. 나눠 볼 것만 가린다
        return d >= r + e && S.leaves(x, r + e) ? 1 : 2;
      });
      this.memo.set(key, (all = { rooms, out: () => false }));
    }
    return all.rooms.way(l.map((x) => ({ p: x.c, trail: [], long: 0 })), true, () => false) === null;
  }
}
