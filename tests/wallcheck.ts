/** 596차: 두께와 빼기 구배 시험의 도우미 — 답을 손으로 아는 부품을 STEP으로 적어 읽고, 워커에 보내는 꼴로 낸다 */
import type { WallShape } from '../src/app/wallbody';
import type { StepDoc } from '../src/app/doc';
import { createDoc } from '../src/app/docmake';
import { stepToScene } from '../src/scene';
import { type Form, type Node, NONE, write } from './comparecheck';
import type { M } from './sameForms';

export type Solid = NonNullable<Node['solid']>;
/** 문서의 그물 하나 → 워커에 보내는 꼴(앱의 moldview.ts와 같은 칸) */
export function shapeOf(d: Pick<StepDoc, 'scene' | 'faces'>, k = 0): WallShape {
  const m = d.scene.meshes[k]!;
  const f = d.faces!.tables[d.faces!.tableOf.get(m.id)!]!;
  return {
    positions: m.positions, ...(m.indices ? { indices: m.indices } : {}), ...(m.normals ? { normals: Float32Array.from(m.normals) } : {}),
    triStart: f.triStart, kinds: f.kinds, ...(f.like ? { like: f.like } : {}), params: f.params, faceNames: d.faces!.kinds,
    ...(m.matrix ? { matrix: Array.from(m.matrix) } : {}), ...(m.origin ? { origin: [...m.origin] } : {}),
  };
}
export const readText = (text: string): StepDoc => createDoc('a.stp', text.length, { scene: stepToScene(new TextEncoder().encode(text)), ms: 1 } as never);
export const read = (solid: Solid, at: M = NONE, form: Form = {}): StepDoc => readText(write({ name: '조립', kids: [{ name: '부품', solid, at }] }, form));
