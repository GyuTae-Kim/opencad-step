/**
 * 423차: 축(z)에 수직인 직선, 또는 축에 수직인 평면(z = 0) 위 곡선을 돌린 SURFACE_OF_REVOLUTION — 곡면이 평면 z = 0 조각(원판·고리) — 위 면.
 * 넓이·면 표 넓이·상자 밖 정점·구멍·겹침·뒤집힌 삼각형을 센다(422차 틀).
 * 전(고치기 전 코드로 이 시험을 돌려 봄 — 21개 중 16 실패, 21.6초): 회전 곡면 위 면 16개 모두 면 표 넓이가 비어(null) 화면이 삼각형 넓이를
 * 측정값으로 보였고, 그 가운데 10개는 그림도 틀렸다 — 곧은 경계(현·사각 변)가 있는 면이 면 밖(상자 밖 정점 91~131842개)까지 그려 넓이 2.25 →
 * 2.504~3.1, 활꼴 7.135 → 2.56·65.868·449.152, 반원 고리 33.0 → 35.971·207.043(뒤집힌 삼각형 7~154633개, 축에 수직인 평면 위 반원을 돌린
 * 곡면은 한 면에 3~13초). 고리 넷과 곧은 선·B-스플라인을 돌린 반원 고리는 그림이 맞았다. 까닭(코드 읽기): 이 매개변수화(회전각·곡선
 * 매개변수)는 평면에서 굽어 곧은 경계 모서리가 매개변수 공간에서 굽은 곡선인데, 곧은 모서리는 두 끝점만 두고 다듬기가 그 현 위에 넣은 점이
 * 3D로 면 밖에 놓였다.
 * 후: 면은 곡면의 부분이고 영역은 경계 고리가 정하므로(ISO 10303-42 face_surface) 422차 돌출 곡면처럼 경계 고리로 구한 평면으로 삼각화 —
 * 넓이·면 표 넓이가 참 넓이의 2% 안 · 밖 정점 0 · 뒤집힘 0. 면 종류는 회전 곡면 그대로. 대조(그때도 통과): 같은 면을 PLANE 위에 · 평면 밖
 * 직선을 돌린 곡면(원뿔 꼴)은 그대로. 함수 단위·작은 합성 입력(열린 껍질 면 하나) — 로컬 2초 안.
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

/** 곡선을 z축(원점) 둘레로 돌린 곡면 */
const rev = (w: StepText, curve: number): number =>
  w.add('SURFACE_OF_REVOLUTION', `'',#${curve},#${w.add('AXIS1_PLACEMENT', `'',#${w.pt([0, 0, 0])},#${w.dir([0, 0, 1])}`)}`);
const polyline = (w: StepText, pts: P[]): number => w.add('POLYLINE', `'',(${pts.map((p) => `#${w.pt(p)}`).join(',')})`);
/** 열린 B-스플라인(매듭 0·1, 끝 겹수 = 차수 + 1) */
const spline = (w: StepText, pts: P[]): number => {
  const k = pts.length;
  return w.add('B_SPLINE_CURVE_WITH_KNOTS', `'',${k - 1},(${pts.map((p) => `#${w.pt(p)}`).join(',')}),.UNSPECIFIED.,.F.,.F.,(${k},${k}),(0.,1.),.UNSPECIFIED.`);
};

/**
 * 평면 z = 0 조각인 회전 곡면 — 쓸린 곡선은 모두 축에서 반지름 2 → 5로 바깥으로 가서 곡면 법선이 −z라, 면 same_sense를 거짓으로 해
 * 면 법선을 +z(아래 면 고리 차례)에 맞춘다
 */
const SWEEPS: { what: string; curve: (w: StepText) => number }[] = [
  // 곧은 선(2,0,0) 방향 (1,0,0) — 정의역 무한, 축을 지남
  { what: 'LINE ⊥ 축', curve: (w) => w.line([2, 0, 0], [5, 0, 0]) },
  // 곧지만 매개변수가 고르지 않은 2차 B-스플라인 (2,0,0)·(3,0,0)·(5,0,0)
  { what: '2차 B-스플라인 ⊥ 축', curve: (w) => spline(w, [[2, 0, 0], [3, 0, 0], [5, 0, 0]]) },
  // 축에 수직인 평면 위 꺾은선 (2,0,0)·(3,−1,0)·(5,0,0)
  { what: 'POLYLINE z = 0', curve: (w) => polyline(w, [[2, 0, 0], [3, -1, 0], [5, 0, 0]]) },
  // 축에 수직인 평면 위 반원 — 중심 (3.5,0,0) r 1.5를 매개변수 π~2π로 자름(끝 둘에서 곡선이 회전 방향과 접해 매개변수화가 접힘)
  {
    what: '반원호 z = 0',
    curve: (w) => w.add('TRIMMED_CURVE', `'',#${w.circle([3.5, 0, 0], 1.5)},(PARAMETER_VALUE(${Math.PI})),(PARAMETER_VALUE(${2 * Math.PI})),.T.,.PARAMETER.`),
  },
];

/** 평면 z = 0 위 면 — 바깥 고리는 +z에서 볼 때 반시계 */
interface Region {
  what: string;
  /** 참 넓이(mm²) */
  area: number;
  /** 점(x, y)이 면 영역 안인지(허용 e — 음수면 경계에서 안으로 그만큼 떨어진 곳만) */
  inside: (x: number, y: number, e: number) => boolean;
  build: (w: StepText, surf: number, same: boolean) => number;
}

const ring = (w: StepText, outer: [P, number, P], inner: [P, number, P], surf: number, same: boolean): number => {
  const o = w.vertex(outer[2]);
  const i = w.vertex(inner[2]);
  const ob = w.bound(w.loop([w.oe(w.edge(o, o, w.circle(outer[0], outer[1])), true)]), true);
  return w.face([ob, w.bound(w.loop([w.oe(w.edge(i, i, w.circle(inner[0], inner[1])), false)]), false)], surf, same);
};

const FACES: Region[] = [
  {
    what: '고리 r 2~5',
    area: 21 * Math.PI,
    inside: (x, y, e) => Math.hypot(x, y) >= 2 - e && Math.hypot(x, y) <= 5 + e,
    build: (w, s, same) => ring(w, [[0, 0, 0], 5, [5, 0, 0]], [[0, 0, 0], 2, [2, 0, 0]], s, same),
  },
  {
    what: '반원 고리 r 2~5',
    area: (21 * Math.PI) / 2,
    inside: (x, y, e) => y >= -e && Math.hypot(x, y) >= 2 - e && Math.hypot(x, y) <= 5 + e,
    build: (w, s, same) => {
      const pts: P[] = [
        [5, 0, 0],
        [-5, 0, 0],
        [-2, 0, 0],
        [2, 0, 0],
      ];
      const [a, b, c, d] = pts.map((p) => w.vertex(p));
      const oes = [
        w.oe(w.edge(a!, b!, w.circle([0, 0, 0], 5)), true),
        w.oe(w.edge(b!, c!, w.line(pts[1]!, pts[2]!)), true),
        w.oe(w.edge(d!, c!, w.circle([0, 0, 0], 2)), false),
        w.oe(w.edge(d!, a!, w.line(pts[3]!, pts[0]!)), true),
      ];
      return w.face([w.bound(w.loop(oes))], s, same);
    },
  },
  {
    what: '활꼴',
    area: (25 * Math.PI) / 4 - 12.5,
    inside: (x, y, e) => Math.hypot(x, y) <= 5 + e && x + y >= 5 - e * Math.SQRT2,
    build: (w, s, same) => {
      const a = w.vertex([5, 0, 0]);
      const b = w.vertex([0, 5, 0]);
      const oes = [w.oe(w.edge(a, b, w.circle([0, 0, 0], 5)), true), w.oe(w.edge(b, a, w.line([0, 5, 0], [5, 0, 0])), true)];
      return w.face([w.bound(w.loop(oes))], s, same);
    },
  },
  {
    what: '사각',
    area: 2.25,
    inside: (x, y, e) => x >= 2 - e && x <= 3.5 + e && y >= 1 - e && y <= 2.5 + e,
    build: (w, s, same) => {
      const pts: P[] = [
        [2, 1, 0],
        [3.5, 1, 0],
        [3.5, 2.5, 0],
        [2, 2.5, 0],
      ];
      const vs = pts.map((p) => w.vertex(p));
      const oes = pts.map((p, i) => w.oe(w.edge(vs[i]!, vs[(i + 1) % 4]!, w.line(p, pts[(i + 1) % 4]!)), true));
      return w.face([w.bound(w.loop(oes))], s, same);
    },
  },
];

/** 회전 곡면 넷 × 면 넷 — 고리 r 2~5(원 둘) · 반원 고리(원호 둘·지름 위 곧은 선 둘) · 활꼴(사분원호 r 5와 곧은 현) · 사각 (2,1)~(3.5,2.5)(곧은 모서리만) */
const FLAT = SWEEPS.flatMap((s) => FACES.map((f) => ({ what: `${s.what} · ${f.what}`, s, f })));
/** 대조 — 같은 면을 PLANE z = 0 위에(법선 +z라 same_sense 참) */
const PLANES = FACES.map((f) => ({ what: `PLANE · ${f.what}`, f }));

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

/** 넓이 합이 참 넓이의 2% 안이면 'ok'(원호 모서리는 현으로 그리므로) — 아니면 그 값 */
const near = (v: number | null, want: number): number | null | 'ok' => (v !== null && Math.abs(v - want) <= 0.02 * want ? 'ok' : v === null ? null : r3(v));

function table(s: Scene3d): { table: number | null; kind: string } {
  const t = (s.meta as unknown as StepMeta).faceTables?.[0];
  const ta = t?.area?.[0];
  return { table: ta === undefined || Number.isNaN(ta) ? null : ta, kind: t ? FACE_KINDS[t.kinds[0]!]! : '' };
}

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
  for (let i = 0; i < 40; i++)
    for (let j = 0; j < 40; j++) {
      const x = -5 + (i + 0.37) * 0.25;
      const y = -5 + (j + 0.61) * 0.25;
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
  const { table: ta, kind } = table(s);
  return { tris, area: near(area, f.area), table: near(ta, f.area), kind, outside, holes, double, flipped: Math.min(up, down), warnings: s.warnings ?? [] };
}

/** 면 고리 영역대로 덮음: 넓이·면 표 넓이가 참 넓이의 2% 안 · 밖 정점 0 · 구멍·겹침·뒤집힘 0 · 경고 0 */
const COVERED = { area: 'ok', table: 'ok', outside: 0, holes: 0, double: 0, flipped: 0, warnings: [] };

describe('평면 조각인 회전 곡면 위 면 — 경계 고리 영역만 그림(423차)', () => {
  it.each(FLAT)('$what', ({ s, f }) => {
    const { tris, ...l } = look(stepToScene(oneFace((w) => f.build(w, rev(w, s.curve(w)), false))), f);
    expect(tris).toBeGreaterThan(0);
    expect(l).toEqual({ ...COVERED, kind: 'revolution' });
  });
});

describe('대조 — 평면 길로 옮기지 않는 면(423차)', () => {
  it.each(PLANES)('$what', ({ f }) => {
    const { tris, ...l } = look(stepToScene(oneFace((w) => f.build(w, w.plane([0, 0, 0]), true))), f);
    expect(tris).toBeGreaterThan(0);
    expect(l).toEqual({ ...COVERED, kind: 'plane' });
  });

  it('평면 밖 직선 (2,0,0)→(5,0,3)을 돌린 곡면(원뿔 꼴) 위 온 띠 — 회전 곡면 길 그대로', () => {
    const s = stepToScene(oneFace((w) => ring(w, [[0, 0, 3], 5, [5, 0, 3]], [[0, 0, 0], 2, [2, 0, 0]], rev(w, w.line([2, 0, 0], [5, 0, 3])), false)));
    let area = 0;
    for (const t of triangles(s)) area += Math.hypot(...normal(t)) / 2;
    const want = Math.PI * 7 * 3 * Math.SQRT2;
    const { table: ta, kind } = table(s);
    // 면 표 넓이는 그때처럼 비움(평면 아닌 회전 곡면 길 — 화면이 삼각형 넓이를 씀)
    expect({ area: near(area, want), table: near(ta, want), kind, warnings: s.warnings ?? [] }).toEqual({ area: 'ok', table: null, kind: 'revolution', warnings: [] });
  });
});
