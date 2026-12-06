/**
 * 378차: 나올 수 없는 변환 값(사상 항목의 변환 연산자 배율 ±1E300, 길이 단위 배율 1E300)이 장면 좌표를 망가뜨리지 않는다.
 * 전: 배율 1E300은 행렬 칸이 유한(float64)이라 좌표 검사(점 읽기·그물 좌표 MAX_COORD)를 모두 지나 경고 없이 장면에 들어가,
 * 장면 경계 상자가 1E300이 되어 카메라가 그 상자에 맞추면서 멀쩡한 다른 부품까지 보이지 않았다(화면 float32에서는 그 그물 좌표가 무한).
 * 단위 배율 1E300은 단위를 곱하기 전 좌표만 검사해 무한 좌표 그물이 그대로 들어갔다.
 * 후: 행렬을 곱한 그물 상자가 MAX_COORD 밖인 자리만 빼고 「읽지 못해 뺀 부분」 경고에 센다 — 정상 배율(2)은 크기로 자르지 않고 그대로.
 * 389차: 그물 상자 한도를 코어 좌표 한도와 같은 1e15로 — 배율 1E20(세계 좌표 1e20)은 코어가 그 그물만 빼며 3D 보기 경고만 내던 값이라
 * 이제 해석기가 그 자리만 빼고 경고에 센다(1e15 mm는 기계·부품이 낼 수 없는 크기 — 크기로 자르는 것이 아니라 코어가 그릴 수 없는 값).
 * 셈 도구(.runtime/r378/fuzz.mjs — 씨앗 셋 × 변환 칸 바꿈 101개)에서 찾은 꼴의 최소 재현.
 */
import { describe, expect, it } from 'vitest';
import { MAX_COORD } from '../../src/geometry';
import { stepToScene } from '../../src/scene';
import { cube, StepText } from '../stepText';

const PART = '읽지 못해 뺀 부분 1곳(형상·선·PMI·색·레이어·속성 — 읽다가 오류가 났거나 좌표가 잘못됨)';

/** 사상 항목(변환 연산자 3D, 배율 scale)으로 놓은 정육면체 a + 그대로 둔 정육면체 b(5, 0, 0) */
function scaled(scale: string): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const o = w.ax2([0, 0, 0]);
  const rep = w.add('SHAPE_REPRESENTATION', `'a',(#${cube(w, 1).solid},#${o}),#${ctx}`);
  const map = w.add('REPRESENTATION_MAP', `#${o},#${rep}`);
  const op = w.add('CARTESIAN_TRANSFORMATION_OPERATOR_3D', `'','','',#${w.dir([1, 0, 0])},#${w.dir([0, 1, 0])},#${w.pt([0, 0, 0])},${scale},#${w.dir([0, 0, 1])}`);
  const mi = w.add('MAPPED_ITEM', `'a',#${map},#${op}`);
  w.product('asm', [mi, cube(w, 1, [5, 0, 0], 'b').solid], ctx, 'SHAPE_REPRESENTATION');
  return w.bytes();
}

/** 경계 상자의 가장 큰 절댓값 */
const reach = (s: ReturnType<typeof stepToScene>) => Math.max(...[...s.bounds!.min, ...s.bounds!.max].map(Math.abs));

describe('나올 수 없는 변환 값(378차)', () => {
  it.each(['1.E300', '-1.E300', '1.E20'])('변환 연산자 배율 %s: 그 자리만 빼고 경고, 멀쩡한 정육면체와 경계 상자는 그대로', (v) => {
    const s = stepToScene(scaled(v));
    expect(s.meshes).toHaveLength(1);
    expect(s.warnings).toContain(PART);
    expect(reach(s)).toBeLessThan(10);
  });

  it.each([
    ['2.', 6],
    ['4.E14', 4e14],
  ])('정상 배율 %s는 크기로 자르지 않고 그대로 놓는다', (v, far) => {
    const s = stepToScene(scaled(v));
    expect(s.meshes).toHaveLength(2);
    expect(s.warnings ?? []).not.toContain(PART);
    expect(reach(s)).toBeCloseTo(far, -Math.log10(far) + 6);
    expect(reach(s)).toBeLessThanOrEqual(MAX_COORD);
  });

  it('길이 단위 배율 1E300: 무한 좌표 그물을 장면에 넣지 않고 경고', () => {
    const w = new StepText();
    w.product('block', [cube(w, 1).solid], w.context('inch'));
    const t = w.toString().replace('LENGTH_MEASURE(25.4)', 'LENGTH_MEASURE(1.E300)');
    expect(t).toContain('1.E300');
    const s = stepToScene(new TextEncoder().encode(t));
    expect(s.meshes.every((m) => Array.from(m.positions).every(Number.isFinite))).toBe(true);
    expect(s.warnings).toContain(PART);
  });
});
