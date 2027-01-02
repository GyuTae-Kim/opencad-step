/**
 * 정보를 지운 STEP의 물음(625차 — 순수, DOM 없음): 문서의 제품 나무에서 담을 자리와 뺄 자리를 가르고, 부품마다 새 이름을 매기고, 다시 연 파일과 견줄 것(바디 · 삼각형 · 부피 · 상자)을 잰다.
 * 화면(scrubview.ts)과 견주기 워커(scrubjob.ts)가 함께 쓴다
 */
import type { Mesh3d } from 'opencad-viewer3d/types';
import type { ProductNode, StepDoc } from './doc';

/** 이름을 적지 않았을 때의 새 조립 이름 */
export const DEFAULT_LABEL = 'assembly';

/** 놓인 자리 하나에서 잰 것(장면의 좌표) */
export interface Seen {
  bodies: number;
  triangles: number;
  volume: number;
  box: [number, number, number, number, number, number];
  /** 상자의 가장 긴 쪽 */
  reach: number;
}
/** 그물들이 놓인 자리에서 차지하는 상자와 부피. 일의 양은 삼각형의 수 */
export function seenOf(meshes: readonly Pick<Mesh3d, 'positions' | 'indices' | 'matrix' | 'origin'>[]): Seen {
  const box: Seen['box'] = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  let [triangles, volume] = [0, 0];
  for (const { positions: P, indices: I, matrix: M, origin: o = [0, 0, 0] } of meshes) {
    const n = P.length / 3;
    const X = new Float64Array(n * 3);
    for (let i = 0; i < n * 3; i += 3) {
      const [x, y, z] = [P[i]! + o[0]!, P[i + 1]! + o[1]!, P[i + 2]! + o[2]!];
      const q = M ? [M[0]! * x + M[4]! * y + M[8]! * z + M[12]!, M[1]! * x + M[5]! * y + M[9]! * z + M[13]!, M[2]! * x + M[6]! * y + M[10]! * z + M[14]!] : [x, y, z];
      for (let k = 0; k < 3; k++) {
        X[i + k] = q[k]!;
        if (q[k]! < box[k]!) box[k] = q[k]!;
        if (q[k]! > box[k + 3]!) box[k + 3] = q[k]!;
      }
    }
    const many = I ? I.length : n;
    triangles += many / 3;
    // 열린 면의 부피도 어느 점에서 재는지에 따라 달라지지 않게 첫 꼭짓점에서
    const [a0, a1, a2] = [X[0]!, X[1]!, X[2]!];
    for (let t = 0; t < many; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => (I ? I[t + k]! : t + k) * 3) as [number, number, number];
      const [ax, ay, az, bx, by, bz, cx, cy, cz] = [X[a]! - a0, X[a + 1]! - a1, X[a + 2]! - a2, X[b]! - a0, X[b + 1]! - a1, X[b + 2]! - a2, X[c]! - a0, X[c + 1]! - a1, X[c + 2]! - a2];
      volume += (ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)) / 6;
    }
  }
  return { bodies: meshes.length, triangles, volume, box, reach: meshes.length ? Math.max(box[3] - box[0], box[4] - box[1], box[5] - box[2]) : 0 };
}

/** 형상이 바로 놓인 자리 하나 */
export interface Place {
  node: ProductNode;
  /** 파일이 숨기지 않은 그물들 */
  ids: string[];
  /** 화면에서 모두 숨겼는지 · 일부만 숨겼는지 */
  off: boolean;
  part: boolean;
  /** 고른 것이거나 고른 하위 조립의 아래 */
  picked: boolean;
}
export interface Places {
  list: Place[];
  /** 제품에 매이지 않아 담지 못하는 바디, 선 형상만 있는 부품, 형상이 다른 파일에 있는 부품의 수 */
  loose: number;
  wires: number;
  outside: number;
}
/** 문서의 자리들. chosen은 고른 마디들 */
export function placesOf(d: Pick<StepDoc, 'products' | 'vis'>, chosen: readonly ProductNode[]): Places {
  const out: Places = { list: [], loose: 0, wires: 0, outside: 0 };
  const top = new Set(chosen);
  const walk = (n: ProductNode, picked: boolean): void => {
    const on = picked || top.has(n);
    const ids = n.meshIds.filter((id) => !/^step-h\d/.test(id));
    if (n.files) out.outside++;
    else if (n.def === undefined) out.loose += ids.length;
    else if (ids.length) {
      const shown = ids.filter((id) => d.vis.on(id)).length;
      out.list.push({ node: n, ids, off: !shown, part: shown > 0 && shown < ids.length, picked: on });
    } else if (n.lineIds?.length) out.wires++;
    for (const k of n.children) walk(k, on);
  };
  for (const n of d.products) walk(n, false);
  return out;
}

/** 무엇을 담을지: 보이는 것 · 고른 것을 뺀 나머지 · 고른 것만 · 모두 */
export type Which = 'shown' | 'rest' | 'picked' | 'all';
export const keeps = (x: Place, which: Which): boolean => (which === 'all' ? true : which === 'shown' ? !x.off : which === 'picked' ? x.picked : !x.picked);

/** 이름 표의 한 줄. to가 비면 뺀 부품이다 */
export interface NameRow {
  to: string;
  from: string;
  id: string;
  kept: number;
  cut: number;
}
export interface Kept {
  def: number;
  id: string;
  name: string;
  places: Place[];
}
const nameOf = (n: ProductNode): string => n.name || n.productId;
/** 담을 부품들(종류마다 한 번)과 이름 표. 번호는 담는 것에만 차례로 매긴다: 빠진 번호가 뺀 부품의 수를 말하지 않게. drop은 따로 뺀 자리들(626차) */
export function partsOf(list: readonly Place[], which: Which, named: boolean, drop: ReadonlySet<Place> = new Set()): { parts: Kept[]; rows: NameRow[] } {
  const by = new Map<number, { in: Place[]; out: Place[] }>();
  for (const x of list) {
    const had = by.get(x.node.def!) ?? by.set(x.node.def!, { in: [], out: [] }).get(x.node.def!)!;
    (keeps(x, which) && !drop.has(x) ? had.in : had.out).push(x);
  }
  const many = [...by.values()].filter((x) => x.in.length).length;
  const wide = Math.max(3, String(many).length);
  const parts: Kept[] = [];
  const rows: NameRow[] = [];
  for (const [def, x] of by) {
    const n = (x.in[0] ?? x.out[0])!.node;
    const no = `Part ${String(parts.length + 1).padStart(wide, '0')}`;
    if (x.in.length) parts.push({ def, id: named ? n.productId || nameOf(n) : no, name: named ? nameOf(n) || no : no, places: x.in });
    rows.push({ to: x.in.length ? parts[parts.length - 1]!.name : '', from: nameOf(n), id: n.productId, kept: x.in.length, cut: x.out.length });
  }
  return { parts, rows };
}
