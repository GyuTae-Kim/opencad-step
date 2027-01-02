/**
 * 이어 움직이기의 링크가 놓이는 행렬(620 · 624차. 627차에 linkask.ts에서 떼어 냄 — 순수, DOM 없음): 평면의 자세를 장면의 행렬로. 화면과, 움직일 때의 호스(hosemove.ts — 워커)가 함께 쓴다
 */
import type { P2, Pose } from './linkage';
import { poseMatrix, type V3 } from './moveask';

/**
 * 평면의 기구에 가짜 링크로 넣은 것(624차). 제 자리는 링크 c에서 본 것이다: spin이면 축(o · a)으로 돌며 한 라디안에 by만큼 나아가고, 아니면 a를 따라 간다.
 * as는 걸림을 볼 때 대신 쓸 링크(없으면 보지 못한다)
 */
export interface Odd {
  c: number;
  o: V3;
  a: V3;
  spin: boolean;
  by: number;
  at: P2;
  as: number | null;
}
/** 기구에서 자리를 내는 데 쓰는 것 */
export interface Placing {
  plane: { o: V3; u: V3; v: V3; n: V3 };
  /** 자세가 평면의 셋이 아닌 링크들 */
  odd: ReadonlyMap<number, Odd>;
}

/** 링크의 자세 → 열 우선 4×4 */
export function matrixOf({ plane: { o, u, v, n } }: Pick<Placing, 'plane'>, { x, y, t }: Pose): number[] {
  const m = poseMatrix({ kind: 'turn', o, a: n }, t);
  for (let k = 0; k < 3; k++) m[12 + k] = m[12 + k]! + x * u[k]! + y * v[k]!;
  return m;
}

/** 링크가 놓이는 행렬. 가짜 링크(나사 · 오르내리는 것)는 잡은 링크에서 본 제 움직임으로 되돌린다 */
export function placeOf(b: Placing, poses: readonly Pose[], link: number): number[] {
  const x = b.odd.get(link);
  if (!x) return matrixOf(b, poses[link]!);
  const [p, q] = [poses[link]!, poses[x.c]!];
  const t = p.t - q.t;
  const [c, k] = [Math.cos(p.t), Math.sin(p.t)];
  const [d, e] = [Math.cos(q.t), Math.sin(q.t)];
  // 잡은 링크의 홈을 따라 간 만큼
  const [u, v] = [(c - d) * x.at[0] - (k - e) * x.at[1] + p.x - q.x, (k - e) * x.at[0] + (c - d) * x.at[1] + p.y - q.y];
  const far = x.spin ? x.by * t : d * u + e * v;
  const own = x.spin ? poseMatrix({ kind: 'turn', o: x.o, a: x.a }, t) : [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  for (let i = 0; i < 3; i++) own[12 + i] = own[12 + i]! + far * x.a[i]!;
  const M = placeOf(b, poses, x.c);
  return own.map((_, i) => [0, 1, 2, 3].reduce((m, j) => m + M[j * 4 + (i % 4)]! * own[(i >> 2) * 4 + j]!, 0));
}
