/** 555차: 조립과 부품 파일을 이은 문서(join.ts)의 개체 번호 — 화면 · CSV에는 그 파일에 적힌 번호와 파일 이름으로 보인다(파일 하나를 연 문서는 전과 같이 번호만) */
import type { Scene3d } from 'opencad-viewer3d/types';
import type { JoinedPart } from '../part21';
import { fmtCount } from './format';
import { isolateText } from './ftext';

/** 그 파일의 개체 번호와(이은 문서면) 파일 이름 */
export interface EntityId {
  stepId: number;
  file?: string;
}

/** 이은 문서의 파일들(아니면 undefined) */
export const joinedParts = (scene: Scene3d): readonly JoinedPart[] | undefined => (scene.meta as { joined?: JoinedPart[] } | undefined)?.joined;

export function entityOf(parts: readonly JoinedPart[] | undefined, id: number): EntityId {
  const p = parts?.findLast((x) => x.base <= id);
  return p ? { stepId: p.ids ? (p.ids[id - p.base] ?? 0) : id - p.base, file: p.name } : { stepId: id };
}

/** 번호와 파일만(측정 기록 · 자동화 API) */
export const entityId = ({ stepId, file }: EntityId): EntityId => (file ? { stepId, file } : { stepId });

/** 이어 연 문서라는 알림(여는 알림 · 변환 쪽 결과 줄) */
export const joinedNote = (parts: readonly JoinedPart[]): string => `조립 ${isolateText(parts[0]!.name)}에 부품 파일 ${fmtCount(parts.length - 1)}개를 이어 열었습니다`;

/** 「#12」, 이은 문서면 「#12 (bolt.stp)」 */
export const idText = (x: EntityId): string => `#${x.stepId}${x.file ? ` (${isolateText(x.file)})` : ''}`;
