/** 바디 하나를 워커가 읽는 꼴로(596차 moldview.ts에서 떼어 냄 — 597차부터 움직여 보기 moveview.ts와 나눠 쓴다) */
import { meshById, type StepDoc } from './doc';
import type { WallShape } from './wallbody';

/** 문서의 바디 하나를 워커가 읽는 꼴로. 닫힌 입체가 아니거나 면 표가 없으면 null */
export function shapeOf(d: Pick<StepDoc, 'scene' | 'faces'>, id: string): WallShape | null {
  const m = meshById(d.scene, id);
  const f = d.faces?.tables[d.faces.tableOf.get(id) ?? -1];
  if (!m?.closed || !f) return null;
  return {
    positions: m.positions, ...(m.indices ? { indices: m.indices } : {}), ...(m.normals instanceof Float32Array ? { normals: m.normals } : {}),
    triStart: f.triStart, kinds: f.kinds, ...(f.like ? { like: f.like } : {}), params: f.params, faceNames: d.faces!.kinds,
    ...(m.matrix ? { matrix: Array.from(m.matrix) } : {}), ...(m.origin ? { origin: [...m.origin] } : {}),
  };
}
