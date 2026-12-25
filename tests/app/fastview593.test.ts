// @vitest-environment jsdom
/**
 * 593차: 제품 탭의 체결 부품 표(fastview.ts)와 저장하는 파일(fastpaper.ts) — 살 목록과 볼트마다의 줄, 한계, 줄을 누르면 볼트와 이어진 부품만 보이고 그 자리로 가기, 다른 표를 누르면 그만두기, CSV · PDF, 네 언어. 워커는 실제 코드를 구조화 복제로 부른다(실제 CAD 파일 아님)
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { translate } from '../../site/i18n.mjs';
import { DEFAULT_DISPLAY, Fmt } from '../../src/app/display';
import type { StepDoc } from '../../src/app/doc';
import { fastView } from '../../src/app/fastview';
import type { FindHost } from '../../src/app/findgroup';
import { fitsView } from '../../src/app/fitsview';
import type { PanelHost } from '../../src/app/panel';
import '../../src/app/fastpaper';
import { nut, pan, screw, stem } from '../fastcheck';
import { Kit, plate, through, tube } from '../fitcheck';
import { isText, readPdf } from '../pdfread';
import { desk, installWorkers } from '../setcheck';

const text = (el: Element | null | undefined): string => (el?.textContent ?? '').replace(/[\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim();
type File = Parameters<FindHost['saveDxf']>[0];

describe('593차 체결 부품 표의 묶음', () => {
  let d: StepDoc;
  let host: PanelHost & FindHost;
  let panel: HTMLElement;
  const saved: File[] = [];
  const done: string[] = [];
  const said: string[] = [];
  const group = (title = '체결 부품 표'): HTMLElement | undefined => [...panel.querySelectorAll<HTMLElement>('.prop-group')].find((s) => text(s.querySelector('h2')) === title);
  const button = (label: string): HTMLButtonElement => [...panel.querySelectorAll('button')].find((b) => text(b) === label)!;
  const items = (title: string): HTMLElement[] => [...group()!.querySelectorAll<HTMLElement>(`[role=list][aria-label="${title}"] > [role=listitem]`)];
  const rows = (title: string): string[] => items(title).map((r) => `${text(r.querySelector('button'))} | ${text(r.querySelector('.chip'))} | ${text(r.querySelector('.vol-line'))}`);
  const hints = (): string[] => [...group()!.querySelectorAll('.hint')].map(text);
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
    for (const view of [fitsView, fastView]) {
      const el = view(d, host, tools);
      if (el) panel.append(el);
    }
  };
  const find = async (): Promise<void> => {
    show();
    button('체결 부품 표').click();
    await vi.waitFor(() => expect(group()?.querySelector('[role=listitem], [role=alert]')).toBeTruthy());
  };

  beforeAll(async () => {
    await installWorkers();
    // 판 둘을 볼트 셋으로: 하나는 너트가 없고, 하나는 이름과 길이가 다르고 와셔가 머리 쪽에만. 옆에 홈 없는 둥근 머리
    const k = new Kit();
    const holes = [-20, 0, 20].map((x): Parameters<typeof plate>[1] => [x, 0, through(4.5, 10)]);
    const p = k.part('Plate', plate([80, 40, 10], ...holes));
    const b = k.part('Bolt M8x30', screw({ stem: stem(8, 30), hex: { s: 13, k: 5.3 } }));
    const long = k.part('Bolt M8x40', screw({ stem: stem(8, 35), hex: { s: 13, k: 5.3 } }));
    const n = k.part('Nut', nut(13, 6.647, 6.8));
    k.put(p).put(p, [0, 0, 10]).put(b, [-20, 0, -10]).put(n, [-20, 0, -6.8]).put(b, [0, 0, -10]).add('Washer', tube(4.2, 8, 1.6), [20, 0, 20]).put(long, [20, 0, -13.4]).put(n, [20, 0, -6.8]);
    k.add('Stub', screw({ stem: stem(6, 20), head: pan(20, 5, 3, 2) }), [0, 60, 0]);
    d = { ...k.load(), name: 'asm.step', density: null, props: { state: 'done' }, explode: 0, items: null } as unknown as StepDoc;
    const cam = { yaw: 0, pitch: 0, distance: 100, target: [0, 0, 0], fovY: 0.6, projection: 'perspective', near: 1, far: 1000 };
    host = {
      fmt: new Fmt('mm', DEFAULT_DISPLAY, 'ko-KR'),
      isVisible: () => true,
      showFaces: (faces: Map<string, number[]>, label: string) => {
        d.items = { ids: [...faces.keys()], label, ranges: true };
        done.push(`면 ${[...faces].map(([id, f]) => `${d.scene.meshes.findIndex((m) => m.id === id)}:${f.length}`).join(' ')}`);
      },
      selectItems: () => void (d.items = null),
      isolated: false,
      isolateSelection: () => void done.push('그것만'),
      viewer: { getCamera: () => ({ ...cam }), canvas: { clientWidth: 800, clientHeight: 600 }, flyTo: (c: { target: number[] }) => void done.push(`감 ${c.target.map((v) => Number(v.toFixed(3)) + 0).join()}`) },
      measured: () => Promise.resolve(true),
      saveDxf: (x: File) => Promise.resolve(void saved.push(x)),
      fail: () => () => undefined,
      say: (x: string) => void said.push(x),
    } as unknown as PanelHost & FindHost;
    panel = document.createElement('div');
    panel.className = 'panel-body';
    document.body.append(panel);
  });
  beforeEach(() => {
    [saved.length, done.length, said.length] = [0, 0, 0];
    d.items = null;
  });
  afterAll(() => {
    panel.remove();
    vi.unstubAllGlobals();
  });

  it('살 목록은 규격마다 한 줄에 번호와 개수를, 볼트의 줄은 조인 부품과 세 길이를 적고, 두 값이 어긋난 것과 넣은 한계를 벗어난 것만 가린다', async () => {
    await find();
    expect([said, hints().slice(0, 2)]).toEqual([['볼트와 나사 3개 · 너트 2개 · 와셔 1개 · 핀과 리벳 0개'], ['볼트와 나사 3개 · 너트 2개 · 와셔 1개 · 핀과 리벳 0개', '누른 때 보이던 바디 9개에서 찾았습니다.']]);
    expect(rows('살 목록')).toEqual([
      '육각 볼트 M8 × 30 mm | ×2 | 번호 2 · 맞변 13 mm · 머리 높이 5.3 mm',
      '육각 볼트 M8 × 35 mm | ×1 | 번호 5 · 맞변 13 mm · 머리 높이 5.3 mm · 이름의 길이 40 mm',
      '육각 너트 M8 | ×2 | 번호 3 · 맞변 13 mm · 높이 6.8 mm · 골지름으로 그림(Ø6.647 mm)',
      '와셔 M8 · Ø8.4 / Ø16 × 1.6 mm | ×1 | 번호 4',
    ]);
    expect(rows('볼트마다')).toEqual([
      '2 Bolt M8x30 → 1 Plate + 1 Plate | ×1 | 육각 볼트 M8 × 30 mm · 조이는 두께 20 mm · 물린 너트 3 · 물린 길이 6.8 mm · 나온 길이 3.2 mm',
      '2 Bolt M8x30 → 1 Plate + 1 Plate | ×1 | 육각 볼트 M8 × 30 mm · 너트도 나사 구멍도 없음',
      '5 Bolt M8x40 → 1 Plate + 1 Plate | ×1 | 육각 볼트 M8 × 35 mm · 조이는 두께 21.6 mm · 물린 너트 3 · 물린 길이 6.8 mm · 나온 길이 6.6 mm · 와셔 1 + 0 · 와셔가 한쪽에만: 볼트 머리 쪽 1개 · 너트 쪽 0개',
    ]);
    expect(rows('체결 부품인지 모름')).toEqual(['6 Stub | ×1 | 머리가 둥글고 공구 홈이 없어 볼트 · 핀 · 리벳을 가리지 못함 · Ø6 × 20 mm']);
    const status = (): string => text(group()!.querySelector('[role=status]'));
    const only = group()!.querySelector<HTMLInputElement>('input[type=checkbox]')!;
    const first = status();
    limit('너트 밖으로 나온 길이 최소', '4');
    only.click();
    expect([first, status(), rows('볼트마다').length, [...items('볼트마다')[0]!.querySelectorAll('.fit-why')].map(text)]).toEqual(['살펴볼 볼트 2개', '살펴볼 볼트 3개', 3, ['나온 길이가 최소보다 짧음']]);
    limit('너트 밖으로 나온 길이 최대', '2');
    const cross = text(group()!.querySelector('[role=alert]'));
    limit('너트 밖으로 나온 길이 최대', '-1');
    const wrong = text(group()!.querySelector('[role=alert]'));
    limit('너트 밖으로 나온 길이 최대', '');
    limit('너트 밖으로 나온 길이 최소', '');
    expect([cross, wrong, status(), rows('볼트마다').length]).toEqual(['나온 길이의 최소가 최대보다 큽니다.', '한계는 0이거나 그보다 큰 수입니다. 비우면 가리지 않습니다.', '살펴볼 볼트 2개', 2]);
  });

  it('줄을 누르면 그 볼트와 지나는 부품만 보이고 그 자리로 간다. 너트의 줄도 그 볼트와 함께이고, 다시 누르면 다음 자리다', async () => {
    await find();
    const press = (title: string, i: number): string[] => {
      items(title)[i]!.querySelector('button')!.click();
      return done.splice(0);
    };
    const nuts = [press('살 목록', 2), press('살 목록', 2)];
    expect([press('볼트마다', 0), nuts, text(items('살 목록')[2]!.querySelector('.chip')), press('체결 부품인지 모름', 0)]).toEqual([
      ['면 2:11 1:1 0:1 3:11', '그것만', '감 -20,0,5'],
      [['면 3:11 1:1 0:1 2:11', '그것만', '감 -20,0,5'], ['면 7:11 5:4 1:1 0:1 6:11', '그것만', '감 20,0,4.1']],
      '2 / 2',
      ['면 8:6', '그것만', '감 0,60,10'],
    ]);
  });

  it('찾는 동안 끼움 표를 누르면 이것은 그만두고 워커가 하나만 남는다. 저장한 CSV와 PDF의 값은 화면과 같다', async () => {
    show();
    button('체결 부품 표').click();
    const finding = hints();
    button('끼움 표').click();
    expect([finding, group(), desk.live]).toEqual([['체결 부품을 찾는 중…'], undefined, 1]);
    await vi.waitFor(() => expect(group('끼움 표')?.querySelector('[role=listitem]')).toBeTruthy());
    await find();
    expect(group('끼움 표')).toBeTruthy();
    for (const [i, label] of ['살 목록 CSV로 저장', '볼트마다 CSV로 저장', '체결 부품 표 PDF로 저장'].entries()) {
      button(label).click();
      await vi.waitFor(() => expect(saved).toHaveLength(i + 1));
    }
    const [buy, bolts, pdf] = saved.map((x) => x.text as string) as [string, string, string];
    const lines = (s: string): string[] => s.trim().split('\r\n');
    expect([saved.map((x) => x.tail), lines(buy).slice(1, 3), lines(buy).length, lines(bolts)[3]]).toEqual([
      ['-fasteners.csv', '-bolts.csv', '-fasteners.pdf'],
      ['육각 볼트,M8,2,2,Bolt M8x30,8,30,,13,5.3,', '육각 볼트,M8,1,5,Bolt M8x40,8,35,,13,5.3,이름의 길이 40 mm'],
      6,
      '5,Bolt M8x40,육각 볼트,M8,35,1; 1,21.6,너트,3,6.8,6.6,,1,0,20,0,21.6,와셔가 한쪽에만: 볼트 머리 쪽 1개 · 너트 쪽 0개',
    ]);
    const words = readPdf(pdf).pages.flatMap((p) => p.marks.filter(isText).map((t) => t.text));
    expect(words).toEqual(expect.arrayContaining(['Bolt M8x40', '21.6', '6.8', '6.6', '1 + 0', '1/1']));
  });

  it('네 언어: 화면의 조각과 고른 것의 이름, 파일의 말이 모두 옮겨진다', async () => {
    await find();
    const left = [...group()!.querySelectorAll('span, p, button, h2, h3, b')].filter((el) => !el.querySelector('span')).map(text).concat([...group()!.querySelectorAll<HTMLElement>('[data-pair], [title]')].flatMap((x) => [x.dataset.pair ?? '', x.title].map((s) => s.replace(/[\u2066-\u2069]/g, '')))).concat([...group()!.querySelectorAll('[aria-label]')].map((x) => x.getAttribute('aria-label')!));
    const files = ['물린 길이 6 mm < 지름 8 mm', '끝이 너트 안에 숨음: 1 mm 모자람(너트 높이 6.8 mm)', '끝이 구멍 바닥을 1.2 mm 지남(구멍 깊이 17 mm)', '살이 없는 틈 3 mm(조이는 두께 13 mm)', '너트 M10 ≠ 볼트 M8', '이름에는 M10', '이름은 너트', '어깨 Ø12 mm', '나사산까지 그림', '접시머리 볼트 M8 × 16', '육각 구멍붙이 볼트', '구멍 바닥까지 1.5 mm', '체결 부품 표를 PDF로 저장했습니다: 모두 1쪽.'];
    const korean = [...new Set([...left, ...files])].filter((s) => /[가-힣]/.test(s));
    expect(korean.length).toBeGreaterThan(50);
    expect((['en', 'de', 'ja', 'zh-CN'] as const).flatMap((lang) => korean.filter((s) => /[가-힣]/.test(translate(s, lang))).map((s) => `${lang} ${s}`))).toEqual([]);
  });
});
