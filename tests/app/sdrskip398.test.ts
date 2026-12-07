/**
 * 398차: 모양 정의 표현(SHAPE_DEFINITION_REPRESENTATION)의 제품 고리(제품 정의 모양·그 정의)를 읽지 못해
 * 형상이 어느 제품에도 잇지 못하면, 끝에 아무 길로도 그려지지 않은 그 표현을 「읽지 못해 뺀 부분」에 센다(397차 사상 항목 꼴).
 * 전: scene.ts 제품 구조 고리가 `if (!pds || !r) continue;`·정의 형식 검사로 말없이 건너뛰어, 다른 그물이 있는 파일은
 * 구조 밖 고아 길(그물이 0일 때만)도 돌지 않아 그 부품 형상이 그림에서만 사라지고 경고가 없었다.
 * 후: 빼는 것은 그대로, 「읽지 못해 뺀 부분 N곳」에 센다. 그 표현만 있는 파일(고아 길이 그림)·모양 측면(SHAPE_ASPECT)의
 * 표현·정상 대조는 경고 0.
 * 함수 단위·작은 입력(정육면체 둘) — 로컬 2초 안.
 */
import { describe, expect, it } from 'vitest';
import { stepToScene } from '../../src/scene';
import { cube, StepText } from '../stepText';

const PART = '읽지 못해 뺀 부분 1곳(형상·선·PMI·색·레이어·속성 — 읽다가 오류가 났거나 좌표가 잘못됨)';

type Broken = 'none' | 'shape' | 'definition' | 'aspect';

/** 정육면체 b(5, 0, 0)의 제품·표현을 직접 쓴다 — 모양 정의 표현의 고리를 broken 자리에서 망가뜨린다. withA면 멀쩡한 제품 a도 */
function parts(broken: Broken, withA = true): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  if (withA) w.product('a', [cube(w, 1).solid], ctx);
  const prod = w.add('PRODUCT', `'b','b','',()`);
  const form = w.add('PRODUCT_DEFINITION_FORMATION', `'','',#${prod}`);
  const pd = w.add('PRODUCT_DEFINITION', `'design','',#${form},$`);
  const def = broken === 'definition' ? 99998 : broken === 'aspect' ? w.add('SHAPE_ASPECT', `'face','',#${w.add('PRODUCT_DEFINITION_SHAPE', `'','',#${pd}`)},.F.`) : pd;
  const pds = w.add(broken === 'aspect' ? 'PROPERTY_DEFINITION' : 'PRODUCT_DEFINITION_SHAPE', `'','',#${def}`);
  const rep = w.add('ADVANCED_BREP_SHAPE_REPRESENTATION', `'b',(#${cube(w, 1, [5, 0, 0], 'b').solid},#${w.ax2([0, 0, 0])}),#${ctx}`);
  w.add('SHAPE_DEFINITION_REPRESENTATION', `#${broken === 'shape' ? 99999 : pds},#${rep}`);
  return w.bytes();
}

describe('제품에 잇지 못한 모양 정의 표현의 형상을 경고에 센다(398차)', () => {
  it('정상 대조: 정육면체 둘 다 그리고 경고 0', () => {
    const s = stepToScene(parts('none'));
    expect(s.meshes).toHaveLength(2);
    expect(s.warnings ?? []).not.toContain(PART);
  });

  it.each([
    { broken: 'shape', why: '제품 정의 모양(PRODUCT_DEFINITION_SHAPE) 참조가 끊김' },
    { broken: 'definition', why: '제품 정의 모양이 가리키는 제품 정의가 끊김' },
  ] satisfies { broken: Broken; why: string }[])('$broken — $why: 그 형상만 빠지고 「읽지 못해 뺀 부분 1곳」, 멀쩡한 정육면체는 그대로', ({ broken }) => {
    const s = stepToScene(parts(broken));
    expect(s.meshes).toHaveLength(1);
    expect(s.warnings).toContain(PART);
  });

  it('그 표현만 있는 파일: 구조 밖 고아 길이 그리므로 경고 0', () => {
    const s = stepToScene(parts('shape', false));
    expect(s.meshes).toHaveLength(1);
    expect(s.warnings ?? []).not.toContain(PART);
  });

  it('모양 측면(SHAPE_ASPECT)의 표현은 제품 형상이 아니라 세지 않는다(헛경고 0)', () => {
    const s = stepToScene(parts('aspect'));
    expect(s.meshes).toHaveLength(1);
    expect(s.warnings ?? []).not.toContain(PART);
  });
});
