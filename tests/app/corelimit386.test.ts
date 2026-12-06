/**
 * 386차: 코어 좌표 한도(COORD_LIMIT 1e15)와 해석기 상한(MAX_COORD 1e30) 사이 좌표가 멀쩡한 부품까지 안 보이게 하지 않는다(가드).
 * NC 379차는 장면 원점이 경로 범위 가운데라 큰 좌표 하나가 원점을 끌고 가 멀쩡한 이동까지 1e15 밖으로 밀려 화면이 비었다.
 * STEP 셈(.runtime/r386/fuzz.mjs — 씨앗 둘 × 칸 열 × 1E16·1E20·1E29·-1E20, 38개): 코어 규칙으로 멀쩡한데 숨는 원소 0 —
 * STEP은 장면 원점이 없고 묶음 원점은 needsOrigin(묶음 전체가 멀리 작게 있을 때만)이라 먼 좌표 하나가 같은 묶음의 정점을 끌지 않으며,
 * 코어는 그 그물·선분만 빼고(placement·positions) 한도 밖 장면 상자는 버리고 그물에서 다시 센다(bounds). 그래서 MAX_COORD는 그대로 둔다.
 * 이 시험은 그 셈의 최소 재현을 고정한다 — 원점을 장면 하나로 모으거나 묶음 원점 기준을 바꾸면 여기서 걸린다.
 * 389차: 자리에 놓은 세계 좌표를 보는 검사(그물 상자·선 항목)만 코어 한도와 같은 1e15로 — 1E20 그물·꺾은선 항목은 이제 해석기가
 * 빼고 「읽지 못해 뺀 부분」에 센다(코어 'placement'·'positions'·'bounds' 경고 없음). 멀쩡한 그물·선이 남는 것은 그대로 본다.
 */
import { COORD_LIMIT, checkScene, sceneBounds } from 'opencad-viewer3d';
import { describe, expect, it } from 'vitest';
import { needsOrigin } from '../../src/brep';
import { MAX_COORD } from '../../src/geometry';
import { stepToScene } from '../../src/scene';
import { cube, StepText } from '../stepText';

const ok = (x: number) => x >= -COORD_LIMIT && x <= COORD_LIMIT;
const PART = '읽지 못해 뺀 부분 1곳(형상·선·PMI·색·레이어·속성 — 읽다가 오류가 났거나 좌표가 잘못됨)';

/** 4×4 열 우선 행렬 × 점 */
function tp(m: ArrayLike<number>, p: readonly number[]): number[] {
  const w = m[3]! * p[0]! + m[7]! * p[1]! + m[11]! * p[2]! + m[15]!;
  return [0, 1, 2].map((k) => (m[k]! * p[0]! + m[4 + k]! * p[1]! + m[8 + k]! * p[2]! + m[12 + k]!) / w);
}

/** 코어가 그 정점을 그리는지(위치가 한도 안이고 원점·행렬로 옮긴 자리도 한도 안) */
function drawn(it: { positions: Float32Array; origin?: readonly number[]; matrix?: ArrayLike<number> }, v: number): boolean {
  const p = [it.positions[v * 3]!, it.positions[v * 3 + 1]!, it.positions[v * 3 + 2]!];
  if (!p.every(ok)) return false;
  const o = it.origin ?? [0, 0, 0];
  const q = [p[0]! + o[0]!, p[1]! + o[1]!, p[2]! + o[2]!];
  return (it.matrix ? tp(it.matrix, q) : q).every(ok);
}

const codes = (s: ReturnType<typeof stepToScene>) => checkScene(s as never).issues.map((i) => i.code);

describe('코어 좌표 한도와 해석기 상한 사이 좌표(386차)', () => {
  it('두 한도가 셈이 가정한 값 그대로다(1e15 < 1e30)', () => {
    expect(COORD_LIMIT).toBe(1e15);
    expect(MAX_COORD).toBe(1e30);
  });

  it('먼 좌표 하나로 커진 묶음은 원점을 두지 않고, 원점은 묶음 전체가 멀리 작게 있을 때만', () => {
    expect(needsOrigin([0, 0, 0], [1e20, 1, 1])).toBe(false);
    expect(needsOrigin([-1e20, 0, 0], [10, 10, 10])).toBe(false);
    expect(needsOrigin([1e20, 0, 0], [1e20 + 10, 10, 10])).toBe(true);
  });

  it('배율 1E20으로 사상한 정육면체: 그 그물만 빠지고(389차 — 해석 경고) 멀쩡한 정육면체와 맞춤 상자는 남는다', () => {
    const w = new StepText();
    const ctx = w.context();
    const o = w.ax2([0, 0, 0]);
    const rep = w.add('SHAPE_REPRESENTATION', `'a',(#${cube(w, 1).solid},#${o}),#${ctx}`);
    const map = w.add('REPRESENTATION_MAP', `#${o},#${rep}`);
    const op = w.add('CARTESIAN_TRANSFORMATION_OPERATOR_3D', `'','','',#${w.dir([1, 0, 0])},#${w.dir([0, 1, 0])},#${w.pt([0, 0, 0])},1.E20,#${w.dir([0, 0, 1])}`);
    const mi = w.add('MAPPED_ITEM', `'a',#${map},#${op}`);
    w.product('asm', [mi, cube(w, 1, [5, 0, 0], 'b').solid], ctx, 'SHAPE_REPRESENTATION');
    const s = stepToScene(w.bytes());
    // 389차 전에는 그물 둘을 넘겨 코어가 'placement'(묶음 상자 꼭짓점 여덟을 옮긴 자리가 한도 밖)로 하나를 뺐다 — 이제 해석기가 빼고 경고
    expect(s.meshes).toHaveLength(1);
    expect(s.warnings ?? []).toContain(PART);
    const whole = s.meshes.map((m) => {
      const n = m.positions.length / 3;
      const lo = [Infinity, Infinity, Infinity];
      const hi = [-Infinity, -Infinity, -Infinity];
      for (let v = 0; v < n * 3; v++) {
        lo[v % 3] = Math.min(lo[v % 3]!, m.positions[v]!);
        hi[v % 3] = Math.max(hi[v % 3]!, m.positions[v]!);
      }
      let placed = true;
      for (let c = 0; c < 8; c++) {
        const corner = new Float32Array([c & 1 ? hi[0]! : lo[0]!, c & 2 ? hi[1]! : lo[1]!, c & 4 ? hi[2]! : lo[2]!]);
        if (!drawn({ ...m, positions: corner }, 0)) placed = false;
      }
      let d = 0;
      for (let v = 0; v < n; v++) if (drawn(m, v)) d++;
      return !placed ? 'none' : d === n ? 'all' : 'some';
    });
    expect(whole).toEqual(['all']);
    const b = sceneBounds(s as never);
    expect(Math.max(...[...b.min, ...b.max].map(Math.abs))).toBeLessThan(10);
    expect(b.max[0]).toBeGreaterThan(b.min[0]);
    expect(codes(s)).not.toContain('placement');
    expect(codes(s)).not.toContain('bounds');
  });

  it('꺾은선 점 하나가 1E20: 그 꺾은선 항목만 빠지고(389차 — 해석 경고) 같은 묶음의 멀쩡한 꺾은선은 그대로 그린다', () => {
    const w = new StepText();
    const ctx = w.context();
    const poly = w.add('POLYLINE', `'',(#${w.pt([1e20, 0, 0])},#${w.pt([5, 0, 0])},#${w.pt([5, 5, 0])})`);
    const near = w.add('POLYLINE', `'',(#${w.pt([0, 0, 0])},#${w.pt([0, 3, 0])})`);
    const set = w.add('GEOMETRIC_CURVE_SET', `'',(#${poly})`);
    const keep = w.add('GEOMETRIC_CURVE_SET', `'',(#${near})`);
    w.product('wire', [set, keep], ctx, 'GEOMETRICALLY_BOUNDED_WIREFRAME_SHAPE_REPRESENTATION');
    const s = stepToScene(w.bytes());
    expect(s.lines).toHaveLength(1);
    const l = s.lines[0]!;
    expect((l.origin ?? [0, 0, 0]).every(ok)).toBe(true);
    let good = 0;
    for (let v = 0; v + 1 < l.positions.length / 3; v += 2) if (drawn(l, v) && drawn(l, v + 1)) good++;
    expect(good).toBe(1);
    expect(l.positions.length / 3).toBe(2);
    expect(s.warnings ?? []).toContain(PART);
    // 389차 전에는 꺾은선 둘을 넘겨 코어가 'positions'로 그 선분만 뺐다
    expect(codes(s)).not.toContain('positions');
  });
});
