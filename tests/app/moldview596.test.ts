// @vitest-environment jsdom
/** 596차: 제품 탭의 「두께와 구배」 묶음(moldtool.ts · moldview.ts)과 3D 칠(moldpaint.ts) · CSV(moldpaper.ts). 셈의 답은 tests/wall596.test.ts */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mesh3d } from 'opencad-viewer3d/types';
import { translate } from '../../site/i18n.mjs';
import { DEFAULT_DISPLAY, Fmt } from '../../src/app/display';
import type { StepDoc } from '../../src/app/doc';
import type { LookInput } from '../../src/app/looks';
import type { MoldRequest } from '../../src/app/moldask';
import { moldTool } from '../../src/app/moldtool';
import '../../src/app/moldview';
import '../../src/app/moldpaper';
import type { PanelHost } from '../../src/app/panel';
import { shift, write, type Node } from '../comparecheck';
import { board } from '../skincheck';
import { extrude, pts } from '../solids';
import { readText } from '../wallcheck';

const text = (el: Element | null | undefined): string => (el?.textContent ?? '').replace(/[\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim();

describe('596차 두께와 구배 묶음', () => {
  let d: StepDoc;
  let host: PanelHost;
  let panel: HTMLElement;
  let live = 0;
  const asked: MoldRequest[] = [];
  const meshes = new Map<string, Mesh3d>();
  const off = new Set<string>();
  const hidden = new Set<string>();
  const done: string[] = [];
  const said: string[] = [];
  const saved: { text: string; tail: string }[] = [];
  const group = (): HTMLElement | null => panel.querySelector('.mold');
  const button = (label: string): HTMLButtonElement => [...panel.querySelectorAll('button')].find((b) => text(b) === label)!;
  const rows = (): string[] => [...group()!.querySelectorAll('[role=listitem]')].map(text);
  const hints = (): string[] => [...group()!.querySelectorAll('.hint, .mold-key')].map(text);
  const pick = (i: number): void => void (d.items = { ids: [d.scene.meshes[i]!.id], label: '' });
  const field = <T extends HTMLElement>(label: string): T => [...group()!.querySelectorAll('.fit-field')].find((q) => text(q.firstElementChild).startsWith(label))!.querySelector<T>('input, select')!;
  const set = (label: string, v: string): void => {
    const x = field<HTMLInputElement>(label);
    x.value = v;
    x.dispatchEvent(new Event('change'));
  };
  const show = (): void => {
    const tools = document.createElement('div');
    const tree = document.createElement('section');
    tree.className = 'prop-group';
    tree.append(tools);
    panel.replaceChildren(tree);
    const el = moldTool(d, host, tools);
    if (el) panel.append(el);
  };
  const end = (): Promise<void> => vi.waitFor(() => expect(button('CSV로 저장') ?? group()?.querySelector('[role=alert]:not([hidden])')).toBeTruthy());
  const looks = (): Map<string, number> => new Map(d.mold?.looks({ opacity: new Map(), dim: null } as unknown as LookInput).opacity);

  /** 지금 그린 글과 저장한 CSV에서 네 언어로 옮겨지지 않는 것 */
  const untold = (): string[] => {
    const words = [...group()!.querySelectorAll('span, p, button, h2, h3, option'), button('두께와 구배')].filter((x) => !x.querySelector('span')).map(text);
    const all = new Set([...words, button('두께와 구배').title, ...saved.flatMap((x) => x.text.replace('\ufeff', '').split(/[,\r\n]+/)).map((v) => v.replace(/( [XYZ])? \((mm²?|°)\)$/, ''))].filter((s) => /[가-힣]/.test(s)));
    return [...(all.size > 20 ? [] : ['글이 모자람']), ...(['en', 'de', 'ja', 'zh-CN'] as const).flatMap((lang) => [...all].filter((s) => /[가-힣]/.test(translate(s, lang))).map((s) => `${lang} ${s}`))];
  };
  /** CSV의 줄들(면 번호는 #n으로) */
  const csv = async (): Promise<string[][]> => {
    saved.length = 0;
    button('CSV로 저장').click();
    await vi.waitFor(() => expect(saved).toHaveLength(1));
    return saved[0]!.text.replace('\ufeff', '').trim().split('\r\n').map((l) => l.replace(/#\d+/g, '#n').split(','));
  };

  beforeAll(async () => {
    const scope = { onmessage: null as ((e: { data: unknown }) => void) | null, postMessage: (_: unknown): void => {} };
    vi.stubGlobal('self', scope);
    await import('../../src/worker/mold.worker');
    vi.unstubAllGlobals();
    vi.stubGlobal('Worker', class {
      onmessage: ((e: { data: unknown }) => void) | null = null;
      private stopped = false;
      constructor() {
        live++;
      }
      postMessage(m: MoldRequest): void {
        asked.push(m);
        queueMicrotask(() => {
          if (this.stopped) return;
          scope.postMessage = (r) => void (this.stopped || this.onmessage?.({ data: r }));
          scope.onmessage?.({ data: m });
        });
      }
      terminate(): void {
        if (!this.stopped) live--;
        this.stopped = true;
      }
    });
    // 막힌 구멍 바닥이 0.7인 판과, T 홈이 난 토막
    const kids: Node[] = [
      { name: 'Plate', solid: board({ size: [30, 24, 6], holes: [[12, 11, 3, 5.3]] }) },
      { name: 'Slot', solid: (w) => extrude(w, [pts([0, 0], [40, 0], [40, 20], [23, 20], [23, 14], [28, 14], [28, 8], [12, 8], [12, 14], [17, 14], [17, 20], [0, 20])], 0, 10), at: shift(100, 0, 0) },
    ];
    d = readText(write({ name: 'Asm', kids }));
    const cam = { yaw: 0, pitch: 0, distance: 100, target: [0, 0, 0], fovY: 0.6, projection: 'perspective', near: 1, far: 1000 };
    host = {
      fmt: new Fmt('mm', DEFAULT_DISPLAY, 'ko-KR'),
      viewer: {
        getCamera: () => ({ ...cam }), canvas: { clientWidth: 800, clientHeight: 600 },
        flyTo: (c: { target: number[] }) => void done.push(`감 ${c.target.map((v) => Math.round(v)).join()}`),
        setMesh: (m: Mesh3d) => void meshes.set(m.id, m), removeMesh: (id: string) => void meshes.delete(id), setItemLooks: () => {},
        setItemVisible: (id: string, on: boolean) => void (on ? hidden.delete(id) : hidden.add(id)), setItemPickOpaque: (id: string, on: boolean) => void (on ? off.add(id) : off.delete(id)),
      },
      paint: (h: { old?: unknown }) => void done.push(h.old ? '선' : '선 거둠'),
      saveDxf: (x: { text: string; tail: string }) => Promise.resolve(void saved.push(x)),
      isolated: false,
      selectItems: () => {},
      isolateSelection: () => void done.push('그것만'),
      fail: () => () => undefined,
      say: (x: string) => void said.push(x),
    } as unknown as PanelHost;
    panel = document.createElement('div');
    panel.className = 'panel-body';
    document.body.append(panel);
  });
  beforeEach(() => {
    for (const l of [done, said, saved, asked]) l.length = 0;
    if (group()) button('결과 지우기')?.click();
    Object.assign(d, { items: null, explode: 0 });
    d.vis.show(d.scene.meshes.map((m) => m.id));
    show();
  });
  afterAll(() => {
    panel.remove();
    vi.unstubAllGlobals();
  });
  const open = async (i: number): Promise<void> => {
    pick(i);
    button('두께와 구배').click();
    await vi.waitFor(() => expect(group()).toBeTruthy());
    await end();
  };

  it('고른 부품만 재고, 한계를 넣으면 벗어난 자리를 줄로 보이며 칠한다. 줄을 누르면 그 자리로 가고, CSV의 값은 화면과 같다', async () => {
    button('두께와 구배').click();
    await vi.waitFor(() => expect(group()).toBeTruthy());
    const none = hints();
    await open(0);
    expect([none, asked.map((a) => a.shapes.length), rows().map((r) => r.replace(/#\d+/g, '#n'))]).toEqual([['잴 부품을 고른 뒤 다시 누르십시오.'], [1], ['가장 얇은 자리 0.7 mm면 #n ↔ 면 #n', '가장 두꺼운 자리 6 mm면 #n ↔ 면 #n']]);
    expect([meshes.size, looks().size, live]).toEqual([0, 0, 0]);
    set('얇은 한계', '-1');
    const wrong = text(group()!.querySelector('.dlg-error:not([hidden])'));
    set('얇은 한계', '1');
    await end();
    const id = d.scene.meshes[0]!.id;
    expect([wrong, said.at(-1), hints().includes('얇은 한계보다 얇은 자리 1곳'), rows().length, [...looks()], [...off]]).toEqual(['한계는 0보다 큰 수입니다. 비우면 가리지 않습니다.', '얇은 한계보다 얇은 자리 1곳', true, 3, [[id, 0]], [id]]);
    // 덮는 그물은 바디와 넓이가 같고, 빨간 데는 구멍 바닥의 두 쪽(반지름 3)이다
    const m = meshes.get(`mold-${id}`)!;
    let [all, red] = [0, 0];
    for (let t = 0; t < m.indices!.length; t += 3) {
      const [p, q, r] = [0, 1, 2].map((i) => [...m.positions.subarray(m.indices![t + i]! * 3, m.indices![t + i]! * 3 + 3)]) as [number[], number[], number[]];
      const [u, v] = [q, r].map((x) => x.map((c, k) => c - p[k]!)) as [number[], number[]];
      const a = Math.hypot(u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!) / 2;
      all += a;
      if (m.colors![m.indices![t]! * 4]! > 0.8) red += a;
    }
    expect([Math.abs(all / (2 * (30 * 24 + 54 * 6) + 2 * Math.PI * 3 * 5.3) - 1) < 0.01, Math.abs(red / (Math.PI * (9 + (3 + Math.sqrt(0.21)) ** 2)) - 1) < 0.08, m.closed, m.edges === d.scene.meshes[0]!.edges]).toEqual([true, true, true, true]);
    expect([(await csv()).map((l) => l.slice(0, 5).join()), saved[0]!.tail, untold()]).toEqual([['부품,바디,종류,두께 (mm),면', 'Plate,1,가장 얇은 자리,0.7,#n', 'Plate,1,가장 두꺼운 자리,6,#n', 'Plate,1,얇은 자리,0.7,#n'], '-thickness.csv', []]);
    done.length = 0;
    group()!.querySelectorAll<HTMLElement>('[data-pair]')[2]!.click();
    expect([done, group()!.querySelectorAll('.sel').length]).toEqual([['그것만', '선', expect.stringMatching(/^감 (9|1[0-5]),(8|9|1[0-4]),/)], 1]);
  });

  it('구배: 방향과 각을 바꾸면 다시 재고, 걸린 면과 모자란 면을 가린다. 고른 면의 방향도 쓰고, CSV는 면마다 한 줄이다', async () => {
    await open(1);
    set('재는 것', 'draft');
    // 앞의 것을 기다리지 않고 바꿔도 뒤의 답만 남는다
    set('빼는 방향', 'y');
    await end();
    const kinds = (): string[] => hints().filter((x) => /면 \d+개$/.test(x));
    expect(kinds()).toEqual(['뒤로 걸린 면 5개', '빼는 방향과 나란한(0°) 데가 있는 면 6개', '빼는 쪽으로 빠지는 면 2개', '반대쪽으로 빠지는 면 1개']);
    expect(rows()[0]!.replace(/#\d+/, '#n')).toBe('면 #n 평면구배 90° · 걸린 넓이 100 mm² · 넓이 160 mm²');
    const lines = await csv();
    expect([lines.length, lines.filter((l) => l[4] === '구배가 모자람').length, saved[0]!.tail, untold()]).toEqual([15, 6, '-draft.csv', []]);
    set('빼는 방향', 'pick');
    const need = hints().at(-1);
    d.face = { normal: [0, 0, 2] } as unknown as StepDoc['face'];
    set('빼는 방향', 'pick');
    await end();
    set('가장 작은 구배', '1');
    await end();
    d.face = null;
    expect([need, asked.at(-1), kinds()[0]]).toEqual(['평평한 면이나 곧은 모서리를 고른 뒤 방향을 다시 고르십시오.', expect.objectContaining({ what: 'draft', dir: [0, 0, 1], limit: 1 }), '구배가 모자란 면 12개']);
    expect(hints().includes('뒤로 걸린 면이 없습니다.')).toBe(true);
  });

  it('부품을 숨기거나 분해하면 칠도 거두고, 다시 그려도 묶음은 그대로다. 재는 중에 멈추면 워커가 남지 않는다', async () => {
    await open(1);
    set('재는 것', 'draft');
    await end();
    const [id, el] = [d.scene.meshes[1]!.id, group()];
    show();
    d.vis.setUser([id], false);
    d.mold!.follows();
    const hid = [...hidden];
    d.vis.show([id]);
    d.explode = 0.5;
    d.mold!.follows();
    expect([group() === el, hid, [...hidden], looks().size, off.size]).toEqual([true, [`mold-${id}`], [`mold-${id}`], 0, 0]);
    d.explode = 0;
    set('재는 것', 'wall');
    const busy = live;
    button('멈추기').click();
    expect([busy, live, hints().at(-1), meshes.size]).toEqual([1, 0, '재기를 멈췄습니다.', 0]);
    button('결과 지우기').click();
    expect([group(), d.mold]).toEqual([null, undefined]);
  });
});
