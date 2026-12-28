// @vitest-environment jsdom
/**
 * 609차: 체결 부품 표의 「공구가 들어가는지 보기」(wrenchview.ts) — 볼트마다의 답과 까닭, 치수를 바꾸면 다시 셈하기, 줄을 누르면 3D에 겹치는 공구와 막는 부품, CSV · PDF, 네 언어. 워커는 실제 코드를 구조화 복제로 부른다(실제 CAD 파일 아님)
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { translate } from '../../site/i18n.mjs';
import { DEFAULT_DISPLAY, Fmt } from '../../src/app/display';
import type { StepDoc } from '../../src/app/doc';
import { fastView } from '../../src/app/fastview';
import type { FindHost } from '../../src/app/findgroup';
import type { PanelHost } from '../../src/app/panel';
import '../../src/app/fastpaper';
import type { WrenchPane } from '../../src/app/wrenchview';
import '../../src/app/wrenchview';
import { keptTools, outSize, startTools } from '../../src/app/wrenchask';
import { cap, screw, stem } from '../fastcheck';
import { Kit, plate, through } from '../fitcheck';
import { isText, readPdf } from '../pdfread';
import { installWorkers } from '../setcheck';
import { pts } from '../solids';

const text = (el: Element | null | undefined): string => (el?.textContent ?? '').replace(/[\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim();
type File = Parameters<FindHost['saveDxf']>[0];

describe('609차 조일 공구의 칸', () => {
  let d: StepDoc;
  let host: PanelHost & FindHost;
  let panel: HTMLElement;
  let pane: HTMLElement;
  const saved: File[] = [];
  const meshes = new Map<string, { positions: Float32Array; edges?: Float32Array }>();
  const looks: [string, { opacity?: number }][] = [];
  const button = (label: string): HTMLButtonElement => [...panel.querySelectorAll('button')].find((b) => text(b) === label)!;
  const rows = (): string[] => [...pane.querySelectorAll('[role=listitem]')].map((r) => `${text(r.querySelector('.prop-row'))} | ${text(r.querySelector('.vol-line'))}`);
  const settled = (): Promise<unknown> => vi.waitFor(() => expect(pane.classList.contains('wrench-old') || !pane.querySelector('[role=listitem]')).toBe(false));
  const show = (): void => {
    const tools = document.createElement('div');
    tools.className = 'tree-tools';
    const tree = document.createElement('section');
    tree.className = 'prop-group';
    tree.append(tools);
    panel.replaceChildren(tree);
    const el = fastView(d, host, tools);
    if (el) panel.append(el);
  };

  beforeAll(async () => {
    await installWorkers(false, false, false, true);
    // 탭 구멍 넷: 육각 볼트 옆에 키 큰 육각 홈 볼트, 따로 떨어진 육각 볼트, 홈 없는 머리
    const at = [-40, -24, 10, 40];
    const k = new Kit().add('Base', plate([120, 60, 30], ...at.map((x): [number, number, ReturnType<typeof pts>] => [x, 0, pts([3.3235, 30], [3.3235, 15], [0, 13.5])]))).add('Cover', plate([120, 60, 10], ...at.map((x): [number, number, ReturnType<typeof through>] => [x, 0, through(4.5, 10)])), [0, 0, 30]);
    const b = k.part('Bolt', screw({ stem: stem(8, 22), hex: { s: 13, k: 5.3 } }));
    k.put(b, [-40, 0, 18]).put(b, [10, 0, 18]).add('Cap', screw({ stem: stem(8, 22), head: cap(22, 6.5, 12), drive: { s: 6, deep: 4 } }), [-24, 0, 18]).add('Bolt M8x22 plain', screw({ stem: stem(8, 22), head: cap(22, 6.5, 5) }), [40, 0, 18]);
    d = { ...k.load(), name: 'asm.step', density: null, props: { state: 'done' }, explode: 0, items: null } as unknown as StepDoc;
    const viewer = {
      getCamera: () => ({ yaw: 0, pitch: 0, distance: 100, target: [0, 0, 0], fovY: 0.6, projection: 'perspective', near: 1, far: 1000 }), canvas: { clientWidth: 800, clientHeight: 600 }, flyTo: () => {}, project: () => ({ onScreen: true }),
      setMesh: (m: { id: string; positions: Float32Array }) => void meshes.set(m.id, m), removeMesh: (id: string) => void meshes.delete(id), setItemLooks: (l: typeof looks) => void looks.push(...l),
    };
    host = {
      fmt: new Fmt('mm', DEFAULT_DISPLAY, 'ko-KR'), isVisible: () => true, isolated: false, isolateSelection: () => {}, viewer, measured: () => Promise.resolve(true),
      showFaces: (faces: Map<string, number[]>, label: string) => void (d.items = { ids: [...faces.keys()], label, ranges: true } as never),
      selectItems: () => void (d.items = null), saveDxf: (x: File) => Promise.resolve(void saved.push(x)), fail: () => () => undefined, say: () => {},
      drawMarks: () => void d.wrench?.marks(viewer as never),
    } as unknown as PanelHost & FindHost;
    panel = document.createElement('div');
    panel.className = 'panel-body';
    document.body.append(panel);
    show();
    button('체결 부품 표').click();
    await vi.waitFor(() => expect(button('공구가 들어가는지 보기')).toBeTruthy());
    button('공구가 들어가는지 보기').click();
    await vi.waitFor(() => expect(panel.querySelector('.wrench')).toBeTruthy());
    pane = panel.querySelector<HTMLElement>('.wrench')!;
    await settled();
  });
  afterAll(() => {
    localStorage.removeItem('opencad-step.wrench');
    panel.remove();
    vi.unstubAllGlobals();
  });

  it('볼트마다의 답과 차례를 적고, 줄을 누르면 공구와 막는 부품을 3D에 겹친다. 다른 것을 고르면 거둔다', () => {
    expect([text(pane.querySelector('[role=status]')), text(pane.querySelectorAll('.hint')[7]), rows()]).toEqual([
      '조일 수 있는 볼트 2개 · 이웃보다 먼저 조여야 하는 볼트 1개 · 모르는 볼트 1개', expect.any(String), [
        '3-1 육각 볼트 M8 × 22 mm×1 | 먼저 조여야 함 · 뒤에 끼울 볼트: 4 · 볼트 머리 쪽: 소켓 한 바퀴를 막힘 없이 돎 · 막는 것이 있어도: 소켓 바깥지름 17.9 mm 이하이면 됨',
        '3-2 육각 볼트 M8 × 22 mm×1 | 조일 수 있음 · 볼트 머리 쪽: 소켓 한 바퀴를 막힘 없이 돎',
        '4 육각 구멍붙이 볼트 M8 × 22 mm×1 | 조일 수 있음 · 볼트 머리 쪽: 육각 렌치(짧은 쪽을 끼움) 한 바퀴를 막힘 없이 돎',
        '5 기둥머리 볼트 M8 × 22 mm×1 | 모름 · 볼트 머리 쪽: 볼트 머리에 공구 홈을 그리지 않아 모름',
      ],
    ]);
    expect(text(pane)).toContain('앞뒤가 매인 볼트를 조이는 차례: 3-1 → 4');
    const link = (i: number): HTMLElement => pane.querySelectorAll<HTMLElement>('[role=listitem] .prop-row .link-btn')[i]!;
    link(0).click();
    const tools = [...pane.querySelectorAll('.wrench-more > div')].map(text);
    expect([d.items!.label, tools, [...meshes.keys()]]).toEqual([
      '조일 공구 3-1', ['소켓 — 끼운 자리가 막힘: 1.76 mm 겹침막는 것: #4 Cap · 소켓 바깥지름 17.9 mm 이하이면 됨', '양구 스패너 — 끼운 자리가 막힘: 6.26 mm 겹침막는 것: #4 Cap'], ['wrench-tool', 'wrench-hit-0'],
    ]);
    // 떨어진 볼트: 막힌 것이 없고 부채꼴이 한 바퀴
    link(1).click();
    const fan = meshes.get('wrench-fan')!.positions;
    const far = Math.max(...Array.from({ length: fan.length / 3 }, (_, i) => Math.hypot(fan[i * 3]!, fan[i * 3 + 1]!)));
    expect([[...meshes.keys()], Math.round(far), looks.filter(([id]) => id === 'wrench-fan').at(-1)![1].opacity]).toEqual([['wrench-tool', 'wrench-fan'], 250, 0.35]);
    const spanner = [...pane.querySelectorAll<HTMLElement>('.wrench-tool')].find((b) => text(b).startsWith('양구'))!;
    spanner.click();
    const now = meshes.get('wrench-fan')!.positions;
    expect([Math.round(Math.max(...Array.from({ length: now.length / 3 }, (_, i) => Math.hypot(now[i * 3]!, now[i * 3 + 1]!)))), text(document.activeElement).startsWith('양구'), document.activeElement!.getAttribute('aria-pressed')]).toEqual([175, true, 'true']);
    // 제품 탭을 다시 그려도 같은 칸이다
    show();
    expect(panel.contains(pane)).toBe(true);
    host.selectItems(null, '');
    host.drawMarks();
    expect(meshes.size).toBe(0);
  });

  it('치수를 바꾸면 다시 셈하고, CSV와 PDF에 같은 번호와 답을 적으며, 화면의 글은 네 언어로 모두 옮겨진다', async () => {
    const field = (label: string): HTMLInputElement => [...pane.querySelectorAll('.fit-field')].find((q) => text(q).startsWith(label))!.querySelector('input')!;
    const type = (label: string, v: string): void => {
      field(label).value = v;
      field(label).dispatchEvent(new Event('change'));
    };
    type('소켓 바깥지름', '0');
    expect([text(pane.querySelector('[role=alert]')), pane.classList.contains('wrench-old')]).toEqual(['공구의 치수와 각은 0보다 큰 수입니다.', false]);
    // 바깥지름 17.5와 가는 라쳇이면 이웃 옆에서도 든다
    type('소켓 바깥지름', '17.5');
    const kept = field('소켓 바깥지름');
    type('라쳇 자루의 굵기', '18');
    await settled();
    expect([field('소켓 바깥지름') === kept, kept.value, text(pane.querySelector('[role=status]'))]).toEqual([true, '17.5', '조일 수 있는 볼트 3개 · 모르는 볼트 1개']);
    type('소켓 바깥지름', '21.5');
    type('라쳇 자루의 굵기', '25');
    await settled();
    const only = pane.querySelector<HTMLInputElement>('input[type=checkbox]')!;
    only.click();
    expect(rows().map((s) => s.slice(0, 3))).toEqual(['3-1', '5 기']);
    only.click();
    const han = /[\uac00-\ud7a3]/;
    pane.querySelector<HTMLElement>('[role=listitem] .link-btn')!.click();
    const words = [pane, ...pane.querySelectorAll('*')].flatMap((e) => [e.getAttribute('aria-label') ?? '', e.getAttribute('title') ?? '', ...[...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.nodeValue!)]).filter((s) => han.test(s));
    expect(words.length).toBeGreaterThan(60);
    expect(['en', 'de', 'ja', 'zh-CN'].flatMap((l) => [...new Set(words)].filter((s) => han.test(translate(s.trim(), l))).map((s) => `${l} ${s}`))).toEqual([]);
    button('조일 공구 CSV로 저장').click();
    await vi.waitFor(() => expect(saved).toHaveLength(1));
    const csv = (saved[0]!.text as string).split('\r\n');
    expect([saved[0]!.tail, csv.length, csv[1], csv[7]]).toEqual(['-wrenches.csv', 9, '3-1,육각 볼트,M8,먼저 조여야 함,4,,볼트 머리 쪽,소켓,넣은 소켓,"소켓 바깥지름 21.5 mm, 소켓 길이 38 mm, 소켓 속 깊이 22 mm",아니요,0,끼운 자리가 막힘: 1.76 mm 겹침,#4 Cap,소켓 바깥지름 17.9 mm 이하이면 됨,-40,0,40', '5,기둥머리 볼트,M8,모름,,,볼트 머리 쪽,,,,,,볼트 머리에 공구 홈을 그리지 않아 모름,,,40,0,40']);
    button('체결 부품 표 PDF로 저장').click();
    await vi.waitFor(() => expect(saved).toHaveLength(2));
    const page = readPdf(saved[1]!.text as string).pages[0]!.marks.filter(isText).map((t) => t.text);
    expect(page).toEqual(expect.arrayContaining(['3-1', '3-2', '4', '5', 'M8 × 22 mm', '1/1'].slice(0, 4)));
  });

  it('610차: 고친 치수는 모두 셈에 들고 이 브라우저에 남아 다음 표에서도 쓴다. 되돌리면 지운다', async () => {
    const field = (label: string): HTMLInputElement => [...pane.querySelectorAll('.fit-field')].find((q) => text(q).startsWith(label))!.querySelector('input')!;
    const type = (label: string, v: string): void => {
      field(label).value = v;
      field(label).dispatchEvent(new Event('change'));
    };
    const used = (): number[] => {
      const { tools } = (d.wrench as unknown as WrenchPane).table!.ask;
      return [tools.gap, tools.extend, tools.handle, tools.out[13]!.jaw, tools.turn.spanner];
    };
    type('부품과의 여유', '0.8');
    type('연장대 길이', '75');
    type('라쳇 자루의 길이', '180');
    type('스패너 입의 바깥 폭', '29');
    await settled();
    expect(used()).toEqual([0.8, 75, 180, 29, 30]);
    // 새로 여는 표: 고친 것만 남았고, 이 표에 없는 크기는 처음 값이다
    const { gap, extend, handle, out, rec } = keptTools();
    expect([gap, extend, handle, Object.keys(out), out[13]!.jaw, out[13]!.long, rec]).toEqual([0.8, 75, 180, ['13'], 29, 38, {}]);
    localStorage.setItem('opencad-step.wrench', '{"gap":-1,"extend":0,"handle":"x","out":{"13":{"jaw":null}},"turn":3}');
    expect(keptTools()).toEqual({ ...startTools(), out: { 13: outSize(13) } });
    button('처음 치수로 되돌리기').click();
    await settled();
    expect([used(), localStorage.getItem('opencad-step.wrench'), field('부품과의 여유').value, text(document.activeElement)]).toEqual([[0.5, 0, 250, 30.5, 30], 'null', '0.5', '처음 치수로 되돌리기']);
  });

  it('613차: 넣은 치수 · 읽은 치수 · 이름을 붙인 제 공구를 한 번에 대어 보고, 고른 것을 넣는다. 고치면 앞의 답을 지운다', async () => {
    const box = pane.querySelector<HTMLDetailsElement>('.wrench-tries')!;
    const list = (): string[] => [...box.querySelectorAll('[role=listitem]')].map(text);
    const tried = async (): Promise<void> => {
      button('한 번에 대어 보기').click();
      expect(text(box.querySelector('[role=status]'))).toBe('대어 보는 중…');
      await vi.waitFor(() => expect(box.querySelector('.chip')).toBeTruthy());
    };
    box.open = true;
    box.dispatchEvent(new Event('toggle'));
    // M8 육각 볼트(맞변 13)에는 읽은 소켓이 없고, 육각 홈(맞변 6)에는 표준형이 있다
    expect(list().map((s) => s.replace(/이 치수로 넣기$/, ''))).toEqual(['넣은 소켓 Ø21.5 mm × 38 mm', '넣은 스패너 175 mm × 6.5 mm', '스패너 가장 긴 것 (ISO 10102) 223 mm × 8.5 mm', '스패너 가장 짧은 것 (ISO 10102) 135 mm × 8.5 mm', '넣은 육각 렌치 96 mm × 38 mm', '육각 렌치 표준형 (ISO 2936) 96 mm × 38 mm']);
    await tried();
    expect([list()[0], text(document.activeElement)]).toEqual(['넣은 소켓 Ø21.5 mm × 38 mm됨 1 / 2들어가고 돎: 3-23-1 — 끼운 자리가 막힘: 1.76 mm 겹침', '한 번에 대어 보기']);
    // 재어 넣은 가는 소켓을 이름을 붙여 남긴다. 앞의 답은 지워지고 다시 대어 봐야 나온다
    const field = [...pane.querySelectorAll('.fit-field')].find((q) => text(q).startsWith('소켓 바깥지름'))!.querySelector('input')!;
    field.value = '17.5';
    field.dispatchEvent(new Event('change'));
    await settled();
    expect(box.querySelector('.chip')).toBeNull();
    button('제 공구로 남기기').click();
    expect(text(box.querySelector('[role=alert]:not([hidden])'))).toBe('공구의 이름을 넣으십시오.');
    box.querySelector<HTMLInputElement>('.wrench-own input')!.value = '가는 13';
    button('제 공구로 남기기').click();
    button('처음 치수로 되돌리기').click();
    await settled();
    await tried();
    // 이웃 볼트의 머리까지 16 − 6.5 = 9.5: 반지름 8.75에 여유 0.5면 든다
    expect(list().filter((s) => /소켓|가는/.test(s))).toEqual(['넣은 소켓 Ø21.5 mm × 38 mm됨 1 / 2들어가고 돎: 3-23-1 — 끼운 자리가 막힘: 1.76 mm 겹침', '가는 13 Ø17.5 mm × 38 mm됨 2 / 2이 치수로 넣기지우기']);
    // 614차: 견준 답은 CSV와 PDF에도. 넣은 공구의 아홉 줄 뒤에, 읽은 스패너 둘과 제 소켓이 볼트 둘마다, 읽은 육각 렌치가 하나: 일곱 줄
    const files = async (label: string): Promise<File> => {
      const n = saved.length;
      button(label).click();
      await vi.waitFor(() => expect(saved.length).toBe(n + 1));
      return saved[n]!;
    };
    const csv = (await files('조일 공구 CSV로 저장')).text as string;
    expect([csv.split('\r\n').length, csv.split('\r\n').filter((s) => s.includes('가는 13'))]).toEqual([16, [
      '3-1,육각 볼트,M8,,,,볼트 머리 쪽,소켓,가는 13,"소켓 바깥지름 17.5 mm, 소켓 길이 38 mm, 소켓 속 깊이 22 mm",예,360,,,,-40,0,40',
      expect.stringMatching(/^3-2,육각 볼트,M8,,,,볼트 머리 쪽,소켓,가는 13,.*,예,/),
    ]]);
    const print = async (): Promise<string> => readPdf((await files('체결 부품 표 PDF로 저장')).text as string).pages.flatMap((p) => p.marks.filter(isText).map((t) => t.text)).join(' ');
    const paper = await print();
    expect(['Compared tools', 'Entered socket', 'Socket outer diameter 17.5', '2 / 2', '1 / 2'].filter((s) => !paper.includes(s))).toEqual([]);
    const han = /[\uac00-\ud7a3]/;
    const words = [...box.querySelectorAll('*')].flatMap((e) => [e.getAttribute('aria-label') ?? '', ...[...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.nodeValue!)]).filter((s) => han.test(s) && !s.includes('가는 13'));
    expect(['en', 'de', 'ja', 'zh-CN'].flatMap((l) => [...new Set(words)].filter((s) => han.test(translate(s.trim(), l))).map((s) => `${l} ${s}`))).toEqual([]);
    // 고른 것을 넣으면 그 치수로 다시 셈한다
    [...box.querySelectorAll('[role=listitem]')].find((r) => text(r).startsWith('가는 13'))!.querySelector<HTMLElement>('button')!.click();
    await settled();
    expect([(d.wrench as unknown as WrenchPane).table!.ask.tools.out[13]!.wide, text(document.activeElement)]).toEqual([17.5, '한 번에 대어 보기']);
    // 다시 셈하면 앞의 견준 답은 파일에도 없다
    expect([((await files('조일 공구 CSV로 저장')).text as string).includes('가는 13'), (await print()).includes('Compared tools')]).toEqual([false, false]);
    button('지우기').click();
    expect([list().some((s) => s.startsWith('가는')), localStorage.getItem('opencad-step.wrench-own')]).toEqual([false, '[]']);
    localStorage.removeItem('opencad-step.wrench-own');
  });
});
