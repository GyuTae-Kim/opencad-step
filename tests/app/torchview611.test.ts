// @vitest-environment jsdom
/**
 * 611차: 용접 표의 「토치가 들어가는지 보기」(torchview.ts) — 이음마다의 줄과 구간, 3D에 겹친 토치와 색, 치수를 고치면 다시 셈하기, 용접 표에서 이음을 끄고 쪽을 바꾸면 줄만 고치기, 브라우저에 남기기, CSV · PDF, 네 언어. 셈은 실제 워커의 코드이고, 답은 tests/torch611.test.ts
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Mesh3d } from 'opencad-viewer3d/types';
import { translate } from '../../site/i18n.mjs';
import { DEFAULT_DISPLAY, Fmt } from '../../src/app/display';
import type { StepDoc } from '../../src/app/doc';
import type { FitsHost } from '../../src/app/fitsview';
import type { PanelHost } from '../../src/app/panel';
import '../../src/app/torchpaper';
import '../../src/app/torchview';
import { weldView } from '../../src/app/weldview';
import { Kit, plate } from '../fitcheck';
import { isText, readPdf } from '../pdfread';
import { installWorkers } from '../setcheck';

const text = (el: Element | null | undefined): string => (el?.textContent ?? '').replace(/[\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim();
type File = Parameters<FitsHost['saveDxf']>[0];

describe('611차 용접 토치의 칸', () => {
  let d: StepDoc;
  let host: PanelHost & FitsHost;
  const panel = document.createElement('div');
  const saved: File[] = [];
  const meshes = new Map<string, Mesh3d>();
  const pane = (): HTMLElement => panel.querySelector<HTMLElement>('.torch')!;
  const button = (label: string): HTMLButtonElement => [...panel.querySelectorAll('button')].find((b) => text(b) === label)!;
  const rows = (): HTMLElement[] => [...pane().querySelectorAll<HTMLElement>('[aria-label="용접 토치"] > [role=listitem]')];
  const row = (r: HTMLElement): string => [r.querySelector('button'), r.querySelector('.vol-line')].map(text).join(' | ');
  const told = (): string => text(pane().querySelector('[role=status]'));
  const settled = (): Promise<void> => vi.waitFor(() => expect([pane()?.classList.contains('wrench-old'), !!pane()?.querySelector('[role=listitem]')]).toEqual([false, true]));
  const field = (label: string): HTMLInputElement => [...pane().querySelectorAll('.fit-field')].find((q) => text(q).startsWith(label))!.querySelector('input')!;
  const type = (label: string, v: string): void => {
    const el = field(label);
    el.value = v;
    el.dispatchEvent(new Event('change'));
  };

  beforeAll(async () => {
    localStorage.clear();
    await installWorkers(false, false, false, false, true);
    // 판에 세운 리브와, 그 앞을 14 mm 띄워 막은 벽
    const k = new Kit().add('판', plate([90, 90, 6])).add('리브', plate([24, 6, 30]), [0, 0, 6]).add('벽', plate([80, 4, 60]), [0, 19, 6]);
    d = { ...k.load(), name: 'torch.step', density: null, props: { state: 'done' }, explode: 0, items: null } as unknown as StepDoc;
    const cam = { yaw: 0, pitch: 0, distance: 100, target: [0, 0, 0], fovY: 0.6, projection: 'perspective', near: 1, far: 1000 };
    const viewer = { getCamera: () => ({ ...cam }), canvas: { clientWidth: 800, clientHeight: 600 }, flyTo: vi.fn(), itemLook: () => undefined, project: () => ({ onScreen: true }), setMesh: (m: Mesh3d) => void meshes.set(m.id, m), removeMesh: (id: string) => void meshes.delete(id), setItemLooks: () => {}, renderImage: () => { throw new Error('그리지 못함'); }, setGridVisible: () => {}, setTheme: () => {} };
    host = {
      fmt: new Fmt('mm', DEFAULT_DISPLAY, 'ko-KR'), isVisible: () => true, viewer, isolated: false, isolateSelection: () => true, selectItems: () => void (d.items = null), paint: () => {},
      showFaces: (faces: Map<string, number[]>, label: string) => void (d.items = { ids: [...faces.keys()], label, ranges: true }),
      measured: () => Promise.resolve(true), saveDxf: (x: File) => Promise.resolve(void saved.push(x)), drawMarks: () => void [d.weld?.marks(viewer as never), d.torch?.marks(viewer as never)], fail: () => () => undefined, say: () => undefined,
    } as unknown as PanelHost & FitsHost;
    const tools = document.createElement('div');
    const tree = document.createElement('section');
    tree.className = 'prop-group';
    tree.append(tools);
    panel.className = 'panel-body';
    panel.append(tree);
    document.body.append(panel);
    weldView(d, host, tools);
    button('용접 표').click();
    await vi.waitFor(() => expect(button('토치가 들어가는지 보기')).toBeTruthy());
    button('토치가 들어가는지 보기').click();
    await settled();
  });
  afterAll(() => {
    panel.remove();
    vi.unstubAllGlobals();
  });

  it('용접 표와 같은 번호로 이음마다 답하고, 줄을 누르면 토치와 막는 부품을 3D에 겹친다', () => {
    const weld = [...panel.querySelectorAll('.weld-line .link-btn')].map((b) => text(b));
    // 한쪽만 용접하면 댈 수 있는 쪽을 고른다: 막힌 쪽이 아니라 반대쪽이다
    expect([rows().map((r) => text(r.querySelector('button'))).sort(), rows().map((r) => /끝까지 댈 수 있음/.test(row(r)))]).toEqual([weld.sort(), rows().map(() => true)]);
    expect([...meshes.keys()].filter((k) => k.startsWith('torch'))).toEqual(['torch-ok']);
    const rib = rows().find((r) => /리브/.test(row(r)))!;
    rib.querySelector('button')!.click();
    const sides = [...pane().querySelectorAll('.wrench-more .wrench-tool')].map(text);
    expect([sides.filter((s) => s.endsWith('댈 수 없음')).length, sides.filter((s) => s.endsWith('댈 수 있음')).length >= 1, text(pane().querySelector('.wrench-no'))]).toEqual([1, true, expect.stringMatching(/^0 ~ 24 mm — 댈 수 없음.*이 부품을 놓기 전이면 됨: #\d 벽$/)]);
    expect(meshes.has('torch-tool')).toBe(true);
    pane().querySelector<HTMLElement>('.wrench-no .wrench-tool')!.click();
    expect([[...meshes.keys()].filter((k) => k.startsWith('torch')).sort(), text(document.activeElement).endsWith('댈 수 없음')]).toEqual([['torch-hit-0', 'torch-ok', 'torch-tool'], true]);
  });

  it('용접 표에서 양쪽으로 바꾸거나 이음을 끄면 다시 셈하지 않고 줄을 고치고, 차례와 색을 함께 바꾼다', () => {
    const all = panel.querySelector('[aria-label="켠 이음 모두에"]')!.querySelector('select')!;
    all.value = 'all';
    all.dispatchEvent(new Event('change'));
    const rib = rows().find((r) => /리브/.test(row(r)))!;
    expect([row(rib), told()]).toEqual([expect.stringMatching(/부품을 놓기 전에 용접해야 함 · 댈 수 있는 길이 24 \/ 48 mm .*뒤에 놓을 부품: #\d 벽$/), expect.stringContaining('부품을 놓기 전에 용접할 이음')]);
    expect([...meshes.keys()].filter((k) => k.startsWith('torch-')).includes('torch-no')).toBe(true);
    // 벽과 판의 이음도 리브 쪽은 리브를 놓기 전이라야 한다: 서로 먼저다
    expect(text(pane())).toContain('서로 먼저 용접해야 해 차례로는 풀리지 않는 이음: 1, 2');
    const flip = (): void => panel.querySelector<HTMLInputElement>('.weld-line input[type=checkbox]')!.click();
    const n = rows().length;
    flip();
    expect(rows().length).toBe(n - 1);
    flip();
    expect(rows().length).toBe(n);
  });

  it('치수를 고치면 다시 셈하고 이 브라우저에 남긴다. 틀린 값은 까닭을 말한다. 저장한 파일과 글은 네 언어로 옮겨진다', async () => {
    type('목이 굽은 각', '130');
    expect(text(pane().querySelector('[role=alert]'))).toBe('목이 굽은 각은 0°에서 120°까지입니다.');
    // 이음에 5 mm까지 다가가면 지름 22의 노즐은 두 판 사이에 서지 못한다: 어느 쪽에서도 안 된다
    type('노즐 끝에서 이음까지', '5');
    await settled();
    expect([rows().filter((r) => !/댈 수 없음 · 댈 수 있는 길이 0 .*용접할 두 부품에 막힘: #\d/.test(row(r))).map(row), JSON.parse(localStorage.getItem('opencad-step.torch')!)]).toEqual([[], { reach: 5 }]);
    const han = /[\uac00-\ud7a3]/;
    const words = [...new Set([...pane().querySelectorAll('*')].flatMap((e) => [e.getAttribute('aria-label') ?? '', e.getAttribute('title') ?? '', ...[...e.childNodes].filter((q) => q.nodeType === 3).map((q) => q.nodeValue!)]).filter((s) => han.test(s) && !/^(판|리브|벽)$|#\d/.test(s.trim())))];
    expect([words.length > 30, ['en', 'de', 'ja', 'zh-CN'].flatMap((l) => words.filter((s) => han.test(translate(s.trim(), l))).map((s) => `${l} ${s}`))]).toEqual([true, []]);
    button('처음 치수로 되돌리기').click();
    await settled();
    expect([localStorage.getItem('opencad-step.torch'), field('노즐 끝에서 이음까지').value]).toEqual(['{}', '15']);
    button('용접 토치 CSV로 저장').click();
    await vi.waitFor(() => expect(saved).toHaveLength(1));
    const csv = (saved[0]!.text as string).split('\r\n').filter(Boolean);
    expect([saved[0]!.tail, csv[0]!.split(',').length, csv.filter((l) => /,0,24,댈 수 없음,/.test(l)).length]).toEqual(['-torch.csv', 18, 1]);
    button('용접 토치 PDF로 저장').click();
    await vi.waitFor(() => expect(saved).toHaveLength(2));
    const page = readPdf(saved[1]!.text as string).pages.flatMap((p) => p.marks.filter(isText).map((t) => t.text)).join(' ');
    expect(['48', '20 mm', '1/1'].filter((s) => !page.includes(s))).toEqual([]);
    // 표를 다시 찾으면 함께 없어진다
    button('용접 표').click();
    await vi.waitFor(() => expect(panel.querySelector('.torch')).toBeNull());
    expect([d.torch, [...meshes.keys()].filter((k) => k.startsWith('torch'))]).toEqual([undefined, []]);
  });
});
