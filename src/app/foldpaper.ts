/**
 * 접는 차례의 파일(607차 — 접는 차례를 열 때 함께 받는 조각): 절곡기 앞에 두는 PDF(첫 쪽은 조건 · 차례표 · 번호를 적은 펼친 그림, 다음 쪽부터 걸음마다 옆모습과 입체), CSV(걸음마다 한 줄), 굽힘선에 차례의 번호를
 * 적은 전개도 DXF.
 *
 * - 종이에는 다시 셈할 수 있게 공구의 값과 K를 모두 적고, 셈하지 않은 것과 그림의 색 · 선의 뜻도 적는다
 * - 닿는 걸음이 있는 차례도 저장한다: 첫 쪽의 맨 위와 그 걸음에 까닭을 적는다
 */
import { translate } from '../../site/i18n-core.mjs';
import { flat as plain } from './bom';
import { type Fmt, screenLanguage } from './display';
import type { StepDoc } from './doc';
import { toCsv } from './export';
import { type FileNote, NO_UNIT } from './facedxf';
import { kText, type Laid, plainName, remarkOf, times } from './flatjob';
import { flatDxf } from './flatpaper';
import { placeTags } from './flattags';
import { careText, doneText, factText, FORCE, forceOf, type FoldUse, gaugeText, LIMITS, mmOf, moveText, numbersOf, seenText, SIDE, SOLID, type Talk, talkOf, termsOf, whyText } from './foldask';
import { type Bench, type FoldAnswer, sizeAfter } from './foldorder';
import { type Pic, sidePic, solidPic, type Tone } from './foldpic';
import { fmtCount } from './format';
import { inker } from './nameink';
import { type P2, zoom } from './outline';
import { areaOf, PAPERS } from './paper';
import { type Page, pdfFile, type Tint } from './pdf';
import { sheetAsk } from './pdfdlg';
import { type Line, Type } from './pdftext';
import { PLAIN, THIN } from './projectpdf';
import { emptySheet, numberSheet, type SetWords } from './setpaper';
import type { FlatSheet } from './sheetflat';
import { stepWords } from './stepsay';
import { ENGLISH } from './stepwords';

type File = Omit<FileNote, 'text'> & { text: string };
type Say = (ko: string) => string;
type Whole = Laid & { flat: FlatSheet };
export type FoldWhat = 'pdf' | 'csv' | 'dxf';

export function foldFile(what: FoldWhat, d: StepDoc, x: Whole, b: Bench, a: FoldAnswer, use: FoldUse, own: boolean, f: Fmt): File {
  return what === 'pdf' ? pdfOf(d, x, b, a, use, own, f) : what === 'csv' ? csvOf(d, x, b, a, use, f) : dxfOf(d, x, a);
}

/** 굽힘선마다 차례의 번호를 가운데에. 글자는 굽힘선의 길이에 드는 만큼, 많아야 10 mm */
function dxfOf(d: StepDoc, x: Whole, a: FoldAnswer): File {
  const no = numbersOf(a, x.plan.bends.length);
  const mm = mmOf(d);
  const order = x.flat.bends.map((l) => {
    const text = String(no[l.no]!);
    return { at: [(l.a[0] + l.b[0]) / 2, (l.a[1] + l.b[1]) / 2] as P2, h: Math.min(10 / mm, Math.hypot(l.b[0] - l.a[0], l.b[1] - l.a[1]) / (2 * text.length)), text, mid: true as const };
  });
  return { text: flatDxf(x.flat, x.plan, d.scene.units, `${remarkOf(x)}, BEND_ORDER = bending sequence`, order), tail: '-fold.dxf', notes: ['굽힘선에 접는 차례의 번호를 적은 전개도를 DXF로 저장했습니다.', '바깥 윤곽은 OUTLINE, 구멍은 HOLES, 굽힘선은 BEND_UP(위로)·BEND_DOWN(아래로), 차례의 번호는 BEND_ORDER 도면층입니다. 자를 때는 번호를 빼십시오.', ...(d.scene.units === 'unknown' ? [NO_UNIT] : [])] };
}

function csvOf(d: StepDoc, x: Whole, b: Bench, a: FoldAnswer, use: FoldUse, f: Fmt): File {
  const tr: Say = (ko) => translate(ko, screenLanguage());
  const talk = talkOf(d, f, b, use, numbersOf(a, x.plan.bends.length));
  const u = f.unit ? ` (${f.unit})` : '';
  const n = (mm: number): number => Number(((mm / mmOf(d)) * f.factor).toPrecision(8));
  const deg = (g: number): number => Number(((b.sheet.bends[g]!.angle * 180) / Math.PI).toFixed(3));
  const rows: (string | number)[][] = [[tr('차례'), `${tr('각')} (°)`, tr('판을 놓는 법'), `${tr('백게이지')}${u}`, `${tr('접은 뒤 바깥 치수')}${u}`, `${tr('안쪽 반지름')}${u}`, `${tr('V 홈의 폭')}${u}`, `${tr('굽힘선')}${u}`, `${tr('펀치의 길이')}${u}`, `${tr('힘')} (kN)`, tr('비고')]];
  a.steps.forEach((s, i) => rows.push([i + 1, deg(s.bends[0]!), moveText(s, !i, talk, x.part.mirror).map(tr).join('; '), s.gauge === null ? '' : n(s.gauge), s.outer === null ? '' : n(s.outer), n(b.sheet.bends[s.bends[0]!]!.r), n(b.V), n(s.line[1] - s.line[0]), n(s.tool[1] - s.tool[0]), use.strong === null ? '' : Number(forceOf(s, b, use.strong).toFixed(2)), [...(s.stuck ? whyText(s.stuck, talk) : []), ...gaugeText(s, talk).slice(s.gauge === null ? 0 : 1), ...careText(s, talk, x.part.mirror)].map(tr).join('; ')]));
  a.left.forEach((s, i) => rows.push([a.steps.length + i + 1, deg(s.bends[0]!), tr('접지 못함'), '', '', n(b.sheet.bends[s.bends[0]!]!.r), n(b.V), '', '', '', whyText(s.stuck!, talk).map(tr).join('; ')]));
  return { text: `\ufeff${toCsv(rows)}`, type: 'text/csv', tail: '-fold.csv', notes: [`접는 차례를 CSV로 저장했습니다: 모두 ${fmtCount(rows.length - 1)}줄.`] };
}

// ───────────────────────── 종이 ─────────────────────────

/** 종이 mm: 제목, 줄 높이, 작은 글, 걸음 하나의 그림 높이 */
const [BIG, ROW, SMALL, TALL] = [4.5, 4.4, 2, 44];
/** 그림의 칠. 입체의 면은 밝기를 곱한다 */
const TINT: Record<Tone, Tint> = { punch: 0.78, die: 0.66, sheet: 0.1, bad: [0.8, 0.1, 0.1], face: 0.9, was: 0.45, front: 0.97, rear: 0.62, now: [0.35, 0.6, 0.95], edge: 0.15, stop: 0.45 };

function picture(page: Page, { items, box: [x0, y0, x1, y1] }: Pic, [x, y]: P2, w: number, h: number): void {
  const k = Math.min(w / (x1 - x0), h / (y1 - y0));
  const o: P2 = [x + (w - (x1 - x0) * k) / 2 - x0 * k, y + (h - (y1 - y0) * k) / 2 - y0 * k];
  const go = (p: readonly number[]): P2 => [o[0] + p[0]! * k, o[1] + p[1]! * k];
  for (const { pts, tone, light = 1 } of items) {
    const t = TINT[tone];
    page.pen(tone === 'edge' ? 0.12 : 0.1, tone === 'was' ? [0.8, 0.6] : [], 0, typeof t === 'number' ? t * light : (t.map((v) => v * light) as [number, number, number]));
    const p = pts.map(go);
    if (pts.length === 2) page.stroke([{ kind: 'poly', pts: p }]);
    else {
      page.fill([p]);
      // 이웃한 조각 사이에 실금이 보이지 않게 같은 색으로 두른다
      page.stroke([{ kind: 'poly', pts: p }], true);
    }
  }
  page.pen(THIN);
}

function pdfOf(d: StepDoc, x: Whole, b: Bench, a: FoldAnswer, use: FoldUse, own: boolean, f: Fmt): File {
  let ink: ReturnType<typeof inker> | null = null;
  try {
    ink = inker();
  } catch {
    // 캔버스를 쓸 수 없으면 글자의 유니코드 번호로 적힌다
  }
  const type = new Type(ink);
  const screen = screenLanguage();
  const words = stepWords(screen);
  // 글자를 그리지 못하게 막는 브라우저에서는 말이 모두 유니코드 번호가 된다: 영어로
  const lang = !words || type.knows(Object.values(words).join('')) ? screen : 'en';
  const tr: Say = (ko) => translate(ko, lang);
  const say: SetWords = { say: (lang === screen && words) || ENGLISH, material: '', mass: '' };
  const paper = PAPERS.find((p) => p.key === 'A4P')!;
  const area = areaOf(paper);
  const file = plain(d.name);
  const no = numbersOf(a, x.plan.bends.length);
  const talk: Talk = talkOf(d, f, b, use, no);
  const per = mmOf(d);
  const pages: Page[] = [];
  let page!: Page;
  let y = 0;
  const put = (text: string | Line, at: P2, h: number, { most = Infinity, right = false, tint = 0 as Tint } = {}): void => {
    type.draw(page, typeof text === 'string' ? type.fold(text, h)[0]! : text, at, h, { most, right, tint: tint as number });
    page.pen(THIN);
  };
  const name = `${plain(plainName({ ...x.part, name: tr(x.part.name) }))}${times(x.part)}`;
  const title = `${tr('접는 차례')} — ${name}`;
  const turn = (): void => {
    page = emptySheet(paper, { file, date: sheetAsk({ paper: '', scale: 0 }, d.name).date, unit: f.unit }, type, say);
    pages.push(page);
    y = area.y + area.h - BIG;
    put(title, [area.x, y], BIG, { most: area.w });
    y -= 3;
  };
  const write = (s: string, h = PLAIN, left = 0, room = area.w - left): void => {
    for (const l of type.fold(s, h, room)) {
      if (y - h * 1.7 < area.y) turn();
      put(l, [area.x + left, (y -= h * 1.7)], h);
    }
  };
  const line = (l: readonly string[]): string => l.map(tr).join(' · ');

  // ── 첫 쪽: 조건, 차례표, 번호를 적은 펼친 그림 ──
  turn();
  y -= 1;
  write(`${tr(doneText(a, own))} ${tr(seenText(a, own))}`, 3);
  const size = sizeAfter(b.sheet, a.steps, a.steps.length - 1).map((v) => v / per) as [number, number, number];
  write([`${tr('두께')} ${f.len(x.plan.t)}`, `${tr('펼친 크기')} ${f.lenNum(x.flat.size[0])} × ${f.len(x.flat.size[1])}`, ...(a.steps.length ? [`${tr(a.left.length ? '여기까지 접은 크기' : '다 접은 크기')} ${f.lenNum(size[0])} × ${f.lenNum(size[1])} × ${f.len(size[2])}`] : []), `K ${f.num(Number(kText()), 4)}`].join(' · '));
  write(termsOf(talk, tr).join(' · '));
  a.left.forEach((s) => write(`${[...new Set(s.bends.map((q) => no[q]!))].map(fmtCount).join(', ')}: ${tr('접지 못함')} — ${line(whyText(s.stuck!, talk))}`));
  y -= 2;
  const cols: readonly (readonly [string, number, true?])[] = [[tr('차례'), 12, true], [tr('각'), 16, true], [tr('판을 놓는 법'), 0], [tr('백게이지'), 24, true], [tr('접은 뒤 바깥 치수'), 24, true], [tr('펀치의 길이'), 22, true], ...(use.strong === null ? [] : [[`${tr('힘')} (kN)`, 16, true] as const])];
  const need = cols.map(([t, w]) => w && Math.max(w, ...t.split(' ').map((q) => type.wide(q, SMALL) + 1.8)));
  const spare = area.w - need.reduce((n, v) => n + v, 0);
  const wide = need.map((v) => v || spare);
  const edges = wide.reduce<number[]>((e, v) => [...e, e[e.length - 1]! + v], [area.x]);
  const cells = (row: readonly Line[][], h: number, by: number): number => {
    row.forEach((l, i) => l.forEach((q, n) => put(q, [cols[i]![2] ? edges[i + 1]! - 0.8 : edges[i]! + 0.8, y - 1 - h - n * by], h, { right: !!cols[i]![2], most: wide[i]! - 1.6 })));
    return Math.max(...row.map((l) => l.length)) * by + 1.8;
  };
  const head = (): void => {
    page.line([area.x, y], [area.x + area.w, y]);
    y -= cells(cols.map(([t], i) => type.fold(t, SMALL, wide[i]! - 1.6)), SMALL, 3.2);
    page.pen(0.5);
    page.line([area.x, y], [area.x + area.w, y]);
    page.pen(THIN);
  };
  if (a.steps.length) head();
  a.steps.forEach((s, i) => {
    const len = (mm: number): string => f.lenNum(mm / per);
    const row = [fmtCount(i + 1), f.deg((b.sheet.bends[s.bends[0]!]!.angle * 180) / Math.PI), [...(s.stuck ? whyText(s.stuck, talk) : []), ...moveText(s, !i, talk, x.part.mirror)].map(tr).join(' · '), s.gauge === null ? '-' : len(s.gauge), s.outer === null ? '-' : len(s.outer), len(s.tool[1] - s.tool[0]), ...(use.strong === null ? [] : [f.num(forceOf(s, b, use.strong), 1)])].map((t, k) => type.fold(t, PLAIN, wide[k]! - 1.6));
    if (y - Math.max(...row.map((l) => l.length)) * ROW - 1.8 < area.y) {
      turn();
      y -= 2;
      head();
    }
    y -= cells(row, PLAIN, ROW);
    page.line([area.x, y], [area.x + area.w, y]);
  });
  y -= 3;
  const [W, H] = x.flat.size;
  const z = Math.min((area.w - 16) / W, 92 / H);
  if (y - H * z - 14 < area.y) turn();
  const o: P2 = [area.x + (area.w - W * z) / 2, y - 7 - H * z];
  page.pen(0.4);
  for (const l of x.flat.loops) page.stroke(l.segs.map((s) => zoom(s, z, o)), true);
  for (const t of placeTags(x.flat, z, (q) => String(no[q]!), { size: (s) => [type.wide(s, 2.8) / 2 + 0.8, 2.2], stub: 2, aside: 0.5, lead: 3.5, near: 40, dims: false })) {
    page.pen(THIN, x.plan.bends[t.no]!.up ? [8, 1.5, 1.5, 1.5] : [2.5, 1.5]);
    for (const [p, q] of t.lines) page.line([o[0] + p[0], o[1] + p[1]], [o[0] + q[0], o[1] + q[1]]);
    page.pen(THIN);
    if (t.lead) page.line([o[0] + t.lead.line[0][0], o[1] + t.lead.line[0][1]], [o[0] + t.lead.line[1][0], o[1] + t.lead.line[1][1]]);
    if (t.box) put(t.text, [o[0] + t.box.c[0] - type.wide(t.text, 2.8) / 2, o[1] + t.box.c[1] - 1.4], 2.8);
  }
  y = o[1] - 5;
  write(tr('펼친 그림의 번호가 접는 차례입니다. 위로 접는 굽힘선은 긴 점선, 아래로는 짧은 점선입니다.'));
  for (const s of [...LIMITS, ...(use.strong === null ? [] : [FORCE])]) write(tr(s));

  // ── 걸음마다: 왼쪽에 옆모습, 오른쪽에 입체 ──
  /** 접지 못한 굽힘은 접을 수 있는 데까지 접은 뒤에 대어 본 모습을 */
  const shown = [...a.steps, ...a.left];
  shown.forEach((s, i) => {
    const upto = i < a.steps.length ? a.steps : [...a.steps, s];
    const at = Math.min(i, a.steps.length);
    if (!i) {
      turn();
      write(tr(SIDE));
      write(tr(SOLID));
    }
    const angle = f.deg((b.sheet.bends[s.bends[0]!]!.angle * 180) / Math.PI);
    const facts = [...(s.stuck ? [line(whyText(s.stuck, talk))] : []), ...(i < a.steps.length ? [line(gaugeText(s, talk)), line(factText(s, talk)), ...careText(s, talk, x.part.mirror).map(tr)] : [])];
    const tall = 9 + facts.reduce((n, t) => n + type.fold(t, PLAIN, area.w).length, 0) * PLAIN * 1.7 + TALL + 4;
    if (y - tall < area.y) turn();
    y -= 3;
    page.line([area.x, y], [area.x + area.w, y]);
    write(`${fmtCount(i + 1)}. ${tr(`${angle} 접기`)} — ${line(i < a.steps.length ? moveText(s, !i, talk, x.part.mirror) : ['접지 못함'])}`, 3);
    for (const t of facts) write(t);
    y -= TALL + 2;
    picture(page, sidePic(b, upto, at), [area.x, y], area.w * 0.52, TALL);
    if (i < a.steps.length) picture(page, solidPic(b, a.steps, i, x.part.mirror), [area.x + area.w * 0.54, y], area.w * 0.46, TALL);
  });
  pages.forEach((p, i) => numberSheet(p, paper, i + 1, pages.length));
  return { text: pdfFile(pages, title, type.fonts), type: 'application/pdf', tail: '-fold.pdf', notes: [`접는 차례를 PDF로 저장했습니다: 걸음 ${fmtCount(a.steps.length)}개, 모두 ${fmtCount(pages.length)}쪽.`] };
}
