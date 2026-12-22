/**
 * 558차: 고른 면들에서 읽는 값(src/app/facefacts.ts)과 원뿔 양 끝(src/app/faces.ts)을 손으로 아는 답과 견준다(합성 STEP — 실제 CAD 파일 아님).
 * 두께 · 벽 두께는 사이가 재료일 때만, 나란하지 않거나 축이 다르면 말하지 않는다. 좌표를 소수 셋째 자리로 적은 파일에서도 답이 갈리지 않는다
 */
import { describe, expect, it } from 'vitest';
import { Fmt } from '../../src/app/display';
import { kindCounts, pairFact } from '../../src/app/facefacts';
import type { FacePick } from '../../src/app/faces';
import { faceSummary } from '../../src/app/measure';
import { asm } from '../asmText';
import { facing, one, open, Rounded } from '../faceText';
import { box, drilled, hexa } from '../holeText';
import { extrude, pts, rect, rev, revolve } from '../solids';
import { StepText, type P3 } from '../stepText';

const say = (d: ReturnType<typeof open>, a: FacePick, b: FacePick, mm = 1): string | null => {
  const [p, q] = [pairFact(d.scene.meshes, [a, b], mm), pairFact(d.scene.meshes, [b, a], mm)];
  // 고른 차례와 상관없다
  expect(q && { ...q, value: expect.closeTo(q.value, 9) }).toEqual(p);
  return p && `${p.label} ${p.approx ? '≈' : ''}${Number(p.value.toFixed(5))}`;
};
const walls = (d: ReturnType<typeof open>, kind = 'cylinder'): FacePick[] => d.all.filter((f) => f.kind === kind).sort((a, b) => b.radius! - a.radius!);

describe('558차 고른 면들에서 읽는 값', () => {
  it('판의 윗면 · 밑면은 두께, 같은 쪽을 보는 단은 거리, 기울었거나 직각이면 말하지 않는다', () => {
    const d = one((w) => extrude(w, [pts([0, 0], [40, 0], [40, 8], [15, 8], [15, 30], [0, 30])], 0, 5));
    expect(say(d, facing(d.all, [0, 0, 1]), facing(d.all, [0, 0, -1]))).toBe('두께 5');
    const ups = d.all.filter((f) => f.normal && f.normal[1] > 0.99).sort((a, b) => a.center[1] - b.center[1]);
    expect(say(d, ups[0]!, ups[1]!)).toBe('평행 면 거리 22');
    const down = d.all.find((f) => f.normal && f.normal[1] < -0.99)!;
    // 밑변은 두 단 모두와 재료를 사이에 두고 마주 본다
    expect([say(d, down, ups[0]!), say(d, down, ups[1]!)]).toEqual(['두께 8', '두께 30']);
    expect(say(d, down, facing(d.all, [1, 0, 0]))).toBeNull();
    // 0.5° 기운 쐐기
    const t = Math.tan((0.5 * Math.PI) / 180) * 40;
    const P: P3[] = box(0, 0, 0, 40, 20, 5).map((p) => (p[2] > 0 && p[0] > 0 ? [p[0], p[1], 5 + t] : p));
    const wedge = one((w) => w.solid(hexa(w, P), ''));
    const top = wedge.all.find((f) => f.normal![2] > 0.9)!;
    expect(say(wedge, top, facing(wedge.all, [0, 0, -1]))).toBeNull();
    expect(kindCounts(d.all)).toEqual([['plane', 8]]);
    expect(pairFact(d.scene.meshes, d.all.slice(0, 3))).toBeNull();
  });

  it('각관: 바깥 면과 안쪽 면은 두께 3, 마주 보는 바깥 두 면은 사이가 비어 거리 40', () => {
    const d = one((w) => extrude(w, [rect(0, 0, 40, 25), rev(rect(3, 3, 37, 22))], 0, 60));
    const left = d.all.filter((f) => f.normal && Math.abs(f.normal[0]) > 0.99).sort((a, b) => a.center[0] - b.center[0]);
    expect(left.map((f) => f.center[0])).toEqual([0, 3, 37, 40].map((v) => expect.closeTo(v, 5)));
    expect(say(d, left[0]!, left[1]!)).toBe('두께 3');
    expect(say(d, left[0]!, left[3]!)).toBe('평행 면 거리 40');
    expect(say(d, left[1]!, left[2]!)).toBe('평행 면 거리 34');
  });

  it('기울어 놓인 판을 소수 셋째 자리로 적어도 두께는 같고 어림이 아니다. 방향까지 셋째 자리면 좌표로 잰다', () => {
    const z: P3 = [2 / 7, 3 / 7, 6 / 7];
    const l = Math.hypot(z[0], z[1]);
    const x: P3 = [-z[1] / l, z[0] / l, 0];
    const y: P3 = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
    const at = (p: P3): P3 => [0, 1, 2].map((k) => 1234.567 + p[0] * x[k]! + p[1] * y[k]! + p[2] * z[k]!) as P3;
    for (const w of [new StepText(), new Rounded(3, 6), new Rounded(3, 3)]) {
      const d = one((t) => t.solid(hexa(t, box(0, 0, 0, 200, 120, 6).map(at)), ''), w);
      const [top, bottom] = [z, z.map((v) => -v) as P3].map((n) => d.all.filter((f) => f.normal!.every((v, k) => Math.abs(v - n[k]!) < 3e-3))[0]!) as [FacePick, FacePick];
      const p = pairFact(d.scene.meshes, [top, bottom])!;
      expect([p.label, p.approx]).toEqual(['두께', false]);
      expect(Math.abs(p.value - 6)).toBeLessThan(w instanceof Rounded ? 1.5e-3 : 1e-9);
    }
  });

  it('관의 바깥 · 안쪽 원기둥은 벽 두께, 단 진 구멍 두 벽은 반지름 차이, 축이 어긋나거나 나란하지 않으면 말하지 않는다', () => {
    const tube = one((w) => revolve(w, pts([7, 0], [10, 0], [10, 30], [7, 30])));
    expect(say(tube, ...(walls(tube) as [FacePick, FacePick]))).toBe('벽 두께 3');
    const bore = one((w) => drilled(w, [60, 40, 12], [[20, 20, pts([8, 12], [8, 5], [5, 5], [5, 0])], [45, 20.05, pts([4, 12], [4, 0])]]));
    const [big, small, other] = walls(bore) as [FacePick, FacePick, FacePick];
    expect(say(bore, big, small)).toBe('반지름 차이 3');
    expect(say(bore, big, other)).toBeNull();
    // 편심 0.05
    const off = one((w) => extrude(w, [[{ p: [10, 0], arc: [0, 0, true] }, { p: [-10, 0], arc: [0, 0, true] }], rev([{ p: [7.05, 0], arc: [0.05, 0, true] }, { p: [-6.95, 0], arc: [0.05, 0, true] }])], 0, 20));
    const w = walls(off);
    expect(say(off, w[0]!, w[2]!)).toBeNull();
    // 좌표 반올림: 축이 원점에서 먼 세 자리 소수
    const rough = one((t) => drilled(t, [60, 40, 12], [[20.1237, 20.4561, pts([8, 12], [8, 5], [5, 5], [5, 0])]]), new Rounded(3, 3));
    expect(say(rough, ...(walls(rough) as [FacePick, FacePick]))).toBe('반지름 차이 3');
  });

  it('조립: 축 부품과 구멍 부품은 벽 두께가 아니라 반지름 차이, 거울 자리의 관은 그대로 벽 두께, 인치 파일은 허용치도 인치로', () => {
    const d = open(
      asm('조립', (w, c) => [
        [w.product('축', [revolve(w, pts([0, 0], [4.9, 0], [4.9, 30], [0, 30]))], c), [100, 50, 0]],
        [w.product('부시', [revolve(w, pts([5, 0], [9, 0], [9, 20], [5, 20]))], c), [100, 50, 5], [Math.cos(1), Math.sin(1), 0]],
      ]),
    );
    const [out, hole, shaft] = walls(d) as [FacePick, FacePick, FacePick];
    expect([say(d, hole, shaft), say(d, out, hole)]).toEqual(['반지름 차이 0.1', '벽 두께 4']);
    const w = new StepText();
    w.product('관', [revolve(w, pts([7, 0], [10, 0], [10, 30], [7, 30]))], w.context());
    const mirror = open(w, (m) => ({ ...m, matrix: Float64Array.of(-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 70, 0, 0, 1) }));
    expect(say(mirror, ...(walls(mirror) as [FacePick, FacePick]))).toBe('벽 두께 3');
    const inch = one((t) => extrude(t, [rect(0, 0, 4, 2)], 0, 0.001), new StepText(), 'inch');
    // 0.001 in = 25.4 µm: mm로 잰 허용치를 그대로 쓰면 같은 평면으로 본다
    expect(say(inch, facing(inch.all, [0, 0, 1]), facing(inch.all, [0, 0, -1]), 1 / 25.4)).toBe('두께 0.001');
  });

  it('원뿔: 전체 각과 양 끝 지름. 꼭짓점까지면 0. 원환은 두 반지름', () => {
    const f = new Fmt('mm', { unit: 'file', decimals: 2, quality: 'normal' } as never, 'en-US');
    const d = one((w) => drilled(w, [60, 30, 10], [[15, 15, pts([6, 10], [3.5, 7.5], [3.5, 0])], [40, 15, pts([2.5, 10], [2.5, 2], [0, 2 - 2.5 / Math.tan((59 * Math.PI) / 180)])]]));
    const cones = d.all.filter((x) => x.kind === 'cone').sort((a, b) => b.endRadii![1] - a.endRadii![1]);
    expect(cones.map((c) => c.endRadii)).toEqual([[3.5, 6], [0, 2.5]].map((p) => p.map((v) => expect.closeTo(v, 5))));
    expect(faceSummary(cones[0]!, f).facts.slice(0, 3)).toEqual([['반각', '45°'], ['전체 각', '90°'], ['양 끝 지름', `Ø${f.len(7)} – Ø${f.len(12)}`]]);
    const ring = one((w) => revolve(w, [{ p: [10, 0] }, { p: [12, 0], arc: [12, 3, true] }, { p: [12, 6] }, { p: [10, 6] }]));
    const t = ring.all.find((x) => x.kind === 'torus')!;
    expect([t.radius, t.minorRadius]).toEqual([12, 3].map((v) => expect.closeTo(v, 9)));
  });
});
