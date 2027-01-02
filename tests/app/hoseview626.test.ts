// @vitest-environment jsdom
/**
 * 626차: 제품 탭의 「호스와 케이블」(hoseview.ts) — 고른 구멍을 두 끝으로, 비운 값을 말하기, 기둥에 닿는 것과 지나갈 데로 비키기, 숨긴 부품, 저장한 파일, 다시 열었을 때, 네 언어. 셈은 실제 워커의 코드다
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { translate } from '../../site/i18n.mjs';
import { DEFAULT_DISPLAY, Fmt, setScreenLanguage } from '../../src/app/display';
import type { StepDoc } from '../../src/app/doc';
import { hoseTool } from '../../src/app/hosetool';
import { readCsv } from '../../src/app/xlsx';
import type { HoseHost } from '../../src/app/hoseview';
import '../../src/app/hosepaper';
import type { PanelHost } from '../../src/app/panel';
import { Kit, plate, rod, through } from '../fitcheck';
import { isText, readPdf } from '../pdfread';

type Handler = ((e: unknown) => void) | null;
const inner: { onmessage: Handler; postMessage: (m: unknown) => void } = { onmessage: null, postMessage: () => {} };
let live = 0;
class Direct {
  onmessage: Handler = null;
  constructor() {
    live++;
  }
  postMessage(m: unknown): void {
    const sent = structuredClone(m);
    // 실제 워커처럼 나중에 답한다: 잇달아 고친 칸은 한 번에 묻는다
    setTimeout(() => {
      inner.postMessage = (r) => this.onmessage?.({ data: structuredClone(r) });
      inner.onmessage?.({ data: sent });
    });
  }
  terminate(): void {
    live--;
  }
}
const text = (el: Element | null | undefined): string => (el?.textContent ?? '').replace(/[\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim();
type File = Parameters<NonNullable<HoseHost['saveDxf']>>[0];

describe('626차 호스와 케이블의 묶음', () => {
  let d: StepDoc;
  let host: PanelHost & HoseHost;
  const panel = document.createElement('div');
  const hidden = new Set<string>();
  const saved: File[] = [];
  const meshes = new Map<string, unknown>();
  const words = new Set<string>();
  let marks: { label?: string }[] = [];
  const view = (): HTMLElement => panel.querySelector<HTMLElement>('[data-hose]')!;
  const button = (label: string): HTMLButtonElement => [...panel.querySelectorAll('button')].find((b) => text(b) === label || b.getAttribute('aria-label') === label)!;
  const type = (label: string, v: string): void => {
    const el = [...view().querySelectorAll('.fit-field')].find((q) => text(q).startsWith(label))?.querySelector('input') ?? view().querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
    el.value = v;
    el.dispatchEvent(new Event('change'));
    hear();
  };
  const listed = (name: string): string[] => [...view().querySelectorAll(`[aria-label="${name}"] > [role=listitem]`)].map(text);
  const said = (): string => text(view().querySelector('.move-say'));
  const wrong = (): string => text(view().querySelector('[role=alert]:not([hidden])'));
  /** 화면에 나온 말을 모은다 */
  const hear = (): void => {
    for (const e of view().querySelectorAll('*')) for (const s of [e.getAttribute('aria-label') ?? '', e.getAttribute('title') ?? '', ...[...e.childNodes].filter((q) => q.nodeType === 3).map((q) => q.nodeValue!)]) if (/[가-힣]/.test(s)) words.add(s.trim());
  };
  /** 부품 i의 원기둥 벽(없으면 윗면)을 그 점에서 고른 것으로 */
  const pick = (i: number, point: [number, number, number], kind = 'cylinder'): void => {
    const m = d.scene.meshes[i]!;
    const t = d.faces!.tables[d.faces!.tableOf.get(m.id)!]!;
    const face = [...t.kinds].findIndex((k, f) => d.faces!.kinds[k] === kind && (kind !== 'plane' || t.params[f * 8 + 4]! > 0.5));
    d.faceSel = [{ face: { meshId: m.id, face, kind }, pick: { point } }] as unknown as StepDoc['faceSel'];
  };
  /** 셈이 끝날 때까지 */
  const settle = async (): Promise<void> => {
    await vi.waitFor(() => expect(view().textContent).not.toContain('계산 중…'), { timeout: 10_000, interval: 5 });
    hear();
  };
  const open = async (): Promise<void> => {
    button('호스와 케이블').click();
    await vi.waitFor(() => expect(view()).toBeTruthy());
    await settle();
  };

  beforeAll(async () => {
    localStorage.clear();
    vi.stubGlobal('self', inner);
    await import('../../src/worker/hose.worker');
    vi.unstubAllGlobals();
    vi.stubGlobal('Worker', Direct);
    // 두께 10인 판 둘(가운데에 Ø12 구멍)이 300 떨어져 있고, 그 사이에 굵기 40인 기둥
    const k = new Kit().add('Left', plate([80, 80, 10], [0, 0, through(6, 10)])).add('Right', plate([80, 80, 10], [0, 0, through(6, 10)]), [300, 0, 0]).add('Post', rod(20, 400), [150, 0, -100]);
    d = { ...k.load(), name: 'asm.step', density: null, props: { state: 'done', pending: new Set() }, explode: 0, faceSel: [] } as unknown as StepDoc;
    const viewer = {
      getCamera: () => ({ yaw: 0, pitch: 0, distance: 100, target: [0, 0, 0], fovY: 0.6, projection: 'perspective', near: 1, far: 1000 }), canvas: { clientWidth: 800, clientHeight: 600 }, flyTo: vi.fn(), project: () => ({ onScreen: true }),
      setMesh: (m: { id: string }) => void meshes.set(m.id, m), removeMesh: (id: string) => void meshes.delete(id), setItemLooks: () => {}, renderImage: () => { throw new Error('그리지 못함'); }, setGridVisible: () => {}, setTheme: () => {},
    };
    host = {
      fmt: new Fmt('mm', DEFAULT_DISPLAY, 'ko-KR'), isVisible: (id: string) => !hidden.has(id), viewer, saveDxf: (x: File) => Promise.resolve(void saved.push(x)), fail: () => () => undefined, say: () => {}, toast: () => {},
      drawMarks: () => void (marks = (d.hose?.marks(viewer as never) ?? []) as typeof marks),
    } as unknown as PanelHost & HoseHost;
    const tools = document.createElement('div');
    const tree = document.createElement('section');
    tree.className = 'prop-group';
    tree.append(tools);
    panel.className = 'panel-body';
    panel.append(tree);
    document.body.append(panel);
    hoseTool(d, host, tools);
    await open();
  });
  afterAll(() => {
    panel.remove();
    vi.unstubAllGlobals();
  });

  it('고른 구멍의 누른 쪽 입이 끝이 되고, 비운 값마다 답하지 않은 것을 말한다', async () => {
    button('고른 면을 첫 끝으로').click();
    hear();
    const seen: unknown[] = [wrong().startsWith('3D에서 구멍이나 원통의 벽'), text(view().querySelector('[aria-label="첫 끝"] p'))];
    pick(0, [6, 0, 9]);
    button('고른 면을 첫 끝으로').click();
    pick(1, [306, 0, 2]);
    button('고른 면을 뒤 끝으로').click();
    hear();
    const low = text(view().querySelector('[aria-label="뒤 끝"] p'));
    button('뒤 끝 반대쪽으로').click();
    await settle();
    seen.push(text(view().querySelector('[aria-label="첫 끝"] p')), low.includes('300, 0, 0 · 나가는 쪽 0, 0, -1'), text(view().querySelector('[aria-label="뒤 끝"] p')).includes('300, 0, 10 · 나가는 쪽 0, 0, 1'), said(), [...view().querySelectorAll('.hint')].map(text).filter((s) => /넣지 않아|내려면/.test(s)).length, listed('줄의 답').map((s) => s.replace(/[\d.,]+/g, '#')));
    expect(seen).toEqual([true, '첫 끝 고르지 않음', '첫 끝 구멍 · Left · 0, 0, 10 · 나가는 쪽 0, 0, 1', true, true, '본 것에서는 걸리는 데가 없지만, 답하지 못한 것이 있습니다', 3, ['가운데 줄의 길이# mm', '가장 작은 반지름(가운데 줄)# mm구간 #']]);
  });

  it('지름과 둘 틈을 넣으면 기둥에 닿는 것을 말하고, 지나갈 데로 비키면 사라진다. 3D의 색도 나뉜다', async () => {
    type('바깥 지름', '10');
    await settle();
    const touch = [said(), listed('고칠 데'), [...meshes.keys()].sort()];
    type('둘 틈', '5');
    type('가장 작은 굽힘 반지름', '40');
    type('첫 끝에 물리는 길이', '20');
    type('뒤 끝에 물리는 길이', '15');
    type('여유', '2');
    pick(2, [150, 0, 300], 'plane');
    button('고른 면을 지나갈 데로').click();
    hear();
    type('지나갈 데 1 Y', '80');
    type('지나갈 데 1 Z', '120');
    await settle();
    const [cut, long] = listed('줄의 답').map((s) => Number(/[\d,.]+ mm/.exec(s)![0].replace(/[^\d.]/g, '')));
    expect([touch, said(), listed('고칠 데'), [...meshes.keys()], marks.map((m) => m.label?.replace(/[\u2066-\u2069]/g, '')), cut! >= (long! - 1e-3 + 35) * 1.02 && cut! < (long! + 35) * 1.02 + 2e-3, listed('줄')]).toEqual([
      ['고칠 데 1곳', [expect.stringMatching(/^닿습니다 · Post · 첫 끝에서 [\d.]+ mm$/)], ['hose-hit', 'hose-ok']],
      '넣은 값으로 본 것에서는 걸리는 데가 없습니다', [], ['hose-ok'], ['줄 1 Ø10'], true, [expect.stringMatching(/^줄 1줄 빼기자를 길이 [\d.]+ mm$/)],
    ]);
    // 급하게 굽으라고 하면 구간마다 모자란 만큼
    type('가장 작은 굽힘 반지름', '400');
    await settle();
    expect([listed('고칠 데').every((s) => /^구간 \d에서 굽힘 반지름이 [\d.]+ mm 모자랍니다: [\d.]+ mm · /.test(s)), meshes.has('hose-tight')]).toEqual([true, true]);
    type('가장 작은 굽힘 반지름', '40');
  });

  it('줄을 더하면 값을 이어받고 지름마다 더하며, 파일에 같은 값이 담긴다. 숨긴 부품은 보지 않았다고 한다', async () => {
    button('줄 더하기').click();
    hear();
    const field = (s: string): string => [...view().querySelectorAll('.fit-field')].find((q) => text(q).startsWith(s))!.querySelector('input')!.value;
    const fresh = [field('바깥 지름'), field('첫 끝에 물리는 길이'), text(view().querySelector('p.hint[role=status]'))];
    pick(0, [40, 30, 10], 'plane');
    button('고른 면을 첫 끝으로').click();
    pick(1, [340, 30, 10], 'plane');
    button('고른 면을 뒤 끝으로').click();
    type('줄의 이름', 'Hose <2>');
    type('개수', '3');
    for (const s of ['첫 끝에 물리는 길이', '뒤 끝에 물리는 길이']) type(s, '10');
    hidden.add(d.scene.meshes[2]!.id);
    button('다시 셈하기').click();
    await settle();
    const sums = listed('지름마다 자를 길이의 합');
    expect([fresh, sums.length, sums[0]!.startsWith('Ø10 ×4'), [...view().querySelectorAll('.hint')].map(text).includes('숨긴 바디 1개에 닿는지는 보지 않았습니다.')]).toEqual([['10', '', '두 끝을 고르면 셈합니다.'], 1, true, true]);
    for (const [label, n] of [['CSV로 저장', 1], ['엑셀로 저장', 2], ['그림과 표 PDF로 저장', 3]] as const) {
      button(label).click();
      await vi.waitFor(() => expect(saved).toHaveLength(n), { timeout: 10_000 });
    }
    const csv = readCsv((saved[0]!.text as string).replace('\ufeff', ''));
    const cuts = csv.slice(1, 3).map((r) => Number(r[3]));
    const total = Number(text(view().querySelector('[aria-label="지름마다 자를 길이의 합"] b')).replace(/[^\d.]/g, ''));
    const pages = readPdf(saved[2]!.text as string).pages.map((p) => p.marks.filter(isText).map((q) => q.text).join(' '));
    expect([saved.map((x) => x.tail), csv[1]!.slice(0, 3).join(), csv[2]!.slice(0, 3).join(), Math.abs(cuts[0]! + 3 * cuts[1]! - total) < 1e-6, ['Hose <2>', 'Left', String(cuts[0]), `1/${pages.length}`].filter((s) => !pages.join(' ').includes(s))]).toEqual([['-hoses.csv', '-hoses.xlsx', '-hoses.pdf'], '1,줄 1,1', '2,Hose <2>,3', true, []]);
    // 다른 언어로 저장하면 앱의 말이 한국어로 남지 않는다
    setScreenLanguage('de');
    button('CSV로 저장').click();
    await vi.waitFor(() => expect(saved).toHaveLength(4), { timeout: 10_000 });
    button('그림과 표 PDF로 저장').click();
    await vi.waitFor(() => expect(saved).toHaveLength(5), { timeout: 10_000 });
    setScreenLanguage('ko');
    const files = [saved[3]!.text as string, ...readPdf(saved[4]!.text as string).pages.flatMap((p) => p.marks.filter(isText).map((q) => q.text))];
    expect([files[0]!.includes('Zuschnittlänge'), files.filter((s) => /[가-힣]/.test(s))]).toEqual([true, []]);
  });

  it('닫으면 그린 것과 워커를 거두고, 다시 열면 같은 줄이 있다. 끝을 찾지 못하면 그렇게 말하고 답하지 않는다', async () => {
    const before = listed('줄');
    button('닫기').click();
    const closed = [d.hose, meshes.size, live, text(document.activeElement)];
    await open();
    const again = listed('줄');
    button('닫기').click();
    // 고친 파일: 오른쪽 판이 없어졌다
    const kept = JSON.parse(localStorage.getItem('opencad-step.hose.asm.step')!) as { runs: { to: { face: { mesh: string; name: string } } }[] };
    for (const r of kept.runs) Object.assign(r.to.face, { mesh: 'gone', name: 'Gone' });
    localStorage.setItem('opencad-step.hose.asm.step', JSON.stringify(kept));
    await open();
    hear();
    expect([closed, again, text(view().querySelector('.dlg-error[role=status]')), listed('줄').every((s) => s.includes('두 끝을 고르지 않음')), [...meshes.keys()]]).toEqual([[undefined, 0, 0, '호스와 케이블'], before, '줄 1 뒤 끝 · Hose <2> 뒤 끝 이 파일에서 그 면을 찾지 못했습니다. 다시 고르십시오.', true, []]);
    button('줄 2 빼기').click();
    button('줄 1 빼기').click();
    button('닫기').click();
    expect(JSON.parse(localStorage.getItem('opencad-step.hose.asm.step')!)).toEqual({ v: 1, runs: [] });
  });

  it('화면의 말이 네 언어에 모두 있다', () => {
    const left = ['en', 'de', 'ja', 'zh-CN'].flatMap((l) => [...words].filter((s) => /[가-힣]/.test(translate(s, l))).map((s) => `${l} ${s}`));
    expect([words.size > 90, left]).toEqual([true, []]);
  });
});
