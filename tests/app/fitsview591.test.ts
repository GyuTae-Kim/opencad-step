// @vitest-environment jsdom
/**
 * 591차: 제품 탭의 끼움 표(fitsview.ts)와 저장하는 파일(fitspaper.ts) — 줄과 한계, 줄을 누르면 두 부품만 보이고 그 자리로 가기, 다음 자리, 멈추기, CSV · PDF. 워커는 실제 코드를 구조화 복제로 부른다(실제 CAD 파일 아님).
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { translate } from '../../site/i18n.mjs';
import { DEFAULT_DISPLAY, Fmt } from '../../src/app/display';
import type { StepDoc } from '../../src/app/doc';
import type { FitsHost } from '../../src/app/fitsview';
import { fitsView } from '../../src/app/fitsview';
import type { PanelHost } from '../../src/app/panel';
import '../../src/app/fitspaper';
import { bolt, Kit, plate, through } from '../fitcheck';
import { isText, readPdf } from '../pdfread';
import { installWorkers } from '../setcheck';

const text = (el: Element | null | undefined): string => (el?.textContent ?? '').replace(/[\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim();
type File = Parameters<FitsHost['saveDxf']>[0];

describe('591차 끼움 표의 묶음', () => {
  let d: StepDoc;
  let host: PanelHost & FitsHost;
  let panel: HTMLElement;
  const saved: File[] = [];
  const done: string[] = [];
  const hidden = new Set<string>();
  const group = (): HTMLElement | undefined => [...panel.querySelectorAll<HTMLElement>('.prop-group')].find((s) => text(s.querySelector('h2')) === '끼움 표');
  const button = (label: string): HTMLButtonElement => [...panel.querySelectorAll('button')].find((b) => text(b) === label)!;
  const rows = (): string[] => [...group()!.querySelectorAll('[role=listitem]')].map((r) => `${text(r.querySelector('button'))} | ${text(r.querySelector('.chip'))} | ${text(r.querySelector('.vol-line'))}`);
  const hints = (): string[] => [...group()!.querySelectorAll('.hint')].filter((p) => !(p as HTMLElement).hidden).map(text);
  const limit = (label: string, v: string): void => {
    const input = [...group()!.querySelectorAll('.fit-field')].find((q) => text(q).startsWith(label))!.querySelector('input')!;
    input.value = v;
    input.dispatchEvent(new Event('change'));
  };
  /** 제품 탭을 (다시) 그린다 */
  const show = (): void => {
    const tools = document.createElement('div');
    tools.className = 'tree-tools';
    const tree = document.createElement('section');
    tree.className = 'prop-group';
    tree.append(tools);
    panel.replaceChildren(tree);
    const el = fitsView(d, host, tools);
    if (el) panel.append(el);
  };
  const find = async (): Promise<void> => {
    show();
    button('끼움 표').click();
    await vi.waitFor(() => expect(group()?.querySelector('[role=listitem], [role=alert]')).toBeTruthy());
  };

  beforeAll(async () => {
    await installWorkers();
    // 볼트 셋(하나는 0.6 밀림)이 판 둘을 지난다
    const k = new Kit();
    const holes = [-20, 0, 20].map((x): Parameters<typeof plate>[1] => [x, 0, through(4.5, 10)]);
    const [p, b] = [k.part('Plate', plate([80, 40, 10], ...holes)), k.part('Bolt', bolt(4, 35, 6.5, 5))];
    k.put(p).put(p, [0, 0, 10]).put(b, [-20, 0, -15]).put(b, [0.6, 0, -15]).put(b, [20, 0, -15]);
    d = { ...k.load(), name: 'asm.step', density: null, props: { state: 'done' }, explode: 0, items: null } as unknown as StepDoc;
    const cam = { yaw: 0, pitch: 0, distance: 100, target: [0, 0, 0], fovY: 0.6, projection: 'perspective', near: 1, far: 1000 };
    let only = false;
    host = {
      fmt: new Fmt('mm', DEFAULT_DISPLAY, 'ko-KR'),
      isVisible: (id: string) => !hidden.has(id),
      showFaces: (faces: Map<string, number[]>, label: string) => {
        d.items = { ids: [...faces.keys()], label, ranges: true };
        done.push(`면 ${[...faces].map(([id, f]) => `${d.scene.meshes.findIndex((m) => m.id === id)}:${f.length}`).join(' ')}`);
      },
      selectItems: () => void (d.items = null),
      get isolated() {
        return only;
      },
      unisolate: () => void ((only = false), done.push('모두')),
      isolateSelection: () => (done.push('둘만'), (only = true)),
      viewer: { getCamera: () => ({ ...cam }), canvas: { clientWidth: 800, clientHeight: 600 }, flyTo: (c: { target: number[] }) => void done.push(`감 ${c.target.map((v) => Number(v.toFixed(3)) + 0).join()}`) },
      measured: () => Promise.resolve(true),
      saveDxf: (x: File) => Promise.resolve(void saved.push(x)),
      fail: () => () => undefined,
      say: () => undefined,
    } as unknown as PanelHost & FitsHost;
    panel = document.createElement('div');
    panel.className = 'panel-body';
    document.body.append(panel);
  });
  beforeEach(() => {
    hidden.clear();
    [saved.length, done.length] = [0, 0];
    d.items = null;
  });
  afterAll(() => {
    panel.remove();
    vi.unstubAllGlobals();
  });

  it('같은 자리는 한 줄에 모으고, 한계를 넣으면 벗어난 줄과 까닭을 보이며, 그것만 남길 수 있다', async () => {
    await find();
    expect(rows()).toEqual([
      '2 Bolt → 1 Plate | ×4 | Ø8 / Ø9 mm · 틈 1 mm · 어긋남 0 mm',
      '2 Bolt → 1 Plate | ×2 | Ø8 / Ø9 mm · 틈 1 mm · 어긋남 0.6 mm · 어긋나서 벽과 겹침',
      '1 Plate ↔ 1 Plate | ×3 | Ø9 / Ø9 mm · 어긋남 0 mm',
    ]);
    expect(hints().slice(0, 2)).toEqual(['축과 구멍 6곳 · 맞댄 구멍 3곳', '누른 때 보이던 바디 5개에서 찾았습니다.']);
    // 한계가 없으면 가리지 않고, 가리는 상자도 없다
    const only = group()!.querySelector<HTMLInputElement>('input[type=checkbox]')!;
    expect([group()!.querySelectorAll('.fit-off').length, only.closest('label')!.hidden]).toEqual([0, true]);
    limit('어긋남 최대', '0.5');
    expect([hints()[2], [...group()!.querySelectorAll('.fit-off')].map((r) => text(r.querySelector('.fit-why')))]).toEqual(['한계를 벗어난 자리 2곳', ['어긋남이 최대보다 큼']]);
    only.click();
    expect(rows()).toHaveLength(1);
    // 수가 아니면 까닭을 말하고 앞의 한계를 그대로 쓴다. 비우면 가리지 않는다
    limit('어긋남 최대', '-1');
    expect([text(group()!.querySelector('[role=alert]')), rows().length]).toEqual(['어긋남의 한계는 0이거나 그보다 큰 수입니다.', 1]);
    limit('어긋남 최대', '');
    expect([rows().length, only.closest('label')!.hidden]).toEqual([3, true]);
  });

  it('줄을 누르면 닿은 면을 고르고 두 부품만 보이며 그 자리로 간다. 다시 누르면 다음 자리로 가고, 탭을 다시 그려도 어디까지 봤는지 남는다', async () => {
    await find();
    const row = (): HTMLButtonElement => group()!.querySelector<HTMLButtonElement>('[role=listitem] button')!;
    const chip = (): string => text(group()!.querySelector('.chip'));
    row().click();
    const first = done.splice(0);
    row().click();
    const second = [done.splice(0), chip()];
    show();
    expect([first, second, chip(), row().classList.contains('sel')]).toEqual([['면 2:1 0:1', '둘만', '감 -20,0,5'], [['면 2:1 1:1', '모두', '둘만', '감 -20,0,15'], '2 / 4'], '2 / 4', true]);
    // 분해로 벌려 두었으면 맞춘 것에서 그친다
    d.explode = 1;
    row().click();
    d.explode = 0;
    expect(done.filter((x) => x.startsWith('감'))).toEqual([]);
    // 숨겨도 표는 그대로다(누른 때의 것)
    for (const m of d.scene.meshes.slice(1)) hidden.add(m.id);
    show();
    expect(rows()).toHaveLength(3);
    // 보이는 것이 하나뿐일 때 다시 찾으면 까닭을 말한다
    button('끼움 표').click();
    expect([hints(), text(group()!.querySelector('[role=alert]'))]).toEqual([['끼움을 찾지 못했습니다: 보이는 바디가 둘 이상이어야 합니다.'], '끼움을 찾지 못했습니다: 보이는 바디가 둘 이상이어야 합니다.']);
    button('결과 지우기').click();
    expect(group()).toBeUndefined();
  });

  it('찾는 동안 멈출 수 있고, CSV는 자리마다 한 줄, PDF는 번호 · 이름 · 치수 · 넣은 한계를 담는다', async () => {
    show();
    button('끼움 표').click();
    expect(hints()).toEqual(['끼움을 찾는 중…']);
    button('멈추기').click();
    expect(group()).toBeUndefined();
    await find();
    limit('틈 최대', '0.9');
    button('끼움 표 CSV로 저장').click();
    await vi.waitFor(() => expect(saved).toHaveLength(1));
    button('끼움 표 PDF로 저장').click();
    await vi.waitFor(() => expect(saved).toHaveLength(2));
    const [csv, pdf] = saved.map((x) => x.text as string) as [string, string];
    const lines = csv.trim().split('\r\n');
    expect([saved.map((x) => x.tail), lines.length, lines[1]]).toEqual([['-fits.csv', '-fits.pdf'], 10, '축과 구멍,2,Bolt · 자리-2,8,1,Plate · 자리-0,9,1,0,0,0.5,,10,-20,0,5,틈이 최대보다 큼,']);
    const words = readPdf(pdf).pages.flatMap((p) => p.marks.filter(isText).map((t) => t.text));
    expect(words).toEqual(expect.arrayContaining(['1 Plate', '2 Bolt', '8', '9', '1', '0.6', '4', '1/1']));
    expect(saved[1]!.notes).toEqual(['끼움 표를 PDF로 저장했습니다: 모두 1쪽.']);
  });

  it('네 언어의 사전에 이 표의 글이 모두 있다', () => {
    const said = ['끼움 표', '축과 구멍 6곳 · 맞댄 구멍 3곳', '틈 1 mm', '지름이 겹침 0.01 mm', '어긋남 0.6 mm', '기울기 0.5°', '곧게 지나는 지름 8.4 mm', '끼움 2 ↔ 1 · Ø8 / Ø9 · 어긋남 0.6', '맞댄 구멍 1 ↔ 1-2 · Ø9 / Ø9 · 어긋남 0', '한계를 벗어난 자리 2곳', '끼움 표를 PDF로 저장했습니다: 모두 1쪽.'];
    const left = ['en', 'de', 'ja', 'zh-CN'].flatMap((l) => said.filter((s) => /[가-힣]/.test(translate(s, l))).map((s) => `${l} ${s}`));
    expect(left).toEqual([]);
  });
});
