/**
 * 416차: 쓸어 만든 곡면·띄운 곡면·잘린 곡면의 규격 밖 값(ISO 10303-42) — 가드.
 * - direction WR1: 0 길이 방향 금지 · vector WR1: magnitude ≥ 0 · surface_of_revolution 비형식 명제: 쓸린 곡선이 축 선과 겹치지 않음 ·
 *   offset_surface: 값 WHERE 없음(거리 음수·self_intersect 허용) · rectangular_trimmed_surface WR1 u1 ≠ u2 · WR2 v1 ≠ v2.
 * 고치기 전 코드로 돌린 첫 셈에서 틀린 그림이 0이라(이미 「삼각화하지 못한 면」으로 세거나, 잘림 값은 그림에 쓰지 않아 면 경계대로 그림)
 * 고치지 않고 지금 동작을 굳힌다:
 * - 돌출 VECTOR 크기 0·비유한·방향 0 길이, 회전 축 방향 0 길이·비유한, 띄움 거리 비유한 → 「곡면 X을(를) 읽지 못함」 한 번.
 * - 회전 쓸린 곡선이 축 위(곡면이 선으로 무너짐) → 「삼각화하지 못한 면」(삼각형 0 · NaN 0).
 * - RECTANGULAR_TRIMMED_SURFACE u1 = u2·v1 = v2·비유한, CURVE_BOUNDED_SURFACE → 바탕 곡면 + 면 경계 그대로(경고 0).
 * - 돌출 VECTOR 크기 음수(vector WR1 밖) → 416차엔 방향 × 크기로 읽었음(규격 안 「방향 뒤집고 크기 양수」와 같은 그림 — 결정 거리);
 *   489차부터 크기 0과 같이 읽지 못한 곡면(규격 밖 — 그림을 지어내지 않음, tests/app/wrbound489.test.ts) — 아래 표로 옮김.
 * - PCURVE 2D 곡선의 v는 돌출 VECTOR 크기를 곱한다(ISO σ(u,v) = C(u) + v·V — 410·411차가 미룬 갈래).
 * 함수 단위·작은 합성 입력(열린 껍질 면 하나·와이어 곡선 하나) — 로컬 2초 안.
 */
import type { Scene3d } from 'opencad-viewer3d/types';
import { describe, expect, it } from 'vitest';
import { stepToScene } from '../../src/scene';
import { StepText } from '../stepText';

type P = [number, number, number];
type Make = (w: StepText) => number;

/** 반원기둥 면 하나(열린 껍질): 경계 A(5,0,0)→B(-5,0,0)(반원 z = 0, +y 쪽)→C(-5,0,5)→D(5,0,5)(반원 z = 5)→A — 바깥(+y)에서 보면 반시계 */
function halfTube(surf: Make): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const A: P = [5, 0, 0];
  const B: P = [-5, 0, 0];
  const C: P = [-5, 0, 5];
  const D: P = [5, 0, 5];
  const [va, vb, vc, vd] = [A, B, C, D].map((p) => w.vertex(p));
  const e1 = w.edge(va!, vb!, w.circle([0, 0, 0], 5));
  const e2 = w.edge(vb!, vc!, w.line(B, C));
  const e3 = w.edge(vd!, vc!, w.circle([0, 0, 5], 5));
  const e4 = w.edge(vd!, va!, w.line(D, A));
  const loop = w.loop([w.oe(e1, true), w.oe(e2, true), w.oe(e3, false), w.oe(e4, true)]);
  const face = w.face([w.bound(loop)], surf(w));
  const shell = w.add('OPEN_SHELL', `'',(#${face})`);
  w.product('tube', [w.add('SHELL_BASED_SURFACE_MODEL', `'',(#${shell})`)], ctx, 'MANIFOLD_SURFACE_SHAPE_REPRESENTATION');
  return w.bytes();
}

/** 반지름 5 원(z = 0)을 VECTOR(방향 `dir`, 크기 `mag`)로 민 곡면 */
const extr = (w: StepText, mag = '1.', dir = `#${w.dir([0, 0, 1])}`): number =>
  w.add('SURFACE_OF_LINEAR_EXTRUSION', `'',#${w.circle([0, 0, 0], 5)},#${w.add('VECTOR', `'',${dir},${mag}`)}`);

/** 선 a→b를 원점 축(방향 글 `dir`)으로 돌린 곡면 */
const rev = (w: StepText, a: P, b: P, dir: string): number =>
  w.add('SURFACE_OF_REVOLUTION', `'',#${w.line(a, b)},#${w.add('AXIS1_PLACEMENT', `'',#${w.pt([0, 0, 0])},${dir}`)}`);

interface Look {
  tris: number;
  /** 감기 법선이 바깥(축에서 멀어지는 쪽)인 삼각형 수 */
  out: number;
  /** 안쪽인 삼각형 수 */
  inn: number;
  /** 수가 아닌 좌표·법선 */
  bad: number;
  z: [number, number];
  r: [number, number];
  warn: string;
}

function look(s: Scene3d): Look {
  const o: Look = { tris: 0, out: 0, inn: 0, bad: 0, z: [Infinity, -Infinity], r: [Infinity, -Infinity], warn: (s.warnings ?? []).join('\n') };
  for (const m of s.meshes) {
    const p = m.positions;
    const I = m.indices;
    if (!p || !I) continue;
    const [ox, oy, oz] = [m.origin?.[0] ?? 0, m.origin?.[1] ?? 0, m.origin?.[2] ?? 0];
    for (let i = 0; i + 2 < p.length; i += 3) {
      const rr = Math.hypot(p[i]! + ox, p[i + 1]! + oy);
      const z = p[i + 2]! + oz;
      if (!Number.isFinite(rr) || !Number.isFinite(z)) o.bad++;
      o.z = [Math.min(o.z[0], z), Math.max(o.z[1], z)];
      o.r = [Math.min(o.r[0], rr), Math.max(o.r[1], rr)];
    }
    for (let t = 0; t + 2 < I.length; t += 3) {
      const [a, b, c] = [I[t]! * 3, I[t + 1]! * 3, I[t + 2]! * 3];
      const u = [p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!];
      const v = [p[c]! - p[a]!, p[c + 1]! - p[a + 1]!, p[c + 2]! - p[a + 2]!];
      const gx = u[1]! * v[2]! - u[2]! * v[1]!;
      const gy = u[2]! * v[0]! - u[0]! * v[2]!;
      const cx = (p[a]! + p[b]! + p[c]!) / 3 + ox;
      const cy = (p[a + 1]! + p[b + 1]! + p[c + 1]!) / 3 + oy;
      const d = gx * cx + gy * cy;
      o.tris++;
      if (!Number.isFinite(d)) o.bad++;
      else if (d > 0) o.out++;
      else o.inn++;
    }
  }
  return o;
}

const tube = (surf: Make): Look => look(stepToScene(halfTube(surf)));

/** 반원기둥 자리(r 5 · z 0~5)에 그렸는지 */
function onTube(l: Look): void {
  expect(l.tris).toBeGreaterThan(0);
  expect(l.bad).toBe(0);
  expect(l.r[0]).toBeCloseTo(5, 3);
  expect(l.r[1]).toBeCloseTo(5, 3);
  expect(l.z[0]).toBeCloseTo(0, 6);
  expect(l.z[1]).toBeCloseTo(5, 6);
}

describe('규격 안 쓸어 만든 곡면은 바깥 법선으로 그림(대조, 416차)', () => {
  it.each<{ what: string; surf: Make }>([
    { what: '돌출 크기 1', surf: (w) => extr(w) },
    { what: '돌출 크기 5(경계는 투영 — 크기와 상관없음)', surf: (w) => extr(w, '5.') },
    { what: '돌출 크기 생략 `$`(1로 읽음)', surf: (w) => extr(w, '$') },
    { what: '회전(축과 나란한 선 r 5)', surf: (w) => rev(w, [5, 0, 0], [5, 0, 5], `#${w.dir([0, 0, 1])}`) },
    { what: '회전 축 방향 생략(0,0,1)', surf: (w) => rev(w, [5, 0, 0], [5, 0, 5], '$') },
    { what: '띄움 거리 0', surf: (w) => w.add('OFFSET_SURFACE', `'',#${extr(w)},0.,.F.`) },
  ])('$what: 경고 0 · 모두 바깥', ({ surf }) => {
    const l = tube(surf);
    onTube(l);
    expect(l.out).toBe(l.tris);
    expect(l.warn).toBe('');
  });
});

describe('규격 밖 값은 이미 「삼각화하지 못한 면」으로 셈 — 가드(416차)', () => {
  it.each<{ what: string; type: string; surf: Make }>([
    { what: '돌출 VECTOR 크기 0(곡선으로 무너짐)', type: 'SURFACE_OF_LINEAR_EXTRUSION', surf: (w) => extr(w, '0.') },
    { what: '돌출 VECTOR 크기 1E400(비유한)', type: 'SURFACE_OF_LINEAR_EXTRUSION', surf: (w) => extr(w, '1.E400') },
    { what: '돌출 VECTOR 방향 0 길이(direction WR1)', type: 'SURFACE_OF_LINEAR_EXTRUSION', surf: (w) => extr(w, '1.', `#${w.dir([0, 0, 0])}`) },
    { what: '회전 축 방향 0 길이(direction WR1)', type: 'SURFACE_OF_REVOLUTION', surf: (w) => rev(w, [5, 0, 0], [5, 0, 5], `#${w.dir([0, 0, 0])}`) },
    {
      what: '회전 축 방향 1E400(비유한)',
      type: 'SURFACE_OF_REVOLUTION',
      surf: (w) => rev(w, [5, 0, 0], [5, 0, 5], `#${w.add('DIRECTION', `'',(0.,0.,1.E400)`)}`),
    },
    { what: '띄움 거리 1E400(비유한 — 399차 길)', type: 'OFFSET_SURFACE', surf: (w) => w.add('OFFSET_SURFACE', `'',#${extr(w)},1.E400,.F.`) },
  ])('$what: 그리지 않고 「곡면 $type을(를) 읽지 못함」 한 번', ({ type, surf }) => {
    const l = tube(surf);
    expect(l.tris).toBe(0);
    expect(l.warn).toContain('삼각화하지 못한 면 1개 / 1개');
    expect(l.warn).toContain(`곡면 ${type}을(를) 읽지 못함`);
    expect(l.warn.split(`곡면 ${type}을(를) 읽지 못함`).length).toBe(2);
  });

  it('회전 쓸린 곡선이 축 위(곡면이 선으로 무너짐 — 비형식 명제 밖): 삼각형 0 · NaN 0 · 「삼각화하지 못한 면」', () => {
    const l = tube((w) => rev(w, [0, 0, 0], [0, 0, 5], `#${w.dir([0, 0, 1])}`));
    expect(l.tris).toBe(0);
    expect(l.bad).toBe(0);
    expect(l.warn).toContain('삼각화하지 못한 면 1개 / 1개');
  });
});

describe('잘림 매개변수는 그림에 쓰지 않음 — 면 경계대로 그림(가드, 416차)', () => {
  it.each<{ what: string; args: string }>([
    { what: '정상(0~π · 0~5)', args: '0.,3.14159,0.,5.,.T.,.T.' },
    { what: 'u1 = u2(WR1 밖)', args: '1.,1.,0.,5.,.T.,.T.' },
    { what: 'v1 = v2(WR2 밖)', args: '0.,3.14159,2.,2.,.T.,.T.' },
    { what: 'u2 1E400(비유한)', args: '0.,1.E400,0.,5.,.T.,.T.' },
  ])('RECTANGULAR_TRIMMED_SURFACE $what: 바탕 돌출 곡면 그림과 같음 · 경고 0', ({ args }) => {
    const base = tube((w) => extr(w));
    const l = tube((w) => w.add('RECTANGULAR_TRIMMED_SURFACE', `'',#${extr(w)},${args}`));
    onTube(l);
    expect(l.tris).toBe(base.tris);
    expect(l.out).toBe(l.tris);
    expect(l.warn).toBe('');
  });

  it('CURVE_BOUNDED_SURFACE(경계 곡선 없음): 바탕 곡면 + 면 경계 그대로', () => {
    const l = tube((w) => w.add('CURVE_BOUNDED_SURFACE', `'',#${extr(w)},(),.F.`));
    onTube(l);
    expect(l.out).toBe(l.tris);
    expect(l.warn).toBe('');
  });
});

describe('돌출 VECTOR 크기 음수(vector WR1 밖) — 489차부터 크기 0과 같이 읽지 못한 곡면(416차엔 방향 × 크기로 그린 옛 동작)', () => {
  it.each(['-1.', '-5.'])('크기 %s: 그리지 않고 「곡면 SURFACE_OF_LINEAR_EXTRUSION을(를) 읽지 못함」 한 번', (mag) => {
    const l = tube((w) => extr(w, mag));
    expect(l.tris).toBe(0);
    expect(l.warn).toContain('삼각화하지 못한 면 1개 / 1개');
    expect(l.warn.split('곡면 SURFACE_OF_LINEAR_EXTRUSION을(를) 읽지 못함').length).toBe(2);
  });

  it('규격 안 「방향 (0,0,-1)·크기 1」은 그대로 안쪽 법선으로 그림(대조)', () => {
    const down = tube((w) => extr(w, '1.', `#${w.dir([0, 0, -1])}`));
    onTube(down);
    expect(down.inn).toBe(down.tris);
    expect(down.warn).toBe('');
  });
});

describe('(나) PCURVE 2D 곡선의 v는 돌출 VECTOR 크기를 곱함 — ISO σ(u,v) = C(u) + v·V(가드, 416차)', () => {
  /** 돌출 곡면(크기 `mag`) 위 2D 꺾은선 (0,0)→(0,1)을 와이어로 — 3D 끝점 z = 크기 */
  function pcurveWire(mag: string): Uint8Array {
    const w = new StepText();
    const ctx = w.context();
    const pl = w.add('POLYLINE', `'',(#${w.add('CARTESIAN_POINT', `'',(0.,0.)`)},#${w.add('CARTESIAN_POINT', `'',(0.,1.)`)})`);
    const rep = w.add('DEFINITIONAL_REPRESENTATION', `'',(#${pl}),#${ctx}`);
    const pc = w.add('PCURVE', `'',#${extr(w, mag)},#${rep}`);
    const set = w.add('GEOMETRIC_CURVE_SET', `'',(#${pc})`);
    w.product('wire', [set], ctx, 'GEOMETRICALLY_BOUNDED_WIREFRAME_SHAPE_REPRESENTATION');
    return w.bytes();
  }

  it.each<{ mag: string; top: number }>([
    { mag: '1.', top: 1 },
    { mag: '5.', top: 5 },
  ])('크기 $mag: 선이 (5,0,0)에서 z $top까지', ({ mag, top }) => {
    const s = stepToScene(pcurveWire(mag));
    const zs: number[] = [];
    for (const l of s.lines) {
      const o = l.origin ?? [0, 0, 0];
      for (let i = 0; i + 2 < l.positions.length; i += 3) {
        expect(l.positions[i]! + o[0]!).toBeCloseTo(5, 6);
        expect(l.positions[i + 1]! + o[1]!).toBeCloseTo(0, 6);
        zs.push(l.positions[i + 2]! + o[2]!);
      }
    }
    expect(zs.length).toBeGreaterThan(1);
    expect(Math.min(...zs)).toBeCloseTo(0, 6);
    expect(Math.max(...zs)).toBeCloseTo(top, 6);
    expect(s.warnings ?? []).toEqual([]);
  });
});
