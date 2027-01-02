// @vitest-environment jsdom
/** 620차: 움직여 보기의 「이어 움직이기」(linkview.ts · linkpaper.ts) — 끼움에서 찾은 이음의 후보를 사람이 고르기, 함께 움직인 자리, 더 못 가는 데, 까닭의 말, 점이 그리는 길, 이음을 남기기, CSV · 엑셀 · PDF, 네 언어. 셈의 답은 tests/linkage620.test.ts */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { translate } from '../../site/i18n.mjs';
import { DEFAULT_DISPLAY, Fmt } from '../../src/app/display';
import { sceneNow, type StepDoc } from '../../src/app/doc';
import type { FindHost } from '../../src/app/findgroup';
import { heldAt, riderOf } from '../../src/app/hosemove';
import type { Carrier } from '../../src/app/hosemoveask';
import { keptLink } from '../../src/app/linkask';
import '../../src/app/linkpaper';
import '../../src/app/linkview';
import { moveTool } from '../../src/app/movetool';
import '../../src/app/moveview';
import type { MoveHost } from '../../src/app/moveview';
import type { PanelHost } from '../../src/app/panel';
import { placeName } from '../../src/app/panelview';
import { readXlsx } from '../../src/app/xlsx';
import { type At, fourBar, meetOf, readLinks, spun } from '../linkcheck';
import { isText, readPdf } from '../pdfread';

const plain = (s: string): string => s.replace(/[\u2066-\u2069]/g, '').replace(/ \/ body/g, '');
const text = (el: Element | null | undefined): string => plain(el?.textContent ?? '').replace(/\s+/g, ' ').trim();
const bytes = (b: Blob): Promise<Uint8Array> =>
  new Promise((ok) => {
    const r = new FileReader();
    r.onload = () => ok(new Uint8Array(r.result as ArrayBuffer));
    r.readAsArrayBuffer(b);
  });
type File = Parameters<FindHost['saveDxf']>[0];
/** 팔(C–D)을 끌면 크랭크와 링크가 한 줄이 되는 데에서 막힌다 */
const [B, C, D]: [At, At, At] = [[0, 30], [90, 60], [80, 0]];
const [a, b, c] = [30, Math.hypot(90, 30), Math.hypot(10, 60)];

describe('620차 이어 움직이기의 칸', () => {
  let d: StepDoc;
  let host: MoveHost;
  let panel: HTMLElement;
  const saved: File[] = [];
  const labels: string[] = [];
  const meshes = new Map<string, { edges: Float32Array }>();
  const button = (label: string): HTMLButtonElement => [...panel.querySelectorAll('button')].find((x) => text(x) === label)!;
  const pane = (): HTMLElement => panel.querySelector('.links')!;
  const ties = (): string[] => [...pane().querySelectorAll('.link-tie')].map((x) => text(x.querySelector('label')) + (x.querySelector('select') ? ` [${text(x.querySelector('select')!.selectedOptions[0])}]` : ''));
  const tick = (label: string): void => [...pane().querySelectorAll('label')].find((x) => text(x).endsWith(label))!.querySelector('input')!.click();
  /** 이음의 답(걸리는 데의 줄은 tests/app/linkbump621.test.ts) */
  const says = (): string[] => [...pane().querySelectorAll('.move-say')].filter((x) => !x.closest('.link-bumps')).map(text);
  const go = (v: string): void => {
    const x = panel.querySelector<HTMLInputElement>('.move-num input')!;
    x.value = v;
    x.dispatchEvent(new Event('change'));
  };
  const choose = (label: string, v: string): void => {
    const x = [...panel.querySelectorAll('.move .fit-field')].find((q) => text(q.firstElementChild).startsWith(label))!.querySelector<HTMLInputElement>('select, input')!;
    x.value = v;
    x.dispatchEvent(new Event('change'));
  };
  /** 그 부품의 점이 지금 어디 있는지 */
  const where = (name: string, p: At): number[] => {
    const m = sceneNow(d).meshes.find((x) => plain(x.name!) === name)!.matrix;
    return (m ? [m[0]! * p[0] + m[4]! * p[1] + m[12]!, m[1]! * p[0] + m[5]! * p[1] + m[13]!] : [...p]).map((v) => Number(v.toFixed(5)) + 0);
  };
  const open = async (): Promise<void> => {
    d = { ...readLinks(fourBar(B, C, D)), name: 'four.step' } as StepDoc;
    const viewer = {
      getCamera: () => ({ yaw: 0, pitch: 0, distance: 100, target: [0, 0, 0], fovY: 0.6, projection: 'perspective', near: 1, far: 1000 }), setCamera: () => {}, canvas: { clientWidth: 800, clientHeight: 600 }, flyTo: () => Promise.resolve(),
      project: () => ({ onScreen: true }), setMesh: (m: { id: string; edges: Float32Array }) => void meshes.set(m.id, m), removeMesh: (id: string) => void meshes.delete(id), setItemLooks: () => {},
    };
    host = {
      fmt: new Fmt('mm', DEFAULT_DISPLAY, 'ko-KR'), viewer, paint: () => {}, say: () => {}, saveDxf: (x: File) => Promise.resolve(void saved.push(x)), fail: () => () => undefined,
      drawMarks: () => void labels.splice(0, 99, ...(d.links?.marks(viewer as never) ?? []).map((m) => (m as { label: string }).label)),
    } as unknown as MoveHost;
    panel = document.body.appendChild(document.createElement('div'));
    const [tools, tree] = [document.createElement('div'), document.createElement('section')];
    tree.className = 'prop-group';
    tree.append(tools);
    panel.append(tree);
    d.items = { ids: [d.scene.meshes.find((m) => plain(m.name!) === 'Arm')!.id], label: '' } as never;
    moveTool(d, host as PanelHost, tools);
    button('움직여 보기').click();
    await vi.waitFor(() => expect([...panel.querySelectorAll('.move option')].some((o) => /Pin D/.test(text(o)))).toBe(true));
    const axis = [...panel.querySelectorAll<HTMLOptionElement>('.move option')].find((o) => /Pin D|Base/.test(text(o)) && /Ø6/.test(text(o)))!;
    choose('도는 축', axis.value);
    await vi.waitFor(() => expect(button('이어 움직이기')).toBeTruthy());
    button('이어 움직이기').click();
    await vi.waitFor(() => expect(pane()).toBeTruthy());
  };
  const shut = (): void => {
    (d.move as { close(): void } | undefined)?.close();
    panel.remove();
  };
  beforeAll(async () => {
    localStorage.clear();
    const scopes = new Map<string, { onmessage: ((e: { data: unknown }) => void) | null; postMessage: (m: unknown) => void }>();
    for (const [name, load] of [['opencad-step-fits', () => import('../../src/worker/check.worker')], ['opencad-step-move', () => import('../../src/worker/move.worker')]] as const) {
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
    await open();
  });
  afterAll(() => {
    shut();
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  const RAD = Math.PI / 180;
  const turn = Math.atan2(C[1] - D[1], C[0] - D[0]);
  /** 팔을 그만큼 돌렸을 때의 핀 B와 C(원과 원이 만나는 식). 끌어도 안 되는 각은 null */
  const at = (deg: number): { B: At; C: At } | null => {
    const [x, y] = spun([C[0] - D[0], C[1] - D[1]], deg * RAD);
    const c1: At = [D[0] + x, D[1] + y];
    const b1 = meetOf([0, 0], a, c1, b, 1);
    return b1 && { B: b1, C: c1 };
  };
  /** 크랭크와 링크가 한 줄로 펴지는 데와 접히는 데 */
  const dead = [b - a, a + b].map((l) => (Math.acos((l * l - D[0] ** 2 - c * c) / (2 * D[0] * c)) - turn) / RAD);

  it('후보를 보일 뿐 이음을 정하지 않고, 이음이 모자라면 몇이 남는지와 그 부품을 말한다', () => {
    const first = [says(), ties().length, pane().querySelectorAll('input:checked').length];
    const all = ties();
    // 627차: 이음이 정해지기 전에는 호스에 움직임을 건네지 않고 까닭을 건넨다
    const before = d.move!.carrier!();
    tick(all.find((x) => /Arm/.test(x) && /Link/.test(x))!);
    expect([before, typeof d.move!.carrier!()]).toEqual(['이음을 고르십시오. 끄는 부품이 무엇에 이어져 있는지 골라야 나머지가 함께 움직입니다.', 'string']);
    const some = [says(), text(pane().querySelector('.move-say')!.nextElementSibling), labels];
    expect([first, all.map((x) => x.split(' · ')[1]!.split(' ↔ ').sort().join(' ')).sort(), some]).toEqual([
      [['이음을 고르지 않았습니다'], 4, 0], ['Arm Base Pin D', 'Arm Link Pin C', 'Base Crank Pin O', 'Crank Link Pin B'],
      [['셈하지 않았습니다'], '이음이 모자랍니다: 자유가 1만큼 남아 이 부품들이 어디로 갈지 정해지지 않습니다. Link', ['1']],
    ]);
  });

  it('이음을 다 고르면 나머지가 함께 움직이고, 막히는 자세에서 막대가 멈추고 까닭을 말한다. 걸리는지는 답이 오기 전에 말하지 않는다', () => {
    for (const k of [/Crank ↔ Link|Link ↔ Crank/, /Base/]) for (const x of ties().filter((q) => k.test(q) && !/\[/.test(q) && !/Arm/.test(q))) tick(x);
    const still = [...pane().querySelectorAll('fieldset label')].map((x) => `${text(x)}${x.querySelector('input')!.checked ? '*' : ''}`);
    expect([still.filter((x) => x.endsWith('*')), says(), text(pane().querySelector('.link-bumps')), text(pane()).includes('죽는 점입니다')]).toEqual([
      ['Base*'], [`${Number(dead[0]!.toFixed(2))}°에서 더 갈 수 없습니다`], '걸리는 데를 찾는 중… 멈추기', true,
    ]);
    go('30');
    const mid = [where('Link', B), where('Link', C), where('Crank', B), where('Arm', C), where('Pin B', B), where('Pin C', C), where('Base', D)];
    const want = at(30)!;
    const near = (p: At): number[] => p.map((v) => Number(v.toFixed(5)) + 0);
    go('80');
    const last = Number(panel.querySelector<HTMLInputElement>('.move-num input')!.value);
    expect([mid, Math.abs(last - dead[0]!) < 1e-3, d.move!.link()]).toEqual([[near(want.B), near(want.C), near(want.B), near(want.C), near(want.B), near(want.C), [80, 0]], true, null]);
    // 627차: 움직일 때의 호스에 건네는 기구는 화면과 같은 자리로 가고, 범위는 막힌 데까지이며, 이음에 들지 않은 부품은 모른다고 한다
    const on = d.move!.carrier!() as Carrier;
    const id = (name: string): string => d.scene.meshes.find((m) => plain(m.name!) === name)!.id;
    const rider = riderOf(on.move, on.from, on.to)!;
    const held = (name: string, p: At): number[] => near(heldAt(rider, { p: [...p, 0], dir: [0, 0, 1], link: on.linkOf(id(name))! }, 30 * RAD, 1).p as unknown as At).slice(0, 2);
    expect([held('Link', B), held('Arm', C), held('Base', D), on.linkOf('x'), on.cut, Math.abs(on.to / RAD - dead[0]!) < 1e-3, on.links.length]).toEqual([near(want.B), near(want.C), [80, 0], null, true, true, 3]);
    choose('처음', '-60');
    expect(says()).toEqual([`${Number(dead[0]!.toFixed(2))}°에서 더 갈 수 없습니다`, `${Number(dead[1]!.toFixed(2))}°에서 더 갈 수 없습니다`]);
  });

  it('고른 점이 그리는 길을 3D에 그리고 길이를 재며, CSV · 엑셀 · PDF에 자세마다의 값과 한계를 적는다', async () => {
    go('0');
    // 링크의 구멍 C의 가운데: 팔에 달려 있으니 반지름 c인 호를 그린다
    const link = d.scene.meshes.find((m) => plain(m.name!) === 'Link')!.id;
    d.items = { ids: [link], label: '' } as never;
    d.edge = { kind: 'circle', center: [C[0], C[1], 8], ends: [[0, 0, 0], [0, 0, 0]] } as never;
    button('고른 점의 길 더하기').click();
    d.edge = null as never;
    const long = c * (dead[0]! - dead[1]!) * RAD;
    const said = [...pane().querySelectorAll('.link-went')].map(text).find((x) => x.startsWith('P1'))!;
    expect([Math.abs(Number(/지나온 길이 ([\d.]+) mm/.exec(said)![1]) - long) < 0.02, meshes.has('link-path-0'), labels.includes('P1')]).toEqual([true, true, true]);
    for (const k of ['CSV로', '엑셀로', 'PDF로']) button(`이어 움직이기 ${k} 저장`).click();
    await vi.waitFor(() => expect(saved.length).toBe(3));
    const by = (tail: string): File => saved.find((x) => x.tail === tail)!;
    const csv = (by('-linkage.csv').text as string).slice(1).split('\r\n').map((l) => l.split(','));
    const head = csv[0]!;
    const row = csv.find((l) => l[0] === '20')!;
    const want = at(20)!;
    const crank = Math.atan2(want.B[1], want.B[0]) / RAD - 90;
    const x = (name: string): number => Number(row[head.findIndex((q) => q.startsWith(name))]);
    expect([Math.abs(x('Crank') - crank) < 1e-3, Math.abs(x('P1 X') - want.C[0]) < 1e-4, csv.some((l) => l.join(',').includes('걸리지 않습니다'))]).toEqual([true, true, true]);
    const [poses, parts, answers] = await readXlsx(await bytes(by('-linkage.xlsx').text as Blob));
    const pdf = readPdf(by('-linkage.pdf').text as never).pages.flatMap((p) => p.marks.filter(isText).map((q) => q.text)).join(' ');
    expect([poses!.rows.length > 20, parts!.rows.length, answers!.rows.slice(1, 4).map((r) => r[1])]).toEqual([true, 5, ['핀으로 돎', '핀으로 돎', '핀으로 돎']]);
    expect(pdf).toContain('no collision up to');
  });

  it('네 언어의 화면에 한국어가 남지 않고, 고른 이음은 파일을 다시 열면 남아 있으며, 이음 없이 보기로 돌아간다', async () => {
    const left = ['en', 'de', 'ja', 'zh-CN'].flatMap((l) => [...pane().querySelectorAll('span, p, h3, h4, b, button, summary, legend, option, figcaption')].filter((e) => !e.children.length).map(text).filter((s) => /[가-힣]/.test(s)).map((s) => translate(s, l)).filter((s) => /[가-힣]/.test(s)).map((s) => `${l} ${s}`));
    expect(left).toEqual([]);
    shut();
    await open();
    const back = [ties().filter((x) => /\[핀으로 돎\]$/.test(x)).length, says().length];
    // 이름이 달라진 부품의 이음은 돌아오지 않고 몇 개인지 센다
    const nameOf = (p: string): string => placeName(d, p);
    const other = keptLink('four.step', (p) => (/Link/.test(nameOf(p)) ? '다른 이름' : nameOf(p)))!;
    button('이음 없이 보기').click();
    await vi.waitFor(() => expect(panel.querySelector('.move-say')).toBeTruthy());
    expect([back, [other.ties.length, other.lost], panel.querySelector('.links'), !!button('이어 움직이기'), d.links]).toEqual([[3, 1], [1, 2], null, true, undefined]);
  });
});
