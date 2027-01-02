// @vitest-environment jsdom
/**
 * 627차: 호스와 케이블의 「움직일 때」(hosemoveview.ts) — 움직여 보기에서 고른 움직임을 읽어 모자라는 길이와 자세를 말하기, 비운 값, 모르는 부품을 묻기, 막대를 끌 때 따라가는 줄, 저장한 파일, 다시 열었을 때, 네 언어. 셈은 실제 워커의 코드이고 움직여 보기도 실제의 것이다
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { translate } from '../../site/i18n.mjs';
import { DEFAULT_DISPLAY, Fmt, setScreenLanguage } from '../../src/app/display';
import type { StepDoc } from '../../src/app/doc';
import { hoseTool } from '../../src/app/hosetool';
import type { HoseHost } from '../../src/app/hoseview';
import '../../src/app/hosepaper';
import { moveTool } from '../../src/app/movetool';
import '../../src/app/moveview';
import type { PanelHost } from '../../src/app/panel';
import { readCsv, readXlsx } from '../../src/app/xlsx';
import { Kit, plate, through } from '../fitcheck';
import { isText, readPdf } from '../pdfread';

type Handler = ((e: unknown) => void) | null;
const inner: { onmessage: Handler; postMessage: (m: unknown) => void } = { onmessage: null, postMessage: () => {} };
const live = new Set<Direct>();
/** 호스의 워커는 실제 코드, 움직여 보기의 것은 답하지 않는다(걸리는 데는 여기서 보지 않는다) */
class Direct {
  onmessage: Handler = null;
  constructor(_: URL, readonly o: { name: string }) {
    live.add(this);
  }
  postMessage(m: unknown): void {
    if (!this.o.name.startsWith('opencad-step-hose')) return;
    const sent = structuredClone(m);
    setTimeout(() => {
      if (!live.has(this)) return;
      inner.postMessage = (r) => this.onmessage?.({ data: structuredClone(r) });
      inner.onmessage?.({ data: sent });
    });
  }
  terminate(): void {
    live.delete(this);
  }
}
const text = (el: Element | null | undefined): string => (el?.textContent ?? '').replace(/[\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim();
type File = Parameters<NonNullable<HoseHost['saveDxf']>>[0];

describe('627차 움직일 때의 호스와 케이블', () => {
  let d: StepDoc;
  let host: PanelHost & HoseHost;
  const panel = document.createElement('div');
  const saved: File[] = [];
  const meshes = new Map<string, { positions: Float32Array; origin: number[] }>();
  const words = new Set<string>();
  const view = (): HTMLElement => panel.querySelector<HTMLElement>('[data-hose]')!;
  const pane = (): HTMLElement => view().querySelector<HTMLElement>('.hose-ride')!;
  const button = (label: string): HTMLButtonElement => [...panel.querySelectorAll('button')].find((b) => text(b) === label || b.getAttribute('aria-label') === label)!;
  const listed = (name: string): string[] => [...pane().querySelectorAll(`[aria-label="${name}"] > [role=listitem]`)].map(text);
  const said = (): string => text(pane().querySelector('.move-say'));
  const hints = (): string[] => [...pane().querySelectorAll('.hint')].map(text);
  const hear = (): void => {
    for (const e of view().querySelectorAll('*')) for (const s of [e.getAttribute('aria-label') ?? '', e.getAttribute('title') ?? '', ...[...e.childNodes].filter((q) => q.nodeType === 3).map((q) => q.nodeValue!)]) if (/[가-힣]/.test(s)) words.add(s.trim());
  };
  const type = (label: string, v: string, at: HTMLElement = view()): void => {
    const el = [...at.querySelectorAll('.fit-field')].find((q) => text(q).startsWith(label))!.querySelector('input')!;
    el.value = v;
    el.dispatchEvent(new Event('change'));
    hear();
  };
  /** 부품 i의 윗면(z가 위)을 그 점에서 고른 것으로 */
  const pick = (i: number, point: [number, number, number], kind = 'plane'): void => {
    const m = d.scene.meshes[i]!;
    const t = d.faces!.tables[d.faces!.tableOf.get(m.id)!]!;
    const face = [...t.kinds].findIndex((k, f) => d.faces!.kinds[k] === kind && (kind !== 'plane' || t.params[f * 8 + 4]! > 0.5));
    d.faceSel = [{ face: { meshId: m.id, face, kind }, pick: { point } }] as unknown as StepDoc['faceSel'];
  };
  const settle = async (): Promise<void> => {
    await vi.waitFor(() => expect(view().textContent).not.toContain('계산 중…'), { timeout: 10_000, interval: 5 });
    hear();
  };
  const open = async (): Promise<void> => {
    button('호스와 케이블').click();
    await vi.waitFor(() => expect(view()).toBeTruthy());
    await settle();
  };
  const swing = (v: string): void => {
    const x = panel.querySelector<HTMLInputElement>('.move-num input')!;
    x.value = v;
    x.dispatchEvent(new Event('change'));
  };

  beforeAll(async () => {
    localStorage.clear();
    vi.stubGlobal('self', inner);
    await import('../../src/worker/hose.worker');
    vi.unstubAllGlobals();
    vi.stubGlobal('Worker', Direct);
    // 두께 10인 판 둘. Arm은 Base의 구멍 축(0, 0)으로 돈다
    const k = new Kit().add('Base', plate([80, 80, 10], [0, 0, through(6, 10)])).add('Arm', plate([80, 80, 10], [0, 0, through(6, 10)]), [150, 0, 0]);
    d = { ...k.load(), name: 'arm.step', density: null, props: { state: 'done', pending: new Set() }, explode: 0, faceSel: [], vis: { on: () => true } } as unknown as StepDoc;
    const viewer = {
      getCamera: () => ({ yaw: 0, pitch: 0, distance: 100, target: [0, 0, 0], fovY: 0.6, projection: 'perspective', near: 1, far: 1000 }), setCamera: () => {}, canvas: { clientWidth: 800, clientHeight: 600 }, flyTo: vi.fn(), project: () => ({ onScreen: true }),
      setMesh: (m: { id: string; positions: Float32Array; origin: number[] }) => void meshes.set(m.id, m), removeMesh: (id: string) => void meshes.delete(id), setItemLooks: () => {}, renderImage: () => { throw new Error('그리지 못함'); }, setGridVisible: () => {}, setTheme: () => {},
    };
    host = {
      fmt: new Fmt('mm', DEFAULT_DISPLAY, 'ko-KR'), isVisible: () => true, viewer, saveDxf: (x: File) => Promise.resolve(void saved.push(x)), fail: () => () => undefined, say: () => {}, toast: () => {}, paint: () => {}, applyLooks: () => {},
      drawMarks: () => void d.hose?.marks(viewer as never),
    } as unknown as PanelHost & HoseHost;
    const tools = document.createElement('div');
    const tree = document.createElement('section');
    tree.className = 'prop-group';
    tree.append(tools);
    panel.className = 'panel-body';
    panel.append(tree);
    document.body.append(panel);
    moveTool(d, host, tools);
    hoseTool(d, host, tools);
    await open();
  });
  afterAll(() => {
    panel.remove();
    vi.unstubAllGlobals();
  });

  it('움직여 보기를 열지 않았으면 그것부터 고르라고 하고, 고르면 그 축과 범위로 모자라는 구간과 자세를 말한다', async () => {
    const seen: unknown[] = [hints()[0]!.startsWith('부품이 움직일 때 줄이 모자라거나')];
    // Base 위의 (0, 30)에서 Arm 위의 (150, 30)으로: Arm이 90° 돌면 (-30, 150)이라 곧은 거리는 처음 150, 끝 √(30² + 120²)
    pick(0, [0, 30, 10]);
    button('고른 면을 첫 끝으로').click();
    pick(1, [150, 30, 10]);
    button('고른 면을 뒤 끝으로').click();
    d.items = { ids: [d.scene.meshes[1]!.id], label: '' } as never;
    d.face = { meshId: d.scene.meshes[0]!.id, axis: [0, 0, 1], origin: [0, 0, 0], center: [0, 0, 5] } as never;
    button('움직여 보기').click();
    await vi.waitFor(() => expect(text(pane())).toContain('0° ~ 90°'));
    await settle();
    // 아무 값도 넣지 않았다: 곧은 거리로만 보았다고 하고 괜찮다고 하지 않는다
    seen.push(said(), hints().filter((s) => /넣지 않아/.test(s)).length, listed('줄을 붙잡은 데'), listed('구간마다')[0]!.replace(/지금 자세.*/, ''));
    for (const [k, v] of [['바깥 지름', '10'], ['가장 작은 굽힘 반지름', '20'], ['첫 끝에 물리는 길이', '20'], ['뒤 끝에 물리는 길이', '15'], ['여유', '0']] as const) type(k, v);
    type('자른 길이', '220', pane());
    await settle();
    // 두 끝이 모두 위로 나가는 U자: 안쪽 20 = 가운데 25. 드는 길이 = 두 4분의 1 원 + 곧은 토막 = π·25 + (거리 − 50). 둔 길이 220 − 35 = 185
    seen.push(said(), listed('움직일 때 고칠 데'), listed('움직일 때 자를 길이'));
    const least = Math.PI * 25 + 150 - 50;
    expect([seen, least.toFixed(3)]).toEqual([[
      true,
      '움직일 때 본 것에서는 걸리는 데가 없지만, 답하지 못한 것이 있습니다', 2, ['첫 끝 · Base · 가만히 있음', '뒤 끝 · Arm 함께 움직임'.replace('Arm', 'Arm ·').replace('Arm · 함께', 'Arm · Arm 함께')],
      // 628차 꼬임: 줄이 굽은 평면은 atan2(120, −30) = 104.04° 돌고 팔은 90° 돈다. 첫 끝에서 104.04°, 뒤 끝에서 104.04 − 90 = 14.04°를 더해 118.07°
      '구간 1 · 첫 끝 → 뒤 끝—곧은 거리가 가장 먼 때 150 mm · 0°가장 많이 꼬이는 각 118.1° · 90°',
      '본 자세에서는 모자라는 구간이나, 둔 길이로 굽힘 반지름을 지킬 수 없는 구간이 없습니다', [], ['모자라지 않게 자를 길이213.54 mm여유까지 213.54 mm'],
    ], '178.540']);
  });

  it('범위를 넓히면 다시 셈해 가운데의 가장 먼 자세를 말하고, 누르면 그 자세로 가며 3D의 줄이 붉게 따라간다', async () => {
    const at = [...panel.querySelectorAll('.move .fit-field')].find((q) => text(q).startsWith('처음'))!.querySelector('input')!;
    at.value = '-90';
    at.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(text(pane())).toContain('-90° ~ 90°'));
    await settle();
    // -θ로 돌면 멀어진다: Arm의 점은 반지름 √(150² + 30²)의 원 위에 있고, (0, 30)에서 가장 먼 것은 축의 맞은편(아래) — 범위의 안쪽 끝이 아니라 -90° 쪽
    const r = Math.hypot(150, 30);
    const worst = Math.hypot(30 - 0, -150 - 30);
    const need = Math.PI * 25 + worst - 50;
    const bad = listed('움직일 때 고칠 데');
    const seen: unknown[] = [said(), bad.length, bad[0]!.includes(`${(Math.ceil((need - 185) * 1000) / 1000).toFixed(3).replace(/0+$/, '')} mm 모자랍니다`), bad[0]!.includes('-90°'), r > 150];
    pane().querySelector<HTMLButtonElement>('[aria-label="움직일 때 고칠 데"] .link-btn')!.click();
    seen.push(panel.querySelector<HTMLInputElement>('.move-num input')!.value, [...meshes.keys()].filter((k) => k.startsWith('hose')));
    // 그린 줄의 끝이 그 자세의 끝에: 상자로
    const m = meshes.get('hose-hit')!;
    let [lo, hi] = [Infinity, -Infinity];
    for (let i = 1; i < m.positions.length; i += 3) [lo, hi] = [Math.min(lo, m.positions[i]! + m.origin[1]!), Math.max(hi, m.positions[i]! + m.origin[1]!)];
    seen.push([Math.round(lo), Math.round(hi)]);
    swing('0');
    // 제자리로 오면 조립된 자리의 줄이다
    seen.push([...meshes.keys()].filter((k) => k.startsWith('hose')));
    expect(seen).toEqual(['움직일 때 고칠 데 1곳', 1, true, true, true, '-90', ['hose-hit'], [-155, 35], ['hose-ok']]);
  });

  it('붙은 부품을 모르면 묻고 답하지 않는다. 고르면 셈하고, 파일에 구간마다의 가장 나쁜 자세가 담긴다', async () => {
    const real = d.move!.carrier!.bind(d.move);
    // Arm이 이음에 들지 않은 것처럼
    d.move!.carrier = () => { const c = real(); return c && typeof c === 'object' ? { ...c, axis: 'Z', linkOf: (id: string) => (id === d.scene.meshes[1]!.id ? null : c.linkOf(id)), links: [{ mesh: d.scene.meshes[0]!.id, more: 0 }] } : c; };
    d.hose!.reposed();
    await settle();
    const seen: unknown[] = [text(pane().querySelector('.dlg-error')), listed('구간마다').length];
    const box = pane().querySelector('select')!;
    box.value = 'still';
    box.dispatchEvent(new Event('change'));
    await settle();
    seen.push(listed('구간마다')[0]!.includes('두 자리가 함께 움직여 달라지지 않음'), JSON.parse(localStorage.getItem('opencad-step.hose.arm.step')!).runs[0].to.rides);
    d.move!.carrier = real;
    d.hose!.reposed();
    await settle();
    for (const [label, n] of [['CSV로 저장', 1], ['엑셀로 저장', 2], ['그림과 표 PDF로 저장', 3]] as const) {
      [...view().querySelectorAll('button')].find((b) => text(b) === label)!.click();
      await vi.waitFor(() => expect(saved).toHaveLength(n), { timeout: 10_000 });
    }
    const csv = readCsv((saved[0]!.text as string).replace('\ufeff', ''));
    const sheetOf = async (x: File): Promise<Awaited<ReturnType<typeof readXlsx>>[number]> => (await readXlsx(await new Promise<Uint8Array>((ok) => { const f = new FileReader(); f.onload = () => ok(new Uint8Array(f.result as ArrayBuffer)); f.readAsArrayBuffer(x.text as Blob); })))[1]!;
    const sheet = await sheetOf(saved[1]!);
    const pdf = readPdf(saved[2]!.text as string).pages.flatMap((p) => p.marks.filter(isText).map((q) => q.text)).join(' ');
    seen.push(csv[0]!.slice(-2), csv[1]![csv[0]!.length - 1]!, sheet.name, sheet.rows[1]!.slice(0, 6).join(' | '), /! Problems to fix in motion: 1 .*In motion Motion Axis of the selected face · -90° ~ 90°.*! [^!]*-90° \(/.test(pdf), /보지 않았습니다\. *$/.test(pdf));
    setScreenLanguage('de');
    [...view().querySelectorAll('button')].find((b) => text(b) === 'CSV로 저장')!.click();
    await vi.waitFor(() => expect(saved).toHaveLength(4), { timeout: 10_000 });
    [...view().querySelectorAll('button')].find((b) => text(b) === '그림과 표 PDF로 저장')!.click();
    await vi.waitFor(() => expect(saved).toHaveLength(5), { timeout: 10_000 });
    setScreenLanguage('ko');
    const files = [saved[3]!.text as string, ...readPdf(saved[4]!.text as string).pages.flatMap((p) => p.marks.filter(isText).map((q) => q.text))];
    seen.push(files.filter((s) => /[가-힣]/.test(s)));
    // 굽힘 반지름을 지우면 곧은 거리밖에 모른다: 드는 길이도, 남는 길이도, 모자라지 않는다는 0도 적지 않는다
    type('가장 작은 굽힘 반지름', '');
    type('자른 길이', '400', pane());
    await settle();
    [...view().querySelectorAll('button')].find((b) => text(b) === '엑셀로 저장')!.click();
    await vi.waitFor(() => expect(saved).toHaveLength(6), { timeout: 10_000 });
    seen.push((await sheetOf(saved[5]!)).rows[1]!.slice(3, 9).join(' | '), [...pane().querySelectorAll('figcaption')].map(text)[0]);
    expect(seen).toEqual([
      '함께 움직이는 것을 고르지 않은 데가 있어 셈하지 않았습니다.', 0, true, 'still',
      ['움직일 때 모자라지 않게 자를 길이 (mm)', '움직일 때'], expect.stringMatching(/^움직일 때 고칠 데 1곳; 구간 1에서 줄이 .* 모자랍니다.* · -90° \(모자라는 자세 -90° ~ -[\d.]+°\)$/), '움직일 때', expect.stringMatching(/^줄 1 \| 1 \| 첫 끝 → 뒤 끝 \| 185 \| 211\.\d+ \| -90°$/), true, false, [],
      '365 |  |  |  |  | ', '두 자리의 곧은 거리(끊은 줄은 둔 길이) (mm)',
    ]);
  });

  it('움직여 보기를 닫으면 답을 거두고 셈하던 워커도 없다. 화면의 말이 네 언어에 모두 있다', async () => {
    d.move!.close();
    await settle();
    const left = ['en', 'de', 'ja', 'zh-CN'].flatMap((l) => [...words].filter((s) => /[가-힣]/.test(translate(s, l))).map((s) => `${l} ${s}`));
    expect([d.move, hints().length, listed('구간마다'), [...live].map((w) => w.o.name), words.size > 100, left]).toEqual([undefined, 1, [], ['opencad-step-hose'], true, []]);
  });
});
