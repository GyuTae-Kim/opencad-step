/**
 * 두께와 구배의 파일(596차 — 저장할 때 받는 조각): CSV는 두께면 자리마다, 구배면 잰 면마다 한 줄. 값과 판정은 화면의 줄과 같고 글은 화면 언어로 적는다.
 * 598차: PDF는 칠한 그림(지금 보는 방향 — shot.ts), 넣은 한계, 색의 뜻, 벗어난 자리의 표. 첫 쪽 표의 번호를 그림에도 놓는다
 */
import type { Viewer3d } from 'opencad-viewer3d';
import { translate } from '../../site/i18n-core.mjs';
import { crossesBox, drawBalls, seatBalls } from './balloon';
import { flat } from './bom';
import { type Fmt, screenLanguage } from './display';
import { meshById, type StepDoc } from './doc';
import type { DraftFace } from './draft';
import { toCsv } from './export';
import { faceKindLabel } from './faces';
import { fmtCount } from './format';
import { COLORS } from './moldpaint';
import { type MoldAsked, type MoldFile, type MoldPart, VERDICT, type Verdict, verdictOf } from './moldview';
import { inker } from './nameink';
import type { P2 } from './outline';
import { placeName } from './panelview';
import { areaOf, PAPERS } from './paper';
import { type Page, pdfFile } from './pdf';
import { sheetAsk } from './pdfdlg';
import { type Bit, type Line, Type } from './pdftext';
import { paperName } from './placed';
import { PLAIN, THIN } from './projectpdf';
import { emptySheet, numberSheet, type SetWords } from './setpaper';
import { type Shot, shoot } from './shot';
import { stepWords } from './stepsay';
import { ENGLISH } from './stepwords';
import type { Spot } from './wall';

export function moldCsv(d: StepDoc, asked: MoldAsked, parts: readonly MoldPart[], f: Fmt, tr: (ko: string) => string = (ko) => translate(ko, screenLanguage())): MoldFile {
  // 화면에 쓰는 이름에는 글의 방향을 가두는 보이지 않는 글자가 있다
  const name = (id: string): string => tr(placeName(d, id)).replace(/[\u2066-\u2069]/g, '');
  const table = (id: string): NonNullable<StepDoc['faces']>['tables'][number] => d.faces!.tables[d.faces!.tableOf.get(id)!]!;
  const no = (id: string, g: number): string => `#${table(id).stepIds[g] ?? 0}`;
  // 그물의 좌표는 float32라 그 자리까지
  const n = (v: number, pow = 1): number => Number((v * f.factor ** pow).toPrecision(7));
  const unit = f.unit ? ` (${f.unit})` : '';
  const area = f.unit ? ` (${f.unit}²)` : '';
  const rows: (string | number)[][] = [];
  if (asked.what === 'wall') {
    rows.push([tr('부품'), tr('바디'), tr('종류'), `${tr('두께')}${unit}`, tr('면'), tr('맞은편 면'), `X${unit}`, `Y${unit}`, `Z${unit}`, `${tr('맞은편')} X${unit}`, `${tr('맞은편')} Y${unit}`, `${tr('맞은편')} Z${unit}`, `${tr('넓이')}${area}`]);
    parts.forEach(({ id, got }, i) => {
      const w = got?.wall;
      const put = (what: string, s: Spot | null): void => void (s && rows.push([name(id), i + 1, tr(what), n(s.d), no(id, s.f), no(id, s.g), ...s.p.map((v) => n(v)), ...s.q.map((v) => n(v)), s.area === undefined ? '' : n(s.area, 2)]));
      if (!w) return;
      put('가장 얇은 자리', w.thinnest);
      put('가장 두꺼운 자리', w.thickest);
      for (const s of w.thin) put('얇은 자리', s);
      for (const s of w.thick) put('두꺼운 자리', s);
    });
  } else {
    rows.push([tr('부품'), tr('바디'), tr('면'), tr('면 종류'), tr('판정'), `${tr('가장 작은 각')} (°)`, `${tr('가장 큰 각')} (°)`, `${tr('넓이')}${area}`, `${tr('모자란 넓이')}${area}`, `${tr('걸린 넓이')}${area}`, tr('재는 데 쓴 것')]);
    parts.forEach(({ id, got }, i) => {
      for (const x of got?.draft?.faces ?? []) rows.push([name(id), i + 1, no(id, x.f), tr(faceKindLabel(d.faces!.kinds[table(id).kinds[x.f]!] ?? 'unknown')), tr(VERDICT[verdictOf(x)]), Number(x.lo.toFixed(4)) + 0, Number(x.hi.toFixed(4)) + 0, n(x.area, 2), n(x.lack, 2), n(x.hook, 2), tr(x.approx ? '삼각형' : '면의 식')]);
    });
  }
  return { text: `\ufeff${toCsv(rows)}`, type: 'text/csv', tail: asked.what === 'wall' ? '-thickness.csv' : '-draft.csv', notes: [asked.what === 'wall' ? `두께를 CSV로 저장했습니다: 자리마다 한 줄, 모두 ${fmtCount(rows.length - 1)}줄.` : `구배를 CSV로 저장했습니다: 면마다 한 줄, 모두 ${fmtCount(rows.length - 1)}줄.`] };
}

/** 종이 mm: 제목, 줄 높이, 작은 글, 줄의 위아래 여백, 그림의 가장 큰 높이, 번호 동그라미의 반지름 */
const [BIG, ROW, SMALL, AIR, TALL, BALL] = [4.5, 4.2, 2, 1.1, 118, 2.1];
/** 표의 한 줄: 칸의 글과, 그림에서 가리킬 점들(앞의 것부터 보이는 것) */
interface Row {
  cells: string[];
  spots: (readonly number[])[];
}
interface Table {
  heads: string[];
  /** 칸의 너비(남는 것은 넓은 칸들이 나눈다 — 0인 것) */
  wide: number[];
  rows: Row[];
}

/** 그림을 그리지 못하면 표만 적고 그렇다고 한다. photo는 시험에서 바꿔 끼운다 */
export function moldPdf(d: StepDoc, asked: MoldAsked, parts: readonly MoldPart[], f: Fmt, viewer: Viewer3d | null, photo: (v: Viewer3d) => Shot | null = shoot): MoldFile {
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
  const tr = (ko: string): string => translate(ko, lang);
  const say: SetWords = { say: (lang === own && words) || ENGLISH, material: '', mass: '' };
  const wall = asked.what === 'wall';
  const nameOf = (id: string): string => tr(placeName(d, id)).replace(/[\u2066-\u2069]/g, '');
  const many = parts.length > 1;
  const table = wall ? wallTable(d, parts, f, tr, many) : draftTable(d, parts, f, tr, many);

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
  const title = `${tr(wall ? '두께' : '빼기 구배')} — ${file}`;
  const turn = (): void => {
    page = emptySheet(paper, head, type, say);
    pages.push(page);
    y = a.y + a.h - BIG;
    put(title, [a.x, y], BIG, { most: a.w });
    y -= 3;
  };
  turn();

  // ── 무엇을 어떻게 쟀는지와 색의 뜻 ──
  const names = [...new Set(parts.map(({ id }) => nameOf(id)))];
  const limits = wall
    ? ([['얇은 한계', asked.thin], ['두꺼운 한계', asked.thick]] as const).flatMap(([ko, v]) => (v === null ? [] : [`${tr(ko)} ${f.len(v)}`]))
    : asked.angle === null ? [] : [`${tr('가장 작은 구배')} ${f.num(asked.angle, 6)}°`];
  const way = asked.dir === 'pick' ? `${tr(asked.along?.name ?? '')} (${(asked.along?.v ?? []).map((c) => f.num(c, 3)).join(', ')})` : asked.dir.toUpperCase();
  const said: (string | Bit[])[] = [
    `${names.length > 3 ? `${names.slice(0, 3).join(', ')} … (${fmtCount(names.length)})` : names.join(', ')} · ${tr(`바디 ${fmtCount(parts.length)}개`)}`,
    wall ? `${tr('재는 법')}: ${tr(asked.by === 'ball' ? '들어가는 공' : '면에 수직으로')}` : `${tr('빼는 방향')}: ${way}`,
    limits.length ? `${tr('한계')}: ${limits.join(' · ')}` : tr(wall ? '넣은 한계가 없어 벗어난 자리를 칠하지 않았습니다.' : '가장 작은 구배를 넣지 않아 0°인 면만 가렸습니다.'),
    ...keysOf(asked, parts).map(([rgb, ko]): Bit[] => [{ rgb: [rgb[0]!, rgb[1]!, rgb[2]!] }, ` ${tr(ko)}`]),
  ];
  for (const s of said)
    for (const line of type.fold(s, PLAIN, a.w)) {
      y -= 4.6;
      put(line, [a.x, y], PLAIN);
    }
  y -= 3;

  // ── 표의 자리부터: 첫 쪽에 드는 줄까지가 그림의 번호다 ──
  const spare = a.w - table.wide.reduce((n, v) => n + v, 0);
  const free = table.wide.filter((v) => !v).length;
  const wide = table.wide.map((v) => v || spare / free);
  const edges = wide.reduce<number[]>((e, v) => [...e, e[e.length - 1]! + v], [a.x]);
  const heads = table.heads.map((s, i) => type.fold(s, SMALL, wide[i]! - 1.6));
  const deep = Math.max(...heads.map((l) => l.length)) * 3.2 + 2 * AIR;
  const rows = table.rows.map((r, i) => {
    const cells = [String(i + 1), ...r.cells].map((s, k) => type.fold(s, PLAIN, wide[k]! - 1.6));
    return { ...r, cells, high: Math.max(...cells.map((l) => l.length)) * ROW + 2 * AIR };
  });
  const shot = viewer && photo(viewer);
  const k = shot ? Math.min(a.w / shot.w, TALL / shot.h) : 0;
  const [pw, ph] = shot ? [shot.w * k, shot.h * k] : [0, 0];
  const foot = [tr('그림의 번호는 이 쪽에 있는 표의 번호입니다. 번호가 없는 자리는 이 방향에서 보이지 않습니다.')].flatMap((s) => type.fold(s, SMALL, a.w));
  if (shot) {
    const from: P2 = [a.x + (a.w - pw) / 2, y - ph];
    page.picture(0, from, pw, ph);
    y -= ph + 1.5;
    const under = y - foot.length * 3.2 - 3 - deep;
    let left = under - a.y;
    const first = rows.filter((r) => (left -= r.high) >= 0);
    const pins = first.flatMap((r, i) => {
      const at = r.spots.reduce<P2 | null>((m, p) => m ?? shot.at(p), null);
      return at ? [{ at: [from[0] + at[0] * pw, from[1] + at[1] * ph] as P2, texts: [String(i + 1)] }] : [];
    });
    const room = [a.x, from[1], a.x + a.w, from[1] + ph] as const;
    const balls = seatBalls(pins, { room, drawn: () => false, written: (b) => pins.some(({ at }) => at[0] > b[0]! && at[0] < b[2]! && at[1] > b[1]! && at[1] < b[3]!), through: (p, q) => pins.some(({ at }) => crossesBox(p, q, [at[0] - 0.4, at[1] - 0.4, at[0] + 0.4, at[1] + 0.4]) && Math.hypot(at[0] - p[0], at[1] - p[1]) > 0.5) }, BALL);
    for (const b of balls) drawBalls(page, b, BALL);
    if (pins.length) {
      foot.forEach((l, i) => put(l, [a.x, y - SMALL - i * 3.2], SMALL, { tint: 0.35 }));
      y -= foot.length * 3.2;
    }
    y -= 3;
  } else {
    y -= 4.6;
    put(tr('3D 그림을 그리지 못해 표만 적었습니다.'), [a.x, y], PLAIN, { most: a.w });
    y -= 3;
  }

  // ── 표 ──
  const right = (i: number): boolean => i > 0 && !!table.wide[i];
  const top = (): void => {
    page.line([a.x, y], [a.x + a.w, y]);
    heads.forEach((l, i) => l.forEach((s, n) => put(s, right(i) ? [edges[i + 1]! - 0.8, y - AIR - SMALL - 0.3 - n * 3.2] : [edges[i]! + 0.8, y - AIR - SMALL - 0.3 - n * 3.2], SMALL, { right: right(i) })));
    y -= deep;
    page.pen(0.5);
    page.line([a.x, y], [a.x + a.w, y]);
    page.pen(THIN);
  };
  if (rows.length) {
    if (y - deep - rows[0]!.high < a.y) turn();
    top();
    for (const { cells, high } of rows) {
      if (y - high < a.y) {
        turn();
        y -= 2;
        top();
      }
      cells.forEach((l, i) => l.forEach((s, n) => put(s, right(i) ? [edges[i + 1]! - 0.8, y - AIR - PLAIN - 0.5 - n * ROW] : [edges[i]! + 0.8, y - AIR - PLAIN - 0.5 - n * ROW], PLAIN, { right: right(i), most: wide[i]! - 1.6 })));
      y -= high;
      page.line([a.x, y], [a.x + a.w, y]);
    }
  }
  pages.forEach((p, i) => numberSheet(p, paper, i + 1, pages.length));
  return {
    text: pdfFile(pages, title, type.fonts, undefined, shot ? [shot] : []), type: 'application/pdf', tail: wall ? '-thickness.pdf' : '-draft.pdf',
    notes: [wall ? `두께를 PDF로 저장했습니다: 표 ${fmtCount(rows.length)}줄, 모두 ${fmtCount(pages.length)}쪽.` : `구배를 PDF로 저장했습니다: 표 ${fmtCount(rows.length)}줄, 모두 ${fmtCount(pages.length)}쪽.`, ...(shot ? [] : ['3D 그림을 그리지 못해 표만 적었습니다.'])],
  };
}
/** 색 견본과 그 뜻(화면의 줄과 같은 글). 없는 것은 적지 않는다 */
function keysOf(asked: MoldAsked, parts: readonly MoldPart[]): [readonly number[], string][] {
  if (asked.what === 'wall') {
    const n = (k: 'thin' | 'thick'): number => parts.reduce((s, p) => s + (p.got?.wall?.[k].length ?? 0), 0);
    return [
      ...(asked.thin === null ? [] : [[COLORS.thin, n('thin') ? `얇은 한계보다 얇은 자리 ${fmtCount(n('thin'))}곳` : '얇은 한계보다 얇은 자리가 없습니다.'] as [readonly number[], string]]),
      ...(asked.thick === null ? [] : [[COLORS.thick, n('thick') ? `두꺼운 한계보다 두꺼운 자리 ${fmtCount(n('thick'))}곳` : '두꺼운 한계보다 두꺼운 자리가 없습니다.'] as [readonly number[], string]]),
    ];
  }
  const all = parts.flatMap((p) => p.got?.draft?.faces ?? []).map(verdictOf);
  const n = (v: Verdict): number => all.filter((x) => x === v).length;
  return [
    [COLORS.hook, n('hook') ? `뒤로 걸린 면 ${fmtCount(n('hook'))}개` : '뒤로 걸린 면이 없습니다.'],
    ...(n('lack') ? [[COLORS.lack, asked.angle === null ? `빼는 방향과 나란한(0°) 데가 있는 면 ${fmtCount(n('lack'))}개` : `구배가 모자란 면 ${fmtCount(n('lack'))}개`] as [readonly number[], string]] : []),
    [COLORS.up, `빼는 쪽으로 빠지는 면 ${fmtCount(n('up'))}개`],
    [COLORS.down, `반대쪽으로 빠지는 면 ${fmtCount(n('down'))}개`],
  ];
}
const stepNo = (d: StepDoc, id: string, g: number): string => `#${d.faces!.tables[d.faces!.tableOf.get(id)!]!.stepIds[g] ?? 0}`;

/** 가장 얇은 · 두꺼운 자리와, 한계를 벗어난 자리(얇은 것부터, 두꺼운 것부터) */
function wallTable(d: StepDoc, parts: readonly MoldPart[], f: Fmt, tr: (ko: string) => string, many: boolean): Table {
  const got = parts.flatMap(({ id, got: g }, i) => (g?.wall ? [{ id, i, w: g.wall }] : []));
  type At = { id: string; i: number; s: Spot };
  const ends = (k: 'thinnest' | 'thickest'): At[] => got.flatMap(({ id, i, w }) => (w[k] ? [{ id, i, s: w[k]! }] : [])).sort((p, q) => (k === 'thinnest' ? p.s.d - q.s.d : q.s.d - p.s.d)).slice(0, 1);
  const out = (k: 'thin' | 'thick'): At[] => got.flatMap(({ id, i, w }) => w[k].map((s) => ({ id, i, s }))).sort((p, q) => (k === 'thin' ? p.s.d - q.s.d : q.s.d - p.s.d));
  const rows = ([['가장 얇은 자리', ends('thinnest')], ['가장 두꺼운 자리', ends('thickest')], ['얇은 자리', out('thin')], ['두꺼운 자리', out('thick')]] as [string, At[]][]).flatMap(([ko, l]) =>
    l.map(({ id, i, s }): Row => ({ cells: [`${tr(ko)}${many ? ` · ${tr(`바디 ${fmtCount(i + 1)}`)}` : ''}`, f.lenNum(s.d), s.f === s.g ? stepNo(d, id, s.f) : `${stepNo(d, id, s.f)} ↔ ${stepNo(d, id, s.g)}`, ...s.p.map((v) => f.lenNum(v)), s.area === undefined ? '' : f.tiny(s.area, 2)], spots: [s.p, s.q] })),
  );
  const unit = f.unit ? ` (${f.unit})` : '';
  return { heads: ['No.', tr('종류'), `${tr('두께')}${unit}`, tr('면'), `X${unit}`, `Y${unit}`, `Z${unit}`, `${tr('넓이')}${f.unit ? ` (${f.unit}²)` : ''}`], wide: [9, 0, 17, 0, 18, 18, 18, 24], rows };
}
/** 한 면에서 살펴볼 자리의 수 */
const PEEKS = 12;
/** 면을 넓이로 고르게 나눈 자리들(604차): 걸린 자리는 대개 살 뒤에 숨어 있다. 그 면의 다른 데가 그림에 보이면 거기에 번호를 놓는다 */
export function peeks(d: StepDoc, id: string, g: number): number[][] {
  const m = meshById(d.scene, id)!;
  const { triStart } = d.faces!.tables[d.faces!.tableOf.get(id)!]!;
  const M = m.matrix;
  const at = (i: number): number[] => {
    const v = (m.indices ? m.indices[i]! : i) * 3;
    const p = [0, 1, 2].map((c) => m.positions[v + c]! + (m.origin?.[c] ?? 0));
    return M ? [0, 1, 2].map((c) => M[c]! * p[0]! + M[4 + c]! * p[1]! + M[8 + c]! * p[2]! + M[12 + c]!) : p;
  };
  const list: { c: number[]; upto: number }[] = [];
  let whole = 0;
  for (let t = triStart[g]!; t < triStart[g + 1]!; t++) {
    const [a, b, c] = [at(t * 3), at(t * 3 + 1), at(t * 3 + 2)] as [number[], number[], number[]];
    const [u, v] = [b, c].map((q) => q.map((x, k) => x - a[k]!)) as [number[], number[]];
    whole += Math.hypot(u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!);
    list.push({ c: a.map((x, k) => (x + b[k]! + c[k]!) / 3), upto: whole });
  }
  return Array.from({ length: PEEKS }, (_, k) => list.find((x) => x.upto >= ((k + 0.5) / PEEKS) * whole)?.c ?? []).filter((p) => p.length);
}
/** 뒤로 걸린 면(걸린 넓이가 큰 것부터)과 구배가 모자란 면 */
function draftTable(d: StepDoc, parts: readonly MoldPart[], f: Fmt, tr: (ko: string) => string, many: boolean): Table {
  const all = parts.flatMap(({ id, got }, i) => (got?.draft?.faces ?? []).map((x) => ({ id, i, x, v: verdictOf(x) })));
  const by = (v: Verdict, size: (x: DraftFace) => number): typeof all => all.filter((q) => q.v === v).sort((p, q) => size(q.x) - size(p.x));
  const rows = [...by('hook', (x) => x.hook), ...by('lack', (x) => x.area)].map(({ id, i, x, v }): Row => ({
    cells: [`${tr(VERDICT[v])}${many ? ` · ${tr(`바디 ${fmtCount(i + 1)}`)}` : ''}`, `${stepNo(d, id, x.f)} ${tr(faceKindLabel(d.faces!.kinds[d.faces!.tables[d.faces!.tableOf.get(id)!]!.kinds[x.f]!] ?? 'unknown'))}`, f.num(x.lo, 2), f.num(x.hi, 2), f.tiny(v === 'hook' ? x.hook : x.lack, 2), f.tiny(x.area, 2)],
    spots: [x.p, ...peeks(d, id, x.f)],
  }));
  return { heads: ['No.', tr('판정'), tr('면'), `${tr('가장 작은 각')} (°)`, `${tr('가장 큰 각')} (°)`, ...[tr('벗어난 넓이'), tr('넓이')].map((t) => `${t}${f.unit ? ` (${f.unit}²)` : ''}`)], wide: [9, 0, 0, 20, 20, 26, 26], rows };
}
