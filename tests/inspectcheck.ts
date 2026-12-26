/** 598차: 검사표 시험의 도우미 — STEP 글에서 앱과 같은 차례로(부품 떼기 → 도면과 같은 셈으로 읽기 → 후보) 검사할 것을 모으고, 번호를 붙인 도면을 그린다 */
import { kindRows, type KindRow } from '../src/app/bom';
import { DEFAULT_DISPLAY } from '../src/app/display';
import type { StepDoc } from '../src/app/doc';
import { createDoc } from '../src/app/docmake';
import { addRows, type Item, marksOf, type Sheet } from '../src/app/inspect';
import type { PartRead } from '../src/app/inspectask';
import { findItems } from '../src/app/inspectfind';
import { drawPart, type PartDrawn, readOne } from '../src/app/partdraw';
import { sheetAsk } from '../src/app/pdfdlg';
import { projectRequest } from '../src/app/projectrun';
import { ownMeshes } from '../src/app/setjob';
import { stepToScene } from '../src/scene';

export const docOf = (text: string, name = 'a.stp'): StepDoc => createDoc(name, text.length, { scene: stepToScene(new TextEncoder().encode(text), { name }), ms: 0 } as never);
export interface Opened {
  d: StepDoc;
  row: KindRow;
  meshes: StepDoc['scene']['meshes'];
  read: PartRead;
  items: Item[];
  stray: number;
  near: number;
}
export function opened(text: string, no = 1): Opened {
  const d = docOf(text);
  const kinds = kindRows(d);
  const row = kinds.find((r) => r.no === no)!;
  const place = row.places[0]!;
  const meshes = ownMeshes(place.ids.map((id) => d.scene.meshes.find((m) => m.id === id)!), place.matrix);
  const node = { name: row.name, productId: row.id, meshIds: place.ids, children: [] };
  const { surfaces: _, ...job } = projectRequest({ ...d, products: [node] } as never, meshes, null, { how: 'third', notes: false, holes: DEFAULT_DISPLAY }) as never as { surfaces: unknown };
  const read = readOne(structuredClone(job) as never, null)!;
  return { d, row, meshes, read, ...findItems(d, meshes, read, kinds.length === 1), near: 1e-4 * Math.hypot(...read.size) };
}
export const sheetOf = (items: readonly Item[], samples = 1): Sheet => {
  const s: Sheet = { v: 1, next: 1, rows: [], samples: Array.from({ length: samples }, () => ''), head: { part: '', rev: '', by: '', date: '2026-12-26' } };
  addRows(s, items);
  return s;
};
/** 번호를 붙인 도면 */
export function marked({ d, row, meshes }: Opened, s: Sheet, how: 'third' | 'first' = 'third'): PartDrawn {
  const node = { name: row.name, productId: row.id, meshIds: meshes.map((m) => m.id), children: [] };
  const { surfaces: _, ...job } = projectRequest({ ...d, products: [node] } as never, meshes, null, { how, notes: true, holes: DEFAULT_DISPLAY, inside: true, sheet: sheetAsk({ paper: '', scale: 0 }, 'a') }) as never as { surfaces: unknown };
  return drawPart(structuredClone(job) as never, null, undefined, null, marksOf(s.rows));
}
