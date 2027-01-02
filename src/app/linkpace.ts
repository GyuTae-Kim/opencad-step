/**
 * 이어 움직일 때 부품마다의 빠르기(625차 — 순수, DOM 없음): 끄는 부품을 한결같은 빠르기로 움직이면 나머지 부품과 고른 점이 가장 빠를 때 얼마나 빠르고 그것이 어느 자세인지.
 *
 * - 자세의 차를 시간으로 나누지 않는다. 이음의 식을 그 자세에서 미분한 것(linkage.ts Path.rate)이라 걸음의 크기에 기대지 않는다
 * - 도는 부품은 1분에 도는 바퀴 수, 돌지 않고 나란히 움직이는 부품과 고른 점은 1초에 가는 길이다
 * - 죽는 점에 다가가면 거기서 풀려나는 부품은 끝없이 빨라진다: 남은 거리의 제곱근에 거꾸로 따른다. 죽는 점 앞의 세 자리를 재어 그렇게 커지는 것을 가려, 가장 큰 값을 적지 않고 그렇다고 말한다
 * - 힘 · 관성과 출발하고 멈추는 동안은 셈하지 않는다
 *
 * 일의 양: 재어 볼 자세(많아야 수백과, 줄마다 꼭대기를 좁히는 스물 남짓) × 모르는 수의 세제곱
 */
import type { V3 } from '../math';
import type { Fmt } from './display';
import { blind, type Built, type Bumps, type Drawn, freeOf, type Motion, peak, placeOf, type PoseText, slides, spread, type Went } from './linkask';
import type { Path, Pose } from './linkage';
import { posed } from './moveask';

/** 빠르기 한 줄: 링크 하나나 고른 점 하나 */
export interface PaceRow {
  kind: 'turn' | 'line';
  link: number;
  /** 고른 점이면 그 차례 */
  trail?: number;
  /** 재어 본 자세마다의 빠르기(바퀴/분이나 장면 단위/초). 끝없이 커지는 데는 top 위를 자른다 */
  line: number[];
  /** 가장 빠른 때. 끝없이 커지면 null */
  top: { v: number; s: number } | null;
  /** 처음부터 끝까지 같은 빠르기 */
  even: boolean;
  /** 다가가면 끝없이 빨라지는 자세들 */
  blow: number[];
}
export interface Pace {
  at: number[];
  rows: PaceRow[];
  /** 본 범위 */
  range: readonly [number, number];
  /** 부품이 걸리는 자세까지만 본 쪽이 있다 */
  cut: boolean;
}
/** 끄는 빠르기를 1초에 바뀌는 끄는 값으로: 돌리면 1분에 도는 바퀴 수, 밀면 장면 단위의 길이 */
export const perSecond = (kind: Motion['kind'], pace: number): number => (kind === 'turn' ? (pace * 2 * Math.PI) / 60 : pace);

/** 자세와 그 바뀌는 만큼에서 링크 위의 점(조립된 자리)이 가는 쪽. 가짜 링크(나사)는 놓이는 행렬이 두 자세로 되어 있어, 바뀌는 쪽으로 아주 조금 앞뒤로 옮겨 본다 */
function drift(b: Pick<Built, 'plane' | 'odd'>, at: readonly Pose[], go: readonly Pose[], link: number, p: V3): V3 {
  const fast = go.reduce((m, x) => Math.max(m, Math.abs(x.t)), 0);
  const h = fast > 1e-9 ? 1e-4 / fast : 1;
  const [x, y] = [h, -h].map((k) => posed(placeOf(b, at.map((q, i) => ({ x: q.x + k * go[i]!.x, y: q.y + k * go[i]!.y, t: q.t + k * go[i]!.t })), link), p)) as [V3, V3];
  return x.map((c, k) => (c - y[k]!) / (2 * h)) as V3;
}
/** 자세와 그 바뀌는 만큼. 줄이 여럿이면 같은 자세를 거듭 풀지 않게 적어 둔 것을 준다 */
type Moves = Pick<Path, 'at' | 'rate'>;
function kept(path: Moves): Moves {
  const [ats, rates] = [new Map<number, Pose[]>(), new Map<number, Pose[] | null>()];
  return {
    at: (s) => ats.get(s) ?? ats.set(s, path.at(s)).get(s)!,
    rate: (s) => {
      let had = rates.get(s);
      if (had === undefined) rates.set(s, (had = path.rate(s)));
      return had;
    },
  };
}
/** 그 자세에서 한 줄의 빠르기. 정해지지 않으면 null */
export function paceAt(b: Built, path: Moves, x: Pick<PaceRow, 'kind' | 'link'> & { p?: V3 }, per: number, s: number): number | null {
  const go = path.rate(s);
  if (!go) return null;
  if (x.kind === 'turn') return (Math.abs(go[x.link]!.t) * per * 60) / (2 * Math.PI);
  return Math.hypot(...drift(b, path.at(s), go, x.link, x.p ?? b.plane.o)) * per;
}
/** 죽는 점 앞의 세 자리(범위의 몫). 끝없이 커지는 것은 걸음마다 늘어나는 만큼이 열 배가 되고, 그렇지 않은 것은 열에 하나가 된다 */
const STEPS = [1e-4, 1e-6, 1e-8] as const;
/** 끝없이 커지는 줄의 그래프는 끝에서 이만큼(범위의 몫) 떨어진 데의 값까지를 보인다 */
const SHOWN = 0.03;

/** range는 볼 데(걸리는 자세 앞까지). per는 1초에 바뀌는 끄는 값. 갈 데가 없으면 null */
export function paceOf(b: Built, path: Path, went: readonly Went[], drawn: readonly Pick<Drawn, 'trail'>[], per: number, [lo, hi]: readonly [number, number]): Pace | null {
  const wide = hi - lo;
  if (!(wide > 0)) return null;
  /** 막히거나 갈라지는 끝에서는 그 바로 앞까지만 잰다 */
  const ends = ([[path.down, lo, 1], [path.up, hi, -1]] as const).map(([side, end, way]) => ({ end, way, stop: side.end === end ? side.stop : null }));
  const near = ends.map(({ end, way, stop }) => end + way * (stop ? 1e-4 * wide : 0)) as [number, number];
  const moves = kept(path);
  const at = [near[0], ...spread(path).filter((s) => s > near[0] + 1e-6 * wide && s < near[1] - 1e-6 * wide), near[1]];
  const rows = [
    ...went.map((w): Pick<PaceRow, 'kind' | 'link'> => ({ kind: slides(w) ? 'line' : 'turn', link: w.link })),
    ...drawn.map(({ trail }, i) => ({ kind: 'line' as const, link: trail.link, trail: i, p: trail.p })),
  ].map((x: Pick<PaceRow, 'kind' | 'link' | 'trail'> & { p?: V3 }): PaceRow => {
    const of = (s: number): number => paceAt(b, moves, x, per, s) ?? 0;
    const line = at.map(of);
    let top = peak(at, line, of);
    const blow = ends.filter(({ stop }) => stop === 'dead').filter(({ end, way }) => {
      const [p, q, r] = STEPS.map((k) => of(end + way * k * wide)) as [number, number, number];
      // 죽는 점에서도 끝이 있는 값은 제곱근으로 다가간다: 가장 가까운 자리의 것까지 보아야 모자라게 말하지 않는다
      if (r > top.v) top = { v: r, s: end };
      return r - q > 3 * Math.abs(q - p) && r - q > 1e-3 * r;
    }).map((x) => x.end);
    const least = line.reduce((m, v) => Math.min(m, v), Infinity);
    if (blow.length) {
      const far = line.reduce((m, v, i) => (blow.every((s) => Math.abs(at[i]! - s) >= SHOWN * wide) ? Math.max(m, v) : m), 0);
      for (let i = 0; i < line.length; i++) line[i] = Math.min(line[i]!, 1.5 * far);
    }
    return { kind: x.kind, link: x.link, ...(x.trail === undefined ? {} : { trail: x.trail }), line, top: blow.length ? null : top, even: !blow.length && top.v - least <= 1e-5 * top.v, blow };
  });
  return { at, rows, range: [lo, hi], cut: lo > path.down.end || hi < path.up.end };
}

/** 볼 범위: 걸리는 데를 다 찾았으면 걸리는 자세 앞까지 */
export const paceRange = (b: Bumps | null, path: Path): [number, number] => (b?.done && !blind(b) ? freeOf(b, path) : [path.down.end, path.up.end]);
/** 그 자세에서 한 줄의 빠르기. 끝없이 커지는 자세면 null. 죽는 점에서도 끝이 있는 것은 그 바로 앞의 것 */
export function paceNow(b: Built, path: Path, { range: [lo, hi] }: Pace, x: PaceRow, p: V3 | undefined, per: number, s: number): number | null {
  const wide = hi - lo;
  if (x.blow.some((v) => Math.abs(v - s) < 1e-6 * wide)) return null;
  const inner = ([[path.down, 1], [path.up, -1]] as const).find(([side]) => side.stop && Math.abs(side.end - s) < 1e-8 * wide);
  return paceAt(b, path, { ...x, ...(p ? { p } : {}) }, per, inner ? inner[0].end + inner[1] * 1e-8 * wide : s);
}

// ───────────────────────── 말 ─────────────────────────

export const PACE_ASK: Record<Motion['kind'], string> = { turn: '끄는 빠르기(분마다 도는 바퀴 수)', slide: '끄는 빠르기(초마다 미는 길이)' };
export const PACE_NOTE = '끄는 부품을 처음부터 끝까지 한결같은 빠르기로 움직일 때의 값입니다. 출발하고 멈추는 동안과 힘은 셈하지 않습니다.';
export const PACE_CUT = '빠르기는 부품이 걸리는 자세 앞까지만 봤습니다.';
export const PACE_BLOW = '끝없이 빨라지는 부품은 그래프의 위를 잘랐습니다. 이 빠르기로는 그 자세까지 끌 수 없습니다.';
export const paceCares = (p: Pace): string[] => [PACE_NOTE, ...(p.cut ? [PACE_CUT] : []), ...(p.rows.some((x) => x.blow.length) ? [PACE_BLOW] : [])];
type Say = Pick<Fmt, 'num' | 'len'>;
export const speedText = (kind: PaceRow['kind'], v: number, f: Say): string => (kind === 'turn' ? `${f.num(v, 3)}바퀴/분` : `${f.len(v)}/s`);
/** 한 줄의 말: 가장 빠를 때와 그 자세, 내내 같은 것, 끝없이 커지는 자세 */
export function paceSays(x: PaceRow, pose: PoseText, f: Say): string[] {
  if (!x.top) return x.blow.map((s) => `${pose(s)}에 다가가면 끝없이 빨라집니다`);
  const { v, s } = x.top;
  if (x.even) return [x.kind === 'turn' ? `내내 ${f.num(v, 3)}바퀴/분으로 돎` : `내내 ${f.len(v)}/s의 빠르기로 감`];
  return [x.kind === 'turn' ? `가장 빠르게 돌 때 ${f.num(v, 3)}바퀴/분, ${pose(s)}에서` : `가장 빠르게 갈 때 ${f.len(v)}/s, ${pose(s)}에서`];
}
