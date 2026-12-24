/**
 * 투영도의 중심선(563차 — 순수, DOM 없음. 투영도 워커 조각): 면의 식에서 축을 찾아, 축이 보는 방향과 나란하면 십자, 옆에서 보면 축을 따라 양쪽으로 조금 나온 선을 만든다.
 *
 * - 축이 있는 면: 원기둥 · 원뿔 · 원환과 돌린 곡면. 같은 곡면을 나눠 적은 면들을 모아 축에서 보았을 때 빈 쪽이 반 바퀴를 넘지 않으면 축으로 친다. 두 면을 매끈하게 잇는 필렛은
 *   두 면이 이루는 각만큼 모자라 늘 반 바퀴보다 짧고(180° − 각), 구멍 · 축 · 보스 · 장원 끝 · 키 홈이 난 구멍은 반 바퀴 이상이라 크기를 견주는 문턱 없이 갈린다
 * - 한 부품에서 축이 같은 것은 선 하나다: 단이 진 구멍과 축, 다른 구멍이 가로질러 끊은 구멍, 마주 보는 두 벽의 구멍. 바닥의 원뿔 · 둥근 바닥(중심이 축 위인 구면)까지 잇는다
 * - 축이 없는 온전한 공은 어느 쪽에서 보아도 십자, 비스듬히 본 축은 긋지 않는다. 면의 식이 없는 그물은 축을 알 수 없다
 * - 한 직선 위에서 겹치는 중심선은 하나로 잇고, 같은 자리에 그려진 직선이 있으면 그만큼 뺀다(보이는 선 · 숨은 선이 중심선보다 앞선다)
 * - 572차: 고른 간격으로 늘어선 줄 · 격자(lattice.ts)는 첫 구멍에서 끝 구멍까지 이어 긋는다. 십자는 그 줄을 따라 놓인다(기운 줄이면 십자도 기운다). 줄 위에 놓인 다른 규격의 구멍도 같다
 * - 571차: 피치원(pitch.ts) 위에 놓인 것은 십자 대신 그 원과, 원의 중심을 보는 짧은 선 하나다. 원의 중심에는 작은 십자. 원끼리 · 그려진 원과 겹치는 것은 직선과 같은 규칙이다
 */
import { shapeKind } from '../facekind';
import type { P2, Seg } from './outline';
import type { Patterns } from './pitch';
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
  /** 571차: 곡면마다의 종류 · 치수 · 범위와, 그것이 모두 같은 축끼리 나눠 갖는 번호 */
  skins: number[][];
  kind: number;
  /** 온 바퀴를 감싼 곡면이 있다(장원의 둥근 끝이 아니다) */
  whole: boolean;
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
export class Near<T> {
  private readonly at = new Map<string, T[]>();
  constructor(private readonly cell: number) {}
  find(x: number, y: number, same: (v: T) => boolean): T | undefined {
    const [i, j] = [x / this.cell, y / this.cell];
    const [a, b] = [Math.floor(i), Math.floor(j)];
    for (const p of [a, i - a < 0.5 ? a - 1 : a + 1])
      for (const q of [b, j - b < 0.5 ? b - 1 : b + 1]) {
        const got = this.at.get(`${p},${q}`)?.find(same);
        if (got !== undefined) return got;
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
export function axles({ mesh, faces: T, surf }: Pick<CutPart, 'faces' | 'surf'> & { mesh: Pick<CutPart['mesh'], 'positions' | 'indices'> }, names: CutNames): Axle[] {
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
  const on = (o: V3, d: V3, make: boolean): Line | undefined => {
    // 나란한 축은 파일이 어느 쪽으로 적었든 한 방향으로(위 · 뒤 · 오른쪽 가운데 먼저 갈리는 것)
    const a = up(d);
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
      const gap = from.length ? gapOf(from, to) : Infinity;
      if (gap > Math.PI + 1e-3 + (4 * grain) / most) continue;
      const got = (l.got ??= { o, a, lo: Infinity, hi: -Infinity, r: 0, faces: [], skins: [], kind: -1, whole: false });
      got.whole ||= gap < 1e-3 + (4 * grain) / most;
      got.skins.push([...sig, z0, z1]);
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
  for (const { o, r, lo: l, hi: h, faces } of whole.values()) if (l.every((v) => v < -0.9 * r) && h.every((v) => v > 0.9 * r)) out.push({ o, a: null, lo: 0, hi: 0, r, faces, skins: [], kind: -1, whole: true });
  // 치수가 같은 축끼리 번호를 나눈다(반지름 칸의 이웃까지만 본다)
  const slack = near * 10;
  const kinds = new Map<number, Axle[]>();
  let count = 0;
  for (const x of out) {
    x.skins.sort((p, q) => p.reduce((n, v, i) => n || (Math.abs(v - q[i]!) > slack ? v - q[i]! : 0), 0));
    const cell = Math.floor(x.r / (2 * slack));
    const same = (y: Axle): boolean => !y.a === !x.a && y.skins.length === x.skins.length && y.skins.every((s, i) => s.every((v, k) => Math.abs(v - x.skins[i]![k]!) <= slack));
    const had = [cell, cell - 1, cell + 1].flatMap((c) => kinds.get(c)?.find(same) ?? [])[0];
    x.kind = had ? had.kind : count++;
    if (!had) kinds.set(cell, [...(kinds.get(cell) ?? []), x]);
  }
  return out;
}
/** 나란한 두 방향이 같은 쪽을 보게: Z · Y · X 가운데 먼저 0이 아닌 칸이 양수 */
export const up = (a: V3): V3 => (a[[2, 1, 0].find((k) => Math.abs(a[k]!) > 1e-6) ?? 0]! < 0 ? (a.map((v) => 0 - v) as V3) : a);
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
  /** 이 직선에 늘어선 구멍들의 처음 · 끝과 간격 */
  beats: { from: number; to: number; step: number }[];
}
/** 2D 원 하나에 놓인 구간들(0 ~ 한 바퀴) */
interface Loop {
  c: P2;
  r: number;
  from: number[];
  to: number[];
  hide: P2[];
  /** 놓인 것 하나의 각과, 고르게 나눈 한 칸의 각 */
  at: number;
  step: number;
}
/** 그은 피치원의 한 토막: 각 t0에서 t1까지(반시계) */
export type Arc = Pick<Loop, 'c' | 'r' | 'at' | 'step'> & { t0: number; t1: number };
export interface Centers {
  /** 두 끝. 늘어선 구멍들을 이은 선이면 첫 구멍까지의 거리와 간격도 */
  lines: [a: P2, b: P2, beat?: P2][];
  arcs: Arc[];
  /** 그은 피치원의 수 */
  circles: number;
  /** 576차: 정면으로 보이는 피치원마다의 원과, 중심선이나 같은 자리에 그려진 원이 있는 각의 구간들(반시계 — 둘째 값이 한 바퀴를 넘기도 한다) */
  wheels: { c: P2; r: number; on: P2[] }[];
  /** 정면으로 보이는 구멍 · 축마다의 자리와 가장 큰 반지름 */
  discs: { p: P2; r: number }[];
}
/**
 * 부품들을 frame에서 본 중심선들(투영도 project.ts와 같은 자리). over는 끝에서 더 나가는 길이(작은 구멍은 반지름의 반까지), drawn은 그 방향에서 그린 선,
 * box는 그 상자. of는 형상마다의 축과 피치원 · 줄 · 격자(같은 형상을 여러 자리 · 여러 방향에서 다시 찾지 않게 부르는 쪽이 기억한다). 단면도면 cut을 준다: depth보다 앞(잘라 낸 쪽)은 빼고,
 * 숨은 선이 없으니 잘리지도 보이지도 않는 구멍의 중심선도 긋지 않는다(짝이 되는 선 없이 자른 자리 위에 떠 보인다). 피치원과 줄도 남아 있는 이웃한 둘 사이만 긋는다
 */
export function centerLines(parts: readonly CutPart[], { X, Y, n }: ViewFrame, over: number, drawn: readonly Seg[], box: readonly number[], of: (part: CutPart) => { axles: readonly Axle[] } & Patterns, cut?: { depth: number; seen: (part: CutPart, f: number) => boolean }): Centers {
  const depth = cut?.depth ?? Infinity;
  const size = Math.hypot(box[2]! - box[0]!, box[3]! - box[1]!);
  if (!(size > 0)) return { lines: [], arcs: [], circles: 0, wheels: [], discs: [] };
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
    const r = table.find(x, y, same) ?? (make ? table.add(x, y, (rows.push({ d, c, from: [], to: [], hide: [], beats: [] }), rows[rows.length - 1]!)) : undefined);
    if (!r) return null;
    const [s, t] = [p, q].map((v) => (v[0] - mid[0]) * r.d[0] + (v[1] - mid[1]) * r.d[1]) as P2;
    return [r, Math.min(s, t), Math.max(s, t)];
  };
  const add = (p: P2, q: P2, step?: number): void => {
    const got = row(p, q, true);
    if (!got) return;
    const [r, from, to] = got;
    r.from.push(from);
    r.to.push(to);
    if (step) r.beats.push({ from, to, step });
  };
  const plus = ([x, y]: P2, w: number): void => {
    add([x - w, y], [x + w, y]);
    add([x, y - w], [x, y + w]);
  };
  const flat = (p: V3): P2 => [dot(p, X), dot(p, Y)];
  const loops: Loop[] = [];
  const discs: Centers['discs'] = [];
  // 자리 허용 값(구멍 지름의 200분의 1)까지 어긋난 원도 이웃 칸 안에 들게
  const ring = new Near<Loop>(size * 1e-2);
  const loop = (c: P2, r: number, slack: number): [number, number, Loop | undefined] => {
    const [x, y] = [c[0] - mid[0] + 0.7 * r, c[1] - mid[1] + 0.6 * r];
    return [x, y, ring.find(x, y, (l) => Math.hypot(l.c[0] - c[0], l.c[1] - c[1]) <= slack && Math.abs(l.r - r) <= slack)];
  };
  /** 정면으로 보이는 피치원 하나와, 그 위에 그은 것들의 자리 · 구간 */
  type Wheel = { c: P2; r: number; slack: number; step: number; at: P2[]; seen: P2[]; arcs: P2[] };
  /** 정면으로 보이는 줄 하나: 첫 자리 o에서 u 쪽으로 l만큼, 거기 놓인 것들과 그 가운데 십자를 그은 것들 */
  type Rail = { o: P2; u: P2; l: number; step: number; slack: number; at: P2[]; seen: P2[] };
  const ahead = ({ o, u }: Rail, p: P2): number => (p[0] - o[0]) * u[0] + (p[1] - o[1]) * u[1];
  const onRail = ({ o, u }: Rail, t: number): P2 => [o[0] + u[0] * t, o[1] + u[1] * t];
  // 피치원과 줄 위의 자리들: 다른 부품(그 구멍에 꽂힌 볼트 · 맞댄 플랜지)의 축도 같은 자리면 십자가 아니라 같은 짧은 선이다(줄이면 같은 십자)
  type Spot = { p: P2; wheels: Wheel[]; rails: Rail[] };
  const spots = new Near<Spot>(size * 1e-2);
  const spot = (p: P2, slack: number): Spot | undefined => spots.find(p[0] - mid[0], p[1] - mid[1], (x) => Math.hypot(x.p[0] - p[0], x.p[1] - p[1]) <= slack);
  const seats = parts.flatMap((part) => {
    const { matrix, origin } = part.mesh;
    const { axles: list, rounds, arrays } = of(part);
    if (!list.length) return [];
    const m = matrix ?? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    const turn = (v: readonly number[]): V3 => [0, 1, 2].map((k) => m[k]! * v[0]! + m[k + 4]! * v[1]! + m[k + 8]! * v[2]!) as V3;
    const move = (v: V3): V3 => along(turn(origin ? along(v, origin, 1) : v), [m[12]!, m[13]!, m[14]!], 1);
    const k = Math.cbrt(Math.abs(dot(cross(turn([1, 0, 0]), turn([0, 1, 0])), turn([0, 0, 1]))));
    const front = (a: V3): boolean => len(cross(turn(a).map((v) => v / k), n)) < PARALLEL;
    const wheels = rounds.flatMap((q): Wheel[] => (front(q.a) ? [{ c: flat(move(q.c)), r: q.r * k, slack: Math.max(near, q.tol * k), step: TURN / q.slots, at: q.at.map((p) => flat(move(p))), seen: [], arcs: [] }] : []));
    const rails = arrays.flatMap((q) =>
      front(q.axis)
        ? q.strands.map((s): Rail => {
            const [o, e] = [flat(move(s.from)), flat(move(s.to))];
            const l = Math.hypot(e[0] - o[0], e[1] - o[1]);
            return { o, u: [(e[0] - o[0]) / l, (e[1] - o[1]) / l], l, step: s.step * k, slack: Math.max(near, 2 * q.tol * k), at: s.at.map((p) => flat(move(p))), seen: [] };
          })
        : [],
    );
    const put = (p: P2, slack: number): Spot => spot(p, slack) ?? spots.add(p[0] - mid[0], p[1] - mid[1], { p, wheels: [], rails: [] });
    for (const w of wheels) for (const p of w.at) put(p, w.slack).wheels.push(w);
    for (const q of rails) for (const p of q.at) put(p, q.slack / 2).rails.push(q);
    return [{ part, list, turn, move, k, wheels, rails }];
  });
  for (const { part, list, turn, move, k, wheels, rails } of seats) {
    /** 면 f가 자르는 평면을 지나는지(위에 닿기만 해도) */
    const met = (f: number): boolean => {
      const { indices: I, positions } = part.mesh;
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
    /** 축을 끝에서 본 것 하나: 피치원 위면(규격이 달라도) 그 원과 중심을 보는 짧은 선, 줄 위면 그 줄을 따라 놓은 십자, 아니면 십자 */
    const mark = (p: P2, r: number, out: number): void => {
      discs.push({ p, r });
      const had = spot(p, Math.max(near, r / 100));
      const own = had?.wheels.length ? had.wheels : wheels.filter((w) => Math.abs(Math.hypot(p[0] - w.c[0], p[1] - w.c[1]) - w.r) <= w.slack);
      const lined = had?.rails.length
        ? had.rails
        : rails.filter((q) => {
            const t = ahead(q, p);
            const [x, y] = onRail(q, Math.min(q.l, Math.max(0, q.step * Math.round(t / q.step))));
            return Math.hypot(p[0] - x, p[1] - y) <= q.slack;
          });
      for (const q of lined) q.seen.push(p);
      if (!own.length) {
        for (const q of lined) add(onRail(q, ahead(q, p) - r - out), onRail(q, ahead(q, p) + r + out));
        const [q] = lined;
        if (!q) plus(p, r + out);
        else if (lined.every(({ u }) => Math.abs(u[0] * q.u[1] - u[1] * q.u[0]) < PARALLEL)) {
          const [x, y] = onRail(q, ahead(q, p));
          add([x - q.u[1] * (r + out), y + q.u[0] * (r + out)], [x + q.u[1] * (r + out), y - q.u[0] * (r + out)]);
        }
        return;
      }
      for (const w of own) {
        const d = Math.hypot(p[0] - w.c[0], p[1] - w.c[1]);
        const u: P2 = [(p[0] - w.c[0]) / d, (p[1] - w.c[1]) / d];
        // 원에 견주어 큰 구멍의 선이 원의 중심까지 가지 않게
        const back = Math.min(r + out, Math.max(r, 0.9 * w.r));
        add([p[0] - u[0] * back, p[1] - u[1] * back], [p[0] + u[0] * (r + out), p[1] + u[1] * (r + out)]);
        const t = Math.atan2(u[1], u[0]);
        w.arcs.push([t - (r + out) / w.r, t + (r + out) / w.r]);
        w.seen.push(p);
      }
    };
    for (const { o, a, lo, hi, r: r0, faces } of list) {
      if (cut && !faces.some((f) => cut.seen(part, f) || met(f))) continue;
      const r = r0 * k;
      const out = Math.min(over, r / 2);
      const way = a && (turn(a).map((v) => v / k) as V3);
      if (!way || len(cross(way, n)) < PARALLEL) {
        const [p, q] = [lo, hi].map((t) => move(a ? along(o, a, t) : o)) as [V3, V3];
        if (Math.min(dot(p, n), dot(q, n)) - (a ? 0 : r) >= depth - near) continue;
        mark(flat(p.map((v, i) => (v + q[i]!) / 2) as V3), r, out);
      } else if (Math.abs(dot(way, n)) < PARALLEL) {
        const [p, q] = [lo - out / k, hi + out / k].map((t) => move(along(o, a, t))) as [V3, V3];
        if (dot(p, n) > depth + near) continue;
        add(flat(p), flat(q));
      }
    }
  }
  for (const { c, r, slack, step, at, seen, arcs } of seats.flatMap((x) => x.wheels)) {
    if (!seen.length) continue;
    const turnOf = (p: P2): number => Math.atan2(p[1] - c[1], p[0] - c[0]);
    const near2 = (l: readonly P2[], p: P2): boolean => l.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) <= slack);
    const gone = cut ? at.filter((p) => !near2(seen, p)) : [];
    if (!gone.length) arcs.push([0, TURN]);
    else {
      const turns = [...seen.map((p) => ({ t: turnOf(p), on: true })), ...gone.map((p) => ({ t: turnOf(p), on: false }))].sort((p, q) => p.t - q.t);
      turns.forEach(({ t, on }, i) => {
        const to = turns[i + 1] ?? { t: turns[0]!.t + TURN, on: turns[0]!.on };
        if (on && to.on && seen.length > 1) arcs.push([t, to.t]);
      });
    }
    const [x, y, had] = loop(c, r, slack);
    const l = had ?? ring.add(x, y, (loops.push({ c, r, from: [], to: [], hide: [], at: turnOf(at[0]!), step }), loops[loops.length - 1]!));
    for (const [s, e] of arcs)
      wind(s, e, (p, q) => {
        l.from.push(p);
        l.to.push(q);
      });
    plus(c, Math.min(over, r / 2));
  }
  for (const q of seats.flatMap((x) => x.rails)) {
    if (!q.seen.length) continue;
    // 단면도에서는 남아 있는 이웃한 둘 사이만
    const on = q.at.map((p) => !cut || q.seen.some((s) => Math.hypot(s[0] - p[0], s[1] - p[1]) <= q.slack));
    const at = q.at.map((p) => ahead(q, p));
    for (let i = 0, j = 0; i < at.length; i = j + 1) {
      for (j = i; on[i] && on[j + 1]; j++);
      if (j > i) add(onRail(q, at[i]!), onRail(q, at[j]!), q.step);
    }
  }
  for (const s of rows.length ? drawn : []) {
    if (s.kind === 'line') {
      const got = row(s.a, s.b, false);
      got?.[0].hide.push([got[1], got[2]]);
    } else if (s.kind === 'conic' && loops.length) {
      const r = Math.hypot(...s.u);
      if (Math.abs(Math.hypot(...s.v) - r) > near || Math.abs(s.u[0] * s.v[0] + s.u[1] * s.v[1]) > near * r) continue;
      const l = loop(s.c, r, near)[2];
      const at = Math.atan2(s.u[1], s.u[0]);
      const hand = Math.sign(s.u[0] * s.v[1] - s.u[1] * s.v[0]);
      const [p, q] = [at + hand * s.t0, at + hand * s.t1];
      if (l) wind(Math.min(p, q), Math.max(p, q), (...x) => l.hide.push(x));
    }
  }
  const lines: Centers['lines'] = [];
  for (const { d, c, from, to, hide, beats } of rows) {
    const at = (t: number): P2 => [mid[0] + d[0] * t - d[1] * c, mid[1] + d[1] * t + d[0] * c];
    for (const [s, e] of bare(from, to, hide, near)) {
      const beat = beats.find((q) => q.from < e - near && q.to > s + near);
      lines.push([at(s), at(e), ...(beat ? [[beat.from - s, beat.step] as P2] : [])] as Centers['lines'][number]);
    }
  }
  const arcs: Arc[] = [];
  const wheels: Centers['wheels'] = [];
  let circles = 0;
  for (const { c, r, from, to, hide, at, step } of loops) {
    const left = bare(from, to, hide, near / r);
    if (left.length) circles++;
    wheels.push({ c, r, on: ringed(runsOf(from, to, near / r), near / r) });
    ringed(left, near / r);
    for (const [t0, t1] of left) arcs.push({ c, r, at, step, ...(t1 - t0 >= TURN - near / r ? { t0: at, t1: at + TURN } : { t0, t1 }) });
  }
  return { lines, arcs, circles, wheels, discs };
}
/** 0도에서 갈린 두 토막은 하나로 */
function ringed(list: P2[], near: number): P2[] {
  const [first, last] = [list[0], list[list.length - 1]];
  if (list.length > 1 && first![0] <= near && last![1] >= TURN - near) {
    last![1] = first![1] + TURN;
    list.shift();
  }
  return list;
}
/** 각 s에서 e까지를 0 ~ 한 바퀴 안의 구간 하나나 둘로 */
function wind(s: number, e: number, put: (s: number, e: number) => unknown): void {
  if (e - s >= TURN - 1e-9) {
    put(0, TURN);
    return;
  }
  const from = s - TURN * Math.floor(s / TURN);
  const to = from + e - s;
  put(from, Math.min(to, TURN));
  if (to > TURN) put(0, to - TURN);
}
/** 구간들을 이은 뒤 이미 그려진 자리(hide)를 뺀 것들 */
function bare(from: readonly number[], to: readonly number[], hide: readonly P2[], near: number): P2[] {
  const list: P2[] = [];
  const gone = runsOf(hide.map((h) => h[0]), hide.map((h) => h[1]), near);
  let j = 0;
  for (const [start, end] of runsOf(from, to, near)) {
    let t = start;
    while (j < gone.length && gone[j]![1] <= t) j++;
    for (let k = j; k < gone.length && gone[k]![0] < end; k++) {
      if (gone[k]![0] > t + near) list.push([t, gone[k]![0]]);
      t = gone[k]![1];
    }
    if (end > t + near) list.push([t, end]);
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
