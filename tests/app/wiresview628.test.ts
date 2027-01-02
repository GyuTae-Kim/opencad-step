// @vitest-environment jsdom
/**
 * 628차: 호스와 케이블의 「여러 가닥의 배선」(wiresview.ts) — 가지를 줄기에 붙이기, 가닥의 표와 읽지 못한 줄, 가닥마다 자를 길이와 묶음의 지름, 비운 값과 길을 모르는 가닥, 3D에서 지나는 길, 저장한 파일과 다시 열기, 네 언어. 셈은 실제 워커의 코드다
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { translate } from '../../site/i18n.mjs';
import { DEFAULT_DISPLAY, Fmt, setScreenLanguage } from '../../src/app/display';
import type { StepDoc } from '../../src/app/doc';
import { hoseTool } from '../../src/app/hosetool';
import type { HoseHost } from '../../src/app/hoseview';
import '../../src/app/hosepaper';
import type { PanelHost } from '../../src/app/panel';
import { readWires } from '../../src/app/wiresask';
import { readCsv, readXlsx } from '../../src/app/xlsx';
import { Kit, plate, through } from '../fitcheck';
import { isText, readPdf } from '../pdfread';

type Handler = ((e: unknown) => void) | null;
const inner: { onmessage: Handler; postMessage: (m: unknown) => void } = { onmessage: null, postMessage: () => {} };
class Direct {
  onmessage: Handler = null;
  postMessage(m: unknown): void {
    const sent = structuredClone(m);
    setTimeout(() => {
      inner.postMessage = (r) => this.onmessage?.({ data: structuredClone(r) });
      inner.onmessage?.({ data: sent });
    });
  }
  terminate(): void {}
}
/** jsdom의 Blob에는 arrayBuffer가 없다 */
const bytesOf = (b: Blob): Promise<Uint8Array> => new Promise((done) => { const r = new FileReader(); r.onload = () => done(new Uint8Array(r.result as ArrayBuffer)); r.readAsArrayBuffer(b); });
const text = (el: Element | null | undefined): string => (el?.textContent ?? '').replace(/[\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim();
type File = Parameters<NonNullable<HoseHost['saveDxf']>>[0];

describe('628차 여러 가닥의 배선', () => {
  let d: StepDoc;
  let host: PanelHost & HoseHost;
  const panel = document.createElement('div');
  const saved: File[] = [];
  const meshes = new Map<string, { positions: Float32Array }>();
  const words = new Set<string>();
  let marks: { label?: string }[] = [];
  const view = (): HTMLElement => panel.querySelector<HTMLElement>('[data-hose]')!;
  const pane = (): HTMLElement => view().querySelector<HTMLElement>('.hose-wires')!;
  const button = (label: string): HTMLButtonElement => [...panel.querySelectorAll('button')].find((b) => text(b) === label || b.getAttribute('aria-label') === label)!;
  const hear = (): void => {
    for (const e of view().querySelectorAll('*')) for (const s of [e.getAttribute('aria-label') ?? '', e.getAttribute('title') ?? '', ...[...e.childNodes].filter((q) => q.nodeType === 3).map((q) => q.nodeValue!)]) if (/[가-힣]/.test(s)) words.add(s.trim());
  };
  const type = (label: string, v: string, at: HTMLElement = view()): void => {
    const el = [...at.querySelectorAll('.fit-field')].find((q) => text(q).startsWith(label))?.querySelector('input') ?? at.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
    el.value = v;
    el.dispatchEvent(new Event('change'));
    hear();
  };
  const choose = (label: string, pick: string): void => {
    const el = view().querySelector<HTMLSelectElement>(`select[aria-label="${label}"]`)!;
    el.value = [...el.options].find((o) => text(o) === pick)!.value;
    el.dispatchEvent(new Event('change'));
    hear();
  };
  const table = (): HTMLTextAreaElement => pane().querySelector('textarea')!;
  const write = (v: string): void => {
    table().value = v;
    table().dispatchEvent(new Event('change'));
    hear();
  };
  const listed = (name: string): string[] => [...view().querySelectorAll(`[aria-label="${name}"] > [role=listitem]`)].map(text);
  const said = (): string => text(pane().querySelector('.move-say'));
  const wrong = (): string => text(pane().querySelector('[role=alert]:not([hidden])'));
  const pick = (i: number, point: [number, number, number]): void => {
    const m = d.scene.meshes[i]!;
    const t = d.faces!.tables[d.faces!.tableOf.get(m.id)!]!;
    const face = [...t.kinds].findIndex((k) => d.faces!.kinds[k] === 'cylinder');
    d.faceSel = [{ face: { meshId: m.id, face, kind: 'cylinder' }, pick: { point } }] as unknown as StepDoc['faceSel'];
  };
  const settle = async (): Promise<void> => {
    await vi.waitFor(() => expect(view().textContent).not.toContain('계산 중…'), { timeout: 10_000, interval: 5 });
    hear();
  };
  const open = async (): Promise<void> => {
    button('호스와 케이블').click();
    await vi.waitFor(() => expect(view()).toBeTruthy(), { timeout: 10_000 });
    await settle();
  };

  beforeAll(async () => {
    localStorage.clear();
    vi.stubGlobal('self', inner);
    await import('../../src/worker/hose.worker');
    vi.unstubAllGlobals();
    vi.stubGlobal('Worker', Direct);
    // 위아래로 300 떨어진 판 둘(가운데에 Ø12 구멍)과 옆의 판 하나, 줄기에서 12 떨어져 선 판
    const k = new Kit().add('Bottom', plate([80, 80, 10], [0, 0, through(6, 10)])).add('Top', plate([80, 80, 10], [0, 0, through(6, 10)]), [0, 0, 300]).add('Side', plate([60, 60, 10], [0, 0, through(6, 10)]), [150, 0, 200]).add('Wall', plate([20, 60, 40]), [-22, 0, 60]);
    d = { ...k.load(), name: 'loom.step', density: null, props: { state: 'done', pending: new Set() }, explode: 0, faceSel: [] } as unknown as StepDoc;
    const viewer = {
      getCamera: () => ({ yaw: 0, pitch: 0, distance: 100, target: [0, 0, 0], fovY: 0.6, projection: 'perspective', near: 1, far: 1000 }), canvas: { clientWidth: 800, clientHeight: 600 }, flyTo: vi.fn(), project: () => ({ onScreen: true }),
      setMesh: (m: { id: string; positions: Float32Array }) => void meshes.set(m.id, m), removeMesh: (id: string) => void meshes.delete(id), setItemLooks: () => {}, renderImage: () => { throw new Error('그리지 못함'); }, setGridVisible: () => {}, setTheme: () => {},
    };
    host = {
      fmt: new Fmt('mm', { ...DEFAULT_DISPLAY, decimals: 1 }, 'ko-KR'), isVisible: () => true, viewer, saveDxf: (x: File) => Promise.resolve(void saved.push(x)), fail: () => () => undefined, say: () => {}, toast: () => {},
      drawMarks: () => void (marks = (d.hose?.marks(viewer as never) ?? []) as typeof marks),
    } as unknown as PanelHost & HoseHost;
    const tools = document.createElement('div');
    const tree = document.createElement('section');
    tree.className = 'prop-group';
    tree.append(tools);
    panel.className = 'panel-body';
    panel.append(tree);
    document.body.append(panel);
    hoseTool(d, host, tools);
    await open();
    pick(0, [6, 0, 9]);
    button('고른 면을 첫 끝으로').click();
    pick(1, [6, 0, 301]);
    button('고른 면을 뒤 끝으로').click();
    for (const [a, b] of [['첫 끝에 물리는 길이', '20'], ['뒤 끝에 물리는 길이', '15'], ['둘 틈', '2']] as const) type(a, b);
    await settle();
    button('줄 더하기').click();
    pick(2, [156, 0, 201]);
    button('고른 면을 뒤 끝으로').click();
    hear();
    await settle();
  });
  afterAll(() => {
    panel.remove();
    vi.unstubAllGlobals();
  });

  it('가지의 끝을 줄기에서 가장 가까운 데에 붙이고, 가지까지의 길이를 줄기의 끝이 아니라 붙은 데까지 더한다', async () => {
    const before = listed('줄');
    // 줄기를 아직 셈하는 동안 붙여도 첫 끝에 붙지 않는다
    button('다시 셈하기').click();
    choose('첫 끝: 다른 줄에 붙이기', '줄 1');
    await settle();
    const at = view().querySelector<HTMLInputElement>('[data-key="tieAt0"]')!.value;
    // 붙인 끝에는 물리는 길이를 묻지 않는다
    const asked = [...view().querySelectorAll('.fit-field')].map(text).filter((s) => /물리는 길이|곧게 나갈/.test(s)).length;
    type('뒤 끝에 물리는 길이', '10');
    write('W1; E1; E2; 2; 8\nW2; E1; E3; 3; 8\nW3; E3; E2; 2; 8\nW2; E1; E3; 3; 8');
    type('가닥의 여유', '2', pane());
    await settle();
    const wires = listed('가닥마다 자를 길이');
    const cuts = [...view().querySelectorAll('[aria-label="가닥마다 자를 길이"] .prop-row > b')].map((b) => Number(text(b).replace(/[^\d.]/g, '')));
    const branch = Number(/길이 ([\d.]+) mm/.exec(listed('줄')[1]!)![1]);
    // 줄기 290(10 ~ 300), 붙은 데는 첫 끝에서 190
    const want = [(290 + 35) * 1.02, (190 + branch + 30) * 1.02, (branch + 100 + 25) * 1.02];
    expect([before[1], at, asked, want.map((w, i) => { const v = cuts[i]! - w; return v > -0.11 && v < 0.21; }), wires[0]!.includes('E1 → 갈림 1 → E2'), wires[2]!.includes('E3 → 갈림 1 → E2'), said()]).toEqual(['줄 2줄 빼기두 끝을 고르지 않음', '190', 2, [true, true, true], true, true, '가닥마다 길이 하나씩이고, 넣은 값으로 본 것에서는 걸리는 데가 없습니다']);
    // 토막마다: 줄기의 아래는 셋(2 · 3 · 3), 위는 둘(2 · 2), 가지는 셋
    const parts = listed('토막마다 묶음의 지름');
    expect([parts.length, parts.map((s) => /가닥 (\d)개/.exec(s)![1]).join(), parts.filter((s) => s.includes('Ø4 mm')).length, text(pane()).includes('이름이 같은 가닥이 있습니다. 따로 세었습니다: W2 ×2'), listed('끝마다 모이는 가닥').map((s) => s.replace(/(Bottom|Top|Side)/, ' $1'))]).toEqual([3, '3,2,3', 1, true, ['E13 Bottom · W1 · W2 · W2', 'E22 Top · W1 · W3', 'E33 Side · W2 · W3 · W2']]);
  });

  it('줄은 묶음의 지름으로 재고, 가닥을 누르면 지나는 길만 밝아진다. 줄마다의 자를 길이는 내지 않는다', async () => {
    button('줄 1').click();
    await settle();
    // 벽은 줄기의 가운데에서 12: 묶음의 반을 뺀 것이 틈이다(Ø2 · 3 · 3의 묶음은 6보다 조금 굵다)
    const near = Number(/부품([\d.]+) mm/.exec(listed('줄의 답').find((s) => s.startsWith('가장 가까운 부품') && s.includes('Wall'))!)![1]);
    const before = [...meshes.keys()].sort();
    pane().querySelector<HTMLButtonElement>('[data-key="wire2"]')!.click();
    const lit = meshes.get('hose-lit')!;
    const origin = (meshes.get('hose-lit') as unknown as { origin: number[] }).origin;
    const low = Array.from({ length: lit.positions.length / 3 }, (_, i) => lit.positions[i * 3 + 2]! + origin[2]!).reduce((a, b) => Math.min(a, b));
    const on = [pane().querySelector('[data-key="wire2"]')!.getAttribute('aria-pressed'), (host.viewer as unknown as { flyTo: { mock: { calls: unknown[] } } }).flyTo.mock.calls.length > 0];
    pane().querySelector<HTMLButtonElement>('[data-key="wire2"]')!.click();
    expect([near > 8.5 && near < 9, before, low > 150, on, [...meshes.keys()].sort(), listed('줄의 답').some((s) => s.startsWith('자를 길이')), marks.map((m) => m.label!.replace(/[\u2066-\u2069]/g, '')).sort()]).toEqual([true, ['hose-ok'], true, ['true', true], ['hose-ok'], false, ['E1', 'E2', 'E3', '갈림 1', '줄 1', '줄 2']]);
  });

  it('비운 지름, 없는 이름, 읽지 못한 줄이 있으면 묶음의 지름이나 길이를 내지 않고 까닭을 말한다', async () => {
    write('W1; E1; E2; 2\nW2; E1; E3\nW3; E3; E9; 2');
    await settle();
    const one = [said(), listed('가닥마다 자를 길이')[2], listed('토막마다 묶음의 지름').filter((s) => s.includes('들어가는 지름 —')).length, [...pane().querySelectorAll('.hint')].map(text).filter((s) => /지 않은 가닥/.test(s)).length];
    write('W1; E1; E2; 2\nW2; E1; E3; about 3\nW3; E1; E2; 1,5');
    await settle();
    const two = [wrong(), listed('가닥마다 자를 길이'), table().value.includes('about 3')];
    write('W1,E1,E2,1,5');
    const three = wrong();
    write('W1; E1; E2; 1,5; 10');
    await settle();
    expect([one, two, three, wrong(), table().value, listed('가닥마다 자를 길이').length]).toEqual([
      ['길을 모르는 가닥 1개', 'W3—이 이름의 끝이 없습니다: E9', 3, 2],
      ['읽지 못한 줄이 있어 표를 넣지 않았습니다. 읽지 못한 줄: 2 지름이나 굽힘 반지름을 수로 읽지 못했습니다', [], true],
      '읽지 못한 줄이 있어 표를 넣지 않았습니다. 읽지 못한 줄: 1 쉼표가 소수점인지 칸을 나눈 것인지 알 수 없습니다. 쌍반점(;)으로 나눠 적으십시오', '', 'W1; E1; E2; 1.5; 10', 1,
    ]);
  });

  it('끝의 이름을 바꾸면 가닥이 따라가고, 저장한 표는 어느 언어로든 다시 들어온다. 다시 열어도 그대로다', async () => {
    type('줄 2 뒤 끝', 'Lamp', pane());
    choose('더할 가닥의 첫 끝', 'Lamp');
    choose('더할 가닥의 뒤 끝', 'E1');
    type('더할 가닥의 이름', 'W <9>');
    type('더할 가닥의 바깥 지름', '4');
    button('가닥 더하기').click();
    await settle();
    const now = table().value;
    for (const [i, l] of (['ko', 'en', 'de', 'ja', 'zh-CN'] as const).entries()) {
      setScreenLanguage(l);
      button('가닥의 표 CSV로 저장').click();
      await vi.waitFor(() => expect(saved).toHaveLength(i + 1), { timeout: 10_000 });
    }
    button('그림과 표 PDF로 저장').click();
    await vi.waitFor(() => expect(saved).toHaveLength(6), { timeout: 10_000 });
    button('엑셀로 저장').click();
    await vi.waitFor(() => expect(saved).toHaveLength(7), { timeout: 10_000 });
    setScreenLanguage('ko');
    const back = saved.slice(0, 5).map((x) => readWires(readCsv((x.text as string).replace('\ufeff', '')), 1, true));
    const pages = readPdf(saved[5]!.text as string).pages.flatMap((p) => p.marks.filter(isText).map((q) => q.text));
    const sheets = await readXlsx(await bytesOf(saved[6]!.text as Blob));
    expect([now, back.map((b) => JSON.stringify(b)).filter((s, _, all) => s !== all[0]).length, back[0], pages.filter((s) => /[가-힣]/.test(s)), pages.some((s) => s.includes('W <9>')), sheets.length, sheets.flatMap((s) => [s.name, ...s.rows.flat()]).filter((s) => /[가-힣]/.test(s))]).toEqual([
      'W1; E1; E2; 1.5; 10\nW <9>; Lamp; E1; 4', 0, { wires: [{ name: 'W1', from: 'E1', to: 'E2', od: 1.5, bend: 10 }, { name: 'W <9>', from: 'Lamp', to: 'E1', od: 4, bend: null }], bad: [] }, [], true, 4, [],
    ]);
    button('닫기').click();
    await open();
    expect([table().value, listed('가닥마다 자를 길이').length, listed('줄').map((s) => s.includes('여러 가닥의 묶음'))]).toEqual([now, 2, [true, true]]);
    // 줄기를 빼면 가지는 붙을 데를 잃고, 가닥은 길을 잃는다
    button('줄 1 빼기').click();
    await settle();
    expect([listed('줄'), pane().querySelector('[aria-label="가닥마다 자를 길이"]')]).toEqual([['줄 1줄 빼기두 끝을 고르지 않음'], null]);
  });

  it('화면의 말이 네 언어에 모두 있다', () => {
    const left = ['en', 'de', 'ja', 'zh-CN'].flatMap((l) => [...words].filter((s) => /[가-힣]/.test(translate(s, l))).map((s) => `${l} ${s}`));
    expect([words.size > 120, left]).toEqual([true, []]);
  });
});
