/**
 * 402차: 선 형상(와이어) 안 다각 고리(POLY_LOOP)의 점을 읽지 못하면(없는 참조·`$` 좌표·글자 좌표·점 아닌 개체·목록 안 `$`)
 * 그 고리를 그리지 않고 「읽지 못해 뺀 부분」에 센다.
 * 전: wire.ts가 고리의 점을 `.filter((p): p is V3 => !!p)`로 거르고 남은 점으로 닫힌 다각형을 그려, 꼭짓점 하나를 읽지 못한
 * 사각형이 경고 없이 삼각형(선분 셋)으로 그려졌다(400차 면 쪽 다각 고리의 와이어 짝).
 * 후: 읽지 못한 점이 하나라도 있으면 그 고리를 그리지 않고 scene.ts 「읽지 못해 뺀 부분」 셈에 더한다. 같은 묶음의 멀쩡한
 * 꺾은선은 그대로 그린다. 모든 점이 읽히면(끝에 첫 점을 되풀이한 닫힌 고리 포함) 그대로 경고 0.
 * 함수 단위·작은 입력(선 형상 하나 — 사각 다각 고리 + 선분 하나 꺾은선) — 로컬 2초 안.
 */
import { describe, expect, it } from 'vitest';
import { stepToScene } from '../../src/scene';
import { StepText } from '../stepText';

const PART = '읽지 못해 뺀 부분';

/** 한 변 4 사각형(z=0) — 넷째 점이 시험 자리 */
const SQ: [number, number, number][] = [
  [0, 0, 0],
  [4, 0, 0],
  [4, 4, 0],
  [0, 4, 0],
];

/** last: 사각 고리 넷째 항목 글(점 번호 표를 받아), close: 고리 끝에 첫 점을 되풀이(닫힌 고리) */
function wire(last: (w: StepText, pid: number[]) => string, close = false): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const pid = SQ.map((p) => w.pt(p));
  const items = pid.map((p) => `#${p}`);
  items[3] = last(w, pid);
  if (close) items.push(`#${pid[0]}`);
  const loop = w.add('POLY_LOOP', `'',(${items.join(',')})`);
  // 같은 묶음의 멀쩡한 꺾은선(z=1 선분 하나) — 고리를 빼도 이것은 그린다
  const keep = w.add('POLYLINE', `'',(#${w.pt([0, 0, 1])},#${w.pt([4, 0, 1])})`);
  const set = w.add('GEOMETRIC_CURVE_SET', `'',(#${loop},#${keep})`);
  w.product('wire', [set], ctx, 'GEOMETRICALLY_BOUNDED_WIREFRAME_SHAPE_REPRESENTATION');
  return w.bytes();
}

const part = (warnings: string[] | undefined) => (warnings ?? []).filter((x) => x.startsWith(PART));
const segments = (s: ReturnType<typeof stepToScene>) => s.lines.reduce((n, l) => n + l.positions.length / 6, 0);

describe('선 형상 다각 고리의 점을 읽지 못하면 그 고리를 「읽지 못해 뺀 부분」에 센다(402차)', () => {
  it('정상 대조: 모든 점이 읽힘 — 사각형 선분 4 + 꺾은선 1, 경고 0', () => {
    const s = stepToScene(wire((_w, pid) => `#${pid[3]}`));
    expect(segments(s)).toBe(5);
    expect(part(s.warnings)).toEqual([]);
  });

  it('정상 대조: 끝에 첫 점을 되풀이한 닫힌 고리 — 선분 5, 경고 0', () => {
    // 되풀이한 끝 점은 읽은 점이다 — 목록 다섯 · 읽은 점 다섯(닫는 선분은 길이 0이라 더하지 않음)
    const s = stepToScene(wire((_w, pid) => `#${pid[3]}`, true));
    expect(segments(s)).toBe(5);
    expect(part(s.warnings)).toEqual([]);
  });

  it.each([
    { why: '없는 참조', last: () => '#99999' },
    { why: '`$` 좌표', last: (w: StepText) => `#${w.add('CARTESIAN_POINT', "'',($,4.,0.)")}` },
    { why: '글자 좌표', last: (w: StepText) => `#${w.add('CARTESIAN_POINT', "'',('abc',4.,0.)")}` },
    { why: '점 아닌 개체', last: (w: StepText) => `#${w.dir([0, 1, 0])}` },
    { why: '목록 안 `$`', last: () => '$' },
  ])('넷째 점 $why: 삼각형으로 그리지 않고 「읽지 못해 뺀 부분 1곳」 — 꺾은선 1만', ({ last }) => {
    const s = stepToScene(wire(last));
    const hit = part(s.warnings);
    expect(hit).toHaveLength(1);
    expect(hit[0]).toMatch(/^읽지 못해 뺀 부분 1곳/);
    // 전에는 남은 점 셋으로 닫힌 삼각형(선분 3)을 더 그려 4
    expect(segments(s)).toBe(1);
  });
});
