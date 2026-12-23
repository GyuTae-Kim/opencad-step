/**
 * 559차: 구멍 표가 세지 못하던 구멍 — 다른 꼴로 적힌 원기둥 벽(src/quadric.ts 알아보기까지) · 키 홈이 난 구멍 · 바닥 모서리를 둥글린 막힌 구멍을
 * 답을 손으로 아는 합성 STEP으로 견준다(실제 CAD 파일 아님). 겉모습이 비슷하지만 세면 안 되는 것도 함께
 */
import { describe, expect, it } from 'vitest';
import { stepEdgeIndex, stepFaceIndex } from '../../src/app/docmake';
import { findHoles, type Hole } from '../../src/app/holes';
import { holeShape } from '../../src/app/holesview';
import { shapeKind } from '../../src/facekind';
import { stepToScene } from '../../src/scene';
import { BOTTOM, box, drilled, hexa, polyline, TOP } from '../holeText';
import { extrude, FreeText, pts, rect, rev, revolve, turned, type Seg } from '../solids';
import { StepText, type P3 } from '../stepText';

const n = (v: number): string => String(Number(v.toPrecision(7)));
const line = (x: Hole): string =>
  [
    `Ø${n(x.d)} ${x.meets ? '만남' : x.through ? '관통' : '막힘'} ${x.approx ? '≈' : ''}${x.approx ? x.depth.toFixed(2) : n(x.depth)}`,
    ...x.steps.map((s) => `${s.kind} ${s.kind === 'key' ? '' : 'Ø'}${n(s.d)}${s.n! > 1 ? ` ×${s.n}` : ''}${s.depth === undefined ? '' : ` ${n(s.depth)}`}${s.angle === undefined ? '' : ` ${n(s.angle)}°`}`),
    ...(x.bottom ? [`${x.bottom}${x.angle ? ` ${n(x.angle)}°` : ''}`] : []),
  ].join(' | ');
const open = (make: (w: StepText) => number, w = new StepText(), closed = true) => {
  const c = w.context();
  w.product('part', [make(w)], c);
  const s = stepToScene(w.bytes(), { name: 'a.stp' });
  if (closed) expect(s.meshes.map((m) => m.closed)).toEqual([true]);
  return { mesh: s.meshes[0]!, faces: stepFaceIndex(s)!, edges: stepEdgeIndex(s) };
};
/** 부품 하나 → [구멍 줄들, 세지 않은 까닭들] */
const find = (make: (w: StepText) => number, w = new StepText()): [string[], string[]] => {
  const { mesh, faces, edges } = open(make, w);
  const r = findHoles(holeShape(mesh, faces, edges)!);
  return [r.holes.map(line).sort(), r.skips.map((x) => x.why)];
};
/** 면마다 「파일이 적은 종류 → 알아본 종류」(알아본 것만) */
const seen = (make: (w: StepText) => number, w: StepText): string[] => {
  const { faces } = open(make, w, false);
  const t = faces.tables[0]!;
  return Array.from(t.kinds, (k, f) => [faces.kinds[k]!, shapeKind(t, f, faces.kinds)]).flatMap(([a, b]) => (a === b ? [] : [`${a} → ${b}`]));
};

type Frame = { o: P3; z: P3 };
/** 원뿔 · 구 · 원환 · 원기둥을 SURFACE_OF_REVOLUTION으로 적는 글쓴이 */
class Turned extends StepText {
  on = false;
  private at = new Map<number, Frame>();
  override ax2(o: P3, z: P3 = [0, 0, 1], x: P3 = [1, 0, 0]): number {
    const id = super.ax2(o, z, x);
    this.at.set(id, { o, z });
    return id;
  }
  override add(type: string, args: string): number {
    const m = this.on ? /^'',#(\d+),([\d.eE+-]+)(?:,([\d.eE+-]+))?$/.exec(args) : null;
    const [a, b] = [Number(m?.[2]), Number(m?.[3])];
    const { o: [x, y, z], z: up } = this.at.get(Number(m?.[1])) ?? { o: [0, 0, 0] as P3, z: [0, 0, 1] as P3 };
    const spin = (c: number): number => super.add('SURFACE_OF_REVOLUTION', `'',#${c},#${super.add('AXIS1_PLACEMENT', `'',#${this.pt([x, y, z])},#${this.dir([0, 0, 1])}`)}`);
    if (type === 'CYLINDRICAL_SURFACE') return spin(this.line([x + a, y, z - 9], [x + a, y, z + 9]));
    if (type === 'CONICAL_SURFACE') return spin(this.line([x + a, y, z], [x + a + Math.tan(b), y, z + up[2]]));
    if (type === 'TOROIDAL_SURFACE') return spin(this.circle([x + a, y, z], b, [0, -1, 0], [1, 0, 0]));
    if (type === 'SPHERICAL_SURFACE') return spin(super.add('TRIMMED_CURVE', `'',#${this.circle([x, y, z], a, [0, -1, 0], [1, 0, 0])},(PARAMETER_VALUE(${-Math.PI / 2})),(PARAMETER_VALUE(${Math.PI / 2})),.T.,.PARAMETER.`));
    return super.add(type, args);
  }
}
/** 원 모서리까지 유리 B-스플라인으로 적는 글쓴이 */
class Splined extends FreeText {
  override circle(o: P3, rad: number, z: P3 = [0, 0, 1], x: P3 = [1, 0, 0]): number {
    const y: P3 = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
    const ring = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1], [1, 0]] as const;
    const poles = ring.map(([u, v]) => `#${this.pt([0, 1, 2].map((k) => o[k]! + rad * (u * x[k]! + v * y[k]!)) as P3)}`);
    return this.raw(
      `(BOUNDED_CURVE() B_SPLINE_CURVE(2,(${poles.join(',')}),.UNSPECIFIED.,.T.,.F.) B_SPLINE_CURVE_WITH_KNOTS((3,2,2,2,3),(0.,0.25,0.5,0.75,1.),.UNSPECIFIED.) CURVE() GEOMETRIC_REPRESENTATION_ITEM() RATIONAL_B_SPLINE_CURVE((${ring.map((_, i) => (i % 2 ? Math.SQRT1_2 : 1).toFixed(15)).join(',')})) REPRESENTATION_ITEM(''))`,
    );
  }
}

interface Keyed {
  /** 아래에서 위로 [z, 반지름] — 반지름이 바뀌면 원뿔 */
  at: [number, number][];
  /** 폭 2 · 바닥 y = ±6.5인 키 홈 수 */
  keys?: 1 | 2;
  /** 벽을 두 반쪽 면으로 */
  halves?: boolean;
  /** 키 홈 위에 온전한 원기둥 [반지름, 덩어리 높이] */
  cbore?: [number, number];
}
/** 40 × 40 덩어리 가운데에 z축 구멍과 끝에서 끝까지의 키 홈. 첫 높이가 0보다 크면 그 높이가 평평한 바닥 */
function keyed(w: StepText, { at, keys = 1, halves = false, cbore }: Keyed): number {
  const top = at.length - 1;
  const h = at[top]![0];
  /** 테두리 자리: 키 홈 s의 오른쪽 · 왼쪽 옆(폭의 반 1), 또는 벽을 나누는 (0, -r) */
  type Side = 'r+' | 'l+' | 'r-' | 'l-' | 's';
  const spot = (b: Side, r: number): [number, number] => {
    if (b === 's') return [0, -r];
    const s = b[1] === '+' ? 1 : -1;
    return [b[0] === 'r' ? s : -s, s * Math.sqrt(r * r - 1)];
  };
  const sectors: [Side, Side][] = keys === 2 ? [['l+', 'r-'], ['l-', 'r+']] : halves ? [['l+', 's'], ['s', 'r+']] : [['l+', 'r+']];
  const sides = [...new Set(sectors.flat())];
  const p3 = (b: Side, l: number): P3 => [...spot(b, at[l]![1]), at[l]![0]];
  const V = Object.fromEntries(sides.map((b) => [b, at.map((_, l) => w.vertex(p3(b, l)))])) as Record<Side, number[]>;
  const arcs = sectors.map(([a, b]) => at.map(([z, r], l) => w.edge(V[a][l]!, V[b][l]!, w.circle([0, 0, z], r))));
  const ups = Object.fromEntries(
    sides.map((b) => [
      b,
      at.slice(1).map(([z1, r1], l) => {
        const [z0, r0] = at[l]!;
        const curve = r0 === r1 || b === 's' ? w.line(p3(b, l), p3(b, l + 1)) : polyline(w, Array.from({ length: 17 }, (_, i): P3 => [...spot(b, r0 + ((r1 - r0) * i) / 16), z0 + ((z1 - z0) * i) / 16]));
        return w.edge(V[b][l]!, V[b][l + 1]!, curve);
      }),
    ]),
  ) as Record<Side, number[]>;
  const faces: number[] = [];
  sectors.forEach(([a, b], s) =>
    at.slice(1).forEach(([z1, r1], l) => {
      const [z0, r0] = at[l]!;
      const surf = r0 === r1 ? w.add('CYLINDRICAL_SURFACE', `'',#${w.ax2([0, 0, 0])},${r0}.`) : w.add('CONICAL_SURFACE', `'',#${w.ax2([0, 0, z0])},${r0}.,${Math.atan((r1 - r0) / (z1 - z0))}`);
      faces.push(w.face([w.bound(w.loop([w.oe(arcs[s]![l]!, false), w.oe(ups[a][l]!, true), w.oe(arcs[s]![l + 1]!, true), w.oe(ups[b][l]!, false)]))], surf, false));
    }),
  );
  /** 높이마다 홈 테두리(벽 → 바닥 오른쪽 → 바닥 왼쪽 → 벽) */
  const notch = (keys === 2 ? (['+', '-'] as const) : (['+'] as const)).map((k) => {
    const s = k === '+' ? 1 : -1;
    const [R, L] = [`r${k}`, `l${k}`] as [Side, Side];
    const deep = [0, top].map((l): P3[] => [[s, s * 6.5, at[l]![0]], [-s, s * 6.5, at[l]![0]]]);
    const D = deep.map((q) => q.map((p) => w.vertex(p)));
    const rims = [0, top].map((l, e) => [w.edge(V[R][l]!, D[e]![0]!, w.line(p3(R, l), deep[e]![0]!)), w.edge(D[e]![0]!, D[e]![1]!, w.line(deep[e]![0]!, deep[e]![1]!)), w.edge(D[e]![1]!, V[L][l]!, w.line(deep[e]![1]!, p3(L, l)))]);
    const [ur, ul] = [0, 1].map((i) => w.edge(D[0]![i]!, D[1]![i]!, w.line(deep[0]![i]!, deep[1]![i]!))) as [number, number];
    faces.push(
      w.face([w.bound(w.loop([...ups[R].map((e) => w.oe(e, true)), w.oe(rims[1]![0]!, true), w.oe(ur, false), w.oe(rims[0]![0]!, false)]))], w.plane(deep[0]![0]!, [-s, 0, 0], [0, 0, 1])),
      w.face([w.bound(w.loop([w.oe(rims[0]![2]!, false), w.oe(ul, true), w.oe(rims[1]![2]!, true), ...[...ups[L]].reverse().map((e) => w.oe(e, false))]))], w.plane(deep[0]![1]!, [s, 0, 0], [0, 0, 1])),
      w.face([w.bound(w.loop([w.oe(ur, true), w.oe(rims[1]![1]!, true), w.oe(ul, false), w.oe(rims[0]![1]!, false)]))], w.plane(deep[0]![0]!, [0, -s, 0], [0, 0, 1])),
    );
    return { rims, after: R };
  });
  /** 위에서 볼 때 반시계로 도는 온 테두리 */
  const contour = (e: 0 | 1): number[] =>
    sectors.flatMap(([, b], s) => [arcs[s]![e ? top : 0]!, ...(notch.find((x) => x.after === b)?.rims[e]! ?? [])]);
  const fwd = (e: 0 | 1): number[] => contour(e).map((x) => w.oe(x, true));
  const back = (e: 0 | 1): number[] => contour(e).reverse().map((x) => w.oe(x, false));
  let mouth = [back(1)];
  if (cbore) {
    const t = turned(w, pts([cbore[0], cbore[1]], [cbore[0], h]), [0, 0], true);
    faces.push(...t.faces, w.face([w.bound(w.loop([w.oe(t.ring[1]!, true)])), w.bound(w.loop(back(1)), false)], w.plane([0, 0, h])));
    mouth = [[w.oe(t.ring[0]!, false)]];
  }
  const through = at[0]![0] === 0;
  if (!through) faces.push(w.face([w.bound(w.loop(fwd(0)))], w.plane([0, 0, at[0]![0]])));
  return w.solid([...hexa(w, box(-20, -20, 0, 20, 20, cbore ? cbore[1] : h), { [TOP]: mouth, ...(through ? { [BOTTOM]: [fwd(0)] } : {}) }), ...faces], '');
}

describe('559차 구멍 찾기: 다른 꼴로 적힌 원기둥 벽', () => {
  const plate = (w: StepText): number =>
    drilled(w, [120, 30, 10], [[15, 15, pts([3, 10], [3, 0])], [35, 15, pts([5.5, 10], [5.5, 4], [3.3, 4], [3.3, 0])], [55, 15, pts([4, 10], [4, 3], [0, 3])], [75, 15, pts([2.5, 10], [2.5, 2], [0, 0.5])]]);
  const want = [['Ø5 막힘 8 | cone 118.0725°', 'Ø6 관통 10', 'Ø6.6 관통 10 | bore Ø11 6', 'Ø8 막힘 7 | flat'], []];

  it('돌린 직선 · 민 원 · 유리 B-스플라인 원기둥도 같은 답이고, 원 모서리까지 B-스플라인이어도 근삿값이 아니다', () => {
    expect(find(plate)).toEqual(want);
    for (const form of ['돌출', '회전', 'B-스플라인'] as const)
      for (const w of [new FreeText(), new Splined()]) {
        w.form = form;
        const [holes, skips] = find(plate, w);
        expect([holes, skips], `${form} ${w.constructor.name}`).toEqual(want);
      }
  });

  it('돌린 원 · 비스듬한 직선은 원환 · 구 · 원뿔로 알아본다', () => {
    const w = new Turned();
    w.on = true;
    const shape = (x: StepText): number => drilled(x, [80, 30, 12], [[15, 15, pts([7, 12], [4, 9], [4, 0])], [40, 15, [{ p: [5, 12] }, { p: [5, 6], arc: [0, 6, false] }, { p: [0, 1] }]], [65, 15, [{ p: [6, 12] }, { p: [6, 4], arc: [4, 4, false] }, { p: [4, 2] }, { p: [0, 2] }]]]);
    expect(seen(shape, w).sort()).toEqual(['revolution → cone', ...Array<string>(3).fill('revolution → cylinder'), 'revolution → sphere', 'revolution → torus']);
    const v = new Turned();
    v.on = true;
    expect(find(shape, v)).toEqual([['Ø10 막힘 6 | ball', 'Ø12 막힘 10 | flat', 'Ø8 관통 12 | sink Ø14 90°'], []]);
  });

  it('항아리 꼴 회전면 · 타원을 민 면 · 거의 둥근 B-스플라인은 원기둥이 아니라 세지 않고 알린다', () => {
    /** 원기둥 벽을 다른 곡면으로 바꿔 적는다(테두리 원은 그대로) */
    class Swap extends StepText {
      make: ((r: number) => number) | null = null;
      override add(type: string, args: string): number {
        const m = this.make && type === 'CYLINDRICAL_SURFACE' ? /,([\d.]+)$/.exec(args) : null;
        return m ? this.make!(Number(m[1])) : super.add(type, args);
      }
    }
    const hole = (w: StepText): number => drilled(w, [30, 30, 10], [[15, 15, pts([5, 10], [5, 0])]]);
    const jar = (bulge: number): Swap => {
      const w = new Swap();
      // 위아래 테두리는 반지름 5, 가운데가 bulge만큼 부푼 회전면
      w.make = (r) => {
        const c = w.add('B_SPLINE_CURVE_WITH_KNOTS', `'',2,(${[[r, 0], [r + 2 * bulge, 5], [r, 10]].map(([x, z]) => `#${w.pt([15 + x!, 15, z!])}`).join(',')}),.UNSPECIFIED.,.F.,.F.,(3,3),(0.,1.),.UNSPECIFIED.`);
        return w.add('SURFACE_OF_REVOLUTION', `'',#${c},#${w.add('AXIS1_PLACEMENT', `'',#${w.pt([15, 15, 0])},#${w.dir([0, 0, 1])}`)}`);
      };
      return w;
    };
    expect(find(hole, jar(1))).toEqual([[], ['free']]);
    expect(seen(hole, jar(0.01))).toEqual([]);
    /** 유리 B-스플라인 원기둥의 무게 · 조절점을 조금 바꾼 것 */
    const nearly = (weight: number, sx = 1): Swap => {
      const w = new Swap();
      const ring = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1], [1, 0]] as const;
      w.make = (r) =>
        w.raw(
          `(BOUNDED_SURFACE() B_SPLINE_SURFACE(2,1,(${ring.map(([u, v]) => `(${[-1, 11].map((z) => `#${w.pt([15 + r * u * sx, 15 + r * v, z])}`).join(',')})`).join(',')}),.UNSPECIFIED.,.T.,.F.,.F.) B_SPLINE_SURFACE_WITH_KNOTS((3,2,2,2,3),(2,2),(0.,0.25,0.5,0.75,1.),(0.,1.),.UNSPECIFIED.) GEOMETRIC_REPRESENTATION_ITEM() RATIONAL_B_SPLINE_SURFACE(((${ring.map((_, i) => (i % 2 ? `${weight},${weight}` : '1.,1.')).join('),(')}))) REPRESENTATION_ITEM('') SURFACE())`,
        );
      return w;
    };
    expect(seen(hole, nearly(Math.SQRT1_2))).toEqual(['bspline → cylinder']);
    // 무게를 소수 넷째 자리로 적은 것은 반올림 안(0.0001 mm), 가운데가 0.02 mm 부푼 것 · 0.05 mm 눌린 타원은 원기둥이 아니다
    expect(seen(hole, nearly(0.7071))).toEqual(['bspline → cylinder']);
    expect(seen(hole, nearly(0.715))).toEqual([]);
    expect(seen(hole, nearly(Math.SQRT1_2, 0.99))).toEqual([]);
  });

  it('소수 셋째 자리로 반올림한 파일의 유리 B-스플라인 원기둥도 센다', () => {
    class Short extends Splined {
      override pt(p: P3): number {
        return this.add('CARTESIAN_POINT', `'',(${p.map((v) => v.toFixed(3)).join(',')})`);
      }
    }
    const w = new Short();
    w.form = 'B-스플라인';
    const [holes, skips] = find((x) => drilled(x, [60, 30, 10], [[15.1234, 15.5678, pts([3.1234, 10], [3.1234, 0])], [40.4321, 14.8765, pts([4, 10], [4, 3], [0, 3])]]), w);
    expect(skips).toEqual([]);
    expect(holes.map((x) => x.replace(/^Ø([\d.]+)/, (_, d: string) => `Ø${Number(d).toFixed(2)}`))).toEqual(['Ø6.25 관통 10', 'Ø8.00 막힘 7 | flat']);
  });
});

describe('559차 구멍 찾기: 키 홈이 난 구멍', () => {
  it('끝에서 끝까지 난 키 홈: 관통 · 막힘 · 반쪽 두 면 · 홈 둘 · 모따기한 어귀 · 넓은 단 아래', () => {
    expect(find((w) => keyed(w, { at: [[0, 5], [10, 5]] }))).toEqual([['Ø10 관통 10 | key 2'], []]);
    expect(find((w) => keyed(w, { at: [[3, 5], [10, 5]] }))).toEqual([['Ø10 막힘 7 | key 2 | flat'], []]);
    expect(find((w) => keyed(w, { at: [[0, 5], [10, 5]], halves: true }))).toEqual([['Ø10 관통 10 | key 2'], []]);
    expect(find((w) => keyed(w, { at: [[0, 5], [10, 5]], keys: 2 }))).toEqual([['Ø10 관통 10 | key 2 ×2'], []]);
    expect(find((w) => keyed(w, { at: [[0, 5], [9.5, 5], [10, 5.5]] }))).toEqual([['Ø10 관통 10 | sink Ø11 90° | key 2'], []]);
    expect(find((w) => keyed(w, { at: [[0, 5], [9.5, 5], [10, 5.5]], keys: 2 }))).toEqual([['Ø10 관통 10 | sink Ø11 90° | key 2 ×2'], []]);
    // 전에는 넓은 단만 「Ø18 막힘 4 · 평평한 바닥」으로 셌다
    expect(find((w) => keyed(w, { at: [[0, 5], [6, 5]], cbore: [9, 10] }))).toEqual([['Ø10 관통 10 | bore Ø18 4 | key 2'], []]);
  });

  it('홈 바닥에서 더 가는 구멍이 이어져도 한 구멍, 끝이 둥근 홈도 홈', () => {
    const y = Math.sqrt(24);
    const slot: Seg[] = rev([{ p: [-1, y], arc: [0, 0, true] }, { p: [1, y] }, { p: [1, 6.5] }, { p: [-1, 6.5] }]);
    expect(find((w) => extrude(w, [rect(-20, -10, 20, 10), slot], 0, 8, 4, { at: [0, 0], prof: pts([2, 4], [2, 0]) }))).toEqual([['Ø4 관통 8 | bore Ø10 4 | key 2'], []]);
    const round: Seg[] = rev([{ p: [-1, y], arc: [0, 0, true] }, { p: [1, y] }, { p: [1, 6], arc: [0, 6, true] }, { p: [-1, 6] }]);
    expect(find((w) => extrude(w, [rect(-20, -10, 20, 10), round], 0, 8))).toEqual([['Ø10 관통 8 | key 2'], []]);
  });

  it('겹쳐 뚫은 두 구멍(560차부터 저마다 센다) · 평평하게 깎은 D자 구멍 · 옆으로 열린 홈 · 장원은 키 홈이 난 구멍이 아니다', () => {
    const h5 = Math.sqrt(5);
    expect(find((w) => extrude(w, [rect(-20, -10, 20, 10), rev([{ p: [0, -h5], arc: [2, 0, true] }, { p: [0, h5], arc: [-2, 0, true] }])], 0, 8))).toEqual([['Ø6 관통 8', 'Ø6 관통 8'], []]);
    // D자: 반지름 5, y = 4에서 깎음(감싼 각 286°)
    expect(find((w) => extrude(w, [rect(-20, -10, 20, 10), rev([{ p: [-3, 4], arc: [0, 0, true] }, { p: [3, 4] }])], 0, 8))).toEqual([[], ['side']]);
    // 구멍에서 옆면까지 이어진 홈(벽은 반 바퀴를 넘는다)
    const y = Math.sqrt(24);
    const cut: Seg[] = [{ p: [-20, -10] }, { p: [20, -10] }, { p: [20, 10] }, { p: [1, 10] }, { p: [1, y], arc: [0, 0, false] }, { p: [-1, y] }, { p: [-1, 10] }, { p: [-20, 10] }];
    expect(find((w) => extrude(w, [cut], 0, 8))).toEqual([[], ['side']]);
    expect(find((w) => extrude(w, [rect(-20, -10, 20, 10), rev([{ p: [-4, -3] }, { p: [4, -3], arc: [4, 0, true] }, { p: [4, 3] }, { p: [-4, 3], arc: [-4, 0, true] }])], 0, 8))).toEqual([[], []]);
    // 네모 구멍 모서리의 안쪽 둥글림 넷(같은 축이 아니다)
    const r = 2;
    const sq: Seg[] = rev([{ p: [-6, -8] }, { p: [6, -8], arc: [6, -6, true] }, { p: [8, -6] }, { p: [8, 6], arc: [6, 6, true] }, { p: [6, 8] }, { p: [-6, 8], arc: [-6, 6, true] }, { p: [-8, 6] }, { p: [-8, -6], arc: [-6, -6, true] }]);
    expect(r).toBe(8 - 6);
    expect(find((w) => extrude(w, [rect(-20, -10, 20, 10), sq], 0, 8))).toEqual([[], []]);
  });
});

describe('559차 구멍 찾기: 바닥 모서리를 둥글린 막힌 구멍', () => {
  it('깊이는 둥글림을 넘어 평평한 바닥까지. 원뿔 바닥 · 둥근 바닥 · 관통 구멍의 둥근 어귀는 전과 같다', () => {
    const got = find((w) =>
      drilled(w, [150, 30, 12], [
        // 둥글림 1, 바닥 z = 2
        [15, 15, [{ p: [4, 12] }, { p: [4, 3], arc: [3, 3, false] }, { p: [3, 2] }, { p: [0, 2] }]],
        // 카운터보어 아래에서도
        [35, 15, [{ p: [7, 12] }, { p: [7, 9] }, { p: [5, 9] }, { p: [5, 4], arc: [3, 4, false] }, { p: [3, 2] }, { p: [0, 2] }]],
        // 둥글림이 반지름만큼이면 둥근 바닥
        [55, 15, [{ p: [4.5, 12] }, { p: [4.5, 6], arc: [0, 6, false] }, { p: [0, 1.5] }]],
        [75, 15, pts([2.5, 12], [2.5, 4], [0, 2.5])],
        [95, 15, pts([3, 12], [3, 5], [0, 5])],
        [115, 15, [{ p: [6, 12], arc: [6, 11, true] }, { p: [5, 11] }, { p: [5, 0] }]],
      ]),
    );
    expect(got).toEqual([['Ø10 관통 12', 'Ø10 막힘 10 | bore Ø14 3 | flat', 'Ø5 막힘 8 | cone 118.0725°', 'Ø6 막힘 7 | flat', 'Ø8 막힘 10 | flat', 'Ø9 막힘 6 | ball'], []]);
  });

  it('밑에서 뚫은 구멍(찾는 쪽이 거꾸로)도 같은 깊이', () => {
    // 컵: 바깥 Ø20 높이 12, 속 Ø12가 아래로 열리고 안쪽 모서리 둥글림 1.5, 바닥 z = 9
    expect(find((w) => revolve(w, [{ p: [6, 0] }, { p: [10, 0] }, { p: [10, 12] }, { p: [0, 12] }, { p: [0, 9] }, { p: [4.5, 9], arc: [4.5, 7.5, false] }, { p: [6, 7.5] }]))).toEqual([['Ø12 막힘 9 | flat'], []]);
  });
});
