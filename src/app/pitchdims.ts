/**
 * 피치원의 지름 치수(576차 — 순수, DOM 없음. 투영도 워커 조각): 정면으로 보이는 피치원마다 원의 중심을 지나는 치수선 하나와 「Ø60」을, 이미 놓은 것과 겹치지 않는 자리에 놓는다.
 *
 * - 화살촉의 두 끝은 피치원 위의 마주 보는 두 점이다. 구멍과 구멍 사이에 놓고(그럴 방향이 없으면 큰 구멍 안의 피치원에), 그은 데에만 놓는다
 * - 글은 치수선을 따라 그 위에: 원 안쪽 화살촉 곁부터, 없으면 그 방향으로 원 밖까지 치수선을 늘여 놓는다. 글은 아무것에도 닿지 않고, 치수선은 그림 선 · 중심선을 가로지를 수는 있지만(원의 중심을 지나므로)
 *   12도 안으로 나란히 겹치지 않으며, 글 · 지시선 · 전체 치수 · 자르는 선의 굵은 토막과 화살표는 가로지르지도 않는다. 다른 구멍은 지나지 않는 방향이 하나도 없을 때만 지난다
 * - 그렇게 둘 방향이 어느 그림에도 없으면(꼬리표가 원 안을 채웠거나, 작은 원에 구멍이 홀수로 촘촘해 맞은편이 늘 구멍이거나, 단면도에서 반보다 적게 그은 원) 원 밖에서 원의 중심을 향한 화살촉 하나로 가리킨다
 * - 같은 원이 여러 그림에 보이면(위에서 본 그림과 단면도) 자리가 있는 첫 그림에 하나만. 놓을 자리가 없으면 긋지 않고 그 수를 센다
 *
 * 일의 양: 원마다 (그림의 직선 + 둥근 것의 수)를 한 번 훑고, 방향 144 × 글자리 몇십 개를 값이 싼 것부터 보다가 처음 비는 자리에서 그친다. 바탕(칸)은 도면마다 한 번 만든다
 */
import { type Dim, dimText, STYLE, wide } from './dims';
import { alongside, ART, crosses, enters, Field, LEADER, trail, WRITING } from './holesheet';
import type { P2, Seg } from './outline';

/** 정면으로 보이는 피치원 하나가 놓인 그림과, 중심 · 반지름 · 선이 있는 각의 구간들(centers.ts — 도면 좌표) */
export interface Wheel {
  view: number;
  c: P2;
  r: number;
  on: readonly P2[];
}
/** 이미 놓은 것들(도면 좌표) */
export interface Board {
  /** 치수선이 가로질러도 되는 선: 그림 · 중심선 · 자르는 선의 가는 토막. 피치원은 뺀다 */
  art: readonly Seg[];
  /** 가로지르지도 않을 선: 전체 치수 · 지시선 · 자르는 선의 굵은 토막과 화살촉 */
  bars: readonly (readonly [P2, P2])[];
  /** 글과 구멍 표의 상자 */
  words: readonly (readonly number[])[];
  /** 그림마다의 상자와, 거기 정면으로 보이는 구멍 · 축 */
  views: readonly { box: readonly number[]; discs: readonly { p: P2; r: number }[] }[];
  /** 벗어나지 않을 상자와, 지금 놓인 것들의 상자(되도록 여기를 벗어나지 않는다) */
  room: readonly number[];
  edge: readonly number[];
  /** 용지 1 mm가 도면 단위로 얼마인지, 치수 글의 소수 자릿수 */
  paper: number;
  dec: number;
}

const TURN = 2 * Math.PI;
const { text: TALL, arrow: ARROW, gap: GAP } = STYLE;
/** 글 둘레에 비울 틈(빗금이 꼬리표 둘레에 비우는 0.5 mm보다 넓게), 화살촉 끝이 다른 구멍에서 떨어질 거리와 이보다 가까우면 구멍 안으로 볼 거리(용지 mm) */
const CLEAR = 0.65;
const APART = 0.7;
const TOUCH = 0.05;
/** 나란한 선과 이만큼(용지 mm) 안에 붙어 이보다 길게 가면 겹친 것이다 */
const BESIDE = 0.4;
const LONG = 0.5;
/** 보는 방향의 수(한 바퀴), 원에서 글까지 더 갈 거리들(용지 mm)과 그 가운데 먼저 볼 것의 수 */
const WAYS = 144;
const STEPS = [0, 1.5, 3, 4.5, 6, 8, 10, 13, 16, 20, 25, 30, 36, 43, 51, 60];
const SOON = 5;
/** 피치원의 선만 지나는 칸 */
const RIM = 8;
/** 자리의 값(글자 높이의 배수인 거리에 더한다): 글을 원 밖에, 가운데 구멍 안에 두면, 전체 크기를 넓히면. 아래 둘은 그렇지 않은 자리가 하나도 없을 때만 쓰이게 크다: 화살촉이 선에 걸치면, 다른 구멍 하나를 지나거나 글이 그 안에 들면 */
const [OUT, BORE, WIDER, OVER, THROUGH] = [1, 3, 4, 1e3, 1e4];

/** 방향(원의 중심에서 글 쪽으로)마다의 값: 비스듬한 쪽 먼저, 오른쪽 위부터. 세워 읽는 글은 나중에 */
const WAY = Array.from({ length: WAYS }, (_, k) => {
  const deg = (k * 360) / WAYS;
  const lean = ((deg + 90) % 180) - 90;
  const read = lean === -90 ? 90 : lean;
  return (Math.abs(Math.abs(read) - 45) / 45) * 0.5 + (read < 0 ? 0.5 : 0) + (read > 75 || read < -60 ? 1 : 0) + (deg > 90 && deg <= 270 ? 0.3 : 0);
});
type Straight = { a: P2; b: P2 };
/** 치수선을 그을 수 있는 방향 하나 */
interface Line {
  u: P2;
  /** 화살촉이 원 밖에서 안쪽을 향한다 */
  out: boolean;
  /** 화살촉이 그림 선 · 중심선에 걸치거나 구멍에 바싹 붙는다 */
  over: boolean;
  /** 지나는 다른 구멍의 수 */
  through: number;
  /** 그 방향의 줄과 나란히 붙을 수 있는 직선들, 줄 곁의 다른 구멍들(줄을 따라 · 옆으로 · 반지름) */
  by: Straight[];
  pins: [along: number, aside: number, r: number][];
}
/** 글을 놓아 볼 자리: 방향, 원의 중심에서 글 가운데까지, 원 밖인지 */
interface Spot {
  cost: number;
  line: Line;
  t: number;
  far: boolean;
}

/** 원마다(같은 원이 보이는 그림들을 차례대로) 치수 하나씩 */
export function acrossDims(rounds: readonly (readonly Wheel[])[], { art, bars, words, views, room, edge, paper, dec }: Board): { dims: Dim[]; lost: number } {
  const [ox, oy] = [room[0]!, room[1]!];
  const go = (p: readonly number[]): P2 => [(p[0]! - ox) / paper, (p[1]! - oy) / paper];
  const back = (p: P2): P2 => [p[0] * paper + ox, p[1] * paper + oy];
  const shrink = (b: readonly number[]): number[] => [...go(b), ...go(b.slice(2))];
  const [, , W, H] = shrink(room) as [number, number, number, number];
  const [x0, y0, x1, y1] = shrink(edge) as [number, number, number, number];
  const boxes = views.map((v) => shrink(v.box));
  const discs = views.map((v) => v.discs.map(({ p, r }) => ({ p: go(p), r: r / paper })));
  const wheels = rounds.map((l) => l.map((w) => ({ ...w, c: go(w.c), r: w.r / paper })));
  // ── 바탕 ──
  const field = new Field(TALL / 5);
  const straight: Straight[] = [];
  const rule = (a: P2, b: P2, bit: number): void => {
    field.line(a, b, bit);
    straight.push({ a, b });
  };
  const all = wheels.flat();
  /** 피치원과 꼭 같은 자리에 그려진 원 */
  const same = (s: Seg): boolean => {
    if (s.kind !== 'conic') return false;
    const r = Math.hypot(...s.u) / paper;
    const c = go(s.c);
    return all.some((w) => Math.abs(w.r - r) < 0.01 && Math.hypot(w.c[0] - c[0], w.c[1] - c[1]) < 0.01);
  };
  for (const s of art) {
    const bit = same(s) ? RIM : ART;
    const pts = trail(s, field.cell * 2 * paper).map(go);
    for (let i = 1; i < pts.length; i++) (s.kind === 'line' || s.kind === 'poly' ? rule : field.line.bind(field))(pts[i - 1]!, pts[i]!, bit);
  }
  const posts = bars.map((l): Straight => ({ a: go(l[0]), b: go(l[1]) }));
  for (const { a, b } of posts) rule(a, b, LEADER);
  for (const b of words) field.fill(shrink(b), WRITING);
  for (const { c, r, on } of all)
    for (const [t0, t1] of on) {
      const n = Math.max(8, Math.ceil(((t1 - t0) * r) / field.cell));
      const at = (k: number): P2 => [c[0] + r * Math.cos(t0 + ((t1 - t0) * k) / n), c[1] + r * Math.sin(t0 + ((t1 - t0) * k) / n)];
      for (let k = 0; k < n; k++) field.line(at(k), at(k + 1), RIM);
    }

  /** 이미 놓은 지름 치수의 선 */
  const laid: { view: number; c: P2; a: P2; b: P2 }[] = [];
  const dims: Dim[] = [];
  const hard = WRITING | LEADER;
  /** 원 하나의 치수. lone이면 글 쪽의 화살촉 하나로 밖에서 가리키기만 한다 */
  const place = (w: (typeof all)[number], lone: boolean): Dim | null => {
    const { c, r, view, on } = w;
    const text = `Ø${dimText(2 * r * paper, dec)}`;
    const long = wide(text);
    const last = r + 2 * ARROW + GAP + long + STEPS[STEPS.length - 1]!;
    const about = ({ a, b }: Straight): boolean => Math.min(a[0], b[0]) < c[0] + last && Math.max(a[0], b[0]) > c[0] - last && Math.min(a[1], b[1]) < c[1] + last && Math.max(a[1], b[1]) > c[1] - last;
    const [near, fence] = [straight.filter(about), posts.filter(about)];
    const round = discs[view]!.flatMap(({ p, r: q }) => {
      const d = Math.hypot(p[0] - c[0], p[1] - c[1]);
      return d - q > last ? [] : [{ p, r: q, holds: d <= q + 1e-6 }];
    });
    /** 이 원 위에 걸친 다른 구멍들 */
    const mine = round.filter((q) => !q.holds && Math.abs(Math.hypot(q.p[0] - c[0], q.p[1] - c[1]) - r) < q.r + APART);
    const ray = (u: P2, t: number, v = 0): P2 => [c[0] + u[0] * t - u[1] * v, c[1] + u[1] * t + u[0] * v];
    /** 줄에서 옆으로 떨어진 거리(왼쪽이 양수) */
    const aside = (u: P2, p: P2): number => (p[1] - c[1]) * u[0] - (p[0] - c[0]) * u[1];
    /** 방향 u로 s에서 e까지가 다른 직선과 나란히 겹치는지, 다른 구멍을 몇이나 지나는지 */
    const beside = (u: P2, by: readonly Straight[], s: number, e: number): boolean => by.some(({ a, b }) => alongside(ray(u, s), ray(u, e), a, b, BESIDE) > LONG);
    const pierced = (pins: Line['pins'], s: number, e: number): number => pins.reduce((n, [x, y, q]) => n + Number(Math.hypot(x - Math.max(s, Math.min(e, x)), y) < q), 0);
    // 가는 선은 칸만으로는 비스듬히 엇갈릴 때 놓칠 수 있어 선끼리도 본다
    const clear = (a: P2, b: P2): boolean => !field.hits(a, b, hard) && !fence.some((o) => crosses(a, b, o.a, o.b)) && !laid.some((o) => o.view === view && Math.hypot(o.c[0] - c[0], o.c[1] - c[1]) > 0.01 && crosses(a, b, o.a, o.b));
    /** 화살촉 하나가 놓일 데가 비었는지(제 원은 닿아도 된다): 원에서 way 쪽으로 */
    const headed = (u: P2, way: 1 | -1, mask: number): boolean => [-ARROW / 6, 0, ARROW / 6].every((v) => !field.hits(ray(u, r + way * 0.4), ray(u, r + way * ARROW, v), mask));
    const lineOf = (turn: number): Line | null => {
      const slack = ARROW / 6 / r;
      const u: P2 = [Math.cos(turn), Math.sin(turn)];
      const ends = lone ? [u] : [u, [-u[0], -u[1]] as P2];
      // 화살촉의 끝이 모두 그은 원 위다
      if (!(lone ? [turn] : [turn, turn + Math.PI]).every((t) => on.some(([s, e]) => e - s >= TURN - 1e-6 || [-TURN, 0, TURN].some((o) => t + o > s + slack && t + o < e - slack)))) return null;
      const beyond = ends.reduce((m, v) => mine.reduce((n, { p, r: q }) => Math.min(n, Math.hypot(ray(v, r)[0] - p[0], ray(v, r)[1] - p[1]) - q), m), Infinity);
      // 홀수로 놓인 큰 구멍은 구멍 사이의 맞은편이 늘 구멍이다: 그 안의 피치원에 닿게 놓되 테두리 · 중심선에는 걸치지 않는다
      const held = beyond < TOUCH;
      // 안쪽에서 밖으로 먼저, 그 다음 밖에서 안으로. 어느 쪽도 비지 않으면 그림 선에 걸치더라도 안쪽에서
      const fits = !lone && 2 * r >= 2 * ARROW + 2 * GAP;
      const free = (way: 1 | -1, mask: number): boolean => (way > 0 || fits) && ends.every((v) => headed(v, way, mask));
      const over = beyond < APART || (!free(-1, ART | hard) && !free(1, ART | hard));
      const way = ([-1, 1] as const).find((v) => free(v, over && !held ? hard : ART | hard));
      if (!way) return null;
      const reach = way < 0 ? r : r + 2 * ARROW;
      const from = lone ? r : -reach;
      if (!clear(ray(u, from), ray(u, reach))) return null;
      const by = near.filter(({ a, b }) => {
        const [p, q] = [aside(u, a), aside(u, b)];
        return Math.min(p, q) < BESIDE && Math.max(p, q) > -BESIDE;
      });
      if (beside(u, by, from, reach)) return null;
      const pins = round.flatMap(({ p, r: q, holds }): Line['pins'] => (holds || Math.abs(aside(u, p)) > q + TALL ? [] : [[(p[0] - c[0]) * u[0] + (p[1] - c[1]) * u[1], aside(u, p), q]]));
      return { u, out: way > 0, over, through: pierced(pins, from, reach), by, pins };
    };
    /** 글을 놓을 수 있으면 그 치수 */
    const seat = ({ line: { u, out, by }, t: at, far }: Spot): Dim | null => {
      const flip = u[0] < -1e-9 || (u[0] < 1e-9 && u[1] < 0) ? -1 : 1;
      const read: P2 = [u[0] * flip, u[1] * flip];
      const mid = ray(u, at, (GAP + TALL / 2) * flip);
      const corner = (x: number, y: number): P2 => [mid[0] + read[0] * x - read[1] * y, mid[1] + read[1] * x + read[0] * y];
      const [w, h] = [long / 2 + CLEAR, TALL / 2 + CLEAR];
      const box = [corner(-w, -h), corner(w, -h), corner(w, h), corner(-w, h)] as const;
      if (box.some(([x, y]) => x < 0 || y < 0 || x > W || y > H)) return null;
      for (let y = -h; ; y = Math.min(h, y + 0.4)) {
        if (field.hits(corner(-w, y), corner(w, y), ART | RIM | hard)) return null;
        if (y >= h) break;
      }
      const end = at + long / 2;
      const [s, e] = [ray(u, r), ray(u, end)];
      if (boxes.some((b, i) => i !== view && (box.some((p, j) => enters(p, box[(j + 1) % 4]!, b)) || (far && enters(s, e, b))))) return null;
      if (far && (!clear(s, e) || beside(u, by, r, end))) return null;
      // 글 쪽 끝이 b
      const head = r + (out ? ARROW : -ARROW);
      const tip = (way: 1 | -1): Dim['tips'][number] => [back(ray(u, way * r)), back(ray(u, way * head, ARROW / 6)), back(ray(u, way * head, -ARROW / 6))];
      const tail: [P2, P2] = [ray(u, r + ARROW), ray(u, Math.max(r + 2 * ARROW, far ? end : 0))];
      const segs: [P2, P2][] = lone ? [tail] : out ? [[ray(u, -r), s], [ray(u, -r - ARROW), ray(u, -r - 2 * ARROW)], tail] : [[ray(u, ARROW - r), far ? e : ray(u, r - ARROW)]];
      for (const [a, b] of segs) {
        rule(a, b, ART);
        laid.push({ view, c, a, b });
      }
      const ways = lone ? ([1] as const) : ([-1, 1] as const);
      for (const way of ways) field.line(ray(u, way * r), ray(u, way * head), LEADER);
      for (let y = -TALL / 2; y <= TALL / 2; y += 0.25) field.line(corner(-long / 2, y), corner(long / 2, y), WRITING);
      const a = back(ray(u, -r));
      return { a, b: back(s), at: a, upright: false, mid: back(mid), value: 2 * r * paper, text, lines: segs.map((l) => l.map(back) as [P2, P2]), tips: ways.map(tip), turn: Math.atan2(read[1], read[0]) };
    };
    // 가운데를 두른 둥근 것 가운데 이 원보다 작은 것(가운데 구멍 · 보스) 안에 글이 들면 그것의 지름으로 읽힐 수 있다
    const bore = round.reduce((m, q) => (q.holds && q.r < r && Math.hypot(q.p[0] - c[0], q.p[1] - c[1]) < 0.1 * q.r ? Math.max(m, q.r) : m), 0);
    /** 방향 하나에서 원에 가까운 자리부터 most개씩 안팎으로. 화살촉이 밖에 있으면 원 밖의 글은 그 뒤에 */
    const spots = (line: Line, most: number): Spot[] => {
      const { u, out, over, through, pins } = line;
      const way = WAY[((Math.round((Math.atan2(u[1], u[0]) * WAYS) / TURN) % WAYS) + WAYS) % WAYS]!;
      return STEPS.slice(0, most).flatMap((more): Spot[] => {
        const base = way + more / TALL + (over ? OVER : 0);
        /** 글이 드는 다른 구멍 */
        const inside = (t: number): number => pins.filter(([x, y, q]) => Math.hypot(x - t, y) < q).length;
        const [t, q] = [r - (out ? 0 : ARROW) - GAP - long / 2 - more, r + (out ? 2 : 1) * ARROW + GAP + long / 2 + more];
        const [x, y] = ray(u, q + long / 2);
        return [
          ...(!lone && t - long / 2 >= GAP ? [{ line, t, far: false, cost: base + (t < bore ? BORE : 0) + THROUGH * (through + inside(t)) }] : []),
          { line, t: q, far: true, cost: base + OUT + (x < x0 || y < y0 || x > x1 || y > y1 ? WIDER : 0) + THROUGH * (through + pierced(pins, r, q + long / 2)) },
        ];
      });
    };
    const even = Array.from({ length: WAYS }, (_, k) => (k * TURN) / WAYS);
    const first = even.flatMap((turn) => lineOf(turn) ?? []);
    const pick = (list: Spot[]): Dim | null => {
      list.sort((p, q) => p.cost - q.cost);
      for (const x of list) {
        const got = seat(x);
        if (got) return got;
      }
      return null;
    };
    // 가까운 자리만 먼저
    const soon = pick(first.flatMap((l) => spots(l, SOON)).filter((x) => x.cost < OVER));
    if (soon) return soon;
    // 구멍이 많으면 고른 방향이 구멍 사이를 비껴가지 못한다: 구멍들 사이의 가운데와 그 반의 반도 본다
    const turns = mine.map((q) => Math.atan2(q.p[1] - c[1], q.p[0] - c[0])).sort((p, q) => p - q);
    const more = turns.flatMap((t, i) => [0.25, 0.5, 0.75].map((v) => t + ((turns[i + 1] ?? turns[0]! + TURN) - t) * v));
    const rest = more.filter((_, i) => i % Math.ceil(more.length / WAYS) === 0).flatMap((turn) => lineOf(turn) ?? []);
    return pick([...first, ...rest].flatMap((l) => spots(l, STEPS.length)));
  };
  let lost = 0;
  for (const seats of wheels) {
    let got: Dim | null = null;
    for (const lone of [false, true]) for (const w of seats) got ??= place(w, lone);
    if (got) dims.push(got);
    else lost++;
  }
  return { dims, lost };
}
