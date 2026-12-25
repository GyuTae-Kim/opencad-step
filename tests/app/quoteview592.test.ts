// @vitest-environment jsdom
/**
 * 592차: 가공 견적의 대화 상자(quoteview.ts) — 워커의 답을 줄로, 값을 넣고 비우기, 부품 끄기, 저장한 CSV · PDF가 화면과 같은지, 다시 열기와 닫기. 워커는 실제 코드를 구조화 복제로 부른다
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { translate } from '../../site/i18n.mjs';
import { closeDialog } from '../../src/app/dialog';
import { DEFAULT_DISPLAY, Fmt } from '../../src/app/display';
import type { StepDoc } from '../../src/app/doc';
import { quoteItem, showQuote } from '../../src/app/projectmenu';
import { openQuote, type QuoteHost } from '../../src/app/quoteview';
import type { SetFile } from '../../src/app/setjob';
import { drilled } from '../holeText';
import { isText, readPdf } from '../pdfread';
import { opened } from '../quotecheck';
import { desk, installWorkers } from '../setcheck';
import { pts, revolve } from '../solids';
import { StepText } from '../stepText';

const text = (el: Element | null): string => el?.textContent?.replace(/[\u2066-\u2069]/g, '') ?? '';

describe('592차 가공 견적의 대화 상자', () => {
  const saved: SetFile[] = [];
  let d: StepDoc;
  let host: QuoteHost & { doc: StepDoc | null };
  const box = (): HTMLElement => document.querySelector<HTMLElement>('dialog')!;
  const button = (label: string): HTMLButtonElement => [...box().querySelectorAll('button')].find((b) => text(b) === label)!;
  const rows = (): string[] => [...box().querySelectorAll('.quote-rows li')].map((li) => `${li.querySelector('input')!.checked ? '켬' : '끔'} ${[...li.querySelectorAll('.set-row > span')].map(text).join(' ')} | ${[...li.querySelectorAll('.quote-more p')].map(text).join(' | ')}`);
  const say = (): string => [...box().querySelectorAll('.quote-total p')].map(text).join(' | ');
  const wrong = (): string | null => {
    const p = box().querySelector<HTMLElement>('.flat-box > .dlg-error')!;
    return p.hidden ? null : text(p);
  };
  const put = (label: string, v: string): void => {
    const input = [...box().querySelectorAll('.fit-field')].find((x) => text(x).startsWith(label))!.querySelector('input')!;
    input.value = v;
    input.dispatchEvent(new Event('change'));
  };

  beforeAll(async () => {
    await installWorkers();
    // 재질이 있는 판(구멍 둘) 둘, 재질이 없는 핀 셋, 형상이 없는 부품
    const w = new StepText();
    const mm = w.context('mm');
    const asm = w.product('asm', [w.ax2([0, 0, 0])], mm, 'SHAPE_REPRESENTATION');
    const plate = w.product('Plate', [drilled(w, [100, 60, 6], [[20, 30, pts([3, 6], [3, 0])], [80, 30, pts([3, 6], [3, 0])]])], mm);
    w.density(plate.pd, 7850, mm);
    const pin = w.product('Pin', [revolve(w, pts([0, 0], [5, 0], [5, 40], [0, 40]))], mm);
    [plate, plate, pin, pin, pin, w.product('Label', [], mm, 'SHAPE_REPRESENTATION')].forEach((p, i) => w.place(asm, p, w.ax2([i * 200, 0, 0]), `p${i}`));
    d = { ...opened(w.bytes()), name: 'asm.step', density: null, props: { state: 'done' }, selKey: null, items: null } as unknown as StepDoc;
    host = { doc: d, fmt: new Fmt('mm', DEFAULT_DISPLAY, 'ko-KR'), isVisible: () => true, saveDxf: (x) => Promise.resolve(void saved.push(x)), touch: false, source: null, measured: () => Promise.resolve(host.doc === d) };
  });
  beforeEach(() => {
    closeDialog();
    saved.length = 0;
    host.doc = d;
  });
  afterAll(() => {
    closeDialog();
    vi.unstubAllGlobals();
  });

  it('부품마다 소재 · 무게 · 자르는 길이 · 구멍을 적고, 비운 값은 없음으로 두며, 넣은 값의 금액만 더한다. 저장한 CSV와 PDF의 금액이 화면과 같다', async () => {
    await openQuote(host, d);
    await vi.waitFor(() => expect(box().querySelector('.quote-rows')).not.toBeNull());
    expect(desk.live).toBe(0);
    expect(rows()).toEqual([
      '켬 1 Plate ×2 | 판 100 × 60 × 6 mm · 소재 무게 282.6 g · 부품 무게 279.937 g · 겉넓이 14,033.097 mm² · 자르는 길이 357.699 mm · 안쪽 윤곽 2곳 · 구멍 2개 | Ø6 관통 6 ×2',
      '켬 2 Pin ×3 | 둥근 봉 Ø10 × 40 mm · 겉넓이 1,413.717 mm² | 밀도 없음',
      '끔 3 Label ×1 | 형상 없음',
    ]);
    expect([say(), [...box().querySelectorAll('.fit-field input')].map((x) => (x as HTMLInputElement).placeholder)]).toEqual(['켠 부품 2종 · 5개 · 소재 무게 합 565.2 g · 부품 무게 합 559.873 g | 무게를 모르는 부품 1종은 뺐습니다. ', ['값 없음', '값 없음', '값 없음', '값 없음', '값 없음', '0']]);

    // 구멍 값만: 핀은 구멍이 없어 0원. 소재 값까지 넣으면 밀도 없는 핀의 금액을 비우고 합에서 뺀다
    put('구멍 1개', '150');
    expect([rows().map((r) => r.split(' | ').pop()), say().split(' | ')[0]!.split(' · ').pop()]).toEqual([['개당 300 · 금액 600', '개당 0 · 금액 0', '금액 없음: 소재를 정하지 못한 형상'], '금액 합 600']);
    put('소재 1 kg', '4000');
    put('여유(한쪽)', '2');
    // (104 × 64 × 6) mm³ × 7850 kg/m³ × 4000 = 1253.99
    expect([rows()[0]!.includes('(여유 넣어 104 × 64 × 6)'), rows().map((r) => r.split(' | ').pop()), say().split(' · ').pop()]).toEqual([true, ['개당 1,553.99 · 금액 3,107.98', '금액 없음: 밀도 없음', '금액 없음: 소재를 정하지 못한 형상'], '금액 합 3,107.98 | 무게를 모르는 부품 1종은 뺐습니다. 금액을 셈하지 못한 부품 1종은 뺐습니다. ']);
    put('굽힘 1곳', '-1');
    const bad = wrong();
    put('굽힘 1곳', '');
    expect([bad, wrong()]).toEqual(['값과 여유는 0이거나 그보다 큰 수입니다. 비우면 값이 없는 것으로 봅니다.', null]);

    button('견적 표 CSV로 저장').click();
    // 저장하면 창이 닫히고, 다시 열면 넣은 값이 그대로다
    expect(document.querySelector('dialog')).toBeNull();
    await openQuote(host, d);
    button('견적 표 PDF로 저장').click();
    const [csv, pdf] = saved as [SetFile, SetFile];
    const lines = (csv.text as string).split('\r\n');
    const head = lines[0]!.split(',');
    expect([csv.tail, lines.length, lines.slice(1).map((l) => l.split(',')).filter((l) => l.length > 1).map((l) => [l[0], l[3], l[6], l[head.indexOf('자르는 금액')], l[head.indexOf('금액')]])]).toEqual(['-quote.csv', expect.any(Number), [['1', '2', '판', '값 없음', '3107.98'], ['2', '3', '둥근 봉', '값 없음', ''], ['', '5', '', '', '3107.98']]]);
    const page = readPdf(pdf.text as string).pages[0]!;
    const words = page.marks.filter(isText).map((x) => x.text);
    expect([pdf.tail, ['1', '2', '1553.99', '3107.98', '3,107.98'].filter((x) => words.includes(x))]).toEqual(['-quote.pdf', expect.arrayContaining(['1', '3,107.98'])]);
  });

  it('다시 열면 워커를 띄우지 않고 앞의 값으로 바로 보이며, 부품을 끄면 합과 파일에서 빠지고 다시 열어도 꺼져 있다. 모두 끄면 저장할 수 없다', async () => {
    await openQuote(host, d);
    expect([!!box().querySelector('progress'), rows()[0]!.split(' | ').pop()]).toEqual([false, '개당 1,553.99 · 금액 3,107.98']);
    const pin = box().querySelectorAll<HTMLInputElement>('.quote-rows input')[1]!;
    pin.checked = false;
    pin.dispatchEvent(new Event('change'));
    const left = say();
    button('견적 표 CSV로 저장').click();
    await openQuote(host, d);
    const again = rows().map((r) => r[0]);
    button('모두 끄기').click();
    expect([left.startsWith('켠 부품 1종 · 2개'), (saved[0]!.text as string).includes('Pin'), again, say(), button('견적 표 PDF로 저장').disabled]).toEqual([true, false, ['켬', '끔', '끔'], '켠 부품이 없습니다.', true]);
    button('모두 켜기').click();
    expect(say().startsWith('켠 부품 3종 · 6개')).toBe(true);
  });

  it('찾는 동안 창을 닫으면 워커를 끝내고, 워커가 죽으면 까닭을 말한다. 그새 다른 문서면 열지 않는다', async () => {
    const other = { ...d, scene: { ...d.scene, meshes: d.scene.meshes.map((m) => ({ ...m })) } } as StepDoc;
    host.doc = other;
    host.measured = () => Promise.resolve(true);
    const real = globalThis.Worker;
    let live = 0;
    vi.stubGlobal('Worker', class {
      onmessage: ((e: unknown) => void) | null = null;
      constructor() {
        live++;
      }
      postMessage({ id }: { id: number }): void {
        queueMicrotask(() => this.onmessage?.({ data: { id, type: 'progress', done: 1, total: 4 } }));
      }
      terminate(): void {
        live--;
      }
    });
    await openQuote(host, other);
    await vi.waitFor(() => expect(box().querySelector('progress')?.value).toBe(0.25));
    const busy = live;
    box().querySelector<HTMLButtonElement>('.dlg-close')!.click();
    expect([busy, live]).toEqual([1, 0]);
    vi.stubGlobal('Worker', class {
      onerror: ((e: unknown) => void) | null = null;
      postMessage(): void {
        queueMicrotask(() => this.onerror?.({ preventDefault: () => {}, message: 'worker died' }));
      }
      terminate(): void {}
    });
    await openQuote(host, other);
    await vi.waitFor(() => expect(text(box().querySelector('[role=alert]'))).toContain('소재와 가공을 찾지 못했습니다:'));
    vi.stubGlobal('Worker', real);
    closeDialog();
    host.measured = () => Promise.resolve(false);
    await openQuote(host, other);
    expect(document.querySelector('dialog')).toBeNull();
    const app = { ...host, doc: d, fail: () => () => undefined };
    expect([quoteItem(app).disabled, quoteItem({ ...app, doc: { ...d, products: [] } as StepDoc }).disabled, typeof showQuote]).toEqual([false, true, 'function']);
  });

  it('네 언어: 화면의 조각과 파일에 적는 말이 모두 옮겨진다', async () => {
    host.measured = () => Promise.resolve(true);
    await openQuote(host, d);
    button('모두 켜기').click();
    // 593차: 이 조립에 없는 비스듬한 끝의 말
    const left = ['끝 각 45° / —', '끝 각', ...box().querySelectorAll('span, p, button, h2')].flatMap((el) => (typeof el === 'string' ? [el] : el.closest('[data-i18n-ui]') || el.querySelector('span') ? [] : [text(el)])).concat([...box().querySelectorAll('[placeholder]')].map((x) => x.getAttribute('placeholder')!)).filter((s) => /[가-힣]/.test(s));
    expect(left.length).toBeGreaterThan(20);
    expect((['en', 'de', 'ja', 'zh-CN'] as const).flatMap((lang) => left.filter((s) => /[가-힣]/.test(translate(s, lang))).map((s) => `${lang} ${s}`))).toEqual([]);
  });
});
