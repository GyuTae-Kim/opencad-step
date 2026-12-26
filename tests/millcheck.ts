/**
 * 604차: 깎기 표(src/app/mill.ts)를 답을 아는 합성 부품으로 견주는 도우미(실제 CAD 파일 아님). 덩어리를 위 · 아래에서 판 포켓(섬 · 바닥의 둥글림 · 관통까지)으로 지은 STEP을 앱의 길로 다시 읽어 재고, 잰 것을 한 줄 글로 적는다.
 * 답은 부르는 쪽이 지은 치수에서 바로 셈한다
 */
import { shapeOfMesh } from '../src/app/millask';
import { type MillAsk, type MillItem, type MillResult, readMill } from '../src/app/mill';
import { type Loaded, load, type Moved } from './centercheck';
import { n4 } from './fitcheck';
import { type Seg, rev } from './solids';

/** 덩어리에 판 것 하나. loop는 위에서 본 반시계 길(아래에서 판 것도 위에서 본 길로) */
export interface Cut {
  loop: Seg[];
  /** 깊이. 없으면 관통 */
  deep?: number;
  /** 아래에서 */
  under?: true;
  /** 바깥 길의 이 곧은 변에서 안으로: loop는 변의 시작에서 변을 따라 잰 것과 높이. thru면 맞은편의 이 변까지 뚫는다(두 변은 나란하고 사이가 far) */
  side?: number;
  thru?: { side: number; far: number };
  /** 바닥 모서리의 둥글림(길은 네모나 모를 둥글린 네모여야 한다) */
  round?: { r: number; low: Seg[] };
  /** 바닥에서 여는 면까지 서는 섬(반시계) */
  islands?: Seg[][];
}
type Edges = [edge: number, same: boolean][];
/** 바깥 길 outer(반시계)를 z = 0 ~ h로 세운 덩어리에서 cuts를 판 닫힌 입체 */
export function milled(w: Moved, outer: Seg[], h: number, cuts: readonly Cut[] = []): number {
  const faces: number[] = [];
  const ring = (L: readonly Seg[], z: number): { V: number[]; E: Edges } => {
    const V = L.map(({ p }) => w.vertex([...p, z]));
    return { V, E: L.map(({ p, arc }, i) => {
      const j = (i + 1) % L.length;
      if (!arc) return [w.edge(V[i]!, V[j]!, w.line([...p, z], [...L[j]!.p, z])), true];
      return [w.edge(V[arc[2] ? i : j]!, V[arc[2] ? j : i]!, w.circle([arc[0], arc[1], z], Math.hypot(p[0] - arc[0], p[1] - arc[1]))), arc[2]];
    }) };
  };
  const bound = (E: Edges, along: boolean, outerOne: boolean): number => w.bound(w.loop((along ? E : [...E].reverse()).map(([e, s]) => w.oe(e, s === along))), outerOne);
  /** 살을 왼쪽에 둔 길을 따라 선 벽 */
  const walls = (L: readonly Seg[], lo: number, hi: number, B: ReturnType<typeof ring>, T: ReturnType<typeof ring>, more?: ReadonlyMap<number, number[]>): void => {
    const up = L.map(({ p }, i) => w.edge(B.V[i]!, T.V[i]!, w.line([...p, lo], [...p, hi])));
    L.forEach(({ p, arc }, i) => {
      const j = (i + 1) % L.length;
      const q = L[j]!.p;
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const surf = arc ? w.add('CYLINDRICAL_SURFACE', `'',#${w.ax2([arc[0], arc[1], 0])},${Math.hypot(p[0] - arc[0], p[1] - arc[1])}`) : w.plane([...p, lo], [(q[1] - p[1]) / l, -(q[0] - p[0]) / l, 0], [0, 0, 1]);
      const [[eb, sb], [et, st]] = [B.E[i]!, T.E[i]!];
      faces.push(w.face([w.bound(w.loop([w.oe(eb, sb), w.oe(up[j]!, true), w.oe(et, !st), w.oe(up[i]!, false)])), ...(more?.get(i) ?? [])], surf, arc ? arc[2] : true));
    });
  };
  const [bot, top] = [ring(outer, 0), ring(outer, h)];
  const doors = new Map<number, number[]>();
  const door = (i: number, b: number): void => void doors.set(i, [...(doors.get(i) ?? []), b]);
  /** 바깥 길의 i째 변에 틀을 세운다: x는 변을 따라, y는 위로, z = h가 그 벽이고 밖이 +z */
  const stand = (i: number): void => {
    const [p, q] = [outer[i]!.p, outer[(i + 1) % outer.length]!.p];
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const t = [(q[0] - p[0]) / l, (q[1] - p[1]) / l] as const;
    const m = w.m;
    w.o = w.seat([p[0] - t[1] * h, p[1] + t[0] * h, 0]) as typeof w.o;
    w.m = m.map(([x, y, z]) => [x * t[0] + y * t[1], z, x * t[1] - y * t[0]]) as typeof w.m;
  };
  const lids: { up: number[]; down: number[] } = { up: [bound(top.E, true, true)], down: [bound(bot.E, false, true)] };
  for (const { loop, deep, under, round, islands = [], side, thru } of cuts) {
    if (thru) {
      // 바깥 변에 세운 틀에서 맞은편까지 뚫은 창
      const [m, o] = [w.m, w.o];
      stand(side!);
      const L = rev(loop);
      const [B, T] = [ring(L, h - thru.far), ring(L, h)];
      walls(L, h - thru.far, h, B, T);
      door(side!, bound(T.E, true, false));
      door(thru.side, bound(B.E, false, false));
      [w.m, w.o] = [m, o];
      continue;
    }
    if (deep === undefined) {
      const L = rev(loop);
      const [B, T] = [ring(L, 0), ring(L, h)];
      walls(L, 0, h, B, T);
      lids.up.push(bound(T.E, true, false));
      lids.down.push(bound(B.E, false, false));
      continue;
    }
    // 아래에서 판 것은 x축 둘레로 반 바퀴 돌려 위에서 판 것으로
    const [m, o] = [w.m, w.o];
    const turn = (s: Seg[]): Seg[] => (under ? rev(s.map(({ p, arc }): Seg => ({ p: [p[0], -p[1]], ...(arc ? { arc: [arc[0], -arc[1], !arc[2]] } : {}) }))) : s);
    if (under) {
      w.o = w.seat([0, 0, h]) as typeof w.o;
      w.m = m.map(([x, y, z]) => [x, -y, -z]) as typeof w.m;
    }
    if (side !== undefined) stand(side);
    const L = rev(turn(loop));
    const [T, z] = [ring(L, h), h - deep];
    const low = round ? rev(turn(round.low)) : L;
    const B = ring(low, z);
    if (round) {
      const M = ring(L, z + round.r);
      walls(L, z + round.r, h, M, T);
      const bow = L.map(({ p }, i) => {
        const q = low[i]!.p;
        const n = [(p[0] - q[0]) / round.r, (p[1] - q[1]) / round.r];
        // 바닥의 점에서 벽의 점으로 오르는 사분원
        return w.edge(B.V[i]!, M.V[i]!, w.circle([...q, z + round.r], round.r, [n[1]!, -n[0]!, 0], [0, 0, -1]));
      });
      L.forEach(({ p, arc }, i) => {
        const j = (i + 1) % L.length;
        const q = L[j]!.p;
        const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
        const surf = arc
          ? w.add('TOROIDAL_SURFACE', `'',#${w.ax2([arc[0], arc[1], z + round.r])},${Math.hypot(p[0] - arc[0], p[1] - arc[1]) - round.r},${round.r}`)
          : w.add('CYLINDRICAL_SURFACE', `'',#${w.ax2([...low[i]!.p, z + round.r], [(q[0] - p[0]) / l, (q[1] - p[1]) / l, 0], [0, 0, 1])},${round.r}`);
        const [[eb, sb], [em, sm]] = [B.E[i]!, M.E[i]!];
        faces.push(w.face([w.bound(w.loop([w.oe(eb, sb), w.oe(bow[j]!, true), w.oe(em, !sm), w.oe(bow[i]!, false)]))], surf, false));
      });
    } else walls(L, z, h, B, T);
    const floor = [bound(B.E, false, true)];
    for (const s of islands) {
      const I = turn(s);
      const [IB, IT] = [ring(I, z), ring(I, h)];
      walls(I, z, h, IB, IT);
      floor.push(bound(IB.E, false, false));
      faces.push(w.face([bound(IT.E, true, true)], w.plane([0, 0, h])));
    }
    faces.push(w.face(floor, w.plane([0, 0, z])));
    if (side === undefined) lids[under ? 'down' : 'up'].push(bound(T.E, true, false));
    else door(side, bound(T.E, true, false));
    [w.m, w.o] = [m, o];
  }
  walls(outer, 0, h, bot, top, doors);
  faces.push(w.face(lids.down, w.plane([0, 0, 0], [0, 0, -1])), w.face(lids.up, w.plane([0, 0, h])));
  return w.solid(faces, '');
}
/** 가운데 (x, y), 크기 a × b, 모의 반지름 r인 네모(반시계). r이 0이면 각진 것 */
export function boxed(x: number, y: number, a: number, b: number, r = 0): Seg[] {
  const [x0, x1, y0, y1] = [x - a / 2, x + a / 2, y - b / 2, y + b / 2];
  if (!r) return [{ p: [x0, y0] }, { p: [x1, y0] }, { p: [x1, y1] }, { p: [x0, y1] }];
  return [{ p: [x0 + r, y0] }, { p: [x1 - r, y0], arc: [x1 - r, y0 + r, true] }, { p: [x1, y0 + r] }, { p: [x1, y1 - r], arc: [x1 - r, y1 - r, true] }, { p: [x1 - r, y1] }, { p: [x0 + r, y1], arc: [x0 + r, y1 - r, true] }, { p: [x0, y1 - r] }, { p: [x0, y0 + r], arc: [x0 + r, y0 + r, true] }];
}
/** 바닥의 둥글림 q가 있는 네모 포켓 */
export const bowl = (x: number, y: number, a: number, b: number, r: number, q: number, deep: number): Cut => ({ loop: boxed(x, y, a, b, r), deep, round: { r: q, low: boxed(x, y, a - 2 * q, b - 2 * q, r - q) } });
/** 둥근 구멍(반원 둘) */
export const round = (x: number, y: number, r: number): Seg[] => [{ p: [x + r, y], arc: [x, y, true] }, { p: [x - r, y], arc: [x, y, true] }];

/** 첫 바디를 잰다 */
export const millsOf = (d: Pick<Loaded, 'scene' | 'faces' | 'edges'>, mm = 1, ask: MillAsk = { reach: null }): MillResult | null => {
  const s = shapeOfMesh(d.scene.meshes[0]!, d.faces, d.edges);
  return s && readMill(structuredClone(s), mm, ask);
};
export const millOne = (make: (w: Moved) => number, w: Moved, mm = 1, ask?: MillAsk): MillResult => {
  w.product('부품', [make(w)], w.context(mm === 1 ? 'mm' : 'inch'));
  return millsOf(load(w), mm, ask)!;
};
/** 방향의 글: +Z, −X, 기운 것은 (0.5, 0, 0.866) */
export const wayText = (d: readonly number[]): string => {
  const k = d.findIndex((v) => Math.abs(v) > 1 - 1e-6);
  return k < 0 ? `(${d.map((v) => n4(Number(v.toFixed(3)))).join(',')})` : `${d[k]! < 0 ? '-' : '+'}${'XYZ'[k]}`;
};
const NAMES: Record<MillItem['what'], string> = { corner: '모서리R', sharp: '날카로움', slot: '홈', wall: '벽', floor: '바닥R', hole: '구멍', base: '얇은 바닥' };
const n2 = (v: number): string => n4(Number(v.toFixed(2)));
export const itemText = (i: MillItem, r: MillResult): string =>
  [
    `${NAMES[i.what]}${i.what === 'sharp' ? '' : n2(i.size)}`, `깊이${n2(i.deep)}`, i.dir < 0 ? '방향 없음' : wayText(r.dirs[i.dir]!.d),
    ...(i.through ? ['관통'] : []), ...(i.flat ? ['평평'] : []), ...(i.slant === undefined ? [] : [`기움${Number.isNaN(i.slant) ? '굽음' : n2(i.slant)}`]), ...(i.near === undefined ? [] : [`살${n2(i.near)}`]),
  ].join(' ');
/** 한 부품의 답: 방향들(차례와 상관없이) · 닿지 않는 면의 수와 넓이 · 치수들(같은 것은 ×수) */
export function millText(r: MillResult): string {
  const many = new Map<string, number>();
  for (const i of r.items) many.set(itemText(i, r), (many.get(itemText(i, r)) ?? 0) + 1);
  return [
    ...(r.turn ? [`축 ${n2(r.turn.d)}×${n2(r.turn.long)}`] : []),
    `방향 ${r.dirs.map((d) => wayText(d.d)).sort().join(' ') || '없음'}`,
    ...(r.hidden.length ? [`숨음 ${r.hidden.length} ${n2(r.hidden.reduce((n, h) => n + h.area, 0))}`] : []),
    ...(r.tilted ? [`기울임 ${r.tilted}`] : []),
    ...[...many].map(([t, n]) => `${t}${n > 1 ? ` ×${n}` : ''}`).sort(),
  ].join(' | ');
}
