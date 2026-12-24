/**
 * 564차: 투영도의 구멍 표와 꼬리표를 앱과 다른 셈으로 견주는 도우미. 구멍 난 판들을 놓은 조립을 만들 때 구멍의 자리 · 치수 · 놓은 자세를 함께 적어 두고, 어느 구멍이 정면으로 보이는지는
 * 판의 식(상자에서 원기둥을 뺀 것)에 시선을 쏘아 가린다. 앱의 구멍 찾기 · 번호 · 가림 셈을 쓰지 않는다.
 * 형상(관통 · 막힘 · 카운터보어 · 접시 자리, 해석 원기둥 · 다른 꼴로 적힌 원기둥) × 자리(세 축 · 기운 자세 · 원점에서 먼 것 · 같은 형상 여러 번 · 거울상 · 꼭 맞닿은 두 장) × 단위를 seed마다 고른다
 */
import { DEFAULT_DISPLAY } from '../src/app/display';
import { findHoles } from '../src/app/holes';
import { holeShape, holeTable } from '../src/app/holetable';
import { FRONT, RIGHT, TOP } from '../src/app/projectdxf';
import { viewFrame } from '../src/app/projectrun';
import { cutBodies } from '../src/app/sectioncut';
import { camera, type Loaded, load, save } from './centercheck';
import type { Dxf } from './dxfread';
import { drilled } from './holeText';
import { cross, dot, rng, unit, type V } from './projectcheck';
import { FreeText, pts } from './solids';

type P2 = [number, number];
export interface Drill {
  x: number;
  y: number;
  r: number;
  /** 여는 자리의 반지름 */
  mouth: number;
  through: boolean;
  /** 속성 탭과 같은 설명(도면의 글) */
  size: string[];
  /** 깊이 z에서의 반지름(없으면 재료) */
  at: (z: number) => number;
}
interface Plate {
  size: V;
  drills: Drill[];
}
export interface Placed {
  plate: Plate;
  x: V;
  y: V;
  z: V;
  o: V;
  /** 판의 가로로 뒤집어 놓았다(x → 가로 − x) */
  mirror: boolean;
}
export interface HoleModel {
  d: Loaded;
  placed: Placed[];
  what: Set<string>;
}
export const spot = ({ x, y, z, o, plate, mirror }: Placed, [u, v, w]: V): V => [0, 1, 2].map((k) => o[k]! + x[k]! * (mirror ? plate.size[0] - u : u) + y[k]! * v + z[k]! * w) as V;
const AXES: V[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const say = (v: number): string => String(Number(v.toFixed(3)));

export function randomPlates(seed: number): HoleModel {
  const R = rng(seed * 7919);
  const pick = <T>(l: readonly T[]): T => l[Math.floor(R() * l.length)]!;
  const w = new FreeText();
  const u = seed % 6 === 0 ? 'inch' : 'mm';
  const s = u === 'inch' ? 0.05 : 1;
  const what = new Set<string>([u]);
  const c = w.context(u);
  const num = (a: number, b: number): number => Number(((a + (b - a) * R()) * s).toFixed(u === 'inch' ? 3 : 2));
  w.form = seed % 5 === 0 ? pick(['돌출', '회전', 'B-스플라인'] as const) : '';
  if (w.form) what.add('다른 꼴의 원기둥');
  /** 부품 좌표가 원점에서 먼 판(그물에 바탕 점이 붙는다) */
  const shift = seed % 4 === 1 ? 120_000 : 0;
  if (shift) what.add('부품 좌표가 먼 것');
  const plates = Array.from({ length: 1 + Math.floor(R() * 2) }, (): Plate => {
    const [nx, ny] = [2 + Math.floor(R() * 3), 1 + Math.floor(R() * 3)];
    const pitch = num(11, 16);
    const t = num(5, 12);
    const drills: Drill[] = [];
    const [ra, rb, D] = [num(1, 2), num(2.1, 3), num(3.4, 4.6)];
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < ny; j++) {
        if (R() < 0.15) continue;
        const [x, y] = [Number((pitch * (i + 0.5)).toFixed(4)), Number((pitch * (j + 0.5)).toFixed(4))];
        const kind = pick(['관통', '관통', '막힘', '카운터보어', '접시 자리'] as const);
        what.add(kind);
        const r = pick([ra, rb]);
        const h = Number((t * 0.4).toFixed(4));
        if (kind === '관통') drills.push({ x, y, r, mouth: r, through: true, size: [`%%c${say(2 * r)} Through ${say(t)}`], at: () => r });
        else if (kind === '막힘') drills.push({ x, y, r, mouth: r, through: false, size: [`%%c${say(2 * r)} Blind ${say(t - h)}`, 'Flat bottom'], at: (z) => (z >= h ? r : 0) });
        else if (kind === '카운터보어') drills.push({ x, y, r, mouth: D, through: true, size: [`%%c${say(2 * r)} Through ${say(t)}`, `Counterbore %%c${say(2 * D)} depth ${say(t - h)}`], at: (z) => (z >= h ? D : r) });
        else {
          // 90도 접시 자리: 여는 자리의 반지름은 반지름 + 깊이
          const e = Number((t * 0.2).toFixed(4));
          drills.push({ x, y, r, mouth: r + e, through: true, size: [`%%c${say(2 * r)} Through ${say(t)}`, `Countersink/chamfer %%c${say(2 * (r + e))} x 90%%d`], at: (z) => r + Math.max(0, z - (t - e)) });
        }
      }
    return { size: [Number((pitch * nx).toFixed(4)), Number((pitch * ny).toFixed(4)), t], drills };
  });
  const made = plates.map((p, i) =>
    w.product(`판-${i}`, [
      drilled(w, p.size, p.drills.map(({ x, y, r, mouth, through, at }) => {
        const [t, h] = [p.size[2], Number((p.size[2] * 0.4).toFixed(4))];
        if (!through) return [x, y, pts([r, t], [r, h], [0, h])];
        if (mouth === r) return [x, y, pts([r, t], [r, 0])];
        return at(t * 0.7) === mouth ? [x, y, pts([mouth, t], [mouth, h], [r, h], [r, 0])] : [x, y, pts([mouth, t], [r, t - (mouth - r)], [r, 0])];
      }), [shift, 0]),
    ], c),
  );
  const far = seed % 3 === 0 ? 50_000 * s : 0;
  if (far) what.add('먼 자리');
  const tilted = seed % 4 === 2;
  if (tilted) what.add('기운 자세');
  const base = tilted ? unit([R() - 0.5, R() - 0.5, R() - 0.5].map((v) => Number(v.toFixed(3)))) : null;
  const placed: Placed[] = [];
  const kids: { p: (typeof made)[number]; i: number; at: Placed }[] = [];
  const seat = (i: number, z: V, x: V, o: V): void => {
    const at = { plate: plates[i]!, x, y: cross(z, x), z, o, mirror: false };
    kids.push({ p: made[i]!, i, at });
    placed.push(at);
  };
  const near = (): number => Number((far + num(-30, 30)).toFixed(4));
  plates.forEach((p, i) => {
    for (let k = 1 + Math.floor(R() * 2); k > 0; k--) {
      const z = base && R() < 0.7 ? base : pick(AXES);
      const x = base && z === base ? unit(cross(z, Math.abs(z[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0])) : AXES[(AXES.indexOf(z) + 2) % 6]!;
      const o: V = [near(), near(), near()];
      seat(i, z, x, o);
      // 꼭 맞닿은 같은 판 한 장 더: 뒤의 것의 구멍은 가려진다
      if (R() < 0.3) {
        what.add('맞닿은 두 장');
        seat(i, z, x, o.map((v, q) => v + z[q]! * p.size[2]) as V);
      }
    }
  });
  if (new Set(kids.map((k) => k.i)).size < kids.length) what.add('같은 형상 여러 번');
  const hold = kids.map(({ at }) => w.ax2(at.o.map((v, k) => v - at.x[k]! * shift) as V, at.z, at.x));
  const root = w.product('조립', hold, c, 'SHAPE_REPRESENTATION');
  kids.forEach(({ p }, i) => w.place(root, p, hold[i]!, `자리-${i}`));
  const d = load(w);
  // 거울상: 판의 가로로 뒤집는다(그물의 자리 행렬에 x → 가로 − x를 곱한다)
  d.scene.meshes.forEach((m, i) => {
    if (R() > 0.3) return;
    what.add('거울상');
    const a = placed[i]!;
    a.mirror = true;
    const M = m.matrix ? [...m.matrix] : [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    const width = a.plate.size[0] + 2 * shift;
    for (let k = 0; k < 3; k++) {
      M[12 + k] = M[12 + k]! + M[k]! * width;
      M[k] = -M[k]!;
    }
    m.matrix = Float64Array.from(M);
  });
  return { d, placed, what };
}

/** p에서 n 쪽으로 most까지 가며 놓인 판의 재료를 만나는지: 상자를 지나는 구간만 마흔 자리로 나눠 구멍 밖인지 본다 */
function meets(a: Placed, p: V, n: V, most: number): boolean {
  const q = p.map((v, k) => v - a.o[k]!) as V;
  const [at, go] = [q, n].map((v) => [dot(v, a.x), dot(v, a.y), dot(v, a.z)]) as [number[], number[]];
  if (a.mirror) [at[0], go[0]] = [a.plate.size[0] - at[0]!, -go[0]!];
  let [lo, hi] = [0, most];
  for (let k = 0; k < 3; k++) {
    if (Math.abs(go[k]!) < 1e-12) {
      if (at[k]! <= 0 || at[k]! >= a.plate.size[k]!) return false;
      continue;
    }
    const [s, t] = [-at[k]! / go[k]!, (a.plate.size[k]! - at[k]!) / go[k]!];
    [lo, hi] = [Math.max(lo, Math.min(s, t)), Math.min(hi, Math.max(s, t))];
  }
  if (hi - lo < 1e-6 * a.plate.size[2]) return false;
  for (let i = 0; i < 40; i++) {
    const [u, v, w] = at.map((c, k) => c + go[k]! * (lo + ((hi - lo) * (i + 0.5)) / 40)) as V;
    if (!a.plate.drills.some((h) => Math.hypot(u - h.x, v - h.y) < h.at(w))) return true;
  }
  return false;
}
export interface Want {
  own: Placed;
  at: V;
  drill: Drill;
  /** 한 방향에서: 정면으로 보임 · 안 보임 · 여는 자리 둘레가 4분의 1쯤 보여 가리지 않음 */
  state: 'shown' | 'hidden' | 'unsure';
  met: boolean;
}
/** 방향 n에서(자르는 깊이 depth 아래만) 구멍마다 정면으로 보이는지 */
export function lookAt(placed: readonly Placed[], n: V, depth = Infinity): Want[] {
  return placed.flatMap((a) =>
    a.plate.drills.map((h): Want => {
      const top = spot(a, [h.x, h.y, a.plate.size[2]]);
      const foot = spot(a, [h.x, h.y, h.through ? 0 : Number((a.plate.size[2] * 0.4).toFixed(4))]);
      const c = dot(a.z, n);
      const front = c > 0 || !h.through ? top : foot;
      const out = (state: Want['state'], met = false): Want => ({ own: a, at: front, drill: h, state, met });
      if (Math.abs(c) < 1 - 1e-9) return out('hidden');
      const [lo, hi] = [dot(top, n), dot(foot, n)].sort((p, q) => p - q) as [number, number];
      if (lo < depth - 1e-9 && hi > depth + 1e-9) return out('shown', true);
      if (dot(front, n) > depth || (!h.through && c < 0)) return out('hidden');
      const r = (c > 0 ? h.mouth : h.at(0)) * 1.02;
      let seen = 0;
      const N = 48;
      for (let k = 0; k < N; k++) {
        const t = (2 * Math.PI * (k + 0.31)) / N;
        const p = front.map((v, q) => v + r * (Math.cos(t) * a.x[q]! + Math.sin(t) * a.y[q]!)) as V;
        if (!placed.some((b) => meets(b, p, n, depth - dot(p, n)))) seen++;
      }
      // 앱은 열여섯 점 가운데 넷부터 보이는 것으로 친다: 그 문턱의 위아래 한 점 안은 가리지 않는다
      return out(seen > 0.32 * N ? 'shown' : seen > 0.18 * N ? 'unsure' : 'hidden');
    }),
  );
}
/** 놓인 판들을 한 방향에서 본 상자(왼쪽 아래 · 오른쪽 위) */
export function extent(placed: readonly Placed[], X: V, Y: V): number[] {
  const all = placed.flatMap((a) => [0, 1, 2, 3, 4, 5, 6, 7].map((i) => spot(a, a.plate.size.map((v, k) => ((i >> k) & 1 ? v : 0)) as V)));
  return [X, Y].flatMap((d) => [Math.min(...all.map((p) => dot(p, d)))]).concat([X, Y].flatMap((d) => [Math.max(...all.map((p) => dot(p, d)))]));
}

/** 표의 한 줄 */
export interface Line {
  view: string;
  tag: string;
  x: number;
  y: number;
  size: string[];
}
const wide = (s: string): number => s.replace(/%%./g, '0').length;
/** 도면의 표를 칸 자리로 읽는다 */
export function readTable(d: Dxf): Line[] {
  const words = d.words.filter((w) => !w.mid);
  const heads = words.filter((w) => w.text === 'TAG').sort((a, b) => a.at[0] - b.at[0]);
  const out: Line[] = [];
  let view = '';
  heads.forEach((h, i) => {
    const end = heads[i + 1]?.at[0] ?? Infinity;
    const cols = ['X', 'Y', 'SIZE'].map((t) => words.find((w) => w.text === t && Math.abs(w.at[1] - h.at[1]) < 1e-9 && w.at[0] > h.at[0] && w.at[0] < end)!.at[0]);
    const mine = words.filter((w) => w.at[0] >= h.at[0] - 1e-9 && w.at[0] < end - 1e-9 && w.at[1] < h.at[1] - 1e-9).sort((a, b) => b.at[1] - a.at[1] || a.at[0] - b.at[0]);
    let size: string[] = [];
    let lead = '';
    for (let k = 0; k < mine.length; ) {
      const row = mine.slice(k).filter((w) => Math.abs(w.at[1] - mine[k]!.at[1]) < 1e-9);
      k += row.length;
      const at = (x: number): string | undefined => row.find((w) => Math.abs(w.at[0] - x) < 1e-9)?.text;
      const tag = at(h.at[0]);
      if (row.length === 1 && tag && ['Front', 'Top', 'Right'].includes(tag)) {
        view = tag;
        lead = '';
        continue;
      }
      const s = at(cols[2]!);
      const own = tag?.replace(/\d+$/, '') ?? lead;
      if (own !== lead) [lead, size] = [own, []];
      if (s !== undefined) size.push(s);
      if (tag) out.push({ view, tag, x: Number(at(cols[0]!)), y: Number(at(cols[1]!)), size });
    }
  });
  return out;
}
/** 글 · 선이 서로 겹치지 않는지, 꼬리표마다 제 구멍 곁이거나 지시선이 닿는지. holes: 꼬리표 → 도면에서의 가운데와 반지름, slack: 그 가운데가 표의 반올림한 좌표에서 온 만큼의 어긋남 */
export function checkSheet(d: Dxf, holes: ReadonlyMap<string, { at: P2; r: number }>, slack = 0): { bad: string[]; near: number; led: number } {
  const bad: string[] = [];
  const box = (w: Dxf['words'][number]): number[] => (w.mid ? [w.at[0] - (wide(w.text) * w.h) / 2, w.at[1] - w.h / 2, w.at[0] + (wide(w.text) * w.h) / 2, w.at[1] + w.h / 2] : [w.at[0], w.at[1], w.at[0] + wide(w.text) * w.h, w.at[1] + w.h]);
  const boxes = d.words.map(box);
  const lines: { layer: string; at: P2[] }[] = d.entities.map((e) => ({ layer: e.layer, at: e.at }));
  for (const m of d.dims)
    for (const e of d.blocks.get(m.block)!) {
      const v = (k: number): number => e.c.get(k)![0]!;
      if (e.type === 'LINE') lines.push({ layer: 'DIM', at: [[v(10), v(20)], [v(11), v(21)]] });
      // 576차: 기운 글(지름 치수)은 돌린 상자로 acrosscheck.ts가 본다
      if (e.type === 'MTEXT' && (m.c.get(70)![0]! & 7) === 0) {
        const [w, h] = [(wide(e.text) * v(40)) / 2, v(40) / 2];
        const [a, b] = e.c.has(11) ? [h, w] : [w, h];
        boxes.push([v(10) - a, v(20) - b, v(10) + a, v(20) + b]);
      }
    }
  const e = 1e-9 * Math.max(...boxes.flat().map(Math.abs));
  for (let i = 0; i < boxes.length; i++)
    for (let j = 0; j < i; j++) {
      const [a, b] = [boxes[i]!, boxes[j]!];
      if (a[0]! < b[2]! - e && b[0]! < a[2]! - e && a[1]! < b[3]! - e && b[1]! < a[3]! - e) bad.push(`글이 겹침: ${d.words[i]?.text ?? '치수'} · ${d.words[j]?.text ?? '치수'}`);
    }
  /** 토막이 상자 안을 지나는지 */
  const hits = ([x0, y0, x1, y1]: number[], p: P2, q: P2): boolean => {
    let [s, t] = [0, 1];
    for (const [k, lo, hi] of [[0, x0! + e, x1! - e], [1, y0! + e, y1! - e]] as const) {
      const v = q[k] - p[k];
      if (Math.abs(v) < 1e-300) {
        if (p[k] <= lo || p[k] >= hi) return false;
        continue;
      }
      const [a, b] = [(lo - p[k]) / v, (hi - p[k]) / v].sort((m, n) => m - n) as [number, number];
      [s, t] = [Math.max(s, a), Math.min(t, b)];
    }
    return s < t;
  };
  for (const l of lines) {
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [x, y] of l.at) [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
    // 선 전체의 상자에 닿는 글만, 원처럼 속이 빈 것 안의 글은 토막마다
    d.words.forEach((w, k) => {
      const b = boxes[k]!;
      if (b[0]! > x1 || b[2]! < x0 || b[1]! > y1 || b[3]! < y0) return;
      if (l.at.some((p, i) => i > 0 && hits(b, l.at[i - 1]!, p))) bad.push(`${l.layer} 선이 글 「${w.text}」을 지남`);
    });
  }
  // 표는 그림 · 치수 · 꼬리표의 오른쪽에
  const table = d.words.flatMap((w, i) => (w.mid ? [] : [boxes[i]![0]!]));
  const right = Math.max(...lines.filter((l) => l.layer !== 'HOLE_TABLE').flatMap((l) => l.at.map((p) => p[0])), ...d.words.flatMap((w, i) => (w.mid ? [boxes[i]![2]!] : [])));
  if (table.length && !(Math.min(...table) > right)) bad.push('표가 그림과 겹침');
  let [near, led] = [0, 0];
  const leads = lines.filter((l) => l.layer === 'HOLE_TABLE' && l.at.length === 2);
  d.words.forEach((w, i) => {
    if (!w.mid || w.text === '0,0') return;
    const own = holes.get(w.text);
    if (!own) return void bad.push(`모르는 꼬리표 ${w.text}`);
    const b = boxes[i]!;
    const gap = ({ at, r }: { at: P2; r: number }): number => {
      const x = Math.max(b[0]! - at[0], 0, at[0] - b[2]!);
      const y = Math.max(b[1]! - at[1], 0, at[1] - b[3]!);
      return Math.abs(Math.hypot(x, y) - r);
    };
    const lead = leads.find((l) => l.at.some((p, k) => Math.abs(Math.hypot(p[0] - own.at[0], p[1] - own.at[1]) - own.r) < 1e-3 * own.r + slack && l.at[1 - k]![0] > b[0]! - w.h * 0.4 && l.at[1 - k]![0] < b[2]! + w.h * 0.4 && l.at[1 - k]![1] > b[1]! - w.h * 0.4 && l.at[1 - k]![1] < b[3]! + w.h * 0.4));
    if (lead) return void led++;
    near++;
    if (gap(own) > 1.5 * w.h) bad.push(`${w.text}: 구멍에서 멀고 지시선이 없음`);
    for (const [t, o] of holes) if (t !== w.text && gap(o) < gap(own) - 0.3 * w.h) bad.push(`${w.text}: ${t}의 구멍이 더 가까움`);
  });
  return { bad, near, led };
}

/** 손으로 답을 아는 판(120 × 80 × 12): 네 귀 Ø6.6 관통, Ø8.5 관통 + Ø14 깊이 7 카운터보어 둘, Ø5 깊이 8 막힘(118° 바닥) */
export function plateModel(shuffle: (n: number) => number[] = (n) => Array.from({ length: n }, (_, i) => i), nudge: () => number = () => 0): FreeText {
  const w = new FreeText();
  const thru = pts([3.3, 12], [3.3, 0]);
  const bore = pts([7, 12], [7, 5], [4.25, 5], [4.25, 0]);
  const all: [number, number, typeof thru][] = [
    [10, 10, thru], [110, 10, thru], [10, 70, thru], [110, 70, thru], [40, 40, bore], [80, 40, bore],
    [60, 60, pts([2.5, 12], [2.5, 4], [0, 4 - 2.5 / Math.tan((59 * Math.PI) / 180)])],
  ];
  w.product('판', [drilled(w, [120, 80, 12], shuffle(all.length).map((i) => [all[i]![0] + nudge(), all[i]![1] + nudge(), all[i]![2]]))], w.context());
  return w;
}
/** 속성 탭 · 3D 번호의 길로 센 꼬리표 → 여는 자리들(조립 좌표) */
export function tagsOf(d: Loaded): Map<string, V[]> {
  // 같은 형상은 한 번만 찾는다(속성 탭과 같은 길)
  const kinds = [...new Set(d.scene.meshes.map((m) => m.positions))];
  const of = new Map(d.scene.meshes.map((m) => [m.id, kinds.indexOf(m.positions)]));
  const t = holeTable(d, kinds.map((k) => findHoles(holeShape(d.scene.meshes.find((m) => m.positions === k)!, d.faces, d.edges)!)), of, () => true, true);
  return new Map(t.parts.flatMap((p) => p.rows.flatMap((r) => r.seats.map((s, i): [string, V[]] => [`${r.tag}${i + 1}`, s.at]))));
}
/** 그 구멍의 치수만. 572차: 칸이 고르게 채워지면 뒤에 붙는 줄 · 격자의 글은 latticecheck.ts가 견준다 */
const sized = (size: readonly string[]): string => {
  const k = size.findIndex((x) => /^(?:\d+x )?(?:Holes in a row|Hole grid|Parallel rows|Staggered rows) \d/.test(x));
  return size.slice(0, k < 0 ? size.length : k).join();
};
export interface Tally {
  models: number;
  /** 표에 있어야 하고 있는 구멍, 없어야 하고 없는 구멍, 여는 자리 둘레가 4분의 1쯤 보여 견주지 않은 구멍 */
  shown: number;
  hidden: number;
  unsure: number;
  /** 단면이 지나는 구멍 */
  met: number;
  near: number;
  led: number;
  /** 정면으로 보이는 구멍이 없는 도면 */
  empty: number;
}
/** seed 하나를 how로 저장해 표의 모든 줄 · 꼬리표를 견준다 */
export function compareHoles(seed: number, how: 'third' | 'first' | 'view' | 'section', sum: Tally, seen: Set<string>, notes = true): string[] {
  const { d, placed, what } = randomPlates(seed);
  for (const w of [...what, how]) seen.add(w);
  const n = placed[0]!.z;
  const offset = how === 'section' ? dot(placed[0]!.o, n) + placed[0]!.plate.size[2] * 0.63 : Infinity;
  const r = save(d, { how, notes, holes: DEFAULT_DISPLAY, ...(how === 'section' ? { plane: { normal: n, offset } } : {}) }, n);
  const bad: string[] = [];
  const say = (x: string): void => void bad.push(`${seed} ${how} ${[...what].join('·')}: ${x}`);
  const frames = how === 'third' || how === 'first' ? [FRONT, TOP, RIGHT] : [how === 'view' ? viewFrame(camera(n)) : null];
  const names = ['Front', 'Top', 'Right'];
  const table = readTable(r.dxf);
  const tags = tagsOf(d);
  const marks = r.dxf.entities.filter((e) => e.layer === 'HOLE_TABLE' && e.type === 'CIRCLE');
  const spots = new Map<string, { at: P2; r: number }>();
  const tol = 1.1e-3 + Math.max(...placed.flatMap((a) => a.o.map(Math.abs))) * 1e-9;
  sum.models++;
  let mark = 0;
  frames.forEach((f, i) => {
    // 단면도의 틀은 앱이 정한다: 가로 · 세로를 자른 윤곽의 상자로 맞춘다
    const { X, Y } = (f ?? sectionFrame(n)) as { X: V; Y: V };
    const want = lookAt(placed, (f ? f.n : n) as V, offset);
    const box = how === 'section' ? null : extent(placed, X, Y);
    const mine = table.filter((l) => l.view === (frames.length > 1 ? names[i]! : ''));
    const left = new Set(mine);
    const c = mine.length ? marks[mark++]! : null;
    const zero: P2 = c ? [c.c.get(10)![0]!, c.c.get(20)![0]!] : [0, 0];
    // 단면도는 남은 것만 그리므로 원점을 첫 줄에서 되짚는다
    let from: P2 | null = box ? [box[0]!, box[1]!] : null;
    if (!from && mine[0]) {
      const at = tags.get(mine[0].tag)![0]!;
      from = [dot(at, X) - mine[0].x, dot(at, Y) - mine[0].y];
    }
    for (const w of want) {
      const [x, y] = [dot(w.at, X) - from![0], dot(w.at, Y) - from![1]] as [number, number];
      const got = from && mine.find((l) => left.has(l) && Math.hypot(l.x - x, l.y - y) < tol * 2 && sized(l.size) === w.drill.size.join());
      if (w.state === 'unsure') {
        sum.unsure++;
        if (got) left.delete(got);
      } else if (w.state === 'shown') {
        if (!got) say(`표에 없음 ${w.drill.size[0]} (${x.toFixed(3)}, ${y.toFixed(3)})`);
        else left.delete(got);
        sum.shown++;
        if (w.met) sum.met++;
      } else sum.hidden++;
      if (!got) continue;
      if (!tags.get(got.tag)?.some((p) => Math.hypot(dot(p, X) - from![0] - x, dot(p, Y) - from![1] - y) < tol * 2)) say(`${got.tag}의 자리가 3D 번호와 다름`);
      const n3 = (f ? f.n : n) as V;
      const front = w.met ? w.drill.at((offset - dot(w.own.o, n)) * Math.sign(dot(w.own.z, n))) : w.drill.through && dot(w.own.z, n3) < 0 ? w.drill.at(0) : w.drill.mouth;
      spots.set(got.tag, { at: [zero[0] + x, zero[1] + y], r: front });
    }
    for (const l of left) say(`표에 더 있음 ${l.tag} ${l.size[0]} (${l.x}, ${l.y})`);
  });
  if (!table.length) sum.empty++;
  const total = placed.reduce((m, a) => m + a.plate.drills.length, 0);
  if (r.holes!.join() !== [table.length, total - table.length, 0].join()) say(`알림 수 ${r.holes!.join()} ≠ ${table.length}, ${total - table.length}`);
  if (new Set(table.map((l) => l.tag)).size !== table.length) say('같은 꼬리표가 둘');
  if (r.text && table.length !== r.dxf.words.filter((w) => w.mid && w.text !== '0,0').length) say('표와 그림의 꼬리표 수가 다름');
  if (r.text) {
    const s = checkSheet(r.dxf, spots, how === 'section' ? 7.1e-4 : 0);
    for (const x of s.bad.slice(0, 5)) say(x);
    sum.near += s.near;
    sum.led += s.led;
  }
  return bad;
}
/** 단면도의 가로 · 세로 방향(sectioncut.ts cutBodies가 정한 것을 빈 부품으로 묻는다) */
const sectionFrame = (n: V): { X: V; Y: V } => cutBodies([], { normal: n, offset: 0 }, { faces: [], edges: [] }) as unknown as { X: V; Y: V };
