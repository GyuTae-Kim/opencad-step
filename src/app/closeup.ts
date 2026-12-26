/**
 * 상세 그림(594차 — 순수, DOM 없음. 투영도 워커 조각): 단면도에서 너무 작아 치수를 놓을 수 없는 것을 원으로 두르고, 그 안을 표준 축척으로 크게 옮겨 그려 거기에 치수를 적는다. 원과 상세 그림은 같은 글자로 잇는다.
 *
 * - 축척은 그 그림의 두 배보다 큰 표준 축척(2:1 · 5:1 …) 가운데 가장 작은 치수가 종이에서 5 mm를 넘는 첫 것. 원이 종이에서 지름 70 mm를 넘으면 거기까지만. 그래도 두 배가 되지 않으면 만들지 않는다
 * - 옮겨 그리는 것은 자른 윤곽 · 뒤에 보이는 선 · 빗금 · 구멍의 중심선이고, 원에서 끊는다. 빗금의 간격은 다른 단면도와 같다(크게 그려도 성기지 않다)
 *
 * 일의 양: 상세마다 그 단면도의 토막을 한 번 훑는다
 */
import { cutName, NAME } from './cutsheet';
import { groundOf, type Ground, placeDim, type Want } from './cutdims';
import { type Dim, dimBox } from './dims';
import { type Pattern, hatchOf } from './hatch';
import { LEADER, trail, type Words, wordBox } from './holesheet';
import { extremes, onConic, type P2, type Seg, zoom } from './outline';
import { SCALES, scaleText } from './paper';
import type { CutLoop } from './sectioncut';

/** 도면에 더하는 토막들(projectdxf.ts의 loops와 같은 꼴) */
export interface Stroke {
  segs: Seg[];
  hole: false;
  layer: string;
  bold?: number;
}
export interface Closeup {
  name: string;
  /** 단면도에서 두른 원(그 그림의 좌표) */
  c: P2;
  r: number;
  /** 원의 가운데를 0으로 옮겨 크게 그린 것(도면 좌표) */
  loops: Stroke[];
  dims: Dim[];
  names: Words[];
  box: [number, number, number, number];
  lost: number;
}
/** 단면도 하나에서 옮길 것들 */
export interface Source {
  /** 자른 윤곽(몸체마다의 고리와 무늬), 보이는 선 · 접선 모서리, 중심선 */
  cuts: { loops: readonly CutLoop[]; pattern: (Pattern & { thick: number }) | undefined }[];
  lines: { seg: Seg; layer: string }[];
  /** 구멍의 축(주머니면 없다) */
  axis: [P2, P2] | null;
  base: P2;
}
/** 층 이름 */
export interface Layers {
  section: string;
  hatch: string;
  mark: string;
  center: string | null;
}

/** 종이 mm: 가장 작은 치수가 이보다 커지게, 원의 가장 큰 지름, 원 둘레의 치수가 쓸 폭, 원을 긋는 굵기(1/100 mm) */
const LEGIBLE = 5;
const LARGE = 70;
const AROUND = 18;
const THIN = 25;
/** 두른 것의 둘레에 더 보일 만큼(크기의 몫과 종이 mm) */
const MORE = 0.18;
const LEAST = 1.5;

/** 원 안에 남는 토막들 */
export function clipSeg(s: Seg, c: P2, r: number): Seg[] {
  const off = (p: P2): number => Math.hypot(p[0] - c[0], p[1] - c[1]) - r;
  if (extremes(s).every((p) => Math.abs(p[0] - c[0]) <= r * 0.7 && Math.abs(p[1] - c[1]) <= r * 0.7)) return [s];
  if (s.kind === 'line') {
    const [dx, dy] = [s.b[0] - s.a[0], s.b[1] - s.a[1]];
    const [A, B, C] = [dx * dx + dy * dy, dx * (s.a[0] - c[0]) + dy * (s.a[1] - c[1]), (s.a[0] - c[0]) ** 2 + (s.a[1] - c[1]) ** 2 - r * r];
    const D = B * B - A * C;
    if (!(A > 0) || D <= 0) return [];
    const [t0, t1] = [Math.max(0, (-B - Math.sqrt(D)) / A), Math.min(1, (-B + Math.sqrt(D)) / A)];
    const at = (t: number): P2 => (t === 0 ? s.a : t === 1 ? s.b : [s.a[0] + dx * t, s.a[1] + dy * t]);
    return t1 - t0 > 1e-12 ? [{ kind: 'line', a: at(t0), b: at(t1) }] : [];
  }
  if (s.kind === 'poly') {
    const out: P2[][] = [];
    for (let i = 1; i < s.pts.length; i++) {
      const [got] = clipSeg({ kind: 'line', a: s.pts[i - 1]!, b: s.pts[i]! }, c, r) as Extract<Seg, { kind: 'line' }>[];
      if (!got) continue;
      const last = out[out.length - 1];
      if (last && last[last.length - 1] === got.a) last.push(got.b);
      else out.push([got.a, got.b]);
    }
    return out.map((pts) => ({ ...s, pts }));
  }
  if (s.kind === 'spline') return clipSeg({ kind: 'poly', pts: trail(s, r / 100) }, c, r);
  // 원호 · 타원: 잘게 나눠 부호가 바뀌는 데를 반씩 좁힌다
  const n = Math.max(16, Math.ceil(Math.abs(s.t1 - s.t0) * 24));
  const ts = Array.from({ length: n + 1 }, (_, i) => s.t0 + ((s.t1 - s.t0) * i) / n);
  const edge = (a: number, b: number): number => {
    const up = off(onConic(s, b)) > 0;
    for (let i = 0; i < 50; i++) {
      const m = (a + b) / 2;
      if (off(onConic(s, m)) > 0 === up) b = m;
      else a = m;
    }
    return (a + b) / 2;
  };
  const out: Seg[] = [];
  let from = off(onConic(s, ts[0]!)) <= 0 ? ts[0]! : null;
  for (let i = 1; i <= n; i++) {
    const on = off(onConic(s, ts[i]!)) <= 0;
    if (on && from === null) from = edge(ts[i - 1]!, ts[i]!);
    else if (!on && from !== null) {
      out.push({ ...s, t0: from, t1: edge(ts[i - 1]!, ts[i]!) });
      from = null;
    }
  }
  if (from !== null) out.push({ ...s, t0: from, t1: s.t1 });
  return out;
}
/** 원을 나눈 점들(치수가 원을 따라 붙지 않게 볼 때) */
const RIM = Array.from({ length: 72 }, (_, i): P2 => [Math.cos((i * Math.PI) / 36), Math.sin((i * Math.PI) / 36)]);
const reachOf = (w: Want): P2[] => [w.a, w.b, ...(w.run ? [w.a, w.b].map((p): P2 => [p[0] + w.run![0], p[1] + w.run![1]]) : [])];
/** 그려진 길이 */
export const drawnLong = ({ a, b, w }: Want): number => Math.abs((b[0] - a[0]) * w[0] + (b[1] - a[1]) * w[1]);

/** 이름을 피해 원을 줄일 때 잴 것과 원 사이, 원과 이름 사이에 남길 만큼(종이 mm) */
const [NIP, SLIM] = [0.5, 0.4];
/** 가운데 c · 반지름 r인 원이 boxes의 글을 지나면, least보다 작아지지 않는 데까지 줄여 비킨다. 그래도 지나면 그대로(원을 글 둘레에서 끊는다 — ringSegs) */
export function roundOff(c: P2, r: number, least: number, boxes: readonly (readonly number[])[], gap: number): number {
  let out = r;
  for (const [x0, y0, x1, y1] of boxes as readonly [number, number, number, number][]) {
    const near = Math.hypot(Math.max(x0 - c[0], 0, c[0] - x1), Math.max(y0 - c[1], 0, c[1] - y1));
    const far = Math.hypot(Math.max(c[0] - x0, x1 - c[0]), Math.max(c[1] - y0, y1 - c[1]));
    if (near < r + gap && far > r) out = Math.min(out, near - gap);
  }
  return out >= least ? out : r;
}
/** 상세 그림 하나. wants는 거기서 잴 것들(단면도의 좌표), whole은 단면도의 상자, view는 그 그림의 축척(종이 ÷ 실물 — DXF면 1). 크게 그릴 수 없으면 null. broad는 제목의 너비(글자 높이의 배수 — 없으면 글자마다 높이만큼). shy는 원이 지나지 않아야 할 글들(599차 이웃 그림의 이름, 601차 옮길 데가 없는 제 이름) */
export function closeup(wants: readonly Want[], source: Source, whole: readonly number[], n: number, view: number, layers: Layers, { paper, dec, broad: long }: Pick<Ground, 'paper' | 'dec' | 'broad'>, broad?: (text: string) => number, shy: readonly (readonly number[])[] = []): Closeup | null {
  const pts = wants.flatMap(reachOf);
  const [x0, y0, x1, y1] = [0, 1, 2, 3].map((k) => pts.reduce((m, p) => (k < 2 ? Math.min(m, p[k]!) : Math.max(m, p[k - 2]!)), k < 2 ? Infinity : -Infinity)) as [number, number, number, number];
  const c: P2 = [(x0 + x1) / 2, (y0 + y1) / 2];
  const least = Math.hypot(x1 - x0, y1 - y0) / 2;
  const r = roundOff(c, least * (1 + MORE) + LEAST * paper, least + NIP * paper, shy, SLIM * paper);
  // 그림을 거의 다 두르면 상세가 아니다
  if (!(r > 0) || 2 * r > 0.9 * Math.hypot(whole[2]! - whole[0]!, whole[3]! - whole[1]!)) return null;
  const small = Math.min(...wants.map(drawnLong)) / paper;
  const can = [...SCALES].reverse().filter((s) => s >= view * 2 * (1 - 1e-6) && ((2 * r) / paper) * (s / view) <= LARGE);
  const scale = can.find((s) => small * (s / view) >= LEGIBLE) ?? can[can.length - 1];
  if (!scale) return null;
  const k = scale / view;
  const by: P2 = [-c[0] * k, -c[1] * k];
  const grow = (s: Seg): Seg => zoom(s, k, by);
  const spot = (p: P2): P2 => [p[0] * k + by[0], p[1] * k + by[1]];
  const R = r * k;
  const own = (layer: string, segs: Seg[], bold?: number): Stroke => ({ segs, hole: false, layer, ...(bold ? { bold } : {}) });
  const loops: Stroke[] = [];
  for (const { seg, layer } of source.lines) for (const s of clipSeg(seg, c, r)) loops.push(own(layer, [grow(s)]));
  for (const { loops: list } of source.cuts) for (const l of list) for (const seg of l.segs) for (const s of clipSeg(seg, c, r)) loops.push(own(layers.section, [grow(s)]));
  const art = loops.flatMap((l) => l.segs);
  const over = 3 * (paper / k);
  if (layers.center && source.axis) {
    const [p, q] = source.axis;
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    const u: P2 = [((q[0] - p[0]) / l) * over, ((q[1] - p[1]) / l) * over];
    for (const s of clipSeg({ kind: 'line', a: [p[0] - u[0], p[1] - u[1]], b: [q[0] + u[0], q[1] + u[1]] }, c, r)) loops.push(own(layers.center, [grow(s)]));
  }
  const ring: Seg = { kind: 'conic', c: [0, 0], u: [R, 0], v: [0, R], t0: 0, t1: 2 * Math.PI };
  // ── 치수 ──
  const wide = R + AROUND * paper;
  const name = cutName(n);
  const text = `DETAIL ${name} (${scaleText(scale)})`;
  const title: Words = { at: [0, 0], h: NAME * paper, text, mid: true, ...(broad ? { wide: broad(text) } : {}) };
  const ground = groundOf([...art, ...(layers.center ? loops.filter((x) => x.layer === layers.center).flatMap((x) => x.segs) : [])], RIM.map(([c0, s0], i): [P2, P2] => { const [c1, s1] = RIM[(i + 1) % RIM.length]!; return [[R * c0, R * s0], [R * c1, R * s1]]; }), [], { room: [-wide, -wide, wide, wide], shun: [], paper, dec, zoom: k, ...(long ? { broad: long } : {}) });
  const dims: Dim[] = [];
  let lost = 0;
  for (const w of wants) {
    const got = placeDim({ ...w, a: spot(w.a), b: spot(w.b), ...(w.run ? { run: [w.run[0] * k, w.run[1] * k] as P2 } : {}) }, ground);
    if (got) dims.push(got);
    else lost++;
  }
  if (!dims.length) return null;
  // ── 빗금: 글 둘레를 비우고 원에서 끊는다 ──
  const back = (v: number, i: number): number => (v - by[i % 2]!) / k;
  const words = dims.map((d) => {
    const [w, h] = [dimWide(d) * paper, 2.5 * paper];
    return [...[d.mid[0] - w / 2, d.mid[1] - h / 2, d.mid[0] + w / 2, d.mid[1] + h / 2].map(back), d.tilt ?? 0];
  });
  const lines: Seg[] = [];
  for (const { loops: list, pattern } of source.cuts) {
    const x = pattern && hatchOf(list, pattern, source.base, paper / k, words);
    for (const [a, b] of x?.lines ?? []) for (const s of clipSeg({ kind: 'line', a, b }, c, r)) lines.push(grow(s));
  }
  for (const s of lines) loops.push(own(layers.hatch, [s]));
  loops.push(own(layers.mark, [ring], THIN));
  const all: P2[] = [[-R, -R], [R, R], ...dims.flatMap((d) => dimBox(d, paper, broad))];
  const box = [0, 1, 2, 3].map((i) => all.reduce((m, p) => (i < 2 ? Math.min(m, p[i]!) : Math.max(m, p[i - 2]!)), i < 2 ? Infinity : -Infinity)) as Closeup['box'];
  title.at = [0, box[3] + (2 + NAME / 2) * paper];
  for (const p of wordBox(title)) for (const i of [0, 1] as const) [box[i], box[i + 2]] = [Math.min(box[i]!, p[i]), Math.max(box[i + 2]!, p[i])];
  return { name, c, r, loops, dims, names: [title], box, lost };
}
const dimWide = (d: Dim): number => (d.text.length - (d.text.includes('.') ? 0.5 : 0)) * 2.5;

/** 두른 원: 이미 놓은 글(도면 좌표의 상자)에 걸치는 데는 비운다 */
export function ringSegs(c: P2, r: number, words: readonly (readonly number[])[], paper: number): Seg[] {
  const n = 720;
  const more = 0.5 * paper;
  const near = words.filter((b) => b[0]! - more < c[0] + r && b[2]! + more > c[0] - r && b[1]! - more < c[1] + r && b[3]! + more > c[1] - r);
  const at = (i: number): number => (i * 2 * Math.PI) / n;
  const off = Array.from({ length: n }, (_, i) => near.some((b) => { const [x, y] = [c[0] + r * Math.cos(at(i)), c[1] + r * Math.sin(at(i))]; return x > b[0]! - more && x < b[2]! + more && y > b[1]! - more && y < b[3]! + more; }));
  const arc = (t0: number, t1: number): Seg => ({ kind: 'conic', c, u: [r, 0], v: [0, r], t0, t1 });
  const from = off.indexOf(true);
  if (from < 0) return [arc(0, 2 * Math.PI)];
  const out: Seg[] = [];
  let start = -1;
  for (let k = 1; k <= n; k++) {
    const i = from + k;
    if (!off[i % n] && start < 0) start = i;
    else if (off[i % n] && start >= 0) {
      if (i - 1 > start) out.push(arc(at(start), at(i - 1)));
      start = -1;
    }
  }
  return out;
}
/** 두른 원을 바탕에 더한다: 글과 화살촉이 걸치지 않게 */
export function ringOn({ field, straight, paper }: Ground, c: P2, r: number): void {
  const at = RIM.map(([x, y]): P2 => [(c[0] + r * x) / paper, (c[1] + r * y) / paper]);
  at.forEach((a, i) => {
    const b = at[(i + 1) % at.length]!;
    field.line(a, b, LEADER);
    straight.push({ a, b });
  });
}
/** 이름을 옮겨 볼 거리(종이 mm): 위로, 옆으로. 원과 글 사이 */
const [LIFT, SLIDE, AWAY] = [40, 60, 0.8];
/**
 * 두른 원이 단면도의 이름을 지나면(납작한 단면) 이름을 원 밖의 가장 가까운 빈 데로 옮긴다(595차). own은 그 단면도의 이름과 그 밑의 글(고친다), boxes는 그림들의 상자이고 view가 그 단면도다.
 * 위로만 올리고, 옆으로는 가운데가 그 그림의 너비를 벗어나지 않게. 옮겼으면 그 뒤에 쓸 바탕(fresh에 원과 옮긴 글을 더한 것)을, 지나지 않으면 null을, 지나는데 옮길 자리가 없으면 'stuck'을(601차 — 그때는 원을 줄인다). broad는 글의 너비(PDF — closeup과 같다)
 */
export function liftTitle(own: readonly Words[], rings: readonly { c: P2; r: number }[], boxes: readonly (readonly number[])[], view: number, fresh: () => Ground, broad?: (text: string) => number): Ground | 'stuck' | null {
  const wide = (w: Words): number[] => { const [a, b] = wordBox({ ...w, ...(broad ? { wide: broad(w.text) } : {}) }) as [P2, P2]; return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])]; };
  const met = (b: readonly number[], more: number): boolean => rings.some(({ c, r }) => Math.hypot(Math.max(b[0]! - c[0], 0, c[0] - b[2]!), Math.max(b[1]! - c[1], 0, c[1] - b[3]!)) < r + more);
  const list = own.map(wide);
  if (!list.some((b) => met(b, 0))) return null;
  const g = fresh();
  const { paper, field, room } = g;
  for (const { c, r } of rings) ringOn(g, c, r);
  const [x0, , x1] = boxes[view] as [number, number, number];
  const mid = own[0]!.at[0];
  const fits = (dx: number, dy: number): boolean =>
    list.every((b) => {
      const [p, q, s, t] = b.map((v, i) => v + (i % 2 ? dy : dx) * paper + (i < 2 ? -AWAY : AWAY) * paper) as [number, number, number, number];
      return p >= room[0]! && q >= room[1]! && s <= room[2]! && t <= room[3]! && !met([p, q, s, t], 0) && !boxes.some((o) => p < o[2]! && s > o[0]! && q < o[3]! && t > o[1]!) && field.free([p, q, s, t].map((v) => v / paper));
    });
  let best: { cost: number; dx: number; dy: number } | null = null;
  for (let dy = 0; dy <= LIFT; dy++)
    for (let k = 0; k <= SLIDE; k++) {
      const cost = dy + k;
      if (best && cost >= best.cost) break;
      for (const dx of k ? [k, -k] : [0]) if (mid + dx * paper >= x0 && mid + dx * paper <= x1 && fits(dx, dy)) best = { cost, dx, dy };
    }
  if (!best) return 'stuck';
  for (const w of own) {
    w.at = [w.at[0] + best.dx * paper, w.at[1] + best.dy * paper];
    field.fill(wide(w).map((v) => v / paper), 2);
  }
  return g;
}
/** 원 곁에 글자를 놓을 데: 원 밖 여덟 쪽과 그 사이 가운데 빈 첫 자리(모두 막혔으면 오른쪽 위). 그 단면도(view — 도면 좌표의 상자)의 빗금 위는 다른 데가 없을 때만 */
export function ringName(c: P2, r: number, name: string, g: Ground, view: readonly number[]): Words {
  const { paper, field, room } = g;
  const [w, h] = [(NAME * name.length) / 2 + 0.4, NAME / 2 + 0.4];
  const at = (deg: number, more: number): P2 => {
    const [x, y] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
    const d = r / paper + more + Math.abs(x) * w + Math.abs(y) * h;
    return [c[0] / paper + x * d, c[1] / paper + y * d];
  };
  const spots = [1, 3, 6, 10, 2, 4.5, 8, 14].flatMap((more) => [45, 135, 315, 225, 90, 0, 180, 270, 28, 152, 332, 208, 62, 118, 298, 242].map((deg) => at(deg, more)));
  const boxOf = ([x, y]: P2): number[] => [x - w, y - h, x + w, y + h];
  const over = (b: readonly number[]): boolean => b[0]! * paper < view[2]! && b[2]! * paper > view[0]! && b[1]! * paper < view[3]! && b[3]! * paper > view[1]!;
  const fits = (p: P2): boolean => {
    const b = boxOf(p);
    return b[0]! * paper >= room[0]! && b[1]! * paper >= room[1]! && b[2]! * paper <= room[2]! && b[3]! * paper <= room[3]! && field.free(b);
  };
  const got = spots.find((p) => !over(boxOf(p)) && fits(p)) ?? spots.find(fits) ?? spots[0]!;
  field.fill(boxOf(got), 2);
  return { at: [got[0] * paper, got[1] * paper], h: NAME * paper, text: name, mid: true };
}

/** 빈 데를 찾는 칸(종이 mm), 이미 그린 것과의 사이, 이보다 작은 그림은 넣지 않는다(긴 변) */
const CELL = 2.5;
export const CLEAR = 5;
const SHORT = 18;
/** 자리 a 안에서 busy를 피해 가로 · 세로 비가 size인 그림을 most배까지 가장 크게 놓을 데. 칸마다의 합으로 네모마다 한 번에 본다 */
export function roomFor(a: { x: number; y: number; w: number; h: number }, busy: readonly (readonly number[])[], size: P2, most: number): { k: number; at: P2 } | null {
  const [nx, ny] = [Math.floor(a.w / CELL), Math.floor(a.h / CELL)];
  const S = new Int32Array((nx + 1) * (ny + 1));
  const full = new Uint8Array(nx * ny);
  for (const [x0, y0, x1, y1] of busy as [number, number, number, number][])
    for (let j = Math.max(0, Math.floor((y0 - CLEAR - a.y) / CELL)); j < ny && a.y + j * CELL < y1 + CLEAR; j++)
      for (let i = Math.max(0, Math.floor((x0 - CLEAR - a.x) / CELL)); i < nx && a.x + i * CELL < x1 + CLEAR; i++) full[j * nx + i] = 1;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) S[(j + 1) * (nx + 1) + i + 1] = full[j * nx + i]! + S[j * (nx + 1) + i + 1]! + S[(j + 1) * (nx + 1) + i]! - S[j * (nx + 1) + i]!;
  const seats = (k: number): P2[] => {
    const [u, v] = [Math.max(1, Math.ceil((size[0] * k) / CELL)), Math.max(1, Math.ceil((size[1] * k) / CELL))];
    const out: P2[] = [];
    for (let j = 0; j + v <= ny; j++) for (let i = 0; i + u <= nx; i++) if (S[(j + v) * (nx + 1) + i + u]! - S[j * (nx + 1) + i + u]! - S[(j + v) * (nx + 1) + i]! + S[j * (nx + 1) + i]! === 0) out.push([a.x + (i + u / 2) * CELL, a.y + (j + v / 2) * CELL]);
    return out;
  };
  const long = Math.max(size[0], size[1]);
  let [lo, hi] = [Math.min(most, SHORT / long), most];
  let list = seats(lo);
  // 도면의 축척으로도 작은 부품은 그대로 작게
  if (!list.length) return null;
  const top = seats(hi);
  if (top.length) [lo, list] = [hi, top];
  else
    for (let n = 0; n < 10; n++) {
      const k = (lo + hi) / 2;
      const got = seats(k);
      if (got.length) [lo, list] = [k, got];
      else hi = k;
    }
  // 놓을 수 있는 데들의 가운데에 가장 가까운 데
  const mid = [0, 1].map((k) => list.reduce((n, p) => n + p[k]!, 0) / list.length) as P2;
  const at = list.reduce((m, p) => (Math.hypot(p[0] - mid[0], p[1] - mid[1]) < Math.hypot(m[0] - mid[0], m[1] - mid[1]) - 1e-9 ? p : m));
  return { k: lo, at };
}
/**
 * 네모 frame 안에서 busy를 피해 size가 들어가는 데들(왼쪽 아래 — 왼쪽부터, 같으면 아래부터). 단위는 받은 대로이고 clear는 이미 그린 것과의 사이.
 * 들 수 있으면 어느 것의 옆이나 frame의 끝에 붙여도 들므로, 그 자리들만 본다. 다른 것에 덮인 상자는 먼저 빼서 구멍이 많은 그림에서도 남는 것은 몇뿐이다
 */
export function nooks(frame: readonly number[], busy: readonly (readonly number[])[], [w, h]: P2, clear: number): P2[] {
  const kept: number[][] = [];
  const within = (a: readonly number[], b: readonly number[]): boolean => a[0]! >= b[0]! && a[1]! >= b[1]! && a[2]! <= b[2]! && a[3]! <= b[3]!;
  for (const b of busy) if (!kept.some((k) => within(b, k))) kept.push(b.slice(0, 4));
  const list = kept.filter((b, i) => !kept.some((k, j) => j > i && within(b, k))).map(([x0, y0, x1, y1]) => [x0! - clear, y0! - clear, x1! + clear, y1! + clear] as const);
  const [x0, y0, x1, y1] = [frame[0]!, frame[1]!, frame[2]! - w, frame[3]! - h];
  const tiny = 1e-6 * clear;
  const inside = (v: number, lo: number, hi: number): boolean => v >= lo - tiny && v <= hi + tiny;
  const out: P2[] = [];
  for (const x of new Set([x0, x1, ...list.flatMap((b) => [b[2], b[0] - w])])) {
    if (!inside(x, x0, x1)) continue;
    const near = list.filter((b) => b[0] < x + w - tiny && b[2] > x + tiny);
    for (const y of new Set([y0, y1, ...near.flatMap((b) => [b[3], b[1] - h])])) if (inside(y, y0, y1) && !near.some((b) => b[1] < y + h - tiny && b[3] > y + tiny)) out.push([x, y]);
  }
  return out;
}
