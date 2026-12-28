/**
 * 담은 상자의 그림(614차 — 순수, DOM 없음): 상자를 앞 왼쪽 위에서 비스듬히 본 선 그림. 넣은 것마다 보이는 세 면을 뒤에서 앞으로 칠한다. 화면(packview.ts)과 PDF(packpaper.ts)가 함께 쓴다
 *
 * - 칠하는 차례: 네모끼리 나눠진 쪽(뒤 · 오른쪽 · 아래)에서 어느 것이 뒤인지 정해 차례로 세운다. 가운데의 깊이로 세우면 길게 겹친 것에서 앞뒤가 바뀐다
 * - 가로가 오른쪽 아래, 세로가 오른쪽 위(뒤), 높이가 위로 간다
 * 일의 양: 놓인 것의 수의 제곱
 */
import type { P2 } from './outline';
import type { Spot, V3 } from './pack';

export interface PackPic {
  /** 뒤에서 앞으로. tone 0 위 · 1 앞(가로 쪽) · 2 옆(세로 쪽), spot은 넣는 차례(0부터) */
  faces: { pts: P2[]; tone: 0 | 1 | 2; spot: number }[];
  /** 표시를 놓을 자리(보이는 면의 가운데)와 그 자리의 너비. 세 면의 가운데가 다 가렸으면 없다 */
  tags: { spot: number; at: P2; wide: number }[];
  /** 상자의 안쪽 모서리: 뒤의 것(먼저 그린다)과 앞의 것 */
  back: [P2, P2][];
  front: [P2, P2][];
  /** 왼쪽 · 아래 · 오른쪽 · 위 */
  box: [number, number, number, number];
}
const C = Math.cos(Math.PI / 6);
/** 앞 왼쪽 위에서 본 자리(위가 +) */
const flat = ([x, y, z]: readonly number[]): P2 => [(x! + y!) * C, (y! - x!) / 2 + z!];

/** 뒤에서 앞으로의 차례. 보는 쪽은 (가로 작은 쪽 · 세로 작은 쪽)이 아니라 가로가 큰 쪽이 앞이다: a가 b의 뒤인 것은 a의 가로 끝이 b의 앞이거나, a의 세로 시작이 b의 뒤이거나, a의 위가 b의 밑일 때 */
export function backFirst(spots: readonly Pick<Spot, 'at' | 'size'>[]): number[] {
  const n = spots.length;
  const e = 1e-6;
  /** 화면에서 겹칠 수 있는지: 가로로 놓인 폭 */
  const span = spots.map(({ at, size }) => [at[0] + at[1], at[0] + size[0] + at[1] + size[1]] as const);
  const behind = (a: number, b: number): boolean => {
    const [p, q] = [spots[a]!, spots[b]!];
    return p.at[0] + p.size[0] <= q.at[0] + e || q.at[1] + q.size[1] <= p.at[1] + e || p.at[2] + p.size[2] <= q.at[2] + e;
  };
  const after: number[][] = spots.map(() => []);
  const wait = new Int32Array(n);
  for (let a = 0; a < n; a++)
    for (let b = a + 1; b < n; b++) {
      if (span[a]![1] <= span[b]![0] + e || span[b]![1] <= span[a]![0] + e) continue;
      const [ab, ba] = [behind(a, b), behind(b, a)];
      if (ab === ba) continue;
      after[ab ? a : b]!.push(ab ? b : a);
      wait[ab ? b : a]!++;
    }
  /** 앞뒤가 정해지지 않은 것끼리는 먼 것부터: 가로가 작고 세로가 크고 낮은 것 */
  const near = spots.map(({ at, size }) => at[0] + size[0] / 2 - (at[1] + size[1] / 2) + at[2] + size[2] / 2);
  const left = new Set(spots.map((_, i) => i));
  const out: number[] = [];
  while (left.size) {
    let next = -1;
    // 서로 물린 것이 있으면 가장 먼 것부터
    for (const free of [true, false]) {
      for (const i of left) if ((!free || !wait[i]) && (next < 0 || near[i]! < near[next]!)) next = i;
      if (next >= 0) break;
    }
    left.delete(next);
    out.push(next);
    for (const b of after[next]!) wait[b]!--;
  }
  return out;
}

/** 상자의 안 치수와 놓인 것들(넣는 차례). open이면 앞의 세 모서리를 그리지 않는다 */
export function packPic(size: V3, spots: readonly Spot[]): PackPic {
  const [l, w, h] = size;
  const at = (x: number, y: number, z: number): P2 => flat([x, y, z]);
  const faces: PackPic['faces'] = [];
  const tags: PackPic['tags'] = [];
  for (const i of backFirst(spots)) {
    const { at: p, size: s } = spots[i]!;
    const [x0, y0, z0, x1, y1, z1] = [...p, p[0] + s[0], p[1] + s[1], p[2] + s[2]];
    faces.push(
      { spot: i, tone: 0, pts: [at(x0!, y0!, z1!), at(x1!, y0!, z1!), at(x1!, y1!, z1!), at(x0!, y1!, z1!)] },
      { spot: i, tone: 1, pts: [at(x0!, y0!, z0!), at(x1!, y0!, z0!), at(x1!, y0!, z1!), at(x0!, y0!, z1!)] },
      { spot: i, tone: 2, pts: [at(x1!, y0!, z0!), at(x1!, y1!, z0!), at(x1!, y1!, z1!), at(x1!, y0!, z1!)] },
    );
  }
  /** 칠한 차례에서 몇째인지: 뒤에 칠한 면이 덮은 자리에는 표시를 놓지 않는다 */
  const turn = new Map<number, number>();
  for (const f of faces) if (!turn.has(f.spot)) turn.set(f.spot, turn.size);
  const seenAt = (p: P2, i: number): boolean => !faces.some((f) => turn.get(f.spot)! > turn.get(i)! && within(p, f.pts));
  spots.forEach((q, i) => {
    // 보이는 면 가운데 가장 넓은 것의 가운데에: 위 · 앞 · 옆
    const [x0, y0, z0] = q.at;
    const [a, b, c] = q.size;
    const seen = [
      { at: flat([x0 + a / 2, y0 + b / 2, z0 + c]), area: a * b, wide: Math.min(a, b) },
      { at: flat([x0 + a / 2, y0, z0 + c / 2]), area: a * c, wide: Math.min(a, c) },
      { at: flat([x0 + a, y0 + b / 2, z0 + c / 2]), area: b * c, wide: Math.min(b, c) },
    ].filter((f) => seenAt(f.at, i)).sort((m, n) => n.area - m.area)[0];
    if (seen) tags.push({ spot: i, at: seen.at, wide: seen.wide });
  });
  const corner = (x: number, y: number, z: number): P2 => at(x * l, y * w, z * h);
  const back: [P2, P2][] = [[corner(0, 0, 0), corner(0, 1, 0)], [corner(0, 1, 0), corner(1, 1, 0)], [corner(0, 1, 0), corner(0, 1, 1)], [corner(0, 0, 0), corner(0, 0, 1)], [corner(1, 1, 0), corner(1, 1, 1)], [corner(0, 0, 1), corner(0, 1, 1)], [corner(0, 1, 1), corner(1, 1, 1)], [corner(0, 0, 0), corner(1, 0, 0)], [corner(1, 0, 0), corner(1, 1, 0)]];
  const front: [P2, P2][] = [[corner(1, 0, 0), corner(1, 0, 1)], [corner(0, 0, 1), corner(1, 0, 1)], [corner(1, 0, 1), corner(1, 1, 1)]];
  return { faces, tags, back, front, box: [0, 0 - l / 2, (l + w) * C, w / 2 + h] };
}
/** 볼록한 그림 안인지(어느 쪽으로 돌든) */
function within([x, y]: P2, pts: readonly P2[]): boolean {
  const s = pts.map((a, i) => {
    const b = pts[(i + 1) % pts.length]!;
    return (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);
  });
  return s.every((v) => v >= 0) || s.every((v) => v <= 0);
}
