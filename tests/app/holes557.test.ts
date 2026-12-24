/**
 * 557차: 구멍 찾기(src/app/holes.ts)와 구멍 표(src/app/holesview.ts)를 답을 손으로 아는 합성 STEP으로 견준다(실제 CAD 파일 아님).
 */
import { describe, expect, it } from 'vitest';
import { stepEdgeIndex, stepFaceIndex, stepProducts } from '../../src/app/docmake';
import { findHoles, type Hole, type HoleResult } from '../../src/app/holes';
import { holeRows, holeShape, holeTable } from '../../src/app/holesview';
import { stepToScene } from '../../src/scene';
import { BOTTOM, box, drilled, hexa, LEFT, polyline, RIGHT, TOP } from '../holeText';
import { extrude, FreeText, pts, rect, rev, revolve, slot, type Seg } from '../solids';
import { StepText, type P3 } from '../stepText';

const n = (v: number): string => String(Number(v.toPrecision(7)));
/** 구멍 한 줄: 「Ø6.6 관통 10 | bore Ø11 6」 */
const line = (x: Hole): string =>
  [
    `Ø${n(x.d)} ${x.meets ? '만남' : x.through ? '관통' : '막힘'} ${x.approx ? '≈' : ''}${x.approx ? x.depth.toFixed(2) : n(x.depth)}`,
    ...x.steps.map((s) => `${s.kind} Ø${n(s.d)}${s.depth === undefined ? '' : ` ${n(s.depth)}`}${s.angle === undefined ? '' : ` ${n(s.angle)}°`}`),
    ...(x.bottom ? [`${x.bottom}${x.angle ? ` ${n(x.angle)}°` : ''}`] : []),
  ].join(' | ');
const scene = (w: StepText) => {
  const s = stepToScene(w.bytes(), { name: 'a.stp' });
  return { scene: s, faces: stepFaceIndex(s), edges: stepEdgeIndex(s) };
};
const search = (w: StepText): HoleResult => {
  const { scene: s, faces, edges } = scene(w);
  expect(s.meshes.map((m) => m.closed)).toEqual([true]);
  return findHoles(holeShape(s.meshes[0]!, faces, edges)!);
};
/** 부품 하나 → [구멍 줄들(지름 차례), 세지 않은 까닭들] */
const find = (make: (w: StepText) => number, w = new StepText(), unit: 'mm' | 'inch' = 'mm'): [string[], string[]] => {
  const c = w.context(unit);
  w.product('part', [make(w)], c);
  const r = search(w);
  return [r.holes.map(line).sort(), r.skips.map((x) => x.why)];
};
const THROUGH = (r: number, h = 10): Seg[] => pts([r, h], [r, 0]);

describe('557차 구멍 찾기: 손으로 아는 답', () => {
  it('판에 뚫은 구멍 꼴들: 관통 · 카운터보어 · 접시 · 막힘(원뿔 · 평평 · 둥근 바닥) · 단 여럿 · 안쪽 홈', () => {
    const tip = 2 - 2.5 / Math.tan((59 * Math.PI) / 180);
    expect(
      find((w) =>
        drilled(w, [200, 30, 10], [
          [15, 15, THROUGH(3)],
          [35, 15, pts([5.5, 10], [5.5, 4], [3.3, 4], [3.3, 0])],
          [55, 15, pts([6, 10], [3.5, 7.5], [3.5, 0])],
          [75, 15, pts([2.5, 10], [2.5, 2], [0, tip])],
          [95, 15, pts([4, 10], [4, 3], [0, 3])],
          [115, 15, [{ p: [4.5, 10] }, { p: [4.5, 6], arc: [0, 6, false] }, { p: [0, 1.5] }]],
          [135, 15, pts([7, 10], [7, 7], [6, 7], [5, 6], [5, 0])],
          [155, 15, pts([5.25, 10], [5.25, 7], [6.25, 7], [6.25, 5], [5.25, 5], [5.25, 0])],
          [175, 15, pts([6.5, 10], [5.75, 9.25], [5.75, 0.75], [6.5, 0])],
        ]),
      ),
    ).toEqual([
      [
        'Ø10 관통 10 | bore Ø14 3 | sink Ø12 90°',
        'Ø10.5 관통 10 | groove Ø12.5 2',
        'Ø11.5 관통 10 | sink Ø13 90° | sink Ø13 90°',
        'Ø5 막힘 8 | cone 118°',
        'Ø6 관통 10',
        'Ø6.6 관통 10 | bore Ø11 6',
        'Ø7 관통 10 | sink Ø12 90°',
        'Ø8 막힘 7 | flat',
        'Ø9 막힘 4 | ball',
      ],
      [],
    ]);
  });

  it('바깥 원기둥 · 필렛 · 반원 홈 · 장원은 구멍이 아니고, 회전체의 속 구멍은 구멍', () => {
    // 축
    expect(find((w) => revolve(w, pts([0, 0], [10, 0], [10, 20], [0, 20])))).toEqual([[], []]);
    // 플랜지(바깥 Ø40 · 보스 Ø20) 속 Ø10
    expect(find((w) => revolve(w, pts([5, 0], [20, 0], [20, 5], [10, 5], [10, 15], [5, 15])))).toEqual([['Ø10 관통 15'], []]);
    // 어귀를 둥글린 부싱: 깊이는 둥근 어귀까지 온 길이
    expect(find((w) => revolve(w, [{ p: [5, 0] }, { p: [9, 0] }, { p: [9, 12] }, { p: [7, 12], arc: [7, 10, true] }, { p: [5, 10] }]))).toEqual([['Ø10 관통 12'], []]);
    // 장원 구멍(두 끝이 반원)과 장원 주머니
    expect(find((w) => extrude(w, [rect(-20, -10, 20, 10), rev(slot(12, 4))], 0, 8))).toEqual([[], []]);
    expect(find((w) => extrude(w, [rect(-20, -10, 20, 10), rev(slot(12, 4))], 0, 8, 3))).toEqual([[], []]);
    // 옆면의 반원 홈
    expect(find((w) => extrude(w, [[{ p: [0, 0] }, { p: [20, 0] }, { p: [20, 10] }, { p: [12, 10], arc: [10, 10, false] }, { p: [8, 10] }, { p: [0, 10] }]], 0, 5))).toEqual([[], []]);
  });

  it('두 반쪽 면으로 나뉜 구멍은 하나, 주머니 바닥에서 시작한 구멍은 바닥부터', () => {
    const halves: Seg[] = rev([{ p: [3, 0], arc: [0, 0, true] }, { p: [-3, 0], arc: [0, 0, true] }]);
    expect(find((w) => extrude(w, [rect(-20, -10, 20, 10), halves], 0, 8))).toEqual([['Ø6 관통 8'], []]);
    expect(find((w) => extrude(w, [rect(-20, -10, 20, 10), halves], 0, 8, 3))).toEqual([['Ø6 막힘 5 | flat'], []]);
    // 깊이 6인 네모 주머니 바닥(z 4)에서 Ø5 관통: 4
    expect(find((w) => extrude(w, [rect(-20, -10, 20, 10), rev(rect(-15, -6, 15, 6))], 0, 10, 4, { at: [3, 1], prof: pts([2.5, 4], [2.5, 0]) }))).toEqual([['Ø5 관통 4'], []]);
  });

  it('확실하지 않은 것은 세지 않고 까닭을 말한다: 옆이 열린 벽 · 안쪽 빈 곳 · 고리 홈 · 원뿔뿐 · 식을 모르는 벽', () => {
    // 반 바퀴를 넘게 감쌌지만 옆이 열렸다(233°)
    const s5 = Math.sqrt(5);
    expect(s5).toBeGreaterThan(2);
    expect(find((w) => extrude(w, [[{ p: [0, 0] }, { p: [20, 0] }, { p: [20, 10] }, { p: [12, 10], arc: [10, 9, false] }, { p: [8, 10] }, { p: [0, 10] }]], 0, 5))).toEqual([[], ['side']]);
    expect(find((w) => drilled(w, [30, 30, 10], [[15, 15, pts([0, 8], [3, 8], [3, 2], [0, 2])]]))).toEqual([[], ['void']]);
    expect(find((w) => drilled(w, [30, 30, 10], [[15, 15, pts([8, 10], [8, 6], [5, 6], [5, 10], [0, 10])]]))).toEqual([[], ['ring']]);
    expect(find((w) => drilled(w, [30, 30, 10], [[15, 15, pts([4, 10], [0, 6])]]))).toEqual([[], ['cone']]);
    for (const form of ['돌출', '회전', 'B-스플라인'] as const) {
      const w = new FreeText();
      w.form = form;
      // 559차: 다른 꼴로 적었어도 원기둥이면 센다(식을 모르는 벽은 holes559)
      expect(find(() => drilled(w, [30, 30, 10], [[15, 15, THROUGH(3)]]), w), form).toEqual([['Ø6 관통 10'], []]);
    }
  });

  it('기운 면으로 뚫린 구멍의 깊이는 가장 긴 쪽(식으로 — 꺾은선이 아니라)', () => {
    // 윗면 z = 10 + (x − 10) / 2, 구멍 (10, 10) Ø4 → 가장 긴 쪽 10 + 1
    const got = find((w) => {
      const P = box(0, 0, 0, 20, 20, 0).map(([x, y], i): P3 => [x, y, i & 4 ? 5 + x / 2 : 0]);
      const k = Math.sqrt(1.25);
      const Vt = w.vertex([12, 10, 11]);
      const Vb = w.vertex([12, 10, 0]);
      const E = w.edge(Vt, Vt, w.add('ELLIPSE', `'',#${w.ax2([10, 10, 10], [-0.5 / k, 0, 1 / k], [1 / k, 0, 0.5 / k])},${2 * k},2.`));
      const C = w.edge(Vb, Vb, w.circle([10, 10, 0], 2));
      const L = w.edge(Vt, Vb, w.line([12, 10, 11], [12, 10, 0]));
      const wall = w.face([w.bound(w.loop([w.oe(E, true), w.oe(L, true), w.oe(C, false), w.oe(L, false)]))], w.add('CYLINDRICAL_SURFACE', `'',#${w.ax2([10, 10, 0])},2.`), false);
      return w.solid([...hexa(w, P, { [TOP]: [[w.oe(E, false)]], [BOTTOM]: [[w.oe(C, true)]] }), wall], '');
    });
    expect(got).toEqual([['Ø4 관통 11'], []]);
  });

  /** 40×40×20 덩어리: z축 Ø10 관통, x축 Ø4가 sides 쪽에서 들어와 가운데 구멍을 만난다 */
  const crossed = (w: StepText, sides: readonly (1 | -1)[]): number => {
    const ringAt = (z: number): [number, number] => {
      const v = w.vertex([0, 5, z]);
      return [v, w.edge(v, v, w.circle([0, 0, z], 5, [0, 0, 1], [0, 1, 0]))];
    };
    const [vt, top] = ringAt(10);
    const [vb, bottom] = ringAt(-10);
    const seam = w.edge(vt, vb, w.line([0, 5, 10], [0, 5, -10]));
    const inner: number[] = [];
    const more: number[] = [];
    const holes: Record<number, number[][]> = { [TOP]: [[w.oe(top, false)]], [BOTTOM]: [[w.oe(bottom, true)]] };
    for (const s of sides) {
      const at = (i: number): P3 => {
        const a = ((i % 72) * Math.PI) / 36;
        const y = 2 * Math.cos(a);
        return [s * Math.sqrt(25 - y * y), y, 2 * Math.sin(a)];
      };
      const p0 = at(0);
      const v0 = w.vertex(p0);
      const v1 = w.vertex([s * 20, 2, 0]);
      // 두 곡선 모두 +x에서 볼 때 반시계(y → z)
      const meet = w.edge(v0, v0, polyline(w, Array.from({ length: 73 }, (_, i) => at(i))));
      const out = w.edge(v1, v1, w.circle([s * 20, 0, 0], 2, [1, 0, 0], [0, 1, 0]));
      const l = w.edge(v0, v1, w.line(p0, [s * 20, 2, 0]));
      const [from, to] = s > 0 ? [meet, out] : [out, meet];
      const up = s > 0;
      more.push(w.face([w.bound(w.loop([w.oe(from, false), w.oe(l, up), w.oe(to, true), w.oe(l, !up)]))], w.add('CYLINDRICAL_SURFACE', `'',#${w.ax2([0, 0, 0], [1, 0, 0], [0, 1, 0])},2.`), false));
      inner.push(w.bound(w.loop([w.oe(meet, s > 0)]), false));
      holes[s > 0 ? RIGHT : LEFT] = [[w.oe(out, s < 0)]];
    }
    const wall = w.face([w.bound(w.loop([w.oe(top, true), w.oe(seam, true), w.oe(bottom, false), w.oe(seam, false)])), ...inner], w.add('CYLINDRICAL_SURFACE', `'',#${w.ax2([0, 0, 0])},5.`), false);
    return w.solid([...hexa(w, box(-20, -20, -10, 20, 20, 10), holes), wall, ...more], '');
  };
  it('다른 구멍을 만난 구멍: 한쪽만이면 만난 데까지, 가로질러 두 벽을 뚫었으면 이어서 하나', () => {
    // x 20에서 √(25 − 2²) = 4.583까지 — 가장 긴 쪽 15.417
    expect(find((w) => crossed(w, [1]))).toEqual([['Ø10 관통 20', 'Ø4 만남 ≈15.42'], []]);
    expect(find((w) => crossed(w, [1, -1]))).toEqual([['Ø10 관통 20', 'Ø4 관통 40'], []]);
  });

  it('지름이 같은 두 구멍이 가운데서 엇갈려도 하나씩', () => {
    const got = find((w) => {
      const [a, b] = [w.vertex([0, -3, 0]), w.vertex([0, 3, 0])];
      const q = Math.SQRT1_2;
      // 두 원기둥이 만나는 타원 둘의 반쪽 넷: −y에서 +y로, (x 쪽, z 쪽)
      const E = (x: 1 | -1, z: 1 | -1): number => w.edge(a, b, w.add('ELLIPSE', `'',#${w.ax2([0, 0, 0], [-z * q, 0, x * q], [x * q, 0, z * q])},${3 * Math.SQRT2},3.`));
      const [pp, np, pn, nn] = [E(1, 1), E(-1, 1), E(1, -1), E(-1, -1)] as [number, number, number, number];
      const ring = (o: P3, z: P3, x: P3, p: P3): number => {
        const v = w.vertex(p);
        return w.edge(v, v, w.circle(o, 3, z, x));
      };
      const [up, down] = [10, -10].map((z) => ring([0, 0, z], [0, 0, 1], [1, 0, 0], [3, 0, z])) as [number, number];
      const [right, left] = [10, -10].map((x) => ring([x, 0, 0], [1, 0, 0], [0, 1, 0], [x, 3, 0])) as [number, number];
      const wall = (z: P3, x: P3, ...L: [number, boolean][][]): number =>
        w.face(L.map((l, i) => w.bound(w.loop(l.map(([e, s]) => w.oe(e, s))), !i)), w.add('CYLINDRICAL_SURFACE', `'',#${w.ax2([0, 0, 0], z, x)},3.`), false);
      const Z = [[0, 0, 1], [1, 0, 0]] as [P3, P3];
      const X = [[1, 0, 0], [0, 1, 0]] as [P3, P3];
      return w.solid(
        [
          ...hexa(w, box(-10, -10, -10, 10, 10, 10), { [TOP]: [[w.oe(up, false)]], [BOTTOM]: [[w.oe(down, true)]], [RIGHT]: [[w.oe(right, false)]], [LEFT]: [[w.oe(left, true)]] }),
          wall(...Z, [[up, true]], [[np, true], [pp, false]]),
          wall(...Z, [[pn, true], [nn, false]], [[down, false]]),
          wall(...X, [[right, true]], [[pp, true], [pn, false]]),
          wall(...X, [[nn, true], [np, false]], [[left, false]]),
        ],
        '',
      );
    });
    expect(got).toEqual([['Ø6 관통 20', 'Ø6 관통 20'], []]);
  });

  it('겹쳐 뚫은 두 구멍(560차)과 키 홈이 난 구멍(559차)은 센다', () => {
    // 반지름 3, 중심 거리 4: 만나는 점은 (0, ±√5)
    const h5 = Math.sqrt(5);
    const eight: Seg[] = rev([{ p: [0, -h5], arc: [2, 0, true] }, { p: [0, h5], arc: [-2, 0, true] }]);
    expect(find((w) => extrude(w, [rect(-20, -10, 20, 10), eight], 0, 8))).toEqual([['Ø6 관통 8', 'Ø6 관통 8'], []]);
    const y = Math.sqrt(24);
    const keyed: Seg[] = rev([{ p: [-1, y], arc: [0, 0, true] }, { p: [1, y] }, { p: [1, 6.5] }, { p: [-1, 6.5] }]);
    expect(find((w) => extrude(w, [rect(-20, -10, 20, 10), keyed], 0, 8))).toEqual([['Ø10 관통 8 | key Ø2'], []]);
  });

  it('구멍이 많은 판도 하나씩(400개)', () => {
    const got = find((w) => drilled(w, [210, 210, 10], Array.from({ length: 400 }, (_, i) => [10 + (i % 20) * 10, 10 + Math.floor(i / 20) * 10, i % 2 ? THROUGH(2) : pts([3, 10], [3, 6], [1.5, 6], [1.5, 0])] as [number, number, Seg[]])));
    expect([got[0].filter((x) => x === 'Ø4 관통 10').length, got[0].filter((x) => x === 'Ø3 관통 10 | bore Ø6 4').length, got[1]]).toEqual([200, 200, []]);
  });

  it('빈 곳을 사이에 둔 같은 축 벽은 따로 센다', () => {
    const got = find((w) => {
      const faces: number[] = [];
      for (const z of [0, 30]) {
        const ring = [z + 5, z].map((h) => {
          const v = w.vertex([13, 10, h]);
          return { v, e: w.edge(v, v, w.circle([10, 10, h], 3)) };
        });
        const [t, b] = ring as [(typeof ring)[0], (typeof ring)[0]];
        const l = w.edge(t.v, b.v, w.line([13, 10, z + 5], [13, 10, z]));
        faces.push(
          w.face([w.bound(w.loop([w.oe(t.e, true), w.oe(l, true), w.oe(b.e, false), w.oe(l, false)]))], w.add('CYLINDRICAL_SURFACE', `'',#${w.ax2([10, 10, 0])},3.`), false),
          ...hexa(w, box(0, 0, z, 20, 20, z + 5), { [TOP]: [[w.oe(t.e, false)]], [BOTTOM]: [[w.oe(b.e, true)]] }),
        );
      }
      return w.solid(faces, '');
    });
    expect(got).toEqual([['Ø6 관통 5', 'Ø6 관통 5'], []]);
  });

  it('인치 파일은 인치로, 원점에서 먼 부품도 같은 답', () => {
    expect(find((w) => drilled(w, [2, 1, 0.5], [[1, 0.5, pts([0.25, 0.5], [0.25, 0.3], [0.125, 0.3], [0.125, 0])]]), new StepText(), 'inch')).toEqual([['Ø0.25 관통 0.5 | bore Ø0.5 0.2'], []]);
    expect(find((w) => drilled(w, [30, 30, 10], [[15, 15, pts([5.5, 10], [5.5, 4], [3.3, 4], [3.3, 0])]], [2e6, -3e6]))).toEqual([['Ø6.6 관통 10 | bore Ø11 6'], []]);
  });
});

describe('557차 구멍 표: 자리마다 세기', () => {
  /** 구멍 둘(Ø6 관통)과 하나(Ø5 막힘)가 든 판을 세 자리, 구멍 없는 축 하나 */
  const model = () => {
    const w = new StepText();
    const c = w.context();
    const seats = [0, 50, 100, 150].map((x) => w.ax2([x, 0, 0]));
    const root = w.product('조립', seats, c, 'SHAPE_REPRESENTATION');
    const plate = w.product('판', [drilled(w, [40, 30, 10], [[10, 15, THROUGH(3)], [20, 15, pts([2.5, 10], [2.5, 4], [0, 4])], [30, 15, THROUGH(3)]])], c);
    const shaft = w.product('축', [revolve(w, pts([0, 0], [10, 0], [10, 20], [0, 20]))], c);
    seats.slice(0, 3).forEach((s, i) => w.place(root, plate, s, `판-${i + 1}`));
    w.place(root, shaft, seats[3]!, '축-1');
    const s = scene(w);
    const results: HoleResult[] = [];
    const of = new Map<string, number>();
    for (const m of s.scene.meshes) of.set(m.id, results.push(findHoles(holeShape(m, s.faces, s.edges)!)) - 1);
    // 같은 형상은 결과 하나를 함께 쓴다(화면이 형상마다 한 번만 찾는다)
    for (const m of s.scene.meshes) of.set(m.id, of.get(s.scene.meshes.find((x) => x.positions === m.positions)!.id)!);
    return { d: { scene: s.scene, products: stepProducts(s.scene) }, results, of };
  };
  const brief = (t: ReturnType<typeof holeTable>) => t.parts.map((p) => `${p.name}×${p.pieces}: ${p.rows.map((r) => `${r.tag}) ${line(r.hole)} ×${r.per} (${r.faces.size}자리)`).join(' / ')}`);

  it('부품당 개수와 전체 개수, 숨긴 부품은 빼고 그 수를 말한다', () => {
    const { d, results, of } = model();
    const all = holeTable(d, results, of, () => true);
    expect(brief(all)).toEqual(['판×3: A) Ø5 막힘 6 | flat ×1 (3자리) / B) Ø6 관통 10 ×2 (3자리)']);
    expect([all.total, all.shown, all.hidden, all.unread]).toEqual([9, 4, 0, 0]);
    const off = d.scene.meshes[1]!.id;
    const some = holeTable(d, results, of, (id) => id !== off);
    expect([some.parts[0]!.pieces, some.total, some.shown, some.hidden]).toEqual([2, 6, 3, 1]);
    expect(some.parts[0]!.rows[0]!.faces.has(off)).toBe(false);
  });

  it('거울 · 배율 자리: 거울은 같은 줄, 두 배로 놓은 것은 두 배 치수의 다른 줄, 축마다 다른 배율은 세지 않는다', () => {
    const { d, results, of } = model();
    const [a, b, c] = d.scene.meshes as [(typeof d.scene.meshes)[0], (typeof d.scene.meshes)[0], (typeof d.scene.meshes)[0]];
    a.matrix = Float64Array.from([-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    b.matrix = Float64Array.from([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 50, 0, 0, 1]);
    c.matrix = Float64Array.from([0, 2, 0, 0, -2, 0, 0, 0, 0, 0, 2, 0, 100, 0, 0, 1]);
    expect(brief(holeTable(d, results, of, () => true))).toEqual(['판×2: A) Ø5 막힘 6 | flat ×1 (2자리) / B) Ø6 관통 10 ×2 (2자리)', '판×1: C) Ø10 막힘 12 | flat ×1 (1자리) / D) Ø12 관통 20 ×2 (1자리)']);
    c.matrix = Float64Array.from([1, 0, 0, 0, 0, 2, 0, 0, 0, 0, 1, 0, 100, 0, 0, 1]);
    expect(holeTable(d, results, of, () => true)).toMatchObject({ total: 6, unread: 1 });
  });

  it('CSV: 단위가 든 머리와 화면과 같은 줄 · 번호, 단이 여럿이면 「; 」', () => {
    const { d, results, of } = model();
    const rows = holeRows(holeTable(d, results, of, () => true), { factor: 1 / 25.4, unit: 'in' });
    expect(rows).toEqual([
      ['구멍 기호', '이름', '제품 번호', '종류', '지름 (in)', '깊이 (in)', '카운터보어 지름 (in)', '카운터보어 깊이 (in)', '접시 자리 지름 (in)', '접시 자리 각 (°)', '안쪽 홈 지름 (in)', '안쪽 홈 너비 (in)', '키 홈 폭 (in)', '키 홈 길이 (in)', '바닥 모양', '바닥 각 (°)', '피치원 지름 (in)', '피치원 구멍 수', '피치원 간격 (°)', '피치원 빈 자리', '줄·격자 종류', '줄 수', '한 줄의 자리 수', '줄·격자 구멍 수', '줄·격자 간격 (in)', '줄 사이 간격 (in)', '줄·격자 빈 자리', '부품당 개수', '부품 수', '전체 개수', '비고'],
      ['A', '판', '판', '막힘', 0.196850393701, 0.236220472441, '', '', '', '', '', '', '', '', '평평한 바닥', '', '', '', '', '', '', '', '', '', '', '', '', 1, 3, 3, ''],
      ['B', '판', '판', '관통', 0.236220472441, 0.393700787402, '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', 2, 3, 6, ''],
    ]);
    results[of.get(d.scene.meshes[0]!.id)!]!.holes[0]!.steps = [{ kind: 'sink', d: 8, angle: 90 }, { kind: 'sink', d: 9, angle: 120.00000000000001 }];
    const two = holeRows(holeTable(d, results, of, () => true), { factor: 1, unit: 'mm' }).slice(1).find((r) => r[8])!;
    expect(two.slice(8, 10)).toEqual(['8; 9', '90; 120']);
    // 559차: 폭이 같은 키 홈 둘
    results[of.get(d.scene.meshes[0]!.id)!]!.holes[0]!.steps = [{ kind: 'key', d: 6, n: 2 }];
    expect(holeRows(holeTable(d, results, of, () => true), { factor: 1, unit: 'mm' }).slice(1).find((r) => r[12])!.slice(12, 14)).toEqual(['6; 6', '']);
    // 560차: 중간에서 멈춘 키 홈은 길이도
    results[of.get(d.scene.meshes[0]!.id)!]!.holes[0]!.steps = [{ kind: 'key', d: 6, n: 1, depth: 25 }];
    expect(holeRows(holeTable(d, results, of, () => true), { factor: 1, unit: 'mm' }).slice(1).find((r) => r[12])!.slice(12, 14)).toEqual([6, 25]);
  });
});

