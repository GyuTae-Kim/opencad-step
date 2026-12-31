// @vitest-environment jsdom
/**
 * 617차: 제품 탭의 「전에 만든 부품 찾기」(madetool.ts · madeview.ts · madepaper.ts · madekeep.ts) — 단추로 열기, 파일 고르기, 찾은 줄의 말과 차례, 겹쳐 보기의 그물과 옅게 두기 · 되돌리기, 값을 바꾸면 답을 지우기, 요약 남기기는 켰을 때만, CSV · 엑셀 · PDF, 네 언어의 글
 */
import { Blob as NodeBlob, File as NodeFile } from 'node:buffer';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Mesh3d } from 'opencad-viewer3d/types';
import { translate } from '../../site/i18n.mjs';
import { bomRows } from '../../src/app/bom';
import { DEFAULT_DISPLAY, Fmt } from '../../src/app/display';
import type { StepDoc } from '../../src/app/doc';
import { createDoc } from '../../src/app/docmake';
import { sumKey } from '../../src/app/madekeep';
import '../../src/app/madepaper';
import { madeTool } from '../../src/app/madetool';
import type { MadeView } from '../../src/app/madeview';
import type { PanelHost } from '../../src/app/panel';
import { stepToScene } from '../../src/scene';
import { shift, write } from '../comparecheck';
import { panel as plate, type Panel } from '../facecheck';
import { isText, readPdf } from '../pdfread';
import { installWorkers } from '../setcheck';

const text = (el: Element | null | undefined): string => (el?.textContent ?? '').replace(/[\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim();
interface Saved { text: string | Blob; tail: string; notes: string[] }
const base = (go: (p: Panel) => void = () => {}): Panel => { const p: Panel = { size: [80, 50, 8], corner: [0, 0, 0, 0], bores: [{ id: 'a', at: [10, 10], r: 3 }, { id: 'b', at: [30, 25], r: 4, deep: 5 }] }; go(p); return p; };
const step = (name: string, p: Panel): string => write({ name: '조립', kids: [{ name, solid: plate(p).solid, at: shift(5, 6, 7) }] });

describe('617차 전에 만든 부품 찾기의 칸', () => {
  let d: StepDoc;
  const box = document.createElement('div');
  const saved: Saved[] = [];
  const meshes = new Map<string, Mesh3d>();
  const pane = (): HTMLElement => box.querySelector<HTMLElement>('section.made')!;
  const button = (label: string): HTMLButtonElement => [...box.querySelectorAll('button')].find((b) => text(b) === label)!;
  const rows = (): HTMLElement[] => [...pane().querySelectorAll<HTMLElement>('[role=list][aria-label="전에 만든 부품"] > [role=listitem]')];
  // jsdom의 파일은 읽을 수 없다
  const file = (...x: ConstructorParameters<typeof NodeFile>): File => new NodeFile(...x) as unknown as File;
  const files = [
    file([step('판', base((p) => (p.bores[0]!.at = [10.5, 10])))], '2 옮긴 구멍.stp', { lastModified: 1 }), file([step('브래킷-L', base((p) => p.bores.forEach((b) => (b.at = [80 - b.at[0], b.at[1]]))))], '1 왼쪽.step', { lastModified: 1 }),
    file([step('판', base())], '3 같은 것.stp', { lastModified: 1 }), file(['메모'], '메모.txt'), file([write({ name: '긴 것', solid: plate({ ...base(), size: [400, 12, 3], bores: [] }).solid })], '4 딴것.stp', { lastModified: 1 }),
  ];
  /** 뷰어가 보이는 것: 그 부품만 보이는지, 강조한 것 */
  const seen: { alone: boolean; lit: string[] | null } = { alone: false, lit: null };
  const seek = async (): Promise<void> => {
    button('찾기').click();
    await vi.waitFor(() => expect(text(pane().querySelector('.move-say[role=status]')) + text(pane().querySelector('[role=alert]:not([hidden])'))).toMatch(/^파일 4개를 봤습니다/));
  };
  const save = async (label: string): Promise<Saved> => {
    const n = saved.length;
    button(label).click();
    await vi.waitFor(() => expect(saved.length).toBe(n + 1));
    return saved[n]!;
  };

  beforeAll(async () => {
    localStorage.clear();
    await installWorkers(false, false, false, false, false, false, false, false, false, true);
    const mine = step('덮개', base());
    d = Object.assign(createDoc('지금.stp', 1, { scene: stepToScene(new TextEncoder().encode(mine), { props: false }), ms: 1 } as never), { original: new NodeBlob([mine]) as unknown as Blob });
    const cam = { yaw: 0, pitch: 0, distance: 100, target: [0, 0, 0], fovY: 0.6, projection: 'perspective', near: 1, far: 1000 };
    const viewer = { getCamera: () => ({ ...cam }), flyTo: () => Promise.resolve(), canvas: { clientWidth: 800, clientHeight: 600 }, setMesh: (m: Mesh3d) => void meshes.set(m.id, m), removeMesh: (id: string) => void meshes.delete(id), setItemLooks: () => {}, gridVisible: false };
    const host = {
      fmt: new Fmt('mm', DEFAULT_DISPLAY, 'ko-KR'), touch: false, isVisible: () => true, viewer, drawMarks: () => void d.made?.marks(viewer as never), applyLooks: () => {}, fail: () => () => undefined, toast: () => {},
      selectItems: (ids: string[], label: string) => void (d.items = { ids, label }), paint: (h: { ids?: string[] }) => void (seen.lit = h.ids ?? null), isolateSelection: () => (seen.alone = true), unisolate: () => void (seen.alone = false),
      get isolated() { return seen.alone; },
      saveDxf: (x: Saved) => Promise.resolve(void saved.push(x)),
    } as unknown as PanelHost;
    const tools = document.createElement('div');
    const tree = document.createElement('section');
    tree.className = 'prop-group';
    tree.append(tools);
    box.className = 'panel-body';
    box.append(tree);
    document.body.append(box);
    madeTool(d, host, tools);
    button('전에 만든 부품 찾기').click();
    await vi.waitFor(() => expect(text(pane())).toContain('찾을 데의 파일들을 고른 뒤'));
    (d.made as MadeView).take(files);
    await seek();
  });
  afterAll(() => {
    vi.unstubAllGlobals();
    box.remove();
  });

  it('고른 파일에서 STEP이 아닌 것은 빼고, 같은 것 · 거울 짝 · 조금 다른 것의 차례로 무엇이 다른지까지 적는다', () => {
    const say = text(pane());
    for (const x of ['찾을 부품: 조립의 모든 부품', '찾을 데: STEP 파일 4개 · STEP이 아닌 파일 1개는 뺐습니다', '같은 것 1개 · 거울 짝 1개 · 조금 다른 것 1개']) expect(say).toContain(x);
    const got = rows().map(text);
    expect(got.map((x) => x.slice(0, x.indexOf('판') < 0 ? 40 : x.indexOf('판') + 1))).toEqual(['3 같은 것.stp100%같은 것 · 판', '1 왼쪽.step100%거울 짝(좌우가 바뀐 것) · 브래킷-L겹쳐 놓았'.slice(0, 40), '2 옮긴 구멍.stp99.8%조금 다른 것 · 판']);
    expect(got[2]).toContain('구멍 Ø6 mm · 0.5 mm 옮겨졌습니다.');
    expect(got[0]).toContain('재질과 치수 · 공차가 적혀 있지 않아 같은지 모릅니다.');
  });

  it('줄을 누르면 그 파일을 다시 읽어 다른 면과 모서리를 겹치고 지금 부품을 옅게 둔다. 다시 누르면 되돌린다', async () => {
    const id = d.scene.meshes[0]!.id;
    const go = (): HTMLButtonElement => rows()[2]!.querySelector<HTMLButtonElement>('.link-btn')!;
    go().focus();
    go().click();
    await vi.waitFor(() => expect(meshes.size).toBe(3));
    expect([[...meshes.keys()], d.opacity.get(id), go().getAttribute('aria-pressed'), document.activeElement === go(), seen]).toEqual([['made-now', 'made-was', 'made-edges'], 0.35, 'true', true, { alone: true, lit: null }]);
    // 다른 것은 구멍의 벽 하나씩이라 모두 그 둘레에 있다(옮긴 자리 5, 6, 7의 구멍 가운데 15, 16)
    const { positions: P, origin: o } = meshes.get('made-now')!;
    const far = Math.max(...Array.from({ length: P.length / 3 }, (_, i) => Math.hypot(P[3 * i]! + o![0]! - 15, P[3 * i + 1]! + o![1]! - 16)));
    expect(Math.abs(far - 3)).toBeLessThan(0.1);
    go().click();
    // 치우면 숨긴 부품과 고른 것의 강조가 돌아온다
    expect([meshes.size, d.opacity.has(id), go().getAttribute('aria-pressed'), seen]).toEqual([0, false, 'false', { alone: false, lit: [id] }]);
  });

  it('CSV · 엑셀 · PDF가 같은 줄을 담고, 값을 바꾸면 앞의 답을 지운다. 요약은 켰을 때만 남기고 이름은 남기지 않는다', async () => {
    const csv = (await save('CSV로 저장')).text as string;
    expect(csv.split('\r\n').slice(0, 4).map((l) => l.split(',').slice(1, 6).join())).toEqual(['\ufeff찾을 부품,파일,부품,놓인 수,찾은 갈래,같은 정도 (%)'.split(',').slice(1).join(), '3 같은 것.stp,판,1,같은 것,100', '1 왼쪽.step,브래킷-L,1,거울 짝(좌우가 바뀐 것),100', '2 옮긴 구멍.stp,판,1,조금 다른 것,99.8']);
    expect([(await save('엑셀로 저장')).tail, saved.at(-1)!.notes]).toEqual(['-made-before.xlsx', ['찾은 것을 엑셀로 저장했습니다: 찾은 것 3줄, 본 파일 4줄.']]);
    const pdf = await save('PDF로 저장');
    const raw = typeof pdf.text === 'string' ? pdf.text : Array.from(new Uint8Array(await new Response(pdf.text).arrayBuffer()), (c) => String.fromCharCode(c)).join('');
    const { pages } = readPdf(raw);
    expect([pdf.tail, pages.length > 0, pages.flatMap((p) => p.marks.filter(isText)).length > 20]).toEqual(['-made-before.pdf', true, true]);
    // 이름으로 되돌릴 수 없는 열쇠
    expect([sumKey(files[0]!), sumKey(files[1]!)].map((k) => /^[0-9a-f]{16}$/.test(k))).toEqual([true, true]);
    expect(JSON.parse(localStorage.getItem('opencad-step.made') ?? '{"keep":false}').keep).toBe(false);
    // 찾아 둔 동안에는 부품표 CSV에도 가장 가까운 것
    const bom = bomRows(d, new Fmt('mm')).rows;
    expect(bom[1]![bom[0]!.indexOf('전에 만든 것')]).toBe('3 같은 것.stp · 같은 것');
    const share = [...pane().querySelectorAll('select')].at(-1)!;
    share.value = '100';
    share.dispatchEvent(new Event('change'));
    expect(rows()).toEqual([]);
    await seek();
    expect(rows().length).toBe(2);
  });

  it('묶음의 글이 네 언어로 모두 옮겨진다', () => {
    const left: string[] = [];
    const walk = (n: Node): void => {
      if (n instanceof HTMLElement && n.matches('.user-text, bdi, [data-no-i18n]')) return;
      if (n.nodeType === 3 && /[가-힣]/.test(n.textContent!)) for (const lang of ['en', 'de', 'ja', 'zh-CN']) if (/[가-힣]/.test(translate(n.textContent!.trim(), lang))) left.push(`${lang} ${n.textContent}`);
      n.childNodes.forEach(walk);
    };
    walk(pane());
    expect(left.filter((x) => !/덮개|판|브래킷|같은 것\.stp|옮긴 구멍|왼쪽/.test(x))).toEqual([]);
  });
});
