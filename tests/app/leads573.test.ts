/**
 * 573차 꼬리표의 지시선: 저장한 DXF · PDF를 앱의 코드가 아닌 읽개로 되읽어(tests/leadcheck.ts) 지시선이 다른 구멍 · 다른 지시선 · 글을 지나는지 센다. 지은 쪽이 구멍의 자리를 도면 좌표로 적어 두고,
 * 표의 X · Y로 꼬리표의 임자를 정한다. 576차부터 그래도 막힌 것은 한 번 꺾는다. 여기서는 적은 수만 돌고, 큰 견줌은 차수에서 한 번 따로 돌렸다(README)
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_DISPLAY } from '../../src/app/display';
import { load, save } from '../centercheck';
import { drilled } from '../holeText';
import { countLeads, type LeadCount, type LeadModel, owners, type P2, randomLeads, readLeadsDxf, readLeadsPdf } from '../leadcheck';
import { savePdf } from '../pdfcheck';
import { FreeText, pts } from '../solids';

/** 한 모델을 DXF와 PDF로 저장해 되읽은 것 */
const both = (m: LeadModel): LeadCount[] => {
  const r = save(m.d, m.what, m.n);
  const of = owners(m, r.dxf);
  return [countLeads(readLeadsDxf(m, r, of)), countLeads(readLeadsPdf(m, savePdf(m.d, m.what, m.ask, m.n), of))];
};
/** 다른 구멍 안에 놓였거나 지시선 없이 다른 구멍과 비기는 글, 다른 구멍에서 나온 지시선, 짝 없는 선, 읽지 못한 것 */
const lost = (c: LeadCount): number => c.inside + c.nearer + c.wrong + c.stray + c.lost;
/** 고치기 전에 지나던 것이 많던 씨와, 그때의 글자 높이 · 가장 먼 꼬리표(DXF · PDF, 종이 mm). 배치 일곱 · 방향 다섯을 모두 담는다 */
const SEEDS: [number, [number, number], [number, number]][] = [
  [6, [2.5, 8.51], [2.5, 15.03]],
  [12, [2.5, 19.58], [1.25, 16.48]],
  [21, [2.5, 32.96], [2.5, 25.36]],
  [79, [2.5, 25.35], [2.5, 19.57]],
  [80, [2.5, 1.67], [1.8, 18.26]],
  [92, [2.5, 19.5], [2.5, 15.03]],
  [102, [2.5, 2.51], [2.5, 19.58]],
];

describe('573차 지시선', () => {
  it('무작위: 지나는 것이 없고, 빠지는 꼬리표가 없고, 글자가 작아지거나 꼬리표가 멀어지지 않는다', () => {
    const bad: unknown[] = [];
    const seen = new Set<string>();
    let leads = 0;
    for (const [seed, ...was] of SEEDS) {
      const m = randomLeads(seed);
      for (const t of m.tags) seen.add(t);
      const holes = m.views.reduce((n, v) => n + v.pins.length, 0);
      for (const [k, c] of both(m).entries()) {
        leads += c.leads;
        if (c.holes + c.cross + c.words + lost(c) + c.heads || c.tags !== holes || Math.abs(c.h - was[k]![0]) > 0.01 || c.far > was[k]![1] + 0.01) bad.push({ seed, k, pins: holes, was: was[k], ...c });
      }
    }
    expect(bad).toEqual([]);
    expect(leads).toBeGreaterThan(150);
    expect(['줄', '두 줄', '격자', '엇갈린 줄', '피치원', '둥근 타공판', '흩어짐', '위', '세 그림 · 판 하나', '제1각법 · 판 셋', '단면', 'inch', '섞인 규격', '판 끝에 붙음', '용지 · 축척을 고름', '용지 저절로'].filter((x) => !seen.has(x))).toEqual([]);
  });
  it('다른 구멍을 지나는 것이 끝내 남은 도면에서만, 그 도면의 지시선마다 화살촉이 달린다', () => {
    const m = randomLeads(58);
    const [dxf, pdf] = both(m) as [LeadCount, LeadCount];
    // 고치기 전(다른 구멍 · 다른 지시선): DXF 19 · 35, PDF 15 · 25
    expect([dxf.holes > 0 && dxf.holes < 3, dxf.cross + dxf.words + lost(dxf), dxf.heads === dxf.leads && dxf.leads > 20]).toEqual([true, 0, true]);
    expect([pdf.holes, pdf.cross + pdf.words + lost(pdf), pdf.heads, pdf.leads > 10]).toEqual([0, 0, 0, true]);
  });
  it('576차: 곧은 지시선이 모두 막힌 구멍은 한 번 꺾어 나가고, 두 토막 모두 다른 구멍 · 제 구멍 · 다른 지시선 · 글을 지나지 않는다', () => {
    // 고치기 전에는 넷 모두 다른 구멍을 지나고, 그 도면의 지시선마다 화살촉이 달렸다
    const got = [86, 89, 93].flatMap((seed) => both(randomLeads(seed)));
    expect(got.map((c) => [c.holes, c.cross + c.words + lost(c), c.heads])).toEqual(got.map(() => [0, 0, 0]));
    expect(got.map((c) => c.bent)).toEqual([0, 1, 1, 0, 1, 1]);
  });
  it('간격만 다른 한 줄: 종이에서 8 mm면 모두 지시선 없이 곁에, 4 mm면 글이 이웃 구멍과 비겨 열둘 모두 지시선으로 — 서로도 다른 구멍도 지나지 않는다', () => {
    const row = (a: number): LeadModel => {
      const at = Array.from({ length: 12 }, (_, i): P2 => [20 + i * a, 100]);
      const w = new FreeText();
      w.product('판', [drilled(w, [40 + 11 * a, 200, 6], at.map(([x, y]) => [x, y, pts([3, 6], [3, 0])]))], w.context());
      return { d: load(w), what: { how: 'view', notes: true, holes: DEFAULT_DISPLAY }, n: [0, 0, 1], ask: { paper: 'A3', scale: 0.2 }, views: [{ name: '', pins: at.map(([x, y]) => ({ x, y, mouth: 3, r: 3 })) }], tags: new Set() };
    };
    const count = (c: LeadCount): number[] => [c.tags, c.leads, c.holes + c.cross + c.words + lost(c), c.heads];
    expect(count(both(row(40))[1]!)).toEqual([12, 0, 0, 0]);
    expect(count(both(row(20))[1]!)).toEqual([12, 12, 0, 0]);
  });
  it('고른 격자: 네 글자 꼬리표가 두 구멍의 한가운데에 끼던 것이 지시선으로 갈리고, 지시선을 단 것은 모두 제 구멍의 오른쪽 위에 놓인다(흩어지지 않는다)', () => {
    const at = Array.from({ length: 12 * 15 }, (_, i): P2 => [10 + (i % 15) * 10, 10 + Math.floor(i / 15) * 10]);
    const w = new FreeText();
    w.product('판', [drilled(w, [160, 130, 6], at.map(([x, y]) => [x, y, pts([2.5, 6], [2.5, 0])]))], w.context());
    const m: LeadModel = { d: load(w), what: { how: 'view', notes: true, holes: DEFAULT_DISPLAY }, n: [0, 0, 1], ask: { paper: 'A2', scale: 1 }, views: [{ name: '', pins: at.map(([x, y]) => ({ x, y, mouth: 2.5, r: 2.5 })) }], tags: new Set() };
    const page = readLeadsPdf(m, savePdf(m.d, m.what, m.ask, m.n), owners(m, save(m.d, m.what, m.n).dxf));
    const c = countLeads(page);
    expect([c.tags, c.holes + c.cross + c.words + lost(c), c.heads]).toEqual([180, 0, 0]);
    // 고치기 전에는 지시선이 하나도 없고 A100부터의 글이 옆 구멍과 비겼다
    const led = page.tags.filter((t) => page.leads.some((l) => l.tag === t.text));
    expect(led.length).toBeGreaterThan(50);
    expect(led.filter(({ box, pin }) => (box[0]! + box[2]!) / 2 < pin.x || (box[1]! + box[3]!) / 2 < pin.y).map((t) => t.text)).toEqual([]);
  });
});
