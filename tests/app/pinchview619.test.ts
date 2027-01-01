// @vitest-environment jsdom
/** 619차: 움직여 보기의 「손이 끼일 데 보기」(pinchview.ts · pinchpaper.ts) — 빈 굵기를 말하기, 줄과 3D의 공, 움직임을 바꾸면 답을 지우기, 넣은 값 남기기, CSV · 엑셀 · PDF, 네 언어. 셈의 답은 tests/pinch619.test.ts */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { translate } from '../../site/i18n.mjs';
import { DEFAULT_DISPLAY, Fmt } from '../../src/app/display';
import type { StepDoc } from '../../src/app/doc';
import type { FindHost } from '../../src/app/findgroup';
import { desiredLooks, type LookInput } from '../../src/app/looks';
import { moveTool } from '../../src/app/movetool';
import type { MoveHost } from '../../src/app/moveview';
import '../../src/app/moveview';
import type { PanelHost } from '../../src/app/panel';
import { skinOf } from '../../src/app/pinchask';
import '../../src/app/pinchpaper';
import '../../src/app/pinchview';
import { readXlsx } from '../../src/app/xlsx';
import { write } from '../comparecheck';
import { isText, readPdf } from '../pdfread';
import { block } from '../pinchcheck';
import { readText } from '../wallcheck';

const plain = (s: string): string => s.replace(/[\u2066-\u2069]/g, '').replace(/ \/ body/g, '');
const text = (el: Element | null | undefined): string => plain(el?.textContent ?? '').replace(/\s+/g, ' ').trim();
const bytes = (b: Blob): Promise<Uint8Array> =>
  new Promise((ok) => {
    const r = new FileReader();
    r.onload = () => ok(new Uint8Array(r.result as ArrayBuffer));
    r.readAsArrayBuffer(b);
  });
type File = Parameters<FindHost['saveDxf']>[0];

describe('619차 손이 끼일 데의 칸', () => {
  let d: StepDoc;
  let host: MoveHost;
  let panel: HTMLElement;
  const saved: File[] = [];
  const meshes = new Map<string, { positions: Float32Array; origin?: number[] }>();
  const labels: string[] = [];
  const button = (label: string): HTMLButtonElement => [...panel.querySelectorAll('button')].find((b) => text(b) === label)!;
  const pane = (): HTMLElement => panel.querySelector('.pinch')!;
  const field = (label: string, row = 0): HTMLInputElement => [...pane().querySelectorAll('.pinch-size')[row]!.querySelectorAll('label')].find((l) => text(l).startsWith(label))!.querySelector('input')!;
  const put = (x: HTMLInputElement, v: string): void => {
    x.value = v;
    x.dispatchEvent(new Event('change'));
  };
  const choose = (label: string, v: string): void => put([...panel.querySelectorAll('.move .fit-field')].find((q) => text(q.firstElementChild).startsWith(label))!.querySelector<HTMLInputElement>('select, input')!, v);
  const rows = (): string[] => [...pane().querySelectorAll('[role=listitem]')].map((r) => [...r.children].map(text).join(' | '));
  const status = (): string => text(pane().querySelector('[role=status]'));
  const find = async (): Promise<void> => {
    button('끼일 데 찾기').click();
    await vi.waitFor(() => expect(button('끼일 데 CSV로 저장')).toBeTruthy());
  };

  beforeAll(async () => {
    localStorage.clear();
    const scopes = new Map<string, { onmessage: ((e: { data: unknown }) => void) | null; postMessage: (m: unknown) => void }>();
    for (const [name, load] of [['opencad-step-fits', () => import('../../src/worker/check.worker')], ['opencad-step-move', () => import('../../src/worker/move.worker')], ['opencad-step-pinch', () => import('../../src/worker/pinch.worker')]] as const) {
      const scope = { onmessage: null, postMessage: (_: unknown): void => {} };
      vi.stubGlobal('self', scope);
      await load();
      scopes.set(name, scope);
    }
    vi.unstubAllGlobals();
    vi.stubGlobal('Worker', class {
      onmessage: ((e: { data: unknown }) => void) | null = null;
      private stopped = false;
      constructor(_: URL, private readonly o: { name: string }) {}
      postMessage(m: unknown): void {
        const scope = scopes.get(this.o.name)!;
        queueMicrotask(() => {
          if (this.stopped) return;
          scope.postMessage = (r) => void (this.stopped || this.onmessage?.({ data: r }));
          scope.onmessage?.({ data: m });
        });
      }
      terminate(): void {
        this.stopped = true;
      }
    });
    await open(0, '26');
  });
  /** 밀대의 앞면이 x + 20, 벽이 50에 있는 조립을 열고, X 쪽으로 end만큼 움직이며 볼 칸까지 연다 */
  const open = async (x: number, end: string): Promise<void> => {
    d = readText(write({ name: 'Asm', kids: [{ name: 'Ram', solid: block(x, 0, 0, x + 20, 30, 30) }, { name: 'Wall', solid: block(50, -20, -20, 60, 50, 50) }] })) as StepDoc;
    const viewer = {
      getCamera: () => ({ yaw: 0, pitch: 0, distance: 100, target: [0, 0, 0], fovY: 0.6, projection: 'perspective', near: 1, far: 1000 }), setCamera: () => {}, canvas: { clientWidth: 800, clientHeight: 600 }, flyTo: () => Promise.resolve(),
      project: () => ({ onScreen: true }), setMesh: (m: { id: string; positions: Float32Array }) => void meshes.set(m.id, m), removeMesh: (id: string) => void meshes.delete(id), setItemLooks: () => {},
    };
    host = {
      fmt: new Fmt('mm', DEFAULT_DISPLAY, 'ko-KR'), viewer, paint: () => {}, say: () => {}, saveDxf: (x: File) => Promise.resolve(void saved.push(x)), fail: () => () => undefined,
      drawMarks: () => void labels.splice(0, 99, ...(d.pinch?.marks(viewer as never) ?? []).map((m) => (m as { label: string }).label)),
    } as unknown as MoveHost;
    panel = document.body.appendChild(document.createElement('div'));
    const [tools, tree] = [document.createElement('div'), document.createElement('section')];
    tree.className = 'prop-group';
    tree.append(tools);
    panel.append(tree);
    d.items = { ids: [d.scene.meshes.find((m) => plain(m.name!) === 'Ram')!.id], label: '' } as never;
    moveTool(d, host as PanelHost, tools);
    button('움직여 보기').click();
    await vi.waitFor(() => expect(panel.querySelector('.move-say')).toBeTruthy());
    choose('움직임', 'slide');
    choose('미는 방향', 'x');
    choose('끝', end);
    await vi.waitFor(() => expect(button('손이 끼일 데 보기')).toBeTruthy());
    button('손이 끼일 데 보기').click();
    await vi.waitFor(() => expect(pane()).toBeTruthy());
  };
  const shut = (): void => {
    (d.move as { close(): void } | undefined)?.close();
    panel.remove();
  };
  afterAll(() => {
    shut();
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it('굵기를 넣지 않으면 비었다고 말하고, 넣으면 자리마다 언제 · 가장 좁은 틈 · 들어올 길 · 얼마나 벌리거나 막아야 하는지를 적는다', async () => {
    button('끼일 데 찾기').click();
    const empty = status();
    put(field('몸의 굵기'), '12');
    put(field('늘 벌어져'), '8');
    const wrong = [text(pane().querySelector('[role=alert]:not([hidden])')), field('몸의 굵기').value];
    put(field('늘 벌어져'), '');
    await find();
    expect([empty, wrong, status(), button('손이 끼일 데 보기')]).toEqual(['비어 있어 셈하지 않았습니다: 몸의 굵기', ['늘 벌어져 있어야 할 틈은 몸의 굵기보다 좁을 수 없습니다.', '12'], '물리는 데 1곳', undefined]);
    const [row] = rows();
    expect(row!.replace(/약 [\d.,]+ mm²/, '약 □').replace(/약 [\d.]+ mm 안/, '약 □ 안').replace(/부터 [\d.]+ mm까지/, '부터 □까지')).toBe('1. 손가락 Ø12 mm | Ram ↔ Wall | 끝으로 갈 때 18 mm부터 □까지 물림 · 좁은 동안 18 mm ~ 26 mm | 가장 좁은 틈 4 mm(26 mm에서) · 닿는 넓이 약 □ | 밖에서 들어올 수 있음: 0 mm에서 약 □ 안 | 늘 12 mm까지 벌리려면 8 mm 더 벌려야 함 · 늘 막으려면 가장 벌어지는 30 mm도 12 mm보다 좁아야 함');
  });

  it('줄을 누르면 처음 물리는 자세로 가서 그 굵기의 공을 두고, 두 부품은 비쳐 보인다. 움직임이나 값을 바꾸면 답과 그림을 지운다', async () => {
    const before = [[...meshes.keys()], [...labels]];
    button('1. 손가락 Ø12 mm').click();
    const P = meshes.get('pinch-ball')!;
    const looks = desiredLooks(d.move!.looks({ items: d.scene.meshes, products: d.products, opacity: new Map(), dim: null, partColors: false } as unknown as LookInput));
    const faint = [...looks.values()].map((l) => l.alpha);
    expect([before, Math.max(...P.positions).toFixed(3), P.origin!.map((v) => Math.round(v))[0], panel.querySelector<HTMLInputElement>('.move-num input')!.value, faint, document.activeElement === pane().querySelector('[data-pinch="0"]')]).toEqual([[['pinch-0'], ['1']], '6.000', 44, '18', [0.35, 0.35], true]);
    put(field('몸의 굵기'), '16');
    const gone = [meshes.size, labels.length, text(pane()).includes('값이 바뀌었습니다')];
    put(field('몸의 굵기'), '12');
    await find();
    expect([gone, JSON.parse(localStorage.getItem('opencad-step.pinch')!).parts[0]]).toEqual([[0, 0, true], { name: '손가락', d: 12, open: null, shut: null }]);
    // 굵기가 둘이면 답에서는 둘 다, 줄을 고르면 그 굵기만 칠한다(거의 같은 높이의 두 칠이 비치며 얼룩지지 않게)
    put(field('몸의 굵기', 1), '16');
    await find();
    const painted = (): string[] => [...meshes.keys()].filter((k) => k !== 'pinch-ball').sort();
    const both = painted();
    button('2. 손 Ø16 mm').click();
    const one = painted();
    button('1. 손가락 Ø12 mm').click();
    expect([both, one, painted()]).toEqual([['pinch-0', 'pinch-1'], ['pinch-1'], ['pinch-0']]);
    put(field('몸의 굵기', 1), '');
    await find();
  });

  it('CSV · 엑셀 · PDF가 화면과 같은 답을 적고, 네 언어의 화면에 한국어가 남지 않는다. 면의 표가 없는 부품도 막는 것으로 본다', async () => {
    button('끼일 데 CSV로 저장').click();
    await vi.waitFor(() => expect(saved.length).toBe(1));
    button('끼일 데 엑셀로 저장').click();
    await vi.waitFor(() => expect(saved.length).toBe(2));
    button('끼일 데 PDF로 저장').click();
    await vi.waitFor(() => expect(saved.length).toBe(3));
    const csv = plain(saved[0]!.text as string).split('\r\n').filter(Boolean).map((l) => l.split(','));
    const sheets = await readXlsx(await bytes(saved[1]!.text as Blob));
    const pdf = plain(readPdf(saved[2]!.text as never).pages.flatMap((p) => p.marks.filter(isText).map((x) => x.text)).join(' '));
    expect([saved.map((s) => s.tail), csv.length, csv[1]!.slice(0, 7), csv[1]!.slice(8, 11).map((v) => Number(v).toFixed(2)), csv[1]![14], sheets.map((s) => s.rows.length > 1)]).toEqual([['-pinch.csv', '-pinch.xlsx', '-pinch.pdf'], 2, ['1', '손가락', '12', 'Ram', 'Wall', '끝으로 갈 때', '18'], ['4.00', '26.00', '30.00'], '8', [true, true]]);
    // 글자를 그리지 못하는 시험 환경에서는 영어로 적힌다
    expect(['Pinch points: 1', 'Finger Ø12 mm', 'narrowest gap 4 mm', 'Ram', 'Wall'].filter((s) => !pdf.includes(s))).toEqual([]);
    const left = ['en', 'de', 'ja', 'zh-CN'].flatMap((l) => [...pane().querySelectorAll('span, p, h3, b, button, option')].filter((e) => !e.children.length).map(text).filter((s) => /[가-힣]/.test(s)).map((s) => translate(s, l)).filter((s) => /[가-힣]/.test(s)).map((s) => `${l} ${s}`));
    expect(left).toEqual([]);
    const m = d.scene.meshes[1]!;
    const bare = skinOf({ scene: { ...d.scene, meshes: [{ ...m, closed: false }] }, faces: null } as never, m.id)!;
    expect([bare.faceNames, bare.triStart[1], skinOf(d, '없는 것')]).toEqual([['mesh'], 12, null]);
  });

  it('범위를 덜 넣어 물리는 데가 없으면, 그 범위에서의 답이고 굵기만큼 벌어진 적이 없다고 화면과 CSV · 엑셀 · PDF가 말한다', async () => {
    // 조립된 자리에서 벽까지 5이고 1까지 가는 만큼만 넣는다
    shut();
    await open(25, '4');
    put(field('몸의 굵기'), '12');
    await find();
    const said = ['넣은 범위에서는 이 굵기가 들어갔다가 물리는 데를 찾지 못했습니다.', '12 mm만큼은 한 번도 벌어지지 않아 적지 않은 데가 두 부품 1쌍에 있습니다(가장 벌어질 때 약 5 mm). 더 벌어지는 기구면 범위를 넓혀 다시 찾으십시오.', '넣은 범위 안에서 한 번도 그 굵기만큼 벌어지지 않는 데는 적지 않습니다. 기구가 실제로 벌어지는 끝까지 범위에 넣으십시오.'];
    const status = pane().querySelector('.move-say')!;
    expect([status, status.nextElementSibling, status.nextElementSibling!.nextElementSibling].map(text)).toEqual(said);
    expect([...pane().querySelectorAll('p')].filter((p) => text(p) === said[2]).length).toBe(2);
    saved.length = 0;
    for (const [i, k] of ['CSV', '엑셀', 'PDF'].entries()) {
      button(`끼일 데 ${k}로 저장`).click();
      await vi.waitFor(() => expect(saved.length).toBe(i + 1));
    }
    const rows = plain(saved[0]!.text as string).split('\r\n').filter(Boolean).map((l) => l.split(','));
    expect([rows.slice(1).map((r) => r.filter(Boolean)), rows.every((r) => r.length === rows[0]!.length), saved[0]!.notes[0], saved[1]!.notes[0]]).toEqual([said.map((s) => [s]), true, '손이 끼일 데를 CSV로 저장했습니다: 자리마다 한 줄, 모두 0줄.', '손이 끼일 데를 엑셀로 저장했습니다: 자리와 넣은 값의 장, 자리 0곳.']);
    const sheets = (await readXlsx(await bytes(saved[1]!.text as Blob))).map((s) => JSON.stringify(s.rows));
    expect(said.slice(1).map((s) => sheets.map((q) => q.split(s).length - 1))).toEqual([[1, 1], [1, 1]]);
    const pdf = plain(readPdf(saved[2]!.text as never).pages.flatMap((p) => p.marks.filter(isText).map((x) => x.text)).join(' '));
    expect(['Within the entered range, no place was found', 'never open to 12 mm and are not listed. Pairs of parts: 1 (widest opening about 5 mm)', 'Enter the range all the way'].map((s) => pdf.split(s).length - 1)).toEqual([1, 1, 1]);
    const left = ['en', 'de', 'ja', 'zh-CN'].flatMap((l) => said.map((s) => translate(s, l)).filter((s) => /[가-힣]/.test(s)));
    expect(left).toEqual([]);
  });
});
