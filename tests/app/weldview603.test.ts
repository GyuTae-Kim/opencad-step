// @vitest-environment jsdom
/**
 * 603차: 제품 탭의 용접 표(weldview.ts)와 저장하는 파일(weldpaper.ts) — 같은 이음끼리 묶은 줄, 줄마다와 한꺼번에 정하기, 합과 금액, 3D의 번호와 선, PDF · 엑셀 · CSV, 다시 찾아도 이어지는 것.
 * 워커는 실제 코드를 구조화 복제로 부른다(실제 CAD 파일 아님). 셈의 답은 tests/weld603.test.ts
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Mesh3d } from 'opencad-viewer3d/types';
import { DEFAULT_DISPLAY, Fmt } from '../../src/app/display';
import type { StepDoc } from '../../src/app/doc';
import type { FitsHost } from '../../src/app/fitsview';
import type { PanelHost } from '../../src/app/panel';
import { weldLine } from '../../src/app/weldline';
import '../../src/app/weldpaper';
import { weldView } from '../../src/app/weldview';
import { readXlsx } from '../../src/app/xlsx';
import { nut, screw, stem } from '../fastcheck';
import { Kit, plate } from '../fitcheck';
import { isText, readPdf } from '../pdfread';
import { installWorkers } from '../setcheck';
import { pts } from '../solids';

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

describe('603차 용접 표의 묶음', () => {
  let d: StepDoc;
  let host: PanelHost & FitsHost;
  let panel: HTMLElement;
  const saved: File[] = [];
  const done: string[] = [];
  const layer: { mesh: Mesh3d | null } = { mesh: null };
  const off = new Set<number>();
  const f = new Fmt('mm', DEFAULT_DISPLAY, 'ko-KR');
  const group = (): HTMLElement | undefined => [...panel.querySelectorAll<HTMLElement>('.prop-group')].find((s) => text(s.querySelector('h2')) === '용접 표');
  const button = (label: string): HTMLButtonElement => [...panel.querySelectorAll('button')].find((x) => text(x) === label)!;
  const items = (): HTMLElement[] => [...group()!.querySelectorAll<HTMLElement>('[role=listitem]')];
  const row = (r: HTMLElement): string => [r.querySelector('button'), r.querySelector('.chip'), r.querySelector('.vol-line'), r.querySelector('.weld-set .hint')].map(text).join(' | ');
  const total = (): string => text(group()!.querySelector('.weld-total'));
  const put = (box: Element, label: string, v: string): void => {
    const input = [...box.querySelectorAll('.fit-field')].find((q) => text(q).startsWith(label))!.querySelector<HTMLInputElement>('input, select')!;
    input.value = v;
    input.dispatchEvent(new Event('change'));
  };
  const bulk = (): Element => group()!.querySelector('[aria-label="켠 이음 모두에"]')!;
  const find = async (): Promise<void> => {
    button('용접 표').click();
    await vi.waitFor(() => expect(group()?.querySelector('[role=listitem], [role=alert]')).toBeTruthy());
  };
  const save = async (label: string): Promise<File> => {
    saved.length = 0;
    button(label).click();
    await vi.waitFor(() => expect(saved).toHaveLength(1));
    return saved[0]!;
  };

  beforeAll(async () => {
    localStorage.clear();
    await installWorkers();
    const k = new Kit();
    const rib = k.part('리브', plate([100, 6, 50]));
    const lid = [0, 60, pts([4.5, 8], [4.5, 0])] as const;
    k.add('판', plate([300, 200, 8], [...lid])).put(rib, [-60, 0, 8]).put(rib, [60, 0, 8]).add('덮개', plate([60, 60, 8], [0, 0, pts([4.5, 8], [4.5, 0])]), [0, 60, 8]).add('볼트', screw({ stem: stem(8, 30), hex: { s: 13, k: 5 } }), [0, 60, -14]).add('너트', nut(13, 6.8, 6.5), [0, 60, -6.5]);
    d = { ...k.load(), name: 'weld.step', density: null, props: { state: 'done' }, explode: 0, items: null, pmi: { presentations: [{ name: 'Weld symbol.1' }], semantic: [], views: [] } } as unknown as StepDoc;
    const cam = { yaw: 0, pitch: 0, distance: 100, target: [0, 0, 0], fovY: 0.6, projection: 'perspective', near: 1, far: 1000 };
    host = {
      fmt: f,
      isVisible: (id: string) => !off.has(d.scene.meshes.findIndex((m) => m.id === id)),
      showFaces: (faces: Map<string, number[]>, label: string) => {
        d.items = { ids: [...faces.keys()], label, ranges: true };
        done.push(`면 ${[...faces.keys()].map((id) => d.scene.meshes.findIndex((m) => m.id === id)).join()}`);
      },
      selectItems: () => void (d.items = null),
      paint: (h: { old?: { segs: Float32Array } }) => void done.push(`선 ${h.old ? h.old.segs.length / 6 : 0}`),
      isolated: false,
      isolateSelection: () => (done.push('이것만'), true),
      viewer: { getCamera: () => ({ ...cam }), canvas: { clientWidth: 800, clientHeight: 600 }, flyTo: () => void done.push('감'), itemLook: () => undefined, project: () => ({ onScreen: true }), setMesh: (m: Mesh3d) => void (layer.mesh = m), removeMesh: () => void (layer.mesh = null), setItemLooks: () => undefined },
      measured: () => Promise.resolve(true),
      saveDxf: (x: File) => Promise.resolve(void saved.push(x)),
      drawMarks: () => void d.weld?.marks(host.viewer!),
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
    weldView(d, host, tools);
    await find();
  });
  afterAll(() => {
    panel.remove();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it('같은 이음은 한 줄에, 볼트로 죈 짝은 꺼서 보이고, 정한 것만큼 합과 금액이 나온다', () => {
    expect(items().map(row)).toEqual([
      '1 2 리브 ↔ 1 판 | ×2 | 필릿 90° · 길이 100 / 100 mm · 두께 6 / 8 mm | 한쪽 · 용접 길이 100 mm',
      '2 1 판 ↔ 3 덮개 | ×1 | 겹치기 · 길이 240 / 28.274 mm · 두께 8 / 8 mm · 볼트로 죈 짝 | ',
    ]);
    const hints = [...group()!.querySelectorAll('.hint')].map(text);
    expect(hints.slice(0, 3)).toEqual(['용접일 수 있는 이음 2곳 · 볼트나 끼움으로 보여 끈 것 1곳', '누른 때 보이던 바디 6개에서 찾았습니다.', '파일에 적힌 용접 기호 1개: PMI 탭에서 켜 보십시오. 어느 이음의 것인지는 앱이 정하지 않습니다.']);
    expect(hints).toContain('볼트 · 너트 · 와셔 2개는 보지 않았습니다.');
    expect(total()).toBe('켠 이음 2곳 · 이음 길이 200 mm · 용접 길이 200 mm다리 길이를 넣지 않은 2곳은 용착 부피에 넣지 않았습니다.');
    // 한꺼번에: 켠 것에만 든다
    put(bulk(), '다리 길이', '6');
    put(bulk(), '용접할 쪽', 'all');
    put(group()!, '1 m의 값', '12.5');
    put(group()!, '1분에 용접하는 길이', '200');
    expect(total()).toBe('켠 이음 2곳 · 이음 길이 400 mm · 용접 길이 400 mm · 용착 부피 7,200 mm³ · 용접 시간 2분 · 금액 5');
    expect(weldLine(d, f)).toEqual(['용접 2곳', '용접 길이 400 mm', '용접의 금액 5(부품의 합에는 넣지 않음)']);
    // 끊어서: 간격이 토막보다 짧으면 까닭을 말하고 끊지 않은 것으로
    put(bulk(), '토막 길이', '30');
    put(bulk(), '토막 간격', '20');
    expect([text(group()!.querySelector('[role=alert]:not([hidden])')), total().includes('용접 길이 400 mm')]).toEqual(['토막의 간격은 토막의 길이보다 커야 합니다. 그때까지는 끊지 않은 것으로 셈합니다.', true]);
    put(bulk(), '토막 간격', '60');
    expect(row(items()[0]!).split(' | ')[3]).toBe('다리 6 mm · 양쪽 · 30 mm씩 60 mm마다(토막 4개) · 용접 길이 120 mm');
    // 볼트로 죈 짝도 하나씩 켤 수 있고, 한꺼번에 정한 것을 따른다
    items()[1]!.querySelector('input')!.click();
    expect(total().startsWith('켠 이음 3곳 · 이음 길이 668.274 mm')).toBe(true);
  });

  it('줄을 누르면 두 부품만 보이고 이음의 선을 그리며, 3D의 번호와 선은 켠 것 · 보이는 것만', () => {
    done.length = 0;
    items()[0]!.querySelector('button')!.click();
    expect(done).toEqual(['면 1,0', '이것만', '선 2', '감']);
    // 펼친 줄의 칸은 이 이음에 있는 쪽만 고르게 한다
    expect([...items()[0]!.querySelectorAll('option')].map(text)).toEqual(['한쪽', '양쪽', '한 바퀴 돌려']);
    put(items()[0]!, '용접할 쪽', 'round');
    expect(row(items()[0]!).split(' | ')[3]).toContain('한 바퀴 돌려');
    const labels = (): (string | undefined)[] => d.weld!.marks(host.viewer!).map((m) => m.label);
    expect([labels(), layer.mesh!.edges!.length / 6]).toEqual([['1-1', '1-2', '2'], 4 + 4 + layer.mesh!.edges!.length / 6 - 8]);
    off.add(2);
    expect(labels()).toEqual(['1-1', '2']);
    off.clear();
    [...group()!.querySelectorAll('label.check')].find((l) => text(l).startsWith('3D에'))!.querySelector('input')!.click();
    expect([labels(), layer.mesh, d.weld!.tagged]).toEqual([[], null, false]);
  });

  it('CSV는 자리마다, 엑셀은 이음마다와 부품마다, PDF는 켠 이음만. 다시 찾으면 정한 것이 이어진다', async () => {
    const csv = String((await save('용접 표 CSV로 저장')).text).replace(/^\ufeff/, '').trim().split('\r\n');
    expect([csv.length, csv[0], csv[1]]).toEqual([4, '이음,번호 1,이름 1,번호 2,이름 2,종류,각 (°),두께 1 (mm),두께 2 (mm),쪽마다의 길이 (mm),한 바퀴의 길이 (mm),용접,용접할 쪽,다리 길이 (mm),토막 길이 (mm),토막 간격 (mm),토막 수,이음 길이 (mm),용접 길이 (mm),용착 부피 (mm³),X (mm),Y (mm),Z (mm),비고', '1-1,2,리브,1,판,필릿,90,6,8,100 / 100,212,용접함,한 바퀴 돌려,6,30,60,4,212,120,2160,-60,3,8,']);
    const sheets = await readXlsx(await bytes((await save('용접 표 엑셀로 저장')).text as Blob));
    // 리브 하나에 넷(120)씩. 덮개는 240에 30짜리 넷과, 토막보다 짧은 구멍 둘레 28.274는 끝까지
    expect([sheets.map((s) => s.name), sheets[1]!.rows.slice(1)]).toEqual([['용접 표', '부품마다의 용접'], [['1', '판', '3', '388.2743'], ['2', '리브', '2', '240'], ['3', '덮개', '1', '148.2743']]]);
    items()[1]!.querySelector('input')!.click();
    // 시험 환경에는 캔버스가 없어 한글은 유니코드 번호로 적힌다
    const code = (ko: string): string => [...ko].map((c) => `<${c.codePointAt(0)!.toString(16).toUpperCase()}>`).join('');
    const said = readPdf(String((await save('용접 표 PDF로 저장')).text)).pages.flatMap((p) => p.marks.filter(isText).map((t) => t.text)).join('').replace(/ /g, '');
    expect([code('리브'), '4×30@60', `${code('이음')}1${code('곳은')}`, '4,320mm³', code('덮개')].map((x) => said.includes(x))).toEqual([true, true, true, true, false]);
    // 그림의 번호(603차 검토): 이름표의 자리(긴 쪽의 가운데)가 가려져도 선의 끝이 보이면 놓고, 아무 데도 보이지 않으면 놓지 않는다. 왼 리브는 x -110 ~ -10이다
    photo.at = (p) => (p[0]! < -100 ? [0.5, 0.5] : null);
    const pinned = readPdf(String((await save('용접 표 PDF로 저장')).text)).pages.flatMap((p) => p.marks.filter(isText).map((t) => t.text));
    photo.at = null;
    expect(['1-1', '1-2'].map((x) => pinned.includes(x))).toEqual([true, false]);
    // 다른 이름으로 연 고친 판에서도: 이름이 같은 부품의 이음에
    button('결과 지우기').click();
    (d as { name: string }).name = 'weld-b.step';
    await find();
    expect([row(items()[0]!).split(' | ')[3], items()[1]!.querySelector('input')!.checked]).toEqual(['다리 6 mm · 한 바퀴 돌려 · 30 mm씩 60 mm마다(토막 4개) · 용접 길이 120 mm', false]);
    expect([...group()!.querySelectorAll('.hint')].map(text)).toContain('앞에 정한 것을 2줄에 이었습니다.');
    // 값과 빠르기도
    expect(total()).toContain('용접 시간');
  });
});
