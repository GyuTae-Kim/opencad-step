// @vitest-environment jsdom
/**
 * 602차: 제품 탭의 벤딩 표(bendview.ts)와 저장하는 파일(bendpaper.ts) — 같은 벤딩끼리 묶은 줄, 줄을 누르면 그 관만 보이고 3D의 번호와 두 표, 넣은 값만 쓰는 자를 길이, PDF · 엑셀 · CSV · DXF.
 * 워커는 실제 코드를 구조화 복제로 부른다(실제 CAD 파일 아님)
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { centerLegs, viewOf } from '../../src/app/bendpaper';
import { planOf, type Tube, type V3 } from '../../src/app/bendtable';
import { bendView } from '../../src/app/bendview';
import { DEFAULT_DISPLAY, Fmt } from '../../src/app/display';
import type { StepDoc } from '../../src/app/doc';
import { outlineDxf } from '../../src/app/dxf';
import type { FitsHost } from '../../src/app/fitsview';
import type { PanelHost } from '../../src/app/panel';
import { Kit, plate } from '../fitcheck';
import { isText, readPdf } from '../pdfread';
import { installWorkers } from '../setcheck';
import { tube, type TubeSpec } from '../tubetext';

const text = (el: Element | null | undefined): string => (el?.textContent ?? '').replace(/[\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim();
type File = Parameters<FitsHost['saveDxf']>[0];
const b = (angle: number, r: number, roll = 0): TubeSpec['bends'][number] => ({ angle, r, roll });

describe('602차 벤딩 표의 묶음', () => {
  let d: StepDoc;
  let host: PanelHost & FitsHost;
  let panel: HTMLElement;
  const saved: File[] = [];
  const done: string[] = [];
  const group = (): HTMLElement | undefined => [...panel.querySelectorAll<HTMLElement>('.prop-group')].find((s) => text(s.querySelector('h2')) === '벤딩 표');
  const button = (label: string): HTMLButtonElement => [...panel.querySelectorAll('button')].find((x) => text(x) === label)!;
  const items = (): HTMLElement[] => [...group()!.querySelectorAll<HTMLElement>('[role=listitem]')];
  const row = (r: HTMLElement): string => `${text(r.querySelector('button'))} | ${text(r.querySelector('.chip'))} | ${text(r.querySelector('.vol-line'))}`;
  const tables = (): string[][] => [...group()!.querySelectorAll('table')].map((t) => [...t.querySelectorAll('tbody tr')].map((r) => [...r.children].map(text).join(' ')));
  const check = (label: string): HTMLInputElement => [...group()!.querySelectorAll('label.check')].find((l) => text(l).startsWith(label))!.querySelector('input')!;
  const put = (label: string, v: string): void => {
    const input = [...group()!.querySelectorAll('.fit-field')].find((q) => text(q).startsWith(label))!.querySelector('input')!;
    input.value = v;
    input.dispatchEvent(new Event('change'));
  };
  const save = async (label: string): Promise<File> => {
    saved.length = 0;
    button(label).click();
    await vi.waitFor(() => expect(saved).toHaveLength(1));
    return saved[0]!;
  };

  beforeAll(async () => {
    await installWorkers();
    const k = new Kit();
    const pipe = k.part('Pipe', (w) => tube(w, { d: 20, wall: 2, straights: [50, 30, 90], bends: [b(90, 40), b(60, 40, 90)] }));
    const post = k.part('Post', (w) => tube(w, { d: 25, wall: 2, straights: [300], bends: [], tilt: [0, 30] }));
    k.put(pipe).put(pipe, [0, 0, 200], [0, 0, -1]).put(post, [0, 300, 0]).put(k.part('Plate', plate([400, 300, 6])), [0, 0, -60]);
    d = { ...k.load(), name: 'frame.step', density: null, props: { state: 'done' }, explode: 0, items: null } as unknown as StepDoc;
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
      isolateSelection: () => (done.push('이것만'), true),
      viewer: { getCamera: () => ({ ...cam }), canvas: { clientWidth: 800, clientHeight: 600 }, flyTo: () => void done.push('감'), itemLook: () => undefined, project: () => ({ onScreen: true }) },
      measured: () => Promise.resolve(true),
      saveDxf: (x: File) => Promise.resolve(void saved.push(x)),
      drawMarks: () => void done.push('번호'),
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
    bendView(d, host, tools);
    button('벤딩 표').click();
    await vi.waitFor(() => expect(group()?.querySelector('[role=listitem], [role=alert]')).toBeTruthy());
  });
  afterAll(() => {
    panel.remove();
    vi.unstubAllGlobals();
  });

  it('같은 벤딩은 한 줄에 모으고, 줄을 누르면 그 관만 보이며 두 표와 3D의 번호가 나온다. 뒤에서 읽거나 첫 끝에서 재고, 넣은 값만 자를 길이에 쓴다', () => {
    expect(items().map(row)).toEqual([
      '1 Pipe | ×2 | 관 Ø20 × 2 · 굽힘 2곳 · 온 길이 274.72 mm · 자를 길이 274.72 mm',
      '2 Post | ×1 | 관 Ø25 × 2 · 온 길이 300 mm · 자를 길이 307.217 mm · 비스듬히 자른 끝: 0° · 30°',
    ]);
    expect([...group()!.querySelectorAll('.hint')].map(text).filter((s) => /개/.test(s))).toEqual(['굽힌 관과 봉 2개 · 곧은 관 1개', '누른 때 보이던 바디 4개에서 찾았습니다.', '관이나 봉으로 보지 않은 바디 1개: 판금 전개도로 펴는 판 1']);
    items()[0]!.querySelector('button')!.click();
    expect(done).toEqual([expect.stringMatching(/^면 0:/), '이것만', '감', '번호']);
    expect(tables()).toEqual([
      ['1 50 — 90 40', '2 30 90 60 40', '뒤 끝 90   '],
      ['첫 끝 0 0 0', '1 90 0 0', '2 90 93.094 0', '뒤 끝 90 149.641 97.942'],
    ]);
    const marks = d.bend!.marks(host.viewer!);
    expect([d.bend!.tagged, marks.filter((m) => m.kind === 'point').map((m) => m.label), marks.filter((m) => m.kind === 'distance').length]).toEqual([true, ['첫 끝', '1', '2', '뒤 끝'], 3]);
    check('뒤 끝에서부터 읽기').click();
    check('XYZ를 첫 끝에서').click();
    expect(tables()).toEqual([
      ['1 90 — 60 40', '2 30 90 90 40', '뒤 끝 50   '],
      ['첫 끝 0 0 0', '1 113.094 0 0', '2 159.641 80.622 0', '뒤 끝 159.641 80.622 90'],
    ]);
    // 같은 줄을 다시 누르면 다음 자리로
    items()[0]!.querySelector('button')!.click();
    expect(text(items()[0]!.querySelector('.chip'))).toBe('2 / 2');
    put('굽은 데가 늘어나는 만큼', '5');
    put('스프링백', '2');
    put('척이 무는 길이', '40');
    expect([row(items()[0]!), items().map((r) => r.classList.contains('fit-off')), tables()[0]]).toEqual([expect.stringMatching(/자를 길이 269\.484 mm · 척이 무는 길이보다 짧은 곧은 데 1곳$/), [true, false], ['1 90 — 60 61.2 40', '2 30 90 90 91.8 40', '뒤 끝 50    ']]);
    // 받지 않는 값은 까닭을 말하고 앞의 것을 그대로 쓴다
    put('스프링백', '100');
    expect([text(group()!.querySelector('[role=alert]')), tables()[0]![0]]).toEqual(['0부터 100보다 작은 수까지입니다. 비우면 셈하지 않습니다.', '1 90 — 60 61.2 40']);
    check('3D에 꺾인 점의 번호 보이기').click();
    expect([d.bend!.tagged, d.bend!.marks(host.viewer!)]).toEqual([false, []]);
  });

  it('CSV · 엑셀은 점마다 한 줄, PDF에는 그림의 번호와 표, DXF는 이름마다 하나씩 ZIP에', async () => {
    const csv = String((await save('벤딩 표 CSV로 저장')).text).replace(/^\ufeff/, '').trim().split('\r\n');
    expect([csv.length, csv[0], csv[2]]).toEqual([1 + 4 + 2, '번호,이름,개수,바깥 치수와 두께,점,보냄 (mm),돌림 (°),굽힘 각 (°),스프링백까지 (°),반지름 (mm),X (mm),Y (mm),Z (mm),온 길이 (mm),자를 길이 (mm),비고', '1,Pipe,2,관 Ø20 × 2,1,90,,60,61.2,40,113.094,0,0,,,']);
    const x = await save('벤딩 표 엑셀로 저장');
    expect([x.tail, x.notes, (x.text as Blob).size > 3000]).toEqual(['-bending.xlsx', ['벤딩 표와 절단 목록을 엑셀 파일로 저장했습니다: 벤딩 2개.'], true]);
    const pdf = await save('벤딩 표 PDF로 저장');
    const said = readPdf(String(pdf.text)).pages.flatMap((p) => p.marks.filter(isText).map((t) => t.text));
    expect([said.filter((s) => s === '2').length >= 2, said.includes('307.217'), said.some((s) => s.includes('Pipe'))]).toEqual([true, true, true]);
    const zip = await save('가운데 선 DXF로 저장');
    expect([zip.tail, zip.notes[0]]).toEqual(['-centerline.zip', '가운데 선 2개를 DXF로 저장해 ZIP 하나에 담았습니다.']);
  });

  it('공간의 호는 DXF의 임의 축 좌표로 적혀, 되읽으면 앞뒤의 선과 끝이 맞는다. 그림은 꺾인 점이 겹치지 않는 쪽에서 본다', () => {
    const t: Tube = { section: { kind: 'round', d: 10, wall: null }, p: [3, -2, 7], d: [0.6, 0, 0.8], straights: [20, 12, 30], bends: [{ angle: 1.2, r: 15, axis: [0, 1, 0] }, { angle: 2.1, r: 15, axis: [0.8, 0, -0.6] }], ends: [0, 1].map(() => ({ tilt: 0, more: 0, shaped: false })) as Tube['ends'], cut: false };
    const plan = planOf(t);
    const dxf = outlineDxf({ loops: [], size: [1, 1], space: centerLegs({ tube: t, plan }) }, 'mm');
    const pairs = dxf.split('\r\n');
    const list: { type: string; v: Map<number, number>; layer: string }[] = [];
    for (let i = pairs.indexOf('ENTITIES') + 1; pairs[i + 1] !== 'ENDSEC'; i += 2) {
      const [code, value] = [Number(pairs[i]), pairs[i + 1]!];
      if (code === 0) list.push({ type: value, v: new Map(), layer: '' });
      else if (code === 8) list[list.length - 1]!.layer = value;
      else list[list.length - 1]!.v.set(code, Number(value));
    }
    const ends = list.filter((e) => e.layer === 'CENTERLINE').map(({ type, v }): [V3, V3] => {
      const at = (c: number): V3 => [v.get(c)!, v.get(c + 10)!, v.get(c + 20)!];
      if (type === 'LINE') return [at(10), at(11)];
      const n = at(210);
      const cross = (p: V3, q: V3): V3 => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
      const raw = cross(Math.abs(n[0]) < 1 / 64 && Math.abs(n[1]) < 1 / 64 ? [0, 1, 0] : [0, 0, 1], n);
      const x = raw.map((q) => q / Math.hypot(...raw)) as V3;
      const y = cross(n, x);
      const c = at(10);
      const on = (deg: number): V3 => {
        const [p, q] = [c[0] + v.get(40)! * Math.cos((deg * Math.PI) / 180), c[1] + v.get(40)! * Math.sin((deg * Math.PI) / 180)];
        return [0, 1, 2].map((k) => x[k]! * p + y[k]! * q + n[k]! * c[2]) as V3;
      };
      return [on(v.get(50)!), on(v.get(51)!)];
    });
    expect([ends.length, list.length, Math.max(...ends.slice(1).map(([a], i) => Math.hypot(...a.map((q, k) => q - ends[i]![1][k]!)))) < 1e-6]).toEqual([5, 8, true]);
    expect(Math.hypot(...ends[4]![1].map((q, k) => q - plan.points[plan.points.length - 1]!.at[k]!))).toBeLessThan(1e-6);
    // XZ 평면의 관은 앞에서
    const v = viewOf([[0, 0, 0], [50, 0, 0], [50, 0, 40], [90, 0, 40]]);
    expect([v.x, v.y].map((q) => q.map((n) => Math.round(n) + 0))).toEqual([[1, 0, 0], [0, 0, 1]]);
  });
});
