// @vitest-environment jsdom
/**
 * 612차: 제품 탭의 「액이 고이는 데」(draintool.ts · drainview.ts) — 단추로 열기, 자리마다의 줄과 3D에 채운 것, 자세와 틈을 바꾸면 다시 셈하기, 덜 고이는 자세와 본 자세의 견주기, 닫히지 않은 부품, CSV와 PDF, 네 언어의 글
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Mesh3d } from 'opencad-viewer3d/types';
import { translate } from '../../site/i18n.mjs';
import { DEFAULT_DISPLAY, Fmt } from '../../src/app/display';
import type { StepDoc } from '../../src/app/doc';
import '../../src/app/drainpaper';
import { drainTool } from '../../src/app/draintool';
import '../../src/app/drainview';
import type { PanelHost } from '../../src/app/panel';
import { Kit, plate } from '../fitcheck';
import { isText, readPdf } from '../pdfread';
import { installWorkers } from '../setcheck';

const text = (el: Element | null | undefined): string => (el?.textContent ?? '').replace(/[\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim();
interface File { text: string | Blob; tail: string; notes: string[] }

describe('612차 액이 고이는 데의 칸', () => {
  let d: StepDoc;
  const panel = document.createElement('div');
  const saved: File[] = [];
  const meshes = new Map<string, Mesh3d>();
  const hidden = new Set<string>();
  const pane = (): HTMLElement => panel.querySelector<HTMLElement>('section.lift')!;
  const button = (label: string): HTMLButtonElement => [...panel.querySelectorAll('button')].find((b) => text(b) === label)!;
  const rows = (): string[] => [...pane().querySelectorAll('[aria-label^="고이는"] > [role=listitem], [aria-label^="갇히는"] > [role=listitem]')].map(text);
  const sums = (): string[] => [...pane().querySelectorAll('.move-say b')].map(text);
  const settled = (): Promise<void> => vi.waitFor(() => expect([!!button('멈추기'), sums().length > 0]).toEqual([false, true]));
  const pick = async (label: string, v: string): Promise<void> => {
    const el = [...pane().querySelectorAll('label')].find((q) => text(q).startsWith(label))!.querySelector('select')!;
    el.value = v;
    el.dispatchEvent(new Event('change'));
    await settled();
  };

  beforeAll(async () => {
    localStorage.clear();
    await installWorkers(false, false, false, false, false, true);
    // 바닥과 벽 넷: 안은 90 × 70, 높이 50
    const k = new Kit().add('바닥', plate([100, 80, 5]));
    for (const s of [1, -1]) k.add(`긴벽${s}`, plate([100, 5, 50]), [0, 37.5 * s, 5]).add(`짧은벽${s}`, plate([5, 70, 50]), [47.5 * s, 0, 5]);
    d = { ...k.load(), name: 'bin.step', density: null, props: { state: 'done' }, explode: 0, items: null } as unknown as StepDoc;
    const cam = { yaw: 0, pitch: 0, distance: 100, target: [0, 0, 0], fovY: 0.6, projection: 'perspective', near: 1, far: 1000 };
    const viewer = { getCamera: () => ({ ...cam }), canvas: { clientWidth: 800, clientHeight: 600 }, flyTo: vi.fn(), project: () => ({ onScreen: true }), setMesh: (m: Mesh3d) => void meshes.set(m.id, m), removeMesh: (id: string) => void meshes.delete(id), setItemLooks: () => {} };
    const host = {
      fmt: new Fmt('mm', DEFAULT_DISPLAY, 'ko-KR'), isVisible: (id: string) => !hidden.has(id), viewer, drawMarks: () => void d.drain?.marks(viewer as never), fail: () => () => undefined, say: () => {}, toast: () => {},
      saveDxf: (x: File) => Promise.resolve(void saved.push(x)),
    } as unknown as PanelHost;
    const tools = document.createElement('div');
    const tree = document.createElement('section');
    tree.className = 'prop-group';
    tree.append(tools);
    panel.className = 'panel-body';
    panel.append(tree);
    document.body.append(panel);
    drainTool(d, host, tools);
    button('액이 고이는 데').click();
    await vi.waitFor(() => expect(pane()).toBeTruthy());
    await settled();
  });
  afterAll(() => {
    panel.remove();
    vi.unstubAllGlobals();
  });

  it('자리마다 양 · 깊이 · 넘치는 자리 · 빼는 구멍의 부품을 말하고 3D에 채운다. 뒤집으면 공기가 갇힌다', async () => {
    expect([sums(), rows().length, /^1\. 315,000 mm³부품 사이에 고임깊이 50 mm · 넘치는 자리 \(.+, 55\)빼는 구멍을 하나 뚫는다면 → 바닥/.test(rows()[0]!), [...meshes.keys()]]).toEqual([['고이는 데 1곳, 모두 315,000 mm³'], 1, true, ['drain-0', 'drain-lips']]);
    await pick('보는 것', 'air');
    expect([sums(), meshes.size]).toEqual([['이 자세에서는 공기가 갇히는 데가 없습니다.'], 0]);
    await pick('걸었을 때 위로 오는 쪽', '3');
    expect([sums(), /공기 구멍을 하나 뚫는다면 → 바닥/.test(rows()[0]!)]).toEqual([['공기가 갇히는 데 1곳, 모두 315,000 mm³'], true]);
    await pick('보는 것', 'liquid');
    await pick('걸었을 때 위로 오는 쪽', '0');
  });

  it('덜 고이는 자세로 바꾸고, 본 자세에서 돌아온다', async () => {
    button('덜 고이는 자세 찾기').click();
    await vi.waitFor(() => expect(text(pane())).toContain('기울인 자세로 바꿨습니다.'));
    await settled();
    const poses = (): HTMLButtonElement[] => [...pane().querySelectorAll<HTMLButtonElement>('[aria-label="본 자세"] button')];
    const first = Number(/모두 ([\d,]+)/.exec(sums()[0]!)![1]!.replace(/,/g, ''));
    expect([first < 200000, poses().filter((b) => b.getAttribute('aria-current')).map((b) => /^\(/.test(text(b)))]).toEqual([true, [true]]);
    poses().find((b) => text(b).startsWith('+Z'))!.click();
    await settled();
    expect(sums()).toEqual(['고이는 데 1곳, 모두 315,000 mm³']);
  });

  it('CSV는 자리마다 한 줄, PDF에는 넣은 값과 자리의 표가 있고, 화면의 글이 네 언어에 모두 있다', async () => {
    button('CSV로 저장').click();
    await vi.waitFor(() => expect(saved.length).toBe(1));
    const [head, line, ...more] = String(saved[0]!.text).replace(/^\ufeff/, '').trim().split('\r\n');
    expect([head!.startsWith('번호,종류,부피 (mm³),깊이 (mm),가장 낮은 자리 X (mm)'), line!.startsWith('1,부품 사이에 고임,315000,50,'), more.length, saved[0]!.tail]).toEqual([true, true, 0, '-drain.csv']);
    // 셈의 끝자리(−4.6e-14 따위)가 칸에 남지 않는다. 틈에 가까운 고임이 아니면 비고는 비어 있다
    expect([/e-\d/.test(line!), head!.endsWith(',비고'), line!.endsWith(',')]).toEqual([false, true, true]);
    button('그림과 표 PDF로 저장').click();
    await vi.waitFor(() => expect(saved.length).toBe(2));
    expect(saved[1]!.notes).toEqual(['액이 고이는 데를 PDF로 저장했습니다: 1곳, 모두 1쪽.']);
    // jsdom에는 캔버스가 없어 글자가 유니코드 번호로 적히고 말은 영어가 된다
    const page = readPdf(saved[1]!.text as string).pages[0]!.marks.filter(isText).map((t) => t.text).join(' ');
    for (const s of ['Trapped liquid', 'Places that trap liquid: 1, 315,000', 'Between parts', '+Z']) expect(page).toContain(s);
    const said = [...pane().querySelectorAll('h2, h3, p, button, label span, .chip, .vol-line span, option')].filter((el) => !el.children.length).map(text).filter((s) => /[가-힣]/.test(s) && !/^(바닥|긴벽|짧은벽)/.test(s));
    expect(['en', 'de', 'ja', 'zh-CN'].flatMap((l) => said.filter((s) => /[가-힣]/.test(translate(s, l))).map((s) => `${l}: ${s}`))).toEqual([]);
  });

  it('닫히지 않은 부품이 있으면 셈하지 않고 이름을 말하며, 숨기고 다시 보면 답한다', async () => {
    const m = d.scene.meshes.find((x) => x.name === '긴벽1') ?? d.scene.meshes[1]!;
    const { indices } = m;
    (m as { indices: unknown }).indices = indices!.slice(3);
    button('지금 보이는 부품으로').click();
    await vi.waitFor(() => expect(text(pane())).toContain('겉이 닫히지 않은 부품이 1개 있어 셈하지 않았습니다.'));
    expect(meshes.size).toBe(0);
    hidden.add(m.id);
    button('지금 보이는 부품으로').click();
    await settled();
    expect(sums()).toEqual(['이 자세에서는 고이는 데가 없습니다.']);
    button('닫기').click();
    expect([d.drain, panel.querySelector('section.lift')]).toEqual([undefined, null]);
  });
});
