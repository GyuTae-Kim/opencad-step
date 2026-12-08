/**
 * 424차: 꺾은선(POLYLINE·1차 B-스플라인)을 민 SURFACE_OF_LINEAR_EXTRUSION — 꺾은선이 한 평면 위가 아니라(끝 토막이 평면 밖) 422차 평면 길을
 * 타지 않는 곡면 — 위 면의 곧은 경계 변이 꺾임(꺾은선 꼭짓점을 민 선)을 가로지를 때. 넓이·상자 밖 정점·구멍·겹침·뒤집힌 삼각형을 센다(423차 틀).
 * 전(고치기 전 코드로 이 시험을 돌려 봄 — 6개 중 4 실패): 곧은 변이 꺾임을 가로지르는 면 넷이 모두 면 밖까지 그렸다 — 사각 넓이 6 → 7.599(상자 밖
 * 정점 71·뒤집힌 삼각형 8, 1차 B-스플라인도 같음) · 마름모 3 → 3.312(41·4) · 꺾임 둘 사각 6 → 9.332(118·6·겹침 4). 까닭(임시 진단 시험으로 봄):
 * 곧은 변의 매개변수 공간 그림이 꺾임 u = 1에서 꺾인 선인데(꼭짓점 (0,1,0) → uv (0,1) · (4,1,0) → (1.667,0) · 꺾임 위 (2,1,0) → (1,0)) 고리는
 * 두 끝점만 두어 uv 현이 되고, 위 변 현 가운데를 곡면에 올리면 (1.667,2.833,0)(면 밖)이라 다듬기가 그 현 둘레에 넣은 점이 면 밖(위 변 바깥)에 놓였다.
 * 후: 고리를 매개변수 공간으로 옮길 때 현이 꺾임 선을 가로지르는 점(3D 현 위)을 넣는다 — 넓이 2% 안 · 밖 정점 0 · 뒤집힘 0.
 * 대조(그때도 통과): 꺾임을 안 가로지르는 한 띠 위 사각 · 첫 토막이 민 방향과 나란한 꺾은선. 함수 단위·작은 합성 입력(열린 껍질 면 하나) — 로컬 2초 안.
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

const polyline = (w: StepText, pts: P[]): number => w.add('POLYLINE', `'',(${pts.map((p) => `#${w.pt(p)}`).join(',')})`);
/** 1차 B-스플라인(매듭 0, 1, …, 끝 겹수 2) — 꺾은선과 같은 모양 */
const spline1 = (w: StepText, pts: P[]): number => {
  const k = pts.length;
  const mult = pts.map((_, i) => (i === 0 || i === k - 1 ? 2 : 1));
  return w.add(
    'B_SPLINE_CURVE_WITH_KNOTS',
    `'',1,(${pts.map((p) => `#${w.pt(p)}`).join(',')}),.POLYLINE_FORM.,.F.,.F.,(${mult.join(',')}),(${pts.map((_, i) => `${i}.`).join(',')}),.UNSPECIFIED.`,
  );
};
/** 곡선을 (0,1,0)으로 민 돌출 곡면 */
const extr = (w: StepText, curve: number): number => w.add('SURFACE_OF_LINEAR_EXTRUSION', `'',#${curve},#${w.add('VECTOR', `'',#${w.dir([0, 1, 0])},1.`)}`);

/** 꺾임 하나 x = 2((0,0,0)→(2,1,0) 비스듬한 토막 → (5,1,0)), 끝 토막은 평면 z = 0 밖 — 곡면의 x 0~5는 평면 z = 0 */
const BENT: P[] = [
  [0, 0, 0],
  [2, 1, 0],
  [5, 1, 0],
  [5, 1, 3],
];
/** 꺾임 둘 x = 2·4(지그재그), 끝 토막은 평면 밖 — 곡면의 x 0~6은 평면 z = 0 */
const ZIGZAG: P[] = [
  [0, 0, 0],
  [2, 1, 0],
  [4, 0, 0],
  [6, 1, 0],
  [6, 1, 3],
];
/** 첫 토막이 민 방향과 나란한 꺾은선(423차 대조 P1) — 사각은 둘째 토막 띠 위 */
const PARALLEL: P[] = [
  [0, 0, 0],
  [0, 2, 0],
  [5, 2, 0],
  [5, 2, 3],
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

/** 마름모 — 가운데 (2.5, 2), 반 대각선 1.5·1 — 비스듬한 변 둘이 꺾임 x = 2를 가로지름 */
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
const KINKS: Case[] = [
  { what: 'POLYLINE 꺾임 하나 · 사각', curve: (w) => polyline(w, BENT), f: rect('사각 (0,1)~(4,2.5)', 0, 1, 4, 2.5) },
  { what: 'POLYLINE 꺾임 하나 · 마름모', curve: (w) => polyline(w, BENT), f: DIAMOND },
  { what: 'POLYLINE 꺾임 둘 · 사각', curve: (w) => polyline(w, ZIGZAG), f: rect('사각 (1,1.5)~(5,3)', 1, 1.5, 5, 3) },
  { what: '1차 B-스플라인 꺾임 하나 · 사각', curve: (w) => spline1(w, BENT), f: rect('사각 (0,1)~(4,2.5)', 0, 1, 4, 2.5) },
];

/** 대조 — 꺾임을 가로지르지 않는 곧은 변 */
const CONTROLS: Case[] = [
  { what: 'POLYLINE 꺾임 하나 · 한 띠 위 사각', curve: (w) => polyline(w, BENT), f: rect('사각 (2.5,1.5)~(4.5,2.5)', 2.5, 1.5, 4.5, 2.5) },
  { what: '첫 토막이 민 방향과 나란한 POLYLINE · 사각', curve: (w) => polyline(w, PARALLEL), f: rect('사각 (0,1)~(4,2.5)', 0, 1, 4, 2.5) },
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

/** 사각 면 하나를 그 곡면 위에 */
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
 * 화면이 삼각형 넓이를 씀, 423차 대조와 같음). 면 종류는 돌출 그대로
 */
const COVERED = { area: 'ok', table: null, kind: 'extrusion', outside: 0, holes: 0, double: 0, flipped: 0, warnings: [] };

describe('꺾은선 돌출 곡면 위 면 — 곧은 변이 꺾임을 가로질러도 경계 고리 영역만 그림(424차)', () => {
  it.each(KINKS)('$what', (c) => {
    const { tris, ...l } = look(scene(c), c.f);
    expect(tris).toBeGreaterThan(0);
    expect(l).toEqual(COVERED);
  });
});

describe('대조 — 꺾임을 가로지르지 않는 면(424차)', () => {
  it.each(CONTROLS)('$what', (c) => {
    const { tris, ...l } = look(scene(c), c.f);
    expect(tris).toBeGreaterThan(0);
    expect(l).toEqual(COVERED);
  });
});
