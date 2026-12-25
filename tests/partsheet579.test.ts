/**
 * 579차: 투영도의 부품 번호 — 손으로 답을 아는 조립(상자 · 원기둥 · 관통 구멍)을 저장한 DXF를 되읽어 견준다(partcheck.ts). 번호가 다른 부품을 가리키지 않는지가 먼저다.
 * 합성 STEP이다(실제 CAD 파일 아님). 단면도는 partcut579.test.ts, 표 · PDF · 이름은 partlist579.test.ts
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_DISPLAY } from '../src/app/display';
import { piecesOf, projectNote } from '../src/app/projectrun';
import { type Loaded, save } from './centercheck';
import { asked, assemble, balls, BOX, type Item, listOf, pointed, tangled } from './partcheck';
import type { V } from './projectcheck';

type What = Exclude<Parameters<typeof save>[1], string>;
const box = assemble(BOX);
const what = (d: Loaded, more: Partial<What> = {}): What => ({ how: 'third', notes: true, holes: DEFAULT_DISPLAY, parts: asked(d), ...more });

describe('579차 부품 번호', () => {
  it('번호마다 지시선 끝의 점에 그 부품이 맨 앞에 보이고, 놓은 수를 표에 적는다', () => {
    const LIST = ['1 Base 1', '2 Gasket 1', '3 Cover 1', '4 Bolt 4', '5 Shaft 1', '6* Pin 2'];
    const OWN = [['1', 'Base'], ['2', 'Gasket'], ['3', 'Cover'], ['4', 'Bolt'], ['5', 'Shaft']];
    const r = save(box, what(box));
    expect([listOf(r.dxf), [...pointed(BOX, r.dxf, 'third')].sort(), tangled(r.dxf), r.items]).toEqual([LIST, OWN, [], [5, 1]]);
    // 도면층 하나가 더 있을 뿐이다
    expect(r.dxf.layers.slice(-2)).toEqual(['HOLE_TABLE', 'PARTS_LIST']);
    // 비스듬히 본 그림 하나
    const n: V = [0.5, -0.7, Math.sqrt(0.26)];
    const one = save(box, what(box, { how: 'view', notes: false }), n);
    expect([[...pointed(BOX, one.dxf, 'view', n)].sort(), tangled(one.dxf)]).toEqual([OWN, []]);
  });

  it('기운 자리 · 눕힌 축의 얇은 슬리브 · 원점에서 먼 인치 조립', () => {
    const far = 900;
    const items: Item[] = [
      { name: 'Rod', lumps: [{ r: 0.4, z: [0, 6] }], at: [[[far, 0, 0], [1, 0, 0], [0, 1, 0]]] },
      // 축보다 0.002 in 굵어, 화면 삼각형으로는 축이 그 사이로 비집고 나온다
      { name: 'Sleeve', lumps: [{ r: 0.402, z: [0, 1.5], holes: [[0, 0, 0.4]] }], at: [[[far + 1, 0, 0], [1, 0, 0], [0, 1, 0]]] },
      { name: 'Collar', lumps: [{ r: 0.7, z: [0, 0.5], holes: [[0, 0, 0.4]] }], at: [[[far + 3, 0, 0], [1, 0, 0], [0, 1, 0]], [[far + 5, 0, 0], [1, 0, 0], [0, 1, 0]]] },
      { name: 'Block', lumps: [{ box: [0, 0, 0.8, 0.5], z: [0, 0.6] }], at: [[[far + 2, -1.6, 0.5], [0.6, 0, 0.8], [0.8, 0, -0.6]]] },
    ];
    const d = assemble(items, 'inch');
    const r = save(d, what(d));
    expect([listOf(r.dxf), [...pointed(items, r.dxf, 'third')].sort(), tangled(r.dxf)]).toEqual([['1 Rod 1', '2 Sleeve 1', '3 Collar 2', '4 Block 1'], [['1', 'Rod'], ['2', 'Sleeve'], ['3', 'Collar'], ['4', 'Block']], []]);
  });

  it('부품이 많으면 두 줄로 어긋나게, 그래도 모자라면 작게 놓고 서로 엇갈리지 않는다', () => {
    const items = Array.from({ length: 24 }, (_, i): Item => ({ name: `P${i + 1}`, lumps: [{ box: [0, 0, 14, 11 + (i % 5)], z: [0, 6 + i / 4] }], at: [[[(i % 6) * 20, Math.floor(i / 6) * 20, 0]]] }));
    const d = assemble(items);
    const r = save(d, what(d));
    expect([[...pointed(items, r.dxf, 'third')].filter(([no, name]) => name !== `P${no}`), balls(r.dxf).length, tangled(r.dxf)]).toEqual([[], 24, []]);
    // 글자 높이는 도면 하나에서 같다
    expect(new Set(r.dxf.words.filter((w) => w.layer === 'PARTS_LIST' && w.mid).map((w) => w.h.toFixed(6))).size).toBe(1);
  });

  it('숨긴 부품이 있어도 번호는 부품표 CSV의 것이고, 개수는 그린 것만 센다', () => {
    const gone = new Set(box.products[0]!.children.flatMap((c, i) => (i === 0 || i === 3 ? c.meshIds : [])));
    const parts = asked(box, (id) => !gone.has(id));
    expect([parts.pieces, parts.loose, parts.unsure, parts.list.map((x) => [x.no, x.name, x.places.length])]).toEqual([10, 0, false, [[2, 'Gasket', 1], [3, 'Cover', 1], [4, 'Bolt', 3], [5, 'Shaft', 1], [6, 'Pin', 2]]]);
    const r = save(box, what(box, { parts, how: 'first' }), undefined, box.scene.meshes.filter((m) => !gone.has(m.id)));
    expect(listOf(r.dxf)).toEqual(['2 Gasket 1', '3 Cover 1', '4 Bolt 3', '5 Shaft 1', '6 Pin 2']);
    const left = BOX.slice(1).map((x) => (x.name === 'Bolt' ? { ...x, at: x.at.slice(1) } : x));
    expect([[...pointed(left, r.dxf, 'first')].sort(), tangled(r.dxf)]).toEqual([[['2', 'Gasket'], ['3', 'Cover'], ['4', 'Bolt'], ['5', 'Shaft'], ['6', 'Pin']], []]);
    // 볼트는 몸체가 둘이다: 그물 11개가 부품 8개
    const shown = box.scene.meshes.filter((m) => !gone.has(m.id));
    expect([shown.length, piecesOf(box.products, shown)]).toEqual([11, 8]);
    expect(projectNote(r, 'first', 8, 'mm', false, parts).notes.filter((x) => /부품표|부품 번호/.test(x))).toEqual(['부품 번호 5개를 놓고 이름·개수를 부품표에 적었습니다. 번호는 부품표 CSV와 같습니다.', '부품표의 개수는 그린 부품만 센 8개입니다. 부품표 CSV는 10개입니다.']);
  });
});
