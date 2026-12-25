/**
 * 한 장에 단면도를 여럿 놓기(574차 — 순수, DOM 없음. 투영도 워커 조각): 세 그림(또는 보는 방향 하나) 곁에 단면도 A–A · B–B …를 놓을 자리와, 자르는 선 · 보는 방향 화살표 · 이름의 자리를 정한다.
 *
 * - 자르는 선은 단면마다 하나, 그 평면이 선으로 보이는 첫 그림(앞 · 위 · 오른쪽 차례)에 놓는다. 그런 그림이 없으면 이미 자리를 아는 단면도에, 거기도 없으면 단면도 제목 아래에 평면의 법선과 위치를 적는다
 * - 자르는 선의 두 끝은 그림의 상자 밖이다: 굵은 선, 직각으로 꺾은 보는 방향 화살표, 이름. 이미 놓은 것이나 그림과 겹치면 바깥으로 민다. 같은 쪽을 보는 나란한 단면은 화살표가 향한 쪽의 것부터 놓아,
 *   화살표가 옆 단면의 선을 지나지 않게 한다. 그쪽의 전체 치수는 표시보다 바깥에 놓는다
 * - 반단면(578차)의 자르는 선은 자른 쪽 끝에서 가운데 선까지만 가고, 거기서 직각으로 꺾여 보는 사람 쪽으로 나온다. 나온 끝에는 굵은 선과 이름만 있고 화살표가 없다(보는 방향이 그 선과 겹친다)
 * - 단면도는 격자로 묶어 세 그림의 빈 귀(제3각법은 오른쪽 위, 제1각법은 왼쪽 아래) · 오른쪽 · 아래에 놓아 보고, 용지에 가장 크게 드는 것을 고른다
 * - 이름 · 화살표 · 글자의 크기와 자리는 스스로 정한 것이다(어느 규격의 본문도 읽지 못했다). 이름에 쓰지 않는 글자는 cutlist.ts
 */
import { type Dim, dimBox, overall, type Sides } from './dims';
import type { Words } from './holesheet';
import type { P2 } from './outline';
import type { ViewFrame } from './project';

/** 종이 mm: 그림 상자에서 굵은 선까지(중심선은 3 mm 나온다), 굵은 선, 화살표 · 화살촉, 이름과 제목의 글자 높이, 평면을 적는 글 */
const START = 4;
const STROKE = 6;
const ARROW = 7;
const HEAD = 3;
export const NAME = 3.5;
const NOTE = 2.5;
/** 표시끼리 떨어질 거리 */
const CLEAR = 0.8;
/** 겹치면 바깥으로 밀 거리: 처음 여덟 번은 2 mm씩, 그 뒤로는 4 mm씩. 밀어 볼 횟수(단면마다 셋을 더한다: 나란한 표시들을 모두 지나칠 만큼) */
const push = (level: number): number => (level < 8 ? level * 2 : level * 4 - 16);
const MOST = 20;
/** 한쪽으로 비켜 다시 놓을 때 볼 자리의 수 */
const TRIES = 60_000;
/** 비켜 놓은 이름을 더 비켜 볼 거리들 */
const ASIDE = [0, 1.5, 3];
/** 겹친 것의 값: 굵은 선 · 이름 · 그림끼리, 이름에 가는 선, 화살표에 가는 선 */
const [HARD, THIN, SOFT] = [1e6, 1e3, 1];
/** 치수선은 표시에서 이만큼 더 밖에(글자가 치수선과 그림 사이에 놓이는 쪽이 있다) */
const BEYOND = 4.5;
/** 그림에서 치수선까지(dims.ts와 같다) */
const AWAY = 10;
/** 중심선이 그림 밖으로 나오는 길이 */
const OVER = 3;
/** 단면도 사이의 틈: 종이 mm와, 가장 큰 그림의 몫 */
const APART = 8;
const PART = 0.05;
/** 세 그림 사이의 틈(projectdxf.ts와 같다) */
const GAP = 0.15;
/** 평면이 선으로 보이는 것으로 볼 각 */
const EDGE_ON = 1e-6;

const LETTERS = 'ABCDEFGHJKLMNPRTUVWY';
/** i째(0부터) 단면의 이름: A … Y, AA, AB … */
export function cutName(i: number): string {
  const n = LETTERS.length;
  return (i < n ? '' : cutName(Math.floor(i / n) - 1)) + LETTERS[i % n]!;
}
/** 꺾은 단면 · 반단면을 곧은 온단면들로 푼다(594차): 꺾는 축과 가운데 선은 단면 틀을 따라 적은 것이라, 부품을 돌려 놓으면 그대로 쓸 수 없다. 이름은 부르는 쪽이 다시 붙인다 */
export const straightened = <T extends { offset: number; bend?: { turns: readonly { offset: number }[] }; half?: unknown }>(list: readonly T[]): Omit<T, 'bend' | 'half'>[] =>
  list.flatMap(({ bend, half: _, ...c }) => [...new Set([c.offset, ...(bend?.turns ?? []).map((t) => t.offset)])].map((offset) => ({ ...c, offset }) as unknown as Omit<T, 'bend' | 'half'>));
/** 단면 하나: 이름과 평면(n 쪽을 잘라 내고 n 쪽에서 본다) */
export interface Slice {
  name: string;
  n: readonly number[];
  offset: number;
  /** 꺾인 단면(575차): way 쪽으로 가며 at에서 offset의 평면으로 옮긴다(at이 작은 것부터) */
  steps?: { way: readonly number[]; turns: readonly { at: number; offset: number }[] };
  /** 반단면(578차): way의 자리 at에서 side 쪽만 자른다 */
  half?: { way: readonly number[]; at: number; side: 1 | -1 };
}
/** 그림 하나: 틀 · 상자 · 치수를 놓을 쪽과 그 치수를 재는 점들(치수를 넣지 않으면 없다). pad는 부품 번호가 쓸 둘레(왼쪽 · 아래 · 오른쪽 · 위, 용지 mm — 579차) */
export interface Slot {
  frame: ViewFrame;
  box: readonly number[];
  dims?: { sides: Sides; ends: readonly P2[]; was?: readonly number[] | null; broad?: (text: string) => number };
  pad?: readonly number[];
  /** 앞 판에만 있는 선까지 두른 상자(595차): 그림의 상자 밖으로 나온 만큼 치수와 이웃 그림을 띄운다 */
  more?: readonly number[];
}
/** 자르는 선 하나(놓인 그림의 좌표). line은 두 굵은 선 사이, bends는 그사이에서 직각으로 꺾이는 점들(차례대로 — 575차) */
export interface Mark {
  view: number;
  name: string;
  line: [P2, P2];
  bends?: P2[];
  strokes: [P2, P2][];
  tips: [P2, P2, P2][];
  words: Words[];
}
/** 단면도 위의 글 한 줄 */
export type Title = Words & { view: number };
export interface Spread {
  /** 놓은 모양의 이름: 같으면 그림의 자리가 같다 */
  id: string;
  /** 그림마다 옮길 거리와, 가로 · 세로 치수선까지의 거리(종이 mm) */
  at: P2[];
  away: [number, number][];
  marks: Mark[];
  /** 단면도의 이름과 그 밑의 글. view는 몇째 그림의 것인지 */
  titles: Title[];
  /** 자르는 선을 놓을 그림이 없는 단면의 이름 */
  loose: string[];
  /** 단면도까지 놓은 전체 크기와 세 그림만의 크기 */
  span: P2;
  size: P2;
}

const dot = (a: readonly number[], b: readonly number[]): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const add = (p: P2, d: P2, t: number): P2 => [p[0] + d[0] * t, p[1] + d[1] * t];
/** 방향 (x, y)로 보았을 때 두 점들이 gap보다 떨어져 있는지 */
function parted(a: readonly P2[], b: readonly P2[], x: number, y: number, gap: number): boolean {
  let [p, q, u, v] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const o of a) {
    const t = o[0] * x + o[1] * y;
    if (t < p) p = t;
    if (t > q) q = t;
  }
  for (const o of b) {
    const t = o[0] * x + o[1] * y;
    if (t < u) u = t;
    if (t > v) v = t;
  }
  return u - q > gap || p - v > gap;
}
/** a의 변 가운데 하나에 직각으로 보면 떨어져 있는지 */
function clear(a: readonly P2[], b: readonly P2[], gap: number): boolean {
  for (let i = 0; i < a.length; i++) {
    const [p, q] = [a[i]!, a[(i + 1) % a.length]!];
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (l > 0 && parted(a, b, (p[1] - q[1]) / l, (q[0] - p[0]) / l, gap)) return true;
  }
  return false;
}
/** 볼록한 두 도형이 gap보다 떨어져 있는지. 멀리 있는 것은 상자로 먼저 */
const apart = (a: readonly P2[], b: readonly P2[], gap: number): boolean => parted(a, b, 1, 0, gap) || parted(a, b, 0, 1, gap) || clear(a, b, gap) || clear(b, a, gap);
type Box4 = [number, number, number, number];
const around = (pts: readonly P2[]): Box4 => pts.reduce<Box4>((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [Infinity, Infinity, -Infinity, -Infinity]);
const square = ([x, y]: P2, w: number, h: number): P2[] => [[x - w, y - h], [x + w, y - h], [x + w, y + h], [x - w, y + h]];
/** a에서 b까지를 두께 2w로 */
const bar = (a: P2, b: P2, w: number): P2[] => {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const m: P2 = [((a[1] - b[1]) / l) * w, ((b[0] - a[0]) / l) * w];
  return [add(a, m, 1), add(b, m, 1), add(b, m, -1), add(a, m, -1)];
};

/** 평면이 틀에서 선으로 보이면 그 선: 보는 방향(화살표) arrow, 선의 방향 t, 상자를 지나는 두 끝 */
interface Trace {
  arrow: P2;
  t: P2;
  ends: [P2, P2];
  /** 꺾이는 점들(ends[0]에서 ends[1] 쪽으로) */
  bends: P2[];
  /** 반단면: 보는 사람 쪽으로 나온 끝(ends의 몇 째) */
  exit?: 0 | 1;
}
function traceOf({ X, Y, n }: ViewFrame, box: readonly number[], c: Slice): Trace | null {
  if (Math.abs(dot(c.n, n)) > EDGE_ON) return null;
  const m = [X, Y].map((d) => dot(c.n, d)) as P2;
  const l = Math.hypot(...m);
  // 거의 축과 나란한 것의 찌꺼기를 지운다
  const [x, y] = m.map((v) => (Math.abs(v) < 1e-12 * l ? 0 : v / l)) as P2;
  const t: P2 = [y === 0 ? 0 : -y, x];
  const slack = Math.max(box[2]! - box[0]!, box[3]! - box[1]!) * 1e-6;
  const foot = (offset: number): P2 => {
    const d = offset / l;
    return [x * d, y * d];
  };
  /** 그 평면의 선이 상자를 지나는 구간 */
  const chord = (o: P2): P2 | null => {
    let [lo, hi] = [-Infinity, Infinity];
    for (const k of [0, 1] as const) {
      const [a, b] = [box[k]! - slack - o[k], box[k + 2]! + slack - o[k]];
      if (t[k] === 0) {
        if (a > 0 || b < 0) return null;
        continue;
      }
      lo = Math.max(lo, Math.min(a / t[k], b / t[k]));
      hi = Math.min(hi, Math.max(a / t[k], b / t[k]));
    }
    return [lo, hi];
  };
  const arrow: P2 = [x === 0 ? 0 : -x, y === 0 ? 0 : -y];
  if (c.steps) {
    // 꺾는 벽까지 선으로 보이는 그림에만. 평면의 차례와 자리를 선의 방향 t로 다시 적는다
    const { way, turns } = c.steps;
    if (Math.abs(dot(way, n)) > EDGE_ON) return null;
    const s = Math.sign(dot(way, X) * t[0] + dot(way, Y) * t[1]);
    const feet = [c.offset, ...turns.map((q) => q.offset)].map(foot);
    const at = turns.map((q) => q.at * s);
    if (s < 0) {
      feet.reverse();
      at.reverse();
    }
    const reach = [0, 1, 2, 3].map((i) => box[i & 1 ? 2 : 0]! * t[0] + box[i & 2 ? 3 : 1]! * t[1]);
    const [first, last] = [feet[0]!, feet[feet.length - 1]!];
    const lo = Math.min(at[0]!, chord(first)?.[0] ?? Math.min(...reach));
    const hi = Math.max(at[at.length - 1]!, chord(last)?.[1] ?? Math.max(...reach));
    return { arrow, t, ends: [add(first, t, lo), add(last, t, hi)], bends: at.flatMap((v, i) => [add(feet[i]!, t, v), add(feet[i + 1]!, t, v)]) };
  }
  const o = foot(c.offset);
  const [lo, hi] = chord(o) ?? [0, 0];
  if (!(hi - lo > slack * 4)) return null;
  if (c.half) {
    // 가운데 선의 벽까지 선으로 보이는 그림에만
    const { way, at, side } = c.half;
    if (Math.abs(dot(way, n)) > EDGE_ON) return null;
    const s = Math.sign(dot(way, X) * t[0] + dot(way, Y) * t[1]);
    const turn = add(o, t, at * s);
    // 귀에서 화살표의 반대쪽으로 상자를 나올 때까지
    const out = [0, 1].reduce((m, k) => (Math.abs(arrow[k]!) < EDGE_ON ? m : Math.min(m, Math.max((turn[k]! - box[k]!) / arrow[k]!, (turn[k]! - box[k + 2]!) / arrow[k]!))), Infinity);
    const from = add(turn, arrow, -Math.max(0, out));
    return s * side > 0 ? { arrow, t, ends: [from, add(o, t, hi)], bends: [turn], exit: 0 } : { arrow, t, ends: [add(o, t, lo), from], bends: [turn], exit: 1 };
  }
  return { arrow, t, ends: [add(o, t, lo), add(o, t, hi)], bends: [] };
}

/** 자르는 선의 한쪽 끝: 굵은 선과 화살표, 이름, 그림에서 굵은 선까지 */
interface End {
  own: number;
  solid: P2[][];
  word: P2[];
  line: P2[];
  /** 모두를 두르는 상자(gap만큼 넓힌) */
  box: Box4;
}
/**
 * 그림 하나에 놓을 자르는 선들. 보조선(posts)에는 이름이 걸치지 않게. 하나씩 차례로 놓으며 이름을 선에서 비켜 보고 끝을 바깥으로 밀어 본다. 그래도 이름이나 굵은 선이 겹치면 겹친 것들을 먼저, 이름을 화살표 쪽이나
 * 그 반대쪽으로 비켜 놓는 것부터 다시 놓아 가장 덜 겹친 것을 고른다(같은 자리를 서로 반대쪽에서 보는 두 단면은 자르는 선이 겹쳐 늘 이렇게 된다). 다시 놓기는 한쪽마다 자리를 TRIES개쯤 본 뒤로는 더 하지 않는다: 단면이 여덟을 넘고 이름이 들 틈이 없는 그림에서만 닿고, 나아지는 것은 거의 첫 번에 나온다. 일의 양은 한 번 놓기가 단면 수의 세제곱이고, 다시 놓기는 많아야 네 번이거나 자리 TRIES개의 두 배(그래도 이름에 선이 걸리면 한 번 더 그만큼)다
 */
function marksOn(view: number, box: readonly number[], list: readonly { name: string; trace: Trace }[], posts: readonly [P2, P2][], paper: number): Mark[] {
  const frame = square([(box[0]! + box[2]!) / 2, (box[1]! + box[3]!) / 2], (box[2]! - box[0]!) / 2, (box[3]! - box[1]!) / 2);
  const gap = CLEAR * paper;
  const hits = (x: readonly (readonly P2[])[], y: readonly (readonly P2[])[]): number => x.reduce((n, p) => n + y.filter((q) => !apart(p, q, gap)).length, 0);
  /** 다른 단면의 꺾인 선들: 비스듬히 꺾인 것은 그림 밖까지 나가 이름 자리를 지나기도 한다(575차) */
  const routes = list.map(({ trace: { ends, bends } }): [P2, P2][] => (bends.length ? [...bends, ends[1]].map((q, k) => [k ? bends[k - 1]! : ends[0], q]) : []));
  const lanes = list.map((_, i) => routes.flatMap((r, k) => (k === i ? [] : r)));
  let tries = 0;
  /** 자르는 선이 그림 밖으로 나가는 두 길: 저마다의 끝에서 굵은 선까지, 얼마나 멀리 갈지는 놓아 보아야 안다 */
  const far = (START + push(MOST)) * paper;
  const ways = list.map(({ trace: { ends, t, exit, arrow } }) => ([-1, 1] as const).map((way, side): [P2, P2] => [ends[side]!, exit === side ? add(ends[side]!, arrow, -far) : add(ends[side]!, t, way * far)]));
  /** 차례대로 놓는다. 겹친 것의 값과, 겹친 단면들. ahead면 아직 놓지 않은 단면의 선이 지나갈 데도 이름이 비킨다(595차) */
  const lay = (order: readonly number[], shy: ReadonlySet<number>, side0: 1 | -1, ahead = false): { cost: number; marks: Mark[]; bad: number[] } => {
    const marks = list.map(({ name, trace: { bends } }): Mark => ({ view, name, line: [[0, 0], [0, 0]], ...(bends.length ? { bends } : {}), strokes: [], tips: [], words: [] }));
    const done: End[] = [];
    const bad = new Set<number>();
    let total = 0;
    for (const [nth, i] of order.entries()) {
      const { name, trace } = list[i]!;
      const later = ahead ? order.slice(nth + 1).flatMap((k) => ways[k]!) : [];
      const { arrow } = trace;
      const half: P2 = [(NAME * name.length) / 2, NAME / 2];
      ([-1, 1] as const).forEach((way, side) => {
        // 반단면의 나온 끝은 화살표의 반대쪽으로 뻗고 이름은 자르는 선의 방향으로 비킨다
        const exit = trace.exit === side;
        const t: P2 = exit ? [0 - arrow[0], 0 - arrow[1]] : [trace.t[0] * way, trace.t[1] * way];
        const aside = exit ? trace.t : arrow;
        const beside = half[0] * Math.abs(aside[0]) + half[1] * Math.abs(aside[1]) + 1;
        const wide = ASIDE.flatMap((v) => [side0 * (beside + v), -side0 * (beside + v)]);
        const shifts = shy.has(i) ? [...wide, 1, -1, 0] : [0, 1, -1, ...wide];
        const from = trace.ends[side]!;
        let best: { cost: number; end: End; with: number[]; put: () => void } | null = null;
        for (let level = 0; level < MOST + 3 * list.length; level++) {
          // 남은 것이 화살표를 지나는 가는 선뿐이면 조금만 더 밀어 본다
          if (best && (best.cost === 0 || (best.cost < THIN && level > 3))) break;
          for (const shift of shifts) {
            tries++;
            const a = add(from, t, (START + push(level)) * paper);
            const b = add(a, t, STROKE * paper);
            const tip = add(b, arrow, ARROW * paper);
            const neck = add(b, arrow, (ARROW - HEAD) * paper);
            const mid = add(add(b, t, (1 + half[0] * Math.abs(t[0]) + half[1] * Math.abs(t[1])) * paper), aside, shift * paper);
            const solid = exit ? [bar(a, b, 0.35 * paper)] : [bar(a, b, 0.35 * paper), bar(b, tip, 0.75 * paper)];
            const [word, line] = [square(mid, half[0] * paper, half[1] * paper), [from, a]];
            const [x0, y0, x1, y1] = around([...solid.flat(), ...word, ...line]);
            const end: End = { own: i, solid, word, line, box: [x0 - gap, y0 - gap, x1 + gap, y1 + gap] };
            const mine = [...solid, word];
            const most = best?.cost ?? Infinity;
            const met: End[] = [];
            let cost = mine.filter((p) => !apart(p, frame, (START - 1) * paper)).length * HARD + (hits([word], posts) + hits([word], lanes[i]!)) * THIN + (hits(solid, posts) + hits(solid, lanes[i]!) + hits([word], later)) * SOFT;
            for (const d of done) {
              // 이미 진 자리와 멀리 있는 표시는 더 보지 않는다
              if (cost >= most) break;
              if (d.box[0] > x1 || d.box[2] < x0 || d.box[1] > y1 || d.box[3] < y0) continue;
              // 굵은 선끼리 · 이름에 무엇이든 겹치면 안 되고, 가는 선이 화살표를 지나는 것은 피할 수 있으면 피한다
              const v = hits(mine, [...d.solid, d.word]) * HARD + (hits([word], [d.line]) + hits([line], [d.word])) * THIN;
              if (v > 0) met.push(d);
              cost += v + (hits(solid, [d.line]) + hits([line], d.solid)) * SOFT;
            }
            if (cost >= most) continue;
            best = {
              cost,
              end,
              with: met.map((d) => d.own),
              put: () => {
                const m = marks[i]!;
                m.line[side] = a;
                m.strokes.push([a, b], ...(exit ? [] : [[b, neck] as [P2, P2]]));
                if (!exit) m.tips.push([tip, add(neck, t, paper), add(neck, t, -paper)]);
                m.words.push({ at: mid, h: NAME * paper, text: name, mid: true });
              },
            };
            if (!cost) break;
          }
        }
        const got = best!;
        total += got.cost;
        for (const k of got.with) bad.add(k).add(i);
        done.push(got.end);
        got.put();
      });
    }
    return { cost: total, marks, bad: [...bad] };
  };
  /** 화살표가 향한 쪽의 것부터: [방향, 그 방향으로 얼마나 앞인지] */
  const key = list.map(({ trace: { arrow, ends } }) => [Math.round(Math.atan2(arrow[1], arrow[0]) * 1e6), arrow[0] * ends[0][0] + arrow[1] * ends[0][1]] as const);
  const start = list.map((_, k) => k).sort((a, b) => key[a]![0] - key[b]![0] || key[b]![1] - key[a]![1] || a - b);
  let best = lay(start, new Set(), 1);
  if (!best.bad.length) return best.marks;
  for (const [side0, ahead] of [[1, false], [-1, false], [1, true], [-1, true]] as const) {
    // 여기까지 겹친 것이 남았을 때만 뒤에 놓을 선까지 본다: 이름을 어느 쪽으로 비킬지가 두 끝에서 다른 가까운 두 단면
    if (ahead && best.cost < THIN) break;
    const shy = new Set<number>();
    let order = start;
    tries = 0;
    for (let turn = 0, { bad } = best; bad.length && turn < 2 * list.length && (turn < 2 || tries < TRIES); turn++) {
      // 이미 비켜 놓은 것만 겹쳤으면 그 가운데 차례를 돌린다
      const fresh = bad.filter((k) => !shy.has(k));
      const first = fresh.length ? order.filter((k) => bad.includes(k)) : [...bad.slice(1), bad[0]!];
      for (const k of fresh) shy.add(k);
      order = [...first, ...order.filter((k) => !first.includes(k))];
      const got = lay(order, shy, side0, ahead);
      if (got.cost < best.cost) best = got;
      bad = got.bad;
    }
  }
  return best.marks;
}

const both = (a: Box4, b: Box4): Box4 => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
const moved = (b: readonly number[], [x, y]: P2): Box4 => [b[0]! + x, b[1]! + y, b[2]! + x, b[3]! + y];
/** 표시가 차지하는 점들 */
const markPoints = (m: Mark): P2[] => [...m.strokes.flat(), ...m.tips.flat(), ...m.words.flatMap(({ at, h, text }) => square(at, (h * text.length) / 2, h / 2))];

/**
 * 그림들을 놓는다. views의 앞 base개가 세 그림(또는 하나), 나머지가 cuts와 같은 차례의 단면도. paper는 용지 1 mm가 도면 단위로 얼마인지(0이면 글과 표시 없이 그림만), area는 그림이 쓸 용지의 크기(mm).
 * kept는 같은 그림들을 용지만 바꿔 다시 놓을 때 자르는 선을 한 번만 놓게 하는 것이다(그림과 paper가 같으면 같다)
 * 일의 양은 단면도의 수 × 놓아 보는 모양의 수
 */
export function spread(views: readonly (Slot | null)[], base: number, cuts: readonly Slice[], how: 'view' | 'third' | 'first', paper: number, area: P2, dec: number, kept = new Map<string, readonly Mark[]>()): Spread {
  // ── 자르는 선을 놓을 그림 ──
  const hosts: { name: string; trace: Trace }[][] = views.map(() => []);
  const loose: string[] = [];
  /** 자리를 아는 그림들 */
  const known = views.map((_, i) => i < base);
  const seat = (c: Slice, own: number, to: number): boolean => {
    for (let i = 0; i < to; i++) {
      const v = views[i];
      const trace = v && known[i] && i !== own ? traceOf(v.frame, v.box, c) : null;
      if (!trace) continue;
      hosts[i]!.push({ name: c.name, trace });
      return true;
    }
    return false;
  };
  const rest = cuts.filter((c, k) => !(known[base + k] = seat(c, base + k, base)));
  for (const c of rest) {
    const own = base + cuts.indexOf(c);
    if (!seat(c, own, views.length)) loose.push(c.name);
    known[own] = true;
  }
  // ── 그림마다 표시 · 치수 · 제목이 차지하는 둘레 ──
  const away: [number, number][] = views.map(() => [AWAY, AWAY]);
  const marks: Mark[] = [];
  const titles: Title[] = [];
  const outer = views.map((v, i): Box4 | null => {
    if (!v) return null;
    let b = v.box as Box4;
    if (!paper) return v.more ? both(b, v.more as Box4) : [...b];
    const { sides, ends, was, broad } = v.dims ?? {};
    const [x0, y0, x1, y1] = b;
    const long = 200 * paper;
    const posts: [P2, P2][] = sides ? [...[x0, x1].map((x): [P2, P2] => [[x, sides.h < 0 ? y0 : y1], [x, sides.h < 0 ? y0 - long : y1 + long]]), ...[y0, y1].map((y): [P2, P2] => [[sides.v < 0 ? x0 : x1, y], [sides.v < 0 ? x0 - long : x1 + long, y]])] : [];
    const key = `${i} ${paper}`;
    const own = kept.get(key) ?? marksOn(i, b, hosts[i]!, posts, paper);
    kept.set(key, own);
    marks.push(...own);
    // 중심선이 나온 만큼. 반단면의 가운데 선은 중심선을 넣지 않는 도면에도 있다
    if (sides || cuts[i - base]?.half) b = [x0 - OVER * paper, y0 - OVER * paper, x1 + OVER * paper, y1 + OVER * paper];
    for (const m of own) b = both(b, around(markPoints(m)));
    if (v.more) b = both(b, v.more as Box4);
    if (sides && ends) {
      const reach = (d: number): number => (d / paper > OVER + 1e-9 ? Math.max(AWAY, d / paper + BEYOND) : AWAY);
      away[i] = [reach(sides.h < 0 ? y0 - b[1] : b[3] - y1), reach(sides.v < 0 ? x0 - b[0] : b[2] - x1)];
      const dims: Dim[] = overall(ends, v.box, sides, paper, dec, away[i], was, broad);
      for (const d of dims) b = both(b, around(dimBox(d, paper)));
    }
    if (v.pad) b = b.map((x, k) => x + (k < 2 ? -1 : 1) * v.pad![k]! * paper) as Box4;
    const c = cuts[i - base];
    if (!c) return b;
    const lines: [string, number][] = [[`SECTION ${c.name}-${c.name}`, NAME]];
    if (loose.includes(c.name)) {
      const [way, at] = [(v: readonly number[]): string => v.map((x) => String(Number(x.toFixed(4)) + 0)).join(', '), (v: readonly number[]): string => v.map((x) => String(Number(x.toFixed(dec)) + 0)).join(', ')];
      lines.push([`PLANE NORMAL ${way(c.n)} AT ${at([c.offset, ...(c.steps?.turns ?? []).map((q) => q.offset)])}`, NOTE]);
      if (c.steps) lines.push([`OFFSET ALONG ${way(c.steps.way)} AT ${at(c.steps.turns.map((q) => q.at))}`, NOTE]);
      if (c.half) lines.push([`HALF CUT TOWARD ${way(c.half.way.map((v) => v * c.half!.side))} FROM ${at([c.half.at * c.half.side])}`, NOTE]);
    }
    let y = b[3] + 2 * paper;
    for (const [text, h] of [...lines].reverse()) {
      const at: P2 = [(x0 + x1) / 2, y + (h / 2) * paper];
      titles.push({ view: i, at, h: h * paper, text, mid: true });
      b = both(b, around(square(at, (text.length * h * paper) / 2, (h / 2) * paper)));
      y += (h + 1.5) * paper;
    }
    return b;
  });
  // ── 세 그림 ──
  const at: P2[] = views.map(() => [0, 0]);
  const inner = views.slice(0, base).flatMap((v) => (v ? [v.box] : []));
  const large = Math.max(0, ...views.flatMap((v) => (v ? [v.box[2]! - v.box[0]!, v.box[3]! - v.box[1]!] : [])));
  const [front, top, right] = views;
  const third = how === 'third';
  if (base > 1) {
    const need = (a: number, b: number, k: 0 | 1): number => {
      const [p, q, r, s] = [views[a], views[b], outer[a], outer[b]];
      return p && q ? r![k + 2]! - p.box[k + 2]! + (q.box[k]! - s![k]!) + 4 * paper : 0;
    };
    const span3 = Math.max(0, ...inner.flatMap((b) => [b[2]! - b[0]!, b[3]! - b[1]!]));
    const gap = Math.max(GAP * span3, third ? need(0, 1, 1) : need(1, 0, 1), third ? need(0, 2, 0) : need(2, 0, 0));
    if (front && top) at[1] = [0, third ? front.box[3]! + gap - top.box[1]! : front.box[1]! - gap - top.box[3]!];
    if (front && right) at[2] = [third ? front.box[2]! + gap - right.box[0]! : front.box[0]! - gap - right.box[2]!, 0];
  }
  const seats = outer.slice(0, base).map((b, i) => (b ? moved(b, at[i]!) : null));
  const whole = seats.reduce<Box4>((m, b) => (b ? both(m, b) : m), [Infinity, Infinity, -Infinity, -Infinity]);
  const boxes = views.slice(0, base).reduce<Box4>((m, v, i) => (v ? both(m, moved(v.box, at[i]!)) : m), [Infinity, Infinity, -Infinity, -Infinity]);
  // ── 단면도 묶음 ──
  const far = Math.max(APART * paper, PART * large);
  const sized = outer.slice(base).map((b): P2 => (b ? [b[2] - b[0], b[3] - b[1]] : [0, 0]));
  /** from부터 n개를 cols 단으로: 크기와, 왼쪽 위에서 본 자리마다의 왼쪽 위 */
  const grid = (from: number, n: number, cols: number): { w: number; h: number; put: P2[] } => {
    const rows = Math.ceil(n / cols);
    const [wide, tall] = [new Array<number>(cols).fill(0), new Array<number>(rows).fill(0)];
    for (let i = 0; i < n; i++) {
      const [w, h] = sized[from + i]!;
      wide[i % cols] = Math.max(wide[i % cols]!, w);
      tall[Math.floor(i / cols)] = Math.max(tall[Math.floor(i / cols)]!, h);
    }
    const sum = (l: readonly number[], k: number): number => l.slice(0, k).reduce((m, v) => m + v + far, 0);
    return { w: n ? sum(wide, cols) - far : 0, h: n ? sum(tall, rows) - far : 0, put: Array.from({ length: n }, (_, i): P2 => [sum(wide, i % cols) + (wide[i % cols]! - sized[from + i]![0]) / 2, -sum(tall, Math.floor(i / cols))]) };
  };
  const n = sized.length;
  let best: { score: number; id: string; put: P2[]; span: P2 } | null = null;
  const weigh = (id: string, put: P2[], all: Box4): void => {
    const span: P2 = [all[2] - all[0], all[3] - all[1]];
    const score = Math.max(span[0] / area[0], span[1] / area[1]);
    // 거의 같으면 앞의 것
    if (!best || score < best.score * (1 - 1e-3)) best = { score, id, put, span };
  };
  const [f, t, r] = seats;
  const corner = base > 1 && f && t && r;
  if (!inner.length) weigh('-', grid(0, n, 1).put, [0, -grid(0, n, 1).h, grid(0, n, 1).w, 0]);
  else
    for (let k = corner ? Math.min(n, 4) : 0; k >= 0; k--)
      for (let c1 = Math.max(1, k); c1 >= 1; c1--) {
        // 빈 귀에 앞의 k개
        const g = grid(0, k, c1);
        let all = whole;
        let first: P2[] = [];
        if (k) {
          const x = third ? Math.max(t![2], f![2]) + far : Math.min(t![0], f![0]) - far - g.w;
          const y = third ? Math.max(Math.max(r![3], f![3]) + far + g.h, whole[3]) : Math.min(r![1], f![1]) - far;
          first = g.put.map((p): P2 => [x + p[0], y + p[1]]);
          all = both(whole, [x, y - g.h, x + g.w, y]);
        }
        if (k === n) {
          weigh(`c${c1}`, first, all);
          continue;
        }
        for (let c2 = 1; c2 <= n - k; c2++) {
          const h = grid(k, n - k, c2);
          for (const [side, x, y] of [['r', all[2] + far, all[3]], ['b', all[0], all[1] - far]] as const)
            weigh(`c${k},${c1}${side}${c2}`, [...first, ...h.put.map((p): P2 => [x + p[0], y + p[1]])], both(all, [x, y - h.h, x + h.w, y]));
        }
      }
  const chosen = best! as { id: string; put: P2[]; span: P2 };
  chosen.put.forEach(([x, y], i) => {
    const b = outer[base + i];
    if (b) at[base + i] = [x - b[0], y - b[3]];
  });
  return { id: chosen.id, at, away, marks, titles: titles.map((w) => ({ ...w, at: [w.at[0] + at[w.view]![0], w.at[1] + at[w.view]![1]] })), loose, span: chosen.span, size: inner.length ? [boxes[2] - boxes[0], boxes[3] - boxes[1]] : chosen.span };
}

/** 자르는 선에서 같은 줄에 놓인 중심선(axes)이 지나는 데를 뺀 토막들: 두 끊긴 선의 무늬가 겹쳐 이어진 선으로 보이지 않게 */
export function chain([a, b]: [P2, P2], axes: readonly (readonly [P2, P2, ...unknown[]])[], paper: number): [P2, P2][] {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (!(l > 0)) return [];
  const t: P2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  const spans = axes
    .flatMap(([p, q]) => {
      const [u, v] = [p, q].map((x) => [(x[0] - a[0]) * t[0] + (x[1] - a[1]) * t[1], (x[1] - a[1]) * t[0] - (x[0] - a[0]) * t[1]]) as [P2, P2];
      return Math.abs(u[1]) < 0.05 * paper && Math.abs(v[1]) < 0.05 * paper ? [[Math.min(u[0], v[0]) - paper, Math.max(u[0], v[0]) + paper] as P2] : [];
    })
    .sort((x, y) => x[0] - y[0]);
  const out: [P2, P2][] = [];
  let from = 0;
  for (const [s, e] of [...spans, [l, l] as P2]) {
    if (Math.min(s, l) - from > 2 * paper) out.push([add(a, t, from), add(a, t, Math.min(s, l))]);
    from = Math.max(from, e);
  }
  return out;
}
