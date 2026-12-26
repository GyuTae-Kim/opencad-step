/**
 * 590차: 부품 도면 한 벌 — 조립에서 저장한 PDF를 되읽어, 부품표의 줄 · 링크 · 책갈피와 쪽마다의 그림이 맞는지. 그림은 그 부품만 든 파일의 투영도 PDF와 견준다
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
// 캔버스가 없는 Node에서는 종이의 글이 영어다: 그 사전
import '../site/i18n.mjs';
import { kindRows } from '../src/app/bom';
import { DEFAULT_DISPLAY, Fmt } from '../src/app/display';
import type { StepDoc } from '../src/app/doc';
import { roomFor } from '../src/app/closeup';
import { squared } from '../src/app/partdraw';
import { sheetAsk } from '../src/app/pdfdlg';
import { drawProjection } from '../src/app/projectpdf';
import { projectRequest } from '../src/app/projectrun';
import { makeSet, type SetFile, type SetKind, type SetOptions, titleOf } from '../src/app/setjob';
import { load, Moved } from './centercheck';
import { isText, type PdfPage, readPdf } from './pdfread';
import { desk, installWorkers, waysOf } from './setcheck';
import { foldSheet, rectangle } from './sheetText';
import { extrude, rect, type Seg } from './solids';
import { type P3, StepText } from './stepText';

const hole = (x: number, y: number, r: number): Seg[] => [{ p: [x - r, y], arc: [x, y, false] }, { p: [x + r, y], arc: [x, y, false] }];
const plate = (w: StepText): number => extrude(w, [rect(0, 0, 60, 40), hole(15, 12, 4), hole(45, 25, 6)], 0, 10);
/** 비스듬한 자세: 셋째 축 둘레 25°, 첫째 축 둘레 40° */
const [c, s, e, f] = [Math.cos(0.436), Math.sin(0.436), Math.cos(0.7), Math.sin(0.7)];
const TILT: P3[] = [[c, -s, 0], [s * e, c * e, -f], [s * f, c * f, e]];

/** 표제란 위의 것만(테두리와 표제란 · 눈금은 뺀다) */
const body = (p: PdfPage): PdfPage['marks'] => p.marks.filter((m) => (isText(m) ? m.at[1] : m.at.flat().reduce((n, q) => Math.min(n, q[1]), Infinity)) > 22.5);
const strip = (p: PdfPage): string[] => p.marks.filter(isText).filter((m) => m.at[1] < 22.5).map((m) => m.text);

describe('590차 부품 도면 한 벌', () => {
  let d: StepDoc;
  let kinds: () => SetKind[];
  const make = (list: SetKind[], o: Partial<SetOptions> = {}, tell: (done: number) => void = () => {}): Promise<SetFile | null> => makeSet(d, new Fmt('mm', DEFAULT_DISPLAY, 'en-US'), list, { how: 'third', file: 'pdf', paper: '', flat: true, all: true, ...o }, null, tell).done;

  beforeAll(async () => {
    await installWorkers();
    // 돌려 놓은 구멍 판 셋(하나는 거울), 비스듬히 그린 같은 꼴, 판금, 형상이 없는 부품
    const w = new Moved();
    const mm = w.context('mm');
    const asm = w.product('asm', [w.ax2([0, 0, 0])], mm, 'SHAPE_REPRESENTATION');
    const flat = w.product('Plate', [plate(w)], mm);
    w.textProperty(flat.pd, 'material property', 'material name', 'SUS304', mm);
    w.density(flat.pd, 8000, mm);
    w.m = TILT;
    w.o = [300, -20, 70];
    const items = [plate(w)];
    [w.m, w.o] = [[[1, 0, 0], [0, 1, 0], [0, 0, 1]], [0, 0, 0]];
    const tilted = w.product('Tilted', items, mm);
    const sheet = w.product('Sheet', [foldSheet(w, { ring: rectangle(100, 50), bends: [{ edge: 1, at: 0, wide: 50, r: 2, angle: Math.PI / 2, up: true, panel: { ring: rectangle(50, 30) } }] }, 2)], mm);
    w.place(asm, flat, w.ax2([10, 20, 30], [0, 1, 0], [0.6, 0, 0.8]), 'a');
    w.place(asm, flat, w.ax2([0, 200, 0]), 'b');
    w.place(asm, tilted, w.ax2([0, 0, 0]), 'c');
    w.place(asm, sheet, w.ax2([0, 0, 400], [1, 0, 0], [0, 1, 0]), 'd');
    w.place(asm, w.product('Empty', [], mm, 'SHAPE_REPRESENTATION'), w.ax2([0, 0, 0]), 'e');
    const cto = w.add('CARTESIAN_TRANSFORMATION_OPERATOR_3D', `'','',$,#${w.dir([1, 0, 0])},#${w.dir([0, -1, 0])},#${w.pt([500, 0, 0])},1.,#${w.dir([0, 0, 1])}`);
    const use = w.add('NEXT_ASSEMBLY_USAGE_OCCURRENCE', `'m','m','',#${asm.pd},#${flat.pd},$`);
    w.add('CONTEXT_DEPENDENT_SHAPE_REPRESENTATION', `#${w.raw(`(REPRESENTATION_RELATIONSHIP('','',#${flat.rep},#${asm.rep}) REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION(#${cto}) SHAPE_REPRESENTATION_RELATIONSHIP())`)},#${w.add('PRODUCT_DEFINITION_SHAPE', `'','',#${use}`)}`);
    d = { ...load(w), name: 'asm.step', density: null } as unknown as StepDoc;
    kinds = () => kindRows(d).map((row) => ({ row, title: titleOf(row), on: row.places.length > 0 }));
  });
  beforeEach(() => {
    [desk.asked, desk.trouble] = [0, null];
  });
  afterAll(() => void vi.unstubAllGlobals());

  it('부품표의 줄마다 그 부품의 쪽으로 가고, 그림 · 치수 · 구멍 표는 그 부품만 든 파일의 투영도와 같으며 등각 그림이 빈 데 더해진다', async () => {
    const file = (await make(kinds()))!;
    const pdf = readPdf(file.text as string);
    const { links, marks } = waysOf(pdf);
    const cover = pdf.pages[0]!.marks.filter(isText);
    const rows = links.map(({ box, to }) => [cover.filter((m) => m.at[1] > box[1]! && m.at[1] < box[3]!).map((m) => m.text).join(' '), to]);
    // 손셈: 질량은 22,366 mm³ × 8 g/cm³ = 178.93 g(여기서는 삼각형의 부피라 ~. 601차까지 179.119, 모서리를 곱게 나눈 602차부터 178.988), 돌린 각은 arccos((cos 0.436 + cos 0.436 cos 0.7 + cos 0.7 − 1) ÷ 2) = 46.977°
    expect([pdf.pages.length, rows, marks.slice(1), cover.some((m) => m.text === 'Empty'), desk.live]).toEqual([
      5,
      [['1 Plate Mirror-image pieces included in the quantity: 1. SUS304 ~178.988 g 3 2', 1], ['2 Tilted Drawn turned 46.977° from the part axes. 1 3', 2], ['3 Sheet 1 4', 3]],
      [{ title: '1 Plate', to: 1 }, { title: '2 Tilted', to: 2 }, { title: '3 Sheet', to: 3 }],
      true,
      0,
    ]);
    // 따로 연 부품 하나
    const w = new StepText();
    w.product('Plate', [plate(w)], w.context('mm'));
    const own = load(w);
    const alone = readPdf(drawProjection(structuredClone({ ...projectRequest(own, own.scene.meshes, null, { how: 'third', notes: true, holes: DEFAULT_DISPLAY, sheet: sheetAsk({ paper: '', scale: 0 }, 'x') }), surfaces: null })).text!).pages[0]!;
    const [mine, want] = [body(pdf.pages[1]!), body(alone)];
    expect([mine.slice(0, want.length), mine.length > want.length, strip(pdf.pages[1]!).filter((t) => ['1', '3', 'Plate', '2/5', 'asm.step'].includes(t)).sort()]).toEqual([want, true, ['1', '2/5', '3', 'Plate', 'asm.step']]);
  });

  it('제 좌표축이 비스듬한 부품은 면이 그림과 나란하게 돌려 크기가 그대로 읽히고, 곧은 부품은 돌리지 않는다. 판금은 전개도가 이어진다', async () => {
    const pdf = readPdf((await make(kinds()))!.text as string);
    const texts = (i: number): string[] => body(pdf.pages[i]!).filter(isText).map((m) => m.text);
    const ask = (i: number): ReturnType<typeof squared> => squared(projectRequest(d, [d.scene.meshes[i]!], null, 'third'));
    const flat = pdf.pages[4]!.marks.filter(isText).map((m) => m.text);
    // 펼친 길이 100 + 30 + π/2 × (2 + 0.4468 × 2)
    expect([['60', '40', '10'].filter((t) => !texts(2).includes(t)), texts(2).includes('B1'), ask(1), ask(2)!.deg > 40, ['134.545 mm', '50 mm', '3'].filter((t) => !flat.includes(t))]).toEqual([[], true, null, true, []]);
  });

  it('하나가 실패하거나 워커가 죽어도 나머지는 그리고 까닭을 부품표에 적는다. 멈추면 그때까지의 것만, 그만두면 아무것도', async () => {
    const said = (r: SetFile | null): unknown[] => {
      if (!r?.text) return [r && r.notes[0]];
      const pages = readPdf(r.text as string).pages;
      return [pages.length, pages[0]!.marks.filter(isText).map((m) => m.text).filter((t) => /boom|died/.test(t)).length, r.notes.slice(1)];
    };
    const small = kinds().map((k) => ({ ...k, on: k.on && k.title !== 'Sheet' }));
    desk.trouble = (n) => (n === 1 ? 'boom' : null);
    const threw = said(await make(small));
    [desk.asked, desk.trouble] = [0, (n) => (n === 1 ? 'crash' : null)];
    const died = said(await make(small));
    [desk.asked, desk.trouble] = [0, null];
    let job: ReturnType<typeof makeSet> | null = null;
    const run = (at: number, how: 'stop' | 'cancel'): Promise<SetFile | null> => (job = makeSet(d, new Fmt(), small, { how: 'first', file: 'pdf', paper: '', flat: false, all: false }, null, (n) => void (n === at && job?.[how]()))).done;
    const lost = [2, 1, ['그리지 못한 부품 1종은 부품표에 까닭을 적었습니다(번호 1).', '좌표축이 면과 비스듬한 부품 1종은 면이 그림과 나란하게 돌려 그렸습니다.']];
    // 부품표와 그린 부품 하나. 제1각법의 구멍 표도 그림 곁의 빈 네모에 든다(594차 — 전에는 표만 든 쪽이 하나 더 있었다)
    expect([threw, died, said(await run(1, 'stop')), await run(1, 'cancel'), desk.live]).toEqual([lost, lost, [2, 0, ['멈춰서 부품 1종은 그리지 않았습니다.']], null, 0]);
  });

  it('남은 시간은 1.5초 넘게 그린 뒤부터 잰 빠르기로 말한다', async () => {
    const heard = async (step: number): Promise<(number | null)[]> => {
      let now = 0;
      const clock = vi.spyOn(performance, 'now').mockImplementation(() => (now += step));
      const out: (number | null)[] = [];
      try {
        await makeSet(d, new Fmt(), kinds(), { how: 'third', file: 'dxf', paper: '', flat: false, all: true }, null, (_, __, left) => void out.push(left)).done;
      } finally {
        clock.mockRestore();
      }
      return out;
    };
    const [fast, slow] = [await heard(0), await heard(2000)];
    // 느릴 때: 처음에는 모르고, 그린 뒤에는 줄어들며, 다 그리면 0
    const told = slow.filter((v) => v !== null);
    expect([fast.slice(0, -1).every((v) => v === null), slow[0], told.length > 2, told.at(-1), told.slice(0, -1).every((v) => v > 0)]).toEqual([true, null, true, 0, true]);
  });

  it('DXF로는 부품마다 하나와 전개도, 부품표 CSV를 ZIP에 담는다', async () => {
    const r = (await make(kinds(), { file: 'dxf' }))!;
    const zip = new TextDecoder('latin1').decode(await (r.text as Blob).arrayBuffer());
    expect([[...zip.matchAll(/PK\x01\x02[^]{42}([\w. -]+?\.(?:dxf|csv))/g)].map((m) => m[1]), r.tail]).toEqual([['parts.csv', '1_Plate_x3.dxf', '2_Tilted.dxf', '3_Sheet.dxf', '3_Sheet_flat.dxf'], '-part-drawings.zip']);
  });

  it('고른 밀도로 셈한 질량은 부품표가 그렇다고 말하고, 켠 부품만 적으면 뺀 종류의 수를 적는다', async () => {
    d.density = 1000;
    const only = kinds().map((k) => ({ ...k, on: k.title === 'Tilted' }));
    d.density = null;
    const said = readPdf((await make(only, { all: false }))!.text as string).pages[0]!.marks.filter(isText).map((m) => m.text);
    // 60 × 40 × 10 − π (4² + 6²) × 10 mm³ → 22.366 g
    expect([said.some((t) => t.includes('density')), said.filter((t) => /^~?[\d.]+ g$/.test(t)).map((t) => Math.round(Number(t.replace(/[^\d.]/g, '')))), said.some((t) => /not in this table: 3/.test(t))]).toEqual([true, [22], true]);
  });

  it('등각 그림의 자리는 이미 그린 것과 5 mm 떨어진 가장 큰 데이고, 18 mm보다 작아지면 두지 않는다', () => {
    const area = { x: 0, y: 0, w: 200, h: 100 };
    const seat = roomFor(area, [[0, 0, 120, 100]], [100, 50], 1)!;
    expect([seat.k > 0.7 && seat.k <= 0.75, seat.at[0] - 50 * seat.k >= 125 - 1e-9, roomFor(area, [[0, 0, 185, 100]], [100, 50], 1), roomFor(area, [], [10, 10], 1)!.k]).toEqual([true, true, null, 1]);
  });
});
