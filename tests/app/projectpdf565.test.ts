/**
 * 565차: 투영도를 용지와 축척에 맞춘 PDF로 — 손으로 답을 아는 판의 종이 위 길이 · 자리 · 글, 용지와 축척 고르기, PDF 쓰기(곡선 · 글 · 여러 쪽), 표제란에 적을 이름.
 * 저장한 글은 시험용 읽개(pdfread.ts)로 다시 읽는다. 무작위 모형을 DXF와 견주는 것은 projectpdfrandom565.test.ts
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_DISPLAY } from '../../src/app/display';
import { nameInk, shorten } from '../../src/app/nameink';
import { onConic, type Seg } from '../../src/app/outline';
import { areaOf, choosePaper, type Paper, PAPERS, scaleText } from '../../src/app/paper';
import { Page, pdfFile, textWide } from '../../src/app/pdf';
import { projectNote } from '../../src/app/projectrun';
import { load } from '../centercheck';
import { spline } from '../dxfread';
import { plateModel } from '../holecheck';
import { away, layerOf, savePdf, split, textBox } from '../pdfcheck';
import { isText, type P2, type PdfPage, type PdfPath, type PdfText, readPdf } from '../pdfread';
import { extrude, FreeText, pts, rect } from '../solids';
import { drilled } from '../holeText';

const r4 = (v: number): number => Number(v.toFixed(3)) + 0;
const texts = (marks: PdfPage['marks']): PdfText[] => marks.filter(isText);
const paths = (marks: PdfPage['marks'], layer: string): PdfPath[] => marks.filter((m): m is PdfPath => !isText(m) && !m.fill && layerOf(m) === layer);
const spanOf = (m: PdfPath): [number, number] => {
  const p = m.at.flat();
  return [0, 1].map((k) => r4(Math.max(...p.map((q) => q[k]!)) - Math.min(...p.map((q) => q[k]!)))) as [number, number];
};
const middle = (m: PdfPath): P2 => {
  const p = m.at.flat();
  return [0, 1].map((k) => (Math.max(...p.map((q) => q[k]!)) + Math.min(...p.map((q) => q[k]!))) / 2) as P2;
};
const kinds = (l: readonly PdfPath[]): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const m of l) out[spanOf(m).join('×')] = (out[spanOf(m).join('×')] ?? 0) + 1;
  return out;
};
const plate = load(plateModel());
const all = { notes: true, holes: DEFAULT_DISPLAY };

describe('손으로 답을 아는 판(120 × 80 × 12)', () => {
  it('저절로: A4 가로에 1:1 — 종이에서 잰 길이가 실물과 같고, 표는 제3각법이 비운 오른쪽 위에', () => {
    const { pdf, sheet, notes, holes } = savePdf(plate, { how: 'third', ...all }, { name: 'plate (1).step' });
    expect(sheet).toEqual({ paper: 'A4', scale: 1, pages: 1 });
    expect([notes, holes]).toEqual([[19, 6], [7, 0, 0]]);
    const [page] = pdf.pages as [PdfPage];
    expect([r4(page.w), r4(page.h)]).toEqual([297, 210]);
    expect(pdf.title).toBe('plate (1).step');
    expect(pdf.catalog).toContain('/PrintScaling /None');
    const [frame, art] = split(page);
    // 위에서 본 그림: 바깥 네 변, 지름 6.6 넷 · 5 · 8.5 둘 · 14 둘. 앞 · 오른쪽에서 본 그림: 120 × 12, 80 × 12
    expect(kinds(paths(art, 'VISIBLE'))).toEqual({ '120×0': 4, '0×80': 2, '0×12': 4, '80×0': 2, '6.6×6.6': 4, '5×5': 1, '8.5×8.5': 2, '14×14': 2 });
    const rounds = paths(art, 'VISIBLE').filter((m) => m.curves);
    const bore = rounds.filter((m) => spanOf(m)[0] === 14).map(middle);
    const [c1, c2] = bore.sort((a, b) => a[0] - b[0]) as [P2, P2];
    // 중심선은 가장 바깥 원에서 3 mm 나온다
    const cross = paths(art, 'CENTER').filter((m) => middle(m).every((v, k) => Math.abs(v - c1[k]!) < 1e-3));
    expect(cross.map(spanOf).sort()).toEqual([[0, 20], [20, 0]]);
    expect([r4(c2[0] - c1[0]), r4(c2[1] - c1[1])]).toEqual([40, 0]);
    // 긴 선의 가운데가 구멍의 가운데에 온다
    for (const m of cross) expect(((10 + m.phase) % 9 + 9) % 9).toBeCloseTo(3, 3);
    // 표의 X · Y가 왼쪽 아래 귀(0,0)에서 종이로 잰 거리다
    const words = texts(art);
    const low: P2 = [Math.min(...paths(art, 'VISIBLE').filter((m) => spanOf(m)[1] === 80).map((m) => m.at[0]![0]![0])), Math.min(...paths(art, 'VISIBLE').filter((m) => spanOf(m)[1] === 80).flatMap((m) => m.at[0]!.map((p) => p[1])))];
    const row = (tag: string): string[] => {
      const [y] = words.filter((w) => w.text === tag).map((w) => w.at[1]).slice(-1);
      return words.filter((w) => Math.abs(w.at[1] - y!) < 0.1 && w.at[0] > 150).sort((a, b) => a.at[0] - b.at[0]).map((w) => w.text);
    };
    expect(row('C1')).toEqual(['C1', String(r4(c1[0] - low[0])), String(r4(c1[1] - low[1])), 'Ø8.5 Through 12']);
    expect(row('C2')).toEqual(['C2', '80', '40', 'Counterbore Ø14 depth 7']);
    expect(row('A1')).toEqual(['A1', '60', '60', 'Ø5 Blind 8']);
    expect(words.map((w) => w.text)).toContain('Conical bottom 118°');
    // 글자 높이는 종이에서 2.5 mm
    expect([...new Set(words.map((w) => r4(w.h)))]).toEqual([2.5]);
    // 표는 그림의 오른쪽 위 빈 데: 오른쪽에서 본 그림보다 위, 위에서 본 그림보다 오른쪽
    const table = words.slice(words.findIndex((w) => w.text === 'Hole table (mm)')).map(textBox);
    const right = Math.max(...rounds.map((m) => middle(m)[0]));
    expect(Math.min(...table.map((b) => b[0]!))).toBeGreaterThan(right);
    expect(Math.min(...table.map((b) => b[1]!))).toBeGreaterThan(low[1]);
    // 굵기: 보이는 선 0.5, 숨은 선 · 중심선 · 치수 0.25. 네 귀의 구멍을 이은 중심선은 구멍 사이(100 · 60 mm)에 맞춰 무늬를 조금 늘이거나 줄인다
    expect([...new Set(art.filter((m): m is PdfPath => !isText(m)).map((m) => `${r4(m.width)} ${m.dash}`))].sort()).toEqual(['0.25 ', '0.25 3,1', '0.25 5.7143,0.9524,0.9524,0.9524', '0.25 6,1,1,1', '0.25 6.0606,1.0101,1.0101,1.0101', '0.5 ']);
    // 표제란
    expect(texts(frame).map((w) => w.text)).toEqual(['Date', '2026-12-23', 'Paper', 'A4', 'Unit', 'mm', 'Scale', '1:1', 'File', 'plate (1).step', '50 mm']);
  });

  it('A4 세로에 제1각법: 1:2로 줄어도 글자 · 화살촉의 크기는 그대로고, 표는 비어 있는 아래에', () => {
    const { pdf, sheet } = savePdf(plate, { how: 'first', ...all }, { paper: 'A4P' });
    expect(sheet).toEqual({ paper: 'A4P', scale: 0.5, pages: 1 });
    const [frame, art] = split(pdf.pages[0]!);
    expect(kinds(paths(art, 'VISIBLE'))).toEqual({ '60×0': 4, '0×40': 2, '0×6': 4, '40×0': 2, '3.3×3.3': 4, '2.5×2.5': 1, '4.25×4.25': 2, '7×7': 2 });
    // 작은 구멍의 중심선은 반지름의 반만 나온다(종이에서 지름 7 → 10.5)
    expect(paths(art, 'CENTER').map((m) => Math.max(...spanOf(m))).filter((v) => v === 10.5)).toHaveLength(4);
    expect([...new Set(texts(art).map((w) => r4(w.h)))]).toEqual([2.5]);
    const tips = art.filter((m): m is PdfPath => !isText(m) && m.fill);
    expect(tips).toHaveLength(6);
    for (const m of tips) for (const [p, q, w] of m.at) expect([r4(Math.hypot(p![0] - (q![0] + w![0]) / 2, p![1] - (q![1] + w![1]) / 2)), r4(Math.hypot(q![0] - w![0], q![1] - w![1]))]).toEqual([2.5, 0.833]);
    expect(texts(frame).map((w) => w.text)).toContain('1:2');
    // 투상법 기호: 제1각법은 원뿔대가 왼쪽
    const cone = frame.filter((m): m is PdfPath => !isText(m)).find((m) => !m.curves && m.at[0]!.length === 5 && Math.abs(spanOf(m)[0] - 6) < 1e-3)!;
    const ring = frame.filter((m): m is PdfPath => !isText(m)).filter((m) => m.curves);
    expect(ring.map(spanOf)).toEqual([[6, 6], [3, 3]]);
    expect(middle(cone)[0]).toBeLessThan(middle(ring[0]!)[0]);
  });

  it('고른 축척: 들면 그대로(가장 작은 용지), 들지 않으면 줄이고 알린다', () => {
    const at = (paper: string, scale: number): unknown => savePdf(plate, { how: 'third', notes: true }, { paper, scale }).sheet;
    expect(at('', 2)).toEqual({ paper: 'A2', scale: 2, pages: 1 });
    expect(at('A3', 2)).toEqual({ paper: 'A3', scale: 1, pages: 1, asked: 2 });
    expect(at('', 50)).toEqual({ paper: 'A0', scale: 5, pages: 1, asked: 50 });
    expect(at('A0P', 0.1)).toEqual({ paper: 'A0P', scale: 0.1, pages: 1 });
    const r = savePdf(plate, { how: 'third', notes: true }, { paper: 'A3', scale: 2 });
    const { notes, tail, type } = projectNote(r, 'third', 1, 'mm');
    expect([tail, type]).toEqual(['-3views.pdf', 'application/pdf']);
    expect(notes).toEqual(['투영도를 PDF로 저장했습니다: 용지 A3(420 × 297 mm) · 축척 1:1 · 부품 1개.', '고른 축척(2:1)으로는 용지에 다 들지 않아, 들어가는 축척(1:1)으로 저장했습니다.', '중심선 19개와 전체 치수 6개를 넣었습니다.', '고른 간격으로 놓인 구멍·핀을 중심선 4개로 이었습니다.']);
  });

  it('566차: Letter · Tabloid는 고르면 그 크기 그대로(8.5 × 11 in · 11 × 17 in)이고, 표제란과 알림이 그 이름을 적는다. 저절로는 A 계열만 쓴다', () => {
    const got = ['Letter', 'LetterP', 'Tabloid', 'TabloidP'].map((paper) => {
      const r = savePdf(plate, { how: 'third', notes: true }, { paper });
      const frame = split(r.pdf.pages[0]!)[0];
      const words = texts(frame).map((w) => w.text);
      return [r.sheet!.paper, r.sheet!.scale, [r.pdf.pages[0]!.w, r.pdf.pages[0]!.h].map((v) => Math.round((v / 25.4) * 1000) / 1000), words[words.indexOf('Paper') + 1], projectNote(r, 'third', 1, 'mm').notes[0]];
    });
    const note = (paper: string, scale: string): string => `투영도를 PDF로 저장했습니다: 용지 ${paper} · 축척 ${scale} · 부품 1개.`;
    expect(got).toEqual([
      ['Letter', 1, [11, 8.5], 'Letter', note('Letter(279.4 × 215.9 mm)', '1:1')],
      ['LetterP', 0.5, [8.5, 11], 'Letter', note('Letter(215.9 × 279.4 mm)', '1:2')],
      ['Tabloid', 1, [17, 11], 'Tabloid', note('Tabloid(431.8 × 279.4 mm)', '1:1')],
      ['TabloidP', 1, [11, 17], 'Tabloid', note('Tabloid(279.4 × 431.8 mm)', '1:1')],
    ]);
    // Letter 가로에도 드는 너비 215 · 높이 170의 그림: 저절로는 어느 축척을 골라도 A 계열이다
    const auto = [0, 2, 1, 0.5].map((scale) => choosePaper({ paper: '', scale }, [215, 170], (s) => [215 * s, 170 * s]).paper.name);
    expect(auto.filter((n) => !/^A[0-4]$/.test(n))).toEqual([]);
  });

  it('단면도와 지금 보는 방향: 자른 윤곽은 0.7 mm로 닫아 긋고, 투상법 기호는 없다', () => {
    const { pdf, sheet, cut } = savePdf(plate, { how: 'section', notes: true, plane: { normal: [0, 1, 0], offset: 40 } });
    expect([sheet, cut?.parts]).toEqual([{ paper: 'A4', scale: 2, pages: 1 }, 1]);
    const [frame, art] = split(pdf.pages[0]!);
    // Ø8.5 + Ø14 카운터보어 둘을 지나 세 조각: 왼쪽 · 가운데 · 오른쪽
    const loops = paths(art, 'SECTION');
    expect(loops.map((m) => [spanOf(m)[1], m.at[0]!.at(-1)!.map(r4).join() === m.at[0]![0]!.map(r4).join()])).toEqual([[24, true], [24, true], [24, true]]);
    expect(loops.map((m) => spanOf(m)[0]).sort((a, b) => a - b)).toEqual([63, 71.5, 71.5]);
    expect(frame.some((m) => !isText(m) && m.curves > 0)).toBe(false);
    expect(projectNote(savePdf(plate, { how: 'view' }), 'view', 3, 'mm')).toMatchObject({ tail: '-view.pdf', notes: ['투영도를 PDF로 저장했습니다: 용지 A4(297 × 210 mm) · 축척 2:1 · 부품 3개.'] });
  });

  /** w × 128 × 8 판에 지름이 셋으로 갈리는 관통 구멍 n개를 15개씩 줄지어 */
  const grid = (wide: number, n: number): ReturnType<typeof load> => {
    const w = new FreeText();
    const holes = Array.from({ length: n }, (_, i): [number, number, ReturnType<typeof pts>] => [10 + (i % 15) * 12, 10 + Math.floor(i / 15) * 12, pts([2 + (i % 3) * 0.5, 8], [2 + (i % 3) * 0.5, 0])]);
    w.product('판', [drilled(w, [wide, 128, 8], holes)], w.context());
    return load(w);
  };
  it('용지가 자동이면 세로로 돌려 표까지 한 쪽에 — 그림이 들지 않으면 돌리지 않고 다음 쪽에', () => {
    const at = (wide: number): unknown => savePdf(grid(wide, 12), { how: 'view', ...all }, {}, [0, 0, 1]).sheet;
    expect([at(154), at(188)]).toEqual([{ paper: 'A4P', scale: 1, pages: 1 }, { paper: 'A4', scale: 1, pages: 2, later: ['holes'] }]);
  });

  it('구멍이 많아 표가 들지 않으면 다음 쪽부터: 꼬리표마다 표에 한 줄, 쪽마다 표제란', () => {
    const r = savePdf(grid(188, 150), { how: 'view', ...all }, { paper: 'A4' }, [0, 0, 1]);
    expect(r.sheet).toMatchObject({ paper: 'A4', scale: 1, pages: 3 });
    const [first, ...rest] = r.pdf.pages.map((p) => split(p));
    const tags = texts(first![1]).map((x) => x.text).filter((t) => /^[A-Z]\d+$/.test(t)).sort();
    const rows = rest.flatMap(([, art]) => texts(art).map((x) => x.text)).filter((t) => /^[A-Z]\d+$/.test(t)).sort();
    expect([tags.length, rows.join()]).toEqual([150, tags.join()]);
    expect(r.pdf.pages.map((p) => texts(split(p)[0]).map((x) => x.text).slice(0, 2))).toEqual([['Sheet', '1/3'], ['Sheet', '2/3'], ['Sheet', '3/3']]);
    const { notes } = projectNote(r, 'view', 1, 'mm');
    expect(notes).toContain('구멍 표는 그림 곁에 들 자리가 없어 다음 쪽에 적었습니다(모두 3쪽).');
  });

  it('단위: 1 in짜리는 종이에서 25.4 mm, 단위를 모르면 1을 1 mm로 보고 알린다', () => {
    const box = (unit: 'mm' | 'inch'): ReturnType<typeof load> => {
      const w = new FreeText();
      w.product('판', [extrude(w, [rect(0, 0, 4, 2)], 0, 1)], w.context(unit));
      return load(w);
    };
    const inch = savePdf(box('inch'), { how: 'view', notes: true }, { scale: 1 });
    expect(kinds(paths(split(inch.pdf.pages[0]!)[1], 'VISIBLE'))).toEqual({ '101.6×0': 2, '0×25.4': 2 });
    expect(texts(split(inch.pdf.pages[0]!)[0]).map((w) => w.text)).toContain('in');
    const d = box('mm');
    d.scene.units = 'unknown';
    const none = savePdf(d, { how: 'view', notes: true }, { scale: 10 });
    expect(kinds(paths(split(none.pdf.pages[0]!)[1], 'VISIBLE'))).toEqual({ '40×0': 2, '0×10': 2 });
    expect(texts(split(none.pdf.pages[0]!)[0]).map((w) => w.text)).toContain('-');
    expect(projectNote(none, 'view', 1, 'unknown').notes.at(-1)).toBe('단위를 모르는 파일이라 파일의 1을 1 mm로 보고 축척을 맞췄습니다.');
  });
});

describe('용지와 축척 고르기', () => {
  /** 그림의 크기에 치수 · 꼬리표가 늘 more mm를 더 쓴다 */
  const go = (size: P2, more: number, paper = '', scale = 0): string => {
    const r = choosePaper({ paper, scale }, size, (s) => [size[0] * s + more, size[1] * s + more]);
    return `${r.paper.key} ${scaleText(r.scale)} ${Number(r.shrink.toFixed(3))}`;
  };
  it('저절로: A4에서 가장 크게 드는 쪽(같으면 가로), 거기서 실물보다 줄어들 때만 A3로', () => {
    expect([go([100, 50], 40), go([50, 100], 40), go([200, 120], 40), go([140, 100], 40), go([330, 200], 40), go([30000, 5000], 40), go([0.4, 0.2], 40), go([0, 5], 0)]).toEqual(['A4 2:1 1', 'A4P 2:1 1', 'A4 1:1 1', 'A4 1:1 1', 'A3 1:1 1', 'A3 1:100 1', 'A4 500:1 1', 'A4P 50:1 1']);
  });
  it('들지 않으면: 용지를 지키고 줄이며, 글이 A0도 넘으면 통째로 줄인다', () => {
    expect([go([100, 50], 40, 'A4P', 5), go([100, 50], 40, '', 5), go([100, 50], 40, '', 100), go([100, 50], 2000, 'A4')]).toEqual(['A4P 1:1 1', 'A2 5:1 1', 'A0 10:1 1', 'A0 10:1 0.32']);
    const a0 = areaOf(PAPERS.find((p): p is Paper => p.key === 'A0')!);
    expect([a0.w, a0.h]).toEqual([1159, 799]);
  });
  it('축척의 글: 표준 축척은 그대로, 통째로 줄인 것은 유효 숫자 셋', () => {
    expect([50, 1, 0.5, 0.2, 0.05, 1e-3, 0.292, 2.92].map(scaleText)).toEqual(['50:1', '1:1', '1:2', '1:5', '1:20', '1:1000', '1:3.42', '2.92:1']);
  });
});

describe('PDF 쓰기', () => {
  const one = (draw: (p: Page) => void): PdfPage['marks'] => {
    const p = new Page(100, 50);
    draw(p);
    return readPdf(pdfFile([p], 'x')).pages[0]!.marks;
  };
  /** 곡선 위의 점 f(t)들에서 그린 길까지 가장 먼 거리와, 그 반대 */
  const apart = (seg: Seg, f: (t: number) => P2, from: number, to: number): number => {
    const [m] = one((p) => p.stroke([seg])) as [PdfPath];
    const fine = Array.from({ length: 20001 }, (_, i) => f(from + ((to - from) * i) / 20000));
    let [worst, j] = [0, 0];
    for (const p of m.at[0]!) {
      const d = (q: P2): number => Math.hypot(p[0] - q[0], p[1] - q[1]);
      while (j + 1 < fine.length && d(fine[j + 1]!) <= d(fine[j]!)) j++;
      worst = Math.max(worst, away(p, fine.slice(Math.max(0, j - 2), j + 3)));
    }
    return Math.max(worst, Math.hypot(m.at[0]!.at(-1)![0] - fine.at(-1)![0], m.at[0]!.at(-1)![1] - fine.at(-1)![1]));
  };
  it('원 · 타원 · 스플라인은 종이에서 0.01 mm 안에 든다', () => {
    const arc = (r: number, q: number, t0: number, t1: number): number => {
      const s = { kind: 'conic', c: [500, 500], u: [r, 0], v: [0, q], t0, t1 } as const satisfies Seg;
      return apart(s, (t) => onConic(s, t), t0, t1);
    };
    expect(Math.max(arc(400, 400, 0, 2 * Math.PI), arc(400, 90, 0.3, 5), arc(3, 3, 1, -2), arc(0.05, 0.05, 0, 2 * Math.PI))).toBeLessThan(0.009);
    const curve = (degree: number, knots: number[], ctrl: [number, number, number][]): number => {
      const s = { kind: 'spline', degree, knots, ctrl } as unknown as Seg;
      return apart(s, (t) => spline(degree, knots, ctrl.map(([x, y, w]) => [x * w, y * w, w]), t), knots[degree]!, knots[ctrl.length]!);
    };
    const S = Math.SQRT1_2;
    expect([
      // 유리 2차(반원), 비유리 1 · 2 · 3차, 5차, 겹친 매듭, 유리 4차
      curve(2, [0, 0, 0, 1, 1, 2, 2, 2], [[0, 0, 1], [0, 200, S], [200, 200, 1], [400, 200, S], [400, 0, 1]]),
      curve(1, [0, 0, 1, 2, 2], [[0, 0, 1], [50, 80, 1], [90, 10, 1]]),
      curve(2, [0, 0, 0, 1, 3, 3, 3], [[0, 0, 1], [50, 80, 1], [90, 10, 1], [150, 60, 1]]),
      curve(3, [0, 0, 0, 0, 1, 2, 2, 2, 2], [[0, 0, 1], [50, 80, 1], [90, 10, 1], [150, 60, 1], [200, 0, 1]]),
      curve(5, [0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1], [[0, 0, 1], [50, 280, 1], [90, -210, 1], [150, 260, 1], [200, 0, 1], [300, 30, 1]]),
      curve(4, [0, 0, 0, 0, 0, 1, 2, 2, 2, 2, 2], [[0, 0, 1], [50, 80, 3], [90, 10, 0.5], [150, 60, 1], [200, 0, 2], [260, 90, 1]]),
    ].filter((v) => v > 0.009)).toEqual([]);
  });
  it('닫힌 윤곽은 토막의 끝이 조금 벌어져 있어도 한 길로 닫는다', () => {
    const gap = 3e-4;
    const segs: Seg[] = [{ kind: 'line', a: [10, 10], b: [30, 10] }, { kind: 'conic', c: [30, 20], u: [0, -10], v: [10, 0], t0: 0, t1: Math.PI }, { kind: 'line', a: [30, 30 + gap], b: [10, 30] }, { kind: 'line', a: [10 - gap, 30], b: [10, 10 + gap] }];
    const [m] = one((p) => p.stroke(segs, true)) as [PdfPath];
    expect(m.at).toHaveLength(1);
    expect(m.at[0]!.at(-1)).toEqual(m.at[0]![0]);
    expect(m.at[0]!.reduce((n, p, i, l) => n + (i ? Math.hypot(p[0] - l[i - 1]![0], p[1] - l[i - 1]![1]) : 0), 0)).toBeCloseTo(60 + 10 * Math.PI, 1);
    // 닫지 않는 선은 떨어진 토막을 잇지 않는다
    expect((one((p) => p.stroke([segs[0]!, segs[2]!]))[0] as PdfPath).at).toHaveLength(2);
  });
  it('글: 괄호 · 역슬래시 · Ø · °, 넘치면 좁히고, 세로 글은 왼쪽으로 눕힌다', () => {
    const got = one((p) => {
      p.text('a(b)\\c Ø5 90°', [10, 20], 3);
      p.text('WWWW', [50, 20], 2, { mid: true, most: 4 });
      p.text('12', [30, 30], 2.5, { mid: true, up: true });
    }) as PdfText[];
    expect(got.map((w) => [w.text, r4(w.h), r4(w.wide), w.up])).toEqual([['a(b)\\c Ø5 90°', 3, 1, false], ['WWWW', 2, r4(4 / (textWide('WWWW') * 2)), false], ['12', 2.5, 1, true]]);
    expect(got[1]!.at.map(r4)).toEqual([48, 19]);
    expect(got[2]!.at.map(r4)).toEqual([31.25, r4(30 - textWide('12') * 1.25)]);
  });
  it('여러 쪽 · 한글 제목', () => {
    const pages = [new Page(210, 297), new Page(297, 210)];
    pages.forEach((p, i) => p.text(String(i), [5, 5], 2));
    const pdf = readPdf(pdfFile(pages, '브래킷 😀.stp'));
    expect([pdf.title, ...pdf.pages.map((p) => `${r4(p.w)} ${r4(p.h)} ${(p.marks[0] as PdfText).text}`)]).toEqual(['브래킷 😀.stp', '210 297 0', '297 210 1']);
  });
});

describe('표제란의 파일 이름', () => {
  afterEach(() => void vi.unstubAllGlobals());
  /** 글자마다 40 × 45 화소의 네모를 그리는 캔버스. fog면 읽을 때 온통 칠해져 있다(그림 읽기를 막는 브라우저) */
  const canvas = (fog = false): void => {
    let boxes: [number, number][] = [];
    const c = { width: 1, height: 1 } as Record<string, unknown> & { width: number; height: number };
    const ctx = {
      measureText: (s: string) => ({ width: [...s].length * 50, actualBoundingBoxAscent: 45 }),
      fillText: (s: string, x: number, y: number) => void (boxes = [...s].map((_, i) => [x + i * 50, y])),
      getImageData: () => {
        const data = new Uint8ClampedArray(c.width * c.height * 4);
        if (fog) data.fill(255);
        for (const [x, y] of boxes) for (let j = y - 45; j < y; j++) for (let i = x; i < x + 40; i++) data[(j * c.width + i) * 4 + 3] = 255;
        return { data, width: c.width, height: c.height };
      },
    };
    vi.stubGlobal('document', { createElement: () => Object.assign(c, { getContext: () => ctx }) });
  };
  it('아스키가 아니면 한 줄로 그려 윤곽선을 따고, 571차부터 표제란에 글로 찾을 수 있는 글자로 적는다', () => {
    expect(nameInk('plate-1.step')).toEqual({ name: 'plate-1.step' });
    canvas();
    const got = nameInk('브래킷');
    expect([got.name, got.ink!.map((l) => [l.s, l.lines.length, r4(l.wide)])]).toEqual(['브래킷', [...'브래킷'].map((s) => [s, 1, r4(50 / 45)])]);
    const box = got.ink!.map((x) => x.lines[0]!).map((l) => [Math.min(...l.map((p) => p[0])), Math.min(...l.map((p) => p[1])), Math.max(...l.map((p) => p[0])), Math.max(...l.map((p) => p[1]))].map((v) => Math.round(v * 45)));
    expect(box.sort((a, b) => a[0]! - b[0]!)).toEqual([[0, 0, 40, 45], [0, 0, 40, 45], [0, 0, 40, 45]]);
    const { pdf } = savePdf(plate, { how: 'view' }, got);
    const [frame] = split(pdf.pages[0]!);
    expect(frame.filter((m): m is PdfPath => !isText(m) && m.fill)).toEqual([]);
    const { text, h, at, ink } = texts(frame).find((w) => w.drawn)!;
    const pts = ink!.flatMap((x) => x.at.flat());
    expect([text, r4(h), [0, 1].map((k) => Math.round((Math.max(...pts.map((p) => p[k]!)) - at[k]!) * 10) / 10)]).toEqual(['브래킷', 2.5, [7.8, 2.5]]);
    expect(texts(frame).some((w) => w.text.includes('?'))).toBe(false);
    expect(pdf.title).toBe('브래킷');
  });
  it('긴 이름은 가운데를 줄이고, 그림을 읽지 못하면 글자의 번호로 적는다', () => {
    const wide = (s: string): number => [...s].length;
    expect(shorten(`${'가'.repeat(60)}-번호-0123.step`, wide, '…')).toBe(`${'가'.repeat(27)}…번호-0123.step`);
    canvas(true);
    expect(nameInk('판 1.stp')).toEqual({ name: '<D310> 1.stp', coded: true });
    vi.unstubAllGlobals();
    expect(nameInk('é.stp')).toEqual({ name: '<E9>.stp', coded: true });
    // 571차: 번호로 적었으면 알림이 말한다
    const said = projectNote(savePdf(plate, { how: 'view' }, nameInk('é.stp')), 'view', 1, 'mm').notes;
    expect(said).toContain('파일 이름의 글자를 브라우저가 그리지 못해, 표제란에는 유니코드 번호로 적었습니다.');
  });
});
