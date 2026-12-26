// @vitest-environment jsdom
/**
 * 605차: 제품 탭의 3D 프린트 표(printview.ts)와 저장하는 파일(printpaper.ts) — 놓는 쪽의 줄과 앞세운 것의 차례, 고른 자세를 3D에 놓고 거두기, 넣은 조건으로 다시 재기, 출력판, PDF · 엑셀 · CSV · STL.
 * 워커는 실제 코드를 구조화 복제로 부른다(실제 CAD 파일 아님). 셈의 답은 tests/print605.test.ts
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Mesh3d } from 'opencad-viewer3d/types';
import { DEFAULT_DISPLAY, Fmt } from '../../src/app/display';
import type { StepDoc } from '../../src/app/doc';
import type { FitsHost } from '../../src/app/fitsview';
import type { PanelHost } from '../../src/app/panel';
import '../../src/app/printpaper';
import { printView } from '../../src/app/printview';
import { readXlsx } from '../../src/app/xlsx';
import { Kit } from '../fitcheck';
import { isText, readPdf } from '../pdfread';
import { installWorkers } from '../setcheck';
import { extrude, pts } from '../solids';

const text = (el: Element | null | undefined): string => (el?.textContent ?? '').replace(/[\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim();
type File = Parameters<FitsHost['saveDxf']>[0];
/** jsdom의 Blob에는 arrayBuffer가 없다 */
const bytes = (b: Blob): Promise<Uint8Array> =>
  new Promise((ok, no) => {
    const fr = new FileReader();
    fr.onload = () => ok(new Uint8Array(fr.result as ArrayBuffer));
    fr.onerror = () => no(fr.error);
    fr.readAsArrayBuffer(b);
  });

describe('605차 3D 프린트 표의 묶음', () => {
  let d: StepDoc;
  let host: PanelHost & FitsHost;
  let panel: HTMLElement;
  let tools: HTMLElement;
  const saved: File[] = [];
  const meshes = new Map<string, Mesh3d>();
  const seen = new Map<string, boolean>();
  const f = new Fmt('mm', DEFAULT_DISPLAY, 'ko-KR');
  const group = (): HTMLElement | undefined => [...panel.querySelectorAll<HTMLElement>('.prop-group')].find((s) => text(s.querySelector('h2')) === '3D 프린트 표');
  const button = (label: string): HTMLButtonElement => [...panel.querySelectorAll('button')].find((x) => text(x) === label)!;
  const parts = (): HTMLElement[] => [...group()!.querySelectorAll<HTMLElement>('[aria-label="뽑을 부품"] > [role=listitem]')];
  const ways = (): HTMLElement[] => [...group()!.querySelectorAll<HTMLElement>('[aria-label="놓는 쪽"] > [role=listitem]')];
  const put = async (label: string, v: string): Promise<void> => {
    const input = [...group()!.querySelectorAll('.fit-field')].find((q) => text(q).startsWith(label))!.querySelector('input')!;
    input.value = v;
    input.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(parts().length).toBeGreaterThan(0));
  };
  const save = async (label: string): Promise<File> => {
    saved.length = 0;
    button(label).click();
    await vi.waitFor(() => expect(saved).toHaveLength(1));
    return saved[0]!;
  };

  beforeAll(async () => {
    await installWorkers(false, false, true);
    // T를 눕혀 둔다: 단면이 XY, 길이가 Z. 둘째는 줄기가 아래로 서 있다(그 자리의 −Z가 부품의 −Y)
    const k = new Kit();
    const tee = k.part('티', (w) => extrude(w, [pts([-10, 0], [10, 0], [10, 30], [30, 30], [30, 31.5], [-30, 31.5], [-30, 30], [-10, 30])], 0, 50));
    k.put(tee).put(tee, [200, 0, 0], [0, -1, 0], [1, 0, 0]);
    d = { ...k.load(), name: 'print.step', density: null, props: { state: 'done' }, explode: 0, items: null, vis: { on: () => true }, pmi: { presentations: [], semantic: [], views: [] } } as unknown as StepDoc;
    const cam = { yaw: 0, pitch: 0, distance: 100, target: [0, 0, 0], fovY: 0.6, projection: 'perspective', near: 1, far: 1000 };
    const now = { isolated: false };
    host = {
      fmt: f,
      isVisible: () => true,
      // 고른 것이 바뀌면 앱은 제품 탭을 다시 그린다: 묶음도 새로 그린 것으로 갈린다
      showFaces: (faces: Map<string, number[]>, label: string) => {
        d.items = { ids: [...faces.keys()], label, ranges: true };
        const old = group();
        tools.replaceChildren();
        old?.replaceWith(printView(d, host, tools)!);
      },
      selectItems: () => void (d.items = null),
      get isolated() { return now.isolated; },
      unisolate: () => void (now.isolated = false),
      isolateSelection: () => (now.isolated = true),
      viewer: {
        getCamera: () => ({ ...cam }), canvas: { clientWidth: 800, clientHeight: 600 }, flyTo: () => undefined, project: () => ({ onScreen: true }), setMesh: (m: Mesh3d) => void meshes.set(m.id, m), removeMesh: (id: string) => void meshes.delete(id), setItemLooks: () => undefined,
        setItemVisible: (id: string, on: boolean) => void seen.set(id, on),
      },
      measured: () => Promise.resolve(true),
      saveDxf: (x: File) => Promise.resolve(void saved.push(x)),
      drawMarks: () => void d.print?.marks(host.viewer!),
      fail: () => () => undefined,
      say: () => undefined,
    } as unknown as PanelHost & FitsHost;
    panel = document.createElement('div');
    panel.className = 'panel-body';
    tools = document.createElement('div');
    tools.className = 'tree-tools';
    const tree = document.createElement('section');
    tree.className = 'prop-group';
    tree.append(tools);
    panel.append(tree);
    document.body.append(panel);
    printView(d, host, tools);
    button('3D 프린트 표').click();
    await vi.waitFor(() => expect(group()?.querySelector('[role=listitem], [role=alert]')).toBeTruthy());
  });
  afterAll(() => {
    panel.remove();
    vi.unstubAllGlobals();
  });

  it('놓는 쪽을 앞세운 것의 차례로 보이고, 누르면 그 자세의 사본을 놓으며 원래 바디는 감춘다', () => {
    expect(ways().map((r) => text(r.querySelector('button')))).toEqual(['1 +Y쪽을 아래로', '2 −Z쪽을 아래로 (파일의 자세)', '3 +Z쪽을 아래로', '4 −Y쪽을 아래로', '5 +X쪽을 아래로', '6 −X쪽을 아래로']);
    expect(text(ways()[3]!.querySelector('.vol-line'))).toBe('닿는 넓이 1,000 mm² · 받침이 드는 넓이 2,000 mm² · 받침의 부피 60,000 mm³ · 높이 31.5 mm · 층의 수 158 · 층 계단 평균 0 mm · 무게중심이 바닥 안(테두리까지 10 mm)');
    ways()[3]!.querySelector('button')!.click();
    expect([[...meshes.keys()], [...seen], d.print!.tagged]).toEqual([['print-pose', 'print-plate'], [[d.scene.meshes[0]!.id, false]], true]);
    // 사본: 부품의 +Y가 위. 바닥은 원래 바디의 바닥(z = 0)이고, 닿는 데 · 받침의 색이 있다
    expect([ways()[3]!.querySelector('button')!.getAttribute('aria-current'), button('이 자세로 STL 저장').parentElement!.hidden]).toEqual(['true', false]);
    const m = meshes.get('print-pose')!;
    expect([4, 5, 6].map((i) => Math.round(m.matrix![i]!))).toEqual([0, 0, 1]);
    expect(new Set(Array.from({ length: m.colors!.length / 4 }, (_, i) => m.colors![i * 4]!.toFixed(2))).size).toBe(3);
    expect(d.print!.marks(host.viewer!).map((x) => x.label)).toEqual(['31.5 mm']);
    button('원래 자리로 보기').click();
    expect([meshes.size, seen.get(d.scene.meshes[0]!.id), d.print!.tagged, button('이 자세로 STL 저장').parentElement!.hidden]).toEqual([0, true, false, true]);
    // 부품만 보이기를 그만두면 사본도 거둔다
    ways()[0]!.querySelector('button')!.click();
    expect(meshes.size).toBe(2);
    host.unisolate();
    host.drawMarks();
    expect([meshes.size, d.print!.tagged]).toEqual([0, false]);
  });

  it('넣은 조건으로 다시 재고, 판을 넣으면 몇 개인지 말하며, 파일 넷에 같은 값을 적는다', async () => {
    const aim = group()!.querySelector<HTMLSelectElement>('.print-aim select')!;
    aim.value = 'low';
    aim.dispatchEvent(new Event('change'));
    expect(text(ways()[0]!.querySelector('button'))).toBe('1 +Y쪽을 아래로');
    await put('가장 얇은 벽', '2');
    expect(text(parts()[0]!.querySelector('.vol-line'))).toBe('+Y쪽을 아래로 · 받침이 드는 면이 없음 · 높이 31.5 mm · 층의 수 158 · 얇은 벽 2곳');
    await put('판의 가로', '130');
    await put('판의 세로', '100');
    await put('부품 사이', '5');
    // 60 × 50을 5씩 띄워 130 × 100에: 돌려도 두 개
    expect(text(ways()[0]!.querySelector('.vol-line'))).toContain('한 판에 2개');
    await put('판의 높이', '40');
    expect(text(ways().at(-1)!.querySelector('.vol-line'))).toContain('판보다 높음');
    // 둘째 자리에서는 줄기가 아래다
    const csv = String((await save('3D 프린트 표 CSV로 저장')).text).replace(/^\ufeff/, '').trim().split('\r\n');
    expect([csv.length, csv[1], csv.at(-1)!.split(',').slice(0, 5)]).toEqual([1 + 6 + 2, '1,티,2,놓는 쪽,1 +Y,3000,0,0,0,0,31.5,158,25,0,2,,,,,', ['1', '티', '2', '얇은 벽', '']]);
    const sheets = await readXlsx(await bytes((await save('3D 프린트 표 엑셀로 저장')).text as Blob));
    expect([sheets.map((s) => [s.name, s.rows.length]), sheets[0]!.rows[1]!.slice(3, 8)]).toEqual([[['놓는 쪽', 7], ['찾은 자리', 3]], ['1', '+Y', '3000', '0', '0']]);
    const words = readPdf(String((await save('3D 프린트 표 PDF로 저장')).text)).pages.flatMap((p) => p.marks.filter(isText).map((t) => t.text));
    expect(['31.5', '158', '60,000', '1.5'].map((x) => words.includes(x))).toEqual([true, true, true, true]);
    // 한 판의 수를 되짚을 수 있게 부품 사이도 적는다(605차 검토). 시험 환경에는 캔버스가 없어 한글은 유니코드 번호로 적힌다
    const code = [...'부품사이'].map((c) => `<${c.codePointAt(0)!.toString(16).toUpperCase()}>`).join('');
    expect(words.join('').replace(/ /g, '')).toContain(`${code}5mm`);
    ways()[0]!.querySelector('button')!.click();
    const stl = await save('이 자세로 STL 저장');
    const dv = new DataView((await bytes(stl.text as Blob)).buffer);
    let high = 0;
    for (let t = 0; t < dv.getUint32(80, true); t++) for (let i = 0; i < 3; i++) high = Math.max(high, dv.getFloat32(84 + t * 50 + 12 + i * 12 + 8, true));
    expect([stl.tail, dv.byteLength, high]).toEqual(['-print.stl', 84 + 50 * dv.getUint32(80, true), 31.5]);
    for (const x of ['가장 얇은 벽', '판의 가로', '판의 세로', '판의 높이']) await put(x, '');
  });
});
