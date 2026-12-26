/** 두께와 빼기 구배(596차): 화면과 워커가 주고받는 꼴(타입만) */
import type { DraftResult } from './draft';
import type { WallAsk, WallResult } from './wall';
import type { V3 } from '../math';
import type { WallShape } from './wallbody';

/** 물음: 재는 바디들과, 장면 단위 → mm. 길이는 장면 단위 */
export type MoldAsk = ({ what: 'wall' } & WallAsk) | { what: 'draft'; dir: V3; limit: number | null };
export type MoldRequest = { id: number; shapes: WallShape[]; mm: number } & MoldAsk;
/** 바디 하나의 답(자리와 길이는 장면 단위, 넓이는 그 제곱). box는 바디를 둘러싼 상자의 두 귀 */
export type MoldBody = { box: [V3, V3] } & ({ wall: WallResult; draft?: undefined } | { draft: DraftResult; wall?: undefined });
export type MoldResponse = { id: number; type: 'progress'; done: number } | { id: number; type: 'mold'; bodies: (MoldBody | null)[] } | { id: number; type: 'error'; message: string };
