/**
 * 399차: 띄운 곡면(OFFSET_SURFACE)의 띄움 거리 칸을 수로 읽지 못하면(`$`·`*`·글자·열거 값) 그 곡면을 읽지 못한 것으로 본다.
 * 전: geometry.ts가 `num(a[2], 0)`으로 읽지 못한 거리를 말없이 0으로 바꿔, 면이 경계 모서리와 어긋난 바탕 곡면 자리에
 * 경고 없이 그려졌다(DWG 510·NC 391차 꼴 — 못 읽는 수 칸을 0으로).
 * 후: 읽지 못한 거리는 곡면 없음 → brep.ts의 있는 길이 「곡면 OFFSET_SURFACE을(를) 읽지 못함」으로 삼각화하지 못한 면에 센다.
 * 수로 읽히는 거리(맨 수·LENGTH_MEASURE(…))는 그대로 경고 0.
 * 함수 단위·작은 입력(옆면 하나가 띄운 곡면인 원기둥) — 로컬 2초 안.
 */
import { describe, expect, it } from 'vitest';
import { stepToScene } from '../../src/scene';
import { StepText } from '../stepText';

const BAD = '곡면 OFFSET_SURFACE을(를) 읽지 못함';

/** 반지름 5·높이 20 원기둥 — 옆면은 반지름 4 원기둥 곡면을 dist만큼 띄운 곡면 */
function file(dist: string): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const rad = 5;
  const h = 20;
  const V0 = w.vertex([rad, 0, 0]);
  const V1 = w.vertex([rad, 0, h]);
  const C0 = w.edge(V0, V0, w.circle([0, 0, 0], rad));
  const C1 = w.edge(V1, V1, w.circle([0, 0, h], rad));
  const L = w.edge(V0, V1, w.line([rad, 0, 0], [rad, 0, h]));
  const bottom = w.face([w.bound(w.loop([w.oe(C0, false)]))], w.plane([0, 0, 0]), false);
  const top = w.face([w.bound(w.loop([w.oe(C1, true)]))], w.plane([0, 0, h]));
  const surf = w.add('OFFSET_SURFACE', `'',#${w.add('CYLINDRICAL_SURFACE', `'',#${w.ax2([0, 0, 0])},${rad - 1}.`)},${dist},.F.`);
  const side = w.face([w.bound(w.loop([w.oe(C0, true), w.oe(L, true), w.oe(C1, false), w.oe(L, false)]))], surf);
  w.product('xcyl', [w.solid([bottom, top, side], 'xcyl')], ctx);
  return w.bytes();
}

const bad = (warnings: string[] | undefined) => (warnings ?? []).filter((x) => x.includes(BAD));

describe('띄운 곡면의 띄움 거리를 읽지 못하면 그 면을 「읽지 못함」에 센다(399차)', () => {
  it.each(['1.', 'LENGTH_MEASURE(1.)'])('정상 대조: 거리 %s — 그리고 경고 0', (dist) => {
    const s = stepToScene(file(dist));
    expect(s.meshes).toHaveLength(1);
    expect(bad(s.warnings)).toEqual([]);
  });

  it.each([
    { dist: '$', why: '값 없음' },
    { dist: '*', why: '파생 값' },
    { dist: "'abc'", why: '글자' },
    { dist: '.T.', why: '열거 값' },
  ])('거리 $dist($why): 0으로 그리지 않고 「곡면 OFFSET_SURFACE을(를) 읽지 못함」 1면', ({ dist }) => {
    const s = stepToScene(file(dist));
    const hit = bad(s.warnings);
    expect(hit).toHaveLength(1);
    expect(hit[0]).toMatch(/^삼각화하지 못한 면 1개 \/ 3개 /);
  });
});
