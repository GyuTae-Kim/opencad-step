/**
 * 용접 토치의 파일(611차 — 저장할 때 받는 조각): A4 세로의 PDF(지금 보는 그림 · 넣은 토치 · 부품을 놓기 전에 할 이음과 차례 · 이음마다의 표 · 못 대는 구간의 표)와 CSV(구간마다 한 줄).
 * 이음의 번호와 값과 글은 화면(torchview.ts)과 같고 화면 언어로 적는다. 셈하지 않은 것은 표보다 먼저 적는다
 */
import type { Viewer3d } from 'opencad-viewer3d';
import { translate } from '../../site/i18n-core.mjs';
import { crossesBox, drawBalls, seatBalls } from './balloon';
import { flat } from './bom';
import { type Fmt, screenLanguage } from './display';
import type { StepDoc } from './doc';
import { toCsv } from './export';
import type { FileNote } from './facedxf';
import type { V3 } from './fits';
import type { FitSide } from './fittable';
import { fmtCount } from './format';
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
import { lineOf, type Torch, type TorchRun } from './torch';
import { isAngle, reachOf, RUN_SAY, seatName, sideName, spanOf, startsOf, talkOf, tallyOf, type TorchRow, torchOrder, type TorchTable, TORCH_LIMITS, TORCH_NAME, TORCH_SAY } from './torchask';
import type { WeldPath } from './weld';

type File = Omit<FileNote, 'text'> & { text: string | Blob };
type Say = (ko: string) => string;
export interface TorchSource {
  d: StepDoc;
  table: TorchTable;
  rows: readonly TorchRow[];
  who: ReadonlyMap<string, FitSide>;
  /** 그림에 그 부품이 있는지(줄을 누르면 다른 부품이 숨는다) */
  shown: (id: string) => boolean;
}
const noOf = (s: FitSide): string => (s.no === null ? '' : `${s.no}${s.body ? `-${s.body}` : ''}`);
const nameOf = (s: FitSide, tr: Say): string => flat(s.name) || tr('(이름 없음)');
const degrees = (v: number): number => Math.ceil((v * 180) / Math.PI - 1e-6);
/** 이음과 쪽의 차례로 놓은 구간들 */
function runsOf({ table: t, rows }: TorchSource): { x: TorchRow; seam: number; tag: string; side: number; r: TorchRun; from: number; to: number; long: number }[] {
  return rows
    .flatMap((x) => x.seams.map((seam, i) => ({ x, seam, tag: x.tags[i]! })))
    .sort((p, q) => p.seam - q.seam)
    .flatMap(({ x, seam, tag }) =>
      t.result.seams[seam]!.sides.flatMap((s, side) => {
        const starts = startsOf(t.ask, seam, side);
        return s.runs.map((r) => {
          const [from, to] = spanOf(r, starts[r.line]!, s.long);
          return { x, seam, tag, side, r, from, to, long: s.long };
        });
      }),
    );
}

export function torchCsv(s: TorchSource, f: Fmt): File {
  const tr: Say = (ko) => translate(ko, screenLanguage());
  const { table: t } = s;
  const { mm } = t.ask;
  const u = f.unit ? ` (${f.unit})` : '';
  const n = (v: number): number => Number(((v / mm) * f.factor).toPrecision(8));
  const name = (l: readonly number[]): string => [...new Set(l.map((q) => seatName(t, s.who, s.d, q)))].join('; ');
  const rows: (string | number)[][] = [
    [tr('이음'), `${tr('번호')} 1`, `${tr('이름')} 1`, `${tr('번호')} 2`, `${tr('이름')} 2`, tr('쪽'), tr('용접할 쪽'), `${tr('쪽의 길이')}${u}`, `${tr('구간의 시작')}${u}`, `${tr('구간의 끝')}${u}`, tr('댈 수 있는지'), `${tr('비킨 각')} (°)`, tr('고쳐 잡는 데'), tr('막는 것'), tr('이 부품을 놓기 전이면 됨'), `X${u}`, `Y${u}`, `Z${u}`],
    ...runsOf(s).map(({ x, seam, tag, side, r, from, to, long }): (string | number)[] => {
      const j = t.ask.seams[seam]!;
      const at = lineOf(j.sides[side]![r.line]!, j.at, mm).at(r.at).p;
      return [
        tag, noOf(x.row.a), nameOf(x.row.a, tr), noOf(x.row.b), nameOf(x.row.b, tr), tr(sideName(x.row, side)), x.sides.includes(side) ? tr('용접함') : '', n(long), n(from), n(to), tr(RUN_SAY[r.state]), r.state === 'ok' ? degrees(r.lean) : '', r.turns || '',
        name(r.hits), r.state === 'ok' ? '' : tr(r.before ? '예' : '아니요'), ...at.map(n),
      ];
    }),
  ];
  return { text: `\ufeff${toCsv(rows)}`, type: 'text/csv', tail: '-torch.csv', notes: [`용접 토치의 답을 CSV로 저장했습니다: 구간마다 한 줄, 모두 ${fmtCount(rows.length - 1)}줄.`, ...(partial(s.d) ? [PARTIAL] : [])] };
}

/** 종이 mm: 제목, 줄 높이, 작은 글, 줄의 위아래 여백, 그림의 가장 큰 높이, 번호 동그라미의 반지름 */
const [BIG, ROW, SMALL, AIR, TALL, BALL] = [4.5, 4.2, 2, 1.1, 96, 2.1];
type Col = readonly [head: string, wide: number, right?: true];

/** 그림에서 이음의 번호를 놓을 데: 이름표의 자리가 가려졌으면 쪽마다 고르게 나눈 자리 가운데 처음 보이는 데 */
function sightOf(shot: Shot, sides: readonly WeldPath[][], at: V3, mm: number): P2 | null {
  const first = shot.at(at);
  if (first) return first;
  for (const path of sides.flat()) {
    const line = lineOf(path, at, mm);
    for (let k = 0; k < 8; k++) {
      const seen = shot.at(line.at(((k + 0.5) / 8) * line.long).p.map((v) => v / mm));
      if (seen) return seen;
    }
  }
  return null;
}
export function torchPdf(s: TorchSource, f: Fmt, viewer: Viewer3d | null, photo: (v: Viewer3d) => Shot | null = shoot): File {
  const { d, table: t, rows } = s;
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
  const title = `${tr('용접 토치')} — ${file}`;
  const pages: Page[] = [];
  let page!: Page;
  let y = 0;
  const put = (text: string | Line, at: P2, h: number, { most = Infinity, right = false, tint = 0 } = {}): void => {
    type.draw(page, typeof text === 'object' ? text : type.fold(text, h)[0]!, at, h, { most, right, tint });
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
  const table = (cols: readonly Col[], cells: readonly string[][]): void => {
    const need = cols.map(([text, most]) => most && Math.max(most, ...text.split(' ').map((q) => type.wide(q, SMALL) + 1.8)));
    const fixed = need.reduce((n, v) => n + v, 0);
    const loose = need.filter((v) => !v).length || 1;
    const spare = Math.max(14, (area.w - fixed) / loose);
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
    const lines = cells.map((r) => r.map((q, i) => type.fold(q, PLAIN, wide[i]! - 1.6)));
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
  const { mm, torch } = t.ask;
  const k = talkOf(f, mm);
  const name = (l: readonly number[]): string => [...new Set(l.map((q) => seatName(t, s.who, d, q)))].join(', ');
  turn();
  y -= 1;
  para(tallyOf(rows).map(tr).join(' · '), 3.2, 5.2);
  if (partial(d)) para(`! ${tr(PARTIAL)}`, 3, 5);
  const { order, knots } = torchOrder(t, rows);
  const tag = (i: number): string => rows.flatMap((x) => (x.seams.includes(i) ? [x.tags[x.seams.indexOf(i)]!] : []))[0]!;
  if (order.length) para(`${tr('앞뒤가 매인 이음을 용접하는 차례:')} ${order.map(tag).join(' → ')}`);
  if (knots.length) para(`! ${tr('서로 먼저 용접해야 해 차례로는 풀리지 않는 이음:')} ${knots.map(tag).join(', ')}`);
  para((Object.keys(TORCH_NAME) as (keyof Torch)[]).map((q) => `${tr(TORCH_NAME[q])} ${isAngle(q) ? f.deg(torch[q]) : k.len(torch[q])}`).join(' · '));
  for (const l of TORCH_LIMITS) para(tr(l));
  y -= 3;
  const shot = viewer && photo(viewer);
  if (shot) {
    const by = Math.min(area.w / shot.w, TALL / shot.h);
    const [w, h] = [shot.w * by, shot.h * by];
    const from: P2 = [area.x + (area.w - w) / 2, y - h];
    if (from[1] < area.y) {
      turn();
      from[1] = y - h;
    }
    page.picture(0, from, w, h);
    const pins = rows.flatMap((x) => x.seams.flatMap((seam, i) => {
      const j = t.ask.seams[seam]!;
      const at = s.shown(t.ids[j.a]!) && s.shown(t.ids[j.b]!) ? sightOf(shot, j.sides, j.at, mm) : null;
      return at ? [{ at: [from[0] + at[0] * w, from[1] + at[1] * h] as P2, texts: [x.tags[i]!] }] : [];
    }));
    const balls = seatBalls(pins, { room: [area.x, from[1], area.x + area.w, from[1] + h] as const, drawn: () => false, written: (b) => pins.some(({ at }) => at[0] > b[0]! && at[0] < b[2]! && at[1] > b[1]! && at[1] < b[3]!), through: (p, q) => pins.some(({ at }) => crossesBox(p, q, [at[0] - 0.4, at[1] - 0.4, at[0] + 0.4, at[1] + 0.4]) && Math.hypot(at[0] - p[0], at[1] - p[1]) > 0.5) }, BALL);
    for (const b of balls) drawBalls(page, b, BALL);
    y = from[1] - 1.5;
    for (const l of type.fold(tr('그림의 번호는 용접 표의 이음 번호입니다. 초록은 댈 수 있는 데, 노랑은 넣는 길을 모르는 데, 빨강은 댈 수 없는 데입니다.'), SMALL, area.w)) put(l, [area.x, (y -= 3.2)], SMALL, { tint: 0.35 });
    y -= 4;
  }
  const u = f.unit ? ` (${f.unit})` : '';
  const pair = (x: TorchRow): string => [x.row.a, x.row.b].map((q) => [noOf(q), nameOf(q, tr)].filter(Boolean).join(' ')).join(' ↔ ');
  const tags = (x: TorchRow): string => x.tags.join(', ');
  table(
    [[tr('이음'), 14], [tr('부품'), 0], [tr('쪽'), 16], [`${tr('댈 수 있는 길이')}${u}`, 19, true], [`${tr('이음 길이')}${u}`, 16, true], [tr('비킨 각'), 11, true], [tr('댈 수 있는지'), 30], [tr('뒤에 놓을 부품 · 막는 것'), 0]],
    rows.map((x) => [
      tags(x), pair(x), x.sides.map((q) => tr(sideName(x.row, q))).join(', '), k.num(reachOf(x)), k.num(x.long), x.ok > 0 ? k.deg(x.lean) : '—', tr(TORCH_SAY[x.say]),
      x.say === 'ends' ? '' : [...(x.later.length ? [`${tr('뒤에 놓을 부품:')} ${name(x.later)}`] : []), ...(x.hits.length ? [`${tr(x.own ? '용접할 두 부품에 막힘:' : '막는 것:')} ${name(x.hits)}`] : [])].join(' · '),
    ]),
  );
  const lost = runsOf(s).filter(({ x, side, r }) => r.state !== 'ok' && x.sides.includes(side));
  if (lost.length) {
    para(tr('댈 수 없는 구간'), 3, 5);
    y -= 1;
    table(
      [[tr('이음'), 14], [tr('쪽'), 16], [`${tr('구간의 시작')}${u}`, 17, true], [`${tr('구간의 끝')}${u}`, 17, true], [tr('댈 수 있는지'), 44], [tr('막는 것'), 0], [tr('이 부품을 놓기 전이면 됨'), 22]],
      lost.map(({ x, tag: no, side, r, from, to }) => [no, tr(sideName(x.row, side)), k.num(from), k.num(to), tr(RUN_SAY[r.state]), name(r.hits), tr(r.before ? '예' : '아니요')]),
    );
  }
  pages.forEach((p, i) => numberSheet(p, paper, i + 1, pages.length));
  return { text: pdfFile(pages, title, type.fonts, undefined, shot ? [shot] : []), type: 'application/pdf', tail: '-torch.pdf', notes: [`용접 토치의 답을 PDF로 저장했습니다: 이음 ${fmtCount(rows.length)}줄, 모두 ${fmtCount(pages.length)}쪽.`, ...(shot ? [] : ['3D 그림을 그리지 못해 표만 적었습니다.']), ...(partial(d) ? [PARTIAL] : [])] };
}
