// @vitest-environment jsdom
/** 621차: 이어 움직이기의 걸리는 데(linkview.ts · linkpaper.ts) — 이음이 정해지면 찾아 한 줄씩 보이기, 걸리는 자세를 지난 막대와 겹친 부품, 이음에 들지 않은 부품을 붙이기, 멈추면 거기까지, 숨긴 것, CSV · 엑셀 · PDF, 네 언어. 셈의 답은 tests/linksweep621.test.ts */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { translate } from '../../site/i18n.mjs';
import { DEFAULT_DISPLAY, Fmt } from '../../src/app/display';
import type { StepDoc } from '../../src/app/doc';
import type { FindHost } from '../../src/app/findgroup';
import '../../src/app/linkpaper';
import '../../src/app/linkview';
import { moveTool } from '../../src/app/movetool';
import '../../src/app/moveview';
import type { MoveHost } from '../../src/app/moveview';
import type { PanelHost } from '../../src/app/panel';
import { readXlsx } from '../../src/app/xlsx';
import { type At, fourBar, meetOf, peg, readLinks, spun } from '../linkcheck';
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
const RAD = Math.PI / 180;
/** 크랭크(O–B)를 끈다. 링크(반폭 6)의 길에 선 Ø6 기둥과, 크랭크의 옆면(x = 6)에 꼭 맞닿은 Ø4 볼트 */
const [B, C, D]: [At, At, At] = [[0, 30], [90, 60], [80, 0]];
const STOP: At = [45, 30];
/** 그만큼 돌렸을 때 기둥의 가운데에서 링크의 가운데 선까지 */
const away = (deg: number): number => {
  const b = spun(B, deg * RAD);
  const c = meetOf(b, Math.hypot(90, 30), D, Math.hypot(10, 60), 1)!;
  const l = Math.hypot(c[0] - b[0], c[1] - b[1]);
  return ((STOP[0] - b[0]) * (c[1] - b[1]) - (STOP[1] - b[1]) * (c[0] - b[0])) / l;
};

describe('621차 이어 움직이기의 걸리는 데', () => {
  let d: StepDoc;
  let host: MoveHost;
  let panel: HTMLElement;
  /** 켜면 워커의 마지막 답을 다 보지 못한 것으로 바꿔 보낸다 */
  let hold = false;
  const saved: File[] = [];
  const hidden = new Set<string>();
  const painted: Map<string, unknown>[] = [];
  const button = (label: string): HTMLButtonElement => [...panel.querySelectorAll('button')].find((x) => text(x) === label)!;
  const pane = (): HTMLElement => panel.querySelector('.links')!;
  const bumps = (): HTMLElement => panel.querySelector('.link-bumps')!;
  const says = (): string[] => [...bumps().querySelectorAll('.move-say')].map(text);
  const rows = (): string[] => [...bumps().querySelectorAll('[role=listitem]')].map((x) => text(x.querySelector('.link-btn')));
  const done = (): Promise<void> => vi.waitFor(() => expect(text(bumps())).toContain('걸리는 데 다시 찾기'), { timeout: 10_000 });
  const tick = (pick: RegExp): void => [...pane().querySelectorAll<HTMLInputElement>('.link-tie input')].find((x) => pick.test(text(x.closest('label'))))!.click();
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
  const tinted = (): string[] => [...((d.move as unknown as { looks(x: object): { tint?: Map<string, unknown> } }).looks({}).tint ?? new Map()).keys()].map((id) => plain(d.scene.meshes.find((m) => m.id === id)!.name!)).sort();
  /** 기둥에 닿는 각: 가운데 선까지의 거리가 반폭 6 + 반지름 3 */
  let want = 0;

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
          scope.postMessage = (r) => {
            const x = r as { type: string; done: boolean; answer: { seen: number } };
            if (!this.stopped) this.onmessage?.({ data: hold && x.type === 'linked' ? { ...x, done: false, answer: { ...x.answer, seen: 3 } } : r });
          };
          scope.onmessage?.({ data: m });
        });
      }
      terminate(): void {
        this.stopped = true;
      }
    });
    d = { ...readLinks([...fourBar(B, C, D), peg('Stop', STOP, 4, 8), peg('Bolt', [8, 15], 0, 4, 2)]), name: 'bump.step' } as StepDoc;
    Object.assign(d, { vis: { on: (id: string) => !hidden.has(id) } });
    const viewer = {
      getCamera: () => ({ yaw: 0, pitch: 0, distance: 100, target: [0, 0, 0], fovY: 0.6, projection: 'perspective', near: 1, far: 1000 }), setCamera: () => {}, canvas: { clientWidth: 800, clientHeight: 600 }, flyTo: () => Promise.resolve(),
      project: () => ({ onScreen: true }), setMesh: () => {}, removeMesh: () => {}, setItemLooks: () => {},
    };
    host = {
      fmt: new Fmt('mm', DEFAULT_DISPLAY, 'ko-KR'), viewer, paint: (x: { ranges?: Map<string, unknown> }) => void (x.ranges && painted.push(x.ranges)), say: () => {}, saveDxf: (x: File) => Promise.resolve(void saved.push(x)), fail: () => () => undefined,
    } as unknown as MoveHost;
    panel = document.body.appendChild(document.createElement('div'));
    const [tools, tree] = [document.createElement('div'), document.createElement('section')];
    tree.className = 'prop-group';
    tree.append(tools);
    panel.append(tree);
    d.items = { ids: [d.scene.meshes.find((m) => plain(m.name!) === 'Crank')!.id], label: '' } as never;
    moveTool(d, host as PanelHost, tools);
    button('움직여 보기').click();
    const axis = await vi.waitFor(() => {
      const o = [...panel.querySelectorAll<HTMLOptionElement>('.move option')].find((x) => /Ø6/.test(text(x)) && /Pin O|Base/.test(text(x)));
      expect(o).toBeTruthy();
      return o!;
    }, { timeout: 10_000 });
    choose('도는 축', axis.value);
    choose('처음', '-40');
    choose('끝', '40');
    (await vi.waitFor(() => {
      const x = button('이어 움직이기');
      expect(x).toBeTruthy();
      return x;
    }, { timeout: 10_000 })).click();
    await vi.waitFor(() => expect(panel.querySelectorAll('.link-tie').length).toBe(4), { timeout: 10_000 });
    tick(/Crank.*Link|Link.*Crank/);
    tick(/Arm.*Link|Link.*Arm/);
    tick(/Arm.*Base|Base.*Arm/);
    if (!pane().querySelector('fieldset input:checked')) [...pane().querySelectorAll('fieldset label')].find((x) => text(x) === 'Base')!.querySelector('input')!.click();
    await done();
    let [lo, hi] = [0, -40];
    for (let i = 0; i < 60; i++) {
      const m = (lo + hi) / 2;
      if (Math.abs(away(m)) > 9) lo = m;
      else hi = m;
    }
    want = lo;
  });
  afterAll(() => {
    (d.move as { close(): void } | undefined)?.close();
    panel.remove();
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it('이음이 정해지면 어느 쪽에서 무엇이 처음 걸리는지와 그다음 것을 줄마다 보이고, 줄을 누르면 그 자세로 가서 닿은 두 면을 강조한다', async () => {
    const at = `${Number(want.toFixed(2))}°`;
    // 볼트는 이음에 들지 않아(기둥 · 끄는 축의 핀도) 제자리에 있다: 크랭크가 그쪽으로는 처음부터 움직이지 못한다
    expect([says(), rows(), text(bumps()).includes('이음에 들지 않은 바디 3개는 제자리에 있는 것으로 보았습니다.')]).toEqual([
      ['앞쪽 40°까지 걸리지 않습니다', '뒤쪽 0°에서 걸립니다 · Crank ↔ Bolt', '부딪히지 않고 움직이는 데: 0° ~ 40°'], ['0° Crank ↔ Bolt', `${at} Link ↔ Stop`], true,
    ]);
    const row = [...bumps().querySelectorAll<HTMLButtonElement>('.link-btn')].find((x) => /Stop/.test(text(x)))!;
    row.click();
    const now = Number(panel.querySelector<HTMLInputElement>('.move-num input')!.value);
    expect([Math.abs(now - want) < 1e-3, painted.at(-1)!.size, row.getAttribute('aria-current'), panel.querySelector<HTMLElement>('.move-past')!.hidden, panel.querySelector<HTMLElement>('.move-track')!.hidden]).toEqual([true, 2, 'true', false, false]);
    go('-38');
    await vi.waitFor(() => expect(tinted()).toEqual(['Bolt', 'Crank', 'Link', 'Stop']), { timeout: 10_000 });
    go('10');
    expect([tinted(), panel.querySelector<HTMLElement>('.move-past')!.hidden]).toEqual([[], true]);
  });

  it('이음에 들지 않은 부품을 그 줄에서 붙이면 함께 움직여 걸리지 않고, CSV · 엑셀 · PDF에 걸리는 부품과 자세를 적는다', async () => {
    const join = button('이 둘을 붙여 함께 움직이기');
    join.focus();
    join.click();
    await done();
    // 찾는 동안 없어진 단추 대신, 끝나면 다시 찾는 단추로
    expect(text(document.activeElement)).toBe('걸리는 데 다시 찾기');
    const at = `${Number(want.toFixed(2))}°`;
    expect([says(), rows()]).toEqual([['앞쪽 40°까지 걸리지 않습니다', `뒤쪽 ${at}에서 걸립니다 · Link ↔ Stop`, `부딪히지 않고 움직이는 데: ${at} ~ 40°`], [`${at} Link ↔ Stop`]]);
    for (const k of ['CSV로', '엑셀로', 'PDF로']) button(`이어 움직이기 ${k} 저장`).click();
    await vi.waitFor(() => expect(saved.length).toBe(3), { timeout: 10_000 });
    const by = (tail: string): File => saved.find((x) => x.tail === tail)!;
    const csv = (by('-linkage.csv').text as string).split('\r\n');
    const row = csv.find((l) => l.includes('Link') && l.includes('Stop') && /^-/.test(l))!.split(',');
    const book = await readXlsx(await bytes(by('-linkage.xlsx').text as Blob));
    const pdf = readPdf(by('-linkage.pdf').text as never).pages.flatMap((p) => p.marks.filter(isText).map((q) => q.text)).join(' ');
    expect([Math.abs(Number(row[0]) - want) < 1e-3, csv.some((l) => l.includes(`${at}에서 걸립니다`)), book.length, book[2]!.rows[1]!.slice(1, 3).map((v) => plain(String(v))), /Backward: collides at/.test(pdf), pdf.includes('were not checked')]).toEqual([true, true, 4, ['Link', 'Stop'], true, false]);
  });

  it('다 보기 전에 멈추면 몇 쌍까지 보았는지 말하고, 숨긴 것은 보지 않았다고 한다. 네 언어에 한국어가 남지 않는다', async () => {
    hold = true;
    button('걸리는 데 다시 찾기').click();
    await vi.waitFor(() => expect(button('멈추기')).toBeTruthy(), { timeout: 10_000 });
    const busy = text(bumps()).includes('걸리는 데를 찾는 중…');
    button('멈추기').click();
    hold = false;
    const cut = [says(), /부품 [\d,]+쌍 가운데 3쌍까지만 보았습니다/.test(text(bumps()))];
    const left = ['en', 'de', 'ja', 'zh-CN'].flatMap((l) => [...panel.querySelectorAll('.links span, .links p, .links h4, .links b, .links button, .move-past b')].filter((e) => !e.children.length).map(text).filter((s) => /[가-힣]/.test(s)).map((s) => translate(s, l)).filter((s) => /[가-힣]/.test(s)).map((s) => `${l} ${s}`));
    hidden.add(d.scene.meshes.find((m) => plain(m.name!) === 'Stop')!.id);
    button('걸리는 데 다시 찾기').click();
    await done();
    // 걸린 것이 있는 쪽만 말한다: 보지 않은 쪽을 걸리지 않는다고 하지 않는다
    expect([busy, cut, left, says(), text(bumps()).includes('숨긴 바디 1개는 보지 않았습니다.')]).toEqual([true, [[`뒤쪽 ${Number(want.toFixed(2))}°에서 걸립니다 · Link ↔ Stop`], true], [], ['앞쪽 40°까지 걸리지 않습니다', '뒤쪽 -40°까지 걸리지 않습니다'], true]);
  });
});
