/**
 * 조립 차례 PDF에 적는 말(585차 — 순수, DOM 없음. 투영도 워커와 내보내기 조각이 함께 쓴다). 도면(투영도 PDF · DXF)의 글은 영어지만 이 PDF는 사람이 읽는 설명서라 화면 언어로 적는다.
 * 화면 쪽이 옮긴 말과 그 글자의 윤곽선을 넘기고(stepsay.ts), 넘기지 않으면(영어 화면, 글자를 그리지 못하게 막는 브라우저) 아래의 영어다 — 그때는 글이 584차와 바이트까지 같다
 */

/** 짧은 말은 한 줄에 모아 옮긴다: 낱말 하나씩이면 화면의 다른 뜻(「파일」 → Files)과 섞인다 */
export const FRAME = ['sheet', 'date', 'paper', 'view', 'unit', 'scale', 'file', 'exploded', 'assembled'] as const;
export const TABLE = ['parts', 'list', 'no', 'name', 'qty', 'unseen', 'noname', 'group', 'outside'] as const;
export const SAID = ['page', 'sub', 'main', 'many', 'order', 'start', 'hung', 'alone', 'turned', 'later', 'own', 'hit'] as const;
export type StepWords = Record<(typeof FRAME)[number] | (typeof TABLE)[number] | (typeof SAID)[number], string>;

export const ENGLISH: StepWords = {
  sheet: 'Sheet',
  date: 'Date',
  paper: 'Paper',
  view: 'View',
  unit: 'Unit',
  scale: 'Scale',
  file: 'File',
  exploded: 'Exploded',
  assembled: 'Assembled',
  parts: 'Parts for this step',
  list: 'Parts list',
  no: 'NO.',
  name: 'NAME',
  qty: 'QTY',
  unseen: '* Not visible in these views',
  noname: '(no name)',
  group: '(subassembly)',
  outside: '(not in the parts list)',
  page: 'Step {0} of {1}',
  sub: 'Subassembly {0}',
  main: 'Main assembly',
  many: '- make {0} (quantities are for one)',
  order: 'The file holds no assembly order. This is one order worked out from the shapes: each part goes in straight, clear of the parts already in place.',
  start: 'Start with {0} in place.',
  hung: 'Order not known: {0} interlock, so no straight way in was found. They are drawn together.',
  alone: 'Order not known: {0} touch no other part.',
  turned: 'Drawn from another direction, so that the parts going in can be seen.',
  later: 'The parts for this step are listed on the next sheet.',
  own: 'The order was set by a person. The direction each part goes in was worked out from the shapes.',
  hit: '{0}: the straight way in meets {1}, already in place.',
};
/** 하위 조립의 글자: 0 → A, 25 → Z, 26 → AA */
export const letterOf = (i: number): string => (i < 26 ? '' : letterOf(Math.floor(i / 26) - 1)) + String.fromCharCode(65 + (i % 26));
export const fill = (text: string, ...with_: (string | number)[]): string => text.replace(/\{(\d)\}/g, (_, i: string) => String(with_[Number(i)]));

/** 기본 글꼴로 폭까지 아는 글 */
export const PLAIN_TEXT = /^[ -~]*$/;
const EAST = /[\u1100-\u11ff\u2e80-\ud7ff\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\u{1f000}-\u{3ffff}]/u;
/** 표에서 한 글자가 차지하는 폭(글자 높이의 배수 — 아스키는 1, 한글 · 한자 · 가나는 1.5) */
export const isEast = (s: string): boolean => EAST.test(s);
export const wideOf = (s: string): number => (isEast(s) ? 1.5 : 1);

/** 표에 적을 짧은 말: 폭과, 기본 글꼴에 없는 글자가 들었는지 */
export interface Label {
  text: string;
  wide: number;
  face?: true;
}
export const labelOf = (text: string): Label => ({ text, wide: [...text].reduce((n, c) => n + wideOf(c), 0), ...(PLAIN_TEXT.test(text) ? {} : { face: true as const }) });
