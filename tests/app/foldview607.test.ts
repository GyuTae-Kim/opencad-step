// @vitest-environment jsdom
/**
 * 607차: 접는 차례의 대화 상자(foldview.ts)와 저장하는 파일(foldpaper.ts). 두 워커(check.worker.ts · fold.worker.ts)는 실제 코드를 구조화 복제로 부른다
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { translate } from '../../site/i18n.mjs';
import { closeDialog } from '../../src/app/dialog';
import { DEFAULT_DISPLAY, Fmt } from '../../src/app/display';
import type { StepDoc } from '../../src/app/doc';
import { keptUse } from '../../src/app/foldask';
import { type FoldHost, openFold } from '../../src/app/foldview';
import { foldItem, showFold } from '../../src/app/projectmenu';
import { load } from '../centercheck';
import { readDxf } from '../dxfread';
import { isText, readPdf } from '../pdfread';
import { flange } from '../foldcheck';
import { foldSheet, rectangle } from '../sheetText';
import { extrude, rect } from '../solids';
import { StepText } from '../stepText';

type Handler = ((e: unknown) => void) | null;
type Inner = { onmessage: Handler; postMessage: (m: unknown) => void };
const cores = new Map<string, Inner>();
/** 보낸 요청에 곧바로 답하는 워커. hold면 차례를 답하지 않는다(찾는 동안 닫는 것을 보려고) */
class Direct {
  static live = 0;
  static hold = false;
  onmessage: Handler = null;
  private readonly core: Inner;
  constructor(_url: unknown, { name }: { name: string }) {
    Direct.live++;
    this.core = cores.get(name.endsWith('fold') ? 'fold' : 'check')!;
  }
  postMessage(m: unknown): void {
    this.core.postMessage = (r) => void ((r as { type: string }).type === 'order' && Direct.hold ? 0 : this.onmessage?.({ data: structuredClone(r) }));
    this.core.onmessage?.({ data: structuredClone(m) });
  }
  terminate(): void {
    Direct.live--;
  }
}

describe('607차 접는 차례의 대화 상자', () => {
  type Saved = { text?: string | Blob; tail?: string; type?: string; notes: string[] };
  const saved: Saved[] = [];
  let d: StepDoc;
  let host: FoldHost;
  const dlg = (): HTMLElement => document.querySelector<HTMLElement>('dialog.fold')!;
  const text = (el: Element | null | undefined): string => el?.textContent?.replace(/[\u2066-\u2069]/g, '') ?? '';
  const all = (sel: string): string[] => [...dlg().querySelectorAll(sel)].map(text);
  const button = (label: string): HTMLButtonElement => [...dlg().querySelectorAll('button')].find((b) => b.textContent === label || b.getAttribute('aria-label') === label)!;
  const type = (label: string, v: string): void => {
    const el = dlg().querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
    el.value = v;
    el.dispatchEvent(new Event('change'));
  };
  const open = async (): Promise<void> => {
    openFold(host, d);
    await vi.waitFor(() => expect(dlg().querySelector('.fold-step')).not.toBeNull());
  };
  const save = async (label: string): Promise<Saved> => {
    saved.length = 0;
    if (!document.querySelector('dialog.fold')) await open();
    button(label).click();
    await vi.waitFor(() => expect(saved).toHaveLength(1));
    return saved[0]!;
  };

  beforeAll(async () => {
    localStorage.clear();
    for (const [name, get] of [['check', () => import('../../src/worker/check.worker')], ['fold', () => import('../../src/worker/fold.worker')]] as const) {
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
    const parts = [
      // 단차: 하나는 위로, 하나는 아래로. 굽힘선 곁의 구멍 하나
      w.product('step', [foldSheet(w, { ring: rectangle(100, 60), holes: [{ c: [30, 55], r: 3 }], bends: [flange(0, 100, 30), flange(2, 100, 40, { up: false })] }, 1.5)], mm),
      w.product('lump', [extrude(w, [rect(0, 0, 30, 20)], 0, 10)], mm),
      w.product('deep', [foldSheet(w, { ring: rectangle(200, 60), bends: [flange(0, 200, 60), flange(2, 200, 60)] }, 1.5)], mm),
    ];
    [0, 1, 2].forEach((p, i) => w.place(asm, parts[p]!, w.ax2([0, 0, i * 200]), `p${i}`));
    d = { ...load(w), name: 'case.step', vis: { pmiIds: new Set() } } as unknown as StepDoc;
    host = { doc: d, fmt: new Fmt('mm', DEFAULT_DISPLAY, 'ko-KR'), isVisible: () => true, saveDxf: (x) => Promise.resolve(void saved.push(x)) };
  });
  afterAll(() => {
    closeDialog();
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it('열면 차례를 찾아 걸음마다 놓는 법과 백게이지를 적고, 공구를 바꾸면 다시 찾아 이 브라우저에 남긴다', async () => {
    await open();
    // 굽힘선까지: 날개 40 · 30 + (π ÷ 4)(2 + K × 1.5) = 2.097
    expect([Direct.live, all('option').slice(0, 2), text(dlg().querySelector('.fold-told'))]).toEqual([0, ['step', 'deep'], '닿지 않고 끝까지 접습니다. 모든 차례를 대어 봤습니다: 접는 모습 4개.']);
    expect(all('.fold-title')).toEqual(['1. 90° 접기 — 처음 놓기 · 전개도에서 보이는 면이 아래', '2. 90° 접기 — 앞뒤로 뒤집기 · 전개도에서 보이는 면이 위']);
    expect(all('.fold-step > .num').filter((s) => s.startsWith('백')).map((s) => s.split(' · ')[0])).toEqual(['백게이지 42.097 mm', '백게이지 32.097 mm']);
    expect([all('.fold-care'), dlg().querySelectorAll('.fold-pic').length, dlg().querySelectorAll('.flat-no').length]).toEqual([['구멍 1개가 V 홈 안에 들어 늘어날 수 있음(가장 가까운 것이 굽힘선에서 4.097 mm)', expect.stringContaining('V 홈의 두 어깨가 받치지 않는 길이 5.9')], 4, 2]);
    // 받지 않는 값은 까닭을 말하고 쓰던 값 그대로
    type('펀치와 V 홈의 끝 각', '5');
    expect([text(dlg().querySelector('.dlg-error')), keptUse().brake.tip]).toEqual(['끝 각은 20°부터 178°까지입니다.', 88]);
    type('인장 강도', '400');
    // 1.6 × 400 × 1.5² × 100 ÷ 12 = 12 kN
    await vi.waitFor(() => expect(all('.fold-step')[0]).toContain('힘 약 12 kN(1.2 t)'));
    type('V 홈의 폭 ÷ 두께', '60');
    // V 90에서는 두 날개 모두 어깨에 걸리지 않는다
    await vi.waitFor(() => expect(all('.fold-left li').map((s) => s.split(':')[0])).toEqual(['1 V 홈의 어깨에 걸리지 않음', '2 V 홈의 어깨에 걸리지 않음']));
    expect([dlg().querySelectorAll('.fold-step').length, keptUse()]).toEqual([0, { brake: expect.objectContaining({ vee: 60, tip: 88 }), strong: 400 }]);
    type('V 홈의 폭 ÷ 두께', '8');
    await vi.waitFor(() => expect(dlg().querySelectorAll('.fold-step')).toHaveLength(2));
  });

  it('차례를 손으로 바꾸면 그대로 대어 보고 초점을 지키며, 다시 찾을 수 있다. 끝까지 접지 못하는 부품은 접은 데까지와 까닭을 보인다', async () => {
    if (!document.querySelector('dialog.fold')) await open();
    button('뒤로: 1').click();
    expect([text(dlg().querySelector('.fold-told')), all('.fold-title').map((s) => s.split('보이는 면이 ')[1]), document.activeElement?.getAttribute('data-act')]).toEqual(['닿지 않고 끝까지 접습니다. 직접 정한 차례입니다.', ['위', '아래'], 'up1']);
    button('차례를 다시 찾기').click();
    await vi.waitFor(() => expect(text(dlg().querySelector('.fold-told'))).toContain('모든 차례'));
    const pick = dlg().querySelector<HTMLSelectElement>('select:not([aria-label="펀치의 꼴"])')!;
    const parts = [...dlg().querySelectorAll('select')].find((s) => [...s.options].some((o) => o.textContent!.includes('deep')))!;
    expect(pick).not.toBeNull();
    parts.value = '1';
    parts.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(text(dlg().querySelector('.fold-told'))).toContain('이 공구로는 어떤 차례로도 끝까지 접지 못합니다.'));
    expect([dlg().querySelectorAll('.fold-step').length, all('.fold-left li')]).toEqual([1, [expect.stringMatching(/^2 굽힘 1의 날개 · \d+° 접었을 때 펀치에 닿음 아래의 차례로 접은 뒤에$/)]]);
    const shape = [...dlg().querySelectorAll('select')].find((s) => [...s.options].some((o) => o.textContent === '거위목 펀치'))!;
    shape.value = 'goose';
    shape.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(dlg().querySelectorAll('.fold-step')).toHaveLength(2));
    shape.value = 'straight';
    shape.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(dlg().querySelectorAll('.fold-step')).toHaveLength(1));
    closeDialog();
    // 찾는 동안 닫으면 워커도 끝난다
    Direct.hold = true;
    openFold(host, d);
    await vi.waitFor(() => expect(Direct.live).toBe(1));
    dlg().querySelector<HTMLButtonElement>('.dlg-close')!.click();
    Direct.hold = false;
    expect(Direct.live).toBe(0);
  });

  it('PDF · CSV · DXF로 저장한다: 종이에는 조건과 걸음, DXF에는 굽힘선마다 차례의 번호', async () => {
    const pdf = await save('PDF로 저장');
    const pages = readPdf(pdf.text as string).pages.map((p) => p.marks.filter(isText).map((x) => x.text).join(' '));
    expect([pdf.tail, pdf.notes, pages.length]).toEqual(['-fold.pdf', [expect.stringMatching(/걸음 2개, 모두 \d+쪽\.$/)], expect.any(Number)]);
    const csv = await save('CSV로 저장');
    const rows = (csv.text as string).trim().split('\r\n').map((r) => r.replace('\ufeff', '').split(','));
    expect([rows.length, rows[0]!.length, rows[1]!.slice(0, 2), Number(rows[1]![3]).toFixed(2), Number(rows[1]![4]).toFixed(2), rows[1]![9]]).toEqual([3, 11, ['1', '90'], (40 + (Math.PI / 4) * (2 + 0.4468 * 1.5)).toFixed(2), '43.50', '12']);
    const dxf = await save('차례 번호를 적은 전개도 DXF로 저장');
    const x = readDxf((dxf.text as string).replace(/^999\r\n.*\r\n/, ''));
    expect([dxf.tail, x.words.map((v) => `${v.layer} ${v.text}`).sort(), x.entities.filter((e) => e.layer === 'BEND_UP' || e.layer === 'BEND_DOWN').length]).toEqual(['-fold.dxf', ['BEND_ORDER 1', 'BEND_ORDER 2'], 2]);
  });

  it('메뉴의 항목이 대화 상자를 열고, 새 글은 네 언어의 사전에 있다', async () => {
    const app = { ...host, doc: d, fail: () => () => undefined };
    expect(foldItem(app as never).label).toBe('접는 차례…');
    await showFold(app as never);
    await vi.waitFor(() => expect(document.querySelector('dialog.fold')).not.toBeNull());
    closeDialog();
    const missing = ['en', 'de', 'ja', 'zh-CN'].flatMap((l) => ['접는 차례', '백게이지 42.1 mm', '시계 방향으로 90° 돌리기', '굽힘 3의 날개', '45° 접었을 때 펀치에 닿음', '두께의 8배', '힘 약 12 kN(1.2 t)'].filter((s) => translate(s, l) === s).map((s) => `${l} ${s}`));
    expect(missing).toEqual([]);
  });
});
