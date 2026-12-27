/**
 * 들어 올릴 때의 파일(610차 — 저장할 때 받는 조각): A4 세로의 PDF(지금 보는 그림에 줄과 훅을 겹친 것 · 조건 · 걸 자리와 줄의 표 · 드는 부품의 무게)와 CSV(걸 자리마다 한 줄).
 * 값과 글은 화면(liftview.ts)과 같고 화면 언어로 적는다. 숫자만 있는 종이가 현장에서 안전하다는 뜻으로 읽히지 않게, 셈하지 않은 것을 표보다 먼저 적는다
 */
import type { Viewer3d } from 'opencad-viewer3d';
import { translate } from '../../site/i18n-core.mjs';
import { flat } from './bom';
import { type Fmt, screenLanguage } from './display';
import type { StepDoc } from './doc';
import { toCsv } from './export';
import type { FileNote } from './facedxf';
import { fmtCount } from './format';
import { type Answer, careText, deg1, type Eye, eyeText, LIFT_LIMITS, type Load, mmOf, PLAY_TEXT, talkOf, tiltText, upText, type Use, WAY } from './liftask';
import type { V3 } from './lift';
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
export interface LiftSource {
  d: StepDoc;
  load: Load;
  use: Use;
  eyes: readonly Eye[];
  answer: Answer;
  /** 그림에서 줄마다의 번호를 놓을 자리(장면 단위) */
  spots: readonly V3[];
  name: (mesh: string) => string;
}
const nameOf = (s: LiftSource, id: string): string => flat(s.name(id)) || '—';

export function liftCsv(s: LiftSource, f: Fmt): File {
  const tr: Say = (ko) => translate(ko, screenLanguage());
  const talk = talkOf(s.d, f);
  const mm = mmOf(s.d);
  const u = f.unit ? ` (${f.unit})` : '';
  const n = (v: number): number => Number(((v / mm) * f.factor).toPrecision(8));
  const k = (v: number | null): number | string => (v === null ? '' : Number(v.toPrecision(6)));
  const a = s.answer;
  const rows: (string | number)[][] = [
    [tr('번호'), tr('부품'), tr('걸 자리'), `X${u}`, `Y${u}`, `Z${u}`, `${tr('줄의 길이')}${u}`, `${tr('가장 큰 힘')} (kg)`, `${tr('수평에서의 각')} (°)`, `${tr('축 방향의 힘')} (kg)`, `${tr('옆 방향의 힘')} (kg)`, `${tr('기울기')} (°)`, `${tr('무게')} (kg)`, tr('비고')],
    ...a.lines.map((l, i): (string | number)[] => {
      const e = s.eyes[i]!;
      return [
        i + 1, nameOf(s, e.mesh), eyeText(e, talk).map(tr).join('; '), ...a.points[i]!.map(n), n(l.long), k(l.most), k(l.slope), k(l.pull), k(l.side), i ? '' : k((a.hang.tilt * 180) / Math.PI), i ? '' : k(s.load.kg),
        i ? '' : [tr(tiltText(a.hang, f)), ...careText(a, s.use, talk, (id) => nameOf(s, id)).map((x) => x.map(tr).join(' '))].join('; '),
      ];
    }),
  ];
  return { text: `\ufeff${toCsv(rows)}`, type: 'text/csv', tail: '-lift.csv', notes: [`들어 올릴 때의 걸 자리와 줄의 힘을 CSV로 저장했습니다: ${fmtCount(rows.length - 1)}줄.`, ...(partial(s.d) ? [PARTIAL] : [])] };
}

/** 종이 mm: 제목, 줄 높이, 작은 글, 줄의 위아래 여백, 그림의 가장 큰 높이 */
const [BIG, ROW, SMALL, AIR, TALL] = [4.5, 4.2, 2, 1.1, 92];
type Col = readonly [head: string, wide: number, right?: true];

export function liftPdf(s: LiftSource, f: Fmt, viewer: Viewer3d | null, photo: (v: Viewer3d) => Shot | null = shoot): File {
  const { d, load, use: use1, answer: a } = s;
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
  const title = `${tr('들어 올릴 때')} — ${file}`;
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
  const talk = talkOf(d, f);
  const { len, kg } = talk;
  const mm = mmOf(d);
  turn();
  y -= 1;
  para(tr(tiltText(a.hang, f)), 3.5, 5.6);
  for (const x of careText(a, use1, talk, (id) => nameOf(s, id))) para(`! ${x.map(tr).join(' ')}`, 3, 5);
  if (partial(d)) para(`! ${tr(PARTIAL)}`, 3, 5);
  const limit = (name: string, v: string | null): string => `${tr(name)} ${v ?? tr('넣지 않음')}`;
  para([`${tr(`드는 부품 ${fmtCount(load.pieces)}개`)}`, `${tr('무게')} ${load.kinds.some((q) => q.rough) ? '≈ ' : ''}${kg(load.kg!)}`, `${tr('무게중심')} ${load.g!.map((v) => f.lenNum(v / mm)).join(', ')}${f.unit ? ` ${f.unit}` : ''}`].join(' · '));
  para([
    `${tr('위로 드는 쪽')} ${upText(use1.up, f)}`, tr(WAY[use1.way]), `${tr('걸이의 눈이 면에서 나온 높이')} ${len(use1.rise)}`, `${tr('줄의 굵기')} ${len(use1.thick)}`, limit('걸이 하나가 버티는 값', use1.eye === null ? null : kg(use1.eye)),
    limit('줄 하나가 버티는 값', use1.sling === null ? null : kg(use1.sling)), limit('기울기의 한도', use1.tilt === null ? null : deg1(f, use1.tilt)), `${tr('흔들림을 보아 힘에 곱할 수')} ${f.num(use1.shake, 2)}`,
  ].join(' · '));
  for (const t of LIFT_LIMITS) para(tr(t));
  y -= 3;
  const shot = viewer && photo(viewer);
  if (shot) {
    const by = Math.min(area.w / shot.w, TALL / shot.h);
    const [w, h] = [shot.w * by, shot.h * by];
    const x0 = area.x + (area.w - w) / 2;
    if (y - h < area.y) turn();
    page.picture(0, [x0, y - h], w, h);
    // 줄마다의 번호: 줄의 가운데 곁에
    s.spots.forEach((p, i) => {
      const at = shot.at(p);
      if (at) put(String(i + 1), [x0 + at[0] * w + 1.2, y - h + at[1] * h], 3.5);
    });
    y -= h + 4;
  }
  const u = f.unit ? ` (${f.unit})` : '';
  table(
    [['No.', 8, true], [tr('걸 자리'), 0], [`X${u}`, 14, true], [`Y${u}`, 14, true], [`Z${u}`, 14, true], [`${tr('줄의 길이')}${u}`, 13, true], [tr('가장 큰 힘'), 15, true], [tr('수평에서의 각'), 12, true], [tr('축 방향의 힘'), 15, true], [tr('옆 방향의 힘'), 15, true]],
    a.lines.map((l, i) => [String(i + 1), `${nameOf(s, s.eyes[i]!.mesh)} · ${eyeText(s.eyes[i]!, talk).map(tr).join(' · ')}`, ...a.points[i]!.map((v) => f.lenNum(v / mm)), f.lenNum(l.long / mm), kg(l.most), deg1(f, l.slope), l.pull === null ? '—' : kg(l.pull), l.side === null ? '—' : kg(l.side)]),
  );
  if (a.lines.length > 2) para(tr(PLAY_TEXT));
  y -= 2;
  table(
    [['No.', 10, true], [tr('부품'), 0], [tr('개수'), 14, true], [tr('하나의 무게'), 26, true], [tr('무게를 안 곳'), 44]],
    load.kinds.map((q) => [String(q.no), q.name || '—', fmtCount(q.count), kg(q.kg!), tr(q.from === 'typed' ? '넣은 무게' : q.from === 'picked' ? '고른 재질의 밀도' : '파일의 밀도')]),
  );
  pages.forEach((p, i) => numberSheet(p, paper, i + 1, pages.length));
  return { text: pdfFile(pages, title, type.fonts, undefined, shot ? [shot] : []), type: 'application/pdf', tail: '-lift.pdf', notes: [`들어 올릴 때를 PDF로 저장했습니다: 걸 자리 ${fmtCount(a.lines.length)}곳, 모두 ${fmtCount(pages.length)}쪽.`, ...(partial(d) ? [PARTIAL] : [])] };
}
