import { describe, expect, it } from 'vitest';
import { stepToScene } from '../../src/index';
import { findInterference, trianglesCross, triRanges, type InterferenceMesh } from '../../src/app/interference';
import { sampleStepBytes } from '../../src/app/sample';
import { stepFaceIndex } from '../../src/app/doc';
import { overlapVolumes } from '../../src/app/overlap';
import { checkMeshes } from '../../src/app/panelview';
import { extrude, FreeText, pts, rect, rev, revolve, slot, type Seg } from '../solids';
import { cube, cylinder, plateWithHole, sphere, StepText, torus, type P3 } from '../stepText';

type V3 = [number, number, number];

describe('간섭 검사', () => {
  it('삼각형 교차: 뚫고 지나가면 참, 맞닿거나(같은 평면·모서리) 떨어지면 거짓', () => {
    const a: [V3, V3, V3] = [
      [0, 0, 0],
      [2, 0, 0],
      [0, 2, 0],
    ];
    expect(trianglesCross(a, [[0.5, 0.5, -1], [0.5, 0.5, 1], [1, 0.2, 0]], 1e-9)).toBe(true);
    expect(trianglesCross(a, [[0.5, 0.5, 0], [1, 0.5, 0], [0.5, 1, 0]], 1e-9)).toBe(false);
    expect(trianglesCross(a, [[0.5, 0.5, 0], [1, 0.5, 0], [0.5, 1, 1]], 1e-9)).toBe(false);
    expect(trianglesCross(a, [[5, 5, -1], [5, 5, 1], [6, 5, 0]], 1e-9)).toBe(false);
  });

  it('겹친 두 정육면체는 간섭, 예제(맞닿은 블록·구멍을 지나는 핀)는 간섭 없음', () => {
    const w = new StepText();
    const ctx = w.context();
    w.product('a', [cube(w, 10, [0, 0, 0], 'a').solid], ctx);
    const w2 = new StepText();
    const ctx2 = w2.context();
    const a = w2.product('a', [cube(w2, 10).solid], ctx2);
    const b = w2.product('b', [cube(w2, 10).solid], ctx2);
    const g1 = w2.ax2([0, 0, 0]);
    const g2 = w2.ax2([5, 5, 5]);
    const g3 = w2.ax2([10, 0, 0]);
    const root = w2.product('asm', [g1, g2, g3], ctx2, 'SHAPE_REPRESENTATION');
    w2.place(root, a, g1, 'a1');
    w2.place(root, b, g2, 'b1');
    w2.place(root, a, g3, 'a2');
    const s = stepToScene(w2.bytes());
    const r = findInterference(s.meshes);
    // a1 ↔ b1, b1 ↔ a2 는 뚫고, a1 ↔ a2는 맞닿기만(x = 10 면)
    const key = (x: string, y: string) => [x, y].sort().join('|');
    const [m0, m1, m2] = s.meshes.map((m) => m.id);
    expect(r.pairs.map((p) => key(p.a, p.b)).sort()).toEqual([key(m0!, m1!), key(m1!, m2!)].sort());
    expect(r.pairs.every((p) => p.trisA.length > 0 && p.trisB.length > 0)).toBe(true);
    const sample = stepToScene(sampleStepBytes());
    expect(findInterference(sample.meshes).pairs).toEqual([]);
    expect(stepToScene(w.bytes()).meshes).toHaveLength(1);
  });

  it('삼각형 번호 → 이어진 구간', () => {
    expect(triRanges([1, 2, 3, 7, 9, 10])).toEqual([
      { start: 1, count: 3 },
      { start: 7, count: 1 },
      { start: 9, count: 2 },
    ]);
  });
});

/** 축 나란한 상자 그물(바깥 법선 감기, inward면 거꾸로 — 빈 곳 껍질), 닫힌 입체 */
function box(lo: V3, hi: V3, inward = false): { positions: number[]; indices: number[] } {
  const P: number[] = [];
  for (let i = 0; i < 8; i++) P.push(i & 1 ? hi[0] : lo[0], i & 2 ? hi[1] : lo[1], i & 4 ? hi[2] : lo[2]);
  // 면마다 두 삼각형(바깥에서 보아 반시계)
  const q = [
    [0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5],
  ];
  const I: number[] = [];
  for (const [a, b, c, d] of q) I.push(...(inward ? [a!, c!, b!, a!, d!, c!] : [a!, b!, c!, a!, c!, d!]));
  return { positions: P, indices: I };
}
const mesh = (id: string, parts: { positions: number[]; indices: number[] }[], closed = true): InterferenceMesh => {
  const positions: number[] = [];
  const indices: number[] = [];
  for (const p of parts) {
    const base = positions.length / 3;
    positions.push(...p.positions);
    indices.push(...p.indices.map((i) => i + base));
  }
  return { id, positions: new Float32Array(positions), indices: new Uint32Array(indices), ...(closed ? { closed: true } : {}) };
};
const summary = (ms: InterferenceMesh[]) => findInterference(ms).pairs.map((p) => `${p.a}${p.inside ? ' in ' : ' x '}${p.b}`);

describe('간섭 검사: 한 부품이 다른 부품 안에 통째로 든 경우', () => {
  const big = mesh('big', [box([0, 0, 0], [100, 60, 40])]);

  it('상자 안의 작은 상자는 "안에 듦"(앞이 안쪽), 안쪽 벽에 맞닿아 들어도 안에 듦, 겉면을 뚫으면 예전처럼 교차', () => {
    expect(summary([big, mesh('small', [box([10, 10, 10], [20, 20, 20])])])).toEqual(['small in big']);
    // 차례를 바꿔도 앞이 안쪽
    expect(summary([mesh('small', [box([10, 10, 10], [20, 20, 20])]), big])).toEqual(['small in big']);
    // 바닥 벽에 맞닿아(z = 0) 안에 든 상자 — 맞닿은 면 위 점은 쓰지 않는다
    expect(summary([big, mesh('flush', [box([30, 0, 0], [40, 60, 40])])])).toEqual(['flush in big']);
    const cross = findInterference([big, mesh('cross', [box([90, 10, 10], [110, 20, 20])])]).pairs;
    expect(cross).toHaveLength(1);
    expect(cross[0]!.inside).toBeUndefined();
    expect(cross[0]!.count).toBeGreaterThan(0);
  });

  it('밖에서 맞닿기만 한 상자, 떨어진 상자, 상자가 들어도 입체 밖(오목한 곳)인 부품은 간섭이 아니다', () => {
    expect(summary([big, mesh('touch', [box([100, 0, 0], [120, 60, 40])])])).toEqual([]);
    expect(summary([big, mesh('far', [box([200, 0, 0], [220, 10, 10])])])).toEqual([]);
    // ㄷ자(바닥과 두 벽) 안쪽 빈 곳에 든 상자: 범위 상자는 들지만 입체 밖
    const u = mesh('u', [box([0, 0, 0], [100, 60, 10]), box([0, 0, 10], [10, 60, 40]), box([90, 0, 10], [100, 60, 40])]);
    expect(summary([u, mesh('in-u', [box([40, 20, 20], [60, 40, 30])])])).toEqual([]);
  });

  it('빈 곳(BREP_WITH_VOIDS — 안쪽 껍질은 거꾸로 감김) 안에 든 부품은 안에 들지 않음, 입체 살 속이면 안에 듦', () => {
    const hollow = mesh('hollow', [box([0, 0, 0], [100, 100, 100]), box([20, 20, 20], [80, 80, 80], true)]);
    expect(summary([hollow, mesh('in-void', [box([40, 40, 40], [60, 60, 60])])])).toEqual([]);
    expect(summary([hollow, mesh('in-wall', [box([2, 2, 2], [10, 10, 10])])])).toEqual(['in-wall in hollow']);
  });

  it('같은 자리에 겹쳐 놓인 같은 부품은 안에 듦 한 쌍, 열린 면(닫히지 않은 그물)은 건너뛴다, 감기가 거꾸로인 안쪽 입체도', () => {
    expect(summary([mesh('one', [box([0, 0, 0], [10, 10, 10])]), mesh('two', [box([0, 0, 0], [10, 10, 10])])])).toHaveLength(1);
    expect(summary([big, mesh('open', [box([10, 10, 10], [20, 20, 20])], false)])).toEqual([]);
    expect(summary([mesh('open-big', [box([0, 0, 0], [100, 60, 40])], false), mesh('small', [box([10, 10, 10], [20, 20, 20])])])).toEqual([]);
    expect(summary([big, mesh('rev', [box([10, 10, 10], [20, 20, 20], true)])])).toEqual(['rev in big']);
  });

  it('STEP 조립: 상자 안의 원기둥·구(곡면 삼각형, 자리 변환)는 안에 듦, 상자 밖 구는 아님', () => {
    const w = new StepText();
    const ctx = w.context();
    const box40 = w.product('box', [cube(w, 40).solid], ctx);
    const pin = w.product('pin', [cylinder(w, 3, 10)], ctx);
    const ball = w.product('ball', [sphere(w, 4)], ctx);
    const g = [w.ax2([0, 0, 0]), w.ax2([20, 20, 5]), w.ax2([10, 30, 30]), w.ax2([80, 0, 0])];
    const root = w.product('asm', g, ctx, 'SHAPE_REPRESENTATION');
    w.place(root, box40, g[0]!, 'box-1');
    w.place(root, pin, g[1]!, 'pin-1');
    w.place(root, ball, g[2]!, 'ball-1');
    w.place(root, ball, g[3]!, 'ball-2');
    const s = stepToScene(w.bytes());
    expect(s.meshes.every((m) => m.closed)).toBe(true);
    const name = new Map(s.meshes.map((m) => [m.id, m.group]));
    const r = findInterference(s.meshes);
    expect(r.pairs.map((p) => `${name.get(p.a)}${p.inside ? ' in ' : ' x '}${name.get(p.b)}`).sort()).toEqual(['ball in box', 'pin in box']);
  });
});

describe('546차: 옆면이 같은 평면인 겹침과 곡면을 나눈 현 때문에 생긴 교차', () => {
  it('폭이 같은 막대가 길이로 겹치면(옆면이 모두 같은 평면) 간섭 — 겹친 면을 강조한다. 나란히 맞닿은 것·이어 붙은 것은 아니다', () => {
    const a = mesh('a', [box([0, 0, 0], [10, 10, 10])]);
    const r = findInterference([a, mesh('b', [box([8, 0, 0], [18, 10, 10])])]).pairs;
    expect(r.map((p) => [p.a, p.b, p.inside])).toEqual([['a', 'b', undefined]]);
    expect(r[0]!.count).toBeGreaterThan(0);
    expect(r[0]!.trisA.length).toBeGreaterThan(0);
    expect(r[0]!.trisB.length).toBeGreaterThan(0);
    // 두 축으로 함께 어긋난 겹침(윗면·아랫면만 같은 평면)은 전처럼 교차로
    expect(summary([a, mesh('c', [box([8, 8, 0], [18, 18, 10])])])).toEqual(['a x c']);
    // 끝 면이 맞닿은 막대(네 옆면은 같은 평면이고 바깥쪽도 같지만 변만 닿음), 위아래로 쌓은 것, 구석만 닿은 것
    expect(summary([a, mesh('d', [box([10, 0, 0], [20, 10, 10])])])).toEqual([]);
    expect(summary([a, mesh('e', [box([2, 2, 10], [8, 8, 20])])])).toEqual([]);
    expect(summary([a, mesh('f', [box([10, 10, 0], [20, 20, 10])])])).toEqual([]);
    // 거꾸로 감긴 그물·거울 자리 변환에서도 바깥쪽으로 가른다
    expect(summary([a, mesh('g', [box([8, 0, 0], [18, 10, 10], true)])])).toEqual(['a x g']);
    const mirror = (x: number): number[] => [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, 0, 0, 1];
    expect(summary([a, { ...mesh('h', [box([0, 0, 0], [10, 10, 10])]), matrix: mirror(18) }])).toEqual(['a x h']);
    expect(summary([a, { ...mesh('i', [box([0, 0, 0], [10, 10, 10])]), matrix: mirror(20) }])).toEqual([]);
    // 같은 자리 두 부품은 전처럼 안에 듦, 열린 면은 안팎을 몰라 넣지 않는다
    expect(findInterference([a, mesh('j', [box([0, 0, 0], [10, 10, 10])])]).pairs[0]!.inside).toBe(true);
    expect(summary([a, mesh('k', [box([8, 0, 0], [18, 10, 10])], false)])).toEqual([]);
  });

  /** 한 문서에 [이름, 만들기, 자리, Z, X]를 놓고 면 표와 함께(앱이 워커에 보내는 꼴) 검사한 쌍 이름 */
  const pairsOf = (unit: 'mm' | 'inch', items: [string, (w: StepText) => number, P3, P3?, P3?][], faces = true): string[] => {
    const w = new StepText();
    const ctx = w.context(unit);
    const at = items.map(([, , o, z, x]) => w.ax2(o, z, x));
    const parts = items.map(([n, make]) => w.product(n, [make(w)], ctx));
    const root = w.product('asm', at, ctx, 'SHAPE_REPRESENTATION');
    items.forEach(([n], i) => w.place(root, parts[i]!, at[i]!, n));
    const s = stepToScene(w.bytes());
    const name = new Map(s.meshes.map((m) => [m.id, m.group]));
    return findInterference(checkMeshes(s.meshes, faces ? stepFaceIndex(s) : null)).pairs.map((p) => [name.get(p.a), name.get(p.b)].sort().join('+')).sort();
  };
  const plate = (w: StepText): number => plateWithHole(w, '');
  const pin = (rad: number, h: number) => (w: StepText): number => cylinder(w, rad, h, '');
  /** 축을 조금 돌려 구멍과 축의 나눈 자리가 어긋나게 */
  const turn: [P3, P3] = [[0, 0, 1], [Math.cos(0.17), Math.sin(0.17), 0]];

  it.each(['mm', 'inch'] as const)('구멍 반지름 2에 든 축(%s): 같은 지름·조금 가는 것·한쪽으로 닿은 것·면 높이가 같은 것은 간섭 아님, 굵은 것·벽을 파고든 것은 간섭', (unit) => {
    const fit: [string, (w: StepText) => number, P3, P3?, P3?][] = [
      ['p1', plate, [0, 0, 0]], ['same', pin(2, 6), [10, 5, -2], ...turn],
      ['p2', plate, [0, 30, 0]], ['loose', pin(1.99, 6), [10, 35, -2], ...turn],
      ['p3', plate, [0, 60, 0]], ['lean', pin(1.9, 6), [10.1, 65, -2], ...turn],
      ['p4', plate, [0, 90, 0]], ['flush', pin(2, 2), [10, 95, 0], ...turn],
    ];
    expect(pairsOf(unit, fit)).toEqual([]);
    // 면 표가 없으면(옛 결과) 가르지 못한다 — 나눈 삼각형이 엇갈린 그대로
    expect(pairsOf(unit, fit, false)).not.toEqual([]);
    expect(
      pairsOf(unit, [
        ['q1', plate, [0, 0, 0]], ['tight', pin(2.02, 6), [10, 5, -2], ...turn],
        ['q2', plate, [0, 30, 0]], ['shift', pin(1.9, 6), [10.3, 35, -2], ...turn],
        ['q3', plate, [0, 60, 0]], ['buried', pin(2.05, 1), [10, 65, 0.5], ...turn], // 두께 안에 묻혀 구멍 벽하고만 만난다
        ['q4', plate, [0, 90, 0]], ['key', (w) => cube(w, 1).solid, [11.5, 94.5, 0.5]],
      ]),
    ).toEqual(['buried+q3', 'key+q4', 'q1+tight', 'q2+shift']);
  });

  it('원환 안쪽에 꼭 맞는 축은 간섭 아님, 조금 굵으면 간섭', () => {
    const ring = (w: StepText): number => torus(w, 4, 1, '');
    expect(pairsOf('mm', [['ring', ring, [0, 0, 0]], ['pin', pin(3, 6), [0, 0, -3], ...turn]])).toEqual([]);
    expect(pairsOf('mm', [['ring', ring, [0, 0, 0]], ['pin', pin(3.1, 6), [0, 0, -3], ...turn]])).toEqual(['pin+ring']);
  });

  /**
   * z축 둘레로 단면(반지름, 높이 — 바깥에서 보아 면마다 이어지는 차례)을 돌린 닫힌 그물과 면 표. 끝이 축이 아닌 원이면 가운데 점 없이 부챗살로 막는다
   * (삼각형 꼭짓점이 모두 원 위에 놓이는 꼴). n각, turn만큼 돌림
   */
  const lathe = (id: string, prof: [number, number][], n: number, spin = 0): InterferenceMesh => {
    const positions: number[] = [];
    const indices: number[] = [];
    const triStart = [0];
    const kinds: number[] = [];
    const params: number[] = [];
    const ring = ([r, z]: [number, number]): number[] =>
      Array.from({ length: n }, (_, i) => (positions.push(r * Math.cos(spin + (2 * Math.PI * i) / n), r * Math.sin(spin + (2 * Math.PI * i) / n), z), positions.length / 3 - 1));
    const face = (kind: number, r: number): void => {
      triStart.push(indices.length / 3);
      kinds.push(kind);
      params.push(r, 0, 0, 0, 1, 0, 0, 0);
    };
    const cap = (at: [number, number], up: boolean): void => {
      const c = ring(at);
      for (let i = 1; i < n - 1; i++) indices.push(c[0]!, ...(up ? [c[i]!, c[i + 1]!] : [c[i + 1]!, c[i]!]));
      face(0, 0);
    };
    cap(prof[0]!, false);
    for (let k = 1; k < prof.length; k++) {
      const [a, b] = [ring(prof[k - 1]!), ring(prof[k]!)];
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        indices.push(a[i]!, a[j]!, b[j]!, a[i]!, b[j]!, b[i]!);
      }
      face(prof[k - 1]![1] === prof[k]![1] ? 0 : 1, prof[k]![0]);
    }
    cap(prof[prof.length - 1]!, true);
    return { id, positions: new Float32Array(positions), indices: new Uint32Array(indices), closed: true, faces: { triStart: new Uint32Array(triStart), kinds: new Uint8Array(kinds), params: new Float64Array(params), names: ['plane', 'cylinder'] } };
  };

  it('지름이 같은 핀이 막힌 구멍의 바닥·단을 뚫으면 간섭(만난 자리가 모두 벽 바로 옆이어도) — 바닥에 닿기만 하면 아니다', () => {
    // 바깥 반지름 5, 높이 10, 반지름 2 구멍이 z = 5까지
    const cup = lathe('cup', [[5, 0], [5, 10], [2, 10], [2, 5]], 24);
    const rod = (id: string, r: number, lo: number, hi: number): InterferenceMesh => lathe(id, [[r, lo], [r, hi]], 24, 0.1);
    expect(summary([cup, rod('seated', 2, 5, 14)])).toEqual([]);
    expect(summary([cup, rod('deep', 2, 3, 14)])).toEqual(['cup x deep']);
    expect(summary([cup, rod('deep-thin', 1.99, 3, 14)])).toEqual(['cup x deep-thin']);
    // 단이 있는 구멍: 위쪽 반지름 3 자리에 꼭 맞는 핀이 단(z = 5)을 뚫음
    const step = lathe('step', [[5, 0], [5, 10], [3, 10], [3, 5], [2, 5], [2, 2]], 24);
    expect(summary([step, rod('on-step', 3, 5, 14)])).toEqual([]);
    expect(summary([step, rod('through-step', 3, 4, 14)])).toEqual(['step x through-step']);
  });
});

describe('547차: 같은 모양끼리의 끼움(꼭 맞음 → 아님, 0.05 mm 파고듦 → 간섭)', () => {
  type Make = (w: StepText) => number;
  const turned = (prof: Seg[]): Make => (w) => revolve(w, prof);
  const cut = (loops: Seg[][], z0: number, z1: number): Make => (w) => extrude(w, loops, z0, z1);
  const rod = (r: number, z0: number, z1: number): Make => turned(pts([0, z0], [r, z0], [r, z1], [0, z1]));
  const D = 0.05;
  /** 세계 자리 둘: 그대로와, 기울이고 x를 뒤집은 거울 자리(감기가 거꾸로 된다) */
  const [c, s] = [Math.cos(0.7), Math.sin(0.7)];
  const mirrored = [-1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 3, -7, 11, 1];
  const times = (a: readonly number[], b: readonly number[]): number[] =>
    Array.from({ length: 16 }, (_, i) => [0, 1, 2, 3].reduce((q, k) => q + a[k * 4 + (i % 4)]! * b[Math.floor(i / 4) * 4 + k]!, 0));
  /** 짝마다 두 자리에서 앱이 워커에 보내는 꼴로 검사해, 답과 다른 것만 「이름: 나온 답」으로 */
  const wrong = (want: boolean, cases: Record<string, [Make, Make, P3?, P3?, P3?]>): string[] =>
    Object.entries(cases).flatMap(([name, [a, b, at = [0, 0, 0], z = [0, 0, 1], x]]) => {
      const w = new StepText();
      const ctx = w.context('mm');
      const parts = [w.product('a', [a(w)], ctx), w.product('b', [b(w)], ctx)];
      const places = [w.ax2([0, 0, 0]), w.ax2(at as P3, z as P3, x ?? (z[2] ? [1, 0, 0] : [0, 0, 1]))];
      const root = w.product('asm', places, ctx, 'SHAPE_REPRESENTATION');
      parts.forEach((p, i) => w.place(root, p, places[i]!, 'ab'[i]!));
      const scene = stepToScene(w.bytes());
      if (scene.meshes.length !== 2 || scene.meshes.some((m) => !m.closed)) return [`${name}: 닫힌 그물 둘이 아님`];
      const ms = checkMeshes(scene.meshes, stepFaceIndex(scene));
      const there = ms.map((m) => ({ ...m, matrix: times(mirrored, m.matrix ? Array.from(m.matrix) : [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]) }));
      return [ms, there].flatMap((q, i) => {
        const r = findInterference(q).pairs;
        return r.length > 0 === want ? [] : [`${name}${i ? '(거울)' : ''}: ${r.length ? `간섭${r[0]!.inside ? '(안에 듦)' : ''}` : '아님'}`];
      });
    });
  /** 돌린 부품끼리는 나눈 자리가 어긋나게 9.7° 돌려 놓는다 */
  const spin: [P3, P3, P3] = [[0, 0, 0], [0, 0, 1], [Math.cos(0.17), Math.sin(0.17), 0]];
  const down = (d: number): [P3, P3, P3] => [[0, 0, -d], spin[1], spin[2]];

  // 카운터보어(반지름 3 · 5.5, 턱 z = 6)와 카운터싱크(반지름 3 → 6, z = 7 → 10)
  const bore = turned(pts([3, 0], [10, 0], [10, 10], [5.5, 10], [5.5, 6], [3, 6]));
  const screw = turned(pts([0, -2], [3, -2], [3, 6], [5.5, 6], [5.5, 10], [0, 10]));
  const sink = turned(pts([3, 0], [10, 0], [10, 10], [6, 10], [3, 7]));
  const flat = turned(pts([0, -2], [3, -2], [3, 7], [6, 10], [0, 10]));
  const flatThin = turned(pts([0, -2], [2.8, -2], [2.8, 6.8], [6, 10], [0, 10]));
  // 3° 원뿔 끼움
  const wide = 5 + 20 * Math.tan((3 * Math.PI) / 180);
  const socket = turned(pts([5, 0], [12, 0], [12, 20], [wide, 20]));
  const plug = turned(pts([0, 0], [5, 0], [wide, 20], [0, 20]));
  // 볼 소켓(반지름 5, 입구 z = 2)
  const cupOf: Make = turned([{ p: [0, -8] }, { p: [9, -8] }, { p: [9, 2] }, { p: [Math.sqrt(21), 2], arc: [0, 0, false] }, { p: [0, -5] }]);
  const ball = (r: number): Make => (w) => sphere(w, r, '');
  // 장원 구멍 판(반지름 4, 곧은 길이 16, 두께 6)과 키
  const slotted = cut([rect(-20, -10, 20, 10), rev(slot(16, 4))], 0, 6);
  const key = (r: number, z0: number, z1: number, l = 16): Make => cut([slot(l, r)], z0, z1);
  // 안쪽 모서리를 반지름 2로 둥글린 ㄴ 받침과, 모서리를 r로 둥글린(0이면 각진) 토막
  const ell = cut([[{ p: [-5, -5] }, { p: [20, -5] }, { p: [20, 0] }, { p: [2, 0], arc: [2, 2, false] }, { p: [0, 2] }, { p: [0, 20] }, { p: [-5, 20] }]], 0, 10);
  const block = (r: number, z0 = 1, z1 = 9): Make => cut([r ? [{ p: [0, r], arc: [r, r, true] }, ...pts([r, 0], [15, 0], [15, 15], [0, 15])] : rect(0, 0, 15, 15)], z0, z1);
  // 어깨를 반지름 1로 둥글린 축과 입구를 r로 둥글린 허브
  const shoulder = turned([...pts([0, 0], [10, 0], [10, 5]), { p: [6, 5], arc: [6, 6, false] }, ...pts([5, 6], [5, 20], [0, 20])]);
  const hub = (r: number): Make => turned(r ? [...pts([5 + r, 5], [9, 5], [9, 15], [5, 15]), { p: [5, 5 + r], arc: [5 + r, 5 + r, true] }] : pts([5, 5], [9, 5], [9, 15], [5, 15]));
  // 반원 홈(반지름 1) 있는 축
  const groove = turned([...pts([0, 0], [5, 0]), { p: [5, 4], arc: [5, 5, false] }, ...pts([5, 6], [5, 10], [0, 10])]);
  const ring = (r: number): Make => (w) => torus(w, 5, r, '');
  // 관(안 반지름 3)과 막힌 구멍(반지름 3, 바닥 z = 5)
  const pipe = turned(pts([3, 0], [8, 0], [8, 10], [3, 10]));
  const blind = turned(pts([0, 0], [10, 0], [10, 10], [3, 10], [3, 5], [0, 5]));

  it('꼭 맞거나 조금 헐거우면 간섭 아님: 나사 머리 · 원뿔 · 볼 · 장원 키 · 필렛 · 어깨 · 고리', () => {
    expect(
      wrong(false, {
        카운터보어: [bore, screw, ...spin],
        카운터싱크: [sink, flat, ...spin],
        '카운터싱크 가는 몸': [sink, flatThin, ...spin],
        '원뿔 끼움': [socket, plug, ...spin],
        '볼 소켓': [cupOf, ball(5), ...spin],
        '장원 키 묻힘': [slotted, key(4, 1, 5)],
        '장원 키 면 높이 같음': [slotted, key(4, 0, 6)],
        '장원 키 위로 나옴': [slotted, key(4, 2, 9)],
        '장원 키 조금 작음': [slotted, key(3.98, 1, 5)],
        '필렛에 같은 필렛': [ell, block(2)],
        '필렛에 같은 필렛 면 높이 같음': [ell, block(2, 0, 10)],
        '어깨에 같은 둥글림': [shoulder, hub(1), ...spin],
        '반원 홈 고리': [groove, ring(1), [0, 0, 5], spin[1], spin[2]],
        '구멍 모서리에 얹힌 볼': [pipe, ball(5), [0, 0, 14], spin[1], spin[2]],
        '구멍 속에 다 든 핀': [blind, rod(3, 6, 9), ...spin],
      }),
    ).toEqual([]);
  }, 30_000);

  it('0.05 mm 파고들면 간섭: 축 방향 · 굵기 · 길이 · 옆으로, 각진 모서리와 작은 둥글림은 필렛을 파고든다', () => {
    expect(
      wrong(true, {
        '카운터보어 깊음': [bore, screw, ...down(D)],
        '카운터싱크 깊음': [sink, flat, ...down(D)],
        '카운터싱크 가는 몸 깊음': [sink, flatThin, ...down(D)],
        '원뿔 끼움 더 들어감': [socket, plug, ...down(D)],
        '볼 소켓에 큰 볼': [cupOf, ball(5 + D), ...spin],
        '볼 소켓 내려감': [cupOf, ball(5), ...down(D)],
        '장원 키 굵음': [slotted, key(4 + D, 1, 5)],
        '장원 키 김': [slotted, key(4, 1, 5, 16 + 2 * D)],
        '장원 키 옆으로': [slotted, key(4, 1, 5), [D, 0, 0]],
        '필렛에 각진 모서리': [ell, block(0)],
        '필렛에 작은 둥글림': [ell, block(2 - D)],
        '필렛에 대각으로': [ell, block(2), [-D, -D, 0]],
        '어깨에 각진 구멍': [shoulder, hub(0), ...spin],
        '어깨에 더 들어감': [shoulder, hub(1), ...down(D)],
        '반원 홈 고리 위로': [groove, ring(1), [0, 0, 5 + D], spin[1], spin[2]],
        '반원 홈 고리 굵음': [groove, ring(1 + D), [0, 0, 5], spin[1], spin[2]],
        '구멍 모서리 볼 내려감': [pipe, ball(5), [0, 0, 14 - D], spin[1], spin[2]],
        '막힌 구멍 바닥': [blind, rod(3, 5 - D, 14), ...spin],
      }),
    ).toEqual([]);
  }, 30_000);

  it('곡면 벽을 뚫는 가는 침과 뚫지 않은 곳에 박은 부시는 간섭(현 거르기가 진짜를 지우지 않는다), 벽에 닿지 않은 침은 아님', () => {
    const out: P3 = [1, 0, 0];
    const needles = (r: number): Record<string, [Make, Make, P3?, P3?, P3?]> => ({
      [`장원 끝 벽 ${r}`]: [slotted, rod(r, 0, 9), [5, 0, 3], out],
      [`막힌 구멍 벽 ${r}`]: [blind, rod(r, 0, 5), [0, 0, 7], out],
      [`카운터싱크 벽 ${r}`]: [sink, rod(r, 0, 5), [2, 0, 8.5], out],
      [`볼 소켓 바닥 ${r}`]: [cupOf, rod(r, 0, 6), [0, 0, 0], [0, 0, -1]],
      [`필렛 ${r}`]: [ell, rod(r, 0, 4), [2, 2, 5], [-Math.SQRT1_2, -Math.SQRT1_2, 0]],
      [`반원 홈 바닥 ${r}`]: [groove, rod(r, 0, 3), [6, 0, 5], [-1, 0, 0]],
    });
    const bush = turned(pts([3, 2], [5, 2], [5, 9], [3, 9]));
    expect(wrong(true, { ...needles(0.004), ...needles(0.03), ...needles(0.5), '뚫지 않은 곳의 부시': [pipe, bush, ...spin] })).toEqual([]);
    expect(wrong(false, { '떠 있는 침': [blind, rod(0.03, 0, 2.8), [0, 0, 7], out] })).toEqual([]);
  }, 30_000);

  // 548차: 나눈 자리가 같으면(돌리지 않고 놓은 나사 · 모난 홈의 토막) 옆면끼리 꼭 겹쳐, 더 들어간 턱 · 바닥이 상대 살 속에 통째로 들고 아무 면도 뚫지 않는다
  /** 반지름 r 구멍(높이 30)의 z = 10 ~ 14에 e만큼 나온 턱 / r 핀(z = 2 ~ 28)의 같은 자리에 두른 띠(e < 0이면 홈) */
  const lipped = (r: number, e: number): Make => turned(pts([r, 0], [2 * r, 0], [2 * r, 30], [r, 30], ...(e ? ([[r, 14], [r - e, 14], [r - e, 10], [r, 10]] as [number, number][]) : [])));
  const banded = (r: number, e: number): Make => turned(pts([0, 2], [r, 2], ...(e ? ([[r, 10], [r + e, 10], [r + e, 14], [r, 14]] as [number, number][]) : []), [r, 28], [0, 28]));
  const hex = pts(...Array.from({ length: 6 }, (_, i): [number, number] => [6 * Math.cos(0.1 + (Math.PI * i) / 3), 6 * Math.sin(0.1 + (Math.PI * i) / 3)]));
  const wedge = pts([-8, 0], [8, -1], [8, 1]);
  /** 40 × 40 × 10 판의 막힌 홈(바닥 z = 4) */
  const pocket = (hole: Seg[]): Make => (w) => extrude(w, [rect(-20, -20, 20, 20), rev(hole)], 0, 10, 4);

  it('548차: 나눈 자리가 같은 채 파고들어도 간섭 — 나눈 현보다 얕은 턱과 띠, 돌리지 않고 놓은 나사 머리, 모난 홈 바닥을 뚫은 토막', () => {
    const shallow = Object.fromEntries(
      [[100, 0.01], [100, 0.05], [100, 0.1], [40, 0.03], [10, 0.05]].flatMap(([r, e]): [string, [Make, Make]][] => [
        [`턱 ${r} · ${e}`, [lipped(r!, e!), banded(r!, 0)]],
        [`띠 ${r} · ${e}`, [lipped(r!, 0), banded(r!, e!)]],
      ]),
    );
    expect(
      wrong(true, {
        ...shallow,
        '카운터보어 깊음(같은 각)': [bore, screw, [0, 0, -D]],
        '막힌 구멍 바닥(같은 각)': [blind, rod(3, 5 - D, 14)],
        '육각 머리 0.05': [pocket(hex), cut([hex], 4 - D, 14)],
        '육각 머리 3': [pocket(hex), cut([hex], 1, 14)],
        '홈 속에 다 든 육각 3': [pocket(hex), cut([hex], 1, 9)],
        '뾰족한 키': [pocket(wedge), cut([wedge], 4 - D, 14)],
      }),
    ).toEqual([]);
  }, 30_000);

  it('548차: 나눈 자리가 같은 채 꼭 맞으면 간섭 아님 — 바닥에 닿음 · 떠 있음 · 면 높이 같음 · 홈이 턱을 피함 · 턱에 얹힘, 기울여 놓은 큰 구멍', () => {
    expect(
      wrong(false, {
        '큰 구멍과 핀': [lipped(100, 0), banded(100, 0)],
        '턱을 피한 홈': [lipped(100, 0.1), banded(100, -0.1)],
        '턱보다 가는 핀': [lipped(100, 0.1), banded(99.9, 0)],
        '턱에 얹힌 핀': [lipped(100, 0.1), rod(100, 14, 28)],
        '카운터보어(같은 각)': [bore, screw],
        '카운터싱크(같은 각)': [sink, flat],
        '볼 소켓(같은 각)': [cupOf, ball(5)],
        '반원 홈 고리(같은 각)': [groove, ring(1), [0, 0, 5]],
        '막힌 구멍 핀(같은 각)': [blind, rod(3, 5, 14)],
        '육각 바닥': [pocket(hex), cut([hex], 4, 14)],
        '육각 떠 있음': [pocket(hex), cut([hex], 5, 14)],
        '육각 면 높이 같음': [pocket(hex), cut([hex], 4, 10)],
        '육각 속에 다 듦': [pocket(hex), cut([hex], 5, 9)],
        '뾰족한 키 바닥': [pocket(wedge), cut([wedge], 4, 14)],
        // 축이 좌표축과 나란하지 않은 큰 구멍: 한 바퀴 벽의 방향을 반올림 찌꺼기로 잡아 간섭이라 했다
        '기울여 놓은 큰 구멍': [lipped(250, 0), rod(250, -2, 38), ...spin],
      }),
    ).toEqual([]);
  }, 30_000);

  it('548차: 살 속에 든 꼭짓점이 달린 삼각형을 강조하고(턱은 턱의 면만), 겹친 부피는 현의 몫에 묻히면 싣지 않는다', () => {
    const check = (a: Make, b: Make, turn = 0, chordTolerance?: number) => {
      const w = new StepText();
      const ctx = w.context('mm');
      const at = [0, (turn * Math.PI) / 180].map((t) => w.ax2([0, 0, 0], [0, 0, 1], [Math.cos(t), Math.sin(t), 0]));
      const parts = [w.product('a', [a(w)], ctx), w.product('b', [b(w)], ctx)];
      const root = w.product('asm', at, ctx, 'SHAPE_REPRESENTATION');
      parts.forEach((p, i) => w.place(root, p, at[i]!, 'ab'[i]!));
      const scene = stepToScene(w.bytes(), { chordTolerance });
      const { pairs } = findInterference(checkMeshes(scene.meshes, stepFaceIndex(scene)));
      return { scene, p: pairs[0], volumes: overlapVolumes(scene.meshes, pairs) };
    };
    const nut = check(pocket(hex), cut([hex], 1, 14));
    // 반지름 6 육각의 넓이 × 깊이 3
    expect(nut.p!.volume! / (((3 * Math.sqrt(3)) / 2) * 36 * 3)).toBeCloseTo(1, 2);
    const { p: thin, volumes } = check(lipped(100, 0.05), banded(100, 0));
    // 턱의 겹친 부피는 126 mm³ — 어림은 현의 몫까지 더해 860쯤이라 싣지 않는다
    expect([thin!.volume, volumes.done, volumes.left, volumes.thin]).toEqual([undefined, 1, 0, 1]);
    // 나눈 자리를 어긋나게 돌려 놓아 뚫는 자리가 생긴 턱도 같다
    const spun = check(lipped(100, 0.05), banded(100, 0), 9.7);
    expect([spun.p!.volume, spun.volumes.thin]).toEqual([undefined, 1]);
    // 0.5 mm 턱은 그대로(답과 10% 안)
    const deep = check(lipped(10, 0.5), banded(10, 0));
    expect(deep.volumes.thin).toBeUndefined();
    expect(Math.abs(deep.p!.volume! / (Math.PI * (10 ** 2 - 9.5 ** 2) * 4) - 1)).toBeLessThan(0.1);
    // 강조는 두 부품의 원이 같은 자리에서 나뉘어 벽끼리 뚫지 않을 때 턱의 면만이다. 601차까지는 핀이 구멍의 꼭 두 배로 나뉘어(138 · 69토막) 이 장면이 저절로 그랬다. 크기가 다른 부품은 나눈 수가
    // 다르므로 둘을 같은 허용 거리로 읽는다. 현의 몫이 없으니 겹친 부피도 답(π(100² − 99.95²) × 4)과 10% 안으로 싣는다
    const { scene, p } = check(lipped(100, 0.05), banded(100, 0), 0, 0.4);
    expect(Math.abs(p!.volume! / (Math.PI * (100 ** 2 - 99.95 ** 2) * 4) - 1)).toBeLessThan(0.1);
    const lip = scene.meshes.find((m) => m.name === 'a')!;
    const z = (lip.id === p!.a ? p!.trisA : p!.trisB).flatMap((t) => [0, 1, 2].map((c) => lip.positions[lip.indices![t * 3 + c]! * 3 + 2]! + (lip.origin?.[2] ?? 0)));
    expect([p!.inside, p!.count > 0, Math.min(...z), Math.max(...z)]).toEqual([undefined, true, 10, 14]);
  });
});

describe('549차: 식을 모르는 자유 곡면(돌출 · 회전 · B-스플라인으로 적은 원기둥) 옆', () => {
  type Make = (w: StepText) => number;
  const FORMS = ['돌출', '회전', 'B-스플라인'] as const;
  const turned = (prof: Seg[]): Make => (w) => revolve(w, prof);
  /** 반지름 r, 깊이 h인 막힌 구멍(바닥 z = 0)과, 반지름이 c만큼 가늘고 바닥을 d만큼 뚫은 핀 */
  const hole = (r: number, h: number): Make => turned(pts([0, -10], [2 * r, -10], [2 * r, h], [r, h], [r, 0], [0, 0]));
  const pin = (r: number, h: number, c: number, d: number): Make => turned(pts([0, -d], [r - c, -d], [r - c, h + 4], [0, h + 4]));
  const check = (a: Make, b: Make, form: FreeText['form'], other: FreeText['form'] = '', turn = 0) => {
    const w = new FreeText();
    const ctx = w.context('mm');
    w.form = form;
    const pa = w.product('a', [a(w)], ctx);
    w.form = other;
    const pb = w.product('b', [b(w)], ctx);
    const t = (turn * Math.PI) / 180;
    const at = [w.ax2([0, 0, 0]), w.ax2([0, 0, 0], [0, 0, 1], [Math.cos(t), Math.sin(t), 0])];
    const root = w.product('asm', at, ctx, 'SHAPE_REPRESENTATION');
    [pa, pb].forEach((p, i) => w.place(root, p, at[i]!, 'ab'[i]!));
    const scene = stepToScene(w.bytes());
    expect(scene.meshes.map((m) => m.closed)).toEqual([true, true]);
    const { pairs } = findInterference(checkMeshes(scene.meshes, stepFaceIndex(scene)));
    return { p: pairs[0], volumes: overlapVolumes(scene.meshes, pairs) };
  };

  it('깊은 구멍의 바닥을 뚫은 같은 지름의 핀을 찾는다(전에는 구멍이 길수록 벽 옆이라며 세지 않아 길이 40에서 3 mm, 길이 90에서 6 mm를 놓쳤다)', () => {
    const missed: string[] = [];
    for (const form of FORMS)
      for (const [r, h, d] of [[5, 40, 1], [5, 40, 3], [5, 40, 6], [20, 90, 3], [20, 90, 6]] as const)
        for (const other of ['', form] as const) {
          const { p } = check(hole(r, h), pin(r, h, 0, d), form, other);
          if (!p || p.snug) missed.push(`${form}/${other || '원기둥'} r${r} h${h} 깊이 ${d}: ${p ? '꼭 맞음?' : '아님'}`);
        }
    expect(missed).toEqual([]);
  }, 30_000);

  it('꼭 맞거나 현보다 얕게 겹친 쌍은 snug로 알리고 부피를 싣지 않는다 — 현보다 깊은 것 · 식을 아는 면에는 붙지 않는다', () => {
    const wrong: string[] = [];
    const see = (name: string, want: string, form: FreeText['form'], other: FreeText['form'], a: Make, b: Make, turn = 0): void => {
      const { p } = check(a, b, form, other, turn);
      const got = !p ? '아님' : p.snug ? (p.volume === undefined ? '꼭 맞음?' : '꼭 맞음?(부피)') : '간섭';
      if (got !== want) wrong.push(`${name} ${form}/${other} ${turn}: ${got}`);
    };
    for (const form of FORMS)
      for (const turn of [0, 9.7]) {
        see('바닥에 닿음', '꼭 맞음?', form, '', hole(5, 10), pin(5, 10, 0, 0), turn);
        see('떠 있음', '꼭 맞음?', form, form, hole(5, 10), pin(5, 10, 0, -1), turn);
        see('가는 핀', '아님', form, '', hole(5, 10), pin(5, 10, 0.4, 0), turn);
        see('가는 핀이 바닥을 뚫음', '간섭', form, '', hole(5, 10), pin(5, 10, 0.4, 3), turn);
        see('같은 핀이 바닥을 뚫음', '간섭', form, form, hole(5, 10), pin(5, 10, 0, 3), turn);
        see('1 mm 굵은 핀', '간섭', form, '', hole(5, 10), pin(5, 10, -1, -1), turn);
      }
    see('바닥에 닿음', '아님', '', '', hole(5, 10), pin(5, 10, 0, 0));
    see('굵은 핀', '간섭', '', '', hole(5, 10), pin(5, 10, -0.05, -1));
    expect(wrong).toEqual([]);
    const { p, volumes } = check(hole(5, 10), pin(5, 10, 0, 0), '돌출');
    expect([p!.faceted, p!.volume, volumes.done, volumes.thin]).toEqual([true, undefined, 1, 1]);
    // 바닥을 3 mm 뚫은 핀: 넓이 × 깊이(나눈 각만큼 작다)
    expect(check(hole(5, 10), pin(5, 10, 0, 3), '돌출').p!.volume! / (Math.PI * 25 * 3)).toBeCloseTo(1, 1);
  }, 30_000);

  it('삼각형 형식처럼 한 면이 상자 전체인 입체도, 모난 홈의 바닥을 뚫은 토막을 찾는다(모서리의 90° 꺾임은 나눈 현이 아니다)', () => {
    const got = [0, 0.05, 1, 3].map((d) => {
      const w = new StepText();
      const ctx = w.context('mm');
      const parts = [extrude(w, [rect(-12, -12, 12, 12), rev(rect(-5, -5, 5, 5))], -10, 40, 0), extrude(w, [rect(-5, -5, 5, 5)], -d, 44)];
      const at = parts.map(() => w.ax2([0, 0, 0]));
      const products = parts.map((x, i) => w.product('ab'[i]!, [x], ctx));
      const root = w.product('asm', at, ctx, 'SHAPE_REPRESENTATION');
      products.forEach((x, i) => w.place(root, x, at[i]!, 'ab'[i]!));
      const scene = stepToScene(w.bytes());
      const one = checkMeshes(scene.meshes, stepFaceIndex(scene)).map((m) => ({
        ...m,
        faces: { triStart: new Uint32Array([0, m.indices!.length / 3]), kinds: new Uint8Array(1), params: new Float64Array(m.faces!.params.length), names: ['triangulated'] },
      }));
      const { pairs } = findInterference(one);
      return pairs.length ? `간섭${pairs[0]!.snug ? ' 꼭 맞음?' : ''}` : '아님';
    });
    expect(got).toEqual(['아님', '간섭', '간섭', '간섭']);
  });
});

// ───────────── 그물마다 다시 쓰기(12차) 전·후 같은 결과 ─────────────

type Tri = [V3, V3, V3];
const sub3 = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot3 = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** 11차까지의 삼각형 교차 판정(꼭짓점 배열로 셈하던 것 그대로) — 기준 */
function refCross(a: Tri, b: Tri, eps: number): boolean {
  const n1 = cross3(sub3(a[1], a[0]), sub3(a[2], a[0]));
  const l1 = Math.hypot(...n1);
  const n2 = cross3(sub3(b[1], b[0]), sub3(b[2], b[0]));
  const l2 = Math.hypot(...n2);
  if (!(l1 > 0) || !(l2 > 0)) return false;
  const d1 = dot3(n1, a[0]);
  const db = b.map((p) => (dot3(n1, p) - d1) / l1);
  if (!(Math.min(...db) < -eps && Math.max(...db) > eps)) return false;
  const d2 = dot3(n2, b[0]);
  const da = a.map((p) => (dot3(n2, p) - d2) / l2);
  if (!(Math.min(...da) < -eps && Math.max(...da) > eps)) return false;
  const dir = cross3(n1, n2);
  const k = [Math.abs(dir[0]), Math.abs(dir[1]), Math.abs(dir[2])];
  const ax = k[0]! >= k[1]! && k[0]! >= k[2]! ? 0 : k[1]! >= k[2]! ? 1 : 2;
  const span = (t: Tri, d: number[]): [number, number] | null => {
    const pts: number[] = [];
    for (let i = 0; i < 3; i++) {
      const j = (i + 1) % 3;
      const di = d[i]!;
      const dj = d[j]!;
      if ((di < 0 && dj > 0) || (di > 0 && dj < 0)) pts.push(t[i]![ax]! + (t[j]![ax]! - t[i]![ax]!) * (di / (di - dj)));
      else if (di === 0) pts.push(t[i]![ax]!);
    }
    return pts.length >= 2 ? [Math.min(...pts), Math.max(...pts)] : null;
  };
  const sa = span(a, da);
  const sb = span(b, db);
  if (!sa || !sb) return false;
  return Math.min(sa[1], sb[1]) - Math.max(sa[0], sb[0]) > eps;
}

/**
 * 11차까지의 교차 쌍 찾기(쌍마다 두 그물 전체에서 겹친 상자 안 삼각형을 다시 고르고, 칸 열쇠 Map 격자) — 기준.
 * 교차하는 쌍만(안에 듦은 바꾸지 않았다)
 */
function refPairs(meshes: InterferenceMesh[], limit: number): { a: string; b: string; count: number; trisA: number[]; trisB: number[] }[] {
  const W = meshes.map((m) => {
    const p = Float64Array.from(m.positions);
    const lo: V3 = [Infinity, Infinity, Infinity];
    const hi: V3 = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < p.length; i++) {
      lo[i % 3] = Math.min(lo[i % 3]!, p[i]!);
      hi[i % 3] = Math.max(hi[i % 3]!, p[i]!);
    }
    return { id: m.id, p, idx: m.indices!, tris: m.indices!.length / 3, lo, hi };
  });
  type Wd = (typeof W)[number];
  const vtx = (w: Wd, t: number, c: number): V3 => {
    const i = w.idx[t * 3 + c]! * 3;
    return [w.p[i]!, w.p[i + 1]!, w.p[i + 2]!];
  };
  const glo = [0, 1, 2].map((k) => Math.min(...W.map((w) => w.lo[k]!)));
  const ghi = [0, 1, 2].map((k) => Math.max(...W.map((w) => w.hi[k]!)));
  const eps = Math.max(Math.hypot(ghi[0]! - glo[0]!, ghi[1]! - glo[1]!, ghi[2]! - glo[2]!) * 1e-6, 1e-12);
  const order = W.map((_, i) => i).sort((i, j) => W[i]!.lo[0] - W[j]!.lo[0]);
  const out: ReturnType<typeof refPairs> = [];
  for (let s0 = 0; s0 < order.length; s0++)
    for (let t0 = s0 + 1; t0 < order.length; t0++) {
      const A = W[order[s0]!]!;
      const B = W[order[t0]!]!;
      if (B.lo[0] > A.hi[0] - eps) break;
      if (B.lo[1] > A.hi[1] - eps || B.hi[1] < A.lo[1] + eps || B.lo[2] > A.hi[2] - eps || B.hi[2] < A.lo[2] + eps) continue;
      const lo = [0, 1, 2].map((k) => Math.max(A.lo[k]!, B.lo[k]!) - eps);
      const hi = [0, 1, 2].map((k) => Math.min(A.hi[k]!, B.hi[k]!) + eps);
      const inBox = (w: Wd) => {
        const r: number[] = [];
        for (let t = 0; t < w.tris; t++) {
          const [a, b, c] = [vtx(w, t, 0), vtx(w, t, 1), vtx(w, t, 2)];
          if ([0, 1, 2].every((k) => !(Math.max(a[k]!, b[k]!, c[k]!) < lo[k]! || Math.min(a[k]!, b[k]!, c[k]!) > hi[k]!))) r.push(t);
        }
        return r;
      };
      const ta = inBox(A);
      const tb = inBox(B);
      if (!ta.length || !tb.length) continue;
      const cells = Math.max(1, Math.min(64, Math.round(Math.cbrt(ta.length + tb.length))));
      const cs = [0, 1, 2].map((k) => Math.max((hi[k]! - lo[k]!) / cells, 1e-12));
      const key = (x: number, y: number, z: number) => (x * 73856093) ^ (y * 19349663) ^ (z * 83492791);
      const range = (w: Wd, t: number) => {
        const v = [vtx(w, t, 0), vtx(w, t, 1), vtx(w, t, 2)];
        return [0, 1, 2].map((k) => [
          Math.max(0, Math.floor((Math.min(...v.map((q) => q[k]!)) - lo[k]!) / cs[k]!)),
          Math.min(cells - 1, Math.floor((Math.max(...v.map((q) => q[k]!)) - lo[k]!) / cs[k]!)),
        ]);
      };
      const grid = new Map<number, number[]>();
      for (const t of ta) {
        const r = range(A, t);
        for (let x = r[0]![0]!; x <= r[0]![1]!; x++)
          for (let y = r[1]![0]!; y <= r[1]![1]!; y++)
            for (let z = r[2]![0]!; z <= r[2]![1]!; z++) {
              const k = key(x, y, z);
              if (!grid.has(k)) grid.set(k, []);
              grid.get(k)!.push(t);
            }
      }
      const hitA = new Set<number>();
      const hitB = new Set<number>();
      let count = 0;
      for (const t of tb) {
        const r = range(B, t);
        const tri: Tri = [vtx(B, t, 0), vtx(B, t, 1), vtx(B, t, 2)];
        const seen = new Set<number>();
        for (let x = r[0]![0]!; x <= r[0]![1]!; x++)
          for (let y = r[1]![0]!; y <= r[1]![1]!; y++)
            for (let z = r[2]![0]!; z <= r[2]![1]!; z++)
              for (const s of grid.get(key(x, y, z)) ?? []) {
                if (seen.has(s)) continue;
                seen.add(s);
                if (refCross([vtx(A, s, 0), vtx(A, s, 1), vtx(A, s, 2)], tri, eps)) {
                  count++;
                  if (hitA.size < limit) hitA.add(s);
                  if (hitB.size < limit) hitB.add(t);
                }
              }
      }
      if (count) out.push({ a: A.id, b: B.id, count, trisA: [...hitA].sort((x, y) => x - y), trisB: [...hitB].sort((x, y) => x - y) });
    }
  return out.sort((x, y) => y.count - x.count);
}

/** 물결 높이 그물 z = h(x, y) — n×n 칸(삼각형 2n²), 정점은 float32 */
function wave(id: string, n: number, size: number, h: (x: number, y: number) => number, o: V3 = [0, 0, 0]): InterferenceMesh {
  const P = new Float32Array((n + 1) * (n + 1) * 3);
  for (let j = 0; j <= n; j++)
    for (let i = 0; i <= n; i++) {
      const x = (i / n) * size;
      const y = (j / n) * size;
      P.set([x + o[0], y + o[1], h(x, y) + o[2]], (j * (n + 1) + i) * 3);
    }
  const I = new Uint32Array(n * n * 6);
  let k = 0;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const a = j * (n + 1) + i;
      I.set([a, a + 1, a + n + 2, a, a + n + 2, a + n + 1], k);
      k += 6;
    }
  return { id, positions: P, indices: I };
}

describe('간섭 검사: 그물마다 한 번 구한 삼각형 상자·평면을 쌍 사이에 다시 써도 결과가 같다', () => {
  it('삼각형 교차 판정이 예전 셈과 같다(흩뿌린 삼각형·같은 평면·꼭짓점이 평면 위·아주 납작함)', () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648) * 2 - 1;
    const pt = (s = 1): V3 => [rnd() * s, rnd() * s, rnd() * s];
    let hits = 0;
    for (let i = 0; i < 20000; i++) {
      const a: Tri = [pt(), pt(), pt()];
      const kind = i % 5;
      const b: Tri =
        kind === 0 ? [pt(), pt(), pt()]
        : kind === 1 ? [[a[0][0], a[0][1], a[0][2]], pt(), pt()] // 꼭짓점 하나를 함께
        : kind === 2 ? [[(a[0][0] + a[1][0]) / 2, (a[0][1] + a[1][1]) / 2, (a[0][2] + a[1][2]) / 2], pt(), pt()] // a의 변 위 점
        : kind === 3 ? [pt(), pt(), [a[2][0] + 1e-9, a[2][1], a[2][2]]] // 거의 맞닿음
        : [pt(), [a[1][0] + rnd() * 1e-7, a[1][1], a[1][2]], [a[2][0], a[2][1] + rnd() * 1e-7, a[2][2]]]; // 아주 납작·거의 같은 평면
      for (const eps of [1e-9, 1e-6, 1e-3]) {
        const want = refCross(a, b, eps);
        expect(trianglesCross(a, b, eps), `${i} ${eps}`).toBe(want);
        if (want) hits++;
      }
    }
    expect(hits).toBeGreaterThan(1000);
  });

  it('여러 그물(쌍마다 겹친 상자가 다름)과 강조 삼각형 한도: 예전 방법과 쌍·교차 수·강조 삼각형이 같다', () => {
    const ms = [
      wave('a', 40, 100, (x, y) => 20 * Math.sin(x / 9) * Math.cos(y / 13)),
      wave('b', 37, 100, (x, y) => 15 * Math.cos(x / 7 + 1) + 5 * Math.sin(y / 5)),
      wave('c', 25, 60, (x, y) => 30 * Math.sin((x + y) / 11), [30, 10, -5]),
      wave('d', 18, 40, () => 3, [70, 60, 0]),
      wave('far', 10, 10, () => 0, [500, 500, 500]),
    ];
    for (const limit of [2000, 37, 5]) {
      const got = findInterference(ms, { limit }).pairs.filter((p) => !p.inside);
      expect(got.length).toBeGreaterThan(3);
      expect(got).toEqual(refPairs(ms, limit));
    }
  });

  it('겹친 상자 안 삼각형이 많아 칸이 57칸 넘는 쌍(예전 Map 격자에서 열쇠가 같은 칸 짝이 생김)도 같다', () => {
    const ms = [wave('a', 220, 100, (x, y) => 40 * Math.sin(x / 6) * Math.sin(y / 7)), wave('b', 220, 100, (x, y) => 40 * Math.cos(x / 5) * Math.sin(y / 9 + 0.5))];
    const r = findInterference(ms, { limit: 300 });
    expect(r.pairs).toHaveLength(1);
    expect(r.pairs[0]!.count).toBeGreaterThan(300);
    expect(r.pairs).toEqual(refPairs(ms, 300));
  });

  it('예전 Map 격자에서 열쇠가 같은 두 칸((22,23,45)·(56,17,13), 58칸)의 목록을 함께 보던 차례까지 같다(강조 한도 1)', () => {
    // 두 그물의 범위를 [0, 58]³으로(구석 작은 삼각형), 겹친 상자 안 삼각형이 19만여 개라 칸이 58칸(한 칸 ≈ 1)
    const corners: Tri[] = [
      [[0, 0, 0], [0.01, 0, 0], [0, 0.01, 0]],
      [[58, 58, 58], [57.99, 58, 58], [58, 57.99, 58]],
    ];
    const filler = (y0: number): Tri[] =>
      Array.from({ length: 96000 }, (_, i) => {
        const p: V3 = [1 + (i % 50) * 0.18, y0 + (Math.floor(i / 50) % 40) * 0.18, 1 + Math.floor(i / 2000) * 0.18];
        return [p, [p[0] + 0.01, p[1], p[2]], [p[0], p[1] + 0.01, p[2]]];
      });
    // B의 큰 삼각형 t: 범위가 (22,23,45) 칸과 (56,17,13) 칸을 모두 덮는다
    const T: Tri = [[22.5, 23.5, 45.5], [57.5, 17.5, 12.5], [57.5, 17.5, 30]];
    const at = (w: number[]): V3 => [0, 1, 2].map((k) => w[0]! * T[0][k]! + w[1]! * T[1][k]! + w[2]! * T[2][k]!) as V3;
    const n = cross3(sub3(T[1], T[0]), sub3(T[2], T[0]));
    const nl = Math.hypot(...n);
    const nu: V3 = [n[0] / nl, n[1] / nl, n[2] / nl];
    const e = sub3(T[2], T[1]);
    const el = Math.hypot(...e);
    const eu: V3 = [e[0] / el, e[1] / el, e[2] / el];
    // t를 뚫는 작은 삼각형: s2는 (56,17,13) 칸, s3는 x 36칸(방문 차례로는 s3가 먼저지만 예전 격자는 (22,23,45)에서 s2를 먼저 만났다)
    const pierce = (c: V3): Tri => [
      [c[0] + 0.3 * nu[0], c[1] + 0.3 * nu[1], c[2] + 0.3 * nu[2]],
      [c[0] - 0.3 * nu[0] + 0.2 * eu[0], c[1] - 0.3 * nu[1] + 0.2 * eu[1], c[2] - 0.3 * nu[2] + 0.2 * eu[2]],
      [c[0] - 0.3 * nu[0] - 0.2 * eu[0], c[1] - 0.3 * nu[1] - 0.2 * eu[1], c[2] - 0.3 * nu[2] - 0.2 * eu[2]],
    ];
    const p2 = at([0.02, 0.97, 0.01]);
    const p3 = at([0.6, 0.2, 0.2]);
    expect(p2.map(Math.floor)).toEqual([56, 17, 13]);
    expect(Math.floor(p3[0])).toBe(36);
    const toMesh = (id: string, tris: Tri[]): InterferenceMesh => ({ id, positions: new Float32Array(tris.flat(2)), indices: Uint32Array.from(tris.flatMap((_, i) => [i * 3, i * 3 + 1, i * 3 + 2])) });
    const A = toMesh('a', [...corners, ...filler(50), pierce(p3), pierce(p2)]);
    const B = toMesh('b', [...corners, ...filler(40), T]);
    const s3 = 2 + 96000;
    const s2 = s3 + 1;
    const ref = refPairs([A, B], 1);
    expect(ref).toEqual([{ a: 'a', b: 'b', count: 2, trisA: [s2], trisB: [2 + 96000] }]);
    expect(findInterference([A, B], { limit: 1 }).pairs).toEqual(ref);
    expect(findInterference([A, B], { limit: 2 }).pairs[0]!.trisA).toEqual([s3, s2]);
  });
});
