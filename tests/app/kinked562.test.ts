/**
 * 562차: 면 안에서 꺾인(매듭이 차수만큼 겹친) B-스플라인 곡면 — 꺾인 자리 곁의 점이 반대쪽 토막으로 되짚혀 화면 삼각형이 수십만 개로 불고 단면이 닫히지 않던 것을
 * 답을 손으로 아는 합성 STEP으로 견준다(실제 CAD 파일 아님).
 */
import { describe, expect, it } from 'vitest';
import { stepEdgeIndex, stepFaceIndex } from '../../src/app/docmake';
import { cutBodies, type CutPart, sectionOutline } from '../../src/app/sectioncut';
import { cutPart } from '../../src/app/sectiondxf';
import { stepToSceneDeferred } from '../../src/scene';
import { arched, bottle, capped, kinkCurve } from '../solids';
import { StepText } from '../stepText';

type P = readonly [number, number];
/** 3차 두 토막, (10, 17)에서 105° 꺾인 지붕 */
const roof = { degree: 3, poles: [[20, 10], [18, 15], [15, 12], [10, 17], [6, 10], [2, 14], [0, 10]], knots: [[0, 4], [1, 3], [2, 4]] } as const;
const open = (make: (w: StepText) => number) => {
  const w = new StepText();
  w.product('part', [make(w)], w.context());
  const { scene, surfaces } = stepToSceneDeferred(w.bytes(), { name: 'a.stp' });
  const [faces, edges] = [stepFaceIndex(scene)!, stepEdgeIndex(scene)!];
  const mesh = scene.meshes[0]!;
  const surf = (t: number, f: number) => {
    const q = surfaces?.tables[t];
    const at = q?.surfs[f];
    return q && at ? { surf: at, k: q.k, origin: q.origin as [number, number, number] } : null;
  };
  const p = (i: number): number[] => Array.from(mesh.positions.slice(mesh.indices![i]! * 3, mesh.indices![i]! * 3 + 3));
  let volume = 0;
  for (let i = 0; i < mesh.indices!.length; i += 3) {
    const [a, b, c] = [p(i), p(i + 1), p(i + 2)] as [number[], number[], number[]];
    volume += (a[0]! * (b[1]! * c[2]! - b[2]! * c[1]!) - a[1]! * (b[0]! * c[2]! - b[2]! * c[0]!) + a[2]! * (b[0]! * c[1]! - b[1]! * c[0]!)) / 6;
  }
  return { mesh, p, volume, triangles: mesh.indices!.length / 3, names: { faces: faces.kinds, edges: edges.kinds }, part: cutPart({ faces, edges }, mesh, surf), surfs: surfaces!.tables[0]!.surfs };
};
/** 베지에 토막 하나의 점 */
const bezier = (poles: readonly P[], t: number): P => (poles.length === 1 ? poles[0]! : bezier(poles.slice(1).map((q, i) => [poles[i]![0] * (1 - t) + q[0] * t, poles[i]![1] * (1 - t) + q[1] * t] as const), t));
/** 토막마다 잘게 나눈 점들 */
const walk = (degree: number, poles: readonly P[]): P[] => Array.from({ length: (poles.length - 1) / degree }, (_, j) => poles.slice(j * degree, (j + 1) * degree + 1)).flatMap((q) => Array.from({ length: 2001 }, (_, i) => bezier(q, i / 2000)));
/** 지붕 아래 넓이(x가 줄기만 하는 곡선) */
const under = walk(3, roof.poles).reduce((v, q, i, all) => (i ? v + ((all[i - 1]![0] - q[0]) * (all[i - 1]![1] + q[1])) / 2 : 0), 0);

const forms = [['민 곡면', undefined], ['u로 꺾인 B-스플라인 곡면', 'u'], ['v로 꺾인 B-스플라인 곡면', 'v']] as const;

describe('면 안에서 꺾인 곡면(562차)', () => {
  it.each(forms)('%s: 꺾인 자리 바로 곁의 점도 제 토막으로 되짚는다', (_, patch) => {
    const d = open((w) => arched(w, 30, roof, patch));
    const s = d.surfs.find((x) => x && !['plane'].includes((x as unknown as { kind: string }).kind))!;
    let checked = 0;
    for (const [k, t] of [[0, 0.5], [0, 0.9], [0, 0.98], [0, 0.99], [0, 0.999], [0, 1], [1, 0.001], [1, 0.01], [1, 0.1]] as const) {
      const [x, y] = bezier(roof.poles.slice(k * 3, k * 3 + 4), t);
      for (const near of [null, 1.01, 0.95]) {
        const hint = near === null ? null : patch === 'v' ? ([0.5, near] as const) : ([near, 0.5] as const);
        // 곡면은 부품의 자리(파일 좌표)에 있다
        const uv = s.project([x, y, 12], hint);
        const q = s.point(...uv);
        expect(Math.hypot(q[0] - x, q[1] - y, q[2] - 12)).toBeLessThan(1e-7);
        checked++;
      }
    }
    expect(checked).toBe(27);
  });

  it.each(forms)('%s: 화면 삼각형이 몇백 개이고(37만 개까지 불었다), 부피가 식과 같고, 꺾인 모서리의 두 쪽은 제 법선으로 칠한다', (_, patch) => {
    const d = open((w) => arched(w, 30, roof, patch));
    expect(d.triangles).toBeLessThan(400);
    expect(Math.abs(d.volume / (under * 30) - 1)).toBeLessThan(2e-3);
    let worst = 1;
    for (let i = 0; i < d.mesh.indices!.length; i += 3) {
      const [a, b, c] = [d.p(i), d.p(i + 1), d.p(i + 2)] as [number[], number[], number[]];
      const [e, f] = [b.map((v, k) => v - a[k]!), c.map((v, k) => v - a[k]!)] as [number[], number[]];
      const n = [e[1]! * f[2]! - e[2]! * f[1]!, e[2]! * f[0]! - e[0]! * f[2]!, e[0]! * f[1]! - e[1]! * f[0]!];
      for (let j = i; j < i + 3; j++) worst = Math.min(worst, n.reduce((v, x, k) => v + x * d.mesh.normals![d.mesh.indices![j]! * 3 + k]!, 0) / Math.hypot(...n));
    }
    // 삼각형과 꼭짓점 법선 사이가 30° 안
    expect(worst).toBeGreaterThan(Math.cos(Math.PI / 6));
  });

  it.each(forms)('%s: 단면이 한 고리로 닫히고 넓이가 식과 같다', (_, patch) => {
    const d = open((w) => arched(w, 30, roof, patch));
    const o = sectionOutline([d.part], { normal: [0, 0, 1], offset: 14 }, d.names)!;
    expect(o.loops).toHaveLength(1);
    expect(o.open).toBe(0);
    expect(Math.abs(o.loops[0]!.area - under)).toBeLessThan(0.01);
  });

  it('꺾인 자리가 있는 닫힌 윤곽을 면 하나로 민 것과, 꺾인 모선을 돌린 것도 같다', () => {
    // 뾰족한 데 셋(이음점도 하나)이 있는 닫힌 2차 스플라인
    const ring: P[] = [[14, 0], [4, 4], [-7, 12], [-3, 0], [-7, -12], [4, -4], [14, 0]];
    const tube = open((w) => {
      const [a, b] = [w.vertex([14, 0, 0]), w.vertex([14, 0, 30])];
      const [c0, c1] = [0, 30].map((z) => kinkCurve(w, ring.map(([x, y]) => [x, y, z] as const))) as [number, number];
      return capped(w, w.add('SURFACE_OF_LINEAR_EXTRUSION', `'',#${c0},#${w.add('VECTOR', `'',#${w.dir([0, 0, 1])},1.`)}`), [w.edge(a, a, c0), w.edge(b, b, c1), w.edge(a, b, w.line([14, 0, 0], [14, 0, 30]))], 30);
    });
    const area = walk(2, ring).reduce((v, q, i, all) => (i ? v + (all[i - 1]![0] * q[1] - all[i - 1]![1] * q[0]) / 2 : 0), 0);
    expect(tube.triangles).toBeLessThan(400);
    expect(Math.abs(tube.volume / (area * 30) - 1)).toBeLessThan(5e-3);
    expect(Math.abs(sectionOutline([tube.part], { normal: [0, 0, 1], offset: 9 }, tube.names)!.loops[0]!.area - area)).toBeLessThan(0.03);
    // 모선 (r, z)
    const side: P[] = [[8, 0], [14, 3], [5, 8], [13, 10], [6, 12], [12, 17], [8, 20]];
    const turned = open((w) => bottle(w, side));
    const volume = walk(2, side).reduce((v, q, i, all) => (i ? v + (Math.PI * (q[0] ** 2 + q[0] * all[i - 1]![0] + all[i - 1]![0] ** 2) * (q[1] - all[i - 1]![1])) / 3 : 0), 0);
    expect(turned.triangles).toBeLessThan(40000);
    expect(Math.abs(turned.volume / volume - 1)).toBeLessThan(5e-3);
  });

  it('매끈하게 이어진 겹친 매듭은 꺾임으로 보지 않는다: 두 베지에로 적은 포물선 지붕의 삼각형 수가 곡면이 하나일 때 그대로', () => {
    // 같은 포물선을 t = 1/2에서 나눈 것: (20, 10), (15, 20), (10, 20) | (5, 20), (0, 10)
    const whole = open((w) => arched(w, 30, undefined, 'u'));
    const split = open((w) => arched(w, 30, { degree: 2, poles: [[20, 10], [15, 20], [10, 20], [5, 20], [0, 10]], knots: [[0, 3], [0.5, 2], [1, 3]] }, 'u'));
    expect(split.triangles).toBe(whole.triangles);
    expect(split.mesh.positions.length).toBe(whole.mesh.positions.length);
  });

  it('곡면을 스친 삼각형 조각의 길이 한 점으로 오그라들면 그 조각만 빼고 나머지 단면은 그대로다(561차 — 오류로 멈췄다)', () => {
    const d = open((w) => arched(w, 30, undefined, 'u'));
    const clean = cutBodies([d.part], { normal: [0, 0, 1], offset: 14 }, d.names).bodies[0]!.loops;
    // 지붕 꼭대기 (10, 20)의 위아래로 0.02씩 걸친 폭 없는 삼각 통을 지붕 면의 삼각형으로 끼운다: 자른 길의 점이 모두 곡면의 한 점으로 옮겨 간다
    const T = d.part.faces!;
    const f = Array.from({ length: T.kinds.length }, (_, i) => i).find((i) => d.names.faces[T.kinds[i]!] === 'bspline')!;
    const base = d.mesh.positions.length / 3;
    const fin = [0, 1].flatMap((k) => [20, 20.02, 19.98].flatMap((y) => [10, y, 10 + 10 * k]));
    const wrap = [0, 1, 2].flatMap((i) => [i, (i + 1) % 3, i + 3, (i + 1) % 3, ((i + 1) % 3) + 3, i + 3]).map((i) => i + base);
    const end = T.triStart[f + 1]! * 3;
    const at = Array.from(d.mesh.indices!);
    const part: CutPart = {
      ...d.part,
      mesh: { ...d.mesh, positions: Float32Array.from([...d.mesh.positions, ...fin]), indices: Uint32Array.from([...at.slice(0, end), ...wrap, ...at.slice(end)]) },
      faces: { ...T, triStart: T.triStart.map((v, i) => (i > f ? v + 6 : v)) },
    };
    const loops = cutBodies([part], { normal: [0, 0, 1], offset: 14 }, d.names).bodies.flatMap((b) => b.loops);
    expect(loops).toHaveLength(1);
    expect(loops[0]!.area).toBeCloseTo(clean[0]!.area, 6);
  });
});
