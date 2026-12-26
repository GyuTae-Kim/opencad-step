/**
 * 3D 강조 그리기(65차 — 뷰어 조각). 고른 것의 강조는 코어 세 길로 그린다: 항목 강조(highlight — 부품·몸체·묶음), 구간 강조(highlightRanges — B-rep 면의 삼각형·
 * 모서리의 윤곽선 구간, PMI에 이은 면·간섭 삼각형·개체 측정), 강조 선(setHighlightSegments — 고른 면 경계·모서리 선).
 * 앱(app.ts paint)은 고른 것이 바뀔 때마다 그릴 것(Hi)을 여기로 넘기고 기억한다 — 코어에는 강조를 읽는 길이 없어, 겹친 것 고르기 목록 줄을 미리 강조한 뒤
 * 목록을 닫으면 그 기억으로 되돌린다(ctxmenu.ts). 세 길을 늘 함께 정한다(전에는 앱 곳곳에서 하나씩 불렀다 — 모두 셋을 정하는 것과 같은 그림).
 */
import type { RangeSelection, Viewer3d } from 'opencad-viewer3d';
import type { EdgePick } from './edges';
import type { FacePick } from './faces';

/**
 * 고른 면 경계 색(청록 — 부품 강조색과 다르게). 495차(WCAG 1.4.11 그래픽 3:1): 옛 밝은 청록 [0.05, 0.8, 0.95]은 밝은 테마 3D 바탕(#f4f5f7)과 1.76:1이라
 * 같은 색상에서 어둡게 — 두 테마 바탕 모두 3:1 넘는 한 값(밝게 3.71·어둡게 3.68:1; 테마마다 나누지 않아 테마가 바뀌어도 다시 넘길 일 없음)
 */
const FACE_EDGE = [0, 0.54, 0.66, 1] as const;

/** 3D에 그릴 강조: 면·모서리가 있으면 그것만(구간 + 선), 아니면 항목 강조 ids와 구간 ranges */
export interface Hi {
  ids?: readonly string[] | null;
  face?: FacePick | null;
  /** 558차: 여러 면(있으면 face 대신 모두) */
  faces?: readonly FacePick[];
  edge?: EdgePick | null;
  ranges?: ReadonlyMap<string, RangeSelection> | Readonly<Record<string, RangeSelection>> | null;
  /** 566차: 앞 판과 견주기에서 지금 차이의 앞 자리(면 · 모서리를 고르지 않았을 때) */
  old?: { segs: Float32Array; origin: [number, number, number]; color: readonly [number, number, number, number]; width: number; hidden: number };
}

/** 강조를 그린다(세 길 모두 — 없는 것은 푼다) */
export function paintHi(v: Pick<Viewer3d, 'highlight' | 'highlightRanges' | 'setHighlightSegments' | 'itemLook'>, h: Hi): void {
  const faces = h.faces ?? (h.face ? [h.face] : []);
  const f = faces[0];
  const e = f ? null : h.edge;
  // 603차: 보이지 않게 둔 바디(불투명도 0 — 두께와 구배의 칠이 덮은 것)는 강조하지 않는다. 코어가 보이지 않는 굵은 윤곽선을 깊이에 먼저 적어, 같은 자리에 놓인 칠의 모서리 선이 토막마다 반씩 빠졌다
  const lit = !f && !e ? h.ids?.filter((id) => v.itemLook(id)?.opacity !== 0) : null;
  v.highlight(lit?.length ? lit : null);
  const of: Record<string, { start: number; count: number }[]> = {};
  for (const x of faces) (of[x.meshId] ??= []).push({ start: x.triStart, count: x.triangles });
  v.highlightRanges(f ? of : e ? { [e.meshId]: { edges: [{ start: e.segStart, count: e.segCount }] } } : (h.ranges ?? null));
  if (f) {
    const { segs, origin } = faces.length > 1 ? rims(faces) : { segs: f.boundary, origin: f.boundaryOrigin };
    v.setHighlightSegments(segs, { width: 3.5, hidden: 0.3, color: FACE_EDGE, ...(origin ? { origin } : {}) });
  } else if (e) v.setHighlightSegments(e.segs, { width: 4, hidden: 0.3, color: FACE_EDGE, origin: e.segOrigin });
  else if (h.old) v.setHighlightSegments(h.old.segs, h.old);
  else v.setHighlightSegments(null);
}

/** 여러 면의 경계 선을 첫 면의 원점 기준 한 벌로 */
function rims(faces: readonly FacePick[]): { segs: Float32Array; origin: [number, number, number] } {
  const origin = faces[0]!.boundaryOrigin ?? [0, 0, 0];
  const segs = new Float32Array(faces.reduce((n, f) => n + f.boundary.length, 0));
  let at = 0;
  for (const f of faces) for (let i = 0; i < f.boundary.length; i++) segs[at++] = f.boundary[i]! + (f.boundaryOrigin?.[i % 3] ?? 0) - origin[i % 3]!;
  return { segs, origin };
}
