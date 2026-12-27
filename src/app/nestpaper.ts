/**
 * 원판에 앉힌 것의 파일(606차 — 저장할 때 받는 조각): 원판마다의 DXF(같은 배치는 하나에 장수를 적어), 배치도와 표의 PDF, 엑셀(원판의 장 · 부품의 장 · 자리의 장), CSV(놓은 자리마다 한 줄).
 *
 * - DXF는 실제 크기이고 도면층을 자르는 선(OUTLINE · HOLES) · 굽힘선(BEND_UP · BEND_DOWN) · 번호(LABELS) · 원판의 테두리(SHEET)로 나눈다. 원과 곡선은 전개도의 식 그대로 옮긴다. 번호는 배치도와 표의 것이다
 * - 종이에는 다시 셈할 수 있게 넣은 값을 모두 적는다: 원판의 크기 · 사이 · 가장자리 · 돌리는 각 · 뒤집기 · 놓는 법 · 벌 수 · 값 · K
 * - 자리의 X · Y는 놓은 부품을 두른 네모의 왼쪽 아래가 원판의 왼쪽 아래에서 떨어진 거리다
 */
import { translate } from '../../site/i18n-core.mjs';
import { buildZip } from '../convert/zip';
import { flat } from './bom';
import { fieldNum, type Fmt, screenLanguage, sceneMm } from './display';
import type { StepDoc } from './doc';
import { type DrawLayer, outlineDxf } from './dxf';
import { toCsv } from './export';
import { type FileNote, NO_UNIT } from './facedxf';
import { safeFileName } from './filename';
import { kText } from './flatjob';
import { BEND_DOWN, BEND_UP } from './flatpaper';
import { fmtCount } from './format';
import { inker } from './nameink';
import { boxOf, scrap } from './nest';
import { BENDS, HOW, type Layout, type NestKind, type NestPrices, type NestTab, numbersText, placed, TURNS } from './nestask';
import { type P2, zoom } from './outline';
import { areaOf, PAPERS } from './paper';
import { type Page, pdfFile } from './pdf';
import { sheetAsk } from './pdfdlg';
import { type Line, Type } from './pdftext';
import { paperName } from './placed';
import { PLAIN, THIN } from './projectpdf';
import { emptySheet, numberSheet, type SetWords } from './setpaper';
import { mapSeg } from './sheetflat';
import { stepWords } from './stepsay';
import { ENGLISH } from './stepwords';
import { type Cell, writeXlsx } from './xlsx';

type Say = (ko: string) => string;
type File = Omit<FileNote, 'text'> & { text: string | Blob };
const screen: Say = (ko) => translate(ko, screenLanguage());
export type NestWhat = 'dxf' | 'pdf' | 'xlsx' | 'csv';

export async function nestFile(what: NestWhat, d: StepDoc, tabs: readonly NestTab[], prices: NestPrices, f: Fmt): Promise<File> {
  const list = tabs.filter((t) => t.sheets.length);
  return what === 'dxf' ? dxfOf(d, list) : what === 'pdf' ? pdfOf(d, list, prices, f) : what === 'xlsx' ? xlsxOf(d, list, prices, f) : csvOf(d, list, f);
}
/** 1 mm가 문서의 단위로 얼마인지 */
const unitOf = (d: StepDoc): number => 1 / (sceneMm(d.scene.units) || 1);
/** 묶음의 이름: 「3 mm · SS400」 */
export const groupText = (t: Pick<NestTab, 'g'>, d: StepDoc, f: Fmt): string => [f.len(t.g.t * unitOf(d)), flat(t.g.material)].filter(Boolean).join(' · ');
const sizeText = (p: readonly number[], d: StepDoc, f: Fmt): string => `${f.lenNum(p[0]! * unitOf(d))} × ${f.len(p[1]! * unitOf(d))}`;
const nameText = (k: NestKind, tr: Say): string => flat(k.name.replace(/[\u2066-\u2069]/g, '')) || tr('(이름 없음)');
/** 원판에서 가장 많이 쓴 몫의 글 */
const share = (v: number, f: Fmt): string => `${f.num(v * 100, 1)}%`;
/** 앉힌 조건을 다시 셈할 수 있게 */
export function termsOf(t: NestTab, d: StepDoc, f: Fmt, tr: Say): string[] {
  const { sheet, gap, edge, turns, flip, how, sets } = t.use;
  const { more } = t.use;
  const cross = [...t.across].filter((i) => !t.off.has(i));
  return [
    `${tr('원판')} ${sizeText(sheet, d, f)}`, ...more.map((x) => `${tr(x.n === null ? '다른 크기의 원판' : '남은 토막')} ${sizeText(x.size, d, f)}${x.n === null ? '' : ` ×${fmtCount(x.n)}`}${x.price === null ? '' : ` (${tr('원판 1장')}: ${f.num(x.price, 4)})`}`), `${tr('부품 사이')} ${f.len(gap * unitOf(d))}`, `${tr('가장자리 여유')} ${f.len(edge * unitOf(d))}`, `${tr('돌려 놓기')}: ${tr(TURNS[turns])}`,
    ...(turns === 'grain' && cross.length ? [`${tr('결에 직각으로')}: ${cross.map((i) => t.g.kinds[i]!.label).join(', ')}`] : []),
    tr(flip ? '뒤집어 놓음' : '뒤집지 않음'), `${tr('놓는 법')}: ${tr(HOW[how])}`, tr(`조립 ${fmtCount(sets)}벌`),
  ];
}

// ───────────────────────── DXF ─────────────────────────

const LAYERS: readonly DrawLayer[] = [
  { name: 'OUTLINE', color: 7, weight: 35 },
  { name: 'HOLES', color: 1, weight: 35 },
  { name: BEND_UP, color: 5, dashed: 'CENTER', weight: 18 },
  { name: BEND_DOWN, color: 3, dashed: true, weight: 18 },
  { name: 'LABELS', color: 2, weight: 18 },
  { name: 'SHEET', color: 8, weight: 18 },
];
/** 원판 한 장의 DXF. 길이는 문서의 단위로 */
export function layoutDxf(d: StepDoc, t: NestTab, l: Layout): string {
  const k = unitOf(d);
  const go = (p: readonly number[]): P2 => [p[0]! * k, p[1]! * k];
  const put = l.seats.map((s) => ({ x: placed(t.g.kinds[s.part]!, s), k: t.g.kinds[s.part]! }));
  const [w, h] = go(l.size);
  const { gap, edge, turns, flip, how } = t.use;
  const mm = (v: number): string => fieldNum(v, 6);
  return outlineDxf(
    {
      loops: [
        { segs: [{ kind: 'poly', pts: [[0, 0], [w, 0], [w, h], [0, h], [0, 0]] }], hole: false, layer: 'SHEET', whole: true },
        ...put.flatMap(({ x }) => [
          ...x.loops.map((q) => ({ hole: q.hole, layer: q.hole ? 'HOLES' : 'OUTLINE', whole: true as const, segs: q.segs.map((s) => mapSeg(s, go)) })),
          ...x.bends.map((b) => ({ hole: false, layer: b.up ? BEND_UP : BEND_DOWN, segs: [{ kind: 'line' as const, a: go(b.a), b: go(b.b) }] })),
        ]),
      ],
      size: [w, h],
    },
    d.scene.units,
    `OpenCAD STEP nesting, ${scrap(t.use, l.of) ? 'leftover sheet' : 'sheet'} ${mm(l.size[0])} x ${mm(l.size[1])} mm, thickness ${mm(t.g.t)} mm, cut ${l.nos.length} of this layout, gap ${mm(gap)}, edge ${mm(edge)}, turns ${turns}, flip ${flip ? 'yes' : 'no'}, by ${how}, K=${kText()}`,
    LAYERS,
    undefined,
    { layer: 'LABELS', list: put.map(({ x, k: kind }) => ({ at: go(x.spot), h: letter(kind) * k, text: kind.label, mid: true as const })) },
  );
}
/** 번호의 글자 높이(mm): 속에 드는 가장 큰 것, 많아야 20 */
const letter = (k: NestKind): number => Math.max(0.5, Math.min(20, k.spot.r, (1.6 * k.spot.r) / (0.45 * k.label.length)));

async function dxfOf(d: StepDoc, tabs: readonly NestTab[]): Promise<File> {
  const files = tabs.flatMap((t) => t.all.map((l) => ({ stem: [flat(t.g.material), `t${fieldNum(t.g.t, 3)}`, numbersText(l.nos).replace('–', '-').replaceAll(', ', '+'), t.use.more.length ? `${fieldNum(l.size[0], 1)}x${fieldNum(l.size[1], 1)}` : ''].filter(Boolean).join('_'), many: l.nos.length, text: layoutDxf(d, t, l) })));
  const tail = [
    '자르는 선은 OUTLINE·HOLES, 굽힘선은 BEND_UP(위로)·BEND_DOWN(아래로), 부품 번호는 LABELS, 원판의 테두리는 SHEET 도면층입니다. 자를 때는 자르는 선만 쓰십시오.',
    ...(d.scene.units === 'unknown' ? [NO_UNIT] : []),
  ];
  if (files.length === 1) return { text: files[0]!.text, tail: '-nest.dxf', notes: [files[0]!.many > 1 ? `원판의 배치를 DXF로 저장했습니다. 같은 배치로 ${fmtCount(files[0]!.many)}장을 자릅니다.` : '원판의 배치를 DXF로 저장했습니다.', ...tail] };
  const taken = new Set<string>();
  const enc = new TextEncoder();
  const zip = files.map((x) => {
    const end = x.many > 1 ? `_x${x.many}` : '';
    let name = safeFileName(x.stem, `${end}.dxf`);
    for (let n = 2; taken.has(name.toLowerCase()); n++) name = safeFileName(x.stem, `${end}_${n}.dxf`);
    taken.add(name.toLowerCase());
    return { name, data: enc.encode(x.text) };
  });
  return { text: await buildZip(zip), type: 'application/zip', tail: '-nest.zip', notes: [`원판의 배치 ${fmtCount(files.length)}개를 DXF로 저장해 ZIP 하나에 담았습니다. 파일 이름 끝의 x는 같은 배치로 자를 장수입니다.`, ...tail] };
}

// ───────────────────────── 표 ─────────────────────────

const digits = (v: number, places: number): string => String(Number(v.toFixed(places)) + 0);
/** 원판에 든 부품마다의 수 */
export function kindsIn(l: Layout): [part: number, n: number][] {
  const by = new Map<number, number>();
  for (const s of l.seats) by.set(s.part, (by.get(s.part) ?? 0) + 1);
  return [...by].sort((a, b) => a[0] - b[0]);
}
/** 놓지 않은 것: 들어가지 않은 것과 사람이 뺀 것 */
const missing = (t: NestTab, tr: Say): string[] => t.g.kinds.flatMap((k, i) => [...(t.left[i] ? [`${k.label} ${nameText(k, tr)} ×${fmtCount(t.left[i]!)}: ${tr('원판에 들어가지 않음')}`] : []), ...(t.out[i] ? [`${k.label} ${nameText(k, tr)} ×${fmtCount(t.out[i]!)}: ${tr('원판에서 뺌')}`] : [])]);

function csvOf(d: StepDoc, tabs: readonly NestTab[], f: Fmt): File {
  const tr = screen;
  const k = unitOf(d) * f.factor;
  const u = f.unit ? ` (${f.unit})` : '';
  const n = (v: number): number => Number((v * k).toPrecision(8));
  const rows: (string | number)[][] = [[`${tr('두께')}${u}`, tr('재질'), tr('원판 번호'), tr('장수'), tr('번호'), tr('이름'), `X${u}`, `Y${u}`, tr('돌린 각'), tr('뒤집음'), `${tr('가로')}${u}`, `${tr('세로')}${u}`, tr('비고'), `${tr('원판 가로')}${u}`, `${tr('원판 세로')}${u}`]];
  for (const t of tabs) {
    for (const l of t.all)
      for (const s of l.seats) {
        const kind = t.g.kinds[s.part]!;
        const [w, h] = boxOf(kind.part, s);
        rows.push([n(t.g.t), t.g.material, numbersText(l.nos), l.nos.length, kind.label, nameText(kind, tr), n(s.x), n(s.y), s.turn, s.flip ? tr('예') : '', n(w), n(h), '', n(l.size[0]), n(l.size[1])]);
      }
    t.g.kinds.forEach((kind, i) => {
      for (const [many, why] of [[t.left[i] ?? 0, '원판에 들어가지 않음'], [t.out[i] ?? 0, '원판에서 뺌']] as const) if (many) rows.push([n(t.g.t), t.g.material, '', many, kind.label, nameText(kind, tr), '', '', '', '', n(kind.flat.size[0]), n(kind.flat.size[1]), tr(why), '', '']);
    });
  }
  return { text: `\ufeff${toCsv(rows)}`, type: 'text/csv', tail: '-nest.csv', notes: [`원판에 놓은 자리를 CSV로 저장했습니다: 자리마다 한 줄, 모두 ${fmtCount(rows.length - 1)}줄.`] };
}

async function xlsxOf(d: StepDoc, tabs: readonly NestTab[], prices: NestPrices, f: Fmt): Promise<File> {
  const tr = screen;
  const k = unitOf(d) * f.factor;
  const u = f.unit ? ` (${f.unit})` : '';
  const head = (ko: string, tail = ''): Cell => ({ text: `${tr(ko)}${tail}`, bold: true });
  const len = (v: number): Cell => ({ num: digits(v * k, f.places + 1), places: f.places });
  const count = (v: number): Cell => ({ num: String(v) });
  const part = (v: number): Cell => ({ num: digits(v * 100, 2), places: 1 });
  const money = (v: number | null): Cell => (v === null ? '' : { num: digits(v, 2), places: 2 });
  const sheets: Cell[][] = [
    [head('두께', u), head('재질'), head('원판 번호'), head('장수'), head('원판 가로', u), head('원판 세로', u), head('부품 수(한 장)'), head('쓴 몫', ' (%)'), head('남는 토막 가로', u), head('남는 토막 세로', u), head('자르는 길이(한 장)', u), head('뚫는 수(한 장)'), head('남은 토막')],
    ...tabs.flatMap((t) => t.all.map((l): Cell[] => [len(t.g.t), t.g.material, numbersText(l.nos), count(l.nos.length), len(l.size[0]), len(l.size[1]), count(l.seats.length), part(l.area / l.size[0] / l.size[1]), l.rest ? len(l.rest[2]) : '', l.rest ? len(l.rest[3]) : '', len(l.cut), count(l.loops), scrap(t.use, l.of) ? tr('예') : ''])),
  ];
  const sums: Cell[][] = [
    [head('두께', u), head('재질'), head('장수'), head('넓이로만 본 하한'), head('부품 수'), head('쓴 몫', ' (%)'), head('자르는 길이', u), head('뚫는 수'), head('금액'), head('조건'), head('놓지 않은 것'), head('쓴 남은 토막')],
    ...tabs.map((t): Cell[] => [len(t.g.t), t.g.material, count(t.sum.sheets), count(t.sum.least), count(t.sum.pieces), part(t.sum.used), len(t.sum.cut), count(t.sum.loops), money(t.sum.money), [...termsOf(t, d, f, tr), ...priceText(t, prices, f, tr)].join(' · '), missing(t, tr).join('; '), count(t.sum.scraps)]),
  ];
  const kinds: Cell[][] = [
    [head('두께', u), head('재질'), head('번호'), head('이름'), head('가로', u), head('세로', u), head('놓은 수'), head('넓이', f.unit ? ` (${f.unit}²)` : ''), head('자르는 길이(하나)', u), head('뚫는 수(하나)'), head('굽힘')],
    ...tabs.flatMap((t) => t.g.kinds.flatMap((x, i): Cell[][] => (t.off.has(i) ? [] : [[len(t.g.t), t.g.material, x.label, nameText(x, tr), len(x.flat.size[0]), len(x.flat.size[1]), count(t.sheets.reduce((n, l) => n + l.filter((s) => s.part === i).length, 0)), { num: digits(x.area * k * k, 3), places: 2 }, len(x.cut), count(x.loops), count(x.flat.bends.length)]]))),
  ];
  const seats: Cell[][] = [
    [head('두께', u), head('재질'), head('원판 번호'), head('번호'), head('이름'), head('X', u), head('Y', u), head('돌린 각'), head('뒤집음')],
    ...tabs.flatMap((t) => t.all.flatMap((l) => l.seats.map((s): Cell[] => [len(t.g.t), t.g.material, numbersText(l.nos), t.g.kinds[s.part]!.label, nameText(t.g.kinds[s.part]!, tr), len(s.x), len(s.y), count(s.turn), s.flip ? tr('예') : '']))),
  ];
  const text = await writeXlsx([
    { name: tr('합계').slice(0, 31), rows: sums, wide: [9, 14, 8, 16, 9, 9, 14, 9, 12, 70, 40, 13], head: 1 },
    { name: tr('원판').slice(0, 31), rows: sheets, wide: [9, 14, 11, 8, 12, 12, 14, 10, 15, 15, 18, 14, 11], head: 1 },
    { name: tr('부품').slice(0, 31), rows: kinds, wide: [9, 14, 11, 28, 11, 11, 9, 14, 17, 14, 8], head: 1 },
    { name: tr('놓은 자리').slice(0, 31), rows: seats, wide: [9, 14, 11, 11, 28, 11, 11, 10, 9], head: 1 },
  ]);
  return { text, type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', tail: '-nest.xlsx', notes: ['원판의 표를 엑셀 파일로 저장했습니다. 합계, 원판, 부품, 놓은 자리의 장이 넷입니다.'] };
}
/** 넣은 값의 글(넣지 않은 것은 빠진다) */
function priceText(t: NestTab, p: NestPrices, f: Fmt, tr: Say): string[] {
  return ([['원판 1장', t.price], ['자르는 길이 1 m', p.metre], ['뚫기 1번', p.pierce]] as const).flatMap(([ko, v]) => (v === null ? [] : [`${tr(ko)}: ${f.num(v, 4)}`]));
}

// ───────────────────────── 종이 ─────────────────────────

/** 종이 mm: 제목, 줄 높이, 작은 글, 그림의 가장 큰 높이 */
const [BIG, ROW, SMALL, TALL] = [4.5, 4.4, 2, 128];

function pdfOf(d: StepDoc, tabs: readonly NestTab[], prices: NestPrices, f: Fmt): File {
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
  const a = areaOf(paper);
  const file = flat(paperName(d));
  const k = unitOf(d);
  const pages: Page[] = [];
  let page!: Page;
  let y = 0;
  const put = (text: string | Line, at: P2, h: number, { most = Infinity, right = false, tint = 0 } = {}): void => {
    type.draw(page, typeof text === 'string' ? type.fold(text, h)[0]! : text, at, h, { most, right, tint });
    page.pen(THIN);
  };
  const title = `${tr('원판에 앉히기')} — ${file}`;
  const turn = (): void => {
    page = emptySheet(paper, { file, date: sheetAsk({ paper: '', scale: 0 }, d.name).date, unit: f.unit }, type, say);
    pages.push(page);
    y = a.y + a.h - BIG;
    put(title, [a.x, y], BIG, { most: a.w });
    y -= 3;
  };
  const write = (s: string, h = PLAIN, room = a.w): void => {
    for (const l of type.fold(s, h, room)) {
      if (y - h * 1.7 < a.y) turn();
      put(l, [a.x, (y -= h * 1.7)], h);
    }
  };
  /** 표 하나: 머리는 쪽이 바뀌면 다시. 폭 0은 남는 만큼 */
  const table = (cols: readonly (readonly [head: string, wide: number, right?: true])[], rows: readonly (readonly string[])[]): void => {
    const need = cols.map(([t, w]) => w && Math.max(w, ...t.split(' ').map((q) => type.wide(q, SMALL) + 1.8)));
    const spare = a.w - need.reduce((n, v) => n + v, 0);
    const wide = need.map((v) => v || spare);
    const edges = wide.reduce<number[]>((e, v) => [...e, e[e.length - 1]! + v], [a.x]);
    const line = (cells: readonly Line[][], h: number, step: number): number => {
      cells.forEach((l, i) => l.forEach((q, n) => put(q, [cols[i]![2] ? edges[i + 1]! - 0.8 : edges[i]! + 0.8, y - 1 - h - n * step], h, { right: !!cols[i]![2], most: wide[i]! - 1.6 })));
      return Math.max(...cells.map((l) => l.length)) * step + 1.8;
    };
    const heads = cols.map(([t], i) => type.fold(t, SMALL, wide[i]! - 1.6));
    const top = (): void => {
      page.line([a.x, y], [a.x + a.w, y]);
      y -= line(heads, SMALL, 3.2);
      page.pen(0.5);
      page.line([a.x, y], [a.x + a.w, y]);
      page.pen(THIN);
    };
    const cells = rows.map((r) => r.map((s, i) => type.fold(s, PLAIN, wide[i]! - 1.6)));
    if (y - 14 < a.y) turn();
    top();
    for (const r of cells) {
      if (y - Math.max(...r.map((l) => l.length)) * ROW - 1.8 < a.y) {
        turn();
        y -= 2;
        top();
      }
      y -= line(r, PLAIN, ROW);
      page.line([a.x, y], [a.x + a.w, y]);
    }
    y -= 3;
  };
  const m = (v: number): string => (Number.isFinite(sceneMm(d.scene.units)) ? `${f.num(v / 1000, 2)} m` : f.len(v));

  // ── 첫 쪽: 묶음마다의 합과 조건 ──
  turn();
  y -= 1;
  table(
    [[tr('두께'), 20], [tr('재질'), 0], [tr('장수'), 13, true], [tr('넓이로만 본 하한'), 17, true], [tr('부품 수'), 15, true], [tr('쓴 몫'), 15, true], [tr('자르는 길이'), 24, true], [tr('뚫는 수'), 15, true], [tr('금액'), 24, true]],
    tabs.map((t) => [f.len(t.g.t * k), flat(t.g.material), `${fmtCount(t.sum.sheets)}${t.sum.scraps ? ` + ${fmtCount(t.sum.scraps)}` : ''}`, fmtCount(t.sum.least), fmtCount(t.sum.pieces), share(t.sum.used, f), m(t.sum.cut), fmtCount(t.sum.loops), t.sum.money === null ? '' : f.num(t.sum.money, 2)]),
  );
  if (tabs.some((t) => t.sum.scraps)) write(tr('장수의 + 뒤는 쓴 남은 토막의 수입니다.'));
  for (const t of tabs) {
    if (t.sum.unpriced) write(`${groupText(t, d, f)}: ${tr(`값이 없는 원판 ${fmtCount(t.sum.unpriced)}장은 빠짐`)}`);
    write(`${groupText(t, d, f)}: ${[...termsOf(t, d, f, tr), ...priceText(t, prices, f, tr)].join(' · ')}`);
    for (const s of missing(t, tr)) write(`   ${s}`);
  }
  if (tabs.some((t) => t.g.kinds.some((x, i) => !t.off.has(i) && x.flat.bends.length))) {
    write(tr(`판금은 K 값 ${f.num(Number(kText()), 4)}에서 펼친 것입니다.`));
    write(tr(BENDS));
  }
  write(tr('가장 적은 장수라고 약속하지 않습니다. 넓이로만 본 하한은 부품의 넓이를 모두 더해 원판으로 나눈 것이라, 이보다 적은 장수는 없습니다.'));
  write(tr('남는 토막은 부품을 두른 네모에서 부품 사이만큼 뗀 가장 넓은 빈 네모입니다. 자르는 길이는 윤곽의 길이이고, 윤곽마다 한 번 뚫는 것으로 셉니다.'));

  // ── 배치마다 한 쪽 ──
  for (const t of tabs)
    for (const l of t.all) {
      turn();
      const [W, H] = l.size;
      write([groupText(t, d, f), tr(l.nos.length > 1 ? `원판 번호 ${numbersText(l.nos)}(같은 배치 ${fmtCount(l.nos.length)}장)` : `원판 번호 ${numbersText(l.nos)}`)].join(' · '), 3);
      write([`${tr(scrap(t.use, l.of) ? '남은 토막' : '원판')} ${sizeText(l.size, d, f)}`, tr(`부품 ${fmtCount(l.seats.length)}개`), `${tr('쓴 몫')} ${share(l.area / W / H, f)}`, `${tr('자르는 길이')} ${m(l.cut)}`, `${tr('뚫는 수')} ${fmtCount(l.loops)}`, ...(l.rest ? [`${tr('남는 토막')} ${sizeText([l.rest[2], l.rest[3]], d, f)}`] : [])].join(' · '));
      // 이 쪽만 들고 가서 굽힌다
      if (l.seats.some((q) => t.g.kinds[q.part]!.flat.bends.length)) write(tr(BENDS));
      const z = Math.min(a.w / W, TALL / H);
      const o: P2 = [a.x + (a.w - W * z) / 2, y - 2 - H * z];
      const go = (p: readonly number[]): P2 => [o[0] + p[0]! * z, o[1] + p[1]! * z];
      const frame = ([x, q, w, h]: readonly number[]): void => page.stroke([{ kind: 'poly', pts: [[x!, q!], [x! + w!, q!], [x! + w!, q! + h!], [x!, q! + h!]].map(go) }], true);
      if (l.rest) {
        page.pen(THIN, [2, 1.5], 0, 0.55);
        frame(l.rest);
      }
      page.pen(0.4);
      frame([0, 0, W, H]);
      page.pen(0.2);
      const names: { at: P2; h: number; text: string }[] = [];
      for (const s of l.seats) {
        const kind = t.g.kinds[s.part]!;
        const x = placed(kind, s);
        for (const q of x.loops) page.stroke(q.segs.map((g) => zoom(g, z, o)), true);
        for (const b of x.bends) {
          page.pen(0.13, b.up ? [3, 0.8, 0.8, 0.8] : [1.2, 0.8]);
          page.line(go(b.a), go(b.b));
          page.pen(0.2);
        }
        names.push({ at: go(x.spot), h: Math.min(3, letter(kind) * z * 1.2), text: kind.label });
      }
      // 작아서 읽을 수 없는 번호도 1 mm로는 적는다: 크게 보면 읽힌다
      for (const x of names) {
        const h = Math.max(1, x.h);
        put(x.text, [x.at[0] - type.wide(x.text, h) / 2, x.at[1] - h / 2], h);
      }
      y = o[1] - 4;
      table(
        [[tr('번호'), 14], [tr('이름'), 0], [tr('크기'), 40, true], [tr('이 원판에'), 18, true], [tr('굽힘'), 14, true]],
        kindsIn(l).map(([i, n]) => [t.g.kinds[i]!.label, nameText(t.g.kinds[i]!, tr), sizeText(t.g.kinds[i]!.flat.size, d, f), fmtCount(n), t.g.kinds[i]!.flat.bends.length ? fmtCount(t.g.kinds[i]!.flat.bends.length) : '']),
      );
    }
  pages.forEach((p, i) => numberSheet(p, paper, i + 1, pages.length));
  return { text: pdfFile(pages, title, type.fonts), type: 'application/pdf', tail: '-nest.pdf', notes: [`원판의 배치도를 PDF로 저장했습니다: 배치 ${fmtCount(tabs.reduce((n, t) => n + t.all.length, 0))}개, 모두 ${fmtCount(pages.length)}쪽.`] };
}
