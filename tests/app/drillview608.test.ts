// @vitest-environment jsdom
/**
 * 608차: 드릴 프로그램의 대화 상자(drillview.ts). 구멍을 찾는 워커(check.worker.ts)는 실제 코드를 구조화 복제로 부른다. 지은 글의 셈은 tests/drill608.test.ts
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { translate } from '../../site/i18n.mjs';
import { zipEntries, zipEntryData } from '../../src/archive';
import { closeDialog } from '../../src/app/dialog';
import { DEFAULT_DISPLAY, Fmt } from '../../src/app/display';
import type { StepDoc } from '../../src/app/doc';
import { type DrillHost, openDrill } from '../../src/app/drillview';
import { drillItem, showDrill } from '../../src/app/projectmenu';
import { load, Moved } from '../centercheck';
import { bored } from '../drillcheck';
import { extrude, pts, rect } from '../solids';

type Handler = ((e: unknown) => void) | null;
type Inner = { onmessage: Handler; postMessage: (m: unknown) => void };
let core: Inner;
class Direct {
  static live = 0;
  onmessage: Handler = null;
  constructor() {
    Direct.live++;
  }
  postMessage(m: unknown): void {
    core.postMessage = (r) => this.onmessage?.({ data: structuredClone(r) });
    core.onmessage?.({ data: structuredClone(m) });
  }
  terminate(): void {
    Direct.live--;
  }
}

/** jsdom의 Blob은 arrayBuffer가 없다 */
const unzip = async (b: Blob): Promise<Record<string, string>> => {
  const raw = await new Promise<Uint8Array>((done) => {
    const r = new FileReader();
    r.onload = () => done(new Uint8Array(r.result as ArrayBuffer));
    r.readAsArrayBuffer(b);
  });
  const out: Record<string, string> = {};
  for (const e of zipEntries(raw)) out[e.name] = new TextDecoder().decode(await zipEntryData(raw, e));
  return out;
};

describe('608차 드릴 프로그램의 대화 상자', () => {
  type Saved = { text?: string | Blob; tail?: string; type?: string; notes: string[] };
  const saved: Saved[] = [];
  let d: StepDoc;
  let host: DrillHost;
  const dlg = (): HTMLElement => document.querySelector<HTMLElement>('dialog.drill')!;
  const text = (el: Element | null | undefined): string => el?.textContent?.replace(/[\u2066-\u2069]/g, '') ?? '';
  const all = (sel: string): string[] => [...dlg().querySelectorAll(sel)].map(text);
  const input = (label: string): HTMLInputElement => dlg().querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
  const type = (label: string, v: string): void => {
    input(label).value = v;
    input(label).dispatchEvent(new Event('change'));
  };
  const pick = (label: string, v: string): void => {
    const el = dlg().querySelector<HTMLSelectElement>(`select[aria-label="${label}"]`)!;
    el.value = [...el.options].find((o) => o.textContent === v || o.value === v)!.value;
    el.dispatchEvent(new Event('change'));
  };
  const button = (): HTMLButtonElement => [...dlg().querySelectorAll('button')].find((b) => b.textContent === 'NC 파일로 저장')!;
  const told = (): string => text(dlg().querySelector('.drill-told'));
  const open = async (): Promise<void> => {
    openDrill(host, d);
    await vi.waitFor(() => expect(dlg().querySelector('.drill-told')).not.toBeNull());
  };

  beforeAll(async () => {
    core = { onmessage: null, postMessage: () => {} };
    vi.stubGlobal('self', core);
    await import('../../src/worker/check.worker');
    vi.unstubAllGlobals();
    vi.stubGlobal('Worker', Direct);
    const w = new Moved();
    const mm = w.context('mm');
    const asm = w.product('asm', [w.ax2([0, 0, 0])], mm, 'SHAPE_REPRESENTATION');
    const parts = [
      // 위에서: 나사 밑구멍 Ø6.8 깊이 15 둘, 카운터보어 Ø14가 있는 관통 Ø8, 뒤판이 0.5 mm인 Ø10. 밑에서: Ø5
      w.product('base', [bored(w, [[0, 0], [100, 0], [100, 20], [0, 20]], 60, [
        ...[20, 80].map((x) => ({ face: 2, at: [x, 15] as [number, number], prof: pts([3.4, 0], [3.4, -15], [0, -15]) })), { face: 2, at: [50, 15], prof: pts([7, 0], [7, -8], [4, -8], [4, -20]), to: 0 },
        { face: 2, at: [50, 45], prof: pts([5, 0], [5, -19.5], [0, -19.5]) }, { face: 0, at: [20, 45], prof: pts([2.5, 0], [2.5, -8], [0, -8]) },
      ])], mm),
      w.product('lump', [extrude(w, [rect(0, 0, 30, 20)], 0, 10)], mm),
      w.product('strip', [bored(w, [[0, 0], [60, 0], [60, 5], [0, 5]], 30, [{ face: 2, at: [30, 15], prof: pts([2, 0], [2, -5]), to: 0 }])], mm),
    ];
    [0, 1, 2].forEach((p, i) => w.place(asm, parts[p]!, w.ax2([0, 0, i * 200]), `p${i}`));
    d = { ...load(w), name: 'case.step', vis: { pmiIds: new Set() } } as unknown as StepDoc;
    host = { doc: d, fmt: new Fmt('mm', DEFAULT_DISPLAY, 'ko-KR'), isVisible: () => true, saveDxf: (x) => Promise.resolve(void saved.push(x)) };
  });
  afterAll(() => {
    closeDialog();
    vi.unstubAllGlobals();
  });

  it('구멍이 가장 많은 쪽을 고르고, 없는 값을 말하며, 다 넣으면 도로 읽어 확인한 글을 저장한다', async () => {
    await open();
    expect([Direct.live, all('option').slice(0, 6), all('.drill-holes .set-row')]).toEqual([0, ['base', 'strip', '+Z 쪽에서: 구멍 4개', '−Z 쪽에서: 구멍 2개', '모든 쪽을 한 번에: 쪽마다 프로그램 하나씩', 'X는 부품의 +X 방향'], ['BØ6.8 mm 막힘 15 mm · 평평한 바닥×2', 'CØ8 mm 관통 · 카운터보어 Ø14 mm 깊이 8 mm×1', 'DØ10 mm 막힘 19.5 mm · 평평한 바닥×1']]);
    expect([all('.drill-notes .dlg-error'), told(), button().disabled, dlg().querySelector<HTMLElement>('.drill-text')!.hidden]).toEqual([
      ['D1: 드릴 끝이 뒤로 뚫고 나감'], '넣지 않은 값이 있어 아직 짓지 않았습니다: 센터 드릴 — 회전수 · 이송; 드릴 Ø6.8 mm — 회전수 · 이송; 드릴 Ø8 mm — 회전수 · 이송; 카운터보어 Ø14 mm — 회전수 · 이송 · 머무는 시간 까닭이 있어 뺀 구멍 1개는 뚫지 않습니다. 드릴이 부품의 밑으로 3.403 mm 나옵니다. 그만큼 받침을 비우십시오.', true, true,
    ]);
    for (const t of ['센터 드릴', '드릴 Ø6.8 mm', '드릴 Ø8 mm', '카운터보어 Ø14 mm']) {
      type(`회전수: ${t}`, '1000');
      type(`이송: ${t}`, '120');
    }
    // 넣는 동안 칸이 그대로 있다
    const wait = input('머무는 시간: 카운터보어 Ø14 mm');
    wait.focus();
    type('머무는 시간: 카운터보어 Ø14 mm', '0.3');
    expect([document.activeElement === wait, told().split('.')[0], button().disabled]).toEqual([true, '지은 프로그램을 도로 읽어, 구멍 3개의 자리와 지름과 깊이가 모형과 같고 급속이 살에 닿지 않는 것을 확인했습니다', false]);
    // 나사를 고르면 깊이와 탭의 회전수를 더 묻는다
    pick('B: 탭', 'M8×1.25');
    expect(all('.drill-notes .dlg-error')).toContain('B1, B2: 막힌 구멍의 나사 깊이를 넣으십시오');
    type('B: 나사 깊이', '10');
    expect(told()).toMatch(/^넣지 않은 값이 있어 아직 짓지 않았습니다: 나사 탭 M8×1\.25 — 회전수 까닭/);
    type('회전수: 나사 탭 M8×1.25', '400');
    type('접근 높이', '80');
    expect(text(dlg().querySelector('.dlg-error[role=alert]:not([hidden])'))).toBe('접근 높이는 안전 높이보다 낮아야 합니다.');
    button().click();
    await vi.waitFor(() => expect(saved).toHaveLength(1));
    const nc = saved[0]!.text as string;
    expect([saved[0]!.tail, saved[0]!.type, saved[0]!.notes[0], document.querySelector('dialog.drill')]).toEqual(['-BASE-O1000.nc', 'text/plain', '드릴 프로그램을 저장했습니다: 구멍 3개.', null]);
    expect(nc.split('\r\n').filter((l) => /^(\(NOT|G98|O)/.test(l))).toEqual([
      'O1000 (BASE)', '(NOT DRILLED: D1)', '(NOT IN THIS PROGRAM: A1)', 'G98 G81 X20. Y15. Z-2. R2. F120. (B1)', expect.stringMatching(/^G98 G81 X20\. Y15\. Z-17\.043 R2\. F120\. \(B1\)$/), expect.stringMatching(/^G98 G81 X50\. Y15\. Z-23\.403 R2\. F120\. \(C1\)$/), 'G98 G82 X50. Y15. Z-8. R2. P300 F120. (C1)', 'G98 G84 X20. Y15. Z-13.75 R2. F500. (B1)',
    ]);
  });

  it('쪽과 부품을 바꾸면 넣은 값을 이어 쓰고, 화면의 글은 네 언어로 모두 옮겨진다', async () => {
    const app = { ...host, doc: d, fail: () => () => undefined };
    expect(drillItem(app as never).label).toBe('드릴 프로그램…');
    await showDrill(app as never);
    await vi.waitFor(() => expect(dlg()?.querySelector('.drill-told')).not.toBeFalsy());
    // 닫았다 열어도 고른 나사와 값이 그대로다
    expect([input('B: 나사 깊이').value, button().disabled]).toEqual(['10', false]);
    pick('뚫을 쪽', '−Z 쪽에서: 구멍 2개');
    // 위에서 이미 저장한 관통 구멍은 밑에서는 꺼진 채로 나오고, 켜면 앞서 넣은 회전수를 쓴다
    const through = [...dlg().querySelectorAll<HTMLInputElement>('.drill-holes .set-row input')][1]!;
    expect([all('.drill-holes .set-row').map((s) => s.slice(0, 1)), through.checked, all('.drill-notes')[1], told(), input('회전수: 드릴 Ø8 mm')]).toEqual([['A', 'C'], false, '+Z 쪽의 프로그램에 넣어 저장한 구멍', '넣지 않은 값이 있어 아직 짓지 않았습니다: 드릴 Ø5 mm — 회전수 · 이송', null]);
    through.checked = true;
    through.dispatchEvent(new Event('change'));
    expect(input('회전수: 드릴 Ø8 mm').value).toBe('1000');
    const han = /[\uac00-\ud7a3]/;
    const words = [dlg(), ...dlg().querySelectorAll('*')].filter((e) => !e.closest('.flat-name')).flatMap((e) => [e.getAttribute('aria-label') ?? '', ...[...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.nodeValue!)]).filter((s) => han.test(s) && !/: (센터|드릴|카운터|나사 탭)/.test(s));
    expect(words.length).toBeGreaterThan(60);
    expect(['en', 'de', 'ja', 'zh-CN'].flatMap((l) => [...new Set(words)].filter((s) => han.test(translate(s.trim(), l))).map((s) => `${l} ${s}`))).toEqual([]);
    const parts = [...dlg().querySelectorAll('select')].find((s) => [...s.options].some((o) => o.textContent!.includes('strip')))!;
    parts.value = '1';
    parts.dispatchEvent(new Event('change'));
    type('회전수: 드릴 Ø4 mm', '2000');
    type('이송: 드릴 Ø4 mm', '80');
    expect([told().split(' 확인')[0]!.includes('구멍 1개'), text(dlg().querySelector('.drill-text')).includes('Z-7.202')]).toEqual([true, true]);
  });

  it('609차: 모든 쪽을 고르면 쪽마다 프로그램 하나씩 짓고, 놓는 차례의 표와 함께 ZIP 하나로 저장한다', async () => {
    await open();
    const parts = [...dlg().querySelectorAll('select')].find((s) => [...s.options].some((o) => o.textContent!.includes('strip')))!;
    parts.value = '0';
    parts.dispatchEvent(new Event('change'));
    pick('뚫을 쪽', '모든 쪽을 한 번에: 쪽마다 프로그램 하나씩');
    const cards = (): string[] => all('.drill-seats > li .fold-title');
    // 앞서 넣은 나사와 회전수를 이어 쓴다. 관통 구멍은 카운터보어가 있는 위에서만
    expect([cards(), all('.drill-seats .drill-facts').map((s) => s.replace(/ mm/g, '')), all('.drill-notes .dlg-error'), input('B: 나사 깊이').value]).toEqual([
      ['1. O1000 — +Z 쪽을 위로 · 구멍 3개', '2. O1001 — −Z 쪽을 위로 · 구멍 1개'],
      ['평평한 바닥에 놓음모형에서 원점의 자리: X 0 · Y 0 · Z 20뚫는 구멍: B1, B2, C1드릴이 부품의 밑으로 3.403 나옵니다. 그만큼 받침을 비우십시오.', '평평한 바닥에 놓음 · 앞 놓기에서 기계의 X축 둘레로 180° 돌림모형에서 원점의 자리: X 0 · Y 60 · Z 0뚫는 구멍: A1'],
      ['D1: 드릴 끝이 뒤로 뚫고 나감'], '10',
    ]);
    expect([told().split(':')[0], button()]).toEqual(['넣지 않은 값이 있어 아직 짓지 않았습니다', undefined]);
    type('회전수: 드릴 Ø5 mm', '1500');
    type('이송: 드릴 Ø5 mm', '100');
    // 뒤집은 쪽의 원점만 바꾼다. 카드는 다시 만들지 않는다
    const second = dlg().querySelectorAll<HTMLSelectElement>('.drill-seats select')[3]!;
    second.value = 'tr';
    second.dispatchEvent(new Event('change'));
    expect([second.isConnected, second.value, all('.drill-seats .drill-facts')[1]!.includes('X 100 · Y 0 · Z 0'), told()]).toEqual([true, 'tr', true, '지은 프로그램 2개를 도로 읽어, 구멍 4개의 자리와 지름과 깊이가 모형과 같고 급속이 살에 닿지 않는 것을 확인했습니다. 까닭이 있어 뺀 구멍 1개는 뚫지 않습니다.']);
    const han = /[\uac00-\ud7a3]/;
    const words = [dlg(), ...dlg().querySelectorAll('.drill-seats *, .drill-told *, select *, button')].flatMap((e) => [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.nodeValue!)).filter((s) => han.test(s));
    expect(['en', 'de', 'ja', 'zh-CN'].flatMap((l) => [...new Set(words)].filter((s) => han.test(translate(s.trim(), l))).map((s) => `${l} ${s}`))).toEqual([]);
    saved.length = 0;
    [...dlg().querySelectorAll('button')].find((b) => b.textContent === '모든 프로그램을 ZIP으로 저장')!.click();
    await vi.waitFor(() => expect(saved).toHaveLength(1));
    const zip = await unzip(saved[0]!.text as Blob);
    expect([saved[0]!.tail, saved[0]!.notes[0], Object.keys(zip)]).toEqual(['-BASE-drill.zip', '드릴 프로그램 2개와 놓는 차례의 표(setups.csv)를 ZIP 하나에 담았습니다.', ['O1000.nc', 'O1001.nc', 'setups.csv']]);
    // 뒤집으면 모형의 (20, 45)가 오른쪽 위 원점에서 (−80, −45)다
    expect([zip['O1001.nc']!.split('\r\n').filter((l) => /SETUP|G81/.test(l)), zip['setups.csv']!.split('\r\n').slice(1, 4)]).toEqual([
      ['(SETUP 2 OF 2)', 'G98 G81 X-80. Y-45. Z-2. R2. F120. (A1)', expect.stringMatching(/^G98 G81 X-80\. Y-45\. Z-9\.502 R2\. F100\. \(A1\)$/)],
      ['1,O1000,Z+,평평한 바닥에 놓음,,X+,왼쪽 아래 모서리,0,0,20,G54,3,B1 B2 C1,,3.4034,2 1 3 5 6,', '2,O1001,Z−,평평한 바닥에 놓음,기계의 X축 둘레로 180° 돌림,X+,오른쪽 위 모서리,100,0,0,G54,1,A1,,0,2 7,', ',뚫지 않음,,,,,,,,,,1,D1,,,,드릴 끝이 뒤로 뚫고 나감'],
    ]);
  });
});
