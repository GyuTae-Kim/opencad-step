/**
 * 조립 차례 PDF에 적을 말을 화면 언어로(585차 — 내보내기 조각). 옮긴 말은 투영도 워커가 그대로 적으므로(stepwords.ts) 워커에는 사전을 두지 않는다.
 * 언어는 저장을 누른 때의 것이다: 그리는 동안 화면 언어를 바꿔도 한 파일의 말은 섞이지 않는다
 */
import { translate } from '../../site/i18n-core.mjs';
import type { ProjectRequest } from './projectdxf';
import { letters } from './nameink';
import { FRAME, SAID, type StepWords, TABLE } from './stepwords';

const KOREAN: Record<(typeof SAID)[number], string> = {
  page: '조립 {0}단계(모두 {1}단계)',
  sub: '하위 조립 {0}',
  main: '전체 조립',
  many: '- {0}개 만들기(개수는 하나를 만들 때의 것)',
  order: '파일에는 조립 차례가 없습니다. 형상에서 셈한 한 가지 차례이며, 부품마다 이미 놓인 부품에 걸리지 않고 곧게 들어갑니다.',
  start: '먼저 제자리에 놓는 것: {0}.',
  hung: '차례를 알 수 없음: {0}. 서로 물려 곧게 끼울 길을 찾지 못해 함께 그렸습니다.',
  alone: '차례를 알 수 없음: {0}. 다른 부품에 닿지 않습니다.',
  turned: '끼울 부품이 보이도록 다른 방향에서 그렸습니다.',
  later: '이번 단계의 부품은 다음 쪽에 적었습니다.',
  own: '차례는 사람이 정했고, 부품마다 끼우는 방향은 형상에서 셈했습니다.',
  hit: '{0}: 곧게 끼우는 길이 이미 놓인 {1}에 닿습니다.',
};

/** 옮긴 말. 영어면 null(워커가 가진 것) */
export function stepWords(lang: string): StepWords | null {
  if (lang === 'en') return null;
  const tr = (ko: string): string => translate(ko, lang);
  // 일본어 · 중국어 사전은 전각 괄호 앞에 빈칸을 두지 않는다
  const each = (keys: readonly string[], ko: string): [string, string][] => tr(ko).split(/ ?\| ?/).map((v, i) => [keys[i]!, v]);
  return Object.fromEntries([
    ...each(FRAME, '쪽 | 날짜 | 용지 | 그림 | 단위 | 축척 | 파일 | 분해도 | 조립도'),
    ...each(TABLE, '이번 단계의 부품 | 부품표 | 번호 | 이름 | 개수 | * 이 그림에서는 보이지 않음 | (이름 없음) | (하위 조립) | (부품표에 없음)'),
    ...SAID.map((k) => [k, tr(KOREAN[k])]),
  ]) as StepWords;
}
/** 말의 글자를 모두 그릴 수 있는지(라틴 글자는 PDF의 기본 글꼴에 있다) */
export const spelled = (say: StepWords, inks: NonNullable<ProjectRequest['items']>['inks']): boolean => Object.values(say).every((t) => letters(t).every((c) => c <= '\u00ff' || !!inks?.[c]));
