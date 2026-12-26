// @vitest-environment jsdom
/**
 * 604차: 제품 탭의 깎기 표(millview.ts)와 저장하는 파일(millpaper.ts) — 부품의 형상마다 한 줄, 방향마다의 색과 화살, 치수의 줄, 넣은 한계, 날이 들어가는 깊이로 다시 재기, PDF · 엑셀 · CSV, 견적의 비고.
 * 워커는 실제 코드를 구조화 복제로 부른다(실제 CAD 파일 아님). 셈의 답은 tests/mill604.test.ts
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Mesh3d } from 'opencad-viewer3d/types';
import { DEFAULT_DISPLAY, Fmt } from '../../src/app/display';
import type { StepDoc } from '../../src/app/doc';
import type { FitsHost } from '../../src/app/fitsview';
import '../../src/app/millpaper';
import { millView } from '../../src/app/millview';
import type { PanelHost } from '../../src/app/panel';
import { quoteRows, remarksOf } from '../../src/app/quote';
import { readXlsx } from '../../src/app/xlsx';
import { Kit } from '../fitcheck';
import { boxed, milled } from '../millcheck';
import { isText, readPdf } from '../pdfread';
import { installWorkers } from '../setcheck';
import { pts, revolve } from '../solids';

/** 그림(jsdom에는 없다): at을 넣은 동안만 찍힌 것으로 */
const photo = vi.hoisted(() => ({ at: null as null | ((p: readonly number[]) => [number, number] | null) }));
vi.mock('../../src/app/shot', async (real) => ({ ...(await real<object>()), shoot: () => photo.at && { jpeg: Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]), w: 800, h: 400, at: photo.at } }));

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

describe('604차 깎기 표의 묶음', () => {
  let d: StepDoc;
  let host: PanelHost & FitsHost;
  let panel: HTMLElement;
  const saved: File[] = [];
  const done: string[] = [];
  const layer: { mesh: Mesh3d | null } = { mesh: null };
  const f = new Fmt('mm', DEFAULT_DISPLAY, 'ko-KR');
  const group = (): HTMLElement | undefined => [...panel.querySelectorAll<HTMLElement>('.prop-group')].find((s) => text(s.querySelector('h2')) === '깎기 표');
  const button = (label: string): HTMLButtonElement => [...panel.querySelectorAll('button')].find((x) => text(x) === label)!;
  const parts = (): HTMLElement[] => [...group()!.querySelectorAll<HTMLElement>('[aria-label="깎는 부품"] > [role=listitem]')];
  const lines = (label: string): string[] => [...group()!.querySelectorAll(`[aria-label="${label}"] > [role=listitem]`)].map(text);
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
    await installWorkers(false, true);
    const k = new Kit();
    const body = k.part('받침', (w) => milled(w, boxed(0, 0, 100, 60), 20, [{ loop: boxed(0, 0, 60, 30, 5), deep: 15 }]));
    // 하나는 옆으로 뉘어: 그 자리의 +X가 부품의 +Z
    k.put(body).put(body, [300, 0, 0], [1, 0, 0], [0, 1, 0]).add('축', (w) => revolve(w, pts([0, 0], [10, 0], [10, 30], [15, 30], [15, 60], [0, 60])), [0, 200, 0]);
    d = { ...k.load(), name: 'mill.step', density: null, props: { state: 'done' }, explode: 0, items: null, pmi: { presentations: [], semantic: [], views: [] } } as unknown as StepDoc;
    const cam = { yaw: 0, pitch: 0, distance: 100, target: [0, 0, 0], fovY: 0.6, projection: 'perspective', near: 1, far: 1000 };
    host = {
      fmt: f,
      isVisible: () => true,
      showFaces: (faces: Map<string, number[]>, label: string) => {
        d.items = { ids: [...faces.keys()], label, ranges: true };
        done.push(`${label} 면 ${[...faces.values()].map((l) => l.length).join()}`);
      },
      selectItems: () => void (d.items = null),
      isolated: false,
      isolateSelection: () => (done.push('이것만'), true),
      viewer: { getCamera: () => ({ ...cam }), canvas: { clientWidth: 800, clientHeight: 600 }, flyTo: () => void done.push('감'), project: () => ({ onScreen: true }), setMesh: (m: Mesh3d) => void (layer.mesh = m), removeMesh: () => void (layer.mesh = null), setItemLooks: () => undefined },
      measured: () => Promise.resolve(true),
      saveDxf: (x: File) => Promise.resolve(void saved.push(x)),
      drawMarks: () => void d.mill?.marks(host.viewer!),
      fail: () => () => undefined,
      say: () => undefined,
    } as unknown as PanelHost & FitsHost;
    panel = document.createElement('div');
    panel.className = 'panel-body';
    const tools = document.createElement('div');
    tools.className = 'tree-tools';
    const tree = document.createElement('section');
    tree.className = 'prop-group';
    tree.append(tools);
    panel.append(tree);
    document.body.append(panel);
    millView(d, host, tools);
    button('깎기 표').click();
    await vi.waitFor(() => expect(group()?.querySelector('[role=listitem], [role=alert]')).toBeTruthy());
  });
  afterAll(() => {
    panel.remove();
    vi.unstubAllGlobals();
  });

  it('같은 형상은 한 줄이고, 줄을 누르면 방향마다 칠과 화살을 그리며, 치수의 줄은 그 면으로 간다', () => {
    expect(parts().map((r) => [r.querySelector('button'), r.querySelector('.chip'), r.querySelector('.vol-line')].map(text).join(' | '))).toEqual([
      '1 받침 | ×2 | 깎는 방향 2개 · 가장 작은 안쪽 반지름 5 mm · 가장 큰 깊이의 비 1.5 · 가장 얇은 벽 15 mm · 가장 얇은 바닥 5 mm',
      '2 축 | ×1 | 돌려 깎는 부품 Ø30 × 60 mm · 돌려 깎는 면뿐',
    ]);
    expect([d.mill!.tagged, layer.mesh]).toEqual([false, null]);
    parts()[0]!.querySelector('button')!.click();
    expect(done.splice(0)).toEqual(['깎기 1 면 0', '이것만']);
    expect(lines('깎는 방향')).toEqual(['1 +Z 닿는 면 14개 · 이 방향에서만 10개 · 가장 깊은 데 20 mm', '2 −Z 닿는 면 5개 · 이 방향에서만 1개 · 가장 깊은 데 0 mm']);
    expect([lines('안쪽 세로 모서리'), lines('홈 · 포켓'), lines('벽')]).toEqual([['R5 · 깊이 15 mm · 비 1.5×4방향 1 +Z'], ['폭 30 · 깊이 15 mm · 비 0.5 · 바닥에 남은 살 5 mm×1방향 1 +Z'], ['두께 15 · 높이 15 mm · 비 1×2방향 1 +Z']]);
    // 칠: 두 색뿐이고 온 겉을 덮는다. 화살의 이름은 보는 자리의 좌표다
    const tones = (): number => new Set(Array.from({ length: layer.mesh!.colors!.length / 4 }, (_, i) => layer.mesh!.colors![i * 4])).size;
    const names = (): string[] => d.mill!.marks(host.viewer!).flatMap((m) => (m.kind === 'point' ? [m.label!] : []));
    expect([tones(), names()]).toEqual([2, ['1 +Z', '2 −Z']]);
    parts()[0]!.querySelector('button')!.click();
    expect(names()).toEqual(['1 +X', '2 −X']);
    done.length = 0;
    [...group()!.querySelectorAll<HTMLElement>('[aria-label="깎는 방향"] button')][1]!.click();
    group()!.querySelector<HTMLElement>('[aria-label="홈 · 포켓"] button')!.click();
    expect(done).toEqual(['깎기 1 · 2 −X 면 5', '이것만', '감', '홈 · 포켓 30 · 1 · 15 면 2', '이것만', '감']);
    group()!.querySelector<HTMLInputElement>('label.check input')!.click();
    expect([names(), layer.mesh, d.mill!.tagged]).toEqual([[], null, false]);
    group()!.querySelector<HTMLInputElement>('label.check input')!.click();
  });

  it('넣은 한계와만 견주고, 파일 셋에 같은 값을 적고, 견적의 비고에 방향의 수를 적는다', async () => {
    await put('깊이의 비', '1.2');
    await put('가장 가는 날의 지름', '12');
    expect(lines('안쪽 세로 모서리')).toEqual(['R5 · 깊이 15 mm · 비 1.5×4방향 1 +X · 깊이의 비가 한계보다 큼 · 가장 가는 날보다 좁음']);
    expect(text(parts()[0]!.querySelector('.vol-line'))).toContain('한계를 벗어난 데 4곳');
    const csv = String((await save('깎기 표 CSV로 저장')).text).replace(/^\ufeff/, '').trim().split('\r\n');
    expect([csv.length, csv[0], csv[1], csv[3]]).toEqual([1 + 2 + 4 + 1 + 2 + 1, '번호,이름,개수,종류,깎는 방향,크기 (mm),깊이 · 높이 (mm),깊이의 비,X (mm),Y (mm),Z (mm),넓이 (mm²),비고', "1,받침,2,깎는 방향,1 +X,,20,,,,,,닿는 면 14개; 이 방향에서만 10개", csv[3]!]);
    expect(csv.filter((l) => l.includes('안쪽 세로 모서리')).every((l) => l.includes(',1 +X,5,15,1.5,') && l.endsWith('깊이의 비가 한계보다 큼; 가장 가는 날보다 좁음'))).toBe(true);
    const sheets = await readXlsx(await bytes((await save('깎기 표 엑셀로 저장')).text as Blob));
    expect([sheets.map((s) => s.name), sheets[0]!.rows.slice(1).map((r) => r.slice(0, 5)), sheets[1]!.rows.length]).toEqual([['깎기 표', '깎는 치수'], [['1', '받침', '2', '2', '+X -X'], ['2', '축', '1', '0', '']], 4]);
    // 그림에는 편 부품의 번호만. 시험 환경에는 캔버스가 없어 한글은 유니코드 번호로 적힌다
    const words = async (): Promise<string[]> => readPdf(String((await save('깎기 표 PDF로 저장')).text)).pages.flatMap((p) => p.marks.filter(isText).map((t) => t.text));
    const bare = await words();
    photo.at = () => [0.5, 0.5];
    const said = await words();
    photo.at = null;
    const more = ['1', '2', '3', '4'].map((x) => said.filter((q) => q === x).length - bare.filter((q) => q === x).length);
    expect([['R5', '15', '1.5', '1 +X'].every((x) => said.includes(x)), more]).toEqual([true, [1, 1, 1, 0]]);
    const rows = quoteRows(d, new Map());
    expect(rows.map((r) => remarksOf(r).filter((x) => x.includes('깎는')))).toEqual([['깎는 방향 2개'], ['돌려 깎는 부품']]);
    // 날이 덜 들어가면 다시 잰다: 깊이 15인 포켓의 바닥에 닿지 않는다
    await put('날이 들어가는 깊이', '12');
    await vi.waitFor(() => expect(text(parts()[0]?.querySelector('.vol-line'))).toContain('닿지 않는 면'));
    await put('날이 들어가는 깊이', '');
    await vi.waitFor(() => expect(text(parts()[0]?.querySelector('.vol-line'))).not.toContain('닿지 않는 면'));
  });
});
