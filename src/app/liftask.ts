/**
 * 들어 올릴 때의 물음과 말(610차 — 순수, DOM 없음): 보이는 부품들의 무게와 무게중심, 걸 수 있는 구멍, 처음 값, 화면 · CSV · PDF가 함께 쓰는 말. 셈은 lift.ts. 길이는 mm, 무게는 kg이다
 *
 * - 무게를 모르는 부품이 하나라도 있으면 무게중심을 내지 않는다. 0으로 보면 무게중심이 엉뚱한 데로 간다
 * - 무게를 넣은 부품은 그 무게로 셈하고, 무게중심은 형상의 가운데로 본다. 부피가 없는(닫히지 않은) 부품은 겉넓이의 가운데로 본다
 */
import type { Viewer3d } from 'opencad-viewer3d';
import type { Annotation3d } from 'opencad-viewer3d/annotate';
import type { KindRow } from './bom';
import { type Fmt, sceneMm } from './display';
import type { StepDoc } from './doc';
import { COARSE, sizeOf } from './fastname';
import type { HoleResult } from './holes';
import { scaleOf } from './holetable';
import { bestSets, type Hang, hang, levelLengths, type LiftFault, type Pair, PLAY, type Rig, sub, add, dot, touch, unit, type V3 } from './lift';
import { spotAt, wayAt, wayText } from './milltable';
import { physProps } from './physics';
import { safeLocalStorage } from './theme';

type Mesh = StepDoc['scene']['meshes'][number];
export const mmOf = (d: Pick<StepDoc, 'scene'>): number => sceneMm(d.scene.units) || 1;

// ───────────────────────── 무게 ─────────────────────────

export interface LoadKind {
  /** 부품표의 번호와 이름, 드는 것의 수 */
  no: number;
  name: string;
  count: number;
  /** 하나의 무게(kg)와 어디서 왔는지: file 파일의 밀도 · picked 고른 재질 · typed 넣은 것. 모르면 null */
  kg: number | null;
  from: 'file' | 'picked' | 'typed' | null;
  /** 부피가 없다(닫힌 입체가 없음) */
  open: boolean;
  /** 그 하나의 부피를 삼각형으로 어림했다 */
  rough: boolean;
}
export interface Load {
  kinds: LoadKind[];
  /** 드는 부품의 수와 그 그물들 */
  pieces: number;
  ids: Set<string>;
  /** 무게를 모르는 것이 있으면 null */
  kg: number | null;
  g: V3 | null;
  /** 두른 상자(mm) */
  box: [V3, V3] | null;
  /** 닫힌 바디와 함께 있어 무게에 넣지 않은 면 바디의 수 */
  skins: number;
}
/** 드는 것 모두의 무게와 무게중심. typed는 부품표의 번호 → 넣은 무게(kg) */
export function loadOf(d: StepDoc, rows: readonly KindRow[], shown: (id: string) => boolean, typed: ReadonlyMap<number, number>): Load {
  const mm = mmOf(d);
  const meshes = new Map(d.scene.meshes.map((m) => [m.id, m]));
  const kinds: LoadKind[] = [];
  const ids = new Set<string>();
  let [pieces, kg, lost, skins] = [0, 0, false, 0];
  const w: V3 = [0, 0, 0];
  const [lo, hi]: [V3, V3] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  for (const r of rows) {
    const places = r.places.flatMap((p) => {
      const list = p.ids.filter(shown).flatMap((id) => meshes.get(id) ?? []);
      return list.length ? [list] : [];
    });
    if (!places.length) continue;
    const own = typed.get(r.no);
    let one: number | null = null;
    let open = false;
    for (const list of places) {
      list.forEach((m) => ids.add(m.id));
      const p = physProps(list, null, { faces: d.faces, sceneMm: mm, picked: r.rho });
      if (p.bounds) for (let k = 0; k < 3; k++) [lo[k], hi[k]] = [Math.min(lo[k]!, p.bounds.min[k]! * mm), Math.max(hi[k]!, p.bounds.max[k]! * mm)];
      open = !p.closed;
      if (p.closed) skins += p.open;
      const mass = own ?? (p.closed && p.mass ? p.mass : null);
      one ??= mass;
      const at = p.closed ? p.middle : skinMiddle(list);
      if (mass === null || !at) lost = true;
      else {
        kg += mass;
        for (let k = 0; k < 3; k++) w[k] = w[k]! + at[k]! * mm * mass;
      }
    }
    pieces += places.length;
    kinds.push({ no: r.no, name: r.name, count: places.length, kg: one, from: own !== undefined ? 'typed' : one === null ? null : r.picked ? 'picked' : 'file', open, rough: r.rough && own === undefined });
  }
  return { kinds, pieces, ids, kg: lost || !(kg > 0) ? null : kg, g: lost || !(kg > 0) ? null : (w.map((v) => v / kg) as V3), box: pieces ? [lo, hi] : null, skins };
}
/** 겉넓이의 가운데 */
function skinMiddle(list: readonly Mesh[]): V3 | null {
  const c: V3 = [0, 0, 0];
  let all = 0;
  for (const m of list)
    for (const [p, q, r] of triangles(m)) {
      const [a, b] = [sub(q, p), sub(r, p)];
      const s = Math.hypot(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]);
      all += s;
      for (let k = 0; k < 3; k++) c[k] = c[k]! + (s * (p[k]! + q[k]! + r[k]!)) / 3;
    }
  return all > 0 ? (c.map((v) => v / all) as V3) : null;
}
/** 놓인 자리의 삼각형들(장면 단위) */
function* triangles(m: Mesh): Generator<[V3, V3, V3]> {
  const { positions: P, indices: I } = m;
  const at = (i: number): V3 => {
    const v = (I ? I[i]! : i) * 3;
    return spotAt(m, [P[v]!, P[v + 1]!, P[v + 2]!]);
  };
  for (let i = 0, n = I ? I.length : P.length / 3; i + 2 < n; i += 3) yield [at(i), at(i + 1), at(i + 2)];
}

// ───────────────────────── 걸 자리 ─────────────────────────

/** 걸 자리 하나(mm). 구멍이면 입의 가운데와 밖으로 나가는 축 */
export interface Eye {
  mesh: string;
  at: V3;
  axis: V3 | null;
  /** sizes는 지름이 맞는 호칭 모두: 14 mm는 M14의 바깥지름이면서 M16의 밑구멍이다 */
  hole?: { d: number; deep: number; through: boolean; sizes: string[] };
}
function sizesOf(d: number): string[] {
  const first = sizeOf(d, { hole: true });
  return first ? [...new Set([first.label, ...COARSE.flatMap(([m]) => { const x = sizeOf(d, { hole: true, want: m }); return x && Math.abs(x.d - m) < 1e-6 ? [x.label] : []; })])] : [];
}
export const pointOf = (e: Eye, rise: number): V3 => (e.axis ? add(e.at, e.axis, rise) : e.at);

/** 그물마다의 구멍을 놓인 자리로 옮긴다. 관통 구멍은 입이 둘이다 */
export function eyesOf(d: StepDoc, found: ReadonlyMap<Float32Array, HoleResult | null>, shown: (id: string) => boolean): (Eye & { faces: number[] })[] {
  const mm = mmOf(d);
  return d.scene.meshes.flatMap((m) => {
    const r = shown(m.id) ? found.get(m.positions) : null;
    const k = scaleOf(m.matrix) * mm;
    if (!r || !(k > 0)) return [];
    return r.holes.flatMap((h) => {
      const out = wayAt(m, h.out);
      const dia = h.d * k;
      const hole = { d: dia, deep: h.depth * k, through: h.through, sizes: sizesOf(dia) };
      return h.mouths.slice(0, h.through ? 2 : 1).map((q, i) => ({ mesh: m.id, faces: h.faces, at: spotAt(m, q.at).map((v) => v * mm) as V3, axis: i ? (out.map((v) => 0 - v) as V3) : out, hole }));
    });
  });
}

/** 보이는 그물마다의 상자와 삼각형(mm — 물을 때 한 번 펼쳐 둔다) */
export class Solids {
  private readonly tris = new Map<string, Float64Array>();
  private readonly boxes: { m: Mesh; lo: V3; hi: V3 }[];
  constructor(private readonly d: StepDoc, ids: ReadonlySet<string>) {
    const mm = mmOf(d);
    this.boxes = d.scene.meshes.filter((m) => ids.has(m.id)).map((m) => {
      const b = physBox(m);
      return { m, lo: b[0].map((v) => v * mm) as V3, hi: b[1].map((v) => v * mm) as V3 };
    });
  }
  private of(m: Mesh): Float64Array {
    let t = this.tris.get(m.id);
    if (!t) {
      const mm = mmOf(this.d);
      const n = (m.indices ? m.indices.length : m.positions.length / 3) / 3;
      t = new Float64Array(Math.floor(n) * 9);
      let i = 0;
      for (const q of triangles(m)) for (const p of q) for (const v of p) t[i++] = v * mm;
      this.tris.set(m.id, t);
    }
    return t;
  }
  /** from에서 to까지 뻗은 굵기 2 × wide의 줄이 닿는 첫 그물. skip은 보지 않는 그물 */
  hit(from: V3, to: V3, near: number, wide: number, skip?: string): { at: number; mesh: string } | null {
    let best: { at: number; mesh: string } | null = null;
    for (const { m, lo, hi } of this.boxes) {
      if (m.id === skip || !crosses(from, to, lo, hi, wide)) continue;
      const x = touch(this.of(m), from, to, near, wide);
      if (x && (!best || x.at < best.at)) best = { at: x.at, mesh: m.id };
    }
    return best;
  }
  /** 구멍이 비었고 그 위가 트였는지: 볼트가 끼워졌거나 덮인 구멍에는 걸 수 없다 */
  clear(e: Eye): boolean {
    if (!e.hole || !e.axis) return true;
    const r = 0.4 * e.hole.d;
    const [low, top] = [add(e.at, e.axis, -Math.min(e.hole.deep * 0.9, e.hole.d)), add(e.at, e.axis, 4 * e.hole.d)];
    return !this.hit(low, top, 0, r, e.mesh) && !this.hit(add(e.at, e.axis, 0.1 * e.hole.d), top, 0, r);
  }
}
/** 선분이 wide만큼 부풀린 상자를 지나는지 */
function crosses(from: V3, to: V3, lo: V3, hi: V3, wide: number): boolean {
  let [a, b] = [0, 1];
  for (let k = 0; k < 3; k++) {
    const d = to[k]! - from[k]!;
    const [p, q] = [lo[k]! - wide - from[k]!, hi[k]! + wide - from[k]!];
    if (Math.abs(d) < 1e-12) {
      if (p > 0 || q < 0) return false;
      continue;
    }
    a = Math.max(a, Math.min(p / d, q / d));
    b = Math.min(b, Math.max(p / d, q / d));
    if (a > b) return false;
  }
  return true;
}
function physBox(m: Mesh): [V3, V3] {
  const [lo, hi]: [V3, V3] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  const P = m.positions;
  for (let i = 0; i < P.length; i += 3) {
    const p = spotAt(m, [P[i]!, P[i + 1]!, P[i + 2]!]);
    for (let k = 0; k < 3; k++) [lo[k], hi[k]] = [Math.min(lo[k]!, p[k]!), Math.max(hi[k]!, p[k]!)];
  }
  return [lo, hi];
}

// ───────────────────────── 넣는 값 ─────────────────────────

/** 매다는 법: one 한 훅에 같은 길이 · each 한 훅에 줄마다의 길이 · level 훅의 높이에서 기울지 않는 길이를 셈함 · beam 들보에 곧게 */
export type Way = 'one' | 'each' | 'level' | 'beam';
export interface Use {
  up: V3;
  way: Way;
  /** 줄의 길이, 훅(들보)의 높이: 가장 높은 걸 자리에서 */
  long: number;
  high: number;
  /** 걸이의 눈이 면에서 나온 높이와, 줄의 굵기 */
  rise: number;
  thick: number;
  /** 흔들림을 보아 힘에 곱할 수 */
  shake: number;
  /** 걸이 하나와 줄 하나가 버티는 값(kg)과 기울기의 한도(도). 비우면 맞는지 말하지 않는다 */
  eye: number | null;
  sling: number | null;
  tilt: number | null;
}
export const UPS: readonly V3[] = [[0, 0, 1], [0, 1, 0], [1, 0, 0], [0, 0, -1], [0, -1, 0], [-1, 0, 0]];
/** 앱이 정한 처음 값. 길이는 드는 것의 너비만큼 */
export const startUse = (box: Load['box']): Use => {
  const wide = box ? sub(box[1], box[0]).reduce((m, v) => Math.max(m, v), 1) : 1000;
  const nice = (v: number): number => {
    const p = 10 ** Math.floor(Math.log10(v));
    return Math.ceil(v / p - 1e-9) * p;
  };
  return { up: UPS[0]!, way: 'one', long: nice(wide), high: nice(wide), rise: 0, thick: 10, shake: 1, eye: null, sling: null, tilt: null };
};
/** 넣는 칸의 이름 */
export const USE_NAME: Record<(typeof KEEPS)[number], string> = { long: '줄의 길이', high: '훅까지의 높이', rise: '걸이의 눈이 면에서 나온 높이', thick: '줄의 굵기', eye: '걸이 하나가 버티는 값', sling: '줄 하나가 버티는 값', tilt: '기울기의 한도', shake: '흔들림을 보아 힘에 곱할 수' };
export const BEAM_HIGH = '들보까지의 높이';
const KEY = 'opencad-step.lift';
/** 이 브라우저에 남기는 것: 걸이와 줄의 값과 매다는 법. 위쪽은 파일마다 다르고 줄마다의 길이는 걸 자리의 것이라 남기지 않는다 */
export type LiftKeep = Partial<Omit<Use, 'up'>>;
export const KEEPS = ['long', 'high', 'rise', 'thick', 'eye', 'sling', 'tilt', 'shake'] as const;
/** 넣은 것만. 없거나 깨졌으면 비어 있다 */
export function keptLift(): LiftKeep {
  try {
    const x = JSON.parse(safeLocalStorage()?.getItem(KEY) ?? 'null') as Record<string, unknown> | null;
    const ok = (k: (typeof KEEPS)[number], v: unknown): boolean => typeof v === 'number' && Number.isFinite(v) && (k === 'shake' ? v >= 1 : k === 'rise' || k === 'thick' ? v >= 0 : v > 0);
    return { ...Object.fromEntries(KEEPS.filter((k) => ok(k, x?.[k])).map((k) => [k, x![k]])), ...(['one', 'each', 'level', 'beam'].includes(x?.way as string) ? { way: x!.way as Way } : {}) };
  } catch {
    return {};
  }
}
export function keepLift(x: LiftKeep): void {
  try {
    safeLocalStorage()?.setItem(KEY, JSON.stringify(x));
  } catch {
    // 저장소가 막혔거나 가득 차도 지금 창에서는 그대로 쓴다
  }
}
export const rigOf = (u: Use, points: readonly V3[], g: V3, each: readonly number[] = []): Rig =>
  u.way === 'level' ? { hang: 'hook', long: levelLengths(points, 'hook', g, u.up, u.high) } : u.way === 'beam' ? { hang: 'beam', long: points.map(() => u.high) } : { hang: 'hook', long: points.map((_, i) => (u.way === 'each' ? (each[i] ?? u.long) : u.long)) };

// ───────────────────────── 답 ─────────────────────────

export interface Line {
  long: number;
  /** 배수를 곱한 힘(kg으로 읽는 것 — 표준 중력으로 나눔)과, 걸이의 축 방향 · 옆 방향 몫(축을 알 때) */
  most: number;
  pull: number | null;
  side: number | null;
  /** 걸이의 축에서 벗어난 각과 수평에서의 각(도) */
  lean: number | null;
  slope: number;
  /** 줄의 길이가 조금 달라도 받지 않는다 */
  slack: boolean;
  hit: { at: number; mesh: string } | null;
}
export interface Answer {
  hang: Hang;
  rig: Rig;
  lines: Line[];
  points: V3[];
  /** 넣은 한도를 넘은 것 */
  over: { eye: boolean; sling: boolean; tilt: boolean };
}
export type Fault = LiftFault | 'weight';
const DEG = 180 / Math.PI;
const G = 9.80665;
/** 줄이 걸이 곁의 면에 닿는 것은 보지 않는 거리: 줄 굵기의 두 배 */
export const nearOf = (thick: number): number => 2 * thick;
export function answerOf(eyes: readonly Eye[], load: Load, u: Use, each: readonly number[], solids: Solids | null): Answer | Fault {
  if (load.kg === null || !load.g) return 'weight';
  const points = eyes.map((e) => pointOf(e, u.rise));
  if (!points.length) return 'few';
  const rig = rigOf(u, points, load.g, each);
  const x = hang(points, rig, load.g, load.kg, u.up);
  if (typeof x === 'string') return x;
  const lines = x.pulls.map((p, i): Line => {
    const most = (p.most / G) * u.shake;
    const { axis } = eyes[i]!;
    const along = axis ? dot(axis, p.way) : null;
    const nominal = x.hook ? unit(sub(x.hook, points[i]!)) : x.up;
    const end = x.hook ?? add(points[i]!, nominal, rig.long[i]!);
    return {
      long: rig.long[i]!, most, pull: along === null ? null : most * along, side: along === null ? null : most * Math.sqrt(Math.max(0, 1 - along * along)), lean: along === null ? null : Math.acos(Math.max(-1, Math.min(1, along))) * DEG,
      slope: p.slope * DEG, slack: p.most < 1e-9, hit: solids?.hit(points[i]!, end, nearOf(u.thick), u.thick / 2) ?? null,
    };
  });
  return { hang: x, rig, lines, points, over: { eye: u.eye !== null && lines.some((l) => l.most > u.eye!), sling: u.sling !== null && lines.some((l) => l.most > u.sling!), tilt: u.tilt !== null && x.most * DEG > u.tilt } };
}

/** 고른 쪽에서 걸 수 있는 구멍: 위를 보고, 규격으로 읽히고, 비었고, 같은 자리에 둘이 아닌 것 */
export function candidates(eyes: readonly Eye[], up: V3, solids: Solids): { list: Eye[]; filled: number } {
  const list: Eye[] = [];
  let filled = 0;
  for (const e of eyes) {
    if (!e.axis || !e.hole?.sizes.length || dot(e.axis, up) < 0.99 || list.some((q) => Math.hypot(...sub(q.at, e.at)) < 0.5 * e.hole!.d)) continue;
    if (solids.clear(e)) list.push(e);
    else filled++;
  }
  return { list, filled };
}
/** 모든 짝을 대어 보는 구멍의 수: 짝이 만 가지쯤까지(0.2초). 더 많으면 굵고 넓게 놓인 것만 보고 그렇다고 말한다 */
const MANY = { 2: 120, 4: 24 } as const;
export interface Found {
  /** hit는 걸었을 때 줄이 부품에 닿는지. 넘어가는 짝은 넣지 않고, 모두 넘어가면 flips */
  sets: { count: 2 | 4; list: (Pair & { hit: boolean })[]; flips: boolean }[];
  holes: Eye[];
  filled: number;
  /** 굵은 것부터 넓게 놓인 것만 대어 본 짝의 수(2 · 4). 모두 봤으면 비었다 */
  cut: (2 | 4)[];
}
export function searchSets(eyes: readonly Eye[], load: Load & { kg: number; g: V3 }, u: Use, solids: Solids): Found {
  const { list, filled } = candidates(eyes, u.up, solids);
  const cut: (2 | 4)[] = [];
  const sets = ([2, 4] as const).map((count) => {
    let pool = list.map((_, i) => i);
    if (pool.length > MANY[count]) {
      cut.push(count);
      pool = spreadOut(list, load.g, u.up, MANY[count]);
    }
    const points = pool.map((i) => pointOf(list[i]!, u.rise));
    const way = u.way === 'each' ? { ...u, way: 'one' as const } : u;
    const best = bestSets(points, count, (p) => rigOf(way, p, load.g), load.g, load.kg, u.up, 5);
    const stay = best.filter((x) => x.hang.tilt <= Math.PI / 2);
    return { count, flips: best.length > 0 && !stay.length, list: stay.map((x) => {
      const at = x.at.map((k) => pool[k]!);
      const own = at.map((k) => pointOf(list[k]!, u.rise));
      const { long } = rigOf(way, own, load.g);
      return { at, hang: x.hang, hit: own.some((p, i) => solids.hit(p, x.hang.hook ?? add(p, x.hang.up, long[i]!), nearOf(u.thick), u.thick / 2)) };
    }) };
  });
  return { sets, holes: list, filled, cut };
}
/** 많으면 굵은 것부터, 무게중심에서 멀고 서로 떨어진 것부터 고른다 */
function spreadOut(list: readonly Eye[], g: V3, up: V3, many: number): number[] {
  const flat = list.map((e) => {
    const w = sub(e.at, g);
    return add(w, up, -dot(w, up));
  });
  const out: number[] = [];
  const gap = list.map((_, i) => Math.hypot(...flat[i]!));
  while (out.length < many) {
    const next = gap.reduce((m, v, i) => (out.includes(i) || (m >= 0 && (list[i]!.hole!.d < list[m]!.hole!.d * 0.99 || (list[i]!.hole!.d < list[m]!.hole!.d * 1.01 && v <= gap[m]!))) ? m : i), -1);
    out.push(next);
    flat.forEach((p, i) => (gap[i] = Math.min(gap[i]!, Math.hypot(...sub(p, flat[next]!)))));
  }
  return out;
}

// ───────────────────────── 말 ─────────────────────────

export const WAY: Record<Way, string> = { one: '한 훅에: 같은 길이의 줄', each: '한 훅에: 줄마다 길이를 넣기', level: '한 훅에: 기울지 않는 길이를 셈하기', beam: '들보에 곧게 매달기' };
export const FAULT: Record<Fault, string> = {
  weight: '무게를 모르는 부품이 있어 무게중심을 내지 않습니다. 재질을 고르거나 무게를 넣으십시오.',
  few: '3D에서 구멍이나 면을 고른 뒤 「고른 데를 걸 자리로」를 누르거나, 나사 구멍에서 찾으십시오.',
  many: '걸 자리는 넷까지입니다.',
  same: '같은 자리에 걸 자리가 둘 있습니다. 하나를 빼십시오.',
  short: '줄이 짧아 한 훅에서 만나지 못합니다. 더 긴 줄을 넣으십시오.',
  long: '줄의 길이는 0보다 큰 수입니다.',
};
export const LIFT_LIMITS = [
  '가만히 매달려 멈춘 때의 셈입니다. 이 표가 안전을 뜻하지 않습니다: 들기 전에 자격이 있는 사람이 걸이 · 줄 · 물건을 확인하고, 조금 들어 기우는지 보십시오.',
  '걸이와 줄은 넣은 값으로만 견줍니다. 걸이가 옆으로 당겨질 때 버티는 값이 줄어드는 것, 나사가 물린 깊이, 줄을 감는 법은 보지 않습니다.',
  '숨긴 부품과 파일에 없는 것(기름 · 물 · 배선)의 무게는 들지 않습니다. 줄이 닿는지는 보이는 부품에서만 봅니다.',
] as const;
export const PLAY_TEXT = `줄이 셋 이상이면 길이가 ${PLAY * 100}%까지 다를 때 줄마다 받을 수 있는 가장 큰 힘을 적습니다. 네 줄이면 마주 보는 두 줄이 다 받을 수 있습니다.`;
export interface Talk {
  f: Fmt;
  len: (mm: number) => string;
  kg: (v: number) => string;
}
export const talkOf = (d: Pick<StepDoc, 'scene'>, f: Fmt): Talk => {
  const mm = mmOf(d);
  // 힘과 무게는 유효 숫자 셋 남짓: 100 kg 위는 1 kg까지
  return { f, len: (v) => f.len(v / mm), kg: (v) => (Math.abs(v) < 1 ? `${f.num(v * 1000, Math.abs(v) < 0.1 ? 1 : 0)} g` : `${f.num(v, Math.abs(v) < 10 ? 2 : Math.abs(v) < 100 ? 1 : 0)} kg`) };
};
/** 도(소수 한 자리). 0.05°보다 작으면 0 */
export const deg1 = (f: Fmt, v: number): string => `${f.num(Math.abs(v) < 0.05 ? 0 : v, 1)}°`;
/** 걸 자리의 이름: 규격이나 지름과 깊이 */
export function eyeText(e: Eye, { len }: Talk): string[] {
  const h = e.hole;
  if (!h) return [e.axis ? '면 위 점' : '고른 점'];
  return [h.sizes.length ? `나사 구멍으로 보임: ${h.sizes.join(' / ')}` : `구멍 지름 ${len(h.d)}`, ...(h.sizes.length ? [`지름 ${len(h.d)}`] : []), h.through ? '관통' : `깊이 ${len(h.deep)}`];
}
export const upText = (v: V3, f: Fmt): string => wayText(v, (x, p) => f.num(x, p));
/** 자세 한 줄: 얼마나 기우는지 */
export function tiltText(x: Hang, f: Fmt): string {
  const [now, most] = [x.tilt * DEG, x.most * DEG];
  if (x.loose) return '멈출 자세가 없음: 무게중심이 걸 자리를 잇는 선 위라 어느 쪽으로도 돕니다';
  if (now > 90) return `넘어감: ${deg1(f, now)} 돌아 멈춤`;
  return most > now + 0.05 ? `${deg1(f, now)} 기울어 멈춤(줄의 길이가 ${PLAY * 100}% 다르면 ${deg1(f, most)}까지)` : now < 0.05 ? '기울지 않음' : `${deg1(f, now)} 기울어 멈춤`;
}
/** 살필 것들 */
export function careText(a: Answer, u: Use, { f, len, kg }: Talk, name: (mesh: string) => string): string[][] {
  const { hang: x, lines } = a;
  const out: string[][] = [];
  const many = (l: number[]): string => l.map((i) => i + 1).join(', ');
  if (!x.loose && x.above > 1e-6) out.push([`무게중심이 가장 높은 걸 자리보다 ${len(x.above)} 높음: 밀리면 넘어갈 수 있음`]);
  const span = a.points.length === 2 ? Math.hypot(...sub(a.points[0]!, a.points[1]!)) : null;
  if (!x.loose && x.arm !== null && span !== null && x.arm < 0.02 * span) out.push([`무게중심이 두 걸 자리를 잇는 선에서 ${len(x.arm)}밖에 떨어지지 않음: 조금만 밀려도 그 둘레로 돎`]);
  const slack = lines.flatMap((l, i) => (l.slack ? [i] : []));
  if (slack.length) out.push(['늘어져 받지 않는 줄:', many(slack)]);
  // 줄의 번호, 걸 자리에서 줄을 따라 잰 거리, 부품
  lines.forEach((l, i) => l.hit && out.push(['줄이 부품에 닿음:', `${i + 1} · ${len(l.hit.at)} · ${name(l.hit.mesh)}`]));
  const inside = lines.flatMap((l, i) => (l.pull !== null && l.pull < 0 ? [i] : []));
  if (inside.length) out.push(['걸이의 축과 반대쪽으로 당겨 부품 속을 지나는 줄:', many(inside)]);
  const over = (most: number | null, what: string): void => {
    const l = most === null ? [] : lines.flatMap((q, i) => (q.most > most ? [i] : []));
    if (l.length) out.push([`${what}보다 큼(${kg(most!)}):`, many(l)]);
  };
  over(u.eye, '걸이 하나가 버티는 값');
  over(u.sling, '줄 하나가 버티는 값');
  if (a.over.tilt) out.push([`기울기의 한도보다 큼(${deg1(f, u.tilt!)})`]);
  return out;
}

/** 3D에 겹친 것(doc.ts StepDoc.lift) */
export interface LiftMarks {
  readonly tagged: boolean;
  /** 매달려 멈춘 자세에서 위가 되는 쪽(파일의 좌표 — 고이는 데가 쓴다). 답이 없으면 null */
  readonly hung?: V3 | null;
  marks(v: Viewer3d): Annotation3d[];
}
