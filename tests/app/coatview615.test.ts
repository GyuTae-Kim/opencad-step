// @vitest-environment jsdom
/**
 * 615차: 제품 탭의 「칠할 넓이」(coattool.ts · coatview.ts) — 단추로 열기, 세 넓이의 합, 가릴 데의 줄과 끄고 켜기, 나사로 정하기, 고른 면, 언제 칠하는지, 3D의 세 색, CSV · 엑셀 · PDF, 가공 견적, 네 언어의 글
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Mesh3d } from 'opencad-viewer3d/types';
import { translate } from '../../site/i18n.mjs';
import '../../src/app/coatpaper';
import { coatTool } from '../../src/app/coattool';
import '../../src/app/coatview';
import { DEFAULT_DISPLAY, Fmt } from '../../src/app/display';
import type { StepDoc } from '../../src/app/doc';
import type { PanelHost } from '../../src/app/panel';
import { readXlsx } from '../../src/app/xlsx';
import { Kit, plate, rod, through } from '../fitcheck';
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

describe('615차 칠할 넓이의 칸', () => {
  let d: StepDoc;
  const panel = document.createElement('div');
  const saved: File[] = [];
  const meshes = new Map<string, Mesh3d>();
  const pane = (): HTMLElement => panel.querySelector<HTMLElement>('section.lift')!;
  const button = (label: string): HTMLButtonElement => [...panel.querySelectorAll('button')].find((b) => text(b) === label)!;
  const rows = (name: string): string[] => [...pane().querySelectorAll(`[role=list][aria-label="${name}"] > [role=listitem]`)].map(text);
  const said = (): string => text(pane().querySelector('p[role=status]'));
  const lines = (): string => [...pane().querySelectorAll('.move-say')].map(text).join(' | ');
  const tick = (label: string, nth = 0): void => {
    const box = [...pane().querySelectorAll('label.check')].filter((x) => text(x) === label)[nth]!.querySelector('input')!;
    box.checked = !box.checked;
    box.dispatchEvent(new Event('change'));
  };
  const type = (label: string, v: string): void => {
    const el = [...pane().querySelectorAll('.fit-field')].find((q) => text(q).startsWith(label))!.querySelector('input')!;
    el.value = v;
    el.dispatchEvent(new Event('change'));
  };
  const save = async (label: string): Promise<File> => {
    const n = saved.length;
    button(label).click();
    await vi.waitFor(() => expect(saved.length).toBe(n + 1));
    return saved[n]!;
  };

  beforeAll(async () => {
    localStorage.clear();
    await installWorkers(false, false, false, false, false, false, false, true);
    // 판(100 × 60 × 20)에 핀 구멍과 밋밋한 구멍 하나, 위에 블록(30 × 30 × 10), 핀 하나
    const k = new Kit().add('판', plate([100, 60, 20], [30, 0, through(5, 20)], [40, 20, through(2.5, 20)])).add('블록', plate([30, 30, 10]), [-20, 0, 20]).add('핀', rod(5, 30), [30, 0, 0]);
    d = { ...k.load(), name: 'coat.step', density: 7850, props: { state: 'done', ids: new Set(), pending: new Set() }, explode: 0, items: null, faceSel: [], face: null } as unknown as StepDoc;
    const cam = { yaw: 0, pitch: 0, distance: 100, target: [0, 0, 0], fovY: 0.6, projection: 'perspective', near: 1, far: 1000 };
    const viewer = { getCamera: () => ({ ...cam }), setCamera: () => {}, canvas: { clientWidth: 800, clientHeight: 600 }, flyTo: vi.fn(), project: () => ({ onScreen: true }), setMesh: (m: Mesh3d) => void meshes.set(m.id, m), removeMesh: (id: string) => void meshes.delete(id), setItemLooks: () => {}, isVisible: () => true, setItemVisible: () => {} };
    const host = {
      fmt: new Fmt('mm', DEFAULT_DISPLAY, 'ko-KR'), isVisible: () => true, viewer, drawMarks: () => void d.coat?.marks(viewer as never), fail: () => () => undefined, say: () => {}, toast: () => {},
      saveDxf: (x: File) => Promise.resolve(void saved.push(x)),
    } as unknown as PanelHost;
    const tools = document.createElement('div');
    const tree = document.createElement('section');
    tree.className = 'prop-group';
    tree.append(tools);
    panel.className = 'panel-body';
    panel.append(tree);
    document.body.append(panel);
    coatTool(d, host, tools);
    button('칠할 넓이').click();
    await vi.waitFor(() => expect(said()).toContain('칠할 넓이'));
  });
  afterAll(() => {
    panel.remove();
    vi.unstubAllGlobals();
  });

  it('가릴 데마다 치수를 적고, 세 넓이의 합이 겉넓이다. 3D에는 세 색의 껍질과 번호를 겹친다', () => {
    expect(rows('가릴 데').map((x) => x.replace(/가리기$/, ''))).toEqual([
      '1. 끼우는 구멍×11. 판 ↔ 핀Ø10 · 깊이 20 mm · 관통 · 628.319 mm²', '2. 끼우는 축×13. 핀 ↔ 판Ø10 · 감쌀 길이 20 mm · 628.319 mm² · 둘레 62.832 mm',
      '3. 닿는 면×11. 판 ↔ 블록900 mm² · 둘레 120 mm', '4. 닿는 면×12. 블록 ↔ 판900 mm² · 둘레 120 mm',
    ]);
    const n = (what: string): number => Number(new RegExp(`${what} ([\\d,.]+) mm²`).exec(lines())![1]!.replace(/,/g, ''));
    expect(Math.abs(n('칠할 넓이') + n('가릴 넓이') + n('칠이 들어가지 않는 넓이') - n('겉넓이'))).toBeLessThan(2e-3);
    expect([[...meshes.keys()].sort(), meshes.get('coat-mask')!.positions.length > 0, d.coat!.tagged, d.coat!.marks({ project: () => ({ onScreen: true }) } as never).map((x) => (x as { label: string }).label)]).toEqual([['coat-mask', 'coat-paint'], true, true, ['1', '2', '3', '4']]);
  });

  it('끄고 켠 것과 나사로 정한 구멍, 고른 면이 바로 셈에 들고, 도막 두께를 넣으면 칠한 뒤의 틈을 말한다', async () => {
    tick('가리기', 1);
    type('도막 두께', '50');
    expect([rows('칠한 뒤의 틈')[0], document.activeElement === null]).toEqual([expect.stringContaining('칠한 뒤 -0.1 mm: 끼워지지 않음 · 가리지 않으면 -0.2 mm'), false]);
    tick('가리기', 1);
    expect(rows('칠한 뒤의 틈')[0]).toContain('칠한 뒤 0 mm · 가리지 않으면 -0.2 mm');
    tick('나사 구멍으로 가리기');
    expect([rows('나사인지 모르는 구멍').length, rows('가릴 데')[0]!.startsWith('1. 나사 구멍×11. 판Ø5 · 깊이 20 mm · 관통'), rows('가릴 데')[0]!.includes('직접 정함')]).toEqual([0, true, true]);
    button('고른 면 가리기').click();
    expect(text(pane().querySelector('[role=alert]:not([hidden])'))).toBe('3D에서 보는 부품의 면을 고른 뒤 누르십시오.');
    const id = d.scene.meshes[1]!.id;
    const t = d.faces!.tables[d.faces!.tableOf.get(id)!]!;
    const side = [...t.area!].findIndex((v) => Math.abs(v - 300) < 1e-6);
    (d as { face: unknown }).face = { meshId: id, face: side };
    button('고른 면 가리기').click();
    expect(rows('가릴 데').at(-1)).toBe('6. 고른 면×12. 블록300 mm²');
    button('고른 면 되돌리기').click();
    expect(rows('가릴 데').some((x) => x.includes('고른 면'))).toBe(false);
  });

  it('견적에 쓰기로 했을 때만 번호마다의 칠할 넓이를 넘긴다', () => {
    expect(d.coat!.painted()).toBeNull();
    tick('가공 견적에 칠할 넓이 쓰기');
    const got = d.coat!.painted()!;
    expect([[...got.keys()], Math.round(got.get(2)!)]).toEqual([[1, 2, 3], 2100]);
    tick('가공 견적에 칠할 넓이 쓰기');
  });

  it('CSV · 엑셀 · PDF의 값이 화면과 같고, 보이지 않는 글자가 없다', async () => {
    const csv = String((await save('CSV로 저장')).text).replace(/^\ufeff/, '').trim().split('\r\n').map((x) => x.split(','));
    expect([csv.length, csv[0]!.length === csv[1]!.length, csv[1]!.slice(0, 9)]).toEqual([6, true, ['1', '나사 구멍', '1', '판', '', '5', '20', '관통', '314.15927']]);
    const book = await readXlsx(await bytes((await save('엑셀로 저장')).text as Blob));
    expect(book.map((s) => [s.name, s.rows.length])).toEqual([['부품마다', 5], ['가릴 데', 6], ['마개', 3]]);
    const { pages } = readPdf(String((await save('그림과 표 PDF로 저장')).text));
    const words = pages.flatMap((p) => p.marks.filter(isText).map((m) => m.text)).join('');
    expect([pages.length > 0, /[\u200b-\u200f\u2066-\u2069]/.test(words)]).toEqual([true, false]);
  });

  it('조립한 뒤로 바꾸면 닿은 데가 칠이 들어가지 않는 넓이가 되고, 화면의 글은 네 언어로 모두 옮겨진다', () => {
    const el = [...pane().querySelectorAll('select')].at(0)!;
    el.value = 'built';
    el.dispatchEvent(new Event('change'));
    // 닿은 면 두 쪽 1800, 끼운 벽 두 쪽 400π. 나사로 정한 빈 구멍만 가린다
    expect([lines().includes(`칠이 들어가지 않는 넓이 ${new Fmt('mm', DEFAULT_DISPLAY, 'ko-KR').area(1800 + 400 * Math.PI)}`), rows('가릴 데').length]).toEqual([true, 1]);
    const left = new Set<string>();
    const names = new Set(['판', '블록', '핀']);
    const walk = document.createTreeWalker(pane(), NodeFilter.SHOW_TEXT);
    for (let x = walk.nextNode(); x; x = walk.nextNode()) {
      const s = (x.textContent ?? '').replace(/[\u2066-\u2069]/g, '').trim();
      if (!/[가-힣]/.test(s) || names.has(s.replace(/^\d+\. /, ''))) continue;
      for (const lang of ['en', 'de', 'ja', 'zh-CN']) if (/[가-힣]/.test(translate(s, lang))) left.add(`${lang}: ${s}`);
    }
    for (const e of pane().querySelectorAll('[title], [aria-label]')) for (const s of [e.getAttribute('title'), e.getAttribute('aria-label')]) if (s && /[가-힣]/.test(s) && ![...names].some((n) => s.includes(n))) for (const lang of ['en', 'de', 'ja', 'zh-CN']) if (/[가-힣]/.test(translate(s, lang))) left.add(`${lang}: ${s}`);
    expect([...left]).toEqual([]);
    button('닫기').click();
    expect([d.coat, meshes.size, document.activeElement === button('칠할 넓이')]).toEqual([undefined, 0, true]);
  });
});
