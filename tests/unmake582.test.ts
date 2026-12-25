/**
 * 582차: 분해 보기 「조립한 방향으로」 — 손으로 답을 아는 조립(partcheck.ts)에서 부품마다 어느 쪽으로 몇째에 빠지는지, 어느 진행에서도 두 부품이 새로 겹치지 않는지 본다.
 * 겹침은 떼는 셈을 쓰지 않는 간섭 검사(interference.ts)로 본다. 합성 STEP이다(실제 CAD 파일 아님)
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_DISPLAY } from '../src/app/display';
import type { ProductNode } from '../src/app/doc';
import { explodeMoves, wayAsk, wayPlan } from '../src/app/explode';
import { holeShape } from '../src/app/holetable';
import { findInterference } from '../src/app/interference';
import { readHoles } from '../src/app/pitch';
import { projectNote } from '../src/app/projectrun';
import { unmake } from '../src/app/unmake';
import { load, save } from './centercheck';
import { assemble, type Item } from './partcheck';
import { cross, type V } from './projectcheck';
import { cube, sphere, StepText, torus } from './stepText';

const HOLES: [number, number, number][] = [[10, 10, 3], [90, 10, 3]];
const plate = (name: string, z: number, h: number, r = 3): Item => ({ name, lumps: [{ box: [0, 0, 100, 40], z: [0, h], holes: r ? HOLES.map(([x, y]) => [x, y, r]) : [] }], at: [[[0, 0, z]]] });
const bolts = (z: number, l: number, down = false): Item => ({ name: 'Bolt', lumps: [{ r: 3, z: [-l, 0] }, { r: 5.5, z: [0, 4] }], at: HOLES.map(([x, y]) => (down ? [[x, y, z], [0, 0, -1], [1, 0, 0]] : [[x, y, z]])) });
const nuts = (z: number, r: number): Item => ({ name: 'Nut', lumps: [{ r: 5.5, z: [0, 5], holes: [[0, 0, r]] }], at: HOLES.map(([x, y]) => [[x, y, z]]) });
/** 상자 넷으로 지은 네모 고리 */
const ring = (name: string, at: Item['at']): Item => ({ name, lumps: [[0, 0, 40, 5], [0, 35, 40, 40], [0, 5, 5, 35], [35, 5, 40, 35]].map((box) => ({ box: box as [number, number, number, number], z: [0, 5] })), at });

/** 기울인 틀과, 그 틀로 놓은 조립 */
const [A, B] = [0.7, 0.4];
const Z: V = [Math.sin(B) * Math.cos(A), Math.sin(B) * Math.sin(A), Math.cos(B)];
const X: V = [Math.cos(B) * Math.cos(A), Math.cos(B) * Math.sin(A), -Math.sin(B)];
const Y = cross(Z, X);
const lean = (p: readonly number[]): V => [0, 1, 2].map((k) => X[k]! * p[0]! + Y[k]! * p[1]! + Z[k]! * p[2]!) as V;
const leaned = (items: readonly Item[]): Item[] => items.map((x) => ({ ...x, at: x.at.map(([o, z = [0, 0, 1], q = [1, 0, 0]]) => [lean(o), lean(z), lean(q)]) }));

/** 떼어 본 답: 「이름 단계:방향×거리」. 하위 조립은 subs의 차례대로 묶는다 */
function pull(items: readonly Item[], subs?: number[][]) {
  const d = assemble(items);
  const kids = d.products[0]!.children;
  if (subs) d.products[0]!.children = subs.map((l, i): ProductNode => ({ name: `S${i}`, productId: `S${i}`, meshIds: [], children: l.map((k) => kids[k]!) }));
  const ask = structuredClone(wayAsk(d.scene.meshes, d.scene.meshes, d.products, d.faces));
  const got = unmake(ask.pieces, ask.tree);
  const plan = wayPlan(d.scene.meshes, d.scene.meshes, d.products, got);
  const say = got.moves.map((m, i) => {
    const l: string[] = [];
    for (let k = 0; k < m.length; k += 4) l.push(`${m[k]}:${m.slice(k + 1, k + 4).map((v) => Math.round(v * 10) / 10 + 0).join()}`);
    return `${kids[i]!.name} ${l.join(' ') || '제자리'}`;
  });
  /** 그 진행에서 간섭하는 짝들 */
  const clash = (t: number): string[] => {
    const by = explodeMoves(plan, t);
    const meshes = d.scene.meshes.map((m) => {
      const M = [...(m.matrix ?? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1])];
      (by.get(m.id) ?? [0, 0, 0]).forEach((v, k) => (M[12 + k]! += v));
      return { ...m, matrix: M, ...(d.faces ? { faces: { ...d.faces.tables[d.faces.tableOf.get(m.id)!]!, names: d.faces.kinds } } : {}) };
    });
    const of = new Map(kids.flatMap((c, i) => c.meshIds.map((id) => [id, i] as const)));
    return findInterference(meshes as never).pairs.flatMap((p) => (of.get(p.a) === of.get(p.b) ? [] : [[of.get(p.a), of.get(p.b)].join()]));
  };
  return { say, got, plan, clash };
}

describe('582차 조립한 방향으로 떼기', () => {
  it('볼트는 머리 쪽으로 덮개보다 멀리 빠지고, 밑판은 제자리다: 꼭 맞은 구멍 · 골지름 구멍 · 구멍 없이 박힌 것 · 너트', () => {
    // 덮개는 18 떨어지고, 볼트의 끝(머리 밑에서 20 아래)이 떨어진 덮개 위로 다시 그만큼
    const want = (cover: number, bolt: number): string[] => ['Base 제자리', `Cover 1:0,0,${cover}`, `Bolt 1:0,0,${bolt}`, `Bolt 1:0,0,${bolt}`];
    const gap = 0.15 * Math.hypot(100, 40, 29);
    const r1 = (v: number): number => Math.round(v * 10) / 10;
    for (const [base, cover] of [[3, 3], [2.6, 3.3], [0, 0]] as const) expect([base, pull([plate('Base', 0, 20, base), plate('Cover', 20, 5, cover), bolts(25, 20)]).say]).toEqual([base, want(r1(gap), r1(2 * gap + 20))]);
    // 아래에서 끼운 볼트와, 골지름으로 그린 너트(볼트를 파고든다)
    expect(pull([plate('Base', 0, 20), plate('Cover', 20, 5), bolts(0, 28, true)]).say.map((s) => s.replace(/[\d.]+$/, ''))).toEqual(['Base 제자리', 'Cover 1:0,0,', 'Bolt 1:0,0,-', 'Bolt 1:0,0,-']);
    expect(pull([plate('Base', 0, 20, 3.3), plate('Cover', 20, 5, 3.3), bolts(25, 34), nuts(-5, 2.6)]).say.map((s) => s.replace(/[\d.]+$/, ''))).toEqual(['Base 제자리', 'Cover 1:0,0,', 'Bolt 1:0,0,', 'Bolt 1:0,0,', 'Nut 1:0,0,-', 'Nut 1:0,0,-']);
  });

  it('통째로 기울여 놓아도 같은 쪽으로 같은 만큼 빠진다', () => {
    const items = [plate('Base', 0, 20, 2.6), plate('Cover', 20, 5), bolts(25, 20)];
    const [flat, tilted] = [pull(items).got, pull(leaned(items)).got];
    const off = flat.moves.flatMap((m, i) => (m.length ? lean(m.slice(1)).map((v, k) => Math.abs(v - tilted.moves[i]![k + 1]!)) : [tilted.moves[i]!.length]));
    expect(off.reduce((a, b) => Math.max(a, b), 0)).toBeLessThan(0.05);
  });

  it('축에 끼운 바퀴는 0.3 mm 낮은 턱도 넘지 않고, 뚜껑 덮인 통 속의 것은 뚜껑이 빠진 쪽으로 나온다', () => {
    // 턱(반지름 10.3)이 바퀴의 왼쪽에 있다: 둥근 면을 나눈 현의 깊이보다 얕다
    const shaft: Item[] = [{ name: 'Shaft', lumps: [{ r: 10, z: [0, 120] }, { r: 10.3, z: [40, 50] }], at: [[[0, 0, 0]]] }, { name: 'Wheel', lumps: [{ r: 24, z: [0, 12], holes: [[0, 0, 10]] }], at: [[[0, 0, 50]]] }];
    expect(pull(shaft).say[1]).toMatch(/^Wheel 1:0,0,\d/);
    expect(pull([shaft[0]!, { ...shaft[1]!, at: [[[0, 0, 28]]] }]).say[1]).toMatch(/^Wheel 1:0,0,-\d/);
    const box: Item = { name: 'Box', lumps: [{ box: [0, 0, 80, 50], z: [0, 5] }, { box: [0, 0, 80, 5], z: [5, 30] }, { box: [0, 45, 80, 50], z: [5, 30] }, { box: [0, 5, 5, 45], z: [5, 30] }, { box: [75, 5, 80, 45], z: [5, 30] }], at: [[[0, 0, 0]]] };
    const inside: Item[] = [box, { name: 'Lid', lumps: [{ box: [0, 0, 80, 50], z: [0, 4] }], at: [[[0, 0, 30]]] }, { name: 'Block', lumps: [{ box: [0, 0, 20, 20], z: [0, 12] }], at: [[[10, 10, 5]]] }, { name: 'Loose', lumps: [{ r: 6, z: [0, 8] }], at: [[[55, 25, 9]]] }];
    const r = pull(inside);
    expect(r.say.map((s) => s.replace(/[\d.]+$/, ''))).toEqual(['Box 제자리', 'Lid 1:0,0,', 'Block 1:0,0,', 'Loose 1:0,0,']);
    expect([0.1, 0.3, 0.6, 1].flatMap(r.clash)).toEqual([]);
  });

  it('하위 조립은 통째로 먼저, 그 안은 다음 단계에 빠지고, 어느 진행에서도 부품이 서로를 지나지 않는다', () => {
    const foot: Item[] = [{ name: 'Foot', lumps: [{ box: [0, 0, 100, 40], z: [0, 8] }], at: [[[0, 0, -8]]] }, { name: 'Pad', lumps: [{ box: [10, 5, 90, 35], z: [0, 3] }], at: [[[0, 0, -11]]] }];
    const r = pull([plate('Base', 0, 20, 3.3), plate('Cover', 20, 5, 3.3), bolts(25, 20), ...foot], [[0, 1, 2, 3], [4, 5]]);
    expect([r.got.phases, r.say.map((s) => s.replace(/(-?)[\d.]+(?= |$)/g, '$1'))]).toEqual([2, ['Base 제자리', 'Cover 2:0,0,', 'Bolt 2:0,0,', 'Bolt 2:0,0,', 'Foot 1:0,0,-', 'Pad 1:0,0,- 2:0,0,-']]);
    // 손질이 걸리는 단계: 발은 첫 단계, 볼트와 그 안의 받침은 둘째
    expect(['0/0', '0/0/2', '0/1', '0/1/1'].map((k) => r.plan.units.get(k)!.level)).toEqual([1, 2, 1, 2]);
    expect([0.2, 0.5, 0.6, 0.8, 1].flatMap(r.clash)).toEqual([]);
  });

  it('서로 물려 곧게 뺄 수 없는 것은 함께 두고 알리며, 떨어져 있는 것과 하나뿐인 것은 그대로다', () => {
    const linked = [ring('A', [[[0, 0, 0]]]), ring('B', [[[20, 17, 17.5], [0, 1, 0], [1, 0, 0]]])];
    expect(pull(linked).got).toEqual({ phases: 0, moves: [[], []], stuck: [[0, 1]] });
    const far: Item = { name: 'Far', lumps: [{ r: 5, z: [0, 10] }], at: [[[300, 30, 0]]] };
    expect(pull([plate('Base', 0, 10), far]).got).toEqual({ phases: 0, moves: [[], []], stuck: [] });
    expect(pull([plate('Base', 0, 10)]).got).toEqual({ phases: 0, moves: [[]], stuck: [] });
  });
});

describe('582차 모서리가 하나도 없는 몸체의 구멍', () => {
  it('공과 이음선 없이 적은 원환은 읽지 못한 것이 아니라 구멍이 없는 것이다. 모서리 표가 빠진 정육면체는 여전히 읽지 못한 것이다', () => {
    const w = new StepText();
    const c = w.context();
    w.product('p', [torus(w, 14, 5), sphere(w, 4), cube(w, 10).solid], c);
    const d = load(w);
    const read = d.scene.meshes.map((m) => {
      const s = holeShape(m, d.faces, d.edges);
      return [m.edges?.length ? '모서리' : '없음', s && [readHoles(s).holes.length, readHoles(s).unread]];
    });
    expect(read).toEqual([['없음', [0, undefined]], ['없음', [0, undefined]], ['모서리', [0, undefined]]]);
    expect(holeShape({ ...d.scene.meshes[2]!, edges: undefined }, d.faces, null)).toBe(null);
    expect(projectNote(save(d, { how: 'view', holes: DEFAULT_DISPLAY }), 'view', 1, 'mm').notes.filter((x) => x.includes('구멍을 세지 않았습니다'))).toEqual([]);
  });
});
