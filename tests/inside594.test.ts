/**
 * 594차: 부품 도면의 단면과 상세 — 바깥에서 깊이가 보이지 않는 부품에만 그 축을 지나는 단면을 넣는지, 치수가 손으로 적은 값과 같고 그 두 끝이 그 길이인지, 작은 것은 상세 그림으로 가는지
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
// 캔버스가 없는 Node에서는 종이의 글이 영어다: 그 사전
import '../site/i18n.mjs';
import { kindRows } from '../src/app/bom';
import { DEFAULT_DISPLAY, Fmt } from '../src/app/display';
import type { StepDoc } from '../src/app/doc';
import { clipSeg, nooks, ringSegs } from '../src/app/closeup';
import { sheetAsk } from '../src/app/pdfdlg';
import { gather, type Job, projectionDxf } from '../src/app/projectdxf';
import { drawProjection } from '../src/app/projectpdf';
import { projectRequest } from '../src/app/projectrun';
import { makeSet, ownCuts, type SetFile, type SetOptions, titleOf } from '../src/app/setjob';
import { straightened } from '../src/app/cutsheet';
import { bar, carved } from './cellText';
import { load, Moved } from './centercheck';
import { type Dxf, readDxf } from './dxfread';
import { box, type Bore, drilled, hexa } from './holeText';
import { isText, readPdf } from './pdfread';
import { installWorkers } from './setcheck';
import { extrude, pts, rect, revolve, type Seg } from './solids';
import type { P3, StepText } from './stepText';

const TIP = Math.tan((31 * Math.PI) / 180);
const blind = (x: number, y: number, r: number, h: number, d: number): Bore => [x, y, pts([r, h], [r, h - d], [0, h - d - r * TIP])];
const cbore = (x: number, y: number, r: number, R: number, h: number, D: number): Bore => [x, y, pts([R, h], [R, h - D], [r, h - D], [r, 0])];
const csink = (x: number, y: number, r: number, R: number, h: number): Bore => [x, y, pts([R, h], [r, h - R + r], [r, 0])];
const thru = (x: number, y: number, r: number, h: number): Bore => [x, y, pts([r, h], [r, 0])];
const ring = (r: number): Seg[] => [{ p: [-r, 0], arc: [0, 0, false] }, { p: [r, 0], arc: [0, 0, false] }];
const six = (r: number): Seg[] => Array.from({ length: 6 }, (_, i): Seg => ({ p: [r * Math.cos((i * Math.PI) / 3), r * Math.sin((i * Math.PI) / 3)] }));

const docOf = (make: (w: Moved) => number[], m?: P3[]): ReturnType<typeof load> => {
  const w = new Moved();
  const mm = w.context('mm');
  if (m) w.m = m;
  w.product('part', make(w), mm);
  return load(w);
};
const jobOf = (d: ReturnType<typeof load>, more: object = {}): Job => ({ ...projectRequest(d, d.scene.meshes, null, { how: 'third', notes: true, holes: DEFAULT_DISPLAY, inside: true, ...more }), surfaces: null });
/** 단면의 치수(전체 치수 뒤의 것): 글과, 두 끝 사이를 치수의 방향으로 잰 길이 */
const dimsOf = (d: Dxf, skip: number): { text: string; long: number }[] =>
  d.dims.slice(skip).map(({ block, text, c }) => {
    const at = (k: number): number => c.get(k)![0]!;
    const turn = (at(50) * Math.PI) / 180;
    expect(text).toBe(d.blocks.get(block)!.some((x) => x.text.startsWith('\\U+2205')) ? '%%c<>' : '');
    return { text: d.blocks.get(block)!.find((x) => x.type === 'MTEXT')!.text.replace('\\U+2205', 'Ø'), long: Math.abs((at(14) - at(13)) * Math.cos(turn) + (at(24) - at(23)) * Math.sin(turn)) * (c.get(1040)?.[0] ?? 1) };
  });
const values = (l: readonly { text: string }[]): string[] => l.map((x) => x.text).sort();

/** 섞인 판: 카운터보어 둘 · 막힌 구멍 두 규격 · 관통 */
const mixed = (w: StepText): number[] => [drilled(w, [120, 80, 25], [cbore(15, 15, 4.5, 7.5, 25, 9), cbore(105, 65, 4.5, 7.5, 25, 9), blind(40, 40, 5, 25, 15), blind(80, 20, 3, 25, 12), thru(60, 60, 6, 25)])];

describe('594차 부품 도면의 단면과 상세', () => {
  it('막힌 구멍 · 단 · 넓은 접시 · 관 · 주머니 · 막힌 빈 속이 있는 부품에만 넣고, 세 그림에서 읽히는 부품과 볼트 · 속이 찬 축에는 넣지 않는다', () => {
    /** 이름 → [부품, 손으로 센 「깊이가 보이지 않는 규격」의 수] */
    const forms: Record<string, [(w: Moved) => number[], number]> = {
      관통판: [(w) => [drilled(w, [60, 40, 10], [thru(15, 20, 4, 10), thru(45, 20, 4, 10)])], 0],
      모따기: [(w) => [drilled(w, [60, 40, 12], [csink(20, 20, 6, 7, 12)])], 0],
      접시: [(w) => [drilled(w, [60, 40, 8], [csink(20, 20, 3.3, 6.3, 8)])], 1],
      섞인판: [mixed, 3],
      와셔: [(w) => [revolve(w, pts([4.2, 0], [8, 0], [8, 1.6], [4.2, 1.6]))], 0],
      부싱: [(w) => [revolve(w, pts([10, 0], [15, 0], [15, 30], [10, 30]))], 1],
      // 공개 견본 SG1의 꼴: 바깥이 단과 원뿔이라 보어를 반 넘게 두른 원기둥 하나가 없다
      원뿔몸: [(w) => [revolve(w, pts([10.5, 0], [40, 0], [40, 20], [20, 90], [20, 125], [30, 125], [30, 140], [20, 140], [20, 154], [10.5, 154]))], 1],
      사각봉의구멍: [(w) => [extrude(w, [rect(-15, -15, 15, 15), ring(8)], 0, 90)], 0],
      속이찬축: [(w) => [revolve(w, pts([0, 0], [10, 0], [10, 30], [15, 30], [15, 80], [0, 80]))], 0],
      컵: [(w) => [revolve(w, pts([0, 0], [20, 0], [20, 40], [17, 40], [17, 3], [0, 3]))], 1],
      트인홈: [(w) => [extrude(w, [pts([0, 0], [80, 0], [80, 20], [48, 20], [48, 8], [32, 8], [32, 20], [0, 20])], 0, 50)], 0],
      각관: [(w) => [extrude(w, [rect(0, 0, 40, 40), [...rect(3, 3, 37, 37)].reverse()], 0, 90)], 0],
      주머니둘: [(w) => [carved(w, [0, 0, 100, 60], [bar(28, 30, 0, -20, 20, 40, [6, 20]), bar(75, 30, 0, -15, 15, 30, [10, 20], 'both')], [], 20)], 2],
      홈머리볼트: [(w) => [extrude(w, [[{ p: [-8, 0], arc: [0, 0, true] }, { p: [8, 0], arc: [0, 0, true] }], six(4.6).reverse()], 0, 10, 5)], 0],
      너트: [(w) => [extrude(w, [six(9), ring(4)], 0, 8)], 0],
      빈상자: [(w) => { const [out, inn] = [hexa(w, box(0, 0, 0, 60, 40, 30)), hexa(w, box(5, 5, 5, 55, 35, 25))].map((l) => w.add('CLOSED_SHELL', `'',(${l.map((f) => `#${f}`).join()})`)); return [w.add('BREP_WITH_VOIDS', `'',#${out},(#${w.add('ORIENTED_CLOSED_SHELL', `'',*,#${inn},.F.`)})`)]; }, 1],
    };
    const got = Object.fromEntries(Object.entries(forms).map(([name, [make]]) => { const g = gather(jobOf(docOf(make)))!; return [name, [g.inner!.found, g.inner!.rest, Math.min(1, g.cuts.length)]]; }));
    expect(got).toEqual(Object.fromEntries(Object.entries(forms).map(([name, [, n]]) => [name, [n, 0, Math.min(1, n)]])));
    // 깊이가 모두 다른 막힌 구멍 열여덟이 비스듬한 줄에: 단면 하나에 다섯(네 번 꺾음)씩 셋까지, 나머지 셋은 말한다
    const many = gather(jobOf(docOf((w) => [drilled(w, [190, 190, 30], Array.from({ length: 18 }, (_, i) => blind(10 + 10 * i, 10 + 10 * i, 2, 30, 5 + i)))])))!;
    expect([many.inner!.found, many.inner!.shows.map((x) => x.length), many.inner!.rest]).toEqual([18, [5, 5, 5], 3]);
    // 626차: 반올림으로 줄이 0.0004 mm 어긋난 두 규격(묶는 차이 0.0006과 대각선의 백만분의 1 사이). 한 단면에 묶어 놓고 하나를 말없이 빠뜨렸다
    const askew = gather(jobOf(docOf((w) => [drilled(w, [120, 80, 25], [blind(40, 40, 5, 25, 15), blind(80, 40.0004, 3, 25, 12)])])))!;
    expect([askew.inner!.found, askew.inner!.shows.map((x) => x.length), askew.inner!.rest, askew.cuts.map((c) => !!c.steps)]).toEqual([2, [2], 0, [false]]);
    // 부탁하지 않으면 아무것도 더하지 않는다
    expect(gather({ ...jobOf(docOf(mixed)), inside: false })!.cuts).toEqual([]);
  });

  it('줄이 어긋난 규격 셋을 꺾은 단면 하나에 담고, 지름 · 깊이의 치수가 손으로 적은 값이며 두 끝 사이의 길이와 같다', () => {
    const done = projectionDxf(jobOf(docOf(mixed)));
    const dims = dimsOf(readDxf(done.text!), done.notes![1]);
    expect([done.inside!.cuts, done.cuts!.bent, values(dims)]).toEqual([[{ name: 'A', tags: ['A1', 'B1', 'C1'], pockets: 0, voids: 0 }], ['A'], ['12', '15', '9', 'Ø10', 'Ø15', 'Ø6', 'Ø9']]);
    expect(dims.filter(({ text, long }) => Math.abs(long - Number(text.replace('Ø', ''))) > 1e-4)).toEqual([]);
  });

  it('주머니의 깊이 · 바닥 · 얇은 벽과 관의 벽을 재고, 꺾는 자리에서 닫은 선은 바닥의 두께로 재지 않는다', () => {
    const read = (make: (w: Moved) => number[]): string[] => { const done = projectionDxf(jobOf(docOf(make))); return values(dimsOf(readDxf(done.text!), done.notes![1])); };
    // 100 × 60 × 20 판의 80 × 40 주머니: 바닥 6, 벽 10
    expect(read((w) => [carved(w, [0, 0, 100, 60], [bar(50, 30, 0, -40, 40, 40, [6, 20])], [], 20)])).toEqual(['10', '14', '6']);
    // 바깥에 턱이 있으면 벽은 가장 긴 데의 것
    expect(read((w) => [revolve(w, pts([10, 0], [22, 0], [22, 6], [15, 6], [15, 30], [10, 30]))])).toEqual(['5', 'Ø20']);
    // 바닥의 모서리를 둥글린 통: 벽은 바닥까지 닿지 않지만 깊이는 구멍 표처럼 바닥까지다
    expect(read((w) => [revolve(w, [{ p: [0, 0] }, { p: [20, 0] }, { p: [20, 40] }, { p: [17, 40] }, { p: [17, 8], arc: [12, 8, false] }, { p: [12, 3] }, { p: [0, 3] }])])).toEqual(['3', '37', 'Ø34']);
    // 비스듬한 몸체의 막힌 구멍: 치수도 그 축을 따라 눕는다
    const [c, s] = [Math.cos(0.5), Math.sin(0.5)];
    const leaning = projectionDxf(jobOf(docOf((w) => { const a = drilled(w, [120, 60, 20], [thru(15, 15, 4, 20)]); w.m = [[c, 0, s], [0, 1, 0], [-s, 0, c]]; w.o = [40, 10, 20 + 40 * s]; return [a, drilled(w, [40, 40, 30], [blind(20, 20, 5, 30, 18)])]; })));
    const dxf = readDxf(leaning.text!);
    const dims = dimsOf(dxf, leaning.notes![1]);
    expect([values(dims), dims.every(({ text, long }) => Math.abs(long - Number(text.replace('Ø', ''))) < 1e-3), dxf.dims.slice(leaning.notes![1]).every((x) => Math.abs((((x.c.get(50)![0]! % 90) + 90) % 90) - (90 - (0.5 * 180) / Math.PI)) < 1e-3 || Math.abs((((x.c.get(50)![0]! % 90) + 90) % 90) - (0.5 * 180) / Math.PI) < 1e-3)]).toEqual([['18', 'Ø10'], true, true]);
  });

  it('그림에서 너무 작은 구멍은 원으로 두르고 크게 그려 거기에 치수를 적는다. DXF의 치수에는 그 배율이 든다', () => {
    const done = projectionDxf(jobOf(docOf((w) => [drilled(w, [400, 260, 40], [blind(50, 60, 1.65, 40, 8), thru(350, 200, 12, 40)])])));
    const dxf = readDxf(done.text!);
    const dims = dimsOf(dxf, done.notes![1]);
    const scale = Number(/^DETAIL B \((\d+):1\)$/.exec(dxf.words.find((x) => x.text.startsWith('DETAIL'))!.text)![1]);
    expect([done.inside!.closeups, values(dims), dxf.dims.slice(done.notes![1]).map((x) => x.c.get(1040)![0]! * scale)]).toEqual([['B'], ['8', 'Ø3.3'], [1, 1]]);
    expect(dims.every(({ text, long }) => Math.abs(long - Number(text.replace('Ø', ''))) < 1e-4)).toBe(true);
    // 두른 원의 글자와 상세 그림의 글자가 같다
    expect(dxf.words.filter((x) => x.text === 'B').length).toBe(1);
  });

  it('단면과 상세 그림이 들어와도 구멍 표는 그림 사이나 귀의 빈 네모에 놓아 쪽이 늘지 않는다', () => {
    const forms: Record<string, (w: Moved) => number[]> = {
      고리: (w) => [revolve(w, pts([10, 0], [15, 0], [15, 30], [10, 30]))],
      플랜지: (w) => [revolve(w, pts([12, 0], [40, 0], [40, 10], [20, 10], [20, 35], [12, 35]))],
      원뿔몸: (w) => [revolve(w, pts([10.5, 0], [40, 0], [40, 20], [20, 90], [20, 125], [30, 125], [30, 140], [20, 140], [20, 154], [10.5, 154]))],
      깊은접시: (w) => [drilled(w, [60, 60, 10], [csink(30, 30, 3, 10, 10)])],
      작은구멍둘: (w) => [drilled(w, [400, 260, 40], [blind(50, 60, 1.65, 40, 8), cbore(200, 130, 2.2, 4, 40, 4), thru(350, 200, 12, 40)])],
    };
    const drawn = Object.entries(forms).map(([name, make]) => {
      const done = drawProjection({ ...jobOf(docOf(make)), sheet: sheetAsk({ paper: '', scale: 0 }, 'part.step') });
      const pages = readPdf(done.text as string).pages;
      const words = pages[0]!.marks.filter(isText);
      // 표의 네모(제목 줄의 왼쪽 끝부터 TAG 줄의 오른쪽 끝, 가장 아래 줄까지)에 다른 굵은 선이 없다
      const head = words.find((m) => m.text.startsWith('Hole table'));
      if (!head) return [name, pages.length];
      const thin = pages[0]!.marks.flatMap((m) => (isText(m) || Math.abs(m.width - 0.25) > 1e-3 ? [] : m.at)).filter((l) => l.length === 2);
      const post = thin.filter((l) => l.every((p) => Math.abs(p[0] - head.at[0]) < 0.01) && l.every((p) => p[1] < head.at[1])).sort((a, b) => Math.max(b[0]![1], b[1]![1]) - Math.max(a[0]![1], a[1]![1]))[0]!;
      const [low, top] = [Math.min(post[0]![1], post[1]![1]), Math.max(post[0]![1], post[1]![1])];
      const right = Math.max(...thin.filter((l) => l.every((p) => Math.abs(p[1] - top) < 0.01) && l.some((p) => Math.abs(p[0] - head.at[0]) < 0.01)).flatMap((l) => l.map((p) => p[0])));
      // 테두리(용지 끝에서 10 mm)는 뺀다
      const bold = pages[0]!.marks.flatMap((m) => (isText(m) || m.width < 0.45 ? [] : m.at)).filter((l) => l.every((p) => p[0] > 10.1));
      const over = bold.filter((l) => { const [x, y] = [0, 1].map((k) => l.map((p) => p[k]!)) as [number[], number[]]; return Math.min(...x) < right && Math.max(...x) > head.at[0] && Math.min(...y) < head.at[1] + 2.5 && Math.max(...y) > low; });
      return [name, pages.length, done.sheet!.paper, done.sheet!.scale, words.filter((m) => m.text.startsWith('DETAIL')).length, over.length];
    });
    expect(drawn).toEqual([['고리', 1, 'A4', 2, 0, 0], ['플랜지', 1, 'A4', 1, 0, 0], ['원뿔몸', 1, 'A3P', 1, 0, 0], ['깊은접시', 1, 'A4', 1, 1, 0], ['작은구멍둘', 1, 'A4P', 0.2, 2, 0]]);
  });

  it('빈 네모는 들어갈 데가 있으면 반드시 찾고, 찾은 데는 비어 있다', () => {
    let n = 7;
    const R = (m: number): number => (n = (n * 48271) % 2147483647) % m;
    const bad: string[] = [];
    let none = 0;
    for (let k = 0; k < 400; k++) {
      const busy = Array.from({ length: 2 + R(7) }, () => { const [x, y] = [R(18), R(12)]; return [x, y, x + 1 + R(8), y + 1 + R(6)]; });
      const size: [number, number] = [3 + R(8), 3 + R(6)];
      const free = ([x, y]: readonly number[]): boolean => busy.every((b) => b[0]! - 1 >= x! + size[0] || b[2]! + 1 <= x! || b[1]! - 1 >= y! + size[1] || b[3]! + 1 <= y!);
      const all = Array.from({ length: 21 * 15 }, (_, i) => [i % 21, Math.floor(i / 21)]).filter(([x, y]) => x! + size[0] <= 20 && y! + size[1] <= 14).filter(free);
      const got = nooks([0, 0, 20, 14], busy, size, 1);
      if (!all.length) none++;
      if (!!all.length !== !!got.length || !got.every(free) || got.some(([x, y]) => x < 0 || y < 0 || x + size[0] > 20 || y + size[1] > 14)) bad.push(JSON.stringify([busy, size]));
    }
    expect([bad, none > 40, none < 360]).toEqual([[], true, true]);
  });

  it('원에서 끊은 토막은 모두 원 안이고 길이가 식과 같으며, 두른 원은 글이 놓인 데만 빈다', () => {
    const off = (s: Seg0[]): number => Math.max(...s.flatMap((x) => (x.kind === 'line' ? [x.a, x.b] : [])).map(([x, y]) => Math.hypot(x, y)));
    const cut = clipSeg({ kind: 'line', a: [-20, 6], b: [20, 6] }, [0, 0], 10);
    const [arc] = clipSeg({ kind: 'conic', c: [10, 0], u: [10, 0], v: [0, 10], t0: 0, t1: 2 * Math.PI }, [0, 0], 10);
    // 가운데가 서로의 위에 있는 같은 원 둘: 안에 드는 호는 120°
    expect([Math.abs(off(cut) - 10) < 1e-9, clipSeg({ kind: 'line', a: [-20, 11], b: [20, 11] }, [0, 0], 10), Math.abs((arc as Extract<Seg0, { kind: 'conic' }>).t1 - (arc as Extract<Seg0, { kind: 'conic' }>).t0 - (2 * Math.PI) / 3) < 1e-9]).toEqual([true, [], true]);
    const gap = ringSegs([0, 0], 10, [[9, -2, 14, 2]], 1);
    expect([gap.length, ringSegs([0, 0], 10, [[20, 20, 30, 30]], 1).length]).toEqual([1, 1]);
    const { t0, t1 } = gap[0] as Extract<Seg0, { kind: 'conic' }>;
    // 비운 각: 글 상자(둘레 0.5)의 위아래 끝까지 asin(2.5 ÷ 10)의 두 배
    expect(Math.abs(2 * Math.PI - (t1 - t0) - 2 * Math.asin(0.25))).toBeLessThan(0.03);
  });

  describe('한 벌에서', () => {
    let d: StepDoc;
    beforeAll(async () => {
      await installWorkers();
      const w = new Moved();
      const mm = w.context('mm');
      const asm = w.product('asm', [w.ax2([0, 0, 0])], mm, 'SHAPE_REPRESENTATION');
      // 옆으로 눕혀 놓은 섞인 판과, 구멍이 관통뿐인 판
      w.place(asm, w.product('Mixed', mixed(w), mm), w.ax2([200, 0, 0], [0, 1, 0], [1, 0, 0]), 'a');
      w.place(asm, w.product('Plain', [drilled(w, [60, 40, 10], [thru(15, 20, 4, 10)])], mm), w.ax2([0, 0, 0]), 'b');
      d = { ...load(w), name: 'asm.step', density: null } as unknown as StepDoc;
    });
    afterAll(() => void vi.unstubAllGlobals());
    const make = async (o: Partial<SetOptions>, cuts?: StepDoc['cuts']): Promise<SetFile> => {
      const doc = { ...d, ...(cuts ? { cuts } : {}) };
      return (await makeSet(doc, new Fmt('mm', DEFAULT_DISPLAY, 'en-US'), kindRows(doc).map((row) => ({ row, title: titleOf(row), on: row.places.length > 0 })), { how: 'third', file: 'pdf', paper: '', flat: false, all: true, ...o }, null, () => {}).done)!;
    };
    const titles = (f: SetFile): string[][] => readPdf(f.text as string).pages.map((p) => p.marks.filter(isText).map((m) => m.text.replace(/[^ -~]/g, '')).filter((t) => /^SECTION|^DETAIL|^Holes cut/.test(t)));

    it('속이 안 보이는 부품의 쪽에만 단면이 들고 부품표의 비고가 지나는 구멍을 말한다. 넣지 않기로 하면 없다', async () => {
      const auto = await make({ inside: 'auto' });
      expect([titles(auto), auto.notes[1], titles(await make({ inside: 'off' }))]).toEqual([[['Holes cut by section AA: A1, B1, C1.'], ['SECTION A-A'], []], '부품 1종에 단면도를 넣고, 바깥에서 보이지 않는 깊이와 두께를 치수로 적었습니다.', [[], [], []]]);
    });

    it('「도면에 넣을 단면」의 자리는 놓인 자리를 되돌려 그 부품의 좌표로 옮긴다. 지나지 않는 부품은 저절로', async () => {
      // 조립의 z = −40: 눕힌 판의 y = 40(막힌 구멍 C1의 줄)
      const seat = [...d.scene.meshes[0]!.matrix!];
      const [own] = ownCuts([{ name: 'A', normal: [0, 0, 1], offset: -40 }], seat);
      expect([own!.normal.map((v) => Math.round(v * 1e9) / 1e9 + 0), Math.abs(own!.offset)]).toEqual([[0, -1, 0], 40]);
      const cut = (offset: number): Promise<SetFile> => make({ inside: 'list' }, [{ normal: [0, 0, 1], offset }] as unknown as StepDoc['cuts']);
      expect([titles(await cut(-40))[0], titles(await cut(-400))[0]]).toEqual([['Holes cut by section AA: C1.'], ['Holes cut by section AA: A1, B1, C1.']]);
      // 돌려 놓은 부품에서는 꺾은 단면을 곧은 단면들로
      expect(straightened([{ normal: [0, 0, 1], offset: 1, bend: { turns: [{ offset: 5 }, { offset: 1 }] } }]).map((c) => c.offset)).toEqual([1, 5]);
    });
  });
});
type Seg0 = ReturnType<typeof clipSeg>[number];
