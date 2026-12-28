/**
 * 칠할 넓이와 가릴 데의 물음과 말(615차 — 순수, DOM 없음. 화면 coatview.ts와 파일 coatpaper.ts, 가공 견적이 함께 쓴다): 보이는 부품들을 워커의 물음으로, 답(coat.ts)과 구멍 · 끼움 · 체결 부품을 견줘 가릴 데의 목록과
 * 부품마다의 세 넓이로 만든다.
 *
 * - 조립하기 앞에 부품마다 칠하면 닿는 면과 끼우는 데가 가릴 데이고, 조립한 뒤에 칠하면 닿은 데는 칠이 들어가지 않는 데다
 * - 나사인지는 볼트가 물린 것으로만 안다(체결 부품 표와 같은 답). 나머지 구멍은 「나사인지 모름」으로 늘어놓고 묻는다
 * - 칠할 넓이 + 가릴 넓이 + 들어가지 않는 넓이 = 겉넓이. 셋은 면마다 나눈 것을 더한 것이라 늘 맞는다
 */
import type { Viewer3d } from 'opencad-viewer3d';
import type { Annotation3d } from 'opencad-viewer3d/annotate';
import type { KindRow } from './bom';
import type { CoatAsk, CoatFace, CoatShape, Cover } from './coat';
import type { CoatFound, SlotWall } from './coatseek';
import type { Fmt } from './display';
import type { StepDoc } from './doc';
import { threadsFor } from './drillask';
import { fastened } from './fasttable';
import type { V3 } from './fits';
import { mmOf } from './liftask';
import { stockShape } from './quote';
import { safeLocalStorage } from './theme';

/** each 조립하기 앞에 부품마다, built 조립한 뒤에 한꺼번에 */
export type CoatHow = 'each' | 'built';
/** 넣는 값: 닿았다고 볼 틈(mm) · 끼움으로 볼 지름의 틈(mm) · 도막 두께(µm, 모르면 null) · 버려지는 몫(%) · 고형분(부피 %, 모르면 null) · 깊은 구멍으로 볼 깊이 ÷ 지름 */
export interface CoatUse {
  how: CoatHow;
  thread: boolean;
  fit: boolean;
  touch: boolean;
  gap: number;
  play: number;
  thick: number | null;
  loss: number;
  solid: number | null;
  ratio: number;
}
/** 사람이 고친 것: 칠하지 않을 부품과 칠할 체결 부품, 가리지 않기로 한 자리, 나사로 정한 구멍(형상의 것이라 같은 부품이 함께, 언제 칠하든), 고른 면(조립한 뒤면 그 자리만) */
export interface CoatEdits {
  parts: Map<string, boolean>;
  off: Set<string>;
  tapped: Set<string>;
  faces: Map<string, 'mask' | 'paint'>;
}
export const noEdits = (): CoatEdits => ({ parts: new Map(), off: new Set(), tapped: new Set(), faces: new Map() });

export interface CoatRequest {
  id: number;
  type: 'coat';
  ask: CoatAsk;
}
export type CoatResponse = { id: number; type: 'progress'; done: number; total: number } | { id: number; type: 'coat'; found: CoatFound } | { id: number; type: 'error'; message: string };

const KEY = 'opencad-step.coat';
/** 앱이 정한 처음 값: 0.05 mm까지 닿은 것, 지름으로 0.3 mm까지 끼운 것, 버려지는 몫 없음, 지름보다 깊은 막힌 구멍 */
export const START: CoatUse = { how: 'each', thread: true, fit: true, touch: true, gap: 0.05, play: 0.3, thick: null, loss: 0, solid: null, ratio: 1 };
const RANGE: Record<'gap' | 'play' | 'thick' | 'loss' | 'solid' | 'ratio', (v: number) => boolean> = {
  gap: (v) => v >= 0.001 && v <= 5, play: (v) => v >= 0 && v <= 20, thick: (v) => v > 0 && v <= 20000, loss: (v) => v >= 0 && v < 100, solid: (v) => v > 0 && v <= 100, ratio: (v) => v > 0 && v <= 100,
};
export type CoatNumber = keyof typeof RANGE;
export const coatOk = (k: CoatNumber, v: number): boolean => RANGE[k](v);
export function keptCoat(): CoatUse {
  let x: Record<string, unknown> | null = null;
  try {
    x = JSON.parse(safeLocalStorage()?.getItem(KEY) ?? 'null') as Record<string, unknown> | null;
  } catch {
    // 못 읽으면 처음 값으로
  }
  const out: CoatUse = { ...START };
  if (!x || typeof x !== 'object') return out;
  if (x.how === 'built') out.how = 'built';
  for (const k of ['thread', 'fit', 'touch'] as const) if (typeof x[k] === 'boolean') out[k] = x[k];
  for (const k of Object.keys(RANGE) as CoatNumber[]) if (typeof x[k] === 'number' && coatOk(k, x[k])) out[k] = x[k];
  return out;
}
export function keepCoat(u: CoatUse): void {
  try {
    safeLocalStorage()?.setItem(KEY, JSON.stringify(u));
  } catch {
    // 저장소가 막혔거나 가득 차도 지금 창에서는 그대로 쓴다
  }
}

/** 보이는 그물들 → 물음. 닫힌 입체가 아니거나 면을 읽지 못한 것은 left에 */
export function coatAsk(d: Pick<StepDoc, 'scene' | 'faces' | 'edges'>, shown: (id: string) => boolean, gap: number): { ask: CoatAsk; ids: string[]; left: string[] } {
  const ask: CoatAsk = { shapes: [], seats: [], mm: mmOf(d), gap };
  const [ids, left]: [string[], string[]] = [[], []];
  const known = new Map<object, number>();
  for (const m of d.scene.meshes) {
    if (!shown(m.id)) continue;
    let shape = known.get(m.positions);
    if (shape === undefined) {
      const s = stockShape(d, m);
      known.set(m.positions, (shape = s ? ask.shapes.push(s as CoatShape) - 1 : -1));
    }
    if (shape < 0) {
      left.push(m.id);
      continue;
    }
    ids.push(m.id);
    ask.seats.push({ shape, ...(m.matrix ? { matrix: Array.from(m.matrix) } : {}), ...(m.origin ? { origin: [...m.origin] } : {}) });
  }
  return { ask, ids, left };
}
// ───────────────────────── 가릴 데 ─────────────────────────

/** 까닭: thread 나사 구멍, fit 끼운 구멍, slot 끼운 장공의 벽, shaft 끼운 축, screw 물린 나사산(축), touch 닿는 면, pick 고른 면, part 칠하지 않을 부품 */
export type MaskWhy = 'thread' | 'fit' | 'slot' | 'shaft' | 'screw' | 'touch' | 'pick' | 'part';
export const WHY: Record<MaskWhy, string> = { thread: '나사 구멍', fit: '끼우는 구멍', slot: '끼우는 장공의 벽', shaft: '끼우는 축', screw: '물리는 나사산', touch: '닿는 면', pick: '고른 면', part: '칠하지 않을 부품' };
/** 가릴 자리 하나(mm). 마개로 막는 것은 d와 deep, 감싸는 축은 d와 deep(감쌀 길이), 테이프는 넓이와 둘레 */
export interface Mask {
  key: string;
  why: MaskWhy;
  seat: number;
  other: number | null;
  area: number;
  edge: number | null;
  d: number | null;
  deep: number | null;
  /** 장공의 온 길이(d는 그 폭) */
  long?: number;
  through: boolean;
  /** 사람이 나사로 정한 것 */
  told: boolean;
  rough: boolean;
  on: boolean;
  at: V3;
  out: V3;
  /** 강조할 면들(형상의 면 번호) */
  faces: number[];
}
/** 나사인지 모르는 구멍 하나 */
export interface Plain {
  key: string;
  seat: number;
  d: number;
  deep: number;
  through: boolean;
  at: V3;
  out: V3;
  faces: number[];
}
/** 끼움 하나의 틈: 지금(지름의 차, mm)과 칠한 뒤 */
export interface Gap {
  hole: number;
  pin: number;
  d: number;
  now: number;
  /** 구멍과 축 가운데 칠하는 면의 수 */
  sides: 0 | 1 | 2;
}
/** 자리(바디) 하나의 세 넓이(mm²) */
export interface Split {
  paint: number;
  mask: number;
  block: number;
}
export interface CoatTable {
  use: CoatUse;
  ids: string[];
  /** 자리마다. 칠하지 않아 셈에서 뺀 부품(조립하기 앞)은 null */
  bodies: (Split | null)[];
  masks: Mask[];
  plain: Plain[];
  gaps: Gap[];
  /** 지름의 ratio배보다 깊은 막힌 구멍 가운데 칠하는 것 */
  deep: { n: number; area: number };
  /** 자리마다 면의 상태(3D): 0 칠할 데, 1 가릴 데, 2 들어가지 않는 데. 나뉜 면은 삼각형마다 */
  looks: { fs: number[]; all: Look | null; cut: Look[] | null }[][];
  rooms: number;
  /** 체결 부품이라 칠하지 않는 것으로 둔 자리들 */
  hardware: number[];
  /** 평평한 벽을 찾지 못해 가릴 데에 넣지 못한 장공의 수 */
  slots: number;
  rough: boolean;
}
export type Look = 0 | 1 | 2;

const lenOf = (a: readonly number[]): number => Math.hypot(a[0]!, a[1]!, a[2]!);
export const faceKey = (how: CoatHow, id: string, shape: number, f: number): string => (how === 'each' ? `s${shape}/${f}` : `${id}/${f}`);

export function coatTable(found: CoatFound, ask: CoatAsk, ids: readonly string[], rows: readonly KindRow[], nameOf: (id: string) => string, use: CoatUse, edits: CoatEdits): CoatTable {
  const { coat, holes, fits, bolts } = found;
  const { mm, seats } = ask;
  const built = use.how === 'built';
  const parts = { list: rows.map((r) => ({ no: r.no, name: r.name, id: r.id, places: r.places.map((p) => p.ids) })) };
  const fast = fastened(bolts, ids, parts, nameOf, mm);
  // 핀은 깎은 축일 수도 있어 칠하는 것으로 둔다
  const hardware = [...new Set(fast.items.flatMap((x) => (x.kind && x.kind !== 'pin' ? [x.seat] : [])))];
  const metal = new Set(hardware);
  const skipped = (seat: number): boolean => !(edits.parts.get(ids[seat]!) ?? (built || !metal.has(seat)));
  /** 자리와 면 → 묶음의 번호 */
  const groupOf = coat.bodies.map((b) => new Map(b.faces.flatMap((x, i) => x.fs.map((f) => [f, i] as const))));
  const scale = seats.map((s) => (s.matrix ? lenOf(s.matrix) : 1) * mm);

  // ── 나사가 물린 구멍(체결 부품 표의 답)과 볼트가 지나는 구멍 ──
  const tapped = new Set<string>();
  /** 형상의 구멍: 같은 부품 가운데 하나에라도 볼트가 물렸으면 나머지의 같은 구멍도 나사다 */
  const threaded = new Set<string>();
  const passed = new Set<string>();
  /** 물린 짝: 구멍의 자리 · 볼트의 자리 */
  const bitten = new Set<string>();
  const holeAt = (seat: number, list: readonly number[]): number => holes[seats[seat]!.shape]!.list.findIndex((h, i) => h.faces.some((f) => list.includes(f)) && !!holes[seats[seat]!.shape]!.plugs[i]);
  for (const j of fast.joints) {
    for (const p of j.passes) {
      const i = holeAt(p.seat, p.faces);
      const into = j.into.find((x) => x.seat === p.seat);
      if (into) bitten.add(`${p.seat} ${j.bolt.seat}`);
      if (i < 0) continue;
      (into?.how === 'tap' ? tapped : passed).add(`${p.seat}:${i}`);
      if (into?.how === 'tap') threaded.add(`s${seats[p.seat]!.shape}:${i}`);
    }
  }
  // ── 끼움 ──
  const fitted = new Map<string, { pin: number; d: number }>();
  const shafts: { seat: number; other: number; d: number; long: number; half: boolean; faces: number[]; at: V3; dir: V3 }[] = [];
  const gapList: { hole: string; pinSeat: number; holeSeat: number; d: number; now: number; fa: number[]; fb?: number[] }[] = [];
  /** 구멍으로 읽히지 않는 끼운 벽(반쪽 베어링 자리 · 옆이 트인 구멍) */
  const sides: { seat: number; other: number; faces: number[]; at: V3; dir: V3 }[] = [];
  let slots = 0;
  /** 끼운 장공: 자리와 벽의 첫 면마다 하나(핀이 여럿이어도) */
  const long = new Map<string, { seat: number; other: number; wall: SlotWall; at: V3; dir: V3 }>();
  for (const [no, f] of fits.list.entries()) {
    if (f.kind !== 'pin') continue;
    const now = (f.db - f.da) * mm;
    const i = holeAt(f.b, f.fb);
    const key = `${f.b}:${i}`;
    if (now > use.play + 1e-9 || bitten.has(`${f.b} ${f.a}`) || (passed.has(key) && metal.has(f.a)) || (metal.has(f.a) && metal.has(f.b))) continue;
    const wall = found.slots[no];
    if (wall) {
      const own = `${f.b}/${wall.faces[0]}`;
      if (!long.has(own)) long.set(own, { seat: f.b, other: f.a, wall, at: f.at.map((v) => v * mm) as V3, dir: f.dir });
    } else if (f.slot & 2) slots++;
    else if (i >= 0) fitted.set(key, { pin: f.a, d: f.db * mm });
    else sides.push({ seat: f.b, other: f.a, faces: f.fb, at: f.at.map((v) => v * mm) as V3, dir: f.dir });
    shafts.push({ seat: f.a, other: f.b, d: f.da * mm, long: f.len * mm, half: !!f.half, faces: f.fa, at: f.at.map((v) => v * mm) as V3, dir: f.dir });
    gapList.push({ hole: key, pinSeat: f.a, holeSeat: f.b, d: f.db * mm, now, fa: f.fa, ...(wall ? { fb: wall.faces } : {}) });
  }

  const masks: Mask[] = [];
  const plain: Plain[] = [];
  /** 자리 · 묶음 → 통째로 가리는 까닭 */
  const whole = new Map<string, Mask>();
  const deepHoles: { seat: number; groups: number[] }[] = [];
  const free = (x: CoatFace): number => (built ? Math.max(0, x.area - x.covers.reduce((n, c) => n + c.area, 0) - x.shut) : x.area);
  coat.bodies.forEach((b, seat) => {
    if (skipped(seat)) return;
    const { shape } = seats[seat]!;
    const { list, plugs } = holes[shape]!;
    const k = scale[seat]!;
    list.forEach((x, i) => {
      const plug = plugs[i];
      if (!plug) return;
      const key = `${seat}:${i}`;
      const groups = [...new Set(plug.faces.flatMap((f) => groupOf[seat]!.get(f) ?? []))];
      if (!groups.length) return;
      const [d, deep] = [x.d * k, plug.deep * k];
      const spot = seatPoint(seats[seat]!, x.mouths[0]!.at, x.out, mm);
      const own = `s${shape}:${i}`;
      const told = edits.tapped.has(own);
      const why: MaskWhy | null = threaded.has(own) || told ? 'thread' : fitted.has(key) ? 'fit' : null;
      // 조립한 뒤에 칠하면 무엇이든 끼운 구멍에는 마개를 꽂을 수 없다
      const shut = built && groups.some((g) => b.faces[g]!.covers.length > 0 || b.faces[g]!.shut > 0);
      const busy = built && (shut || tapped.has(key) || passed.has(key) || fitted.has(key));
      if (!x.through && deep > use.ratio * d && !shut) deepHoles.push({ seat, groups });
      if (busy) return;
      if (!why) {
        if (!passed.has(key)) plain.push({ key: own, seat, d, deep, through: x.through, ...spot, faces: plug.faces });
        return;
      }
      const m: Mask = { key: `h${key}`, why, seat, other: fitted.get(key)?.pin ?? null, area: groups.reduce((n, g) => n + free(b.faces[g]!), 0), edge: null, d, deep, through: x.through, told: told && !threaded.has(own), rough: false, on: use[why === 'fit' ? 'fit' : 'thread'] && !edits.off.has(`h${key}`), ...spot, faces: plug.faces };
      masks.push(m);
      for (const g of groups) whole.set(`${seat} ${g}`, m);
    });
  });

  // 끼운 장공의 벽: 핀이 미끄러지는 데라 벽을 통째로. 조립한 뒤에는 핀이 막고 있어 가릴 수 없다
  if (!built) for (const [own, { seat, other, wall, ...spot }] of long) {
    if (skipped(seat)) continue;
    const k = scale[seat]!;
    const groups = [...new Set(wall.faces.flatMap((f) => groupOf[seat]!.get(f) ?? []))].filter((g) => !whole.has(`${seat} ${g}`));
    const area = groups.reduce((n, g) => n + coat.bodies[seat]!.faces[g]!.area, 0);
    const key = `l${own}`;
    if (!(area > 0)) continue;
    const m: Mask = { key, why: 'slot', seat, other, area, edge: 2 * (2 * (wall.long - wall.wide) + Math.PI * wall.wide) * k, d: wall.wide * k, deep: wall.deep * k, long: wall.long * k, through: false, told: false, rough: false, on: use.fit && !edits.off.has(key), at: spot.at, out: spot.dir, faces: wall.faces };
    masks.push(m);
    for (const g of groups) whole.set(`${seat} ${g}`, m);
  }

  // ── 닿은 데마다의 가릴 자리(조립하기 앞에만) ──
  const partOf = new Map<Cover, Mask>();
  /** 닿지는 않는 끼운 축 → 그 면들의 묶음 */
  const loose = new Map<Mask, number[]>();
  if (!built)
    coat.bodies.forEach((b, seat) => {
      if (skipped(seat)) return;
      const round = new Map<string, Mask>();
      b.faces.forEach((x, g) => {
        for (const [n, c] of x.covers.entries()) {
          // 볼트보다 가늘게 그린 나사 구멍의 테두리는 자루에 덮인 것이 아니라 나사산이다
          if (whole.has(`${seat} ${g}`) || (c.kind === 'sunk' && bitten.has(`${seat} ${c.other}`))) continue;
          const bite = bitten.has(`${c.other} ${seat}`);
          const shaft = shafts.find((s) => s.seat === seat && s.other === c.other && x.fs.some((f) => s.faces.includes(f)));
          // 지나는 볼트의 자루가 구멍에 스친 것은 끼운 것이 아니다
          const why: MaskWhy = c.kind === 'flat' || c.kind === 'near' || c.kind === 'cone' ? 'touch' : bite ? 'screw' : shaft ? 'shaft' : 'touch';
          const key = `c${seat}/${c.other}/${why}${why === 'touch' ? `/${x.fs[0]}/${n}` : ''}`;
          const had = round.get(key);
          if (had) {
            had.area += c.area;
            had.edge = had.edge === null || !c.edge ? null : had.edge + c.edge;
            had.rough ||= !!c.rough;
            if (!had.faces.includes(x.fs[0]!)) had.faces.push(...x.fs);
            partOf.set(c, had);
            continue;
          }
          const m: Mask = { key, why, seat, other: c.other, area: c.area, edge: c.edge || null, d: null, deep: null, through: false, told: false, rough: !!c.rough, on: use[why === 'touch' ? 'touch' : why === 'screw' ? 'thread' : 'fit'] && !edits.off.has(key), at: c.at, out: c.out, faces: [...x.fs] };
          if (shaft && why === 'shaft') Object.assign(m, { d: shaft.d, deep: shaft.long });
          round.set(key, m);
          partOf.set(c, m);
          masks.push(m);
        }
      });
      // 틈이 있어 닿지는 않는 끼움: 함께 지나는 길이만큼
      for (const s of shafts) {
        const key = `c${seat}/${s.other}/shaft`;
        const wrap = Math.PI * s.d * s.long * (s.half ? 0.5 : 1);
        const had = round.get(key);
        // 한쪽만 틈 안에 든 것은 닿은 만큼이 아니라 함께 지나는 길이를 감싼다
        if (s.seat !== seat || (had && had.area >= 0.5 * wrap)) continue;
        if (had) {
          masks.splice(masks.indexOf(had), 1);
          for (const [c, m] of partOf) if (m === had) partOf.delete(c);
        }
        const groups = [...new Set(s.faces.flatMap((f) => groupOf[seat]!.get(f) ?? []))].filter((g) => !whole.has(`${seat} ${g}`));
        const area = groups.reduce((n, g) => n + b.faces[g]!.area, 0);
        if (!(area > 0)) continue;
        const m: Mask = { key, why: 'shaft', seat, other: s.other, area: Math.min(area, wrap), edge: s.half ? Math.PI * s.d + 2 * s.long : 2 * Math.PI * s.d, d: s.d, deep: s.long, through: false, told: false, rough: false, on: use.fit && !edits.off.has(key), at: s.at, out: s.dir, faces: s.faces };
        round.set(key, m);
        masks.push(m);
        loose.set(m, groups);
      }
      // 구멍으로 읽히지 않는 벽은 닿은 만큼이 없으면 그 벽을 통째로
      for (const w of sides) {
        if (w.seat !== seat || [...round.values()].some((m) => m.other === w.other && m.faces.some((f) => w.faces.includes(f)))) continue;
        const groups = [...new Set(w.faces.flatMap((f) => groupOf[seat]!.get(f) ?? []))].filter((g) => !whole.has(`${seat} ${g}`));
        const area = groups.reduce((n, g) => n + b.faces[g]!.area, 0);
        const key = `c${seat}/${w.other}/side`;
        if (!(area > 0)) continue;
        const m: Mask = { key, why: 'touch', seat, other: w.other, area, edge: null, d: null, deep: null, through: false, told: false, rough: false, on: use.touch && !edits.off.has(key), at: w.at, out: w.dir, faces: w.faces };
        round.set(key, m);
        masks.push(m);
        loose.set(m, groups);
      }
    });

  // ── 면마다 나누기 ──
  const looks: CoatTable['looks'] = [];
  const bodies = coat.bodies.map((b, seat): Split | null => {
    const out: Split = { paint: 0, mask: 0, block: 0 };
    const own: CoatTable['looks'][number] = [];
    looks.push(own);
    if (skipped(seat) && !built) {
      for (const x of b.faces) own.push({ fs: x.fs, all: null, cut: null });
      return null;
    }
    const hollow = new Set(b.hollow);
    const id = ids[seat]!;
    /** 닿지는 않는 끼운 축: 그 면들에서 뺄 넓이 */
    const spare = new Map<number, number>();
    if (!built) for (const [m, groups] of loose) if (m.seat === seat && m.on) {
      let left = m.area;
      for (const g of groups) {
        const take = Math.min(left, b.faces[g]!.area);
        spare.set(g, (spare.get(g) ?? 0) + take);
        left -= take;
      }
    }
    let [picked, gone] = [0, 0];
    const pickedFaces: number[] = [];
    b.faces.forEach((x, g) => {
      const covered = x.covers.reduce((n, c) => n + c.area, 0);
      const told = x.fs.map((f) => edits.faces.get(faceKey(use.how, id, seats[seat]!.shape, f))).find(Boolean);
      const m = whole.get(`${seat} ${g}`);
      if (hollow.has(x.fs[0]!)) {
        out.block += x.area;
        own.push({ fs: x.fs, all: 2, cut: null });
        return;
      }
      const block = built ? Math.min(x.area, covered + x.shut) : 0;
      const left = x.area - block;
      let mask = 0;
      let all: Look | null = null;
      if (skipped(seat)) {
        mask = left;
        gone += left;
        all = 1;
      } else if (told) {
        mask = told === 'mask' ? left : 0;
        if (told === 'mask') {
          picked += left;
          pickedFaces.push(...x.fs);
        }
        all = told === 'mask' ? 1 : 0;
      } else if (m) {
        mask = m.on ? left : 0;
        all = m.on ? 1 : 0;
      } else if (!built) mask = Math.min(left, x.covers.reduce((n, c) => n + (partOf.get(c)?.on ? c.area : 0), 0) + (spare.get(g) ?? 0));
      out.block += block;
      out.mask += mask;
      out.paint += left - mask;
      if (x.cut) {
        const of = (v: number): Look => (built ? (v ? 2 : (all ?? 0)) : (all ?? (v > 1 && partOf.get(x.covers[v - 2]!)?.on ? 1 : 0)));
        const states = Array.from(x.cut.state, of);
        own.push({ fs: x.fs, all: states.every((v) => v === states[0]) ? states[0]! : null, cut: states });
      } else own.push({ fs: x.fs, all: built && x.shut > 0 ? 2 : (all ?? (spare.has(g) ? 1 : 0)), cut: null });
    });
    const at = (f: number | undefined): { at: V3; out: V3 } => faceSpot(ask, seat, f ?? b.faces[0]?.fs[0] ?? 0);
    if (picked > 0) masks.push({ key: `p${seat}`, why: 'pick', seat, other: null, area: picked, edge: null, d: null, deep: null, through: false, told: true, rough: false, on: true, ...at(pickedFaces[0]), faces: pickedFaces });
    if (gone > 0) masks.push({ key: `n${seat}`, why: 'part', seat, other: null, area: gone, edge: null, d: null, deep: null, through: false, told: true, rough: false, on: true, ...at(undefined), faces: [] });
    return out;
  });
  /** 그 자리의 그 면들을 칠하는지 */
  const painted = (seat: number, fs: readonly number[]): boolean => {
    if (!bodies[seat]) return false;
    const g = groupOf[seat]!.get(fs[0]!);
    const look = g === undefined ? null : looks[seat]![g]!;
    return !!look && !built && !(look.all ?? 0) && !masks.some((m) => m.on && m.seat === seat && m.why === 'shaft' && m.faces.some((f) => fs.includes(f)));
  };
  const gaps = built ? [] : gapList.map((g): Gap => {
    const i = Number(g.hole.split(':')[1]);
    const plug = i >= 0 ? holes[seats[g.holeSeat]!.shape]!.plugs[i] : null;
    return { hole: g.holeSeat, pin: g.pinSeat, d: g.d, now: g.now, sides: (Number(!!(g.fb ?? plug) && painted(g.holeSeat, g.fb ?? plug!.faces)) + Number(painted(g.pinSeat, g.fa))) as Gap['sides'] };
  });
  const deep = { n: 0, area: 0 };
  for (const { seat, groups } of deepHoles) {
    if (whole.get(`${seat} ${groups[0]}`)?.on) continue;
    deep.n++;
    deep.area += groups.reduce((n, g) => n + free(coat.bodies[seat]!.faces[g]!), 0);
  }
  return { use: { ...use }, ids: [...ids], bodies, masks, plain, gaps, deep, looks, rooms: coat.rooms, hardware, slots: built ? 0 : slots, rough: coat.bodies.some((b) => b.faces.some((x) => x.covers.some((c) => c.rough))) };
}

/** 형상의 점과 방향 → 파일의 좌표(mm) */
function seatPoint({ matrix: M, origin: o = [0, 0, 0] }: CoatAsk['seats'][number], p: readonly number[], v: readonly number[], mm: number): { at: V3; out: V3 } {
  const q = p.map((x, k) => x + o[k]!);
  const at = (M ? [0, 1, 2].map((k) => M[k]! * q[0]! + M[k + 4]! * q[1]! + M[k + 8]! * q[2]! + M[k + 12]!) : q).map((x) => x * mm) as V3;
  const w = M ? [0, 1, 2].map((k) => M[k]! * v[0]! + M[k + 4]! * v[1]! + M[k + 8]! * v[2]!) : [...v];
  const l = lenOf(w) || 1;
  return { at, out: w.map((x) => x / l) as V3 };
}
/** 면 위의 한 점(가장 넓은 삼각형의 가운데)과 바깥쪽 */
function faceSpot(ask: CoatAsk, seat: number, f: number): { at: V3; out: V3 } {
  const s = ask.seats[seat]!;
  const { positions: P, indices: I, triStart } = ask.shapes[s.shape]!;
  let best = { size: -1, p: [0, 0, 0], n: [0, 0, 1] };
  for (let t = triStart[f]! * 3; t < triStart[f + 1]! * 3; t += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => { const v = (I ? I[t + k]! : t + k) * 3; return [P[v]!, P[v + 1]!, P[v + 2]!]; }) as [number[], number[], number[]];
    const [u, w] = [b, c].map((q) => q.map((v, k) => v - a[k]!)) as [number[], number[]];
    const n = [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!];
    if (lenOf(n) > best.size) best = { size: lenOf(n), p: [0, 1, 2].map((k) => (a[k]! + b[k]! + c[k]!) / 3), n };
  }
  return seatPoint(s, best.p, best.n, ask.mm);
}
// ───────────────────────── 줄로 묶기 ─────────────────────────

/** 부품 하나(부품표의 자리)의 세 넓이. 같은 것은 한 줄이다 */
export interface CoatRow extends Split {
  no: number | null;
  name: string;
  count: number;
  /** 조립하기 앞에 칠하지 않는 부품 */
  none: boolean;
  seats: number[][];
}
const near = (a: number, b: number): boolean => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b)) + 2e-4 * Math.min(1, Math.max(Math.abs(a), Math.abs(b)));
export function coatRows(t: CoatTable, rows: readonly KindRow[], nameOf: (id: string) => string): CoatRow[] {
  const seatOf = new Map(t.ids.map((id, i) => [id, i]));
  const out: CoatRow[] = [];
  const taken = new Set<number>();
  const add = (no: number | null, name: string, seats: number[], from: number): void => {
    const some = seats.map((s) => t.bodies[s] ?? null);
    const none = some.every((x) => !x);
    const sum = some.reduce<Split>((n, x) => (x ? { paint: n.paint + x.paint, mask: n.mask + x.mask, block: n.block + x.block } : n), { paint: 0, mask: 0, block: 0 });
    const had = out.slice(from).find((x) => x.none === none && x.seats[0]!.length === seats.length && (['paint', 'mask', 'block'] as const).every((k) => near(x[k], sum[k])));
    if (had) {
      had.count++;
      had.seats.push(seats);
    } else out.push({ no, name, count: 1, none, ...sum, seats: [seats] });
  };
  for (const r of rows) {
    const from = out.length;
    for (const p of r.places) {
      const own = p.ids.flatMap((id) => seatOf.get(id) ?? []).filter((s) => !taken.has(s));
      own.forEach((s) => taken.add(s));
      if (own.length) add(r.no, r.name || r.id, own, from);
    }
  }
  t.ids.forEach((id, s) => {
    if (!taken.has(s)) add(null, nameOf(id), [s], out.length);
  });
  return out;
}
/** 같은 가릴 데끼리의 줄 */
export interface MaskRow {
  no: number;
  why: MaskWhy;
  part: number | null;
  name: string;
  d: number | null;
  deep: number | null;
  long?: number;
  through: boolean;
  /** 하나의 넓이와 둘레 */
  area: number;
  edge: number | null;
  told: boolean;
  rough: boolean;
  on: boolean;
  list: Mask[];
}
/** 값이 거의 같은 것끼리: 차례로 늘어놓고 앞의 것과 바로 견준다(반올림한 글로 묶지 않는다) */
const alike = (a: number | null, b: number | null): boolean => (a === null || b === null ? a === b : Math.abs(a - b) <= 2e-3 + 1e-5 * Math.abs(a));
export interface Sides {
  /** 자리 → 부품표의 번호와 이름 */
  (seat: number): { no: number | null; name: string };
}
export function sideOf(t: Pick<CoatTable, 'ids'>, rows: readonly KindRow[], nameOf: (id: string) => string): Sides {
  const by = new Map(rows.flatMap((r) => r.places.flatMap((p) => p.ids.map((id) => [id, { no: r.no, name: r.name || r.id }] as const))));
  return (seat) => by.get(t.ids[seat]!) ?? { no: null, name: nameOf(t.ids[seat]!) };
}
const ORDER: readonly MaskWhy[] = ['thread', 'fit', 'slot', 'shaft', 'screw', 'touch', 'pick', 'part'];
export function maskRows(t: CoatTable, side: Sides): MaskRow[] {
  const sorted = [...t.masks].sort((p, q) => ORDER.indexOf(p.why) - ORDER.indexOf(q.why) || (side(p.seat).no ?? 1e9) - (side(q.seat).no ?? 1e9) || (p.d ?? 0) - (q.d ?? 0) || (p.deep ?? 0) - (q.deep ?? 0) || q.area - p.area);
  const out: MaskRow[] = [];
  for (const m of sorted) {
    const { no, name } = side(m.seat);
    const had = out.find((x) => x.why === m.why && x.part === no && x.name === name && x.on === m.on && x.told === m.told && x.through === m.through && alike(x.d, m.d) && alike(x.deep, m.deep) && alike(x.long ?? null, m.long ?? null) && Math.abs(x.area - m.area) <= 0.01 + 1e-3 * x.area && (x.edge === null) === (m.edge === null) && Math.abs((x.edge ?? 0) - (m.edge ?? 0)) <= 0.05 + 2e-3 * (x.edge ?? 0));
    if (had) {
      had.list.push(m);
      had.rough ||= m.rough;
    } else out.push({ no: 0, why: m.why, part: no, name, d: m.d, deep: m.deep, ...(m.long === undefined ? {} : { long: m.long }), through: m.through, area: m.area, edge: m.edge, told: m.told, rough: m.rough, on: m.on, list: [m] });
  }
  // 끄고 켜도 번호가 밀리지 않게 끈 것에도 준다
  out.forEach((x, i) => (x.no = i + 1));
  return out;
}
/** 같은 마개끼리: 지름과 깊이와 관통이 같으면 어느 부품의 것이든 하나 */
export interface PlugRow {
  d: number;
  deep: number;
  through: boolean;
  count: number;
}
export function plugRows(rows: readonly MaskRow[]): PlugRow[] {
  const out: PlugRow[] = [];
  for (const x of rows) {
    if (!x.on || (x.why !== 'thread' && x.why !== 'fit')) continue;
    const had = out.find((p) => alike(p.d, x.d) && alike(p.deep, x.deep) && p.through === x.through);
    if (had) had.count += x.list.length;
    else out.push({ d: x.d!, deep: x.deep!, through: x.through, count: x.list.length });
  }
  return out.sort((p, q) => p.d - q.d || p.deep - q.deep);
}
/** 나사인지 모르는 구멍들의 줄 */
export interface PlainRow {
  part: number | null;
  name: string;
  d: number;
  deep: number;
  through: boolean;
  /** 밑구멍의 지름이 맞는 나사(있으면) */
  tap: string | null;
  list: Plain[];
}
export function plainRows(t: CoatTable, side: Sides, inch: boolean): PlainRow[] {
  const out: PlainRow[] = [];
  for (const x of [...t.plain].sort((p, q) => (side(p.seat).no ?? 1e9) - (side(q.seat).no ?? 1e9) || p.d - q.d || p.deep - q.deep)) {
    const { no, name } = side(x.seat);
    const had = out.find((p) => p.part === no && p.name === name && p.through === x.through && alike(p.d, x.d) && alike(p.deep, x.deep));
    if (had) had.list.push(x);
    else {
      const [best] = threadsFor(x.d, inch);
      out.push({ part: no, name, d: x.d, deep: x.deep, through: x.through, tap: best && best.fit === 'core' ? best.t.label : null, list: [x] });
    }
  }
  return out;
}
export const total = (t: CoatTable): Split & { area: number } => {
  const s = t.bodies.reduce<Split>((n, x) => (x ? { paint: n.paint + x.paint, mask: n.mask + x.mask, block: n.block + x.block } : n), { paint: 0, mask: 0, block: 0 });
  return { ...s, area: s.paint + s.mask + s.block };
};
/** 칠한 뒤의 틈(지름의 차, mm): 칠하는 면마다 두께의 두 배씩 준다 */
export const after = (g: Gap, thick: number, sides: number = g.sides): number => g.now - (2 * sides * thick) / 1000;
/** 도막과 도료의 부피(mm³). 고형분을 모르면 마른 도막만 */
export function paintNeed(area: number, u: Pick<CoatUse, 'thick' | 'loss' | 'solid'>): { dry: number; wet: number | null } | null {
  if (u.thick === null) return null;
  const dry = (area * u.thick) / 1000 / (1 - u.loss / 100);
  return { dry, wet: u.solid === null ? null : dry / (u.solid / 100) };
}

// ───────────────────────── 말 ─────────────────────────

/** mm² · mm를 화면의 단위로 */
export const areaText = (f: Fmt, mm: number, v: number): string => f.area(Number((v / mm ** 2).toPrecision(9)));
export const longText = (f: Fmt, mm: number, v: number): string => f.len(Number((v / mm).toPrecision(9)));
export const HOW: Record<CoatHow, string> = { each: '조립하기 앞에 부품마다', built: '조립한 뒤에 한꺼번에' };
export const SPLIT = { paint: '칠할 넓이', mask: '가릴 넓이', block: '칠이 들어가지 않는 넓이' } as const;
export const COAT_LIMITS = [
  '스프레이가 닿는지, 도금 전류가 가는지는 보지 않습니다. 넓이는 형상의 겉에서만 셈합니다.',
  '나사 구멍인지는 볼트가 물린 것으로만 압니다. 볼트를 숨겼거나 넣지 않은 구멍은 「나사인지 모르는 구멍」에서 정하십시오.',
  '마개와 테이프의 규격은 말하지 않습니다. 구멍의 지름과 깊이, 면의 넓이와 둘레입니다.',
] as const;
/** 3D에 겹친 것과 견적에 넘기는 값(doc.ts StepDoc.coat) */
export interface CoatMarks {
  readonly tagged: boolean;
  marks(v: Viewer3d): Annotation3d[];
  /** 부품표의 번호마다 하나의 칠할 넓이(장면 단위²). 켜지 않았거나 답이 없으면 null */
  painted(): ReadonlyMap<number, number> | null;
}
