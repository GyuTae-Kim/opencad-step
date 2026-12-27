/**
 * 608차: 구멍에서 드릴 프로그램 짓기(src/app/drill.ts)와 도로 읽어 견주기(src/app/drillread.ts). 답은 지은 치수의 손셈이다. 무작위 견줌(표에서 지은 부품 수백 개를 따로 짠 읽개로)은 저장소에 넣지 않고 따로 돌렸다
 */
import { describe, expect, it } from 'vitest';
import { type DrillPart, type DrillUse, type HoleUse, tipOf, turnsOf, waysOf } from '../src/app/drill';
import { type Made, makeDrill, threadsFor } from '../src/app/drillask';
import { checkDrill, readDrill } from '../src/app/drillread';
import { Moved } from './centercheck';
import { bored, type Bored, drillOf, plainHole, toolBox, useWith } from './drillcheck';
import { pts } from './solids';
import type { P3 } from './stepText';

const n3 = (v: number): string => String(Number(v.toFixed(3)) + 0);
const words = { part: '판 plate-1', from: '+Z', x: '+X', origin: 'LOWER LEFT CORNER' };
const PLATE: [number, number][] = [[0, 0], [100, 0], [100, 20], [0, 20]];
/** 여는 면이 0인 막힌 원뿔 바닥(118°) */
const blind = (d: number, deep: number): Bored['prof'] => pts([d / 2, 0], [d / 2, -deep], [0, -deep - tipOf(d, 118)]);
/** 지은 일들: 「공구 @x,y z접근→끝」과 뺀 까닭 */
const run = (part: DrillPart, up: P3, more: Partial<DrillUse> = {}, pick: (tag: string) => HoleUse = () => plainHole): { m: Made; lines: string[] } => {
  const box = toolBox();
  const m = makeDrill(part, useWith(up, turnsOf(part.rim, up)[0]!, { centre: false, ...more }), (i) => pick(part.holes[i]!.tag), box, words, () => true);
  const name = new Map(m.plan.tools.map((t) => [box(t).no, t.key]));
  return { m, lines: [...(m.text ? readDrill(m.text).strokes.map((s) => `${name.get(s.tool)} @${n3(s.x)},${n3(s.y)} ${n3(s.r)}→${n3(s.z)}`) : []), ...[...m.plan.skips].map(([i, s]) => `${part.holes[i]!.tag} 뺌 ${s.why}`), ...(m.check?.faults.map((f) => `어긋남 ${f.why}`) ?? [])] };
};

/** 글의 주석에서 그 공구의 번호 */
const toolNo = (m: Made, key: string): number => Number(m.text!.split('\r\n').filter((l) => /^\(T\d+ /.test(l))[m.plan.tools.findIndex((t) => t.key === key)]!.match(/T(\d+)/)![1]);

describe('608차 드릴 프로그램', () => {
  const holes: Bored[] = [
    // 위(변 2는 오른쪽 위에서 왼쪽으로): 관통 Ø6 · 막힌 Ø10 · 카운터보어 Ø16 × 6 · 접시 Ø12 × 90°, 밑: 막힌 Ø5, 옆: 막힌 Ø8
    { face: 2, at: [20, 15], prof: pts([3, 0], [3, -20]), to: 0 }, { face: 2, at: [40, 15], prof: blind(10, 10) }, { face: 2, at: [60, 15], prof: pts([8, 0], [8, -6], [4, -6], [4, -20]), to: 0 },
    { face: 2, at: [80, 15], prof: pts([6, 0], [3, -3], [3, -20]), to: 0 }, { face: 0, at: [50, 45], prof: blind(5, 8) }, { face: 1, at: [10, 30], prof: blind(8, 9) },
  ];
  const T = (d: number): number => tipOf(d, 118);

  it('위와 밑에서 뚫는 자리는 거울에 비치지 않고, 깊이는 드릴 끝과 더 나가는 길이까지다', () => {
    const { part } = drillOf((w) => bored(w, PLATE, 60, holes));
    expect(waysOf(part.holes).map((w) => `${w.up} ${w.n}`)).toEqual(['0,0,1 4', '0,0,-1 4', '1,0,0 1']);
    expect(run(part, [0, 0, 1]).lines).toEqual([
      `drill 6 @20,15 2→${n3(-21 - T(6))}`, `drill 6 @80,15 2→${n3(-21 - T(6))}`, `drill 8 @40,15 2→${n3(-21 - T(8))}`, `drill 10 @60,15 2→${n3(-10 - T(10))}`, 'bore 16 @40,15 2→-6', 'sink 90 @20,15 2→-6',
    ]);
    // 밑에서: X는 그대로, Y만 뒤집힌다. 반대쪽의 넓은 자리는 뚫지 않는다
    expect(run(part, [0, 0, -1]).lines).toEqual([`drill 5 @50,15 2→${n3(-8 - T(5))}`, `drill 6 @20,45 2→${n3(-21 - T(6))}`, `drill 6 @80,45 2→${n3(-21 - T(6))}`, `drill 8 @40,45 2→${n3(-21 - T(8))}`]);
    // 옆에서: Y가 +Z다. 원점을 그 구멍으로, Z0을 가장 낮은 데로
    expect([run(part, [1, 0, 0]).lines, run(part, [1, 0, 0], { origin: `hole:${part.holes.find((h) => Math.abs(h.d - 8) < 0.1 && !h.through)!.tag}`, zero: 'low' }).lines]).toEqual([[`drill 8 @30,10 2→${n3(-9 - T(8))}`], [`drill 8 @0,0 102→${n3(91 - T(8))}`]]);
  });

  it('돌려 놓고 거울에 비친 인치 부품도 놓인 모양 그대로 뚫는다', () => {
    const s = 1 / 25.4;
    const w = new Moved();
    const [c, q] = [Math.cos(0.7), Math.sin(0.7)];
    w.m = [[c, 0, q], [0, 1, 0], [-q, 0, c]] as typeof w.m;
    const small = holes.slice(0, 2).map((h): Bored => ({ ...h, at: [h.at[0] * s, h.at[1] * s], prof: h.prof.map(({ p }) => ({ p: [p[0] * s, p[1] * s] })) }));
    const { part } = drillOf((k) => bored(k, PLATE.map(([x, z]) => [x * s, z * s]), 60 * s, small), { unit: 'inch', w, matrix: [1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] });
    const { up } = waysOf(part.holes).find((v) => v.n === 2 && v.up[2] > 0)!;
    const got = run(part, up, { inch: true });
    // 거울이라 Y가 뒤집혀 15가 아니라 45다. 글은 인치 넷째 자리까지
    expect([got.m.check!.faults, got.m.text!.match(/^G2[01]/m)![0], got.lines.map((l) => l.split(' ')[2]!.replace('@', '').split(',').map((v) => Math.round(Number(v) * 100) / 100))]).toEqual([[], 'G20', [[80, 45], [60, 45]]]);
    expect(up.map((v) => Number(v.toFixed(6)))).toEqual([Number(q.toFixed(6)), 0, Number(c.toFixed(6))]);
  });

  it('뚫으면 안 되는 구멍은 까닭과 함께 뺀다: 뒤판 · 맞은편 날개 · 위에 덮인 살 · 한 축에 놓인 좁은 구멍', () => {
    // 두께 20에 온지름 18: 끝 3이 뒤로 나간다. 끝점을 깊이에 맞추면 1 mm가 남는다
    const thin = drillOf((w) => bored(w, PLATE, 40, [{ face: 2, at: [50, 20], prof: pts([5, 0], [5, -19], [0, -19]) }])).part;
    expect([run(thin, [0, 0, 1]).lines, run(thin, [0, 0, 1], { flat: 'point' }).lines]).toEqual([['A1 뺌 back'], ['drill 10 @50,20 2→-19']]);
    // ㄷ자: 위 날개 10, 틈 3, 아래 날개 10. Ø8의 끝 2.4 + 1은 틈을 넘는다. 아래 날개에 Ø8 구멍이 이어지면 둘 다 위에서부터 이송으로
    const C: [number, number][] = [[0, 0], [80, 0], [80, 10], [12, 10], [12, 13], [80, 13], [80, 23], [0, 23]];
    const upper: Bored = { face: 6, at: [30, 20], prof: pts([4, 0], [4, -10]), to: 4 };
    const lower = (d: number): Bored => ({ face: 2, at: [30, 20], prof: pts([d / 2, 0], [d / 2, -10]), to: 0 });
    const of = (...l: Bored[]): string[] => run(drillOf((w) => bored(w, C, 40, l)).part, [0, 0, 1]).lines;
    expect([of(upper), of(upper, lower(8)), of(upper, lower(8.1)), of(lower(8))]).toEqual([
      ['A1 뺌 far'], [`drill 8 @50,20 2→${n3(-11 - T(8))}`, `drill 8 @50,20 2→${n3(-24 - T(8))}`], ['B1 뺌 covered', `drill 8 @50,20 2→${n3(-11 - T(8))}`].reverse(), ['A1 뺌 covered'],
    ]);
  });

  it('각이 같은 접시 자리는 한 공구로 파되, 그 공구가 넓은 자리의 벽에 걸리는 데에는 제 크기의 공구를 따로 둔다', () => {
    // Ø16 × 90°와, Ø11 × 5인 넓은 자리의 바닥에 있는 Ø9 × 90°. 끝점은 8, 5 + 4.5
    const { part } = drillOf((w) => bored(w, PLATE, 60, [{ face: 2, at: [20, 15], prof: pts([8, 0], [3, -5], [3, -20]), to: 0 }, { face: 2, at: [60, 15], prof: pts([5.5, 0], [5.5, -5], [4.5, -5], [3, -6.5], [3, -20]), to: 0 }]));
    const { m, lines } = run(part, [0, 0, 1]);
    expect(lines.slice(2)).toEqual(['bore 11 @40,15 2→-5', 'sink 90 9 @40,15 2→-9.5', 'sink 90 @80,15 2→-8']);
    // 한 공구로 바꿔 쓰면 벽을 깎는다
    const box = toolBox();
    m.plan.tools.forEach(box);
    const tools = new Map(m.plan.tools.map((t) => [toolNo(m, t.key), { t: t.kind === 'sink' ? { ...t, d: 16 } : t, x: box(t) }]));
    expect(checkDrill(readDrill(m.text!), part, m.plan.frame, [0, 1], tools, useWith([0, 0, 1], [1, 0, 0], { centre: false }), () => plainHole).faults.map((f) => f.why)).toEqual(['gouge']);
  });

  it('나사: 맞는 밑구멍이면 회전수 × 피치로 탭을 내고, 작거나 크거나 얕으면 까닭을 말한다. 호칭으로 그린 구멍은 밑구멍으로 뚫는다', () => {
    const plate = (d: number): DrillPart => drillOf((w) => bored(w, [[0, 0], [60, 0], [60, 30], [0, 30]], 40, [{ face: 2, at: [30, 20], prof: blind(d, 20) }])).part;
    const M8 = threadsFor(6.8, false)[0]!;
    expect([M8.t.label, M8.fit, threadsFor(5.105, true)[0]!.t.label, threadsFor(8, false).find((x) => x.fit === 'nominal')!.t.label]).toEqual(['M8×1.25', 'core', '1/4-20', 'M8×1.25']);
    const tap = (d: number, deep: number | null): { m: Made; lines: string[] } => run(plate(d), [0, 0, 1], {}, () => ({ on: true, tap: M8.t, deep }));
    const good = tap(6.8, 14);
    expect(good.lines).toEqual([`drill 6.8 @30,20 2→${n3(-20 - T(6.8))}`, 'tap M8×1.25 @30,20 2→-17.75']);
    expect(good.m.text!.split('\r\n').filter((l) => /M29|G84/.test(l))).toEqual(['M29 S700', 'G98 G84 X30. Y20. Z-17.75 R2. F875. (A1)']);
    expect([tap(6.8, 17), tap(6.8, null), tap(6.5, 9), tap(7, 9), tap(8, 9)].map((x) => x.lines)).toEqual([['A1 뺌 deep'], ['A1 뺌 tapless'], ['A1 뺌 small'], ['A1 뺌 wide'], [`drill 6.75 @30,20 2→${n3(-20 - T(6.75))}`, 'tap M8×1.25 @30,20 2→-12.75']]);
  });

  it('글을 고치거나 좌표축이 거울이면 도로 읽을 때 걸린다', () => {
    const { part } = drillOf((w) => bored(w, PLATE, 60, holes));
    const use = useWith([0, 0, 1], [1, 0, 0]);
    const box = toolBox({ peck: 2.5 });
    const m = makeDrill(part, use, () => plainHole, box, words, () => true);
    expect([m.check, m.text!.split('\r\n').slice(0, 2), m.text!.match(/G83.*/)![0]]).toEqual([{ holes: 4, strokes: 10, faults: [] }, ['%', 'O1000 (PLATE-1)'], `G83 X20. Y15. Z${n3(-21 - T(6))} R2. Q2.5 F60. (${part.holes.find((h) => h.steps[0]?.kind === 'sink')!.tag})`]);
    const wants = part.holes.flatMap((h, i) => (Math.abs(h.out[2]) > 0.5 && (h.through || h.out[2] > 0) ? [i] : []));
    const tools = new Map(m.plan.tools.map((t) => [box(t).no!, { t, x: box(t) }]));
    const why = (text: string, frame = m.plan.frame): string => [...new Set(checkDrill(readDrill(text), part, frame, wants, tools, use, () => plainHole).faults.map((f) => f.why))].sort().join();
    const change = (a: string | RegExp, b: string): string => {
      const next = m.text!.replace(a, b);
      expect(next).not.toBe(m.text);
      return next;
    };
    expect([
      why(m.text!), why(change('X60. Y15. Z', 'X60.01 Y15. Z')), why(change(/X80\. Y15\./, 'X81. Y15.')), why(change('X20.', 'X20')), why(change('G21', 'G20')), why(change(' G80 ', ' ')), why(change(/\r\nG80\r\n/, '\r\n')), why(change('G43 H1', 'G43 H2')), why(change('Z-6. R2. P200', 'Z-6.1 R2. P200')),
      why(change('G98 G81', 'G99 G81')), why(change(/ M3\r\nG43 H1/, '\r\nG43 H1')), why(change('Z50. M8', 'Z-1. M8')), why(m.text!.replaceAll('R2.', 'R-1.')), why(m.text!, { ...m.plan.frame, y: [0, -1, 0] }),
    ]).toEqual([
      '', 'place', 'count,stray', 'count,read', 'count,read,stray', '', expect.stringContaining('read'), 'read', 'depth',
      expect.stringContaining('read'), 'read', expect.stringContaining('rapid'), expect.any(String), expect.stringContaining('frame'),
    ]);
  });
});
