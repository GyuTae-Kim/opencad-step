// @vitest-environment jsdom
/**
 * 603차의 작은 것들: 걸리는 부품의 CSV(hitcsv.ts)와 그 단추, 칠이 덮어 보이지 않는 바디는 강조하지 않기(hipaint.ts), 벤딩 표를 앞 판과 견준 줄(bendwas.ts · bendview.ts)
 */
import { describe, expect, it, vi } from 'vitest';
import { bendCompare } from '../../src/app/bendwas';
import { bendGroups, type BendTable, wasBits } from '../../src/app/bendview';
import { DEFAULT_DISPLAY, Fmt } from '../../src/app/display';
import type { StepDoc } from '../../src/app/doc';
import { fitAsk } from '../../src/app/fittable';
import { paintHi } from '../../src/app/hipaint';
import { clashCsv, moveCsv } from '../../src/app/hitcsv';
import type { InterferencePair } from '../../src/app/interference';
import type { MotionAnswer } from '../../src/app/movesweep';
import { interferenceView } from '../../src/app/panelview';
import type { Revision } from '../../src/app/revise';
import { readTube } from '../../src/app/tubes';
import { Kit, plate } from '../fitcheck';
import { tube, type TubeSpec } from '../tubetext';

const f = new Fmt('mm', DEFAULT_DISPLAY, 'ko-KR');
const cm = new Fmt('mm', { ...DEFAULT_DISPLAY, unit: 'cm' } as never, 'ko-KR');
const linesOf = (x: { text: unknown }): string[] => String(x.text).replace(/^\ufeff/, '').trim().split('\r\n');

describe('603차 작은 고침', () => {
  const k = new Kit().add('판', plate([10, 10, 2])).add('핀', plate([4, 4, 9]), [0, 0, 1]);
  const d = { ...k.load(), name: 'a.step', items: null } as unknown as StepDoc;
  const [a, b] = d.scene.meshes.map((m) => m.id) as [string, string];
  const pairs: InterferencePair[] = [
    { a, b, count: 12, trisA: [], trisB: [], volume: 16, volumeErr: 0.25 },
    { a: b, b: a, count: 0, trisA: [], trisB: [], inside: true },
    { a, b, count: 3, trisA: [], trisB: [], snug: true },
  ];

  it('간섭 쌍의 CSV: 쌍마다 한 줄, 구하지 못한 부피는 비우고 값은 화면의 단위로', () => {
    expect(linesOf(clashCsv(d, pairs, f))).toEqual(['번호,부품 1,부품 2,종류,교차하는 삼각형 쌍 수,겹친 부피 (mm³),어림의 오차 (mm³)', '1,판,핀,간섭,12,16,0.25', '2,핀,판,안에 듦,,,', '3,판,핀,꼭 맞음?,3,,']);
    expect(linesOf(clashCsv(d, pairs, cm))[1]).toBe(`1,판,핀,간섭,12,${16 * cm.factor ** 3},${0.25 * cm.factor ** 3}`);
    // 단추는 검사가 끝났고 찾은 쌍이 있을 때만
    const shown = (running: boolean, l: InterferencePair[]): boolean => {
      const doc = { ...d, interference: { running, done: 1, total: 1, result: { pairs: l, tested: 1, ms: 1 } } } as unknown as StepDoc;
      return [...interferenceView(doc, { fmt: f } as never).querySelectorAll('button')].some((x) => x.textContent === 'CSV로 저장');
    };
    expect([shown(false, pairs), shown(true, pairs), shown(false, [])]).toEqual([true, false, false]);
  });

  it('움직여 보기의 CSV: 걸리는 데와 틈마다 한 줄, 뒤쪽 자세는 음수 그대로', () => {
    const answer = {
      up: { hits: [{ a: 0, b: 1, s: 32.5, at: [1, 2, 3], fa: 0, fb: 2, approx: true }], near: null },
      down: { hits: [], near: { a: 0, b: 1, d: 0.75, s: -10, p: [0, 0, 0], q: [4, 5, 6] } },
      tol: 0, held: [], touch: [],
    } as unknown as MotionAnswer;
    expect(linesOf(moveCsv(d, answer, true, [a, b], (_, face) => `#${face}`, f))).toEqual([
      '움직인 쪽,종류,돌린 각 (°),움직이는 부품,걸리는 부품,면 1,면 2,틈 (mm),X (mm),Y (mm),Z (mm),비고',
      '앞쪽,걸림,32.5,판,핀,#0,#2,,1,2,3,식이 없는 굽은 면이라 어림값',
      '뒤쪽,가장 가까워지는 틈,-10,판,핀,,,0.75,4,5,6,',
    ]);
  });

  it('칠이 덮어 불투명도가 0인 바디는 강조하지 않는다(강조하면 칠의 모서리 선이 토막마다 반씩 빠진다)', () => {
    const v = { highlight: vi.fn(), highlightRanges: vi.fn(), setHighlightSegments: vi.fn(), itemLook: (id: string) => (id === 'a' ? { opacity: 0, pickable: true } : id === 'b' ? { opacity: 0.5, pickable: true } : null) };
    paintHi(v as never, { ids: ['a', 'b', 'c'] });
    paintHi(v as never, { ids: ['a'] });
    expect(v.highlight.mock.calls).toEqual([[['b', 'c']], [null]]);
  });

  it('벤딩 표를 앞 판과 견준 줄: 달라진 굽힘과 개수, 새 부품, 앞 판에만 있는 것', () => {
    const bend = (angle: number, r: number, roll = 0): TubeSpec['bends'][number] => ({ angle, r, roll });
    const docOf = (list: [string, TubeSpec, number][]): StepDoc => {
      const kit = new Kit();
      list.forEach(([name, spec, n], i) => {
        const p = kit.part(name, (w) => tube(w, spec));
        for (let j = 0; j < n; j++) kit.put(p, [0, i * 500, j * 500]);
      });
      return { ...kit.load(), name: 'b.step', density: null } as unknown as StepDoc;
    };
    const rail: TubeSpec = { d: 20, wall: 2, straights: [80, 50, 120], bends: [bend(90, 40), bend(60, 40, 90)] };
    const [now, was] = [docOf([['난간', { ...rail, bends: [bend(90, 40), bend(45, 40, 90)] }, 2], ['고리', { ...rail, d: 12, wall: 1 }, 1]]), docOf([['난간', rail, 1], ['옛 관', { ...rail, d: 30 }, 1]])];
    const tubesOf = (x: StepDoc) => {
      const { ask, ids } = fitAsk(x, () => true);
      return { ids, seatOf: ask.seats.map((s) => s.shape), result: ask.shapes.map((s) => readTube({ ...s, mm: 1 })) };
    };
    const [p, q] = [tubesOf(now), tubesOf(was)];
    const side = new Map(p.ids.map((id, i) => [id, { no: i < 2 ? 1 : 2, name: '', body: 0 }]));
    const t = bendGroups(p.result, p.ids, p.seatOf, now, side) as BendTable;
    const kinds = new Map([[1, { was: { no: 1 } }], [2, { was: null }]]) as unknown as Revision['kinds'];
    const x = bendCompare(t, now, { name: 'b.step', doc: was, kinds }, q.result, q);
    const st = { use: { stretch: null, spring: null, grip: null }, was: x };
    expect(t.groups.map((g) => wasBits(g, st, f, 0.01))).toEqual([
      [['굽힘 2의 각', '60° → 45°'], ['자를 길이', `${f.lenNum(250 + (100 * Math.PI) / 3)} → ${f.lenNum(250 + 30 * Math.PI)}`], ['개수', '1 → 2']],
      [['새 부품입니다.']],
    ]);
    expect(x.gone.map((g) => g.sides[0]!.name)).toEqual(['옛 관']);
  });
});
