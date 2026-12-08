/**
 * 419차: 쓸린 곡선이 축 위인 SURFACE_OF_REVOLUTION(곡면이 축 선으로 무너짐 — ISO 10303-42 surface_of_revolution 비형식 명제
 * 「쓸린 곡선은 축 선과 겹치지 않는다」 밖)의 면.
 * 전(고치기 전 코드로 이 시험을 돌려 봄):
 * - 쓸린 곡선이 무한 LINE(자른 선 포함)이면 삼각형 0·경고 한 줄인데 까닭이 「경계 없는 면(정의역이 무한)」 — 경계 고리가 무너진 곡면 위에서
 *   넓이 없는 틈이 되어 빠지고, 정의역 전체로 가다 선의 무한 매개변수에 걸린 글이라 실제 까닭(곡면 값이 잘못됨)과 달랐다.
 * - 쓸린 곡선이 유한(1차 B-스플라인)이면 정의역 전체를 축 위 점들로 삼각화해 넓이 0 삼각형 2를 경고 없이 그렸다.
 * 후: 삼각화하기 전에 축 위 곡선을 알아보고 416차 축 방향 0 길이와 같은 까닭 「곡면 SURFACE_OF_REVOLUTION을(를) 읽지 못함(…값이 잘못됨)」으로
 * 센다 — 무한 선 꼴은 경고 수·그림 그대로 까닭 글만, B-스플라인 꼴은 넓이 0 삼각형 대신 같은 경고 한 줄.
 * 대조: 멀쩡한 회전 곡면(축과 나란한 선·기운 선·자른 선·B-스플라인)은 경고 0, 정의역이 정말 무한한 면(경계 없는 무한 회전 곡면)은 옛 까닭 글 그대로.
 * 함수 단위·작은 합성 입력(열린 껍질 면 하나) — 로컬 2초 안.
 */
import type { Scene3d } from 'opencad-viewer3d/types';
import { describe, expect, it } from 'vitest';
import { stepToScene } from '../../src/scene';
import { StepText } from '../stepText';

type P = [number, number, number];
type Make = (w: StepText) => number;

const BAD_REV = '곡면 SURFACE_OF_REVOLUTION을(를) 읽지 못함(가리키는 개체가 없거나 값이 잘못됨)';
const INFINITE = '경계 없는 면(정의역이 무한)';

/** 반원 띠 면 하나(열린 껍질): A(r0,0,0)→B(-r0,0,0)(반원 z = 0, +y 쪽)→C(-r1,0,h)→D(r1,0,h)(반원 z = h)→A */
function halfBand(surf: Make, r0 = 5, r1 = 5, h = 5): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const A: P = [r0, 0, 0];
  const B: P = [-r0, 0, 0];
  const C: P = [-r1, 0, h];
  const D: P = [r1, 0, h];
  const [va, vb, vc, vd] = [A, B, C, D].map((p) => w.vertex(p));
  const e1 = w.edge(va!, vb!, w.circle([0, 0, 0], r0));
  const e2 = w.edge(vb!, vc!, w.line(B, C));
  const e3 = w.edge(vd!, vc!, w.circle([0, 0, h], r1));
  const e4 = w.edge(vd!, va!, w.line(D, A));
  const loop = w.loop([w.oe(e1, true), w.oe(e2, true), w.oe(e3, false), w.oe(e4, true)]);
  const face = w.face([w.bound(loop)], surf(w));
  const shell = w.add('OPEN_SHELL', `'',(#${face})`);
  w.product('band', [w.add('SHELL_BASED_SURFACE_MODEL', `'',(#${shell})`)], ctx, 'MANIFOLD_SURFACE_SHAPE_REPRESENTATION');
  return w.bytes();
}

/** 경계 없는 면 하나(정의역 전체 — 쓸린 곡선이 무한 LINE이면 정의역이 정말 무한) */
function noBound(surf: Make): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const shell = w.add('OPEN_SHELL', `'',(#${w.face([], surf(w))})`);
  w.product('free', [w.add('SHELL_BASED_SURFACE_MODEL', `'',(#${shell})`)], ctx, 'MANIFOLD_SURFACE_SHAPE_REPRESENTATION');
  return w.bytes();
}

/** 곡선 `curve`를 `at`을 지나는 축(방향 글 `dir`)으로 돌린 곡면 */
const rev = (w: StepText, curve: number, dir = `#${w.dir([0, 0, 1])}`, at: P = [0, 0, 0]): number =>
  w.add('SURFACE_OF_REVOLUTION', `'',#${curve},#${w.add('AXIS1_PLACEMENT', `'',#${w.pt(at)},${dir}`)}`);

/** 선 a→b를 매개변수 0~1로 자른 곡선 */
const trimmedLine = (w: StepText, a: P, b: P): number =>
  w.add('TRIMMED_CURVE', `'',#${w.line(a, b)},(PARAMETER_VALUE(0.)),(PARAMETER_VALUE(1.)),.T.,.PARAMETER.`);

/** 선분 a→b와 같은 1차 B-스플라인(매듭 0~1 — 정의역이 유한) */
const segSpline = (w: StepText, a: P, b: P): number =>
  w.add('B_SPLINE_CURVE_WITH_KNOTS', `'',1,(#${w.pt(a)},#${w.pt(b)}),.UNSPECIFIED.,.F.,.F.,(2,2),(0.,1.),.UNSPECIFIED.`);

interface Look {
  tris: number;
  /** 수가 아닌 좌표 */
  bad: number;
  warnings: string[];
}

function look(s: Scene3d): Look {
  const o: Look = { tris: 0, bad: 0, warnings: s.warnings ?? [] };
  for (const m of s.meshes) {
    const p = m.positions;
    if (!p || !m.indices) continue;
    o.tris += m.indices.length / 3;
    for (let i = 0; i < p.length; i++) if (!Number.isFinite(p[i]!)) o.bad++;
  }
  return o;
}

/** 축 위 쓸린 곡선 — 면 경계는 r 5 반원 띠(곡면이 축 선으로 무너져 경계가 곡면 위에서 넓이를 잃음). 전: 무한 선 다섯은 「경계 없는 면(정의역이 무한)」, B-스플라인은 넓이 0 삼각형 2·경고 0 */
const ON_AXIS: { what: string; surf: Make }[] = [
  { what: '선 (0,0,0)→(0,0,5) · 축 z(416차 꼴)', surf: (w) => rev(w, w.line([0, 0, 0], [0, 0, 5])) },
  { what: '선 (0,0,5)→(0,0,0)(거꾸로)', surf: (w) => rev(w, w.line([0, 0, 5], [0, 0, 0])) },
  { what: '축 방향 (0,0,-1)', surf: (w) => rev(w, w.line([0, 0, 0], [0, 0, 5]), `#${w.dir([0, 0, -1])}`) },
  { what: '축 자리 (0,0,2) — 같은 축 선', surf: (w) => rev(w, w.line([0, 0, 0], [0, 0, 5]), `#${w.dir([0, 0, 1])}`, [0, 0, 2]) },
  { what: '자른 선', surf: (w) => rev(w, trimmedLine(w, [0, 0, 0], [0, 0, 5])) },
  { what: '1차 B-스플라인(정의역 유한)', surf: (w) => rev(w, segSpline(w, [0, 0, 0], [0, 0, 5])) },
];

/** 멀쩡한 회전 곡면(r1 = 위 반원 반지름) */
const HEALTHY: { what: string; r1: number; surf: Make }[] = [
  { what: '축과 나란한 선 r 5', r1: 5, surf: (w) => rev(w, w.line([5, 0, 0], [5, 0, 5])) },
  { what: '기운 선 r 5 → 10(원뿔대)', r1: 10, surf: (w) => rev(w, w.line([5, 0, 0], [10, 0, 5])) },
  { what: '자른 선 r 5', r1: 5, surf: (w) => rev(w, trimmedLine(w, [5, 0, 0], [5, 0, 5])) },
  { what: '1차 B-스플라인 r 5(정의역 유한)', r1: 5, surf: (w) => rev(w, segSpline(w, [5, 0, 0], [5, 0, 5])) },
];

describe('쓸린 곡선이 축 위인 회전 곡면 — 삼각형 0 · 경고 한 줄 · 까닭 「곡면 SURFACE_OF_REVOLUTION을(를) 읽지 못함」(419차)', () => {
  it.each(ON_AXIS)('$what', ({ surf }) => {
    const l = look(stepToScene(halfBand(surf)));
    expect(l.tris).toBe(0);
    expect(l.bad).toBe(0);
    expect(l.warnings).toEqual([`삼각화하지 못한 면 1개 / 1개 (${BAD_REV} 1)`]);
    expect(l.warnings.join('\n')).not.toContain(INFINITE);
  });
});

describe('대조 — 멀쩡한 회전 곡면·정의역이 정말 무한한 면은 그대로(419차)', () => {
  it.each(HEALTHY)('$what: 그림 · 경고 0', ({ r1, surf }) => {
    const l = look(stepToScene(halfBand(surf, 5, r1)));
    expect(l.tris).toBeGreaterThan(0);
    expect(l.bad).toBe(0);
    expect(l.warnings).toEqual([]);
  });

  it('경계 없는 무한 회전 곡면(축과 나란한 무한 선): 까닭 「경계 없는 면(정의역이 무한)」 그대로', () => {
    const l = look(stepToScene(noBound((w) => rev(w, w.line([5, 0, 0], [5, 0, 5])))));
    expect(l.tris).toBe(0);
    expect(l.warnings).toEqual([`삼각화하지 못한 면 1개 / 1개 (${INFINITE} 1)`]);
  });
});
