/**
 * 체결 부품 찾기(593차 — 순수, DOM 없음. 검사 워커 check.worker.ts가 화면 밖에서 돌린다): 바디마다 볼트 · 너트 · 와셔 꼴의 고리 · 멈춤 나사 · 둥근 막대인지를 면의 식으로 읽고, 볼트마다 지나는 부품과 조이는 두께,
 * 너트나 나사 구멍에 물린 길이, 끝이 나온 길이를 축을 따라 잰다. 이름은 보지 않는다(fasttable.ts가 이름과 견준다).
 *
 * - 볼트로 보는 것은 머리가 공구로 돌리는 꼴일 때뿐이다: 바깥 육각이거나, 둥근 머리(기둥 · 접시 · 둥근 윗면)에 공구 홈이 있을 때. 홈이 없으면 핀 · 리벳 · 단이 진 축과 가를 수 없어 'head'로 둔다
 * - 너트는 가운데가 뚫린 육각 기둥이고 높이가 구멍 지름의 1.8배까지다(더 길면 스페이서일 수 있다). 고리는 두께가 테의 너비를 넘지 않는 것 — 와셔인지는 볼트에 끼워 있을 때만 안다
 * - 길이는 머리 밑에서 끝까지, 접시머리는 머리 위에서 끝까지, 머리가 없으면 온 길이. 조이는 두께도 같은 자리에서 첫 너트나 나사 구멍의 입구까지라, 조이는 두께 + 물린 길이 + 나온 길이가 볼트의 길이다
 * - 나사 구멍으로 보는 것은 축의 끝 쪽 마지막 구멍의 지름이 자루보다 크지 않을 때다(골지름으로 그렸거나 자루와 같은 지름). 온 바퀴 도는 벽과 장공 · 반쪽 벽을 끼움 표와 같이 읽는다(fits.ts)
 *
 * 일의 양: 형상마다 삼각형을 축의 후보(셋까지)만큼과 구멍 찾기 한 번, 볼트마다 상자 나무에서 축이 걸치는 구멍만
 */
import { shapeKind } from '../facekind';
import { across, along, cross, dot, type FitSeat, len, lines, placing, readShape, type Shape, solidAt, sub, toSeg, unit, type V3 } from './fits';
import type { HoleShape } from './holes';
import { Boxes } from './project';

/** 꼴: bolt 머리를 공구로 돌리는 것, head 둥근 머리에 공구 홈이 없는 것, set 머리 없이 끝에 공구 홈이 있는 것, rod 둥근 막대, nut 육각 너트, ring 얇은 고리 */
export type Make = 'bolt' | 'head' | 'set' | 'rod' | 'nut' | 'ring';
/** 머리: hex 바깥 육각, socket 기둥머리에 육각 홈, cheese 기둥머리에 다른 홈이거나 홈 없음, sunk 접시, pan 둥근 윗면 */
export type Head = 'hex' | 'socket' | 'cheese' | 'sunk' | 'pan';
export interface Body {
  make: Make;
  head?: Head;
  /** 축 위의 점과 방향. 볼트는 머리에서 끝 쪽 */
  o: V3;
  a: V3;
  /** 길이를 재는 두 끝(o에서). 볼트는 머리 밑(접시머리는 머리 위)과 끝, 너트와 고리는 두 면 */
  lo: number;
  hi: number;
  /** 자루의 가장 굵은 지름 · 너트와 고리의 구멍 지름 */
  d: number;
  /** 자루에 있는 더 가는 원기둥이나 나사산의 골, 너트 구멍의 나사산 바깥 */
  thin?: number;
  /** 나사산을 곡면으로 그렸다 */
  thread?: true;
  /** 어깨 볼트의 어깨 지름 */
  shoulder?: number;
  /** 끝의 모따기처럼 좁아지는 데의 길이(618차) */
  point?: number;
  /** 한쪽이 막힌 모자 너트(618차) */
  cap?: true;
  /** 굵기가 바뀌는 자루의 토막들: 자리와 지름(617차) */
  steps?: { lo: number; hi: number; d: number }[];
  /** 머리의 폭(육각이면 맞변 거리) · 고리의 바깥지름, 머리의 높이 */
  wide: number;
  high: number;
  /**
   * 공구가 무는 육각(609차): out 바깥 육각, in 육각 홈. s는 맞변. lo ~ hi는 o에서 공구 쪽으로 잰 높이 — 볼트는 끝의 반대쪽이 +, 너트는 a 쪽이 +.
   * 공구 홈이 있는데 육각이 아니면(십자 · 별 모양 · 일자) rec이고 s는 홈을 두른 원의 지름(610차), 돌릴 데가 없으면 없음
   */
  drive?: Drive;
}
export interface Drive {
  how: 'out' | 'in' | 'rec';
  s: number;
  lo: number;
  hi: number;
}
/** 볼트가 지나는 것 하나. lo ~ hi는 머리 밑에서 잰, 볼트를 둘러싼 살의 범위 */
export interface Pass {
  seat: number;
  lo: number;
  hi: number;
  /** 구멍의 지름과 두 축이 어긋난 거리 */
  d: number;
  off: number;
  faces: number[];
  /** 막힌 구멍 */
  blind?: true;
  /** 어느 쪽이 열렸는지 모르는 구멍(618차) */
  open?: true;
  /** 너트와 고리가 아니면 그 구멍의 벽들(볼트가 닿지 않은 데까지 — 618차): 자리와 지름. 모따기는 벽이 아니다 */
  walls?: { lo: number; hi: number; d: number }[];
  /** 턱이 진 자루의 가는 데에 끼워졌다(너트는 물렸다): 거기의 지름. round면 그 구멍과 같은 축의 둥근 몸(베어링 · 부시 · 풀리)이다 */
  on?: number;
  round?: true;
  /** 그 바디가 읽은 꼴 */
  make?: Make;
}
export interface Found extends Body {
  seat: number;
  /** 볼트 · 막대: 지나는 것들(머리 쪽부터) */
  passes?: Pass[];
  /** 물린 데를 찾지 못했는데 끝 둘레에 살이 있다(나사산을 곡면으로 그린 구멍일 수 있다) */
  buried?: true;
}
export interface FastenRequest {
  id: number;
  type: 'fasteners';
  shapes: HoleShape[];
  seats: FitSeat[];
}
export interface FastenResult {
  list: Found[];
  unread: number;
}
export interface FastenResponse {
  id: number;
  type: 'fasteners';
  result: FastenResult;
}

const TURN = 2 * Math.PI;
/** 볼트로 볼 자루와 구멍의 두 축의 각 */
const LEAN = Math.sin((5 * Math.PI) / 180);

/** 축 둘레로 도는 면 */
interface Turned {
  kind: 'cylinder' | 'cone' | 'round' | 'free';
  out: boolean;
  z0: number;
  z1: number;
  r0: number;
  r1: number;
  /** 원뿔: 높은 쪽으로 넓어지면 양수인 반각 */
  half: number;
}
/** 축에 수직인 평면(밖을 보는 쪽)과, 축에서 가장 가까운 · 먼 거리 */
interface Cap {
  up: 1 | -1;
  z: number;
  r0: number;
  r1: number;
}
/** 그 밖의 면. dist는 축과 나란한 평면이면 축까지의 거리(밖을 보면 양수), turn은 그 방향 */
interface Side {
  dist: number | null;
  turn: number;
  inward: boolean;
  z0: number;
  z1: number;
  r1: number;
  area: number;
}

/** 여섯 방향이 60°씩 놓인, 축에서 같은 거리의 평면들 */
function hexagon(list: readonly Side[]): { r: number; z0: number; z1: number; list: Side[] } | null {
  for (const x of list.slice().sort((p, q) => q.area - p.area).slice(0, 4)) {
    const r = Math.abs(x.dist!);
    const same = list.filter((q) => Math.abs(Math.abs(q.dist!) - r) <= 0.01 * r);
    const ways = new Set<number>();
    const good = same.filter((q) => {
      const k = ((q.turn - x.turn) / TURN) * 6;
      if (Math.abs(k - Math.round(k)) > 0.02) return false;
      ways.add(((Math.round(k) % 6) + 6) % 6);
      return true;
    });
    if (ways.size === 6) return { r, z0: Math.min(...good.map((q) => q.z0)), z1: Math.max(...good.map((q) => q.z1)), list: good };
  }
  return null;
}

/** 바디 하나의 꼴. 체결 부품의 꼴이 아니면 null */
export function readBody(s: HoleShape): Body | null {
  const { positions: P, indices: I, triStart, params } = s;
  const vert = (t: number): V3 => {
    const v = (I ? I[t]! : t) * 3;
    return [P[v]!, P[v + 1]!, P[v + 2]!];
  };
  const nf = s.kinds.length;
  const kinds = Array.from({ length: nf }, (_, f) => shapeKind(s, f, s.faceNames));
  const axis = (f: number): V3 => unit([params[f * 8 + 2]!, params[f * 8 + 3]!, params[f * 8 + 4]!]);
  const base = (f: number): V3 => [params[f * 8 + 5]!, params[f * 8 + 6]!, params[f * 8 + 7]!];
  const [lo, hi]: [V3, V3] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  for (let i = 0; i < P.length; i++) {
    lo[i % 3] = Math.min(lo[i % 3]!, P[i]!);
    hi[i % 3] = Math.max(hi[i % 3]!, P[i]!);
  }
  const size = len(sub(hi, lo));
  if (!(size > 0)) return null;
  const near = size * 2e-5;
  const area = Float64Array.from({ length: nf }, (_, f) => {
    let n = 0;
    for (let t = triStart[f]! * 3; t < triStart[f + 1]! * 3; t += 3) {
      const p = vert(t);
      n += len(cross(sub(vert(t + 1), p), sub(vert(t + 2), p))) / 2;
    }
    return n;
  });
  const total = area.reduce((n, v) => n + v, 0);
  // 축의 후보: 원기둥 · 원뿔 · 원환의 축을 넓은 차례로 셋
  const drums = kinds.flatMap((k, f) => (area[f]! > 0 && (k === 'cylinder' || k === 'cone' || k === 'torus') ? [{ f, o: base(f), a: axis(f) }] : []));
  if (!drums.length) return null;
  const group = lines(drums, lo.map((v, k) => (v + hi[k]!) / 2) as V3, near);
  const wide = new Map<number, number>();
  drums.forEach(({ f }, i) => wide.set(group[i]!, (wide.get(group[i]!) ?? 0) + area[f]!));
  for (const [k] of [...wide].sort((p, q) => q[1] - p[1]).slice(0, 3)) {
    const got = around(drums[k]!.o, drums[k]!.a);
    if (got) return got;
  }
  return null;

  function around(o: V3, a: V3): Body | null {
    const X = unit(cross(a, Math.abs(a[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0]));
    const Y = cross(a, X);
    const [turns, caps, sides]: [Turned[], Cap[], Side[]] = [[], [], []];
    let [Z0, Z1] = [Infinity, -Infinity];
    /** 축에서 살짝 비킨 직선이 겉면을 지나는 자리(들어가면 +1) */
    const cuts: [number, number][] = [];
    const bias: [number, number] = [size * 1.37e-4, size * 0.83e-4];
    for (let f = 0; f < nf; f++) {
      if (!(area[f]! > 0)) continue;
      let [z0, z1, r0, r1, radial, twist, sum] = [Infinity, -Infinity, Infinity, 0, 0, 0, 0];
      const turnSum: V3 = [0, 0, 0];
      const kind = kinds[f]!;
      for (let t = triStart[f]! * 3; t < triStart[f + 1]! * 3; t += 3) {
        const q = [0, 1, 2].map((c) => {
          const p = sub(vert(t + c), o);
          return [dot(p, X), dot(p, Y), dot(p, a)] as V3;
        }) as [V3, V3, V3];
        const n = cross(sub(q[1], q[0]), sub(q[2], q[0]));
        const m = [0, 1, 2].map((c) => (q[0][c]! + q[1][c]! + q[2][c]!) / 3) as V3;
        const l = Math.hypot(m[0], m[1]) || 1;
        radial += (n[0] * m[0] + n[1] * m[1]) / l;
        twist += Math.abs(n[1] * m[0] - n[0] * m[1]) / l;
        sum += len(n);
        for (let c = 0; c < 3; c++) turnSum[c] = turnSum[c]! + n[c]!;
        for (const v of q) {
          const r = Math.hypot(v[0], v[1]);
          if (v[2] < z0) z0 = v[2];
          if (v[2] > z1) z1 = v[2];
          if (r < r0) r0 = r;
          if (r > r1) r1 = r;
        }
        // 축을 둘러싼 삼각형이면 안쪽 거리는 0이고, 아니면 변까지
        const w = q.map((v, c) => v[0] * q[(c + 1) % 3]![1] - v[1] * q[(c + 1) % 3]![0]);
        if (w.every((v) => v >= 0) || w.every((v) => v <= 0)) r0 = 0;
        else if (kind === 'plane')
          q.forEach((v, c) => {
            const e = sub(q[(c + 1) % 3]!, v);
            const u = Math.max(0, Math.min(1, -(v[0] * e[0] + v[1] * e[1]) / (e[0] ** 2 + e[1] ** 2 || 1)));
            r0 = Math.min(r0, Math.hypot(v[0] + u * e[0], v[1] + u * e[1]));
          });
        const h = q.map((v) => [v[0] - bias[0], v[1] - bias[1]] as const);
        const g = h.map((v, c) => v[0] * h[(c + 1) % 3]![1] - v[1] * h[(c + 1) % 3]![0]);
        if ((g[0]! > 0 && g[1]! > 0 && g[2]! > 0) || (g[0]! < 0 && g[1]! < 0 && g[2]! < 0)) cuts.push([(g[1]! * q[0][2] + g[2]! * q[1][2] + g[0]! * q[2][2]) / (g[0]! + g[1]! + g[2]!), n[2] < 0 ? 1 : -1]);
      }
      Z0 = Math.min(Z0, z0);
      Z1 = Math.max(Z1, z1);
      const [fa, fo] = [axis(f), base(f)];
      const lined = len(cross(fa, a)) < 1e-3;
      const on = len(across(sub(fo, o), a)) <= near * 2;
      const out = radial > 0;
      if (kind === 'cylinder' && lined && on) turns.push({ kind: 'cylinder', out, z0, z1, r0: params[f * 8]!, r1: params[f * 8]!, half: 0 });
      else if (kind === 'cone' && lined && on) turns.push({ kind: 'cone', out, z0, z1, r0, r1, half: params[f * 8 + 1]! * (dot(fa, a) > 0 ? 1 : -1) });
      else if ((kind === 'torus' && lined && on) || (kind === 'sphere' && on)) turns.push({ kind: 'round', out, z0, z1, r0, r1, half: 0 });
      else if (kind === 'plane' && lined) caps.push({ up: turnSum[2]! > 0 ? 1 : -1, z: dot(sub(fo, o), a), r0, r1 });
      else if (kind !== 'plane' && kind !== 'cylinder' && kind !== 'cone' && twist <= 0.16 * sum) turns.push({ kind: 'free', out, z0, z1, r0, r1, half: 0 });
      else {
        const flat = kind === 'plane' && Math.abs(dot(fa, a)) < 2e-3;
        const n = unit([turnSum[0]!, turnSum[1]!, 0]);
        const at = sub(fo, o);
        sides.push({ dist: flat ? n[0] * dot(at, X) + n[1] * dot(at, Y) : null, turn: Math.atan2(n[1], n[0]), inward: radial < 0, z0, z1, r1, area: area[f]! });
      }
    }
    // 꼭짓점은 float32라 끝자리가 흔들린다: 평평한 끝은 면의 식으로
    const crisp = (z: number): number => caps.find((c) => Math.abs(c.z - z) <= size * 1e-6)?.z ?? z;
    [Z0, Z1] = [crisp(Z0), crisp(Z1)];
    // 축 위의 살
    cuts.sort((p, q) => p[0] - q[0]);
    const solid: [number, number][] = [];
    let depth = 0;
    for (const [z, w] of cuts) {
      if (!depth) solid.push([z, z]);
      depth += w;
      if (!depth) solid[solid.length - 1]![1] = z;
    }
    const flats = sides.filter((q) => q.dist !== null);
    const hex = hexagon(flats.filter((q) => q.dist! > 0));
    const [outer, inner] = [turns.filter((t) => t.out), turns.filter((t) => !t.out)];
    /** 읽은 것으로 치지 않은 면의 넓이가 겉넓이의 이만큼을 넘으면 다른 부품이다 */
    const spare = (known: readonly Side[]): boolean => sides.reduce((n, q) => n + (known.includes(q) ? 0 : q.area), 0) > 0.12 * total;
    const made = (x: Omit<Body, 'o' | 'a' | 'lo' | 'hi'>, from: number, to: number): Body => {
      const s1 = to < from ? -1 : 1;
      return { ...x, o: along(o, a, from), a: [a[0] * s1, a[1] * s1, a[2] * s1], lo: 0, hi: Math.abs(to - from) };
    };
    const body = (t: Turned): boolean => t.kind === 'cylinder' || t.kind === 'free';
    const holed = !solid.length && inner.some(body);

    if (hex) {
      [hex.z0, hex.z1] = [crisp(hex.z0), crisp(hex.z1)];
      const tall = hex.z1 - hex.z0;
      if (spare(hex.list) && spare(sides.filter((q) => q.inward || hex.list.includes(q)))) return null;
      /** 육각의 안쪽 원기둥들 */
      const bore = inner.filter(body);
      const nut = (from: number, to: number, cap = false): Body | null => {
        const b = 2 * Math.min(...bore.map((t) => t.r0));
        const [w, h] = [(2 * hex.r) / b, Math.abs(to - from) / b];
        const top = 2 * Math.max(...bore.filter((t) => t.r1 < 0.62 * b).map((t) => t.r1));
        return w > 1.25 && w < 3.2 && h > 0.2 && h <= 1.8 ? made({ make: 'nut', d: b, ...(cap ? { cap: true as const } : {}), ...(top > b * 1.001 ? { thin: top } : {}), ...(bore.some((t) => t.kind === 'free') ? { thread: true as const } : {}), wide: 2 * hex.r, high: Math.abs(to - from), drive: { how: 'out', s: 2 * hex.r, lo: to > from ? hex.z0 - from : from - hex.z1, hi: to > from ? hex.z1 - from : from - hex.z0 } }, from, to) : null;
      };
      if (holed) return hex.z0 - Z0 + Z1 - hex.z1 <= 1.2 * tall ? nut(Z0, Z1) : null;
      const S = Z1 - hex.z1 >= hex.z0 - Z0 ? 1 : -1;
      const [end, tip, far] = S > 0 ? [hex.z1, Z1, Z0] : [hex.z0, Z0, Z1];
      const beyond = outer.filter((t) => S * ((t.z0 + t.z1) / 2 - end) > 0);
      const stem = beyond.filter((t) => body(t) && t.r1 <= 0.8 * hex.r);
      if (!stem.length) {
        // 모자 너트: 한쪽이 막힌 구멍
        const deep = bore.filter((t) => t.r1 < 0.85 * hex.r);
        const from = S > 0 ? Z0 : Z1;
        const to = solid.length ? (S > 0 ? solid[0]![0] : solid[solid.length - 1]![1]) : from;
        return deep.length && beyond.some((t) => t.kind === 'round' || t.kind === 'free') ? nut(from, to, true) : null;
      }
      if (S * ((S > 0 ? hex.z0 : hex.z1) - far) > 0.6 * tall || beyond.some((t) => t.r1 > 0.8 * hex.r && S * ((t.z0 + t.z1) / 2 - end) > 0.6 * tall)) return null;
      const r = Math.max(...stem.map((t) => t.r1));
      const seats = caps.filter((c) => c.up === S && c.r1 > 1.08 * r && S * (c.z - end) > -near && S * (tip - c.z) > near);
      const from = seats.length ? S * Math.max(...seats.map((c) => S * c.z)) : end;
      return bolt('bolt', 'hex', from, tip, stem, 2 * hex.r, Math.abs(from - far), { how: 'out', s: 2 * hex.r, lo: S > 0 ? from - hex.z1 : hex.z0 - from, hi: S > 0 ? from - hex.z0 : hex.z1 - from });
    }

    if (holed) {
      const rims = outer.filter(body);
      if (!rims.length || spare([])) return null;
      const [ri, ro] = [Math.min(...inner.filter(body).map((t) => t.r0)), Math.max(...rims.map((t) => t.r1))];
      return Z1 - Z0 <= ro - ri ? made({ make: 'ring', d: 2 * ri, wide: 2 * ro, high: Z1 - Z0 }, Z0, Z1) : null;
    }
    if (!solid.length) return null;

    /** 끝 far(축의 S 쪽을 보고)에 공구 홈이 있는지: 축 위가 비었고, 안을 보는 돌지 않은 면이 둘 넘게 거기서 시작한다 */
    const slotted = (far: number, S: number, r: number, high: number): Side[] => {
      const empty = S > 0 ? solid[0]![0] - far : far - solid[solid.length - 1]![1];
      const list = sides.filter((q) => q.inward && q.r1 <= 0.93 * r && S * ((S > 0 ? q.z0 : q.z1) - far) <= 0.4 * high && S * ((S > 0 ? q.z1 : q.z0) - far) <= Math.max(1.3 * high, 1.6 * r));
      return empty >= 0.1 * r && list.length > 1 ? list : [];
    };
    /** 공구 홈의 육각, 아니면 홈을 두른 원. 높이는 from에서 끝의 반대쪽으로 */
    const keyed = (drive: readonly Side[], from: number, S: number): Drive | undefined => {
      const six = hexagon(drive.filter((q) => q.dist !== null));
      if (!six && !drive.length) return undefined;
      const [z0, z1] = six ? [six.z0, six.z1] : [Math.min(...drive.map((q) => q.z0)), Math.max(...drive.map((q) => q.z1))];
      return { how: six ? 'in' : 'rec', s: 2 * (six ? six.r : Math.max(...drive.map((q) => q.r1))), lo: S > 0 ? from - z1 : z0 - from, hi: S > 0 ? from - z0 : z1 - from };
    };
    for (const S of [1, -1] as const) {
      const [tip, far] = S > 0 ? [Z1, Z0] : [Z0, Z1];
      const past = (z: number): Turned[] => outer.filter((t) => S * ((t.z0 + t.z1) / 2 - z) > 0);
      // 머리 밑이 평평한 것
      const flat = caps
        .filter((c) => c.up === S && S * (tip - c.z) > near)
        .sort((p, q) => q.r1 - p.r1)
        .find((c) => {
          const stem = past(c.z).filter(body);
          const r = Math.max(...stem.map((t) => t.r1));
          return stem.length && c.r1 >= 1.2 * r && c.r0 <= 1.35 * r && c.r1 <= 3.4 * r;
        });
      // 접시: 끝 쪽으로 좁아지는 원뿔이 자루에 닿는다
      const sink = outer.find((t) => {
        if (t.kind !== 'cone' || t.half * S >= 0 || Math.abs(t.half) < 0.6 || Math.abs(t.half) > 1.09) return false;
        const stem = past(S > 0 ? t.z1 : t.z0).filter(body);
        const r = Math.max(...stem.map((q) => q.r1));
        return stem.length && t.r1 >= 1.5 * r && t.r0 <= 1.25 * r && S * ((S > 0 ? t.z0 : t.z1) - far) <= 0.7 * r;
      });
      if (!flat && !sink) continue;
      const seat = sink ? (S > 0 ? sink.z1 : sink.z0) : flat!.z;
      const stem = past(seat).filter(body);
      const r = Math.max(...stem.map((t) => t.r1));
      const top = outer.filter((t) => !stem.includes(t) && S * ((t.z0 + t.z1) / 2 - seat) <= 0);
      const R = Math.max(...top.map((t) => t.r1));
      const high = Math.abs(seat - far);
      if (!(R > 1.2 * r) || R > 3.4 * r || high > 3.4 * r || past(seat).some((t) => t.r1 > 1.35 * r)) continue;
      const drive = slotted(far, S, R, high);
      if (spare(drive)) continue;
      const pillar = top.some((t) => t.kind === 'cylinder' && t.r1 >= 0.97 * R && t.z1 - t.z0 >= 0.55 * high);
      const head: Head = sink ? 'sunk' : !pillar ? 'pan' : hexagon(drive.filter((q) => q.dist !== null)) ? 'socket' : 'cheese';
      return bolt(drive.length ? 'bolt' : 'head', head, sink ? far : seat, tip, stem, 2 * R, high, keyed(drive, sink ? far : seat, S));
    }
    // 머리가 없는 것: 거의 같은 굵기로 이어지는 둥근 막대
    const stem = outer.filter(body);
    if (!stem.length) return null;
    const r = Math.max(...stem.map((t) => t.r1));
    if (outer.some((t) => t.r1 > 1.01 * r) || Z1 - Z0 < 0.6 * r || stem.reduce((n, t) => n + (t.r1 >= 0.78 * r ? t.z1 - t.z0 : 0), 0) < 0.5 * (Z1 - Z0)) return null;
    for (const S of [1, -1] as const) {
      const [tip, far] = S > 0 ? [Z1, Z0] : [Z0, Z1];
      const drive = slotted(far, S, r, 2 * r);
      if (drive.length && !spare(drive)) return bolt('set', undefined, far, tip, stem, 0, 0, keyed(drive, far, S));
    }
    return spare([]) ? null : bolt('rod', undefined, Z0, Z1, stem, 0, 0);

    /** 자루를 읽어 볼트로. from은 길이를 재기 시작하는 자리 */
    function bolt(make: Make, head: Head | undefined, from: number, tip: number, stem: Turned[], wideHead: number, high: number, drive?: Drive): Body | null {
      const long = Math.abs(tip - from);
      const whole = stem.filter((t) => t.kind === 'cylinder' || t.z1 - t.z0 > 0.1 * long);
      const list = whole.length ? whole : stem;
      const r1 = Math.max(...list.map((t) => t.r1));
      if (!(long > 0.5 * r1)) return null;
      // 고리 홈으로 그린 나사산: 원뿔이 여럿이면 그 봉우리까지
      const S = tip > from ? 1 : -1;
      const ridges = outer.filter((t) => t.kind === 'cone' && S * ((t.z0 + t.z1) / 2 - from) > 0 && t.r1 <= 1.4 * r1 && t.r1 < 0.48 * (wideHead || Infinity));
      const crest = Math.max(...ridges.map((t) => t.r1));
      const ringed = ridges.length > 5 && ridges.filter((t) => t.r1 > 0.99 * crest).length > 5;
      const fat = ringed ? Math.max(r1, crest) : r1;
      const least = Math.min(...list.map((t) => (t.kind === 'free' ? t.r0 : t.r1)));
      // 끝 쪽의 자루: 어깨 볼트는 끝이 더 가늘다
      const last = list.reduce((m, t) => (Math.min(Math.abs(t.z0 - tip), Math.abs(t.z1 - tip)) < Math.min(Math.abs(m.z0 - tip), Math.abs(m.z1 - tip)) ? t : m));
      const stepped = make !== 'rod' && last.kind === 'cylinder' && last.r1 < 0.78 * fat && last.z1 - last.z0 >= 1.2 * last.r1;
      const d = stepped ? last.r1 : fat;
      const point = Math.max(0, S * (tip - (S > 0 ? last.z1 : last.z0)));
      const steps = list.flatMap((t) => { const [z0, z1] = [S * (t.z0 - from), S * (t.z1 - from)].sort((p, q) => p - q) as [number, number]; return [{ lo: z0, hi: z1, d: 2 * t.r1 }]; });
      return made({ make, ...(head ? { head } : {}), ...(steps.some((q) => q.d < 0.995 * 2 * d) ? { steps } : {}), d: 2 * d, ...(!stepped && least < 0.995 * d ? { thin: 2 * least } : {}), ...(ringed || list.some((t) => t.kind === 'free') ? { thread: true as const } : {}), ...(stepped ? { shoulder: 2 * fat } : {}), ...(point > 1e-4 * d ? { point } : {}), wide: wideHead, high, ...(drive ? { drive } : {}) }, from, tip);
    }
  }
}

/** 구멍 하나: 같은 축의 벽들과, 여는 쪽의 자리와 넓이 */
interface Bore {
  seat: number;
  o: V3;
  a: V3;
  walls: { lo: number; hi: number; r: number }[];
  mouths: { z: number; wide: number }[];
  slot?: V3;
  faces: number[];
  round?: true;
}
/** 형상의 벽(fits.ts)을 구멍마다 모은다: 같은 구멍의 입구는 면 목록 하나를 나눠 가진다 */
function boresOf(x: Shape, reach: (o: V3, a: V3) => number): Omit<Bore, 'seat'>[] {
  const out: Omit<Bore, 'seat'>[] = [];
  const left = new Set(x.walls.filter((w) => w.hole));
  const holes = new Map<number[], typeof x.mouths>();
  for (const m of x.mouths) if (!m.slot) holes.set(m.faces, [...(holes.get(m.faces) ?? []), m]);
  for (const [faces, mouths] of holes) {
    const mine = [...left].filter((w) => !w.slot && w.faces.some((f) => faces.includes(f)));
    if (!mine.length) continue;
    mine.forEach((w) => left.delete(w));
    const { o, a } = mine[0]!;
    const z = (w: (typeof mine)[number], h: number): number => dot(sub(along(w.o, w.a, h), o), a);
    out.push({ o, a, walls: mine.map((w) => ({ lo: Math.min(z(w, w.lo), z(w, w.hi)), hi: Math.max(z(w, w.lo), z(w, w.hi)), r: w.r })), mouths: mouths.map((m) => ({ z: dot(sub(m.at, o), a), wide: m.wide })), faces });
  }
  // 구멍과 같은 축의 바깥 원기둥이 몸의 가장 먼 데를 두르면 둥근 몸이다
  const drums = x.walls.filter((w) => !w.hole && !w.slot);
  for (const b of out) {
    const d = drums.filter((w) => len(cross(w.a, b.a)) < 1e-3 && len(across(sub(w.o, b.o), b.a)) <= 1e-3 * w.r).reduce((m, w) => Math.max(m, w.r), 0);
    if (d > 0 && reach(b.o, b.a) <= 1.1 * d) b.round = true;
  }
  for (const w of left) out.push({ o: w.o, a: w.a, walls: [{ lo: w.lo, hi: w.hi, r: w.r }], mouths: [], faces: w.faces, ...(w.slot ? { slot: w.slot } : {}) });
  return out;
}

export function findFasteners(shapes: readonly HoleShape[], seats: readonly FitSeat[], onProgress: (done: number, total: number) => void = () => {}): FastenResult {
  const total = shapes.length + 1;
  const read = shapes.map((s, i) => {
    onProgress(i, total);
    const x = readShape(s);
    const [lo, hi]: [V3, V3] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
    for (let i = 0; i < s.positions.length; i++) {
      lo[i % 3] = Math.min(lo[i % 3]!, s.positions[i]!);
      hi[i % 3] = Math.max(hi[i % 3]!, s.positions[i]!);
    }
    /** 직선에서 가장 먼 꼭짓점까지 */
    const reach = (o: V3, a: V3): number => {
      let far = 0;
      for (let i = 0; i < s.positions.length; i += 3) far = Math.max(far, len(across(sub([s.positions[i]!, s.positions[i + 1]!, s.positions[i + 2]!], o), a)));
      return far;
    };
    return { body: x.unread ? null : readBody(s), bores: boresOf(x, reach), unread: x.unread, lo, hi };
  });
  onProgress(shapes.length, total);
  const out: FastenResult = { list: [], unread: 0 };
  const places = seats.map(placing);
  const own: (Found | null)[] = [];
  const bores: Bore[] = [];
  seats.forEach((q, seat) => {
    const { s, point, way } = places[seat]!;
    const x = read[q.shape]!;
    own.push(null);
    if (!s || x.unread) {
      out.unread++;
      return;
    }
    const b = x.body;
    if (b) {
      own[seat] = { ...b, seat, o: point(b.o), a: unit(way(b.a)), lo: b.lo * s, hi: b.hi * s, d: b.d * s, wide: b.wide * s, high: b.high * s, ...(b.thin ? { thin: b.thin * s } : {}), ...(b.steps ? { steps: b.steps.map((q) => ({ lo: q.lo * s, hi: q.hi * s, d: q.d * s })) } : {}), ...(b.shoulder ? { shoulder: b.shoulder * s } : {}), ...(b.point ? { point: b.point * s } : {}), ...(b.drive ? { drive: { ...b.drive, s: b.drive.s * s, lo: b.drive.lo * s, hi: b.drive.hi * s } } : {}) };
      out.list.push(own[seat]!);
    }
    // 너트와 고리는 읽은 꼴 그대로 한 구멍이다(나사산이 곡면이어도)
    if (b && (b.make === 'nut' || b.make === 'ring')) bores.push({ seat, o: point(b.o), a: unit(way(b.a)), walls: [{ lo: b.lo * s, hi: b.hi * s, r: (b.d * s) / 2 }], mouths: [], faces: [] });
    else for (const w of x.bores) bores.push({ ...w, seat, o: point(w.o), a: unit(way(w.a)), walls: w.walls.map((v) => ({ lo: v.lo * s, hi: v.hi * s, r: v.r * s })), mouths: w.mouths.map((m) => ({ z: m.z * s, wide: m.wide * s })), ...(w.slot ? { slot: way(w.slot) } : {}) });
  });
  const pins = out.list.filter((x) => x.make !== 'nut' && x.make !== 'ring');
  if (!pins.length) return out;

  /** 점들을 r만큼 부풀려 감싼 상자(상자 나무의 꼴 — 원점에서 먼 조립도 float32에서 놓치지 않게) */
  const from = pins[0]!.o;
  const box = (ends: readonly V3[], r: number): [number, number, number, number, number, number] => {
    const [b0, b1] = [-1, 1].map((far) => [0, 1, 2].map((k) => {
      const v = far * ends.reduce((m, p) => Math.max(m, far * (p[k]! - from[k]!)), -Infinity) + far * r;
      return v + far * Math.abs(v) * 1e-6;
    })) as [V3, V3];
    return [b0[0], b0[1], b1[0], b1[1], b1[2], b0[2]];
  };
  const tree = new Boxes(
    Float32Array.from(
      bores.flatMap((b) => {
        const ends = b.walls.flatMap((w) => [along(b.o, b.a, w.lo), along(b.o, b.a, w.hi)]);
        return box(b.slot ? [...ends, ...ends.map((p) => along(p, b.slot!, 1))] : ends, Math.max(...b.walls.map((w) => w.r))).slice(0, 5);
      }),
    ),
  );
  for (const x of pins) {
    const r = x.d / 2;
    const passes: Pass[] = [];
    const [x0, y0, x1, y1, , z0] = box([x.o, along(x.o, x.a, x.hi)], 0);
    tree.query(x0, y0, x1, y1, z0, (k) => {
      const b = bores[k]!;
      if (b.seat === x.seat || len(cross(b.a, x.a)) > LEAN) return;
      /** 구멍의 높이 → 볼트의 높이 */
      const c = dot(b.a, x.a);
      const z = (h: number): number => dot(sub(b.o, x.o), x.a) + h * c;
      const hits = b.walls.flatMap((w) => {
        const [lo, hi] = [z(w.lo), z(w.hi)].sort((p, q) => p - q) as [number, number];
        const [p, q] = [Math.max(lo, 0), Math.min(hi, x.hi)];
        if (q - p <= r * 1e-3) return [];
        const mid = (p + q) / 2;
        const off = toSeg(along(x.o, x.a, mid), along(b.o, b.a, dot(sub(along(x.o, x.a, mid), b.o), b.a)), b.slot);
        return off < Math.min(w.r, r) ? [{ lo, hi, r: w.r, off }] : [];
      });
      if (!hits.length) return;
      // 머리가 드는 넓은 단은 조이는 살이 아니다. 접시머리는 머리까지 살에 묻힌다
      const most = x.head && x.head !== 'sunk' ? x.wide / 2 : Infinity;
      const snug = hits.filter((w) => w.r < most);
      if (!snug.length) return;
      let [lo, hi] = [Math.min(...snug.map((w) => w.lo)), Math.max(...snug.map((w) => w.hi))];
      const wider = b.walls.map((w) => ({ lo: Math.min(z(w.lo), z(w.hi)), hi: Math.max(z(w.lo), z(w.hi)), r: w.r })).filter((w) => w.r >= most);
      for (const m of b.mouths) {
        const h = z(m.z);
        if (m.wide <= most) [lo, hi] = [Math.min(lo, h), Math.max(hi, h)];
      }
      for (const w of wider) {
        if (w.lo >= hi - touch(hi - lo)) hi = w.lo;
        else if (w.hi <= lo + touch(hi - lo)) lo = w.hi;
      }
      const least = snug.reduce((m, w) => (w.r < m.r ? w : m));
      const make = own[b.seat]?.make;
      // 단이 진 구멍은 단마다 거기의 자루와 견준다: 하나라도 자루보다 가늘면 나사 구멍이다
      const local = (w: { lo: number; hi: number }): number => x.steps!.reduce((m, q) => (Math.min(q.hi, w.hi) - Math.max(q.lo, w.lo) > 1e-3 * x.d ? Math.max(m, q.d) : m), 0);
      const on = x.steps && (own[b.seat]?.make === 'nut' || snug.every((w) => 2 * w.r >= 0.999 * local(w))) ? local(least) : 0;
      passes.push({ seat: b.seat, lo, hi, d: 2 * least.r, off: Math.max(...snug.map((w) => w.off)), faces: b.faces, ...(b.mouths.length === 1 ? { blind: true as const } : {}), ...(!b.mouths.length && make !== 'nut' && make !== 'ring' ? { open: true as const } : {}), ...(on > 0 && on < 0.995 * x.d ? { on } : {}), ...(b.round ? { round: true as const } : {}), ...(make ? { make } : {}), ...(make === 'nut' || make === 'ring' ? {} : { walls: b.walls.map((w) => { const [p, q] = [z(w.lo), z(w.hi)]; return { lo: Math.min(p, q), hi: Math.max(p, q), d: 2 * w.r }; }).sort((p, q) => p.lo + p.hi - q.lo - q.hi) }) });
    });
    passes.sort((p, q) => p.lo + p.hi - q.lo - q.hi);
    x.passes = passes;
    const end = passes[passes.length - 1];
    if (x.make !== 'rod' && !(end && (end.make === 'nut' || end.d <= x.d * 1.005))) {
      // 끝에서 지름 하나 안쪽, 자루 바로 바깥의 네 점 가운데 셋이 살 속이면
      const side = unit(cross(x.a, Math.abs(x.a[0]) < 0.6 ? [1, 0, 0] : [0, 1, 0]));
      const up = cross(x.a, side);
      const at = along(x.o, x.a, Math.max(x.hi - r, x.hi / 2));
      const ring = [0.4, 1.97, 3.54, 5.11].map((t) => along(along(at, side, 1.12 * r * Math.cos(t)), up, 1.12 * r * Math.sin(t)));
      const deep = (q: FitSeat, i: number): boolean => {
        const { lo, hi, unread } = read[q.shape]!;
        if (i === x.seat || !places[i]!.s || unread || passes.some((p) => p.seat === i)) return false;
        const own = ring.map(places[i]!.back).filter((p) => p.every((v, k) => v > lo[k]! && v < hi[k]!));
        return own.length > 2 && own.filter((p) => solidAt(shapes[q.shape]!, p)).length > 2;
      };
      if (seats.some(deep)) x.buried = true;
    }
  }
  onProgress(total, total);
  return out;
}
/** 두 단이 맞닿았다고 볼 거리 */
const touch = (l: number): number => Math.max(1e-6, l * 1e-3);
