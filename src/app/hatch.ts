/**
 * 단면도의 빗금(574차 — 순수, DOM 없음. 투영도 워커 조각): 자른 부품마다 방향과 간격이 다른 빗금을 정하고, 잘린 자리 안의 선분을 셈한다. DXF에는 HATCH 개체(dxf.ts)로, PDF에는 선분으로 적는다.
 *
 * - 무늬는 도면에 든 단면 모두를 함께 보고 부품마다 하나로 정한다: 어느 단면도에서나 같은 부품은 같은 빗금이고, 단면의 차례를 바꿔도 달라지지 않는다. 이웃한 부품끼리는 다르게, 같은 형상을 여러 자리에
 *   놓은 것(볼트 …)은 이웃하지 않으면 같게 한다. 부품의 긴 윤곽과 나란한 방향은 윤곽과 헷갈리므로 피한다
 * - 간격은 종이에서 3 mm까지, 얇은 부품은 두께에 맞춰 0.7 mm까지 좁힌다
 * - 잘린 자리 안에 놓인 꼬리표의 글 둘레는 비운다(HATCH에는 안쪽 고리로)
 * - 닫히지 않은 윤곽이 있는 부품은 안팎을 알 수 없어 빗금을 긋지 않는다
 */
import { type P2, type Seg, segStart } from './outline';
import { chords } from './project';
import type { CutBody, CutLoop } from './sectioncut';

/** 빗금의 각(도)과 간격의 배수. 앞의 것부터 쓴다 */
export interface Pattern {
  angle: number;
  wide: number;
}
const PATTERNS: readonly Pattern[] = /* @__PURE__ */ [1, 1.6].flatMap((wide) => [45, 135, 30, 120, 60, 150].map((angle) => ({ angle, wide })));
/** 간격(종이 mm)의 끝 둘 */
const WIDEST = 3;
const FINEST = 0.7;
/** 두께의 이만큼을 간격으로 */
const SHARE = 1 / 3;
/** 윤곽과 나란한 것으로 볼 각(도)과, 그런 윤곽이 둘레의 이만큼이면 그 방향을 피한다 */
const LEAN = 8;
const MUCH = 0.25;

/** 닫힌 고리: 꼭짓점과, 거기서 다음 꼭짓점까지 원호면 그 볼록(중심각 ¼의 탄젠트 — 반시계 방향이 양수. DXF LWPOLYLINE · HATCH의 것) */
export interface Ring {
  pts: P2[];
  bulges: number[];
}
/** 부품 하나가 단면 하나에서 잘린 자리의 빗금 */
export interface Hatch {
  rings: Ring[];
  angle: number;
  /** 선 사이의 거리와, 선 하나가 지나는 점 */
  step: number;
  base: P2;
  lines: [P2, P2][];
}

/** 고리의 토막들 → 직선과 원호만의 닫힌 고리. 타원 · 스플라인은 현에서 tol보다 벗어나지 않게 나눈다 */
export function ringOf(segs: readonly Seg[], tol: number): Ring {
  const out: Ring = { pts: [], bulges: [] };
  const add = (p: P2, bulge = 0): void => {
    out.pts.push(p);
    out.bulges.push(bulge);
  };
  for (const s of segs) {
    if (s.kind === 'line') add(s.a);
    else if (s.kind === 'poly') for (const p of s.pts.slice(0, -1)) add(p);
    else {
      const [a, b] = s.kind === 'conic' ? [Math.hypot(...s.u), Math.hypot(...s.v)] : [0, 1];
      if (s.kind === 'conic' && Math.abs(a - b) <= a * 1e-9 && Math.abs(s.u[0] * s.v[0] + s.u[1] * s.v[1]) <= a * a * 1e-9) {
        // 반 바퀴를 넘는 원호는 볼록이 끝없이 커지므로 둘로
        const parts = Math.abs(s.t1 - s.t0) > Math.PI ? 2 : 1;
        const turn = (s.t1 - s.t0) / parts;
        const hand = Math.sign(s.u[0] * s.v[1] - s.u[1] * s.v[0]);
        for (let i = 0; i < parts; i++) add(segStart({ ...s, t0: s.t0 + turn * i }), hand * Math.tan(turn / 4));
      } else for (const p of chords(s, tol).slice(0, -1)) add(p);
    }
  }
  return out;
}
/** 고리의 원호까지 꺾은선으로 */
function flat({ pts, bulges }: Ring, tol: number): P2[] {
  return pts.flatMap((p, i) => {
    const w = bulges[i]!;
    if (!w) return [p];
    const q = pts[(i + 1) % pts.length]!;
    const turn = 4 * Math.atan(w);
    const [dx, dy] = [q[0] - p[0], q[1] - p[1]];
    const r = Math.hypot(dx, dy) / (2 * Math.sin(Math.abs(turn) / 2) || 1);
    // 현의 가운데에서 중심까지(현의 왼쪽이 양수)
    const h = (1 - w * w) / (4 * w);
    const c: P2 = [(p[0] + q[0]) / 2 - dy * h, (p[1] + q[1]) / 2 + dx * h];
    const n = Math.max(2, Math.ceil(Math.abs(turn) / Math.sqrt((8 * tol) / Math.max(r, 8 * tol))));
    return Array.from({ length: n }, (_, k): P2 => {
      const [cos, sin] = [Math.cos((turn * k) / n), Math.sin((turn * k) / n)];
      const [x, y] = [p[0] - c[0], p[1] - c[1]];
      return [c[0] + x * cos - y * sin, c[1] + x * sin + y * cos];
    });
  });
}

/** 고리들 안(겹친 데는 짝홀)의 빗금 선분. 일의 양은 고리의 변마다 그 변을 지나는 빗금 선의 수 */
export function hatchLines(rings: readonly (readonly P2[])[], angle: number, step: number, base: P2): [P2, P2][] {
  const [c, s] = [Math.cos((angle * Math.PI) / 180), Math.sin((angle * Math.PI) / 180)];
  /** 몇째 빗금 선 → 그 선을 따라 고리와 만나는 자리들 */
  const rows = new Map<number, number[]>();
  for (const pts of rings) {
    // 빗금 방향을 가로로 돌린 자리: [선을 따라, 몇째 선인지]. 꼭짓점마다 한 번만 셈해, 꼭짓점을 지나는 선이 이웃한 두 변 가운데 하나에만 든다
    const at = pts.map(([x, y]): P2 => [(x - base[0]) * c + (y - base[1]) * s, ((y - base[1]) * c - (x - base[0]) * s) / step]);
    at.forEach((q, i) => {
      const p = at[i ? i - 1 : at.length - 1]!;
      const [lo, hi] = p[1] < q[1] ? [p, q] : [q, p];
      for (let k = Math.ceil(lo[1]); k < hi[1]; k++) {
        const t = lo[0] + ((hi[0] - lo[0]) * (k - lo[1])) / (hi[1] - lo[1]);
        const had = rows.get(k);
        if (had) had.push(t);
        else rows.set(k, [t]);
      }
    });
  }
  const out: [P2, P2][] = [];
  const back = (t: number, k: number): P2 => [base[0] + t * c - k * step * s, base[1] + t * s + k * step * c];
  for (const [k, list] of rows) {
    list.sort((a, b) => a - b);
    for (let i = 1; i < list.length; i += 2) if (list[i]! > list[i - 1]!) out.push([back(list[i - 1]!, k), back(list[i]!, k)]);
  }
  return out;
}

/** 고리의 둘레와, 각마다 그와 나란한 직선의 길이 */
function sides(segs: readonly Seg[], lean: number[], angles: readonly number[]): number {
  let all = 0;
  for (const s of segs) {
    if (s.kind !== 'line' && s.kind !== 'poly') {
      all += s.kind === 'conic' ? Math.abs(s.t1 - s.t0) * Math.max(Math.hypot(...s.u), Math.hypot(...s.v)) : s.ctrl.reduce((n, p, i) => (i ? n + Math.hypot(p[0] - s.ctrl[i - 1]![0], p[1] - s.ctrl[i - 1]![1]) : 0), 0);
      continue;
    }
    const pts = s.kind === 'line' ? [s.a, s.b] : s.pts;
    for (let i = 1; i < pts.length; i++) {
      const [x, y] = [pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]];
      const l = Math.hypot(x, y);
      all += l;
      const a = (Math.atan2(y, x) * 180) / Math.PI;
      angles.forEach((b, k) => {
        if (Math.abs(((((a - b) % 180) + 270) % 180) - 90) <= LEAN) lean[k]! += l;
      });
    }
  }
  return all;
}

/** 부품마다의 무늬와 두께(잘린 자리의 넓이 × 2 ÷ 둘레) */
export type Patterns = Map<number, Pattern & { thick: number }>;
/**
 * 도면에 든 단면 모두에서 잘린 부품마다 무늬를 정한다. shape는 같은 형상인지 가르는 열쇠. 부품 차례로 정하므로 단면의 차례와 상관없다.
 * 일의 양은 잘린 자리의 수(단면마다)와 상자가 겹치는 이웃 짝의 수
 */
export function pickPatterns(cuts: readonly (readonly CutBody[])[], shape: (part: number) => unknown): Patterns {
  const angles = [...new Set(PATTERNS.map((p) => p.angle))];
  interface Piece {
    area: number;
    round: number;
    lean: number[];
    near: Set<number>;
  }
  const pieces = new Map<number, Piece>();
  for (const bodies of cuts) {
    const boxes = bodies.map(({ part, loops }) => {
      const p = pieces.get(part) ?? { area: 0, round: 0, lean: angles.map(() => 0), near: new Set<number>() };
      pieces.set(part, p);
      const b = [Infinity, Infinity, -Infinity, -Infinity];
      for (const l of loops) {
        p.area += l.hole ? -l.area : l.area;
        p.round += sides(l.segs, p.lean, angles);
        for (const s of l.segs)
          for (const [x, y] of s.kind === 'line' ? [s.a, s.b] : s.kind === 'poly' ? s.pts : s.kind === 'spline' ? s.ctrl : [[s.c[0] - Math.hypot(s.u[0], s.v[0]), s.c[1] - Math.hypot(s.u[1], s.v[1])], [s.c[0] + Math.hypot(s.u[0], s.v[0]), s.c[1] + Math.hypot(s.u[1], s.v[1])]] as P2[])
            [b[0], b[1], b[2], b[3]] = [Math.min(b[0]!, x), Math.min(b[1]!, y), Math.max(b[2]!, x), Math.max(b[3]!, y)];
      }
      return { part, b };
    });
    const all = boxes.reduce((m, { b }) => [Math.min(m[0]!, b[0]!), Math.min(m[1]!, b[1]!), Math.max(m[2]!, b[2]!), Math.max(m[3]!, b[3]!)], [Infinity, Infinity, -Infinity, -Infinity]);
    const far = Math.hypot(all[2]! - all[0]!, all[3]! - all[1]!) * 0.02;
    // 왼쪽 끝 차례로 훑으며, 아직 오른쪽 끝에 닿지 않은 것하고만 견준다
    boxes.sort((p, q) => p.b[0]! - q.b[0]!);
    let open: typeof boxes = [];
    for (const x of boxes) {
      open = open.filter((o) => o.b[2]! + far >= x.b[0]!);
      for (const o of open)
        if (o.part !== x.part && o.b[1]! <= x.b[3]! + far && x.b[1]! <= o.b[3]! + far) {
          pieces.get(o.part)!.near.add(x.part);
          pieces.get(x.part)!.near.add(o.part);
        }
      open.push(x);
    }
  }
  const out: Patterns = new Map();
  const used = PATTERNS.map(() => 0);
  const kin = new Map<unknown, number>();
  const got = new Map<number, number>();
  for (const part of [...pieces.keys()].sort((a, b) => a - b)) {
    const { near, area, round, lean } = pieces.get(part)!;
    const taken = PATTERNS.map(() => 0);
    for (const o of near) if (got.has(o)) taken[got.get(o)!]!++;
    const key = shape(part);
    const same = kin.get(key);
    let best = same !== undefined && !taken[same] ? same : -1;
    if (best < 0) {
      const cost = PATTERNS.map(({ angle }, k) => taken[k]! * 1e6 + (lean[angles.indexOf(angle)]! > round * MUCH ? 1e3 : 0) + used[k]! + k * 1e-3);
      best = cost.reduce((m, v, k) => (v < cost[m]! ? k : m), 0);
    }
    got.set(part, best);
    if (same === undefined) kin.set(key, best);
    used[best]!++;
    out.set(part, { ...PATTERNS[best]!, thick: round > 0 ? (2 * area) / round : 0 });
  }
  return out;
}

/** 점을 가운데 o를 두고 돌린 것 */
const spun = ([x, y]: P2, o: P2, turn: number): P2 => {
  const [c, s] = [Math.cos(turn), Math.sin(turn)];
  return [o[0] + (x - o[0]) * c - (y - o[1]) * s, o[1] + (x - o[0]) * s + (y - o[1]) * c];
};
/** 꺾은선과 그것을 두르는 상자 */
interface Flat {
  pts: readonly P2[];
  box: readonly [number, number, number, number];
}
const flatOf = (pts: readonly P2[]): Flat => {
  const b: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of pts) {
    b[0] = Math.min(b[0], x);
    b[1] = Math.min(b[1], y);
    b[2] = Math.max(b[2], x);
    b[3] = Math.max(b[3], y);
  }
  return { pts, box: b };
};
/** 상자(두 귀)가 고리들 안(짝홀)에 온전히 드는지: 가운데가 안이고 고리의 변이 상자에 닿지 않는다. 떨어져 있는 고리는 변이 닿지도 가운데를 두르지도 않으므로 상자만 견주고 넘어간다(578차 — 구멍마다 꼬리표가 있으면 그 수의 제곱으로 변을 훑었다) */
function holds(rings: readonly Flat[], [x0, y0, x1, y1]: readonly number[]): boolean {
  const [x, y] = [(x0! + x1!) / 2, (y0! + y1!) / 2];
  let inside = false;
  for (const { pts, box } of rings)
    if (box[0] <= x1! && box[2] >= x0! && box[1] <= y1! && box[3] >= y0!) for (let i = 0, p = pts[pts.length - 1]!; i < pts.length; p = pts[i++]!) {
      const q = pts[i]!;
      if (p[1] > y !== q[1] > y && x < p[0] + ((q[0] - p[0]) * (y - p[1])) / (q[1] - p[1])) inside = !inside;
      // 상자에 닿는지: 두 끝을 상자의 네 변으로 잘라 남는 데가 있는지
      let [lo, hi] = [0, 1];
      for (const [d, a, b] of [[q[0] - p[0], x0! - p[0], x1! - p[0]], [q[1] - p[1], y0! - p[1], y1! - p[1]]] as const) {
        if (d === 0) {
          if (a > 0 || b < 0) hi = -1;
          continue;
        }
        lo = Math.max(lo, Math.min(a / d, b / d));
        hi = Math.min(hi, Math.max(a / d, b / d));
      }
      if (lo <= hi) return false;
    }
  return inside;
}

/**
 * 잘린 자리 하나의 빗금(단면 좌표). base는 빗금 선 하나가 지나는 점, paper는 용지 1 mm가 도면 단위로 얼마인지, words는 비울 글 상자들(두 귀 — 단면 좌표. 다섯째 값이 있으면 가운데를 두고 그 각만큼 돌린 것, 576차). 닫히지 않은 윤곽이 있으면 null.
 * 일의 양은 고리의 변 × (그 변을 지나는 선 + 거기 닿는 글)에 고리의 수 × 이 단면도 안의 글(상자 견줌)을 더한 것이다
 */
export function hatchOf(loops: readonly CutLoop[], { angle, wide, thick }: Pattern & { thick: number }, base: P2, paper: number, words: readonly (readonly number[])[]): Hatch | null {
  if (loops.some((l) => l.open)) return null;
  const tol = paper * 1e-3;
  const rings = loops.map((l) => ringOf(l.segs, tol));
  const flats = rings.map((r) => flatOf(flat(r, tol)));
  for (const box of words) {
    // 글에서 조금 떨어지게. 이미 비운 글에 닿으면 글 상자만
    const more = Math.min(0.5 * paper, (box[3]! - box[1]!) / 4);
    const turn = box[4] ?? 0;
    const about: P2 = [(box[0]! + box[2]!) / 2, (box[1]! + box[3]!) / 2];
    const own = turn ? flats.map(({ pts }) => flatOf(pts.map((p) => spun(p, about, -turn)))) : flats;
    const [x0, y0, x1, y1] = [[box[0]! - more, box[1]! - more, box[2]! + more, box[3]! + more], box].find((b) => holds(own, b)) ?? [];
    if (x0 === undefined) continue;
    const pts = [[x0, y0!], [x1!, y0!], [x1!, y1!], [x0, y1!]].map((p) => (turn ? spun(p as P2, about, turn) : (p as P2)));
    rings.push({ pts, bulges: [0, 0, 0, 0] });
    flats.push(flatOf(pts));
  }
  const step = Number((Math.max(FINEST, Math.min(WIDEST, (thick / paper) * SHARE)) * wide).toFixed(2)) * paper;
  return { rings, angle, step, base, lines: hatchLines(flats.map((l) => l.pts), angle, step, base) };
}
/** 옮기기 */
export function moveHatch(h: Hatch, dx: number, dy: number): Hatch {
  const go = (p: P2): P2 => [p[0] + dx, p[1] + dy];
  return { ...h, base: go(h.base), rings: h.rings.map((r) => ({ ...r, pts: r.pts.map(go) })), lines: h.lines.map(([a, b]) => [go(a), go(b)]) };
}
