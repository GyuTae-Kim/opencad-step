/**
 * 592차: 가공 견적의 셈(src/app/stock.ts · quote.ts). 표에서 지은 부품(quotecheck.ts)의 소재 · 무게 · 겉넓이 · 자르는 길이 · 구멍 · 굽힘 · 금액을 손셈한 답과 견주고, 표로 짓지 못하는 꼴은 답을 글로 적는다
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_DISPLAY, Fmt } from '../src/app/display';
import { FORM, leastRect, lengthOf, priced, type Prices, quoteRows, remarksOf, sizeText, sumsOf } from '../src/app/quote';
import { quoteCsv } from '../src/app/quotepaper';
import { stacked } from './cellText';
import { drilled, hexa } from './holeText';
import { rng } from './projectcheck';
import { answersOf, checkJob, cutOff, jobOf, opened, type Part, randomJob } from './quotecheck';
import { foldSheet, rectangle } from './sheetText';
import { bottle, extrude, pts, rect, rev, revolve, type Seg, slot } from './solids';
import type { P3 } from './stepText';

const f = new Fmt('mm', DEFAULT_DISPLAY, 'ko-KR');
const NO: Prices = { kg: null, metre: null, hole: null, bend: null, part: null, margin: 0 };
const disc = (x: number, y: number, r: number): Seg[] => rev([{ p: [x + r, y], arc: [x, y, true] }, { p: [x - r, y], arc: [x, y, true] }]);
const raw = (what: string, make: Part['make']): Part => ({ what, make, want: null as never });
const read = (list: Part[], rho: number | null = 7850) => {
  const d = opened(jobOf('mm', list.map((p) => ({ ...p, rho, count: 1 })), rng(5)).bytes);
  return { d, rows: quoteRows(d, answersOf(d)) };
};

describe('592차 가공 견적의 셈', () => {
  it('판 · 다각 판 · 캠 · 거싯 · 각재 · 앵글 · 찬넬 · 각관 · 단이 진 축 · 관 · 막힌 구멍 · 주머니 · 판금 · 공 · 바디 여럿이 비스듬한 자세 · 인치 · 재질 없음에서도 표에서 손셈한 값과 같다', () => {
    const seen = new Set<string>();
    const bad = SEEDS.flatMap((seed) => {
      const job = randomJob(seed);
      for (const p of job.parts) seen.add(p.what);
      return checkJob(job, job.prices).bad.map((x) => `씨 ${seed} ${x}`);
    });
    expect(bad).toEqual([]);
    expect([...seen].sort()).toEqual(['H', '각관', '거싯', '공', '네모 토막', '다각 판', '단이 진 부싱', '단이 진 축', '뚫은 판', '바디 여럿', '앵글', '주머니', '찬넬', '캠', '통', '판', '판금']);
  });

  it('표로 짓지 못하는 꼴: 비스듬히 자른 각재 · 접시 구멍 · 모따기 · 원환 귀 · 짧은 앵글 · 두꺼운 판 · 틀', () => {
    const { rows } = read([
      raw('액자 틀', (w) => [w.solid(hexa(w, [[0, 0, 0], [30, 0, 30], [0, 20, 0], [30, 20, 30], [0, 0, 400], [30, 0, 370], [0, 20, 400], [30, 20, 370]] as P3[]))]),
      raw('접시 구멍 판', (w) => [drilled(w, [100, 60, 6], [[20, 30, pts([6, 6], [3, 3], [3, 0])], [80, 30, pts([6, 6], [3, 3], [3, 0])]])]),
      raw('모따기 원판', (w) => [revolve(w, pts([0, 0], [100, 0], [100, 9], [99, 10], [0, 10]))]),
      raw('원환 허리', (w) => [revolve(w, [{ p: [0, 0] }, { p: [10, 0] }, { p: [10, 5], arc: [10, 10, true] }, { p: [10, 15] }, { p: [10, 20] }, { p: [0, 20] }])]),
      raw('짧은 앵글', (w) => [extrude(w, [pts([0, 0], [50, 0], [50, 5], [5, 5], [5, 50], [0, 50])], 0, 30)]),
      raw('두꺼운 ㄱ자', (w) => [extrude(w, [pts([0, 0], [80, 0], [80, 40], [40, 40], [40, 70], [0, 70])], 0, 45)]),
      raw('창 큰 틀', (w) => [extrude(w, [rect(0, 0, 100, 80), rev(rect(5, 5, 95, 75))], 0, 5)]),
      raw('장원 링크', (w) => [extrude(w, [slot(80, 12), disc(-40, 0, 5), disc(40, 0, 5)], 0, 6)]),
    ]);
    const n = (v: number): string => String(Number(v.toFixed(3)));
    expect(rows.map((r) => `${r.bodies.map((b) => `${FORM[b.form]} ${sizeText(b, n)}`).join()} | ${r.cut && !r.uncut ? `${n(r.cut.outer)} + ${n(r.cut.inner)}/${r.cut.windows}` : '-'} | ${remarksOf(r).join(' / ')}`)).toEqual([
      '각재 20 × 30 × 400 | - | 면에 맞춘 크기',
      // 접시 자리는 작은 쪽 원으로 자른다
      `판 100 × 60 × 6 | 320 + ${n(12 * Math.PI)}/2 | `,
      '둥근 봉 Ø200 × 10 | - | ',
      '둥근 봉 Ø30 × 20 | - | 면에 맞춘 크기',
      '덩어리 30 × 50 × 50 | - | 면에 맞춘 크기 / 판이나 봉, 같은 모양이 끝까지 이어지는 소재 가운데 어느 것에도 맞지 않아 네모 소재로 쟀습니다.',
      '덩어리 45 × 70 × 80 | - | 면에 맞춘 크기 / 두께는 한결같지만 너비의 ¼보다 두꺼워 판으로 보지 않고 네모 소재로 쟀습니다.',
      '판 100 × 80 × 5 | 360 + 320/1 | ',
      `판 104 × 24 × 6 | ${n(160 + 24 * Math.PI)} + ${n(20 * Math.PI)}/2 | `,
    ]);
  });

  it('593차: 끝을 비스듬히 자른 형재 · 각재 · 관은 단면과 가장 긴 길이와 두 끝의 각으로, 회전면으로 적힌 병은 둥근 봉으로 읽고, 가늘어지는 다리 · 짧은 갈비가 붙은 토막 · 두꺼운 거싯은 형재로 보지 않는다', () => {
    const angle = pts([0, 0], [50, 0], [50, 5], [5, 5], [5, 50], [0, 50]);
    const tube: Seg[][] = [rect(0, 0, 40, 40), rev(rect(3, 3, 37, 37))];
    const { d, rows } = read([
      raw('액자 앵글', cutOff([angle], 400, [1, 0], [-1, 0])),
      raw('각관', cutOff(tube, 300, [Math.tan(Math.PI / 6), 0], [0, 0.2])),
      raw('짧은 각재', cutOff([rect(0, 0, 30, 30)], 100, [1, 0], [-1, 0])),
      raw('관', cutOff([rev(disc(0, 0, 15)), disc(0, 0, 12)], 200, [1, 0])),
      raw('봉', cutOff([rev(disc(0, 0, 10))], 200, [1, 0], [-1, 0])),
      // 625차: 두 끝이 많이 누워 그 넓이가 옆면만큼인 짧은 각재. 한 끝과 옆면 한 쌍에 나란한 쪽을 길이로 읽어 다른 단면의 형재라고 했다
      raw('누운 끝', cutOff([rect(0, 0, 55.78, 39.87)], 46.5, [1.65, 0], [1.2, 0.33])),
      raw('병', (w) => [bottle(w, [[20, 0], [30, 20], [25, 50]])]),
      raw('다리', (w) => [w.solid(hexa(w, [[0, 0, 0], [40, 0, 0], [0, 40, 0], [40, 40, 0], [8, 8, 90], [32, 8, 90], [8, 32, 90], [32, 32, 90]] as P3[]))]),
      raw('갈비 토막', (w) => [stacked(w, { at: [[0, 0], [50, 0], [50, 10], [30, 10], [20, 10], [0, 10], [30, 40], [20, 40]], edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 0], [3, 6], [6, 7], [7, 4]], cells: [[[1, 2, 3, 4, 5, 6]], [[-4, 7, 8, 9]]] }, [0, 30, 70, 100], (c, k) => c === 1 && k !== 1)]),
      raw('거싯', (w) => [extrude(w, [pts([0, 0], [60, 0], [0, 60])], 0, 40)]),
    ]);
    const n = (v: number): string => String(Number(v.toFixed(2)));
    expect(rows.map((r) => r.bodies.map((b) => `${FORM[b.form]} ${sizeText(b, n)}${b.section ? ` · ${n(b.section)}` : ''}${b.ends ? ` · ${b.ends.map((v) => (v === null ? '—' : n(v))).join(' / ')}` : ''}${b.least ? '' : ' ~'}${b.rough ? ' ≈' : ''}`).join())).toEqual([
      '형재 50 × 50 × 400 · 475 · 45 / 45',
      `형재 40 × 40 × 308 · 444 · 30 / ${n((Math.atan(0.2) * 180) / Math.PI)}`,
      '각재 30 × 30 × 100 · 45 / 45 ~',
      '관 Ø30 / Ø24 × 215 · 45 / 0',
      '둥근 봉 Ø20 × 220 · 45 / 45 ~',
      `각재 39.87 × 55.78 × ${n(46.5 + 1.2 * 55.78 + 0.33 * 39.87)} · ${n((Math.atan(1.65) * 180) / Math.PI)} / ${n((Math.atan(Math.hypot(1.2, 0.33)) * 180) / Math.PI)} ~`,
      '둥근 봉 Ø53.33 × 50 ~ ≈',
      '각재 40 × 40 × 90 ~',
      '덩어리 40 × 50 × 100 ~',
      '덩어리 40 × 60 × 60 ~',
    ]);
    const csv = quoteCsv(d, rows.map((row) => ({ row, cost: priced(row, NO, 1) })), NO, f);
    expect(csv.slice(1, 5).map((r) => r[csv[0]!.indexOf('끝 각')])).toEqual(['45° / 45°', '30° / 11.31°', '45° / 45°', '45° / 0°']);
  });

  it('타원과 스플라인의 길이를 적분값과, 비스듬한 타원이 드는 가장 작은 네모를 두 지름과 견준다', () => {
    const [c, s] = [Math.cos(0.33), Math.sin(0.33)];
    const oval = { kind: 'conic', c: [7, 3], u: [20 * c, 20 * s], v: [-11 * s, 11 * c], t0: 0, t1: 2 * Math.PI } as const;
    const wide = 2 * Math.hypot(20 * c, 11 * s);
    const high = 2 * Math.hypot(20 * s, 11 * c);
    // 두 반지름이 2와 1인 타원의 둘레 9.688448220547676, y = x²의 0 ~ 1 길이 (2√5 + asinh 2) ÷ 4
    const long = [lengthOf({ kind: 'conic', c: [0, 0], u: [2, 0], v: [0, 1], t0: 0, t1: 2 * Math.PI }), lengthOf({ kind: 'spline', degree: 2, knots: [0, 0, 0, 1, 1, 1], ctrl: [[0, 0, 1], [0.5, 0, 1], [1, 1, 1]] })];
    expect([...long, ...leastRect([oval as never], [wide, high])].map((v) => v.toFixed(7))).toEqual([9.688448220547676, (2 * Math.sqrt(5) + Math.asinh(2)) / 4, 40, 22].map((v) => v.toFixed(7)));
  });

  it('넣지 않은 값은 0이 아니라 없음이고, 수를 모르면 그 부품의 금액을 비우고 합에서 빼며, 몫 · 개당 · 합이 적힌 수끼리 더해진다', () => {
    const { d, rows } = read([raw('판', (w) => [drilled(w, [100, 60, 6], [[20, 30, pts([3, 6], [3, 0])]])]), raw('막힌 구멍', (w) => [drilled(w, [100, 60, 6], [[20, 30, pts([3, 6], [3, 2], [0, 2])]])])]);
    const all = (p: Prices) => rows.map((r) => ({ ...r, count: 3 })).map((row) => ({ row, cost: priced(row, p, 1) }));
    expect(all(NO).map((x) => [x.cost.each, x.cost.lacks])).toEqual([[null, []], [null, []]]);
    expect(sumsOf(all(NO)).all).toBeNull();
    // 자르는 길이 0.32 + 0.006π m, 소재 100 × 60 × 6 mm = 0.2826 kg. 값 0은 0원이다
    const p = { ...NO, kg: 1234.5, metre: 77.77, hole: 0 };
    const [a, b] = all(p);
    expect([a!.cost.terms, a!.cost.each]).toEqual([{ kg: 348.87, metre: 26.35, hole: 0, bend: null, part: null }, 375.22]);
    expect([b!.cost.terms.metre, b!.cost.each, b!.cost.lacks]).toEqual([NaN, null, ['cut']]);
    expect(sumsOf([a!, b!])).toMatchObject({ kinds: 2, pieces: 6, all: 1125.66, out: 1 });
    // 여유는 가로 · 세로에만(판). 단위를 모르면 무게와 m 값의 몫을 셈하지 않는다
    expect([priced(rows[0]!, { ...NO, margin: 2.5 }, 1).stockKg!.toFixed(6), priced(rows[0]!, p, NaN).lacks]).toEqual([(7850 * 105 * 65 * 6 * 1e-9).toFixed(6), ['unit']]);
    const csv = quoteCsv(d, all(p), p, f);
    const at = (name: string): number => csv[0]!.findIndex((x) => String(x).startsWith(name));
    expect(csv.slice(1).map((r) => ['번호', '개수', '소재의 꼴', '두께', '소재 가로', '소재 세로', '구멍 수', '소재 금액', '자르는 금액', '굽힘 금액', '개당 금액', '금액', '비고'].map((k) => (k === '금액' ? r[r.length - 2] : r[at(k)])))).toEqual([
      [1, 3, '판', 6, 100, 60, 1, 348.87, 26.35, '값 없음', 375.22, 1125.66, ''],
      [2, 3, '판', 6, 100, 60, 1, 348.87, '', '값 없음', '', '', '두께가 고르지 않거나 가장자리가 비스듬한 판이라 자르는 길이를 재지 못했습니다.; 자르는 길이를 모름'],
      ['', 6, '', '', '', '', '', '', '', '', '', 1125.66, '금액을 셈하지 못한 부품 1종은 뺐습니다.'],
    ]);
  });

  it('양쪽을 똑같이 모따기한 원판은 작은 윤곽의 판으로 보지 않고, 양쪽 접시 구멍은 굽힌 판에서도 가운데의 가는 지름으로 자른다', () => {
    const hole = { c: [30, 20] as [number, number], r: 3, sink: 4, both: true };
    const bend = { edge: 0, at: 0, wide: 60, r: 2, angle: Math.PI / 2, up: true, panel: { ring: rectangle(60, 30) } };
    const { rows } = read([
      raw('모따기 원판', (w) => [revolve(w, pts([0, 0], [99, 0], [100, 1], [100, 9], [99, 10], [0, 10]))]),
      raw('접시 구멍 판', (w) => [foldSheet(w, { ring: rectangle(60, 40), holes: [hole] }, 3)]),
      raw('접시 구멍 판금', (w) => [foldSheet(w, { ring: rectangle(60, 40), holes: [hole], bends: [bend] }, 3)]),
    ]);
    const cut = (6 * Math.PI).toFixed(4);
    expect(rows.map((r) => [r.bodies[0]!.form, r.bodies[0]!.size[0]!.toFixed(4), r.cut && r.cut.inner.toFixed(4)])).toEqual([['round', '200.0000', null], ['plate', '3.0000', cut], ['sheet', '3.0000', cut]]);
  });

  it('밀도가 없으면 무게를 비우고, 두 배로 놓은 자리는 두 배로 재며, 거울 자리는 같다', () => {
    const { d, rows } = read([raw('판', (w) => [drilled(w, [100, 60, 6], [[20, 30, pts([3, 6], [3, 0])]])])], null);
    expect([rows[0]!.kg, priced(rows[0]!, { ...NO, kg: 5 }, 1).lacks, remarksOf(rows[0]!)]).toEqual([null, ['density'], ['밀도 없음']]);
    const m = d.scene.meshes[0]!;
    const known = answersOf(d);
    const put = (k: number, x: number): string => {
      m.matrix = [k * x, 0, 0, 0, 0, k, 0, 0, 0, 0, k, 0, 0, 0, 0, 1] as never;
      const [r] = quoteRows(d, known);
      return `${r!.bodies[0]!.size.map((v) => v.toFixed(3)).join()} ${(r!.cut!.outer + r!.cut!.inner).toFixed(3)} ${r!.holes!.map((q) => q.hole.d.toFixed(3)).join()}`;
    };
    const cut = 320 + 6 * Math.PI;
    expect([put(1, -1), put(2, 1)]).toEqual([`6.000,60.000,100.000 ${cut.toFixed(3)} 6.000`, `12.000,120.000,200.000 ${(2 * cut).toFixed(3)} 12.000`]);
  });
});

/** 꼴 열일곱과 소재 일곱을 모두 지나는 가벼운 씨 */
const SEEDS = [33, 110, 83, 115, 78, 70];
