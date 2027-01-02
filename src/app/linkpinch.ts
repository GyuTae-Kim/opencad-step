/**
 * 이어 움직일 때 손이 끼일 데의 셈(623차 — 순수, DOM 없음. 워커 pinch.worker.ts): 이음으로 이어진 기구(linkage.ts)를 끄는 동안, 넣은 굵기가 들어갔다가 물리는 데를 모두 찾는다. 물리는 것의 뜻과 찾는 법은 한 축의 움직임(pinch.ts)과 같다.
 *
 * - 링크마다 한 번씩, 그 링크에 앉아서 본다: 공을 그 링크의 겉에 대어 놓고, 나머지 링크가 저마다의 길로 다가오는 것을 본다. 그래서 움직이는 부품의 겉에 얹은 손이 다른 움직이는 부품에 물리는 데(가위처럼 접히는 안쪽 · 맞물리는 톱니의 입)도 나온다
 * - 둘 다 움직이는 두 부품은 손이 어느 쪽에 얹혀 있는지 모르므로 두 쪽에서 다 보고, 같은 데는 한 줄로 합친다. 가만히 있는 부품과의 짝은 한 축의 움직임과 같이 가만히 있는 쪽에 공을 댄다
 * - 보고 있는 짝이 아닌 부품도 공을 막는다: 공이 놓일 자리를 다른 부품이 차지하고 있으면 물리는 데가 아니다
 * - 걸리는 자세(linksweep.ts)까지와 그 뒤를 나눠 찾는다. 뒤의 것은 막는 부품을 뺐을 때의 것이다
 * - 길은 걸리는 데와 같은 표(linkway.ts Way)다. 걸음을 나눠 보지 않고 떨어진 만큼씩만 건너뛰므로, 죽는 점 앞에서 순식간에 좁아지는 데도 지나치지 않는다
 *
 * 일의 양: 링크의 수 × 한 축의 움직임의 것(pinch.ts). 길이는 mm, 각은 라디안
 */
import type { V3 } from '../math';
import { follow, type Mech, type Pose, sharedBy } from './linkage';
import { type Rel, Way } from './linkway';
import { Doors, type Entry, type Found, type Girth, type Home, inOrder, type Pinch, type PinchAnswer, type PinchAsk, placesOf, type Ride, Search, type Spot, type Track } from './pinch';
import { Skin, type SkinShape } from './pinchskin';

export interface LinkPinchAsk {
  shapes: readonly (SkinShape | null)[];
  /** 바디마다의 링크(0은 가만히 있는 것) */
  links: readonly number[];
  mm: number;
  plane: { o: V3; u: V3; v: V3; n: V3 };
  mech: Mech;
  /** 뒤쪽 끝과 앞쪽 끝. 라디안이나 장면 단위 */
  from: number;
  to: number;
  /** 부딪히지 않고 움직이는 두 끝. 모르면 null(나누지 않는다) */
  free: readonly [number, number] | null;
  way: PinchAsk['way'];
  girths: readonly Girth[];
}
/** 자세의 표가 어긋나도 되는 거리(mm): 스치는 것으로 치는 깊이(pinch.ts SKIM)의 백분의 일 */
const EXACT = 1e-4;

/** 링크 j에 앉아서 본 링크 i의 길. 표는 거꾸로 i에서 본 j의 점들의 것이다: 물음이 모두 「j의 점이 i의 겉에서 얼마나 떨어져 있는지」다 */
class Seen implements Track {
  private at = NaN;
  constructor(private readonly w: Way, private readonly size: number) {}
  private look(s: number): Way {
    if (s !== this.at) this.w.look((this.at = s));
    return this.w;
  }
  private rho(p: V3): number {
    return Math.hypot(p[0] - this.w.c[0], p[1] - this.w.c[1]);
  }
  back(p: V3, s: number): V3 {
    const { x, y, cos, sin, c } = this.look(s);
    const [a, b] = [p[0] - c[0], p[1] - c[1]];
    return [x + cos * a - sin * b, y + sin * a + cos * b, p[2]];
  }
  go(p: V3, s: number): V3 {
    const { x, y, cos, sin, c } = this.look(s);
    const [a, b] = [p[0] - x, p[1] - y];
    return [c[0] + cos * a + sin * b, c[1] - sin * a + cos * b, p[2]];
  }
  lean(v: V3, s: number): V3 {
    const { cos, sin } = this.look(s);
    return [cos * v[0] + sin * v[1], cos * v[1] - sin * v[0], v[2]];
  }
  span(p: V3, a: number, b: number): number {
    const rho = this.rho(p);
    const far = this.w.gone(b, rho) - this.w.gone(a, rho);
    this.at = NaN;
    return far;
  }
  after(p: V3, s: number, room: number, way: 1 | -1): number {
    // 죽는 점 앞에서는 아주 조금 끌어도 많이 간다: 그래도 한 걸음은 나아가야 셈이 끝난다
    const least = 1e-13 * (1 + Math.abs(s));
    if (way < 0) {
      this.at = NaN;
      return Math.min(s - least, this.w.since(s, room, this.rho(p)));
    }
    return Math.max(s + least, this.look(s).reach(s, room, this.rho(p)));
  }
  swept(lo0: V3, hi0: V3, lo: number, hi: number): [V3, V3] {
    const [min, max]: [V3, V3] = [[Infinity, Infinity, lo0[2]], [-Infinity, -Infinity, hi0[2]]];
    const by = 0.03 * this.size;
    for (let c = 0; c < 4; c++) {
      const q: V3 = [c & 1 ? hi0[0] : lo0[0], c & 2 ? hi0[1] : lo0[1], 0];
      for (let s = lo; ; ) {
        const p = this.go(q, s);
        for (let k = 0; k < 2; k++) [min[k], max[k]] = [Math.min(min[k]!, p[k]! - by), Math.max(max[k]!, p[k]! + by)];
        if (s >= hi) break;
        // 그 사이에 i의 점 q가 by만큼 갈 수 없는 데까지: 그 자리에 있는 j의 점의 빠르기로 잰다
        s = Math.min(hi, Math.max(this.w.reach(s, by, this.rho(p) + by), s + 1e-12 * (1 + Math.abs(s))));
      }
    }
    return [min, max];
  }
}

/** 물리는 데 하나와, 어느 링크에 앉아 본 것인지 */
interface Row extends Found {
  link: number;
}
export function findLinkPinches(ask: LinkPinchAsk, onProgress: (done: number, total: number) => void = () => {}): PinchAnswer {
  const { mm, plane, mech, links, girths } = ask;
  const all = ask.shapes.map((_, i) => i);
  const answer: PinchAnswer = { list: [], cells: [], unread: all.filter((i) => !ask.shapes[i]), narrow: [] };
  const path = follow(mech, ask.from, ask.to);
  if (!path) return answer;
  const unit = mech.drive.kind === 'turn' ? 1 : mm;
  // 움직이는 평면이 z = 0이 되게 눕혀 놓고 본다
  const E = [plane.u, plane.v, plane.n] as const;
  const shapes = ask.shapes.map((s) => s && { ...s, matrix: laid(E, plane.o, s.matrix) });
  const skins = Array.from({ length: mech.links }, (_, l) => new Skin(shapes, all.filter((i) => links[i] === l), mm, [0, 0, 0]));
  const mid = skins.map(({ lo, hi }) => lo.map((v, k) => (v + hi[k]!) / 2) as V3);
  const big = skins.map(({ lo, hi }) => Math.hypot(...lo.map((v, k) => hi[k]! - v)) / 2);
  const poses = new Map<number, Pose[]>();
  const poseAt = (s: number): Pose[] => poses.get(s) ?? poses.set(s, path.at(s / unit)).get(s)!;
  const knots = path.knots.map((s) => s * unit);
  const [lo, hi] = [path.down.end * unit, path.up.end * unit];
  const wide = Math.max(...girths.map((g) => Math.max(g.d, g.open ?? 0)));
  /** 링크 i에서 본 링크 j의 점 c */
  const seen = (i: number, j: number, c: readonly [number, number], s: number): Rel => {
    const [a, b] = [poseAt(s)[j]!, poseAt(s)[i]!];
    const [ca, sa, cb, sb] = [Math.cos(a.t), Math.sin(a.t), Math.cos(b.t), Math.sin(b.t)];
    const [x, y] = [ca * c[0] - sa * c[1] + (a.x - b.x) * mm, sa * c[0] + ca * c[1] + (a.y - b.y) * mm];
    return [a.t - b.t, cb * x + sb * y, cb * y - sb * x];
  };
  const tracks = new Map<string, Seen | null>();
  /** j에 앉아서 본 i의 길. 둘이 가까워지지 않으면 null */
  const trackOf = (i: number, j: number): Seen | null => {
    const key = `${i}|${j}`;
    const had = tracks.get(key);
    if (had !== undefined) return had;
    // i의 가운데가 j에서 지나는 데를 두른 상자와 j의 겉이 겹치는 데: 볼 점은 모두 거기 있다
    const at = knots.map((s) => { const [t, x, y] = seen(j, i, [mid[i]![0], mid[i]![1]], s); void t; return [x, y] as const; });
    const hop = at.reduce((m, p, k) => (k ? Math.max(m, Math.hypot(p[0] - at[k - 1]![0], p[1] - at[k - 1]![1])) : 0), 0);
    const pad = 1.01 * big[i]! + hop + 2 * wide;
    const box = [0, 1].map((k) => [Math.max(skins[j]!.lo[k]! - wide, Math.min(...at.map((p) => p[k]!)) - pad), Math.min(skins[j]!.hi[k]! + wide, Math.max(...at.map((p) => p[k]!)) + pad)] as const);
    const apart = box.some(([a, b]) => !(a < b)) || skins[i]!.lo[2] - skins[j]!.hi[2] > wide || skins[j]!.lo[2] - skins[i]!.hi[2] > wide;
    let made: Seen | null = null;
    if (!apart) {
      // 핀을 나눠 가진 둘은 그 둘레로만 돈다: 거기서 재면 빠르기가 꼭 맞는다
      const pin = sharedBy(mech, [], i, j);
      const c: [number, number] = pin?.kind === 'turn' ? [pin.at[0] * mm, pin.at[1] * mm] : [(box[0]![0] + box[0]![1]) / 2, (box[1]![0] + box[1]![1]) / 2];
      const reach = Math.hypot(...box.map(([a, b], k) => Math.max(Math.abs(a - c[k]!), Math.abs(b - c[k]!))));
      made = new Seen(new Way((s) => seen(i, j, c, s), knots, c, reach, EXACT), 2 * big[i]!);
    }
    tracks.set(key, made);
    return made;
  };
  const free = ask.free ? ([Math.max(lo, ask.free[0] * unit), Math.min(hi, ask.free[1] * unit)] as const) : ([lo, hi] as const);
  const tiny = 1e-9 * (hi - lo);
  const parts = [{ a: free[0], b: free[1], past: false }, { a: free[1], b: hi, past: true }, { a: lo, b: free[0], past: true }].filter((x) => x.b - x.a > tiny);
  /** 저마다 볼 링크와, 거기서 보이는 움직이는 것들. 가만히 있는 것은 막는 것으로만 본다 */
  const views = skins.flatMap((F, j): { j: number; rides: Ride[] }[] => {
    if (!F.n) return [];
    const rides = skins.flatMap((skin, i): (Ride & { i: number })[] => { const t = i !== j && skin.n ? trackOf(i, j) : null; return t ? [{ skin, path: t, i }] : []; });
    return rides.some((r) => r.i) ? [{ j, rides }] : [];
  });
  const moving = skins.slice(1).filter((s) => s.n);
  const size = Math.hypot(...[0, 1, 2].map((k) => Math.max(...moving.map((s) => s.hi[k]!)) - Math.min(...moving.map((s) => s.lo[k]!))));
  const world = (p: V3): V3 => [0, 1, 2].map((k) => plane.o[k]! + (E[0][k]! * p[0] + E[1][k]! * p[1] + E[2][k]! * p[2]) / mm) as V3;
  const total = girths.length * parts.length * views.length;
  let done = 0;
  girths.forEach((g, girth) => {
    const bag = { spent: 0 };
    const narrow = new Map<string, PinchAnswer['narrow'][number]>();
    const met = new Set<string>();
    const name = (a: number, b: number): string => `${Math.min(a, b)}|${Math.max(a, b)}`;
    for (const { a: from, b: to, past } of parts) {
      const rows: Row[] = [];
      /** 제자리에서 본 길: 통에 든 기구면 밖에서 들어올 수 없다는 것을 여기서만 안다 */
      let still: Doors | null = null;
      const homeOf = (j: number): Home | null => {
        if (!still) return null;
        return { doors: still, go: ([x, y, z], s) => { const q = poseAt(s)[j]!; const [c, k] = [Math.cos(q.t), Math.sin(q.t)]; return [c * x - k * y + q.x * mm, k * x + c * y + q.y * mm, z]; } };
      };
      for (const { j, rides } of views) {
        const S = new Search(rides, skins[j]!, from, to, ask.way, g, size / 600, j ? (a) => links[a] !== 0 : undefined);
        if (answer.cells.length === girth) answer.cells.push(S.cell / mm);
        const doors = new Doors(S, homeOf(j), bag);
        // 가만히 있는 것에 앉아 본 것이 맨 앞이다: 살펴본 칸을 나머지가 나눠 쓴다
        if (!j) still = doors;
        const got = placesOf(S, girth, unit, mm, world, (part) => onProgress(done + part, total), doors);
        rows.push(...got.list.map((x) => ({ ...x, link: j })));
        if (!past) for (const x of got.narrow) {
          const had = narrow.get(name(x.a, x.b));
          if (!had || had.gap < x.gap) narrow.set(name(x.a, x.b), x);
        }
        done++;
      }
      for (const { row } of rows) if (!past) met.add(name(row.a, row.b));
      answer.list.push(...merged(rows, links, trackOf, answer.cells[girth]! * mm).map((x) => ({ ...x, ...(past ? { past: true as const } : {}) })));
    }
    for (const [key, x] of narrow) if (!met.has(key)) answer.narrow.push(x);
  });
  // 칠할 조각의 법선은 눕힌 틀의 것이다
  const turned = new Set<Float32Array>();
  for (const x of answer.list) for (const s of [x.spots, ...(x.twin ?? []).map((t) => t.spots)]) {
    if (turned.has(s)) continue;
    turned.add(s);
    for (let i = 3; i < s.length; i += 7) {
      const [a, b, c] = [s[i]!, s[i + 1]!, s[i + 2]!];
      for (let k = 0; k < 3; k++) s[i + k] = E[0][k]! * a + E[1][k]! * b + E[2][k]! * c;
    }
  }
  // 갈 수 있는 데의 것부터
  answer.list.sort((p, q) => Number(!!p.past) - Number(!!q.past) || inOrder(p, q));
  onProgress(1, 1);
  return answer;
}

/** 눕힌 틀의 행렬(열 우선): 평면의 축 셋을 x · y · z로 */
function laid(E: readonly [V3, V3, V3], o: V3, m: readonly number[] | undefined): number[] {
  const M = m ?? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const out = new Array<number>(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) out[c * 4 + r] = out[c * 4 + r]! + E[r]![k]! * (M[c * 4 + k]! - (c === 3 ? o[k]! : 0));
  out[15] = 1;
  return out;
}

/** 둘 다 움직이는 짝에서 두 쪽에 앉아 본 같은 데를 한 줄로 합친다. cell은 칸(mm) */
function merged(rows: readonly Row[], links: readonly number[], trackOf: (i: number, j: number) => Track | null, cell: number): Pinch[] {
  const root = rows.map((_, i) => i);
  const top = (i: number): number => (root[i] === i ? i : (root[i] = top(root[i]!)));
  const key = (c: V3): string => c.map((v) => Math.floor(v / (3 * cell))).join();
  const books = new Map<number, Map<string, Spot[]>>();
  const bookOf = (i: number): Map<string, Spot[]> => {
    let b = books.get(i);
    if (!b) {
      b = new Map();
      for (const x of rows[i]!.spots) {
        const l = b.get(key(x.c));
        if (l) l.push(x);
        else b.set(key(x.c), [x]);
      }
      books.set(i, b);
    }
    return b;
  };
  /** j에 앉아 본 P와, 상대에 앉아 본 Q가 같은 데인지: Q의 공을 물리는 자세에서 j의 틀로 옮기면 P의 공과 만난다 */
  const alike = (p: number, q: number): boolean => {
    const [P, Q] = [rows[p]!, rows[q]!];
    const t = trackOf(Q.link, P.link);
    if (!t) return false;
    const book = bookOf(p);
    const step = Math.max(1, Math.floor(Q.spots.length / 200));
    for (let i = 0; i < Q.spots.length; i += step) {
      const x = Q.spots[i]!;
      const c = t.go(x.c, x.e.s);
      const [a, b, d] = key(c).split(',').map(Number) as V3;
      for (let u = a - 1; u <= a + 1; u++) for (let v = b - 1; v <= b + 1; v++) for (let w = d - 1; w <= d + 1; w++)
        for (const y of book.get(`${u},${v},${w}`) ?? []) if (Math.hypot(y.c[0] - c[0], y.c[1] - c[1], y.c[2] - c[2]) < 3 * cell && t.span(y.c, Math.min(y.e.s, x.e.s), Math.max(y.e.s, x.e.s)) < 4 * cell) return true;
    }
    return false;
  };
  rows.forEach((P, p) => {
    for (let q = 0; q < p; q++) {
      const Q = rows[q]!;
      if (P.link === Q.link || P.row.a !== Q.row.b || P.row.b !== Q.row.a || P.row.way !== Q.row.way || P.row.always !== Q.row.always || top(p) === top(q)) continue;
      if (alike(q, p)) root[top(p)] = top(q);
    }
  });
  const groups = new Map<number, Row[]>();
  rows.forEach((r, i) => void (groups.get(top(i)) ?? groups.set(top(i), []).get(top(i))!).push(r));
  return [...groups.values()].map((l): Pinch => {
    // 처음 물리는 쪽의 것이 바탕이다: 공과 그 자세가 거기 있다
    const way = l[0]!.row.way;
    const [base, ...rest] = [...l].sort((p, q) => (p.row.first - q.row.first) * way || q.row.area - p.row.area);
    const { row } = base!;
    const both = links[row.b] !== 0;
    const head = { ...row, ...(both ? { link: base!.link } : {}) };
    if (!rest.length) return head;
    const every = l.map((x) => x.row);
    const tight = every.reduce((m, x) => (x.gap < m.gap ? x : m));
    const ins = (['yes', 'maybe', 'no'] as Entry[]).flatMap((e) => every.filter((x) => x.entry === e))[0]!;
    const beside = every.flatMap((x) => x.beside ?? []).filter((x) => x.gap < tight.gap).sort((p, q) => p.gap - q.gap)[0];
    const { beside: _, ...bare } = head;
    return {
      ...bare, gap: tight.gap, at: tight.at, last: way > 0 ? Math.max(...every.map((x) => x.last)) : Math.min(...every.map((x) => x.last)), tight: [Math.min(...every.map((x) => x.tight[0])), Math.max(...every.map((x) => x.tight[1]))], wide: Math.max(...every.map((x) => x.wide)),
      area: Math.max(...every.map((x) => x.area)), entry: ins.entry, deep: ins.deep, seen: ins.seen, ...(every.some((x) => x.approx) ? { approx: true as const } : {}), ...(beside ? { beside } : {}), twin: rest.map((x) => ({ link: x.link, spots: x.row.spots })),
    };
  });
}
