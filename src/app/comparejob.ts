/**
 * 앞 판과 견주기의 일(566차 — DOM 없음, 견주기 워커 compare.worker.ts에서 돈다): 두 파일을 「파일 열기」와 같은 길(job.ts parseStepFile)로 읽어
 * 견주고(compareparts.ts), 화면이 지금 문서 위에 겹쳐 그릴 앞 판의 형상을 갈래마다 한 벌로 굽는다.
 * 그물 수가 많아도 화면이 더할 것은 셋뿐이다(코어 setMesh는 부를 때마다 장면의 그물 수만큼 돈다)
 */
import type { Mesh3d } from 'opencad-viewer3d/types';
import { type ChangedPair, compareParts, type CompareResult, type CompareRow, type Side, skinDiff, unitMm } from '../compareparts';
import { diffFaces, type FaceDiff, type FaceLine, type FaceRef, sameFaces } from '../facediff';
import { addScaled, identity, invert, mul, type M4, scaleTranslation, transformPoint, type V3 } from '../math';
import { creaseLines, type SkinDiff, type Spot, spotRim } from '../meshskin';
import { OUTSIDE, TRUNCATED_WARNING, UNREAD } from '../messages';
import type { FaceSurfaceSet, MassPropsJob, StepMeta } from '../scene';
import { skinOf } from '../shapesame';
import { drawRow, faceLoops, type Held, moveHeld, type Rim, type RowPicture } from './comparedraw';
import { parseStepFile } from './job';
import { emptyReason, errorText, type ParseResult, sceneHasGeometry } from './protocol';

export interface CompareFile {
  name: string;
  data: Blob;
}
export interface CompareRequest {
  id: number;
  old: CompareFile;
  now: CompareFile;
  /** 지금 문서가 파일이 숨긴 형상도 보이는 중인지(그물 id가 화면의 문서와 같아야 한다) */
  hidden: boolean;
  /** 608차: 지금 문서를 연 조립 자리의 한도(StepDoc.most) */
  placements?: number;
}

/** 567차: 견준 뒤 모양이 바뀐 줄 하나의 달라진 면을 묻는다(id는 그 견주기의 번호) */
export interface DetailRequest {
  id: number;
  row: number;
  /** 570차: 달라진 면 대신 그 줄의 그림(comparedraw.ts)을 */
  draw?: true;
}
/**
 * 달라진 것 한 줄(facediff.ts FaceLine): 면은 지금 문서의 [그물 id, 면 번호], 앞 판의 면은 테두리 점선.
 * spot은 삼각형으로 적은 형상의 달라진 자리 하나다(569차 — 무슨 면인지는 모른다. back은 자리는 같고 삼각형이 뒤집힌 것)
 */
export interface DetailLine extends Omit<FaceLine, 'now' | 'old' | 'gap' | 'what' | 'op'> {
  what: FaceLine['what'] | 'spot';
  op?: FaceLine['op'] | 'back';
  /** spot: RowDetail.patch에서 이 줄의 [처음 삼각형, 수] */
  tris?: [start: number, count: number];
  now: [id: string, face: number][];
  /** 부품 하나에서 이 줄에 든 면 수(지금 문서에 없으면 앞 판의 것) */
  faces: number;
  /** 자유 곡면이나 삼각형 겉이 가장 크게 어긋난 거리(mm) */
  gap?: number;
  /** edges에서 이 줄의 [처음 선분, 수] */
  segs: [start: number, count: number];
  /** 지금 문서 좌표의 상자(mm, 놓인 것이 여럿이면 처음 것) */
  box: [V3, V3];
}
export interface RowDetail extends Pick<FaceDiff, 'trims' | 'found' | 'many'> {
  lines: DetailLine[];
  /** 면마다 말하지 못한 까닭: 겹치는 면이 모자람 · 가리지 못함 · 거울상 · 셈하지 못한 바디가 있음 */
  why?: FaceDiff['why'] | 'mirror' | 'lost';
  /** 앞 판의 면 테두리 점선(지금 문서의 장면 단위, CompareDone.origin에서 잰 값) */
  edges: Float32Array;
  /** 삼각형으로 적은 형상의 달라진 자리: 지금 겉의 조각들(삼각형마다 xyz 셋, edges와 같은 좌표) */
  patch?: Float32Array;
  /** 둥근 면을 다르게 나눈 탓으로 보여 적지 않은 자리가 있다 */
  facets?: true;
}

/** 겹쳐 그릴 앞 판의 형상: 빠진 부품(면과 점선) · 모양이 바뀐 부품의 앞 모양(점선) · 옮긴 부품의 앞 자리(점선) */
export type LayerKey = 'removed' | 'changed' | 'moved';
export const LAYERS: readonly LayerKey[] = ['removed', 'changed', 'moved'];
export interface Layer {
  positions: Float32Array;
  indices: Uint32Array;
  /** 점선 토막 xyz,xyz */
  edges: Float32Array;
  /** [처음 삼각형, 줄] · [처음 선분, 줄] 쌍 */
  tris: Uint32Array;
  segs: Uint32Array;
}
export interface CompareDone extends Pick<CompareResult, 'rows' | 'same' | 'total' | 'shift'> {
  /** 앞 판 · 지금 문서의 길이 단위 */
  units: [string, string];
  /** 덧그림 좌표의 원점(지금 문서의 장면 단위) */
  origin: V3;
  /** 메모리가 모자라 굽지 못했으면 없다 */
  layers?: Record<LayerKey, Layer>;
  /** 한쪽 파일을 다 읽지 못했다(끊김 · 부품 파일 없음 · 자리 한도) */
  partial?: true;
}
export type CompareResponse =
  | { id: number; type: 'progress'; fraction: number; stage: string }
  | { id: number; type: 'done'; result: CompareDone }
  /** 묻지 않은 것은 없다. 셈하다 실패했으면 fail */
  | { id: number; type: 'detail'; row: number; detail?: RowDetail; fail?: string }
  /** 그릴 선이 없으면 picture가 null */
  | { id: number; type: 'picture'; row: number; picture?: RowPicture | null; fail?: string }
  /** side: 읽지 못한 파일 */
  | { id: number; type: 'error'; message: string; side?: 'old' | 'now'; detail?: string };

/** 한쪽 파일을 읽지 못함 */
export class ReadFailed extends Error {
  constructor(
    readonly side: 'old' | 'now',
    message: string,
    readonly detail?: string,
  ) {
    super(message);
  }
}

/** 읽은 파일 하나: 장면과 적분 거리(job), 면 표에 식이 없는 곡면 */
export type ReadSide = Side & { surfs: FaceSurfaceSet | null; job: MassPropsJob | null; result: ParseResult };
/** 파일 둘을 「파일 열기」와 같은 길로 읽는다(진행의 앞 70%). partial은 한쪽을 다 읽지 못했는지 */
export async function readBoth(req: Omit<CompareRequest, 'id'>, onStep: (fraction: number, stage: string) => void): Promise<{ old: ReadSide; now: ReadSide; partial: boolean }> {
  const cut: boolean[] = [];
  const read = async (side: 'old' | 'now', from: number, stage: string): Promise<ReadSide> => {
    try {
      let job: MassPropsJob | null = null;
      let surfs: FaceSurfaceSet | null = null;
      const file = req[side];
      onStep(from, stage);
      const result = await parseStepFile(file.name, await file.data.arrayBuffer(), (f) => onStep(from + 0.35 * f, stage), { hidden: req.hidden, placements: req.placements, pmiSplit: true }, (j) => (job = j), (s) => (surfs = s));
      const { scene } = result;
      if (!sceneHasGeometry(scene)) throw new ReadFailed(side, '그릴 형상(B-rep·삼각형)을 찾지 못했습니다.', emptyReason(scene));
      cut.push(!!scene.warnings?.some((w) => w === TRUNCATED_WARNING || w.startsWith(OUTSIDE) || w.startsWith(UNREAD) || /^조립 (자리가|깊이가) /.test(w)));
      return { scene, jobs: (job as MassPropsJob | null)?.sources() ?? new Map(), surfs, job, result };
    } catch (e) {
      throw e instanceof ReadFailed ? e : new ReadFailed(side, errorText(e));
    }
  };
  const old = await read('old', 0, '앞 판을 읽는 중');
  const now = await read('now', 0.35, '지금 문서를 읽는 중');
  return { old, now, partial: cut.some(Boolean) };
}

/** 파일 둘을 읽고 견준다. keep은 모양이 바뀐 줄의 달라진 면을 셈하는 길과 줄마다의 그림을 그리는 길을 받는다 — 줄에 든 부품의 형상만 쥔다(파일을 다시 읽지 않는다) */
export async function compareFiles(
  req: Omit<CompareRequest, 'id'>,
  onStep: (fraction: number, stage: string) => void = () => {},
  keep: (detail: (row: number) => RowDetail, picture: (row: number) => RowPicture | null) => void = () => {},
): Promise<CompareDone> {
  const { old, now, partial } = await readBoth(req, onStep);
  const stage = '달라진 것을 찾는 중';
  onStep(0.7, stage);
  let pairs = new Map<CompareRow, ChangedPair[]>();
  const r = compareParts(old, now, (f) => onStep(0.7 + 0.28 * f, stage), (m) => (pairs = m));
  const origin = middle(r.rows, unitMm(now.scene.units));
  let layers: CompareDone['layers'];
  try {
    layers = bakeOld(old.scene, r, unitMm(now.scene.units), origin);
  } catch (e) {
    if (!(e instanceof RangeError)) throw e;
  }
  const { rows, same, total, shift } = r;
  if (rows.length) {
    const mm = unitMm(now.scene.units);
    const [a, b] = [holder(old, scaling(unitMm(old.scene.units), r.toNow)), holder(now, scaling(mm))];
    const held = rows.map((x) => {
      const { old: o, now: n } = r.first.get(x)!;
      // 모양과 자리가 같은 줄은 지금 것만 그린다
      return { old: x.kind === 'spec' || x.kind === 'renamed' ? null : a(o), now: b(n) };
    });
    keep((row) => rowDetail(rows[row]!, pairs.get(rows[row]!)!, mm, origin), (row) => rowPicture(rows[row]!, held[row]!, pairs.get(rows[row]!)));
  }
  return { rows, same, total, ...(shift ? { shift } : {}), units: [old.scene.units, now.scene.units], origin, ...(layers ? { layers } : {}), ...(partial ? { partial: true } : {}) };
}

const scaling = (k: number, then?: M4): M4 => {
  const S = Float64Array.of(k, 0, 0, 0, 0, k, 0, 0, 0, 0, k, 0, 0, 0, 0, 1);
  return then ? mul(then, S) : S;
};
/** 그물 · 선 id들 → 그림에 쓸 형상. base는 그 장면의 좌표 → 지금 문서의 mm */
function holder({ scene, surfs }: Side & { surfs: FaceSurfaceSet | null }, base: M4): (ids: readonly string[]) => Held | null {
  const meta = scene.meta as unknown as StepMeta;
  const at = new Map(scene.meshes.map((m, i) => [m.id, i]));
  const lines = new Map(scene.lines.map((l) => [l.id, l]));
  const names = { faces: meta.faceKinds ?? [], edges: meta.edgeKinds ?? [] };
  return (ids) => {
    const held: Held = { parts: [], names, wires: [] };
    for (const id of ids) {
      const i = at.get(id);
      const l = lines.get(id);
      if (l) {
        const w = new Float64Array(l.positions.length);
        const o = l.origin ?? [0, 0, 0];
        for (let k = 0; k + 2 < w.length; k += 3) w.set(transformPoint(base, [l.positions[k]! + o[0], l.positions[k + 1]! + o[1], l.positions[k + 2]! + o[2]]), k);
        held.wires.push(w);
      }
      if (i === undefined) continue;
      const mesh = scene.meshes[i]!;
      const t = meta.meshFaceTable?.[i] ?? -1;
      const own = surfs?.tables[t];
      held.parts.push({
        mesh: { ...mesh, matrix: mul(base, mesh.matrix ?? identity()) },
        faces: meta.faceTables?.[t] ?? null,
        edges: meta.edgeTables?.[meta.meshEdgeTable?.[i] ?? -1] ?? null,
        ...(own ? { surf: (f: number) => (own.surfs[f] ? { surf: own.surfs[f], k: own.k, origin: own.origin } : null) } : {}),
      });
    }
    return held.parts.length || held.wires.length ? held : null;
  };
}

/** 줄 하나의 그림: 놓인 것 가운데 하나. 달라진 면의 번호는 화면 목록의 차례다(치수 · 색 · 속성의 줄 다음에 달라진 면) */
export function rowPicture(row: CompareRow, { old, now }: { old: Held | null; now: Held | null }, pairs?: readonly ChangedPair[]): RowPicture | null {
  const rims: { old: Rim[]; now: Rim[] } = { old: [], now: [] };
  /** 그 부품에 없는 면들이면 null. 온 공이나 고리(O링)의 면은 있어도 테두리가 없다 */
  const loops = (held: Held | null, refs: readonly (readonly [string, number])[]): V3[][] | null => {
    const got = (held?.parts ?? []).flatMap(({ mesh, faces }) => {
      const own = refs.flatMap(([id, f]) => (id === mesh.id ? [f] : []));
      return own.length && faces ? [faceLoops(mesh, faces.triStart, own)] : [];
    });
    return got.length ? got.flat() : null;
  };
  const add = (key: 'old' | 'now', no: number, l: V3[][] | null): void => void (l && rims[key].push({ no, loops: l }));
  const spec = row.spec ?? [];
  spec.forEach((l, j) => add('now', j + 1, loops(now, l.now)));
  const p = pairs?.[0];
  if (p && old && !row.mirror && !p.a.shape.lost && !p.b.shape.lost) {
    // 앞 판을 견주며 겹쳐 놓은 자리로
    const seat = (T: M4): void => void (old = moveHeld(old!, mul(mul(p.b.pose, T), invert(p.a.pose)!)));
    if (p.a.shape.skin || p.b.shape.skin) {
      const d = skinDiff(p);
      if (d && !d.why) {
        seat(d.T);
        const tol = Math.max(...[p.a, p.b].map((x) => skinOf(x.shape)!.tol));
        const put = (l: V3[][]): V3[][] | null => (l.length ? l.map((q) => q.map((v) => transformPoint(p.b.pose, v))) : null);
        d.spots.forEach((s, j) => {
          add('old', spec.length + j + 1, put(s.rim));
          add('now', spec.length + j + 1, put(spotRim(s.now, tol)));
        });
      }
    } else {
      const d = faceDiff(p);
      if (!d.why) {
        seat(d.T);
        d.lines.forEach((l, j) => {
          add('old', spec.length + j + 1, loops(old, l.old.map(([b, f]) => [p.a.ids[b]!, f])));
          add('now', spec.length + j + 1, loops(now, l.now.map(([b, f]) => [p.b.ids[b]!, f])));
        });
      }
    }
  }
  return drawRow({ old, now }, rims);
}
/** 짝의 달라진 면(한 번만 셈한다) */
export const faceDiff = (p: ChangedPair): FaceDiff => (p.diff ??= diffFaces(p.a, p.b, p.moves.map((D) => mul(mul(invert(p.b.pose)!, D), p.a.pose))));

/** 줄들의 상자 가운데(장면 단위) */
function middle(rows: readonly CompareRow[], mm: number): V3 {
  const o: V3 = [0, 0, 0];
  for (let k = 0; k < 3; k++) {
    let [lo, hi] = [Infinity, -Infinity];
    for (const { box } of rows) [lo, hi] = [Math.min(lo, box[0][k]!), Math.max(hi, box[1][k]!)];
    if (hi >= lo) o[k] = (lo + hi) / 2 / mm;
  }
  return o;
}

/** 모양이 바뀐 줄의 달라진 면. 글은 첫 짝의 것이고, 면은 그 줄에 든 부품마다 */
export function rowDetail(row: Pick<CompareRow, 'mirror'>, pairs: readonly ChangedPair[], mm: number, origin: V3): RowDetail {
  const none = (why: RowDetail['why']): RowDetail => ({ lines: [], trims: 0, why, edges: new Float32Array() });
  const [{ a, b }] = pairs as [ChangedPair];
  if (row.mirror) return none('mirror');
  if (a.shape.lost || b.shape.lost) return none('lost');
  if (a.shape.skin || b.shape.skin) return skinDetail(pairs, mm, origin);
  const first = faceDiff(pairs[0]!);
  if (first.why) return none(first.why);
  const like = (x: FaceLine, y: FaceLine): boolean =>
    x.what === y.what && x.op === y.op && x.notes.join() === y.notes.join() && x.was.length === y.was.length && x.was.every((w, i) => w.name === y.was[i]!.name && Math.abs(w.a - y.was[i]!.a) + Math.abs(w.b - y.was[i]!.b) < 0.02) && Math.abs((x.move ?? 0) - (y.move ?? 0)) < 0.02;
  const lines = first.lines.map((l): { l: FaceLine; at: { p: ChangedPair; d: FaceDiff; x: FaceLine }[] } => ({ l, at: [] }));
  for (const p of pairs) {
    // 같은 형상을 저마다 적은 파일(자리를 좌표에 바로 적음)은 면 차례까지 같을 때가 많다
    const same = p.b.shape === b.shape || sameFaces(b.shape, p.b.shape, mul(p.b.rep, invert(b.rep)!));
    const d = same ? first : faceDiff(p);
    const left = new Set(lines);
    for (const x of d.lines) {
      const to = [...left].find(({ l }) => l === x || like(l, x)) ?? lines[lines.push({ l: x, at: [] }) - 1]!;
      left.delete(to);
      to.at.push({ p: same ? { ...p, a, b: { ...p.b, pose: p.b.shape === b.shape ? p.b.pose : mul(p.b.pose, mul(p.b.rep, invert(b.rep)!)) } } : p, d, x });
    }
  }
  const pen = new Dashes(16);
  const out = lines.map(({ l, at }): DetailLine => {
    const start = pen.n / 6;
    const now: DetailLine['now'] = [];
    const box: [V3, V3] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
    at.forEach(({ p, d, x }, i) => {
      const grow = (q: V3): void => {
        if (!i) for (let k = 0; k < 3; k++) [box[0][k], box[1][k]] = [Math.min(box[0][k]!, q[k]!), Math.max(box[1][k]!, q[k]!)];
      };
      const toScene = (q: V3): V3 => [0, 1, 2].map((k) => q[k]! / mm - origin[k]!) as V3;
      const pose = mul(p.b.pose, d.T);
      const rim = (side: ChangedPair['a'], M: M4, [body, f]: FaceRef, seen: Set<string>, draw: boolean): void => {
        const { job, xf } = side.shape.bodies[body]!;
        const N = mul(M, xf);
        for (const loop of job.faces[f]!.loopEdges)
          for (const { eid, poly } of loop) {
            if (seen.has(`${body}/${eid}`)) continue;
            seen.add(`${body}/${eid}`);
            const pts = poly.map((q) => transformPoint(N, [q[0]!, q[1]!, q[2]!]));
            pts.forEach(grow);
            if (draw) pen.draw(Float64Array.from(pts.slice(1).flatMap((q, k) => [...toScene(pts[k]!), ...toScene(q)])), (e, k) => [e[k]!, e[k + 1]!, e[k + 2]!]);
          }
      };
      const [seen, own] = [new Set<string>(), new Set<string>()];
      for (const f of x.old) rim(p.a, pose, f, seen, true);
      for (const f of x.now) {
        now.push([p.b.ids[f[0]]!, f[1]]);
        rim(p.b, p.b.pose, f, own, false);
      }
      if (x.gap) {
        // 가장 크게 어긋난 곳: 그 자리에 작은 십자
        const c = transformPoint(p.b.pose, x.gap.at);
        const arm = Math.hypot(...[0, 1, 2].map((k) => box[1][k]! - box[0][k]!)) / 40;
        for (const e of [[1, 0, 0], [0, 1, 0], [0, 0, 1]] as V3[]) pen.line(toScene(addScaled(c, e, -arm)), toScene(addScaled(c, e, arm)));
        if (!i) [box[0], box[1]] = [-1, 1].map((s) => addScaled(c, [1, 1, 1], s * 4 * arm)) as [V3, V3];
      }
    });
    const { now: _, old: __, gap, ...rest } = l;
    return { ...rest, ...(gap ? { gap: gap.d } : {}), now, faces: l.now.length || l.old.length, segs: [start, pen.n / 6 - start], box };
  });
  return { lines: out, trims: first.trims, ...(first.found ? { found: true } : {}), ...(first.many ? { many: true } : {}), edges: pen.done() };
}

/** 삼각형으로 적은 형상이 바뀐 줄의 달라진 자리. 놓인 것이 여럿이면 자리마다 그린다 */
function skinDetail(pairs: readonly ChangedPair[], mm: number, origin: V3): RowDetail {
  const memo: { p: ChangedPair; d: SkinDiff | null }[] = [];
  const diff = (p: ChangedPair): SkinDiff | null => {
    let m = memo.find((x) => x.p.a.shape === p.a.shape && x.p.b.shape === p.b.shape);
    if (!m) memo.push((m = { p, d: skinDiff(p) }));
    return m.d;
  };
  const first = diff(pairs[0]!);
  if (!first || first.why) return { lines: [], trims: 0, why: first?.why ?? 'none', edges: new Float32Array() };
  const opOf = (s: Spot): DetailLine['op'] => (s.back ? 'back' : !s.old.length ? 'new' : !s.now.length ? 'gone' : undefined);
  const lines = first.spots.map((s): { s: Spot; at: { p: ChangedPair; s: Spot }[] } => ({ s, at: [] }));
  for (const p of pairs) {
    const left = new Set(lines);
    for (const s of diff(p)?.spots ?? []) {
      const to = [...left].find((l) => l.s === s || (opOf(l.s) === opOf(s) && Math.abs(l.s.gap - s.gap) < 0.02)) ?? lines[lines.push({ s, at: [] }) - 1]!;
      left.delete(to);
      to.at.push({ p, s });
    }
  }
  const pen = new Dashes(16);
  const patch: number[] = [];
  const out = lines.map(({ s, at }): DetailLine => {
    const [segs, tris] = [pen.n / 6, patch.length / 9];
    const box: [V3, V3] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
    at.forEach(({ p, s: x }, i) => {
      const place = (q: V3): V3 => {
        const w = transformPoint(p.b.pose, q);
        if (!i) for (let k = 0; k < 3; k++) [box[0][k], box[1][k]] = [Math.min(box[0][k]!, w[k]!), Math.max(box[1][k]!, w[k]!)];
        return [0, 1, 2].map((k) => w[k]! / mm - origin[k]!) as V3;
      };
      for (const q of x.now) {
        const r = q.map(place);
        for (let k = 1; k + 1 < r.length; k++) patch.push(...r[0]!, ...r[k]!, ...r[k + 1]!);
      }
      // 앞 겉의 조각은 그 조각들의 바깥 테두리만
      const rim = x.rim.map((l) => l.map(place));
      pen.draw(rim.flatMap((l) => l.slice(1).flatMap((q, k) => [...l[k]!, ...q])), (e, k) => [e[k]!, e[k + 1]!, e[k + 2]!]);
    });
    const op = opOf(s);
    return { what: 'spot', ...(op ? { op } : {}), n: 1, was: [], notes: [], now: [], faces: 0, ...(s.gap ? { gap: s.gap } : {}), segs: [segs, pen.n / 6 - segs], tris: [tris, patch.length / 9 - tris], box };
  });
  return { lines: out, trims: 0, edges: pen.done(), patch: Float32Array.from(patch), ...(first.facets ? { facets: true } : {}) };
}
/** 점선 무늬: 형상(면 테두리는 모서리마다) 크기를 이만큼 나눈 것이 한 마디, 그 가운데 긋는 몫 */
const DASHES = 40;
const INK = 0.6;

/** 앞 판의 빠진 · 바뀐 · 옮긴 부품을 지금 문서의 자리로 옮겨 갈래마다 한 벌로 */
function bakeOld(scene: Side['scene'], r: CompareResult, mm: number, origin: V3): Record<LayerKey, Layer> {
  const items = new Map<string, Pick<Mesh3d, 'positions' | 'indices' | 'edges' | 'matrix' | 'origin'>>(scene.meshes.map((m) => [m.id, m]));
  // 선 형상은 모서리만 있는 것으로
  for (const l of scene.lines) items.set(l.id, { positions: new Float32Array(), edges: l.positions, ...(l.origin ? { origin: l.origin } : {}) });
  const k = unitMm(scene.units) / mm;
  const base = scaleTranslation(Float64Array.from(r.toNow), 1 / mm);
  const placed = (m: M4 | undefined): M4 => {
    const S = Float64Array.of(k, 0, 0, 0, 0, k, 0, 0, 0, 0, k, 0, 0, 0, 0, 1);
    return mul(base, m ? mul(S, m) : S);
  };
  const out = {} as Record<LayerKey, Layer>;
  for (const key of LAYERS) {
    const list = r.rows.flatMap((x, row) => (x.kind === key ? x.old.flatMap((u) => r.old[u] ?? []).flatMap((id) => (items.has(id) ? [{ row, m: items.get(id)! }] : [])) : []));
    const solid = key === 'removed';
    const positions = new Float32Array(solid ? list.reduce((n, { m }) => n + m.positions.length, 0) : 0);
    const indices = new Uint32Array(solid ? list.reduce((n, { m }) => n + (m.indices?.length ?? 0), 0) : 0);
    const pen = new Dashes();
    const lines = new Map<Float32Array, Float32Array>();
    const [tris, segs]: number[][] = [[], []];
    let [nv, ni] = [0, 0];
    for (const { row, m } of list) {
      const M = placed(m.matrix);
      const o = m.origin ?? [0, 0, 0];
      const at = (p: ArrayLike<number>, i: number): V3 => {
        const [x, y, z] = [p[i]! + o[0]!, p[i + 1]! + o[1]!, p[i + 2]! + o[2]!];
        return [0, 1, 2].map((c) => M[c]! * x + M[4 + c]! * y + M[8 + c]! * z + M[12 + c]! - origin[c]!) as V3;
      };
      if (solid && m.indices) {
        const first = nv / 3;
        tris!.push(ni / 3, row);
        for (let i = 0; i < m.positions.length; i += 3) positions.set(at(m.positions, i), nv + i);
        for (let i = 0; i < m.indices.length; i++) indices[ni + i] = first + m.indices[i]!;
        nv += m.positions.length;
        ni += m.indices.length;
      }
      // 삼각형으로만 적은 그물은 윤곽선이 없어 꺾인 모서리에서 뽑는다
      let edges = m.edges;
      if (!edges?.length && m.indices?.length) {
        const p = m.positions as Float32Array;
        edges = lines.get(p) ?? lines.set(p, creaseLines(p, m.indices)).get(p)!;
      }
      if (edges?.length) {
        segs!.push(pen.n / 6, row);
        pen.draw(edges, at);
      }
    }
    out[key] = { positions, indices, edges: pen.done(), tris: Uint32Array.from(tris!), segs: Uint32Array.from(segs!) };
  }
  return out;
}

/** 선분들을 점선 토막으로. 끝이 이어진 선분은 무늬도 이어 간다(곡선은 짧은 선분 여럿이다) */
class Dashes {
  private buf = new Float32Array(6 * 1024);
  n = 0;
  constructor(private readonly dashes = DASHES) {}

  draw(edges: ArrayLike<number>, at: (p: ArrayLike<number>, i: number) => V3): void {
    const [lo, hi]: V3[] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
    for (let i = 0; i + 2 < edges.length; i += 3) for (let c = 0; c < 3; c++) [lo![c], hi![c]] = [Math.min(lo![c]!, edges[i + c]!), Math.max(hi![c]!, edges[i + c]!)];
    // 배율은 행렬에 들어 있으니 놓은 뒤의 상자 대각선으로
    const [p, q] = [at(lo!, 0), at(hi!, 0)];
    const step = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) / this.dashes;
    const on = step * INK;
    let phase = 0;
    let last: V3 | null = null;
    for (let i = 0; i + 5 < edges.length; i += 6) {
      const [a, b] = [at(edges, i), at(edges, i + 3)];
      const d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const len = Math.hypot(...d);
      if (!last || Math.hypot(a[0] - last[0], a[1] - last[1], a[2] - last[2]) > step * 1e-3) phase = 0;
      last = b;
      if (!(len > 0 && step > 0)) continue;
      for (let t = 0; t < len; ) {
        const ink = phase < on;
        const go = Math.max(step * 1e-6, (ink ? on : step) - phase);
        const to = Math.min(len, t + go);
        if (ink) this.push([0, 1, 2].map((c) => a[c]! + (d[c]! * t) / len), [0, 1, 2].map((c) => a[c]! + (d[c]! * to) / len));
        phase += to - t;
        if (phase >= step * (1 - 1e-6)) phase = 0;
        t = to;
      }
    }
  }

  /** 끊지 않은 선분 하나 */
  line(a: V3, b: V3): void {
    this.push(a, b);
  }

  private push(a: readonly number[], b: readonly number[]): void {
    if (this.n + 6 > this.buf.length) {
      const more = new Float32Array(this.buf.length * 2);
      more.set(this.buf);
      this.buf = more;
    }
    this.buf.set(a, this.n);
    this.buf.set(b, this.n + 3);
    this.n += 6;
  }

  done(): Float32Array {
    return this.buf.slice(0, this.n);
  }
}
