// @vitest-environment jsdom
/**
 * 630차: 제품 탭의 기어의 이(gearview.ts · gearpane.ts)와 저장하는 파일(gearpaper.ts) — 찾은 기어와 맞물림의 줄, 모듈과 압력각을 고르기 전에는 피치원을 말하지 않기, 줄을 누르면 두 기어만 보이고 그림과 셈이 펴지기, PDF · 엑셀 · CSV.
 * 워커는 실제 코드를 구조화 복제로 부른다(실제 CAD 파일 아님)
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { translate } from '../../site/i18n.mjs';
import { DEFAULT_DISPLAY, Fmt } from '../../src/app/display';
import type { StepDoc } from '../../src/app/doc';
import type { FitsHost } from '../../src/app/fitsview';
import { gearView } from '../../src/app/gearview';
import type { PanelHost } from '../../src/app/panel';
import { Kit } from '../fitcheck';
import { gearSolid } from '../gearcheck';
import { isText, readPdf } from '../pdfread';
import { installWorkers } from '../setcheck';

const text = (el: Element | null | undefined): string => (el?.textContent ?? '').replace(/[\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim();
type File = Parameters<FitsHost['saveDxf']>[0];

describe('630차 기어의 이 묶음', () => {
  let d: StepDoc;
  let panel: HTMLElement;
  const saved: File[] = [];
  const done: string[] = [];
  const group = (): HTMLElement => [...panel.querySelectorAll<HTMLElement>('.prop-group')].find((s) => text(s.querySelector('h2')) === '기어의 이')!;
  const button = (label: string): HTMLButtonElement => [...panel.querySelectorAll('button')].find((x) => text(x) === label)!;
  const items = (): HTMLElement[] => [...group().querySelectorAll<HTMLElement>('[role=listitem]')];
  const table = (): Record<string, string> => Object.fromEntries([...group().querySelectorAll('.bend-open tbody tr')].map((r) => [...r.children].map(text) as [string, string]));
  const save = async (label: string): Promise<File> => {
    saved.length = 0;
    button(label).click();
    await vi.waitFor(() => expect(saved).toHaveLength(1), { timeout: 10_000 });
    return saved[0]!;
  };

  beforeAll(async () => {
    await installWorkers();
    const k = new Kit();
    // 모듈 2 · 20° · 잇수 20과 31, 피치원에서 저마다 0.1 얇게. 축 사이는 표준 51
    k.add('Pinion', gearSolid({ n: 20, m: 2, a: 20, fil: 0.3, thin: 0.1, k: 7 }, 8));
    const turn = Math.PI + Math.PI / 31;
    k.add('Wheel', gearSolid({ n: 31, m: 2, a: 20, fil: 0.3, thin: 0.1, k: 7 }, 8), [51, 0, 0], [0, 0, 1], [Math.cos(turn), Math.sin(turn), 0]);
    d = { ...k.load(), name: 'gears.step', density: null, props: { state: 'done' }, explode: 0, items: null } as unknown as StepDoc;
    const cam = { yaw: 0, pitch: 0, distance: 100, target: [0, 0, 0], fovY: 0.6, projection: 'perspective', near: 1, far: 1000 };
    const host = {
      fmt: new Fmt('mm', DEFAULT_DISPLAY, 'ko-KR'),
      isVisible: () => true,
      showFaces: (faces: Map<string, number[]>, label: string) => {
        d.items = { ids: [...faces.keys()], label, ranges: true };
        done.push(`${faces.size} ${[...faces.values()].every((l) => l.length > 60)}`);
      },
      selectItems: () => void (d.items = null),
      isolated: false,
      isolateSelection: () => (done.push('이것만'), true),
      viewer: { getCamera: () => ({ ...cam }), canvas: { clientWidth: 800, clientHeight: 600 }, flyTo: () => void done.push('감') },
      measured: () => Promise.resolve(true),
      saveDxf: (x: File) => Promise.resolve(void saved.push(x)),
      drawMarks: () => undefined,
      fail: () => () => undefined,
      say: () => undefined,
    } as unknown as PanelHost & FitsHost;
    panel = document.createElement('div');
    panel.className = 'panel-body';
    document.body.append(panel);
    const tools = document.createElement('div');
    tools.className = 'tree-tools';
    const tree = document.createElement('section');
    tree.className = 'prop-group';
    tree.append(tools);
    panel.append(tree);
    gearView(d, host, tools);
    button('기어의 이').click();
    await vi.waitFor(() => expect(group()?.querySelector('[role=listitem]')).toBeTruthy(), { timeout: 10_000 });
  });
  afterAll(() => {
    panel.remove();
    vi.unstubAllGlobals();
  });

  it('고르기 전에는 모듈을 말하지 않고, 짝을 고르면 펴 둔 줄의 답에 피치원과 전위가 더해진다', () => {
    expect(items().map((r) => text(r.querySelector('.vol-line')))).toEqual([expect.stringMatching(/^20 : 31 · 축 사이 거리 51 mm · 틈 0\.(199|2)\d* mm · 틈이 있습니다$/), expect.stringMatching(/^잇수 20 · Ø44 mm · 기초원 Ø37\.58\d mm$/), expect.stringMatching(/^잇수 31 · Ø66 mm · 기초원 Ø58\.26\d* mm$/)]);
    items()[1]!.querySelector('button')!.click();
    expect([done, table()['이끝원의 지름'], table()['피치원의 지름'], group().querySelectorAll('.bend-open svg path').length > 4]).toEqual([['1 true', '이것만', '감'], 'Ø44 mm', undefined, true]);
    const choose = (): HTMLSelectElement => group().querySelector('select')!;
    expect([[...choose().options].slice(0, 2).map((o) => o.text), choose().value]).toEqual([['고르지 않음', '20° · 모듈 2'], 'none']);
    choose().value = '0';
    choose().dispatchEvent(new Event('change'));
    expect(document.activeElement).toBe(choose());
    // 피치원에서 0.1을 얇게 한 것은 −0.1 ÷ (2 · 2 · tan 20°)의 전위로 나온다
    expect([table()['피치원의 지름'], Number(table()['전위 계수']!.replace('−', '-')), table()['이끝의 높이 ÷ 모듈'], text(items()[2]!.querySelector('.vol-line'))]).toEqual(['Ø40 mm', expect.closeTo(-0.1 / (4 * Math.tan(Math.PI / 9)), 2), '1', '잇수 31 · Ø66 mm · 모듈 2']);
  });

  it('맞물림의 줄은 두 기어만 보이고 틈 · 물림률 · 낄 축 사이를 펴며, 읽은 모듈보다 작은 모듈은 받지 않는다', () => {
    items()[0]!.querySelector('button')!.click();
    const t = table();
    expect([done.slice(3), t['실제로 맞물리는 압력각'], t['물림률'], t['첫 기어의 이끝과 둘째의 이뿌리 사이'], t['고른 모듈에서 전위가 없을 때의 축 사이'], text(group().querySelector('.bend-open .move-say'))]).toEqual([['2 true', '이것만', '감'], '20°', '1.6', '0.5 mm', '51 mm', '틈이 있습니다']);
    expect(Number(t['틈이 0이 되는 축 사이']!.replace(' mm', ''))).toBeCloseTo(50.72, 1);
    const left = ['en', 'de', 'ja', 'zh-CN'].flatMap((l) => [d.items!.label, ...[...group().querySelectorAll('span, p, b, h3, td, option, button')].filter((e) => !e.children.length).map(text)].map((s) => translate(s, l)).filter((s) => /[가-힣]/.test(s)).map((s) => `${l} ${s}`));
    expect(left).toEqual([]);
    const box = [...group().querySelectorAll('.fit-field')].find((q) => text(q).startsWith('모듈'))!.querySelector('input')!;
    box.value = '1.5';
    box.dispatchEvent(new Event('change'));
    expect(text(group().querySelector('[role=alert]'))).toBe('모듈은 1.879보다 작을 수 없습니다.');
  });

  it('저장한 CSV에는 기어와 맞물림이 나뉘어 적히고, PDF와 엑셀도 나온다', async () => {
    const csv = String((await save('기어의 이 CSV로 저장')).text).trim().split('\r\n');
    expect([csv.length, csv[1], csv[5]]).toEqual([6, expect.stringMatching(/^1,1,1 Pinion,20,20,44,35,8,37\.58\d,5\.90\d/), expect.stringMatching(/^1,1,1 Pinion,2 Wheel,20 : 31,51,8,0\.(199|2)/)]);
    const pdf = await save('기어의 이 PDF로 저장');
    const words = readPdf(String(pdf.text)).pages.flatMap((p) => p.marks.filter(isText).map((t) => t.text)).join(' ');
    expect([words.length > 300, pdf.tail, (await save('기어의 이 엑셀로 저장')).text instanceof Blob]).toEqual([true, '-gears.pdf', true]);
  });
});
