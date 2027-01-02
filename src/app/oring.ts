/**
 * O링이 홈에서 얼마나 눌리는지(629차 — 순수, DOM 없음): 눌린 몫 · 늘어난 몫 · 홈을 채운 몫 · 옆의 틈과, 공차를 넣었을 때 가장 나쁜 때, 넣은 범위를 지키는 홈의 치수. 홈과 O링은 gland.ts가 찾고, 말은 oringask.ts가 한다.
 *
 * - 홈의 깊이는 반지름 쪽이다: (맞은편의 지름 − 바닥의 지름) ÷ 2. 눌린 몫은 늘어나 가늘어진 굵기에서 홈의 깊이를 뺀 것을 그 굵기로 나눈 것이다(Machinery's Handbook 31판의 O링 홈 쪽: 「the stretched O-ring cross-sectional diameter and the gland depth」의 차)
 * - 늘어난 O링은 가늘어진다: 고무의 부피가 그대로라고 보고(푸아송비 0.5) 굵기를 푼다. 빼먹으면 눌리지 않는 것을 눌린다고 하게 된다
 * - 안쪽의 면보다 O링이 크면 늘어나지 않는다: 굵기는 그대로다. 바깥의 면에 조여 들어가 굵어지는 몫은 넣지 않고, 얼마인지만 알린다(oringask.ts)
 * - 평면에 판 고리 홈(630차): 눌린 몫은 홈의 깊이와 두 평면의 틈을 더한 것에서 나온다. 늘어난 몫은 압력이 고리를 어느 벽에 대는지에 달렸다: 안에서 밀면 바깥 벽, 밖에서 밀면 안쪽 벽이다. 쪽을 고르지 않으면 늘어난 몫을 내지 않고, 안쪽 벽보다 작아 늘려야 들어가는 만큼만 가늘어진다고 본다
 * - 축과 구멍이 한쪽으로 쏠리면 반대쪽의 홈은 옆의 틈만큼 깊어지고, 쏠린 쪽은 그만큼 얕아진다
 * - 가장 나쁜 때는 여섯 치수의 한계를 그 쪽으로 모은 것이다. 하나라도 모르면 내지 않는다(0으로 보고 괜찮다고 하지 않는다)
 * 길이는 mm, 몫은 1이 100%
 */
import type { Groove } from './gland';

/** 한계가 드는 치수: 바닥 · 맞은편 · 옆의 지름, 홈의 너비, O링의 안지름과 굵기. 평면에 판 홈이면 앞의 셋은 홈의 깊이 · 두 평면의 틈 · 안쪽 벽의 지름이다 */
export const SIZES = ['floor', 'mate', 'land', 'width', 'id', 'cs'] as const;
export type Size = (typeof SIZES)[number];
export type Limit = readonly [lo: number, hi: number];
export interface Seat extends Pick<Groove, 'kind' | 'draft' | 'cut'>, Record<Size, number> {
  /** 백업 링이 차지한 너비와 부피 */
  backs: { wide: number; volume: number };
  /** 그려진 대로 두 축이 어긋난 거리 */
  off: number;
  /** 평면에 판 홈: 압력이 안에서 오는지 밖에서 오는지. 모르면 비운다 */
  press?: Side | null;
}
export type Side = 'in' | 'out';
/** 눌리는 것 하나 */
export interface Pressed {
  /** 홈의 깊이(맞은편까지) */
  deep: number;
  /** 눌리기 전의 굵기(늘어나 가늘어진 것) */
  thin: number;
  squeeze: number;
}

/** 안지름 id · 굵기 cs인 고리를 안쪽 지름 to에 끼웠을 때의 굵기: 부피가 그대로인 둥근 단면 */
export function thinned(id: number, cs: number, to: number): number {
  if (to <= id) return cs;
  const v = cs * cs * (id + cs);
  let x = cs;
  // x²(to + x) = v. 오른쪽에서 내려오는 뉴턴법이라 지나치지 않는다
  for (let i = 0; i < 40; i++) {
    const next = x - (x * x * (to + x) - v) / (x * (2 * to + 3 * x));
    if (!(next < x)) break;
    x = next;
  }
  return x;
}
/** 안지름 id · 굵기 cs인 고리를 바깥 벽(지름 to)까지 밀었을 때의 굵기: 고리의 바깥지름이 to이고 부피가 그대로 */
export function pushed(id: number, cs: number, to: number): number {
  if (to <= id + 2 * cs) return cs;
  // x²(to − x) = cs²(id + cs). 0에서 cs 사이에서 늘기만 한다
  const v = cs * cs * (id + cs);
  let [a, b] = [0, cs];
  for (let i = 0; i < 60; i++) {
    const m = (a + b) / 2;
    if (m * m * (to - m) < v) a = m;
    else b = m;
  }
  return (a + b) / 2;
}
/** 평면의 홈에서 굵기와 늘어난 몫(압력의 쪽을 모르면 NaN) */
function laid(s: Pick<Seat, 'press'>, x: Six): { thin: number; stretch: number } {
  const forced = thinned(x.id, x.cs, x.land);
  if (s.press === 'out') return { thin: forced, stretch: x.land / x.id - 1 };
  if (s.press !== 'in') return { thin: forced, stretch: NaN };
  const thin = Math.min(forced, pushed(x.id, x.cs, x.land + 2 * x.width));
  return { thin, stretch: (x.land + 2 * x.width - 2 * thin) / x.id - 1 };
}
/** 안쪽과 바깥쪽의 지름 */
const sidesOf = ({ kind }: Pick<Seat, 'kind'>, floor: number, mate: number): [inner: number, outer: number] => (kind === 'shaft' ? [floor, mate] : [mate, floor]);
type Six = Record<Size, number>;
/** shift는 그쪽의 홈이 깊어진 만큼(얕아졌으면 음수) */
function press(s: Seat, x: Six, shift: number): Pressed {
  if (s.kind === 'face') {
    const { thin } = laid(s, x);
    const deep = x.floor + x.mate;
    return { deep, thin, squeeze: 1 - deep / thin };
  }
  const [inner, outer] = sidesOf(s, x.floor, x.mate);
  const deep = (outer - inner) / 2 + shift;
  const thin = thinned(x.id, x.cs, inner);
  return { deep, thin, squeeze: 1 - deep / thin };
}
/** 옆의 틈(반지름 쪽): 가운데일 때 */
const gapOf = (s: Seat, x: Six): number => (s.kind === 'face' ? x.mate : s.kind === 'shaft' ? x.mate - x.land : x.land - x.mate) / 2;
/** 두 축이 쏠릴 수 있는 만큼 */
const slipOf = (s: Seat, x: Six): number => (s.kind === 'face' ? 0 : Math.max(0, gapOf(s, x), s.off));
/** 홈의 부피: 바닥에서 맞은편까지, 둥글린 모서리와 백업 링을 뺀 것 */
export function roomOf(s: Seat, x: Pick<Six, 'floor' | 'mate' | 'width' | 'land'>): number {
  if (s.kind === 'face') {
    const H = x.floor + x.mate;
    return Math.PI * (x.land + x.width) * (x.width * H + (s.draft * H * H) / 2) - s.cut - s.backs.volume;
  }
  const up = s.kind === 'shaft' ? 1 : -1;
  const [r, H] = [x.floor / 2, ((x.mate - x.floor) / 2) * up];
  const k = s.draft;
  return 2 * Math.PI * (r * x.width * H + (up * x.width * H * H) / 2 + (r * k * H * H) / 2 + (up * k * H ** 3) / 3) - s.cut - s.backs.volume;
}
export const ringVolume = (id: number, cs: number): number => (Math.PI * Math.PI * cs * cs * (id + cs)) / 4;
const fillOf = (s: Seat, x: Six): number => { const v = roomOf(s, x); return v > 0 ? ringVolume(x.id, x.cs) / v : Infinity; };
const stretchOf = (s: Seat, x: Six): number => (s.kind === 'face' ? laid(s, x).stretch : sidesOf(s, x.floor, x.mate)[0] / x.id - 1);

/** 한 때의 답. slip은 한쪽으로 쏠렸을 때의 덜 눌리는 쪽과 더 눌리는 쪽 */
export interface Seen {
  mid: Pressed;
  slip: { loose: Pressed; tight: Pressed };
  stretch: number;
  fill: number;
  /** 옆의 틈: 가운데일 때, 한쪽으로 쏠려 모두 한쪽에 모일 때 */
  gap: number;
  gapSide: number;
}
export function nominalOf(s: Seat): Seen {
  const e = slipOf(s, s);
  const gap = gapOf(s, s);
  return { mid: press(s, s, 0), slip: { loose: press(s, s, e), tight: press(s, s, 0 - e) }, stretch: stretchOf(s, s), fill: fillOf(s, s), gap, gapSide: Math.max(0, gap) * 2 };
}
/** 공차로 가장 나쁜 때 */
export interface Worst {
  /** 가장 덜 눌리는 때와 가장 많이 눌리는 때: 가운데일 때와 쏠렸을 때 */
  least: { mid: Pressed; slip: Pressed };
  most: { mid: Pressed; slip: Pressed };
  stretch: Limit;
  fill: Limit;
  gapSide: number;
}
/** 여섯 치수의 한계가 모두 있을 때만 */
export function worstOf(s: Seat, limits: Partial<Record<Size, Limit>>): Worst | null {
  if (SIZES.some((k) => !limits[k])) return null;
  const at = limits as Record<Size, Limit>;
  if (s.kind === 'face') return worstFace(s, at);
  const shaft = s.kind === 'shaft';
  /** loose: 홈이 깊고 O링이 가늘다. 옆의 틈은 두 쪽 모두에서 가장 넓은 것 */
  const pick = (loose: boolean): Six => {
    const [deep, thin] = loose ? [0, 1] as const : [1, 0] as const;
    return { floor: at.floor[shaft ? deep : thin], mate: at.mate[shaft ? thin : deep], land: at.land[shaft ? 0 : 1], width: at.width[loose ? 1 : 0], id: at.id[deep], cs: at.cs[deep] };
  };
  const [loose, tight] = [pick(true), pick(false)];
  // 쏠린 쪽의 홈은 옆과 바닥의 깊이 그대로라 맞은편의 지름을 타지 않는다: 구멍에 판 홈에서는 축이 가늘 때 O링이 덜 늘어나 더 굵다. 두 끝을 모두 본다
  const pushed = at.mate.map((mate) => { const x = { ...tight, mate }; return press(s, x, 0 - slipOf(s, x)); }).reduce((p, q) => (q.squeeze > p.squeeze ? q : p));
  const inner = shaft ? at.floor : at.mate;
  return {
    least: { mid: press(s, loose, 0), slip: press(s, loose, slipOf(s, loose)) },
    most: { mid: press(s, tight, 0), slip: pushed },
    stretch: [inner[0] / at.id[1] - 1, inner[1] / at.id[0] - 1],
    fill: [fillOf(s, loose), fillOf(s, tight)],
    gapSide: 2 * Math.max(0, gapOf(s, loose)),
  };
}

/** 평면의 홈의 가장 나쁜 때: 깊이와 틈은 한쪽으로 모으고, 굵기 · 늘어난 몫 · 부피는 벽의 지름과 O링의 두 끝을 모두 대어 본다 */
function worstFace(s: Seat, at: Record<Size, Limit>): Worst {
  const all: Six[] = [0, 1].flatMap((d) => [0, 1].flatMap((w) => [0, 1].flatMap((i) => [0, 1].flatMap((c) => [0, 1].map((h): Six => ({ floor: at.floor[h]!, mate: at.mate[h]!, land: at.land[d]!, width: at.width[w]!, id: at.id[i]!, cs: at.cs[c]! }))))));
  const held = all.map((x) => press(s, x, 0));
  const [least, most] = [held.reduce((p, q) => (q.squeeze < p.squeeze ? q : p)), held.reduce((p, q) => (q.squeeze > p.squeeze ? q : p))];
  const span = (l: readonly number[]): Limit => l.reduce<Limit>(([a, b], v) => [Math.min(a, v), Math.max(b, v)], [Infinity, -Infinity]);
  return { least: { mid: least, slip: least }, most: { mid: most, slip: most }, stretch: span(all.map((x) => stretchOf(s, x))), fill: span(all.map((x) => fillOf(s, x))), gapSide: at.mate[1] };
}

/** 사람이 넣은 좋은 범위(넣지 않은 것은 null) */
export interface Good {
  squeeze: [number | null, number | null];
  stretch: [number | null, number | null];
  fill: number | null;
}
/** 넣은 범위를 지키는 홈: 바닥의 지름의 범위(지킬 수 없으면 none)와 너비의 아래 끝. 범위를 넣지 않은 쪽은 null */
export interface Allowed {
  floor: { lo: number | null; hi: number | null } | 'none' | null;
  width: number | null;
}
/**
 * 바닥의 지름과 너비만 바꿔 넣은 범위를 지키는 데. 공차의 폭은 그대로 따라 옮기고, 공차를 모르면 적힌 치수로만 본다. slip이면 쏠렸을 때까지.
 * 모두 바닥의 지름에 한쪽으로만 바뀐다: 반씩 좁혀 찾는다
 */
export function allowed(s: Seat, limits: Partial<Record<Size, Limit>>, good: Good, slip: boolean): Allowed {
  const shaft = s.kind === 'shaft';
  const whole = worstOf(s, limits);
  const at = (key: 'floor' | 'width', v: number): { least: number; most: number; stretch: Limit; fill: number } => {
    const x: Seat = { ...s, [key]: v };
    const l = whole ? worstOf(x, { ...limits, [key]: limits[key]!.map((q) => q + v - s[key]) as unknown as Limit })! : null;
    if (l) return { least: slip ? l.least.slip.squeeze : l.least.mid.squeeze, most: slip ? l.most.slip.squeeze : l.most.mid.squeeze, stretch: l.stretch, fill: l.fill[1] };
    const n = nominalOf(x);
    return { least: slip ? n.slip.loose.squeeze : n.mid.squeeze, most: slip ? n.slip.tight.squeeze : n.mid.squeeze, stretch: [n.stretch, n.stretch], fill: n.fill };
  };
  /** 바닥이 맞은편에 붙은 데(눌린 몫이 가장 큼)와, O링의 굵기보다 훨씬 깊은 데 */
  const [near, far] = s.kind === 'face' ? [1e-6 * s.cs - Math.min(0, s.mate), 8 * s.cs] : shaft ? [s.mate - 1e-6 * s.mate, Math.max(1e-6 * s.mate, s.mate - 8 * s.cs)] : [s.mate + 1e-6 * s.mate, s.mate + 8 * s.cs];
  /** ok가 참인 쪽과 거짓인 쪽의 경계 */
  const edge = (yes: number, no: number, ok: (v: number) => boolean): number | null => {
    if (!ok(yes)) return null;
    if (ok(no)) return no;
    for (let i = 0; i < 60; i++) {
      const m = (yes + no) / 2;
      if (ok(m)) yes = m;
      else no = m;
    }
    return yes;
  };
  let [deepest, shallowest]: [number | null, number | null] = [null, null];
  let none = false;
  /** 바닥이 맞은편 쪽으로 얼마나 붙었는지: 클수록 많이 눌린다 */
  const more = (a: number, b: number): boolean => (shaft ? a > b : a < b);
  const keep = (v: number | null, low: boolean): void => {
    if (v === null) none = true;
    else if (low) deepest = deepest === null || more(v, deepest) ? v : deepest;
    else shallowest = shallowest === null || more(shallowest, v) ? v : shallowest;
  };
  const [lo, hi] = good.squeeze;
  if (lo !== null) keep(edge(near, far, (v) => at('floor', v).least >= lo), true);
  if (hi !== null) keep(edge(far, near, (v) => at('floor', v).most <= hi), false);
  // 늘어난 몫은 축에 판 홈에서만 바닥을 따라간다
  if (shaft && good.stretch[0] !== null) keep(edge(near, far, (v) => at('floor', v).stretch[0] >= good.stretch[0]!), true);
  if (shaft && good.stretch[1] !== null) keep(edge(far, near, (v) => at('floor', v).stretch[1] <= good.stretch[1]!), false);
  const asked = lo !== null || hi !== null || (shaft && (good.stretch[0] !== null || good.stretch[1] !== null));
  if (deepest !== null && shallowest !== null && more(deepest, shallowest)) none = true;
  // 너비: 채운 몫이 넣은 것을 넘지 않는 가장 좁은 데. O링과 백업 링이 들어갈 너비보다 좁을 수 없다
  let width: number | null = null;
  if (good.fill !== null && good.fill > 0) {
    const thick = (whole ? limits.cs![1] : s.cs) + s.backs.wide;
    const give = whole ? s.width - limits.width![0] : 0;
    const wide = edge(1e3 * (s.width + thick), 1e-3 * s.width, (v) => at('width', v).fill <= good.fill!);
    width = wide === null ? null : Math.max(wide, thick + give);
  }
  return { floor: !asked ? null : none ? 'none' : shaft ? { lo: deepest, hi: shallowest } : { lo: shallowest, hi: deepest }, width };
}
