/**
 * 579차: 단면도에서 가리키는 부품 번호 — 잘린 자리와 그 뒤, 볼트와 구멍 사이의 틈(그 밖은 partsheet579.test.ts). 합성 STEP이다(실제 CAD 파일 아님)
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_DISPLAY } from '../src/app/display';
import { type Loaded, save } from './centercheck';
import { asked, assemble, balls, BOX, type Item, listOf, tangled } from './partcheck';
import type { V } from './projectcheck';

type What = Exclude<Parameters<typeof save>[1], string>;
const what = (d: Loaded, more: Partial<What> = {}): What => ({ how: 'third', notes: true, holes: DEFAULT_DISPLAY, parts: asked(d), ...more });

describe('579차 단면도의 부품 번호', () => {
  it('안에 든 부품은 그것을 지나는 단면도에서 가리키고, 단면의 자른 자리는 뒤에 붙은 부품이 아니라 잘린 부품의 것이다', () => {
    const cuts = [{ name: 'A', normal: [0, -1, 0], offset: -30 }];
    const box = assemble(BOX);
    const r = save(box, what(box, { cuts }));
    expect([r.items, listOf(r.dxf).at(-1), tangled(r.dxf)]).toEqual([[6, 0], '6 Pin 2', []]);
    // 핀의 번호는 단면도 곁, 나머지는 세 그림에 그대로
    const [title] = r.dxf.words.filter((w) => w.text === 'SECTION A-A');
    expect(balls(r.dxf).filter((b) => b.at[0] > title!.at[0] - 45 && b.at[1] < title!.at[1] && b.at[0] < title!.at[0] + 45).map((b) => b.no)).toEqual(['6']);
    // 칸막이의 뒷면이 옆 판의 앞면과 꼭 붙은 통을 단면 하나로만
    const wall: Item[] = [{ name: 'Front', lumps: [{ box: [0, 0, 40, 4], z: [0, 20] }], at: [[[0, 0, 0]]] }, { name: 'Side', lumps: [{ box: [0, 4, 4, 30], z: [0, 20] }], at: [[[0, 0, 0]]] }, { name: 'Shim', lumps: [{ box: [4, 10, 40, 30], z: [0, 0.01] }], at: [[[0, 0, 5]]] }];
    const d = assemble(wall);
    const s = save(d, what(d, { how: 'section', plane: { normal: [0, 1, 0], offset: 20 } }));
    expect([s.items, listOf(s.dxf)]).toEqual([[3, 0], ['1 Front 1', '2 Side 1', '3 Shim 1']]);
  });

  it('지름이 같은 구멍들이 겹쳐 뚫린 판: 볼트와 구멍 사이의 틈으로는 아래 판이 보이지 않으므로 번호를 놓지 않는다', () => {
    const holes: [number, number, number][] = [[10.87, 10.87, 3.42], [67.85, 10.87, 3.42], [10.87, 43.89, 3.42], [67.85, 43.89, 3.42]];
    const plate = (name: string, h: number, z: number): Item => ({ name, lumps: [{ box: [0, 0, 78.72, 54.76], z: [0, h], holes }], at: [[[0, 0, z]]] });
    const items = [plate('Low', 14.39, 0), plate('Shim', 0.73, 14.39), plate('Top', 5.98, 15.12), { name: 'Bolt', lumps: [{ r: 3.249, z: [-25, 0] }], at: holes.map(([x, y]) => [[x, y, 25] as V]) } satisfies Item];
    const d = assemble(items);
    const r = save(d, what(d, { how: 'section', plane: { normal: [0, 0, 1], offset: 20.848265 } }));
    expect(listOf(r.dxf)).toEqual(['1* Low 1', '2* Shim 1', '3 Top 1', '4 Bolt 4']);
  });
});
