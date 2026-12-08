/**
 * 434차: 끝 매듭(처음·끝 값) 배수가 차수 + 1을 넘는 B-스플라인(ISO 10303-42 constraints_param_b_spline — 끝 배수 ≤ 차수 + 1).
 * 전: 첫(끝) 기저 함수가 늘 0이라 첫(끝) 조절점을 말없이 건너뛰어 곡선이 첫·끝 조절점에 닿지 않고, 면 모서리는 꼭짓점에서 떠나지 않으며,
 *     곡면은 첫 조절점 줄을 뺀 다른 조각을 그렸다 — 경고 없이. 조절점 수가 정상 매듭 그대로라 배수 합이 넘친 꼴은 414차 양 끝 맞추기가
 *     반대쪽 끝을 깎아 매개 범위까지 바뀌었다.
 * 후: 파일의 끝 배수가 차수 + 1을 넘고 맞춘 매듭 벡터에도 남으면 432차와 같은 길(「지원하지 않는 개체」) — 와이어는 그 곡선만 빼고,
 *     면 모서리는 두 꼭짓점을 잇는 선분(408차 길), 곡면은 「삼각화하지 못한 면」. 정상 끝 배수 · 414차 맞추기로 정상 벡터가 되는 꼴 ·
 *     파일 끝 배수는 정상인데 늘이기로 생긴 꼴(배수 합 맞추기 — 결정 거리)은 옛 동작 그대로(대조).
 * 재발 막기: nurbs.ts expandKnots의 끝 배수 검사를 소스 글로 지킨다.
 * 작은 합성 입력 — 로컬 2초 안.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Scene3d } from 'opencad-viewer3d/types';
import { describe, expect, it } from 'vitest';
import { type StepMeta, stepToScene } from '../../src/scene';
import { StepText } from '../stepText';

type P = [number, number, number];
type Row = { what: string; deg: number; mults: string; knots: string; rational?: boolean; n?: number };
type PairRow = { what: string; deg: number; n: number; normal: string; bad: string; knots: string };
type SurfRow = { what: string; um: string; uk: string; vm: string; vk: string };
const meta = (s: Scene3d): StepMeta => s.meta as unknown as StepMeta;
const warn = (s: Scene3d): string => (s.warnings ?? []).join('\n');
const UNSUPPORTED = /지원하지 않는 개체 \S+ 1개/;

/** 조절점 수 = 배수 합 − 차수 − 1 */
const nCtrl = (deg: number, mults: string): number =>
  mults
    .replace(/[()]/g, '')
    .split(',')
    .reduce((a, b) => a + Number(b), 0) -
  deg -
  1;

/** x 0~2에 고르게, y는 0·1을 번갈아(sign으로 뒤집음) */
const zig = (n: number, sign = 1): P[] => Array.from({ length: n }, (_, i) => [(2 * i) / (n - 1), sign * (i % 2), 0] as P);

/** B_SPLINE_CURVE_WITH_KNOTS(조절점 수는 n, 없으면 배수 합에서) — rational이면 무게 모두 1인 RATIONAL 복합 개체 */
function curve(w: StepText, r: Row, sign = 1): number {
  const n = r.n ?? nCtrl(r.deg, r.mults);
  const c = `(${zig(n, sign)
    .map((p) => `#${w.pt(p)}`)
    .join(',')})`;
  if (!r.rational) return w.add('B_SPLINE_CURVE_WITH_KNOTS', `'',${r.deg},${c},.UNSPECIFIED.,.F.,.F.,${r.mults},${r.knots},.UNSPECIFIED.`);
  const wts = `(${Array.from({ length: n }, () => '1.').join(',')})`;
  return w.raw(
    `(BOUNDED_CURVE() B_SPLINE_CURVE(${r.deg},${c},.UNSPECIFIED.,.F.,.F.) B_SPLINE_CURVE_WITH_KNOTS(${r.mults},${r.knots},.UNSPECIFIED.) CURVE() GEOMETRIC_REPRESENTATION_ITEM() RATIONAL_B_SPLINE_CURVE(${wts}) REPRESENTATION_ITEM(''))`,
  );
}

/** 그린 점 모두 — wire면 와이어 선만, 아니면 면 삼각형(edges면 모서리 선도) */
function points(s: Scene3d, wire: boolean, edges = true): P[] {
  const out: P[] = [];
  const take = (p: ArrayLike<number> | undefined, o?: readonly number[]) => {
    if (!p) return;
    for (let i = 0; i + 2 < p.length; i += 3) out.push([p[i]! + (o?.[0] ?? 0), p[i + 1]! + (o?.[1] ?? 0), p[i + 2]! + (o?.[2] ?? 0)]);
  };
  if (wire) for (const l of s.lines) take(l.positions, l.origin);
  else
    for (const m of s.meshes) {
      take(m.positions, m.origin);
      if (edges) take(m.edges, m.origin);
    }
  return out;
}

/** 점들의 k축 가장 작은 값과 가장 큰 값 */
function span(ps: P[], k: number): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (const p of ps) {
    lo = Math.min(lo, p[k]);
    hi = Math.max(hi, p[k]);
  }
  return [lo, hi];
}

/** 와이어 둘: (가) 곡선(z = 0), (나) 이웃 선(z = 5에서 x 0~10 — 늘 그림) */
function wires(r: Row): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const next = w.add('TRIMMED_CURVE', `'',#${w.line([0, 0, 5], [10, 0, 5])},(PARAMETER_VALUE(0.)),(PARAMETER_VALUE(1.)),.T.,.PARAMETER.`);
  const set = w.add('GEOMETRIC_CURVE_SET', `'',(#${curve(w, r)},#${next})`);
  w.product('wire', [set], ctx, 'GEOMETRICALLY_BOUNDED_WIREFRAME_SHAPE_REPRESENTATION');
  return w.bytes();
}

function wirePoints(s: Scene3d): { curve: P[]; next: P[] } {
  const ps = points(s, true);
  return { curve: ps.filter((p) => Math.abs(p[2]) < 1e-6), next: ps.filter((p) => Math.abs(p[2] - 5) < 1e-6) };
}

/**
 * 비틀린 쌍선형 조각 면 하나(네 귀퉁이가 한 평면에 있지 않다 — 곡면을 못 읽으면 평면으로 대신 그릴 수 없어 「삼각화하지 못한 면」).
 * u·v 차수 1 — 조절점은 두 귀퉁이 줄 사이에 고르게(곧은 줄 위라 정상 매듭이면 늘 같은 쌍선형 조각)
 */
function patch(r: SurfRow): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const C: P[] = [
    [0, 0, 0],
    [10, 0, 0],
    [10, 10, 0],
    [0, 10, 5],
  ];
  const lerp = (a: P, b: P, t: number): P => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const nu = nCtrl(1, r.um);
  const nv = nCtrl(1, r.vm);
  const rows = Array.from({ length: nu }, (_, i) => {
    const a = lerp(C[0]!, C[3]!, i / (nu - 1));
    const b = lerp(C[1]!, C[2]!, i / (nu - 1));
    return `(${Array.from({ length: nv }, (_, j) => `#${w.pt(lerp(a, b, j / (nv - 1)))}`).join(',')})`;
  });
  const s = w.add('B_SPLINE_SURFACE_WITH_KNOTS', `'',1,1,(${rows.join(',')}),.UNSPECIFIED.,.F.,.F.,.F.,${r.um},${r.vm},${r.uk},${r.vk},.UNSPECIFIED.`);
  const V = C.map((p) => w.vertex(p));
  const es = C.map((p, i) => w.edge(V[i]!, V[(i + 1) % 4]!, w.line(p, C[(i + 1) % 4]!)));
  const face = w.face([w.bound(w.loop(es.map((e) => w.oe(e, true))))], s);
  const shell = w.add('OPEN_SHELL', `'',(#${face})`);
  w.product('patch', [w.add('SHELL_BASED_SURFACE_MODEL', `'',(#${shell})`)], ctx, 'MANIFOLD_SURFACE_SHAPE_REPRESENTATION');
  return w.bytes();
}

/** 평면 z = 0 위 2×2 네모 면: 모서리 A(0,0)→B(2,0)는 r 곡선(y는 0·−1 번갈아), 나머지는 선 */
function squareFace(r: Row): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const C: P[] = [
    [0, 0, 0],
    [2, 0, 0],
    [2, 2, 0],
    [0, 2, 0],
  ];
  const V = C.map((p) => w.vertex(p));
  const es = C.map((p, i) => w.edge(V[i]!, V[(i + 1) % 4]!, i === 0 ? curve(w, r, -1) : w.line(p, C[(i + 1) % 4]!)));
  const face = w.face([w.bound(w.loop(es.map((e) => w.oe(e, true))))], w.plane([0, 0, 0]));
  w.product('square', [w.solid([face], 'square')], ctx);
  return w.bytes();
}

/** 정상 끝 배수(= 차수 + 1) — 곡선이 첫·끝 조절점(x 0·2)에 닿음 */
const GOOD_WIRES: Row[] = [
  { what: '차수 2·끝 배수 3', deg: 2, mults: '(3,3)', knots: '(0.,1.)' },
  { what: '차수 2·끝 배수 3·안 매듭 하나', deg: 2, mults: '(3,1,3)', knots: '(0.,0.5,1.)' },
  { what: '차수 3·끝 배수 4', deg: 3, mults: '(4,4)', knots: '(0.,1.)' },
  { what: '차수 1·끝 배수 2', deg: 1, mults: '(2,2)', knots: '(0.,1.)' },
  { what: '유리 곡선 차수 2·끝 배수 3', deg: 2, mults: '(3,3)', knots: '(0.,1.)', rational: true },
  { what: '끝 매듭 값 되풀이 — 처음 배수 합 3 = 차수 + 1', deg: 2, mults: '(1,2,3)', knots: '(0.,0.,1.)' },
];

/** 조절점은 정상 매듭 개수 그대로 · 끝 배수만 올려 배수 합이 넘친 꼴 가운데 414차 양 끝 맞추기가 정상 벡터로 되돌리는 것 — 옛 동작 */
const TRIMMED_OK: PairRow[] = [
  { what: '조절점 3·처음 4', deg: 2, n: 3, normal: '(3,3)', bad: '(4,3)', knots: '(0.,1.)' },
  { what: '조절점 3·양 끝 4', deg: 2, n: 3, normal: '(3,3)', bad: '(4,4)', knots: '(0.,1.)' },
  { what: '조절점 3·양 끝 5', deg: 2, n: 3, normal: '(3,3)', bad: '(5,5)', knots: '(0.,1.)' },
  { what: '조절점 4·끝 4·안 매듭', deg: 2, n: 4, normal: '(3,1,3)', bad: '(3,1,4)', knots: '(0.,0.5,1.)' },
];

/** 파일 끝 배수는 정상인데 조절점이 하나 많아 414차 늘이기가 끝 배수를 차수 + 2로 만든 꼴 — 배수 합 맞추기(결정 거리), 옛 동작 */
const PADDED: Row = { what: '끝 배수 3·조절점 4(합 하나 모자람)', deg: 2, mults: '(3,3)', knots: '(0.,1.)', n: 4 };

/** 배수 합 = 조절점 수 + 차수 + 1(개수 맞음) — 끝 배수만 차수 + 1을 넘음 */
const BAD_WIRES: Row[] = [
  { what: '차수 2·처음 배수 4(차수 + 2)', deg: 2, mults: '(4,3)', knots: '(0.,1.)' },
  { what: '차수 2·끝 배수 4(차수 + 2)', deg: 2, mults: '(3,4)', knots: '(0.,1.)' },
  { what: '차수 2·양 끝 배수 4', deg: 2, mults: '(4,4)', knots: '(0.,1.)' },
  { what: '차수 2·처음 배수 5(차수 + 3)', deg: 2, mults: '(5,3)', knots: '(0.,1.)' },
  { what: '차수 2·처음 배수 4·안 매듭 하나', deg: 2, mults: '(4,1,3)', knots: '(0.,0.5,1.)' },
  { what: '차수 3·처음 배수 5', deg: 3, mults: '(5,4)', knots: '(0.,1.)' },
  { what: '차수 1·처음 배수 3', deg: 1, mults: '(3,2)', knots: '(0.,1.)' },
  { what: '유리 곡선 차수 2·처음 배수 4', deg: 2, mults: '(4,3)', knots: '(0.,1.)', rational: true },
  { what: '끝 매듭 값 되풀이 — 처음 배수 합 4', deg: 2, mults: '(1,3,3)', knots: '(0.,0.,1.)' },
];

/** 조절점은 정상 매듭 개수 그대로 · 끝 배수를 올린 꼴 가운데 414차 맞추기가 반대쪽 끝을 깎아 끝 배수 > 차수 + 1이 남는 것 */
const TRIMMED_BAD: Row[] = [
  { what: '조절점 3·끝 4(처음 쪽이 깎임)', deg: 2, mults: '(3,4)', knots: '(0.,1.)', n: 3 },
  { what: '조절점 4·처음 4·안 매듭(끝 쪽이 깎임)', deg: 2, mults: '(4,1,3)', knots: '(0.,0.5,1.)', n: 4 },
];

const UV2 = { vm: '(2,2)', vk: '(0.,1.)' };
const GOOD_SURF: SurfRow = { what: 'u 끝 배수 2·안 매듭 하나', um: '(2,1,2)', uk: '(0.,0.5,1.)', ...UV2 };
const BAD_SURFS: SurfRow[] = [
  { what: 'u 처음 배수 3(차수 + 2)', um: '(3,2)', uk: '(0.,1.)', ...UV2 },
  { what: 'u 끝 배수 3', um: '(2,3)', uk: '(0.,1.)', ...UV2 },
  { what: 'u 처음 배수 4(차수 + 3)', um: '(4,2)', uk: '(0.,1.)', ...UV2 },
  { what: 'v 처음 배수 3', um: '(2,2)', uk: '(0.,1.)', vm: '(3,2)', vk: '(0.,1.)' },
];

const GOOD_EDGE: Row = { what: '차수 2·(3,2,3)', deg: 2, mults: '(3,2,3)', knots: '(0.,0.5,1.)' };
const BAD_EDGES: Row[] = [
  { what: '차수 2·처음 배수 4·(4,1,3)', deg: 2, mults: '(4,1,3)', knots: '(0.,0.5,1.)' },
  { what: '차수 2·처음 배수 5·(5,3)', deg: 2, mults: '(5,3)', knots: '(0.,1.)' },
];

describe('정상 끝 배수와 414차 맞추기로 정상이 되는 꼴은 옛 동작 그대로(대조, 434차)', () => {
  it.each(GOOD_WIRES)('와이어 $what: 첫·끝 조절점(x 0·2)에 닿고 경고 0', (r) => {
    const s = stepToScene(wires(r));
    const { curve: ps } = wirePoints(s);
    expect(ps.length).toBeGreaterThan(1);
    expect(span(ps, 0)).toEqual([0, 2]);
    expect(s.warnings ?? []).toEqual([]);
  });

  it.each(TRIMMED_OK)('와이어 $what: 정상 매듭과 점이 하나하나 같고 경고 0', ({ deg, n, normal, bad, knots }) => {
    const a = stepToScene(wires({ what: '', deg, n, mults: normal, knots }));
    const b = stepToScene(wires({ what: '', deg, n, mults: bad, knots }));
    expect(wirePoints(a).curve.length).toBeGreaterThan(1);
    expect(wirePoints(b).curve).toEqual(wirePoints(a).curve);
    expect(b.warnings ?? []).toEqual([]);
  });

  it(`와이어 ${PADDED.what}: 그려짐·경고 0(배수 합 맞추기 — 옛 동작)`, () => {
    const s = stepToScene(wires(PADDED));
    expect(wirePoints(s).curve.length).toBeGreaterThan(1);
    expect(s.warnings ?? []).toEqual([]);
  });

  it(`곡면 ${GOOD_SURF.what}: 비틀린 조각을 그림(빠진 면 0)`, () => {
    const s = stepToScene(patch(GOOD_SURF));
    expect(meta(s).stats.failedFaces).toBe(0);
    expect(s.warnings ?? []).toEqual([]);
  });

  it(`면 모서리 ${GOOD_EDGE.what}: 곡선 모서리 그대로(선분 아님)`, () => {
    const s = stepToScene(squareFace(GOOD_EDGE));
    expect(meta(s).stats.failedFaces).toBe(0);
    expect(span(points(s, false), 1)[0]).toBeLessThan(-0.2);
    expect(s.warnings ?? []).toEqual([]);
  });
});

describe('끝 배수 > 차수 + 1인 B-스플라인은 읽지 못한 것으로 — 조절점을 건너뛴 그림 0(434차)', () => {
  it.each(BAD_WIRES)('와이어 $what: 그 곡선만 빼고 이웃 선은 그림, 「지원하지 않는 개체」 한 번', (r) => {
    const s = stepToScene(wires(r));
    const { curve: ps, next } = wirePoints(s);
    expect(ps).toEqual([]);
    expect(span(next, 0)).toEqual([0, 10]);
    expect(warn(s)).toMatch(UNSUPPORTED);
    expect(warn(s)).not.toContain('읽지 못해 뺀 부분');
  });

  it.each(TRIMMED_BAD)('와이어 $what: 맞춘 벡터에도 끝 배수가 남아 「지원하지 않는 개체」', (r) => {
    const s = stepToScene(wires(r));
    const { curve: ps, next } = wirePoints(s);
    expect(ps).toEqual([]);
    expect(span(next, 0)).toEqual([0, 10]);
    expect(warn(s)).toMatch(UNSUPPORTED);
  });

  it.each(BAD_SURFS)('곡면 $what: 「삼각화하지 못한 면」·「지원하지 않는 개체」', (r) => {
    const s = stepToScene(patch(r));
    expect(meta(s).stats.failedFaces).toBe(1);
    expect(warn(s)).toMatch(UNSUPPORTED);
  });

  it.each(BAD_EDGES)('면 모서리 $what: 두 꼭짓점을 잇는 선분(408차 길) — 면은 그대로, 「지원하지 않는 개체」', (r) => {
    const s = stepToScene(squareFace(r));
    expect(meta(s).stats.failedFaces).toBe(0);
    const ps = points(s, false);
    expect(ps.length).toBeGreaterThan(0);
    expect(ps.every((p) => p.every(Number.isFinite))).toBe(true);
    expect(span(ps, 1)).toEqual([0, 2]);
    expect(warn(s)).toMatch(UNSUPPORTED);
  });
});

describe('끝 매듭 배수 검사(434차 재발 막기)', () => {
  it('expandKnots: 처음·끝 값 배수 합 > 차수 + 1이 맞춘 벡터에도 남으면 빈 벡터', () => {
    const src = readFileSync(join(__dirname, '../../src/nurbs.ts'), 'utf8');
    const start = src.indexOf('export function expandKnots(');
    expect(start).toBeGreaterThan(0);
    const body = src.slice(start, src.indexOf('\n}\n', start));
    expect(body).toContain('434차');
    expect(body).toContain('> degree + 1');
  });
});
