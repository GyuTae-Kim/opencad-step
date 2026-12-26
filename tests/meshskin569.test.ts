/**
 * 569차: 삼각형으로만 적은 형상(TESSELLATED_SOLID · TESSELLATED_SHELL)의 견주기(src/meshskin.ts · shapesame.ts · compareparts.ts · app/comparejob.ts). 화면은 tests/app/compareview566.test.ts.
 *
 * 답은 손질에서 바로 적는다(skincheck.ts): 같은 부품을 삼각형으로 나누되 평평한 면의 나눔 · 차례 · 적는 꼴 · 단위 · 자리를 달리해 쓰고, 아는 손질을 준다.
 * 바뀐 것이 빠지지 않는지와 바뀌지 않은 것이 끼지 않는지를 함께 본다(큰 무작위는 저장소 밖에서 한 번)
 */
import { describe, expect, it } from 'vitest';
import { compareFiles, type RowDetail } from '../src/app/comparejob';
import { type ChangedPair, compareParts, type CompareResult, type Side, skinDiff } from '../src/compareparts';
import type { V3 } from '../src/math';
import { compare, type Form, KINDS, type Node, NONE, plate, shift, side, told, write } from './comparecheck';
import { panel, type Tagged } from './facecheck';
import { rng } from './projectcheck';
import { mulMM, rot } from './sameForms';
import { revolve } from './solids';
import { board, inked, type Pen, recut, skinTrial, type Solid, type Soup, soupOf } from './skincheck';
import { compareSpec, type Mark, part, type Spec, specsOf } from './speccheck';

const R = rng(569);
const cubeAt = (x: number): Node => ({ name: '곁', solid: KINDS['상자']!.make(0), at: shift(x, 0, 0) });
/** 판과 그대로인 상자 하나(둘레) */
const kit = (solid: Node['solid'], at = NONE, f: Form = {}): string => write({ name: '조립', kids: [{ name: '판', solid, at }, cubeAt(400)] }, f);
/** 둥근 면을 20°로 나눈 판 */
const cut = (...a: Parameters<typeof plate>): Soup => soupOf(plate(...a), 20);
const A = cut();
const pen = (s: Soup, o: Pen = {}): Node['solid'] => inked(s, { mix: R, ...o });
const poke = (f: (s: Soup) => void): Soup => {
  const s = structuredClone(A);
  f(s);
  return s;
};
const base = kit(inked(A));
const read = new Map<string, Side>();
/** 두 방향의 줄: 곁의 상자는 늘 그대로여야 한다 */
const both = (a: string, b: string): string => {
  const [p, q] = [a, b].map((t) => read.get(t) ?? read.set(t, side(t)).get(t)!) as [Side, Side];
  const [x, y] = [compareParts(p, q), compareParts(q, p)];
  const say = (c: CompareResult): string => told(c).map((l) => l.replace(/^(\S+) 판 ?/, '$1 ')).join().trim() || '같음';
  return say(x) === say(y) ? say(x) : `${say(x)} / ${say(y)}`;
};
/** 조각들의 넓이 */
const area = (l: readonly (readonly V3[])[]): number =>
  l.reduce((s, p) => {
    for (let i = 1; i + 1 < p.length; i++) {
      const [u, v] = [p[i]!, p[i + 1]!].map((q) => q.map((x, c) => x - p[0]![c]!)) as [V3, V3];
      s += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2;
    }
    return s;
  }, 0);
/** 표: 이름 → 나온 것이 답과 다른 칸 */
const wrong = (table: Record<string, [got: unknown, want: unknown]>): Record<string, unknown> =>
  Object.fromEntries(Object.entries(table).filter(([, [g, w]]) => JSON.stringify(g) !== JSON.stringify(w)).map(([k, [g]]) => [k, g]));

describe('569차: 삼각형으로만 적은 부품', () => {
  it('겉이 같으면 평평한 면의 나눔 · 차례 · 적는 꼴 · 반올림 · 단위가 달라도 같다', () => {
    expect(
      wrong({
        그대로: [both(base, base), '같음'],
        '차례 · 면마다 따로 · 띠와 부채 · 법선': [both(base, kit(pen(A, { list: 'face', tri: 'strip', normals: true }))), '같음'],
        '삼각형마다 따로 적은 점 · 한 면으로': [both(base, kit(pen(A, { list: 'each', faces: 'one' }))), '같음'],
        '대각선을 뒤집음 · 껍질로': [both(base, kit(pen(recut(A, 'flip', R), { shell: true }))), '같음'],
        '점을 더함 · inch 다섯 자리': [both(base, kit(pen(recut(A, 'split', R), { digits: 5 }), NONE, { unit: 'inch' })), '같음'],
        '대각선 · mm 세 자리': [both(base, kit(pen(recut(A, 'flip', R), { digits: 3 }))), '같음'],
        // 모두 뒤집어 적은 입체는 같은 입체다
        '모두 뒤집음': [both(base, kit(pen(poke((s) => s.T.forEach((t) => t.v.reverse()))))), '같음'],
        '옮기고 돌림': [both(base, kit(pen(recut(A, 'flip', R)), mulMM(shift(10, 20, 30), rot(0, 33)))), 'moved 46.227/33'],
        '좌표에 바로 적음': [both(base, kit(pen(recut(A, 'split', R)), mulMM(shift(10, 20, 30), rot(0, 33)), { flat: true })), 'moved 46.227/33'],
      }),
    ).toEqual({});
  });

  it('0.003 mm를 넘는 손질은 바뀐 것이고, 둥근 면을 다르게 나눠 가릴 수 없으면 벌어진 거리와 함께 견주지 못함이다', () => {
    const [ball, box] = [KINDS['공']!, KINDS['상자']!];
    /** 구멍 하나를 x만큼 옮기고 반지름을 r만큼 키운 작은 판 */
    const small = (x = 0, r = 0): Solid => board({ size: [30, 20, 4], holes: [[10 + x, 9, 3 + r]] });
    const [plain, bit] = [kit(inked(soupOf(small()))), kit(pen(soupOf(small())))];
    const glass = (s: Soup): Soup => ({ P: s.P.map((p) => [80 - p[0], p[1], p[2]]), T: s.T.map((t) => ({ f: t.f, v: [t.v[0], t.v[2], t.v[1]] })) });
    const [round] = compare(base, kit(pen(soupOf(plate(), 13)))).rows;
    // 반지름 4인 구멍을 20°로 나누면 활꼴의 높이가 4(1 − cos 10°) = 0.061
    expect([round!.kind, round!.why, round!.volume]).toEqual(['unknown', 'facets', undefined]);
    expect(round!.gap).toBeCloseTo(4 * (1 - Math.cos(Math.PI / 18)), 2);
    expect(
      wrong({
        '구멍을 0.02 옮김': [both(plain, kit(pen(soupOf(small(0.02))))), 'changed'],
        '반지름을 0.01 키움': [both(plain, kit(pen(soupOf(small(0, 0.01))))), 'changed'],
        '구멍을 2 옮기고 다르게 나눔': [both(plain, kit(pen(soupOf(small(2), 12)))), 'changed'],
        '꼭짓점 하나만 0.01': [both(base, kit(pen(poke((s) => void (s.P[7]![2] += 0.01))))), 'changed'],
        '꼭짓점 하나만 0.002': [both(base, kit(pen(poke((s) => void (s.P[7]![2] += 0.002))))), '같음'],
        '삼각형 하나 빠짐': [both(base, kit(pen(poke((s) => void s.T.splice(9, 1))))), 'changed'],
        '삼각형 하나 뒤집힘': [both(base, kit(pen(poke((s) => void s.T[9]!.v.reverse())))), 'changed'],
        거울상: [both(base, kit(pen(glass(recut(A, 'flip', R))))), 'changed 거울'],
        // 구: 이웃한 삼각형이 모두 꺾여 있다
        '구를 다르게 나눔': [both(kit(inked(soupOf(ball.make(0), 40, 1))), kit(pen(soupOf(ball.make(0), 36, 1)))), 'unknown facets'],
        '반지름이 다른 구': [both(kit(inked(soupOf(ball.make(0), 40, 1))), kit(pen(soupOf(ball.make(1), 40, 1)))), 'changed'],
        // 한쪽만 정확한 면: 평면뿐이면 가릴 수 있다
        '정확한 상자': [both(kit(box.make(0)), kit(pen(recut(soupOf(box.make(0)), 'split', R)))), '같음'],
        '정확한 상자와 큰 상자': [both(kit(box.make(0)), kit(pen(soupOf(box.make(1))))), 'changed'],
        '정확한 판': [both(kit(small()), bit), 'unknown mixed'],
        '정확한 판과 구멍을 2 옮긴 판': [both(kit(small(2)), bit), 'changed'],
      }),
    ).toEqual({});
  });

  it('작은 필렛을 다르게 나눈 것은 벌어진 거리가 허용 거리를 겨우 넘어도 바뀐 것이 아니고, 이름까지 바뀌었어도 같은 자리면 한 부품이다', () => {
    /** 머리와 필렛이 있는 축. 크기 k로 줄여 적으면 필렛의 삼각형마다 부푼 거리가 0.003 mm 안이 된다 */
    const axle = (r: number, l: number, f: number): Solid => (w) =>
      revolve(w, [{ p: [0, 0] }, { p: [r + 5, 0] }, { p: [r + 5, 8] }, { p: [r + f, 8], arc: [r + f, 8 + f, false] }, { p: [r, 8 + f] }, { p: [r, l] }, { p: [0, l] }]);
    const pin = (s: Solid, deg: number, scale: number, more = false, chord = 0.1): string => write({ name: '조립', kids: [{ name: '판', solid: pen(more ? recut(soupOf(s, deg, chord), 'split', R) : soupOf(s, deg, chord)) }, cubeAt(400)] }, { scale });
    // 둥근 면이 큰 판을 다른 프로그램으로 다시 내보내 이름과 나눔이 모두 달라졌다(반지름 4인 구멍)
    const again = (solid: Node['solid']): string => write({ name: '조립', kids: [{ name: 'Part__Feature001', solid }, cubeAt(400)] });
    const rows = (b: string): string[] => told(compareParts(side(base), side(b)));
    expect(
      wrong({
        '필렛 2를 0.2배로': [both(pin(axle(6, 60, 2), 15, 0.2), pin(axle(6, 60, 2), 10, 0.2)), 'unknown facets'],
        '필렛 0.5를 0.1배로': [both(pin(axle(6, 30, 0.5), 15, 0.1), pin(axle(6, 30, 0.5), 12, 0.1, true)), 'unknown facets'],
        // 가운데를 맞춘 두 끝은 0.01씩 다르다. 필렛의 삼각형이 부푼 거리가 그보다 작아야 가를 수 있어 곱게 나눈다(601차 앞에는 20°로 나눠도 필렛이 네 배 넘게 잘았다)
        '길이가 0.02 다름': [both(pin(axle(6, 60, 2), 10, 0.2, false, 0.02), pin(axle(6, 60.1, 2), 8, 0.2, false, 0.02)), 'changed'],
        '이름과 나눔이 다름': [rows(again(pen(soupOf(plate(), 13)))), ['unknown Part__Feature001←판 facets']],
        '이름과 나눔이 다르고 구멍도 옮김': [rows(again(pen(soupOf(plate(2), 13)))).length > 1, true],
      }),
    ).toEqual({});
  });

  it('달라진 자리만 짚고(무슨 면인지는 말하지 않는다), 부피 앞뒤 · 앞 판의 점선 · 뒤집힌 자리를 낸다', async () => {
    const detail = async (a: string, b: string): Promise<[RowDetail, Awaited<ReturnType<typeof compareFiles>>]> => {
      let get: (row: number) => RowDetail = () => ({ lines: [], trims: 0, edges: new Float32Array() });
      const blob = (x: string): Blob => new Blob([x]);
      const r = await compareFiles({ old: { name: 'a.stp', data: blob(a) }, now: { name: 'b.stp', data: blob(b) }, hidden: false }, () => {}, (fn) => (get = fn));
      return [get(0), r];
    };
    const lines = (d: RowDetail): string[] =>
      d.lines.map((l) => [l.what, l.op ?? '', l.box!.map((p) => p.map((v) => Math.round(v) + 0).join(' ')).join(' ~ '), l.gap === undefined ? '' : l.gap.toFixed(2), l.tris![1] > 0, l.segs[1] > 0, `${l.was.length}${l.now.length}`].join(' / '));
    // 막힌 구멍(반지름 4, 깊이 5)을 2 mm 옮긴 판을 다른 대각선으로 · inch로
    const [moved, r] = await detail(base, kit(pen(recut(cut(2), 'flip', R)), shift(5, 0, 0), { unit: 'inch' }));
    expect(lines(moved)).toEqual(['spot /  / 31 21 3 ~ 41 29 8 / 2.00 / true / true / 00']);
    expect([moved.trims, moved.facets, moved.why]).toEqual([0, undefined, undefined]);
    const [was, now] = r.rows[0]!.volume!;
    expect(was / now).toBeCloseTo(1, 5);
    const mm = (e: Float32Array): V3[] => Array.from({ length: e.length / 3 }, (_, i) => [0, 1, 2].map((k) => (e[3 * i + k]! + r.origin[k]!) * 25.4) as V3);
    // 앞 판 조각의 선은 앞 구멍과 지금 구멍의 원 위에만 있다(다르게 잘린 조각끼리 맞닿은 변은 긋지 않는다)
    const rim = mm(moved.edges);
    expect(rim.length).toBeGreaterThan(40);
    expect(rim.filter(([x, y, z]) => ![35, 37].some((c) => Math.abs(Math.hypot(x - c, y - 25) - 3.97) < 0.1) || ![3, 8].some((h) => Math.abs(z - h) < 0.1))).toEqual([]);
    // 앞 판의 점선(옮긴 자리의 앞 모양)이 꺾인 모서리에서 나온다: 판의 테두리와 구멍들, 가운데 삼각형의 변은 없다
    const at = mm(r.layers!.changed.edges);
    expect(at.length).toBeGreaterThan(100);
    expect(at.filter(([x, y, z]) => ![z! < 1e-3, z! > 8 - 1e-3, Math.abs(z! - 3) < 1e-3, x! < 1e-3 || x! > 80 - 1e-3, y! < 1e-3 || y! > 50 - 1e-3].some(Boolean))).toEqual([]);
    const near = (t: (s: Soup) => void): Promise<string[]> => detail(base, kit(pen(poke(t)))).then(([d]) => lines(d));
    // 바닥의 가장 넓은 삼각형
    const size = ({ v }: Soup['T'][number]): number => (v.every((i) => A.P[i]![2] === 0) ? area([v.map((i) => A.P[i]! as V3)]) : 0);
    const T = A.T.reduce((m, t, i) => (size(t) > size(A.T[m]!) ? i : m), 0);
    const [lo, hi] = [Math.min, Math.max].map((f) => [0, 1, 2].map((k) => Math.round(f(...A.T[T]!.v.map((i) => A.P[i]![k]!))) + 0).join(' '));
    // 빠진 삼각형은 지금 문서에 칠할 것이 없고, 뒤집힌 삼각형은 자리가 같다
    expect([await near((s) => void s.T.splice(T, 1)), await near((s) => void s.T[T]!.v.reverse())]).toEqual([
      [expect.stringMatching(new RegExp(`^spot / gone / ${lo} ~ ${hi} / .* / false / true / 00$`))],
      [expect.stringMatching(new RegExp(`^spot / back / ${lo} ~ ${hi} / .* / true / false / 00$`))],
    ]);
  });

  it('치수 · 공차 · 색 · 재질 · 속성도 견주고(568차), 붙은 면을 잇는다', () => {
    const P = panel({ size: [60, 40, 10], corner: [0, 0, 0, 0], bores: [{ id: 'a', at: [15, 20], r: 3 }, { id: 'b', at: [45, 25], r: 4, deep: 5 }] });
    const S = soupOf(P.solid);
    // 면마다 하나씩 적으므로 이름표의 차례가 그대로다
    const skin = (s: Soup): Tagged => ({ ...P, solid: inked(s, { list: 'face', faces: 'each' }) });
    const marks = (tol: number, flat: number): Mark[] => [{ type: 'DIMENSIONAL_SIZE', name: 'diameter', at: ['구멍 a'], value: 6, tol: [-0.05, tol] }, { type: 'FLATNESS_TOLERANCE', at: ['위'], value: flat }];
    const was: Spec = { marks: marks(0.1, 0.05), colors: { '': [0.5, 0.5, 0.5], 위: [1, 0, 0] }, material: 'AL6061', items: [['Finish', 'Anodize']] };
    const now: Spec = { ...was, marks: marks(0.2, 0.05), colors: { '': [0.5, 0.5, 0.5], 위: [0, 0, 1] }, material: 'SUS304' };
    const file = (t: Tagged, s: Spec, at = NONE): string => write({ name: '조립', kids: [part('판', t, s, at), cubeAt(400)] });
    const both2 = (a: string, b: string): unknown => [specsOf(compareSpec(a, b)), specsOf(compareSpec(a, a)).length + specsOf(compareSpec(b, b)).length];
    const said = 'size diameter 공차 [+0.1/-0.05 mm]>[+0.2/-0.05 mm] | color 면1 [#FF0000]>[#0000FF] | material [AL6061]>[SUS304]';
    expect(
      wrong({
        '값만 바뀜': [both2(file(skin(S), was), file(skin(recut(S, 'flip', R)), now)), [[`spec 판: ${said}`], 0]],
        '옮기고 값도': [both2(file(skin(S), was), file(skin(S), now, mulMM(shift(0, 0, 30), rot(2, 20)))), [[`moved 판: ${said}`], 0]],
        '정확한 면으로 적은 앞 판': [specsOf(compareSpec(file(P, was), file(skin(S), was))), ['unknown 판']],
        '둥근 면을 다르게 나눔': [specsOf(compareSpec(file(skin(S), was), file(skin(soupOf(P.solid, 9)), now))), [`unknown 판: ${said}`]],
      }),
    ).toEqual({});
  });
});

describe('569차: 아는 손질을 준 무작위 부품', () => {
  it('두 방향으로 견주어 답과 같고, 달라졌다고 짚은 자리가 손질한 곳을 벗어나지 않는다', () => {
    const [bad, seen] = [[] as string[], new Set<string>()];
    const n = { 견준: 0, '옮김 값': 0, 자리: 0, '뺌: 여러 번 놓아 서로 바꿔 짝지을 수 있는 옮김 값': 0, '뺌: 꼭짓점을 옮기고 나눔도 다른 자리': 0, '뺌: 좌표에 바로 적은 자리': 0 };
    for (const s of SEEDS) {
      const x = skinTrial(rng(s));
      x.tags.forEach((t) => seen.add(t));
      const has = (t: string): boolean => x.tags.includes(t);
      for (const dir of ['→', '←']) {
        let pairs = new Map<unknown, ChangedPair[]>();
        const c = compareParts(...((dir === '→' ? [x.a, x.b] : [x.b, x.a]) as [typeof x.a, typeof x.a]), () => {}, (m) => (pairs = m));
        n.견준++;
        const rows = c.rows.filter((r) => r.name === '부품');
        const got = [...new Set(rows.map((r) => [r.kind, r.why].filter(Boolean).join(' ')))].join('+');
        const why: string[] = [];
        if (!x.want.includes(got) || (rows.length && rows.reduce((m, r) => m + r.count, 0) !== x.count) || c.rows.length !== rows.length) why.push(`${got} ≠ ${x.want.join('|')}`);
        if (!!rows[0]?.mirror !== (has('거울상') && got === 'changed')) why.push('거울');
        if (got === 'moved' && x.move && x.count > 1) n['뺌: 여러 번 놓아 서로 바꿔 짝지을 수 있는 옮김 값']++;
        else if (got === 'moved' && x.move) {
          n['옮김 값']++;
          const m = rows[0]!.move!;
          if (Math.abs(m.dist - x.move[0]) > 0.01 + 1e-6 * x.move[0] || (x.move[1] !== undefined && Math.abs(m.angle - x.move[1]) > 0.02)) why.push(`옮김 ${m.dist}/${m.angle} ≠ ${x.move.join('/')}`);
        }
        if (got === 'changed' && !has('거울상')) {
          if (has('좌표에 바로')) n['뺌: 좌표에 바로 적은 자리']++;
          else if (has('꼭짓점') && !has('나눔 같음')) n['뺌: 꼭짓점을 옮기고 나눔도 다른 자리']++;
          else {
            n.자리++;
            const d = skinDiff(pairs.get(rows[0])![0]!);
            const polys = d?.spots.flatMap((q) => [...q.old, ...q.now]) ?? [];
            // 손질한 곳(부품 좌표) 밖의 조각: 허용 거리만 한 실오라기는 넓이로 거른다
            const off = polys.filter((l) => l.some((q) => !x.zone.some(([o, r]) => Math.hypot(...o.map((v, i) => q[i]! / x.k - v)) <= r * 1.02 + 0.052 / x.k)));
            if (!polys.length || area(off) > 0.01 * area(polys)) why.push(`자리 ${polys.length} 밖 ${off.length} ${d?.why ?? ''}`);
          }
        }
        if (why.length) bad.push(`씨앗 ${s} ${dir} ${why.join(' ; ')} [${x.tags.join(' ')}]`);
      }
    }
    expect(bad).toEqual([]);
    expect(n).toEqual(COUNT);
    expect(NEED.filter((t) => !seen.has(t))).toEqual([]);
  });
});
const NEED = [
  ...['없음', '더함', '뺌', '옮김', '지름', '두께', '맞바꿈', '꼭짓점', '빠짐', '뒤집힘'], ...['같음', '평면', '둥근 면'].map((x) => `나눔 ${x}`), ...[5, 20, 100, 2000].map((x) => `크기 ${x}`),
  ...['제자리', '행렬', '좌표에 바로', '거울상', '여러 번', '앞은 정확한 면'], ...['앞', '지금'].flatMap((x) => ['mm', 'inch', '점 one', '점 face', '점 each', 'tri', 'strip', '면 each', '면 one', '반올림', '껍질'].map((y) => `${x} ${y}`)),
];
// 꼴을 모두 덮고 빠른 것(큰 무작위는 저장소 밖에서 한 번)
const SEEDS = [67, 151, 64, 60, 75, 111, 90, 122, 141, 78, 83, 88, 79, 16, 94, 66, 96, 159, 48, 143, 47, 7, 155, 139, 345];
const COUNT = { 견준: 50, '옮김 값': 10, 자리: 22, '뺌: 여러 번 놓아 서로 바꿔 짝지을 수 있는 옮김 값': 2, '뺌: 꼭짓점을 옮기고 나눔도 다른 자리': 2, '뺌: 좌표에 바로 적은 자리': 4 };
