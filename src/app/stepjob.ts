/**
 * 고른 부품을 STEP으로 저장하는 일(589차 — DOM 없음, 견주기 워커에서 돈다): 원본을 「파일 열기」와 같은 길로 풀고 이어, 부품마다 그 부품이 든 파일에서 골라 담는다(extract.ts).
 *
 * - 부품 하나가 파일 하나에 모두 들었으면 STEP 하나. 조립과 부품 파일을 이은 문서에서 형상이 여러 파일에 나뉜 하위 조립은, 파일마다 골라 담아 ZIP 하나로 —
 *   서로를 가리키는 이름이 그대로라 풀지 않고 다시 열면 이어진다. 글을 합치지 않으니 부호화와 번호도 원본 그대로다
 * - 부품이 여럿이면 부품마다 파일 하나(ZIP)거나 한 파일. 든 원본 파일이 서로 다르면 한 파일로 담지 못한다
 */
import { unpackStep } from '../archive';
import { buildZip, type ZipEntry } from '../convert/zip';
import { type JoinedFile, type StepSource } from '../join';
import { StepFile } from '../part21';
import { readStructure, type Structure } from '../structure';
import { type Extracted, type Seats, StepPicker } from './extract';
import { safeFileName } from './filename';
import { joinFiles } from './job';

/** 고른 부품 하나: 제품 정의(화면의 번호), 이름, 조립에 놓인 자리들(장면 단위) */
export interface StepPart {
  def: number;
  name: string;
  at: (number[] | undefined)[];
}
export interface StepAsk {
  id: number;
  type: 'extract';
  file: { name: string; data: Blob };
  parts: StepPart[];
  /** 조립에서의 자리에 */
  place: boolean;
  /** 한 파일에 */
  one: boolean;
  /** 장면 단위 1 = 몇 mm */
  mm: number;
}
export interface StepSaved {
  blob: Blob;
  name: string;
  /** 담은 STEP 파일 수와 부품 수 */
  files: number;
  parts: number;
  /** 형상이 여러 파일에 나뉘어 파일째 묶은 부품의 수 */
  spread: number;
  /** 원본 파일이 달라 한 파일로 담지 못했는지 */
  apart: boolean;
  repainted: number;
}
export type StepAnswer = { id: number; type: 'progress'; fraction: number } | { id: number; type: 'extracted'; result: StepSaved } | { id: number; type: 'error'; message: string };

/** 색인한 파일들: 파일 하나면 그것뿐, 이은 문서면 조립 파일이 앞 */
export interface Source {
  name: string;
  file: StepFile;
  picker?: StepPicker;
}
/** 부품 하나를 담는 데 드는 파일마다의 제품들. root는 그 부품 자신이 든 파일과 번호. 제품 없이 적힌 표현을 쓰는 파일은 통째로(whole) */
interface Need {
  root: [file: number, pd: number];
  use: Map<number, number[]>;
  whole: Set<number>;
}

export const stampOf = (d: Date): string => `${d.toISOString().slice(0, 19)}+00:00`;

/** 원본을 「파일 열기」와 같은 길로 풀고 이은 것(625차에 뗌 — scrubjob.ts도 쓴다). 번호는 화면의 번호(이은 번호)이고, own을 부른 뒤부터 파일마다 적힌 번호다 */
export interface Opened {
  doc: StepFile;
  st: Structure;
  sources: Source[];
  /** 화면의 번호 → 파일과 그 파일의 번호 */
  home(id: number): [file: number, id: number];
  own(): void;
}
export async function openSource(file: StepAsk['file'], onStep: (fraction: number) => void): Promise<Opened> {
  let names: StepSource[] = [];
  const u = await unpackStep(new Uint8Array(await file.data.arrayBuffer()), (f) => onStep(f * 0.3), (list, go) => {
    names = list;
    return joinFiles(list, go);
  });
  const joined = u.joined?.file as JoinedFile | undefined;
  const doc = joined ?? new StepFile(u.bytes);
  onStep(0.4);
  const st = readStructure(doc);
  const sources: Source[] = joined ? joined.list.map((p, i) => ({ name: names[u.joined!.used[i]!]!.name, file: p.f })) : [{ name: u.entry ?? file.name.replace(/\.stpz$|(\.(stp|step|p21))\.gz$/i, (_, x: string | undefined) => x ?? '.stp'), file: doc }];
  /** 이은 번호 → 파일과 그 파일의 번호 */
  const home = (id: number): [number, number] => {
    if (!joined) return [0, id];
    let i = joined.list.length - 1;
    while (i > 0 && joined.list[i]!.base > id) i--;
    const p = joined.list[i]!;
    return [i, p.ids ? p.ids[id - p.base]! : id - p.base];
  };
  const own = (): void => {
    for (const { f } of joined?.list ?? []) {
      f.renumber = null;
      f.clearCache();
    }
  };
  return { doc, st, sources, home, own };
}

export async function extractParts(ask: Omit<StepAsk, 'id' | 'type'>, onStep: (fraction: number) => void = () => {}, now = new Date()): Promise<StepSaved> {
  const base = (s: string): string => s.replace(/^.*[\\/]/, '');
  const { doc, st, sources, home, own } = await openSource(ask.file, onStep);
  const stands = doc.joined?.stands;
  const needOf = (def: number): Need => {
    let top = def;
    // 부품 자신의 형상이 다른 파일에 있으면 그 파일의 제품이 부품이다
    for (let s = stands?.get(top); s?.pd; s = stands!.get(top)) top = s.pd;
    const need: Need = { root: home(top), use: new Map(), whole: new Set() };
    const seen = new Set([top]);
    for (const pd of seen) {
      const [k, id] = home(pd);
      const l = need.use.get(k);
      if (l) l.push(id);
      else need.use.set(k, [id]);
      const s = stands?.get(pd);
      if (s?.pd) seen.add(s.pd);
      for (const x of s?.under ?? []) seen.add(x);
      for (const x of s?.reps ?? []) need.whole.add(home(x)[0]);
      if (!s) for (const c of st.children.get(pd) ?? []) seen.add(c.child);
    }
    return need;
  };
  const needs = ask.parts.map((p) => needOf(p.def));
  // 이은 번호로 볼 것은 끝났다: 이제 파일마다 적힌 번호 그대로 읽는다
  own();
  const pickerOf = (k: number): StepPicker => {
    const s = sources[k]!;
    return (s.picker ??= new StepPicker(s.file, readStructure(s.file)));
  };
  let repainted = 0;
  const write = (k: number, pds: readonly number[], name: string, seats?: Seats): Uint8Array => {
    const got: Extracted = pickerOf(k).pick(pds, { name, source: base(sources[k]!.name), stamp: stampOf(now) }, seats);
    repainted += got.repainted;
    return got.bytes;
  };
  const seatsOf = (title: string, list: readonly number[]): Seats | undefined => (ask.place ? { title, mm: ask.mm, list: list.map((i) => ({ pd: needs[i]!.root[1], name: ask.parts[i]!.name, at: ask.parts[i]!.at })) } : undefined);
  const alone = (x: Need): boolean => x.use.size + [...x.whole].filter((k) => !x.use.has(k)).length === 1;
  const spread = needs.filter((x) => !alone(x)).length;
  const saved = (blob: Blob, name: string, files: number, apart = false): StepSaved => ({ blob, name, files, parts: ask.parts.length, spread, apart, repainted });
  const stem = base(ask.file.name).replace(/(\.(stp|step|p21|stpz|zip))?(\.gz)?$/i, '');
  const all = ask.parts.map((_, i) => i);

  if (ask.one && ask.parts.length > 1 && !spread && needs.every((x) => x.root[0] === needs[0]!.root[0])) {
    const name = safeFileName(stem, '-parts.step');
    return saved(new Blob([write(needs[0]!.root[0], needs.map((x) => x.root[1]), name, seatsOf(stem, all)) as BlobPart]), name, 1);
  }
  const taken = new Set<string>();
  /** 겹치지 않는 이름 */
  const fresh = (stem: string, tail: string): string => {
    let name = safeFileName(stem, tail);
    for (let n = 2; taken.has(name.toLowerCase()); n++) name = safeFileName(stem, `_${n}${tail}`);
    taken.add(name.toLowerCase());
    return name;
  };
  const entries: ZipEntry[] = [];
  for (const [i, x] of needs.entries()) {
    onStep(0.5 + (0.5 * i) / needs.length);
    const part = ask.parts[i]!;
    const seats = seatsOf(part.name, [i]);
    if (alone(x)) {
      const name = fresh(part.name, '.step');
      const data = write(x.root[0], [x.root[1]], name, seats);
      if (needs.length === 1) return saved(new Blob([data as BlobPart]), name, 1);
      entries.push({ name, data });
      continue;
    }
    // 여러 파일: 가리키는 이름이 그대로 맞게 원본의 이름으로, 부품이 여럿이면 부품마다 폴더에
    const folder = needs.length > 1 ? `${fresh(part.name, '')}/` : '';
    for (const k of new Set([x.root[0], ...x.use.keys(), ...x.whole])) entries.push({ name: folder + sources[k]!.name, data: x.whole.has(k) ? sources[k]!.file.bytes : write(k, k === x.root[0] ? [x.root[1]] : x.use.get(k)!, base(sources[k]!.name), k === x.root[0] ? seats : undefined) });
  }
  return saved(await buildZip(entries), needs.length > 1 ? safeFileName(stem, '-parts.zip') : safeFileName(ask.parts[0]!.name, '.zip'), entries.length, ask.one && needs.length > 1);
}
