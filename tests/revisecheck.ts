/**
 * 595차: 앞 판과 견준 도면의 시험 도우미 — 두 판의 조립을 STEP으로 지어 앱의 길(견주기 워커의 일 → 종류 짝짓기)로 읽는다
 */
import { createDoc } from '../src/app/docmake';
import { kindRows, type KindRow } from '../src/app/bom';
import { DEFAULT_DISPLAY } from '../src/app/display';
import type { StepDoc } from '../src/app/doc';
import type { Job } from '../src/app/projectdxf';
import { projectRequest } from '../src/app/projectrun';
import { type Revision, revisionOf } from '../src/app/revise';
import { reviseFiles } from '../src/app/revisejob';
import { ownMeshes, wasPart } from '../src/app/setjob';
import { parseStepFile } from '../src/app/job';
import { Moved } from './centercheck';
import type { P3 } from './stepText';

export interface Kind {
  name: string;
  make: (w: Moved) => number[];
  /** 놓은 자리(원점)들 */
  at?: P3[];
  mat?: string;
}
/** 조립의 STEP. 재질을 적은 부품에는 밀도(7850)도 */
export function bytesOf(items: readonly Kind[], from = 0): Uint8Array<ArrayBuffer> {
  const w = new Moved();
  // 개체 번호를 밀어 다시 내보낸 파일처럼
  for (let i = 0; i < from; i++) w.pt([i, 0, 0]);
  const c = w.context('mm');
  const seats = items.flatMap((p) => (p.at ?? [[0, 0, 0]]).map((o) => w.ax2(o as P3)));
  const root = w.product('Main', seats, c, 'SHAPE_REPRESENTATION');
  let k = 0;
  for (const p of items) {
    const own = w.product(p.name, p.make(w), c);
    if (p.mat) {
      w.textProperty(own.pd, 'material property', 'material name', p.mat, c);
      w.density(own.pd, 7850, c);
    }
    for (const _ of p.at ?? [0]) w.place(root, own, seats[k]!, `s${k++}`);
  }
  return w.bytes() as Uint8Array<ArrayBuffer>;
}
export async function open(bytes: Uint8Array, name = 'now.stp'): Promise<StepDoc> {
  return createDoc(name, bytes.length, await parseStepFile(name, bytes.slice()));
}
export async function revised(old: Uint8Array<ArrayBuffer>, now: Uint8Array<ArrayBuffer>): Promise<{ d: StepDoc; rev: Revision; rows: KindRow[] }> {
  const blob = (b: Uint8Array<ArrayBuffer>): Blob => new Blob([b]);
  const r = await reviseFiles({ old: { name: 'old.stp', data: blob(old) }, now: { name: 'now.stp', data: blob(now) }, hidden: false });
  const d = await open(now);
  return { d, rev: revisionOf(d, 'old.stp', old.length, structuredClone(r)), rows: kindRows(d) };
}
/** 부품 하나의 도면을 부탁하는 말(setjob.ts와 같은 차례) */
export function askFor(d: StepDoc, rev: Revision, row: KindRow, more: object = {}): Job {
  const x = rev.kinds.get(row.no)!;
  const link = x.links?.[0];
  const place = row.places.find((p) => !link || p.ids.some((id) => link.now.includes(id)))!;
  const byId = new Map(d.scene.meshes.map((m) => [m.id, m]));
  const holes = DEFAULT_DISPLAY;
  const node = { name: row.name, productId: row.id, meshIds: place.ids, children: [] };
  return {
    ...projectRequest({ ...d, products: [node] }, ownMeshes(place.ids.map((id) => byId.get(id)!), place.matrix), null, { how: 'third', notes: true, holes, inside: true, ...more }),
    surfaces: null,
    ...(link ? { was: { ...wasPart(rev, x.was!, link, place.matrix, { how: 'third', holes }), surfaces: rev.surfaces } } : {}),
  };
}
