/**
 * 칠할 넓이와 가릴 데의 파일(615차 — 저장할 때 받는 조각): A4 세로의 PDF(합과 넣은 값 · 부품마다 네 방향의 그림에 번호 · 가릴 데와 마개와 부품마다의 표), 가릴 자리마다 한 줄인 CSV, 네 장짜리 엑셀. 값과 글은 화면(coatview.ts)과 같고 화면 언어로 적는다
 */
import type { Viewer3d } from 'opencad-viewer3d';
import { translate } from '../../site/i18n-core.mjs';
import { flat } from './bom';
import { after, areaText, COAT_LIMITS, type CoatRow, HOW, longText, type MaskRow, paintNeed, plugRows, SPLIT, total, WHY } from './coatask';
import { type CoatSource, TINT } from './coatview';
import { type Fmt, screenLanguage } from './display';
import { toCsv } from './export';
import type { FileNote } from './facedxf';
import { fmtCount } from './format';
import type { V3 } from './fits';
import { mmOf } from './liftask';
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
import { cameraLooking } from './viewhelp';
import { type Cell, writeXlsx } from './xlsx';

type File = Omit<FileNote, 'text'> & { text: string | Blob };
type Say = (ko: string) => string;
const nameOf = (x: { name: string }): string => flat(x.name) || '—';
const kindOf = (x: { through: boolean; why: string }): string => (x.why === 'thread' || x.why === 'fit' ? (x.through ? '관통' : '막힘') : '');
/** 비고: 장공이면 폭과 온 길이(지름 칸은 비운다) */
const remarks = (x: Pick<MaskRow, 'told' | 'why' | 'long' | 'd' | 'rough'>, f: Fmt, mm: number, tr: Say): string =>
  [...(x.told && x.why === 'thread' ? [tr('직접 정함')] : []), ...(x.long === undefined ? [] : [`${tr(`폭 ${longText(f, mm, x.d!)}`)} · ${tr(`길이 ${longText(f, mm, x.long)}`)}`]), ...(x.rough ? [tr('근삿값')] : [])].join(' ');
const notesOf = (s: CoatSource, saved: string): string[] => [saved, ...(partial(s.d) ? [PARTIAL] : [])];
/** 넣은 값들의 글 */
const asked = (s: CoatSource, f: Fmt, tr: Say): string => {
  const { use: u } = s.table;
  const mm = mmOf(s.d);
  const each = u.how === 'each';
  const on = [...(u.thread ? ['나사 구멍'] : []), ...(u.fit && each ? ['끼우는 구멍과 축'] : []), ...(u.touch && each ? ['닿는 면'] : [])].map(tr).join(', ');
  return [`${tr('언제 칠하는지')}: ${tr(HOW[u.how])}`, `${tr('가릴 것')}: ${on || '—'}`, `${tr('맞닿은 것으로 볼 틈')} ${longText(f, mm, u.gap)}`, `${tr('끼움으로 볼 지름의 틈')} ${longText(f, mm, u.play)}`, ...(u.thick === null ? [] : [`${tr('도막 두께')} ${f.num(u.thick)} µm`, `${tr('버려지는 몫')} ${f.num(u.loss)}%`, ...(u.solid === null ? [] : [`${tr('도료의 고형분(부피)')} ${f.num(u.solid)}%`])])].join(' · ');
};

export function coatCsv(s: CoatSource, f: Fmt): File {
  const tr: Say = (ko) => translate(ko, screenLanguage());
  const mm = mmOf(s.d);
  const unit = (p = ''): string => (f.unit ? ` (${f.unit}${p})` : '');
  const n = (v: number | null, pow = 1): number | string => (v === null ? '' : Number((v * (f.factor / mm) ** pow).toPrecision(8)) + 0);
  const rows: (string | number)[][] = [
    ['No.', tr('까닭'), tr('번호'), tr('부품'), tr('맞닿는 부품'), `${tr('지름')}${unit()}`, `${tr('깊이')}${unit()}`, tr('관통이나 막힘'), `${tr('넓이')}${unit('²')}`, `${tr('둘레')}${unit()}`, ...'XYZ'.split('').map((c) => `${c}${unit()}`), tr('가리기'), tr('비고')],
    ...s.masks.flatMap((x) => x.list.map((m): (string | number)[] => [x.no, tr(WHY[x.why]), x.part ?? '', nameOf(x), m.other === null ? '' : nameOf(s.side(m.other)), n(m.long === undefined ? m.d : null), n(m.deep), tr(kindOf(x)), n(m.area, 2), n(m.edge), ...m.at.map((v) => n(v)), tr(x.on ? '예' : '아니요'), remarks(m, f, mm, tr)])),
    ...s.plain.flatMap((x) => x.list.map((p): (string | number)[] => ['', tr('나사인지 모르는 구멍'), x.part ?? '', nameOf(x), '', n(p.d), n(p.deep), tr(p.through ? '관통' : '막힘'), '', '', ...p.at.map((v) => n(v)), tr('아니요'), x.tap ? tr(`${x.tap}의 밑구멍 지름과 맞음`) : ''])),
  ];
  return { text: `\ufeff${toCsv(rows)}`, type: 'text/csv', tail: '-coating.csv', notes: notesOf(s, `가릴 데를 CSV로 저장했습니다: 자리마다 한 줄, 모두 ${fmtCount(rows.length - 1)}줄.`) };
}

export async function coatXlsx(s: CoatSource, f: Fmt): Promise<File> {
  const tr: Say = (ko) => translate(ko, screenLanguage());
  const mm = mmOf(s.d);
  const { table: t } = s;
  const unit = (p = ''): string => (f.unit ? ` (${f.unit}${p})` : '');
  const n = (v: number | null, pow = 1): Cell => (v === null ? '' : { num: String(Number((v * (f.factor / mm) ** pow).toFixed(f.places)) + 0), places: f.places });
  const count = (v: number): Cell => ({ num: String(v) });
  const head = (l: string[]): Cell[] => l.map((text) => ({ text, bold: true }));
  const sum = total(t);
  const plugs = plugRows(s.masks);
  const three = (['paint', 'mask', 'block'] as const).map((k) => `${tr(SPLIT[k])}${unit('²')}`);
  const text = await writeXlsx([
    { name: tr('부품마다'), head: 1, wide: [8, 36, 8, 14, 14, 18, 14, 8], rows: [
      head([tr('번호'), tr('이름'), tr('개수'), ...three, `${tr('겉넓이')}${unit('²')}`, tr('칠하기')]),
      ...s.rows.map((r): Cell[] => [r.no === null ? '' : count(r.no), nameOf(r), count(r.count), ...(r.none ? ['', '', '', ''] : [n(r.paint, 2), n(r.mask, 2), n(r.block, 2), n(r.paint + r.mask + r.block, 2)]), tr(r.none ? '아니요' : '예')]),
      [{ text: tr('합계'), bold: true }, '', '', n(sum.paint, 2), n(sum.mask, 2), n(sum.block, 2), n(sum.area, 2), ''],
    ] },
    { name: tr('가릴 데'), head: 1, wide: [8, 20, 10, 36, 12, 12, 12, 14, 12, 8, 8, 24], rows: [
      head(['No.', tr('까닭'), tr('번호'), tr('부품'), `${tr('지름')}${unit()}`, `${tr('깊이')}${unit()}`, tr('관통이나 막힘'), `${tr('넓이')}${unit('²')}`, `${tr('둘레')}${unit()}`, tr('개수'), tr('가리기'), tr('비고')]),
      ...s.masks.map((x): Cell[] => [count(x.no), tr(WHY[x.why]), x.part === null ? '' : count(x.part), nameOf(x), x.long === undefined ? n(x.d) : '', n(x.deep), tr(kindOf(x)), n(x.area, 2), n(x.edge), count(x.list.length), tr(x.on ? '예' : '아니요'), remarks(x, f, mm, tr)]),
    ] },
    { name: tr('마개'), head: 1, wide: [12, 12, 14, 8], rows: [head([`${tr('지름')}${unit()}`, `${tr('깊이')}${unit()}`, tr('관통이나 막힘'), tr('개수')]), ...plugs.map((x): Cell[] => [n(x.d), n(x.deep), tr(x.through ? '관통' : '막힘'), count(x.count)])] },
    ...(s.plain.length ? [{ name: tr('나사인지 모르는 구멍'), head: 1, wide: [8, 36, 12, 12, 14, 8, 30], rows: [head([tr('번호'), tr('부품'), `${tr('지름')}${unit()}`, `${tr('깊이')}${unit()}`, tr('관통이나 막힘'), tr('개수'), tr('비고')]), ...s.plain.map((x): Cell[] => [x.part === null ? '' : count(x.part), nameOf(x), n(x.d), n(x.deep), tr(x.through ? '관통' : '막힘'), count(x.list.length), x.tap ? tr(`${x.tap}의 밑구멍 지름과 맞음`) : ''])] }] : []),
  ]);
  return { text, type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', tail: '-coating.xlsx', notes: notesOf(s, `칠할 넓이를 엑셀로 저장했습니다: 부품 ${fmtCount(s.rows.length)}줄, 가릴 데 ${fmtCount(s.masks.length)}줄.`) };
}

/** 네 귀에서 본다: 네모난 부품의 여섯 면이 모두 어느 하나에는 보인다 */
const WAYS: readonly V3[] = [[0.55, -0.7, 0.46], [-0.55, 0.7, 0.46], [-0.55, -0.7, -0.46], [0.55, 0.7, -0.46]];
interface Views {
  /** 부품(null이면 모두 함께)과 그 그림들 */
  row: CoatRow | null;
  /** 그림과, 거기서 보이는 가릴 데의 번호와 자리(가로 · 세로 0 ~ 1). 자리는 찍은 그 카메라에서만 알 수 있다 */
  shots: { shot: Shot; tags: { no: number; at: P2 }[] }[];
}
/** 조립하기 앞이면 가릴 데가 있는 부품마다 그것만 보이면서, 조립한 뒤면 모두 함께 네 방향에서. 찍은 뒤 보던 화면으로 되돌린다 */
function pictures(s: CoatSource, v: Viewer3d, photo: (v: Viewer3d) => Shot | null): Views[] {
  const { table: t, d } = s;
  const mm = mmOf(d);
  const was = v.getCamera();
  const aspect = v.canvas.clientWidth / Math.max(1, v.canvas.clientHeight);
  const masked = new Set(s.masks.flatMap((x) => (x.on ? x.list.map((m) => m.seat) : [])));
  const rows = t.use.how === 'built' ? [null] : s.rows.filter((r) => r.seats[0]!.some((seat) => masked.has(seat)));
  const boxes = new Map(d.scene.meshes.map((m) => [m.id, m]));
  const box = (seats: readonly number[]): { min: V3; max: V3 } => {
    const [min, max]: [V3, V3] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
    for (const seat of seats) {
      const m = boxes.get(t.ids[seat]!);
      if (!m) continue;
      const { positions: P, matrix: M, origin: o = [0, 0, 0] } = m;
      for (let i = 0; i < P.length; i += 3) {
        const p = [P[i]! + o[0]!, P[i + 1]! + o[1]!, P[i + 2]! + o[2]!];
        for (let k = 0; k < 3; k++) {
          const c = M ? M[k]! * p[0]! + M[k + 4]! * p[1]! + M[k + 8]! * p[2]! + M[k + 12]! : p[k]!;
          if (c < min[k]!) min[k] = c;
          if (c > max[k]!) max[k] = c;
        }
      }
    }
    return { min, max };
  };
  const all = t.ids.map((_, i) => i);
  try {
    return rows.map((row): Views => {
      const seats = row ? row.seats[0]! : all;
      if (row) s.dress?.(seats);
      const about = box(seats);
      const own = new Set(seats);
      const marks = s.masks.flatMap((x) => (x.on ? x.list.flatMap((m) => (own.has(m.seat) ? [{ no: x.no, p: m.at.map((c, k) => (c + 0.02 * m.out[k]!) / mm) as V3 }] : [])) : []));
      return { row, shots: WAYS.flatMap((dir) => {
        v.setCamera(cameraLooking(was, dir, about, aspect));
        const shot = photo(v);
        return shot ? [{ shot, tags: marks.flatMap(({ no, p }) => { const at = shot.at(p); return at ? [{ no, at }] : []; }) }] : [];
      }) };
    });
  } finally {
    s.dress?.(null);
    v.setCamera(was);
  }
}

/** 종이 mm: 제목, 줄 높이, 작은 글, 줄의 위아래 여백, 그림 하나의 가장 큰 높이 */
const [BIG, ROW, SMALL, AIR, TALL] = [4.5, 4.2, 2, 1.1, 62];
type Col = readonly [head: string, wide: number, right?: true];

export function coatPdf(s: CoatSource, f: Fmt, viewer: Viewer3d | null, photo: (v: Viewer3d) => Shot | null = shoot): File {
  const { d, table: t } = s;
  const { use: u } = t;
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
  const title = `${tr('칠할 넓이와 가릴 데')} — ${file}`;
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
  const table = (name: string, cols: readonly Col[], rows: readonly string[][]): void => {
    const need = cols.map(([text, most]) => most && Math.max(most, ...text.split(' ').map((q) => type.wide(q, SMALL) + 1.8)));
    const spare = Math.max(12, area.w - need.reduce((n, v) => n + v, 0));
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
    if (y - 6 - deep - (tall[0] ?? 0) < area.y) turn();
    put(name, [area.x, (y -= 4.5)], 3);
    y -= 1.5;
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
  const mm = mmOf(d);
  const wide = (v: number): string => areaText(f, mm, v);
  const long = (v: number): string => longText(f, mm, v);
  const dia = (v: number): string => `Ø${f.lenNum(Number((v / mm).toPrecision(9)))}`;
  const sum = total(t);
  turn();
  y -= 1;
  para(`${tr(SPLIT.paint)} ${wide(sum.paint)}`, 3.5, 5.6);
  para(`${tr(SPLIT.mask)} ${wide(sum.mask)} · ${tr(SPLIT.block)} ${wide(sum.block)} · ${tr('겉넓이')} ${wide(sum.area)}`);
  const need = paintNeed(sum.paint, u);
  const vol = (v: number): string => f.vol(Number((v / mm ** 3).toPrecision(4)));
  if (need) para(`${tr(`마른 도막 ${vol(need.dry)}`)}${need.wet === null ? '' : ` · ${tr(`도료 ${vol(need.wet)}`)}`} — ${tr('넓이에 두께를 곱하고 버려지는 몫을 더한 이론 값입니다.')}`);
  para(asked(s, f, tr));
  if (partial(d)) para(`! ${tr(PARTIAL)}`, 3, 5);
  if (s.left.length) para(`! ${tr(`겉이 닫히지 않았거나 면을 읽지 못한 부품 ${fmtCount(s.left.length)}개는 넣지 않았습니다:`)}`, 3, 5);
  const unsure = s.plain.reduce((n, x) => n + x.list.length, 0);
  if (unsure) para(`! ${tr(`나사인지 모르는 구멍 ${fmtCount(unsure)}개는 칠할 넓이에 들어 있습니다. 나사 구멍이면 「나사인지 모르는 구멍」에서 고르십시오.`)}`, 3, 5);
  if (t.slots) para(`! ${tr(`장공에 끼운 것 ${fmtCount(t.slots)}곳: 장공의 벽은 가릴 데에 넣지 못했습니다. 3D에서 그 면을 고른 뒤 「고른 면 가리기」를 누르십시오.`)}`, 3, 5);
  for (const x of COAT_LIMITS) para(tr(x));
  // 색의 뜻
  const keys = [['칠할 데', 0], ['가릴 데', 1], ['칠이 들어가지 않는 데', 2]] as const;
  y -= 6;
  if (y < area.y) turn();
  keys.reduce((x, [ko, k]) => {
    page.pen(THIN, [], 0, TINT[k]!.slice(0, 3) as [number, number, number]);
    page.fill([[[x, y], [x + 3, y], [x + 3, y + 3], [x, y + 3]]]);
    page.pen(THIN);
    const text = tr(ko);
    put(text, [x + 4.2, y + 0.5], PLAIN);
    return x + 4.2 + type.wide(text, PLAIN) + 6;
  }, area.x);
  y -= 3;
  // 부품마다(조립한 뒤면 모두 함께) 네 방향의 그림을 두 줄로
  const views = viewer ? pictures(s, viewer, photo) : [];
  const drawn: Shot[] = [];
  const half = (area.w - 4) / 2;
  const missing = new Set(s.masks.filter((x) => x.on).map((x) => x.no));
  for (const { row, shots } of views) {
    for (let i = 0; i < shots.length; i += 2) {
      const pair = shots.slice(i, i + 2).map(({ shot, tags }) => { const by = Math.min(half / shot.w, TALL / shot.h); return { shot, tags, w: shot.w * by, h: shot.h * by }; });
      const high = pair.reduce((m, x) => Math.max(m, x.h), 0);
      const name = row && !i ? 5.5 : 0;
      if (y - high - name - 4 < area.y) turn();
      if (name) {
        put(`${row!.no ?? '—'}. ${nameOf(row!)} ×${fmtCount(row!.count)}`, [area.x, (y -= 4.5)], 3, { most: area.w });
        y -= 1;
      }
      pair.forEach(({ shot, tags, w, h }, k) => {
        const x0 = area.x + k * (half + 4) + (half - w) / 2;
        page.picture(drawn.push(shot) - 1, [x0, y - h], w, h);
        const taken: P2[] = [];
        for (const { no, at } of tags) {
          const spot: P2 = [x0 + at[0] * w + 0.9, y - h + at[1] * h];
          // 같은 데에 겹쳐 적지 않는다
          if (taken.some((q) => Math.hypot(q[0] - spot[0], q[1] - spot[1]) < 3.4)) continue;
          taken.push(spot);
          missing.delete(no);
          // 짙은 면 위에서도 읽히게 흰 바탕에
          const wide1 = type.wide(String(no), 2.6);
          page.pen(THIN, [], 0, 1);
          page.fill([[[spot[0] - 0.5, spot[1] - 0.5], [spot[0] + wide1 + 0.5, spot[1] - 0.5], [spot[0] + wide1 + 0.5, spot[1] + 2.6], [spot[0] - 0.5, spot[1] + 2.6]]]);
          page.pen(THIN);
          put(String(no), spot, 2.6);
        }
      });
      y -= high + 3;
    }
  }
  if (drawn.length && missing.size) para(tr(`그림에 번호가 보이지 않는 가릴 데: ${[...missing].join(', ')}`));
  const size = (x: MaskRow): string => (x.why === 'thread' || x.why === 'fit' ? `${dia(x.d!)} · ${tr(`깊이 ${long(x.deep!)}`)} · ${tr(kindOf(x))}` : [...(x.d === null ? [] : x.long === undefined ? [dia(x.d), tr(`감쌀 길이 ${long(x.deep!)}`)] : [tr(`폭 ${long(x.d)}`), tr(`길이 ${long(x.long)}`), tr(`깊이 ${long(x.deep!)}`)]), ...(x.edge ? [tr(`둘레 ${long(x.edge)}`)] : [])].join(' · '));
  const on = s.masks.filter((x) => x.on);
  if (on.length) table(tr('가릴 데'), [['No.', 9, true], [tr('까닭'), 26], [tr('부품'), 0], [tr('치수'), 50], [tr('넓이'), 30, true], [tr('개수'), 12, true]], on.map((x) => [String(x.no), tr(WHY[x.why]), `${x.part ?? '—'}. ${nameOf(x)}`, size(x), `${x.rough ? '≈ ' : ''}${wide(x.area)}`, fmtCount(x.list.length)]));
  const plugs = plugRows(s.masks);
  if (plugs.length) table(tr('마개'), [[tr('지름'), 34, true], [tr('깊이'), 34, true], [tr('관통이나 막힘'), 0], [tr('개수'), 24, true]], plugs.map((x) => [dia(x.d), long(x.deep), tr(x.through ? '관통' : '막힘'), fmtCount(x.count)]));
  if (s.plain.length) table(tr('나사인지 모르는 구멍'), [[tr('부품'), 0], [tr('지름'), 24, true], [tr('깊이'), 26, true], [tr('관통이나 막힘'), 22], [tr('비고'), 46], [tr('개수'), 12, true]], s.plain.map((x) => [`${x.part ?? '—'}. ${nameOf(x)}`, dia(x.d), long(x.deep), tr(x.through ? '관통' : '막힘'), x.tap ? tr(`${x.tap}의 밑구멍 지름과 맞음`) : '', fmtCount(x.list.length)]));
  if (t.gaps.length && u.thick !== null) table(tr('칠한 뒤의 틈'), [[tr('구멍이 난 부품'), 0], [tr('끼우는 부품'), 50], [tr('지름'), 22, true], [tr('지금 틈'), 22, true], [tr('칠한 뒤'), 22, true]], t.gaps.map((g) => [nameOf(s.side(g.hole)), nameOf(s.side(g.pin)), dia(g.d), long(g.now), long(after(g, u.thick!))]));
  table(tr('부품마다'), [['No.', 9, true], [tr('이름'), 0], [tr('개수'), 12, true], [tr(SPLIT.paint), 30, true], [tr(SPLIT.mask), 30, true], [tr(SPLIT.block), 32, true]], s.rows.map((r) => [r.no === null ? '—' : String(r.no), nameOf(r), fmtCount(r.count), ...(r.none ? [tr('칠하지 않음'), '', ''] : [wide(r.paint), wide(r.mask), wide(r.block)])]));
  pages.forEach((p, i) => numberSheet(p, paper, i + 1, pages.length));
  return { text: pdfFile(pages, title, type.fonts, undefined, drawn), type: 'application/pdf', tail: '-coating.pdf', notes: notesOf(s, `칠할 넓이와 가릴 데를 PDF로 저장했습니다: 모두 ${fmtCount(pages.length)}쪽.`) };
}
