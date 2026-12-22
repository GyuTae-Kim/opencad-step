/** 557차: 답을 손으로 아는 구멍 부품 STEP 글(구멍 표 시험) — 여섯 평면 덩어리에 회전면 구멍을 뚫는다 */
import { turned, type Seg } from './solids';
import type { P3, StepText } from './stepText';

/** 육면체 면 차례: 바닥 · 윗면 · 앞(−y) · 뒤(+y) · 왼쪽(−x) · 오른쪽(+x) */
export const [BOTTOM, TOP, FRONT, BACK, LEFT, RIGHT] = [0, 1, 2, 3, 4, 5];
const QUADS = [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]];

/** 꼭짓점 여덟(x · y · z 비트 차례)의 덩어리. holes는 면마다 안쪽 테두리(면을 밖에서 볼 때 시계 방향 고리) → 면들 */
export function hexa(w: StepText, P: P3[], holes: Record<number, number[][]> = {}): number[] {
  const V = P.map((p) => w.vertex(p));
  const edges = new Map<string, number>();
  const oe = (i: number, j: number): number => {
    const k = `${Math.min(i, j)}-${Math.max(i, j)}`;
    if (!edges.has(k)) edges.set(k, w.edge(V[Math.min(i, j)]!, V[Math.max(i, j)]!, w.line(P[Math.min(i, j)]!, P[Math.max(i, j)]!)));
    return w.oe(edges.get(k)!, i < j);
  };
  return QUADS.map((q, f) => {
    const [a, b, c] = [P[q[0]!]!, P[q[1]!]!, P[q[2]!]!];
    const u: P3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v: P3 = [c[0] - b[0], c[1] - b[1], c[2] - b[2]];
    const n: P3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(...n);
    const m = Math.hypot(...u);
    return w.face(
      [w.bound(w.loop(q.map((i, k) => oe(i, q[(k + 1) % 4]!)))), ...(holes[f] ?? []).map((h) => w.bound(w.loop(h), false))],
      w.plane(a, [n[0] / l, n[1] / l, n[2] / l], [u[0] / m, u[1] / m, u[2] / m]),
    );
  });
}
export const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): P3[] => Array.from({ length: 8 }, (_, i): P3 => [i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0]);

/** (x, y)에서 위에서 아래로 뚫은 구멍: (반지름, z) 단면 길. 첫 점은 윗면(축 위면 안쪽 빈 곳), 끝점은 바닥 면이거나 축 위(막힌 끝) */
export type Bore = [x: number, y: number, prof: Seg[]];
/** at에서 size만큼인 판에 구멍들을 뚫은 입체(구멍 자리는 at에서 잰다) */
export function drilled(w: StepText, size: P3, bores: Bore[], [ax, ay] = [0, 0]): number {
  const top: number[][] = [];
  const bottom: number[][] = [];
  const walls: number[] = [];
  for (const [x, y, prof] of bores) {
    const t = turned(w, prof, [ax + x, ay + y], true);
    walls.push(...t.faces);
    if (t.ring[0]) top.push([w.oe(t.ring[0], false)]);
    const last = t.ring[prof.length - 1]!;
    if (last) bottom.push([w.oe(last, true)]);
  }
  return w.solid([...hexa(w, box(ax, ay, 0, ax + size[0], ay + size[1], size[2]), { [TOP]: top, [BOTTOM]: bottom }), ...walls], '');
}

/** 점들을 잇는 닫히거나 열린 1차 B-스플라인 곡선 */
export function polyline(w: StepText, at: P3[]): number {
  const knots = at.map((_, i) => i);
  return w.add('B_SPLINE_CURVE_WITH_KNOTS', `'',1,(${at.map((p) => `#${w.pt(p)}`).join(',')}),.UNSPECIFIED.,.F.,.F.,(${knots.map((_, i) => (i === 0 || i === knots.length - 1 ? 2 : 1)).join(',')}),(${knots.map((k) => `${k}.`).join(',')}),.UNSPECIFIED.`);
}
