/**
 * 555차: 파일이 적은 형상 검증 값(geometric validation property — 이 파일을 만든 CAD가 함께 적은 부피 · 겉넓이 · 무게중심)을 앱이 셈한 값과 견준 글(순수 — 속성 탭 propsview.ts가 줄로 그린다).
 * 같다고 보는 차 = 값의 0.01 %(차를 퍼센트 소수 둘째 자리로 적어 그 밑은 0.00 %다. 파일의 수도 흔히 유효 숫자 몇 자리로 줄여 적는다) + 앱 값의 어림 오차(PhysProps.volumeBound).
 * 어림 오차를 모르는 값(화면용 삼각형으로 잰 것)은 차가 나도 「다름」이라 하지 않고 무엇과 견준 차인지 적는다
 */
export const SAME_REL = 1e-4;

const SAME = '셈한 값과 같음';

/** 부피 · 겉넓이 하나를 견준 글. bound = 앱 값의 어림 오차(모르면 null) */
export function compared(file: number, ours: number, bound: number | null, num: (v: number, digits: number) => string): string {
  const diff = Math.abs(ours - file);
  if (diff <= SAME_REL * Math.abs(file) + (bound ?? 0)) return SAME;
  const pct = num((diff / Math.abs(file)) * 100, 2);
  return bound === null ? `화면용 삼각형으로 잰 값과 차 ${pct}%` : `셈한 값과 다름(차 ${pct}%)`;
}

/** 무게중심: gap = 두 점 사이(장면 단위), size = 외형 크기(같은 단위) */
export function comparedPoint(gap: number, size: number, exact: boolean, text: string): string {
  if (gap <= SAME_REL * size) return SAME;
  return exact ? `셈한 값과 다름(${text} 떨어짐)` : `화면용 삼각형으로 잰 값과 ${text} 떨어짐`;
}

/** 장면 단위로 바꾼 파일의 점을 그 마디의 자리(열 우선 4×4)로 */
export const placed = (p: readonly number[], m: readonly number[] | undefined): number[] =>
  m ? [0, 1, 2].map((k) => m[k]! * p[0]! + m[k + 4]! * p[1]! + m[k + 8]! * p[2]! + m[k + 12]!) : [...p];
