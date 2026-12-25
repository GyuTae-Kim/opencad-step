/**
 * 580차: 분해도(벌린 자리 그대로 그린 투영도)와 따라간 선 — 손으로 답을 아는 조립(partcheck.ts)의 부품을 정한 만큼 옮겨 견준다. 부품과 「자리」의 수가 몸체가 아니라 놓인 부품인지도 본다.
 * 합성 STEP이다(실제 CAD 파일 아님)
 */
import { describe, expect, it } from 'vitest';
import { bomRows } from '../src/app/bom';
import { Fmt } from '../src/app/display';
import { partCount } from '../src/app/doc';
import { partGroups } from '../src/app/looks';
import { cutPieces, projectNote, projectRequest } from '../src/app/projectrun';
import { sectionDxf } from '../src/app/sectiondxf';
import { trailsOf } from '../src/app/trails';
import { camera, load, type Loaded, save } from './centercheck';
import { asked, assemble, balls, BOX, type Item, pointed, tangled } from './partcheck';
import { layerOf, savePdf, split } from './pdfcheck';
import { isText } from './pdfread';
import type { V } from './projectcheck';
import { revolve } from './solids';
import { StepText } from './stepText';

type What = Exclude<Parameters<typeof save>[1], string>;
type Moves = Record<string, V | V[]>;
/** 놓인 자리마다 옮길 거리: 이름마다 하나, 또는 자리마다 */
const movesOf = (d: Loaded, by: Moves): Map<string, V> => {
  const nth = new Map<string, number>();
  return new Map(
    d.products[0]!.children.flatMap((c) => {
      const [k, x] = [nth.get(c.name) ?? 0, by[c.name]!];
      nth.set(c.name, k + 1);
      return c.meshIds.map((id): [string, V] => [id, (Array.isArray(x[0]) ? x[k] : x) as V]);
    }),
  );
};
/** 옮긴 자리에 정말로 놓은 조립 */
const placed = (items: readonly Item[], by: Moves): Item[] => items.map((x) => ({ ...x, at: x.at.map(([o, ...r], k) => [o.map((v, i) => v + ((Array.isArray(by[x.name]![0]) ? by[x.name]![k] : by[x.name]) as V)[i]!) as V, ...r] as Item['at'][number]) }));
const what = (d: Loaded, by: Moves, more: Partial<What> = {}): What => ({ how: 'view', apart: movesOf(d, by), parts: asked(d), ...more });
/** 따라간 선: 이름과, 제자리 → 지금 자리(세계 좌표) */
const trails = (items: readonly Item[], by: Moves): string[] => {
  const d = assemble(items);
  const q = projectRequest(d, d.scene.meshes, camera([1, -1, 1]), what(d, by));
  const parts = q.parts.map(({ mesh, face, edge }) => ({ mesh, faces: q.faces[face] ?? null, edges: q.edges[edge] ?? null }));
  const text = (p: V): string => p.map((v) => Number(v.toFixed(3)) + 0).join();
  return trailsOf(parts, q.apart!, q.names).map((t) => `${d.products[0]!.children[t.seat]!.name} ${text(t.from)} → ${text(t.to)}`).sort();
};
const HOLES: [number, number, number][] = [[10, 10, 3.3], [90, 10, 3.3]];
const plate = (name: string, z: number, h: number): Item => ({ name, lumps: [{ box: [0, 0, 100, 60], z: [0, h], holes: HOLES }], at: [[[0, 0, z]]] });
const each = (z: number): Item['at'] => HOLES.map(([x, y]) => [[x, y, z] as V]);
const ALONG: [V, V] = [[1, 0, 0], [0, 1, 0]];

describe('580차 부품과 자리의 수', () => {
  it('몸체가 둘인 볼트 넷은 어느 화면에서나 넷이다', () => {
    const box = assemble(BOX);
    const groups = partGroups(box.scene, { on: () => true }, box.products);
    expect(groups.map((g) => [g.name, g.count, g.ids.length])).toEqual([['Base', 1, 1], ['Gasket', 1, 1], ['Cover', 1, 1], ['Bolt', 4, 8], ['Shaft', 1, 1], ['Pin', 2, 2]]);
    // 부품표의 개수 · 상태 막대의 부품 수
    const { rows } = bomRows({ ...box, density: null } as never, new Fmt('mm'));
    expect([rows.slice(1).map((r) => [r[1], r[5]]), partCount(box.products)]).toEqual([groups.map((g) => [g.name, g.count]), 10]);
    // 앞의 볼트 둘을 지나는 단면: 자른 몸체 일곱이 부품 다섯이다
    const plane = { normal: [0, -1, 0], offset: -10 };
    expect(sectionDxf(box, plane, () => true, null).notes[0]).toContain('부품 5개 · 바깥 윤곽 ');
    const r = save(box, { how: 'section', plane });
    expect([r.cut!.parts, projectNote(cutPieces(r, box.products, box.scene.meshes), 'section', 10, 'mm').notes[0]]).toEqual([7, expect.stringContaining('자른 부품 5개 · ')]);
  });
});

describe('580차 분해도', () => {
  it('부품마다 닿아 있던 부품 위의 제자리까지, 축을 따라 한 줄로 잇는다', () => {
    const bolt: Item = { name: 'Bolt', lumps: [{ r: 3, z: [-24, 0] }, { r: 5, z: [0, 4] }], at: each(16.5) };
    const ring = (name: string, z: number, h: number): Item => ({ name, lumps: [{ r: 6, z: [0, h], holes: [[0, 0, 3.2]] }], at: each(z) });
    // 볼트는 너트의 바깥 면까지(볼트 끝은 거기서 2.5 더 나가 있었다), 너트는 밑판까지
    expect(trails([plate('Base', 0, 10), plate('Top', 10, 5), bolt, ring('Washer', 15, 1.5), ring('Nut', -5, 5)], { Base: [0, 0, 0], Top: [0, 0, 20], Washer: [0, 0, 40], Bolt: [0, 0, 60], Nut: [0, 0, -30] })).toEqual([
      'Bolt 10,10,-35 → 10,10,52.5', 'Bolt 90,10,-35 → 90,10,52.5', 'Nut 10,10,0 → 10,10,-30', 'Nut 90,10,0 → 90,10,-30', 'Top 50,30,10 → 50,30,30', 'Washer 10,10,35 → 10,10,55', 'Washer 90,10,35 → 90,10,55',
    ]);
    // 함께 움직인 것끼리는 긋지 않고, 판이 옮겨 갔으면 그 판의 구멍까지
    expect(trails([plate('Base', 0, 10), plate('Top', 10, 5), bolt], { Base: [0, 0, -40], Top: [0, 0, 7], Bolt: [0, 0, 7] })).toEqual(['Bolt 10,10,-40 → 10,10,-0.5', 'Bolt 90,10,-40 → 90,10,-0.5', 'Top 50,30,-30 → 50,30,17']);
    // 580차 검토: 통째로 기울여 놓은 조립도 같다. 축에 나란한 상자로 어림하면 볼트의 축을 벗어나고, 판의 먼 면(8,10,-6)을 지나 볼트 끝이 있던 데까지 나갔다
    const lean: [V, V] = [[0.6, 0, 0.8], [0.8, 0, -0.6]];
    expect(trails([{ ...plate('Top', 0, 5), at: [[[0, 0, 0], ...lean]] }, { ...bolt, at: [[[11, 10, -2], ...lean], [[75, 10, -50], ...lean]] }], { Top: [0, 0, 0], Bolt: [30, 0, 40] })).toEqual(['Bolt 72,10,-54 → 90.6,10,-29.2', 'Bolt 8,10,-6 → 26.6,10,18.8']);
    // 누운 축에서 빠진 바퀴는 축의 끝에서 바퀴의 먼 면까지, 위로 뺀 키는 위로
    const wheel: Item[] = [
      { name: 'Shaft', lumps: [{ r: 10, z: [0, 200] }], at: [[[0, 0, 0], ...ALONG]] },
      { name: 'Wheel', lumps: [{ r: 40, z: [0, 15], holes: [[0, 0, 10]] }], at: [[[30, 0, 0], ...ALONG]] },
      { name: 'Key', lumps: [{ box: [-3, 8, 3, 12], z: [0, 14] }], at: [[[30.5, 0, 0], ...ALONG]] },
    ];
    expect(trails(wheel, { Shaft: [0, 0, 0], Wheel: [-90, 0, 0], Key: [0, 0, 50] })).toEqual(['Key 37.5,0,8 → 37.5,0,58', 'Shaft -60,0,0 → 0,0,0']);
    // 닿지 않고 1 mm 떠 있던 뚜껑 · 멀리 떨어진 부품 · 가운데가 빈 ㄱ자 꺾쇠(가장 가까운 살에서)
    const loose: Item[] = [plate('Base', 0, 10), { ...plate('Lid', 11, 4) }, { name: 'Far', lumps: [{ r: 5, z: [0, 10] }], at: [[[300, 30, 0]]] }];
    expect(trails(loose, { Base: [0, 0, -5], Lid: [0, 0, 30], Far: [0, 0, 50] })).toEqual(['Far 300,30,-5 → 300,30,50', 'Lid 50,30,6 → 50,30,41']);
    const [ell] = trails([plate('Base', 0, 10), { name: 'Ell', lumps: [{ box: [0, 0, 40, 4], z: [0, 20] }, { box: [0, 4, 4, 40], z: [0, 20] }], at: [[[30, 10, 10]]] }], { Base: [0, 0, 0], Ell: [0, 0, 30] });
    const [x, y] = ell!.split(' ')[1]!.split(',').map(Number) as [number, number];
    expect([ell!.replace(/[\d.]+,[\d.]+,/g, ''), (x > 30 && x < 70 && y > 10 && y < 14) || (x > 30 && x < 34 && y > 10 && y < 50)]).toEqual(['Ell 10 → 40', true]);
  });

  it('벌린 자리에 정말로 놓은 조립을 그린 것과 보이는 선이 같고, 따라간 선은 부품에 가린 데가 비며, 번호가 그 부품을 가리킨다', () => {
    const by: Moves = { Base: [0, 0, -30], Gasket: [0, 0, -20], Cover: [0, 0, 0], Bolt: [0, 0, 40], Shaft: [0, 0, 70], Pin: [0, 0, -30] };
    const box = assemble(BOX);
    const moved = placed(BOX, by);
    const lines = (r: ReturnType<typeof save>): string[] => r.dxf.entities.filter((e) => ['VISIBLE', 'TANGENT'].includes(e.layer)).map((e) => `${e.layer} ${e.type} ${(e.type === 'CIRCLE' ? [[e.c.get(10)![0]!, e.c.get(20)![0]!, e.c.get(40)![0]!]] : e.at).map((p) => p.map((v) => Math.round(v * 100)).join()).join(' ')}`).sort();
    const n: V = [0.5, -0.7, Math.sqrt(0.26)];
    const r = save(box, what(box, by, { notes: true }), n);
    expect(lines(r)).toEqual(lines(save(assemble(moved), { how: 'view' }, n)));
    expect([r.dxf.layers, r.notes, r.dxf.dims.length]).toEqual([['0', 'VISIBLE', 'TANGENT', 'EXPLODE_LINES', 'PARTS_LIST'], undefined, 0]);
    // 조립했을 때는 볼트의 머리와 덮개뿐이던 그림에 여섯 가운데 다섯이 보인다(핀은 밑판 속에 있다)
    expect([[...pointed(moved, r.dxf, 'view', n)].sort(), tangled(r.dxf), balls(r.dxf).length]).toEqual([[['1', 'Base'], ['2', 'Gasket'], ['3', 'Cover'], ['4', 'Bolt'], ['5', 'Shaft']], [], 5]);
    // 앞에서 보면 볼트의 축 둘과 가운데 축이 부품 사이에서만 보인다: 볼트 끝 40 · 축 끝 81 → 덮개 19 ~ 11 → 가스켓 -9 ~ -10 → 밑판 -20
    const front = save(box, what(box, by));
    const low = Math.min(...front.dxf.entities.filter((e) => e.layer === 'VISIBLE').flatMap((e) => e.at.map((p) => p[1])));
    const own = front.dxf.entities.filter((e) => e.layer === 'EXPLODE_LINES').map((e) => e.ends!.map((p) => p.map((v, k) => Math.round((k ? v - low - 30 : v) * 1e3) / 1e3).join()).sort().join(' ')).sort();
    expect([own, front.trails]).toEqual([['10,-10 10,-20', '10,-9 10,11', '10,19 10,40', '40,-10 40,-20', '40,-9 40,11', '40,19 40,81', '70,-10 70,-20', '70,-9 70,11', '70,19 70,40'], [3, 0]]);
    expect(projectNote(front, 'view', 10, 'mm', false, asked(box))).toMatchObject({ tail: '-exploded.dxf', notes: [expect.stringMatching(/^분해도를 DXF로 저장했습니다: 부품 10개 · 보이는 선 \d+개 · 크기 80 × 151 mm\.$/), expect.stringMatching(/^분해 보기로 벌린 자리 그대로 그렸습니다\./), '벌린 부품을 제자리와 가는 일점쇄선 3개로 이었습니다.', expect.stringMatching(/^부품 번호 5개를/), expect.stringMatching(/^가려서 보이지 않는 부품 1종은/)] });
  });

  it('PDF: 표제란에 분해도라 적고, 종이에서 서로 붙는 선은 솎아 그 수를 말한다. DXF에는 모두 있다', () => {
    const pins = Array.from({ length: 24 }, (_, k): [V] => [[10 + 12 * k, 20, 10]]);
    const items: Item[] = [{ name: 'Bar', lumps: [{ box: [0, 0, 296, 40], z: [0, 10] }], at: [[[0, 0, 0]]] }, { name: 'Pin', lumps: [{ r: 2, z: [0, 20] }], at: pins }];
    const d = assemble(items);
    const ask = what(d, { Bar: [0, 0, 0], Pin: [0, 0, 60] });
    const r = savePdf(d, ask, { paper: 'A4', scale: 0.05 });
    const [, marks] = split(r.pdf.pages[0]!);
    const title = r.pdf.pages[0]!.marks.flatMap((m) => (isText(m) ? [m.text] : []));
    expect(title[title.indexOf('View') + 1]).toBe('Exploded');
    // 간격 12 mm가 종이에서 0.6 mm: 하나씩 걸러 남는다
    expect([r.trails, marks.filter((m) => !isText(m) && layerOf(m) === 'CENTER').length, save(d, ask).trails]).toEqual([[12, 12], 12, [24, 0]]);
    expect(projectNote(r, 'view', 25, 'mm').notes).toContain('서로 붙어 읽히지 않는 일점쇄선 12개는 넣지 않았습니다. 더 큰 용지나 축척을 고르면 더 들어가고, DXF에는 모두 담습니다.');
  });
});

describe('580차 관이 굵은 원환', () => {
  it('안쪽 둘레에서 둘로 나눠 적은 이음선은 긋지 않고, 평면과 매끈하게 이어진 테두리는 접선 모서리로 남는다', () => {
    const save1 = (prof: Parameters<typeof revolve>[1], n: V): string[] => {
      const w = new StepText();
      const c = w.context();
      w.product('고리', [revolve(w, prof)], c);
      return save(load(w), { how: 'view' }, n).dxf.entities.filter((e) => e.type === 'ELLIPSE').map((e) => `${e.layer} ${Math.hypot(e.c.get(11)![0]!, e.c.get(21)![0]!).toFixed(3)}`);
    };
    const n: V = [0.5, -0.7, 0.51];
    // 고치기 전에는 안쪽 둘레(반지름 9 · 4.5)의 타원이 보이는 선과 숨은 선으로 나왔다
    expect([[14, 5], [12, 7.5]].map(([R, r]) => save1([{ p: [R! - r!, 0], arc: [R!, 0, true] }, { p: [R! + r!, 0], arc: [R!, 0, true] }], n))).toEqual([[], []]);
    const disc = save1([{ p: [0, 0] }, { p: [20, 0] }, { p: [20, 7], arc: [17, 7, true] }, { p: [17, 10] }, { p: [0, 10] }], n);
    expect([...new Set(disc)].sort()).toEqual(['HIDDEN 20.000', 'TANGENT 17.000', 'TANGENT 20.000', 'VISIBLE 20.000']);
  });
});
