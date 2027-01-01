/**
 * 공차 쌓기의 셈(599차 — 순수, DOM 없음. 공차 쌓기 조각): 틈을 이루는 두 면 사이를 부품마다 건너며 고른 면들을 치수의 사슬로 바꾸고, 틈이 가장 작을 때와 클 때를 셈한다.
 *
 * 손으로 더할 때 잘못하는 일들을 막는 것이 이 파일의 규칙이다
 * - 부호를 바꿔 더하지 않는다: 부호는 고른 면의 자리에서 나온다. 되돌아오는 치수는 빼고, 같은 치수를 두 번 지나면 한 번에 묶어 셈한다(서로 지운 몫은 틈을 흔들지 않는다)
 * - 한쪽 공차(+0.1/0)와 한계 치수(24.9 ~ 25.1)를 ±로 고쳐 나누지 않는다: 아래와 위의 한계를 그대로 쓴다
 * - 지름의 공차를 반지름에 그대로 더하지 않는다: 지름은 반만큼 틈에 든다
 * - 구멍에 끼운 축은 두 지름의 차의 반만큼 어느 쪽으로든 간다: 틈이 가장 클 때와 작을 때 모두에 넣는다. 그 지름이 사슬의 다른 데서도 쓰이면 같은 값으로 셈한다. 꼭 끼는 것(축이 더 굵음)은 가지 않는다
 * - 비스듬한 두 축의 곧은 거리에 붙은 공차는 틈의 방향의 몫만큼만 든다
 * - 공차를 지어내지 않는다(624차): 공차를 모르는 치수가 하나라도 틈에 들면 범위를 내지 않는다(openOf). ±0으로 세면 모자라는 틈을 남는다고 한다. 흔들리지 않는 치수는 사람이 0이라고 넣는다
 * - 사슬이 끊겼으면(맞닿지 않은 두 면, 합이 형상에서 바로 잰 틈과 다름) 범위를 내지 않는다
 * - 더하고 빼는 것은 적힌 십진수 그대로 한다(inspect.ts). 제곱합만 부동소수다
 */
import type { V3 } from '../math';
import { cmp, type Dec, dec, type General, limitsOf, minus, plus, show, type Tol } from './inspect';

/** 고른 면 하나. 둥근 면(원기둥 · 구)의 at은 축이나 가운데의 점, inner는 구멍인지 */
export interface Face {
  /** 어느 자리의 부품인지와, 면마다 다른 글 */
  part: string;
  id: string;
  kind: 'plane' | 'round';
  at: V3;
  /** 평면은 바깥 법선, 원기둥은 축. 구는 없다 */
  dir?: V3;
  /** 반지름(장면 단위) */
  r?: number;
  inner?: boolean;
}
/** 사슬에 든 치수 하나 */
export interface Link {
  /** 같은 실물의 같은 치수면 같은 글 */
  key: string;
  what: 'length' | 'diameter' | 'coaxial';
  /** 고른 면의 차례(지름은 하나) */
  faces: number[];
  /** 형상에서 잰 값 */
  nominal: Dec;
  /** 틈에 드는 몫: 거리는 ±1(비스듬하면 ±cos), 지름은 ±1/2, 끼움에만 드는 지름은 0 */
  share: Dec;
  /** 두 축이 비스듬할 때: 방향을 따라 잰 거리와 곧은 거리, 그 각(도) */
  slant?: { along: Dec; straight: Dec; cos: Dec; angle: number };
}
/** 떠 있는 끼움: 구멍과 축의 links 차례 */
export interface Loose {
  hole: number;
  pin: number;
  faces: [number, number];
  /** 형상에서 축이 구멍의 가운데에서 벗어난 만큼(틈의 방향으로) */
  off: number;
}
/** 사슬이 되지 않는 까닭: 면이 모자람 · 방향을 모름 · 방향과 나란하거나 비스듬한 면 · 구멍과 축이 아닌 두 둥근 면 · 둥근 구멍에 닿은 평면 · 마주 보지 않는 두 평면 */
export type Fault = 'few' | 'way' | 'skew' | 'round' | 'bore' | 'back';
export interface Chain {
  /** 틈을 재는 방향(첫 면에서 끝 면 쪽) */
  way: V3;
  links: Link[];
  loose: Loose[];
  /** 형상에서 바로 잰 틈과, 맞닿지 않은 두 평면(면의 차례 · 틈의 방향으로 잰 만큼 · 떨어진 만큼 — 겹쳤으면 음수) */
  measured: number;
  /** 틈의 두 끝(첫 면과 끝 면의 겉)을 방향으로 잰 자리 */
  ends: [number, number];
  apart: { faces: [number, number]; off: number; gap: number }[];
}
/** 면에서 오지 않은 것을 사람이 한 줄로 넣은 것(기울기 · 흔들림 · 온도 · 도금 두께). 틈에 그대로 더한다 */
export interface Extra {
  name: string;
  nominal: Dec;
  tol: Tol | null;
}
/** 틈을 재는 방향: 평면에 수직(auto), 좌표축, 또는 등진 두 면의 바깥 길이(out — 평면에 수직이되 반대쪽으로) */
export type Way = 'auto' | 'out' | 'x' | 'y' | 'z';

const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
/** 나란하거나 직각으로 볼 각(라디안) */
const EVEN = 1e-5;
const ZERO: Dec = { n: 0n, s: 0 };
const HALF: Dec = { n: 5n, s: 1 };
const tidy = (d: Dec): Dec => dec(show(d))!;
const times = (a: Dec, b: Dec): Dec => tidy({ n: a.n * b.n, s: a.s + b.s });
const neg = (a: Dec): Dec => ({ n: -a.n, s: a.s });
const size = (a: Dec): Dec => (a.n < 0n ? neg(a) : a);
const max = (a: Dec, b: Dec): Dec => (cmp(a, b) < 0 ? b : a);
const min = (a: Dec, b: Dec): Dec => (cmp(a, b) > 0 ? b : a);
const sum = (l: readonly Dec[]): Dec => l.reduce((m, d) => plus(m, d), ZERO);
const value = (d: Dec): number => Number(show(d));

/** 틈을 재는 방향: 첫 면이 평면이면 그 바깥쪽, 끝 면이 평면이면 그 안쪽, 아니면 틈이 양수인 쪽. 평면이 없는데 고르지 않았으면 null */
export function wayOf(faces: readonly Face[], pick: Way): V3 | null {
  const [first, last] = [faces[0], faces[faces.length - 1]];
  const own = pick === 'auto' || pick === 'out';
  const way = own ? faces.find((f) => f.kind === 'plane')?.dir : ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as V3[])[['x', 'y', 'z'].indexOf(pick)];
  if (!way || !first || !last) return null;
  const s = pick === 'out' ? -1 : 1;
  const ahead = first.kind === 'plane' ? s * dot(first.dir!, way) : last.kind === 'plane' ? -s * dot(last.dir!, way) : dot(sub(last.at, first.at), way);
  return ahead < 0 ? scale(way, -1) : way;
}
/** 고른 면들 → 사슬. places는 형상에서 읽은 길이의 소수 자리 */
export function chainOf(faces: readonly Face[], pick: Way, places: number): Chain | { fault: Fault; face?: number } {
  if (faces.length < 2) return { fault: 'few' };
  const [first, last] = [faces[0]!, faces[faces.length - 1]!];
  const fixed = (v: number): Dec => dec(String(Number(v.toFixed(places)) + 0))!;
  const w = wayOf(faces, pick);
  if (!w) return { fault: 'way' };
  const skew = faces.findIndex((f) => f.dir && (f.kind === 'plane' ? len(cross(f.dir, w)) : Math.abs(dot(f.dir, w))) > EVEN);
  if (skew >= 0) return { fault: 'skew', face: skew };
  const pos = (f: Face): number => dot(f.at, w);
  const near = (v: number): string => (Number(v.toFixed(Math.max(2, places - 1))) + 0).toString();
  /** 같은 것인지 가리는 글. 한 원기둥을 나눈 두 면은 같은 구멍이다. 높이가 같은 두 평면은 저마다의 치수다 */
  const name = (f: Face): string => (f.kind === 'plane' ? f.id : `${f.part} ${(f.dir ? sub(f.at, scale(f.dir, dot(f.at, f.dir))) : f.at).map(near).join()} ${near(f.r!)}`);

  /** 두 면의 글을 차례와 상관없이 */
  const pair = (a: Face, b: Face): string => { const [p, q] = [name(a), name(b)]; return p < q ? `${p} ${q}` : `${q} ${p}`; };
  const links: Link[] = [];
  const add = (x: Link): number => {
    const i = links.findIndex((l) => l.key === x.key);
    if (i < 0) return links.push(x) - 1;
    links[i]!.share = plus(links[i]!.share, x.share);
    return i;
  };
  /** 지름이 k배로 든다 */
  const round = (i: number, k: Dec): number => {
    const f = faces[i]!;
    return add({ key: `d ${name(f)}`, what: 'diameter', faces: [i], nominal: fixed(2 * f.r!), share: k });
  };
  const half = (plusSide: boolean): Dec => (plusSide ? HALF : neg(HALF));
  const loose: Loose[] = [];
  const apart: Chain['apart'] = [];
  /** 둥근 면에서 틈의 쪽을 보는 겉까지: 축은 틈의 쪽, 구멍은 반대쪽 벽. 바깥 길이면 거꾸로 */
  const gap = pick !== 'out';
  const rim = (f: Face): number => (f.kind === 'round' ? (!f.inner === gap ? 1 : -1) * f.r! : 0);
  if (first.kind === 'round') round(0, half(!!first.inner === gap));
  for (let i = 0; i + 1 < faces.length; i++) {
    const [a, b] = [faces[i]!, faces[i + 1]!];
    if (a.part === b.part) {
      // ── 부품 하나를 건너는 거리 ──
      const long = pos(b) - pos(a);
      const both = a.kind === 'round' && b.kind === 'round';
      if (Math.abs(long) < 0.5 * 10 ** -places) {
        if (both && name(a) !== name(b)) add({ key: `o ${pair(a, b)}`, what: 'coaxial', faces: [i, i + 1], nominal: ZERO, share: { n: 1n, s: 0 } });
        continue;
      }
      // 두 축 사이의 곧은 거리: 축과 나란한 몫은 뺀다
      const path = sub(b.at, a.at);
      const axis = both ? (a.dir ?? b.dir) : undefined;
      const straight = both ? len(axis ? sub(path, scale(axis, dot(path, axis))) : path) : Math.abs(long);
      const cos = Math.abs(long) / straight;
      const slant = cos < 1 - 1e-9 ? { along: fixed(Math.abs(long)), straight: fixed(straight), cos: dec(cos.toFixed(12))!, angle: (Math.acos(cos) * 180) / Math.PI } : undefined;
      add({ key: `l ${pair(a, b)}`, what: 'length', faces: [i, i + 1], nominal: fixed(Math.abs(long)), share: { n: long < 0 ? -1n : 1n, s: 0 }, ...(slant ? { slant } : {}) });
      continue;
    }
    // ── 두 부품이 만나는 데 ──
    const off = pos(b) - pos(a);
    if (a.kind === 'plane' && b.kind === 'plane') {
      if (dot(a.dir!, b.dir!) > 0) return { fault: 'back', face: i + 1 };
      if (Math.abs(off) > 2 * 10 ** -places) apart.push({ faces: [i, i + 1], off, gap: off * Math.sign(dot(a.dir!, w)) });
    } else if (a.kind === 'round' && b.kind === 'round') {
      if (!a.inner === !b.inner) return { fault: 'round', face: i + 1 };
      const [x, y] = [round(i, ZERO), round(i + 1, ZERO)];
      loose.push({ hole: a.inner ? x : y, pin: a.inner ? y : x, faces: [i, i + 1], off });
    } else {
      // 축이 평면에 얹힘: 축은 평면에서 바깥쪽으로 반지름만큼
      const [flatFace, ball, at, sign] = a.kind === 'plane' ? [a, b, i + 1, 1] : [b, a, i, -1];
      if (ball.inner) return { fault: 'bore', face: at };
      const side = dot(flatFace.dir!, w) * sign;
      round(at, half(side > 0));
      const rest = off - side * ball.r!;
      if (Math.abs(rest) > 2 * 10 ** -places) apart.push({ faces: [i, i + 1], off: rest, gap: rest * side });
    }
  }
  if (last.kind === 'round') round(faces.length - 1, half(!!last.inner === gap));
  const ends: [number, number] = [pos(first) + rim(first), pos(last) - rim(last)];
  return { way: w, links, loose, apart, measured: ends[1] - ends[0], ends };
}

/** 치수마다 사람이 넣은 것과 파일에서 읽은 것 */
export interface Set1 {
  /** 파일에 적힌 공차와 공칭 */
  tol?: Tol | null;
  nominal?: Dec;
  /** 넣은 공차(null은 공차 없음으로 둔 것) */
  own?: Tol | null;
  /** 잰 값 */
  got?: Dec;
  /** 비스듬한 두 축에서 치수가 곧은 거리인지(아니면 틈의 방향을 따라 잰 거리) */
  straight?: boolean;
  /** 파일의 공칭이 형상과 다를 때 사람이 고른 쪽 */
  use?: 'file' | 'shape';
  /** 파일의 공차가 끼움 기호뿐이라 표에서 푼 것(itgrade.ts) */
  code?: true;
}
export interface Told {
  nominal: Dec;
  share: Dec;
  lo: Dec;
  hi: Dec;
  /** 한계가 온 데. 없으면 null, 한쪽 한계뿐이면 half */
  from: 'file' | 'own' | 'general' | 'half' | null;
  /** 파일의 공칭과 형상의 값이 다른데 어느 쪽인지 고르지 않음 */
  clash?: true;
}
/** 그 치수의 형상에서의 값(비스듬한 두 축이면 고른 거리) */
export const shapeOf = (l: Link, s: Set1): Dec => (l.slant && s.straight ? l.slant.straight : l.nominal);
/** 파일의 공칭이 형상과 다른지. places는 형상에서 읽은 길이의 소수 자리 */
export const clashes = (l: Link, s: Set1, places: number): boolean => !!s.nominal && Math.abs(value(minus(s.nominal, shapeOf(l, s)))) > 1.5 * 10 ** -places;
/** 치수 하나의 공칭 · 몫 · 한계 */
export function tellLink(l: Link, s: Set1 = {}, unit = 'mm', general: readonly General[] = [], places = 0): Told {
  const slant = l.slant && s.straight ? l.slant : null;
  const nominal = s.use === 'shape' ? shapeOf(l, s) : (s.nominal ?? shapeOf(l, s));
  const share = slant ? times(l.share, slant.cos) : l.share;
  const told = tellSize(l, s, unit, general, nominal, share);
  return places && !s.use && clashes(l, s, places) ? { ...told, clash: true } : told;
}
function tellSize(l: Link, s: Set1, unit: string, general: readonly General[], nominal: Dec, share: Dec): Told {
  const x = limitsOf({ group: 'size', nominal: show(nominal), tol: s.tol ?? null, ...(s.own === undefined ? {} : { own: s.own }), unit }, l.what === 'coaxial' ? [] : general);
  if (x?.lo && x.hi) return { nominal, share, lo: x.lo, hi: x.hi, from: x.from };
  return { nominal, share, lo: nominal, hi: nominal, from: x ? 'half' : null };
}

/** 사람이 넣은 줄의 공칭 · 한계 */
export function tellExtra(x: Extra, unit = 'mm'): Told {
  const t = limitsOf({ group: 'size', nominal: show(x.nominal), tol: null, own: x.tol, unit });
  return { nominal: x.nominal, share: { n: 1n, s: 0 }, ...(t?.lo && t.hi ? { lo: t.lo, hi: t.hi, from: 'own' } : { lo: x.nominal, hi: x.nominal, from: t ? 'half' : null }) };
}
/** 범위를 내지 못하게 하는 치수들(told의 차례): 공차를 모르면서 틈에 드는 것과, 공칭을 고르지 않은 것 */
export function openOf(chain: Pick<Chain, 'loose'>, told: readonly Told[]): { unknown: number[]; clash: number[] } {
  const counts = told.flatMap((t, i) => (t.share.n || chain.loose.some((x) => x.hole === i || x.pin === i) ? [i] : []));
  return { unknown: counts.filter((i) => told[i]!.from === null || told[i]!.from === 'half'), clash: counts.filter((i) => told[i]!.clash) };
}
/** 치수를 모두 더한 것이 형상에서 바로 잰 틈과 다른 만큼(떨어진 두 면과 가운데에서 벗어난 축의 몫은 빼고). 사슬이 이어졌으면 0이다 */
export function drift(c: Chain): number {
  const all = c.links.reduce((n, l) => n + value(times(l.share, l.nominal)), 0);
  return all + c.apart.reduce((n, a) => n + a.off, 0) + c.loose.reduce((n, a) => n + a.off, 0) - c.measured;
}

export interface Range {
  lo: Dec;
  hi: Dec;
}
export interface Stack {
  /** 끼움이 가운데 있을 때의 틈 */
  nominal: Dec;
  /** 가장 나쁠 때 */
  worst: Range;
  /** 제곱합 */
  rss: { lo: number; hi: number };
  /** 치수마다 틈을 흔드는 만큼(links의 차례)과, 끼움마다 떠 있는 만큼(loose의 차례 — 한계의 가운데 지름일 때). 모두 더하면 worst의 너비다 */
  spread: Dec[];
  floats: Dec[];
}
/** 밀릴 수도 꼭 낄 수도 있는 끼움이 이보다 많으면 하나씩 정한다(모두 견주는 일의 양이 2의 거듭제곱이라) */
const MANY = 8;
/**
 * 틈의 범위. 끼움의 어느 쪽으로 밀렸는지를 정하면 틈은 치수들의 일차식이라 끝값은 한계에서 난다. 축이 구멍보다 굵어질 수 있는 끼움은 밀리는 때와 꼭 끼는 때를 모두 견준다
 */
export function stackOf(chain: Pick<Chain, 'links' | 'loose'>, told: readonly Told[]): Stack {
  const { loose } = chain;
  const nominal = sum(told.map((t) => times(t.share, t.nominal)));
  /** 늘 헐거운 끼움은 밀리고 늘 꼭 끼는 것은 밀리지 않는다. 한계에 따라 갈리는 것만 두 쪽을 견준다 */
  const sure = loose.map((x): boolean | null => (cmp(told[x.hole]!.lo, told[x.pin]!.hi) >= 0 ? true : cmp(told[x.hole]!.hi, told[x.pin]!.lo) <= 0 ? false : null));
  const open = sure.flatMap((v, j) => (v === null ? [j] : []));
  /** 고른 끼움들이 sign 쪽으로 밀렸을 때 치수마다의 몫 */
  const shares = (on: readonly boolean[], sign: 1 | -1): Dec[] => {
    const out = told.map((t) => t.share);
    loose.forEach((x, j) => {
      if (!on[j]) return;
      out[x.hole] = plus(out[x.hole]!, HALF, sign);
      out[x.pin] = plus(out[x.pin]!, HALF, sign > 0 ? -1 : 1);
    });
    return out;
  };
  const edge = (c: readonly Dec[], sign: 1 | -1): Dec => sum(told.map((t, i) => (sign > 0 ? max : min)(times(c[i]!, t.lo), times(c[i]!, t.hi))));
  const soft = (c: readonly Dec[], sign: 1 | -1): number => {
    let [mid, sq] = [0, 0];
    told.forEach((t, i) => {
      const k = value(c[i]!);
      mid += (k * (value(t.lo) + value(t.hi))) / 2;
      sq += ((k * (value(t.hi) - value(t.lo))) / 2) ** 2;
    });
    return mid + sign * Math.sqrt(sq);
  };
  const best = <X>(f: (on: readonly boolean[]) => X, better: (a: X, b: X) => boolean): { on: boolean[]; got: X } => {
    const on = sure.map((v) => v ?? true);
    let got = f(on);
    if (open.length <= MANY) {
      let out = { on: on.slice(), got };
      for (let m = (1 << open.length) - 2; m >= 0; m--) {
        open.forEach((j, k) => (on[j] = !!(m & (1 << k))));
        const next = f(on);
        if (better(next, out.got)) out = { on: on.slice(), got: next };
      }
      return out;
    }
    for (const j of open) {
      on[j] = false;
      const next = f(on);
      if (better(next, got)) got = next;
      else on[j] = true;
    }
    return { on, got };
  };
  const top = best((on) => edge(shares(on, 1), 1), (a, b) => cmp(a, b) > 0);
  const low = best((on) => edge(shares(on, -1), -1), (a, b) => cmp(a, b) < 0);
  const [up, down] = [shares(top.on, 1), shares(low.on, -1)];
  // 치수마다의 몫은 한계의 가운데에서 잰다: 공칭에서 재면 한계가 모두 공칭보다 위인 지름(+0.2/+0.1)의 몫이 음수로 나온다
  const mids = told.map((t) => times(plus(t.lo, t.hi), HALF));
  const spread = told.map(() => ZERO);
  const floats = loose.map(() => ZERO);
  for (const [c, on] of [[up, top.on], [down, low.on]] as const) {
    const own = told.map((t, i) => times(size(c[i]!), times(minus(t.hi, t.lo), HALF)));
    loose.forEach((x, j) => {
      if (!on[j]) return;
      const f = times(minus(mids[x.hole]!, mids[x.pin]!), HALF);
      // 가운데 값에서는 꼭 끼고 한계 가까이에서만 헐거운 끼움: 모자란 만큼을 두 지름의 몫에서 던다(저마다의 폭대로)
      const [p, q] = [x.hole, x.pin].map((i) => value(minus(told[i]!.hi, told[i]!.lo))) as [number, number];
      const cut = f.n < 0n && p + q > 0 ? dec(((value(neg(f)) * q) / (p + q)).toFixed(8))! : ZERO;
      const [wide, thin] = [minus(own[x.hole]!, minus(neg(f), cut)), minus(own[x.pin]!, cut)];
      if (f.n < 0n && wide.n >= 0n && thin.n >= 0n) [own[x.hole], own[x.pin]] = [wide, thin];
      else floats[j] = plus(floats[j]!, f);
    });
    own.forEach((v, i) => (spread[i] = plus(spread[i]!, v)));
  }
  return {
    nominal,
    worst: { lo: low.got, hi: top.got },
    rss: { lo: best((on) => soft(shares(on, -1), -1), (a, b) => a < b).got, hi: best((on) => soft(shares(on, 1), 1), (a, b) => a > b).got },
    spread, floats,
  };
}
/** 잰 값이 있는 치수는 그 값으로 못 박는다. 잰 것이 없으면 null */
export function gotOf(told: readonly Told[], sets: readonly Set1[]): Told[] | null {
  if (!sets.some((s) => s.got)) return null;
  return told.map((t, i) => (sets[i]?.got ? { ...t, lo: sets[i]!.got!, hi: sets[i]!.got! } : t));
}
/** 요구에 모자란 만큼(맞으면 null) */
export function lack(r: Range, need: { min: Dec | null; max: Dec | null }): { low: Dec | null; high: Dec | null } {
  return { low: need.min && cmp(r.lo, need.min) < 0 ? minus(need.min, r.lo) : null, high: need.max && cmp(r.hi, need.max) > 0 ? minus(r.hi, need.max) : null };
}
/**
 * 치수 i의 공차 폭만 줄여(한계의 가운데는 그대로) 요구를 지키는 가장 넓은 폭. 그것만 조여서는 지키지 못하면 null.
 * 폭이 좁아지면 틈의 범위는 앞의 범위 안에 든다: 반씩 좁혀 찾고, 답은 적을 자리까지 버린 폭으로 다시 셈해 본 것이다. 일의 양: 셈 스무 번쯤
 */
export function tighten(chain: Pick<Chain, 'links' | 'loose'>, told: readonly Told[], i: number, need: { min: Dec | null; max: Dec | null }, places: number): Dec | null {
  const t = told[i]!;
  const [mid, wide] = [times(plus(t.lo, t.hi), HALF), minus(t.hi, t.lo)];
  const keeps = (w: Dec): boolean => {
    const half = times(w, HALF);
    const { low, high } = lack(stackOf(chain, told.map((x, k) => (k === i ? { ...x, lo: minus(mid, half), hi: plus(mid, half) } : x))).worst, need);
    return !low && !high;
  };
  const step = (k: bigint): Dec => tidy({ n: k, s: places });
  if (!keeps(ZERO)) return null;
  const s = Math.max(wide.s, places);
  let [lo, hi] = [0n, (wide.n * 10n ** BigInt(s - wide.s)) / 10n ** BigInt(s - places)];
  while (lo < hi) {
    const m = (lo + hi + 1n) / 2n;
    if (keeps(step(m))) lo = m;
    else hi = m - 1n;
  }
  return step(lo);
}
/** 공차는 그대로 두고 공칭 틈을 이만큼 옮기면(양수면 넓히면) 요구를 지킨다. 옮겨서 될 일이 아니면 null */
export function shiftFor(r: Range, need: { min: Dec | null; max: Dec | null }): Dec | null {
  const { low, high } = lack(r, need);
  if (!low === !high) return null;
  const by = low ?? neg(high!);
  const after = { lo: plus(r.lo, by), hi: plus(r.hi, by) };
  const left = lack(after, need);
  return left.low || left.high ? null : by;
}
/** 화면에 적을 글: 소수 places 자리까지 반올림(끝의 0은 뺀다) */
export function shown(d: Dec, places: number): string {
  if (d.s <= places) return show(d);
  const k = 10n ** BigInt(d.s - places);
  const [a, sign] = d.n < 0n ? [-d.n, -1n] : [d.n, 1n];
  return show(tidy({ n: sign * ((a + k / 2n) / k), s: places }));
}
