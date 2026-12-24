/**
 * 투영도의 구멍 표와 꼬리표(564차 — 순수, DOM 없음. 투영도 워커 조각): 정면으로 보이는 구멍 곁에 속성 탭 구멍 표 · 3D 번호와 같은 꼬리표(A1 · A2 · B1 …)를 놓고, 그림들의 오른쪽에
 * 꼬리표 · 가로 · 세로 · 지름과 깊이의 표를 만든다. 셈(찾기 · 묶기 · 번호)은 holes.ts · holetable.ts의 것을 그대로 쓴다.
 *
 * - 원점은 그림마다 왼쪽 아래 귀다(전체 치수가 재는 두 끝과 같아 좌표가 늘 양수이고, 치수에서 바로 되짚을 수 있다). 그 귀에 작은 원과 0,0을 적는다
 * - 글은 화면 언어와 상관없이 영어 화면의 구멍 표와 같은 낱말이다: 도면의 기본 글꼴(txt.shx)에 한글 · 한자 · 움라우트가 없어, 받는 CAD에서 물음표나 네모가 된다
 * - 꼬리표 자리: 용지에 뽑은 크기로 칸을 나눠 그림 선 · 중심선 · 치수 · 이미 놓은 글이 지나는 칸을 적어 두고, 구멍 둘레의 열여섯 방향을 가까운 데서부터 돌며 빈 자리를 찾는다. 구멍에서 떨어졌거나 다른
 *   구멍이 더 가까우면 지시선을 긋는다. 많은 것이 멀리 밀리면 글자를 줄여 처음부터 다시 놓는다. 놓지 못해 빼는 것은 없다
 */
import type { Bit, HoleNode, HoleRow, HoleSeat, HoleTable, V3 } from './holetable';
import { arrayBits, endWord, holeBits, holeTable, pitchBits } from './holetable';
import type { HoleResult } from './holes';
import { curveOf, onConic, type P2, type Seg } from './outline';
import type { ViewFrame } from './project';
import type { CutPart } from './sectioncut';

/** 구멍 표를 넣을 때 요청에 더하는 것: 보이는 제품 나무와 그물, 길이 · 각의 소수 자리(속성 탭과 같은 자리) */
export interface HoleAsk {
  products: HoleNode[];
  /** 제품에 이어지지 않은 그물의 이름 */
  names: Record<string, string>;
  places: number;
  decimals: number;
}
/** 제품 탭 구멍 표의 낱말 → 도면의 글(영어 사전과 같다 — holesheet564가 지킨다) */
export const WORDS: Readonly<Record<string, string>> = {
  '구멍 표': 'Hole table',
  '관통': 'Through',
  '막힘': 'Blind',
  '다른 구멍과 만남': 'Meets another hole',
  '카운터보어': 'Counterbore',
  '깊이': 'depth',
  '접시 자리·모따기': 'Countersink/chamfer',
  '키 홈 폭': 'Keyway width',
  '홈 길이': 'length',
  '안쪽 홈': 'Internal groove',
  '다른 구멍과 겹침': 'Overlaps another hole',
  '평평한 바닥': 'Flat bottom',
  '원뿔 바닥': 'Conical bottom',
  '둥근 바닥': 'Round bottom',
  '다른 꼴 바닥': 'Other bottom shape',
  '피치원': 'Pitch circle',
  '빈 자리': 'Empty positions',
  '다른 구멍이 놓인 자리': 'Positions with other holes',
  '간격에서 벗어난 구멍': 'Holes off the spacing',
  '한 줄의 구멍 수': 'Holes in a row',
  '구멍 격자': 'Hole grid',
  '나란한 줄': 'Parallel rows',
  '엇갈린 줄': 'Staggered rows',
  '구멍 수': 'Holes',
  '간격': 'Spacing',
  '줄 사이 간격': 'Row distance',
};
/** 용지 mm: 글자 높이, 줄 높이, 칸의 여백, 그림과 표 사이 */
const TEXT = 2.5;
const ROW = 5;
const PAD = 1.5;
const AWAY = 12;
/** 꼬리표의 글자 높이(앞의 것부터 — 많은 것이 구멍에서 멀리 밀릴 때만 작게. 뒤의 것은 종이에서는 잘지만 CAD에서 확대하면 읽히고, 멀리 끌려 나간 지시선 더미보다 낫다) */
const HEIGHTS = [TEXT, 1.8, 1.25, 0.9, 0.6, 0.4, 0.25];
/** 나란한 것으로 볼 각(라디안 — centers.ts와 같다) */
const PARALLEL = 1e-4;
const dot = (a: readonly number[], b: readonly number[]): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const along = (a: readonly number[], d: readonly number[], t: number): V3 => [a[0]! + d[0]! * t, a[1]! + d[1]! * t, a[2]! + d[2]! * t];

/** 한 방향에서 정면으로 보일 수 있는 구멍 하나 */
export interface Sight {
  tag: string;
  row: HoleRow;
  /** 보는 쪽 여는 자리의 가운데(조립 좌표)와 반지름 */
  at: V3;
  r: number;
  /** 단면이 지난다(그 자리에 자른 윤곽이 있다) */
  met: boolean;
  /** 여는 자리 바로 바깥을 두른 점들 — 이것이 얼마나 가려지지 않았는지로 보이는 구멍을 가른다(지름이 같은 앞 판의 구멍 너머 것은 모두 가려진다) */
  ring: V3[];
}
export interface Found {
  table: HoleTable<HoleNode>;
  /** 방향마다 */
  sights: Sight[][];
}

/** 보이는 부품들의 구멍(read — 닫힌 입체가 아니면 없다)에 번호를 매기고(속성 탭과 같은 셈), 방향마다 축이 나란하고 여는 쪽이 보는 쪽인 것을 고른다. depth는 단면도의 자르는 깊이 */
export function findSights(parts: readonly CutPart[], ask: HoleAsk, read: (part: CutPart) => HoleResult | null | undefined, frames: readonly ViewFrame[], depth = Infinity): Found {
  const results: HoleResult[] = [];
  const known = new Map<HoleResult, number>();
  const of = new Map<string, number>();
  for (const p of parts) {
    const x = read(p);
    if (!x) continue;
    if (!known.has(x)) known.set(x, results.push(x) - 1);
    of.set(p.mesh.id, known.get(x)!);
  }
  const table = holeTable<HoleNode>({ products: ask.products, scene: { meshes: parts.map(({ mesh }) => ({ ...mesh, name: ask.names[mesh.id] })) } }, results, of, () => true, true);
  const all = table.parts.flatMap((p) => p.rows.flatMap((row) => row.seats.map((seat, i) => ({ row, seat, tag: `${row.tag}${i + 1}` }))));
  return { table, sights: frames.map((f) => all.flatMap(({ row, seat, tag }) => sight(row as HoleRow, seat, tag, f, depth) ?? [])) };
}
function sight(row: HoleRow, s: HoleSeat, tag: string, { X, Y, n }: ViewFrame, depth: number): Sight | null {
  const c = dot(s.out, n);
  if (Math.hypot(...along(s.out, n, -c)) >= PARALLEL) return null;
  const through = s.at.length > 1;
  const k = through && c < 0 ? 1 : 0;
  const at = s.at[k]!;
  const [p, q] = [dot(at, n), dot(through ? s.at[1 - k]! : along(at, s.out, -row.hole.depth), n)];
  const near = row.hole.d * 1e-4;
  const met = Math.min(p, q) < depth - near && Math.max(p, q) >= depth - near;
  if (!met && (p > depth || (!through && c < 0))) return null;
  const r = s.r[k]!;
  return { tag, row, at, r: met ? row.hole.d / 2 : r, met, ring: Array.from({ length: 16 }, (_, i) => along(along(at, X, r * 1.02 * Math.cos((i * Math.PI) / 8)), Y, r * 1.02 * Math.sin((i * Math.PI) / 8))) };
}

/** 도면에 적을 글 하나: 왼쪽 아래(mid면 글자 가운데)와 높이 */
export interface Words {
  at: P2;
  h: number;
  text: string;
  mid?: true;
}
export interface Sheet {
  words: Words[];
  lines: [P2, P2][];
  dots: { c: P2; r: number }[];
}
/** 자리를 맞춘 그림 하나와 거기 보이는 구멍들 */
export interface SheetView {
  /** 세 그림일 때 그 이름, 한 그림이면 빈 글 */
  name: string;
  box: readonly number[];
  spots: { tag: string; row: HoleRow; at: P2; r: number }[];
}
/** 표의 줄: 그림 이름, 또는 같은 규격의 꼬리표들과 그 설명 */
type Block = { title: string } | { tags: [string, string, string][]; size: string[] };
export interface Plan {
  unit: string;
  views: SheetView[];
  blocks: Block[];
  /** 칸의 너비(용지 mm) */
  wide: number[];
  /** 단으로 나눈 줄들 */
  columns: Block[][];
  /** 표의 너비 · 높이(용지 mm) */
  size: P2;
  /** 단을 나눌 수 있는 가장 낮은 용지의 높이(mm) — 머리와, 그림 이름 줄까지 붙은 가장 긴 규격 하나 */
  least: number;
}
/** 글자 수(%%c · %%d는 한 글자) — 폭은 글자마다 높이만큼(dims.ts와 같다) */
const count = (s: string): number => s.replace(/%%./g, '0').length;
const linesOf = (b: Block): number => ('title' in b ? 1 : Math.max(b.tags.length, b.size.length));
const HEAD = ['TAG', 'X', 'Y', 'SIZE'] as const;

/** 표에 적을 글과 단. tall은 용지의 높이(mm) */
export function planTable(views: SheetView[], unit: string, ask: Pick<HoleAsk, 'places' | 'decimals'>, tall: number): Plan {
  const num = (v: number, dec = ask.places): string => plain(v, dec);
  const angle = (v: number): string => `${num(v, ask.decimals)}%%d`;
  const say = (b: Bit): string => (typeof b === 'string' ? b.replace(/Ø/g, '%%c').replace(/×/g, 'x') : 'ko' in b ? WORDS[b.ko]! : 'len' in b ? num(b.len) : 'deg' in b ? (b.aside ? ` (${angle(b.deg)})` : angle(b.deg)) : String(b.n));
  const text = ({ hole: x, rounds, arrays }: HoleRow): string[] => [[' Ø', { len: x.d }, ' ', { ko: endWord(x) }, x.approx ? ' ~ ' : ' ', { len: x.depth }] as Bit[], ...holeBits(x), ...rounds.flatMap(pitchBits), ...arrays.flatMap(arrayBits)].map((l) => l.map(say).join('').trim());
  const blocks: Block[] = [];
  for (const v of views) {
    if (v.name) blocks.push({ title: v.name });
    const rows = new Map<HoleRow, [string, string, string][]>();
    for (const { tag, row, at } of v.spots) {
      const line: [string, string, string] = [tag, num(at[0] - v.box[0]!), num(at[1] - v.box[1]!)];
      const had = rows.get(row);
      if (had) had.push(line);
      else rows.set(row, [line]);
    }
    for (const [row, tags] of rows) blocks.push({ tags, size: text(row) });
  }
  // 단: 용지 높이를 넘으면 오른쪽에 새 단. 같은 규격이 나뉘면 설명을 다시 적는다
  const most = Math.floor((tall * 0.95) / ROW) - 3;
  const columns: Block[][] = [[]];
  let left = most;
  const next = (): void => {
    columns.push([]);
    left = most;
  };
  blocks.forEach((b, i) => {
    const after = blocks[i + 1];
    if ('title' in b) {
      if (left < 1 + Math.min(linesOf(after!), (after as { size: string[] }).size.length)) next();
      columns[columns.length - 1]!.push(b);
      left--;
      return;
    }
    for (let k = 0; k < b.tags.length; ) {
      if (left < b.size.length) next();
      const got = { tags: b.tags.slice(k, k + left), size: b.size };
      columns[columns.length - 1]!.push(got);
      left -= linesOf(got);
      k += got.tags.length;
    }
  });
  const least = ((4 + blocks.reduce((n, b) => Math.max(n, 'title' in b ? 0 : b.size.length), 0) + 1e-9) * ROW) / 0.95;
  const wide = HEAD.map((h, k) => {
    let n = h.length;
    for (const b of blocks) if (!('title' in b)) for (const s of k === 3 ? b.size : b.tags) n = Math.max(n, count(k === 3 ? (s as string) : s[k]!));
    return n * TEXT + 2 * PAD;
  });
  const one = wide.reduce((n, v) => n + v, 0);
  const head = [title(unit), NOTE].map((s) => count(s) * TEXT);
  return { unit, views, blocks, wide, columns, size: [Math.max(...head, columns.length * one + (columns.length - 1) * ROW), (3 + (columns.length > 1 ? most : columns[0]!.reduce((n, b) => n + linesOf(b), 0))) * ROW], least };
}
const NOTE = 'X, Y from 0,0 at the lower left of the view';
const title = (unit: string): string => `${WORDS['구멍 표']}${unit ? ` (${unit})` : ''}`;
/** 소수 dec자리까지, 끝 0은 지운 글(속성 탭 Fmt.num과 같은 반올림, 천 단위 묶음 없이) */
export const plain = (v: number, dec: number): string => String(Number(v.toFixed(dec)) + 0);
/** 그림들의 오른쪽에 자리를 비울 너비(용지 mm) */
export const planWidth = (p: Plan): number => p.size[0] + AWAY;

/** 표를 (x, y)를 왼쪽 위로 하여 그린다. paper는 용지 1 mm가 도면 단위로 얼마인지 */
function drawTable(p: Plan, x: number, y: number, paper: number, out: Sheet): void {
  const at = (u: number, v: number): P2 => [x + u * paper, y - v * paper];
  /** 줄 v(위에서부터)의 글 */
  const write = (u: number, v: number, text: string): void => {
    out.words.push({ at: at(u, v * ROW + (ROW + TEXT) / 2), h: TEXT * paper, text });
  };
  const line = (u0: number, v0: number, u1: number, v1: number): void => {
    out.lines.push([at(u0, v0 * ROW), at(u1, v1 * ROW)]);
  };
  write(0, 0, title(p.unit));
  write(0, 1, NOTE);
  const one = p.wide.reduce((n, v) => n + v, 0);
  const edge = p.wide.map((_, k) => p.wide.slice(0, k).reduce((n, v) => n + v, 0));
  p.columns.forEach((list, i) => {
    const u = i * (one + ROW);
    HEAD.forEach((h, k) => write(u + edge[k]! + PAD, 2, h));
    line(u, 2, u + one, 2);
    line(u, 3, u + one, 3);
    let v = 3;
    /** 세로 줄은 그림 이름 줄에서 끊는다 */
    let from = 2;
    const posts = (to: number): void => {
      if (to > from) for (const k of [1, 2, 3]) line(u + edge[k]!, from, u + edge[k]!, to);
    };
    for (const b of list) {
      const n = linesOf(b);
      if ('title' in b) {
        write(u + PAD, v, b.title);
        posts(v);
        from = v + 1;
      } else {
        b.tags.forEach((t, j) => {
          t.forEach((s, k) => write(u + edge[k]! + PAD, v + j, s));
          if (j) line(u, v + j, u + edge[3]!, v + j);
        });
        b.size.forEach((s, j) => write(u + edge[3]! + PAD, v + j, s));
      }
      v += n;
      line(u, v, u + one, v);
    }
    posts(v);
    for (const k of [0, one]) line(u + k, 2, u + k, v);
  });
}

/** 칸에 무엇이 지나는지: 1 그림 선 · 중심선 · 치수, 2 글, 4 지시선 */
const [ART, WRITING, LEADER] = [1, 2, 4];
/** 지나는 칸만 적는 바탕(용지 mm 좌표) */
class Field {
  private readonly tiles = new Map<number, Uint8Array>();
  /** 구멍 테두리가 지나는 칸 → 그 구멍(둘이 겹치면 -1) */
  private readonly rims = new Map<number, number>();
  constructor(readonly cell: number) {}
  private spot(i: number, j: number, make: boolean): [Uint8Array | undefined, number] {
    const key = ((i >> 5) + 2 ** 24) * 2 ** 26 + ((j >> 5) + 2 ** 24);
    let t = this.tiles.get(key);
    if (!t && make) this.tiles.set(key, (t = new Uint8Array(1024)));
    return [t, (i & 31) * 32 + (j & 31)];
  }
  /** a에서 b까지 지나는 칸들. visit이 true면 멈춘다 */
  private walk(a: P2, b: P2, visit: (i: number, j: number) => boolean | void): boolean {
    const n = Math.max(1, Math.ceil((Math.hypot(b[0] - a[0], b[1] - a[1]) / this.cell) * 2));
    for (let k = 0; k <= n; k++) if (visit(Math.floor((a[0] + ((b[0] - a[0]) * k) / n) / this.cell), Math.floor((a[1] + ((b[1] - a[1]) * k) / n) / this.cell))) return true;
    return false;
  }
  line(a: P2, b: P2, bit: number, owner?: number): void {
    this.walk(a, b, (i, j) => {
      const [t, k] = this.spot(i, j, true);
      t![k]! |= bit;
      if (owner === undefined) return;
      const key = (i + 2 ** 25) * 2 ** 26 + (j + 2 ** 25);
      const had = this.rims.get(key);
      this.rims.set(key, had === undefined || had === owner ? owner : -1);
    });
  }
  private cells([x0, y0, x1, y1]: readonly number[], visit: (i: number, j: number) => boolean | void): boolean {
    for (let i = Math.floor(x0! / this.cell); i <= Math.floor(x1! / this.cell); i++) for (let j = Math.floor(y0! / this.cell); j <= Math.floor(y1! / this.cell); j++) if (visit(i, j)) return true;
    return false;
  }
  fill(box: readonly number[], bit: number): void {
    this.cells(box, (i, j) => {
      const [t, k] = this.spot(i, j, true);
      t![k]! |= bit;
    });
  }
  /** 상자가 비었는지 — 칸 묶음(32 × 32)마다 한 번만 찾아 훑는다(꼬리표 하나가 수백 번 묻는다) */
  free([x0, y0, x1, y1]: readonly number[]): boolean {
    const [i0, i1, j0, j1] = [x0!, x1!, y0!, y1!].map((v) => Math.floor(v / this.cell)) as [number, number, number, number];
    for (let a = i0 >> 5; a <= i1 >> 5; a++)
      for (let b = j0 >> 5; b <= j1 >> 5; b++) {
        const t = this.tiles.get((a + 2 ** 24) * 2 ** 26 + (b + 2 ** 24));
        if (!t) continue;
        const [from, to] = [Math.max(j0, b * 32), Math.min(j1, b * 32 + 31)];
        for (let i = Math.max(i0, a * 32); i <= Math.min(i1, a * 32 + 31); i++) for (let j = from; j <= to; j++) if (t[(i & 31) * 32 + (j & 31)]) return false;
      }
    return true;
  }
  /** 글을 지나지 않는 직선인지 */
  open(a: P2, b: P2): boolean {
    return !this.walk(a, b, (i, j) => {
      const [t, k] = this.spot(i, j, false);
      return !!((t?.[k] ?? 0) & WRITING!);
    });
  }
  /** 상자 안에 다른 구멍의 테두리가 있는지 */
  foreign(box: readonly number[], owner: number): boolean {
    return this.cells(box, (i, j) => (this.rims.get((i + 2 ** 25) * 2 ** 26 + (j + 2 ** 25)) ?? owner) !== owner);
  }
}
/** 놓아 보는 방향: 중심선을 피해 비스듬한 쪽 먼저 */
const WAYS = [45, 135, -45, -135, 0, 180, 90, -90, 22.5, 157.5, -22.5, -157.5, 67.5, 112.5, -67.5, -112.5].map((d): P2 => [Math.cos((d * Math.PI) / 180), Math.sin((d * Math.PI) / 180)]);
/** 구멍 테두리에서 글까지의 틈(글자 높이의 배수). 이 뒤로는 1.3배씩 */
const GAPS = [0.6, 1, 1.6, 2.4, 3.4, 4.6, 6];

/** 선 하나를 step(용지 mm)보다 곱게 꺾은선으로 */
function trail(s: Seg, step: number): P2[] {
  if (s.kind === 'line') return [s.a, s.b];
  if (s.kind === 'poly') return s.pts;
  if (s.kind === 'conic') {
    const n = Math.max(8, Math.ceil((Math.abs(s.t1 - s.t0) * Math.max(Math.hypot(...s.u), Math.hypot(...s.v))) / step));
    return Array.from({ length: n + 1 }, (_, i) => onConic(s, s.t0 + ((s.t1 - s.t0) * i) / n));
  }
  const c = curveOf(s);
  const [a, b] = [s.knots[s.degree]!, s.knots[s.ctrl.length]!];
  const n = Math.max(s.ctrl.length * 4, Math.ceil(s.ctrl.reduce((l, q, i) => l + (i ? Math.hypot(q[0] - s.ctrl[i - 1]![0], q[1] - s.ctrl[i - 1]![1]) : 0), 0) / step));
  return Array.from({ length: n + 1 }, (_, i): P2 => {
    const p = c.point(a + ((b - a) * i) / n);
    return [p[0], p[1]];
  });
}

/**
 * 꼬리표를 놓는다(표는 addTable). art는 이미 놓은 선들(그림 · 중심선 · 치수), texts는 치수 글의 상자들(모두 도면 좌표). 돌려주는 것도 도면 좌표
 */
export function holeSheet({ views }: Pick<Plan, 'views'>, art: readonly Seg[], texts: readonly (readonly number[])[], paper: number): Sheet {
  const [ox, oy] = [views[0]!.box[0]!, views[0]!.box[1]!];
  const go = (q: readonly number[]): P2 => [(q[0]! - ox) / paper, (q[1]! - oy) / paper];
  const back = (q: P2): P2 => [q[0] * paper + ox, q[1] * paper + oy];
  /** 원점 표시도 꼬리표처럼 글 자리를 찾는다 */
  const spots = [...views.map((v) => ({ text: '0,0', at: go(v.box), r: 1 })), ...views.flatMap((v) => v.spots.map((s) => ({ text: s.tag, at: go(s.at), r: s.r / paper })))];
  type Put = { at: P2; from?: P2; to?: P2 };
  /** 글자 높이 h로 모두 놓는다. 곁에 놓지 못한 것이 most보다 많으면 멀리 찾지 않고 그만둔다(null) */
  const lay = (h: number, most: number): Put[] | null => {
    const field = new Field(h / 5);
    for (const s of art) {
      const pts = trail(s, field.cell * 2 * paper);
      for (let i = 1; i < pts.length; i++) field.line(go(pts[i - 1]!), go(pts[i]!), ART!);
    }
    for (const b of texts) field.fill([...go(b), ...go(b.slice(2))], WRITING!);
    spots.forEach(({ at, r }, i) => {
      const n = Math.max(12, Math.ceil((2 * Math.PI * r) / field.cell));
      for (let k = 0; k < n; k++) {
        const [a, b] = [k, k + 1].map((q): P2 => [at[0] + r * Math.cos((2 * Math.PI * q) / n), at[1] + r * Math.sin((2 * Math.PI * q) / n)]) as [P2, P2];
        field.line(a, b, ART!, i);
      }
    });
    /** near면 GAPS 안에서만(없으면 null), 아니면 그 밖에서. 엄격한 돌기는 그림을 벗어나고도 한참 지나면 그만두고, 글을 지나는 지시선이라도 긋는다 */
    const seek = ({ text, at, r }: (typeof spots)[number], i: number, near: boolean): Put | null => {
      const [w, t] = [(text.length * h) / 2, h / 2];
      const last = GAPS[GAPS.length - 1]!;
      for (const strict of near ? [true] : [true, false])
        for (let k = 0, gap = (near ? GAPS[0]! : last * 1.3) * h; near ? k < GAPS.length : !strict || gap <= 2000; k++, gap = near ? GAPS[k]! * h : gap * 1.3) {
          for (const [i0, dir] of WAYS.entries()) {
            // 0,0은 그림의 바깥쪽(왼쪽 아래)부터
            const [cx, cy] = text === '0,0' ? [WAYS[(i0 + 3) % 16]![0], WAYS[(i0 + 3) % 16]![1]] : dir;
            const reach = Math.abs(cx) * w + Math.abs(cy) * t;
            const mid: P2 = [at[0] + cx * (r + gap + reach), at[1] + cy * (r + gap + reach)];
            const box = [mid[0] - w, mid[1] - t, mid[0] + w, mid[1] + t];
            const room = 0.25 * h;
            if (!field.free([box[0]! - room, box[1]! - room, box[2]! + room, box[3]! + room])) continue;
            const done = (x: Put): Put => {
              field.fill(box, WRITING!);
              if (x.from) field.line(x.from, x.to!, LEADER!);
              return x;
            };
            const clear = Math.max(gap, room);
            if (gap <= h && !field.foreign([box[0]! - clear, box[1]! - clear, box[2]! + clear, box[3]! + clear], i)) return done({ at: mid });
            if (gap < 0.8 * h) continue;
            // 글 상자의 가장자리에서 구멍 테두리까지
            const d: P2 = [at[0] - mid[0], at[1] - mid[1]];
            const l = Math.hypot(...d);
            const out = Math.min(Math.abs(d[0]) > 1e-9 ? ((w + room) * l) / Math.abs(d[0]) : Infinity, Math.abs(d[1]) > 1e-9 ? ((t + room) * l) / Math.abs(d[1]) : Infinity);
            const from: P2 = [mid[0] + (d[0] * out) / l, mid[1] + (d[1] * out) / l];
            const to: P2 = [at[0] - (d[0] * r) / l, at[1] - (d[1] * r) / l];
            // 구멍 쪽부터: 촘촘한 데서는 곁의 글에 곧 막힌다
            if (strict && !field.open(to, from)) continue;
            return done({ at: mid, from, to });
          }
        }
      return null;
    };
    // 가까운 자리에 놓을 수 있는 것을 모두 놓은 뒤에 남은 것을 멀리
    const put = spots.map((x, i) => seek(x, i, true));
    if (put.filter((x) => !x).length > most) return null;
    return put.map((x, i) => x ?? seek(spots[i]!, i, false)!);
  };
  // 열에 하나보다 많이 멀리 밀리면 글자를 줄여 처음부터 다시
  let high = HEIGHTS[0]!;
  let best: Put[] | null = null;
  for (const [k, h] of HEIGHTS.entries()) {
    best = lay((high = h), k < HEIGHTS.length - 1 ? Math.max(2, spots.length / 10) : Infinity);
    if (best) break;
  }
  const out: Sheet = { words: [], lines: [], dots: views.map((v) => ({ c: [v.box[0]!, v.box[1]!], r: paper })) };
  best!.forEach((x, i) => {
    out.words.push({ at: back(x.at), h: high * paper, text: spots[i]!.text, mid: true });
    if (x.from) out.lines.push([back(x.from), back(x.to!)]);
  });
  return out;
}
/** 글이 차지하는 상자의 두 귀 */
export const wordBox = ({ at, h, text, mid }: Words): P2[] => {
  const w = count(text) * h;
  return mid ? [[at[0] - w / 2, at[1] - h / 2], [at[0] + w / 2, at[1] + h / 2]] : [at, [at[0] + w, at[1] + h]];
};
/** 이미 놓은 것들의 오른쪽 위(hi)에 표를 더한다 */
export function addTable(p: Plan, out: Sheet, hi: P2, paper: number): void {
  drawTable(p, hi[0] + AWAY * paper, hi[1], paper, out);
}
