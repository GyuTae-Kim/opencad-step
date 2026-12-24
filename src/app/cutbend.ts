/**
 * 꺾인 단면(575차 — 순수, DOM 없음. 투영도 워커 조각): 나란한 평면 여럿을 직각으로 이은 단면 하나의 단면도. 평면마다 온전한 단면도를 셈한 것(sectioncut.ts · project.ts)을 제 구간만 남기고 한 평면에 놓인 것처럼 잇는다.
 *
 * - 구간은 단면 틀의 k축(가로 X 또는 세로 Y)을 따라 나눈다. 어느 평면이든 보는 방향이 같으므로 틀 하나를 나눠 쓴다
 * - 잘린 자리: 꺾은 자리의 양쪽이 모두 같은 부품이면 선 없이 하나로 잇고(빗금도 하나다), 한쪽만 그 부품이면 거기서 윤곽을 닫는다. 꺾는 벽(자르는 방향과 나란한 면)은 그리지 않는다
 * - 꺾은 자리가 윤곽 위에 꼭 놓이면(구멍의 벽 · 부품의 끝) 선 위의 토막은 어느 쪽의 것도 아니다: 바로 왼쪽과 바로 오른쪽만 견준다
 * - 뒤에 보이는 선은 평면마다 제 구간의 것만. 꺾은 자리에 꼭 놓인 선은 두 쪽에서 모두 보일 때만 긋는다(한쪽에만 있으면 다른 쪽에서는 잘려 나간 것의 모서리일 수 있다)
 */
import type { Arc, Centers } from './centers';
import { boxOf, type CutBody, type CutLoop, type CutPart, tidy } from './sectioncut';
import { clipSpline, type Conic, curveOf, green, halves, onConic, type P2, type Seg, segEnd, segStart } from './outline';
import type { Drawn } from './project';

/** 꺾는 자리 하나: k축의 자리 at부터는 offset의 평면이다 */
export interface Turn {
  at: number;
  offset: number;
}
/** 꺾는 자리들(at이 작은 것부터). 첫 평면은 단면의 offset이다. k는 단면 틀(sectioncut.ts sectionFrame)의 어느 축을 따라가는지 */
export interface Bend {
  k: 0 | 1;
  turns: readonly Turn[];
}
/** 평면 하나가 맡은 구간 */
export interface Band {
  k: 0 | 1;
  lo: number;
  hi: number;
}

/** 꺾는 자리와 이만큼(mm) 안이면 그 자리로 본다: 다른 단위로 보고 쳐 넣은 수의 반올림 */
const NEAR = 1e-3;
export const nearOf = (size: number, mm: number): number => Math.min(NEAR * mm, size * 1e-5);

/** 보이는 부품들이 v 쪽으로 차지한 범위 */
export function reachAlong(parts: readonly CutPart[], v: readonly number[]): P2 {
  let [lo, hi] = [Infinity, -Infinity];
  for (const { mesh } of parts) {
    const m = mesh.matrix ?? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    const w = [0, 4, 8].map((c) => m[c]! * v[0]! + m[c + 1]! * v[1]! + m[c + 2]! * v[2]!);
    const o = mesh.origin ?? [0, 0, 0];
    const from = m[12]! * v[0]! + m[13]! * v[1]! + m[14]! * v[2]! + w[0]! * o[0]! + w[1]! * o[1]! + w[2]! * o[2]!;
    const P = mesh.positions;
    for (let i = 0; i < P.length; i += 3) {
      const t = from + w[0]! * P[i]! + w[1]! * P[i + 1]! + w[2]! * P[i + 2]!;
      if (t < lo) lo = t;
      if (t > hi) hi = t;
    }
  }
  return [lo, hi];
}
/** 범위 밖에서 꺾는 것과, 꺾어도 같은 평면인 것을 뺀다. 남은 첫 평면의 자리와 꺾는 자리들 */
export function trimmed(offset: number, turns: readonly Turn[], [lo, hi]: P2, near: number): { offset: number; turns: Turn[] } {
  let first = offset;
  const left: Turn[] = [];
  for (const t of turns) {
    if (t.at <= lo + near) first = t.offset;
    else if (t.at < hi - near && t.offset !== (left[left.length - 1]?.offset ?? first)) left.push(t);
  }
  return { offset: first, turns: left };
}
/** 꺾는 자리들 사이의 구간 */
export const bandsOf = ({ k, turns }: Bend): Band[] => [...turns, null].map((t, i) => ({ k, lo: turns[i - 1]?.at ?? -Infinity, hi: t?.at ?? Infinity }));

/** 토막 위를 걷는 길. marks는 k축의 자리가 그 사이에서 한쪽으로만 가는 매개변수들 */
interface Walk {
  marks: number[];
  at: (t: number) => P2;
  part: (a: number, b: number) => Seg;
}
const mix = (p: P2, q: P2, t: number): P2 => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
/** [a, b]에서 f의 부호가 바뀌는 자리 */
function root(f: (t: number) => number, a: number, b: number): number {
  const up = f(b) > 0;
  let [lo, hi] = [a, b];
  for (let i = 0; i < 60; i++) {
    const m = (lo + hi) / 2;
    if (f(m) > 0 === up) hi = m;
    else lo = m;
  }
  return (lo + hi) / 2;
}
function walk(s: Seg, k: 0 | 1): Walk {
  if (s.kind === 'line') return { marks: [0, 1], at: (t) => (t <= 0 ? s.a : t >= 1 ? s.b : mix(s.a, s.b, t)), part: (a, b) => ({ kind: 'line', a: a <= 0 ? s.a : mix(s.a, s.b, a), b: b >= 1 ? s.b : mix(s.a, s.b, b) }) };
  if (s.kind === 'poly') {
    const at = (t: number): P2 => {
      const i = Math.min(s.pts.length - 2, Math.max(0, Math.floor(t)));
      return t === i ? s.pts[i]! : t === i + 1 ? s.pts[i + 1]! : mix(s.pts[i]!, s.pts[i + 1]!, t - i);
    };
    return { marks: s.pts.map((_, i) => i), at, part: (a, b) => ({ ...s, pts: [at(a), ...s.pts.filter((_, i) => i > a && i < b), at(b)] }) };
  }
  if (s.kind === 'conic') {
    const way = Math.sign(s.t1 - s.t0) || 1;
    const top = Math.atan2(s.v[k], s.u[k]);
    const marks = [s.t0];
    for (let n = way > 0 ? Math.floor((s.t0 - top) / Math.PI) + 1 : Math.ceil((s.t0 - top) / Math.PI) - 1; (s.t1 - (top + n * Math.PI)) * way > 0; n += way) marks.push(top + n * Math.PI);
    return { marks: [...marks, s.t1], at: (t) => onConic(s, t), part: (a, b): Conic => ({ ...s, t0: a, t1: b }) };
  }
  const c = curveOf(s);
  const slope = (t: number): number => c.evalDerivs(t, 1)[1]![k];
  const parts = 8 * s.degree;
  const marks = [s.knots[0]!];
  for (let i = 1; i < s.knots.length; i++) {
    const [a, w] = [s.knots[i - 1]!, (s.knots[i]! - s.knots[i - 1]!) / parts];
    if (!(w > 0)) continue;
    for (let n = 0; n < parts; n++) {
      const [p, q] = [a + n * w, n === parts - 1 ? s.knots[i]! : a + (n + 1) * w];
      if (slope(p) * slope(q) < 0) marks.push(root(slope, p, q));
      marks.push(q);
    }
  }
  return { marks, at: (t) => c.evalDerivs(t, 0)[0]!.slice(0, 2) as P2, part: (a, b) => clipSpline(s.degree, s.knots, s.ctrl.map(([x, y, w]) => [x * w, y * w, w]), a, b) };
}

/** 나눈 토막: 어느 쪽인지(0은 선 위에 놓인 것)와, 본디 토막의 첫 끝 · 뒤 끝을 가졌는지 */
interface Bit {
  side: -1 | 0 | 1;
  seg: Seg;
  head: boolean;
  tail: boolean;
}
/** 토막을 k축의 자리 at에서 나눈다(차례대로). near보다 덜 넘은 것은 넘지 않은 것으로 친다 — 선에 닿기만 한 원이 반올림만큼 넘어 둘로 갈리지 않게 */
function split(s: Seg, k: 0 | 1, at: number, near: number): Bit[] {
  const two = s.kind === 'spline' ? halves(s) : null;
  if (two) {
    // 앞뒤로 나눈 것이 나뉘지 않았으면 본디 토막 그대로
    const got = two.map((x) => split(x, k, at, near));
    if (got.every((x) => x.length === 1 && x[0]!.side === got[0]![0]!.side)) return [{ side: got[0]![0]!.side, seg: s, head: true, tail: true }];
    return got.flatMap((x, i) => x.map((b) => ({ ...b, head: b.head && !i, tail: b.tail && !!i })));
  }
  const w = walk(s, k);
  const off = (t: number): number => w.at(t)[k] - at;
  const spots: [t: number, d: number][] = [];
  for (const t of w.marks) {
    const d = off(t);
    const had = spots[spots.length - 1];
    if (had && had[1] * d < 0) spots.push([s.kind === 'line' || s.kind === 'poly' ? had[0] + ((t - had[0]) * had[1]) / (had[1] - d) : root(off, had[0], t), 0]);
    spots.push([t, d]);
  }
  interface Run {
    side: -1 | 0 | 1;
    a: number;
    b: number;
    /** 꺾은선이 선을 따라 간 데 */
    on?: boolean;
  }
  const runs: Run[] = [];
  for (let i = 1; i < spots.length; i++) {
    const [[a, p], [b, q]] = [spots[i - 1]!, spots[i]!];
    const far = Math.abs(p) > Math.abs(q) ? p : q;
    const side = Math.abs(far) <= near ? 0 : far > 0 ? 1 : -1;
    const on = !side && s.kind === 'poly' && Math.hypot(w.at(a)[0] - w.at(b)[0], w.at(a)[1] - w.at(b)[1]) > near * 4;
    const last = runs[runs.length - 1];
    if (last && last.side === side && !last.on === !on) last.b = b;
    else runs.push({ side, a, b, ...(on ? { on } : {}) });
  }
  if (runs.every((r) => !r.side)) return [{ side: 0, seg: s, head: true, tail: true }];
  // 닿기만 한 데는 앞의(없으면 뒤의) 것에 붙인다
  const out: Run[] = [];
  runs.forEach((r, i) => {
    const side = r.side || r.on ? r.side : (out[out.length - 1]?.side || runs.slice(i).find((x) => x.side)?.side || 0);
    const last = out[out.length - 1];
    if (last && last.side === side) last.b = r.b;
    else out.push({ ...r, side });
  });
  return out.length === 1 ? [{ side: out[0]!.side, seg: s, head: true, tail: true }] : out.map((r, i) => ({ side: r.side, seg: w.part(r.a, r.b), head: !i, tail: i === out.length - 1 }));
}
/** 구간 안의 토막들. 선 위에 놓인 것은 rim에(어느 끝인지와 함께) */
function within(s: Seg, { k, lo, hi }: Band, near: number, rim?: (at: 'lo' | 'hi', seg: Seg) => void): Bit[] {
  let list: Bit[] = [{ side: 1, seg: s, head: true, tail: true }];
  for (const [end, at, side] of [['lo', lo, 1], ['hi', hi, -1]] as const) {
    if (!Number.isFinite(at)) continue;
    list = list.flatMap((x) =>
      split(x.seg, k, at, near).flatMap((b): Bit[] => {
        if (!b.side) rim?.(end, b.seg);
        return b.side === side ? [{ ...b, head: b.head && x.head, tail: b.tail && x.tail }] : [];
      }),
    );
  }
  return list;
}

/** 뒤에 보이는 선을 그 구간의 것만 남기는 일(project.ts가 선마다 부른다. dx · dy는 거기 좌표의 원점)과, 두 끝에 꼭 놓인 직선들 */
export class Keeper {
  readonly rims: { lo: Drawn[]; hi: Drawn[] } = { lo: [], hi: [] };
  constructor(
    private readonly band: Band,
    private readonly near: number,
  ) {}
  keep(seg: Seg, kind: Drawn['kind'], dx: number, dy: number): Seg[] {
    const d = this.band.k ? dy : dx;
    const [lo, hi] = [this.band.lo - d, this.band.hi - d];
    return within(seg, { k: this.band.k, lo, hi }, this.near, (at, s) => {
      if (s.kind === 'line') this.rims[at].push({ kind, seg: { kind: 'line', a: [s.a[0] + dx, s.a[1] + dy], b: [s.b[0] + dx, s.b[1] + dy] } });
    }).map((b) => b.seg);
  }
}
/** 구간에서 gone(앞의 것부터)을 뺀 나머지 */
function spare([a, b]: P2, gone: readonly P2[], near: number): P2[] {
  const out: P2[] = [];
  let from = a;
  for (const [s, e] of [...gone, [b, b] as P2]) {
    if (Math.min(s, b) > from + near) out.push([from, Math.min(s, b)]);
    from = Math.max(from, e);
  }
  return out;
}
/** 꺾은 자리 at에 놓인 선들 가운데 양쪽에서 모두 보이는 데. seams는 거기 닫은 윤곽(겹쳐 긋지 않는다) */
export function rimLines(left: readonly Drawn[], right: readonly Drawn[], k: 0 | 1, at: number, seams: readonly P2[], near: number): Drawn[] {
  const q = (1 - k) as 0 | 1;
  const span = (x: Drawn): P2 => {
    const [a, b] = [segStart(x.seg)[q], segEnd(x.seg)[q]];
    return [Math.min(a, b), Math.max(a, b)];
  };
  const put = (v: number): P2 => (k ? [v, at] : [at, v]);
  const gone = [...seams].sort((a, b) => a[0] - b[0]);
  return left.flatMap((x) =>
    right.flatMap((y): Drawn[] => {
      const [[a, b], [c, d]] = [span(x), span(y)];
      const kind = Math.min(x.kind, y.kind) as Drawn['kind'];
      return spare([Math.max(a, c), Math.min(b, d)], gone, near).map(([s, e]) => ({ kind, seg: { kind: 'line', a: put(s), b: put(e) } }));
    }),
  );
}

/** 이어지는 토막들. 닫힌 고리의 것이면 두 끝이 꺾은 자리에 있다 */
interface Path {
  segs: Seg[];
  from: P2;
  to: P2;
}
/** 고리 하나에서 구간 안의 것. 온전히 드는 고리면 whole */
function paths({ segs, open }: CutLoop, band: Band, near: number, rim: Parameters<typeof within>[3]): { whole: boolean; list: Path[] } {
  const bits = segs.flatMap((s, i) => within(s, band, near, rim).map((b) => ({ ...b, i })));
  if (bits.length === segs.length && bits.every((b) => b.head && b.tail)) return { whole: true, list: [] };
  /** q가 p에 이어지는지: 이웃한 토막의 끝과 처음이거나, 한 토막을 어깨에서 나눠 본 두 조각(split) */
  const joined = (p: (typeof bits)[number], q: (typeof bits)[number]): boolean => {
    if (p.tail && q.head) return open ? q.i === p.i + 1 : q.i === (p.i + 1) % segs.length;
    const [a, b] = [segEnd(p.seg), segStart(q.seg)];
    return p.i === q.i && p !== q && !p.tail && !q.head && Math.hypot(a[0] - b[0], a[1] - b[1]) <= near;
  };
  const first = Math.max(0, bits.findIndex((b, i) => !joined(bits[(i || bits.length) - 1]!, b)));
  const list: Path[] = [];
  bits.forEach((_, n) => {
    const b = bits[(first + n) % bits.length]!;
    const had = list[list.length - 1];
    if (had && n && joined(bits[(first + n - 1) % bits.length]!, b)) {
      had.segs.push(b.seg);
      had.to = segEnd(b.seg);
    } else list.push({ segs: [b.seg], from: segStart(b.seg), to: segEnd(b.seg) });
  });
  return { whole: false, list };
}

/**
 * 평면마다 자른 것(planes — bands와 같은 차례)을 제 구간만 남겨 부품마다 하나로 잇는다. seams는 꺾은 자리마다 닫은 윤곽의 구간(k축의 직각으로), shut은 그 가운데 어느 평면에도 본디 없던 윤곽이 있는지
 * (꺾는 자리가 구멍의 벽이나 부품의 끝에 꼭 놓였으면 꺾지 않아도 있는 선이다).
 * 일의 양은 고리의 토막 수에, 꺾은 자리마다 거기 닿는 끝들의 차례 매기기를 더한 것이다
 */
export function joinBodies(planes: readonly (readonly CutBody[])[], bands: readonly Band[], near: number, mm: number): { bodies: CutBody[]; seams: P2[][]; shut: boolean } {
  const { k } = bands[0]!;
  const q = (1 - k) as 0 | 1;
  const seams: P2[][] = bands.slice(1).map(() => []);
  /** 꺾은 자리에 꼭 놓인 윤곽들 */
  const walls: P2[][] = seams.map(() => []);
  const bodies: CutBody[] = [];
  const by = planes.map((l) => new Map(l.map((b) => [b.part, b])));
  for (const part of [...new Set(by.flatMap((m) => [...m.keys()]))].sort((a, b) => a - b)) {
    const own = by.map((m) => m.get(part));
    const loops: CutLoop[] = [];
    interface Item extends Path {
      /** 두 끝이 놓인 매듭 */
      ends: [string, string];
    }
    const items: Item[] = [];
    let torn = false;
    /** 꺾은 자리마다 거기 닿은 끝: k축에 직각인 자리, 어느 쪽 구간의 것인지 */
    const spots = seams.map((): { v: number; left: boolean; item: Item; end: 0 | 1 }[] => []);
    own.forEach((body, i) => {
      const band = bands[i]!;
      for (const l of body?.loops ?? []) {
        const { whole, list } = paths(l, band, near, (end, s) => {
          const [a, b] = [segStart(s)[q], segEnd(s)[q]];
          if (s.kind === 'line') walls[end === 'hi' ? i : i - 1]!.push([Math.min(a, b), Math.max(a, b)]);
        });
        if (whole) loops.push(l);
        if (l.open && (whole || list.length)) torn = true;
        for (const p of list) {
          const item: Item = { ...p, ends: ['', ''] };
          items.push(item);
          for (const [end, at] of [[0, p.from], [1, p.to]] as const) {
            const left = Math.abs(at[k] - band.hi) <= near * 2;
            if (left || Math.abs(at[k] - band.lo) <= near * 2) spots[left ? i : i - 1]!.push({ v: at[q], left, item, end });
            else torn = true;
          }
        }
      }
    });
    /** 꺾은 자리에서 닫는 직선들(재료를 왼쪽에 두고) */
    const shut: Item[] = [];
    const lines = spots.map((list, j) => {
      const got: P2[] = [];
      list.sort((a, b) => a.v - b.v);
      let [node, from, last] = [-1, 0, -Infinity];
      const on = { left: false, right: false };
      for (const x of list) {
        if (x.v - last > near * 4) {
          const at = bands[j]!.hi;
          const put = (v: number): P2 => (k ? [v, at] : [at, v]);
          if (on.left !== on.right) {
            const ahead = on.left === !k;
            const [a, b] = ahead ? [from, x.v] : [x.v, from];
            shut.push({ segs: [{ kind: 'line', a: put(a), b: put(b) }], from: put(a), to: put(b), ends: ahead ? [`${j} ${node}`, `${j} ${node + 1}`] : [`${j} ${node + 1}`, `${j} ${node}`] });
            got.push([from, x.v]);
          }
          node++;
          from = x.v;
        }
        last = x.v;
        x.item.ends[x.end] = `${j} ${node}`;
        const side = x.left ? 'left' : 'right';
        on[side] = !on[side];
      }
      if (on.left || on.right) torn = true;
      return got;
    });
    /** 매듭 → 거기서 떠나는 것 */
    const out = new Map<string, Item[]>();
    if (!torn) {
      for (const x of [...items, ...shut]) out.set(x.ends[0], [...(out.get(x.ends[0]) ?? []), x]);
    }
    const rings: Item[][] = [];
    for (const first of torn ? [] : [...items, ...shut]) {
      if (!out.get(first.ends[0])!.includes(first)) continue;
      const ring: Item[] = [];
      for (let x: Item | undefined = first; x; ) {
        const from = out.get(x.ends[0])!;
        from.splice(from.indexOf(x), 1);
        ring.push(x);
        const next: Item[] = x.ends[1] === first.ends[0] ? [] : (out.get(x.ends[1]) ?? []);
        if (!next.length && x.ends[1] !== first.ends[0]) torn = true;
        x = next[0];
      }
      rings.push(ring);
    }
    const most = (list: readonly (number | undefined)[]): number => list.reduce<number>((m, v) => Math.max(m, v ?? 0), 0);
    let gap = most(own.map((b) => b?.gap));
    // 이어지지 않은 데가 있으면 안팎을 알 수 없다: 자른 토막을 그대로 두고 닫히지 않은 윤곽으로
    if (torn) for (const { segs } of items) loops.push({ segs, area: 0, hole: false, open: true });
    else {
      lines.forEach((l, j) => l.forEach((x) => seams[j]!.push(x)));
      for (const ring of rings) {
        const list = ring.flatMap((x) => x.segs);
        const box = boxOf(list);
        const size = Math.hypot(box[2] - box[0], box[3] - box[1]);
        const got = tidy(list, true, (r) => Math.min(size * 1e-5, r * 1e-3), Math.min(2e-5 * mm, size * 1e-6), near * 10);
        const area = got.segs.reduce((n, s) => n + green(s), 0);
        // 꺾은 자리에 걸린 실오라기
        if (Math.abs(area) <= size * near) continue;
        gap = Math.max(gap, got.gap);
        loops.push({ segs: got.segs, area: Math.abs(area), hole: area < 0 });
      }
    }
    if (!loops.length) continue;
    /** 남은 토막 가운데 맞춘 곡선의 수(구간 밖의 것은 세지 않는다) */
    const fits = (which: 'fair' | 'bent', is: (s: Seg) => boolean): CutBody['fair'] => {
      const n = Math.min(own.reduce((m, b) => m + (b?.[which].n ?? 0), 0), loops.reduce((m, l) => m + l.segs.filter(is).length, 0));
      return { n, sag: n ? most(own.map((b) => b?.[which].sag)) : 0 };
    };
    bodies.push({ part, loops, fair: fits('fair', (s) => s.kind === 'spline' && s.degree === 3), bent: fits('bent', (s) => s.kind === 'poly'), gap });
  }
  walls.forEach((l) => l.sort((a, b) => a[0] - b[0]));
  return { bodies, seams, shut: seams.some((l, j) => l.some((s) => spare(s, walls[j]!, near * 4).length > 0)) };
}

/** 평면마다의 중심선을 제 구간만 남겨 잇는다. over는 중심선이 끝에서 더 나가는 길이: 구멍이 온전히 드는 구간이면 그만큼은 이웃 구간으로 나가도 둔다 */
export function joinCenters(list: readonly Centers[], bands: readonly Band[], over: number, near: number): Centers {
  const { k } = bands[0]!;
  const q = (1 - k) as 0 | 1;
  type Line = Centers['lines'][number];
  const done: Line[] = [];
  /** 앞 구간에서 꺾은 자리에 닿은 선들 */
  let open: Line[] = [];
  list.forEach(({ lines }, i) => {
    const { lo, hi } = bands[i]!;
    const [starts, ends]: [Line[], Line[]] = [[], []];
    for (const [a, b, beat] of lines) {
      const [c, d] = [a[k], b[k]];
      if (Math.abs(d - c) <= near) {
        if ((c + d) / 2 >= lo && (c + d) / 2 < hi) done.push([a, b, ...(beat ? [beat] : [])] as Line);
        continue;
      }
      const t = (v: number): number => (v - c) / (d - c);
      const [s, e] = [Math.min(c, d), Math.max(c, d)];
      if (e <= lo + near || s >= hi - near) continue;
      const mid = (s + e) / 2;
      const whole = mid >= lo && mid < hi;
      const [from, to] = [whole && lo - s <= over ? s : Math.max(s, lo), whole && e - hi <= over ? e : Math.min(e, hi)];
      const [t0, t1] = c < d ? [t(from), t(to)] : [t(to), t(from)];
      const [p, r] = [t0 <= 0 ? a : mix(a, b, t0), t1 >= 1 ? b : mix(a, b, t1)];
      const line = [p, r, ...(beat ? [[beat[0] - Math.hypot(p[0] - a[0], p[1] - a[1]), beat[1]] as P2] : [])] as Line;
      const [early, late] = [from <= lo + near && Number.isFinite(lo), to >= hi - near && Number.isFinite(hi)];
      if (c < d && early) starts.push(line);
      else if (c < d && late) ends.push(line);
      else done.push(line);
    }
    // 앞 구간의 것과 한 직선이면 하나로
    const at = ([a, b]: Line): number => a[q] + ((b[q] - a[q]) * (lo - a[k])) / (b[k] - a[k]);
    open.sort((x, y) => at(x) - at(y));
    starts.sort((x, y) => at(x) - at(y));
    const next = ends;
    let j = 0;
    for (const y of starts) {
      while (j < open.length && at(open[j]!) < at(y) - near * 2) done.push(open[j++]!);
      const x = open[j];
      const slope = ([a, b]: Line): number => (b[q] - a[q]) / (b[k] - a[k]);
      const same = !!x && Math.abs(at(x) - at(y)) <= near * 2 && Math.abs(slope(x) - slope(y)) < 1e-6;
      if (same) j++;
      const beat: P2 | undefined = same ? (x[2] ?? (y[2] && [y[2][0] + Math.hypot(y[0][0] - x[0][0], y[0][1] - x[0][1]), y[2][1]])) : y[2];
      const line = [same && x[0][k] < y[0][k] ? x[0] : y[0], same && x[1][k] > y[1][k] ? x[1] : y[1], ...(beat ? [beat] : [])] as Line;
      if (Number.isFinite(hi) && line[1][k] >= hi - near) next.push(line);
      else done.push(line);
    }
    for (const x of open.slice(j)) done.push(x);
    open = next;
  });
  for (const x of open) done.push(x);
  const cut = (c: P2, r: number, t0: number, t1: number, i: number): P2[] => within({ kind: 'conic', c, u: [r, 0], v: [0, r], t0, t1 }, bands[i]!, near).map(({ seg }) => [(seg as Conic).t0, (seg as Conic).t1]);
  const arcs = list.flatMap((x, i) => x.arcs.flatMap((s): Arc[] => cut(s.c, s.r, s.t0, s.t1, i).map(([t0, t1]) => ({ ...s, t0, t1 }))));
  const wheels = list.flatMap((x, i) => x.wheels.flatMap(({ c, r, on }) => [{ c, r, on: on.flatMap(([t0, t1]) => cut(c, r, t0, t1, i)) }].filter((w) => w.on.length)));
  const discs = list.flatMap((x, i) => x.discs.filter(({ p }) => p[k] >= bands[i]!.lo && p[k] < bands[i]!.hi));
  return { lines: done, arcs, circles: new Set(arcs.map(({ c, r }) => [c[0], c[1], r].map((v) => Math.round(v / (near * 10))).join(' '))).size, wheels, discs };
}
