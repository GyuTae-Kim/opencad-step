/** 3D 프린트 표가 워커와 주고받는 꼴(605차 — 타입과, 보이는 그물을 워커가 읽는 형상으로 바꾸는 것만). 형상은 깎기 표와 같은 꼴에 꼭짓점의 법선을 더한 것이다 */
import type { StepDoc } from './doc';
import { shapeOfMesh } from './millask';
import type { PrintAnswer, PrintAsk } from './print';
import type { WeldShape } from './weld';

export type PrintShape = WeldShape & { normals?: Float32Array };
type V3 = [number, number, number];
/** down은 형상마다 파일의 자세에서 아래(−Z)인 쪽(부품의 좌표) */
export type PrintRequest = { id: number; type: 'prints'; shapes: PrintShape[]; down: V3[]; mm: number } & PrintAsk;
export type PrintResponse = { id: number; type: 'progress'; done: number; total: number } | { id: number; type: 'prints'; result: PrintAnswer[] } | { id: number; type: 'error'; message: string };

/** 보이는 그물들을 워커에 묻는 꼴 */
export function printAsk(d: StepDoc, visible: (id: string) => boolean, mm: number, ask: PrintAsk): { ask: Omit<PrintRequest, 'id'>; ids: string[]; skipped: number; seatOf: number[] } {
  const out: Omit<PrintRequest, 'id'> = { type: 'prints', shapes: [], down: [], mm, ...ask };
  const ids: string[] = [];
  const seatOf: number[] = [];
  const known = new Map<object, number>();
  let skipped = 0;
  for (const m of d.scene.meshes) {
    if (!visible(m.id)) continue;
    let k = known.get(m.positions);
    if (k === undefined) {
      const s = shapeOfMesh(m, d.faces, d.edges);
      const M = m.matrix;
      const w: V3 = M ? [0 - M[2]!, 0 - M[6]!, 0 - M[10]!] : [0, 0, -1];
      const l = Math.hypot(...w) || 1;
      if (s) out.down.push(w.map((v) => v / l) as V3);
      known.set(m.positions, (k = s ? out.shapes.push({ ...s, ...(m.normals instanceof Float32Array ? { normals: m.normals } : {}) }) - 1 : -1));
    }
    if (k < 0) skipped++;
    else {
      ids.push(m.id);
      seatOf.push(k);
    }
  }
  return { ask: out, ids, skipped, seatOf };
}
