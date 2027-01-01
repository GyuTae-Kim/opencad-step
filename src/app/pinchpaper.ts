/**
 * 손이 끼일 데의 파일(619차 — 저장할 때 받는 조각): A4 세로의 PDF(자리마다 물린 자세의 그림과 말, 끝에 표), 자리마다 한 줄인 CSV, 자리와 넣은 값의 장이 든 엑셀. 값과 글은 화면(pinchview.ts)과 같고 화면 언어로 적는다.
 * 이어 움직일 때(623차)도 같은 칸이다. 공의 자리는 처음 물리는 자세의 것이고, 걸리는 자세를 지난 뒤의 것은 그림 없이 표와 비고에 그렇게 적는다
 */
import type { Viewer3d } from 'opencad-viewer3d';
import { translate } from '../../site/i18n-core.mjs';
import { flat } from './bom';
import { type Fmt, screenLanguage } from './display';
import { toCsv } from './export';
import type { FileNote } from './facedxf';
import { fmtCount } from './format';
import { inker } from './nameink';
import type { P2 } from './outline';
import { areaOf, PAPERS } from './paper';
import { type Page, pdfFile } from './pdf';
import { sheetAsk } from './pdfdlg';
import { type Line, Type } from './pdftext';
import type { Pinch } from './pinch';
import { areaText, ballOf, besideText, BOTH, careTexts, colorOf, cureText, entryText, freeList, gapText, limitsFor, mild, NAMES, type Part, PAST, poseK, rangeTexts, ROUGH, seatAt, sizeText, sumText, tightText, WAYS, whenText } from './pinchask';
import type { PinchSource } from './pinchview';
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
const ENTRY = { yes: '있음', no: '없음', maybe: '모름' } as const;
/** 앱이 적어 둔 이름만 옮긴다 */
const nameOf = (p: Part, tr: Say): string => (NAMES.includes(p.name) ? tr(p.name) : flat(p.name));
const headOf = (s: PinchSource, x: Pinch, tr: Say): string => { const p = s.table.girths[x.girth]!; return [nameOf(p, tr), sizeText(p, s.talk)].filter(Boolean).join(' '); };
const partName = (s: PinchSource, i: number): string => flat(s.name(s.table.ids[i]!).replace(/[\u2066-\u2069]/g, '')) || '—';
const besideName = (s: PinchSource, x: Pinch): string => partName(s, x.beside!.a);
const pairOf = (s: PinchSource, x: Pinch): string => [x.a, x.b].map((i) => partName(s, i)).join(' ↔ ');
/** 움직임과 범위 */
const moveText = (s: PinchSource, tr: Say): string => {
  const { move: m, use } = s.table;
  const k = poseK(m);
  return `${m.link ? `${tr('이어 움직이기')} · ` : ''}${tr(m.kind === 'turn' ? '돌리기' : '밀기')} · ${tr(m.axis)} · ${s.talk.pose(m.lo * k)} ~ ${s.talk.pose(m.hi * k)} · ${tr(WAYS[use.way])}`;
};
/** 넣은 굵기 한 줄씩 */
const girthTexts = (s: PinchSource, tr: Say): string[] => s.table.girths.map((p) => [`${nameOf(p, tr)} ${sizeText(p, s.talk)}`.trim(), ...(p.open === null ? [] : [`${tr('늘 벌어져 있어야 할 틈')} ${s.talk.len(p.open / s.talk.mm)}`]), ...(p.shut === null ? [] : [`${tr('늘 막혀 있어야 할 틈')} ${s.talk.len(p.shut / s.talk.mm)}`])].join(' · '));

/** 답 밑에 이미 적은 것을 뺀 한계의 말 */
const limitsOf = (s: PinchSource, care: readonly string[]): string[] => limitsFor(s.table.move).filter((x) => !care.includes(x));
/** 두 부품이 둘 다 움직이는지 · 걸린 뒤의 것인지 */
const marksOf = (x: Pinch): string[] => [...(x.link ? [BOTH] : []), ...(x.past ? [PAST] : [])];

/** 자리마다 한 줄(머리 줄 포함). 범위를 덜 넣었을지 모르면 비고에 그 말만 든 줄을 더한다: 머리 줄만 남은 표는 괜찮다는 말로 읽힌다 */
export function pinchRows(s: PinchSource, f: Fmt, tr: Say): (string | number)[][] {
  const { table: t, talk: k } = s;
  const turn = t.move.kind === 'turn';
  const u = (ko: string, pow = ''): string => `${tr(ko)}${f.unit ? ` (${f.unit}${pow})` : ''}`;
  const n = (v: number): number => Number((v * f.factor).toPrecision(7)) + 0;
  const pose = (v: number): number => (turn ? Number((v / poseK(t.move)).toFixed(3)) + 0 : n(v));
  const at = (ko: string): string => (turn ? `${tr(ko)} (°)` : u(ko));
  const head = [tr('번호'), tr('볼 몸'), u('몸의 굵기'), tr('움직이는 부품'), tr('가만히 있는 부품'), tr('언제'), at('처음 물리는 자세'), at('마지막으로 물리는 자세'), u('가장 좁은 틈'), at('가장 좁은 자세'), u('가장 벌어질 때'), u('닿는 넓이', '²'), tr('밖에서 들어올 길'), u('밖에서의 깊이'), u('더 벌릴 만큼'), u('X'), u('Y'), u('Z'), at('좁은 동안의 처음'), at('좁은 동안의 끝'), tr('비고')];
  return [
    head,
    ...t.list.map((x, i): (string | number)[] => {
      const p = t.girths[x.girth]!;
      return [
        i + 1, nameOf(p, tr), n(p.d! / k.mm), ...pairOf(s, x).split(' ↔ '), tr(x.way > 0 ? '끝으로 갈 때' : '되돌아올 때'), pose(x.first), pose(x.last), n(x.gap), pose(x.at), n(x.wide), Number((x.area * f.factor ** 2).toPrecision(4)), tr(ENTRY[x.entry]), x.deep === null ? '' : Number((x.deep * f.factor).toPrecision(3)),
        n(Math.max(0, (p.open ?? p.d!) / k.mm - x.gap)), ...ballOf(t, x).map(n), ...x.tight.map(pose), [...marksOf(x), ...(mild(x, p, k.mm) ? ['넣은 틈보다 좁아짐'] : []), ...(x.area > 0 ? [] : ['모서리에서 물림']), ...(x.approx ? [ROUGH] : [])].map(tr).concat(x.beside ? [`${tr(besideText(x, k))} ${besideName(s, x)}`] : []).join('; '),
      ];
    }),
    ...[...(t.list.length ? [] : [sumText(t)]), ...rangeTexts(t, k)].map((q) => [...head.slice(1).map(() => ''), tr(q)]),
  ];
}

/** 자리마다의 그림: 처음 물리는 자세에서 두 부품은 비치게, 공이 가운데에. 물린 틈을 옆에서 본다 */
function pictures(s: PinchSource, v: Viewer3d, photo: (v: Viewer3d) => Shot | null): (Shot | null)[] {
  const was = v.getCamera();
  const aspect = v.canvas.clientWidth / Math.max(1, v.canvas.clientHeight);
  try {
    return freeList(s.table).map((x) => {
      s.dress?.(s.table.list.indexOf(x));
      const [ball, q0] = [ballOf(s.table, x), seatAt(s.table, x, x.q, x.first)];
      const half = (2.4 * s.table.girths[x.girth]!.d!) / s.talk.mm;
      // 공에서 겉의 점으로 가는 쪽이 눌리는 쪽이다: 그쪽으로 너무 나란히 보면 공이 부품 뒤에 숨는다
      const eye = cameraBack(was) as V3;
      const press = [0, 1, 2].map((c) => ball[c]! - q0[c]!) as V3;
      const l = Math.hypot(...press) || 1;
      const along = eye.reduce((n, c, q) => n + (c * press[q]!) / l, 0);
      const dir = Math.abs(along) > 0.6 ? (eye.map((c, q) => c - ((along - 0.3 * Math.sign(along)) * press[q]!) / l) as V3) : eye;
      v.setCamera(cameraLooking(was, dir, { min: ball.map((c) => c - half) as V3, max: ball.map((c) => c + half) as V3 }, aspect));
      return photo(v);
    });
  } finally {
    s.dress?.(null);
    v.setCamera(was);
  }
}

/** 종이 mm: 제목, 그림의 폭과 가장 큰 높이, 글의 줄 높이 */
const [BIG, WIDE, TALL, STEP] = [4.5, 78, 52, 4.4];
export function pinchPdf(s: PinchSource, f: Fmt, viewer: Viewer3d | null, photo: (v: Viewer3d) => Shot | null = shoot): File {
  const { d, table: t, talk: k } = s;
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
  const title = `${tr('손이 끼일 데')} — ${file}`;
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
  turn();
  y -= 1;
  para(tr(sumText(t)), 3.5, 5.6);
  para(`${tr('움직임')}: ${moveText(s, tr)}`);
  for (const x of girthTexts(s, tr)) para(`${tr('볼 몸')}: ${x}`);
  const care = careTexts(t, k);
  for (const x of care) para(tr(x));
  if (partial(d)) para(`! ${tr(PARTIAL)}`, 3, 5);
  for (const x of limitsOf(s, care)) para(tr(x));
  y -= 4;
  // 자리마다: 왼쪽에 그림, 오른쪽에 글
  const shots = viewer ? pictures(s, viewer, photo) : [];
  const drawn: Shot[] = [];
  const room = area.w - WIDE - 5;
  for (const [i, x] of freeList(t).entries()) {
    const p = t.girths[x.girth]!;
    const shot = shots[i] ?? null;
    const by = shot ? Math.min(WIDE / shot.w, TALL / shot.h) : 0;
    const [w, high] = shot ? [shot.w * by, shot.h * by] : [0, 0];
    const text: { l: Line; h: number }[] = [];
    const add = (q: string, h = PLAIN): void => {
      for (const l of type.fold(q, h, (shot ? room : area.w) - (h > 3 ? 5 : 0))) text.push({ l, h });
    };
    add(`${i + 1}. ${headOf(s, x, tr)}`, 3.4);
    add([pairOf(s, x), ...marksOf(x).map(tr)].join(' · '));
    add([whenText(x, p, k), tightText(x, k)].flatMap((q) => (q ? [tr(q)] : [])).join(' · '));
    add(`${tr(gapText(x, k))} · ${tr(areaText(x, k))}`);
    if (x.beside) add(`${tr(besideText(x, k))} ${besideName(s, x)}`);
    add(tr(entryText(x, k)));
    for (const q of cureText(x, p, k)) add(tr(q));
    if (x.approx) add(`! ${tr(ROUGH)}`);
    const deep = text.reduce((n, q) => n + (q.h > 3 ? STEP + 1.2 : STEP), 0);
    if (y - Math.min(Math.max(high, deep) + 5, area.h - 20) < area.y) turn();
    page.line([area.x, y], [area.x + area.w, y]);
    y -= 1.5;
    if (shot) page.picture(drawn.push(shot) - 1, [area.x + (WIDE - w) / 2, y - high], w, high);
    let at = y;
    const left = area.x + (shot ? WIDE + 5 : 0);
    for (const [q, { l, h }] of text.entries()) {
      at -= h > 3 ? STEP + 1.2 : STEP;
      if (at < area.y) {
        turn();
        at = y - STEP;
      }
      if (!q) {
        // 3D의 색
        page.pen(THIN, [], 0, colorOf(x.girth).slice(0, 3) as V3);
        page.fill([[[left, at], [left + 3, at], [left + 3, at + 3], [left, at + 3]]]);
        page.pen(THIN);
      }
      put(l, [left + (h > 3 ? 4.5 : 0), at], h);
    }
    y = Math.min(at, y - high) - 3;
  }
  if (t.list.length > 1 || t.list.some((x) => x.past)) {
    const cols = [['No.', 9], [tr('볼 몸'), 30], [tr('움직이는 부품'), 0], [tr('가만히 있는 부품'), 0], [tr('처음 물리는 자세'), 24], [tr('가장 좁은 틈'), 22], [tr('밖에서 들어올 길'), 24]] as const;
    const spare = (area.w - cols.reduce((n, c) => n + c[1], 0)) / 2;
    const edges = cols.reduce<number[]>((e, [, w]) => [...e, e[e.length - 1]! + (w || spare)], [area.x]);
    const names = cols.map(([q]) => q);
    const row = (r: readonly string[], h: number): void => {
      const lines = r.map((q, i) => type.fold(q, h, edges[i + 1]! - edges[i]! - 2));
      const tall = lines.reduce((m, l) => Math.max(m, l.length), 1) * 4 + 2;
      if (y - tall < area.y) {
        turn();
        if (r !== names) row(names, 2.1);
      }
      lines.forEach((l, i) => l.forEach((q, n) => put(q, [edges[i]! + 1, y - 3.6 - n * 4], h, { most: edges[i + 1]! - edges[i]! - 2 })));
      y -= tall;
      page.line([area.x, y], [area.x + area.w, y]);
    };
    if (y - 24 < area.y) turn();
    put(tr('자리의 표'), [area.x, (y -= 5)], 3);
    y -= 1.5;
    row(names, 2.1);
    t.list.forEach((x, i) => {
      if (x.past && !t.list[i - 1]?.past) {
        if (y - 14 < area.y) turn();
        put(tr(PAST), [area.x + 1, (y -= 5)], PLAIN);
        page.line([area.x, (y -= 1.5)], [area.x + area.w, y]);
      }
      const [one, two] = pairOf(s, x).split(' ↔ ') as [string, string];
      row([String(i + 1), headOf(s, x, tr), one, x.link ? `${two} (${tr(BOTH)})` : two, k.pose(x.first), k.len(x.gap), tr(ENTRY[x.entry])], PLAIN);
    });
  }
  pages.forEach((p, i) => numberSheet(p, paper, i + 1, pages.length));
  return { text: pdfFile(pages, title, type.fonts, undefined, drawn), type: 'application/pdf', tail: '-pinch.pdf', notes: [`손이 끼일 데를 PDF로 저장했습니다: ${fmtCount(t.list.length)}곳, 모두 ${fmtCount(pages.length)}쪽.`, ...(partial(d) ? [PARTIAL] : [])] };
}

export async function pinchFile(what: 'pdf' | 'csv' | 'xlsx', s: PinchSource, f: Fmt, viewer: Viewer3d | null): Promise<File> {
  if (what === 'pdf') return pinchPdf(s, f, viewer);
  const tr: Say = (ko) => translate(ko, screenLanguage());
  const rows = pinchRows(s, f, tr);
  const care = careTexts(s.table, s.talk);
  const found = s.table.list.length;
  if (what === 'csv') return { text: `\ufeff${toCsv(rows)}`, type: 'text/csv', tail: '-pinch.csv', notes: [`손이 끼일 데를 CSV로 저장했습니다: 자리마다 한 줄, 모두 ${fmtCount(found)}줄.`, ...(partial(s.d) ? [PARTIAL] : [])] };
  const cell = (v: string | number): Cell => (typeof v === 'number' ? { num: String(v), places: Math.min(3, (String(v).split('.')[1] ?? '').length) } : v);
  const text = await writeXlsx([
    { name: tr('손이 끼일 데'), rows: [rows[0]!.map((q): Cell => ({ text: String(q), bold: true })), ...rows.slice(1).map((r) => r.map(cell))], wide: [7, 12, 12, 26, 26, 22, 16, 18, 14, 16, 16, 16, 18, 16, 14, 12, 12, 12, 18, 18, 34], head: 1 },
    { name: tr('넣은 값'), rows: [[`${tr('움직임')}: ${moveText(s, tr)}`], ...girthTexts(s, tr).map((q): Cell[] => [`${tr('볼 몸')}: ${q}`]), [], ...[...care, ...limitsOf(s, care)].map((q): Cell[] => [tr(q)])], wide: [120] },
  ]);
  return { text, type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', tail: '-pinch.xlsx', notes: [`손이 끼일 데를 엑셀로 저장했습니다: 자리와 넣은 값의 장, 자리 ${fmtCount(found)}곳.`, ...(partial(s.d) ? [PARTIAL] : [])] };
}
