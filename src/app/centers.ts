/**
 * 투영도의 중심선(563차 — 순수, DOM 없음. 투영도 워커 조각): 면의 식에서 축을 찾아, 축이 보는 방향과 나란하면 십자, 옆에서 보면 축을 따라 양쪽으로 조금 나온 선을 만든다.
 *
 * - 축이 있는 면: 원기둥 · 원뿔 · 원환과 돌린 곡면. 같은 곡면을 나눠 적은 면들을 모아 축에서 보았을 때 빈 쪽이 반 바퀴를 넘지 않으면 축으로 친다. 두 면을 매끈하게 잇는 필렛은
 *   두 면이 이루는 각만큼 모자라 늘 반 바퀴보다 짧고(180° − 각), 구멍 · 축 · 보스 · 장원 끝 · 키 홈이 난 구멍은 반 바퀴 이상이라 크기를 견주는 문턱 없이 갈린다
 * - 한 부품에서 축이 같은 것은 선 하나다: 단이 진 구멍과 축, 다른 구멍이 가로질러 끊은 구멍, 마주 보는 두 벽의 구멍. 바닥의 원뿔 · 둥근 바닥(중심이 축 위인 구면)까지 잇는다
 * - 축이 없는 온전한 공은 어느 쪽에서 보아도 십자, 비스듬히 본 축은 긋지 않는다. 면의 식이 없는 그물은 축을 알 수 없다
 * - 한 직선 위에서 겹치는 중심선은 하나로 잇고, 같은 자리에 그려진 직선이 있으면 그만큼 뺀다(보이는 선 · 숨은 선이 중심선보다 앞선다)
 */
import { shapeKind } from '../facekind';
import type { P2, Seg } from './outline';
import type { ViewFrame } from './project';
import type { CutNames, CutPart } from './sectioncut';

type V3 = [number, number, number];
/** 그물 좌표의 축: 축 위의 점 o와 방향 a(온전한 공은 null), o에서 잰 [lo, hi], 가장 큰 반지름 */
export interface Axle {
  o: V3;
  a: V3 | null;
  lo: number;
  hi: number;
  r: number;
  /** 이 축을 가진 면들 */
  faces: number[];
}

const TURN = 2 * Math.PI;
/** 나란하거나 직각인 것으로 볼 각(라디안 — 구멍 찾기 holes.ts와 같다) */
const PARALLEL = 1e-4;
const dot = (a: readonly number[], b: readonly number[]): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const cross = (a: readonly number[], b: readonly number[]): V3 => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
const sub = (a: readonly number[], b: readonly number[]): V3 => [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!];
const along = (a: readonly number[], d: readonly number[], t: number): V3 => [a[0]! + d[0]! * t, a[1]! + d[1]! * t, a[2]! + d[2]! * t];
const len = (a: readonly number[]): number => Math.hypot(a[0]!, a[1]!, a[2]!);
const near0 = (t: number): number => t - TURN * Math.round(t / TURN);

/** 거의 같은 값 묶음(값 둘)을 찾는 표: 칸의 반보다 가까운 것은 이웃 칸까지 넷만 보면 빠짐없이 나온다 */
class Near<T> {
  private readonly at = new Map<string, T[]>();
  constructor(private readonly cell: number) {}
  find(x: number, y: number, same: (v: T) => boolean): T | undefined {
    const [i, j] = [x / this.cell, y / this.cell];
    const [a, b] = [Math.floor(i), Math.floor(j)];
    for (const p of [a, i - a < 0.5 ? a - 1 : a + 1])
      for (const q of [b, j - b < 0.5 ? b - 1 : b + 1]) {
        const got = this.at.get(`${p},${q}`)?.find(same);
        if (got) return got;
      }
    return undefined;
  }
  add(x: number, y: number, v: T): T {
    const k = `${Math.floor(x / this.cell)},${Math.floor(y / this.cell)}`;
    const l = this.at.get(k);
    if (l) l.push(v);
    else this.at.set(k, [v]);
    return v;
  }
}

/** 한 곡면(같은 축 · 같은 치수)을 나눠 가진 면들 */
interface Skin {
  sig: number[];
  faces: number[];
}
interface Line {
  o: V3;
  a: V3;
  skins: Skin[];
  got?: Axle;
}

/** 부품 하나의 축들(그물 좌표) */
export function axles({ mesh, faces: T, surf }: CutPart, names: CutNames): Axle[] {
  const { positions: P, indices: I } = mesh;
  if (!T || !P.length) return [];
  const lo: V3 = [Infinity, Infinity, Infinity];
  const hi: V3 = [-Infinity, -Infinity, -Infinity];
  let far = 0;
  for (let i = 0; i < P.length; i++) {
    const v = P[i]!;
    const k = i % 3;
    if (v < lo[k]!) lo[k] = v;
    if (v > hi[k]!) hi[k] = v;
    far = Math.max(far, Math.abs(v));
  }
  const size = len(sub(hi, lo));
  if (!(size > 0)) return [];
  const mid = lo.map((v, k) => (v + hi[k]!) / 2) as V3;
  /** 그물 좌표(float32)의 눈금 */
  const grain = far * 2 ** -22;
  const near = size * 1e-5 + grain;

  const lines: Line[] = [];
  const table = new Near<Line>(size * 2e-3 + grain * 8);
  /** 축의 두 값: 가운데에서 축에 내린 발과 방향(부호 없는 꼴)을 서로 다른 무게로 더한 것 — 같은 축이면 거의 같다 */
  const spot = (o: V3, a: V3): { foot: V3; x: number; y: number } => {
    const foot = along(o, a, -dot(sub(o, mid), a));
    const q = sub(foot, mid);
    const d = [a[0] * a[0], a[1] * a[1], a[0] * a[1], a[1] * a[2], a[2] * a[0]].map((v) => v * size);
    return { foot, x: q[0] + 0.61 * q[1] + 0.29 * q[2] + 0.53 * d[0]! + 0.31 * d[2]! + 0.17 * d[3]!, y: 0.37 * q[0] - 0.43 * q[1] + 0.83 * q[2] + 0.47 * d[1]! + 0.23 * d[4]! - 0.13 * d[2]! };
  };
  const on = (o: V3, a: V3, make: boolean): Line | undefined => {
    const { foot, x, y } = spot(o, a);
    const same = (l: Line): boolean => len(cross(l.a, a)) < PARALLEL && len(sub(l.o, foot)) <= near;
    return table.find(x, y, same) ?? (make ? table.add(x, y, (lines.push({ o: foot, a, skins: [] }), lines[lines.length - 1]!)) : undefined);
  };
  const put = (l: Line, f: number, sig: number[]): void => {
    const s = l.skins.find((k) => k.sig.every((v, i) => Math.abs(v - sig[i]!) <= near * 10));
    if (s) s.faces.push(f);
    else l.skins.push({ sig, faces: [f] });
  };
  const balls: { f: number; o: V3; r: number }[] = [];
  for (let f = 0; f < T.kinds.length; f++) {
    if (T.triStart[f] === T.triStart[f + 1]) continue;
    const kind = shapeKind(T, f, names.faces);
    const [r1, r2, ax, ay, az, ox, oy, oz] = T.params.subarray(f * 8, f * 8 + 8) as unknown as [number, number, number, number, number, number, number, number];
    let [a, o]: [V3, V3] = [[ax, ay, az], [ox, oy, oz]];
    if (kind === 'sphere') {
      balls.push({ f, o, r: r1 });
      continue;
    }
    if (kind === 'revolution') {
      const s = surf?.(f);
      if (!s?.surf.ax || !s.surf.a0) continue;
      a = [...s.surf.ax];
      o = s.surf.a0.map((v, k) => (v - s.origin[k]!) * s.k) as V3;
    } else if (kind !== 'cylinder' && kind !== 'cone' && kind !== 'torus') continue;
    const l = len(a);
    if (!(l > 0)) continue;
    a = a.map((v) => v / l) as V3;
    const line = on(o, a, true)!;
    const way = Math.sign(dot(a, line.a));
    const z = dot(sub(o, line.o), line.a);
    const t = way * Math.tan(r2);
    put(line, f, kind === 'cylinder' ? [0, r1, 0, 0] : kind === 'cone' ? [size, r1 - z * t, t * size, 0] : kind === 'torus' ? [size * 2, r1, r2, z] : [size * 3, 0, 0, 0]);
  }

  const point = (i: number): V3 => {
    const v = (I ? I[i]! : i) * 3;
    return [P[v]!, P[v + 1]!, P[v + 2]!];
  };
  const taken = new Set<number>();
  /** 축 l을 나눠 가진 곡면마다 반 바퀴 넘게 감싸면 그 범위를 축에 더한다 */
  const wrap = (l: Line): void => {
    const { o, a } = l;
    const x = Math.abs(a[0]) < 0.6 ? cross(a, [1, 0, 0]) : cross(a, [0, 1, 0]);
    const u = x.map((v) => v / len(x)) as V3;
    const w = cross(a, u);
    for (const { sig, faces } of l.skins) {
      const from: number[] = [];
      const to: number[] = [];
      let [z0, z1, most] = [Infinity, -Infinity, 0];
      for (const f of faces)
        for (let t = T.triStart[f]! * 3; t < T.triStart[f + 1]! * 3; t += 3) {
          let first = NaN;
          let [lo, hi] = [0, 0];
          for (let k = 0; k < 3; k++) {
            const d = sub(point(t + k), o);
            const [p, q, z] = [dot(d, u), dot(d, w), dot(d, a)];
            const r = Math.hypot(p, q);
            z0 = Math.min(z0, z);
            z1 = Math.max(z1, z);
            most = Math.max(most, r);
            // 축 위의 점(원뿔 꼭짓점)은 각이 없다
            if (r <= near) continue;
            const at = Math.atan2(q, p);
            if (Number.isNaN(first)) first = at;
            const turn = near0(at - first);
            lo = Math.min(lo, turn);
            hi = Math.max(hi, turn);
          }
          if (Number.isNaN(first)) continue;
          // [0, 한 바퀴)에서 시작하게, 넘으면 둘로
          const s = first + lo - TURN * Math.floor((first + lo) / TURN);
          const e = s + hi - lo;
          from.push(s);
          to.push(Math.min(e, TURN));
          if (e > TURN) {
            from.push(0);
            to.push(e - TURN);
          }
        }
      if (!from.length || gapOf(from, to) > Math.PI + 1e-3 + (4 * grain) / most) continue;
      const got = (l.got ??= { o, a, lo: Infinity, hi: -Infinity, r: 0, faces: [] });
      got.lo = Math.min(got.lo, z0);
      got.hi = Math.max(got.hi, z1);
      got.r = Math.max(got.r, sig[0] === 0 ? sig[1]! : most);
      for (const f of faces) {
        got.faces.push(f);
        taken.add(f);
      }
    }
    l.skins = [];
  };
  lines.forEach(wrap);
  // 구면은 중심이 찾은 축 위면 그 축의 것이다(둥근 바닥 · 둥근 끝)
  if (balls.length) {
    const dirs = new Near<V3>(4e-3);
    const ways: V3[] = [];
    for (const { got, a } of lines) {
      const [x, y] = [a[0] * a[0] + 0.61 * a[0] * a[1] + 0.29 * a[1] * a[2], a[1] * a[1] - 0.43 * a[2] * a[0] + 0.23 * a[0] * a[1]];
      if (got && !dirs.find(x, y, (w) => len(cross(w, a)) < PARALLEL / 10)) ways.push(dirs.add(x, y, a));
    }
    const more = new Set<Line>();
    for (const { f, o, r } of balls)
      for (const w of ways) {
        const l = on(o, w, false);
        if (!l?.got) continue;
        put(l, f, [size * 4, r, dot(sub(o, l.o), l.a), 0]);
        more.add(l);
      }
    more.forEach(wrap);
  }
  const out = lines.flatMap((l) => l.got ?? []);
  // 축에 놓이지 않은 온전한 공(베어링 볼): 같은 공을 나눠 적은 면들을 모아 여섯 쪽에 모두 닿으면
  const whole = new Map<string, { o: V3; r: number; lo: V3; hi: V3; faces: number[] }>();
  for (const { f, o, r } of balls) {
    if (taken.has(f)) continue;
    // 칸의 금에 놓이지 않게 조금 민다
    const key = [...o, r].map((v) => Math.floor(v / (near * 20) + 0.3137)).join();
    let b = whole.get(key);
    if (!b) whole.set(key, (b = { o, r, lo: [0, 0, 0], hi: [0, 0, 0], faces: [] }));
    b.faces.push(f);
    for (let t = T.triStart[f]! * 3; t < T.triStart[f + 1]! * 3; t++)
      sub(point(t), o).forEach((v, k) => {
        b.lo[k] = Math.min(b.lo[k]!, v);
        b.hi[k] = Math.max(b.hi[k]!, v);
      });
  }
  for (const { o, r, lo: l, hi: h, faces } of whole.values()) if (l.every((v) => v < -0.9 * r) && h.every((v) => v > 0.9 * r)) out.push({ o, a: null, lo: 0, hi: 0, r, faces });
  return out;
}
/** 둘레 구간들(시작 · 끝, 0 ~ 한 바퀴)이 덮지 않은 가장 넓은 틈: 시작과 끝을 따로 차례로 세우면 i번째 끝과 i + 1번째 시작 사이가 빈 데다 */
function gapOf(from: readonly number[], to: readonly number[]): number {
  const s = Float64Array.from(from).sort((p, q) => p - q);
  const e = Float64Array.from(to).sort((p, q) => p - q);
  const n = s.length;
  let gap = s[0]! + TURN - e[n - 1]!;
  for (let i = 1; i < n; i++) gap = Math.max(gap, s[i]! - e[i - 1]!);
  return gap;
}

/** 2D 직선 하나에 놓인 구간들 */
interface Row {
  d: P2;
  c: number;
  from: number[];
  to: number[];
  /** 같은 직선에 그려진 선 */
  hide: P2[];
}
/**
 * 부품들을 frame에서 본 중심선들(투영도 project.ts와 같은 자리). over는 끝에서 더 나가는 길이(작은 구멍은 반지름의 반까지), drawn은 그 방향에서 그린 선,
 * box는 그 상자. known은 같은 형상을 여러 자리 · 여러 방향에서 다시 찾지 않게. 단면도면 cut을 준다: depth보다 앞(잘라 낸 쪽)은 빼고, 숨은 선이 없으니 잘리지도
 * 보이지도 않는 구멍의 중심선도 긋지 않는다(짝이 되는 선 없이 자른 자리 위에 떠 보인다)
 */
export function centerLines(parts: readonly CutPart[], { X, Y, n }: ViewFrame, names: CutNames, over: number, drawn: readonly Seg[], box: readonly number[], known: Map<unknown, Axle[]> = new Map(), cut?: { depth: number; seen: (part: CutPart, f: number) => boolean }): [P2, P2][] {
  const depth = cut?.depth ?? Infinity;
  const size = Math.hypot(box[2]! - box[0]!, box[3]! - box[1]!);
  if (!(size > 0)) return [];
  const near = size * 1e-5;
  const mid: P2 = [(box[0]! + box[2]!) / 2, (box[1]! + box[3]!) / 2];
  const rows: Row[] = [];
  const table = new Near<Row>(size * 1e-3);
  /** 두 점이 놓인 직선과 그 위의 구간. make가 아니면 이미 있는 직선만 */
  const row = (p: P2, q: P2, make: boolean): [Row, number, number] | null => {
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (!(l > near)) return null;
    let d: P2 = [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
    if (d[0] < -1e-6 || (d[0] < 1e-6 && d[1] < 0)) d = [-d[0], -d[1]];
    const c = d[0] * (p[1] - mid[1]) - d[1] * (p[0] - mid[0]);
    const [x, y] = [c + 0.7 * size * d[1], 0.6 * c + size * d[0]];
    const same = (r: Row): boolean => Math.abs(r.c - c) <= near && Math.abs(r.d[0] * d[1] - r.d[1] * d[0]) < PARALLEL / 10;
    const r = table.find(x, y, same) ?? (make ? table.add(x, y, (rows.push({ d, c, from: [], to: [], hide: [] }), rows[rows.length - 1]!)) : undefined);
    if (!r) return null;
    const [s, t] = [p, q].map((v) => (v[0] - mid[0]) * r.d[0] + (v[1] - mid[1]) * r.d[1]) as P2;
    return [r, Math.min(s, t), Math.max(s, t)];
  };
  const add = (p: P2, q: P2): void => {
    const got = row(p, q, true);
    got?.[0].from.push(got[1]);
    got?.[0].to.push(got[2]);
  };
  for (const part of parts) {
    const { positions, matrix, origin } = part.mesh;
    let list = known.get(positions);
    if (!list) known.set(positions, (list = axles(part, names)));
    if (!list.length) continue;
    const m = matrix ?? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    const turn = (v: readonly number[]): V3 => [0, 1, 2].map((k) => m[k]! * v[0]! + m[k + 4]! * v[1]! + m[k + 8]! * v[2]!) as V3;
    const move = (v: V3): V3 => along(turn(origin ? along(v, origin, 1) : v), [m[12]!, m[13]!, m[14]!], 1);
    const k = Math.cbrt(Math.abs(dot(cross(turn([1, 0, 0]), turn([0, 1, 0])), turn([0, 0, 1]))));
    const flat = (p: V3): P2 => [dot(p, X), dot(p, Y)];
    /** 면 f가 자르는 평면을 지나는지(위에 닿기만 해도) */
    const met = (f: number): boolean => {
      const { indices: I } = part.mesh;
      const { triStart } = part.faces!;
      let [z0, z1] = [Infinity, -Infinity];
      for (let t = triStart[f]! * 3; t < triStart[f + 1]! * 3; t++) {
        const v = (I ? I[t]! : t) * 3;
        const z = dot(move([positions[v]!, positions[v + 1]!, positions[v + 2]!]), n);
        z0 = Math.min(z0, z);
        z1 = Math.max(z1, z);
      }
      return z0 < depth - near && z1 >= depth - near;
    };
    for (const { o, a, lo, hi, r: r0, faces } of list) {
      if (cut && !faces.some((f) => cut.seen(part, f) || met(f))) continue;
      const r = r0 * k;
      const out = Math.min(over, r / 2);
      const way = a && (turn(a).map((v) => v / k) as V3);
      if (!way || len(cross(way, n)) < PARALLEL) {
        const [p, q] = [lo, hi].map((t) => move(a ? along(o, a, t) : o)) as [V3, V3];
        if (Math.min(dot(p, n), dot(q, n)) - (a ? 0 : r) >= depth - near) continue;
        const [x, y] = flat(p.map((v, i) => (v + q[i]!) / 2) as V3);
        add([x - r - out, y], [x + r + out, y]);
        add([x, y - r - out], [x, y + r + out]);
      } else if (Math.abs(dot(way, n)) < PARALLEL) {
        const [p, q] = [lo - out / k, hi + out / k].map((t) => move(along(o, a, t))) as [V3, V3];
        if (dot(p, n) > depth + near) continue;
        add(flat(p), flat(q));
      }
    }
  }
  for (const s of rows.length ? drawn : []) {
    const got = s.kind === 'line' ? row(s.a, s.b, false) : null;
    got?.[0].hide.push([got[1], got[2]]);
  }
  const list: [P2, P2][] = [];
  for (const { d, c, from, to, hide } of rows) {
    const at = (t: number): P2 => [mid[0] + d[0] * t - d[1] * c, mid[1] + d[1] * t + d[0] * c];
    const gone = runsOf(hide.map((h) => h[0]), hide.map((h) => h[1]), near);
    let j = 0;
    for (const [start, end] of runsOf(from, to, near)) {
      let t = start;
      while (j < gone.length && gone[j]![1] <= t) j++;
      for (let k = j; k < gone.length && gone[k]![0] < end; k++) {
        if (gone[k]![0] > t + near) list.push([at(t), at(gone[k]![0])]);
        t = gone[k]![1];
      }
      if (end > t + near) list.push([at(t), at(end)]);
    }
  }
  return list;
}
/** 겹치거나 맞닿은 구간들을 잇는다(차례대로) */
function runsOf(from: readonly number[], to: readonly number[], near: number): P2[] {
  const s = Float64Array.from(from).sort((p, q) => p - q);
  const e = Float64Array.from(to).sort((p, q) => p - q);
  const out: P2[] = [];
  for (let i = 0, start = 0; i < s.length; i++) {
    if (i + 1 < s.length && s[i + 1]! <= e[i]! + near) continue;
    out.push([s[start]!, e[i]!]);
    start = i + 1;
  }
  return out;
}
