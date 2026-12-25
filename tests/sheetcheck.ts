/**
 * 588차: 앱이 펼친 그림을 표의 답(sheetText.ts flatAnswer)과 견준다(시험 도우미). 앱은 그림을 돌리고 옮기고, 아랫면이 보이는 쪽이면 뒤집으므로 바깥 윤곽의 꼭짓점을 맞춰 그 옮김을 찾은 뒤
 * 꼭짓점 · 구멍 · 굽힘선을 하나씩 잰다. DXF에서 읽은 것도 같은 꼴로 견준다
 */
import type { DxfEntity } from './dxfread';
import type { FlatAnswer, P2, Seg2 } from './sheetText';

export interface Drawn {
  /** 바깥 윤곽의 꼭짓점(차례대로)과 호의 가운데 · 반지름 */
  outer: P2[];
  /** 구멍마다 꼭짓점들과, 온 원이면 가운데와 반지름 */
  holes: { pts: P2[]; c?: P2; r?: number }[];
  bends: { a: P2; b: P2; up: boolean }[];
}
const far = (a: P2, b: P2): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
const turned = (a: P2, b: P2, c: P2): number => ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / (far(a, b) + far(b, c) || 1);

/** 곧게 이어진 자리와 겹친 점을 뺀 꼭짓점(호의 끝과, 온 길을 되돌아가는 자리는 남긴다) */
export function corners(ring: readonly Seg2[]): P2[] {
  const l = ring.filter((s, i) => far(s.p, ring[(i + 1) % ring.length]!.p) > 1e-6);
  return l.flatMap((s, i) => {
    const [a, b] = [l[(i + l.length - 1) % l.length]!, l[(i + 1) % l.length]!];
    const back = (s.p[0] - a.p[0]) * (b.p[0] - s.p[0]) + (s.p[1] - a.p[1]) * (b.p[1] - s.p[1]) < 0;
    return a.arc || s.arc || back || Math.abs(turned(a.p, s.p, b.p)) > 1e-5 ? [s.p] : [];
  });
}

/** 다른 것들의 말과 가장 큰 어긋남 */
export function compareFlat(got: Drawn, want: FlatAnswer, tol: number): { bad: string[]; off: number; mirror: boolean } {
  const outer = corners(want.loops[0]!);
  const n = outer.length;
  if (got.outer.length !== n) return { bad: [`꼭짓점 ${got.outer.length} ≠ ${n}`], off: Infinity, mirror: false };
  let best: { off: number; go: (p: P2) => P2; mirror: boolean; wrong: number } | null = null;
  // 가장 먼 두 꼭짓점으로 옮김을 정한다
  let [i0, j0] = [0, 1];
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (far(outer[i]!, outer[j]!) > far(outer[i0]!, outer[j0]!) + 1e-9) [i0, j0] = [i, j];
  for (const mirror of [false, true])
    for (let k = 0; k < n; k++) {
      const at = (i: number): P2 => got.outer[(((mirror ? k - i : k + i) % n) + n) % n]!;
      const m = (p: P2): P2 => (mirror ? [-p[0], p[1]] : p);
      const [a, b, c, d] = [m(outer[i0]!), m(outer[j0]!), at(i0), at(j0)];
      const t = Math.atan2(d[1] - c[1], d[0] - c[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]);
      const go = (p0: P2): P2 => {
        const p = m(p0);
        const [x, y] = [p[0] - a[0], p[1] - a[1]];
        return [c[0] + x * Math.cos(t) - y * Math.sin(t), c[1] + x * Math.sin(t) + y * Math.cos(t)];
      };
      const off = outer.reduce((w, p, i) => Math.max(w, far(go(p), at(i))), 0);
      // 대칭인 윤곽은 여러 옮김이 맞는다: 구멍과 굽힘선까지 맞는 것
      const rest = off < tol * 4 ? restOf(got, want, go) : 0;
      // 좌우가 같은 부품은 뒤집은 것도 맞는다: 굽힘 방향까지 맞는 쪽으로
      const wrong = rest < tol * 4 && off < tol * 4 ? turnsWrong(got, want, go, mirror, tol) : 0;
      if (!best || off + rest < best.off - tol * 1e-3 || (off + rest < best.off + tol * 1e-3 && wrong < best.wrong)) best = { off: off + rest, go, mirror, wrong };
    }
  const { off, mirror } = best!;
  const bad: string[] = [];
  if (off > tol) bad.push(`어긋남 ${off.toFixed(6)}`);
  if (got.holes.length !== want.loops.length - 1) bad.push(`구멍 ${got.holes.length} ≠ ${want.loops.length - 1}`);
  if (got.bends.length !== want.bends.length) bad.push(`굽힘선 ${got.bends.length} ≠ ${want.bends.length}`);
  if (best!.wrong) bad.push('굽힘 방향');
  return { bad, off, mirror };
}
/** 방향이 다른 굽힘선의 수 */
function turnsWrong(got: Drawn, want: FlatAnswer, go: (p: P2) => P2, mirror: boolean, tol: number): number {
  return want.bends.filter((b) => {
    const [p, q] = [go(b.a), go(b.b)];
    const hit = got.bends.find((x) => Math.min(far(x.a, p) + far(x.b, q), far(x.a, q) + far(x.b, p)) < tol * 8);
    return hit && hit.up !== (b.up !== mirror);
  }).length;
}
/** 구멍과 굽힘선에서 가장 큰 어긋남 */
function restOf(got: Drawn, want: FlatAnswer, go: (p: P2) => P2): number {
  let worst = 0;
  for (const l of want.loops.slice(1)) {
    const round = l.length === 1 ? l[0]! : null;
    const all = got.holes.map((h) => {
      if (round) return h.c ? Math.max(far(h.c, go([round.arc![0], round.arc![1]])), Math.abs(h.r! - Math.hypot(round.p[0] - round.arc![0], round.p[1] - round.arc![1]))) : Infinity;
      const pts = corners(l).map(go);
      return h.c || h.pts.length !== pts.length ? Infinity : pts.reduce((m, p) => Math.max(m, h.pts.reduce((v, q) => Math.min(v, far(p, q)), Infinity)), 0);
    });
    worst = Math.max(worst, all.reduce((m, v) => Math.min(m, v), Infinity));
  }
  for (const b of want.bends) {
    const [p, q] = [go(b.a), go(b.b)];
    worst = Math.max(worst, got.bends.reduce((m, x) => Math.min(m, Math.max(far(x.a, p), far(x.b, q)), Math.max(far(x.a, q), far(x.b, p))), Infinity));
  }
  return worst;
}

/** 저장한 DXF의 도형들 → 견줄 꼴. 층마다 끝점끼리 잇는다 */
export function drawnOf(list: readonly DxfEntity[]): Drawn {
  const rings = (layer: string): Drawn['holes'] => {
    const left = list.filter((e) => e.layer === layer);
    const out: Drawn['holes'] = [];
    while (left.length) {
      const e = left.shift()!;
      const v = (k: number): number => e.c.get(k)![0]!;
      if (e.type === 'CIRCLE') {
        out.push({ pts: [], c: [v(10), v(20)], r: v(40) });
        continue;
      }
      if (!e.ends) {
        out.push({ pts: e.at.slice(0, -1) });
        continue;
      }
      const pts: P2[] = [e.ends[0]];
      let end = e.ends[1];
      while (far(end, pts[0]!) > 1e-3) {
        const i = left.findIndex((x) => x.ends && (far(x.ends[0], end) < 1e-3 || far(x.ends[1], end) < 1e-3));
        if (i < 0) throw new Error(`이어지지 않음 ${layer}`);
        const [x] = left.splice(i, 1);
        pts.push(end);
        end = far(x!.ends![0], end) < 1e-3 ? x!.ends![1] : x!.ends![0];
      }
      out.push({ pts });
    }
    return out;
  };
  const area = (l: readonly P2[]): number => l.reduce((n, p, i) => n + p[0] * l[(i + 1) % l.length]![1] - p[1] * l[(i + 1) % l.length]![0], 0);
  const [outer] = rings('OUTLINE');
  const pts = outer!.pts;
  return { outer: area(pts) < 0 ? [...pts].reverse() : pts, holes: rings('HOLES'), bends: ['BEND_UP', 'BEND_DOWN'].flatMap((n) => list.filter((e) => e.layer === n).map((e) => ({ a: e.ends![0], b: e.ends![1], up: n === 'BEND_UP' }))) };
}
