/**
 * 428차: 꺾은선(꺾임 하나 — 원기둥 띠 r 2 z 0~1 → 원뿔 띠 r 2~3 z 1~2)을 z축으로 돌린 SURFACE_OF_REVOLUTION 위 4분의 1 면(바닥 원호·위 원호·
 * 자오선 꺾은선 둘). 참 넓이 π + 5π√2/4 = 8.695. 쓸린 곡선이 POLYLINE·1차 B-스플라인·2차 B-스플라인 겹수 2(C0)·이은 곡선이어도 같은 모양.
 * 까닭 둘(시험으로 셈): ① 면 배율(faceMetric)의 5×5 표본 가운데 v = 1이 꼭 꺾임 위라 법선 차분이 꺾임의 45° 뜀을 곡률로 읽어 v 배율이 길쭉함
 * 상한(1:50)까지 터졌다 → 가는 가로 삼각형(Schwarz 등롱 꼴)으로 넓이가 늘었다. ② 꺾임 선이 그물의 선이 아니라 다듬기가 꺾임을 걸친 모서리를
 * 가운데에서 나눠 현 높이까지 쫓았고, 꺾임 위 정점(법선이 한쪽 토막 것)에서 맞은편으로 가는 모서리도 늘 나눴다 → 꺾임이 표본 밖이어도 삼각형
 * 수만·기운 삼각형 수천.
 * 후: 회전 곡면 꺾임 목록(foldsV)으로 표본은 꺾임을 비켜 재고, 걸친 모서리는 꺾임 선 위에서 나누며 꺾임 위 정점은 맞은편 쪽 법선으로 견준다 —
 * 넓이 2% 안 · 곡면 법선에서 30° 넘게 기운 삼각형 0 · 삼각형 수 상한 안. 대조(곧은 원기둥·꺾임 없는 곡선의 빈 꺾임 목록)는 그대로.
 * 함수 단위·작은 합성 입력(열린 껍질 면 하나) — 로컬 2초 안.
 */
import type { Scene3d } from 'opencad-viewer3d/types';
import { describe, expect, it } from 'vitest';
import { BSplineCurve, CompositeCurve, type Curve, PolylineCurve, TrimmedCurve } from '../../src/curves';
import { expandKnots, NurbsCurve } from '../../src/nurbs';
import { FACE_KINDS, type StepMeta, stepToScene } from '../../src/scene';
import { RevolutionSurface } from '../../src/surfaces';
import { faceMetric, type Polygon } from '../../src/tessellate';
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

/** 꺾은선과 같은 모양의 p차 B-스플라인 — 토막마다 곧은 베지에, 안쪽 매듭 겹수 p(그 매듭에서 C0), 매듭 0, 1, … (427차와 같음) */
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
/** 곡선을 z축으로 돌린 곡면 */
const revolve = (w: StepText, curve: number): number =>
  w.add('SURFACE_OF_REVOLUTION', `'',#${curve},#${w.add('AXIS1_PLACEMENT', `'',#${w.pt([0, 0, 0])},#${w.dir([0, 0, 1])}`)}`);

/** 자오선(평면 y = 0, z가 늘어남): 원기둥 r 2 z 0~1 → 꺾임 → 원뿔 r 2~3 z 1~2. 곡선 매개변수 0~2 — 꺾임 1이 면 배율 표본 한가운데 */
const KINK: P[] = [
  [2, 0, 0],
  [2, 0, 1],
  [3, 0, 2],
];
/** 같은 모양에 공선 점 하나 더(매개변수 0~3, 꺾임 2) — 꺾임이 면 배율 표본 밖이라 까닭 ①을 타지 않음 */
const KINK_OFF: P[] = [
  [2, 0, 0],
  [2, 0, 0.5],
  [2, 0, 1],
  [3, 0, 2],
];
/** 곧은 원기둥 r 2 z 0~2 */
const STRAIGHT: P[] = [
  [2, 0, 0],
  [2, 0, 2],
];

/** 자오선 토막마다 원뿔대 옆넓이의 4분의 1 */
const trueArea = (m: P[]): number => {
  let a = 0;
  for (let i = 0; i + 1 < m.length; i++) a += (Math.PI * (m[i]![0] + m[i + 1]![0]) * Math.hypot(m[i + 1]![0] - m[i]![0], m[i + 1]![2] - m[i]![2])) / 4;
  return a;
};

interface Case {
  what: string;
  m: P[];
  curve: (w: StepText, m: P[]) => number;
}

/** 꺾임이 있는 자오선을 돌린 면 */
const KINKED: Case[] = [
  { what: 'POLYLINE · 꺾임이 면 배율 표본 위', m: KINK, curve: polyline },
  { what: '1차 B-스플라인 · 꺾임이 면 배율 표본 위', m: KINK, curve: (w, m) => splineStep(w, 1, chain(m, 1)) },
  { what: '2차 B-스플라인 겹수 2 · 꺾임이 면 배율 표본 위', m: KINK, curve: (w, m) => splineStep(w, 2, chain(m, 2)) },
  { what: '이은 곡선(두 점 꺾은선 토막 둘) · 꺾임이 면 배율 표본 위', m: KINK, curve: composite },
  { what: 'POLYLINE · 꺾임이 면 배율 표본 밖(공선 점 하나 더)', m: KINK_OFF, curve: polyline },
];

/** 대조 — 꺾임 없는 곡선 */
const SCENE_CONTROLS: Case[] = [{ what: 'POLYLINE 두 점 · 곧은 원기둥', m: STRAIGHT, curve: polyline }];

/** 자오선 점을 z축으로 90° 돌린 점 */
const quarter = (p: P): P => [0, p[0], p[2]];

/** 4분의 1 면: 바닥 원호(0 → 90°) · 90° 자오선(위로) · 위 원호(90° → 0) · 0° 자오선(아래로). 곡면 법선(∂u × ∂v)이 바깥이라 same_sense 참 */
const scene = (c: Case): Scene3d =>
  stepToScene(
    oneFace((w) => {
      const m = c.m;
      const f = m[0]!;
      const l = m[m.length - 1]!;
      const surf = revolve(w, c.curve(w, m));
      const vA = w.vertex(f);
      const vB = w.vertex(quarter(f));
      const vC = w.vertex(quarter(l));
      const vD = w.vertex(l);
      const oes = [
        w.oe(w.edge(vA, vB, w.circle([0, 0, f[2]], f[0])), true),
        w.oe(w.edge(vB, vC, polyline(w, m.map(quarter))), true),
        w.oe(w.edge(vD, vC, w.circle([0, 0, l[2]], l[0])), false),
        w.oe(w.edge(vA, vD, polyline(w, m)), false),
      ];
      return w.face([w.bound(w.loop(oes))], surf, true);
    }),
  );

const r3 = (v: number): number => Math.round(v * 1000) / 1000;

/** 넓이가 참 넓이의 2% 안이면 'ok' — 아니면 그 값 */
const near = (v: number | null, want: number): number | null | 'ok' => (v !== null && Math.abs(v - want) <= 0.02 * want ? 'ok' : v === null ? null : r3(v));

/** 삼각형 수·넓이 합·곡면 법선(삼각형 무게중심 높이의 자오선 토막)에서 30° 넘게 기운 삼각형 수·면 표 넓이·면 종류·경고 */
function look(s: Scene3d, m: P[]) {
  let tris = 0;
  let area = 0;
  let tilted = 0;
  for (const mesh of s.meshes) {
    const p = mesh.positions;
    const I = mesh.indices;
    if (!p || !I) continue;
    const at = (i: number): P => [p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!];
    for (let k = 0; k + 2 < I.length; k += 3) {
      const a = at(I[k]!);
      const b = at(I[k + 1]!);
      const c = at(I[k + 2]!);
      const e: P = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const g: P = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const n: P = [e[1] * g[2] - e[2] * g[1], e[2] * g[0] - e[0] * g[2], e[0] * g[1] - e[1] * g[0]];
      const nl = Math.hypot(...n);
      tris++;
      area += nl / 2;
      const cz = (a[2] + b[2] + c[2]) / 3;
      let i = 0;
      while (i + 2 < m.length && cz > m[i + 1]![2]) i++;
      const dr = m[i + 1]![0] - m[i]![0];
      const dz = m[i + 1]![2] - m[i]![2];
      const L = Math.hypot(dr, dz);
      const th = Math.atan2(a[1] + b[1] + c[1], a[0] + b[0] + c[0]);
      const cos = Math.abs(n[0] * (dz / L) * Math.cos(th) + n[1] * (dz / L) * Math.sin(th) - (n[2] * dr) / L) / nl;
      if (cos < Math.cos(Math.PI / 6)) tilted++;
    }
  }
  const t = (s.meta as unknown as StepMeta).faceTables?.[0];
  const ta = t?.area?.[0];
  return {
    tris,
    area: near(area, trueArea(m)),
    tilted,
    table: ta === undefined || Number.isNaN(ta) ? null : near(ta, trueArea(m)),
    kind: t ? FACE_KINDS[t.kinds[0]!]! : '',
    warnings: s.warnings ?? [],
  };
}

/**
 * 면 고리 영역대로 덮음: 넓이가 참 넓이의 2% 안 · 30° 넘게 기운 삼각형 0 · 경고 0. 면 표 넓이는 비움(회전 곡면은 매개변수 적분 넓이 밖 —
 * 화면이 삼각형 넓이를 씀, 427차 돌출 곡면과 같음). 면 종류는 회전 그대로
 */
const COVERED = { area: 'ok', tilted: 0, table: null, kind: 'revolution', warnings: [] };
/** 삼각형 수 상한(고친 뒤 318~434 — 다듬기가 바뀌어도 흔들리지 않게 넉넉히; 고치기 전 2만 7천~4만 5천) */
const MAX_TRIS = 2000;

/** 곡선 객체를 바로 만든다(geometry.ts가 읽은 꼴과 같음 — 이은 곡선 토막은 [0, 1]로 자른 곡선) */
const nurbs = (p: number, s: { ctrl: P[]; mults: number[]; knots: number[] }): Curve =>
  new BSplineCurve(new NurbsCurve(p, expandKnots(s.mults, s.knots, p, s.ctrl.length), s.ctrl, null));
const joined = (pieces: P[][]): Curve => new CompositeCurve(pieces.map((q) => new TrimmedCurve(new PolylineCurve(q), 0, 1)));
/** 2차 매끈한 B-스플라인(안쪽 매듭 1 겹수 1 — 꺾이지 않음) */
const SMOOTH2 = { ctrl: [[2, 0, 0], [2, 0, 1], [2.5, 0, 1.5], [3, 0, 2]] as P[], mults: [3, 1, 3], knots: [0, 1, 2] };

interface FoldCase {
  what: string;
  curve: () => Curve;
  folds: number[];
}

/** 곡선 → 회전 곡면의 v 꺾임 목록 */
const FOLD_LISTS: FoldCase[] = [
  { what: 'POLYLINE 꺾임 하나', curve: () => new PolylineCurve(KINK), folds: [1] },
  { what: 'POLYLINE 공선 점 하나 더(꼭짓점 둘 — 공선 꼭짓점도 넣음, 걸친 모서리를 그 선에서 나눌 뿐)', curve: () => new PolylineCurve(KINK_OFF), folds: [1, 2] },
  { what: '1차 B-스플라인', curve: () => nurbs(1, chain(KINK, 1)), folds: [1] },
  { what: '2차 B-스플라인 안쪽 매듭 겹수 2', curve: () => nurbs(2, chain(KINK, 2)), folds: [1] },
  { what: '이은 곡선 토막 둘 — 이음매 하나', curve: () => joined([KINK.slice(0, 2), KINK.slice(1, 3)]), folds: [1] },
];

/** 대조 — 꺾임 목록이 빔 */
const FOLD_CONTROLS: FoldCase[] = [
  { what: 'POLYLINE 두 점(곧은 선)', curve: () => new PolylineCurve(STRAIGHT), folds: [] },
  { what: '2차 B-스플라인 안쪽 매듭 겹수 1(매끈)', curve: () => nurbs(2, SMOOTH2), folds: [] },
  { what: '이은 곡선 한 토막', curve: () => joined([KINK.slice(0, 2)]), folds: [] },
];

const revSurface = (c: Curve): RevolutionSurface => new RevolutionSurface(c, [0, 0, 0], [0, 0, 1], 1e-6);

interface MetricCase {
  what: string;
  m: P[];
}

/** 면 배율 v/u 비 — 꺾임 위 표본이 법선 뜀을 곡률로 읽으면 길쭉함 상한 50(고치기 전 꺾임 가운데 50 · 표본 밖 0.036 · 원기둥 0.116) */
const METRICS: MetricCase[] = [
  { what: '꺾임이 표본 위(매개변수 0~2, 꺾임 1)', m: KINK },
  { what: '대조 — 꺾임이 표본 밖', m: KINK_OFF },
  { what: '대조 — 곧은 원기둥', m: STRAIGHT },
];

describe('꺾은선을 돌린 회전 곡면 위 4분의 1 면 — 넓이·기울기·삼각형 수(428차)', () => {
  it.each(KINKED)('$what', (c) => {
    const { tris, ...l } = look(scene(c), c.m);
    expect(tris).toBeGreaterThan(0);
    expect(tris).toBeLessThanOrEqual(MAX_TRIS);
    expect(l).toEqual(COVERED);
  });
});

describe('대조 — 꺾임 없는 곡선을 돌린 면(428차)', () => {
  it.each(SCENE_CONTROLS)('$what', (c) => {
    const { tris, ...l } = look(scene(c), c.m);
    expect(tris).toBeGreaterThan(0);
    expect(tris).toBeLessThanOrEqual(MAX_TRIS);
    expect(l).toEqual(COVERED);
  });
});

describe('회전 곡면의 v 꺾임 목록 — 꺾은선 꼭짓점·겹수 ≥ 차수인 매듭·이음매(428차)', () => {
  it.each(FOLD_LISTS)('$what', (c) => {
    expect(revSurface(c.curve()).foldsV).toEqual(c.folds);
  });
});

describe('대조 — 꺾임 없는 곡선은 v 꺾임 목록이 빔(428차)', () => {
  it.each(FOLD_CONTROLS)('$what', (c) => {
    expect(revSurface(c.curve()).foldsV).toEqual(c.folds);
  });
});

describe('면 배율 — 표본이 꺾임을 걸쳐도 v/u 비가 길쭉함 상한으로 터지지 않음(428차)', () => {
  it.each(METRICS)('$what', (c) => {
    const s = revSurface(new PolylineCurve(c.m));
    const v1 = c.m.length - 1;
    const corner = (u: number, v: number) => ({ u, v, p: s.point(u, v), pole: -1 });
    const pg: Polygon = { outer: [corner(0, 0), corner(Math.PI / 2, 0), corner(Math.PI / 2, v1), corner(0, v1)], holes: [] };
    const [su, sv] = faceMetric(s, [pg], { chord: 0.01, angle: 0.35 });
    expect(sv / su).toBeLessThan(1);
  });
});
