/**
 * 부품 도면 한 벌의 종이(590차 — 순수, DOM 없음. 부품 도면 조각): 쪽마다의 표제란과 첫 쪽의 부품표. 그림은 투영도 워커(partdraw.ts)와 전개도(flatpaper.ts)가 그린 것을 받아 얹는다.
 *
 * - 표제란은 투영도 PDF의 것(projectpdf.ts blank)과 높이가 같다. 그래서 그림을 놓을 자리와 축척이 그 부품만 따로 저장한 투영도와 같다. 너비는 종이 끝까지 써서 부품의 번호 · 이름 · 개수, 재질과 질량, 조립 파일의 이름을 적는다
 * - 부품표의 번호와 개수는 부품표 CSV의 것이고, 줄을 누르면 그 부품의 쪽으로 간다. 그리지 못한 부품은 그 까닭을 이름 밑에 적는다
 * - 사람이 읽는 표라 화면 언어로 적는다(585차 조립 차례와 같은 뜻). 도면 안의 구멍 표는 투영도와 같이 영어다
 */
import type { P2 } from './outline';
import { areaOf, EDGE, type Paper, scaleText, TITLE } from './paper';
import { Page } from './pdf';
import type { Line, Type } from './pdftext';
import { method, PLAIN, THIN } from './projectpdf';
import type { StepWords } from './stepwords';

/** 이 종이에만 쓰는 말(화면 언어로 옮긴 것) */
export interface SetWords {
  say: StepWords;
  material: string;
  mass: string;
}
/** 표제란에 적을 부품: 번호 · 이름 · 개수와 그 밑의 줄(재질 · 질량 …) */
export interface PartHead {
  no: string;
  name: string;
  count: string;
  facts: string;
}
export interface SheetHead {
  /** 조립 파일의 이름과 날짜 */
  file: string;
  date: string;
  /** 단위 글 */
  unit: string;
  /** 부품표의 쪽이면 없다 */
  part?: PartHead;
  scale?: number;
  how?: 'third' | 'first';
}

/** 종이 mm: 이름표 · 작은 줄의 글자 높이, 표제란의 가장 넓은 너비, 쪽 번호의 칸 */
const TINY = 1.6;
const SMALL = 1.9;
const WIDE = 277;
const NUMBER = 17;

const put = (page: Page, type: Type, text: string | Line, at: P2, h: number, { most = Infinity, right = false, tint = 0 } = {}): void => {
  type.draw(page, typeof text === 'string' ? type.fold(text, h)[0]! : text, at, h, { most, right, tint });
  page.pen(THIN);
};
/** 너비에 드는 가장 큰 글자로(least보다 작아지면 글자를 좁힌다) */
const squeeze = (page: Page, type: Type, text: string, at: P2, h: number, least: number, room: number): void => put(page, type, text, at, Math.max(least, Math.min(h, (h * room) / Math.max(type.wide(text, h), 1e-9))), { most: room });

/** 테두리와 표제란만 있는 쪽. 쪽 번호는 모두 몇 쪽인지 안 뒤에 적는다(numberSheet) */
export function emptySheet(p: Paper, x: SheetHead, type: Type, { say }: SetWords): Page {
  const page = new Page(p.w, p.h);
  const [x0, y0, x1, y1] = [EDGE, EDGE, p.w - EDGE, p.h - EDGE];
  const top = y0 + TITLE;
  const from = Math.max(x0, x1 - WIDE);
  page.pen(0.5);
  page.stroke([{ kind: 'poly', pts: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] }], true);
  page.stroke([{ kind: 'poly', pts: [[from, y0], [from, top], [x1, top]] }]);
  page.pen(THIN);
  let at = x1;
  const cell = (wide: number, label: string, value: string): number => {
    at -= wide;
    page.line([at, y0], [at, top]);
    put(page, type, label, [at + 1.5, top - 1.2 - TINY], TINY, { most: wide - 3 });
    squeeze(page, type, value, [at + 1.5, y0 + 3], PLAIN, SMALL, wide - 3);
    return at;
  };
  cell(NUMBER, say.sheet, '');
  cell(22, say.date, x.date);
  cell(14, say.paper, p.name);
  if (x.how) method(page, cell(23, '', ''), y0 + TITLE / 2, x.how === 'third');
  if (x.scale) {
    cell(10, say.unit, x.unit || '-');
    cell(17, say.scale, scaleText(x.scale));
  }
  if (x.part) {
    const { no, name, count, facts } = x.part;
    cell(12, say.qty, count);
    page.line([from + 15, y0], [from + 15, top]);
    put(page, type, say.no, [from + 1.5, top - 1.2 - TINY], TINY, { most: 12 });
    squeeze(page, type, no, [from + 1.5, y0 + 2.6], 4, SMALL, 12);
    const room = at - from - 18;
    squeeze(page, type, name, [from + 16.5, y0 + 8], PLAIN, SMALL, room);
    squeeze(page, type, facts, [from + 16.5, y0 + 4.7], SMALL, TINY, room);
    squeeze(page, type, x.file, [from + 16.5, y0 + 1.5], SMALL, TINY, room);
  } else {
    put(page, type, say.file, [from + 1.5, top - 1.2 - TINY], TINY);
    squeeze(page, type, x.file, [from + 1.5, y0 + 3], PLAIN, TINY, at - from - 3);
  }
  if (x.scale) {
    // 왼쪽 아래 테두리 밖의 눈금: 인쇄한 종이를 자로 재어 축척대로 나왔는지 본다
    for (let i = 0; i <= 5; i++) page.line([x0 + i * 10, y0], [x0 + i * 10, y0 - (i % 5 ? 1.5 : 3)]);
    page.text('50 mm', [x0 + 51.5, y0 - 3], TINY);
  }
  return page;
}
/** 비워 둔 쪽 번호의 칸에 */
export function numberSheet(page: Page, p: Paper, no: number, all: number): void {
  page.pen(THIN);
  page.text(`${no}/${all}`, [p.w - EDGE - NUMBER + 1.5, EDGE + 3], PLAIN, { most: NUMBER - 3 });
}

/** 부품표의 한 줄. notes는 이름 밑에 작게(그리지 못한 까닭 · 표에 없는 구멍 …) */
export interface CoverRow {
  no: string;
  name: string;
  notes: readonly string[];
  material: string;
  mass: string;
  count: string;
}
/** 줄과 칸(종이 mm): 글줄 · 작은 글줄의 높이와 줄의 위아래 여백, 번호 · 재질 · 질량 · 개수 · 쪽의 너비(남는 것은 이름) */
const ROW = 4.2;
const LESS = 3.2;
const AIR = 1.3;
const COLS = { no: 15, material: 36, mass: 24, count: 14, sheet: 15 };
const BIG = 4.5;

/** 부품표를 쪽으로 나눈 것. 몇 쪽인지 안 뒤에야 줄마다의 쪽 번호를 알므로, 그리는 일은 따로다 */
export interface Cover {
  pages: number;
  /** sheetOf는 줄마다 그 부품의 첫 쪽(0부터 — 그리지 않았으면 null)이고, 누를 네모도 함께 돌려준다 */
  draw: (sheetOf: (row: number) => number | null) => { pages: Page[]; links: { page: number; box: number[]; to: number }[] };
}
export function coverOf(p: Paper, head: SheetHead, text: { title: string; facts: string; notes: readonly string[] }, rows: readonly CoverRow[], type: Type, words: SetWords): Cover {
  const a = areaOf(p);
  const name = a.w - COLS.no - COLS.material - COLS.mass - COLS.count - COLS.sheet;
  const cells = rows.map((r) => {
    const names = type.fold(r.name, PLAIN, name - 3);
    const notes = r.notes.flatMap((s) => type.fold(s, SMALL, name - 3));
    const stuff = r.material ? type.fold(r.material, PLAIN, COLS.material - 3) : [];
    return { ...r, names, notes, stuff, high: Math.max(names.length * ROW + notes.length * LESS, stuff.length * ROW) + 2 * AIR };
  });
  const said = text.notes.flatMap((s) => type.fold(s, PLAIN, a.w));
  const under = ROW + 2 * AIR;
  /** 첫 쪽과 다음 쪽들의 머리: 제목, 셈, 말 */
  const lead = [BIG + 9 + said.length * 4.6 + 2, BIG + 4];
  const sheets: { from: number; to: number }[] = [];
  let [from, left] = [0, a.h - lead[0]! - under];
  cells.forEach((c, i) => {
    if (c.high > left && i > from) {
      sheets.push({ from, to: i });
      [from, left] = [i, a.h - lead[1]! - under];
    }
    left -= c.high;
  });
  sheets.push({ from, to: cells.length });
  const edges = [0, COLS.no, COLS.no + name, COLS.no + name + COLS.material, COLS.no + name + COLS.material + COLS.mass, a.w - COLS.sheet, a.w].map((v) => a.x + v);
  return {
    pages: sheets.length,
    draw: (sheetOf) => {
      const links: { page: number; box: number[]; to: number }[] = [];
      const pages = sheets.map(({ from: f, to }, n) => {
        const page = emptySheet(p, head, type, words);
        const y = a.y + a.h;
        put(page, type, text.title, [a.x, y - BIG], BIG, { most: a.w });
        if (!n) {
          put(page, type, text.facts, [a.x, y - BIG - 6], PLAIN, { most: a.w });
          said.forEach((l, i) => put(page, type, l, [a.x, y - BIG - 11 - i * 4.6], PLAIN));
        }
        let top = y - lead[n ? 1 : 0]!;
        const { say, material, mass } = words;
        page.line([a.x, top], [a.x + a.w, top]);
        [say.no, say.name, material, mass, say.qty, say.sheet].forEach((s, i) => put(page, type, s, i < 3 ? [edges[i]! + 1.5, top - AIR - PLAIN - 0.6] : [edges[i + 1]! - 1.5, top - AIR - PLAIN - 0.6], PLAIN, { most: edges[i + 1]! - edges[i]! - 3, right: i > 2 }));
        top -= under;
        page.pen(0.5);
        page.line([a.x, top], [a.x + a.w, top]);
        page.pen(THIN);
        for (let i = f; i < to; i++) {
          const c = cells[i]!;
          const base = top - AIR - PLAIN - 0.6;
          const sheet = sheetOf(i);
          squeeze(page, type, c.no, [edges[0]! + 1.5, base], PLAIN, SMALL, COLS.no - 3);
          c.names.forEach((l, k) => put(page, type, l, [edges[1]! + 1.5, base - k * ROW], PLAIN));
          c.notes.forEach((l, k) => put(page, type, l, [edges[1]! + 1.5, top - AIR - c.names.length * ROW - k * LESS - SMALL - 0.5], SMALL, { tint: 0.35 }));
          c.stuff.forEach((l, k) => put(page, type, l, [edges[2]! + 1.5, base - k * ROW], PLAIN));
          for (const [s, k] of [[c.mass, 4], [c.count, 5], [sheet === null ? '-' : String(sheet + 1), 6]] as const) if (s) put(page, type, s, [edges[k]! - 1.5, base], PLAIN, { most: edges[k]! - edges[k - 1]! - 3, right: true });
          if (sheet !== null) links.push({ page: n, box: [a.x, top - c.high, a.x + a.w, top], to: sheet });
          top -= c.high;
          page.line([a.x, top], [a.x + a.w, top]);
        }
        return page;
      });
      return { pages, links };
    },
  };
}
