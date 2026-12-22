/** 558차: 답을 손으로 아는 면 · 윤곽 STEP 글과, 해석한 장면의 면들(고른 면 시험 — facedxf558 · facefacts558) */
import type { Mesh3d } from 'opencad-viewer3d/types';
import { stepEdgeIndex, stepFaceIndex } from '../src/app/docmake';
import { faceDetails, type FacePick } from '../src/app/faces';
import { stepToScene } from '../src/scene';
import { StepText, type P3 } from './stepText';

/** 좌표와 방향을 소수 몇 자리로 적는 글쓴이(실제 파일의 반올림) */
export class Rounded extends StepText {
  constructor(private at = 3, private way = 6) {
    super();
  }
  override pt(p: P3): number {
    return super.pt(p.map((v) => Number(v.toFixed(this.at))) as P3);
  }
  override dir(p: P3): number {
    return super.dir(p.map((v) => Number(v.toFixed(this.way))) as P3);
  }
}

export const open = (w: StepText, touch: (m: Mesh3d) => Mesh3d = (m) => m) => {
  const s = stepToScene(w.bytes(), { name: 'a.stp' });
  const scene = { ...s, meshes: s.meshes.map(touch) };
  const [faces, edges] = [stepFaceIndex(scene), stepEdgeIndex(scene)];
  const all = scene.meshes.flatMap((m) => {
    const t = faces!.tables[faces!.tableOf.get(m.id)!]!;
    return Array.from({ length: t.kinds.length }, (_, f) => faceDetails(m, t, f, faces!.kinds)!).filter(Boolean);
  });
  return { scene, faces, edges, all };
};
/** 법선이 n인 가장 넓은 평평한 면 */
export const facing = (all: FacePick[], n: P3): FacePick => all.filter((f) => f.normal && f.normal.every((v, k) => Math.abs(v - n[k]!) < 1e-3)).sort((a, b) => b.area - a.area)[0]!;
export const one = (make: (w: StepText) => number, w = new StepText(), unit: 'mm' | 'inch' = 'mm') => {
  const c = w.context(unit);
  w.product('part', [make(w)], c);
  return open(w);
};

/** 평면 (o, z, x) 위의 면 하나짜리 껍질. 고리의 토막마다 곡선 개체와 끝점(2D)을 반시계 방향으로 준다. 첫 고리가 바깥이고 나머지(구멍)는 거꾸로 돌린다 */
export type Curve = { to: [number, number]; make?: (w: StepText, at: (p: [number, number]) => P3, ax: (o: [number, number], turn?: number) => number) => number; same?: boolean };
export const sheet = (w: StepText, loops: { from: [number, number]; curves: Curve[]; wrong?: true }[], o: P3 = [0, 0, 0], z: P3 = [0, 0, 1], x: P3 = [1, 0, 0]): number => {
  const y: P3 = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
  const at = ([u, v]: [number, number]): P3 => [0, 1, 2].map((k) => o[k]! + u * x[k]! + v * y[k]!) as P3;
  const ax = (c: [number, number], turn = 0): number => w.ax2(at(c), z, [0, 1, 2].map((k) => Math.cos(turn) * x[k]! + Math.sin(turn) * y[k]!) as P3);
  const bounds = loops.map(({ from, curves, wrong }, k) => {
    const first = w.vertex(at(from));
    let v = first;
    let p = from;
    const oes = curves.map((c, i) => {
      const to = i === curves.length - 1 ? first : w.vertex(at(c.to));
      const e = w.edge(v, to, c.make ? c.make(w, at, ax) : w.line(at(p), at(c.to)), c.same ?? true);
      v = to;
      p = c.to;
      return e;
    });
    return w.bound(w.loop(k && !wrong ? oes.reverse().map((e) => w.oe(e, false)) : oes.map((e) => w.oe(e, true))), k === 0);
  });
  return w.add('SHELL_BASED_SURFACE_MODEL', `'',(#${w.add('OPEN_SHELL', `'',(#${w.face(bounds, w.plane(o, z, x))})`)})`);
};
export const lines = (...p: [number, number][]): { from: [number, number]; curves: Curve[] } => ({ from: p[0]!, curves: [...p.slice(1), p[0]!].map((to) => ({ to })) });
export const bspline = (deg: number, poles: [number, number][], knots: [number, number][], closed = false): Curve['make'] => (w, at) =>
  w.add('B_SPLINE_CURVE_WITH_KNOTS', `'',${deg},(${poles.map((p) => `#${w.pt(at(p))}`).join(',')}),.UNSPECIFIED.,${closed ? '.T.' : '.F.'},.F.,(${knots.map((k) => k[1]).join(',')}),(${knots.map((k) => `${k[0].toFixed(6)}`).join(',')}),.UNSPECIFIED.`);
export const surface = (make: (w: StepText) => number, w = new StepText()) => {
  const c = w.context();
  w.product('sheet', [make(w)], c, 'MANIFOLD_SURFACE_SHAPE_REPRESENTATION');
  return open(w);
};
