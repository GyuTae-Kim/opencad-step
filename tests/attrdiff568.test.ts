/**
 * 568차: 모양은 같은데 치수 · 공차 · 데이텀 · 색 · 재질 · 속성이 달라진 것(src/attrdiff.ts · facetags.ts, 부르는 쪽 compareparts.ts). 화면은 tests/app/comparespec568.test.ts.
 *
 * 답은 손질에서 바로 적는다(speccheck.ts). 손으로 답을 아는 칸을 표로 두고, 손질 종류 × 붙은 곳 × 자리 × 단위 × 개체 차례를 섞은 무작위를 골라 견준다(2,000개를 견준 것은 저장소 밖에서 한 번).
 */
import { describe, expect, it } from 'vitest';
import type { CompareResult } from '../src/compareparts';
import { KINDS, type Node, NONE, shift, write } from './comparecheck';
import { diffs, panel, shaft, type Tagged } from './facecheck';
import { rng } from './mutate';
import { rot } from './sameForms';
import { compareSpec, dress, type Mark, part, type Pen, type Spec, specRows, specScenario, specsOf } from './speccheck';
import { cube, StepText } from './stepText';

const plateOf = (b: number, H = 10): Tagged => panel({ size: [60, 40, H], corner: [0, 0, 0, 0], bores: [{ id: 'a', at: [15, 20], r: 3 }, { id: 'b', at: [b, 25], r: 4, deep: 5 }] });
const P = plateOf(45);
const WALL = P.tags.filter((t) => t.startsWith('구멍 a'));
const DEEP = P.tags.filter((t) => t.startsWith('구멍 b'));
const MARKS: Mark[] = [
  { type: 'DIMENSIONAL_SIZE', name: 'diameter', at: WALL, value: 6, tol: [-0.05, 0.1] },
  { type: 'DIMENSIONAL_SIZE', name: 'diameter', at: DEEP, value: 8, fit: 'H7' },
  { type: 'DIMENSIONAL_LOCATION', name: 'linear distance', at: ['왼쪽', '오른쪽'], value: 60, tol: [-0.1, 0.1] },
  { type: 'FLATNESS_TOLERANCE', at: ['위'], value: 0.05 },
  { type: 'POSITION_TOLERANCE', at: WALL, value: 0.1, datums: ['A', 'B'] },
  { type: 'datum', at: ['바닥'], letter: 'A' },
  { type: 'datum', at: ['왼쪽'], letter: 'B' },
];
const GREY = [0.5, 0.5, 0.5];
const S: Spec = { marks: MARKS, colors: { '': GREY, 위: [1, 0, 0] }, material: 'AL6061', rho: 2700, items: [['Finish', 'Anodize']], drawn: ['dim 1', 'note'] };
const ed = (i: number, m: Partial<Mark>): Mark[] => MARKS.map((x, k) => (k === i ? { ...x, ...m } : x));
const one = (s: Spec, t = P, pen: Pen = {}): Node => part('판', t, s, undefined, pen);
const run = (a: Node, b: Node, fa = {}, fb = {}): CompareResult => compareSpec(write(a, fa), write(b, fb));
/** 줄들과 그대로인 부품의 수 */
const told = (a: Node, b: Node): [string[], number] => {
  const c = run(a, b);
  return [specsOf(c), c.same];
};
/** 표: 이름 → 나온 것이 답과 다른 칸 */
const wrong = (table: Record<string, [got: string[] | [string[], number], want: string[] | [string[], number]]>): Record<string, unknown> =>
  Object.fromEntries(Object.entries(table).filter(([, [g, w]]) => JSON.stringify(g) !== JSON.stringify(w)).map(([k, [g]]) => [k, g]));

describe('568차: 부품 하나의 손질마다', () => {
  it('바뀐 몫을 말하고(값 · 공차 · 데이텀 · 종류 · 붙은 면 · 색 · 재질 · 속성), 모양이 같으면 「spec」 줄 하나다', () => {
    const spec = (s: Partial<Spec>, t = P): string[] => specsOf(run(one(S), one({ ...S, ...s }, t)));
    expect(
      wrong({
        그대로: [spec({}), []],
        값: [spec({ marks: ed(0, { value: 6.1 }) }), ['spec 판: size diameter [6 mm]>[6.1 mm]']],
        '아래위 공차': [spec({ marks: ed(0, { tol: [-0.05, 0.2] }) }), ['spec 판: size diameter 공차 [+0.1/-0.05 mm]>[+0.2/-0.05 mm]']],
        '± 공차': [spec({ marks: ed(2, { tol: [-0.05, 0.05] }) }), ['spec 판: location linear distance 공차 [±0.1 mm]>[±0.05 mm]']],
        '공차를 지움': [spec({ marks: ed(0, { tol: undefined }) }), ['spec 판: size diameter 공차 [+0.1/-0.05 mm]>[]']],
        끼움: [spec({ marks: ed(1, { fit: 'H8' }) }), ['spec 판: size diameter 공차 [H7]>[H8]']],
        글: [spec({ marks: ed(1, { note: 'THRU' }) }), ['spec 판: size diameter [8 mm]>[8 mm (THRU)]']],
        '기하 공차의 크기': [spec({ marks: ed(3, { value: 0.02 }) }), ['spec 판: flatness [0.05 mm]>[0.02 mm]']],
        '공차 수정자': [spec({ marks: ed(4, { mod: 'MAXIMUM_MATERIAL_REQUIREMENT' }) }), ['spec 판: position [0.1 mm]>[0.1 mm Ⓜ]']],
        '데이텀 차례': [spec({ marks: ed(4, { datums: ['B', 'A'] }) }), ['spec 판: position 데이텀 [A|B]>[B|A]']],
        '공차의 종류': [spec({ marks: ed(3, { type: 'SURFACE_PROFILE_TOLERANCE' }) }), ['spec 판: flatness gone [0.05 mm] | surface_profile new [0.05 mm]']],
        '붙은 면이 늚': [spec({ marks: ed(3, { at: ['위', '바닥'] }) }), ['spec 판: flatness 면수 [1]>[2]']],
        '다른 면에 비슷한 것': [spec({ marks: ed(3, { at: ['바닥'] }) }), ['spec 판: flatness gone [0.05 mm] | flatness new [0.05 mm]']],
        '데이텀이 다른 면에': [spec({ marks: ed(6, { at: ['앞'] }) }), ['spec 판: datum place [B]']],
        뺌: [spec({ marks: MARKS.filter((_, i) => i !== 1) }), ['spec 판: size diameter gone [8 mm H7]']],
        '면 색': [spec({ colors: { '': GREY, 위: [0, 0, 1], 앞: [0, 1, 0] } }), ['spec 판: color 면1 [#808080]>[#00FF00] | color 면1 [#FF0000]>[#0000FF]']],
        투명: [spec({ colors: { '': GREY, 위: [1, 0, 0, 0.5] } }), ['spec 판: color 면1 [#FF0000]>[#FF0000 50%]']],
        '재질 · 밀도 · 속성': [spec({ material: 'SUS304', rho: 7930, items: [['Finish', 'None'], ['Maker', 'X']] }), ['spec 판: material [AL6061]>[SUS304] | density 2700>7930 | prop Finish [Anodize]>[None] | prop Maker new [X]']],
        '표현 PMI': [spec({ drawn: ['dim 1'] }), ['spec 판: drawn many 2>1 [note]>[]']],
        '모양과 공차를 함께': [spec({ marks: ed(3, { value: 0.02 }) }, plateOf(48)), ['changed 판: flatness [0.05 mm]>[0.02 mm]']],
      }),
    ).toEqual({});
  });

  it('같은 값을 다르게 적은 것은 같다: 단위 · 소수 자리 · ± 공차와 위아래 한계 · 개체 차례. 조금 다른 값은 다르다', () => {
    const pens: [string, Pen][] = [['inch 온자리', { unit: 'inch' }], ['inch 4자리', { unit: 'inch', digits: 4 }], ['m', { unit: 'm' }], ['mm 3자리', { digits: 3 }]];
    expect(
      wrong({
        ...Object.fromEntries(pens.flatMap(([n, p]) => [[n, [told(one(S), one(S, P, p)), [[], 1]]], [`${n}(거꾸로)`, [told(one(S, P, p), one(S)), [[], 1]]]] as const)),
        '도면째 inch · 섞음': [specsOf(run(one(S), one(S, P, { unit: 'inch', digits: 5 }), {}, { unit: 'inch', mix: rng(5) })), []],
        '한계로 적음': [specsOf(run(one(S), one({ ...S, marks: ed(0, { tol: undefined, value: undefined, limits: [5.95, 6.1] }) }))), []],
        '25와 25.002': [specsOf(run(one({ marks: [{ ...MARKS[2]!, value: 25 }] }), one({ marks: [{ ...MARKS[2]!, value: 25.002 }] }))), ['spec 판: location linear distance [25 mm]>[25.002 mm]']],
        // 네 자리까지 같아도 긴 치수에서는 0.5 mm 가까이 다를 수 있다
        '긴 치수의 작은 차이': [specsOf(run(one({ marks: [{ ...MARKS[2]!, value: 1008 }] }), one({ marks: [{ ...MARKS[2]!, value: 1007.500019 }] }))), ['spec 판: location linear distance [1008 mm]>[1007.500019 mm]']],
        '긴 치수의 작은 차이(인치로)': [specsOf(run(one({ marks: [{ ...MARKS[2]!, value: 2400, tol: undefined }] }), one({ marks: [{ ...MARKS[2]!, value: 2399.54, tol: undefined }] }, P, { unit: 'inch', digits: 2 }))), ['spec 판: location linear distance [2400 mm]>[94.47 in]']],
        '긴 치수를 인치 둘째 자리로': [specsOf(run(one({ marks: [{ ...MARKS[2]!, value: 2400, tol: undefined }] }), one({ marks: [{ ...MARKS[2]!, value: 2400, tol: undefined }] }, P, { unit: 'inch', digits: 2 }))), []],
        'inch로 적고 공차를 바꿈': [specsOf(run(one(S), one({ ...S, marks: ed(0, { tol: [-0.05, 0.2] }) }, P, { unit: 'inch', digits: 4 }))), ['spec 판: size diameter 공차 [+0.1/-0.05 mm]>[+0.0079/-0.002 in]']],
        '색 반올림': [specsOf(run(one({ colors: { 위: [0.501961, 0, 0] } }), one({ colors: { 위: [0.5, 0, 0] } }))), []],
      }),
    ).toEqual({});
  });

  it('짝이 갈리지 않으면 지어내지 않고 앞뒤 값을 모두 적는다. 같은 말은 한 줄로 센다', () => {
    const walls = (...v: number[]): Spec => ({ marks: v.map((x) => ({ type: 'DIMENSIONAL_SIZE', name: 'diameter', at: WALL, value: x })) });
    const free = (v: number): Spec => ({ marks: [{ type: 'DIMENSIONAL_SIZE', name: 'length', at: [], value: v }] });
    const both = (v: number): Spec => ({ marks: ['위', '바닥'].map((f) => ({ type: 'FLATNESS_TOLERANCE', at: [f], value: v })) });
    expect(
      wrong({
        '한 면의 둘 가운데 하나': [specsOf(run(one(walls(6, 6.5)), one(walls(6, 6.7)))), ['spec 판: size diameter [6.5 mm]>[6.7 mm]']],
        '한 면의 둘 모두': [specsOf(run(one(walls(6, 6.5)), one(walls(6.1, 6.7)))), ['spec 판: size diameter many 2>2 [6 mm, 6.5 mm]>[6.1 mm, 6.7 mm]']],
        '한 면의 둘 → 셋': [specsOf(run(one(walls(6, 6.5)), one(walls(6.1, 6.7, 7)))), ['spec 판: size diameter many 2>3 [6 mm, 6.5 mm]>[6.1 mm, 6.7 mm, 7 mm]']],
        '붙은 면을 모름': [specsOf(run(one(free(90)), one(free(91)))), ['spec 판: size length many 1>1 면 모름 [90 mm]>[91 mm]']],
        '면마다 같은 말': [specsOf(run(one(both(0.05)), one(both(0.03)))), ['spec 판: flatness ×2 [0.05 mm]>[0.03 mm]']],
      }),
    ).toEqual({});
  });
});

describe('568차: 놓인 자리와 부품의 꼴', () => {
  const stand = (...kids: Node[]): Node => ({ name: '조립', kids: [...kids, part('추', shaft({ steps: [[5, 10], [8, 30]] }), {}, shift(300, 0, 0)), part('추2', shaft({ steps: [[6, 10], [9, 33]] }), {}, shift(400, 0, 0))] });
  const B: Spec = { marks: [MARKS[0]!, MARKS[3]!], colors: { '': GREY, 위: [1, 0, 0] } };
  const at = (deg: number, x: number, y: number, z: number): Node['at'] => ({ ...rot(2, deg), t: [x, y, z] });

  it('옮기고 돌린 부품 · 여러 번 놓인 부품 · 대칭인 부품 · 거울상', () => {
    const thin = { ...B, marks: [MARKS[0]!, { ...MARKS[3]!, value: 0.02 }] };
    const square = panel({ size: [40, 40, 10], corner: [0, 0, 0, 0], bores: [{ id: 'a', at: [20, 20], r: 3 }] });
    const side = (v: number, f = '앞'): Spec => ({ marks: [{ type: 'FLATNESS_TOLERANCE', at: [f], value: v }], colors: { 앞: [1, 0, 0] } });
    const mirrored = panel({ size: [60, 40, 10], corner: [0, 0, 0, 0], bores: [{ id: 'a', at: [45, 20], r: 3 }, { id: 'b', at: [15, 25], r: 4, deep: 5 }] });
    expect(
      wrong({
        '셋 가운데 하나를 옮김': [told(stand(part('판', P, B, NONE), part('판', P, B, shift(0, 0, 50)), part('판', P, B, shift(0, 0, 100))), stand(part('판', P, thin, at(30, 5, 0, 0)), part('판', P, thin, shift(0, 0, 50)), part('판', P, thin, shift(0, 0, 100)))), [['spec 판 ×2: flatness [0.05 mm]>[0.02 mm]', 'moved 판: flatness [0.05 mm]>[0.02 mm]'], 2]],
        '하나만 옮기고 값은 그대로': [told(stand(part('판', P, B, NONE)), stand(part('판', P, B, at(90, 5, 0, 0)))), [['moved 판'], 2]],
        // 정사각 판을 90° 돌려 놓으면 어느 옆면인지 정할 수 없다: 공차가 붙은 면끼리 겹치는 쪽으로
        '대칭을 돌림': [told(stand(part('판', square, side(0.05), NONE)), stand(part('판', square, side(0.05), at(90, 90, 0, 5)))), [['moved 판'], 2]],
        '대칭을 돌리고 값도': [told(stand(part('판', square, side(0.05), NONE)), stand(part('판', square, side(0.07), at(90, 90, 0, 5)))), [['moved 판: flatness [0.05 mm]>[0.07 mm]'], 2]],
        // 제자리면 대칭이어도 다른 면이다
        '대칭 제자리 다른 면': [told(stand(part('판', square, side(0.05), NONE)), stand(part('판', square, side(0.05, '뒤'), NONE))), [['spec 판: flatness gone [0.05 mm] | flatness new [0.05 mm]'], 2]],
        // 거울상은 면을 이을 수 없다: 값이 그대로인 것은 말하지 않고, 바뀐 것은 짝 없이
        거울상: [told(stand(part('판', P, B, NONE)), stand(part('판', mirrored, B, NONE))), [['changed 판'], 2]],
        '거울상과 값': [told(stand(part('판', P, B, NONE)), stand(part('판', mirrored, thin, NONE))), [['changed 판: flatness many 1>1 면 모름 [0.05 mm]>[0.02 mm]'], 2]],
      }),
    ).toEqual({});
  });

  it('견주지 못하는 형상 · 바디 여럿인 부품 · 하위 조립 · 조립에 붙은 것 · 놓인 자리의 색', () => {
    const odd = (k: string, v: number, m: string): Node => ({ name: k, solid: KINDS[k]!.make(0), dress: dress({ marks: [{ type: 'DIMENSIONAL_SIZE', name: 'd', at: [], value: v }], material: m }, []), at: NONE });
    const two = (s: Spec, dx = 0): Node => ({ name: '둘', at: NONE, solid: (w) => [cube(w, 20, [90 + dx, 0, 0]).solid, P.solid(w) as number], dress: dress(s, P.tags) });
    const wide = { ...B, marks: [{ ...MARKS[0]!, value: 6.2 }, MARKS[3]!] };
    const kit = (s: Spec, dx: number, own: Spec): Node => stand({ name: '묶음', at: shift(dx, 0, 0), kids: [part('판', P, s, NONE), part('판', P, s, shift(0, 0, 50))], dress: dress(own, []) }, ...[1, 2, 3].map((i) => part(`축${i}`, shaft({ steps: [[4 + i, 10], [9 + i, 40]] }), {}, shift(500 + 100 * i, 0, 0))));
    const gap = (v: number): Spec => ({ marks: [{ type: 'DIMENSIONAL_LOCATION', name: 'gap', at: ['판/0', '추/0'], value: v }] });
    const top = (v: number): Node => ({ ...stand(part('판', P, B, NONE)), dress: dress(gap(v), []) });
    // 놓인 자리마다 덮어 적은 색: 둘째 자리만
    const placed = (rgb: [number, number, number]): string => {
      const w = new StepText();
      const ctx = w.context();
      const { solid } = cube(w, 10);
      const base = w.color(solid, [0, 0, 1]);
      const p = w.product('상자', [solid], ctx);
      const seats = [w.ax2([0, 0, 0]), w.ax2([50, 0, 0])];
      const root = w.product('조립', seats, ctx, 'SHAPE_REPRESENTATION');
      const [, use] = seats.map((s, i) => w.place(root, p, s, `상자-${i}`));
      const over = w.color(solid, rgb);
      const psa = /STYLED_ITEM\('color',\((#\d+)\)/.exec(w.toString().split('\n').find((l) => l.startsWith(`#${over}=`))!)![1]!;
      w.add('CONTEXT_DEPENDENT_OVER_RIDING_STYLED_ITEM', `'',(${psa}),#${p.rep},#${base},(#${use! + 2})`);
      return w.toString().replace(new RegExp(`^#${over}=.*$`, 'm'), '');
    };
    const seat = compareSpec(placed([1, 0, 0]), placed([0, 1, 0]));
    expect(
      wrong({
        삼각형뿐: [told(stand(odd('그물', 6, 'A')), stand(odd('그물', 7, 'B'))), [['unknown 그물: size d many 1>1 면 모름 [6 mm]>[7 mm] | material [A]>[B]'], 2]],
        선뿐: [told(stand(odd('선', 6, 'A')), stand(odd('선', 6, 'B'))), [['unknown 선: material [A]>[B]'], 2]],
        '바디 둘': [told(stand(two(B)), stand(two(wide))), [['spec 둘: size diameter [6 mm]>[6.2 mm]'], 2]],
        '바디 둘, 하나를 옮김': [told(stand(two(B)), stand(two(wide, 4))), [['spec 둘: size diameter [6 mm]>[6.2 mm]', 'moved 둘 / cube'], 2]],
        // 파일에 부품이 하나면 바디를 센다: 치수가 붙은 판은 그대로가 아니고, 재질은 부품의 것이라 어느 바디도 그대로가 아니다
        '홀로 바디 둘': [told(two(B), two(wide)), [['spec 둘: size diameter [6 mm]>[6.2 mm]'], 1]],
        '홀로 바디 둘, 재질': [told(two(B), two({ ...B, material: 'X' })), [['spec 둘: material []>[X]'], 0]],
        '하위 조립째 옮기고 값도': [told(kit(B, 0, {}), kit(wide, 20, {})), [['spec 판 ×2: size diameter [6 mm]>[6.2 mm]', 'moved 묶음'], 5]],
        '하위 조립의 속성': [told(kit(B, 0, { items: [['Rev', 'A']] }), kit(B, 0, { items: [['Rev', 'B']], material: 'kit' })), [['spec 조립 묶음: material []>[kit] | prop Rev [A]>[B]'], 7]],
        '두 부품에 걸친 치수': [told(top(150), top(151)), [['spec 조립 조립: location gap [150 mm]>[151 mm]'], 3]],
        '놓인 자리의 색': [[specsOf(seat), seat.same], [['spec 상자: color 전체 [#FF0000]>[#00FF00]'], 1]],
      }),
    ).toEqual({});
  });

  it('붙은 면을 지금 문서에서 짚고(빠진 것은 그 면이 남아 있을 때만), 그 상자를 mm로 낸다', () => {
    const c = run(one(S), one({ ...S, marks: [...ed(3, { value: 0.02 }).filter((_, i) => i !== 1), { type: 'FLATNESS_TOLERANCE', at: ['앞'], value: 0.2 }] }, P, {}), {}, { unit: 'inch' });
    const [row] = c.rows;
    const at = (row!.spec ?? []).map((l) => [l.op ?? '', l.now.map(([, f]) => P.tags[f]).sort().join(' '), l.box?.map((p) => p.map((v) => Math.round(v) + 0).join(' ')).join(' ~ ')]);
    expect(at.sort()).toEqual([
      ['', '위', '0 0 10 ~ 60 40 10'],
      ['gone', [...DEEP].sort().join(' '), '41 21 5 ~ 49 29 10'],
      ['new', '앞', '0 0 0 ~ 60 0 10'],
    ]);
    // 모양이 바뀐 부품은 달라진 면을 한 번만 셈한다: 견주며 얻은 것을 고른 줄이 다시 쓴다
    const [d] = diffs(write(one(S)), write(one(S, plateOf(48))));
    expect([d!.pair.diff?.lines.length, d!.pair.diff?.lines.length === d!.d.lines.length]).toEqual([1, true]);
  });
});

/** 앞의 17개가 표의 칸을 모두 두 번씩 덮는다 */
const SEEDS = [296, 236, 380, 320, 134, 12, 219, 67, 166, 77, 255, 369, 123, 294, 366, 238, 26, 1, 2, 3, 5, 8, 13, 20, 21, 34, 49, 55, 87, 89, 108, 111];
const TAGS = [
  '값', '공차', '공차 종류', '글', '데이텀 차례', '데이텀 글자', '데이텀 자리', '붙은 면 늘림', '뺌', '더함', '지우고 다른 면에', '그림 PMI', '면 색', '입체 색', '색 지움', '재질', '밀도', '속성',
  '면 하나', '면 여럿', '붙은 면 없음', '조립 PMI 그대로', '조립 PMI 값', '조립 PMI 뺌', '조립 PMI 붙은 데 없는 것', '부품 하나', '여러 번 놓임', '옮김', '돌림', '전체 옮김',
  ...['그대로', '구멍 옮김', '구멍 더함', '구멍 뺌', '지름', '두께', '모서리'].map((x) => `모양 ${x}`),
  ...['앞', '지금'].flatMap((x) => ['mm', 'inch', '좌표에 바로', 'PMI mm 온자리', 'PMI mm 3자리', 'PMI inch 온자리', 'PMI inch 4자리', 'PMI m 온자리'].map((y) => `${x} ${y}`)),
];

describe('568차: 무작위', () => {
  it('손질 · 붙은 곳 · 자리 · 단위 · 차례를 섞은 파일마다 손질한 것만 빠짐없이 말한다', () => {
    const bad: string[] = [];
    const seen = new Set<string>();
    let [n, lines] = [0, 0];
    for (const s of SEEDS) {
      const x = specScenario(rng(s));
      const c = compareSpec(x.a, x.b);
      const got = specRows(c);
      n++;
      lines += x.want.length;
      x.tags.forEach((t) => seen.add(t));
      const off = [...x.want.filter((w) => !got.includes(w)).map((w) => `없음 ${w}`), ...got.filter((w) => !x.want.includes(w)).map((w) => `더함 ${w}`), ...(c.same === x.same && got.length === x.want.length ? [] : [`그대로 ${c.same}/${x.same}`])];
      if (off.length) bad.push(`씨앗 ${s} ${x.tags.join(' ')}: ${off.join(' / ')}`);
    }
    expect(bad).toEqual([]);
    // 뺀 것 없이 모두 견줬고, 표의 칸이 모두 있다
    expect([n, lines > 60]).toEqual([SEEDS.length, true]);
    expect(TAGS.filter((t) => !seen.has(t))).toEqual([]);
  });
});
