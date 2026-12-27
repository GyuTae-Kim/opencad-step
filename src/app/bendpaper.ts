/**
 * 벤딩 표의 파일(602차 — 저장할 때 받는 조각): A4 세로의 PDF(가운데 선의 그림과 표), 엑셀(절단 목록과 벤딩 표), CSV, 가운데 선의 DXF. 줄과 값은 화면의 표(bendview.ts)와 같고, 글은 화면 언어로 적는다.
 *
 * - 자리가 여럿인 벤딩은 첫 자리의 것으로 적는다. 뒤 끝에서부터 읽기와 XYZ를 재는 자리는 화면에서 고른 대로다
 * - DXF는 공간에 놓인 선과 호다: 가운데 선은 CENTERLINE, 꺾인 점을 이은 선은 BEND_POINTS 도면층
 */
import { translate } from '../../site/i18n-core.mjs';
import { buildZip } from '../convert/zip';
import { type BendPlan, cross, cutLength, dot, go, planOf, type Tube, turn, unit, type V3, walk } from './bendtable';
import { type BendGroup, type BendMore, bendNotes, type BendTable, chosenTube, degText, pointName, sectionText, unitOf, wasBits } from './bendview';
import { flat } from './bom';
import { type Fmt, screenLanguage } from './display';
import type { StepDoc } from './doc';
import { outlineDxf, type SpaceLeg } from './dxf';
import { toCsv } from './export';
import { type FileNote, NO_UNIT } from './facedxf';
import { safeFileName } from './filename';
import { fmtCount } from './format';
import { inker } from './nameink';
import type { P2 } from './outline';
import { areaOf, PAPERS } from './paper';
import { type Page, pdfFile } from './pdf';
import { sheetAsk } from './pdfdlg';
import { type Line, Type } from './pdftext';
import { paperName } from './placed';
import { PLAIN, THIN } from './projectpdf';
import { emptySheet, numberSheet, type SetWords } from './setpaper';
import { stepWords } from './stepsay';
import { ENGLISH } from './stepwords';
import { type Cell, writeXlsx } from './xlsx';

type Say = (ko: string) => string;
type File = Omit<FileNote, 'text'> & { text: string | Blob };
interface Item {
  x: BendGroup;
  tube: Tube;
  plan: BendPlan;
}

export async function bendFile(what: 'csv' | 'xlsx' | 'pdf' | 'dxf', d: StepDoc, t: BendTable, st: BendMore, f: Fmt): Promise<File> {
  const items = t.groups.map((x): Item => {
    const tube = chosenTube(x, st);
    return { x, tube, plan: planOf(tube) };
  });
  return what === 'dxf' ? dxfFile(d, items, st) : what === 'pdf' ? pdfOf(d, items, st, f) : what === 'xlsx' ? xlsxOf(d, items, st, f) : csvOf(d, items, st, f);
}

// ───────────────────────── 표 ─────────────────────────

const nos = (x: BendGroup): string => x.sides.map((s) => (s.no === null ? '' : `${s.no}${s.body ? `-${s.body}` : ''}`)).filter(Boolean).join('; ');
const names = (x: BendGroup, tr: Say): string => [...new Set(x.sides.map((s) => flat(s.name) || tr('(이름 없음)')))].join('; ');
/** 굽힘과 점을 한 줄로 이은 것: 시작 · 굽힘마다(나눈 굽힘은 점마다 한 줄 더) · 끝 */
function stepsOf({ plan }: Item): { name: string; at: V3; row: BendPlan['rows'][number] | null; feed: number | null }[] {
  return plan.points.map((p, i) => {
    const row = p.bend !== null && p.part < 2 ? plan.rows[p.bend]! : null;
    return { name: pointName(p, i), at: p.at, row, feed: row ? row.feed : p.bend === null && i ? plan.tail : null };
  });
}
/** 비고: 살펴볼 것과, 앞 판과 견줬으면 달라진 것(603차) */
function remarks({ x, tube }: Pick<Item, 'x' | 'tube'>, st: BendMore, f: Fmt, near: number, tr: Say): string[] {
  const was = wasBits(x, st, f, near);
  return [...bendNotes(tube, st.use, f, near).map((n) => tr(n.text)), ...(was?.length ? [`${tr('앞 판에서:')} ${was.map(([ko, v]) => `${tr(ko)}${v ? ` ${v}` : ''}`).join(', ')}`] : was ? [tr('앞 판과 같은 벤딩입니다.')] : [])];
}
/** 값의 글: 화면보다 한 자리 곱게(각은 셋째 자리까지) */
const digits = (v: number, places: number): string => String(Number(v.toFixed(places)) + 0);

function bendRows(d: StepDoc, items: readonly Item[], st: BendMore, f: Fmt, tr: Say): Cell[][] {
  const near = 0.01 * unitOf(d);
  const { spring } = st.use;
  const len = (v: number | null): Cell => (v === null ? '' : { num: digits(v * f.factor, f.places + 1), places: f.places });
  const deg = (v: number | null): Cell => (v === null ? '' : { num: digits((v * 180) / Math.PI, 3), places: 2 });
  const u = (ko: string): Cell => ({ text: `${tr(ko)}${f.unit ? ` (${f.unit})` : ''}`, bold: true });
  const w = (ko: string, tail = ''): Cell => ({ text: `${tr(ko)}${tail}`, bold: true });
  return [
    [w('번호'), w('이름'), w('개수'), w('바깥 치수와 두께'), w('점'), u('보냄'), w('돌림', ' (°)'), w('굽힘 각', ' (°)'), ...(spring === null ? [] : [w('스프링백까지', ' (°)')]), u('반지름'), u('X'), u('Y'), u('Z'), u('온 길이'), u('자를 길이'), w('비고')],
    ...items.flatMap((item) =>
      stepsOf(item).map(({ name, at, row, feed }, i): Cell[] => [
        nos(item.x),
        names(item.x, tr),
        { num: String(item.x.places.length) },
        tr(sectionText(item.tube, f)),
        tr(name),
        len(feed),
        deg(row?.roll ?? null),
        deg(row?.angle ?? null),
        ...(spring === null ? [] : [deg(row ? row.angle * (1 + spring) : null)]),
        len(row?.r ?? null),
        ...at.map(len),
        i ? '' : len(item.plan.long),
        i ? '' : len(cutLength(item.tube, item.plan, st.use)),
        i ? '' : remarks(item, st, f, near, tr).join('; '),
      ]),
    ),
  ];
}
function cutRows(d: StepDoc, items: readonly Item[], st: BendMore, f: Fmt, tr: Say): Cell[][] {
  const near = 0.01 * unitOf(d);
  const len = (v: number): Cell => ({ num: digits(v * f.factor, f.places + 1), places: f.places });
  const head = (ko: string, long = false): Cell => ({ text: `${tr(ko)}${long && f.unit ? ` (${f.unit})` : ''}`, bold: true });
  return [
    [head('번호'), head('이름'), head('바깥 치수와 두께'), head('굽힘'), head('온 길이', true), head('자를 길이', true), head('개수'), head('비고')],
    ...items.map(({ x, tube, plan }): Cell[] => [nos(x), names(x, tr), tr(sectionText(tube, f)), { num: String(plan.rows.length) }, len(plan.long), len(cutLength(tube, plan, st.use)), { num: String(x.places.length) }, remarks({ x, tube }, st, f, near, tr).join('; ')]),
  ];
}
const screen: Say = (ko) => translate(ko, screenLanguage());
function csvOf(d: StepDoc, items: readonly Item[], st: BendMore, f: Fmt): File {
  const rows = bendRows(d, items, st, f, screen).map((r) => r.map((c) => (typeof c === 'string' ? c : 'num' in c ? c.num : c.text)));
  return { text: `\ufeff${toCsv(rows)}`, type: 'text/csv', tail: '-bending.csv', notes: [`벤딩 표를 CSV로 저장했습니다: 점마다 한 줄, 벤딩 ${fmtCount(items.length)}개.`] };
}
async function xlsxOf(d: StepDoc, items: readonly Item[], st: BendMore, f: Fmt): Promise<File> {
  const wide = [8, 26, 7, 20, 8, 12, 10, 12, ...(st.use.spring === null ? [] : [12]), 11, 12, 12, 12, 12, 13, 40];
  const text = await writeXlsx([
    { name: screen('벤딩 표').slice(0, 31), rows: bendRows(d, items, st, f, screen), wide, head: 1 },
    { name: screen('절단 목록').slice(0, 31), rows: cutRows(d, items, st, f, screen), wide: [8, 26, 20, 8, 12, 13, 7, 40], head: 1 },
  ]);
  return { text, type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', tail: '-bending.xlsx', notes: [`벤딩 표와 절단 목록을 엑셀 파일로 저장했습니다: 벤딩 ${fmtCount(items.length)}개.`] };
}

// ───────────────────────── 가운데 선 ─────────────────────────

/** 곧은 데와 호, 그리고 꺾인 점을 이은 선 */
export function centerLegs({ tube, plan }: Pick<Item, 'tube' | 'plan'>): SpaceLeg[] {
  const { starts, end } = walk(tube);
  const layer = 'CENTERLINE';
  const legs: SpaceLeg[] = [];
  let p = tube.p;
  starts.forEach(({ at, o, axis }, i) => {
    const { angle, r } = tube.bends[i]!;
    if (tube.straights[i]! > 0) legs.push({ layer, a: p, b: at });
    p = go(o, turn(go(at, o, -1), axis, angle), 1);
    legs.push({ layer, a: at, b: p, arc: { c: o, r, n: axis } });
  });
  if (tube.straights[starts.length]! > 0) legs.push({ layer, a: p, b: end });
  if (starts.length) plan.points.slice(1).forEach((q, i) => legs.push({ layer: 'BEND_POINTS', a: plan.points[i]!.at, b: q.at }));
  return legs;
}
async function dxfFile(d: StepDoc, items: readonly Item[], st: BendMore): Promise<File> {
  const { units } = d.scene;
  const text = (x: Item): string => {
    const [lo, hi] = [0, 1].map((s) => [0, 1].map((k) => x.plan.points.reduce((m, p) => (s ? Math.max(m, p.at[k]!) : Math.min(m, p.at[k]!)), s ? -Infinity : Infinity))) as [P2, P2];
    return outlineDxf({ loops: [], size: [hi[0] - lo[0], hi[1] - lo[1]], space: centerLegs(x) }, units, 'OpenCAD STEP tube center line', [{ name: 'CENTERLINE', color: 7, weight: 35 }, { name: 'BEND_POINTS', color: 3, dashed: true, weight: 18 }]);
  };
  const tail = ['가운데 선은 CENTERLINE, 꺾인 점을 이은 선은 BEND_POINTS 도면층입니다.', ...(st.own ? ['첫 끝을 원점에 놓았습니다.'] : []), ...(units === 'unknown' ? [NO_UNIT] : [])];
  if (items.length === 1) return { text: text(items[0]!), tail: '-centerline.dxf', notes: ['가운데 선을 DXF로 저장했습니다.', ...tail] };
  const taken = new Set<string>();
  const files = items.map((x) => {
    const [side] = x.x.sides;
    const stem = `${side!.no === null ? '' : `${side!.no} `}${flat(side!.name) || 'tube'}`;
    let name = safeFileName(stem, '.dxf');
    for (let n = 2; taken.has(name.toLowerCase()); n++) name = safeFileName(stem, `_${n}.dxf`);
    taken.add(name.toLowerCase());
    return { name, data: new TextEncoder().encode(text(x)) };
  });
  return { text: await buildZip(files), type: 'application/zip', tail: '-centerline.zip', notes: [`가운데 선 ${fmtCount(files.length)}개를 DXF로 저장해 ZIP 하나에 담았습니다.`, ...tail] };
}

// ───────────────────────── 종이 ─────────────────────────

/** 종이 mm: 제목 글자, 글줄과 작은 글자, 줄의 위아래 여백, 그림의 높이, 번호 동그라미의 반지름 */
const [BIG, ROW, LESS, SMALL, AIR, TALL, RING] = [4.5, 4.2, 3.4, 2, 1.1, 56, 2.2];

/** 볼 쪽: 앞 · 오른쪽 · 위와, 그 사이의 비스듬한 쪽 여섯. 모를 바로 보는 쪽은 두 좌표축이 한 줄로 겹쳐 넣지 않는다 */
const VIEWS: readonly V3[] = [[0, -1, 0], [1, 0, 0], [0, 0, 1], ...[0.5, 0.9, 1.6].flatMap((z): V3[] => [[0.8, -1, z], [-0.8, -1, z]])];
/** 점들이 서로 가장 덜 겹치는 쪽에서 본다. 화면의 위는 +Z(위에서 보면 +Y) */
export function viewOf(pts: readonly V3[]): { x: V3; y: V3 } {
  let best: { x: V3; y: V3; score: number } | null = null;
  for (const n of VIEWS) {
    const d = unit(n);
    const x = unit(cross(Math.abs(d[2]) > 0.99 ? [0, 1, 0] : [0, 0, 1], d));
    const y = cross(d, x);
    const at = pts.map((p): P2 => [dot(p, x), dot(p, y)]);
    let [near, far] = [Infinity, 0];
    at.forEach((p, a) => {
      for (let b = a + 1; b < at.length; b++) {
        const l = Math.hypot(p[0] - at[b]![0], p[1] - at[b]![1]);
        // 겹치는 것을 피하는 셈이라, 넉넉히 떨어진 점들의 차이는 보지 않는다
        if (l < near) near = l;
        if (l > far) far = l;
      }
    });
    const score = Math.min(near, far * 0.12) * 4 + far;
    if (!best || score > best.score * (1 + 1e-6)) best = { x, y, score };
  }
  return best!;
}

function pdfOf(d: StepDoc, items: readonly Item[], st: BendMore, f: Fmt): File {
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
  const file = flat(paperName(d));
  const head = { file, date: sheetAsk({ paper: '', scale: 0 }, d.name).date, unit: f.unit };
  const a = areaOf(paper);
  const near = 0.01 * unitOf(d);
  const pages: Page[] = [];
  let page!: Page;
  let y = 0;
  const put = (text: string | Line, at: P2, h: number, { most = Infinity, right = false, tint = 0 } = {}): void => {
    type.draw(page, typeof text === 'string' ? type.fold(text, h)[0]! : text, at, h, { most, right, tint });
    page.pen(THIN);
  };
  const title = `${tr('벤딩 표')} — ${file}`;
  const sheet = (): void => {
    page = emptySheet(paper, head, type, say);
    pages.push(page);
    y = a.y + a.h - BIG;
    put(title, [a.x, y], BIG, { most: a.w });
    y -= 4;
  };
  sheet();
  const { stretch, spring, grip } = st.use;
  const pct = (v: number): string => `${f.num(v * 100, 4)}%`;
  const given = ([['굽은 데가 늘어나는 만큼', stretch === null ? '' : pct(stretch)], ['스프링백', spring === null ? '' : pct(spring)], ['척이 무는 길이', grip === null ? '' : f.len(grip)]] as const).flatMap(([ko, v]) => (v ? [`${tr(ko)} ${v}`] : []));
  for (const s of [
    tr('돌림은 보내는 쪽으로 보아 시계 방향이 +입니다. 첫 굽힘은 돌림이 없습니다. 150°가 넘는 굽힘은 꺾인 점이 너무 멀어 둘로 나눠 적습니다.'),
    tr(st.own ? 'XYZ는 첫 끝이 원점이고, 첫 곧은 데가 +X, 첫 굽힘이 +Y 쪽입니다.' : 'XYZ는 파일의 좌표입니다. 여러 자리에 놓인 관은 첫 자리의 것입니다.'),
    given.length ? given.join(' · ') : tr('늘어남과 스프링백을 넣지 않아, 자를 길이는 가운데 선의 길이에 비스듬히 자른 끝에서 더 나온 만큼을 더한 것입니다.'),
  ])
    for (const line of type.fold(s, PLAIN, a.w)) {
      y -= 4.6;
      put(line, [a.x, y], PLAIN);
    }

  /** 칸들의 표. 쪽이 넘어가면 머리를 다시 적는다 */
  const table = (cols: readonly (readonly [head: string, wide: number, right?: true])[], rows: readonly { cells: string[]; off?: boolean }[]): void => {
    const free = (a.w - cols.reduce((n, c) => n + c[1], 0)) / Math.max(1, cols.filter((c) => !c[1]).length);
    const wide = cols.map((c) => c[1] || free);
    const edges = wide.reduce<number[]>((e, v) => [...e, e[e.length - 1]! + v], [a.x]);
    const heads = cols.map(([s], i) => type.fold(s, SMALL, wide[i]! - 1.6));
    const deep = Math.max(...heads.map((x) => x.length)) * LESS + 2 * AIR;
    const cell = (s: string | Line, i: number, base: number, h: number): void => put(s, [cols[i]![2] ? edges[i + 1]! - 0.8 : edges[i]! + 0.8, base], h, { most: wide[i]! - 1.6, right: !!cols[i]![2] });
    const top = (): void => {
      page.line([a.x, y], [a.x + a.w, y]);
      heads.forEach((list, i) => list.forEach((s, k) => cell(s, i, y - AIR - SMALL - 0.4 - k * LESS, SMALL)));
      y -= deep;
      page.pen(0.5);
      page.line([a.x, y], [a.x + a.w, y]);
      page.pen(THIN);
    };
    top();
    for (const { cells, off } of rows) {
      const lines = cells.map((s, i) => type.fold(s, PLAIN, wide[i]! - 1.6));
      const high = Math.max(...lines.map((x) => x.length)) * ROW + 2 * AIR;
      if (y - high < a.y) {
        sheet();
        y -= 2;
        top();
      }
      lines.forEach((list, i) => list.forEach((s, k) => cell(s, i, y - AIR - PLAIN - 0.5 - k * ROW, PLAIN)));
      if (off) {
        // 살펴볼 줄은 왼쪽에 굵은 선으로도 가린다
        page.pen(0.9);
        page.line([a.x, y - 0.7], [a.x, y - high + 0.7]);
        page.pen(THIN);
      }
      y -= high;
      page.line([a.x, y], [a.x + a.w, y]);
    }
  };
  const long = (ko: string): string => `${tr(ko)}${f.unit ? ` (${f.unit})` : ''}`;
  const who = (x: BendGroup): string => [nos(x), names(x, tr)].filter(Boolean).join('  ');

  for (const item of items.filter((x) => x.plan.rows.length)) {
    const { x, tube, plan } = item;
    const notes = remarks(item, st, f, near, tr);
    const facts = [tr(sectionText(tube, f)), tr(`굽힘 ${fmtCount(plan.rows.length)}곳`), tr(`온 길이 ${f.len(plan.long)}`), tr(`자를 길이 ${f.len(cutLength(tube, plan, st.use))}`)].join(' · ');
    const title2 = type.fold(`${who(x)}  ×${fmtCount(x.places.length)}`, 3.2, a.w);
    const under = [facts, ...(notes.length ? [notes.join(' · ')] : [])].flatMap((s) => type.fold(s, PLAIN, a.w));
    const steps = stepsOf(item);
    // 그림과 표의 앞 세 줄까지는 한 쪽에
    if (y - 9 - title2.length * 4.6 - under.length * ROW - TALL - 26 < a.y) sheet();
    y -= 9;
    title2.forEach((s, k) => put(s, [a.x, y - k * 4.6], 3.2));
    y -= (title2.length - 1) * 4.6;
    for (const s of under) put(s, [a.x, (y -= ROW + 0.4)], PLAIN);
    y -= 2;
    picture(page, type, item, { x: a.x, y: y - TALL, w: a.w, h: TALL }, tr);
    y -= TALL + 2;
    // 첫 칸은 가장 긴 이름(「Hinteres Ende」)이 한 줄에 드는 만큼, 수의 칸들이 나머지를 나눈다
    const first = steps.reduce((m, s) => Math.max(m, type.wide(tr(s.name), PLAIN)), type.wide(tr('점'), SMALL)) + 2;
    const share = [21, 19, 21, ...(spring === null ? [] : [22]), 19, 23, 23, 23];
    const each = (a.w - first) / share.reduce((n, v) => n + v, 0);
    const heads = [long('보냄'), `${tr('돌림')} (°)`, `${tr('굽힘 각')} (°)`, ...(spring === null ? [] : [`${tr('스프링백까지')} (°)`]), long('반지름'), long('X'), long('Y'), long('Z')];
    const short = new Set(plan.rows.flatMap((r, i) => (grip !== null && r.feed < grip * (1 - 1e-6) ? [i] : [])));
    table(
      [[tr('점'), first], ...heads.map((s, i) => [s, share[i]! * each, true] as const)],
      steps.map(({ name, at, row, feed }) => ({
        cells: [tr(name), feed === null ? '' : f.lenNum(feed), row ? (row.roll === null ? '—' : degText(row.roll, f)) : '', row ? degText(row.angle, f) : '', ...(spring === null ? [] : [row ? degText(row.angle * (1 + spring), f) : '']), row ? f.lenNum(row.r) : '', ...at.map((v) => f.lenNum(v))],
        off: (row ? short.has(plan.rows.indexOf(row)) : false) || (feed !== null && !row && grip !== null && feed < grip * (1 - 1e-6)),
      })),
    );
  }
  const plain = items.filter((x) => !x.plan.rows.length);
  if (plain.length) {
    if (y - 34 < a.y) sheet();
    y -= 9;
    put(tr('곧은 관'), [a.x, y], 3.2);
    y -= 2.5;
    table([[tr('번호'), 18], [tr('이름'), 0], [tr('바깥 치수와 두께'), 42], [long('온 길이'), 24, true], [long('자를 길이'), 26, true], [tr('개수'), 15, true]], plain.map(({ x, tube, plan }) => ({ cells: [nos(x), names(x, tr), tr(sectionText(tube, f)), f.lenNum(plan.long), f.lenNum(cutLength(tube, plan, st.use)), fmtCount(x.places.length)] })));
  }
  pages.forEach((p, i) => numberSheet(p, paper, i + 1, pages.length));
  return { text: pdfFile(pages, title, type.fonts), type: 'application/pdf', tail: '-bending.pdf', notes: [`벤딩 표를 PDF로 저장했습니다: 모두 ${fmtCount(pages.length)}쪽.`] };
}

/** 가운데 선의 그림: 관의 굵기만큼 옅은 띠, 가운데 선, 꺾인 점까지 늘인 선과 번호, 좌표축 */
function picture(page: Page, type: Type, { tube, plan }: Item, box: { x: number; y: number; w: number; h: number }, tr: Say): void {
  const { starts, end } = walk(tube);
  const path: V3[] = [tube.p];
  starts.forEach(({ at, o, axis }, i) => {
    const { angle } = tube.bends[i]!;
    const n = Math.max(4, Math.ceil(angle / 0.1));
    for (let k = 0; k <= n; k++) path.push(go(o, turn(go(at, o, -1), axis, (angle * k) / n), 1));
  });
  path.push(end);
  const { x, y } = viewOf(plan.points.map((p) => p.at));
  const seen = (p: V3): P2 => [dot(p, x), dot(p, y)];
  const all = [...path, ...plan.points.map((p) => p.at)].map(seen);
  const [lo, hi] = [0, 1].map((s) => [0, 1].map((k) => all.reduce((m, p) => (s ? Math.max(m, p[k]!) : Math.min(m, p[k]!)), s ? -Infinity : Infinity))) as [P2, P2];
  const s = tube.section;
  const thick = s.kind === 'round' ? s.d : Math.min(s.w, s.h);
  // 좌표축을 둘 왼쪽과, 두 끝의 글을 둘 오른쪽을 비운다
  const room = { x: box.x + 20, y: box.y + 5, w: box.w - 34, h: box.h - 10 };
  const k = Math.min(room.w / (hi[0] - lo[0] + thick || 1), room.h / (hi[1] - lo[1] + thick || 1));
  const at = ([u, v]: P2): P2 => [room.x + room.w / 2 + (u - (lo[0] + hi[0]) / 2) * k, room.y + room.h / 2 + (v - (lo[1] + hi[1]) / 2) * k];
  const line = path.map((p) => at(seen(p)));
  page.pen(Math.max(0.6, thick * k), [], 0, 0.86);
  page.stroke([{ kind: 'poly', pts: line }]);
  page.pen(0.18, [1.2, 0.9], 0, 0.45);
  page.stroke([{ kind: 'poly', pts: plan.points.map((p) => at(seen(p.at))) }]);
  page.pen(0.35);
  page.stroke([{ kind: 'poly', pts: line }]);
  const round = (c: P2, r: number): P2[] => Array.from({ length: 28 }, (_, i) => [c[0] + r * Math.cos((i * Math.PI) / 14), c[1] + r * Math.sin((i * Math.PI) / 14)]);
  const mid = (text: string, c: P2, h: number): void => {
    const [one] = type.fold(text, h);
    type.draw(page, one!, [c[0] - type.wide(text, h) / 2, c[1] - h / 2], h, {});
  };
  plan.points.forEach((p, i) => {
    const c = at(seen(p.at));
    const name = tr(pointName(p, i));
    if (p.bend === null) {
      // 두 끝의 글은 관이 가지 않는 쪽에
      const next = at(seen(plan.points[i ? i - 1 : 1]!.at));
      const l = Math.hypot(c[0] - next[0], c[1] - next[1]) || 1;
      const w = type.wide(name, SMALL);
      page.pen(THIN);
      mid(name, [c[0] + ((c[0] - next[0]) / l) * (w / 2 + 2.4), c[1] + ((c[1] - next[1]) / l) * 3.2], SMALL);
      return;
    }
    const r = Math.max(RING, type.wide(name, SMALL) / 2 + 0.9);
    page.pen(THIN, [], 0, 1);
    page.fill([round(c, r)]);
    page.pen(THIN);
    page.stroke([{ kind: 'poly', pts: round(c, r) }], true);
    mid(name, c, SMALL);
  });
  const o: P2 = [box.x + 8, box.y + 8];
  page.pen(THIN);
  (['X', 'Y', 'Z'] as const).forEach((name, i) => {
    const v: P2 = [x[i]!, y[i]!];
    const l = Math.hypot(...v);
    if (l < 0.05) return;
    page.line(o, [o[0] + v[0] * 6, o[1] + v[1] * 6]);
    mid(name, [o[0] + v[0] * 6 + (v[0] / l) * 1.9, o[1] + v[1] * 6 + (v[1] / l) * 1.9], 1.8);
  });
  page.pen(THIN);
}
