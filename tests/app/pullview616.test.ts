// @vitest-environment jsdom
/**
 * 616차: 제품 탭의 「이 부품을 빼려면」(pulltool.ts · pullview.ts · pullpaper.ts) — 단추로 열기, 걸음의 줄과 앞 · 다음, 3D의 자세와 숨김 · 색 · 화살, 고르는 칸, 거꾸로 조립하는 차례, CSV · PDF, 움직여 보기와 자리를 나눠 쓰기, 네 언어의 글
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Mesh3d } from 'opencad-viewer3d/types';
import { translate } from '../../site/i18n.mjs';
import { DEFAULT_DISPLAY, Fmt } from '../../src/app/display';
import { sceneNow, spread, type StepDoc } from '../../src/app/doc';
import type { LookInput } from '../../src/app/looks';
import type { PanelHost } from '../../src/app/panel';
import '../../src/app/pullpaper';
import { pullTool } from '../../src/app/pulltool';
import '../../src/app/pullview';
import { Kit, plate, rod, through } from '../fitcheck';
import { isText, readPdf } from '../pdfread';
import { hexBolt } from '../pullcheck';
import { installWorkers } from '../setcheck';

const text = (el: Element | null | undefined): string => (el?.textContent ?? '').replace(/[\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim();
interface File { text: string | Blob; tail: string; notes: string[] }
const FOUR = [[-40, -20], [40, -20], [40, 20], [-40, 20]] as const;

describe('616차 이 부품을 빼려면의 칸', () => {
  let d: StepDoc;
  const panel = document.createElement('div');
  const saved: File[] = [];
  const meshes = new Map<string, Mesh3d>();
  const pane = (): HTMLElement => panel.querySelector<HTMLElement>('section.lift')!;
  const button = (label: string): HTMLButtonElement => [...panel.querySelectorAll('button')].find((b) => text(b) === label)!;
  const rows = (): HTMLElement[] => [...pane().querySelectorAll<HTMLElement>('[role=list][aria-label="빼는 차례"] > [role=listitem]')];
  const bar = (): string => text(pane().querySelector('.move-bar [role=status]'));
  const pick = (...no: number[]): void => void Object.assign(d, { items: { ids: no.map((i) => d.scene.meshes[i]!.id), label: '' }, selKey: null, pick: null, body: no.length === 1 ? d.scene.meshes[no[0]!]!.id : null });
  /** 앱이 거는 겉모습: 숨긴 것 · 옮긴 것 · 물들인 것의 수 */
  const looks = (): number[] => {
    const x = d.move!.looks({ items: [], products: [], opacity: new Map(), dim: null, partColors: false } as LookInput);
    return [[...x.opacity.values()].filter((v) => v === 0).length, x.poses?.size ?? 0, x.tint?.size ?? 0];
  };
  const save = async (label: string): Promise<File> => {
    const n = saved.length;
    button(label).click();
    await vi.waitFor(() => expect(saved.length).toBe(n + 1));
    return saved[n]!;
  };

  beforeAll(async () => {
    localStorage.clear();
    await installWorkers(false, false, false, false, false, false, false, false, true);
    // 볼트 넷으로 밑판 밑에 매단 판과, 밑판의 구멍에 꽂혀 매단 판에 선 핀 하나
    const k = new Kit().add('밑판', plate([120, 80, 10], ...FOUR.map(([x, y]) => [x, y, through(3.3, 10)] as never), [0, 0, through(5, 10)]), [0, 0, 100]).add('매단판', plate([110, 70, 20], ...FOUR.map(([x, y]) => [x, y, through(3, 20)] as never)), [0, 0, 80]).add('핀', rod(5, 30), [0, 0, 100]);
    const b = k.part('볼트', hexBolt(3, 25, 10, 4));
    for (const [x, y] of FOUR) k.put(b, [x, y, 85]);
    d = { ...k.load(), name: 'hung.step', density: 7850, props: { state: 'done', ids: new Set(), pending: new Set() }, explode: 0, items: null, selKey: null, pick: null, body: null } as unknown as StepDoc;
    const cam = { yaw: 0, pitch: 0, distance: 100, target: [0, 0, 0], fovY: 0.6, projection: 'perspective', near: 1, far: 1000 };
    const viewer = { getCamera: () => ({ ...cam }), setCamera: () => {}, canvas: { clientWidth: 800, clientHeight: 600 }, setMesh: (m: Mesh3d) => void meshes.set(m.id, m), removeMesh: (id: string) => void meshes.delete(id), setItemLooks: () => {}, renderImage: () => { throw new Error('그리지 못함'); }, gridVisible: false };
    const host = {
      fmt: new Fmt('mm', DEFAULT_DISPLAY, 'ko-KR'), isVisible: () => true, viewer, drawMarks: () => void d.pull?.marks(viewer as never), reposed: () => void d.pull?.marks(viewer as never), applyLooks: () => {}, collapseExplode: () => void (d.explode = 0), fail: () => () => undefined, toast: () => {},
      saveDxf: (x: File) => Promise.resolve(void saved.push(x)),
    } as unknown as PanelHost;
    const tools = document.createElement('div');
    const tree = document.createElement('section');
    tree.className = 'prop-group';
    tree.append(tools);
    panel.className = 'panel-body';
    panel.append(tree);
    document.body.append(panel);
    pullTool(d, host, tools);
    button('이 부품을 빼려면').click();
    await vi.waitFor(() => expect(text(pane().querySelector('[role=status]'))).toBe('뺄 부품을 3D나 나무에서 고른 뒤 「고른 부품으로」를 누르십시오.'));
    pick(1);
    button('고른 부품으로').click();
    await vi.waitFor(() => expect(rows().length).toBe(2));
  });
  afterAll(() => {
    vi.unstubAllGlobals();
    panel.remove();
  });

  it('고른 부품에서 거꾸로: 볼트 넷을 풀고 판을 뺀다. 줄마다 방향 · 거리 · 공구 · 무게와, 볼트를 다 풀면 떨어진다는 것', () => {
    const say = rows().map(text);
    expect([text(pane().querySelector('.move-say')), say[0]!.includes('볼트 풀기×4'), say[0]!.includes('방향 +Z · 벗어나기까지 25.5 mm'), /소켓 한 바퀴를 막힘 없이 돎/.test(say[0]!), /받치는 것이 없어 떨어짐 2\. 매단판 · [\d.]+ kg끼움뿐이라 미끄러져 떨어질 수 있음 3\. 핀/.test(say[0]!)]).toEqual(['먼저 풀 볼트 4개 · 먼저 뺄 것 0개', true, true, true, true]);
    expect([/^2\. 고른 부품 빼기2\. 매단판방향 −Z/.test(say[1]!), text(pane()).includes('움직이지 않을 것(가장 무겁거나 큰 것): 2. 매단판')]).toEqual([true, false]);
  });

  it('앞 · 다음으로 넘기면 나오는 것만 옮겨지고 이미 나간 것은 보이지 않으며 화살이 선다. 제자리로 돌리면 그대로다', () => {
    expect([bar(), d.move!.posed, spread(d), meshes.size]).toEqual(['제자리', false, false, 0]);
    button('다음 걸음').click();
    expect([bar(), looks(), spread(d), meshes.size, text(document.activeElement)]).toEqual(['걸음 1 / 2', [0, 4, 6], 'moved', 1, '다음 걸음']);
    button('다음 걸음').click();
    const z = (i: number): number => sceneNow(d).meshes[i]!.matrix?.[14] ?? 0;
    expect([bar(), looks(), z(1) < (d.scene.meshes[1]!.matrix?.[14] ?? 0), z(0) === (d.scene.meshes[0]!.matrix?.[14] ?? 0), button('다음 걸음').disabled]).toEqual(['걸음 2 / 2', [4, 1, 1], true, true, true]);
    button('제자리로').click();
    expect([bar(), meshes.size, sceneNow(d) === d.scene]).toEqual(['제자리', 0, true]);
    rows()[1]!.querySelector('button')!.click();
    expect([bar(), rows()[1]!.querySelector('button')!.getAttribute('aria-pressed')]).toEqual(['걸음 2 / 2', 'true']);
    d.move!.rest();
    expect(bar()).toBe('제자리');
  });

  it('조립하는 차례로 보면 거꾸로 서고, 떨어질 것은 받칠 것이 된다', () => {
    const box = pane().querySelector<HTMLInputElement>('label.check input')!;
    box.checked = true;
    box.dispatchEvent(new Event('change'));
    const say = rows().map(text);
    expect([say[0]!.startsWith('1. 제자리에 넣기2. 매단판방향 +Z'), say[1]!.startsWith('2. 볼트 조이기×4'), say[1]!.includes('이것을 넣을 때까지 받칠 것: 2. 매단판')]).toEqual([true, true, true]);
    button('다음 걸음').click();
    expect([bar(), looks()[0]]).toEqual(['걸음 1 / 2', 4]);
    button('제자리로').click();
    const again = pane().querySelector<HTMLInputElement>('label.check input')!;
    again.checked = false;
    again.dispatchEvent(new Event('change'));
  });

  it('CSV와 PDF에도 같은 걸음이 있고 보이지 않는 글자가 없다', async () => {
    const csv = String((await save('CSV로 저장')).text).replace(/^\ufeff/, '').trim().split('\r\n').map((x) => x.split(','));
    expect([csv.length, csv.map((r) => r.length), csv[1]!.slice(0, 3), csv[2]!.slice(0, 3), csv[1]!.slice(5, 10)]).toEqual([3, [14, 14, 14], ['1', '2', '볼트 풀기'], ['2', '1', '고른 부품 빼기'], ['4', '0', '0', '1', '25.5']]);
    const { pages } = readPdf(String((await save('그림과 표 PDF로 저장')).text));
    const words = pages.flatMap((p) => p.marks.filter(isText).map((m) => m.text)).join('');
    expect([pages.length > 0, /[\u200b-\u200f\u2066-\u2069]/.test(words), bar()]).toEqual([true, false, '제자리']);
  });

  it('움직이지 않을 것 · 없는 것 · 떼지 않을 것을 고르면 다시 찾는다. 글은 네 언어로 모두 옮겨지고, 닫으면 자리를 비운다', async () => {
    d.items = null;
    d.body = null;
    button('고른 부품을 없는 것으로').click();
    expect(text(pane().querySelector('[role=alert]:not([hidden])'))).toBe('3D나 나무에서 부품을 고른 뒤 누르십시오.');
    pick(0, 1);
    button('고른 부품들을 떼지 않음').click();
    await vi.waitFor(() => expect(text(pane())).toContain('떼지 않는 것이라 함께 나옴:'));
    const left = new Set<string>();
    const names = ['밑판', '매단판', '핀', '볼트'];
    const own = (s: string): boolean => names.some((n) => new RegExp(`^(\\d+\\. ${n}( ×\\d+)?(, )?)+$`).test(s) || s === n) || /^(\d+\. (밑판|매단판|핀|볼트)( ×\d+)?(, |$))+/.test(s);
    const check = (s: string | null): void => {
      const v = (s ?? '').replace(/[\u2066-\u2069]/g, '').trim();
      if (/[가-힣]/.test(v) && !own(v)) for (const lang of ['en', 'de', 'ja', 'zh-CN']) if (/[가-힣]/.test(translate(v, lang).replace(/\d+\. (밑판|매단판|핀|볼트)/g, ''))) left.add(`${lang}: ${v}`);
    };
    const scan = (): void => {
      const walk = document.createTreeWalker(panel, NodeFilter.SHOW_TEXT);
      for (let x = walk.nextNode(); x; x = walk.nextNode()) check(x.textContent);
      for (const e of panel.querySelectorAll('[title], [aria-label]')) for (const s of [e.getAttribute('title'), e.getAttribute('aria-label')]) check(s);
    };
    scan();
    button('떼어도 됨').click();
    await vi.waitFor(() => expect(rows().length).toBe(2));
    scan();
    expect([...left]).toEqual([]);
    button('닫기').click();
    expect([d.pull, d.move, pane(), document.activeElement === button('이 부품을 빼려면')]).toEqual([undefined, undefined, null, true]);
  });
});
