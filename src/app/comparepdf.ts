/**
 * 견준 결과를 종이로(570차 — 견주기 탭 「차이 보고서 PDF로 저장」을 누르면 받는 조각): 첫 쪽(두 파일 · 견준 때 · 차이의 수 · 견주는 방법), 차이 목록, 줄마다의 칸(앞 판과 지금의 그림 · 세부 · 달라진 치수와 면).
 *
 * - 글은 견주기 탭과 같은 함수가 만든다(compareview.ts · comparespec.ts): 차례 · 낱말 · 값이 화면과 같다. 줄은 개수로 자르지 않는다
 * - 그림은 줄마다 워커에 묻는다(comparedraw.ts). 받는 대로 종이의 명령으로 바꿔 쥐므로 큰 조립에서도 형상이 쌓이지 않는다
 * - 앞 판과 지금은 색 없이도 갈린다: 앞 판의 달라진 면은 굵은 점선, 지금의 것은 굵은 실선이고, 번호가 아래 목록의 줄과 같다
 * - 용지는 A4 세로. 위아래 여백은 Letter에 100%로 뽑아도 글이 잘리지 않는 만큼이다
 */
import type { DrawnMark, DrawnSide, RowPicture } from './comparedraw';
import type { RowKind } from '../compareparts';
import { fmtCount } from './format';
import { type P2, zoom } from './outline';
import { Page, pdfFile, type Tint } from './pdf';
import type { Bit, Line, Type } from './pdftext';

/** 한 줄의 글 */
export interface PaperRow {
  /** 화면 목록에서의 차례(1부터) */
  no: number;
  kind: RowKind;
  /** 갈래들(「 · 」로 이은 것)과 이름 */
  kinds: string;
  name: string;
  /** 목록에 적는 짧은 세부 */
  brief: readonly Bit[];
  details: readonly string[];
  /** 치수 · 색 · 속성의 줄 다음에 달라진 면의 줄(번호가 1부터 이어진다)과 저마다의 설명 */
  groups: readonly { items: readonly (readonly Bit[])[]; notes: readonly string[] }[];
}
/** 종이 전체의 글(모두 화면 언어) */
export interface PaperText {
  title: string;
  /** 두 파일의 이름(쪽머리) */
  names: string;
  facts: readonly (readonly [string, string])[];
  summary: string;
  kinds: readonly { kind: RowKind; label: string; count: string }[];
  notes: readonly string[];
  /** 절마다의 제목과 글들 */
  guide: readonly (readonly [string, readonly string[]])[];
  list: string;
  /** 목록이 비었으면 그 까닭 */
  empty: string;
  each: string;
  old: string;
  now: string;
  /** 한쪽에만 있는 부품의 빈칸 */
  noOld: string;
  noNow: string;
  /** 그림에 넣지 못한 번호들 앞에 */
  missed: string;
  /** 멀리 옮겨 두 그림을 따로 놓았다 */
  apart: string;
  more: string;
  rows: readonly PaperRow[];
}
/** 갈래의 색과 선 꼴 */
export type Key = (k: RowKind) => { tint: Tint; dash: boolean };

const [W, H] = [210, 297];
const LEFT = 15;
const WIDE = W - 2 * LEFT;
const TOP = 20;
const BOTTOM = 276;
/** 글자(대문자) 높이와 줄 간격 */
const TITLE = 5;
const HEAD = 3;
const BODY = 2.3;
const SMALL = 1.9;
const step = (h: number): number => h * 2;
const GRAY = 0.35;

/** 그림 칸의 너비 · 그림의 가장 큰 높이 · 칸 안의 여백, 번호를 놓는 띠의 너비와 번호 동그라미 */
const CELL = 82;
const TALL = 60;
const PAD = 3;
const LANE = 7;
const BALL = 1.9;
/** 굵은 점선(앞 판의 달라진 면)과 가는 점선(가려진 곳) · 옮기기 전 자리 */
const OLD_DASH = [1.8, 1];
const HID_DASH = [0.4, 0.8];
const WAS_DASH = [1.2, 0.8];
/** 한 번호가 가리키는 곳이 이보다 많으면(구멍 여럿) 하나에만 적는다. 나머지는 같은 굵은 선으로 알아본다 */
const SPOTS = 4;
/** 두 자리가 부품 크기의 이만큼보다 멀면 그림을 저마다 가운데에 놓는다 */
const FAR = 4;

/** 종이의 명령으로 바꾼 그림. 아래 왼쪽이 원점이다 */
export interface Figure {
  h: number;
  old?: string;
  now?: string;
  axes: string;
  /** 번호를 적지 못한 줄: 띠에 자리가 없거나, 달라진 면에 테두리가 없다(온 공 · 고리) */
  missed: number[];
  apart: boolean;
}

/** 줄 하나의 그림을 칸 크기에 맞춰 종이의 명령으로 */
export function figure(pic: RowPicture, kind: RowKind, key: Key): Figure {
  const sides = [pic.old, pic.now].filter((s): s is DrawnSide => !!s);
  const size = (b: DrawnSide['box']): P2 => [b[2] - b[0], b[3] - b[1]];
  const both = sides.reduce((b, s) => [Math.min(b[0], s.box[0]), Math.min(b[1], s.box[1]), Math.max(b[2], s.box[2]), Math.max(b[3], s.box[3])] as DrawnSide['box'], [Infinity, Infinity, -Infinity, -Infinity] as DrawnSide['box']);
  const own = Math.max(...sides.map((s) => Math.hypot(...size(s.box))));
  const apart = Math.hypot(...size(both)) > FAR * own;
  const [w, t] = apart ? [0, 1].map((k) => Math.max(...sides.map((s) => size(s.box)[k]!))) as P2 : size(both);
  const lane = sides.some((s) => s.marks.length) ? LANE : 0;
  const k = Math.min((CELL - 2 * (PAD + lane)) / Math.max(w, 1e-9), (TALL - 2 * PAD) / Math.max(t, 1e-9));
  const h = Math.max(26, t * k + 2 * PAD);
  const color = key(kind).tint;
  const put = (s: DrawnSide, old: boolean): { ops: string; left: number[] } => {
    const b = apart ? s.box : both;
    const by: P2 = [CELL / 2 - ((b[0] + b[2]) / 2) * k, h / 2 - ((b[1] + b[3]) / 2) * k];
    const at = (p: P2): P2 => [by[0] + p[0] * k, by[1] + p[1] * k];
    const page = new Page(CELL, h);
    const lines = (x: DrawnSide, pen: () => void, soft: () => void): void => {
      soft();
      for (const g of x.soft) page.stroke([zoom(g, k, by)]);
      pen();
      for (const g of x.lines) page.stroke([zoom(g, k, by)]);
    };
    // 옮긴 부품의 지금 그림에는 앞 자리를 점선으로 겹친다
    const was = !old && !apart && kind === 'moved' ? pic.old : undefined;
    if (was) lines({ ...was, soft: [] }, () => page.pen(0.18, WAS_DASH, 0, 0.45), () => undefined);
    const whole = kind === 'added' || kind === 'removed' || (kind === 'moved' && !old);
    lines(s, () => page.pen(whole ? 0.3 : 0.18, kind === 'removed' ? OLD_DASH : [], 0, whole ? color : 0), () => page.pen(0.12, [], 0, 0.6));
    if (was) arrow(page, at(was.mid), at(s.mid), color);
    for (const m of s.marks) {
      page.pen(0.22, HID_DASH, 0, color);
      for (const l of m.off) page.stroke([{ kind: 'poly', pts: l.map(at) }]);
    }
    page.pen(0.55, old ? OLD_DASH : [], 0, color);
    for (const m of s.marks) for (const l of m.on) page.stroke([{ kind: 'poly', pts: l.map(at) }]);
    const left = balloons(page, s.marks, at, h);
    page.pen(0.1, [], 0, 0.75);
    page.stroke([{ kind: 'poly', pts: [[0, 0], [CELL, 0], [CELL, h], [0, h], [0, 0]] }], true);
    return { ops: page.ops(), left };
  };
  const [old, now] = [pic.old && put(pic.old, true), pic.now && put(pic.now, false)];
  // 한쪽에라도 적었으면 된다
  const said = (x: typeof old, s: DrawnSide | undefined): number[] => (x && s ? s.marks.map((m) => m.no).filter((n) => !x.left.includes(n)) : []);
  const done = new Set([...said(old, pic.old), ...said(now, pic.now)]);
  const missed = [...new Set([...(old?.left ?? []), ...(now?.left ?? [])])].filter((n) => !done.has(n)).sort((a, b) => a - b);
  return { h, ...(old ? { old: old.ops } : {}), ...(now ? { now: now.ops } : {}), axes: triad(pic.axes), missed, apart: apart && sides.length > 1 };
}

/** 앞 자리의 가운데에서 지금 자리의 가운데로 */
function arrow(page: Page, a: P2, b: P2, tint: Tint): void {
  const d: P2 = [b[0] - a[0], b[1] - a[1]];
  const l = Math.hypot(...d);
  if (l < 2) return;
  const u: P2 = [d[0] / l, d[1] / l];
  page.pen(0.35, [], 0, tint);
  page.line(a, [b[0] - u[0], b[1] - u[1]]);
  page.fill([[b, [b[0] - 2 * u[0] - 0.7 * u[1], b[1] - 2 * u[1] + 0.7 * u[0]], [b[0] - 2 * u[0] + 0.7 * u[1], b[1] - 2 * u[1] - 0.7 * u[0]], b]]);
}

/** 서로 닿지 않는 곳마다의 점들: 차지한 네모가 겹치는 선을 한 곳으로 묶는다 */
function spotsOf(lines: readonly P2[][]): P2[][] {
  const out: { box: DrawnSide['box']; pts: P2[] }[] = [];
  for (let pts of lines) {
    let box = pts.reduce<DrawnSide['box']>((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [Infinity, Infinity, -Infinity, -Infinity]);
    for (;;) {
      const i = out.findIndex(({ box: o }) => o[0] <= box[2] && box[0] <= o[2] && o[1] <= box[3] && box[1] <= o[3]);
      if (i < 0) break;
      const [o] = out.splice(i, 1);
      box = [Math.min(o!.box[0], box[0]), Math.min(o!.box[1], box[1]), Math.max(o!.box[2], box[2]), Math.max(o!.box[3], box[3])];
      pts = o!.pts.concat(pts);
    }
    out.push({ box, pts });
  }
  return out.map((o) => o.pts);
}

/** 번호를 그림 양쪽의 띠에 놓고 달라진 면의 테두리까지 선을 잇는다. 놓을 자리나 이을 테두리가 없는 번호를 돌려준다 */
function balloons(page: Page, marks: readonly DrawnMark[], at: (p: P2) => P2, h: number): number[] {
  const gap = 2 * BALL + 0.5;
  const room = Math.floor((h - 1) / gap);
  const [left, bare]: number[][] = [[], []];
  const lanes: { no: number; pts: P2[] }[][] = [[], []];
  /** 가까운 띠에. 차면 건너편에 */
  const seat = (no: number, pts: P2[]): boolean => {
    const near = pts.reduce((n, p) => n + p[0], 0) / pts.length < CELL / 2 ? 0 : 1;
    const to = [near, 1 - near].find((i) => lanes[i]!.length < room);
    if (to !== undefined) lanes[to]!.push({ no, pts });
    return to !== undefined;
  };
  const items = marks.flatMap(({ no, on, off }) => {
    const spots = spotsOf((on.length ? on : off).map((l) => l.map(at)));
    if (spots.length) return [{ no, spots }];
    bare.push(no);
    return [];
  });
  for (const { no, spots } of items) if (!seat(no, spots[0]!)) left.push(no);
  // 떨어진 곳이 몇이면 곳마다 같은 번호를
  if (!left.length) for (const { no, spots } of items) if (spots.length <= SPOTS) for (const s of spots.slice(1)) seat(no, s);
  lanes.forEach((list, i) => {
    const x = i ? CELL - BALL - 0.8 : BALL + 0.8;
    // 띠에 가장 가까운 점에 잇는다
    const row = list.map(({ no, pts }) => ({ no, to: pts.reduce((a, b) => ((i ? b[0] > a[0] : b[0] < a[0]) ? b : a)), y: 0 })).sort((a, b) => a.to[1] - b.to[1]);
    let low = BALL + 0.5;
    for (const r of row) low = (r.y = Math.max(low, Math.min(h - BALL - 0.5, r.to[1]))) + gap;
    let high = h - BALL - 0.5;
    for (const r of [...row].reverse()) high = (r.y = Math.min(high, r.y)) - gap;
    for (const { no, to, y } of row) {
      page.pen(0.13, [], 0, 0.25);
      const [dx, dy] = [to[0] - x, to[1] - y];
      const l = Math.hypot(dx, dy) || 1;
      page.line([x + (dx / l) * BALL, y + (dy / l) * BALL], to);
      page.stroke([{ kind: 'conic', c: [x, y], u: [BALL, 0], v: [0, BALL], t0: 0, t1: 2 * Math.PI }], true);
      page.fill([Array.from({ length: 13 }, (_, k): P2 => [to[0] + 0.4 * Math.cos((k * Math.PI) / 6), to[1] + 0.4 * Math.sin((k * Math.PI) / 6)])]);
      page.pen(0.13, [], 0, 0);
      page.text(String(no), [x, y], 1.8, { mid: true, most: 2.9 });
    }
  });
  return [...left!, ...bare!];
}

/** 보는 방향: 세 축이 그림에서 향하는 쪽 */
function triad(axes: RowPicture['axes']): string {
  const page = new Page(16, 16);
  axes.forEach((a, i) => {
    page.pen(0.2, [], 0, 0.3);
    page.line([8, 8], [8 + 5 * a[0], 8 + 5 * a[1]]);
    page.text('XYZ'[i]!, [8 + 6.6 * a[0], 8 + 6.6 * a[1]], 1.5, { mid: true });
  });
  return page.ops();
}

/** 쪽을 위에서 아래로 채우는 붓. y는 위 끝에서 잰 mm */
class Flow {
  readonly pages: Page[] = [];
  page!: Page;
  y = TOP;
  constructor(private readonly type: Type) {
    this.turn();
  }
  turn(): void {
    this.pages.push((this.page = new Page(W, H)));
    this.y = TOP;
  }
  /** h만큼 들지 않으면 다음 쪽으로. 넘겼으면 true */
  need(h: number): boolean {
    if (this.y + h <= BOTTOM || this.y === TOP) return false;
    this.turn();
    return true;
  }
  /** 줄들을 x에서. 줄마다 쪽을 넘긴다 */
  lines(list: readonly Line[], x: number, h: number, tint: Tint = 0): void {
    for (const l of list) {
      this.need(step(h));
      this.type.draw(this.page, l, [x, H - this.y - h * 1.45], h, { tint });
      this.y += step(h);
    }
  }
  text(s: string | readonly Bit[], h: number, tint: Tint = 0, x = LEFT): void {
    this.lines(this.type.fold(s, h, LEFT + WIDE - x), x, h, tint);
  }
}

/** 갈래의 견본: 3D와 같은 색의 짧은 선, 빠짐은 점선 */
function sample(f: Flow, k: ReturnType<Key>, x: number, h: number): void {
  const y = H - f.y - h * 0.95;
  f.page.pen(0.9, k.dash ? [1.5, 0.9] : [], 0, k.tint);
  f.page.line([x + 0.5, y], [x + 6, y]);
}

/** 종이 한 벌. figures는 줄마다의 그림(목록의 차례대로 — 없으면 그림을 넣지 않은 줄, 글이면 그리지 못한 까닭) */
export function paperPdf(t: PaperText, figures: readonly (Figure | string | undefined)[], type: Type, key: Key): { text: string; pages: number } {
  const cards = new Flow(type);
  const at = t.rows.map((row, i) => card(cards, t, row, figures[i], type, key));
  // 목록의 쪽 번호는 앞쪽이 몇 쪽인지 알고 나서 적는다
  const front = new Flow(type);
  const later: ((lead: number) => void)[] = [];
  front.text(t.title, TITLE);
  front.y += 2;
  const facts = Math.max(...t.facts.map(([k]) => type.wide(k, BODY))) + 4;
  for (const [k, v] of t.facts) {
    front.need(step(BODY));
    type.draw(front.page, type.fold(k, BODY)[0]!, [LEFT, H - front.y - BODY * 1.45], BODY, { tint: GRAY });
    front.text(v, BODY, 0, LEFT + facts);
  }
  front.y += 3;
  front.text(t.summary, BODY);
  front.y += 1;
  const counts = LEFT + 13 + Math.max(0, ...t.kinds.map((k) => type.wide(k.label, BODY)));
  for (const { kind, label, count } of t.kinds) {
    front.need(step(BODY));
    sample(front, key(kind), LEFT, BODY);
    type.draw(front.page, type.fold(label, BODY)[0]!, [LEFT + 9, H - front.y - BODY * 1.45], BODY);
    front.text(count, BODY, 0, counts);
  }
  if (t.notes.length) front.y += 1.5;
  for (const n of t.notes) front.text(n, BODY);
  for (const [title, list] of t.guide) {
    front.y += 3;
    front.need(step(HEAD) + step(SMALL));
    front.text(title, HEAD);
    for (const s of list) front.text(s, SMALL, GRAY);
  }
  front.y += 5;
  front.need(step(HEAD) + 2 * step(BODY));
  front.text(t.list, HEAD);
  front.y += 1;
  if (!t.rows.length) front.text(t.empty, BODY);
  t.rows.forEach((row, i) => {
    const head = type.fold(row.name, BODY, WIDE - 30);
    const brief = type.fold([row.kinds, ...(row.brief.length ? [' · ', ...row.brief] : [])], SMALL, WIDE - 30);
    front.need(Math.min(60, head.length * step(BODY) + brief.length * step(SMALL)) + 1);
    const y = H - front.y - BODY * 1.45;
    const page = front.page;
    type.draw(page, type.fold(fmtCount(row.no), BODY)[0]!, [LEFT + 8, y], BODY, { right: true, most: 8 });
    sample(front, key(row.kind), LEFT + 10, BODY);
    later.push((lead) => type.draw(page, type.fold(fmtCount(lead + at[i]!), SMALL)[0]!, [LEFT + WIDE, y], SMALL, { right: true, tint: GRAY }));
    front.lines(head, LEFT + 19, BODY);
    front.lines(brief, LEFT + 19, SMALL, GRAY);
    front.y += 1;
  });
  const pages = [...front.pages, ...(t.rows.length ? cards.pages : [])];
  for (const go of later) go(front.pages.length);
  pages.forEach((page, i) => {
    const y = H - 14;
    const n = `${fmtCount(i + 1)} / ${fmtCount(pages.length)}`;
    const most = WIDE - type.wide(n, SMALL) - 6;
    if (i) {
      const [l, more] = type.fold(t.names, SMALL, most);
      type.draw(page, more ? type.fold(`${l!.units.map((u) => u.s).join('')}…`, SMALL)[0]! : l!, [LEFT, y], SMALL, { tint: GRAY, most });
    }
    type.draw(page, type.fold(n, SMALL)[0]!, [LEFT + WIDE, y], SMALL, { right: true, tint: GRAY });
  });
  return { text: pdfFile(pages, `${t.title}: ${t.names}`, type.fonts), pages: pages.length };
}

/** 줄 하나의 칸. 시작한 쪽(1부터)을 돌려준다 */
function card(f: Flow, t: PaperText, row: PaperRow, fig: Figure | string | undefined, type: Type, key: Key): number {
  if (row === t.rows[0]) f.text(t.each, HEAD);
  const head = type.fold(row.name, HEAD, WIDE - 24);
  const kinds = type.fold(row.kinds, SMALL, WIDE - 24);
  const pic = typeof fig === 'object' ? fig : undefined;
  const hints = [...(pic?.apart ? [t.apart] : []), ...(pic?.missed.length ? [`${t.missed} ${pic.missed.join(', ')}`] : []), ...(typeof fig === 'string' ? [fig] : [])].map((s) => type.fold(s, SMALL, WIDE));
  const details = row.details.map((s) => type.fold(s, BODY, WIDE));
  const groups = row.groups.map((g) => ({ items: g.items.map((s) => type.fold(s, BODY, WIDE - 9)), notes: g.notes.map((s) => type.fold(s, SMALL, WIDE - 9)) }));
  const sum = (list: readonly (readonly Line[])[], h: number): number => list.reduce((n, l) => n + l.length, 0) * step(h);
  const start = 6 + head.length * step(HEAD) + kinds.length * step(SMALL) + (pic ? step(SMALL) + pic.h + 3 : 0) + sum(hints, SMALL);
  const rest = sum(details, BODY) + groups.reduce((n, g) => n + (g.items.length ? 1.5 : 0) + sum(g.items, BODY) + sum(g.notes, SMALL), 0);
  // 한 쪽에 드는 칸은 가르지 않는다. 더 길면 그림까지는 한 쪽에 두고 글을 이어 간다
  const most = BOTTOM - (row === t.rows[0] ? f.y : TOP);
  f.need(start + rest <= most ? start + rest : Math.min(most, start + step(BODY)));
  if (f.y > TOP) {
    f.y += 3;
    f.page.pen(0.15, [], 0, 0.6);
    f.page.line([LEFT, H - f.y], [LEFT + WIDE, H - f.y]);
    f.y += 3;
  }
  const on = f.pages.length;
  type.draw(f.page, type.fold(fmtCount(row.no), HEAD)[0]!, [LEFT, H - f.y - HEAD * 1.45], HEAD, { most: 12 });
  sample(f, key(row.kind), LEFT + 14, HEAD);
  f.lines(head, LEFT + 24, HEAD);
  f.lines(kinds, LEFT + 24, SMALL, GRAY);
  if (pic) {
    f.y += 1;
    const right = LEFT + WIDE - CELL;
    const top = f.y;
    const cell = (x: number, name: string, ops: string | undefined, none: string): void => {
      f.y = top;
      f.text(name, SMALL, GRAY, x);
      if (ops) f.page.place(ops, [x, H - f.y - pic.h]);
      else {
        const l = type.fold(none, SMALL, CELL);
        f.y += (pic.h - l.length * step(SMALL)) / 2;
        for (const s of l) {
          type.draw(f.page, s, [x + (CELL - (s.w * SMALL) / 718) / 2, H - f.y - SMALL * 1.45], SMALL, { tint: GRAY });
          f.y += step(SMALL);
        }
      }
    };
    // 모양과 자리가 같은 줄은 지금 것 하나만
    const one = row.kind === 'spec' || row.kind === 'renamed';
    if (!one) cell(LEFT, t.old, pic.old, t.noOld);
    cell(one ? LEFT : right, t.now, pic.now, t.noNow);
    f.y = top + step(SMALL) + pic.h + 2;
    f.page.place(pic.axes, [LEFT + CELL, H - f.y + 2]);
  }
  // 다음 쪽으로 이어지면 어느 부품인지 다시 적는다
  const flow = (list: readonly Line[], x: number, h: number, tint: Tint = 0, no = 0): void => {
    list.forEach((l, i) => {
      if (f.need(step(h))) f.text(`${fmtCount(row.no)}. ${row.name} ${t.more}`, SMALL, GRAY);
      if (no && !i) type.draw(f.page, type.fold(String(no), h)[0]!, [LEFT + 6, H - f.y - h * 1.45], h, { right: true, tint: GRAY });
      f.lines([l], x, h, tint);
    });
  };
  for (const l of hints) flow(l, LEFT, SMALL, GRAY);
  for (const l of details) flow(l, LEFT, BODY);
  let no = 0;
  for (const { items, notes } of groups) {
    if (items.length) f.y += 1.5;
    for (const l of items) flow(l, LEFT + 9, BODY, 0, ++no);
    for (const l of notes) flow(l, LEFT + 9, SMALL, GRAY);
  }
  return on;
}
