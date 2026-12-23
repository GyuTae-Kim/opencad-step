/**
 * 560차: 켜 둔 단면의 성질(src/app/sectionprops.ts)을 답을 손으로 아는 합성 STEP으로 견준다(실제 CAD 파일 아님).
 * 손셈이 없는 자리는 서로 견준다: 화면 삼각형을 자른 둘레의 적분(이 파일의 screen), 평행축 정리, 90° 돌린 단면, 놓인 자리를 바꾼 같은 단면
 */
import type { Mesh3d } from 'opencad-viewer3d/types';
import { describe, expect, it } from 'vitest';
import { sectionProps, type SectionShape, type SectionSheet } from '../../src/app/sectionprops';
import { stepEdgeIndex, stepFaceIndex } from '../../src/app/docmake';
import { stepToSceneDeferred } from '../../src/scene';
import { asm, type V3 } from '../asmText';
import { Rounded } from '../faceText';
import { drilled } from '../holeText';
import { arched, extrude, pts, rect, rev, revolve, slot } from '../solids';
import { StepText, torus } from '../stepText';

type Text = Pick<StepText, 'bytes'>;
const open = (w: Text, matrix?: readonly number[], keep: (m: Mesh3d) => Mesh3d = (m) => m) => {
  const { scene: s, surfaces } = stepToSceneDeferred(w.bytes(), { name: 'a.stp' });
  const scene = { ...s, meshes: s.meshes.map((m) => keep(matrix ? { ...m, matrix: Float64Array.from(matrix) } : m)) };
  const surf = (t: number, f: number) => {
    const q = surfaces?.tables[t];
    const at = q?.surfs[f];
    return q && at ? { surf: at, k: q.k, origin: q.origin as V3 } : null;
  };
  return { scene, faces: stepFaceIndex(scene), edges: stepEdgeIndex(scene), surf };
};
type Doc = ReturnType<typeof open>;
const text = (make: (w: StepText) => number, w = new StepText(), unit: 'mm' | 'inch' = 'mm'): StepText => {
  w.product('part', [make(w)], w.context(unit));
  return w;
};
const cut = (d: Doc, normal: readonly number[], offset: number, shown: (id: string) => boolean = () => true): SectionSheet => {
  const l = Math.hypot(...normal);
  return sectionProps(d, { normal: normal.map((v) => v / l), offset }, shown, d.surf)!;
};
const only = (s: SectionSheet): SectionShape => {
  expect(s.bodies).toHaveLength(1);
  expect(s.sum).toBeNull();
  return s.bodies[0]!.shape!;
};
/** 상대 차 1e-9 안(0이면 자 size에 견줘) */
const near = (got: number, want: number, rel = 1e-9, size = Math.abs(want) || 1): void => expect(Math.abs(got - want), `${got} ≠ ${want}`).toBeLessThanOrEqual(size * rel);
const values = (s: SectionShape, want: Partial<Record<'area' | 'outer' | 'inner' | 'ix' | 'iy' | 'i1' | 'i2', number>> & { ixy?: number; angle?: number | null; at?: readonly number[]; point?: readonly number[] }, rel = 1e-9): void => {
  for (const [k, v] of Object.entries(want)) {
    if (k === 'at' || k === 'point') (v as number[]).forEach((c, i) => near(s[k][i]!, c, rel, 100));
    else if (k === 'ixy') near(s.ixy, v as number, rel, s.ix + s.iy);
    else if (k === 'angle' && v !== null) near(s.angle!, v as number, 1e-7, 1);
    else if (v === null) expect(s.angle).toBeNull();
    else near(s[k as 'area'], v as number, rel);
  }
};
/** z축 둘레로 a라디안 돌리고 옮기는 자리(열 우선) */
const spin = (a: number, [x, y, z]: V3 = [0, 0, 0]): number[] => [Math.cos(a), Math.sin(a), 0, 0, -Math.sin(a), Math.cos(a), 0, 0, 0, 0, 1, 0, x, y, z, 1];
/** x축 둘레 */
const tilt = (a: number, [x, y, z]: V3 = [0, 0, 0]): number[] => [1, 0, 0, 0, 0, Math.cos(a), Math.sin(a), 0, 0, -Math.sin(a), Math.cos(a), 0, x, y, z, 1];
const PI = Math.PI;

describe('560차 단면 성질: 손으로 아는 답', () => {
  it('네모: bh · bh³/12 · 도심은 가운데, 긴 쪽에 수직인 축이 주축 1', () => {
    const s = only(cut(open(text((w) => extrude(w, [rect(10, 5, 50, 25)], 0, 30))), [0, 0, 1], 12));
    values(s, { area: 800, outer: 120, inner: 0, ix: (40 * 20 ** 3) / 12, iy: (20 * 40 ** 3) / 12, ixy: 0, i1: (20 * 40 ** 3) / 12, i2: (40 * 20 ** 3) / 12, angle: 90, at: [20, 10], point: [30, 15, 12] });
    s.reach.forEach((v, i) => near(v, [20, 10, 20, 10][i]!));
  });

  it('정사각형과 둥근 관은 어느 방향이나 주축이다', () => {
    values(only(cut(open(text((w) => extrude(w, [rect(0, 0, 20, 20)], 0, 30))), [0, 0, 1], 12)), { ix: 20 ** 4 / 12, iy: 20 ** 4 / 12, angle: null });
    const tube = open(text((w) => revolve(w, pts([15, 0], [20, 0], [20, 100], [15, 100]))));
    const i = (PI / 4) * (20 ** 4 - 15 ** 4);
    values(only(cut(tube, [0, 0, 1], 33)), { area: PI * (400 - 225), outer: 40 * PI, inner: 30 * PI, ix: i, iy: i, ixy: 0, i1: i, i2: i, angle: null, at: [20, 20], point: [0, 0, 33] });
  });

  it('네모관: 바깥에서 안을 뺀 값, 안쪽 둘레는 따로', () => {
    const s = only(cut(open(text((w) => extrude(w, [rect(0, 0, 80, 40), rev(rect(3, 3, 77, 37))], 0, 100))), [0, 0, 1], 50));
    values(s, { area: 80 * 40 - 74 * 34, outer: 240, inner: 216, ix: (80 * 40 ** 3 - 74 * 34 ** 3) / 12, iy: (40 * 80 ** 3 - 34 * 74 ** 3) / 12, ixy: 0, angle: 90 });
  });

  it('ㄱ형강: 네모 둘의 평행축 정리, 상승 모멘트는 음수, 주축은 45°', () => {
    const [b, t] = [100, 10];
    const s = only(cut(open(text((w) => extrude(w, [pts([0, 0], [b, 0], [b, t], [t, t], [t, b], [0, b])], 0, 60))), [0, 0, 1], 30));
    const [a1, a2] = [b * t, (b - t) * t];
    const c = (a1 * (b / 2) + a2 * (t / 2)) / (a1 + a2);
    const i = (t * b ** 3) / 12 + a1 * (b / 2 - c) ** 2 + ((b - t) * t ** 3) / 12 + a2 * (t / 2 - c) ** 2;
    const xy = a1 * (b / 2 - c) * (t / 2 - c) + a2 * (t / 2 - c) * ((b + t) / 2 - c);
    values(s, { area: 1900, outer: 400, ix: i, iy: i, ixy: xy, i1: i + Math.abs(xy), i2: i - Math.abs(xy), angle: 45, at: [c, c] });
    expect(xy).toBeLessThan(0);
    // 가장 먼 끝까지: 도심에서 다리 끝
    near(s.reach[3], b - c);
  });

  it('T형강: 도심이 플랜지 쪽으로, 상승 모멘트 0', () => {
    // 플랜지 100 × 10(위), 웨브 8 × 90
    const s = only(cut(open(text((w) => extrude(w, [pts([46, 0], [54, 0], [54, 90], [100, 90], [100, 100], [0, 100], [0, 90], [46, 90])], 0, 60))), [0, 0, 1], 30));
    const [f, v] = [1000, 720];
    const y = (f * 95 + v * 45) / (f + v);
    values(s, { area: f + v, at: [50, y], ix: (100 * 10 ** 3) / 12 + f * (95 - y) ** 2 + (8 * 90 ** 3) / 12 + v * (45 - y) ** 2, iy: (10 * 100 ** 3) / 12 + (90 * 8 ** 3) / 12, ixy: 0 });
    near(s.reach[1], y);
    near(s.reach[3], 100 - y);
  });

  it('반원과 장원: 도심 4r/3π, 원호를 직선으로 바꾸지 않은 값', () => {
    const r = 20;
    const half = only(cut(open(text((w) => extrude(w, [[{ p: [-r, 0] }, { p: [r, 0], arc: [0, 0, true] }]], 0, 60))), [0, 0, 1], 30));
    values(half, { area: (PI * r * r) / 2, outer: PI * r + 2 * r, at: [r, (4 * r) / (3 * PI)], ix: (PI / 8 - 8 / (9 * PI)) * r ** 4, iy: (PI * r ** 4) / 8, ixy: 0, angle: 90 });
    const long = only(cut(open(text((w) => extrude(w, [slot(30, 10)], 0, 60))), [0, 0, 1], 30));
    // 네모 30 × 20 + 반원 둘(가운데에서 15 + 4r/3π)
    const g = (4 * 10) / (3 * PI);
    const h = (PI * 100) / 2;
    values(long, { area: 600 + 2 * h, outer: 60 + 20 * PI, ix: (30 * 20 ** 3) / 12 + (PI * 10 ** 4) / 4, iy: (20 * 30 ** 3) / 12 + 2 * ((PI / 8 - 8 / (9 * PI)) * 10 ** 4 + h * (15 + g) ** 2) });
  });

  it('비스듬히 자른 원기둥은 타원: πab · πab³/4, 둘레는 타원 적분', () => {
    const d = open(text((w) => revolve(w, pts([0, 0], [10, 0], [10, 100], [0, 100]))));
    for (const a of [PI / 4, 1.3]) {
      const [short, long] = [10, 10 / Math.cos(a)];
      const s = only(cut(d, [Math.sin(a), 0, Math.cos(a)], 50 * Math.cos(a)));
      // 타원 둘레: 고른 표본의 사다리꼴 합은 주기 함수라 아주 빨리 모인다
      const N = 4000;
      const round = Array.from({ length: N }, (_, i) => Math.hypot(short * Math.sin((2 * PI * i) / N), long * Math.cos((2 * PI * i) / N))).reduce((p, q) => p + q) * ((2 * PI) / N);
      values(s, { area: PI * short * long, outer: round, ix: (PI * short * long ** 3) / 4, iy: (PI * long * short ** 3) / 4, ixy: 0, angle: 0, point: [0, 0, 50] }, 1e-8);
    }
  });

  it('포물선 지붕(B-스플라인 면): 맞춘 스플라인으로 셈한 어림이라 밝히고, 식과 0.03% 안', () => {
    const sheet = cut(open(text((w) => arched(w, 30))), [0, 0, 1], 15);
    expect(sheet.bodies[0]).toMatchObject({ rough: 1, loose: false });
    expect(sheet.bodies[0]!.sag).toBeLessThanOrEqual(0.01);
    const s = only(sheet);
    const area = 200 + 400 / 3;
    // 높이 10(1 + 4s(1 − s)): ∫(1 + u)² = 1 + 4/3 + 8/15, ∫(1 + u)³ = 3 + 8/5 + 16/35
    const y = (1000 * (1 + 4 / 3 + 8 / 15)) / area;
    values(s, { area, at: [10, y], ix: (20000 / 3) * (3 + 8 / 5 + 16 / 35) - area * y * y, ixy: 0 }, 3e-4);
  });

  it('구멍이 하나 치우친 판: 뺀 원만큼 도심이 밀리고 상승 모멘트가 생긴다', () => {
    const s = only(cut(open(text((w) => drilled(w, [60, 40, 10], [[45, 30, pts([5, 10], [5, 0])]]))), [0, 0, 1], 5));
    const [A, H] = [2400, 25 * PI];
    const area = A - H;
    const c = [(A * 30 - H * 45) / area, (A * 20 - H * 30) / area] as const;
    values(s, {
      area,
      outer: 200,
      inner: 10 * PI,
      at: c,
      ix: (60 * 40 ** 3) / 12 + A * (20 - c[1]) ** 2 - (PI * 625) / 4 - H * (30 - c[1]) ** 2,
      iy: (40 * 60 ** 3) / 12 + A * (30 - c[0]) ** 2 - (PI * 625) / 4 - H * (45 - c[0]) ** 2,
      ixy: A * (30 - c[0]) * (20 - c[1]) - H * (45 - c[0]) * (30 - c[1]),
    });
  });
});

describe('560차 단면 성질: 놓인 자리와 좌표', () => {
  // 어느 축으로도 대칭이 아닌 ㄱ자(원호 모서리 하나)
  const angle = (w: StepText): number => extrude(w, [[{ p: [0, 0] }, { p: [70, 0] }, { p: [70, 8] }, { p: [14, 8], arc: [14, 14, false] }, { p: [8, 14] }, { p: [8, 40] }, { p: [0, 40] }]], 0, 50);
  const base = only(cut(open(text(angle)), [0, 0, 1], 25));

  it('축 단면 셋의 좌표축: 넓이의 방향이 모형 축과 맞고 90° 돌린 단면은 Ix와 Iy가 바뀐다', () => {
    const turned = only(cut(open(text(angle), spin(PI / 2)), [0, 0, 1], 25));
    values(turned, { area: base.area, ix: base.iy, iy: base.ix, ixy: -base.ixy, i1: base.i1, i2: base.i2 });
    // 뒤집으면(반대쪽에서 보면) 가로만 뒤집힌다
    const back = only(cut(open(text(angle)), [0, 0, -1], -25));
    values(back, { area: base.area, ix: base.ix, iy: base.iy, ixy: -base.ixy, angle: -base.angle!, point: base.point });
    // 앞에서 본 단면(−y 쪽을 잘라 냄): 가로 X, 세로 Z
    const front = cut(open(text((w) => extrude(w, [rect(0, 0, 60, 40)], 0, 10))), [0, -1, 0], -20);
    expect([...front.frame.X, ...front.frame.Y].map((v) => v + 0)).toEqual([1, 0, 0, 0, 0, 1]);
    values(only(front), { ix: (60 * 10 ** 3) / 12, iy: (10 * 60 ** 3) / 12, point: [30, 20, 5] });
  });

  it('기울어 놓인 부품: 같은 단면이면 넓이 · 주 모멘트가 같고 주축 각은 돈 만큼', () => {
    const a = 0.4;
    const s = only(cut(open(text(angle), spin(a, [300, -200, 10])), [0, 0, 1], 25));
    values(s, { area: base.area, outer: base.outer, i1: base.i1, i2: base.i2 });
    near(((s.angle! - base.angle! - (a * 180) / PI + 270) % 180) - 90, 0, 1e-7, 1);
    near(s.ix + s.iy, base.ix + base.iy);
    // 부품과 평면을 함께 눕히면 단면은 그대로다
    const b = 0.7;
    const lay = only(cut(open(text(angle), tilt(b)), [0, -Math.sin(b), Math.cos(b)], 25));
    values(lay, { area: base.area, i1: base.i1, i2: base.i2 }, 1e-8);
    // 비스듬히 자른 네모 기둥: 한 변이 1/cos만큼 길어진다
    const box = only(cut(open(text((w) => extrude(w, [rect(0, 0, 30, 20)], 0, 200))), [0, Math.sin(b), Math.cos(b)], 80));
    const h = 20 / Math.cos(b);
    values(box, { area: 30 * h, ix: (30 * h ** 3) / 12, iy: (h * 30 ** 3) / 12 }, 1e-8);
  });

  it('거울 자리: 상승 모멘트의 부호만 바뀐다', () => {
    const s = only(cut(open(text(angle), [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 70, 0, 0, 1]), [0, 0, 1], 25));
    values(s, { area: base.area, outer: base.outer, ix: base.ix, iy: base.iy, ixy: -base.ixy, angle: -base.angle!, at: [70 - base.at[0], base.at[1]] });
  });

  it('원점에서 50 m 떨어진 부품도 유효 숫자 아홉 자리가 같다', () => {
    const far = only(cut(open(text(angle), spin(0, [50000, -80000, 30000])), [0, 0, 1], 30025));
    values(far, { area: base.area, outer: base.outer, ix: base.ix, iy: base.iy, ixy: base.ixy, at: base.at }, 1e-9);
    near(far.point[0], 50000 + base.point[0], 1e-9, 1);
    // 자리 행렬이 아니라 좌표째 먼 파일
    const [x, y] = [40000, 60000];
    const s = only(cut(open(text((w) => extrude(w, [[{ p: [x, y] }, { p: [x + 40, y], arc: [x + 20, y, true] }]], 0, 60))), [0, 0, 1], 30));
    values(s, { area: 200 * PI, ix: (PI / 8 - 8 / (9 * PI)) * 20 ** 4, iy: (PI * 20 ** 4) / 8, ixy: 0 }, 1e-8);
  });

  it('소수 셋째 자리로 반올림한 좌표: 값은 반올림만큼만 다르고 등방 판정이 갈리지 않는다', () => {
    const r = 12.3456;
    const hex = (w: StepText): number => extrude(w, [pts(...Array.from({ length: 6 }, (_, i): [number, number] => [r * Math.cos((i * PI) / 3 + 0.2), r * Math.sin((i * PI) / 3 + 0.2)]))], 0, 40);
    const i = ((5 * Math.sqrt(3)) / 16) * r ** 4;
    for (const w of [new StepText(), new Rounded(3)]) values(only(cut(open(text(hex, w)), [0, 0, 1], 20)), { area: 1.5 * Math.sqrt(3) * r * r, ix: i, iy: i, angle: null }, 2e-4);
    values(only(cut(open(text(angle, new Rounded(3))), [0, 0, 1], 25)), { area: base.area, ix: base.ix, iy: base.iy }, 1e-4);
  });

  it('인치 파일은 인치로 셈한다', () => {
    const s = only(cut(open(text((w) => extrude(w, [rect(0, 0, 4, 2), rev(rect(0.25, 0.25, 3.75, 1.75))], 0, 5), new StepText(), 'inch')), [0, 0, 1], 2));
    values(s, { area: 8 - 3.5 * 1.5, ix: (4 * 8 - 3.5 * 1.5 ** 3) / 12, iy: (2 * 64 - 1.5 * 3.5 ** 3) / 12, angle: 90 });
  });
});

describe('560차 단면 성질: 부품 여럿과 셈하지 못하는 자리', () => {
  const pair = (at: V3) => open(asm('두 부품', (w, c) => {
    const a = w.product('왼쪽', [extrude(w, [rect(0, 0, 20, 30)], 0, 40)], c);
    const b = w.product('오른쪽', [extrude(w, [rect(0, 0, 20, 30)], 0, 40)], c);
    return [[a, [0, 0, 0]], [b, at]];
  }));

  it('맞닿은 두 네모의 합계는 한 네모와 같고, 숨긴 부품은 뺀다', () => {
    const d = pair([20, 0, 0]);
    const s = cut(d, [0, 0, 1], 15);
    expect(s.bodies).toHaveLength(2);
    values(s.sum!, { area: 1200, outer: 200, ix: (40 * 30 ** 3) / 12, iy: (30 * 40 ** 3) / 12, ixy: 0, at: [20, 15] });
    s.sum!.reach.forEach((v, i) => near(v, [20, 15, 20, 15][i]!));
    // 단면 위 좌표는 모두 같은 원점에서
    expect(s.bodies.map((b) => b.shape!.at[0])).toEqual([10, 30].map((v) => expect.closeTo(v, 9)));
    const id = d.scene.meshes[1]!.id;
    values(only(cut(d, [0, 0, 1], 15, (x) => x !== id)), { area: 600, at: [10, 15] });
    expect(sectionProps(d, { normal: [0, 0, 1], offset: 15 }, () => false, null)).toBeNull();
    expect(sectionProps(d, { normal: [0, 0, 1], offset: 500 }, () => true, null)).toBeNull();
  });

  it('떨어진 부품 둘은 평행축 정리, 멀리 떨어져도 자릿수가 산다', () => {
    const s = cut(pair([100, 60, 0]), [0, 0, 1], 15);
    values(s.sum!, { area: 1200, ix: 2 * ((20 * 30 ** 3) / 12 + 600 * 30 ** 2), iy: 2 * ((30 * 20 ** 3) / 12 + 600 * 50 ** 2), ixy: 2 * 600 * 50 * 30 });
    const far = cut(pair([90000, 0, 0]), [0, 0, 1], 15);
    values(far.sum!, { ix: (40 * 30 ** 3) / 12, iy: 2 * ((30 * 20 ** 3) / 12 + 600 * 45000 ** 2) });
  });

  it('닫히지 않은 껍질은 값을 만들지 않고 합계에서 빠진다', () => {
    const w = new StepText();
    const c = w.context();
    // 옆면 하나가 없는 상자
    const V = [[0, 0], [30, 0], [30, 20], [0, 20]] as const;
    const at = (z: number) => V.map(([x, y]) => w.vertex([x, y, z]));
    const [B, T] = [at(0), at(40)];
    const line = (a: number, b: number, p: V3, q: V3): number => w.edge(a, b, w.line(p, q));
    const eb = V.map(([x, y], i) => line(B[i]!, B[(i + 1) % 4]!, [x, y, 0], [...V[(i + 1) % 4]!, 0]));
    const et = V.map(([x, y], i) => line(T[i]!, T[(i + 1) % 4]!, [x, y, 40], [...V[(i + 1) % 4]!, 40]));
    const up = V.map(([x, y], i) => line(B[i]!, T[i]!, [x, y, 0], [x, y, 40]));
    const out: V3[] = [[0, -1, 0], [1, 0, 0], [0, 1, 0]];
    const faces = out.map((n, i) => w.face([w.bound(w.loop([w.oe(eb[i]!, true), w.oe(up[i + 1]!, true), w.oe(et[i]!, false), w.oe(up[i]!, false)]))], w.plane([...V[i]!, 0], n)));
    const shell = w.add('OPEN_SHELL', `'',(${faces.map((f) => `#${f}`).join(',')})`);
    w.product('껍질', [w.add('SHELL_BASED_SURFACE_MODEL', `'',(#${shell})`)], c, 'MANIFOLD_SURFACE_SHAPE_REPRESENTATION');
    w.product('덩어리', [extrude(w, [rect(100, 0, 120, 30)], 0, 40)], c);
    const s = cut(open(w), [0, 0, 1], 15);
    expect(s.bodies.map((b) => [!!b.shape, b.loose])).toEqual([[false, true], [true, false]]);
    expect(s.sum).toBeNull();
    // 원점은 열린 윤곽까지 넣은 왼쪽 아래(DXF와 같은 자리)
    values(s.bodies[1]!.shape!, { area: 600, at: [110, 15] });
  });

  it('비스듬히 자른 고리는 맞춘 스플라인이라 어림임을 알리고, 축을 담으면 정확하다', () => {
    const d = open(text((w) => torus(w, 30, 8)));
    const s = cut(d, [Math.sin(0.5), 0, Math.cos(0.5)], 1);
    expect(s.bodies[0]!.rough).toBeGreaterThan(0);
    expect(s.bodies[0]!.sag).toBeLessThanOrEqual(0.01);
    const t = cut(d, [0, 1, 0], 0);
    expect(t.bodies[0]!.rough).toBe(0);
    values(only(t), { area: 2 * PI * 64, iy: 2 * ((PI * 8 ** 4) / 4 + PI * 64 * 900), ix: (PI * 8 ** 4) / 2, ixy: 0 });
  });
});
