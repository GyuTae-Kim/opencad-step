/**
 * 584차: 조립 차례를 한 쪽에 한 단계씩 그린 PDF — 손으로 답을 아는 조립(partcheck.ts)에서 끼우는 차례와, 저장한 PDF를 되읽은(stepcheck.ts) 쪽마다의 번호 · 이름 · 개수 · 가리키는 부품을 본다.
 * 합성 STEP이다(실제 CAD 파일 아님)
 */
import { describe, expect, it } from 'vitest';
import { orderOf, type Put } from '../src/app/assembly';
import { partAsk } from '../src/app/bom';
import type { ProductNode } from '../src/app/doc';
import { wayAsk } from '../src/app/explode';
import { projectNote, viewFrame } from '../src/app/projectrun';
import { letterOf } from '../src/app/stepwords';
import { camera, type Loaded } from './centercheck';
import { assemble, type Item, seenAt } from './partcheck';
import { dot, type V } from './projectcheck';
import { readStep, saveSteps } from './stepcheck';

const HOLES: [number, number, number][] = [[10, 10, 3.3], [90, 10, 3.3]];
const plate = (name: string, z: number, h: number): Item => ({ name, lumps: [{ box: [0, 0, 100, 40], z: [0, h], holes: HOLES }], at: [[[0, 0, z]]] });
const bolts = (z: number, l: number, down = false): Item => ({ name: 'Bolt', lumps: [{ r: 3, z: [-l, 0] }, { r: 5.5, z: [0, 4] }], at: HOLES.map(([x, y]) => (down ? [[x, y, z], [0, 0, -1], [1, 0, 0]] : [[x, y, z]])) });
const block = (name: string, box: [number, number, number, number], z: [number, number], at: V[] = [[0, 0, 0]]): Item => ({ name, lumps: [{ box, z }], at: at.map((o) => [o]) });
/** 상자 넷으로 지은 네모 고리 둘이 서로 물린 것 */
const ring = (name: string, at: Item['at']): Item => ({ name, lumps: [[0, 0, 40, 5], [0, 35, 40, 40], [0, 5, 5, 35], [35, 5, 40, 35]].map((box) => ({ box: box as [number, number, number, number], z: [0, 5] })), at });
const linked = (z: number): Item[] => [ring('Link A', [[[10, 0, z]]]), ring('Link B', [[[30, 17, z + 17.5], [0, 1, 0], [1, 0, 0]]])];

/** 하위 조립을 묶은 문서: [이름, 부품 자리의 차례, 제품 정의] */
function grouped(items: readonly Item[], subs: readonly [string, number[], number][]): Loaded {
  const d = assemble(items);
  const kids = d.products[0]!.children;
  const used = new Set(subs.flatMap((s) => s[1]));
  d.products[0]!.children = [...subs.map(([name, l, def]) => ({ name, productId: name, def, meshIds: [], children: l.map((i) => kids[i]!) }) as ProductNode), ...kids.filter((_, i) => !used.has(i))];
  return d;
}
/** 끼우는 차례를 한 단계에 한 줄로: 「놓은 것 | 끼운 것 방향」 */
function told(d: Loaded): string[] {
  const { pieces, tree } = structuredClone(wayAsk(d.scene.meshes, d.scene.meshes, d.products, d.faces, (n) => n.name));
  const { list } = partAsk(d as never, () => true);
  const kind = (own: readonly number[]): number => list.findIndex((x) => x.places.some((l) => l.includes(d.scene.meshes[own[0]!]!.id)));
  const { atoms, steps, groups } = orderOf(pieces, tree, kind);
  const say = (puts: readonly Put[]): string => {
    const m = new Map<string, number>();
    for (const p of puts)
      for (const e of p.list) {
        const way = p.by.map((v, k) => (Math.abs(v) < 1e-6 ? '' : `${v < 0 ? '-' : '+'}${'xyz'[k]}`)).join('');
        const k = `${e.group === undefined ? list[kind(atoms[e.own[0]!]!)]!.name : `[${letterOf(e.group)}]`}${way && ` ${way}`}`;
        m.set(k, (m.get(k) ?? 0) + 1);
      }
    return [...m].map(([k, n]) => (n > 1 ? `${k} ×${n}` : k)).join(' · ');
  };
  return steps.map((s) => `${s.group < 0 ? '' : `${letterOf(s.group)}(${groups[s.group]!.name} ×${groups[s.group]!.many}) `}${s.base.length ? `${say(s.base)} | ` : ''}${say(s.add)}`);
}

describe('584차 끼우는 차례', () => {
  it('볼트는 조이는 것이 다 놓인 다음이고(밑에서 끼워도), 똑같은 것은 한 단계에 모인다', () => {
    expect(told(assemble([plate('Base', 0, 20), plate('Cover', 20, 5), bolts(25, 20)]))).toEqual(['Base | Cover +z', 'Bolt +z ×2']);
    expect(told(assemble([plate('Base', 0, 20), plate('Top', 20, 5), bolts(0, 28, true)]))).toEqual(['Base | Top +z', 'Bolt -z ×2']);
  });

  it('축에 헐겁게 끼운 고리는 축을 두고 고리를 끼우고, 쌓은 판은 두꺼운 것이 위에 있어도 밑에서부터 쌓는다', () => {
    const hoop = (name: string, z: number, r: number): Item => ({ name, lumps: [{ r, z: [0, 10], holes: [[0, 0, 6.2]] }], at: [[[0, 0, z]]] });
    expect(told(assemble([{ name: 'Shaft', lumps: [{ r: 6, z: [0, 120] }, { r: 9, z: [50, 55] }], at: [[[0, 0, 0]]] }, hoop('Left', 20, 14), hoop('Right', 80, 15)]))).toEqual(['Shaft | Right +z', 'Left -z']);
    expect(told(assemble([block('Low', [0, 0, 60, 40], [0, 4]), block('Mid', [0, 0, 60, 40], [4, 11]), block('High', [0, 0, 60, 40], [11, 14])]))).toEqual(['Low | Mid +z', 'High +z']);
  });

  it('서로 다른 것은 같은 쪽으로 끼우는 것만 세 가지까지 한 단계다', () => {
    const top = [0, 1, 2, 3].map((k) => block(`P${k}`, [k * 25, 0, k * 25 + 10 + k, 20], [20, 25]));
    const got = told(assemble([plate('Base', 0, 20), ...top, block('Side', [100, 0, 105, 40], [0, 20])]));
    expect(got).toHaveLength(3);
    const parts = got.join(' · ').split(/ · | \| /);
    expect(parts.sort()).toEqual(['Base', 'P0 +z', 'P1 +z', 'P2 +z', 'P3 +z', 'Side +x']);
    expect(got.map((s) => s.replace(/^Base \| /, '').split(' · ').length).sort()).toEqual([1, 1, 3]);
  });
});

describe('584차 조립 차례 PDF', () => {
  it('쪽마다 이번에 끼울 것의 번호 · 이름 · 개수를 적고, 번호는 부품표의 것이며 그 부품을 가리킨다. 앞에서 놓은 것은 가는 선이다', () => {
    const items = [plate('Base', 0, 20), plate('Cover', 20, 5), bolts(25, 20)];
    const n: V = [1, -1.4, 0.9];
    const r = saveSteps(assemble(items), {}, n);
    const pages = r.pages.map(readStep);
    expect(pages.map((p) => [p.sheet, p.no, p.rows.map((x) => `${x.no} ${x.name} ${x.qty}`), p.tags.map((t) => t.no).sort()])).toEqual([
      ['1/3', 1, ['1 Base 1', '2 Cover 1'], ['1', '2']],
      ['2/3', 2, ['3 Bolt 2'], ['3']],
      ['3/3', 0, ['1 Base 1', '2 Cover 1', '3 Bolt 2'], ['1', '2', '3']],
    ]);
    expect(pages[0]!.notes.join(' ')).toBe('The file holds no assembly order. This is one order worked out from the shapes: each part goes in straight, clear of the parts already in place. Start with 1 in place.');
    expect(pages[1]!.notes).toEqual([]);
    expect(pages.map((p) => [p.bold.length > 0, p.thin.length > 0, p.trails.length > 0])).toEqual([[true, false, true], [true, true, true], [true, false, false]]);
    // 볼트를 떨어뜨린 거리는 손셈으로: 끝(밑판의 위에서 15 아래)이 덮개 위로 나오고 틈만큼 더
    const size = (h: number): number => Math.hypot(100, 40, h);
    const far = [Math.min(0.15 * size(25), 50), 0, 0];
    far[1] = 20 + Math.min(0.15 * size(29), 12);
    const f = viewFrame(camera(n));
    const lifted = (k: number): Item[] => (k === 1 ? [items[0]!, { ...items[1]!, at: [[[0, 0, 20 + far[0]!]]] }] : [items[0]!, items[1]!, { ...items[2]!, at: HOLES.map(([x, y]) => [[x, y, 25 + (k === 2 ? far[1]! : 0)]]) }]);
    const NAMES = ['Base', 'Cover', 'Bolt'];
    pages.forEach((p, i) => {
      const now = lifted(i + 1);
      /** 그 방향으로 가장 먼 거리(꼭짓점과 원을 식으로) */
      const reach = (d: V): number => Math.max(...now.flatMap((x) => x.at.flatMap(([o]) => x.lumps.flatMap((b) => b.z.flatMap((z) => (b.r ? [dot(o, d) + z * d[2] + b.r * Math.hypot(d[0], d[1])] : [0, 2].flatMap((a) => [1, 3].map((c) => dot(o, d) + b.box![a]! * d[0] + b.box![c]! * d[1] + z * d[2]))))))));
      const ink = [...p.bold, ...p.thin, ...p.smooth].flat();
      const [x0, y0] = [0, 1].map((k) => Math.min(...ink.map((q) => q[k]!))) as [number, number];
      const [u, v] = [f.X, f.Y].map((e) => -reach(e.map((w) => -w) as V)) as [number, number];
      const hit = p.tags.map(({ no, pin }) => {
        const [a, b] = [(pin[0] - x0) / p.scale + u, (pin[1] - y0) / p.scale + v];
        return `${no} ${seenAt(now, [0, 1, 2].map((k) => f.X[k]! * a + f.Y[k]! * b) as V, f.n)}`;
      });
      expect(hit.sort()).toEqual(p.tags.map(({ no }) => `${no} ${NAMES[Number(no) - 1]}`).sort());
    });
    expect(projectNote(r, 'view', 4, 'mm', true, r.parts)).toMatchObject({ tail: '-assembly-steps.pdf', type: 'application/pdf' });
  });

  it('같은 하위 조립은 한 번만 짓고 몇 개를 만들지 적는다. 쪽들의 개수에 그 수를 곱해 더하면 부품표와 같다', () => {
    const at = (x: number): Item[] => [{ name: 'Rim', lumps: [{ r: 14, z: [0, 8], holes: [[0, 0, 4]] }], at: [[[x, 20, 20]]] }, { name: 'Hub', lumps: [{ r: 4, z: [0, 12] }], at: [[[x, 20, 20]]] }];
    const d = grouped([block('Bed', [0, 0, 100, 40], [0, 20]), ...at(25), ...at(75)], [['Wheel', [1, 2], 7], ['Wheel', [3, 4], 7]]);
    const r = saveSteps(d);
    const pages = r.pages.map(readStep);
    expect(pages.map((p) => [p.lead, p.make, p.rows.map((x) => `${x.no} ${x.name} ${x.qty}`)])).toEqual([
      ['Subassembly A  Wheel  - make 2 (quantities are for one)', 2, ['1 Rim 1', '2 Hub 1']],
      ['Main assembly', 1, ['3 Bed 1', 'A Wheel 2']],
      ['', 1, ['1 Rim 2', '2 Hub 2', '3 Bed 1']],
    ]);
    expect(r.order).toEqual({ steps: 2, groups: 1, hung: 0, alone: 0, turned: 0, unseen: 0 });
    // 하위 조립 속의 하위 조립: 먼저 짓는 것이 A이고, 만들 개수는 온 조립에 든 수다
    const nest = grouped([block('Bed', [0, 0, 100, 40], [0, 20]), ...at(25), ...at(75), block('Stand', [0, 0, 100, 40], [-30, 0])], [['Wheel', [1, 2], 7], ['Wheel', [3, 4], 7]]);
    const [root] = nest.products;
    const [one, two, bed, stand] = root!.children as [ProductNode, ProductNode, ProductNode, ProductNode];
    root!.children = [stand, { ...one, name: 'Pair', def: 8, children: [bed, one, two] }];
    expect(told(nest)).toEqual(['A(Wheel ×2) Rim | Hub +z', 'B(Pair ×1) Bed | [A] +z ×2', 'Stand | [B] +z']);
  });

  it('차례를 알 수 없는 것은 그렇다고 적고, 하나도 정할 수 없으면 저장하지 않는다', () => {
    const r = saveSteps(assemble([plate('Base', 0, 20), plate('Cover', 20, 5), ...linked(60), block('Far', [300, 0, 310, 10], [0, 10])]));
    expect(r.order).toMatchObject({ steps: 1, hung: 2, alone: 1 });
    const { notes } = readStep(r.pages[0]!);
    expect(notes.join(' ')).toContain('Order not known: 3, 4 interlock, so no straight way in was found. They are drawn together. Order not known: 5 touch no other part.');
    const none = saveSteps(assemble(linked(0)));
    expect([none.text, none.job.steps]).toEqual([null, 0]);
    expect(projectNote(none, 'view', 2, 'mm', true, none.parts)).toEqual({ notes: [expect.stringMatching(/^끼우는 차례를 정할 수 있는 부품이 없어 저장하지 않았습니다\./)] });
  });

  it('끼울 것이 가리거나 보는 방향으로 떨어지는 쪽은 끼우는 쪽에서 본 그림으로 바꾸고 그렇게 적는다', () => {
    const washers: Item = { name: 'Washer', lumps: [{ r: 6, z: [0, 1.5], holes: [[0, 0, 3.3]] }], at: HOLES.map(([x, y]) => [[x, y, -1.5]]) };
    const why = 'Drawn from another direction, so that the parts going in can be seen.';
    // 위에서 비스듬히 보면 밑의 와셔는 판 뒤로 숨는다
    const under = saveSteps(assemble([plate('Base', 0, 20), washers]), {}, [1, -1, 2]);
    expect([under.order!.turned, under.order!.unseen, readStep(under.pages[0]!).notes.includes(why)]).toEqual([1, 0, true]);
    // 똑바로 위에서 보면 위로 떨어뜨린 덮개가 제자리와 겹쳐 보인다
    const above = saveSteps(assemble([plate('Base', 0, 20), plate('Cover', 20, 5)]), {}, [0, 0, 1]);
    expect(above.order).toMatchObject({ turned: 1, unseen: 0 });
    // 비스듬히 본 것은 그대로다
    expect(saveSteps(assemble([plate('Base', 0, 20), plate('Cover', 20, 5)])).order!.turned).toBe(0);
  });
});
