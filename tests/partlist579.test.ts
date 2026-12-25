/**
 * 579차: 투영도의 부품표 — 켜지 않은 도면이 그대로인지, PDF의 쪽, 이름의 줄과 글자(부품 번호는 partsheet579.test.ts). 구멍이 읽히지 않게 촘촘한 도면의 꼬리표도 여기서 본다. 합성 STEP이다(실제 CAD 파일 아님)
 */
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { DEFAULT_DISPLAY } from '../src/app/display';
import { holeSheet } from '../src/app/holesheet';
import type { Letter } from '../src/app/paper';
import { nameLines } from '../src/app/partnames';
import type { ProjectDone } from '../src/app/projectdxf';
import { projectionPdf } from '../src/app/projectpdf';
import { projectNote, projectRequest } from '../src/app/projectrun';
import { camera, type Loaded, save } from './centercheck';
import { asked, assemble, BOX, type Item, listOf } from './partcheck';
import { savePdf, split } from './pdfcheck';
import { isText, type PdfPage, readPdf } from './pdfread';

type What = Exclude<Parameters<typeof save>[1], string>;
const box = assemble(BOX);
const what = (d: Loaded, more: Partial<What> = {}): What => ({ how: 'third', notes: true, holes: DEFAULT_DISPLAY, parts: asked(d), ...more });
const texts = (p: PdfPage): string[] => split(p)[1].filter(isText).map((m) => m.text);
const NOTE: ProjectDone = { text: 'x', size: [1, 1], lines: [1, 0, 0], holes: [64, 0, 0], fair: { n: 0, sag: 0 }, bent: { n: 0, sag: 0 } };

describe('579차 부품표', () => {
  it('고르지 않거나 그린 부품이 하나뿐이면 578차와 바이트까지 같다', () => {
    const sha = (t: string | null): string => createHash('sha256').update(t!).digest('hex').slice(0, 12);
    const cuts = [{ name: 'A', normal: [0, -1, 0], offset: -30 }];
    const [off, cut, view] = [{}, { cuts }, { how: 'view' as const, notes: false }].map((x) => what(box, { ...x, parts: undefined })) as [What, What, What];
    // 578차 소스로 저장한 파일의 값
    expect([save(box, off), savePdf(box, off), save(box, cut), savePdf(box, view)].map((r) => sha(r.text))).toEqual(['d56793fceb76', '467929983c0b', 'd2a866c25393', '7d33399b3ca4']);
    const [shaft] = box.products[0]!.children.slice(-3);
    const alone = box.scene.meshes.filter((m) => shaft!.meshIds.includes(m.id));
    const one = what(box, { parts: asked(box, (id) => shaft!.meshIds.includes(id)) });
    expect(one.parts!.list.map((x) => x.name)).toEqual(['Shaft']);
    expect(save(box, one, undefined, alone).text).toBe(save(box, { ...one, parts: undefined }, undefined, alone).text);
  });

  it('PDF: 표는 그림 곁이나 사이의 빈 네모에(594차), 들지 않으면 다음 쪽에. 부품표와 구멍 표가 함께 가면 한 쪽에 적는다', () => {
    const near = savePdf(box, what(box, { how: 'first' }), { paper: 'A4' });
    expect([near.sheet!.later, near.pdf.pages.length, near.sheet!.scale]).toEqual([undefined, 1, 1]);
    expect(texts(near.pdf.pages[0]!)).toEqual(expect.arrayContaining(['Parts list', '* Not visible in these views', '6*', 'Pin', 'Hole table (mm)']));
    // 구멍 열일곱이 모두 다른 두꺼운 판과, 이름이 두 줄인 부품 넷
    const full = assemble([
      { name: 'Plate', lumps: [{ box: [0, 0, 150, 60], z: [0, 50], holes: Array.from({ length: 17 }, (_, i) => [8 + 8.375 * i, i % 2 ? 48 : 12, 1 + i / 8] as [number, number, number]) }], at: [[[0, 0, 0]]] },
      ...Array.from({ length: 4 }, (_, i): Item => ({ name: `Block number ${i + 1}, painted grey on the outside only`, lumps: [{ box: [0, 0, 6, 6], z: [0, 3 + i / 4] }], at: [[[5 + 33.5 * i, 27, 50]]] })),
    ]);
    const r = savePdf(full, what(full, { how: 'first' }), { paper: 'A4' });
    expect([r.sheet!.later, r.pdf.pages.length]).toEqual([['parts', 'holes'], 2]);
    expect(texts(r.pdf.pages[1]!)).toEqual(expect.arrayContaining(['Parts list', 'Plate', 'Hole table (mm)']));
    // 번호와 채운 점은 그림이 있는 쪽에
    expect(texts(r.pdf.pages[0]!)).toEqual(expect.arrayContaining(['1', '2', '3', '4', '5']));
    expect(split(r.pdf.pages[0]!)[1].filter((m) => !isText(m) && m.fill).some((m) => !isText(m) && m.at.length === 5 && m.at.every((x) => x.length >= 24))).toBe(true);
    // 넓은 용지에서는 한 쪽에 모두
    const wide = savePdf(box, what(box), { paper: 'A2' });
    expect([wide.sheet!.later, wide.pdf.pages.length, texts(wide.pdf.pages[0]!).includes('Parts list')]).toEqual([undefined, 1, true]);
  });

  it('이름: 긴 것은 자르지 않고 줄을 나누고, 같은 이름은 제품 번호로 가르고, 우리말은 DXF에 글꼴과 함께 · PDF에 찾을 수 있는 글자로', () => {
    expect(nameLines('Very long part name that goes on and on, revision B/0123456789').map((l) => l.text)).toEqual(['Very long part name that goes on', 'and on, revision B/0123456789']);
    expect([nameLines('덮개 — 6061'), nameLines('X'.repeat(40)).map((l) => l.text.length)]).toEqual([[{ text: '덮개 — 6061', wide: 11 - 1 + 0, face: true }], [32, 8]]);
    const d = assemble(['덮개', '100%% \\ ^', 'Plate'].map((name, i): Item => ({ name, lumps: [{ box: [0, 0, 18, 16 + i], z: [0, 9 + i] }], at: [[[i * 26, 0, 0]]] })));
    const r = save(d, what(d));
    expect(listOf(r.dxf)).toEqual(['1 \\U+B36E\\U+AC1C 1', '2 100%%%%%% \\U+005C \\U+005E 1', '3 Plate 1']);
    expect([...r.dxf.tables.get('STYLE')!.keys()]).toEqual(['Standard', 'PART_NAMES']);
    expect(r.raw).toMatch(/PART_NAMES[^]*?\r\n {2}3\r\nmalgun\.ttf\r\n/);
    // 화면 쪽이 딴 글자의 윤곽선을 받으면 그 글자로(시험에는 캔버스가 없어 네모로 준다)
    const ink = (s: string): Letter => ({ s, wide: 1.4, lines: [[[0, 0], [1, 0], [1, 1], [0, 1]]] });
    const req = projectRequest(d, d.scene.meshes, camera([0, -1, 0]), what(d));
    const sheet = { paper: 'A3', scale: 0, name: 'a.step', date: '2026-12-25' };
    const pdf = readPdf(projectionPdf({ ...req, items: { ...req.items!, inks: { 덮: ink('덮'), 개: ink('개') } }, surfaces: null }, sheet).text!);
    expect(texts(pdf.pages[0]!)).toEqual(expect.arrayContaining(['덮개', '100%% \\ ^', 'Plate']));
  });

  it('구멍이 읽히지 않게 촘촘하면 꼬리표를 놓은 그대로 두고 그 수를 말한다', () => {
    // 간격 1.2 mm(용지)에 8 × 8: 꼬리표를 작게 해도 구멍 사이에 들지 않는다
    const spots = Array.from({ length: 64 }, (_, k) => ({ tag: `A${k + 1}`, row: {} as never, at: [1 + 1.2 * (k % 8), 1 + 1.2 * Math.floor(k / 8)] as [number, number], r: 0.45 }));
    const put = (limit?: number) => holeSheet({ views: [{ name: '', box: [0, 0, 10.4, 10.4], spots }] }, [], [], 1, [], limit);
    const [all, given] = [put(), put(0)];
    expect([all.left, given.words.length, given.left! > 0]).toEqual([undefined, 65, true]);
    // 다시 놓은 쪽이 덜 지난다. 놓은 그대로여도 지시선마다 제 구멍의 테두리에서 시작하고 화살촉이 있다
    expect(given.lines.length % 3).toBe(0);
    expect(projectNote({ ...NOTE, crowded: given.left! }, 'view', 1, 'mm').notes.join(' ')).toContain(`구멍이 너무 촘촘해 꼬리표 ${given.left}개는 지시선이 다른 구멍을 지납니다.`);
  });
});
