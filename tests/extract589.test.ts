/**
 * 589차: 고른 부품만 담은 STEP(extract.ts · stepjob.ts) — 저장한 파일을 다시 열어 원본의 그 마디와 견주고, 적은 문장이 원본의 글자 그대로인지 본다
 */
import { describe, expect, it } from 'vitest';
import { sampleStepText } from '../src/app/sample';
import { extractParts, type StepAsk } from '../src/app/stepjob';
import { stepString as s } from '../src/app/stepText';
import { zipEntries } from '../src/archive';
import { parseStepFile } from '../src/app/job';
import { StepFile } from '../src/part21';
import type { StepMeta, StepProductNode } from '../src/scene';
import { asm, assembly, away, part } from './asmText';
import { cube, StepText } from './stepText';
import { makeZip } from './zipText';

type Scene = Awaited<ReturnType<typeof parseStepFile>>['scene'];
const open = async (name: string, data: Uint8Array): Promise<Scene> => (await parseStepFile(name, data, undefined, { hidden: true })).scene;
const meta = (x: Scene): StepMeta => ('step' in x.meta! ? x.meta.step : x.meta) as StepMeta;
const flat = (l: readonly StepProductNode[]): StepProductNode[] => l.flatMap((n) => [n, ...flat(n.children)]);
const latin = (b: Uint8Array): string => Buffer.from(b).toString('latin1');
const save = async (data: Uint8Array, nodes: readonly StepProductNode[], how: Partial<StepAsk> = {}): Promise<{ data: Uint8Array; name: string; files: number; spread: number; apart: boolean; repainted: number }> => {
  const parts = [...new Set(nodes.map((n) => n.def!))].map((def) => ({ def, name: nodes.find((n) => n.def === def)!.name, at: nodes.filter((n) => n.def === def).map((n) => n.matrix) }));
  const { blob, ...r } = await extractParts({ file: { name: 'a.stp', data: new Blob([data as BlobPart]) }, parts, place: false, one: false, mm: 1, ...how });
  return { ...r, data: new Uint8Array(await blob.arrayBuffer()) };
};
/** 마디 아래의 모든 것: 이름 · 번호 · 자리 이름 · 속성 · 놓인 자리(뿌리에서 잰) · 그물의 좌표와 색 · 레이어 · 면 표(질량 속성까지) */
function told(x: Scene, top: StepProductNode, from: readonly number[] = top.matrix ?? []): unknown[] {
  const m = meta(x);
  const own = (n: StepProductNode): unknown => [
    n.name, n.productId, n === top ? '' : n.instance, n.props,
    [12, 13, 14].map((k) => ((n.matrix?.[k] ?? 0) - (from[k] ?? 0)).toFixed(9)),
    n.meshIds.map((id) => {
      const i = x.meshes.findIndex((q) => q.id === id);
      const { positions, indices, normals, color, colors, name } = x.meshes[i]!;
      const table = m.faceTables![m.meshFaceTable![i]!]!;
      return [name, Buffer.from(positions.buffer).toString('base64'), indices!.length, normals?.length, color, colors?.length, m.layers!.filter((l) => l.meshIds.includes(id)).map((l) => l.name), JSON.stringify(table.props), Array.from(table.stepIds)];
    }),
  ];
  return flat([top]).map(own);
}
/** 원본과 글자가 다른 문장, 없는 번호를 가리키는 문장 */
function odd(got: Uint8Array, orig: StepFile): { changed: string[]; broken: number } {
  const f = new StepFile(got);
  const text = (g: StepFile, id: number): string => latin(g.bytes.subarray(...g.span(g.indexOf(id))));
  const ids = [...f.allIds()];
  return {
    changed: ids.filter((id) => orig.has(id) && text(f, id) !== text(orig, id)).map((id) => f.typeOf(id)),
    broken: ids.filter((id) => [...text(f, id).replace(/\/\*[^]*?\*\/|'(?:[^']|'')*'/g, '').matchAll(/#(\d+)/g)].some((m) => !f.has(Number(m[1])))).length,
  };
}

describe('589차 고른 부품을 STEP으로', () => {
  it('부품 하나 · 하위 조립: 형상 · 색 · 이름 · 속성 · 레이어 · 질량 · PMI가 원본의 그 부품과 같고, 문장은 원본의 글자 그대로이며, 뺀 부품의 것은 없다', async () => {
    const data = new TextEncoder().encode(sampleStepText());
    const x = await open('a.stp', data);
    const nodes = flat(meta(x).products);
    const orig = new StepFile(data);
    const seen: unknown[] = [];
    for (const n of [nodes[1]!, nodes[4]!]) {
      const r = await save(data, [n]);
      const y = await open(r.name, r.data);
      const { products, pmi } = meta(y);
      expect(told(y, products[0]!)).toEqual(told(x, n));
      const { changed, broken } = odd(r.data, orig);
      const text = latin(r.data);
      seen.push([r.name, products.length, pmi?.semantic.length, pmi?.presentations.map((p) => p.name), pmi?.views?.length, [...new Set(changed)], broken, ['받침판', '블록', '핀', '고리', 'OpenCAD 예제 조립'].filter((k) => text.includes(`'${s(k)}'`)), /FILE_SCHEMA[^;]*;/.exec(text)![0] === /FILE_SCHEMA[^;]*;/.exec(latin(data))![0], text.includes('selected parts of a.stp')]);
    }
    expect(seen).toEqual([
      ['받침판.step', 1, 4, ['폭 20', '구멍 지름 4', '메모'], 1, ['PRESENTATION_LAYER_ASSIGNMENT'], 0, ['받침판'], true, true],
      ['핀 묶음.step', 1, undefined, undefined, undefined, [], 0, ['핀', '고리'], true, true],
    ]);
  });

  it('조립에서의 자리: 새 뿌리 아래 고른 자리마다 놓인다(거울 자리도). 한 파일로 담으면 서로의 자리가 그대로이고, 원점이면 한 번만', async () => {
    const w = new StepText();
    const mm = w.context('mm');
    const inch = w.product('inch', [cube(w, 2).solid], w.context('inch'));
    const box = w.product('box', [cube(w, 10).solid], mm);
    const root = w.product('root', [w.ax2([0, 0, 0])], mm, 'SHAPE_REPRESENTATION');
    w.place(root, box, w.ax2([5, 6, 7], [1, 0, 0], [0, 1, 0]), 'b1');
    w.place(root, inch, w.ax2([100, 0, 0]), 'i1');
    // 거울 자리
    const op = w.add('CARTESIAN_TRANSFORMATION_OPERATOR_3D', `'','',$,#${w.dir([1, 0, 0])},#${w.dir([0, -1, 0])},#${w.pt([0, -30, 0])},1.,#${w.dir([0, 0, 1])}`);
    const use = w.add('NEXT_ASSEMBLY_USAGE_OCCURRENCE', `'b2','b2','',#${root.pd},#${box.pd},$`);
    w.add('CONTEXT_DEPENDENT_SHAPE_REPRESENTATION', `#${w.raw(`(REPRESENTATION_RELATIONSHIP('','',#${box.rep},#${root.rep}) REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION(#${op}) SHAPE_REPRESENTATION_RELATIONSHIP())`)},#${w.add('PRODUCT_DEFINITION_SHAPE', `'','',#${use}`)}`);
    const data = w.bytes();
    const x = await open('a.stp', data);
    const kids = meta(x).products[0]!.children;
    // 세계 자리(mm): 그물의 처음 여덟 점
    const spots = (z: Scene, n: StepProductNode): string[] => {
      const k = z.units === 'inch' ? 25.4 : 1;
      const { positions: p, matrix: m, origin: o } = z.meshes.find((q) => q.id === n.meshIds[0])!;
      return Array.from({ length: 8 }, (_, i) => {
        const v = [0, 1, 2].map((c) => p[i * 3 + c]! + (o?.[c] ?? 0));
        return [0, 1, 2].map((c) => (k * (m ? m[c]! * v[0]! + m[4 + c]! * v[1]! + m[8 + c]! * v[2]! + m[12 + c]! : v[c]!)).toFixed(4)).join();
      });
    };
    const all = await save(data, kids, { place: true, one: true });
    const y = await open(all.name, all.data);
    const [top, ...more] = meta(y).products;
    const alone = await save(data, [kids[0]!, kids[2]!]);
    expect([all.name, more.length, top!.name, top!.meshIds.length, top!.children.map((n) => [n.name, spots(y, n)]), odd(all.data, new StepFile(data)).broken]).toEqual([
      'a-parts.step', 0, 'a', 0, [kids[0]!, kids[2]!, kids[1]!].map((n) => [n.name, spots(x, n)]), 0,
    ]);
    const z = await open(alone.name, alone.data);
    expect([alone.name, flat(meta(z).products).map((n) => n.name), spots(z, meta(z).products[0]!).includes('0.0000,0.0000,0.0000')]).toEqual(['box.step', ['box'], true]);
  });

  it('함께 쓰는 묶음은 남은 것만 가리킨다: 결재 · 범주 · 양식 표현 · 다른 부품의 주석이 든 제도 모형(주석이 낀 글도). 조립이 그 자리에만 덧입힌 색은 담지 않고 센다', async () => {
    const w = new StepText();
    const mm = w.context('mm');
    const psa = w.add('PRESENTATION_STYLE_ASSIGNMENT', `(#${w.add('CURVE_STYLE', `'',$,$,#${w.add('COLOUR_RGB', `'shared',0.,0.5,1.`)}`)})`);
    const made = ['one', 'two'].map((name) => {
      const { solid, faces } = cube(w, 5);
      const p = w.product(name, [solid], mm);
      const style = w.color(solid, [1, 0, 0]);
      const aspect = w.add('SHAPE_ASPECT', `'${name}','',#${w.add('PRODUCT_DEFINITION_SHAPE', `'','',#${p.pd}`)},.T.`);
      w.add('GEOMETRIC_ITEM_SPECIFIC_USAGE', `'','',#${aspect},#${p.rep},#${faces[0]}`);
      const size = w.add('DIMENSIONAL_SIZE', `#${aspect},'width ${name}'`);
      const note = w.add('ANNOTATION_CURVE_OCCURRENCE', `'note ${name}',(#${psa}),#${w.add('GEOMETRIC_CURVE_SET', `'',(#${w.add('POLYLINE', `'',(#${w.pt([0, 0, 0])},#${w.pt([9, 0, 0])})`)})`)}`);
      return { ...p, solid, style, size, note };
    });
    const [a, b] = made as [(typeof made)[0], (typeof made)[0]];
    const at = [w.ax2([0, 0, 0]), w.ax2([20, 0, 0])];
    const root = w.product('root', at, mm, 'SHAPE_REPRESENTATION');
    const use = w.place(root, a, at[0]!, 'a1');
    w.place(root, b, at[1]!, 'b1');
    w.add('CONTEXT_DEPENDENT_OVER_RIDING_STYLED_ITEM', `'',(#${psa}),#${a.solid},#${a.style},(#${use})`);
    const model = w.raw(`(CHARACTERIZED_OBJECT('','') /* it's (#1, shared) */ DRAUGHTING_MODEL() REPRESENTATION('all',(#${a.note}, /* , */ #${b.note}),#${mm}))`);
    for (const p of made) w.add('DRAUGHTING_MODEL_ITEM_ASSOCIATION', `'','',#${p.size},#${model},#${p.note}`);
    w.add('MECHANICAL_DESIGN_GEOMETRIC_PRESENTATION_REPRESENTATION', `'',(#${a.style},#${b.style}),#${mm}`);
    w.add('PRODUCT_RELATED_PRODUCT_CATEGORY', `'part',$,(#${a.pd},#${b.pd},#${root.pd})`);
    const approval = w.add('APPROVAL', `#${w.add('APPROVAL_STATUS', `'approved'`)},''`);
    w.add('CC_DESIGN_APPROVAL', `#${approval},(#${b.pd},#${a.pd})`);
    w.add('CC_DESIGN_APPROVAL', `#${approval},(#${b.pd})`);
    const data = w.bytes();
    const r = await save(data, flat(meta(await open('a.stp', data)).products).filter((n) => n.name === 'one'));
    const f = new StepFile(r.data);
    const y = await open(r.name, r.data);
    const text = latin(r.data);
    expect([odd(r.data, new StepFile(data)), r.repainted, f.idsOfType('CC_DESIGN_APPROVAL').length, meta(y).pmi!.presentations.map((p) => p.name), text.includes('two'), y.meshes[0]!.color, /REPRESENTATION\('all',\(([^)]*)\)/.exec(text)![1]]).toEqual([
      { changed: ['COMPLEX', 'MECHANICAL_DESIGN_GEOMETRIC_PRESENTATION_REPRESENTATION', 'PRODUCT_RELATED_PRODUCT_CATEGORY', 'CC_DESIGN_APPROVAL'], broken: 0 },
      1, 1, ['note one'], false, [1, 0, 0, 1], `#${a.note}`,
    ]);
  });

  it('조립과 부품 파일을 이은 ZIP: 부품은 그 파일에서 STEP 하나로, 하위 조립은 쓰는 파일만 원래 이름의 ZIP으로 — 그대로 다시 열면 이어진다. 원본이 다르면 한 파일로 담지 못한다', async () => {
    const top = asm('Top', (w, c) => [[assembly(w, c, 'Pair', [[away(w, c, 'Bolt', 'bolt.stp'), [0, 0, 0]], [away(w, c, 'Nut', 'nut.stp'), [0, 0, 9]]]), [50, 0, 0]], [away(w, c, 'Lid', 'lid.stp'), [0, 0, 0]]]);
    const data = makeZip([{ name: 'd/top.stp', data: top.bytes() }, ...['Bolt', 'Nut', 'Lid'].map((n, i) => ({ name: `d/${n.toLowerCase()}.stp`, data: part(n, 3 + i).bytes() }))] as never);
    const x = await open('a.zip', data);
    const nodes = flat(meta(x).products);
    const [pair, bolt, nut] = ['Pair', 'Bolt', 'Nut'].map((k) => nodes.find((n) => n.name === k)!) as [StepProductNode, StepProductNode, StepProductNode];
    const [one, set, both] = [await save(data, [bolt]), await save(data, [pair], { place: true }), await save(data, [bolt, nut], { one: true, place: true })];
    const y = await open(set.name, set.data);
    const names = (z: { data: Uint8Array }): string[] => zipEntries(z.data).map((e) => e.name);
    expect([one.name, (await open(one.name, one.data)).meshes.length, set.name, set.spread, names(set), flat(meta(y).products).map((n) => [n.name, n.matrix?.[12] ?? 0, n.meshIds.length]), y.warnings ?? [], both.apart, names(both)]).toEqual([
      'Bolt.step', 1, 'Pair.zip', 1, ['d/top.stp', 'd/bolt.stp', 'd/nut.stp'], [['Pair', 0, 0], ['Pair', 50, 0], ['Bolt', 50, 1], ['Nut', 50, 1]], [], true, ['Bolt.step', 'Nut.step'],
    ]);
  });

  it('사상 항목으로 지은 하위 조립을 두 번 놓아도 부품 마디가 자리마다 있다', async () => {
    const w = new StepText();
    const mm = w.context('mm');
    const p = w.product('part', [cube(w, 5).solid], mm);
    const sub = w.product('sub', [w.add('MAPPED_ITEM', `'',#${w.add('REPRESENTATION_MAP', `#${p.origin},#${p.rep}`)},#${w.ax2([10, 0, 0])}`)], mm, 'SHAPE_REPRESENTATION');
    w.add('NEXT_ASSEMBLY_USAGE_OCCURRENCE', `'n','p1','',#${sub.pd},#${p.pd},$`);
    const at = [w.ax2([0, 0, 0]), w.ax2([0, 50, 0])];
    const root = w.product('root', at, mm, 'SHAPE_REPRESENTATION');
    at.forEach((a, i) => w.place(root, sub, a, `s${i}`));
    const m = meta(await open('a.stp', w.bytes()));
    expect([flat(m.products).map((n) => `${n.name} ${n.meshIds.length}`), m.productCounts.find((c) => c.name === 'part')!.instances]).toEqual([['root 0', 'sub 0', 'part 1', 'sub 0', 'part 1'], 2]);
  });
});
