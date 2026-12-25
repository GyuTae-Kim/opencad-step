/**
 * 587차: 사람이 고친 조립 차례 — 손으로 답을 아는 조립(partcheck.ts)에서 고친 단계가 셈한 차례 · 분해 보기의 자리 · 되읽은 PDF에서 같은지, 남긴 것을 고친 파일에서 이어 쓰는지. 합성 STEP이다(실제 CAD 파일 아님)
 */
import { describe, expect, it } from 'vitest';
import { orderDesk, type OrderSheet, sheetOf } from '../src/app/assembly';
import { partAsk } from '../src/app/bom';
import type { ProductNode } from '../src/app/doc';
import { explodeMoves, wayAsk, wayPlan } from '../src/app/explode';
import { projectNote, projectRequest } from '../src/app/projectrun';
import { askOf, type HandStep, merge, move, pack, readable, seatWords, shift, stepsOf, unpack, write } from '../src/app/stepedit';
import { assembling } from '../src/app/steppdf';
import { camera, type Loaded } from './centercheck';
import { packFaceSurfaces } from '../src/facesurf';
import { assemble, type Item } from './partcheck';
import { readPdf } from './pdfread';
import { readStep } from './stepcheck';

const HOLES: [number, number, number][] = [[10, 10, 3.3], [90, 10, 3.3]];
const plate = (name: string, z: number, h: number): Item => ({ name, lumps: [{ box: [0, 0, 100, 40], z: [0, h], holes: HOLES }], at: [[[0, 0, z]]] });
const bolts = (z: number): Item => ({ name: 'Bolt', lumps: [{ r: 3, z: [-z, 0] }, { r: 5.5, z: [0, 4] }], at: HOLES.map(([x, y]) => [[x, y, z]]) });
const block = (name: string, side: number, z: number, h: number, at: [number, number][]): Item => ({ name, lumps: [{ box: [-side, -side, side, side], z: [0, h] }], at: at.map(([x, y]) => [[x, y, z]]) });

/** 워커에 넘기는 꼴 그대로 한 번 떼어 두고, 고친 목록을 물을 때마다 답한다. 그물은 부품의 이름으로 적는다 */
function open(d: Loaded) {
  const parts = partAsk(d as never, () => true);
  const { pieces, tree } = structuredClone(wayAsk(d.scene.meshes, d.scene.meshes, d.products, d.faces, (n) => n.name));
  const ids = d.scene.meshes.map((m) => m.id);
  const words = seatWords(d);
  const kind = (own: readonly number[]): number => parts.list.findIndex((x) => x.places.some((l) => l.includes(ids[own[0]!]!)));
  const desk = orderDesk(pieces, tree, kind);
  const ask = (steps: HandStep[] | null): OrderSheet => structuredClone(sheetOf(desk, steps && askOf(steps, ids, words)));
  const name = (i: number): string => parts.list[kind([i])]!.name;
  const names = (l: readonly number[]): string => [...new Set(l.map(name))].join('+');
  const told = (s: OrderSheet): string[] => s.steps.map((x) => `${x.group < 0 ? '' : `${s.groups[x.group]!.name} ×${s.groups[x.group]!.many}: `}${x.items.map((i) => (i.group === undefined ? names(i.ids) : `[${s.groups[i.group]!.name}]`)).join(' · ')}${x.hits.map((h) => ` ! ${names(h.who.ids)} → ${[...new Set(h.by.map((b) => names(b.ids)))].join()}`).join('')}${x.note ? ` 「${x.note}」` : ''}`);
  return { d, parts, words, ask, told, hand: (s: OrderSheet) => stepsOf(s, ids, words), lift: (s: OrderSheet, n: number) => {
    const plan = wayPlan(d.scene.meshes, d.scene.meshes, d.products, s.way);
    const by = explodeMoves(plan, (s.steps.length - n + 1) / s.steps.length);
    return [...new Set(ids.flatMap((id, i) => (by.has(id) ? [name(i)] : [])))].sort().join();
  } };
}
const flat = open(assemble([plate('Base', 0, 20), plate('Cover', 20, 5), bolts(25)]));
/** 발 둘은 같은 하위 조립이다: 발 · 고무 · 못 */
const legs = open((() => {
  const at: [number, number][] = [[20, 20], [70, 20]];
  const d = assemble([plate('Base', 0, 20), block('Foot', 10, -10, 10, at), block('Pad', 8, -13, 3, at), block('Pin', 2, -16, 3, at)]);
  const kids = d.products[0]!.children;
  d.products[0]!.children = [kids[0]!, ...[1, 2].map((i) => ({ name: 'Leg', productId: 'Leg', def: 9, meshIds: [], children: [kids[i]!, kids[i + 2]!, kids[i + 4]!] }) as unknown as ProductNode)];
  return d;
})());

describe('587차 고친 조립 차례', () => {
  it('단계의 앞뒤를 바꾸고 합치고 옮기면 그대로 셈하고, 길이 먼저 놓인 것에 닿으면 무엇에 닿는지 말한다. 분해 보기는 뒤의 단계부터 뺀다', () => {
    const { ask, told, hand, lift } = flat;
    const auto = ask(null);
    expect(told(auto)).toEqual(['Base · Cover', 'Bolt · Bolt']);
    const three = ask(move(hand(auto), 0, [1]));
    expect(told(three)).toEqual(['Base', 'Cover', 'Bolt · Bolt']);
    expect([1, 2, 3].map((n) => lift(three, n))).toEqual(['Bolt,Cover', 'Bolt,Cover', 'Bolt']);
    const early = ask(shift(hand(three), 2, -1));
    expect(told(early)).toEqual(['Base', 'Bolt · Bolt', 'Cover ! Cover → Bolt']);
    expect([2, 3].map((n) => lift(early, n))).toEqual(['Bolt,Cover', 'Cover']);
    expect(told(ask(merge(write(hand(three), 1, 'a'), 2)))).toEqual(['Base', 'Cover · Bolt · Bolt 「a」']);
    // 첫 단계에 앱이 남긴 밑판이 없으면 가장 큰 것을 먼저 놓고, 밑판은 밑에서 끼운다
    expect(told(ask(shift(hand(three), 0, 1)))).toEqual(['Cover', 'Base', 'Bolt · Bolt']);
  });

  it('하위 조립의 단계는 그 안에서만 바꾸고, 여러 자리에 놓인 것은 모두 같은 단계에 벌어지며, 그것을 끼우는 단계의 바로 앞에 선다', () => {
    const { ask, told, hand, lift } = legs;
    const auto = ask(null);
    expect(told(auto)).toEqual(['Leg ×2: Foot · Pad', 'Leg ×2: Pin', 'Base · [Leg] · [Leg]']);
    const steps = hand(auto);
    expect([shift(steps, 1, 1), move(steps, 1, [0], 2)].every((l) => JSON.stringify(l) === JSON.stringify(steps))).toBe(true);
    const got = ask(move(shift(steps, 1, -1), 2, [1]));
    // 못부터 놓는다. 다리 하나는 새 단계로
    expect(told(got)).toEqual(['Leg ×2: Pin', 'Leg ×2: Foot · Pad', 'Base · [Leg]', '[Leg]']);
    expect([4, 2].map((n) => lift(got, n))).toEqual(['Foot,Pad,Pin', 'Foot,Pad,Pin']);
    const all = got.steps.filter((s) => s.group < 0).flatMap((s) => s.items.flatMap((i) => i.ids));
    expect([new Set(all).size, all.length]).toEqual([7, 7]);
  });

  it('PDF의 쪽마다 고친 차례의 부품과 적은 말, 걸리는 부품의 번호를 적고, 숨긴 부품은 빠진다', () => {
    const { d, ask, hand, parts } = flat;
    const steps = write(shift(hand(ask(move(hand(ask(null)), 0, [1]))), 2, -1), 1, 'Four M6, 10 Nm');
    const save = (shown: (id: string) => boolean) => {
      const sheet = { paper: '', scale: 0, name: 'a.step', date: '2026-12-25' };
      const seen = partAsk(d as never, shown);
      const req = structuredClone({ ...projectRequest(d, d.scene.meshes.filter((m) => shown(m.id)), camera([1, -1, 1]), { how: 'view', steps: true, hand: steps, parts: seen, sheet }), surfaces: packFaceSurfaces(d.surfaces) });
      const r = assembling(req, sheet).draw();
      return { r, pages: readPdf(r.text!).pages.map(readStep).filter((p) => p.no) };
    };
    const { r, pages } = save(() => true);
    expect(pages.map((p) => p.rows.map((x) => `${x.no} ${x.name} ${x.qty}`))).toEqual([['1 Base 1'], ['3 Bolt 2'], ['2 Cover 1']]);
    expect(pages.map((p) => p.notes.join(' '))).toEqual(['The order was set by a person. The direction each part goes in was worked out from the shapes.', 'Four M6, 10 Nm', '2: the straight way in meets 3, already in place.']);
    expect(projectNote(r, 'view', 4, 'mm').notes.slice(1, 3)).toEqual(['고친 조립 차례대로 그렸습니다. 끼우는 방향은 형상에서 셈했습니다.', '곧게 끼우는 길이 먼저 놓인 부품에 닿는 부품 1개는 그 쪽에 적었습니다.']);
    const bolt = new Set(parts.list.find((x) => x.name === 'Bolt')!.places.flat());
    expect(save((id) => !bolt.has(id)).pages.map((p) => [p.rows.map((x) => x.name).join(), p.notes.length > 0])).toEqual([['Base', true], ['Cover', false]]);
  });

  it('남긴 차례는 읽어 들인 꼴을 살핀 뒤 쓰고, 고친 파일에서는 이름과 자리로 짝지어 없어진 부품과 새 부품을 가른다', () => {
    const { d, ask, hand } = flat;
    const steps = write(hand(ask(null)), 1, '10 N·m');
    const saved = JSON.parse(JSON.stringify(pack(steps, d))) as ReturnType<typeof pack>;
    expect([readable(saved), unpack(saved, d, true).steps, unpack(saved, d, false).steps]).toEqual([true, steps, steps]);
    const twice = structuredClone(saved);
    twice.steps[1]!.push([0]);
    // 끝의 것은 한 부품이 두 단계에 든 것이다
    expect([null, {}, { ...saved, v: 2 }, { ...saved, steps: [] }, { ...saved, steps: [[-1, '', [99]]] }, twice].map(readable)).toEqual(Array(6).fill(false));
    // 볼트 하나가 빠지고, 모두 7 mm 옮겨졌고, 옆판이 늘었다. 몸체가 둘인 볼트는 하나로 센다
    const at = (p: Item): Item => ({ ...p, at: p.at.map(([o, ...r]) => [[o[0] + 7, o[1], o[2]], ...r]) as Item['at'] });
    const next = open(assemble([{ name: 'Side', lumps: [{ box: [0, 0, 5, 40], z: [0, 20] }], at: [[[107, 0, 0]]] }, at(plate('Base', 0, 20)), at(plate('Cover', 20, 5)), at({ ...bolts(25), at: bolts(25).at.slice(1) })]));
    const back = unpack(saved, next.d, false);
    const got = next.ask(back.steps);
    expect([back.lost, next.told(got).filter((t) => t !== 'Side'), got.added.length]).toEqual([['Bolt'], ['Base · Cover', 'Bolt 「10 N·m」'], 1]);
    expect(got.steps[got.added[0]!.step - 1]!.items.some((i) => i.ids.join() === got.added[0]!.ids.join())).toBe(true);
  });
});
