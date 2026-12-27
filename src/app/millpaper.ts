/**
 * 깎기 표의 파일(604차 — 저장할 때 받는 조각): A4 세로의 PDF(지금 보는 방향의 그림 · 부품마다의 방향과 치수), 엑셀(부품마다의 장과 치수의 장), CSV(방향과 치수마다 한 줄, 자리의 XYZ). 값과 글은 화면의 표(millview.ts)와 같고 화면 언어로 적는다.
 *
 * - 부품이 여러 자리에 있으면 방향과 XYZ는 지금 보는 자리(보지 않았으면 첫 자리)의 것이다
 * - PDF의 번호는 표의 차례이고, 그림에는 편 부품의 것만 놓는다
 */
import type { Viewer3d } from 'opencad-viewer3d';
import { translate } from '../../site/i18n-core.mjs';
import { crossesBox, drawBalls, seatBalls } from './balloon';
import { flat } from './bom';
import { type Fmt, screenLanguage } from './display';
import { meshById, type StepDoc } from './doc';
import { toCsv } from './export';
import type { FileNote } from './facedxf';
import type { FitSide } from './fittable';
import { fmtCount } from './format';
import { faultsOf, FAULT, type MillGroup, type MillRow, ratioOf, spotAt, sumUp, wayAt, wayText, WHAT } from './milltable';
import { dirBits, goneBits, groupBits, groupWas, LOST, type MillMore, type MillTable, rowNotes, rowWas, wasTally, wayCount, WAYS } from './millview';
import { peeks } from './moldpaper';
import { paperName } from './placed';
import type { WasBit } from './weldview';
import { inker } from './nameink';
import type { P2 } from './outline';
import { areaOf, PAPERS } from './paper';
import { type Page, pdfFile } from './pdf';
import { sheetAsk } from './pdfdlg';
import { type Bit, type Line, Type } from './pdftext';
import { PLAIN, THIN } from './projectpdf';
import { emptySheet, numberSheet, type SetWords } from './setpaper';
import { type Shot, shoot } from './shot';
import { stepWords } from './stepsay';
import { ENGLISH } from './stepwords';
import { type Cell, writeXlsx } from './xlsx';

type Say = (ko: string) => string;
type File = Omit<FileNote, 'text'> & { text: string | Blob };
const screen: Say = (ko) => translate(ko, screenLanguage());

export async function millFile(what: 'csv' | 'xlsx' | 'pdf', d: StepDoc, t: MillTable, st: MillMore, f: Fmt, viewer?: Viewer3d | null, photo?: (v: Viewer3d) => Shot | null): Promise<File> {
  return what === 'csv' ? csvOf(d, t, st, f) : what === 'xlsx' ? xlsxOf(d, t, st, f) : pdfOf(d, t, st, f, viewer ?? null, photo);
}

// ───────────────────────── 표 ─────────────────────────

const noOf = (s: FitSide): string => (s.no === null ? '' : `${s.no}${s.body ? `-${s.body}` : ''}`);
const nameOf = (s: FitSide, tr: Say): string => flat(s.name) || tr('(이름 없음)');
const digits = (v: number, places: number): string => String(Number(v.toFixed(places)) + 0);
/** 줄의 지금 보는 자리의 그물 */
const meshOf = (d: StepDoc, x: MillRow, st: MillMore): NonNullable<ReturnType<typeof meshById>> => meshById(d.scene, x.ids[st.at.get(x) ?? 0]!)!;
/** 방향의 글(글자 폭이 고른 하이픈으로 — 표를 읽는 프로그램이 부호로 알게) */
const wayOf = (d: StepDoc, x: MillRow, st: MillMore, i: number, f: Fmt): string => (i < 0 ? '' : wayText(wayAt(meshOf(d, x, st), x.r.dirs[i]!.d), (n, p) => f.num(n, p)).replace('−', '-'));
/** 앞 판에서 달라진 것들의 글 */
const wasText = (l: readonly WasBit[], tr: Say, by = ' · '): string => l.map((bit) => bit.map((q) => (typeof q === 'string' ? q : tr(q.ko))).join('')).join(by);
/** 부품 한 줄의 앞 판: 달라진 것과, 앞 판에만 있는 치수(605차) */
function pastOf(d: StepDoc, x: MillRow, st: MillMore, f: Fmt, tr: Say): string[] {
  const was = rowWas(x, st, f, (v) => wayText(wayAt(meshOf(d, x, st), v), (n, p) => f.num(n, p)));
  const gone = goneBits(x, st, f);
  return [...(was ? [was.length ? `${tr('앞 판에서:')} ${wasText(was, tr)}` : tr('앞 판과 같습니다.')] : []), ...(gone.length ? [`${tr('앞 판에만 있는 치수:')} ${wasText(gone, tr, ' / ')}`] : [])];
}
/** 치수의 비고: 관통 · 평평한 바닥 · 기운 면 · 옆과 바닥의 살 · 벗어난 한계 · 앞 판에서 달라진 것. 크기와 깊이와 비는 칸에 따로 있다 */
function remark(d: StepDoc, x: MillRow, g: MillGroup, st: MillMore, f: Fmt, tr: Say): string {
  const bits = g.what === 'hole' || g.what === 'slot' ? groupBits(g, f).slice(3) : g.what === 'sharp' ? groupBits(g, f).slice(0, 1) : [];
  const was = groupWas(x, g, st, f, (v) => wayText(wayAt(meshOf(d, x, st), v), (n, p) => f.num(n, p)));
  return [...[...bits, ...faultsOf(g, st.limits).map((b) => FAULT[b])].map(tr), ...(was?.length ? [`${tr('앞 판에서:')} ${wasText(was, tr)}`] : [])].join('; ');
}

function csvOf(d: StepDoc, t: MillTable, st: MillMore, f: Fmt): File {
  const tr = screen;
  const u = f.unit ? ` (${f.unit})` : '';
  const n = (v: number, pow = 1): number => Number((v * f.factor ** pow).toPrecision(7));
  const rows: (string | number)[][] = [[tr('번호'), tr('이름'), tr('개수'), tr('종류'), tr('깎는 방향'), `${tr('크기')}${u}`, `${tr('깊이 · 높이')}${u}`, tr('깊이의 비'), `X${u}`, `Y${u}`, `Z${u}`, `${tr('넓이')}${f.unit ? ` (${f.unit}²)` : ''}`, tr('비고')]];
  for (const x of t.rows) {
    const m = meshOf(d, x, st);
    const head = [x.sides.map(noOf).join(', '), x.sides.map((s) => nameOf(s, tr)).join(', '), x.ids.length];
    /** 화면과 같이 「1 +Z」: +나 −로 시작하는 칸은 표 프로그램이 식으로 읽는다 */
    const way = (i: number): string => (i < 0 ? '' : `${i + 1} ${wayOf(d, x, st, i, f)}`);
    if (x.r.turn) rows.push([...head, tr('돌려 깎는 부품'), '', n(x.r.turn.d), n(x.r.turn.long), '', '', '', '', '', '']);
    x.r.dirs.forEach((q, i) => rows.push([...head, tr('깎는 방향'), way(i), '', n(q.deep), '', '', '', '', '', dirBits(q, f).slice(0, -1).map(tr).join('; ')]));
    if (x.r.hidden.length) rows.push([...head, tr('어느 방향에서도 닿지 않는 면'), '', '', '', '', '', '', '', n(x.r.hidden.reduce((s, q) => s + q.area, 0), 2), tr(`면 ${fmtCount(x.r.hidden.length)}개`)]);
    const past = pastOf(d, x, st, f, tr);
    if (past.length) rows.push([...head, tr('앞 판'), '', '', '', '', '', '', '', '', past.join('; ')]);
    for (const g of x.groups) {
      const ratio = ratioOf(g);
      for (const p of g.places) rows.push([...head, tr(WHAT[g.what]), way(g.dir), n(g.size), n(g.deep), ratio === null ? '' : Number(ratio.toFixed(3)), ...spotAt(m, p.at).map((v) => n(v)), '', remark(d, x, g, st, f, tr)]);
    }
  }
  return { text: `\ufeff${toCsv(rows)}`, type: 'text/csv', tail: '-milling.csv', notes: [`깎기 표를 CSV로 저장했습니다: 방향과 치수마다 한 줄, 모두 ${fmtCount(rows.length - 1)}줄.`] };
}

async function xlsxOf(d: StepDoc, t: MillTable, st: MillMore, f: Fmt): Promise<File> {
  const tr = screen;
  const u = f.unit ? ` (${f.unit})` : '';
  const head = (ko: string, tail = ''): Cell => ({ text: `${tr(ko)}${tail}`, bold: true });
  const len = (v: number | null): Cell => (v === null ? '' : { num: digits(v * f.factor, f.places + 1), places: f.places });
  const count = (v: number): Cell => ({ num: String(v) });
  const ratio = (v: number | null): Cell => (v === null ? '' : { num: digits(v, 3), places: 2 });
  const who = (x: MillRow): Cell[] => [x.sides.map(noOf).join(', '), x.sides.map((s) => nameOf(s, tr)).join(', '), count(x.ids.length)];
  const parts: Cell[][] = [
    [head('번호'), head('이름'), head('개수'), head('방향의 수'), head('깎는 방향'), head('돌려 깎는 지름', u), head('돌려 깎는 길이', u), head('닿지 않는 넓이', f.unit ? ` (${f.unit}²)` : ''), head('가장 작은 안쪽 반지름', u), head('가장 큰 깊이의 비'), head('가장 얇은 벽', u), head('가장 얇은 바닥', u), head('비고')],
    ...t.rows.map((x): Cell[] => {
      const s = sumUp(x);
      return [...who(x), count(x.r.dirs.length), x.r.dirs.map((_, i) => wayOf(d, x, st, i, f)).join(' '), len(x.r.turn?.d ?? null), len(x.r.turn?.long ?? null), s.hidden ? { num: digits(s.hidden * f.factor ** 2, 2) } : '', len(s.round), ratio(s.ratio), len(s.wall), len(s.base), [...rowNotes(x).map(tr), ...pastOf(d, x, st, f, tr)].join('; ')];
    }),
  ];
  const sizes: Cell[][] = [
    [head('번호'), head('이름'), head('개수'), head('종류'), head('방향 번호'), head('깎는 방향'), head('크기', u), head('깊이 · 높이', u), head('깊이의 비'), head('자리 수'), head('비고')],
    ...t.rows.flatMap((x) => x.groups.map((g): Cell[] => [...who(x), tr(WHAT[g.what]), g.dir < 0 ? '' : count(g.dir + 1), wayOf(d, x, st, g.dir, f), len(g.size), len(g.deep), ratio(ratioOf(g)), count(g.places.length), remark(d, x, g, st, f, tr)])),
  ];
  const text = await writeXlsx([
    { name: tr('깎기 표').slice(0, 31), rows: parts, wide: [8, 28, 8, 11, 22, 13, 13, 15, 14, 12, 12, 12, 40], head: 1 },
    { name: tr('깎는 치수').slice(0, 31), rows: sizes, wide: [8, 28, 8, 24, 9, 14, 11, 11, 11, 9, 40], head: 1 },
  ]);
  return { text, type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', tail: '-milling.xlsx', notes: [`깎기 표를 엑셀 파일로 저장했습니다: 부품 ${fmtCount(t.rows.length)}줄, 치수 ${fmtCount(sizes.length - 1)}줄은 둘째 장입니다.`] };
}

// ───────────────────────── 종이 ─────────────────────────

/** 종이 mm: 제목, 줄 높이, 작은 글, 줄의 위아래 여백, 그림의 가장 큰 높이, 번호 동그라미의 반지름 */
const [BIG, ROW, SMALL, AIR, TALL, BALL] = [4.5, 4.2, 2, 1.1, 105, 2.1];

function pdfOf(d: StepDoc, t: MillTable, st: MillMore, f: Fmt, viewer: Viewer3d | null, photo: (v: Viewer3d) => Shot | null = shoot): File {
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
  const head = { file, date: sheetAsk({ paper: '', scale: 0 }, d.name).date, unit: f.unit };
  const pages: Page[] = [];
  let page!: Page;
  let y = 0;
  const put = (text: string | readonly Bit[] | Line, at: P2, h: number, { most = Infinity, right = false, tint = 0 } = {}): void => {
    type.draw(page, typeof text === 'object' && 'units' in text ? text : type.fold(text, h)[0]!, at, h, { most, right, tint });
    page.pen(THIN);
  };
  const title = `${tr('깎기 표')} — ${file}`;
  const turn = (): void => {
    page = emptySheet(paper, head, type, say);
    pages.push(page);
    y = a.y + a.h - BIG;
    put(title, [a.x, y], BIG, { most: a.w });
    y -= 3;
  };
  turn();
  const { limits } = st;
  const asked = [
    ...(limits.ratio === null ? [] : [`${tr('깊이의 비')} ${f.num(limits.ratio, 3)}`]), ...(limits.tool === null ? [] : [`${tr('가장 가는 날의 지름')} ${f.len(limits.tool)}`]),
    ...(limits.wall === null ? [] : [`${tr('가장 얇은 벽')} ${f.len(limits.wall)}`]), ...(t.reach === null ? [] : [`${tr('날이 들어가는 깊이')} ${f.len(t.reach)}`]),
  ];
  // 그림에 칠한 부품: 편 줄, 하나뿐이면 그것
  const open = st.open ?? (t.rows.length === 1 ? t.rows[0]! : null);
  const tinted = st.tint && st.open ? st.open : null;
  const said: (string | Bit[])[] = [
    tr(`깎는 방향을 잰 부품 ${fmtCount(t.rows.length)}종`),
    asked.length ? `${tr('한계')}: ${asked.join(' · ')}` : tr('넣은 한계가 없어 벗어난 데를 가리지 않았습니다.'),
    ...(st.was
      ? [
          `${tr('앞 판:')} ${flat(st.was.name)} · ${tr(wasTally(t.rows, st, st.was, f))}`,
          ...(st.was.gone.length ? [`${tr('앞 판에만 있는 부품:')} ${st.was.gone.map((x) => [noOf(x.sides[0]!), nameOf(x.sides[0]!, tr)].filter(Boolean).join(' ')).join(' · ')}`] : []),
        ]
      : []),
    ...(tinted ? [[...tinted.r.dirs.flatMap((_, i): Bit[] => [...(i ? ['   '] : []), { rgb: [...WAYS[i % WAYS.length]!] as [number, number, number] }, ` ${i + 1} ${wayOf(d, tinted, st, i, f)}`]), ...(tinted.r.hidden.length ? ['   ', { rgb: [...LOST] as [number, number, number] }, ` ${tr('어느 방향에서도 닿지 않는 면')}`] : [])] as Bit[]] : []),
    tr('곧은 날이 그 방향에서 곧장 들어가 닿는지만 봅니다. 날의 굵기 · 물리는 법 · 차례를 바꿔 덜 들일 수 있는지는 말하지 않습니다. 바닥에 남은 살은 바닥에서 깎는 방향으로 곧장 더 들어가 처음 나오는 데까지의 가장 얇은 데이고, 바닥의 귀에서 비스듬히 잰 것이 더 얇으면 그것을 적습니다. 깊이의 비는 깊이를 들어갈 날의 지름으로 나눈 것입니다.'),
  ];
  for (const s of said)
    for (const line of s.length ? type.fold(s, PLAIN, a.w) : []) {
      y -= 4.6;
      put(line, [a.x, y], PLAIN);
    }
  y -= 3;

  // ── 표의 칸 ──
  const u = f.unit ? ` (${f.unit})` : '';
  /** 머리, 폭(0이면 남는 만큼), 오른쪽에 맞춤 */
  const cols: readonly (readonly [head: string, wide: number, right?: true])[] = [['No.', 9], [tr('종류'), 0], [`${tr('크기')}${u}`, 20, true], [`${tr('깊이 · 높이')}${u}`, 18, true], [tr('깊이의 비'), 14, true], [tr('깎는 방향'), 26], [tr('자리 수'), 12, true], [tr('비고'), 46]];
  // 머리의 낱말이 가운데서 끊기지 않게(독일어의 긴 낱말). 남는 폭은 종류에
  const need = cols.map(([text, most]) => most && Math.max(most, ...text.split(' ').map((q) => type.wide(q, SMALL) + 1.8)));
  const spare = a.w - need.reduce((n, v) => n + v, 0);
  const wide = need.map((v) => v || spare);
  const edges = wide.reduce<number[]>((e, v) => [...e, e[e.length - 1]! + v], [a.x]);
  const heads = cols.map(([text], i) => type.fold(text, SMALL, wide[i]! - 1.6));
  const deep = Math.max(...heads.map((l) => l.length)) * 3.2 + 2 * AIR;
  let no = 0;
  const blocks = t.rows.map((x) => {
    const says = type.fold([wayCount(x), ...x.r.dirs.map((_, i) => `${i + 1} ${wayOf(d, x, st, i, f)}`), ...(x.r.turn ? [`돌려 깎는 부품 Ø${f.lenNum(x.r.turn.d)} × ${f.len(x.r.turn.long)}`] : []), ...(x.r.hidden.length ? [`닿지 않는 면 ${fmtCount(x.r.hidden.length)}개`, `넓이 ${f.area(sumUp(x).hidden)}`] : [])].map(tr).join(' · '), PLAIN, a.w);
    const notes = [...rowNotes(x).map(tr), ...pastOf(d, x, st, f, tr)].flatMap((s) => type.fold(s, SMALL, a.w));
    const name = type.fold(`${x.sides.map((s) => [noOf(s), nameOf(s, tr)].filter(Boolean).join(' ')).join(', ')} ×${fmtCount(x.ids.length)}`, 3, a.w);
    const rows = x.groups.map((g) => {
      const ratio = ratioOf(g);
      const mark = { corner: 'R', floor: 'R', hole: 'Ø', slot: '', wall: '', sharp: '', base: '' }[g.what];
      const cells = [String(++no), tr(WHAT[g.what]), g.what === 'sharp' ? '' : `${mark}${f.lenNum(g.size)}`, f.lenNum(g.deep), ratio === null ? '' : f.num(ratio, 2), g.dir < 0 ? '' : `${g.dir + 1} ${wayOf(d, x, st, g.dir, f)}`, fmtCount(g.places.length), remark(d, x, g, st, f, tr)].map((s, i) => type.fold(s, PLAIN, wide[i]! - 1.6));
      return { g, no, cells, high: Math.max(...cells.map((l) => l.length)) * ROW + 2 * AIR };
    });
    return { x, name, says, notes, rows, high: name.length * 4.8 + says.length * ROW + notes.length * 3.2 + 4 };
  });

  // ── 그림: 편 부품의 번호를 놓는다(보이는 데가 있는 것만) ──
  const shot = viewer && photo(viewer);
  if (shot) {
    const k = Math.min(a.w / shot.w, TALL / shot.h);
    const [pw, ph] = [shot.w * k, shot.h * k];
    const from: P2 = [a.x + (a.w - pw) / 2, y - ph];
    page.picture(0, from, pw, ph);
    y -= ph + 1.5;
    const mine = blocks.find((q) => q.x === open);
    const id = open?.ids[st.at.get(open) ?? 0];
    const m = open && meshOf(d, open, st);
    const pins = (mine?.rows ?? []).flatMap(({ g, no: label }) => {
      const spots = g.places.flatMap((p) => [spotAt(m!, p.at), ...p.faces.flatMap((q) => peeks(d, id!, q))]);
      const at = spots.reduce<P2 | null>((s, p) => s ?? shot.at(p), null);
      return at ? [{ at: [from[0] + at[0] * pw, from[1] + at[1] * ph] as P2, texts: [String(label)] }] : [];
    });
    const room = [a.x, from[1], a.x + a.w, from[1] + ph] as const;
    const balls = seatBalls(pins, { room, drawn: () => false, written: (b) => pins.some(({ at }) => at[0] > b[0]! && at[0] < b[2]! && at[1] > b[1]! && at[1] < b[3]!), through: (p, q) => pins.some(({ at }) => crossesBox(p, q, [at[0] - 0.4, at[1] - 0.4, at[0] + 0.4, at[1] + 0.4]) && Math.hypot(at[0] - p[0], at[1] - p[1]) > 0.5) }, BALL);
    for (const b of balls) drawBalls(page, b, BALL);
    if (pins.length)
      for (const l of type.fold(tr('그림의 번호는 표의 번호입니다. 번호가 없는 것은 이 방향에서 보이지 않습니다.'), SMALL, a.w)) {
        put(l, [a.x, y - SMALL], SMALL, { tint: 0.35 });
        y -= 3.2;
      }
    y -= 3;
  }

  // ── 부품마다 ──
  const cell = (text: Line, i: number, base: number, h: number): void => put(text, [cols[i]![2] ? edges[i + 1]! - 0.8 : edges[i]! + 0.8, base], h, { right: !!cols[i]![2], most: wide[i]! - 1.6 });
  const top = (): void => {
    page.line([a.x, y], [a.x + a.w, y]);
    heads.forEach((l, i) => l.forEach((q, n) => cell(q, i, y - AIR - SMALL - 0.3 - n * 3.2, SMALL)));
    y -= deep;
    page.pen(0.5);
    page.line([a.x, y], [a.x + a.w, y]);
    page.pen(THIN);
  };
  for (const { name, says, notes, rows, high } of blocks) {
    if (y - high - (rows.length ? deep + rows[0]!.high : 0) < a.y) turn();
    y -= 1.5;
    for (const l of name) put(l, [a.x, (y -= 4.8) + 1], 3);
    for (const l of says) put(l, [a.x, (y -= ROW) + 1], PLAIN);
    for (const l of notes) put(l, [a.x, (y -= 3.2) + 0.8], SMALL);
    y -= 1.5;
    if (!rows.length) continue;
    top();
    for (const { cells, high: tall } of rows) {
      if (y - tall < a.y) {
        turn();
        y -= 2;
        top();
      }
      cells.forEach((l, i) => l.forEach((q, n) => cell(q, i, y - AIR - PLAIN - 0.5 - n * ROW, PLAIN)));
      y -= tall;
      page.line([a.x, y], [a.x + a.w, y]);
    }
    y -= 2;
  }
  pages.forEach((p, i) => numberSheet(p, paper, i + 1, pages.length));
  return { text: pdfFile(pages, title, type.fonts, undefined, shot ? [shot] : []), type: 'application/pdf', tail: '-milling.pdf', notes: [`깎기 표를 PDF로 저장했습니다: 부품 ${fmtCount(t.rows.length)}종, 치수 ${fmtCount(no)}줄, 모두 ${fmtCount(pages.length)}쪽.`, ...(shot ? [] : ['3D 그림을 그리지 못해 표만 적었습니다.'])] };
}
