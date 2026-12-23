/**
 * 561차: 단면 성질의 소성 단면 계수와 비틀림 상수(src/app/sectionprops.ts)를 손으로 아는 답과 견준다(합성 STEP — 실제 CAD 파일 아님).
 * 소성 단면 계수는 넓이를 반으로 나누는 축에서 잰 두 쪽 1차 모멘트의 합이라, 네모로 나뉘는 단면은 넓이 × 팔 길이로 바로 나온다
 */
import { describe, expect, it } from 'vitest';
import { stepEdgeIndex, stepFaceIndex } from '../../src/app/docmake';
import { sectionProps, type SectionShape, type SectionSheet } from '../../src/app/sectionprops';
import { stepToSceneDeferred } from '../../src/scene';
import { arched, extrude, pts, rect, rev, revolve, slot, type Seg } from '../solids';
import { StepText, torus } from '../stepText';

const PI = Math.PI;
const Z = [0, 0, 1] as const;
const sheet = (make: (w: StepText) => number[], normal: readonly number[] = Z, offset = 5, matrix?: readonly number[]): SectionSheet => {
  const w = new StepText();
  const c = w.context();
  make(w).forEach((id, i) => w.product(`p${i}`, [id], c));
  const { scene: s, surfaces } = stepToSceneDeferred(w.bytes(), { name: 'a.stp' });
  const scene = matrix ? { ...s, meshes: s.meshes.map((m) => ({ ...m, matrix: Float64Array.from(matrix) })) } : s;
  const surf = (t: number, f: number) => {
    const q = surfaces?.tables[t];
    const at = q?.surfs[f];
    return q && at ? { surf: at, k: q.k, origin: q.origin as [number, number, number] } : null;
  };
  const l = Math.hypot(...normal);
  return sectionProps({ scene, faces: stepFaceIndex(scene), edges: stepEdgeIndex(scene) }, { normal: normal.map((v) => v / l), offset }, () => true, surf)!;
};
/** 윤곽(첫 고리가 바깥)을 높이 10으로 밀어 가운데를 자른 단면 */
const prism = (rings: Seg[][], matrix?: readonly number[]): SectionShape => sheet((w) => [extrude(w, rings, 0, 10)], Z, 5, matrix).bodies[0]!.shape!;
const near = (got: number | null, want: number, rel = 1e-9): void => expect(Math.abs(got! - want), `${got} ≠ ${want}`).toBeLessThanOrEqual(Math.abs(want) * rel);
const ring = (r: number, [x, y]: readonly [number, number] = [0, 0], hole = false): Seg[] => (hole ? [{ p: [x + r, y], arc: [x, y, false] }, { p: [x - r, y], arc: [x, y, false] }] : [{ p: [x + r, y], arc: [x, y, true] }, { p: [x - r, y], arc: [x, y, true] }]);
const I = (b: number, h: number, t: number, w: number): Seg[] => pts([0, 0], [b, 0], [b, t], [(b + w) / 2, t], [(b + w) / 2, h - t], [b, h - t], [b, h], [0, h], [0, h - t], [(b - w) / 2, h - t], [(b - w) / 2, t], [0, t]);

describe('소성 단면 계수: 손으로 아는 답(561차)', () => {
  it('네모 bh²/4, 네모관 (BH² − bh²)/4', () => {
    const s = prism([rect(3, 7, 43, 27)]);
    near(s.zx, (40 * 20 ** 2) / 4);
    near(s.zy, (20 * 40 ** 2) / 4);
    const t = prism([rect(0, 0, 80, 40), rev(rect(3, 3, 77, 37))]);
    near(t.zx, (80 * 40 ** 2 - 74 * 34 ** 2) / 4);
    near(t.zy, (40 * 80 ** 2 - 34 * 74 ** 2) / 4);
  });

  it('I형강: b·t·(h − t) + w(h − 2t)²/4, 약축 t·b²/2 + (h − 2t)w²/4', () => {
    const s = prism([I(100, 200, 12, 8)]);
    near(s.zx, 100 * 12 * 188 + (8 * 176 ** 2) / 4);
    near(s.zy, (12 * 100 ** 2) / 2 + (176 * 8 ** 2) / 4);
  });

  it('원 4r³/3, 둥근 관 4(R³ − r³)/3, 비스듬히 자른 원기둥(타원) 4ab²/3', () => {
    near(prism([ring(10)]).zx, 4000 / 3);
    const s = prism([ring(20), ring(15, [0, 0], true)]);
    near(s.zx, (4 / 3) * (8000 - 3375));
    near(s.zy, (4 / 3) * (8000 - 3375));
    const long = 10 / Math.cos(0.9);
    const e = sheet((w) => [revolve(w, pts([0, 0], [10, 0], [10, 100], [0, 100]))], [Math.sin(0.9), 0, Math.cos(0.9)], 50 * Math.cos(0.9)).bodies[0]!.shape!;
    near(e.zx, (4 / 3) * 10 * long ** 2, 1e-8);
    near(e.zy, (4 / 3) * long * 100, 1e-8);
  });

  it('위아래가 다른 단면은 도심이 아니라 넓이를 반으로 나누는 축에서 잰다: T형강과 반원', () => {
    // 플랜지 100 × 10(위), 웨브 8 × 90: 반은 860이라 축은 플랜지 안, 위에서 8.6
    const s = prism([pts([46, 0], [54, 0], [54, 90], [100, 90], [100, 100], [0, 100], [0, 90], [46, 90])]);
    near(s.zx, (100 * 8.6 ** 2) / 2 + (100 * 1.4 ** 2) / 2 + 720 * (1.4 + 45));
    near(s.zy, (10 * 100 ** 2) / 4 + (90 * 8 ** 2) / 4);
    // 도심에서 잰 값(탄성 축)은 더 크다
    const y = (1000 * 95 + 720 * 45) / 1720;
    expect(s.zx).toBeLessThan(1000 * (95 - y) + (8 * y ** 2) / 2 + (8 * (90 - y) ** 2) / 2 - 100);
    // 반원: 두 쪽 넓이가 같은 높이 k(sin 2φ + 2φ = π/2, k = r sin φ), Z = 2 · 위쪽 1차 모멘트 − ∫(y − k)
    const r = 20;
    let phi = 0.4;
    for (let i = 0; i < 50; i++) phi -= (Math.sin(2 * phi) + 2 * phi - PI / 2) / (2 * Math.cos(2 * phi) + 2);
    const k = r * Math.sin(phi);
    const top = (2 / 3) * (r * r - k * k) ** 1.5 - (k * PI * r * r) / 4;
    const h = prism([[{ p: [-r, 0] }, { p: [r, 0], arc: [0, 0, true] }]]);
    near(h.zx, 2 * top - ((2 / 3) * r ** 3 - (k * PI * r * r) / 2));
    near(h.zy, (2 / 3) * r ** 3);
  });

  it('두 덩어리로 떨어진 단면은 넓이를 반으로 나누는 축이 빈 틈에 놓여도 값이 하나다', () => {
    // ㄷ자를 y축에서 보면 두 다리 사이: 다리 30 × 10 둘 + 등 10 × 60
    const s = prism([pts([0, 0], [40, 0], [40, 10], [10, 10], [10, 50], [40, 50], [40, 60], [0, 60])]);
    near(s.zx, 2 * 300 * 25 + (10 * 60 ** 2) / 4);
    // 합계: 떨어진 두 네모 20 × 20 — 축은 사이 어디든 Z = 400 · 사이 거리
    const two = sheet((w) => [extrude(w, [rect(0, 0, 20, 20)], 0, 10), extrude(w, [rect(0, 50, 20, 70)], 0, 10)]);
    near(two.sum!.zx, 400 * 50);
    near(two.sum!.zy, (40 * 20 ** 2) / 4);
    near(two.bodies[0]!.shape!.zx, 2000);
  });

  it('장원 구멍이 난 판, 돌려 놓은 I형강, 먼 자리', () => {
    const holed = prism([rect(-40, -25, 40, 25), rev(slot(30, 10))]);
    // 장원(x −25 ~ 25, y ±10)을 뺀다: 네모 30 × 20과 반원 둘
    near(holed.zx, (80 * 50 ** 2) / 4 - (30 * 20 ** 2) / 4 - 4000 / 3);
    near(holed.zy, (50 * 80 ** 2) / 4 - (20 * 30 ** 2) / 4 - 2 * ((PI * 100) / 2) * (15 + 40 / (3 * PI)));
    const base = prism([I(100, 200, 12, 8)]);
    for (const at of [[0, 0], [4e5, -3e5]] as const) {
      const t = prism([I(100, 200, 12, 8)], [0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1, 0, ...at, 0, 1]);
      near(t.zx, base.zy, 1e-6);
      near(t.zy, base.zx, 1e-6);
    }
  });

  it('맞춘 스플라인이 든 단면(포물선 지붕)도 식과 0.01% 안', () => {
    const s = sheet((w) => [arched(w, 30)], Z, 12).bodies[0]!.shape!;
    // 좌우가 같아 y축과 나란한 축은 x = 10: 두 쪽의 ∫|x − 10| y dx = 2 ∫₀¹⁰ u (20 − u²/10) du
    near(s.zy, 2 * ((20 * 100) / 2 - 10 ** 4 / 40), 1e-4);
  });
});

describe('비틀림 상수: 식이 있는 단면에만(561차)', () => {
  it('원 πr⁴/2, 동심 고리 π(R⁴ − r⁴)/2, 타원 πa³b³/(a² + b²)', () => {
    near(prism([ring(10)]).j, (PI * 1e4) / 2);
    near(prism([ring(20), ring(15, [0, 0], true)]).j, (PI * (20 ** 4 - 15 ** 4)) / 2);
    const long = 10 / Math.cos(0.9);
    const cut = (inner: number) => sheet((w) => [revolve(w, inner ? pts([inner, 0], [10, 0], [10, 100], [inner, 100]) : pts([0, 0], [10, 0], [10, 100], [0, 100]))], [Math.sin(0.9), 0, Math.cos(0.9)], 50 * Math.cos(0.9)).bodies[0]!.shape!.j;
    const whole = (PI * 1000 * long ** 3) / (100 + long ** 2);
    near(cut(0), whole, 1e-8);
    // 비스듬히 자른 관: 축과 비율이 같은 타원 고리
    near(cut(6), whole * (1 - 0.6 ** 4), 1e-8);
  });

  it('네모는 급수의 값(정사각형 0.140577a⁴ · 2:1 0.228682ab³ · 10:1 0.312325ab³), 정삼각형 √3a⁴/80, 돌려 놓아도 같다', () => {
    near(prism([rect(0, 0, 20, 20)]).j, 0.1405770 * 20 ** 4, 1e-5);
    near(prism([rect(0, 0, 40, 20)]).j, 0.2286817 * 40 * 20 ** 3, 1e-5);
    near(prism([rect(0, 0, 10, 100)]).j, 0.3123250 * 100 * 1000, 1e-4);
    const [c, s] = [Math.cos(0.7), Math.sin(0.7)];
    near(prism([rect(0, 0, 40, 20)], [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 5, 6, 0, 1]).j, 0.2286817 * 40 * 20 ** 3, 1e-5);
    near(prism([pts([0, 0], [30, 0], [15, 15 * Math.sqrt(3)])]).j, (Math.sqrt(3) / 80) * 30 ** 4, 1e-4);
    // 변 하나가 여러 조각이어도 네모다
    near(prism([pts([0, 0], [17, 0], [25, 0], [40, 0], [40, 9], [40, 20], [0, 20])]).j, 0.2286817 * 40 * 20 ** 3, 1e-5);
  });

  it('식이 없는 단면은 비워 둔다: 네모관 · I형강 · 치우친 고리 · 평행사변형 · 사다리꼴 · 이등변삼각형 · 장원 · 구멍 둘 · 합계', () => {
    for (const rings of [
      [rect(0, 0, 80, 40), rev(rect(3, 3, 77, 37))],
      [I(100, 200, 12, 8)],
      [ring(20), ring(10, [3, 0], true)],
      [pts([0, 0], [40, 0], [50, 20], [10, 20])],
      [pts([0, 0], [40, 0], [30, 20], [10, 20])],
      [pts([0, 0], [30, 0], [15, 20])],
      [slot(30, 10)],
      // 잘게 나뉜 굽은 변(가운데가 0.5 불룩)
      [pts([0, 0], ...Array.from({ length: 39 }, (_, i): [number, number] => [i + 1, -0.5 * Math.sin((Math.PI * (i + 1)) / 40)]), [40, 0], [40, 20], [0, 20])],
      [ring(20), ring(4, [-8, 0], true), ring(4, [8, 0], true)],
      [rect(0, 0, 40, 20), ring(5, [20, 10], true)],
    ])
      expect(prism(rings).j).toBeNull();
    const two = sheet((w) => [extrude(w, [ring(10)], 0, 10), extrude(w, [ring(10, [50, 0])], 0, 10)]);
    expect([two.sum!.j, two.bodies[0]!.shape!.j]).toEqual([null, expect.closeTo((PI * 1e4) / 2, 4)]);
    // 축을 담아 자른 원환은 원이 둘
    expect(sheet((w) => [torus(w, 30, 8)], [0, 1, 0], 0).bodies[0]!.shape!.j).toBeNull();
  });
});
