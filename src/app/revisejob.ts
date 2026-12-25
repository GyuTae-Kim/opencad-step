/**
 * 앞 판과 견준 것을 부품 도면과 견적에 쓰는 재료로(595차 — DOM 없음, 견주기 워커 compare.worker.ts에서 돈다): 두 파일을 읽어 견주기(566차 compareparts.ts)와 같은 짝짓기로 부품마다의 짝을 내고,
 * 모양이 바뀐 짝에는 달라진 면(567차 facediff.ts)을 붙인다. 앞 판의 문서도 함께 돌려준다: 도면에 앞 판의 선과 치수를, 부품표와 견적에 앞 판의 개수와 무게를 적는다.
 *
 * - 번호 · 개체 번호 · 면의 나눔만 달라진 것은 바뀐 것이 아니다(shapesame.ts의 규칙 그대로)
 * - 파일을 한 번씩만 읽고 한 번 답한다. 그 뒤의 일(종류끼리 짝짓기 revise.ts, 도면 changes.ts)은 이 답만 본다
 */
import type { SpecLine } from '../attrdiff';
import { type ChangedPair, compareParts, type PartLink, skinDiff, unitMm } from '../compareparts';
import type { FaceDiff, FaceLine } from '../facediff';
import { type FaceSurfacePayload, packFaceSurfaces } from '../facesurf';
import { type M4, mul, transformPoint, type V3 } from '../math';
import { type Spot, spotRim } from '../meshskin';
import { applyProps } from '../scene';
import { skinOf } from '../shapesame';
import { type CompareRequest, faceDiff, readBoth } from './comparejob';
import type { ParseResult } from './protocol';

export interface ReviseRequest extends Omit<CompareRequest, 'id'> {
  id: number;
  type: 'revise';
}
/**
 * 달라진 것 하나: 면은 [그물 id, 면 번호](−1이면 그 그물의 모든 면). spot은 삼각형으로 적은 형상의 달라진 자리(loops — 지금 문서의 세계, 장면 단위), body는 바디 하나가 옮겨지거나(move) 더해지거나 빠진 것,
 * shape는 어느 면이 달라졌는지 말할 수 없는 것(부품 전체)
 */
export interface ChangeLine extends Omit<FaceLine, 'now' | 'old' | 'gap' | 'what' | 'op'> {
  what: FaceLine['what'] | 'spot' | 'body' | 'shape';
  op?: FaceLine['op'] | 'back' | 'moved';
  gap?: number;
  now: [id: string, face: number][];
  old: [id: string, face: number][];
  loops?: { now: V3[][]; old: V3[][] };
}
export interface Link extends Pick<PartLink, 'old' | 'now' | 'kind' | 'moved' | 'mirror'> {
  spec: SpecLine[];
  /** 앞 판의 세계 → 지금 세계(저마다의 장면 단위) */
  over: number[];
  /** 모양이 바뀐 짝의 달라진 것들. 길이는 mm */
  lines: ChangeLine[];
}
export interface Revised {
  old: ParseResult;
  surfaces: FaceSurfacePayload | null;
  links: Link[];
  partial?: true;
}
export type ReviseResponse = { id: number; type: 'progress'; fraction: number; stage: string } | { id: number; type: 'revised'; result: Revised } | { id: number; type: 'error'; message: string; side?: 'old' | 'now'; detail?: string };

export async function reviseFiles(req: Omit<ReviseRequest, 'id' | 'type'>, onStep: (fraction: number, stage: string) => void = () => {}): Promise<Revised> {
  const { old, now, partial } = await readBoth(req, onStep);
  const stage = '달라진 것을 찾는 중';
  onStep(0.7, stage);
  const [a, b] = [old, now].map((x) => unitMm(x.scene.units)) as [number, number];
  let links: Link[] = [];
  compareParts(old, now, (f) => onStep(0.7 + 0.2 * f, stage), undefined, (list) => (links = list.map((l): Link => ({ old: l.old, now: l.now, kind: l.kind, moved: l.moved, ...(l.mirror ? { mirror: l.mirror } : {}), spec: l.spec, over: Array.from(mul(mul(scaled(1 / b), l.over), scaled(a))), lines: l.kind === 'same' ? [] : linesOf(l, b) }))));
  // 앞 판의 무게도 부품표와 같은 부피에서
  const { job } = old;
  while (job && !job.run(200)) onStep(0.9 + (0.1 * job.done) / job.total, stage);
  if (job) applyProps(old.scene, job.take(), job);
  const { props: _, surfaces: __, ...result } = old.result;
  // 3D에 그리지 않으므로 법선은 넘기지 않는다
  for (const m of result.scene.meshes) delete m.normals;
  return { old: result, surfaces: packFaceSurfaces(old.surfs), links, ...(partial ? { partial: true } : {}) };
}
const scaled = (k: number): M4 => Float64Array.of(k, 0, 0, 0, 0, k, 0, 0, 0, 0, k, 0, 0, 0, 0, 1);

/** 짝 하나의 달라진 것들. mm는 지금 장면의 단위 1이 몇 mm인지 */
function linesOf(l: PartLink, mm: number): ChangeLine[] {
  const whole = (ids: readonly string[]): ChangeLine['now'] => ids.map((id) => [id, -1]);
  const lump = (what: 'body' | 'shape', old: readonly string[], now: readonly string[], op?: ChangeLine['op'], move?: number): ChangeLine => ({ what, ...(op ? { op } : {}), n: 1, was: [], notes: [], ...(move ? { move } : {}), now: whole(now), old: whole(old) });
  const out: ChangeLine[] = [];
  for (const p of l.pairs) {
    const got = p.a.shape.skin || p.b.shape.skin ? spots(p, mm) : faces(p, faceDiff(p));
    out.push(...(got.length ? got : [lump('shape', p.a.ids, p.b.ids)]));
  }
  for (const { old, now, dist } of l.bodies) out.push(lump('body', old, now, !old.length ? 'new' : !now.length ? 'gone' : 'moved', dist));
  // 거울상 · 셈하지 못한 바디 · 견줄 수 없는 형상
  return out.length || l.kind === 'unknown' ? out : [lump('shape', l.old, l.now)];
}
const faces = ({ a, b }: ChangedPair, d: FaceDiff): ChangeLine[] => (d.why ? [] : d.lines.map(({ gap, now, old, ...x }): ChangeLine => ({ ...x, ...(gap ? { gap: gap.d } : {}), now: now.map(([k, f]) => [b.ids[k]!, f]), old: old.map(([k, f]) => [a.ids[k]!, f]) })));
function spots(p: ChangedPair, mm: number): ChangeLine[] {
  const d = skinDiff(p);
  if (!d || d.why) return [];
  const tol = Math.max(...[p.a, p.b].map((x) => skinOf(x.shape)!.tol));
  const go = (l: readonly (readonly V3[])[]): V3[][] => l.map((q) => q.map((v) => transformPoint(p.b.pose, v).map((x) => x / mm) as V3));
  const opOf = (s: Spot): ChangeLine['op'] => (s.back ? 'back' : !s.old.length ? 'new' : !s.now.length ? 'gone' : undefined);
  return d.spots.map((s): ChangeLine => { const op = opOf(s); return { what: 'spot', ...(op ? { op } : {}), n: 1, was: [], notes: [], ...(s.gap ? { gap: s.gap } : {}), now: [], old: [], loops: { now: go(spotRim(s.now, tol)), old: go(s.rim) } }; });
}
