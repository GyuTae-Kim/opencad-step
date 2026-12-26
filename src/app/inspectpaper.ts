/**
 * 검사표의 파일(598차 — 저장하고 들일 때 받는 조각): 번호를 붙인 도면(부품 도면 한 벌과 같은 워커 · 같은 셈)과 표의 PDF, 엑셀, CSV. 세 파일의 줄과 판정은 화면과 같다(inspect.ts).
 *
 * - 시료의 칸은 머리에 #1 · #2 …를 적는다. 들일 때 그 표시로 칸을 찾으므로 어느 언어로 저장한 표든, 엑셀에서 줄을 바꾸거나 옆에 칸을 더했어도 번호로 맞춘다
 * - 엑셀에는 숨긴 표 하나에 번호 · 자리 · 공차를 함께 담는다. 다른 컴퓨터나 고친 파일에서 그 엑셀을 들이면 번호까지 이어진다
 * - 만든 파일은 이 기기에 저장할 뿐, 어디로도 보내지 않는다
 */
import { translate } from '../../site/i18n-core.mjs';
import { flat, type KindRow } from './bom';
import { DEFAULT_DISPLAY, type Fmt, screenLanguage } from './display';
import type { StepDoc } from './doc';
import { toCsv } from './export';
import { fmtCount } from './format';
import { cellText, type Dec, dec, type General, type Judged, judgeRow, type Limits, limitsOf, marksOf, needText, notesOf, readCell, type Row, type Sheet, shortName, show, signedText, tolText, type Verdict, VERDICTS } from './inspect';
import { inker } from './nameink';
import type { P2 } from './outline';
import { areaOf, PAPERS } from './paper';
import type { PartAnswer, PartAsk } from './partdraw';
import { type Page, pdfFile } from './pdf';
import { sheetAsk } from './pdfdlg';
import { type Line, Type } from './pdftext';
import { PLAIN, THIN } from './projectpdf';
import { projectRequest } from './projectrun';
import { emptySheet, numberSheet, type SetWords } from './setpaper';
import type { SetFile } from './setjob';
import { stepWords } from './stepsay';
import { ENGLISH } from './stepwords';
import { type Cell, readTable, writeXlsx } from './xlsx';

type Mesh = StepDoc['scene']['meshes'][number];
/** 무엇의 표인지 */
export interface Source {
  d: StepDoc;
  row: KindRow;
  /** 제 좌표로 뗀 그물(ownMeshes) */
  meshes: Mesh[];
  sheet: Sheet;
  general: readonly General[];
  how: 'third' | 'first';
}
/** 한 줄의 판정까지 */
interface Told {
  x: Row;
  limits: Limits | null;
  cells: Judged[];
  verdict: Verdict;
  off: Dec | null;
  notes: string[];
}
const tellAll = ({ sheet, general }: Pick<Source, 'sheet' | 'general'>): Told[] =>
  sheet.rows.map((x) => {
    const { cells, verdict, off } = judgeRow(sheet, x, general);
    const limits = limitsOf(x, general);
    return { x, limits, cells, verdict, off, notes: notesOf(x, cells, limits) };
  });
const say = (ko: string): string => translate(ko, screenLanguage());
/** 화면 글의 이름표에 든 방향을 가두는 글자를 뺀다 */
const bare = (s: string): string => s.replace(/[\u2066-\u2069]/g, '');
/** 판정마다의 수 */
export function tally(list: readonly { verdict: Verdict }[]): [Verdict, number][] {
  return (Object.keys(VERDICTS) as Verdict[]).flatMap((v) => { const n = list.filter((t) => t.verdict === v).length; return n ? [[v, n] as [Verdict, number]] : []; });
}
const places = (x: Row, d: Dec): number => Math.max(x.places, d.s);

/** 숨긴 표의 이름과, 엑셀 칸 하나에 담을 글자 수 */
const PLAN = 'OpenCAD STEP';
const CHUNK = 30000;

/** CSV와 엑셀의 줄. 적은 값은 적은 그대로(쉼표 소수만 점으로) */
function rowsOf(s: Source): Cell[][] {
  const { sheet } = s;
  const num = (x: Row, d: Dec | null | undefined): Cell => (d ? { num: show(d), places: places(x, d) } : '');
  const head = ['검사 번호', '항목', '이름', '공칭', '공차', '하한', '상한', '단위', '개수', ...sheet.samples.map(() => ''), '판정', '벗어난 양', '비고'].map((ko, i): Cell => ({ text: ko ? say(ko) : `#${i - 8} ${sheet.samples[i - 9] ?? ''}`.trim(), bold: true }));
  return [
    ...([['부품 이름', sheet.head.part || s.row.name], ['도면의 판', sheet.head.rev], ['잰 사람', sheet.head.by], ['날짜', sheet.head.date || sheetAsk({ paper: '', scale: 0 }, s.d.name).date]] as const).map(([ko, v]): Cell[] => [{ text: say(ko), bold: true }, v]),
    [],
    head,
    ...tellAll(s).map(({ x, limits, cells, verdict, off, notes }): Cell[] => [
      x.no, say(x.what), x.name, x.nominal === null ? '' : num(x, dec(x.nominal)), [x.group === 'geo' ? [x.mods, x.datums.replaceAll('|', ' | ')].filter(Boolean).join(' | ') : tolText(x.own === undefined ? x.tol : x.own, x.places)].join(''), num(x, limits?.lo), num(x, limits?.hi), x.unit, { num: String(x.count) },
      ...sheet.samples.map((_, i): Cell => {
        const [one, more] = readCell(x.cells[i] ?? '', x);
        const out = cells[i]!.verdict === 'out';
        return one && !more && 'd' in one ? { num: show(one.d), places: places(x, one.d), out } : { text: cellText(x.cells[i] ?? '', x), out };
      }),
      { text: say(VERDICTS[verdict]), out: verdict === 'out' }, off ? { num: show(off), places: places(x, off), out: true } : '', notes.map(say).join('; '),
    ]),
  ];
}
export function inspectCsv(s: Source): SetFile {
  const rows = rowsOf(s).map((r) => r.map((c) => (typeof c === 'string' ? c : 'num' in c ? (c.places ? show(dec(c.num)!, c.places) : c.num) : c.text)));
  return { text: `\ufeff${toCsv(rows)}`, type: 'text/csv', tail: '-inspection.csv', notes: [`검사표를 CSV로 저장했습니다: ${fmtCount(s.sheet.rows.length)}줄.`] };
}
export async function inspectXlsx(s: Source): Promise<SetFile> {
  const plan = JSON.stringify(s.sheet);
  const text = await writeXlsx([
    { name: say('검사표').slice(0, 31), rows: rowsOf(s), wide: [8, 24, 16, 11, 16, 11, 11, 7, 6, ...s.sheet.samples.map(() => 14), 16, 12, 44], head: 6 },
    { name: PLAN, hidden: true, rows: Array.from({ length: Math.ceil(plan.length / CHUNK) }, (_, i) => [plan.slice(i * CHUNK, (i + 1) * CHUNK)]) },
  ]);
  return { text, type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', tail: '-inspection.xlsx', notes: [`검사표를 엑셀 파일로 저장했습니다: ${fmtCount(s.sheet.rows.length)}줄. 잰 값을 적어 다시 들이면 번호로 맞춥니다.`] };
}

/** 들인 표에서 읽은 것: 번호 → 시료마다의 글, 표에 있던 시료의 이름(없으면 빈 글), 함께 담긴 번호표 */
export interface Taken {
  cells: Map<string, Map<number, string>>;
  names: string[];
  plan: Sheet | null;
}
/** 값이 든 칸의 이름(우리 표가 아닐 때): 다섯 언어와 흔한 말 */
const VALUE = /^(?:measured|actual|result|value|reading|meas\.?|istwert|messwert|gemessen|잰 값|측정값?|측정치|실측값?|실측치|測定値|実測値?|测量值|实测值?|测得值)/i;
const NUMBER = /^(?:no\.?|#|nr\.?|number|balloon|char|pos\.?|merkmal|검사 번호|번호|検査番号|番号|检验编号|编号|序号)/i;
/** 표 파일을 읽는다. 값의 칸을 찾지 못하면 null */
export async function takeTable(bytes: Uint8Array): Promise<Taken | null> {
  const tables = await readTable(bytes);
  const hidden = tables.find((t) => t.name === PLAN);
  let plan: Sheet | null = null;
  if (hidden)
    try {
      const got = JSON.parse(hidden.rows.map((r) => r[0] ?? '').join('')) as Sheet;
      if (got.v === 1 && Array.isArray(got.rows) && Array.isArray(got.samples)) plan = got;
    } catch {
      // 숨긴 표를 고쳤으면 보이는 표만 쓴다
    }
  for (const { name, rows } of tables) {
    if (name === PLAN) continue;
    const y = rows.findIndex((r) => r.some((c) => /^#\d+(?:\s|$)/.test(c.trim())));
    let at = y;
    let no = 0;
    let cols: { x: number; i: number; name: string }[] = [];
    if (y >= 0) cols = rows[y]!.flatMap((c, x) => { const m = /^#(\d+)\s*(.*)$/s.exec(c.trim()); return m ? [{ x, i: Number(m[1]) - 1, name: m[2]!.trim() }] : []; });
    else {
      at = rows.findIndex((r) => r.some((c) => VALUE.test(c.trim())) && r.some((c) => NUMBER.test(c.trim())));
      if (at >= 0) {
        no = rows[at]!.findIndex((c) => NUMBER.test(c.trim()));
        cols = rows[at]!.flatMap((c, x) => (VALUE.test(c.trim()) ? [x] : [])).map((x, i) => ({ x, i, name: '' }));
      }
    }
    if (!cols.length) continue;
    if (y >= 0) no = Math.max(0, rows[at]!.findIndex((c) => NUMBER.test(c.trim())));
    const cells: Taken['cells'] = new Map();
    for (const r of rows.slice(at + 1)) {
      const key = (r[no] ?? '').trim().replace(/^[#(]|\)$/g, '');
      if (!/^\d+(?:\.\d+)?$/.test(key)) continue;
      cells.set(key, new Map(cols.map(({ x, i }) => [i, (r[x] ?? '').trim()])));
    }
    if (cells.size) return { cells, names: cols.reduce<string[]>((l, { i, name: n }) => { l[i] = n; return l; }, []).map((n) => n ?? ''), plan };
  }
  return plan && { cells: new Map(), names: [], plan };
}
/** 들인 값을 번호로 넣는다. 빈 칸은 적어 둔 것을 지우지 않는다. 돌려주는 것은 넣은 칸의 수와 표에만 있는 번호 */
export function putCells(sheet: Sheet, t: Taken): { put: number; lost: string[] } {
  const by = new Map(sheet.rows.map((r) => [r.no, r]));
  const lost: string[] = [];
  let put = 0;
  let most = sheet.samples.length;
  for (const m of t.cells.values()) for (const [i, v] of m) if (v) most = Math.max(most, i + 1);
  while (sheet.samples.length < most) {
    sheet.samples.push(t.names[sheet.samples.length] ?? '');
    for (const r of sheet.rows) r.cells.push('');
  }
  t.names.forEach((n, i) => { if (n && i < most) sheet.samples[i] = n; });
  for (const [no, m] of t.cells) {
    const r = by.get(no);
    const some = [...m].filter(([, v]) => v);
    if (!r) {
      if (some.length) lost.push(no);
      continue;
    }
    for (const [i, v] of some) {
      r.cells[i] = v;
      put++;
    }
  }
  return { put, lost };
}

/** 종이 mm: 제목, 글줄과 작은 글줄, 줄의 위아래 여백, 시료 칸의 너비 */
const [BIG, ROW, LESS, SMALL, AIR, SAMPLE] = [4.5, 4.2, 3.3, 2, 1.3, 17];
/** 도면에 번호를 붙여 받고(워커), 표를 이어 PDF로. ask는 투영도 워커에 묻는 길 */
export async function inspectPdf(s: Source, f: Fmt, ask: (x: Omit<PartAsk, 'id'>) => Promise<PartAnswer>): Promise<SetFile> {
  const { d, row, sheet, meshes, how } = s;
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
  const tr = (ko: string): string => bare(translate(ko, lang));
  const frame: SetWords = { say: (lang === own && words) || ENGLISH, material: '', mass: '' };
  const list = tellAll(s);
  const marks = marksOf(sheet.rows);
  const node = { name: row.name, productId: row.id, meshIds: meshes.map((m) => m.id), children: [] };
  const paperAsk = sheetAsk({ paper: '', scale: 0 }, d.name);
  const job = projectRequest({ ...d, products: [node] }, meshes, null, { how, notes: true, holes: { ...DEFAULT_DISPLAY, decimals: f.decimals }, inside: true, sheet: paperAsk });
  const { result: drawn } = await ask({ type: 'part', job, marks });
  const part = flat(sheet.head.part || row.name || row.id) || tr('(이름 없음)');
  const file = flat(d.name);
  const date = sheet.head.date || paperAsk.date;
  const facts = [row.material, sheet.head.rev && `${tr('도면의 판')} ${sheet.head.rev}`].filter(Boolean).join(' · ');
  const unit = { mm: 'mm', inch: 'in', m: 'm' }[d.scene.units as string] ?? '';
  const pages: { page: Page; paper: (typeof PAPERS)[number] }[] = drawn.pages.map((ops) => {
    const paper = PAPERS.find((p) => p.key === drawn.sheet!.paper)!;
    const page = emptySheet(paper, { file, date, unit, part: { no: String(row.no), name: part, count: fmtCount(row.count), facts }, scale: drawn.sheet!.scale, how }, type, frame);
    page.put(ops);
    return { page, paper };
  });

  // ── 표 ──
  const many = sheet.samples.length;
  const paper = PAPERS.find((p) => p.key === (many > 2 ? 'A4' : 'A4P'))!;
  const a = areaOf(paper);
  const fixed = [9, 0, 34, 30];
  const last = [21, 16];
  const across = Math.max(1, Math.floor((a.w - 34 - fixed.reduce((n, v) => n + v, 0) - last.reduce((n, v) => n + v, 0)) / SAMPLE));
  let page!: Page;
  let y = 0;
  const put = (text: string | Line, at: P2, h: number, { most = Infinity, right = false, tint = 0 } = {}): void => {
    type.draw(page, typeof text === 'string' ? type.fold(text, h)[0]! : text, at, h, { most, right, tint });
    page.pen(THIN);
  };
  const title = `${tr('검사표')} — ${part}`;
  const turn = (): void => {
    page = emptySheet(paper, { file, date, unit }, type, frame);
    pages.push({ page, paper });
    y = a.y + a.h - BIG;
    put(title, [a.x, y], BIG, { most: a.w });
    y -= 4;
  };
  turn();
  const count = tally(list);
  const away = sheet.rows.filter((r) => !r.gone && !r.marks.length);
  const said = [
    [[tr('도면의 판'), sheet.head.rev], [tr('잰 사람'), sheet.head.by], [tr('날짜'), date]].filter(([, v]) => v).map(([k, v]) => `${k} ${v}`).join(' · '),
    [tr(`모두 ${fmtCount(list.length)}줄`), ...count.map(([v, n]) => `${tr(VERDICTS[v])} ${fmtCount(n)}`)].join(' · '),
    tr('번호는 도면에 붙인 번호와 같습니다. 판정은 적은 값을 반올림하지 않고 한계와 견준 것입니다.'),
    ...(list.some((t) => t.limits?.from === 'general') ? [`${tr('일반 공차')}: ${s.general.map((g) => `${show(g.from)} ~ ${show(g.to)} ±${g.tol}`).join(' · ')}`] : []),
    ...(away.length ? [tr(`도면에 자리가 없어 표에만 있는 번호: ${away.map((r) => r.no).join(', ')}`)] : []),
  ];
  for (const t of said)
    for (const line of type.fold(t, PLAIN, a.w)) {
      y -= 4.6;
      put(line, [a.x, y], PLAIN);
    }
  y -= 4;
  for (let from = 0; from < Math.max(1, many); from += across) {
    const mine = sheet.samples.slice(from, from + across);
    const wide = [...fixed, ...mine.map(() => (many < 2 ? 1.5 : 1) * SAMPLE), ...last];
    wide[1] = a.w - wide.reduce((n, v) => n + v, 0);
    const edges = wide.reduce<number[]>((e, v) => [...e, e[e.length - 1]! + v], [a.x]);
    const end = 4 + mine.length;
    const heads = [tr('검사 번호'), tr('항목'), tr('요구'), tr('한계'), ...mine.map((n, i) => n || `#${from + i + 1}`), tr('판정'), tr('벗어난 양')].map((t, i) => type.fold(t, SMALL, wide[i]! - 1.8));
    const deep = heads.reduce((m, l) => Math.max(m, l.length), 1) * LESS + 2 * AIR;
    const right = (i: number): boolean => i >= 4 && i !== end;
    const top = (): void => {
      page.line([a.x, y], [a.x + a.w, y]);
      heads.forEach((l, i) => l.forEach((t, k) => put(t, [right(i) ? edges[i + 1]! - 0.9 : edges[i]! + 0.9, y - AIR - SMALL - 0.3 - k * LESS], SMALL, { right: right(i) })));
      y -= deep;
      page.pen(0.5);
      page.line([a.x, y], [a.x + a.w, y]);
      page.pen(THIN);
    };
    const rows = list.map(({ x, limits, cells, verdict, off, notes }) => {
      const need = x.nominal === null && !limits ? '' : needText(x);
      const range = !limits ? '' : limits.lo && limits.hi ? `${show(limits.lo, x.places)} ~ ${show(limits.hi, x.places)}` : limits.hi ? `≤ ${show(limits.hi, x.places)}` : `≥ ${show(limits.lo!, x.places)}`;
      const what = [tr(x.what), shortName(flat(x.name))].filter(Boolean).join(' ');
      const texts = [x.no, what, `${need}${x.unit && x.unit !== '°' && x.unit !== unit ? ` ${x.unit}` : ''}`, range];
      const values = mine.map((_, i) => cellText(x.cells[from + i] ?? '', x));
      const lines = [...texts, ...values, verdict === 'blank' ? '' : tr(VERDICTS[verdict]), off ? signedText(off, x.places) : ''].map((t, i) => type.fold(t, PLAIN, wide[i]! - 1.8));
      const note = notes.length ? type.fold(notes.map(tr).join(' · '), SMALL, a.w - wide[0]! - 2) : [];
      return { lines, note, out: mine.map((_, i) => cells[from + i]?.verdict === 'out'), bad: verdict === 'out', high: lines.reduce((m, l) => Math.max(m, l.length), 1) * ROW + note.length * LESS + 2 * AIR };
    });
    if (!rows.length) break;
    if (y - deep - rows[0]!.high - 6 < a.y) turn();
    else if (from) y -= 5;
    top();
    for (const r of rows) {
      if (y - r.high < a.y) {
        turn();
        y -= 2;
        top();
      }
      const base = y - AIR - PLAIN - 0.6;
      r.lines.forEach((l, i) => l.forEach((t, k) => put(t, [right(i) ? edges[i + 1]! - 0.9 : edges[i]! + 0.9, base - k * ROW], PLAIN, { right: right(i), most: wide[i]! - 1.4 })));
      // 벗어난 값은 네모로 두른다(흑백으로 인쇄해도 보이게)
      r.out.forEach((o, i) => {
        if (!o) return;
        const [x0, x1, y1] = [edges[4 + i]! + 0.4, edges[5 + i]! - 0.3, y - AIR + 0.4];
        const y0 = y1 - r.lines[4 + i]!.length * ROW - 0.2;
        page.pen(0.35);
        page.stroke([{ kind: 'poly', pts: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] }], true);
        page.pen(THIN);
      });
      const under = y - AIR - r.lines.reduce((m, l) => Math.max(m, l.length), 1) * ROW;
      r.note.forEach((t, k) => put(t, [edges[1]! + 0.9, under - k * LESS - SMALL - 0.4], SMALL, { tint: 0.35 }));
      if (r.bad) {
        page.pen(0.9);
        page.line([a.x, y - 0.7], [a.x, y - r.high + 0.7]);
        page.pen(THIN);
      }
      y -= r.high;
      page.line([a.x, y], [a.x + a.w, y]);
    }
  }
  pages.forEach((p, i) => numberSheet(p.page, p.paper, i + 1, pages.length));
  return {
    text: pdfFile(pages.map((p) => p.page), title, type.fonts), type: 'application/pdf', tail: '-inspection.pdf',
    notes: [`번호를 붙인 도면과 검사표를 PDF로 저장했습니다: 모두 ${fmtCount(pages.length)}쪽.`, ...(away.length ? [`도면에 자리가 없어 표에만 있는 번호: ${away.map((r) => r.no).join(', ')}`] : []), ...(drawn.pages.length ? [] : ['세 그림에 그릴 선이 없습니다.'])],
  };
}
