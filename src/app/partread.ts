/**
 * 검사표의 그림 쪽(598차 — 순수, DOM 없음. 투영도 워커 조각): 부품에서 잴 것(전체 치수 · 구멍)을 도면과 같은 셈으로 읽고, 고른 것의 번호를 도면에 붙인다.
 *
 * - 값은 도면이 적는 것 그대로다: 전체 치수는 세 그림의 상자, 구멍의 자리와 꼬리표는 구멍 표(holesheet.ts)의 것. 따로 셈하지 않으므로 검사표와 도면의 수가 갈리지 않는다
 * - 번호는 도면을 다 놓은 뒤에 남은 자리를 찾아 붙인다(balloon.ts). 그림 · 축척 · 치수의 자리는 번호를 붙여도 그대로다
 * - 어느 그림에 붙일지: 구멍은 정면으로 보이는 그림의 테두리, 축은 옆에서 본 그림의 겉 선, 평평한 면은 가려지지 않고 정면으로 보이면 그 면 위의 점, 아니면 옆에서 본 그림에서 선으로 보이는 데
 */
import type { V3 } from '../math';
import { drawBalls, type Ground, type Pin, seatBalls } from './balloon';
import { dimBox } from './dims';
import { ART, Field, LEADER, trail, wordBox, WRITING } from './holesheet';
import type { Mark, PartRead, ReadSeat } from './inspectask';
import type { P2 } from './outline';
import { type Page, textWide } from './pdf';
import type { ViewFrame } from './project';
import { type Arranged, gather, type Gathered, type Job } from './projectdxf';

/** 동그라미의 반지름(종이 mm) */
export const BALL = 2.3;
const dot = (a: readonly number[], b: readonly number[]): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const FLAT = 1e-6;
/** 돌린 그림의 점 → 제 좌표 */
const back = (rows: readonly V3[] | null, p: readonly number[]): V3 => (rows ? ([0, 1, 2].map((k) => rows.reduce((n, r, i) => n + r[k]! * p[i]!, 0)) as V3) : [p[0]!, p[1]!, p[2]!]);
const onto = (rows: readonly V3[] | null, p: V3): V3 => (rows ? (rows.map((r) => dot(r, p)) as V3) : p);

/** r은 돌린 부품(partdraw.ts), rows는 그 돌림 */
export function readPart(r: Job, rows: readonly V3[] | null, deg: number, progress?: (done: number, total: number) => void): PartRead | null {
  const g = gather({ ...r, how: 'third', notes: false, inside: false }, progress);
  if (!g || !g.views[0] || !g.views[1]) return null;
  const [front, top] = [g.views[0].box, g.views[1].box];
  const [x0, x1, y0, y1, z0, z1] = [front[0], front[2], top[1], top[3], front[1], front[3]];
  const spans = ([[[x0, y0, z0], [x1, y0, z0]], [[x1, y0, z0], [x1, y1, z0]], [[x0, y0, z0], [x0, y0, z1]]] as [V3, V3][]).map(([a, b]): [V3, V3] => [back(rows, a), back(rows, b)]);
  const seen = new Map<string, [number, number]>();
  for (const { i, box, spots } of g.sheets) if (i < g.base) for (const { tag, at } of spots) if (!seen.has(tag)) seen.set(tag, [at[0] - box[0]!, at[1] - box[1]!]);
  const body = new Map(r.parts.map((p, i) => [p.mesh.id, i]));
  return {
    size: [x1 - x0, y1 - y0, z1 - z0],
    spans,
    holes: (g.table?.parts ?? []).flatMap((p) => p.rows.map(({ tag, hole: { d, depth, through, approx, steps, bottom, overlaps, meets }, seats, faces }) => ({
      tag, hole: { d, depth, through, approx, steps, meets, ...(bottom ? { bottom } : {}), ...(overlaps ? { overlaps } : {}) },
      seats: seats.map((s, i): ReadSeat => {
        const name = `${tag}${i + 1}`;
        const xy = seen.get(name);
        return { tag: name, at: back(rows, s.at[0]!), out: back(rows, s.out), r: s.r[0]!, ...(xy ? { xy } : {}) };
      }),
      faces: [...faces].map(([id, l]): [number, number[]] => [body.get(id)!, l]),
    }))),
    turned: deg,
    unread: g.table?.unread ?? 0,
  };
}

/** 그 점이 보는 쪽의 다른 면에 가렸는지(점이 놓인 면은 빼고) */
function hidden(g: Gathered, f: ViewFrame, p: V3): boolean {
  const [x, y, z] = [dot(p, f.X), dot(p, f.Y), dot(p, f.n)];
  const near = 1e-5 * g.views.reduce((m, v) => (v ? Math.max(m, Math.hypot(v.box[2] - v.box[0], v.box[3] - v.box[1])) : m), 1e-9);
  for (const { mesh } of g.parts) {
    const { positions: P, indices: I } = mesh;
    const M = mesh.matrix ?? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    const o = mesh.origin ?? [0, 0, 0];
    /** 세 축마다 그물 좌표에 곱할 것 */
    const [X, Y, Z] = [f.X, f.Y, f.n].map((d) => [0, 1, 2, 3].map((k) => M[4 * k]! * d[0] + M[4 * k + 1]! * d[1] + M[4 * k + 2]! * d[2])) as [number[], number[], number[]];
    const n = I ? I.length : P.length / 3;
    const to = (d: number[], i: number): number => d[0]! * (P[i]! + o[0]!) + d[1]! * (P[i + 1]! + o[1]!) + d[2]! * (P[i + 2]! + o[2]!) + d[3]!;
    for (let t = 0; t < n; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => 3 * (I ? I[t + k]! : t + k)) as [number, number, number];
      const [ax, ay, bx, by, cx, cy] = [to(X, a) - x, to(Y, a) - y, to(X, b) - x, to(Y, b) - y, to(X, c) - x, to(Y, c) - y];
      const [u, v, w] = [bx * cy - by * cx, cx * ay - cy * ax, ax * by - ay * bx];
      if ((u < 0 || v < 0 || w < 0) && (u > 0 || v > 0 || w > 0)) continue;
      const all = u + v + w;
      if (Math.abs(all) < 1e-12) continue;
      if ((u * to(Z, a) + v * to(Z, b) + w * to(Z, c)) / all > z + near) return true;
    }
  }
  return false;
}

/** 그림마다 가로 · 세로가 어느 축인지(앞 · 위 · 오른쪽)와, 축마다 번호를 붙일 그림의 차례 */
const AXES = [[0, 2], [0, 1], [1, 2]] as const;
const FIRST = [[0, 1], [1, 2], [0, 2]] as const;

/** 다 그린 쪽에 번호를 붙인다. go는 도면의 좌표 → 종이, k는 그 배율. 붙인 것들의 상자를 돌려준다(등각 그림이 비켜 놓이게) */
export function markPart(marks: readonly Mark[], rows: readonly V3[] | null, { g, d, loops, go, k, page, room }: { g: Gathered; d: Arranged; loops: Arranged['loops']; go: (p: P2) => P2; k: number; page: Page; room: Ground['room'] }): number[][] {
  const seat = (i: number, p: V3): P2 => go([dot(p, g.frames[i]!.X) + d.at[i]![0] - d.lo[0], dot(p, g.frames[i]!.Y) + d.at[i]![1] - d.lo[1]]);
  const three = Array.from({ length: g.base }, (_, i) => i).filter((i) => g.views[i]);
  const texts = d.dims.map((x) => dimBox(x, d.paper, textWide).slice(-2));
  const pinOf = (m: Mark): Pin => {
    if (m.axis !== undefined) {
      const { axis } = m;
      const hits = FIRST[axis].flatMap((i) => {
        const v = g.views[i];
        if (!v) return [];
        const box = v.box.map((w, q) => w + d.at[i]![q % 2]! - d.lo[q % 2]!);
        const near = 1e-6 * Math.hypot(box[2]! - box[0]!, box[3]! - box[1]!) + 1e-9;
        return d.dims.flatMap((x, j) => (AXES[i]![x.upright ? 1 : 0] === axis && [x.a, x.b].every((p) => p[0] > box[0]! - near && p[0] < box[2]! + near && p[1] > box[1]! - near && p[1] < box[3]! + near) ? [j] : []));
      });
      const j = hits[0];
      if (j !== undefined) {
        const [a, b] = texts[j]!.map(go) as [P2, P2];
        // 글의 끝에 바로 붙인다
        return { at: d.dims[j]!.upright ? [(a[0] + b[0]) / 2, Math.max(a[1], b[1]) + 0.4] : [Math.max(a[0], b[0]) + 0.4, (a[1] + b[1]) / 2], texts: m.texts, beside: true };
      }
      return { at: go([0, 0]), texts: m.texts };
    }
    const at = onto(rows, m.at);
    const n = m.n && onto(rows, m.n);
    if (!n) return { at: seat(three.find((i) => !hidden(g, g.frames[i]!, at)) ?? three[0]!, at), texts: m.texts };
    const facing = (i: number): number => dot(n, g.frames[i]!.n);
    const side = three.filter((i) => Math.abs(facing(i)) < 1e-4);
    if (m.r) {
      const end = three.filter((i) => Math.abs(Math.abs(facing(i)) - 1) < FLAT);
      if (end.length && !(m.shaft && side.length)) return { at: seat(end[0]!, at), r: m.r * k, texts: m.texts };
      if (m.shaft && side.length) {
        const { n: e } = g.frames[side[0]!]!;
        const u: V3 = [n[1] * e[2] - n[2] * e[1], n[2] * e[0] - n[0] * e[2], n[0] * e[1] - n[1] * e[0]];
        return { at: seat(side[0]!, [at[0] + u[0] * m.r, at[1] + u[1] * m.r, at[2] + u[2] * m.r]), texts: m.texts, tip: true };
      }
      return { at: seat(side[0] ?? three[0]!, at), texts: m.texts };
    }
    const open = three.find((i) => facing(i) > 1e-3 && !hidden(g, g.frames[i]!, at));
    if (open !== undefined) return { at: seat(open, at), texts: m.texts };
    return side.length ? { at: seat(side[0]!, at), texts: m.texts, tip: true } : { at: seat(three[0]!, at), texts: m.texts };
  };
  // ── 이미 그린 것 ──
  const field = new Field(0.5);
  for (const { segs } of loops)
    for (const s of segs) {
      const pts = trail(s, field.cell * 2 / k).map(go);
      for (let i = 1; i < pts.length; i++) field.line(pts[i - 1]!, pts[i]!, ART);
    }
  for (const x of [...d.dims, ...d.across]) for (const [a, b] of x.lines) field.line(go(a), go(b), ART);
  const words = [
    ...[...d.dims, ...d.across].map((x) => dimBox(x, d.paper, textWide).slice(x.lines.length * 2 + x.tips.length * 3)),
    ...[...d.names, ...(d.sheet?.words ?? []), ...(d.rev?.words ?? [])].map((w) => wordBox({ ...w, wide: w.wide ?? textWide(w.text.replaceAll('%%c', 'Ø').replaceAll('%%d', '°')) })),
  ].map((l) => l.map(go).reduce<number[]>((b, [x, y]) => [Math.min(b[0]!, x), Math.min(b[1]!, y), Math.max(b[2]!, x), Math.max(b[3]!, y)], [Infinity, Infinity, -Infinity, -Infinity]));
  for (const w of words) field.fill(w, WRITING);
  const crossed = (b: readonly number[], mask: number): boolean => {
    for (let y = b[1]!; ; y = Math.min(b[3]!, y + field.cell)) {
      if (field.hits([b[0]!, y], [b[2]!, y], mask)) return true;
      if (y >= b[3]!) return false;
    }
  };
  const balls = seatBalls(marks.map(pinOf), { room, drawn: (b) => crossed(b, ART | LEADER), written: (b) => crossed(b, WRITING), through: (a, b) => field.hits(a, b, WRITING) }, BALL);
  for (const b of balls) drawBalls(page, b, BALL);
  return balls.flatMap((b) => [...b.balls.map(({ c }) => [c[0] - BALL, c[1] - BALL, c[0] + BALL, c[1] + BALL]), ...(b.line ? [[Math.min(b.line[0][0], b.line[1][0]), Math.min(b.line[0][1], b.line[1][1]), Math.max(b.line[0][0], b.line[1][0]), Math.max(b.line[0][1], b.line[1][1])]] : [])]);
}
