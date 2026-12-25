/**
 * 달라진 것의 표(595차 — 순수, 투영도 워커 조각): 번호마다 무엇이 어떻게 바뀌었는지를 도면의 글로 적고, 구멍 표와 같은 꼴의 표로 나눈다.
 * 도면 안의 글은 구멍 표처럼 화면 언어와 상관없이 영어다(도면의 기본 글꼴에 한글 · 한자가 없다). 부품표 쪽과 화면의 글은 견주기 탭(compareview.ts)의 것을 화면 언어로 쓴다
 */
import type { SizeName, Note } from '../facediff';
import { type Grid, plain, type Sheet } from './holesheet';
import type { P2 } from './outline';
import type { ChangeLine } from './revisejob';

const NAMES: Record<ChangeLine['what'], string> = { hole: 'Hole', fillet: 'Fillet', plane: 'Flat face', cylinder: 'Cylindrical face', cone: 'Conical face', sphere: 'Spherical face', torus: 'Toroidal face', free: 'Free-form face', faces: 'Faces', spot: 'Mesh area', body: 'Body', shape: 'Whole shape' };
const SIZES: Record<SizeName, string> = { d: '%%c', r: 'R', depth: 'depth ', thick: 'to the opposite face ', boreD: 'counterbore %%c', boreDepth: 'counterbore depth ', sinkD: 'countersink %%c', sinkAngle: 'countersink angle ', tip: 'bottom angle ', angle: 'angle ' };
const DEG = new Set<SizeName>(['sinkAngle', 'tip', 'angle']);
const NOTES: Record<Note, string> = { opened: 'now through (was blind)', closed: 'now blind (was through)', bottom: 'bottom shape changed', groove: 'groove changed', 'bore+': 'counterbore added', 'bore-': 'counterbore removed', 'sink+': 'countersink added', 'sink-': 'countersink removed' };
const OPS: Record<NonNullable<ChangeLine['op']>, string> = { new: 'added', gone: 'removed', rim: 'outline changed', back: 'triangles flipped', odd: 'shape or position changed', seats: 'positions changed', moved: 'moved' };

/** 두 값을 갈릴 때까지 자릿수를 늘려 */
export function apartText(a: number, b: number, dec: number): [string, string] {
  let [x, y] = ['', ''];
  for (let p = dec; p <= dec + 5 && x === y; p++) [x, y] = [plain(a, p), plain(b, p)];
  return [x, y];
}
/** 한 줄의 글. mm는 1 mm가 도면 단위로 얼마인지(줄의 길이는 mm다), places · decimals는 길이 · 각의 소수 자리 */
export function changeText(l: ChangeLine, mm: number, places: number, decimals: number): string {
  const len = (v: number): string => plain(v * mm, places);
  const pair = ({ name, a, b }: ChangeLine['was'][number]): string => {
    const [x, y] = DEG.has(name) ? apartText(a, b, decimals) : apartText(a * mm, b * mm, places);
    const [sign, tail] = [SIZES[name].endsWith('%%c') ? '%%c' : name === 'r' ? 'R' : '', DEG.has(name) ? '%%d' : ''];
    return `${SIZES[name]}${y}${tail} (was ${sign}${x}${tail})`;
  };
  const size = l.size && !l.was.some((w) => w.name === l.size![0]) ? ` ${l.size[0] === 'd' ? '%%c' : 'R'}${len(l.size[1])}` : '';
  const many = l.n > 1 ? ` x${l.n}` : '';
  const bits = [
    ...(l.what === 'shape' ? ['changed; faces could not be matched one by one'] : []),
    ...(l.op && !(l.op === 'moved' && l.move) ? [OPS[l.op]] : []),
    ...l.was.map(pair),
    ...l.notes.map((n) => NOTES[n]),
    ...(l.move ? [`moved ${len(l.move)}`] : []),
    ...(l.turn ? [`tilted ${plain(l.turn, decimals)}%%d`] : []),
    ...(l.gap ? [`largest deviation ${len(l.gap)}`] : []),
  ];
  return `${NAMES[l.what]}${size}${many}${l.what === 'faces' ? ` (${l.now.length || l.old.length})` : ''}${bits.length ? `: ${bits.join(', ')}` : ''}`;
}

/** 용지 mm(holesheet.ts와 같다): 글자 높이 · 줄 · 칸의 여백 · 표까지, 글줄에 담는 글자 수(DXF · 글이 좁게 적히는 PDF) */
const [TEXT, ROW, PAD, AWAY] = [2.5, 5, 1.5, 12];
const [FOLD, LONG] = [46, 62];
const HEAD = ['NO', 'CHANGE', 'VIEW'] as const;
const TITLE = 'Changes from the previous file';
const count = (s: string): number => s.replace(/%%./g, '0').length;
/** 낱말 사이에서 접는다. 한 낱말이 넘치면 그대로 둔다 */
function fold(s: string, most: number): string[] {
  const out = [''];
  for (const w of s.split(' ')) {
    const last = out[out.length - 1]!;
    if (last && count(last) + 1 + count(w) > most) out.push(w);
    else out[out.length - 1] = last ? `${last} ${w}` : w;
  }
  return out;
}
export interface ChangeRow {
  no: number;
  text: string;
  /** 구름을 두른 그림의 이름들. 없으면 어디에도 보이지 않는 것 */
  views: string[];
}
type Line = { no: string; text: string[]; view: string[] };
export interface ChangePlan extends Grid {
  columns: Line[][];
}
/** 표를 단으로. tall은 용지의 높이(mm), broad는 글의 너비(글자 높이의 배수 — PDF는 제 글꼴의 너비, DXF는 글자마다 높이만큼) */
export function planChanges(rows: readonly ChangeRow[], tall: number, broad: (s: string) => number = count): ChangePlan {
  /** 칸의 글: PDF면 제 글꼴의 너비로 좁게 */
  const list = rows.map((r): Line => ({ no: String(r.no), text: fold(r.text, broad === count ? FOLD : LONG), view: fold(r.views.join(', ') || 'not visible in any view', 16) }));
  const deep = (l: Line): number => Math.max(l.text.length, l.view.length);
  const long = list.reduce((n, l) => Math.max(n, deep(l)), 1);
  const most = Math.max(long, Math.floor((tall * 0.95) / ROW) - 2);
  const columns: Line[][] = [[]];
  let left = most;
  for (const l of list) {
    if (left < deep(l)) {
      columns.push([]);
      left = most;
    }
    columns[columns.length - 1]!.push(l);
    left -= deep(l);
  }
  const wide = [(l: Line) => [l.no], (l: Line) => l.text, (l: Line) => l.view].map((of, k) => list.reduce((n, l) => of(l).reduce((m, s) => Math.max(m, broad(s)), n), broad(HEAD[k]!)) * TEXT + 2 * PAD);
  const one = wide.reduce((n, v) => n + v, 0);
  const high = columns.reduce((n, c) => Math.max(n, c.reduce((m, l) => m + deep(l), 0)), 0);
  return { wide, columns, size: [Math.max(broad(TITLE) * TEXT, columns.length * one + (columns.length - 1) * ROW), (2 + high) * ROW], least: ((2 + long + 1e-9) * ROW) / 0.95 };
}
/** 이미 놓은 것들의 오른쪽 위(hi)에 표를 더한다(holesheet.ts addTable과 같은 자리) */
export function addChanges({ wide, columns }: ChangePlan, out: Sheet, hi: P2, paper: number): void {
  const [x, y] = [hi[0] + AWAY * paper, hi[1]];
  const at = (u: number, v: number): P2 => [x + u * paper, y - v * paper];
  const write = (u: number, v: number, text: string): void => void out.words.push({ at: at(u, v * ROW + (ROW + TEXT) / 2), h: TEXT * paper, text });
  const line = (u0: number, v0: number, u1: number, v1: number): void => void out.lines.push([at(u0, v0 * ROW), at(u1, v1 * ROW)]);
  write(0, 0, TITLE);
  const one = wide.reduce((n, v) => n + v, 0);
  const edge = [0, wide[0]!, wide[0]! + wide[1]!, one];
  columns.forEach((list, i) => {
    const u = i * (one + ROW);
    HEAD.forEach((h, k) => write(u + edge[k]! + PAD, 1, h));
    line(u, 1, u + one, 1);
    line(u, 2, u + one, 2);
    let v = 2;
    for (const l of list) {
      write(u + PAD, v, l.no);
      l.text.forEach((s, k) => write(u + edge[1]! + PAD, v + k, s));
      l.view.forEach((s, k) => write(u + edge[2]! + PAD, v + k, s));
      v += Math.max(l.text.length, l.view.length);
      line(u, v, u + one, v);
    }
    for (const e of edge) line(u + e, 1, u + e, v);
  });
}
