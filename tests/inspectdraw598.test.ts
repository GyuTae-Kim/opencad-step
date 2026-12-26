/**
 * 598차: 파일에서 검사할 것을 읽고(src/pmi.ts spec · partread.ts · inspectfind.ts) 도면에 번호를 붙이는 것(balloon.ts), PDF에 그림을 넣는 것(pdf.ts), 용지에 꼭 맞게 놓은 상세 그림의 앞 값(projectdxf.ts).
 * 답은 부품을 지은 수에서 손으로 적었다. 판정과 번호의 셈은 tests/inspect598.test.ts
 */
import { describe, expect, it } from 'vitest';
import { seatBalls } from '../src/app/balloon';
import { drawPart } from '../src/app/partdraw';
import { areaOf, PAPERS } from '../src/app/paper';
import { ascii85, Page, pdfFile, textWide } from '../src/app/pdf';
import { sheetAsk } from '../src/app/pdfdlg';
import { write } from './comparecheck';
import { panel, shaft } from './facecheck';
import { type Bore, drilled } from './holeText';
import { marked, opened, sheetOf } from './inspectcheck';
import { isText, type PdfText, readPdf } from './pdfread';
import { askFor, bytesOf, revised } from './revisecheck';
import { pts } from './solids';
import { type Mark, part, type Pen } from './speccheck';

const P = panel({ size: [120, 80, 14], corner: [0, 0, 0, 0], bores: [{ id: 'a', at: [20, 20], r: 4 }, { id: 'b', at: [100, 60], r: 4 }, { id: 'c', at: [60, 40], r: 9, deep: 8 }] });
const MARKS: Mark[] = [
  { type: 'DIMENSIONAL_SIZE', name: 'diameter', at: ['구멍 a', '구멍 b'], value: 8, tol: [0, 0.1] },
  { type: 'DIMENSIONAL_SIZE', name: 'diameter', at: ['구멍 c.0'], value: 18, fit: 'H7' },
  { type: 'DIMENSIONAL_LOCATION', name: 'linear distance', at: ['왼쪽', '오른쪽'], value: 120, limits: [119.9, 120.2] },
  { type: 'DIMENSIONAL_LOCATION', name: 'height', at: ['바닥', '위'], value: 14, note: 'theoretical' },
  { type: 'POSITION_TOLERANCE', at: ['구멍 a', '구멍 b'], value: 0.2, datums: ['A', 'B'], mod: 'MAXIMUM_MATERIAL_REQUIREMENT' },
  { type: 'datum', at: ['바닥'], letter: 'A' },
  { type: 'datum', at: ['왼쪽'], letter: 'B' },
];
const file = (marks: Mark[], pen: Pen = {}, t = P): string => write({ name: 'Main', kids: [part('Plate', t, { marks }, undefined, pen)] });

describe('598차 파일에서 검사할 것 읽기', () => {
  it('PMI의 치수와 기하 공차를 한계로 읽고, 같은 구멍의 크기와 잇고, 구멍과 전체 치수를 도면의 값으로 더한다', () => {
    const o = opened(file(MARKS));
    const by = (g: string[]): unknown[] => o.items.filter((x) => g.includes(x.group)).map((x) => [x.code.replace(/^pmi\.|@\d+$/g, ''), `${x.sign}${x.nominal}`, x.count, x.tol, ...(x.mods ? [x.mods, x.datums, x.size?.code === o.items[0]!.code, x.size?.inner] : [])]);
    expect(by(['dim', 'geo'])).toEqual([
      ['DIMENSIONAL_SIZE', 'Ø8', 2, { low: '0', high: '0.1' }], ['DIMENSIONAL_SIZE', 'Ø18', 1, { fit: 'H7' }],
      ['DIMENSIONAL_LOCATION', '120', 1, { min: '119.9', max: '120.2' }], ['DIMENSIONAL_LOCATION', '14', 1, { ref: 'basic' }],
      ['POSITION_TOLERANCE', '0.2', 2, { max: '0.2' }, 'Ⓜ', 'A|B', true, true],
    ]);
    // 꼬리표와 자리는 도면의 구멍 표의 것이다(왼쪽 아래에서)
    expect(o.items.filter((x) => x.group === 'hole').map((x) => `${x.what} ${x.name} ${x.nominal}`)).toEqual(['구멍 지름 A1, A2 8', '구멍 가로 자리 A1 100', '구멍 세로 자리 A1 60', '구멍 가로 자리 A2 20', '구멍 세로 자리 A2 20', '구멍 지름 B1 18', '구멍 깊이 B1 8', '구멍 가로 자리 B1 60', '구멍 세로 자리 B1 40']);
    expect([o.items.filter((x) => x.group === 'size').map((x) => x.nominal), o.stray]).toEqual([['120', '80', '14'], 0]);
    // ── 번호를 붙인 도면: 자리가 있는 번호가 모두 한 번씩, 용지의 자리 안에, 서로 겹치지 않게 ──
    const s = sheetOf(o.items);
    const drawn = marked(o, s);
    const paper = PAPERS.find((p) => p.key === drawn.sheet!.paper)!;
    const page = new Page(paper.w, paper.h);
    page.put(drawn.pages[0]!);
    const texts = readPdf(pdfFile([page], 'x')).pages[0]!.marks.filter(isText);
    const balls = texts.filter((q) => Math.abs(q.h - 2.3) < 1e-3).map((q) => ({ no: q.text, c: [q.at[0] + (textWide(q.text) * q.h * q.wide) / 2, q.at[1] + q.h / 2] as const }));
    expect(balls.map((b) => Number(b.no)).sort((a, b) => a - b)).toEqual(s.rows.map((r) => Number(r.no)));
    const a = areaOf(paper);
    const off = balls.filter(({ c }) => c[0] < a.x - 2 || c[1] < a.y - 2 || c[0] > a.x + a.w + 2 || c[1] > a.y + a.h + 2);
    const over = balls.flatMap((b, i) => balls.slice(i + 1).filter((q) => Math.hypot(q.c[0] - b.c[0], q.c[1] - b.c[1]) < 4.59).map((q) => `${b.no} ${q.no}`));
    // 글에 닿지도 않는다(가로로 적은 글만)
    const near = (q: PdfText, [x, y]: readonly [number, number]): number => Math.hypot(Math.max(q.at[0] - x, 0, x - q.at[0] - textWide(q.text) * q.h * q.wide), Math.max(q.at[1] - y, 0, y - q.at[1] - q.h));
    const touch = balls.flatMap((b) => texts.filter((q) => Math.abs(q.h - 2.3) > 1e-3 && !q.up && !q.turn && near(q, b.c) < 2.25).map((q) => `${b.no} ${q.text}`));
    expect([off, over, touch]).toEqual([[], [], []]);
  });

  it('치수의 단위는 파일과 달라도 그대로 두고 허용차를 그 단위로 적으며, 축은 바깥으로 보고, 부품이 여럿이면 어느 부품의 것인지 모르는 PMI를 뺀다', () => {
    const inch = opened(file(MARKS.slice(0, 1), { unit: 'inch' }));
    expect(inch.items.filter((x) => x.group !== 'hole').map((x) => [x.unit, x.nominal, x.tol?.high])).toEqual([['in', '0.31496063', '0.003937008'], ['mm', '120', undefined], ['mm', '80', undefined], ['mm', '14', undefined]]);
    const rod = opened(file([{ type: 'DIMENSIONAL_SIZE', name: 'diameter', at: ['몸0'], value: 20, tol: [-0.1, 0] }, { type: 'STRAIGHTNESS_TOLERANCE', at: ['몸0'], value: 0.05, mod: 'MAXIMUM_MATERIAL_REQUIREMENT' }], {}, shaft({ steps: [[10, 30], [6, 50]] })));
    expect(rod.items.filter((x) => x.group === 'geo').map((x) => [x.size?.inner, x.marks[0] && 'shaft' in x.marks[0]])).toEqual([[false, true]]);
    const two = write({ name: 'Main', kids: [part('Plate', P, { marks: [{ type: 'DIMENSIONAL_SIZE', name: 'length', at: [], value: 5 }] }), part('Rod', shaft({ steps: [[10, 30]] }))] });
    expect([1, 2].map((no) => { const o = opened(two, no); return [o.items.some((x) => x.group === 'dim'), o.stray]; })).toEqual([[false, 1], [false, 1]]);
  });
});

describe('598차 PDF', () => {
  it('그림은 PDF의 개체 하나로 담기고, 아스키로 적은 것을 되풀면 같은 바이트다', () => {
    const jpeg = Uint8Array.from([0xff, 0xd8, 0, 0, 0, 0, 1, 2, 3, 250, 251, 252, 253, 0xff, 0xd9]);
    const back = (s: string): number[] => {
      const out: number[] = [];
      for (const g of s.replace(/~>$|\s/g, '').match(/z|[^z]{1,5}/g)!) {
        if (g === 'z') { out.push(0, 0, 0, 0); continue; }
        const v = [...g.padEnd(5, 'u')].reduce((n, c) => n * 85 + c.charCodeAt(0) - 33, 0);
        out.push(...[24, 16, 8, 0].map((k) => Math.floor(v / 2 ** k) % 256).slice(0, g.length - 1));
      }
      return out;
    };
    expect(back(ascii85(jpeg))).toEqual([...jpeg]);
    const page = new Page(210, 297);
    page.picture(0, [20, 30], 100, 50);
    const text = pdfFile([page], 'x', undefined, { links: [], marks: [{ title: 'a', to: 0 }] }, [{ jpeg, w: 3, h: 2 }]);
    const no = /\/XObject << \/Im0 (\d+) 0 R >>/.exec(text)![1]!;
    const at = Number(text.slice(Number(/startxref\n(\d+)/.exec(text)![1])).split('\n')[2 + Number(no)]!.slice(0, 10));
    const body = text.slice(at, text.indexOf('\nendstream', at));
    expect([body.startsWith(`${no} 0 obj\n<< /Type /XObject /Subtype /Image /Width 3 /Height 2 `), back(body.slice(body.indexOf('stream\n') + 7)), Number(/\/Length (\d+)/.exec(body)![1]) === body.length - body.indexOf('stream\n') - 7]).toEqual([true, [...jpeg], true]);
  });

  it('번호는 글과 다른 번호를 비켜 놓고, 빈 데가 없어도 빼지 않는다', () => {
    const room = [0, 0, 60, 40] as const;
    const word = [12, 12, 30, 28];
    const hit = (b: readonly number[]): boolean => b[0]! < word[2]! && b[2]! > word[0]! && b[1]! < word[3]! && b[3]! > word[1]!;
    const pins = [{ at: [10, 20] as [number, number], r: 3, texts: ['1', '2'] }, { at: [10, 20] as [number, number], texts: ['3'] }];
    const lay = (written: (b: readonly number[]) => boolean): [number, boolean][] => seatBalls(pins, { room, drawn: () => false, written, through: () => false }, 2).map((b) => [b.balls.length, b.balls.some(({ c }) => written([c[0] - 2, c[1] - 2, c[0] + 2, c[1] + 2]))]);
    expect([lay(hit), lay(() => true).map(([n]) => n)]).toEqual([[[2, false], [1, false]], [2, 1]]);
  });

  it('상세 그림의 앞 값까지 용지에 꼭 맞게 놓은 도면은 그림이 용지의 자리 밖으로 밀리지 않는다', async () => {
    const [W, D, T] = [143.11, 109.21, 12.12];
    const flat = (x: number, y: number, deep: number): Bore => [x, y, pts([6.88, T], [6.88, T - deep], [0, T - deep])];
    const step = (x: number, y: number): Bore => [x, y, pts([6.12, T], [6.12, T - 4.69], [3.6, T - 4.69], [3.6, 0])];
    const make = (deep: number) => (w: Parameters<typeof drilled>[0]): number[] => [drilled(w, [W, D, T], [flat(92.44, 52.8, deep), step(22.66, 50.19), flat(106.75, 83.92, 5.31), step(82.3, 26.82)])];
    const { d, rev, rows } = await revised(bytesOf([{ name: 'P', make: make(5.31) }]), bytesOf([{ name: 'P', make: make(3.98) }]));
    const x = drawPart(askFor(d, rev, rows[0]!, { how: 'first', sheet: sheetAsk({ paper: '', scale: 0 }, 'x') }) as never, null, undefined, null);
    const paper = PAPERS.find((p) => p.key === x.sheet!.paper)!;
    const page = new Page(paper.w, paper.h);
    page.put(x.pages[0]!);
    const a = areaOf(paper);
    const texts = readPdf(pdfFile([page], 'x')).pages[0]!.marks.filter(isText);
    expect([texts.some((q) => q.text === '3.98 (was 5.31)'), texts.filter((q) => q.at[1] + (q.up ? 0 : q.h) > a.y + a.h + 0.01 || q.at[1] < a.y - 0.01).map((q) => q.text)]).toEqual([true, []]);
  });
});
