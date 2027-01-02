/**
 * O링 자리의 파일(629차 — 저장할 때 받는 조각): A4 세로의 PDF(넣은 범위 · 자리마다의 단면 그림과 셈 · 걸리는 것, 끝에 표), 자리의 종류마다 한 줄인 CSV, 자리와 넣은 값의 장이 든 엑셀. 값과 글은 화면(oringpane.ts)과 같고 화면 언어로 적는다.
 * 넣지 않아 답하지 않은 것은 빈칸으로 두고 비고에 무엇을 넣지 않았는지 적는다. 가장 덜 눌리는 때의 몫은 내려 적고, 가장 많이 눌리는 때와 채운 몫은 올려 적는다
 */
import { translate } from '../../site/i18n-core.mjs';
import { flat } from './bom';
import { type Fmt, screenLanguage } from './display';
import type { StepDoc } from './doc';
import { toCsv } from './export';
import type { FileNote } from './facedxf';
import type { Tone } from './foldpic';
import type { FitSide } from './fittable';
import { fmtCount } from './format';
import { mmOf, talkOf } from './hoseask';
import { tolText } from './inspect';
import { inker } from './nameink';
import { depthOf, freshGood, judge, KIND_NAME, LIMITS, LOST, type ORow, PRESS, type Said, saidText, share, SIZE_NAME, sizeBits, type Verdict, whyNot } from './oringask';
import { SIZES } from './oring';
import { inUnit, rowsOf, setOf } from './oringpane';
import { sectionPic } from './oringpic';
import type { GlandMore, GlandTable } from './oringview';
import type { P2 } from './outline';
import { placeName } from './panelview';
import { areaOf, PAPERS } from './paper';
import { type Page, pdfFile, type Tint } from './pdf';
import { sheetAsk } from './pdfdlg';
import { type Line, Type } from './pdftext';
import { PARTIAL, paperName, partial } from './placed';
import { PLAIN, THIN } from './projectpdf';
import { emptySheet, numberSheet, type SetWords } from './setpaper';
import { stepWords } from './stepsay';
import { ENGLISH } from './stepwords';
import { type Cell, writeXlsx } from './xlsx';

type File = Omit<FileNote, 'text'> & { text: string | Blob };
type Say = (ko: string) => string;
/** 그림의 색: 홈이 있는 부품 · 맞은편 · O링 · 눌리지 않는 O링 · 눌리기 전의 꼴 · 백업 링 */
const TINT: Partial<Record<Tone, Tint>> = { punch: 0.8, die: 0.66, face: [0.35, 0.6, 0.95], bad: [0.8, 0.1, 0.1], was: 0.25, stop: 0.25 };

interface Source {
  d: StepDoc;
  t: GlandTable;
  more: GlandMore;
  f: Fmt;
  rows: ORow[];
  got: (Verdict | null)[];
}
const clean = (s: string): string => flat(s.replace(/[\u2066-\u2069]/g, '')) || '—';
const sideName = (s: FitSide, tr: Say): string => [s.no === null ? '' : String(s.no), s.name ? clean(s.name) : tr('(이름 없음)'), s.body ? tr(`바디 ${fmtCount(s.body)}`) : ''].filter(Boolean).join(' ');
const limitOf = (key: (typeof SIZES)[number], s: Source, i: number): string => tolText(setOf(s.more, s.rows[i]!).tol[key]);

/** 자리의 종류마다 한 줄(머리 줄 포함). 셈하지 못한 것도 까닭과 함께 */
function table(s: Source, tr: Say): (string | number)[][] {
  const { f } = s;
  const k = f.factor / mmOf(s.d);
  const t = talkOf(s.d, f);
  const good = s.more.good ?? freshGood();
  const u = (ko: string): string => `${tr(ko)}${f.unit ? ` (${f.unit})` : ''}`;
  const p = (ko: string): string => `${tr(ko)} (%)`;
  const n = (v: number): number => Number((v * k).toPrecision(9)) + 0;
  const pct = (v: number, way: 1 | -1 | 0): number | string => (Number.isNaN(v) ? '' : Number.isFinite(v) ? (way > 0 ? Math.ceil(v * 1000 - 1e-7) : way < 0 ? Math.floor(v * 1000 + 1e-7) : Math.round(v * 1000)) / 10 + 0 : '∞');
  const say = (l: readonly Said[]): string[] => l.map((q) => saidText(q, tr));
  return [
    ['No.', tr('개수'), tr('홈'), tr('홈이 있는 부품'), tr('맞은편 부품'), tr('O링의 부품'), u('홈 바닥의 지름'), u('맞은편의 지름'), u('홈 밖의 지름'), u('홈의 안쪽 지름'), u('홈의 깊이'), u('홈의 너비'), u('O링의 안지름'), u('O링의 굵기'), u('눌리기 전의 굵기'), p('눌린 몫'), `${tr('가장 덜 눌리는 때')} (%)`, `${tr('가장 많이 눌리는 때')} (%)`, p('늘어난 몫'), p('홈을 채운 몫'), `${tr('가장 차는 때')} (%)`, u('한쪽에 모인 틈'), tr('판정'), tr('비고')],
    ...s.rows.map((x, i): (string | number)[] => {
      const v = s.got[i];
      const { g } = x;
      const head = [i + 1, x.places.length, tr(KIND_NAME[g.kind]), sideName(x.a, tr), sideName(x.b, tr), x.o ? sideName(x.o, tr) : '', ...(g.kind === 'face' ? ['', '', ''] : [n(g.floor), n(g.mate), n(v?.seat.land ?? g.lands[0])]), g.kind === 'face' ? n(g.lands[0]) : '', n(depthOf(g)), n(g.width)];
      if (!v) return [...head, ...Array.from({ length: 10 }, () => ''), '', tr(whyNot(x, setOf(s.more, x)))];
      const w = v.worst;
      return [...head, n(v.seat.id), n(v.seat.cs), t.nearNum(v.seen.mid.thin), pct(v.seen.mid.squeeze, 0), w ? pct((good.slip ? w.least.slip : w.least.mid).squeeze, -1) : '', w ? pct((good.slip ? w.most.slip : w.most.mid).squeeze, 1) : '', pct(v.seen.stretch, 0), pct(v.seen.fill, 1), w ? pct(w.fill[1], 1) : '', w ? t.upNum(w.gapSide) : t.nearNum(v.seen.gapSide), tr(v.head), [...(g.kind === 'face' ? [`${tr('압력이 오는 쪽')}: ${tr(PRESS[v.seat.press ?? 'none'])}`] : []), ...say(v.bad), ...say(v.open), ...say(v.notes)].join('; ')];
    }),
  ];
}
/** 넣은 범위의 글들 */
function goodLines(s: Source, tr: Say): string[] {
  const g = s.more.good ?? freshGood();
  const t = talkOf(s.d, s.f);
  const blank = tr('넣지 않음');
  const p = (v: number | null): string => (v === null ? blank : `${s.f.num(v * 100, 3)}%`);
  const two = ([a, b]: readonly [number | null, number | null]): string => (a === null && b === null ? blank : `${p(a)} ~ ${p(b)}`);
  return [`${tr('눌린 몫')}: ${two(g.squeeze)}`, `${tr('늘어난 몫')}: ${two(g.stretch)}`, `${tr('홈을 채운 몫 최대')}: ${p(g.fill)}`, `${tr('축과 구멍의 틈 최대')}: ${g.gap === null ? blank : t.near(g.gap)}`, tr(g.slip ? '축과 구멍이 한쪽으로 쏠릴 때까지 셈했습니다.' : '축과 구멍이 늘 가운데에 있다고 보고 셈했습니다.')];
}
/** 셈하지 못한 O링의 글들 */
const lostLines = (s: Source, tr: Say): string[] => (['groove', 'mate'] as const).flatMap((why) => { const l = s.t.result.lost.filter((q) => q.why === why); return l.length ? [`${tr(`셈하지 못한 O링 ${fmtCount(l.length)}개:`)} ${tr(LOST[why])} · ${l.map((q) => clean(tr(placeName(s.d, s.t.ids[q.seat]!)))).join(' · ')}`] : []; });

/** 종이 mm: 제목, 그림의 폭과 가장 큰 높이, 글의 줄 높이 */
const [BIG, WIDE, TALL, STEP] = [4.5, 74, 52, 4.4];
function pdf(s: Source): File {
  const { d, f, rows, got } = s;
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
  const area = areaOf(paper);
  const file = flat(paperName(d));
  const title = `${tr('O링 자리')} — ${file}`;
  const head = { file, date: sheetAsk({ paper: '', scale: 0 }, d.name).date, unit: f.unit };
  const pages: Page[] = [];
  let page!: Page;
  let y = 0;
  const put = (text: string | Line, at: P2, h: number, { most = Infinity, right = false } = {}): void => {
    type.draw(page, typeof text === 'object' ? text : type.fold(text, h)[0]!, at, h, { most, right });
    page.pen(THIN);
  };
  const turn = (): void => {
    page = emptySheet(paper, head, type, say);
    pages.push(page);
    y = area.y + area.h - BIG;
    put(title, [area.x, y], BIG, { most: area.w });
    y -= 3;
  };
  const para = (text: string, h = PLAIN, step = 4.6): void => {
    for (const l of type.fold(text, h, area.w)) {
      if (y - step < area.y) turn();
      put(l, [area.x, (y -= step)], h);
    }
  };
  const t = talkOf(d, f);
  const good = s.more.good ?? freshGood();
  const pct = (v: number, way: 1 | -1 | 0): string => share(v, way, (n, p) => f.num(n, p));
  turn();
  y -= 1;
  const bad = got.reduce((n, v, i) => n + (v?.state === 'bad' ? rows[i]!.places.length : 0), 0);
  if (bad) para(`! ${tr(`걸리는 자리 ${fmtCount(bad)}곳`)}`, 3.5, 5.6);
  if (partial(d)) para(`! ${tr(PARTIAL)}`, 3, 5);
  para(tr('넣은 범위'), 3, 5.2);
  for (const q of goodLines(s, tr)) para(q);
  for (const q of lostLines(s, tr)) para(`! ${q}`);
  y -= 3;
  rows.forEach((x, i) => {
    const v = got[i] ?? null;
    const { g } = x;
    const set = setOf(s.more, x);
    const pic = sectionPic(g, v?.seen.mid ?? null, g.backs.length ? g.backs.map((b) => b.wide) : set.backs && v ? [set.backs] : [], set.press ?? null);
    const [x0, y0, x1, y1] = pic.box;
    const by = Math.min(WIDE / (x1 - x0), TALL / (y1 - y0));
    const high = (y1 - y0) * by;
    const text: { l: Line; h: number }[] = [];
    const add = (q: string, h = PLAIN): void => {
      for (const l of type.fold(q, h, area.w - WIDE - 5)) text.push({ l, h });
    };
    add(`${i + 1}. ${sideName(x.a, tr)} ↔ ${sideName(x.b, tr)}${x.places.length > 1 ? ` ×${fmtCount(x.places.length)}` : ''}`, 3.2);
    add(`${tr(KIND_NAME[g.kind])} · ${sizeBits(g, (q) => f.num(t.nearNum(q), f.places), (q) => t.near(q)).map(tr).join(' · ')}`);
    if (!v) add(tr(whyNot(x, set)));
    else {
      const w = v.worst;
      const slips = good.slip && g.kind !== 'face';
      if (g.kind === 'face') add(`${tr('압력이 오는 쪽')}: ${tr(PRESS[v.seat.press ?? 'none'])}`);
      add(`${v.state === 'bad' ? '! ' : ''}${tr(v.head)}`);
      add(`${tr('O링의 안지름')} ${t.near(v.seat.id)} · ${tr('O링의 굵기')} ${t.near(v.seat.cs)} → ${t.near(v.seen.mid.thin)} · ${tr('홈의 깊이')} ${t.near(v.seen.mid.deep)}`);
      const two = (a: number, b: number): string => `${pct(a, -1)} ~ ${pct(b, 1)}`;
      add(`${tr('눌린 몫')} ${pct(v.seen.mid.squeeze, 0)}${slips ? ` · ${tr('한쪽으로 쏠릴 때')} ${two(v.seen.slip.loose.squeeze, v.seen.slip.tight.squeeze)}` : ''}`);
      if (w) add(`${tr('공차로 가장 나쁜 때')}: ${two(w.least.mid.squeeze, w.most.mid.squeeze)}${slips ? ` · ${tr('한쪽으로 쏠릴 때')} ${two(w.least.slip.squeeze, w.most.slip.squeeze)}` : ''}`);
      add(`${tr('늘어난 몫')} ${w ? two(w.stretch[0], w.stretch[1]) : pct(v.seen.stretch, 0)} · ${tr('홈을 채운 몫')} ${w ? two(w.fill[0], w.fill[1]) : pct(v.seen.fill, 1)} · ${tr(g.kind === 'face' ? '두 평면의 틈' : '한쪽에 모인 틈')} ${w ? t.up(w.gapSide) : t.near(v.seen.gapSide)}`);
      const tols = SIZES.flatMap((q) => (set.tol[q] ? [`${tr(SIZE_NAME[g.kind][q])} ${limitOf(q, s, i)}`] : []));
      if (tols.length) add(`${tr('공차')}: ${tols.join(' · ')}`);
      for (const q of v.bad) add(`! ${saidText(q, tr)}`);
      for (const q of [...v.open, ...v.notes]) add(saidText(q, tr));
    }
    const deep = text.reduce((n, q) => n + (q.h > 3 ? STEP + 1.2 : STEP), 0);
    if (y - Math.min(Math.max(high, deep) + 5, area.h - 20) < area.y) turn();
    page.line([area.x, y], [area.x + area.w, y]);
    y -= 2;
    const at = ([px, py]: P2): P2 => [area.x + (WIDE - (x1 - x0) * by) / 2 + (px - x0) * by, y - high + (py - y0) * by];
    for (const { pts, tone } of pic.items) {
      const line = tone === 'was' || tone === 'stop';
      page.pen(THIN, [], 0, TINT[tone] ?? 0);
      if (!line) page.fill([pts.map(at)]);
      if (!line) page.pen(THIN, [], 0, 0.2);
      page.stroke(pts.slice(pts.length > 2 ? 0 : 1).map((q, n) => ({ kind: 'line' as const, a: at(pts[pts.length > 2 ? (n || pts.length) - 1 : n]!), b: at(q) })));
    }
    page.pen(THIN);
    let down = y;
    const left = area.x + WIDE + 5;
    for (const { l, h } of text) {
      down -= h > 3 ? STEP + 1.2 : STEP;
      if (down < area.y) {
        turn();
        down = y - STEP;
      }
      put(l, [left, down], h);
    }
    y = Math.min(down, y - high) - 3;
  });
  if (y - 20 < area.y) turn();
  page.line([area.x, y], [area.x + area.w, y]);
  y -= 1;
  for (const q of LIMITS) para(tr(q));
  pages.forEach((q, i) => numberSheet(q, paper, i + 1, pages.length));
  return { text: pdfFile(pages, title, type.fonts), type: 'application/pdf', tail: '-orings.pdf', notes: [`O링 자리를 PDF로 저장했습니다: 모두 ${fmtCount(pages.length)}쪽.`, ...(partial(d) ? [PARTIAL] : [])] };
}

export async function glandFile(what: 'pdf' | 'xlsx' | 'csv', d: StepDoc, t: GlandTable, more: GlandMore, f: Fmt): Promise<File> {
  const rows = rowsOf(d, t);
  inUnit(more, f.factor / mmOf(d));
  const talk = talkOf(d, f);
  const s: Source = { d, t, more, f, rows, got: rows.map((x) => judge(x, setOf(more, x), more.good ?? freshGood(), talk, (v, p) => f.num(v, p), f.factor / mmOf(d))) };
  if (what === 'pdf') return pdf(s);
  const tr: Say = (ko) => translate(ko, screenLanguage());
  const list = table(s, tr);
  const note = partial(d) ? [PARTIAL] : [];
  if (what === 'csv') return { text: `\ufeff${toCsv(list)}`, type: 'text/csv', tail: '-orings.csv', notes: [`O링 자리를 CSV로 저장했습니다: 모두 ${fmtCount(rows.length)}줄.`, ...note] };
  const cell = (v: string | number): Cell => (typeof v === 'number' ? { num: String(v), places: Math.min(4, (String(v).split('.')[1] ?? '').length) } : v);
  const bold = (r: readonly (string | number)[]): Cell[] => r.map((q): Cell => ({ text: String(q), bold: true }));
  const tols = [['No.', ...SIZES.map((q) => tr(SIZE_NAME.shaft[q] === SIZE_NAME.bore[q] ? SIZE_NAME.shaft[q] : q === 'mate' ? '맞은편의 지름' : '홈 밖의 지름'))], ...rows.map(({ g }, i) => [i + 1, ...SIZES.map((q) => (g.kind === 'face' && ['floor', 'mate', 'land'].includes(q) && limitOf(q, s, i) ? `${tr(SIZE_NAME.face[q])} ${limitOf(q, s, i)}` : limitOf(q, s, i)))])];
  const text = await writeXlsx([
    { name: tr('O링 자리'), rows: [bold(list[0]!), ...list.slice(1).map((r) => r.map(cell))], wide: [6, 8, 14, 26, 26, 22, 14, 14, 14, 14, 12, 12, 14, 12, 14, 10, 14, 14, 12, 10, 12, 16, 26, 80], head: 1 },
    { name: tr('넣은 값'), rows: [bold([tr('넣은 범위')]), ...goodLines(s, tr).map((q): Cell[] => [q]), [], bold([tr('공차')]), bold(tols[0]!), ...tols.slice(1).map((r) => r.map(cell)), [], ...[...lostLines(s, tr), ...LIMITS.map(tr)].map((q): Cell[] => [q])], wide: [34, 16, 16, 16, 16, 16, 16] },
  ]);
  return { text, type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', tail: '-orings.xlsx', notes: [`O링 자리를 엑셀로 저장했습니다: 모두 ${fmtCount(rows.length)}줄.`, ...note] };
}
