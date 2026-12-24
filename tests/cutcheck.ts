/**
 * 574차: 단면도를 여럿 넣은 도면을 손셈과 견주는 도우미. 만들 때 적어 둔 표(상자 · 단이 진 구멍 · 원기둥의 자리와 크기)만으로 평면이 자른 넓이 · 윤곽의 점 · 점마다의 부품을 식으로 구하고,
 * 저장한 DXF · PDF를 저마다의 읽개로 되읽어 그림의 자리부터 스스로 찾아 견준다. 앱의 자르기 · 투영 · 놓기 · 빗금 코드를 쓰지 않는다.
 * 575차: 꺾인 단면은 평면마다의 손셈을 꺾는 자리로 나눠 본다. 구간의 넓이는 꺾는 자리와 나란한 줄마다 재료가 얼마나 드는지(직선과 상자 · 원기둥의 만남)를 식으로 재어 더한다
 */
import type { CutAsk } from '../src/app/projectdxf';
import type { Dxf } from './dxfread';
import { textBox } from './pdfcheck';
import { isText, type Pdf } from './pdfread';
import { cross, dot, rng, type V } from './projectcheck';
import { hexa, box as corners } from './holeText';
import { drilled } from './holeText';
import { Moved } from './centercheck';
import { pts, revolve } from './solids';
import type { P3 } from './stepText';

export type P2 = [number, number];
/** 입체 하나(모형 좌표): 상자와 위에서 아래로 뚫은 구멍들(높이 구간마다의 반지름), 또는 세운 원기둥(bores가 없고 r이 있다) */
export interface Solid {
  name: string;
  lo: V;
  hi: V;
  r?: number;
  bores: { x: number; y: number; steps: [z0: number, z1: number, r: number][] }[];
}
export interface Scene {
  w: Moved;
  solids: Solid[];
  m: V[];
  o: V;
  unit: 'mm' | 'inch';
}
/** 평면(모형 좌표) */
interface Plane {
  n: V;
  d: number;
}
const sub = (a: readonly number[], b: readonly number[]): V => [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!];
const mid = (s: Solid): P2 => [(s.lo[0] + s.hi[0]) / 2, (s.lo[1] + s.hi[1]) / 2];

/** 점이 입체의 재료 안인지 */
export function inside(s: Solid, p: V): boolean {
  if ([0, 1, 2].some((k) => p[k]! < s.lo[k]! || p[k]! > s.hi[k]!)) return false;
  if (s.r !== undefined) return Math.hypot(p[0] - mid(s)[0], p[1] - mid(s)[1]) <= s.r;
  return !s.bores.some((b) => b.steps.some(([z0, z1, r]) => p[2] >= z0 && p[2] <= z1 && Math.hypot(p[0] - b.x, p[1] - b.y) < r));
}
/** 반지름 r인 원판에서 가운데부터 잰 u까지의 띠의 넓이 */
const strip = (u: number, r: number): number => {
  const v = Math.max(-r, Math.min(r, u));
  return v * Math.sqrt(r * r - v * v) + r * r * Math.asin(v / r);
};
/** 평면이 자른 원기둥 토막(z0 ~ z1)의 넓이 */
function rodArea({ n, d }: Plane, [x, y]: P2, z0: number, z1: number, r: number): number {
  const at = d - n[0] * x - n[1] * y;
  const flat = Math.hypot(n[0], n[1]);
  if (flat < 1e-12) return at / n[2] > z0 && at / n[2] < z1 ? Math.PI * r * r : 0;
  if (Math.abs(n[2]) < 1e-12) return 2 * Math.sqrt(Math.max(0, r * r - (at / flat) ** 2)) * (z1 - z0);
  const [a, b] = [(at - n[2] * z0) / flat, (at - n[2] * z1) / flat];
  return Math.abs(strip(a, r) - strip(b, r)) / Math.abs(n[2]);
}
/** 평면이 자른 상자의 다각형(차례대로) */
function boxCut({ n, d }: Plane, { lo, hi }: Solid): V[] {
  const v = Array.from({ length: 8 }, (_, i): V => [i & 1 ? hi[0] : lo[0], i & 2 ? hi[1] : lo[1], i & 4 ? hi[2] : lo[2]]);
  const got: V[] = [];
  for (let i = 0; i < 8; i++)
    for (const k of [1, 2, 4]) {
      if (i & k) continue;
      const [p, q] = [v[i]!, v[i | k]!];
      const [a, b] = [dot(n, p) - d, dot(n, q) - d];
      if (a * b < 0) got.push([0, 1, 2].map((j) => p[j]! + ((q[j]! - p[j]!) * a) / (a - b)) as V);
    }
  if (got.length < 3) return [];
  const c = got.reduce((s, p) => [s[0]! + p[0] / got.length, s[1]! + p[1] / got.length, s[2]! + p[2] / got.length], [0, 0, 0]) as V;
  const X = sub(got[0]!, c);
  const Y = cross(n, X);
  return got.sort((p, q) => Math.atan2(dot(sub(p, c), Y), dot(sub(p, c), X)) - Math.atan2(dot(sub(q, c), Y), dot(sub(q, c), X)));
}
const polyArea = (n: V, list: readonly V[]): number => Math.abs(list.reduce((s, p, i) => s + dot(n, cross(p, list[(i + 1) % list.length]!)), 0)) / 2;
/** 평면이 자른 넓이 */
export function areaOf(p: Plane, s: Solid): number {
  if (s.r !== undefined) return rodArea(p, mid(s), s.lo[2], s.hi[2], s.r);
  return polyArea(p.n, boxCut(p, s)) - s.bores.reduce((v, b) => v + b.steps.reduce((w, [z0, z1, r]) => w + rodArea(p, [b.x, b.y], z0, z1, r), 0), 0);
}
/** p에서 dir로 간 직선이 재료 안에 드는 구간들(dir은 길이 1) */
function chord(s: Solid, p: V, dir: V): P2[] {
  const slab = (lo: number, hi: number, k: number, [a, b]: P2): P2 => (Math.abs(dir[k]!) < 1e-12 ? (p[k]! > lo && p[k]! < hi ? [a, b] : [0, 0]) : [Math.max(a, Math.min((lo - p[k]!) / dir[k]!, (hi - p[k]!) / dir[k]!)), Math.min(b, Math.max((lo - p[k]!) / dir[k]!, (hi - p[k]!) / dir[k]!))]);
  const rod = (x: number, y: number, r: number, [a, b]: P2): P2 => {
    const [A, B, C] = [dir[0] ** 2 + dir[1] ** 2, (p[0] - x) * dir[0] + (p[1] - y) * dir[1], (p[0] - x) ** 2 + (p[1] - y) ** 2 - r * r];
    if (A < 1e-20) return C < 0 ? [a, b] : [0, 0];
    const D = B * B - A * C;
    return D <= 0 ? [0, 0] : [Math.max(a, (-B - Math.sqrt(D)) / A), Math.min(b, (-B + Math.sqrt(D)) / A)];
  };
  let whole: P2 = [-1e9, 1e9];
  for (const k of s.r === undefined ? [0, 1, 2] : [2]) whole = slab(s.lo[k]!, s.hi[k]!, k, whole);
  if (s.r !== undefined) whole = rod(...mid(s), s.r, whole);
  if (!(whole[1] > whole[0])) return [];
  const gone = s.bores.flatMap((b) => b.steps.map(([z0, z1, r]) => rod(b.x, b.y, r, slab(z0, z1, 2, whole)))).filter(([a, b]) => b > a).sort((a, b) => a[0] - b[0]);
  const out: P2[] = [];
  let from = whole[0];
  for (const [a, b] of [...gone, [whole[1], whole[1]]] as P2[]) {
    if (a > from) out.push([from, a]);
    from = Math.max(from, b);
  }
  return out;
}
/** 원기둥 토막의 옆면과 평면이 만나는 점들과, 두 끝 원에서 평면이 지나는 점들 */
function rodCut({ n, d }: Plane, [x, y]: P2, z0: number, z1: number, r: number, most = 1440): V[] {
  const out: V[] = [];
  const flat = Math.hypot(n[0], n[1]);
  if (Math.abs(n[2]) > 1e-12)
    for (let i = 0; i < most; i++) {
      const a = (2 * Math.PI * i) / most;
      const [u, v] = [x + r * Math.cos(a), y + r * Math.sin(a)];
      const z = (d - n[0] * u - n[1] * v) / n[2];
      if (z >= z0 && z <= z1) out.push([u, v, z]);
    }
  if (flat > 1e-12)
    for (const z of [z0, z1]) {
      const h = (d - n[2] * z - n[0] * x - n[1] * y) / flat;
      if (Math.abs(h) < r) for (const s of [1, -1]) out.push([x + (n[0] * h) / flat + (s * n[1] * Math.sqrt(r * r - h * h)) / flat, y + (n[1] * h) / flat - (s * n[0] * Math.sqrt(r * r - h * h)) / flat, z]);
    }
  return out;
}
/** 자른 윤곽 위의 점들 */
export const cutPoints = (p: Plane, s: Solid): V[] => (s.r !== undefined ? rodCut(p, mid(s), s.lo[2], s.hi[2], s.r) : [...boxCut(p, s), ...s.bores.flatMap((b) => b.steps.flatMap(([z0, z1, r]) => rodCut(p, [b.x, b.y], z0, z1, r, 360)))]);
/** 입체의 테두리 점들(크기를 재는) */
const rim = (s: Solid): V[] =>
  s.r === undefined ? corners(...s.lo, ...s.hi) : Array.from({ length: 1440 }, (_, i): V => [mid(s)[0] + s.r! * Math.cos((2 * Math.PI * (i >> 1)) / 720), mid(s)[1] + s.r! * Math.sin((2 * Math.PI * (i >> 1)) / 720), i & 1 ? s.hi[2] : s.lo[2]]);

/** 입체들을 부품으로 적는다 */
function written(w: Moved, ctx: number, solids: Solid[], unit: 'mm' | 'inch'): Scene {
  for (const x of solids) {
    const id =
      x.r !== undefined
        ? (() => {
            const own = w.o;
            const at = w.m.map((q) => q[0] * mid(x)[0] + q[1] * mid(x)[1]);
            w.o = own.map((v, i) => v + at[i]!) as P3;
            const got = revolve(w, pts([0, x.lo[2]], [x.r, x.lo[2]], [x.r, x.hi[2]], [0, x.hi[2]]));
            w.o = own;
            return got;
          })()
        : x.bores.length
          ? drilled(w, x.hi, x.bores.map(({ x: u, y: v, steps }) => [u, v, pts(...[...steps].reverse().flatMap(([z0, z1, r]): P2[] => [[r, z1], [r, z0]]))]))
          : w.solid(hexa(w, corners(...x.lo, ...x.hi)), '');
    w.product(x.name, [id], ctx);
  }
  return { w, solids, m: w.m as unknown as V[], o: w.o as V, unit };
}
/** 손으로 적은 입체들의 조립. m · o는 놓는 자세와 자리 */
export function sceneOf(solids: Solid[], { unit = 'mm' as 'mm' | 'inch', m = [[1, 0, 0], [0, 1, 0], [0, 0, 1]] as V[], o = [0, 0, 0] as V } = {}): Scene {
  const w = new Moved();
  const ctx = w.context(unit);
  [w.m, w.o] = [m as unknown as P3[], o as P3];
  return written(w, ctx, solids, unit);
}

/** seed마다: 구멍 뚫린 판, 그 위의 덮개, 구멍에 끼운 핀 · 위에 세운 핀 */
export function randomScene(seed: number, spin: boolean, unit: 'mm' | 'inch' = 'mm'): Scene {
  const R = rng(seed * 104729 + 11);
  const k = unit === 'inch' ? 1 / 25 : 1;
  const num = (a: number, b: number): number => Number(((a + (b - a) * R()) * k).toPrecision(4));
  const w = new Moved();
  const ctx = w.context(unit);
  const turn = [[[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[1, 0, 0], [0, 0, -1], [0, 1, 0]]] as V[][];
  const [c, s] = [Math.cos(0.4 + R()), Math.sin(0.4 + R())];
  const l = Math.hypot(c, s);
  w.m = (spin ? [[c / l, -s / l, 0], [s / l, c / l, 0], [0, 0, 1]] : turn[Math.floor(R() * 4)]) as P3[];
  w.o = [0, 1, 2].map(() => num(-300, 300)) as P3;
  const [a, b, h] = [num(60, 130), num(40, 90), num(9, 30)];
  const solids: Solid[] = [];
  const slots: P2[] = [[0.2, 0.3], [0.7, 0.25], [0.45, 0.7]];
  const bores = slots.slice(0, Math.floor(R() * 4)).map(([x, y]): Solid['bores'][number] => {
    const r = num(3, 7);
    const deep = Number((h * (0.3 + 0.3 * R())).toPrecision(4));
    return { x: Number((x * a).toPrecision(4)), y: Number((y * b).toPrecision(4)), steps: R() < 0.5 ? [[0, h, r]] : [[0, h - deep, r], [h - deep, h, Number((r * 1.5).toPrecision(4))]] };
  });
  solids.push({ name: '판', lo: [0, 0, 0], hi: [a, b, h], bores });
  if (R() < 0.6) solids.push({ name: '덮개', lo: [a / 4, b / 8, h].map((v) => Number(v.toPrecision(4))) as V, hi: [a, b * 0.9, h + num(4, 20)].map((v) => Number(v.toPrecision(5))) as V, bores: [] });
  const rod = (name: string, x: number, y: number, z0: number, z1: number, r: number): void => void solids.push({ name, lo: [x - r, y - r, z0], hi: [x + r, y + r, z1], r, bores: [] });
  if (bores[0] && R() < 0.7) rod('핀', bores[0].x, bores[0].y, -num(3, 9), Number((h * 0.95).toPrecision(4)), Number((bores[0].steps[0]![2] * 0.8).toPrecision(4)));
  if (R() < 0.5) rod('다리', Number((a / 8).toPrecision(4)), Number((b * 0.8).toPrecision(4)), -num(8, 25), 0, num(3, 6));
  return written(w, ctx, solids, unit);
}
/** 모형 좌표의 평면 → 세계의 단면 */
export const cutOf = ({ m, o }: Scene, name: string, { n, d }: Plane): CutAsk => {
  const normal = m.map((q) => dot(q, n)) as V;
  return { name, normal, offset: dot(normal, o) + d };
};
/** 판의 안쪽 한 점을 지나는 평면: 축에 직각(양쪽) · 세운 비스듬한 것 · 기울어진 것 · 구멍의 축을 지나는 것 */
export function randomPlane(R: () => number, { solids: [s] }: Scene): Plane & { kind: string } {
  const pick = Math.floor(R() * 5);
  const p = [0, 1, 2].map((k) => s!.lo[k]! + (s!.hi[k]! - s!.lo[k]!) * (0.13 + 0.74 * R())) as V;
  const bore = s!.bores[0];
  let n: V;
  let kind = ['가로', '세로', '높이', '세운', '기운'][pick]!;
  const a = 0.35 + R() * 0.8;
  if (pick < 3) n = [0, 1, 2].map((k) => (k === pick ? 1 : 0)) as V;
  else if (pick === 3) n = [Math.cos(a), Math.sin(a), 0];
  else n = [Math.sin(0.5) * Math.cos(a), Math.sin(0.5) * Math.sin(a), Math.cos(0.5)];
  if (bore && pick !== 2 && R() < 0.4) {
    [p[0], p[1]] = [bore.x, bore.y];
    kind += ' 구멍 가운데';
  }
  if (R() < 0.5) {
    n = n.map((v) => -v + 0) as V;
    kind += ' 뒤';
  }
  return { n, d: dot(n, p), kind };
}

/** 575차: 평면에서 한 번이나 두 번 꺾어 나란한 평면으로 옮긴다. 꺾는 자리는 아무 데나, 구멍의 벽 · 구멍의 가운데 · 덮개의 끝에 꼭, 또는 부품 밖 */
export function randomBend(R: () => number, sc: Scene, name: string): CutAsk & { plane: Plane; kind: string } {
  const plane = randomPlane(R, sc);
  const ask = cutOf(sc, name, plane);
  const { X, Y } = frameOf(ask.normal as V);
  const k = R() < 0.6 ? 0 : 1;
  const way = k ? Y : X;
  const [s] = sc.solids as [Solid];
  const spot = (p: V): V => sc.m.map((q, i) => dot(q, p) + sc.o[i]!) as V;
  const some = (): V => [0, 1, 2].map((i) => s.lo[i]! + (s.hi[i]! - s.lo[i]!) * (0.08 + 0.84 * R())) as V;
  let kind = `${plane.kind} ${k ? '세로로' : '가로로'}`;
  const turns = Array.from({ length: R() < 0.5 ? 1 : 2 }, () => {
    const p = some();
    const [b, how] = [s.bores[Math.floor(R() * s.bores.length)], R()];
    if (b && how < 0.15) {
      // 구멍의 벽: 가운데에서 way 쪽으로 반지름만큼
      const w = [0, 1, 2].map((i) => sc.m.reduce((n, q, j) => n + q[i]! * way[j]!, 0)) as V;
      if (Math.hypot(w[0], w[1]) > 0.999) {
        [p[0], p[1]] = [b.x + w[0] * b.steps[0]![2], b.y + w[1] * b.steps[0]![2]];
        kind += ' 벽에서';
      }
    } else if (b && how < 0.25) {
      [p[0], p[1]] = [b.x, b.y];
      kind += ' 구멍 가운데에서';
    } else if (how < 0.4 && sc.solids[1]) {
      [p[0], p[1], p[2]] = sc.solids[1].lo;
      kind += ` ${sc.solids[1].name}의 끝에서`;
    } else if (how < 0.47) {
      for (const i of [0, 1, 2]) p[i] = 4000;
      kind += ' 밖에서';
    }
    const o = some();
    const near = R() < 0.5 && b ? ([b.x, b.y, o[2]] as V) : o;
    return { at: dot(way, spot(p)), offset: dot(ask.normal, spot(near)) };
  }).sort((a, b) => a.at - b.at);
  if (turns.length > 1 && turns[1]!.at - turns[0]!.at < 0.5) turns.pop();
  return { ...ask, bend: { k, turns }, plane, kind };
}

/** 읽은 도면을 견줄 꼴로. unit은 종이 1 mm가 좌표로 얼마인지, scale은 실물 → 좌표 */
export interface Drawing {
  unit: number;
  scale: number;
  art: { section: boolean; at: P2[] }[];
  /** 빗금: 고리들(DXF)이나 선들(PDF) */
  hatches: { angle: number; step: number; rings: P2[][] }[];
  strokes: [P2, P2][];
  bold: [P2, P2][];
  /** 자르는 선 · 중심선 */
  axes: [P2, P2][];
  tips: P2[][];
  texts: { text: string; box: number[]; mid: P2 }[];
  /** 글이 걸치면 안 되는 선 */
  lines: P2[][];
}
export function fromDxf(d: Dxf): Drawing {
  const names = d.words.filter((x) => x.layer === 'CUTTING_PLANE');
  const own = (layer: string): Dxf['entities'] => d.entities.filter((e) => e.layer === layer);
  const text = (t: string, [x, y]: P2, h: number, centered: boolean): Drawing['texts'][number] => {
    // txt.shx의 글자는 높이만큼의 칸에 든다
    const w = t.replace(/%%./g, '0').length * h;
    return { text: t, box: centered ? [x - w / 2, y - h / 2, x + w / 2, y + h / 2] : [x, y, x + w, y + h], mid: centered ? [x, y] : [x + w / 2, y + h / 2] };
  };
  const cutting = own('CUTTING_PLANE');
  const art = [...['VISIBLE', 'TANGENT', 'HIDDEN'].flatMap(own).map((e) => ({ section: false, at: e.at })), ...own('SECTION').map((e) => ({ section: true, at: e.at }))];
  const bold = cutting.filter((e) => e.own?.weight === 70).map((e) => e.ends!);
  const dims = d.dims.flatMap((x) => d.blocks.get(x.block)!.filter((e) => e.type === 'LINE').map((e): P2[] => [[e.c.get(10)![0]!, e.c.get(20)![0]!], [e.c.get(11)![0]!, e.c.get(21)![0]!]]));
  return {
    unit: Math.min(...names.map((x) => x.h)) / (names.some((x) => /AT/.test(x.text)) ? 2.5 : 3.5),
    scale: 1,
    art,
    hatches: d.hatches,
    strokes: [],
    bold,
    axes: [...cutting.filter((e) => !e.own), ...own('CENTER').filter((e) => e.type === 'LINE')].map((e) => e.ends!),
    tips: d.solids.map((x) => x.at),
    texts: d.words.map((x) => text(x.text, x.at, x.h, x.mid)),
    lines: [...art.map((x) => x.at), ...bold, ...dims],
  };
}
/** Helvetica의 너비(크기 1000 — 글꼴의 AFM 표): 제목 · 이름의 가운데를 되짚을 때 쓴다. 대문자 높이는 718 */
const WIDE: Record<string, number> = { ' ': 278, '-': 333, '.': 278, ',': 278, A: 667, B: 667, C: 722, D: 722, E: 667, F: 611, G: 778, H: 722, I: 278, J: 500, K: 667, L: 556, M: 833, N: 722, O: 778, P: 667, R: 722, S: 667, T: 611, U: 722, V: 667, W: 944, Y: 667 };
const wideOf = (t: string): number => [...t].reduce((n, c) => n + (WIDE[c] ?? 556), 0) / 718;
export function fromPdf(d: Pdf, scale: number): Drawing {
  const marks = d.pages[0]!.marks;
  const from = marks.findIndex((m) => isText(m) && m.text === '50 mm') + 1;
  const paths = marks.slice(from).flatMap((m) => (isText(m) ? [] : [m]));
  const texts = marks.slice(from).flatMap((m) => (isText(m) ? [m] : []));
  const line = (at: P2[][]): [P2, P2] => [at[0]![0]!, at[0]![1]!];
  const thick = paths.filter((m) => !m.fill && m.width > 0.6);
  const strokes = paths.filter((m) => !m.fill && Math.abs(m.width - 0.18) < 1e-6).map((m) => line(m.at));
  const art = [...paths.filter((m) => !m.fill && ((m.width > 0.4 && m.width < 0.6) || m.gray || m.dash.length === 2)).map((m) => ({ section: false, at: m.at[0]! })), ...thick.filter((m) => m.at[0]!.length > 2).map((m) => ({ section: true, at: m.at[0]! }))];
  const bold = thick.filter((m) => m.at[0]!.length === 2).map((m) => line(m.at));
  return {
    unit: 1,
    scale,
    art,
    hatches: [],
    strokes,
    bold,
    axes: paths.filter((m) => !m.fill && m.dash.length > 2 && m.at[0]!.length === 2).map((m) => line(m.at)),
    tips: paths.filter((m) => m.fill).flatMap((m) => m.at),
    texts: texts.map((m) => {
      const b = /^[A-Z][-A-Z0-9., ]*$/.test(m.text) ? [m.at[0], m.at[1], m.at[0] + wideOf(m.text) * m.h * m.wide, m.at[1] + m.h] : textBox(m);
      return { text: m.text, box: b, mid: [(b[0]! + b[2]!) / 2, (b[1]! + b[3]!) / 2] };
    }),
    lines: [...art.map((x) => x.at), ...bold, ...paths.filter((m) => !m.fill && Math.abs(m.width - 0.25) < 1e-6 && !m.dash.length && !m.gray).flatMap((m) => m.at)],
  };
}

export interface CutTally {
  files: number;
  sections: number;
  parts: number;
  spots: number;
  skipped: number;
  marks: number;
  loose: number;
  hosted: number;
  blanks: number;
  /** 꺾은 단면도(575차)와, 꺾은 자리에서 본 점: 양쪽이 같아 선이 없어야 하는 것 · 달라 윤곽을 닫아야 하는 것 */
  bent: number;
  smooth: number;
  shut: number;
  /** 넓이의 가장 큰 어긋남(몫)과, 윤곽 점의 가장 큰 어긋남(종이 mm) */
  area: number;
  worst: number;
  kinds: Map<string, number>;
}
export const tallyCuts = (): CutTally => ({ files: 0, sections: 0, parts: 0, spots: 0, skipped: 0, marks: 0, loose: 0, hosted: 0, blanks: 0, bent: 0, smooth: 0, shut: 0, area: 0, worst: 0, kinds: new Map() });
interface Frame {
  X: V;
  Y: V;
  n: V;
}
const FRAMES: Frame[] = [{ X: [1, 0, 0], Y: [0, 0, 1], n: [0, -1, 0] }, { X: [1, 0, 0], Y: [0, 1, 0], n: [0, 0, 1] }, { X: [0, 1, 0], Y: [0, 0, 1], n: [1, 0, 0] }];
/** n에서 본 틀: 세계의 Z가 위(위에서 · 아래에서 보면 X가 오른쪽) */
function frameOf(n: V): Frame {
  const x = cross([0, 0, 1], n);
  const l = Math.hypot(...x);
  const X = (l < 1e-9 ? [1, 0, 0] : x.map((v) => v / l)) as V;
  return { X, Y: cross(n, X), n };
}
const extent = (list: readonly P2[]): number[] => list.reduce<number[]>((b, [x, y]) => [Math.min(b[0]!, x), Math.min(b[1]!, y), Math.max(b[2]!, x), Math.max(b[3]!, y)], [Infinity, Infinity, -Infinity, -Infinity]);
const near = (p: P2, line: readonly P2[]): number => {
  let m = Infinity;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1]!, line[i]!];
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    m = Math.min(m, Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy));
  }
  return m;
};
const within = (p: P2, rings: readonly P2[][]): boolean => rings.reduce((on, r) => r.reduce((o, a, k) => { const b = r[(k + 1) % r.length]!; return a[1] > p[1] !== b[1] > p[1] && p[0] < a[0] + ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) ? !o : o; }, on), false);
/** 토막이 상자의 안쪽을 지나는지 */
function enters([ax, ay]: P2, [bx, by]: P2, [x0, y0, x1, y1]: readonly number[]): boolean {
  let [lo, hi] = [0, 1];
  for (const [p, q, a, b] of [[ax, bx, x0!, x1!], [ay, by, y0!, y1!]] as const) {
    if (p === q) {
      if (p <= a || p >= b) return false;
      continue;
    }
    lo = Math.max(lo, Math.min((a - p) / (q - p), (b - p) / (q - p)));
    hi = Math.min(hi, Math.max((a - p) / (q - p), (b - p) / (q - p)));
  }
  return hi - lo > 1e-9;
}

/**
 * 도면 하나를 손셈과 견준다. 어긋난 것을 글로 돌려준다. shown은 보이는 입체의 번호, view는 how가 view일 때 보는 방향.
 * 빗금의 넓이는 DXF에서는 고리로(꼬리표 둘레를 비운 네모는 도로 더해), PDF에서는 선의 길이 × 간격으로 본다
 */
export function compareCuts(sc: Scene, asks: readonly (CutAsk & { plane: Plane; kind: string })[], how: 'third' | 'first' | 'view', view: V, d: Drawing, said: { on: string[]; off: string[]; loose: string[] }, sum: CutTally, shown: readonly number[] = sc.solids.map((_, i) => i)): string[] {
  const bad: string[] = [];
  const say = (ok: boolean, why: () => string): void => void (!ok && bad.push(why()));
  const world = (p: V): V => sc.m.map((q, k) => dot(q, p) + sc.o[k]!) as V;
  const model = (p: V): V => [0, 1, 2].map((k) => [0, 1, 2].reduce((s, j) => s + sc.m[j]![k]! * (p[j]! - sc.o[j]!), 0)) as V;
  const flat = ({ X, Y }: Frame, p: V): P2 => [dot(X, p) * d.scale, dot(Y, p) * d.scale];
  const solids = shown.map((i) => ({ i, s: sc.solids[i]!, rim: rim(sc.solids[i]!) }));
  const u = d.unit;
  sum.files++;
  /** 단면마다 평면과 그 평면이 맡은 구간. 곧은 단면은 하나다. 보이는 부품의 범위 밖에서 꺾는 것과 꺾어도 같은 평면인 것은 뺀다 */
  interface Layer {
    plane: Plane;
    offset: number;
    lo: number;
    hi: number;
  }
  interface Steps {
    k: 0 | 1;
    way: V;
    side: V;
    list: Layer[];
    turns: { at: number; offset: number }[];
  }
  const steps = new Map(
    asks.map((c): [string, Steps] => {
      const f = frameOf(c.normal as V);
      const k = c.bend?.k ?? 0;
      const [way, side] = k ? [f.Y, f.X] : [f.X, f.Y];
      const all = solids.flatMap((x) => x.rim.map((p) => dot(way, world(p))));
      const [lo, hi] = [all.reduce((m, v) => Math.min(m, v), Infinity), all.reduce((m, v) => Math.max(m, v), -Infinity)];
      const inner = (c.bend?.turns ?? []).filter((t) => t.at < hi - 1e-3);
      const before = inner.filter((t) => t.at <= lo + 1e-3);
      const first = before[before.length - 1]?.offset ?? c.offset;
      const turns = inner.slice(before.length).filter((t, i, l) => t.offset !== (l[i - 1]?.offset ?? first));
      const list = [first, ...turns.map((t) => t.offset)].map((offset, i): Layer => ({ offset, plane: { n: c.plane.n, d: c.plane.d + offset - c.offset }, lo: turns[i - 1]?.at ?? -Infinity, hi: turns[i]?.at ?? Infinity }));
      return [c.name, { k, way, side, list, turns }];
    }),
  );
  const turn = (v: V): V => [0, 1, 2].map((k) => sc.m.reduce((n, q, j) => n + q[k]! * v[j]!, 0)) as V;
  /** 단면 틀의 k축 자리 v에서 그 직각으로 간 직선이 재료에 드는 구간들(단면 좌표) */
  const column = (c: CutAsk, { offset }: Layer, s: Solid, v: number): P2[] => {
    const { way, side } = steps.get(c.name)!;
    return chord(s, model([0, 1, 2].map((j) => way[j]! * v + (c.normal[j] as number) * offset) as V), turn(side));
  };
  const known = new Map<string, number>();
  /** 부품 하나가 단면 하나에서 잘린 넓이. 꺾은 단면은 구간마다 줄 4,000개로 잰다 */
  const areaIn = (c: (typeof asks)[number], i: number): number => {
    const key = `${c.name} ${i}`;
    const had = known.get(key);
    if (had !== undefined) return had;
    const s = sc.solids[i]!;
    const { list, way } = steps.get(c.name)!;
    let area = 0;
    if (list.length === 1) area = areaOf(list[0]!.plane, s);
    else {
      const all = rim(s).map((p) => dot(way, world(p)));
      const [a, b] = [all.reduce((m, v) => Math.min(m, v), Infinity), all.reduce((m, v) => Math.max(m, v), -Infinity)];
      for (const l of list) {
        const [lo, hi] = [Math.max(l.lo, a), Math.min(l.hi, b)];
        if (!(hi - lo > 1e-6)) continue;
        const [N, w] = [4000, (hi - lo) / 4000];
        for (let j = 0; j < N; j++) for (const [p, q] of column(c, l, s, lo + (j + 0.5) * w)) area += (q - p) * w;
      }
    }
    known.set(key, area);
    return area;
  };
  /** 그 구간에 든 점들과, 구간의 두 끝에서 자른 끝점들 */
  const edgeOf = (c: (typeof asks)[number], frame: Frame): P2[] => {
    const { k, list, way } = steps.get(c.name)!;
    if (list.length === 1) return solids.flatMap(({ s }) => cutPoints(list[0]!.plane, s)).map((p) => flat(frame, world(p)));
    return list.flatMap((l) =>
      solids.flatMap(({ s }) => [
        ...cutPoints(l.plane, s).map(world).filter((p) => dot(way, p) > l.lo && dot(way, p) < l.hi).map((p) => flat(frame, p)),
        ...[l.lo + 1e-6, l.hi - 1e-6].filter(Number.isFinite).flatMap((v) => column(c, l, s, v).flat().map((q): P2 => (k ? [q * d.scale, v * d.scale] : [v * d.scale, q * d.scale]))),
      ]),
    );
  };
  /** 평면 뒤에 남은 것의 테두리: 모서리를 구간과 평면으로 잘라 */
  const restOf = (c: (typeof asks)[number], frame: Frame): P2[] => {
    const { list, way } = steps.get(c.name)!;
    if (list.length === 1) return solids.flatMap((x) => x.rim.filter((p) => dot(list[0]!.plane.n, p) <= list[0]!.plane.d)).map((p) => flat(frame, world(p)));
    const lines = solids.flatMap(({ s }): [V, V][] => {
      const p = rim(s);
      if (s.r === undefined) return p.flatMap((a, i) => [1, 2, 4].filter((b) => !(i & b)).map((b): [V, V] => [a, p[i | b]!]));
      return p.map((a, i) => [a, p[(i + 2) % p.length]!]);
    });
    return list.flatMap((l) =>
      lines.flatMap(([a, b]) => {
        let [t0, t1] = [0, 1];
        const cut = (u: number, v: number): void => {
          // u → v로 가는 값이 0 이하인 데만
          if (u > 0 && v > 0) t1 = -1;
          else if (u > 0) t0 = Math.max(t0, u / (u - v));
          else if (v > 0) t1 = Math.min(t1, u / (u - v));
        };
        cut(dot(l.plane.n, a) - l.plane.d, dot(l.plane.n, b) - l.plane.d);
        const [p, q] = [dot(way, world(a)), dot(way, world(b))];
        // 꺾는 자리에 꼭 놓인 끝면은 그 구간에서 폭이 없다
        if (Number.isFinite(l.lo)) cut(l.lo + 1e-6 - p, l.lo + 1e-6 - q);
        if (Number.isFinite(l.hi)) cut(p - l.hi + 1e-6, q - l.hi + 1e-6);
        return t1 < t0 ? [] : [t0, t1].map((t) => flat(frame, world([0, 1, 2].map((j) => a[j]! + (b[j]! - a[j]!) * t) as V)));
      }),
    );
  };
  // ── 무엇이 들고 빠졌는지 ──
  const hit = asks.filter((c) => solids.some(({ i }) => areaIn(c, i) > (c.bend ? 1e-4 : 1e-9)));
  say(said.on.join() === hit.map((c) => c.name).join() && said.off.join() === asks.filter((c) => !hit.includes(c)).map((c) => c.name).join(), () => `넣은 단면 ${said.on} 뺀 단면 ${said.off} ≠ ${hit.map((c) => c.name)}`);
  // ── 단면도의 자리: 제목의 가로 가운데와, 그 아래 첫 윤곽 ──
  interface Seat {
    frame: Frame;
    move: P2;
    box: number[];
  }
  const sections = new Map<string, Seat>();
  const patterns = new Map<number, string>();
  for (const c of hit) {
    const frame = frameOf(c.normal as V);
    const title = d.texts.filter((t) => t.text === `SECTION ${c.name}-${c.name}`);
    if (title.length !== 1) {
      bad.push(`제목 ${c.name} ${title.length}개`);
      continue;
    }
    const [edge, rest] = [edgeOf(c, frame), restOf(c, frame)];
    const { k, list, turns } = steps.get(c.name)!;
    if (turns.length) sum.bent++;
    const [out, all] = [extent(edge), extent([...edge, ...rest])];
    const [tx, ty] = title[0]!.mid;
    const dx = tx - (all[0]! + all[2]!) / 2;
    const slack = 0.02 * u;
    const tops = d.art.flatMap((x) => {
      if (!x.section) return [];
      const b = extent(x.at);
      return b[0]! > out[0]! + dx - slack && b[2]! < out[2]! + dx + slack && b[3]! < ty ? [b[3]!] : [];
    });
    if (!tops.length) {
      bad.push(`윤곽 ${c.name}이 제목 아래에 없음(가로 ${out[0]! + dx} ~ ${out[2]! + dx})`);
      continue;
    }
    const move: P2 = [dx, Math.max(...tops) - out[3]!];
    const box = all.map((v, k) => v + move[k % 2]!);
    sections.set(c.name, { frame, move, box });
    say(ty - box[3]! < 80 * u, () => `제목 ${c.name}이 멀다 ${(ty - box[3]!) / u}`);
    sum.sections++;
    sum.kinds.set(c.kind, (sum.kinds.get(c.kind) ?? 0) + 1);
    // 윤곽의 점마다 그은 선 위에
    const mine = d.art.filter((x) => x.section && x.at.every(([x, y]) => x > box[0]! - slack && x < box[2]! + slack && y > box[1]! - slack && y < box[3]! + slack)).map((x) => x.at);
    // 읽개가 한 바퀴를 나눈 현의 처짐까지 봐준다
    const loose = Math.max(0.01 * u, ...sc.solids.map((s) => ((s.r ?? Math.max(0, ...s.bores.flatMap((b) => b.steps.map((t) => t[2])))) * d.scale * 3) / 2000));
    const off = edge.filter((_, i) => i % 23 === 0).reduce((m, p) => Math.max(m, Math.min(...mine.map((l) => near([p[0] + move[0], p[1] + move[1]], l)))), 0);
    sum.worst = Math.max(sum.worst, off / u);
    say(off < loose, () => `윤곽 ${c.name} ${c.kind} 어긋남 ${off / u} mm`);
    // ── 빗금 ──
    const back = ([x, y]: P2): V => {
      const [a, b] = [(x - move[0]) / d.scale, (y - move[1]) / d.scale];
      const { offset } = list.find((l) => (k ? b : a) < l.hi)!;
      return model([0, 1, 2].map((j) => frame.X[j]! * a + frame.Y[j]! * b + frame.n[j]! * offset) as V);
    };
    const partAt = (p: P2): number => {
      const q = back(p);
      return solids.find(({ s }) => inside(s, q))?.i ?? -1;
    };
    /** 곁(종이 0.05 mm)까지 같은 부품일 때만 그 부품, 경계 곁이면 NaN */
    const sure = ([x, y]: P2): number => {
      const e = 0.05 * u;
      const i = partAt([x, y]);
      return [[e, 0], [-e, 0], [0, e], [0, -e]].every(([a, b]) => partAt([x + a!, y + b!]) === i) ? i : NaN;
    };
    // ── 꺾은 자리: 양쪽이 같은 부품(이나 빈 데)이면 거기 세운 윤곽이 없고, 다르면 있다 ──
    for (const t of turns) {
      const at = t.at * d.scale + move[k]!;
      const put = (a: number, b: number): P2 => (k ? [b, a] : [a, b]);
      const q = (1 - k) as 0 | 1;
      for (let i = 0; i < 48; i++) {
        const v = box[q]! + ((box[q + 2]! - box[q]!) * (i + 0.43)) / 48;
        const [l, r] = [-1, 1].map((w) => {
          // 바로 곁(구멍이 꼭 닿기만 한 자리)까지 같을 때만
          const got = [[1e-4, 0], [0.03, 0], [0.06, 0.04], [0.06, -0.04]].map(([a, b]) => partAt(put(at + w * a! * u, v + b! * u)));
          return got.every((x) => x === got[0]) ? got[0]! : NaN;
        }) as [number, number];
        if (Number.isNaN(l) || Number.isNaN(r)) {
          sum.skipped++;
          continue;
        }
        const on = (x: Drawing['art'][number]): boolean => x.at.some((p, j) => j > 0 && Math.abs(p[k]! - at) < 0.02 * u && Math.abs(x.at[j - 1]![k]! - at) < 0.02 * u && Math.min(p[q]!, x.at[j - 1]![q]!) < v && Math.max(p[q]!, x.at[j - 1]![q]!) > v);
        const own = d.art.filter((x) => x.section || l >= 0).some(on);
        if (l === r) sum.smooth++;
        else sum.shut++;
        say(own === (l !== r), () => `꺾은 자리 ${c.name} ${c.kind}: 부품 ${l} · ${r} 사이의 선 ${own}`);
      }
    }
    const words = d.texts.filter((t) => t.mid[0] > box[0]! && t.mid[0] < box[2]! && t.mid[1] > box[1]! && t.mid[1] < box[3]!);
    const seen = new Map<number, { area: number; angle: number; step: number }>();
    const learn = (i: number, angle: number, step: number): void => {
      const key = `${Math.round((((angle % 180) + 180) % 180) * 100)} ${(step / u).toFixed(2)}`;
      const had = patterns.get(i);
      if (had === undefined) patterns.set(i, key);
      else say(had === key, () => `부품 ${i}의 빗금이 단면마다 다름: ${had} · ${key}`);
    };
    if (d.hatches.length) {
      const own = d.hatches.filter((x) => x.rings[0]!.every(([a, b]) => a > box[0]! - slack && a < box[2]! + slack && b > box[1]! - slack && b < box[3]! + slack));
      const size = (r: P2[]): number => Math.abs(r.reduce((n, p, k) => n + p[0] * r[(k + 1) % r.length]![1] - p[1] * r[(k + 1) % r.length]![0], 0)) / 2;
      const blank = (r: P2[]): boolean => r.length === 4 && words.some((t) => { const b = extent(r); return b[0]! <= t.box[0]! + 1e-9 * u && b[1]! <= t.box[1]! + 1e-9 * u && b[2]! >= t.box[2]! - 1e-9 * u && b[3]! >= t.box[3]! - 1e-9 * u && (b[2]! - b[0]!) * (b[3]! - b[1]!) < 2.5 * (t.box[2]! - t.box[0]!) * (t.box[3]! - t.box[1]!); });
      const solid = own.map((h) => ({ ...h, rings: h.rings.filter((r) => !blank(r)), blanks: h.rings.filter(blank) }));
      const N = 24;
      const owner = new Map<number, number>();
      for (let i = 0; i < N * N; i++) {
        const p: P2 = [out[0]! + move[0] + ((out[2]! - out[0]!) * ((i % N) + 0.37)) / N, out[1]! + move[1] + ((out[3]! - out[1]!) * (Math.floor(i / N) + 0.41)) / N];
        const want = sure(p);
        if (Number.isNaN(want)) {
          sum.skipped++;
          continue;
        }
        sum.spots++;
        const got = solid.flatMap((h, k) => (within(p, h.rings) ? [k] : []));
        if (want < 0 ? got.length : got.length !== 1) {
          bad.push(`빗금 ${c.name} 점 ${p}: 부품 ${want} ≠ 빗금 ${got}`);
          continue;
        }
        if (want >= 0) {
          say((owner.get(got[0]!) ?? want) === want, () => `빗금 하나가 두 부품에 ${c.name}`);
          owner.set(got[0]!, want);
        }
      }
      for (const [k, i] of owner) {
        const h = solid[k]!;
        sum.blanks += h.blanks.length;
        const plain = h.rings.reduce((n, r, j) => n + (h.rings.filter((q, m) => m !== j && within(r[0]!, [q])).length % 2 ? -1 : 1) * size(r), 0);
        seen.set(i, { area: (seen.get(i)?.area ?? 0) + plain, angle: h.angle, step: h.step });
      }
      say(own.length === solids.filter(({ i }) => areaIn(c, i) > (c.bend ? 1e-4 : 1e-9)).length, () => `빗금 수 ${c.name} ${own.length}`);
    } else {
      const by = new Map<number, { sum: number; long: number; angle: number; at: P2[] }>();
      for (const [a, b] of d.strokes) {
        const p: P2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        if (p[0] < box[0]! - slack || p[0] > box[2]! + slack || p[1] < box[1]! - slack || p[1] > box[3]! + slack) continue;
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const i = l < 0.3 ? NaN : sure(p);
        if (Number.isNaN(i)) {
          sum.skipped++;
          continue;
        }
        sum.spots++;
        if (i < 0) {
          bad.push(`빗금 ${c.name}이 재료 밖 ${p}`);
          continue;
        }
        const angle = (((Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI) + 180) % 180;
        const got = by.get(i) ?? { sum: 0, long: 0, angle, at: [] };
        by.set(i, got);
        if (l > 3) say(Math.abs((((angle - got.angle) % 180) + 270) % 180 - 90) < 0.5, () => `부품 ${i}의 빗금 각 ${got.angle} ${angle}`);
        if (l > got.long) got.angle = angle;
        got.sum += l;
        got.long = Math.max(got.long, l);
        got.at.push(a);
      }
      for (const [i, g] of by) {
        // 옆 선까지의 거리: 빗금에 직각으로 잰 자리들의 가장 작은 차이
        const way = (Math.round(g.angle / 15) * 15 * Math.PI) / 180;
        const rows = [...new Set(g.at.map(([x, y]) => Math.round((y * Math.cos(way) - x * Math.sin(way)) * 100) / 100))].sort((a, b) => a - b);
        const step = Math.min(...rows.slice(1).map((v, k) => v - rows[k]!).filter((v) => v > 0.3));
        if (!Number.isFinite(step)) continue;
        // 빈 데(글 둘레)는 선이 짧아진 만큼 넓이가 준다
        const empty = words.reduce((n, t) => n + (t.box[2]! - t.box[0]! + 2) * (t.box[3]! - t.box[1]! + 2), 0);
        const area = areaIn(c, i) * d.scale ** 2;
        say(Math.abs(g.sum * step - area) < 2.5 * step * g.long + empty + area * 0.02, () => `빗금 ${c.name} 부품 ${i}: 길이 × 간격 ${g.sum * step} ≠ ${area}`);
        learn(i, Math.round(g.angle / 15) * 15, Number(step.toFixed(1)));
      }
    }
    for (const { i, s } of solids) {
      const area = areaIn(c, i) * d.scale ** 2;
      if (!(area > (c.bend ? 1e-4 : 1e-9)) || !d.hatches.length) continue;
      const got = seen.get(i);
      if (!got) {
        // 표본 점이 하나도 들지 않은 작은 부품
        sum.skipped++;
        continue;
      }
      sum.parts++;
      sum.area = Math.max(sum.area, Math.abs(got.area / area - 1));
      say(Math.abs(got.area - area) < area * 2e-3 + u * u * 1e-3, () => `넓이 ${c.name} ${c.kind} ${s.name}: ${got.area} ≠ ${area}`);
      learn(i, got.angle, got.step);
    }
    // 맞닿은 부품은 빗금이 달라야 한다
    const cutParts = [...patterns].filter(([i]) => areaIn(c, i) > (c.bend ? 1e-4 : 1e-9));
    say(new Set(cutParts.map(([, k]) => k)).size === cutParts.length, () => `빗금이 같은 이웃 ${c.name}: ${JSON.stringify(cutParts)}`);
  }
  // ── 세 그림의 자리: 단면도 밖에 남은 선들의 상자 ──
  const inBox = (at: readonly P2[], b: readonly number[], e: number): boolean => at.every(([x, y]) => x > b[0]! - e && x < b[2]! + e && y > b[1]! - e && y < b[3]! + e);
  const others = d.art.filter((x) => !x.section && ![...sections.values()].some((s) => inBox(x.at, s.box, 0.02 * u)));
  const whole = extent(others.flatMap((x) => x.at));
  const frames = how === 'view' ? [frameOf(view)] : FRAMES;
  const corners3 = frames.map((f) => extent(solids.flatMap((x) => x.rim).map((p) => flat(f, world(p)))));
  const third = how === 'third';
  const base = frames.map((frame, i): Seat => {
    const b = corners3[i]!;
    // 제3각법: 앞은 왼쪽 아래, 위는 왼쪽 위, 오른쪽은 오른쪽 아래. 제1각법은 모두 맞은편
    const x = how === 'view' || (i === 2) !== third ? whole[0]! - b[0]! : whole[2]! - b[2]!;
    const y = how === 'view' || (i === 1) !== third ? whole[1]! - b[1]! : whole[3]! - b[3]!;
    return { frame, move: [x, y], box: b.map((v, k) => v + (k % 2 ? y : x)) };
  });
  for (const x of others) say(base.some((b) => inBox(x.at, b.box, 0.05 * u)), () => `그림 밖의 선 ${JSON.stringify([x.at[0], x.at.at(-1)])}`);
  const seats = [...base, ...sections.values()];
  seats.forEach((a, i) => seats.slice(0, i).forEach((b) => say(a.box[0]! > b.box[2]! + 3 * u || b.box[0]! > a.box[2]! + 3 * u || a.box[1]! > b.box[3]! + 3 * u || b.box[1]! > a.box[3]! + 3 * u, () => `그림끼리 겹치거나 붙음 ${i}`)));
  if (how !== 'view') say(Math.abs(base[0]!.move[0] - base[1]!.move[0]) < 0.05 * u && Math.abs(base[0]!.move[1] - base[2]!.move[1]) < 0.05 * u, () => '세 그림이 줄이 맞지 않음');
  // ── 자르는 선 ──
  /** 꺾인 자르는 선: 두 끝에서 꺾는 자리마다 직각으로 꺾여 이어지고, 귀마다 굵은 선 둘이 만난다 */
  const pathOf = (name: string, ends: [P2, P2]): string[] => {
    const c = hit.find((x) => x.name === name)!;
    const { way, list, turns } = steps.get(name)!;
    const { frame, move, box } = base.find((b) => flatOn(c, b.frame.n))!;
    const [w, m] = [way, c.normal].map((v) => [dot(frame.X, v), dot(frame.Y, v)]) as [P2, P2];
    const put = (a: number, o: number): P2 => [0, 1].map((k) => (w[k]! * a + m[k]! * o) * d.scale + move[k]!) as P2;
    const [a, b] = [...ends].sort((p, q) => p[0] * w[0] + p[1] * w[1] - q[0] * w[0] - q[1] * w[1]) as [P2, P2];
    const corners = turns.flatMap((t, i) => [put(t.at, list[i]!.offset), put(t.at, t.offset)]);
    const path = [a, ...corners, b];
    const out: string[] = [];
    const off = (p: P2, o: number): number => Math.abs(m[0] * p[0] + m[1] * p[1] - (o * d.scale + m[0] * move[0] + m[1] * move[1]));
    if (off(a, list[0]!.offset) > 0.02 * u || off(b, list.at(-1)!.offset) > 0.02 * u) out.push(`꺾은 자르는 선 ${name}의 끝이 제 평면에 없음`);
    if (!path.some((p, i) => i > 0 && enters(path[i - 1]!, p, box))) out.push(`꺾은 자르는 선 ${name}이 그림을 지나지 않음`);
    path.slice(1).forEach((q, i) => {
      const p = path[i]!;
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const t: P2 = [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
      const spansOf = (lines: readonly [P2, P2][]): P2[] =>
        lines.flatMap(([x, y]) => {
          const [v, z] = [x, y].map((e) => [(e[0] - p[0]) * t[0] + (e[1] - p[1]) * t[1], (e[1] - p[1]) * t[0] - (e[0] - p[0]) * t[1]]) as [P2, P2];
          return Math.abs(v[1]) < 0.06 * u && Math.abs(z[1]) < 0.06 * u ? [[Math.min(v[0], z[0]), Math.max(v[0], z[0])] as P2] : [];
        });
      const bold = spansOf(d.bold);
      const far = Math.min(3 * u, l / 2);
      const ear = (s: number, e: number): boolean => bold.some(([x, y]) => Math.abs(x - s) < 0.02 * u && Math.abs(y - e) < 0.02 * u);
      if (i && !ear(0, far)) out.push(`귀 ${name} ${i} 앞`);
      if (i < path.length - 2 && !ear(l - far, l)) out.push(`귀 ${name} ${i} 뒤`);
      let [from, gap] = [0, 0];
      for (const [x, y] of [...[...spansOf(d.axes), ...bold].sort((x, y) => x[0] - y[0]), [l, l]] as P2[]) {
        gap = Math.max(gap, Math.min(x, l) - from);
        from = Math.max(from, y);
      }
      if (gap > 4.2 * u) out.push(`꺾은 자르는 선 ${name}이 끊김 ${gap / u} mm`);
    });
    return out;
  };
  const used = new Set<number>();
  /** 꺾은 단면은 꺾는 벽까지 선으로 보이는 그림에만 놓인다 */
  const flatOn = (c: CutAsk, n: V): boolean => Math.abs(dot(n, c.normal)) < 1e-6 && (!steps.get(c.name)!.turns.length || Math.abs(dot(n, steps.get(c.name)!.way)) < 1e-6);
  /** 꺾인 데의 굵은 귀(넷에 하나씩) */
  let elbows = 0;
  for (const c of hit) {
    const letters = d.texts.filter((t) => t.text === c.name);
    const { way, list, turns } = steps.get(c.name)!;
    const host = base.find((b) => flatOn(c, b.frame.n));
    if (!host) {
      const plane = d.texts.filter((t) => /^PLANE NORMAL/.test(t.text));
      if (said.loose.includes(c.name)) {
        sum.loose++;
        const own = sections.get(c.name);
        if (!own) continue;
        const got = plane.map((t) => ({ t, v: t.text.match(/-?\d+(?:\.\d+)?/g)!.map(Number) })).filter(({ t }) => t.mid[1] > own.box[3]! && Math.abs(t.mid[0] - (own.box[0]! + own.box[2]!) / 2) < u).sort((p, q) => p.t.mid[1] - q.t.mid[1])[0];
        say(!letters.length && !!got && [0, 1, 2].every((k) => Math.abs(got.v[k]! - c.normal[k]!) < 1e-4) && list.every((l, k) => Math.abs(got.v[3 + k]! - l.offset) < 6e-3), () => `평면을 적은 글 ${c.name}: ${got?.t.text}`);
        const more = d.texts.filter((t) => /^OFFSET ALONG/.test(t.text) && t.mid[1] > own.box[3]! && Math.abs(t.mid[0] - (own.box[0]! + own.box[2]!) / 2) < u).map((t) => t.text.match(/-?\d+(?:\.\d+)?/g)!.map(Number));
        say(!turns.length || more.some((v) => [0, 1, 2].every((k) => Math.abs(v[k]! - way[k]!) < 1e-4) && turns.every((t, k) => Math.abs(v[3 + k]! - t.at) < 6e-3)), () => `꺾는 자리를 적은 글 ${c.name}`);
      } else {
        // 다른 단면도에 놓였다
        sum.hosted++;
        elbows += turns.length;
        say(letters.length === 2 && [...sections].some(([k, s]) => k !== c.name && flatOn(c, s.frame.n)), () => `자르는 선 ${c.name}이 놓인 데`);
      }
      continue;
    }
    say(letters.length === 2 && !said.loose.includes(c.name), () => `이름 ${c.name} ${letters.length}개`);
    const m = [dot(host.frame.X, c.normal), dot(host.frame.Y, c.normal)] as P2;
    const rail = (offset: number): number => offset * d.scale + m[0] * host.move[0] + m[1] * host.move[1];
    const ends: P2[] = [];
    for (const t of letters) {
      // 굵은 선 둘이 만나는 귀: 이 단면의 자르는 선 위에 있고 이름에 가장 가깝다
      let best: { k: number; l: number; p: P2; far: P2 } | null = null;
      // 꺾은 단면은 끝마다 평면이 다르다: 이름이 그림의 어느 쪽에 있는지로 가른다
      const w = [dot(host.frame.X, way), dot(host.frame.Y, way)] as P2;
      const at = rail(list.at(turns.length && w[0] * (t.mid[0] - (host.box[0]! + host.box[2]!) / 2) + w[1] * (t.mid[1] - (host.box[1]! + host.box[3]!) / 2) > 0 ? -1 : 0)!.offset);
      d.bold.forEach(([p, q], k) => {
        for (const [a, b] of [[p, q], [q, p]] as const) {
          if (Math.abs(m[0] * a[0] + m[1] * a[1] - at) > 0.02 * u || Math.abs(m[0] * b[0] + m[1] * b[1] - at) > 0.02 * u) continue;
          const l = Math.hypot(a[0] - t.mid[0], a[1] - t.mid[1]);
          if (!best || l < best.l) best = { k, l, p: a, far: b };
        }
      });
      const got = best as { k: number; l: number; p: P2; far: P2 } | null;
      if (!got || got.l > 9 * u || used.has(got.k)) {
        bad.push(`자르는 선의 굵은 끝 ${c.name}: ${got ? got.l / u : '없음'}`);
        continue;
      }
      used.add(got.k);
      ends.push(got.far);
      sum.marks++;
      const tip = d.tips.map((x) => x.map((p): [P2, number] => [p, Math.hypot(p[0] - got.p[0], p[1] - got.p[1])]).sort((a, b) => b[1] - a[1])[0]![0]).find((p) => Math.abs(p[0] - got.p[0] + m[0] * 7 * u) < 0.02 * u && Math.abs(p[1] - got.p[1] + m[1] * 7 * u) < 0.02 * u);
      say(!!tip, () => `화살표 ${c.name}이 보는 쪽이 아님`);
      say(![got.p, got.far].some(([x, y]) => x > host.box[0]! - 0.5 * u && x < host.box[2]! + 0.5 * u && y > host.box[1]! - 0.5 * u && y < host.box[3]! + 0.5 * u), () => `굵은 끝 ${c.name}이 그림 안`);
    }
    if (ends.length !== 2) continue;
    if (turns.length) {
      elbows += turns.length;
      bad.push(...pathOf(c.name, ends as [P2, P2]));
      continue;
    }
    // 두 끝 사이가 그림을 지나고, 자르는 선과 중심선으로 이어진다
    const [a, b] = ends as [P2, P2];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    say(enters(a, b, host.box), () => `자르는 선 ${c.name}이 그림을 지나지 않음`);
    const t: P2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    const spans = d.axes.flatMap(([p, q]) => {
      const [v, w] = [p, q].map((x) => [(x[0] - a[0]) * t[0] + (x[1] - a[1]) * t[1], (x[1] - a[1]) * t[0] - (x[0] - a[0]) * t[1]]) as [P2, P2];
      return Math.abs(v[1]) < 0.06 * u && Math.abs(w[1]) < 0.06 * u ? [[Math.min(v[0], w[0]), Math.max(v[0], w[0])]] : [];
    }).sort((x, y) => x[0]! - y[0]!);
    let [from, gap] = [0, 0];
    for (const [p, q] of [...spans, [l, l]]) {
      gap = Math.max(gap, Math.min(p!, l) - from);
      from = Math.max(from, q!);
    }
    say(gap < 4.2 * u, () => `자르는 선 ${c.name}이 끊김 ${gap / u} mm`);
  }
  say(used.size * 2 + elbows * 4 === d.bold.length - hit.filter((c) => !base.some((b) => flatOn(c, b.frame.n)) && d.texts.some((t) => t.text === c.name)).length * 4, () => `굵은 선 ${d.bold.length}`);
  // ── 글 ──
  const loud = d.texts.filter((t) => /^SECTION|^PLANE|^OFFSET|^[A-Z]{1,2}$/.test(t.text) && t.text !== 'TAG' && t.text !== 'X' && t.text !== 'Y');
  for (const t of loud) {
    const [x0, y0, x1, y1] = t.box;
    const e = 0.05 * u;
    const inner = [x0! + e, y0! + e, x1! - e, y1! - e];
    say(!d.lines.some((l) => l.some((p, i) => i > 0 && enters(l[i - 1]!, p, inner))), () => `글 ${t.text}에 선이 지남`);
    say(!d.texts.some((o) => o !== t && o.box[0]! < inner[2]! && o.box[2]! > inner[0]! && o.box[1]! < inner[3]! && o.box[3]! > inner[1]!), () => `글 ${t.text}이 다른 글과 겹침`);
  }
  // 빗금은 글을 지나지 않는다(DXF는 비운 네모로 본다)
  for (const t of d.strokes.length ? d.texts : []) {
    const [x0, y0, x1, y1] = t.box;
    say(!d.strokes.some(([a, b]) => enters(a, b, [x0! + 0.05, y0! + 0.05, x1! - 0.05, y1! - 0.05])), () => `글 ${t.text}에 빗금이 지남`);
  }
  return bad;
}
