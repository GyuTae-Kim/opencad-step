/**
 * 끼움 표의 파일(591차 — 저장할 때 받는 조각): 자리마다 한 줄인 CSV와, 표제란이 있는 종이에 나눠 적은 표의 PDF. 줄과 값은 화면의 표(fittable.ts)와 같고, 글은 화면 언어로 적는다.
 *
 * 종이는 부품 도면 한 벌(590차 setpaper.ts)의 것과 같은 A4 세로다. 부품은 번호와 이름으로 적어 그 부품표에서 찾을 수 있다. 넣은 한계는 표 위에 적고, 벗어난 줄에는 까닭을 적는다
 */
import { translate } from '../../site/i18n-core.mjs';
import { flat } from './bom';
import { type Fmt, screenLanguage } from './display';
import type { StepDoc } from './doc';
import { toCsv } from './export';
import type { FileNote } from './facedxf';
import { bites, FAULT, faults, fitCsv, type FitLimits, type FitRow, type FitSide, leans } from './fittable';
import type { FitTable } from './fitsview';
import { fmtCount } from './format';
import { inker } from './nameink';
import type { P2 } from './outline';
import { areaOf, PAPERS } from './paper';
import { type Page, pdfFile } from './pdf';
import { placeName } from './panelview';
import { sheetAsk } from './pdfdlg';
import { type Line, Type } from './pdftext';
import { paperName } from './placed';
import { PLAIN, THIN } from './projectpdf';
import { emptySheet, numberSheet, type SetWords } from './setpaper';
import { stepWords } from './stepsay';
import { ENGLISH } from './stepwords';

type File = Omit<FileNote, 'text'> & { text: string };

export function fitCsvFile(d: StepDoc, t: FitTable, l: FitLimits, f: Fmt): File {
  const tr = (ko: string): string => translate(ko, screenLanguage());
  // 화면에 쓰는 이름에는 글의 방향을 가두는 보이지 않는 글자가 있다
  const rows = fitCsv(t.rows, t.ids, l, f, (id) => tr(placeName(d, id)).replace(/[\u2066-\u2069]/g, ''), tr);
  return { text: `\ufeff${toCsv(rows)}`, type: 'text/csv', tail: '-fits.csv', notes: [`끼움 표를 CSV로 저장했습니다: 자리마다 한 줄, 모두 ${fmtCount(rows.length - 1)}줄.`] };
}

/** 종이 mm: 제목 글자, 글줄과 작은 글줄의 높이, 줄의 위아래 여백, 칸의 너비(남는 것은 두 부품) */
const BIG = 4.5;
const ROW = 4.2;
const LESS = 3.4;
const SMALL = 2;
const AIR = 1.3;
const COLS = [17, 17, 18, 17, 13];

export function fitPdf(d: StepDoc, t: FitTable, l: FitLimits, f: Fmt): File {
  let pen: ReturnType<typeof inker> | null = null;
  try {
    pen = inker();
  } catch {
    // 캔버스를 쓸 수 없으면 글자의 유니코드 번호로 적힌다
  }
  const type = new Type(pen);
  const own = screenLanguage();
  const words = stepWords(own);
  // 글자를 그리지 못하게 막는 브라우저에서는 말이 모두 유니코드 번호가 된다: 영어로
  const lang = !words || type.knows(Object.values(words).join('')) ? own : 'en';
  const tr = (ko: string): string => translate(ko, lang);
  const say: SetWords = { say: (lang === own && words) || ENGLISH, material: '', mass: '' };
  const paper = PAPERS.find((p) => p.key === 'A4P')!;
  const file = flat(paperName(d));
  const head = { file, date: sheetAsk({ paper: '', scale: 0 }, d.name).date, unit: f.unit };
  const a = areaOf(paper);
  const pages: Page[] = [];
  let page!: Page;
  let y = 0;
  const put = (text: string | Line, at: P2, h: number, { most = Infinity, right = false, tint = 0 } = {}): void => {
    type.draw(page, typeof text === 'string' ? type.fold(text, h)[0]! : text, at, h, { most, right, tint });
    page.pen(THIN);
  };
  const title = `${tr('끼움 표')} — ${file}`;
  const turn = (): void => {
    page = emptySheet(paper, head, type, say);
    pages.push(page);
    y = a.y + a.h - BIG;
    put(title, [a.x, y], BIG, { most: a.w });
    y -= 4;
  };
  turn();
  const many = (kind: FitRow['kind']): number => t.rows.reduce((n, x) => n + (x.kind === kind ? x.places.length : 0), 0);
  const limit = ([ko, v]: [string, number | null]): string[] => (v === null ? [] : [`${tr(ko)} ${f.len(v)}`]);
  const set = ([['틈 최소', l.min], ['틈 최대', l.max], ['어긋남 최대', l.off]] as [string, number | null][]).flatMap(limit);
  const out = t.rows.filter((x) => faults(x, l).length);
  const said = [
    tr(`축과 구멍 ${fmtCount(many('pin'))}곳 · 맞댄 구멍 ${fmtCount(many('holes'))}곳`),
    set.length ? `${tr('한계')}: ${set.join(' · ')} — ${tr(out.length ? `한계를 벗어난 자리 ${fmtCount(out.reduce((n, x) => n + x.places.length, 0))}곳` : '넣은 한계를 벗어난 자리가 없습니다.')}` : tr('넣은 한계가 없어 벗어난 것을 가리지 않았습니다.'),
    tr('틈은 구멍 지름에서 축 지름을 뺀 값, 어긋남은 두 축 사이의 거리입니다. 번호는 부품표의 번호입니다.'),
  ];
  for (const s of said)
    for (const line of type.fold(s, PLAIN, a.w)) {
      y -= 4.6;
      put(line, [a.x, y], PLAIN);
    }
  y -= 4;

  const wide = (a.w - COLS.reduce((n, v) => n + v, 0)) / 2;
  /** 부품 1 · 부품 2 · 지름 1 · 지름 2 · 틈(맞댄 구멍이면 곧게 지나는 지름) · 어긋남 · 자리 수 */
  const edges = [wide, wide, ...COLS].reduce<number[]>((e, v) => [...e, e[e.length - 1]! + v], [a.x]);
  const side = (s: FitSide): string => `${s.no === null ? '' : `${s.no}  `}${flat(s.name) || tr('(이름 없음)')}${s.body ? ` · ${tr(`바디 ${fmtCount(s.body)}`)}` : ''}`;
  const value = (v: number | null): string => (v === null ? '' : f.lenNum(v));
  for (const kind of ['pin', 'holes'] as const) {
    const rows = t.rows.filter((x) => x.kind === kind);
    if (!rows.length) continue;
    const pin = kind === 'pin';
    const names = [pin ? '끼운 축' : '구멍 1', pin ? '구멍' : '구멍 2', '지름 1', '지름 2', pin ? '틈' : '곧게 지나는 지름', '어긋남', '자리 수'].map((ko, i) => `${tr(ko)}${f.unit && i > 1 && i < 6 ? ` (${f.unit})` : ''}`);
    const heads = names.map((s, i) => type.fold(s, SMALL, edges[i + 1]! - edges[i]! - 2));
    const deep = Math.max(...heads.map((x) => x.length)) * LESS + 2 * AIR;
    const top = (): void => {
      page.line([a.x, y], [a.x + a.w, y]);
      heads.forEach((list, i) => list.forEach((s, k) => put(s, i < 2 ? [edges[i]! + 1, y - AIR - SMALL - 0.4 - k * LESS] : [edges[i + 1]! - 1, y - AIR - SMALL - 0.4 - k * LESS], SMALL, { right: i > 1 })));
      y -= deep;
      page.pen(0.5);
      page.line([a.x, y], [a.x + a.w, y]);
      page.pen(THIN);
    };
    const cells = rows.map((x) => {
      const sides = [x.a, x.b].map((s) => type.fold(side(s), PLAIN, wide - 2));
      // 지름 · 틈 · 어긋남은 칸에 있으니, 나머지 말만 밑에
      const more = [...faults(x, l).map((q) => FAULT[q]), ...(leans(x) ? [`기울기 ${f.num(x.tilt, 3)}°`] : []), ...(x.gap !== null && f.lenNum(x.gap) !== '0' && x.gap < 0 ? ['지름이 겹침'] : []), ...(bites(x) ? ['어긋나서 벽과 겹침'] : []), ...(x.slot & 1 ? ['지름 1은 장공의 폭'] : []), ...(x.slot & 2 ? ['지름 2는 장공의 폭'] : []), ...(x.half ? ['반쪽 벽'] : [])].map(tr).join(' · ');
      const notes = more ? type.fold(more, SMALL, a.w - 4) : [];
      return { x, sides, notes, off: faults(x, l).length > 0, high: Math.max(...sides.map((s) => s.length)) * ROW + notes.length * LESS + 2 * AIR };
    });
    if (y - 12 - deep - cells[0]!.high < a.y) turn();
    y -= pin ? 5 : 9;
    put(tr(pin ? '축과 구멍' : '맞댄 구멍'), [a.x, y], 3.2);
    y -= 2.5;
    top();
    for (const { x, sides, notes, off, high } of cells) {
      if (y - high < a.y) {
        turn();
        y -= 2;
        top();
      }
      const base = y - AIR - PLAIN - 0.6;
      sides.forEach((list, i) => list.forEach((s, k) => put(s, [edges[i]! + 1, base - k * ROW], PLAIN)));
      [value(x.da), value(x.db), value(pin ? x.gap : x.pass), value(x.off), fmtCount(x.places.length)].forEach((s, i) => put(s, [edges[i + 3]! - 1, base], PLAIN, { most: COLS[i]! - 2, right: true }));
      const under = y - AIR - Math.max(...sides.map((s) => s.length)) * ROW;
      notes.forEach((s, k) => put(s, [a.x + 3, under - k * LESS - SMALL - 0.4], SMALL, { tint: off ? 0 : 0.35 }));
      if (off) {
        // 벗어난 줄은 왼쪽에 굵은 선으로도 가린다
        page.pen(0.9);
        page.line([a.x, y - 0.7], [a.x, y - high + 0.7]);
        page.pen(THIN);
      }
      y -= high;
      page.line([a.x, y], [a.x + a.w, y]);
    }
  }
  pages.forEach((p, i) => numberSheet(p, paper, i + 1, pages.length));
  return { text: pdfFile(pages, title, type.fonts), type: 'application/pdf', tail: '-fits.pdf', notes: [`끼움 표를 PDF로 저장했습니다: 모두 ${fmtCount(pages.length)}쪽.`] };
}
