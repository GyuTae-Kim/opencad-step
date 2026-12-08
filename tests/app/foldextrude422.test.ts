/**
 * 422차: 쓸린 곡선이 민 방향을 품는 평면 위에만 있는 돌출 곡면(곡면이 평면 y = 0 조각) 위 사각 면(5 × 5).
 * 전(고치기 전 코드로 이 시험을 돌려 봄 — 8개 중 6 실패): 원·원호·꺾은선을 민 곡면에서 넓이 32.417·29.995·27.496 — 같은 자리를 두 번
 * 덮은 것(겹침)은 0이고, 면 밖(상자 밖) 정점 235·514·35개와 뒤집힌 삼각형 33·9·3개. 접힘(원의 두 겹)과 상관없이 접힘이 없는 사분원호·x가
 * 늘기만 하는 꺾은선도 같았다. 면 표 넓이는 모두 비어(null) 화면이 그 틀린 삼각형 넓이를 측정값으로 보였다. 까닭: 이 매개변수화는 평면에서
 * 굽어 면의 곧은 경계 모서리(민 방향 선이 아닌 것)가 매개변수 공간에서 굽은 곡선인데, 곧은 모서리는 두 끝점만 두고 다듬기가 그 현 위에 넣은
 * 점이 3D로 면 밖에 놓였다(쓸린 곡선의 높이가 매개변수의 1차인 B-스플라인은 현이 정확해 그림은 그때도 맞았다 — 면 표 넓이만 비었음).
 * 후: 면은 곡면의 부분이고 영역은 경계 고리가 정하므로(ISO 10303-42 face_surface) 경계 고리로 구한 평면으로 삼각화 — 넓이 25(면 표 넓이도)
 * · 밖 정점 0 · 뒤집힘 0. 면 종류는 돌출 그대로. 대조(그때도 통과): 곧은 선을 민 평면·평면 밖 원을 민 곡면(원기둥 꼴)은 그대로.
 * 함수 단위·작은 합성 입력(열린 껍질 면 하나) — 로컬 2초 안.
 */
import type { Scene3d } from 'opencad-viewer3d/types';
import { describe, expect, it } from 'vitest';
import { FACE_KINDS, type StepMeta, stepToScene } from '../../src/scene';
import { StepText } from '../stepText';

type P = [number, number, number];
type Make = (w: StepText) => number;

/** 면 하나를 열린 껍질로 감싼 파일 — face(w)가 면 개체 번호를 돌려준다 */
function oneFace(face: Make): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const shell = w.add('OPEN_SHELL', `'',(#${face(w)})`);
  w.product('face', [w.add('SHELL_BASED_SURFACE_MODEL', `'',(#${shell})`)], ctx, 'MANIFOLD_SURFACE_SHAPE_REPRESENTATION');
  return w.bytes();
}

/** 평면 y = 0의 사각 면(5 × 5): A(0,0,0)→B(5,0,0)→C(5,0,5)→D(0,0,5)→A, 모서리는 모두 직선 */
function quad(surf: Make): Uint8Array {
  return oneFace((w) => {
    const pts: P[] = [
      [0, 0, 0],
      [5, 0, 0],
      [5, 0, 5],
      [0, 0, 5],
    ];
    const vs = pts.map((p) => w.vertex(p));
    const oes = pts.map((p, i) => w.oe(w.edge(vs[i]!, vs[(i + 1) % 4]!, w.line(p, pts[(i + 1) % 4]!)), true));
    return w.face([w.bound(w.loop(oes))], surf(w));
  });
}

/** 곡선을 (0,0,1) 크기 1로 민 곡면 */
const extr = (w: StepText, curve: number): number =>
  w.add('SURFACE_OF_LINEAR_EXTRUSION', `'',#${curve},#${w.add('VECTOR', `'',#${w.dir([0, 0, 1])},1.`)}`);
const polyline = (w: StepText, pts: P[]): number => w.add('POLYLINE', `'',(${pts.map((p) => `#${w.pt(p)}`).join(',')})`);
/** 열린 B-스플라인(매듭 0·1, 끝 겹수 = 차수 + 1) */
const spline = (w: StepText, pts: P[]): number => {
  const k = pts.length;
  return w.add('B_SPLINE_CURVE_WITH_KNOTS', `'',${k - 1},(${pts.map((p) => `#${w.pt(p)}`).join(',')}),.UNSPECIFIED.,.F.,.F.,(${k},${k}),(0.,1.),.UNSPECIFIED.`);
};
/** 평면 y = 0의 원(중심 원점, 반지름 5 — 축 (0,1,0)·기준 (1,0,0)이라 점은 (5 cos t, 0, −5 sin t)) */
const circle = (w: StepText): number => w.circle([0, 0, 0], 5, [0, 1, 0], [1, 0, 0]);
/** 그 원을 매개변수 a~b(라디안)로 자른 원호 */
const arc = (w: StepText, a: number, b: number): number =>
  w.add('TRIMMED_CURVE', `'',#${circle(w)},(PARAMETER_VALUE(${a})),(PARAMETER_VALUE(${b})),.T.,.PARAMETER.`);

interface Look {
  tris: number;
  /** 삼각형 넓이 합(mm², 소수 셋째 자리까지) */
  area: number;
  /** 면 표 넓이(측정 — 소수 셋째 자리까지, 못 구했으면 null) */
  table: number | null;
  kind: string;
  /** 사각 면 상자(0~5 × 0 × 0~5) 밖 정점 수 */
  outside: number;
  /** 표본 점 100개 가운데 어느 삼각형도 덮지 않은 것 */
  holes: number;
  /** 표본 점 100개 가운데 삼각형 둘 넘게 덮은 것 */
  double: number;
  /** 법선이 다른 삼각형과 반대인 것(적은 쪽 수) */
  flipped: number;
  warnings: string[];
}

const r3 = (v: number): number => Math.round(v * 1000) / 1000;

function look(s: Scene3d): Look {
  const t = (s.meta as unknown as StepMeta).faceTables?.[0];
  const ta = t?.area?.[0];
  const o: Look = {
    tris: 0,
    area: 0,
    table: ta === undefined || Number.isNaN(ta) ? null : r3(ta),
    kind: t ? FACE_KINDS[t.kinds[0]!]! : '',
    outside: 0,
    holes: 0,
    double: 0,
    flipped: 0,
    warnings: s.warnings ?? [],
  };
  const T: number[][] = [];
  let up = 0;
  let down = 0;
  for (const m of s.meshes) {
    const p = m.positions;
    const I = m.indices;
    if (!p || !I) continue;
    o.tris += I.length / 3;
    for (let i = 0; i < p.length; i += 3) {
      const [x, y, z] = [p[i]!, p[i + 1]!, p[i + 2]!];
      if (!(x >= -1e-6 && x <= 5 + 1e-6 && Math.abs(y) <= 1e-6 && z >= -1e-6 && z <= 5 + 1e-6)) o.outside++;
    }
    for (let k = 0; k + 2 < I.length; k += 3) {
      const [a, b, c] = [I[k]! * 3, I[k + 1]! * 3, I[k + 2]! * 3];
      const u = [p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!];
      const v = [p[c]! - p[a]!, p[c + 1]! - p[a + 1]!, p[c + 2]! - p[a + 2]!];
      const n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
      o.area += Math.hypot(n[0]!, n[1]!, n[2]!) / 2;
      if (n[1]! > 1e-12) up++;
      else if (n[1]! < -1e-12) down++;
      T.push([p[a]!, p[a + 2]!, p[b]!, p[b + 2]!, p[c]!, p[c + 2]!]);
    }
  }
  o.area = r3(o.area);
  o.flipped = Math.min(up, down);
  // 표본 점(x, z)을 덮는 삼각형 수(평면 y = 0으로 내려 봄) — 점이 변·꼭짓점에 놓이지 않게 칸 가운데서 비낀 자리
  for (let i = 0; i < 10; i++)
    for (let j = 0; j < 10; j++) {
      const x = (i + 0.37) * 0.5;
      const z = (j + 0.61) * 0.5;
      let hit = 0;
      for (const [ax, az, bx, bz, cx, cz] of T) {
        const d = (bx! - ax!) * (cz! - az!) - (cx! - ax!) * (bz! - az!);
        if (Math.abs(d) < 1e-15) continue;
        const l1 = ((bx! - x) * (cz! - z) - (cx! - x) * (bz! - z)) / d;
        const l2 = ((cx! - x) * (az! - z) - (ax! - x) * (cz! - z)) / d;
        if (l1 >= 0 && l2 >= 0 && 1 - l1 - l2 >= 0) hit++;
      }
      if (hit === 0) o.holes++;
      else if (hit > 1) o.double++;
    }
  return o;
}

/** 사각 면을 고리 영역대로 덮음: 넓이 25(면 표도) · 밖 정점 0 · 구멍·겹침·뒤집힘 0 · 경고 0 · 면 종류 돌출 */
const SQUARE = { area: 25, table: 25, kind: 'extrusion', outside: 0, holes: 0, double: 0, flipped: 0, warnings: [] };

/** 쓸린 곡선이 민 방향을 품는 평면(y = 0) 위 — 곡면이 평면 조각(고친 것) */
const FLAT: { what: string; curve: Make }[] = [
  { what: 'POLYLINE (0,0,0)·(0,0,2)·(5,0,2) — 첫 토막만 나란함', curve: (w) => polyline(w, [[0, 0, 0], [0, 0, 2], [5, 0, 2]]) },
  { what: 'POLYLINE (0,0,0)·(2,0,1)·(5,0,1) — x가 늘기만 함', curve: (w) => polyline(w, [[0, 0, 0], [2, 0, 1], [5, 0, 1]]) },
  { what: 'CIRCLE r 5 — 두 겹으로 덮음', curve: circle },
  { what: '원호 −π/2~π/2 — 접힘(x = 5)을 지남', curve: (w) => arc(w, -Math.PI / 2, Math.PI / 2) },
  { what: '원호 0~π/2 — 접힘 없음', curve: (w) => arc(w, 0, Math.PI / 2) },
  // 고치기 전에도 그림은 맞았고(넓이 25 · 밖 정점 0) 면 표 넓이만 비어 있었다(화면이 삼각형 넓이를 씀)
  { what: '2차 B-스플라인 (0,0,0)·(10,0,2)·(0,0,4) — 높이가 매개변수의 1차', curve: (w) => spline(w, [[0, 0, 0], [10, 0, 2], [0, 0, 4]]) },
];

/** 대조 — 곧은 선을 민 평면은 planar 길 그대로(면 표 넓이는 그때처럼 비움 — 화면이 삼각형 넓이를 씀) */
const SAME: { what: string; curve: Make; table: number | null }[] = [
  { what: 'LINE 방향 (1,0,0) — 곧은 선을 민 평면', curve: (w) => w.line([0, 0, 0], [1, 0, 0]), table: null },
];

/** 대조 — 평면 밖 원(축 z)을 z로 민 곡면(원기둥 꼴) 위 사분 띠: 아래·위 원호 모서리와 세운 직선 둘. 넓이 = 5π/2 × 5 */
function quarterBand(w: StepText): number {
  const pts: P[] = [
    [5, 0, 0],
    [0, 5, 0],
    [0, 5, 5],
    [5, 0, 5],
  ];
  const v = pts.map((p) => w.vertex(p));
  const low = w.edge(v[0]!, v[1]!, w.circle([0, 0, 0], 5));
  const up = w.edge(v[3]!, v[2]!, w.circle([0, 0, 5], 5));
  const oes = [w.oe(low, true), w.oe(w.edge(v[1]!, v[2]!, w.line(pts[1]!, pts[2]!)), true), w.oe(up, false), w.oe(w.edge(v[3]!, v[0]!, w.line(pts[3]!, pts[0]!)), true)];
  return w.face([w.bound(w.loop(oes))], extr(w, w.circle([0, 0, 0], 5)));
}

describe('평면 조각인 돌출 곡면 위 사각 면 — 경계 고리 영역만 그림(422차)', () => {
  it.each(FLAT)('$what', ({ curve }) => {
    const { tris, ...l } = look(stepToScene(quad((w) => extr(w, curve(w)))));
    expect(tris).toBeGreaterThan(0);
    expect(l).toEqual(SQUARE);
  });
});

describe('대조 — 고치기 전에도 맞던 돌출 곡면은 그대로(422차)', () => {
  it.each(SAME)('$what', ({ curve, table }) => {
    const { tris, ...l } = look(stepToScene(quad((w) => extr(w, curve(w)))));
    expect(tris).toBeGreaterThan(0);
    expect(l).toEqual({ ...SQUARE, table });
  });

  it('평면 밖 원을 민 곡면(원기둥 꼴) 위 사분 띠 — 평면 길로 옮기지 않음', () => {
    const s = stepToScene(oneFace(quarterBand));
    const t = (s.meta as unknown as StepMeta).faceTables![0]!;
    let area = 0;
    for (const m of s.meshes) {
      const p = m.positions;
      const I = m.indices!;
      for (let k = 0; k + 2 < I.length; k += 3) {
        const [a, b, c] = [I[k]! * 3, I[k + 1]! * 3, I[k + 2]! * 3];
        const u = [p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!];
        const v = [p[c]! - p[a]!, p[c + 1]! - p[a + 1]!, p[c + 2]! - p[a + 2]!];
        area += Math.hypot(u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!) / 2;
      }
    }
    expect(s.warnings ?? []).toEqual([]);
    expect(FACE_KINDS[t.kinds[0]!]).toBe('extrusion');
    expect(area).toBeGreaterThan(((5 * Math.PI) / 2) * 5 * 0.99);
    expect(area).toBeLessThanOrEqual(((5 * Math.PI) / 2) * 5 + 1e-9);
  });
});
