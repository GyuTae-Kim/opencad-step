/**
 * 부품 번호를 가리킬 자리(579차 — 순수, DOM 없음. 투영도 워커 조각): 부품 종류마다 그림 하나와, 그 그림에서 그 부품이 맨 앞에 보이는 점들을 고른다. 지시선은 그 점들 가운데 하나에서 끝난다(partsheet.ts).
 *
 * - 그림마다 칸(긴 쪽 768개)으로 나눠 칸의 가운데에 어느 부품이 보이는지 적는다. 놓인 자리 하나가 가장 넓게 보이는 그림을 고르고, 같으면 앞의 그림이다(앞 · 위 · 오른쪽 차례)
 * - 점은 그 부품이 보이는 데의 안쪽이다: 다른 부품이나 보이는 선에서 되도록 떨어진 칸 가운데, 열여섯 방향으로 가장 바깥의 것들과 가장 넓은 데의 것. 같은 부품이 여러 자리에 있으면 그 가운데 어느 자리든 된다
 *   (가장 넓게 보이는 자리의 반만큼은 보이는 것만)
 * - 칸은 화면 삼각형으로 어림한 것이라, 점마다 면의 식으로 다시 보아(project.ts sure) 다른 부품이 앞에 있을 수 있는 것은 버린다. 남는 점이 없으면 다음 그림을 본다
 * - 그림에서 보이지 않거나 실금만큼만 보이는 부품은 함께 넣은 단면도에서 찾는다. 칸에 걸리지 않게 얇은 것은 잘린 윤곽이나 제 상자를 따로 나눠 본다. 거기에도 없으면 번호를 놓지 않는다
 *
 * 585차: 조립 차례의 쪽(few)은 이번에 끼울 것만 가리키므로 그 부품들이 놓인 창만 셈한다. 부품이 덮은 칸의 답은 그 둘레 한 칸까지만 보면 정해진다: 끝의 칸은 어디서 돌아온 거리보다도 가깝다(half)
 *
 * 일의 양: 그림마다 (삼각형이 지나는 칸 + 칸의 수)이고, 칸에 걸리지 않은 얇은 부품만 제 상자를 따로 나눠 본다
 */
import type { Band } from './cutbend';
import { trail } from './holesheet';
import type { P2, Seg } from './outline';
import type { Front } from './project';

/** 그림 하나: 상자, 보이는 선(자른 윤곽까지), 셈한 눈들(꺾은 단면과 반단면은 둘 이상이고 band가 맡은 구간이다) */
export interface Scene {
  box: readonly number[];
  lines: readonly Seg[];
  eyes: readonly { front: Front; band?: Band }[];
}
/** 번호 하나를 가리킬 자리: 몇째 그림인지, 점들(그림의 좌표)과 그 둘레에 다른 것이 없는 거리 */
export interface Spot {
  view: number;
  at: { p: P2; clear: number }[];
}

/** 긴 쪽과 짧은 쪽의 칸 수 */
const FINE = 768;
const LEAST = 64;
/** 보이는 선에서 이만큼(칸)은 떨어진 데가 있어야 제대로 보이는 것이다 */
const PLAIN = 2;
/** 점이 선에서 떨어질 거리: 그 부품이 보이는 가장 넓은 데의 이 몫, 많아야 그림의 이 몫 */
const INNER = 0.6;
const ENOUGH = 0.025;
/** 이 몫보다 좁게 보이는 자리는 쓰지 않는다 */
const SHARE = 0.5;
/** 넓이가 이 몫 안에서 같으면 앞의 그림 */
const TIE = 0.98;
const WAYS = 16;
const WAY = /* @__PURE__ */ Array.from({ length: WAYS }, (_, k): P2 => [Math.cos((k * 2 * Math.PI) / WAYS), Math.sin((k * 2 * Math.PI) / WAYS)]);
/** 얇은 부품 하나의 상자를 나누는 칸 */
const NARROW = 24;
/** 고른 점이 모두 버려졌을 때 다시 볼 칸의 수 */
const RETRY = 256;

/** 그림 하나에서 부품 종류마다 */
interface Seen {
  area: number;
  clear: number;
  /** 놓아 볼 칸들 */
  cells: number[];
}
interface Survey {
  nx: number;
  ny: number;
  dx: number;
  dy: number;
  seen: Map<number, Seen>;
  grids: Grid[];
}
/** 셈한 창 하나: 온 그림의 칸 (i0, j0)부터 w × h칸. own은 부품, z는 그 깊이, who는 놓인 자리, room은 둘레에 다른 것이 없는 거리 */
interface Grid {
  i0: number;
  j0: number;
  w: number;
  h: number;
  own: Int32Array;
  z: Float64Array;
  who: Int32Array;
  room: Float32Array;
}

/** 부품 종류마다의 자리(없으면 null). kinds는 종류마다 놓인 자리들의 부품 번호, base는 자르지 않은 그림(또는 단면도 하나)의 수 */
export function findSpots(scenes: readonly (Scene | null)[], base: number, kinds: readonly (readonly (readonly number[])[])[], total: number, few = false): (Spot | null)[] {
  /** 부품 → 놓인 자리, 놓인 자리 → 종류 */
  const place = new Int32Array(total).fill(-1);
  const kindOf: number[] = [];
  kinds.forEach((places, k) => {
    for (const ids of places) {
      for (const id of ids) place[id] = kindOf.length;
      kindOf.push(k);
    }
  });
  const surveys = scenes.map((s) => s && survey(s, place, kindOf, few));
  const eyeAt = (s: Scene, [x, y]: P2): Front => (s.eyes.find(({ band }) => !band || ((band.k ? y : x) >= band.lo && (band.k ? y : x) < band.hi)) ?? s.eyes[0]!).front;
  return kinds.map((places, k) => {
    /** 본 그림들: 제대로 보이는 그림, 단면도, 겨우 보이는 그림, 단면도 */
    const list = surveys.flatMap((v, view) => {
      const seen = v?.seen.get(k);
      return seen ? [{ view, seen, rank: (view < base ? 0 : 1) + (seen.clear >= PLAIN * Math.min(v!.dx, v!.dy) ? 0 : 2) }] : [];
    });
    while (list.length) {
      const rank = list.reduce((m, x) => Math.min(m, x.rank), 9);
      const most = list.reduce((m, x) => (x.rank === rank ? Math.max(m, x.seen.area) : m), 0);
      const i = list.findIndex((x) => x.rank === rank && x.seen.area >= most * TIE);
      const [{ view, seen }] = list.splice(i, 1) as [(typeof list)[number]];
      const v = surveys[view]!;
      const s = scenes[view]!;
      const sure = (cells: readonly number[]): Spot['at'] =>
        cells.flatMap((c) => {
          const [i, j] = [c % v.nx, Math.floor(c / v.nx)];
          const g = v.grids.find((x) => i >= x.i0 && i < x.i0 + x.w && j >= x.j0 && j < x.j0 + x.h)!;
          const q = (j - g.j0) * g.w + i - g.i0;
          const p: P2 = [s.box[0]! + (i + 0.5) * v.dx, s.box[1]! + (j + 0.5) * v.dy];
          return eyeAt(s, p).sure(p[0], p[1], g.own[q]!, g.z[q]!) ? [{ p, clear: g.room[q]! }] : [];
        });
      let at = sure(seen.cells);
      if (!at.length) {
        // 다른 부품의 면과 꼭 겹친 데(파고든 부품들)만 골랐으면, 보이는 데 전체에서 고르게
        const all = v.grids.flatMap(({ i0, j0, w, who }) => Array.from(who.keys()).filter((c) => who[c]! >= 0 && kindOf[who[c]!] === k).map((c) => (j0 + Math.floor(c / w)) * v.nx + i0 + (c % w))).sort((a, b) => a - b);
        at = sure(all.filter((_, i) => i % Math.ceil(all.length / RETRY) === 0));
      }
      if (at.length) return { view, at };
    }
    // 칸 사이로 빠진 얇은 부품: 단면도에서는 잘린 윤곽의 안에서
    for (const [view, s] of scenes.entries()) {
      const at = (s?.eyes ?? []).flatMap(({ front, band }) => places.flatMap((l) => l.flatMap((id) => front.slice(id).filter(({ p }) => (!band || (p[band.k] >= band.lo && p[band.k] < band.hi)) && front.sure(p[0], p[1], id, 0)))));
      if (!at.length) continue;
      const most = at.reduce((m, x) => Math.max(m, x.clear), 0);
      return { view, at: at.filter((x) => x.clear >= SHARE * most).filter((_, i, l) => i % Math.ceil(l.length / WAYS) === 0) };
    }
    // 그림에서는 제 상자를 나눠 본다. 칸 셋보다 넓은데 한 칸도 보이지 않은 것은 가려진 것이다
    for (const [view, s] of scenes.entries()) {
      const v = surveys[view];
      if (!s || !v) continue;
      for (const id of places.flat())
        for (const { front, band } of s.eyes) {
          const b = front.reach(id);
          if (!b || (b[2] - b[0] > 3 * v.dx && b[3] - b[1] > 3 * v.dy)) continue;
          if (band) [b[band.k], b[band.k + 2]] = [Math.max(b[band.k]!, band.lo), Math.min(b[band.k + 2]!, band.hi)];
          const [dx, dy] = [(b[2] - b[0]) / NARROW, (b[3] - b[1]) / NARROW];
          if (!(dx > 0 && dy > 0)) continue;
          const { own, z } = front.scan(b, NARROW, NARROW);
          /** 상자의 끝에서 떨어진 정도(반이 가운데): 끝은 이웃 부품과 붙어 있다 */
          const depth = (c: number): number => Math.min(...[(c % NARROW) + 0.5, Math.floor(c / NARROW) + 0.5].map((q) => Math.min(q, NARROW - q)));
          const hits = Array.from(own.keys()).filter((c) => own[c] === id);
          const inner = INNER * hits.reduce((m, c) => Math.max(m, depth(c)), 0);
          const some = hits.filter((c) => depth(c) >= inner);
          const at = some.filter((_, i) => i % Math.ceil(some.length / WAYS) === 0).flatMap((c): Spot['at'] => {
            const p: P2 = [b[0] + ((c % NARROW) + 0.5) * dx, b[1] + (Math.floor(c / NARROW) + 0.5) * dy];
            return front.sure(p[0], p[1], id, z[c]!) ? [{ p, clear: Math.min(dx, dy) }] : [];
          });
          if (at.length) return { view, at };
        }
    }
    return null;
  });
}

/** 그림을 칸으로 나눠 종류마다 가장 넓게 보이는 자리의 넓이와, 가리켜 볼 칸들을 고른다. few면 부품이 놓인 창들만 셈한다 */
function survey({ box, lines, eyes }: Scene, place: Int32Array, kindOf: readonly number[], few: boolean): Survey | null {
  const [w, h] = [box[2]! - box[0]!, box[3]! - box[1]!];
  if (!(w > 0 && h > 0 && eyes.length)) return null;
  const long = Math.max(w, h);
  const [nx, ny] = [w, h].map((v) => Math.max(LEAST, Math.ceil((v / long) * FINE))) as [number, number];
  const [dx, dy] = [w / nx, h / ny];
  const [half, diag] = [Math.min(dx, dy) / 2, Math.hypot(dx, dy)];
  /** 보이는 선들을 칸의 좌표로 나눈 점들과 그 상자 */
  const paths = lines.map((s) => {
    const at = trail(s, long / FINE).map((p): P2 => [(p[0] - box[0]!) / dx, (p[1] - box[1]!) / dy]);
    return { at, box: at.reduce((b, [x, y]) => [Math.min(b[0]!, x), Math.min(b[1]!, y), Math.max(b[2]!, x), Math.max(b[3]!, y)], [Infinity, Infinity, -Infinity, -Infinity]) };
  });
  const parts = Array.from(place.keys()).filter((id) => place[id]! >= 0);
  const wins = few ? windows(parts.flatMap((id) => {
    const b = eyes[0]!.front.reach(id);
    // 부품이 덮는 칸들과 그 둘레 한 칸
    return b ? [[0, 1, 2, 3].map((k) => (k < 2 ? Math.max(0, Math.floor((b[k]! - box[k]!) / [dx, dy][k]! - 0.5) - 1) : Math.min([nx, ny][k - 2]!, Math.ceil((b[k]! - box[k - 2]!) / [dx, dy][k - 2]! - 0.5) + 2)))] : [];
  }), nx * ny) : null;
  const grids = (wins ?? [[0, 0, nx, ny]]).map(([i0, j0, i1, j1]): Grid => {
    const [first, ...rest] = eyes.map(({ front, band }) => ({ ...front.scan(box, nx, ny, [i0!, j0!, i1!, j1!]), band }));
    const { own, z } = first!;
    /** 어느 눈이 맡은 칸인지: 맡은 구간이 갈리는 데는 경계다 */
    const eye = new Uint8Array(own.length);
    if (first!.band)
      for (let c = 0; c < own.length; c++) {
        const v = first!.band.k ? box[1]! + (Math.floor(c / nx) + 0.5) * dy : box[0]! + ((c % nx) + 0.5) * dx;
        rest.forEach((r, i) => {
          if (v >= r.band!.lo && v < r.band!.hi) [own[c], z[c], eye[c]] = [r.own[c]!, r.z[c]!, i + 1];
        });
      }
    const who = own.map((id) => (id < 0 ? -1 : place[id]!));
    return { i0: i0!, j0: j0!, w: i1! - i0!, h: j1! - j0!, own, z, who, room: roomOf(who, eye, [i0!, j0!, i1!, j1!]) };
  });
  // ── 다른 부품이나 보이는 선까지의 거리 ──
  function roomOf(who: Int32Array, eye: Uint8Array, [i0, j0, i1, j1]: readonly [number, number, number, number]): Float32Array {
    const [w, h] = [i1 - i0, j1 - j0];
    const room = new Float32Array(w * h).fill(Infinity);
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const c = j * w + i;
        const p = who[c];
        // 창의 끝은 그림의 끝이 아니다: 그 너머는 보지 않는다
        if (i ? p !== who[c - 1] || eye[c] !== eye[c - 1] : !i0) room[c] = half;
        else if (j ? p !== who[c - w] || eye[c] !== eye[c - w] : !j0) room[c] = half;
        else if (i < w - 1 ? p !== who[c + 1] : i1 === nx) room[c] = half;
        else if (j < h - 1 ? p !== who[c + w] : j1 === ny) room[c] = half;
      }
    for (const pts of paths) {
      if (pts.box[2]! < i0 || pts.box[0]! > i1 || pts.box[3]! < j0 || pts.box[1]! > j1) continue;
      for (let q = 1; q < pts.at.length; q++) {
        const [a, b] = [pts.at[q - 1]!, pts.at[q]!];
        const n = Math.max(1, Math.ceil(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])) * 2));
        for (let k = 0; k <= n; k++) {
          const i = Math.floor(a[0] + ((b[0] - a[0]) * k) / n);
          const j = Math.floor(a[1] + ((b[1] - a[1]) * k) / n);
          if (i >= i0 && j >= j0 && i < i1 && j < j1) room[(j - j0) * w + i - i0] = 0;
        }
      }
    }
    const relax = (c: number, o: number, d: number): void => {
      if (room[o]! + d < room[c]!) room[c] = room[o]! + d;
    };
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const c = j * w + i;
        if (i) relax(c, c - 1, dx);
        if (j) relax(c, c - w, dy);
        if (i && j) relax(c, c - w - 1, diag);
        if (j && i < w - 1) relax(c, c - w + 1, diag);
      }
    for (let j = h - 1; j >= 0; j--)
      for (let i = w - 1; i >= 0; i--) {
        const c = j * w + i;
        if (i < w - 1) relax(c, c + 1, dx);
        if (j < h - 1) relax(c, c + w, dy);
        if (i < w - 1 && j < h - 1) relax(c, c + w + 1, diag);
        if (j < h - 1 && i) relax(c, c + w - 1, diag);
      }
    return room;
  }
  // ── 종류마다 ──
  const count = new Uint32Array(kindOf.length);
  for (const { who } of grids) for (const p of who) if (p >= 0) count[p]!++;
  const seen = new Map<number, Seen>();
  count.forEach((n, p) => {
    if (!n) return;
    const k = kindOf[p]!;
    const had = seen.get(k);
    if (had) had.area = Math.max(had.area, n * dx * dy);
    else seen.set(k, { area: n * dx * dy, clear: 0, cells: [] });
  });
  /** 놓인 자리마다 그 종류(좁게 보이는 자리면 null) */
  const useful = kindOf.map((k, p) => {
    const s = seen.get(k);
    return s && count[p]! * dx * dy >= SHARE * s.area ? s : null;
  });
  const far = new Map<Seen, Float64Array>();
  for (const s of seen.values()) {
    s.cells = new Array<number>(WAYS + 1).fill(-1);
    far.set(s, new Float64Array(WAYS).fill(-Infinity));
  }
  // 창이 여럿이어도 고르는 칸은 온 그림을 왼쪽 아래부터 훑은 것과 같다: 값이 같으면 앞의 칸
  for (const { i0, j0, w, who, room } of grids)
    for (let c = 0; c < who.length; c++) {
      const s = who[c]! < 0 ? null : useful[who[c]!]!;
      if (!s || room[c]! < s.clear) continue;
      const at = (j0 + Math.floor(c / w)) * nx + i0 + (c % w);
      if (room[c]! > s.clear || s.cells[WAYS]! < 0 || at < s.cells[WAYS]!) [s.clear, s.cells[WAYS]] = [room[c]!, at];
    }
  const reach = (s: Seen, i: number, j: number): void => {
    const best = far.get(s)!;
    const at = j * nx + i;
    for (let k = 0; k < WAYS; k++) {
      const v = i * dx * WAY[k]![0] + j * dy * WAY[k]![1];
      if (v > best[k]! || (v === best[k]! && at < s.cells[k]!)) [best[k], s.cells[k]] = [v, at];
    }
  };
  // 가로로 이어진 칸들 가운데 어느 방향으로든 가장 먼 것은 두 끝의 하나다
  for (const { i0, j0, w, h, who, room } of grids) {
    /** 안쪽인 칸이면 그 종류 */
    const inner = (c: number): Seen | null => {
      const s = who[c]! < 0 ? null : useful[who[c]!]!;
      return s && room[c]! >= Math.min(INNER * s.clear, ENOUGH * long) ? s : null;
    };
    for (let j = 0; j < h; j++) {
      let was: Seen | null = null;
      for (let i = 0; i <= w; i++) {
        const s = i < w ? inner(j * w + i) : null;
        if (s === was) continue;
        if (was) reach(was, i0 + i - 1, j0 + j);
        if (s) reach(s, i0 + i, j0 + j);
        was = s;
      }
    }
  }
  for (const s of seen.values()) s.cells = [...new Set(s.cells)].filter((c) => c >= 0);
  return { nx, ny, dx, dy, seen, grids };
}
/** 겹치거나 맞닿은 창을 하나로 이은 것. 모두 더한 넓이가 그림의 반을 넘으면 나눠 볼 것이 없다(null) */
function windows(list: number[][], whole: number): number[][] | null {
  const out: number[][] = [];
  for (let b of list) {
    // 그림의 상자 밖에 놓인 것은 보이지 않는다
    if (!(b[2]! > b[0]! && b[3]! > b[1]!)) continue;
    for (let i = 0; i < out.length; i++) {
      const o = out[i]!;
      if (o[0]! > b[2]! || o[2]! < b[0]! || o[1]! > b[3]! || o[3]! < b[1]!) continue;
      b = [Math.min(o[0]!, b[0]!), Math.min(o[1]!, b[1]!), Math.max(o[2]!, b[2]!), Math.max(o[3]!, b[3]!)];
      out.splice(i, 1);
      i = -1;
    }
    out.push(b);
  }
  return out.length && out.reduce((n, b) => n + (b[2]! - b[0]!) * (b[3]! - b[1]!), 0) < whole / 2 ? out : null;
}
