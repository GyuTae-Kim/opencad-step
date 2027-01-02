/**
 * 호스와 케이블의 파일(626차 — 저장할 때 받는 조각): A4 세로의 PDF(지금 보는 그림에 줄을 겹친 것 · 자를 길이의 표 · 줄마다의 값과 고칠 데 · 지름마다의 합), 줄마다 한 줄인 CSV, 줄 · 지나갈 데 · 고칠 데 · 합의 장이 든 엑셀.
 * 627차: 움직일 때의 답이 있으면 구간마다 가장 나쁜 자세와 모자라지 않게 자를 길이를 PDF의 표 · 엑셀의 장 · CSV의 끝 칸에 더한다
 * 값과 글은 화면(hoseview.ts)과 같고 화면 언어로 적는다. 길이는 올림하고 반지름과 틈은 내림한 것이고, 넣지 않아 답하지 않은 것은 빈칸으로 두지 않고 무엇을 넣지 않았는지 적는다
 */
import type { Viewer3d } from 'opencad-viewer3d';
import { translate } from '../../site/i18n-core.mjs';
import { flat } from './bom';
import { type Fmt, screenLanguage } from './display';
import type { StepDoc } from './doc';
import { toCsv } from './export';
import type { FileNote } from './facedxf';
import { fmtCount } from './format';
import { BY, CUT_NOTE, headText, HOSE_LIMITS, mmOf, NAME, placeOf, radiusText, type Run, STILL_ONLY, type Talk, talkOf, type Told, totals, type Verdict } from './hoseask';
import { ownBend, rangeText, rideHead, RIDE_CUT_NOTE, RIDE_LIMITS, type SpanSaid, spareOf } from './hosemoveask';
import type { RideSource } from './hosemoveview';
import type { HoseDone } from './hosenear';
import { poseTextOf } from './linkask';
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
import { type Cell, writeXlsx } from './xlsx';

type File = Omit<FileNote, 'text'> & { text: string | Blob };
type Say = (ko: string) => string;
export interface HoseSource {
  d: StepDoc;
  runs: readonly Run[];
  got: readonly (Verdict | null)[];
  done: readonly (HoseDone | null)[];
  /** 숨겨 보지 않은 바디의 수 */
  left: number;
  /** 움직일 때의 답(보지 않았으면 null) */
  ride: RideSource | null;
  title: (i: number) => string;
  name: (body: number) => string;
}
const clean = (s: string): string => flat(s.replace(/[\u2066-\u2069]/g, '')) || '—';
const titleOf = (s: HoseSource, i: number, tr: Say): string => (s.runs[i]!.name ? clean(s.title(i)) : tr(s.title(i)));
/** 고칠 데 하나의 글 */
const toldText = (x: Told, t: Talk, tr: Say): string => [tr(x.text), ...(x.who ? [clean(tr(x.who))] : []), ...(x.s === undefined ? [] : [tr(`첫 끝에서 ${t.near(x.s)}`)])].join(' · ');
const why = (s: HoseSource, i: number, t: Talk, tr: Say): string => {
  const v = s.got[i];
  return v ? [tr(headText(v)), ...v.blank.map(tr), ...v.bad.map((x) => toldText(x, t, tr))].join('; ') : tr(s.runs[i]!.from && s.runs[i]!.to ? '셈하지 못함' : '두 끝을 고르지 않음');
};

/** 움직일 때의 답 하나의 글: 고칠 데와 그 자세, 넣지 않아 답하지 않은 것 */
const rideWhy = (ride: RideSource, i: number, pose: (s: number) => string, tr: Say): string[] => {
  const v = ride.list[i];
  if (!v) return [tr(ride.why[i] ?? '셈하지 못함')];
  return [tr(rideHead(v)), ...v.blank.map(tr), ...v.bad.map((x) => `${tr(x.text)} · ${pose(x.s)}${x.range?.length ? ` (${tr('모자라는 자세')} ${rangeText(x.range, pose)})` : ''}`)];
};
/** 움직일 때 구간마다 한 줄(머리 줄 포함). 움직임을 보지 않았으면 빈 목록 */
function rideRows(s: HoseSource, f: Fmt, tr: Say): (string | number)[][] {
  const { ride } = s;
  if (!ride) return [];
  const t = talkOf(s.d, f);
  const u = f.unit ? ` (${f.unit})` : '';
  const pose = poseTextOf(f, ride.kind);
  const bend = (i: number, q: SpanSaid): string | number => { const v = q.got.tight && ownBend(s.runs[i]!, q.got.tight.v); return v === null ? '' : Number.isFinite(v) ? t.downNum(v) : tr('곧음'); };
  const list = ride.list.flatMap((v, i) => (v?.spans ?? []).map((q): (string | number)[] => {
    const spare = spareOf(q);
    // 두 자리가 함께 움직이면 어느 자세나 같다
    const at = (x: number): string => (q.fixed ? '' : pose(x));
    return [titleOf(s, i, tr), q.no, `${tr(q.a.name)} → ${tr(q.b.name)}`, q.long === null ? '' : t.downNum(q.long), ...(q.least === null ? ['', ''] : [t.upNum(q.got.need.v), at(q.got.need.s)]), q.long === null ? '' : q.got.short.length ? t.upNum(Math.max(0, q.got.need.v - q.long)) : q.least === null ? '' : 0, spare === null ? '' : t.downNum(spare), spare === null ? '' : at(q.got.least.s), bend(i, q), q.got.tight ? at(q.got.tight.s) : '', q.least === null ? '' : t.upNum(q.least)];
  }));
  // 굽힘 반지름을 모르면 드는 길이는 비운다: 곧은 거리를 그 칸에 적거나 모자람을 0이라 하면 넉넉하다고 읽힌다
  return list.length ? [[tr('줄'), tr('구간'), tr('사이'), `${tr('둔 길이')}${u}`, `${tr('드는 길이가 가장 긴 때')}${u}`, tr('그 자세'), `${tr('모자라는 길이')}${u}`, `${tr('가장 많이 남는 길이')}${u}`, tr('그 자세'), `${tr('많아야 이만한 반지름')}${u}`, tr('그 자세'), `${tr('구간에 둘 길이')}${u}`], ...list] : [];
}

/** 줄마다 한 줄(머리 줄 포함) */
function rowsOf(s: HoseSource, f: Fmt, tr: Say): (string | number)[][] {
  const t = talkOf(s.d, f);
  const u = f.unit ? ` (${f.unit})` : '';
  const n = (v: number | null): number | string => (v === null ? '' : t.n(v));
  const { ride } = s;
  const moved = ride && poseTextOf(f, ride.kind);
  return [
    ['No.', tr('줄'), tr('개수'), `${tr('자를 길이')}${u}`, `${tr('가운데 줄의 길이')}${u}`, `${tr(NAME.gripA)}${u}`, `${tr(NAME.gripB)}${u}`, `${tr(NAME.spare)} (%)`, `${tr(NAME.od)}${u}`, `${tr(NAME.bend)}${u}`, tr('굽힘 반지름을 재는 데'), `${tr('그린 줄의 가장 작은 반지름')}${u}`, `${tr(NAME.room)}${u}`, tr('가장 가까운 부품'), `${tr('그 틈')}${u}`, tr('첫 끝'), tr('뒤 끝'), tr('비고'), ...(ride ? [`${tr('움직일 때 모자라지 않게 자를 길이')}${u}`, tr('움직일 때')] : [])],
    ...s.runs.map((r, i): (string | number)[] => {
      const v = s.got[i];
      return [
        i + 1, titleOf(s, i, tr), r.many, !v || v.cut === null ? '' : t.upNum(v.cut), v ? t.upNum(v.long) : '', n(r.grips[0]), n(r.grips[1]), r.spare ?? '', n(r.od), n(r.bend), tr(BY[r.by]), v && Number.isFinite(v.tight.r) ? t.downNum(v.tight.r) : v ? tr('곧음') : '', n(r.room),
        v?.near ? clean(s.name(v.near.body)) : '', v?.near ? Math.max(0, t.downNum(v.near.gap)) : '', r.from ? clean(r.from.name) : '', r.to ? clean(r.to.name) : '', why(s, i, t, tr),
        ...(ride ? [ride.list[i]?.cut ? t.upNum(ride.list[i]!.cut!.spare ?? ride.list[i]!.cut!.bare) : '', rideWhy(ride, i, moved!, tr).join('; ')] : []),
      ];
    }),
  ];
}
/** 지나갈 데와 클램프마다 한 줄(머리 줄 포함). 줄을 따라간 길이는 첫 끝의 입에서 */
function viaRows(s: HoseSource, f: Fmt, tr: Say): (string | number)[][] {
  const t = talkOf(s.d, f);
  const u = f.unit ? ` (${f.unit})` : '';
  const list = s.runs.flatMap((r, i) => r.via.map((v, k): (string | number)[] => {
    const long = s.done[i]?.long;
    return [titleOf(s, i, tr), k + 1, tr(v.dir ? '클램프' : '지나갈 점'), long ? t.nearNum(long.slice(0, k + 1).reduce((a, b) => a + b, 0)) : '', ...placeOf(v, r).map((c) => t.nearNum(c)), clean(v.name)];
  }));
  return list.length ? [[tr('줄'), 'No.', tr('지나갈 데'), `${tr('첫 끝에서 줄을 따라')}${u}`, `X${u}`, `Y${u}`, `Z${u}`, tr('부품')], ...list] : [];
}
function sumRows(s: HoseSource, f: Fmt, tr: Say): (string | number)[][] {
  const t = talkOf(s.d, f);
  const u = f.unit ? ` (${f.unit})` : '';
  const { list } = totals(s.runs, s.got, t);
  return list.length ? [[`${tr(NAME.od)}${u}`, tr('개수'), `${tr('자를 길이의 합')}${u}`], ...list.map((x) => [t.n(x.od), x.many, Number(x.cut.toPrecision(12))])] : [];
}
const said = (s: HoseSource, text: string): string[] => [text, ...(partial(s.d) ? [PARTIAL] : [])];
const here: Say = (ko) => translate(ko, screenLanguage());

export function hoseCsv(s: HoseSource, f: Fmt): File {
  return { text: `\ufeff${toCsv(rowsOf(s, f, here))}`, type: 'text/csv', tail: '-hoses.csv', notes: said(s, `호스와 케이블을 CSV로 저장했습니다: 줄 ${fmtCount(s.runs.length)}개.`) };
}
export async function hoseXlsx(s: HoseSource, f: Fmt): Promise<File> {
  const cell = (v: string | number): Cell => (typeof v === 'number' ? { num: String(v), places: Math.min(4, (String(v).split('.')[1] ?? '').length) } : v);
  const sheets: [string, (string | number)[][], number[]][] = [
    [here('줄'), rowsOf(s, f, here), [6, 18, 8, 14, 16, 12, 12, 10, 12, 14, 20, 16, 10, 28, 10, 24, 24, 60]],
    [here('지나갈 데'), viaRows(s, f, here), [18, 8, 14, 18, 12, 12, 12, 28]],
    [here('움직일 때'), rideRows(s, f, here), [18, 8, 26, 12, 20, 12, 14, 18, 12, 18, 12, 20]],
    [here('자를 길이의 합'), sumRows(s, f, here), [14, 10, 20]],
  ];
  return { text: await writeXlsx(sheets.filter(([, r]) => r.length).map(([name, rows, wide]) => ({ name, rows: rows.map((r, i) => r.map((v): Cell => (i ? cell(v) : { text: String(v), bold: true }))), wide, head: 1 }))), type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', tail: '-hoses.xlsx', notes: said(s, `호스와 케이블을 엑셀로 저장했습니다: 줄 ${fmtCount(s.runs.length)}개.`) };
}

/** 종이 mm: 제목, 줄 높이, 작은 글, 줄의 위아래 여백, 그림의 가장 큰 높이 */
const [BIG, ROW, SMALL, AIR, TALL] = [4.5, 4.2, 2, 1.1, 100];
type Col = readonly [head: string, wide: number, right?: true];

export function hosePdf(s: HoseSource, f: Fmt, viewer: Viewer3d | null, photo: (v: Viewer3d) => Shot | null = shoot): File {
  const { d, runs, got } = s;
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
  const title = `${tr('호스와 케이블')} — ${file}`;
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
    const spare = Math.max(18, area.w - need.reduce((n, v) => n + v, 0));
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
  const t = talkOf(d, f);
  const u = f.unit ? ` (${f.unit})` : '';
  const num = (v: number): string => f.num(v, f.places);
  turn();
  y -= 1;
  const bad = got.reduce((n, v) => n + (v?.bad.length ?? 0), 0);
  if (bad) para(`! ${tr(`고칠 데 ${fmtCount(bad)}곳`)}`, 3.5, 5.6);
  const torn = s.ride?.list.reduce((n, v) => n + (v?.bad.length ?? 0), 0) ?? 0;
  if (torn) para(`! ${tr(`움직일 때 고칠 데 ${fmtCount(torn)}곳`)}`, 3.5, 5.6);
  if (partial(d)) para(`! ${tr(PARTIAL)}`, 3, 5);
  const shot = viewer && photo(viewer);
  if (shot) {
    const by = Math.min(area.w / shot.w, TALL / shot.h);
    const [w, h] = [shot.w * by, shot.h * by];
    const x0 = area.x + (area.w - w) / 2;
    y -= 1;
    if (y - h < area.y) turn();
    page.picture(0, [x0, y - h], w, h);
    // 줄마다의 번호: 첫 끝 곁에
    s.done.forEach((x, i) => {
      const at = x && shot.at((s.ride?.now?.starts[i] ?? x.route[0]![0]).map((c) => c / mmOf(d)) as [number, number, number]);
      if (at) put(String(i + 1), [x0 + at[0] * w + 1.2, y - h + at[1] * h], 3.5);
    });
    y -= h + 4;
  }
  const blank = tr('넣지 않음');
  table(
    [['No.', 8, true], [tr('줄'), 0], [`${tr(NAME.od)}${u}`, 15, true], [`${tr('자를 길이')}${u}`, 21, true], [tr('개수'), 10, true], [`${tr('가운데 줄의 길이')}${u}`, 21, true], [`${tr('그린 줄의 가장 작은 반지름')}${u}`, 22, true], [tr('가장 가까운 부품'), 34], [`${tr('그 틈')}${u}`, 15, true]],
    runs.map((r, i) => {
      const v = got[i];
      return [String(i + 1), titleOf(s, i, tr), r.od === null ? blank : num(t.n(r.od)), v ? (v.cut === null ? '—' : num(t.upNum(v.cut))) : '—', fmtCount(r.many), v ? num(t.upNum(v.long)) : '—', v ? (Number.isFinite(v.tight.r) ? num(t.downNum(v.tight.r)) : tr('곧음')) : '—', v?.near ? clean(s.name(v.near.body)) : '—', v?.near ? num(Math.max(0, t.downNum(v.near.gap))) : '—'];
    }),
  );
  para(tr(CUT_NOTE));
  y -= 2;
  runs.forEach((r, i) => {
    const v = got[i];
    // 머리글이 쪽의 끝에 홀로 남지 않게
    if (y - 16 < area.y) turn();
    para(`${i + 1}. ${titleOf(s, i, tr)}`, 3, 5.4);
    if (!v) return para(why(s, i, t, tr));
    para(`${v.bad.length ? '! ' : ''}${tr(headText(v))}`);
    for (const x of v.bad) para(`! ${toldText(x, t, tr)}`);
    for (const x of v.blank) para(tr(x));
    const given = (name: string, x: string | null): string => `${tr(name)} ${x ?? blank}`;
    para([given(NAME.gripA, r.grips[0] === null ? null : t.near(r.grips[0])), given(NAME.gripB, r.grips[1] === null ? null : t.near(r.grips[1])), given(NAME.spare, r.spare === null ? null : `${f.num(r.spare, 3)}%`), given(NAME.bend, r.bend === null ? null : `${t.near(r.bend)}, ${tr(BY[r.by])}`), given(NAME.room, r.room === null ? null : t.near(r.room)), `${tr(v.tight.mid ? '가장 작은 반지름(가운데 줄)' : '가장 작은 반지름(굽은 안쪽)')} ${tr(radiusText(v.tight.r, t))}`].join(' · '));
    para(`${tr('첫 끝')}: ${clean(r.from!.name)} · ${tr('뒤 끝')}: ${clean(r.to!.name)}`);
  });
  const via = viaRows(s, f, tr);
  if (via.length) {
    y -= 2;
    table([[tr('줄'), 28], ['No.', 8, true], [tr('지나갈 데'), 22], [`${tr('첫 끝에서 줄을 따라')}${u}`, 24, true], [`X${u}`, 18, true], [`Y${u}`, 18, true], [`Z${u}`, 18, true], [tr('부품'), 0]], via.slice(1).map((r) => r.map((c) => (typeof c === 'number' ? num(c) : c))));
  }
  const sum = totals(runs, got, t);
  if (sum.list.length) {
    y -= 1;
    table([[`${tr(NAME.od)}${u}`, 30, true], [tr('개수'), 20, true], [`${tr('자를 길이의 합')}${u}`, 40, true], ['', 0]], sum.list.map((x) => [num(t.n(x.od)), fmtCount(x.many), num(x.cut), '']));
    if (sum.left) para(tr(`자를 길이를 내지 못한 줄 ${fmtCount(sum.left)}개는 넣지 않았습니다.`));
  }
  if (s.left) para(tr(`숨긴 바디 ${fmtCount(s.left)}개에 닿는지는 보지 않았습니다.`));
  const { ride } = s;
  if (ride) {
    const pose = poseTextOf(f, ride.kind);
    if (y - 30 < area.y) turn();
    y -= 2;
    para(tr('움직일 때'), 3.5, 5.8);
    para([`${tr('움직임')} ${tr(ride.axis)}`, `${pose(ride.from)} ~ ${pose(ride.to)}`, ...(ride.cut ? [tr('이음이 가는 데까지')] : []), ...(shot && ride.now ? [`${tr('그림의 자세')} ${pose(ride.now.s)}`] : [])].join(' · '));
    y -= 2;
    const rows = rideRows(s, f, tr);
    if (rows.length) table([[tr('줄'), 22], [tr('구간'), 9, true], [tr('사이'), 0], [`${tr('둔 길이')}${u}`, 15, true], [`${tr('드는 길이가 가장 긴 때')}${u}`, 18, true], [tr('그 자세'), 15, true], [`${tr('모자라는 길이')}${u}`, 16, true], [`${tr('많아야 이만한 반지름')}${u}`, 18, true], [tr('그 자세'), 15, true]], rows.slice(1).map((r) => [0, 1, 2, 3, 4, 5, 6, 9, 10].map((k) => { const c = r[k]!; return typeof c === 'number' ? (k === 1 ? String(c) : num(c)) : c || '—'; })));
    runs.forEach((_, i) => {
      const v = ride.list[i];
      if (y - 10 < area.y) turn();
      const [first, ...more] = rideWhy(ride, i, pose, tr);
      const blanks = v?.blank.length ?? 0;
      para(`${i + 1}. ${titleOf(s, i, tr)}: ${v?.bad.length ? '! ' : ''}${first!}`);
      more.forEach((x, k) => para(`${k < blanks ? '' : '! '}${x}`));
      if (v?.cut) para([`${tr('모자라지 않게 자를 길이')} ${t.up(v.cut.bare)}`, ...(v.cut.spare === null ? [] : [`${tr('여유까지')} ${t.up(v.cut.spare)}`]), ...v.cut.marks.map((m) => `${tr(m.name)}: ${tr(`첫 끝에서 ${t.up(m.at)}`)}`)].join(' · '));
      for (const x of v?.care ?? []) para(tr(x));
    });
    if (ride.list.some((v) => v?.cut)) para(tr(RIDE_CUT_NOTE));
    for (const x of RIDE_LIMITS) para(tr(x));
    y -= 2;
  } else para(tr(STILL_ONLY));
  for (const x of HOSE_LIMITS) para(tr(x));
  pages.forEach((p, i) => numberSheet(p, paper, i + 1, pages.length));
  return { text: pdfFile(pages, title, type.fonts, undefined, shot ? [shot] : []), type: 'application/pdf', tail: '-hoses.pdf', notes: said(s, `호스와 케이블을 PDF로 저장했습니다: 줄 ${fmtCount(runs.length)}개, 모두 ${fmtCount(pages.length)}쪽.`) };
}
