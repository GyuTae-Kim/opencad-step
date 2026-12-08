/**
 * 427차: 424차 꺾임 목록(`Surface.foldsU`)이 닿지 않던 두 꼴 — 2차 이상 B-스플라인의 겹친 매듭(겹수 ≥ 차수 — 그 매듭에서 C0)과 이은 곡선
 * (COMPOSITE_CURVE) 토막 이음매 — 을 민 SURFACE_OF_LINEAR_EXTRUSION 위 면. 곧은 경계 변이 꺾임을 가로지를 때 넓이·상자 밖 정점·구멍·겹침·
 * 뒤집힌 삼각형을 센다(424차 틀). 꺾은선 끝 토막이 평면 밖이라 422차 평면 길을 타지 않는다.
 * 전(고치기 전 코드로 이 시험을 돌려 봄 — 17개 중 9 실패): 곧은 변이 꺾임 x = 2를 가로지르는 면 다섯이 모두 면 밖까지 그렸다 — 사각 넓이
 * 3.75 → 4.204(상자 밖 정점 62·뒤집힌 삼각형 5 — 2차 겹수 2·3차 겹수 3·이은 곡선 모두 같음) · 마름모 3 → 3.312(41·4 — 2차·이은 곡선).
 * 꺾임 목록 넷이 비었다(424차 목록은 꺾은선·1차 B-스플라인만 봄).
 * 후: 꺾임 목록에 겹수 ≥ 차수인 안쪽 매듭·이음매를 넣어 424차 길(고리를 매개변수 공간으로 옮길 때 가로지르는 점을 넣음)을 탄다 — 넓이 2% 안 ·
 * 밖 정점 0 · 뒤집힘 0.
 * 대조(그때도 통과 — 8개): 424차 꺾은선 길 · 꺾임을 가로지르지 않는 한 띠 위 사각 둘 · 겹수가 차수보다 작은(매끈한) 매듭·한 토막 이은 곡선은
 * 꺾임 목록이 비고, 424차 꺾은선·1차 B-스플라인 목록은 그대로. 함수 단위·작은 합성 입력(열린 껍질 면 하나) — 로컬 2초 안.
 */
import type { Scene3d } from 'opencad-viewer3d/types';
import { describe, expect, it } from 'vitest';
import { BSplineCurve, type Curve, CompositeCurve, PolylineCurve, TrimmedCurve } from '../../src/curves';
import { expandKnots, NurbsCurve } from '../../src/nurbs';
import { FACE_KINDS, type StepMeta, stepToScene } from '../../src/scene';
import { ExtrusionSurface } from '../../src/surfaces';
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

const lerp = (a: P, b: P, s: number): P => [a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s, a[2] + (b[2] - a[2]) * s];

/**
 * 꺾은선과 같은 모양의 p차 B-스플라인 — 토막마다 곧은 베지에(조절점을 토막 위에 고르게), 안쪽 매듭 겹수 p(그 매듭에서 C0), 매듭 0, 1, …
 */
function chain(pts: P[], p: number): { ctrl: P[]; mults: number[]; knots: number[] } {
  const ctrl: P[] = [pts[0]!];
  for (let i = 0; i + 1 < pts.length; i++) for (let j = 1; j <= p; j++) ctrl.push(lerp(pts[i]!, pts[i + 1]!, j / p));
  const mults = pts.map((_, i) => (i === 0 || i === pts.length - 1 ? p + 1 : p));
  return { ctrl, mults, knots: pts.map((_, i) => i) };
}

const splineStep = (w: StepText, p: number, s: { ctrl: P[]; mults: number[]; knots: number[] }): number =>
  w.add(
    'B_SPLINE_CURVE_WITH_KNOTS',
    `'',${p},(${s.ctrl.map((q) => `#${w.pt(q)}`).join(',')}),.UNSPECIFIED.,.F.,.F.,(${s.mults.join(',')}),(${s.knots.map((k) => `${k}.`).join(',')}),.UNSPECIFIED.`,
  );
const polyline = (w: StepText, pts: P[]): number => w.add('POLYLINE', `'',(${pts.map((p) => `#${w.pt(p)}`).join(',')})`);
/** 꺾은선 토막마다 두 점 POLYLINE을 COMPOSITE_CURVE_SEGMENT로 이은 곡선 */
const composite = (w: StepText, pts: P[]): number => {
  const segs: number[] = [];
  for (let i = 0; i + 1 < pts.length; i++) segs.push(w.add('COMPOSITE_CURVE_SEGMENT', `.CONTINUOUS.,.T.,#${polyline(w, [pts[i]!, pts[i + 1]!])}`));
  return w.add('COMPOSITE_CURVE', `'',(${segs.map((s) => `#${s}`).join(',')}),.F.`);
};
/** 곡선을 (0,1,0)으로 민 돌출 곡면 */
const extr = (w: StepText, curve: number): number => w.add('SURFACE_OF_LINEAR_EXTRUSION', `'',#${curve},#${w.add('VECTOR', `'',#${w.dir([0, 1, 0])},1.`)}`);

/** 꺾임 하나 x = 2((0,0,0)→(2,1,0) 비스듬한 토막 → (5,1,0)), 끝 토막은 평면 z = 0 밖 — 곡면의 x 0~5는 평면 z = 0(424차 BENT) */
const BENT: P[] = [
  [0, 0, 0],
  [2, 1, 0],
  [5, 1, 0],
  [5, 1, 3],
];

/** 평면 z = 0 위 다각형 면(곧은 모서리만) — 꼭짓점은 +z에서 볼 때 반시계(곡면 법선 +z라 same_sense 참) */
interface Region {
  what: string;
  /** 참 넓이(mm²) */
  area: number;
  pts: P[];
  /** 점(x, y)이 면 영역 안인지(허용 e — 음수면 경계에서 안으로 그만큼 떨어진 곳만) */
  inside: (x: number, y: number, e: number) => boolean;
}

const rect = (what: string, x0: number, y0: number, x1: number, y1: number): Region => ({
  what,
  area: (x1 - x0) * (y1 - y0),
  pts: [
    [x0, y0, 0],
    [x1, y0, 0],
    [x1, y1, 0],
    [x0, y1, 0],
  ],
  inside: (x, y, e) => x >= x0 - e && x <= x1 + e && y >= y0 - e && y <= y1 + e,
});

/** 426차 셈의 사각(꺾임 x = 2를 가로지름) */
const CROSS = rect('사각 (1.5,1)~(4,2.5)', 1.5, 1, 4, 2.5);
/** 마름모 — 가운데 (2.5, 2), 반 대각선 1.5·1 — 비스듬한 변 둘이 꺾임 x = 2를 가로지름(424차와 같음) */
const DIAMOND: Region = {
  what: '마름모(비스듬한 변 둘이 꺾임을 가로지름)',
  area: 3,
  pts: [
    [2.5, 1, 0],
    [4, 2, 0],
    [2.5, 3, 0],
    [1, 2, 0],
  ],
  inside: (x, y, e) => Math.abs(x - 2.5) / 1.5 + Math.abs(y - 2) <= 1 + e * 1.21,
};

interface Case {
  what: string;
  curve: (w: StepText) => number;
  f: Region;
}

/** 곧은 변이 꺾임을 가로지르는 면 */
const SEAMS: Case[] = [
  { what: '2차 B-스플라인 안쪽 매듭 겹수 2 · 사각', curve: (w) => splineStep(w, 2, chain(BENT, 2)), f: CROSS },
  { what: '2차 B-스플라인 안쪽 매듭 겹수 2 · 마름모', curve: (w) => splineStep(w, 2, chain(BENT, 2)), f: DIAMOND },
  { what: '3차 B-스플라인 안쪽 매듭 겹수 3 · 사각', curve: (w) => splineStep(w, 3, chain(BENT, 3)), f: CROSS },
  { what: '이은 곡선(두 점 꺾은선 토막 셋) 이음매 · 사각', curve: (w) => composite(w, BENT), f: CROSS },
  { what: '이은 곡선(두 점 꺾은선 토막 셋) 이음매 · 마름모', curve: (w) => composite(w, BENT), f: DIAMOND },
];

/** 대조 — 424차 길(꺾은선)·꺾임을 가로지르지 않는 한 띠 위 사각 */
const SCENE_CONTROLS: Case[] = [
  { what: 'POLYLINE 꺾임 하나 · 사각(424차 길)', curve: (w) => polyline(w, BENT), f: CROSS },
  {
    what: '2차 B-스플라인 겹수 2 · 한 띠 위 사각',
    curve: (w) => splineStep(w, 2, chain(BENT, 2)),
    f: rect('사각 (2.5,1.5)~(4.5,2.5)', 2.5, 1.5, 4.5, 2.5),
  },
  { what: '이은 곡선 · 한 띠 위 사각', curve: (w) => composite(w, BENT), f: rect('사각 (2.5,1.5)~(4.5,2.5)', 2.5, 1.5, 4.5, 2.5) },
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

/** 넓이 합이 참 넓이의 2% 안이면 'ok' — 아니면 그 값 */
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

/** 면 하나를 그 곡면 위에 */
const scene = (c: Case): Scene3d =>
  stepToScene(
    oneFace((w) => {
      const surf = extr(w, c.curve(w));
      const pts = c.f.pts;
      const vs = pts.map((p) => w.vertex(p));
      const oes = pts.map((p, i) => w.oe(w.edge(vs[i]!, vs[(i + 1) % pts.length]!, w.line(p, pts[(i + 1) % pts.length]!)), true));
      return w.face([w.bound(w.loop(oes))], surf, true);
    }),
  );

/**
 * 면 고리 영역대로 덮음: 넓이가 참 넓이의 2% 안 · 밖 정점 0 · 구멍·겹침·뒤집힘 0 · 경고 0. 면 표 넓이는 비움(평면 아닌 돌출 곡면 길 —
 * 화면이 삼각형 넓이를 씀, 424차와 같음). 면 종류는 돌출 그대로
 */
const COVERED = { area: 'ok', table: null, kind: 'extrusion', outside: 0, holes: 0, double: 0, flipped: 0, warnings: [] };

/** 곡선 객체를 바로 만든다(geometry.ts가 읽은 꼴과 같음 — 이은 곡선 토막은 [0, 1]로 자른 곡선) */
const nurbs = (p: number, s: { ctrl: P[]; mults: number[]; knots: number[] }): Curve =>
  new BSplineCurve(new NurbsCurve(p, expandKnots(s.mults, s.knots, p, s.ctrl.length), s.ctrl, null));
const joined = (pieces: P[][]): Curve => new CompositeCurve(pieces.map((q) => new TrimmedCurve(new PolylineCurve(q), 0, 1)));

/** 2차 매끈한 B-스플라인(안쪽 매듭 1·2 겹수 1) — 조절점 넷째부터 평면 밖 */
const SMOOTH2 = { ctrl: [[0, 0, 0], [1, 0.5, 0], [2, 1, 0], [3.5, 1, 0], [5, 1, 2]] as P[], mults: [3, 1, 1, 3], knots: [0, 1, 2, 3] };
/** 3차 B-스플라인 안쪽 매듭 겹수 2(C1 — 꺾이지 않음) */
const C1CUBIC = { ctrl: [[0, 0, 0], [1, 0.5, 0], [2, 1, 0], [3, 1, 0], [4, 1, 0], [5, 1, 1], [5, 1, 2]] as P[], mults: [4, 2, 1, 4], knots: [0, 1, 2, 3] };
/** 2차 B-스플라인 안쪽 매듭 1(겹수 2 — 꺾임)·2(겹수 1 — 매끈) */
const MIXED2 = { ctrl: [[0, 0, 0], [1, 0.5, 0], [2, 1, 0], [3.5, 1, 0], [5, 1, 1], [5, 1, 3]] as P[], mults: [3, 2, 1, 3], knots: [0, 1, 2, 3] };

interface FoldCase {
  what: string;
  curve: () => Curve;
  folds: number[];
}

/** 곡선 → 돌출 곡면의 꺾임 목록 */
const FOLD_LISTS: FoldCase[] = [
  { what: '2차 B-스플라인 안쪽 매듭 겹수 2', curve: () => nurbs(2, chain(BENT, 2)), folds: [1, 2] },
  { what: '3차 B-스플라인 안쪽 매듭 겹수 3', curve: () => nurbs(3, chain(BENT, 3)), folds: [1, 2] },
  { what: '2차 B-스플라인 겹수 2와 1이 섞임 — 겹수 2만', curve: () => nurbs(2, MIXED2), folds: [1] },
  { what: '이은 곡선 토막 셋 — 이음매 둘', curve: () => joined([BENT.slice(0, 2), BENT.slice(1, 3), BENT.slice(2, 4)]), folds: [1, 2] },
];

/** 대조 — 꺾임 목록이 비거나 424차 그대로 */
const FOLD_CONTROLS: FoldCase[] = [
  { what: '2차 B-스플라인 안쪽 매듭 겹수 1(매끈)', curve: () => nurbs(2, SMOOTH2), folds: [] },
  { what: '3차 B-스플라인 안쪽 매듭 겹수 2(C1)', curve: () => nurbs(3, C1CUBIC), folds: [] },
  { what: '이은 곡선 한 토막', curve: () => joined([[BENT[0]!, BENT[1]!]]), folds: [] },
  { what: '1차 B-스플라인(424차 그대로)', curve: () => nurbs(1, chain(BENT, 1)), folds: [1, 2] },
  { what: 'POLYLINE(424차 그대로)', curve: () => new PolylineCurve(BENT), folds: [1, 2] },
];

describe('겹친 매듭·이은 곡선 이음매를 민 돌출 곡면 위 면 — 곧은 변이 꺾임을 가로질러도 경계 고리 영역만 그림(427차)', () => {
  it.each(SEAMS)('$what', (c) => {
    const { tris, ...l } = look(scene(c), c.f);
    expect(tris).toBeGreaterThan(0);
    expect(l).toEqual(COVERED);
  });
});

describe('대조 — 424차 길·꺾임을 가로지르지 않는 면(427차)', () => {
  it.each(SCENE_CONTROLS)('$what', (c) => {
    const { tris, ...l } = look(scene(c), c.f);
    expect(tris).toBeGreaterThan(0);
    expect(l).toEqual(COVERED);
  });
});

describe('돌출 곡면의 꺾임 목록 — 겹수 ≥ 차수인 안쪽 매듭·이은 곡선 이음매(427차)', () => {
  it.each(FOLD_LISTS)('$what', (c) => {
    expect(new ExtrusionSurface(c.curve(), [0, 1, 0]).foldsU).toEqual(c.folds);
  });
});

describe('대조 — 매끈한 매듭·한 토막은 꺾임 목록이 빔(427차)', () => {
  it.each(FOLD_CONTROLS)('$what', (c) => {
    expect(new ExtrusionSurface(c.curve(), [0, 1, 0]).foldsU).toEqual(c.folds);
  });
});
