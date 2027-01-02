/** 599차: 단면도에서 상세 그림으로 옮길 데를 두른 원이 옆 그림의 자르는 선 이름(A)을 지나지 않는다(src/app/closeup.ts) */
import { expect, it } from 'vitest';
import { DEFAULT_DISPLAY } from '../src/app/display';
import { drawPart } from '../src/app/partdraw';
import { Page, pdfFile, textWide } from '../src/app/pdf';
import { sheetAsk } from '../src/app/pdfdlg';
import { PAPERS } from '../src/app/paper';
import { projectRequest } from '../src/app/projectrun';
import { load, Moved } from './centercheck';
import { type Bore, box, drilled, hexa } from './holeText';
import { isText, readPdf } from './pdfread';
import { pts } from './solids';

/** 도면 한 장에서 두른 원들과 글, 원이 지나는 글 */
function drawn(w: Moved, how: 'first' | 'third', paper: string, scale: number, words: RegExp) {
  const d = load(w);
  const got = drawPart({ ...projectRequest(d, d.scene.meshes, null, { how, notes: true, holes: DEFAULT_DISPLAY, sheet: sheetAsk({ paper, scale }, 'x') }), surfaces: null, inside: true } as never, null);
  const size = PAPERS.find((p) => p.key === got.sheet!.paper)!;
  const page = new Page(size.w, size.h);
  page.put(got.pages[0]!);
  const { marks } = readPdf(pdfFile([page], 'x')).pages[0]!;
  /** 0.25 굵기의 곡선 셋째 점까지로 온 원을 되살린다(글 둘레에서 끊은 것도) */
  const rings = marks.flatMap((m) => (isText(m) || m.fill || m.dash.length || Math.abs(m.width - 0.25) > 1e-3 ? [] : m.at)).filter((l) => l.length > 8).map((l) => {
    const [p, q, s] = [l[0]!, l[l.length >> 1]!, l[l.length >> 2]!] as [number[], number[], number[]];
    const k = 2 * (p[0]! * (q[1]! - s[1]!) + q[0]! * (s[1]! - p[1]!) + s[0]! * (p[1]! - q[1]!));
    const [a, b, c] = [p, q, s].map((v) => v[0]! ** 2 + v[1]! ** 2) as [number, number, number];
    const o = [(a * (q[1]! - s[1]!) + b * (s[1]! - p[1]!) + c * (p[1]! - q[1]!)) / k, (a * (s[0]! - q[0]!) + b * (p[0]! - s[0]!) + c * (q[0]! - p[0]!)) / k] as const;
    return { o, r: Math.hypot(p[0]! - o[0], p[1]! - o[1]) };
  }).filter((c) => c.r > 5 && c.r < 60);
  const names = marks.filter(isText).filter((t) => words.test(t.text));
  const crossed = rings.flatMap(({ o, r }) => names.filter((t) => {
    const [x0, y0, x1, y1] = [t.at[0], t.at[1], t.at[0] + textWide(t.text) * t.h, t.at[1] + t.h];
    const near = Math.hypot(Math.max(x0 - o[0], 0, o[0] - x1), Math.max(y0 - o[1], 0, o[1] - y1));
    return near < r && Math.hypot(Math.max(o[0] - x0, x1 - o[0]), Math.max(o[1] - y0, y1 - o[1])) > r;
  })).map((t) => t.text);
  return { rings, names: names.map((t) => t.text).sort(), crossed };
}

it('599차: 원이 옆 그림의 이름에 걸리면 두른 것이 다 드는 데까지 줄여 비킨다', () => {
  // 인치로 적은 토막: 가는 깊은 구멍(Ø0.082 × 1.053)이 단면도의 오른쪽 끝에 있어 원이 옆 그림의 왼쪽 화살표까지 나간다
  const T = 1.584;
  const tip = (r: number, deep: number): Bore[2] => pts([r, T], [r, T - deep], [0, T - deep - r * Math.tan((31 * Math.PI) / 180)]);
  const sink = pts([0.114, T], [0.057, T - 0.057], [0.057, 0]);
  const step = pts([0.129, T], [0.129, T - 0.212], [0.059, T - 0.212], [0.059, T - 0.805], [0, T - 0.805]);
  const w = new Moved();
  const mm = w.context('inch');
  w.product('p', [drilled(w, [2.466, 2.939, T], [[2.333, 1.635, tip(0.041, 1.053)], [0.373, 1.619, sink], [0.885, 1.619, sink], [0.199, 2.213, step], [1.746, 1.635, tip(0.0675, 0.845)]])], mm);
  const { rings, names, crossed } = drawn(w, 'first', 'A3', 1, /^[AB]$/);
  // 구멍 하나(깊이 1.053 in = 26.75 mm)를 두른 원은 그 반보다 작아지지 않는다
  expect([names, rings.length > 1, Math.min(...rings.map((c) => c.r)) > 26.75 / 2, crossed]).toEqual([['A', 'A', 'B'], true, true, []]);
});

it('601차: 단면도의 이름 위가 용지의 끝이라 이름을 옮길 데가 없으면 원을 줄여 비킨다', () => {
  // 인치로 적은 토막 셋. 가운데 토막의 막힌 자리파기 구멍이 단면도의 위쪽에 있어, 두른 원의 꼭대기가 이름(SECTION A-A)까지 올라간다
  const w = new Moved();
  const mm = w.context('inch');
  const [H, up] = [1.685, 1.685 - 0.25275];
  const ends = [box(-0.9273, 0, 0, 0, 1.514, 1.628), box(-4.1013, 0, 0, -2.6643, 1.854, 1.04)].map((b) => w.solid(hexa(w, b)));
  // 구멍은 앞(y = 0)에서 판다
  w.m = [[1, 0, 0], [0, 0, -1], [0, 1, 0]];
  w.o = [-2.5443, H, 0];
  const mid = drilled(w, [1.497, 2.13, H], [[0.8663, 0.5751, pts([0.243, H], [0.243, up], [0.143, up], [0.143, 0])], [0.4987, 1.5336, pts([0.2564, H], [0.2564, up], [0.1508, up], [0.1508, H - 0.6606], [0, H - 0.6606])]]);
  w.product('p', [mid, ...ends], mm);
  const { rings, names, crossed } = drawn(w, 'third', 'A4', 0.5, /^SECTION/);
  // 두른 치수의 두 끝 사이가 1.84 in의 반(종이에서 23.4 mm)이라 원은 그 반보다 작아지지 않는다
  expect([names, rings.length, Math.min(...rings.map((c) => c.r)) > 23.4 / 2 - 1, crossed]).toEqual([['SECTION A-A'], 2, true, []]);
});

it('626차: 이름 위의 빈 데가 쪽의 반쪽 몫보다 커도 모두가 용지에 들면 이름을 원 위로 옮긴다', () => {
  // 세로로 긴 판의 끝에 지나는 구멍이 있어, 그 단면을 두른 원의 꼭대기가 이름의 가운데를 지났다. 모두를 두른 높이는 용지보다 10 mm 작다
  const T = 70.3;
  const bore = pts([3.0511, T], [3.0511, T - 11.761], [1.5595, T - 11.761], [1.5595, 0]);
  const blind = (r: number, deep: number): Bore[2] => pts([r, T], [r, T - deep], [0, T - deep - r * Math.tan((31 * Math.PI) / 180)]);
  const w = new Moved();
  w.m = [[0, 0, -1], [0, 1, 0], [1, 0, 0]];
  const mm = w.context('mm');
  w.product('p', [drilled(w, [573.2, 213.84, T], [[567.05, 87.933, bore], [49.63, 87.933, blind(3.4345, 17.816)], [391.15, 87.933, pts([1.24, T], [1.24, 0])], [122.5, 87.933, blind(2.9405, 22.987)], [151.14, 87.933, bore], [361.84, 87.933, blind(3.4345, 17.816)]])], mm);
  const { rings, names, crossed } = drawn(w, 'third', 'A4P', 0.2, /^SECTION/);
  // 구멍이 판을 지나므로(70.3 mm, 종이에서 14.06 mm) 원을 줄여서는 비킬 수 없다
  expect([names, Math.max(...rings.map((c) => c.r)) > 14.06 / 2, crossed]).toEqual([['SECTION A-A'], true, []]);
});
