// @vitest-environment jsdom
/**
 * 590차: 부품 도면 한 벌의 대화 상자(drawset.ts) — 처음에 켜 둔 것, 이름으로 찾아 한꺼번에 끄기, 쪽수와 시간의 말, 저장과 멈추기 · 닫기. 워커는 실제 코드를 구조화 복제로 부른다
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { translate } from '../../site/i18n.mjs';
import { closeDialog } from '../../src/app/dialog';
import { DEFAULT_DISPLAY, Fmt } from '../../src/app/display';
import type { StepDoc } from '../../src/app/doc';
import { lasting, openSet, type SetHost } from '../../src/app/drawset';
import { drawingsItem, showSet } from '../../src/app/projectmenu';
import type { SetFile } from '../../src/app/setjob';
import { load } from '../centercheck';
import { readPdf } from '../pdfread';
import { desk, installWorkers } from '../setcheck';
import { cube, StepText } from '../stepText';

const text = (el: Element | null): string => el?.textContent?.replace(/[\u2066-\u2069]/g, '') ?? '';

describe('590차 부품 도면 한 벌의 대화 상자', () => {
  const saved: SetFile[] = [];
  let d: StepDoc;
  let host: SetHost & { doc: StepDoc | null };
  const hidden = new Set<string>();
  const box = (): HTMLElement => document.querySelector<HTMLElement>('dialog')!;
  const button = (label: string): HTMLButtonElement => [...box().querySelectorAll('button')].find((b) => text(b) === label)!;
  const rows = (): string[] => [...box().querySelectorAll('.set-rows label')].map((r) => `${r.querySelector('input')!.checked ? '켬' : '끔'} ${[...r.querySelectorAll('span')].map(text).join(' ')}`);
  const find = (v: string): void => {
    const input = box().querySelector<HTMLInputElement>('input[type=search]')!;
    input.value = v;
    input.dispatchEvent(new Event('input'));
  };
  const say = (): string => text(box().querySelector('.set-say'));
  const open = async (): Promise<void> => {
    await openSet(host, d);
  };

  beforeAll(async () => {
    await installWorkers();
    // 이름이 같고 크기가 다른 볼트 둘, 판, 형상이 없는 부품
    const w = new StepText();
    const mm = w.context('mm');
    const asm = w.product('asm', [w.ax2([0, 0, 0])], mm, 'SHAPE_REPRESENTATION');
    const list = [['Bolt M6', 3], ['Plate', 20], ['Bolt M6', 4]].map(([name, a]) => w.product(name as string, [cube(w, a as number).solid], mm));
    [list[0]!, list[1]!, list[2]!, list[0]!, w.product('Label', [], mm, 'SHAPE_REPRESENTATION')].forEach((p, i) => w.place(asm, p, w.ax2([i * 50, 0, 0]), `p${i}`));
    d = { ...load(w), name: 'asm.step', density: null, props: { state: 'done' }, selKey: null, items: null } as unknown as StepDoc;
    host = { doc: d, fmt: new Fmt('mm', DEFAULT_DISPLAY, 'ko-KR'), isVisible: (id) => !hidden.has(id), saveDxf: (x) => Promise.resolve(void saved.push(x)), surfacesOf: () => null, touch: false, source: null, measured: () => Promise.resolve(host.doc === d) };
  });
  beforeEach(() => {
    closeDialog();
    hidden.clear();
    saved.length = 0;
    [desk.asked, desk.trouble, host.doc] = [0, null, d];
  });
  afterAll(() => {
    closeDialog();
    vi.unstubAllGlobals();
  });

  it('보이는 부품을 켜 두고(고른 것이 있으면 그것만), 이름이 같은 종류는 한 줄이라 한 번에 끄며, 찾은 줄만 모두 켜고 끈다', async () => {
    hidden.add(d.scene.meshes[1]!.id);
    await open();
    const first = [rows(), say(), text(box().querySelector('.set-pick + .dlg-hint'))];
    find('bolt');
    const met = rows().length;
    button('나온 것 모두 끄기').click();
    find('');
    const off = [rows(), say(), button('도면 저장').disabled];
    find('2');
    button('나온 것 모두 켜기').click();
    const on = [rows(), say()];
    find('없는 이름');
    const none = [text(box().querySelector('.set-none')), button('나온 것 모두 켜기').disabled];
    d.selKey = '0/1';
    await open();
    d.selKey = null;
    expect([first, met, off, on, none, rows()]).toEqual([
      [['켬 1, 3 Bolt M6 ×3', '끔 2 Plate ×1'], '켠 부품 2종 · 적어도 3쪽 · 10초 안쪽', '형상이 없는 부품 1종은 부품표에만 적습니다.'],
      1,
      [['끔 1, 3 Bolt M6 ×3', '끔 2 Plate ×1'], '켠 부품이 없습니다.', true],
      [['켬 2 Plate ×1'], '켠 부품 1종 · 적어도 2쪽 · 10초 안쪽'],
      ['찾는 이름의 부품이 없습니다.', true],
      ['끔 1, 3 Bolt M6 ×3', '켬 2 Plate ×1'],
    ]);
  });

  it('저장하면 상자를 닫고 PDF를 건넨다. 그리는 동안 닫으면 아무것도 남기지 않고, 멈추면 그때까지의 것을 건넨다', async () => {
    await open();
    button('도면 저장').click();
    await vi.waitFor(() => expect(saved).toHaveLength(1), { interval: 2 });
    const whole = [document.querySelector('dialog'), readPdf(saved[0]!.text as string).pages.length, saved[0]!.tail, desk.live];
    await open();
    button('도면 저장').click();
    // 첫 부품을 묻기 전에 닫는다
    const busy = box().querySelector<HTMLElement>('progress')!.closest<HTMLElement>('.flat-box')!.hidden;
    button('').click();
    await vi.waitFor(() => expect(desk.live).toBe(0), { interval: 2 });
    const closed = saved.length;
    // 둘째 부품에서 멈춘다
    desk.asked = 0;
    desk.trouble = (n) => {
      if (n === 2) button('멈추고 그때까지 저장').click();
      return null;
    };
    await open();
    button('도면 저장').click();
    await vi.waitFor(() => expect(saved).toHaveLength(2), { interval: 2 });
    expect([whole, busy, closed, readPdf(saved[1]!.text as string).pages.length, saved[1]!.notes[1], desk.live]).toEqual([[null, 4, '-part-drawings.pdf', 0], false, 1, 2, '멈춰서 부품 2종은 그리지 않았습니다.', 0]);
  });

  it('받는 사이 다른 문서를 열었으면 상자를 열지 않는다. 부품이 없는 문서에서는 항목이 꺼진다', async () => {
    const app = { ...host, doc: d as StepDoc | null, measured: () => Promise.resolve(true), fail: () => () => undefined };
    const gone = showSet(app);
    app.doc = null;
    await gone;
    const none = document.querySelector('dialog');
    const bare = drawingsItem(app).disabled;
    app.doc = d;
    await showSet(app);
    expect([none, bare, drawingsItem(app).disabled, text(box().querySelector('.dlg-title'))]).toEqual([null, true, false, '부품 도면 한 벌']);
  });

  it('594차: 단면은 속이 안 보이는 부품에 저절로가 처음이고, 「도면에 넣을 단면」의 자리는 그 목록이 있는 문서에서만 고를 수 있다', async () => {
    const pick = (): HTMLSelectElement => [...box().querySelectorAll<HTMLSelectElement>('select')].find((x) => [...x.options].some((o) => o.value === 'auto'))!;
    const read = (): [string[], string] => [[...pick().options].map((o) => o.value), pick().value];
    await open();
    const plain = read();
    d.cuts = [{ normal: [0, 0, 1], offset: 1 }] as unknown as NonNullable<StepDoc['cuts']>;
    await open();
    pick().value = 'list';
    pick().dispatchEvent(new Event('change'));
    await open();
    const listed = read();
    delete d.cuts;
    await open();
    const again = read();
    expect([plain, listed, again]).toEqual([[['auto', 'off'], 'auto'], [['auto', 'list', 'off'], 'list'], [['auto', 'off'], 'auto']]);
  });

  it('걸릴 시간의 말과 상자의 앱 글이 네 언어 사전에 있다', async () => {
    expect([3, 12, 54, 70, 400].map(lasting)).toEqual(['10초 안쪽', '약 20초', '약 1분', '약 1분', '약 7분']);
    await open();
    const said = new Set([3, 12, 400].map(lasting));
    const walk = document.createTreeWalker(box(), NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) if (/[가-힣]/.test(n.textContent!)) said.add(n.textContent!.trim());
    for (const el of box().querySelectorAll('[aria-label]')) if (/[가-힣]/.test(el.getAttribute('aria-label')!)) said.add(el.getAttribute('aria-label')!);
    expect([said.size > 30, [...said].flatMap((s) => ['en', 'de', 'ja', 'zh-CN'].filter((l) => /[가-힣]/.test(translate(s, l))).map((l) => `${l} ${s}`))]).toEqual([true, []]);
  });
});
