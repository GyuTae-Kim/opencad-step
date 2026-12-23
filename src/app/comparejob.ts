/**
 * 앞 판과 견주기의 일(566차 — DOM 없음, 견주기 워커 compare.worker.ts에서 돈다): 두 파일을 「파일 열기」와 같은 길(job.ts parseStepFile)로 읽어
 * 견주고(compareparts.ts), 화면이 지금 문서 위에 겹쳐 그릴 앞 판의 형상을 갈래마다 한 벌로 굽는다.
 * 그물 수가 많아도 화면이 더할 것은 셋뿐이다(코어 setMesh는 부를 때마다 장면의 그물 수만큼 돈다)
 */
import type { Mesh3d } from 'opencad-viewer3d/types';
import { compareParts, type CompareResult, type CompareRow, type Side, unitMm } from '../compareparts';
import { mul, type M4, scaleTranslation, type V3 } from '../math';
import { OUTSIDE, TRUNCATED_WARNING, UNREAD } from '../messages';
import type { MassPropsJob } from '../scene';
import { parseStepFile } from './job';
import { emptyReason, errorText, sceneHasGeometry } from './protocol';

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

/** 파일 둘을 읽고 견준다 */
export async function compareFiles(req: Omit<CompareRequest, 'id'>, onStep: (fraction: number, stage: string) => void = () => {}): Promise<CompareDone> {
  const cut: boolean[] = [];
  const read = async (side: 'old' | 'now', from: number, stage: string): Promise<Side> => {
    try {
      let job: MassPropsJob | null = null;
      const file = req[side];
      onStep(from, stage);
      const { scene } = await parseStepFile(file.name, await file.data.arrayBuffer(), (f) => onStep(from + 0.35 * f, stage), { hidden: req.hidden }, (j) => (job = j));
      if (!sceneHasGeometry(scene)) throw new ReadFailed(side, '그릴 형상(B-rep·삼각형)을 찾지 못했습니다.', emptyReason(scene));
      cut.push(!!scene.warnings?.some((w) => w === TRUNCATED_WARNING || w.startsWith(OUTSIDE) || w.startsWith(UNREAD) || /^조립 (자리가|깊이가) /.test(w)));
      return { scene, jobs: (job as MassPropsJob | null)?.sources() ?? new Map() };
    } catch (e) {
      throw e instanceof ReadFailed ? e : new ReadFailed(side, errorText(e));
    }
  };
  const old = await read('old', 0, '앞 판을 읽는 중');
  const now = await read('now', 0.35, '지금 문서를 읽는 중');
  const stage = '달라진 것을 찾는 중';
  onStep(0.7, stage);
  const r = compareParts(old, now, (f) => onStep(0.7 + 0.28 * f, stage));
  const origin = middle(r.rows, unitMm(now.scene.units));
  let layers: CompareDone['layers'];
  try {
    layers = bakeOld(old.scene, r, unitMm(now.scene.units), origin);
  } catch (e) {
    if (!(e instanceof RangeError)) throw e;
  }
  const { rows, same, total, shift } = r;
  return { rows, same, total, ...(shift ? { shift } : {}), units: [old.scene.units, now.scene.units], origin, ...(layers ? { layers } : {}), ...(cut.some(Boolean) ? { partial: true } : {}) };
}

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

/** 점선 무늬: 형상 크기를 이만큼 나눈 것이 한 마디, 그 가운데 긋는 몫 */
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
      if (m.edges?.length) {
        segs!.push(pen.n / 6, row);
        pen.draw(m.edges, at);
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

  draw(edges: Float32Array, at: (p: ArrayLike<number>, i: number) => V3): void {
    const [lo, hi]: V3[] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
    for (let i = 0; i + 2 < edges.length; i += 3) for (let c = 0; c < 3; c++) [lo![c], hi![c]] = [Math.min(lo![c]!, edges[i + c]!), Math.max(hi![c]!, edges[i + c]!)];
    // 배율은 행렬에 들어 있으니 놓은 뒤의 상자 대각선으로
    const [p, q] = [at(lo!, 0), at(hi!, 0)];
    const step = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) / DASHES;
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
