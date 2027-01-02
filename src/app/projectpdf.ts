/**
 * 투영도 → 용지와 축척을 맞춘 벡터 PDF(565차 — 순수, DOM 없음. 투영도 워커 조각). 그림의 선 · 중심선 · 치수 · 꼬리표 · 표는 DXF와 같은 셈(projectdxf.ts의 gather · arrange · finish, holesheet.ts)의
 * 같은 목록에서 나온다. 다른 것은 용지 1 mm가 도면 단위로 얼마인지를 축척에서 바로 준다는 것뿐이라, 글자 · 화살촉 · 중심선이 나온 길이는 어느 축척에서도 종이에서 같은 크기이고 겹치지 않는 자리도
 * 그 축척에서 다시 찾는다. 선 굵기는 도면층의 굵기, 색은 흑백 프린터에서도 읽히게 검정(접선 모서리만 회색)이다.
 * 584차: 쪽을 만드는 일(projectionPages)과 파일로 묶는 일을 갈라, 조립 차례(steppdf.ts)의 마지막 쪽이 같은 길을 쓴다
 * 585차: 조립 차례의 쪽들은 표제란과 부품표까지 화면 언어로 적는다(Lettering.say — 다른 투영도는 영어 그대로)
 * 구멍 표는 그림의 오른쪽, 아래, 돌린 용지, 남은 빈 네모(594차) 차례로 자리를 찾고, 없으면 다음 쪽에 적는다. 579차: 부품표도 같은 셈으로 구멍 표보다 먼저 자리를 찾고, 다음 쪽들에서도 앞이다
 */
import { addChanges, type ChangePlan, planChanges } from './changewords';
import { CLEAR, type Closeup, nooks, roomFor } from './closeup';
import { dimBox } from './dims';
import { DIM_LAYER, type DrawLayer } from './dxf';
import { addTable, type Grid, type Plan, planTable, planWidth, type Sheet, wordBox } from './holesheet';
import { extremes, type P2, type Seg, zoom } from './outline';
import { areaOf, choosePaper, EDGE, type Paper, PAPERS, SCALES, scaleText, type SheetAsk, type SheetUsed, TITLE, TITLE_WIDE } from './paper';
import { addParts, PARTS, type PartsPlan, planParts } from './partsheet';
import { CAP, type MoreFonts, Page, pdfFile, textWide } from './pdf';
import { type Line, Type } from './pdftext';
import { ENGLISH, PLAIN_TEXT, type StepWords } from './stepwords';
import { type Arranged, arrange, changeRows, finish, gather, type Gathered, type Job, layersOf, NOTHING, type ProjectDone, PREVIOUS, projectionDxf, settle, spreadOut, tally, UNIT } from './projectdxf';

/** 끊긴 선의 꼴(종이 mm): 숨은 선, 중심선(긴 선 · 틈 · 짧은 선 · 틈) */
const DASH = [3, 1];
const CHAIN = [6, 1, 1, 1];
/** 앞 판에만 있는 선(595차): 숨은 선보다 잘게 */
const OLD = [1.4, 0.9];
/** 표제란 · 눈금의 글자 높이와 가는 선 */
const SMALL = 1.6;
export const PLAIN = 2.5;
export const THIN = 0.25;
const TABLE = 'HOLE_TABLE';
/** 한 쪽에 잇달아 적는 두 표 사이 */
const AFTER = 8;
/** 단을 늘려 볼 때 한 번에 낮추는 높이(표의 한 줄보다 작게) */
const STEP = 2.5;
/** 그림과 표 사이(holesheet.ts가 표를 놓는 거리) */
export const between = (p: Grid): number => planWidth(p) - p.size[0];

/** 투영도 워커가 부른다: 용지를 골랐으면 PDF, 아니면 DXF */
export const drawProjection = (r: Job, progress?: (done: number, total: number) => void): ProjectDone => (r.sheet ? projectionPdf(r, r.sheet, progress) : projectionDxf(r, progress));

/** 쪽마다 쓰는 글: 부품 이름의 글자는 화면 쪽이 딴 윤곽선으로 그리고, name은 표제란의 파일 이름 */
export interface Lettering {
  type: Type;
  name: Line | undefined;
  /** 파일에 넣을 글꼴(기본 글꼴만 쓰면 없다) */
  fonts: MoreFonts | undefined;
  /** 표제란 · 부품표의 말 */
  say: StepWords;
  /** 부품 도면 한 벌(590차 — partdraw.ts): 표제란은 화면 쪽이 그리므로 빈 쪽을 주고, 첫 쪽을 다 그린 뒤 남은 자리에 더 그린다. busy는 그린 것들의 상자(종이 mm) */
  own?: { page: (p: Paper) => Page; more: (x: { g: Gathered; page: Page; paper: Paper; busy: number[][]; k: number; d: Arranged; loops: Arranged['loops']; go: (p: P2) => P2 }) => void };
}
export function lettering({ items, order }: Job, { ink }: SheetAsk): Lettering {
  const inks = items?.inks;
  const type = new Type(inks ? { wide: (s) => inks[s]?.wide ?? 0, ink: (s) => inks[s] ?? null } : null);
  const name = ink && type.given(ink);
  return { type, name, fonts: name || inks ? type.fonts : undefined, say: order?.say ?? ENGLISH };
}
/** 앱의 말 하나(at은 기준선의 왼쪽): 기본 글꼴에 없는 글자가 들었으면 딴 글자로 */
export function write(page: Page, type: Type, text: string, at: P2, h: number, most = Infinity): void {
  if (PLAIN_TEXT.test(text)) return page.text(text, at, h, { most });
  type.draw(page, type.fold(text, h)[0]!, at, h, { most });
  page.pen(THIN);
}

export function projectionPdf(r: Job, ask: SheetAsk, progress?: (done: number, total: number) => void): ProjectDone {
  const pen = lettering(r, ask);
  const { pages, ...done } = projectionPages(r, ask, pen, progress);
  return pages ? { ...done, text: pdfFile(pages, ask.name, pen.fonts) } : done;
}
/** 그림이 놓인 쪽과 표만 있는 다음 쪽들. 그릴 것이 없으면 pages가 없다. later면 쪽 번호의 칸만 비워 둔다(numbered로 뒤에 적는다) */
export function projectionPages(r: Job, ask: SheetAsk, pen: Lettering, progress?: (done: number, total: number) => void, later = false): ProjectDone & { pages?: Page[] } {
  const { type, say } = pen;
  const g = gather(r, progress);
  if (!g) return NOTHING;
  /** 단면도를 여럿 놓을 때 그림이 쓸 자리 */
  const room = (p: Paper): P2 => [areaOf(p).w, areaOf(p).h];
  // 축척마다 한 번만 놓는다: 용지는 놓은 자리에 닿지 않는다. 574차: 단면도를 여럿 놓으면 용지의 꼴에 따라 다르므로, 놓은 모양(id)이 같은 것끼리 한 번만
  const laid = new Map<string, Arranged>();
  /** 단면도가 있거나 앞 판과 견주는 도면(595차): 그림을 놓는 꼴이 용지에 따라 다르다 */
  const loose = g.cuts.length > 0 || !!g.was;
  const lay = (scale: number, p: Paper): Arranged => {
    const key = loose ? `${scale} ${spreadOut(g, r.mm / scale, room(p)).id}` : String(scale);
    let d = laid.get(key);
    if (!d) laid.set(key, (d = arrange(g, r.mm / scale, 0, room(p))));
    return d;
  };
  const reach = ({ lo, hi, paper }: Arranged): P2 => [(hi[0] - lo[0]) / paper, (hi[1] - lo[1]) / paper];
  const alone = loose ? null : (arrange({ ...g, r: { ...r, notes: false }, sheets: [], spots: null, trails: [] }).size.map((v) => v / r.mm) as P2);
  const bare = alone ?? ((p: Paper): P2 => spreadOut(g, 0, room(p)).span.map((v) => v / r.mm) as P2);
  if (!(alone ?? spreadOut(g, 0, [1, 1]).span).every(Number.isFinite)) return NOTHING;
  const { paper: chosen, scale: first, shrink } = choosePaper(ask, bare, (s, p) => reach(lay(s, p)));
  /** 넣을 표들: 부품표가 먼저 자리를 고른다 */
  const tables: Table[] = [
    ...(g.spots ? [{ key: 'parts' as const, plan: (tall: number) => planParts(r.items!.list, (i) => !!g.spots![i], tall, say), add: (p: Grid, s: Sheet, at: P2, unit: number) => addParts(p as PartsPlan, s, at, unit) }] : []),
    ...(g.was ? [{ key: 'changes' as const, plan: (tall: number) => planChanges(changeRows(g), tall, inkWide), add: (p: Grid, s: Sheet, at: P2, unit: number) => measured(s, (own) => addChanges(p as ChangePlan, own, at, unit)) }] : []),
    ...(g.sheets.length ? [{ key: 'holes' as const, plan: (tall: number, ink?: boolean) => planTable(g.sheets, UNIT[r.units], r.holes!, tall, ink ? inkWide : undefined), add: (p: Grid, s: Sheet, at: P2, unit: number, ink?: boolean) => {
      if (ink) measured(s, (own) => addTable(p as Plan, own, at, unit));
      else addTable(p as Plan, s, at, unit);
    } }] : []),
  ];
  type Laid = { paper: Paper; scale: number; d: Arranged; list: { table: Table; full: Grid; spot: Spot | null }[]; lost: number };
  /** deep면 표를 남은 빈 네모까지 찾아 놓는다 */
  const place = (paper: Paper, scale: number, deep: boolean): Laid => {
    const d = lay(scale, paper);
    const boxes: number[][] = [];
    const list = tables.map((table) => {
      const full = table.plan(areaOf(paper).h);
      const spot = seat(d, full, table.plan, areaOf(paper), boxes) ?? (deep ? squeeze(d, table.plan, areaOf(paper), boxes) : null);
      if (spot) boxes.push(boxAt(spot, d.paper));
      return { table, full, spot };
    });
    return { paper, scale, d, list, lost: list.filter((x) => !x.spot).length };
  };
  /** 지시선 · 지름 치수 · 단면의 치수와 상세 그림까지 놓고, 자리가 없던 것을 다음 쪽들에 나눈다. tight면 상세 그림을 빈 데의 가운데가 아니라 끝에 붙인다 */
  const fill = (on: Laid, tight = false) => {
    const { paper, scale, d, list } = on;
    const area = areaOf(paper);
    // 놓은 것을 고치므로, 같은 축척을 다시 볼 때는 새로 놓는다
    for (const [key, x] of laid) if (x === d) laid.delete(key);
    // 지름 치수(576차)는 용지 · 축척 · 표의 자리를 모두 정한 뒤에, 그림과 표를 놓고 남은 자리의 반만큼까지 나갈 수 있다
    const boxes = list.flatMap(({ spot }) => (spot ? [boxAt(spot, d.paper)] : []));
    const own = boxes.reduce((m, b) => [Math.min(m[0]!, b[0]!), Math.min(m[1]!, b[1]!), Math.max(m[2]!, b[2]!), Math.max(m[3]!, b[3]!)], [...d.lo, ...d.hi]) as [number, number, number, number];
    const [sx, sy] = [area.w, area.h].map((v, k) => Math.max(0, (v * d.paper - (own[k + 2]! - own[k]!)) / 2)) as P2;
    const field = [own[0] - sx, own[1] - sy, own[2] + sx, own[3] + sy];
    /** 상세 그림을 놓을 빈 데(594차): 그림 · 표와 이미 놓은 상세 그림(settle이 도면에 더해 둔다)을 피한다 */
    const placed = (): number[][] => [...taken(d), ...d.across.map((x) => around(dimBox(x, d.paper, inkWide))), ...boxes];
    /** 모두를 두른 상자가 용지에 들게, 더 놓을 수 있는 데까지 */
    const slack = (list: readonly (readonly number[])[]): number[] => {
      const all = around(list.flatMap((b): P2[] => [[b[0]!, b[1]!], [b[2]!, b[3]!]]));
      return [all[2]! - area.w * d.paper, all[3]! - area.h * d.paper, all[0]! + area.w * d.paper, all[1]! + area.h * d.paper];
    };
    // 한쪽으로 치우쳐 놓았으면 맞은편에서 그만큼 덜 나간다
    const hold = (list: readonly (readonly number[])[]): void => slack(list).forEach((v, i) => void (field[i] = i < 2 ? Math.max(field[i]!, v) : Math.min(field[i]!, v)));
    const seatOne = (size: P2): P2 | null => {
      const mm = (b: readonly number[]): number[] => b.slice(0, 4).map((v) => v / d.paper);
      const busy = placed();
      hold(busy);
      const [x0, y0, x1, y1] = mm(field) as [number, number, number, number];
      const [w, h] = size.map((v) => v / d.paper) as P2;
      const got = tight ? null : roomFor({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, busy.map(mm), [w, h], 1);
      const at = got && got.k >= 1 ? ([got.at[0] - w / 2, got.at[1] - h / 2].map((v) => v * d.paper) as P2) : nook(own, busy, size, area, d.paper);
      if (!at) return null;
      hold([...busy, [at[0], at[1], at[0] + size[0], at[1] + size[1]]]);
      return at;
    };
    settle(d, field, boxes, scale * shrink, { at: seatOne, wide: inkWide, slack: (more) => slack([...placed(), ...more]) });
    const off = list.filter((x) => !x.spot);
    const rest = off.flatMap(({ table, full }) => tablePages(full, area.w, table.add));
    // 다음 쪽에 부품표와 구멍 표가 함께 가면, 앞 표의 아래에 다 드는 것은 한 쪽에
    for (let i = off.length > 1 ? rest.length - 1 : 0; i > 0; i--) {
      const [a, b] = [rest[i - 1]!, rest[i]!];
      const down = lowest(a.sheet) - AFTER;
      if (a.k < 1 || b.k < 1 || down + lowest(b.sheet) < -area.h) continue;
      for (const w of b.sheet.words) a.sheet.words.push({ ...w, at: [w.at[0], w.at[1] + down] });
      for (const l of b.sheet.lines) a.sheet.lines.push(l.map(([x, y]): P2 => [x, y + down]) as [P2, P2]);
      rest.splice(i, 1);
    }
    const closeups = closeupPages(d.close.later, area, d.paper / shrink, rest.map(({ sheet, k }) => around([...sheet.lines.flat(), ...sheet.words.flatMap(wordBox)]).map((v, i) => v * k + (i % 2 ? area.h : 0))));
    return { ...on, boxes, off, rest, closeups, pages: 1 + Math.max(rest.length, closeups.length) };
  };
  const turned = PAPERS.find((p) => p.w === chosen.h && p.h === chosen.w)!;
  const cutting = (!!r.inside && g.cuts.length > 0) || !!g.was;
  let on = place(chosen, first, false);
  // 용지를 고르지 않았으면 같은 용지를 돌려 놓아 표까지 한 쪽에 드는지도 본다. 594차: 빈 네모는 그래도 들지 않을 때(전에 들던 도면은 그대로) — 단면을 더한 부품 도면은 돌리기 전에
  const ways: [Paper, boolean][] = cutting ? [[chosen, true], [turned, false], [turned, true]] : [[turned, false], [chosen, true], [turned, true]];
  for (const [p, deep] of ways) {
    if (!on.lost) break;
    if (ask.paper && p !== chosen) continue;
    const other = place(p, first, deep);
    if (other.lost < on.lost) on = other;
  }
  let done = fill(on);
  if (done.pages > 1 && cutting && shrink === 1) {
    // 594차: 단면을 더해 좁아진 부품 도면은 쪽을 늘리느니 상세 그림을 끝에 붙이거나 용지를 돌리고, 그래도 안 되면 한 단 작게, 그다음은 같은 축척의 A3로. 표가 들지 않는 것은 상세 그림까지 놓아 볼 것도 없다
    const less = SCALES.find((s) => s < first);
    const papers = ask.paper ? [chosen] : [chosen, turned];
    const tries: [Paper, number][] = [...papers.map((p): [Paper, number] => [p, first]), ...(less && !ask.scale ? papers.map((p): [Paper, number] => [p, less]) : []), ...(ask.paper ? [] : PAPERS.filter((p) => p.name === 'A3' && p.w * p.h > chosen.w * chosen.h).map((p): [Paper, number] => [p, first]))];
    for (const [p, s] of tries) {
      const size = reach(lay(s, p));
      if (size[0] > areaOf(p).w || size[1] > areaOf(p).h) continue;
      const next = place(p, s, true);
      if (next.lost) continue;
      const got = fill(next, true);
      if (got.pages < done.pages) done = got;
      if (done.pages === 1) break;
    }
  }
  const { paper, scale, d, list, boxes, off, rest, closeups, pages } = done;
  const area = areaOf(paper);
  const put = (key: Table['key']): ((s: Sheet) => void) | undefined => {
    const x = list.find(({ table }) => table.key === key);
    return x?.spot ? (s) => x.table.add(x.spot!.plan, s, x.spot!.at, d.paper, x.spot!.ink) : undefined;
  };
  const held = pen.own ? [...taken(d), ...d.across.map((x) => around(dimBox(x, d.paper, inkWide))), ...boxes] : [];
  const { loops, lines, whole } = finish(d, put('holes'), put('parts'), put('changes'));
  if (!loops.length) return { ...NOTHING, lines };
  const sheets = Array.from({ length: pages }, () => paper).map((p, i) => pen.own?.page(p) ?? blank(p, r, ask, scale * shrink, later ? null : pages > 1 ? `${i + 1}/${pages}` : '', pen));
  const k = shrink / d.paper;
  const [ox, oy] = [area.x + (area.w - whole[0] * k) / 2, area.y + (area.h - whole[1] * k) / 2];
  const go = (p: P2): P2 => [ox + p[0] * k, oy + p[1] * k];
  drawing(sheets[0]!, d, loops, go, k, type);
  pen.own?.more({ g, page: sheets[0]!, paper, busy: held.map((b) => b.slice(0, 4).map((v, i) => (i % 2 ? oy : ox) + (v - d.lo[i % 2]!) * k)), k, d, loops, go });
  rest.forEach((t, i) => {
    const page = sheets[i + 1]!;
    const go = (p: P2): P2 => [area.x + p[0] * t.k, area.y + area.h + p[1] * t.k];
    page.pen(THIN);
    for (const [a, b] of t.sheet.lines) page.line(go(a), go(b));
    words(page, t.sheet, go, t.k, type);
  });
  closeups.forEach((list, i) => {
    if (!list.length) return;
    const page = sheets[1 + i]!;
    const [across, names] = [list.flatMap((x) => x.dims), list.flatMap((x) => x.names)];
    drawing(page, { ...d, dims: [], across, hatches: [], tips: [], names, sheet: null, rev: null, balloons: null }, list.flatMap((x) => x.loops), (p) => [area.x + p[0] * k, area.y + p[1] * k], k, type);
  });
  const small = Math.min(Infinity, ...(d.sheet?.words[0] ? [d.sheet.words[0].h * k] : []));
  const digit = (d.balloons?.words.find((w) => w.mid)?.h ?? Infinity) * k;
  const used: SheetUsed = { paper: paper.key, scale: scale * shrink, pages, ...(off.length ? { later: off.flatMap(({ table: { key } }) => (key === 'changes' ? [] : [key])) } : {}), ...(digit < 1.8 ? { digit } : {}), ...(ask.scale && ask.scale !== scale * shrink ? { asked: ask.scale } : {}), ...(small < 1.25 ? { small } : {}), ...(ask.coded ? { coded: true } : {}) };
  return { text: null, ...tally(d, lines), sheet: used, pages: sheets };
}

/**
 * 그림 곁에 자리가 없던 상세 그림을 다음 쪽들에: 표가 있는 쪽(held는 그 표의 상자들 — 종이 mm)의 남은 자리부터, 저마다 왼쪽 위로. 좌표는 쪽에서 그림이 쓸 자리의 왼쪽 아래를 0으로 하고, 돌려주는 것은 다음 쪽마다의 목록
 */
function closeupPages(list: readonly Closeup[], area: { w: number; h: number }, paper: number, held: readonly number[][]): Closeup[][] {
  const out: Closeup[][] = [];
  const busy = held.map((b) => [b.map((v) => v * paper)]);
  const frame = [0, 0, area.w * paper, area.h * paper];
  for (const c of list) {
    const size: P2 = [c.box[2] - c.box[0], c.box[3] - c.box[1]];
    let i = 0;
    let at: P2 | null = null;
    for (; !at; i++) {
      // 빈 쪽에도 들지 않을 만큼 큰 것은 없다(closeup.ts LARGE)
      if (i === busy.length) busy.push([]);
      const got = busy[i]!.length ? nooks(frame, busy[i]!, size, 2 * CLEAR * paper) : [[0, frame[3]! - size[1]] as P2];
      at = got.reduce<P2 | null>((m, p) => (!m || p[1] > m[1] + 1e-9 || (p[1] > m[1] - 1e-9 && p[0] < m[0]) ? p : m), null);
    }
    busy[i - 1]!.push([at[0], at[1], at[0] + size[0], at[1] + size[1]]);
    const [dx, dy] = [at[0] - c.box[0], at[1] - c.box[1]];
    const go = (p: P2): P2 => [p[0] + dx, p[1] + dy];
    (out[i - 1] ??= []).push({
      ...c,
      loops: c.loops.map((l) => ({ ...l, segs: l.segs.map((s) => zoom(s, 1, [dx, dy])) })),
      dims: c.dims.map((d) => ({ ...d, a: go(d.a), b: go(d.b), at: go(d.at), mid: go(d.mid), lines: d.lines.map((l) => l.map(go) as [P2, P2]), tips: d.tips.map((t) => t.map(go) as [P2, P2, P2]) })),
      names: c.names.map((n) => ({ ...n, at: go(n.at) })),
    });
  }
  return Array.from(out, (x) => x ?? []);
}

/**
 * 그림이 놓인 쪽의 빈 데(왼쪽 아래의 점): 그림은 쪽의 가운데로 옮겨지므로, 모두를 두른 상자가 용지보다 커지지 않는 데까지가 쓸 수 있는 자리다. 여럿이면 두른 상자가 가장 덜 커지는 데,
 * 그것도 같으면 그 상자의 끝에 가장 붙는 데(남은 자리가 갈라지지 않게), 그다음은 오른쪽 아래. own은 그림 전체의 상자이고, 그것부터 용지보다 크면 자리가 없다
 */
function nook(own: readonly number[], busy: readonly (readonly number[])[], size: P2, area: { w: number; h: number }, paper: number): P2 | null {
  const all = busy.reduce<number[]>((m, b) => [Math.min(m[0]!, b[0]!), Math.min(m[1]!, b[1]!), Math.max(m[2]!, b[2]!), Math.max(m[3]!, b[3]!)], [...own]) as [number, number, number, number];
  const [wide, high] = [area.w * paper, area.h * paper];
  if (all[2] - all[0] > wide || all[3] - all[1] > high) return null;
  let best: { at: P2; cost: number[] } | null = null;
  for (const at of nooks([all[2] - wide, all[3] - high, all[0] + wide, all[1] + high], busy, size, CLEAR * paper)) {
    const [x0, y0, x1, y1] = [Math.min(all[0], at[0]), Math.min(all[1], at[1]), Math.max(all[2], at[0] + size[0]), Math.max(all[3], at[1] + size[1])];
    const cost = [(x1 - x0) * (y1 - y0), Math.min(at[0] - x0, x1 - at[0] - size[0]) + Math.min(at[1] - y0, y1 - at[1] - size[1]), -at[0], at[1]].map((v) => Math.round((v / paper) * 100));
    const k = best ? cost.findIndex((v, i) => v !== best!.cost[i]) : 0;
    if (!best || (k >= 0 && cost[k]! < best.cost[k]!)) best = { at, cost };
  }
  return best?.at ?? null;
}

/** 넣을 표 하나: 용지의 높이(mm)에 맞춰 단을 나누는 셈과, 그 자리에 그리는 일. ink면 제목의 너비를 DXF의 어림이 아니라 PDF에 실제로 적히는 너비로(어림은 한 줄짜리 표를 두 배 가까이 넓게 본다) */
interface Table {
  key: 'parts' | 'changes' | 'holes';
  plan: (tall: number, ink?: boolean) => Grid;
  add: (p: Grid, s: Sheet, at: P2, paper: number, ink?: boolean) => void;
}
/** 놓은 표: 단을 나눈 셈과 addTable이 받는 점 */
interface Spot {
  plan: Grid;
  at: P2;
  ink?: true;
}
/** 놓은 표의 상자 */
const boxAt = ({ plan, at }: { plan: Grid; at: P2 }, paper: number): number[] => [at[0] + between(plan) * paper, at[1] - plan.size[1] * paper, at[0] + (between(plan) + plan.size[0]) * paper, at[1]];
/**
 * 그림이 놓인 쪽에서 표의 자리(addTable이 받는 점)를 찾는다: 그림의 위 끝에 맞춘 오른쪽, 왼쪽 끝에 맞춘 아래. 표가 닿는 높이(너비)에 있는 것만 피하므로 세 그림이 비워 둔 귀(제3각법은 오른쪽 위,
 * 제1각법은 왼쪽 아래)에도 든다. 둘 다 들지 않으면 그림 전체의 아래에 표를 낮고 넓게(단을 나눠) 놓아 본다. 그래도 들지 않으면 null. more는 먼저 놓은 표의 상자들
 */
function seat(d: Arranged, full: Grid, plan: Table['plan'], area: { w: number; h: number }, more: readonly number[][]): Spot | null {
  const { paper } = d;
  const [lo, hi] = [0, 2].map((o) => [0, 1].map((k) => more.reduce((m, b) => (o ? Math.max(m, b[k + 2]!) : Math.min(m, b[k]!)), (o ? d.hi : d.lo)[k]!))) as [P2, P2];
  const gap = between(full);
  const boxes = [...taken(d), ...more];
  const [w, h] = full.size.map((v) => v * paper) as P2;
  const far = gap * paper;
  const [wide, high] = [area.w * paper, area.h * paper];
  if (hi[0] - lo[0] > wide || hi[1] - lo[1] > high) return null;
  const right = boxes.reduce((m, b) => (b[3]! > hi[1] - h - far ? Math.max(m, b[2]!) : m), lo[0]);
  if (Math.max(hi[0], right + far + w) - lo[0] <= wide && Math.max(hi[1] - lo[1], h) <= high) return { plan: full, at: [right, hi[1]] };
  const low = boxes.reduce((m, b) => (b[0]! < lo[0] + w + far ? Math.min(m, b[1]!) : m), hi[1]);
  if (hi[1] - Math.min(lo[1], low - far - h) <= high && Math.max(hi[0] - lo[0], w) <= wide) return { plan: full, at: [lo[0] - far, low - far] };
  const left = area.h - (hi[1] - lo[1]) / paper - gap;
  const flat = left >= full.least ? plan(left) : null;
  if (flat && flat.size[0] <= area.w && flat.size[1] <= left) return { plan: flat, at: [lo[0] - far, lo[1] - far] };
  return null;
}
/** 세 그림 사이나 귀의 빈 네모에 표를 놓는다(594차): 한 단으로 들지 않으면 단을 하나씩 늘려 낮고 넓게. 어디에도 들지 않으면 null */
function squeeze(d: Arranged, plan: Table['plan'], area: { w: number; h: number }, more: readonly number[][]): Spot | null {
  const { paper, lo, hi } = d;
  const all = more.reduce((m, b) => m.map((v, k) => (k < 2 ? Math.min(v, b[k]!) : Math.max(v, b[k]!))), [...lo, ...hi]);
  const boxes = [...taken(d), ...more];
  let last = plan(area.h, true);
  for (let tall = last.size[1]; last.size[0] <= area.w; ) {
    const at = nook(all, boxes, last.size.map((v) => v * paper) as P2, area, paper);
    if (at) return { plan: last, at: [at[0] - between(last) * paper, at[1] + last.size[1] * paper], ink: true };
    const { length } = last.columns;
    while (last.columns.length === length && tall >= last.least) last = plan((tall -= STEP), true);
    if (last.columns.length === length) break;
  }
  return null;
}
const around = (pts: readonly P2[]): number[] => pts.reduce<number[]>((b, [x, y]) => [Math.min(b[0]!, x), Math.min(b[1]!, y), Math.max(b[2]!, x), Math.max(b[3]!, y)], [Infinity, Infinity, -Infinity, -Infinity]);
/** 그려진 것들의 상자: 그림마다 하나, 치수 · 중심선 · 꼬리표마다 하나 */
function taken({ g, at, dims, loops, sheet, balloons, rev, tips, names, paper }: Arranged): number[][] {
  const box = around;
  return [
    ...g.views.flatMap((v, i) => (v ? [v.box.map((w, k) => w + at[i]![k % 2]!)] : [])),
    ...dims.map((x) => box(dimBox(x, paper, inkWide))),
    ...loops.flatMap((l) => l.segs.map((x) => box(extremes(x)))),
    ...tips.map(box),
    ...[...names, ...(sheet?.words ?? []), ...(rev?.words ?? [])].map((x) => box(wordBox({ ...x, wide: x.wide ?? inkWide(x.text) }))),
    ...[...(sheet?.lines ?? []), ...(balloons?.lines ?? []), ...(rev?.lines ?? [])].map(box),
    ...[...(sheet?.dots ?? []), ...(balloons?.dots ?? [])].map(({ c, r }) => [c[0] - r, c[1] - r, c[0] + r, c[1] + r]),
  ];
}

/** 표의 맨 아래 */
const lowest = (s: Sheet): number => s.lines.reduce((m, [a, b]) => Math.min(m, a[1], b[1]), 0);
/** 다음 쪽에 적을 표: 단을 쪽의 너비만큼씩. 한 단이 쪽보다 넓으면 그만큼 줄인다 */
export function tablePages(p: Grid, wide: number, add: Table['add']): { sheet: Sheet; k: number }[] {
  const gap = between(p);
  const one = p.wide.reduce((n, v) => n + v, 0);
  const k = Math.min(1, wide / one);
  const step = one + (p.columns.length > 1 ? (p.size[0] - p.columns.length * one) / (p.columns.length - 1) : 0);
  const many = Math.max(1, Math.floor((wide / k - one) / step + 1e-9) + 1);
  const out: { sheet: Sheet; k: number }[] = [];
  for (let i = 0; i < p.columns.length; i += many) {
    const sheet: Sheet = { words: [], lines: [], dots: [] };
    add({ ...p, columns: p.columns.slice(i, i + many) }, sheet, [-gap, 0], 1, true);
    out.push({ sheet, k });
  }
  return out;
}

/** 도면의 선 · 치수 · 글. go는 도면 좌표 → 종이, k는 그 배율 */
export function drawing(page: Page, d: Arranged, loops: Arranged['loops'], go: (p: P2) => P2, k: number, type: Type): void {
  const by = new Map<string, Arranged['loops']>();
  for (const l of loops) {
    const had = by.get(l.layer);
    if (had) had.push(l);
    else by.set(l.layer, [l]);
  }
  const from = go([0, 0]);
  const pen = (l: DrawLayer): void => page.pen(l.weight / 100, l.dashed === true ? (l.name === PREVIOUS ? OLD : DASH) : [], 0, l.name === 'TANGENT' ? 0.5 : l.name === PREVIOUS ? 0.55 : 0);
  // 빗금, 중심선부터 굵은 선까지: 뒤에 그린 것이 위에 놓인다
  const layers = layersOf(d);
  const under = layers.find((l) => l.name === 'HATCH');
  if (under) {
    pen(under);
    for (const x of d.hatches) for (const [a, b] of x.lines) page.line(go(a), go(b));
  }
  for (const layer of [...layers.filter((l) => l.dashed), ...layers.filter((l) => !l.dashed)]) {
    if (layer.name === DIM_LAYER) continue;
    pen(layer);
    for (const l of by.get(layer.name) ?? []) {
      const segs = l.segs.map((s) => zoom(s, k, from));
      if (l.bold) page.pen(l.bold / 100);
      else if (layer.dashed === 'CENTER') {
        // 긴 선의 가운데가 중심선의 가운데에 오게: 구멍의 십자가 틈이 아니라 선에서 만난다. 피치원과 늘어선 구멍들을 이은 선은 무늬를 구멍 사이의 거리에 맞춰 늘려 구멍마다 그렇게 한다
        const [s] = segs as [Seg];
        const turn = CHAIN.reduce((n, v) => n + v, 0);
        const [mid, step] = l.beat ? l.beat.map((v) => v * k) as P2 : [s.kind === 'line' ? Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]) / 2 : 0, turn];
        const f = step < turn / 2 ? (step * Math.round(turn / step)) / turn : step / turn / Math.round(step / turn || 1);
        page.pen(layer.weight / 100, CHAIN.map((v) => v * f), ((((CHAIN[0]! / 2) * f - mid) % (turn * f)) + turn * f) % (turn * f));
      }
      page.stroke(segs, !!l.whole && !l.open);
    }
  }
  const dim = layers.find((l) => l.name === DIM_LAYER);
  if (dim) {
    pen(dim);
    for (const x of [...d.dims, ...d.across]) {
      for (const [a, b] of x.lines) page.line(go(a), go(b));
      page.fill(x.tips.map((t) => t.map(go)));
      page.text(x.text, go(x.mid), PLAIN * k * d.paper, { mid: true, up: x.upright, turn: x.turn ?? x.tilt });
    }
  }
  if (d.names.length) {
    page.pen(THIN);
    page.fill(d.tips.map((t) => t.map(go)));
    for (const { at, h, text } of d.names) page.text(text, go(at), h * k, { mid: true, most: text.length * h * k });
  }
  if (d.sheet) {
    pen(layers.find((l) => l.name === TABLE)!);
    words(page, d.sheet, go, k, type);
  }
  if (d.rev) {
    page.pen(THIN);
    words(page, d.rev, go, k, type);
  }
  if (d.balloons) {
    const layer = layers.find((l) => l.name === PARTS)!;
    pen(layer);
    page.fill(d.balloons.pins.map(({ c, r }) => Array.from({ length: 24 }, (_, i): P2 => go([c[0] + r * Math.cos((i * Math.PI) / 12), c[1] + r * Math.sin((i * Math.PI) / 12)]))));
    words(page, d.balloons, go, k, type);
  }
}
/** DXF의 기호를 바꾼 글과, 기본 글꼴로 적은 너비(글자 높이의 배수) */
const inked = (text: string): string => text.replaceAll('%%c', 'Ø').replaceAll('%%d', '°');
const inkWide = (text: string): number => textWide(inked(text));
/** 표를 더하며 글의 너비를 DXF의 어림이 아니라 PDF에 적히는 너비로 */
function measured(s: Sheet, add: (own: Sheet) => void): void {
  const own: Sheet = { words: [], lines: s.lines, dots: [] };
  add(own);
  for (const w of own.words) s.words.push({ ...w, wide: inkWide(w.text) });
}
/** 표와 꼬리표 · 번호의 글: DXF의 글자 폭(글자마다 높이만큼)으로 자리를 잡았으므로 그 폭을 넘지 않는다. 기본 글꼴에 없는 글자가 든 부품 이름은 딴 글자로 */
export function words(page: Page, s: Sheet, go: (p: P2) => P2, k: number, type: Type): void {
  for (const { at, h, text, mid, face, wide } of s.words) {
    if (face) {
      type.draw(page, type.fold(text, h * k)[0]!, go(at), h * k, { most: wide! * h * k });
      page.pen(THIN);
      continue;
    }
    const t = inked(text);
    page.text(t, go(at), h * k, { mid, most: t.length * h * k });
  }
}

/** 쪽 번호의 칸 */
const SHEET = 14;
/** 비워 둔 쪽 번호의 칸에 적는다(조립 차례는 다 그린 뒤에야 모두 몇 쪽인지 안다) */
export function numbered(page: Page, p: Paper, text: string): void {
  page.text(text, [p.w - EDGE - SHEET + 1.5, EDGE + 3], PLAIN, { most: SHEET - 3 });
}
/** 테두리 · 표제란 · 눈금만 있는 쪽. sheet가 null이면 쪽 번호는 뒤에 적는다(numbered) */
export function blank(p: Paper, r: Pick<Job, 'how' | 'apart' | 'order' | 'units'>, ask: SheetAsk, scale: number, sheet: string | null, { type, name, say }: Lettering): Page {
  const page = new Page(p.w, p.h);
  const [x0, y0, x1, y1] = [EDGE, EDGE, p.w - EDGE, p.h - EDGE];
  const box = (a: number, b: number, c: number, e: number): void => page.stroke([{ kind: 'poly', pts: [[a, b], [c, b], [c, e], [a, e]] }], true);
  page.pen(0.5);
  box(x0, y0, x1, y1);
  const top = y0 + TITLE;
  const from = Math.max(x0, x1 - TITLE_WIDE);
  page.stroke([{ kind: 'poly', pts: [[from, y0], [from, top], [x1, top]] }]);
  page.pen(THIN);
  let x = x1;
  /** 오른쪽부터 칸 하나: 이름표와 값 */
  const cell = (wide: number, label: string, value: string): number => {
    x -= wide;
    page.line([x, y0], [x, top]);
    write(page, type, label, [x + 1.5, top - 1.2 - SMALL], SMALL, wide - 3);
    write(page, type, value, [x + 1.5, y0 + 3], PLAIN, wide - 3);
    return x;
  };
  if (sheet !== '') cell(SHEET, say.sheet, sheet ?? '');
  cell(25, say.date, ask.date);
  cell(14, say.paper, p.name);
  if (r.how === 'third' || r.how === 'first') method(page, cell(23, '', ''), y0 + TITLE / 2, r.how === 'third');
  // 580차: 부품을 떨어뜨려 그린 그림(부품 사이의 거리가 조립한 치수가 아니다)
  if (r.apart) cell(20, say.view, say.exploded);
  else if (r.order) cell(20, say.view, say.assembled);
  cell(12, say.unit, UNIT[r.units] || '-');
  cell(22, say.scale, scaleText(scale));
  const room = x - from - 3;
  write(page, type, say.file, [from + 1.5, top - 1.2 - SMALL], SMALL);
  const at: P2 = [from + 1.5, y0 + 3];
  if (name) {
    type.draw(page, name, at, Math.min(PLAIN, (room * CAP) / name.w));
    page.pen(THIN);
  } else page.text(ask.name, at, Math.min(PLAIN, room / textWide(ask.name)));
  // 왼쪽 아래 테두리 밖의 눈금: 인쇄한 종이를 자로 재어 축척대로 나왔는지 본다
  for (let i = 0; i <= 5; i++) page.line([x0 + i * 10, y0], [x0 + i * 10, y0 - (i % 5 ? 1.5 : 3)]);
  page.text('50 mm', [x0 + 51.5, y0 - 3], SMALL);
  return page;
}
/** 투상법 기호: 끝이 잘린 원뿔을 옆에서 본 것과, 좁은 끝 쪽(왼쪽)에서 본 두 원. 제3각법은 본 쪽에, 제1각법은 맞은편에 원을 놓는다 */
export function method(page: Page, x: number, y: number, third: boolean): void {
  const [r, q, l] = [3, 1.5, 6];
  const [cone, ring] = third ? [x + 13, x + 6] : [x + 4, x + 17];
  page.stroke([{ kind: 'poly', pts: [[cone, y - q], [cone + l, y - r], [cone + l, y + r], [cone, y + q]] }], true);
  for (const c of [r, q]) page.stroke([{ kind: 'conic', c: [ring, y], u: [c, 0], v: [0, c], t0: 0, t1: 2 * Math.PI }], true);
  page.pen(THIN, [2, 0.6, 0.6, 0.6], 0);
  for (const [a, b] of [[[cone - 1, y], [cone + l + 1, y]], [[ring - r - 1, y], [ring + r + 1, y]], [[ring, y - r - 1], [ring, y + r + 1]]] as [P2, P2][]) page.line(a, b);
  page.pen(THIN);
}
