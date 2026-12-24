/**
 * 반단면(578차 — 순수, DOM 없음. 내보내기 조각과 투영도 워커 조각): 대칭인 부품에서 가운데 선의 한쪽은 자르지 않고 앞에서 본 겉모습, 다른 쪽은 단면도로 그린다. 앞의 4분의 1만 잘라 낸 모양이다.
 *
 * - 가운데 선은 보이는 것 모두를 앞에서 본 그림의 한가운데다: 대칭이면 대칭축이 거기 말고 있을 수 없으므로 자리를 고르게 하지 않는다
 * - 무엇을 대칭으로 보는지: 반만 그리면 받는 사람은 나머지 반도 같다고 읽는다. 그래서 부피나 면의 수가 아니라 그림으로 본다 — 자르지 않은 온 그림의 보이는 선과 온단면도의 선 · 자른 윤곽을 저마다 가운데 선으로
 *   뒤집어, 선마다 같은 종류의 선이 그 자리에 있고 자른 자리의 안팎도 같아야 한다. 하나라도 어긋나면 반만 그리지 않는다
 * - 가운데 선 위에 모서리나 윤곽이 놓여도 반만 그리지 않는다: 거기에는 중심선만 그어 그 모서리가 도면에서 사라진다
 * - 숨은 선은 어느 쪽에도 없고, 두 쪽 사이에는 윤곽선이 아니라 중심선을 긋는다. 자른 윤곽은 가운데 선에서 끊기고 빗금은 거기까지 간다
 */
import { type Band, type Bend, joinBodies, Keeper, nearOf } from './cutbend';
import { Near } from './centers';
import type { P2, Seg } from './outline';
import { chords, type Drawn, joined } from './project';
import { boxOf, type CutBody, cutBodies, type CutLoop, type CutNames, type CutPart, type Fits } from './sectioncut';

/** 단면 틀의 k축(가로 X · 세로 Y)에서 side 쪽(1이면 큰 쪽)의 반을 자른다 */
export interface Half {
  k: Bend['k'];
  side: 1 | -1;
}
/** 반만 그릴 수 없는 까닭: 양쪽이 같지 않다 · 가운데 선 위에 모서리가 있다 */
export type Uneven = 'odd' | 'ridge';

/** 뒤집어 견줄 선 하나. 같은 group끼리만 견주고, 맞춘 곡선이면 그 차이까지 off로 봐준다 */
interface Stroke {
  seg: Seg;
  group: number;
  off: number;
}
/** 자른 윤곽의 group(그 앞은 project.ts의 LineKind) */
const EDGE = 3;
/** 같은 자리로 볼 거리: 파일 좌표의 반올림이 두 쪽과 가운데 선에 모두 든 만큼(mm — 작은 것은 크기의 몫) */
const evenTol = (size: number, mm: number): number => Math.max(Math.min(5e-3 * mm, size * 5e-5), size * 1e-6);
/** 선마다 견줄 자리(길이의 몫). 끝은 가림이 바뀌는 자리라 반올림만큼 다를 수 있어 조금 안에서 본다 */
const SPOTS = [0.08, 0.21, 0.35, 0.5, 0.65, 0.79, 0.92];

const line = (s: Seg, tol: number): readonly P2[] => (s.kind === 'line' ? [s.a, s.b] : s.kind === 'poly' ? s.pts : chords(s, tol));
/** 꺾은선에서 길이의 몫 at(차례대로)마다의 점과 그 길이 */
function along(pts: readonly P2[], at: readonly number[]): { l: number; put: P2[] } {
  const from = [0];
  for (let i = 1; i < pts.length; i++) from.push(from[i - 1]! + Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]));
  const l = from[from.length - 1]!;
  let i = 1;
  return {
    l,
    put: at.map((t): P2 => {
      while (i < pts.length - 1 && from[i]! < t * l) i++;
      const [p, q, w] = [pts[i - 1]!, pts[i]!, from[i]! - from[i - 1]!];
      const u = w > 0 ? (t * l - from[i - 1]!) / w : 0;
      return [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u];
    }),
  };
}

/** 선들이 k축의 자리 mid를 두고 대칭인지. 일의 양은 현의 수 × (현이 지나는 칸)에 견줄 점의 수 × (칸 하나에 든 현)을 더한 것이다 */
function evenLines(strokes: readonly Stroke[], k: 0 | 1, mid: number, tol: number): Uneven | null {
  const list = strokes.map((s) => ({ ...s, pts: line(s.seg, tol / 4) }));
  const more = list.reduce((m, s) => Math.max(m, s.off), 0) + tol;
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  let count = 0;
  for (const { pts } of list) {
    count += pts.length - 1;
    for (const [x, y] of pts) [box[0], box[1], box[2], box[3]] = [Math.min(box[0]!, x), Math.min(box[1]!, y), Math.max(box[2]!, x), Math.max(box[3]!, y)];
  }
  const wide = Math.max(box[2]! - box[0]!, box[3]! - box[1]!);
  if (!(wide > 0)) return null;
  // 칸 하나에 현이 몇 개씩 들게
  const cell = Math.max(wide / Math.min(512, Math.ceil(Math.sqrt(count))), more * 2);
  const cells = new Map<number, number[]>();
  const [ax, ay, bx, by, own] = [new Float64Array(count), new Float64Array(count), new Float64Array(count), new Float64Array(count), new Int32Array(count)];
  const at = (v: number, d: 0 | 1): number => Math.floor((v - box[d]!) / cell);
  let n = 0;
  list.forEach(({ pts }, i) => {
    for (let j = 1; j < pts.length; j++, n++) {
      const [p, q] = pts[j - 1]![1] <= pts[j]![1] ? [pts[j - 1]!, pts[j]!] : [pts[j]!, pts[j - 1]!];
      [ax[n], ay[n], bx[n], by[n], own[n]] = [p[0], p[1], q[0], q[1], i];
      const rise = q[1] - p[1];
      for (let r = at(p[1] - more, 1); r <= at(q[1] + more, 1); r++) {
        // 줄 r의 높이에 든 데만
        const [t0, t1] = rise > 0 ? [box[1]! + r * cell - more, box[1]! + (r + 1) * cell + more].map((y) => Math.min(1, Math.max(0, (y - p[1]) / rise))) as P2 : [0, 1];
        const [x0, x1] = [p[0] + (q[0] - p[0]) * t0, p[0] + (q[0] - p[0]) * t1];
        for (let c = at(Math.min(x0, x1) - more, 0); c <= at(Math.max(x0, x1) + more, 0); c++) {
          const key = r * 1024 + c;
          const had = cells.get(key);
          if (had) had.push(n);
          else cells.set(key, [n]);
        }
      }
    }
  });
  let ridge = false;
  for (const { pts, group, off } of list) {
    const { l, put } = along(pts, SPOTS);
    if (l <= tol * 8) continue;
    if (pts.every((p) => Math.abs(p[k] - mid) <= tol + off)) ridge = true;
    for (const p of put) {
      const [x, y] = k ? [p[0], 2 * mid - p[1]] : [2 * mid - p[0], p[1]];
      const found = cells.get(at(y, 1) * 1024 + at(x, 0))?.some((i) => {
        if (list[own[i]!]!.group !== group) return false;
        const [dx, dy] = [bx[i]! - ax[i]!, by[i]! - ay[i]!];
        const t = Math.min(1, Math.max(0, ((x - ax[i]!) * dx + (y - ay[i]!) * dy) / (dx * dx + dy * dy || 1)));
        return Math.hypot(x - ax[i]! - t * dx, y - ay[i]! - t * dy) <= tol + Math.max(off, list[own[i]!]!.off);
      });
      if (!found) return 'odd';
    }
  }
  return ridge ? 'ridge' : null;
}
/** 자른 고리마다 뒤집은 자리에 안팎과 넓이가 같은 고리가 같은 수만큼 있는지: 윤곽은 같아도 한쪽 구멍에만 핀이 꽂힌 것을 가른다 */
function evenFill(bodies: readonly CutBody[], k: 0 | 1, mid: number, tol: number): boolean {
  interface Kind {
    hole: boolean;
    area: number;
    at: P2;
    slack: number;
    n: number;
  }
  const loops = bodies.flatMap((b) => b.loops.filter((l) => !l.open).map((l) => ({ l, box: boxOf(l.segs), slack: 2 * tol + 2 * Math.max(b.fair.sag, b.bent.sag) })));
  const table = new Near<Kind>(loops.reduce((m, x) => Math.max(m, x.slack), tol) * 4);
  const find = (x: Kind, at: P2): Kind | undefined => table.find(at[0], at[1], (y) => y.hole === x.hole && Math.abs(y.at[0] - at[0]) <= x.slack && Math.abs(y.at[1] - at[1]) <= x.slack && Math.abs(y.area - x.area) <= x.area * 1e-6 + x.slack * Math.sqrt(Math.max(x.area, y.area)) * 8);
  const kinds: Kind[] = [];
  for (const { l, box, slack } of loops) {
    const at: P2 = [(box[0] + box[2]) / 2 - (k ? 0 : mid), (box[1] + box[3]) / 2 - (k ? mid : 0)];
    const x: Kind = { hole: l.hole, area: l.area, at, slack, n: 1 };
    const had = find(x, at);
    if (had) had.n++;
    else kinds.push(table.add(at[0], at[1], x));
  }
  return kinds.every((x) => find(x, k ? [x.at[0], -x.at[1]] : [-x.at[0], x.at[1]])?.n === x.n);
}
const strokesOf = (bodies: readonly CutBody[]): Stroke[] => bodies.flatMap((b) => b.loops.flatMap((l) => l.segs.map((seg) => ({ seg, group: EDGE, off: offOf(seg, b.fair, b.bent) }))));
/** 맞춘 곡선 둘(뒤집은 두 쪽)이 어긋날 수 있는 만큼 */
const offOf = (s: Seg, fair: Fits, bent: Fits): number => (s.kind === 'poly' ? 2 * bent.sag : s.kind === 'spline' && s.degree === 3 ? 2 * fair.sag : 0);

/** 고르는 자리(화면)에서 바로 보는 것: 자른 윤곽만으로 이미 양쪽이 다르면 그 까닭. 겉모습은 저장할 때 본다(투영도 워커). 셈은 보이는 부품을 한 번 자르는 것이다 */
export function halfFault(parts: readonly CutPart[], names: CutNames, mm: number, plane: { normal: readonly number[]; offset: number }, { k }: Half): Uneven | null {
  const { bodies } = cutBodies(parts, plane, names, mm);
  if (!bodies.length) return null;
  const box = boxOf(bodies.flatMap((b) => b.loops.flatMap((l) => l.segs)));
  return evenCut(bodies, k, (box[k] + box[k + 2]!) / 2, evenTol(Math.hypot(box[2] - box[0], box[3] - box[1]), mm));
}
const evenCut = (bodies: readonly CutBody[], k: 0 | 1, mid: number, tol: number): Uneven | null => (evenFill(bodies, k, mid, tol) ? evenLines(strokesOf(bodies), k, mid, tol) : 'odd');

/** 한 방향의 그림(project.ts Projection)에서 쓰는 것 */
interface Picture {
  list: readonly Drawn[];
  box: readonly number[];
  fair: Fits;
  bent: Fits;
}
export interface Halved {
  /** 가운데 선의 자리와, 자르지 않은 온 그림의 상자(전체 치수는 여기서 잰다 — 앞쪽이 더 넓으면 자른 쪽 반은 좁게 보인다) */
  at: number;
  box: [number, number, number, number];
  /** k축을 따라 놓인 두 쪽(앞의 것이 작은 쪽)과, 그 가운데 자른 쪽 */
  bands: [Band, Band];
  cut: 0 | 1;
  /** 빗금을 그을 고리(가운데 선에서 닫은 것)와, 그릴 윤곽(거기서 끊은 것) */
  bodies: CutBody[];
  edges: CutLoop[];
  list: Drawn[];
}
/** 온 그림 둘(자르지 않은 것 whole과 온단면도 behind + bodies)을 반씩 잇는다. 대칭이 아니면 그 까닭 */
export function halve(whole: Picture | null, behind: Picture | null, bodies: readonly CutBody[], { k, side }: Half, mm: number): Halved | Uneven {
  if (!whole) return 'odd';
  const [x0, y0, x1, y1] = whole.box as Halved['box'];
  const at = k ? (y0 + y1) / 2 : (x0 + x1) / 2;
  const size = Math.hypot(x1 - x0, y1 - y0);
  const tol = evenTol(size, mm);
  const strokes = (p: Picture | null): Stroke[] => (p?.list ?? []).map(({ seg, kind }) => ({ seg, group: kind, off: offOf(seg, p!.fair, p!.bent) }));
  // 양쪽이 다른 것을 먼저 말한다
  const why = [evenLines(strokes(whole), k, at, tol), evenLines(strokes(behind), k, at, tol), evenCut(bodies, k, at, tol)];
  const fault = why.find((x) => x === 'odd') ?? why.find((x) => x);
  if (fault) return fault;
  const near = nearOf(size, mm);
  const bands: Halved['bands'] = [{ k, lo: -Infinity, hi: at }, { k, lo: at, hi: Infinity }];
  const cut = side > 0 ? 1 : 0;
  const own = joinBodies(cut ? [[], bodies] : [bodies, []], bands, near, mm).bodies;
  const list = [whole, behind].flatMap((p, i) => {
    const keeper = new Keeper(bands[i ? cut : 1 - cut]!, near);
    return (p?.list ?? []).flatMap(({ seg, kind }) => keeper.keep(seg, kind, 0, 0).map((s): Drawn => ({ kind, seg: s })));
  });
  return { at, box: [x0, y0, x1, y1], bands, cut, bodies: own, edges: own.flatMap((b) => b.loops.flatMap((l) => parted(l, k, at, near * 4))), list: joined(list, size * 1e-6 || 1e-6) };
}
/** 고리에서 가운데 선에 놓인 토막(거기서 닫은 것)을 빼고 남은 줄들 */
function parted(l: CutLoop, k: 0 | 1, at: number, near: number): CutLoop[] {
  const shut = l.segs.map((s) => !l.open && s.kind === 'line' && Math.abs(s.a[k] - at) <= near && Math.abs(s.b[k] - at) <= near);
  const first = shut.indexOf(true);
  if (first < 0) return [l];
  const out: Seg[][] = [[]];
  for (let i = 1; i <= l.segs.length; i++) {
    const j = (first + i) % l.segs.length;
    if (shut[j]) out.push([]);
    else out[out.length - 1]!.push(l.segs[j]!);
  }
  return out.filter((x) => x.length).map((segs) => ({ ...l, segs, open: true, split: true }));
}
/** 반단면에서 전체 치수를 잴 점들: 자른 쪽 반의 앞이 더 넓었으면 거기에는 그린 것이 없으므로, 겉모습 쪽의 끝을 뒤집은 점에서 */
export function brim(own: readonly P2[], box: readonly number[], k: 0 | 1, at: number): P2[] {
  const near = Math.max(box[2]! - box[0]!, box[3]! - box[1]!) * 1e-6;
  const out = [...own];
  for (const t of [box[k]!, box[k + 2]!]) if (!own.some((p) => Math.abs(p[k] - t) <= near)) for (const p of own) if (Math.abs(2 * at - p[k] - t) <= near) out.push(k ? [p[0], t] : [t, p[1]]);
  return out;
}
/** 가운데 선: 온 그림보다 over만큼 양쪽으로 더 나간다. 같은 줄의 중심선들은 이 선에 합친다(늘어선 구멍을 이은 것이면 그 무늬를 따른다) */
export function divide(lines: readonly [P2, P2, P2?][], { k, box, at }: { k: 0 | 1; box: readonly number[]; at: number }, over: number): [P2, P2, P2?][] {
  const near = Math.max(box[2]! - box[0]!, box[3]! - box[1]!) * 1e-5;
  const put = (v: number): P2 => (k ? [v, at] : [at, v]);
  const [from, to] = [box[1 - k]! - over, box[3 - k]! + over];
  const on = lines.filter(([a, b]) => Math.abs(a[k] - at) <= near && Math.abs(b[k] - at) <= near);
  const beat = on.find((l) => l[2]);
  const step: P2 | undefined = beat?.[2] && [Math.min(beat[0][1 - k]!, beat[1][1 - k]!) - from + beat[2][0], beat[2][1]];
  return [...lines.filter((l) => !on.includes(l)), [put(from), put(to), ...(step ? [step] : [])] as [P2, P2, P2?]];
}
