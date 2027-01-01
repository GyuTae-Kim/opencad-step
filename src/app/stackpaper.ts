/**
 * 공차 쌓기의 파일(600차 — 저장할 때 받는 조각): 사슬의 부품을 자른 그림에 면의 번호와 치수의 화살표를 놓은 쪽과 표를 PDF로, 표를 엑셀과 CSV로. 줄과 수와 주의는 화면과 같다(stacksay.ts).
 *
 * - 그림은 사슬에 든 부품만 그린다. 자른 평면은 틈의 방향을 담아, 화살표의 길이가 그 축척의 실제 길이다(stackpic.ts)
 * - 화살표마다 한 줄을 쓴다. 겹치지 않는 것끼리는 같은 줄에 놓는다. 맨 바깥 줄이 틈이다
 * - 말은 화면 언어로 적는다(검사표와 같다). 만든 파일은 이 기기에 저장할 뿐, 어디로도 보내지 않는다
 */
import { translate } from '../../site/i18n-core.mjs';
import { type FaceSurfacePayload, reviveFaceSurfaces } from '../facesurf';
import type { V3 } from '../math';
import { flat } from './bom';
import { screenLanguage } from './display';
import type { StepDoc } from './doc';
import { toCsv } from './export';
import { fmtCount } from './format';
import { hatchOf, pickPatterns } from './hatch';
import { type Dec, dec, minus, show, tolText } from './inspect';
import { inker } from './nameink';
import type { P2, Seg } from './outline';
import { areaOf, PAPERS, SCALES } from './paper';
import { num as pdfNum, type Page, pdfFile, type Tint } from './pdf';
import { sheetAsk } from './pdfdlg';
import { type Line, Type } from './pdftext';
import { PLAIN, THIN } from './projectpdf';
import { boxOf, cutBodies, type CutLoop, sectionFrame } from './sectioncut';
import { cutPart } from './sectiondxf';
import type { SetFile } from './setjob';
import { emptySheet, numberSheet, type SetWords } from './setpaper';
import type { Chain, Extra, Set1, Stack, Told } from './stack';
import type { Body1, Seen } from './stackface';
import { pickPlanes, rowsFor, spreadOut } from './stackpic';
import { fromText, longText, noText, pairText, type Report, type Share, sizeTol, tightText } from './stacksay';
import { stepWords } from './stepsay';
import { ENGLISH } from './stepwords';
import { type Cell, writeXlsx } from './xlsx';

/** 저장할 사슬 */
export interface StackSource {
  d: StepDoc;
  /** 붙인 이름(없으면 빈 글) */
  name: string;
  picks: readonly Seen[];
  /** 면마다 부품의 이름 */
  parts: readonly string[];
  bodies: readonly Body1[];
  chain: Chain;
  /** 사슬의 치수 뒤에 직접 넣은 줄이 이어진다 */
  told: readonly Told[];
  sets: readonly Set1[];
  extras: readonly Extra[];
  stack: Stack;
  report: Report;
  unit: string;
  places: number;
  /** 요구하는 틈의 글(없으면 빈 글) */
  need: string;
}
const say = (ko: string): string => translate(ko, screenLanguage());
/** 화면 글의 이름표에 든 방향을 가두는 글자를 뺀다 */
const bare = (s: string): string => s.replace(/[\u2066-\u2069]/g, '');
/** 무엇을 잰 치수인지(화면 글의 열쇠) */
export const whatOf = (s: Pick<StackSource, 'picks'>, l: Chain['links'][number]): string => (l.what === 'length' ? '길이' : l.what === 'coaxial' ? '두 축의 어긋남' : s.picks[l.faces[0]!]!.use.inner ? '구멍 지름' : '바깥 지름');
/** 몫 하나의 번호와 이름 */
const shareName = (s: StackSource, x: Share, tr: (ko: string) => string): string => (x.loose !== undefined ? `${pairText(s.chain.loose[x.loose]!.faces)} ${tr('끼움이 떠 있는 만큼')}` : x.extra !== undefined ? `${noText(s.chain, s.chain.links.length + x.extra)} ${s.extras[x.extra]!.name}` : `${noText(s.chain, x.link!)} ${bare(s.parts[s.chain.links[x.link!]!.faces[0]!]!)} ${tr(whatOf(s, s.chain.links[x.link!]!))}`);
const tolOf = (s: StackSource, i: number): string => { const x = s.sets[i]!; return tolText(x.own === undefined ? x.tol : x.own); };
/** 틈에 드는 몫의 글: +1 · −0.5. 끼움에만 드는 지름은 0이다 */
const shareText = (d: Dec): string => (d.n > 0n ? `+${show(d)}` : show(d));

// ───────────────────────── 표 ─────────────────────────

/** CSV와 엑셀의 줄 */
function rowsOf(s: StackSource): Cell[][] {
  const { chain, told, stack, sets, report } = s;
  const num = (d: Dec | null | undefined, places = 0): Cell => (d ? { num: show(d), places: Math.max(places, d.s) } : '');
  const bold = (ko: string): Cell => ({ text: say(ko), bold: true });
  const all = minus(stack.worst.hi, stack.worst.lo);
  // 범위를 내지 않았으면 몫도 적지 않는다: 모르는 치수가 빠진 몫이다
  const sure = !report.blank.length;
  const rate = (d: Dec): Cell => (sure && all.n > 0n && d.n ? { num: ((Number(show(d)) / Number(show(all))) * 100).toFixed(1), places: 1 } : '');
  const names = (l: { faces: readonly number[] }): string => bare(s.parts[l.faces[0]!]!);
  const limits = (i: number): [Cell, Cell] => (told[i]!.from && told[i]!.from !== 'half' ? [num(told[i]!.lo), num(told[i]!.hi)] : ['', '']);
  return [
    [bold('공차 쌓기'), s.name],
    [bold('파일 이름'), s.d.name],
    ...(s.need ? [[bold('요구하는 틈'), s.need] as Cell[]] : []),
    [],
    ['면', '부품 이름', '항목', '공칭', '공차', '하한', '상한', '단위', '틈에 드는 몫', '틈을 흔드는 양', '몫 (%)', '잰 값', '한계가 온 데'].map(bold),
    ...chain.links.map((l, i): Cell[] => [noText(chain, i), names(l), say(whatOf(s, l)), num(told[i]!.nominal), tolOf(s, i), ...limits(i), s.unit, { num: show(told[i]!.share), places: told[i]!.share.s }, num(stack.spread[i]), rate(stack.spread[i]!), num(sets[i]!.got), say(fromText(told[i]!, sets[i]!))]),
    ...s.extras.map((x, j): Cell[] => { const i = chain.links.length + j; return [noText(chain, i), '', x.name || say('직접 넣은 줄'), num(told[i]!.nominal), tolOf(s, i), ...limits(i), s.unit, { num: '1', places: 0 }, num(stack.spread[i]), rate(stack.spread[i]!), '', say(fromText(told[i]!, sets[i]!))]; }),
    ...chain.loose.map((x, j): Cell[] => [x.faces.map((i) => i + 1).join(' ↔ '), '', say('끼움이 떠 있는 만큼'), '', '', '', '', s.unit, '', num(stack.floats[j]), rate(stack.floats[j]!), '', '']),
    [],
    [bold('틈'), bold('최소'), bold('최대'), bold('단위'), bold('비고')],
    [say('공칭'), num(stack.nominal), num(stack.nominal), s.unit, ''],
    ...report.lines.map((x): Cell[] => [say(x.label), x.lo ? num(x.lo) : say('모름'), x.hi ? num(x.hi) : say('모름'), s.unit, [...x.bad, ...x.fine, ...(x.hint ? [x.hint] : [])].map(say).join('; ')]),
    ...report.blank.map((x): Cell[] => [x.nos ?? '', say(x.text)]),
    ...(report.shares.some((x) => x.tight) ? [[], [bold('틈을 크게 흔드는 차례'), bold('틈을 흔드는 양'), bold('몫 (%)'), bold('조일 폭')] as Cell[], ...report.shares.map((x): Cell[] => [shareName(s, x, say), num(x.w), { num: (x.part * 100).toFixed(1), places: 1 }, x.tight ? say(tightText(x.tight, (v) => longText(v, s))) : ''])] : []),
    [],
    ...report.notes.map((n): Cell[] => [n.faces ?? '', say(n.text)]),
  ];
}
export function stackCsv(s: StackSource): SetFile {
  const rows = rowsOf(s).map((r) => r.map((c) => (typeof c === 'string' ? c : 'num' in c ? c.num : c.text)));
  return { text: `\ufeff${toCsv(rows)}`, type: 'text/csv', tail: '-tolerance-stack.csv', notes: [`공차 쌓기를 CSV로 저장했습니다: 치수 ${fmtCount(s.chain.links.length)}개.`] };
}
export async function stackXlsx(s: StackSource): Promise<SetFile> {
  const text = await writeXlsx([{ name: say('공차 쌓기').slice(0, 31), rows: rowsOf(s), wide: [14, 26, 18, 12, 18, 12, 12, 7, 13, 14, 9, 12, 36] }]);
  return { text, type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', tail: '-tolerance-stack.xlsx', notes: [`공차 쌓기를 엑셀 파일로 저장했습니다: 치수 ${fmtCount(s.chain.links.length)}개.`] };
}

// ───────────────────────── 그림과 쪽 ─────────────────────────

/** 종이 mm: 제목 · 작은 글자, 화살표의 줄 사이, 화살촉의 길이와 반너비, 번호 동그라미의 반지름 */
const [BIG, SMALL, ROW, HEAD, SLIM, RING] = [4.5, 2, 6.2, 2.4, 0.42, 2.5];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** 토막을 돌리고(m · dir) 옮긴다 */
const carried = (s: Seg, m: (p: P2) => P2, dir: (p: P2) => P2): Seg =>
  s.kind === 'line' ? { kind: 'line', a: m(s.a), b: m(s.b) } : s.kind === 'poly' ? { ...s, pts: s.pts.map(m) } : s.kind === 'conic' ? { ...s, c: m(s.c), u: dir(s.u), v: dir(s.v) } : { ...s, ctrl: s.ctrl.map((q) => [...m([q[0], q[1]]), q[2]] as [number, number, number]) };

/** 가운데를 c에 둔 글. up이면 왼쪽으로 눕힌다 */
function label(page: Page, type: Type, text: string, c: P2, h: number, up: boolean, wide: number, tint: Tint): void {
  const line = type.fold(text, h)[0]!;
  if (!up) return type.draw(page, line, [c[0] - wide / 2, c[1] - h / 2], h, { tint });
  page.put(`q 0 1 -1 0 ${pdfNum(c[0])} ${pdfNum(c[1])} cm`);
  type.draw(page, line, [-wide / 2, -h / 2], h, { tint });
  page.put('Q');
}

export function stackPdf(s: StackSource, surfaces: FaceSurfacePayload | null): SetFile {
  const { d, chain, told, stack, report, picks, unit, places } = s;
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
  const tr = (ko: string): string => bare(translate(ko, lang));
  const frame: SetWords = { say: (lang === own && words) || ENGLISH, material: '', mass: '' };
  const file = flat(d.name);
  const date = sheetAsk({ paper: '', scale: 0 }, d.name).date;
  const paper = PAPERS.find((p) => p.key === 'A4')!;
  const a = areaOf(paper);
  const pages: { page: Page; paper: (typeof PAPERS)[number] }[] = [];
  let page!: Page;
  let y = 0;
  const put = (text: string | Line, at: P2, h: number, { most = Infinity, right = false, tint = 0 } = {}): void => {
    type.draw(page, typeof text === 'string' ? type.fold(text, h)[0]! : text, at, h, { most, right, tint });
    page.pen(THIN);
  };
  const title = [tr('공차 쌓기'), flat(s.name)].filter(Boolean).join(' — ');
  const long = (v: Dec): string => longText(v, s);
  const gapText = report.lines[0]!.lo ? report.lines[0]!.text : tr('모름');
  const turn = (scale?: number): void => {
    page = emptySheet(paper, { file, date, unit, ...(scale ? { scale } : {}) }, type, frame);
    pages.push({ page, paper });
    y = a.y + a.h - BIG;
    put(title, [a.x, y], BIG, { most: a.w });
    y -= 1.6;
  };
  const write = (text: string, h = PLAIN, x = a.x, w = a.w, tint = 0): void => {
    for (const line of type.fold(text, h, w)) {
      y -= h * 1.8;
      if (y < a.y) {
        turn();
        y -= h * 1.8;
      }
      put(line, [x, y], h, { tint });
    }
  };
  const result = [`${tr('공칭')} ${long(stack.nominal)}`, ...report.lines.map((x) => `${tr(x.label)} ${x.lo ? x.text : tr(x.text)}${[...x.bad, ...x.fine].map((b) => ` · ${tr(b)}`).join('')}`), ...report.blank.map((x) => `${tr(x.text)}${x.nos ? ` ${x.nos}` : ''}`), ...(s.need ? [`${tr('요구하는 틈')} ${s.need}`] : [])];

  // ── 자른 그림: 틈의 방향이 종이의 가로나 세로에 눕게 돌린다 ──
  const kinds = d.faces!.kinds;
  const surf = reviveFaceSurfaces(surfaces);
  const inChain = new Set(picks.map((p) => p.use.part));
  const mine = s.bodies.filter((b) => inChain.has(b.part));
  const cutParts = mine.map((b) => cutPart(d, b.mesh, surf));
  const unitMm = { mm: 1, in: 25.4, m: 1000 }[unit] ?? 1;
  // 지나는 면의 수가 같은 평면끼리는 부품이 적은 토막으로 잘리는 것: 집의 두 벽만 자르면 한 부품인 줄 알 수 없다
  const tries = pickPlanes(s.bodies, picks, chain.way, kinds).slice(0, 4).map((x) => ({ at: x, cut: cutBodies(cutParts, x, { faces: kinds, edges: d.edges?.kinds ?? [] }, 1 / unitMm).bodies }));
  const pieces = (x: (typeof tries)[number]): number => x.cut.reduce((n, c) => n + c.loops.filter((l) => !l.hole).length, 0) + 1000 * (mine.length - x.cut.length);
  const { at, cut } = tries.reduce((m, x) => (pieces(x) < pieces(m) ? x : m));
  const { X, Y } = sectionFrame(at.normal);
  const w2: P2 = [dot(chain.way, X), dot(chain.way, Y)];
  const up = Math.abs(w2[1]) > Math.abs(w2[0]) + 1e-9;
  const sign = (up ? w2[1] : w2[0]) < 0 ? -1 : 1;
  const e: P2 = [w2[0] * sign, w2[1] * sign];
  /** 단면 좌표 → [틈의 방향으로 잰 자리, 그 옆]. 가로면 옆은 위, 세로면 옆은 오른쪽 */
  const lay = (p: P2): P2 => (up ? [e[0] * p[0] + e[1] * p[1], e[1] * p[0] - e[0] * p[1]] : [e[0] * p[0] + e[1] * p[1], e[0] * p[1] - e[1] * p[0]]);
  const flatten = (p: V3): P2 => lay([dot(p, X), dot(p, Y)]);
  /** 종이의 가로 · 세로로: 가로 사슬이면 [자리, 옆], 세로 사슬이면 [옆, 자리] */
  const sheetWay = (p: P2): P2 => { const [g, h] = lay(p); return up ? [h, g] : [g, h]; };
  const loops = cut.map((c) => ({ ...c, loops: c.loops.map((l): CutLoop => ({ ...l, segs: l.segs.map((q) => carried(q, sheetWay, sheetWay)) })) }));
  const all = loops.flatMap((c) => c.loops.flatMap((l) => l.segs));
  const pos = (f: Seen): number => dot(f.use.at, chain.way) * sign;
  const spots = at.cuts.map((l) => l.flat().map(flatten));
  const box = boxOf(all);
  const [gx, hx] = up ? [1, 0] : [0, 1];
  const least = (l: readonly number[]): number => l.reduce((m, v) => Math.min(m, v), Infinity);
  const most1 = (l: readonly number[]): number => l.reduce((m, v) => Math.max(m, v), -Infinity);
  const sides = spots.flatMap((l) => l.map((p) => p[1]));
  // 자른 것이 없으면(열린 바디뿐) 면의 자리만으로 그림의 크기를 정한다
  const [low, high] = [least([box[gx]!, ...picks.map(pos)]), most1([box[gx + 2]!, ...picks.map(pos)])];
  const [near, far] = all.length || sides.length ? [least([box[hx]!, ...sides]), most1([box[hx + 2]!, ...sides])] : [0, 0];

  /** 화살표: 두 자리와 글. 틈이 마지막 */
  interface Arrow {
    from: number;
    to: number;
    text: string;
    /** 치수는 사슬을 따라 한쪽으로, 지름과 틈은 양쪽으로 */
    one?: true;
    gap?: true;
  }
  const arrows: Arrow[] = chain.links.flatMap((l, i): Arrow[] => {
    const [p, q] = [picks[l.faces[0]!]!, picks[l.faces[1] ?? l.faces[0]!]!];
    const text = `${l.what === 'diameter' ? 'Ø' : ''}${long(told[i]!.nominal).replace(/ .*$/, '')}${sizeTol(tolOf(s, i))}${l.slant && s.sets[i]!.straight ? ` (${l.slant.angle.toFixed(1)}°)` : ''}`;
    if (l.what === 'coaxial') return [];
    return l.what === 'diameter' ? [{ from: pos(p) - p.use.r!, to: pos(p) + p.use.r!, text }] : [{ from: pos(p), to: pos(q), text, one: true }];
  });
  arrows.push({ from: chain.ends[0] * sign, to: chain.ends[1] * sign, text: `${tr('틈')} ${gapText}`, gap: true });

  // 축척: 그림과 화살표의 줄과 번호가 모두 드는 가장 큰 값
  const head = BIG + 1.6 + result.reduce((n, t) => n + type.fold(t, PLAIN, a.w).length, 0) * PLAIN * 1.8 + 3;
  const room: P2 = [a.w, a.h - head - 2 * SMALL * 1.8];
  const textWide = arrows.map((x) => type.wide(x.text, PLAIN));
  const plan = (k: number): { rows: number[]; many: number } => {
    const spans = arrows.map((x, i): [number, number] => { const [p, q] = [Math.min(x.from, x.to) * k, Math.max(x.from, x.to) * k]; const half = Math.max(textWide[i]! + 2, q - p, 2 * HEAD) / 2 + (q - p < 2 * HEAD + 1 ? 4 : 0); return [(p + q) / 2 - half, (p + q) / 2 + half]; });
    const rows = rowsFor(spans.slice(0, -1), 1.5);
    const last = rows.reduce((m, v) => Math.max(m, v + 1), 0);
    return { rows: [...rows, last], many: last + 1 };
  };
  const [longG, longH] = [Math.max(high - low, 1e-9), Math.max(far - near, 1e-9)];
  const side = 2 * RING + 7;
  const fits = (k: number): boolean => { const g = longG * k + 14; const h = longH * k + side + plan(k).many * ROW + 5; return up ? g <= room[1] && h <= room[0] : g <= room[0] && h <= room[1]; };
  const scale = SCALES.find((v) => fits(v * unitMm)) ?? SCALES[SCALES.length - 1]!;
  const k = scale * unitMm;
  turn(scale);
  for (const t of result) write(t);
  const { rows, many } = plan(k);
  // 그림을 남은 자리의 가운데에
  const [wide, tall] = [longG * k, longH * k + side + many * ROW + 5];
  const [x0, y1] = [a.x, y - 3];
  const free = y1 - a.y - 2 * SMALL * 1.8;
  /** 틈의 방향으로 g, 옆으로 h(단면 좌표)인 점의 종이 자리. 화살표의 줄은 가로 사슬이면 아래, 세로 사슬이면 오른쪽 */
  const base = up ? { g: a.y + 2 * SMALL * 1.8 + (free - wide) / 2, h: x0 + (a.w - tall) / 2 + side } : { g: x0 + (a.w - wide) / 2, h: y1 - (free - tall) / 2 - side };
  const go = (g: number, h: number): P2 => (up ? [base.h + (h - near) * k, base.g + (g - low) * k] : [base.g + (g - low) * k, base.h - (far - h) * k]);
  /** 화살표 줄 쪽으로 그림의 끝에서 m mm */
  const out = (g: number, m: number): P2 => { const p = go(g, up ? far : near); return up ? [p[0] + m, p[1]] : [p[0], p[1] - m]; };
  const onPaper = (s0: Seg): Seg => { const m = (p: P2): P2 => (up ? go(p[1], p[0]) : go(p[0], p[1])); return carried(s0, m, (p) => [p[0] * k, p[1] * k]); };

  const patterns = pickPatterns([loops], (part) => mine[part]!.mesh.positions);
  for (const c of loops) {
    const hatch = hatchOf(c.loops, patterns.get(c.part)!, [0, 0], 1 / k, []);
    page.pen(0.13, [], 0, 0.35);
    for (const [p, q] of hatch?.lines ?? []) page.stroke([onPaper({ kind: 'line', a: p, b: q })]);
  }
  page.pen(0.5);
  for (const c of loops) for (const l of c.loops) page.stroke(l.segs.map(onPaper), !l.open);

  // ── 면의 번호: 화살표 줄의 반대쪽에 늘어놓고 그 면까지 잇는다 ──
  const missed: number[] = [];
  const marks = picks.flatMap((_, i) => {
    const l = spots[i]!;
    if (!l.length) missed.push(i);
    // 번호 쪽에 가장 가까운 점. 곧은 벽이면 끝에서 조금 안쪽
    const best = l.reduce<P2 | null>((m, q) => (!m || (up ? q[1] < m[1] : q[1] > m[1]) ? q : m), null);
    const depth = l.reduce((m, q) => Math.max(m, Math.abs(q[1] - (best?.[1] ?? 0))), 0);
    const inset = Math.min(1.5 / k, depth / 2);
    return best ? [{ i, at: [best[0], best[1] + (up ? inset : -inset)] as P2 }] : [];
  }).sort((p, q) => p.at[0] - q.at[0] || p.i - q.i);
  const span: P2 = up ? [a.y + RING, y1 - RING] : [a.x + RING, a.x + a.w - RING];
  const along = spreadOut(marks.map((m) => go(m.at[0], near)[up ? 1 : 0]), 2 * RING + 0.8, span[0], span[1]);
  const lane = up ? go(low, near)[0] - 5 - RING : go(low, far)[1] + 5 + RING;
  marks.forEach((m, n) => {
    const c: P2 = up ? [lane, along[n]!] : [along[n]!, lane];
    const tip = go(...m.at);
    const l = Math.hypot(tip[0] - c[0], tip[1] - c[1]) || 1;
    page.pen(0.18);
    page.line([c[0] + ((tip[0] - c[0]) * RING) / l, c[1] + ((tip[1] - c[1]) * RING) / l], tip);
    page.pen(1.1);
    page.line(tip, [tip[0] + 0.01, tip[1]]);
    page.pen(0.3);
    page.stroke([{ kind: 'conic', c, u: [RING, 0], v: [0, RING], t0: 0, t1: 2 * Math.PI }], true);
    page.text(String(m.i + 1), c, PLAIN, { mid: true, most: 2 * RING - 1 });
  });

  // ── 화살표 ──
  const deep = arrows.map((_, i) => 5 + rows[i]! * ROW);
  const ticks = new Map<string, { g: number; to: number; axis: boolean }>();
  const tick = (g: number, to: number, axis: boolean): void => {
    const key = go(g, near).map((v) => v.toFixed(2)).join();
    const had = ticks.get(key);
    ticks.set(key, { g, to: Math.max(to, had?.to ?? 0), axis: axis && (had?.axis ?? true) });
  };
  const round = new Set(picks.filter((p) => p.use.kind === 'round').map((p) => pos(p).toFixed(9)));
  arrows.forEach((x, i) => { for (const g of [x.from, x.to]) tick(g, deep[i]! + 1.2, round.has(g.toFixed(9))); });
  for (const { g, to, axis } of ticks.values()) {
    // 축이면 그림을 가로질러 일점쇄선으로, 면이면 그 면의 끝에서
    const ends = spots.flatMap((l) => l.filter((p) => Math.abs(p[0] - g) * k < 0.02).map((p) => p[1]));
    const from = axis || !ends.length ? null : ends.reduce((m, v) => (up ? Math.max(m, v) : Math.min(m, v)));
    page.pen(axis ? 0.18 : 0.13, axis ? [5, 1.2, 0.8, 1.2] : []);
    const begin = axis ? go(g, up ? near : far) : go(g, from ?? (up ? far : near));
    page.line(axis ? (up ? [begin[0] - 2, begin[1]] : [begin[0], begin[1] + 2]) : begin, out(g, to));
  }
  const gapTint: readonly [number, number, number] = [0.72, 0.11, 0.11];
  arrows.forEach((x, i) => {
    const [p, q] = [out(x.from, deep[i]!), out(x.to, deep[i]!)];
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const u: P2 = l > 1e-9 ? [(q[0] - p[0]) / l, (q[1] - p[1]) / l] : up ? [0, 1] : [1, 0];
    const tint = x.gap ? gapTint : 0;
    page.pen(x.gap ? 0.5 : THIN, [], 0, tint);
    const tip = (c: P2, s0: number): void => page.fill([[c, [c[0] - s0 * u[0] * HEAD - u[1] * SLIM, c[1] - s0 * u[1] * HEAD + u[0] * SLIM], [c[0] - s0 * u[0] * HEAD + u[1] * SLIM, c[1] - s0 * u[1] * HEAD - u[0] * SLIM]]]);
    // 짧으면 화살표를 밖에서 안으로
    const tight = l < 2 * HEAD + 1;
    if (tight) {
      page.line([p[0] - u[0] * 5, p[1] - u[1] * 5], p);
      page.line(q, [q[0] + u[0] * 5, q[1] + u[1] * 5]);
      tip(p, 1);
      tip(q, -1);
    } else {
      const back = x.one ? 0 : HEAD * 0.8;
      page.line([p[0] + u[0] * back, p[1] + u[1] * back], [q[0] - u[0] * HEAD * 0.8, q[1] - u[1] * HEAD * 0.8]);
      tip(q, 1);
      if (x.one) {
        // 치수가 떠나는 쪽은 점으로
        page.pen(1.2);
        page.line(p, [p[0] + 0.01, p[1]]);
      } else tip(p, -1);
    }
    // 글: 화살표 위(세로 사슬이면 왼쪽에 눕혀). 지나는 선 위에서도 읽히게 바탕을 비운다
    const w = textWide[i]!;
    const mid: P2 = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    // 틈의 선은 굵어 조금 더 띄운다
    const lift = (x.gap ? 1.5 : 1) + PLAIN / 2;
    const c: P2 = up ? [mid[0] - lift, mid[1]] : [mid[0], mid[1] + lift];
    const [hw, hh] = up ? [PLAIN / 2 + 0.4, w / 2 + 0.6] : [w / 2 + 0.6, PLAIN / 2 + 0.4];
    page.pen(THIN, [], 0, 1);
    page.fill([[[c[0] - hw, c[1] - hh], [c[0] + hw, c[1] - hh], [c[0] + hw, c[1] + hh], [c[0] - hw, c[1] + hh]]]);
    page.pen(THIN, [], 0, tint);
    label(page, type, x.text, c, PLAIN, up, w, tint);
    page.pen(THIN);
  });
  y = a.y + 2 * SMALL * 1.8 + 0.2;
  const parts = [...new Set(picks.map((p, i) => (inChain.has(p.use.part) ? bare(s.parts[i]!) : '')))].filter(Boolean);
  put(tr('사슬에 든 부품만, 틈의 방향을 담은 평면으로 잘라 그렸습니다.') + (parts.length <= 6 ? ` ${parts.map(flat).join(' · ')}` : ''), [a.x, a.y + SMALL * 1.8 + 0.4], SMALL, { most: a.w, tint: 0.3 });
  if (missed.length) put(tr(`이 평면이 지나지 않는 면: ${missed.map((i) => i + 1).join(', ')}`), [a.x, a.y + 0.4], SMALL, { most: a.w, tint: 0.3 });

  // ── 표 ──
  turn();
  for (const t of result) write(t);
  y -= 4;
  const wides = [20, 0, 30, 20, 34, 20, 20, 22, 14, 20];
  wides[1] = a.w - wides.reduce((n, v) => n + v, 0);
  const edges = wides.reduce<number[]>((l, v) => [...l, l[l.length - 1]! + v], [a.x]);
  const right = (i: number): boolean => i >= 3 && i !== 4;
  const row = (cells: readonly string[], h: number, step: number, note = ''): void => {
    const lines = cells.map((t, i) => type.fold(t, h, wides[i]! - 1.8));
    const less = note ? type.fold(note, SMALL, a.w - wides[0]! - 2) : [];
    const deep1 = lines.reduce((m, l) => Math.max(m, l.length), 1) * step + less.length * 3.3 + 2.4;
    if (y - deep1 < a.y) {
      turn();
      y -= 3;
      if (step !== 3.4) heads();
    }
    lines.forEach((l, i) => l.forEach((t, n) => put(t, [right(i) ? edges[i + 1]! - 0.9 : edges[i]! + 0.9, y - 1.2 - h - 0.4 - n * step], h, { right: right(i), most: wides[i]! - 1.4 })));
    less.forEach((t, n) => put(t, [edges[1]! + 0.9, y - 1.2 - lines.reduce((m, l) => Math.max(m, l.length), 1) * step - (n + 1) * 3.3 + 0.9], SMALL, { tint: 0.35 }));
    y -= deep1;
    page.line([a.x, y], [a.x + a.w, y]);
  };
  const heads = (): void => {
    page.line([a.x, y], [a.x + a.w, y]);
    row([tr('면'), tr('부품 이름'), tr('항목'), tr('공칭'), tr('공차'), tr('하한'), tr('상한'), tr('틈을 흔드는 양'), '%', tr('잰 값')], SMALL, 3.4);
    page.pen(0.5);
    page.line([a.x, y], [a.x + a.w, y]);
    page.pen(THIN);
  };
  heads();
  const total = report.blank.length ? 0 : Number(show(minus(stack.worst.hi, stack.worst.lo)));
  const rate = (v: Dec): string => (total > 0 && v.n ? ((Number(show(v)) / total) * 100).toFixed(1) : '');
  chain.links.forEach((l, i) => {
    const t = told[i]!;
    const sure = t.from !== null && t.from !== 'half';
    row([noText(chain, i), flat(bare(s.parts[l.faces[0]!]!)), tr(whatOf(s, l)), `${l.what === 'length' ? (l.share.n < 0n ? '−' : '+') : l.what === 'diameter' ? 'Ø' : ''}${show(t.nominal)}`, tolOf(s, i), sure ? show(t.lo) : '', sure ? show(t.hi) : '', stack.spread[i]!.n ? show(dec(Number(show(stack.spread[i]!)).toFixed(places + 1))!) : '', rate(stack.spread[i]!), s.sets[i]!.got ? show(s.sets[i]!.got!) : ''], PLAIN, 4.2, `${tr(fromText(t, s.sets[i]!))} · ${tr('틈에 드는 몫')} ${shareText(t.share)}`);
  });
  s.extras.forEach((x, j) => {
    const i = chain.links.length + j;
    const t = told[i]!;
    const sure = t.from === 'own';
    row([noText(chain, i), '', flat(x.name) || tr('직접 넣은 줄'), `${t.nominal.n > 0n ? '+' : ''}${show(t.nominal)}`, tolOf(s, i), sure ? show(t.lo) : '', sure ? show(t.hi) : '', stack.spread[i]!.n ? show(dec(Number(show(stack.spread[i]!)).toFixed(places + 1))!) : '', rate(stack.spread[i]!), ''], PLAIN, 4.2, tr(fromText(t, s.sets[i]!)));
  });
  chain.loose.forEach((x, j) => { if (stack.floats[j]!.n) row([x.faces.map((i) => i + 1).join(' ↔ '), '', tr('끼움이 떠 있는 만큼'), '', '', '', '', show(dec(Number(show(stack.floats[j]!)).toFixed(places + 1))!), rate(stack.floats[j]!), ''], PLAIN, 4.2); });
  // ── 몫의 막대: 가장 큰 것이 반 너비 ──
  if (report.shares.length) {
    const [step, mark] = [5.4, a.w * 0.42];
    const side1 = (x: Share): string => `${long(x.w)} · ${(x.part * 100).toFixed(1)}%${x.tight ? ` · ${tr(tightText(x.tight, long))}` : ''}`;
    // 막대 옆의 글이 눌리지 않게 가장 긴 글의 자리를 먼저 뺀다
    const beside = report.shares.reduce((m, x) => Math.max(m, type.wide(side1(x), x.tight ? SMALL : PLAIN)), 0);
    const room1 = Math.max(a.w - mark - beside - 4, 25);
    if (y - 4 - PLAIN * 1.8 - Math.min(report.shares.length, 3) * step < a.y) turn();
    y -= 4;
    write(tr('틈을 크게 흔드는 차례'));
    y -= 1.5;
    for (const x of report.shares) {
      if (y - step < a.y) turn();
      y -= step;
      put(shareName(s, x, tr), [a.x, y + 1], PLAIN, { most: mark - 2 });
      const w = room1 * (x.part / report.shares[0]!.part);
      page.pen(THIN, [], 0, 0.45);
      page.fill([[[a.x + mark, y + 0.6], [a.x + mark + Math.max(w, 0.2), y + 0.6], [a.x + mark + Math.max(w, 0.2), y + 3.6], [a.x + mark, y + 3.6]]]);
      page.pen(THIN);
      put(side1(x), [a.x + mark + Math.max(w, 0.2) + 2, y + 1], x.tight ? SMALL : PLAIN, { most: a.w - mark - w - 2 });
    }
  }
  y -= 2;
  for (const x of report.lines) if (x.hint) write(tr(x.hint), SMALL, a.x, a.w, 0.2);
  for (const n of report.notes) write(`${n.faces ? `${n.faces} ` : ''}${tr(n.text)}`, SMALL, a.x, a.w, 0.2);
  pages.forEach((p, i) => numberSheet(p.page, p.paper, i + 1, pages.length));
  return { text: pdfFile(pages.map((p) => p.page), title, type.fonts), type: 'application/pdf', tail: '-tolerance-stack.pdf', notes: [`공차 쌓기의 그림과 표를 PDF로 저장했습니다: 모두 ${fmtCount(pages.length)}쪽.`, ...(missed.length ? [`이 평면이 지나지 않는 면: ${missed.map((i) => i + 1).join(', ')}`] : [])] };
}
