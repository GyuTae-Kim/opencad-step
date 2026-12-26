/**
 * 602차: 답을 아는 굽힌 관 · 봉 · 각관의 STEP. 단면(바깥과 안)을 가운데 선을 따라 쓸어 평면 · 원기둥 · 원환으로 적는다. 가운데 선은 여기서 따로 셈한다(앱의 bendtable.ts를 부르지 않는다):
 * 자리(점 · 방향 · 단면의 두 축)를 곧은 데와 굽은 데마다 옮기고, 꺾인 점은 굽힘이 시작하는 자리에서 R tan(각/2)만큼 나간 점이다
 */
import type { StepText } from './stepText';

type V = [number, number, number];
type P2 = [number, number];
const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V, b: V): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: V): V => add([0, 0, 0], a, 1 / Math.hypot(...a));
const spin = (p: V, a: V, t: number): V => add(add(add([0, 0, 0], p, Math.cos(t)), cross(a, p), Math.sin(t)), a, dot(a, p) * (1 - Math.cos(t)));
const DEG = Math.PI / 180;

export interface TubeSpec {
  /** 둥근 것(지름 d) 또는 네모(w × h, 모의 반지름 corner). wall이 있으면 관 */
  d?: number;
  w?: number;
  h?: number;
  corner?: number;
  wall?: number;
  straights: number[];
  /** 각과 돌림은 도 */
  bends: { angle: number; r: number; roll?: number }[];
  /** 두 끝을 비스듬히 자른 각(도) */
  tilt?: [number, number];
  /** 둥근 벽을 반쪽 둘로 적는다 */
  split?: boolean;
  /** 굽은 벽을 적는 꼴 */
  form?: '' | '회전' | 'B-스플라인';
  /** 둥근 관의 이 곧은 데(0부터) 가운데의 한쪽 벽에 뚫은 구멍의 지름 */
  hole?: { at: number; d: number };
  /** 두 끝에 한 바디로 붙은 플랜지(지름 d)나 육각 너트(맞변의 거리 hex), 두께 t(606차). 관의 속은 끝 면까지 뚫린다. 직각으로 자른 끝에만 */
  fit?: [Fitted | null, Fitted | null];
  /** U자로 굽혀 한 평면에 놓인 두 끝이 함께 붙은 네모 판의 두께(606차) */
  plate?: number;
}
export interface Fitted {
  d?: number;
  hex?: number;
  /** 네모의 반(u · v) */
  box?: P2;
  t: number;
}
interface Seat {
  c: V;
  d: V;
  u: V;
}
/** 단면의 변: 점 i에서 j로, 원호면 중심과 반지름 */
interface Side {
  i: number;
  j: number;
  arc?: { o: P2; r: number };
}
const ring = (r: number, split = false): { pts: P2[]; sides: Side[] } =>
  split ? { pts: [[r, 0], [-r, 0]], sides: [{ i: 0, j: 1, arc: { o: [0, 0], r } }, { i: 1, j: 0, arc: { o: [0, 0], r } }] } : { pts: [[r, 0]], sides: [{ i: 0, j: 0, arc: { o: [0, 0], r } }] };
function square(w: number, h: number, c: number): { pts: P2[]; sides: Side[] } {
  const [x, y] = [w / 2, h / 2];
  if (!c) return { pts: [[-x, -y], [x, -y], [x, y], [-x, y]], sides: [0, 1, 2, 3].map((i) => ({ i, j: (i + 1) % 4 })) };
  const pts: P2[] = [[-x + c, -y], [x - c, -y], [x, -y + c], [x, y - c], [x - c, y], [-x + c, y], [-x, y - c], [-x, -y + c]];
  const at: P2[] = [[x - c, -y + c], [x - c, y - c], [-x + c, y - c], [-x + c, -y + c]];
  return { pts, sides: pts.map((_, i) => ({ i, j: (i + 1) % 8, ...(i % 2 ? { arc: { o: at[(i - 1) / 2]!, r: c } } : {}) })) };
}

/** 굽힘마다 시작하는 자리와, 두 끝과 꺾인 점들(180° 굽힘의 꺾인 점은 없다) */
export function centerline(t: TubeSpec): { seats: Seat[]; points: (V | null)[]; long: number } {
  let s: Seat = { c: [0, 0, 0], d: [1, 0, 0], u: [0, 1, 0] };
  const seats = [s];
  const points: (V | null)[] = [s.c];
  let e: V = s.u;
  let long = 0;
  t.straights.forEach((l, i) => {
    s = { ...s, c: add(s.c, s.d, l) };
    long += l;
    seats.push(s);
    const b = t.bends[i];
    if (!b) return;
    // 굽는 쪽: 앞의 굽힘에서 본 바깥쪽 평면을 진행 방향 둘레로 돌린 것
    e = spin(e, s.d, (b.roll ?? 0) * DEG);
    const a = cross(s.d, e);
    const o = add(s.c, e, b.r);
    points.push(b.angle < 179.999 ? add(s.c, s.d, b.r * Math.tan((b.angle * DEG) / 2)) : null);
    const by = (v: V): V => spin(v, a, b.angle * DEG);
    s = { c: add(o, by(add(s.c, o, -1))), d: norm(by(s.d)), u: norm(by(s.u)) };
    e = by(e);
    long += b.r * b.angle * DEG;
    seats.push(s);
  });
  points.push(s.c);
  return { seats, points, long };
}

export function tube(w: StepText, t: TubeSpec): number {
  const { seats } = centerline(t);
  const wall = t.wall ?? 0;
  const mm = (w as { mm?: number }).mm ?? 1;
  const outer = t.d ? ring(t.d / 2, t.split) : square(t.w!, t.h!, t.corner ?? 0);
  const inner = !wall ? null : t.d ? ring(t.d / 2 - wall, t.split) : square(t.w! - 2 * wall, t.h! - 2 * wall, Math.max(0, (t.corner ?? 0) - wall));
  const faces: number[] = [];
  const last = seats.length - 1;
  /** 끝을 자른 평면의 법선(진행 방향 쪽) */
  const cut = seats.map((s, k): V => (k === 0 || k === last ? spin(s.d, s.u, ((t.tilt ?? [0, 0])[k ? 1 : 0] * Math.PI) / 180) : s.d));
  const caps: number[][] = [[], []];
  /** 단면이 놓이는 자리: 붙은 것이 있는 끝에서는 속이 그 끝 면까지 더 간다 */
  const home = (k: number, out: boolean): V => {
    const f = k === 0 ? t.fit?.[0] : k === last ? t.fit?.[1] : null;
    const deep = f?.t ?? ((k === 0 || k === last) && t.plate ? t.plate : 0);
    return deep && !out ? add(seats[k]!.c, seats[k]!.d, k ? deep : -deep) : seats[k]!.c;
  };
  let rim: { e: number; v: number; p: V } | null = null;
  /** 두 끝이 함께 붙은 판에 뚫린 테두리와 구멍 */
  const shared: [number, number | null][] = [];
  for (const [prof, out] of [[outer, true], ...(inner ? [[inner, false] as const] : [])] as [{ pts: P2[]; sides: Side[] }, boolean][]) {
    /** k째 자리의 단면 위 점(비스듬한 끝이면 진행 방향으로 밀어 그 평면 위로) */
    const put = (k: number, [a, b]: P2): V => {
      const { d, u } = seats[k]!;
      const c = home(k, out);
      const p = add(add(c, u, a), cross(d, u), b);
      return add(p, d, -dot(add(p, c, -1), cut[k]!) / dot(d, cut[k]!));
    };
    const at = seats.map((_, k) => prof.pts.map((p) => put(k, p)));
    const V = at.map((l) => l.map((p) => w.vertex(p)));
    const rims = seats.map(({ d, u }, k) => {
      const c = home(k, out);
      return prof.sides.map(({ i, j, arc }) => {
        if (!arc) return w.edge(V[k]![i]!, V[k]![j]!, w.line(at[k]![i]!, at[k]![j]!));
        const n = cut[k]!;
        const tilt = dot(n, d);
        if (tilt > 1 - 1e-12) return w.edge(V[k]![i]!, V[k]![j]!, w.circle(add(add(c, u, arc.o[0]), cross(d, u), arc.o[1]), arc.r, d, u));
        const major = norm(add(d, n, -tilt));
        return w.edge(V[k]![i]!, V[k]![j]!, w.add('ELLIPSE', `'',#${w.ax2(put(k, arc.o), n, major)},${arc.r / tilt / mm},${arc.r / mm}`));
      });
    });
    for (let k = 0; k < last; k++) {
      // 토막은 곧은 데와 굽은 데가 번갈아 온다
      const bend = k % 2 ? t.bends[(k - 1) / 2]! : null;
      const { c, d, u } = seats[k]!;
      if (!bend && !(t.straights[k / 2]! > 0)) {
        // 곧은 데가 없으면 두 자리가 같다: 뒤의 자리가 앞의 모서리를 쓴다
        [at[k + 1], V[k + 1], rims[k + 1]] = [at[k]!, V[k]!, rims[k]!];
        continue;
      }
      const v = cross(d, u);
      let [a, o]: [V, V] = [d, c];
      if (bend) {
        // 굽힘의 축: 뒤의 방향과의 외적은 180°에서 사라지므로 두 자리의 가운데에서
        const e = norm(bend.angle > 90 ? add(seats[k + 1]!.c, c, -1) : add(seats[k + 1]!.d, d, -dot(seats[k + 1]!.d, d)));
        a = norm(cross(d, add(e, d, -dot(e, d))));
        o = add(c, cross(a, d), bend.r);
      }
      const lift = (p: V): V => add(o, a, dot(add(p, o, -1), a));
      const rail = prof.pts.map((_, i) => {
        const [p, q] = [at[k]![i]!, at[k + 1]![i]!];
        if (!bend) return w.edge(V[k]![i]!, V[k + 1]![i]!, w.line(p, q));
        const m = lift(p);
        const x = add(p, m, -1);
        return w.edge(V[k]![i]!, V[k + 1]![i]!, w.circle(m, Math.hypot(...x), a, norm(x)));
      });
      prof.sides.forEach(({ i, j, arc }, n) => {
        let surf: number;
        /** 곡면의 제 법선이 단면의 바깥쪽인지 */
        let natural = true;
        const mid = arc ? add(add(c, u, arc.o[0]), v, arc.o[1]) : c;
        const run: P2 = arc ? [0, 0] : [prof.pts[j]![0] - prof.pts[i]![0], prof.pts[j]![1] - prof.pts[i]![1]];
        /** 곧은 변의 바깥쪽 */
        const away = arc ? u : norm(add(add([0, 0, 0], u, run[1]), v, -run[0]));
        if (!bend) surf = arc ? w.add('CYLINDRICAL_SURFACE', `'',#${w.ax2(mid, d, u)},${arc.r}`) : w.plane(at[k]![i]!, away, d);
        else if (!arc) {
          const m = lift(at[k]![i]!);
          const x = add(at[k]![i]!, m, -1);
          const flat = Math.abs(dot(away, a)) > 0.5;
          surf = flat ? w.plane(at[k]![i]!, away, d) : w.add('CYLINDRICAL_SURFACE', `'',#${w.ax2(m, a, norm(x))},${Math.hypot(...x)}`);
          natural = flat || dot(away, x) > 0;
        } else {
          const m = lift(mid);
          const x = add(mid, m, -1);
          if (t.form === '회전') {
            surf = w.add('SURFACE_OF_REVOLUTION', `'',#${w.circle(mid, arc.r, d, u)},#${w.add('AXIS1_PLACEMENT', `'',#${w.pt(m)},#${w.dir(a)}`)}`);
            natural = false;
          } else if (t.form === 'B-스플라인') surf = spline(w, mid, u, v, arc.r, m, a, bend.angle * DEG);
          else surf = w.add('TOROIDAL_SURFACE', `'',#${w.ax2(m, a, norm(x))},${Math.hypot(...x)},${arc.r}`);
        }
        const loop = [w.oe(rims[k]![n]!, true), w.oe(rail[j]!, true), w.oe(rims[k + 1]![n]!, false), w.oe(rail[i]!, false)];
        const bounds = [w.bound(w.loop(loop), true, out)];
        const q = (t.hole?.d ?? 0) / 2;
        if (!bend && t.hole?.at === k / 2 && arc && !t.split) bounds.push(w.bound(w.loop([w.oe(bore(k, arc.r, q, out), !out)]), false));
        faces.push(w.face(bounds, surf, out === natural));
      });
    }
    rims[0]!.forEach((e) => caps[0]!.push(w.oe(e, !out)));
    rims[last]!.forEach((e) => caps[1]!.push(w.oe(e, out)));
    if (!inner || !out) {
      const n = outer.sides.length;
      [0, last].forEach((k, side) => {
        const list = caps[side]!;
        const back = (l: number[]): number[] => (side ? l : l.slice().reverse());
        const fit = t.fit?.[side];
        const [foot, bore] = fit || t.plate ? [w.bound(w.loop(back(list.slice(0, n))), false), inner ? w.bound(w.loop(back(list.slice(n)).slice().reverse()), false) : null] : [0, null];
        if (fit) return fitted(seats[k]!, fit, side === 1, [foot], bore ? [bore] : []);
        if (t.plate) {
          shared.push([foot, bore]);
          if (!side) return;
          const [p, q] = [seats[0]!.c, seats[last]!.c];
          const along = add(q, p, -1);
          const r = 2 * Math.max(...outer.pts.map((x) => Math.hypot(...x)));
          return fitted({ c: add(p, along, 0.5), d: seats[last]!.d, u: norm(along) }, { box: [Math.hypot(...along) / 2 + r, r], t: t.plate }, true, shared.map((x) => x[0]), shared.flatMap((x) => (x[1] ? [x[1]] : [])));
        }
        faces.push(w.face([w.bound(w.loop(back(list.slice(0, n)))), ...(inner ? [w.bound(w.loop(back(list.slice(n)).slice().reverse()), false)] : [])], w.plane(seats[k]!.c, add([0, 0, 0], cut[k]!, side ? 1 : -1), seats[k]!.u)));
      });
    }
  }
  /** 끝에 붙은 원판이나 육각 기둥: 관 쪽 면(관의 테두리가 뚫린 자리) · 바깥 면 · 옆면 */
  function fitted({ c, d, u }: Seat, { d: wide, hex, box, t: thick }: Fitted, ahead: boolean, feet: number[], bores: number[]): void {
    const [lo, hi] = ahead ? [c, add(c, d, thick)] : [add(c, d, -thick), c];
    const v = cross(d, u);
    const r = wide ? wide / 2 : (hex ?? 0) / Math.sqrt(3);
    const flat = !wide;
    const pts = box ? ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as P2[]).map(([x, y]): V => add(add([0, 0, 0], u, x * box[0]), v, y * box[1])) : Array.from({ length: hex ? 6 : 1 }, (_, i): V => add(add([0, 0, 0], u, r * Math.cos((i * Math.PI) / 3)), v, r * Math.sin((i * Math.PI) / 3)));
    const [A, B] = [lo, hi].map((o) => pts.map((p) => w.vertex(add(o, p)))) as [number[], number[]];
    const [ea, eb] = ([[A, lo], [B, hi]] as const).map(([V, o]) => pts.map((p, i) => (flat ? w.edge(V[i]!, V[(i + 1) % pts.length]!, w.line(add(o, p), add(o, pts[(i + 1) % pts.length]!))) : w.edge(V[0]!, V[0]!, w.circle(o, r, d, u))))) as [number[], number[]];
    const rail = pts.map((p, i) => w.edge(A[i]!, B[i]!, w.line(add(lo, p), add(hi, p))));
    pts.forEach((p, i) => {
      const j = (i + 1) % pts.length;
      const loop = w.loop([w.oe(ea[i]!, true), w.oe(rail[j]!, true), w.oe(eb[i]!, false), w.oe(rail[i]!, false)]);
      faces.push(w.face([w.bound(loop)], flat ? w.plane(add(lo, p), norm(cross(add(pts[j]!, p, -1), d)), d) : w.add('CYLINDRICAL_SURFACE', `'',#${w.ax2(lo, d, u)},${r}`)));
    });
    const [down, up] = ahead ? [feet, bores] : [bores, feet];
    faces.push(w.face([w.bound(w.loop(ea.map((e) => w.oe(e, false)).reverse())), ...down], w.plane(lo, add([0, 0, 0], d, -1), u)));
    faces.push(w.face([w.bound(w.loop(eb.map((e) => w.oe(e, true)))), ...up], w.plane(hi, d, u)));
  }
  /** 구멍의 테두리: 벽(반지름 r)과 만나는 곡선을 꺾은선으로. 안쪽 것을 만들 때 구멍의 벽도 */
  function bore(k: number, r: number, q: number, out: boolean): number {
    const { c, d, u } = seats[k]!;
    const v = cross(d, u);
    const mid = add(c, d, t.straights[k / 2]! / 2);
    const N = 48;
    const pts = Array.from({ length: N }, (_, i): V => {
      const [s, b] = [q * Math.cos((2 * Math.PI * i) / N), q * Math.sin((2 * Math.PI * i) / N)];
      return add(add(add(mid, d, s), v, b), u, -Math.sqrt(r * r - b * b));
    });
    const id = w.vertex(pts[0]!);
    const list = [...pts, pts[0]!].map((p) => `#${w.pt(p)}`).join(',');
    const e = w.edge(id, id, w.add('POLYLINE', `'',(${list})`));
    if (out) rim = { e, v: id, p: pts[0]! };
    else {
      const seam = w.edge(rim!.v, id, w.line(rim!.p, pts[0]!));
      faces.push(w.face([w.bound(w.loop([w.oe(rim!.e, true), w.oe(seam, true), w.oe(e, false), w.oe(seam, false)]))], w.add('CYLINDRICAL_SURFACE', `'',#${w.ax2(mid, u, d)},${q}`), false));
    }
    return e;
  }
  return w.solid(faces);
}

/** 원(중심 mid, 두 축 u · v, 반지름 r)을 m을 지나는 축 a 둘레로 t만큼 돌린 면을 유리 2차 B-스플라인으로 */
function spline(w: StepText, mid: V, u: V, v: V, r: number, m: V, a: V, t: number): number {
  const round = ([[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1], [1, 0]] as P2[]).map(([x, y], i) => ({ p: add(add(mid, u, x * r), v, y * r), w: i % 2 ? Math.SQRT1_2 : 1 }));
  const parts = Math.ceil(t / (Math.PI / 2) - 1e-9);
  const step = t / parts;
  const along = Array.from({ length: 2 * parts + 1 }, (_, k) => ({ t: (k * step) / 2, w: k % 2 ? Math.cos(step / 2) : 1 }));
  const poles = round.map((q) =>
    along.map((s) => {
      const h = add(m, a, dot(add(q.p, m, -1), a));
      return { p: add(h, spin(add(q.p, h, -1), a, s.t), 1 / s.w), w: q.w * s.w };
    }),
  );
  const real = (x: number): string => (Number.isInteger(x) ? `${x}.` : String(x));
  const knots = (n: number): [string, string] => [[3, ...Array<number>(n - 1).fill(2), 3].join(','), Array.from({ length: n + 1 }, (_, i) => real(i / n)).join(',')];
  const [mu, ku] = knots(4);
  const [mv, kv] = knots(parts);
  return w.raw(
    `(BOUNDED_SURFACE() B_SPLINE_SURFACE(2,2,(${poles.map((l) => `(${l.map((q) => `#${w.pt(q.p)}`).join(',')})`).join(',')}),.UNSPECIFIED.,.T.,.F.,.F.) B_SPLINE_SURFACE_WITH_KNOTS((${mu}),(${mv}),(${ku}),(${kv}),.UNSPECIFIED.) GEOMETRIC_REPRESENTATION_ITEM() RATIONAL_B_SPLINE_SURFACE((${poles.map((l) => `(${l.map((q) => real(q.w)).join(',')})`).join(',')})) REPRESENTATION_ITEM('') SURFACE())`,
  );
}
