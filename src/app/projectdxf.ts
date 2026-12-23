/**
 * 투영도(project.ts) → DXF 글(562차 — 순수, DOM 없음. 투영도 워커 조각): 한 방향, 또는 앞 · 위 · 오른쪽 셋을 자리를 맞춰 한 장에 놓는다.
 * 도면층은 보이는 선 VISIBLE, 보이는 접선 모서리 TANGENT, 숨은 선 HIDDEN(선종류 HIDDEN). 굵은 선과 가는 선의 굵기는 0.5 · 0.25 mm
 */
import type { FaceSurfacePayload } from '../facesurf';
import { reviveFaceSurfaces } from '../facesurf';
import { type DrawLayer, dxfReal, type DxfUnits, outlineDxf } from './dxf';
import { type Drawn, type Fits, type LineKind, projectView, slide, type ViewFrame } from './project';
import type { CutNames, CutPart } from './sectioncut';

/** 지금 보는 방향 하나, 또는 앞 · 위 · 오른쪽 셋(제3각법 · 제1각법) */
export type ProjectHow = 'view' | 'third' | 'first';
export interface ProjectRequest {
  id: number;
  type: 'project';
  how: ProjectHow;
  /** how가 view일 때 보는 틀 */
  frame: ViewFrame;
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
  fair: Fits;
  bent: Fits;
}
export type ProjectResponse = { id: number; type: 'progress'; done: number; total: number } | { id: number; type: 'project'; result: ProjectDone } | { id: number; type: 'error'; message: string };

const LAYERS: readonly DrawLayer[] = [
  { name: 'VISIBLE', color: 7, weight: 50 },
  { name: 'TANGENT', color: 8, weight: 25 },
  { name: 'HIDDEN', color: 8, dashed: true, weight: 25 },
];
/** 표준 뷰의 틀(코어 camera.ts VIEW_DIRS와 같은 방향): 앞은 -Y에서, 위는 +Z에서, 오른쪽은 +X에서 */
export const FRONT: ViewFrame = { X: [1, 0, 0], Y: [0, 0, 1], n: [0, -1, 0] };
export const TOP: ViewFrame = { X: [1, 0, 0], Y: [0, 1, 0], n: [0, 0, 1] };
export const RIGHT: ViewFrame = { X: [0, 1, 0], Y: [0, 0, 1], n: [1, 0, 0] };
/** 세 그림 사이의 틈(가장 큰 그림의 이만큼) */
const GAP = 0.15;

export function projectionDxf(r: Omit<ProjectRequest, 'id' | 'type'>, progress: (done: number, total: number) => void = () => undefined): ProjectDone {
  const surf = reviveFaceSurfaces(r.surfaces);
  const parts = r.parts.map(({ mesh, face, edge }): CutPart => ({ mesh, faces: r.faces[face] ?? null, edges: r.edges[edge] ?? null, ...(surf && face >= 0 ? { surf: (f: number) => surf(face, f) } : {}) }));
  const frames = r.how === 'view' ? [r.frame] : [FRONT, TOP, RIGHT];
  const views = frames.map((f, i) => projectView(parts, f, r.names, r.mm, (done, total) => progress(i * total + done, frames.length * total)));
  const [front, top, right] = views;
  const width = (v: (typeof views)[number] | undefined, k: 0 | 1): number => (v ? v.box[k + 2]! - v.box[k]! : 0);
  const gap = GAP * Math.max(...views.flatMap((v) => [width(v, 0), width(v, 1)]));
  // 위에서 본 그림은 앞에서 본 그림과 X를, 오른쪽에서 본 그림은 Z를 맞춘다(제3각법은 본 쪽에, 제1각법은 맞은편에)
  const third = r.how === 'third';
  const at: [number, number][] = [
    [0, 0],
    [0, front && top ? (third ? front.box[3] + gap - top.box[1] : front.box[1] - gap - top.box[3]) : 0],
    [front && right ? (third ? front.box[2] + gap - right.box[0] : front.box[0] - gap - right.box[2]) : 0, 0],
  ];
  const lo = [0, 1].map((k) => Math.min(...views.map((v, i) => (v ? v.box[k]! + at[i]![k]! : Infinity)))) as [number, number];
  const hi = [0, 1].map((k) => Math.max(...views.map((v, i) => (v ? v.box[k + 2]! + at[i]![k]! : -Infinity)))) as [number, number];
  const lines: ProjectDone['lines'] = [0, 0, 0];
  const loops: { segs: Drawn['seg'][]; hole: false; layer: string }[] = [];
  const both = (k: 'fair' | 'bent'): Fits => ({ n: views.reduce((s, v) => s + (v?.[k].n ?? 0), 0), sag: Math.max(0, ...views.map((v) => v?.[k].sag ?? 0)) });
  // 숨은 선부터 적는다: 뒤에 적은 것이 위에 그려진다
  for (const kind of [2, 1, 0] satisfies LineKind[])
    views.forEach((v, i) => {
      for (const x of v?.list ?? []) {
        if (x.kind !== kind) continue;
        lines[kind]++;
        loops.push({ segs: [slide(x.seg, at[i]![0] - lo[0], at[i]![1] - lo[1])], hole: false, layer: LAYERS[kind]!.name });
      }
    });
  const [fair, bent] = [both('fair'), both('bent')];
  if (!loops.length) return { text: null, size: [0, 0], lines, fair, bent };
  const size: [number, number] = [hi[0] - lo[0], hi[1] - lo[1]];
  const unit = r.units === 'inch' ? ' in' : r.units === 'unknown' ? '' : ` ${r.units}`;
  const fits = ([['cubic splines', fair], ['polylines', bent]] as const).filter(([, f]) => f.n).map(([how, f]) => `; ${f.n} curve(s) written as ${how}, max deviation ${dxfReal(f.sag, 6)}${unit}`);
  return { text: outlineDxf({ loops, size }, r.units, `OpenCAD STEP projection: ${r.how === 'view' ? 'one view' : `front, top, right (${r.how}-angle)`}${fits.join('')}`, LAYERS), size, lines, fair, bent };
}
