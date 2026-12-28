/**
 * 액이 고이는 데의 파일(612차 — 저장할 때 받는 조각): A4 세로의 PDF(지금 보는 그림에 고인 것을 겹친 것 · 넣은 값 · 자리의 표 · 본 자세들)와 CSV(자리마다 한 줄). 값과 글은 화면(drainview.ts)과 같고 화면 언어로 적는다
 */
import type { Viewer3d } from 'opencad-viewer3d';
import { translate } from '../../site/i18n-core.mjs';
import { flat } from './bom';
import { type Fmt, screenLanguage } from './display';
import type { StepDoc } from './doc';
import { careOf, DRAIN_LIMITS, KIND, NEAR, ROUGH, type Seen, SHUT_CARE, spotOf, stepText, sumText, volOf, WORDS } from './drainask';
import type { Table } from './drainview';
import { toCsv } from './export';
import type { FileNote } from './facedxf';
import { fmtCount } from './format';
import { mmOf, upText } from './liftask';
import { inker } from './nameink';
import type { P2 } from './outline';
import { areaOf, PAPERS } from './paper';
import { type Page, pdfFile } from './pdf';
import { sheetAsk } from './pdfdlg';
import { type Line, Type } from './pdftext';
import { PARTIAL, paperName, partial } from './placed';
import { PLAIN, THIN } from './projectpdf';
import { emptySheet, numberSheet, type SetWords } from './setpaper';
import { type Shot, shoot } from './shot';
import { stepWords } from './stepsay';
import { ENGLISH } from './stepwords';

type File = Omit<FileNote, 'text'> & { text: string | Blob };
type Say = (ko: string) => string;
export interface DrainSource {
  d: StepDoc;
  table: Table;
  /** 같은 것을 본 자세들 */
  seen: readonly Seen[];
  name: (mesh: string) => string;
}
const nameOf = (s: DrainSource, id: string | undefined): string => (id && flat(s.name(id))) || '—';
const partsOf = (s: DrainSource, l: readonly number[]): string[] => [...new Set(l.map((i) => nameOf(s, s.table.ids[i])))];

export function drainCsv(s: DrainSource, f: Fmt): File {
  const tr: Say = (ko) => translate(ko, screenLanguage());
  const mm = mmOf(s.d);
  const { use: u, pools } = s.table;
  const w = WORDS[u.what];
  const unit = (p: string): string => (f.unit ? ` (${f.unit}${p})` : '');
  // 1 nm 아래는 셈의 끝자리다
  const n = (v: number, pow = 1): number => (Math.abs(v) < 1e-6 ? 0 : Number((v * (f.factor / mm) ** pow).toPrecision(8)));
  const rows: (string | number)[][] = [
    [tr('번호'), tr('종류'), `${tr('부피')}${unit('³')}`, `${tr('깊이')}${unit('')}`, ...'XYZ'.split('').map((c) => `${tr(w.low)} ${c}${unit('')}`), ...'XYZ'.split('').map((c) => `${tr(w.lip)} ${c}${unit('')}`), tr('구멍을 뚫을 부품'), tr('닿는 부품'), tr('걸었을 때 위로 오는 쪽'), `${tr('지나가지 못하는 틈')}${unit('')}`, tr('비고')],
    ...pools.map(({ p, kind }, i): (string | number)[] => [i + 1, tr(KIND[u.what][kind]), n(p.volume, 3), n(p.deep), ...p.low.map((v) => n(v)), ...(p.lip ? p.lip.map((v) => n(v)) : ['', '', '']), nameOf(s, s.table.ids[p.floor]), partsOf(s, p.parts).join('; '), upText(u.up, f), n(u.pass), careOf(p).map(tr).join(' ')]),
  ];
  return { text: `\ufeff${toCsv(rows)}`, type: 'text/csv', tail: '-drain.csv', notes: [`액이 고이는 데를 CSV로 저장했습니다: ${fmtCount(rows.length - 1)}줄.`, ...(partial(s.d) ? [PARTIAL] : [])] };
}

/** 종이 mm: 제목, 줄 높이, 작은 글, 줄의 위아래 여백, 그림의 가장 큰 높이 */
const [BIG, ROW, SMALL, AIR, TALL] = [4.5, 4.2, 2, 1.1, 92];
type Col = readonly [head: string, wide: number, right?: true];

export function drainPdf(s: DrainSource, f: Fmt, viewer: Viewer3d | null, photo: (v: Viewer3d) => Shot | null = shoot): File {
  const { d, table: t } = s;
  const { use: u } = t;
  const w = WORDS[u.what];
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
  const head = { file, date: sheetAsk({ paper: '', scale: 0 }, d.name).date, unit: f.unit };
  const title = `${tr('액이 고이는 데')} — ${file}`;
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
  const table = (cols: readonly Col[], rows: readonly string[][]): void => {
    const need = cols.map(([text, most]) => most && Math.max(most, ...text.split(' ').map((q) => type.wide(q, SMALL) + 1.8)));
    const spare = Math.max(12, area.w - need.reduce((n, v) => n + v, 0));
    const whole = need.reduce((n, v) => n + (v || spare), 0);
    const wide = need.map((v) => ((v || spare) * area.w) / whole);
    const edges = wide.reduce<number[]>((e, v) => [...e, e[e.length - 1]! + v], [area.x]);
    const heads = cols.map(([text], i) => type.fold(text, SMALL, wide[i]! - 1.6));
    const deep = heads.reduce((m, l) => Math.max(m, l.length), 1) * 3.2 + 2 * AIR;
    const cell = (text: Line, i: number, base: number, h: number): void => put(text, [cols[i]![2] ? edges[i + 1]! - 0.8 : edges[i]! + 0.8, base], h, { right: !!cols[i]![2], most: wide[i]! - 1.6 });
    const top = (): void => {
      page.line([area.x, y], [area.x + area.w, y]);
      heads.forEach((l, i) => l.forEach((q, n) => cell(q, i, y - AIR - SMALL - 0.3 - n * 3.2, SMALL)));
      y -= deep;
      page.pen(0.5);
      page.line([area.x, y], [area.x + area.w, y]);
      page.pen(THIN);
    };
    const lines = rows.map((r) => r.map((q, i) => type.fold(q, PLAIN, wide[i]! - 1.6)));
    const tall = lines.map((r) => r.reduce((m, l) => Math.max(m, l.length), 1) * ROW + 2 * AIR);
    if (y - deep - (tall[0] ?? 0) < area.y) turn();
    top();
    lines.forEach((r, j) => {
      if (y - tall[j]! < area.y) {
        turn();
        y -= 2;
        top();
      }
      r.forEach((l, i) => l.forEach((q, n) => cell(q, i, y - AIR - PLAIN - 0.5 - n * ROW, PLAIN)));
      y -= tall[j]!;
      page.line([area.x, y], [area.x + area.w, y]);
    });
    y -= 2.5;
  };
  const mm = mmOf(d);
  turn();
  y -= 1;
  sumText(d, f, u.what, t.pools.map((x) => x.p)).forEach((x) => para(tr(x), 3.5, 5.6));
  if (t.pools.some((x) => x.kind === 'shut')) para(`! ${tr(SHUT_CARE)}`, 3, 5);
  if (t.over.length) para(`! ${tr(`겹친 부품 ${fmtCount(t.over.length)}쌍은 한 덩이로 봤습니다:`)} ${t.over.slice(0, 6).map(([a, b]) => `${nameOf(s, a)} · ${nameOf(s, b)}`).join(' / ')}`, 3, 5);
  if (partial(d)) para(`! ${tr(PARTIAL)}`, 3, 5);
  para([`${tr('보는 것')} ${tr(u.what === 'air' ? '담글 때 갇히는 공기' : '꺼낼 때 고이는 액')}`, `${tr('걸었을 때 위로 오는 쪽')} ${upText(u.up, f)}`, `${tr('지나가지 못하는 틈')} ${f.len(u.pass / mm)}`, `${tr('이보다 적으면 적지 않기')} ${volOf(d, f, u.least)}`, ...(t.small.n ? [tr(`적어서 뺀 것 ${fmtCount(t.small.n)}곳, 모두 ${volOf(d, f, t.small.volume)}`)] : [])].join(' · '));
  const coarse = stepText(d, f, t.step);
  for (const x of [...(coarse ? [coarse] : []), ...DRAIN_LIMITS]) para(tr(x));
  y -= 3;
  const shot = viewer && photo(viewer);
  if (shot) {
    const by = Math.min(area.w / shot.w, TALL / shot.h);
    const [wide, high] = [shot.w * by, shot.h * by];
    const x0 = area.x + (area.w - wide) / 2;
    if (y - high < area.y) turn();
    page.picture(0, [x0, y - high], wide, high);
    t.pools.forEach(({ p }, i) => {
      // 가장 낮은 자리가 가려졌으면 넘치는 자리나, 고인 것의 겉에서 보이는 데에
      const spots = [p.low, ...(p.lip ? [p.lip] : []), ...Array.from({ length: 40 }, (_, q) => Math.floor(((q + 0.5) * p.skin.length) / 120) * 3).filter((q) => q + 2 < p.skin.length).map((q) => [0, 1, 2].map((c) => p.skin[q + c]! + p.at[c]!))];
      const at = spots.reduce<P2 | null>((m, q) => m ?? shot.at(q.map((v) => v / mm) as [number, number, number]), null);
      if (at) put(String(i + 1), [x0 + at[0] * wide + 1.2, y - high + at[1] * high], 3.5);
    });
    y -= high + 4;
  }
  if (t.pools.length)
    table(
      [['No.', 8, true], [tr('종류'), 24], [tr('부피'), 24, true], [tr('깊이'), 16, true], [tr(w.lip), 34], [tr(w.hole), 0]],
      t.pools.map(({ p, kind }, i) => [String(i + 1), tr(KIND[u.what][kind]), volOf(d, f, p.volume), f.lenNum(p.deep / mm), p.lip ? spotOf(d, f, p.lip) : '—', `${nameOf(s, t.ids[p.floor])} ${spotOf(d, f, p.low)}`]),
    );
  for (const x of [NEAR, ROUGH]) {
    const own = t.pools.flatMap(({ p }, i) => (careOf(p).includes(x) ? [i + 1] : []));
    if (own.length) para(`! No. ${own.join(', ')} — ${tr(x)}`, 3, 5);
  }
  if (s.seen.length > 1) {
    y -= 2;
    table([[tr('본 자세'), 0], [tr('부피'), 34, true], [tr('자리 수'), 24, true], [tr('막힌 빈 속'), 24, true]], [...s.seen].sort((p, q) => p.volume - q.volume).map((x) => [upText(x.up, f), volOf(d, f, x.volume), fmtCount(x.n), fmtCount(x.shut)]));
  }
  pages.forEach((p, i) => numberSheet(p, paper, i + 1, pages.length));
  return { text: pdfFile(pages, title, type.fonts, undefined, shot ? [shot] : []), type: 'application/pdf', tail: '-drain.pdf', notes: [`액이 고이는 데를 PDF로 저장했습니다: ${fmtCount(t.pools.length)}곳, 모두 ${fmtCount(pages.length)}쪽.`, ...(partial(d) ? [PARTIAL] : [])] };
}
