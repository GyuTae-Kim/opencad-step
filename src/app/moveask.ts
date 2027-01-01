/** 움직여 보기(597차): 화면과 워커가 주고받는 꼴과, 둘이 함께 쓰는 자세의 행렬 */
import type { LinkAsk, LinkHits } from './linksweep';
import type { MotionAnswer, MotionAsk } from './movesweep';

export type V3 = [number, number, number];
/** 물음: 셈(run)은 한 번, 그 뒤 자세마다 지금 겹친 것(pose). hold는 셈하지 않고 바디들만 맡긴다 */
export type MoveRequest =
  | ({ id: number; type: 'run' | 'hold' } & MotionAsk)
  /** 이어 움직이기(621차): 기구와 바디들, 보려는 틈(장면 단위 — 622차). linkhold는 셈하지 않고 자세마다 겹친 것만 답한다 */
  | ({ id: number; type: 'links' | 'linkhold'; gap: number | null } & LinkAsk)
  /** 걸리는 데는 그대로 두고 다른 틈으로 다시 */
  | { id: number; type: 'gap'; gap: number | null }
  | { id: number; type: 'pose'; s: number; pairs: [number, number][] };
export type MoveResponse =
  | { id: number; type: 'progress'; done: number; total: number }
  /** seeking이면 걸리는 데까지의 답이다: 틈을 찾아 한 번 더 답한다 */
  | { id: number; type: 'moved'; answer: MotionAnswer; seeking?: true }
  /** 이어 움직이는 동안 걸리는 데: 그때까지의 답과, 걸리는 데를 다 보았는지 · 가까워지는 틈까지 다 보았는지 */
  | { id: number; type: 'linked'; answer: LinkHits; done: boolean; all: boolean }
  | { id: number; type: 'pose'; pairs: [number, number][] }
  | { id: number; type: 'error'; message: string };

/** 축 위의 점 o를 지나는 a 둘레로 s(라디안)만큼 돌리거나, a 쪽으로 s만큼 미는 행렬(열 우선 4×4) */
export function poseMatrix({ kind, o, a }: { kind: 'turn' | 'slide'; o: V3; a: V3 }, s: number): number[] {
  if (kind === 'slide') return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, a[0] * s, a[1] * s, a[2] * s, 1];
  const [c, k] = [Math.cos(s), Math.sin(s)];
  const [x, y, z] = a;
  const t = 1 - c;
  const m = [c + x * x * t, z * k + x * y * t, -y * k + x * z * t, 0, -z * k + x * y * t, c + y * y * t, x * k + y * z * t, 0, y * k + x * z * t, -x * k + y * z * t, c + z * z * t, 0, 0, 0, 0, 1];
  for (let r = 0; r < 3; r++) m[12 + r] = o[r]! - (m[r]! * o[0] + m[4 + r]! * o[1] + m[8 + r]! * o[2]);
  return m;
}
/** 행렬로 옮긴 점(dir이면 방향) */
export const posed = (m: readonly number[], p: ArrayLike<number>, dir = false): V3 => [0, 1, 2].map((r) => m[r]! * p[0]! + m[4 + r]! * p[1]! + m[8 + r]! * p[2]! + (dir ? 0 : m[12 + r]!)) as V3;
