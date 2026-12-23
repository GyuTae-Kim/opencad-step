/**
 * 투영도(project.ts) → DXF 글(562차 — 순수, DOM 없음. 투영도 워커 조각): 한 방향, 또는 앞 · 위 · 오른쪽 셋을 자리를 맞춰 한 장에 놓는다. 563차: 단면 평면을 정면으로 본 단면도(자른 윤곽 SECTION + 뒤에 보이는 선)
 * 도면층은 보이는 선 VISIBLE, 보이는 접선 모서리 TANGENT, 숨은 선 HIDDEN(선종류 HIDDEN). 굵은 선과 가는 선의 굵기는 0.5 · 0.25 mm
 * 563차: 고르면 중심선(centers.ts — CENTER)과 그림마다 가로 · 세로 전체 치수(dims.ts — DIMENSIONS)를 더한다. 고르지 않으면 글이 562차와 바이트까지 같다
 */
import type { FaceSurfacePayload } from '../facesurf';
import { reviveFaceSurfaces } from '../facesurf';
import { centerLines } from './centers';
import { type Dim, dimBox, outside, overall, type Sides } from './dims';
import { DIM_LAYER, type DrawLayer, dxfReal, type DxfUnits, outlineDxf } from './dxf';
import { extremes, type P2 } from './outline';
import { type Drawn, type Fits, type LineKind, projectView, slide, type ViewFrame } from './project';
import { boxOf, cutBodies, type CutNames, type CutPart } from './sectioncut';

/** 지금 보는 방향 하나, 앞 · 위 · 오른쪽 셋(제3각법 · 제1각법), 또는 단면 평면에서 본 단면도 */
export type ProjectHow = 'view' | 'third' | 'first' | 'section';
export interface ProjectRequest {
  id: number;
  type: 'project';
  how: ProjectHow;
  /** 중심선과 전체 치수를 넣는다(563차) */
  notes?: boolean;
  /** how가 view일 때 보는 틀 */
  frame: ViewFrame;
  /** how가 section일 때 단면 평면(normal 쪽을 잘라 낸다) */
  plane?: { normal: readonly number[]; offset: number };
  units: DxfUnits;
  /** 1 mm가 장면 단위로 얼마인지 */
  mm: number;
  /** 보이는 그물과 면 표 · 모서리 표 번호(없으면 -1) */
  parts: { mesh: CutPart['mesh']; face: number; edge: number }[];
  faces: Record<number, NonNullable<CutPart['faces']>>;
  edges: Record<number, NonNullable<CutPart['edges']>>;
  names: CutNames;
  surfaces: FaceSurfacePayload | null;
}
export interface ProjectDone {
  /** 그릴 선이 없으면 null */
  text: string | null;
  size: [number, number];
  /** 보이는 선 · 접선 모서리 · 숨은 선의 수 */
  lines: [number, number, number];
  /** 넣은 중심선 · 치수의 수(넣지 않았으면 없음) */
  notes?: [centers: number, dims: number];
  /** 단면도: 잘린 부품 · 바깥 윤곽 · 구멍 · 닫히지 않은 윤곽의 수와 가장 큰 틈 */
  cut?: { parts: number; outer: number; holes: number; open: number; gap: number };
  fair: Fits;
  bent: Fits;
}
export type ProjectResponse = { id: number; type: 'progress'; done: number; total: number } | { id: number; type: 'project'; result: ProjectDone } | { id: number; type: 'error'; message: string };

const LAYERS: readonly DrawLayer[] = [
  { name: 'VISIBLE', color: 7, weight: 50 },
  { name: 'TANGENT', color: 8, weight: 25 },
  { name: 'HIDDEN', color: 8, dashed: true, weight: 25 },
];
/** 단면도의 층: 숨은 선이 없고, 자른 윤곽은 가장 굵게 맨 위에 */
const SECTION = 'SECTION';
const SECTION_LAYERS: readonly DrawLayer[] = [LAYERS[0]!, LAYERS[1]!, { name: SECTION, color: 7, weight: 70 }];
/** 중심선과 치수를 넣을 때 더하는 층. 중심선은 맨 아래에 그린다 */
const NOTE_LAYERS: readonly DrawLayer[] = [
  { name: 'CENTER', color: 1, dashed: 'CENTER', weight: 25 },
  { name: DIM_LAYER, color: 7, weight: 25 },
];
/** 용지(A3 · ANSI A — dxf.ts의 배치 용지)에 맞춰 뽑을 때 중심선이 끝에서 더 나가는 길이(mm) */
const OVER = 3;
/** 치수 글의 소수 자릿수(0.01 mm 안팎) */
const DECIMALS: Record<DxfUnits, number> = { mm: 2, inch: 3, m: 5, unknown: 3 };
/** 치수를 놓는 쪽(앞 · 위 · 오른쪽 차례): 세 그림의 바깥쪽이라 그림 사이에 놓이지 않는다. 글자가 보조선 사이에 들지 않아 나갈 때도 이웃 그림과 다른 치수를 피한다 */
const SIDES: Record<ProjectHow, readonly Sides[]> = {
  view: [{ h: -1, v: -1, hOut: -1, vOut: 1 }],
  section: [{ h: -1, v: -1, hOut: -1, vOut: 1 }],
  third: [{ h: -1, v: -1, hOut: -1, vOut: 1 }, { h: 1, v: -1, hOut: 1, vOut: 1 }, { h: -1, v: 1, hOut: 1, vOut: 1 }],
  first: [{ h: 1, v: 1, hOut: 1, vOut: -1 }, { h: -1, v: 1, hOut: -1, vOut: -1 }, { h: 1, v: -1, hOut: -1, vOut: -1 }],
};
/** 표준 뷰의 틀(코어 camera.ts VIEW_DIRS와 같은 방향): 앞은 -Y에서, 위는 +Z에서, 오른쪽은 +X에서 */
export const FRONT: ViewFrame = { X: [1, 0, 0], Y: [0, 0, 1], n: [0, -1, 0] };
export const TOP: ViewFrame = { X: [1, 0, 0], Y: [0, 1, 0], n: [0, 0, 1] };
export const RIGHT: ViewFrame = { X: [0, 1, 0], Y: [0, 0, 1], n: [1, 0, 0] };
/** 세 그림 사이의 틈(가장 큰 그림의 이만큼) */
const GAP = 0.15;

export function projectionDxf(r: Omit<ProjectRequest, 'id' | 'type'>, progress: (done: number, total: number) => void = () => undefined): ProjectDone {
  const surf = reviveFaceSurfaces(r.surfaces);
  const parts = r.parts.map(({ mesh, face, edge }): CutPart => ({ mesh, faces: r.faces[face] ?? null, edges: r.edges[edge] ?? null, ...(surf && face >= 0 ? { surf: (f: number) => surf(face, f) } : {}) }));
  const cut = r.how === 'section' ? cutBodies(parts, r.plane!, r.names, r.mm) : null;
  if (cut && !cut.bodies.length) return { text: null, size: [0, 0], lines: [0, 0, 0], fair: { n: 0, sag: 0 }, bent: { n: 0, sag: 0 } };
  const frames = cut ? [cut] : r.how === 'view' ? [r.frame] : [FRONT, TOP, RIGHT];
  const sliced = cut ? { depth: cut.offset, bodies: cut.bodies } : undefined;
  const edges = cut?.bodies.flatMap((x) => x.loops) ?? [];
  const joined = (list: readonly Fits[]): Fits => ({ n: list.reduce((n, f) => n + f.n, 0), sag: list.reduce((m, f) => Math.max(m, f.sag), 0) });
  const views = frames.map((f, i) => {
    const v = projectView(parts, f, r.names, r.mm, (done, total) => progress(i * total + done, frames.length * total), sliced);
    if (!cut) return v;
    const b = boxOf([...edges.flatMap((x) => x.segs), ...(v?.list ?? []).map((x) => x.seg)]);
    return { list: v?.list ?? [], seen: v?.seen, box: b, fair: joined([...cut.bodies.map((x) => x.fair), ...(v ? [v.fair] : [])]), bent: joined([...cut.bodies.map((x) => x.bent), ...(v ? [v.bent] : [])]) };
  });
  const [front, top, right] = views;
  const width = (v: (typeof views)[number] | undefined, k: 0 | 1): number => (v ? v.box[k + 2]! - v.box[k]! : 0);
  let gap = GAP * Math.max(...views.flatMap((v) => [width(v, 0), width(v, 1)]));
  // 위에서 본 그림은 앞에서 본 그림과 X를, 오른쪽에서 본 그림은 Z를 맞춘다(제3각법은 본 쪽에, 제1각법은 맞은편에)
  const third = r.how === 'third';
  const place = (): [number, number][] => [
    [0, 0],
    [0, front && top ? (third ? front.box[3] + gap - top.box[1] : front.box[1] - gap - top.box[3]) : 0],
    [front && right ? (third ? front.box[2] + gap - right.box[0] : front.box[0] - gap - right.box[2]) : 0, 0],
  ];
  let at = place();
  const ends = (): [P2, P2] => [
    [0, 1].map((k) => Math.min(...views.map((v, i) => (v ? v.box[k]! + at[i]![k]! : Infinity)))) as P2,
    [0, 1].map((k) => Math.max(...views.map((v, i) => (v ? v.box[k + 2]! + at[i]![k]! : -Infinity)))) as P2,
  ];
  let [lo, hi] = ends();
  const lines: ProjectDone['lines'] = [0, 0, 0];
  const loops: { segs: Drawn['seg'][]; hole: false; layer: string; open?: true; whole?: true }[] = [];
  const [fair, bent] = (['fair', 'bent'] as const).map((k) => joined(views.flatMap((v) => v?.[k] ?? []))) as [Fits, Fits];
  const dims: Dim[] = [];
  let [scale, centers] = [1, 0];
  const dec = DECIMALS[r.units];
  /** 그림들의 크기(치수까지 넣은 도면의 크기가 아니다) */
  let size: P2 = [hi[0] - lo[0], hi[1] - lo[1]];
  if (r.notes && views.some((v) => v)) {
    const inch = r.units === 'inch';
    // 용지에 맞춰 뽑을 때 치수 글자와 중심선이 읽히는 크기가 되게(유효 숫자 둘)
    scale = Number(Math.max(size[0] / (inch ? 11 : 420), size[1] / (inch ? 8.5 : 297)).toPrecision(2)) || 1;
    const paper = inch ? scale / 25 : scale;
    // 앞에서 본 그림이 낮아 세로 치수의 글자가 위(아래)에서 본 그림 쪽으로 나가면 그 글자와 그쪽 화살촉이 들 만큼 벌린다
    if (front && top) gap = Math.max(gap, outside(width(front, 1), dec, paper) && (outside(width(front, 1), dec, paper) + 9) * paper);
    at = place();
    [lo, hi] = ends();
    size = [hi[0] - lo[0], hi[1] - lo[1]];
    const known = new Map();
    const layer = NOTE_LAYERS[0]!.name;
    views.forEach((v, i) => {
      if (!v) return;
      const segs = [...v.list.map((x) => x.seg), ...edges.flatMap((x) => x.segs)];
      const [dx, dy] = at[i]!;
      const go = (p: P2): P2 => [p[0] + dx, p[1] + dy];
      for (const [a, b] of centerLines(parts, frames[i]!, r.names, OVER * paper, segs, v.box, known, cut ? { depth: cut.offset, seen: v.seen ?? (() => false) } : undefined)) {
        loops.push({ segs: [{ kind: 'line', a: go(a), b: go(b) }], hole: false, layer });
        centers++;
      }
      dims.push(...overall(segs.flatMap(extremes).map(go), v.box.map((w, k) => w + at[i]![k % 2]!), SIDES[r.how][i]!, paper, dec));
    });
    for (const p of [...dims.flatMap((d) => dimBox(d, paper)), ...loops.flatMap((l) => l.segs.flatMap(extremes))])
      for (const k of [0, 1] as const) {
        lo[k] = Math.min(lo[k], p[k]);
        hi[k] = Math.max(hi[k], p[k]);
      }
    for (const l of loops) l.segs = l.segs.map((x) => slide(x, -lo[0], -lo[1]));
    for (const d of dims) moveDim(d, -lo[0], -lo[1]);
  }
  // 숨은 선부터 적는다: 뒤에 적은 것이 위에 그려진다
  for (const kind of [2, 1, 0] satisfies LineKind[])
    views.forEach((v, i) => {
      for (const x of v?.list ?? []) {
        if (x.kind !== kind) continue;
        lines[kind]++;
        loops.push({ segs: [slide(x.seg, at[i]![0] - lo[0], at[i]![1] - lo[1])], hole: false, layer: LAYERS[kind]!.name });
      }
    });
  for (const { segs, open } of edges) loops.push({ segs: segs.map((x) => slide(x, -lo[0], -lo[1])), hole: false, layer: SECTION, whole: true, ...(open ? { open } : {}) });
  if (!loops.length) return { text: null, size: [0, 0], lines, fair, bent };
  const sheet: P2 = [hi[0] - lo[0], hi[1] - lo[1]];
  const unit = r.units === 'inch' ? ' in' : r.units === 'unknown' ? '' : ` ${r.units}`;
  const fits = ([['cubic splines', fair], ['polylines', bent]] as const).filter(([, f]) => f.n).map(([how, f]) => `; ${f.n} curve(s) written as ${how}, max deviation ${dxfReal(f.sag, 6)}${unit}`);
  const what = cut ? 'section view' : r.how === 'view' ? 'one view' : `front, top, right (${r.how}-angle)`;
  const layers = cut ? SECTION_LAYERS : LAYERS;
  return {
    text: outlineDxf({ loops, size: sheet }, r.units, `OpenCAD STEP projection: ${what}${fits.join('')}`, r.notes ? [...layers, ...NOTE_LAYERS] : layers, r.notes ? { list: dims, scale, dec } : undefined),
    size,
    lines,
    ...(r.notes ? { notes: [centers, dims.length] as [number, number] } : {}),
    ...(cut ? { cut: { parts: cut.bodies.length, outer: edges.filter((x) => !x.hole).length, holes: edges.filter((x) => x.hole).length, open: edges.filter((x) => x.open).length, gap: cut.bodies.reduce((m, x) => Math.max(m, x.gap), 0) } } : {}),
    fair,
    bent,
  };
}
function moveDim(d: Dim, dx: number, dy: number): void {
  const go = (p: P2): P2 => [p[0] + dx, p[1] + dy];
  [d.a, d.b, d.at, d.mid] = [d.a, d.b, d.at, d.mid].map(go) as [P2, P2, P2, P2];
  d.lines = d.lines.map(([a, b]) => [go(a), go(b)]);
  d.tips = d.tips.map(([a, b, c]) => [go(a), go(b), go(c)]);
}
