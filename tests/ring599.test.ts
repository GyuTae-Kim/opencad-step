/** 599차: 단면도에서 상세 그림으로 옮길 데를 두른 원이 옆 그림의 자르는 선 이름(A)을 지나지 않는다(src/app/closeup.ts) */
import { expect, it } from 'vitest';
import { DEFAULT_DISPLAY } from '../src/app/display';
import { drawPart } from '../src/app/partdraw';
import { Page, pdfFile, textWide } from '../src/app/pdf';
import { sheetAsk } from '../src/app/pdfdlg';
import { PAPERS } from '../src/app/paper';
import { projectRequest } from '../src/app/projectrun';
import { load, Moved } from './centercheck';
import { type Bore, drilled } from './holeText';
import { isText, readPdf } from './pdfread';
import { pts } from './solids';

it('599차: 원이 옆 그림의 이름에 걸리면 두른 것이 다 드는 데까지 줄여 비킨다', () => {
  // 인치로 적은 토막: 가는 깊은 구멍(Ø0.082 × 1.053)이 단면도의 오른쪽 끝에 있어 원이 옆 그림의 왼쪽 화살표까지 나간다
  const T = 1.584;
  const tip = (r: number, deep: number): Bore[2] => pts([r, T], [r, T - deep], [0, T - deep - r * Math.tan((31 * Math.PI) / 180)]);
  const sink = pts([0.114, T], [0.057, T - 0.057], [0.057, 0]);
  const step = pts([0.129, T], [0.129, T - 0.212], [0.059, T - 0.212], [0.059, T - 0.805], [0, T - 0.805]);
  const w = new Moved();
  const mm = w.context('inch');
  w.product('p', [drilled(w, [2.466, 2.939, T], [[2.333, 1.635, tip(0.041, 1.053)], [0.373, 1.619, sink], [0.885, 1.619, sink], [0.199, 2.213, step], [1.746, 1.635, tip(0.0675, 0.845)]])], mm);
  const d = load(w);
  const got = drawPart({ ...projectRequest(d, d.scene.meshes, null, { how: 'first', notes: true, holes: DEFAULT_DISPLAY, sheet: sheetAsk({ paper: 'A3', scale: 1 }, 'x') }), surfaces: null, inside: true } as never, null);
  const paper = PAPERS.find((p) => p.key === got.sheet!.paper)!;
  const page = new Page(paper.w, paper.h);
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
  const names = marks.filter(isText).filter((t) => /^[AB]$/.test(t.text));
  const crossed = rings.flatMap(({ o, r }) => names.filter((t) => {
    const [x0, y0, x1, y1] = [t.at[0], t.at[1], t.at[0] + textWide(t.text) * t.h, t.at[1] + t.h];
    const near = Math.hypot(Math.max(x0 - o[0], 0, o[0] - x1), Math.max(y0 - o[1], 0, o[1] - y1));
    return near < r && Math.hypot(Math.max(o[0] - x0, x1 - o[0]), Math.max(o[1] - y0, y1 - o[1])) > r;
  })).map((t) => t.text);
  // 구멍 하나(깊이 1.053 in = 26.75 mm)를 두른 원은 그 반보다 작아지지 않는다
  expect([names.map((t) => t.text).sort(), rings.length > 1, Math.min(...rings.map((c) => c.r)) > 26.75 / 2, crossed]).toEqual([['A', 'A', 'B'], true, true, []]);
});
