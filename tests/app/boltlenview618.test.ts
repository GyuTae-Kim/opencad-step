// @vitest-environment jsdom
/**
 * 618차: 체결 부품 표의 「볼트 종류 줄이기」(boltlenview.ts) — 빈 칸을 말하고 셈하지 않기, 지금과 바꾼 뒤의 개수, 볼트마다 되는 길이와 까닭, 바꾸지 않을 볼트, 3D에 겹친 길이, CSV · 엑셀 · PDF, 네 언어. 워커는 실제 셈을 부르는 대역이다
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { translate } from '../../site/i18n.mjs';
import { bomRows } from '../../src/app/bom';
import { DEFAULT_DISPLAY, Fmt } from '../../src/app/display';
import type { StepDoc } from '../../src/app/doc';
import { fastView } from '../../src/app/fastview';
import type { FindHost } from '../../src/app/findgroup';
import type { PanelHost } from '../../src/app/panel';
import { readXlsx } from '../../src/app/xlsx';
import '../../src/app/boltlenpaper';
import '../../src/app/boltlenview';
import '../../src/app/fastpaper';
import { nut, screw, stem } from '../fastcheck';
import { Kit, plate, through } from '../fitcheck';
import { isText, readPdf } from '../pdfread';
import { installWorkers } from '../setcheck';
import { pts } from '../solids';

const text = (el: Element | null | undefined): string => (el?.textContent ?? '').replace(/[\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim();
const bytes = (b: Blob): Promise<Uint8Array> =>
  new Promise((ok) => {
    const r = new FileReader();
    r.onload = () => ok(new Uint8Array(r.result as ArrayBuffer));
    r.readAsArrayBuffer(b);
  });
type File = Parameters<FindHost['saveDxf']>[0];

describe('618차 볼트 종류 줄이기의 칸', () => {
  let d: StepDoc;
  let host: PanelHost & FindHost;
  let panel: HTMLElement;
  let pane: HTMLElement;
  const saved: File[] = [];
  const meshes = new Map<string, { positions: Float32Array }>();
  const marks: string[] = [];
  const button = (label: string): HTMLButtonElement => [...panel.querySelectorAll('button')].find((b) => text(b) === label)!;
  const status = (): string => text(pane.querySelector('[role=status]'));
  const field = (label: string): HTMLInputElement => [...pane.querySelectorAll('label')].find((l) => text(l).startsWith(label))!.querySelector('input')!;
  const put = (label: string, v: string): void => {
    const x = field(label);
    x.value = v;
    x.dispatchEvent(new Event('change'));
  };
  const rows = (): string[] => [...pane.querySelectorAll('.prop-row')].map((r) => `${text(r)} | ${text(r.nextElementSibling)}`);
  const counts = (): string[] => [...pane.querySelectorAll('tbody tr')].map((r) => [...r.children].map(text).join(' '));

  beforeAll(async () => {
    await installWorkers(false, false, false, true);
    const bolt = (l: number) => screw({ stem: stem(6, l, { tip: 0.5 }), hex: { s: 10, k: 4 } });
    const clear = (t: number) => plate([40, 40, t], [0, 0, through(3.3, t)]);
    const k = new Kit().add('Plate', clear(16)).add('Nut', nut(10, 4.917, 5.2), [0, 0, -5.2]).add('M6x25', bolt(25), [0, 0, 16 - 25]);
    k.add('Block', plate([40, 40, 30], [0, 0, pts([2.4585, 30], [2.4585, 18], [0, 16.6])]), [60, 0, -30]).add('Lid', clear(10), [60, 0, 0]).add('M6x20', bolt(20), [60, 0, 10 - 20]);
    const [base, cover, last] = [k.part('Base', plate([40, 40, 20], [0, 0, through(2.4585, 20)])), k.part('Cover', clear(6)), k.part('M6x22', bolt(22))];
    for (const x of [120, 180]) k.put(base, [x, 0, -20]).put(cover, [x, 0, 0]).put(last, [x, 0, 6 - 22]);
    d = { ...k.load(), name: 'asm.step', density: null, props: { state: 'done' }, explode: 0, items: null } as unknown as StepDoc;
    const viewer = {
      getCamera: () => ({ yaw: 0, pitch: 0, distance: 100, target: [0, 0, 0], fovY: 0.6, projection: 'perspective', near: 1, far: 1000 }), canvas: { clientWidth: 800, clientHeight: 600 }, flyTo: () => {}, project: () => ({ onScreen: true }),
      setMesh: (m: { id: string; positions: Float32Array }) => void meshes.set(m.id, m), removeMesh: (id: string) => void meshes.delete(id), setItemLooks: () => {},
    };
    host = {
      fmt: new Fmt('mm', DEFAULT_DISPLAY, 'ko-KR'), isVisible: () => true, isolated: false, isolateSelection: () => {}, viewer, measured: () => Promise.resolve(true),
      showFaces: (faces: Map<string, number[]>, label: string) => void (d.items = { ids: [...faces.keys()], label, ranges: true } as never),
      selectItems: () => void (d.items = null), saveDxf: (x: File) => Promise.resolve(void saved.push(x)), fail: () => () => undefined, say: () => {},
      drawMarks: () => void marks.splice(0, 9, ...(d.lens?.marks(viewer as never) ?? []).map((m) => (m as { label: string }).label)),
    } as unknown as PanelHost & FindHost;
    panel = document.createElement('div');
    panel.className = 'panel-body';
    document.body.append(panel);
    const [tools, tree] = [document.createElement('div'), document.createElement('section')];
    tools.className = 'tree-tools';
    tree.className = 'prop-group';
    tree.append(tools);
    panel.append(tree);
    const el = fastView(d, host, tools);
    if (el) panel.append(el);
    button('체결 부품 표').click();
    await vi.waitFor(() => expect(button('볼트 종류 줄이기')).toBeTruthy());
    button('볼트 종류 줄이기').click();
    await vi.waitFor(() => expect(panel.querySelector('.len [data-buy]')).toBeTruthy());
    pane = panel.querySelector<HTMLElement>('.len')!;
  });
  afterAll(() => {
    panel.remove();
    vi.unstubAllGlobals();
  });

  it('쓰는 값이 비었으면 무엇이 비었는지 말하고, 넣으면 종류와 볼트마다의 답 · 까닭을 보인다', () => {
    const first = [status(), field('살 수 있는 길이').value, rows().length];
    put('가장 적게 물릴 길이', '1.5');
    put('구멍 바닥과', '1');
    put('너트 밖으로 나올 가장 짧은', '1');
    const some = status();
    put('너트 밖으로 나올 가장 긴', '6');
    expect([first, some, status(), counts()]).toEqual([
      ['비어 있어 셈하지 않았습니다: 가장 적게 물릴 길이(지름의 배) · 구멍 바닥과 다른 부품에서 띄울 거리 · 너트 밖으로 나올 가장 짧은 길이 · 너트 밖으로 나올 가장 긴 길이', '20, 22, 25', 0],
      '비어 있어 셈하지 않았습니다: 너트 밖으로 나올 가장 긴 길이', '모두 3종류 → 2종류 · 바꿀 볼트 2개', ['20 mm 1 3', '22 mm 2 —', '25 mm 1 1'],
    ]);
    expect(rows().map((r) => r.replace(/^[\d-]+/, '#').replace(/, \d+-\d+/, ''))).toEqual([
      '# 20 mm×1 | 그대로 · 되는 길이 19.5 mm ~ 21 mm · 짧으면 물릴 길이가 모자람 · 길면 구멍 바닥에 너무 가까움',
      '# 22 mm → 20 mm×2 | 되는 길이 15.5 mm 이상 · 짧으면 물릴 길이가 모자람',
      '# 25 mm×1 | 그대로 · 되는 길이 22.2 mm ~ 27.2 mm · 짧으면 너트 밖으로 덜 나옴 · 길면 너트 밖으로 너무 나옴',
    ]);
    const said = text(pane);
    expect([said.includes('하나는 21 mm까지, 하나는 22.2 mm부터라 1.2 mm 모자람'), said.includes('구멍을 4 mm 깊게 하면 1종류로 줆')]).toEqual([true, true]);
  });

  it('줄을 누르면 바꿀 길이를 3D에 겹치고, 바꾸지 않을 볼트와 살 수 있는 길이를 고치면 다시 셈한다. 읽지 못한 글이 있으면 셈하지 않는다', () => {
    [...pane.querySelectorAll<HTMLElement>('.link-btn')].find((b) => text(b).includes('22 mm →'))!.click();
    const P = meshes.get('bolt-length')!.positions;
    const z = Array.from({ length: P.length / 3 }, (_, i) => P[i * 3 + 2]!);
    expect([marks, Number((Math.max(...z) - Math.min(...z)).toFixed(3))]).toEqual([['M6 × 20 mm'], 20]);
    const keep = [...pane.querySelectorAll<HTMLInputElement>('[data-keep]')][1]!;
    keep.click();
    const kept = [status(), document.activeElement === pane.querySelector(`[data-keep="${keep.dataset['keep']}"]`), meshes.size, marks.length];
    pane.querySelector<HTMLInputElement>(`[data-keep="${keep.dataset['keep']}"]`)!.click();
    put('살 수 있는 길이', '20 12,5');
    const bad = [status(), text(pane.querySelector('.len-group [role=alert]'))];
    put('살 수 있는 길이', '18 30');
    const none = [status(), rows().filter((r) => r.includes('맞는 것이 없음')).length];
    put('살 수 있는 길이', '20, 22, 25');
    expect([kept, bad, none, status()]).toEqual([
      ['모두 3종류 → 3종류 · 바꿀 볼트 0개', true, 0, 0], ['비어 있어 셈하지 않았습니다: 살 수 있는 길이', '읽지 못한 길이: 12,5 길이 사이는 띄우고 소수점은 점으로 적으십시오.'],
      ['모두 3종류 → 3종류 · 바꿀 볼트 2개', 2], '모두 3종류 → 2종류 · 바꿀 볼트 2개',
    ]);
  });

  it('619차: 살 목록과 부품표의 CSV는 바꿀 길이를 파일의 길이 곁에 적고, 바꾼 길이로 공구를 다시 본다', async () => {
    button('살 목록 CSV로 저장').click();
    await vi.waitFor(() => expect(saved.length).toBe(1));
    const buy = (saved.pop()!.text as string).slice(1).split('\r\n').filter((l) => /^종류|볼트|너트/.test(l)).map((l) => l.split(',').filter((_, i) => [0, 1, 2, 6, 7, 8].includes(i)).join(','));
    const bom = (): string[][] => { const { rows: l } = bomRows(d, host.fmt); const at = l[0]!.indexOf('바꿀 볼트 길이'); return l.filter((r) => /^M6/.test(String(r[1]))).map((r) => [String(r[1]), at < 0 ? '칸 없음' : String(r[at])]); };
    expect([buy, bom()]).toEqual([
      ['종류,호칭,개수,파일의 길이 (mm),살 길이 (mm),길이 바꿈', '육각 볼트,M6,1,20,20,그대로', '육각 볼트,M6,2,22,20,22 mm → 20 mm', '육각 볼트,M6,1,25,25,그대로', '육각 너트,M6,1,,,'],
      [['M6x25', ''], ['M6x20', ''], ['M6x22', '22 mm → 20 mm ×2']],
    ]);
    button('바꾼 길이로 공구가 들어가는지 보기').click();
    const tool = (): string => [...pane.querySelectorAll('[role=status]')].map(text).find((s) => s.includes('가운데')) ?? '';
    await vi.waitFor(() => expect(tool()).toBe('바꿀 볼트 2개 가운데 2개를 바꾼 길이로 조일 수 있습니다'));
    button('볼트 길이 CSV로 저장').click();
    await vi.waitFor(() => expect(saved.length).toBe(1));
    const both = (saved.pop()!.text as string).split('\r\n');
    // 바꿀 것이 없으면 칸도 없고, 값을 고치면 본 공구의 답은 지워진다
    put('살 수 있는 길이', '22 25 20 30');
    const gone = tool();
    put('살 수 있는 길이', '30');
    const off = bom()[2]![1];
    put('살 수 있는 길이', '20, 22, 25');
    expect([both[0]!.includes('까닭,지금 길이로 공구,바꾼 길이로 공구,X (mm)'), both.find((l) => l.includes(',22,20,'))!.includes(',조일 수 있음,조일 수 있음,'), gone, off, status()]).toEqual([true, true, '', '22 mm → 30 mm ×2', '모두 3종류 → 2종류 · 바꿀 볼트 2개']);
  });

  it('620차: 공구가 나빠지는 길이를 빼고 고르기를 켜면, 대어 보는 동안에는 공구를 보지 않은 답이라고 말하고 끝나면 덜 늘린 볼트를 센다', async () => {
    const box = (): HTMLInputElement => pane.querySelector('[data-tooled]')!;
    box().click();
    const during = status();
    await vi.waitFor(() => expect(status()).not.toContain('대어 보는 중'));
    const done = [status(), [...pane.querySelectorAll('[role=status]')].map(text).some((s) => s.includes('가운데 2개를 바꾼 길이로'))];
    box().click();
    expect([during, done, status()]).toEqual(['모두 3종류 → 2종류 · 바꿀 볼트 2개 · 공구를 대어 보는 중… 아래는 공구를 보지 않은 답입니다. 멈추기', ['모두 3종류 → 2종류 · 바꿀 볼트 2개 · 공구가 나빠지는 볼트 없음', true], '모두 3종류 → 2종류 · 바꿀 볼트 2개']);
  });

  it('CSV · 엑셀 · PDF가 화면과 같은 답을 적고, 네 언어의 화면에 한국어가 남지 않는다', async () => {
    button('볼트 길이 CSV로 저장').click();
    await vi.waitFor(() => expect(saved.length).toBe(1));
    button('볼트 길이 엑셀로 저장').click();
    await vi.waitFor(() => expect(saved.length).toBe(2));
    button('체결 부품 표 PDF로 저장').click();
    await vi.waitFor(() => expect(saved.length).toBe(3));
    const csv = (saved[0]!.text as string).split('\r\n').filter(Boolean);
    const [counted, each, buys] = await readXlsx(await bytes(saved[1]!.text as Blob));
    const pdf = readPdf(saved[2]!.text as never).pages.flatMap((p) => p.marks.filter(isText).map((x) => x.text)).join(' ');
    expect([saved.map((s) => s.tail), csv[0], csv.length, csv.find((l) => l.includes(',22,20,'))!.split(',').slice(1, 8), counted!.rows.slice(1, 4).map((r) => r.slice(1, 4)), each!.rows.length, buys!.rows.map((r) => r.slice(1, 4).join(' '))]).toEqual([
      ['-bolt-lengths.csv', '-bolt-lengths.xlsx', '-fasteners.pdf'], '\ufeff번호,볼트,지금 길이 (mm),바꿀 길이 (mm),되는 길이부터 (mm),되는 길이까지 (mm),길이 바꿈,까닭,X (mm),Y (mm),Z (mm)', 5,
      ['육각 볼트 M6', '22', '20', '15.5', '', '22 mm → 20 mm', '짧으면 물릴 길이가 모자람'], [['20', '1', '3'], ['22', '2', '0'], ['25', '1', '1']], 5,
      ['파일의 길이 (mm) 살 길이 (mm) 개수', '20 20 1', '22 20 2', '25 25 1', '  1'],
    ]);
    // 글자를 그리지 못하는 시험 환경에서는 영어로 적힌다
    expect(['Reduce bolt lengths', 'Usable lengths per bolt', 'bolts to change: 2', 'drilling 4 mm deeper: number of lengths 1', '22.2 ~ 27.2'].filter((s) => !pdf.includes(s))).toEqual([]);
    const left = ['en', 'de', 'ja', 'zh-CN'].flatMap((l) => [...pane.querySelectorAll('span, p, h3, th, td, b, button, summary')].filter((e) => !e.children.length).map(text).filter((s) => /[가-힣]/.test(s)).map((s) => translate(s, l)).filter((s) => /[가-힣]/.test(s)).map((s) => `${l} ${s}`));
    expect(left).toEqual([]);
  });
});
