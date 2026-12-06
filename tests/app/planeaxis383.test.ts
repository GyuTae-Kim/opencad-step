/**
 * 383차: 평면(PLANE) 자리의 축·참조 방향·원점이 그릴 수 없는 값이면 면을 빼거나 「다각형」으로 낮추지 않고 그 면의 경계 고리 점으로 평면을 다시 구한다
 * (SKP 389·390차 꼴 — 평면은 정점에서 다시 셀 수 있는 덧 자료).
 * 전: 축 0 길이(ISO 10303-42 DIRECTION은 크기가 0이 아님)는 생략(`$`)처럼 (0,0,1)로 채워, ±x·±y 평면 면은 「경계 없는 면」으로 빠지고(닫힌 입체 질량 속성도 잃음)
 * 기운 면은 그림은 맞되 면 표 평면 법선이 (0,0,±1)이라 측정이 엉뚱한 평면을 썼다(경고 없이). 축·참조 방향 무한·없는 개체·원점 MAX_COORD 밖은 그림은 맞지만
 * 면 표가 「다각형」이라 평면 식(측정)을 잃었다.
 * 후: 가장 큰 고리의 뉴얼 법선(same_sense면 그대로, 아니면 반대)·그 고리 첫 점·첫 모서리 방향으로 평면을 다시 만든다. 고리가 한 평면 위가 아니면,
 * 곡면(원기둥 등) 축이 깨진 것은 다시 셀 수 없어 그대로(빼고 경고). 셈 도구(.runtime/r383/fuzz.mjs — 씨앗 다섯 × 평면 자리 칸 바꿈 58개)에서 찾은 꼴의 최소 재현.
 */
import { describe, expect, it } from 'vitest';
import { FACE_KINDS, type StepMeta, stepToScene } from '../../src/scene';
import { cube, cylinder, type P3, StepText } from '../stepText';

type Slot = 'z0' | 'z-0' | 'zinf' | 'zmissing' | 'ztiny' | 'xinf' | 'ofar';

function oneSolid(make: (w: StepText) => number): string {
  const w = new StepText();
  const ctx = w.context();
  w.product('part', [make(w)], ctx);
  return w.toString();
}

/** A(0,0,0) B(10,0,0) C(0,10,0) D(0,0,10) 사면체 — 기운 면 BCD는 평면 법선 안쪽 + same_sense .F. */
function tetra(w: StepText): number {
  const P: P3[] = [
    [0, 0, 0],
    [10, 0, 0],
    [0, 10, 0],
    [0, 0, 10],
  ];
  const V = P.map((p) => w.vertex(p));
  const edges = new Map<string, number>();
  const oe = (i: number, j: number) => {
    const k = i < j ? `${i}-${j}` : `${j}-${i}`;
    let e = edges.get(k);
    if (e === undefined) {
      const [s, t] = i < j ? [i, j] : [j, i];
      e = w.edge(V[s]!, V[t]!, w.line(P[s]!, P[t]!));
      edges.set(k, e);
    }
    return w.oe(e, i < j);
  };
  const s3 = 1 / Math.sqrt(3);
  const faces: [number[], P3, boolean][] = [
    [[0, 2, 1], [0, 0, -1], true],
    [[0, 1, 3], [0, -1, 0], true],
    [[0, 3, 2], [-1, 0, 0], true],
    [[1, 2, 3], [-s3, -s3, -s3], false],
  ];
  const ids = faces.map(([q, n, same]) => w.face([w.bound(w.loop(q.map((i, k) => oe(i, q[(k + 1) % 3]!))))], w.plane(P[q[0]!]!, n, [-n[1], n[0], 0].some((c) => c !== 0) ? [-n[1], n[0], 0] : [1, 0, 0]), same));
  return w.solid(ids, 'tetra');
}

/** k번째 type 곡면의 자리만 새 AXIS2_PLACEMENT_3D로 갈고(함께 쓰는 개체는 그대로) 칸 하나를 바꾼다 */
function broken(text: string, type: string, k: number, slot: Slot): Uint8Array {
  const s = [...text.matchAll(new RegExp(`^#(\\d+)=${type}\\('',#(\\d+)`, 'gm'))][k]!;
  const a = new RegExp(`^#${s[2]}=AXIS2_PLACEMENT_3D\\('',#(\\d+),#(\\d+),#(\\d+)\\);`, 'm').exec(text)!;
  let [pt, z, x] = [a[1]!, a[2]!, a[3]!];
  let id = 900000;
  const extra: string[] = [];
  const add = (body: string) => {
    extra.push(`#${++id}=${body};`);
    return String(id);
  };
  if (slot === 'z0') z = add(`DIRECTION('',(0.,0.,0.))`);
  else if (slot === 'z-0') z = add(`DIRECTION('',(-0.,-0.,-0.))`);
  else if (slot === 'zinf') z = add(`DIRECTION('',(1.E999,0.,0.))`);
  else if (slot === 'zmissing') z = '999999';
  else if (slot === 'xinf') x = add(`DIRECTION('',(0.,1.E999,0.))`);
  else if (slot === 'ofar') pt = add(`CARTESIAN_POINT('',(1.E300,0.,0.))`);
  else {
    const d = new RegExp(`^#${z}=DIRECTION\\('',\\(([^)]*)\\)\\);`, 'm').exec(text)![1]!.split(',').map(Number);
    z = add(`DIRECTION('',(${d.map((c) => (c === 0 ? '0.' : (c * 1e-300).toExponential(15).toUpperCase())).join(',')}))`);
  }
  const ax = add(`AXIS2_PLACEMENT_3D('',#${pt},#${z},#${x})`);
  const out = text.replace(`#${s[1]}=${type}('',#${s[2]}`, `#${s[1]}=${type}('',#${ax}`);
  const end = out.lastIndexOf('ENDSEC;');
  return new TextEncoder().encode(out.slice(0, end) + extra.join('\n') + '\n' + out.slice(end));
}

/** 첫 그물·면 표의 면마다: 종류·면 표 법선(바깥 — 면 방향 반영)·평면 위 점·삼각형 넓이 가중 법선 */
const meta = (s: ReturnType<typeof stepToScene>) => s.meta as unknown as StepMeta;

function faces(s: ReturnType<typeof stepToScene>) {
  const t = meta(s).faceTables![0]!;
  const m = s.meshes[0]!;
  const p = m.positions;
  const ix = m.indices!;
  const o = m.origin ?? [0, 0, 0];
  const P = (i: number) => [p[i * 3]! + o[0], p[i * 3 + 1]! + o[1], p[i * 3 + 2]! + o[2]];
  return Array.from(t.stepIds, (_, f) => {
    const n = [0, 0, 0];
    for (let k = t.triStart[f]!; k < t.triStart[f + 1]!; k++) {
      const [a, b, c] = [P(ix[k * 3]!), P(ix[k * 3 + 1]!), P(ix[k * 3 + 2]!)];
      const u = [b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!];
      const v = [c[0]! - a[0]!, c[1]! - a[1]!, c[2]! - a[2]!];
      n[0] += u[1]! * v[2]! - u[2]! * v[1]!;
      n[1] += u[2]! * v[0]! - u[0]! * v[2]!;
      n[2] += u[0]! * v[1]! - u[1]! * v[0]!;
    }
    const l = Math.hypot(...n);
    return {
      kind: FACE_KINDS[t.kinds[f]!],
      axis: Array.from(t.params.subarray(f * 8 + 2, f * 8 + 5)),
      at: Array.from(t.params.subarray(f * 8 + 5, f * 8 + 8)),
      tri: l > 0 ? n.map((c) => c / l) : n,
    };
  });
}
const near = (a: number[], b: number[]) => a.every((c, i) => Math.abs(c - b[i]!) < 1e-9);
const volume = (s: ReturnType<typeof stepToScene>) => meta(s).faceTables![0]!.props?.[0];

const CUBE = oneSolid((w) => cube(w, 10).solid);

describe('평면 자리 칸이 그릴 수 없는 값일 때 경계로 다시 구함(383차)', () => {
  it.each<Slot>(['z0', 'z-0', 'zinf', 'zmissing', 'xinf', 'ofar'])('정육면체 +x 평면 %s: 면을 빼지 않고 평면 면 6개, +x 면 법선·평면 위 점·부피 그대로', (slot) => {
    const s = stepToScene(broken(CUBE, 'PLANE', 5, slot));
    expect(meta(s).stats.failedFaces).toBe(0);
    expect(s.warnings ?? []).toEqual([]);
    const fs = faces(s);
    expect(fs.map((f) => f.kind)).toEqual(Array(6).fill('plane'));
    const px = fs.find((f) => near(f.tri, [1, 0, 0]))!;
    expect(px.axis[0]).toBeCloseTo(1, 12);
    expect(px.at[0]).toBeCloseTo(10, 9);
    for (const f of fs) expect(near(f.axis, f.tri)).toBe(true);
    expect(volume(s)).toBeCloseTo(1000, 6);
  });

  it.each<Slot>(['z0', 'zinf'])('기운 면(same_sense .F.) 축 %s: 면 표 법선이 그 면 삼각형(바깥 (1,1,1)/√3)과 맞음', (slot) => {
    const s = stepToScene(broken(oneSolid(tetra), 'PLANE', 3, slot));
    expect(meta(s).stats.failedFaces).toBe(0);
    const fs = faces(s);
    expect(fs.map((f) => f.kind)).toEqual(Array(4).fill('plane'));
    const t = 1 / Math.sqrt(3);
    const bcd = fs.find((f) => near(f.tri, [t, t, t]))!;
    expect(bcd.axis.map((c) => +c.toFixed(12))).toEqual([t, t, t].map((c) => +c.toFixed(12)));
    expect(volume(s)).toBeCloseTo(1000 / 6, 6);
  });

  it('원기둥 바닥(same_sense .F.) 축 무한: 평면으로 다시 구해 면 법선 (0,0,−1)·부피 πr²h', () => {
    const s = stepToScene(broken(oneSolid((w) => cylinder(w, 5, 10)), 'PLANE', 0, 'zinf'));
    expect(meta(s).stats.failedFaces).toBe(0);
    const bottom = faces(s).find((f) => near(f.tri, [0, 0, -1]))!;
    expect(bottom.kind).toBe('plane');
    expect(bottom.axis).toEqual([0, 0, -1]);
    expect(volume(s)).toBeCloseTo(Math.PI * 250, 6);
  });

  it('정상 — 아주 작지만 0이 아닌 축(원래 × 1e-300)은 원래 평면 그대로(면 표 같음)', () => {
    const a = faces(stepToScene(new TextEncoder().encode(CUBE)));
    const b = faces(stepToScene(broken(CUBE, 'PLANE', 5, 'ztiny')));
    expect(b).toEqual(a);
  });

  it('반례 — 고리가 한 평면 위가 아니면 평면을 만들지 않고 지금 길(빼고 경고)', () => {
    const bent = CUBE.replace("CARTESIAN_POINT('',(10.,10.,10.))", "CARTESIAN_POINT('',(13.,10.,10.))");
    expect(bent).not.toBe(CUBE);
    const s = stepToScene(broken(bent, 'PLANE', 5, 'zinf'));
    expect(meta(s).stats.failedFaces).toBe(1);
    expect(s.warnings!.join('\n')).toContain('곡면 PLANE을(를) 읽지 못함');
  });

  it('반례 — 곡면(원기둥 옆면) 축 무한은 다시 셀 수 없어 그대로 빼고 경고', () => {
    const s = stepToScene(broken(oneSolid((w) => cylinder(w, 5, 10)), 'CYLINDRICAL_SURFACE', 0, 'zinf'));
    expect(meta(s).stats.failedFaces).toBe(1);
    expect(s.warnings!.join('\n')).toContain('곡면 CYLINDRICAL_SURFACE을(를) 읽지 못함');
  });
});
