// @vitest-environment jsdom
/**
 * 595차: 부품 도면 한 벌과 가공 견적의 창에서 앞 판을 고르기(revisefield.ts) — 다시 내야 하는 것만 켜지고 줄마다 갈래를 적는지, 견적의 줄과 합에 늘고 준 양이 드는지, 두 창이 읽어 둔 것을 함께 쓰고 빼면 처음대로인지.
 * 읽지 못한 파일과 멈추기. 견주기 워커는 실제 코드다(setcheck.ts)
 */
import { File as NodeFile } from 'node:buffer';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { translate } from '../../site/i18n.mjs';
import { closeDialog } from '../../src/app/dialog';
import { DEFAULT_DISPLAY, Fmt } from '../../src/app/display';
import type { StepDoc } from '../../src/app/doc';
import { openSet, type SetHost } from '../../src/app/drawset';
import { openQuote } from '../../src/app/quoteview';
import { readRevision, revisionFor } from '../../src/app/revise';
import type { SetFile } from '../../src/app/setjob';
import type { Moved } from '../centercheck';
import { type Bore, drilled } from '../holeText';
import { readPdf } from '../pdfread';
import { bytesOf, type Kind, open } from '../revisecheck';
import { desk, installWorkers } from '../setcheck';
import { pts } from '../solids';

const text = (el: Element | null): string => el?.textContent?.replace(/[\u2066-\u2069]/g, '') ?? '';
const hole = (x: number, r: number): Bore => [x, 20, pts([r, 6], [r, 0])];
const plate = (...l: Bore[]) => (w: Moved): number[] => [drilled(w, [100, 40, 6], l)];
// 앞: 판(구멍 하나) 하나, 핀판 둘, 빠질 것. 지금: 새 부품, 판(구멍 둘), 핀판 셋
const PIN: Kind = { name: 'Pin plate', make: plate(hole(50, 5)), at: [[0, 100, 0], [0, 200, 0]], mat: 'SS400' };
const OLD: Kind[] = [{ name: 'Plate', make: plate(hole(20, 3)), mat: 'SS400' }, PIN, { name: 'Shim', make: plate(hole(50, 8)), at: [[0, 400, 0]], mat: 'SS400' }];
const NOW: Kind[] = [{ name: 'Cover', make: plate(), at: [[200, 0, 0]], mat: 'SS400' }, { name: 'Plate', make: plate(hole(20, 3), hole(70, 3)), mat: 'SS400' }, { ...PIN, at: [...PIN.at!, [0, 300, 0]] }];

describe('595차 앞 판을 고른 부품 도면과 견적', () => {
  const saved: SetFile[] = [];
  let d: StepDoc;
  let host: SetHost;
  const old = new NodeFile([bytesOf(OLD)], 'plate_revA.stp') as unknown as File;
  const box = (): HTMLElement => document.querySelector<HTMLElement>('dialog')!;
  const button = (label: string): HTMLButtonElement => [...box().querySelectorAll('button')].find((b) => text(b) === label)!;
  const rows = (): string[] => [...box().querySelectorAll('.set-rows label')].map((r) => `${r.querySelector('input')!.checked ? '켬' : '끔'} ${text(r.querySelector('.set-no'))} ${text(r.querySelector('.set-name'))} ${text(r.querySelector('.set-many'))} ${[...r.querySelectorAll('.set-state')].map(text).join('+')}`.trim());
  const was = (): string => [...box().querySelector('.set-was')!.querySelectorAll('.set-was-name, [role=status], .dlg-error')].map(text).join(' | ');
  /** 파일을 고른 것으로 */
  const choose = (file: File): void => {
    button('앞 판 파일 고르기…').click();
    const input = box().querySelector<HTMLInputElement>('.set-was input[type=file]')!;
    Object.defineProperty(input, 'files', { value: [file] });
    input.dispatchEvent(new Event('change'));
  };
  /** 화면의 앱 글(옮기지 않을 것은 빼고) */
  const words = (): string[] => [...box().querySelectorAll('span, p, button')].flatMap((el) => (el.closest('[data-i18n-ui]') || el.querySelector('span') ? [] : [text(el)])).filter((s) => /[가-힣]/.test(s));
  const untold = (l: readonly string[]): string[] => (['en', 'de', 'ja', 'zh-CN'] as const).flatMap((lang) => l.filter((s) => /[가-힣]/.test(translate(s, lang))).map((s) => `${lang} ${s}`));

  beforeAll(async () => {
    await installWorkers(true);
    const bytes = bytesOf(NOW);
    d = Object.assign(await open(bytes, 'plate_revB.stp'), { original: new NodeFile([bytes], 'plate_revB.stp') as unknown as Blob });
    host = { doc: d, fmt: new Fmt('mm', DEFAULT_DISPLAY, 'ko-KR'), isVisible: () => true, saveDxf: (x) => Promise.resolve(void saved.push(x)), surfacesOf: () => null, touch: false, source: null, measured: () => Promise.resolve(true) };
  });
  afterAll(() => {
    closeDialog();
    vi.unstubAllGlobals();
  });

  it('앞 판을 고르면 새 부품과 모양이 바뀐 부품만 켜고 갈래를 적는다. 저장한 PDF에는 부품표와 그 둘만 들고, 빼면 처음대로 모두 켜진다', async () => {
    await openSet(host, d);
    const first = [rows(), button('바뀐 것만 켜기').hidden];
    choose(old);
    const busy = [text(box().querySelector('.set-was [role=status]')), document.activeElement === button('멈추기')];
    await vi.waitFor(() => expect(box().querySelector('.set-was-name')).not.toBeNull(), { interval: 2 });
    const then = [rows(), was(), button('바뀐 것만 켜기').hidden, document.activeElement === button('앞 판 빼기'), desk.live];
    expect([first, busy, then]).toEqual([
      [['켬 1 Cover ×1', '켬 2 Plate ×1', '켬 3 Pin plate ×3'], true],
      ['앞 판을 읽는 중', true],
      [['켬 1 Cover ×1 새 부품', '켬 2 Plate ×1 모양 바뀜', '끔 3 Pin plate ×3 개수·자리만'], 'plate_revA.stp | 모양이 바뀐 부품 1종 · 새 부품 1종 · 빠진 부품 1종 · 개수나 자리만 바뀐 부품 1종', false, true, 0],
    ]);
    expect(untold(words())).toEqual([]);
    button('나온 것 모두 켜기').click();
    button('바뀐 것만 켜기').click();
    expect(rows().map((r) => r[0])).toEqual(['켬', '켬', '끔']);
    button('도면 저장').click();
    await vi.waitFor(() => expect(saved).toHaveLength(1), { interval: 2 });
    expect([readPdf(saved[0]!.text as string).pages.length, saved[0]!.tail]).toEqual([3, '-changed-parts.pdf']);
  });

  it('견적의 창은 읽어 둔 앞 판을 이어 써서 줄마다와 합에 늘고 준 양을 적는다. CSV에는 빠진 부품의 줄도 든다', async () => {
    await openQuote(host, d);
    await vi.waitFor(() => expect(box().querySelector('.quote-rows')).not.toBeNull(), { interval: 2 });
    const list = [...box().querySelectorAll('.quote-rows li')].map((li) => text(li.querySelector('.quote-was')));
    const total = [...box().querySelectorAll('.quote-total p')].slice(1).map(text);
    expect([was().split(' | ')[0], list.map((s) => s.replace(/ · 부품 무게.*? · /, ' · ')), total.map((s) => s.replace(/(소재|부품) 무게 [^·]*· /g, ''))]).toEqual([
      'plate_revA.stp',
      ['앞 판에서: 새 부품', '앞 판에서: 부품 무게 187.068 g → 185.737 g (−1.332 g) · 자르는 길이 298.85 mm → 317.699 mm (+18.85 mm) · 구멍 수 1 → 2 (+1)', '앞 판에서: 개수 2 → 3 (+1) · 소재 무게 376.8 g → 565.2 g (+188.4 g) · 자르는 길이 622.832 mm → 934.248 mm (+311.416 mm) · 구멍 수 2 → 3 (+1)'],
      ['앞 판과 견준 합: 개수 4 → 5 (+1) · 자르는 길이 1,251.947 mm → 1,531.947 mm (+280 mm) · 구멍 수 4 → 5 (+1)', '앞 판에만 있는 부품: Shim ×1'],
    ]);
    expect(untold(words())).toEqual([]);
    button('견적 표 CSV로 저장').click();
    const csv = (saved[1]!.text as string).split('\r\n');
    // 빠진 Shim: 판 0.1884 kg, 둘레 280과 구멍 16π. 합계는 넷이 다섯으로
    expect([csv.length, ...csv.slice(4, 6).map((l) => [l.split(',').slice(0, 5).join(), l.split(',').slice(-7).join()])]).toEqual([7, [',Shim,Shim,0,SS400', '1,-0.1884,-330.265482,-1,0,,앞 판에만 있는 부품'], [',합계,,5,', '4,0.1884,280,1,0,,']]);
  });

  it('재질이 없는 부품의 밀도를 나중에 고르면 읽어 둔 앞 판의 무게도 그 밀도로 다시 셈한다', async () => {
    const [bare, now] = [OLD, NOW].map((l) => bytesOf(l.map(({ mat: _, ...k }) => k)));
    const doc = await open(now!);
    await readRevision(doc, new NodeFile([bare!], 'bare.stp') as unknown as File, () => Promise.resolve(new NodeFile([now!], 'now.stp') as unknown as Blob), () => {}).done;
    const kg = (): (number | null)[] => [revisionFor(doc)!.kinds.get(2)!.was!.kg, revisionFor(doc)!.gone[0]!.row.kg];
    const none = kg();
    doc.density = 1000;
    // 100 × 40 × 6에서 반지름 3 · 8의 구멍을 뺀 것
    expect([none, kg().map((v) => Math.round(v! * 1e6))]).toEqual([[null, null], [3, 8].map((r) => Math.round(24000 - Math.PI * r * r * 6))]);
  });

  it('STEP이 아닌 파일이면 까닭을 적고 다시 고를 수 있으며, 읽는 도중에 멈추거나 창을 닫으면 워커를 끝낸다', async () => {
    await openSet(host, d);
    button('앞 판 빼기').click();
    expect([rows().map((r) => r[0]), button('바뀐 것만 켜기').hidden]).toEqual([['켬', '켬', '켬'], true]);
    choose(new NodeFile(['not a step file'], 'notes.txt') as unknown as File);
    await vi.waitFor(() => expect(box().querySelector('.set-was .dlg-error')).not.toBeNull(), { interval: 2 });
    expect([was().startsWith('앞 판과 견주지 못했습니다: notes.txt: 파일을 열지 못했습니다.'), desk.live, untold(words().filter((s) => !s.includes('notes.txt')))]).toEqual([true, 0, []]);
    choose(old);
    button('멈추기').click();
    const halted = [desk.live, was(), !!button('앞 판 파일 고르기…')];
    choose(old);
    closeDialog();
    await vi.waitFor(() => expect(desk.live).toBe(0), { interval: 2 });
    expect(halted).toEqual([0, '', true]);
    // 견주기 탭에 견줘 둔 앞 판이 있으면 고르지 않고 그 파일로
    d.compare = { file: old } as never;
    await openSet(host, d);
    button('견주기 탭의 앞 판 쓰기').click();
    await vi.waitFor(() => expect(was().split(' | ')[0]).toBe('plate_revA.stp'), { interval: 2 });
    delete d.compare;
  });
});
