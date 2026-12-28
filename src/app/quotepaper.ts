/**
 * 가공 견적의 파일(592차 — 견적 조각): 부품마다 한 줄인 CSV와, 표제란이 있는 A4 가로 종이의 PDF. 줄과 금액은 화면의 표(quoteview.ts)와 같고, 글은 화면 언어로 적는다.
 * 넣지 않은 값의 몫은 0이 아니라 「값 없음」, 값은 넣었는데 수를 모르는 것은 빈칸과 그 까닭이다
 */
import { translate } from '../../site/i18n-core.mjs';
import { flat } from './bom';
import { type Fmt, sceneMm, screenLanguage } from './display';
import type { StepDoc } from './doc';
import { toCsv } from './export';
import type { FileNote } from './facedxf';
import { memory as press } from './flatjob';
import { fmtCount } from './format';
import { inker } from './nameink';
import type { P2 } from './outline';
import { areaOf, PAPERS } from './paper';
import { type Page, pdfFile } from './pdf';
import { sheetAsk } from './pdfdlg';
import { type Line, Type } from './pdftext';
import { massText } from './physics';
import { paperName } from './placed';
import { PLAIN, THIN } from './projectpdf';
import { type BodyStock, endWords, formText, grown, holeText, LACK, type Priced, type Prices, type QuoteRow, remarksOf, sizeText, sumsOf, type Term, TERMS, TURN, turnsFor, turnsIn, turnText } from './quote';
import { emptySheet, numberSheet, type SetWords } from './setpaper';
import { stepWords } from './stepsay';
import { ENGLISH } from './stepwords';
import { nested } from './nestask';
import { nestLine } from './nestline';
import { weldLine } from './weldline';

type File = Omit<FileNote, 'text'> & { text: string };
export interface Quoted {
  row: QuoteRow;
  cost: Priced;
  /** 앞 판의 같은 종류(595차). null이면 새 부품, 앞 판을 고르지 않았으면 없다 */
  was?: Quoted | null;
}
/** 앞 판(595차): 파일 이름과, 앞 판에만 있는 종류들 */
export interface Past {
  name: string;
  gone: Quoted[];
}
/** 옮길 글과 그 뒤에 그대로 적는 값 */
type Bit = [ko: string, value?: string];
const kgText = (f: Pick<Fmt, 'num'>) => (v: number): string => massText(v, (n, g) => f.num(n, g));
/** 줄 하나가 앞 판에서 어떻게 달라졌는지의 글 조각들 */
export const turnBits = (x: Quoted, f: Pick<Fmt, 'num' | 'len'>): Bit[] => (x.was === undefined ? [] : x.was === null ? [['새 부품']] : turnsFor(x, x.was).map((t): Bit => [TURN[t.key], turnText(t, f, kgText(f))]));
/** 모두 더한 것이 달라진 만큼(turns)과, 모르는 부품이 있어 견주지 않은 양의 이름들(lost) */
export function pastBits(list: readonly Quoted[], past: Past, f: Pick<Fmt, 'num' | 'len'>): { turns: Bit[]; lost: string[] } {
  const { turns, lost } = turnsIn(list.map((now) => ({ now, was: now.was ?? null })), past.gone);
  return { turns: turns.map((t): Bit => [TURN[t.key], turnText(t, f, kgText(f))]), lost: lost.flatMap((k) => (k === 'all' ? [] : [TURN[k]])) };
}
export const PAST = { sum: '앞 판과 견준 합:', same: '앞 판과 견준 합이 같습니다.', lost: '모르는 부품이 있어 견주지 않은 것:', gone: '앞 판에만 있는 부품' } as const;
export const PRICE: Record<Term, string> = { kg: '소재 1 kg', metre: '자르는 길이 1 m', hole: '구멍 1개', bend: '굽힘 1곳', part: '부품 1개' };
const SHARE: Record<Term, string> = { kg: '소재 금액', metre: '자르는 금액', hole: '구멍 금액', bend: '굽힘 금액', part: '부품마다 금액' };
export const NONE = '값 없음';

/** 바디가 여럿이면 하나씩 이은 소재의 글 */
export const stockText = (r: QuoteRow, num: (v: number) => string, word: (ko: string) => string, by = 0): string => r.bodies.map((b) => `${word(formText(b))} ${sizeText(b, num, grown(b, by))}${b.n > 1 ? ` ×${fmtCount(b.n)}` : ''}`).join(' + ');

export function quoteCsv(d: StepDoc, list: readonly Quoted[], p: Prices, f: Pick<Fmt, 'factor' | 'unit' | 'lenNum' | 'deg' | 'num' | 'len'>, label: (ko: string) => string = (x) => x, past?: Past): (string | number)[][] {
  const u = (ko: string, pow = ''): string => `${label(ko)}${f.unit ? ` (${f.unit}${pow})` : ''}`;
  const n = (v: number | null | undefined, k = 1): string | number => (v === null || v === undefined || !Number.isFinite(v) ? '' : Number((v * f.factor ** k).toPrecision(12)));
  const size = (b: BodyStock | null, by: number): (string | number)[] => {
    if (!b) return ['', '', '', '', '', ''];
    const [x, y, z] = grown(b, by);
    const [wide, high, long] = b.form === 'round' ? [] : b.form === 'tube' ? [] : b.form === 'plate' || b.form === 'sheet' ? [z, y, null] : [x, y, z];
    return [n(b.form === 'round' || b.form === 'tube' ? x : null), n(b.form === 'tube' ? y : null), n(b.form === 'plate' || b.form === 'sheet' ? x : null), n(wide), n(high), n(b.form === 'round' ? y : b.form === 'tube' ? z : long)];
  };
  const more = p.margin > 0;
  /** 615차: 「칠할 넓이」에서 켰을 때만 — 번호마다 하나의 칠할 넓이 */
  const coated = d.coat?.painted() ?? null;
  const mm = sceneMm(d.scene.units);
  const sum = sumsOf(list);
  const head = [
    ...['번호', '이름', '제품 번호', '개수', '재질'].map(label),
    `${label('밀도')} (g/cm³)`,
    label('소재의 꼴'),
    ...['지름', '안지름', '두께', '소재 가로', '소재 세로', '길이'].map((ko) => u(ko)),
    u('단면적', '²'),
    label('끝 각'),
    ...(more ? [u('여유를 더한 소재')] : []),
    `${label('소재 무게')} (kg)`,
    `${label('부품 무게')} (kg)`,
    u('겉넓이', '²'),
    ...(coated ? [u('칠할 넓이', '²')] : []),
    label('구멍 수'),
    label('구멍 규격'),
    u('바깥 자르는 길이'),
    u('안쪽 자르는 길이'),
    label('안쪽 윤곽 수'),
    label('굽힘 수'),
    ...TERMS.map((t) => `${label(SHARE[t])}${p[t] === null ? '' : ` (${p[t]})`}`),
    label('개당 금액'),
    label('금액'),
    ...(past ? [label('개수(앞 판)'), `${label('소재 무게 합 증감')} (kg)`, u('자르는 길이 합 증감'), label('구멍 수 합 증감'), label('굽힘 수 합 증감'), label('금액 증감')] : []),
    label('비고'),
  ];
  /** 앞 판에서 늘고 준 양의 칸들(줄 하나 · 빠진 부품 하나 · 모두): 달라지지 않았으면 0, 한쪽이라도 모르면 빈칸 */
  const moves = (now: readonly Quoted[], gone: readonly Quoted[]): (string | number)[] => {
    const { turns, lost } = turnsIn(now.map((x) => ({ now: x, was: x.was ?? null })), gone);
    return [
      [...now.flatMap((x) => x.was ?? []), ...gone].reduce((k, x) => k + x.row.count, 0),
      ...(['stockKg', 'cut', 'holes', 'bends', 'all'] as const).map((key) => { const t = turns.find((x) => x.key === key); return t ? (key === 'cut' ? n(t.now - t.was) : Number((t.now - t.was).toPrecision(9))) : lost.includes(key) ? '' : 0; }),
    ];
  };
  const rows = list.map((x) => {
    const { row: r, cost } = x;
    const one = r.bodies.length === 1 && r.bodies[0]!.n === 1 && !r.lost ? r.bodies[0]! : null;
    const many = r.bodies.reduce((k, b) => k + b.n, 0);
    return [
      r.no,
      r.name || (r.id ? r.id : label('(이름 없음)')),
      r.id,
      r.count,
      r.material,
      r.rho ? Number((r.rho / 1000).toPrecision(12)) : '',
      one ? label(formText(one)) : many > 1 ? label(`바디 ${fmtCount(many)}`) : '',
      ...size(one, 0),
      n(one?.section, 2),
      one ? endWords(one, (v) => f.deg(v)) : '',
      ...(more ? [stockText(r, f.lenNum.bind(f), label, p.margin)] : []),
      cost.stockKg ?? '',
      r.kg ?? '',
      n(r.area, 2),
      ...(coated ? [n(coated.get(r.no), 2)] : []),
      r.drilled ?? '',
      (r.holes ?? []).map((x) => holeText(x, f, label)).join('; '),
      r.uncut ? '' : n(r.cut?.outer),
      r.uncut ? '' : n(r.cut?.inner),
      r.uncut || !r.cut ? '' : r.cut.windows,
      r.lost ? '' : r.bends,
      ...TERMS.map((t) => (cost.terms[t] === null ? label(NONE) : Number.isNaN(cost.terms[t]) ? '' : cost.terms[t]!)),
      cost.each ?? '',
      cost.all ?? '',
      ...(past ? moves([x], []) : []),
      [...(one || !r.bodies.length ? [] : [stockText(r, f.lenNum.bind(f), label)]), ...remarksOf(r).map(label), ...cost.lacks.map((x) => label(LACK[x]))].filter((s, i, all) => all.indexOf(s) === i).join('; '),
    ];
  });
  const last = head.map((): string | number => '');
  last[1] = label('합계');
  last[3] = sum.pieces;
  last[head.length - (past ? 8 : 2)] = sum.all ?? '';
  if (past) moves(list, past.gone).forEach((v, i) => (last[head.length - 7 + i] = v));
  const lost = (past?.gone ?? []).map((x) => {
    const line = head.map((): string | number => '');
    [line[1], line[2], line[3], line[4]] = [x.row.name || x.row.id || label('(이름 없음)'), x.row.id, 0, x.row.material];
    moves([], [x]).forEach((v, i) => (line[head.length - 7 + i] = v));
    line[head.length - 1] = label(PAST.gone);
    return line;
  });
  const notes = [...(sum.out ? [label(`금액을 셈하지 못한 부품 ${fmtCount(sum.out)}종은 뺐습니다.`)] : []), ...(Number.isFinite(mm) ? [] : [label(LACK.unit)])];
  last[head.length - 1] = notes.join('; ');
  // 용접은 부품 하나의 몫이 아니라 합 앞에 따로 한 줄로(603차)
  const weld = weldLine(d, f);
  const seams = head.map((): string | number => '');
  if (weld) [seams[1], seams[3], seams[head.length - 1]] = [label('용접'), d.weld!.total().sums.places, weld.map(label).join('; ')];
  // 원판의 장수도(606차)
  const plates = nestLine(d, f);
  const plate = head.map((): string | number => '');
  if (plates) [plate[1], plate[3], plate[head.length - 1]] = [label('원판'), nested.get(d)!.reduce((m, t) => m + t.sum.sheets, 0), plates.map(label).join('; ')];
  return [head, ...rows, ...lost, ...(weld ? [seams] : []), ...(plates ? [plate] : []), last];
}
export function quoteCsvFile(d: StepDoc, list: readonly Quoted[], p: Prices, f: Fmt, past?: Past): File {
  const tr = (ko: string): string => translate(ko, screenLanguage());
  return { text: `\ufeff${toCsv(quoteCsv(d, list, p, f, tr, past))}`, type: 'text/csv', tail: '-quote.csv', notes: [`가공 견적 표를 CSV로 저장했습니다: 부품 ${fmtCount(list.length)}종.`] };
}

/** 종이 mm: 제목 글자, 글줄과 작은 글줄의 높이, 줄의 위아래 여백 */
const BIG = 4.5;
const ROW = 4.2;
const LESS = 3.4;
const SMALL = 2;
const AIR = 1.3;
/** 칸의 너비: 번호 · (이름은 남는 것) · 개수 · 소재 · 소재 무게 · 부품 무게 · 겉넓이 · 구멍 · 자르는 길이 · 굽힘 · 개당 금액 · 금액 */
const COLS = [11, 0, 15, 50, 19, 19, 21, 17, 22, 17, 20, 22];

export function quotePdf(d: StepDoc, list: readonly Quoted[], p: Prices, f: Fmt, off: number, past?: Past): File {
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
  const paper = PAPERS.find((x) => x.key === 'A4')!;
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
  const title = `${tr('가공 견적 표')} — ${file}`;
  const turn = (): void => {
    page = emptySheet(paper, head, type, say);
    pages.push(page);
    y = a.y + a.h - BIG;
    put(title, [a.x, y], BIG, { most: a.w });
    y -= 4;
  };
  turn();
  const kg = (v: number | null): string => (v === null ? '' : massText(v, (x, q) => f.num(x, q)));
  const money = (v: number | null): string => (v === null ? '' : f.num(v, 2));
  const sum = sumsOf(list);
  const joined = (l: readonly Bit[]): string => l.map(([ko, v]) => `${tr(ko)}${v ? ` ${v}` : ''}`).join(' · ');
  const told = (x: Past): string[] => { const { turns, lost } = pastBits(list, x, f); return [turns.length ? `${tr(PAST.sum)} ${joined(turns)}` : tr(PAST.same), ...(lost.length ? [`${tr(PAST.lost)} ${lost.map(tr).join(' · ')}`] : [])]; };
  const said = [
    [...TERMS.map((t) => `${tr(PRICE[t])}: ${p[t] === null ? tr(NONE) : f.num(p[t], 4)}`), `${tr('여유(한쪽)')}: ${f.len(p.margin)}`].join(' · '),
    [tr(`부품 ${fmtCount(sum.kinds)}종 · ${fmtCount(sum.pieces)}개`), ...sumWords(sum, f).facts.map(tr)].join(' · '),
    [...sumWords(sum, f).notes, ...(off ? [`끈 부품 ${fmtCount(off)}종은 넣지 않았습니다.`] : [])].map(tr).join(' '),
    (weldLine(d, f) ?? []).map(tr).join(' · '),
    (nestLine(d, f) ?? []).map(tr).join(' · '),
    ...(past ? [`${tr('앞 판:')} ${flat(past.name)}`, ...told(past)] : []),
    ...LEGEND.map(tr),
    ...(list.some((x) => x.row.folded) ? [tr(foldNote(f))] : []),
  ];
  for (const s of said.filter(Boolean))
    for (const line of type.fold(s, PLAIN, a.w)) {
      y -= 4.6;
      put(line, [a.x, y], PLAIN);
    }
  y -= 4;

  const coated = d.coat?.painted() ?? null;
  const name = a.w - COLS.reduce((k, v) => k + v, 0);
  const wide = COLS.map((v) => v || name);
  const edges = wide.reduce<number[]>((e, v) => [...e, e[e.length - 1]! + v], [a.x]);
  const left = (i: number): boolean => i < 2 || i === 3;
  /** 소재는 앞 칸의 개수에서 조금 띄운다 */
  const from = (i: number): number => edges[i]! + (i === 3 ? 4 : 1);
  const unit = f.unit ? ` (${f.unit})` : '';
  const names = [tr('번호'), tr('이름'), tr('개수'), `${tr(p.margin ? '여유를 더한 소재' : '소재')}${unit}`, tr('소재 무게'), tr('부품 무게'), `${tr(coated ? '칠할 넓이' : '겉넓이')}${f.unit ? ` (${f.unit}²)` : ''}`, tr('구멍 수'), `${tr('자르는 길이')}${unit}`, tr('굽힘 수'), tr('개당 금액'), tr('금액')];
  const heads = names.map((s, i) => type.fold(s, SMALL, wide[i]! - 2));
  const deep = Math.max(...heads.map((x) => x.length)) * LESS + 2 * AIR;
  const top = (): void => {
    page.line([a.x, y], [a.x + a.w, y]);
    heads.forEach((l, i) => l.forEach((s, k) => put(s, [left(i) ? from(i) : edges[i + 1]! - 1, y - AIR - SMALL - 0.4 - k * LESS], SMALL, { right: !left(i) })));
    y -= deep;
    page.pen(0.5);
    page.line([a.x, y], [a.x + a.w, y]);
    page.pen(THIN);
  };
  top();
  for (const x of list) {
    const { row: r, cost } = x;
    const part = r.name && r.id && r.id !== r.name ? `${r.name} (${r.id})` : r.name || r.id || tr('(이름 없음)');
    const cells = [type.fold(part, PLAIN, wide[1]! - 2), type.fold(stockText(r, (v) => f.lenNum(v), tr, p.margin), PLAIN, wide[3]! - 5)];
    const turned = joined(turnBits(x, f));
    const notes = [
      ...(turned ? [`${tr('앞 판에서:')} ${turned}`] : []),
      ...(r.holes?.length ? [`${tr('구멍')}: ${r.holes.map((x) => holeText(x, f, tr)).join(', ')}`] : []),
      [...r.bodies.flatMap((b) => (b.ends ? [tr(`끝 각 ${endWords(b, (v) => f.deg(v))}`)] : [])), ...(r.cut && !r.uncut && r.cut.windows ? [tr(`안쪽 윤곽 ${fmtCount(r.cut.windows)}곳 ${f.len(r.cut.inner)}`)] : []), ...remarksOf(r).map(tr), ...cost.lacks.map((x) => `${tr('금액 없음:')} ${tr(LACK[x])}`)].join(' · '),
    ].flatMap((s) => (s ? type.fold(s, SMALL, a.w - 14) : []));
    const lines = Math.max(...cells.map((x) => x.length));
    const high = lines * ROW + notes.length * LESS + 2 * AIR;
    if (y - high < a.y) {
      turn();
      y -= 2;
      top();
    }
    const base = y - AIR - PLAIN - 0.6;
    put(String(r.no), [edges[0]! + 1, base], PLAIN, { most: wide[0]! - 2 });
    cells.forEach((l, i) => l.forEach((s, k) => put(s, [from(i ? 3 : 1), base - k * ROW], PLAIN)));
    const cut = r.uncut || !r.cut ? '' : f.lenNum(r.cut.outer + r.cut.inner);
    ([[2, fmtCount(r.count)], [4, kg(cost.stockKg)], [5, kg(r.kg)], [6, (coated ? coated.get(r.no) : r.area) == null ? '' : f.tiny(coated ? coated.get(r.no) : r.area, 2)], [7, r.drilled === null ? '' : fmtCount(r.drilled)], [8, cut], [9, r.lost ? '' : fmtCount(r.bends)], [10, money(cost.each)], [11, money(cost.all)]] as const).forEach(([i, s]) => s && put(s, [edges[i + 1]! - 1, base], PLAIN, { most: wide[i]! - 2, right: true }));
    notes.forEach((s, k) => put(s, [edges[1]! + 1, y - AIR - lines * ROW - k * LESS - SMALL - 0.4], SMALL, { tint: 0.35 }));
    y -= high;
    page.line([a.x, y], [a.x + a.w, y]);
  }
  for (const { row: r, cost } of past?.gone ?? []) {
    const said = type.fold(`${tr(PAST.gone)}: ${r.name || r.id || tr('(이름 없음)')} ×${fmtCount(r.count)}${cost.stockKg === null ? '' : ` · ${tr('소재 무게')} ${kg(cost.stockKg * r.count)}`}${cost.all === null ? '' : ` · ${tr('금액')} ${money(cost.all)}`}`, PLAIN, a.w - 14);
    const high = said.length * ROW + 2 * AIR;
    if (y - high < a.y) turn();
    said.forEach((s, k) => put(s, [edges[1]! + 1, y - AIR - PLAIN - 0.6 - k * ROW], PLAIN));
    y -= high;
    page.line([a.x, y], [a.x + a.w, y]);
  }
  if (sum.all !== null) {
    if (y - ROW - 2 * AIR < a.y) turn();
    const base = y - AIR - PLAIN - 0.6;
    put(tr('합계'), [edges[1]! + 1, base], PLAIN);
    put(money(sum.all), [edges[12]! - 1, base], PLAIN, { most: wide[10]! + wide[11]! - 2, right: true });
  }
  pages.forEach((x, i) => numberSheet(x, paper, i + 1, pages.length));
  return { text: pdfFile(pages, title, type.fonts), type: 'application/pdf', tail: '-quote.pdf', notes: [`가공 견적 표를 PDF로 저장했습니다: 모두 ${fmtCount(pages.length)}쪽.`] };
}

/** 합의 글 조각들과, 합에서 뺀 것 */
export function sumWords(s: ReturnType<typeof sumsOf>, f: Pick<Fmt, 'num'>): { facts: string[]; notes: string[] } {
  const kg = (v: number): string => massText(v, (x, q) => f.num(x, q));
  return {
    facts: [...(s.stockKg ? [`소재 무게 합 ${kg(s.stockKg)}`, `부품 무게 합 ${kg(s.kg)}`] : []), ...(s.all === null ? [] : [`금액 합 ${f.num(s.all, 2)}`])],
    notes: [...(s.noKg ? [`무게를 모르는 부품 ${fmtCount(s.noKg)}종은 뺐습니다.`] : []), ...(s.out ? [`금액을 셈하지 못한 부품 ${fmtCount(s.out)}종은 뺐습니다.`] : [])],
  };
}
/** 표를 읽는 법(화면과 종이가 같다) */
export const LEGEND: readonly string[] = [
  '판은 두께가 너비의 ¼까지인 것이고, 관은 안지름이 바깥지름의 반 이상인 것입니다. 관의 안쪽은 구멍으로 세지 않습니다. 판과 판금의 크기는 가로 × 세로 × 두께이고, 그 밖은 길이가 끝에 옵니다.',
  '「면에 맞춘 크기」라고 적은 것은 비스듬히 놓으면 더 작은 소재에 들어갈 수도 있습니다. 그 밖은 더 작은 같은 꼴의 소재에 들어가지 않습니다.',
  '비스듬히 자른 것의 길이는 가장 긴 데입니다. 「끝 각」은 직각으로 자른 것이 0°이고, 한 평면으로 자르지 않은 끝은 — 로 적습니다.',
  '판과 판금의 구멍은 자르는 길이에도 들어 있습니다. 구멍의 값과 자르는 길이의 값을 모두 넣으면 둘 다 더합니다.',
];
export const foldNote = (f: Pick<Fmt, 'num'>): string => `판금의 크기와 자르는 길이는 K 값 ${f.num(press.k, 4)}에서 펼친 것입니다. K 값과 직접 넣은 굽힘의 길이는 「판금 전개도…」의 것을 씁니다.`;
