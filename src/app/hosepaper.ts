/**
 * 호스와 케이블의 파일(626차 — 저장할 때 받는 조각): A4 세로의 PDF(지금 보는 그림에 줄을 겹친 것 · 자를 길이의 표 · 줄마다의 값과 고칠 데 · 지름마다의 합), 줄마다 한 줄인 CSV, 줄 · 지나갈 데 · 고칠 데 · 합의 장이 든 엑셀.
 * 627차: 움직일 때의 답이 있으면 구간마다 가장 나쁜 자세와 모자라지 않게 자를 길이를 PDF의 표 · 엑셀의 장 · CSV의 끝 칸에 더한다
 * 628차: 여러 가닥의 표가 있으면 가닥마다 자를 길이 · 토막마다 묶음의 지름 · 끝마다 모이는 가닥을 PDF의 표와 엑셀의 장에 더하고, 가닥의 표만 다시 읽을 수 있는 CSV로도 낸다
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
import { BENT_NOTE, BY, CUT_NOTE, headText, HOSE_LIMITS, LEAD_NOTE, mmOf, NAME, placeOf, radiusText, type Run, STILL_ONLY, type Talk, talkOf, type Told, totals, type Verdict } from './hoseask';
import { alongLine, splitLine } from './hose';
import { ownBend, rangeText, rideHead, RIDE_CUT_NOTE, RIDE_LIMITS, type SpanSaid, spareOf, TWIST_HIDDEN, TWIST_LOST, twistText } from './hosemoveask';
import type { RideSource } from './hosemoveview';
import type { HoseDone, Stuck } from './hosenear';
import type { NetDone } from './wires';
import { bundleOf, kinkSaid, NET_LIMITS, netHead, type NetSaid, STUCK, WIRE_CUT_NOTE, type WireSaid } from './wiresask';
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
  /** 줄을 놓지 못한 까닭과, 여러 가닥의 배선(없으면 null) */
  stuck: readonly (Stuck | null)[];
  net: { done: NetDone; said: NetSaid; spare: number | null } | null;
  title: (i: number) => string;
  name: (body: number) => string;
}
const clean = (s: string): string => flat(s.replace(/[\u2066-\u2069]/g, '')) || '—';
const titleOf = (s: HoseSource, i: number, tr: Say): string => (s.runs[i]!.name ? clean(s.title(i)) : tr(s.title(i)));
/** 고칠 데 하나의 글 */
const toldText = (x: Told, t: Talk, tr: Say): string => [tr(x.text), ...(x.who ? [clean(tr(x.who))] : []), ...(x.s === undefined ? [] : [tr(`첫 끝에서 ${t.near(x.s)}`)])].join(' · ');
const why = (s: HoseSource, i: number, t: Talk, tr: Say): string => {
  const v = s.got[i];
  const r = s.runs[i]!;
  const bundle = bundleOf(s.net?.done ?? null, i);
  return v ? [tr(headText(v)), ...(v.shared ? [tr(bundle ? '여러 가닥의 묶음' : '다른 줄에서 갈라져 나온 가지')] : []), ...v.blank.map(tr), ...v.bad.map((x) => toldText(x, t, tr)), ...(v.bent && v.cut !== null ? [tr(BENT_NOTE)] : [])].join('; ') : tr(s.stuck[i] ? STUCK[s.stuck[i]!] : (r.from || r.ties?.[0]) && (r.to || r.ties?.[1]) ? '셈하지 못함' : '두 끝을 고르지 않음');
};

/** 줄의 끝 하나: 부품의 이름이나, 붙은 줄과 거기서 잰 자리 */
const endText = (s: HoseSource, i: number, k: 0 | 1, t: Talk, tr: Say): string => {
  const r = s.runs[i]!;
  const e = k ? r.to : r.from;
  if (e) return clean(e.name);
  const tie = r.ties?.[k];
  const on = tie ? s.runs.findIndex((x) => x.id === tie.run) : -1;
  return on < 0 || tie!.at === null ? '' : `${titleOf(s, on, tr)} · ${tr(tie!.at === 'from' ? '첫 끝' : tie!.at === 'to' ? '뒤 끝' : `첫 끝에서 ${t.near(tie!.at)}`)}`;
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
    const deg = (v: number): number => Math.ceil(v * 10 - 1e-4) / 10 + 0;
    const twistCells = ({ got: { twist: w }, ask }: SpanSaid): (string | number)[] => { const d = ((w?.v ?? 0) * 180) / Math.PI; return [w ? deg(d) : '', w && d > 1e-4 ? at(w.s) : '', w && ask.long !== null && ask.long > 0 ? deg((d * 1000) / ask.long) : '']; };
    return [titleOf(s, i, tr), q.no, `${tr(q.a.name)} → ${tr(q.b.name)}`, q.long === null ? '' : t.downNum(q.long), ...(q.least === null ? ['', ''] : [t.upNum(q.got.need.v), at(q.got.need.s)]), q.long === null ? '' : q.got.short.length ? t.upNum(Math.max(0, q.got.need.v - q.long)) : q.least === null ? '' : 0, spare === null ? '' : t.downNum(spare), spare === null ? '' : at(q.got.least.s), bend(i, q), q.got.tight ? at(q.got.tight.s) : '', q.least === null ? '' : t.upNum(q.least), ...twistCells(q)];
  }));
  // 굽힘 반지름을 모르면 드는 길이는 비운다: 곧은 거리를 그 칸에 적거나 모자람을 0이라 하면 넉넉하다고 읽힌다
  return list.length ? [[tr('줄'), tr('구간'), tr('사이'), `${tr('둔 길이')}${u}`, `${tr('드는 길이가 가장 긴 때')}${u}`, tr('그 자세'), `${tr('모자라는 길이')}${u}`, `${tr('가장 많이 남는 길이')}${u}`, tr('그 자세'), `${tr('많아야 이만한 반지름')}${u}`, tr('그 자세'), `${tr('구간에 둘 길이')}${u}`, `${tr('가장 많이 꼬이는 각')} (°)`, tr('그 자세'), tr('길이 1 m에 꼬이는 각 (°)')], ...list] : [];
}

/** 줄마다 한 줄(머리 줄 포함) */
function rowsOf(s: HoseSource, f: Fmt, tr: Say): (string | number)[][] {
  const t = talkOf(s.d, f);
  const u = f.unit ? ` (${f.unit})` : '';
  const n = (v: number | null): number | string => (v === null ? '' : t.n(v));
  const { ride } = s;
  const moved = ride && poseTextOf(f, ride.kind);
  return [
    ['No.', tr('줄'), tr('개수'), `${tr('자를 길이')}${u}`, `${tr('가운데 줄의 길이')}${u}`, `${tr(NAME.gripA)}${u}`, `${tr(NAME.gripB)}${u}`, `${tr(NAME.leadA)}${u}`, `${tr(NAME.leadB)}${u}`, `${tr(NAME.spare)} (%)`, `${tr(NAME.od)}${u}`, `${tr(NAME.bend)}${u}`, tr('굽힘 반지름을 재는 데'), `${tr('그린 줄의 가장 작은 반지름')}${u}`, `${tr(NAME.room)}${u}`, tr('가장 가까운 부품'), `${tr('그 틈')}${u}`, tr('첫 끝'), tr('뒤 끝'), tr('비고'), ...(ride ? [`${tr('움직일 때 모자라지 않게 자를 길이')}${u}`, tr('움직일 때')] : [])],
    ...s.runs.map((r, i): (string | number)[] => {
      const v = s.got[i];
      const bundle = bundleOf(s.net?.done ?? null, i);
      return [
        i + 1, titleOf(s, i, tr), r.many, !v || v.cut === null ? '' : t.upNum(v.cut), v ? t.upNum(v.long) : '', n(r.grips[0]), n(r.grips[1]), n(r.leads?.[0] ?? null), n(r.leads?.[1] ?? null), r.spare ?? '', bundle ? (bundle.od === null ? '' : t.upNum(bundle.od)) : n(r.od), n(r.bend), tr(BY[r.by]), v && Number.isFinite(v.tight.r) ? t.downNum(v.tight.r) : v ? tr('곧음') : '', n(r.room),
        v?.near ? clean(s.name(v.near.body)) : '', v?.near ? Math.max(0, t.downNum(v.near.gap)) : '', endText(s, i, 0, t, tr), endText(s, i, 1, t, tr), why(s, i, t, tr),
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
// ───────────────────────── 여러 가닥의 배선(628차) ─────────────────────────

const wireName = (w: WireSaid, tr: Say): string => (w.wire.name ? clean(w.wire.name) : tr(`가닥 ${fmtCount(w.no)}`));
const knotName = (x: NetSaid, k: number, tr: Say): string => { const q = x.knots[k]!; return q.own ? clean(q.text) : tr(q.text); };
/** 가닥마다 한 줄(머리 줄 포함). 앞의 다섯 칸은 표로 다시 넣을 수 있다 */
function wireRows(s: HoseSource, f: Fmt, tr: Say): (string | number)[][] {
  if (!s.net) return [];
  const { said: x } = s.net;
  const t = talkOf(s.d, f);
  const u = f.unit ? ` (${f.unit})` : '';
  const n = (v: number | null): number | string => (v === null ? '' : t.n(v));
  return [
    [tr('이름'), tr('첫 끝'), tr('뒤 끝'), `${tr(NAME.od)}${u}`, `${tr('굽힘 반지름')}${u}`, `${tr('자를 길이')}${u}`, `${tr('지나는 길의 길이')}${u}`, tr('지나는 길'), tr('비고')],
    ...x.wires.map((w): (string | number)[] => [wireName(w, tr), clean(w.wire.from), clean(w.wire.to), n(w.wire.od), n(w.wire.bend), w.cut === null ? '' : t.upNum(w.cut), w.long === null ? '' : t.upNum(w.long), w.knots.map((k) => knotName(x, k, tr)).join(' → '), w.why ? [tr(w.why), ...(w.tag ? [clean(w.tag)] : [])].join(' ') : [...w.kinks.flatMap((k) => kinkSaid(k, t).map((q) => `${k.knots.map((c) => knotName(x, c, tr)).join(' → ')} · ${tr(q.text)}`)), ...(w.cut === null && !w.kinks.some((k) => k.more === null) ? [tr('물리는 길이나 가닥의 여유를 넣지 않음')] : [])].join('; ')]),
  ];
}
/** 토막마다 한 줄 */
function partRows(s: HoseSource, f: Fmt, tr: Say): (string | number)[][] {
  if (!s.net) return [];
  const { said: x } = s.net;
  const t = talkOf(s.d, f);
  const u = f.unit ? ` (${f.unit})` : '';
  return [
    ['No.', tr('줄'), tr('묶음의 토막'), `${tr('길이')}${u}`, tr('가닥 수'), `${tr('들어가는 지름')}${u}`, `${tr('이보다 작을 수는 없는 지름')}${u}`, `${tr('묶음의 굽은 안쪽 반지름')}${u}`, tr('지나는 가닥'), tr('비고')],
    ...x.parts.map((p): (string | number)[] => [p.no, titleOf(s, p.part.line, tr), `${knotName(x, p.part.u, tr)} → ${knotName(x, p.part.v, tr)}`, t.upNum(p.part.b - p.part.a), p.part.wires.length, p.part.hi === null ? '' : t.upNum(p.part.hi), p.part.lo > 0 ? t.downNum(p.part.lo) : '', p.inner === null ? '' : Number.isFinite(p.inner) ? t.downNum(p.inner) : tr('곧음'), p.part.wires.map((w) => wireName(x.wires[w]!, tr)).join(', '), [...(p.tight ? [tr('가닥의 굽힘 반지름보다 급하게 굽음')] : []), ...p.why.map(tr), ...(p.open && p.part.hi !== null ? [tr(`굽힘 반지름을 넣지 않은 가닥 ${fmtCount(p.open)}개`)] : [])].join('; ')]),
  ];
}
/** 끝마다 한 줄 */
function termRows(s: HoseSource, tr: Say): (string | number)[][] {
  if (!s.net) return [];
  const { said: x } = s.net;
  return [[tr('끝의 이름'), tr('부품'), tr('가닥 수'), tr('모이는 가닥')], ...x.ends.map((e): (string | number)[] => [clean(e.term.tag), clean(e.term.name), e.wires.length, e.wires.map((w) => wireName(x.wires[w]!, tr)).join(', ')])];
}
const said = (s: HoseSource, text: string): string[] => [text, ...(partial(s.d) ? [PARTIAL] : [])];
const here: Say = (ko) => translate(ko, screenLanguage());

export function hoseCsv(s: HoseSource, f: Fmt): File {
  return { text: `\ufeff${toCsv(rowsOf(s, f, here))}`, type: 'text/csv', tail: '-hoses.csv', notes: said(s, `호스와 케이블을 CSV로 저장했습니다: 줄 ${fmtCount(s.runs.length)}개.`) };
}
/** 가닥의 표만: 고쳐서 다시 넣을 수 있다 */
export function wireCsv(s: HoseSource, f: Fmt): File {
  return { text: `\ufeff${toCsv(wireRows(s, f, here))}`, type: 'text/csv', tail: '-wires.csv', notes: said(s, `가닥의 표를 CSV로 저장했습니다: 가닥 ${fmtCount(s.net?.said.wires.length ?? 0)}개.`) };
}
export async function hoseXlsx(s: HoseSource, f: Fmt): Promise<File> {
  const cell = (v: string | number): Cell => (typeof v === 'number' ? { num: String(v), places: Math.min(4, (String(v).split('.')[1] ?? '').length) } : v);
  const sheets: [string, (string | number)[][], number[]][] = [
    [here('줄'), rowsOf(s, f, here), [6, 18, 8, 14, 16, 12, 12, 14, 14, 10, 12, 14, 20, 16, 10, 28, 10, 24, 24, 60]],
    [here('지나갈 데'), viaRows(s, f, here), [18, 8, 14, 18, 12, 12, 12, 28]],
    [here('움직일 때'), rideRows(s, f, here), [18, 8, 26, 12, 20, 12, 14, 18, 12, 18, 12, 20, 18, 12, 20]],
    [here('자를 길이의 합'), sumRows(s, f, here), [14, 10, 20]],
    [here('가닥'), wireRows(s, f, here), [18, 12, 12, 14, 14, 16, 16, 40, 40]],
    [here('묶음의 토막'), partRows(s, f, here), [6, 18, 26, 12, 10, 16, 20, 20, 40, 40]],
    [here('끝마다 모이는 가닥'), termRows(s, here), [14, 28, 10, 60]],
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
  const lost = s.net ? s.net.said.lost + s.net.said.bent + s.net.said.cramped : 0;
  if (lost) para(`! ${tr(netHead(s.net!.said))}`, 3.5, 5.6);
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
    const mark = (text: string, p: readonly number[]): void => {
      const at = shot.at(p.map((c) => c / mmOf(d)) as [number, number, number]);
      if (at) put(text, [x0 + at[0] * w + 1.2, y - h + at[1] * h], 3.5);
    };
    const lines = s.done.map((x) => x && splitLine(x.route, 0.05));
    // 여러 가닥의 배선: 끝의 이름과 갈라지는 데, 줄의 번호는 줄의 가운데에
    if (s.net) {
      s.net.done.knots.forEach((k, i) => { const on = k.at[0] && lines[k.at[0].line]; if (on) mark(knotName(s.net!.said, i, tr), alongLine(on, k.at[0]!.s)); });
      lines.forEach((l, i) => l && mark(String(i + 1), alongLine(l, l.s[l.s.length - 1]! / 2)));
    } else s.done.forEach((x, i) => {
      // 줄마다의 번호: 첫 끝 곁에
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
      const bundle = bundleOf(s.net?.done ?? null, i);
      return [String(i + 1), titleOf(s, i, tr), bundle ? (bundle.od === null ? '—' : num(t.upNum(bundle.od))) : r.od === null ? blank : num(t.n(r.od)), v ? (v.cut === null ? '—' : num(t.upNum(v.cut))) : '—', fmtCount(r.many), v ? num(t.upNum(v.long)) : '—', v ? (Number.isFinite(v.tight.r) ? num(t.downNum(v.tight.r)) : tr('곧음')) : '—', v?.near ? clean(s.name(v.near.body)) : '—', v?.near ? num(Math.max(0, t.downNum(v.near.gap))) : '—'];
    }),
  );
  if (!got.every((v) => v?.shared)) para(tr(CUT_NOTE));
  if (runs.some((r) => !r.leads?.[0] || !r.leads?.[1])) para(tr(LEAD_NOTE));
  y -= 2;
  runs.forEach((r, i) => {
    const v = got[i];
    // 머리글이 쪽의 끝에 홀로 남지 않게
    if (y - 16 < area.y) turn();
    para(`${i + 1}. ${titleOf(s, i, tr)}`, 3, 5.4);
    if (!v) return para(why(s, i, t, tr));
    para(`${v.bad.length ? '! ' : ''}${tr(headText(v))}`);
    if (v.shared) para(tr(bundleOf(s.net?.done ?? null, i) ? '여러 가닥의 묶음' : '다른 줄에서 갈라져 나온 가지'));
    for (const x of v.bad) para(`! ${toldText(x, t, tr)}`);
    for (const x of v.blank) para(tr(x));
    if (v.bent && v.cut !== null) para(`! ${tr(BENT_NOTE)}`);
    const given = (name: string, x: string | null): string => `${tr(name)} ${x ?? blank}`;
    para([given(NAME.gripA, r.grips[0] === null ? null : t.near(r.grips[0])), given(NAME.gripB, r.grips[1] === null ? null : t.near(r.grips[1])), ...[r.leads?.[0], r.leads?.[1]].flatMap((x, k) => (x ? [`${tr(k ? NAME.leadB : NAME.leadA)} ${t.near(x)}`] : [])), given(NAME.spare, r.spare === null ? null : `${f.num(r.spare, 3)}%`), given(NAME.bend, r.bend === null ? null : `${t.near(r.bend)}, ${tr(BY[r.by])}`), given(NAME.room, r.room === null ? null : t.near(r.room)), `${tr(v.tight.mid ? '가장 작은 반지름(가운데 줄)' : '가장 작은 반지름(굽은 안쪽)')} ${tr(radiusText(v.tight.r, t))}`].join(' · '));
    para(`${tr('첫 끝')}: ${endText(s, i, 0, t, tr)} · ${tr('뒤 끝')}: ${endText(s, i, 1, t, tr)}`);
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
  if (s.net) {
    const { said: x, spare } = s.net;
    const cells = (rows: readonly (string | number)[][], pick: readonly number[], whole: readonly number[] = []): string[][] => rows.slice(1).map((r) => pick.map((k) => { const c = r[k]!; return typeof c === 'number' ? (whole.includes(k) ? fmtCount(c) : num(c)) : c || '—'; }));
    if (y - 40 < area.y) turn();
    y -= 2;
    para(tr('여러 가닥의 배선'), 3.5, 5.8);
    para(`${x.lost || x.bent || x.cramped ? '! ' : ''}${tr(netHead(x))}`);
    for (const q of x.blank) para(tr(q));
    for (const q of x.twins) para(`${tr('이름이 같은 가닥이 있습니다. 따로 세었습니다:')} ${clean(q.name)} ×${fmtCount(q.many)}`);
    para(`${tr('가닥의 여유')} ${spare === null ? blank : `${f.num(spare, 3)}%`}`);
    y -= 2;
    table([[tr('가닥'), 24], [tr('첫 끝'), 18], [tr('뒤 끝'), 18], [`${tr(NAME.od)}${u}`, 15, true], [`${tr('자를 길이')}${u}`, 21, true], [`${tr('지나는 길의 길이')}${u}`, 21, true], [tr('지나는 길'), 0]], cells(wireRows(s, f, tr), [0, 1, 2, 3, 5, 6, 7]));
    for (const w of x.wires) if (w.why) para(`! ${wireName(w, tr)}: ${tr(w.why)}${w.tag ? ` ${clean(w.tag)}` : ''}`);
    for (const w of x.wires) for (const k of w.kinks) for (const q of kinkSaid(k, t)) para(`${q.bad ? '! ' : ''}${wireName(w, tr)}: ${k.knots.map((c) => knotName(x, c, tr)).join(' → ')} · ${tr(q.text)}`);
    if (x.wires.some((w) => w.cut !== null)) para(tr(WIRE_CUT_NOTE));
    y -= 2;
    table([['No.', 8, true], [tr('줄'), 20], [tr('묶음의 토막'), 30], [`${tr('길이')}${u}`, 15, true], [tr('가닥 수'), 12, true], [`${tr('들어가는 지름')}${u}`, 18, true], [`${tr('이보다 작을 수는 없는 지름')}${u}`, 22, true], [tr('지나는 가닥'), 0]], cells(partRows(s, f, tr), [0, 1, 2, 3, 4, 5, 6, 8], [0, 4]));
    for (const p of x.parts) {
      const told = [...(p.tight ? [`${tr('묶음의 굽은 안쪽 반지름')} ${t.down(p.inner!)} < ${tr('굽힘 반지름')} ${t.near(p.need!)}`] : []), ...p.why.map(tr)];
      if (told.length) para(`! ${p.no}: ${told.join(' · ')}`);
    }
    y -= 2;
    table([[tr('끝의 이름'), 24], [tr('부품'), 46], [tr('가닥 수'), 14, true], [tr('모이는 가닥'), 0]], cells(termRows(s, tr), [0, 1, 2, 3], [2]));
    for (const q of NET_LIMITS) para(tr(q));
    y -= 2;
  }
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
      for (const q of v?.spans ?? []) if (!q.fixed) {
        const w = q.got.twist && twistText(q, f);
        para(`${tr(`구간 ${fmtCount(q.no)}`)}: ${w ? [`${tr('가장 많이 꼬이는 각')} ${w.most}${q.got.twist!.v > 1e-6 ? ` · ${pose(q.got.twist!.s)}` : ''}`, ...(w.perM ? [`${tr('길이 1 m에')} ${w.perM}`] : []), ...(q.got.twist!.hidden ? [tr(TWIST_HIDDEN)] : [])].join(' · ') : tr(TWIST_LOST)}`);
      }
    });
    if (ride.list.some((v) => v?.cut)) para(tr(RIDE_CUT_NOTE));
    for (const x of RIDE_LIMITS) para(tr(x));
    y -= 2;
  } else para(tr(STILL_ONLY));
  for (const x of HOSE_LIMITS) para(tr(x));
  pages.forEach((p, i) => numberSheet(p, paper, i + 1, pages.length));
  return { text: pdfFile(pages, title, type.fonts, undefined, shot ? [shot] : []), type: 'application/pdf', tail: '-hoses.pdf', notes: said(s, `호스와 케이블을 PDF로 저장했습니다: 줄 ${fmtCount(runs.length)}개, 모두 ${fmtCount(pages.length)}쪽.`) };
}
