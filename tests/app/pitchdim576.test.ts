/**
 * 576차 피치원의 지름 치수: 원의 지름 · 중심을 만든 쪽의 표에서 손셈하고, 저장한 DXF · PDF를 앱의 코드가 아닌 읽개로 되읽어 견준다(tests/acrosscheck.ts). 여기서는 적은 수만 돌고, 큰 견줌은 차수에서 한 번 따로 돌렸다(README)
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_DISPLAY } from '../../src/app/display';
import { hatchOf } from '../../src/app/hatch';
import { projectNote } from '../../src/app/projectrun';
import { acrossDxf, compareFlange, randomFlange, tallyAcross } from '../acrosscheck';
import { type Loaded, load, save } from '../centercheck';
import { type Bore, drilled } from '../holeText';
import { readTable } from '../holecheck';
import { savePdf, split } from '../pdfcheck';
import { isText } from '../pdfread';
import type { V } from '../projectcheck';
import { pts } from '../solids';
import { StepText } from '../stepText';

type P2 = [number, number];
/** 무작위 플랜지의 씨: 갈래(판의 꼴 · 자세 · 단면 · 표 · 단위 · 끊은 치수선 · 자리가 없는 것)를 적은 수로 덮는 것 */
const SEEDS = [5, 9, 12, 19, 47];
const T = 10;
const hole = ([x, y]: P2, r: number): Bore => [x, y, pts([r, T], [r, 0])];
const ring = ([x, y]: P2, r: number, m: number, q = 3, from = 0): Bore[] => Array.from({ length: m }, (_, i) => hole([x + r * Math.cos(from + (2 * Math.PI * i) / m), y + r * Math.sin(from + (2 * Math.PI * i) / m)], q));
const plate = (bores: Bore[], size: P2 = [120, 120]): Loaded => {
  const w = new StepText();
  w.product('판', [drilled(w, [...size, T], bores)], w.context());
  return load(w);
};
const C: P2 = [60, 60];
const UP: V = [0, 0, 1];
const VIEW = { how: 'view', notes: true } as const;
/** 되읽은 지름 치수: 글과, 두 끝 사이의 거리 */
const said = (r: ReturnType<typeof save>): string[] => acrossDxf(r.dxf).across.map((x) => `${x.text.replace('\\U+2205', 'Ø')} ${Number(Math.hypot(x.ends[0][0] - x.ends[1]![0], x.ends[0][1] - x.ends[1]![1]).toFixed(4))}`);

describe('576차 피치원의 지름 치수', () => {
  let flange: Loaded;
  beforeAll(() => {
    flange = plate([...ring(C, 40, 6), hole(C, 8)]);
  });

  it('DXF: 지름 치수 하나가 원 위의 마주 보는 두 점을 재고, 그림 블록의 글은 치수선과 나란히 눕는다', () => {
    const r = save(flange, VIEW, UP);
    const [d, ...more] = r.dxf.dims.filter((x) => (x.c.get(70)![0]! & 7) === 3);
    expect([more.length, r.dxf.dims.length, r.across, r.notes![1]]).toEqual([0, 3, [1, 0], 2]);
    expect([d!.layer, d!.style, d!.c.get(70), Number(d!.c.get(42)![0]!.toFixed(6))]).toEqual(['DIMENSIONS', 'OPENCAD', [163], 80]);
    // 10은 먼 쪽, 15는 글에서 가까운 쪽의 점: 판의 가운데를 사이에 두고 80 떨어져 있다
    const [far, near, mid] = [10, 15, 11].map((k) => [d!.c.get(k)![0]!, d!.c.get(k + 10)![0]!] as P2) as [P2, P2, P2];
    const round = r.dxf.entities.find((e) => e.layer === 'CENTER' && e.type === 'CIRCLE')!;
    const c: P2 = [round.c.get(10)![0]!, round.c.get(20)![0]!];
    const off = (p: P2): number => Math.hypot(p[0] - c[0], p[1] - c[1]);
    expect([off(far), off(near), off([(far[0] + near[0]) / 2, (far[1] + near[1]) / 2])].map((v) => Number(v.toFixed(6)))).toEqual([40, 40, 0]);
    expect(Math.hypot(mid[0] - near[0], mid[1] - near[1])).toBeLessThan(Math.hypot(mid[0] - far[0], mid[1] - far[1]));
    const text = r.dxf.blocks.get(d!.block)!.find((e) => e.type === 'MTEXT')!;
    const way = Math.atan2(text.c.get(21)![0]!, text.c.get(11)![0]!);
    expect([text.text, Math.abs(Math.sin(way - Math.atan2(near[1] - far[1], near[0] - far[0]))) < 1e-6]).toEqual(['\\U+220580', true]);
    // 두 끝은 구멍과 구멍 사이다: 구멍은 60도마다 있다
    const turn = ((Math.atan2(near[1] - c[1], near[0] - c[0]) * 180) / Math.PI + 360) % 60;
    expect(Math.min(turn, 60 - turn)).toBeGreaterThan(5);
  });

  it('PDF: 같은 글이 기울어 적히고, 용지 · 축척과 전체 치수는 그대로다', () => {
    const r = savePdf(flange, VIEW, {}, UP);
    const words = split(r.pdf.pages[0]!)[1].filter(isText);
    const own = words.filter((w) => w.text.startsWith('Ø'));
    expect([own.map((w) => w.text), own[0]!.turn !== undefined, words.filter((w) => w.text === '120').length, r.sheet!.paper, r.sheet!.scale]).toEqual([['Ø80'], true, 2, 'A4', 1]);
  });

  it('원마다 하나씩: 같은 가운데의 둘, 나란한 두 자리, 위에서 본 그림과 단면도에 함께 보이는 것은 한 번만', () => {
    expect(said(save(plate([...ring(C, 25, 4), ...ring(C, 45, 8), hole(C, 8)]), VIEW, UP))).toEqual(['Ø50 50', 'Ø90 90']);
    const pair = plate([...ring([40, 50], 25, 4), hole([40, 50], 9), ...ring([140, 50], 30, 5), hole([140, 50], 9)], [190, 100]);
    expect(said(save(pair, { ...VIEW, holes: DEFAULT_DISPLAY }, UP))).toEqual(['Ø50 50', 'Ø60 60']);
    const cut = save(flange, { how: 'third', notes: true, cuts: [{ name: 'A', normal: [0, 0, 1], offset: 5 }] });
    expect([cut.circles, said(cut)]).toEqual([2, ['Ø80 80']]);
  });

  it('피치원이 없거나 치수를 끄면 넣지 않고, 구멍 표의 지름은 전과 같다', () => {
    const grid = plate([25, 60, 95].flatMap((x) => [25, 60, 95].map((y) => hole([x, y], 3))));
    const none = [save(grid, VIEW, UP), save(flange, { how: 'view', notes: false }, UP), save(flange, VIEW, [0, -1, 0])];
    expect(none.map((r) => [r.across, r.dxf.dims.filter((x) => (x.c.get(70)![0]! & 7) === 3).length])).toEqual([[undefined, 0], [undefined, 0], [undefined, 0]]);
    expect(readTable(save(flange, { ...VIEW, holes: DEFAULT_DISPLAY }, UP).dxf)[0]!.size).toEqual(['%%c6 Through 10', 'Pitch circle %%c80', '6 x 60%%d']);
  });

  it('무작위 플랜지: 치수의 수 · 두 끝 · 글이 만든 쪽의 답과 같고 글 · 치수선 · 화살촉이 다른 것과 겹치지 않는다', () => {
    const [dxf, pdf] = [tallyAcross(), tallyAcross()];
    const bad: string[] = [];
    const seen = new Set<string>();
    for (const seed of SEEDS) {
      const m = randomFlange(seed);
      for (const t of m.tags) seen.add(t);
      bad.push(...compareFlange(m, dxf, pdf).map((x) => `${seed} ${x}`));
    }
    expect(bad).toEqual([]);
    expect([dxf.placed, dxf.lost, pdf.placed, pdf.lost]).toEqual([8, 2, 9, 1]);
    expect(['inch', '원판', '네모판', '기운 면', '같은 가운데', '다른 가운데', '빈 자리', 'view', 'third', 'first', '표', '표 없음', '단면 x', '단면 나란히', '단면 꺾임'].filter((x) => !seen.has(x))).toEqual([]);
  });

  it('빗금은 기운 글 둘레를 그 글과 같은 각으로 비운다', () => {
    const loops = [{ segs: ([[0, 0], [60, 0], [60, 60], [0, 60]] as P2[]).map((a, i, l) => ({ kind: 'line' as const, a, b: l[(i + 1) % 4]! })), hole: false, area: 3600 }];
    const turn = Math.PI / 5;
    const lines = (words: number[][]): [P2, P2][] => hatchOf(loops as never, { angle: 100, wide: 1, thick: 60 }, [0, 0], 1, words)!.lines;
    /** 글의 상자(가운데 30,30 · 20 × 4) 안을 지나는 빗금의 길이 */
    const inside = (l: [P2, P2][], by: number): number =>
      l.reduce((n, [a, b]) => {
        let k = 0;
        for (let i = 0; i < 400; i++) {
          const [x, y] = [a[0] + ((b[0] - a[0]) * i) / 400 - 30, a[1] + ((b[1] - a[1]) * i) / 400 - 30];
          if (Math.abs(x * Math.cos(by) + y * Math.sin(by)) < 9.9 && Math.abs(y * Math.cos(by) - x * Math.sin(by)) < 1.9) k++;
        }
        return n + (k * Math.hypot(b[0] - a[0], b[1] - a[1])) / 400;
      }, 0);
    const [plain, blank] = [lines([]), lines([[20, 28, 40, 32, turn]])];
    expect(inside(plain, turn)).toBeGreaterThan(20);
    expect(inside(blank, turn)).toBe(0);
    // 비운 것은 그 상자뿐이다: 눕히지 않은 상자의 양 끝에는 빗금이 있다
    expect(inside(blank, 0)).toBeGreaterThan(5);
  });

  it('알림: 넣은 수와 자리가 없던 수를 말하고, PDF면 용지와 축척을 권한다', () => {
    const base = { text: 'x', size: [1, 1] as P2, lines: [1, 0, 0] as [number, number, number], fair: { n: 0, sag: 0 }, bent: { n: 0, sag: 0 }, notes: [5, 2], circles: 3 };
    const words = (x: object): string[] => projectNote({ ...base, ...x } as never, 'view', 1, 'mm').notes.filter((s) => s.includes('지름 치수'));
    expect(words({ across: [2, 1] })).toEqual(['피치원 2개에 지름 치수를 넣었습니다.', '피치원 1개는 지름 치수를 놓을 자리가 없어 넣지 않았습니다.']);
    expect(words({ across: [0, 3], sheet: { paper: 'A4', scale: 0.5, pages: 1 } })).toEqual(['피치원 3개는 지름 치수를 놓을 자리가 없어 넣지 않았습니다. 더 큰 용지나 축척을 고르면 자리가 날 수 있습니다.']);
    expect(words({})).toEqual([]);
  });
});
