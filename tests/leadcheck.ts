/**
 * 573차: 꼬리표의 지시선을 앱과 다른 셈으로 재는 도우미. 구멍 난 판들을 지을 때 구멍의 자리 · 여는 자리의 반지름을 도면의 좌표로 함께 적어 두고, 저장한 DXF · PDF를 앱의 코드가 아닌 읽개로
 * 되읽어 지시선마다 어느 구멍의 테두리에서 나왔는지, 다른 구멍 안 · 다른 지시선 · 다른 글을 지나는지, 제 구멍이나 줄의 중심선과 겹치는지를 손셈으로 센다. 길이는 모두 종이의 mm
 */
import { DEFAULT_DISPLAY } from '../src/app/display';
import type { ProjectWhat } from '../src/app/projectrun';
import type { SheetAsk } from '../src/app/paper';
import { type Loaded, load, save } from './centercheck';
import { readTable } from './holecheck';
import { drilled } from './holeText';
import { layerOf, savePdf, split, textBox, UNIT_MM } from './pdfcheck';
import { isText, type PdfPath, type PdfText } from './pdfread';
import { rng, type V } from './projectcheck';
import { FreeText, pts } from './solids';

export type P2 = [number, number];
/** 판에 뚫은 구멍 하나: 자리, 여는 자리의 반지름, 속 반지름 */
export interface Pin {
  x: number;
  y: number;
  mouth: number;
  r: number;
}
export const LAYOUTS = ['줄', '두 줄', '격자', '엇갈린 줄', '피치원', '둥근 타공판', '흩어짐'] as const;
export const WAYS = ['위', '세 그림 · 판 하나', '세 그림 · 판 셋', '제1각법 · 판 셋', '단면'] as const;
export interface LeadModel {
  d: Loaded;
  what: ProjectWhat;
  /** 저장할 때 보는 방향 */
  n: V;
  ask: Partial<SheetAsk>;
  /** 그림마다(표에 적는 차례) 왼쪽 아래에서 잰 구멍들 — 표의 X · Y와 같은 바탕 */
  views: { name: string; pins: Pin[] }[];
  tags: Set<string>;
}

/** 한 판의 구멍들: 간격 a, 구멍 반지름 r. 왼쪽 아래가 0 근처가 되게 옮기지는 않는다 */
function pattern(kind: (typeof LAYOUTS)[number], n: number, a: number, turn: number, R: () => number): P2[] {
  const go = ([x, y]: P2): P2 => [x * Math.cos(turn) - y * Math.sin(turn), x * Math.sin(turn) + y * Math.cos(turn)];
  const grid = (m: number, k: number, b: number, shift = 0): P2[] => Array.from({ length: m * k }, (_, i): P2 => [(i % k) * a + (Math.floor(i / k) % 2) * shift, Math.floor(i / k) * b]);
  switch (kind) {
    case '줄': return grid(1, n, a).map(go);
    case '두 줄': return grid(2, Math.ceil(n / 2), a * (1 + 2 * R())).map(go);
    case '격자': return grid(Math.max(3, Math.round(Math.sqrt(n / 1.6))), Math.max(3, Math.round(Math.sqrt(n * 1.6))), a * (R() < 0.5 ? 1 : 1.3)).map(go);
    case '엇갈린 줄': return grid(Math.max(3, Math.round(Math.sqrt(n / 1.6))), Math.max(3, Math.round(Math.sqrt(n * 1.6))), (a * Math.sqrt(3)) / 2, a / 2).map(go);
    case '피치원': {
      const k = Math.min(n, 18);
      const q = a / 2 / Math.sin(Math.PI / k);
      return Array.from({ length: k }, (_, i): P2 => [q * Math.cos(turn + (2 * Math.PI * i) / k), q * Math.sin(turn + (2 * Math.PI * i) / k)]);
    }
    case '둥근 타공판': {
      const q = Math.sqrt(n / Math.PI);
      const m = Math.ceil(q);
      return Array.from({ length: (2 * m + 1) ** 2 }, (_, i): P2 => [((i % (2 * m + 1)) - m) * a, (Math.floor(i / (2 * m + 1)) - m) * a]).filter((p) => Math.hypot(...p) <= q * a);
    }
    default: {
      const out: P2[] = [];
      const side = Math.sqrt(n) * a * 1.5;
      for (let k = 0; k < n * 30 && out.length < n; k++) {
        const p: P2 = [R() * side, R() * side];
        if (out.every((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) >= a)) out.push(p);
      }
      return out;
    }
  }
}

/** seed마다 배치 · 방향 · 간격 · 판의 크기 · 규격을 고른다. tight면 판을 크게 잡아 종이에서의 간격이 글자보다 좁게 */
export function randomLeads(seed: number): LeadModel {
  const R = rng(seed * 6151);
  const pick = <T>(l: readonly T[]): T => l[Math.floor(R() * l.length)]!;
  const layout = LAYOUTS[seed % LAYOUTS.length]!;
  const way = WAYS[Math.floor(seed / LAYOUTS.length) % WAYS.length]!;
  const inch = R() < 0.2;
  const s = inch ? 1 / 25.4 : 1;
  const tags = new Set<string>([layout, way, inch ? 'inch' : 'mm']);
  const w = new FreeText();
  const c = w.context(inch ? 'inch' : 'mm');
  const fix = (v: number): number => Number((v * s).toFixed(inch ? 5 : 3));
  const T = 10;
  /** 판 하나: [가로, 세로], 구멍들 */
  const plate = (kind: (typeof LAYOUTS)[number]): { size: P2; pins: Pin[] } => {
    const a = 8 + 14 * R();
    const n = 5 + Math.floor(R() * (kind === '줄' || kind === '두 줄' ? 18 : 40));
    const r = a * (0.14 + 0.24 * R());
    const turn = kind === '둥근 타공판' || R() < 0.6 ? 0 : pick([Math.PI / 2, Math.PI / 4, Math.PI / 6]);
    if (turn) tags.add('기운 줄');
    const at = pattern(kind, n, a, turn, R);
    const mix = R() < 0.35;
    if (mix) tags.add('섞인 규격');
    const raw = at.map(([x, y]): Pin => {
      const k = mix ? pick([1, 1, 0.7, 1.25]) : 1;
      const deep = mix && R() < 0.25;
      return { x, y, r: deep ? r * k * 0.6 : r * k, mouth: r * k };
    });
    if (kind === '피치원' && R() < 0.6) {
      const q = Math.hypot(...at[0]!);
      if (q > a * 1.2) raw.push({ x: 0, y: 0, r: (q - a / 2) * 0.6, mouth: (q - a / 2) * 0.6 });
    }
    // 판의 여백: 끝에 붙은 것부터, 구멍들보다 훨씬 큰 판까지(그만큼 종이에서 촘촘하다)
    const room = pick(['edge', 'mid', 'wide', 'wide'] as const);
    tags.add({ edge: '판 끝에 붙음', mid: '여백 보통', wide: '큰 판' }[room]);
    const far = (): number => (room === 'edge' ? 1 : room === 'mid' ? 4 + 10 * R() : 10 + (room === 'wide' ? 220 : 60) * R());
    const lo = [Math.min(...raw.map((p) => p.x - p.mouth)), Math.min(...raw.map((p) => p.y - p.mouth))] as P2;
    const hi = [Math.max(...raw.map((p) => p.x + p.mouth)), Math.max(...raw.map((p) => p.y + p.mouth))] as P2;
    const [l, b, e, t] = [far(), far(), far(), far()];
    return { size: [fix(hi[0] - lo[0] + l + e), fix(hi[1] - lo[1] + b + t)], pins: raw.map((p) => ({ x: fix(p.x - lo[0] + l), y: fix(p.y - lo[1] + b), r: fix(p.r), mouth: fix(p.mouth) })) };
  };
  const t = fix(T);
  const solid = (p: ReturnType<typeof plate>): number => drilled(w, [p.size[0], p.size[1], t], p.pins.map(({ x, y, r, mouth }) => [x, y, r === mouth ? pts([r, t], [r, 0]) : pts([mouth, t], [mouth, fix(6)], [r, fix(6)], [r, 0])]));
  const many = way.endsWith('셋') ? 3 : 1;
  const plates = Array.from({ length: many }, (_, i) => plate(i ? pick(LAYOUTS) : layout));
  let views: LeadModel['views'];
  if (many === 1) {
    w.product('판', [solid(plates[0]!)], c);
    views = [{ name: way === '세 그림 · 판 하나' ? 'Top' : '', pins: plates[0]!.pins }];
  } else {
    // 위 · 앞 · 오른쪽을 보는 판 셋을 서로 가리지 않게 비켜 놓는다. 그림의 왼쪽 아래는 셋 모두의 가장 작은 끝
    const gap = fix(5);
    const [A, B, C] = plates as [(typeof plates)[0], (typeof plates)[0], (typeof plates)[0]];
    const o: [V, V, V] = [[0, 0, 0], [A.size[0] + gap, -gap, t + gap], [A.size[0] + B.size[0] + 2 * gap, A.size[1] + gap, t + B.size[1] + 2 * gap]];
    const axis: [V, V][] = [[[0, 0, 1], [1, 0, 0]], [[0, -1, 0], [1, 0, 0]], [[1, 0, 0], [0, 1, 0]]];
    const made = plates.map((p, i) => w.product(`판-${i}`, [solid(p)], c));
    const hold = o.map((v, i) => w.ax2(v, ...axis[i]!));
    const root = w.product('조립', hold, c, 'SHAPE_REPRESENTATION');
    made.forEach((p, i) => w.place(root, p, hold[i]!, `자리-${i}`));
    // 판의 (u, v)가 그 그림에서 놓이는 자리 − 그 그림의 왼쪽 아래. 앞: (x, z), 위: (x, y), 오른쪽: (y, z)
    const low: V = [0, -gap - t, 0];
    const move = (p: (typeof plates)[0], dx: number, dy: number): Pin[] => p.pins.map((q) => ({ ...q, x: q.x + dx, y: q.y + dy }));
    views = [
      { name: 'Front', pins: move(B, o[1][0] - low[0], o[1][2] - low[2]) },
      { name: 'Top', pins: move(A, o[0][0] - low[0], o[0][1] - low[1]) },
      { name: 'Right', pins: move(C, o[2][1] - low[1], o[2][2] - low[2]) },
    ];
  }
  const cut = way === '단면';
  if (cut) views = [{ name: '', pins: views[0]!.pins.map((p) => ({ ...p, mouth: p.r })) }];
  const how = cut ? 'section' : way === '위' ? 'view' : way.startsWith('제1') ? 'first' : 'third';
  const ask = pick([{}, {}, { paper: 'A4' }, { paper: 'A4P' }, { paper: 'A3' }, { scale: 0.5 }, { scale: 0.2 }, { paper: 'A3', scale: 0.5 }]);
  tags.add('paper' in ask || 'scale' in ask ? '용지 · 축척을 고름' : '용지 저절로');
  return { d: load(w), what: { how, notes: R() < 0.85, holes: DEFAULT_DISPLAY, ...(cut ? { plane: { normal: [0, 0, 1], offset: t * 0.3 } } : {}) }, n: [0, 0, 1], ask, views, tags };
}

/** 한 장에서 읽은 것(모두 종이의 mm) */
export interface Page {
  tags: { text: string; box: number[]; h: number; pin: Pin; view: number }[];
  /** 지시선: 구멍 테두리에 닿은 끝부터. 그 끝이 닿은 구멍, 다른 끝이 닿은 꼬리표, 한 번 꺾였으면 꺾은 점(576차) */
  leads: { at: [P2, P2]; pin?: Pin; tag?: string; via?: P2 }[];
  pins: Pin[];
  /** 이은 것까지 모든 곧은 중심선 */
  centers: [P2, P2][];
  /** 화살촉이 달린 지시선의 꼬리표 */
  heads: Set<string>;
  lost: string[];
}
const hyp = (a: P2, b: P2): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** 점에서 토막까지 */
export function toward([x, y]: P2, [[ax, ay], [bx, by]]: readonly [P2, P2]): number {
  const [dx, dy] = [bx - ax, by - ay];
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
}
/** 꼬리표에 쓰는 글자의 Helvetica 너비(대문자 높이의 배수 — AFM의 수) */
const AFM: Record<string, number> = { A: 667, B: 667, C: 722, D: 722, E: 667, F: 611, G: 778, H: 722, I: 278, J: 500, K: 667, L: 556, M: 833, N: 722, O: 778, P: 667, Q: 778, R: 722, S: 667, T: 611, U: 722, V: 667, W: 944, X: 667, Y: 667, Z: 611, ',': 278 };
const textWide = (s: string): number => [...s].reduce((n, c) => n + (AFM[c] ?? 556), 0) / 718;
const wide = (s: string): number => s.replace(/%%./g, '0').length;

/** 표에서 꼬리표 → 그 그림의 구멍. 지은 쪽의 자리와 표의 X · Y가 같은 구멍이 꼭 하나여야 한다 */
export function owners(m: LeadModel, dxf: ReturnType<typeof save>['dxf']): { of: Map<string, { pin: Pin; view: number }>; lost: string[] } {
  const of = new Map<string, { pin: Pin; view: number }>();
  const lost: string[] = [];
  for (const l of readTable(dxf)) {
    const view = m.views.findIndex((v) => v.name === l.view || (m.views.length === 1 && l.view === m.views[0]!.name));
    const got = m.views[view]?.pins.filter((p) => Math.hypot(p.x - l.x, p.y - l.y) < 1.5e-3) ?? [];
    if (got.length === 1) of.set(l.tag, { pin: got[0]!, view });
    else lost.push(`${l.view} ${l.tag} (${l.x}, ${l.y}): 구멍 ${got.length}개`);
  }
  const want = m.views.reduce((n, v) => n + v.pins.length, 0);
  if (of.size !== want) lost.push(`표의 구멍 ${of.size} ≠ ${want}`);
  return { of, lost };
}
/** 점 · 선 · 글을 종이 mm로 모아 구멍 · 꼬리표와 짝짓는다 */
function gather(m: LeadModel, of: ReturnType<typeof owners>, zeros: P2[], k: number, words: { text: string; box: number[]; h: number }[], lines: [P2, P2][], centers: [P2, P2][], slack: number): Page {
  const lost = [...of.lost];
  if (zeros.length !== m.views.length) lost.push(`원점 ${zeros.length} ≠ ${m.views.length}`);
  const put = (p: Pin, v: number): Pin => ({ x: zeros[v]![0] + p.x * k, y: zeros[v]![1] + p.y * k, r: p.r * k, mouth: p.mouth * k });
  if (lost.length) return { tags: [], leads: [], pins: [], centers, heads: new Set(), lost };
  const pins = m.views.flatMap((v, i) => v.pins.map((p) => put(p, i)));
  const tags = words.flatMap(({ text, box, h }) => {
    if (text === '0,0') return [];
    const own = of.of.get(text);
    if (!own) lost.push(`모르는 꼬리표 ${text}`);
    return own ? [{ text, box, h, pin: put(own.pin, own.view), view: own.view }] : [];
  });
  const seen = new Set(tags.map((t) => t.text));
  for (const t of of.of.keys()) if (!seen.has(t)) lost.push(`그림에 없는 꼬리표 ${t}`);
  // 화살촉: 지시선의 한 끝을 나눠 쓰며 스무 도 안에서 양쪽으로 하나씩 벌어진, 글자 높이만 한(지시선의 절반을 넘지 않는) 두 선
  const barbs = new Set<[P2, P2]>();
  const tips = new Set<P2>();
  for (const l of lines)
    for (const [tip, far] of [l, [l[1], l[0]]] as [P2, P2][]) {
      const long = hyp(tip, far);
      const wings = lines.flatMap((b) => ([[b[0], b[1]], [b[1], b[0]]] as [P2, P2][]).flatMap(([p, q]) => {
        const len = hyp(p, q);
        if (b === l || hyp(p, tip) > slack || len > 0.53 * long || len > 1.05 * (tags[0]?.h ?? 0)) return [];
        const [u, v] = [[far[0] - tip[0], far[1] - tip[1]], [q[0] - p[0], q[1] - p[1]]] as [P2, P2];
        const turn = Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]);
        return Math.abs(turn) < 0.35 ? [{ b, turn }] : [];
      }));
      if (wings.length !== 2 || wings[0]!.turn * wings[1]!.turn >= 0) continue;
      tips.add(tip);
      for (const { b } of wings) barbs.add(b);
    }
  const plain = lines.filter((l) => !barbs.has(l)).map((at): Page['leads'][number] => {
    const rim = (q: P2): Pin | undefined => pins.find((p) => Math.abs(hyp(q, [p.x, p.y]) - p.mouth) < slack);
    // 구멍의 가운데를 향하는 쪽 끝이 시작
    const ends = ([[0, 1], [1, 0]] as const).flatMap(([i, j]) => {
      const p = rim(at[i]);
      if (!p) return [];
      const off = Math.abs((at[j][0] - at[i][0]) * (p.y - at[i][1]) - (at[j][1] - at[i][1]) * (p.x - at[i][0])) / hyp(at[0], at[1]);
      const tag = tags.filter((t) => at[j][0] > t.box[0]! - 0.45 * t.h && at[j][0] < t.box[2]! + 0.45 * t.h && at[j][1] > t.box[1]! - 0.45 * t.h && at[j][1] < t.box[3]! + 0.45 * t.h);
      return off < slack * 3 && tag.length ? [{ at: [at[i], at[j]] as [P2, P2], pin: p, tag: (tag.find((t) => t.pin.x === p.x && t.pin.y === p.y) ?? tag[0]!).text }] : [];
    });
    return ends[0] ?? { at };
  });
  // 꺾은 지시선: 구멍의 가운데를 향해 테두리에 닿은 토막과, 그 다른 끝에서 꼬리표까지의 토막
  const used = new Set<Page['leads'][number]>();
  const joined = plain.flatMap((l): Page['leads'] => {
    if (l.tag) return [];
    for (const [rim, via] of [l.at, [l.at[1], l.at[0]]] as [P2, P2][]) {
      const pin = pins.find((p) => Math.abs(hyp(rim, [p.x, p.y]) - p.mouth) < slack && Math.abs((via[0] - rim[0]) * (p.y - rim[1]) - (via[1] - rim[1]) * (p.x - rim[0])) / hyp(rim, via) < slack * 3);
      if (!pin) continue;
      for (const o of plain) {
        if (o === l || o.tag || used.has(o)) continue;
        const end = hyp(o.at[0], via) < slack ? o.at[1] : hyp(o.at[1], via) < slack ? o.at[0] : null;
        const tag = end && tags.filter((t) => end[0] > t.box[0]! - 0.45 * t.h && end[0] < t.box[2]! + 0.45 * t.h && end[1] > t.box[1]! - 0.45 * t.h && end[1] < t.box[3]! + 0.45 * t.h);
        if (!tag?.length) continue;
        used.add(l).add(o);
        return [{ at: [rim, end!], via, pin, tag: (tag.find((t) => t.pin.x === pin.x && t.pin.y === pin.y) ?? tag[0]!).text }];
      }
    }
    return [];
  });
  const leads = [...plain.filter((l) => !used.has(l)), ...joined];
  return { tags, leads, pins, centers, heads: new Set(leads.flatMap((l) => (l.tag && tips.has(l.at[0]) ? [l.tag] : []))), lost };
}
export function readLeadsDxf(m: LeadModel, r: ReturnType<typeof save>, of: ReturnType<typeof owners>): Page {
  const { dxf } = r;
  const table = Math.min(...dxf.words.filter((w) => !w.mid).map((w) => w.at[0]));
  const own = dxf.entities.filter((e) => e.layer === 'HOLE_TABLE');
  // 용지 1 mm: 꼬리표가 줄면 글자 높이로는 모른다 — 원점의 작은 원이 반지름 1 mm다
  const marks = own.filter((e) => e.type === 'CIRCLE');
  const mm = marks[0]!.c.get(40)![0]!;
  const go = ([x, y]: readonly number[]): P2 => [x! / mm, y! / mm];
  return gather(m, of, marks.map((e) => go([e.c.get(10)![0]!, e.c.get(20)![0]!])), 1 / mm,
    dxf.words.filter((w) => w.mid).map((w) => ({ text: w.text, h: w.h / mm, box: [w.at[0] - (wide(w.text) * w.h) / 2, w.at[1] - w.h / 2, w.at[0] + (wide(w.text) * w.h) / 2, w.at[1] + w.h / 2].map((v) => v / mm) })),
    own.filter((e) => e.type === 'LINE' && e.at[0]![0] < table - mm && e.at[1]![0] < table - mm).map((e) => [go(e.at[0]!), go(e.at[1]!)]),
    dxf.entities.filter((e) => e.layer === 'CENTER' && e.type === 'LINE').map((e) => [go(e.at[0]!), go(e.at[1]!)]), 2e-3);
}
export function readLeadsPdf(m: LeadModel, r: ReturnType<typeof savePdf>, of: ReturnType<typeof owners>): Page {
  const art = split(r.pdf.pages[0]!)[1];
  const words = art.filter(isText);
  const head = words.findIndex((w) => w.text.startsWith('Hole table'));
  const mine = (head < 0 ? words : words.slice(0, head)).filter((w) => /^([A-Z]+\d+|0,0)$/.test(w.text));
  const paths = art.filter((x): x is PdfPath => !isText(x) && !x.fill);
  const note = paths.filter((x) => layerOf(x) === 'NOTE');
  const line = (x: PdfPath): [P2, P2] => [x.at[0]![0]!, x.at[0]![x.at[0]!.length - 1]!];
  // 표의 자리: 표의 글을 두른 상자에서 시작해, 거기 닿는 가로 · 세로 줄로 넓힌다(표는 다른 것과 12 mm 떨어져 있다)
  let box = (head < 0 ? [] : words.slice(head)).map(textBox).reduce((a, b) => [Math.min(a[0]!, b[0]! - 2), Math.min(a[1]!, b[1]! - 3), Math.max(a[2]!, b[2]! + 2), Math.max(a[3]!, b[3]! + 3)], [Infinity, Infinity, -Infinity, -Infinity]);
  const inside = ([x, y]: P2): boolean => x > box[0]! && x < box[2]! && y > box[1]! && y < box[3]!;
  const flat = note.filter((x) => !x.curves && x.at[0]!.length === 2).map(line).filter(([p, q]) => Math.abs(p[0] - q[0]) < 1e-3 || Math.abs(p[1] - q[1]) < 1e-3);
  for (let k = 0; k < 3; k++) for (const l of flat) if (l.some(inside)) box = l.reduce((b, [x, y]) => [Math.min(b[0]!, x - 0.1), Math.min(b[1]!, y - 0.1), Math.max(b[2]!, x + 0.1), Math.max(b[3]!, y + 0.1)], box);
  const small = r.sheet!.scale / standard(r.sheet!.scale);
  const zeros = note.filter((x) => x.curves && Math.abs(Math.max(...x.at[0]!.map((p) => p[0])) - Math.min(...x.at[0]!.map((p) => p[0])) - 2 * small) < 0.02).map((x): P2 => { const l = x.at[0]!; const v = (q: 0 | 1): number => (Math.min(...l.map((p) => p[q])) + Math.max(...l.map((p) => p[q]))) / 2; return [v(0), v(1)]; });
  // 치수의 선은 화살촉(채운 꼴) 바로 앞에 이어 그린다: 구멍과 꼬리표를 잇지 않는 것이면 지시선에서 뺀다(몇 개인지는 치수마다 달라 앞의 지시선이 섞일 수 있다)
  const dims = new Set<PdfPath>();
  art.forEach((x, i) => { if (!isText(x) && x.fill) for (let j = i - 1; j >= 0; j--) { const y = art[j]!; if (isText(y) || y.fill || layerOf(y) !== 'NOTE' || i - j > 5) break; dims.add(y); } });
  const flats = note.filter((x) => !x.curves && x.at[0]!.length === 2).map((x) => ({ at: line(x), dim: dims.has(x) })).filter((l) => !l.at.every(inside));
  const drop = new Set(flats.filter((l) => l.dim).map((l) => String(l.at)));
  const page = gather(m, of, zeros, r.sheet!.scale * UNIT_MM[m.d.scene.units as keyof typeof UNIT_MM],
    mine.map((w: PdfText) => {
      // 자리를 잡은 상자(글자마다 높이만큼)는 찍힌 글의 가운데에서 잰다: 찍힌 글은 그보다 좁다
      const t = textBox(w);
      const [x, y, half] = [w.at[0] + textWide(w.text) * w.h * w.wide * 0.5, (t[1]! + t[3]!) / 2, (w.text.length * w.h) / 2];
      return { text: w.text, h: w.h, box: [x - half, y - w.h / 2, x + half, y + w.h / 2] };
    }),
    flats.map((l) => l.at), paths.filter((x) => layerOf(x) === 'CENTER' && !x.curves).map(line), 0.02);
  return { ...page, leads: page.leads.filter((l) => l.tag || !drop.has(String(l.at))) };
}
/** 그보다 작지 않은 표준 축척 */
const standard = (s: number): number => {
  const e = 10 ** Math.floor(Math.log10(s) + 1e-9);
  return [1, 2, 5, 10].map((v) => v * e).find((v) => v >= s * (1 - 1e-9))!;
};

export interface LeadCount {
  tags: number;
  leads: number;
  /** 다른 구멍 안을 지나는 지시선, 다른 지시선과 만나는 짝, 다른 꼬리표의 글을 지나는 것, 다른 구멍까지 이은 중심선과 겹치는 것, 제 구멍의 십자가 나온 데와 겹치는 것 */
  holes: number;
  cross: number;
  words: number;
  joined: number;
  own: number;
  /** 다른 구멍 안에 놓인 글, 표의 구멍과 다른 구멍에서 나온 지시선, 지시선이 없는데 다른 구멍이 제 구멍만큼(글자 높이의 0.1배까지) 가까운 것, 짝 없는 선 */
  inside: number;
  wrong: number;
  nearer: number;
  stray: number;
  /** 구멍 테두리에서 글 상자까지(종이 mm)의 합 · 가장 먼 것, 글자 높이 */
  sum: number;
  far: number;
  h: number;
  /** 화살촉이 달린 지시선, 한 번 꺾인 지시선(576차) */
  heads: number;
  bent: number;
  lost: number;
  bad: string[];
}
/** 토막이 상자 안을 지나는지 */
export function through([x0, y0, x1, y1]: readonly number[], p: P2, q: P2, e = 1e-6): boolean {
  let [s, t] = [0, 1];
  for (const [k, lo, hi] of [[0, x0! + e, x1! - e], [1, y0! + e, y1! - e]] as const) {
    const v = q[k] - p[k];
    if (Math.abs(v) < 1e-12) {
      if (p[k] <= lo || p[k] >= hi) return false;
      continue;
    }
    const [a, b] = [(lo - p[k]) / v, (hi - p[k]) / v];
    [s, t] = [Math.max(s, Math.min(a, b)), Math.min(t, Math.max(a, b))];
  }
  return s < t;
}
const side = (a: P2, b: P2, c: P2): number => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
export const meet = ([a, b]: readonly [P2, P2], [c, d]: readonly [P2, P2]): boolean => side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
/** 나란하고(1도 안) 0.3 mm 안에 붙어 함께 가는 길이 */
function along([a, b]: readonly [P2, P2], [c, d]: readonly [P2, P2]): number {
  const l = hyp(a, b);
  const u: P2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  const m = hyp(c, d);
  if (!(l > 0 && m > 0) || Math.abs(u[0] * (d[1] - c[1]) - u[1] * (d[0] - c[0])) > 0.0175 * m || Math.abs(u[0] * (c[1] - a[1]) - u[1] * (c[0] - a[0])) > 0.3) return 0;
  const [s, t] = [c, d].map((p) => (p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1]) as P2;
  return Math.max(0, Math.min(l, Math.max(s, t)) - Math.max(0, Math.min(s, t)));
}
/** 지시선의 토막들(구멍 쪽부터) */
export const legs = ({ at: [a, b], via }: Page['leads'][number]): [P2, P2][] => (via ? [[a, via], [via, b]] : [[a, b]]);
export function countLeads(p: Page): LeadCount {
  const out: LeadCount = { tags: p.tags.length, leads: p.leads.length, holes: 0, cross: 0, words: 0, joined: 0, own: 0, inside: 0, wrong: 0, nearer: 0, stray: 0, sum: 0, far: 0, h: p.tags.length ? p.tags[0]!.h : 0, heads: p.heads.size, bent: 0, lost: p.lost.length, bad: [...p.lost] };
  const E = 0.02;
  const same = (a: Pin, b: Pin): boolean => a.x === b.x && a.y === b.y;
  const led = new Set<string>();
  for (const [i, l] of p.leads.entries()) {
    if (!l.pin || !l.tag) {
      out.stray++;
      out.bad.push(`짝 없는 선 ${JSON.stringify(l.at)}`);
      continue;
    }
    led.add(l.tag);
    const own = p.tags.find((t) => t.text === l.tag)!.pin;
    if (!same(own, l.pin)) (out.wrong++, out.bad.push(`${l.tag}: 다른 구멍에서 나옴`));
    // 시작점을 품은 구멍(가운데가 같은 큰 구멍 따위)은 지날 수밖에 없다
    const hit = p.pins.filter((q) => !same(q, l.pin!) && hyp(l.at[0], [q.x, q.y]) > q.mouth - E && legs(l).some((g) => toward([q.x, q.y], g) < q.mouth - E));
    if (l.via) {
      out.bent++;
      // 꺾은 뒤의 토막은 제 구멍 위로도 되돌아오지 않는다
      if (toward([l.pin.x, l.pin.y], [l.via, l.at[1]]) < l.pin.mouth - E) (out.holes++, out.bad.push(`${l.tag}: 제 구멍 위로 되돌아옴`));
    }
    if (hit.length) (out.holes++, out.bad.push(`${l.tag}: 다른 구멍 ${hit.length}개를 지남`));
    for (const o of p.leads.slice(0, i)) if (legs(l).some((g) => legs(o).some((f) => meet(g, f)))) (out.cross++, out.bad.push(`${l.tag} × ${o.tag}`));
    if (p.tags.some((t) => t.text !== l.tag && legs(l).some((g) => through(t.box, ...g, E)))) (out.words++, out.bad.push(`${l.tag}: 다른 글을 지남`));
    const lies = p.centers.filter((c) => legs(l).some((g) => along(g, c) > (l.via ? 1.05 : 0.5)));
    if (lies.some((c) => p.pins.some((q) => !same(q, l.pin!) && toward([q.x, q.y], c) < 0.05))) (out.joined++, out.bad.push(`${l.tag}: 이은 중심선과 겹침`));
    else if (lies.length) out.own++;
  }
  for (const t of p.tags) {
    const from = ({ x, y, mouth }: Pin): number => Math.hypot(Math.max(t.box[0]! - x, 0, x - t.box[2]!), Math.max(t.box[1]! - y, 0, y - t.box[3]!)) - mouth;
    const g = from(t.pin);
    out.sum += Math.max(0, g);
    out.far = Math.max(out.far, g);
    const mid: P2 = [(t.box[0]! + t.box[2]!) / 2, (t.box[1]! + t.box[3]!) / 2];
    if (p.pins.some((q) => !same(q, t.pin) && hyp(mid, [q.x, q.y]) < q.mouth && hyp([t.pin.x, t.pin.y], [q.x, q.y]) > q.mouth)) (out.inside++, out.bad.push(`${t.text}: 다른 구멍 안에 놓임`));
    if (!led.has(t.text) && g > 0 && p.pins.some((q) => !same(q, t.pin) && Math.abs(from(q)) < Math.abs(g) + 0.1 * t.h)) (out.nearer++, out.bad.push(`${t.text}: 지시선이 없고 다른 구멍이 더 가깝거나 비슷함`));
  }
  return out;
}
