/**
 * 389차: 코어 좌표 한도(1e15)와 해석기 상한(MAX_COORD 1e30) 사이 세계 좌표에 놓이는 그물·선·PMI 항목은 해석기가 그 항목만 빼고
 * 「읽지 못해 뺀 부분」에 센다. 전: 해석기는 MAX_COORD 안이면 그대로 넘겨, 코어가 그 그물·선분만 빼며 3D 보기 경고(placement·positions·bounds)만
 * 냈다(386차 셈 30개 — 해석 경고 없음). 점 읽기 상한 MAX_COORD는 그대로 두고, 자리에 놓을 때 세계 좌표를 보는 검사(scene.ts 그물 상자 placedOk·
 * 선·점 addWire·PMI 주석)만 코어 한도와 같은 VIEW_LIMIT로. 경계 바로 안(9E14)은 크기로 자르지 않고 그대로 놓는다.
 * 셈 도구(.runtime/r389/fuzz.mjs — 386차 ③ 30 갈래 + 경계 안·밖 10)에서 찾은 꼴의 최소 재현.
 */
import { checkScene } from 'opencad-viewer3d';
import { describe, expect, it } from 'vitest';
import { sampleStepText } from '../../src/app/sample';
import { stepToScene } from '../../src/scene';
import { cube, StepText } from '../stepText';

const PART = '읽지 못해 뺀 부분 1곳(형상·선·PMI·색·레이어·속성 — 읽다가 오류가 났거나 좌표가 잘못됨)';
const PARTS = /^읽지 못해 뺀 부분 \d+곳/;
const WIRE = 'GEOMETRICALLY_BOUNDED_WIREFRAME_SHAPE_REPRESENTATION';

type Scene = ReturnType<typeof stepToScene>;
/** 코어 3D 보기 경고 가운데 좌표 한도 꼴(그 그물·선분을 빼거나 장면 상자를 버림) */
const far = (s: Scene) => checkScene(s as never).issues.map((i) => i.code).filter((c) => c === 'placement' || c === 'positions' || c === 'bounds');
/** 선·점 묶음들의 꼭짓점 수 */
const verts = (sets: readonly { positions: ArrayLike<number> }[] | undefined) => (sets ?? []).reduce((n, s) => n + s.positions.length / 3, 0);

/** 사상 항목(변환 연산자 3D, 배율 scale)으로 놓은 정육면체 a + 그대로 둔 정육면체 b(5, 0, 0) — 378차 꼴 */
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

/** 선만 든 제품 둘: keep(원점 — 멀쩡한 꺾은선 + 첫 점 x = bendX인 꺾은선)·far(배치 원점 x = farX) */
function wires(farX: string, bendX = '0.'): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const poly = (pts: number[]) => w.add('POLYLINE', `'',(${pts.map((p) => `#${p}`).join(',')})`);
  const keepSet = w.add('GEOMETRIC_CURVE_SET', `'keep',(#${poly([w.pt([0, 0, 0]), w.pt([0, 3, 0]), w.pt([3, 3, 0])])})`);
  const bentSet = w.add('GEOMETRIC_CURVE_SET', `'bent',(#${poly([w.add('CARTESIAN_POINT', `'',(${bendX},0.,0.)`), w.pt([5, 0, 0]), w.pt([5, 5, 0])])})`);
  const keep = w.product('keepWire', [keepSet, bentSet], ctx, WIRE);
  const farSet = w.add('GEOMETRIC_CURVE_SET', `'far',(#${poly([w.pt([0, 0, 0]), w.pt([1, 0, 0])])})`);
  const farP = w.product('farWire', [farSet], ctx, WIRE);
  const root = w.product('asm', [], ctx, 'SHAPE_REPRESENTATION');
  w.place(root, keep, w.ax2([0, 0, 0]), 'keep-1');
  const at = w.add('AXIS2_PLACEMENT_3D', `'',#${w.add('CARTESIAN_POINT', `'',(${farX},0.,0.)`)},#${w.dir([0, 0, 1])},#${w.dir([1, 0, 0])}`);
  w.place(root, farP, at, 'far-1');
  return w.bytes();
}

/** 앱 예제에서 점 #id의 x를 v로 */
function setX(text: string, id: number, v: string): string {
  const out = text.replace(new RegExp(`^#${id}=CARTESIAN_POINT\\('([^']*)',\\([^,]*,`, 'm'), `#${id}=CARTESIAN_POINT('$1',(${v},`);
  expect(out).not.toBe(text);
  return out;
}
/** 자리(AXIS2_PLACEMENT_3D #ax)의 원점 점 id */
const ptOf = (text: string, ax: number) => Number(new RegExp(`^#${ax}=AXIS2_PLACEMENT_3D\\('[^']*',#(\\d+),`, 'm').exec(text)![1]);
const sample = sampleStepText();
/** PMI 글(TEXT_LITERAL) 자리 원점 */
const textPt = ptOf(sample, Number(/^#\d+=TEXT_LITERAL\('[^']*','[^']*',#(\d+),/m.exec(sample)![1]));
/** 받침판 조립 배치(셋째 ITEM_DEFINED_TRANSFORMATION의 둘째 자리) 원점 */
const platePt = ptOf(sample, Number([...sample.matchAll(/^#\d+=ITEM_DEFINED_TRANSFORMATION\('[^']*','[^']*',#\d+,#(\d+)\);/gm)][2]![1]));
const open = (t: string) => stepToScene(new TextEncoder().encode(t));

describe('코어 한도(1e15) 밖 세계 좌표에 놓이는 그물·선·PMI는 해석기가 그 항목만 빼고 경고(389차)', () => {
  it.each(['1.E16', '1.E29'])('변환 연산자 배율 %s: 그 그물만 빼고 경고, 멀쩡한 정육면체는 그대로·코어 한도 경고 0', (v) => {
    const s = stepToScene(scaled(v));
    expect(s.meshes).toHaveLength(1);
    expect(s.warnings).toContain(PART);
    expect(far(s)).toEqual([]);
  });

  it('변환 연산자 배율 4.E14(세계 좌표 한도 안): 크기로 자르지 않고 그대로', () => {
    const s = stepToScene(scaled('4.E14'));
    expect(s.meshes).toHaveLength(2);
    expect(s.warnings ?? []).not.toContain(PART);
    expect(far(s)).toEqual([]);
  });

  const normal = stepToScene(wires('20.'));
  it('바꾸지 않은 선 제품 둘: 꺾은선 셋이 모두 놓이고 경고 없음', () => {
    expect(verts(normal.lines)).toBe(10);
    expect(normal.warnings ?? []).not.toContain(PART);
  });

  it.each([
    ['배치 원점', '1.E16', '0.', 8],
    ['배치 원점', '-1.E20', '0.', 8],
    ['꺾은선 점 하나(단위 행렬 자리)', '20.', '1.E16', 6],
    ['꺾은선 점 하나(단위 행렬 자리)', '20.', '1.E29', 6],
  ])('선 제품 %s %s·%s: 그 선 항목만 빼고 경고, 다른 선은 그대로·코어 한도 경고 0', (_slot, farX, bendX, left) => {
    const s = stepToScene(wires(farX, bendX));
    expect(s.warnings).toContain(PART);
    expect(verts(s.lines)).toBe(left);
    expect(far(s)).toEqual([]);
  });

  it.each([
    ['9.E14', '0.'],
    ['20.', '9.E14'],
  ])('경계 바로 안(배치 원점 %s·꺾은선 점 %s): 크기로 자르지 않고 그대로', (farX, bendX) => {
    const s = stepToScene(wires(farX, bendX));
    expect(s.warnings ?? []).not.toContain(PART);
    expect(verts(s.lines)).toBe(10);
    expect(far(s)).toEqual([]);
  });

  it('앱 예제 PMI 글 자리 원점 x 1.E16: 그 주석만 빼고 경고, 부품 그물은 그대로·코어 한도 경고 0', () => {
    const base = open(sample);
    const s = open(setX(sample, textPt, '1.E16'));
    expect(s.warnings).toContain(PART);
    expect(s.meshes).toHaveLength(base.meshes.length);
    expect(s.lines.length).toBeLessThan(base.lines.length);
    expect(far(s)).toEqual([]);
    const inside = open(setX(sample, textPt, '9.E14'));
    expect(inside.warnings ?? []).toEqual(base.warnings ?? []);
    expect(inside.lines).toHaveLength(base.lines.length);
    expect(far(inside)).toEqual([]);
  });

  it('앱 예제 받침판 배치 원점 x 1.E16: 받침판 그물만 빼고 경고, 다른 부품은 그대로·코어 한도 경고 0', () => {
    const base = open(sample);
    const s = open(setX(sample, platePt, '1.E16'));
    expect((s.warnings ?? []).filter((x) => PARTS.test(x))).toHaveLength(1);
    expect(s.meshes.length).toBeLessThan(base.meshes.length);
    expect(s.meshes.length).toBeGreaterThan(0);
    expect(far(s)).toEqual([]);
  });
});
