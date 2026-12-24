/**
 * 576차: 피치원의 지름 치수를 앱과 다른 셈으로 견주는 도우미. 원의 중심 · 지름은 모형을 만들 때 적어 둔 표(pitchcheck.ts의 Wheel)에서 손셈하고, 저장한 DXF · PDF를 앱 코드가 아닌 읽개로 되읽어
 * 치수의 수 · 화살촉의 두 끝 · 적힌 값이 그것과 같은지, 글 · 치수선 · 화살촉이 도면의 다른 어느 것과도 겹치지 않는지 본다. 앱의 자리 찾기 코드(pitchdims.ts)를 쓰지 않는다
 */
import { DEFAULT_DISPLAY } from '../src/app/display';
import type { SheetAsk } from '../src/app/paper';
import { FRONT, RIGHT, TOP } from '../src/app/projectdxf';
import { type ProjectWhat, viewFrame } from '../src/app/projectrun';
import { sectionFrame } from '../src/app/sectioncut';
import { camera, type Loaded, load, save, type Wheel } from './centercheck';
import type { Dxf } from './dxfread';
import { type Bore, drilled } from './holeText';
import { layerOf, savePdf, split, textBox, UNIT_MM } from './pdfcheck';
import { isText, type Pdf, type PdfPath, type PdfText } from './pdfread';
import { cross, dot, rng, unit, type V } from './projectcheck';
import { FreeText, pts, turned } from './solids';

export type P2 = [number, number];
interface Frame {
  X: V;
  Y: V;
  n: V;
}
/** 되읽은 지름 치수 하나 */
export interface Across {
  text: string;
  /** 두 끝(DXF는 정의점, PDF는 화살촉 — 하나뿐이면 다른 끝은 모른다)과 적힌 값(DXF의 42 — PDF에는 없다) */
  ends: [P2, P2 | null];
  value?: number;
  /** 글의 네 귀 */
  box: P2[];
  lines: [P2, P2][];
  heads: P2[][];
}
/** 한 장에서 읽은 것. mm은 종이 1 mm */
export interface Drawing {
  mm: number;
  across: Across[];
  /** 치수선이 가로질러도 되는 선(그림 · 중심선 · 자르는 선의 가는 토막)과, 그 가운데 원 · 원호의 중심과 반지름 */
  soft: { at: P2[]; c?: P2; r?: number; center: boolean }[];
  /** 가로지르지도 않을 선(전체 치수 · 지시선 · 표 · 자르는 선의 굵은 토막)과 채운 화살촉 */
  hard: { at: P2[]; what: string }[];
  words: { text: string; box: number[] }[];
  /** 빗금: PDF는 선마다, DXF는 고리마다(글이 그 안이면 안 된다) */
  hatch: { at: P2[] }[];
  blank: P2[][][];
  /** 그림마다의 왼쪽 아래(전체 치수의 끝에서) */
  low: P2[];
}
const hyp = (a: P2, b: P2): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
const corners = ([x0, y0, x1, y1]: readonly number[]): P2[] => [[x0!, y0!], [x1!, y0!], [x1!, y1!], [x0!, y1!]];
const spun = ([x, y]: P2, w: number, h: number, t: number): P2[] => corners([-w / 2, -h / 2, w / 2, h / 2]).map(([u, v]) => [x + u * Math.cos(t) - v * Math.sin(t), y + u * Math.sin(t) + v * Math.cos(t)]);
/** 글자 폭: 도면의 기본 글꼴은 글자마다 높이만큼, 소수점은 반 */
const count = (s: string): number => s.replace(/%%./g, '0').length - (s.includes('.') ? 0.5 : 0);

export function acrossDxf(d: Dxf): Drawing {
  const flat = d.dims.filter((x) => (x.c.get(70)![0]! & 7) === 0);
  const own = d.dims.filter((x) => (x.c.get(70)![0]! & 7) === 3);
  const v = (c: Map<number, number[]>, k: number): P2 => [c.get(k)![0]!, c.get(k + 10)![0]!];
  const mtext = (x: { c: Map<number, number[]>; text: string }): { h: number; t: number; w: number; mid: P2 } => {
    const h = x.c.get(40)![0]!;
    return { h, mid: v(x.c, 10), t: x.c.has(11) ? Math.atan2(v(x.c, 11)[1], v(x.c, 11)[0]) : 0, w: count(x.text.replace('\\U+2205', 'Ø')) * h };
  };
  const read = (x: Dxf['dims'][number]) => {
    const b = d.blocks.get(x.block)!;
    const word = b.find((e) => e.type === 'MTEXT')!;
    const { mid, w, h, t } = mtext(word);
    return { lines: b.filter((e) => e.type === 'LINE').map((e): [P2, P2] => [v(e.c, 10), v(e.c, 11)]), heads: b.filter((e) => e.type === 'SOLID').map((e) => [v(e.c, 12), v(e.c, 10), v(e.c, 11)]), box: spun(mid, w, h, t), text: word.text, h };
  };
  const all = flat.map(read);
  const mm = [...all, ...own.map(read)][0]!.h / 2.5;
  const [L, W] = [all.flatMap((x) => x.lines.map((l) => ({ at: l as P2[], what: '전체 치수' }))), all.map((x) => ({ text: x.text, box: around(x.box) }))];
  const bold = (e: Dxf['entities'][number]): boolean => e.layer === 'HOLE_TABLE' || (!!e.own && e.own.weight >= 70);
  const round = (e: Dxf['entities'][number]) => (e.type === 'CIRCLE' || e.type === 'ARC' ? { c: v(e.c, 10), r: e.c.get(40)![0]! } : {});
  return {
    mm,
    hatch: [],
    blank: d.hatches.map((h) => h.rings),
    across: own.map((x) => ({ ...read(x), value: x.c.get(42)![0]!, ends: [v(x.c, 10), v(x.c, 15)] as [P2, P2] })),
    soft: d.entities.filter((e) => !bold(e)).map((e) => ({ at: e.at, center: e.layer === 'CENTER', ...round(e) })),
    hard: [...L, ...all.flatMap((x) => x.heads.map((at) => ({ at: [...at, at[0]!], what: '화살촉' }))), ...d.entities.filter(bold).map((e) => ({ at: e.at, what: e.layer })), ...d.solids.map((s) => ({ at: [...s.at, s.at[0]!], what: '보는 방향' }))],
    words: [...W, ...d.words.map(({ text, at: [x, y], h, mid }) => ({ text, box: mid ? [x - (count(text) * h) / 2, y - h / 2, x + (count(text) * h) / 2, y + h / 2] : [x, y, x + count(text) * h, y + h] }))],
    low: flat.flatMap((h, i): P2[] => (i % 2 ? [] : [[Math.min(v(h.c, 13)[0], v(h.c, 14)[0]), Math.min(v(flat[i + 1]!.c, 13)[1], v(flat[i + 1]!.c, 14)[1])]])),
  };
}
const around = (at: readonly P2[]): number[] => [Math.min(...at.map((p) => p[0])), Math.min(...at.map((p) => p[1])), Math.max(...at.map((p) => p[0])), Math.max(...at.map((p) => p[1]))];

/** PDF의 첫 쪽. 길이는 이미 종이의 mm이다 */
export function acrossPdf(d: Pdf): Drawing {
  const art = split(d.pages[0]!)[1];
  const out: Drawing = { mm: 1, across: [], soft: [], hard: [], words: [], hatch: [], blank: [], low: [] };
  const flat: P2[][] = [];
  const used = new Set<PdfPath | PdfText>();
  art.forEach((x, i) => {
    const word = art[i + 1];
    if (isText(x) || !x.fill || !word || !isText(word) || !(x.at.length === 2 || (x.at.length === 1 && word.text.startsWith('Ø')))) return;
    // 채운 화살촉(둘, 가리키기만 하는 지름 치수면 하나) 바로 앞은 그 치수의 선들, 바로 뒤는 글이다
    const lines: PdfPath[] = [];
    for (let j = i - 1; j >= 0; j--) {
      const y = art[j]!;
      if (isText(y) || y.fill || layerOf(y) !== 'NOTE') break;
      lines.unshift(y);
    }
    used.add(x).add(word);
    const seg = lines.map((l): [P2, P2] => [l.at[0]![0]!, l.at[0]!.at(-1)!]);
    const heads = x.at.map((l) => l.slice(0, 3));
    if (!word.text.startsWith('Ø')) {
      // 전체 치수 하나는 선 셋이나 다섯이다: 그 앞의 것은 앞의 다른 선
      const own = seg.slice(-(seg.length >= 5 && Math.abs(hyp(...seg.at(-1)!) - 2.5) < 1e-2 ? 5 : 3));
      for (const l of lines.slice(-own.length)) used.add(l);
      out.hard.push(...own.map((at) => ({ at: at as P2[], what: '전체 치수' })), ...heads.map((h) => ({ at: [...h, h[0]!], what: '화살촉' })));
      out.words.push({ text: word.text, box: textBox(word) });
      flat.push(heads.map((h) => h[0]!));
      return;
    }
    for (const l of lines) used.add(l);
    const t = word.turn ?? (word.up ? Math.PI / 2 : 0);
    const flip = textBox({ ...word, at: [0, 0], turn: undefined, up: false });
    const go = ([u, v]: P2): P2 => [word.at[0] + u * Math.cos(t) - v * Math.sin(t), word.at[1] + u * Math.sin(t) + v * Math.cos(t)];
    out.across.push({ text: word.text, ends: [heads[0]![0]!, heads[1]?.[0] ?? null], box: corners(flip).map(go), lines: seg, heads });
  });
  for (const x of art) {
    if (used.has(x)) continue;
    if (isText(x)) out.words.push({ text: x.text, box: textBox(x) });
    else if (x.fill) for (const h of x.at) out.hard.push({ at: h, what: '보는 방향' });
    else if (x.width < 0.2) out.hatch.push({ at: x.at[0]! });
    else if (layerOf(x) === 'NOTE') out.hard.push({ at: x.at[0]!, what: '지시선 · 표' });
    // 자르는 선의 굵은 토막은 6 mm까지의 직선이다(자른 윤곽은 닫힌 고리로 그린다)
    else if (layerOf(x) === 'SECTION' && x.at[0]!.length === 2 && !x.curves && hyp(x.at[0]![0]!, x.at[0]![1]!) < 6.01) out.hard.push({ at: x.at[0]!, what: '자르는 선' });
    else out.soft.push({ at: x.at[0]!, center: layerOf(x) === 'CENTER', ...(x.curves ? circle(x.at[0]!) : {}) });
  }
  for (let i = 0; i + 1 < flat.length; i += 2) out.low.push([Math.min(...flat[i]!.map((p) => p[0])), Math.min(...flat[i + 1]!.map((p) => p[1]))]);
  return out;
}
/** 곡선이 원이나 원호면 그 중심과 반지름 */
function circle(at: readonly P2[]): { c?: P2; r?: number } {
  const [p, q, s] = [at[0]!, at[Math.floor(at.length / 3)]!, at[Math.floor((2 * at.length) / 3)]!];
  const g = 2 * (p[0] * (q[1] - s[1]) + q[0] * (s[1] - p[1]) + s[0] * (p[1] - q[1]));
  if (Math.abs(g) < 1e-9) return {};
  const [a, b, c] = [p, q, s].map(([u, v]) => u * u + v * v) as [number, number, number];
  const o: P2 = [(a * (q[1] - s[1]) + b * (s[1] - p[1]) + c * (p[1] - q[1])) / g, (a * (s[0] - q[0]) + b * (p[0] - s[0]) + c * (q[0] - p[0])) / g];
  const r = hyp(o, p);
  return at.every((u) => Math.abs(hyp(u, o) - r) < 0.01 + r * 1e-3) ? { c: o, r } : {};
}

const side = (a: P2, b: P2, c: P2): number => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const meet = (a: P2, b: P2, c: P2, d: P2): boolean => side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
/** 볼록한 네모(세모) 안인지 */
const within = (p: P2, l: readonly P2[]): boolean => {
  const s = l.map((q, i) => Math.sign(side(q, l[(i + 1) % l.length]!, p)));
  return s.every((v) => v > 0) || s.every((v) => v < 0);
};
/** 고리 안인지(짝홀) */
const inside = ([x, y]: P2, l: readonly P2[]): boolean => l.reduce((on, a, i) => ((b) => a[1] > y !== b[1] > y && x < a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) ? !on : on)(l[(i + 1) % l.length]!), false);
/** 토막이 볼록한 꼴의 안을 지나는지 */
const through = (a: P2, b: P2, l: readonly P2[]): boolean => within(a, l) || within(b, l) || l.some((p, i) => meet(a, b, p, l[(i + 1) % l.length]!));
/** 꺾은선이 볼록한 꼴의 안을 지나는지 — 멀리 있는 것은 상자로 먼저 */
const hits = (at: readonly P2[], l: readonly P2[], b = around(l)): boolean => at.some((q, i) => i > 0 && Math.max(q[0], at[i - 1]![0]) >= b[0]! && Math.min(q[0], at[i - 1]![0]) <= b[2]! && Math.max(q[1], at[i - 1]![1]) >= b[1]! && Math.min(q[1], at[i - 1]![1]) <= b[3]! && through(at[i - 1]!, q, l));
/** 나란하고(7도 안) 0.25 mm 안에 붙어 함께 가는 길이 */
function beside([a, b]: [P2, P2], [c, d]: [P2, P2], mm: number): number {
  const [l, m] = [hyp(a, b), hyp(c, d)];
  if (!(l > 0 && m > 0)) return 0;
  const u: P2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  if (Math.abs(u[0] * (d[1] - c[1]) - u[1] * (d[0] - c[0])) > 0.122 * m) return 0;
  let n = 0;
  for (let k = 0; k < 200; k++) {
    const p: P2 = [c[0] + ((d[0] - c[0]) * (k + 0.5)) / 200, c[1] + ((d[1] - c[1]) * (k + 0.5)) / 200];
    const t = (p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1];
    if (t > 0 && t < l && Math.abs(u[0] * (p[1] - a[1]) - u[1] * (p[0] - a[0])) < 0.25 * mm) n++;
  }
  return (n * m) / 200;
}

export interface AcrossTally {
  files: number;
  /** 있어야 할 원, 놓인 치수, 자리가 없다고 센 것 */
  want: number;
  placed: number;
  lost: number;
  /** 글이 원 밖 · 안에 놓인 것, 화살촉이 밖에서 안으로 향한 것, 다른 구멍을 지나는 치수선 */
  out: number;
  inner: number;
  tight: number;
  through: number;
  /** 화살촉이 그림 선이나 중심선에 걸친 것 */
  touched: number;
  /** 화살촉 끝이 구멍 안의 피치원에 닿은 것 */
  held: number;
  /** 화살촉 하나로 밖에서 가리킨 것 */
  lone: number;
  /** 겹치는지 본 짝 */
  pairs: number;
  /** 구멍 수마다 놓인 치수 */
  holes: Map<number, number>;
}
export const tallyAcross = (): AcrossTally => ({ files: 0, want: 0, placed: 0, lost: 0, out: 0, inner: 0, tight: 0, through: 0, touched: 0, held: 0, lone: 0, pairs: 0, holes: new Map() });

/** 만든 쪽의 답: 피치원들(세계 — 보이는 것만), 그림마다의 틀과 왼쪽 아래(세계에서 잰 것), 구멍의 자리와 여는 반지름 */
export interface Answer {
  rounds: readonly Wheel[];
  frames: readonly Frame[];
  lows: readonly P2[];
  discs: readonly { at: V; out: V; r: number; through: boolean }[];
  /** 적는 소수 자릿수(mm 2, 인치 3) */
  dec: number;
}
/** 도면 하나를 답과 견준다. k는 세계의 1이 도면에서 얼마인지, said는 앱이 알린 [놓은 수, 자리가 없던 수] */
export function compareAcross(d: Drawing, { rounds, frames, lows, discs, dec }: Answer, k: number, said: readonly [number, number] | undefined, sum: AcrossTally): string[] {
  const bad: string[] = [];
  const { mm } = d;
  sum.files++;
  // 답: 어느 그림에서든 정면으로 보이는 원 — 같은 축 · 같은 지름은 하나
  const wide = 1e-4;
  const want: Wheel[] = [];
  for (const w of rounds) {
    if (!frames.some((f) => Math.abs(dot(w.a, f.n)) > 1 - 1e-10)) continue;
    const same = (o: Wheel): boolean => {
      const q = w.c.map((v, i) => v - o.c[i]!) as V;
      const t = dot(q, w.a);
      return Math.abs(dot(o.a, w.a)) > 1 - 1e-10 && Math.abs(o.r - w.r) < wide * w.r && Math.hypot(...q.map((v, i) => v - t * w.a[i]!)) < wide * w.r;
    };
    if (!want.some(same)) want.push(w);
  }
  const base = (w: Wheel): boolean => frames.some((f, i) => lows[i] && Math.abs(dot(w.a, f.n)) > 1 - 1e-10);
  // 단면도에서만 정면으로 보이는 원은 잘려 나갔을 수 있다
  const sure = want.filter(base).length;
  const [placed, lost] = said ?? [0, 0];
  sum.want += sure;
  sum.placed += d.across.length;
  sum.lost += lost;
  if (placed !== d.across.length || placed + lost < sure || placed + lost > want.length) bad.push(`지름 치수 ${d.across.length} · 알림 ${placed} + ${lost} ≠ 피치원 ${sure} ~ ${want.length}`);
  const left = new Set(want);
  for (const x of d.across) {
    const eps = 0.02 * mm;
    // 화살촉이 하나면 그것이 향한 데에서 다른 끝을 구한다: 그 끝에 닿은 피치원 가운데 중심이 화살촉의 줄 위에 있는 것
    const single = x.heads.length === 1;
    const far = x.ends[1] ?? ((): P2 => {
      const [t, a, b] = x.heads[0] as [P2, P2, P2];
      const o = [t[0] - (a[0] + b[0]) / 2, t[1] - (a[1] + b[1]) / 2] as P2;
      const s = d.soft.find((e) => e.center && e.c && Math.abs(hyp(e.c, t) - e.r!) < eps && Math.abs(o[0] * (e.c[1] - t[1]) - o[1] * (e.c[0] - t[0])) < 1e-2 * hyp(o, [0, 0]) * e.r! && o[0] * (e.c[0] - t[0]) + o[1] * (e.c[1] - t[1]) > 0);
      return s ? [2 * s.c![0] - t[0], 2 * s.c![1] - t[1]] : [NaN, NaN];
    })();
    const [p, q] = [x.ends[0], far];
    const c: P2 = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    const r = hyp(p, q) / 2;
    const name = `${x.text} @${c.map((v) => v.toFixed(2)).join()}`;
    // 임자: 그림마다 만든 쪽의 중심을 옮겨 본다
    // 단면도에 놓인 것은 그 그림의 자리를 몰라 지름만 견준다
    const own = [...left].find((w) => Math.abs(w.r * k - r) < eps && base(w) && frames.some((f, i) => d.low[i] && lows[i] && Math.abs(dot(w.a, f.n)) > 1 - 1e-10 && hyp(c, [d.low[i]![0] + (dot(w.c, f.X) - lows[i]![0]) * k, d.low[i]![1] + (dot(w.c, f.Y) - lows[i]![1]) * k]) < eps)) ?? [...left].find((w) => Math.abs(w.r * k - r) < eps && frames.some((f, i) => !lows[i] && Math.abs(dot(w.a, f.n)) > 1 - 1e-10));
    if (own) {
      left.delete(own);
      sum.holes.set(own.at.length, (sum.holes.get(own.at.length) ?? 0) + 1);
      // 파일의 구멍 자리는 소수 셋째 자리(인치는 다섯째)까지라 반올림의 경계에서는 끝자리가 하나 다를 수 있다
      const value = Number(x.text.replace('\\U+2205', '').replace('Ø', ''));
      if (!/^(\\U\+2205|Ø)\d+(\.\d*[1-9])?$/.test(x.text) || Math.abs(value - 2 * own.r) > 0.6 * 10 ** -dec || value !== Number(value.toFixed(dec))) bad.push(`${name}: 글이 지름 ${2 * own.r}이 아님`);
      if (x.value !== undefined && Math.abs(x.value - 2 * own.r) > 2e-4 * own.r) bad.push(`${name}: 값 ${x.value} ≠ ${2 * own.r}`);
    } else bad.push(`${name}: 답에 없는 치수(지름 ${2 * r / k})`);
    // 두 끝에서 화살촉이 시작하고, 거기에 그은(그려진) 원이 있다
    const tips = x.heads.map((h) => h[0]!);
    if (single) sum.lone++;
    if (!(single ? tips.length === 1 && Math.min(hyp(tips[0]!, p), hyp(tips[0]!, q)) < eps : tips.length === 2 && [p, q].every((e) => tips.some((h) => hyp(h, e) < eps)))) bad.push(`${name}: 화살촉이 끝에 없음`);
    const mine = d.soft.filter((s) => s.c && hyp(s.c, c) < eps && Math.abs(s.r! - r) < eps);
    if (!tips.every((e) => mine.some((s) => s.at.some((o, i) => i > 0 && gapTo(e, s.at[i - 1]!, o) < 0.1 * mm)))) bad.push(`${name}: 화살촉 끝에 그은 원이 없음`);
    // 화살촉은 치수선을 따라 놓인다
    const u: P2 = [(q[0] - p[0]) / (2 * r), (q[1] - p[1]) / (2 * r)];
    for (const h of x.heads) if (h.some((o) => Math.abs((o[0] - c[0]) * u[1] - (o[1] - c[1]) * u[0]) > 0.45 * mm)) bad.push(`${name}: 화살촉이 치수선에서 벗어남`);
    if (!x.lines.some((l) => l.every((o) => Math.abs((o[0] - c[0]) * u[1] - (o[1] - c[1]) * u[0]) < eps) && l.some((o) => (o[0] - c[0]) * u[0] + (o[1] - c[1]) * u[1] < 0) && l.some((o) => (o[0] - c[0]) * u[0] + (o[1] - c[1]) * u[1] > 0))) {
      // 화살촉 하나로 가리킨 것: 밖에서 안으로 향하고, 그 뒤의 선이 중심을 지나는 직선 위에 있다
      if (!single || hyp(x.heads[0]![1]!, c) < r || x.lines.length !== 1 || x.lines[0]!.some((o) => Math.abs((o[0] - c[0]) * u[1] - (o[1] - c[1]) * u[0]) > eps)) bad.push(`${name}: 원의 중심을 지나는 치수선이 없음`);
    }
    const mid: P2 = [(x.box[0]![0] + x.box[2]![0]) / 2, (x.box[0]![1] + x.box[2]![1]) / 2];
    if (hyp(mid, c) > r) sum.out++;
    else sum.inner++;
    if (x.heads.some((h) => hyp(h[1]!, c) > r)) sum.tight++;
    // 글은 바로 읽힌다: 아래 변이 왼쪽에서 오른쪽(또는 아래에서 위)
    const [dx, dy] = [x.box[1]![0] - x.box[0]![0], x.box[1]![1] - x.box[0]![1]];
    if (dx < -1e-6 || (dx < 1e-6 && dy < 0)) bad.push(`${name}: 글이 뒤집힘`);
    // ── 겹침 ──
    const [area, others] = [around(x.box), d.across.filter((o) => o !== x)];
    for (const s of [...d.soft.map((o) => ({ at: o.at, what: '그림 선' })), ...d.hard, ...others.flatMap((o) => [...o.lines, ...o.heads.map((h) => [...h, h[0]!])].map((at) => ({ at: at as P2[], what: '다른 지름 치수' })))]) {
      sum.pairs++;
      if (hits(s.at, x.box, area)) bad.push(`${name}: 글을 지나는 ${s.what}`);
    }
    // 빗금은 글의 상자에 꼭 맞춰 비우기도 한다: 0.02 mm 안쪽으로 줄여 본다
    const core = x.box.map((o): P2 => [o[0] + (mid[0] - o[0]) * 0.02, o[1] + (mid[1] - o[1]) * 0.02]);
    for (const s of d.hatch) if (hits(s.at, core, area)) bad.push(`${name}: 글을 지나는 빗금`);
    if (d.blank.some((rings) => rings.reduce((on, l) => on !== inside(mid, l), false))) bad.push(`${name}: 글이 빗금 안`);
    for (const w of [...d.words.map((o) => ({ text: o.text, box: corners(o.box) })), ...others.map((o) => ({ text: o.text, box: o.box }))]) {
      sum.pairs++;
      if (hits([...w.box, w.box[0]!], x.box, area) || within(mid, w.box)) bad.push(`${name}: 글 ${w.text}와 겹침`);
      if (x.lines.some((l) => hits(l, w.box))) bad.push(`${name}: 치수선이 글 ${w.text}를 지남`);
      if (x.heads.some((h) => hits([...h, h[0]!], w.box))) bad.push(`${name}: 화살촉이 글 ${w.text}와 겹침`);
    }
    let touched = false;
    for (const s of d.hard) if (x.lines.some((l) => s.at.some((o, i) => i > 0 && meet(l[0], l[1], s.at[i - 1]!, o)))) bad.push(`${name}: 치수선이 ${s.what}을 가로지름`);
    for (const s of [...d.soft, ...d.hard, ...others.flatMap((o) => o.lines.map((at) => ({ at: at as P2[], c: undefined })))]) {
      const round = 'c' in s && s.c && hyp(s.c, c) < eps && Math.abs(s.r! - r) < eps;
      if (!round && x.heads.some((h) => hits(s.at, h))) {
        if ('what' in s) bad.push(`${name}: 화살촉을 지나는 ${String(s.what)}`);
        else touched = true;
      }
      if (s.at.length === 2 && x.lines.some((l) => beside(l, s.at as [P2, P2], mm) > mm)) bad.push(`${name}: 다른 선과 나란히 겹침`);
    }
    if (touched) sum.touched++;
    // 가운데가 다른 원의 치수선끼리는 가로지르지 않는다
    for (const o of others) {
      const e: P2 | null = o.ends[1] && [(o.ends[0][0] + o.ends[1][0]) / 2, (o.ends[0][1] + o.ends[1][1]) / 2];
      if ((!e || hyp(e, c) > eps) && x.lines.some((l) => o.lines.some((m) => meet(l[0], l[1], m[0], m[1])))) bad.push(`${name}: ${o.text}의 치수선을 가로지름`);
    }
    // 화살촉 끝이 구멍 안에 놓인 것과 다른 구멍을 지나는 치수선은 세기만 한다
    let [some, held] = [false, false];
    frames.forEach((f, i) => {
      if (!d.low[i] || !lows[i]) return;
      for (const s of discs) {
        if (Math.abs(dot(s.out, f.n)) < 1 - 1e-10 || (!s.through && dot(s.out, f.n) < 0)) continue;
        const o: P2 = [d.low[i]![0] + (dot(s.at, f.X) - lows[i]![0]) * k, d.low[i]![1] + (dot(s.at, f.Y) - lows[i]![1]) * k];
        const m = s.r * k;
        if (hyp(o, c) <= m || hyp(o, c) > 4 * r + 200 * mm) continue;
        held ||= tips.some((e) => hyp(e, o) < m);
        some ||= x.lines.some((l) => gapTo(o, l[0], l[1]) < m);
      }
    });
    if (some) sum.through++;
    if (held) sum.held++;
  }
  if ([...left].filter(base).length > lost) bad.push(`치수가 없는 피치원 ${[...left].filter(base).map((w) => 2 * w.r).join()}`);
  return [...new Set(bad)];
}
function gapTo([x, y]: P2, [ax, ay]: P2, [bx, by]: P2): number {
  const [dx, dy] = [bx - ax, by - ay];
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
}

/** 만들 때 답을 적어 둔 플랜지와, 그것을 저장할 꼴 */
export interface Flange {
  d: Loaded;
  what: ProjectWhat;
  /** 저장할 때 보는 방향 */
  n: V;
  ask: Partial<SheetAsk>;
  answer: Answer;
  inch: boolean;
  tags: Set<string>;
}
/**
 * seed의 무작위 플랜지: 네모판이나 원판에 볼트 구멍 3 ~ 24개의 원을 하나에서 셋(같은 가운데 · 다른 가운데), 다른 구멍 · 빈 자리 · 큰 가운데 구멍을 섞는다. 놓는 자세는 축에 나란하거나 기울었고,
 * 그림은 원을 정면으로 보는 하나 · 제3각법 · 제1각법, 원의 가운데를 지나는 자르는 선(곧은 것 · 꺾은 것 · 판에 나란한 것)과 구멍 표 · 용지 · 축척을 섞는다
 */
export function randomFlange(seed: number): Flange {
  const R = rng(seed * 7717 + 3);
  const pick = <T>(l: readonly T[]): T => l[Math.floor(R() * l.length)]!;
  const inch = seed % 5 === 4;
  const s = inch ? 1 / 25.4 : 1;
  const fix = (v: number): number => Number((v * s).toFixed(inch ? 5 : 3));
  const tags = new Set<string>([inch ? 'inch' : 'mm']);
  const [T, turnBy] = [10, (a: number) => (a * Math.PI) / 180];
  const rounds: { c: P2; r: number; at: P2[] }[] = [];
  const holes: { at: P2; r: number }[] = [];
  const disc = R() < 0.4;
  tags.add(disc ? '원판' : '네모판');
  /** 원 하나: 가운데, 반지름, 구멍 수 → 구멍 반지름은 간격에 맞춰 */
  const ring = (c: P2, r: number, m: number): void => {
    const gap = 2 * r * Math.sin(Math.PI / m);
    const q = Math.min(gap * (0.12 + 0.26 * R()), 2 + 5 * R());
    const from = pick([0, 0, 360 / m / 2, 360 * R()]);
    const skip = m >= 8 && R() < 0.3 ? Math.floor(R() * m) : -1;
    if (skip >= 0) tags.add('빈 자리');
    const at = Array.from({ length: m }, (_, i) => i).filter((i) => i !== skip).map((i): P2 => [c[0] + r * Math.cos(turnBy(from + (360 * i) / m)), c[1] + r * Math.sin(turnBy(from + (360 * i) / m))]);
    rounds.push({ c, r, at });
    for (const p of at) holes.push({ at: p, r: q });
    tags.add(`구멍 ${m}`);
  };
  const m = 3 + Math.floor(R() * 22);
  const big = 18 + 70 * R();
  if (!disc && R() < 0.35) {
    // 나란히 놓인 자리 둘
    tags.add('다른 가운데');
    ring([0, 0], big, m);
    holes.push({ at: [0, 0], r: big * 0.4 });
    const other = 12 + 40 * R();
    const c: P2 = [big + other + 14, 10 * R()];
    ring(c, other, 3 + Math.floor(R() * 8));
    holes.push({ at: c, r: other * 0.35 });
  } else {
    ring([0, 0], big, m);
    let inner = big;
    if (R() < 0.45) {
      tags.add('같은 가운데');
      inner = big * (0.45 + 0.2 * R());
      ring([0, 0], inner, 3 + Math.floor(R() * 8));
    }
    // 바깥 원의 구멍과 안쪽 원의 구멍 사이에 들지 않는 가운데 구멍
    holes.push({ at: [0, 0], r: inner * (0.15 + 0.5 * R()) });
  }
  const reach = Math.max(...holes.map((h) => Math.max(Math.abs(h.at[0]), Math.abs(h.at[1])) + h.r));
  const rim = Math.max(...holes.map((h) => Math.hypot(...h.at) + h.r)) + 2 + 14 * R();
  const half = reach + 2 + (R() < 0.3 ? 60 : 16) * R();
  if (!disc)
    for (let k = 0; k < 40 && holes.length < 60; k++) {
      // 판에 흩은 다른 구멍 몇
      const [p, r] = [[(2 * R() - 1) * (half - 6), (2 * R() - 1) * (half - 6)] as P2, 1.5 + 2.5 * R()];
      if (k < 6 && holes.every((h) => hyp(h.at, p) > h.r + r + 2) && rounds.every((o) => Math.abs(hyp(o.c, p) - o.r) > r + 3)) holes.push({ at: p, r });
    }
  const w = new FreeText();
  const c = w.context(inch ? 'inch' : 'mm');
  const t = fix(T);
  const bores = holes.map(({ at: [x, y], r }): Bore => [fix(x), fix(y), pts([fix(r), t], [fix(r), 0])]);
  let body: number;
  if (disc) {
    const cut = bores.map(([x, y, prof]) => turned(w, prof, [x, y], true));
    const edge = turned(w, pts([fix(rim), 0], [fix(rim), t]), [0, 0], true);
    const flat = (z: number, up: boolean): number => w.face([w.bound(w.loop([w.oe(edge.ring[up ? 1 : 0]!, up)])), ...cut.map((g) => w.bound(w.loop([w.oe(g.ring[up ? 0 : 1]!, !up)]), false))], w.plane([0, 0, z], [0, 0, up ? 1 : -1]));
    body = w.solid([flat(0, false), flat(t, true), ...edge.faces, ...cut.flatMap((g) => g.faces)], '');
  } else body = drilled(w, [fix(2 * half), fix(2 * half), t], bores.map(([x, y, p]): Bore => [x + fix(half), y + fix(half), p]), [-fix(half), -fix(half)].map((v) => v + 0) as P2);
  const part = w.product('판', [body], c);
  // 자세
  const tilt = R() < 0.35;
  if (tilt) tags.add('기운 면');
  const z = tilt ? unit([R() - 0.5, R() - 0.5, R() - 0.5]) : ([0, 0, 1] as V);
  const x = tilt ? unit(cross(z, Math.abs(z[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0])) : ([1, 0, 0] as V);
  const y = cross(z, x) as V;
  const o = [fix(40 * R()), fix(40 * R()), fix(40 * R())] as V;
  const at = w.ax2(o, z, x);
  const root = w.product('조립', [at], c, 'SHAPE_REPRESENTATION');
  w.place(root, part, at, '자리');
  const world = ([u, v]: P2, h = T): V => [0, 1, 2].map((k) => o[k]! + (x[k]! * u + y[k]! * v + z[k]! * h) * s) as V;
  const how = tilt ? 'view' : pick(['view', 'third', 'first'] as const);
  tags.add(how);
  const cuts: NonNullable<ProjectWhat['cuts']>[number][] = [];
  if (R() < 0.45) {
    for (const name of ['A', 'B', 'C'].slice(0, 1 + Math.floor(R() * 3))) {
      const way = pick(['x', 'y', '기움', '나란히', '꺾임'] as const);
      tags.add(`단면 ${way}`);
      const n = (way === 'x' ? x : way === '기움' ? x.map((v, k) => v * Math.cos(0.7) + y[k]! * Math.sin(0.7)) : way === '나란히' ? z : y) as V;
      const offset = dot(world(way === '꺾임' ? [0, -big * 0.6] : [0, 0], way === '나란히' ? T * 0.4 : T), n);
      // 꺾은 단면: 아래쪽 평면에서 가운데로
      const axis = Math.abs(dot(x, frameOf(n).X)) > 0.9 ? 0 : 1;
      const along = axis ? frameOf(n).Y : frameOf(n).X;
      cuts.push({ name, normal: n, offset, ...(way === '꺾임' ? { bend: { k: axis as 0 | 1, turns: [{ at: dot(world([0, 0]), along) + fix(big * 0.4), offset: dot(world([0, 0]), n) }] } } : {}) });
    }
  }
  const holesAsk = R() < 0.6 ? { holes: DEFAULT_DISPLAY } : {};
  tags.add('holes' in holesAsk ? '표' : '표 없음');
  const ask = pick([{}, {}, {}, { paper: 'A4' }, { paper: 'A3' }, { paper: 'Letter' }, { scale: 0.5 }, { scale: 0.2 }, { paper: 'A2', scale: 1 }]);
  const frames = (how === 'view' ? [viewFrame(camera(z))] : [FRONT, TOP, RIGHT]) as Frame[];
  const corner = (disc ? [] : [-half, half].flatMap((u) => [-half, half].flatMap((v) => [0, T].map((h) => world([u, v], h))))) as V[];
  const low = (d: V): number => (disc ? Math.min(...[0, T].map((h) => dot(world([0, 0], h), d) - rim * s * Math.sqrt(Math.max(0, 1 - dot(z, d) ** 2)))) : Math.min(...corner.map((p) => dot(p, d))));
  return {
    d: load(w),
    what: { how, notes: true, ...holesAsk, ...(cuts.length ? { cuts } : {}) },
    n: z,
    ask,
    inch,
    tags,
    answer: {
      rounds: rounds.map((q) => ({ c: world(q.c), a: z, r: q.r * s, at: q.at.map((p) => world(p)) })),
      frames: [...frames, ...cuts.map((q) => ({ X: x, Y: y, n: q.normal as V }))],
      lows: frames.map((f): P2 => [low(f.X), low(f.Y)]),
      discs: holes.map((q) => ({ at: world(q.at), out: z, r: q.r * s, through: true })),
      dec: inch ? 3 : 2,
    },
  };
}
/** 단면 평면의 틀(sectioncut.ts가 정하는 것과 같게 요청의 at을 적으려고 앱의 것을 쓴다 — 답에는 쓰지 않는다) */
const frameOf = (n: V): Pick<Frame, 'X' | 'Y'> => sectionFrame(n) as unknown as Pick<Frame, 'X' | 'Y'>;
/** 한 벌을 DXF와 PDF로 저장해 견준다 */
export function compareFlange(m: Flange, dxf: AcrossTally, pdf: AcrossTally): string[] {
  const a = save(m.d, m.what, m.n);
  const b = savePdf(m.d, m.what, m.ask, m.n);
  return [...compareAcross(acrossDxf(a.dxf), m.answer, 1, a.across, dxf), ...compareAcross(acrossPdf(b.pdf), m.answer, b.sheet!.scale * UNIT_MM[m.inch ? 'inch' : 'mm'], b.across, pdf).map((x) => `PDF ${x}`)];
}
