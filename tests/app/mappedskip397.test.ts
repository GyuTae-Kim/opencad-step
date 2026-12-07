/**
 * 397차: 사상 항목(MAPPED_ITEM)의 사상 원천(REPRESENTATION_MAP)이나 사상된 표현을 읽지 못하면 그 자리를 빼되 경고에 센다(NC 388차 꼴).
 * 전: scene.ts `visitRep`가 `if (!mi || !src) continue;`·`if (!mr) continue;`로 그 자리(하위 조립·부품 한 벌)를 말없이 건너뛰었다 —
 * 다른 그물이 있는 파일은 구조 밖 고아 길(그물이 0일 때만)도 돌지 않아 부품이 그림에서만 사라지고 경고가 없었다.
 * 후: 빼는 것은 그대로, 「읽지 못해 뺀 부분 N곳」에 센다. 스키마상 맞는 사상 항목(정상 대조)은 경고 0.
 * 함수 단위·작은 입력(정육면체 둘) — 로컬 2초 안.
 */
import { describe, expect, it } from 'vitest';
import { stepToScene } from '../../src/scene';
import { cube, StepText } from '../stepText';

const PART = '읽지 못해 뺀 부분 1곳(형상·선·PMI·색·레이어·속성 — 읽다가 오류가 났거나 좌표가 잘못됨)';

type Broken = 'none' | 'source' | 'mapped' | 'items';

/** 사상 항목으로 놓은 정육면체 a(망가뜨릴 자리 broken) + 그대로 둔 정육면체 b(5, 0, 0) */
function mapped(broken: Broken): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const o = w.ax2([0, 0, 0]);
  const rep = broken === 'items' ? w.add('SHAPE_REPRESENTATION', `'a',$,#${ctx}`) : w.add('SHAPE_REPRESENTATION', `'a',(#${cube(w, 1).solid},#${o}),#${ctx}`);
  const map = w.add('REPRESENTATION_MAP', `#${o},#${broken === 'mapped' ? 99999 : rep}`);
  const mi = w.add('MAPPED_ITEM', `'a',#${broken === 'source' ? 99998 : map},#${w.ax2([0, 0, 0])}`);
  w.product('asm', [mi, cube(w, 1, [5, 0, 0], 'b').solid], ctx, 'SHAPE_REPRESENTATION');
  return w.bytes();
}

describe('읽지 못한 사상 항목을 경고에 센다(397차)', () => {
  it('정상 대조: 사상 항목과 그대로 둔 정육면체 둘 다 그리고 경고 0', () => {
    const s = stepToScene(mapped('none'));
    expect(s.meshes).toHaveLength(2);
    expect(s.warnings ?? []).not.toContain(PART);
  });

  it.each([
    { broken: 'source', why: '사상 원천(REPRESENTATION_MAP) 참조가 끊김' },
    { broken: 'mapped', why: '사상된 표현 참조가 끊김' },
    { broken: 'items', why: '사상된 표현의 항목이 목록이 아님' },
  ] satisfies { broken: Broken; why: string }[])('$broken — $why: 그 자리만 빼고 「읽지 못해 뺀 부분 1곳」, 멀쩡한 정육면체는 그대로', ({ broken }) => {
    const s = stepToScene(mapped(broken));
    expect(s.meshes).toHaveLength(1);
    expect(s.warnings).toContain(PART);
  });
});
