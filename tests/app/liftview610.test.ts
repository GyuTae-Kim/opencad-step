// @vitest-environment jsdom
/**
 * 610차: 제품 탭의 「들어 올릴 때」(liftview.ts) — 무게를 모르면 답하지 않기, 고른 구멍을 걸 자리로, 나사 구멍에서 찾기, 줄의 길이와 한도를 바꾸면 다시 셈하기, 3D에 겹치는 줄과 훅, CSV · PDF, 네 언어. 구멍 찾기는 실제 워커의 코드다
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { translate } from '../../site/i18n.mjs';
import { DEFAULT_DISPLAY, Fmt } from '../../src/app/display';
import type { StepDoc } from '../../src/app/doc';
import type { LiftHost } from '../../src/app/liftview';
import { liftTool } from '../../src/app/lifttool';
import '../../src/app/liftpaper';
import type { PanelHost } from '../../src/app/panel';
import { Kit, plate, rod } from '../fitcheck';
import { isText, readPdf } from '../pdfread';
import { installWorkers } from '../setcheck';
import { pts } from '../solids';

const text = (el: Element | null | undefined): string => (el?.textContent ?? '').replace(/[\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim();
type File = Parameters<NonNullable<LiftHost['saveDxf']>>[0];

describe('610차 들어 올릴 때의 묶음', () => {
  let d: StepDoc;
  let host: PanelHost & LiftHost;
  const panel = document.createElement('div');
  const hidden = new Set<string>();
  const saved: File[] = [];
  const meshes = new Map<string, { positions: Float32Array; edges?: Float32Array }>();
  let marks: { label?: string }[] = [];
  const view = (): HTMLElement => panel.querySelector<HTMLElement>('.lift')!;
  const button = (label: string): HTMLButtonElement => [...panel.querySelectorAll('button')].find((b) => text(b) === label || b.getAttribute('aria-label') === label)!;
  const field = (label: string): HTMLInputElement => [...view().querySelectorAll('.fit-field')].find((q) => text(q).startsWith(label))!.querySelector('input')!;
  const type = (label: string, v: string, el = field(label)): void => {
    el.value = v;
    el.dispatchEvent(new Event('change'));
  };
  const listed = (name: string): string[] => [...view().querySelectorAll(`[aria-label="${name}"] > [role=listitem]`)].map(text);
  const said = (): string => text(view().querySelector('.move-say[role=status]'));

  beforeAll(async () => {
    localStorage.clear();
    await installWorkers();
    const k = new Kit().add('Base', plate([400, 200, 40], ...[[-180, -80], [180, -80], [180, 80], [-180, 80]].map(([x, y]): [number, number, ReturnType<typeof pts>] => [x!, y!, pts([5.1, 40], [5.1, 15], [0, 12])]))).add('Motor', rod(50, 100), [100, 0, 40]);
    d = { ...k.load(), name: 'asm.step', density: null, props: { state: 'done', pending: new Set() }, explode: 0, faceSel: [] } as unknown as StepDoc;
    const viewer = {
      getCamera: () => ({ yaw: 0, pitch: 0, distance: 100, target: [0, 0, 0], fovY: 0.6, projection: 'perspective', near: 1, far: 1000 }), canvas: { clientWidth: 800, clientHeight: 600 }, flyTo: vi.fn(), project: () => ({ onScreen: true }),
      setMesh: (m: { id: string; positions: Float32Array; edges?: Float32Array }) => void meshes.set(m.id, m), removeMesh: (id: string) => void meshes.delete(id), setItemLooks: () => {}, renderImage: () => { throw new Error('그리지 못함'); }, setGridVisible: () => {}, setTheme: () => {},
    };
    host = {
      fmt: new Fmt('mm', DEFAULT_DISPLAY, 'ko-KR'), isVisible: (id: string) => !hidden.has(id), viewer, measured: () => Promise.resolve(true), saveDxf: (x: File) => Promise.resolve(void saved.push(x)), fail: () => () => undefined, say: () => {}, toast: () => {},
      setDensity: (v: number | null) => void (d.density = v), drawMarks: () => void (marks = (d.lift?.marks(viewer as never) ?? []) as typeof marks),
    } as unknown as PanelHost & LiftHost;
    const tools = document.createElement('div');
    const tree = document.createElement('section');
    tree.className = 'prop-group';
    tree.append(tools);
    panel.className = 'panel-body';
    panel.append(tree);
    document.body.append(panel);
    liftTool(d, host, tools);
    button('들어 올릴 때').click();
    await vi.waitFor(() => expect(view()).toBeTruthy());
    await vi.waitFor(() => expect(view().querySelector('.lift-hunt')).toBeNull());
  });
  afterAll(() => {
    panel.remove();
    vi.unstubAllGlobals();
  });

  it('무게를 모르면 까닭을 말하고, 재질과 무게를 넣은 뒤 나사 구멍 넷을 찾아 걸면 기울기와 힘이 나온다', () => {
    expect([text(view().querySelector('.move-say')), listed('드는 부품의 무게').map((s) => s.replace(/하나의 무게 ?\(kg\)/, '|'))]).toEqual(['드는 부품 2개 · 무게를 모름', ['1 Base×1|밀도를 몰라 무게를 모름', '2 Motor×1|밀도를 몰라 무게를 모름']]);
    button('나사 구멍에서 찾기').click();
    expect(text(view().querySelector('[role=alert]'))).toContain('무게를 모르는 부품이 있어');
    const material = view().querySelector<HTMLSelectElement>('select[aria-label="밀도가 없는 부품의 재질"]')!;
    material.value = '7850';
    material.dispatchEvent(new Event('change'));
    type('', '30', view().querySelector<HTMLInputElement>('input[aria-label="하나의 무게 (kg): 2. Motor"]')!);
    expect(text(view().querySelector('.move-say'))).toMatch(/^드는 부품 2개 · 무게 ≈ 5\d(\.\d)? kg$/);
    button('나사 구멍에서 찾기').click();
    const four = listed('구멍 넷');
    expect([four.length, four[0]!.startsWith('M12 · '), /구멍 사이 39\d/.test(four[0]!)]).toEqual([1, true, true]);
    view().querySelector<HTMLElement>('[aria-label="구멍 넷"] .link-btn')!.click();
    expect([listed('걸 자리').map((s) => s.slice(0, 32)), listed('줄마다의 힘').length, said()]).toEqual([expect.arrayContaining([expect.stringContaining('나사 구멍으로 보임: M12')]), 4, expect.stringMatching(/기울어 멈춤/)]);
    // 3D: 기운 물건의 선과 줄 · 훅, 번호 넷 · 무게중심 · 훅
    expect([[...meshes.keys()].sort(), marks.map((m) => m.label)]).toEqual([['lift-ghost', 'lift-sling'], ['1', '2', '3', '4', '무게중심', '훅']]);
    // 기울지 않는 길이를 셈하게 하면 기울지 않는다
    const way = view().querySelector<HTMLSelectElement>('select[aria-label="매다는 법"]')!;
    way.value = 'level';
    way.dispatchEvent(new Event('change'));
    expect([said().startsWith('0° 기울어 멈춤(줄의 길이가 2% 다르면'), [...meshes.keys()]]).toEqual([true, ['lift-sling']]);
  });

  it('고른 구멍의 벽을 걸 자리로 쓰고, 한도와 숨긴 부품을 따르며, 파일의 글은 네 언어로 옮겨진다', async () => {
    const pick = (label: string): void => button(`걸 자리 ${label} 빼기`).click();
    for (let i = 0; i < 4; i++) pick('1');
    expect(text(view().querySelector('p.hint[role=status]'))).toContain('3D에서 구멍이나 면을 고른 뒤');
    button('고른 데를 걸 자리로').click();
    expect(text(view().querySelector('[role=alert]'))).toContain('고른 뒤 누르십시오');
    // 받침의 원기둥 벽 하나와 윗면의 한 점
    const base = d.scene.meshes[0]!;
    const table = d.faces!.tables[d.faces!.tableOf.get(base.id)!]!;
    const wall = [...table.kinds].findIndex((k) => d.faces!.kinds[k] === 'cylinder');
    d.faceSel = [{ face: { meshId: base.id, face: wall, kind: 'cylinder' }, pick: { point: [0, 0, 0] } }, { face: { meshId: base.id, face: -1, kind: 'plane', normal: [0, 0, 1] }, pick: { point: [150, 10, 40] } }] as unknown as StepDoc['faceSel'];
    button('고른 데를 걸 자리로').click();
    const rows = listed('걸 자리');
    expect([rows.length, rows[0]!.includes('나사 구멍으로 보임: M12 · 지름 10.2 mm · 깊이 25 mm'), rows[1]!.includes('면 위 점'), rows[1]!.includes('150, 10, 40')]).toEqual([2, true, true, true]);
    button('고른 데를 걸 자리로').click();
    expect(text(view().querySelector('[role=alert]'))).toBe('이미 더한 자리입니다.');
    type('줄 하나가 버티는 값', '10');
    type('흔들림을 보아 힘에 곱할 수', '0.5');
    expect(text(view().querySelector('[role=alert]'))).toBe('힘에 곱할 수는 1이거나 그보다 큽니다.');
    type('흔들림을 보아 힘에 곱할 수', '1.25');
    expect([...view().querySelectorAll('.lift-care')].map(text).some((s) => s.startsWith('줄 하나가 버티는 값보다 큼(10 kg):'))).toBe(true);
    const han = /[\uac00-\ud7a3]/;
    const words = [...view().querySelectorAll('*')].flatMap((e) => [e.getAttribute('aria-label') ?? '', e.getAttribute('title') ?? '', ...[...e.childNodes].filter((q) => q.nodeType === 3).map((q) => q.nodeValue!)]).filter((s) => han.test(s));
    expect(words.length).toBeGreaterThan(50);
    expect(['en', 'de', 'ja', 'zh-CN'].flatMap((l) => [...new Set(words)].filter((s) => han.test(translate(s.trim(), l))).map((s) => `${l} ${s}`))).toEqual([]);
    button('CSV로 저장').click();
    await vi.waitFor(() => expect(saved).toHaveLength(1));
    const csv = (saved[0]!.text as string).split('\r\n');
    expect([saved[0]!.tail, csv.length, csv[2]!.startsWith('2,Base,면 위 점,150,10,40,')]).toEqual(['-lift.csv', 4, true]);
    button('그림과 표 PDF로 저장').click();
    await vi.waitFor(() => expect(saved).toHaveLength(2));
    const page = readPdf(saved[1]!.text as string).pages[0]!.marks.filter(isText).map((t) => t.text).join(' ');
    expect(['150', '30 kg', 'Motor', '1/1'].filter((s) => !page.includes(s))).toEqual([]);
    // 모터를 숨기고 지금 보이는 부품으로: 무게가 준다
    hidden.add(d.scene.meshes[1]!.id);
    button('지금 보이는 부품으로').click();
    expect([text(view().querySelector('.move-say')).startsWith('드는 부품 1개'), listed('걸 자리').length]).toEqual([true, 2]);
    button('닫기').click();
    expect([d.lift, panel.querySelector('.lift'), meshes.size, text(document.activeElement)]).toEqual([undefined, null, 0, '들어 올릴 때']);
    // 611차: 넣은 걸이와 줄의 값은 남아 다시 열 때 쓰고, 지난번의 것이라고 말한다. 처음 값으로 되돌리면 지운다
    const kept = (): unknown => JSON.parse(localStorage.getItem('opencad-step.lift') ?? 'null');
    expect(kept()).toEqual({ way: 'level', sling: 10, shake: 1.25 });
    hidden.clear();
    button('들어 올릴 때').click();
    await vi.waitFor(() => expect(view()).toBeTruthy());
    const past = (): string => text(view().querySelector('.lift-past:not([hidden])'));
    expect([field('줄 하나가 버티는 값').value, view().querySelector<HTMLSelectElement>('select[aria-label="매다는 법"]')!.value, past()]).toEqual(['10', 'level', '지난번에 넣은 값입니다. 이번에 쓸 걸이와 줄의 것인지 보십시오: 줄 하나가 버티는 값 · 흔들림을 보아 힘에 곱할 수']);
    type('줄 하나가 버티는 값', '12');
    expect([past().endsWith('보십시오: 흔들림을 보아 힘에 곱할 수'), kept()]).toEqual([true, { way: 'level', sling: 12, shake: 1.25 }]);
    button('걸이와 줄을 처음 값으로').click();
    expect([kept(), field('줄 하나가 버티는 값').value, field('줄의 길이').value !== '', past()]).toEqual([{}, '', true, '']);
    button('닫기').click();
  });
});
