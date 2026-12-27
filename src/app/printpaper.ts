/**
 * 3D 프린트 표의 파일(605차 — 저장할 때 받는 조각): A4 세로의 PDF(지금 보는 그림 · 부품마다의 놓는 쪽 · 찾은 자리), 엑셀(놓는 쪽의 장과 찾은 자리의 장), CSV(놓는 쪽과 찾은 자리마다 한 줄), 고른 자세로 돌린 STL.
 * 값과 글은 화면의 표(printview.ts)와 같고 화면 언어로 적는다. 놓는 쪽의 차례는 앞세운 것의 차례이고, 방향과 XYZ는 지금 보는 자리(보지 않았으면 첫 자리)의 것이다
 */
import type { Viewer3d } from 'opencad-viewer3d';
import type { Mesh3d } from 'opencad-viewer3d/types';
import { translate } from '../../site/i18n-core.mjs';
import { flat } from './bom';
import { type Fmt, screenLanguage } from './display';
import { meshById, type StepDoc } from './doc';
import { meshesToStl, toCsv } from './export';
import type { FileNote } from './facedxf';
import type { FitSide } from './fittable';
import { fmtCount } from './format';
import { spotAt } from './milltable';
import { mmOf } from './millview';
import { inker } from './nameink';
import type { P2 } from './outline';
import { areaOf, PAPERS } from './paper';
import { type Page, pdfFile } from './pdf';
import { sheetAsk } from './pdfdlg';
import { type Bit, type Line, Type } from './pdftext';
import { COLORS } from './moldpaint';
import { paperName } from './placed';
import type { Pose } from './print';
import { footOf, layers, onPlate, poseMatrix, type PrintRow, ranked } from './printtable';
import { AIM, cubic, deskOf, downText, foundBits, type PrintMore, type PrintTable } from './printview';
import { PLAIN, THIN } from './projectpdf';
import { emptySheet, numberSheet, type SetWords } from './setpaper';
import { type Shot, shoot } from './shot';
import { stepWords } from './stepsay';
import { ENGLISH } from './stepwords';
import { type Cell, writeXlsx } from './xlsx';

type V3 = [number, number, number];
type Say = (ko: string) => string;
type File = Omit<FileNote, 'text'> & { text: string | Blob };
const screen: Say = (ko) => translate(ko, screenLanguage());
const noOf = (s: FitSide): string => (s.no === null ? '' : `${s.no}${s.body ? `-${s.body}` : ''}`);
const nameOf = (s: FitSide, tr: Say): string => flat(s.name) || tr('(이름 없음)');
const digits = (v: number, places: number): string => String(Number(v.toFixed(places)) + 0);
const meshOf = (d: StepDoc, x: PrintRow, st: PrintMore): Mesh3d => meshById(d.scene, x.ids[st.at.get(x) ?? 0]!)!;
/** 방향의 글(표를 읽는 프로그램이 부호로 알게 고른 하이픈으로) */
const wayOf = (m: Mesh3d, p: Pose, f: Fmt): string => downText(m, p, f).replace('−', '-');

export async function printFile(what: 'csv' | 'xlsx' | 'pdf' | 'stl', d: StepDoc, t: PrintTable, st: PrintMore, f: Fmt, viewer?: Viewer3d | null, photo?: (v: Viewer3d) => Shot | null): Promise<File> {
  return what === 'csv' ? csvOf(d, t, st, f) : what === 'xlsx' ? xlsxOf(d, t, st, f) : what === 'stl' ? stlOf(d, st, f) : pdfOf(d, t, st, f, viewer ?? null, photo);
}

/** 찾은 자리 하나: 종류 · 크기 · 깊이나 넓이 · 자리(장면 좌표) */
interface Found {
  what: string;
  size: number | null;
  deep?: number;
  area?: number;
  volume?: number;
  at: V3;
  note: string;
}
function foundOf(x: PrintRow, m: Mesh3d): Found[] {
  const mid = (p: V3, q: V3): V3 => spotAt(m, p.map((v, k) => (v + q[k]!) / 2) as V3);
  const wall = (what: string) => (s: (typeof x.r.thin)[number]): Found => ({ what, size: s.d, ...(s.area === undefined ? {} : { area: s.area }), at: mid(s.p, s.q), note: s.sharp ? '두 면이 만나는 날이라 끝에서 0입니다' : '' });
  return [
    ...x.r.thin.map(wall('얇은 벽')), ...x.r.gap.map(wall('좁은 틈')), ...x.r.holes.map((q): Found => ({ what: '작은 구멍', size: q.d, deep: q.deep, at: spotAt(m, q.at), note: '' })),
    ...x.r.voids.map((v): Found => ({ what: '막힌 빈 속', size: null, volume: v.volume, at: spotAt(m, v.at), note: '' })),
  ];
}
/** 무게중심의 글 */
const standOf = (p: Pose, f: Fmt, tr: Say): string => (p.touch > 0 ? (p.stand > 0 ? f.lenNum(p.stand) : `${tr('밖')} ${f.lenNum(0 - p.stand)}`) : '');
/** 판에 드는지와 몇 개인지 */
function plateOf(p: Pose, m: Mesh3d, k: ReturnType<typeof deskOf>): number | string {
  const q = onPlate(footOf(m, p), k);
  return !q ? '' : q.tall ? '판보다 높음' : q.fits ? q.many : '판에 들지 않음';
}
/** 넣은 조건의 글 */
function askedOf(d: StepDoc, t: PrintTable, st: PrintMore, f: Fmt, tr: Say): string[] {
  const k = deskOf(d);
  const mm = mmOf(d);
  const len = (v: number): string => f.len(v / mm);
  const { asked: a } = t;
  return [
    `${tr('받침 없이 되는 각')} ${f.num(a.angle, 1)}°`, `${tr('층의 두께')} ${f.len(k.layer)}`, ...(a.span === null ? [] : [`${tr('건널 수 있는 다리')} ${len(a.span)}`]), ...(a.thin === null ? [] : [`${tr('가장 얇은 벽')} ${len(a.thin)}`]),
    ...(a.gap === null ? [] : [`${tr('가장 좁은 틈')} ${len(a.gap)}`]), ...(a.hole === null ? [] : [`${tr('가장 작은 구멍')} ${len(a.hole)}`]), ...(k.w === null || k.d === null ? [] : [`${tr('출력판')} ${[k.w, k.d, ...(k.h === null ? [] : [k.h])].map((v) => f.lenNum(v)).join(' × ')}${f.unit ? ` ${f.unit}` : ''}`]), ...(k.w === null || k.d === null || !k.gap ? [] : [`${tr('부품 사이')} ${len(k.gap)}`]),
    `${tr('앞세운 것')}: ${tr(AIM[st.aim])}`,
  ];
}

function csvOf(d: StepDoc, t: PrintTable, st: PrintMore, f: Fmt): File {
  const tr = screen;
  const u = f.unit ? ` (${f.unit})` : '';
  const [u2, u3] = f.unit ? [` (${f.unit}²)`, ` (${f.unit}³)`] : ['', ''];
  const n = (v: number, pow = 1): number => Number((v * f.factor ** pow).toPrecision(7));
  const k = deskOf(d);
  const rows: (string | number)[][] = [[tr('번호'), tr('이름'), tr('개수'), tr('종류'), tr('아래로 놓는 쪽'), `${tr('닿는 넓이')}${u2}`, `${tr('받침이 드는 넓이')}${u2}`, `${tr('받침의 부피')}${u3}`, `${tr('다리의 넓이')}${u2}`, `${tr('가장 긴 다리')}${u}`, `${tr('높이')}${u}`, tr('층의 수'), `${tr('무게중심에서 테두리까지')}${u}`, `${tr('층 계단 평균')}${u}`, tr('한 판에 놓는 수'), `${tr('크기')}${u}`, `X${u}`, `Y${u}`, `Z${u}`, tr('비고')]];
  for (const x of t.rows) {
    const m = meshOf(d, x, st);
    const head = [x.sides.map(noOf).join(', '), x.sides.map((s) => nameOf(s, tr)).join(', '), x.ids.length];
    ranked(x.r.poses, st.aim).forEach((p, i) => {
      const plate = plateOf(p, m, k);
      // +나 −로 시작하는 칸은 표 프로그램이 식으로 읽는다: 화면과 같이 차례를 앞에
      rows.push([...head, tr('놓는 쪽'), `${i + 1} ${wayOf(m, p, f)}`, n(p.touch, 2), n(p.over, 2), n(p.hold, 3), n(p.bridge, 2), n(p.span), n(p.high), layers(p.high, k.layer), p.touch > 0 ? n(p.stand) : '', n(p.stair * k.layer), typeof plate === 'number' ? plate : '', '', '', '', '', [...(p.now ? ['파일의 자세'] : []), ...(typeof plate === 'string' && plate ? [plate] : [])].map(tr).join('; ')]);
    });
    for (const q of foundOf(x, m)) rows.push([...head, tr(q.what), '', '', '', '', '', '', '', '', '', '', '', q.size === null ? '' : n(q.size), ...q.at.map((v) => n(v)), [...(q.deep === undefined ? [] : [`깊이 ${f.len(q.deep)}`]), ...(q.area === undefined ? [] : [`넓이 ${f.area(q.area)}`]), ...(q.volume === undefined ? [] : [`부피 ${cubic(q.volume, f)}`]), ...(q.note ? [q.note] : [])].map(tr).join('; ')]);
  }
  return { text: `\ufeff${toCsv(rows)}`, type: 'text/csv', tail: '-print.csv', notes: [`3D 프린트 표를 CSV로 저장했습니다: 놓는 쪽과 찾은 자리마다 한 줄, 모두 ${fmtCount(rows.length - 1)}줄.`] };
}

async function xlsxOf(d: StepDoc, t: PrintTable, st: PrintMore, f: Fmt): Promise<File> {
  const tr = screen;
  const u = f.unit ? ` (${f.unit})` : '';
  const [u2, u3] = f.unit ? [` (${f.unit}²)`, ` (${f.unit}³)`] : ['', ''];
  const head = (ko: string, tail = ''): Cell => ({ text: `${tr(ko)}${tail}`, bold: true });
  const num = (v: number | null, pow = 1, places = f.places): Cell => (v === null ? '' : { num: digits(v * f.factor ** pow, places + 1), places });
  const count = (v: number): Cell => ({ num: String(v) });
  const who = (x: PrintRow): Cell[] => [x.sides.map(noOf).join(', '), x.sides.map((s) => nameOf(s, tr)).join(', '), count(x.ids.length)];
  const k = deskOf(d);
  const poses: Cell[][] = [
    [head('번호'), head('이름'), head('개수'), head('차례'), head('아래로 놓는 쪽'), head('닿는 넓이', u2), head('받침이 드는 넓이', u2), head('받침의 부피', u3), head('다리의 넓이', u2), head('가장 긴 다리', u), head('높이', u), head('층의 수'), head('무게중심에서 테두리까지', u), head('층 계단 평균', u), head('한 판에 놓는 수'), head('비고')],
    ...t.rows.flatMap((x) => {
      const m = meshOf(d, x, st);
      return ranked(x.r.poses, st.aim).map((p, i): Cell[] => {
        const plate = plateOf(p, m, k);
        return [...who(x), count(i + 1), wayOf(m, p, f), num(p.touch, 2, 1), num(p.over, 2, 1), num(p.hold, 3, 0), num(p.bridge, 2, 1), num(p.span), num(p.high), count(layers(p.high, k.layer)), num(p.touch > 0 ? p.stand : null), num(p.stair * k.layer, 1, 4), typeof plate === 'number' ? count(plate) : '', [...(p.now ? ['파일의 자세'] : []), ...(typeof plate === 'string' && plate ? [plate] : [])].map(tr).join('; ')];
      });
    }),
  ];
  const found: Cell[][] = [
    [head('번호'), head('이름'), head('개수'), head('종류'), head('크기', u), head('깊이', u), head('넓이', u2), head('부피', u3), head('X', u), head('Y', u), head('Z', u), head('비고')],
    ...t.rows.flatMap((x) => foundOf(x, meshOf(d, x, st)).map((q): Cell[] => [...who(x), tr(q.what), num(q.size), num(q.deep ?? null), num(q.area ?? null, 2, 1), num(q.volume ?? null, 3, 0), ...q.at.map((v) => num(v)), q.note && tr(q.note)])),
  ];
  const text = await writeXlsx([
    { name: tr('놓는 쪽').slice(0, 31), rows: poses, wide: [8, 28, 8, 7, 18, 13, 13, 13, 12, 11, 10, 9, 14, 11, 11, 24], head: 1 },
    { name: tr('찾은 자리').slice(0, 31), rows: found, wide: [8, 28, 8, 16, 10, 10, 11, 12, 11, 11, 11, 36], head: 1 },
  ]);
  return { text, type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', tail: '-print.xlsx', notes: [`3D 프린트 표를 엑셀 파일로 저장했습니다: 놓는 쪽 ${fmtCount(poses.length - 1)}줄, 찾은 자리 ${fmtCount(found.length - 1)}줄은 둘째 장입니다.`] };
}

/** 고른 자세로 돌린 부품 하나: 바닥이 z = 0, 가운데가 원점, 판을 넣었으면 판에 맞게 돌린 각까지 */
function stlOf(d: StepDoc, st: PrintMore, f: Fmt): File {
  const x = st.open!;
  const p = st.pose!;
  const m = meshOf(d, x, st);
  const plate = onPlate(footOf(m, p), deskOf(d));
  const units = d.scene.units;
  const buf = meshesToStl([{ ...m, matrix: Float64Array.from(poseMatrix(m, p, plate?.fits ? plate.turn : 0)) }], `OpenCAD STEP viewer (${units ?? 'mm'})`);
  return { text: new Blob([buf], { type: 'model/stl' }), type: 'model/stl', tail: '-print.stl', notes: [`고른 자세의 부품을 STL로 저장했습니다: 높이 ${f.len(p.high)}, 바닥은 Z = 0, 길이의 단위는 ${units ?? 'mm'}.`] };
}

// ───────────────────────── 종이 ─────────────────────────

/** 종이 mm: 제목, 줄 높이, 작은 글, 줄의 위아래 여백, 그림의 가장 큰 높이 */
const [BIG, ROW, SMALL, AIR, TALL] = [4.5, 4.2, 2, 1.1, 100];
/** 머리, 폭(0이면 남는 만큼), 오른쪽에 맞춤 */
type Col = readonly [head: string, wide: number, right?: true];

function pdfOf(d: StepDoc, t: PrintTable, st: PrintMore, f: Fmt, viewer: Viewer3d | null, photo: (v: Viewer3d) => Shot | null = shoot): File {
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
  const title = `${tr('3D 프린트 표')} — ${file}`;
  const pages: Page[] = [];
  let page!: Page;
  let y = 0;
  const put = (text: string | readonly Bit[] | Line, at: P2, h: number, { most = Infinity, right = false, tint = 0 } = {}): void => {
    type.draw(page, typeof text === 'object' && 'units' in text ? text : type.fold(text, h)[0]!, at, h, { most, right, tint });
    page.pen(THIN);
  };
  const turn = (): void => {
    page = emptySheet(paper, head, type, say);
    pages.push(page);
    y = a.y + a.h - BIG;
    put(title, [a.x, y], BIG, { most: a.w });
    y -= 3;
  };
  const para = (s: string | Bit[], h: number, step: number): void => {
    for (const l of type.fold(s, h, a.w)) {
      if (y - step < a.y) turn();
      put(l, [a.x, (y -= step)], h);
    }
  };
  turn();
  const k = deskOf(d);
  const key: Bit[] = ([['down', '바닥에 닿는 데'], ['hook', '받침이 드는 데'], ['lack', '다리']] as const).flatMap(([c, ko], i): Bit[] => [...(i ? ['   '] : []), { rgb: COLORS[c].slice(0, 3) as [number, number, number] }, ` ${tr(ko)}`]);
  para(tr(`놓는 쪽을 잰 부품 ${fmtCount(t.rows.length)}종`), PLAIN, 4.6);
  para(askedOf(d, t, st, f, tr).join(' · '), PLAIN, 4.6);
  if (st.pose) para(key, PLAIN, 4.6);
  para(tr('받침의 부피는 받침이 드는 면에서 곧장 아래로 부품이나 바닥을 만나는 데까지를 꽉 채운 것입니다. 받침을 성기게 채우는 몫과 층마다의 재료, 늘어지거나 휘는 것은 보지 않습니다.'), PLAIN, 4.6);
  para(tr('다리는 받치는 두 벽 사이의 평평한 천장입니다. 한 판에 놓는 수는 부품의 가로와 세로로 줄지어 놓은 어림입니다. 앱은 잰 값만 말하고 뽑히는지는 말하지 않습니다.'), PLAIN, 4.6);
  y -= 3;
  const shot = viewer && photo(viewer);
  if (shot) {
    const by = Math.min(a.w / shot.w, TALL / shot.h);
    const [pw, ph] = [shot.w * by, shot.h * by];
    page.picture(0, [a.x + (a.w - pw) / 2, y - ph], pw, ph);
    y -= ph + 4;
  }

  /** 표 하나. 머리의 낱말이 가운데서 끊기지 않게 폭을 넓히고, 쪽이 넘어가면 머리를 다시 적는다 */
  const table = (cols: readonly Col[], rows: readonly string[][]): void => {
    const need = cols.map(([text, most]) => most && Math.max(most, ...text.split(' ').map((q) => type.wide(q, SMALL) + 1.8)));
    const spare = Math.max(12, a.w - need.reduce((n, v) => n + v, 0));
    const whole = need.reduce((n, v) => n + (v || spare), 0);
    const wide = need.map((v) => ((v || spare) * a.w) / whole);
    const edges = wide.reduce<number[]>((e, v) => [...e, e[e.length - 1]! + v], [a.x]);
    const heads = cols.map(([text], i) => type.fold(text, SMALL, wide[i]! - 1.6));
    const deep = Math.max(...heads.map((l) => l.length)) * 3.2 + 2 * AIR;
    const cell = (text: Line, i: number, base: number, h: number): void => put(text, [cols[i]![2] ? edges[i + 1]! - 0.8 : edges[i]! + 0.8, base], h, { right: !!cols[i]![2], most: wide[i]! - 1.6 });
    const top = (): void => {
      page.line([a.x, y], [a.x + a.w, y]);
      heads.forEach((l, i) => l.forEach((q, n) => cell(q, i, y - AIR - SMALL - 0.3 - n * 3.2, SMALL)));
      y -= deep;
      page.pen(0.5);
      page.line([a.x, y], [a.x + a.w, y]);
      page.pen(THIN);
    };
    const lines = rows.map((r) => r.map((s, i) => type.fold(s, PLAIN, wide[i]! - 1.6)));
    const tall = lines.map((r) => Math.max(1, ...r.map((l) => l.length)) * ROW + 2 * AIR);
    if (y - deep - (tall[0] ?? 0) < a.y) turn();
    top();
    lines.forEach((r, j) => {
      if (y - tall[j]! < a.y) {
        turn();
        y -= 2;
        top();
      }
      r.forEach((l, i) => l.forEach((q, n) => cell(q, i, y - AIR - PLAIN - 0.5 - n * ROW, PLAIN)));
      y -= tall[j]!;
      page.line([a.x, y], [a.x + a.w, y]);
    });
    y -= 2.5;
  };
  const u = f.unit ? ` (${f.unit})` : '';
  const [u2, u3] = f.unit ? [` (${f.unit}²)`, ` (${f.unit}³)`] : ['', ''];
  const plated = k.w !== null && k.d !== null;
  const ways: Col[] = [['No.', 7, true], [tr('아래로 놓는 쪽'), 0], [`${tr('닿는 넓이')}${u2}`, 15, true], [`${tr('받침이 드는 넓이')}${u2}`, 15, true], [`${tr('받침의 부피')}${u3}`, 17, true], [`${tr('다리의 넓이')}${u2}`, 14, true], [`${tr('가장 긴 다리')}${u}`, 13, true], [`${tr('높이')}${u}`, 14, true], [tr('층의 수'), 10, true], [`${tr('무게중심에서 테두리까지')}${u}`, 17, true], [`${tr('층 계단 평균')}${u}`, 13, true], ...(plated ? [[tr('한 판에 놓는 수'), 13, true] as Col] : [])];
  let lines = 0;
  for (const x of t.rows) {
    const m = meshOf(d, x, st);
    if (y - 30 < a.y) turn();
    y -= 1.5;
    para(`${x.sides.map((s) => [noOf(s), nameOf(s, tr)].filter(Boolean).join(' ')).join(', ')} ×${fmtCount(x.ids.length)}`, 3, 4.8);
    const found = foundBits(x, t.asked);
    if (found.length) para(found.map(tr).join(' · '), PLAIN, ROW);
    y -= 2;
    const v = (q: number, pow: number, places: number): string => f.num(q * f.factor ** pow, places);
    const poses = ranked(x.r.poses, st.aim);
    lines += poses.length;
    table(ways, poses.map((p, i) => [String(i + 1), `${wayOf(m, p, f)}${p.now ? ` ${tr('(파일의 자세)')}` : ''}`, v(p.touch, 2, 1), v(p.over, 2, 1), v(p.hold, 3, 0), v(p.bridge, 2, 1), p.bridge > 0 ? f.lenNum(p.span) : '', f.lenNum(p.high), fmtCount(layers(p.high, k.layer)), standOf(p, f, tr), v(p.stair * k.layer, 1, 3), ...(plated ? [((q) => (typeof q === 'number' ? fmtCount(q) : tr(q)))(plateOf(p, m, k))] : [])]));
    const spots = foundOf(x, m);
    if (spots.length) table([['No.', 9, true], [tr('찾은 자리'), 0], [`${tr('크기')}${u}`, 18, true], [`${tr('깊이')}${u}`, 18, true], [`${tr('넓이')}${u2}`, 20, true], [`${tr('부피')}${u3}`, 20, true], [`X${u}`, 20, true], [`Y${u}`, 20, true], [`Z${u}`, 20, true]], spots.map((q, i) => [String(i + 1), tr(q.what), q.size === null ? '' : f.lenNum(q.size), q.deep === undefined ? '' : f.lenNum(q.deep), q.area === undefined ? '' : v(q.area, 2, 1), q.volume === undefined ? '' : v(q.volume, 3, 0), ...q.at.map((c) => f.lenNum(c))]));
  }
  pages.forEach((p, i) => numberSheet(p, paper, i + 1, pages.length));
  return { text: pdfFile(pages, title, type.fonts, undefined, shot ? [shot] : []), type: 'application/pdf', tail: '-print.pdf', notes: [`3D 프린트 표를 PDF로 저장했습니다: 부품 ${fmtCount(t.rows.length)}종, 놓는 쪽 ${fmtCount(lines)}줄, 모두 ${fmtCount(pages.length)}쪽.`, ...(shot ? [] : ['3D 그림을 그리지 못해 표만 적었습니다.'])] };
}
