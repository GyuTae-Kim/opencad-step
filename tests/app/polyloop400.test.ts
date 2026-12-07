/**
 * 400차: 다각 고리(POLY_LOOP)의 점을 읽지 못하면(없는 참조·`$` 좌표·글자 좌표·점 아닌 개체·목록 안 `$`) 그 면을 읽지 못한 것으로 본다.
 * 전: brep.ts가 고리의 점을 `.filter((p): p is V3 => !!p)`로 거르고 남은 점으로 다각형을 그려, 꼭짓점 하나를 읽지 못한 사각형 면이
 * 경고 없이 삼각형으로 그려졌다(SKP 408차 꼴 — 고리·다각형을 길이 거르개로 말없이 빼는 자리).
 * 후: 읽지 못한 점 수를 모서리 고리(EDGE_LOOP)가 이미 쓰는 「읽지 못한 경계」 셈에 더해, 그 면을
 * 「경계 모서리를 읽지 못함」으로 삼각화하지 못한 면에 센다. 모든 점이 읽히면(끝에 첫 점을 되풀이한 닫힌 고리 포함) 그대로 경고 0.
 * 함수 단위·작은 입력(다각 고리 면 여섯의 FACETED_BREP 정육면체) — 로컬 2초 안.
 */
import { describe, expect, it } from 'vitest';
import { stepToScene } from '../../src/scene';
import { StepText } from '../stepText';

const BAD = '경계 모서리를 읽지 못함';

/** 한 변 1 정육면체 꼭짓점과 면(바깥에서 볼 때 반시계) — 둘째 면(위 z=1)의 넷째 점이 시험 자리 */
const P: [number, number, number][] = [
  [0, 0, 0],
  [1, 0, 0],
  [1, 1, 0],
  [0, 1, 0],
  [0, 0, 1],
  [1, 0, 1],
  [1, 1, 1],
  [0, 1, 1],
];
const F = [
  [0, 3, 2, 1],
  [4, 5, 6, 7],
  [0, 1, 5, 4],
  [2, 3, 7, 6],
  [0, 4, 7, 3],
  [1, 2, 6, 5],
];

/** last: 위 면 고리의 넷째 항목 글(점 번호 표를 받아), closeTop: 위 면 고리 끝에 첫 점을 되풀이(닫힌 고리) */
function cube(last: (w: StepText, pid: number[]) => string, closeTop = false): Uint8Array {
  const w = new StepText();
  const pid = P.map((p) => w.pt(p));
  const faces = F.map((f, k) => {
    const items = f.map((i) => `#${pid[i]}`);
    if (k === 1) {
      items[3] = last(w, pid);
      if (closeTop) items.push(`#${pid[f[0]!]}`);
    }
    const pl = w.add('POLY_LOOP', `'',(${items.join(',')})`);
    return w.add('FACE', `'',(#${w.bound(pl)})`);
  });
  const sh = w.add('CLOSED_SHELL', `'',(${faces.map((x) => `#${x}`).join(',')})`);
  const fb = w.add('FACETED_BREP', `'cube',#${sh}`);
  w.product('cube', [fb], w.context(), 'FACETED_BREP_SHAPE_REPRESENTATION');
  return w.bytes();
}

const bad = (warnings: string[] | undefined) => (warnings ?? []).filter((x) => x.includes(BAD));
const triangles = (s: ReturnType<typeof stepToScene>) => s.meshes.reduce((n, m) => n + (m.indices?.length ?? 0) / 3, 0);

describe('다각 고리의 점을 읽지 못하면 그 면을 「경계 모서리를 읽지 못함」에 센다(400차)', () => {
  it('정상 대조: 모든 점이 읽힘 — 삼각형 12, 경고 0', () => {
    const s = stepToScene(cube((_w, pid) => `#${pid[7]}`));
    expect(s.meshes).toHaveLength(1);
    expect(triangles(s)).toBe(12);
    expect(bad(s.warnings)).toEqual([]);
  });

  it('정상 대조: 끝에 첫 점을 되풀이한 닫힌 고리 — 삼각형 12, 경고 0', () => {
    // 되풀이한 끝 점은 brep.ts가 지운다 — 읽지 못한 점으로 세지 않는다(목록 다섯 · 읽은 점 다섯)
    const s = stepToScene(cube((_w, pid) => `#${pid[7]}`, true));
    expect(s.meshes).toHaveLength(1);
    expect(triangles(s)).toBe(12);
    expect(bad(s.warnings)).toEqual([]);
  });

  it.each([
    { why: '없는 참조', last: () => '#99999' },
    { why: '`$` 좌표', last: (w: StepText) => `#${w.add('CARTESIAN_POINT', "'',($,1.,1.)")}` },
    { why: '글자 좌표', last: (w: StepText) => `#${w.add('CARTESIAN_POINT', "'',('abc',1.,1.)")}` },
    { why: '점 아닌 개체', last: (w: StepText) => `#${w.dir([0, 1, 1])}` },
    { why: '목록 안 `$`', last: () => '$' },
  ])('넷째 점 $why: 삼각형으로 그리지 않고 「경계 모서리를 읽지 못함」 1면', ({ last }) => {
    const s = stepToScene(cube(last));
    const hit = bad(s.warnings);
    expect(hit).toHaveLength(1);
    expect(hit[0]).toMatch(/^삼각화하지 못한 면 1개 \/ 6개 /);
    // 남은 다섯 면(사각형 둘씩)만 그린다 — 전에는 위 면이 삼각형 하나로 더 그려져 11
    expect(triangles(s)).toBe(10);
  });
});
