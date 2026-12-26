/**
 * 동그라미 번호의 자리(598차 — 순수, DOM 없음): 검사표의 번호를 부품 도면(partdraw.ts — 투영도 워커)과 종이의 3D 그림(shot.ts)에 놓는다.
 *
 * - 가리키는 데에서 가까운 빈 자리를 고리마다 스물네 방향으로 찾아 동그라미를 놓고 지시선을 긋는다. 다른 글 · 동그라미에는 겹치지 않고, 지시선은 다른 글과 다른 지시선을 지나지 않는 자리를 먼저 고른다
 * - 같은 데를 가리키는 번호들은 옆으로 이어 붙여 지시선 하나를 나눠 쓴다
 * - 그림의 선에 걸리지 않는 자리가 없으면 걸리는 자리에라도 놓는다(동그라미 안은 희게 비운다). 놓지 못해 빼는 번호는 없다
 *
 * 일의 양: 번호의 묶음마다 자리(고리 × 24)를 보고, 자리마다 이미 놓은 것을 한 번씩 견준다
 */
import type { P2 } from './outline';
import type { Page } from './pdf';

/** 가리키는 데 하나: 지시선의 끝(paper mm)과 거기 붙일 번호들. r이면 그만한 원의 테두리에서 지시선이 끝난다(정면으로 보이는 구멍) */
export interface Pin {
  at: P2;
  r?: number;
  texts: readonly string[];
  /** 지시선의 끝을 화살촉으로(선 위의 점을 가리킬 때). 없으면 원의 테두리에서만 화살촉이고 나머지는 점 */
  tip?: true;
  /** 치수의 글에 붙이는 번호: 가까우면 지시선도 점도 긋지 않는다(점이 소수점으로 읽힌다) */
  beside?: true;
}
/** 놓은 것: 동그라미들의 가운데와 지시선. dot이면 끝에 점, 아니면 화살촉 */
export interface Balls {
  balls: { c: P2; text: string }[];
  line: [P2, P2] | null;
  dot: boolean;
}
export interface Ground {
  /** 벗어나지 않을 네모 */
  room: readonly [number, number, number, number];
  /** 네모에 그림의 선이 지나는지 */
  drawn: (box: readonly number[]) => boolean;
  /** 네모에 글이 있는지 */
  written: (box: readonly number[]) => boolean;
  /** 선분이 글을 지나는지 */
  through: (a: P2, b: P2) => boolean;
}
const GAP = 0.6;
const THIN = 0.25;

const cross = (a: P2, b: P2, c: P2): number => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const meets = ([a, b]: readonly [P2, P2], [c, d]: readonly [P2, P2]): boolean => cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0;
/** 선분이 네모를 지나는지 */
export function crossesBox(a: P2, b: P2, box: readonly number[]): boolean {
  let [lo, hi] = [0, 1];
  for (const k of [0, 1] as const) {
    const [p, d] = [a[k], b[k] - a[k]];
    if (Math.abs(d) < 1e-12) {
      if (p < box[k]! || p > box[k + 2]!) return false;
      continue;
    }
    const [s, t] = [(box[k]! - p) / d, (box[k + 2]! - p) / d];
    [lo, hi] = [Math.max(lo, Math.min(s, t)), Math.min(hi, Math.max(s, t))];
  }
  return hi > lo;
}
const overlaps = (a: readonly number[], b: readonly number[]): boolean => a[0]! < b[2]! && b[0]! < a[2]! && a[1]! < b[3]! && b[1]! < a[3]!;

/** 번호가 많은 묶음은 두 줄 넘게 쌓는다: 한 줄에 놓을 수 */
const across = (n: number): number => (n <= 4 ? n : Math.ceil(Math.sqrt(n * 2)));

/** radius는 동그라미의 반지름(mm) */
export function seatBalls(pins: readonly Pin[], g: Ground, radius: number): Balls[] {
  const step = 2 * radius;
  const laid: number[][] = [];
  const lines: [P2, P2][] = [];
  const out: Balls[] = [];
  for (const { at, r = 0, texts, tip, beside } of pins) {
    const cols = across(texts.length);
    const rows = Math.ceil(texts.length / cols);
    const [w, h] = [cols * step, rows * step];
    let best: { box: number[]; line: [P2, P2] | null; cost: number } | null = null;
    const far = Math.max(g.room[2] - g.room[0], g.room[3] - g.room[1]) + r;
    for (let gone = r + 1.5; gone < far; gone = gone * 1.15 + 1) {
      // 더 멀리 가서는 지금 것보다 나아질 수 없다
      if (best && gone > best.cost) break;
      for (let i = 0; i < 24; i++) {
        // 비스듬한 쪽부터(중심선 · 치수선이 가로세로로 지난다)
        const t = ((i * 7 + 3) % 24) * (Math.PI / 12);
        const [cx, cy] = [Math.cos(t), Math.sin(t)];
        const mid: P2 = [at[0] + cx * (gone + w / 2) , at[1] + cy * (gone + h / 2)];
        const box = [mid[0] - w / 2, mid[1] - h / 2, mid[0] + w / 2, mid[1] + h / 2];
        if (box[0]! < g.room[0] || box[1]! < g.room[1] || box[2]! > g.room[2] || box[3]! > g.room[3]) continue;
        const wide = [box[0]! - GAP, box[1]! - GAP, box[2]! + GAP, box[3]! + GAP];
        if (laid.some((b) => overlaps(b, wide)) || g.written(wide)) continue;
        // 지시선: 가리키는 데에서 가장 가까운 동그라미의 테두리까지
        const near = [Math.min(box[2]! - radius, Math.max(box[0]! + radius, at[0])), Math.min(box[3]! - radius, Math.max(box[1]! + radius, at[1]))] as P2;
        const l = Math.hypot(near[0] - at[0], near[1] - at[1]) || 1;
        const u: P2 = [(near[0] - at[0]) / l, (near[1] - at[1]) / l];
        const line: [P2, P2] | null = l - r - radius < (beside ? 4 : 0.8) ? null : [[at[0] + u[0] * r, at[1] + u[1] * r], [near[0] - u[0] * radius, near[1] - u[1] * radius]];
        let cost = gone + (g.drawn(wide) ? 25 : 0);
        if (line) {
          if (g.through(...line) || laid.some((b) => crossesBox(line[0], line[1], b))) cost += 200;
          cost += 60 * lines.filter((x) => meets(line, x)).length;
        }
        if (lines.some((x) => crossesBox(x[0], x[1], box))) cost += 200;
        if (!best || cost < best.cost - 1e-9) best = { box, line, cost };
      }
    }
    // 온 종이가 글로 찼을 때만: 가리키는 데 바로 위에
    const { box, line } = best ?? { box: [at[0] - w / 2, at[1] - h / 2, at[0] + w / 2, at[1] + h / 2], line: null };
    laid.push(box);
    if (line) lines.push(line);
    out.push({ balls: texts.map((text, i) => ({ text, c: [box[0]! + radius + (i % cols) * step, box[3]! - radius - Math.floor(i / cols) * step] as P2 })), line, dot: r === 0 && !tip && !beside });
  }
  return out;
}

/** 동그라미 번호들과 그 지시선(안은 희게) */
export function drawBalls(page: Page, { balls, line, dot }: Balls, r: number): void {
  const ring = (c: P2, w: number): P2[] => Array.from({ length: 24 }, (_, i): P2 => [c[0] + w * Math.cos((i * Math.PI) / 12), c[1] + w * Math.sin((i * Math.PI) / 12)]);
  if (line) {
    // 어두운 데를 지나도 보이게 흰 줄을 먼저
    page.pen(0.7, [], 0, 1);
    page.line([line[0][0] + (line[1][0] - line[0][0]) * 0.4, line[0][1] + (line[1][1] - line[0][1]) * 0.4], line[1]);
    page.pen(THIN);
    page.line(...line);
    const [[x, y], [u, v]] = line;
    const l = Math.hypot(u - x, v - y) || 1;
    const [c, s] = [(u - x) / l, (v - y) / l];
    page.fill([dot ? ring(line[0], 0.5) : [[x, y], [x + 2 * c - 0.35 * s, y + 2 * s + 0.35 * c], [x + 2 * c + 0.35 * s, y + 2 * s - 0.35 * c]]]);
  }
  for (const { c, text } of balls) {
    page.pen(0.3, [], 0, 1);
    page.fill([ring(c, r)]);
    page.pen(0.3);
    page.stroke([{ kind: 'conic', c, u: [r, 0], v: [0, r], t0: 0, t1: 2 * Math.PI }], true);
    page.text(text, c, r, { mid: true, most: 1.7 * r });
  }
  page.pen(THIN);
}
