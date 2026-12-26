/** 깎기 표가 워커와 주고받는 꼴(604차 — 타입과, 그물을 워커가 읽는 형상으로 바꾸는 것만). 형상은 구멍 찾기와 같은 꼴에 모서리의 곡선 정의를 더한 것이고, 자리의 변환은 보내지 않는다(방향은 부품의 좌표로 잰다) */
import type { StepDoc } from './doc';
import { holeShape } from './holetable';
import type { MillAnswer, MillAsk } from './mill';
import type { WeldShape } from './weld';

export type MillRequest = { id: number; type: 'mills'; shapes: WeldShape[]; mm: number } & MillAsk;
export type MillResponse = { id: number; type: 'progress'; done: number; total: number } | { id: number; type: 'mills'; result: MillAnswer[] } | { id: number; type: 'error'; message: string };

/** 닫힌 입체가 아니거나 면 표가 없으면 null */
export function shapeOfMesh(m: StepDoc['scene']['meshes'][number], faces: StepDoc['faces'], edges: StepDoc['edges']): WeldShape | null {
  const s = holeShape(m, faces, edges);
  const e = edges?.tables[edges.tableOf.get(m.id) ?? -1];
  return s && e ? { ...s, ...(e.curveStart && e.curves ? { curveStart: e.curveStart, curves: e.curves } : {}) } : null;
}
