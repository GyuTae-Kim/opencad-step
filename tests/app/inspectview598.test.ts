// @vitest-environment jsdom
/**
 * 598차: 제품 탭의 「검사표」 묶음(inspecttool.ts · inspectview.ts)과 저장 · 들이기(inspectpaper.ts · xlsx.ts), 두께와 구배의 PDF(moldpaper.ts moldPdf). 셈의 답은 tests/inspect598.test.ts, 도면의 번호는 tests/inspectdraw598.test.ts
 */
import type { Viewer3d } from 'opencad-viewer3d';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { translate } from '../../site/i18n.mjs';
import { zipEntries } from '../../src/archive';
import { DEFAULT_DISPLAY, Fmt } from '../../src/app/display';
import type { StepDoc } from '../../src/app/doc';
import { inspectTool } from '../../src/app/inspecttool';
import '../../src/app/inspectview';
import { takeTable } from '../../src/app/inspectpaper';
import { moldPdf } from '../../src/app/moldpaper';
import type { MoldPart } from '../../src/app/moldview';
import type { PanelHost } from '../../src/app/panel';
import { readCsv, readXlsx, writeXlsx } from '../../src/app/xlsx';
import { write } from '../comparecheck';
import { panel } from '../facecheck';
import { docOf } from '../inspectcheck';
import { isText, readPdf } from '../pdfread';
import { desk, installWorkers } from '../setcheck';
import { type Mark, part } from '../speccheck';
import { makeZip } from '../zipText';

/** jsdom의 Blob에는 arrayBuffer가 없다 */
const blob = (x: string | Uint8Array): Blob => ({ arrayBuffer: () => Promise.resolve((typeof x === 'string' ? new TextEncoder().encode(x) : x).slice().buffer) }) as unknown as Blob;
const text = (el: Element | null | undefined): string => (el?.textContent ?? '').replace(/[\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim();
const made = (r: number, hi: number): string => {
  const P = panel({ size: [120, 80, 14], corner: [0, 0, 0, 0], bores: [{ id: 'a', at: [20, 20], r }, { id: 'b', at: [100, 60], r }, { id: 'c', at: [60, 40], r: 9, deep: 8 }] });
  const marks: Mark[] = [{ type: 'DIMENSIONAL_SIZE', name: 'diameter', at: ['구멍 a', '구멍 b'], value: 2 * r, tol: [0, hi] }, { type: 'POSITION_TOLERANCE', at: ['구멍 a', '구멍 b'], value: 0.2, datums: ['A'], mod: 'MAXIMUM_MATERIAL_REQUIREMENT' }, { type: 'datum', at: ['바닥'], letter: 'A' }];
  return write({ name: 'Main', kids: [part('Plate', P, { marks })] });
};

describe('598차 검사표 묶음', () => {
  let d: StepDoc;
  let side: HTMLElement;
  const saved: { text: string | Blob; tail: string; notes: string[] }[] = [];
  const toasts: string[] = [];
  const shown: string[] = [];
  const group = (): HTMLElement => side.querySelector('.insp')!;
  const button = (label: string, k = 0): HTMLButtonElement => [...side.querySelectorAll('button')].filter((b) => text(b) === label)[k]!;
  const rows = (): string[] => [...side.querySelectorAll('.insp-row')].map((r) => `${text(r.querySelector('.link-btn'))} [${text(r.querySelector('.insp-chip'))}] ${text(r.querySelector('.vol-line'))}`);
  const put = (el: HTMLInputElement | HTMLTextAreaElement, v: string): void => {
    el.value = v;
    el.dispatchEvent(new Event('change'));
  };
  const cell = (i: number): HTMLInputElement => side.querySelectorAll<HTMLInputElement>('[data-cell]')[i]!;
  const fold = (title: string): HTMLElement => [...side.querySelectorAll('details')].find((x) => text(x.querySelector('summary')).startsWith(title))!;
  const number = (title: string, label = '모두 번호 매기기'): void => [...fold(title).querySelectorAll('button')].find((b) => text(b) === label)!.click();
  const host = (): PanelHost =>
    ({
      fmt: new Fmt(d.scene.units, DEFAULT_DISPLAY, 'ko', d.scene.bounds), viewer: null, touch: false, isolated: false, isVisible: () => true, drawMarks: () => {}, measured: () => Promise.resolve(true), surfacesOf: () => null,
      saveDxf: (x: (typeof saved)[number]) => Promise.resolve(void saved.push(x)), toast: (t: string | string[]) => void toasts.push([t].flat().join(' ')), fail: () => () => undefined, showFaces: (_: unknown, l: string) => void shown.push(l), selectItems: (_: unknown, l: string) => void shown.push(l), isolateSelection: () => true,
    }) as unknown as PanelHost;
  const show = async (file: string, name: string): Promise<void> => {
    d = docOf(file, name);
    const tools = document.createElement('div');
    const tree = document.createElement('section');
    tree.className = 'prop-group';
    tree.append(tools);
    side.replaceChildren(tree);
    inspectTool(d, host(), tools);
    button('검사표').click();
    await vi.waitFor(() => expect(group()?.querySelector('details')).toBeTruthy());
  };
  const save = async (label: string): Promise<(typeof saved)[number]> => {
    saved.length = 0;
    button(label).click();
    await vi.waitFor(() => expect(saved).toHaveLength(1));
    return saved[0]!;
  };
  const bytes = async (x: string | Blob): Promise<Uint8Array> => (typeof x === 'string' ? new TextEncoder().encode(x) : new Promise((done) => {
    const r = new FileReader();
    r.onload = () => done(new Uint8Array(r.result as ArrayBuffer));
    r.readAsArrayBuffer(x);
  }));
  /** 화면과 저장한 표의 글에서 네 언어로 옮겨지지 않는 것 */
  const untold = (): string[] => {
    const all = new Set([...group().querySelectorAll('span, p, button, h2, h3, option, summary, b')].filter((x) => !x.querySelector('span, b')).map(text).concat([...group().querySelectorAll('[title], [aria-label]')].flatMap((x) => [x.getAttribute('title') ?? '', x.getAttribute('aria-label') ?? ''])).filter((s) => /[가-힣]/.test(s)));
    return (['en', 'de', 'ja', 'zh-CN'] as const).flatMap((l) => [...(all.size > 30 ? [] : ['글이 모자람']), ...[...all].filter((s) => /[가-힣]/.test(translate(s, l))).map((s) => `${l} ${s}`)]);
  };

  beforeAll(async () => {
    await installWorkers();
    localStorage.clear();
    side = document.createElement('div');
    side.className = 'panel-body';
    document.body.append(side);
  });
  afterAll(() => {
    vi.unstubAllGlobals();
    side.remove();
    localStorage.clear();
  });

  it('후보에서 골라 번호를 매기고, 적은 값과 넣은 공차로 판정을 바로 고치고, 시료를 더한다', async () => {
    await show(made(4, 0.1), 'a.stp');
    expect([...side.querySelectorAll('summary')].map(text)).toEqual(['파일에 적힌 치수 1', '파일에 적힌 기하 공차 1', '전체 치수 3', '구멍 9', '직접 적어 더하기', '일반 공차', '표에 적을 것']);
    for (const t of ['파일에 적힌 치수', '파일에 적힌 기하 공차', '전체 치수']) number(t);
    number('구멍', '지름과 깊이만 번호 매기기');
    expect(rows().map((r) => r.replace(/ \[.*/, ''))).toEqual(['1 크기 치수 diameter', '2 위치도 ⌖', '3 전체 가로', '4 전체 세로', '5 전체 높이', '6 구멍 지름 A1, A2', '7 구멍 지름 B1', '8 구멍 깊이 B1']);
    put(cell(0), '8.02 8,05');
    put(cell(1), '0.21 0.26');
    expect(rows().slice(0, 2)).toEqual(['1 크기 치수 diameter [합격] 2× Ø8 +0.1/0 · 8 ~ 8.1 · 읽은 값 8.02 8.05 · 공칭과의 차 +0.05', '2 위치도 ⌖ [벗어남] 2× 0.2 Ⓜ | A · ≤ 0.2 · 벗어난 양 +0.01 · 재료 조건으로 더한 여유 0.02 0.05']);
    // 공차가 없는 전체 치수: 넣기 전에는 가리지 않고, 틀린 글은 까닭을 말하고 전의 것을 지킨다
    put(cell(2), '120.12');
    const tol = side.querySelectorAll<HTMLInputElement>('.insp-in input:not([data-cell])')[2]!;
    const chip = (): string => /\[(.*?)\]/.exec(rows()[2]!)![1]!;
    const seen = [chip()];
    put(tol, '0.1/0.2');
    seen.push(chip(), text(side.querySelectorAll('.insp-row')[2]!.querySelector('[role=alert]:not([hidden])')).slice(0, 8));
    put(tol, '±0.1');
    seen.push(chip(), tol.value);
    put(fold('일반 공차').querySelector('textarea')!, '6 30 0.2\n30 120 0.3');
    put(cell(4), '14.21');
    seen.push(rows()[4]!);
    expect(seen).toEqual(['한계 없음', '한계 없음', '공차는 ±0.1', '벗어남', '±0.1', '5 전체 높이 [벗어남] 14 · 13.8 ~ 14.2 · 벗어난 양 +0.01 · 일반 공차로 가렸습니다']);
    // Enter는 적고 다음 줄로
    cell(5).focus();
    cell(5).value = '8.1';
    cell(5).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect([document.activeElement === cell(6), rows()[5]!.includes('덜 잼')]).toEqual([true, true]);
    button('시료 더하기').click();
    expect([cell(0).value, rows()[0]!.includes('[덜 잼]'), text(side.querySelector('.insp-samples select'))]).toEqual(['', true, '#1#2']);
    expect(untold()).toEqual([]);
    side.querySelector<HTMLElement>('.insp [data-pair]')!.click();
    expect(shown).toEqual(['검사 번호 1']);
  });

  it('CSV · 엑셀 · PDF에 같은 줄을 적고, 그 엑셀을 다시 들이면 번호와 값이 돌아온다', async () => {
    const csv = readCsv((await save('CSV로 저장')).text as string);
    const head = csv[5]!;
    expect([head, csv.slice(6, 8).map((r) => r.slice(0, 13))]).toEqual([
      ['검사 번호', '항목', '이름', '공칭', '공차', '하한', '상한', '단위', '개수', '#1', '#2', '판정', '벗어난 양', '비고'],
      [['1', '크기 치수', 'diameter', '8', '+0.1/0', '8', '8.1', 'mm', '2', '8.02 8.05', '', '덜 잼', ''], ['2', '위치도 ⌖', '', '0.2', 'Ⓜ | A', '', '0.2', 'mm', '2', '0.21 0.26', '', '벗어남', '0.01']],
    ]);
    const file = await bytes((await save('엑셀로 저장')).text);
    const [sheet, plan] = await readXlsx(file);
    expect([zipEntries(file).length, sheet!.rows.filter((r) => r.join('')).map((r) => r.slice(0, 13).join('|').replace(/\|+$/, '')), plan!.name]).toEqual([7, csv.filter((r) => r.join('')).map((r) => r.slice(0, 13).join('|').replace(/\|+$/, '')), 'OpenCAD STEP']);
    const pdf = readPdf((await save('도면과 표 PDF로 저장')).text as string);
    const words = pdf.pages.map((p) => p.marks.filter(isText).map((t) => t.text));
    // 캔버스가 없는 시험 환경에서는 영어로 적힌다
    expect([pdf.pages.length, words[0]!.filter((t) => /^[1-8]$/.test(t)).length >= 8, ['8.02 8.05', '0.21 0.26', '+0.01'].every((t) => words[1]!.includes(t))]).toEqual([2, true, true]);
    expect(desk.live).toBe(1);

    button('번호와 잰 값 모두 지우기').click();
    button('정말 모두 지우기').click();
    expect([rows(), Object.keys(localStorage).filter((k) => k.includes('.inspect.'))]).toEqual([[], []]);
    // 엑셀에서 값을 고쳐 다시 들인다
    const again = await writeXlsx([{ name: 'x', rows: sheet!.rows.map((r) => (r[0] === '3' ? r.map((v, i) => (i === 10 ? '119.95' : v)) : r)) }, { name: 'OpenCAD STEP', rows: plan!.rows }]);
    await d.inspect!.taken(blob(await bytes(again)));
    expect([rows().length, rows()[1], text(side.querySelector('.insp-news'))]).toEqual([8, '2 위치도 ⌖ [벗어남] 2× 0.2 Ⓜ | A · ≤ 0.2 · 벗어난 양 +0.01 · 재료 조건으로 더한 여유 0.02 0.05', '앞에 매긴 번호 8개를 이어서 씁니다. · 잰 값 6칸을 넣었습니다.']);
    const pick = side.querySelector<HTMLSelectElement>('.insp-samples select')!;
    pick.value = '1';
    pick.dispatchEvent(new Event('change'));
    expect(cell(2).value).toBe('119.95');
  });

  it('고친 파일을 열면 같은 것에 같은 번호가 남고, 앞 판에서 잰 것은 지우지 않는다', async () => {
    await show(made(4.25, 0.05), 'b.stp');
    expect([text(side.querySelector('.insp-news')), rows()[0], rows()[5]]).toEqual([
      '앞에 매긴 번호 8개를 이어서 씁니다. · 앞 판과 달라진 줄: 2', '1 크기 치수 diameter [벗어남] 2× Ø8.5 +0.05/0 · 8.5 ~ 8.55 · 벗어난 양 -0.48 · 앞 판의 공칭 8 · 앞 판의 공차 +0.1/0', '6 구멍 지름 A1, A2 [벗어남] 2× Ø8.5 · 8.3 ~ 8.7 · 벗어난 양 -0.2 · 일반 공차로 가렸습니다 · 앞 판의 공칭 8',
    ]);
    button('자리마다 나누기').click();
    expect(rows().slice(0, 2).map((r) => r.slice(0, 21))).toEqual(['1.1 크기 치수 diameter [벗', '1.2 크기 치수 diameter [벗']);
    await show(made(4, 0.1), 'a.stp');
    expect([Object.keys(localStorage).filter((k) => k.includes('.inspect.')).length, rows()[0]]).toEqual([2, '1 크기 치수 diameter [덜 잼] 2× Ø8 +0.1/0 · 8 ~ 8.1 · 공칭과의 차 +0.05']);
    // 다른 부품의 파일에는 잇지 않는다
    await show(write({ name: 'Main', kids: [part('Plate', panel({ size: [50, 50, 5], corner: [0, 0, 0, 0], bores: [] }))] }), 'c.stp');
    expect(rows()).toEqual([]);
  });

  it('측정기의 표도 번호와 값의 칸을 찾아 읽고, 없는 표면 까닭을 말한다', async () => {
    const take = async (t: string): Promise<unknown> => { const got = await takeTable(new TextEncoder().encode(t)); return got && [...got.cells].map(([no, m]) => [no, ...m.values()]); };
    expect([await take('Report;;\nNo.;Nominal;Measured\n1;8;8,02\n2.1;5;5,01\nx;;\n'), await take('번호,잰 값\n1,"8.01 8.02"\n'), await take('a,b\n1,2\n')]).toEqual([[['1', '8,02'], ['2.1', '5,01']], [['1', '8.01 8.02']], null]);
    toasts.length = 0;
    await d.inspect!.taken(blob('a,b\n1,2\n'));
    await d.inspect!.taken(blob('no,measured\n1,2\n'));
    await d.inspect!.taken(blob(Uint8Array.from([0xd0, 0xcf, 0x11, 0xe0])));
    expect(toasts.map((t) => t.slice(0, 15))).toEqual(['표에서 잰 값의 칸을 찾지 ', '먼저 번호를 매긴 뒤 표를 ', '표를 읽지 못했습니다: 옛 ']);
    // 엑셀이 줄여 담고 나눠 적은 글(공유 글 · 서식 토막)과 이진 소수의 끝자리
    const x = (body: string): string => `<?xml version="1.0"?>${body}`;
    const enc = new TextEncoder();
    const book = makeZip(Object.entries({
      'xl/workbook.xml': '<x:workbook xmlns:x="m" xmlns:r="r"><x:sheets><x:sheet name="S" sheetId="1" r:id="q"/></x:sheets></x:workbook>', 'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="q" Target="/xl/worksheets/s.xml"/></Relationships>',
      'xl/sharedStrings.xml': '<sst xmlns="m"><si><r><t>Mea</t></r><r><t>sured</t></r></si><si><t>no</t><rPh><t>엔오</t></rPh></si></sst>', 'xl/worksheets/s.xml': '<x:worksheet xmlns:x="m"><x:sheetData><x:row r="2"><x:c r="B2" t="s"><x:v>1</x:v></x:c><x:c r="D2" t="s"><x:v>0</x:v></x:c></x:row><x:row r="3"><x:c r="B3"><x:v>1</x:v></x:c><x:c r="D3"><x:v>25.030000000000001</x:v></x:c></x:row></x:sheetData></x:worksheet>',
    }).map(([name, t]) => ({ name, data: enc.encode(x(t)) })));
    expect((await readXlsx(book))[0]!.rows).toEqual([[], ['', 'no', '', 'Measured'], ['', '1', '', '25.03']]);
    // 받다 만 파일과 깨진 바이트: 까닭을 말하고 표는 그대로
    const hurt = (f: (b: Uint8Array) => Uint8Array): Uint8Array => f(book.slice());
    toasts.length = 0;
    for (const b of [hurt((b) => b.subarray(0, b.length - 30)), hurt((b) => (b.fill(0xff, 45, 90), b)), hurt((b) => b.fill(0xff, b.length - 6, b.length - 2))]) await d.inspect!.taken(blob(b));
    expect(toasts).toEqual(Array.from({ length: 3 }, () => '표를 읽지 못했습니다: 엑셀 파일을 읽지 못했습니다.'));
  });

  it('두께의 PDF는 칠한 그림에 표의 번호를 놓고, 보이지 않는 자리에는 놓지 않고, 그림을 그리지 못하면 그렇게 적는다', () => {
    const spot = (v: number, x: number) => ({ d: v, f: 0, g: 1, p: [x, 0, 0], q: [x, 0, v], look: [0, 0, 1], area: 10 });
    const parts = [{ id: d.scene.meshes[0]!.id, got: { box: [[0, 0, 0], [1, 1, 1]], wall: { thinnest: spot(1.4, 10), thickest: spot(5, 20), thin: [spot(1.4, 10), spot(1.6, -30)], thick: [] } } }] as unknown as MoldPart[];
    const asked = { what: 'wall', by: 'ball', thin: 2, thick: null, dir: 'z', along: null, angle: null } as const;
    const f = new Fmt('mm', DEFAULT_DISPLAY, 'ko', d.scene.bounds);
    const shot = { jpeg: Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]), w: 800, h: 400, at: (p: readonly number[]): [number, number] | null => (p[0]! < 0 ? null : [p[0]! / 40, 0.5]) };
    const read = (x: { text: string }): { texts: string[]; dots: number } => { const marks = readPdf(x.text).pages[0]!.marks; return { texts: marks.filter(isText).filter((t) => Math.abs(t.h - 2.1) < 1e-3).map((t) => t.text), dots: Number(x.text.includes('/Im0')) }; };
    const got = moldPdf(d, asked, parts, f, {} as Viewer3d, () => shot);
    const bare = moldPdf(d, asked, parts, f, null);
    expect([read(got), got.notes, read(bare), bare.notes]).toEqual([{ texts: ['1', '2', '3'], dots: 1 }, ['두께를 PDF로 저장했습니다: 표 4줄, 모두 1쪽.'], { texts: [], dots: 0 }, ['두께를 PDF로 저장했습니다: 표 4줄, 모두 1쪽.', '3D 그림을 그리지 못해 표만 적었습니다.']]);
    expect((['en', 'de', 'ja', 'zh-CN'] as const).filter((l) => bare.notes.some((n) => /[가-힣]/.test(translate(n, l))))).toEqual([]);
    // 604차: 뒤로 걸린 자리는 살 뒤에 숨어 있어도, 그 면의 다른 데가 보이면 거기에 번호를 놓는다
    const hook = [{ id: d.scene.meshes[0]!.id, got: { box: [[0, 0, 0], [1, 1, 1]], draft: { faces: [{ f: 0, lo: -5, hi: 0, area: 10, lack: 0, hook: 5, short: false, approx: false, p: [-30, 0, 0], look: [0, 0, 1] }], blind: 0 } } }] as unknown as MoldPart[];
    const drawn = (at: (x: number) => boolean): string[] => read(moldPdf(d, { ...asked, what: 'draft', thin: null }, hook, f, {} as Viewer3d, () => ({ ...shot, at: (p) => (at(p[0]!) ? [0.5, 0.5] : null) }))).texts;
    expect([drawn((x) => x > 0), drawn(() => false)]).toEqual([['1'], []]);
  });
});
