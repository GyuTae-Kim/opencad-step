/**
 * 401차: 면의 경계(FACE_BOUND·FACE_OUTER_BOUND) 참조가 끊기면(없는 개체·목록 안 `$`) 또는 경계가 가리키는 고리가 없으면(없는 참조·`$`)
 * 그 면을 읽지 못한 것으로 본다.
 * 전: brep.ts가 면의 경계 목록을 `refList`로 받아(목록 안 `$`는 말없이 빠짐) `if (!bnd) continue`·`if (!loop) continue`로 건너뛰어,
 * 구멍 경계가 끊긴 판은 구멍이 경고 없이 메워지고, 바깥 경계가 끊긴 면은 구멍 모양이 채운 면으로 그려졌다(400차가 남긴 꼴 —
 * 읽지 못한 참조를 말없이 걸러 남은 것으로 그려 모양이 바뀌는 길).
 * 후: 같은 고리 돌기에서 모서리 고리(EDGE_LOOP)의 없는 모서리·400차 다각 고리의 못 읽은 점이 이미 쓰는 「읽지 못한 경계」 셈에 더해,
 * 그 면을 「경계 모서리를 읽지 못함」으로 삼각화하지 못한 면에 센다. 경계가 모두 읽히면 그대로 경고 0.
 * 함수 단위·작은 입력(다각 고리 면 여섯의 FACETED_BREP 정육면체 — 위 면에 사각 구멍) — 로컬 2초 안.
 */
import { describe, expect, it } from 'vitest';
import { stepToScene } from '../../src/scene';
import { StepText } from '../stepText';

const BAD = '경계 모서리를 읽지 못함';

/** 한 변 10 정육면체 꼭짓점과 면(바깥에서 볼 때 반시계) — 둘째 면(위 z=10)이 시험 자리 */
const P: [number, number, number][] = [
  [0, 0, 0],
  [10, 0, 0],
  [10, 10, 0],
  [0, 10, 0],
  [0, 0, 10],
  [10, 0, 10],
  [10, 10, 10],
  [0, 10, 10],
];
const F = [
  [0, 3, 2, 1],
  [4, 5, 6, 7],
  [0, 1, 5, 4],
  [2, 3, 7, 6],
  [0, 4, 7, 3],
  [1, 2, 6, 5],
];
/** 위 면 가운데 사각 구멍(위에서 볼 때 시계 방향) */
const H: [number, number, number][] = [
  [4, 4, 10],
  [4, 6, 10],
  [6, 6, 10],
  [6, 4, 10],
];

/** top: 위 면의 경계 목록 항목 글(바깥 고리·구멍 고리 번호를 받아) */
type Top = (w: StepText, outer: number, hole: number) => string[];

function cube(top: Top): Uint8Array {
  const w = new StepText();
  const pid = P.map((p) => w.pt(p));
  const poly = (ids: number[]) => w.add('POLY_LOOP', `'',(${ids.map((i) => `#${i}`).join(',')})`);
  const faces = F.map((f, k) => {
    const outer = poly(f.map((i) => pid[i]!));
    if (k !== 1) return w.add('FACE', `'',(#${w.bound(outer)})`);
    const hole = poly(H.map((p) => w.pt(p)));
    return w.add('FACE', `'',(${top(w, outer, hole).join(',')})`);
  });
  const sh = w.add('CLOSED_SHELL', `'',(${faces.map((x) => `#${x}`).join(',')})`);
  const fb = w.add('FACETED_BREP', `'cube',#${sh}`);
  w.product('cube', [fb], w.context(), 'FACETED_BREP_SHAPE_REPRESENTATION');
  return w.bytes();
}

const bad = (warnings: string[] | undefined) => (warnings ?? []).filter((x) => x.includes(BAD));
const triangles = (s: ReturnType<typeof stepToScene>) => s.meshes.reduce((n, m) => n + (m.indices?.length ?? 0) / 3, 0);

describe('면의 경계·고리 참조가 끊기면 그 면을 「경계 모서리를 읽지 못함」에 센다(401차)', () => {
  it('정상 대조: 바깥 경계 + 구멍 경계 — 구멍 뚫린 위 면(삼각형 8) 포함 18, 경고 0', () => {
    const s = stepToScene(cube((w, o, h) => [`#${w.bound(o)}`, `#${w.bound(h, false)}`]));
    expect(s.meshes).toHaveLength(1);
    expect(triangles(s)).toBe(18);
    expect(bad(s.warnings)).toEqual([]);
  });

  it('정상 대조: 바깥 경계 하나 — 삼각형 12, 경고 0', () => {
    const s = stepToScene(cube((w, o) => [`#${w.bound(o)}`]));
    expect(s.meshes).toHaveLength(1);
    expect(triangles(s)).toBe(12);
    expect(bad(s.warnings)).toEqual([]);
  });

  it.each([
    { why: '구멍 경계 없는 참조', top: ((w, o) => [`#${w.bound(o)}`, '#99999']) as Top },
    { why: '구멍 경계 목록 안 `$`', top: ((w, o) => [`#${w.bound(o)}`, '$']) as Top },
    { why: '구멍 고리 없는 참조', top: ((w, o) => [`#${w.bound(o)}`, `#${w.add('FACE_BOUND', "'',#99999,.T.")}`]) as Top },
    { why: '구멍 고리 `$`', top: ((w, o) => [`#${w.bound(o)}`, `#${w.add('FACE_BOUND', "'',$,.T.")}`]) as Top },
    { why: '바깥 경계 없는 참조', top: ((w, _o, h) => ['#99999', `#${w.bound(h, false)}`]) as Top },
  ])('$why: 구멍을 메우거나 구멍 모양을 채워 그리지 않고 「경계 모서리를 읽지 못함」 1면', ({ top }) => {
    const s = stepToScene(cube(top));
    const hit = bad(s.warnings);
    expect(hit).toHaveLength(1);
    expect(hit[0]).toMatch(/^삼각화하지 못한 면 1개 \/ 6개 /);
    // 남은 다섯 면(사각형 둘씩)만 그린다 — 전에는 위 면이 구멍 없는 사각형(또는 구멍 모양 사각형) 둘로 더 그려져 12
    expect(triangles(s)).toBe(10);
  });
});
