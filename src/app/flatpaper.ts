/**
 * 판금 전개도의 파일(588차 — 순수, DOM 없음. 전개도 조각): 문서의 그물 → 알아보는 셈의 입력, 펼친 그림 → DXF와 PDF.
 *
 * - DXF는 실제 크기이고 바깥 윤곽 OUTLINE · 구멍 HOLES · 굽힘선 BEND_UP/BEND_DOWN으로 도면층을 나눈다. 글은 적지 않고(절단기가 글까지 새긴다) K는 맨 앞 주석 줄에 둔다
 * - PDF는 부품 하나가 한 쪽이다: 용지에 맞춘 그림과 전체 치수 · 굽힘선의 자리(589차 — flatdims.ts), 굽힘선마다의 번호, 굽힘 표, 말. 사람이 보고 굽히는 종이라 화면 언어로 적는다(585차 조립 차례와 같은 뜻). 표가 길면 다음 쪽에
 */
import type { Mesh3d } from 'opencad-viewer3d/types';
import type { StepDoc } from './doc';
import { outlineDxf } from './dxf';
import { MM } from './facedxf';
import { type BendDims, type Box, type DimPlan, drawDims, planDims, tip } from './flatdims';
import { placeTags, type Tag } from './flattags';
import { shapeOf } from './holetable';
import { finish, type P2, type Piece, type Seg, zoom } from './outline';
import { areaOf, choosePaper, type Paper, type SheetAsk } from './paper';
import { type Page, pdfFile } from './pdf';
import type { Line, Type } from './pdftext';
import { blank, PLAIN, THIN } from './projectpdf';
import { type FlatSheet, flatten, mirrored, type SheetPlan, type SheetSeg } from './sheetflat';
import type { SheetShape } from './sheetmetal';
import type { StepWords } from './stepwords';

/** 그물 하나 → 알아보는 셈의 입력. 닫힌 입체가 아니거나 표가 없으면 null */
export function sheetShape(d: Pick<StepDoc, 'scene' | 'faces' | 'edges'>, m: Mesh3d): SheetShape | null {
  const e = d.edges?.tables[d.edges.tableOf.get(m.id) ?? -1];
  const s = shapeOf(m, d.faces?.tables[d.faces.tableOf.get(m.id) ?? -1], e, d.faces?.kinds ?? [], d.edges?.kinds ?? []);
  return s && e ? { ...s, ...(e.curveStart && e.curves ? { curveStart: e.curveStart, curves: e.curves } : {}), mm: MM[d.scene.units] } : null;
}

/** 나눠 적은 원호를 하나로 잇고 이웃한 끝점을 붙인다(outline.ts) */
export const tidy = (l: SheetSeg[]): Seg[] => finish(l as unknown as Piece[], (r) => r * 1e-4).segs;
/** 펼친 그림. mirror는 거울에 비친 자리의 부품. 펼치면 겹치면 null */
export function layFlat(plan: SheetPlan, wide: (bend: number) => number, mirror = false): FlatSheet | null {
  const flat = flatten(plan, wide, tidy);
  return flat && mirror ? mirrored(flat) : flat;
}

/** 굽힘선의 두 층: 보이는 면 쪽으로 올라오는 것과 내려가는 것 */
export const BEND_UP = 'BEND_UP';
export const BEND_DOWN = 'BEND_DOWN';
const LAYERS = [
  { name: 'OUTLINE', color: 7, weight: 35 },
  { name: 'HOLES', color: 1, weight: 35 },
  { name: BEND_UP, color: 5, dashed: 'CENTER', weight: 18 },
  { name: BEND_DOWN, color: 3, dashed: true, weight: 18 },
] as const;
/** 607차: 접는 차례의 번호를 적는 도면층 */
export const BEND_ORDER = 'BEND_ORDER';
/** remark는 파일 맨 앞의 주석(어느 K로 폈는지 — 아스키). order는 굽힘선에 적을 차례의 번호(접는 차례 — foldpaper.ts). 없으면 글이 없다 */
export function flatDxf(s: FlatSheet, plan: SheetPlan, units: keyof typeof MM, remark: string, order?: readonly { at: P2; h: number; text: string; mid: true }[]): string {
  const loops = [
    ...s.loops.map((l) => ({ ...l, layer: l.hole ? 'HOLES' : 'OUTLINE', whole: true as const })),
    ...s.bends.map((b) => ({ segs: [{ kind: 'line' as const, a: b.a, b: b.b }], hole: false, layer: plan.bends[b.no]!.up ? BEND_UP : BEND_DOWN })),
  ];
  return order ? outlineDxf({ loops, size: s.size }, units, remark, [...LAYERS, { name: BEND_ORDER, color: 2, weight: 18 }], undefined, { layer: BEND_ORDER, list: order }) : outlineDxf({ loops, size: s.size }, units, remark, LAYERS);
}

/** 종이 한 벌에 적을 것(글은 모두 화면 언어로 옮긴 것) */
export interface FlatPage {
  flat: FlatSheet;
  plan: SheetPlan;
  /** 굽힘마다 표의 몇째 줄인지 */
  rowOf: readonly number[];
  title: string;
  facts: string;
  /** 전체 치수와, 굽힘선의 자리 */
  size: readonly [string, string];
  dims: BendDims;
  /** 자리를 적지 못한 굽힘선이 있을 때의 말 */
  lost: (n: number) => string;
  head: readonly string[];
  rows: readonly (readonly string[])[];
  notes: readonly string[];
}
/** 종이 mm: 제목의 글자 높이와 머리의 높이, 표의 줄과 칸의 너비, 말의 줄 */
const BIG = 4;
const HEAD = 15;
const ROW = 5.5;
const CELLS = [16, 14, 36, 34, 34, 34];
const TABLE = CELLS.reduce((n, v) => n + v, 0);
const NOTE = 4.6;
const GAP = 6;
/** 번호 글자의 높이와, 선 굵기 · 꼴(윤곽, 위로 굽힘, 아래로 굽힘) */
const NO = 2.8;
const BOLD = 0.5;
const UP = [8, 1.5, 1.5, 1.5];
const DOWN = [2.5, 1.5];

/** 번호의 둘레와 자리(종이 mm — flattags.ts). 치수가 왼쪽과 아래에 있다 */
const tagsOf = (x: Pick<FlatPage, 'flat' | 'rowOf'>, k: number, type: Type): Tag[] => placeTags(x.flat, k, (no) => String(x.rowOf[no]! + 1), { size: (s) => [type.wide(s, NO) / 2 + 0.8, NO / 2 + 0.8], stub: 2, aside: 0.5, lead: 3.5, near: 40, dims: true });
const boxesOf = (l: readonly Tag[]): Box[] => l.flatMap((t) => t.box ?? []);

export function flatPdf(list: readonly FlatPage[], ask: SheetAsk, units: keyof typeof MM, type: Type, say: StepWords): { text: string; pages: number; scales: { paper: Paper; scale: number }[]; lost: number } {
  const { pages, ...rest } = flatSheets(list, ask, units, type, say);
  return { ...rest, text: pdfFile(pages.map((x) => x.page), ask.name, type.fonts), pages: pages.length };
}
/** 부품마다 한 쪽(표가 길면 이어서 다음 쪽). 용지와 축척은 부품마다 정한다. empty를 주면 표제란까지 그린 빈 쪽을 거기서 받는다(부품 도면 한 벌 — 590차) */
export function flatSheets(list: readonly FlatPage[], ask: SheetAsk, units: keyof typeof MM, type: Type, say: StepWords, empty?: (paper: Paper, scale: number) => Page): { pages: { page: Page; paper: Paper }[]; scales: { paper: Paper; scale: number }[]; lost: number } {
  const name = ask.ink && type.given(ask.ink);
  const draws: { paper: Paper; draw: (no: number, all: number) => Page }[] = [];
  const scales: { paper: Paper; scale: number }[] = [];
  let lost = 0;
  const put = (page: Page, text: string | Line, at: P2, h = PLAIN, most = Infinity): void => {
    type.draw(page, typeof text === 'string' ? type.fold(text, h)[0]! : text, at, h, { most });
    page.pen(THIN);
  };
  for (const x of list) {
    /** 축척마다의 번호와 치수의 자리 */
    const laid = new Map<number, { tags: Tag[]; dims: DimPlan }>();
    const layAt = (s: number): { tags: Tag[]; dims: DimPlan } => {
      let had = laid.get(s);
      if (!had) {
        const tags = tagsOf(x, s / MM[units], type);
        laid.set(s, (had = { tags, dims: planDims(x.dims, x.flat, s / MM[units], boxesOf(tags), tags.flatMap((t) => (t.lead ? [t.lead.line] : []))) }));
      }
      return had;
    };
    const folded = new Map<string, Line[]>();
    const notesIn = (p: Paper, n: number): Line[] => {
      const key = `${p.key} ${n}`;
      let l = folded.get(key);
      if (!l) folded.set(key, (l = [...x.notes, ...(n ? [x.lost(n)] : [])].flatMap((s) => type.fold(s, PLAIN, areaOf(p).w))));
      return l;
    };
    /** 그림과 한 쪽에 두는 표의 줄 수 */
    const kept = (p: Paper): number => Math.min(x.rows.length, Math.max(4, Math.floor((areaOf(p).h * 0.35) / ROW)));
    const foot = (p: Paper, n: number): number => (kept(p) + 1) * ROW + GAP + notesIn(p, n).length * NOTE;
    const own = x.flat.size.map((v) => v / MM[units]) as P2;
    const { paper, scale, shrink } = choosePaper(ask, own, (s, p) => {
      const { pad, lost: n } = layAt(s).dims;
      return [Math.max(own[0] * s + pad[0] + pad[2], TABLE), own[1] * s + pad[1] + pad[3] + HEAD + foot(p, n)];
    });
    const { tags, dims } = layAt(scale * shrink);
    const notes = notesIn(paper, dims.lost);
    const under = foot(paper, dims.lost);
    lost += dims.lost;
    scales.push({ paper, scale: scale * shrink });
    const a = areaOf(paper);
    const sheet = (no: number, all: number): Page => {
      const page = empty?.(paper, scale * shrink) ?? blank(paper, { how: 'view', units }, ask, scale * shrink, all > 1 ? `${no}/${all}` : '', { type, name, fonts: undefined, say });
      put(page, x.title, [a.x, a.y + a.h - BIG], BIG, a.w);
      put(page, x.facts, [a.x, a.y + a.h - BIG - 6], PLAIN, a.w);
      return page;
    };
    const table = (page: Page, rows: readonly (readonly string[])[], top: number): void => {
      [x.head, ...rows].forEach((cells, i) => {
        const y = top - i * ROW;
        page.line([a.x, y - ROW], [a.x + TABLE, y - ROW]);
        let at = a.x;
        cells.forEach((c, k) => {
          put(page, c, [at + 1.5, y - ROW + 1.6], PLAIN, CELLS[k]! - 3);
          at += CELLS[k]!;
        });
      });
      page.line([a.x, top], [a.x + TABLE, top]);
    };
    const add = (draw: (no: number, all: number) => Page): void => {
      draws.push({ paper, draw });
    };
    add((no, all) => {
      const page = sheet(no, all);
      const k = (scale * shrink) / MM[units];
      const [w, h] = x.flat.size.map((v) => v * k) as P2;
      const [left, low, right, top] = dims.pad;
      const o: P2 = [a.x + left + (a.w - left - right - w) / 2, a.y + under + low + (a.h - HEAD - under - low - top - h) / 2];
      page.pen(BOLD);
      for (const l of x.flat.loops) page.stroke(l.segs.map((s) => zoom(s, k, o)), true);
      const go = (p: P2): P2 => [o[0] + p[0], o[1] + p[1]];
      for (const t of tags) {
        page.pen(THIN, x.plan.bends[t.no]!.up ? UP : DOWN);
        for (const [p, q] of t.lines) page.line(go(p), go(q));
        if (t.lead) {
          const [p, q] = t.lead.line.map(go) as [P2, P2];
          const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
          page.pen(THIN);
          page.line(p, q);
          // 굽힘선을 늘인 것이 아니면 어느 선을 가리키는지 화살촉으로
          if (!t.lead.along) page.fill([tip(p, [(q[0] - p[0]) / l, (q[1] - p[1]) / l])]);
        }
        if (!t.box) continue;
        const c = go(t.box.c);
        put(page, t.text, [c[0] - type.wide(t.text, NO) / 2, c[1] - NO / 2], NO);
      }
      page.pen(THIN);
      drawDims(page, dims, x.flat, k, o, x.size, boxesOf(tags));
      const n = kept(paper);
      table(page, x.rows.slice(0, n), a.y + under - GAP / 2);
      notes.forEach((l, i) => put(page, l, [a.x, a.y + (notes.length - 1 - i) * NOTE + 0.8]));
      return page;
    });
    const most = Math.max(1, Math.floor((a.h - HEAD) / ROW) - 1);
    for (let i = kept(paper); i < x.rows.length; i += most) {
      const rows = x.rows.slice(i, i + most);
      add((no, all) => {
        const page = sheet(no, all);
        table(page, rows, a.y + a.h - HEAD);
        return page;
      });
    }
  }
  return { pages: draws.map(({ paper, draw }, i) => ({ paper, page: draw(i + 1, draws.length) })), scales, lost };
}
