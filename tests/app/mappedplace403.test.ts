/**
 * 403차: 사상 항목(MAPPED_ITEM)의 자리 값(변환 연산자의 원점·축, 사상 원천·대상 배치)을 읽지 못하면 원점·기본 축에 말없이 그리지 않는다(SKP 410·411차 꼴).
 * 전: scene.ts `placement`가 CARTESIAN_TRANSFORMATION_OPERATOR의 local_origin을 못 읽으면 `?? [0, 0, 0]`(원점), 참조로 준 축을 못 읽으면
 * 기본 축으로 채웠고, `visitRep`는 사상 원천·대상 배치를 못 읽으면 `identity()`로 놓아 — 부품 한 벌이 원점에 경고 없이 그려졌다.
 * 후: 그 자리만 빼고 「읽지 못해 뺀 부분」에 센다(397차 사상 항목 길). 생략(`$`)한 축은 스키마 기본 축 그대로 — 경고 0.
 * 재발 막기: src의 `?? [0, 0, 0]`·`?? [0, 0, 1]`·`|| [0, 0, 0]` 꼴 줄은 허용 목록(줄마다 까닭)에 있어야 한다.
 * 함수 단위·작은 입력(정육면체 둘) — 로컬 2초 안.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { stepToScene } from '../../src/scene';
import { cube, StepText } from '../stepText';

const PART = '읽지 못해 뺀 부분 1곳(형상·선·PMI·색·레이어·속성 — 읽다가 오류가 났거나 좌표가 잘못됨)';

type Slot = 'none' | 'dollar' | 'originRef' | 'originNaN' | 'axis1' | 'axis2' | 'axis3' | 'target' | 'source';

/** 사상 항목으로 (10, 0, 0)에 놓은 정육면체 a(망가뜨릴 칸 slot) + 그대로 둔 정육면체 b(5, 0, 0) */
function mapped(slot: Slot): Uint8Array {
  const w = new StepText();
  const ctx = w.context();
  const o = w.ax2([0, 0, 0]);
  const rep = w.add('SHAPE_REPRESENTATION', `'a',(#${cube(w, 1).solid},#${o}),#${ctx}`);
  const lost = (): number => w.add('AXIS2_PLACEMENT_3D', `'',#99999,$,$`);
  const map = w.add('REPRESENTATION_MAP', `#${slot === 'source' ? lost() : o},#${rep}`);
  let target: number;
  if (slot === 'target') target = lost();
  else if (slot === 'source') target = w.ax2([10, 0, 0]);
  else {
    const ref = (s: Slot, make: () => number): string => (slot === 'dollar' ? '$' : `#${slot === s ? 99999 : make()}`);
    const a1 = ref('axis1', () => w.dir([1, 0, 0]));
    const a2 = ref('axis2', () => w.dir([0, 1, 0]));
    const a3 = ref('axis3', () => w.dir([0, 0, 1]));
    const org = slot === 'originRef' ? '#99999' : slot === 'originNaN' ? `#${w.add('CARTESIAN_POINT', `'',(NaN,0.,0.)`)}` : `#${w.pt([10, 0, 0])}`;
    target = w.add('CARTESIAN_TRANSFORMATION_OPERATOR_3D', `'','','',${a1},${a2},${org},1.,${a3}`);
  }
  const mi = w.add('MAPPED_ITEM', `'a',#${map},#${target}`);
  w.product('asm', [mi, cube(w, 1, [5, 0, 0], 'b').solid], ctx, 'SHAPE_REPRESENTATION');
  return w.bytes();
}

describe('읽지 못한 사상 항목 자리 값을 원점·기본 축으로 채우지 않는다(403차)', () => {
  it.each(['none', 'dollar'] satisfies Slot[])('정상 대조 %s: 사상 항목을 (10, 0, 0)에 그리고 경고 0(생략한 축은 기본 축)', (slot) => {
    const s = stepToScene(mapped(slot));
    expect(s.meshes).toHaveLength(2);
    expect(s.warnings ?? []).not.toContain(PART);
    expect(s.bounds!.max[0]).toBeCloseTo(11, 6);
  });

  it('복합 꼴 변환 연산자(부분마다 제 칸 — 대칭 부품 꼴)도 칸을 읽어 (10, 0, 0)에 그리고 경고 0(403차 리드 — 전: 원점·배율 1)', () => {
    const w = new StepText();
    const ctx = w.context();
    const o = w.ax2([0, 0, 0]);
    const rep = w.add('SHAPE_REPRESENTATION', `'a',(#${cube(w, 1).solid},#${o}),#${ctx}`);
    const map = w.add('REPRESENTATION_MAP', `#${o},#${rep}`);
    const a1 = w.dir([1, 0, 0]);
    const a2 = w.dir([0, 1, 0]);
    const a3 = w.dir([0, 0, 1]);
    const org = w.pt([10, 0, 0]);
    const target = w.raw(
      `(CARTESIAN_TRANSFORMATION_OPERATOR(#${a1},#${a2},#${org},1.)CARTESIAN_TRANSFORMATION_OPERATOR_3D(#${a3})FUNCTIONALLY_DEFINED_TRANSFORMATION('','')GEOMETRIC_REPRESENTATION_ITEM()REPRESENTATION_ITEM(''))`,
    );
    const mi = w.add('MAPPED_ITEM', `'a',#${map},#${target}`);
    w.product('asm', [mi, cube(w, 1, [5, 0, 0], 'b').solid], ctx, 'SHAPE_REPRESENTATION');
    const s = stepToScene(w.bytes());
    expect(s.meshes).toHaveLength(2);
    expect(s.warnings ?? []).not.toContain(PART);
    expect(s.bounds!.max[0]).toBeCloseTo(11, 6);
  });

  it.each([
    { slot: 'originRef', why: '변환 연산자 local_origin 참조가 끊김(전: 원점)' },
    { slot: 'originNaN', why: '변환 연산자 local_origin 좌표가 수가 아님(전: 원점)' },
    { slot: 'axis1', why: '참조로 준 axis1을 읽지 못함(전: 기본 x축)' },
    { slot: 'axis2', why: '참조로 준 axis2를 읽지 못함(전: 말없이 무시)' },
    { slot: 'axis3', why: '참조로 준 axis3을 읽지 못함(전: axis1×axis2)' },
    { slot: 'target', why: '사상 대상 배치(AXIS2_PLACEMENT_3D)의 원점 참조가 끊김(전: 단위 변환 — 원점)' },
    { slot: 'source', why: '사상 원천 배치(mapping_origin)의 원점 참조가 끊김(전: 단위 변환 — 원점)' },
  ] satisfies { slot: Slot; why: string }[])('$slot — $why: 그 자리만 빼고 「읽지 못해 뺀 부분 1곳」, 멀쩡한 정육면체는 그대로', ({ slot }) => {
    const s = stepToScene(mapped(slot));
    expect(s.meshes).toHaveLength(1);
    expect(s.warnings).toContain(PART);
    expect(s.bounds!.max[0]).toBeCloseTo(6, 6);
    expect(s.bounds!.min[0]).toBeCloseTo(5, 6);
  });
});

/** 허용 목록: 원점·기본 축 기본값 줄마다 까닭(파일에서 읽은 자리·방향 값이 아님, 또는 앞 차수 판단) */
const ALLOW: [file: string, line: string, why: string][] = [
  ['src/savedviews.ts', 'const pp = g.point(refId(vol.args[1])) ?? [0, 0, 1];', '387차 판단 — 투영점 기본값 채움은 그대로 둠(평행 투영은 쓰지 않음)'],
  ['src/app/bendview.ts', 'const o = m.origin ?? [0, 0, 0];', '그물 그리기 원점 — 관의 가운데 선을 장면의 자리로(셈 값, 602차)'],
  ['src/edgecurve.ts', 'const o = origin ?? [0, 0, 0];', '함수 인자 — 그리기 원점 옮김(셈 값)'],
  ['src/edgecurve.ts', 'return [d[0]!, d[1]!, d[2] ?? [0, 0, 0]];', '곡선 2차 도함수 셈 값'],
  ['src/scene.ts', 'const o = m.origin ?? [0, 0, 0];', '그물 그리기 원점(셈 값)'],
  ['src/scene.ts', 'const o = m.origin ?? [0, 0, 0];', '그물 그리기 원점(셈 값)'],
  ['src/scene.ts', 'const o = set.origin ?? [0, 0, 0];', '선 묶음 그리기 원점(셈 값)'],
  ['src/scene.ts', 'return src && s ? { surfs: s, k: src.k, origin: src.m.origin ?? [0, 0, 0] } : null;', '그물 그리기 원점(셈 값)'],
  ['src/surfaces.ts', 'return loose ?? [0, 0, 1];', '특이점 법선 셈 값'],
  ['src/nurbs.ts', 'const c = ctrl[i]![j] ?? [0, 0, 0];', 'geometry.ts가 들쭉날쭉한 조종점 줄을 이미 곡면 읽지 못함(null)으로 — 닿지 않는 길'],
  ['src/app/export.ts', 'const o = m.origin ?? [0, 0, 0];', '그물 그리기 원점(셈 값)'],
  ['src/app/overlap.ts', 'const o = m.origin ?? [0, 0, 0];', '그물 그리기 원점(셈 값)'],
  ['src/app/physics.ts', 'const o = mesh.origin ?? [0, 0, 0];', '그물 그리기 원점(셈 값)'],
  ['src/app/physics.ts', 'const o = q ?? [0, 0, 0];', '관성 기준점 셈 값'],
  ['src/app/edges.ts', 'const o = mesh.origin ?? [0, 0, 0];', '그물 그리기 원점(셈 값)'],
  ['src/app/viewhelp.ts', 'return { ...f, center: add(f.center), ...(f.origin ? { origin: add(f.origin) } : {}), boundaryOrigin: add(f.boundaryOrigin ?? [0, 0, 0]) };', '면 경계 원점(셈 값)'],
  ['src/app/viewhelp.ts', 'const o = f.boundaryOrigin ?? [0, 0, 0];', '면 경계 원점(셈 값)'],
  ['src/app/snap.ts', 'const o = mesh.origin ?? [0, 0, 0];', '그물 그리기 원점(셈 값)'],
  ['src/app/curvesnap.ts', 'const o = mesh.origin ?? [0, 0, 0];', '그물 그리기 원점(셈 값)'],
  ['src/app/curvesnap.ts', 'const o = mesh.origin ?? [0, 0, 0];', '그물 그리기 원점(셈 값)'],
  ['src/app/explodesnap.ts', 'const o = mesh.origin ?? [0, 0, 0];', '그물 그리기 원점(셈 값)'],
  ['src/app/explodesnap.ts', 'const o = mesh.origin ?? [0, 0, 0];', '그물 그리기 원점(셈 값)'],
  ['src/app/explodesnap.ts', 'const off = ix.off.get(mi) ?? [0, 0, 0];', '분해 옮김 셈 값(옮기지 않은 부품)'],
  ['src/app/explodesnap.ts', 'const o = fd.boundaryOrigin ?? [0, 0, 0];', '면 경계 원점(셈 값)'],
  ['src/app/explodesnap.ts', 'const off = ix.off.get(side.m[k]!) ?? [0, 0, 0];', '분해 옮김 셈 값(옮기지 않은 부품)'],
  ['src/app/faces.ts', 'const o = mesh.origin ?? [0, 0, 0];', '그물 그리기 원점(셈 값)'],
  ['src/app/faces.ts', 'const c = out.boundaryOrigin ?? [0, 0, 0];', '면 경계 원점(셈 값 — 558차 원뿔 양 끝)'],
  ['src/app/facefacts.ts', 'const o = f.boundaryOrigin ?? [0, 0, 0];', '면 경계 원점(셈 값)'],
  ['src/app/facefacts.ts', 'const o = mesh.origin ?? [0, 0, 0];', '그물 그리기 원점(셈 값)'],
  ['src/app/facefacts.ts', 'const o = mesh.origin ?? [0, 0, 0];', '그물 그리기 원점(셈 값)'],
  ['src/app/hipaint.ts', 'const origin = faces[0]!.boundaryOrigin ?? [0, 0, 0];', '면 경계 원점(셈 값)'],
  ['src/app/hosenear.ts', 'const [M, o, p] = [first?.matrix, first?.origin ?? [0, 0, 0], first ? vertex(first.positions, 0) : ([0, 0, 0] as V3)];', '그물 그리기 원점과 셈의 가운데(셈 값 — 626차 호스와 케이블: 부품이 없으면 0)'],
  ['src/app/hosenear.ts', 'const o = body.origin ?? [0, 0, 0];', '그물 그리기 원점(셈 값 — 626차 호스와 케이블)'],
  ['src/app/unseen.ts', 'const o = x.origin ?? [0, 0, 0];', '그물 그리기 원점(셈 값 — 626차 밖에서 보이지 않는 부품)'],
  ['src/app/linkask.ts', 'const [o, M, P] = [m.origin ?? [0, 0, 0], m.matrix, m.positions];', '그물 그리기 원점(셈 값 — 620차 이어 움직이기의 부품 상자)'],
  ['src/app/linkask.ts', 'const [o, M, P, I] = [m.origin ?? [0, 0, 0], m.matrix, m.positions, m.indices];', '그물 그리기 원점(셈 값 — 622차 잇수를 셀 부품의 삼각형)'],
  ['src/app/linkview.ts', 'this.own.push({ kind: a.kind, o: a.axis?.o ?? this.amid([p, q]), a: a.axis?.a ?? [0, 0, 1], parts: [p, q], gap: 0 });', '축을 쓰지 않는 「붙음」 이음의 방향(번호는 두 부품의 가운데 사이에 둔다. 핀과 미끄럼은 축이 없으면 더하지 않는다 — 620차)'],
  ['src/app/outline.ts', 'const o = mesh.origin ?? [0, 0, 0];', '그물 그리기 원점(셈 값)'],
  ['src/app/project.ts', 'const o = mesh.origin ?? [0, 0, 0];', '그물 그리기 원점(셈 값 — 562차 투영도)'],
  ['src/app/unmakesee.ts', 'const at = turn(r, m.origin ?? [0, 0, 0]).map((v, k) => v + (M ? M[12 + k]! : 0)) as V3;', '그물 그리기 원점(셈 값 — 582차 조립한 방향으로 떼기)'],
  ['src/app/trails.ts', 'const [o, d] = [origin ?? [0, 0, 0], by[id]!];', '그물 그리기 원점(셈 값 — 580차 분해도의 따라간 선)'],
  ['src/app/steppdf.ts', 'const o = origin ?? [0, 0, 0];', '그물 그리기 원점(셈 값 — 584차 조립 차례의 쪽마다 부품이 차지하는 자리)'],
  ['src/app/projectrun.ts', '...(apart ? { apart: { by: meshes.map((m) => [...(apart.get(m.id) ?? [0, 0, 0])] as [number, number, number]), seats: seatIds(d.products, meshes) } } : {}),', '580차 분해 옮김 셈 값(옮기지 않은 부품)'],
  ['src/app/cutbend.ts', 'const o = mesh.origin ?? [0, 0, 0];', '그물 그리기 원점(셈 값 — 575차 보이는 부품이 차지한 범위)'],
  ['src/app/sectioncut.ts', 'const from = turn(origin ?? [0, 0, 0]).map((v, k) => v + M[12 + k]!) as V3;', '그물 그리기 원점(셈 값 — 559차 단면 윤곽)'],
  ['src/app/wallbody.ts', 'const so = s.origin ?? [0, 0, 0];', '그물 그리기 원점(셈 값 — 596차 두께와 구배의 바디)'],
  ['src/app/movesweep.ts', 'const deep = Math.max(0, dot(m, sub(turn ? spin(dA, s) : dA, dB ?? [0, 0, 0])));', '줄인 만큼(없으면 0 — 597차 움직여 보기의 셈)'],
  ['src/app/moveview.ts', 'const o = m.origin ?? [0, 0, 0];', '그물 그리기 원점(셈 값 — 597차 움직이는 부품의 상자)'],
  ['src/app/partread.ts', 'const o = mesh.origin ?? [0, 0, 0];', '그물 그리기 원점(셈 값 — 598차 번호가 가리키는 점이 가렸는지)'],
  ['src/quadric.ts', 'const from = g.origin ?? [0, 0, 0];', '그물 그리기 원점(셈 값 — 559차)'],
  ['src/app/comparejob.ts', 'const o = l.origin ?? [0, 0, 0];', '선 그리기 원점(셈 값 — 570차 종이에 그릴 형상)'],
  ['src/app/comparejob.ts', 'const o = m.origin ?? [0, 0, 0];', '그물 그리기 원점(셈 값 — 566차 겹쳐 그릴 앞 판의 형상)'],
  ['src/app/made.ts', 'const one = bodyShape(b.job, x.faces, x.mesh.origin ?? [0, 0, 0], b.s * s, (b.s * s) / x.k);', '그물 그리기 원점(셈 값 — 617차 늘린 크기에서 면을 다시 묶을 때)'],
  ['src/compareparts.ts', 'base.set(table, (b = src ? bodyShape(src.job, meta.faceTables![table]!, origins.get(table) ?? [0, 0, 0], src.k * mm, mm) : meshShape(m, meta.faceTables![table]!.triStart, mm)));', '그물 그리기 원점(셈 값 — 566차 같은 면 표의 그물들이 함께 쓰는 원점)'],
  ['src/compareparts.ts', '[xf[12], xf[13], xf[14]] = scale((m.origin as V3 | undefined) ?? [0, 0, 0], mm);', '그물 그리기 원점(셈 값 — 569차 삼각형으로만 적은 형상)'],
  ['src/attrdiff.ts', 'const o = mesh.origin ?? [0, 0, 0];', '그물 그리기 원점(셈 값 — 568차 PMI · 색이 붙은 면의 상자)'],
  ['src/facediff.ts', 'const o = side.solids[i]!.mesh.origin ?? [0, 0, 0];', '그물 그리기 원점(셈 값 — 567차 달라진 면)'],
  ['src/facediff.ts', 'const g = faceGroup(job, x.faces, f, x.mesh.origin ?? [0, 0, 0], x.k * side.mm, side.mm);', '그물 그리기 원점(셈 값 — 567차 달라진 면)'],
  ['src/app/compareview.ts', 'const o = m.origin ?? [0, 0, 0];', '그물 그리기 원점(셈 값 — 567차 달라진 면의 덧그림)'],
  ['src/app/inside.ts', 'const o = mesh.origin ?? [0, 0, 0];', '그물 그리기 원점(셈 값 — 594차 속에 있는 것을 도면의 자리로)'],
  ['src/app/holetable.ts', 'const o = m.origin ?? [0, 0, 0];', '그물 그리기 원점(셈 값 — 564차 구멍 자리를 형상 좌표로)'],
  ['src/app/interference.ts', 'const o = m.origin ?? [0, 0, 0];', '그물 그리기 원점(셈 값)'],
  ['src/app/interference.ts', 'const o = w.mesh!.origin ?? [0, 0, 0];', '그물 그리기 원점(셈 값 — 546차 면 표의 원점을 세계 좌표로)'],
  ['src/app/partinfo.ts', 'const n: V3 = axis ?? [0, 0, 1];', '554차 점 대칭(−1배)인 거울 자리의 거울 면 법선 — 어느 축으로 적어도 같은 자리(셈 값)'],
];

const ROOT = join(__dirname, '../..');
const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : p.endsWith('.ts') ? [p] : [];
  });

describe('원점·기본 축 기본값 줄 허용 목록(403차 재발 막기)', () => {
  it('src의 `?? [0, 0, 0]`·`?? [0, 0, 1]`·`|| [0, 0, 0]` 꼴 줄은 모두 허용 목록에 있고(까닭 있음), 목록에 남은 옛 줄이 없다', () => {
    const re = /(\?\?|\|\|) ?\[0, ?0, ?[01]\]/;
    const hits = walk(join(ROOT, 'src'))
      .flatMap((p) =>
        readFileSync(p, 'utf8')
          .split('\n')
          .filter((l) => re.test(l))
          .map((l) => `${relative(ROOT, p).split('\\').join('/')} ${l.trim()}`),
      )
      .sort();
    expect(hits).toEqual(ALLOW.map(([f, l]) => `${f} ${l}`).sort());
    expect(ALLOW.every(([, , why]) => why.length > 0)).toBe(true);
  });
});
