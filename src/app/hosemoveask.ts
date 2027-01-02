/**
 * 움직일 때의 호스와 케이블: 물음과 말(627차 — 순수, DOM 없음). 줄을 붙잡은 데(두 끝과 클램프)가 어느 부품과 함께 가는지를 움직여 보기의 것에서 읽고, 구간마다 둔 길이를 내고, 셈(hosemove.ts — 워커)의 답을 말로 옮긴다. 화면은 hosemoveview.ts, 파일은 hosepaper.ts.
 *
 * - 구간마다 둔 길이: 첫 끝에서 클램프까지는 사람이 넣은 것(넣지 않았으면 그린 줄의 자리 — 626차의 답에 적힌 것), 마지막 구간은 자른 길이에서 두 끝에 물리는 길이와 앞 구간들을 뺀 나머지다.
 *   자른 길이에는 물리는 길이가 들어 있고, 여유는 그것까지 더한 것에 곱한 것이다: 빼지 않으면 그만큼 넉넉하다고 잘못 말한다
 * - 온 길이가 남아도 한 구간이 당겨질 수 있다: 늘 구간마다 말한다
 * - 모르는 것은 정하지 않는다: 부품이 이음에 들지 않아 함께 가는지 모르면 묻고, 길이나 반지름이 비었으면 그것이 드는 답을 내지 않고 무엇이 비었는지 말한다
 * - 짧게 끊게 하지 않는다: 드는 길이와 모자라는 길이는 올림하고, 둔 길이와 남는 길이는 내림한다
 */
import type { V3 } from '../math';
import type { Fmt } from './display';
import { fmtCount } from './format';
import { lineOf, midBend, type Rides, type Run, type Talk, type Verdict } from './hoseask';
import { type Hold, leastBend, type ManyMove, type OneMove, type RideDone, type RideSpan } from './hosemove';
import type { HoseDone } from './hosenear';
import { bentFrom } from './hoseroute';

/** 움직여 보기가 건네는 움직임(doc.ts Poser.carrier). 자세는 라디안이나 장면 단위 */
export interface Carrier {
  kind: OneMove['kind'];
  /** 축의 이름 */
  axis: string;
  move: OneMove | ManyMove;
  /** 갈 수 있는 두 끝과, 그것이 넣은 범위보다 좁은지(죽는 점 등) */
  from: number;
  to: number;
  cut: boolean;
  /** 함께 가는 부품들의 묶음(링크 1부터): 대표 그물과, 그 밖의 부품 수 */
  links: { mesh: string; more: number }[];
  /** 그물이 든 링크. 0은 가만히 있는 것, 모르면 null */
  linkOf(mesh: string): number | null;
  /** 그 자세에서 링크가 놓이는 행렬(장면 단위) */
  at(link: number, s: number): number[];
  now(): number;
  go(s: number): void;
}
/** 줄을 붙잡은 데 하나 */
export interface Holder {
  key: 'from' | 'to' | number;
  name: string;
  /** 부품의 이름(파일의 글)과 부품의 열쇠 */
  part: string;
  who: string;
  rides: Rides | undefined;
  unsure: boolean;
  /** 지나가는 점들(lineOf의 stops) 가운데 몇째인지 */
  stop: number;
}
export const holderName = (key: Holder['key'], clamps: readonly number[]): string => (key === 'from' ? '첫 끝' : key === 'to' ? '뒤 끝' : `클램프 ${fmtCount(clamps.indexOf(key) + 1)}`);
/** 두 끝과 클램프들. 두 끝을 고르지 않았으면 빈 목록 */
export function holdersOf(r: Run): Holder[] {
  const { from, to, via } = r;
  if (!from || !to) return [];
  const clamps = via.flatMap((v, i) => (v.dir ? [i] : []));
  return [
    { key: 'from', name: holderName('from', clamps), part: from.part, who: from.name, rides: from.rides, unsure: false, stop: 0 },
    ...clamps.map((i): Holder => ({ key: i, name: holderName(i, clamps), part: via[i]!.part, who: via[i]!.name, rides: via[i]!.rides, unsure: !!via[i]!.unsure, stop: i + 1 })),
    { key: 'to', name: holderName('to', clamps), part: to.part, who: to.name, rides: to.rides, unsure: false, stop: via.length + 1 },
  ];
}
/** 붙잡은 데가 함께 가는 링크. 모르면 null. mesh는 그 부품의 그물 하나 */
export function linkOf(x: Holder, c: Pick<Carrier, 'linkOf'>, mesh: string | undefined): number | null {
  const own = x.unsure || mesh === undefined ? null : c.linkOf(mesh);
  if (own !== null) return own;
  return x.rides === 'still' ? 0 : x.rides ? c.linkOf(x.rides[0]) : null;
}

/** 붙잡은 두 자리 사이 */
export interface SpanNow {
  /** 1부터 */
  no: number;
  a: Holder;
  b: Holder;
  /** 두 자리가 함께 가서 달라지지 않는지 */
  fixed: boolean;
  /** 지나갈 점의 수와, 조립된 자리에서 그린 줄의 길이 */
  through: number;
  rest: number;
  /** 둔 길이. 모르면 null */
  long: number | null;
  /** 끝 이음에서 곧게 나갈 길이(628차. 이 구간에 든 것의 합)와, 줄을 붙잡은 두 자리 */
  lead: number;
  ends: [Hold, Hold];
  ask: RideSpan;
}
/** 줄 하나를 움직일 때 볼 것. why는 셈하지 못하는 까닭 */
export interface Riding {
  spans: SpanNow[];
  holders: Holder[];
  /** 함께 가는 것을 모르는 데 */
  lost: Holder[];
  /** 쓴 자른 길이(넣은 것이거나 셈한 것). 모르면 null */
  cut: number | null;
  why: string | null;
  /** 가운데 줄의 가장 작은 굽힘 반지름. 모르면 null */
  R: number | null;
}
/** 클램프마다 첫 끝에서 줄을 따라 둔 길이: 넣은 것이 앞선다 */
export const markOf = (r: Run, done: Pick<HoseDone, 'long'>, i: number): number => r.via[i]!.mark ?? done.long.slice(0, i + 1).reduce((n, v) => n + v, 0);

export function ridingOf(r: Run, v: Pick<Verdict, 'cut'>, done: Pick<HoseDone, 'long'>, c: Pick<Carrier, 'linkOf'>, meshOf: (part: string) => string | undefined): Riding {
  const stops = lineOf(r)!.stops;
  const bent = bentFrom(stops);
  const holders = holdersOf(r);
  const links = holders.map((x) => linkOf(x, c, meshOf(x.part)));
  const [a, b] = r.grips;
  const cut = r.cutNow ?? v.cut;
  const free = cut === null || a === null || b === null ? null : cut - a - b;
  const R = midBend(r);
  const marks = holders.map((x) => (typeof x.key === 'number' ? markOf(r, done, x.key) : x.key === 'from' ? 0 : free));
  const spans = holders.slice(1).map((y, i): SpanNow => {
    const x = holders[i]!;
    const [u, w] = [marks[i]!, marks[i + 1]!];
    const long = u === null || w === null ? null : w - u;
    const hold = (h: Holder, k: number, from: readonly { p: V3 }[] = bent): Hold => ({ p: from[h.stop]!.p, dir: stops[h.stop]!.dir! as V3, link: links[k] ?? 0 });
    const lead = (stops[x.stop]!.lead ?? 0) + (stops[y.stop]!.lead ?? 0);
    return { no: i + 1, a: x, b: y, fixed: links[i] === links[i + 1], through: y.stop - x.stop - 1, rest: done.long.slice(x.stop, y.stop).reduce((n, l) => n + l, 0), long, lead, ends: [hold(x, i, stops), hold(y, i + 1, stops)], ask: { a: hold(x, i), b: hold(y, i + 1), R, long: long === null ? null : long - lead, ...(lead ? { lead } : {}) } };
  });
  const short = spans.find((x) => x.long !== null && !(x.long > 0));
  const stiff = spans.find((x) => x.long !== null && !(x.long > x.lead));
  return {
    spans, holders, cut, R,
    lost: holders.filter((_, i) => links[i] === null),
    why: free !== null && !(free > 0) ? '자른 길이가 두 끝에 물리는 길이보다 길지 않습니다.' : short ? `구간 ${fmtCount(short.no)}에 둔 길이가 남지 않습니다. 자른 길이와 클램프의 자리를 확인하십시오.` : stiff ? `구간 ${fmtCount(stiff.no)}에 둔 길이가 끝에서 곧게 나갈 길이보다 길지 않습니다.` : null,
  };
}

/** 고쳐야 하는 것 하나와 그 자세 */
export interface RideTold {
  text: string;
  s: number;
  /** 그런 자세들 */
  range?: [number, number][];
}
export interface SpanSaid extends SpanNow {
  got: RideDone;
  /** 모자라지 않게 둘 길이. 반지름을 모르면 null */
  least: number | null;
}
export interface RideVerdict {
  bad: RideTold[];
  /** 넣지 않아 답하지 않은 것 */
  blank: string[];
  /** 덧붙일 말 */
  care: string[];
  spans: SpanSaid[];
  /** 모든 자세에서 모자라지 않게 자를 길이: 여유 없이, 여유까지, 클램프마다의 자리. 답할 수 없으면 null */
  cut: { bare: number; spare: number | null; marks: { name: string; at: number }[] } | null;
}
/** 굽은 안쪽이나 가운데 줄에서 잰 반지름: 넣은 굽힘 반지름과 같은 데서 */
export const ownBend = (r: Pick<Run, 'by' | 'od'>, v: number): number => (r.by === 'mid' || r.od === null ? v : Math.max(0, v - r.od / 2));
const TINY = 1e-6;
export function judgeRide(r: Run, x: Riding, got: readonly RideDone[], t: Talk, pose: (s: number) => string): RideVerdict {
  const { R } = x;
  const spans = x.spans.map((q, i): SpanSaid => ({ ...q, got: got[i]!, least: R === null ? null : Math.max(got[i]!.need.v, q.fixed || q.through ? q.rest : 0) }));
  const bad: RideTold[] = [];
  const care: string[] = [];
  for (const q of spans) {
    const { got: g, long } = q;
    const no = fmtCount(q.no);
    // 두 자리가 함께 움직이면 어느 자세나 같다: 자세를 꼽지 않는다
    const range = q.fixed ? [] : g.short;
    if (long !== null) {
      const eps = TINY + 1e-9 * long;
      if (g.far.v > long + eps) bad.push({ text: q.lead ? `구간 ${no}에서 줄이 닿지 못합니다: 곧게 나갈 길이와 그 뒤의 곧은 거리를 더한 것이 둔 길이보다 ${t.up(g.far.v - long)} 깁니다` : `구간 ${no}에서 줄이 닿지 못합니다: 두 자리의 곧은 거리가 둔 길이보다 ${t.up(g.far.v - long)} 깁니다`, s: g.far.s, range });
      else if (R !== null && g.need.v > long + eps) bad.push({ text: `구간 ${no}에서 줄이 ${t.up(g.need.v - long)} 모자랍니다: 굽힘 반지름을 지키며 이을 때 드는 길이 ${t.up(g.need.v)}`, s: g.need.s, range });
      else if (R === null && r.od !== null && g.tight!.v <= r.od / 2) bad.push({ text: `구간 ${no}에서 꺾입니다: 가운데 줄의 반지름이 바깥 지름의 반보다 작습니다`, s: g.tight!.s });
      if (R !== null && g.loose! < R * (1 - 1e-9)) bad.push({ text: `구간 ${no}에서 남은 길이 때문에 굽힘 반지름을 지킬 수 없습니다: 어떻게 늘어져도 ${t.up(ownBend(r, g.loose!))}보다 완만하게 놓이지 않습니다`, s: g.near.s });
      if (q.through && long < q.rest - eps) care.push(`구간 ${no}에 둔 길이가 그린 줄보다 ${t.up(q.rest - long)} 짧습니다. 지나갈 점을 지나지 못할 수 있습니다.`);
    }
    if (q.through && !q.fixed) care.push(`구간 ${no}의 지나갈 점 ${fmtCount(q.through)}개는 줄을 붙잡지 않으므로, 움직일 때는 지나지 않는 것으로 봅니다. 붙잡는 데라면 쪽을 정해 클램프로 바꾸십시오.`);
  }
  // ── 거꾸로: 모자라지 않게 자를 길이 ──
  const [a, b] = r.grips;
  let cut: RideVerdict['cut'] = null;
  if (R !== null && a !== null && b !== null) {
    let run = 0;
    const marks = spans.slice(0, -1).map((q) => ({ name: q.b.name, at: (run += q.least!) }));
    const bare = run + spans[spans.length - 1]!.least! + a + b;
    cut = { bare, spare: r.spare === null ? null : bare * (1 + r.spare / 100), marks };
    for (const q of spans) {
      const loose = leastBend(q.least! - q.lead, q.got.near.v - q.lead);
      if (!q.fixed && loose < R * (1 - 1e-9)) care.push(`구간 ${fmtCount(q.no)}에 모자라지 않게 길이를 두면 두 자리가 가장 가까운 ${pose(q.got.near.s)}에서 굽힘 반지름을 지킬 수 없습니다. 길이로는 풀리지 않으니 끝이나 클램프의 자리를 옮기십시오.`);
    }
    if (x.spans.reduce((n, q) => n + q.rest, 0) > spans.reduce((n, q) => n + q.least!, 0) + TINY) care.push('이 길이는 처음 자리에 그린 줄보다 짧습니다. 그린 대로 놓이게 하려면 「자를 길이」와 이 길이 가운데 긴 것으로 끊으십시오.');
  }
  return {
    bad, care, spans, cut,
    blank: [
      ...(R === null ? [r.bend !== null ? '굽은 안쪽의 반지름은 바깥 지름이 있어야 압니다. 두 자리의 곧은 거리로만 보았으니, 둔 길이가 그보다 길어도 넉넉하다고 할 수 없습니다.' : '가장 작은 굽힘 반지름을 넣지 않아 두 자리의 곧은 거리로만 보았습니다. 둔 길이가 그보다 길어도 넉넉하다고 할 수 없습니다.'] : []),
      ...(x.cut === null || a === null || b === null ? [a === null || b === null ? '두 끝에 물리는 길이를 넣지 않아 구간에 둔 길이를 모릅니다. 모자라는지와 얼마나 급하게 굽는지 말하지 않습니다.' : '자른 길이나 여유를 넣지 않아 구간에 둔 길이를 모릅니다. 모자라는지와 얼마나 급하게 굽는지 말하지 않습니다.'] : []),
    ],
  };
}
/** 머리말 */
export const rideHead = (v: RideVerdict): string => (v.bad.length ? `움직일 때 고칠 데 ${fmtCount(v.bad.length)}곳` : v.blank.length ? '움직일 때 본 것에서는 걸리는 데가 없지만, 답하지 못한 것이 있습니다' : '본 자세에서는 모자라는 구간이나, 둔 길이로 굽힘 반지름을 지킬 수 없는 구간이 없습니다');
/** 자세의 범위들 */
export const rangeText = (l: readonly (readonly [number, number])[], pose: (s: number) => string): string => l.map(([a, b]) => (b - a > 1e-9 * (1 + Math.abs(a)) ? `${pose(a)} ~ ${pose(b)}` : pose(a))).join(', ');
/** 가장 많이 남는 길이(둔 길이와 굽힘 반지름을 알고 모자라지 않는 때가 있으면) */
export const spareOf = (q: Pick<SpanSaid, 'long' | 'got' | 'least'>): number | null => (q.least !== null && q.long !== null && q.long > q.got.least.v ? q.long - q.got.least.v : null);
/** 꼬이는 각과, 둔 길이를 알면 1 m에 몇 도인지(628차). 올림한다: 덜 꼬인다고 하지 않는다. 곧게 나가는 데는 이음이 붙잡고 있어 길이에서 뺀다 */
export function twistText(q: Pick<SpanSaid, 'got' | 'ask'>, f: Pick<Fmt, 'num'>): { most: string; perM: string | null } {
  const d = (q.got.twist!.v * 180) / Math.PI;
  const up = (v: number): string => `${f.num(Math.ceil(v * 10 - 1e-4) / 10 + 0, 1)}°`;
  return { most: up(d), perM: q.ask.long !== null && q.ask.long > 0 && d > 1e-4 ? up((d * 1000) / q.ask.long) : null };
}
export const TWIST_LOST = '꼬이는 각을 말하지 않습니다: 처음 자리에서 줄이 상대의 거의 반대편으로 나가, 어느 쪽으로 돌아가는지에 따라 답이 갈립니다.';
export const TWIST_HIDDEN = '줄이 상대의 거의 반대편으로 나가는 자세에서는 꼬이는 각을 재지 못했습니다. 그 자세들을 뺀 것입니다.';
export const RIDE_CUT_NOTE = '움직일 때 자를 길이 = (구간마다 모든 자세에서 드는 길이 가운데 가장 긴 것 + 두 끝에 물리는 길이) × (1 + 여유). 클램프를 적힌 자리에 물려야 구간마다 모자라지 않습니다.';
export const RIDE_LIMITS = [
  '줄은 클램프에서 미끄러지지 않고, 구간에 둔 길이는 움직여도 달라지지 않는 것으로 봅니다.',
  '반지름은 둔 길이로 가장 덜 급하게 놓일 때의 것입니다. 길이가 남는 자세에서는 늘어져 이보다 급하게 굽을 수 있고, 그 꼴은 말하지 않습니다.',
  '움직이는 동안 줄이 부품이나 다른 줄, 제 몸에 닿는지는 보지 않습니다.',
  '꼬이는 각은 처음 자리에서 꼬이지 않게 물린 줄의 두 자리가 줄 둘레로 서로 돈 만큼입니다. 두 자리를 곧게 잇는 쪽을 따라 잰 것이라 크게 늘어진 줄에서는 다를 수 있고, 줄이 견딜지는 말하지 않습니다.',
  '압력이 걸리면 호스가 짧아지기도 합니다. 그 몫은 셈에 없으니 여유에 넣으십시오. 무게로 처지는 꼴과 몇 번 움직이면 닳는지는 말하지 않습니다.',
  '움직여 보기에 넣은 범위를 모두 봅니다. 부품끼리 걸려 가지 못하는 자세도 들어 있습니다.',
] as const;
