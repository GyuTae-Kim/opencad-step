/**
 * 565차: 투영도 PDF를 같은 모형의 투영도 DXF와 견주는 도우미. 두 파일을 저마다의 읽개로 읽어, DXF의 도형마다 좌표에 축척을 곱한 것과 PDF의 같은 차례 길이 같은지(그림마다 옮긴 거리 하나),
 * 치수의 화살촉 사이가 적힌 값의 축척인지, 글이 같은지, 글끼리 · 표와 선이 겹치지 않는지, 모두 테두리 안쪽에 있는지 본다
 */
import { projectionPdf } from '../src/app/projectpdf';
import { projectRequest, type ProjectWhat } from '../src/app/projectrun';
import type { SheetAsk } from '../src/app/paper';
import { packFaceSurfaces } from '../src/facesurf';
import { camera, type Loaded, save } from './centercheck';
import type { DxfEntity } from './dxfread';
import { isText, type P2, type Pdf, type PdfPage, type PdfPath, type PdfText, readPdf } from './pdfread';

/** 단위 하나가 몇 mm인지 */
export const UNIT_MM = { mm: 1, inch: 25.4, m: 1000, unknown: 1 } as const;
/** 치수에 적는 소수 자리 */
const DECIMALS = { mm: 2, inch: 3, m: 5, unknown: 3 } as const;
export const savePdf = (d: Loaded, what: ProjectWhat, ask: Partial<SheetAsk> = {}, n: readonly number[] = [0, -1, 0], meshes: Loaded['scene']['meshes'] = d.scene.meshes) => {
  const r = projectionPdf(structuredClone({ ...projectRequest(d, meshes, camera(n), what), surfaces: packFaceSurfaces(d.surfaces) }), { paper: '', scale: 0, name: 'a.step', date: '2026-12-23', ...ask });
  return { ...r, pdf: r.text ? readPdf(r.text) : (null as unknown as Pdf) };
};
/** 쪽의 틀(테두리 · 표제란 · 눈금)과 그 뒤에 그린 그림. 틀은 눈금의 글로 끝난다 */
export const split = (p: PdfPage): [PdfPage['marks'], PdfPage['marks']] => {
  const i = p.marks.findIndex((m) => isText(m) && m.text === '50 mm') + 1;
  return [p.marks.slice(0, i), p.marks.slice(i)];
};
/** 선의 굵기 · 꼴 · 색으로 가른 도면층 */
export const layerOf = (m: PdfPath): string => (m.width > 0.6 ? 'SECTION' : m.width > 0.4 ? 'VISIBLE' : m.gray ? 'TANGENT' : m.dash.length > 2 ? 'CENTER' : m.dash.length ? 'HIDDEN' : 'NOTE');
/** 글이 차지하는 상자. 폭은 Helvetica의 숫자 · 소수점의 폭과, 그 밖의 글자는 넉넉히 대문자 A의 폭 */
export function textBox({ text, at: [x, y], h, up, wide, turn }: PdfText): number[] {
  const w = ([...text].reduce((n, c) => n + (/[\d]/.test(c) ? 556 : /[., ]/.test(c) ? 278 : 667), 0) / 718) * h * wide;
  if (turn !== undefined) {
    const at = [[0, 0], [w, 0], [w, h], [0, h]].map(([u, v]) => [x + u! * Math.cos(turn) - v! * Math.sin(turn), y + u! * Math.sin(turn) + v! * Math.cos(turn)]);
    return [Math.min(...at.map((p) => p[0]!)), Math.min(...at.map((p) => p[1]!)), Math.max(...at.map((p) => p[0]!)), Math.max(...at.map((p) => p[1]!))];
  }
  return up ? [x - h, y, x, y + w] : [x, y, x + w, y + h];
}
const over = (a: readonly number[], b: readonly number[]): boolean => a[0]! < b[2]! - 1e-3 && b[0]! < a[2]! - 1e-3 && a[1]! < b[3]! - 1e-3 && b[1]! < a[3]! - 1e-3;
const length = (at: readonly P2[]): number => at.reduce((n, p, i) => n + (i ? Math.hypot(p[0] - at[i - 1]![0], p[1] - at[i - 1]![1]) : 0), 0);
/** 점에서 꺾은선까지 */
export function away([x, y]: P2, line: readonly P2[]): number {
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const [[ax, ay], [bx, by]] = [line[i - 1]!, line[i]!];
    const [dx, dy] = [bx - ax, by - ay];
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy));
  }
  return best;
}
/** 한 바퀴 도는 길의 가운데(고르게 나눈 점들의 평균 — 끝점은 처음 점과 같아 뺀다) */
const middle = (at: readonly P2[]): P2 => [0, 1].map((k) => at.slice(1).reduce((n, p) => n + p[k]!, 0) / (at.length - 1)) as P2;
export interface PdfTally {
  files: number;
  empty: number;
  /** 견준 길과, 그 가운데 곡선이 든 것 */
  paths: number;
  curved: number;
  /** 중심선 · 치수 · 꼬리표 · 표의 글 */
  centers: number;
  dims: number;
  tags: number;
  cells: number;
  pages: number;
  /** 가장 큰 어긋남(종이 mm) */
  worst: number;
}
export const tallyPdf = (): PdfTally => ({ files: 0, empty: 0, paths: 0, curved: 0, centers: 0, dims: 0, tags: 0, cells: 0, pages: 0, worst: 0 });
const ITEM = /^([A-Z]+\d+|-?\d+(\.\d+)?|0,0)$/;
const HEAD = /^(Hole table.*|X, Y from .*|TAG|X|Y|SIZE|Front|Top|Right)$/;

/** 한 모형을 DXF와 PDF로 저장해 견준다. 어긋난 것을 글로 돌려준다 */
export function comparePdf(d: Loaded, what: ProjectWhat, ask: Partial<SheetAsk>, sum: PdfTally, n?: readonly number[], meshes?: Loaded['scene']['meshes']): string[] {
  const { text, dxf } = save(d, what, n, meshes);
  const r = savePdf(d, what, ask, n, meshes);
  if (!text || !r.text) {
    sum.empty++;
    return !text === !r.text ? [] : ['한쪽만 비었음'];
  }
  sum.files++;
  const bad: string[] = [];
  const say = (ok: boolean, why: () => string): void => void (!ok && bad.push(why()));
  const k = r.sheet!.scale * UNIT_MM[d.scene.units as keyof typeof UNIT_MM];
  const { pages } = r.pdf;
  sum.pages += pages.length;
  say(pages.length === r.sheet!.pages, () => '쪽수');
  // 모두 테두리 안쪽(가장자리 15 mm, 표제란 위)
  for (const p of pages)
    for (const m of split(p)[1]) {
      const pts = isText(m) ? [textBox(m).slice(0, 2), textBox(m).slice(2)] : m.at.flat();
      say(pts.every((q) => q[0]! > 15 - 1e-3 && q[1]! > 27 - 1e-3 && q[0]! < p.w - 15 + 1e-3 && q[1]! < p.h - 15 + 1e-3), () => `자리 밖: ${JSON.stringify(isText(m) ? m : m.at[0]!.slice(0, 2))}`);
    }
  const art = split(pages[0]!)[1];
  const paths = art.filter((m): m is PdfPath => !isText(m) && !m.fill);
  // 그림의 선: 같은 도면층의 같은 차례끼리
  const moves: P2[] = [];
  const match = (name: string, ours: P2[][], theirs: DxfEntity[]): void => {
    say(ours.length === theirs.length, () => `${name} ${ours.length} ≠ ${theirs.length}`);
    ours.forEach((at, i) => {
      const e = theirs[i];
      if (!e) return;
      const line = e.at.map(([x, y]): P2 => [x * k, y * k]);
      const [first, last] = [at[0]!, at.at(-1)!];
      // DXF는 원호를 늘 반시계로, 한 바퀴 도는 원 · 타원을 긴 축에서부터 적는다: 양 끝을 어느 쪽으로든 맞추고, 한 바퀴면 가운데끼리
      const round = !e.ends && e.type !== 'LWPOLYLINE' && e.type !== 'SPLINE';
      const along = (p: P2, q: P2): number => Math.hypot(last[0] - first[0] - q[0] + p[0], last[1] - first[1] - q[1] + p[1]);
      const [[a0, b0], [c, z]] = round ? [[middle(at), middle(at)], [middle(line), middle(line)]] : [[first, last], along(line[0]!, line.at(-1)!) <= along(line.at(-1)!, line[0]!) ? [line[0]!, line.at(-1)!] : [line.at(-1)!, line[0]!]];
      const move: P2 = [a0![0] - c![0], a0![1] - c![1]];
      if (!moves.some((m) => Math.hypot(m[0] - move[0], m[1] - move[1]) < 6e-3)) moves.push(move);
      const off = Math.max(...at.filter((_, j) => j % 5 === 0 || j === at.length - 1).map((p) => away([p[0] - move[0], p[1] - move[1]], line)), Math.hypot(b0![0] - move[0] - z![0], b0![1] - move[1] - z![1]));
      sum.worst = Math.max(sum.worst, off);
      const [a, b] = [length(at), length(line)];
      say(off < 0.01 && Math.abs(a - b) < 0.02 + b * 1e-3, () => `${name} ${i} ${e.type}: 어긋남 ${off} 길이 ${a} ${b}`);
      sum.paths++;
    });
  };
  const ents = (layer: string): DxfEntity[] => dxf.entities.filter((e) => e.layer === layer);
  for (const layer of ['VISIBLE', 'TANGENT', 'HIDDEN']) {
    const own = paths.filter((m) => layerOf(m) === layer);
    sum.curved += own.filter((m) => m.curves).length;
    match(layer, own.map((m) => m.at[0]!), ents(layer));
  }
  // 자른 윤곽은 PDF에서 고리 하나가 길 하나라 길이의 합과 자리로
  say(paths.every((m) => m.at.length === 1), () => '끊긴 길');
  const cut = paths.filter((m) => layerOf(m) === 'SECTION').map((m) => m.at[0]!);
  if (cut.length) {
    const seg = ents('SECTION').map((e) => ({ round: !e.ends, at: e.at.map(([x, y]): P2 => [x * k, y * k]) }));
    const apart = (move: P2): number => Math.max(...cut.flatMap((at) => at.filter((_, j) => j % 7 === 0).map((p) => Math.min(...seg.map((l) => away([p[0] - move[0], p[1] - move[1]], l.at))))));
    if (!moves.length) {
      // 자른 윤곽뿐이면 점들의 왼쪽 아래로 어림한 뒤(점과 점 사이의 곡선만큼 틀린다), 그 곁에서 끝점(한 바퀴 원 · 타원은 가운데)의 짝으로 정한 거리 가운데 가장 잘 맞는 것
      const low = (l: readonly P2[][], q: 0 | 1): number => l.reduce((m, at) => at.reduce((v, p) => Math.min(v, p[q]), m), Infinity);
      const [rx, ry] = [0, 1].map((q) => low(cut, q as 0 | 1) - low(seg.map((x) => x.at), q as 0 | 1)) as P2;
      const near = cut.flatMap((at) => seg.flatMap((x) => [...(x.round ? [[middle(at), middle(x.at)]] : []), ...[x.at[0]!, x.at.at(-1)!].map((q) => [at[0]!, q])].map(([a, b]): P2 => [a![0] - b![0], a![1] - b![1]]))).filter(([x, y]) => Math.hypot(x - rx, y - ry) < 5);
      moves.push([[rx, ry] as P2, ...near].map((m) => ({ m, off: apart(m) })).reduce((a, b) => (b.off < a.off ? b : a)).m);
    }
    const off = apart(moves[0]!);
    sum.worst = Math.max(sum.worst, off);
    const [a, b] = [cut.reduce((v, at) => v + length(at), 0), seg.reduce((v, l) => v + length(l.at), 0)];
    say(off < 0.01 && Math.abs(a - b) < 0.02 * cut.length + b * 1e-3, () => `SECTION: 어긋남 ${off} 길이 ${a} ${b}`);
    sum.paths += cut.length;
  }
  // 세 그림은 가로나 세로 한쪽으로만 벌어진다
  say(moves.length <= (what.how === 'third' || what.how === 'first' ? 3 : 1) && (moves.length < 2 || moves.some((o) => moves.every((m) => Math.abs(m[0] - o[0]) < 0.01 || Math.abs(m[1] - o[1]) < 0.01))), () => `그림마다 옮긴 거리 ${JSON.stringify(moves)}`);
  // 중심선은 종이에서 나온 길이가 같아 실물에서는 길이가 다르고, 끝이 겹치는 이웃은 한 선으로 이어진다(centers.ts runsOf): 서로 같은 직선 위에 있는지만
  const own = paths.filter((m) => layerOf(m) === 'CENTER' && !m.curves).map((m) => [m.at[0]![0]!, m.at[0]![1]!] as [P2, P2]);
  const straight = ents('CENTER').filter((e) => e.type === 'LINE');
  const other = straight.flatMap((e) => moves.map((m) => e.at.map(([x, y]): P2 => [x * k + m[0], y * k + m[1]]) as [P2, P2]));
  const beside = ([a, b]: [P2, P2], [p, q]: [P2, P2]): boolean => {
    const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
    return [a, b].every((c) => Math.abs((c[0] - p[0]) * (q[1] - p[1]) - (c[1] - p[1]) * (q[0] - p[0])) < 0.02 * l) && Math.max(Math.min(a[0], b[0]) - Math.max(p[0], q[0]), Math.min(p[0], q[0]) - Math.max(a[0], b[0]), Math.min(a[1], b[1]) - Math.max(p[1], q[1]), Math.min(p[1], q[1]) - Math.max(a[1], b[1])) < 0.02;
  };
  const lost = own.filter((l) => !other.some((o) => beside(l, o))).length;
  const missed = straight.filter((_, i) => !own.some((l) => other.slice(i * moves.length, (i + 1) * moves.length).some((o) => beside(o, l)))).length;
  say(!lost && !missed, () => `CENTER: DXF에 없는 것 ${lost}, PDF에 없는 것 ${missed}`);
  sum.centers += own.length;
  // 571차: 피치원의 토막은 서로 같은 원 위에 있는지
  const bows = paths.filter((m) => layerOf(m) === 'CENTER' && m.curves).map((m) => m.at[0]!);
  const theirs = ents('CENTER').filter((e) => e.type !== 'LINE').map((e) => moves.map((m) => e.at.map(([x, y]): P2 => [x * k + m[0], y * k + m[1]])));
  const lies = (at: readonly P2[], line: readonly P2[]): boolean => at.filter((_, j) => j % 5 === 0).filter((p) => away(p, line) < 0.02).length > at.length / 10 - 1;
  const [stray, gone] = [bows.filter((at) => !theirs.some((l) => l.some((o) => lies(at, o)))).length, theirs.filter((l) => !bows.some((at) => l.some((o) => lies(at, o)))).length];
  say(!stray && !gone, () => `피치원: DXF에 없는 것 ${stray}, PDF에 없는 것 ${gone}`);
  // 치수: 화살촉 사이 = 적힌 값 × 축척
  const words = art.filter(isText);
  const tips = art.filter((m): m is PdfPath => !isText(m) && m.fill);
  say(tips.length === dxf.dims.length, () => `치수 ${tips.length} ≠ ${dxf.dims.length}`);
  tips.forEach((m, i) => {
    const word = art[art.indexOf(m) + 1] as PdfText;
    // 576차: 화살촉 하나로 가리킨 지름 치수는 두 끝 사이를 잴 수 없다(acrosscheck.ts가 본다)
    if (m.at.length === 1 && word.text.startsWith('Ø')) return void sum.dims++;
    const [p, q] = [m.at[0]![0]!, m.at[1]![0]!];
    const span = Math.hypot(p[0] - q[0], p[1] - q[1]);
    const value = dxf.dims[i]!.c.get(42)![0]!;
    say(Math.abs(span - value * k) < 2e-3 && Math.abs(Number(word.text.replace('Ø', '')) - value) < 0.5 * 10 ** -DECIMALS[d.scene.units as keyof typeof DECIMALS] + 1e-9 * Math.max(1, value) && Math.abs(word.h - 2.5 * (r.sheet!.scale / whole(r.sheet!.scale))) < 1e-3 && (span < 0.01 || word.text.startsWith('Ø') || word.up === Math.abs(p[0] - q[0]) < 1e-3), () => `치수 ${word.text}: 종이에서 ${span}, 글자 높이 ${word.h}`);
    sum.dims++;
  });
  // 글: DXF의 꼬리표 · 표의 글과 같은 것이 모두 한 번씩(여러 단으로 나눈 표의 머리는 빼고)
  const all = pages.flatMap((p) => split(p)[1].filter((m, i, l) => isText(m) && !(i && !isText(l[i - 1]!) && (l[i - 1] as PdfPath).fill))) as PdfText[];
  const plain = (s: string): string => s.replaceAll('%%c', 'Ø').replaceAll('%%d', '°');
  // 규격 하나가 두 단으로 나뉘면 그 설명을 다시 적는다(holesheet.ts): 꼬리표 · 수는 모두, 설명은 종류만
  const pack = (l: string[]): string[] => [...l.filter((t) => ITEM.test(t)), ...new Set(l.filter((t) => !ITEM.test(t) && !HEAD.test(t)))].sort();
  const want = pack(dxf.words.map((w) => plain(w.text)));
  const got = pack(all.map((w) => w.text));
  say(got.join('|') === want.join('|'), () => `글이 다름: ${got.filter((t) => !want.includes(t)).slice(0, 5)} / ${want.filter((t) => !got.includes(t)).slice(0, 5)} (${got.length} · ${want.length})`);
  sum.tags += dxf.words.filter((w) => w.mid && w.text !== '0,0').length;
  sum.cells += dxf.words.filter((w) => !w.mid).length;
  // 글끼리 겹치지 않는다
  for (const p of pages) {
    const boxes = split(p)[1].filter(isText).map((w) => ({ w, b: textBox(w) }));
    // 기운 글(지름 치수 — 576차)은 그 상자가 글보다 커서 acrosscheck.ts가 돌린 상자로 본다
    boxes.forEach((x, i) => boxes.slice(0, i).forEach((y) => say(!over(x.b, y.b) || x.w.turn !== undefined || y.w.turn !== undefined, () => `글이 겹침: ${x.w.text} · ${y.w.text}`)));
  }
  // 표가 차지한 상자에는 표의 선과 글뿐
  const i = words.findIndex((w) => w.text.startsWith('Hole table'));
  if (i >= 0) {
    const box = words.slice(i).map(textBox).reduce((m, b) => [Math.min(m[0]!, b[0]!), Math.min(m[1]!, b[1]!), Math.max(m[2]!, b[2]!), Math.max(m[3]!, b[3]!)]);
    const inside = (q: P2): boolean => q[0] > box[0]! + 1e-3 && q[0] < box[2]! - 1e-3 && q[1] > box[1]! + 1e-3 && q[1] < box[3]! - 1e-3;
    say(!paths.some((m) => layerOf(m) !== 'NOTE' && m.at.flat().some(inside)) && !words.slice(0, i).some((w) => over(textBox(w), box)), () => '표가 그림과 겹침');
  }
  return bad;
}
/** 그보다 작지 않은 표준 축척(통째로 줄이지 않았으면 그 축척 그대로) */
const whole = (s: number): number => {
  const e = 10 ** Math.floor(Math.log10(s) + 1e-9);
  return [1, 2, 5, 10].map((v) => v * e).find((v) => v >= s * (1 - 1e-9))!;
};
