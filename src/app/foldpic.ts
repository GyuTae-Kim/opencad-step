/**
 * 접는 차례의 그림(607차 — 순수, DOM 없음): 걸음마다 옆에서 본 모습(접기 전의 테두리 · 다 접은 판 · 펀치와 다이 · 백게이지)과, 접은 판을 앞 오른쪽 위에서 본 입체. 화면(foldview.ts)과 종이(foldpaper.ts)가 함께 쓴다.
 * 입체는 판의 조각을 서로의 평면으로 갈라(BSP) 뒤에서 앞으로 칠하는 차례를 정한다: 가운데의 깊이로 줄을 세우면 길게 겹친 날개에서 앞뒤가 바뀐다.
 * 일의 양: 조각의 수의 제곱까지(판금 하나에 백 안팎)
 */
import type { V3 } from './foldhull';
import { type Bench, type Facet, FINGER, type Fold, shapeAfter, sideView } from './foldorder';
import type { P2 } from './outline';

/** 칠하는 것: 공구 · 받침, 판의 자른 모습과 넓은 면, 접기 전의 테두리, 입체의 보이는 면과 뒷면 · 방금 접은 띠 · 가장자리, 백게이지, 닿은 걸음의 판 */
export type Tone = 'punch' | 'die' | 'sheet' | 'face' | 'was' | 'front' | 'rear' | 'now' | 'edge' | 'stop' | 'bad';
export interface Pic {
  /** 차례대로 칠한다. 점이 둘이면 선이다. light는 입체의 밝기(0 ~ 1) */
  items: { pts: P2[]; tone: Tone; light?: number }[];
  /** 그림의 네모: 왼쪽 · 아래 · 오른쪽 · 위. 넘친 것은 잘랐다 */
  box: [number, number, number, number];
}

const boxOf = (l: readonly P2[]): [number, number, number, number] => l.reduce<[number, number, number, number]>((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [Infinity, Infinity, -Infinity, -Infinity]);

/** 옆모습: 앞이 오른쪽 */
export function sidePic(b: Bench, steps: readonly Fold[], i: number): Pic {
  const x = steps[i]!;
  const angle = (b.sheet.bends[x.bends[0]!]!.angle * 180) / Math.PI;
  // 닿는 걸음은 닿은 데에서 멈춘 모습
  const end = x.stuck ? Math.min(1, (x.stuck.at ?? 0) / angle) : 1;
  const [was, now] = [sideView(b, steps, i, 0), sideView(b, steps, i, end)];
  const { m } = b;
  const items: Pic['items'] = [];
  for (const l of now.die) items.push({ pts: l, tone: 'die' });
  for (const l of now.punch) items.push({ pts: l, tone: 'punch' });
  for (const q of was.sheet) if (!q.face) q.pts.forEach((p, k) => items.push({ pts: [p, q.pts[(k + 1) % q.pts.length]!], tone: 'was' }));
  for (const q of now.sheet) if (q.face) items.push({ pts: q.pts, tone: 'face' });
  for (const q of now.sheet) if (!q.face) items.push({ pts: q.pts, tone: x.stuck ? 'bad' : 'sheet' });
  if (x.gauge !== null) {
    const [y, z, top] = [-x.gauge, x.low ? -FINGER : 0, b.sheet.t + (x.low ? 0 : FINGER)];
    items.push({ pts: [[y, z], [y, top], [y - 12, top], [y - 12, z]], tone: 'stop' });
  }
  // 공구가 모두 보이고, 판은 공구 높이의 한 배 반까지
  const far = 1.5 * m.high;
  const all = boxOf(items.flatMap((q) => q.pts));
  const box: Pic['box'] = [Math.max(all[0], -far) - 4, -m.dieHigh - 4, Math.min(all[2], far) + 4, Math.max(m.high, Math.min(all[3], far)) + 4];
  return { items: items.flatMap((q) => {
    const pts = inside(q.pts, box);
    return pts.length > 1 ? [{ ...q, pts }] : [];
  }), box };
}
/** 볼록한 그림(점이 둘이면 선)에서 네모 안의 것만 */
function inside(pts: readonly P2[], box: Pic['box']): P2[] {
  let l = [...pts];
  for (const [k, s, c] of [[0, 1, box[0]], [1, 1, box[1]], [0, -1, box[2]], [1, -1, box[3]]] as const) {
    const next: P2[] = [];
    l.forEach((p, i) => {
      const q = l[(i + 1) % l.length]!;
      const [a, b] = [(p[k] - c) * s, (q[k] - c) * s];
      if (a >= 0) next.push(p);
      // 선은 한 번만 지난다
      if (a < 0 !== b < 0 && (l.length > 2 || !i)) next.push([p[0] + ((q[0] - p[0]) * a) / (a - b), p[1] + ((q[1] - p[1]) * a) / (a - b)]);
    });
    l = next;
  }
  return l;
}

interface Face {
  pts: V3[];
  rim: boolean[];
  now: boolean;
  n: V3;
}
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const unit = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
/** 볼록한 면의 법선(가장 넓게 벌어진 귀에서) */
const normalOf = (p: readonly V3[]): V3 => {
  let best: V3 = [0, 0, 0];
  for (let i = 2; i < p.length; i++) {
    const n = cross(sub(p[i - 1]!, p[0]!), sub(p[i]!, p[0]!));
    if (Math.hypot(...n) > Math.hypot(...best)) best = n;
  }
  return unit(best);
};
/** 평면(n · p = c)의 앞과 뒤로 가른다 */
function part(q: Face, n: V3, c: number, slack: number): [Face | null, Face | null] {
  const d = q.pts.map((p) => dot(p, n) - c);
  if (d.every((v) => v >= -slack)) return [q, null];
  if (d.every((v) => v <= slack)) return [null, q];
  return [1, -1].map((s): Face => {
    const [pts, rim]: [V3[], boolean[]] = [[], []];
    q.pts.forEach((p, i) => {
      const j = (i + 1) % q.pts.length;
      const [a, b] = [d[i]! * s, d[j]! * s];
      if (a >= 0) {
        pts.push(p);
        rim.push(q.rim[i]!);
      }
      if (a > 0 === b > 0 || a === 0 || b === 0) return;
      pts.push(p.map((v, k) => v + ((q.pts[j]![k]! - v) * a) / (a - b)) as V3);
      rim.push(a < 0 && q.rim[i]!);
    });
    return { ...q, pts, rim };
  }) as [Face, Face];
}
/** 눈(eye는 보는 사람 쪽)에서 먼 것부터, 한 평면에 놓인 것끼리 */
export function paintOrder(facets: readonly Facet[], eye: V3): Face[][] {
  const size = facets.reduce((m, f) => f.pts.reduce((k, p) => Math.max(k, Math.hypot(...p)), m), 1);
  const out: Face[][] = [];
  const walk = (list: readonly Face[]): void => {
    // 가르는 면: 넓은 것부터 와서 첫째를 쓴다
    const [q, ...rest] = list;
    if (!q) return;
    const c = dot(q.pts[0]!, q.n);
    const [front, back, same]: [Face[], Face[], Face[]] = [[], [], [q]];
    for (const f of rest) {
      const d = f.pts.map((p) => Math.abs(dot(p, q.n) - c));
      if (d.every((v) => v < size * 1e-5)) {
        same.push(f);
        continue;
      }
      const [a, b] = part(f, q.n, c, size * 1e-5);
      if (a) front.push(a);
      if (b) back.push(b);
    }
    const near = dot(q.n, eye) > 0;
    walk(near ? back : front);
    out.push(same);
    walk(near ? front : back);
  };
  const wide = (f: Face): number => f.pts.reduce((n, p, i) => (i > 1 ? n + Math.hypot(...cross(sub(f.pts[i - 1]!, f.pts[0]!), sub(p, f.pts[0]!))) : n), 0);
  const faces = facets.map((f): Face => ({ ...f, n: normalOf(f.pts) })).filter((f) => Math.hypot(...f.n) > 0.5);
  walk(faces.map((f) => ({ f, a: wide(f) })).sort((p, q) => q.a - p.a).map((x) => x.f));
  return out;
}
/** 걸음 i까지 접은 판의 입체: 기계 앞에 선 사람이 오른쪽 위에서 본 것. mirror는 거울에 비친 자리의 부품 */
export function solidPic(b: Bench, steps: readonly Fold[], i: number, mirror: boolean): Pic {
  const { facets, front, up } = shapeAfter(b.sheet, steps, i);
  // 앞에 서서 뒤를 볼 때의 오른쪽
  const right = cross(front, up).map((v) => -v) as V3;
  const side = mirror ? -0.55 : 0.55;
  const eye = unit([0, 1, 2].map((k) => front[k]! * 0.75 + up[k]! * 0.6 + right[k]! * side) as V3);
  const x = unit(cross(up, eye));
  const y = cross(eye, x);
  const go = (p: V3): P2 => [dot(p, x) * (mirror ? -1 : 1), dot(p, y)];
  const items: Pic['items'] = [];
  for (const plane of paintOrder(facets, eye)) {
    for (const f of plane) items.push({ pts: f.pts.map(go), tone: f.now ? 'now' : dot(f.n, eye) > 0 ? 'front' : 'rear', light: 0.35 + 0.65 * Math.abs(dot(f.n, unit([0, 1, 2].map((k) => eye[k]! + up[k]! * 0.8) as V3))) });
    // 가장자리는 그 평면을 다 칠한 뒤에: 이웃한 조각이 덮지 않게
    for (const f of plane) f.pts.forEach((p, k) => f.rim[k] && items.push({ pts: [go(p), go(f.pts[(k + 1) % f.pts.length]!)], tone: 'edge' }));
  }
  const q = boxOf(items.flatMap((v) => v.pts));
  const pad = 0.03 * Math.max(q[2] - q[0], q[3] - q[1]);
  return { items, box: [q[0] - pad, q[1] - pad, q[2] + pad, q[3] + pad] };
}
