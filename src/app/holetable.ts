/**
 * 구멍 표의 셈(557 · 560차 — 564차에 holesview.ts에서 떼어 냈다. 순수, DOM 없음): 찾은 구멍(holes.ts)을 제품 나무의 자리마다 세어 부품별로 같은 규격을 한 줄로 묶고, 규격마다 글자(A · B …),
 * 구멍마다 번호(A1 · A2 …)를 붙인다. 속성 탭의 표 · CSV · 3D 번호(holesview.ts)와 투영도의 구멍 표(holesheet.ts — 투영도 워커)가 이 셈 하나를 쓰므로 꼬리표와 값이 갈리지 않는다.
 *
 * 차례: 부품과 놓인 자리는 제품 나무(화면) 차례, 한 부품 안의 규격은 지름 → 관통 먼저 → 깊이 → 단, 같은 규격의 구멍은 위(Z) → 뒤(Y) → 왼쪽(X). 564차: 값이 파일 반올림만큼 다른 것은 같은
 * 값으로 쳐서 다음 칸으로 가린다 — 전에는 좌표를 칸으로 반올림해, 1e-12만 달라도 칸의 경계에 걸리면 차례가 바뀌었고, 지름 · 깊이까지 같은 규격은 파일에 적힌 차례였다
 */
import type { Mesh3d } from 'opencad-viewer3d/types';
import { shapeKind } from '../facekind';
import type { EdgeIndex, FaceIndex, ProductNode } from './doc';
import type { Hole, HoleResult, HoleShape, HoleSkip } from './holes';
import type { LatticeShape } from './lattice';

type FacePart = Pick<FaceIndex['tables'][number], 'triStart' | 'kinds' | 'params' | 'like'>;
type EdgePart = Pick<EdgeIndex['tables'][number], 'segStart' | 'kinds' | 'params'>;
/** 모서리 없이 닫히는 면(공 · 원환과, 온 바퀴 닫힌 자유 곡면) */
const ROUND: ReadonlySet<string> = new Set(['sphere', 'torus', 'revolution', 'bspline']);
/** 그물 하나와 그 면 표 · 모서리 표 → 구멍 찾기 입력. 닫힌 입체가 아니거나 표가 없으면 null. 582차: 공과 이음선 없이 적은 원환은 모서리가 하나도 없어 표도 없다 — 읽지 못한 것이 아니라 구멍이 없는 것이다 */
export function shapeOf(m: Pick<Mesh3d, 'positions' | 'indices' | 'edges' | 'closed'>, f: FacePart | null | undefined, e: EdgePart | null | undefined, faceNames: readonly string[], edgeNames: readonly string[]): HoleShape | null {
  const bare = !m.edges && !e && !!f && f.kinds.every((_, i) => ROUND.has(shapeKind(f, i, faceNames)));
  if (!m.closed || !f || (!bare && (!e || !m.edges))) return null;
  return {
    positions: m.positions,
    ...(m.indices ? { indices: m.indices } : {}),
    triStart: f.triStart,
    kinds: f.kinds,
    ...(f.like ? { like: f.like } : {}),
    params: f.params,
    faceNames,
    edges: m.edges ?? new Float32Array(),
    segStart: e?.segStart ?? new Uint32Array(1),
    edgeKinds: e?.kinds ?? new Uint8Array(),
    edgeParams: e?.params ?? new Float64Array(),
    edgeNames,
  };
}
/** 문서의 그물 하나 → 구멍 찾기 입력 */
export const holeShape = (m: Mesh3d, faces: FaceIndex | null, edges: EdgeIndex | null): HoleShape | null => shapeOf(m, faces?.tables[faces.tableOf.get(m.id) ?? -1], edges?.tables[edges.tableOf.get(m.id) ?? -1], faces?.kinds ?? [], edges?.kinds ?? []);

/** 그물 → 면 번호들(고르면 칠할 것) */
export type Faces = Map<string, number[]>;
export type V3 = [number, number, number];
/** 구멍 하나의 자리 */
export interface HoleSeat {
  id: string;
  /** 몇 번째 놓인 부품인지 */
  piece: number;
  /** 여는 쪽 가운데(조립 좌표, 분해 앞) — 관통이면 둘 */
  at: V3[];
  /** at마다 여는 쪽의 반지름(자리 배율까지) */
  r: number[];
  /** 앞 여는 쪽에서 밖으로 나가는 방향 */
  out: V3;
  /** 571차: 이 구멍이 놓인 피치원의 지름 · 중심(조립 좌표)과, 간격에서 벗어난 것인지 */
  ring?: { d: number; c: V3; off: boolean };
  /** 572차: 이 구멍이 놓인 줄 · 격자가 그 규격의 몇째 것인지(HoleRow.arrays를 list까지 펴서 센 차례)와, 간격에서 벗어난 것인지 */
  arrays?: { no: number; off: boolean }[];
}
/** 571차: 부품 하나에서 같은 피치원들(pitch.ts): 지름, 원 위의 구멍 수, 고르게 나눈 자리 수, 빈 자리 수, 다른 구멍이 놓인 자리 수, 간격에서 벗어난 구멍 수, 그런 원의 수 */
export interface PitchRow {
  d: number;
  n: number;
  slots: number;
  gaps: number;
  other: number;
  off: number;
  many: number;
}
/** 572차: 부품 하나의 줄 · 격자들(lattice.ts) 가운데 말이 같은 것끼리: 치수와 수가 같은 격자, 간격이 같은 한 줄(줄마다 구멍 수는 다를 수 있다) */
export interface ArrayRow {
  shape: LatticeShape;
  /** 줄 수(격자는 적은 쪽), 줄을 따라 잰 간격과 줄 사이의 간격 */
  rows: number;
  a: number;
  b: number;
  gaps: number;
  other: number;
  off: number;
  /** 하나하나의 한 줄 자리 수(줄마다 다르면 0)와 구멍 수, 어느 것인지 */
  list: { cols: number; n: number; key: string }[];
}
export interface HoleRow {
  /** 규격 글자: A, B … Z, AA */
  tag: string;
  /** 자리들(번호 차례 — holeTable에 seats를 준 때만) */
  seats: HoleSeat[];
  hole: Hole;
  /** 부품 하나에 든 수 */
  per: number;
  faces: Faces;
  /** 부품 하나의 피치원들(작은 것부터) */
  rounds: PitchRow[];
  /** 부품 하나의 줄 · 격자들(구멍이 많은 것부터) */
  arrays: ArrayRow[];
}
export interface HolePart<N extends HoleNode = ProductNode> {
  node: N | null;
  /** 제품에 이어지지 않은 그물이면 그 이름 */
  name: string;
  /** 놓인 부품 수 */
  pieces: number;
  rows: HoleRow[];
}
export interface HoleTable<N extends HoleNode = ProductNode> {
  parts: HolePart<N>[];
  /** 구멍 수(모든 자리) */
  total: number;
  /** 보이는 · 숨긴 바디 수 */
  shown: number;
  hidden: number;
  /** 닫힌 입체가 아니거나 삼각형뿐이라 읽지 못한 보이는 바디 수 */
  unread: number;
  skips: { why: HoleSkip; n: number; faces: Faces }[];
}

/** 치수가 같다고 볼 차: 파일 반올림(화면은 소수 셋째 자리) */
const near = (a = 0, b = 0): boolean => Math.abs(a - b) <= 1e-5 * Math.max(Math.abs(a), Math.abs(b));
export const alike = (a: Hole, b: Hole): boolean =>
  a.through === b.through &&
  a.overlaps === b.overlaps &&
  a.meets === b.meets &&
  a.bottom === b.bottom &&
  a.steps.length === b.steps.length &&
  near(a.d, b.d) &&
  near(a.depth, b.depth) &&
  near(a.angle, b.angle) &&
  // 양쪽에 단이 있는 관통 구멍은 찾은 쪽에 따라 차례가 거꾸로일 수 있다
  [a.steps, [...a.steps].reverse()].some((s) => s.every((x, i) => x.kind === b.steps[i]!.kind && x.n === b.steps[i]!.n && near(x.d, b.steps[i]!.d) && near(x.depth, b.steps[i]!.depth) && near(x.angle, b.steps[i]!.angle)));

/** 자리 행렬의 배율(세 축이 같고 서로 수직이 아니면 0) */
export function scaleOf(m: ArrayLike<number> | undefined): number {
  if (!m) return 1;
  const c = [0, 4, 8].map((i) => [m[i]!, m[i + 1]!, m[i + 2]!]) as [number, number, number][];
  const s = c.map((v) => Math.hypot(...v));
  const skew = [[0, 1], [1, 2], [2, 0]].some(([i, j]) => Math.abs(c[i!]!.reduce((n, v, k) => n + v * c[j!]![k]!, 0)) > 1e-5 * s[0]! ** 2);
  return skew || s.some((v) => Math.abs(v - s[0]!) > 1e-5 * s[0]!) ? 0 : s[0]!;
}
const scaled = (x: Hole, s: number): Hole => ({ ...x, d: x.d * s, depth: x.depth * s, steps: x.steps.map((p) => ({ ...p, d: p.d * s, ...(p.depth === undefined ? {} : { depth: p.depth * s }) })) });

/** 규격 차례 → 글자. 숫자와 헷갈리는 I · O는 건너뛴다 */
export function holeTag(k: number): string {
  const L = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  let s = '';
  for (k++; k > 0; k = Math.floor((k - 1) / L.length)) s = L[(k - 1) % L.length] + s;
  return s;
}
/** 자리 행렬(열 우선)로 점(w = 1) · 방향(w = 0) 옮기기 */
export const moved = (m: ArrayLike<number> | undefined, p: readonly number[], w: 0 | 1): V3 => (m ? ([0, 1, 2].map((k) => m[k]! * p[0]! + m[k + 4]! * p[1]! + m[k + 8]! * p[2]! + m[k + 12]! * w) as V3) : [p[0]!, p[1]!, p[2]!]);
/** 그물 좌표의 점 → 조립 좌표 */
const placed = (m: SeatMesh, p: readonly number[]): V3 => {
  const o = m.origin ?? [0, 0, 0];
  return moved(m.matrix, p.map((v, k) => v + o[k]!), 1);
};
/**
 * 구멍 하나의 자리. 두 여는 쪽이 같은 크기면 위(+Z) · 뒤(+Y) · 오른쪽(+X)의 것을 앞에. 564차: 원점에서 먼 형상은 그물이 바탕 점(origin)에서 잰 좌표라 그만큼 더한다 —
 * 전에는 빠뜨려 3D 번호와 자리 CSV의 좌표가 바탕 점만큼 어긋났다
 */
function seatOf(m: SeatMesh, x: Hole, piece: number, s: number): HoleSeat {
  const at = x.mouths.map((q) => placed(m, q.at));
  const r = x.mouths.map((q) => (q.d / 2) * s);
  let out = moved(m.matrix, x.out, 0);
  const l = Math.hypot(...out) || 1;
  out = out.map((v) => v / l) as V3;
  const up = [2, 1, 0].find((k) => Math.abs(out[k]!) > 1e-6);
  if (at.length > 1 && up !== undefined && out[up]! < 0 && near(x.mouths[0]!.d, x.mouths[1]!.d)) {
    at.reverse();
    out = out.map((v) => 0 - v) as V3;
  }
  return { id: m.id, piece, at, r, out };
}
/** 번호 차례: 놓인 부품, 위에서 아래(Z), 뒤에서 앞(Y), 왼쪽에서 오른쪽(X). 칸마다 값이 same 안으로 이어지는 것끼리 한 자리로 묶어 다음 칸으로 가린다 */
function inOrder(seats: HoleSeat[], d: number): HoleSeat[] {
  const same = d * 1e-4;
  const keys: ((s: HoleSeat) => number)[] = [(s) => s.piece, (s) => -s.at[0]![2], (s) => -s.at[0]![1], (s) => s.at[0]![0]];
  const by = (list: HoleSeat[], k: number): HoleSeat[] => {
    const key = keys[k];
    if (!key || list.length < 2) return list;
    const sorted = [...list].sort((a, b) => key(a) - key(b));
    const out: HoleSeat[] = [];
    let run: HoleSeat[] = [];
    for (const s of sorted) {
      if (run.length && key(s) - key(run[run.length - 1]!) > (k ? same : 0)) {
        for (const x of by(run, k + 1)) out.push(x);
        run = [];
      }
      run.push(s);
    }
    for (const x of by(run, k + 1)) out.push(x);
    return out;
  };
  return by(seats, 0);
}
/** 거의 같으면 0인 견줌 */
const less = (a = 0, b = 0): number => (near(a, b) ? 0 : a - b);
const KINDS = ['bore', 'sink', 'groove', 'key'];
const byStep = (a: Hole['steps'][number], b: Hole['steps'][number]): number => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) || less(a.d, b.d) || less(a.depth, b.depth) || less(a.angle, b.angle) || (a.n ?? 1) - (b.n ?? 1);
const bySteps = (a: Hole['steps'], b: Hole['steps']): number => a.reduce((r, x, i) => r || byStep(x, b[i]!), 0);
/** 두 여는 쪽 가운데 어느 쪽부터 읽었든 같은 단 차례 */
const settled = (s: Hole['steps']): Hole['steps'] => {
  const back = [...s].reverse();
  return bySteps(back, s) < 0 ? back : s;
};
const SHAPES: readonly LatticeShape[] = ['grid', 'rows', 'stagger', 'row'];
/** 줄 · 격자 차례: 구멍이 많은 것, 격자 · 나란한 줄 · 엇갈린 줄 · 한 줄, 간격이 좁은 것, 빈 데가 적은 것 */
const byArray = (a: ArrayRow, b: ArrayRow): number =>
  b.list[0]!.n - a.list[0]!.n || SHAPES.indexOf(a.shape) - SHAPES.indexOf(b.shape) || less(a.a, b.a) || less(a.b, b.b) || a.rows - b.rows || a.gaps - b.gaps || a.other - b.other || a.off - b.off;
const ENDS = ['flat', 'cone', 'ball', 'other'];
/** 규격 차례: 지름, 관통 먼저, 깊이, 단이 적은 것 먼저, 단의 종류와 치수, 바닥 */
const byHole = (a: Hole, b: Hole): number =>
  less(a.d, b.d) ||
  Number(b.through) - Number(a.through) ||
  less(a.depth, b.depth) ||
  Number(a.meets) - Number(b.meets) ||
  Number(!!a.overlaps) - Number(!!b.overlaps) ||
  a.steps.length - b.steps.length ||
  bySteps(settled(a.steps), settled(b.steps)) ||
  ENDS.indexOf(a.bottom ?? '') - ENDS.indexOf(b.bottom ?? '') ||
  less(a.angle, b.angle);

type SeatMesh = Pick<Mesh3d, 'id' | 'name' | 'matrix' | 'origin'>;
/** 셈에 쓰는 제품 나무 마디 */
export interface HoleNode {
  name: string;
  productId: string;
  def?: number;
  meshIds: string[];
  children: HoleNode[];
}

/** 찾은 구멍들을 보이는 자리마다 세어 표로. of: 그물 → 결과 번호. seats면 자리마다 점도 모은다 */
export function holeTable<N extends HoleNode = ProductNode>(d: { products: readonly N[]; scene: { meshes: readonly SeatMesh[] } }, results: readonly HoleResult[], of: ReadonlyMap<string, number>, visible: (id: string) => boolean, seats = false): HoleTable<N> {
  const t: HoleTable<N> = { parts: [], total: 0, shown: 0, hidden: 0, unread: 0, skips: [] };
  const mesh = new Map(d.scene.meshes.map((m) => [m.id, m]));
  type Row = { hole: Hole; faces: Faces; n: number; seats: (HoleSeat & { keys?: { key: string; off: boolean }[] })[]; rounds: PitchRow[]; arrays: ArrayRow[] };
  /** cells: 지름 칸 → 줄들(거의 같은 지름은 이웃 칸까지 셋만 보면 나온다) */
  const parts = new Map<string, { part: HolePart<N>; at: Row[]; cells: Map<number, Row[]> }>();
  const add = (to: Faces, id: string, faces: readonly number[]): void => {
    const had = to.get(id);
    if (had) for (const f of faces) had.push(f);
    else to.set(id, [...faces]);
  };
  const seat = (node: N | null, name: string, ids: readonly string[]): void => {
    const on: { id: string; k: number; s: number }[] = [];
    for (const id of ids) {
      const m = mesh.get(id);
      if (!m) continue;
      if (!visible(id)) {
        t.hidden++;
        continue;
      }
      t.shown++;
      const s = scaleOf(m.matrix);
      const k = of.get(id);
      if (k === undefined || !s || results[k]!.unread) t.unread++;
      else on.push({ id, k, s });
    }
    if (!on.length) return;
    for (const { id, k } of on) {
      for (const x of results[k]!.skips) {
        let y = t.skips.find((q) => q.why === x.why);
        if (!y) t.skips.push((y = { why: x.why, n: 0, faces: new Map() }));
        y.n++;
        add(y.faces, id, x.faces);
      }
    }
    // 같은 부품: 같은 제품 정의(없으면 이름 · 번호)에 보이는 바디까지 같은 자리
    const key = JSON.stringify([node?.def ?? [node?.name ?? name, node?.productId], on.map((x) => [x.k, x.s.toPrecision(7)])]);
    let p = parts.get(key);
    const first = !p;
    if (!p) parts.set(key, (p = { part: { node, name, pieces: 0, rows: [] }, at: [], cells: new Map() }));
    p.part.pieces++;
    for (const [body, { id, k, s }] of on.entries()) {
      const { holes, rounds = [], arrays = [] } = results[k]!;
      /** 피치원 위의 구멍 → 놓인 자리 */
      const wheel = new Map<number, HoleSeat['ring']>();
      if (seats) for (const q of rounds) q.on.forEach((i, z) => wheel.set(i, { d: 2 * q.r * s, c: placed(mesh.get(id)!, q.c), off: z === q.off }));
      /** 구멍 → 그것이 놓인 줄 · 격자들 */
      const lines = new Map<number, { key: string; off: boolean }[]>();
      if (seats) arrays.forEach((q, i) => q.on.forEach((x, z) => lines.set(x, [...(lines.get(x) ?? []), { key: `${body}/${i}`, off: q.off && z === q.on.length - 1 }])));
      const rowOf: Row[] = [];
      for (const raw of holes) {
        const hole = scaled(raw, s);
        const cell = Math.floor(Math.log(hole.d) / 2e-5);
        let row: Row | undefined;
        for (let c = cell - 1; !row && c <= cell + 1; c++) row = p.cells.get(c)?.find((x) => alike(x.hole, hole));
        if (!row) {
          p.at.push((row = { hole, faces: new Map(), n: 0, seats: [], rounds: [], arrays: [] }));
          p.cells.set(cell, [...(p.cells.get(cell) ?? []), row]);
        }
        if (first) row.n++;
        row.hole.approx ||= hole.approx;
        add(row.faces, id, hole.faces);
        if (seats) {
          const ring = wheel.get(rowOf.length);
          const keys = lines.get(rowOf.length);
          row.seats.push({ ...seatOf(mesh.get(id)!, raw, p.part.pieces, s), ...(ring ? { ring } : {}), ...(keys ? { keys } : {}) });
        }
        rowOf.push(row);
        t.total++;
      }
      if (!first) continue;
      for (const { r, on: list, slots, gaps, other, off } of rounds) {
        const x = { d: 2 * r * s, n: list.length, slots, gaps, other, off: Number(off >= 0) };
        const { rounds: to } = rowOf[list[0]!]!;
        const had = to.find((q) => near(q.d, x.d) && q.n === x.n && q.slots === x.slots && q.gaps === x.gaps && q.other === x.other && q.off === x.off);
        if (had) had.many++;
        else to.push({ ...x, many: 1 });
      }
      arrays.forEach(({ shape, rows, cols, a, b, n, gaps, other, off, on: list }, i) => {
        const row = rowOf[list[0]!]!;
        const x: ArrayRow = { shape, rows, a: a * s, b: b * s, gaps, other, off: Number(off), list: [{ cols, n, key: `${body}/${i}` }] };
        // 간격은 자리에서 맞춘 값이라 파일 반올림만큼 다르다
        const same = (p: number, q: number): boolean => Math.abs(p - q) <= row.hole.d * 1e-3;
        const had = row.arrays.find((q) => q.shape === shape && q.rows === rows && same(q.a, x.a) && same(q.b, x.b) && q.gaps === gaps && q.other === other && q.off === x.off && (shape === 'row' || (q.list[0]!.n === n && q.list[0]!.cols === cols)));
        if (had) had.list.push(x.list[0]!);
        else row.arrays.push(x);
      });
    }
  };
  const left = new Set(mesh.keys());
  const walk = (list: readonly N[]): void => {
    for (const n of list) {
      if (n.meshIds.length) seat(n, n.name, n.meshIds);
      for (const id of n.meshIds) left.delete(id);
      walk(n.children as N[]);
    }
  };
  walk(d.products);
  for (const id of left) seat(null, mesh.get(id)!.name ?? id, [id]);
  let no = 0;
  for (const { part, at } of parts.values()) {
    if (!at.length) continue;
    at.sort((a, b) => byHole(a.hole, b.hole));
    part.rows = at.map((x) => {
      for (const q of x.arrays) q.list.sort((a, b) => b.n - a.n || b.cols - a.cols);
      x.arrays.sort(byArray);
      const no2 = new Map(x.arrays.flatMap((q) => q.list).map((q, i) => [q.key, i + 1]));
      const seats = x.seats.map(({ keys, ...s }): HoleSeat => (keys ? { ...s, arrays: keys.map((q) => ({ no: no2.get(q.key)!, off: q.off })).sort((a, b) => a.no - b.no) } : s));
      return { tag: holeTag(no++), hole: x.hole, per: x.n, faces: x.faces, seats: inOrder(seats, x.hole.d), rounds: x.rounds.sort((a, b) => a.d - b.d || a.n - b.n), arrays: x.arrays };
    });
    t.parts.push(part);
  }
  return t;
}

export const BOTTOM: Record<NonNullable<Hole['bottom']>, string> = { flat: '평평한 바닥', cone: '원뿔 바닥', ball: '둥근 바닥', other: '다른 꼴 바닥' };
export const endWord = (x: Hole): string => (x.meets ? '다른 구멍과 만남' : x.through ? '관통' : '막힘');

/** 구멍 설명 한 조각: 옮길 낱말 · 길이 · 각(aside면 괄호 안에) · 수 · 그대로 적을 글 */
export type Bit = { ko: string } | { len: number } | { deg: number; aside?: true } | { n: number } | string;
/** 단 · 바닥의 설명(지름 · 깊이 뒤에 이어 적는 것) — 속성 탭의 표와 투영도의 표가 같은 조각을 쓴다 */
export function holeBits(x: Hole): Bit[][] {
  const out = x.steps.map((s): Bit[] => {
    if (s.kind === 'bore') return [{ ko: '카운터보어' }, ' Ø', { len: s.d }, ' ', { ko: '깊이' }, ' ', { len: s.depth! }, ...(s.angle ? [{ deg: s.angle, aside: true as const }] : [])];
    if (s.kind === 'sink') return [{ ko: '접시 자리·모따기' }, ' Ø', { len: s.d }, ' × ', { deg: s.angle! }];
    if (s.kind === 'key') return [{ ko: '키 홈 폭' }, ' ', { len: s.d }, ...(s.depth === undefined ? [] : [' ', { ko: '홈 길이' }, ' ', { len: s.depth }]), ...(s.n! > 1 ? [' ×', { n: s.n! }] : [])];
    return [{ ko: '안쪽 홈' }, ' Ø', { len: s.d }, ' × ', { len: s.depth! }];
  });
  if (x.overlaps) out.push([{ ko: '다른 구멍과 겹침' }]);
  if (x.bottom) out.push([{ ko: BOTTOM[x.bottom] }, ...(x.angle ? [' ', { deg: x.angle }] : [])]);
  return out;
}
/** 피치원 · 줄 · 격자의 빈 자리와 다른 구멍이 놓인 자리, 간격에서 벗어난 구멍 */
const lack = (x: { gaps: number; other: number; off: number }): Bit[][] => [
  ...(x.gaps ? [[{ ko: '빈 자리' }, ' ', { n: x.gaps }]] : []),
  ...(x.other ? [[{ ko: '다른 구멍이 놓인 자리' }, ' ', { n: x.other }]] : []),
  ...(x.off ? [[{ ko: '간격에서 벗어난 구멍' }, ' ', { n: x.off }]] : []),
];
/** 571차: 도면의 표에 적는 피치원: 「Pitch circle Ø80」 「6 x 60°」(같은 원이 둘 이상이면 그 수), 빈 자리와 간격에서 벗어난 구멍 */
export const pitchBits = (x: PitchRow): Bit[][] => [
  [{ ko: '피치원' }, ' Ø', { len: x.d }, ...(x.many > 1 ? [' ×', { n: x.many }] : [])],
  [{ n: x.n }, ' × ', { deg: 360 / x.slots }],
  ...lack(x),
];
/** 줄 · 격자의 모양 */
export const SHAPE: Record<LatticeShape, string> = { grid: '구멍 격자', rows: '나란한 줄', stagger: '엇갈린 줄', row: '한 줄의 구멍 수' };
/**
 * 572차: 도면의 표에 적는 줄 · 격자. 「5 x 25」라고 쓰면 도면에서는 25씩 다섯 칸(구멍 여섯)으로도 읽히므로 수와 간격을 나눠 적는다:
 * 「Holes in a row 5」 「Spacing 25」, 「Hole grid 3 x 4」 「Spacing 30 x 25」(차례는 수와 같다), 「Staggered rows 5」 「Holes 23」 「Spacing 20」 「Row distance 17.3」. 같은 것이 둘이면 앞에 「2x」
 */
export function arrayBits({ shape, rows, a, b, list, ...x }: ArrayRow): Bit[][] {
  const [{ n, cols }, last] = [list[0]!, list[list.length - 1]!];
  const what: Bit[] = [...(list.length > 1 ? [{ n: list.length }, '× '] : []), { ko: SHAPE[shape] }, ' '];
  const step: Bit[] = [{ ko: '간격' }, ' '];
  if (shape === 'grid') return [[...what, { n: rows }, ' × ', { n: cols }], [...step, { len: b }, ' × ', { len: a }], ...lack(x)];
  if (shape === 'row') return [[...what, ...(last.n < n ? [{ n: last.n }, '-'] : []), { n }], [...step, { len: a }], ...lack(x)];
  return [[...what, { n: rows }], [{ ko: '구멍 수' }, ' ', { n }], [...step, { len: a }], [{ ko: '줄 사이 간격' }, ' ', { len: b }], ...lack(x)];
}
