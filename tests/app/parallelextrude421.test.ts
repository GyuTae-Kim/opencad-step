/**
 * 421차: 쓸린 곡선이 민 방향과 나란한 직선(또는 그 방향 선 위에만 있는 곡선)인 돌출 곡면 — 곡면이 민 방향 선 하나로 무너져
 * 넓이가 없다(ISO 10303-42 4.5.57 surface IP1 「넓이가 0이 아님」 밖 — 420차 Surface.collapsed 길).
 * 대조: 민 방향과 비스듬한·수직인 직선(평면 돌출)은 그대로 그린다.
 * 전(고치기 전 코드로 이 시험을 돌려 봄 — 22개 중 8 실패): 나란한 쓸린 곡선 8줄 모두 삼각형 0인데 까닭이 「경계 없는 면(정의역이 무한)」
 * (넓이 0 삼각형은 그리지 않음 — 까닭 글만 실제와 다름). 옛 동작 둘(일부만 나란함·평면이 민 방향을 품는 원)의 경고 0도 그때 본 값
 * (넓이는 422차에 29.995·32.417 → 25 — 아래 OLD 주석).
 * 후: 420차 「쓸린 곡선이 한 점」 판단을 「쓸린 곡선이 민 방향 선 위에만 있음」으로 넓혀 「곡면 X을(를) 읽지 못함(…값이 잘못됨)」(있는 원문)으로 센다.
 * 셈(같은 파일): 물성 값 글의 「?」(src/props.ts fmt — 측정 항목 값·값 항목 수)가 어떤 입력에서 보이는지 — 값이 수가 아니거나($·글) 넘치면(1.E999)
 * 「?」(측정 항목은 「? 단위」). 값을 모른다는 표시라 틀린 수가 아니어서 고치지 않고 이 셈으로 굳힌다(빼고 셀지는 결정 거리).
 * 함수 단위·작은 합성 입력(열린 껍질 면 하나·속성 하나) — 로컬 2초 안.
 */
import type { Scene3d } from 'opencad-viewer3d/types';
import { describe, expect, it } from 'vitest';
import { StepFile } from '../../src/part21';
import { readProductProps } from '../../src/props';
import { stepToScene } from '../../src/scene';
import { cube, StepText } from '../stepText';

type P = [number, number, number];
type Make = (w: StepText) => number;

const unread = (type: string): string => `곡면 ${type}을(를) 읽지 못함(가리키는 개체가 없거나 값이 잘못됨)`;

/** 평면 y = 0의 사각 면(5 × 5): A(0,0,0)→B(5,0,0)→C(5,0,5)→D(0,0,5)→A, 모서리는 모두 직선 */
function quad(surf: Make): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const pts: P[] = [
    [0, 0, 0],
    [5, 0, 0],
    [5, 0, 5],
    [0, 0, 5],
  ];
  const vs = pts.map((p) => w.vertex(p));
  const oes = pts.map((p, i) => w.oe(w.edge(vs[i]!, vs[(i + 1) % 4]!, w.line(p, pts[(i + 1) % 4]!)), true));
  const face = w.face([w.bound(w.loop(oes))], surf(w));
  const shell = w.add('OPEN_SHELL', `'',(#${face})`);
  w.product('face', [w.add('SHELL_BASED_SURFACE_MODEL', `'',(#${shell})`)], ctx, 'MANIFOLD_SURFACE_SHAPE_REPRESENTATION');
  return w.bytes();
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
/** 선 a→b를 매개변수 0~3으로 자른 곡선 */
const trimmed = (w: StepText, a: P, b: P): number =>
  w.add('TRIMMED_CURVE', `'',#${w.line(a, b)},(PARAMETER_VALUE(0.)),(PARAMETER_VALUE(3.)),.T.,.PARAMETER.`);

interface Look {
  tris: number;
  /** 수가 아닌 좌표 */
  bad: number;
  /** 삼각형 넓이 합(mm², 소수 셋째 자리까지) */
  area: number;
  warnings: string[];
}

function look(s: Scene3d): Look {
  const o: Look = { tris: 0, bad: 0, area: 0, warnings: s.warnings ?? [] };
  for (const m of s.meshes) {
    const p = m.positions;
    const I = m.indices;
    if (!p || !I) continue;
    o.tris += I.length / 3;
    for (let i = 0; i < p.length; i++) if (!Number.isFinite(p[i]!)) o.bad++;
    for (let t = 0; t + 2 < I.length; t += 3) {
      const [a, b, c] = [I[t]! * 3, I[t + 1]! * 3, I[t + 2]! * 3];
      const u = [p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!];
      const v = [p[c]! - p[a]!, p[c + 1]! - p[a + 1]!, p[c + 2]! - p[a + 2]!];
      o.area += Math.hypot(u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!) / 2;
    }
  }
  o.area = Math.round(o.area * 1000) / 1000;
  return o;
}

/** 쓸린 곡선이 민 방향(0,0,1)과 나란한 직선이거나 그 방향 선 위에만 있음 — 곡면이 선 하나로 무너짐 */
const PARALLEL: { what: string; curve: Make }[] = [
  { what: 'LINE 방향 (0,0,1) — 민 방향과 같음', curve: (w) => w.line([0, 0, 0], [0, 0, 1]) },
  { what: 'LINE 방향 (0,0,−1) — 민 방향과 반대', curve: (w) => w.line([0, 0, 0], [0, 0, -1]) },
  { what: 'LINE (5,0,0)에서 방향 (0,0,1) — 면의 다른 변 위', curve: (w) => w.line([5, 0, 0], [5, 0, 1]) },
  { what: 'POLYLINE 두 점 (0,0,0)·(0,0,3)', curve: (w) => polyline(w, [[0, 0, 0], [0, 0, 3]]) },
  { what: 'POLYLINE 세 점이 모두 z 축 위(되돌아감)', curve: (w) => polyline(w, [[0, 0, 0], [0, 0, 3], [0, 0, 1]]) },
  { what: '1차 B-스플라인 (0,0,0)·(0,0,3)', curve: (w) => spline(w, [[0, 0, 0], [0, 0, 3]]) },
  { what: '2차 B-스플라인 — 조절점 셋이 모두 z 축 위', curve: (w) => spline(w, [[0, 0, 0], [0, 0, 1], [0, 0, 3]]) },
  { what: 'TRIMMED_CURVE — z 방향 선을 0~3으로 자름', curve: (w) => trimmed(w, [0, 0, 0], [0, 0, 1]) },
];

/** 민 방향과 나란하지 않은 쓸린 곡선 — 평면 y = 0을 덮어 사각 면을 그대로 그림 */
const HEALTHY: { what: string; curve: Make }[] = [
  { what: 'LINE 방향 (1,0,0) — 민 방향에 수직', curve: (w) => w.line([0, 0, 0], [1, 0, 0]) },
  { what: 'LINE 방향 (1,0,1) — 비스듬', curve: (w) => w.line([0, 0, 0], [1, 0, 1]) },
  { what: 'POLYLINE 두 점 (0,0,0)·(5,0,0)', curve: (w) => polyline(w, [[0, 0, 0], [5, 0, 0]]) },
  { what: '1차 B-스플라인 (0,0,0)·(5,0,0)', curve: (w) => spline(w, [[0, 0, 0], [5, 0, 0]]) },
];

/**
 * 옛 동작 — 일부만 나란하거나 평면이 민 방향을 품는 곡선은 넓이가 남아 무너지지 않음(새 가드 밖). 421차에는 넓이가 사각 면 25보다 컸다
 * (29.995·32.417 — 면 밖으로 나간 삼각형). 422차가 평면 조각인 돌출 곡면을 경계 고리 평면으로 그려 25(tests/app/foldextrude422.test.ts)
 */
const OLD: { what: string; curve: Make; area: number }[] = [
  { what: 'POLYLINE (0,0,0)·(0,0,2)·(5,0,2) — 첫 토막만 나란함', curve: (w) => polyline(w, [[0, 0, 0], [0, 0, 2], [5, 0, 2]]), area: 25 },
  { what: 'CIRCLE r 5 — 원의 평면이 민 방향을 품음(y = 0)', curve: (w) => w.circle([0, 0, 0], 5, [0, 1, 0], [1, 0, 0]), area: 25 },
];

describe('쓸린 곡선이 민 방향과 나란한 돌출 곡면 — 삼각형 0 · 경고 한 줄 「곡면 X을(를) 읽지 못함」(421차)', () => {
  it.each(PARALLEL)('$what', ({ curve }) => {
    const { tris, area, bad, warnings } = look(stepToScene(quad((w) => extr(w, curve(w)))));
    expect({ tris, area, bad, warnings }).toEqual({ tris: 0, area: 0, bad: 0, warnings: [`삼각화하지 못한 면 1개 / 1개 (${unread('SURFACE_OF_LINEAR_EXTRUSION')} 1)`] });
  });
});

describe('대조 — 나란하지 않은 쓸린 곡선의 돌출 곡면은 그대로 그림(421차)', () => {
  it.each(HEALTHY)('$what: 넓이 25 · 경고 0', ({ curve }) => {
    const l = look(stepToScene(quad((w) => extr(w, curve(w)))));
    expect(l.tris).toBeGreaterThan(0);
    expect(l.bad).toBe(0);
    expect(l.area).toBeCloseTo(25, 1);
    expect(l.warnings).toEqual([]);
  });
});

describe('옛 동작 — 넓이가 남는 쓸린 곡선은 새 가드에 걸리지 않음(421차)', () => {
  it.each(OLD)('$what', ({ curve, area }) => {
    const l = look(stepToScene(quad((w) => extr(w, curve(w)))));
    expect(l.tris).toBeGreaterThan(0);
    expect({ area: l.area, bad: l.bad, warnings: l.warnings }).toEqual({ area, bad: 0, warnings: [] });
  });
});

/** 질량 단위 g */
const gram = (w: StepText): number => w.raw(`(MASS_UNIT() NAMED_UNIT(*) SI_UNIT($,.GRAM.))`);

/** 제품 하나에 사용자 속성 「Value」 하나(표현 항목 make) → 속성 탭 항목 줄 */
function itemsOf(make: Make): [string, string][] | undefined {
  const w = new StepText();
  const ctx = w.context();
  const p = w.product('part', [cube(w, 1).solid], ctx);
  const item = make(w);
  const def = w.add('PROPERTY_DEFINITION', `'user defined attribute','Value',#${p.pd}`);
  const rep = w.add('REPRESENTATION', `'value',(#${item}),#${ctx}`);
  w.add('PROPERTY_DEFINITION_REPRESENTATION', `#${def},#${rep}`);
  return readProductProps(new StepFile(w.bytes())).get(p.pd)?.items;
}

/** 물성 값 글 — 「?」가 보이는 입력과 대조(null = 항목 줄 없음) */
const PROPS: { what: string; item: Make; want: string | null }[] = [
  { what: '측정 항목 값이 빈 값($)', item: (w) => w.add('MEASURE_REPRESENTATION_ITEM', `'mass',$,#${gram(w)}`), want: '? g' },
  { what: '측정 항목 값이 글', item: (w) => w.add('MEASURE_REPRESENTATION_ITEM', `'mass',MASS_MEASURE('heavy'),#${gram(w)}`), want: '? g' },
  { what: '측정 항목 값이 넘침(1.E999)', item: (w) => w.add('MEASURE_REPRESENTATION_ITEM', `'mass',MASS_MEASURE(1.E999),#${gram(w)}`), want: '? g' },
  { what: '측정 항목 값 12.5(대조)', item: (w) => w.add('MEASURE_REPRESENTATION_ITEM', `'mass',MASS_MEASURE(12.5),#${gram(w)}`), want: '12.5 g' },
  { what: '값 항목 수가 넘침(1.E999)', item: (w) => w.add('VALUE_REPRESENTATION_ITEM', `'count',COUNT_MEASURE(1.E999)`), want: '?' },
  { what: '값 항목 수 3(대조)', item: (w) => w.add('VALUE_REPRESENTATION_ITEM', `'count',COUNT_MEASURE(3.)`), want: '3' },
  { what: '값 항목이 빈 값($) — 줄을 내지 않음', item: (w) => w.add('VALUE_REPRESENTATION_ITEM', `'count',$`), want: null },
  { what: '값 항목이 글(대조)', item: (w) => w.add('VALUE_REPRESENTATION_ITEM', `'code',DESCRIPTIVE_MEASURE('A-12')`), want: 'A-12' },
];

describe('셈 — 물성 값 글의 「?」(props.ts fmt)가 보이는 입력(421차)', () => {
  it.each(PROPS)('$what', ({ item, want }) => {
    expect(itemsOf(item)).toEqual(want === null ? undefined : [['Value', want]]);
  });
});
