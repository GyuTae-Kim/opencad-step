// @vitest-environment jsdom
/**
 * 606차: 원판에 앉히기의 대화 상자(nestview.ts)와 저장하는 파일(nestpaper.ts), 가공 견적의 줄. 두 워커(check.worker.ts · nest.worker.ts)는 실제 코드를 구조화 복제로 부른다
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { translate } from '../../site/i18n.mjs';
import { closeDialog } from '../../src/app/dialog';
import { DEFAULT_DISPLAY, Fmt } from '../../src/app/display';
import type { StepDoc } from '../../src/app/doc';
import { nested, placed } from '../../src/app/nestask';
import { nestLine } from '../../src/app/nestline';
import { type NestHost, openNest } from '../../src/app/nestview';
import { nestItem, showNest } from '../../src/app/projectmenu';
import { readXlsx } from '../../src/app/xlsx';
import { load } from '../centercheck';
import { isText, type PdfPath, readPdf } from '../pdfread';
import { foldSheet, rectangle } from '../sheetText';
import { extrude, pts, rect, rev, type Seg } from '../solids';
import { StepText } from '../stepText';

type Handler = ((e: unknown) => void) | null;
type Inner = { onmessage: Handler; postMessage: (m: unknown) => void };
const cores = new Map<string, Inner>();
/** 보낸 요청에 곧바로 답하는 워커. hold면 끝났다는 말을 하지 않는다(멈추는 것을 보려고) */
class Direct {
  static live = 0;
  static hold = false;
  onmessage: Handler = null;
  private readonly core: Inner;
  constructor(_url: unknown, { name }: { name: string }) {
    Direct.live++;
    this.core = cores.get(name.endsWith('nest') ? 'nest' : 'check')!;
  }
  postMessage(m: unknown): void {
    this.core.postMessage = (r) => void ((r as { type: string }).type === 'nests' && Direct.hold ? 0 : this.onmessage?.({ data: structuredClone(r) }));
    this.core.onmessage?.({ data: structuredClone(m) });
  }
  terminate(): void {
    Direct.live--;
  }
}

/** jsdom의 Blob에는 arrayBuffer가 없다 */
const bytes = (b: Blob): Promise<Uint8Array> =>
  new Promise((done) => {
    const r = new FileReader();
    r.onload = () => done(new Uint8Array(r.result as ArrayBuffer));
    r.readAsArrayBuffer(b);
  });

describe('606차 원판에 앉히기의 대화 상자', () => {
  type Saved = { text?: string | Blob; tail?: string; type?: string; notes: string[] };
  const saved: Saved[] = [];
  let d: StepDoc;
  let host: NestHost;
  const dlg = (): HTMLElement => document.querySelector<HTMLElement>('dialog.nest')!;
  const text = (el: Element | null | undefined): string => el?.textContent?.replace(/[\u2066-\u2069]/g, '') ?? '';
  const all = (sel: string): string[] => [...dlg().querySelectorAll(sel)].map(text);
  const button = (label: string): HTMLButtonElement => [...dlg().querySelectorAll('button')].find((b) => b.textContent === label)!;
  const type = (label: string, v: string): void => {
    const el = dlg().querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
    el.value = v;
    el.dispatchEvent(new Event('change'));
  };
  const saves = (): boolean[] => ['DXF로 저장', '배치도 PDF로 저장', '엑셀로 저장', 'CSV로 저장'].map((b) => button(b).disabled);
  const open = async (): Promise<void> => {
    openNest(host, d);
    await vi.waitFor(() => expect(dlg().querySelector('.nest-pic') && !button('앉히기').disabled).toBe(true));
  };
  const save = async (label: string): Promise<Saved> => {
    saved.length = 0;
    if (!document.querySelector('dialog.nest')) await open();
    button(label).click();
    await vi.waitFor(() => expect(saved).toHaveLength(1));
    return saved[0]!;
  };

  beforeAll(async () => {
    for (const [name, get] of [['check', () => import('../../src/worker/check.worker')], ['nest', () => import('../../src/worker/nest.worker')]] as const) {
      const inner: Inner = { onmessage: null, postMessage: () => {} };
      cores.set(name, inner);
      vi.stubGlobal('self', inner);
      await get();
      vi.unstubAllGlobals();
    }
    vi.stubGlobal('Worker', Direct);
    const w = new StepText();
    const mm = w.context('mm');
    const asm = w.product('asm', [w.ax2([0, 0, 0])], mm, 'SHAPE_REPRESENTATION');
    const disc = (x: number, y: number, r: number): Seg[] => rev([{ p: [x + r, y], arc: [x, y, true] }, { p: [x - r, y], arc: [x, y, true] }]);
    const parts = [
      w.product('cover', [extrude(w, [rect(0, 0, 200, 100), disc(100, 50, 10)], 0, 2)], mm),
      w.product('gusset', [extrude(w, [pts([0, 0], [80, 0], [0, 60])], 0, 2)], mm),
      w.product('angle', [foldSheet(w, { ring: rectangle(100, 50), bends: [{ edge: 2, at: 0, wide: 100, r: 2, angle: Math.PI / 2, up: true, panel: { ring: rectangle(100, 30) } }] }, 3)], mm),
      w.product('lump', [extrude(w, [rect(0, 0, 30, 20)], 0, 10)], mm),
    ];
    w.textProperty(parts[0]!.pd, 'material property', 'material name', 'SS400', mm);
    w.textProperty(parts[1]!.pd, 'material property', 'material name', 'SS400', mm);
    [0, 0, 1, 1, 1, 2, 3].forEach((p, i) => w.place(asm, parts[p]!, w.ax2([0, 0, i * 200]), `p${i}`));
    d = { ...load(w), name: 'cover.step', vis: { pmiIds: new Set() } } as unknown as StepDoc;
    host = { doc: d, fmt: new Fmt('mm', DEFAULT_DISPLAY, 'ko-KR'), isVisible: () => true, saveDxf: (x) => Promise.resolve(void saved.push(x)) };
  });
  afterAll(() => {
    closeDialog();
    vi.unstubAllGlobals();
  });

  it('열면 두께와 재질마다 앉혀 장수를 세고, 넣은 값이 바뀌면 다시 앉힐 때까지 저장하지 않는다', async () => {
    await open();
    expect([all('.nest-title'), all('.nest-parts .set-row'), Direct.live]).toEqual([['두께 2 mm · SS400', '두께 3 mm'], ['1cover×2', '2gusset×3', '3angle×1'], 0]);
    // 덮개 둘 200 × 100(구멍 Ø10 하나씩) · 거싯 셋
    expect(all('.nest-group > .nest-sum')[0]).toMatch(/^원판 1장 · 넓이로만 본 하한 1장 · 부품 5개 · 쓴 몫 1\.6% · 자르는 길이 2\.05 m · 뚫기 7번$/);
    expect([all('.dlg-hint').at(-1), saves()]).toEqual(['앉히지 않은 부품 1개: 판으로 보기에는 두꺼움(두께가 너비의 ¼을 넘음) 1', [false, false, false, false]]);
    // 작은 원판과 값: 다시 앉히기 전에는 저장할 수 없다
    type('원판 가로: 2 mm · SS400', '220');
    type('원판 세로: 2 mm · SS400', '120');
    type('조립의 벌 수', '2');
    expect([saves()[0], text(dlg().querySelector('.nest-save + .dlg-hint')), dlg().querySelectorAll('.nest-old').length]).toEqual([true, '넣은 값이나 부품이 앉힌 뒤에 바뀌었습니다. 다시 앉히면 저장할 수 있습니다.', 2]);
    type('부품 사이', '-1');
    expect(text(dlg().querySelector('.dlg-error[role=alert]:not([hidden])'))).toBe('부품 사이와 가장자리 여유는 0이거나 그보다 큰 수입니다.');
    type('부품 사이', '4');
    button('앉히기').click();
    // 덮개 넷이 한 장씩, 거싯 여섯은 80 × 60 + 사이라 한 장에 넷(맞물려)이나 그보다 많이
    await vi.waitFor(() => expect(saves()[0]).toBe(false));
    expect(all('.nest-board .nest-facts').filter((x) => /같은 배치 4장/.test(x))).toHaveLength(1);
    expect(nested.get(d)![0]!.sum.pieces).toBe(10);
    // 값은 다시 앉히지 않아도 바로 셈한다
    type('원판 1장의 값: 2 mm · SS400', '1000');
    type('뚫기 1번의 값', '10');
    const sheets = nested.get(d)![0]!.sum.sheets;
    expect([all('.nest-group > .nest-sum b')[1], text([...dlg().querySelectorAll('p.nest-sum')].at(-1)), nestLine(d, host.fmt)![2]]).toEqual([`금액 ${host.fmt.num(sheets * 1000 + 140)}`, `원판 모두 ${sheets + 1}장 · 금액 ${host.fmt.num(sheets * 1000 + 160)}`, `원판의 금액 ${host.fmt.num(sheets * 1000 + 160, 2)}(부품의 합에는 넣지 않음)`]);
  });

  it('부품을 옮기면 어긋난 데를 붉게 보이며 저장을 막고, 밀고 빼고 되돌린다. 닫았다 열어도 그대로다', async () => {
    if (!document.querySelector('dialog.nest')) await open();
    const board = (): HTMLElement => [...dlg().querySelectorAll<HTMLElement>('.nest-group')][1]!;
    const act = (key: string): void => board().querySelector<HTMLButtonElement>(`[data-act=${key}]`)!.click();
    const at = (): string => text(board().querySelector('select option:checked'));
    // 앵글 둘(2벌): 그림에서 눌러 고른다
    board().querySelectorAll('.nest-part')[1]!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    const first = at();
    act('left');
    expect([board().querySelectorAll('.nest-bad').length > 0, saves()[0], text(dlg().querySelector('.nest-save + .dlg-hint'))]).toEqual([true, true, expect.stringMatching(/^겹치거나 사이가 좁은 데가 1곳 있어 저장하지 않습니다/)]);
    act('undo');
    expect([at(), saves()[0]]).toEqual([first, false]);
    // 왼쪽 아래 귀의 것을 여유 10 mm보다 더 내린다
    const pickOut = (i: number): boolean => board().querySelectorAll('.nest-part')[i]!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    pickOut(0);
    act('down');
    act('down');
    expect(text(board().querySelector('.nest-board .dlg-error'))).toBe('3: 원판 밖으로 10 mm');
    act('undo');
    act('undo');
    pickOut(1);
    expect(at()).toBe(first);
    act('right');
    expect(at()).not.toBe(first);
    act('pushx');
    act('pushy');
    expect([at(), board().querySelectorAll('.nest-bad').length]).toEqual([first, 0]);
    act('drop');
    expect([board().querySelectorAll('.nest-part').length, text(board().querySelector('div > .dlg-text')), saves()[0]]).toEqual([1, '원판에서 뺀 부품: 3 angle ×1 뺀 것 다시 앉히기', false]);
    closeDialog();
    await open();
    expect(board().querySelectorAll('.nest-part')).toHaveLength(1);
    act('again');
    await vi.waitFor(() => expect(board().querySelectorAll('.nest-part')).toHaveLength(2));
    // 멈추면 그때까지 찾은 것을 쓴다
    Direct.hold = true;
    button('앉히기').click();
    expect([button('멈추고 이 결과 쓰기').hidden, dlg().querySelector<HTMLProgressElement>('progress')!.hidden]).toEqual([false, false]);
    button('멈추고 이 결과 쓰기').click();
    Direct.hold = false;
    expect([text(dlg().querySelector('.nest-told')), saves()[0], Direct.live]).toEqual(['멈춘 때까지 찾은 배치입니다. 다시 앉히면 처음부터 찾습니다.', false, 0]);
  });

  it('파일 넷: 배치마다의 DXF, 조건을 모두 적은 PDF, 장 넷인 엑셀, 자리마다 한 줄인 CSV', async () => {
    const zip = await save('DXF로 저장');
    const names = new TextDecoder('latin1').decode(await bytes(zip.text as Blob)).match(/SS400_t2_[\w+-]+\.dxf|t3_1\.dxf/g)!;
    expect([zip.tail, [...new Set(names)]]).toEqual(['-nest.zip', expect.arrayContaining(['SS400_t2_1-4_x4.dxf', 't3_1.dxf'])]);
    const csv = ((await save('CSV로 저장')).text as string).replace('\ufeff', '').trim().split(/\r?\n/);
    const tabs = nested.get(d)!;
    expect([csv[0], csv.length - 1, csv[1]]).toEqual(['두께 (mm),재질,원판 번호,장수,번호,이름,X (mm),Y (mm),돌린 각,뒤집음,가로 (mm),세로 (mm),비고,원판 가로 (mm),원판 세로 (mm)', tabs.reduce((n, t) => n + t.all.reduce((m, l) => m + l.seats.length, 0), 0), '2,SS400,1–4,4,1,cover,10,10,0,,200,100,,220,120']);
    const book = await readXlsx(await bytes((await save('엑셀로 저장')).text as Blob));
    expect(book.map((s) => [s.name, s.rows.length])).toEqual([['합계', 3], ['원판', 1 + tabs.reduce((n, t) => n + t.all.length, 0)], ['부품', 4], ['놓은 자리', csv.length]]);
    expect(book[0]!.rows[1]![9]).toBe('원판 220 × 120 mm · 부품 사이 4 mm · 가장자리 여유 10 mm · 돌려 놓기: 90°씩 · 뒤집지 않음 · 놓는 법: 윤곽 그대로(오목한 데와 큰 구멍 안에도) · 조립 2벌 · 원판 1장: 1,000 · 뚫기 1번: 10');
    const pdf = await save('배치도 PDF로 저장');
    expect([pdf.tail, (pdf.text as string).match(/\/Type \/Page\b/g)!.length]).toEqual(['-nest.pdf', 1 + tabs.reduce((n, t) => n + t.all.length, 0)]);
    // 굽힘선이 있는 쪽마다(첫 쪽에도) 어느 선이 위로인지 적고, 그린 선의 꼴이 그 말과 같다. jsdom은 글자를 그리지 못해 종이가 영어다
    const seen = readPdf(pdf.text as string).pages.map(({ marks }) => {
      const thin = marks.filter((x): x is PdfPath => !isText(x) && Math.abs(x.width - 0.13) < 1e-3);
      return [marks.some((x) => isText(x) && x.text.startsWith('Bend lines: dash-dot lines bend up (toward you), dashed lines bend down.')), thin.filter((x) => x.dash.length === 4).length, thin.filter((x) => x.dash.length === 2).length];
    });
    const drawn = tabs.flatMap((t) => t.all.map((l) => l.seats.flatMap((q) => placed(t.g.kinds[q.part]!, q).bends.map((b) => b.up))));
    expect(seen).toEqual([[true, 0, 0], ...drawn.map((ups) => [ups.length > 0, ups.filter(Boolean).length, ups.filter((v) => !v).length])]);
    expect(drawn.map((ups) => ups.length).filter(Boolean).length).toBeGreaterThan(0);
    await open();
    expect([...dlg().querySelectorAll('.nest-group')].map((g) => [...g.querySelectorAll<HTMLElement>(':scope > .dlg-hint')].filter((x) => !x.hidden).map(text))).toEqual([[], ['굽힘선: 일점쇄선은 위로(보는 쪽으로), 점선은 아래로 굽힙니다.']]);
    closeDialog();
  });

  it('608차: 다른 크기와 남은 토막의 줄을 더하고 빼며, 토막부터 채운 장수를 따로 센다', async () => {
    if (!document.querySelector('dialog.nest')) await open();
    const group = (): HTMLElement => dlg().querySelector<HTMLElement>('.nest-group')!;
    const add = (): void => group().querySelector<HTMLButtonElement>('[data-act=stock]')!.click();
    add();
    const first = '1. 가로: 2 mm · SS400';
    expect([document.activeElement?.getAttribute('aria-label'), saves()[0]]).toEqual([first, true]);
    type(first, '230');
    type('1. 세로: 2 mm · SS400', '130');
    type('1. 있는 장수: 2 mm · SS400', '1.5');
    expect(text(dlg().querySelector('.dlg-error[role=alert]:not([hidden])'))).toBe('있는 장수는 1이거나 그보다 큰 정수입니다. 비우면 얼마든지 사는 크기로 봅니다.');
    type('1. 있는 장수: 2 mm · SS400', '2');
    button('앉히기').click();
    await vi.waitFor(() => expect(saves()[0]).toBe(false));
    const t = nested.get(d)![0]!;
    // 덮개 넷 가운데 둘은 토막에: 새 원판이 둘 준다
    expect([t.sum.scraps, t.sum.pieces, t.of.filter((k) => k === 1).length, all('.nest-group > .nest-sum')[0]]).toEqual([2, 10, 2, expect.stringContaining(`원판 ${t.sum.sheets}장 · 남은 토막 2장 · 넓이로만 본 하한`)]);
    expect([all('.nest-board .nest-facts')[0], nestLine(d, host.fmt)![1]]).toEqual([expect.stringContaining('남은 토막 230 × 130 mm'), '남은 토막 2장']);
    const csv = ((await save('CSV로 저장')).text as string).trim().split(/\r?\n/);
    expect(csv.filter((l) => l.endsWith(',230,130')).length).toBeGreaterThan(0);
    await open();
    group().querySelector<HTMLButtonElement>('button[aria-label="빼기: 1"]')!.click();
    expect([group().querySelectorAll('.nest-stock li').length, document.activeElement?.getAttribute('data-act'), saves()[0]]).toEqual([0, 'stock', true]);
    button('앉히기').click();
    await vi.waitFor(() => expect(saves()[0]).toBe(false));
    closeDialog();
    expect(['en', 'de', 'ja', 'zh-CN'].flatMap((l) => ['남은 토막 2장', '새 원판의 크기 수 2', '값이 없는 원판 1장은 빠짐', '1. 있는 장수: 2 mm', '다른 크기의 원판'].filter((w) => translate(w, l) === w))).toEqual([]);
  });

  it('메뉴에서 열고, 고른 부품만 앉힌다. 앉힐 판이 없으면 그렇게 말한다', async () => {
    d.selKey = '0/5';
    const app = { ...host, fail: () => () => undefined };
    expect(nestItem(app).label).toBe('원판에 앉히기…');
    await showNest(app);
    expect(all('.nest-title')).toEqual(['두께 3 mm']);
    // 한 묶음만 앉힌 채 모두로 다시 열면, 나머지를 앉힐 때까지 저장하지 않는다
    await vi.waitFor(() => expect(saves()[0]).toBe(false));
    closeDialog();
    d.selKey = null;
    openNest(host, d);
    expect([all('.nest-title').length, dlg().querySelectorAll('.nest-pic').length, saves()[0]]).toEqual([2, 1, true]);
    await vi.waitFor(() => expect(saves()[0]).toBe(false));
    expect([...dlg().querySelectorAll('.nest-group')].map((g) => g.querySelectorAll('.nest-pic').length > 0)).toEqual([true, true]);
    d.selKey = '0/6';
    openNest(host, d);
    d.selKey = null;
    expect(all('.dlg-body p').map((s) => translate(s, 'en'))[0]).toBe('There are no plates or sheet metal parts to nest. Only plates of constant thickness, and parts bent from them with rounded bends, are nested.');
  });
});
