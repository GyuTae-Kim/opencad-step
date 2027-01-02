// @vitest-environment jsdom
/**
 * 589차: 고른 부품의 STEP 저장 대화 상자(stepsave.ts). 견주기 워커는 실제 코드(compare.worker.ts)를 구조화 복제로 부른다
 */
import { Blob as RealBlob } from 'node:buffer';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { translate } from '../../site/i18n.mjs';
import { closeDialog } from '../../src/app/dialog';
import type { StepDoc } from '../../src/app/doc';
import { stepItems } from '../../src/app/projectmenu';
import { chosenNodes, openStepSave, type StepHost } from '../../src/app/stepsave';
import { StepFile } from '../../src/part21';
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

describe('589차 고른 부품의 STEP 저장 대화 상자', () => {
  type Saved = Parameters<StepHost['saveDxf']>[0];
  const saved: Saved[] = [];
  let d: StepDoc;
  let host: { -readonly [K in keyof StepHost]: StepHost[K] };
  const text = (el: Element | null | undefined): string => el?.textContent?.replace(/[\u2066-\u2069]/g, '') ?? '';
  const box = (): HTMLElement => document.querySelector<HTMLElement>('dialog')!;
  const rows = (): string[] => [...box().querySelectorAll('li')].map(text);
  const choose = (i: number, v: string): void => {
    const el = box().querySelectorAll('select')[i]!;
    el.value = v;
    el.dispatchEvent(new Event('change'));
  };
  const press = async (): Promise<Saved> => {
    const n = saved.length;
    [...box().querySelectorAll('button')].find((b) => b.textContent === 'STEP으로 저장')!.click();
    await vi.waitFor(() => expect(saved).toHaveLength(n + 1));
    return saved[n]!;
  };
  const meshes = (...keys: string[]): string[] => keys.flatMap((k) => k.split('/').slice(1).reduce((n, i) => n.children[Number(i)]!, d.products[0]!).meshIds);

  beforeAll(async () => {
    vi.stubGlobal('self', inner);
    await import('../../src/worker/compare.worker');
    vi.unstubAllGlobals();
    vi.stubGlobal('Worker', Direct);
    // jsdom의 Blob에는 arrayBuffer가 없다
    vi.stubGlobal('Blob', RealBlob);
    // 뿌리 → 상자 둘(같은 부품) · 형상 없는 하위 조립(핀) · 형상이 다른 파일에 있는 부품
    const w = new StepText();
    const mm = w.context('mm');
    const at = [0, 50, 100, 150].map((v) => w.ax2([v, 0, 0]));
    const asm = w.product('asm', at, mm, 'SHAPE_REPRESENTATION');
    const crate = w.product('box', [cube(w, 10).solid], mm);
    const sub = w.product('sub', [at[0]!], mm, 'SHAPE_REPRESENTATION');
    const pin = w.product('pin', [cube(w, 3).solid], mm);
    const far = w.product('far', [], mm, 'SHAPE_REPRESENTATION');
    w.place(sub, pin, at[0]!, 'p1');
    [crate, crate, sub, far].forEach((p, i) => w.place(asm, p, at[i]!, `u${i}`));
    d = { ...load(w), name: 'cover.step', original: new Blob([w.bytes() as BlobPart]) } as unknown as StepDoc;
    d.products[0]!.children[3]!.files = [{ name: 'far.stp' }] as never;
    host = { doc: d, source: null, saveDxf: (x) => Promise.resolve(void saved.push(x)) };
  });
  afterAll(() => {
    closeDialog();
    vi.unstubAllGlobals();
  });

  it('하나를 고르면 STEP 하나를 그 이름으로 저장하고, 여럿이면 부품마다 ZIP이거나 한 파일이다. 한 파일이면 자리는 조립에서의 자리로 묶인다', async () => {
    d.selKey = '0/0';
    openStepSave(host, d);
    const seen: unknown[] = [[rows(), box().querySelectorAll('select').length]];
    const one = await press();
    seen.push([one.name, one.type, one.notes, document.querySelector('dialog'), new StepFile(new Uint8Array(await (one.text as Blob).arrayBuffer())).idsOfType('PRODUCT').length]);
    d.selKey = null;
    d.items = { ids: meshes('0/0', '0/1', '0/2/0'), label: '' };
    openStepSave(host, d);
    seen.push([rows(), (await press()).name]);
    openStepSave(host, d);
    choose(1, '1');
    const place = box().querySelector('select')!;
    seen.push([place.value, place.disabled]);
    const all = await press();
    seen.push([all.name, all.notes[0], new StepFile(new Uint8Array(await (all.text as Blob).arrayBuffer())).idsOfType('NEXT_ASSEMBLY_USAGE_OCCURRENCE').length, live]);
    expect(seen).toEqual([
      [['box'], 1],
      ['box.step', 'model/step', ['부품 1개를 STEP으로 저장했습니다.'], null, 1],
      [['box ×2', 'pin'], 'cover-parts.zip'],
      ['1', true],
      ['cover-parts.step', '부품 2개를 STEP으로 저장했습니다.', 3, 0],
    ]);
  });

  it('형상이 다른 파일에 있는 부품은 그렇다고 말하고, 그것뿐이면 저장하지 않는다. 고른 마디 아래의 것은 따로 세지 않는다', () => {
    const doc = (over: Partial<StepDoc>): StepDoc => ({ ...d, selKey: null, items: null, ...over }) as StepDoc;
    const said: unknown[] = [];
    for (const key of ['0', '0/3']) {
      openStepSave(host, doc({ selKey: key }));
      said.push([rows(), [...box().querySelectorAll('button.primary')].length, [...box().querySelectorAll('p')].map(text).filter((t) => /다른 파일|이 파일에/.test(t))]);
    }
    const nested = doc({ items: { ids: meshes('0/2/0'), label: '' } as never });
    nested.products[0]!.children[2]!.meshIds.push('own');
    nested.items!.ids.push('own');
    said.push(chosenNodes(nested).map((n) => n.name));
    nested.products[0]!.children[2]!.meshIds.pop();
    expect(said).toEqual([
      [['asm', 'far'], 1, ['형상이 다른 파일에 있어 담지 못하는 부품 1개:']],
      [['far'], 0, ['고른 부품의 형상이 이 파일에 없습니다. 형상이 든 부품 파일을 함께 여십시오.', '형상이 다른 파일에 있어 담지 못하는 부품 1개:']],
      ['sub'],
    ]);
  });

  it('저장하는 사이 다른 문서를 열었거나 창을 닫았으면 건네지 않고, 워커가 멈추면 그 자리에 말하고 다시 누를 수 있다', async () => {
    const n = saved.length;
    d.selKey = '0/0';
    const w = { onmessage: null as Handler, onerror: null as Handler, sent: 0 };
    vi.stubGlobal('Worker', class {
      set onmessage(f: Handler) { w.onmessage = f; }
      set onerror(f: Handler) { w.onerror = f; }
      postMessage(m: { id: number }): void { w.sent = m.id; }
      terminate(): void {}
    });
    openStepSave(host, d);
    const go = [...box().querySelectorAll('button')].find((b) => b.textContent === 'STEP으로 저장')!;
    go.click();
    await vi.waitFor(() => expect(w.sent).toBeGreaterThan(0));
    const busy = [go.disabled, text(box().querySelector('[role=status]:not([hidden])'))];
    w.onerror!({ preventDefault: () => {}, message: '' });
    const after = [go.disabled, text(box().querySelector('[role=alert]:not([hidden])'))];
    w.sent = 0;
    go.click();
    await vi.waitFor(() => expect(w.sent).toBeGreaterThan(0));
    host.doc = null;
    w.onmessage!({ data: { id: w.sent, type: 'extracted', result: { name: 'x.step', parts: 1 } } });
    host.doc = d;
    closeDialog();
    vi.stubGlobal('Worker', Direct);
    expect([busy, after, saved.length]).toEqual([[true, '원본에서 부품을 옮기는 중… 0%'], [false, 'STEP으로 저장하지 못했습니다: 저장하던 워커가 멈췄습니다(메모리가 모자랄 수 있습니다)'], n]);
  });

  it('메뉴 항목과 대화 상자의 글이 네 언어 사전에 있다', async () => {
    d.selKey = null;
    d.items = { ids: meshes('0/0', '0/2/0'), label: '' } as never;
    const item = stepItems({ ...host, fail: () => () => undefined }, true)[0]!;
    item.run!();
    await vi.waitFor(() => expect(document.querySelector('dialog')).not.toBeNull());
    const said = new Set([item.label, item.title!]);
    const read = (): void => {
      const walk = document.createTreeWalker(box(), NodeFilter.SHOW_TEXT);
      for (let t = walk.nextNode(); t; t = walk.nextNode()) if (/[가-힣]/.test(t.textContent!)) said.add(t.textContent!.trim());
    };
    read();
    for (const n of saved) for (const t of n.notes) said.add(t);
    openStepSave(host, { ...d, selKey: '0/3', items: null } as StepDoc);
    read();
    const left = ['en', 'de', 'ja', 'zh-CN'].flatMap((lang) => [...said].filter((s) => /[가-힣]/.test(translate(s, lang))).map((s) => `${lang} ${s}`));
    expect([said.size, left, stepItems(host as never, false)[0]!.disabled]).toEqual([17, [], true]);
  });
});
