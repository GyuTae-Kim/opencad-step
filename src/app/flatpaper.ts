/**
 * 판금 전개도의 파일(588차 — 순수, DOM 없음. 전개도 조각): 문서의 그물 → 알아보는 셈의 입력, 펼친 그림 → DXF와 PDF.
 *
 * - DXF는 실제 크기이고 바깥 윤곽 OUTLINE · 구멍 HOLES · 굽힘선 BEND_UP/BEND_DOWN으로 도면층을 나눈다. 글은 적지 않고(절단기가 글까지 새긴다) K는 맨 앞 주석 줄에 둔다
 * - PDF는 부품 하나가 한 쪽이다: 용지에 맞춘 그림과 전체 치수, 굽힘선마다의 번호, 굽힘 표, 말. 사람이 보고 굽히는 종이라 화면 언어로 적는다(585차 조립 차례와 같은 뜻). 표가 길면 다음 쪽에
 */
import type { Mesh3d } from 'opencad-viewer3d/types';
import type { StepDoc } from './doc';
import { outlineDxf } from './dxf';
import { MM } from './facedxf';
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
/** remark는 파일 맨 앞의 주석(어느 K로 폈는지 — 아스키) */
export function flatDxf(s: FlatSheet, plan: SheetPlan, units: keyof typeof MM, remark: string): string {
  const loops = [
    ...s.loops.map((l) => ({ ...l, layer: l.hole ? 'HOLES' : 'OUTLINE', whole: true as const })),
    ...s.bends.map((b) => ({ segs: [{ kind: 'line' as const, a: b.a, b: b.b }], hole: false, layer: plan.bends[b.no]!.up ? BEND_UP : BEND_DOWN })),
  ];
  return outlineDxf({ loops, size: s.size }, units, remark, LAYERS);
}

/** 종이 한 벌에 적을 것(글은 모두 화면 언어로 옮긴 것) */
export interface FlatPage {
  flat: FlatSheet;
  plan: SheetPlan;
  /** 굽힘마다 표의 몇째 줄인지 */
  rowOf: readonly number[];
  title: string;
  facts: string;
  /** 전체 치수 */
  size: readonly [string, string];
  head: readonly string[];
  rows: readonly (readonly string[])[];
  notes: readonly string[];
}
/** 종이 mm: 제목의 글자 높이와 머리의 높이, 치수가 쓰는 자리, 표의 줄과 칸의 너비, 말의 줄 */
const BIG = 4;
const HEAD = 15;
const DIM = 11;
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

/** 부품마다 한 쪽(표가 길면 이어서 다음 쪽). 용지와 축척은 부품마다 정한다 */
export function flatPdf(list: readonly FlatPage[], ask: SheetAsk, units: keyof typeof MM, type: Type, say: StepWords): { text: string; pages: number; scales: { paper: Paper; scale: number }[] } {
  const name = ask.ink && type.given(ask.ink);
  const draws: ((no: number, all: number) => Page)[] = [];
  const scales: { paper: Paper; scale: number }[] = [];
  const put = (page: Page, text: string | Line, at: P2, h = PLAIN, most = Infinity): void => {
    type.draw(page, typeof text === 'string' ? type.fold(text, h)[0]! : text, at, h, { most });
    page.pen(THIN);
  };
  for (const x of list) {
    const folded = new Map<string, Line[]>();
    const notesIn = (p: Paper): Line[] => {
      let l = folded.get(p.key);
      if (!l) folded.set(p.key, (l = x.notes.flatMap((s) => type.fold(s, PLAIN, areaOf(p).w))));
      return l;
    };
    /** 그림과 한 쪽에 두는 표의 줄 수 */
    const kept = (p: Paper): number => Math.min(x.rows.length, Math.max(4, Math.floor((areaOf(p).h * 0.35) / ROW)));
    const foot = (p: Paper): number => (kept(p) + 1) * ROW + GAP + notesIn(p).length * NOTE;
    const own = x.flat.size.map((v) => v / MM[units]) as P2;
    const { paper, scale, shrink } = choosePaper(ask, own, (s, p) => [Math.max(own[0] * s + 2 * DIM, TABLE), own[1] * s + 2 * DIM + HEAD + foot(p)]);
    scales.push({ paper, scale: scale * shrink });
    const a = areaOf(paper);
    const sheet = (no: number, all: number): Page => {
      const page = blank(paper, { how: 'view', units }, ask, scale * shrink, all > 1 ? `${no}/${all}` : '', { type, name, fonts: undefined, say });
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
    draws.push((no, all) => {
      const page = sheet(no, all);
      const k = (scale * shrink) / MM[units];
      const low = a.y + foot(paper);
      const [w, h] = x.flat.size.map((v) => v * k) as P2;
      const o: P2 = [a.x + (a.w - w) / 2, low + (a.h - HEAD - foot(paper) - h) / 2];
      const go = (p: P2): P2 => [o[0] + p[0] * k, o[1] + p[1] * k];
      page.pen(BOLD);
      for (const l of x.flat.loops) page.stroke(l.segs.map((s) => zoom(s, k, o)), true);
      // 번호는 굽힘선의 가운데를 끊고 그 자리에. 선이 짧으면 끊지 않고 옆에
      for (const b of x.flat.bends) {
        const text = String(x.rowOf[b.no]! + 1);
        const [p, q] = [go(b.a), go(b.b)];
        const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
        const d: P2 = [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
        const half = type.wide(text, NO) / 2;
        const [u, v] = [half + 0.8, NO / 2 + 0.8];
        const gap = Math.min(u / Math.max(Math.abs(d[0]), 1e-9), v / Math.max(Math.abs(d[1]), 1e-9));
        const short = l < 2 * gap + 4;
        const on = (s: number): P2 => [(p[0] + q[0]) / 2 + d[0] * s, (p[1] + q[1]) / 2 + d[1] * s];
        page.pen(THIN, x.plan.bends[b.no]!.up ? UP : DOWN);
        if (short) page.line(p, q);
        else {
          page.line(on(-gap), p);
          page.line(on(gap), q);
        }
        const c = on(0);
        const aside = short ? Math.max(u, v) + 0.5 : 0;
        put(page, text, [c[0] - d[1] * aside - half, c[1] + d[0] * aside - NO / 2], NO);
      }
      page.pen(THIN);
      dimension(page, [o[0], o[1]], [o[0] + w, o[1]], x.size[0], type);
      dimension(page, [o[0], o[1] + h], [o[0], o[1]], x.size[1], type);
      const n = kept(paper);
      table(page, x.rows.slice(0, n), a.y + foot(paper) - GAP / 2);
      notesIn(paper).forEach((l, i, all2) => put(page, l, [a.x, a.y + (all2.length - 1 - i) * NOTE + 0.8]));
      return page;
    });
    const most = Math.max(1, Math.floor((a.h - HEAD) / ROW) - 1);
    for (let i = kept(paper); i < x.rows.length; i += most) {
      const rows = x.rows.slice(i, i + most);
      draws.push((no, all) => {
        const page = sheet(no, all);
        table(page, rows, a.y + a.h - HEAD);
        return page;
      });
    }
  }
  const pages = draws.map((f, i) => f(i + 1, draws.length));
  return { text: pdfFile(pages, ask.name, type.fonts), pages: pages.length, scales };
}

/** 전체 치수 하나: a에서 b로 가는 변의 오른쪽(그림 밖)에 보조선 · 치수선 · 화살촉 · 글. 가로 아니면 세로다 */
function dimension(page: Page, a: P2, b: P2, text: string, type: Type): void {
  const flat = Math.abs(a[1] - b[1]) < Math.abs(a[0] - b[0]);
  const off = (p: P2, d: number): P2 => (flat ? [p[0], p[1] - d] : [p[0] - d, p[1]]);
  const [p, q] = [off(a, 7), off(b, 7)];
  for (const c of [a, b]) page.line(off(c, 1), off(c, 8.5));
  page.line(p, q);
  const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
  const d: P2 = [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
  const tip = (c: P2, s: number): P2[] => [c, [c[0] + s * d[0] * 2.5 - d[1] * 0.42, c[1] + s * d[1] * 2.5 + d[0] * 0.42], [c[0] + s * d[0] * 2.5 + d[1] * 0.42, c[1] + s * d[1] * 2.5 - d[0] * 0.42]];
  if (l > 6) page.fill([tip(p, 1), tip(q, -1)]);
  const wide = type.wide(text, PLAIN);
  if (flat) return type.draw(page, type.fold(text, PLAIN)[0]!, [(p[0] + q[0]) / 2 - wide / 2, p[1] - PLAIN - 1], PLAIN);
  page.text(text, [p[0] - 1 - PLAIN / 2, (p[1] + q[1]) / 2], PLAIN, { mid: true, up: true });
}
