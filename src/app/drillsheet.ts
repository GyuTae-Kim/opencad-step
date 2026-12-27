/**
 * 모든 쪽의 드릴 프로그램을 한 파일로(609차 — 저장할 때 쓰는 셈): 쪽마다의 NC 파일과, 놓는 차례 · 저마다의 원점 · 뚫는 구멍을 적은 표(CSV)를 ZIP 하나에 담는다
 */
import { translate } from '../../site/i18n-core.mjs';
import { buildZip } from '../convert/zip';
import { screenLanguage } from './display';
import type { V3 } from './drillbody';
import { toCsv } from './export';

/** 놓기 하나의 표 줄. 글은 한국어(파일에는 화면의 말로) */
export interface SheetRow {
  program: string;
  up: string;
  rest: string;
  turn: string;
  x: string;
  origin: string;
  /** 모형의 좌표로 본 원점(화면의 단위) */
  at: V3;
  offset: string;
  holes: string[];
  wide: string[];
  /** 부품의 밑으로 나오는 길이(화면의 단위) */
  below: number;
  tools: number[];
}
const tr = (ko: string): string => translate(ko, screenLanguage());
/** 표의 글. left는 뚫지 않는 구멍의 번호와 까닭 */
export function sheetCsv(rows: readonly SheetRow[], left: readonly { tags: string; why: string }[], unit: string): string {
  const u = unit ? ` (${unit})` : '';
  // 표 계산 프로그램이 +로 시작하는 칸을 식으로 읽지 않게 Z+로
  const way = (s: string): string => s.replace(/^([+−])([XYZ])$/, '$2$1');
  const n = (v: number): number => Number(v.toFixed(4)) + 0;
  const head = ['놓는 차례', '프로그램', '위로 놓을 쪽', '받치는 면', '앞 놓기에서', '프로그램의 X축', '원점(X0 Y0)'].map(tr);
  return `\ufeff${toCsv([
    [...head, ...['X', 'Y', 'Z'].map((a) => `${tr(`모형에서 원점의 ${a}`)}${u}`), tr('좌표계'), tr('구멍 수'), tr('뚫는 구멍'), tr('넓은 자리만 파는 구멍'), `${tr('밑으로 나오는 길이')}${u}`, tr('공구 번호'), tr('비고')],
    ...rows.map((r, i) => [i + 1, r.program, way(r.up), tr(r.rest), tr(r.turn), way(r.x), tr(r.origin), ...r.at.map(n), r.offset, r.holes.length + r.wide.length, r.holes.join(' '), r.wide.join(' '), n(r.below), r.tools.join(' '), '']),
    ...left.map((x) => ['', tr('뚫지 않음'), '', '', '', '', '', '', '', '', '', x.tags.split(' ').length, x.tags, '', '', '', x.why.split('\n').map(tr).join(' ')]),
  ])}`;
}
export const sheetZip = (files: readonly { name: string; text: string }[]): Promise<Blob> => {
  const enc = new TextEncoder();
  return buildZip(files.map((x) => ({ name: x.name, data: enc.encode(x.text) })));
};
