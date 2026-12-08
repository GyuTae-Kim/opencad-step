/**
 * 426차: 조절점이 모두 한 평면(z = 0) 위인 B_SPLINE_SURFACE_WITH_KNOTS — 곡면은 평면 조각인데 매개변수화가 평면에서 굽은 것(쌍일차 사다리꼴 ·
 * 매듭에서 속도가 꺾이는 1차 · 2차 · 유리) — 위 면. 넓이·면 표 넓이·상자 밖 정점·구멍·겹침·뒤집힌 삼각형을 센다(424차 틀).
 * 전(고치기 전 코드로 이 시험을 돌려 봄 — 7개 중 5 실패): 조절점이 평면 위인 곡면 위 면 다섯이 모두 면 밖까지 그렸다 — 쌍일차 사다리꼴 사각
 * 넓이 2 → 2.353(상자 밖 정점 108·뒤집힌 삼각형 18) · 마름모 2 → 2.162(84·17) · 매듭에서 속도가 꺾이는 1차 마름모 2 → 2.666(186·8) · 2차
 * 마름모 2 → 2.136(90·18) · 유리 사각 2 → 3.077(249·33). 면 표 넓이는 모두 비어(null) 화면이 삼각형 넓이를 측정값으로 보였다. 까닭(코드 읽기 —
 * 422·423차와 같은 꼴): 면의 곧은 경계가 매개변수 공간에서 굽은 곡선인데 두 끝점만 두어, 다듬기가 그 현 위에 넣은 점이 3D로 면 밖에 놓였다.
 * 후: 조절점이 모두 한 평면 위면(곡면 점은 무게 합으로 나눈 조절점의 아핀 결합 — ISO 10303-42 b_spline_surface·rational_b_spline_surface)
 * 경계 고리로 구한 평면으로 삼각화 — 넓이·면 표 넓이가 참 넓이의 2% 안 · 밖 정점 0 · 뒤집힘 0. 면 종류는 B-스플라인 그대로.
 * 대조(그때도 통과): 같은 면을 PLANE 위에 · 조절점이 평면 밖인(비틀린) 쌍일차 곡면 위 등매개 사각. 함수 단위·작은 합성 입력(열린 껍질 면 하나) —
 * 로컬 2초 안.
 */
import type { Scene3d } from 'opencad-viewer3d/types';
import { describe, expect, it } from 'vitest';
import { FACE_KINDS, type StepMeta, stepToScene } from '../../src/scene';
import { StepText } from '../stepText';

type P = [number, number, number];

/** 면 하나를 열린 껍질로 감싼 파일 — face(w)가 면 개체 번호를 돌려준다 */
function oneFace(face: (w: StepText) => number): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const shell = w.add('OPEN_SHELL', `'',(#${face(w)})`);
  w.product('face', [w.add('SHELL_BASED_SURFACE_MODEL', `'',(#${shell})`)], ctx, 'MANIFOLD_SURFACE_SHAPE_REPRESENTATION');
  return w.bytes();
}

const real = (k: number): string => (Number.isInteger(k) ? `${k}.` : `${k}`);

/**
 * B-스플라인 곡면 — ctrl[i][j](i = u 차례, j = v 차례), u 차수 du·매듭 uk(끝 겹수 du + 1, 안쪽 1), v는 1차 매듭 0·1.
 * 무게 weights[i][j]를 주면 RATIONAL 복합 개체
 */
interface Spline {
  du: number;
  uk: number[];
  ctrl: P[][];
  weights?: number[][];
}

function bsurf(w: StepText, s: Spline): number {
  const cl = `(${s.ctrl.map((row) => `(${row.map((p) => `#${w.pt(p)}`).join(',')})`).join(',')})`;
  const um = `(${s.uk.map((_, i) => (i === 0 || i === s.uk.length - 1 ? s.du + 1 : 1)).join(',')})`;
  const knots = `${um},(2,2),(${s.uk.map(real).join(',')}),(0.,1.),.UNSPECIFIED.`;
  if (!s.weights) return w.add('B_SPLINE_SURFACE_WITH_KNOTS', `'',${s.du},1,${cl},.UNSPECIFIED.,.F.,.F.,.F.,${knots}`);
  const wl = `(${s.weights.map((row) => `(${row.map(real).join(',')})`).join(',')})`;
  return w.raw(
    `(BOUNDED_SURFACE() B_SPLINE_SURFACE(${s.du},1,${cl},.UNSPECIFIED.,.F.,.F.,.F.) B_SPLINE_SURFACE_WITH_KNOTS(${knots}) GEOMETRIC_REPRESENTATION_ITEM() RATIONAL_B_SPLINE_SURFACE(${wl}) REPRESENTATION_ITEM('') SURFACE())`,
  );
}

/** 쌍일차 사다리꼴 (0,0)·(0,4)·(6,0)·(2,4) — x = u(6 − 4v), y = 4v(424차 셈 S1 — 곧은 세로·비스듬한 변이 매개변수 공간에서 굽음) */
const TRAPEZOID: Spline = {
  du: 1,
  uk: [0, 1],
  ctrl: [
    [
      [0, 0, 0],
      [0, 4, 0],
    ],
    [
      [6, 0, 0],
      [2, 4, 0],
    ],
  ],
};
/** u 조절점 x 0·1·6(매듭 0·0.5·1 — u = 0.5에서 속도가 2 → 10으로 꺾임) × y 0·4(424차 셈 S2) */
const KNEE: Spline = {
  du: 1,
  uk: [0, 0.5, 1],
  ctrl: [
    [
      [0, 0, 0],
      [0, 4, 0],
    ],
    [
      [1, 0, 0],
      [1, 4, 0],
    ],
    [
      [6, 0, 0],
      [6, 4, 0],
    ],
  ],
};
/** 2차 u(같은 조절점 — x = 2u + 4u²) × y 0·4 */
const QUADRATIC: Spline = { du: 2, uk: [0, 1], ctrl: KNEE.ctrl };
/** 유리 사다리꼴 — 무게가 달라도 곡면 점은 무게 합으로 나눈 조절점의 아핀 결합이라 같은 평면 사다리꼴 */
const RATIONAL: Spline = {
  ...TRAPEZOID,
  weights: [
    [1, 2],
    [3, 1],
  ],
};
/** 평면 아닌 대조 — 사다리꼴의 (2,4) 귀퉁이를 z = 1로: P(u, v) = (u(6 − 4v), 4v, uv) */
const TWISTED: Spline = {
  du: 1,
  uk: [0, 1],
  ctrl: [
    [
      [0, 0, 0],
      [0, 4, 0],
    ],
    [
      [6, 0, 0],
      [2, 4, 1],
    ],
  ],
};

/** 곧은 모서리만인 면 — 꼭짓점은 +z에서 볼 때 반시계(곡면 법선 +z라 same_sense 참) */
interface Region {
  /** 참 넓이(mm²) */
  area: number;
  pts: P[];
  /** 점(x, y)이 면 영역 안인지(허용 e — 음수면 경계에서 안으로 그만큼 떨어진 곳만) */
  inside: (x: number, y: number, e: number) => boolean;
}

const rect = (x0: number, y0: number, x1: number, y1: number): Region => ({
  area: (x1 - x0) * (y1 - y0),
  pts: [
    [x0, y0, 0],
    [x1, y0, 0],
    [x1, y1, 0],
    [x0, y1, 0],
  ],
  inside: (x, y, e) => x >= x0 - e && x <= x1 + e && y >= y0 - e && y <= y1 + e,
});

/** 가운데 (cx, cy)·반 대각선 1인 마름모(넓이 2) — 비스듬한 변이 매개변수 공간에서 굽음 */
const diamond = (cx: number, cy: number): Region => ({
  area: 2,
  pts: [
    [cx, cy - 1, 0],
    [cx + 1, cy, 0],
    [cx, cy + 1, 0],
    [cx - 1, cy, 0],
  ],
  inside: (x, y, e) => Math.abs(x - cx) + Math.abs(y - cy) <= 1 + e * 1.42,
});

interface Case {
  what: string;
  s: Spline;
  f: Region;
}

/** 조절점이 평면 z = 0 위인 곡면 위 면 */
const FLAT: Case[] = [
  { what: '쌍일차 사다리꼴 · 사각 (1,1)~(2,3)', s: TRAPEZOID, f: rect(1, 1, 2, 3) },
  { what: '쌍일차 사다리꼴 · 마름모 (2,2)', s: TRAPEZOID, f: diamond(2, 2) },
  { what: '매듭에서 속도가 꺾이는 1차 · 마름모 (1.5,2)', s: KNEE, f: diamond(1.5, 2) },
  { what: '2차 u · 마름모 (1.5,2)', s: QUADRATIC, f: diamond(1.5, 2) },
  { what: '유리 쌍일차 사다리꼴 · 사각 (1,1)~(2,3)', s: RATIONAL, f: rect(1, 1, 2, 3) },
];

const r3 = (v: number): number => Math.round(v * 1000) / 1000;

/** 삼각형마다 [a, b, c] 꼭짓점 */
function* triangles(s: Scene3d): Generator<[P, P, P]> {
  for (const m of s.meshes) {
    const p = m.positions;
    const I = m.indices;
    if (!p || !I) continue;
    const at = (i: number): P => [p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!];
    for (let k = 0; k + 2 < I.length; k += 3) yield [at(I[k]!), at(I[k + 1]!), at(I[k + 2]!)];
  }
}

const normal = ([a, b, c]: [P, P, P]): P => {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  return [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
};

/** 넓이가 참 넓이의 2% 안이면 'ok' — 아니면 그 값 */
const near = (v: number | null, want: number): number | null | 'ok' => (v !== null && Math.abs(v - want) <= 0.02 * want ? 'ok' : v === null ? null : r3(v));

function look(s: Scene3d, f: Region) {
  let tris = 0;
  let area = 0;
  let outside = 0;
  let holes = 0;
  let double = 0;
  let up = 0;
  let down = 0;
  const T: [P, P, P][] = [];
  for (const m of s.meshes) {
    const p = m.positions;
    if (!p) continue;
    for (let i = 0; i < p.length; i += 3) if (!(Math.abs(p[i + 2]!) <= 1e-6 && f.inside(p[i]!, p[i + 1]!, 1e-6))) outside++;
  }
  for (const t of triangles(s)) {
    const n = normal(t);
    tris++;
    area += Math.hypot(...n) / 2;
    if (n[2] > 1e-12) up++;
    else if (n[2] < -1e-12) down++;
    T.push(t);
  }
  // 표본 점(x, y) — 경계에서 0.15 넘게 안쪽인 것만, 덮는 삼각형 수(평면 z = 0으로 내려 봄)
  for (let i = 0; i < 28; i++)
    for (let j = 0; j < 16; j++) {
      const x = (i + 0.37) * 0.25;
      const y = (j + 0.61) * 0.25;
      if (!f.inside(x, y, -0.15)) continue;
      let hit = 0;
      for (const [[ax, ay], [bx, by], [cx, cy]] of T) {
        const d = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
        if (Math.abs(d) < 1e-15) continue;
        const l1 = ((bx - x) * (cy - y) - (cx - x) * (by - y)) / d;
        const l2 = ((cx - x) * (ay - y) - (ax - x) * (cy - y)) / d;
        if (l1 >= 0 && l2 >= 0 && 1 - l1 - l2 >= 0) hit++;
      }
      if (hit === 0) holes++;
      else if (hit > 1) double++;
    }
  const t = (s.meta as unknown as StepMeta).faceTables?.[0];
  const ta = t?.area?.[0];
  return {
    tris,
    area: near(area, f.area),
    table: ta === undefined || Number.isNaN(ta) ? null : near(ta, f.area),
    kind: t ? FACE_KINDS[t.kinds[0]!]! : '',
    outside,
    holes,
    double,
    flipped: Math.min(up, down),
    warnings: s.warnings ?? [],
  };
}

/** 면 하나(곧은 모서리 고리)를 surf가 만든 곡면 위에 */
const scene = (surf: (w: StepText) => number, f: Region): Scene3d =>
  stepToScene(
    oneFace((w) => {
      const sid = surf(w);
      const pts = f.pts;
      const vs = pts.map((p) => w.vertex(p));
      const oes = pts.map((p, i) => w.oe(w.edge(vs[i]!, vs[(i + 1) % pts.length]!, w.line(p, pts[(i + 1) % pts.length]!)), true));
      return w.face([w.bound(w.loop(oes))], sid, true);
    }),
  );

/** 면 고리 영역대로 덮음: 넓이·면 표 넓이가 참 넓이의 2% 안 · 밖 정점 0 · 구멍·겹침·뒤집힘 0 · 경고 0. 면 종류는 B-스플라인 그대로 */
const COVERED = { area: 'ok', table: 'ok', kind: 'bspline', outside: 0, holes: 0, double: 0, flipped: 0, warnings: [] };

describe('조절점이 한 평면 위인 B-스플라인 곡면 위 면 — 경계 고리 영역만 그림(426차)', () => {
  it.each(FLAT)('$what', (c) => {
    const { tris, ...l } = look(
      scene((w) => bsurf(w, c.s), c.f),
      c.f,
    );
    expect(tris).toBeGreaterThan(0);
    expect(l).toEqual(COVERED);
  });
});

/** 비틀린 쌍일차 곡면 점 */
const twisted = (u: number, v: number): P => [u * (6 - 4 * v), 4 * v, u * v];
/** 등매개 사각 u 0.25~0.5 × v 0.25~0.75 의 넓이 — |Su × Sv| = |(−4v, −6u, 24 − 16v)|를 가운데 점 규칙 200 × 200으로 */
function twistedArea(): number {
  const N = 200;
  const du = 0.25 / N;
  const dv = 0.5 / N;
  let a = 0;
  for (let i = 0; i < N; i++)
    for (let j = 0; j < N; j++) {
      const u = 0.25 + (i + 0.5) * du;
      const v = 0.25 + (j + 0.5) * dv;
      a += Math.hypot(-4 * v, -6 * u, 24 - 16 * v) * du * dv;
    }
  return a;
}

describe('대조 — 평면 길 그대로·평면 아닌 곡면은 매개변수 길 그대로(426차)', () => {
  it('같은 사각을 PLANE 위에', () => {
    const f = rect(1, 1, 2, 3);
    const { tris, ...l } = look(
      scene((w) => w.plane([0, 0, 0]), f),
      f,
    );
    expect(tris).toBeGreaterThan(0);
    expect(l).toEqual({ ...COVERED, kind: 'plane' });
  });
  it('조절점이 평면 밖인 쌍일차 곡면 위 등매개 사각(모서리가 곡면 위 곧은 선) — 넓이 = 곡면 넓이 적분 · 면 표 넓이 비움', () => {
    // 등매개 선은 쌍일차 곡면 위 곧은 선이라 곧은 모서리 고리가 곡면 위에 놓인다. 영역 판정은 쓰지 않는다(평면 z = 0 밖)
    const f: Region = { area: twistedArea(), pts: [twisted(0.25, 0.25), twisted(0.5, 0.25), twisted(0.5, 0.75), twisted(0.25, 0.75)], inside: () => true };
    const { tris, area, table, kind, flipped, warnings } = look(
      scene((w) => bsurf(w, TWISTED), f),
      f,
    );
    expect(tris).toBeGreaterThan(0);
    expect({ area, table, kind, flipped, warnings }).toEqual({ area: 'ok', table: null, kind: 'bspline', flipped: 0, warnings: [] });
  });
});
