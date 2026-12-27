/**
 * 체결 부품 표의 파일(593차 — 저장할 때 받는 조각): 살 목록과 볼트마다의 CSV, 그리고 둘을 함께 적은 A4 세로의 PDF. 줄과 값은 화면의 표(fasttable.ts)와 같고, 글은 화면 언어로 적는다(fastwords.ts).
 * 번호는 부품표의 번호라 부품표 CSV와 부품 도면 한 벌에서 찾을 수 있다
 */
import { translate } from '../../site/i18n-core.mjs';
import { flat } from './bom';
import { type Fmt, screenLanguage } from './display';
import type { StepDoc } from './doc';
import { toCsv } from './export';
import type { FileNote } from './facedxf';
import { boltFaults, type BuyRow, type FastLimits, type Item, type Joint } from './fasttable';
import type { FastTable } from './fastview';
import { CLASH_KIND, DOUBT, FAULT, flagText, itemBits, itemName, kindName, specText } from './fastwords';
import type { FitSide } from './fittable';
import { fmtCount } from './format';
import { inker } from './nameink';
import type { P2 } from './outline';
import { placeName } from './panelview';
import { areaOf, PAPERS } from './paper';
import { type Page, pdfFile } from './pdf';
import { sheetAsk } from './pdfdlg';
import { type Line, Type } from './pdftext';
import { paperName } from './placed';
import { PLAIN, THIN } from './projectpdf';
import { emptySheet, numberSheet, type SetWords } from './setpaper';
import { stepWords } from './stepsay';
import { ENGLISH } from './stepwords';

type File = Omit<FileNote, 'text'> & { text: string };
type Say = (ko: string) => string;

/** 이름과 다른 것의 글 */
const clashText = (x: Item, f: Fmt, tr: Say): string[] => x.clash.map((c) => tr(c.what === 'kind' ? CLASH_KIND[c.name as keyof typeof CLASH_KIND] : c.what === 'd' ? `이름에는 ${c.name}` : `이름의 길이 ${f.len(c.name as number)}`));
const boltNotes = (j: Joint, l: FastLimits, f: Fmt, tr: Say): string[] => [...j.flags.map((q) => tr(flagText(q, f))), ...boltFaults(j, l).map((q) => tr(FAULT[q]))];
const sideNo = (s: FitSide): string => (s.no === null ? s.name : String(s.no));

export function buyCsv(t: Pick<FastTable, 'buy' | 'doubts'>, f: Fmt, tr: Say = (x) => x): (string | number)[][] {
  const u = (ko: string): string => `${tr(ko)}${f.unit ? ` (${f.unit})` : ''}`;
  const n = (v: number | null | undefined): string | number => (v ? Number((v * f.factor).toFixed(5)) + 0 : '');
  return [
    [tr('종류'), tr('호칭'), tr('개수'), tr('번호'), tr('이름'), u('잰 지름'), u('길이'), u('두께'), u('맞변이나 바깥지름'), u('머리 높이'), tr('비고')],
    ...[...t.buy, ...t.doubts].map(({ first: x, items, nos, names }: BuyRow) => {
      const thin = x.kind === 'nut' || x.kind === 'washer';
      const bits = x.kind ? itemBits(x, f).filter((s) => !/^(?:맞변|높이|머리 지름|머리 높이) /.test(s)) : [DOUBT[x.doubt!]];
      return [tr(x.kind ? kindName(x) : '모름'), x.size?.label ?? '', items.length, nos.join('; '), names.join('; ') || tr('(이름 없음)'), n(x.d), n(thin ? 0 : x.long), n(thin ? x.long : 0), n(x.wide), n(x.high && !thin ? x.high : 0), [...bits.map(tr), ...clashText(x, f, tr)].join('; ')];
    }),
  ];
}
export function boltCsv(t: Pick<FastTable, 'bolts' | 'ids' | 'sideOf'>, l: FastLimits, f: Fmt, nameOf: (id: string) => string, tr: Say = (x) => x): (string | number)[][] {
  const u = (ko: string): string => `${tr(ko)}${f.unit ? ` (${f.unit})` : ''}`;
  const n = (v: number | null): string | number => (v === null ? '' : Number((v * f.factor).toFixed(5)) + 0);
  return [
    [tr('번호'), tr('이름'), tr('종류'), tr('호칭'), u('길이'), tr('조인 부품'), u('조이는 두께'), tr('물린 데'), tr('물린 부품'), u('물린 길이'), u('나온 길이'), u('구멍 바닥까지'), tr('와셔(볼트 머리 쪽)'), tr('와셔(너트 쪽)'), u('X'), u('Y'), u('Z'), tr('살펴볼 것')],
    ...t.bolts.flatMap(({ list }) =>
      list.map((j) => {
        const { bolt } = j;
        const many = (l2: readonly number[]): string => l2.map((s) => sideNo(t.sideOf(s))).join('; ');
        const how = [...new Set(j.into.map((q) => tr(q.how === 'nut' ? '너트' : '나사 구멍')))].join('; ');
        return [bolt.side.no ?? '', nameOf(t.ids[bolt.seat]!), tr(kindName(bolt)), bolt.size?.label ?? '', n(bolt.long), many(j.parts), n(j.grip), how, many(j.into.map((q) => q.seat)), n(j.held), n(j.out), n(j.room), j.washers[0].length, j.washers[1].length, ...bolt.found!.o.map(n), boltNotes(j, l, f, tr).join('; ')];
      }),
    ),
  ];
}
export function fastCsvFile(d: StepDoc, t: FastTable, l: FastLimits, f: Fmt, what: 'buy' | 'bolts'): File {
  const tr: Say = (ko) => translate(ko, screenLanguage());
  const buy = what === 'buy';
  // 화면에 쓰는 이름에는 글의 방향을 가두는 보이지 않는 글자가 있다
  const rows = buy ? buyCsv(t, f, tr) : boltCsv(t, l, f, (id) => tr(placeName(d, id)).replace(/[\u2066-\u2069]/g, ''), tr);
  return { text: `\ufeff${toCsv(rows)}`, type: 'text/csv', tail: buy ? '-fasteners.csv' : '-bolts.csv', notes: [buy ? `체결 부품의 살 목록을 CSV로 저장했습니다: 모두 ${fmtCount(rows.length - 1)}줄.` : `볼트마다의 표를 CSV로 저장했습니다: 볼트마다 한 줄, 모두 ${fmtCount(rows.length - 1)}줄.`] };
}

/** 종이 mm: 제목 글자, 글줄과 작은 글줄의 높이, 줄의 위아래 여백 */
const BIG = 4.5;
const ROW = 4.2;
const LESS = 3.4;
const SMALL = 2;
const AIR = 1.3;

export function fastPdf(d: StepDoc, t: FastTable, l: FastLimits, f: Fmt): File {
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
  const tr: Say = (ko) => translate(ko, lang);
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
  const title = `${tr('체결 부품 표')} — ${file}`;
  const turn = (): void => {
    page = emptySheet(paper, head, type, say);
    pages.push(page);
    y = a.y + a.h - BIG;
    put(title, [a.x, y], BIG, { most: a.w });
    y -= 4;
  };
  turn();
  const limits = ([['나사 구멍에 물린 길이 최소(지름의 배)', l.held === null ? null : f.num(l.held, 3)], ['너트 밖으로 나온 길이 최소', l.least === null ? null : f.len(l.least)], ['너트 밖으로 나온 길이 최대', l.most === null ? null : f.len(l.most)]] as const).flatMap(([ko, v]) => (v === null ? [] : [`${tr(ko)} ${v}`]));
  const said = [
    tr('번호는 부품표의 번호입니다. 종류와 규격은 형상에서 읽은 것이고, 이름에 적힌 것과 다르면 둘 다 적습니다.'),
    ...(t.bolts.length ? [tr('조이는 두께는 머리 밑에서 첫 너트나 나사 구멍의 입구까지이고, 접시머리는 머리 위에서 잽니다. 조이는 두께와 물린 길이, 나온 길이를 더하면 볼트의 길이입니다.')] : []),
    ...(limits.length ? [`${tr('한계')}: ${limits.join(' · ')}`] : []),
  ];
  for (const s of said)
    for (const line of type.fold(s, PLAIN, a.w)) {
      y -= 4.6;
      put(line, [a.x, y], PLAIN);
    }

  /** 제목과 칸들의 표 하나. len이면 이름 뒤에 길이의 단위를 적는다. 너비가 0인 칸들은 남는 것을 나눠 갖는다. 너비는 독일어 머리가 낱말 가운데서 끊기지 않는 만큼 */
  const table = (name: string, cols: readonly (readonly [ko: string, wide: number, right?: true | 'len'])[], rows: readonly { cells: string[]; notes: string[]; off: boolean }[]): void => {
    if (!rows.length) return;
    const free = (a.w - cols.reduce((n, c) => n + c[1], 0)) / cols.filter((c) => !c[1]).length;
    const wide = cols.map((c) => c[1] || free);
    const edges = wide.reduce<number[]>((e, v) => [...e, e[e.length - 1]! + v], [a.x]);
    const heads = cols.map(([ko], i) => type.fold(`${tr(ko)}${cols[i]![2] === 'len' && f.unit ? ` (${f.unit})` : ''}`, SMALL, wide[i]! - 2));
    const deep = Math.max(...heads.map((x) => x.length)) * LESS + 2 * AIR;
    const cell = (s: string | Line, i: number, base: number, h: number): void => put(s, [cols[i]![2] ? edges[i + 1]! - 1 : edges[i]! + 1, base], h, { most: wide[i]! - 2, right: !!cols[i]![2] });
    const top = (): void => {
      page.line([a.x, y], [a.x + a.w, y]);
      heads.forEach((list, i) => list.forEach((s, k) => cell(s, i, y - AIR - SMALL - 0.4 - k * LESS, SMALL)));
      y -= deep;
      page.pen(0.5);
      page.line([a.x, y], [a.x + a.w, y]);
      page.pen(THIN);
    };
    const made = rows.map(({ cells, notes, off }) => {
      const lines = cells.map((s, i) => type.fold(s, PLAIN, wide[i]! - 2));
      const under = notes.length ? type.fold(notes.join(' · '), SMALL, a.w - 4) : [];
      return { lines, under, off, high: Math.max(...lines.map((x) => x.length)) * ROW + under.length * LESS + 2 * AIR };
    });
    if (y - 14 - deep - made[0]!.high < a.y) turn();
    y -= 9;
    put(tr(name), [a.x, y], 3.2);
    y -= 2.5;
    top();
    for (const { lines, under, off, high } of made) {
      if (y - high < a.y) {
        turn();
        y -= 2;
        top();
      }
      const base = y - AIR - PLAIN - 0.6;
      lines.forEach((list, i) => list.forEach((s, k) => cell(s, i, base - k * ROW, PLAIN)));
      const low = y - AIR - Math.max(...lines.map((x) => x.length)) * ROW;
      under.forEach((s, k) => put(s, [a.x + 3, low - k * LESS - SMALL - 0.4], SMALL, { tint: off ? 0 : 0.35 }));
      if (off) {
        // 살펴볼 줄은 왼쪽에 굵은 선으로도 가린다
        page.pen(0.9);
        page.line([a.x, y - 0.7], [a.x, y - high + 0.7]);
        page.pen(THIN);
      }
      y -= high;
      page.line([a.x, y], [a.x + a.w, y]);
    }
  };
  const v = (x: number | null): string => (x === null ? '—' : f.lenNum(x));
  const names = (x: BuyRow): string => x.names.map((s) => flat(s) || tr('(이름 없음)')).join(', ');
  table('살 목록', [['번호', 20], ['종류와 규격', 62], ['이름', 0], ['개수', 15, true]], t.buy.map((x) => ({ cells: [x.nos.join(', '), tr(itemName(x.first, f)), names(x), fmtCount(x.items.length)], notes: [...itemBits(x.first, f).map(tr), ...clashText(x.first, f, tr)], off: x.first.clash.length > 0 })));
  table('볼트마다', [['번호', 12], ['종류와 규격', 0], ['조인 부품', 22], ['조이는 두께', 19, 'len'], ['물린 길이', 23.5, 'len'], ['나온 길이', 18, 'len'], ['와셔', 14, true], ['개수', 16, true]], t.bolts.map(({ first: j, list }) => {
    const notes = boltNotes(j, l, f, tr);
    const into = j.into.length ? [`${tr(j.into.some((q) => q.how === 'nut') ? '너트' : '나사 구멍')} ${j.into.map((q) => sideNo(t.sideOf(q.seat))).join(', ')}`] : [];
    return { cells: [sideNo(j.bolt.side), tr(itemName(j.bolt, f)), j.parts.map((s) => sideNo(t.sideOf(s))).join(', ') || '—', v(j.grip), v(j.held), j.into.some((q) => q.how === 'nut') ? v(j.out) : '—', `${fmtCount(j.washers[0].length)} + ${fmtCount(j.washers[1].length)}`, fmtCount(list.length)], notes: [...into, ...(j.room === null || j.room < 0 ? [] : [tr(`구멍 바닥까지 ${f.len(j.room)}`)]), ...notes], off: notes.length > 0 };
  }));
  table('체결 부품인지 모름', [['번호', 20], ['이름', 0], ['잰 지름과 길이', 44], ['개수', 15, true]], t.doubts.map((x) => ({ cells: [x.nos.join(', '), names(x), x.first.found ? specText(x.first, f) : '—', fmtCount(x.items.length)], notes: [tr(DOUBT[x.first.doubt!]), ...clashText(x.first, f, tr)], off: false })));
  pages.forEach((p, i) => numberSheet(p, paper, i + 1, pages.length));
  return { text: pdfFile(pages, title, type.fonts), type: 'application/pdf', tail: '-fasteners.pdf', notes: [`체결 부품 표를 PDF로 저장했습니다: 모두 ${fmtCount(pages.length)}쪽.`] };
}
