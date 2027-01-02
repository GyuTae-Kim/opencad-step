// @vitest-environment jsdom
/**
 * 629차: 제품 탭의 O링 자리(oringview.ts · oringpane.ts)와 저장하는 파일(oringpaper.ts) — 찾은 자리의 줄, 줄을 누르면 축과 O링만 보이고 단면과 칸이 펴지기, 칸을 고치면 답만 바뀌기, O링이 없는 홈은 켜고 크기를 넣어야 셈하기, PDF · 엑셀 · CSV.
 * 워커는 실제 코드를 구조화 복제로 부른다(실제 CAD 파일 아님)
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { translate } from '../../site/i18n.mjs';
import { DEFAULT_DISPLAY, Fmt } from '../../src/app/display';
import type { StepDoc } from '../../src/app/doc';
import type { FitsHost } from '../../src/app/fitsview';
import { oringView } from '../../src/app/oringview';
import type { PanelHost } from '../../src/app/panel';
import { Kit, round } from '../fitcheck';
import { isText, readPdf } from '../pdfread';
import { installWorkers } from '../setcheck';
import { revolve } from '../solids';

const text = (el: Element | null | undefined): string => (el?.textContent ?? '').replace(/[\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim();
type File = Parameters<FitsHost['saveDxf']>[0];

describe('629차 O링 자리의 묶음', () => {
  let d: StepDoc;
  let panel: HTMLElement;
  const saved: File[] = [];
  const done: string[] = [];
  const group = (): HTMLElement => [...panel.querySelectorAll<HTMLElement>('.prop-group')].find((s) => text(s.querySelector('h2')) === 'O링 자리')!;
  const button = (label: string): HTMLButtonElement => [...panel.querySelectorAll('button')].find((x) => text(x) === label)!;
  const items = (): HTMLElement[] => [...group().querySelectorAll<HTMLElement>('[role=listitem]')];
  const field = (label: string): HTMLInputElement => [...group().querySelectorAll('.fit-field')].find((q) => text(q).startsWith(label))!.querySelector('input')!;
  const put = (label: string, v: string): void => {
    const input = field(label);
    input.value = v;
    input.dispatchEvent(new Event('change'));
  };
  const said = (): string[] => [...group().querySelectorAll('.bend-open .fit-why, .bend-open .move-say')].map(text);
  const table = (): string[] => [...group().querySelectorAll('.bend-open tbody tr')].map((r) => [...r.children].map(text).join(' | '));
  const save = async (label: string): Promise<File> => {
    saved.length = 0;
    button(label).click();
    await vi.waitFor(() => expect(saved).toHaveLength(1), { timeout: 10_000 });
    return saved[0]!;
  };

  beforeAll(async () => {
    await installWorkers();
    const k = new Kit();
    // 홈 둘: 너비 4(O링 있음)와 너비 3(없음). 깊이는 30과 25의 차의 반, 30과 26의 차의 반
    k.add('Shaft', round([0, 0], [14.95, 0], [14.95, 10], [12.5, 10], [12.5, 14], [14.95, 14], [14.95, 20], [13, 20], [13, 23], [14.95, 23], [14.95, 40], [0, 40]));
    k.add('Housing', round([15, 0], [25, 0], [25, 40], [15, 40]));
    k.add('Ring', (w) => revolve(w, [{ p: [15.1, 0], arc: [13.55, 0, true] }, { p: [12, 0], arc: [13.55, 0, true] }]), [0, 0, 12]);
    d = { ...k.load(), name: 'valve.step', density: null, props: { state: 'done' }, explode: 0, items: null } as unknown as StepDoc;
    const cam = { yaw: 0, pitch: 0, distance: 100, target: [0, 0, 0], fovY: 0.6, projection: 'perspective', near: 1, far: 1000 };
    const host = {
      fmt: new Fmt('mm', DEFAULT_DISPLAY, 'ko-KR'),
      isVisible: () => true,
      showFaces: (faces: Map<string, number[]>, label: string) => {
        d.items = { ids: [...faces.keys()], label, ranges: true };
        done.push([...faces.keys()].map((id) => d.scene.meshes.findIndex((m) => m.id === id)).join());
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
    oringView(d, host, tools);
    button('O링 자리').click();
    await vi.waitFor(() => expect(group()?.querySelector('[role=listitem]')).toBeTruthy(), { timeout: 10_000 });
  });
  afterAll(() => {
    panel.remove();
    vi.unstubAllGlobals();
  });

  it('줄을 누르면 통을 뺀 부품들만 보이고 단면과 셈이 펴진다. 공차와 범위를 넣으면 답만 바뀌고, 읽지 못하는 공차는 넣지 않는다', () => {
    expect(items().map((r) => text(r.querySelector('.vol-line')))).toEqual(['축에 판 홈 · Ø25 / Ø30 × 4 mm · 3 Ring · 눌린 몫 18% · 수만 냅니다', '축에 판 홈 · Ø26 / Ø30 × 3 mm · O링이 그려져 있지 않아 O링 자리인지 모릅니다']);
    items()[0]!.querySelector('button')!.click();
    // 굵기: x²(25 + x) = 3.1²·27.1에서 3.047. 눌린 몫 1 − 2.5 ÷ 3.047 = 17.96%, 쏠리면 깊이가 ±0.05
    expect([done, group().querySelectorAll('.bend-open svg path').length > 4, table(), said()]).toEqual([['0,2', '이것만', '감'], true, ['눌린 몫 | 18% | —', '한쪽으로 쏠릴 때 | 16.3% ~ 19.6% | —', '늘어난 몫 | 4.2% | —', '홈을 채운 몫 | 74.4% | —', '눌리기 전의 굵기 | 3.047 mm | —', '한쪽에 모인 틈 | 0.1 mm | —'], ['수만 냅니다']]);
    // 고른 것의 이름(아래 띠 · 「이것만 보기」 띠)도 옮겨진다(630차)
    expect([d.items!.label, ['en', 'de', 'ja', 'zh-CN'].filter((l) => /[가-힣]/.test(translate(d.items!.label, l)))]).toEqual(['O링 자리 1 ↔ 2 · Ø25 / Ø30 × 4', []]);
    for (const q of ['홈 바닥의 지름', '구멍 지름', '홈 밖 축의 지름', '홈의 너비', 'O링의 안지름 (mm)', 'O링의 굵기 (mm)']) {
      const box = [...group().querySelectorAll('[aria-label="공차"] .fit-field')].find((x) => text(x).startsWith(q.replace(' (mm)', '')))!.querySelector('input')!;
      box.value = '±0.05';
      box.dispatchEvent(new Event('change'));
    }
    // 가장 나쁜 때: 깊이 2.55에 틈 0.1을 더한 2.65, 굵기는 3.05가 23.95에서 24.95로 늘어난 2.998
    put('눌린 몫 최소', '11');
    put('눌린 몫 최대', '25');
    put('늘어난 몫 최대', '5');
    put('홈을 채운 몫 최대', '85');
    expect([table()[0], said(), items()[0]!.classList.contains('fit-off')]).toEqual([expect.stringMatching(/^눌린 몫 \| 18% \| 14\.\d% ~ 20\.\d%$/), ['가장 나쁜 때에도 넣은 범위 안입니다'], false]);
    put('눌린 몫 최소', '15');
    expect([said(), items()[0]!.classList.contains('fit-off')]).toEqual([['걸리는 것 1개', expect.stringMatching(/^공차로 가장 나쁜 때 한쪽으로 쏠리면: 눌린 몫이 넣은 최소보다 작습니다\. 11\.6% < 15%$/), '지금의 공차로는 넣은 범위를 지키는 바닥의 지름이 없습니다.'], true]);
    put('홈의 너비', 'H99');
    expect([text(group().querySelector('[role=alert]')), said().length]).toEqual(['이 끼움 기호는 앱의 표에 없습니다. 도면의 허용차를 +0.021/0처럼 넣으십시오.', 3]);
    expect([...group().querySelectorAll('.bend-open h4')].map(text)).toContain('넣은 범위를 지키는 홈');
  });

  it('O링이 없는 홈은 켜고 크기를 넣어야 셈하고, 저장한 파일에는 넣은 것과 셈한 것이 함께 적힌다', async () => {
    items()[1]!.querySelector('button')!.click();
    const box = (): HTMLInputElement => group().querySelector<HTMLInputElement>('.bend-open input[type=checkbox]')!;
    expect([said(), group().querySelectorAll('.bend-open .fit-field').length]).toEqual([['O링이 그려져 있지 않아 O링 자리인지 모릅니다'], 0]);
    box().click();
    expect(said()).toEqual(['O링의 안지름과 굵기를 넣으면 셈합니다']);
    put('O링의 안지름', '26');
    put('O링의 굵기', '1.9');
    expect(said()).toEqual(['걸리는 것 1개', '눌리지 않습니다. 굵기 1.9 mm, 홈의 깊이 2 mm']);
    const csv = String((await save('O링 자리 CSV로 저장')).text).trim().split('\r\n');
    expect([csv.length, csv[1], csv[2]]).toEqual([3, expect.stringMatching(/^1,1,축에 판 홈,1 Shaft,2 Housing,3 Ring,25,30,29\.9,,2\.5,4,24,3\.1,3\.047,18,/), expect.stringContaining('눌리지 않습니다. 굵기 1.9 mm, 홈의 깊이 2 mm')]);
    const pdf = await save('O링 자리 PDF로 저장');
    const words = readPdf(String(pdf.text)).pages.flatMap((p) => p.marks.filter(isText).map((t) => t.text)).join(' ');
    expect([words.length > 300, pdf.tail, (await save('O링 자리 엑셀로 저장')).text instanceof Blob]).toEqual([true, '-orings.pdf', true]);
  });

  it('넣은 값은 파일 이름으로 남아, 결과를 지우고 다시 찾으면 그 자리에 이어진다. 「넣은 값 지우기」를 누르면 없어진다(630차)', async () => {
    const again = async (): Promise<void> => {
      button('결과 지우기').click();
      button('O링 자리').click();
      await vi.waitFor(() => expect(group()?.querySelector('[role=listitem]')).toBeTruthy(), { timeout: 10_000 });
    };
    expect(text(group())).toContain('넣은 값은 이 브라우저에 파일 이름으로 남습니다.');
    await again();
    expect([field('눌린 몫 최소').value, text(group()).includes('지난번에 넣은 값입니다.'), text(items()[1]!.querySelector('.vol-line'))]).toEqual(['15', true, expect.stringMatching(/눌린 몫 -?−?5\.3% · 걸리는 것 1개$/)]);
    button('넣은 값 지우기').click();
    expect([field('눌린 몫 최소').value, localStorage.getItem('opencad-step.oring.valve.step'), button('넣은 값 지우기') === document.activeElement]).toEqual(['', null, true]);
    await again();
    expect([field('눌린 몫 최소').value, text(group()).includes('지난번에 넣은 값입니다.')]).toEqual(['', false]);
  });
});
