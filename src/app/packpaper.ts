/**
 * 상자에 담기의 파일(614차 — 저장할 때 받는 조각): A4 세로의 PDF(상자의 표 · 판의 자르는 치수 · 팔레트 · 상자마다 넣는 차례의 그림과 표 · 상자에 붙일 쪽지), 놓인 것마다 한 줄인 CSV, 네 장짜리 엑셀.
 * 값과 글은 화면(packview.ts)과 같고 화면 언어로 적는다. 담긴 것이 똑같은 상자는 그림을 한 번만 그리고 번호를 함께 적는다. 쪽지는 상자마다 한 장이다
 */
import { translate } from '../../site/i18n-core.mjs';
import { flat } from './bom';
import { type Fmt, screenLanguage } from './display';
import type { StepDoc } from './doc';
import { toCsv } from './export';
import type { FileNote } from './facedxf';
import { fmtCount } from './format';
import { mmOf, talkOf as liftTalk, upText } from './liftask';
import { inker } from './nameink';
import type { P2 } from './outline';
import type { Spot, V3 } from './pack';
import { type BoxSum, CORNER, ENDS, kgText, layersOf, leastText, misfitText, PACK_LIMITS, type Packing, palletsOf, panelRows, pieceName, talkOf } from './packask';
import { packPic } from './packpic';
import { areaOf, PAPERS } from './paper';
import { type Page, pdfFile } from './pdf';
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
export interface PackSource {
  d: StepDoc;
  got: Packing;
  sums: readonly BoxSum[];
}
const nameOf = (s: PackSource, i: number, tr: Say): string => {
  const p = s.got.pieces[i]!;
  const name = pieceName(p, s.got.use.what);
  return p.no === null ? tr(name) : flat(name) || '—';
};
/** 상자마다의 팔레트 번호(없으면 0) */
const deckNo = (s: PackSource): number[] => {
  const out = s.sums.map(() => 0);
  (s.got.answer.pallets?.bins ?? []).forEach((b, i) => b.spots.forEach((q) => (out[q.goods] = i + 1)));
  return out;
};
const notesOf = (s: PackSource, saved: string): string[] => [saved, ...(partial(s.d) ? [PARTIAL] : [])];

export function packCsv(s: PackSource, f: Fmt): File {
  const tr: Say = (ko) => translate(ko, screenLanguage());
  const { got } = s;
  const mm = mmOf(s.d);
  const u = f.unit ? ` (${f.unit})` : '';
  const n = (v: number): number => Number(((v / mm) * f.factor).toPrecision(8)) + 0;
  const k = (v: number | null): number | string => (v === null ? '' : Number(v.toPrecision(6)));
  const t = talkOf(s.d, f);
  const { kg } = liftTalk(s.d, f);
  const decks = deckNo(s);
  const rows: (string | number)[][] = [
    [tr('상자 번호'), tr('넣는 차례'), tr('번호'), tr('이름'), `${tr('가로 자리')}${u}`, `${tr('세로 자리')}${u}`, `${tr('높이 자리')}${u}`, `${tr('놓인 가로')}${u}`, `${tr('놓인 세로')}${u}`, `${tr('놓인 높이')}${u}`, `${tr('하나의 무게')} (kg)`, `${tr('안 가로')}${u}`, `${tr('안 세로')}${u}`, `${tr('안 높이')}${u}`, `${tr('바깥 가로')}${u}`, `${tr('바깥 세로')}${u}`, `${tr('바깥 높이')}${u}`, `${tr('상자까지의 무게')} (kg)`, tr('무게를 다 아는지'), tr('팔레트'), tr('비고')],
    ...s.sums.flatMap((x, i) => x.bin.spots.map((q, j): (string | number)[] => [i + 1, j + 1, got.pieces[q.goods]!.tag, nameOf(s, q.goods, tr), ...q.at.map(n), ...q.size.map(n), k(got.pieces[q.goods]!.kg), ...x.box.size.map(n), ...x.box.outer.map(n), k(x.gross), tr(x.sure ? '예' : '아니요'), decks[i] || '', ''])),
    ...got.answer.misfits.map((m): (string | number)[] => ['', '', got.pieces[m.goods]!.tag, nameOf(s, m.goods, tr), '', '', '', '', '', '', k(got.pieces[m.goods]!.kg), '', '', '', '', '', '', '', '', '', `${tr('넣지 못함')} ×${fmtCount(got.job.goods[m.goods]!.count)}: ${misfitText(m, got, t, kg).map(tr).join(' · ')}`]),
  ];
  return { text: `\ufeff${toCsv(rows)}`, type: 'text/csv', tail: '-packing.csv', notes: notesOf(s, `담는 표를 CSV로 저장했습니다: 넣은 것마다 한 줄, 모두 ${fmtCount(rows.length - 1)}줄.`) };
}

export async function packXlsx(s: PackSource, f: Fmt): Promise<File> {
  const tr: Say = (ko) => translate(ko, screenLanguage());
  const { got } = s;
  const mm = mmOf(s.d);
  const u = f.unit ? ` (${f.unit})` : '';
  const n = (v: number): Cell => ({ num: String(Number(((v / mm) * f.factor).toFixed(f.places)) + 0), places: f.places });
  const count = (v: number): Cell => ({ num: String(v) });
  const k = (v: number | null): Cell => (v === null ? '' : { num: String(Number(v.toFixed(3)) + 0), places: 3 });
  const head = (l: string[]): Cell[] => l.map((text) => ({ text, bold: true }));
  const t = talkOf(s.d, f);
  const { kg } = liftTalk(s.d, f);
  const decks = deckNo(s);
  const pallets = palletsOf(got, s.sums);
  const three = (name: string): string[] => ['가로', '세로', '높이'].map((q) => `${tr(`${name} ${q}`)}${u}`);
  const holds = (x: BoxSum): string => x.holds.map((h) => `${got.pieces[h.piece]!.tag} ×${fmtCount(h.count)}`).join(', ');
  const text = await writeXlsx([
    { name: tr('상자마다'), head: 1, wide: [8, 40, 11, 11, 11, 11, 11, 11, 12, 12, 12, 10, 14, 10], rows: [
      head([tr('상자 번호'), tr('담긴 것'), ...three('안'), ...three('바깥'), `${tr('담긴 것의 무게')} (kg)`, `${tr('빈 상자의 무게')} (kg)`, `${tr('상자까지의 무게')} (kg)`, `${tr('채운 몫')} (%)`, tr('무게를 다 아는지'), tr('팔레트')]),
      ...s.sums.map((x, i): Cell[] => [count(i + 1), holds(x), ...x.box.size.map(n), ...x.box.outer.map(n), k(x.net), k(x.box.tare), k(x.gross), { num: (100 * x.full).toFixed(1), places: 1 }, tr(x.sure ? '예' : '아니요'), decks[i] ? count(decks[i]!) : '']),
      ...got.answer.misfits.map((m): Cell[] => [{ text: tr('넣지 못함'), out: true }, { text: `${got.pieces[m.goods]!.tag} ×${fmtCount(got.job.goods[m.goods]!.count)}: ${misfitText(m, got, t, kg).map(tr).join(' · ')}`, out: true }]),
    ] },
    { name: tr('담는 표'), head: 1, wide: [8, 10, 8, 36, 11, 11, 11, 11, 11, 11, 12], rows: [
      head([tr('상자 번호'), tr('넣는 차례'), tr('번호'), tr('이름'), `${tr('가로 자리')}${u}`, `${tr('세로 자리')}${u}`, `${tr('높이 자리')}${u}`, ...three('놓인'), `${tr('하나의 무게')} (kg)`]),
      ...s.sums.flatMap((x, i) => x.bin.spots.map((q, j): Cell[] => [count(i + 1), count(j + 1), got.pieces[q.goods]!.tag, nameOf(s, q.goods, tr), ...q.at.map(n), ...q.size.map(n), k(got.pieces[q.goods]!.kg)])),
    ] },
    ...(got.job.own ? [] : [{ name: tr('판의 자르는 치수'), head: 1, wide: [8, 24, 12, 12, 12, 8], rows: [head([tr('상자 번호'), tr('판'), `${tr('자르는 가로')}${u}`, `${tr('자르는 세로')}${u}`, `${tr('판의 두께')}${u}`, tr('개수')]), ...s.sums.flatMap((_, i) => panelRows(got, i).map((p): Cell[] => [count(i + 1), tr(p.name), n(p.size[0]), n(p.size[1]), n(got.use.thick), count(p.count)]))] }]),
    ...(pallets.length ? [{ name: tr('팔레트'), head: 1, wide: [10, 8, 11, 11, 11, 11, 11, 11, 12], rows: [head([tr('팔레트'), tr('상자 번호'), `${tr('가로 자리')}${u}`, `${tr('세로 자리')}${u}`, `${tr('높이 자리')}${u}`, ...three('놓인'), `${tr('상자까지의 무게')} (kg)`]), ...pallets.flatMap((p, i) => p.spots.map((q): Cell[] => [count(i + 1), count(q.goods + 1), ...q.at.map(n), ...q.size.map(n), k(s.sums[q.goods]!.gross)]))] }] : []),
  ]);
  return { text, type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', tail: '-packing.xlsx', notes: notesOf(s, `담는 표를 엑셀로 저장했습니다: 상자 ${fmtCount(s.sums.length)}개.`) };
}

/** 종이 mm: 제목, 줄 높이, 작은 글, 줄의 위아래 여백, 그림 하나의 높이 */
const [BIG, ROW, SMALL, AIR, TALL] = [4.5, 4.2, 2, 1.1, 62];
type Col = readonly [head: string, wide: number, right?: true];

export function packPdf(s: PackSource, f: Fmt): File {
  const { d, got, sums } = s;
  const { use: use1, answer: a, pieces } = got;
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
  const title = `${tr('상자에 담기')} — ${file}`;
  const pages: Page[] = [];
  let page!: Page;
  let y = 0;
  const put = (text: string | Line, at: P2, h: number, { most = Infinity, right = false, mid = false } = {}): void => {
    const line = typeof text === 'object' ? text : type.fold(text, h)[0]!;
    type.draw(page, line, mid && typeof text === 'string' ? [at[0] - Math.min(most, type.wide(text, h)) / 2, at[1]] : at, h, { most, right });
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
  /** 작은 제목. room만큼은 이 쪽에 함께 있어야 한다 */
  const section = (text: string, room = 20): void => {
    if (y - 9 - room < area.y) turn();
    y -= 3;
    para(text, 3.3, 5.6);
  };
  const table = (cols: readonly Col[], rows: readonly string[][]): void => {
    const need = cols.map(([text, most]) => most && Math.max(most, ...text.split(' ').map((q) => type.wide(q, SMALL) + 1.8)));
    const spare = Math.max(12, area.w - need.reduce((n, v) => n + v, 0));
    const whole = need.reduce((n, v) => n + (v || spare), 0);
    const wide = need.map((v) => ((v || spare) * area.w) / whole);
    const edges = wide.reduce<number[]>((e, v) => [...e, e[e.length - 1]! + v], [area.x]);
    const heads = cols.map(([text], i) => type.fold(text, SMALL, wide[i]! - 1.6));
    const deep = heads.reduce((m, l) => Math.max(m, l.length), 1) * 3.2 + 2 * AIR;
    const cell = (text: Line, i: number, base: number, h: number): void => put(text, [cols[i]![2] ? edges[i + 1]! - 0.8 : edges[i]! + (cols[i - 1]?.[2] ? 3 : 0.8), base], h, { right: !!cols[i]![2], most: wide[i]! - (cols[i - 1]?.[2] && !cols[i]![2] ? 3.8 : 1.6) });
    const top = (): void => {
      page.line([area.x, y], [area.x + area.w, y]);
      heads.forEach((l, i) => l.forEach((q, n) => cell(q, i, y - AIR - SMALL - 0.3 - n * 3.2, SMALL)));
      y -= deep;
      page.pen(0.5);
      page.line([area.x, y], [area.x + area.w, y]);
      page.pen(THIN);
    };
    const lines = rows.map((r) => r.map((q, i) => type.fold(q, PLAIN, wide[i]! - (cols[i - 1]?.[2] && !cols[i]![2] ? 3.8 : 1.6))));
    const tall = lines.map((r) => r.reduce((m, l) => Math.max(m, l.length), 1) * ROW + 2 * AIR);
    y -= 1.5;
    // 머리와 한두 줄만 남기고 넘어가지 않게
    if (y - deep - tall.slice(0, 3).reduce((n, v) => n + v, 0) < area.y) turn();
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
  /** 상자의 그림을 왼쪽 아래가 at, 크기가 w × h인 네모의 가운데에. fresh부터가 새로 넣는 것이다 */
  const picture = (size: V3, spots: readonly Spot[], fresh: number, tag: (goods: number) => string, [x0, y0]: P2, w: number, h: number): void => {
    const p = packPic(size, spots);
    const [l, b, r, t] = p.box;
    const by = Math.min(w / (r - l), h / (t - b));
    const [ox, oy] = [x0 + (w - (r - l) * by) / 2 - l * by, y0 + (h - (t - b) * by) / 2 - b * by];
    const at = ([x, z]: P2): P2 => [ox + x * by, oy + z * by];
    const line = (list: readonly [P2, P2][], dash: readonly number[]): void => {
      page.pen(THIN, dash, 0, 0.45);
      for (const [q, k] of list) page.line(at(q), at(k));
    };
    line(p.back, []);
    for (const q of p.faces) {
      const pts = q.pts.map(at);
      const now = q.spot >= fresh;
      page.pen(THIN, [], 0, (now ? [1, 0.86, 0.72] : [1, 0.95, 0.89])[q.tone]!);
      page.fill([pts]);
      page.pen(now ? 0.35 : 0.18, [], 0, now ? 0 : 0.5);
      page.stroke(pts.map((c, i) => ({ kind: 'line', a: c, b: pts[(i + 1) % 4]! })), true);
    }
    line(p.front, [1.2, 0.9]);
    page.pen(THIN);
    for (const q of p.tags) {
      const text = tag(spots[q.spot]!.goods);
      const big = Math.min(2.8, (0.9 * q.wide * by) / Math.max(1, type.wide(text, 1)));
      if (big > 0.9) put(text, [at(q.at)[0], at(q.at)[1] - big / 2], big, { mid: true });
    }
  };
  const t = talkOf(d, f);
  const { kg } = liftTalk(d, f);
  const u = f.unit ? ` (${f.unit})` : '';
  const holds = (x: BoxSum): string => x.holds.map((h) => `${pieces[h.piece]!.tag} ×${fmtCount(h.count)}`).join(', ');
  const many = a.bins.reduce((n, b) => n + b.spots.length, 0);

  // ── 첫 쪽: 모두 ──
  turn();
  y -= 1;
  para(`${tr(a.bins.length ? `상자 ${fmtCount(a.bins.length)}개에 들어감` : '들어가는 것이 없음')} · ${tr(`넣은 것 ${fmtCount(many)}개`)}`, 3.5, 5.6);
  for (const m of a.misfits) para(`! ${tr('넣지 못함')}: ${pieces[m.goods]!.tag}. ${nameOf(s, m.goods, tr)} ×${fmtCount(got.job.goods[m.goods]!.count)} — ${misfitText(m, got, t, kg).map(tr).join(' · ')}`, 3, 5);
  if (partial(d)) para(`! ${tr(PARTIAL)}`, 3, 5);
  if (a.bins.length) para(leastText(a).map(tr).join(' · '));
  para([
    tr(use1.what === 'whole' ? '조립을 통째로 하나' : '부품을 하나씩'), `${tr('몇 벌')} ${fmtCount(use1.sets)}`, `${tr('부품 사이의 완충')} ${t.len(use1.between)}`, `${tr('벽 쪽의 완충')} ${t.len(use1.wall)}`, `${tr('밑면이 받쳐지는 몫')} ${f.num(use1.hold, 0)}%`,
    ...(got.job.goods.some((g) => !g.lie) ? [`${tr('세워 둘 때 위로 오는 쪽')} ${upText(use1.up, f)}: ${pieces.filter((_, i) => !got.job.goods[i]!.lie).map((p) => p.tag).join(', ')}`] : []),
    ...(got.job.goods.some((g) => !g.bear) ? [`${tr('위에 얹지 않음')}: ${pieces.filter((_, i) => !got.job.goods[i]!.bear).map((p) => p.tag).join(', ')}`] : []),
  ].join(' · '));
  for (const q of PACK_LIMITS) para(tr(q));
  section(tr('담을 것'));
  table([[tr('번호'), 12], [tr('이름'), 0], [tr('개수'), 14, true], [`${tr('두른 네모')}${u}`, 46], [tr('하나의 무게'), 26, true]], pieces.map((p, i) => [p.tag, nameOf(s, i, tr), fmtCount(got.job.goods[i]!.count), got.job.goods[i]!.size.map(t.num).join(' × '), p.kg === null ? (p.known > 0 ? `≥ ${kg(p.known)}` : tr('모름')) : `${p.rough ? '≈ ' : ''}${kg(p.kg)}`]));
  if (sums.length) {
    section(tr('상자마다'));
    table([[tr('상자 번호'), 11, true], [tr('담긴 것'), 0], [`${tr('안 치수')}${u}`, 38], [`${tr('바깥 치수')}${u}`, 38], [tr('상자까지의 무게'), 24, true], [tr('채운 몫'), 13, true]], sums.map((x, i) => [String(i + 1), holds(x), x.box.size.map(t.num).join(' × '), x.box.outer.map(t.num).join(' × '), kgText(x.gross, x, kg), `${f.num(100 * x.full, 0)}%`]));
    if (sums.some((x) => !x.sure)) para(tr('무게 앞의 ≥는 무게를 모르는 부품이나 상자가 있어, 아는 만큼만 더한 것입니다.'));
  }
  if (!got.job.own && sums.length) {
    section(tr('판의 자르는 치수'));
    para(`${tr('판의 두께')} ${t.len(use1.thick)} · ${tr('옆판끼리')} ${tr(CORNER[use1.corner])} · ${tr('바닥과 뚜껑')} ${tr(ENDS[use1.ends])}`);
    table([[tr('상자 번호'), 14, true], [tr('판'), 0], [`${tr('자르는 가로')}${u}`, 28, true], [`${tr('자르는 세로')}${u}`, 28, true], [tr('개수'), 16, true]], sums.flatMap((_, i) => panelRows(got, i).map((p) => [String(i + 1), tr(p.name), t.num(p.size[0]), t.num(p.size[1]), fmtCount(p.count)])));
  }
  const pallets = palletsOf(got, sums);
  if (a.pallets) {
    section(tr('팔레트에 놓기'), 30);
    para(`${tr('팔레트의 크기')} ${t.dims([use1.deckL!, use1.deckW!])} · ${tr('위로 쌓는 높이')} ${t.len(use1.deckH!)}${use1.deckKg === null ? '' : ` · ${tr('실을 수 있는 무게')} ${kg(use1.deckKg)}`}`);
    for (const m of a.pallets.misfits) para(`! ${tr(`상자 ${fmtCount(m.goods + 1)}: 팔레트의 한도를 넘음`)}`, 3, 5);
    pallets.forEach((p, i) => {
      if (y - TALL - 14 < area.y) turn();
      para(`${tr(`팔레트 ${fmtCount(i + 1)}: 상자 ${fmtCount(p.spots.length)}개, ${fmtCount(p.tiers)}단`)} · ${tr(`쌓은 높이 ${t.len(p.high)}`)} · ${kgText(p.kg, { sure: p.sure, rough: false }, kg)}`, 3, 5);
      picture([use1.deckL!, use1.deckW!, p.high], p.spots, 0, (g) => String(g + 1), [area.x, y - TALL - 1], area.w, TALL);
      y -= TALL + 4;
    });
  }
  // ── 상자마다: 넣는 차례 ──
  const same = new Map<string, number[]>();
  sums.forEach((x, i) => {
    // 똑같이 담은 상자. 치수와 자리가 모두 같을 때만
    const key = JSON.stringify([x.box, x.bin.spots]);
    same.set(key, [...(same.get(key) ?? []), i]);
  });
  for (const list of same.values()) {
    const x = sums[list[0]!]!;
    const { spots } = x.bin;
    const names = list.map((i) => i + 1).join(', ');
    turn();
    para(tr(`상자 ${names}`), 3.8, 6.5);
    para([`${tr('안 치수')} ${t.dims(x.box.size)}`, `${tr('바깥 치수')} ${t.dims(x.box.outer)}`, `${tr('상자까지의 무게')} ${kgText(x.gross, x, kg)}`, ...(x.g ? [`${tr('안쪽 귀에서 잰 무게중심')} ${x.g.map(t.num).join(', ')}${f.unit ? ` ${f.unit}` : ''}`] : [])].join(' · '));
    para(tr('자리는 앞 왼쪽 아래의 안쪽 귀에서 잰 것입니다. 그림의 왼쪽 귀가 그 자리이고, 오른쪽 아래로 가로, 오른쪽 위로 세로입니다. 아래 것부터 위에서 내려 넣습니다.'));
    const layers = layersOf(x.bin, use1.between / 2);
    const cols = layers.length > 1 ? 2 : 1;
    const [w, h] = [area.w / cols, TALL];
    layers.forEach((to, k) => {
      const from = k ? layers[k - 1]! : 0;
      if (!(k % cols)) {
        if (y - h - 6 < area.y) turn();
        y -= h + 6;
      }
      const at: P2 = [area.x + (k % cols) * w, y];
      picture(x.box.size, spots.slice(0, to), from, (g) => pieces[g]!.tag, [at[0] + 2, at[1] + 4], w - 4, h - 2);
      put(from + 1 === to ? String(to) : `${from + 1} – ${to}`, [at[0] + w / 2, at[1]], PLAIN, { mid: true });
    });
    y -= 2;
    table([[tr('넣는 차례'), 13, true], [tr('번호'), 12], [tr('이름'), 0], [`${tr('가로 자리')}${u}`, 17, true], [`${tr('세로 자리')}${u}`, 17, true], [`${tr('높이 자리')}${u}`, 17, true], [`${tr('놓인 크기')}${u}`, 40], [tr('하나의 무게'), 20, true]], spots.map((q, i) => [String(i + 1), pieces[q.goods]!.tag, nameOf(s, q.goods, tr), ...q.at.map(t.num), q.size.map(t.num).join(' × '), pieces[q.goods]!.kg === null ? tr('모름') : kg(pieces[q.goods]!.kg!)]));
  }
  // ── 쪽지: 상자마다 하나, 한 쪽에 둘 ──
  const [gap, high] = [6, (area.h - 6) / 2];
  let slot = 0;
  sums.forEach((x, i) => {
    let rest = x.holds.map((q) => [pieces[q.piece]!.tag, nameOf(s, q.piece, tr), `×${fmtCount(q.count)}`] as const);
    const total = rest.length;
    for (let part = 0; rest.length || !part; part++) {
      if (!(slot % 2)) page = pages[pages.push(emptySheet(paper, head, type, say)) - 1]!;
      const top = area.y + area.h - (slot++ % 2) * (high + gap);
      const [x0, w0] = [area.x, area.w];
      page.pen(0.6);
      page.stroke(([[x0, top], [x0 + w0, top], [x0 + w0, top - high], [x0, top - high]] as P2[]).map((c, n, l) => ({ kind: 'line', a: c, b: l[(n + 1) % 4]! })), true);
      page.pen(THIN);
      let line = top - 14;
      put(tr(`상자 ${fmtCount(i + 1)} / ${fmtCount(sums.length)}`), [x0 + 5, line], 8, { most: w0 * 0.55 });
      put(kgText(x.gross, x, kg), [x0 + w0 - 5, line], 7, { right: true, most: w0 * 0.38 });
      put(file, [x0 + 5, (line -= 9)], 3.4, { most: w0 - 10 });
      put(`${tr('바깥 치수')} ${t.dims(x.box.outer)}`, [x0 + 5, (line -= 7)], 3.4, { most: w0 - 10 });
      if (x.sure === false) put(tr(x.unknown ? '무게를 모르는 부품이 있음' : '빈 상자의 무게를 뺀 것'), [x0 + 5, (line -= 5)], PLAIN, { most: w0 - 10 });
      line -= 4;
      page.line([x0, line], [x0 + w0, line]);
      const fit = Math.max(1, Math.floor((line - (top - high) - 6) / 5.4));
      for (const [tag, name, n] of rest.slice(0, fit)) {
        line -= 5.4;
        put(tag, [x0 + 5, line], 3, { most: 14 });
        put(name, [x0 + 22, line], 3, { most: w0 - 50 });
        put(n, [x0 + w0 - 5, line], 3, { right: true });
      }
      rest = rest.slice(fit);
      // 다 적지 못하면 다음 쪽지에 이어 적는다
      if (rest.length || part) put(`${fmtCount(total - rest.length)} / ${fmtCount(total)}${rest.length ? ' →' : ''}`, [x0 + w0 - 5, top - high + 2.5], PLAIN, { right: true });
    }
  });
  pages.forEach((p, i) => numberSheet(p, paper, i + 1, pages.length));
  return { text: pdfFile(pages, title, type.fonts), type: 'application/pdf', tail: '-packing.pdf', notes: notesOf(s, `담는 법과 쪽지를 PDF로 저장했습니다: 상자 ${fmtCount(sums.length)}개, 모두 ${fmtCount(pages.length)}쪽.`) };
}
