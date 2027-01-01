/**
 * 전에 만든 부품 찾기의 일(617차 — DOM 없음, 워커 made.worker.ts에서 돈다): 지금 문서를 한 번 읽어 찾을 부품을 쥐고, 고른 파일들을 하나씩 읽어 견주고(made.ts) 놓는다. 읽는 길은 「파일 열기」와 같다(job.ts parseStepFile).
 *
 * - 파일 하나를 다 보면 그 파일의 줄만 넘기고 형상은 버린다: 파일이 많아도 쥐고 있는 것은 지금 문서와 파일 하나다. 겹쳐 볼 때는 그 파일만 다시 읽는다(마지막에 읽은 것은 쥐고 있다)
 * - 하나를 읽지 못해도 다음으로 간다. 읽지 못한 까닭은 그 파일의 줄에
 * - 전에 남긴 요약이 있고 거기 볼 것이 없으면 그 파일은 읽지 않는다. 거르는 함수가 같아(made.ts worth) 읽었을 때와 답이 같다
 */
import { type Half, type SpecLine, Specs } from '../attrdiff';
import { partKinds, type PartKind, type Side, unitMm, type Why } from '../compareparts';
import type { FaceRef } from '../facediff';
import { type M4, mul, transformPoint, type V3 } from '../math';
import { creaseLines } from '../meshskin';
import type { MassPropsJob, StepMeta } from '../scene';
import type { Shape } from '../shapesame';
import type { CompareFile, DetailLine } from './comparejob';
import { parseStepFile } from './job';
import { facts, type Hit, type HitKind, look, type Print, printOf, type Want, worth } from './made';
import { errorText, sceneHasGeometry } from './protocol';

/** 파일 하나의 요약: 이것만 브라우저에 남긴다(형상도 이름도 남기지 않는다) */
export interface MadeSum {
  v: 1;
  parts: { body?: true; print: Print | null }[];
}
export interface MadeFile extends CompareFile {
  known?: MadeSum;
}
export interface MadeNow extends CompareFile {
  hidden: boolean;
  placements?: number;
}
export interface MadeFind extends Want {
  id: number;
  type: 'find';
  now: MadeNow;
  /** 찾을 부품의 그물들. null이면 문서의 모든 부품 */
  picks: string[] | null;
  files: MadeFile[];
}
export interface MadeShow extends Want {
  id: number;
  type: 'show';
  now: MadeNow;
  picks: string[] | null;
  file: CompareFile;
  part: number;
  target: number;
}
/** 찾을 부품 하나 */
export interface MadeTarget {
  name: string;
  count: number;
  body?: true;
  /** 고른 자리(아니면 처음 놓인 자리)의 그물들 */
  ids: string[];
  /** 닫힌 입체가 아니어서 견줄 수 없다 */
  why?: Why;
}
/** 찾은 것 하나 */
export interface MadeRow {
  target: number;
  /** 고른 파일의 차례와, 그 파일의 부품 차례 */
  file: number;
  part: number;
  name: string;
  count: number;
  body?: true;
  kind: HitKind;
  mirror?: true;
  scale?: number;
  share: number;
  off?: number;
  mesh?: true;
  many?: true;
  why?: Hit['why'];
  trims: number;
  /** 다른 것들(전에 만든 것 → 지금) */
  lines: DetailLine[];
  spec: SpecLine[];
  unknown: ('material' | 'pmi')[];
}
/** 겹쳐 그릴 것. 좌표는 지금 문서의 장면 단위로 origin에서 잰 값 */
export interface MadeOverlay {
  origin: V3;
  /** 전에 만든 것의 모서리(선분마다 xyz 둘) */
  edges: Float32Array;
  /** 지금 부품에서 다른 면과 전에 만든 것에서 다른 면의 삼각형(xyz 셋씩) */
  now: Float32Array;
  old: Float32Array;
  ids: string[];
  /** 둘러싼 상자(장면 단위) */
  box: { min: V3; max: V3 };
}
export type MadeResponse =
  | { id: number; type: 'progress'; fraction: number; stage: string; file?: number }
  | { id: number; type: 'targets'; targets: MadeTarget[] }
  /** 파일 하나를 다 봤다. self는 지금 연 바로 그 파일, skipped는 남긴 요약으로 읽지 않은 것 */
  | { id: number; type: 'file'; file: number; parts: number; rows: MadeRow[]; sum?: MadeSum; skipped?: true; self?: true; fail?: string; lost?: number }
  | { id: number; type: 'found' }
  | { id: number; type: 'shown'; overlay: MadeOverlay | null }
  | { id: number; type: 'error'; message: string };

interface Read {
  side: Side;
  kinds: PartKind[];
  prints: (Print | null)[];
  /** 치수 · 공차가 붙은 부품의 번호(kinds의 차례) */
  noted: boolean[];
}
async function readParts({ name, data }: CompareFile, bytes: ArrayBuffer | null, onStep: (f: number) => void, more: { hidden?: boolean; placements?: number | undefined } = {}): Promise<Read> {
  let job: MassPropsJob | null = null;
  const { scene } = await parseStepFile(name, bytes ?? (await data.arrayBuffer()), (f) => onStep(0.8 * f), { ...(more.hidden ? { hidden: true } : {}), ...(more.placements ? { placements: more.placements } : {}), pmiSplit: true }, (j) => (job = j));
  if (!sceneHasGeometry(scene)) throw new Error('그릴 형상(B-rep·삼각형)을 찾지 못했습니다.');
  const side: Side = { scene, jobs: (job as MassPropsJob | null)?.sources() ?? new Map() };
  let done = 0;
  const kinds = partKinds(side, () => onStep(0.8 + (0.2 * ++done) / Math.max(1, side.jobs.size)));
  const meta = scene.meta as unknown as StepMeta;
  const notes = meta.pmi?.semantic ?? [];
  return {
    side, kinds, prints: kinds.map((k) => k.part && printOf(k.part.shape)),
    noted: kinds.map((k) => {
      if (!notes.length) return false;
      const own = new Set(k.half.bodies.flatMap((b) => Array.from(meta.faceTables?.[b.table]?.stepIds ?? [])));
      return notes.some((r) => (r.faces ?? []).some((f) => own.has(f)) || (!!k.half.def && r.split?.owner === k.half.def));
    }),
  };
}

/** 지금 문서와 찾을 부품들 */
interface Now extends Read {
  targets: { kind: PartKind; print: Print | null; at: number; place: PartKind['places'][number] }[];
  bytes: ArrayBuffer;
}
function targetsOf(r: Read, picks: readonly string[] | null): Now['targets'] {
  const all = r.kinds.map((kind, at) => ({ kind, print: r.prints[at]!, at, place: kind.places[0]! }));
  if (!picks) return all.filter((x) => !x.kind.body);
  const want = new Set(picks);
  const left = new Set(picks);
  const out: Now['targets'] = [];
  // 부품을 통째로 골랐으면 부품으로, 바디만 골랐으면 그 바디로
  for (const body of [false, true]) for (const x of all) {
    if (!!x.kind.body !== body) continue;
    const place = x.kind.places.find((p) => p.ids.some((id) => left.has(id)) && x.kind.half.bodies.length > 0 && p.ids.filter((id) => want.has(id)).length >= x.kind.half.bodies.length);
    if (!place) continue;
    out.push({ ...x, place });
    for (const p of x.kind.places) for (const id of p.ids) left.delete(id);
  }
  return out;
}

/** 줄 하나로: 면은 화면에 넘기지 않는다(겹쳐 볼 때 다시 셈한다) */
function linesOf(hit: Hit): DetailLine[] {
  const none = { now: [], segs: [0, 0] as [number, number], box: [[0, 0, 0], [0, 0, 0]] as [V3, V3] };
  if (hit.skin) return hit.skin.spots.map((s): DetailLine => ({ what: 'spot', ...(s.back ? { op: 'back' as const } : !s.old.length ? { op: 'new' as const } : !s.now.length ? { op: 'gone' as const } : {}), n: 1, was: [], notes: [], faces: 0, ...(s.gap ? { gap: s.gap } : {}), ...none }));
  return hit.lines.map(({ now, old, gap, ...l }): DetailLine => ({ ...l, ...none, faces: now.length || old.length, ...(gap ? { gap: gap.d } : {}) }));
}

/** 파일을 하나씩 읽어 찾고, 찾은 것을 겹쳐 그릴 재료를 낸다 */
export class Finder {
  private now: { key: string; got: Now } | null = null;
  private last: { data: Blob; got: Read } | null = null;

  private async open(now: MadeNow, picks: string[] | null, onStep: (f: number) => void): Promise<Now> {
    const key = `${now.hidden}|${now.placements ?? ''}`;
    if (this.now?.key !== key) {
      const bytes = await now.data.arrayBuffer();
      this.now = { key, got: { ...(await readParts(now, bytes, onStep, now)), targets: [], bytes } };
    }
    this.now.got.targets = targetsOf(this.now.got, picks);
    return this.now.got;
  }

  /** between은 파일 사이마다 기다린다(그사이 물은 겹쳐 보기를 먼저 답하게) */
  async find(req: Omit<MadeFind, 'id' | 'type'>, say: (m: MadeResponse extends infer R ? (R extends { id: number } ? Omit<R, 'id'> : never) : never) => void, between: () => Promise<void> = () => Promise.resolve()): Promise<void> {
    const { files, gap, share } = req;
    const total = files.length + 1;
    const now = await this.open(req.now, req.picks, (f) => say({ type: 'progress', fraction: f / total, stage: '지금 문서를 읽는 중' }));
    say({ type: 'targets', targets: now.targets.map(({ kind: k, place }) => ({ name: k.name, count: k.places.length, ...(k.body ? { body: true as const } : {}), ids: place.ids, ...(k.part ? {} : { why: k.why ?? 'open' }) })) });
    for (let i = 0; i < files.length; i++) {
      await between();
      const f = files[i]!;
      say({ type: 'progress', fraction: (i + 1) / total, stage: '파일 읽는 중', file: i });
      const could = (p: Print | null): boolean => !!p && now.targets.some((t) => t.print && worth(p, t.print, gap, share));
      if (f.known && !f.known.parts.some((p) => could(p.print))) {
        say({ type: 'file', file: i, parts: f.known.parts.filter((p) => !p.body).length, rows: [], skipped: true, lost: f.known.parts.filter((p) => !p.print && !p.body).length });
        continue;
      }
      try {
        const bytes = await f.data.arrayBuffer();
        if (same(bytes, now.bytes)) {
          say({ type: 'file', file: i, parts: 0, rows: [], self: true });
          continue;
        }
        const got = await readParts(f, bytes, (x) => say({ type: 'progress', fraction: (i + 1 + 0.9 * x) / total, stage: '파일 읽는 중', file: i }));
        this.last = { data: f.data, got };
        const rows = this.match(now, got, { gap, share }, i);
        say({ type: 'file', file: i, parts: got.kinds.filter((k) => !k.body).length, rows, lost: got.kinds.filter((k) => !k.part && !k.body).length, sum: { v: 1, parts: got.kinds.map((k, j) => ({ ...(k.body ? { body: true as const } : {}), print: got.prints[j]! })) } });
      } catch (e) {
        say({ type: 'file', file: i, parts: 0, rows: [], fail: errorText(e) });
      }
    }
    say({ type: 'found' });
  }

  private match(now: Now, got: Read, want: Want, file: number): MadeRow[] {
    const rows: MadeRow[] = [];
    let specs: Specs | null = null;
    now.targets.forEach((t, target) => got.kinds.forEach((k, part) => {
      const print = got.prints[part];
      if (!k.part || !print || !t.kind.part || !t.print || !worth(print, t.print, want.gap, want.share)) return;
      const hit = look(k.part, t.kind.part, want, { c: print, t: t.print });
      if (!hit) return;
      const plain = (hit.kind === 'same' || hit.kind === 'near') && !hit.mirror && !hit.why;
      const at = (x: PartKind): number[] => x.part!.ids.map((id) => x.half.bodies.findIndex((b) => b.mesh.id === id));
      specs ??= new Specs([got.side.scene, now.side.scene], [got, now].map((r) => r.kinds.flatMap((x): Half[] => (x.body ? [] : [x.half]))) as [Half[], Half[]], unitMm(now.side.scene.units));
      const lines = specs.part({ a: k.half, b: t.kind.half, links: () => (plain ? [{ a: { shape: k.part!.shape, at: at(k) }, b: { shape: t.kind.part!.shape, at: at(t.kind) }, T: hit.T, ...(hit.links ? { links: hit.links } : {}) }] : []) });
      // 겹쳐 놓지 못한 짝에서는 어느 면의 치수인지 몰라 재질만
      const noted = [plain && got.noted[part]!, plain && now.noted[t.at]!] as const;
      const { kind, mirror, scale, share, off, mesh, many, why, trims } = hit;
      rows.push({ target, file, part, name: k.name, count: k.places.length, ...(k.body ? { body: true as const } : {}), kind, ...(mirror ? { mirror } : {}), ...(scale ? { scale } : {}), share, ...(off === undefined ? {} : { off }), ...(mesh ? { mesh } : {}), ...(many ? { many } : {}), ...(why ? { why } : {}), trims, lines: linesOf(hit), ...facts(lines, k, t.kind, noted) });
    }));
    // 바디가 여럿인 부품과 그 바디가 함께 걸리면 더 맞는 쪽만
    const inside = (a: MadeRow, b: MadeRow): boolean => { const ids = got.kinds[b.part]!.places.flatMap((p) => p.ids); return got.kinds[a.part]!.places[0]!.ids.every((id) => ids.includes(id)); };
    return rows.filter((r) => !rows.some((q) => q.target === r.target && !q.body !== !r.body && (r.body ? inside(r, q) : inside(q, r)) && rankOf(q) < rankOf(r)));
  }

  /** 찾은 것 하나를 지금 부품 위에 겹쳐 그릴 재료로. 겹칠 자리가 없으면 null */
  async show(req: Omit<MadeShow, 'id' | 'type'>, onStep: (f: number) => void = () => {}): Promise<MadeOverlay | null> {
    const now = await this.open(req.now, req.picks, (f) => onStep(0.5 * f));
    if (this.last?.data !== req.file.data) this.last = { data: req.file.data, got: await readParts(req.file, null, (f) => onStep(0.5 + 0.5 * f)) };
    const k = this.last.got.kinds[req.part];
    const t = now.targets[req.target];
    if (!k?.part || !t?.kind.part) return null;
    const hit = look(k.part, t.kind.part, req);
    if (!hit || hit.why === 'pose') return null;
    const mm = unitMm(now.side.scene.units);
    return overlay(k.part.shape, t.kind.part.shape, hit, t.place.pose, mm, t.place.ids);
  }
}
const ORDER: readonly HitKind[] = ['same', 'mirror', 'scaled', 'doubt', 'near'];
/** 가까운 차례: 같은 것 · 거울 짝 · 배율만 다른 것 · 가리지 못한 것 · 조금 다른 것은 같은 정도가 큰 것부터 */
export const rankOf = (r: Pick<MadeRow, 'kind' | 'share'>): number => ORDER.indexOf(r.kind) + (r.kind === 'near' ? 1 - r.share : 0);
/** 두 파일이 바이트까지 같은지 */
function same(a: ArrayBuffer, b: ArrayBuffer): boolean {
  if (a.byteLength !== b.byteLength) return false;
  const [x, y] = [new Uint8Array(a), new Uint8Array(b)];
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
  return true;
}

/** pose는 지금 부품의 모양 좌표 → 세계(mm) */
export function overlay(c: Shape, t: Shape, hit: Hit, pose: M4, mm: number, ids: string[]): MadeOverlay {
  const [min, max]: [V3, V3] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  const put = (out: number[], M: M4, p: V3): void => {
    const q = transformPoint(M, p);
    for (let k = 0; k < 3; k++) {
      const v = q[k]! / mm;
      out.push(v);
      if (v < min[k]!) min[k] = v;
      if (v > max[k]!) max[k] = v;
    }
  };
  const over = mul(pose, hit.T);
  const [edges, now, old]: number[][] = [[], [], []];
  c.bodies.forEach(({ job, xf }) => {
    const M = mul(over, xf);
    const seen = new Set<number>();
    for (const f of job.faces) for (const l of f.loopEdges) for (const { eid, poly } of l) {
      if (seen.has(eid)) continue;
      seen.add(eid);
      for (let i = 1; i < poly.length; i++) for (const p of [poly[i - 1]!, poly[i]!]) put(edges!, M, [p[0]!, p[1]!, p[2]!]);
    }
    if (seen.size) return;
    const l = creaseLines(job.P as Float32Array, job.I as Uint32Array);
    for (let i = 0; i + 2 < l.length; i += 3) put(edges!, M, [l[i]!, l[i + 1]!, l[i + 2]!]);
  });
  const faces = (s: Shape, M: M4, list: readonly FaceRef[], out: number[]): void => {
    for (const [b, f] of list) {
      const { job, xf } = s.bodies[b]!;
      const N = mul(M, xf);
      for (let i = job.faceTri[f]! * 3; i < job.faceTri[f + 1]! * 3; i++) {
        const k = job.I[i]! * 3;
        put(out, N, [job.P[k]!, job.P[k + 1]!, job.P[k + 2]!]);
      }
    }
  };
  for (const l of hit.lines) {
    faces(t, pose, l.now, now!);
    faces(c, over, l.old, old!);
  }
  for (const s of hit.skin?.spots ?? []) for (const [list, out] of [[s.now, now!], [s.old, old!]] as const) for (const q of list) for (let i = 1; i + 1 < q.length; i++) for (const p of [q[0]!, q[i]!, q[i + 1]!]) put(out, pose, p);
  // 상자는 지금 부품까지
  t.bodies.forEach(({ job, xf }) => { const M = mul(pose, xf); const none: number[] = []; for (let i = 0; i < job.I.length; i++) { const k = job.I[i]! * 3; put(none, M, [job.P[k]!, job.P[k + 1]!, job.P[k + 2]!]); none.length = 0; } });
  const origin = min.map((v, k) => (v + max[k]!) / 2) as V3;
  const from = (l: number[]): Float32Array => Float32Array.from(l, (v, i) => v - origin[i % 3]!);
  return { origin, edges: from(edges!), now: from(now!), old: from(old!), ids, box: { min, max } };
}
