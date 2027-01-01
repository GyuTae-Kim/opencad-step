/**
 * 걸리는 부품의 CSV(603차 — 저장할 때 받는 조각): 간섭 검사는 쌍마다, 움직여 보기는 걸리는 데와 가장 가까워지는 틈마다 한 줄. 값과 말은 화면의 줄과 같고 화면 언어로 적는다.
 * 화면의 목록은 200쌍(100줄)씩 보이지만 파일에는 모두 적는다
 */
import { translate } from '../../site/i18n-core.mjs';
import { type Fmt, screenLanguage } from './display';
import type { StepDoc } from './doc';
import { toCsv } from './export';
import type { FileNote } from './facedxf';
import { fmtCount } from './format';
import type { InterferencePair } from './interference';
import type { MotionAnswer } from './movesweep';
import { placeName } from './panelview';

type File = Omit<FileNote, 'text'> & { text: string };
const tr = (ko: string): string => translate(ko, screenLanguage());
/** 화면에 쓰는 이름에는 글의 방향을 가두는 보이지 않는 글자가 있다 */
const nameOf = (d: StepDoc, id: string): string => tr(placeName(d, id)).replace(/[\u2066-\u2069]/g, '');
const file = (rows: (string | number)[][], tail: string, note: string): File => ({ text: `\ufeff${toCsv(rows)}`, type: 'text/csv', tail, notes: [note] });
const unit = (f: Fmt, pow = ''): string => (f.unit ? ` (${f.unit}${pow})` : '');

/** 간섭 쌍. 겹친 부피를 구하지 못한 쌍은 비운다 */
export function clashCsv(d: StepDoc, pairs: readonly InterferencePair[], f: Fmt): File {
  const vol = (v: number | undefined): number | '' => (v === undefined ? '' : Number((v * f.factor ** 3).toPrecision(7)));
  const rows: (string | number)[][] = [
    [tr('번호'), `${tr('부품')} 1`, `${tr('부품')} 2`, tr('종류'), tr('교차하는 삼각형 쌍 수'), `${tr('겹친 부피')}${unit(f, '³')}`, `${tr('어림의 오차')}${unit(f, '³')}`],
    ...pairs.map((p, i) => [i + 1, nameOf(d, p.a), nameOf(d, p.b), tr(p.inside ? '안에 듦' : p.snug ? '꼭 맞음?' : '간섭'), p.inside ? '' : p.count, vol(p.volume), vol(p.volume === undefined ? undefined : (p.volumeErr ?? 0))]),
  ];
  return file(rows, '-interference.csv', `간섭을 CSV로 저장했습니다: 쌍마다 한 줄, 모두 ${fmtCount(pairs.length)}줄.`);
}

/** 움직여 보기의 답. 돌리면 각(도), 밀면 길이. 답의 자세는 화면의 것(뒤쪽은 음수)이다 */
export function moveCsv(d: StepDoc, answer: MotionAnswer, turn: boolean, sent: readonly string[], faceOf: (k: number, face: number) => string, f: Fmt): File {
  const len = (v: number): number => Number((v * f.factor).toPrecision(7));
  const place = (s: number): number => (turn ? Number(s.toFixed(4)) + 0 : len(s));
  const rows: (string | number)[][] = [
    [tr('움직인 쪽'), tr('종류'), turn ? `${tr('돌린 각')} (°)` : `${tr('민 길이')}${unit(f)}`, tr('움직이는 부품'), tr('걸리는 부품'), `${tr('면')} 1`, `${tr('면')} 2`, `${tr('틈')}${unit(f)}`, `X${unit(f)}`, `Y${unit(f)}`, `Z${unit(f)}`, tr('비고')],
    ...([[answer.up, '앞쪽'], [answer.down, '뒤쪽']] as const).flatMap(([side, way]) =>
      side
        ? [
            ...side.hits.map((x) => [tr(way), tr('걸림'), place(x.s), nameOf(d, sent[x.a]!), nameOf(d, sent[x.b]!), faceOf(x.a, x.fa), faceOf(x.b, x.fb), '', ...x.at.map(len), [...(x.held ? ['처음부터 겹쳐 있던 짝'] : []), ...(x.approx ? ['식이 없는 굽은 면이라 어림값'] : [])].map(tr).join('; ')]),
            ...(side.near ? [[tr(way), tr('가장 가까워지는 틈'), place(side.near.s), nameOf(d, sent[side.near.a]!), nameOf(d, sent[side.near.b]!), '', '', len(side.near.d), ...side.near.q.map(len), side.near.approx ? tr(side.near.approx === 'rim' ? '곡선으로 끝나는 평면의 가장자리라 어림값' : '식이 없는 굽은 면이라 어림값') : '']] : []),
          ]
        : [],
    ),
  ];
  return file(rows, '-motion.csv', `걸리는 부품을 CSV로 저장했습니다: 모두 ${fmtCount(rows.length - 1)}줄.`);
}
