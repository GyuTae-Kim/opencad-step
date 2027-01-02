/**
 * 기어의 이의 파일(630차 — 저장할 때 받는 조각): A4 세로의 PDF(고른 모듈과 압력각 · 맞물린 짝마다 물리는 데의 그림과 셈 · 기어마다 이의 그림과 치수), 맞물림과 기어의 표가 든 CSV, 장을 나눈 엑셀. 값과 글은 화면(gearpane.ts)과 같고 화면 언어로 적는다.
 * 틈은 내려 적고 겹친 것은 올려 적는다: 반올림이 괜찮은 쪽으로 가지 않는다. 고르지 않은 것(모듈에 달린 치수)은 빈칸이다
 */
import { translate } from '../../site/i18n-core.mjs';
import { flat } from './bom';
import { type Fmt, screenLanguage } from './display';
import type { StepDoc } from './doc';
import { toCsv } from './export';
import type { FileNote } from './facedxf';
import type { Pic, Tone } from './foldpic';
import type { FitSide } from './fittable';
import { fmtCount } from './format';
import { angleText, gapNum, gapText, GEAR_LIMITS, type GearTable1, judgeMesh, LOW, sizesAt, WHY } from './gearask';
import { countText, duoFor, oddText, tableOf } from './gearpane';
import { gearPic, meshPic } from './gearpic';
import type { GearFound, GearMore } from './gearview';
import { talkOf } from './hoseask';
import { inker } from './nameink';
import { saidText } from './oringask';
import type { P2 } from './outline';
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
type Cells = (string | number)[];
/** 그림의 색: 첫 기어 · 둘째 기어 · 기초원 · 물림선과 피치원 */
const TINT: Partial<Record<Tone, Tint>> = { face: [0.72, 0.84, 1], punch: 0.82, was: 0.35, stop: [0.75, 0.15, 0.1] };

interface Source {
  d: StepDoc;
  t: GearFound;
  more: GearMore;
  f: Fmt;
  x: GearTable1;
}
const clean = (s: string): string => flat(s.replace(/[\u2066-\u2069]/g, '')) || '—';
const sideName = (s: FitSide, tr: Say): string => [s.no === null ? '' : String(s.no), s.name ? clean(s.name) : tr('(이름 없음)'), s.body ? tr(`바디 ${fmtCount(s.body)}`) : ''].filter(Boolean).join(' ');
const plain = (f: Fmt) => (v: number, p: number): string => f.num(v, p);

/** 기어의 표(머리 줄 포함) */
function gearRows(s: Source, tr: Say): Cells[] {
  const { f } = s;
  const t = talkOf(s.d, f);
  const u = (ko: string): string => `${tr(ko)}${f.unit ? ` (${f.unit})` : ''}`;
  const n = (v: number, p: number): number => Number(v.toFixed(p)) + 0;
  const head = ['No.', tr('개수'), tr('부품'), tr('온 바퀴의 잇수'), tr('있는 이'), u('이끝원의 지름'), u('이뿌리원의 지름'), u('이의 너비'), u('기초원의 지름'), u('기초 피치'), u('인벌류트에서 벗어난 만큼'), `${tr('압력각')} (°)`, `${tr('모듈')} (mm)`, u('피치원의 지름'), u('피치원에서 이의 두께'), tr('전위 계수'), tr('비고')];
  return [
    head,
    ...s.x.rows.map((x, i): Cells => {
      const { g } = x;
      const duo = duoFor(s.more, s.x.bases[x.base]!);
      const at = duo && sizesAt(g, duo);
      return [i + 1, x.places.length, sideName(x.side, tr), n(g.n, 2), g.have.length, t.nearNum(2 * g.ra), t.nearNum(2 * g.rf), t.nearNum(g.wide), t.nearNum(2 * g.rb), t.nearNum((2 * Math.PI * g.rb) / g.n), t.upNum(g.off), ...(duo && at ? [n(duo.angle, 3), n(duo.m, 4), t.nearNum(at.d), t.nearNum(at.thick), Number.isFinite(at.x) ? n(at.x, 3) : '', ''] : ['', '', '', '', '', tr('모듈과 압력각을 고르지 않음')])];
    }),
    ...s.x.odd.filter((x) => x.x.why !== 'low').map((x, i): Cells => [s.x.rows.length + i + 1, x.places.length, sideName(x.side, tr), n(x.x.n, 2), '', t.nearNum(2 * x.x.r), ...Array.from({ length: 10 }, () => ''), tr(WHY[x.x.why as keyof typeof WHY])]),
  ];
}
/** 맞물림의 표(머리 줄 포함) */
function meshRows(s: Source, tr: Say): Cells[] {
  const { f } = s;
  const t = talkOf(s.d, f);
  const u = (ko: string): string => `${tr(ko)}${f.unit ? ` (${f.unit})` : ''}`;
  const signed = (v: number): number => gapNum(v, t);
  const head = ['No.', tr('개수'), tr('첫 기어'), tr('둘째 기어'), tr('잇수'), u('축 사이 거리'), u('함께 물리는 너비'), u('이 사이의 틈(원둘레)'), u('이 사이의 틈(옆면에 수직)'), u('한 이만큼 돌려 본 가장 작은 틈'), u('틈이 0이 되는 축 사이'), `${tr('실제로 맞물리는 압력각')} (°)`, tr('물림률'), u('첫 기어의 이끝과 둘째의 이뿌리 사이'), u('둘째 기어의 이끝과 첫째의 이뿌리 사이'), tr('판정'), tr('비고')];
  return [head, ...s.x.meshes.map((x, i): Cells => {
    const { m, p, q } = x;
    const v = judgeMesh(x, t, plain(f));
    return [i + 1, x.places.length, sideName(x.a, tr), sideName(x.b, tr), `${f.num(p.n, 2)} : ${f.num(q.n, 2)}`, t.nearNum(m.a), t.nearNum(m.wide), ...(m.no ? ['', '', '', '', '', ''] : [signed(m.slack), signed(m.normal), m.least === null ? '' : signed(m.least), m.bind === null ? '' : t.upNum(m.bind), Number(((m.alpha * 180) / Math.PI).toFixed(2)), Math.floor(m.ratio * 100) / 100]), signed(m.tips[0]), signed(m.tips[1]), tr(v.head), [...v.bad, ...v.notes].map((l) => saidText(l, tr)).join('; ')];
  })];
}
/** 고른 짝의 글들 */
const pickLines = (s: Source, tr: Say): string[] => s.x.bases.map((b) => { const duo = duoFor(s.more, b); return `${tr('모듈 × cos(압력각)')} ${s.f.num(b.mb, 4)}: ${duo ? `${tr('압력각')} ${s.f.num(duo.angle, 3)}° · ${tr('모듈')} ${s.f.num(duo.m, 4)}` : tr('고르지 않음')}`; });
const lowLine = (s: Source, tr: Say): string[] => { const l = s.x.odd.filter((x) => x.x.why === 'low'); return l.length ? [`${tr(LOW)} ${fmtCount(l.length)}: ${l.map((x) => sideName(x.side, tr)).join(' · ')}`] : []; };

/** 종이 mm: 제목, 그림의 폭과 가장 큰 높이, 글의 줄 높이 */
const [BIG, WIDE, TALL, STEP] = [4.5, 74, 66, 4.4];
function pdf(s: Source): File {
  const { d, f, x: all } = s;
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
  const title = `${tr('기어의 이')} — ${file}`;
  const head = { file, date: sheetAsk({ paper: '', scale: 0 }, d.name).date, unit: f.unit };
  const pages: Page[] = [];
  let page!: Page;
  let y = 0;
  const put = (text: string | Line, at: P2, h: number, { most = Infinity } = {}): void => {
    type.draw(page, typeof text === 'object' ? text : type.fold(text, h)[0]!, at, h, { most, right: false });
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
  /** 왼쪽에 그림, 오른쪽에 글 */
  const block = (pic: Pic, lines: { q: string; h: number }[]): void => {
    const [x0, y0, x1, y1] = pic.box;
    const by = Math.min(WIDE / (x1 - x0), TALL / (y1 - y0));
    const high = (y1 - y0) * by;
    const text = lines.flatMap(({ q, h }) => type.fold(q, h, area.w - WIDE - 5).map((l) => ({ l, h })));
    const deep = text.reduce((n, q) => n + (q.h > 3 ? STEP + 1.2 : STEP), 0);
    if (y - Math.min(Math.max(high, deep) + 5, area.h - 20) < area.y) turn();
    page.line([area.x, y], [area.x + area.w, y]);
    y -= 2;
    const at = ([px, py]: P2): P2 => [area.x + (WIDE - (x1 - x0) * by) / 2 + (px - x0) * by, y - high + (py - y0) * by];
    for (const { pts, tone } of pic.items) {
      const open = pts.length < 3;
      page.pen(THIN, tone === 'was' ? [1, 0.7] : [], 0, TINT[tone] ?? 0);
      if (!open) page.fill([pts.map(at)]);
      if (!open) page.pen(THIN, [], 0, 0.3);
      page.stroke(pts.slice(open ? 1 : 0).map((q, n) => ({ kind: 'line' as const, a: at(pts[open ? n : (n || pts.length) - 1]!), b: at(q) })));
    }
    page.pen(THIN);
    let down = y;
    for (const { l, h } of text) {
      down -= h > 3 ? STEP + 1.2 : STEP;
      if (down < area.y) {
        turn();
        down = y - STEP;
      }
      put(l, [area.x + WIDE + 5, down], h);
    }
    y = Math.min(down, y - high) - 3;
  };
  const t = talkOf(d, f);
  const num = plain(f);
  const signed = (v: number): string => gapText(v, t);
  turn();
  y -= 1;
  const said = all.meshes.map((x) => judgeMesh(x, t, num));
  const bad = said.reduce((n, v, i) => n + (v.state === 'bad' ? all.meshes[i]!.places.length : 0), 0);
  if (bad) para(`! ${tr(`걸리는 맞물림 ${fmtCount(bad)}곳`)}`, 3.5, 5.6);
  if (partial(d)) para(`! ${tr(PARTIAL)}`, 3, 5);
  if (all.bases.length) para(tr('모듈과 압력각'), 3, 5.2);
  for (const q of pickLines(s, tr)) para(q);
  if (all.meshes.length) para(tr('맞물린 기어'), 3.5, 7);
  y -= 2;
  all.meshes.forEach((x, i) => {
    const { m, p, q } = x;
    const v = said[i]!;
    const pose = m.pose?.both;
    block(meshPic(p, q, m), [
      { q: `${i + 1}. ${sideName(x.a, tr)} ↔ ${sideName(x.b, tr)}${x.places.length > 1 ? ` ×${fmtCount(x.places.length)}` : ''}`, h: 3.2 },
      ...[
        `${v.state === 'bad' ? '! ' : ''}${tr(v.head)}`,
        ...v.bad.map((l) => `! ${saidText(l, tr)}`), ...v.notes.map((l) => saidText(l, tr)),
        `${tr('잇수')} ${f.num(p.n, 2)} : ${f.num(q.n, 2)} · ${tr('축 사이 거리')} ${t.near(m.a)} · ${tr('함께 물리는 너비')} ${t.near(m.wide)}`,
        ...(m.no ? [] : [
          `${tr('이 사이의 틈(원둘레)')} ${signed(m.slack)} · ${tr('이 사이의 틈(옆면에 수직)')} ${signed(m.normal)}`,
          ...(m.least === null ? [] : [`${tr('한 이만큼 돌려 본 가장 작은 틈')} ${signed(m.least)}`]),
          ...(pose ? [`${tr('지금 자세에서 양쪽의 틈')} ${pose.map((w) => signed((w * q.rb) / Math.cos(m.alpha))).join(' · ')}`] : []),
          ...(m.bind === null ? [] : [`${tr('틈이 0이 되는 축 사이')} ${t.up(m.bind)}`]),
          `${tr('실제로 맞물리는 압력각')} ${angleText(m.alpha, num)} · ${tr('물림률')} ${f.num(Math.floor(m.ratio * 100) / 100, 2)}`,
        ]),
        `${tr('첫 기어의 이끝과 둘째의 이뿌리 사이')} ${signed(m.tips[0])} · ${tr('둘째 기어의 이끝과 첫째의 이뿌리 사이')} ${signed(m.tips[1])}`,
      ].map((q) => ({ q, h: PLAIN })),
    ]);
  });
  if (all.rows.length) para(tr('읽은 기어'), 3.5, 7);
  y -= 2;
  all.rows.forEach((x, i) => {
    const { g } = x;
    const duo = duoFor(s.more, all.bases[x.base]!);
    const at = duo && sizesAt(g, duo);
    block(gearPic(g, at && at.d), [
      { q: `${i + 1}. ${sideName(x.side, tr)}${x.places.length > 1 ? ` ×${fmtCount(x.places.length)}` : ''}`, h: 3.2 },
      ...[
        tr(countText(g, num)),
        `${tr('이끝원의 지름')} Ø${t.near(2 * g.ra)} · ${tr('이뿌리원의 지름')} Ø${t.near(2 * g.rf)} · ${tr('이의 너비')} ${t.near(g.wide)}`,
        `${tr('기초원의 지름')} Ø${t.near(2 * g.rb)} · ${tr('기초 피치')} ${t.near((2 * Math.PI * g.rb) / g.n)}`,
        `${tr('인벌류트에서 벗어난 만큼')} ${t.up(g.off)} (Ø${t.near(2 * g.rs)} ~ Ø${t.near(2 * g.re)})`,
        ...(duo && at ? [`${tr('압력각')} ${f.num(duo.angle, 3)}° · ${tr('모듈')} ${f.num(duo.m, 4)} · ${tr('피치원의 지름')} Ø${t.near(at.d)}`, `${tr('피치원에서 이의 두께')} ${t.near(at.thick)}${Number.isFinite(at.x) ? ` · ${tr('전위 계수')} ${f.num(at.x, 3)}` : ''}`, `${tr('이끝의 높이 ÷ 모듈')} ${f.num(at.add, 3)} · ${tr('이뿌리의 깊이 ÷ 모듈')} ${f.num(at.ded, 3)}`] : [tr('모듈과 압력각을 고르지 않음')]),
      ].map((q) => ({ q, h: PLAIN })),
    ]);
  });
  const rest = all.odd.filter((x) => x.x.why !== 'low');
  if (rest.length) para(tr('읽지 못한 기어'), 3.5, 7);
  for (const x of rest) para(`! ${sideName(x.side, tr)} · ${tr(oddText(x.x.n, num))} · ${tr(WHY[x.x.why as keyof typeof WHY])}${x.x.off ? ` · ${tr(`가장 가까운 인벌류트에서 ${t.near(x.x.off)} 벗어남`)}` : ''}`);
  for (const q of lowLine(s, tr)) para(q);
  if (y - 24 < area.y) turn();
  y -= 1;
  page.line([area.x, y], [area.x + area.w, y]);
  y -= 1;
  for (const q of ['점선은 기초원, 실선은 물림선과 피치원입니다.', ...GEAR_LIMITS]) para(tr(q));
  pages.forEach((q, i) => numberSheet(q, paper, i + 1, pages.length));
  return { text: pdfFile(pages, title, type.fonts), type: 'application/pdf', tail: '-gears.pdf', notes: [`기어의 이를 PDF로 저장했습니다: 모두 ${fmtCount(pages.length)}쪽.`, ...(partial(d) ? [PARTIAL] : [])] };
}

export async function gearFile(what: 'pdf' | 'xlsx' | 'csv', d: StepDoc, t: GearFound, more: GearMore, f: Fmt): Promise<File> {
  const s: Source = { d, t, more, f, x: tableOf(d, t) };
  if (what === 'pdf') return pdf(s);
  const tr: Say = (ko) => translate(ko, screenLanguage());
  const [gears, meshes] = [gearRows(s, tr), meshRows(s, tr)];
  const many = gears.length + meshes.length - 2;
  const note = partial(d) ? [PARTIAL] : [];
  if (what === 'csv') return { text: `\ufeff${toCsv([...gears, ...(meshes.length > 1 ? [[], ...meshes] : [])])}`, type: 'text/csv', tail: '-gears.csv', notes: [`기어의 이를 CSV로 저장했습니다: 모두 ${fmtCount(many)}줄.`, ...note] };
  const cell = (v: string | number): Cell => (typeof v === 'number' ? { num: String(v), places: Math.min(4, (String(v).split('.')[1] ?? '').length) } : v);
  const sheet = (name: string, rows: Cells[], wide: number[]): { name: string; rows: Cell[][]; wide: number[]; head: number } => ({ name: tr(name), rows: [rows[0]!.map((q): Cell => ({ text: String(q), bold: true })), ...rows.slice(1).map((r) => r.map(cell))], wide, head: 1 });
  const text = await writeXlsx([
    sheet('읽은 기어', gears, [6, 8, 28, 12, 10, 14, 14, 12, 14, 12, 16, 12, 12, 14, 16, 12, 40]),
    ...(meshes.length > 1 ? [sheet('맞물린 기어', meshes, [6, 8, 26, 26, 12, 12, 14, 16, 16, 18, 16, 16, 10, 18, 18, 22, 80])] : []),
    { name: tr('넣은 값'), rows: [[{ text: tr('모듈과 압력각'), bold: true }], ...pickLines(s, tr).map((q): Cell[] => [q]), [], ...[...lowLine(s, tr), ...GEAR_LIMITS.map(tr)].map((q): Cell[] => [q])], wide: [60] },
  ]);
  return { text, type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', tail: '-gears.xlsx', notes: [`기어의 이를 엑셀로 저장했습니다: 모두 ${fmtCount(many)}줄.`, ...note] };
}
