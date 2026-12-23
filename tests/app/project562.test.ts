/**
 * 562차: 한 방향에서 본 투영도의 보이는 선 · 숨은 선(src/app/project.ts)과 그 DXF(projectdxf.ts · dxf.ts)를 답을 손으로 아는 합성 STEP으로 견준다(실제 CAD 파일 아님).
 * 앱이 투영도 워커에 넘기는 것과 같은 요청(projectRequest)을 구조화 복제해 넘기고, 저장한 글은 앱의 쓰기 코드를 쓰지 않는 읽개(tests/dxfread.ts)로 다시 읽는다.
 * 작은 무작위 모형은 앱과 다른 셈(tests/projectcheck.ts — 입체마다의 식)과 견준다
 */
import type { CameraState } from 'opencad-viewer3d';
import { dirToAngles } from 'opencad-viewer3d/camera';
import { describe, expect, it } from 'vitest';
import { stepEdgeIndex, stepFaceIndex } from '../../src/app/docmake';
import { projectNote, projectRequest, viewFrame } from '../../src/app/projectrun';
import { FRONT, projectionDxf, type ProjectHow, RIGHT, TOP } from '../../src/app/projectdxf';
import { packFaceSurfaces } from '../../src/facesurf';
import { stepToSceneDeferred } from '../../src/scene';
import { readDxf, type DxfEntity } from '../dxfread';
import { bottleBody, compare, cross, dot, Placed, randomBodies, roofBody, urn, type V } from '../projectcheck';
import { arched, bottle, extrude, pts, rect, rev, revolve, type Seg } from '../solids';
import { cube, cylinder, plateWithHole, sphere, StepText, torus, type P3 } from '../stepText';

const FROM = { front: [0, -1, 0], top: [0, 0, 1], right: [1, 0, 0], iso: [1, -1, 1] } as const;
const camera = (n: readonly number[]): CameraState => ({ target: [0, 0, 0], distance: 10, ...dirToAngles(n as V, 0), projection: 'perspective', fovY: 1 });
/** 카메라가 놓는 틀(오른쪽은 늘 수평) */
const frameOf = (n: readonly number[]): { X: V; Y: V; n: V } => viewFrame(camera(n));

const draw = (w: StepText, n: readonly number[], how: ProjectHow = 'view', touch: (id: number) => boolean = () => true) => {
  const { scene, surfaces } = stepToSceneDeferred(w.bytes(), { name: 'a.stp' });
  const d = { scene, products: [], faces: stepFaceIndex(scene), edges: stepEdgeIndex(scene) };
  const meshes = scene.meshes.filter((_, i) => touch(i));
  const steps: number[] = [];
  const r = projectionDxf(structuredClone({ ...projectRequest(d, meshes, camera(n), how), surfaces: packFaceSurfaces(surfaces) }), (done, total) => steps.push(done / total));
  const note = projectNote(r, how, meshes.length, scene.units);
  return { ...r, steps, note, raw: r.text!, dxf: r.text ? readDxf(r.text.replace(/^999\r\n.*\r\n/, '')) : null! };
};
const part = (make: (w: StepText) => number[], w: StepText = new StepText()): StepText => {
  const c = w.context();
  w.product('part', make(w), c);
  return w;
};
const round = (v: number): number => Number(v.toFixed(3)) + 0;
const at2 = (p: readonly number[]): string => p.map(round).join();
/** 도형 하나를 「층 도형 자리」로(끝점은 차례 없이) */
const say = (e: DxfEntity): string => {
  const v = (k: number): number => e.c.get(k)![0]!;
  const ends = e.ends ? ` ${e.ends.map(at2).sort().join(' → ')}` : '';
  const core = e.type === 'LINE' ? '' : e.type === 'SPLINE' ? ` ${v(71)}차` : ` ${at2([v(10), v(20)])} ${round(e.type === 'ELLIPSE' ? Math.hypot(v(11), v(21)) : v(40))}${e.type === 'ELLIPSE' ? `/${round(Math.hypot(v(11), v(21)) * v(40))}` : ''}`;
  return `${e.layer[0]} ${e.type}${core}${ends}`;
};
const lines = (x: { dxf: { entities: DxfEntity[] } }): string[] => x.dxf.entities.map(say).sort();
const circle = (r: number): Seg[] => [{ p: [r, 0], arc: [0, 0, true] }, { p: [-r, 0], arc: [0, 0, true] }];

describe('562차 투영도: 손으로 아는 모양', () => {
  it('정육면체는 비스듬히 보면 보이는 모서리 아홉과 숨은 모서리 셋, 앞에서 보면 네모 하나', () => {
    const w = part((q) => [cube(q, 10).solid]);
    const iso = draw(w, FROM.iso);
    expect(iso.lines).toEqual([9, 0, 3]);
    const long = iso.dxf.entities.map((e) => Math.hypot(e.at[1]![0] - e.at[0]![0], e.at[1]![1] - e.at[0]![1]));
    expect(long).toEqual(Array(12).fill(expect.closeTo(10 * Math.sqrt(2 / 3), 7)));
    // 숨은 셋은 한 꼭짓점에서 만난다
    const far = iso.dxf.entities.filter((e) => e.layer === 'HIDDEN').flatMap((e) => e.at.map(at2));
    expect(new Set(far).size).toBe(4);
    expect(lines(draw(w, FROM.front))).toEqual(['V LINE 0,0 → 0,10', 'V LINE 0,0 → 10,0', 'V LINE 0,10 → 10,10', 'V LINE 10,0 → 10,10']);
  });

  it('구멍에 꼭 끼운 핀: 끼인 데는 숨고 나온 데는 보이며, 맞닿은 두 부품의 겹친 선은 한 번만', () => {
    const w = part((q) => [extrude(q, [rect(-10, -10, 10, 10), rev(circle(4))], 0, 6), revolve(q, pts([0, -3], [4, -3], [4, 12], [0, 12]))]);
    expect(lines(draw(w, FROM.front))).toEqual(
      ['H LINE 14,3 → 14,9', 'H LINE 6,3 → 6,9', 'V LINE 0,3 → 0,9', 'V LINE 0,3 → 20,3', 'V LINE 0,9 → 20,9', 'V LINE 20,3 → 20,9', 'V LINE 14,0 → 6,0', 'V LINE 6,0 → 6,3', 'V LINE 14,15 → 6,15', 'V LINE 6,15 → 6,9', 'V LINE 14,0 → 14,3', 'V LINE 14,15 → 14,9'].sort(),
    );
    expect(lines(draw(w, FROM.top))).toEqual(['V CIRCLE 10,10 4', 'V LINE 0,0 → 0,20', 'V LINE 0,0 → 20,0', 'V LINE 0,20 → 20,20', 'V LINE 20,0 → 20,20']);
    const iso = lines(draw(w, FROM.iso));
    // 원은 가로 4 · 세로 4/√3의 타원, 판 윗면의 구멍은 앞쪽 반만 보인다
    expect(iso.filter((x) => x.includes('ELLIPSE') && x.startsWith('V'))).toHaveLength(2);
    expect(iso.filter((x) => x.includes('ELLIPSE') && x.startsWith('H'))).toHaveLength(3);
    expect(iso.filter((x) => x.includes('ELLIPSE')).every((x) => x.includes(' 4/2.309'))).toBe(true);
  });

  // 전: 한 면이 앞뒤를 다 맡으면 뒤쪽 모서리를 가리는 앞쪽 삼각형도 제 면이라며 봐주어, 두께가 크기의 1%보다 얇은 판은 숨은 모서리까지 모두 보임으로 나왔다
  it('면 하나로 적힌 그물 얇은 판도 뒤쪽 모서리는 숨는다', () => {
    const at = Array.from({ length: 8 }, (_, i) => `(${i & 1 ? 200 : 0}.,${i & 2 ? 100 : 0}.,${i & 4 ? 1 : 0}.)`);
    const w = new StepText();
    const list = w.add('COORDINATES_LIST', `'',8,(${at.join()})`);
    const tris = [[1, 3, 4, 2], [5, 6, 8, 7], [1, 2, 6, 5], [3, 7, 8, 4], [1, 5, 7, 3], [2, 4, 8, 6]].map(([a, b, c, d]) => `(${a},${b},${c}),(${a},${c},${d})`);
    const face = w.add('TRIANGULATED_FACE', `'',#${list},8,(),$,(),(${tris.join()})`);
    w.product('part', [w.add('TESSELLATED_SOLID', `'',(#${face}),$`)], w.context(), 'TESSELLATED_SHAPE_REPRESENTATION');
    const got = lines(draw(w, FROM.iso));
    expect([got.length, got.filter((x) => x.startsWith('H')).length]).toEqual([12, 3]);
  });

  it('매끈하게 이어진 모서리는 보일 때만 TANGENT에, 뒤에 가리면 그리지 않는다', () => {
    const fillet: Seg[] = [{ p: [0, 0] }, { p: [20, 0] }, { p: [20, 6], arc: [16, 6, true] }, { p: [16, 10] }, { p: [0, 10] }];
    const w = part((q) => [extrude(q, [fillet], 0, 8)]);
    expect(draw(w, FROM.top).lines).toEqual([5, 0, 0]);
    expect(lines(draw(w, FROM.right))).toEqual(['T LINE 6,0 → 6,8', 'V LINE 0,0 → 0,8', 'V LINE 0,0 → 10,0', 'V LINE 0,8 → 10,8', 'V LINE 10,0 → 10,8']);
    // 왼쪽에서 보면 둥근 데가 뒤로 숨는다
    expect(draw(w, [-1, 0, 0]).lines).toEqual([4, 0, 0]);
  });

  it('원기둥 · 구 · 원환의 윤곽선: 이음선은 그리지 않고, 원환은 옆에서 원과 접선, 비스듬히는 맞춘 곡선', () => {
    expect(lines(draw(part((q) => [cylinder(q, 5, 20)]), FROM.front))).toEqual(['V LINE 0,0 → 0,20', 'V LINE 0,0 → 10,0', 'V LINE 0,20 → 10,20', 'V LINE 10,0 → 10,20']);
    expect(lines(draw(part((q) => [sphere(q, 7)]), [0.3, -0.5, 0.8]))).toEqual(['V CIRCLE 7,7 7']);
    const w = part((q) => [torus(q, 20, 5)]);
    expect(lines(draw(w, FROM.top))).toEqual(['V CIRCLE 25,25 15', 'V CIRCLE 25,25 25']);
    // 옆: 바깥 반원 둘은 보이고 안쪽 반원 둘은 숨는다. 위아래 접선이 잇는다
    expect(lines(draw(w, FROM.front))).toEqual(['H ARC 45,5 5 45,0 → 45,10', 'H ARC 5,5 5 5,0 → 5,10', 'V ARC 45,5 5 45,0 → 45,10', 'V ARC 5,5 5 5,0 → 5,10', 'V LINE 45,0 → 5,0', 'V LINE 45,10 → 5,10'].sort());
    // 비스듬히: 윤곽선은 가운데 원을 본 타원에서 늘 관 반지름만큼 떨어져 있다. 말한 차이를 넘지 않는다
    const iso = draw(w, FROM.iso);
    expect([iso.fair.n > 0, iso.bent.n]).toEqual([true, 0]);
    expect(iso.fair.sag).toBeLessThanOrEqual(1.1e-3);
    const c = [iso.size[0] / 2, iso.size[1] / 2];
    const oval = Array.from({ length: 20001 }, (_, i) => [20 * Math.cos((i * Math.PI) / 10000), (20 / Math.sqrt(3)) * Math.sin((i * Math.PI) / 10000)] as const);
    let [most, count] = [0, 0];
    for (const e of iso.dxf.entities.filter((x) => x.type === 'SPLINE'))
      for (const p of e.at.filter((_, i) => i % 40 === 7)) {
        const d = oval.reduce((v, q) => Math.min(v, Math.hypot(p[0] - c[0]! - q[0], p[1] - c[1]! - q[1])), Infinity);
        most = Math.max(most, Math.abs(d - 5));
        count++;
      }
    expect(count).toBeGreaterThan(30);
    expect(most).toBeLessThanOrEqual(iso.fair.sag + 1e-6);
  });

  it('조립에 놓인 같은 부품들은 그 자리에 바로 그린 것과 같다', () => {
    const w = new StepText();
    const c = w.context();
    const top = w.product('asm', [], c);
    const rod = w.product('rod', [cylinder(w, 3, 10)], c);
    const poses: [V, V, V][] = [[[0, 0, 0], [0, 0, 1], [1, 0, 0]], [[10, 5, 2], [1, 0, 0], [0, 1, 0]], [[4, 6, 1], [0.6, 0, 0.8], [0, 1, 0]]];
    poses.forEach(([o, z, x], i) => w.place(top, rod, w.ax2(o, z, x), `자리-${i}`));
    const q = new Placed();
    const solids = poses.map(([o, z, x]) => {
      const y = cross(z, x);
      q.m = [0, 1, 2].map((k): P3 => [x[k]!, y[k]!, z[k]!]);
      q.o = o;
      return cylinder(q, 3, 10);
    });
    q.m = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    q.o = [0, 0, 0];
    q.product('p', solids, q.context());
    const n = [1, -2, 1.5];
    const got = lines(draw(w, n));
    expect(got.length).toBeGreaterThan(12);
    expect(got).toEqual(lines(draw(q, n)));
    // 하나를 빼면 그것이 가리던 선이 드러난다: 뺀 것은 그리지도 가리지도 않는다
    const two = draw(w, n, 'view', (i) => i !== 1);
    expect(two.note.notes[0]).toContain('부품 2개');
    expect(lines(two)).not.toEqual(got);
  });

  it('자유 곡면 윗면의 윤곽선: 앞에서 본 높이가 안쪽 가장 높은 자리의 값이고 뾰족하게 도는 데도 꺾은선이 되지 않는다', () => {
    // 윗면 z = Σ Bi(x/15) Bj(y/20) H[i][j], 앞에서 보면 x마다 y에 대해 가장 큰 값
    const H = [[5, 20, 16], [20, 17, 19], [20, 15, 12]];
    const [a, b] = [15, 20];
    const B = (t: number): number[] => [(1 - t) ** 2, 2 * t * (1 - t), t * t];
    const f = (x: number, y: number): number => B(x / a).reduce((s, p, i) => s + B(y / b).reduce((v, r, j) => v + p * r * H[i]![j]!, 0), 0);
    const w = part((q) => {
      const curve = (p: P3[]): number => q.add('B_SPLINE_CURVE_WITH_KNOTS', `'',2,(${p.map((v) => `#${q.pt(v)}`).join(',')}),.UNSPECIFIED.,.F.,.F.,(3,3),(0.,1.),.UNSPECIFIED.`);
      const at: [number, number][] = [[0, 0], [a, 0], [a, b], [0, b]];
      const next = (i: number): [number, number] => at[(i + 1) % 4]!;
      const [lo, hi] = [at.map(([x, y]) => q.vertex([x, y, 0])), at.map(([x, y]) => q.vertex([x, y, f(x, y)]))];
      const bottom = at.map((p, i) => q.edge(lo[i]!, lo[(i + 1) % 4]!, q.line([...p, 0], [...next(i), 0])));
      const up = at.map((p, i) => q.edge(lo[i]!, hi[i]!, q.line([...p, 0], [...p, f(...p)])));
      const pole = (i: number, j: number): P3 => [(a * i) / 2, (b * j) / 2, H[i]![j]!];
      const rim = [[pole(0, 0), pole(1, 0), pole(2, 0)], [pole(2, 0), pole(2, 1), pole(2, 2)], [pole(2, 2), pole(1, 2), pole(0, 2)], [pole(0, 2), pole(0, 1), pole(0, 0)]].map((p, i) => q.edge(hi[i]!, hi[(i + 1) % 4]!, curve(p)));
      const patch = q.add('B_SPLINE_SURFACE_WITH_KNOTS', `'',2,2,(${[0, 1, 2].map((i) => `(${[0, 1, 2].map((j) => `#${q.pt(pole(i, j))}`).join(',')})`).join(',')}),.UNSPECIFIED.,.F.,.F.,.F.,(3,3),(3,3),(0.,1.),(0.,1.),.UNSPECIFIED.`);
      const walls = [q.plane([0, 0, 0], [0, -1, 0]), q.plane([a, 0, 0], [1, 0, 0], [0, 1, 0]), q.plane([0, b, 0], [0, 1, 0]), q.plane([0, 0, 0], [-1, 0, 0], [0, 1, 0])];
      return [
        q.solid(
          [
            ...at.map((_, i) => q.face([q.bound(q.loop([q.oe(bottom[i]!, true), q.oe(up[(i + 1) % 4]!, true), q.oe(rim[i]!, false), q.oe(up[i]!, false)]))], walls[i]!)),
            q.face([q.bound(q.loop([...bottom].reverse().map((e) => q.oe(e, false))))], q.plane([0, 0, 0], [0, 0, -1])),
            q.face([q.bound(q.loop(rim.map((e) => q.oe(e, true))))], patch),
          ],
          '',
        ),
      ];
    });
    const r = draw(w, FROM.front);
    expect([r.fair.n, r.bent.n]).toEqual([1, 0]);
    let count = 0;
    let most = 0;
    for (const e of r.dxf.entities.filter((x) => x.type === 'SPLINE' && x.c.get(71)![0] === 3))
      for (const [x, z] of e.at) {
        const top = Array.from({ length: 2001 }, (_, i) => f(Math.min(a, Math.max(0, x)), (b * i) / 2000)).reduce((m, v) => Math.max(m, v), 0);
        most = Math.max(most, Math.abs(top - z));
        count++;
      }
    expect(count).toBeGreaterThan(700);
    // 셈의 눈금(20/2000)까지: 가장 높은 자리 곁은 평평해 1e-4보다 작다
    expect(most).toBeLessThanOrEqual(r.fair.sag + 1e-4);
  });

  it('대칭인 포물선 지붕을 끝 모서리의 평면 안에서 보면 되돌아가는 꼭대기까지 그린다', () => {
    const w = part((q) => [arched(q, 30)]);
    expect(lines(draw(w, FROM.right))).toEqual(['V LINE 0,0 → 0,30', 'V LINE 0,0 → 20,0', 'V LINE 0,30 → 20,30', 'V LINE 10,0 → 10,30', 'V LINE 20,0 → 20,30']);
  });

  it('면 안에서 꺾인 자유 곡면: 파일의 모서리가 아니어도 뾰족한 선은 그리고, 그 선에서 엉뚱한 윤곽선이 나오지 않는다', () => {
    // (10, 17)에서 꺾인 지붕. 토막마다 높이가 줄거나 늘기만 해 옆에서 본 윤곽은 꼭대기뿐이다
    const roof = { degree: 3, poles: [[20, 10], [18, 15], [15, 12], [10, 17], [6, 10], [2, 14], [0, 10]], knots: [[0, 4], [1, 3], [2, 4]] } as const;
    for (const patch of [undefined, 'u', 'v'] as const) {
      const w = part((q) => [arched(q, 30, roof, patch)]);
      const box = (x: number): string[] => [`V LINE 0,0 → 0,30`, `V LINE 0,0 → ${x},0`, `V LINE 0,30 → ${x},30`, `V LINE ${x},0 → ${x},30`];
      expect.soft(lines(draw(w, FROM.right)), patch).toEqual([...box(17), 'V LINE 10,0 → 10,30'].sort());
      expect.soft(lines(draw(w, FROM.front)), patch).toEqual([...box(20), 'H LINE 10,0 → 10,30'].sort());
    }
  });

  // 모선 (r, z)와, 고리로 그릴 조절점, 비스듬히 볼 높이(도). 둘째는 한 번만 꺾이고(20°) 다른 이음은 접선이 이어지되 곡률이 끊겨 윤곽선만 꺾인다.
  // 셋째는 꺾인 고리에 접하며 끝나는 윤곽선이 고리의 화면 변과 참 원호 사이의 틈으로 새어 보임으로 나오던 병
  it.each([
    ['두 번 꺾인 병', [[8, 0], [14, 4], [5, 8], [13, 10], [6, 12], [12, 16], [8, 20]], [0, 2, 4, 6], null, 20],
    ['곡률만 끊긴 이음이 있는 병', [[8, 0], [8, 3.25], [8, 6.5], [7, 9.25], [7, 12], [7, 14.5], [8, 17]], [0, 2, 6], ['V LINE 0,0 → 0,6.5', 'V LINE 16,0 → 16,6.5'], 20],
    ['한 번 꺾인 병', [[8, 0], [6, 6.125], [12, 12.25], [7, 17.125], [8, 22]], [0, 2, 4], null, 40],
  ] as const)('%s: 꺾인 고리는 선으로, 윤곽선은 토막마다 끝이 맞는 스플라인으로 식과 같고, 가려진 데가 새지 않는다', (_, side, ridges, walls, tilt) => {
    const w = part((q) => [bottle(q, side)]);
    const body = bottleBody(side, ridges);
    const { X, Y, n } = frameOf([0, -Math.cos((tilt * Math.PI) / 180), Math.sin((tilt * Math.PI) / 180)]);
    const r = draw(w, n);
    expect(r.bent.n).toBe(0);
    const all = body.lines(n).flatMap((l) => Array.from({ length: 2881 }, (_x, i) => l.at(i / 2880)));
    const lo = [X, Y].map((d) => all.reduce((v, p) => Math.min(v, dot(p, d)), Infinity)) as [number, number];
    const s = compare([body], r.dxf.entities, lo, X, Y, n, r.fair.sag + 6e-4);
    expect(s.bad).toEqual([]);
    expect(s.shown).toBeGreaterThan(90);
    expect(s.gone).toBeGreaterThan(20);
    expect(s.back).toBeGreaterThan(40);
    if (!walls) return;
    // 앞에서 보면 고리는 저마다 한 줄(가장 큰 반지름은 8)
    const front = draw(w, FROM.front);
    expect(lines(front).filter((x) => x.startsWith('V LINE'))).toEqual(ridges.map((i) => `V LINE ${[-1, 1].map((k) => at2([8 + k * side[i]![0], side[i]![1]])).sort().join(' → ')}`).concat(walls).sort());
    expect(front.dxf.entities.filter((e) => e.type === 'LWPOLYLINE')).toHaveLength(0);
  });

  it('세 토막 지붕을 비스듬히: 꺾임 선에 붙은 가는 삼각형에서 멀리 뒤집힌 자리까지 가 만난 것을 가림으로 읽지 않는다', () => {
    const poles = [[20, 10], [18, 6], [16, 17], [14, 18], [12, 16], [10, 7], [8, 14], [5.333333, 14], [2.666667, 17], [0, 10]] as const;
    const w = part((q) => [arched(q, 24, { degree: 3, poles, knots: [[0, 4], [1, 3], [2, 3], [3, 4]] })]);
    const { X, Y, n } = frameOf([0.585, 0.579, 0.567]);
    const body = roofBody(3, poles, 24, [3, 6]);
    const r = draw(w, n);
    const lo = [X, Y].map((d) => body.lines(n).flatMap((l) => Array.from({ length: 1441 }, (_, i) => dot(l.at(i / 1440), d))).reduce((v, x) => Math.min(v, x), Infinity)) as [number, number];
    const s = compare([body], r.dxf.entities, lo, X, Y, n, Math.max(r.fair.sag, r.bent.sag) + 6e-4);
    expect(s.bad).toEqual([]);
    expect(s.shown).toBeGreaterThan(140);
    expect(s.gone).toBeGreaterThan(50);
    expect(s.back).toBeGreaterThan(90);
  });

  it('위에서 본 두 원이 겹친 자리: 앞의 원기둥에 가린 만큼만 숨은 원호로 나뉜다', () => {
    const w = part((q) => {
      const p = q as Placed;
      const put = (o: P3, prof: Seg[]): number => ((p.o = o), revolve(p, prof));
      const all = [put([11, 28, 0], pts([0, 0], [5, 0], [0, 28])), put([0, 20, 15], pts([0, 0], [6, 0], [6, 27], [0, 27])), put([11, 19, 17], pts([0, 0], [6, 0], [6, 15], [0, 15]))];
      p.o = [0, 0, 0];
      return all;
    }, new Placed());
    // 중심 (11, 28) r 5 와 (11, 19) r 6: 만나는 자리 y = 19 + (81 + 36 − 25) / 18
    const y = 19 + 92 / 18;
    const x = Math.sqrt(36 - (92 / 18) ** 2);
    const got = lines(draw(w, FROM.top));
    // 가장 왼쪽은 원기둥(-6), 가장 아래는 13
    const cut = [at2([17 - x, y - 13]), at2([17 + x, y - 13])].sort().join(' → ');
    expect(got.filter((s) => s.includes(' 17,15 5'))).toEqual([`H ARC 17,15 5 ${cut}`, `V ARC 17,15 5 ${cut}`]);
    expect(got.filter((s) => s.startsWith('V CIRCLE'))).toEqual(['V CIRCLE 6,7 6']);
    expect(got).toHaveLength(5);
  });
});

describe('562차 투영도: 겹친 선', () => {
  it('한 줄에 겹친 두 선의 보임과 숨음이 가운데서 바뀌어도 보이는 길이가 끊기지 않는다', () => {
    // 뒤의 병(반지름 10 → 7, 허리가 가늘다)의 밑면은 옆에서 한 줄이고, 앞의 병은 그보다 위에 있어 온전히 보인다
    const w = part((q) => {
      const p = q as Placed;
      p.o = [22, 17, 20];
      const back = urn(p, [10, 4, 7], 25);
      p.o = [28, 17, 28];
      const front = urn(p, [9, 13, 4], 28);
      p.o = [0, 0, 0];
      return [back, front];
    }, new Placed());
    const spans = (v: number): [number, number][] =>
      draw(w, FROM.right)
        .dxf.entities.filter((e) => e.layer === 'VISIBLE' && e.type === 'LINE' && e.at.every((p) => Math.abs(p[1] - v) < 1e-6))
        .map((e): [number, number] => [Math.min(e.at[0]![0], e.at[1]![0]), Math.max(e.at[0]![0], e.at[1]![0])])
        .sort((a, b) => a[0] - b[0]);
    const joined = spans(0).reduce<[number, number][]>((v, x) => (v.length && x[0] <= v.at(-1)![1] + 1e-6 ? [...v.slice(0, -1), [v.at(-1)![0], Math.max(v.at(-1)![1], x[1])]] : [...v, x]), []);
    expect(joined.map(([a, b]) => b - a)).toEqual([expect.closeTo(20, 6)]);
  });
});

describe('562차 투영도: DXF 파일', () => {
  it('도면층 셋의 색 · 선종류 · 굵기와, 도면 크기에 맞춘 끊긴 선 길이', () => {
    const { raw, dxf } = draw(part((q) => [plateWithHole(q)]), FROM.iso);
    const layer = (name: string): string[] => {
      const rows = raw.split('\r\n');
      const i = rows.findLastIndex((v, k) => v === name && rows[k - 1] === '  2' && rows[k + 1]?.trim() === '70');
      return ['62', '6', '370'].map((c) => rows[rows.findIndex((v, k) => k > i && v.trim() === c) + 1]!.trim());
    };
    expect(dxf.layers).toEqual(['0', 'VISIBLE', 'TANGENT', 'HIDDEN']);
    expect([layer('VISIBLE'), layer('TANGENT'), layer('HIDDEN')]).toEqual([['7', 'Continuous', '50'], ['8', 'Continuous', '25'], ['8', 'HIDDEN', '25']]);
    // 숨은 것이 먼저, 보이는 것이 나중에(위에 그려진다)
    const order = dxf.entities.map((e) => ['HIDDEN', 'TANGENT', 'VISIBLE'].indexOf(e.layer));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(new Set(dxf.handles).size).toBe(dxf.handles.length);
    expect(dxf.owners.filter((o) => o !== '0' && !dxf.handles.includes(o))).toEqual([]);
    // 끊긴 선의 무늬는 6.35 · 3.175이고 배율은 A3에 맞춘 것
    expect(raw).toMatch(/Hidden __ __ __ __\r\n 72\r\n65\r\n 73\r\n2\r\n 40\r\n9\.525\r\n 49\r\n6\.35\r\n 74\r\n0\r\n 49\r\n-3\.175\r\n 74\r\n0\r\n/);
  });

  it.each([
    ['third', [0, 1], [1, 0]],
    ['first', [0, -1], [-1, 0]],
  ] as const)('앞 · 위 · 오른쪽 세 그림의 자리(%s): 위는 가로를, 오른쪽은 높이를 앞과 맞춘다', (how, up, side) => {
    // 가로 40 · 세로 20 · 높이 10. 앞에서 본 왼쪽 아래와 오른쪽 위에 표시가 될 만큼 다른 구멍
    const w = part((q) => [extrude(q, [rect(0, 0, 40, 20)], 0, 6), extrude(q, [rect(0, 0, 10, 5)], 6, 10)]);
    const three = draw(w, FROM.iso, how);
    const one = (n: readonly number[]): string[] => lines(draw(w, n));
    const gap = 0.15 * 40;
    expect(three.size).toEqual([expect.closeTo(40 + gap + 20, 9), expect.closeTo(10 + gap + 20, 9)]);
    // 앞에서 본 그림의 왼쪽 아래
    const [fx, fy] = [side[0] > 0 ? 0 : 20 + gap, up[1] > 0 ? 0 : 20 + gap];
    const box = (x0: number, y0: number, x1: number, y1: number): string[] =>
      three.dxf.entities.filter((e) => e.at.every(([x, y]) => x > x0 - 1e-6 && x < x1 + 1e-6 && y > y0 - 1e-6 && y < y1 + 1e-6)).map((e) => say({ ...e, ends: e.ends!.map(([x, y]) => [x - x0, y - y0]) as never })).sort();
    const views = [box(fx, fy, fx + 40, fy + 10), box(fx, up[1] > 0 ? 10 + gap : 0, fx + 40, up[1] > 0 ? 30 + gap : 20), box(side[0] > 0 ? 40 + gap : 0, fy, side[0] > 0 ? 60 + gap : 20, fy + 10)];
    expect(views).toEqual([one(FROM.front), one(FROM.top), one(FROM.right)]);
    expect(views.reduce((v, x) => v + x.length, 0)).toBe(three.dxf.entities.length);
    expect(three.note.notes[1]).toBe(`크기는 앞·위·오른쪽에서 본 세 그림을 제${how === 'third' ? 3 : 1}각법으로 놓은 전체입니다.`);
    expect(three.raw).toMatch(new RegExp(`^999\\r\\nOpenCAD STEP projection: front, top, right \\(${how}-angle\\)\\r\\n`));
  });

  it('표준 뷰의 틀은 카메라가 그 방향일 때와 같고 찌꺼기가 없다. 인치 파일은 인치 그대로', () => {
    expect([frameOf(FROM.front), frameOf(FROM.top), frameOf(FROM.right)].map((f) => JSON.stringify(f, (_, v: unknown) => (v === 0 ? 0 : v)))).toEqual([FRONT, TOP, RIGHT].map((f) => JSON.stringify(f)));
    const w = new StepText();
    const c = w.context('inch');
    w.product('part', [cube(w, 2).solid], c);
    const r = draw(w, FROM.front);
    expect(r.note.notes[0]).toBe('투영도를 DXF로 저장했습니다: 부품 1개 · 보이는 선 4개 · 숨은 선 0개 · 크기 2 × 2 in.');
    expect([r.dxf.header.get('$INSUNITS')?.trim(), r.dxf.header.get('$MEASUREMENT')?.trim(), r.note.tail]).toEqual(['1', '0', '-view.dxf']);
  });

  it('맞춘 곡선은 수와 차이를 파일 머리와 알림에 적고, 나아간 만큼은 늘기만 한다', () => {
    const r = draw(part((q) => [torus(q, 20, 5)]), [1, -2, 1.4]);
    expect(r.fair.n).toBeGreaterThan(0);
    expect(r.raw).toMatch(/^999\r\nOpenCAD STEP projection: one view; \d curve\(s\) written as cubic splines, max deviation 0\.00\d+ mm\r\n/);
    expect(r.note.notes[1]).toMatch(/^곡선 \d개는 원이나 타원이 아니어서 3차 스플라인으로 적었습니다\(곡선과의 차이 0\.00\d+ mm 이하\)\.$/);
    expect(r.steps.length).toBeGreaterThan(3);
    expect(r.steps.every((v, i) => v <= 1 && (!i || v >= r.steps[i - 1]!))).toBe(true);
    expect(projectNote({ text: null, size: [0, 0], lines: [0, 0, 0], fair: { n: 0, sag: 0 }, bent: { n: 0, sag: 0 } }, 'view', 1, 'mm').notes).toEqual(['이 방향에서 그릴 선이 없어 저장하지 않았습니다.']);
  });
});

describe('562차 투영도: 작은 무작위 모형을 입체의 식과 견줌', () => {
  const sets: [name: string, seeds: number[], kinds: string[], most: number, grid: boolean, least: [number, number, number]][] = [
    // 3037: 납작한 타원 끝의 만남을 놓쳐 숨은 데가 보임으로 나오던 모형
    ['상자 · 원기둥 · 구, 아무 자리', [3001, 3002, 3003, 3004, 3005, 3006, 3007, 3037], ['상자', '원기둥', '구'], 5, false, [700, 350, 800]],
    ['상자 · 원기둥 · 구, 면과 모서리가 맞닿는 격자 자리', [2005, 2006, 2007, 2008, 2009, 2010, 2011, 2012, 2013, 2014, 2015, 2016], ['상자', '원기둥', '구'], 5, true, [700, 150, 450]],
    ['구멍 상자 · 원뿔 · 원뿔대 · 원기둥', [4001, 4002, 4003, 4004, 4005, 4006, 4007, 4008], ['구멍 상자', '원뿔', '원뿔대', '원기둥'], 3, false, [700, 450, 800]],
  ];
  it.each(sets)('%s', (_, seeds, kinds, most, grid, least) => {
    const sum = [0, 0, 0];
    for (const seed of seeds) {
      const { w, bodies, n } = randomBodies(seed, kinds, most, grid);
      const { X, Y, n: back } = frameOf(n);
      expect(dot(back, n)).toBeCloseTo(1, 12);
      const r = draw(w, n);
      // DXF는 왼쪽 아래를 원점으로 옮긴다: 입체의 선에서 가장 왼쪽 · 아래를 다시 구해 맞춘다
      const pts2 = bodies.flatMap((b) => b.lines(back).flatMap((l) => Array.from({ length: l.round ? 2881 : 2 }, (_x, i) => l.at(i / (l.round ? 2880 : 1)))));
      const lo = [X, Y].map((d) => pts2.reduce((v, p) => Math.min(v, dot(p, d)), Infinity)) as [number, number];
      const s = compare(bodies, r.dxf.entities, lo, X, Y, back);
      expect(s.bad, `씨 ${seed}`).toEqual([]);
      [s.shown, s.gone, s.back].forEach((v, i) => (sum[i]! += v));
    }
    sum.forEach((v, i) => expect(v).toBeGreaterThan(least[i]!));
  });
});
