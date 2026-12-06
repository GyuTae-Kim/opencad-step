/**
 * 379차: 자리 행렬을 곱한 뒤 MAX_COORD 밖이 되는 선·점 항목은 그 항목만 뺀다 — 같은 표현의 멀쩡한 선·점까지 빼지 않는다.
 * 전: 선 길(addWire → flushWire)은 행렬을 곱한 뒤 표현 하나의 같은 색·레이어 묶음을 통째로 검사해, 한 항목(읽을 때는 MAX_COORD 안 — 6E29)이
 * 변환 연산자 배율 2로 밖(1.2E30)이 되면 같은 표현의 멀쩡한 꺾은선·점까지 모두 빠졌다(경고는 1곳).
 * 후: 항목마다 곱한 좌표를 검사해 밖인 항목만 빼고 「읽지 못해 뺀 부분」에 센다.
 * 389차: 곱한 좌표 한도를 코어 좌표 한도와 같은 1e15로 — 2E29는 코어가 그 선분만 빼며 3D 보기 경고만 내던 값이라 이제 해석기가 그 항목만 뺀다.
 * 정상 큰 값(8E14)·경계(꼭 1E15)는 크기로 자르지 않고 그대로.
 * 셈 도구(.runtime/r379/fuzz.mjs — 씨앗 둘 × 배치·변환·단위·좌표 칸 바꿈 102개)에서 찾은 꼴의 최소 재현.
 */
import { describe, expect, it } from 'vitest';
import { stepToScene } from '../../src/scene';
import { StepText } from '../stepText';

const PART = '읽지 못해 뺀 부분 1곳(형상·선·PMI·색·레이어·속성 — 읽다가 오류가 났거나 좌표가 잘못됨)';
const WIRE = 'GEOMETRICALLY_BOUNDED_WIREFRAME_SHAPE_REPRESENTATION';

/** 변환 연산자(배율 2)로 사상한 선만 든 표현: 멀쩡한 꺾은선·점 하나 + 바꿀 꺾은선(첫 점 x = curveX)·점(x = pointX) */
function wire(curveX: string, pointX = '1.'): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const poly = (pts: number[]) => w.add('POLYLINE', `'',(${pts.map((p) => `#${p}`).join(',')})`);
  const o = w.ax2([0, 0, 0]);
  const keep = w.add('GEOMETRIC_CURVE_SET', `'keep',(#${poly([w.pt([0, 0, 0]), w.pt([0, 3, 0]), w.pt([3, 3, 0])])})`);
  const keepPt = w.add('GEOMETRIC_SET', `'keep-point',(#${w.pt([2, 2, 2])})`);
  const big = w.add('GEOMETRIC_CURVE_SET', `'big',(#${poly([w.add('CARTESIAN_POINT', `'',(${curveX},0.,1.)`), w.pt([1, 0, 1])])})`);
  const bigPt = w.add('GEOMETRIC_SET', `'big-point',(#${w.add('CARTESIAN_POINT', `'',(${pointX},1.,1.)`)})`);
  const rep = w.add(WIRE, `'w',(#${keep},#${keepPt},#${big},#${bigPt},#${o}),#${ctx}`);
  const map = w.add('REPRESENTATION_MAP', `#${o},#${rep}`);
  const op = w.add('CARTESIAN_TRANSFORMATION_OPERATOR_3D', `'','','',#${w.dir([1, 0, 0])},#${w.dir([0, 1, 0])},#${w.pt([0, 0, 0])},2.,#${w.dir([0, 0, 1])}`);
  w.product('asm', [w.add('MAPPED_ITEM', `'w',#${map},#${op}`)], ctx, 'SHAPE_REPRESENTATION');
  return w.bytes();
}

type Scene = ReturnType<typeof stepToScene>;
/** 선·점 묶음들의 꼭짓점 수 */
const verts = (sets: readonly { positions: ArrayLike<number> }[] | undefined) => (sets ?? []).reduce((n, s) => n + s.positions.length / 3, 0);
/** 경계 상자의 가장 큰 절댓값 */
const reach = (s: Scene) => Math.max(...[...s.bounds!.min, ...s.bounds!.max].map(Math.abs));

describe('곱한 뒤 MAX_COORD 밖인 선·점 항목만 뺌(379차)', () => {
  const normal = stepToScene(wire('1.'));

  it('바꾸지 않은 표현: 꺾은선 둘·점 둘이 모두 놓이고 경고 없음', () => {
    expect(verts(normal.lines)).toBeGreaterThan(0);
    expect(verts(normal.points)).toBe(2);
    expect(normal.warnings ?? []).not.toContain(PART);
  });

  it.each(['6.E29', '-6.E29', '1.E30', '1.E29'])('꺾은선 x %s × 배율 2: 그 꺾은선만 빼고 경고, 멀쩡한 꺾은선·점과 경계 상자는 그대로', (v) => {
    const s = stepToScene(wire(v));
    expect(s.warnings).toContain(PART);
    expect(verts(s.lines)).toBeGreaterThan(0);
    expect(verts(s.lines)).toBeLessThan(verts(normal.lines));
    expect(verts(s.points)).toBe(2);
    expect(reach(s)).toBeLessThan(10);
  });

  it('점 x -6.E29 × 배율 2: 그 점만 빼고 경고, 꺾은선 둘과 멀쩡한 점은 그대로', () => {
    const s = stepToScene(wire('1.', '-6.E29'));
    expect(s.warnings).toContain(PART);
    expect(verts(s.lines)).toBe(verts(normal.lines));
    expect(verts(s.points)).toBe(1);
    expect(reach(s)).toBeLessThan(10);
  });

  it.each([
    ['4.E14', 8e14],
    ['5.E14', 1e15],
  ])('정상 큰 값·경계 x %s × 배율 2는 크기로 자르지 않고 그대로 놓는다', (v, far) => {
    const s = stepToScene(wire(v));
    expect(s.warnings ?? []).not.toContain(PART);
    expect(verts(s.lines)).toBe(verts(normal.lines));
    expect(verts(s.points)).toBe(2);
    expect(reach(s) / far).toBeCloseTo(1, 6);
  });
});
