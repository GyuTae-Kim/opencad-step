/**
 * 공차 쌓기의 사슬을 이름 붙여 기억하기(600차 — 공차 쌓기 조각): 고른 면 · 방향 · 넣은 공차와 잰 값 · 요구를 이 브라우저에 남기고, 파일을 다시 열면 같은 면을 찾아 잇는다.
 *
 * - 면은 STEP 번호로 먼저 찾고, 그 자리의 면이 남긴 것과 같은 모양일 때만 그것으로 본다: 고쳐 내보낸 파일은 번호가 새로 매겨져, 같은 번호가 다른 면이기도 하다
 * - 아니면 이름이 같은 부품에서 같은 꼴 · 같은 방향의 가장 가까운 면을 찾는다. 부품 크기의 10분의 1보다 멀면 없는 것으로 본다. 하나라도 없으면 사슬을 열지 않고 몇 번째 면인지 말한다
 */
import type { V3 } from '../math';
import type { Tol } from './inspect';
import type { Link, Way } from './stack';
import { type Body1, readFace, type Seen } from './stackface';
import { safeLocalStorage } from './theme';

/** 남긴 면 하나: 어느 것인지와 그 모양 */
export interface KeptFace {
  mesh: string;
  step: number;
  file?: string;
  /** 부품의 이름(고친 파일에서 찾을 때) */
  name: string;
  kind: 'plane' | 'round';
  at: V3;
  dir?: V3;
  r?: number;
  inner?: boolean;
}
export interface KeptStack {
  key: string;
  v: 1;
  name: string;
  file: string;
  at: number;
  way: Way;
  soft: boolean;
  /** 요구하는 틈의 글(없으면 빈 글) */
  need: [string, string];
  faces: KeptFace[];
  /** 치수마다 넣은 것. 치수는 무엇인지와 면의 차례로 가른다 */
  sets: { what: Link['what']; faces: number[]; own?: Tol | null; got?: string; straight?: boolean; use?: 'file' | 'shape' }[];
  /** 기억할 때의 공칭과 파일의 공차(624차): 고친 파일에서 달라진 치수를 말할 때 */
  sizes?: { what: Link['what']; faces: number[]; nominal: string; tol: string }[];
  /** 직접 넣은 줄 */
  extras?: { name: string; nominal: string; tol: Tol | null }[];
  /** 조립하면 맞닿는다고 표시한 데(「3 ↔ 4」) */
  joined?: string[];
}
const HEAD = 'opencad-step.stack.';

/** 남겨 둔 사슬들(최근 것부터). 읽지 못하는 것은 건너뛴다 */
export function keptStacks(): KeptStack[] {
  const store = safeLocalStorage();
  const out: KeptStack[] = [];
  for (let i = 0; i < (store?.length ?? 0); i++)
    try {
      const key = store!.key(i) ?? '';
      if (!key.startsWith(HEAD)) continue;
      const k = JSON.parse(store!.getItem(key) ?? '') as KeptStack;
      if (k.v === 1 && Array.isArray(k.faces) && Array.isArray(k.sets) && Array.isArray(k.need)) out.push({ ...k, key });
    } catch {
      // 다른 판의 앱이 적었거나 깨진 값
    }
  return out.sort((a, b) => b.at - a.at);
}
/** 남긴다. 같은 파일에 같은 이름이 있으면 그 자리에. 남기지 못했으면 false */
export function keepStack(x: Omit<KeptStack, 'key' | 'v' | 'at'>): boolean {
  const at = Date.now();
  const key = keptStacks().find((k) => k.file === x.file && k.name === x.name)?.key ?? `${HEAD}${at.toString(36)}`;
  try {
    const store = safeLocalStorage();
    store?.setItem(key, JSON.stringify({ ...x, v: 1, at }));
    return !!store;
  } catch {
    return false;
  }
}
export function dropStack(key: string): void {
  try {
    safeLocalStorage()?.removeItem(key);
  } catch {
    // 막힌 저장소에는 남은 것도 없다
  }
}

export const keptFace = (p: Seen, name: string): KeptFace => ({ mesh: p.mesh, step: p.stepId, ...(p.file ? { file: p.file } : {}), name, kind: p.use.kind, at: p.use.at, ...(p.use.dir ? { dir: p.use.dir } : {}), ...(p.use.r === undefined ? {} : { r: p.use.r }), ...(p.use.inner === undefined ? {} : { inner: p.use.inner }) });

const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
/** 같은 꼴 · 같은 방향이면 두 면이 떨어진 거리(평면은 수직으로, 둥근 면은 축 사이와 반지름의 차), 아니면 Infinity */
function away(k: KeptFace, { use: f }: Seen): number {
  if (k.kind !== f.kind || !k.inner !== !f.inner || !k.dir !== !f.dir) return Infinity;
  const turn = k.dir ? dot(k.dir, f.dir!) : 1;
  if ((k.kind === 'plane' ? turn : Math.abs(turn)) < 1 - 1e-6) return Infinity;
  const w = sub(f.at, k.at);
  if (k.kind === 'plane') return Math.abs(dot(w, k.dir!));
  // 축을 따라 어긋난 것은 같은 축이다
  const s = k.dir ? dot(w, k.dir) : 0;
  return Math.hypot(...(k.dir ? sub(w, [k.dir[0] * s, k.dir[1] * s, k.dir[2] * s]) : w)) + Math.abs(f.r! - k.r!);
}
/** 남긴 면들을 지금 파일에서 찾는다. 못 찾은 면은 lost(차례), 자리나 크기가 달라진 면은 moved. nameOf는 그물이 든 부품의 이름, near는 같은 자리로 볼 거리 */
export function findFaces(kept: readonly KeptFace[], bodies: readonly Body1[], kinds: readonly string[], nameOf: (mesh: string) => string, near: number): { faces: (Seen | null)[]; lost: number[]; moved: number[] } {
  const moved: number[] = [];
  const read = new Map<string, Seen[]>();
  const facesOf = (b: Body1): Seen[] => {
    let l = read.get(b.mesh.id);
    if (!l) read.set(b.mesh.id, (l = b.table.stepIds.length ? Array.from({ length: b.table.triStart.length - 1 }, (_, f) => readFace(b, f, kinds)).filter((x): x is NonNullable<typeof x> => !!x) : []));
    return l;
  };
  const faces = kept.map((k, i): Seen | null => {
    const file = k.file ? { file: k.file } : {};
    const own = bodies.find((b) => b.mesh.id === k.mesh);
    const same = own && facesOf(own).find((x) => x.stepId === k.step && away(k, x) <= near);
    if (same) return { ...same, ...file };
    let best: { x: Seen; d: number; side: number; b: Body1 } | null = null;
    for (const b of bodies) {
      if (nameOf(b.mesh.id) !== k.name) continue;
      for (const x of facesOf(b)) {
        const d = away(k, x);
        // 한 평면을 나눈 면들은 떨어진 거리가 같다: 고른 데에 가까운 것으로
        const side = Math.hypot(...sub(x.use.at, k.at));
        if (d < Infinity && (!best || d < best.d - near || (d <= best.d + near && side < best.side))) best = { x, d, side, b };
      }
    }
    if (!best) return null;
    const { positions: P } = best.b.mesh;
    const [lo, hi] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
    for (let q = 0; q < P.length; q++) [lo[q % 3], hi[q % 3]] = [Math.min(lo[q % 3]!, P[q]!), Math.max(hi[q % 3]!, P[q]!)];
    if (best.d > 0.1 * Math.hypot(hi[0]! - lo[0]!, hi[1]! - lo[1]!, hi[2]! - lo[2]!)) return null;
    if (best.d > near) moved.push(i);
    return { ...best.x, ...file };
  });
  return { faces, lost: faces.flatMap((x, i) => (x ? [] : [i])), moved };
}
