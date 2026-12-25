/**
 * 투영도의 구멍 표와 꼬리표(564차 — 순수, DOM 없음. 투영도 워커 조각): 정면으로 보이는 구멍 곁에 속성 탭 구멍 표 · 3D 번호와 같은 꼬리표(A1 · A2 · B1 …)를 놓고, 그림들의 오른쪽에
 * 꼬리표 · 가로 · 세로 · 지름과 깊이의 표를 만든다. 셈(찾기 · 묶기 · 번호)은 holes.ts · holetable.ts의 것을 그대로 쓴다.
 *
 * - 원점은 그림마다 왼쪽 아래 귀다(전체 치수가 재는 두 끝과 같아 좌표가 늘 양수이고, 치수에서 바로 되짚을 수 있다). 그 귀에 작은 원과 0,0을 적는다
 * - 글은 화면 언어와 상관없이 영어 화면의 구멍 표와 같은 낱말이다: 도면의 기본 글꼴(txt.shx)에 한글 · 한자 · 움라우트가 없어, 받는 CAD에서 물음표나 네모가 된다
 * - 꼬리표 자리: 용지에 뽑은 크기로 칸을 나눠 그림 선 · 중심선 · 치수 · 이미 놓은 글이 지나는 칸을 적어 두고, 구멍 둘레의 열여섯 방향을 가까운 데서부터 돌며 빈 자리를 찾는다. 구멍에서 떨어졌거나 다른
 *   구멍이 더 가까우면 지시선을 긋는다. 많은 것이 멀리 밀리면 글자를 줄여 처음부터 다시 놓는다. 놓지 못해 빼는 것은 없다
 * - 573차: 지시선이 다른 구멍 · 다른 지시선 · 글을 지나면 어느 구멍의 꼬리표인지 모르므로, 다 놓은 뒤 그런 것만 골라 다시 놓는다(tidy). 그런 것이 없는 도면은 놓은 그대로라 글자까지 같다.
 *   그래도 다른 구멍을 지나는 것이 남은 도면에서만(구멍이 겹겹이 에워쌌거나, 열린 쪽의 자리를 다른 꼬리표들이 차지한 것), 지시선마다 구멍 쪽 끝에 화살촉을 단다(지나가는 구멍과 가리키는 구멍이 갈린다)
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

/** 보이는 부품들의 구멍(read — 닫힌 입체가 아니면 없다)에 번호를 매기고(속성 탭과 같은 셈), 방향마다 축이 나란하고 여는 쪽이 보는 쪽인 것을 고른다. depths는 방향마다 단면도의 자르는 깊이(자르지 않은 그림은 Infinity) */
export function findSights(parts: readonly CutPart[], ask: HoleAsk, read: (part: CutPart) => HoleResult | null | undefined, frames: readonly ViewFrame[], depths: readonly number[]): Found {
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
  return { table, sights: frames.map((f, i) => all.flatMap(({ row, seat, tag }) => sight(row as HoleRow, seat, tag, f, depths[i]!) ?? [])) };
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

/** 도면에 적을 글 하나: 왼쪽 아래(mid면 글자 가운데)와 높이. face면 도면의 기본 글꼴에 없는 글자가 든 부품 이름이고 wide는 그 폭(높이의 배수 — 579차) */
export interface Words {
  at: P2;
  h: number;
  text: string;
  mid?: true;
  face?: true;
  wide?: number;
}
export interface Sheet {
  words: Words[];
  lines: [P2, P2][];
  dots: { c: P2; r: number }[];
  /** 576차: 곧은 지시선이 다른 구멍을 지나는 것이 남았을 때만 — 그런 것을 한 번 꺾은 지시선으로 다시 놓는다(한 번만 부른다). bars는 가로지르지 않을 선, boxes는 글과 구멍 표의 상자, edge는 벗어나지 않을 상자 */
  bend?: (bars: readonly (readonly [P2, P2])[], boxes: readonly (readonly number[])[], edge: readonly number[]) => void;
  /** 너무 촘촘해 다시 놓지 않았을 때만: 다른 구멍을 지나는 지시선의 수(579차) */
  left?: number;
}
/** 자리를 맞춘 그림 하나와 거기 보이는 구멍들 */
export interface SheetView {
  /** 세 그림일 때 그 이름, 한 그림이면 빈 글 */
  name: string;
  box: readonly number[];
  /** old는 앞 판의 같은 구멍(595차): 규격과 그때의 자리(앞 판 그림의 왼쪽 아래에서). null이면 더해진 구멍, 앞 판을 견주지 않았으면 없다 */
  spots: { tag: string; row: HoleRow; at: P2; r: number; old?: OldSpot | null }[];
  /** 앞 판에 있다가 빠진 구멍들 */
  gone?: OldSpot[];
}
export interface OldSpot {
  row: HoleRow;
  at: P2;
}
/** 표의 줄: 그림 이름, 또는 같은 규격의 꼬리표들과 그 설명 */
type Block = { title: string } | { tags: [string, string, string][]; size: string[] };
export interface Plan extends Grid {
  unit: string;
  views: SheetView[];
  blocks: Block[];
  columns: Block[][];
}
/** 단으로 나눈 표(구멍 표와 부품표) */
export interface Grid {
  /** 칸의 너비(용지 mm) */
  wide: number[];
  /** 단으로 나눈 줄들 */
  columns: unknown[][];
  /** 표의 너비 · 높이(용지 mm) */
  size: P2;
  /** 단을 나눌 수 있는 가장 낮은 용지의 높이(mm) — 머리와, 그림 이름 줄까지 붙은 가장 긴 규격 하나 */
  least: number;
}
/** 글자 수(%%c · %%d는 한 글자) — 폭은 글자마다 높이만큼(dims.ts와 같다) */
const count = (s: string): number => s.replace(/%%./g, '0').length;
const linesOf = (b: Block): number => ('title' in b ? 1 : Math.max(b.tags.length, b.size.length));
const HEAD = ['TAG', 'X', 'Y', 'SIZE'] as const;

/** 표에 적을 글과 단. tall은 용지의 높이(mm), broad는 표보다 길 수 있는 제목 두 줄의 너비(글자 높이의 배수 — PDF는 제 글꼴의 너비, DXF는 글자마다 높이만큼) */
export function planTable(views: SheetView[], unit: string, ask: Pick<HoleAsk, 'places' | 'decimals'>, tall: number, broad: (s: string) => number = count): Plan {
  const num = (v: number, dec = ask.places): string => plain(v, dec);
  const angle = (v: number): string => `${num(v, ask.decimals)}%%d`;
  const say = (b: Bit): string => (typeof b === 'string' ? b.replace(/Ø/g, '%%c').replace(/×/g, 'x') : 'ko' in b ? WORDS[b.ko]! : 'len' in b ? num(b.len) : 'deg' in b ? (b.aside ? ` (${angle(b.deg)})` : angle(b.deg)) : String(b.n));
  const written = (l: Bit[][]): string[] => l.map((x) => x.map(say).join('').trim());
  /** 구멍 하나의 규격(늘어선 꼴은 뺀 것) */
  const specLines = ({ hole: x }: HoleRow): string[] => written([[' Ø', { len: x.d }, ' ', { ko: endWord(x) }, x.approx ? ' ~ ' : ' ', { len: x.depth }] as Bit[], ...holeBits(x)]);
  const text = (row: HoleRow): string[] => [...specLines(row), ...written([...row.rounds.flatMap(pitchBits), ...row.arrays.flatMap(arrayBits)])];
  const blocks: Block[] = [];
  for (const v of views) {
    if (v.name) blocks.push({ title: v.name });
    // 앞 값이 다른 구멍은 같은 규격이어도 따로 적는다(595차)
    const rows = new Map<string, { row: HoleRow; note: string[] | null; tags: [string, string, string][] }>();
    const nth = new Map<HoleRow, number>();
    for (const { tag, row, at, old } of v.spots) {
      const cell = (k: 0 | 1): string => { const s = num(at[k] - v.box[k]!); const was = old && num(old.at[k]); return was && was !== s ? `${s} (was ${was})` : s; };
      const note = old === undefined ? null : old ? turnedText(specLines(row), specLines(old.row)) : [...specLines(row), 'Added'];
      if (!nth.has(row)) nth.set(row, nth.size);
      const key = `${nth.get(row)} ${note ? note.join('\n') : ''}`;
      const line: [string, string, string] = [tag, cell(0), cell(1)];
      const had = rows.get(key);
      if (had) had.tags.push(line);
      else rows.set(key, { row, note, tags: [line] });
    }
    for (const { row, note, tags } of rows.values()) blocks.push({ tags, size: note ? [...note, ...text(row).slice(specLines(row).length)] : text(row) });
    const gone = new Map<string, { size: string[]; tags: [string, string, string][] }>();
    for (const { row, at } of v.gone ?? []) {
      const size = [...specLines(row), 'Removed'];
      const key = size.join('\n');
      const line: [string, string, string] = ['-', num(at[0]), num(at[1])];
      const had = gone.get(key);
      if (had) had.tags.push(line);
      else gone.set(key, { size, tags: [line] });
    }
    blocks.push(...gone.values());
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
  const head = [title(unit), NOTE].map((s) => broad(s) * TEXT);
  return { unit, views, blocks, wide, columns, size: [Math.max(...head, columns.length * one + (columns.length - 1) * ROW), (3 + (columns.length > 1 ? most : columns[0]!.reduce((n, b) => n + linesOf(b), 0))) * ROW], least };
}
/** 규격의 줄마다 앞 판의 것과 다르면 그 밑에 앞의 글을 적는다. 줄은 첫 낱말(지름 · 카운터보어 …)로 짝을 짓는다 */
export function turnedText(now: readonly string[], old: readonly string[]): string[] {
  const head = (s: string): string => /^%%c/.test(s) ? '' : /^(?:Flat|Conical|Round|Other) bottom/.test(s) ? 'bottom' : s.replace(/[^A-Za-z/ ].*$/, '').trim();
  const left = [...old];
  const out: string[] = [];
  for (const s of now) {
    const i = left.findIndex((o) => o === s);
    const j = i >= 0 ? i : left.findIndex((o) => head(o) === head(s) && !now.includes(o));
    const [o] = j >= 0 ? left.splice(j, 1) : [undefined];
    if (o === s) out.push(s);
    else if (o === undefined) out.push(`${s} (added)`);
    else out.push(s, `(was ${o})`);
  }
  return [...out, ...left.map((o) => `Removed: ${o}`)];
}
const NOTE = 'X, Y from 0,0 at the lower left of the view';
const title = (unit: string): string => `${WORDS['구멍 표']}${unit ? ` (${unit})` : ''}`;
/** 소수 dec자리까지, 끝 0은 지운 글(속성 탭 Fmt.num과 같은 반올림, 천 단위 묶음 없이) */
export const plain = (v: number, dec: number): string => String(Number(v.toFixed(dec)) + 0);
/** 그림들의 오른쪽에 자리를 비울 너비(용지 mm) */
export const planWidth = (p: Grid): number => p.size[0] + AWAY;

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
export const [ART, WRITING, LEADER] = [1, 2, 4] as const;
/** 지나는 칸만 적는 바탕(용지 mm 좌표) */
export class Field {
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
  /** 직선이 mask의 것이 지나는 칸에 닿는지 */
  hits(a: P2, b: P2, mask: number): boolean {
    return this.walk(a, b, (i, j) => {
      const [t, k] = this.spot(i, j, false);
      return !!((t?.[k] ?? 0) & mask);
    });
  }
  /** 글을 지나지 않는 직선인지 */
  open(a: P2, b: P2): boolean {
    return !this.hits(a, b, WRITING);
  }
  /** 상자 안에 다른 구멍의 테두리가 있는지 */
  foreign(box: readonly number[], owner: number): boolean {
    return this.cells(box, (i, j) => (this.rims.get((i + 2 ** 25) * 2 ** 26 + (j + 2 ** 25)) ?? owner) !== owner);
  }
}
/** 바구니의 크기(용지 mm) */
const BIN = 8;
/** 가까운 것만 찾는 바구니(용지 mm 좌표): 상자를 바구니의 반만큼 넓혀 닿는 데마다 번호를 적는다. 옮긴 것은 새 자리에 또 적기만 한다 — 묻는 쪽이 늘 지금 자리로 가린다 */
class Bins {
  private readonly bins = new Map<number, number[]>();
  put(id: number, x0: number, y0: number, x1: number, y1: number): void {
    for (let i = Math.floor(x0 / BIN - 0.5); i <= Math.floor(x1 / BIN + 0.5); i++)
      for (let j = Math.floor(y0 / BIN - 0.5); j <= Math.floor(y1 / BIN + 0.5); j++) {
        const key = (i + 2 ** 25) * 2 ** 26 + (j + 2 ** 25);
        const had = this.bins.get(key);
        if (!had) this.bins.set(key, [id]);
        else if (had[had.length - 1] !== id) had.push(id);
      }
  }
  /** 상자 곁에 있을 수 있는 것마다 */
  around(x0: number, y0: number, x1: number, y1: number, visit: (id: number) => boolean | void): boolean {
    for (let i = Math.floor(x0 / BIN); i <= Math.floor(x1 / BIN); i++) for (let j = Math.floor(y0 / BIN); j <= Math.floor(y1 / BIN); j++) for (const id of this.bins.get((i + 2 ** 25) * 2 ** 26 + (j + 2 ** 25)) ?? []) if (visit(id)) return true;
    return false;
  }
  /** a에서 b까지 곁에 있을 수 있는 것마다(같은 것을 여러 번 부르기도 한다). visit이 true면 멈춘다 */
  along(a: P2, b: P2, visit: (id: number) => boolean | void): boolean {
    const n = Math.max(1, Math.ceil((Math.hypot(b[0] - a[0], b[1] - a[1]) / BIN) * 2));
    let last = NaN;
    for (let k = 0; k <= n; k++) {
      const key = (Math.floor((a[0] + ((b[0] - a[0]) * k) / n) / BIN) + 2 ** 25) * 2 ** 26 + (Math.floor((a[1] + ((b[1] - a[1]) * k) / n) / BIN) + 2 ** 25);
      if (key === last) continue;
      last = key;
      for (const id of this.bins.get(key) ?? []) if (visit(id)) return true;
    }
    return false;
  }
}
/** 토막이 상자에 닿는지 */
export function enters(a: P2, b: P2, box: readonly number[]): boolean {
  if ((a[0] < box[0]! && b[0] < box[0]!) || (a[0] > box[2]! && b[0] > box[2]!) || (a[1] < box[1]! && b[1] < box[1]!) || (a[1] > box[3]! && b[1] > box[3]!)) return false;
  let [s, t] = [0, 1];
  for (const k of [0, 1] as const) {
    const v = b[k] - a[k];
    if (Math.abs(v) < 1e-12) {
      if (a[k] < box[k]! || a[k] > box[k + 2]!) return false;
      continue;
    }
    const [p, q] = [(box[k]! - a[k]) / v, (box[k + 2]! - a[k]) / v];
    s = Math.max(s, Math.min(p, q));
    t = Math.min(t, Math.max(p, q));
  }
  return s <= t;
}
/** 상자를 사방으로 넓힌 것 */
const grown = ([x0, y0, x1, y1]: Box, by: number): Box => [x0 - by, y0 - by, x1 + by, y1 + by];
/** 점에서 토막까지 */
export function toward(p: P2, a: P2, b: P2): number {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}
/** 두 토막이 서로 가로지르는지 */
export function crosses(a: P2, b: P2, c: P2, d: P2): boolean {
  if (Math.max(a[0], b[0]) < Math.min(c[0], d[0]) || Math.max(c[0], d[0]) < Math.min(a[0], b[0]) || Math.max(a[1], b[1]) < Math.min(c[1], d[1]) || Math.max(c[1], d[1]) < Math.min(a[1], b[1])) return false;
  const side = (p: P2, q: P2, r: P2): number => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return side(a, b, c) * side(a, b, d) <= 0 && side(c, d, a) * side(c, d, b) <= 0;
}
/** 토막 pq가 토막 ab와 나란히(약 12도 안) near만큼 붙어 함께 가는 길이 */
export function alongside(a: P2, b: P2, p: P2, q: P2, near: number): number {
  const [l, m] = [Math.hypot(b[0] - a[0], b[1] - a[1]), Math.hypot(q[0] - p[0], q[1] - p[1])];
  if (!(l > 0 && m > 0)) return 0;
  const u: P2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  if (Math.abs((q[1] - p[1]) * u[0] - (q[0] - p[0]) * u[1]) > 0.2 * m) return 0;
  // [ab를 따라, 옆으로]
  const [s, t] = [p, q].map((o): P2 => [(o[0] - a[0]) * u[0] + (o[1] - a[1]) * u[1], (o[1] - a[1]) * u[0] - (o[0] - a[0]) * u[1]]) as [P2, P2];
  const rise = t[1] - s[1];
  let [lo, hi] = [0, 1];
  if (Math.abs(rise) < 1e-9) {
    if (Math.abs(s[1]) > near) return 0;
  } else {
    const [x, y] = [(-near - s[1]) / rise, (near - s[1]) / rise];
    [lo, hi] = [Math.max(lo, Math.min(x, y)), Math.min(hi, Math.max(x, y))];
  }
  if (lo >= hi) return 0;
  const [x, y] = [s[0] + (t[0] - s[0]) * lo, s[0] + (t[0] - s[0]) * hi];
  return Math.max(0, Math.min(l, Math.max(x, y)) - Math.max(0, Math.min(x, y)));
}
type Box = readonly [number, number, number, number];
/** 꼬리표 하나를 놓은 자리: 글의 가운데, 지시선이 있으면 글 쪽 끝(from)과 구멍 테두리(to), 한 번 꺾었으면 꺾은 점(via — 576차) */
type Put = { at: P2; from?: P2; to?: P2; via?: P2 };
/** 놓아 볼 자리: 글 상자, 값, 이 뒤의 것들이 모두 이보다 비싼 값 */
type Try = { x: Put; box: Box; cost: number; low: number };
/** 놓아 보는 방향: 중심선을 피해 비스듬한 쪽 먼저 */
const WAYS = [45, 135, -45, -135, 0, 180, 90, -90, 22.5, 157.5, -22.5, -157.5, 67.5, 112.5, -67.5, -112.5].map((d): P2 => [Math.cos((d * Math.PI) / 180), Math.sin((d * Math.PI) / 180)]);
/** 다시 놓을 때 돌아보는 방향: 2.5도마다. fine은 구멍 가까이에서는 건너뛰는 것(5도 사이), axis는 중심선과 나란한 네 방향, side는 WAYS와 같은 차례(오른쪽 위 0, 왼쪽 위 1, 오른쪽 아래 2, 왼쪽 아래 3) */
const FINE = Array.from({ length: 144 }, (_, k) => {
  const dir: P2 = [Math.cos(((45 + 2.5 * k) * Math.PI) / 180), Math.sin(((45 + 2.5 * k) * Math.PI) / 180)];
  return { dir, axis: k % 36 === 18, fine: k % 2 === 1, side: (dir[0] < 0 ? 1 : 0) + (dir[1] < 0 ? 2 : 0) };
});
/** 놓은 자리의 값(글자 높이의 배수인 거리에 더한다): 지시선을 그으면, 중심선과 나란하면, 다른 구멍을 스치면, 다른 구멍 하나를 지나면, 다른 지시선 · 글 하나와 만나면, side 하나마다(거리가 비슷하면 같은 쪽에 — 고른 격자의 꼬리표가 위아래로 흩어지지 않는다) */
const [LED, AXIAL, GRAZE, THROUGH, MEET, SIDE] = [0.5, 2, 4, 60, 30, 0.05];
/** 다시 놓을 것의 수 × 가장 먼 거리(글자 높이의 배수)가 이보다 크면 다시 놓지 않는다. 구멍 2,116개인 판의 세 그림과 단면도가 13,404, 2,500개가 570만이다(글이 용지에 다 들지 않아 가장 먼 거리가 뛴다) */
const HOPELESS = 400_000;
/** 걸리는 것을 걷어 다시 놓기를 몇 번까지 할지 */
const TURNS = 16;
/** 다른 구멍에서 이만큼(용지 mm)은 떨어져 지나게 */
const SPARE = 0.3;
/** 구멍 테두리에서 글까지의 틈(글자 높이의 배수). 이 뒤로는 1.3배씩 */
const GAPS = [0.6, 1, 1.6, 2.4, 3.4, 4.6, 6];
/**
 * 꺾은 지시선(576차)을 찾을 때: 꺾은 점까지의 거리들과 꺾은 뒤의 가장 짧은 길이(글자 높이의 배수), 꺾은 각의 코사인이 이보다 작으면 되돌아가는 것이라 뺀다, 구멍마다 볼 글자리의 수(가까운 것부터),
 * 도면 하나에서 꺾은 뒤의 토막을 재어 볼 횟수(막힌 구멍이 많은 도면에서 닿는다 — 남은 것은 곧은 채 둔다)
 */
const KNEES = [0.8, 1.2, 1.8, 2.6, 3.6, 5, 7, 10];
const FOLD = -0.17;
const PLACES = 400;
const TRIALS = 200_000;
/** 가는 선과 나란히 이보다(용지 mm) 길게 겹치지 않게 */
const LAP = 1;

/** 선 하나를 step(용지 mm)보다 곱게 꺾은선으로 */
export function trail(s: Seg, step: number): P2[] {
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
 * 꼬리표를 놓는다(표는 addTable). art는 이미 놓은 선들(그림 · 중심선 · 치수), texts는 치수 글의 상자들, fence는 꼬리표도 지시선도 걸치지 않을 선들(부품 번호의 지시선 — 579차. 모두 도면 좌표). hopeless는 시험에서 그 한도를 낮추는 길이다. 돌려주는 것도 도면 좌표
 */
export function holeSheet({ views }: Pick<Plan, 'views'>, art: readonly Seg[], texts: readonly (readonly number[])[], paper: number, fence: readonly (readonly [P2, P2])[] = [], hopeless = HOPELESS): Sheet {
  const [ox, oy] = [views[0]!.box[0]!, views[0]!.box[1]!];
  const go = (q: readonly number[]): P2 => [(q[0]! - ox) / paper, (q[1]! - oy) / paper];
  const back = (q: P2): P2 => [q[0] * paper + ox, q[1] * paper + oy];
  /** 원점 표시도 꼬리표처럼 글 자리를 찾는다 */
  const spots = [...views.map((v) => ({ text: '0,0', at: go(v.box), r: 1 })), ...views.flatMap((v) => v.spots.map((s) => ({ text: s.tag, at: go(s.at), r: s.r / paper })))];
  /** 글자 높이 h의 바탕: 그림의 선 · 치수 글 · 구멍 테두리가 지나는 칸 */
  const ground = (h: number): Field => {
    const field = new Field(h / 5);
    for (const s of art) {
      const pts = trail(s, field.cell * 2 * paper);
      for (let i = 1; i < pts.length; i++) field.line(go(pts[i - 1]!), go(pts[i]!), ART);
    }
    for (const b of texts) field.fill([...go(b), ...go(b.slice(2))], WRITING);
    for (const [a, b] of fence) field.line(go(a), go(b), WRITING);
    spots.forEach(({ at, r }, i) => {
      const n = Math.max(12, Math.ceil((2 * Math.PI * r) / field.cell));
      for (let k = 0; k < n; k++) {
        const [a, b] = [k, k + 1].map((q): P2 => [at[0] + r * Math.cos((2 * Math.PI * q) / n), at[1] + r * Math.sin((2 * Math.PI * q) / n)]) as [P2, P2];
        field.line(a, b, ART, i);
      }
    });
    return field;
  };
  const boxOf = (i: number, h: number, mid: P2): Box => {
    const [w, t] = [(spots[i]!.text.length * h) / 2, h / 2];
    return [mid[0] - w, mid[1] - t, mid[0] + w, mid[1] + t];
  };
  const keep = (field: Field, i: number, h: number, x: Put): Put => {
    field.fill(boxOf(i, h, x.at), WRITING);
    if (x.from) field.line(x.from, x.to!, LEADER);
    return x;
  };
  /** i의 글을 (cx, cy) 쪽으로 테두리에서 gap만큼 떨어뜨려 놓을 수 있으면 그 자리. 지시선은 ok가 받아들이는 것만이고, closer가 참인 자리에는 지시선 없이 두지 않는다 */
  const seat = (field: Field, i: number, h: number, [cx, cy]: P2, gap: number, ok: (to: P2, from: P2) => boolean, closer: (box: Box) => boolean = () => false): Put | null => {
    const { at, r, text } = spots[i]!;
    const [w, t] = [(text.length * h) / 2, h / 2];
    const reach = Math.abs(cx) * w + Math.abs(cy) * t;
    const mid: P2 = [at[0] + cx * (r + gap + reach), at[1] + cy * (r + gap + reach)];
    const box: Box = [mid[0] - w, mid[1] - t, mid[0] + w, mid[1] + t];
    const room = 0.25 * h;
    if (!field.free([box[0]! - room, box[1]! - room, box[2]! + room, box[3]! + room])) return null;
    const clear = Math.max(gap, room);
    if (gap <= h && !field.foreign([box[0]! - clear, box[1]! - clear, box[2]! + clear, box[3]! + clear], i) && !closer(box)) return { at: mid };
    if (gap < 0.8 * h) return null;
    // 글 상자의 가장자리에서 구멍 테두리까지
    const d: P2 = [at[0] - mid[0], at[1] - mid[1]];
    const l = Math.hypot(...d);
    const out = Math.min(Math.abs(d[0]) > 1e-9 ? ((w + room) * l) / Math.abs(d[0]) : Infinity, Math.abs(d[1]) > 1e-9 ? ((t + room) * l) / Math.abs(d[1]) : Infinity);
    const from: P2 = [mid[0] + (d[0] * out) / l, mid[1] + (d[1] * out) / l];
    const to: P2 = [at[0] - (d[0] * r) / l, at[1] - (d[1] * r) / l];
    return ok(to, from) ? { at: mid, from, to } : null;
  };
  /** 글자 높이 h로 모두 놓는다. 곁에 놓지 못한 것이 most보다 많으면 멀리 찾지 않고 그만둔다(null) */
  const lay = (h: number, most: number): Put[] | null => {
    const field = ground(h);
    /** near면 GAPS 안에서만(없으면 null), 아니면 그 밖에서. 엄격한 돌기는 그림을 벗어나고도 한참 지나면 그만두고, 글을 지나는 지시선이라도 긋는다 */
    const seek = (i: number, near: boolean): Put | null => {
      const last = GAPS[GAPS.length - 1]!;
      for (const strict of near ? [true] : [true, false])
        for (let k = 0, gap = (near ? GAPS[0]! : last * 1.3) * h; near ? k < GAPS.length : !strict || gap <= 2000; k++, gap = near ? GAPS[k]! * h : gap * 1.3)
          for (const [i0, dir] of WAYS.entries()) {
            // 0,0은 그림의 바깥쪽(왼쪽 아래)부터. 지시선은 구멍 쪽부터 본다: 촘촘한 데서는 곁의 글에 곧 막힌다
            const x = seat(field, i, h, spots[i]!.text === '0,0' ? WAYS[(i0 + 3) % 16]! : dir, gap, (to, from) => !strict || field.open(to, from));
            if (x) return keep(field, i, h, x);
          }
      return null;
    };
    // 가까운 자리에 놓을 수 있는 것을 모두 놓은 뒤에 남은 것을 멀리
    const put = spots.map((_, i) => seek(i, true));
    if (put.filter((x) => !x).length > most) return null;
    return put.map((x, i) => x ?? seek(i, false)!);
  };
  const discs = new Bins();
  spots.forEach(({ at: [x, y], r }, i) => discs.put(i, x - r, y - r, x + r, y + r));
  /** i에서 나온 지시선이 spare보다 가까이 지나는 다른 구멍의 수. 시작점을 품은 구멍(가운데가 같은 큰 구멍 따위)은 그 안으로 더 들어갈 때만 */
  const pierced = (i: number, to: P2, from: P2, spare = 0): number => {
    const hit: number[] = [];
    discs.along(to, from, (j) => {
      const { at, r } = spots[j]!;
      if (j !== i && toward(at, to, from) < Math.min(r + spare, Math.hypot(at[0] - to[0], at[1] - to[1])) - 1e-6 && !hit.includes(j)) hit.push(j);
    });
    return hit.length;
  };
  /** 글 상자에서 i의 테두리까지(상자가 구멍 안이면 음수) */
  const away = (i: number, b: Box): number => {
    const { at, r } = spots[i]!;
    return Math.hypot(Math.max(b[0] - at[0], 0, at[0] - b[2]), Math.max(b[1] - at[1], 0, at[1] - b[3])) - r;
  };
  /** i의 글에 다른 구멍이 제 구멍만큼(spare까지 더 먼 것도) 가까운지: 지시선이 없으면 어느 구멍의 것인지 모른다. 원점의 0,0은 구멍의 꼬리표로 읽히지 않아 견주지 않는다 */
  const nearer = (i: number, b: Box, spare: number): boolean => {
    const own = away(i, b) + spare;
    return i >= views.length && own > spare && discs.around(b[0] - own, b[1] - own, b[2] + own, b[3] + own, (j) => j !== i && j >= views.length && Math.abs(away(j, b)) < own);
  };
  /**
   * 573차: 지시선이 다른 구멍 · 다른 지시선 · 글을 지나는 것(과 지시선이 없는데 다른 구멍이 제 구멍만큼 가까운 것)을 그러지 않는 자리로 옮긴다. 그런 것이 없으면 놓은 것을 그대로 돌려준다.
   * 글자 높이는 바꾸지 않고, 이미 가장 멀리 놓인 꼬리표보다 멀리 두지 않는다.
   * ① 걸리는 것을 모두 걷어 내고 가장 싸게 놓을 수 있는 것부터 다시 놓는다 ② 그래도 걸리는 것은 막고 선 꼬리표 셋까지를 저마다 빈 자리로 옮겨 본다(모두 더한 값이 줄 때만)
   * 걸음 수: 걸리는 것 B개마다 놓아 볼 자리(방향 144 × 고리 — 방향마다 구멍 여섯을 지나면 그만 본다)의 상수 배이고, ①에서 다음 것을 고르는 데 B²의 아주 싼 비교가 든다. B는 구멍 수의 열에 하나쯤이다
   */
  /** 다시 놓기를 그만두었는지 */
  let given = false;
  const tidy = (put: Put[], h: number): Put[] => {
    const now = put.map((x, i): Try | null => ({ x, box: boxOf(i, h, x.at), cost: 0, low: 0 }));
    const room = 0.25 * h;
    const tags = new Bins();
    const add = (i: number, t: Try): void => {
      now[i] = t;
      tags.put(i, ...t.box);
      const { from, to } = t.x;
      if (from) tags.put(i, Math.min(from[0], to![0]), Math.min(from[1], to![1]), Math.max(from[0], to![0]), Math.max(from[1], to![1]));
    };
    now.forEach((t, i) => add(i, t!));
    /** 이번 물음에서 이미 본 것(같은 것이 여러 바구니에 있다) */
    const seen = new Uint32Array(put.length);
    let asked = 0;
    /** 놓인 것 가운데 이 자리와 부딪히는 것들. most보다 많으면 null */
    const clash = (i: number, { x, box }: Try, most: number): number[] | null => {
      const hit: number[] = [];
      asked++;
      const wide: Box = [box[0] - room, box[1] - room, box[2] + room, box[3] + room];
      const ask = (j: number): boolean => {
        if (seen[j] === asked) return false;
        seen[j] = asked;
        const o = now[j];
        if (j === i || !o) return false;
        const { box: b, x: y } = o;
        if ((b[0] < wide[2] && wide[0] < b[2] && b[1] < wide[3] && wide[1] < b[3]) || (y.from && enters(y.from, y.to!, wide)) || (x.from && (enters(x.from, x.to!, b) || (y.from && crosses(x.from, x.to!, y.from, y.to!))))) hit.push(j);
        return hit.length > most;
      };
      return tags.around(...wide, ask) || (x.from && tags.along(x.to!, x.from, ask)) ? null : hit;
    };
    /** i의 지시선이 만나는 다른 지시선 · 글의 수 */
    const met = (i: number): number => {
      const { from, to } = now[i]!.x;
      let n = 0;
      asked++;
      if (from)
        tags.along(to!, from, (j) => {
          if (seen[j] === asked) return;
          seen[j] = asked;
          const o = now[j]!;
          if (j !== i && ((o.x.from && crosses(from, to!, o.x.from, o.x.to!)) || enters(from, to!, o.box))) n++;
        });
      return n;
    };
    const price = (i: number, x: Put, box: Box): number => away(i, box) / h + (x.from ? LED + THROUGH * pierced(i, x.to!, x.from) : nearer(i, box, 0.1 * h) ? THROUGH : 0);
    const wrong = (): number[] => now.flatMap((t, i) => ((t!.x.from ? pierced(i, t!.x.to!, t!.x.from) || met(i) : nearer(i, t!.box, 0.1 * h)) ? [i] : []));
    let bad = wrong();
    if (!bad.length) return put;
    let cap = 6 * h;
    now.forEach((t, i) => {
      t!.cost = price(i, t!.x, t!.box);
      cap = Math.max(cap, away(i, t!.box));
    });
    // 579차: 걸리는 것이 수천 개이고 이미 멀리 끌려 나가 있으면(종이에서 읽히지 않게 촘촘한 도면) 다시 놓아도 거의 그대로인데 셈은 몇 분이 걸린다. 놓은 그대로 두고 그 수를 알린다
    if ((bad.length * cap) / h > hopeless) {
      given = true;
      return put;
    }
    const field = ground(h);
    const tries = new Map<number, { all: Try[]; late: Try[]; gap: number; dead: Uint8Array }>();
    /** i를 놓아 볼 자리의 k째: 테두리에서 가까운 고리부터 달라고 할 때마다 셈하고, 다른 구멍을 지나는 것은 맨 뒤에 둔다 */
    const choice = (i: number, k: number): Try | undefined => {
      let q = tries.get(i);
      if (!q) {
        tries.set(i, (q = { all: [], late: [], gap: GAPS[0]! * h, dead: new Uint8Array(FINE.length) }));
        // 제 구멍 안(가운데, 또는 중심선의 십자가 나눈 네 칸)에 글이 들면 그것도
        const { at, r } = spots[i]!;
        const [w, t] = [boxOf(i, h, at)[2] - at[0], h / 2];
        if (i >= views.length)
          for (const [x, y] of [[0, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]] as const) {
            const [dx, dy] = [x * (w + 1.5 * room), y * (t + 1.5 * room)];
            const box = boxOf(i, h, [at[0] + dx, at[1] + dy]);
            if (Math.hypot(Math.abs(dx) + w, Math.abs(dy) + t) < r - room && field.free([box[0] - room, box[1] - room, box[2] + room, box[3] + room])) q.all.push({ x: { at: [at[0] + dx, at[1] + dy] }, box, cost: 1, low: 0 });
          }
      }
      const { all, late, dead } = q;
      while (all.length <= k && q.gap < Infinity) {
        const { gap } = q;
        if (gap > cap || dead.every((v) => v)) {
          q.gap = Infinity;
          late.sort((a, b) => a.cost - b.cost);
          for (const t of late) all.push({ ...t, low: t.cost });
          break;
        }
        q.gap *= 1.15;
        const ring: Try[] = [];
        FINE.forEach((f, n) => {
          if (dead[n] || (f.fine && gap < 3 * h)) return;
          const x = seat(field, i, h, f.dir, gap, (to, from) => field.open(to, from), (b) => nearer(i, b, 0.25 * h));
          if (!x) return;
          const box = boxOf(i, h, x.at);
          const through = x.from ? pierced(i, x.to!, x.from) : 0;
          // 같은 방향으로 더 멀리 가면 지나는 구멍이 줄지 않는다
          if (through > 5) return void (dead[n] = 1);
          const t: Try = { x, box, cost: away(i, box) / h + SIDE * f.side + (x.from ? LED + THROUGH * through + (f.axis ? AXIAL : 0) + GRAZE * (pierced(i, x.to!, x.from, SPARE) - through) : 0), low: gap / h };
          (through ? late : ring).push(t);
        });
        ring.sort((a, b) => a.cost - b.cost);
        for (const t of ring) all.push(t);
      }
      return all[k];
    };
    /** 값이 most보다 싼 것 가운데 아무것과도 부딪히지 않는 첫 자리(k째부터)와 그 번호 */
    const vacant = (i: number, most: number, k = 0): [Try, number] | null => {
      for (; ; k++) {
        const t = choice(i, k);
        if (!t || t.low >= most) return null;
        if (t.cost < most && clash(i, t, 0)) return [t, k];
      }
    };
    // 놓지 못한 것이 나오면 그것을 맨 앞에 세워 처음부터 다시(맨 앞에서도 못 놓으면 옛 자리에 둔다). 마지막 번에는 못 놓은 것만 옛 자리에 두고 끝까지 간다
    const before = [...now];
    let ahead: number[] = [];
    const fixed = new Set<number>();
    for (let turn = 1; ; turn++) {
      for (const i of bad) if (!fixed.has(i)) now[i] = null;
      let fail = -1;
      /** i를 놓지 못했다: 여기서 그만두고 다시 할지 */
      const miss = (i: number): boolean => {
        if (turn < TURNS) fail = i;
        else now[i] = before[i]!;
        return turn < TURNS;
      };
      for (const i of ahead) {
        const v = vacant(i, Infinity);
        if (v) add(i, v[0]);
        else if (miss(i)) break;
      }
      const queue = new Map<number, [Try, number]>();
      const line = (i: number, k: number): boolean => {
        const v = vacant(i, Infinity, k);
        if (v) queue.set(i, v);
        else queue.delete(i);
        return !v && miss(i);
      };
      if (fail < 0) for (const i of bad) if (!ahead.includes(i) && !fixed.has(i) && line(i, 0)) break;
      while (queue.size && fail < 0) {
        let [pick, best] = [-1, [{ cost: Infinity }, 0] as unknown as [Try, number]];
        for (const [i, v] of queue) if (v[0].cost < best[0].cost) [pick, best] = [i, v];
        if (clash(pick, best[0], 0)) {
          add(pick, best[0]);
          queue.delete(pick);
        } else line(pick, best[1] + 1);
      }
      if (fail < 0) break;
      before.forEach((t, i) => (now[i] = t));
      if (ahead[0] === fail) fixed.add(ahead.shift()!);
      else ahead = [fail, ...ahead.filter((i) => i !== fail)];
    }
    for (let round = 0; round < 5 && (bad = wrong()).length; round++)
      for (const i of bad) {
        const was = now[i]!;
        let least = was.cost + MEET * met(i);
        let moves: [number, Try][] = [];
        /** 옮겨 보는 횟수와, 저마다 옮기지 못한 횟수 */
        let left = 200;
        const stuck = new Map<number, number>();
        now[i] = null;
        for (let k = 0; ; k++) {
          const t = choice(i, k);
          if (!t || t.low >= least) break;
          if (t.cost >= least) continue;
          const block = clash(i, t, left > 0 ? 3 : 0);
          if (!block || block.some((j) => (stuck.get(j) ?? 0) > 12)) continue;
          if (block.length) left--;
          const had = block.map((j) => now[j]!);
          let total = t.cost;
          const got: [number, Try][] = [[i, t]];
          for (const j of block) now[j] = null;
          add(i, t);
          for (const [q, j] of block.entries()) {
            const u = vacant(j, least - total + had[q]!.cost);
            if (!u) {
              total = Infinity;
              stuck.set(j, (stuck.get(j) ?? 0) + 1);
              break;
            }
            total += u[0].cost - had[q]!.cost;
            got.push([j, u[0]]);
            add(j, u[0]);
          }
          block.forEach((j, q) => (now[j] = had[q]!));
          now[i] = null;
          if (total < least) [least, moves] = [total, got];
        }
        now[i] = was;
        for (const [j, t] of moves) add(j, t);
      }
    return now.map((t) => t!.x);
  };
  // 열에 하나보다 많이 멀리 밀리면 글자를 줄여 처음부터 다시
  let high = HEIGHTS[0]!;
  let best: Put[] | null = null;
  for (const [k, h] of HEIGHTS.entries()) {
    best = lay((high = h), k < HEIGHTS.length - 1 ? Math.max(2, spots.length / 10) : Infinity);
    if (best) break;
  }
  best = tidy(best!, high);
  const out: Sheet = { words: [], lines: [], dots: views.map((v) => ({ c: [v.box[0]!, v.box[1]!], r: paper })) };
  /** 지시선이 다른 구멍을 지나는지 */
  const caught = (x: Put, i: number): boolean => !!x.from && !!(pierced(i, x.to!, x.via ?? x.from) || (x.via && pierced(i, x.via, x.from)));
  const write = (list: readonly Put[]): void => {
    [out.words, out.lines] = [[], []];
    // 끝내 다른 구멍을 지나는 것이 남은 도면에서는 지시선마다 제 구멍의 테두리에 화살촉을 단다
    const heads = list.some(caught);
    if (given) out.left = list.filter(caught).length;
    list.forEach((x, i) => {
      out.words.push({ at: back(x.at), h: high * paper, text: spots[i]!.text, mid: true });
      if (!x.from) return;
      const [to, from] = [x.to!, x.via ?? x.from];
      if (x.via) out.lines.push([back(x.from), back(x.via)]);
      out.lines.push([back(from), back(to)]);
      if (!heads) return;
      const l = Math.hypot(from[0] - to[0], from[1] - to[1]);
      const a = Math.min(high, l / 2) / l;
      const [u, v] = [(from[0] - to[0]) * a, (from[1] - to[1]) * a];
      for (const k of [0.25, -0.25]) out.lines.push([back(to), back([to[0] + u - v * k, to[1] + v + u * k])]);
    });
  };
  /**
   * 576차: 다른 구멍을 지나는 것만, 한 번 꺾어 나갈 수 있으면 그 자리로 옮긴다. 나머지는 그대로다. 꺾은 점은 구멍에서 곧게 나가 아무것도 지나지 않는 데, 글은 이미 가장 멀리 놓인 꼬리표(또는 글자 높이의 10배)보다 멀지 않은 빈 자리다.
   * 두 토막은 다른 구멍 · 다른 지시선 · 글 · 전체 치수 · 자르는 선의 표시를 지나지 않고, 그림 선 · 중심선과 나란히 겹치지 않는다. 일의 양은 옮길 것마다 (꺾을 데 × 글자리)이고 도면마다 TRIALS까지다
   * 579차: 답은 그대로 두고 셈만 줄였다. 횟수를 다 쓴 뒤에도 남은 것마다 자리를 찾던 것을 그만두고, 값이 싼 것부터 볼 때 수십만 개를 모두 줄 세우지 않고 싼 묶음부터 세우고, 나란한 선은 곁의 것만 본다
   */
  const bent = (put: readonly Put[], bars: readonly (readonly [P2, P2])[], boxes: readonly (readonly number[])[], edge: readonly number[]): Put[] => {
    const h = high;
    const now = [...put];
    const field = ground(h);
    for (const [a, b] of bars) field.line(go(a), go(b), LEADER);
    for (const b of boxes) field.fill([...go(b), ...go(b.slice(2))], WRITING);
    const [x0, y0, x1, y1] = [...go(edge), ...go(edge.slice(2))] as [number, number, number, number];
    const room = 0.25 * h;
    const near = Math.min(0.4, h / 4);
    const legs = ({ from, via, to }: Put): [P2, P2][] => (!from ? [] : via ? [[to!, via], [via, from]] : [[to!, from]]);
    const tags = new Bins();
    const add = (i: number, x: Put): void => {
      now[i] = x;
      tags.put(i, ...boxOf(i, h, x.at));
      for (const [a, b] of legs(x)) tags.put(i, Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1]));
    };
    now.forEach((x, i) => add(i, x));
    const lines = art.flatMap((s): [P2, P2][] => (s.kind === 'line' ? [[go(s.a), go(s.b)]] : []));
    const straight = new Bins();
    lines.forEach(([a, b], k) => straight.put(k, Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])));
    const fence = bars.map(([a, b]): [P2, P2] => [go(a), go(b)]);
    const cap = put.reduce((m, x, i) => Math.max(m, away(i, boxOf(i, h, x.at))), 10 * h);
    let left = TRIALS;
    const find = (i: number): Put | null => {
      // 재어 볼 횟수를 다 썼으면 무엇을 찾아도 재지 못한다
      if (left <= 0) return null;
      const { at, r, text } = spots[i]!;
      const [w, t] = [(text.length * h) / 2, h / 2];
      /** 토막이 아무것도 지나지 않는지 */
      const free = (a: P2, b: P2, spare: number): boolean =>
        !pierced(i, a, b, spare) &&
        !field.hits(a, b, WRITING | LEADER) &&
        !fence.some(([p, q]) => crosses(a, b, p, q)) &&
        !tags.along(a, b, (j) => j !== i && (enters(a, b, boxOf(j, h, now[j]!.at)) || legs(now[j]!).some(([c, d]) => crosses(a, b, c, d)))) &&
        !straight.along(a, b, (k) => alongside(a, b, ...lines[k]!, near) > LAP);
      // 글자리: 둘레의 빈 데를 가까운 것부터
      const step = Math.max(h / 2, (r + cap) / 40);
      const n = Math.ceil((r + cap + w) / step);
      const seats: { mid: P2; d: number }[] = [];
      for (let p = -n; p <= n; p++)
        for (let q = -n; q <= n; q++) {
          const mid: P2 = [at[0] + p * step, at[1] + q * step];
          const box = boxOf(i, h, mid);
          const d = away(i, box);
          const wide = grown(box, room);
          if (d < room || d > cap || wide[0] < x0 || wide[1] < y0 || wide[2] > x1 || wide[3] > y1 || !field.free(wide)) continue;
          if (tags.around(...wide, (j) => {
            if (j === i) return false;
            const b = boxOf(j, h, now[j]!.at);
            return (b[0] < wide[2] && wide[0] < b[2] && b[1] < wide[3] && wide[1] < b[3]) || legs(now[j]!).some(([c, e]) => enters(c, e, wide));
          })) continue;
          // 다른 구멍 안에는 두지 않는다
          if (discs.around(...mid, ...mid, (j) => j !== i && Math.hypot(spots[j]!.at[0] - mid[0], spots[j]!.at[1] - mid[1]) < spots[j]!.r && Math.hypot(spots[j]!.at[0] - at[0], spots[j]!.at[1] - at[1]) > spots[j]!.r)) continue;
          seats.push({ mid, d });
        }
      seats.sort((a, b) => a.d - b.d);
      for (const spare of [SPARE, 0]) {
        // 꺾을 데: 구멍에서 곧게 나가 처음 막히는 데까지
        const knees = FINE.flatMap(({ dir, axis }, k) => {
          if (axis || k % 2) return [];
          const to: P2 = [at[0] + dir[0] * r, at[1] + dir[1] * r];
          const got: { via: P2; to: P2; dir: P2; s: number }[] = [];
          for (const more of KNEES) {
            const via: P2 = [to[0] + dir[0] * more * h, to[1] + dir[1] * more * h];
            if (more * h > cap || !free(to, via, spare)) break;
            // 꺾은 점이 다른 꼬리표 곁이면 그 꼬리표의 지시선으로 읽힌다
            if (!tags.around(via[0] - h, via[1] - h, via[0] + h, via[1] + h, (j) => j !== i && enters(via, via, grown(boxOf(j, h, now[j]!.at), 0.5 * h)))) got.push({ via, to, dir, s: more });
          }
          return got;
        });
        if (!knees.length) continue;
        /** 글자리와 꺾을 데의 짝마다: 글 쪽 토막의 길이와 값(놓을 수 없으면 끝없이 비싸다). 짝의 번호는 글자리 × 꺾을 데의 수 + 꺾을 데 */
        const close = seats.slice(0, PLACES);
        const cost = new Float64Array(close.length * knees.length).fill(Infinity);
        const legOf = (k: number): { v: P2; l: number; e: number } => {
          const { via } = knees[k % knees.length]!;
          const { mid } = close[Math.floor(k / knees.length)]!;
          const v: P2 = [mid[0] - via[0], mid[1] - via[1]];
          const l = Math.hypot(...v);
          return { v, l, e: l - Math.min(Math.abs(v[0]) > 1e-9 ? ((w + room) * l) / Math.abs(v[0]) : Infinity, Math.abs(v[1]) > 1e-9 ? ((t + room) * l) / Math.abs(v[1]) : Infinity) };
        };
        let [least, most] = [Infinity, -Infinity];
        for (let k = 0; k < cost.length; k++) {
          const { v, l, e } = legOf(k);
          const { dir, s } = knees[k % knees.length]!;
          const cos = (v[0] * dir[0] + v[1] * dir[1]) / (l || 1);
          if (e < KNEES[0]! * h || cos < FOLD) continue;
          const c = (cost[k] = s + e / h + (1 - cos));
          if (c < least) least = c;
          if (c > most) most = c;
        }
        // 싼 것부터(값이 같으면 앞의 것부터): 값의 폭을 두 배씩 넓혀 가며 그 안의 것만 줄 세운다
        for (let [from, step] = [least, 1]; from <= most; from += step, step *= 2) {
          const some: number[] = [];
          for (let k = 0; k < cost.length; k++) if (cost[k]! >= from && cost[k]! < from + step) some.push(k);
          some.sort((a, b) => cost[a]! - cost[b]! || a - b);
          for (const k of some) {
            if (left-- <= 0) return null;
            const { via, to } = knees[k % knees.length]!;
            const { v, l, e } = legOf(k);
            const end: P2 = [via[0] + (v[0] * e) / l, via[1] + (v[1] * e) / l];
            // 제 구멍 위로 되돌아오지도 않는다
            if (toward(at, via, end) > r + SPARE && free(via, end, spare)) return { at: close[Math.floor(k / knees.length)]!.mid, from: end, via, to };
          }
        }
      }
      return null;
    };
    // 하나를 옮기면 다른 것의 길이 열리기도 한다
    let rest = put.flatMap((x, i) => (caught(x, i) ? [i] : []));
    for (let was = Infinity; rest.length && rest.length < was; ) {
      was = rest.length;
      rest = rest.filter((i) => {
        const got = find(i);
        if (got) add(i, got);
        return !got;
      });
    }
    return now;
  };
  write(best);
  if (best.some(caught)) out.bend = (...with3) => write(bent(best!, ...with3));
  return out;
}
/** 글이 차지하는 상자의 두 귀 */
export const wordBox = ({ at, h, text, mid, wide }: Words): P2[] => {
  const w = (wide ?? count(text)) * h;
  return mid ? [[at[0] - w / 2, at[1] - h / 2], [at[0] + w / 2, at[1] + h / 2]] : [at, [at[0] + w, at[1] + h]];
};
/** 이미 놓은 것들의 오른쪽 위(hi)에 표를 더한다 */
export function addTable(p: Plan, out: Sheet, hi: P2, paper: number): void {
  drawTable(p, hi[0] + AWAY * paper, hi[1], paper, out);
}
