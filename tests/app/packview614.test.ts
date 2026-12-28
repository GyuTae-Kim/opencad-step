// @vitest-environment jsdom
/**
 * 614차: 제품 탭의 「상자에 담기」(packtool.ts · packview.ts) — 단추로 열기, 맞춰 짠 상자와 판의 치수, 가진 상자와 들지 않는 까닭, 벌 · 무게 · 얹지 않기 · 묶음 · 통째로, 팔레트, 넣는 차례와 3D, CSV · 엑셀 · PDF, 네 언어의 글
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Mesh3d } from 'opencad-viewer3d/types';
import { translate } from '../../site/i18n.mjs';
import { kindRows } from '../../src/app/bom';
import { DEFAULT_DISPLAY, Fmt } from '../../src/app/display';
import type { StepDoc } from '../../src/app/doc';
import '../../src/app/packpaper';
import { packTool } from '../../src/app/packtool';
import '../../src/app/packview';
import type { PanelHost } from '../../src/app/panel';
import { readXlsx } from '../../src/app/xlsx';
import { Kit, plate } from '../fitcheck';
import { isText, readPdf } from '../pdfread';
import { installWorkers } from '../setcheck';

const text = (el: Element | null | undefined): string => (el?.textContent ?? '').replace(/[\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim();
const bytes = (b: Blob): Promise<Uint8Array> =>
  new Promise((ok) => {
    const r = new FileReader();
    r.onload = () => ok(new Uint8Array(r.result as ArrayBuffer));
    r.readAsArrayBuffer(b);
  });
interface File { text: string | Blob; tail: string; notes: string[] }

describe('614차 상자에 담기의 칸', () => {
  let d: StepDoc;
  const panel = document.createElement('div');
  const saved: File[] = [];
  const meshes = new Map<string, Mesh3d>();
  const pane = (): HTMLElement => panel.querySelector<HTMLElement>('section.lift')!;
  const button = (label: string): HTMLButtonElement => [...panel.querySelectorAll('button')].find((b) => text(b) === label)!;
  const boxes = (): string[] => [...pane().querySelectorAll('[aria-label="상자마다"] > [role=listitem]')].map(text);
  const told = (): string => text(pane().querySelector('p[role=status]'));
  const settled = (): Promise<void> => vi.waitFor(() => expect([!!button('멈추기'), !!pane().querySelector('.wrench-old')]).toEqual([false, false]));
  const pick = async (label: string, v: string): Promise<void> => {
    const el = [...pane().querySelectorAll('label')].find((q) => text(q).startsWith(label) && q.querySelector('select'))!.querySelector('select')!;
    el.value = v;
    el.dispatchEvent(new Event('change'));
    await settled();
  };
  const type = async (label: string, v: string, nth = 0): Promise<void> => {
    const el = [...pane().querySelectorAll('.fit-field')].filter((q) => text(q).startsWith(label))[nth]!.querySelector('input')!;
    el.value = v;
    el.dispatchEvent(new Event('change'));
    await settled();
  };

  beforeAll(async () => {
    localStorage.clear();
    await installWorkers(false, false, false, false, false, false, true);
    // 토막 넷(100 × 50 × 20, 하나는 비스듬히)과 긴 판 하나(300 × 30 × 10). 철이면 0.785 kg과 0.7065 kg
    const k = new Kit();
    const block = k.part('토막', plate([100, 50, 20]));
    for (const x of [0, 150, 300]) k.put(block, [x, 0, 0]);
    k.put(block, [450, 0, 40], [0.6, 0, 0.8], [0.8, 0, -0.6]).add('긴 판', plate([300, 30, 10]), [150, 100, 0]);
    d = { ...k.load(), name: 'ship.step', density: 7850, props: { state: 'done', ids: new Set(), pending: new Set() }, explode: 0, items: null } as unknown as StepDoc;
    const cam = { yaw: 0, pitch: 0, distance: 100, target: [0, 0, 0], fovY: 0.6, projection: 'perspective', near: 1, far: 1000 };
    const viewer = { getCamera: () => ({ ...cam }), canvas: { clientWidth: 800, clientHeight: 600 }, flyTo: vi.fn(), project: () => ({ onScreen: true }), setMesh: (m: Mesh3d) => void meshes.set(m.id, m), removeMesh: (id: string) => void meshes.delete(id), setItemLooks: () => {} };
    const host = {
      fmt: new Fmt('mm', DEFAULT_DISPLAY, 'ko-KR'), isVisible: () => true, viewer, drawMarks: () => void d.pack?.marks(viewer as never), fail: () => () => undefined, say: () => {}, toast: () => {}, setDensity: (v: number | null) => ((d as { density: number | null }).density = v),
      saveDxf: (x: File) => Promise.resolve(void saved.push(x)),
    } as unknown as PanelHost;
    const tools = document.createElement('div');
    const tree = document.createElement('section');
    tree.className = 'prop-group';
    tree.append(tools);
    panel.className = 'panel-body';
    panel.append(tree);
    document.body.append(panel);
    packTool(d, host, tools);
    button('상자에 담기').click();
    await vi.waitFor(() => expect(told()).toContain('상자 1개에 들어감'));
    await settled();
  });
  afterAll(() => {
    panel.remove();
    vi.unstubAllGlobals();
  });

  it('부품표의 개수를 모두 담아 맞춰 짜고, 비스듬히 놓인 것도 제 크기로 본다. 판의 치수는 안 치수에서 나온다', () => {
    const items = [...pane().querySelectorAll('[aria-label="담을 것"] > [role=listitem]')].map(text);
    expect(kindRows(d).map((r) => [r.name, r.count])).toEqual([['토막', 4], ['긴 판', 1]]);
    expect([told(), items.length, items[0]!.startsWith('1 토막×4'), items[0]!.includes('785 g')]).toEqual(['상자 1개에 들어감 · 넣은 것 5개', 2, true, true]);
    const [l, w, h] = /안 치수 ([\d.,]+) × ([\d.,]+) × ([\d.,]+) mm/.exec(boxes()[0]!)!.slice(1).map((v) => Number(v.replace(/,/g, ''))) as [number, number, number];
    // 긴 판이 들어야 하고(300 + 40), 안 부피는 토막 넷과 판의 완충을 더한 것보다 크다
    expect([l >= 340 - 1e-6, l * w * h > 4 * 100 * 50 * 20 + 90000, boxes()[0]!.includes(`바깥 치수 ${[l, w, h].map((v) => Number((v + 24).toFixed(2))).join(' × ')}`), boxes()[0]!.includes('≥ 3.85 kg')]).toEqual([true, true, true, true]);
    const panels = [...pane().querySelectorAll('[aria-label="판의 자르는 치수"] > [role=listitem]')].map(text);
    expect(panels).toEqual([`바닥과 뚜껑${l + 24} × ${w + 24} mm ×2`, `긴 옆판${l + 24} × ${h} mm ×2`, `짧은 옆판${w} × ${h} mm ×2`]);
  });

  it('가진 상자에 두 벌을 담고, 들지 않는 것은 까닭을 말하며, 팔레트에 놓는다', async () => {
    await pick('담을 상자', 'own');
    expect(told()).toContain('가진 상자의 안 치수 셋을 넣으십시오.');
    for (const [label, v] of [['안 가로', '200'], ['안 세로', '100'], ['안 높이', '80'], ['판의 두께', '5'], ['빈 상자의 무게', '1.002'], ['담을 수 있는 무게', '3']] as const) await type(label, v);
    await type('몇 벌', '2');
    await type('벽 쪽의 완충', '0');
    await type('부품 사이의 완충', '0');
    // 토막 여덟: 부피로는 하나(200 × 100 × 80에 열여섯)에 들지만 하나가 0.785 kg이라 3 kg에는 셋씩
    expect([told(), boxes().map((s) => /1 ×(\d)/.exec(s)![1]), boxes()[0]!.includes('3.36 kg')]).toEqual(['상자 3개에 들어감 · 넣은 것 8개 · 넣지 못한 것 2개', ['3', '3', '2'], true]);
    expect(text(pane())).toContain('2 가장 가까운 상자 200 × 100 × 80 mm에서 · 가로가 100 mm 모자람');
    expect(text(pane())).toContain('부피로는 적어도 1개 · 무게로는 적어도 3개 · 이보다 적은 수로는 담을 수 없습니다.');
    await pick('팔레트의 크기', '4');
    await type('위로 쌓는 높이', '90');
    expect(text(pane())).toContain('팔레트 1: 상자 3개, 1단');
    await type('위로 쌓는 높이', '1000');
    await type('팔레트의 가로', '210');
    await type('팔레트의 세로', '110');
    // 바깥 210 × 110 × 90이 한 줄로 셋
    expect(text(pane())).toContain('팔레트 1: 상자 3개, 3단');
  });

  it('넣는 차례를 하나씩 밟고, 3D에는 거기까지 넣은 진짜 형상을 세운다. 무게를 모르면 ≥를 단다', async () => {
    [...pane().querySelectorAll<HTMLButtonElement>('[aria-label="상자마다"] .link-btn')][0]!.click();
    const count = (id: string): number => (meshes.get(id)?.positions.length ?? 0) / 9;
    expect([[...meshes.keys()].sort(), count('pack-had')]).toEqual([['pack-box', 'pack-had'], 36]);
    button('앞의 것').click();
    expect([text(pane()).includes('넣는 차례 2 / 3'), count('pack-had'), count('pack-now'), document.activeElement?.textContent]).toEqual([true, 12, 12, '앞의 것']);
    // 3D의 형상은 상자의 안에 있다
    const box = meshes.get('pack-box')!.edges!;
    const span = (l: ArrayLike<number>, k: number): [number, number] => Array.from(l).filter((_, i) => i % 3 === k).reduce<[number, number]>((m, v) => [Math.min(m[0], v), Math.max(m[1], v)], [Infinity, -Infinity]);
    for (const id of ['pack-had', 'pack-now']) for (const k of [0, 1, 2]) expect([span(meshes.get(id)!.positions, k)[0] >= span(box, k)[0] - 1e-3, span(meshes.get(id)!.positions, k)[1] <= span(box, k)[1] + 1e-3]).toEqual([true, true]);
    expect(pane().querySelectorAll('[aria-label="상자 1의 그림"] polygon').length).toBe(6);
    await pick('밀도가 없는 부품의 재질', '');
    expect([text(pane()).includes('무게를 모르는 것이 있습니다.'), boxes()[0]!.includes('≥ 1 kg'), told()]).toEqual([true, true, '상자 1개에 들어감 · 넣은 것 8개 · 넣지 못한 것 2개']);
    await pick('밀도가 없는 부품의 재질', '7850');
  });

  it('위에 얹지 않을 것 위는 비우고, 고른 것을 묶거나 통째로 하나로 담는다', async () => {
    await type('담을 수 있는 무게', '');
    await type('몇 벌', '1');
    const high = (): number => Math.max(...[...pane().querySelectorAll('[aria-label="상자 1의 그림"]')].length ? [1] : [0]);
    expect([boxes().length, high()]).toEqual([1, 1]);
    const tick = pane().querySelector<HTMLInputElement>('input[aria-label="위에 얹어도 됨: 1"]')!;
    tick.click();
    await settled();
    // 토막 위에 아무것도 놓지 않으면 200 × 100의 바닥에 넷. 다 들고 한 켜다
    expect([boxes().length, pane().querySelector<HTMLButtonElement>('[data-step=under]')!.disabled]).toEqual([1, true]);
    button('고른 것을 한 묶음으로').click();
    expect(text(pane())).toContain('제품 나무에서 부품 둘 이상이 든 조립을 고른 뒤 누르십시오.');
    const [a, b] = [d.scene.meshes[0]!.id, d.scene.meshes[1]!.id];
    (d as { items: unknown }).items = { ids: [a, b] };
    button('고른 것을 한 묶음으로').click();
    await settled();
    const items = (): string[] => [...pane().querySelectorAll('[aria-label="담을 것"] > [role=listitem]')].map(text);
    // 150 떨어진 토막 둘을 두른 것: 250 × 50 × 20
    expect(items().map((s) => s.slice(0, 40))).toEqual([expect.stringMatching(/^A 묶음\(부품 2개\)×1(250|50|20) × /), expect.stringMatching(/^1 토막×2/), expect.stringMatching(/^2 긴 판×1/)]);
    // 묶음에 정한 것은 풀면 지운다: 다시 묶으면 처음대로다
    pane().querySelector<HTMLInputElement>('input[aria-label="눕혀도 됨: A"]')!.click();
    await settled();
    button('풀기').click();
    await settled();
    button('고른 것을 한 묶음으로').click();
    await settled();
    expect(pane().querySelector<HTMLInputElement>('input[aria-label="눕혀도 됨: A"]')!.checked).toBe(true);
    button('풀기').click();
    await settled();
    expect(items().length).toBe(2);
    await pick('담는 법', 'whole');
    expect([items().length, items()[0]!.startsWith('A 조립 통째로(부품 5개)×1')]).toEqual([1, true]);
    await pick('담는 법', 'each');
  });

  it('CSV와 엑셀은 놓인 것마다 한 줄, PDF에는 차례와 쪽지가 있고, 화면의 글이 네 언어에 모두 있다', async () => {
    button('CSV로 저장').click();
    await vi.waitFor(() => expect(saved.length).toBe(1));
    const rows = String(saved[0]!.text).replace(/^\ufeff/, '').trim().split('\r\n');
    expect([rows.length, rows[1]!.startsWith('1,1,1,토막,0,0,0,'), rows.at(-1)!.includes('넣지 못함 ×1: 가장 가까운 상자 200 × 100 × 80 mm에서'), saved[0]!.tail]).toEqual([6, true, true, '-packing.csv']);
    button('엑셀로 저장').click();
    await vi.waitFor(() => expect(saved.length).toBe(2));
    const sheets = await readXlsx(await bytes(saved[1]!.text as Blob));
    expect(sheets.map((s) => [s.name, s.rows.length])).toEqual([['상자마다', 3], ['담는 표', 5], ['팔레트', 2]]);
    button('그림과 쪽지 PDF로 저장').click();
    await vi.waitFor(() => expect(saved.length).toBe(3));
    // jsdom에는 캔버스가 없어 말은 영어가 된다: 표 · 상자 하나 · 쪽지
    expect(saved[2]!.notes).toEqual(['담는 법과 쪽지를 PDF로 저장했습니다: 상자 1개, 모두 3쪽.']);
    const pages = readPdf(saved[2]!.text as string).pages.map((p) => p.marks.filter(isText).map((t) => t.text).join(' '));
    for (const [i, s] of [[0, 'Fits in boxes: 1'], [0, 'Not packed'], [0, 'On pallets'], [1, 'Packing order'], [2, 'Box 1 / 1'], [2, '210 × 110 × 90']] as const) expect(pages[i]).toContain(s);
    const said = [...pane().querySelectorAll('h2, h3, p, button, label span, summary span, .chip, .vol-line span, .prop-row span, option')].filter((el) => !el.children.length).map(text).filter((s) => /[가-힣]/.test(s) && !/^(토막|긴 판)$/.test(s));
    const tips = [...pane().querySelectorAll('[title], [aria-label]')].flatMap((el) => [el.getAttribute('title'), el.getAttribute('aria-label')]).filter((s): s is string => !!s && /[가-힣]/.test(s) && !/긴 판|토막/.test(s));
    expect(['en', 'de', 'ja', 'zh-CN'].flatMap((l) => [...said, ...tips].filter((s) => /[가-힣]/.test(translate(s, l))).map((s) => `${l}: ${s}`))).toEqual([]);
    // 길이의 단위를 바꾸면 묶음의 수도 인치로
    (d.pack as unknown as { follow(h: unknown): void }).follow({ ...(d.pack as unknown as { host: object }).host, fmt: new Fmt('mm', { ...DEFAULT_DISPLAY, unit: 'in' }, 'ko-KR') });
    expect(boxes()[0]).toContain('안 치수 7.874 × 3.937 × 3.15 in');
    // 넣은 상자는 이 브라우저에 남는다
    expect(JSON.parse(localStorage.getItem('opencad-step.pack')!)).toMatchObject({ box: 'own', boxes: [{ l: 200, w: 100, h: 80, thick: 5, tare: 1.002, load: null }], wall: 0, between: 0 });
    button('닫기').click();
    expect([d.pack, panel.querySelector('section.lift'), meshes.size]).toEqual([undefined, null, 0]);
  });
});
