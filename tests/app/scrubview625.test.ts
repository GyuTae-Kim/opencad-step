// @vitest-environment jsdom
/** 625차: 정보를 지운 STEP의 대화 상자(scrubview.ts) — 담을 부품을 고르면 담고 빼는 것과 숨겼는데도 담기는 것을 말하고, 만들어 확인한 뒤에만 저장한다. 고른 것을 바꾸면 만든 것을 버린다. 견주기 워커는 실제 코드를 부른다 */
import { Blob as RealBlob } from 'node:buffer';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { translate } from '../../site/i18n.mjs';
import { closeDialog } from '../../src/app/dialog';
import type { StepDoc } from '../../src/app/doc';
import { stepItems } from '../../src/app/projectmenu';
import { openScrub, type ScrubHost } from '../../src/app/scrubview';
import { load } from '../centercheck';
import { cube, StepText } from '../stepText';

type Handler = ((e: unknown) => void) | null;
const inner: { onmessage: Handler; postMessage: (m: unknown) => void } = { onmessage: null, postMessage: () => {} };
let live = 0;
class Direct {
  onmessage: Handler = null;
  constructor() {
    live++;
  }
  postMessage(m: { file: unknown }): void {
    inner.postMessage = (r) => this.onmessage?.({ data: r });
    // Blob은 jsdom에서 복제되지 않아 그대로 넘긴다
    inner.onmessage?.({ data: { ...structuredClone({ ...m, file: null }), file: m.file } });
  }
  terminate(): void {
    live--;
  }
}

describe('625차 보내기 전에 정보를 지우는 창', () => {
  const saved: Parameters<ScrubHost['saveDxf']>[0][] = [];
  const said = new Set<string>();
  let d: StepDoc;
  let host: ScrubHost;
  const off = new Set<string>();
  const text = (el: Element | null | undefined): string => el?.textContent?.replace(/[\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim() ?? '';
  const box = (): HTMLElement => document.querySelector<HTMLElement>('dialog')!;
  const button = (label: string): HTMLButtonElement | undefined => [...box().querySelectorAll('button')].find((b) => b.textContent === label);
  const choose = (i: number, v: string): void => {
    const el = box().querySelectorAll('select')[i]!;
    el.value = v;
    el.dispatchEvent(new Event('change'));
  };
  const head = (): string[] => [...box().querySelectorAll('.dlg-text b')].map(text);
  const hear = (): void => {
    for (const e of box().querySelectorAll('p, span, b, option, summary, li, button, h2')) if (!e.children.length && !(e as HTMLElement).dir) said.add(text(e));
  };
  const make = async (): Promise<void> => {
    button('만들어서 확인하기')!.click();
    await vi.waitFor(() => expect(button('STEP으로 저장') ?? box().querySelector('.dlg-error:not([hidden])')).toBeTruthy());
    hear();
  };

  beforeAll(async () => {
    vi.stubGlobal('self', inner);
    await import('../../src/worker/compare.worker');
    vi.unstubAllGlobals();
    vi.stubGlobal('Worker', Direct);
    // jsdom의 Blob에는 arrayBuffer가 없다
    vi.stubGlobal('Blob', RealBlob);
    const w = new StepText();
    const mm = w.context('mm');
    const asm = w.product('ACME', [], mm, 'SHAPE_REPRESENTATION');
    const crate = w.product('Crate', [cube(w, 10).solid], mm);
    const gear = w.product('Gear', [cube(w, 3).solid, cube(w, 2, [5, 0, 0]).solid], mm);
    [crate, crate, gear].forEach((p, i) => w.place(asm, p, w.ax2([40 * i, 0, 0]), `u${i}`));
    d = { ...load(w), name: 'acme.step', original: new Blob([w.bytes() as BlobPart]), vis: { on: (id: string) => !off.has(id) } } as unknown as StepDoc;
    host = { doc: d, source: null, saveDxf: (x) => Promise.resolve(void saved.push(x)) };
  });
  afterAll(() => {
    closeDialog();
    vi.unstubAllGlobals();
  });

  it('숨긴 것이 있으면 보이는 부품만 담는 것으로 열리고, 만들어 확인한 뒤 STEP과 이름 표를 저장한다', async () => {
    for (const id of d.products[0]!.children[2]!.meshIds) off.add(id);
    openScrub(host, d);
    const seen: unknown[] = [[box().querySelector('select')!.value, head()[0], button('STEP으로 저장')]];
    hear();
    await make();
    seen.push([head().slice(1), [...box().querySelectorAll('.scrub-done li')].map(text).filter((s) => !s.includes('규격이 정한 낱말'))]);
    button('STEP으로 저장')!.click();
    button('이름 표 저장')!.click();
    const [step, table] = saved.splice(0);
    seen.push([step!.name, step!.type, /ACME|Crate|Gear/i.test(await (step!.text as Blob).text()), table!.name, table!.text, table!.notes[0]!.includes('함께 보내지 마십시오'), live]);
    expect(seen).toEqual([
      ['shown', '담는 부품 1종 2개, 빼는 부품 1개', undefined],
      [['새 파일을 다시 열어 확인했습니다.'], ['assembly.step 새로 적음', expect.stringMatching(/^20.*새로 적음$/), 'OpenCAD STEP 새로 적음', 'Part 001 ×2 새로 적음', 'assembly ×2 새로 적음', '×2 놓인 자리의 번호(1.1부터)']],
      ['assembly.step', 'model/step', false, 'assembly-names.csv', '\ufeff새 이름,원래 이름,제품 번호,담은 자리,뺀 자리\r\nPart 001,Crate,Crate,2,0\r\n,Gear,Gear,0,1\r\n', true, 0],
    ]);
  });

  it('모두를 고르면 숨긴 부품도 담긴다고 하고, 고른 것을 바꾸면 만든 것을 버린다. 원본의 이름이 든 새 이름과 일부만 숨긴 부품도 말한다', async () => {
    choose(0, 'all');
    const seen: unknown[] = [[head(), button('STEP으로 저장')]];
    hear();
    const title = box().querySelector<HTMLInputElement>('input')!;
    title.value = 'acme v2';
    title.dispatchEvent(new Event('input'));
    choose(1, '1');
    await make();
    seen.push([head().slice(2), [...box().querySelectorAll('.scrub-done li')].map(text).filter((s) => s.includes('원본'))]);
    title.value = '';
    title.dispatchEvent(new Event('input'));
    seen.push(button('STEP으로 저장'));
    choose(1, '');
    off.delete(d.products[0]!.children[2]!.meshIds[0]!);
    openScrub(host, d);
    seen.push(head());
    hear();
    expect(seen).toEqual([
      [['담는 부품 2종 3개, 빼는 부품 0개', '화면에서 숨긴 부품 1개도 담깁니다.'], undefined],
      [['새 파일을 다시 열어 확인했습니다.', '새로 적은 이름 가운데 원본에도 있는 글이 있습니다. 「새 파일에 남은 글」에서 확인하십시오.'], ['acme v2.step 새로 적음 · 원본에도 있는 글입니다', 'acme v2 ×2 새로 적음 · 원본에도 있는 글입니다', 'Crate ×2 원본의 이름', 'Gear ×2 원본의 이름']],
      undefined,
      // 627차: 숨긴 바디만 뺀다
      ['담는 부품 2종 3개, 빼는 부품 0개', '바디 일부만 빼는 부품 1개: 바디 1개를 뺍니다.'],
    ]);
  });

  it('626차: 밖에서 보이지 않는 부품을 찾아 까닭과 함께 보이고, 켠 것만 뺀다. 담을 것을 바꾸면 다시 찾게 비운다', async () => {
    off.clear();
    const w = new StepText();
    const mm = w.context('mm');
    const asm = w.product('Box', [], mm, 'SHAPE_REPRESENTATION');
    const at = (p: ReturnType<StepText['product']>, x: [number, number, number], id: string): unknown => w.place(asm, p, w.ax2(x), id);
    const core = w.product('Core', [cube(w, 3).solid], mm);
    at(w.product('Block', [cube(w, 10).solid], mm), [0, 0, 0], 'a');
    // 덩어리 속에 하나, 밖에 하나
    at(core, [3, 3, 3], 'b');
    at(core, [30, 0, 0], 'c');
    const d2 = { ...load(w), name: 'box.step', original: new Blob([w.bytes() as BlobPart]), vis: { on: () => true } } as unknown as StepDoc;
    openScrub({ ...host, doc: d2 }, d2);
    button('밖에서 보이지 않는 부품 찾기')!.click();
    await vi.waitFor(() => expect(box().querySelector('.scrub-seen ul')).toBeTruthy(), { timeout: 10_000 });
    hear();
    const row = (): string[] => [...box().querySelectorAll('.scrub-seen li')].map(text);
    const seen: unknown[] = [[head()[0], row(), head()[1]]];
    await make();
    button('이름 표 저장')!.click();
    seen.push((saved.pop()!.text as string).split('\r\n').slice(1, 3));
    const cb = box().querySelector<HTMLInputElement>('.scrub-seen input')!;
    cb.checked = false;
    cb.dispatchEvent(new Event('change'));
    seen.push([head()[0], button('STEP으로 저장')]);
    choose(0, 'shown');
    seen.push([row(), live]);
    expect(seen).toEqual([
      ['담는 부품 2종 2개, 빼는 부품 1개', ['×1Core 밖으로 난 틈을 찾지 못했습니다.'], '밖에서 보이지 않는 부품 1개, 거의 보이지 않는 부품 0개'],
      ['Part 001,Block,Block,1,0', 'Part 002,Core,Core,1,1'],
      ['담는 부품 2종 3개, 빼는 부품 0개', undefined],
      [[], 0],
    ]);
  });

  it('627차: 바디가 여럿인 부품은 속의 바디만 찾아 빼고, 3D에서 바디로 고른 것도 그 바디만 뺀다', async () => {
    const w = new StepText();
    const mm = w.context('mm');
    const asm = w.product('Box', [], mm, 'SHAPE_REPRESENTATION');
    w.place(asm, w.product('Tank', [cube(w, 10).solid, cube(w, 3, [3, 3, 3]).solid], mm), w.ax2([0, 0, 0]), 'a');
    w.place(asm, w.product('Foot', [cube(w, 2).solid], mm), w.ax2([40, 0, 0]), 'b');
    const d3 = { ...load(w), name: 'tank.step', original: new Blob([w.bytes() as BlobPart]), vis: { on: () => true } } as unknown as StepDoc;
    openScrub({ ...host, doc: d3 }, d3);
    button('밖에서 보이지 않는 부품 찾기')!.click();
    await vi.waitFor(() => expect(box().querySelector('.scrub-seen ul')).toBeTruthy(), { timeout: 10_000 });
    hear();
    const seen: unknown[] = [[head(), [...box().querySelectorAll('.scrub-seen li')].map(text)]];
    await make();
    button('이름 표 저장')!.click();
    seen.push((saved.pop()!.text as string).replace('\ufeff', '').split('\r\n'));
    d3.pick = { kind: 'mesh', id: d3.products[0]!.children[0]!.meshIds[0]! } as never;
    openScrub({ ...host, doc: d3 }, d3);
    hear();
    seen.push([box().querySelector('select')!.value, head(), text(box().querySelector('.flat-rest li'))]);
    choose(0, 'picked');
    seen.push(head());
    expect(seen).toEqual([
      [['담는 부품 2종 2개, 빼는 부품 0개', '바디 일부만 빼는 부품 1개: 바디 1개를 뺍니다.', '밖에서 보이지 않는 부품 0개, 거의 보이지 않는 부품 0개', '다른 바디는 보이는 부품에서, 보이지 않는 바디 1개, 거의 보이지 않는 바디 0개'], ['×1Tank 바디 2 밖으로 난 틈을 찾지 못했습니다.']],
      ['새 이름,원래 이름,제품 번호,담은 자리,뺀 자리,자리마다 뺀 바디', 'Part 001,Tank,Tank,1,0,1', 'Part 002,Foot,Foot,1,0,0', ''],
      ['rest', ['담는 부품 2종 2개, 빼는 부품 0개', '바디 일부만 빼는 부품 1개: 바디 1개를 뺍니다.'], 'Tank / cube · a (1)'],
      ['담는 부품 1종 1개, 빼는 부품 1개', '바디 일부만 빼는 부품 1개: 바디 1개를 뺍니다.'],
    ]);
  });

  it('메뉴의 글과 창의 글이 네 언어에 모두 있다', () => {
    const item = stepItems(host as never, true)[1]!;
    for (const s of [item.label as string, item.title!]) said.add(s);
    const left = ['en', 'de', 'ja', 'zh-CN'].flatMap((l) => [...said].filter((s) => /[가-힣]/.test(translate(s, l))).map((s) => `${l} ${s}`));
    expect([said.size > 30, left]).toEqual([true, []]);
  });
});
