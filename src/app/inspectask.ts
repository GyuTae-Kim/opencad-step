/** 검사표(598차): 화면과 투영도 워커가 주고받는 꼴(타입만). 점과 방향은 모두 부품의 제 좌표(놓인 자리에서 뗀 것 — setjob.ts ownMeshes), 길이는 장면 단위 */
import type { V3 } from '../math';
import type { Hole } from './holes';

/** 구멍 하나의 자리 */
export interface ReadSeat {
  /** 도면의 꼬리표(A1) */
  tag: string;
  at: V3;
  out: V3;
  /** 여는 쪽의 반지름 */
  r: number;
  /** 정면으로 보이는 그림의 왼쪽 아래 귀에서 잰 가로 · 세로(도면의 구멍 표에 적히는 값). 세 그림에 정면으로 보이지 않으면 없다 */
  xy?: [number, number];
}
/** 같은 규격의 구멍들 */
export interface ReadHoles {
  tag: string;
  hole: Pick<Hole, 'd' | 'depth' | 'through' | 'approx' | 'steps' | 'bottom' | 'overlaps' | 'meets'>;
  seats: ReadSeat[];
  /** 그물의 차례(부품의 바디) → 벽의 면 번호들 */
  faces: [body: number, faces: number[]][];
}
export interface PartRead {
  /** 도면의 전체 치수: 앞에서 본 그림의 가로, 위에서 본 그림의 세로, 앞에서 본 그림의 세로 */
  size: V3;
  /** 전체 치수마다 3D에 보일 선(상자의 모서리) */
  spans: [V3, V3][];
  holes: ReadHoles[];
  /** 그림이 제 좌표축과 나란하지 않아 돌린 것이면 돌린 각(도) */
  turned: number;
  /** 구멍을 읽지 못한 바디의 수 */
  unread: number;
}
/** 도면에 붙일 번호 묶음 하나: 전체 치수(axis — 0 가로 · 1 세로 · 2 높이)의 글이나, 한 점. r과 n이면 구멍의 테두리(shaft면 축의 겉), n만이면 평평한 면 위의 점 */
export type Mark = { texts: string[] } & ({ axis: 0 | 1 | 2 } | { axis?: undefined; at: V3; n?: V3; r?: number; shaft?: true });
