/**
 * 부품 도면 한 벌의 그림(590차 — 순수, DOM 없음. 투영도 워커 조각): 부품 하나의 세 그림 · 전체 치수 · 구멍 표를 투영도 PDF와 같은 셈(projectpdf.ts projectionPages)으로 그리고, 남은 자리에 등각 그림을 더한다.
 * 표제란과 부품표는 화면 쪽(setpaper.ts)이 화면 언어로 적으므로 여기서는 그림의 명령만 돌려준다. 화면 쪽은 부품을 하나씩 물어, 도중에 멈추면 그때까지 받은 것으로 파일을 만든다
 *
 * - 부품은 제 좌표로 그린다(그 자리에서 떼어 내는 것은 화면 쪽 — drawset.ts). 제 좌표축과 나란한 면이나 축이 거의 없으면(조립에 놓인 채로 그린 부품) 가장 넓은 면이 그림과 나란하게, 가장 조금 돌린다
 * - 등각 그림은 앞 · 오른쪽 · 위에서 본 보이는 선이다. 세 그림과 같은 축척이고, 자리가 모자라면 드는 데까지 줄인다. 너무 작아지면 넣지 않는다
 */
import { shapeKind } from '../facekind';
import type { FaceSurfacePayload } from '../facesurf';
import { Near } from './centers';
import type { WasAsk } from './changes';
import type { Mark, PartRead } from './inspectask';
import { roomFor } from './closeup';
import { straightened } from './cutsheet';
import { type P2, zoom } from './outline';
import { areaOf, type SheetUsed } from './paper';
import { markPart, readPart } from './partread';
import { Page } from './pdf';
import { HIDDEN, projectView, TANGENT, type ViewFrame } from './project';
import { type Job, type ProjectDone, projectionDxf } from './projectdxf';
import { type Lettering, lettering, projectionPages } from './projectpdf';

/** 부품 하나를 그려 달라는 말. 곡면의 식은 먼저 한 번만 보낸다(surfaces) */
/** 앞 판의 것(was — 595차)은 그 곡면의 식을 뺀 것 */
export type PartAsk = { id: number; type: 'part'; job: Omit<Job, 'surfaces' | 'was'> & { was?: Omit<WasAsk, 'surfaces'> }; marks?: readonly Mark[] };
/** 검사표에 적을 것을 부품에서 읽는다(598차) */
export type ReadAsk = { id: number; type: 'read'; job: PartAsk['job'] };
export type ReadAnswer = { id: number; type: 'read'; result: PartRead | null };
export type SurfaceAsk = { id: number; type: 'surfaces'; surfaces: FaceSurfacePayload | null; was?: FaceSurfacePayload | null };
export type PartAnswer = { id: number; type: 'part'; result: PartDrawn };
/** 그린 부품 하나 */
export interface PartDrawn {
  /** PDF: 쪽마다의 명령(종이 mm). 그릴 선이 없으면 빈 목록 */
  pages: string[];
  /** DXF 글(PDF면 null) */
  text: string | null;
  sheet?: SheetUsed;
  holes?: ProjectDone['holes'];
  /** 스스로 넣은 단면과 상세 그림(594차 — 부탁했을 때만) */
  inside?: ProjectDone['inside'];
  /** 앞 판과 달라진 것(595차) */
  revised?: ProjectDone['revised'];
  /** 제 좌표축에서 돌린 각(도). 돌리지 않았으면 0 */
  turned: number;
  /** 등각 그림을 넣었는지 */
  iso: boolean;
}

type V3 = [number, number, number];
const dot = (a: readonly number[], b: readonly number[]): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const cross = (a: readonly number[], b: readonly number[]): V3 => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
const unit = (a: readonly number[]): V3 => {
  const l = Math.hypot(a[0]!, a[1]!, a[2]!) || 1;
  return [a[0]! / l, a[1]! / l, a[2]! / l];
};
/** 나란하거나 직각으로 볼 각(라디안) */
const PARALLEL = 1e-4;
/** 방향이 있는 면(평면의 수직 · 원기둥과 원뿔의 축) 가운데 제 축과 나란한 것이 이보다 적고, 다른 한 방향이 그 세 배가 넘어야 돌린다 */
const FEW = 0.1;

/** 앞 · 오른쪽 · 위에서 본 등각 방향 */
const ISO: ViewFrame = { X: [Math.SQRT1_2, Math.SQRT1_2, 0], Y: [-1 / Math.sqrt(6), 1 / Math.sqrt(6), 2 / Math.sqrt(6)], n: [1 / Math.sqrt(3), -1 / Math.sqrt(3), 1 / Math.sqrt(3)] };

/** 부품의 면들이 놓인 방향마다의 넓이(부호 없는 방향) */
function directions({ parts, faces, names }: Pick<Job, 'parts' | 'faces' | 'names'>): { d: V3; w: number }[] {
  const out: { d: V3; w: number }[] = [];
  // 면마다 방향이 다른 부품에서도 일의 양이 면의 수에 비례하게, 부호가 없는 두 값으로 찾는다
  const table = new Near<{ d: V3; w: number }>(1e-3);
  for (const { mesh, face } of parts) {
    const T = faces[face];
    if (!T) continue;
    const { positions: P, indices: I } = mesh;
    const M = mesh.matrix ?? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    const go = (v: readonly number[]): V3 => [0, 1, 2].map((k) => M[k]! * v[0]! + M[k + 4]! * v[1]! + M[k + 8]! * v[2]!) as V3;
    for (let f = 0; f < T.kinds.length; f++) {
      const kind = shapeKind(T, f, names.faces);
      if (kind !== 'plane' && kind !== 'cylinder' && kind !== 'cone') continue;
      let w = 0;
      for (let t = T.triStart[f]!; t < T.triStart[f + 1]!; t++) {
        const [a, b, c] = [0, 1, 2].map((k) => {
          const i = (I ? I[t * 3 + k]! : t * 3 + k) * 3;
          return [P[i]!, P[i + 1]!, P[i + 2]!];
        }) as [number[], number[], number[]];
        const n = cross(b.map((v, k) => v - a[k]!), c.map((v, k) => v - a[k]!));
        w += Math.hypot(n[0], n[1], n[2]);
      }
      const d = unit(go([T.params[f * 8 + 2]!, T.params[f * 8 + 3]!, T.params[f * 8 + 4]!]));
      if (!w || !d.some((v) => v)) continue;
      const [x, y] = [0.53 * d[0] * d[0] + 0.31 * d[0] * d[1] + 0.17 * d[1] * d[2], 0.47 * d[1] * d[1] + 0.23 * d[2] * d[0] - 0.13 * d[0] * d[1]];
      const had = table.find(x, y, (v) => Math.abs(dot(v.d, d)) > 1 - PARALLEL * PARALLEL);
      if (had) had.w += w;
      else out.push(table.add(x, y, { d, w }));
    }
  }
  return out;
}
/** 제 좌표축이 면과 비스듬한 부품을 돌릴 행렬(줄마다 그림의 X · Y · Z가 될 방향)과 돌린 각(도). 돌릴 것이 없으면 null */
export function squared(r: Pick<Job, 'parts' | 'faces' | 'names'>): { rows: [V3, V3, V3]; deg: number } | null {
  const all = directions(r);
  const total = all.reduce((n, x) => n + x.w, 0);
  const own = all.reduce((n, x) => n + (x.d.some((v) => Math.abs(v) > 1 - PARALLEL * PARALLEL) ? x.w : 0), 0);
  const main = all.reduce((m, x) => (x.w > m.w * (1 + 1e-6) ? x : m), { d: [0, 0, 1] as V3, w: 0 });
  if (own >= FEW * total || main.w <= 3 * own) return null;
  const a = main.d;
  const beside = all.reduce((m, x) => (Math.abs(dot(x.d, a)) < PARALLEL && x.w > m.w * (1 + 1e-6) ? x : m), { d: null as V3 | null, w: 0 }).d;
  // 직각인 것이 없으면(축 하나뿐인 회전체) 그 방향과 가장 직각에 가까운 제 축에서
  const axis = ([[1, 0, 0], [0, 1, 0], [0, 0, 1]] as V3[]).reduce((m, e) => (Math.abs(dot(e, a)) < Math.abs(dot(m, a)) - 1e-9 ? e : m));
  const b = unit(cross(cross(a, beside ?? axis), a));
  const c = cross(a, b);
  // 세 방향을 어느 축에 둘지: 가장 조금 돌리는 것
  let best: { rows: [V3, V3, V3]; trace: number } | null = null;
  for (const [i, j, k] of [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]] as const)
    for (const s of [1, -1])
      for (const t of [1, -1]) {
        const f = [a, b, c];
        const [x, y] = [f[i]!.map((v) => v * s) as V3, f[j]!.map((v) => v * t) as V3];
        const z = cross(x, y);
        if (Math.abs(dot(z, f[k]!)) < 0.5) continue;
        const trace = x[0] + y[1] + z[2];
        if (!best || trace > best.trace + 1e-9) best = { rows: [x, y, z], trace };
      }
  return { rows: best!.rows, deg: (Math.acos(Math.min(1, Math.max(-1, (best!.trace - 1) / 2))) * 180) / Math.PI };
}
/** 배치에 돌림을 더한다 */
function turnedBy(rows: readonly V3[], matrix: Job['parts'][number]['mesh']['matrix']): NonNullable<typeof matrix> {
  const M = matrix ?? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  return Array.from({ length: 16 }, (_, i) => (i % 4 === 3 ? M[i]! : dot(rows[i % 4]!, [M[i - (i % 4)]!, M[i - (i % 4) + 1]!, M[i - (i % 4) + 2]!]))) as unknown as NonNullable<typeof matrix>;
}

/** 선의 굵기: 보이는 선, 접선 모서리(세 그림보다 가늘게) */
const [LINE, SOFT] = [0.3, 0.18];
/** 검사표(598차): 그 부품의 전체 치수와 구멍을 도면과 같은 셈으로 */
export function readOne(ask: PartAsk['job'], surfaces: FaceSurfacePayload | null, progress?: (done: number, total: number) => void): PartRead | null {
  const turn = squared(ask);
  const parts = turn ? ask.parts.map((p) => ({ ...p, mesh: { ...p.mesh, matrix: turnedBy(turn.rows, p.mesh.matrix) } })) : ask.parts;
  const { was: _, ...own } = ask;
  return readPart({ ...own, surfaces, parts }, turn?.rows ?? null, turn?.deg ?? 0, progress);
}
/** marks는 도면에 붙일 검사표의 번호(598차 — PDF만) */
export function drawPart(ask: PartAsk['job'], surfaces: FaceSurfacePayload | null, progress?: (done: number, total: number) => void, wasSurfaces: FaceSurfacePayload | null = null, marks: readonly Mark[] = []): PartDrawn {
  const turn = squared(ask);
  // 고른 단면의 평면도 함께 돌린다
  const cuts = turn && ask.cuts && straightened(ask.cuts).map((c) => ({ ...c, normal: turn.rows.map((v) => dot(v, c.normal)) }));
  const turnedParts = (l: Job['parts']): Job['parts'] => (turn ? l.map((p) => ({ ...p, mesh: { ...p.mesh, matrix: turnedBy(turn.rows, p.mesh.matrix) } })) : l);
  const spun = (l: readonly (readonly V3[])[]): V3[][] => l.map((x) => x.map((p) => turn!.rows.map((v) => dot(v, p)) as V3));
  const { was, ...own } = ask;
  const r: Job = {
    ...own,
    surfaces,
    ...(cuts ? { cuts } : {}),
    parts: turnedParts(ask.parts),
    // 앞 판도 지금 부품과 함께 돌린다
    ...(was ? { was: { ...was, surfaces: wasSurfaces, parts: turnedParts(was.parts), lines: turn ? was.lines.map((l) => (l.loops ? { ...l, loops: { now: spun(l.loops.now), old: spun(l.loops.old) } } : l)) : was.lines } } : {}),
  };
  const turned = turn?.deg ?? 0;
  if (!r.sheet) {
    const { text, holes, inside, revised } = projectionDxf(r, progress);
    return { pages: [], text, turned, iso: false, ...(holes ? { holes } : {}), ...(inside ? { inside } : {}), ...(revised ? { revised } : {}) };
  }
  let iso = false;
  const more: NonNullable<Lettering['own']>['more'] = ({ g, page, paper, busy, k, d, loops, go }): void => {
    const area = areaOf(paper);
    if (marks.length) busy.push(...markPart(marks, turn?.rows ?? null, { g, d, loops, go, k, page, room: [area.x - 2, area.y - 2, area.x + area.w + 2, area.y + area.h + 2] }));
    const v = projectView(g.parts, ISO, r.names, r.mm, undefined, undefined, undefined, g.shapes);
    const list = v?.list.filter((x) => x.kind !== HIDDEN) ?? [];
    if (!v || !list.length) return;
    const [x0, y0, x1, y1] = v.box;
    const seat = roomFor(areaOf(paper), busy, [x1 - x0, y1 - y0], k);
    if (!seat) return;
    iso = true;
    const from: P2 = [seat.at[0] - ((x0 + x1) / 2) * seat.k, seat.at[1] - ((y0 + y1) / 2) * seat.k];
    for (const soft of [true, false]) {
      page.pen(soft ? SOFT : LINE, [], 0, soft ? 0.5 : 0);
      for (const x of list) if ((x.kind === TANGENT) === soft) page.stroke([zoom(x.seg, seat.k, from)]);
    }
  };
  const { pages, sheet, holes, inside, revised } = projectionPages(r, r.sheet, { ...lettering(r, r.sheet), own: { page: (p) => new Page(p.w, p.h), more } }, progress, true);
  return { pages: (pages ?? []).map((p) => p.ops()), text: null, turned, iso, ...(sheet ? { sheet } : {}), ...(holes ? { holes } : {}), ...(inside ? { inside } : {}), ...(revised ? { revised } : {}) };
}
