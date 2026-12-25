// @vitest-environment jsdom
/**
 * 587차: 조립 차례의 목록(stepview.ts)을 버튼 · 메뉴 · 키보드로 고치고, 분해 막대의 단계 글 · 조립 차례 PDF에 넘기는 것 · 최근 문서에 남긴 것이 같은 차례인지. 검사 워커는 실제 본문을 가짜 self로 돌린다
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { translate } from '../../site/i18n.mjs';
import { bomRows, partAsk } from '../../src/app/bom';
import type { StepDoc } from '../../src/app/doc';
import { ExplodeControls } from '../../src/app/explodebar';
import { projectRequest } from '../../src/app/projectrun';
import type { RecentEntry } from '../../src/app/recent';
import { openSteps } from '../../src/app/stepview';
import { camera } from '../centercheck';
import { assemble, type Item } from '../partcheck';

type Handler = ((e: unknown) => void) | null;
const inner: { onmessage: Handler; postMessage: (m: unknown) => void } = { onmessage: null, postMessage: () => {} };
/** 보낸 요청에 곧바로 답하는 워커 */
class Direct {
  static live = 0;
  onmessage: Handler = null;
  constructor() {
    Direct.live++;
  }
  postMessage(m: unknown): void {
    inner.postMessage = (r) => this.onmessage?.({ data: structuredClone(r) });
    inner.onmessage?.({ data: structuredClone(m) });
  }
  terminate(): void {
    Direct.live--;
  }
}
const holes: [number, number, number][] = [[10, 10, 3.3], [90, 10, 3.3]];
const plate = (name: string, z: number, t: number): Item => ({ name, lumps: [{ box: [0, 0, 100, 40], z: [0, t], holes }], at: [[[0, 0, z]]] });
const bolts = (z: number): Item => ({ name: 'Bolt', lumps: [{ r: 3, z: [-z, 0] }, { r: 5.5, z: [0, 4] }], at: holes.map(([x, y]) => [[x, y, z]]) });
/** 부품표의 번호: 1 Base · 2 Gasket · 3 Cover · 4 Bolt */
const items = [plate('Base', 0, 20), plate('Gasket', 20, 1), plate('Cover', 21, 5), bolts(26)];
const docOf = (list: Item[], recentKey: string): StepDoc => ({ ...assemble(list), name: 'gear.step', recentKey, explode: 1, panelTab: 'tree', density: null, vis: { pmiIds: new Set() } }) as unknown as StepDoc;

describe('587차 조립 차례 고치기', () => {
  const rows = new Map<string, RecentEntry & { order?: unknown }>();
  const backend = { entries: () => Promise.resolve([...rows.values()]), touch: (e: RecentEntry) => Promise.resolve(void rows.set(e.id, structuredClone(e))) };
  const said: string[][] = [];
  const body = document.createElement('div');
  let d: StepDoc;
  let c: ExplodeControls;
  /** 분해 막대까지 맞춘 화면 하나 */
  const screen = (doc: StepDoc) => {
    d = doc;
    const sync = (): void => c.sync(d, 'way', true, 'way');
    c = new ExplodeControls(() => {}, undefined, {}, { ready: () => sync(), lost: () => {}, say: () => {}, parts: (x) => Promise.resolve(partAsk(x as never, () => true)), store: () => backend as never, tell: (t) => void said.push(t) });
  };
  /** 분해 막대의 「조립 차례」를 누른 뒤 */
  const open = (): void => {
    const panel = { el: body, setTab: (t: StepDoc['panelTab']) => void (d.panelTab = t), redraw: () => (body.replaceChildren(), d.stepList?.render(body)) };
    openSteps({ explodeOpen: true, toggleExplode: () => {}, setExplodeMode: () => {}, setExplode: () => {}, selectItems: () => {}, togglePanel: () => {}, say: () => {}, stepsPdf: () => {} }, panel as never, d, c.orderFor(d));
  };
  const row = (n: number): HTMLElement => body.querySelectorAll<HTMLElement>('.steps-row')[n - 1]!;
  const list = (): string[] =>
    [...body.querySelectorAll<HTMLElement>('.steps-row')].map((li) =>
      [...[...li.querySelectorAll<HTMLElement>('.steps-row > ul > .steps-part-row')].map((p) => [p.querySelector('.steps-no')!.textContent, p.querySelector('.ftext')!.textContent, p.querySelector('.steps-many')?.textContent].filter(Boolean).join(' ')), ...[...li.querySelectorAll('.steps-warn')].map((p) => p.textContent), ...[li.querySelector<HTMLInputElement>('.steps-note')!.value].filter(Boolean)].join(' · '),
    );
  const ready = (want: string[]) => vi.waitFor(() => expect(list()).toEqual(want), { interval: 2 });
  const press = (n: number, what: string): void => {
    const b = row(n).querySelector<HTMLButtonElement>(`.${what}`)!;
    b.focus();
    b.click();
  };
  const choose = (label: string): void => [...document.querySelectorAll<HTMLElement>('.menu .menu-item')].find((b) => b.textContent === label)!.click();
  const AUTO = ['1 Base · 2 Gasket', '3 Cover', '4 Bolt ×2'];

  beforeAll(async () => {
    vi.stubGlobal('self', inner);
    await import('../../src/worker/check.worker');
    vi.unstubAllGlobals();
    vi.stubGlobal('Worker', Direct);
    document.body.append(body);
    rows.set('gear.step:1', { id: 'gear.step:1', name: 'gear.step', size: 1, time: 1 });
  });
  afterAll(() => {
    vi.unstubAllGlobals();
    body.remove();
  });

  it('앱의 차례에서 시작해 앞뒤를 바꾸고 합치고 옮기고 적으면 목록과 분해 막대가 같은 단계를 말하고, 초점은 고친 단계를 따라간다', async () => {
    screen(docOf(items, 'gear.step:1'));
    open();
    await ready(AUTO);
    expect([row(1).querySelector<HTMLButtonElement>('.steps-up')!.disabled, row(3).querySelector<HTMLButtonElement>('.steps-down')!.disabled]).toEqual([true, true]);
    // 볼트를 덮개보다 먼저: 덮개를 뺄 길이 볼트에 닿는다고만 말한다
    press(3, 'steps-up');
    await ready(['1 Base · 2 Gasket', '4 Bolt ×2', '3 Cover · 번호 3: 곧게 빼는 길이 먼저 놓인 번호 4에 닿습니다.']);
    expect(document.activeElement).toBe(row(2).querySelector('.steps-up'));
    press(3, 'steps-up');
    await ready(AUTO);
    // 볼트 하나만 덮개의 단계로
    press(3, 'steps-many');
    row(3).querySelectorAll<HTMLElement>('.steps-each .steps-move')[0]!.click();
    choose('2단계로');
    await ready(['1 Base · 2 Gasket', '3 Cover · 4 Bolt', '4 Bolt']);
    const note = row(3).querySelector<HTMLInputElement>('.steps-note')!;
    note.value = '10 N·m';
    note.dispatchEvent(new Event('change'));
    await ready(['1 Base · 2 Gasket', '3 Cover · 4 Bolt', '4 Bolt · 10 N·m']);
    press(3, 'steps-join');
    await ready(['1 Base · 2 Gasket', '3 Cover · 4 Bolt ×2 · 10 N·m']);
    // 밀대를 끝까지 밀면 첫 단계, 처음으로 오면 마지막 단계다
    const stage = (t: number): string[] => ((d.explode = t), c.sync(d, 'way', true, 'way'), [c.els[2]!.textContent!, body.querySelector('[aria-current=step]')!.textContent!]);
    expect([stage(1), stage(0.5), stage(0)]).toEqual([['단계 1/2', '1단계'], ['단계 2/2 10 N·m', '2단계'], ['단계 2/2 10 N·m', '2단계']]);
    const lift = (t: number): boolean[] => d.products[0]!.children.map((x) => !!c.moves(d, 'way', t, 'way').get(x.meshIds[0]!)?.[2]);
    expect([lift(0.5), lift(1)]).toEqual([[false, false, true, true, true], [false, true, true, true, true]]);
  });

  it('되돌리기 · 다시 하기 · 앱의 차례로가 버튼과 키보드에서 같고, 되돌린 뒤에도 초점이 목록 안에 남는다', async () => {
    const now = list();
    const key = (k: string, more: KeyboardEventInit = {}): boolean => row(1).querySelector<HTMLElement>('.steps-go')!.dispatchEvent(new KeyboardEvent('keydown', { key: k, ctrlKey: true, bubbles: true, cancelable: true, ...more }));
    expect(key('z')).toBe(false);
    await ready(['1 Base · 2 Gasket', '3 Cover · 4 Bolt', '4 Bolt · 10 N·m']);
    expect((document.activeElement as HTMLElement).className).toContain('steps-undo');
    key('z', { shiftKey: true });
    await ready(now);
    body.querySelector<HTMLElement>('.steps-auto')!.click();
    await ready(AUTO);
    expect(d.order!.steps).toBeNull();
    body.querySelector<HTMLElement>('.steps-undo')!.click();
    await ready(now);
  });

  it('조립 차례 PDF에 같은 단계와 말을 넘기고, 부품표 CSV에 단계를 적는다', () => {
    const { order } = projectRequest(d, d.scene.meshes, camera([1, -1, 1]), { how: 'view', steps: true, hand: d.order!.steps!, parts: partAsk(d as never, () => true) });
    const [base, gasket, cover, ...bolt] = d.products[0]!.children.map((x) => x.meshIds.map((id) => d.scene.meshes.findIndex((m) => m.id === id)));
    const sorted = (l: readonly number[]): number[] => [...l].sort((a, b) => a - b);
    expect(order!.edit!.steps.map((s) => [sorted(s.ids), s.note])).toEqual([[sorted([...base!, ...gasket!]), undefined], [sorted([...cover!, ...bolt.flat()]), '10 N·m']]);
    const { rows: csv } = bomRows(d, { factor: 1, unit: 'mm', num: String } as never);
    const at = csv[0]!.indexOf('끼우는 단계');
    expect(csv.slice(1).map((r) => [r[1], r[at]])).toEqual([['Base', '1'], ['Gasket', '1'], ['Cover', '2'], ['Bolt', '2']]);
  });

  it('다시 열면 그 차례이고, 이름이 같은 고친 파일이면 없어진 부품을 빼고 새 부품을 넣은 단계를 말한다', async () => {
    const now = list();
    await vi.waitFor(() => expect(rows.get('gear.step:1')!.order).toBeTruthy(), { interval: 2 });
    d.order!.stop();
    screen(docOf(items, 'gear.step:1'));
    await c.recall(d, () => true);
    open();
    await ready(now);
    expect(said).toEqual([]);
    d.order!.stop();
    // 고친 파일: 가스켓이 없고 덮개가 내려왔고 옆판이 늘었다
    rows.set('gear.step:2', { id: 'gear.step:2', name: 'gear.step', size: 2, time: 2 });
    const side: Item = { name: 'Side', lumps: [{ box: [0, 0, 5, 40], z: [0, 20] }], at: [[[100, 0, 0]]] };
    screen(docOf([plate('Base', 0, 20), side, plate('Cover', 20, 5), bolts(25)], 'gear.step:2'));
    await c.recall(d, () => true);
    open();
    await vi.waitFor(() => expect(body.querySelectorAll('.steps-news')).toHaveLength(2), { interval: 2 });
    const step = list().findIndex((t) => t.includes('Side')) + 1;
    expect([said, [...body.querySelectorAll('.steps-news')].map((p) => p.textContent)]).toEqual([[['이름이 같은 앞 파일에서 고친 조립 차례를 이어 씁니다.', '이 파일에 없는 부품 1개는 차례에서 뺐습니다.']], ['이 파일에 없는 부품 1개를 뺐습니다: Gasket', `새 부품 번호 2: ${step}단계에 넣었습니다.`]]);
    expect(list().filter((t) => !t.includes('Side') || t.includes('Base')).map((t) => t.replace(' · 2 Side', ''))).toEqual(['1 Base', '3 Cover · 4 Bolt ×2 · 10 N·m']);
    // 목록을 닫으면 워커를 끝낸다
    body.querySelector<HTMLElement>('.steps-close')!.click();
    expect([d.stepList, Direct.live]).toEqual([undefined, 0]);
  });

  it('목록의 글은 다섯 언어로 옮겨진다', () => {
    const text = ['조립 차례', '번호 3: 곧게 빼는 길이 먼저 놓인 번호 4, A에 닿습니다.', '새 부품 번호 2: 3단계에 넣었습니다.', '12단계로', '새 단계로 나누기', '앞 단계와 합치기: 3단계', '할 일: 3단계', '하나씩 보기: Bolt ×4', '옮기기: Bolt', '자리 2', '이 파일에 없는 부품 2개를 뺐습니다:', '고친 조립 차례대로 그렸습니다. 끼우는 방향은 형상에서 셈했습니다.'];
    expect(['en', 'de', 'ja', 'zh-CN'].flatMap((l) => text.filter((t) => /[가-힣]/.test(translate(t, l))).map((t) => `${l} ${t}`))).toEqual([]);
  });
});
