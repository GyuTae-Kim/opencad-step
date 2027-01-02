/**
 * 이어 움직이기의 파일(620차 — 저장할 때 받는 조각): A4 세로의 PDF(답 · 걸리는 부품 · 가까워지는 부품 · 고른 이음 · 처음과 끝의 그림 · 부품마다 가는 만큼 · 그래프 · 자세의 표), 자세마다 한 줄인 CSV, 자세 · 부품 · 걸리는 데 · 가까워지는 데 · 이음의 장이 든 엑셀. 값과 글은 화면(linkview.ts)과 같고 화면 언어로 적는다
 */
import type { Viewer3d } from 'opencad-viewer3d';
import { translate } from '../../site/i18n-core.mjs';
import { flat } from './bom';
import { type Fmt, screenLanguage } from './display';
import { toCsv } from './export';
import type { FileNote } from './facedxf';
import { fmtCount } from './format';
import { BUMP_LIST, bumpCares, bumpNotes, bumpSays, type Drawn, endWhy, freeOf, freeText, gapNotes, gapNum, gearNotes, goneBy, LINK_LIMITS, narrowText, NEAR_PAST, nearCares, nearSays, placeOf, plotOf, reachText, slidBy, slides, stepsOf, teethText, TIE } from './linkask';
import { paceCares, paceNow, type PaceRow, paceSays, speedText } from './linkpace';
import { type LinkGap, MANY } from './linksweep';
import type { LinkSource } from './linkview';
import { posed } from './moveask';
import { inker } from './nameink';
import type { P2 } from './outline';
import { areaOf, PAPERS } from './paper';
import { type Page, pdfFile } from './pdf';
import { sheetAsk } from './pdfdlg';
import { type Line, Type } from './pdftext';
import { colorOf } from './pinchask';
import { PARTIAL, paperName, partial } from './placed';
import { PLAIN, THIN } from './projectpdf';
import { emptySheet, numberSheet, type SetWords } from './setpaper';
import { type Shot, shoot } from './shot';
import { stepWords } from './stepsay';
import { ENGLISH } from './stepwords';
import { cameraBack, cameraLooking } from './viewhelp';
import { type Cell, writeXlsx } from './xlsx';

type File = Omit<FileNote, 'text'> & { text: string | Blob };
type Say = (ko: string) => string;
type V3 = [number, number, number];
const clean = (s: string): string => flat(s.replace(/[\u2066-\u2069]/g, '')) || '—';
const nameOf = (s: LinkSource, part: string): string => clean(s.name(part));
/** 링크의 이름: 함께 도는 둥근 핀은 빼고, 붙은 부품이 더 있으면 모두 */
const linkName = (s: LinkSource, link: number): string => s.table.built.parts[link]!.filter((p) => !s.table.built.idle.some((x) => x.part === p)).map((p) => nameOf(s, p)).join(' + ');
/** 화면의 자세(도 · 표시 단위) */
const poseNum = (s: LinkSource, f: Fmt, v: number): number => (s.table.motion.kind === 'turn' ? Number(((v * 180) / Math.PI).toFixed(4)) : Number((v * f.factor).toPrecision(7))) + 0;
const moveText = (s: LinkSource, tr: Say): string => {
  const { motion: m, built } = s.table;
  return `${built.parts[1]!.map((p) => nameOf(s, p)).join(' + ')} · ${tr(m.kind === 'turn' ? '돌리기' : '밀기')} · ${clean(tr(m.axis))} · ${s.pose(m.lo)} ~ ${s.pose(m.hi)}`;
};
/** 고른 이음 한 줄씩 */
const tieRows = (s: LinkSource, f: Fmt, tr: Say): { no: number; kind: string; parts: string; gap: number | null }[] => s.table.ties.map((t, i) => ({ no: i + 1, kind: `${tr(TIE[t.kind])}${t.teeth ? ` ${tr(teethText(t, f))}` : ''}`, parts: t.parts.map((p) => nameOf(s, p)).join(' ↔ '), gap: t.gap > 0 ? Number((t.gap * f.factor).toPrecision(4)) : null }));
/** 걸리는 데의 줄들: 어디서 무엇이 걸리는지와, 본 것 · 보지 않은 것. bad는 그대로 믿으면 안 되는 것 */
const bumpLines = (s: LinkSource, f: Fmt, tr: Say): { says: string[]; cares: { text: string; bad?: true }[] } => {
  const { bumps: b, path, motion } = s.table;
  if (!b) return { says: [], cares: [{ text: tr(LINK_LIMITS[0]), bad: true }] };
  const free = freeText(b, path, s.pose);
  const narrow = narrowText(b, f);
  const range = [motion.lo, motion.hi] as const;
  const pair = (x: { a: number; b: number } | null): string => (x ? ` · ${pairName(s, x.a)} ↔ ${pairName(s, x.b)}` : '');
  return {
    says: [...bumpSays(b, path, s.pose, range).map((x) => `${tr(x.text)}${pair(x.hit)}`), ...(free ? [tr(free)] : []), ...nearSays(b, s.pose, f, range).map((x) => `${tr(x.text)}${pair(x.gap)}`), ...(narrow ? [tr(narrow)] : [])],
    cares: [...bumpCares(b, f), ...nearCares(b, f, MANY)].map((x) => ({ ...x, text: tr(x.text) })),
  };
};
/** 가까워지는 것마다 한 줄(머리 줄 포함): 틈 · 자세 · 두 부품 · 두 자리 · 덧말. 걸린 뒤의 것은 덧말에 그렇게 적는다 */
function gapRows(s: LinkSource, f: Fmt, tr: Say): (string | number)[][] {
  const near = s.table.bumps?.all ? s.table.bumps.hits.near : undefined;
  // 실제로 갈 수 있는 데의 것부터
  const list = near ? [false, true].flatMap((past) => [...near.down, ...near.up].filter((p) => p.past === past).flatMap((p) => p.list.map((x): { x: LinkGap; past: boolean } => ({ x, past })))) : [];
  if (!list.length) return [];
  const u = f.unit ? ` (${f.unit})` : '';
  return [
    [`${tr('가장 가까워지는 틈')}${u}`, `${tr('그 자세')}${s.table.motion.kind === 'turn' ? ' (°)' : u}`, tr('부품'), tr('가까워지는 상대'), ...[1, 2].flatMap((k) => ['X', 'Y', 'Z'].map((c) => `${c}${k}${u}`)), tr('비고')],
    ...list.map(({ x, past }) => [x.hit ? 0 : gapNum(f, x.d), poseNum(s, f, x.s), pairName(s, x.a), pairName(s, x.b), ...x.p.map(coord(f)), ...x.q.map(coord(f)), [...(past ? [NEAR_PAST] : []), ...(x.hit ? [`${s.pose(x.s)}에서 걸립니다`] : []), ...gapNotes(x, s.pose, f)].map(tr).join('; ')]),
  ];
}
const pairName = (s: LinkSource, k: number): string => clean(s.body(s.table.bumps!.sent.ids[k]!));
/** 좌표 하나를 표시 단위로 */
const coord = (f: Fmt) => (v: number): number => Number((v * f.factor).toPrecision(7)) + 0;
/** 걸리는 것마다 한 줄(머리 줄 포함). 없으면 빈 목록 */
function bumpRows(s: LinkSource, f: Fmt, tr: Say): (string | number)[][] {
  const b = s.table.bumps;
  const list = b ? [...b.hits.down].reverse().concat(b.hits.up) : [];
  if (!list.length) return [];
  const u = f.unit ? ` (${f.unit})` : '';
  return [
    [`${tr('처음 걸리는 자세')}${s.table.motion.kind === 'turn' ? ' (°)' : u}`, tr('부품'), tr('맞닿는 부품'), `X${u}`, `Y${u}`, `Z${u}`, tr('비고')],
    ...list.map((x) => [poseNum(s, f, x.s), pairName(s, x.a), pairName(s, x.b), ...x.at.map(coord(f)), bumpNotes(b!, x).map(tr).join('; ')]),
  ];
}
/** 답의 줄들: 갈 수 있는 데와 까닭 */
const answers = (s: LinkSource, tr: Say): string[] => {
  const { path, motion, built } = s.table;
  const side = [...(motion.hi > 0 ? [path.up] : []), ...(motion.lo < 0 ? [path.down] : [])];
  return reachText(path, s.pose, [motion.lo, motion.hi]).map((q, i) => { const why = endWhy(side[i]!, built.from); return `${tr(q)}${why ? `. ${tr(why)}` : ''}`; });
};
const gearLines = (s: LinkSource, f: Fmt, tr: Say): string[] => gearNotes(s.table.built, f).map((x) => `${x.no === null ? '' : `${tr(`맞물림 ${x.no}`)}: `}${tr(x.text)}`);
const idleTexts = (s: LinkSource, tr: Say): string[] => (s.table.built.idle.length ? [`${tr('제 축으로만 도는 핀은 끼워진 부품과 함께 움직이는 것으로 봅니다:')} ${s.table.built.idle.map((x) => `${nameOf(s, x.part)} → ${nameOf(s, x.by)}`).join(' · ')}`] : []);

/** 자세마다 한 줄: 부품마다 돈 각과 가운데가 간 거리, 고른 점마다 간 거리와 자리 */
export function linkRows(s: LinkSource, f: Fmt, tr: Say): (string | number)[][] {
  const { table: t } = s;
  const { built, path } = t;
  const u = f.unit ? ` (${f.unit})` : '';
  const n = (v: number): number => Number((v * f.factor).toPrecision(7)) + 0;
  const turn = t.motion.kind === 'turn';
  /** 돌지 않는 부품의 칸은 간 거리다 */
  const links = t.went.map((w) => ({ i: w.link, flat: slides(w) }));
  const steps = stepsOf(path, turn ? 180 / Math.PI : f.factor);
  const at = (x: Drawn, v: number): V3 => posed(placeOf(built, path.at(v), x.trail.link), x.trail.p);
  /** 빠르기의 칸: 걸리는 자세를 지난 데는 비운다 */
  const fast = (x: PaceRow, v: number): string | number => {
    const [lo, hi] = t.pace!.range;
    if (v < lo - 1e-9 * (hi - lo) || v > hi + 1e-9 * (hi - lo)) return '';
    const got = paceNow(built, path, t.pace!, x, x.trail === undefined ? undefined : t.drawn[x.trail]!.trail.p, t.pace!.per, v);
    return got === null ? tr('끝없이 커짐') : speedNum(x, got, f);
  };
  return [
    [turn ? `${tr('끈 각')} (°)` : `${tr('끈 길이')}${u}`, ...links.map(({ i, flat }) => `${linkName(s, i)}: ${flat ? `${tr('처음에서 간 거리')}${u}` : `${tr('돈 각')} (°)`}`), ...t.drawn.flatMap((x, i) => [`P${i + 1} ${clean(x.trail.name)}: ${tr('처음에서 간 거리')}${u}`, ...['X', 'Y', 'Z'].map((c) => `P${i + 1} ${c}${u}`)]), ...(t.pace?.rows ?? []).map((x) => `${paceName(s, x)}: ${tr('빠르기')} (${speedUnit(x, f, tr)})`)],
    ...steps.map((v) => [poseNum(s, f, v), ...links.map(({ i, flat }) => (flat ? n(slidBy(built, path, i, v)) : Number(((path.at(v)[i]!.t * 180) / Math.PI).toFixed(4)) + 0)), ...t.drawn.flatMap((x) => [n(goneBy(built, path, x.trail, v)), ...at(x, v).map(n)]), ...(t.pace?.rows ?? []).map((x) => fast(x, v))]),
  ];
}
const paceName = (s: LinkSource, x: PaceRow): string => (x.trail === undefined ? linkName(s, x.link) : `P${x.trail + 1} ${clean(s.table.drawn[x.trail]!.trail.name)}`);
const speedUnit = (x: PaceRow, f: Fmt, tr: Say): string => (x.kind === 'turn' ? tr('바퀴/분') : `${f.unit}/s`);
const speedNum = (x: PaceRow, v: number, f: Fmt): number => Number((x.kind === 'turn' ? v : v * f.factor).toPrecision(6)) + 0;
/** 끄는 빠르기의 한 줄과, 부품마다 가장 빠를 때(머리 줄 포함). 넣지 않았으면 빈 목록 */
const paceHead = (s: LinkSource, f: Fmt, tr: Say): string => {
  const { pace, motion: { kind } } = s.table;
  return `${tr('끄는 빠르기')}: ${tr(speedText(kind === 'turn' ? 'turn' : 'line', kind === 'turn' ? (pace!.per * 60) / (2 * Math.PI) : pace!.per, f))}`;
};
function paceRows(s: LinkSource, f: Fmt, tr: Say): (string | number)[][] {
  const { pace } = s.table;
  if (!pace) return [];
  return [
    [tr('부품'), tr('가장 빠를 때의 빠르기'), tr('단위'), `${tr('그 자세')}${s.table.motion.kind === 'turn' ? ' (°)' : f.unit ? ` (${f.unit})` : ''}`, tr('비고')],
    ...pace.rows.map((x) => [paceName(s, x), x.top ? speedNum(x, x.top.v, f) : '', speedUnit(x, f, tr), x.top && !x.even ? poseNum(s, f, x.top.s) : '', x.top && !x.even ? '' : paceSays(x, s.pose, f).map(tr).join('; ')]),
  ];
}
/** 부품마다 가는 만큼(머리 줄 포함) */
function wentRows(s: LinkSource, f: Fmt, tr: Say): (string | number)[][] {
  const u = f.unit ? ` (${f.unit})` : '';
  const at = s.table.motion.kind === 'turn' ? ' (°)' : u;
  const deg = (v: number): number => Number(((v * 180) / Math.PI).toFixed(4)) + 0;
  const n = (v: number): number => Number((v * f.factor).toPrecision(7)) + 0;
  return [
    [tr('부품'), `${tr('가장 작은 각')} (°)`, `${tr('그 자세')}${at}`, `${tr('가장 큰 각')} (°)`, `${tr('그 자세')}${at}`, `${tr('가운데가 가장 멀리 간 거리')}${u}`, `${tr('그 자세')}${at}`],
    ...s.table.went.map((w) => [linkName(s, w.link), deg(w.low.v), poseNum(s, f, w.low.s), deg(w.high.v), poseNum(s, f, w.high.s), n(w.far.v), poseNum(s, f, w.far.s)]),
    ...s.table.drawn.map((x, i) => [`P${i + 1} ${clean(x.trail.name)}: ${tr('지나온 길이')} ${f.len(x.long)}`, '', '', '', '', n(x.far.v), poseNum(s, f, x.far.s)]),
  ];
}

const DASH: readonly number[][] = [[], [2, 1], [0.7, 0.7], [3, 1, 0.7, 1], [3.5, 1.4], [1.4, 0.7]];
/** 종이 mm: 제목, 그림의 가장 큰 높이 */
const [BIG, TALL] = [4.5, 46];
export function linkPdf(s: LinkSource, f: Fmt, viewer: Viewer3d | null, photo: (v: Viewer3d) => Shot | null = shoot): File {
  const { d, table: t } = s;
  const { path } = t;
  let pen: ReturnType<typeof inker> | null = null;
  try {
    pen = inker();
  } catch {
    // 캔버스를 쓸 수 없으면 글자의 유니코드 번호로 적힌다
  }
  const type = new Type(pen);
  const own = screenLanguage();
  const said = stepWords(own);
  // 글자를 그리지 못하게 막는 브라우저에서는 말이 모두 유니코드 번호가 된다: 영어로
  const lang = !said || type.knows(Object.values(said).join('')) ? own : 'en';
  const tr: Say = (ko) => translate(ko, lang);
  const say: SetWords = { say: (lang === own && said) || ENGLISH, material: '', mass: '' };
  const paper = PAPERS.find((p) => p.key === 'A4P')!;
  const area = areaOf(paper);
  const file = flat(paperName(d));
  const title = `${tr('이어 움직이기')} — ${file}`;
  const head = { file, date: sheetAsk({ paper: '', scale: 0 }, d.name).date, unit: f.unit };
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
  const name = (ko: string, room = 24, unit = ''): void => {
    if (y - room < area.y) turn();
    put(`${tr(ko)}${unit ? ` (${unit})` : ''}`, [area.x, (y -= 7)], 3);
    y -= 1.5;
  };
  /** 표: 폭이 0인 칸들이 남은 폭을 나눈다 */
  const table = (rows: readonly (readonly string[])[], wide: readonly number[], left = 1): void => {
    const spare = (area.w - wide.reduce((n, w) => n + w, 0)) / Math.max(1, wide.filter((w) => !w).length);
    const edges = wide.reduce<number[]>((e, w) => [...e, e[e.length - 1]! + (w || spare)], [area.x]);
    const line = (r: readonly string[], h: number): void => {
      const cells = r.map((q, i) => type.fold(q, h, edges[i + 1]! - edges[i]! - 2));
      const tall = cells.reduce((m, l) => Math.max(m, l.length), 1) * 3.8 + 1.6;
      if (y - tall < area.y) { turn(); if (r !== rows[0]) line(rows[0]!, 2.1); }
      cells.forEach((l, i) => l.forEach((q, n) => put(q, i < left ? [edges[i]! + 1, y - 3.4 - n * 3.8] : [edges[i + 1]! - 1, y - 3.4 - n * 3.8], h, { most: edges[i + 1]! - edges[i]! - 2, right: i >= left })));
      y -= tall;
      page.line([area.x, y], [area.x + area.w, y]);
    };
    rows.forEach((r, i) => line(r, i ? PLAIN : 2.1));
  };
  turn();
  y -= 1;
  for (const x of answers(s, tr)) para(x, 3.3, 5.2);
  const bumps = bumpLines(s, f, tr);
  for (const x of bumps.says) para(x, 3.3, 5.2);
  para(`${tr('끄는 부품')}: ${moveText(s, tr)}`);
  para(`${tr('가만히 있는 부품')}: ${t.built.parts[0]!.map((p) => nameOf(s, p)).join(', ')}`);
  for (const x of idleTexts(s, tr)) para(x);
  if (partial(d)) para(`! ${tr(PARTIAL)}`, 3, 5);
  for (const x of bumps.cares) para(x.bad ? `! ${x.text}` : x.text, ...(x.bad ? ([3, 5] as const) : []));
  for (const x of LINK_LIMITS.slice(1)) para(tr(x));
  // 처음 · 조립된 자리 · 끝의 모습
  // 걸리는 쪽은 걸리기 시작하는 자세까지다
  const ends = freeOf(t.bumps, path);
  const poses = [...new Set([ends[0], 0, ends[1]])];
  const drawn: Shot[] = [];
  if (viewer && s.dress) {
    try {
      const wide = (area.w - 4 * (poses.length - 1)) / poses.length;
      // 세 자세가 모두 드는 데를 같은 눈으로
      const was = viewer.getCamera();
      const fit = s.bounds?.(poses);
      if (fit) viewer.setCamera(cameraLooking(was, cameraBack(was), fit, viewer.canvas.clientWidth / Math.max(1, viewer.canvas.clientHeight)));
      const shots = poses.map((v) => { s.dress!(v); return photo(viewer); });
      viewer.setCamera(was);
      const by = shots.map((q) => (q ? Math.min(wide / q.w, TALL / q.h) : 0));
      const high = shots.reduce((m, q, i) => Math.max(m, q ? q.h * by[i]! : 0), 0);
      if (high) {
        if (y - high - 8 < area.y) turn();
        y -= 3;
        shots.forEach((q, i) => {
          const x = area.x + i * (wide + 4);
          if (q) page.picture(drawn.push(q) - 1, [x + (wide - q.w * by[i]!) / 2, y - high], q.w * by[i]!, q.h * by[i]!);
          put(`${s.pose(poses[i]!)}${poses[i] ? '' : ` · ${tr('조립된 자리')}`}`, [x, y - high - 4], PLAIN, { most: wide });
        });
        y -= high + 5;
      }
    } finally {
      s.dress(null);
    }
  }
  const hits = bumpRows(s, f, tr);
  if (hits.length) {
    name('걸리는 부품');
    table(hits.map((r, i) => [...r.slice(0, 3), r[6]!].map((v) => (typeof v === 'number' && i ? f.num(v, 3) : String(v)))), [30, 0, 0, 44], 4);
    y -= 1;
    para(tr(BUMP_LIST), 2.1, 3.8);
  }
  const gaps = gapRows(s, f, tr);
  if (gaps.length) {
    name('가까워지는 부품');
    table(gaps.map((r, i) => [...r.slice(0, 4), r[10]!].map((v) => (typeof v === 'number' && i ? f.num(v, 3) : String(v)))), [24, 22, 0, 0, 62], 5);
  }
  name('고른 이음');
  table([['No.', tr('종류'), tr('부품'), `${tr('지름의 틈')}${f.unit ? ` (${f.unit})` : ''}`], ...tieRows(s, f, tr).map((r) => [String(r.no), r.kind, r.parts, r.gap === null ? '—' : f.num(r.gap, 4)])], [9, 42, 0, 26], 3);
  const gears = gearLines(s, f, tr);
  if (gears.length) y -= 1;
  for (const x of gears) para(x, 2.1, 3.8);
  name('부품마다 가는 만큼');
  const went = wentRows(s, f, tr);
  table(went.map((r, i) => r.map((v) => (typeof v === 'number' ? f.num(v, 3) : i && v === '' ? '' : v))), [0, 20, 20, 20, 20, 28, 20]);
  /** 꺾은선 그래프: 줄마다 색과 끝의 이름 */
  const graph = (ko: string, unit: string, rows: number[][], names: string[], at: readonly number[] = t.at): void => {
    const [W, H, L] = [area.w - 62, 44, 14];
    const k = t.motion.kind === 'turn' ? 180 / Math.PI : f.factor;
    name(ko, H + 22, unit);
    const p = plotOf(at.map((v) => v * k), rows, W, H, (v) => f.num(v, 4), [14, 9]);
    const [x0, top] = [area.x + L, y - 2];
    const to = ([x, q]: readonly [number, number]): P2 => [x0 + x, top - q];
    for (const q of p.y) { page.pen(THIN, [], 0, 0.82); page.line(to([0, q.at]), to([W, q.at])); page.pen(THIN); put(q.text, [x0 - 1.5, top - q.at - 0.8], 2, { right: true }); }
    for (const q of p.x) { page.pen(THIN, [], 0, 0.82); page.line(to([q.at, 0]), to([q.at, H])); page.pen(THIN); put(q.text, [x0 + q.at - 2, top - H - 3.2], 2); }
    p.lines.forEach((l, i) => {
      const c = colorOf(i).slice(0, 3) as V3;
      // 흑백으로 찍어도 갈리게 끊는 꼴도 다르다
      page.pen(0.35, DASH[i % DASH.length]!, 0, c);
      page.stroke(l.slice(1).map((q, n) => ({ kind: 'line' as const, a: to(l[n]!), b: to(q) })));
      page.line([x0 + W + 4, top - 3 - i * 4.4], [x0 + W + 10, top - 3 - i * 4.4]);
      page.pen(THIN);
      put(names[i]!, [x0 + W + 11.5, top - 3.8 - i * 4.4], 2.1, { most: 34 });
    });
    y = top - Math.max(H + 5, 4.4 * rows.length + 3);
    put(t.motion.kind === 'turn' ? `${tr('끈 각')} (°)` : `${tr('끈 길이')}${f.unit ? ` (${f.unit})` : ''}`, [x0, (y -= 2)], 2);
  };
  graph('도는 각', '°', t.went.map((w) => t.at.map((v) => (path.at(v)[w.link]!.t * 180) / Math.PI)), t.went.map((w) => linkName(s, w.link)));
  if (t.drawn.length) graph('처음에서 간 거리', f.unit, t.drawn.map((x) => x.line.map((p) => Math.hypot(...p.map((c, k) => c - x.trail.p[k]!)) * f.factor)), t.drawn.map((x, i) => `P${i + 1} ${clean(x.trail.name)}`));
  const paces = paceRows(s, f, tr);
  if (t.pace) {
    const { pace } = t;
    name('부품마다의 빠르기', 34);
    para(paceHead(s, f, tr), 3, 5);
    y -= 1;
    table(paces.map((r, i) => r.map((v) => (typeof v === 'number' && i ? f.num(v, 3) : String(v)))), [0, 34, 18, 22, 62], 1);
    y -= 1;
    for (const x of paceCares(pace)) para(tr(x), 2.1, 3.8);
    for (const [title, kind, spots] of [['도는 빠르기(바퀴/분)', 'turn', false], ['나란히 움직이는 빠르기', 'line', false], ['고른 점의 빠르기', 'line', true]] as const) {
      const list = pace.rows.filter((x) => x.kind === kind && (x.trail !== undefined) === spots);
      if (list.length) graph(title, kind === 'turn' ? '' : `${f.unit}/s`, list.map((x) => x.line.map((v) => (kind === 'turn' ? v : v * f.factor))), list.map((x) => paceName(s, x)), pace.at);
    }
  }
  // 자세의 표: 칸이 많으면 나눠서
  const rows = linkRows(s, f, tr);
  const many = 7;
  for (let c = 1; c < rows[0]!.length; c += many) {
    name('자세의 표');
    table(rows.map((r) => [r[0]!, ...r.slice(c, c + many)].map((v) => (typeof v === 'number' ? f.num(v, 3) : v))), [24, ...rows[0]!.slice(c, c + many).map(() => 0)], 0);
  }
  pages.forEach((p, i) => numberSheet(p, paper, i + 1, pages.length));
  return { text: pdfFile(pages, title, type.fonts, undefined, drawn), type: 'application/pdf', tail: '-linkage.pdf', notes: [`이어 움직이기를 PDF로 저장했습니다: 자세 ${fmtCount(rows.length - 1)}줄, 모두 ${fmtCount(pages.length)}쪽.`, ...(partial(d) ? [PARTIAL] : [])] };
}

export async function linkFile(what: 'pdf' | 'csv' | 'xlsx', s: LinkSource, f: Fmt, viewer: Viewer3d | null): Promise<File> {
  if (what === 'pdf') return linkPdf(s, f, viewer);
  const tr: Say = (ko) => translate(ko, screenLanguage());
  const rows = linkRows(s, f, tr);
  const bumps = bumpLines(s, f, tr);
  const hits = bumpRows(s, f, tr);
  const gaps = gapRows(s, f, tr);
  const paces = paceRows(s, f, tr);
  const notes = [...answers(s, tr), ...bumps.says, ...bumps.cares.map((x) => x.text), ...(hits.length ? [tr(BUMP_LIST)] : []), `${tr('끄는 부품')}: ${moveText(s, tr)}`, `${tr('가만히 있는 부품')}: ${s.table.built.parts[0]!.map((p) => nameOf(s, p)).join(', ')}`, ...idleTexts(s, tr), ...gearLines(s, f, tr), ...(s.table.pace ? [paceHead(s, f, tr), ...paceCares(s.table.pace).map(tr)] : []), ...LINK_LIMITS.slice(1).map(tr)];
  const more = partial(s.d) ? [PARTIAL] : [];
  if (what === 'csv') {
    // 표만 남으면 걸리지 않는다는 말로 읽힌다: 답과 한계를 밑에 적는다
    const text = toCsv([...rows, [], ...(hits.length ? [...hits, []] : []), ...(gaps.length ? [...gaps, []] : []), ...(paces.length ? [...paces, []] : []), ...notes.map((q) => [q])]);
    return { text: `\ufeff${text}`, type: 'text/csv', tail: '-linkage.csv', notes: [`이어 움직이기를 CSV로 저장했습니다: 자세마다 한 줄, 모두 ${fmtCount(rows.length - 1)}줄.`, ...more] };
  }
  const cell = (v: string | number): Cell => (typeof v === 'number' ? { num: String(v), places: Math.min(3, (String(v).split('.')[1] ?? '').length) } : v);
  const bold = (r: readonly (string | number)[]): Cell[] => r.map((q) => ({ text: String(q), bold: true }));
  const went = wentRows(s, f, tr);
  const text = await writeXlsx([
    { name: tr('자세'), rows: [bold(rows[0]!), ...rows.slice(1).map((r) => r.map(cell))], wide: rows[0]!.map((_, i) => (i ? 22 : 14)), head: 1 },
    { name: tr('부품'), rows: [bold(went[0]!), ...went.slice(1).map((r) => r.map(cell))], wide: [36, 18, 16, 18, 16, 26, 16], head: 1 },
    ...(hits.length ? [{ name: tr('걸리는 부품'), rows: [bold(hits[0]!), ...hits.slice(1).map((r) => r.map(cell))], wide: [22, 36, 36, 14, 14, 14, 44], head: 1 }] : []),
    ...(gaps.length ? [{ name: tr('가까워지는 부품'), rows: [bold(gaps[0]!), ...gaps.slice(1).map((r) => r.map(cell))], wide: [24, 18, 36, 36, 14, 14, 14, 14, 14, 14, 60], head: 1 }] : []),
    ...(paces.length ? [{ name: tr('부품마다의 빠르기'), rows: [bold(paces[0]!), ...paces.slice(1).map((r) => r.map(cell))], wide: [36, 26, 12, 16, 50], head: 1 }] : []),
    { name: tr('이음과 답'), rows: [bold(['No.', tr('종류'), tr('부품'), `${tr('지름의 틈')}${f.unit ? ` (${f.unit})` : ''}`]), ...tieRows(s, f, tr).map((r): Cell[] => [{ num: String(r.no) }, r.kind, r.parts, r.gap === null ? '' : cell(r.gap)]), [], ...notes.map((q): Cell[] => [q])], wide: [8, 26, 60, 16], head: 1 },
  ]);
  return { text, type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', tail: '-linkage.xlsx', notes: [`이어 움직이기를 엑셀로 저장했습니다: 자세 ${fmtCount(rows.length - 1)}줄과 부품 · 걸리는 부품 · 가까워지는 부품 · 이음과 답의 장.`, ...more] };
}
