/**
 * 용접 표의 파일(603차 — 저장할 때 받는 조각): A4 세로의 PDF(지금 보는 방향의 그림에 이음 번호, 합, 표), 엑셀(용접 표와 부품마다의 합), CSV(자리마다 한 줄). 줄과 값은 화면의 표(weldview.ts)와 같고 글은 화면 언어로 적는다.
 *
 * - PDF와 엑셀의 표는 이음 번호마다 한 줄이고 개수를 적는다. 끈 이음은 PDF에서 빼고 그 수를 적으며, 엑셀과 CSV에는 「안 함」으로 남긴다
 * - 엑셀의 둘째 장은 부품마다 그 부품에 드는 용접 길이다: 절단 목록의 번호와 같은 번호라 옆에 붙여 쓸 수 있다. 이음 하나는 두 부품에 함께 적히므로 그 장의 합은 용접 길이의 두 배다
 */
import type { Viewer3d } from 'opencad-viewer3d';
import { translate } from '../../site/i18n-core.mjs';
import { crossesBox, drawBalls, seatBalls } from './balloon';
import { flat } from './bom';
import { type Fmt, screenLanguage } from './display';
import type { StepDoc } from './doc';
import { toCsv } from './export';
import type { FileNote } from './facedxf';
import type { FitSide } from './fittable';
import { fmtCount } from './format';
import { inker } from './nameink';
import type { P2 } from './outline';
import { areaOf, PAPERS } from './paper';
import { type Page, pdfFile } from './pdf';
import { sheetAsk } from './pdfdlg';
import { type Line, Type } from './pdftext';
import { paperName } from './placed';
import { PLAIN, THIN } from './projectpdf';
import { emptySheet, numberSheet, type SetWords } from './setpaper';
import { type Shot, shoot } from './shot';
import { stepWords } from './stepsay';
import { ENGLISH } from './stepwords';
import type { WeldJoint } from './weld';
import { beads, KIND, placeNo, reaches, twiceOf, weldOf, type WeldRow, weldSums, weldTwice, WHERE, wheres, WHY } from './weldtable';
import { sumBits, sumNotes, unitOf, wasBits, wasTally, type WeldMore, weldNotes, type WeldTable } from './weldview';
import { type Cell, writeXlsx } from './xlsx';

type Say = (ko: string) => string;
type File = Omit<FileNote, 'text'> & { text: string | Blob };
const screen: Say = (ko) => translate(ko, screenLanguage());

export async function weldFile(what: 'csv' | 'xlsx' | 'pdf', d: StepDoc, t: WeldTable, st: WeldMore, f: Fmt, viewer?: Viewer3d | null, photo?: (v: Viewer3d) => Shot | null): Promise<File> {
  return what === 'csv' ? csvOf(t, st, f) : what === 'xlsx' ? xlsxOf(t, st, f) : pdfOf(d, t, st, f, viewer ?? null, photo);
}

// ───────────────────────── 표 ─────────────────────────

const noOf = (s: FitSide): string => (s.no === null ? '' : `${s.no}${s.body ? `-${s.body}` : ''}`);
const nameOf = (s: FitSide, tr: Say): string => flat(s.name) || tr('(이름 없음)');
/** 각은 화면과 같이 0.1°까지(새들의 각은 곡선을 따라 잰 어림이다) */
const degrees = (v: number): number => Math.round((v * 1800) / Math.PI) / 10;
/** 각의 글: 「90」, 「60 ~ 120」. 맞대기와 겹치기는 비운다 */
function angleOf({ kind, joint: j }: WeldRow, say: (v: number) => string = String): string {
  if (kind === 'lap' || kind === 'butt') return '';
  const [a, b] = j.angle.map(degrees) as [number, number];
  return b - a > 0.1 ? `${say(a)} ~ ${say(b)}` : say(a);
}
const whereOf = (x: WeldRow): string => WHERE[wheres(x).includes(x.pick.where) ? x.pick.where : x.pick.where === 'one' || x.joint.sides.length < 2 ? 'one' : 'all'];
const digits = (v: number, places: number): string => String(Number(v.toFixed(places)) + 0);

/** 표의 줄들. one이면 이음 번호마다 한 줄(개수), 아니면 자리마다 한 줄(자리의 XYZ) */
function rowsOf(t: WeldTable, st: WeldMore, f: Fmt, tr: Say, one: boolean): Cell[][] {
  const twice = weldTwice(t.rows);
  const len = (v: number | null): Cell => (v === null ? '' : { num: digits(v * f.factor, f.places + 1), places: f.places });
  const vol = (v: number | null): Cell => (v === null ? '' : { num: String(Number((v * f.factor ** 3).toPrecision(8)) + 0) });
  const count = (v: number): Cell => ({ num: String(v) });
  const head = (ko: string, tail = ''): Cell => ({ text: `${tr(ko)}${tail}`, bold: true });
  const u = f.unit ? ` (${f.unit})` : '';
  return [
    [
      head('이음'), head('번호', ' 1'), head('이름', ' 1'), head('번호', ' 2'), head('이름', ' 2'), head('종류'), head('각', ' (°)'), head('두께', ` 1${u}`), head('두께', ` 2${u}`), head('쪽마다의 길이', u), head('한 바퀴의 길이', u),
      head('용접'), head('용접할 쪽'), head('다리 길이', u), head('토막 길이', u), head('토막 간격', u), head('토막 수'), head('이음 길이', u), head('용접 길이', u), head('용착 부피', f.unit ? ` (${f.unit}³)` : ''),
      ...(one ? [head('개수'), head('용접 길이의 합', u)] : [head('X', u), head('Y', u), head('Z', u)]), head('비고'),
    ],
    ...t.rows.flatMap((x) => {
      const w = weldOf(x);
      const on = x.pick.on;
      return (one ? [x.joint] : x.places).map((j, i): Cell[] => [
        one ? String(x.no) : placeNo(x, i), noOf(x.a), nameOf(x.a, tr), noOf(x.b), nameOf(x.b, tr), tr(KIND[x.kind]), angleOf(x), len(j.ta), len(j.tb), j.sides.map((s) => digits(s.long * f.factor, f.places + 1)).join(' / '), len(j.round),
        tr(on ? '용접함' : '안 함'), on ? tr(whereOf(x)) : '', len(on ? x.pick.leg : null), len(on && w.beads ? x.pick.bead : null), len(on && w.beads ? x.pick.pitch : null), on && w.beads ? count(w.beads) : '', len(on ? w.seam : null), len(on ? w.weld : null), vol(on ? w.volume : null),
        ...(one ? [count(x.places.length), len(on ? w.weld * x.places.length - twiceOf(twice, x, 'weld') : null)] : j.at.map((v) => len(v))),
        [...weldNotes({ joint: j }, f), ...(x.why ? [WHY[x.why]] : [])].map(tr).concat(wasText(x, st, f, tr)).join('; '),
      ]);
    }),
  ];
}
/** 앞 판에서 달라진 것의 글(견주지 않았으면 없음) */
function wasText(x: WeldRow, st: WeldMore, f: Fmt, tr: Say): string[] {
  const was = wasBits(x, st, f);
  if (!was) return [];
  return [was.length ? `${tr('앞 판에서:')} ${was.map((bit) => bit.map((q) => (typeof q === 'string' ? q : tr(q.ko))).join('')).join(' · ')}` : tr('앞 판과 같은 이음입니다.')];
}
/** 부품마다: 그 부품에 드는 켠 이음의 수와 용접 길이 */
function partRows(t: WeldTable, f: Fmt, tr: Say): Cell[][] {
  const sums = new Map<string, { s: FitSide; places: number; weld: number }>();
  const twice = weldTwice(t.rows);
  for (const x of t.rows) {
    if (!x.pick.on) continue;
    const w = weldOf(x).weld * x.places.length - twiceOf(twice, x, 'weld');
    for (const s of [x.a, x.b]) {
      const key = `${s.no ?? s.name}/${s.body}`;
      const had = sums.get(key) ?? { s, places: 0, weld: 0 };
      sums.set(key, had);
      had.places += x.places.length;
      had.weld += w;
    }
  }
  const head = (ko: string, tail = ''): Cell => ({ text: `${tr(ko)}${tail}`, bold: true });
  return [
    [head('번호'), head('이름'), head('이음 수'), head('용접 길이', f.unit ? ` (${f.unit})` : '')],
    ...[...sums.values()].sort((p, q) => (p.s.no ?? 1e9) - (q.s.no ?? 1e9) || p.s.body - q.s.body).map(({ s, places, weld }): Cell[] => [noOf(s), nameOf(s, tr), { num: String(places) }, { num: digits(weld * f.factor, f.places + 1), places: f.places }]),
  ];
}
function csvOf(t: WeldTable, st: WeldMore, f: Fmt): File {
  const rows = rowsOf(t, st, f, screen, false).map((r) => r.map((c) => (typeof c === 'string' ? c : 'num' in c ? c.num : c.text)));
  return { text: `\ufeff${toCsv(rows)}`, type: 'text/csv', tail: '-welds.csv', notes: [`용접 표를 CSV로 저장했습니다: 자리마다 한 줄, 모두 ${fmtCount(rows.length - 1)}줄.`] };
}
async function xlsxOf(t: WeldTable, st: WeldMore, f: Fmt): Promise<File> {
  const text = await writeXlsx([
    { name: screen('용접 표').slice(0, 31), rows: rowsOf(t, st, f, screen, true), wide: [7, 8, 22, 8, 22, 10, 12, 10, 10, 20, 14, 9, 12, 11, 11, 11, 9, 12, 12, 13, 8, 14, 34], head: 1 },
    { name: screen('부품마다의 용접').slice(0, 31), rows: partRows(t, f, screen), wide: [8, 28, 10, 16], head: 1 },
  ]);
  return { text, type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', tail: '-welds.xlsx', notes: [`용접 표를 엑셀 파일로 저장했습니다: 이음 ${fmtCount(t.rows.length)}줄, 부품마다의 용접 길이는 둘째 장입니다.`] };
}

// ───────────────────────── 종이 ─────────────────────────

/** 종이 mm: 제목, 줄 높이, 작은 글, 줄의 위아래 여백, 그림의 가장 큰 높이, 번호 동그라미의 반지름 */
const [BIG, ROW, SMALL, AIR, TALL, BALL] = [4.5, 4.2, 2, 1.1, 118, 2.1];

/** 쪽마다 살펴볼 자리의 수 */
const PEEKS = 12;
/** 그림에서 이음의 번호를 놓을 데: 이름표의 자리가 가려졌으면 쪽의 선을 고르게 나눈 자리 가운데 처음 보이는 데(603차 검토 — 전에는 그 한 점만 봐, 선이 보이는 이음도 번호가 없었다) */
function sightOf(shot: Shot, { at, sides }: WeldJoint): P2 | null {
  const first = shot.at(at);
  if (first) return first;
  for (const { segs } of sides) {
    let whole = 0;
    const upto = Array.from({ length: segs.length / 6 }, (_, i) => (whole += Math.hypot(segs[6 * i + 3]! - segs[6 * i]!, segs[6 * i + 4]! - segs[6 * i + 1]!, segs[6 * i + 5]! - segs[6 * i + 2]!)));
    for (let k = 0; k < PEEKS && whole > 0; k++) {
      const want = ((k + 0.5) / PEEKS) * whole;
      const i = upto.findIndex((l) => l >= want);
      const from = upto[i - 1] ?? 0;
      const u = (want - from) / (upto[i]! - from);
      const seen = shot.at([0, 1, 2].map((c) => at[c]! + segs[6 * i + c]! * (1 - u) + segs[6 * i + 3 + c]! * u));
      if (seen) return seen;
    }
  }
  return null;
}

function pdfOf(d: StepDoc, t: WeldTable, st: WeldMore, f: Fmt, viewer: Viewer3d | null, photo: (v: Viewer3d) => Shot | null = shoot): File {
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
  const put = (text: string | Line, at: P2, h: number, { most = Infinity, right = false, tint = 0 } = {}): void => {
    type.draw(page, typeof text === 'string' ? type.fold(text, h)[0]! : text, at, h, { most, right, tint });
    page.pen(THIN);
  };
  const title = `${tr('용접 표')} — ${file}`;
  const turn = (): void => {
    page = emptySheet(paper, head, type, say);
    pages.push(page);
    y = a.y + a.h - BIG;
    put(title, [a.x, y], BIG, { most: a.w });
    y -= 3;
  };
  turn();
  const on = t.rows.filter((x) => x.pick.on);
  const s = weldSums(t.rows);
  const off = t.rows.reduce((n, x) => n + (x.pick.on ? 0 : x.places.length), 0);
  for (const words2 of [
    sumBits(s, st.rates, unitOf(d), f).map(tr).join(' · '),
    [...sumNotes(s, f), ...(off ? [`끈 이음 ${fmtCount(off)}곳은 넣지 않았습니다.`] : [])].map(tr).join(' '),
    ...(st.was
      ? [
          `${tr('앞 판:')} ${flat(st.was.name)} · ${tr(wasTally(t.rows, st, st.was, f))}`,
          ...(st.was.gone.length ? [`${tr('앞 판에만 있는 이음:')} ${st.was.gone.map(({ row, n }) => `${nameOf(row.a, tr)} ↔ ${nameOf(row.b, tr)} ${tr(KIND[row.kind])} ${f.lenNum(row.joint.sides[0]!.long * st.was!.k)} ×${fmtCount(n)}`).join(' · ')}`] : []),
        ]
      : []),
    tr('앱은 두 부품이 맞닿은 가장자리를 말할 뿐, 정말 용접인지와 튼튼한지는 말하지 않습니다. 용착 부피는 다리 길이의 제곱의 반에 용접 길이를 곱한 값입니다.'),
  ])
    for (const line of words2 ? type.fold(words2, PLAIN, a.w) : []) {
      y -= 4.6;
      put(line, [a.x, y], PLAIN);
    }
  y -= 3;

  // ── 표의 칸 ──
  const u = f.unit ? ` (${f.unit})` : '';
  const cut = on.some((x) => weldOf(x).beads);
  /** 머리, 가장 넓은 폭(0이면 남는 만큼), 오른쪽에 맞춤 */
  const cols: readonly (readonly [head: string, most: number, right?: true])[] = [
    [tr('이음'), 10], [tr('부품'), 0], [tr('종류'), 21], [`${tr('쪽마다의 길이')}${u}`, 27], [`${tr('두께')}${u}`, 18], [tr('용접할 쪽'), 17], [`${tr('다리 길이')}${u}`, 14, true], ...(cut ? [[`${tr('토막')}${u}`, 24, true] as const] : []), [`${tr('용접 길이')}${u}`, 18, true], [tr('개수'), 10, true],
  ];
  const who = (q: FitSide): string => [noOf(q), nameOf(q, tr)].filter(Boolean).join(' ');
  const texts = on.map((x) => {
    const w = weldOf(x);
    const angle = angleOf(x, (v) => f.num(v, 1));
    return [
      String(x.no), `${who(x.a)} ↔ ${who(x.b)}`, `${tr(KIND[x.kind])}${angle ? ` ${angle}°` : ''}`, x.joint.sides.map((q) => f.lenNum(q.long)).join(' / '), `${f.lenNum(x.joint.ta)} / ${f.lenNum(x.joint.tb)}`, tr(whereOf(x)), x.pick.leg === null ? '' : f.lenNum(x.pick.leg),
      ...(cut ? [w.beads ? `${fmtCount(reaches(x).reduce((n, v) => n + beads(v, x.pick), 0))} × ${f.lenNum(x.pick.bead!)} @ ${f.lenNum(x.pick.pitch!)}` : ''] : []), f.lenNum(w.weld), fmtCount(x.places.length),
    ];
  });
  // 칸은 든 글만큼, 머리의 낱말이 가운데서 끊기지 않게(독일어의 긴 낱말). 남는 폭은 부품의 이름에
  const need = cols.map(([text, most], i) => most && Math.max(...text.split(' ').map((q) => type.wide(q, SMALL)), Math.min(most - 1.8, texts.reduce((n, r) => Math.max(n, type.wide(r[i]!, PLAIN)), 0))) + 1.8);
  const spare = a.w - need.reduce((n, v) => n + v, 0);
  const wide = need.map((v) => v || spare);
  const edges = wide.reduce<number[]>((e, v) => [...e, e[e.length - 1]! + v], [a.x]);
  const heads = cols.map(([text], i) => type.fold(text, SMALL, wide[i]! - 1.6));
  const deep = Math.max(...heads.map((l) => l.length)) * 3.2 + 2 * AIR;
  const rows = on.map((x, k) => {
    const cells = texts[k]!.map((text, i) => type.fold(text, PLAIN, wide[i]! - 1.6));
    // 604차: 벌어진 데, 뺀 안쪽 둘레, 앞 판에서 달라진 것은 줄 밑에 이름의 칸부터 끝까지
    const more = type.fold([...weldNotes(x, f).map(tr), ...wasText(x, st, f, tr)].join(' · '), SMALL, a.w - wide[0]! - 1.6).filter((l) => l.units.length);
    return { x, cells, more, high: Math.max(...cells.map((l) => l.length)) * ROW + more.length * 3.2 + (more.length ? 0.6 : 0) + 2 * AIR };
  });

  // ── 그림: 첫 쪽에 드는 줄까지의 번호를 놓는다 ──
  const shot = viewer && photo(viewer);
  if (shot) {
    const k = Math.min(a.w / shot.w, TALL / shot.h);
    const [pw, ph] = [shot.w * k, shot.h * k];
    const foot = type.fold(tr('그림의 번호는 이 쪽에 있는 표의 번호입니다. 번호가 없는 이음은 이 방향에서 보이지 않습니다.'), SMALL, a.w);
    const from: P2 = [a.x + (a.w - pw) / 2, y - ph];
    page.picture(0, from, pw, ph);
    y -= ph + 1.5;
    let left = y - foot.length * 3.2 - 3 - deep - a.y;
    const first = rows.filter((r) => (left -= r.high) >= 0);
    const pins = first.flatMap(({ x }) => x.places.flatMap((j, i) => {
      const at = sightOf(shot, j);
      return at ? [{ at: [from[0] + at[0] * pw, from[1] + at[1] * ph] as P2, texts: [placeNo(x, i)] }] : [];
    }));
    const room = [a.x, from[1], a.x + a.w, from[1] + ph] as const;
    const balls = seatBalls(pins, { room, drawn: () => false, written: (b) => pins.some(({ at }) => at[0] > b[0]! && at[0] < b[2]! && at[1] > b[1]! && at[1] < b[3]!), through: (p, q) => pins.some(({ at }) => crossesBox(p, q, [at[0] - 0.4, at[1] - 0.4, at[0] + 0.4, at[1] + 0.4]) && Math.hypot(at[0] - p[0], at[1] - p[1]) > 0.5) }, BALL);
    for (const b of balls) drawBalls(page, b, BALL);
    if (pins.length) {
      foot.forEach((l, i) => put(l, [a.x, y - SMALL - i * 3.2], SMALL, { tint: 0.35 }));
      y -= foot.length * 3.2;
    }
    y -= 3;
  }

  // ── 표 ──
  const cell = (text: Line, i: number, base: number, h: number): void => put(text, [cols[i]![2] ? edges[i + 1]! - 0.8 : edges[i]! + 0.8, base], h, { right: !!cols[i]![2], most: wide[i]! - 1.6 });
  const top = (): void => {
    page.line([a.x, y], [a.x + a.w, y]);
    heads.forEach((l, i) => l.forEach((q, n) => cell(q, i, y - AIR - SMALL - 0.3 - n * 3.2, SMALL)));
    y -= deep;
    page.pen(0.5);
    page.line([a.x, y], [a.x + a.w, y]);
    page.pen(THIN);
  };
  if (rows.length) {
    if (y - deep - rows[0]!.high < a.y) turn();
    top();
    for (const { cells, more, high } of rows) {
      if (y - high < a.y) {
        turn();
        y -= 2;
        top();
      }
      cells.forEach((l, i) => l.forEach((q, n) => cell(q, i, y - AIR - PLAIN - 0.5 - n * ROW, PLAIN)));
      const under = y - AIR - Math.max(...cells.map((l) => l.length)) * ROW - 0.6;
      more.forEach((q, n) => put(q, [edges[1]! + 0.8, under - SMALL - n * 3.2], SMALL));
      y -= high;
      page.line([a.x, y], [a.x + a.w, y]);
    }
  }
  pages.forEach((p, i) => numberSheet(p, paper, i + 1, pages.length));
  return { text: pdfFile(pages, title, type.fonts, undefined, shot ? [shot] : []), type: 'application/pdf', tail: '-welds.pdf', notes: [`용접 표를 PDF로 저장했습니다: 표 ${fmtCount(rows.length)}줄, 모두 ${fmtCount(pages.length)}쪽.`, ...(shot ? [] : ['3D 그림을 그리지 못해 표만 적었습니다.'])] };
}
